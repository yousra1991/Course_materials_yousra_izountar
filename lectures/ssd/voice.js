/* SSD course – voiced lecture (13 sessions).
   Opened with chapterN.html?w=K : loads voice/wKK.js (script + times) and voice/wKK/SS.mp3 (one file per slide).
   The voice explains, the pen writes on the board, the item being explained is highlighted,
   and the lecture stops for the activities (countdown).
   Everything on screen is a function of the audio time, so pause, back and seek always stay in step. */
(function () {
  'use strict';
  const W = parseInt(new URLSearchParams(location.search).get('w'), 10);
  const NS = 'http://www.w3.org/2000/svg';
  const $ = (s, r) => (r || document).querySelector(s);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const mmss = s => { s = Math.max(0, Math.round(s)); return (s >= 3600 ? Math.floor(s / 3600) + ':' + String(Math.floor(s / 60) % 60).padStart(2, '0') : Math.floor(s / 60)) + ':' + String(s % 60).padStart(2, '0'); };

  /* ---------- the board ---------- */
  const INK = { '': '#1b3a6b', t: '#14573a', r: '#c0271d', g: '#1f7a4d', c: '#3a2a6b' };
  const board = el('div', 'vboard'); let pen, svg;
  function parseTree(s) { // a(b,c(d))
    let i = 0;
    function node() { let n = ''; while (i < s.length && !'(,)'.includes(s[i])) n += s[i++]; const o = { n: n.trim(), k: [] }; if (s[i] === '(') { i++; do { o.k.push(node()); } while (s[i++] === ','); } return o; }
    return node();
  }
  const S = (tag, at, txt) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); if (txt != null) e.textContent = txt; return e; };
  /* builds one page of the board; returns the list of strokes {node, len, set(p) -> pen point} */
  function buildPage(ops) {
    svg.querySelectorAll('.pg').forEach(x => x.remove());
    const g = S('g', { class: 'pg' }); svg.appendChild(g);
    const sizes = { t: 74, '': 56, r: 56, g: 56, c: 48 }, trees = ops.filter(o => o.k === 'tree').length;
    let total = 0; ops.forEach(o => { total += o.k === 'tree' ? 0 : sizes[o.c || ''] * 1.36 + (o.c === 't' ? 26 : 0); });
    const room = 900 - 130 - (trees ? 330 * trees : 0), f = Math.min(trees ? 1 : 1.32, room / Math.max(1, total));
    let y = 78, x0 = 110; const out = [];
    ops.forEach(o => {
      if (o.k === 'tree') { const r = tree(g, parseTree(o.v), y + 40, Math.max(300, 860 - y - (total * f * (ops.slice(ops.indexOf(o) + 1).filter(q => q.k !== 'tree').length ? .35 : 0)))); y = r.y + 30; out.push(r.stroke); return; }
      const fs = sizes[o.c || ''] * f; y += fs * 1.12;
      const t = S('text', { x: x0 + (o.c === 'c' ? 40 : 0), y, 'font-size': fs, fill: INK[o.c || ''], class: 'pentext' + (o.c === 'c' ? ' code' : '') }, o.v);
      t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve'); g.appendChild(t);
      let w = t.getComputedTextLength(); const max = 1400;
      if (w > max) { t.setAttribute('font-size', fs * max / w); w = max; }
      const id = 'cp' + Math.random().toString(36).slice(2), cp = S('clipPath', { id }), r = S('rect', { x: 0, y: y - fs * 1.2, width: 0, height: fs * 1.8 }); cp.appendChild(r); g.appendChild(cp); t.setAttribute('clip-path', 'url(#' + id + ')');
      const bx = +t.getAttribute('x'), yy = y; let ul = null;
      if (o.c === 't') { ul = S('path', { d: `M${bx} ${y + 20} q${w / 3} -9 ${w / 2} 0 t${w / 2} -3`, class: 'penline', stroke: INK.g }); g.appendChild(ul); const L = ul.getTotalLength(); ul.setAttribute('stroke-dasharray', L); ul.dataset.l = L; y += 26 * f; }
      out.push({ len: o.v.length, set(p) {
        const q = ul ? Math.min(1, p / .8) : p; r.setAttribute('width', q <= 0 ? 0 : bx + w * q + (q >= 1 ? 40 : 0));
        if (ul) { const u = Math.max(0, (p - .8) / .2), L = +ul.dataset.l; ul.setAttribute('stroke-dashoffset', L * (1 - u)); if (u > 0) return [bx + w * u, yy + 20]; }
        const ph = q * o.v.length * 2.4; return [bx + w * q, yy - fs * (.22 + .26 * Math.sin(ph) + .08 * Math.sin(ph * 2.7))];
      } });
      y += fs * .24;
    });
    return out;
  }
  function tree(g, root, top, h) {
    const lv = []; (function walk(n, d) { n.d = d; (lv[d] = lv[d] || []).push(n); n.k.forEach(c => walk(c, d + 1)); })(root, 0);
    const leaves = []; (function lf(n) { if (!n.k.length) leaves.push(n); n.k.forEach(lf); })(root);
    const fs0 = 40, probe = S('text', { class: 'pentext', 'font-size': fs0 }); g.appendChild(probe);
    const width = s => { probe.textContent = s; return probe.getComputedTextLength(); };
    let need = 0; leaves.forEach(n => { n.w = width(n.n) + 56; need += n.w; });
    const sc = Math.min(1, 1420 / need), fs = Math.max(22, fs0 * sc); let x = 800 - Math.min(need, 1420) / 2 - (need < 900 ? leaves.length * 20 : 0); const extra = need < 900 ? 40 : 0;
    leaves.forEach(n => { n.x = x + n.w * sc / 2 + extra / 2; x += n.w * sc + extra; });
    (function pos(n) { n.k.forEach(pos); if (n.k.length) n.x = (n.k[0].x + n.k[n.k.length - 1].x) / 2; })(root);
    const gap = Math.min(165, (h - fs) / Math.max(1, lv.length - 1)); probe.remove();
    const seq = [];
    (function draw(n, par) {
      n.y = top + n.d * gap;
      if (par) { const p = S('path', { d: `M${par.x} ${par.y + 16} L${n.x} ${n.y - fs * .95}`, class: 'penline', stroke: '#7a8b9a' }); g.appendChild(p); const L = p.getTotalLength(); p.setAttribute('stroke-dasharray', L); seq.push({ w: 2, set(q) { p.setAttribute('stroke-dashoffset', L * (1 - q)); return [par.x + (n.x - par.x) * q, par.y + 16 + (n.y - fs * .95 - par.y - 16) * q]; } }); }
      const kind = n.n[0] === '@' ? INK.r : /^["“]/.test(n.n) ? INK.c : INK[''];
      const t = S('text', { x: n.x, y: n.y, 'text-anchor': 'middle', 'font-size': fs, fill: kind, class: 'pentext' }, n.n); g.appendChild(t);
      const w = t.getComputedTextLength(), id = 'cp' + Math.random().toString(36).slice(2), cp = S('clipPath', { id }), r = S('rect', { x: n.x - w / 2 - 6, y: n.y - fs * 1.2, width: 0, height: fs * 1.8 }); cp.appendChild(r); g.appendChild(cp); t.setAttribute('clip-path', 'url(#' + id + ')');
      seq.push({ w: Math.max(3, n.n.length), set(q) { r.setAttribute('width', q <= 0 ? 0 : w * q + (q >= 1 ? 24 : 6)); return [n.x - w / 2 + w * q, n.y - fs * (.22 + .24 * Math.sin(q * n.n.length * 2.4))]; } });
      n.k.forEach(c => draw(c, n));
    })(root, null);
    const tot = seq.reduce((a, b) => a + b.w, 0);
    return { y: top + (lv.length - 1) * gap, stroke: { len: tot, set(p) { let acc = 0, pt = null; seq.forEach(s => { const q = Math.max(0, Math.min(1, (p * tot - acc) / s.w)), z = s.set(q); if (q > 0 || !pt) pt = z; acc += s.w; }); return pt; } } };
  }

  /* ---------- lecture state ---------- */
  let data, slides, si = 0, T = 0, audio, playing = false, task = null, built = null, strokes = [], origs = new Map(), done = new Set(), before = [], total = 0, lastSpot = null, frame = 0;
  const ui = {};
  const cur = () => slides[si];
  function prepare() {
    slides = data.slides; let acc = 0;
    slides.forEach(s => {
      s.t0 = acc; const tasks = s.items.filter(i => i.k === 'task');
      acc += s.dur + tasks.reduce((a, t) => a + t.min * 60, 0);
      // the pages of the board: a page lives from its first line to '%-' (new page) or '%%' (close)
      s.pages = []; let pg = null;
      s.items.forEach(i => {
        if (i.k === 'pen' || i.k === 'tree') { if (!pg) { pg = { from: i.at, to: Infinity, ops: [] }; s.pages.push(pg); } pg.ops.push(i); }
        else if ((i.k === 'wipe' || i.k === 'close') && pg) { pg.to = i.at; pg = null; }
      });
    });
    total = acc;
  }
  function elapsed() { const s = cur(); let e = s.t0 + T; s.items.forEach((i, k) => { if (i.k === 'task' && done.has(si + ':' + k)) e += i.min * 60; }); return e + (task ? task.min * 60 - task.left : 0); }
  function spotFor(txt) {
    const sl = SSDDeck.slide, c = Array.from(sl.querySelectorAll('li,tr,.card,.box,.def,.ln,.ev,.q,.builds,h3,p,pre,.try,.tree,svg')).filter(e => !e.closest('.notes,.foot') && e.textContent.replace(/\s+/g, ' ').includes(txt));
    return c.sort((a, b) => a.textContent.length - b.textContent.length)[0] || null;
  }
  window.SSDVoiceSpot = spotFor;
  function render() {
    const s = cur(); let say = null, spot = null, frag = 0;
    s.items.forEach(i => {
      if (i.at > T + .02) return;
      if (i.k === 'say') { if (say) spot = null; say = i; if (i.spot) spot = i.spot; }
      else if (i.k === 'frag') frag++;
    });
    SSDDeck.frags(SSDDeck.slide).forEach((f, k) => f.classList.toggle('shown', k < frag));
    // highlight
    const inSay = say && T < say.at + say.dur + .3 ? spot : null;
    if (inSay !== lastSpot) { document.querySelectorAll('.vspot').forEach(e => e.classList.remove('vspot')); if (inSay) { const e = spotFor(inSay); if (e) e.classList.add('vspot'); } lastSpot = inSay; }
    // subtitles
    let line = ''; if (say) { const L = say.subs; for (const b of L) if (T >= b[0]) line = b[2]; if (T > say.at + say.dur + 1.2) line = ''; }
    if (ui.sub.textContent !== line) ui.sub.textContent = line;
    // board
    const pg = s.pages.find(p => T >= p.from - .02 && T < p.to), key = pg ? si + ':' + s.pages.indexOf(pg) : null;
    if (key !== built) { built = key; board.classList.toggle('on', !!pg); if (pg) strokes = buildPage(pg.ops); }
    if (pg) {
      let pt = null, idle = true;
      pg.ops.forEach((o, k) => { const p = Math.max(0, Math.min(1, (T - o.at) / o.dur)), z = strokes[k].set(p); if (p > 0) { pt = z; idle = p >= 1; } });
      if (pt) { // when nothing is being written, the pen goes to rest in the corner of the board
        let end = 0; pg.ops.forEach(o => { if (o.at <= T) end = Math.max(end, o.at + o.dur); });
        const j = idle ? Math.min(1, Math.max(0, T - end - .15) / .6) : 0, e = j * j * (3 - 2 * j);
        pen.setAttribute('transform', `translate(${pt[0] + (1440 - pt[0]) * e} ${pt[1] + (838 - pt[1]) * e})`); pen.style.opacity = 1 - .35 * e; } else pen.style.opacity = 0;
    }
    ui.time.textContent = mmss(elapsed()) + ' / ' + mmss(total); ui.fill.style.width = 100 * elapsed() / total + '%';
  }
  /* the voice changes the code of a Try box, or the document next to it (shown in a code block of the slide) */
  function edit(box, from, to) {
    const ta = box.querySelector('textarea'), doc = box.querySelector('script.doc'); let e = null;
    if (ta.value.includes(from)) { ta.value = ta.value.replace(from, () => to); e = ta; }
    else if (doc && doc.textContent.includes(from)) {
      doc.textContent = doc.textContent.replace(from, () => to);
      e = Array.from(SSDDeck.slide.querySelectorAll('.ln')).find(l => l.textContent.includes(from)); if (e) e.textContent = e.textContent.replace(from, () => to);
    }
    if (e) { e.classList.add('vtyped'); setTimeout(() => e.classList.remove('vtyped'), 1500); }
    return !!e;
  }
  /* actions that happen once when the voice passes them */
  function fire(t0, t1) {
    cur().items.forEach((i, k) => {
      if (i.at <= t0 || i.at > t1) return; const box = SSDDeck.slide.querySelector('.try');
      if (i.k === 'run' && box) box.querySelector('.go').click();
      if (i.k === 'edit' && box) edit(box, i.from, i.to);
    });
  }
  function taskAt(t0, t1) { const s = cur(); return s.items.findIndex((i, k) => i.k === 'task' && i.at > t0 - .001 && i.at <= t1 && !done.has(si + ':' + k)); }
  function tick() {
    cancelAnimationFrame(frame);
    if (!playing || task) return;
    const t = Math.max(T, audio.currentTime), k = taskAt(T, t);
    if (k >= 0) { const i = cur().items[k]; fire(T, i.at); T = i.at; audio.pause(); render(); startTask(i, si + ':' + k); return; }
    fire(T, t); T = t; render();
    if (audio.ended || T >= cur().dur - .03) return after();
    frame = requestAnimationFrame(tick);
  }
  function after() { if (si < slides.length - 1) go(si + 1, true); else { play(false); ui.sub.textContent = 'End of the lecture. See you next week!'; } }
  function go(k, on) {
    si = Math.max(0, Math.min(slides.length - 1, k)); T = 0; stopTask(); built = null; lastSpot = null; board.classList.remove('on');
    for (const d of Array.from(done)) if (parseInt(d, 10) >= si) done.delete(d);
    SSDDeck.show(cur().n - 1); document.querySelectorAll('.vspot').forEach(e => e.classList.remove('vspot'));
    const ta = SSDDeck.slide.querySelector('.try textarea');
    if (ta) { // every visit starts with the original code
      if (origs.has(ta)) { const o = origs.get(ta); ta.value = o.v; if (o.d) { o.d.textContent = o.t; o.p.forEach(([e, x]) => { e.innerHTML = x; }); } }
      else { const d = SSDDeck.slide.querySelector('.try script.doc'); origs.set(ta, { v: ta.value, d, t: d && d.textContent, p: d ? Array.from(SSDDeck.slide.querySelectorAll('.ln')).map(e => [e, e.innerHTML]) : [] }); }
    }
    audio.src = 'voice/' + data.id + '/' + String(cur().n).padStart(2, '0') + '.mp3'; audio.playbackRate = rate; next();
    render(); if (on != null) play(on);
  }
  function next() { const n = slides[si + 1]; if (n) { const l = new Audio(); l.preload = 'auto'; l.src = 'voice/' + data.id + '/' + String(n.n).padStart(2, '0') + '.mp3'; before = [l]; } }
  let rate = parseFloat(localStorage.getItem('ssd_rate')) || 1;
  function play(on) {
    playing = on; ui.play.textContent = on ? '❚❚' : '▶'; ui.play.title = on ? 'Pause (Space)' : 'Play (Space)'; document.body.classList.toggle('vplaying', on);
    if (task) return; // the countdown has its own state
    if (on) { audio.playbackRate = rate; const p = audio.play(); if (p) p.then(() => { frame = requestAnimationFrame(tick); }).catch(e => { if (e.name === 'AbortError') return; play(false); ui.sub.textContent = e.name === 'NotAllowedError' ? 'Press ▶ to start the voice.' : 'The voice file did not load. Check the connection, then press ▶.'; }); }
    else audio.pause();
  }
  /* ---------- activities ---------- */
  function startTask(i, key) {
    done.add(key); task = { min: i.min, left: i.min * 60, key, last: performance.now() }; done.delete(key);
    ui.task.hidden = false; ui.tt.textContent = i.text; document.body.classList.add('vtask'); built = null; board.classList.toggle('on', !!cur().pages.find(p => T >= p.from - .02 && T < p.to)); render();
    task.iv = setInterval(() => { const n = performance.now(); if (playing) task.left -= (n - task.last) / 1000; task.last = n; ui.clock.textContent = mmss(task.left); ui.clock.classList.toggle('end', task.left < 11); ui.time.textContent = mmss(elapsed()) + ' / ' + mmss(total); ui.fill.style.width = 100 * elapsed() / total + '%'; if (task.left <= 0) endTask(); }, 200);
    ui.clock.textContent = mmss(task.left);
  }
  function stopTask() { if (!task) return; clearInterval(task.iv); task = null; ui.task.hidden = true; document.body.classList.remove('vtask'); }
  function endTask() { const k = task.key; stopTask(); done.add(k); T += .002; audio.currentTime = T; play(true); }
  function step(d) { // previous / next sentence
    if (task) { if (d > 0) return endTask(); stopTask(); }
    const s = cur(), says = s.items.filter(i => i.k === 'say');
    if (d > 0) {
      const n = says.find(i => i.at > T + .05), k = taskAt(T, n ? n.at : s.dur); // an activity before the next sentence is not skipped
      if (k >= 0) { const i = s.items[k]; cancelAnimationFrame(frame); fire(T, i.at); audio.pause(); T = i.at; audio.currentTime = T; startTask(i, si + ':' + k); return; }
      if (!n) return after(); fire(T, n.at - .001); seek(n.at);
    }
    else { const p = says.filter(i => i.at < T - 1.5).pop(); if (!p) { if (si) go(si - 1, playing); return; } seek(p.at); }
  }
  function seek(t) { T = t; audio.currentTime = t; for (const d of Array.from(done)) { const [a, b] = d.split(':').map(Number); if (a === si && cur().items[b].at > t) done.delete(d); } cur().items.forEach((i, k) => { if (i.k === 'task' && i.at <= t) done.add(si + ':' + k); }); render(); if (playing) { cancelAnimationFrame(frame); frame = requestAnimationFrame(tick); } }

  /* ---------- start ---------- */
  function open() {
    prepare(); window.SSD_RESERVE = 132; document.body.classList.add('voiced');
    svg = S('svg', { viewBox: '0 0 1600 900' }); board.appendChild(svg);
    pen = S('g', { class: 'pen' }); pen.innerHTML = '<g transform="rotate(38)"><path d="M0 0 L-9 -30 L9 -30 Z" fill="#22303a"/><rect x="-14" y="-62" width="28" height="33" rx="4" fill="#d7dee3"/><rect x="-17" y="-250" width="34" height="190" rx="9" fill="#1f7a4d"/><rect x="-17" y="-190" width="34" height="16" fill="#fff" opacity=".75"/><rect x="-13" y="-268" width="26" height="22" rx="6" fill="#14573a"/></g>'; svg.appendChild(pen);
    $('#stage').appendChild(board);
    const bar = el('div', 'vbar', '<div class="vtrack"><i></i></div><div class="vsub" aria-live="off"></div><div class="vtaskbox" hidden><b class="vclock"></b><span class="vtt"></span><button data-v="more">+1 min</button><button data-v="go">Continue ▶</button></div><div class="vctl"><button data-v="back" title="Previous sentence (←)">⏮</button><button data-v="play" class="vplay" title="Play (Space)">▶</button><button data-v="fwd" title="Next sentence (→)">⏭</button><span class="vtime"></span><button data-v="rate" title="Speed"></button><button data-v="fs" title="Full screen (F)">⛶</button><a href="course.html" title="All the sessions">13 weeks</a></div>');
    document.body.appendChild(bar);
    Object.assign(ui, { sub: $('.vsub', bar), play: $('.vplay', bar), time: $('.vtime', bar), fill: $('.vtrack i', bar), task: $('.vtaskbox', bar), clock: $('.vclock', bar), tt: $('.vtt', bar), rate: $('[data-v=rate]', bar) });
    ui.rate.textContent = rate + '×';
    bar.addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) act(b.dataset.v); else if (e.target.closest('.vtrack')) jump((e.clientX - ui.fill.parentNode.getBoundingClientRect().left) / ui.fill.parentNode.clientWidth * total); });
    audio = new Audio(); audio.preload = 'auto'; audio.addEventListener('ended', () => { if (playing && !task) tick(); });
    const h = parseInt(location.hash.slice(1), 10), k = slides.findIndex(s => s.n === h);
    go(k > 0 ? k : 0); SSDDeck.fit();
    ui.sub.textContent = 'Week ' + data.week + ' · ' + data.title + ' — press ▶ to start';
    window.addEventListener('keydown', e => {
      if (/TEXTAREA|INPUT|SELECT/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
      const m = { ' ': 'play', ArrowRight: 'fwd', ArrowLeft: 'back', PageDown: 'ns', PageUp: 'ps', ArrowDown: 'ns', ArrowUp: 'ps' }[e.key]; if (!m) return;
      e.preventDefault(); e.stopImmediatePropagation(); act(m);
    }, true);
    window.addEventListener('hashchange', () => { const n = parseInt(location.hash.slice(1), 10), j = slides.findIndex(s => s.n === n); if (j >= 0 && j !== si) go(j, playing); });
    // slide changed from the progress bar, the overview or the plan: the voice follows
    setInterval(() => { const n = SSDDeck.cur + 1; if (n !== cur().n) { const j = slides.findIndex(s => s.n === n); if (j >= 0) go(j, playing); else { const o = slides[0].n > n ? 0 : slides.length - 1; go(o, false); } } }, 250);
  }
  function jump(t) { let k = slides.length - 1; while (k > 0 && slides[k].t0 > t) k--; const p = playing; go(k, false); let r = t - slides[k].t0, T2 = 0; for (const i of cur().items) { if (i.k === 'task') { if (r > i.at + i.min * 60) r -= i.min * 60; else r = Math.min(r, i.at); } } T2 = Math.max(0, Math.min(cur().dur - .5, r)); const go2 = () => { seek(T2); if (p) play(true); }; if (audio.readyState > 0) go2(); else audio.addEventListener('loadedmetadata', go2, { once: true }); }
  function act(a) {
    if (a === 'play') play(!playing); else if (a === 'fwd') step(1); else if (a === 'back') step(-1);
    else if (a === 'ns') { if (si < slides.length - 1) go(si + 1, playing); } else if (a === 'ps') { if (si) go(si - 1, playing); }
    else if (a === 'go') endTask(); else if (a === 'more') { task.left += 60; }
    else if (a === 'rate') { const R = [.85, 1, 1.15, 1.3]; rate = R[(R.indexOf(rate) + 1) % R.length]; localStorage.setItem('ssd_rate', rate); audio.playbackRate = rate; ui.rate.textContent = rate + '×'; }
    else if (a === 'fs') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {}); }
  }
  window.SSDVoice = { edit, get state() { return { si, T, playing, task: task && task.left, total, slides }; }, setTime(k, t) { if (k !== si) go(k, false); T = t; render(); }, go, act };
  function boot() {
    const id = 'w' + String(W).padStart(2, '0'), s = document.createElement('script'); s.src = 'voice/' + id + '.js';
    s.onload = () => { data = window.SSD_VOICE; if (document.fonts && document.fonts.load) Promise.all([document.fonts.load('700 50px Caveat'), document.fonts.load('400 50px "Patrick Hand"')]).then(open, open); else open(); };
    document.head.appendChild(s);
  }
  if (W >= 1 && W <= 13) { if (document.readyState === 'complete') boot(); else window.addEventListener('load', boot); }
})();
