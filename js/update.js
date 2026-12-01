/* Новая версия приложения: плашка «Обновить» и окно «Что нового». */
(function () {
  'use strict';

  // При выкатке меняем версию и список: окно покажется каждому один раз.
  // VERSION видна в «Ещё»; NEWS_FOR меняем, только когда есть что показать: ради мелких исправлений окно не открываем.
  var VERSION = '1.2.2', NEWS_FOR = '1.2';
  var NEWS = [
    ['home', 'Новая «Сводка»: главное на сегодня, лента дня и неделя.'],
    ['users', 'Задачу можно поставить сразу нескольким людям — у каждого будет своя.'],
    ['cal', 'В мероприятии виден путь подготовки и кто отстаёт.'],
    ['screen', 'Режим собрания: слайды и запись решений, которые сразу становятся задачами.'],
    ['star', 'Итоги месяца картинкой и «Мой вклад» в профиле.'],
    ['settings', 'Мероприятие можно изменить: название, дату, место и ответственного.'],
    ['down', 'Приложение открывается без интернета.'],
    ['ok', 'Исправлены ошибки: даты выполнения, двойные задачи, потеря набранного текста.']
  ];
  var KEY = 'ss:seen-version', had = 'serviceWorker' in navigator && !!navigator.serviceWorker.controller, checking = false;

  function seen(v) { try { if (v) localStorage.setItem(KEY, v); return localStorage.getItem(KEY); } catch (e) { return NEWS_FOR; } }

  function whatsNew() {
    if (document.querySelector('dialog[open]')) return;
    seen(NEWS_FOR);
    var d = document.createElement('dialog');
    d.className = 'dlg whats'; d.setAttribute('aria-labelledby', 'wnt');
    d.innerHTML = '<h2 class="dt" id="wnt">Что нового</h2><ul tabindex="0" aria-label="Список изменений">' + NEWS.map(function (n) {
      return '<li><svg class="i"><use href="#' + n[0] + '"/></svg><span>' + UI.esc(n[1]) + '</span></li>';
    }).join('') + '</ul><div class="da"><button class="btn">Понятно</button></div>';
    document.body.appendChild(d);
    function close() { if (d.open) d.close(); d.remove(); }
    d.addEventListener('cancel', function (e) { e.preventDefault(); close(); });
    d.addEventListener('click', function (e) { if (e.target === d || e.target.closest('.btn')) close(); });
    d.showModal(); d.querySelector('.btn').focus();
  }

  // Сами страницу не перезагружаем: человек может что-то набирать. Решает он.
  function offer() {
    if (document.querySelector('.updbar')) return;
    var b = document.createElement('div');
    b.className = 'updbar'; b.setAttribute('role', 'status');
    b.innerHTML = '<span>Вышла новая версия</span><button class="btn">Обновить</button><button class="ib" aria-label="Позже"><svg class="i"><use href="#close"/></svg></button>';
    b.querySelector('.btn').addEventListener('click', function () { location.reload(); });
    b.querySelector('.ib').addEventListener('click', function () { b.remove(); });
    document.body.appendChild(b);
  }

  function check() {
    if (!('serviceWorker' in navigator)) return location.reload();
    if (!navigator.onLine) return UI.toast('Нет интернета. Попробуй позже.');
    if (document.querySelector('.updbar')) return location.reload();
    if (checking) return;
    checking = true; UI.toast('Проверяем…');
    navigator.serviceWorker.getRegistration().then(function (r) {
      if (!r) throw new Error();
      return r.update().then(function () { if (!r.installing && !r.waiting) UI.toast('У тебя последняя версия.'); });
    }).catch(function () { UI.toast('Не получилось проверить. Попробуй позже.'); }).then(function () { checking = false; });
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      // Первая установка — не обновление.
      if (had) offer();
      had = true;
    });
    // Приложение на телефоне может висеть открытым днями — проверяем при возвращении, не чаще раза в 30 минут.
    var last = Date.now();
    document.addEventListener('visibilitychange', function () {
      if (document.hidden || Date.now() - last < 18e5) return;
      last = Date.now();
      navigator.serviceWorker.getRegistration().then(function (r) { if (r) r.update().catch(function () {}); });
    });
  }

  // Окно показываем один раз и только на сводке вошедшему; новичку — нет: для него новое всё.
  function maybe() {
    var m = App.me();
    if (!m || m.status !== 'active' || !document.querySelector('.dayhero') || seen() === NEWS_FOR) return;
    if (m.at && Date.now() - new Date(m.at) < 864e5) return seen(NEWS_FOR);
    whatsNew();
  }
  new MutationObserver(function () { setTimeout(maybe, 900); }).observe(document.getElementById('view'), { childList: true });

  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-news]')) whatsNew();
    else if (e.target.closest('[data-upd]')) check();
  });

  window.Update = { version: VERSION, check: check, whatsNew: whatsNew };
})();
