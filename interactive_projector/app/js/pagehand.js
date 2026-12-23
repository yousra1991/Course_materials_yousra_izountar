// pagehand.js — Hand Board's hand control for ordinary web pages: the SSD (XML) course decks and
// the SSD labs platform load it, and a ✋ button starts the webcam. Same hand engine as the board
// (engine.js, tracker.js), Mode Air (the hand in front of the webcam):
//   open hand ........... moves the cursor
//   short pinch ......... clicks the button, link or text box under the cursor
//   pinch and move ...... writes on the page (ink of this slide, or of the page for a lab)
//   ✌️ fast sideways .... next / previous slide (a page without slides scrolls by one screen)
//   ✌️ up / down ......... scrolls what is under the cursor
//   held 👎 / 👍 ......... removes the last line / puts it back;  held 3 fingers: next colour
//   fist ................ pause (the cursor stops)
// Buttons: ↩ Retour (previous page) and, when the page comes from the launcher (/cours/), 🖍️ Tableau.
// The camera picture is only given to the hand landmarker: it is never shown, stored or sent.
// The Mode Air settings of the board (mirror, zone, camera, GPU/CPU) are reused when the page
// has the same origin as the board (GitHub Pages, or the launcher with -dir at the repository).

import { Engine } from './engine.js';
import { Tracker, startCamera, stopCamera, cameraError } from './tracker.js';
import { defaultZone, airMapper, zoneFromRel } from './calibration.js';

export const COLORS = [
  { c: '#e11d48', n: 'rouge' },
  { c: '#2563eb', n: 'bleu' },
  { c: '#16a34a', n: 'vert' },
  { c: '#111827', n: 'noir' },
  { c: '#f59e0b', n: 'orange' },
];
const CLICKABLE = 'a[href],button,input,textarea,select,summary,label,[role="button"],[onclick],[contenteditable="true"],#bar .seg';
const ON_KEY = 'pagehand.on';

function boardSettings() {
  try {
    return JSON.parse(localStorage.getItem('handboard.settings.v1') || '{}') || {};
  } catch {
    return {};
  }
}

// Ink kept per view: one list per slide of a deck (screen coordinates), one for a scrolling
// page (page coordinates, so the lines stay on the text when the page scrolls).
export class InkStore {
  constructor() {
    this.views = new Map();
  }
  view(key) {
    if (!this.views.has(key)) this.views.set(key, { strokes: [], undone: [] });
    return this.views.get(key);
  }
  add(key, stroke) {
    const v = this.view(key);
    v.strokes.push(stroke);
    v.undone = [];
  }
  undo(key) {
    const v = this.view(key);
    const s = v.strokes.pop();
    if (s) v.undone.push(s);
    return !!s;
  }
  redo(key) {
    const v = this.view(key);
    const s = v.undone.pop();
    if (s) v.strokes.push(s);
    return !!s;
  }
  clear(key) {
    const v = this.view(key);
    if (!v.strokes.length) return false;
    v.undone = v.strokes.reverse();
    v.strokes = [];
    return true;
  }
}

// The element a pinch at (x, y) acts on, or null (then the pinch writes).
export function clickableAt(doc, x, y) {
  const el = doc.elementFromPoint(x, y);
  if (!el) return null;
  const t = el.closest(CLICKABLE);
  if (!t || t.disabled || t.closest('[aria-disabled="true"]')) return null;
  return t;
}

// The element that scrolls under (x, y): the nearest scrollable ancestor, else the page.
export function scrollerAt(doc, x, y, dy) {
  let el = doc.elementFromPoint(x, y);
  while (el && el !== doc.body && el !== doc.documentElement) {
    const cs = getComputedStyle(el);
    if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 2) {
      const atTop = el.scrollTop <= 0;
      const atEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
      if (!((dy < 0 && atTop) || (dy > 0 && atEnd))) return el;
    }
    el = el.parentElement;
  }
  return doc.scrollingElement || doc.documentElement;
}

