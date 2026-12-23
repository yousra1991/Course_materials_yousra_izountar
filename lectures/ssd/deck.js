/* SSD course decks – shared engine for every chapter.
   Keys: → ↓ Space PageDown = next · ← ↑ PageUp = back · Home / End · F full screen · N teacher notes
         O all slides · B black screen · P print (one slide per page) · H hand control (webcam).
   In the HTML: <section class="slide" data-part="Part name"> … </section>
   Code:  <script type="text/plain" data-code="xml|dtd|xpath|xquery|json|java|text" data-mark="2,4-5" data-size="s">…</script>
          ⟦ … ⟧ inside the code marks an error in red.
   Tree:  <script type="text/plain" data-tree="attrs text" data-h="420">xml…</script> draws the XML tree. */
(function () {
  'use strict';
  // Hand Board: a ✋ button drives the deck with the hand (webcam), see interactive_projector/app/js/pagehand.js
  if (document.currentScript) {
    const ph = document.createElement('script');
    ph.type = 'module';
    ph.src = new URL('../../interactive_projector/app/js/pagehand.js', document.currentScript.src).href;
    document.head.appendChild(ph);
  }
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  /* ---------------- syntax colouring ---------------- */
  function spans(cls, txt) { return txt.split('\n').map(p => p ? (cls ? '<span class="' + cls + '">' + esc(p) + '</span>' : esc(p)) : '').join('\n'); }
  function hlXml(src) {
    let out = '', i = 0;
    const re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<![A-Z][\s\S]*?>|<\/?[A-Za-z_][^<>]*?\/?>/g;
    let m;
    while ((m = re.exec(src))) {
      out += spans('', src.slice(i, m.index));
      const t = m[0];
      if (t.startsWith('<!--')) out += spans('cm', t);
      else if (t.startsWith('<![CDATA[')) out += spans('cd', t);
      else if (t.startsWith('<?')) out += spans('pi', t);
      else if (t.startsWith('<!')) out += hlDtd(t);
      else out += hlTag(t);
      i = m.index + t.length;
    }
    return out + spans('', src.slice(i));
  }
  function hlTag(t) {
    const m = t.match(/^(<\/?)([^\s/>]+)([\s\S]*?)(\/?>)$/);
    if (!m) return spans('', t);
    let attrs = '', j = 0; const a = m[3], re = /([^\s=]+)(\s*=\s*)("[^"]*"|'[^']*')/g; let x;
    while ((x = re.exec(a))) { attrs += spans('', a.slice(j, x.index)) + spans('an', x[1]) + spans('', x[2]) + spans('av', x[3]); j = x.index + x[0].length; }
    attrs += spans('', a.slice(j));
    return spans('t', m[1] + m[2]) + attrs + spans('t', m[4]);
  }
  function hlDtd(src) {
    let out = '', i = 0; const re = /<!--[\s\S]*?-->|<!(ELEMENT|ATTLIST|ENTITY|DOCTYPE|NOTATION)\b|#(PCDATA|REQUIRED|IMPLIED|FIXED)\b|\b(CDATA|IDREFS|IDREF|ID|NMTOKENS?|EMPTY|ANY|SYSTEM|PUBLIC|NDATA)\b|"[^"]*"|'[^']*'|%[\w.-]+;|&[\w.#-]+;/g; let m;
    while ((m = re.exec(src))) {
      out += spans('', src.slice(i, m.index)); const t = m[0];
      out += spans(t.startsWith('<!--') ? 'cm' : t.startsWith('<!') ? 'kw' : t.startsWith('#') ? 'k' : /^["']/.test(t) ? 'st' : /^[%&]/.test(t) ? 'cd' : 'fn', t);
      i = m.index + t.length;
    }
    return out + spans('', src.slice(i));
  }
  const KW = /^(for|let|where|order|by|group|return|in|if|then|else|and|or|div|mod|idiv|some|every|satisfies|ascending|descending|at|as|declare|function|variable|namespace|element|attribute|text|to|instance|of|union|intersect|except|eq|ne|lt|le|gt|ge|is|count|stable|empty|greatest|least|public|class|static|void|new|import|private|extends|implements|throws|try|catch|null|true|false|int|String|boolean|while|do|switch|case|default|break)$/;
  function hlQuery(src, lang) {
    let out = '', i = 0; let m;
    const re = /\(:[\s\S]*?:\)|\/\/[^\n]*|\/\*[\s\S]*?\*\/|"[^"]*"|'[^']*'|\$[\w.-]+|<\/?[A-Za-z_][\w.:-]*[^<>{}]*?\/?>|\b\d+(\.\d+)?\b|[A-Za-z_][\w.:-]*(?=\s*\()|[A-Za-z_][\w-]*/g;
    while ((m = re.exec(src))) {
      let t = m[0];
      if (lang !== 'java' && t.startsWith('//')) { t = '//'; re.lastIndex = m.index + 2; }
      out += spans('', src.slice(i, m.index));
      if (t.startsWith('(:') || (lang === 'java' && (t.startsWith('//') || t.startsWith('/*')))) out += spans('cm', t);
      else if (t === '//' || t.startsWith('/*')) out += spans('', t);
      else if (/^["']/.test(t)) out += spans('st', t);
      else if (t.startsWith('$')) out += spans('k', t);
      else if (t.startsWith('<')) out += lang === 'java' ? spans('', t) : hlTag(t);
      else if (/^\d/.test(t)) out += spans('nu', t);
      else if (/\s*\($/.test(src.slice(m.index + t.length, m.index + t.length + 1)) || src.charAt(m.index + t.length) === '(') out += spans(KW.test(t) && lang === 'java' ? 'kw' : 'fn', t);
      else out += spans(KW.test(t) ? 'kw' : '', t);
      i = m.index + t.length; re.lastIndex = i;
    }
    return out + spans('', src.slice(i));
  }
  function hlJson(src) {
    let out = '', i = 0, m; const re = /"(?:[^"\\]|\\.)*"(\s*:)?|-?\b\d+(\.\d+)?([eE][+-]?\d+)?\b|\b(true|false|null)\b/g;
    while ((m = re.exec(src))) {
      out += spans('', src.slice(i, m.index)); const t = m[0];
      if (m[1]) out += spans('an', t.slice(0, t.length - m[1].length)) + spans('', m[1]);
      else out += spans(t.startsWith('"') ? 'st' : /^(true|false|null)$/.test(t) ? 'kw' : 'nu', t);
      i = m.index + t.length;
    }
    return out + spans('', src.slice(i));
  }
  function highlight(src, lang) {
    if (lang === 'xml' || lang === 'html' || lang === 'xsd' || lang === 'xslt') return hlXml(src);
    if (lang === 'dtd') return hlDtd(src);
    if (lang === 'json') return hlJson(src);
    if (lang === 'xpath' || lang === 'xquery' || lang === 'java') return hlQuery(src, lang);
    return esc(src);
  }
  function dedent(s) {
    s = s.replace(/^\n+|\s+$/g, '');
    const ind = Math.min.apply(null, s.split('\n').filter(l => l.trim()).map(l => l.match(/^ */)[0].length));
    return s.split('\n').map(l => l.slice(ind)).join('\n');
  }
  function marks(spec) { const o = {}; String(spec || '').split(',').forEach(p => { const r = p.split('-').map(Number); if (!r[0]) return; for (let k = r[0]; k <= (r[1] || r[0]); k++) o[k] = 1; }); return o; }
  function buildCode(sc) {
    const lang = sc.dataset.code, src = dedent(sc.textContent), mk = marks(sc.dataset.mark);
    let html = highlight(src, lang).replace(/⟦/g, '<span class="er">').replace(/⟧/g, '</span>');
    html = html.replace(/[\u0600-\u06FF](?:[\u0600-\u06FF ]*[\u0600-\u06FF])?/g, m => '<span class="ar">' + m + '</span>');
    html = html.split('\n').map((l, k) => '<span class="ln' + (mk[k + 1] ? ' hl' : '') + '">' + (l || ' ') + '</span>').join('');
    const pre = document.createElement('pre');
    pre.className = 'code' + (sc.dataset.size ? ' ' + sc.dataset.size : '');
    if (sc.dataset.style) pre.setAttribute('style', sc.dataset.style);
    pre.innerHTML = html;
    sc.replaceWith(pre);
  }

  /* ---------------- XML tree drawing ---------------- */
  function buildTree(sc) {
    const opt = sc.dataset.tree || '', withA = /attrs/.test(opt), withT = /text/.test(opt);
    const doc = new DOMParser().parseFromString(dedent(sc.textContent), 'application/xml');
    const root = doc.documentElement;
    if (!root || root.nodeName === 'parsererror' || doc.getElementsByTagName('parsererror').length) { sc.replaceWith(document.createTextNode('[tree: XML not well-formed]')); return; }
    const FS = 22, CW = FS * 0.62, H = 46, GAP = 18, ROW = 96;
    function mk(n) {
      if (n.nodeType === 1) {
        const kids = [];
        if (withA) Array.from(n.attributes).forEach(a => kids.push({ kind: 'a', label: '@' + a.name + (a.value.length < 14 ? '="' + a.value + '"' : ''), kids: [] }));
        Array.from(n.childNodes).forEach(c => {
          if (c.nodeType === 1) kids.push(mk(c));
          else if (withT && (c.nodeType === 3 || c.nodeType === 4) && c.nodeValue.trim()) { let v = c.nodeValue.trim().replace(/\s+/g, ' '); if (v.length > 18) v = v.slice(0, 16) + '…'; kids.push({ kind: 'x', label: '"' + v + '"', kids: [] }); }
        });
        return { kind: 'e', label: n.nodeName, kids };
      }
    }
    const t = mk(root);
    (function size(n) { n.w = Math.max(n.label.length * CW + 30, 60); n.kids.forEach(size); const sw = n.kids.reduce((s, k) => s + k.tw, 0) + GAP * Math.max(0, n.kids.length - 1); n.tw = Math.max(n.w, sw); })(t);
    let depth = 0;
    (function place(n, x, d) { depth = Math.max(depth, d); n.x = x + n.tw / 2; n.y = d * ROW + 6; let cx = x + (n.tw - (n.kids.reduce((s, k) => s + k.tw, 0) + GAP * Math.max(0, n.kids.length - 1))) / 2; n.kids.forEach(k => { place(k, cx, d + 1); cx += k.tw + GAP; }); })(t, 0, 0);
    const W = t.tw + 8, HT = depth * ROW + H + 12;
    let s = '';
    (function draw(n) {
      n.kids.forEach(k => { s += '<line x1="' + n.x + '" y1="' + (n.y + H) + '" x2="' + k.x + '" y2="' + k.y + '" stroke="#9fb6aa" stroke-width="2.5"/>'; draw(k); });
      const fill = n.kind === 'e' ? '#D5EEDF' : n.kind === 'a' ? '#FBEBC9' : '#D6E7F1', st = n.kind === 'e' ? '#1f7a4d' : n.kind === 'a' ? '#c08a1e' : '#0B4F72';
      s += '<rect x="' + (n.x - n.w / 2) + '" y="' + n.y + '" width="' + n.w + '" height="' + H + '" rx="' + (n.kind === 'a' ? 23 : 10) + '" fill="' + fill + '" stroke="' + st + '" stroke-width="2.5"' + (n.kind === 'x' ? ' stroke-dasharray="6 4"' : '') + '/>';
      s += '<text x="' + n.x + '" y="' + (n.y + H / 2 + 7) + '" text-anchor="middle" font-size="' + FS + '" fill="#10201A"' + (n.kind === 'e' ? ' font-weight="700"' : n.kind === 'x' ? ' font-style="italic"' : '') + '>' + esc(n.label) + '</text>';
    })(t);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '-4 0 ' + W + ' ' + HT); svg.setAttribute('class', 'xtree');
    const mh = Number(sc.dataset.h) || 420, mw = Number(sc.dataset.w) || 1430;
    const sc2 = Math.min(1, mh / HT, mw / W);
    svg.setAttribute('width', Math.round(W * sc2)); svg.setAttribute('height', Math.round(HT * sc2));
    svg.innerHTML = s;
    sc.replaceWith(svg);
  }

  /* ---------------- deck ---------------- */
  let slides = [], cur = 0, parts = [], black = false;
  const $ = id => document.getElementById(id);
  function title(sl) { const h = sl.querySelector('h1,h2'); return sl.dataset.title || (h ? h.textContent.replace(/\s+/g, ' ').trim() : 'Slide'); }
  function frags(sl) { return Array.from(sl.querySelectorAll('.frag')); }
  function fit() {
    const st = $('stage'), vw = window.innerWidth, vh = window.innerHeight - 46 - (window.SSD_RESERVE || 0);
    const s = Math.min(vw / 1640, vh / 930);
    st.style.transform = 'scale(' + s + ')';
  }
  function show(i, fromBack) {
    i = Math.max(0, Math.min(slides.length - 1, i));
    slides[cur].classList.remove('on'); cur = i; slides[cur].classList.add('on');
    frags(slides[cur]).forEach(f => f.classList.toggle('shown', !!fromBack));
    if (location.hash !== '#' + (cur + 1)) history.replaceState(null, '', '#' + (cur + 1));
    // progress line
    const p = slides[cur].dataset.partIndex | 0;
    parts.forEach((pt, k) => {
      pt.el.classList.toggle('on', k === p); pt.el.classList.toggle('done', k < p);
      const inPart = slides.filter(s => (s.dataset.partIndex | 0) === k), pos = inPart.indexOf(slides[cur]);
      pt.el.querySelector('i').style.width = k < p ? '100%' : k > p ? '0' : Math.round(100 * (pos + 1) / inPart.length) + '%';
    });
    renderNotes();
    if ($('ov') && !$('ov').hidden) buildOv();
    document.title = (document.body.dataset.short || 'SSD') + ' – ' + (cur + 1) + '/' + slides.length;
  }
  function next() { const h = frags(slides[cur]).filter(f => !f.classList.contains('shown')); if (h.length) h[0].classList.add('shown'); else if (cur < slides.length - 1) show(cur + 1); }
  function prev() { const s = frags(slides[cur]).filter(f => f.classList.contains('shown')); if (s.length) s[s.length - 1].classList.remove('shown'); else if (cur > 0) show(cur - 1, true); }
  function renderNotes() {
    const n = $('notes'); if (!n || n.hidden) return;
    const a = slides[cur].querySelector('.notes');
    n.innerHTML = '<h4>Teacher notes · slide ' + (cur + 1) + '</h4>' + (a ? a.innerHTML : '<p class="muted">No note for this slide.</p>');
  }
  function buildOv() {
    const o = $('ov');
    o.innerHTML = slides.map((s, k) => '<button data-k="' + k + '" class="' + (k === cur ? 'on' : '') + '"><b>' + (k + 1) + ' · ' + esc(s.dataset.part || '') + '</b>' + esc(title(s)) + '</button>').join('');
    o.querySelectorAll('button').forEach(b => { b.onclick = () => { o.hidden = true; show(Number(b.dataset.k)); }; });
  }
  function toggleFs() { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {}); }
  function init() {
    document.querySelectorAll('script[type="text/plain"][data-code]').forEach(buildCode);
    document.querySelectorAll('script[type="text/plain"][data-tree]').forEach(buildTree);
    const body = document.body;
    slides = Array.from(document.querySelectorAll('#stage > .slide'));
    let pname = '', pi = -1;
    slides.forEach((s, k) => {
      if (k === 0) { s.dataset.partIndex = 0; pname = ''; return; }
      if (s.dataset.part && s.dataset.part !== pname) { pname = s.dataset.part; pi++; parts.push({ name: pname, first: k }); }
      s.dataset.part = pname; s.dataset.partIndex = pi < 0 ? 0 : pi + 1;
      if (!s.classList.contains('cover') && !s.querySelector('.foot')) {
        const f = document.createElement('div'); f.className = 'foot';
        const where = pi < 0 ? esc(body.dataset.short || '') : '<b>Part ' + (pi + 1) + '</b> · ' + esc(pname);
        f.innerHTML = '<span>Semi-structured data · ' + esc(body.dataset.chapter || '') + ' · ' + where + '</span><span>' + (k + 1) + ' / ' + slides.length + '</span>';
        s.appendChild(f);
      }
    });
    document.querySelectorAll('ol.plan').forEach(ol => {
      ol.innerHTML = parts.map((p, k) => { const ps = slides[p.first], h = ps.querySelector('h2'), d = ps.querySelector('p');
        return '<li data-k="' + p.first + '"><span class="no">' + (k + 1) + '</span><span><b>' + esc(h ? h.textContent : p.name) + '</b>' + (d ? '<small>' + esc(d.textContent) + '</small>' : '') + '</span></li>'; }).join('');
      ol.querySelectorAll('li').forEach(li => li.onclick = e => { e.stopPropagation(); show(+li.dataset.k); });
    });
    parts.unshift({ name: body.dataset.chapter || 'Cover', first: 0, home: true });
    const bar = document.createElement('nav'); bar.id = 'bar'; bar.setAttribute('aria-label', 'Chapter progress');
    parts.forEach((p, k) => { const d = document.createElement('div'); d.className = 'seg' + (p.home ? ' home' : ''); d.innerHTML = '<i></i><span>' + esc(p.name) + '</span>'; d.title = p.name; d.onclick = () => show(p.first); bar.appendChild(d); p.el = d; });
    document.body.prepend(bar);
    const notes = document.createElement('aside'); notes.id = 'notes'; notes.hidden = localStorage.getItem('ssd_notes') !== '1'; document.body.appendChild(notes);
    const ov = document.createElement('div'); ov.id = 'ov'; ov.hidden = true; document.body.appendChild(ov);
    const ctl = document.createElement('div'); ctl.id = 'ctl';
    ctl.innerHTML = '<button data-a="prev" title="Back (←)">◀</button><button data-a="next" title="Next (→)">▶</button><button data-a="ov" title="All slides (O)">▦</button><button data-a="notes" title="Teacher notes (N)">N</button><button data-a="fs" title="Full screen (F)">⛶</button><button data-a="print" title="Print / PDF (P)">⎙</button>';
    ctl.querySelectorAll('button').forEach(b => { b.onclick = e => { e.stopPropagation(); act(b.dataset.a); }; });
    bar.appendChild(ctl);
    window.addEventListener('resize', fit); fit();
    const h = parseInt(location.hash.slice(1), 10);
    slides[0].classList.add('on'); show(h > 0 ? h - 1 : 0);
    document.addEventListener('keydown', e => {
      const tg = e.target.tagName;
      if (tg === 'TEXTAREA' || tg === 'INPUT' || tg === 'SELECT') { if (e.key === 'Escape') e.target.blur(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key;
      if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'Enter'].includes(k)) { e.preventDefault(); next(); }
      else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(k)) { e.preventDefault(); prev(); }
      else if (k === 'Home') show(0); else if (k === 'End') show(slides.length - 1);
      else if (k === 'f' || k === 'F') toggleFs();
      else if (k === 'n' || k === 'N') act('notes');
      else if (k === 'o' || k === 'O') act('ov');
      else if (k === 'p' || k === 'P') act('print');
      else if (k === 'b' || k === 'B' || k === '.') { black = !black; $('stage').style.visibility = black ? 'hidden' : ''; }
      else if (k === 'Escape') { $('ov').hidden = true; }
    });
    let tx = null;
    document.addEventListener('touchstart', e => { tx = e.touches[0].clientX; }, { passive: true });
    document.addEventListener('touchend', e => { if (tx == null) return; const dx = e.changedTouches[0].clientX - tx; if (Math.abs(dx) > 60 && !/TEXTAREA|INPUT/.test(e.target.tagName)) (dx < 0 ? next : prev)(); tx = null; });
  }
  function act(a) {
    if (a === 'next') next(); else if (a === 'prev') prev(); else if (a === 'fs') toggleFs();
    else if (a === 'notes') { const n = $('notes'); n.hidden = !n.hidden; localStorage.setItem('ssd_notes', n.hidden ? '0' : '1'); renderNotes(); }
    else if (a === 'ov') { const o = $('ov'); o.hidden = !o.hidden; if (!o.hidden) buildOv(); }
    else if (a === 'print') window.print();
  }
  window.SSDDeck = { next, prev, show, fit, frags, get slide() { return slides[cur]; }, get cur() { return cur; }, get n() { return slides.length; } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
