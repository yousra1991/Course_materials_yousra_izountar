// boardmodel.js — the board document, without drawing code: pages of immutable objects,
// partial erasing, undo / redo. Board units: a page is W x H (16:9).

export const W = 1600;
export const H = 900;

let idCounter = 1;
export const newId = (p = 'o') => `${p}${Date.now().toString(36)}${(idCounter++).toString(36)}`;

export const BACKGROUNDS = ['white', 'grid', 'seyes', 'dots', 'axes', 'black', 'green'];

export function newPage(bg = 'white') {
  return { id: newId('p'), bg: { type: bg }, objects: [] };
}

// Adds points so that two neighbours are at most `step` apart (clean partial erasing).
export function densify(pts, step = 3) {
  if (pts.length < 2) return pts.map((p) => [p[0], p[1]]);
  const out = [[pts[0][0], pts[0][1]]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.ceil(d / step);
    for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}

// Drops points closer than `min` to the last kept one (raw input is often too dense).
export function thin(pts, min = 1.2) {
  if (!pts.length) return [];
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const l = out[out.length - 1];
    if (Math.hypot(pts[i][0] - l[0], pts[i][1] - l[1]) >= min || i === pts.length - 1) out.push(pts[i]);
  }
  return out;
}

export function bbox(pts, pad = 0) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of pts) {
    if (p[0] < x0) x0 = p[0];
    if (p[1] < y0) y0 = p[1];
    if (p[0] > x1) x1 = p[0];
    if (p[1] > y1) y1 = p[1];
  }
  return [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
}