const CSS = `
#ph-dock,#ph-dock *{box-sizing:border-box;font-family:"Segoe UI",Arial,sans-serif}
#ph-dock{position:fixed;left:12px;bottom:12px;z-index:2147483000;display:flex;flex-direction:column;align-items:flex-start;gap:8px;max-width:calc(100vw - 24px)}
#ph-dock button{cursor:pointer}
#ph-go{background:#0f766e;color:#fff;border:0;border-radius:999px;padding:10px 16px;font-size:14px;font-weight:700;box-shadow:0 4px 14px rgba(0,0,0,.3)}
#ph-go:not(.on){opacity:.6}#ph-go:hover,#ph-go:focus-visible{opacity:1}
#ph-go.on{background:#b91c1c}
#ph-go:focus-visible,#ph-bar button:focus-visible{outline:3px solid #f59e0b;outline-offset:2px}
#ph-bar{background:#fff;color:#0f172a;border:1.5px solid #0f766e;border-radius:12px;padding:8px 10px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;box-shadow:0 6px 20px rgba(0,0,0,.28);font-size:13px;max-width:440px}
#ph-bar[hidden]{display:none}
#ph-bar button{min-height:34px;border:1.5px solid #cbd5e1;background:#f8fafc;color:#0f172a;border-radius:8px;padding:4px 10px;font-size:13px}
#ph-dot{width:22px;height:22px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 1.5px #94a3b8;padding:0!important;min-height:0!important}
#ph-status{flex-basis:100%;font-weight:600}
#ph-help{flex-basis:100%;margin:2px 0 0;padding-left:18px;line-height:1.45}
#ph-help[hidden]{display:none}
#ph-ink{position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:2147482990}
#ph-cur{position:fixed;left:0;top:0;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;pointer-events:none;z-index:2147483001;
  border:3px solid #06b6d4;background:rgba(6,182,212,.12);box-shadow:0 0 0 2px rgba(255,255,255,.9);transition:width .08s,height .08s,margin .08s}
#ph-cur[hidden]{display:none}
#ph-cur.draw{width:16px;height:16px;margin:-8px 0 0 -8px;border-color:var(--pc,#e11d48);background:var(--pc,#e11d48)}
#ph-cur.press{border-color:#f59e0b;background:rgba(245,158,11,.35)}
#ph-cur.pause{border-color:#94a3b8;background:rgba(148,163,184,.25)}
#ph-cur i{position:absolute;inset:-9px;border-radius:50%;background:conic-gradient(#f59e0b calc(var(--p,0)*1turn),transparent 0);
  -webkit-mask:radial-gradient(circle,transparent 58%,#000 60%);mask:radial-gradient(circle,transparent 58%,#000 60%)}
.ph-pressed{outline:3px solid #f59e0b!important;outline-offset:2px}
@media print{#ph-dock,#ph-cur,#ph-ink{display:none!important}}
/* phones and small tablets (students reading the course): no hand button */
@media (pointer:coarse) and (max-width:900px){#ph-dock{display:none!important}}
`;

const HELP = [
  '✋ main ouverte : déplacer le curseur',
  '🤏 pincer court : cliquer (bouton, lien, zone de texte)',
  '🤏 pincer et bouger : écrire sur la page',
  '✌️ rapide vers la gauche / la droite : diapositive suivante / précédente',
  '✌️ vers le haut / le bas : faire défiler',
  '👎 maintenu : effacer le dernier trait · 👍 maintenu : le remettre',
  '3 doigts maintenus : changer de couleur · ✊ poing : pause',
  'Touche H : démarrer / arrêter la main',
];

export class PageHand {
  constructor(doc = document) {
    this.doc = doc;
    this.win = doc.defaultView;
    this.engine = new Engine({
      // ✌️ is kept for swipes and scrolling, 🤙 opens nothing here
      holds: { TWO: null, SHAKA: null },
    });
    this.engine.hitTest = (x, y) => clickableAt(this.doc, x, y);
    this.ink = new InkStore();
    this.color = 0;
    this.width = 4;
    this.on = false;
    this.camOn = false;
    this.fw = 0;
    this.fh = 0;
    this.cur = null; // stroke being written {color, width, pts, page}
    this.scrollPrev = null;
    this.drawn = ''; // key + scroll of the last ink drawing
    this.events = []; // test hook: the last frame's events
  }

