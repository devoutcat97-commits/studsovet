/* Облако: вход (почта+пароль, Google), подписка на данные, запись.
   Без настроек облака не запускается — тогда работает демо-режим (seed.js). */
(function () {
  'use strict';

  var SDK = 'https://www.gstatic.com/firebasejs/10.14.1/';
  var emu = /[?&]emu\b/.test(location.search);
  var cfg = emu ? { apiKey: 'demo-key', authDomain: 'localhost', projectId: 'demo-studsovet' } : window.CLOUD_CONFIG;
  var stuckT = null, auth, db, unsubs = [], meUnsub = null, lastScope = '', reqUnsub = null, waitNet = null, meJson = '';
  var base = {}; // какой запись пришла из базы: с ней сравниваем при сохранении
  // Состояние входа: 'loading' | 'out' | 'apply' | 'wait' | 'left' | 'in'
  var state = cfg ? 'loading' : 'demo';

  // Коллекции, которые видит любой одобренный участник; заявки — только руководство.
  var COLS = ['members', 'events', 'tasks', 'comments', 'templates', 'announcements', 'reads', 'proposals', 'files', 'covers', 'going', 'avatars', 'santa', 'santaIn', 'santaQ'];
  // Бесплатный лимит базы — 50 000 чтений в сутки, а каждое открытие приложения перечитывает всё, что на него подписано.
  // Поэтому грузим только нужное сейчас: открытые и свежие задачи, мероприятия за 2 месяца и будущие, объявления и отметки
  // за учебный год. Комментарии, файлы и обложки — когда открыли задачу или мероприятие; старое — по запросу (Cloud.fetch).
  var DAY = 864e5, parts = {}, needs = {};
  function iso(d) { return new Date(d).toISOString(); }
  function yearStart() { var n = new Date(); return new Date(n.getMonth() >= 7 ? n.getFullYear() : n.getFullYear() - 1, 7, 1); }
  function queries(m) {
    var now = Date.now(), y = iso(yearStart()), uid = auth.currentUser.uid, c = function (n) { return db.collection(n); };
    var q = {
      members: { all: c('members') }, templates: { all: c('templates') }, avatars: { all: c('avatars') },
      events: { now: c('events').where('date', '>=', iso(now - 62 * DAY)), bin: c('events').where('deleted', '==', true) },
      tasks: { open: c('tasks').where('status', '!=', 'done'), done: c('tasks').where('doneAt', '>=', iso(now - 45 * DAY)), bin: c('tasks').where('deleted', '==', true) },
      announcements: { year: c('announcements').where('at', '>=', y) },
      reads: { year: c('reads').where('at', '>=', y) },
      going: { now: c('going').where('at', '>=', iso(now - 120 * DAY)) },
      proposals: { open: c('proposals').where('status', '==', 'pending'), mine: c('proposals').where('authorUid', '==', uid) },
      // Тайный Санта: вопросы мне; вопросы моему подопечному Santa подписывает сам, когда узнает пару.
      santa: { all: c('santa') }, santaIn: { all: c('santaIn') }, santaQ: { mine: c('santaQ').where('to', '==', uid) }
    };
    // Не руководство: правила пускают только к мероприятиям «для всех» и своего подразделения,
    // а запрос без такого фильтра база отклонит целиком. Поэтому каждый запрос — отдельно на каждую видимость.
    if (!Units.seesAll(m)) {
      var vis = ['all'].concat(Units.myUnits(m));
      ['events', 'tasks'].forEach(function (n) {
        var src = q[n], out = {};
        Object.keys(src).forEach(function (k) { vis.forEach(function (v) { out[k + ':' + v] = src[k].where('vis', '==', v); }); });
        q[n] = out;
      });
      // Свои мероприятия и задачи из чужого подразделения (ответственный или исполнитель из другого отдела).
      q.events.own = c('events').where('ownerUid', '==', uid);
      q.tasks.mine = c('tasks').where('assignees', 'array-contains', uid);
    }
    if (Units.isTop(m)) q.requests = { all: c('requests') };
    if (Units.seesBrief(m)) { q.leads = { year: c('leads').where('at', '>=', y) }; q.subs = { all: c('subs') }; }
    if (m.isAdmin) q.bugs = { all: c('bugs') };
    return q;
  }
  // Несколько запросов к одной коллекции складываем в одну: документ мог попасть в два.
  function feed(name, key, docs) {
    var all = {}; (parts[name] = parts[name] || {})[key] = docs;
    Object.keys(parts[name]).forEach(function (k) { parts[name][k].forEach(function (d) { all[d.id] = d; }); });
    Store.load(name, Object.keys(all).map(function (k) { return all[k]; }));
  }
  function take(name, docs) {
    // Id попадает в разметку (data-arg и т. п.): документы с «чужими» символами в id не берём — защита от подстановки кода.
    return docs.filter(function (d) { return /^[\w-]+$/.test(d.id); }).map(function (d) { var x = d.data(); x.id = d.id; base[name + '/' + d.id] = JSON.stringify(d.data()); return x; });
  }
  function listen(name, key, q) {
    unsubs.push(q.onSnapshot(function (snap) {
      if (snap.docs) feed(name, key, take(name, snap.docs));
      else feed(name, key, snap.exists ? take(name, [snap]) : []);
    }, function (e) { console.warn('sync', name, key, e.code); }));
  }
  // Подписаться по требованию (открыли задачу — её комментарии). Повторный вызов ничего не делает.
  function need(name, key, make) {
    if (!db || state !== 'in' || needs[name + ':' + key]) return;
    needs[name + ':' + key] = 1; listen(name, key, make(db));
  }
  // Один раз догрузить старое (отчёт за прошлый год, годовой план). Обещание — когда данные уже в Store.
  function fetch(name, key, make) {
    if (!db || state !== 'in') return Promise.resolve();
    if (needs[name + ':' + key]) return needs[name + ':' + key];
    // Не руководству — по видимостям, как в queries(); «мои задачи» правила пускают и без этого.
    var m = Store.get('members', auth.currentUser.uid), scoped = m && !Units.seesAll(m) && (name === 'events' || (name === 'tasks' && key !== 'mydone2'));
    var job = scoped ? Promise.all(['all'].concat(Units.myUnits(m)).map(function (v) { return make(db).where('vis', '==', v).get(); }))
      .then(function (snaps) { return { docs: [].concat.apply([], snaps.map(function (x) { return x.docs; })) }; }) : make(db).get();
    return (needs[name + ':' + key] = job.then(function (snap) { feed(name, key, take(name, snap.docs)); })
      .catch(function (e) { delete needs[name + ':' + key]; throw e; }));
  }
  // pushTokens и пару Тайного Санты читаем только свой документ (правила не дают чужие).
  var OWN = ['pushTokens', 'santaPair'];

  function loadScript(src) {
    return new Promise(function (ok, fail) {
      var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = fail; document.head.appendChild(s);
    });
  }
  function setState(s) { state = s; App.show(); }

  function stopSync() { unsubs.forEach(function (u) { u(); }); unsubs = []; parts = {}; needs = {}; }
  function sync(m) {
    stopSync();
    var q = queries(m);
    // Перенос старых записей на видимость (один раз): делает телефон руководства. Читаем всю коллекцию,
    // а не только загруженное: иначе мероприятия старше двух месяцев пропали бы из отчётов отделов.
    if (Units.seesAll(m) && localStorage.getItem('ss-vis1') !== 'done') setTimeout(function () {
      if (state !== 'in') return;
      var owner = function (uid) { var o = Store.get('members', uid); return o && Units.seesAll(o); };
      db.collection('events').get().then(function (es) {
        var vis = {}, jobs = [];
        es.docs.forEach(function (d) {
          var e = d.data(), v = e.vis !== undefined ? e.vis : e.unitId === 'lead' || owner(e.ownerUid) ? 'all' : e.unitId;
          vis[d.id] = v;
          if (e.vis === undefined) jobs.push(d.ref.update({ vis: v }));
        });
        return db.collection('tasks').get().then(function (ts) {
          ts.docs.forEach(function (d) {
            var t = d.data(), ch = {};
            if (t.vis === undefined) ch.vis = t.eventId && vis[t.eventId] ? vis[t.eventId] : 'all';
            // Исполнителя видно правилам только в списке assignees: старые задачи хранили одного assigneeUid.
            if (!t.assignees && t.assigneeUid) ch.assignees = [t.assigneeUid];
            if (Object.keys(ch).length) jobs.push(d.ref.update(ch));
          });
          return Promise.all(jobs);
        });
      }).then(function () { localStorage.setItem('ss-vis1', 'done'); }).catch(function (e) { console.warn('vis', e.code || e); });
    }, 8000);
    Object.keys(q).forEach(function (name) { Object.keys(q[name]).forEach(function (k) { listen(name, k, q[name][k]); }); });
    OWN.forEach(function (name) {
      unsubs.push(db.collection(name).doc(auth.currentUser.uid).onSnapshot(function (d) {
        if (d.exists) base[name + '/' + d.id] = JSON.stringify(d.data()); else delete base[name + '/' + d.id];
        Store.load(name, d.exists ? [Object.assign({ id: d.id }, d.data())] : []);
      }, function () {}));
    });
  }

  function onUser(user) {
    stopSync();
    if (meUnsub) { meUnsub(); meUnsub = null; }
    clearTimeout(waitNet); meJson = '';
    if (reqUnsub) { reqUnsub(); reqUnsub = null; }
    if (!user) {
      base = {};
      // После выхода данные не должны оставаться в памяти: телефоном может пользоваться другой.
      COLS.concat(OWN, ['requests', 'leads', 'subs', 'bugs']).forEach(function (n) { Store.load(n, []); });
      Store.unready();
      Store.setting('me', null); return setState('out');
    }
    Store.setting('me', user.uid);
    // Вход прошёл — показываем загрузку, а не пустую форму. Если данные так и не пришли (на iPhone у значка
    // на главном экране ломается память базы), предлагаем её почистить.
    if (state === 'out') setState('loading');
    clearTimeout(stuckT); stuckT = setTimeout(function () { if (state === 'loading' && auth.currentUser) setState('stuck'); }, 15000);
    meUnsub = db.collection('members').doc(user.uid).onSnapshot({ includeMetadataChanges: true }, function (d) {
      if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
      // «Нет в памяти телефона» ещё не значит «нет в базе»: ждём ответа сервера, а без сети так и говорим.
      if (!d.exists && d.metadata.fromCache) {
        clearTimeout(waitNet); waitNet = setTimeout(function () { if (state === 'loading' || state === 'out') setState('offline'); }, 8000);
        return;
      }
      clearTimeout(waitNet);
      if (!d.exists) {
        // Слушаем свою заявку: если её отклонили, человек увидит форму, а не вечное «отправлена».
        if (!reqUnsub) reqUnsub = db.collection('requests').doc(user.uid).onSnapshot({ includeMetadataChanges: true }, function (r) {
          if ((!r.exists && r.metadata.fromCache) || state === 'in' || !auth.currentUser || auth.currentUser.uid !== user.uid) return;
          var next = r.exists ? 'wait' : 'apply';
          if (state === 'wait' && next === 'apply') setTimeout(function () { if (state === 'apply') UI.toast('Заявку отклонили. Уточни у председателя и отправь ещё раз.'); }, 600);
          if (state !== next) setState(next);
        }, function () { if (state !== 'in') setState('apply'); });
        return;
      }
      if (reqUnsub) { reqUnsub(); reqUnsub = null; }
      var m = d.data(); m.id = d.id;
      // Пришли только служебные пометки (сохранено/не сохранено) — перерисовывать нечего.
      var js = JSON.stringify(m); if (state === 'in' && js === meJson) return; meJson = js;
      if (m.status !== 'active') { stopSync(); return setState('left'); }
      base['members/' + d.id] = JSON.stringify(d.data());
      Store.load('members', [m].concat(Store.list('members').filter(function (x) { return x.id !== m.id; })));
      // Новая роль открывает закрытые разделы (сдачи, «Руководителям»): переподписываемся без перезахода.
      var scope = [Units.isTop(m), Units.seesBrief(m), !!m.isAdmin, Units.seesAll(m), Units.myUnits(m).join('+')].join();
      if (state !== 'in' || scope !== lastScope) sync(m);
      lastScope = scope;
      if (state !== 'in') setTimeout(function () { if (window.Push) Push.refresh(); }, 5000);
      state = 'in'; App.show();
    }, function () { if (auth.currentUser && auth.currentUser.uid === user.uid) setState('apply'); });
  }

  function start() {
    if (!cfg) return;
    Store.attach({
      // Поле id храним в имени документа, внутри не дублируем.
      write: function (name, rec) {
        // Новое мероприятие или задача без явной видимости: мероприятие — по правилу по умолчанию, задача — как её мероприятие.
        if ((name === 'events' || name === 'tasks') && rec.vis === undefined && !base[name + '/' + rec.id]) {
          var ev = name === 'tasks' && rec.eventId ? Store.get('events', rec.eventId) : null, me = Store.get('members', auth.currentUser.uid);
          rec.vis = name === 'events' ? Units.defaultVis(me || {}, rec.unitId) : ev ? ev.vis || 'all' : 'all';
        }
        if (name === 'tasks' && !base[name + '/' + rec.id] && !rec.assignees && rec.assigneeUid) rec.assignees = [rec.assigneeUid];
        var copy = Object.assign({}, rec); delete copy.id;
        // Пишем только изменённые поля: иначе правка одного человека затирала бы правку другого,
        // а отметка, сделанная без сети, отклонялась бы, если запись за это время изменили.
        var ref = db.collection(name).doc(rec.id), old = base[name + '/' + rec.id], job;
        if (old) {
          var was = JSON.parse(old), diff = {};
          Object.keys(Object.assign({}, was, copy)).forEach(function (k) {
            if (JSON.stringify(was[k]) === JSON.stringify(copy[k])) return;
            diff[k] = copy[k] === undefined ? firebase.firestore.FieldValue.delete() : copy[k];
          });
          if (!Object.keys(diff).length) return;
          job = ref.update(diff);
        } else job = ref.set(copy);
        base[name + '/' + rec.id] = JSON.stringify(copy);
        job.catch(function (e) { UI.toast('Не сохранилось: нет прав или нет сети (' + e.code + ').'); });
      },
      patch: function (name, key, fields) {
        var b = base[name + '/' + key];
        if (b) {
          var was = JSON.parse(b);
          Object.keys(fields).forEach(function (k) {
            var p = k.split('.');
            if (p.length === 2) { was[p[0]] = Object.assign({}, was[p[0]]); was[p[0]][p[1]] = fields[k]; } else was[k] = fields[k];
          });
          base[name + '/' + key] = JSON.stringify(was);
        }
        db.collection(name).doc(key).update(fields).catch(function (e) { UI.toast('Не сохранилось: нет прав или нет сети (' + e.code + ').'); });
      },
      remove: function (name, key) { delete base[name + '/' + key]; db.collection(name).doc(key).delete().catch(function (e) { UI.toast('Не удалилось (' + e.code + ').'); }); }
    });
    loadScript(SDK + 'firebase-app-compat.js')
      .then(function () { return loadScript(SDK + 'firebase-auth-compat.js'); })
      .then(function () { return loadScript(SDK + 'firebase-firestore-compat.js'); })
      .then(function () {
        firebase.initializeApp(cfg);
        auth = firebase.auth(); db = firebase.firestore();
        auth.languageCode = 'ru'; // письма Firebase (сброс пароля) — по-русски
        if (emu) { auth.useEmulator('http://127.0.0.1:9099'); db.useEmulator('127.0.0.1', 8080); }
        else db.enablePersistence({ synchronizeTabs: true }).catch(function () { /* второй браузер / приватный режим */ });
        auth.onAuthStateChanged(onUser);
      })
      .catch(function () { setState('offline'); });
  }

  // Ошибки Firebase — человеческим языком.
  function human(e) {
    var map = {
      'auth/invalid-email': 'Почта написана с ошибкой.',
      'auth/missing-password': 'Введи пароль.',
      'auth/weak-password': 'Пароль слишком короткий: нужно не меньше 8 символов.',
      'auth/email-already-in-use': 'С этой почтой уже регистрировались — войди.',
      'auth/invalid-credential': 'Неверная почта или пароль.',
      'auth/wrong-password': 'Неверная почта или пароль.',
      'auth/user-not-found': 'Неверная почта или пароль.',
      'auth/too-many-requests': 'Слишком много попыток. Подожди пару минут.',
      'auth/network-request-failed': 'Нет интернета. Попробуй ещё раз.',
      'auth/popup-blocked': 'Браузер заблокировал окно входа. Разреши всплывающие окна или войди по почте.',
      'auth/operation-not-supported-in-this-environment': 'Здесь вход через Google не работает. Открой приложение в обычном браузере или войди по почте.'
    };
    return map[e && e.code] || 'Что-то пошло не так. Попробуй ещё раз.';
  }

  window.Cloud = {
    enabled: !!cfg,
    state: function () { return state; },
    // Чистим только копию базы на телефоне: вход и сами данные в студсовете остаются.
    repair: function () {
      var drop = function () {
        if (!window.indexedDB || !indexedDB.databases) return;
        return indexedDB.databases().then(function (list) {
          list.forEach(function (d) { if (d.name && d.name.indexOf('firestore/') === 0) indexedDB.deleteDatabase(d.name); });
        });
      };
      return db.terminate().then(function () { return db.clearPersistence(); }).catch(drop)
        .catch(function () {}).then(function () { location.reload(); });
    },
    signIn: function (email, pass) { return auth.signInWithEmailAndPassword(email, pass); },
    signUp: function (email, pass) { return auth.createUserWithEmailAndPassword(email, pass); },
    google: function () { return auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()); },
    reset: function (email) { return auth.sendPasswordResetEmail(email); },
    signOut: function () {
      if (!auth) return location.reload();
      // Сначала отвязываем телефон от уведомлений, но без сети не ждём дольше 2 с.
      var off = window.Push && Push.enabled() && state === 'in' ? Push.disable().catch(function () {}) : Promise.resolve();
      return Promise.race([off, new Promise(function (r) { setTimeout(r, 2000); })]).then(function () {
      stopSync(); if (meUnsub) { meUnsub(); meUnsub = null; } location.hash = ''; return auth.signOut(); }); },
    user: function () { return auth && auth.currentUser; },
    request: function (rec) {
      return db.collection('requests').doc(auth.currentUser.uid).set(rec).then(function () {
        if (window.Push) Push.notify('request', auth.currentUser.uid);
        setState('wait');
      });
    },
    human: human,
    // Несколько записей разом: всё или ничего. Идёт мимо Store — так чужие пары Санты не оседают в памяти телефона.
    batch: function (ops) {
      var b = db.batch();
      ops.forEach(function (o) { b.set(db.collection(o.col).doc(o.id), o.data); });
      return b.commit();
    },
    need: need, fetch: fetch, yearStart: yearStart
  };

  // Нет сети: изменения ложатся в память телефона и уходят сами, когда связь вернётся. Говорим об этом прямо.
  function netbar(text, ok) {
    var b = document.querySelector('.netbar');
    if (!text) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('div'); b.className = 'netbar'; b.setAttribute('role', 'status'); document.body.appendChild(b); }
    b.textContent = text; b.classList.toggle('ok', !!ok);
  }
  // Сигнал «offline» на Android бывает ложным (переключение Wi-Fi ↔ мобильный), а «online» потом не приходит.
  // Поэтому сеть проверяем сами: настоящий запрос наружу, и пока плашка висит — повторяем каждые 5 секунд.
  var pingT = null;
  function ping() {
    return window.fetch('https://www.gstatic.com/generate_204?' + Date.now(), { mode: 'no-cors', cache: 'no-store' }).then(function () { return true; }, function () { return false; });
  }
  function offline() {
    if (state !== 'in' || pingT) return;
    ping().then(function (ok) {
      if (ok || pingT) return;
      netbar('Нет сети. Изменения сохранены на телефоне и отправятся сами.');
      pingT = setInterval(function () { ping().then(function (up) { if (up) online(); }); }, 5000);
    });
  }
  function online() {
    if (pingT) { clearInterval(pingT); pingT = null; }
    if (!document.querySelector('.netbar') || !db) return netbar('');
    netbar('Связь есть, отправляем…', true);
    var done = function () { netbar('Всё отправлено', true); setTimeout(function () { netbar(''); }, 2500); };
    db.waitForPendingWrites().then(done, done);
  }
  window.addEventListener('offline', offline);
  window.addEventListener('online', online);
  document.addEventListener('DOMContentLoaded', function () { if (!navigator.onLine) setTimeout(offline, 3000); });

  document.addEventListener('DOMContentLoaded', start);
})();
