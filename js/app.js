/* Оболочка: экраны, нижнее меню, тема, установка на телефон.
   Модули регистрируют экраны через App.screen(имя, {tab, render}). */
(function () {
  'use strict';

  var screens = {};
  var view = document.getElementById('view');
  var tabs = document.getElementById('tabs');
  var THEME_KEY = 'ss:theme';
  var lastKey = '', lastDepth = 0;

  function screen(name, def) { screens[name] = def; }

  // Адрес вида #tasks или #task/123 — экран и его параметр.
  function current() {
    var h = location.hash.replace('#', '').split('/');
    return { name: screens[h[0]] ? h[0] : 'home', arg: h[1] || null };
  }

  function me() { return Store.get('members', Store.setting('me')); }

  function show() {
    var r = current(), def = screens[r.name], m = me();
    // Облако: пока человек не вошёл и не одобрен, показываем экран входа/заявки/ожидания.
    if (window.Cloud && Cloud.enabled && Cloud.state() !== 'in') { def = screens['auth_' + Cloud.state()] || screens.auth_loading; m = null; }
    else if (!m) { def = screens.auth_loading || def; }
    // Кнопки «+» и пункты руководства показываются через CSS по этим атрибутам.
    document.body.dataset.can = m && Units.canManageAny(m) ? 'manage' : 'view';
    if (m && m.isAdmin) document.body.dataset.admin = ''; else delete document.body.dataset.admin;
    // Анимация появления — только при переходе на другой экран, не при обновлении данных.
    var key = def === screens[r.name] ? r.name + '/' + r.arg : 'gate:' + (window.Cloud && Cloud.enabled ? Cloud.state() : 'loading');
    var same = key === lastKey, old = view.querySelector('.scroll'), top = same && old ? old.scrollTop : 0;
    lastKey = key;
    view.innerHTML = '';
    var node = def.render(r.arg);
    view.appendChild(node);
    // Глубина: разделы нижнего меню — 0, карточки и формы внутри них — 1. Вглубь — слайд справа, назад — слева.
    var depth = def.tab ? 1 : 0, sc = node.querySelector('.scroll');
    if (!same) {
      node.classList.add('enter');
      if (depth !== lastDepth && !def.noTabs) node.classList.add(depth > lastDepth ? 'fwd' : 'back');
      else node.querySelectorAll('.scroll > *, .home > *').forEach(function (c, i) { if (i < 8) c.style.setProperty('--i', i); });
    } else if (sc) sc.scrollTop = top;
    lastDepth = depth;
    restoreDraft();
    if (window.Fx) Fx.run(node, !same);
    if (sc) {
      var mark = function () { node.classList.toggle('scrolled', sc.scrollTop > 4); };
      sc.addEventListener('scroll', mark, { passive: true }); mark();
    }
    tabs.hidden = !!def.noTabs;
    tabs.querySelectorAll('button').forEach(function (b) {
      if (b.dataset.go === (def.tab || r.name)) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    badges(m);
    if (window.Fx && !tabs.hidden) Fx.slide(tabs, 'tabs');
    // Заставка уходит, как только показан настоящий экран (не «Загружаем…»).
    var sp = document.getElementById('splash');
    if (sp && def !== screens.auth_loading) { sp.classList.add('hide'); setTimeout(function () { sp.remove(); }, 450); }
  }

  // Счётчики на вкладках: просроченные задачи и непрочитанные важные объявления.
  function badges(m) {
    if (!m || !window.News) return;
    var now = new Date();
    var late = Tasks.pick('mine', m).filter(function (t) { return UI.isOverdue(t, now); }).length;
    var unread = News.unread(m).length;
    set('tasks', late); set('news', unread);
    // Число на иконке приложения: просроченные задачи + непрочитанные важные объявления.
    try {
      if (late + unread && navigator.setAppBadge) navigator.setAppBadge(late + unread).catch(function () {});
      else if (navigator.clearAppBadge) navigator.clearAppBadge().catch(function () {});
    } catch (e) { /* браузер не умеет — ничего страшного */ }
    function set(tab, n) {
      var b = tabs.querySelector('[data-go=' + tab + '] svg');
      var wrap = b.parentNode.classList.contains('badge') ? b.parentNode : null;
      if (n && !wrap) { wrap = document.createElement('span'); wrap.className = 'badge'; b.replaceWith(wrap); wrap.appendChild(b); }
      if (wrap) { if (n) wrap.dataset.n = n; else wrap.replaceWith(b); }
      tabs.querySelector('[data-go=' + tab + ']').setAttribute('aria-label', tab === 'tasks' ? 'Задачи' + (n ? ', просрочено ' + n : '') : 'Новости' + (n ? ', непрочитанных ' + n : ''));
    }
  }

  // Перерисовать экран, не потеряв введённое, место курсора и прокрутку.
  function refresh() {
    var SEL = 'form.composer, form.decf', old = view.querySelector(SEL), vals = {}, act = document.activeElement, foc = null;
    if (old) {
      old.querySelectorAll('[name]').forEach(function (i) { vals[i.name] = i.value; });
      if (old.contains(act) && act.name) foc = { n: act.name, a: act.selectionStart, b: act.selectionEnd };
    }
    show();
    var f = view.querySelector(SEL);
    if (!f) return;
    Object.keys(vals).forEach(function (n) { if (f.elements[n]) f.elements[n].value = vals[n]; });
    if (foc && f.elements[foc.n]) { f.elements[foc.n].focus({ preventScroll: true }); if (foc.a != null) f.elements[foc.n].setSelectionRange(foc.a, foc.b); }
  }

  // Черновики: ушёл с экрана и вернулся — набранное на месте. Живут, пока открыто приложение.
  var DRAFT = ['newtask', 'propose', 'newnews', 'newlead'], drafts = {};
  function draftKey() { return DRAFT.indexOf(current().name) >= 0 ? Store.setting('me') + '/' + location.hash : null; }
  function restoreDraft() {
    var d = drafts[draftKey()], f = view.querySelector('form.form');
    if (d && f) Object.keys(d).forEach(function (n) { var i = f.elements[n]; if (i) { if (i.type === 'checkbox') i.checked = d[n]; else i.value = d[n]; } });
  }
  function keepDraft(e) {
    var k = draftKey(), i = e.target;
    if (!k || !i.name || !i.closest('#view form.form')) return;
    (drafts[k] = drafts[k] || {})[i.name] = i.type === 'checkbox' ? i.checked : i.value;
  }
  view.addEventListener('input', keepDraft); view.addEventListener('change', keepDraft);
  // Двойное нажатие «Создать» не должно создавать двойников.
  document.addEventListener('submit', function (e) {
    var f = e.target, now = Date.now();
    if (!f.closest('#view')) return;
    if (f._sent && now - f._sent < 900) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    f._sent = now; f._key = draftKey();
    var er = f.querySelector('#err, .err'); if (er) er.hidden = true; // прошлая ошибка не должна мешать новой попытке
  }, true);
  document.addEventListener('submit', function (e) {
    var f = e.target, err = f.querySelector('#err, .err');
    if ((err && !err.hidden) || (f.matches('.decf, .composer') && f.isConnected)) { f._sent = 0; return; } // не прошла проверка — можно сразу отправить снова
    if (f._key && drafts[f._key]) { delete drafts[f._key]; if (!f.isConnected) show(); }
  });

  function go(name, arg) { location.hash = arg ? name + '/' + arg : name; }

  function setTheme(t) {
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem(THEME_KEY, t); } catch (e) { /* приватный режим */ }
  }
  function initTheme() {
    var saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch (e) { /* ok */ }
    setTheme(saved || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  }

  // Кнопки с data-go работают по всему приложению.
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-go]');
    if (t) { e.preventDefault(); go(t.dataset.go, t.dataset.arg); }
  });
  window.addEventListener('hashchange', show);

  // Временные экраны-заглушки, пока модули не готовы.
  function stub(title, text, tab) {
    return {
      tab: tab,
      render: function () {
        var el = document.createElement('section');
        el.className = 'screen on';
        el.innerHTML = '<div class="bar"><h1>' + title + '</h1></div>' +
          '<div class="empty"><svg class="i"><use href="#tasks"/></svg><b>Скоро здесь</b>' + text + '</div>';
        return el;
      }
    };
  }
  screen('more', {
    render: function () {
      var m = me(), demo = !(window.Cloud && Cloud.enabled);
      var el = document.createElement('section');
      el.className = 'screen on';
      el.innerHTML = '<div class="bar"><h1>Ещё</h1></div><div class="scroll">' +
        '<button class="card me-card" data-go="profile">' + UI.ava(m, 'width:48px;height:48px;font-size:16px') + '' +
        '<span style="flex:1;text-align:left"><b>' + UI.esc(m.name) + '</b><small>' + UI.esc(Units.title(m)) + '</small></span><svg class="i"><use href="#next"/></svg></button><div class="card">' +
        (Units.canApprovePeople(m) ? '<button class="row" data-go="people"><svg class="i"><use href="#users"/></svg><span style="flex:1"><b>Люди и заявки</b></span>' +
          (Store.list('requests').length ? '<span class="tag info">' + Store.list('requests').length + ' нов.</span>' : '<svg class="i"><use href="#next"/></svg>') + '</button>' : '') +
        '<button class="row" data-go="team"><svg class="i"><use href="#users"/></svg><span style="flex:1"><b>Состав</b><small>Руководство, отделы и активы</small></span><svg class="i"><use href="#next"/></svg></button>' +
        (window.Santa && (Store.get('santa', 'cfg') || (window.Winter && Winter.season())) ? '<button class="row" data-go="santa"><svg class="i"><use href="#gift"/></svg><span style="flex:1"><b>Тайный Санта</b><small>Подарки друг другу к Новому году</small></span><svg class="i"><use href="#next"/></svg></button>' : '') +
        (window.Push ? '<div class="row"><svg class="i"><use href="#mega"/></svg><span style="flex:1"><b>Уведомления</b><small id="pushst">' + UI.esc(Push.status()) + '</small></span>' +
          '<button class="toggle" role="switch" id="pushsw" aria-label="Уведомления" aria-checked="' + Push.enabled() + '"></button></div>' +
          (Push.enabled() ? '<button class="row link" id="pushkinds"><svg class="i"><use href="#settings"/></svg>Какие уведомления присылать</button>' : '') +
          (Push.enabled() ? '<button class="row link" id="pushtest"><svg class="i"><use href="#send"/></svg>Прислать пробное уведомление</button>' : '') : '') +
        (Units.seesBrief(m) ? '<button class="row" data-go="leads"><svg class="i"><use href="#flag"/></svg><span style="flex:1"><b>Руководителям</b><small>Задачи и информация от руководства</small></span>' +
          (window.Leads && Leads.unread(m).length ? '<span class="tag info">' + Leads.unread(m).length + ' нов.</span>' : '<svg class="i"><use href="#next"/></svg>') + '</button>' : '') +
        (window.Bin && Bin.visible(m) ? '<button class="row" data-go="trash"><svg class="i"><use href="#trash"/></svg><span style="flex:1"><b>Корзина</b><small>Удалённое хранится 2 недели</small></span><svg class="i"><use href="#next"/></svg></button>' : '') +
        (m.isAdmin ? '<button class="row" data-go="bugs"><svg class="i"><use href="#bug"/></svg><span style="flex:1"><b>Отчёты об ошибках</b></span>' +
          (Store.list('bugs').filter(function (b) { return b.status !== 'done'; }).length ? '<span class="tag late">' + Store.list('bugs').filter(function (b) { return b.status !== 'done'; }).length + '</span>' : '<svg class="i"><use href="#next"/></svg>') + '</button>' : '') +
        '<button class="row" data-go="projector"><svg class="i"><use href="#screen"/></svg><span style="flex:1"><b>Режим проектора</b><small>Сводка крупно на весь экран для собраний</small></span><svg class="i"><use href="#next"/></svg></button>' +
        (window.Winter && Winter.season() ? '<div class="row"><svg class="i"><use href="#snow"/></svg><span style="flex:1"><b>Снег</b><small>До 10 января</small></span>' +
          '<button class="toggle" role="switch" id="snowsw" aria-label="Снег" aria-checked="' + Winter.snowOn() + '"></button></div>' : '') +
        '<div class="row"><svg class="i"><use href="#moon"/></svg><span style="flex:1"><b>Тёмная тема</b></span>' +
        '<button class="toggle" role="switch" aria-label="Тёмная тема" aria-checked="' + (document.documentElement.dataset.theme === 'dark') + '"></button></div>' +
        '<button class="row" data-news><svg class="i"><use href="#bulb"/></svg><span style="flex:1"><b>Что нового</b><small>Версия ' + (window.Update ? Update.version : '') + '</small></span><svg class="i"><use href="#next"/></svg></button>' +
        '<button class="row" data-upd><svg class="i"><use href="#down"/></svg><span style="flex:1"><b>Обновить приложение</b><small>Проверить, нет ли новой версии</small></span></button>' +
        (demo ? '' : '<button class="row" id="logout"><svg class="i" style="color:var(--late)"><use href="#out"/></svg><span><b style="color:var(--late)">Выйти</b></span></button>') +
        '</div>' +
        // shortcut: «Смотреть как» есть только в демо-режиме, пока нет облака.
        (demo ? '<div class="card"><label class="f">Демо-режим: смотреть как<select class="inp" id="as">' +
          Store.list('members').map(function (x) {
            return '<option value="' + x.id + '"' + (x.id === Store.setting('me') ? ' selected' : '') + '>' + UI.esc(x.name) + ' — ' + UI.esc(Units.title(x)) + '</option>';
          }).join('') + '</select></label></div>' : '') + '</div>';
      var ps = el.querySelector('#pushsw');
      if (ps) ps.addEventListener('click', function () {
        var on = this.getAttribute('aria-checked') !== 'true', st = el.querySelector('#pushst'), btn = this;
        btn.disabled = true; st.textContent = on ? 'Включаем…' : 'Выключаем…';
        (on ? Push.enable() : Push.disable()).then(function () { st.textContent = Push.status(); btn.setAttribute('aria-checked', Push.enabled()); })
          .catch(function (e) { st.textContent = e.message; st.classList.add('late'); }).then(function () { btn.disabled = false; });
      });
      var pk = el.querySelector('#pushkinds');
      if (pk) pk.addEventListener('click', function () { Push.prefs(); });
      var pt = el.querySelector('#pushtest');
      if (pt) pt.addEventListener('click', function () {
        pt.disabled = true; UI.toast('Отправляем… Уведомление придёт через несколько секунд.');
        Push.test().then(function (r) { UI.toast(r.sent ? 'Отправлено на ' + r.sent + ' устр. Сверни приложение, чтобы увидеть.' : 'Не отправилось: ' + (r.error || 'устройство не найдено')); })
          .catch(function (e) { UI.toast('Ошибка: ' + e.message); }).then(function () { pt.disabled = false; });
      });
      el.querySelector('[aria-label="Тёмная тема"]').addEventListener('click', function () {
        var dark = this.getAttribute('aria-checked') !== 'true';
        this.setAttribute('aria-checked', dark);
        setTheme(dark ? 'dark' : 'light');
      });
      var sn = el.querySelector('#snowsw');
      if (sn) sn.addEventListener('click', function () { var on = this.getAttribute('aria-checked') !== 'true'; this.setAttribute('aria-checked', on); Winter.set(on); });
      var as = el.querySelector('#as');
      if (as) as.addEventListener('change', function () { Store.setting('me', this.value); show(); });
      var out = el.querySelector('#logout');
      if (out) out.addEventListener('click', function () { UI.confirm('Выйти из приложения?', 'Выйти').then(function (ok) { if (ok) Cloud.signOut(); }); });
      return el;
    }
  });

  // Пришли свежие данные из облака — перерисовать, но не мешать, пока человек печатает.
  var redraw = null, later = false;
  view.addEventListener('focusout', function () { if (later) { later = false; setTimeout(function () { var a = document.activeElement; if (!(a && view.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName)) && !view.querySelector('form')) show(); else later = true; }, 200); } });
  Store.onChange(function () {
    clearTimeout(redraw);
    redraw = setTimeout(function () {
      // Чат задачи и слайды собрания обновляем, сохраняя набранное; остальные формы не трогаем.
      if (document.querySelector('dialog[open]')) return;
      if (view.querySelector('form.composer, form.decf')) return refresh();
      if (view.querySelector('form')) return;
      // Пока человек печатает в поле, не перерисовываем: обновим, когда он выйдет из поля.
      var a = document.activeElement;
      if (a && view.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName)) { later = true; return; }
      show();
    }, 150);
  });

  // Приложение может быть открыто ночью: в новый день «сегодня» и сроки должны пересчитаться.
  var day = new Date().toDateString();
  function newDay() {
    var d = new Date().toDateString();
    if (d === day || document.hidden || document.querySelector('dialog[open]') || view.querySelector('form.form')) return;
    day = d; refresh();
  }
  document.addEventListener('visibilitychange', newDay);
  setInterval(newDay, 60000);

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  }

  // Потянуть вниз в начале списка — обновить. В облаке перезагружаем страницу: так же подтянется новая версия приложения.
  (function pullToRefresh() {
    var ptr = document.createElement('div'), y0 = null, dy = 0, LIMIT = 72;
    ptr.className = 'ptr'; ptr.setAttribute('aria-hidden', 'true');
    ptr.innerHTML = '<svg class="i"><use href="#star"/></svg>';
    document.addEventListener('DOMContentLoaded', function () { document.querySelector('.app').appendChild(ptr); });
    view.addEventListener('touchstart', function (e) {
      var sc = e.target.closest('.scroll');
      y0 = sc && sc.scrollTop <= 0 && !view.querySelector('form') ? e.touches[0].clientY : null; dy = 0;
    }, { passive: true });
    view.addEventListener('touchmove', function (e) {
      if (y0 === null) return;
      dy = Math.max(0, e.touches[0].clientY - y0);
      var k = Math.min(dy, 120) / LIMIT;
      ptr.style.transform = 'translate(-50%,' + (Math.min(dy, 120) * .6 - 48) + 'px) rotate(' + dy * 2 + 'deg)';
      ptr.style.opacity = Math.min(1, k);
      ptr.classList.toggle('ready', dy > LIMIT);
    }, { passive: true });
    view.addEventListener('touchend', function () {
      if (y0 === null) return;
      y0 = null;
      if (dy > LIMIT) {
        ptr.classList.add('spin');
        setTimeout(function () { if (window.Cloud && Cloud.enabled) location.reload(); else { show(); reset(); } }, 450);
      } else reset();
    });
    function reset() { ptr.classList.remove('spin', 'ready'); ptr.style.transform = ''; ptr.style.opacity = 0; }
  })();

  // Ссылка из чата открылась во встроенном браузере Telegram/ВК/Instagram: там не работают вход через Google,
  // установка на экран и уведомления. Подсказываем открыть в обычном браузере.
  (function inApp() {
    var ua = navigator.userAgent;
    if (!/Telegram|VKClient|VKAndroidApp|Instagram|FBAN|FBAV|; wv\)/i.test(ua)) return;
    document.addEventListener('DOMContentLoaded', function () {
      var b = document.createElement('div'), android = /Android/i.test(ua);
      b.className = 'inapp'; b.setAttribute('role', 'note');
      b.innerHTML = '<span>Ты открыл(а) приложение внутри мессенджера. Здесь не работают вход через Google, установка и уведомления. ' +
        (android ? 'Открой в Chrome.' : 'Нажми ⋯ или ↗ и выбери «Открыть в Safari».') + '</span>' +
        (android ? '<a class="btn sm" href="intent://' + location.host + location.pathname + '#Intent;scheme=https;package=com.android.chrome;end">Открыть</a>' : '') +
        '<button class="ib" aria-label="Скрыть"><svg class="i"><use href="#close"/></svg></button>';
      b.querySelector('.ib').addEventListener('click', function () { b.remove(); });
      document.body.appendChild(b);
    });
  })();

  window.App = { screen: screen, go: go, show: show, refresh: refresh, setTheme: setTheme, me: me };
  initTheme();
  document.addEventListener('DOMContentLoaded', show);
})();
