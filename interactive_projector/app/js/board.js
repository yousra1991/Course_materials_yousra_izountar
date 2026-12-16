// board.js — draws the board document on three canvases (background, ink, live) and turns
// pointer input (hand, mouse, touch, pen) into strokes, erasing, shapes and laser trails.

import { W, H, makeStroke, makeShape, makeText } from './boardmodel.js';
import { tr, N_ } from './i18n.js';

// First swatch = "ink": black on light pages, white chalk on dark pages.
export const COLORS = [
  { id: 'ink', name: N_('Noir / blanc'), value: null },
  { id: 'red', name: N_('Rouge'), value: '#dc2626' },
  { id: 'blue', name: N_('Bleu'), value: '#2563eb' },
  { id: 'green', name: N_('Vert'), value: '#16a34a' },
  { id: 'orange', name: N_('Orange'), value: '#ea580c' },
  { id: 'purple', name: N_('Violet'), value: '#9333ea' },
  { id: 'yellow', name: N_('Jaune'), value: '#eab308' },
  { id: 'pink', name: N_('Rose'), value: '#db2777' },
];
export const SIZES = [
  { name: N_('Fin'), pen: 4, highlighter: 18, eraser: 26 },
  { name: N_('Moyen'), pen: 8, highlighter: 30, eraser: 44 },
  { name: N_('Épais'), pen: 15, highlighter: 46, eraser: 72 },
];
const DARK = new Set(['black', 'green']);
export const isDark = (bg) => DARK.has(bg && bg.type);
export const FONT = '"Segoe UI", system-ui, -apple-system, Roboto, "Noto Sans", Arial, sans-serif';

// ------------------------------------------------------------------ drawing helpers
export function strokePath(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  if (pts.length === 2) ctx.lineTo(pts[1][0], pts[1][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2;
    const my = (pts[i][1] + pts[i + 1][1]) / 2;
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
  }
  if (pts.length > 2) ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
}

export function drawObject(ctx, o, bg, images) {
  ctx.save();
  const dark = isDark(bg);
  const color = o.color === 'ink' ? (dark ? '#f8fafc' : '#111827') : o.color;
  if (o.type === 'stroke') {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = o.width;
    if (o.tool === 'highlighter') {
      ctx.globalAlpha = dark ? 0.45 : 0.38;
      if (!dark) ctx.globalCompositeOperation = 'multiply';
      ctx.lineCap = 'butt';
    }
    if (o.pts.length === 1) {
      ctx.beginPath();
      ctx.arc(o.pts[0][0], o.pts[0][1], o.width / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      strokePath(ctx, o.pts);
      ctx.stroke();
    }
  } else if (o.type === 'shape') {
    drawShape(ctx, o.kind, o.a, o.b, color, o.width);
  } else if (o.type === 'text') {
    ctx.font = `700 ${o.size}px ${FONT}`;
    ctx.textBaseline = 'alphabetic';
    // runs go left to right from x (a calculation); one run of Arabic text is shaped right to left
    ctx.textAlign = 'left';
    ctx.direction = o.runs.length === 1 && /[\u0590-\u08ff]/.test(o.runs[0].text) ? 'rtl' : 'ltr';
    let x = o.x;
    for (const r of o.runs) {
      ctx.fillStyle = r.color === 'ink' ? (dark ? '#f8fafc' : '#111827') : r.color;
      ctx.fillText(r.text, x, o.y);
      x += ctx.measureText(r.text).width;
    }
  } else if (o.type === 'image') {
    const img = images && images.get(o.src);
    if (img) ctx.drawImage(img, o.x, o.y, o.w, o.h);
  }
  ctx.restore();
}

export function drawShape(ctx, kind, a, b, color, width) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  if (kind === 'rect') {
    ctx.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
  } else if (kind === 'ellipse') {
    ctx.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(b[0] - a[0]) / 2, Math.abs(b[1] - a[1]) / 2, 0, 0, Math.PI * 2);
  } else {
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    if (kind === 'arrow') {
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const len = Math.max(18, width * 4);
      for (const s of [-1, 1]) {
        ctx.moveTo(b[0], b[1]);
        ctx.lineTo(b[0] - len * Math.cos(ang + s * 0.45), b[1] - len * Math.sin(ang + s * 0.45));
      }
    }
  }
  ctx.stroke();
}

