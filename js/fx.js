/* Небольшие эффекты по мотивам fancy (danielpetho/fancy), без React:
   бегущие цифры, раскрытие по буквам, смена фраз, маркер, скользящий индикатор.
   Разметка: data-tick="число", data-reveal, data-rotate='["…","…"]'. При «уменьшении движения» — сразу итог. */
(function () {
  'use strict';

  var calm = function () { return matchMedia('(prefers-reduced-motion: reduce)').matches; };
  var ease = function (t) { return 1 - Math.pow(1 - t, 4); };
  var prev = {}; // последние показанные значения счётчиков: при обновлении данных крутим от старого к новому
  var timers = [];

  // Бегущие цифры: от прошлого значения (или 0) к новому за 0,7 с.
  function tick(el, enter) {
    var to = +el.dataset.tick, key = el.dataset.key, suffix = el.dataset.suffix || '';
    var from = key && prev[key] != null ? prev[key] : enter ? 0 : to;
    if (key) prev[key] = to;
    if (calm() || from === to) { el.textContent = to + suffix; return; }
    var t0 = performance.now(), dur = 700;
    el.textContent = from + suffix;
    (function step(t) {
      var k = Math.min(1, (t - t0) / dur);
      el.textContent = Math.round(from + (to - from) * ease(k)) + suffix;
      if (k < 1 && el.isConnected) requestAnimationFrame(step);
    })(t0);
  }

  // Раскрытие по буквам снизу; читалки экрана видят слово целиком.
  function reveal(el) {
    if (calm() || el.dataset.done) return;
    var text = el.textContent; el.dataset.done = 1;
    el.setAttribute('aria-label', text);
    el.innerHTML = Array.prototype.map.call(text, function (ch, i) {
      return '<span class="cut" aria-hidden="true"><span style="animation-delay:' + (120 + i * 28) + 'ms">' + (ch === ' ' ? '&nbsp;' : UI.esc(ch)) + '</span></span>';
    }).join('');
  }

  // Смена фраз раз в 3,2 с с вертикальным сдвигом.
  function rotate(el) {
    var items; try { items = JSON.parse(el.dataset.rotate); } catch (e) { return; }
    if (!items.length) return;
    var i = 0;
    el.innerHTML = '<span class="rot">' + UI.esc(items[0]) + '</span>';
    if (items.length < 2 || calm()) return;
    var id = setInterval(function () {
      if (!el.isConnected) return clearInterval(id);
      if (document.hidden) return;
      var old = el.firstChild;
      i = (i + 1) % items.length;
      var n = document.createElement('span'); n.className = 'rot in'; n.textContent = items[i];
      old.classList.add('out'); el.appendChild(n);
      setTimeout(function () { if (old.parentNode) old.remove(); n.classList.remove('in'); }, 450);
    }, 3200);
    timers.push(id);
  }

  // Скользящий индикатор под выбранным элементом группы (вкладки, фильтры).
  // Помнит прошлое положение для группы, поэтому едет даже при перерисовке экрана.
  var last = {};
  function slide(group, key) {
    var cur = group.querySelector('[aria-current=page], [aria-pressed=true]');
    var bar = group.querySelector('.slider');
    if (!bar) { bar = document.createElement('span'); bar.className = 'slider'; bar.setAttribute('aria-hidden', 'true'); group.insertBefore(bar, group.firstChild); }
    if (!cur) { bar.style.opacity = 0; return; }
    var to = { x: cur.offsetLeft, w: cur.offsetWidth, y: cur.offsetTop, h: cur.offsetHeight };
    var from = last[key];
    last[key] = to;
    var place = function (p) { bar.style.transform = 'translate(' + p.x + 'px,' + p.y + 'px)'; bar.style.width = p.w + 'px'; bar.style.height = p.h + 'px'; };
    bar.style.opacity = 1;
    if (from && !calm()) {
      bar.style.transition = 'none'; place(from);
      void bar.offsetWidth;
      bar.style.transition = '';
    }
    place(to);
  }

  function run(root, enter) {
    timers.forEach(clearInterval); timers = [];
    root.querySelectorAll('[data-tick]').forEach(function (el) { tick(el, enter); });
    if (enter) root.querySelectorAll('[data-reveal]').forEach(reveal);
    root.querySelectorAll('[data-rotate]').forEach(rotate);
    root.querySelectorAll('.chips').forEach(function (c) { slide(c, 'chips:' + location.hash.split('/')[0]); });
  }

  window.Fx = { run: run, slide: slide };
})();
