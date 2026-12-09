/* Работа без интернета: свои файлы берём из кэша, а в фоне обновляем.
   Запросы к Firebase и Apps Script не кэшируем — у них своя логика. */
var CACHE = 'ss-v69';
var FILES = ['./', 'index.html', 'css/styles.css?v=32', 'css/design.css?v=13', 'css/winter.css?v=6', 'js/cloud-config.js?v=4', 'js/store.js?v=5', 'js/units.js?v=5', 'js/ui.js?v=8', 'js/seed.js?v=2', 'js/fx.js?v=1', 'js/app.js?v=18', 'js/design.js?v=12', 'js/update.js?v=12', 'js/tasks.js?v=16', 'js/files.js?v=2', 'js/events.js?v=23', 'js/news.js?v=15', 'js/auth.js?v=14', 'js/plan.js?v=7', 'js/report.js?v=6', 'js/lead.js?v=2', 'js/extra.js?v=9', 'js/search.js?v=3', 'js/winter.js?v=4', 'js/santa.js?v=6', 'js/push.js?v=4', 'js/cloud.js?v=19', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/logo-128.png', 'icons/badge-96.png', 'assets/report-template.docx?v=2', 'assets/plan-template.docx?v=1'];

// Библиотеки Firebase: версия зашита в адрес, поэтому храним отдельно и не перекачиваем при каждом обновлении.
var SDK = 'ss-sdk-10.14.1';
var SDK_FILES = ['app', 'auth', 'firestore', 'messaging'].map(function (n) { return 'https://www.gstatic.com/firebasejs/10.14.1/firebase-' + n + '-compat.js'; });
// Не скачалась библиотека — установку не срываем: докачаем при первом обращении.
function addSdk() {
  return caches.open(SDK).then(function (c) {
    return Promise.all(SDK_FILES.map(function (u) {
      return c.match(u).then(function (hit) { return hit || fetch(u, { mode: 'cors' }).then(function (r) { if (r.ok) return c.put(u, r); }); }).catch(function () {});
    }));
  });
}

self.addEventListener('install', function (e) {
  e.waitUntil(Promise.all([addSdk(), caches.open(CACHE).then(function (c) { return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); })); })]).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE && k !== SDK; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  var own = url.origin === location.origin;
  if (SDK_FILES.indexOf(e.request.url) >= 0) {
    e.respondWith(caches.open(SDK).then(function (c) {
      return c.match(e.request.url).then(function (hit) {
        return hit || fetch(e.request.url, { mode: 'cors' }).then(function (r) { if (r.ok) c.put(e.request.url, r.clone()); return r; });
      });
    }));
    return;
  }
  var font = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (e.request.method !== 'GET' || (!own && !font)) return;
  e.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(e.request).then(function (hit) {
      // Страница с любым хвостом в адресе (?…) без сети открывается из сохранённой.
      return hit || (e.request.mode === 'navigate' ? c.match('./') : undefined);
    }).then(function (hit) {
      var net = fetch(e.request).then(function (res) { if (res.ok) c.put(e.request, res.clone()); return res; }).catch(function () { return hit || Response.error(); });
      return hit || net;
    });
  }));
});

// Пуш от сервера: { data: { title, body, url, tag } } через Firebase Cloud Messaging.
self.addEventListener('push', function (e) {
  var p = {};
  try { p = e.data ? e.data.json() : {}; } catch (er) { p = { data: { title: 'Студенческий совет', body: e.data ? e.data.text() : '' } }; }
  var d = p.data || p.notification || p;
  e.waitUntil(self.registration.showNotification(d.title || 'Студенческий совет', {
    body: d.body || '', icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', tag: d.tag || undefined, data: { url: d.url || '#home' }
  }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = new URL((e.notification.data && e.notification.data.url) || '#home', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) if (list[i].url.indexOf(self.registration.scope) === 0) { list[i].focus(); return list[i].navigate(url); }
    return self.clients.openWindow(url);
  }));
});
