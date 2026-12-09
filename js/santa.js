/* Тайный Санта: участие с пожеланием, жеребьёвка у руководства, анонимные вопросы подопечному.
   Пары хранятся так, что каждый читает только свою (firestore.rules → santaPair). */
(function () {
  'use strict';

  var esc = UI.esc;
  var MON = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  var shown = null; // кто открыл имя подопечного: до перезагрузки и только для этого человека (телефоном может пользоваться другой)
  var editing = false;
  function el(html) { var s = document.createElement('section'); s.className = 'screen on'; s.innerHTML = html; return s; }
  function back(title) { return '<div class="bar"><button class="ib" data-go="more" aria-label="Назад"><svg class="i"><use href="#back"/></svg></button><h1>' + title + '</h1></div>'; }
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
  function row(title, sub, hot) {
    return '<div class="card santa-c"><button class="row" data-go="santa"><span class="gift" aria-hidden="true"><svg class="i"><use href="#gift"/></svg></span>' +
      '<span style="flex:1;text-align:left"><b>' + esc(title) + '</b><small>' + esc(sub) + '</small></span>' +
      (hot ? '<span class="tag gold">Новое</span>' : '<svg class="i"><use href="#next"/></svg>') + '</button></div>';
  }

  App.screen('santa', {
    tab: 'more',
    render: function () {
      var me = App.me(), c = cfg(), top = Units.isTop(me), html = '';
      if (!Store.ready('santa') || !Store.ready('santaIn')) return el(back('Тайный Санта') + '<div class="scroll" aria-busy="true" aria-label="Загружаем"><div class="card skc"><span class="sk" style="width:60%"></span><span class="sk" style="width:90%"></span></div></div>');
      if (!c || (editing && top)) {
        html = top ? '<form class="form" id="start" novalidate>' + (c ? '' : '<p class="hint">Участники сами нажмут «Участвую» и напишут пожелание. Когда все соберутся, нажмёшь «Провести жеребьёвку».</p>') +
          '<label class="f">Бюджет подарка<input class="inp" name="budget" maxlength="40" placeholder="например, 500 ₽" value="' + esc(c ? c.budget : '') + '"></label>' +
          '<label class="f">Дата обмена подарками<input class="inp" type="date" name="date" value="' + esc(c ? c.date : '') + '"></label>' +
          '<button class="btn">' + (c ? 'Сохранить' : 'Запустить Тайного Санту') + '</button>' + (c ? '<button type="button" class="btn ghost" id="cancel">Отмена</button>' : '') + '</form>'
          : UI.empty('gift', 'Пока не запущен', 'Когда руководство запустит Тайного Санту, здесь появится кнопка «Участвую».');
        return bind(el(back('Тайный Санта') + '<div class="scroll">' + html + '</div>'), me);
      }
      var inn = Store.get('santaIn', me.id), ps = players(), p = pair(me);
      html += '<div class="card santa-h"><span class="gift big" aria-hidden="true"><svg class="i"><use href="#gift"/></svg></span><div><b>' + esc(info(c) || 'Тайный Санта') + '</b>' +
        '<small>' + ps.length + ' ' + UI.plural(ps.length, 'участник', 'участника', 'участников') + (c.drawn ? ' · жеребьёвка прошла' : '') + '</small></div></div>';

      if (!c.drawn) {
        // До жеребьёвки: участвую / пожелание / передумать.
        html += '<form class="card form" id="join" novalidate><h2>' + (inn ? 'Ты участвуешь' : 'Участвуешь?') + '</h2>' +
          '<label class="f">Что бы ты хотел(а) получить <span class="hint">необязательно</span><textarea class="inp" name="wish" rows="3" maxlength="500" placeholder="Например: люблю чай, настолки, всё с котиками">' + esc(inn ? inn.wish : '') + '</textarea></label>' +
          '<button class="btn">' + (inn ? 'Сохранить пожелание' : 'Участвую') + '</button>' +
          (inn ? '<button type="button" class="btn ghost" id="leave">Не участвую</button>' : '') + '</form>';
        html += '<div class="card"><h2>Участвуют</h2>' + (ps.map(function (x) { return '<div class="row">' + UI.ava(Store.get('members', x.id)) + '<span style="flex:1"><b>' + esc(name(x.id)) + '</b></span></div>'; }).join('') ||
          '<p class="hint">Пока никого. Будь первым!</p>') + '</div>';
      } else if (p) {
        // Кому я дарю: имя прячем, пока сам не нажмёшь.
        var w = Store.get('santaIn', p.to), mine = qs(p.to, p.round);
        html += '<div class="card santa-r"><p class="fk">Ты даришь подарок</p>' + (shown === me.id
          ? '<div class="row" style="border:0;padding-left:0">' + UI.ava(Store.get('members', p.to), 'width:48px;height:48px;font-size:16px') + '<b class="santa-name">' + esc(name(p.to)) + '</b></div>' +
            '<p class="santa-w">' + (w && w.wish ? esc(w.wish) : '<span class="hint">Пожеланий не оставил(а) — спроси анонимно ниже.</span>') + '</p>'
          : '<button class="btn" id="reveal"><svg class="i"><use href="#eye"/></svg> Показать, кому</button><p class="hint" style="margin-top:8px">Никто, кроме тебя, этого не видит — даже руководство.</p>') + '</div>';
        // decf: приложение перерисует экран, когда придёт ответ, и не сотрёт набранный вопрос.
        if (shown === me.id) html += '<form class="card form decf" id="ask" novalidate><h2>Анонимный вопрос</h2><p class="hint">Подопечный увидит вопрос, но не узнает, от кого он.</p>' +
          mine.map(function (q) { return '<div class="santa-q"><p>' + esc(q.text) + '</p>' + (q.answer ? '<p class="santa-a">' + esc(q.answer) + '</p>' : '<p class="hint">Ждём ответа</p>') + '</div>'; }).join('') +
          '<label class="f">Вопрос<input class="inp" name="q" maxlength="500" placeholder="Например: какой твой любимый цвет?"></label><p class="hint late" id="err" hidden></p><button class="btn">Спросить</button></form>';
      } else {
        html += '<div class="card"><p class="hint">' + (inn ? 'Пара ещё загружается…' : 'Ты не участвуешь в этом году. Жеребьёвка уже прошла.') + '</p></div>';
      }
      // Вопросы мне от моего Санты.
      if (c.drawn) {
        var tome = qs(me.id, c.round);
        if (tome.length) html += '<div class="card"><h2>Твой Санта спрашивает</h2>' + tome.map(function (q) {
          return '<form class="santa-q" data-q="' + q.id + '"><p>' + esc(q.text) + '</p>' + (q.answer ? '<p class="santa-a">' + esc(q.answer) + '</p>'
            : '<div class="santa-ans"><input class="inp" name="a" maxlength="500" placeholder="Твой ответ" aria-label="Ответ"><button class="btn sm">Ответить</button></div>') + '</form>';
        }).join('') + '</div>';
      }
      if (top) {
        html += '<div class="card"><h2>Для руководства</h2>' +
          (!c.drawn ? '<button class="btn" id="draw"' + (ps.length < 3 ? ' disabled' : '') + '>Провести жеребьёвку</button>' +
            (ps.length < 3 ? '<p class="hint" style="margin-top:8px">Нужно хотя бы 3 участника.</p>' : '<p class="hint" style="margin-top:8px">Пары не увидишь даже ты. Всем придёт уведомление.</p>')
            : '<button class="btn ghost" id="redo">Отменить жеребьёвку</button>') +
          '<button class="btn ghost" id="edit" style="margin-top:10px">Изменить бюджет и дату</button>' +
          '<button class="btn ghost" id="endsanta" style="margin-top:10px;color:var(--late)">Завершить Тайного Санту</button></div>';
      }
      if (p && window.Cloud && Cloud.enabled) Cloud.need('santaQ', 'give-' + p.round, function (db) {
        return db.collection('santaQ').where('to', '==', p.to).where('round', '==', p.round);
      });
      return bind(el(back('Тайный Санта') + '<div class="scroll">' + html + '</div>'), me);
    }
  });

  function bind(s, me) {
    var c = cfg(), now = function () { return new Date().toISOString(); };
    on('#start', 'submit', function (e) {
      e.preventDefault(); var f = e.target;
      if (c) { editing = false; Store.put('santa', Object.assign(cfg(), { budget: f.budget.value.trim(), date: f.date.value || '' })); return App.show(); }
      Store.put('santa', { id: 'cfg', budget: f.budget.value.trim(), date: f.date.value || '', drawn: false, round: null, by: me.id, at: now() });
      UI.toast('Тайный Санта запущен'); App.show();
    });
    on('#join', 'submit', function (e) {
      e.preventDefault(); var had = Store.get('santaIn', me.id);
      Store.put('santaIn', { id: me.id, wish: e.target.wish.value.trim(), at: now() });
      UI.toast(had ? 'Пожелание сохранено' : 'Ты в игре! После жеребьёвки узнаешь, кому даришь.'); App.show();
    });
    on('#leave', 'click', function () {
      UI.confirm('Не участвовать в Тайном Санте?', 'Не участвую').then(function (ok) { if (ok) { Store.remove('santaIn', me.id); App.show(); } });
    });
    on('#reveal', 'click', function () { shown = me.id; App.show(); });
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
        var done = function () {
          // Уведомление всем — через обычное важное объявление (сервер уже умеет его рассылать).
          var a = Store.put('announcements', { title: 'Тайный Санта: жеребьёвка прошла', important: true, unitId: null, authorUid: me.id, at: now(),
            text: 'Открой «Ещё → Тайный Санта» и посмотри, кому даришь подарок. ' + (info(cfg()) ? info(cfg()) + '. ' : '') + 'Никому не говори!' });
          if (window.Push) Push.notify('announcement', a.id);
          UI.toast('Жеребьёвка прошла. Всем отправлено уведомление.'); App.show();
        };
        if (window.Cloud && Cloud.enabled) Cloud.batch(ops).then(done, function (e) { UI.toast('Не получилось: нет прав или нет сети (' + e.code + ').'); });
        else { ops.forEach(function (o) { Store.put(o.col, Object.assign({ id: o.id }, o.data)); }); done(); }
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
