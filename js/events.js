/* Мероприятия: список по месяцам, карточка с чек-листом, шаблоны, предложения. */
(function () {
  'use strict';

  var esc = UI.esc;
  var DAY = 864e5;

  // Встроенные шаблоны. daysBefore — за сколько дней до мероприятия срок пункта (минус — после).
  var BUILTIN = [
    { id: 'tpl-meeting', title: 'Собрание студсовета', builtin: true, items: [
      { text: 'Забронировать аудиторию', daysBefore: 5 }, { text: 'Составить повестку', daysBefore: 3 }, { text: 'Напомнить в чате', daysBefore: 1 }] },
    { id: 'tpl-lecture', title: 'Лекция / встреча с гостем', builtin: true, items: [
      { text: 'Пригласить гостя', daysBefore: 14 }, { text: 'Забронировать аудиторию', daysBefore: 7 },
      { text: 'Пост-анонс', daysBefore: 5 }, { text: 'Список гостей', daysBefore: 1 }] },
    { id: 'tpl-contest', title: 'Конкурс / турнир', builtin: true, items: [
      { text: 'Положение и правила', daysBefore: 21 }, { text: 'Найти жюри', daysBefore: 14 }, { text: 'Забронировать площадку', daysBefore: 14 },
      { text: 'Анонс и регистрация участников', daysBefore: 10 }, { text: 'Призы и грамоты', daysBefore: 5 }, { text: 'Пост с итогами', daysBefore: -1 }] },
    { id: 'tpl-trip', title: 'Выездное мероприятие', builtin: true, items: [
      { text: 'Согласовать с деканатом', daysBefore: 30 }, { text: 'Транспорт', daysBefore: 21 }, { text: 'Список участников', daysBefore: 14 },
      { text: 'Смета', daysBefore: 14 }, { text: 'Инструктаж участников', daysBefore: 2 }, { text: 'Отчёт о выезде', daysBefore: -2 }] }
  ];

  function templates() { return BUILTIN.concat(Store.list('templates')); }
  function tplById(id) { return templates().filter(function (t) { return t.id === id; })[0] || null; }

  // Пункты шаблона → задачи с конкретными сроками (в 18:00 дня срока).
  function fromTemplate(tpl, eventIso) {
    var ev = new Date(eventIso);
    return tpl.items.map(function (it) {
      var d = new Date(ev.getTime() - it.daysBefore * DAY);
      d.setHours(18, 0, 0, 0);
      return { title: it.text, deadline: d.toISOString() };
    });
  }
  // Обратно: задачи мероприятия → пункты шаблона.
  function toTemplate(ev, tasks) {
    return tasks.map(function (t) { return { text: t.title, daysBefore: UI.daysBetween(new Date(t.deadline), new Date(ev.date)) }; });
  }

  function canEditEvent(me, ev) { return Units.canManage(me, ev.unitId) || ev.ownerUid === me.id; }
  // Просьба «для всех» по серии — все её встречи, ещё ждущие решения.
  function askGroup(ev) { return Store.list('events').filter(function (e) { return e.wantAll && e.vis !== 'all' && (ev.seriesId ? e.seriesId === ev.seriesId : e.id === ev.id); }); }
  function eventTasks(id) { return Store.list('tasks').filter(function (t) { return t.eventId === id; }); }
  function progress(id) {
    var ts = eventTasks(id);
    return { done: ts.filter(function (t) { return t.status === 'done'; }).length, total: ts.length };
  }
  function el(html) { var s = document.createElement('section'); s.className = 'screen on'; s.innerHTML = html; return s; }
  function back(to, title) {
    return '<div class="bar"><button class="ib" data-go="' + to + '" aria-label="Назад"><svg class="i"><use href="#back"/></svg></button><h1>' + title + '</h1></div>';
  }
  function plate(ev) {
    var p = UI.plate(ev.date);
    return '<span class="plate u" style="--u:' + Units.color(ev.unitId) + '"><b class="num">' + p.day + '</b>' + p.mon + '</span>';
  }
  // «сегодня», «завтра», «через 5 дн.», «прошло».
  function countdown(iso, now) {
    var n = UI.daysBetween(now, new Date(iso));
    return n < 0 ? 'прошло' : n === 0 ? 'сегодня' : n === 1 ? 'завтра' : 'через ' + n + ' ' + UI.plural(n, 'день', 'дня', 'дней');
  }
  function going(id) { return Store.list('going').filter(function (g) { return g.eventId === id; }); }
  // Файл .ics: телефон предложит добавить мероприятие в свой календарь (на 2 часа, напоминание за час).
  function ics(ev) {
    var f = function (d) { return d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''); };
    var clean = function (t) { return String(t || '').replace(/[\\;,]/g, function (c) { return '\\' + c; }).replace(/\n/g, '\\n'); };
    var d = new Date(ev.date);
    var text = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//studsovet//RU', 'BEGIN:VEVENT', 'UID:' + ev.id + '@studsovet',
      'DTSTAMP:' + f(new Date()), 'DTSTART:' + f(d), 'DTEND:' + f(new Date(d.getTime() + 2 * 36e5)),
      'SUMMARY:' + clean(ev.title), ev.place ? 'LOCATION:' + clean(ev.place) : '', ev.idea ? 'DESCRIPTION:' + clean(ev.idea) : '',
      'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', 'DESCRIPTION:' + clean(ev.title), 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR']
      .filter(Boolean).join('\r\n');
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
    a.download = (ev.title || 'event').replace(/[^\wа-яё ]+/gi, '').slice(0, 40) + '.ics';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }
  function eventRow(ev, now) {
    var pr = progress(ev.id), past = new Date(ev.date) < now, gn = going(ev.id).length;
    var pct = pr.total ? Math.max(2, Math.round(pr.done / pr.total * 100)) : 0;
    var sub = [ev.place, pr.total ? (past ? 'Проведено · ' : 'готово ') + pr.done + ' из ' + pr.total : '', gn && !past ? 'идут ' + gn : ''].filter(Boolean).join(' · ');
    return '<button class="row" data-go="event" data-arg="' + ev.id + '"' + (past ? ' data-past' : '') + '>' + plate(ev) +
      '<span style="flex:1"><b>' + esc(ev.title) + '</b><small>' + esc(sub) + '</small>' +
      (pr.total && !past ? '<span class="progress"><i style="width:' + pct + '%"></i></span>' : '') + '</span></button>';
  }

  // Вид «Список / Календарь» и выбранный месяц/день календаря живут, пока открыто приложение.
  var view = 'list', cal = null, pick = null;
  var WD = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];
  function sameDay(a, b) { return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }
  function calendar(all, now) {
    if (!cal) cal = { y: now.getFullYear(), m: now.getMonth() };
    var first = new Date(cal.y, cal.m, 1), start = (first.getDay() + 6) % 7, days = new Date(cal.y, cal.m + 1, 0).getDate();
    var cells = '';
    for (var i = 0; i < start; i++) cells += '<span class="cd0"></span>';
    for (var d = 1; d <= days; d++) {
      var day = new Date(cal.y, cal.m, d), evs = all.filter(function (e) { return sameDay(new Date(e.date), day); });
      var cls = 'cday' + (sameDay(day, now) ? ' now' : '') + (pick && sameDay(day, pick) ? ' sel' : '') + ((start + d - 1) % 7 > 4 ? ' off' : '');
      cells += '<button class="' + cls + '" data-day="' + d + '" aria-label="' + d + ' ' + UI.monthTitle(day.toISOString()).split(' ')[0].toLowerCase() + (evs.length ? ', мероприятий: ' + evs.length : '') + '"' + (pick && sameDay(day, pick) ? ' aria-pressed="true"' : '') + '>' +
        '<b class="num">' + d + '</b><span class="dots">' + evs.slice(0, 3).map(function (e) { return '<i class="de" style="--u:' + Units.color(e.unitId) + '"></i>'; }).join('') + '</span></button>';
    }
    var title = UI.monthTitle(first.toISOString());
    var list = pick ? all.filter(function (e) { return sameDay(new Date(e.date), pick); }) : all.filter(function (e) { var x = new Date(e.date); return x.getFullYear() === cal.y && x.getMonth() === cal.m; });
    return '<div class="card calc"><div class="calh"><button class="ib" data-cal="-1" aria-label="Предыдущий месяц"><svg class="i"><use href="#back"/></svg></button><b>' + title + '</b>' +
      '<button class="ib" data-cal="1" aria-label="Следующий месяц"><svg class="i"><use href="#next"/></svg></button></div>' +
      '<div class="calg">' + WD.map(function (w, i) { return '<small' + (i > 4 ? ' class="off"' : '') + '>' + w + '</small>'; }).join('') + cells + '</div></div>' +
      '<p class="group">' + (pick ? UI.longDate(pick) : 'Весь месяц') + ' · ' + list.length + '</p>' +
      (list.length ? '<div class="card">' + list.map(function (e) { return eventRow(e, now); }).join('') + '</div>' : UI.empty('cal', pick ? 'В этот день ничего нет' : 'В этом месяце ничего нет', pick ? 'Выбери другой день.' : 'Перелистни месяц стрелками.', true));
  }

  App.screen('events', {
    render: function () {
      var me = App.me(), now = new Date(), today = new Date(now.toDateString());
      var all = Store.list('events').sort(function (a, b) { return new Date(a.date) - new Date(b.date); });
      var upcoming = all.filter(function (e) { return new Date(e.date) >= today; });
      var past = all.filter(function (e) { return new Date(e.date) < today; }).reverse().slice(0, 5);
      var mine = Store.list('proposals').filter(function (p) { return p.status === 'pending' && Units.canDecide(me, p); });
      var html = '<div class="segm vsw" role="group" aria-label="Вид"><button data-view="list" aria-pressed="' + (view === 'list') + '">Список</button><button data-view="cal" aria-pressed="' + (view === 'cal') + '">Календарь</button></div>';
      if (view === 'cal') html += calendar(all, now);
      else {
      // Серия встреч — одна просьба: одобряют сразу всю.
      var seen = {}, asks = Units.seesAll(me) ? upcoming.filter(function (e) { var k = e.seriesId || e.id; if (!e.wantAll || e.vis === 'all' || seen[k]) return false; return (seen[k] = true); }) : [];
      if (asks.length) html += '<p class="group">Просят открыть для всех · ' + asks.length + '</p><div class="card">' + asks.map(function (e) {
        var u = Units.unit(e.unitId), o = Store.get('members', e.ownerUid), n = askGroup(e).length;
        return '<div class="row" style="flex-wrap:wrap"><span style="flex:1"><b>' + esc(e.title) + '</b><small>' + esc(u ? u.name : '') + (o ? ' · ' + esc(o.name) : '') + ' · ' + UI.longDate(new Date(e.date)) + (n > 1 ? ' · серия: ' + n + ' ' + UI.plural(n, 'встреча', 'встречи', 'встреч') : '') + '</small></span>' +
          '<span style="display:flex;gap:8px;width:100%"><button class="btn sm" data-evok="' + e.id + '">Одобрить</button><button class="btn sm ghost" data-evno="' + e.id + '">Оставить для отдела</button></span></div>';
      }).join('') + '</div>';
      if (mine.length) html += '<p class="group">Предложения тебе · ' + mine.length + '</p><div class="card">' + mine.map(proposalRow).join('') + '</div>';
      var month = '';
      upcoming.forEach(function (e) {
        var m = UI.monthTitle(e.date);
        if (m !== month) { html += (month ? '</div>' : '') + '<p class="group">' + m + '</p><div class="card">'; month = m; }
        html += eventRow(e, now);
      });
      if (month) html += '</div>';
      if (!upcoming.length) html += UI.empty('cal', 'Мероприятий пока нет', 'Создай мероприятие или предложи своё.');
      if (past.length) html += '<p class="group">Прошедшие</p><div class="card">' + past.map(function (e) { return eventRow(e, now); }).join('') + '</div>';
      }
      var s = el('<div class="bar"><h1>Мероприятия</h1>' +
        '<button class="ib" id="docs" aria-label="Документы: годовой план и отчёт" aria-haspopup="dialog"><svg class="i"><use href="#doc"/></svg></button>' +
        '<button class="ib" data-go="search" aria-label="Поиск"><svg class="i"><use href="#search"/></svg></button></div><div class="scroll">' + html + '</div>' +
        '<button class="fab adm flex" data-go="fromtpl"><svg class="i"><use href="#plus"/></svg>Мероприятие</button>' +
        '<button class="fab mem" data-go="propose"><svg class="i"><use href="#bulb"/></svg>Предложить</button>');
      bindDecisions(s, me);
      s.addEventListener('click', function (e) {
        var v = e.target.closest('[data-view]'), c = e.target.closest('[data-cal]'), d = e.target.closest('[data-day]');
        if (v) { view = v.dataset.view; pick = null; App.show(); }
        if (c) { var n = new Date(cal.y, cal.m + +c.dataset.cal, 1); cal = { y: n.getFullYear(), m: n.getMonth() }; pick = null; App.show(); }
        if (d) { var day = new Date(cal.y, cal.m, +d.dataset.day); pick = pick && sameDay(pick, day) ? null : day; App.show(); }
      });
      // Документы — одно меню вместо трёх значков, чтобы заголовок помещался на телефоне.
      s.querySelector('#docs').addEventListener('click', function () {
        var opts = [];
        if (Units.seesBrief(me)) opts.push(['report', 'План и отчёт за месяц', 'Заполнить, сдать, принять, скачать']);
        opts.push(['planout', 'Скачать годовой план', 'Word: весь студсовет, отдел или актив']);
        if (Units.seesBrief(me)) opts.push(['importplan', 'Загрузить план из Word', 'Приложение само распознает таблицу']);
        var d = document.createElement('dialog'); d.className = 'dlg sheet';
        d.innerHTML = '<p class="dt">Документы</p>' + opts.map(function (o) {
          return '<button class="row" data-act="' + o[0] + '"><svg class="i"><use href="#' + (o[0] === 'planout' ? 'down' : o[0] === 'importplan' ? 'upload' : 'doc') + '"/></svg><span style="flex:1"><b>' + o[1] + '</b><small>' + o[2] + '</small></span></button>';
        }).join('') + '<div class="da"><button class="btn ghost sm" data-act="">Закрыть</button></div>';
        document.body.appendChild(d);
        var done = function (act) { d.close(); d.remove(); if (act === 'planout') Plan.exportPlan(); else if (act) App.go(act); };
        d.addEventListener('click', function (e) { var b = e.target.closest('[data-act]'); if (b) done(b.dataset.act); else if (e.target === d) done(''); });
        d.addEventListener('cancel', function (e) { e.preventDefault(); done(''); });
        d.showModal(); d.querySelector('[data-act]').focus();
      });
      return s;
    }
  });

  App.screen('event', {
    tab: 'events',
    render: function (id) {
      var me = App.me(), now = new Date(), ev = Store.get('events', id);
      if (!ev) return el(back('events', 'Мероприятие') + '<div class="empty"><b>Мероприятие не найдено</b>Возможно, его удалили.</div>');
      var d = new Date(ev.date), u = Units.unit(ev.unitId), owner = Store.get('members', ev.ownerUid);
      var ts = eventTasks(id).sort(function (a, b) { return new Date(a.deadline) - new Date(b.deadline); });
      if (window.Cloud && Cloud.need) {
        Cloud.need('covers', id, function (db) { return db.collection('covers').doc(id); });
        Cloud.need('files', 'e:' + id, function (db) { return db.collection('files').where('eventId', '==', id); });
      }
      var pr = progress(id), can = canEditEvent(me, ev) && !ev.deleted, cover = Store.get('covers', id);
      var files = Store.list('files').filter(function (f) { return f.eventId === id; }).sort(function (a, b) { return a.at < b.at ? -1 : 1; });
      var s = el(back('events', 'Мероприятие') + '<div class="scroll">' +
        '<div class="cover u" style="--u:' + Units.color(ev.unitId) + '"><span class="cd">' + countdown(ev.date, now) + '</span>' + (cover ? '<img class="photo" src="' + esc(cover.data) + '" alt="Обложка мероприятия">' : '<img src="icons/logo-128.png" alt="">') +
        (can ? '<label class="coverbtn"><svg class="i"><use href="#image"/></svg>' + (cover ? 'Сменить обложку' : 'Добавить обложку') + '<input type="file" accept="image/*" id="coverin" hidden></label>' : '') + '</div>' +
        '<div class="card" style="display:flex;gap:14px;align-items:center"><span class="plate big u" style="--u:' + Units.color(ev.unitId) + '"><b class="num">' + d.getDate() + '</b>' + UI.plate(ev.date).mon + '</span>' +
        '<div><h2 style="font-size:20px">' + esc(ev.title) + '</h2><small style="color:var(--text-2)">' + UI.longDate(d) + ', ' + d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0') +
        (ev.place ? ' · ' + esc(ev.place) : '') + '<br><span class="udot" style="--u:' + Units.color(ev.unitId) + '"></span>' + esc(u ? u.name : '') + ((ev.vis || 'all') === 'all' ? '' : ev.wantAll ? ' · ждёт одобрения для всех' : ' · видно только подразделению') + (owner ? ' · отвечает ' + esc(owner.name) : '') + '</small></div></div>' +
        (ev.level || ev.format || ev.responsible ? '<div class="card"><div class="meta">' +
          (ev.level ? '<svg class="i"><use href="#layers"/></svg><span>Уровень <b>' + esc(ev.level) + '</b></span>' : '') +
          (ev.format ? '<svg class="i"><use href="#users"/></svg><span>Формат участия <b>' + esc(ev.format) + '</b></span>' : '') +
          (ev.responsible ? '<svg class="i"><use href="#user"/></svg><span>По плану отвечает <b>' + esc(ev.responsible) + '</b></span>' : '') + '</div></div>' : '') +
        (ev.deleted ? '' : goingCard(ev, me, now)) +
        (ev.idea ? '<div class="card"><p style="font-size:15px">' + esc(ev.idea) + '</p></div>' : '') +
        '<div class="card"><h2>Подготовка <span class="num" style="font-weight:500;font-size:14px;color:var(--text-2)">' + pr.done + ' из ' + pr.total + '</span></h2>' +
        (pr.total ? '<div class="progress" style="margin-bottom:6px"><i style="width:' + Math.round(pr.done / pr.total * 100) + '%"></i></div>' : '') +
        (ts.map(function (t) { return Tasks.row(t, now, true); }).join('') || '<p class="hint" style="padding:6px 0">Чек-лист пуст.</p>') +
        (can ? '<button class="row link" data-go="newtask" data-arg="' + ev.id + '"><svg class="i"><use href="#plus"/></svg>Добавить пункт</button>' : '') + '</div>' +
        '<div class="card"><h2>Материалы · ' + files.length + '</h2>' + files.map(function (f) {
          var k = Files.kind(f), who = Store.get('members', f.uid);
          var mayRemove = f.uid === me.id || can;
          return '<div class="row"><span class="file" style="background:' + k.color + '">' + esc(k.ext) + '</span>' +
            '<button style="flex:1;text-align:left" data-dl="' + f.id + '"><b>' + esc(f.name) + '</b><small>' + esc(who ? who.name.split(' ')[0] : '') + ' · ' + Files.size(f.size) + '</small></button>' +
            (mayRemove ? '<button class="ib" data-rm="' + f.id + '" aria-label="Удалить ' + esc(f.name) + '"><svg class="i"><use href="#trash"/></svg></button>' : '') + '</div>';
        }).join('') +
        '<label class="row link" style="cursor:pointer"><svg class="i"><use href="#clip"/></svg>Прикрепить файл<input type="file" id="filein" hidden></label>' +
        '<p class="hint" id="fmsg">' + (Store.isCloud() ? 'Файлы лежат в папке мероприятия на Google Диске студсовета, открыть их можно только через приложение. До 10 МБ.' : 'В демо-режиме файлы не загружаются.') + '</p></div>' +
        (ev.deleted ? '<div class="card"><p class="hint late">Мероприятие в корзине.</p></div>' : '') +
        (!ev.deleted && (ev.ownerUid === me.id || Units.isTop(me)) ? '<div class="card"><button class="row danger" id="evdel"><svg class="i"><use href="#trash"/></svg><span><b>Удалить мероприятие</b><small>Попадёт в корзину вместе с задачами, руководство сможет вернуть</small></span></button></div>' : '') +
        (can && !ev.deleted ? '<div class="card"><button class="row" data-go="editevent" data-arg="' + ev.id + '"><svg class="i"><use href="#settings"/></svg><span style="flex:1"><b>Изменить мероприятие</b><small>Название, дата, место, ответственный</small></span><svg class="i"><use href="#next"/></svg></button></div>' : '') +
        (can ? '<div class="card"><button class="row" data-go="importfunc" data-arg="' + ev.id + '"><svg class="i"><use href="#upload"/></svg><span style="flex:1"><b>Загрузить функционал из Word</b><small>Таблица «Функционал · Срок · Что нужно · Ответственный» станет задачами</small></span><svg class="i"><use href="#next"/></svg></button></div>' : '') +
        (can && !ts.length && ev.templateId && tplById(ev.templateId) ? '<div class="card"><button class="row" id="mktasks"><svg class="i"><use href="#layers"/></svg><span style="flex:1"><b>Создать задачи по шаблону</b><small>«' + esc(tplById(ev.templateId).title) + '» — со сроками от даты встречи</small></span></button></div>' : '') +
        (can && series(ev).length ? '<div class="card"><button class="row danger" id="serdel"><svg class="i"><use href="#trash"/></svg><span><b>Удалить все следующие встречи</b><small>Ещё ' + series(ev).length + ' в серии</small></span></button></div>' : '') +
        (can && ts.length ? '<div class="card"><button class="row" id="savetpl" style="padding:4px 0"><svg class="i"><use href="#layers"/></svg><span><b>Сохранить как шаблон</b><small>Чек-лист со сроками «за N дней»</small></span></button></div>' : '') +
        '</div>');
      Tasks.bindChecks(s, me);
      var gb = s.querySelector('#gobtn');
      if (gb) gb.addEventListener('click', function () {
        var key = id + '_' + me.id;
        if (Store.get('going', key)) Store.remove('going', key);
        else Store.put('going', { id: key, eventId: id, uid: me.id, at: new Date().toISOString() });
        App.show();
      });
      var ib = s.querySelector('#icsbtn');
      if (ib) ib.addEventListener('click', function () { ics(ev); });
      var msg = function (t) { var m = s.querySelector('#fmsg'); m.textContent = t; m.classList.add('late'); };
      var ci = s.querySelector('#coverin');
      if (ci) ci.addEventListener('change', function () {
        if (this.files[0]) Files.setCover(id, this.files[0], me).then(App.show).catch(function (e) { msg(e.message); });
      });
      s.querySelector('#filein').addEventListener('change', function () {
        var f = this.files[0]; if (!f) return;
        msg('Загружаем «' + f.name + '»…');
        Files.upload(id, f).then(function () { msg('Загружено. Появится в списке через пару секунд.'); }).catch(function (e) { msg(e.message); });
      });
      s.addEventListener('click', function (e) {
        var d = e.target.closest('[data-dl]'), r = e.target.closest('[data-rm]');
        if (d) { msg('Скачиваем…'); Files.download(d.dataset.dl).then(function () { msg('Готово.'); }).catch(function (er) { msg(er.message); }); }
        if (r) UI.confirm('Удалить файл? Он попадёт в корзину Диска.', 'Удалить', true).then(function (ok) { if (ok) Files.remove(r.dataset.rm).catch(function (er) { msg(er.message); }); });
      });
      var dl = s.querySelector('#evdel');
      if (dl) dl.addEventListener('click', function () {
        UI.confirm('Удалить «' + ev.title + '»? Мероприятие и его задачи попадут в корзину.', 'Удалить', true).then(function (ok) {
          if (!ok) return;
          trash(ev, me, true);
          UI.toast('Мероприятие в корзине', 'Вернуть', function () { trash(ev, me, false); App.show(); });
          App.go('events');
        });
      });
      var mk = s.querySelector('#mktasks');
      if (mk) mk.addEventListener('click', function () {
        fromTemplate(tplById(ev.templateId), ev.date).forEach(function (t) {
          Store.put('tasks', { title: t.title, deadline: t.deadline, assigneeUid: ev.ownerUid || me.id, unitId: ev.unitId, eventId: ev.id, status: 'todo', createdBy: me.id });
        });
        UI.toast('Задачи созданы'); App.show();
      });
      var sd = s.querySelector('#serdel');
      if (sd) sd.addEventListener('click', function () {
        var rest = series(ev);
        UI.confirm('Удалить ещё ' + rest.length + ' ' + UI.plural(rest.length, 'встречу', 'встречи', 'встреч') + ' после этой? Они попадут в корзину.', 'Удалить', true).then(function (ok) {
          if (!ok) return;
          rest.forEach(function (e) { trash(e, me, true); });
          UI.toast('Следующие встречи в корзине'); App.show();
        });
      });
      var st = s.querySelector('#savetpl');
      if (st) st.addEventListener('click', function () {
        UI.ask('Название шаблона', ev.title).then(function (name) {
          if (!name) return;
          Store.put('templates', { title: name.slice(0, 80), items: toTemplate(ev, ts) });
          UI.toast('Шаблон сохранён');
        });
      });
      return s;
    }
  });

  // Правка мероприятия. Дату двигаем вместе со сроками невыполненных задач — если человек не снял галочку.
  App.screen('editevent', {
    tab: 'events',
    render: function (id) {
      var me = App.me(), ev = Store.get('events', id);
      var head = '<div class="bar"><button class="ib" data-go="event" data-arg="' + (ev ? ev.id : '') + '" aria-label="Назад"><svg class="i"><use href="#back"/></svg></button><h1>Изменить мероприятие</h1></div>';
      if (!ev || ev.deleted || !canEditEvent(me, ev)) return el(head + UI.empty('cal', 'Нет прав', 'Менять мероприятие может руководство, руководитель подразделения или ответственный.'));
      // Подразделение и ответственного меняет только руководитель: иначе можно передать то, чем не управляешь.
      var boss = Units.canManage(me, ev.unitId), units = Units.all.filter(function (u) { return Units.canManage(me, u.id); });
      var people = Store.list('members').filter(function (m) { return m.status === 'active'; }), owner = Store.get('members', ev.ownerUid);
      var gone = !people.some(function (m) { return m.id === ev.ownerUid; }), was = localInput(new Date(ev.date));
      var opt = function (v, text, sel) { return '<option value="' + esc(v) + '"' + (sel ? ' selected' : '') + '>' + esc(text) + '</option>'; };
      var s = el(head + '<div class="scroll"><form class="form" novalidate>' +
        '<label class="f">Название<input class="inp" name="title" maxlength="140" required value="' + esc(ev.title) + '"></label>' +
        '<label class="f">Дата и время<input class="inp" type="datetime-local" name="date" required value="' + was + '"></label>' +
        '<label class="consent" id="shiftl" hidden><input type="checkbox" name="shift" checked><span></span></label>' +
        '<label class="f">Место <span class="hint">необязательно</span><input class="inp" name="place" maxlength="80" value="' + esc(ev.place || '') + '"></label>' +
        (boss ? '<label class="f">Подразделение<select class="inp" name="unit">' + units.map(function (u) { return opt(u.id, u.name, u.id === ev.unitId); }).join('') + '</select></label>' +
          '<label class="f">Ответственный<select class="inp" name="owner">' + (gone ? opt(ev.ownerUid || '', (owner ? owner.name : '—') + ' (не в составе)', true) : '') +
          people.map(function (m) { return opt(m.id, m.name, m.id === ev.ownerUid); }).join('') + '</select></label>' : '') +
        '<label class="f">Описание <span class="hint">необязательно</span><textarea class="inp" name="idea" rows="4" maxlength="1000">' + esc(ev.idea || '') + '</textarea></label>' +
        '<label class="consent"><input type="checkbox" name="vis"' + ((ev.vis || 'all') === 'all' || ev.wantAll ? ' checked' : '') + '> Видно всему студсовету' + (ev.wantAll ? ' <span class="hint">(ждёт одобрения)</span>' : '') + '</label>' +
        (series(ev).length ? '<label class="consent"><input type="checkbox" name="all"> Применить к следующим встречам серии (' + series(ev).length + '): название, место, время и сдвиг дня</label>' : '') +
        '<p class="hint late" id="err" hidden></p><button class="btn">Сохранить</button></form></div>');
      var f = s.querySelector('form'), box = s.querySelector('#shiftl');
      var orig = { title: ev.title, place: ev.place || '', idea: ev.idea || '', unit: ev.unitId, owner: boss ? f.owner.value : '', date: ev.date };
      var todo = eventTasks(id).filter(function (t) { return t.status !== 'done' && !t.deleted; });
      function days() { return f.date.value ? UI.daysBetween(new Date(orig.date), new Date(f.date.value)) : 0; }
      function hint() {
        var n = days(); box.hidden = !n || !todo.length;
        box.querySelector('span').textContent = 'Перенести сроки невыполненных задач (' + todo.length + ') на ' + Math.abs(n) + ' ' + UI.plural(Math.abs(n), 'день', 'дня', 'дней') + (n > 0 ? ' позже' : ' раньше');
      }
      f.date.addEventListener('input', hint); f.date.addEventListener('change', hint);
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        if (!f.title.value.trim() || !f.date.value) { var err = s.querySelector('#err'); err.hidden = false; err.textContent = 'Нужны название и дата.'; return; }
        var cur = Store.get('events', id);
        if (!cur || cur.deleted) { UI.toast('Мероприятие за это время удалили.'); return App.go('events'); }
        var n = days(), unit = boss && f.unit.value !== orig.unit ? f.unit.value : cur.unitId, move = n && todo.length && f.shift.checked;
        var open = f.vis.checked && ((cur.vis || 'all') === 'all' || Units.defaultVis(me, unit) === 'all'), vis = open ? 'all' : unit;
        var ask = f.vis.checked && !open && !cur.wantAll; cur.wantAll = f.vis.checked && !open;
        // Сначала задачи: после смены подразделения права на них могли бы уже не действовать.
        eventTasks(id).forEach(function (t) {
          var shift = move && t.status !== 'done';
          if (!shift && t.unitId === unit && (t.vis || 'all') === vis) return;
          t.vis = vis;
          if (shift) { var d = new Date(t.deadline); d.setDate(d.getDate() + n); t.deadline = d.toISOString(); }
          if (t.unitId === cur.unitId) t.unitId = unit;
          Store.put('tasks', t);
        });
        // Меняем только тронутые поля: остальное мог за это время поправить другой.
        if (f.title.value.trim() !== orig.title) cur.title = f.title.value.trim();
        if (f.place.value.trim() !== orig.place) cur.place = f.place.value.trim();
        if (f.idea.value.trim() !== orig.idea) cur.idea = f.idea.value.trim();
        if (f.date.value !== was) cur.date = new Date(f.date.value).toISOString();
        cur.vis = vis;
        if (boss) { cur.unitId = unit; if (f.owner.value !== orig.owner) { cur.ownerUid = f.owner.value; cur.responsible = ''; } }
        // Саму встречу не берём: она уже сдвинута выше и попала бы в «следующие» второй раз.
        var nextOnes = f.all && f.all.checked ? series(Object.assign({}, cur, { date: orig.date })).filter(function (e) { return e.id !== cur.id; }) : [], shift = new Date(cur.date) - new Date(orig.date);
        Store.put('events', cur);
        if (ask && window.Push) { Push.notify('evask', cur.id); UI.toast('Попросили руководство открыть для всех'); }
        nextOnes.forEach(function (e) { e.title = cur.title; e.place = cur.place; e.date = new Date(new Date(e.date).getTime() + shift).toISOString(); Store.put('events', e); });
        if (nextOnes.length) UI.toast('Изменено встреч: ' + (nextOnes.length + 1));
        else UI.toast(move ? 'Сохранено, перенесено задач: ' + todo.length : 'Мероприятие сохранено');
        App.go('event', ev.id);
      });
      return s;
    }
  });

  // Карточка «Кто идёт» + кнопка «В календарь».
  function goingCard(ev, me, now) {
    var list = going(ev.id), mine = !!Store.get('going', ev.id + '_' + me.id), past = new Date(ev.date) < now;
    var people = list.map(function (g) { return Store.get('members', g.uid); }).filter(Boolean);
    var avas = people.slice(0, 5).map(function (m) { return UI.ava(m); }).join('');
    var names = people.slice(0, 3).map(function (m) { return m.id === me.id ? 'ты' : m.name.split(' ')[0]; }).join(', ') + (people.length > 3 ? ' и ещё ' + (people.length - 3) : '');
    return '<div class="card"><div class="going">' + (avas ? '<span class="avas">' + avas + '</span>' : '') +
      '<span style="flex:1"><b>' + (list.length ? (past ? 'Были ' : 'Идут ') + list.length : (past ? 'Никто не отметился' : 'Пока никто не отметился')) + '</b>' +
      (names ? '<small>' + esc(names) + '</small>' : '') + '</span>' +
      (past ? '' : '<button class="btn sm' + (mine ? ' on' : ' ghost') + '" id="gobtn" aria-pressed="' + mine + '">' + (mine ? '<svg class="i"><use href="#ok"/></svg>Иду' : 'Иду') + '</button>') + '</div>' +
      '<button class="row link" id="icsbtn"><svg class="i"><use href="#calplus"/></svg>Добавить в календарь телефона</button></div>';
  }

  // В корзину и обратно: помечаем мероприятие и его задачи, ничего не стираем.
  function trash(ev, me, on) {
    ev = Store.get('events', ev.id) || ev;
    var at = new Date().toISOString();
    Store.list('tasks', true).forEach(function (t) {
      if (t.eventId !== ev.id) return;
      if (on && !t.deleted) { t.deleted = true; t.deletedWith = ev.id; Store.put('tasks', t); }
      if (!on && t.deletedWith === ev.id) { delete t.deleted; delete t.deletedWith; t.deleted = false; Store.put('tasks', t); }
    });
    if (on) { ev.deleted = true; ev.deletedAt = at; ev.deletedBy = me.id; } else { ev.deleted = false; ev.deletedAt = null; ev.deletedBy = null; }
    Store.put('events', ev);
  }

  // Конец учебного года — 30 июня.
  function yearEnd() { var n = new Date(), y = n.getMonth() >= 7 ? n.getFullYear() + 1 : n.getFullYear(); return y + '-06-30'; }
  // Даты следующих встреч (без первой), не больше 60.
  function repeatDates(first, rep, until) {
    var out = [], end = until ? new Date(until + 'T23:59') : new Date(yearEnd() + 'T23:59');
    for (var i = 1; i <= 60; i++) {
      var d = new Date(first);
      if (rep === 'm') { d.setMonth(first.getMonth() + i); if (d.getDate() !== first.getDate()) d.setDate(0); } // 31-е → последнее число месяца
      else d.setDate(first.getDate() + i * +rep);
      if (d > end) break;
      out.push(d);
    }
    return out;
  }
  function series(ev) { return ev.seriesId ? Store.list('events').filter(function (e) { return e.seriesId === ev.seriesId && new Date(e.date) > new Date(ev.date); }) : []; }

  function localInput(date) { return new Date(date - date.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); }

  App.screen('fromtpl', {
    tab: 'events',
    render: function () {
      var me = App.me(), tpls = templates(), chosen = tpls[0];
      var units = Units.all.filter(function (u) { return Units.canManage(me, u.id); });
      if (!units.length) return el(back('events', 'Новое мероприятие') + '<div class="empty"><b>Нет прав</b>Создавать мероприятия может руководство, руководители отделов и главы активов. Ты можешь предложить своё.</div>');
      var def = new Date(Date.now() + 14 * DAY); def.setHours(15, 0, 0, 0);
      var s = el(back('events', 'Новое мероприятие') + '<div class="scroll">' +
        '<p class="group" style="margin-top:12px">Шаблон</p><div class="tpl" role="group" aria-label="Шаблон" style="margin-top:8px">' +
        tpls.map(function (t, i) { return '<button type="button" data-t="' + t.id + '" aria-pressed="' + (i === 0) + '"><b>' + esc(t.title) + '</b><small>' + (t.builtin ? '' : 'Свой · ') + t.items.length + ' пункт.</small></button>'; }).join('') +
        '<button type="button" data-t="" aria-pressed="false"><b>Без шаблона</b><small>Пустой чек-лист</small></button></div>' +
        '<form class="form" style="padding-top:16px" novalidate>' +
        '<label class="f">Название<input class="inp" name="title" maxlength="120" required></label>' +
        '<label class="f">Дата и время<input class="inp" type="datetime-local" name="date" required value="' + localInput(def) + '"></label>' +
        '<label class="f">Место<input class="inp" name="place" maxlength="80"></label>' +
        '<label class="f">Повторять<select class="inp" name="rep"><option value="">Не повторять</option><option value="7">Каждую неделю</option><option value="14">Каждые 2 недели</option><option value="m">Каждый месяц</option></select></label>' +
        '<label class="f" id="repto" hidden>До какого числа<input class="inp" type="date" name="until" value="' + yearEnd() + '"></label>' +
        '<label class="f">Подразделение<select class="inp" name="unit">' + units.map(function (u) { return '<option value="' + u.id + '">' + esc(u.name) + '</option>'; }).join('') + '</select></label>' +
        '<label class="consent"><input type="checkbox" name="vis"> Видно всему студсовету <span class="hint" id="vish"></span></label>' +
        '<div class="card" style="margin:0" id="preview"></div><p class="hint late" id="err" hidden></p>' +
        '<button class="btn">Создать мероприятие</button></form></div>');
      var f = s.querySelector('form');
      // Пункты чек-листа можно править до создания: название, срок, удалить, добавить.
      // daysBefore — «за сколько дней»; пока срок не меняли руками, он едет вместе с датой мероприятия.
      var items = [];
      function dayOf(ev, n) { var d = new Date(ev.getTime() - n * DAY); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); }
      function load() { items = chosen ? chosen.items.map(function (it) { return { title: it.text, daysBefore: it.daysBefore, day: null, who: [me.id] }; }) : []; }
      function evDate() { return f.date.value ? new Date(f.date.value) : null; }
      function preview() {
        var box = s.querySelector('#preview'), ev = evDate(), today = new Date(new Date().toDateString());
        box.innerHTML = '<h2>Будут созданы задачи' + (chosen && !chosen.builtin ? ' <button type="button" class="link danger" id="tpldel">Удалить шаблон</button>' : '') + '</h2>' +
          (items.length ? '' : '<p class="hint" style="padding:6px 0">Пока пусто — добавь задачи или добавишь их потом в карточке.</p>') +
          items.map(function (it, i) {
            var day = it.day || (ev ? dayOf(ev, it.daysBefore) : ''), late = day && new Date(day + 'T18:00') < today;
            return '<div class="row tedit"><span style="flex:1;min-width:0"><input class="inp" data-k="title" data-i="' + i + '" value="' + esc(it.title) + '" maxlength="140" aria-label="Задача ' + (i + 1) + '">' +
              '<span class="impf"><input class="inp" type="date" data-k="day" data-i="' + i + '" value="' + day + '" aria-label="Срок задачи ' + (i + 1) + '">' +
              '<button type="button" class="inp pickbtn sm" data-pick="' + i + '" aria-label="Исполнители задачи ' + (i + 1) + ': ' + esc(UI.peopleLabel(it.who, me.id)) + '. Изменить"><span>' + esc(UI.peopleLabel(it.who, me.id)) + '</span><svg class="i"><use href="#users"/></svg></button>' +
              (late ? '<small class="late" style="align-self:center">срок уже прошёл</small>' : '') + '</span></span>' +
              '<button type="button" class="ib" data-rm="' + i + '" aria-label="Убрать задачу ' + (i + 1) + '"><svg class="i"><use href="#close"/></svg></button></div>';
          }).join('') +
          '<button type="button" class="row link" id="tadd"><svg class="i"><use href="#plus"/></svg>Добавить задачу</button>' +
          (items.length ? '<button type="button" class="row link" id="tsave"><svg class="i"><use href="#layers"/></svg>Сохранить список как свой шаблон</button>' : '');
      }
      s.querySelector('#preview').addEventListener('input', function (e) {
        var t = e.target, i = t.dataset.i; if (i == null) return;
        if (t.dataset.k === 'title') items[i].title = t.value; else { items[i].day = t.value || null; }
      });
      s.querySelector('#preview').addEventListener('change', function (e) { if (e.target.dataset.k === 'day') preview(); });
      s.querySelector('#preview').addEventListener('click', function (e) {
        var rm = e.target.closest('[data-rm]');
        if (rm) { items.splice(+rm.dataset.rm, 1); preview(); return; }
        // Исполнители пункта: каждому выбранному создастся своя задача.
        var pk = e.target.closest('[data-pick]');
        if (pk) { var it = items[+pk.dataset.pick]; UI.pickPeople(it.who, it.title.trim() || 'Исполнители').then(function (ids) { if (ids) { it.who = ids; preview(); } var b = s.querySelector('[data-pick="' + pk.dataset.pick + '"]'); if (b) b.focus(); }); return; }
        if (e.target.closest('#tadd')) {
          items.push({ title: '', daysBefore: 1, day: null, who: [me.id] }); preview();
          var ins = s.querySelectorAll('#preview [data-k=title]'); ins[ins.length - 1].focus(); return;
        }
        if (e.target.closest('#tsave')) {
          var ev = evDate(); if (!ev) return UI.toast('Сначала выбери дату мероприятия.');
          UI.ask('Название шаблона', f.title.value.trim()).then(function (name) {
            if (!name) return;
            var list = items.filter(function (it) { return it.title.trim(); }).map(function (it) {
              return { text: it.title.trim(), daysBefore: it.day ? UI.daysBetween(new Date(it.day + 'T12:00'), ev) : it.daysBefore };
            });
            Store.put('templates', { title: name.slice(0, 80), items: list });
            UI.toast('Шаблон сохранён');
          });
          return;
        }
        if (e.target.closest('#tpldel')) UI.confirm('Удалить шаблон «' + chosen.title + '»? Уже созданные мероприятия не изменятся.', 'Удалить', true).then(function (ok) {
          if (!ok) return;
          Bin.drop('templates', Store.get('templates', chosen.id), me);
          UI.toast('Шаблон в корзине'); App.show();
        });
      });
      s.querySelector('.tpl').addEventListener('click', function (e) {
        var b = e.target.closest('[data-t]'); if (!b) return;
        this.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', x === b); });
        // Название от прошлого шаблона меняем, а набранное руками не трогаем.
        var auto = !f.title.value.trim() || (chosen && f.title.value === chosen.title);
        chosen = templates().filter(function (t) { return t.id === b.dataset.t; })[0] || null;
        if (auto) f.title.value = chosen ? chosen.title : '';
        load(); preview();
      });
      f.date.addEventListener('change', preview);
      // Галочка по умолчанию зависит от подразделения; если человек её тронул — больше не трогаем.
      var visTouched = false;
      function visHint() { if (!visTouched) f.vis.checked = Units.defaultVis(me, f.unit.value) === 'all'; s.querySelector('#vish').textContent = !f.vis.checked ? '(иначе только ' + (Units.unit(f.unit.value) || { name: '' }).name + ' и руководство)' : Units.defaultVis(me, f.unit.value) === 'all' ? '' : '(после одобрения руководства)'; }
      f.vis.addEventListener('change', function () { visTouched = true; visHint(); });
      f.unit.addEventListener('change', visHint); visHint();
      f.rep.addEventListener('change', function () { s.querySelector('#repto').hidden = !f.rep.value; });
      f.title.value = chosen ? chosen.title : '';
      load(); preview();
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var err = s.querySelector('#err');
        if (!f.title.value.trim() || !f.date.value) { err.hidden = false; err.textContent = 'Укажи название и дату.'; return; }
        if (!Units.canManage(me, f.unit.value)) { err.hidden = false; err.textContent = 'Нет прав в этом подразделении.'; return; }
        var iso = new Date(f.date.value).toISOString();
        var ev = Store.put('events', { title: f.title.value.trim(), date: iso, place: f.place.value.trim(), unitId: f.unit.value, vis: Units.defaultVis(me, f.unit.value) === 'all' && f.vis.checked ? 'all' : f.unit.value, wantAll: f.vis.checked && Units.defaultVis(me, f.unit.value) !== 'all', ownerUid: me.id, templateId: chosen ? chosen.id : null });
        if (window.Push) Push.notify('event', ev.id);
        // Повтор: следующие встречи — отдельные мероприятия серии; чек-лист у них создаётся кнопкой, когда подойдёт время.
        var more = f.rep.value ? repeatDates(new Date(f.date.value), f.rep.value, f.until.value) : [];
        if (more.length) { ev.seriesId = ev.id; Store.put('events', ev); }
        more.forEach(function (d) { Store.put('events', { title: ev.title, date: d.toISOString(), place: ev.place, unitId: ev.unitId, vis: ev.vis, wantAll: ev.wantAll, ownerUid: me.id, templateId: ev.templateId, seriesId: ev.id }); });
        if (more.length) UI.toast('Создано встреч: ' + (more.length + 1));
        var evd = new Date(f.date.value);
        items.forEach(function (it) {
          if (!it.title.trim()) return;
          var d = it.day ? new Date(it.day + 'T18:00') : new Date(evd.getTime() - it.daysBefore * DAY);
          if (!it.day) d.setHours(18, 0, 0, 0);
          var ids = it.who && it.who.length ? it.who : [me.id];
          var nt = Store.put('tasks', { title: it.title.trim().slice(0, 140), deadline: d.toISOString(), assignees: ids, assigneeUid: ids[0], unitId: ev.unitId, vis: ev.vis, eventId: ev.id, status: 'todo', createdBy: me.id });
          if (ids.some(function (u) { return u !== me.id; }) && window.Push) Push.notify('task', nt.id);
        });
        App.go('event', ev.id);
      });
      return s;
    }
  });

  // Предложения
  function proposalRow(p) {
    var a = Store.get('members', p.authorUid) || { name: '—' };
    return '<div class="row" style="flex-wrap:wrap">' + UI.ava(a) + '<span style="flex:1"><b>' + esc(p.title) + '</b><small>' +
      esc(a.name) + ' · примерно ' + UI.longDate(new Date(p.date)) + '</small></span>' +
      (p.idea ? '<p style="width:100%;padding-left:46px;font-size:14px;color:var(--text-2)">' + esc(p.idea) + '</p>' : '') +
      '<span style="display:flex;gap:8px;width:100%;padding-left:46px"><button class="btn sm" data-ok="' + p.id + '">Одобрить</button><button class="btn sm ghost" data-no="' + p.id + '">Отклонить</button></span></div>';
  }
  // Одобрение: появляется мероприятие, автор становится ответственным.
  function decide(me, id, ok) {
    var p = Store.get('proposals', id);
    if (!p || p.status !== 'pending' || !Units.canDecide(me, p)) return null;
    p.status = ok ? 'approved' : 'rejected'; p.decidedBy = me.id; p.decidedAt = new Date().toISOString();
    var ev = null;
    if (ok) {
      // Постоянный номер: если одобрят двое сразу, мероприятие всё равно будет одно.
      ev = Store.put('events', { id: 'pr-' + p.id, title: p.title, date: p.date, place: '', idea: p.idea, unitId: p.toUnitId, vis: p.toUnitId === 'lead' ? 'all' : p.toUnitId, ownerUid: p.authorUid, proposalId: p.id });
      p.eventId = ev.id;
    }
    Store.put('proposals', p);
    if (window.Push) Push.notify('decision', p.id);
    if (ev && window.Push) Push.notify('event', ev.id);
    return ev;
  }
  function bindDecisions(root, me) {
    root.addEventListener('click', function (e) {
      var v = e.target.closest('[data-evok],[data-evno]');
      if (v) {
        var id = v.dataset.evok || v.dataset.evno, yes = !!v.dataset.evok, ev = Store.get('events', id);
        if (!ev) return;
        askGroup(ev).forEach(function (x) {
          if (yes) {
            Store.patch('events', x.id, { vis: 'all', wantAll: false });
            eventTasks(x.id).forEach(function (t) { if (t.vis !== 'all') Store.patch('tasks', t.id, { vis: 'all' }); });
          } else Store.patch('events', x.id, { wantAll: false });
        });
        if (window.Push) Push.notify(yes ? 'evok' : 'evno', id);
        UI.toast(yes ? 'Теперь видно всему студсовету' : 'Осталось для подразделения'); App.show(); return;
      }
      var b = e.target.closest('[data-ok],[data-no]'); if (!b) return;
      var ok = !!b.dataset.ok, id = b.dataset.ok || b.dataset.no;
      (ok ? Promise.resolve(true) : UI.confirm('Отклонить предложение?', 'Отклонить', true)).then(function (yes) {
        if (!yes) return;
        var ev = decide(me, id, ok);
        if (ev) { UI.toast('Мероприятие создано'); App.go('event', ev.id); } else App.show();
      });
    });
  }

  App.screen('propose', {
    tab: 'events',
    render: function () {
      var me = App.me();
      var def = new Date(Date.now() + 21 * DAY); def.setHours(15, 0, 0, 0);
      var opt = function (kind) { return Units.all.filter(function (u) { return u.kind === kind; }).map(function (u) { return '<option value="' + u.id + '">' + esc(u.name) + '</option>'; }).join(''); };
      var mineList = Store.list('proposals').filter(function (p) { return p.authorUid === me.id; });
      var STATUS = { pending: 'на рассмотрении', approved: 'одобрено', rejected: 'отклонено' };
      var s = el(back('events', 'Предложить мероприятие') + '<div class="scroll"><form class="form" novalidate>' +
        '<p class="hint">Любой из студсовета может предложить идею. Если её одобрят, ты станешь ответственным(ой) за мероприятие.</p>' +
        '<label class="f">Название<input class="inp" name="title" maxlength="120" required></label>' +
        '<label class="f">Идея в двух словах<textarea class="inp" name="idea" rows="3" maxlength="1000"></textarea></label>' +
        '<label class="f">Примерная дата<input class="inp" type="datetime-local" name="date" required value="' + localInput(def) + '"></label>' +
        '<label class="f">Кому отправить<select class="inp" name="to"><option value="lead">Председателю</option><optgroup label="Руководителю отдела">' + opt('dept') + '</optgroup><optgroup label="Главе актива">' + opt('asset') + '</optgroup></select></label>' +
        '<p class="hint late" id="err" hidden></p><button class="btn">Отправить предложение</button></form>' +
        (mineList.length ? '<p class="group">Мои предложения</p><div class="card">' + mineList.map(function (p) {
          return '<div class="row"><span style="flex:1"><b>' + esc(p.title) + '</b><small>' + STATUS[p.status] + '</small></span>' +
            (p.eventId ? '<button class="link" data-go="event" data-arg="' + p.eventId + '">Открыть</button>' : '') + '</div>';
        }).join('') + '</div>' : '') + '</div>');
      var f = s.querySelector('form');
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        if (!f.title.value.trim() || !f.date.value) { var err = s.querySelector('#err'); err.hidden = false; err.textContent = 'Укажи название и примерную дату.'; return; }
        var np = Store.put('proposals', { title: f.title.value.trim(), idea: f.idea.value.trim(), date: new Date(f.date.value).toISOString(), toUnitId: f.to.value, authorUid: me.id, status: 'pending', at: new Date().toISOString() });
        if (window.Push) Push.notify('proposal', np.id);
        UI.toast('Предложение отправлено');
        App.show();
      });
      return s;
    }
  });

  window.Events = {
    countdown: countdown, plate: plate, trash: trash, fromTemplate: fromTemplate, toTemplate: toTemplate, decide: decide, canEditEvent: canEditEvent, eventRow: eventRow, proposalRow: proposalRow, bindDecisions: bindDecisions, builtin: BUILTIN };
})();
