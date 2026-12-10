/* Хранилище. Экраны читают и пишут данные только через Store.
   Демо-режим: данные в браузере (localStorage).
   Облако: Cloud подключает «удалённую» сторону — записи уходят в Firestore,
   а свежие данные приходят обратно через Store.load. */
(function () {
  'use strict';

  var KEY = 'ss:data:v1';
  var listeners = new Set();
  var remote = null;
  var loaded = {}; // какие коллекции облако уже прислало хотя бы раз
  var data = load();

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
  }
  function notify() { listeners.forEach(function (fn) { fn(); }); }
  function save() {
    // В облачном режиме локальную копию не храним: офлайн-кэш ведёт сам Firestore.
    if (!remote) { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* нет места / приватный режим */ } }
    notify();
  }
  function col(name) { return data[name] || (data[name] = {}); }
  function id() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  window.Store = {
    // Удалённое в корзину (deleted: true) в списки не попадает; all = true — показать всё.
    list: function (name, all) { var v = Object.values(col(name)); return all ? v : v.filter(function (d) { return !d.deleted; }); },
    get: function (name, key) { return col(name)[key] || null; },
    put: function (name, rec) {
      if (!rec.id) rec.id = id();
      col(name)[rec.id] = rec;
      if (remote) remote.write(name, rec);
      save();
      return rec;
    },
    // Точечная правка полей ('ticks.3': true): два человека, отмечающие разные пункты
    // одновременно или без сети, не затирают друг друга.
    patch: function (name, key, fields) {
      var rec = col(name)[key]; if (!rec) return;
      Object.keys(fields).forEach(function (k) {
        var p = k.split('.');
        if (p.length === 2) { rec[p[0]] = Object.assign({}, rec[p[0]]); rec[p[0]][p[1]] = fields[k]; } else rec[k] = fields[k];
      });
      if (remote) remote.patch(name, key, fields);
      save();
    },
    remove: function (name, key) {
      delete col(name)[key];
      if (remote) remote.remove(name, key);
      save();
    },
    // Настройки этого устройства (тема, «смотреть как») — всегда локально.
    setting: function (key, val) {
      var s = col('_settings');
      if (val === undefined) return s[key];
      s[key] = val;
      try { localStorage.setItem(KEY, JSON.stringify(remote ? { _settings: s } : data)); } catch (e) { /* ok */ }
      notify();
    },
    isEmpty: function () { return !Object.keys(data).filter(function (k) { return k !== '_settings'; }).length; },
    // Облако: подключить запись наружу и стереть демо-данные из памяти.
    attach: function (r) { remote = r; data = { _settings: col('_settings') }; },
    isCloud: function () { return !!remote; },
    // Пустой список до первой загрузки ещё не значит «пусто»: экран, где от этого зависят кнопки, сначала ждёт.
    ready: function (name) { return !remote || !!loaded[name]; },
    // Выход из аккаунта: следующему человеку экраны снова ждут его данные, а не показывают пустоту.
    unready: function () { loaded = {}; },
    // Облако присылает свежий снимок коллекции.
    load: function (name, docs) {
      var c = {};
      docs.forEach(function (d) { c[d.id] = d; });
      data[name] = c; loaded[name] = true;
      notify();
    },
    onChange: function (fn) { listeners.add(fn); return function () { listeners.delete(fn); }; }
  };
})();