  // ---------------------------------------------------------------- DOM
  mount() {
    const d = this.doc;
    if (d.getElementById('ph-dock')) return this;
    const st = d.createElement('style');
    st.textContent = CSS;
    d.head.appendChild(st);
    this.canvas = d.createElement('canvas');
    this.canvas.id = 'ph-ink';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.cursorEl = d.createElement('div');
    this.cursorEl.id = 'ph-cur';
    this.cursorEl.hidden = true;
    this.cursorEl.innerHTML = '<i></i>';
    const dock = d.createElement('div');
    dock.id = 'ph-dock';
    dock.innerHTML =
      '<div id="ph-bar" hidden role="group" aria-label="Contrôle à la main">' +
      '<span id="ph-status" aria-live="polite"></span>' +
      '<button id="ph-dot" title="Couleur de l’encre (ou 3 doigts maintenus)" aria-label="Couleur de l’encre"></button>' +
      '<button id="ph-undo" title="Effacer le dernier trait (ou 👎 maintenu)">↶ Trait</button>' +
      '<button id="ph-clear" title="Effacer l’encre de cette diapositive">🧽 Tout effacer</button>' +
      '<button id="ph-helpb" aria-expanded="false">? Gestes</button>' +
      '<button id="ph-back" title="Page précédente">↩ Retour</button>' +
      (this.boardUrl() ? '<button id="ph-board" title="Revenir au tableau Hand Board">🖍️ Tableau</button>' : '') +
      '<ul id="ph-help" hidden>' + HELP.map((h) => '<li>' + h + '</li>').join('') + '</ul>' +
      '</div>' +
      '<button id="ph-go" title="Piloter la page avec la main (touche H)">✋ Main</button>';
    d.body.append(this.canvas, this.cursorEl, dock);
    this.$ = (id) => d.getElementById(id);
    this.$('ph-go').onclick = () => (this.on ? this.stop() : this.start());
    this.$('ph-dot').onclick = () => this.nextColor();
    this.$('ph-undo').onclick = () => this.act('undo');
    this.$('ph-clear').onclick = () => {
      this.ink.clear(this.key());
      this.redraw(true);
    };
    this.$('ph-helpb').onclick = () => {
      const h = this.$('ph-help');
      h.hidden = !h.hidden;
      this.$('ph-helpb').setAttribute('aria-expanded', String(!h.hidden));
    };
    this.$('ph-back').onclick = () => this.win.history.back();
    if (this.$('ph-board')) this.$('ph-board').onclick = () => (this.win.location.href = this.boardUrl());
    this.paintDot();
    this.win.addEventListener('resize', () => {
      this.setMapping();
      this.redraw(true);
    });
    this.win.addEventListener('scroll', () => this.redraw(), { passive: true });
    d.addEventListener('keydown', (e) => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        if (this.on) this.stop();
        else this.start();
      }
    });
    this.resizeCanvas();
    if (sessionStorage.getItem(ON_KEY) === '1') this.start(); // the hand stays on from one chapter to the next
    return this;
  }

  // The board, when the page comes from Hand Board's launcher (courses under /cours/).
  boardUrl() {
    return this.win.location.pathname.startsWith('/cours/') ? '/' : null;
  }

  status(text) {
    if (this.$) this.$('ph-status').textContent = text;
  }

  paintDot() {
    if (!this.$) return;
    const c = COLORS[this.color];
    this.$('ph-dot').style.background = c.c;
    this.$('ph-dot').title = 'Encre : ' + c.n + ' (3 doigts maintenus : couleur suivante)';
    this.cursorEl.style.setProperty('--pc', c.c);
  }

  // ---------------------------------------------------------------- camera
  async start() {
    if (this.on) return;
    this.on = true;
    sessionStorage.setItem(ON_KEY, '1');
    const go = this.$('ph-go');
    go.classList.add('on');
    go.textContent = '■ Arrêter la main';
    this.$('ph-bar').hidden = false;
    const S = boardSettings();
    try {
      this.status('Démarrage de la caméra…');
      if (!this.video) {
        this.video = this.doc.createElement('video');
        this.video.playsInline = true;
        this.video.setAttribute('aria-hidden', 'true');
        this.video.style.cssText = 'position:fixed;left:-10px;top:-10px;width:2px;height:2px;opacity:0;pointer-events:none';
        this.doc.body.appendChild(this.video);
      }
      await startCamera(this.video, { deviceId: S.cameraId || '', height: S.resolution || 720 });
      if (!this.on) return stopCamera(this.video);
      if (!this.tracker) {
        this.tracker = new Tracker();
        await this.tracker.init(S.delegate || 'auto', (t) => this.status(t));
      }
      if (!this.on) return stopCamera(this.video);
      this.camOn = true;
      this.fw = this.video.videoWidth;
      this.fh = this.video.videoHeight;
      this.setMapping();
      this.status('Montrez la main ✋ à la caméra');
      this.loop();
    } catch (e) {
      console.warn(e);
      this.status(e && e.name ? cameraError(e) : 'La main n’a pas pu démarrer : ' + (e && e.message ? e.message : e));
      this.on = false;
      this.camOn = false;
      sessionStorage.removeItem(ON_KEY);
      go.classList.remove('on');
      go.textContent = '✋ Main';
    }
  }

  stop() {
    this.on = false;
    this.camOn = false;
    sessionStorage.removeItem(ON_KEY);
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (this.video) stopCamera(this.video);
    this.endStroke();
    this.engine.reset();
    this.cursorEl.hidden = true;
    const go = this.$('ph-go');
    go.classList.remove('on');
    go.textContent = '✋ Main';
    this.$('ph-bar').hidden = true;
  }

  loop() {
    const tick = () => {
      if (!this.camOn) return;
      const now = performance.now();
      const det = this.tracker.detect(this.video, now);
      this.step(now, det.hands || []);
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  // Mode Air mapping: the board's writing zone and mirror, or its defaults.
  setMapping() {
    const W = this.win.innerWidth;
    const H = this.win.innerHeight;
    this.engine.screen = { w: W, h: H };
    if (!this.fw) return;
    const S = boardSettings();
    const zoneSize = S.zoneSize || 'medium';
    this.zone = zoneSize === 'custom' && S.zone
      ? zoneFromRel(S.zone, this.fw, this.fh)
      : defaultZone(this.fw, this.fh, zoneSize === 'custom' ? 'medium' : zoneSize, W / H);
    const m = airMapper(this.zone, S.mirror !== false);
    this.engine.anchor = 'knuckles';
    this.engine.map = (p) => {
      const uv = m(p);
      return [Math.min(1.02, Math.max(-0.02, uv[0])) * W, Math.min(1.02, Math.max(-0.02, uv[1])) * H];
    };
  }

  // ---------------------------------------------------------------- one camera frame
  step(t, hands) {
    const out = this.engine.update(t, hands);
    this.events = out.events;
    for (const ev of out.events) this.handle(ev);
    const c = out.cursor;
    if (c && c.visible) {
      this.scrollStep(c);
      this.showCursor(c);
      if (this.$ && /Montrez/.test(this.$('ph-status').textContent)) this.status('Main détectée ✋ — « ? Gestes » pour l’aide');
    } else {
      this.scrollPrev = null;
      if (this.cursorEl) this.cursorEl.hidden = true;
    }
    if (this.cur) this.redraw(true);
    return out;
  }

  showCursor(c) {
    const el = this.cursorEl;
    if (!el) return;
    el.hidden = false;
    el.style.transform = `translate(${c.x}px, ${c.y}px)`;
    el.className = c.state === 'draw' ? 'draw' : c.state === 'press' ? 'press' : c.state === 'pause' ? 'pause' : '';
    el.style.setProperty('--p', c.progress == null ? 0 : c.progress);
  }

  // ✌️ moving up or down: the content follows the hand, like a page dragged on a touch screen
  scrollStep(c) {
    const e = this.engine;
    if (e.pose !== 'TWO' || e.stroke || e.press) {
      this.scrollPrev = null;
      return;
    }
    if (this.scrollPrev) {
      const dy = c.y - this.scrollPrev[1];
      if (Math.abs(dy) > 0.5) {
        const by = -dy * 2.2;
        const sc = scrollerAt(this.doc, c.x, c.y, by);
        sc.scrollTop += by;
      }
    }
    this.scrollPrev = [c.x, c.y];
  }

  handle(ev) {
    if (ev.type === 'strokeStart') {
      const page = this.pageMode();
      const o = page ? [this.win.scrollX, this.win.scrollY] : [0, 0];
      this.cur = { color: COLORS[this.color].c, width: this.width, page, pts: [[ev.x + o[0], ev.y + o[1]]], key: this.key() };
    } else if (ev.type === 'strokeMove' && this.cur) {
      const o = this.cur.page ? [this.win.scrollX, this.win.scrollY] : [0, 0];
      this.cur.pts.push([ev.x + o[0], ev.y + o[1]]);
    } else if (ev.type === 'strokeEnd') {
      this.endStroke();
    } else if (ev.type === 'uiDown') {
      ev.target.classList.add('ph-pressed');
    } else if (ev.type === 'uiCancel') {
      ev.target.classList.remove('ph-pressed');
    } else if (ev.type === 'uiClick') {
      ev.target.classList.remove('ph-pressed');
      this.click(ev.target);
    } else if (ev.type === 'action') {
      this.act(ev.name);
    }
  }

  endStroke() {
    if (!this.cur) return;
    const s = this.cur;
    this.cur = null;
    if (s.pts.length > 1) this.ink.add(s.key, s);
    this.redraw(true);
  }

  click(el) {
    if (el.matches('input,textarea,select,[contenteditable="true"]')) {
      el.focus();
      if (el.matches('input[type="checkbox"],input[type="radio"]')) el.click();
      return;
    }
    // a link to a new tab: a click made by the hand is not a user click for the browser, which
    // blocks the new tab, so the page opens here (↩ Retour comes back)
    if (el.matches('a[href][target="_blank"]')) {
      this.win.location.href = el.href;
      return;
    }
    if (el.focus) el.focus({ preventScroll: true });
    el.click();
  }

  act(name) {
    const deck = this.win.SSDDeck;
    if (name === 'nextPage' || name === 'prevPage') {
      this.endStroke();
      if (deck) (name === 'nextPage' ? deck.next : deck.prev)();
      else {
        const sc = this.doc.scrollingElement || this.doc.documentElement;
        sc.scrollTop += (name === 'nextPage' ? 1 : -1) * this.win.innerHeight * 0.85;
      }
      this.redraw(true);
    } else if (name === 'undo') {
      this.ink.undo(this.key());
      this.redraw(true);
    } else if (name === 'redo') {
      this.ink.redo(this.key());
      this.redraw(true);
    } else if (name === 'colorWheel') {
      this.nextColor();
    }
  }

  nextColor() {
    this.color = (this.color + 1) % COLORS.length;
    this.paintDot();
    this.status('Encre : ' + COLORS[this.color].n);
  }

  // ---------------------------------------------------------------- ink
  pageMode() {
    return !this.win.SSDDeck;
  }

  key() {
    const deck = this.win.SSDDeck;
    return deck ? 'slide:' + deck.cur : 'page';
  }

  resizeCanvas() {
    if (!this.canvas) return;
    const k = this.win.devicePixelRatio || 1;
    const w = Math.round(this.win.innerWidth * k);
    const h = Math.round(this.win.innerHeight * k);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.scale = k;
  }

  redraw(force = false) {
    if (!this.canvas) return;
    const key = this.key();
    const sig = key + ':' + this.win.scrollX + ':' + this.win.scrollY;
    if (!force && sig === this.drawn) return;
    this.drawn = sig;
    this.resizeCanvas();
    const ctx = this.canvas.getContext('2d');
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    ctx.clearRect(0, 0, this.win.innerWidth, this.win.innerHeight);
    const list = this.ink.view(key).strokes.slice();
    if (this.cur && this.cur.key === key) list.push(this.cur);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const s of list) {
      const o = s.page ? [this.win.scrollX, this.win.scrollY] : [0, 0];
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.beginPath();
      s.pts.forEach((p, i) => (i ? ctx.lineTo(p[0] - o[0], p[1] - o[1]) : ctx.moveTo(p[0] - o[0], p[1] - o[1])));
      ctx.stroke();
    }
  }

  // ---------------------------------------------------------------- tests (no webcam)
  fakeCamera(fw, fh) {
    this.camOn = true;
    this.on = true;
    this.fw = fw;
    this.fh = fh;
    this.setMapping();
    return this.zone;
  }

  snapshot() {
    const v = this.ink.view(this.key());
    return {
      key: this.key(),
      strokes: v.strokes.length,
      color: this.color,
      cursor: this.engine.cursor ? [...this.engine.cursor] : null,
      pose: this.engine.pose,
      slide: this.win.SSDDeck ? this.win.SSDDeck.cur : null,
      events: this.events.map((e) => (e.type === 'action' ? 'action:' + e.name : e.type)),
    };
  }
}

// Started by the page that loads this module (one instance per page).
if (typeof document !== 'undefined' && !window.pageHand) {
  const boot = () => {
    window.pageHand = new PageHand(document).mount();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
}
