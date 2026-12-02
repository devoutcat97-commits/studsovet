/* Объявления и сводка (главный экран). */
(function () {
  'use strict';

  var esc = UI.esc;
  function el(html) { var s = document.createElement('section'); s.className = 'screen on'; s.innerHTML = html; return s; }
  function back(to, title) {
    return '<div class="bar"><button class="ib" data-go="' + to + '" aria-label="Назад"><svg class="i"><use href="#back"/></svg></button><h1>' + title + '</h1></div>';
  }
  function active() { return Store.list('members').filter(function (m) { return m.status === 'active'; }); }
  // Кому объявление: всем (unitId пуст) или одному отделу/активу. Автор и руководство видят все.
  function audience(a) { return active().filter(function (m) { return !a.unitId || (m.positions || []).some(function (p) { return p.unitId === a.unitId; }); }); }
  function visible(a, me) { return !a.unitId || a.authorUid === me.id || Units.canAnnounce(me) || audience(a).some(function (m) { return m.id === me.id; }); }
  function sorted(me) { me = me || App.me(); return Store.list('announcements').filter(function (a) { return visible(a, me); }).sort(function (a, b) { return new Date(b.at) - new Date(a.at); }); }
  // Непрочитанные важные — то, что требует отметки «ознакомлен».
  // Отметки «ознакомлен» лежат отдельно: документ <объявление>_<uid>.
  function hasRead(a, uid) { return !!Store.get('reads', a.id + '_' + uid); }
  function unread(me) { return sorted(me).filter(function (a) { return a.important && a.authorUid !== me.id && !hasRead(a, me.id); }); }
  function ago(iso, now) {
    var n = UI.daysBetween(new Date(iso), now), d = new Date(iso);
    var t = d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
    return n === 0 ? 'сегодня ' + t : n === 1 ? 'вчера ' + t : UI.longDate(d);
  }
  // Сколько из адресатов (все активные, кроме автора) отметили «ознакомлен».
  function readStats(a) {
    var all = audience(a).filter(function (m) { return m.id !== a.authorUid; });
    var not = all.filter(function (m) { return !hasRead(a, m.id); });
    return { total: all.length, read: all.length - not.length, not: not };
  }
  function author(a) {
    var m = Store.get('members', a.authorUid);
    return m ? Units.title(m).split(', ')[0] : '—';
  }

  function card(a, me, now) {
    var read = hasRead(a, me.id) || a.authorUid === me.id, st = readStats(a);
    var mineToSee = a.authorUid === me.id || Units.isTop(me);
    return '<div class="card" data-ann="' + a.id + '">' + (a.important ? '<span class="tag gold"><svg class="i"><use href="#star"/></svg>Важно</span>' : '') +
      '<h2' + (a.important ? ' style="margin-top:8px"' : '') + '>' + (a.important ? '<mark class="hl">' + esc(a.title) + '</mark>' : esc(a.title)) + '</h2>' +
      '<p style="font-size:15px;color:var(--text-2);white-space:pre-line">' + esc(a.text) + '</p>' +
      '<p style="font-size:13px;color:var(--text-2);margin:10px 0">' + esc(author(a)) + ' · ' + ago(a.at, now) + (a.unitId && Units.unit(a.unitId) ? ' · для: ' + esc(Units.unit(a.unitId).name) : '') + (a.editedAt ? ' · изменено' : '') + '</p>' +
      (a.important ? (read ? '<span class="tag ok"><svg class="i"><use href="#ok"/></svg>Ты ознакомлен(а)</span>'
        : '<button class="btn sm" data-ack="' + a.id + '">Ознакомлен(а)</button>') : '') +
      (a.important && mineToSee ? '<button class="link" data-go="reads" data-arg="' + a.id + '" style="margin-left:12px">Прочитали ' + st.read + ' из ' + st.total + '</button>' : '') +
      (a.authorUid === me.id || Units.canAnnounce(me) ? '<button class="link" data-go="newnews" data-arg="' + a.id + '" style="margin-left:12px">Изменить</button>' : '') +
      (a.authorUid === me.id || Units.canAnnounce(me) ? '<button class="link danger" data-delann="' + a.id + '" style="margin-left:12px">Удалить</button>' : '') +
      '</div>';
  }
  function bindAck(root, me) {
    root.addEventListener('click', function (e) {
      var d = e.target.closest('[data-delann]');
      if (d) {
        var an = Store.get('announcements', d.dataset.delann);
        UI.confirm('Удалить объявление «' + an.title + '»?', 'Удалить', true).then(function (ok) {
          if (!ok) return;
          Bin.drop('announcements', an, me); App.show();
          UI.toast('Объявление в корзине', 'Вернуть', function () { Bin.restore('announcements', Store.get('announcements', an.id) || an); App.show(); });
        });
        return;
      }
      var b = e.target.closest('[data-ack]'); if (!b) return;
      var a = Store.get('announcements', b.dataset.ack);
      Store.put('reads', { id: b.dataset.ack + '_' + me.id, annId: b.dataset.ack, uid: me.id, at: new Date().toISOString() }); App.show();
    });
  }

  App.screen('news', {
    render: function () {
      var me = App.me(), now = new Date(), list = sorted(me);
      var s = el('<div class="bar"><h1>Объявления</h1>' + (Units.canAnnounce(me) ? '<button class="ib" data-go="newnews" aria-label="Новое объявление"><svg class="i"><use href="#plus"/></svg></button>' : '') + '</div>' +
        '<div class="scroll">' + (list.map(function (a) { return card(a, me, now); }).join('') ||
        UI.empty('mega', 'Объявлений нет', 'Здесь появятся новости от руководства.')) + '</div>');
      bindAck(s, me);
      return s;
    }
  });

  App.screen('reads', {
    tab: 'news',
    render: function (id) {
      var a = Store.get('announcements', id);
      if (!a) return el(back('news', 'Кто прочитал') + '<div class="empty"><b>Объявление не найдено</b></div>');
      var st = readStats(a), not = st.not, n = st.read, all = { length: st.total };
      return el(back('news', 'Кто прочитал') + '<div class="scroll" tabindex="0"><div class="card"><h2>' + esc(a.title) + '</h2>' +
        '<p class="num" style="color:var(--text-2)">Прочитали ' + n + ' из ' + all.length + '</p><div class="progress"><i style="width:' + (all.length ? Math.round(n / all.length * 100) : 0) + '%"></i></div></div>' +
        (not.length ? '<p class="group lt">Ещё не прочитали · ' + not.length + '</p><div class="card">' + not.map(function (m) {
          return '<div class="row">' + UI.ava(m) + '<span><b>' + esc(m.name) + '</b><small>' +
            esc(Units.title(m)) + '</small></span></div>';
        }).join('') + '</div>' : '<p class="group">Прочитали все</p>') + '</div>');
    }
  });

  App.screen('newnews', {
    tab: 'news',
    render: function (id) {
      var me = App.me(), old = id && Store.get('announcements', id);
      var title = old ? 'Изменить объявление' : 'Новое объявление';
      if (!Units.canAnnounce(me) && !(old && old.authorUid === me.id)) return el(back('news', title) + '<div class="empty"><b>Нет прав</b>Объявления публикуют председатель, заместитель и секретарь.</div>');
      var opt = function (v, t) { return '<option value="' + v + '"' + ((old && old.unitId || '') === v ? ' selected' : '') + '>' + esc(t) + '</option>'; };
      var s = el(back('news', title) + '<div class="scroll"><form class="form" novalidate>' +
        '<label class="f">Заголовок<input class="inp" name="title" maxlength="120" required value="' + esc(old ? old.title : '') + '"></label>' +
        '<label class="f">Текст<textarea class="inp" name="text" rows="6" maxlength="4000" required>' + esc(old ? old.text : '') + '</textarea></label>' +
        '<label class="f">Кому<select class="inp" name="to">' + opt('', 'Всем') + Units.all.filter(function (u) { return u.id !== 'lead'; }).map(function (u) { return opt(u.id, u.name); }).join('') + '</select></label>' +
        '<label class="consent"><input type="checkbox" name="imp"' + (old && old.important ? ' checked' : '') + '> Важное: попросить отметить «Ознакомлен(а)»</label>' +
        (old ? '<p class="hint">Отметки «ознакомлен» сохранятся. Уведомление повторно не придёт.</p>' : '') +
        '<p class="hint late" id="err" hidden></p><button class="btn">' + (old ? 'Сохранить' : 'Опубликовать') + '</button></form></div>');
      var f = s.querySelector('form');
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        if (!f.title.value.trim() || !f.text.value.trim()) { var err = s.querySelector('#err'); err.hidden = false; err.textContent = 'Нужны заголовок и текст.'; return; }
        var rec = { title: f.title.value.trim(), text: f.text.value.trim(), important: f.imp.checked, unitId: f.to.value || null };
        if (old) {
          var cur = Store.get('announcements', id) || old;
          Store.put('announcements', Object.assign(cur, rec, { editedAt: new Date().toISOString() }));
          UI.toast('Объявление изменено');
        } else {
          var na = Store.put('announcements', Object.assign(rec, { authorUid: me.id, at: new Date().toISOString() }));
          if (na.important && window.Push) Push.notify('announcement', na.id);
        }
        App.go('news');
      });
      return s;
    }
  });

  // Сводка: что на мне, что скоро, что прочитать, что ждёт решения.
  // Фразы под именем: что сегодня, ближайшее мероприятие, непрочитанное.
  function phrases(me, now, g, evs) {
    var out = [], n = g.today.length + g.overdue.length;
    out.push(n ? 'Сегодня ' + n + ' ' + UI.plural(n, 'задача', 'задачи', 'задач') + (g.overdue.length ? ', из них просрочено ' + g.overdue.length : '') : 'На сегодня задач нет');
    if (evs[0]) out.push('Ближайшее: ' + evs[0].title + ' · ' + Events.countdown(evs[0].date, now));
    var u = unread(me).length; if (u) out.push(u + ' ' + UI.plural(u, 'новое объявление', 'новых объявления', 'новых объявлений'));
    return out;
  }
  // Полоса ближайших 7 дней: точки — мои сроки, цветные — мероприятия подразделений.
  var WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
  function weekStrip(me, now) {
    var mine = Tasks.pick('mine', me).filter(function (t) { return t.status !== 'done'; }), evs = Store.list('events');
    var days = '';
    for (var i = 0; i < 7; i++) {
      var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
      var ts = mine.filter(function (t) { return UI.daysBetween(d, new Date(t.deadline)) === 0; });
      var es = evs.filter(function (e) { return UI.daysBetween(d, new Date(e.date)) === 0; });
      var dots = ts.slice(0, 3).map(function () { return '<i class="dt"></i>'; }).join('') + es.slice(0, 2).map(function (e) { return '<i class="de" style="--u:' + Units.color(e.unitId) + '"></i>'; }).join('');
      var label = WD[d.getDay()] + ', ' + d.getDate() + ': ' + (ts.length ? ts.length + ' ' + UI.plural(ts.length, 'срок', 'срока', 'сроков') : 'сроков нет') + (es.length ? ', мероприятий ' + es.length : '');
      days += '<button class="day' + (i === 0 ? ' now' : '') + (d.getDay() % 6 === 0 ? ' off' : '') + '" data-go="' + (es.length && !ts.length ? 'events' : 'tasks') + '" aria-label="' + label + '"><small>' + WD[d.getDay()] + '</small><b class="num">' + d.getDate() + '</b><span class="dots">' + dots + '</span></button>';
    }
    return '<div class="card week"><h2>Неделя</h2><div class="days">' + days + '</div></div>';
  }

  var lastPct = null;
  App.screen('home', {
    render: function () {
      var me = App.me(), now = new Date(), today = new Date(now.toDateString());
      var g = UI.groupByDue(Tasks.pick('mine', me), now);
      var open = g.overdue.concat(g.today, g.week, g.later);
      var evs = Store.list('events').filter(function (e) { return new Date(e.date) >= today; })
        .sort(function (a, b) { return new Date(a.date) - new Date(b.date); }).slice(0, 3);
      var news = unread(me).slice(0, 2);
      var props = Store.list('proposals').filter(function (p) { return p.status === 'pending' && Units.canDecide(me, p); });
      var place = (me.positions || []).map(function (p) { var u = Units.unit(p.unitId); return u ? u.name.replace('Актив ', 'актив ') : ''; }).filter(Boolean).join(' · ') || 'Член студсовета';
      // Неделя: мои задачи со сроком в пределах 7 дней назад и вперёд.
      var wk = Tasks.pick('mine', me).filter(function (t) { return Math.abs(UI.daysBetween(now, new Date(t.deadline))) <= 7; });
      var wkDone = wk.filter(function (t) { return t.status === 'done'; }).length, pct = wk.length ? wkDone / wk.length : 0, C = 2 * Math.PI * 26;
      // Имя хранится как «Фамилия Имя»; пометки в скобках не показываем.
      var nm = me.name.replace(/\s*\(.*?\)/g, '').trim().split(/\s+/), first = nm[0];
      var html = '<div class="scroll"><header class="hero"><svg class="wm" viewBox="0 0 24 24" aria-hidden="true"><use href="#star"/></svg>' +
        '<div class="htop"><span class="logo"><img src="icons/logo-128.png" alt="Логотип студсовета"></span><span class="hdate">' + UI.longDate(now) + '</span>' +
        '<button class="ib hb" data-go="search" aria-label="Поиск"><svg class="i"><use href="#search"/></svg></button></div>' +
        '<p class="hhi">' + UI.greeting(now) + ',</p><h1 class="hname" data-reveal>' + esc(first) + '</h1><p class="hplace">' + esc(place) + '</p>' +
        '<p class="hrot" aria-live="off" data-rotate="' + esc(JSON.stringify(phrases(me, now, g, evs))) + '"></p></header><div class="home">';
      html += '<div class="card stat"><svg class="ring" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="26"/><circle class="fg" cx="32" cy="32" r="26" style="stroke-dasharray:' + C.toFixed(1) + ';stroke-dashoffset:' + (C * (1 - pct)).toFixed(1) + ';--from:' + (C * (1 - (lastPct == null ? 0 : lastPct))).toFixed(1) + '"/></svg>' +
        '<span class="ringn num"' + (wk.length ? ' data-tick="' + Math.round(pct * 100) + '" data-key="ring" data-suffix="%">' + Math.round(pct * 100) + '%' : '>—') + '</span><span style="flex:1"><b>' + (wk.length ? 'Готово ' + wkDone + ' из ' + wk.length : 'На неделе задач нет') + '</b><small>задачи за неделю до и после сегодня</small>' +
        '<span class="pills"><span class="tag' + (g.overdue.length ? ' late' : ' ok') + '">Просрочено ' + g.overdue.length + '</span><span class="tag info">Сегодня ' + g.today.length + '</span></span></span></div>';
      lastPct = pct;
      html += weekStrip(me, now);
      // Праздничная карточка: на сегодня всё закрыто, а сегодня что-то было сделано.
      var doneToday = Tasks.pick('mine', me).filter(function (t) { return t.status === 'done' && t.doneAt && UI.daysBetween(new Date(t.doneAt), now) === 0; }).length;
      if (!g.overdue.length && !g.today.length && doneToday) html += '<div class="card yay"><span class="ystar" aria-hidden="true"><svg class="i"><use href="#star"/></svg></span>' +
        '<span><b>Всё на сегодня сделано</b><small>Закрыто сегодня: ' + doneToday + '. Отдыхай — или загляни в задачи на неделю.</small></span></div>';
      html += '<div class="card" data-leave><h2>Мои задачи <button class="link" data-go="tasks">Все ' + open.length + '</button></h2>' +
        (open.slice(0, 4).map(function (t) { return Tasks.row(t, now); }).join('') || UI.empty('ok', 'Задач нет', 'Можно выдохнуть.', true)) + '</div>';
      html += '<div class="card"><h2>Ближайшие мероприятия <button class="link" data-go="events">Все</button></h2>' +
        (evs.map(function (e) { return Events.eventRow(e, now); }).join('') || UI.empty('cal', 'Пока пусто', 'Ничего не запланировано.', true)) + '</div>';
      if (news.length) html += '<div class="card"><h2>Объявления <button class="link" data-go="news">Все</button></h2>' + news.map(function (a) {
        return '<button class="row" data-go="news"><span style="flex:1"><span class="tag gold"><svg class="i"><use href="#star"/></svg>Важно</span><b style="margin-top:6px">' +
          esc(a.title) + '</b><small>Отметь, что ознакомлен(а)</small></span></button>';
      }).join('') + '</div>';
      var ld = window.Leads ? Leads.unread(me) : [];
      if (ld.length) html += '<div class="card"><h2>Руководителям <button class="link" data-go="leads">Открыть</button></h2>' + ld.slice(0, 2).map(function (p) {
        return '<button class="row" data-go="leads"><span style="flex:1"><span class="tag ' + (p.kind === 'task' ? 'gold' : 'info') + '">' + (p.kind === 'task' ? 'Задача' : 'Информация') + '</span><b style="margin-top:6px">' + esc(p.title) + '</b></span></button>';
      }).join('') + '</div>';
      if (props.length) html += '<div class="card"><h2>Предложения мероприятий</h2>' + props.map(Events.proposalRow).join('') + '</div>';
      var s = el(html + '</div></div>');
      Tasks.bindChecks(s, me);
      Events.bindDecisions(s, me);
      return s;
    }
  });

  window.News = { unread: unread, audience: audience };
})();
