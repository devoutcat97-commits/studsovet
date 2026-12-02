/* План и отчёт за месяц: заполнить → сдать → принять или вернуть → собрать общий документ.
   Бланки: assets/plan-template.docx и report-template.docx, метки {{WHO}}, {{MONTH}}, {{CHAIR}}, строка {{C0}}…
   Сдача — коллекция subs, документ <вид>-<ГГГГ-ММ>-<подразделение>; содержание берём из самих мероприятий. */
(function () {
  'use strict';

  var esc = UI.esc;
  var MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
  // «План работы …», «Отчёт о работе …» — родительный падеж, как в бланках.
  var WHO = { all: 'Студенческого совета', lead: 'Студенческого совета', project: 'Проектного отдела', career: 'Профориентационного отдела',
    pr: 'PR-отдела', law: 'Актива Юридического факультета', econ: 'Актива экономики', gmu: 'Актива ГМУ', media: 'Актива медиакоммуникаций', psy: 'Актива психологии' };
  var LEVELS = ['Среди студентов направления', 'Среди актива направления', 'Общеакадемическое', 'Городской', 'Региональный', 'Всероссийский'];
  var FORMATS = ['Организатор', 'Сорганизатор', 'Участник'];
  var DUE = 2; // сдать до 2-го числа
  var state = { kind: 'report', month: {}, unit: null, by: null };

  function x(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function who(id) { return WHO[id] || WHO.all; }
  // «Имя Фамилия» → «Фамилия И.»; если в плане уже было «Фамилия И.О.» — берём как есть, каждого с новой строки.
  function shortName(e) {
    if (e.responsible) return e.responsible.replace(/,\s*/g, '\n');
    var m = Store.get('members', e.ownerUid); if (!m) return '';
    var p = m.name.replace(/\s*\(.*?\)/g, '').trim().split(/\s+/);
    return p.length > 1 ? p[p.length - 1] + ' ' + p[0][0] + '.' : p[0];
  }
  function chair() {
    var own = Store.get('subs', 'sign'); if (own && own.text) return own.text;
    var c = Store.list('members').filter(function (m) { return m.status === 'active' && (m.positions || []).some(function (p) { return p.unitId === 'lead' && p.post === 'chair'; }); })[0];
    if (!c) return '';
    var p = c.name.replace(/\s*\(.*?\)/g, '').trim().split(/\s+/);
    return p.length > 1 ? p[0][0] + '. ' + p[p.length - 1] : p[0];
  }
  function unitTitle(id) { var u = Units.unit(id); return !u ? '' : u.id === 'lead' ? 'Студенческий совет' : u.id === 'law' ? 'Актив юридического факультета' : u.name; }
  // Кто сдаёт: все отделы и активы. Мероприятия руководства входят в общий документ сами.
  function senders() { return Units.all.filter(function (u) { return u.id !== 'lead'; }); }
  function units(me) { return senders().filter(function (u) { return Units.canBrief(me) || (me.heads || []).indexOf(u.id) >= 0; }); }
  function inMonth(month, unit) {
    var from = new Date(month.y, month.m, 1), to = new Date(month.y, month.m + 1, 1);
    return Store.list('events').filter(function (e) { var d = new Date(e.date); return d >= from && d < to && (unit === 'all' || e.unitId === unit); })
      .sort(function (a, b) { return new Date(a.date) - new Date(b.date); });
  }
  // В отчёт идёт только прошедшее: иначе будущее мероприятие попадало бы в него как «состоялось».
  function rowsOf(kind, month, unit) {
    var now = new Date();
    return inMonth(month, unit).filter(function (e) { return kind === 'plan' || new Date(e.date) < now; });
  }
  // Мероприятия старше двух месяцев на телефоне не лежат — догружаем выбранный месяц.
  function ensure(month) {
    if (!(window.Cloud && Cloud.fetch)) return Promise.resolve();
    var from = new Date(month.y, month.m, 1), to = new Date(month.y, month.m + 1, 1);
    if (to > new Date(Date.now() - 60 * 864e5)) return Promise.resolve();
    return Cloud.fetch('events', 'm:' + key(month), function (db) { return db.collection('events').where('date', '>=', from.toISOString()).where('date', '<', to.toISOString()); }).catch(function () {});
  }
  function dd(iso) { var d = new Date(iso); return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear() + ' г.'; }
  function key(month) { return month.y + '-' + String(month.m + 1).padStart(2, '0'); }
  function subId(kind, month, unit) { return kind + '-' + key(month) + '-' + unit; }
  function sub(kind, month, unit) { return Store.get('subs', subId(kind, month, unit)); }
  // Отпечаток содержания: по нему видно, что после сдачи или приёма что-то поменяли.
  function sig(kind, month, unit) {
    var t = JSON.stringify(rowsOf(kind, month, unit).map(function (e) {
      return [e.id, e.title, e.date, e.level || '', e.format || '', shortName(e)].concat(kind === 'report' ? [e.attendees || 0, e.link || '', e.summary || ''] : []);
    })), h = 0;
    for (var i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0;
    return String(h);
  }
  function status(kind, month, unit) { var s = sub(kind, month, unit); return s ? s.status : 'none'; }
  function missing(kind, month) { return senders().filter(function (u) { return status(kind, month, u.id) !== 'accepted'; }); }
  function late(kind, month) { return new Date() >= new Date(month.y, month.m + (kind === 'report' ? 1 : 0), DUE + 1); }

  function build(list, month, unit, kind) {
    return fetch('assets/' + kind + '-template.docx?v=' + (kind === 'plan' ? 1 : 2)).then(function (r) { if (!r.ok) throw new Error('Не загрузился шаблон.'); return r.arrayBuffer(); })
      .then(Plan.unzipAll).then(function (files) {
        var xml = new TextDecoder().decode(files['word/document.xml']);
        var row = /<w:tr[ >](?:(?!<w:tr[ >])[\s\S])*?\{\{C0\}\}[\s\S]*?<\/w:tr>/.exec(xml);
        if (!row) throw new Error('В шаблоне нет строки таблицы.');
        var br = function (s) { return x(s).replace(/\n/g, '</w:t><w:br/><w:t xml:space="preserve">'); };
        var rows = list.map(function (e, i) {
          // Бланк плана не меняем, но значения кладём под их заголовки: дата — под «Датой», объединение — под «Объединением».
          var c = kind === 'plan' ? [i + 1, dd(e.date), e.title, e.level || '', e.format || '', unitTitle(e.unitId), shortName(e)]
            : [i + 1, unitTitle(e.unitId), e.title, dd(e.date), e.level || '', e.format || '', e.attendees || '', shortName(e), e.link || ''];
          return row[0].replace(/\{\{C(\d)\}\}/g, function (_, k) { return br(c[+k]); });
        }).join('');
        // Замена функцией: в тексте может встретиться «$», а строка замены его искажает.
        xml = xml.replace(row[0], function () { return rows; });
        var para = /<w:p[ >](?:(?!<w:p[ >])[\s\S])*?\{\{DESC\}\}[\s\S]*?<\/w:p>/.exec(xml);
        if (para) {
          var text = list.map(function (e) {
            var t = (e.summary || '').trim(), d = dd(e.date);
            return para[0].replace('{{DESC}}', function () { return br(t ? (/^\d{1,2}\.\d{1,2}/.test(t) ? t : d + ' ' + t) : d + ' состоялось мероприятие «' + e.title + '».'); });
          }).join('') || para[0].replace('{{DESC}}', 'Мероприятий не проводилось.');
          xml = xml.replace(para[0], function () { return text; });
        }
        var put = function (k, v) { xml = xml.split('{{' + k + '}}').join(x(v)); };
        put('WHO', who(unit)); put('MONTH', MONTHS[month.m]); put('YEAR', month.y); put('CHAIR', chair());
        files['word/document.xml'] = new TextEncoder().encode(xml);
        return Plan.zip(Object.keys(files).map(function (n) { return [n, files[n]]; }));
      });
  }

  var TAG = { none: ['late', 'Не сдан'], sent: ['info', 'На проверке'], accepted: ['ok', 'Принят'], returned: ['gold', 'Возвращён'] };
  function tag(kind, month, unit) {
    var st = status(kind, month, unit), s = sub(kind, month, unit), t = st === 'none' && !late(kind, month) ? ['info', 'Ещё не сдан'] : TAG[st];
    return '<span class="tag ' + t[0] + '">' + t[1] + '</span>' + (s && s.sig && st !== 'returned' && s.sig !== sig(kind, month, unit) ? ' <span class="tag gold">Изменён после ' + (st === 'accepted' ? 'приёма' : 'сдачи') + '</span>' : '');
  }
  function write(kind, month, unit, patch) {
    var id = subId(kind, month, unit);
    Store.put('subs', Object.assign({}, Store.get('subs', id) || { kind: kind, month: key(month), unitId: unit }, { id: id, sig: sig(kind, month, unit) }, patch));
    if (window.Push) Push.notify('sub', id);
    App.show();
  }
  function send(kind, month, unit, me) { write(kind, month, unit, { status: 'sent', by: me.id, at: new Date().toISOString(), count: rowsOf(kind, month, unit).length, note: '', decidedBy: null, decidedAt: null }); }
  function decide(kind, month, unit, me, st, note) { write(kind, month, unit, { status: st, note: note || '', decidedBy: me.id, decidedAt: new Date().toISOString() }); }

  // Что мешает сдать; пустая строка — можно.
  function blocker(kind, month, unit) {
    var now = new Date(), list = rowsOf(kind, month, unit);
    if (kind === 'report') {
      if (new Date(month.y, month.m, 1) > now) return 'Месяц ещё не начался.';
      if (inMonth(month, unit).some(function (e) { return new Date(e.date) >= now; })) return 'В этом месяце ещё будут мероприятия — отчёт сдашь после них.';
      var n = list.filter(function (e) { return !e.attendees || !e.summary; }).length;
      if (n) return 'Заполни участников и описание: осталось ' + n + '.';
    }
    var k = list.filter(function (e) { return !e.level || !e.format; }).length;
    return k ? 'Заполни уровень и формат: осталось ' + k + '.' : '';
  }

  App.screen('report', {
    tab: 'events',
    render: function () {
      var me = App.me(), now = new Date(), top = Units.canBrief(me), us = units(me);
      var head = '<div class="bar"><button class="ib" data-go="events" aria-label="Назад"><svg class="i"><use href="#back"/></svg></button><h1>План и отчёт</h1></div>';
      var s = document.createElement('section'); s.className = 'screen on';
      if (!us.length) { s.innerHTML = head + UI.empty('down', 'Нет прав', 'Планы и отчёты ведут руководство, руководители отделов и главы активов.'); return s; }
      if (state.by !== me.id) state = { kind: state.kind, month: {}, unit: null, by: me.id };
      var kind = state.kind;
      if (!state.month[kind]) { var pm = new Date(now.getFullYear(), now.getMonth() - (kind === 'report' && now.getDate() < 25 ? 1 : 0), 1); state.month[kind] = { y: pm.getFullYear(), m: pm.getMonth() }; }
      var month = state.month[kind];
      ensure(month);
      if (!us.some(function (u) { return u.id === state.unit; }) && !(top && state.unit === 'all')) state.unit = top ? 'all' : us[0].id;
      var unit = state.unit, opts = '';
      for (var k = kind === 'plan' ? -11 : 0; k < 13; k++) {
        var d = new Date(now.getFullYear(), now.getMonth() - k, 1);
        opts += '<option value="' + d.getFullYear() + '-' + d.getMonth() + '"' + (d.getFullYear() === month.y && d.getMonth() === month.m ? ' selected' : '') + '>' + MONTHS[d.getMonth()][0].toUpperCase() + MONTHS[d.getMonth()].slice(1) + ' ' + d.getFullYear() + '</option>';
      }
      var due = new Date(month.y, month.m + (kind === 'report' ? 1 : 0), DUE), name = kind === 'plan' ? 'план' : 'отчёт';
      var html = head + '<div class="scroll"><div class="segm vsw" role="group" aria-label="Документ">' + [['plan', 'План'], ['report', 'Отчёт']].map(function (c) {
        return '<button data-k="' + c[0] + '" aria-pressed="' + (c[0] === kind) + '">' + c[1] + '</button>'; }).join('') + '</div>' +
        '<div class="form"><label class="f">Месяц<select class="inp" id="rm">' + opts + '</select></label>' +
        '<label class="f">Объединение<select class="inp" id="ru">' + (top ? '<option value="all"' + (unit === 'all' ? ' selected' : '') + '>Весь студсовет</option>' : '') +
        us.map(function (u) { return '<option value="' + u.id + '"' + (u.id === unit ? ' selected' : '') + '>' + esc(u.name) + '</option>'; }).join('') + '</select></label></div>';
      html += unit === 'all' ? allHtml() : unitHtml();
      s.innerHTML = html + '</div>';

      function eventsHtml(list, fallback) {
        return list.length ? '<div class="card">' + list.map(function (e) {
          var dis = Events.canEditEvent(me, e) ? '' : ' disabled';
          var inp = function (f, label, attrs) { return '<input class="inp" data-f="' + f + '" data-id="' + e.id + '" value="' + esc(e[f] || '') + '" placeholder="' + label + '" aria-label="' + label + ': ' + esc(e.title) + '" ' + (attrs || '') + dis + '>'; };
          return '<div class="row imp' + (full(e) ? '' : ' warn') + '"><span style="flex:1;min-width:0"><b>' + esc(e.title) + '</b><small>' + dd(e.date) + ' · ' + esc(shortName(e).replace(/\n/g, ', ')) + '</small><span class="impf">' +
            inp('level', 'Уровень', 'list="dl-level" maxlength="80"') + inp('format', 'Формат участия', 'list="dl-format" maxlength="80"') +
            inp('responsible', 'Ответственный: Иванов И.И.', 'maxlength="160"') +
            (kind === 'report' ? inp('attendees', 'Участников', 'type="number" min="0" inputmode="numeric"') + inp('link', 'Ссылка на публикацию', 'type="url" maxlength="400"') : '') + '</span>' +
            (kind === 'report' ? '<textarea class="inp" rows="3" maxlength="3000" data-f="summary" data-id="' + e.id + '" placeholder="Что прошло: кто выступал, что делали, итоги"' + dis + ' aria-label="Описание: ' + esc(e.title) + '">' + esc(e.summary || '') + '</textarea>' : '') + '</span></div>';
        }).join('') + '</div><p class="hint" style="margin:8px 18px 0">Жёлтым — заполнено не всё. Поля сохраняются сами.</p>' +
          '<datalist id="dl-level">' + LEVELS.map(function (v) { return '<option value="' + v + '">'; }).join('') + '</datalist><datalist id="dl-format">' + FORMATS.map(function (v) { return '<option value="' + v + '">'; }).join('') + '</datalist>' : fallback;
      }
      function allHtml() {
        var miss = missing(kind, month), total = senders().length, own = rowsOf(kind, month, 'lead'), why = blocker(kind, month, 'lead');
        return '<p class="group" style="margin-top:4px">Принято ' + (total - miss.length) + ' из ' + total + '</p><div class="card">' + senders().map(function (u) {
          var n = rowsOf(kind, month, u.id).length;
          return '<button class="row" data-u="' + u.id + '"><span class="udot big" style="--u:' + Units.color(u.id) + '"></span><span style="flex:1"><b>' + esc(u.name) + '</b><small>' + n + ' ' + UI.plural(n, 'мероприятие', 'мероприятия', 'мероприятий') + '</small><span style="display:block;margin-top:4px">' + tag(kind, month, u.id) + '</span></span><svg class="i"><use href="#next"/></svg></button>';
        }).join('') + '</div>' +
          (own.length ? '<p class="group">Мероприятия руководства · ' + own.length + '</p>' + eventsHtml(own, '') : '') +
          '<div class="card"><button class="row" id="rsign"><svg class="i"><use href="#user"/></svg><span style="flex:1"><b>Подпись в документах</b><small>' + esc(chair() || 'не указана') + '</small></span><svg class="i"><use href="#next"/></svg></button></div>' +
          '<div style="padding:14px;display:grid;gap:10px">' + (miss.length ? '<p class="hint">Общий ' + name + ' соберётся, когда приняты все. Осталось: ' + esc(miss.map(function (u) { return u.name; }).join(', ')) + '.</p>' : '') +
          '<p class="hint late" id="rwhy"' + (why ? '' : ' hidden') + '>' + esc(why ? 'Мероприятия руководства. ' + why : '') + '</p><button class="btn" id="rdl"' + (miss.length || why ? ' disabled' : '') + '>Скачать общий ' + name + ' (Word)</button></div>';
      }
      function unitHtml() {
        var list = rowsOf(kind, month, unit), sb = sub(kind, month, unit), st = status(kind, month, unit), why = blocker(kind, month, unit);
        var by = sb && Store.get('members', st === 'sent' ? sb.by : sb.decidedBy);
        return '<div class="card"><div style="margin-bottom:6px">' + tag(kind, month, unit) + '</div>' +
          (st === 'returned' && sb.note ? '<p style="font-size:15px;white-space:pre-wrap;margin-bottom:6px"><b>Замечание:</b> ' + esc(sb.note) + '</p>' : '') +
          '<small class="hint">' + (by ? (st === 'sent' ? 'Сдал(а) ' : st === 'accepted' ? 'Принял(а) ' : 'Вернул(а) ') + esc(by.name) + '. ' : '') + 'Срок сдачи — до ' + dd(due.toISOString()) + '</small></div>' +
          '<p class="group" style="margin-top:4px">Мероприятия · ' + list.length + '</p>' +
          eventsHtml(list, UI.empty('cal', 'Мероприятий нет', kind === 'plan' ? 'Создай мероприятие или загрузи план из Word. Если их и не будет, сдай пустой план.' : 'Если их и не было, сдай пустой отчёт.', true)) +
          '<div style="padding:14px;display:grid;gap:10px"><p class="hint late" id="rwhy"' + (why ? '' : ' hidden') + '>' + esc(why) + '</p>' +
          (top && st === 'sent' ? '<button class="btn" id="rok">Принять</button>' : '') +
          (top && (st === 'sent' || st === 'accepted') ? '<button class="btn ghost" id="rback">Вернуть с замечанием</button>' : '') +
          (!top || st !== 'sent' ? '<button class="btn' + (top ? ' ghost' : '') + '" id="rsend"' + (why ? ' disabled' : '') + '>' + (st === 'none' ? 'Сдать ' + name : 'Сдать заново') + (top ? ' за них' : '') + '</button>' : '') +
          '<button class="btn ghost" id="rdl">Скачать ' + name + ' (Word)</button></div>';
      }
      function full(e) { return !!(e.level && e.format && (kind === 'plan' || (e.attendees && e.summary))); }
      function on(q, fn) { var b = s.querySelector(q); if (b) b.addEventListener('click', fn); }

      s.querySelector('#rm').addEventListener('change', function () { var p = this.value.split('-'); state.month[kind] = { y: +p[0], m: +p[1] }; App.show(); });
      s.querySelector('#ru').addEventListener('change', function () { state.unit = this.value; App.show(); });
      s.addEventListener('click', function (e) {
        var kb = e.target.closest('[data-k]'), ub = e.target.closest('[data-u]');
        if (kb) { state.kind = kb.dataset.k; App.show(); }
        if (ub) { state.unit = ub.dataset.u; App.show(); }
      });
      s.addEventListener('change', function (e) {
        var t = e.target, id = t.dataset.id; if (!id) return;
        var ev = Store.get('events', id); if (!ev || !Events.canEditEvent(me, ev)) return;
        if (t.dataset.f === 'attendees') ev.attendees = t.value ? Math.max(0, parseInt(t.value, 10) || 0) : null;
        else ev[t.dataset.f] = t.value.trim().slice(0, t.dataset.f === 'summary' ? 3000 : 400);
        Store.put('events', ev);
        t.closest('.row').classList.toggle('warn', !full(ev));
        var p = s.querySelector('#rwhy'), all = unit === 'all', b = s.querySelector(all ? '#rdl' : '#rsend'), why = blocker(kind, month, all ? 'lead' : unit);
        if (p) { p.hidden = !why; p.textContent = why && all ? 'Мероприятия руководства. ' + why : why; } if (b) b.disabled = !!why || (all && missing(kind, month).length > 0);
      });
      on('#rsend', function () {
        if (blocker(kind, month, unit)) return App.show();
        var n = rowsOf(kind, month, unit).length;
        (n ? Promise.resolve(true) : UI.confirm('Мероприятий нет. Сдать пустой ' + name + '?', 'Сдать')).then(function (ok) { if (ok) { send(kind, month, unit, me); UI.toast('Сдано на проверку'); } });
      });
      on('#rok', function () {
        // Пока экран был открыт, сдачу мог решить кто-то другой.
        if (status(kind, month, unit) !== 'sent') { UI.toast('Статус уже изменился.'); return App.show(); }
        decide(kind, month, unit, me, 'accepted'); UI.toast('Принято');
      });
      on('#rback', function () {
        UI.dialog({ text: 'Что исправить?', area: 'Замечание увидит тот, кто сдавал', ok: 'Вернуть' }).then(function (t) { if (t) { decide(kind, month, unit, me, 'returned', t.slice(0, 1000)); UI.toast('Возвращено'); } });
      });
      on('#rsign', function () {
        UI.ask('Подпись председателя, например И.О. Фамилия', chair()).then(function (t) { if (t) { Store.put('subs', { id: 'sign', text: t.slice(0, 80) }); App.show(); } });
      });
      on('#rdl', function () {
        if (unit === 'all' && (missing(kind, month).length || blocker(kind, month, 'lead'))) { UI.toast('Готово ещё не всё.'); return App.show(); }
        var b = this, label = b.textContent; b.disabled = true; b.textContent = 'Собираем…';
        build(rowsOf(kind, month, unit), month, unit, kind).then(function (blob) {
          Plan.save(blob, (kind === 'plan' ? 'План ' : 'Отчёт ') + who(unit) + (kind === 'plan' ? ' на ' : ' за ') + MONTHS[month.m] + ' ' + month.y + '.docx');
          UI.toast('Скачано');
        }).catch(function (e) { UI.toast(e.message); }).then(function () { b.disabled = false; b.textContent = label; });
      });
      return s;
    }
  });

  window.Report = { build: build, who: who, unitTitle: unitTitle, missing: missing };
})();
