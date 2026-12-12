/* HCI exam: shows a corrected copy (student page and teacher dashboard).
   No exam content in this file: the questions and the key come from the server,
   and only once the teacher has published the corrections. */
(function () {
  'use strict';

  var CSS = [
    '.hcc{font:15px/1.5 "Segoe UI",Roboto,Arial,sans-serif;color:#14231c;-webkit-user-select:text;user-select:text}',
    '.hcc *{box-sizing:border-box}',
    '.hcc h2{font-size:19px;margin:22px 0 10px;padding:6px 12px;background:#14231c;color:#fff;border-radius:8px}',
    '.hcc h3{font-size:16px;margin:16px 0 8px}',
    '.hcc .head{display:flex;justify-content:space-between;gap:16px;align-items:flex-start;border-bottom:2px solid #14231c;padding-bottom:10px;margin-bottom:6px}',
    '.hcc .ttl{font-size:20px;font-weight:800}.hcc .sub{color:#4f6158;font-size:14px}',
    '.hcc .who{margin-top:6px;font-size:15px}.hcc .who b{font-size:16px}',
    '.hcc .meta{color:#4f6158;font-size:13px;margin-top:2px}',
    '.hcc .mk{text-align:right;flex:none}',
    '.hcc .mark{font:800 38px/1.1 Consolas,"Courier New",monospace;color:#1f7a4d}.hcc .mark small{font-size:20px;color:#4f6158}',
    '.hcc .pps{display:flex;gap:6px;justify-content:flex-end;flex-wrap:wrap;margin-top:4px}',
    '.hcc .pp{background:#dcebe1;color:#14231c;border-radius:99px;padding:1px 10px;font-weight:700;font-size:13px;white-space:nowrap}',
    '.hcc .intro{color:#4f6158;font-size:14px;margin:0 0 10px}',
    '.hcc .item{border:1px solid #c9d8cf;border-radius:12px;padding:12px 14px;margin:0 0 12px;break-inside:avoid;page-break-inside:avoid;background:#fff}',
    '.hcc .ih{display:flex;align-items:center;gap:8px;font-weight:800;margin-bottom:6px;flex-wrap:wrap}',
    '.hcc .num{display:inline-grid;place-items:center;min-width:26px;height:26px;border-radius:50%;background:#d1242f;color:#fff;font-size:13px;padding:0 4px}',
    '.hcc .num.g{background:#14231c}',
    '.hcc .tagS{background:#fbefd2;color:#7a5200;border-radius:99px;padding:1px 9px;font-size:12px}',
    '.hcc .pts{margin-left:auto;border-radius:99px;padding:1px 10px;font-weight:800;font-size:13px;white-space:nowrap}',
    '.hcc .pts.full{background:#dcebe1;color:#1f7a4d}.hcc .pts.part{background:#fbefd2;color:#7a5200}.hcc .pts.zero{background:#fbe3e0;color:#b3261e}',
    '.hcc .txt{margin:4px 0 8px}.hcc .qq{font-weight:700}.hcc .qq b{text-decoration:underline}',
    '.hcc .lab{font-weight:800;color:#4f6158;font-size:13px;margin:10px 0 4px}',
    '.hcc .line{margin:3px 0}',
    '.hcc .ok{color:#1f7a4d;font-weight:800}.hcc .ko{color:#b3261e;font-weight:800}.hcc .half{color:#9a6700;font-weight:800}.hcc .na{color:#4f6158;font-weight:700}',
    '.hcc .o{display:flex;gap:10px;align-items:flex-start;border:1.5px solid #c9d8cf;border-radius:10px;padding:6px 10px;margin:5px 0}',
    '.hcc .o .l{flex:none;width:24px;height:24px;border-radius:50%;border:2px solid #9fb4a8;display:grid;place-items:center;font-weight:800;font-size:12px;color:#4f6158;background:#fff}',
    '.hcc .o.box .l{border-radius:6px}',
    '.hcc .o .b{flex:1}.hcc .o .w{display:block;color:#4f6158;font-size:13px;margin-top:2px}',
    '.hcc .o .tg{flex:none;font-size:12px;font-weight:800;white-space:nowrap;padding-top:2px}',
    '.hcc .o.good{border-color:#1f7a4d;background:#eef7f1}.hcc .o.good .l{background:#1f7a4d;border-color:#1f7a4d;color:#fff}',
    '.hcc .o.bad{border-color:#b3261e;background:#fdf0ee}.hcc .o.bad .l{background:#b3261e;border-color:#b3261e;color:#fff}',
    '.hcc .o.miss{border-color:#c98a12;border-style:dashed;background:#fffaf0}.hcc .o.miss .l{border-color:#c98a12;color:#9a6700}',
    '.hcc .o.right{border-color:#1f7a4d}.hcc .o.right .l{border-color:#1f7a4d;color:#1f7a4d}',
    '.hcc .ex{background:#f2f5f1;border-left:4px solid #1f7a4d;border-radius:8px;padding:8px 12px;margin-top:10px;font-size:14px}',
    '.hcc .tch{background:#eef3ff;border-left:4px solid #3b5bdb;border-radius:8px;padding:6px 12px;margin-top:8px;font-size:13px}',
    '.hcc .st{font-size:16px;margin:4px 0 8px;line-height:1.9}',
    '.hcc .sp{border:1.5px solid #c9d8cf;border-radius:6px;padding:1px 5px;white-space:normal}',
    '.hcc .sp i{font-style:normal;font-weight:800;color:#4f6158;font-size:12px;margin-right:3px}',
    '.hcc .sp.err{border-color:#b3261e;background:#fbe3e0}',
    '.hcc .sp.pick{outline:2px dashed #9a6700;outline-offset:1px}',
    '.hcc .kv{display:grid;grid-template-columns:170px 1fr;gap:4px 12px;margin:6px 0}.hcc .kv>b{color:#4f6158;font-size:14px}',
    '.hcc .typed{font-family:Consolas,"Courier New",monospace;background:#f2f5f1;border-radius:5px;padding:0 6px}',
    '.hcc .calc{color:#4f6158;font-size:13px;margin-top:4px}',
    '.hcc .scr{display:flex;gap:14px;flex-wrap:wrap;align-items:flex-start;margin:6px 0 14px}',
    '.hcc .scr .one{zoom:.78}.hcc .scr .cap{font-weight:800;font-size:14px;margin:0 0 4px}.hcc .scr .nt{color:#4f6158;font-size:12px;margin:0 0 6px}',
    '.hcc .ctx{background:#f2f5f1;border-radius:10px;padding:10px 14px;margin:6px 0 10px;font-size:14px}',
    '.hcc details{margin:6px 0 12px}.hcc summary{cursor:pointer;font-weight:800;color:#1f7a4d}',
    '.hcc .crit{columns:2;font-size:13px;margin:6px 0}.hcc .crit div{break-inside:avoid;margin:0 0 6px}',
    '.hcc .key td,.hcc .key th{border:1px solid #c9d8cf;padding:4px 8px;text-align:left;vertical-align:top;font-size:13px}',
    '.hcc .key{border-collapse:collapse;width:100%;margin:6px 0 14px}.hcc .key th{background:#f2f5f1}',
    '@media(max-width:640px){.hcc .head{flex-direction:column}.hcc .mk{text-align:left}.hcc .pps{justify-content:flex-start}',
    '.hcc .kv{grid-template-columns:1fr}.hcc .crit{columns:1}.hcc .scr .one{zoom:.9}}',
    '@media print{.hcc .item{border-color:#9fb4a8}.hcc h2{background:none;color:#14231c;border-bottom:2px solid #14231c;border-radius:0;padding:4px 0}',
    '.hcc .noprint{display:none!important}.hcc .copy+.copy{break-before:page;page-break-before:always}.hcc .scr .one{zoom:.6}}'
  ].join('\n');

  function injectCss() {
    if (document.getElementById('hcc-css')) return;
    var s = document.createElement('style');
    s.id = 'hcc-css'; s.textContent = CSS;
    document.head.appendChild(s);
  }

  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmt(x) {
    if (x === null || x === undefined || x === '') return '–';
    var n = Math.round(Number(x) * 100) / 100;
    return String(n);
  }
  var LET = 'ABCDEFGHIJ';

  /* "[[a|Develop]] is the ..." -> spans; marks: {err:'c', pick:'b'} */
  function parse(text) {
    var out = [], re = /\[\[([a-z])\|([^\]]*)\]\]/g, last = 0, m;
    text = String(text || '');
    while ((m = re.exec(text))) {
      if (m.index > last) out.push({ t: text.slice(last, m.index) });
      out.push({ s: m[1], t: m[2] });
      last = re.lastIndex;
    }
    if (last < text.length) out.push({ t: text.slice(last) });
    return out;
  }
  function statement(text, marks) {
    marks = marks || {};
    return parse(text).map(function (p) {
      if (!p.s) return esc(p.t);
      var c = 'sp' + (marks.err === p.s ? ' err' : '') + (marks.pick === p.s ? ' pick' : '');
      return '<span class="' + c + '" data-s="' + p.s + '"><i>(' + p.s + ')</i>' + esc(p.t) + '</span>';
    }).join('');
  }
  function spots(text) { return parse(text).filter(function (p) { return p.s; }).map(function (p) { return p.s; }); }

  function critMap(bank) {
    var m = {};
    (bank.criteria || []).forEach(function (c) {
      (c.subs || []).forEach(function (s) { m[s[0]] = { code: s[0], name: s[1], short: s[2] || s[1], main: c.name, n: c.n }; });
    });
    return m;
  }
  function critLabel(cm, code) {
    var c = cm[code];
    if (!c) return esc(code || '–');
    return esc(code + ' ' + c.name) + (c.main && c.name.indexOf(c.main) !== 0 ? ' <span class="na">(' + esc(c.main) + ')</span>' : '');
  }
  function pill(r) {
    if (!r) return '';
    var c = r.pts >= r.max - 1e-9 ? 'full' : (r.pts > 0 ? 'part' : 'zero');
    return '<span class="pts ' + c + '">' + fmt(r.pts) + ' / ' + fmt(r.max) + '</span>';
  }
  function identity(bank) {
    var v = { order: {}, opt: {} };
    bank.parts.forEach(function (p) {
      v.order[p.id] = p.items.map(function (it) { return it.id; });
      p.items.forEach(function (it) {
        var n = p.type === 'bs' ? it.fix.options.length : (p.type === 'mc' ? it.options.length : 0);
        if (n) { v.opt[it.id] = []; for (var i = 0; i < n; i++) v.opt[it.id].push(i); }
      });
    });
    return v;
  }
  function screenTitle(bank, id) {
    var s = ((bank.case || {}).screens || []).filter(function (x) { return x.id === id; })[0];
    return s ? s.title.split('·')[0].trim() : id;
  }

  /* The case and its screens (trusted HTML written by the teacher). */
  function screensHtml(bank) {
    var c = bank.case || {}, h = '';
    if (c.context) h += '<div class="ctx">' + c.context + '</div>';
    h += '<div class="scr">';
    (c.screens || []).forEach(function (s) {
      h += '<div><p class="cap">' + esc(s.title) + '</p>' + (s.note ? '<p class="nt">' + esc(s.note) + '</p>' : '') +
        '<div class="one">' + s.html + '</div></div>';
    });
    return h + '</div>';
  }

  function teacherNote(r) {
    if (!r || r.by !== 'teacher') return '';
    return '<div class="tch">Teacher\'s decision: <b>' + fmt(r.pts) + '</b> (automatic mark: ' + fmt(r.auto) + ').</div>';
  }

  /* ---------- Part 1: one defect ---------- */
  function bsItem(it, n, a, r, order, cm, bank) {
    a = a || {}; r = r || { pts: 0, max: it.points, crit: { v: 'none' }, fix: { v: 'none' } };
    var scr = (it.screens && it.screens.length > 1) ? it.screens.map(function (x) { return screenTitle(bank, x); }).join(', ') : screenTitle(bank, it.screen);
    var h = '<div class="item"><div class="ih"><span class="num">' + esc(it.marker) + '</span>Defect ' + esc(it.marker) +
      ' <span class="tagS">' + esc(scr) + '</span>' + pill(r) + '</div>';
    h += '<div class="txt">' + esc(it.text) + '</div>';
    // (a) criterion
    h += '<div class="lab">(a) Elementary criterion · ' + fmt(r.crit.pts || 0) + ' / ' + fmt(it.critPoints) + '</div>';
    if (!a.c) h += '<div class="line"><span class="na">No answer.</span> Expected: <b>' + critLabel(cm, it.criterion) + '</b></div>';
    else if (r.crit.v === 'right') h += '<div class="line"><span class="ok">✔</span> ' + critLabel(cm, a.c) + '</div>';
    else {
      var why = r.crit.v === 'main' ? '<span class="half">½ right main criterion</span>' : (r.crit.v === 'alt' ? '<span class="half">accepted in part</span>' : '<span class="ko">✘</span>');
      h += '<div class="line">' + why + ' Your answer: ' + critLabel(cm, a.c) + '</div>';
      h += '<div class="line"><span class="ok">✔</span> Expected: <b>' + critLabel(cm, it.criterion) + '</b></div>';
    }
    // (b) correction
    h += '<div class="lab">(b) Correction · ' + fmt(r.fix.pts || 0) + ' / ' + fmt(it.fixPoints) + '</div>';
    (order || []).forEach(function (k, i) {
      var mine = Number(a.f) === k && a.f !== undefined && a.f !== null && a.f !== '';
      var good = k === it.fix.answer;
      var cls = mine ? (good ? 'good' : 'bad') : (good ? 'right' : '');
      var tg = mine ? (good ? '<span class="ok">✔ your answer</span>' : '<span class="ko">✘ your answer</span>') : (good ? '<span class="ok">correct answer</span>' : '');
      h += '<div class="o ' + cls + '"><span class="l">' + LET[i] + '</span><span class="b">' + esc(it.fix.options[k]) + '</span><span class="tg">' + tg + '</span></div>';
    });
    if (a.f === undefined || a.f === null || a.f === '') h += '<div class="line"><span class="na">No correction chosen.</span></div>';
    if (it.explain) h += '<div class="ex">' + it.explain + '</div>';
    return h + teacherNote(r) + '</div>';
  }

  /* ---------- Part 2: one statement ---------- */
  var TXT = { right: '<span class="ok">✔ accepted</span>', wrong: '<span class="ko">✘ not accepted</span>',
    check: '<span class="half">? to be checked by the teacher</span>', none: '<span class="na">no correction written</span>' };

  function tfItem(it, n, a, r) {
    a = a || {}; r = r || { pts: 0, max: it.points, v: 'none' };
    var h = '<div class="item"><div class="ih"><span class="num g">' + n + '</span>Statement ' + n + pill(r) + '</div>';
    h += '<div class="st">' + statement(it.text, { err: it.answer === false ? it.spot : '', pick: a.v === false ? a.s : '' }) + '</div>';
    var ans = a.v === true ? 'True' : (a.v === false ? 'False' : '');
    var good = it.answer ? 'True' : 'False';
    h += '<div class="kv"><b>Your answer</b><span>' + (ans ? (ans === good ? '<span class="ok">✔</span> ' : '<span class="ko">✘</span> ') + ans : '<span class="na">No answer</span>') +
      (ans !== good ? ' &nbsp;→ the statement is <b>' + good.toLowerCase() + '</b>' : '') + '</span>';
    if (it.answer === false && a.v === false) {
      h += '<b>Wrong part</b><span>' + (a.s ? (a.s === it.spot ? '<span class="ok">✔</span> (' + esc(a.s) + ')' : '<span class="ko">✘</span> (' + esc(a.s) + ') &nbsp;→ the error is in <b>(' + esc(it.spot) + ')</b>') : '<span class="na">not given</span> &nbsp;→ the error is in <b>(' + esc(it.spot) + ')</b>') + '</span>';
      h += '<b>Your correction</b><span>' + (a.t ? '<span class="typed">' + esc(a.t) + '</span> ' : '') +
        (a.s === it.spot ? (TXT[r.text] || '') : (a.t ? '<span class="na">not counted (wrong part)</span>' : TXT.none)) + '</span>';
    }
    if (it.answer === false) h += '<b>Correct statement</b><span>' + (it.correct || esc(it.expected || '')) + '</span>';
    h += '</div>';
    if (it.explain) h += '<div class="ex">' + it.explain + '</div>';
    return h + teacherNote(r) + '</div>';
  }

  /* ---------- Part 3: one question ---------- */
  function mcItem(it, n, a, r, order) {
    var sel = Array.isArray(a) ? a.map(Number) : [];
    r = r || { pts: 0, max: it.points };
    var h = '<div class="item"><div class="ih"><span class="num g">' + n + '</span>Question ' + n + pill(r) + '</div>';
    h += '<div class="txt qq">' + it.text + '</div>';
    (order || []).forEach(function (k, i) {
      var mine = sel.indexOf(k) >= 0, good = it.answer.indexOf(k) >= 0;
      var cls = 'box ' + (mine ? (good ? 'good' : 'bad') : (good ? 'miss' : ''));
      var tg = mine ? (good ? '<span class="ok">✔ ticked, correct</span>' : '<span class="ko">✘ ticked, wrong</span>') :
        (good ? '<span class="half">missed: correct</span>' : '');
      h += '<div class="o ' + cls + '"><span class="l">' + (mine ? '✓' : LET[i]) + '</span><span class="b">' + LET[i] + '. ' + esc(it.options[k]) +
        (it.why && it.why[k] ? '<span class="w">' + esc(it.why[k]) + '</span>' : '') + '</span><span class="tg">' + tg + '</span></div>';
    });
    if (r.K !== undefined) {
      h += '<div class="calc">' + fmt(it.points) + ' × (' + r.C + ' correct ticked ÷ ' + r.K + ' − ' + r.W + ' wrong ticked ÷ ' + r.Wn + ')' +
        (r.raw < 0 ? ' is below 0, so 0' : '') + ' = <b>' + fmt(r.by === 'teacher' ? r.auto : r.pts) + '</b></div>';
    }
    if (!sel.length) h += '<div class="line"><span class="na">No box ticked.</span></div>';
    if (it.explain) h += '<div class="ex">' + it.explain + '</div>';
    return h + teacherNote(r) + '</div>';
  }

  /* ---------- a whole copy ---------- */
  function render(d, o) {
    o = o || {};
    var b = d.bank, v = d.view || identity(b), A = d.answers || {}, M = d.marks || { items: {}, parts: {} };
    var st = d.student || {}, ex = d.exam || {}, cm = critMap(b);
    var h = '<div class="copy"><div class="head"><div>';
    h += '<div class="ttl">' + esc(ex.title || b.title) + '</div>';
    h += '<div class="sub">' + esc([b.module, b.level, b.year, b.subject ? 'Subject ' + b.subject : ''].filter(Boolean).join(' · ')) + '</div>';
    h += '<div class="who"><b>' + esc(st.name) + '</b> · ' + esc(st.matricule) + ' · ' + esc(st.group) + (st.source === 'paper' ? ' · paper copy' : '') + '</div>';
    var meta = [];
    if (st.submittedAt) meta.push('Sent ' + new Date(st.submittedAt).toLocaleString('en-GB'));
    if (o.teacher && st.reason) meta.push(st.reason);
    if (o.teacher && st.warnings) meta.push(st.warnings + ' warning(s)');
    if (meta.length) h += '<div class="meta">' + esc(meta.join(' · ')) + '</div>';
    h += '</div><div class="mk"><div class="mark">' + fmt(M.mark) + '<small> / ' + fmt(M.outOf || b.total || 20) + '</small></div><div class="pps">';
    b.parts.forEach(function (p) {
      var pm = M.parts[p.id] || {};
      h += '<span class="pp">' + esc(p.title.split('·')[0].trim()) + ': ' + fmt(pm.pts) + ' / ' + fmt(pm.max) + '</span>';
    });
    h += '</div></div></div>';

    b.parts.forEach(function (p) {
      h += '<h2>' + esc(p.title) + ' · ' + fmt((M.parts[p.id] || {}).pts) + ' / ' + fmt((M.parts[p.id] || {}).max) + '</h2>';
      var byId = {}; p.items.forEach(function (it) { byId[it.id] = it; });
      if (p.type === 'bs' && o.screens !== false) {
        h += o.teacher ? '<details class="noprint"><summary>The case and its screens</summary>' + screensHtml(b) + '</details>'
          : '<details open><summary>The case and its screens</summary>' + screensHtml(b) + '</details>';
      }
      var ids = (v.order && v.order[p.id]) || p.items.map(function (it) { return it.id; });
      ids.forEach(function (id, i) {
        var it = byId[id]; if (!it) return;
        var r = M.items[id], ord = (v.opt && v.opt[id]) || null;
        if (p.type === 'bs') h += bsItem(it, i + 1, A[id], r, ord || it.fix.options.map(function (x, k) { return k; }), cm, b);
        else if (p.type === 'tf') h += tfItem(it, i + 1, A[id], r);
        else h += mcItem(it, i + 1, A[id], r, ord || it.options.map(function (x, k) { return k; }));
      });
    });
    return h + '</div>';
  }

  /* ---------- the key, for the teacher ---------- */
  function key(b) {
    var cm = critMap(b), h = '<div class="copy"><div class="head"><div><div class="ttl">' + esc(b.title) + ' · Key</div><div class="sub">' +
      esc([b.module, b.level, b.year, b.subject ? 'Subject ' + b.subject : '', b.id].filter(Boolean).join(' · ')) + '</div></div></div>';
    b.parts.forEach(function (p) {
      h += '<h2>' + esc(p.title) + '</h2><table class="key"><tr><th>#</th><th>Answer</th><th>Why</th></tr>';
      p.items.forEach(function (it, i) {
        if (p.type === 'bs') {
          h += '<tr><td><b>' + esc(it.marker) + '</b></td><td>' + critLabel(cm, it.criterion) + '<br>Fix: <b>' + LET[it.fix.answer] + '</b> ' +
            esc(it.fix.options[it.fix.answer]) + '</td><td>' + (it.explain || '') + '</td></tr>';
        } else if (p.type === 'tf') {
          h += '<tr><td><b>' + (i + 1) + '</b></td><td>' + statement(it.text, { err: it.answer ? '' : it.spot }) + '<br><b>' + (it.answer ? 'TRUE' : 'FALSE · part (' + esc(it.spot) + ') → ' + esc(it.expected || '')) + '</b>' +
            (it.answer ? '' : '<br><span class="na">Accepted: ' + esc((it.accept || []).join('  ')) + '</span>') + '</td><td>' + (it.explain || '') + '</td></tr>';
        } else {
          h += '<tr><td><b>' + (i + 1) + '</b></td><td>' + it.text + '<br><b>' + it.answer.map(function (k) { return LET[k]; }).join(', ') + '</b>' +
            it.options.map(function (t, k) { return '<br>' + LET[k] + '. ' + (it.answer.indexOf(k) >= 0 ? '<span class="ok">✔</span> ' : '') + esc(t); }).join('') +
            '</td><td>' + (it.explain || '') + '</td></tr>';
        }
      });
      h += '</table>';
    });
    return h + '</div>';
  }

  window.HCICopy = { css: CSS, injectCss: injectCss, esc: esc, fmt: fmt, parse: parse, statement: statement, spots: spots,
    critMap: critMap, screens: screensHtml, render: render, key: key, identity: identity, LET: LET };
})();
