/* Новогоднее оформление: снег, гирлянда в шапке «Сводки», праздничное приветствие.
   Включается само с 1 декабря по 10 января; снег можно выключить в «Ещё». */
(function () {
  'use strict';

  var OFF = 'ss:snow-off';
  function season(d) { d = d || new Date(); return d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 10); }
  function snowOn() { try { return !localStorage.getItem(OFF); } catch (e) { return true; } }
  function still() { return matchMedia('(prefers-reduced-motion: reduce)').matches; }

  // Снежинки — обычные точки на CSS-анимации: ни библиотек, ни нагрузки на батарею от JS.
  function snow() {
    var old = document.querySelector('.snow');
    if (!season() || !snowOn() || still()) { if (old) old.remove(); return; }
    if (old) return;
    var s = document.createElement('div'), html = '';
    s.className = 'snow'; s.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < 26; i++) {
      html += '<i style="left:' + (Math.random() * 100).toFixed(1) + '%;--s:' + (3 + Math.random() * 4).toFixed(1) + 'px;--d:' + (9 + Math.random() * 10).toFixed(1) +
        's;--w:' + (Math.random() * 40 - 20).toFixed(0) + 'px;animation-delay:-' + (Math.random() * 18).toFixed(1) + 's"></i>';
    }
    s.innerHTML = html;
    document.body.appendChild(s);
  }

  // Гирлянда между верхней строкой и приветствием: провод-дуга растягивается по ширине, лампочки — отдельные круглые точки поверх неё, мерцают по очереди.
  var BULBS = [[6, 3], [16, 7], [27, 10], [38, 11], [50, 11], [62, 11], [73, 10], [84, 7], [94, 3]];
  var GARLAND = '<div class="garland" aria-hidden="true"><svg viewBox="0 0 100 20" preserveAspectRatio="none"><path d="M0 1Q50 26 100 1"/></svg>' +
    BULBS.map(function (b, i) { return '<i class="b' + (i % 3) + '" style="left:' + b[0] + '%;top:' + b[1] + 'px;animation-delay:' + (i * 0.35).toFixed(2) + 's"></i>'; }).join('') + '</div>';

  function hello(d) { return d.getMonth() === 0 ? 'С Новым годом,' : 'С наступающим,'; }

  function decorate() {
    if (!season()) return;
    var h = document.querySelector('#view .dayhero');
    if (!h || h.querySelector('.garland')) return;
    h.insertAdjacentHTML('afterbegin', GARLAND);
    var hi = h.querySelector('.hhi'); if (hi) hi.textContent = hello(new Date());
  }

  function set(on) {
    try { if (on) localStorage.removeItem(OFF); else localStorage.setItem(OFF, '1'); } catch (e) { /* приватный режим */ }
    snow();
  }

  document.addEventListener('DOMContentLoaded', function () {
    snow(); decorate();
    var v = document.getElementById('view');
    if (v) new MutationObserver(decorate).observe(v, { childList: true });
  });

  window.Winter = { season: season, snowOn: snowOn, set: set };
})();
