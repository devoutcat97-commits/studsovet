/* Оформление поверх модулей: «Мой день», режим собрания, путь подготовки, нагрузка, итоги месяца,
   доработки задач, объявлений, профиля и пустых экранов. Подменяет экраны при регистрации,
   а уже показанные дорисовывает — сами модули не меняются. */
(function () {
  'use strict';

  var esc = UI.esc, DAY = 864e5;
  var MON_NOM = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
  var WDAY = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];
  var MON_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

  // Экраны модулей регистрируются позже этого файла — перехватываем и подменяем нужные.
  var wraps = {}, reg = App.screen;
  App.screen = function (name, def) { reg(name, wraps[name] ? wraps[name](def) : def); };

  function el(html, cls) { var s = document.createElement('section'); s.className = 'screen on' + (cls ? ' ' + cls : ''); s.innerHTML = html; return s; }
  function hm(d) { return d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function open() { return Store.list('tasks').filter(function (t) { return t.status !== 'done'; }); }
  function people() { return Store.list('members').filter(function (m) { return m.status === 'active'; }); }
  function short(name) { var p = (name || '—').split(' '); return p[1] ? p[0] + ' ' + p[1][0] + '.' : p[0]; }
  function back(to, title) { return '<div class="bar"><button class="ib" data-go="' + to + '" aria-label="Назад"><svg class="i"><use href="#back"/></svg></button><h1>' + title + '</h1></div>'; }
  function ring(pct, size) {
    var C = 2 * Math.PI * 26;
    return '<svg class="lring" viewBox="0 0 64 64" style="width:' + size + 'px;height:' + size + 'px" aria-hidden="true"><circle cx="32" cy="32" r="26"/>' +
      '<circle class="fg" cx="32" cy="32" r="26" style="stroke-dasharray:' + C.toFixed(1) + ';stroke-dashoffset:' + (C * (1 - pct)).toFixed(1) + '"/></svg>';
  }
  function evPct(id) {
    var ts = Store.list('tasks').filter(function (t) { return t.eventId === id; });
    return { done: ts.filter(function (t) { return t.status === 'done'; }).length, total: ts.length, ts: ts };
  }

  // Плитка с цифрой в шапке: значок, число, подпись. Без числа — только значок (например, «всё в срок»).
  function stat(go, icon, n, label, cls) {
    return '<button data-go="' + go + '"' + (cls ? ' class="' + cls + '"' : '') + '><svg class="i"><use href="#' + icon + '"/></svg>' +
      (n === '' ? '' : '<b class="num">' + n + '</b>') + '<span>' + label + '</span></button>';
  }

  // Звезда из логотипа, упрощённая: фигурка с поднятой рукой и контур звезды — водяной знак в шапке.
  var STAR = '<svg class="hstar" viewBox="0 0 512 512" aria-hidden="true"><circle class="h" cx="148" cy="143" r="25"/>' +
    '<path class="s" pathLength="1000" d="M62 190L178 186Q206 148 222 95Q234 214 206 256Q172 300 136 374Q148 282 141 252Z"/>' +
    '<path class="s" pathLength="1000" d="M245 76Q284 168 330 184L448 182Q352 236 336 280Q344 330 370 432Q300 364 226 340Q186 354 146 392Q182 348 226 328Q300 344 350 402Q324 322 324 280Q338 232 398 196L326 197Q270 172 245 76Z"/></svg>';

  // ---------- 1. «Мой день» вместо сводки ----------
  wraps.home = function (def) {
    return {
      render: function (arg) {
        var me = App.me(), now = new Date();
        var mine = Tasks.pick('mine', me).filter(function (t) { return t.status !== 'done'; })
          .sort(function (a, b) { return new Date(a.deadline) - new Date(b.deadline); });
        var late = mine.filter(function (t) { return UI.isOverdue(t, now); });
        var evs = Store.list('events').filter(function (e) { return new Date(e.date) >= new Date(now.toDateString()); })
          .sort(function (a, b) { return new Date(a.date) - new Date(b.date); });
        var focus = mine[0];
        var soon = evs.filter(function (e) { return new Date(e.date) >= now; })[0]; // уже прошедшее сегодня ближайшим не считаем
        var nm = me.name.replace(/\s*\(.*?\)/g, '').trim().split(/\s+/)[0];

        var html = '<div class="scroll"><header class="hero dayhero">' + STAR + '<div class="htop"><span class="logo"><img src="icons/logo-128.png" alt="Логотип студсовета"></span>' +
          '<span class="hdate">' + UI.longDate(now) + '</span><button class="ib hb" data-go="search" aria-label="Поиск"><svg class="i"><use href="#search"/></svg></button></div>' +
          '<p class="hhi">' + UI.greeting(now) + ',</p><h1 class="hname">' + esc(nm) + '</h1>' +
          // Три цифры вместо длинной фразы: читается за секунду.
          '<div class="hstats">' + stat('tasks', 'tasks', mine.length, UI.plural(mine.length, 'задача', 'задачи', 'задач'), '') +
          (late.length ? stat('tasks', 'alert', late.length, 'просрочено', 'bad') : stat('tasks', 'ok', '', mine.length ? 'всё в срок' : 'долгов нет', 'ok')) +
          stat('events', 'cal', evs.filter(function (e) { return UI.daysBetween(now, new Date(e.date)) <= 7; }).length, UI.plural(evs.filter(function (e) { return UI.daysBetween(now, new Date(e.date)) <= 7; }).length, 'событие', 'события', 'событий') + ' за неделю', '') +
          '</div></header><div class="home">';

        // Главное сейчас: самая срочная задача, а если задач нет — ближайшее мероприятие.
        if (focus) {
          var fl = UI.isOverdue(focus, now), fev = focus.eventId && Store.get('events', focus.eventId);
          html += '<div class="card focus' + (fl ? ' bad' : '') + '"><p class="fk">' + (fl ? 'Просрочено — сначала это' : 'Сейчас главное') + '</p>' +
            '<button class="ft" data-go="task" data-arg="' + focus.id + '">' + esc(focus.title) + '</button>' +
            '<p class="fm"><svg class="i"><use href="#clock"/></svg>' + esc(UI.dueLabel(focus.deadline, now)) + (fev ? ' · ' + esc(fev.title) : '') + '</p>' +
            '<div class="fb"><button class="btn" data-done="' + focus.id + '"><svg class="i"><use href="#ok"/></svg>Готово</button>' +
            '<button class="btn ghost" data-go="task" data-arg="' + focus.id + '">Открыть</button></div></div>';
        } else if (soon) {
          html += '<div class="card focus"><p class="fk">Ближайшее мероприятие</p><button class="ft" data-go="event" data-arg="' + soon.id + '">' + esc(soon.title) + '</button>' +
            '<p class="fm"><svg class="i"><use href="#cal"/></svg>' + UI.longDate(new Date(soon.date)) + ', ' + hm(new Date(soon.date)) + '</p></div>';
        }

        // Лента дня: задачи и мероприятия сегодня по времени.
        var items = mine.filter(function (t) { return t !== focus && UI.daysBetween(now, new Date(t.deadline)) === 0 && !UI.isOverdue(t, now); })
          .map(function (t) { return { d: new Date(t.deadline), t: t }; })
          .concat(evs.filter(function (e) { return UI.daysBetween(now, new Date(e.date)) === 0; }).map(function (e) { return { d: new Date(e.date), e: e }; }))
          .sort(function (a, b) { return a.d - b.d; });
        var rest = late.filter(function (t) { return t !== focus; });
        if (window.Santa) html += Santa.card(me);
        html += onboarding(me);
        html += '<div class="card"><h2>Сегодня</h2>' + (rest.length ? '<button class="lag lagb" data-go="tasks"><svg class="i"><use href="#alert"/></svg><span style="flex:1">Ещё ' + rest.length + ' ' + UI.plural(rest.length, 'просроченная', 'просроченные', 'просроченных') + '<small>' + esc(rest.map(function (t) { return t.title; }).join(', ')) + '</small></span><svg class="i"><use href="#next"/></svg></button>' : '') +
          (items.map(function (x) {
            var past = x.d < now;
            return x.t ? '<button class="row tl' + (past ? ' past' : '') + '" data-go="task" data-arg="' + x.t.id + '"><span class="tt num">' + hm(x.d) + '</span><span class="tdot"></span><span style="flex:1"><b>' + esc(x.t.title) + '</b><small>Срок задачи</small></span></button>'
              : '<button class="row tl' + (past ? ' past' : '') + '" data-go="event" data-arg="' + x.e.id + '"><span class="tt num">' + hm(x.d) + '</span><span class="tdot ev" style="--u:' + Units.color(x.e.unitId) + '"></span><span style="flex:1"><b>' + esc(x.e.title) + '</b><small>' + esc(x.e.place || 'Мероприятие') + '</small></span></button>';
          }).join('') || (rest.length ? '' : '<p class="hint" style="padding:8px 0 2px">На сегодня больше ничего</p>')) + '</div>';

        // Неделя, мои задачи, мероприятия, объявления — карточки прежней сводки, оформленные новым стилем.
        // Кольцо «Готово X из Y» не берём: те же цифры уже в плитках шапки.
        var old = def.render(arg);
        var s = el(html + '</div></div>'), box = s.querySelector('.home');
        old.querySelectorAll('.home > .card').forEach(function (c) {
          if (!c.classList.contains('stat')) box.appendChild(c);
        });
        Tasks.bindChecks(s, me);
        Events.bindDecisions(s, me);
        return s;
      }
    };
  };

  // ---------- Первые шаги: поставить на экран, включить пуши, фото. Пункт гаснет сам, когда сделан ----------
  var ONB = 'ss:onb-off';
  function installed() { return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; }
  function onboarding(me) {
    var hidden = false; try { hidden = !!localStorage.getItem(ONB); } catch (e) { /* ok */ }
    var cloud = window.Cloud && Cloud.enabled;
    var steps = [
      ['inst', 'Поставь приложение на экран «Домой»', 'Так оно открывается одним касанием и присылает уведомления', installed()],
      ['push', 'Включи уведомления', 'Новые задачи, сроки и важные объявления', !cloud || (window.Push && Push.enabled())],
      ['ava', 'Поставь фото', 'Чтобы тебя узнавали в задачах и комментариях', !!Store.get('avatars', me.id)]
    ];
    // Скрытая карточка всё равно возвращается, пока не включены уведомления: без них человек пропускает задачи и объявления.
    if (hidden) steps = steps.filter(function (x) { return x[0] === 'push'; });
    var left = steps.filter(function (x) { return !x[3]; }).length;
    if (!left) return '';
    return '<div class="card onb"><h2>С чего начать <span class="hint num">' + (steps.length - left) + ' из ' + steps.length + '</span>' +
      (hidden ? '' : '<button class="link" data-onb-off>Скрыть</button>') + '</h2>' + steps.map(function (x) {
        return '<button class="row" data-onb="' + x[0] + '"' + (x[3] ? ' disabled' : '') + '><span class="check' + (x[3] ? ' done' : '') + '" aria-hidden="true">' + (x[3] ? '<svg class="i" style="width:16px;height:16px"><use href="#ok"/></svg>' : '') + '</span>' +
          '<span style="flex:1;text-align:left"><b>' + x[1] + '</b><small>' + x[2] + '</small></span>' + (x[3] ? '' : '<svg class="i"><use href="#next"/></svg>') + '</button>';
      }).join('') + '</div>';
  }
  function howToInstall() {
    var ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var text = ios ? '1. Открой этот сайт в Safari.\n2. Нажми «Поделиться» (квадрат со стрелкой вверх).\n3. Выбери «На экран „Домой“» и нажми «Добавить».\n4. Дальше открывай приложение с иконки — только так на iPhone приходят уведомления.\n5. В приложении с иконки войди ещё раз: почтой и паролем (Google там может не открыться).'
      : '1. Открой этот сайт в Chrome.\n2. Нажми ⋮ в правом верхнем углу.\n3. Выбери «Добавить на главный экран» или «Установить приложение».\n4. Дальше открывай приложение с иконки.';
    var d = document.createElement('dialog'); d.className = 'dlg';
    d.innerHTML = '<p class="dt">Как поставить на экран</p><p style="white-space:pre-line;font-size:15px;line-height:1.5">' + text + '</p><div class="da"><button class="btn sm">Понятно</button></div>';
    document.body.appendChild(d);
    var close = function () { if (d.open) d.close(); d.remove(); };
    d.addEventListener('click', function (e) { if (e.target === d || e.target.closest('.btn')) close(); });
    d.addEventListener('cancel', function (e) { e.preventDefault(); close(); });
    d.showModal();
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-onb]'), off = e.target.closest('[data-onb-off]');
    if (off) { try { localStorage.setItem(ONB, '1'); } catch (er) { /* ok */ } App.show(); }
    if (!b || b.disabled) return;
    if (b.dataset.onb === 'inst') howToInstall();
    if (b.dataset.onb === 'push') App.go('more');
    if (b.dataset.onb === 'ava') App.go('profile');
  });

  // ---------- 2. Режим собрания: слайды для проектора ----------
  var slide = 0, clock = null, meetWho = [];
  wraps.projector = function () {
    return {
      noTabs: true,
      render: function () {
        var now = new Date(), today = new Date(now.toDateString()), all = open();
        var late = all.filter(function (t) { return UI.isOverdue(t, now); }).sort(function (a, b) { return new Date(a.deadline) - new Date(b.deadline); });
        var doneWeek = Store.list('tasks').filter(function (t) { return t.status === 'done' && t.doneAt && (now - new Date(t.doneAt)) < 7 * DAY; }).length;
        var evs = Store.list('events').filter(function (e) { return new Date(e.date) >= today; }).sort(function (a, b) { return new Date(a.date) - new Date(b.date); });
        var who = function (id) { var m = Store.get('members', id); return m ? m.name : '—'; };

        var slides = [];
        slides.push(['Сводка', '<div class="kpis">' +
          kpi(evs.filter(function (e) { return UI.daysBetween(now, new Date(e.date)) < 14; }).length, 'мероприятий за 2 недели') +
          kpi(all.length, 'задач в работе') + kpi(late.length, 'просрочено', late.length ? 'bad' : 'ok') + kpi(doneWeek, 'сделано за неделю', 'ok') + '</div>']);

        var ids = {}; Store.list('tasks').forEach(function (t) { ids[t.unitId] = 1; });
        slides.push(['Отделы и активы', '<div class="ugrid">' + Object.keys(ids).map(function (id) {
          var ts = Store.list('tasks').filter(function (t) { return t.unitId === id; }), d = ts.filter(function (t) { return t.status === 'done'; }).length;
          var l = ts.filter(function (t) { return UI.isOverdue(t, now); }).length, u = Units.unit(id);
          return '<div class="ucard" style="--u:' + Units.color(id) + '"><b>' + esc(u ? u.name : id) + '</b><span class="big num">' + d + '<small> из ' + ts.length + '</small></span>' +
            '<span class="progress"><i style="width:' + Math.round(d / (ts.length || 1) * 100) + '%"></i></span><small class="' + (l ? 'late' : 'okc') + '">' + (l ? 'Просрочено: ' + l : 'Всё в срок') + '</small></div>';
        }).join('') + '</div>']);

        slides.push(['Ближайшие мероприятия', '<div class="evl">' + (evs.slice(0, 4).map(function (e) {
          var p = evPct(e.id), pct = p.total ? p.done / p.total : 0, n = UI.daysBetween(now, new Date(e.date));
          return '<div class="evi" style="--u:' + Units.color(e.unitId) + '">' + ring(pct, 96) + '<span class="evp num">' + (p.total ? Math.round(pct * 100) + '%' : '—') + '</span>' +
            '<span style="flex:1"><b>' + esc(e.title) + '</b><small>' + UI.longDate(new Date(e.date)) + ', ' + hm(new Date(e.date)) + (e.place ? ' · ' + esc(e.place) : '') + '</small></span>' +
            '<span class="cdn">' + (n === 0 ? 'сегодня' : n === 1 ? 'завтра' : 'через ' + n + ' ' + UI.plural(n, 'день', 'дня', 'дней')) + '</span></div>';
        }).join('') || '<p class="pnone">Ничего не запланировано</p>') + (evs.length > 4 ? '<p class="pmore">и ещё ' + (evs.length - 4) + '</p>' : '') + '</div>']);

        slides.push(['Просрочено', late.length ? '<ul class="pl">' + late.slice(0, 7).map(function (t) {
          return '<li><span>' + esc(t.title) + '</span><span class="pw2">' + esc(Tasks.names(t)) + ' · <span class="late">' + esc(UI.dueLabel(t.deadline, now)) + '</span></span></li>';
        }).join('') + '</ul>' + (late.length > 7 ? '<p class="pmore">и ещё ' + (late.length - 7) + '</p>' : '') : '<p class="pnone big">Всё в срок</p>']);

        slides.push(['Нагрузка', loadBars(people(), now, 8)]);

        // Решения собрания: записываем прямо на экране, и каждое сразу становится задачей.
        var me = App.me(), canAdd = Units.all.every(function (u) { return Units.canManage(me, u.id); }); // как в правилах базы: руководство, секретарь и те, кому разрешено создавать
        // Одно решение на нескольких людей — это несколько задач с общим decisionId; в списке показываем одной строкой.
        var groups = {}, dec = [];
        Store.list('tasks').filter(function (t) { return t.fromMeeting && UI.daysBetween(new Date(t.createdAt), now) === 0; })
          .sort(function (a, b) { return a.createdAt < b.createdAt ? -1 : 1; })
          .forEach(function (t) { var k = t.decisionId || t.id; if (!groups[k]) { groups[k] = { t: t, who: [] }; dec.push(groups[k]); } groups[k].who.push(t.assigneeUid); });
        if (!meetWho.length) meetWho = [me.id];
        slides.push(['Решения собрания', '<div class="dec">' +
          (canAdd ? '<form class="decf"><input class="inp" name="t" required maxlength="140" placeholder="Что решили сделать" aria-label="Решение">' +
            '<button type="button" class="inp pickbtn" id="mwho" aria-label="Кто отвечает: ' + esc(UI.peopleLabel(meetWho, me.id)) + '. Изменить"><span>' + esc(UI.peopleLabel(meetWho, me.id)) + '</span><svg class="i"><use href="#users"/></svg></button>' +
            '<select class="inp" name="d" aria-label="Срок"><option value="1">Завтра</option><option value="3">Через 3 дня</option><option value="7" selected>Через неделю</option><option value="14">Через 2 недели</option></select>' +
            '<button class="btn"><svg class="i"><use href="#plus"/></svg>Записать</button></form>' : '') +
          (dec.length ? '<ol class="decl">' + dec.map(function (g, i) {
            return '<li><span class="dn num">' + (i + 1) + '</span><span style="flex:1"><b>' + esc(g.t.title) + '</b><small>' + esc(g.who.map(function (u) { return short(who(u)); }).join(', ')) + ' · ' + esc(UI.dueLabel(g.t.deadline, now)) + '</small></span><svg class="i"><use href="#ok"/></svg></li>';
          }).join('') + '</ol>' : '<p class="pnone">Пока ничего не записано. Каждое решение сразу станет задачей у ответственного.</p>') + '</div>']);

        if (slide >= slides.length) slide = 0;
        var html = '<div class="meet"><header class="phead"><span class="logo"><img src="icons/logo-128.png" alt=""></span><span style="flex:1"><b>Собрание студсовета</b><span>' + UI.longDate(now) + '</span></span>' +
          '<span class="pclock num" id="pclock"></span><button class="ib" id="pfull" aria-label="На весь экран"><svg class="i"><use href="#screen"/></svg></button>' +
          '<button class="ib" data-go="more" aria-label="Выйти из режима собрания"><svg class="i"><use href="#close"/></svg></button></header>' +
          '<div class="stage">' + slides.map(function (s, i) { return '<section class="slide' + (i === slide ? ' on' : '') + '" tabindex="' + (i === slide ? 0 : -1) + '" aria-hidden="' + (i !== slide) + '"><h2>' + s[0] + '</h2>' + s[1] + '</section>'; }).join('') + '</div>' +
          '<footer class="mnav"><button class="ib" data-sl="-1" aria-label="Предыдущий слайд"><svg class="i"><use href="#back"/></svg></button>' +
          '<span class="dots2">' + slides.map(function (s, i) { return '<button data-to="' + i + '" aria-label="Слайд ' + (i + 1) + ': ' + s[0] + '"' + (i === slide ? ' aria-current="true"' : '') + '></button>'; }).join('') + '</span>' +
          '<button class="ib" data-sl="1" aria-label="Следующий слайд"><svg class="i"><use href="#next"/></svg></button></footer></div>';
        var s = el(html, 'projector');
        function go(i) {
          slide = (i + slides.length) % slides.length;
          s.querySelectorAll('.slide').forEach(function (x, k) { x.classList.toggle('on', k === slide); x.setAttribute('aria-hidden', k !== slide); x.tabIndex = k === slide ? 0 : -1; });
          s.querySelectorAll('.dots2 button').forEach(function (x, k) { if (k === slide) x.setAttribute('aria-current', 'true'); else x.removeAttribute('aria-current'); });
        }
        s.addEventListener('click', function (e) {
          var b = e.target.closest('[data-sl]'), d = e.target.closest('[data-to]');
          if (b) go(slide + +b.dataset.sl); else if (d) go(+d.dataset.to);
        });
        s._go = function (k) { go(slide + k); };
        var df = s.querySelector('.decf'), mw = s.querySelector('#mwho');
        if (mw) mw.addEventListener('click', function () { UI.pickPeople(meetWho, 'Кто отвечает').then(function (ids) { if (ids) { meetWho = ids; App.refresh(); } setTimeout(function () { var b = document.querySelector('#mwho'); if (b) b.focus(); }); }); });
        if (df) df.addEventListener('submit', function (e) {
          e.preventDefault();
          var dl = new Date(); dl.setDate(dl.getDate() + +df.d.value); dl.setHours(18, 0, 0, 0);
          var at = new Date().toISOString(), did = Date.now().toString(36), title = df.t.value.trim();
          if (!title) { df.t.value = ''; df.t.focus(); return UI.toast('Напиши, что решили сделать.'); }
          meetWho.forEach(function (uid) {
            var w = Store.get('members', uid) || { positions: [] };
            var nt = Store.put('tasks', { title: title, assigneeUid: uid, deadline: dl.toISOString(), unitId: (w.positions[0] || { unitId: 'lead' }).unitId,
              status: 'todo', createdBy: App.me().id, createdAt: at, fromMeeting: true, decisionId: did });
            if (window.Push) Push.notify('task', nt.id);
          });
          UI.toast('Записано. Ответственные: ' + UI.peopleLabel(meetWho));
          meetWho = [];
          App.show(); setTimeout(function () { var i = document.querySelector('.decf .inp'); if (i) i.focus(); });
        });
        function tick() { var c = s.querySelector('#pclock'); if (!c || !c.isConnected) return clearInterval(clock); c.textContent = hm(new Date()); }
        clearInterval(clock); clock = setInterval(tick, 10000); setTimeout(tick);
        s.querySelector('#pfull').addEventListener('click', function () {
          if (document.fullscreenElement) document.exitFullscreen(); else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen();
        });
        return s;
      }
    };
  };
  function kpi(n, label, cls) { return '<div class="kpi' + (cls ? ' ' + cls : '') + '"><b class="num">' + n + '</b><span>' + label + '</span></div>'; }
  // Стрелки и пробел листают слайды, как в презентации.
  document.addEventListener('keydown', function (e) {
    var s = document.querySelector('.meet'); if (!s || document.querySelector('dialog[open]') || e.target.closest('input,select,textarea') || (e.key === ' ' && e.target.closest('button'))) return;
    var k = { ArrowRight: 1, ArrowDown: 1, ' ': 1, PageDown: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1 }[e.key];
    if (k) { e.preventDefault(); s.closest('.screen')._go(k); }
  });

  // ---------- 3. Путь подготовки в карточке мероприятия ----------
  var STAGES = [['За 2 недели', 10], ['За неделю', 4], ['Накануне', 1], ['День события', -999]];
  function stageOf(t, evDate) { var d = UI.daysBetween(new Date(t.deadline), evDate); for (var i = 0; i < STAGES.length; i++) if (d >= STAGES[i][1]) return i; return 3; }
  wraps.event = function (def) {
    return {
      tab: def.tab,
      render: function (id) {
        var s = def.render(id), ev = Store.get('events', id);
        if (!ev) return s;
        var now = new Date(), evD = new Date(ev.date), p = evPct(id);
        if (!p.total) return s;
        var cur = stageOf({ deadline: now.toISOString() }, evD), past = evD < now;
        var lag = {};
        p.ts.forEach(function (t) { if (UI.isOverdue(t, now)) Tasks.who(t).forEach(function (u) { lag[u] = (lag[u] || 0) + 1; }); });
        var stops = STAGES.map(function (st, i) {
          var ts = p.ts.filter(function (t) { return stageOf(t, evD) === i; }), d = ts.filter(function (t) { return t.status === 'done'; }).length;
          var bad = ts.some(function (t) { return UI.isOverdue(t, now); });
          var cls = ts.length && d === ts.length ? 'done' : bad ? 'bad' : (!past && i === cur) ? 'cur' : '';
          return '<li class="' + cls + '"><span class="pdot">' + (cls === 'done' ? '<svg class="i"><use href="#ok"/></svg>' : cls === 'bad' ? '!' : '') + '</span><b>' + st[0] + '</b><small class="num">' + (ts.length ? d + ' из ' + ts.length : '—') + '</small></li>';
        }).join('');
        var pct = p.done / p.total;
        var card = document.createElement('div');
        card.className = 'card path';
        card.innerHTML = '<div class="phd">' + ring(pct, 64) + '<span class="pp num">' + Math.round(pct * 100) + '%</span><span style="flex:1"><b>' + (past ? 'Мероприятие прошло' : pct === 1 ? 'Всё готово' : 'Путь подготовки') + '</b><small>' +
          (past ? 'Сделано ' + p.done + ' из ' + p.total : UI.daysBetween(now, evD) === 0 ? 'Событие сегодня, осталось ' + (p.total - p.done) + ' ' + UI.plural(p.total - p.done, 'пункт', 'пункта', 'пунктов') : 'До события ' + Math.max(0, UI.daysBetween(now, evD)) + ' ' + UI.plural(UI.daysBetween(now, evD), 'день', 'дня', 'дней') + ', осталось ' + (p.total - p.done) + ' ' + UI.plural(p.total - p.done, 'пункт', 'пункта', 'пунктов')) + '</small></span></div>' +
          '<ol class="track">' + stops + '</ol>' +
          (Object.keys(lag).length ? '<p class="lag"><svg class="i"><use href="#alert"/></svg><span>Отстают: ' + Object.keys(lag).map(function (u) { return esc(short((Store.get('members', u) || {}).name)) + ' (' + lag[u] + ')'; }).join(', ') + '</span></p>' : '');
        var prep = [].filter.call(s.querySelectorAll('.card'), function (c) { var h = c.querySelector('h2'); return h && h.textContent.indexOf('Подготовка') === 0; })[0];
        if (prep) prep.parentNode.insertBefore(card, prep);
        return s;
      }
    };
  };

  // ---------- 4. Нагрузка по людям ----------
  function loadBars(list, now, limit) {
    var rows = list.map(function (m) {
      var ts = open().filter(function (t) { return Tasks.has(t, m.id); });
      return { m: m, n: ts.length, l: ts.filter(function (t) { return UI.isOverdue(t, now); }).length };
    }).sort(function (a, b) { return b.n - a.n || b.l - a.l; });
    if (limit) rows = rows.slice(0, limit);
    var max = Math.max(4, rows[0] ? rows[0].n : 0);
    return '<div class="load">' + rows.map(function (r) {
      var tag = r.n >= 4 ? '<span class="tag late">перегружен</span>' : r.n === 0 ? '<span class="tag ok">свободен</span>' : '';
      return '<div class="lrow"><span class="ln"><b>' + esc(short(r.m.name)) + '</b>' + tag + '</span>' +
        '<span class="lbar" role="img" aria-label="' + r.n + ' в работе, просрочено ' + r.l + '"><i class="lo" style="width:' + ((r.n - r.l) / max * 100) + '%"></i><i class="ll" style="width:' + (r.l / max * 100) + '%"></i></span>' +
        '<span class="lnum num">' + r.n + (r.l ? ' <small class="late">·' + r.l + '</small>' : '') + '</span></div>';
    }).join('') + '</div>';
  }
  App.screen('load', {
    tab: 'more',
    render: function () {
      var me = App.me(), now = new Date();
      var mine = me.positions.map(function (p) { return p.unitId; });
      if (!Units.canManageAny(me)) return el(back('more', 'Нагрузка') + UI.empty('users', 'Нет доступа', 'Раздел для тех, кто ставит задачи.'));
      var list = Units.all.every(function (u) { return Units.canManage(me, u.id); }) ? people() : people().filter(function (m) { return (m.positions || []).some(function (p) { return mine.indexOf(p.unitId) >= 0; }); });
      return el(back('more', 'Нагрузка') + '<div class="scroll" tabindex="0"><div class="card"><p class="hint" style="margin-bottom:8px">Сколько у каждого задач в работе. Оранжевая часть — просроченные. Новое поручение лучше дать тому, у кого полоска короче.</p>' +
        loadBars(list, now) + '</div></div>');
    }
  });

  // ---------- 5. Итоги месяца картинкой ----------
  function monthStats(now) {
    var y = now.getFullYear(), mo = now.getMonth();
    var inM = function (iso) { var d = new Date(iso); return d.getFullYear() === y && d.getMonth() === mo; };
    var evs = Store.list('events').filter(function (e) { return inM(e.date); });
    var held = evs.filter(function (e) { return new Date(e.date) <= now; });
    var done = Store.list('tasks').filter(function (t) { return t.status === 'done' && inM(t.doneAt || t.deadline); });
    var guests = held.reduce(function (s, e) { return s + (+e.attendees || 0); }, 0);
    var who = {}; done.forEach(function (t) { Tasks.who(t).forEach(function (u) { who[u] = 1; }); });
    var by = {}; done.forEach(function (t) { by[t.unitId] = (by[t.unitId] || 0) + 1; });
    var top = Object.keys(by).sort(function (a, b) { return by[b] - by[a]; })[0];
    return { title: MON_NOM[mo], gen: MON_GEN[mo], held: held.length, planned: evs.length - held.length, done: done.length, guests: guests, people: Object.keys(who).length, top: top && Units.unit(top) ? Units.unit(top).name : '' };
  }
  function drawCard(cv, st) {
    var W = 1080, H = 1350, c = cv.getContext('2d'), F = 'Onest, system-ui, sans-serif';
    cv.width = W; cv.height = H;
    c.fillStyle = '#951A1D'; c.fillRect(0, 0, W, H);
    // Крупная звезда-водяной знак, как в шапке приложения.
    c.save(); c.translate(820, 300); c.scale(26, 26); c.globalAlpha = .08; c.fillStyle = '#fff';
    c.translate(-12, -12); c.fill(new Path2D('M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6L12 16.8 6.6 19.6l1.1-6L3.2 9.4l6.1-.8z'));
    c.restore();
    // Логотип в белом круге и название — как заставка приложения.
    c.fillStyle = '#fff'; c.beginPath(); c.arc(132, 132, 44, 0, 7); c.fill();
    if (logo.complete && logo.naturalWidth) c.drawImage(logo, 100, 100, 64, 64);
    c.font = '600 36px ' + F; c.fillText('Студенческий совет', 196, 124);
    c.globalAlpha = .8; c.font = '500 28px ' + F; c.fillText('Алтайский филиал РАНХиГС', 196, 164); c.globalAlpha = 1;
    c.font = '700 124px ' + F; c.fillText('Итоги', 92, 340); c.fillText(st.gen, 92, 470);
    // Подписи — в две строки, чтобы не упирались в край плитки.
    var P = UI.plural, cells = [[st.held, P(st.held, 'мероприятие', 'мероприятия', 'мероприятий'), 'проведено'], [st.done, P(st.done, 'задача', 'задачи', 'задач'), P(st.done, 'закрыта', 'закрыто', 'закрыто')],
      [st.guests || '—', P(st.guests, 'участник', 'участника', 'участников'), P(st.guests, 'пришёл', 'пришло', 'пришло')], [st.people, P(st.people, 'человек', 'человека', 'человек'), 'в деле']];
    cells.forEach(function (x, i) {
      var cx = 92 + (i % 2) * 460, cy = 560 + Math.floor(i / 2) * 300;
      c.fillStyle = 'rgba(255,255,255,.1)'; round(c, cx, cy, 436, 270, 36); c.fill();
      c.fillStyle = '#fff'; c.font = '700 116px ' + F; c.fillText(String(x[0]), cx + 40, cy + 134);
      c.font = '500 34px ' + F; c.fillText(x[1], cx + 40, cy + 196); c.fillText(x[2], cx + 40, cy + 238);
    });
    if (st.top) {
      c.fillStyle = '#F6BC25'; round(c, 92, 1170, 896, 96, 48); c.fill();
      c.fillStyle = '#1F1A19'; c.font = '600 34px ' + F; var tx = '★  Самые продуктивные: ' + st.top, fs = 34;
      while (fs > 20 && c.measureText(tx).width > 816) { fs--; c.font = '600 ' + fs + 'px ' + F; }
      c.fillText(tx, 132, 1230);
    }
  }
  var logo = new Image(); logo.src = 'icons/logo-128.png';
  function round(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  var monthPrev = null;
  App.screen('month', {
    tab: 'more',
    render: function () {
      // В первые дни месяца нужнее итоги прошлого: за новый ещё почти нет цифр.
      var now = new Date(), prev = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59);
      if (monthPrev === null) monthPrev = now.getDate() < 8;
      var st = monthStats(monthPrev ? prev : now);
      var s = el(back('more', 'Итоги месяца') + '<div class="scroll"><div class="segm msel" role="group" aria-label="Месяц">' + [prev, now].map(function (d, i) { return '<button data-mp="' + (1 - i) + '" aria-pressed="' + (monthPrev === !i) + '">' + MON_NOM[d.getMonth()] + '</button>'; }).join('') + '</div><div class="card"><canvas class="mcard" role="img" aria-label="Итоги: ' + st.title + '. Проведено мероприятий ' + st.held + ', закрыто задач ' + st.done + ', участников ' + (st.guests || 0) + '"></canvas>' +
        '<button class="btn" id="msave" style="margin-top:14px"><svg class="i"><use href="#down"/></svg>Сохранить картинку</button>' +
        '<p class="hint" style="margin-top:8px">Картинка для поста в соцсетях студсовета. Цифры считаются сами: мероприятия ' + st.gen + ', закрытые задачи и участники из отчётов.' + (st.planned ? ' Ещё впереди: ' + st.planned + ' ' + UI.plural(st.planned, 'мероприятие', 'мероприятия', 'мероприятий') + '.' : '') + '</p></div></div>');
      var cv = s.querySelector('canvas');
      s.querySelector('.msel').addEventListener('click', function (e) { var b = e.target.closest('[data-mp]'); if (b) { monthPrev = b.dataset.mp === '1'; App.show(); } });
      // Рисуем, когда загрузились шрифт и логотип, иначе на картинке будет системный шрифт и пустой круг.
      (document.fonts ? document.fonts.ready : Promise.resolve()).then(function () { return logo.decode ? logo.decode().catch(function () {}) : null; })
        .then(function () { drawCard(cv, st); });
      s.querySelector('#msave').addEventListener('click', function () {
        cv.toBlob(function (b) {
          var name = 'itogi-' + st.title + '.png', f = window.File && new File([b], name, { type: 'image/png' });
          // На телефоне — системное «Поделиться» (сохранить в фото, отправить), иначе обычное скачивание.
          if (f && navigator.canShare && navigator.canShare({ files: [f] })) return navigator.share({ files: [f] }).catch(function () {});
          var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove();
          setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
        });
      });
      return s;
    }
  });

  // Пункты в «Ещё»: нагрузка — руководителям, итоги — всем; «Режим проектора» становится «Режимом собрания».
  // Экран «Ещё» объявлен в app.js раньше этого файла, поэтому дописываем пункты, когда он появляется на странице.
  new MutationObserver(function () {
    var pj = document.querySelector('#view [data-go=projector]');
    if (pj && !pj.dataset.lab) addMore(pj);
  }).observe(document.getElementById('view'), { childList: true });
  function addMore(pj) {
    var me = App.me();
    pj.dataset.lab = '1';
    {
          pj.querySelector('b').textContent = 'Режим собрания';
          pj.querySelector('small').textContent = 'Слайды для проектора: отделы, мероприятия, просрочки';
          var add = (Units.canManageAny(me) ? '<button class="row" data-go="load"><svg class="i"><use href="#users"/></svg><span style="flex:1"><b>Нагрузка</b><small>У кого сколько задач — кому дать новое</small></span><svg class="i"><use href="#next"/></svg></button>' : '') +
            '<button class="row" data-go="month"><svg class="i"><use href="#star"/></svg><span style="flex:1"><b>Итоги месяца</b><small>Картинка с цифрами для соцсетей</small></span><svg class="i"><use href="#next"/></svg></button>';
          pj.insertAdjacentHTML('beforebegin', add);
    }
  }

  // ---------- Крупная карточка ближайшего мероприятия в «Событиях» ----------
  wraps.events = function (def) {
    return {
      render: function (a) {
        var s = def.render(a), now = new Date(), seg = s.querySelector('.segm.vsw');
        var ev = Store.list('events').filter(function (e) { return new Date(e.date) >= now; }).sort(function (x, y) { return new Date(x.date) - new Date(y.date); })[0];
        if (!ev || !seg || !s.querySelector('.group')) return s;
        var p = evPct(ev.id), n = UI.daysBetween(now, new Date(ev.date)), d = new Date(ev.date), cover = (window.Cloud && Cloud.need && Cloud.need('covers', ev.id, function (db) { return db.collection('covers').doc(ev.id); }), Store.get('covers', ev.id));
        seg.insertAdjacentHTML('afterend', '<button class="nextev" data-go="event" data-arg="' + ev.id + '" style="--u:' + Units.color(ev.unitId) + '">' +
          (cover ? '<img src="' + esc(cover.data) + '" alt="">' : '') +
          '<span class="nk">Ближайшее</span><b class="nt">' + esc(ev.title) + '</b>' +
          '<span class="nm">' + UI.longDate(d) + ', ' + hm(d) + (ev.place ? ' · ' + esc(ev.place) : '') + '</span>' +
          '<span class="nf"><span class="nc"><b class="num">' + (n === 0 ? 'Сегодня' : n === 1 ? 'Завтра' : n) + '</b>' + (n > 1 ? UI.plural(n, 'день', 'дня', 'дней') : '') + '</span>' +
          (p.total ? '<span class="np"><span class="progress"><i style="width:' + Math.round(p.done / p.total * 100) + '%"></i></span>готово ' + p.done + ' из ' + p.total + '</span>' : '') + '</span></button>');
        return s;
      }
    };
  };

  // ---------- Задачи: прогресс недели, метка отдела, мягкая подсветка просроченных ----------
  // Строки задач рисует tasks.js; здесь только дополняем их цветом подразделения.
  function paintRows(root) {
    var now = new Date();
    root.querySelectorAll('.row [data-done]').forEach(function (b) {
      var t = Store.get('tasks', b.dataset.done), r = b.closest('.row');
      if (!t || r.dataset.u) return;
      r.dataset.u = t.unitId; r.style.setProperty('--u', Units.color(t.unitId));
      r.classList.add('trow');
      if (UI.isOverdue(t, now)) r.classList.add('tlate');
    });
  }
  wraps.tasks = function (def) {
    return {
      render: function (a) {
        var s = def.render(a), me = App.me(), now = new Date();
        var wk = Tasks.pick('mine', me).filter(function (t) { return Math.abs(UI.daysBetween(now, new Date(t.deadline))) <= 7; });
        var d = wk.filter(function (t) { return t.status === 'done'; }).length, pct = wk.length ? d / wk.length : 0;
        var chips = s.querySelector('.chips');
        if (chips && wk.length) chips.insertAdjacentHTML('afterend', '<div class="wkbar"><div class="wkt"><b>Моя неделя</b><span class="num">' + d + ' из ' + wk.length + '</span></div>' +
          '<span class="progress"><i style="width:' + Math.round(pct * 100) + '%"></i></span>' +
          '<small>' + (pct === 1 ? 'Всё готово — отличная неделя' : pct >= .5 ? 'Больше половины позади' : 'Неделя только набирает ход') + '</small></div>');
        s.querySelectorAll('.chips .chip').forEach(function (c) { c.textContent = c.textContent.replace('Подразделения', 'Отделы'); });
        paintRows(s);
        return s;
      }
    };
  };

  // ---------- Карточка задачи: шапка с отсчётом, шаги статуса, комментарии как чат ----------
  wraps.task = function (def) {
    return {
      tab: def.tab,
      render: function (id) {
        var s = def.render(id), t = Store.get('tasks', id), me = App.me();
        if (!t || t.deleted) return s;
        var now = new Date(), d = new Date(t.deadline), n = UI.daysBetween(now, d), late = UI.isOverdue(t, now), done = t.status === 'done';
        var u = Units.unit(t.unitId), ev = t.eventId && Store.get('events', t.eventId);
        var big = done ? 'Готово' : late ? 'Просрочено' : n === 0 ? 'Сегодня' : n === 1 ? 'Завтра' : n + ' ' + UI.plural(n, 'день', 'дня', 'дней');
        var cap = done ? 'задача закрыта' : late ? (n < 0 ? 'на ' + -n + ' ' + UI.plural(-n, 'день', 'дня', 'дней') : 'срок был в ' + hm(d)) : n <= 1 ? 'до ' + hm(d) : 'до срока';
        var first = s.querySelector('.scroll > .card');
        if (first) {
          first.classList.add('tcard');
          first.insertAdjacentHTML('beforebegin', '<div class="thero' + (late ? ' bad' : done ? ' ok' : '') + '" style="--u:' + Units.color(t.unitId) + '">' +
            '<span class="tu">' + esc(u ? Tasks.unitName(u.id) : 'Задача') + (ev ? ' · ' + esc(ev.title) : '') + '</span>' +
            '<h2>' + esc(t.title) + '</h2><div class="tcd"><b class="num">' + big + '</b><span>' + cap + '</span></div></div>');
          var h = first.querySelector('h2'); if (h) h.remove();
          var tg = first.querySelector('.tag.late'); if (tg) tg.remove();
          var sg = first.querySelector('.segm'); if (sg) sg.classList.add('steps');
        }
        // Если кнопки статуса недоступны, прокрутку надо уметь сфокусировать с клавиатуры.
        var sc = s.querySelector('.scroll'); if (sc) sc.tabIndex = 0;
        s.querySelectorAll('.comment').forEach(function (c) { var w = c.querySelector('small'); if (w && w.textContent.indexOf('Ты') === 0) c.classList.add('me'); });
        return s;
      }
    };
  };

  // ---------- Объявления: заметные важные, полоска «прочитали», кнопка во всю ширину ----------
  wraps.news = function (def) {
    return {
      render: function (a) {
        var s = def.render(a);
        s.querySelectorAll('.scroll > .card').forEach(function (c) {
          if (c.querySelector('.tag.gold')) c.classList.add('ncard', 'imp');
          else c.classList.add('ncard');
          var l = c.querySelector('[data-go=reads]'), m = l && l.textContent.match(/(\d+) из (\d+)/);
          if (m) l.insertAdjacentHTML('beforebegin', '<span class="rdbar"><span class="progress"><i style="width:' + Math.round(m[1] / (m[2] || 1) * 100) + '%"></i></span></span>');
        });
        return s;
      }
    };
  };

  // ---------- Профиль: мой вклад за 4 недели ----------
  wraps.profile = function (def) {
    return {
      tab: def.tab,
      render: function (a) {
        var s = def.render(a), me = App.me(), now = new Date(), tiles = s.querySelector('.tiles');
        if (!tiles) return s;
        var weeks = [3, 2, 1, 0].map(function (w) {
          return Tasks.pick('mine', me).filter(function (t) {
            if (t.status !== 'done') return false;
            var ago = Math.floor((now - new Date(t.doneAt || t.deadline)) / (7 * DAY));
            return ago === w;
          }).length;
        });
        var max = Math.max(1, Math.max.apply(null, weeks)), total = weeks.reduce(function (x, y) { return x + y; }, 0);
        var evN = Store.list('events').filter(function (e) { return new Date(e.date) < now && (e.ownerUid === me.id || Store.get('going', e.id + '_' + me.id) || Store.list('tasks').some(function (t) { return t.eventId === e.id && Tasks.has(t, me.id); })); }).length;
        tiles.insertAdjacentHTML('afterend', '<div class="card contrib"><h2>Мой вклад <span class="hint">за 4 недели</span></h2>' +
          (total ? '<div class="bars" role="img" aria-label="Закрыто задач по неделям: ' + weeks.join(', ') + '">' + weeks.map(function (n, i) {
            return '<span class="bw"><span class="bn num">' + n + '</span><i style="height:' + Math.max(6, n / max * 100) + '%"' + (i === 3 ? ' class="now"' : '') + '></i><small>' + ['3 нед. назад', '2 нед. назад', 'прошлая', 'эта'][i] + '</small></span>';
          }).join('') + '</div>' : '<p class="cempty"><svg class="i"><use href="#ok"/></svg>Закрой первую задачу — здесь появится график по неделям.</p>') + '<p class="hint">Закрыто: ' + total + ' ' + UI.plural(total, 'задача', 'задачи', 'задач') + ', участие в ' + evN + ' ' + UI.plural(evN, 'мероприятии', 'мероприятиях', 'мероприятиях') + '.</p></div>');
        return s;
      }
    };
  };

  // ---------- Пустые экраны: календарный листок вместо кружка и одна кнопка «что сделать» ----------
  // Кнопка зависит от прав: создать может руководитель, остальным — куда пойти дальше.
  function emptyAction(title, me) {
    var mg = Units.canManageAny(me);
    return {
      'Задач нет': mg ? ['newtask', 'Создать задачу'] : ['events', 'Посмотреть мероприятия'],
      'Пока ничего не закрыто': null, // мы уже в «Задачах» — кнопка никуда бы не вела
      'Мероприятий пока нет': mg ? ['fromtpl', 'Создать мероприятие'] : ['propose', 'Предложить мероприятие'],
      'Пока нет': ['events', 'Выбрать мероприятие'],
      'Пока пусто': ['events', 'Открыть мероприятия'],
      'Объявлений нет': Units.canAnnounce(me) ? ['newnews', 'Написать объявление'] : null,
      'Ничего не нашлось': null
    }[title] || null;
  }
  function paintEmpty(root) {
    var me = App.me(); if (!me) return;
    root.querySelectorAll('.empty:not([data-lab])').forEach(function (e) {
      e.dataset.lab = '1';
      var ico = e.querySelector('.eico'), b = e.querySelector('b');
      if (ico) ico.outerHTML = '<span class="eleaf" aria-hidden="true"><span class="eband"></span>' + (ico.querySelector('svg') ? ico.querySelector('svg').outerHTML : '') + '</span>';
      var a = b && emptyAction(b.textContent, me);
      if (a && a[0] === location.hash.slice(1).split('/')[0] || /^#leads/.test(location.hash)) a = null;
      if (a && !e.classList.contains('sm')) e.insertAdjacentHTML('beforeend', '<button class="btn eact" data-go="' + a[0] + '">' + a[1] + '</button>');
      else if (a) e.insertAdjacentHTML('beforeend', '<button class="link eact" data-go="' + a[0] + '">' + a[1] + '</button>');
    });
  }

  // Объявления: сколько прочитали — видно всем, а не только автору.
  function paintReads(root) {
    root.querySelectorAll('.ncard:not([data-rd])').forEach(function (c) {
      c.dataset.rd = '1';
      var ack = c.querySelector('[data-ack]'), okTag = c.querySelector('.tag.ok');
      if (c.querySelector('.rdbar') || !(ack || okTag)) return;
      var ann = Store.get('announcements', c.dataset.ann);
      if (!ann) return;
      var all = News.audience(ann).filter(function (m) { return m.id !== ann.authorUid; });
      var rd = all.filter(function (m) { return Store.get('reads', ann.id + '_' + m.id); }).length;
      (ack || okTag).insertAdjacentHTML('afterend', '<span class="rdbar"><span class="progress"><i style="width:' + Math.round(rd / (all.length || 1) * 100) + '%"></i></span><small>Прочитали ' + rd + ' из ' + all.length + '</small></span>');
    });
  }

  // Строка состояния телефона красится цветом theme-color. Подбираем его под то, что сейчас вверху экрана:
  // на сводке — цвет бордовой шапки, на остальных — цвет верхней панели. Так полоса сливается с экраном.
  function syncBars() {
    var m = document.querySelector('meta[name=theme-color]'); if (!m) return;
    var top = document.querySelector('#view .dayhero, #view .hero, #view .bar, #view .phead') || document.body;
    var c = getComputedStyle(top).backgroundColor;
    if (!c || c === 'rgba(0, 0, 0, 0)' || c === 'transparent') c = getComputedStyle(document.body).backgroundColor;
    m.setAttribute('content', c);
  }
  new MutationObserver(function () { setTimeout(syncBars, 30); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  new MutationObserver(syncBars).observe(document.getElementById('view'), { childList: true });
  // Верхняя панель темнеет при прокрутке — догоняем цвет.
  document.addEventListener('scroll', function () { clearTimeout(syncBars.t); syncBars.t = setTimeout(syncBars, 320); }, true);
  syncBars();

  // Строки задач, пустые экраны и отметки прочтения на любом экране — дорисовываем после показа.
  new MutationObserver(function () { var v = document.getElementById('view'); paintRows(v); paintEmpty(v); paintReads(v); }).observe(document.getElementById('view'), { childList: true });

})();
