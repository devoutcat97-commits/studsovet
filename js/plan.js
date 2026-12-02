/* Годовой план: загрузка из Word (.docx) с распознаванием таблицы и выгрузка обратно в Word.
   Без библиотек: .docx — это zip, распаковываем встроенным DecompressionStream и читаем XML. */
(function () {
  'use strict';

  var esc = UI.esc;
  var W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  var MONTHS = ['январ', 'феврал', 'март', 'апрел', 'ма', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'];
  var MONTH_RE = /(январ|феврал|март|апрел|ма[йяе]|июн|июл|август|сентябр|октябр|ноябр|декабр)[а-я]*/i;
  var COLS = ['№', 'Актив направления', 'Мероприятие', 'Дата проведения', 'Уровень мероприятия', 'Формат участия', 'Ответственный'];

  // ---------- Чтение .docx ----------
  function u16(b, o) { return b[o] | b[o + 1] << 8; }
  function u32(b, o) { return (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0; }
  function inflate(bytes) {
    var ds = new DecompressionStream('deflate-raw');
    return new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer().then(function (a) { return new Uint8Array(a); });
  }
  function unzipFile(buf, want) {
    var b = new Uint8Array(buf), e = b.length - 22;
    while (e >= 0 && u32(b, e) !== 0x06054b50) e--;
    if (e < 0) return Promise.reject(new Error('Это не файл Word (.docx). Сохрани план как «Документ Word (.docx)».'));
    var n = u16(b, e + 10), p = u32(b, e + 16);
    for (var i = 0; i < n; i++) {
      var method = u16(b, p + 10), size = u32(b, p + 20), nl = u16(b, p + 28), xl = u16(b, p + 30), cl = u16(b, p + 32), off = u32(b, p + 42);
      var name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl));
      if (name === want) {
        var start = off + 30 + u16(b, off + 26) + u16(b, off + 28), data = b.subarray(start, start + size);
        return (method === 8 ? inflate(data) : Promise.resolve(data)).then(function (d) { return new TextDecoder().decode(d); });
      }
      p += 46 + nl + xl + cl;
    }
    return Promise.reject(new Error('В файле нет текста документа.'));
  }
  // Все файлы архива: { имя: байты } — чтобы собрать документ заново по шаблону.
  function unzipAll(buf) {
    var b = new Uint8Array(buf), e = b.length - 22, out = {}, jobs = [];
    while (e >= 0 && u32(b, e) !== 0x06054b50) e--;
    if (e < 0) return Promise.reject(new Error('Шаблон повреждён.'));
    var n = u16(b, e + 10), p = u32(b, e + 16);
    for (var i = 0; i < n; i++) {
      var method = u16(b, p + 10), size = u32(b, p + 20), nl = u16(b, p + 28), xl = u16(b, p + 30), cl = u16(b, p + 32), off = u32(b, p + 42);
      var name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl));
      var start = off + 30 + u16(b, off + 26) + u16(b, off + 28), data = b.subarray(start, start + size);
      jobs.push((function (nm, m, d) { return (m === 8 ? inflate(d) : Promise.resolve(d)).then(function (r) { out[nm] = r; }); })(name, method, data));
      p += 46 + nl + xl + cl;
    }
    return Promise.all(jobs).then(function () { return out; });
  }

  // Все таблицы документа → массивы строк → массивы текстов ячеек (абзацы через перевод строки).
  function tablesFrom(xml) {
    var doc = new DOMParser().parseFromString(xml, 'application/xml');
    var text = function (n) {
      return Array.prototype.map.call(n.getElementsByTagNameNS(W, 'p'), function (p) {
        return Array.prototype.map.call(p.getElementsByTagNameNS(W, 't'), function (t) { return t.textContent; }).join('');
      }).filter(function (s) { return s.trim(); }).join('\n').trim();
    };
    var kids = function (n, tag) { return Array.prototype.filter.call(n.childNodes, function (c) { return c.localName === tag; }); };
    var all = doc.getElementsByTagNameNS(W, 'body')[0];
    var tables = Array.prototype.filter.call(doc.getElementsByTagNameNS(W, 'tbl'), function () { return true; });
    return { text: text(all), tables: tables.map(function (t) {
      return kids(t, 'tr').map(function (tr) {
        var row = [];
        kids(tr, 'tc').forEach(function (tc) {
          // Объединённые по горизонтали ячейки повторяем, чтобы колонки не съезжали.
          var span = tc.getElementsByTagNameNS(W, 'gridSpan')[0], k = span ? +span.getAttributeNS(W, 'val') || +span.getAttribute('w:val') || 1 : 1;
          var t = text(tc); row.push(t); for (var j = 1; j < k; j++) row.push('');
        });
        return row;
      });
    }) };
  }

  // ---------- Распознавание ----------
  var FIELDS = {
    title: /мероприят|название|наименован|тема|событ/i,
    date: /дата|срок|когда|период|время/i,
    unit: /актив|отдел|направлен|подразделен|организатор|объединен/i,
    owner: /ответствен|куратор|исполнител|организует/i,
    level: /уровень/i,
    format: /формат|участи/i,
    place: /место|площадк|аудитор/i
  };
  function findHeader(rows) {
    for (var i = 0; i < Math.min(rows.length, 6); i++) {
      var map = {};
      rows[i].forEach(function (c, j) {
        Object.keys(FIELDS).forEach(function (f) { if (map[f] == null && FIELDS[f].test(c) && c.length < 60) map[f] = j; });
      });
      // «Актив направления» не должен перехватить колонку мероприятия и наоборот.
      if (map.title != null && map.title === map.unit) delete map.unit;
      if (map.title != null && map.date != null) return { row: i, map: map };
    }
    return null;
  }
  // Без заголовка: дата — колонка, где больше всего дат; название — где в среднем длиннее текст.
  function guessHeader(rows) {
    var cols = Math.max.apply(null, rows.map(function (r) { return r.length; }));
    var best = { date: -1, title: -1 }, dScore = 0, tScore = 0;
    for (var j = 0; j < cols; j++) {
      var d = 0, len = 0, u = 0;
      rows.forEach(function (r) { var c = r[j] || ''; if (parseDate(c, 2026).date) d++; len += c.length; if (/актив|отдел|совет/i.test(c)) u++; });
      if (d > dScore) { dScore = d; best.date = j; }
      // Колонка, где почти везде «Актив …», «… отдел», — это подразделение, а не название.
      if (u * 2 > rows.length) { if (best.unit == null) best.unit = j; continue; }
      if (j !== best.date && len > tScore) { tScore = len; best.title = j; }
    }
    return dScore ? { row: -1, map: best, guessed: true } : null;
  }

  // Учебный год из текста документа: «2026/2027», «2026-2027».
  function startYear(text) {
    var m = /(20\d\d)\s*[\/\-–]\s*(20\d\d)/.exec(text);
    if (m) return +m[1];
    var n = new Date();
    return n.getMonth() >= 7 ? n.getFullYear() : n.getFullYear() - 1;
  }
  function yearFor(month, y0) { return month >= 8 ? y0 : y0 + 1; }
  function monthIdx(word) {
    var w = word.toLowerCase();
    if (/^ма[йяе]/.test(w)) return 4;
    for (var i = 0; i < MONTHS.length; i++) if (i !== 4 && w.indexOf(MONTHS[i]) === 0) return i;
    return -1;
  }
  // Возвращает { date: Date|null, sure: bool, note }.
  function parseDate(s, y0, groupMonth) {
    s = String(s || '').toLowerCase().replace(/\s+/g, ' ');
    var m = /(\d{1,2})\s*[.\/]\s*(\d{1,2})\s*[.\/]\s*(\d{2,4})/.exec(s);
    if (m) { var y = +m[3]; if (y < 100) y += 2000; return { date: new Date(y, +m[2] - 1, +m[1], 12), sure: true }; }
    m = /(\d{1,2})\s*[.\/]\s*(\d{1,2})(?![\d.\/])/.exec(s);
    if (m && +m[2] <= 12) return { date: new Date(yearFor(+m[2] - 1, y0), +m[2] - 1, +m[1], 12), sure: true };
    m = /(\d{1,2})((?:\s*(?:[-–,]|и|по)\s*\d{1,2})*)\s+(январ|феврал|март|апрел|ма[йяе]|июн|июл|август|сентябр|октябр|ноябр|декабр)[а-я]*\s*(\d{4})?/.exec(s);
    if (m) { var mi = monthIdx(m[3]); return { date: new Date(m[4] ? +m[4] : yearFor(mi, y0), mi, +m[1], 12), sure: true, note: /,|и/.test(m[2]) ? 'несколько дат — добавлена первая, остальные добавь отдельно' : '' }; }
    m = MONTH_RE.exec(s);
    if (m) { var mo = monthIdx(m[1]), yy = /(20\d\d)/.exec(s); return { date: new Date(yy ? +yy[1] : yearFor(mo, y0), mo, 1, 12), sure: false, note: 'точная дата не указана' }; }
    if (groupMonth != null) return { date: new Date(yearFor(groupMonth, y0), groupMonth, 1, 12), sure: false, note: 'дата по разделу месяца' };
    return { date: null, sure: false, note: 'дата не распознана' };
  }
  var UNIT_WORDS = [['econ', /эконом/i], ['law', /юрид|юрис|правов/i], ['gmu', /гму|государствен|муниципал/i], ['media', /медиа|коммуникац/i],
    ['psy', /психолог/i], ['project', /проектн/i], ['career', /профориент/i], ['pr', /\bpr\b|пиар|pr-/i], ['lead', /студенческ|совет|руковод|председат/i]];
  function unitFrom(s) {
    for (var i = 0; i < UNIT_WORDS.length; i++) if (UNIT_WORDS[i][1].test(s || '')) return UNIT_WORDS[i][0];
    return 'lead';
  }
  // «Иванов И.И.» → участник с такой фамилией (имя в приложении — «Имя Фамилия» или «Фамилия Имя»).
  function ownerFrom(s) {
    var words = String(s || '').replace(/[.,]/g, ' ').split(/\s+/).filter(function (w) { return w.length > 2 && /^[А-ЯЁ]/.test(w); });
    var ms = Store.list('members').filter(function (m) { return m.status === 'active'; });
    for (var i = 0; i < words.length; i++) {
      var hit = ms.filter(function (m) { return m.name.split(/\s+/).indexOf(words[i]) >= 0; });
      if (hit.length === 1) return hit[0].id;
    }
    return null;
  }
  // Переносы строк и косые черты-разделители из ячеек → «, ».
  function clean(s) { return String(s || '').replace(/\s*\/?\s*\n\s*/g, ', ').replace(/\/\s*$/, '').replace(/\s+/g, ' ').trim(); }

  // В бланке плана заголовки сдвинуты: под «Датой» стоит объединение, под «Уровнем» — дата. Верим содержимому.
  function fixMap(rows, map) {
    function dates(j) { return rows.filter(function (r) { return parseDate(r[j], 2026).sure; }).length; }
    if (map.date == null || dates(map.date)) return map;
    var n = Math.max.apply(null, rows.map(function (r) { return r.length; }).concat(0)), best = -1, k = 0;
    for (var j = 0; j < n; j++) if (dates(j) > k) { k = dates(j); best = j; }
    if (best < 0) return map;
    if (best === 3 && n === 7) return { unit: 1, title: 2, date: 3, level: 4, format: 5, owner: 6 };
    return Object.assign({}, map, { date: best });
  }
  function norm(s) { return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/g, ' ').trim(); }
  function near(a, b) { return Math.abs(new Date(a) - new Date(b)) < 864e5 * 2; }

  function recognize(doc) {
    var y0 = startYear(doc.text), out = [], how = '';
    // Берём таблицу, где нашёлся заголовок; если нигде — самую большую с датами.
    var pick = null;
    doc.tables.forEach(function (rows) { if (!pick) { var h = findHeader(rows); if (h) pick = { rows: rows, h: h }; } });
    if (!pick) doc.tables.slice().sort(function (a, b) { return b.length - a.length; }).forEach(function (rows) {
      if (!pick) { var h = guessHeader(rows); if (h) pick = { rows: rows, h: h }; }
    });
    if (!pick) return { items: [], year: y0, how: 'Не нашёл таблицу с мероприятиями и датами.' };
    var map = fixMap(pick.rows.slice(pick.h.row + 1), pick.h.map), group = null;
    how = pick.h.guessed ? 'Заголовков нет — колонки угаданы по содержимому.' : 'Колонки найдены по заголовкам.';
    pick.rows.slice(pick.h.row + 1).forEach(function (r) {
      var filled = r.filter(function (c) { return c.trim(); });
      if (!filled.length) return;
      // Строка-раздел вроде «СЕНТЯБРЬ»: запоминаем месяц для строк без даты.
      if (filled.length === 1 && filled[0].length < 30 && MONTH_RE.test(filled[0])) { group = monthIdx(MONTH_RE.exec(filled[0])[1]); return; }
      var title = String(r[map.title] || '').replace(/\s+/g, ' ').trim();
      if (!title || /^\d+$/.test(title)) return;
      var d = parseDate(r[map.date], y0, group);
      var unitText = map.unit != null ? r[map.unit] : '';
      var ownerText = map.owner != null ? clean(r[map.owner]) : '';
      var owner = ownerFrom(ownerText);
      // Месяца мало: без точной даты мероприятие не добавляем, иначе оно «состоялось» бы 1-го числа.
      var hint = d.sure ? d.note || '' : d.date ? 'нет точной даты — укажи день' : d.note;
      var dup = d.sure && Store.list('events').some(function (e) { return norm(e.title) === norm(title) && near(e.date, d.date); });
      var twice = d.sure && out.some(function (o) { return o.date && norm(o.title) === norm(title) && near(o.date, d.date); });
      out.push({ title: title, date: d.sure ? d.date : null, sure: d.sure, note: dup ? 'уже есть в приложении' : twice ? 'повтор в этом файле' : hint, dup: dup || twice,
        unitId: unitFrom(unitText), unitText: clean(unitText), ownerUid: owner, ownerText: ownerText,
        level: map.level != null ? clean(r[map.level]) : '', format: map.format != null ? clean(r[map.format]) : '',
        place: map.place != null ? clean(r[map.place]) : '', on: d.sure && !dup && !twice });
    });
    return { items: out, year: y0, how: how };
  }

  // ---------- Экран загрузки ----------
  var last = null;
  function iso(d) { return d ? new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10) : ''; }
  App.screen('importplan', {
    tab: 'events',
    render: function () {
      var me = App.me();
      var back = '<div class="bar"><button class="ib" data-go="events" aria-label="Назад"><svg class="i"><use href="#back"/></svg></button><h1>Загрузить план</h1></div>';
      var s = document.createElement('section'); s.className = 'screen on';
      var own = Units.all.filter(function (u) { return Units.canBrief(me) || (me.heads || []).indexOf(u.id) >= 0; });
      if (!own.length) { s.innerHTML = back + UI.empty('cal', 'Нет прав', 'План загружают руководство, руководители отделов и главы активов.'); return s; }
      // Разобранный план держим только для того, кто его открыл.
      if (last && last.by !== me.id) last = null;
      var people = Store.list('members').filter(function (m) { return m.status === 'active'; });
      var list = last ? last.items.map(function (it, i) {
        return '<div class="row imp' + (it.sure && !it.dup && !it.note ? '' : ' warn') + '">' +
          '<input type="checkbox" class="cb" data-i="' + i + '"' + (it.on ? ' checked' : '') + ' aria-label="Добавить «' + esc(it.title) + '»">' +
          '<span style="flex:1;min-width:0"><b>' + esc(it.title) + '</b>' +
          '<span class="impf"><input class="inp" type="date" data-f="date" data-i="' + i + '" value="' + iso(it.date) + '" aria-label="Дата">' +
          '<select class="inp" data-f="unitId" data-i="' + i + '" aria-label="Подразделение">' + own.map(function (u) { return '<option value="' + u.id + '"' + (u.id === it.unitId ? ' selected' : '') + '>' + esc(u.name) + '</option>'; }).join('') + '</select>' +
          '<select class="inp" data-f="ownerUid" data-i="' + i + '" aria-label="Ответственный"><option value="">' + esc(it.ownerText ? 'Не найден: ' + it.ownerText : 'Ответственный — я') + '</option>' +
          people.map(function (m) { return '<option value="' + m.id + '"' + (m.id === it.ownerUid ? ' selected' : '') + '>' + esc(m.name) + '</option>'; }).join('') + '</select></span>' +
          (it.note ? '<small class="late">' + esc(it.note) + '</small>' : '') +
          (it.level || it.format ? '<small>' + esc([it.level, it.format].filter(Boolean).join(' · ')) + '</small>' : '') + '</span></div>';
      }).join('') : '';
      var n = last ? last.items.filter(function (x) { return x.on && x.date; }).length : 0;
      s.innerHTML = back + '<div class="scroll">' +
        '<div class="card"><p style="font-size:15px">Выбери годовой план в формате Word (.docx). Приложение само найдёт таблицу, даты, подразделения и ответственных. Проверь список и добавь нужное.</p>' +
        '<label class="btn" style="display:grid;place-items:center;margin-top:12px;cursor:pointer">Выбрать файл<input type="file" id="planin" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden></label>' +
        '<p class="hint" id="pmsg" style="margin-top:8px">' + (last ? esc(last.how + ' Учебный год ' + last.year + '/' + (last.year + 1) + '. Найдено: ' + last.items.length + '. Жёлтым — проверь.') : '') + '</p></div>' +
        (last && last.items.length ? '<div class="card">' + list + '</div><div style="padding:14px"><button class="btn" id="padd"' + (n ? '' : ' disabled') + '>Добавить ' + n + ' ' + UI.plural(n, 'мероприятие', 'мероприятия', 'мероприятий') + '</button></div>' : '') +
        '</div>';
      s.querySelector('#planin').addEventListener('change', function () {
        var f = this.files[0]; if (!f) return;
        s.querySelector('#pmsg').textContent = 'Читаем «' + f.name + '»…';
        f.arrayBuffer().then(function (b) { return unzipFile(b, 'word/document.xml'); }).then(function (xml) {
          last = recognize(tablesFrom(xml)); last.by = me.id;
          // Глава загружает только своё: чужие строки снимаем с галочки, остальное — в его подразделение.
          if (!Units.canBrief(me)) last.items.forEach(function (it) {
            if (own.some(function (u) { return u.id === it.unitId; })) return;
            if (it.unitText && it.unitId !== 'lead') { it.on = false; it.dup = true; it.note = 'чужое подразделение: ' + it.unitText; }
            it.unitId = own[0].id;
          });
          App.show();
        }).catch(function (e) {
          // Список от прошлого файла убираем, чтобы его не добавили по ошибке.
          if (last) { last = null; App.show(); }
          var m = s.isConnected ? s : document; m.querySelector('#pmsg').textContent = e.message; m.querySelector('#pmsg').classList.add('late');
        });
      });
      s.addEventListener('change', function (e) {
        var t = e.target, i = t.dataset.i; if (i == null || !last) return;
        var it = last.items[i];
        if (t.classList.contains('cb')) it.on = t.checked;
        else if (t.dataset.f === 'date') {
          it.date = t.value ? new Date(t.value + 'T12:00') : null; it.sure = !!it.date;
          if (!it.dup) { it.note = it.date ? '' : 'нет точной даты — укажи день'; it.on = !!it.date; }
          var rw = t.closest('.row'), sm = rw.querySelector('small.late'); rw.querySelector('.cb').checked = it.on;
          rw.classList.toggle('warn', !it.sure || !!it.dup); if (sm) sm.textContent = it.note;
        }
        else it[t.dataset.f] = t.value || null;
        var k = last.items.filter(function (x) { return x.on && x.date; }).length, b = s.querySelector('#padd');
        if (b) { b.disabled = !k; b.textContent = 'Добавить ' + k + ' ' + UI.plural(k, 'мероприятие', 'мероприятия', 'мероприятий'); }
      });
      var add = s.querySelector('#padd');
      if (add) add.addEventListener('click', function () {
        var k = 0;
        last.items.forEach(function (it) {
          if (!it.on || !it.date || !own.some(function (u) { return u.id === it.unitId; })) return;
          Store.put('events', { title: it.title.slice(0, 140), date: it.date.toISOString(), unitId: it.unitId, ownerUid: it.ownerUid || me.id,
            place: it.place || '', level: it.level, format: it.format, responsible: it.ownerText, kind: 'event', source: 'plan', at: new Date().toISOString() });
          k++;
        });
        last = null;
        UI.toast('Добавлено мероприятий: ' + k);
        App.go('events');
      });
      return s;
    }
  });

  // ---------- Функционал мероприятия из Word: блок → совместная задача с пунктами ----------
  // Колонки: «Функционал» (блок), «Срок», «Что нужно» (пункты через «-»), «Ответственный» (Фамилия И., по строкам).
  var FUNC = { title: /функционал|блок|направлени|наименован|задач[аи]?$/i, date: /срок|дата/i, items: /что нужно|что сделать|содержан|описан|подзадач/i, who: /ответствен|исполнител/i };
  function funcHeader(rows) {
    for (var i = 0; i < Math.min(rows.length, 4); i++) {
      var map = {};
      rows[i].forEach(function (c, j) { Object.keys(FUNC).forEach(function (f) { if (map[f] == null && FUNC[f].test(c.trim()) && c.length < 40) map[f] = j; }); });
      if (map.title != null && (map.items != null || map.who != null)) return { row: i, map: map };
    }
    return null;
  }
  // Люди из ячейки: «Фамилия И.» по строкам; «+ заместители», «???» и не найденные — текстом.
  function people(cell) {
    var ids = [], rest = [];
    String(cell || '').split(/\n|,|;/).map(function (l) { return l.trim(); }).filter(Boolean).forEach(function (l) {
      var id = /^[+?]/.test(l) ? null : Tasks.findMember(l.split(/\s+/)[0]);
      if (id && ids.indexOf(id) < 0) ids.push(id); else if (!id) rest.push(l);
    });
    return { ids: ids, note: rest.join('; ') };
  }
  // «- бейджи (Гоша)» → пункт «бейджи» с человеком; строки без «-» — пояснения в подробности.
  function points(cell) {
    var items = [], notes = [];
    String(cell || '').split('\n').forEach(function (l) {
      l = l.trim(); if (!l) return;
      if (/^[-–•*]/.test(l)) {
        var t = l.replace(/^[-–•*]\s*/, ''), m = /^(.*\S)\s*\(([^()]{2,40})\)\s*$/.exec(t), it = { t: (m ? m[1] : t).slice(0, 300), done: false };
        // В скобках бывает и человек «(Гоша)», «(кураторы)», и пояснение «(организаторам, спикерам и участникам)».
        if (m) { var id = Tasks.findMember(m[2]); if (id) it.uid = id; else if (/^([А-ЯЁ][а-яё.]*|куратор\S*|ведущ\S*|все\s.+)(\s[А-ЯЁ][а-яё.]*)?$/.test(m[2].trim()) && m[2].length <= 25) it.whoText = m[2]; else it.t = t.slice(0, 300); }
        items.push(it);
      } else if (items.length && /^[а-яё]/.test(l) && !/:$/.test(l)) items[items.length - 1].t += ' ' + l;
      else notes.push(l);
    });
    return { items: items, notes: notes.join('\n') };
  }
  function recognizeFunc(doc, ev) {
    var pick = null;
    doc.tables.forEach(function (rows) { if (!pick) { var h = funcHeader(rows); if (h) pick = { rows: rows, h: h }; } });
    if (!pick) return { items: [], how: 'Не нашёл таблицу с колонками «Функционал» и «Что нужно» или «Ответственный».' };
    var evDate = new Date(ev.date), y0 = evDate.getMonth() >= 7 ? evDate.getFullYear() : evDate.getFullYear() - 1, map = pick.h.map;
    var out = pick.rows.slice(pick.h.row + 1).map(function (r) {
      var title = String(r[map.title] || '').replace(/\s+/g, ' ').trim();
      if (!title) return null;
      var raw = map.date != null ? String(r[map.date] || '').trim() : '', d = parseDate(raw, y0);
      // «во время ША», «за неделю» — срок по мероприятию; дата позже мероприятия — тоже, с пометкой.
      var date = d.sure ? d.date : null, note = '';
      if (!date) { date = new Date(evDate); note = raw ? 'срок «' + raw.replace(/\s+/g, ' ') + '» — поставили день мероприятия' : 'срока нет — поставили день мероприятия'; }
      if (d.sure && /\n/.test(raw)) note = 'в сроке несколько дат — взяли первую';
      var p = people(map.who != null ? r[map.who] : ''), pt = points(map.items != null ? r[map.items] : '');
      var details = [pt.notes, raw && !d.sure ? 'Срок по документу: ' + raw.replace(/\s+/g, ' ') : '', d.sure && /\n/.test(raw) ? 'Сроки по документу: ' + raw.replace(/\n/g, '; ') : '',
        p.note ? 'Ещё ответственные по документу: ' + p.note : ''].filter(Boolean).join('\n');
      return { title: title.slice(0, 140), date: date, note: note, ids: p.ids, whoNote: p.note, items: pt.items, details: details.slice(0, 2000), on: true };
    }).filter(Boolean);
    return { items: out, how: 'Найдено блоков: ' + out.length + '. Проверь сроки и людей — жёлтым то, что стоит посмотреть.' };
  }
  var lastFunc = null;
  App.screen('importfunc', {
    tab: 'events',
    render: function (eventId) {
      var me = App.me(), ev = Store.get('events', eventId);
      var back = '<div class="bar"><button class="ib" data-go="event" data-arg="' + esc(eventId || '') + '" aria-label="Назад"><svg class="i"><use href="#back"/></svg></button><h1>Функционал из Word</h1></div>';
      var s = document.createElement('section'); s.className = 'screen on';
      if (!ev || !Events.canEditEvent(me, ev)) { s.innerHTML = back + UI.empty('cal', 'Нет прав', 'Загружать функционал может руководство, руководитель подразделения или ответственный за мероприятие.'); return s; }
      if (lastFunc && (lastFunc.ev !== eventId || lastFunc.by !== me.id)) lastFunc = null;
      var list = lastFunc ? lastFunc.items : [], n = list.filter(function (x) { return x.on; }).length;
      var iso = function (d) { return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
      s.innerHTML = back + '<div class="scroll"><div class="card"><p style="font-size:15px">Мероприятие «' + esc(ev.title) + '». Выбери документ с таблицей функционала: каждый блок станет задачей с пунктами-галочками, ответственные — её исполнителями.</p>' +
        '<label class="btn" style="display:grid;place-items:center;margin-top:12px;cursor:pointer">Выбрать файл<input type="file" id="funcin" accept=".docx" hidden></label>' +
        '<p class="hint" id="fmsg2" style="margin-top:8px">' + (lastFunc ? esc(lastFunc.how) : '') + '</p></div>' +
        (list.length ? '<div class="card">' + list.map(function (it, i) {
          var warn = it.note || it.whoNote || !it.ids.length;
          return '<div class="row imp' + (warn ? ' warn' : '') + '"><input type="checkbox" class="cb" data-i="' + i + '"' + (it.on ? ' checked' : '') + ' aria-label="Добавить «' + esc(it.title) + '»">' +
            '<span style="flex:1;min-width:0"><b>' + esc(it.title) + '</b>' +
            '<span class="impf"><input class="inp" type="date" data-f="date" data-i="' + i + '" value="' + iso(it.date) + '" aria-label="Срок «' + esc(it.title) + '»">' +
            '<button type="button" class="inp pickbtn sm" data-pick="' + i + '"><span>' + esc(it.ids.length ? UI.peopleLabel(it.ids, me.id) : 'Нужен человек') + '</span><svg class="i"><use href="#users"/></svg></button></span>' +
            '<small>' + (it.items.length ? 'Пунктов: ' + it.items.length : 'Без пунктов') + '</small>' +
            (it.whoNote ? '<small class="late">Не нашёл в составе: ' + esc(it.whoNote) + '</small>' : '') + (it.note ? '<small class="late">' + esc(it.note) + '</small>' : '') + '</span></div>';
        }).join('') + '</div><div style="padding:14px"><button class="btn" id="fadd"' + (n ? '' : ' disabled') + '>Создать ' + n + ' ' + UI.plural(n, 'задачу', 'задачи', 'задач') + '</button></div>' : '') + '</div>';
      s.querySelector('#funcin').addEventListener('change', function () {
        var f = this.files[0]; if (!f) return;
        s.querySelector('#fmsg2').textContent = 'Читаем «' + f.name + '»…';
        f.arrayBuffer().then(function (b) { return unzipFile(b, 'word/document.xml'); }).then(function (xml) {
          lastFunc = recognizeFunc(tablesFrom(xml), ev); lastFunc.ev = eventId; lastFunc.by = me.id; App.show();
        }).catch(function (e) { if (lastFunc) { lastFunc = null; App.show(); } var m = document.querySelector('#fmsg2'); m.textContent = e.message; m.classList.add('late'); });
      });
      s.addEventListener('change', function (e) {
        var t = e.target, i = t.dataset.i; if (i == null || !lastFunc) return;
        var it = lastFunc.items[i];
        if (t.classList.contains('cb')) it.on = t.checked;
        else if (t.dataset.f === 'date' && t.value) { var d = new Date(t.value + 'T18:00'); it.date = d; it.note = ''; }
        var k = lastFunc.items.filter(function (x) { return x.on; }).length, b = s.querySelector('#fadd');
        if (b) { b.disabled = !k; b.textContent = 'Создать ' + k + ' ' + UI.plural(k, 'задачу', 'задачи', 'задач'); }
      });
      s.addEventListener('click', function (e) {
        var pk = e.target.closest('[data-pick]'); if (!pk) return;
        var it = lastFunc.items[+pk.dataset.pick];
        UI.pickPeople(it.ids.length ? it.ids : [], it.title).then(function (ids) { if (ids) { it.ids = ids; App.show(); } });
      });
      var add = s.querySelector('#fadd');
      if (add) add.addEventListener('click', function () {
        var k = 0;
        lastFunc.items.forEach(function (it) {
          if (!it.on) return;
          var d = new Date(it.date); if (d.getHours() === 0 || d.getHours() === 12) d.setHours(18, 0, 0, 0);
          var nt = Store.put('tasks', { title: it.title, deadline: d.toISOString(), assignees: it.ids, assigneeUid: it.ids[0] || null, open: !it.ids.length,
            items: it.items, details: it.details, unitId: ev.unitId, eventId: ev.id, status: 'todo', createdBy: me.id, source: 'func' });
          if (window.Push && it.ids.some(function (u) { return u !== me.id; })) Push.notify('task', nt.id);
          k++;
        });
        lastFunc = null;
        UI.toast('Создано задач: ' + k);
        App.go('event', ev.id);
      });
      return s;
    }
  });

  // ---------- Выгрузка в Word ----------
  var CRC = (function () { var t = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  // Простой zip без сжатия — Word его открывает.
  function zip(files) {
    var enc = new TextEncoder(), parts = [], dir = [], off = 0;
    function h(n, v) { var a = []; for (var i = 0; i < n; i++) a.push((v >>> (8 * i)) & 255); return a; }
    files.forEach(function (f) {
      var name = enc.encode(f[0]), data = typeof f[1] === 'string' ? enc.encode(f[1]) : f[1], c = crc32(data);
      var head = [].concat(h(4, 0x04034b50), h(2, 20), h(2, 0x0800), h(2, 0), h(4, 0), h(4, c), h(4, data.length), h(4, data.length), h(2, name.length), h(2, 0));
      parts.push(new Uint8Array(head), name, data);
      dir.push(new Uint8Array([].concat(h(4, 0x02014b50), h(2, 20), h(2, 20), h(2, 0x0800), h(2, 0), h(4, 0), h(4, c), h(4, data.length), h(4, data.length),
        h(2, name.length), h(2, 0), h(2, 0), h(2, 0), h(2, 0), h(4, 0), h(4, off))), name);
      off += head.length + name.length + data.length;
    });
    var size = dir.reduce(function (s, p) { return s + p.length; }, 0);
    var end = new Uint8Array([].concat(h(4, 0x06054b50), h(2, 0), h(2, 0), h(2, files.length), h(2, files.length), h(4, size), h(4, off), h(2, 0)));
    return new Blob(parts.concat(dir, [end]), { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }
  function x(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function para(text, o) {
    o = o || {};
    return '<w:p><w:pPr>' + (o.center ? '<w:jc w:val="center"/>' : '') + '<w:spacing w:after="' + (o.after || 0) + '"/></w:pPr>' +
      String(text).split('\n').map(function (line, i) {
        return (i ? '<w:r><w:br/></w:r>' : '') + '<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>' + (o.bold ? '<w:b/>' : '') +
          '<w:sz w:val="' + (o.size || 24) + '"/></w:rPr><w:t xml:space="preserve">' + x(line) + '</w:t></w:r>';
      }).join('') + '</w:p>';
  }
  function cell(text, w, bold) { return '<w:tc><w:tcPr><w:tcW w:w="' + w + '" w:type="dxa"/></w:tcPr>' + para(text, { bold: bold, size: 22 }) + '</w:tc>'; }
  function planDocx(y0, unit) {
    var from = new Date(y0, 8, 1), to = new Date(y0 + 1, 8, 1);
    var evs = Store.list('events').filter(function (e) { var d = new Date(e.date); return d >= from && d < to && (!unit || unit === 'all' || e.unitId === unit); })
      .sort(function (a, b) { return new Date(a.date) - new Date(b.date); });
    var widths = [600, 2600, 3600, 1700, 2200, 2200, 2000];
    var row = function (cells, bold) { return '<w:tr>' + cells.map(function (c, i) { return cell(c, widths[i], bold); }).join('') + '</w:tr>'; };
    var dd = function (iso) { var d = new Date(iso); return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear() + ' г.'; };
    var who = function (e) { var m = Store.get('members', e.ownerUid); return e.responsible ? e.responsible.replace(/,\s*/g, '\n') : m ? m.name : ''; };
    var unitName = function (e) { return Report.unitTitle(e.unitId); };
    var border = '<w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(function (b) { return '<w:' + b + ' w:val="single" w:sz="4" w:space="0" w:color="000000"/>'; }).join('') + '</w:tblBorders>';
    var body = para('ГОДОВОЙ ПЛАН РАБОТЫ ' + Report.who(unit || 'all').toUpperCase(), { bold: true, center: true, size: 28 }) +
      para('на ' + y0 + '/' + (y0 + 1) + ' учебный год', { center: true, size: 28, after: 240 }) +
      '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/>' + border + '</w:tblPr><w:tblGrid>' + widths.map(function (w) { return '<w:gridCol w:w="' + w + '"/>'; }).join('') + '</w:tblGrid>' +
      row(COLS, true) + evs.map(function (e, i) { return row([String(i + 1), unitName(e), e.title, dd(e.date), e.level || '', e.format || '', who(e)]); }).join('') + '</w:tbl>' +
      para('', { after: 240 }) + para('Выгружено из приложения «Студенческий совет» ' + new Date().toLocaleDateString('ru-RU'), { size: 18 }) +
      '<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="850" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>';
    var head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    return { count: evs.length, blob: zip([
      ['[Content_Types].xml', head + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
      ['_rels/.rels', head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
      ['word/document.xml', head + '<w:document xmlns:w="' + W + '"><w:body>' + body + '</w:body></w:document>']
    ]) };
  }
  // iPhone и iPad: скачивание из приложения на экране «Домой» ненадёжно, отдаём файл через «Поделиться» (Файлы, Word, Telegram).
  var IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function save(blob, name) {
    var file = IOS && window.File && new File([blob], name, { type: blob.type });
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      var share = function () { return navigator.share({ files: [file] }); };
      return share().catch(function (e) {
        if (e.name === 'AbortError') return;
        // Документ собирался дольше, чем iOS ждёт после нажатия: просим нажать ещё раз.
        UI.dialog({ text: 'Файл «' + name + '» готов', ok: 'Сохранить файл', cancel: 'Закрыть' }).then(function (ok) { if (ok) share().catch(function () {}); });
      });
    }
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }
  function savePlan(y0, unit) {
    var r = planDocx(y0, unit);
    if (!r.count) return UI.toast('За ' + y0 + '/' + (y0 + 1) + ' учебный год мероприятий нет.');
    save(r.blob, 'Годовой план' + (unit === 'all' ? '' : ' ' + Report.who(unit)) + ' ' + y0 + '-' + (y0 + 1) + '.docx');
    UI.toast('Скачан план: ' + r.count + ' ' + UI.plural(r.count, 'мероприятие', 'мероприятия', 'мероприятий'));
  }
  function exportPlan() {
    var n = new Date(), y = n.getMonth() >= 7 ? n.getFullYear() : n.getFullYear() - 1, d = document.createElement('dialog');
    d.className = 'dlg';
    d.innerHTML = '<p class="dt">Годовой план</p><form class="form" style="padding:0"><label class="f">Чей план<select class="inp" name="u"><option value="all">Весь студсовет</option>' +
      Units.all.filter(function (u) { return u.id !== 'lead'; }).map(function (u) { return '<option value="' + u.id + '">' + esc(u.name) + '</option>'; }).join('') +
      '</select></label><label class="f">Учебный год<select class="inp" name="y">' + [y + 1, y, y - 1].map(function (v) { return '<option value="' + v + '"' + (v === y ? ' selected' : '') + '>' + v + '/' + (v + 1) + '</option>'; }).join('') +
      '</select></label></form><div class="da"><button class="btn ghost sm" data-a="0">Отмена</button><button class="btn sm" data-a="1">Скачать</button></div>';
    document.body.appendChild(d);
    function close() { if (d.open) d.close(); d.remove(); }
    d.addEventListener('cancel', function (e) { e.preventDefault(); close(); });
    d.addEventListener('click', function (e) {
      var b = e.target.closest('[data-a]'); if (!b) { if (e.target === d) close(); return; }
      var f = d.querySelector('form'), u = f.u.value, yy = +f.y.value; close();
      if (b.dataset.a !== '1') return;
      // Прошедшая часть года на телефоне не лежит — сначала догружаем весь учебный год.
      if (!(window.Cloud && Cloud.fetch)) return savePlan(yy, u);
      UI.toast('Собираем план…');
      Cloud.fetch('events', 'y:' + yy, function (db) { return db.collection('events').where('date', '>=', new Date(yy, 8, 1).toISOString()).where('date', '<', new Date(yy + 1, 8, 1).toISOString()); })
        .then(function () { savePlan(yy, u); }, function () { UI.toast('Нет связи — план собран из того, что есть на телефоне.'); savePlan(yy, u); });
    });
    d.showModal();
  }

  window.Plan = { recognizeFunc: recognizeFunc, save: save, unzipAll: unzipAll, zip: zip, planDocx: planDocx, exportPlan: exportPlan, recognize: recognize, tablesFrom: tablesFrom, unzipFile: unzipFile, parseDate: parseDate };
})();
