/* Вход, заявка, ожидание одобрения; люди и заявки для руководства. */
(function () {
  'use strict';

  var esc = UI.esc;
  function el(html) { var s = document.createElement('section'); s.className = 'screen on'; s.innerHTML = html; return s; }
  function back(to, title) {
    return '<div class="bar"><button class="ib" data-go="' + to + '" aria-label="Назад"><svg class="i"><use href="#back"/></svg></button><h1>' + title + '</h1></div>';
  }
  function fail(s, msg) { var e = s.querySelector('.err'); e.hidden = false; e.textContent = msg; }
  function busy(btn, on) { btn.disabled = on; btn.style.opacity = on ? .6 : 1; }
  var LOGO = '<div class="logo"><img src="icons/logo-128.png" alt="Логотип студсовета"></div>';

  // Строка «подразделение + должность» (необязательная: можно быть просто членом студсовета).
  function unitSelect(sel) {
    return '<select class="inp" name="unit"><option value="">— только член студсовета —</option>' +
      ['lead', 'dept', 'asset'].map(function (k) {
        var label = { lead: 'Руководство', dept: 'Отделы', asset: 'Активы направлений' }[k];
        return '<optgroup label="' + label + '">' + Units.all.filter(function (u) { return u.kind === k; }).map(function (u) {
          return '<option value="' + u.id + '"' + (u.id === sel ? ' selected' : '') + '>' + esc(u.name) + '</option>';
        }).join('') + '</optgroup>';
      }).join('') + '</select>';
  }
  function postSelect(unitId, sel) {
    var u = Units.unit(unitId);
    if (!u) return '<select class="inp" name="post" disabled><option>—</option></select>';
    var posts = Units.posts[u.kind];
    // Без выбора — рядовая должность; в руководстве рядовой нет, там пусть выберут сами.
    if (!sel && posts.member) sel = 'member';
    return '<select class="inp" name="post">' + (sel ? '' : '<option value="">— выбери должность —</option>') + Object.keys(posts).map(function (k) {
      return '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' + posts[k] + '</option>';
    }).join('') + '</select>';
  }
  function positionRow(p) {
    return '<div class="card pos" style="margin:0;display:flex;flex-direction:column;gap:10px">' +
      '<label class="f">Подразделение' + unitSelect(p && p.unitId) + '</label><label class="f">Должность<span class="postwrap">' + postSelect(p && p.unitId, p && p.post) + '</span></label></div>';
  }
  function bindPositions(s) {
    s.addEventListener('change', function (e) {
      if (e.target.name !== 'unit') return;
      e.target.closest('.pos').querySelector('.postwrap').innerHTML = postSelect(e.target.value);
    });
    var add = s.querySelector('[data-addpos]');
    if (add) add.addEventListener('click', function () { add.insertAdjacentHTML('beforebegin', positionRow()); });
  }
  function readPositions(s) {
    var out = [];
    s.querySelectorAll('.pos').forEach(function (r) {
      var u = r.querySelector('[name=unit]').value, p = r.querySelector('[name=post]');
      if (u && p && !p.disabled && p.value) out.push({ unitId: u, post: p.value });
    });
    return out;
  }

  App.screen('auth_out', {
    noTabs: true,
    render: function () {
      // iPhone, открыто с иконки: окно входа Google там часто не открывается.
      var IOS_APP = navigator.standalone === true;
      var s = el('<div class="scroll"><div class="center" style="padding-top:48px">' + LOGO +
        '<div><h1>Студенческий совет</h1><p>Алтайский филиал РАНХиГС. Задачи, мероприятия и объявления актива в одном месте.</p></div>' +
        '<form class="form" style="padding:0" novalidate>' +
        '<label class="f">Почта<input class="inp" type="email" name="email" autocomplete="email" required></label>' +
        '<label class="f">Пароль<span class="pw"><input class="inp" type="password" name="pass" autocomplete="current-password" required>' +
        '<button type="button" class="ib eye" aria-label="Показать пароль" aria-pressed="false"><svg class="i"><use href="#eye"/></svg></button></span></label>' +
        '<p class="hint late err" hidden></p>' +
        '<button class="btn" name="in">Войти</button>' +
        '<button class="btn ghost" type="button" name="up">Зарегистрироваться</button>' +
        '<div class="or">или</div><button class="btn ghost" type="button" name="google">Войти через Google</button>' +
        (IOS_APP ? '<p class="hint" style="text-align:center">На iPhone с иконки Google может не открыться. Входил(а) через Google? Впиши почту, нажми «Забыл(а) пароль», задай пароль и входи по почте.</p>' : '') +
        '<button class="link" type="button" name="reset" style="align-self:center">Забыл(а) пароль</button></form></div></div>');
      var f = s.querySelector('form');
      s.querySelector('.eye').addEventListener('click', function () {
        var show = f.pass.type === 'password';
        f.pass.type = show ? 'text' : 'password';
        this.setAttribute('aria-pressed', show);
        this.setAttribute('aria-label', show ? 'Скрыть пароль' : 'Показать пароль');
        this.querySelector('use').setAttribute('href', show ? '#eyeoff' : '#eye');
      });
      function run(btn, p) {
        busy(btn, true);
        p.catch(function (e) { fail(s, Cloud.human(e)); }).then(function () { busy(btn, false); });
      }
      f.addEventListener('submit', function (e) { e.preventDefault(); run(f.in, Cloud.signIn(f.email.value.trim(), f.pass.value)); });
      f.up.addEventListener('click', function () {
        if (f.pass.value.length < 8) return fail(s, 'Придумай пароль не короче 8 символов и нажми ещё раз.');
        run(f.up, Cloud.signUp(f.email.value.trim(), f.pass.value));
      });
      f.google.addEventListener('click', function () { run(f.google, Cloud.google()); });
      f.reset.addEventListener('click', function () {
        if (!f.email.value.trim()) return fail(s, 'Впиши почту, и пришлём ссылку для нового пароля.');
        Cloud.reset(f.email.value.trim()).then(function () { fail(s, 'Если аккаунт с почтой ' + f.email.value.trim() + ' есть, письмо придёт в течение пары минут. ' + 'Не видно — загляни в «Спам»: отправитель noreply@studsovet-alt.firebaseapp.com. ' + (IOS_APP ? 'По ссылке из письма задай пароль и входи по почте.' : 'Если регистрировался(ась) через Google — пароля нет, просто нажми «Войти через Google».')); })
          .catch(function (e) { fail(s, Cloud.human(e)); });
      });
      return s;
    }
  });

  App.screen('auth_apply', {
    noTabs: true,
    render: function () {
      var u = Cloud.user();
      var s = el('<div class="bar"><h1>Заявка в приложение</h1></div><div class="scroll"><form class="form" novalidate>' +
        '<p class="hint">Председатель или заместитель проверит заявку. До этого внутри ничего не видно.</p>' +
        '<label class="f">Имя<input class="inp" name="first" autocomplete="given-name" maxlength="40" required value="' + esc(u && u.displayName ? u.displayName.split(' ')[0] : '') + '"></label>' +
        '<label class="f">Фамилия<input class="inp" name="last" autocomplete="family-name" maxlength="40" required value="' + esc(u && u.displayName ? u.displayName.split(' ').slice(1).join(' ') : '') + '"></label>' +
        '<p class="group" style="margin:6px 0 0">Где ты в студсовете</p>' +
        '<p class="hint">Ты в любом случае член студсовета. Если ещё состоишь в отделе, активе или руководстве — укажи.</p>' +
        positionRow() + '<button class="link" type="button" data-addpos style="align-self:flex-start">+ Ещё отдел или актив</button>' +
        '<label class="consent"><input type="checkbox" name="ok"> Согласен(на) на хранение имени, почты и должностей для работы студсовета</label>' +
        '<p class="hint late err" hidden></p><button class="btn" name="send">Отправить заявку</button>' +
        '<button class="link" type="button" name="out" style="align-self:center">Выйти</button></form></div>');
      bindPositions(s);
      var f = s.querySelector('form');
      f.out.addEventListener('click', function () { Cloud.signOut(); });
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var name = (f.first.value.trim() + ' ' + f.last.value.trim()).trim();
        if (!f.first.value.trim() || !f.last.value.trim()) return fail(s, 'Напиши имя и фамилию.');
        if ([].some.call(s.querySelectorAll('select[name=post]:not([disabled])'), function (x) { return !x.value; })) return fail(s, 'Выбери должность.');
        if (!f.ok.checked) return fail(s, 'Без согласия на хранение данных заявку не отправить.');
        busy(f.send, true);
        Cloud.request({ name: name, email: u.email || '', positions: readPositions(s), at: new Date().toISOString() })
          .catch(function (er) { fail(s, Cloud.human(er)); busy(f.send, false); });
      });
      return s;
    }
  });

  function stateScreen(icon, title, text, retry) {
    return {
      noTabs: true,
      render: function () {
        var s = el('<div class="center" style="text-align:center;align-items:center"><div class="plate big"><svg class="i" style="width:36px;height:36px"><use href="#' + icon + '"/></svg></div>' +
          '<h1>' + title + '</h1><p>' + text + '</p>' + (retry ? '<button class="btn" data-retry>Повторить</button>' : '<button class="btn ghost sm">Выйти</button>') + '</div>');
        s.querySelector('button').addEventListener('click', function () { if (retry) location.reload(); else Cloud.signOut(); });
        return s;
      }
    };
  }
  App.screen('auth_wait', stateScreen('hour', 'Заявка отправлена', 'Как только председатель или заместитель её одобрит, здесь откроются задачи и мероприятия. Обычно это занимает до суток.'));
  App.screen('auth_left', stateScreen('user', 'Доступ закрыт', 'Ты больше не в составе студсовета в приложении. Если это ошибка, напиши председателю.'));
  App.screen('auth_loading', { noTabs: true, render: function () { return el(UI.skeleton()); } });
  App.screen('auth_stuck', { noTabs: true, render: function () {
    var s = el('<div class="center" style="text-align:center;align-items:center"><div class="plate big"><svg class="i" style="width:36px;height:36px"><use href="#alert"/></svg></div>' +
      '<h1>Не загружается</h1><p>Вход прошёл, но память приложения на телефоне сбилась. Почисти её: твои задачи, мероприятия и вход никуда не денутся.</p>' +
      '<button class="btn" data-fix>Почистить и открыть заново</button><button class="btn ghost sm" data-out>Выйти</button></div>');
    s.querySelector('[data-fix]').addEventListener('click', function () { this.disabled = true; this.textContent = 'Чистим…'; Cloud.repair(); });
    s.querySelector('[data-out]').addEventListener('click', function () { Cloud.signOut(); });
    return s;
  } });
  App.screen('auth_offline', stateScreen('alert', 'Нет связи', 'Не удалось загрузить приложение. Проверь интернет и попробуй ещё раз.', true));

  // Люди и заявки (руководство)
  App.screen('people', {
    tab: 'more',
    render: function () {
      var me = App.me();
      if (!Units.canApprovePeople(me)) return el(back('more', 'Люди') + '<div class="empty"><b>Нет прав</b>Этот раздел для председателя, заместителя и админа.</div>');
      var reqs = Store.list('requests').sort(function (a, b) { return a.at < b.at ? -1 : 1; });
      var all = Store.list('members').filter(function (m) { return m.status === 'active'; });
      var row = function (m) {
        return '<button class="row" data-go="member" data-arg="' + m.id + '">' + UI.ava(m) + '<span style="flex:1"><b>' + esc(m.name) + '</b><small>' +
          esc(Units.title(m)) + '</small></span>' + (m.canCreate ? '<span class="tag ok">может создавать</span>' : '<svg class="i"><use href="#next"/></svg>') + '</button>';
      };
      var html = '';
      if (reqs.length) html += '<p class="group">Новые заявки · ' + reqs.length + '</p><div class="card">' + reqs.map(function (r) {
        return '<div class="row" style="flex-wrap:wrap">' + UI.ava(r) + '<span style="flex:1"><b>' + esc(r.name) + '</b><small>' +
          esc(Units.title(r)) + (r.email ? ' · ' + esc(r.email) : '') + '</small></span>' +
          '<span style="display:flex;gap:8px;width:100%;padding-left:46px"><button class="btn sm" data-approve="' + r.id + '">Одобрить</button><button class="btn sm ghost" data-reject="' + r.id + '">Отклонить</button></span></div>';
      }).join('') + '</div>';
      var lead = all.filter(function (m) { return m.lead; });
      if (lead.length) html += '<p class="group">Руководство</p><div class="card">' + lead.map(row).join('') + '</div>';
      ['dept', 'asset'].forEach(function (kind) {
        html += '<p class="group">' + (kind === 'dept' ? 'Отделы' : 'Активы направлений') + '</p><div class="card">' + Units.all.filter(function (u) { return u.kind === kind; }).map(function (u) {
          var ppl = all.filter(function (m) { return (m.positions || []).some(function (p) { return p.unitId === u.id; }); });
          var head = ppl.filter(function (m) { return m.positions.some(function (p) { return p.unitId === u.id && p.post === 'head'; }); })[0];
          return '<details><summary class="row"><span class="file" style="background:' + (kind === 'dept' ? '#951A1D' : '#2858C8') + '">' + u.short + '</span><span style="flex:1"><b>' + esc(u.name.replace('Актив ', '')) + '</b><small>' +
            (head ? (kind === 'dept' ? 'Руководитель ' : 'Глава ') + esc(head.name) : (kind === 'dept' ? 'Руководитель' : 'Глава') + ' не назначен') + ' · ' + ppl.length + ' чел.</small></span></summary>' + ppl.map(row).join('') + '</details>';
        }).join('') + '</div>';
      });
      html += '<p class="group">Все члены студсовета · ' + all.length + '</p><div class="card">' + all.map(row).join('') + '</div>';
      var s = el(back('more', 'Люди и заявки') + '<div class="scroll">' + html + '</div>');
      s.addEventListener('click', function (e) {
        var a = e.target.closest('[data-approve]'), r = e.target.closest('[data-reject]');
        if (a) {
          var q = Store.get('requests', a.dataset.approve);
          var put = function () { Store.put('members', Units.derive({ id: q.id, name: q.name, email: q.email, positions: q.positions || [], status: 'active', canCreate: false, isAdmin: false, at: new Date().toISOString() }));
          Store.remove('requests', q.id); App.show(); };
          if ((q.positions || []).some(function (p) { return p.unitId === 'lead'; }))
            UI.confirm(q.name + ' просит должность «' + Units.title(q) + '». Она даёт права руководства. Одобрить?', 'Одобрить').then(function (ok) { if (ok) put(); });
          else if ((q.positions || []).some(function (p) { return p.post !== 'member'; }))
            UI.confirm(q.name + ' просит должность «' + Units.title(q) + '»: сможет ставить задачи и создавать мероприятия своего подразделения. Одобрить?', 'Одобрить').then(function (ok) { if (ok) put(); });
          else put();
        }
        if (r) UI.confirm('Отклонить заявку?', 'Отклонить', true).then(function (ok) { if (ok) { Store.remove('requests', r.dataset.reject); App.show(); } });
      });
      return s;
    }
  });

  App.screen('member', {
    tab: 'more',
    render: function (id) {
      var me = App.me(), m = Store.get('members', id);
      if (!m || !Units.canApprovePeople(me)) return el(back('people', 'Участник') + '<div class="empty"><b>Нет доступа</b></div>');
      var s = el(back('people', esc(m.name)) + '<div class="scroll"><form class="form" novalidate>' +
        '<p class="hint">' + esc(m.email || '') + '</p>' +
        '<label class="f">Имя<input class="inp" name="name" maxlength="80" value="' + esc(m.name) + '"></label>' +
        '<p class="group" style="margin:4px 0 0">Должности (необязательно: член студсовета есть всегда)</p>' +
        (m.positions || []).map(positionRow).join('') +
        '<button class="link" type="button" data-addpos style="align-self:flex-start">+ Добавить в отдел или актив</button>' +
        '<label class="consent"><input type="checkbox" name="can"' + (m.canCreate ? ' checked' : '') + '> Может создавать мероприятия и задачи (руководителям и главам не нужно)</label>' +
        (Units.canSetAdmin(me) ? '<label class="consent"><input type="checkbox" name="adm"' + (m.isAdmin ? ' checked' : '') + '> Администратор приложения</label>' : '') +
        '<p class="hint late err" hidden></p><button class="btn">Сохранить</button>' +
        (m.email && window.Cloud && Cloud.enabled && Units.isTop(me) && (me.isAdmin || !Units.isTop(m)) ? '<button class="btn ghost" type="button" name="pwlink">Скопировать ссылку для смены пароля</button><p class="hint">Если письмо не дошло (бывает с Mail.ru) — отправь ссылку участнику в Telegram. Ссылка одноразовая и действует около часа.</p>' : '') +
        (m.email && window.Cloud && Cloud.enabled ? '<button class="btn ghost" type="button" name="pwreset">Отправить ссылку для смены пароля</button><p class="hint">Придёт на ' + esc(m.email) + '. Пригодится, если участник забыл пароль, а письмо со страницы входа не дошло.</p>' : '') +
        (m.id !== me.id ? '<button class="btn ghost" type="button" name="left" style="color:var(--late)">Вышел(ла) из состава</button><p class="hint">Доступ закроется, его задачи останутся — передай их другим.</p>' : '') +
        '</form></div>');
      bindPositions(s);
      var f = s.querySelector('form'), orig = { name: m.name, can: f.can.checked, adm: f.adm && f.adm.checked, pos: JSON.stringify(readPositions(s)) };
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        // Карточку мог за это время изменить другой: берём свежую и меняем только тронутое.
        m = Store.get('members', id) || m;
        var next = Object.assign({}, m);
        if (f.name.value.trim() && f.name.value.trim() !== orig.name) next.name = f.name.value.trim();
        if (f.can.checked !== orig.can) next.canCreate = f.can.checked;
        // Одно подразделение — одна должность: повтор строки не должен давать две.
        var seenU = {};
        if (JSON.stringify(readPositions(s)) !== orig.pos) next.positions = readPositions(s).filter(function (p) { if (seenU[p.unitId]) return false; return seenU[p.unitId] = true; });
        if (f.adm && f.adm.checked !== orig.adm) next.isAdmin = f.adm.checked;
        Units.derive(next);
        var others = Store.list('members').filter(function (x) { return x.id !== m.id && x.status === 'active'; });
        if (m.isAdmin && !next.isAdmin && !others.some(function (x) { return x.isAdmin; })) return fail(s, 'Это единственный администратор. Сначала назначь другого.');
        if (Units.isTop(m) && !Units.isTop(next) && !others.some(Units.isTop)) return fail(s, 'Это единственный человек с правами руководства. Сначала назначь другого.');
        var put = function () { Store.put('members', next); App.go('people'); };
        if (m.id === me.id && Units.isTop(m) && !Units.isTop(next)) UI.confirm('Ты снимаешь с себя права руководства и не сможешь вернуть их сам(а). Продолжить?', 'Снять', true).then(function (ok) { if (ok) put(); });
        else put();
      });
      if (f.pwlink) f.pwlink.addEventListener('click', function () {
        var b = this; b.disabled = true; b.textContent = 'Получаем ссылку…';
        firebase.auth().currentUser.getIdToken().then(function (tok) {
          return fetch(FILES_URL, { method: 'POST', body: JSON.stringify({ action: 'resetlink', uid: m.id, idToken: tok }) });
        }).then(function (r) { return r.json(); }).then(function (r) {
          if (r.error) throw new Error(r.error);
          var text = 'Ссылка для нового пароля в приложении «Студенческий совет»: ' + r.link;
          // На телефоне — меню «Поделиться» (Telegram и т. п.), иначе — в буфер обмена.
          if (navigator.share) return navigator.share({ text: text }).catch(function () {});
          return navigator.clipboard.writeText(text).then(function () { UI.toast('Ссылка скопирована — вставь её участнику в Telegram'); });
        }).catch(function (e) { UI.toast(e.message || 'Не получилось'); })
          .then(function () { b.disabled = false; b.textContent = 'Скопировать ссылку для смены пароля'; });
      });
      if (f.pwreset) f.pwreset.addEventListener('click', function () {
        var b = this; b.disabled = true;
        Cloud.reset(m.email).then(function () { UI.toast('Ссылка отправлена на ' + m.email + '. Пусть проверит и «Спам».'); })
          .catch(function (e) { UI.toast(Cloud.human(e)); }).then(function () { b.disabled = false; });
      });
      if (f.left) f.left.addEventListener('click', function () {
        var open = Store.list('tasks').filter(function (t) { return Tasks.has(t, m.id) && t.status !== 'done'; });
        var others = Store.list('members').filter(function (x) { return x.status === 'active' && x.id !== m.id; }).sort(function (a, b) { return a.name.localeCompare(b.name, 'ru'); });
        var d = document.createElement('dialog'); d.className = 'dlg';
        d.innerHTML = '<form method="dialog"><p class="dt">' + esc(m.name) + ' больше не в составе?</p><p class="hint">Доступ к приложению закроется.</p>' +
          (open.length ? '<label class="f" style="margin-top:12px">Незакрытые задачи (' + open.length + ') передать<select class="inp" name="to"><option value="">Никому — передам потом</option>' +
            others.map(function (x) { return '<option value="' + x.id + '">' + esc(x.name) + '</option>'; }).join('') + '</select></label>' : '') +
          '<div class="da"><button class="btn ghost sm" value="">Отмена</button><button class="btn sm red" value="ok">Закрыть доступ</button></div></form>';
        document.body.appendChild(d);
        var close = function () { if (d.open) d.close(); d.remove(); };
        d.addEventListener('cancel', function (e) { e.preventDefault(); close(); });
        d.querySelector('form').addEventListener('submit', function (e) {
          e.preventDefault();
          var ok = e.submitter && e.submitter.value === 'ok', to = d.querySelector('[name=to]') && d.querySelector('[name=to]').value;
          close(); if (!ok) return;
          // В совместной задаче ушедшего заменяем на нового, остальные исполнители остаются.
          if (to) open.forEach(function (t) { t = Store.get('tasks', t.id) || t; var ids = Tasks.who(t).map(function (u) { return u === m.id ? to : u; }).filter(function (u, i, a) { return a.indexOf(u) === i; }); t.assignees = ids; t.assigneeUid = ids[0]; Store.put('tasks', t); if (window.Push) Push.notify('task', t.id); });
          m = Store.get('members', id) || m; m.status = 'left'; m.leftAt = new Date().toISOString(); Store.put('members', m);
          UI.toast(to ? 'Доступ закрыт, задачи переданы: ' + open.length : 'Доступ закрыт');
          App.go('people');
        });
        d.showModal();
      });
      return s;
    }
  });
})();