function segDist(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

export function makeStroke(pts, { color = '#111827', width = 6, tool = 'pen' } = {}) {
  const p = densify(thin(pts), 3);
  return { id: newId('s'), type: 'stroke', tool, color, width, pts: p, box: bbox(p, width / 2) };
}

// kind: line | arrow | rect | ellipse | poly (closed polygon through `pts`: triangles, quadrilaterals)
export function makeShape(kind, a, b, { color = '#111827', width = 6, pts = null } = {}) {
  const o = { id: newId('h'), type: 'shape', kind, color, width, a, b, box: bbox(pts || [a, b], width / 2 + 2) };
  if (pts) o.pts = pts;
  return o;
}

// Text: `runs` = [{text, color}], drawn on one line from (x, y) = left baseline.
export function makeText(x, y, runs, { size = 56, font = 'sans' } = {}) {
  const len = runs.reduce((n, r) => n + r.text.length, 0);
  const w = len * size * 0.58;
  return { id: newId('t'), type: 'text', x, y, runs, size, font, box: [x, y - size, x + w, y + size * 0.3] };
}

export function makeImage(x, y, w, h, src) {
  return { id: newId('i'), type: 'image', x, y, w, h, src, box: [x, y, x + w, y + h] };
}

const boxesTouch = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

// Shape outline as points (for erasing and hit tests).
export function shapeOutline(s) {
  const [ax, ay] = s.a;
  const [bx, by] = s.b;
  if (s.kind === 'rect') return [[ax, ay], [bx, ay], [bx, by], [ax, by], [ax, ay]];
  if (s.kind === 'poly' && s.pts) return [...s.pts, s.pts[0]];
  if (s.kind === 'ellipse') {
    const cx = (ax + bx) / 2;
    const cy = (ay + by) / 2;
    const rx = Math.abs(bx - ax) / 2;
    const ry = Math.abs(by - ay) / 2;
    const out = [];
    for (let i = 0; i <= 48; i++) out.push([cx + rx * Math.cos((i / 48) * 2 * Math.PI), cy + ry * Math.sin((i / 48) * 2 * Math.PI)]);
    return out;
  }
  return [[ax, ay], [bx, by]];
}

// Erases along the segment a -> b with radius r. Strokes are cut (partial erasing); shapes,
// texts and images under the eraser are removed whole. Returns a new objects array (the same
// array if nothing changed); objects are never modified.
export function eraseSegment(objects, a, b, r) {
  const eb = [Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r];
  let changed = false;
  const out = [];
  for (const o of objects) {
    if (!boxesTouch(o.box, eb)) {
      out.push(o);
      continue;
    }
    if (o.type === 'stroke') {
      const rr = r + o.width / 2;
      const runs = [];
      let cur = [];
      let hit = false;
      for (const p of o.pts) {
        if (segDist(p, a, b) <= rr) {
          hit = true;
          if (cur.length) runs.push(cur);
          cur = [];
        } else cur.push(p);
      }
      if (cur.length) runs.push(cur);
      if (!hit) {
        out.push(o);
        continue;
      }
      changed = true;
      for (const run of runs) {
        if (run.length < 2 && o.pts.length > 1) continue; // drop crumbs
        out.push({ ...o, id: newId('s'), pts: run, box: bbox(run, o.width / 2) });
      }
    } else if (o.type === 'shape') {
      const pts = densify(shapeOutline(o), 4);
      if (pts.some((p) => segDist(p, a, b) <= r + o.width / 2)) changed = true;
      else out.push(o);
    } else {
      // text, image: removed when the eraser passes over their box
      const [x0, y0, x1, y1] = o.box;
      const inside = (p) => p[0] >= x0 - r && p[0] <= x1 + r && p[1] >= y0 - r && p[1] <= y1 + r;
      if (inside(a) || inside(b) || inside([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])) changed = true;
      else out.push(o);
    }
  }
  return changed ? out : objects;
}

export class BoardModel {
  constructor() {
    this.pages = [newPage()];
    this.current = 0;
    this.undoStack = [];
    this.redoStack = [];
    this.listeners = new Set();
  }

  get page() {
    return this.pages[this.current];
  }

  on(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(kind, extra = {}) {
    for (const fn of this.listeners) fn({ kind, ...extra });
  }

  // Replaces the objects of a page as one undoable step.
  commit(pageIndex, objects, label = '') {
    const page = this.pages[pageIndex];
    if (objects === page.objects) return false;
    this.undoStack.push({ type: 'objects', page: page.id, before: page.objects, after: objects, label });
    if (this.undoStack.length > 300) this.undoStack.shift();
    this.redoStack = [];
    page.objects = objects;
    this.emit('objects', { page: pageIndex });
    return true;
  }

  add(obj) {
    return this.commit(this.current, [...this.page.objects, obj], 'add');
  }

  clearPage() {
    if (!this.page.objects.length) return false;
    return this.commit(this.current, [], 'clear');
  }

  // Live erasing: begin, segments (not undoable one by one), end (one undo step).
  eraseBegin() {
    this.erasing = { page: this.current, before: this.page.objects };
  }

  eraseMove(a, b, r) {
    if (!this.erasing) this.eraseBegin();
    const page = this.pages[this.erasing.page];
    const next = eraseSegment(page.objects, a, b, r);
    if (next !== page.objects) {
      page.objects = next;
      this.emit('objects', { page: this.erasing.page, live: true });
    }
  }

  eraseEnd() {
    if (!this.erasing) return;
    const { page: pi, before } = this.erasing;
    this.erasing = null;
    const page = this.pages[pi];
    if (page.objects !== before) {
      this.undoStack.push({ type: 'objects', page: page.id, before, after: page.objects, label: 'erase' });
      this.redoStack = [];
      this.emit('objects', { page: pi });
    }
  }

  pageIndexById(id) {
    return this.pages.findIndex((p) => p.id === id);
  }

  apply(op, dir) {
    if (op.type === 'objects') {
      const pi = this.pageIndexById(op.page);
      if (pi < 0) return false;
      this.pages[pi].objects = dir < 0 ? op.before : op.after;
      if (pi !== this.current) this.goto(pi);
      this.emit('objects', { page: pi });
      return true;
    }
    if (op.type === 'bg') {
      const pi = this.pageIndexById(op.page);
      if (pi < 0) return false;
      this.pages[pi].bg = dir < 0 ? op.before : op.after;
      if (pi !== this.current) this.goto(pi);
      this.emit('bg', { page: pi });
      return true;
    }
    if (op.type === 'pages') {
      this.pages = dir < 0 ? op.before : op.after;
      this.current = Math.min(dir < 0 ? op.curBefore : op.curAfter, this.pages.length - 1);
      this.emit('pages');
      return true;
    }
    return false;
  }

  undo() {
    if (this.erasing) this.eraseEnd();
    const op = this.undoStack.pop();
    if (!op) return false;
    this.apply(op, -1);
    this.redoStack.push(op);
    return true;
  }

  redo() {
    const op = this.redoStack.pop();
    if (!op) return false;
    this.apply(op, +1);
    this.undoStack.push(op);
    return true;
  }

  setBackground(bg) {
    const page = this.page;
    const before = page.bg;
    const after = typeof bg === 'string' ? { type: bg } : bg;
    if (before.type === after.type && before.src === after.src) return false;
    page.bg = after;
    this.undoStack.push({ type: 'bg', page: page.id, before, after });
    this.redoStack = [];
    this.emit('bg', { page: this.current });
    return true;
  }

  pagesOp(mutate) {
    const before = this.pages.slice();
    const curBefore = this.current;
    mutate();
    this.undoStack.push({ type: 'pages', before, after: this.pages.slice(), curBefore, curAfter: this.current });
    this.redoStack = [];
    this.emit('pages');
  }

  addPage(bg) {
    this.pagesOp(() => {
      // a new page keeps the background of the current one (a plain one after a PDF page)
      const type = bg || (this.page.bg.type === 'image' ? 'white' : this.page.bg.type);
      this.pages.splice(this.current + 1, 0, newPage(type));
      this.current += 1;
    });
  }

  insertPages(list) {
    this.pagesOp(() => {
      this.pages.splice(this.current + 1, 0, ...list);
      this.current += 1;
    });
  }

  deletePage() {
    if (this.pages.length === 1) return this.clearPage();
    this.pagesOp(() => {
      this.pages.splice(this.current, 1);
      this.current = Math.min(this.current, this.pages.length - 1);
    });
    return true;
  }

  goto(i) {
    const n = Math.max(0, Math.min(this.pages.length - 1, i));
    if (n === this.current) return false;
    if (this.erasing) this.eraseEnd();
    this.current = n;
    this.emit('page');
    return true;
  }

  next() {
    return this.goto(this.current + 1);
  }

  prev() {
    return this.goto(this.current - 1);
  }

  // Plain data for saving (images are referenced by id).
  toJSON() {
    return { version: 1, current: this.current, pages: this.pages.map((p) => ({ id: p.id, bg: p.bg, objects: p.objects })) };
  }

  load(data) {
    if (!data || !Array.isArray(data.pages) || !data.pages.length) return false;
    this.pages = data.pages.map((p) => ({ id: p.id || newId('p'), bg: p.bg || { type: 'white' }, objects: p.objects || [] }));
    this.current = Math.min(data.current || 0, this.pages.length - 1);
    this.undoStack = [];
    this.redoStack = [];
    this.emit('pages');
    return true;
  }
}
