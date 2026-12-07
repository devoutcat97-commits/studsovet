/* Задачи: список по срокам, карточка с комментариями, создание. */
(function () {
  'use strict';

  var esc = UI.esc;
  var filter = 'mine';
  var GROUPS = [['overdue', 'Просрочено'], ['today', 'Сегодня'], ['week', 'На этой неделе'], ['later', 'Позже']];
  var STATUS = [['todo', 'Не начато'], ['doing', 'В работе'], ['done', 'Готово']];

  function el(html) { var s = document.createElement('section'); s.className = 'screen on'; s.innerHTML = html; return s; }
  function member(id) { return Store.get('members', id) || { name: '—', positions: [] }; }
  function short(name) { var p = name.split(' '); return p[1] ? p[0] + ' ' + p[1][0] + '.' : name; }
  function myUnits(m) { return m.positions.map(function (p) { return p.unitId; }); }
  // Совместная задача: assignees — все исполнители; assigneeUid — первый, для старых задач и сервера.
  // open — «нужен человек»: исполнителя нет, любой может взять себе.
  function who(t) { return t.assignees && t.assignees.length ? t.assignees : t.assigneeUid ? [t.assigneeUid] : []; }
  function has(t, uid) { return who(t).indexOf(uid) >= 0; }
  function names(t) { return t.open && !who(t).length ? 'Нужен человек' : who(t).map(function (u) { return short(member(u).name); }).join(', '); }
  function unitName(id) { var u = Units.unit(id); return !u ? '' : u.id === 'lead' ? 'Весь студсовет' : u.name; }
  // Пункты: [{ t: текст, done, uid (свой человек) или whoText (как в документе) }].
  // Отметки пунктов лежат в ticks {номер: true/false} — их пишут точечно, без потерь при одновременной работе.
  function isDone(t, i) { var k = t.ticks && t.ticks[i]; return k != null ? !!k : !!(t.items[i] || {}).done; }
  function itemsLeft(t) { return (t.items || []).filter(function (x, i) { return !isDone(t, i); }).length; }

  // Какие задачи видны под каждым фильтром.
  function pick(f, me) {
    var all = Store.list('tasks');
    if (f === 'mine') return all.filter(function (t) { return has(t, me.id); });
    // Личные задачи других в общих списках не показываем (руководство видит всё).
    all = all.filter(function (t) { return !t.personal || has(t, me.id) || Units.isTop(me); });
    if (f === 'unit') { var u = myUnits(me); return all.filter(function (t) { return u.indexOf(t.unitId) >= 0; }); }
    return all;
  }

  // Строка задачи. withWho — показывать исполнителя (в чужих списках и чек-листах).
  function row(t, now, withWho) {
    var done = t.status === 'done', late = UI.isOverdue(t, now);
    var ev = t.eventId && Store.get('events', t.eventId);
    var when = done ? 'Готово' : late ? 'Просрочено · ' + UI.dueLabel(t.deadline, now) : UI.dueLabel(t.deadline, now);
    var n = (t.items || []).length, pts = n ? (n - itemsLeft(t)) + ' из ' + n : '';
    var sub = [t.personal ? 'личная' : '', withWho || t.open ? names(t) : '', when, pts, ev ? ev.title : ''].filter(Boolean).join(' · ');
    return '<div class="row' + (done ? ' done-t' : '') + '">' +
      '<button class="check' + (done ? ' done' : '') + (done && t.id === justDone ? ' pop' : '') + '" data-done="' + t.id + '" aria-label="' + (done ? 'Вернуть в работу' : 'Отметить выполненной') + '" aria-pressed="' + done + '">' +
      (done ? '<svg class="i" style="width:16px;height:16px"><use href="#ok"/></svg>' : '') + '</button>' +
      '<button style="text-align:left;flex:1" data-go="task" data-arg="' + t.id + '"><b>' + esc(t.title) + '</b><small' + (late ? ' class="late"' : '') + '>' + esc(sub) + '</small></button></div>';
  }

  // Галочка: выполнено / вернуть. Отмечать может исполнитель или тот, кто управляет подразделением.
  // Ответственный за мероприятие (например, автор одобренного предложения) тоже управляет его задачами.
  function ownsEvent(me, eventId) { var ev = eventId && Store.get('events', eventId); return !!ev && ev.ownerUid === me.id; }
  // Менять текст, срок, исполнителя и удалять — руководитель подразделения или ответственный за мероприятие.
  function itemsCard(t, me) {
    var list = t.items || []; if (!list.length) return '';
    var can = canEdit(me, t) && !t.deleted;
    return '<div class="items"><p class="group" style="margin:16px 0 6px">Что нужно · ' + (list.length - itemsLeft(t)) + ' из ' + list.length + '</p>' + list.map(function (it, i) {
      var p = it.uid ? short(member(it.uid).name) : it.whoText || '', d = isDone(t, i);
      return '<label class="row item' + (d ? ' done-t' : '') + '"><input type="checkbox" data-item="' + i + '"' + (d ? ' checked' : '') + (can ? '' : ' disabled') + '>' +
        '<span style="flex:1;min-width:0">' + esc(it.t) + (p ? '<small>' + esc(p) + '</small>' : '') + '</span></label>';
    }).join('') + '</div>';
  }
  function canManageTask(me, t) { return (t.personal && t.createdBy === me.id) || Units.canManage(me, t.unitId) || ownsEvent(me, t.eventId); }
  function canEdit(me, t) { return has(t, me.id) || Units.canManage(me, t.unitId) || ownsEvent(me, t.eventId); }
  var justDone = null;
  // Тому, кто поставил задачу, — пуш «выполнено» (если это не он сам).
  function doneSignal(t, me) { if (t.createdBy && t.createdBy !== me.id && window.Push) Push.notify('done', t.id); }
  function bindChecks(root, me) {
    root.addEventListener('click', function (e) {
      var b = e.target.closest('[data-done]');
      if (!b) return;
      var t = Store.get('tasks', b.dataset.done);
      if (!canEdit(me, t)) return UI.toast('Отмечать может исполнитель или руководитель подразделения.');
      if (t.status !== 'done' && itemsLeft(t)) { UI.toast('Осталось пунктов: ' + itemsLeft(t) + '. Отметь их в задаче.'); return App.go('task', t.id); }
      var prev = t.status, done = prev !== 'done';
      function apply(st) {
        t = Store.get('tasks', t.id) || t;
        t.status = st; t.doneAt = st === 'done' ? new Date().toISOString() : null;
        justDone = st === 'done' ? t.id : null;
        setTimeout(function () { justDone = null; }, 800);
        Store.put('tasks', t); App.show();
        if (st === 'done') doneSignal(t, me);
      }
      if (!done) return apply('todo');
      b.classList.add('done', 'pop'); b.innerHTML = '<svg class="i" style="width:16px;height:16px"><use href="#ok"/></svg>';
      UI.burst(b);
      var row = b.closest('.row'), leave = b.closest('[data-leave]');
      if (leave) row.classList.add('leaving');
      setTimeout(function () {
        apply('done');
        UI.toast('Готово: ' + t.title, 'Отменить', function () { apply(prev); });
      }, leave ? 460 : 0);
    });
  }

  App.screen('tasks', {
    render: function () {
      var me = App.me(), now = new Date();
      // Закрытые больше полутора месяцев назад на телефоне не лежат — догружаем свои, когда смотрят «Готово».
      if (filter === 'done' && window.Cloud && Cloud.fetch) {
        Cloud.fetch('tasks', 'mydone', function (db) { return db.collection('tasks').where('assigneeUid', '==', me.id).where('status', '==', 'done'); }).catch(function () {});
        Cloud.fetch('tasks', 'mydone2', function (db) { return db.collection('tasks').where('assignees', 'array-contains', me.id); }).catch(function () {});
      }
      var list = pick(filter === 'done' ? 'mine' : filter, me);
      var g = UI.groupByDue(list, now);
      var count = function (f) { return pick(f, me).filter(function (t) { return t.status !== 'done'; }).length; };
      var chips = [['mine', 'Мои'], ['unit', 'Подразделения'], ['all', 'Все'], ['done', 'Готово']].map(function (c) {
        return '<button class="chip" data-f="' + c[0] + '" aria-pressed="' + (filter === c[0]) + '">' + c[1] +
          (c[0] !== 'done' ? ' · ' + count(c[0]) : '') + '</button>';
      }).join('');
      var body = '';
      if (filter === 'done') {
        // Свежие сверху: старые закрытые задачи ищут редко.
        g.done.sort(function (a, b) { return new Date(b.doneAt || b.deadline) - new Date(a.doneAt || a.deadline); });
        body = g.done.length ? '<div class="card">' + g.done.map(function (t) { return row(t, now); }).join('') + '</div>'
          : UI.empty('ok', 'Пока ничего не закрыто', 'Отмечай задачи галочкой, и они появятся здесь.');
      } else {
        GROUPS.forEach(function (gr) {
          if (!g[gr[0]].length) return;
          body += '<p class="group' + (gr[0] === 'overdue' ? ' lt' : '') + '">' + gr[1] + '</p><div class="card">' +
            g[gr[0]].map(function (t) { return row(t, now, filter !== 'mine'); }).join('') + '</div>';
        });
        if (!body) body = UI.empty('tasks', 'Задач нет', 'Здесь появятся задачи с ближайшими сроками.');
      }
      var s = el('<div class="bar"><h1>Задачи</h1><button class="ib" data-go="search" aria-label="Поиск"><svg class="i"><use href="#search"/></svg></button></div><div class="chips" role="group" aria-label="Какие задачи">' + chips + '</div>' +
        '<div class="scroll"' + (filter === 'done' ? '' : ' data-leave') + '>' + body + '</div>' +
        '<button class="fab flex" data-go="newtask"><svg class="i"><use href="#plus"/></svg>Задача</button>');
      s.querySelector('.chips').addEventListener('click', function (e) {
        var c = e.target.closest('[data-f]'); if (c) { filter = c.dataset.f; App.show(); }
      });
      bindChecks(s, me);
      return s;
    }
  });

  App.screen('task', {
    tab: 'tasks',
    render: function (id) {
      var me = App.me(), now = new Date(), t = Store.get('tasks', id);
      if (!t || t.deleted) return el('<div class="bar"><button class="ib" data-go="tasks" aria-label="Назад"><svg class="i"><use href="#back"/></svg></button><h1>Задача</h1></div><div class="empty"><b>Задача не найдена</b>Возможно, её удалили.</div>');
      if (window.Cloud && Cloud.need) Cloud.need('comments', 't:' + id, function (db) { return db.collection('comments').where('taskId', '==', id); });
      var ev = t.eventId && Store.get('events', t.eventId), u = Units.unit(t.unitId);
      var late = UI.isOverdue(t, now), d = new Date(t.deadline);
      var lateDays = -UI.daysBetween(now, d);
      var list = Store.list('comments').filter(function (c) { return c.taskId === t.id; }).sort(function (a, b) { return a.at < b.at ? -1 : 1; });
      var comments = list.map(function (c) {
        var who = member(c.uid);
        return '<div class="comment">' + UI.ava(who) + '<div><small>' +
          (c.uid === me.id ? 'Ты' : esc(short(who.name))) + ' · ' + UI.dueLabel(c.at, now).replace(/ до /, ' ') + '</small><p>' + esc(c.text) + '</p></div></div>';
      }).join('') || '<p class="hint" style="padding:6px 0">Пока без комментариев.</p>';
      var s = el('<div class="bar"><button class="ib" data-go="tasks" aria-label="Назад"><svg class="i"><use href="#back"/></svg></button><h1>Задача</h1></div>' +
        '<div class="scroll"><div class="card"><h2 style="font-size:20px">' + esc(t.title) + '</h2>' +
        (late ? '<p class="tag late" style="margin:6px 0 14px"><svg class="i"><use href="#alert"/></svg>Просрочено' + (lateDays > 0 ? ' на ' + lateDays + ' дн.' : '') + '</p>' : '<div style="height:10px"></div>') +
        '<div class="meta"><svg class="i"><use href="#clock"/></svg><span>Срок <b class="num">' + UI.longDate(d) + ', ' + d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0') + '</b></span>' +
        '<svg class="i"><use href="#user"/></svg><span>' + (who(t).length > 1 ? 'Исполнители' : 'Исполнитель') + ' <b>' + esc(t.open && !who(t).length ? 'нужен человек' : who(t).map(function (u) { return member(u).name; }).join(', ')) + '</b></span>' +
        (ev ? '<svg class="i"><use href="#cal"/></svg><span>Мероприятие <b>' + esc(ev.title) + '</b></span>' : '') +
        (u ? '<svg class="i"><use href="#folder"/></svg><span>Подразделение <b>' + esc(unitName(u.id)) + '</b></span>' : '') + '</div>' +
        (t.details ? '<p style="margin-top:12px;font-size:15px;white-space:pre-line">' + esc(t.details) + '</p>' : '') +
        (t.open && !who(t).length ? '<button class="btn" id="claim" style="margin-top:14px">Возьму себе</button>' : '') +
        itemsCard(t, me) +
        '<div class="segm" style="margin-top:16px" role="group" aria-label="Статус">' + STATUS.map(function (st) {
          return '<button data-st="' + st[0] + '" aria-pressed="' + (t.status === st[0]) + '"' + (canEdit(me, t) ? '' : ' disabled') + '>' + st[1] + '</button>';
        }).join('') + '</div></div>' +
        (canManageTask(me, t) && !t.deleted ? '<div class="card"><button class="row" data-go="edittask" data-arg="' + t.id + '"><svg class="i"><use href="#settings"/></svg><span style="flex:1"><b>Изменить задачу</b><small>Название, исполнитель, срок, подробности</small></span><svg class="i"><use href="#next"/></svg></button>' +
          '<button class="row danger" id="tdel"><svg class="i"><use href="#trash"/></svg><span><b>Удалить задачу</b></span></button></div>' : '') +
        '<div class="card"><h2>Комментарии · ' + list.length + '</h2>' + comments + '</div></div>' +
        '<form class="composer"><input class="inp" name="c" placeholder="Написать комментарий" aria-label="Комментарий" maxlength="1000" required>' +
        '<button class="send" aria-label="Отправить"><svg class="i"><use href="#send"/></svg></button></form>');
      var cl = s.querySelector('#claim');
      if (cl) cl.addEventListener('click', function () {
        t = Store.get('tasks', id) || t;
        if (!t.open || who(t).length) { UI.toast('Эту задачу уже взяли.'); return App.show(); }
        t.assignees = [me.id]; t.assigneeUid = me.id; t.open = false;
        Store.put('tasks', t); UI.toast('Задача теперь твоя');
        if (window.Push) Push.notify('claim', t.id);
        App.show();
      });
      s.addEventListener('change', function (e) {
        var c = e.target.closest('[data-item]'); if (!c) return;
        t = Store.get('tasks', id) || t;
        var n = +c.dataset.item; if (!(t.items || [])[n]) return;
        var fx = {}; fx['ticks.' + n] = c.checked;
        Store.patch('tasks', id, fx); t = Store.get('tasks', id);
        // Все пункты отмечены — задача выполнена; сняли галочку — снова в работе.
        var was = t.status, st = {};
        if (!itemsLeft(t)) { if (was !== 'done') st = { status: 'done', doneAt: new Date().toISOString() }; }
        else if (was === 'done' || was === 'todo') st = { status: 'doing', doneAt: null };
        if (st.status) Store.patch('tasks', id, st);
        App.show();
        if (t.status === 'done' && was !== 'done') { UI.toast('Все пункты готовы — задача выполнена'); doneSignal(t, me); }
      });
      s.querySelector('.segm').addEventListener('click', function (e) {
        var b = e.target.closest('[data-st]'); if (!b || b.disabled) return;
        t = Store.get('tasks', id) || t;
        if (t.status === b.dataset.st) return;
        t.status = b.dataset.st; t.doneAt = t.status === 'done' ? new Date().toISOString() : null;
        Store.put('tasks', t); App.show();
        if (t.status === 'done') doneSignal(t, me);
      });
      var td = s.querySelector('#tdel');
      if (td) td.addEventListener('click', function () {
        UI.confirm('Удалить задачу «' + t.title + '»?', 'Удалить', true).then(function (ok) {
          if (!ok) return;
          t = Store.get('tasks', id) || t;
          Bin.drop('tasks', t, me);
          UI.toast('Задача в корзине', 'Вернуть', function () { Bin.restore('tasks', Store.get('tasks', id) || t); App.show(); });
          App.go(t.eventId ? 'event' : 'tasks', t.eventId || null);
        });
      });
      s.querySelector('.composer').addEventListener('submit', function (e) {
        e.preventDefault();
        var text = this.c.value.trim(); if (!text) return;
        var c = Store.put('comments', { taskId: t.id, uid: me.id, text: text, at: new Date().toISOString() });
        if (window.Push) Push.notify('comment', c.id);
        App.show();
      });
      return s;
    }
  });

  // «бейджи — Дроганова» → пункт со своим человеком (ищем по фамилии или имени; не нашли — оставляем текстом).
  function findMember(word) {
    var w = String(word || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я ]/g, ' ').trim().split(/\s+/)[0];
    if (!w || w.length < 3) return null;
    var hit = Store.list('members').filter(function (m) { return m.status === 'active' && m.name.toLowerCase().replace(/ё/g, 'е').split(/\s+/).some(function (p) { return p === w || (w.length >= 4 && p.indexOf(w) === 0); }); });
    return hit.length === 1 ? hit[0].id : null;
  }
  function parseItems(text) {
    return String(text || '').split('\n').map(function (l) { return l.replace(/^\s*[-–•*]\s*/, '').trim(); }).filter(Boolean).slice(0, 60).map(function (l) {
      var m = /^(.*?)\s+[—–-]\s+([^—–-]+)$/.exec(l), it = { t: (m ? m[1] : l).slice(0, 300), done: false };
      if (m) { var id = findMember(m[2]); if (id) it.uid = id; else it.whoText = m[2].trim().slice(0, 60); }
      return it;
    });
  }
  function itemsText(list) { return (list || []).map(function (i) { return i.t + (i.uid ? ' — ' + member(i.uid).name.split(' ').slice(-1)[0] : i.whoText ? ' — ' + i.whoText : ''); }).join('\n'); }

  // Личная задача: любой ставит задачу только себе (напоминалка). Видят её он и руководство.
  function personalForm(me) {
    var tomorrow = new Date(Date.now() + 864e5); tomorrow.setHours(18, 0, 0, 0);
    var local = new Date(tomorrow - tomorrow.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
    var s = el('<div class="bar"><button class="ib" data-go="tasks" aria-label="Назад"><svg class="i"><use href="#back"/></svg></button><h1>Личная задача</h1></div>' +
      '<div class="scroll"><form class="form" novalidate><p class="hint">Задача для себя: придёт напоминание за час до срока. В общих списках её видишь только ты (и руководство), но это не секрет: не пиши сюда личное.</p>' +
      '<label class="f">Что сделать<input class="inp" name="title" required maxlength="140" placeholder="Например, забрать грамоты"></label>' +
      '<label class="f">Срок<input class="inp" type="datetime-local" name="deadline" required value="' + local + '"></label>' +
      '<label class="f">Что нужно <span class="hint">необязательно: каждый пункт с новой строки</span><textarea class="inp" name="items" rows="3" maxlength="3000"></textarea></label>' +
      '<label class="f">Подробности <span class="hint">необязательно</span><textarea class="inp" name="details" rows="3" maxlength="2000"></textarea></label>' +
      '<p class="hint late" id="err" hidden></p><button class="btn">Создать</button></form></div>');
    var f = s.querySelector('form');
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!f.title.value.trim() || !f.deadline.value) { var err = s.querySelector('#err'); err.hidden = false; err.textContent = 'Напиши, что сделать, и выбери срок.'; return; }
      Store.put('tasks', { title: f.title.value.trim(), personal: true, assignees: [me.id], assigneeUid: me.id, open: false, deadline: new Date(f.deadline.value).toISOString(),
        unitId: ((me.positions || [])[0] || { unitId: 'lead' }).unitId, eventId: null, details: f.details.value.trim(), items: parseItems(f.items.value), status: 'todo', createdBy: me.id });
      UI.toast('Личная задача создана');
      App.go('tasks');
    });
    return s;
  }

  var draftWho = null; // кого выбрали в недописанной задаче
  App.screen('newtask', {
    tab: 'tasks',
    render: function (eventId) {
      var me = App.me();
      var own = eventId && ownsEvent(me, eventId) ? Store.get('events', eventId).unitId : null;
      var units = Units.all.filter(function (u) { return Units.canManage(me, u.id) || u.id === own; });
      if (!units.length) return personalForm(me);
      if (!units.length) return el('<div class="bar"><button class="ib" data-go="tasks" aria-label="Назад"><svg class="i"><use href="#back"/></svg></button><h1>Новая задача</h1></div><div class="empty"><b>Нет прав</b>Ставить задачи могут руководство, руководители отделов и главы активов. Попроси разрешение у председателя.</div>');
      var people = Store.list('members').filter(function (m) { return m.status === 'active'; });
      var events = Store.list('events').filter(function (e) { return new Date(e.date) >= new Date(new Date().toDateString()); });
      var tomorrow = new Date(Date.now() + 864e5); tomorrow.setHours(18, 0, 0, 0);
      var local = new Date(tomorrow - tomorrow.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
      var s = el('<div class="bar"><button class="ib" data-go="tasks" aria-label="Назад"><svg class="i"><use href="#back"/></svg></button><h1>Новая задача</h1></div>' +
        '<div class="scroll"><form class="form" novalidate>' +
        '<label class="f">Что сделать<input class="inp" name="title" required maxlength="140" placeholder="Например, купить шары"></label>' +
        '<div class="f">Исполнители<button type="button" class="inp pickbtn" id="who"><span></span><svg class="i"><use href="#users"/></svg></button>' +
        '<span class="hint">Можно выбрать нескольких — задача у них общая: общие пункты и комментарии</span></div>' +
        '<label class="consent"><input type="checkbox" name="open"> Нужен человек — пусть кто-то возьмёт себе</label>' +
        '<label class="f">Срок<input class="inp" type="datetime-local" name="deadline" required value="' + local + '"></label>' +
        '<label class="f">Подразделение<select class="inp" name="unit">' + units.map(function (u) { return '<option value="' + u.id + '">' + esc(unitName(u.id)) + '</option>'; }).join('') + '</select></label>' +
        '<label class="f">Мероприятие <span class="hint">необязательно</span><select class="inp" name="event"><option value="">Без мероприятия</option>' +
        events.map(function (e) { return '<option value="' + e.id + '"' + (e.id === eventId ? ' selected' : '') + '>' + esc(e.title) + '</option>'; }).join('') + '</select></label>' +
        '<label class="f">Что нужно <span class="hint">необязательно: каждый пункт с новой строки, человека — после тире: «бейджи — Дроганова»</span><textarea class="inp" name="items" rows="4" maxlength="3000"></textarea></label>' +
        '<label class="f">Подробности <span class="hint">необязательно</span><textarea class="inp" name="details" rows="3" maxlength="2000"></textarea></label>' +
        '<p class="hint late" id="err" hidden></p>' +
        '<button class="btn">Создать задачу</button></form></div>');
      var f = s.querySelector('form'), who = draftWho || [me.id], wb = s.querySelector('#who');
      function showWho() { if (!wb) return; wb.firstChild.textContent = UI.peopleLabel(who, me.id); wb.setAttribute('aria-label', 'Исполнители: ' + UI.peopleLabel(who, me.id) + '. Изменить'); }
      showWho();
      wb.addEventListener('click', function () { UI.pickPeople(who, 'Кто исполняет').then(function (ids) { if (ids) { who = draftWho = ids; showWho(); } wb.focus(); }); });
      if (eventId) { var ev = Store.get('events', eventId); if (ev && units.some(function (u) { return u.id === ev.unitId; })) f.unit.value = ev.unitId; }
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var err = s.querySelector('#err'), title = f.title.value.trim();
        if (!title || !f.deadline.value) { err.hidden = false; err.textContent = 'Напиши, что сделать, и выбери срок.'; return; }
        if (!Units.canManage(me, f.unit.value) && !(f.unit.value === own && f.event.value === eventId)) { err.hidden = false; err.textContent = 'Нет прав ставить задачи в этом подразделении.'; return; }
        var open = f.open.checked, ids = open ? [] : who;
        var nt = Store.put('tasks', { title: title, assignees: ids, assigneeUid: ids[0] || null, open: open, deadline: new Date(f.deadline.value).toISOString(), unitId: f.unit.value,
          eventId: f.event.value || null, details: f.details.value.trim(), items: parseItems(f.items.value), status: 'todo', createdBy: me.id });
        if (window.Push) Push.notify('task', nt.id);
        draftWho = null;
        UI.toast(open ? 'Задача ждёт, кто возьмёт' : ids.length > 1 ? 'Задача поставлена ' + ids.length + ' ' + UI.plural(ids.length, 'человеку', 'людям', 'людям') : 'Задача создана');
        App.go(f.event.value ? 'event' : 'tasks', f.event.value || null);
      });
      return s;
    }
  });

  App.screen('edittask', {
    tab: 'tasks',
    render: function (id) {
      var me = App.me(), t = Store.get('tasks', id);
      var head = '<div class="bar"><button class="ib" data-go="task" data-arg="' + (t ? t.id : '') + '" aria-label="Назад"><svg class="i"><use href="#back"/></svg></button><h1>Изменить задачу</h1></div>';
      if (!t || t.deleted || !canManageTask(me, t)) return el(head + UI.empty('tasks', 'Нет прав', 'Менять задачу может руководитель подразделения или ответственный за мероприятие.'));
      var d = new Date(t.deadline), local = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16), sel = who(t).slice();
      var s = el(head + '<div class="scroll"><form class="form" novalidate>' +
        '<label class="f">Что сделать<input class="inp" name="title" required maxlength="140" value="' + esc(t.title) + '"></label>' +
        (t.personal ? '' : '<div class="f">Исполнители<button type="button" class="inp pickbtn" id="who"><span></span><svg class="i"><use href="#users"/></svg></button></div>' +
        '<label class="consent"><input type="checkbox" name="open"' + (t.open && !who(t).length ? ' checked' : '') + '> Нужен человек — пусть кто-то возьмёт себе</label>') +
        '<label class="f">Срок<input class="inp" type="datetime-local" name="deadline" required value="' + local + '"></label>' +
        '<label class="f">Что нужно <span class="hint">каждый пункт с новой строки, человека — после тире</span><textarea class="inp" name="items" rows="5" maxlength="3000">' + esc(itemsText(t.items)) + '</textarea></label>' +
        '<label class="f">Подробности <span class="hint">необязательно</span><textarea class="inp" name="details" rows="4" maxlength="2000">' + esc(t.details || '') + '</textarea></label>' +
        '<p class="hint late" id="err" hidden></p><button class="btn">Сохранить</button></form></div>');
      var f = s.querySelector('form'), wb = s.querySelector('#who');
      var was = { title: t.title, who: sel.join(), open: !!(f.open && f.open.checked), deadline: local, details: t.details || '', items: itemsText(t.items) };
      function showWho() { if (!wb) return; wb.firstChild.textContent = sel.length ? UI.peopleLabel(sel, me.id) : 'Никого'; }
      showWho();
      if (wb) wb.addEventListener('click', function () { UI.pickPeople(sel, 'Кто исполняет').then(function (ids) { if (ids) { sel = ids; if (f.open) f.open.checked = false; showWho(); } wb.focus(); }); });
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var err = s.querySelector('#err');
        if (!f.title.value.trim() || !f.deadline.value) { err.hidden = false; err.textContent = 'Нужны название и срок.'; return; }
        var openOn = !!(f.open && f.open.checked);
        if (!openOn && !sel.length) { err.hidden = false; err.textContent = 'Выбери исполнителя или отметь «Нужен человек».'; return; }
        // Пока форма была открыта, задачу мог изменить другой: берём свежую и меняем только тронутые поля.
        var cur = Store.get('tasks', id);
        if (!cur || cur.deleted) { UI.toast('Задачу за это время удалили.'); return App.go('tasks'); }
        var ids = openOn ? [] : sel, added = ids.filter(function (u) { return !has(cur, u); });
        if (ids.join() !== was.who || openOn !== was.open) { cur.assignees = ids; cur.assigneeUid = ids[0] || null; cur.open = openOn; }
        if (f.title.value.trim() !== was.title) cur.title = f.title.value.trim();
        if (f.deadline.value !== was.deadline) cur.deadline = new Date(f.deadline.value).toISOString();
        if (f.details.value.trim() !== was.details) cur.details = f.details.value.trim();
        if (f.items.value.trim() !== was.items.trim()) {
          // Отметки у пунктов с тем же текстом сохраняем.
          var old = {}; (cur.items || []).forEach(function (i, n) { old[i.t] = isDone(cur, n); });
          cur.items = parseItems(f.items.value).map(function (i) { i.done = !!old[i.t]; return i; });
          delete cur.ticks;
        }
        Store.put('tasks', cur);
        if (added.length && window.Push) Push.notify('task', cur.id);
        UI.toast('Задача сохранена');
        App.go('task', cur.id);
      });
      return s;
    }
  });

  window.Tasks = { row: row, bindChecks: bindChecks, pick: pick, parseItems: parseItems, findMember: findMember, who: who, has: has, names: names, unitName: unitName };
})();
