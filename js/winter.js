/* Новый год: с 1 декабря по 10 января приложение наряжается само, потом всё исчезает.
   Снег идёт только в праздничных шапках (над текстом и списками его нет), внизу шапки сугроб,
   на карточках лежит снег — его можно смахнуть. Шарики на гирлянде качаются от касания,
   готовая задача — салют, в шапке отсчёт до Нового года, в полночь — большой салют.
   Снег выключается в «Ещё» (вместе со снегом на карточках). */
(function () {
  'use strict';

  var OFF = 'ss:snow-off', SWEPT = 'ss:swept';
  var COLORS = ['#F6BC25', '#D0262F', '#1E7A3C', '#951A1D', '#FFE08A', '#FFFFFF'];
  function season(d) { d = d || new Date(); return d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 10); }
  function snowOn() { try { return !localStorage.getItem(OFF); } catch (e) { return true; } }
  function still() { return matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function rnd(a, b) { return a + Math.random() * (b - a); }

  // Смахнутый снег помним до конца дня: назавтра снова «нападает».
  function swept(key, set) {
    var today = new Date().toDateString(), s;
    try { s = JSON.parse(localStorage.getItem(SWEPT)) || {}; } catch (e) { s = {}; }
    if (s.day !== today) s = { day: today, k: {} };
    if (set) { s.k[key] = 1; try { localStorage.setItem(SWEPT, JSON.stringify(s)); } catch (e) { /* ok */ } }
    return !!s.k[key];
  }

  // Конфетти и снежинки из точки. Только transform и opacity — на телефоне не тормозит.
  function confetti(x, y, n, power, snowy) {
    if (still()) return;
    for (var i = 0; i < n; i++) {
      var p = document.createElement('i'), flake = snowy || i % 5 === 0;
      p.className = 'cf' + (flake ? ' fl' : i % 3 ? '' : ' rd');
      p.style.left = x + 'px'; p.style.top = y + 'px';
      if (!flake) p.style.background = COLORS[i % COLORS.length];
      document.body.appendChild(p);
      var a = rnd(0, Math.PI * 2), v = power * rnd(.45, 1), dx = Math.cos(a) * v, dy = Math.sin(a) * v - power * .55, r = rnd(-540, 540);
      p.animate([
        { transform: 'translate(0,0) rotate(0) scale(1)', opacity: 1 },
        { transform: 'translate(' + dx + 'px,' + dy + 'px) rotate(' + r / 2 + 'deg) scale(1)', opacity: 1, offset: .45 },
        { transform: 'translate(' + dx * 1.2 + 'px,' + (dy + power * 1.1) + 'px) rotate(' + r + 'deg) scale(.6)', opacity: 0 }
      ], { duration: rnd(1100, 1800), easing: 'cubic-bezier(.15,.7,.3,1)' }).onfinish = p.remove.bind(p);
    }
  }
  function from(el, n, power, snowy) { var r = el.getBoundingClientRect(); confetti(r.left + r.width / 2, r.top + r.height / 2, n, power, snowy); }

  // Большой салют: несколько залпов по экрану и поздравление.
  function salute(text, sub) {
    if (document.querySelector('.nysalute')) return;
    var o = document.createElement('div');
    o.className = 'nysalute'; o.setAttribute('role', 'status');
    o.innerHTML = '<div class="nyst"><b>' + text + '</b><small>' + (sub || 'Студсовет поздравляет!') + '</small></div>';
    document.body.appendChild(o);
    for (var i = 0; i < 9; i++) setTimeout(function () { confetti(rnd(40, innerWidth - 40), rnd(80, innerHeight * .55), 46, rnd(110, 170)); }, i * 380);
    var close = function () { o.classList.add('out'); setTimeout(o.remove.bind(o), 500); };
    o.addEventListener('click', close); setTimeout(close, 5200);
  }

  // ---------- Наряд для шапки: снег, гирлянда с шарами, сугроб ----------
  var BALLS = ['b0', 'b1', 'b2', 'b3', 'b1', 'b0', 'b2', 'b3', 'b1'];
  function dress(h, key) {
    if (!season() || !h || h.querySelector('.nygar')) return;
    var flakes = '';
    if (snowOn() && !still()) for (var i = 0; i < 16; i++) {
      var s = rnd(2, 6);
      flakes += '<i style="left:' + rnd(0, 100).toFixed(1) + '%;width:' + s.toFixed(1) + 'px;height:' + s.toFixed(1) + 'px;opacity:' + rnd(.45, .95).toFixed(2) +
        ';--w:' + rnd(-24, 24).toFixed(0) + 'px;animation-duration:' + rnd(7, 14).toFixed(1) + 's;animation-delay:-' + rnd(0, 14).toFixed(1) + 's' + (s < 3 ? ';filter:blur(.6px)' : '') + '"></i>';
    }
    // Провод провисает дугой; на нём чередуются огоньки и шары на ниточках разной длины.
    var items = '';
    for (var k = 0; k < 9; k++) {
      var x = 5 + k * 11.25, sag = Math.sin(x / 100 * Math.PI) * 12;
      items += k % 2
        ? '<i class="lt" style="left:' + x + '%;top:' + (sag + 1).toFixed(1) + 'px;animation-delay:' + (k * .3).toFixed(1) + 's"></i>'
        : '<button class="orn ' + BALLS[k] + '" tabindex="-1" aria-hidden="true" style="left:' + x + '%;top:' + sag.toFixed(1) + 'px;--len:' + (8 + (k * 7) % 14) + 'px;animation-delay:-' + (k * .45).toFixed(2) + 's"><span></span></button>';
    }
    h.insertAdjacentHTML('afterbegin', '<div class="nysnow" aria-hidden="true">' + flakes + '</div>' +
      '<div class="nygar" aria-hidden="true"><svg viewBox="0 0 100 16" preserveAspectRatio="none"><path d="M0 0Q50 26 100 0"/></svg>' + items + '</div>' +
      (snowOn() && !swept('drift-' + key) ? '<div class="drift" data-sweep="drift-' + key + '" aria-hidden="true"><svg viewBox="0 0 400 34" preserveAspectRatio="none">' +
        '<path class="sh" d="M0 34V15C22 5 48 6 70 13C98 1 140 1 166 11C196 3 228 5 250 13C282 -1 326 1 352 11C372 5 390 7 400 9V34Z"/>' +
        '<path d="M0 34V22C28 11 58 12 84 20C112 8 150 7 178 18C206 10 236 11 262 20C292 7 334 8 360 18C376 13 392 14 400 16V34Z"/></svg></div>' : ''));
    h.classList.add('nyhero');
  }

  // Снежная шапка с сосульками на карточке Санты.
  var CAP_D = 'M2 22C0 14 6 8 16 8C22 3 36 1 48 5C60 0 80 0 94 4C108 -1 128 0 142 4C156 0 176 0 190 4C204 -1 226 0 240 4C254 0 272 1 284 5C296 3 308 6 314 10C324 12 330 16 328 22C327 25 323 25 322 21L320 16C300 17 290 16 280 16C276 16 275 18 275 21C275 27 268 27 268 21C268 18 266 16 262 16L200 17C196 17 195 19 195 22C195 25 190 25 190 22C190 19 188 17 184 17L120 17C116 17 115 20 115 25C115 31 109 31 109 25C109 20 108 17 104 17L60 16C56 16 55 18 55 20C55 23 51 23 51 20C51 18 49 16 46 16L12 16C8 17 7 20 7 22C7 25 3 25 2 22Z';
  var CAP = '<svg viewBox="0 0 330 32" preserveAspectRatio="none"><path class="sh" transform="translate(0 1.8)" d="' + CAP_D + '"/><path d="' + CAP_D + '"/></svg>';
  function caps(root) {
    if (!snowOn()) return;
    // На бордовой карточке Санты: белый снег на белой карточке не читается.
    root.querySelectorAll('.home > .santa-c').forEach(function (c, i) {
      if (c.querySelector('.cap') || swept('cap-' + i)) return;
      c.classList.add('capped');
      c.insertAdjacentHTML('afterbegin', '<div class="cap" data-sweep="cap-' + i + '" aria-hidden="true">' + CAP + '</div>');
    });    // И на плитках бордовой шапки — там снег тоже хорошо виден.
    root.querySelectorAll('.dayhero .hstats button').forEach(function (b, i) {
      if (b.querySelector('.cap') || swept('tile-' + i)) return;
      b.classList.add('capped');
      b.insertAdjacentHTML('afterbegin', '<span class="cap tcapx" data-sweep="tile-' + i + '" aria-hidden="true">' + CAP + '</span>');
    });
  }
  // Касание снега на плитке только смахивает его, а не открывает раздел.
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('.cap')) { e.preventDefault(); e.stopPropagation(); } }, true);

  // Отсчёт до Нового года: дни, а 31 декабря — часы, минуты и секунды. Ровно в полночь — салют.
  var tick = null;
  function countdown(h) {
    var name = h.querySelector('.hname');
    if (!name || h.querySelector('.nyc')) return;
    name.insertAdjacentHTML('afterend', '<p class="nyc"><svg class="i"><use href="#star"/></svg><span class="num"></span></p>');
    var out = h.querySelector('.nyc span');
    clearInterval(tick);
    function draw() {
      if (!out.isConnected) return clearInterval(tick);
      var now = new Date(), ny = new Date(now.getFullYear() + (now.getMonth() === 11 ? 1 : 0), 0, 1), ms = ny - now;
      if (now.getMonth() === 0) { out.textContent = 'С Новым ' + now.getFullYear() + ' годом!'; return clearInterval(tick); }
      var days = Math.ceil(ms / 864e5);
      if (days > 1) out.textContent = 'До Нового года ' + days + ' ' + UI.plural(days, 'день', 'дня', 'дней');
      else {
        var s = Math.max(0, Math.floor(ms / 1000)), p = function (v) { return String(v).padStart(2, '0'); };
        out.textContent = 'До Нового года ' + p(Math.floor(s / 3600)) + ':' + p(Math.floor(s / 60) % 60) + ':' + p(s % 60);
        if (s === 0) { clearInterval(tick); setTimeout(function () { salute('С Новым годом!'); }, 300); }
      }
    }
    draw(); tick = setInterval(draw, 1000);
  }

  // Колпак Деда Мороза на логотипе.
  var HAT = '<svg class="nyhat" viewBox="0 0 40 34" aria-hidden="true"><path d="M5 24Q8 6 24 4Q34 4 36 16Q30 10 24 14Q18 18 16 24Z" fill="#D0262F"/>' +
    '<rect x="2" y="22" width="22" height="8" rx="4" fill="#fff"/><circle cx="36" cy="17" r="4.2" fill="#fff"/></svg>';

  function decorate() {
    if (!season()) return;
    var h = document.querySelector('#view .dayhero');
    if (!h || h.querySelector('.nygar')) return;
    dress(h, 'home');
    var logo = h.querySelector('.htop .logo'); if (logo) logo.insertAdjacentHTML('afterend', HAT);
    var hi = h.querySelector('.hhi'); if (hi) hi.textContent = new Date().getMonth() === 0 ? 'С Новым годом,' : 'С наступающим,';
    countdown(h);
    caps(document.getElementById('view'));
    // 1–3 января при первом открытии — салют.
    var now = new Date(), k = 'ss:ny-' + now.getFullYear();
    try { if (now.getMonth() === 0 && now.getDate() <= 3 && !localStorage.getItem(k)) { localStorage.setItem(k, '1'); setTimeout(function () { salute('С Новым годом!'); }, 900); } } catch (e) { /* ok */ }
  }

  // Касания: шарик качается и сыплет искры; снег смахивается касанием или движением пальца.
  function sweep(el) {
    if (el.classList.contains('gone')) return;
    el.classList.add('gone'); swept(el.dataset.sweep, true);
    var r = el.getBoundingClientRect();
    for (var i = 0; i < 4; i++) confetti(r.left + r.width * (i + .5) / 4, r.top + r.height / 2, 7, 50, true);
    setTimeout(function () { var c = el.closest('.capped'); el.remove(); if (c) c.classList.remove('capped'); }, 450);
  }
  document.addEventListener('pointerdown', function (e) {
    var o = e.target.closest('.orn'), sw = e.target.closest('[data-sweep]');
    if (o) {
      e.preventDefault();
      o.classList.remove('hit'); void o.offsetWidth; o.classList.add('hit');
      from(o.querySelector('span'), 10, 40);
    }
    if (sw) sweep(sw);
  });
  document.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'mouse' && !e.buttons) return;
    var t = document.elementFromPoint(e.clientX, e.clientY), sw = t && t.closest('[data-sweep]');
    if (sw) sweep(sw);
  }, { passive: true });

  // Готовая задача: вместо искр — салют из конфетти и снежинок.
  var burst = UI.burst;
  UI.burst = function (el) { burst(el); if (season()) from(el, 26, 70); };

  function set(on) {
    try { if (on) localStorage.removeItem(OFF); else localStorage.setItem(OFF, '1'); } catch (e) { /* приватный режим */ }
    App.show();
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (!season()) return;
    document.body.dataset.ny = '';
    decorate();
    var v = document.getElementById('view');
    if (v) new MutationObserver(decorate).observe(v, { childList: true });
  });

  window.Winter = { season: season, snowOn: snowOn, set: set, dress: dress, confetti: confetti, from: from, salute: salute };
})();