export function drawBackground(ctx, bg, images) {
  const t = bg ? bg.type : 'white';
  ctx.save();
  ctx.fillStyle = t === 'black' ? '#111827' : t === 'green' ? '#1f4d3a' : '#ffffff';
  ctx.fillRect(0, 0, W, H);
  const line = (x0, y0, x1, y1) => {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  };
  if (t === 'grid') {
    for (let x = 0; x <= W; x += 40) {
      ctx.strokeStyle = x % 200 === 0 ? '#b6c2d4' : '#dfe6ef';
      ctx.lineWidth = x % 200 === 0 ? 1.6 : 1;
      line(x, 0, x, H);
    }
    for (let y = 0; y <= H; y += 40) {
      ctx.strokeStyle = y % 200 === 0 ? '#b6c2d4' : '#dfe6ef';
      ctx.lineWidth = y % 200 === 0 ? 1.6 : 1;
      line(0, y, W, y);
    }
  } else if (t === 'seyes') {
    // French ruled paper: a strong line every 32 units, three light ones between, a red margin
    for (let y = 40, i = 0; y <= H; y += 8, i++) {
      const major = i % 4 === 0;
      ctx.strokeStyle = major ? '#8fb3e8' : '#cfd9f2';
      ctx.lineWidth = major ? 1.6 : 0.9;
      line(0, y, W, y);
    }
    ctx.strokeStyle = '#dfe6f5';
    ctx.lineWidth = 0.9;
    for (let x = 160; x <= W; x += 32) line(x, 0, x, H);
    ctx.strokeStyle = '#f472b6';
    ctx.lineWidth = 2;
    line(150, 0, 150, H);
  } else if (t === 'dots') {
    ctx.fillStyle = '#9aa8bb';
    for (let x = 40; x < W; x += 40) for (let y = 40; y < H; y += 40) ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
  } else if (t === 'green' || t === 'black') {
    // a light chalk dust texture, the same every time
    let s = 12345;
    const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    ctx.fillStyle = 'rgba(255,255,255,0.025)';
    for (let i = 0; i < 1400; i++) ctx.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 3, 1 + rnd() * 2);
  } else if (t === 'image') {
    const img = images && images.get(bg.src);
    if (img) {
      const k = Math.min(W / img.width, H / img.height);
      const w = img.width * k;
      const h = img.height * k;
      ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
    } else {
      ctx.fillStyle = '#94a3b8';
      ctx.font = `600 28px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(tr('Chargement de la page…'), W / 2, H / 2);
    }
  }
  ctx.restore();
}

// Draws a whole page (background + objects) into a context scaled to board units.
export function drawPage(ctx, page, images) {
  drawBackground(ctx, page.bg, images);
  for (const o of page.objects) drawObject(ctx, o, page.bg, images);
}

// ------------------------------------------------------------------ the view
export class BoardView {
  constructor(model, { board, bg, ink, live }) {
    this.model = model;
    this.el = board;
    this.cv = { bg, ink, live };
    this.ctx = { bg: bg.getContext('2d'), ink: ink.getContext('2d'), live: live.getContext('2d') };
    this.images = new Map(); // image id -> ImageBitmap / HTMLImageElement
    this.tool = 'pen';
    this.shapeKind = 'rect';
    this.colorIndex = 0;
    this.sizeIndex = 1;
    this.margins = { left: 104, right: 12, top: 12, bottom: 86 };
    this.live = null; // stroke or shape in progress
    this.laser = []; // [{x, y, t}] board units
    this.erasePt = null;
    this.rendered = null;
    this.onText = null; // callback(boardPoint) for the text tool
    this.listeners = new Set();
    model.on((ev) => {
      if (ev.kind === 'objects') this.renderInk(ev.live);
      else this.renderAll();
    });
    this.bindPointer();
  }

  get color() {
    return COLORS[this.colorIndex].value || 'ink';
  }

  // colour value to show on screen for the current page
  displayColor(i = this.colorIndex) {
    return COLORS[i].value || (isDark(this.model.page.bg) ? '#f8fafc' : '#111827');
  }

  get size() {
    return SIZES[this.sizeIndex];
  }

  eraserRadius() {
    return this.size.eraser;
  }

  layout() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const m = this.margins;
    const aw = Math.max(200, vw - m.left - m.right);
    const ah = Math.max(120, vh - m.top - m.bottom);
    const s = Math.min(aw / W, ah / H);
    const w = Math.round(W * s);
    const h = Math.round(H * s);
    const ox = Math.round(m.left + (aw - w) / 2);
    const oy = Math.round(m.top + (ah - h) / 2);
    this.view = { s, ox, oy, w, h };
    Object.assign(this.el.style, { left: ox + 'px', top: oy + 'px', width: w + 'px', height: h + 'px' });
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.dpr = dpr;
    for (const c of Object.values(this.cv)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    this.renderAll();
  }

  toBoard(x, y) {
    const v = this.view;
    return [(x - v.ox) / v.s, (y - v.oy) / v.s];
  }

  toScreen(bx, by) {
    const v = this.view;
    return [v.ox + bx * v.s, v.oy + by * v.s];
  }

  // board units -> canvas pixels
  scaled(ctx) {
    const k = this.view.s * this.dpr;
    ctx.setTransform(k, 0, 0, k, 0, 0);
  }

  renderAll() {
    if (!this.view) return;
    const ctx = this.ctx.bg;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.scaled(ctx);
    drawBackground(ctx, this.model.page.bg, this.images);
    this.el.style.background = isDark(this.model.page.bg) ? '#111827' : '#fff';
    this.renderInk();
    this.emit('render');
  }

  renderInk() {
    if (!this.view) return;
    const ctx = this.ctx.ink;
    const page = this.model.page;
    const objs = page.objects;
    const r = this.rendered;
    // a single object added at the end: draw only that one
    if (r && r.page === page.id && r.objs.length + 1 === objs.length && (r.objs.length === 0 || objs[r.objs.length - 1] === r.objs[r.objs.length - 1])) {
      this.scaled(ctx);
      drawObject(ctx, objs[objs.length - 1], page.bg, this.images);
    } else {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      this.scaled(ctx);
      for (const o of objs) drawObject(ctx, o, page.bg, this.images);
    }
    this.rendered = { page: page.id, objs };
  }

  // live layer: stroke in progress, shape preview, laser (called every animation frame)
  renderLive(now = performance.now()) {
    if (!this.view) return;
    const ctx = this.ctx.live;
    const hadContent = this.liveDirty;
    this.liveDirty = false;
    const laserAlive = this.laser.length && now - this.laser[this.laser.length - 1].t < 1300;
    if (!this.live && !laserAlive) {
      if (hadContent) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      }
      if (!laserAlive) this.laser = [];
      return;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    this.scaled(ctx);
    this.liveDirty = true;
    const page = this.model.page;
    if (this.live && this.live.kind === 'stroke' && this.live.pts.length) {
      // the predicted end of the line (Mode Mur), drawn but never saved
      const pts = this.liveTip ? this.live.pts.concat([this.liveTip]) : this.live.pts;
      drawObject(ctx, { type: 'stroke', tool: this.live.tool, color: this.live.color, width: this.live.width, pts }, page.bg);
    } else if (this.live && this.live.kind === 'shape') {
      const c = this.live.color === 'ink' ? (isDark(page.bg) ? '#f8fafc' : '#111827') : this.live.color;
      drawShape(ctx, this.live.shape, this.live.a, this.live.b, c, this.live.width);
    }
    if (laserAlive) this.drawLaser(ctx, now);
  }

  drawLaser(ctx, now) {
    const pts = this.laser.filter((p) => now - p.t < 1200);
    this.laser = pts;
    if (!pts.length) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 1; i < pts.length; i++) {
      if (pts[i].start) continue;
      const a = Math.max(0, 1 - (now - pts[i].t) / 1200);
      ctx.strokeStyle = `rgba(255, 40, 60, ${a})`;
      ctx.shadowColor = 'rgba(255, 0, 40, 0.9)';
      ctx.shadowBlur = 14;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
      ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
    }
    const h = pts[pts.length - 1];
    if (now - h.t < 300) {
      ctx.fillStyle = '#ff3b4f';
      ctx.shadowBlur = 22;
      ctx.beginPath();
      ctx.arc(h.x, h.y, 9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- input (screen px)
  // Predicted end of the stroke in progress (screen px), or null.
  setTip(p) {
    this.liveTip = p && this.live && this.live.kind === 'stroke' ? this.toBoard(p[0], p[1]) : null;
  }

  begin(x, y, t = performance.now()) {
    this.liveTip = null;
    const p = this.toBoard(x, y);
    const tool = this.tool;
    if (tool === 'pen' || tool === 'highlighter') {
      this.live = { kind: 'stroke', tool, color: this.color, width: tool === 'pen' ? this.size.pen : this.size.highlighter, pts: [p] };
    } else if (tool === 'eraser') {
      this.model.eraseBegin();
      this.model.eraseMove(p, p, this.eraserRadius());
      this.erasePt = p;
    } else if (tool === 'shape') {
      this.live = { kind: 'shape', shape: this.shapeKind, color: this.color, width: this.size.pen, a: p, b: p };
    } else if (tool === 'laser') {
      this.laser.push({ x: p[0], y: p[1], t, start: true });
    } else if (tool === 'text') {
      if (this.onText) this.onText(p);
    }
    this.active = tool;
  }

  move(x, y, t = performance.now()) {
    const p = this.toBoard(x, y);
    if (this.active === 'pen' || this.active === 'highlighter') {
      if (this.live) this.live.pts.push(p);
    } else if (this.active === 'eraser') {
      if (this.erasePt) this.model.eraseMove(this.erasePt, p, this.eraserRadius());
      this.erasePt = p;
    } else if (this.active === 'shape') {
      if (this.live) this.live.b = p;
    } else if (this.active === 'laser') {
      this.laser.push({ x: p[0], y: p[1], t });
    }
  }

  end() {
    this.liveTip = null;
    const a = this.active;
    this.active = null;
    if ((a === 'pen' || a === 'highlighter') && this.live) {
      const l = this.live;
      this.live = null;
      if (l.pts.length) this.model.add(makeStroke(l.pts, { color: l.color, width: l.width, tool: l.tool }));
    } else if (a === 'eraser') {
      this.model.eraseEnd();
      this.erasePt = null;
    } else if (a === 'shape' && this.live) {
      const l = this.live;
      this.live = null;
      if (Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]) > 8) this.model.add(makeShape(l.shape, l.a, l.b, { color: l.color, width: l.width }));
    }
    this.live = null;
  }

  cancel() {
    if (this.active === 'eraser') this.model.eraseEnd();
    this.active = null;
    this.live = null;
  }

  addText(p, text, color = this.color, size = 56) {
    if (!text.trim()) return;
    this.model.add(makeText(p[0], p[1], [{ text, color }], { size }));
  }

  bindPointer() {
    const el = this.cv.live;
    let id = null;
    el.addEventListener('pointerdown', (e) => {
      if (id !== null) return;
      id = e.pointerId;
      el.setPointerCapture(id);
      this.begin(e.clientX, e.clientY, e.timeStamp);
      this.emit('pointer', { down: true });
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      for (const c of evs) this.move(c.clientX, c.clientY, c.timeStamp);
    });
    const up = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      this.end();
      this.emit('pointer', { down: false });
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  on(fn) {
    this.listeners.add(fn);
  }

  emit(kind, extra = {}) {
    for (const fn of this.listeners) fn({ kind, ...extra });
  }
}
