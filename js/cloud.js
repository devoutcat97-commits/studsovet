/* Облако: вход (почта+пароль, Google), подписка на данные, запись.
   Без настроек облака не запускается — тогда работает демо-режим (seed.js). */
(function () {
  'use strict';

  var SDK = 'https://www.gstatic.com/firebasejs/10.14.1/';
  var emu = /[?&]emu\b/.test(location.search);
  var cfg = emu ? { apiKey: 'demo-key', authDomain: 'localhost', projectId: 'demo-studsovet' } : window.CLOUD_CONFIG;
  var auth, db, unsubs = [], meUnsub = null, reqUnsub = null, waitNet = null, meJson = '';
  var base = {}; // какой запись пришла из базы: с ней сравниваем при сохранении
  // Состояние входа: 'loading' | 'out' | 'apply' | 'wait' | 'left' | 'in'
  var state = cfg ? 'loading' : 'demo';

  // Коллекции, которые видит любой одобренный участник; заявки — только руководство.
  var COLS = ['members', 'events', 'tasks', 'comments', 'templates', 'announcements', 'reads', 'proposals', 'files', 'covers', 'going', 'avatars'];
  // pushTokens читаем только свой документ (правила не дают чужие).
  var OWN = ['pushTokens'];

  function loadScript(src) {
    return new Promise(function (ok, fail) {
      var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = fail; document.head.appendChild(s);
    });
  }
  function setState(s) { state = s; App.show(); }

  function stopSync() { unsubs.forEach(function (u) { u(); }); unsubs = []; }
  function sync(m) {
    stopSync();
    // Закрытые коллекции слушаем только тем, кому правила их показывают.
    var extra = (Units.isTop(m) ? ['requests'] : []).concat(Units.seesBrief(m) ? ['leads', 'subs'] : [], m.isAdmin ? ['bugs'] : []);
    COLS.concat(extra).forEach(function (name) {
      unsubs.push(db.collection(name).onSnapshot(function (snap) {
        // Id попадает в разметку (data-arg и т. п.): документы с «чужими» символами в id не берём — защита от подстановки кода.
        Object.keys(base).forEach(function (k) { if (k.indexOf(name + '/') === 0) delete base[k]; });
        snap.docs.forEach(function (d) { base[name + '/' + d.id] = JSON.stringify(d.data()); });
        Store.load(name, snap.docs.filter(function (d) { return /^[\w-]+$/.test(d.id); }).map(function (d) { var x = d.data(); x.id = d.id; return x; }));
      }, function (e) { console.warn('sync', name, e.code); }));
    });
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
      Store.setting('me', null); return setState('out');
    }
    Store.setting('me', user.uid);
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
      if (state !== 'in') sync(m);
      state = 'in'; App.show();
    }, function () { if (auth.currentUser && auth.currentUser.uid === user.uid) setState('apply'); });
  }

  function start() {
    if (!cfg) return;
    Store.attach({
      // Поле id храним в имени документа, внутри не дублируем.
      write: function (name, rec) {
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
    human: human
  };

  document.addEventListener('DOMContentLoaded', start);
})();
