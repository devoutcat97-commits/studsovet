/* Тайный Санта: участие с пожеланием, жеребьёвка у руководства, анонимные вопросы подопечному.
   Пары хранятся так, что каждый читает только свою (firestore.rules → santaPair). */
(function () {
  'use strict';

  var esc = UI.esc;
  var MON = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  var shown = null; // кто открыл имя подопечного: до перезагрузки и только для этого человека (телефоном может пользоваться другой)
  var editing = false;
  function el(html) { var s = document.createElement('section'); s.className = 'screen on'; s.innerHTML = html; return s; }
  function cfg() { return Store.get('santa', 'cfg'); }
  function name(id) { var m = Store.get('members', id); return m ? m.name.replace(/\s*\(.*?\)/g, '') : 'Кто-то'; }
  function day(iso) { if (!iso) return ''; var p = iso.split('-'); return +p[2] + ' ' + MON[+p[1] - 1]; }
  // В игре только те, кто сейчас в составе: вышедший не должен остаться без подарка или без дарителя.
  function players() {
    return Store.list('santaIn').filter(function (x) { var m = Store.get('members', x.id); return m && m.status === 'active'; });
  }
  // Моя пара текущей жеребьёвки (старая после перезапуска не считается).
  function pair(me) {
    var c = cfg(), p = Store.get('santaPair', me.id);
    return c && c.drawn && p && p.round === c.round ? p : null;
  }
  function qs(to, round) {
    return Store.list('santaQ').filter(function (q) { return q.to === to && q.round === round; })
      .sort(function (a, b) { return a.at < b.at ? -1 : 1; });
  }

  // Перемешать и замкнуть в круг: каждый дарит следующему. Так никто не дарит сам себе и нет «закрытых» пар внутри.
  function draw(ids) {
    var a = ids.slice(), r = new Uint32Array(a.length);
    crypto.getRandomValues(r);
    for (var i = a.length - 1; i > 0; i--) { var j = r[i] % (i + 1), t = a[i]; a[i] = a[j]; a[j] = t; }
    return a.map(function (g, k) { return [g, a[(k + 1) % a.length]]; });
  }

  function info(c) {
    return [c.budget ? 'Подарок до ' + c.budget : '', c.date ? 'обмен ' + day(c.date) : ''].filter(Boolean).join(', ');
  }

  // Карточка на «Сводке»: одна строка, ведёт в раздел.
  function card(me) {
    var c = cfg();
    if (!c) return Units.isTop(me) && window.Winter && Winter.season() ? row('Запусти Тайного Санту', 'Участники сами нажмут «Участвую», жеребьёвка — по кнопке') : '';
    var p = pair(me), inn = Store.get('santaIn', me.id);
    if (p) {
      var ask = qs(me.id, c.round).filter(function (q) { return !q.answer; }).length;
      return row(ask ? 'Твой Санта спрашивает: ' + ask + ' ' + UI.plural(ask, 'вопрос', 'вопроса', 'вопросов') : 'Ты Тайный Санта', ask ? 'Ответь — так Санта поймёт, что подарить' : 'Открой, кому даришь подарок', !!ask);
    }
    if (c.drawn) return '';
    var n = players().length;
    return row(inn ? 'Ты в игре' : 'Тайный Санта', (inn ? 'Ждём жеребьёвку · ' : 'Нажми «Участвую» · ') + n + ' ' + UI.plural(n, 'участник', 'участника', 'участников'));
  }
  // Цветной подарок для карточки: красная коробка, золотая лента и бант.
  var GIFT = '<svg viewBox="0 0 32 32"><rect x="6" y="15" width="20" height="13" rx="2" fill="#C8262C"/><rect x="16" y="15" width="10" height="13" rx="2" fill="#A81E23"/>' +
    '<rect x="4.5" y="11" width="23" height="5.5" rx="1.6" fill="#E3393F"/><rect x="14" y="11" width="4" height="17" fill="#F6BC25"/><rect x="14" y="16.5" width="4" height="1.4" fill="#C98E0F"/>' +
    '<path d="M16 11C12.5 4.5 6.5 6 8.6 9.6 9.8 11.6 13 11.3 16 11ZM16 11C19.5 4.5 25.5 6 23.4 9.6 22.2 11.6 19 11.3 16 11Z" fill="#FFD45C" stroke="#C98E0F" stroke-width=".9"/><circle cx="16" cy="11" r="2" fill="#E9A916"/></svg>';
  function row(title, sub, hot) {
    return '<div class="card santa-c"><button class="row" data-go="santa"><span class="gift" aria-hidden="true">' + GIFT + '</span>' +
      '<span style="flex:1;text-align:left"><b>' + esc(title) + '</b><small>' + esc(sub) + '</small></span>' +
      (hot ? '<span class="tag gold">Новое</span>' : '<svg class="i"><use href="#next"/></svg>') + '</button></div>';
  }

  // Ёлка: ряды игрушек [высота, сколько в ряду], ширина ряда — по силуэту ёлки. Мест хватает на 30 человек.
  var ROWS = [[98, 1], [114, 2], [146, 2], [172, 4], [200, 3], [222, 5], [246, 6], [264, 7]];
  function half(y) {
    return Math.max(y >= 40 && y <= 120 ? (y - 40) / 80 * 55 : 0, y >= 90 && y <= 190 ? (y - 90) / 100 * 80 : 0, y >= 150 && y <= 270 ? (y - 150) / 120 * 110 : 0);
  }
  var SLOTS = [];
  ROWS.forEach(function (r) { var hw = half(r[0]) * .78; for (var i = 0; i < r[1]; i++) SLOTS.push([150 + hw * (2 * (i + .5) / r[1] - 1), r[0]]); });
  // Места занимаем вразброс, а не сверху вниз: даже 3–4 игрушки украшают всю ёлку.
  SLOTS = SLOTS.map(function (s, i) { return [s, (i * 17) % SLOTS.length]; }).sort(function (a, b) { return a[1] - b[1]; }).map(function (x) { return x[0]; });
  var TREE = '<svg viewBox="0 0 300 300" aria-hidden="true"><defs><linearGradient id="tg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2E9A50"/><stop offset="1" stop-color="#125128"/></linearGradient></defs>' +
    '<rect x="137" y="268" width="26" height="26" rx="3" fill="#7A4A26"/>' +
    '<path d="M150 150L40 270H260Z" fill="url(#tg)"/><path d="M150 90L70 190H230Z" fill="url(#tg)"/><path d="M150 40L95 120H205Z" fill="url(#tg)"/>' +
    '<path class="tsn" d="M97 119Q123 112 150 118T203 119M72 189Q110 180 150 187T228 189M42 269Q95 258 150 266T258 269"/>' +
    '<path class="tin" d="M114 98Q150 122 188 100M86 160Q150 192 214 164M58 226Q150 266 242 230"/>' +
    '<path class="tstar" d="M150 12l6.5 13.5 15 2-11 10.5 2.7 14.7L150 45.6l-13.2 7.1 2.7-14.7-11-10.5 15-2z"/></svg>';
  var seen = {};
  function initials(id) { return UI.initials(name(id)); }
  function tree(ps, me) {
    var fresh = !document.querySelector('#view .santa-scr'), k = 0; // зашли на экран — игрушки вешаются заново
    var balls = ps.slice().sort(function (a, b) { return a.at < b.at ? -1 : 1; }).slice(0, SLOTS.length).map(function (x, i) {
      var s = SLOTS[i], neu = fresh || !seen[x.id]; seen[x.id] = 1;
      return '<button class="tb c' + (i % 5) + (x.id === me.id ? ' me' : '') + (neu ? ' drop' : '') + '" data-who="' + esc(name(x.id)) + '" aria-label="' + esc(name(x.id)) + '" style="left:' + (s[0] / 3).toFixed(1) + '%;top:' + (s[1] / 3).toFixed(1) + '%' +
        (neu ? ';animation-delay:' + (k++ * 90) + 'ms' : '') + '">' + esc(initials(x.id)) + '</button>';
    }).join('');
    var n = ps.length;
    return '<div class="card stree"><div class="tree">' + TREE + balls + '</div><p class="tcap"><b>' + (n ? 'Уже участвуют: ' + n : 'Ёлка пока пустая') + '</b>' +
      (n ? 'У каждого участника своя игрушка. Нажми на неё, чтобы увидеть имя.' : 'Нажми «Участвую» и повесь первую игрушку!') + '</p></div>';
  }
  function hero(c) {
    var days = c && c.date ? Math.round((new Date(c.date + 'T00:00:00') - new Date(new Date().toDateString())) / 864e5) : null;
    return '<header class="shero"><div class="shtop"><button class="ib hb" data-go="more" aria-label="Назад"><svg class="i"><use href="#back"/></svg></button></div>' +
      '<h1 class="stitle">Тайный <em>Санта</em></h1>' +
      (c && info(c) ? '<p class="ssub">' + esc(info(c)) + '</p>' : '<p class="ssub">Дарим подарки друг другу — анонимно</p>') +
      (days > 0 ? '<div class="scount"><b class="num">' + days + '</b><span>' + UI.plural(days, 'день', 'дня', 'дней') + ' до обмена<br>подарками</span></div>'
        : days === 0 ? '<div class="scount"><b><svg class="i"><use href="#gift"/></svg></b><span>Сегодня<br>обмен подарками!</span></div>' : '') + '</header>';
  }
  function screen(c, body) {
    var s = el('<div class="scroll">' + hero(c) + '<div class="sbody">' + body + '</div></div>');
    s.classList.add('santa-scr');
    if (window.Winter) Winter.dress(s.querySelector('.shero'), 'santa');
    return s;
  }
  var pop = false; // подарок только что открыли — карточка с именем появляется эффектно

  App.screen('santa', {
    tab: 'more',
    render: function () {
      var me = App.me(), c = cfg(), top = Units.isTop(me), html = '';
      if (!Store.ready('santa') || !Store.ready('santaIn')) return screen(null, '<div class="card skc" aria-busy="true" aria-label="Загружаем"><span class="sk" style="width:60%"></span><span class="sk" style="width:90%"></span></div>');
      if (!c || (editing && top)) {
        // decf: экран перерисуется, когда придут данные, а набранное останется.
        html = top ? '<form class="card form decf" id="start" novalidate><h2>' + (c ? 'Бюджет и дата' : 'Запустить Тайного Санту') + '</h2>' + (c ? '' : '<p class="hint">Участники сами нажмут «Участвую» и напишут пожелание. Когда все соберутся, нажмёшь «Провести жеребьёвку».</p>') +
          '<label class="f">Бюджет подарка<input class="inp" name="budget" maxlength="40" placeholder="например, 500 ₽" value="' + esc(c ? c.budget : '') + '"></label>' +
          '<label class="f">Дата обмена подарками<input class="inp" type="date" name="date" value="' + esc(c ? c.date : '') + '"></label>' +
          '<button class="btn gold">' + (c ? 'Сохранить' : 'Запустить') + '</button>' + (c ? '<button type="button" class="btn ghost" id="cancel">Отмена</button>' : '') + '</form>'
          : '<div class="card">' + UI.empty('gift', 'Пока не запущен', 'Когда руководство запустит Тайного Санту, здесь появится кнопка «Участвую».', true) + '</div>';
        return bind(screen(c, html), me);
      }
      var inn = Store.get('santaIn', me.id), ps = players(), p = pair(me);

      if (!c.drawn) {
        // До жеребьёвки: ёлка с участниками, «Участвую» с пожеланием, передумать.
        html += tree(ps, me);
        html += '<form class="card form decf sjoin" id="join" novalidate><h2>' + (inn ? 'Твоя игрушка уже на ёлке' : 'Повесь свою игрушку на ёлку') + '</h2>' +
          '<label class="f">Что бы ты хотел(а) получить<textarea class="inp" name="wish" rows="3" maxlength="500" required placeholder="Например: люблю чай, настолки, всё с котиками">' + esc(inn ? inn.wish : '') + '</textarea></label>' +
          '<button class="btn gold"><svg class="i"><use href="#gift"/></svg>' + (inn ? 'Сохранить пожелание' : 'Участвую') + '</button>' +
          (inn ? '<button type="button" class="btn ghost" id="leave">Не участвую</button>' : '') + '</form>';
      } else if (p && shown !== me.id) {
        // Коробка с подарком: открывается касанием, внутри — имя подопечного.
        html += '<div class="card sgift"><p class="fk">Жеребьёвка прошла</p><h2>Твой подарок уже здесь</h2>' +
          '<button class="gbox" id="reveal" aria-label="Открыть подарок и узнать, кому даришь"><span class="glid"><span class="gbow"><i></i><i></i></span></span><span class="gbody"></span></button>' +
          '<p class="hint">Нажми на коробку: внутри имя того, кому ты даришь подарок. Его видишь только ты, даже руководство не знает пар.</p></div>';
      } else if (p) {
        var w = Store.get('santaIn', p.to), mine = qs(p.to, p.round);
        html += '<div class="card sreveal' + (pop ? ' pop' : '') + '"><p class="fk">Ты Тайный Санта для</p>' +
          '<div class="sto">' + UI.ava(Store.get('members', p.to), 'width:64px;height:64px;font-size:22px') + '<b>' + esc(name(p.to)) + '</b></div>' +
          '<div class="sletter"><small>Пожелание</small><p>' + (w && w.wish ? esc(w.wish) : '<span class="hint">Пожеланий не оставил(а). Спроси анонимно ниже.</span>') + '</p></div>' +
          '<p class="hint">Тсс! Никому не говори.' + (c.date ? ' Обмен подарками ' + day(c.date) + '.' : '') + '</p></div>';
        pop = false;
        // decf: приложение перерисует экран, когда придёт ответ, и не сотрёт набранный вопрос.
        html += '<form class="card form decf sask" id="ask" novalidate><h2><svg class="i"><use href="#send"/></svg>Анонимный вопрос</h2><p class="hint">Подопечный увидит вопрос, но не узнает, от кого он.</p>' +
          mine.map(function (q) { return '<div class="santa-q"><p>' + esc(q.text) + '</p>' + (q.answer ? '<p class="santa-a">' + esc(q.answer) + '</p>' : '<p class="hint">Ждём ответа</p>') + '</div>'; }).join('') +
          '<label class="f">Вопрос<input class="inp" name="q" maxlength="500" placeholder="Например: какой твой любимый цвет?"></label><p class="hint late" id="err" hidden></p><button class="btn">Спросить</button></form>';
      } else {
        html += '<div class="card"><p class="hint">' + (inn ? 'Подарок ещё в пути…' : 'В этот раз ты не участвуешь: жеребьёвка уже прошла.') + '</p></div>';
      }
      // Вопросы мне от моего Санты.
      if (c.drawn) {
        var tome = qs(me.id, c.round);
        if (tome.length) html += '<div class="card smail"><h2><svg class="i"><use href="#mega"/></svg>Твой Санта спрашивает</h2>' + tome.map(function (q) {
          return '<form class="santa-q" data-q="' + q.id + '"><p>' + esc(q.text) + '</p>' + (q.answer ? '<p class="santa-a">' + esc(q.answer) + '</p>'
            : '<div class="santa-ans"><input class="inp" name="a" maxlength="500" placeholder="Твой ответ" aria-label="Ответ"><button class="btn sm">Ответить</button></div>') + '</form>';
        }).join('') + '</div>';
        html += tree(ps, me);
      }
      if (top) {
        html += '<div class="card"><h2>Для руководства</h2>' +
          (!c.drawn ? '<button class="btn gold" id="draw"' + (ps.length < 3 ? ' disabled' : '') + '>Провести жеребьёвку</button>' +
            (ps.length < 3 ? '<p class="hint" style="margin-top:8px">Нужно хотя бы 3 участника.</p>' : '<p class="hint" style="margin-top:8px">Пары не увидишь даже ты. Всем придёт уведомление.</p>')
            : '<button class="btn ghost" id="redo">Отменить жеребьёвку</button>') +
          '<button class="btn ghost" id="edit" style="margin-top:10px">Изменить бюджет и дату</button>' +
          '<button class="btn ghost" id="endsanta" style="margin-top:10px;color:var(--late)">Завершить Тайного Санту</button></div>';
      }
      if (p && window.Cloud && Cloud.enabled) Cloud.need('santaQ', 'give-' + p.round, function (db) {
        return db.collection('santaQ').where('to', '==', p.to).where('round', '==', p.round);
      });
      return bind(screen(c, html), me);
    }
  });

  // Шоу жеребьёвки: игрушки участников кружатся и перемешиваются, потом — салют. Пары не показываем.
  function show(ids) {
    var o = document.createElement('div'), n = ids.length;
    o.className = 'drawshow'; o.setAttribute('role', 'status');
    o.innerHTML = '<div class="dsring">' + ids.map(function (id, i) {
      return '<span class="tb c' + (i % 5) + '" style="--a:' + (360 / n * i) + 'deg">' + esc(initials(id)) + '</span>';
    }).join('') + '</div><p class="dst">Перемешиваем…</p>';
    document.body.appendChild(o);
    var balls = o.querySelectorAll('.tb'), mix = setInterval(function () {
      var a = []; for (var i = 0; i < n; i++) a.push(360 / n * i);
      a.sort(function () { return Math.random() - .5; });
      balls.forEach(function (b, i) { b.style.setProperty('--a', a[i] + 'deg'); });
    }, 260);
    return {
      done: function () {
        clearInterval(mix); o.classList.add('boom');
        o.querySelector('.dsring').insertAdjacentHTML('beforeend', '<span class="dsgift" aria-hidden="true">' + GIFT + '</span>');
        if (window.Winter) { Winter.confetti(innerWidth / 2, innerHeight / 2 - 40, 70, 180); setTimeout(function () { Winter.confetti(innerWidth / 2, innerHeight / 2 - 40, 50, 140); }, 350); }
        o.querySelector('.dst').innerHTML = '<b>Пары готовы!</b>Каждый уже может открыть свой подарок. Кто кому дарит, не знает никто, даже ты.<button class="btn gold">Ура!</button>';
        o.querySelector('.btn').addEventListener('click', function () { o.classList.add('out'); setTimeout(o.remove.bind(o), 400); });
      },
      fail: function () { clearInterval(mix); o.remove(); }
    };
  }

  function bind(s, me) {
    var c = cfg(), now = function () { return new Date().toISOString(); };
    on('#start', 'submit', function (e) {
      e.preventDefault(); var f = e.target;
      // Берём свежие настройки: старый экран не должен перезапустить уже идущего Санту и сбросить жеребьёвку.
      if (cfg()) { editing = false; Store.put('santa', Object.assign(cfg(), { budget: f.budget.value.trim(), date: f.date.value || '' })); return App.show(); }
      Store.put('santa', { id: 'cfg', budget: f.budget.value.trim(), date: f.date.value || '', drawn: false, round: null, by: me.id, at: now() });
      UI.toast('Тайный Санта запущен'); App.show();
    });
    on('#join', 'submit', function (e) {
      e.preventDefault(); var had = Store.get('santaIn', me.id);
      if (cfg() && cfg().drawn) { UI.toast('Жеребьёвка уже прошла: записаться или выйти нельзя'); return App.show(); }
      // Пожелание обязательно: без него Санте приходится гадать.
      if (!e.target.wish.value.trim()) { UI.toast('Напиши, что хочешь получить: так Санте будет проще выбрать подарок'); e.target.wish.focus(); return; }
      Store.put('santaIn', { id: me.id, wish: e.target.wish.value.trim(), at: now() });
      UI.toast(had ? 'Пожелание сохранено' : 'Ты в игре! После жеребьёвки узнаешь, кому даришь.'); App.show();
    });
    on('#leave', 'click', function () {
      UI.confirm('Не участвовать в Тайном Санте?', 'Не участвую').then(function (ok) { if (ok) { Store.remove('santaIn', me.id); App.show(); } });
    });
    on('#reveal', 'click', function () {
      var b = this; if (b.classList.contains('open')) return;
      b.classList.add('open');
      setTimeout(function () { if (window.Winter) Winter.from(b, 60, 150); }, 380);
      setTimeout(function () { shown = me.id; pop = true; App.show(); }, 1100);
    });
    s.querySelectorAll('.tb[data-who]').forEach(function (b) {
      b.addEventListener('click', function () { b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); UI.toast(b.dataset.who + (b.classList.contains('me') ? ' — это ты' : '')); });
    });
    on('#ask', 'submit', function (e) {
      e.preventDefault(); var p = pair(me), t = e.target.q.value.trim(), err = s.querySelector('#err');
      if (!t) { err.hidden = false; err.textContent = 'Напиши вопрос.'; return; }
      Store.put('santaQ', { to: p.to, round: p.round, text: t, at: now() });
      e.target.q.value = ''; UI.toast('Вопрос отправлен анонимно'); App.show();
    });
    s.querySelectorAll('[data-q]').forEach(function (f) {
      f.addEventListener('submit', function (e) {
        e.preventDefault(); var a = f.a.value.trim(); if (!a) return;
        Store.patch('santaQ', f.dataset.q, { answer: a, answeredAt: now() }); UI.toast('Ответ отправлен'); App.show();
      });
    });
    on('#draw', 'click', function () {
      var ids = players().map(function (x) { return x.id; });
      UI.confirm('Провести жеребьёвку среди ' + ids.length + ' ' + UI.plural(ids.length, 'участника', 'участников', 'участников') + '? После неё записаться или выйти уже нельзя.', 'Провести').then(function (ok) {
        if (!ok) return;
        var round = Date.now(), next = Object.assign({}, cfg(), { drawn: true, round: round, drawnAt: now() });
        delete next.id;
        var ops = draw(ids).map(function (x) { return { col: 'santaPair', id: x[0], data: { to: x[1], round: round } }; })
          .concat([{ col: 'santa', id: 'cfg', data: next }]);
        var sh = show(ids), wait = new Promise(function (r) { setTimeout(r, 2800); });
        var done = function () {
          sh.done();
          // Уведомление всем — через обычное важное объявление (сервер уже умеет его рассылать).
          var a = Store.put('announcements', { title: 'Тайный Санта: жеребьёвка прошла', important: true, unitId: null, authorUid: me.id, at: now(),
            text: 'Открой «Ещё → Тайный Санта» и посмотри, кому даришь подарок. ' + (info(cfg()) ? info(cfg()) + '. ' : '') + 'Никому не говори!' });
          if (window.Push) Push.notify('announcement', a.id);
          App.show();
        };
        var job = window.Cloud && Cloud.enabled ? Cloud.batch(ops)
          : Promise.resolve(ops.forEach(function (o) { Store.put(o.col, Object.assign({ id: o.id }, o.data)); }));
        Promise.all([job, wait]).then(done, function (e) { sh.fail(); UI.toast('Не получилось: нет прав или нет сети (' + e.code + ').'); });
      });
    });
    on('#redo', 'click', function () {
      UI.confirm('Отменить жеребьёвку? Пары и вопросы пропадут, участники смогут записаться или выйти, потом проведёшь заново.', 'Отменить жеребьёвку', true).then(function (ok) {
        if (ok) { Store.put('santa', Object.assign(cfg(), { drawn: false, round: null })); App.show(); }
      });
    });
    on('#edit', 'click', function () { editing = true; App.show(); });
    on('#cancel', 'click', function () { editing = false; App.show(); });
    on('#endsanta', 'click', function () {
      UI.confirm('Завершить Тайного Санту? Участники, пожелания и пары удалятся. Запустить заново можно в любой момент.', 'Завершить', true).then(function (ok) {
        if (!ok) return;
        Store.list('santaIn').forEach(function (x) { Store.remove('santaIn', x.id); });
        Store.remove('santa', 'cfg'); App.show();
      });
    });
    function on(sel, ev, fn) { var x = s.querySelector(sel); if (x) x.addEventListener(ev, fn); }
    return s;
  }

  window.Santa = { card: card, draw: draw };
})();
