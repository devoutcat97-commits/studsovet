/* Push-уведомления: подписка устройства и сигнал серверу о новых событиях.
   Телефон сохраняет свой «адрес» (токен) в pushTokens/{uid}; рассылает сервер (server/Code.gs). */
(function () {
  'use strict';

  var SDK = 'https://www.gstatic.com/firebasejs/10.14.1/';
  var KEY = 'ss:push-token';

  function token() { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } }
  function supported() { return 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window; }
  function ready() { return !!(window.Cloud && Cloud.enabled && window.VAPID_KEY && Store.isCloud()); }
  function enabled() { return supported() && !!token() && Notification.permission === 'granted'; }

  function loadMessaging() {
    if (window.firebase && firebase.messaging) return Promise.resolve();
    return new Promise(function (ok, fail) {
      var s = document.createElement('script');
      s.src = SDK + 'firebase-messaging-compat.js';
      s.onload = ok; s.onerror = function () { fail(new Error('Не загрузилась библиотека уведомлений.')); };
      document.head.appendChild(s);
    });
  }
  function device() {
    var ua = navigator.userAgent;
    return /android/i.test(ua) ? 'Android' : /iphone|ipad/i.test(ua) ? 'iPhone' : /windows/i.test(ua) ? 'Компьютер' : /mac/i.test(ua) ? 'Mac' : 'Устройство';
  }
  // Токены лежат в одном документе на человека: { tokens: { <токен>: {device, at} } }.
  function saveTokens(fn) {
    var me = App.me(), rec = Store.get('pushTokens', me.id) || { id: me.id, tokens: {} };
    rec.tokens = rec.tokens || {};
    fn(rec.tokens);
    Store.put('pushTokens', rec);
  }

  function enable() {
    if (!supported()) return Promise.reject(new Error('Этот браузер не умеет уведомления. На iPhone сначала добавь приложение на экран «Домой» и открой его оттуда.'));
    if (!ready()) return Promise.reject(new Error('Уведомления ещё не настроены.'));
    return Notification.requestPermission().then(function (p) {
      if (p !== 'granted') throw new Error('Уведомления запрещены. Разреши их в настройках браузера для этого сайта.');
      return Promise.all([loadMessaging(), navigator.serviceWorker.ready]);
    }).then(function (r) {
      return firebase.messaging().getToken({ vapidKey: VAPID_KEY, serviceWorkerRegistration: r[1] });
    }).then(function (t) {
      if (!t) throw new Error('Не получилось подписаться на уведомления.');
      try { localStorage.setItem(KEY, t); } catch (e) { /* ok */ }
      saveTokens(function (all) { all[t] = { device: device(), at: new Date().toISOString() }; });
    });
  }
  // Адрес устройства иногда меняется (обновление браузера, переустановка). Без проверки пуши молча перестают приходить:
  // при каждом входе тихо спрашиваем текущий адрес и дописываем его, если он новый или пропал из базы.
  function refresh() {
    if (!enabled() || !ready()) return;
    Promise.all([loadMessaging(), navigator.serviceWorker.ready]).then(function (r) {
      return firebase.messaging().getToken({ vapidKey: VAPID_KEY, serviceWorkerRegistration: r[1] });
    }).then(function (t) {
      var me = App.me(), rec = me && Store.get('pushTokens', me.id);
      if (!t || !rec || (t === token() && rec.tokens && rec.tokens[t])) return;
      try { localStorage.setItem(KEY, t); } catch (e) { /* ok */ }
      var fx = {}; fx['tokens.' + t] = { device: device(), at: new Date().toISOString() };
      Store.patch('pushTokens', me.id, fx);
    }).catch(function () { /* нет сети — проверим в следующий раз */ });
  }
  function disable() {
    var t = token();
    try { localStorage.removeItem(KEY); } catch (e) { /* ok */ }
    if (!t) return Promise.resolve();
    saveTokens(function (all) { delete all[t]; });
    return loadMessaging().then(function () { return firebase.messaging().deleteToken(); }).catch(function () { /* ok */ });
  }

  // Сообщить серверу о новом событии. Ошибка не мешает работе — просто никто не получит пуш.
  function notify(type, id) {
    if (!window.FILES_URL || !window.firebase || !firebase.auth || !firebase.auth().currentUser) return;
    firebase.auth().currentUser.getIdToken().then(function (tok) {
      var sent = false, send = function () {
        if (sent) return; sent = true; document.removeEventListener('visibilitychange', send);
        // keepalive: запрос уходит, даже если приложение уже свернули.
        fetch(FILES_URL, { method: 'POST', keepalive: true, body: JSON.stringify({ action: 'notify', type: type, id: id, idToken: tok }) }).catch(function () {});
      };
      // Небольшая пауза, чтобы запись дошла до базы раньше, чем сервер её прочитает; но если приложение сворачивают — шлём сразу.
      setTimeout(send, 2500);
      document.addEventListener('visibilitychange', send);
    });
  }

  // Какие виды пушей человек выключил: хранится в его же pushTokens (off: { comment: true, … }), сервер их пропускает.
  var KINDS = [['task', 'Новая задача мне'], ['soon', 'За час до срока'], ['evsoon', 'За час до мероприятия'], ['digest', 'Сводка в 8:00 и 19:00'], ['comment', 'Комментарии к задачам'],
    ['done', 'Поставленную мной задачу выполнили'], ['announcement', 'Важные объявления'], ['decision', 'Решение по моему предложению'],
    ['proposal', 'Новые предложения мероприятий'], ['papers', 'Планы и отчёты: сроки и проверка'], ['leads', 'Записи «Руководителям»'], ['request', 'Новые заявки в студсовет']];
  function prefs() {
    var me = App.me(), rec = Store.get('pushTokens', me.id) || {}, off = rec.off || {};
    var d = document.createElement('dialog'); d.className = 'dlg sheet';
    d.innerHTML = '<form method="dialog"><p class="dt">Какие уведомления присылать</p>' + KINDS.map(function (k) {
      return '<label class="row"><input type="checkbox" value="' + k[0] + '"' + (off[k[0]] ? '' : ' checked') + '><span style="flex:1">' + k[1] + '</span></label>';
    }).join('') + '<div class="da"><button class="btn ghost sm" value="">Отмена</button><button class="btn sm" value="ok">Сохранить</button></div></form>';
    document.body.appendChild(d);
    var close = function () { if (d.open) d.close(); d.remove(); };
    d.querySelector('form').addEventListener('submit', function (e) {
      e.preventDefault();
      if (e.submitter && e.submitter.value === 'ok') {
        var next = {}; d.querySelectorAll('input').forEach(function (i) { if (!i.checked) next[i.value] = true; });
        var r = Store.get('pushTokens', me.id) || { id: me.id, tokens: {} }; r.off = next; Store.put('pushTokens', r);
        UI.toast('Сохранено');
      }
      close();
    });
    d.addEventListener('cancel', function (e) { e.preventDefault(); close(); });
    d.showModal();
  }

  // Пробное уведомление себе — проверить, что всё работает.
  function test() {
    return firebase.auth().currentUser.getIdToken().then(function (tok) {
      return fetch(FILES_URL, { method: 'POST', body: JSON.stringify({ action: 'notify', type: 'test', idToken: tok }) });
    }).then(function (r) { return r.json(); });
  }

  // На iPhone причин три, и у каждой своё лечение: называем точную, иначе человек не знает, что делать.
  function why() {
    var ua = navigator.userAgent, v = ua.match(/OS (\d+)_(\d+)/);
    var ios = /iP(hone|ad|od)/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var app = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
    if (!ios) return 'Этот браузер не умеет уведомления. Открой приложение в Chrome.';
    if (!app) return 'Сейчас приложение открыто в браузере или внутри ВК/Telegram. Уведомления работают, только если открыть его значком на экране «Домой».';
    if (v && (+v[1] < 16 || (+v[1] === 16 && +v[2] < 4))) return 'На iPhone уведомления работают с iOS 16.4, а у тебя iOS ' + v[1] + '.' + v[2] + '. Обнови iPhone: Настройки → Основные → Обновление ПО.';
    return 'Значок добавлен не из Safari. Удали значок, открой сайт именно в Safari и добавь заново: «Поделиться» → «На экран „Домой“».';
  }
  function status() {
    if (!supported()) return why();
    if (!ready()) return 'Уведомления работают в облачной версии.';
    if (Notification.permission === 'denied') return 'Уведомления запрещены в настройках браузера — разреши их для этого сайта.';
    return enabled() ? 'Включены на этом устройстве: сводка в 8:00 и 19:00, новые задачи, важные объявления, заявки и предложения.' : 'Выключены на этом устройстве.';
  }

  window.Push = { prefs: prefs, test: test, enable: enable, disable: disable, refresh: refresh, enabled: enabled, notify: notify, status: status };
})();
