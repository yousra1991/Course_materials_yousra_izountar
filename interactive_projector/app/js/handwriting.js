// "Écriture nette": handwritten digits, signs and Latin letters become typed text.
// Pure module (no DOM). A burst of pen strokes is split into lines, then characters (strokes
// that overlap horizontally, plus dots and accents); each character is matched with templates by
// the $P point-cloud recognizer (Vatavu, Anthony and Wobbrock, 2012), which ignores stroke order
// and direction. Look-alikes (c/C, p/P, o/0, l/1, x/×) are settled by the height and position of
// the character on its line and by its neighbours. A line is converted only when every
// character is recognised with confidence; otherwise it stays handwritten.

export const INK_OPTIONS = {
  pause: 1100, // ms without writing before the line is converted
  maxChar: 260, // board units: a stroke larger than this is a drawing, not a character
  minChar: 14, // a character smaller than this (except dots) is ignored
  maxDist: 1.6, // $P distance above which a character is not recognised (the line stays handwritten)
  maxInk: 6.5, // ink length / size: above, a scribble or shading, not a character
  minMargin: 0, // the best class must beat the next one (another symbol) by this much
};

// ------------------------------------------------------------------ $P recognizer
const N = 32;

function resample(pts, n) {
  // pts: [{x, y, id}] in writing order; equidistant points along each stroke
  let len = 0;
  for (let i = 1; i < pts.length; i++) if (pts[i].id === pts[i - 1].id) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  if (len === 0) return Array.from({ length: n }, () => ({ ...pts[0] }));
  const I = len / (n - 1);
  const src = pts.map((p) => ({ ...p }));
  const out = [{ ...src[0] }];
  let D = 0;
  for (let i = 1; i < src.length; i++) {
    if (src[i].id !== src[i - 1].id) continue;
    const d = Math.hypot(src[i].x - src[i - 1].x, src[i].y - src[i - 1].y);
    if (D + d >= I && d > 0) {
      const t = (I - D) / d;
      const q = { x: src[i - 1].x + t * (src[i].x - src[i - 1].x), y: src[i - 1].y + t * (src[i].y - src[i - 1].y), id: src[i].id };
      out.push(q);
      src.splice(i, 0, q);
      D = 0;
    } else D += d;
  }
  while (out.length < n) out.push({ ...src[src.length - 1] });
  return out.slice(0, n);
}

// strokes: [[[x, y], ...], ...] -> N points, centred, scaled to a unit box (aspect kept)
export function cloud(strokes) {
  const pts = [];
  strokes.forEach((s, id) => {
    // a dot (one point) still counts: two points close together
    const ss = s.length === 1 ? [s[0], [s[0][0] + 0.01, s[0][1] + 0.01]] : s;
    for (const p of ss) pts.push({ x: p[0], y: p[1], id });
  });
  const r = resample(pts, N);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of r) {
    x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
  }
  const k = Math.max(x1 - x0, y1 - y0) || 1;
  const s = r.map((p) => ({ x: (p.x - x0) / k, y: (p.y - y0) / k }));
  const cx = s.reduce((a, p) => a + p.x, 0) / N;
  const cy = s.reduce((a, p) => a + p.y, 0) / N;
  return s.map((p) => ({ x: p.x - cx, y: p.y - cy }));
}

function cloudDistance(a, b, start, best) {
  const used = new Array(N).fill(false);
  let sum = 0;
  let i = start;
  do {
    let min = Infinity;
    let idx = -1;
    for (let j = 0; j < N; j++) {
      if (used[j]) continue;
      const d = Math.hypot(a[i].x - b[j].x, a[i].y - b[j].y);
      if (d < min) {
        min = d;
        idx = j;
      }
    }
    used[idx] = true;
    const w = 1 - ((i - start + N) % N) / N;
    sum += w * min;
    if (sum >= best) return sum;
    i = (i + 1) % N;
  } while (i !== start);
  return sum;
}

export function pDistance(a, b, best = Infinity) {
  const step = Math.floor(Math.pow(N, 0.5));
  let min = best;
  for (let i = 0; i < N; i += step) {
    min = Math.min(min, cloudDistance(a, b, i, min), cloudDistance(b, a, i, min));
  }
  return min;
}

// ------------------------------------------------------------------ templates
// Coordinates: x to the right, y down; capitals and digits from 0 to 1, x-height from 0.45,
// descenders to 1.4. Several styles per symbol.
const arc = (cx, cy, rx, ry, a0, a1, n = 14) => Array.from({ length: n + 1 }, (_, i) => {
  const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
  return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
});
const dot = (x, y) => [[x, y], [x + 0.01, y + 0.01]];
const O = (cx, cy, rx, ry) => arc(cx, cy, rx, ry, -90, 270, 20);
const bowl = (x = 0.27) => O(x, 0.73, 0.23, 0.27); // a round x-height bowl

const T = {
  0: [[O(0.3, 0.5, 0.28, 0.5)]],
  1: [[[[0.1, 0.22], [0.35, 0], [0.35, 1]]], [[[0.3, 0], [0.3, 1]]], [[[0.12, 0.22], [0.35, 0], [0.35, 1]], [[0.12, 1], [0.58, 1]]]],
  2: [[[...arc(0.3, 0.27, 0.26, 0.27, 190, 365), [0.02, 1], [0.62, 1]]], [[[0.04, 0.25], [0.16, 0.06], [0.32, 0], [0.5, 0.08], [0.56, 0.26], [0.47, 0.46], [0.25, 0.7], [0.02, 1], [0.62, 1]]]],
  3: [[[...arc(0.3, 0.26, 0.27, 0.26, 200, 450), ...arc(0.3, 0.74, 0.3, 0.26, -90, 160)]], [[[0.05, 0], [0.55, 0], [0.25, 0.42], ...arc(0.3, 0.72, 0.3, 0.28, -90, 160)]]],
  4: [[[[0.45, 0], [0, 0.68], [0.62, 0.68]], [[0.48, 0.3], [0.48, 1]]], [[[0.08, 0], [0.04, 0.6], [0.6, 0.6]], [[0.45, 0.2], [0.45, 1]]], [[[0.48, 1], [0.48, 0], [0, 0.68], [0.64, 0.68]]]],
  5: [[[[0.55, 0], [0.12, 0], [0.08, 0.43], ...arc(0.3, 0.7, 0.29, 0.3, -130, 150)]], [[[0.12, 0], [0.08, 0.43], ...arc(0.3, 0.7, 0.29, 0.3, -130, 150)], [[0.12, 0], [0.56, 0]]]],
  6: [[[[0.52, 0.03], [0.3, 0.12], [0.12, 0.35], [0.06, 0.62], ...arc(0.3, 0.73, 0.25, 0.27, 180, 540)]]],
  7: [[[[0, 0.02], [0.6, 0.02], [0.2, 1]]], [[[0, 0.02], [0.6, 0.02], [0.2, 1]], [[0.15, 0.52], [0.5, 0.52]]]],
  8: [[[[0.52, 0.14], [0.32, 0], [0.1, 0.08], [0.08, 0.29], [0.3, 0.45], [0.52, 0.6], [0.57, 0.83], [0.4, 1], [0.17, 1], [0.03, 0.83], [0.09, 0.6], [0.3, 0.45], [0.49, 0.31], [0.54, 0.16]]], [[O(0.3, 0.23, 0.21, 0.23), O(0.3, 0.73, 0.27, 0.27)]]],
  9: [[[...arc(0.3, 0.27, 0.26, 0.27, 0, 360), [0.56, 0.55], [0.48, 0.85], [0.28, 1], [0.06, 0.93]]], [[O(0.3, 0.27, 0.26, 0.27), [[0.56, 0.2], [0.56, 1]]]]],
  '+': [[[[0.3, 0.2], [0.3, 0.8]], [[0, 0.5], [0.6, 0.5]]]],
  '−': [[[[0, 0.5], [0.6, 0.5]]]],
  '×': [[[[0.05, 0.3], [0.45, 0.7]], [[0.45, 0.3], [0.05, 0.7]]]],
  '÷': [[[[0, 0.5], [0.6, 0.5]], dot(0.3, 0.25), dot(0.3, 0.75)]],
  '=': [[[[0.02, 0.38], [0.58, 0.38]], [[0.02, 0.66], [0.58, 0.66]]]],
  '(': [[arc(0.45, 0.5, 0.4, 0.55, 120, 240)]],
  ')': [[arc(0, 0.5, 0.4, 0.55, -60, 60)]],
  '/': [[[[0.5, 0], [0, 1]]]],
  a: [[[...arc(0.27, 0.73, 0.23, 0.27, -20, 345), [0.5, 0.45], [0.5, 1]]], [[bowl(), [[0.5, 0.45], [0.5, 1]]]], [[[[0.08, 0.52], [0.25, 0.45], [0.43, 0.5], [0.48, 0.65], [0.48, 1]], arc(0.27, 0.83, 0.22, 0.16, 0, 360)]]],
  b: [[[[0.05, 0], [0.05, 1]], bowl(0.28)], [[[[0.05, 0], [0.05, 1], ...arc(0.28, 0.73, 0.23, 0.27, 180, 540)]]]],
  c: [[arc(0.27, 0.73, 0.25, 0.27, -40, -320)]],
  d: [[bowl(), [[0.5, 0], [0.5, 1]]], [[[...arc(0.27, 0.73, 0.23, 0.27, 0, 360), [0.5, 0], [0.5, 1]]]]],
  e: [[[[0.04, 0.73], [0.5, 0.73], ...arc(0.27, 0.73, 0.23, 0.27, 0, -320)]]],
  f: [[[[0.48, 0.05], [0.35, 0], [0.22, 0.1], [0.2, 1]], [[0.04, 0.46], [0.44, 0.46]]]],
  g: [[bowl(), [[0.5, 0.45], [0.5, 1.25], [0.36, 1.4], [0.12, 1.32]]], [[[...arc(0.27, 0.73, 0.23, 0.27, 0, 360), [0.5, 1.25], [0.36, 1.4], [0.12, 1.32]]]]],
  h: [[[[0.05, 0], [0.05, 1]], [[0.05, 0.65], [0.2, 0.47], [0.4, 0.47], [0.5, 0.6], [0.5, 1]]], [[[[0.05, 0], [0.05, 1], [0.05, 0.65], [0.2, 0.47], [0.4, 0.47], [0.5, 0.6], [0.5, 1]]]]],
  i: [[[[0.1, 0.45], [0.1, 1]], dot(0.1, 0.22)]],
  j: [[[[0.3, 0.45], [0.3, 1.25], [0.16, 1.4], [0, 1.3]], dot(0.3, 0.22)]],
  k: [[[[0.05, 0], [0.05, 1]], [[0.45, 0.45], [0.05, 0.76], [0.45, 1]]], [[[[0.05, 0], [0.05, 1]], [[0.45, 0.45], [0.05, 0.76]], [[0.18, 0.68], [0.45, 1]]]]],
  l: [[[[0.1, 0], [0.1, 1]]]],
  m: [[[[0.05, 1], [0.05, 0.45], [0.05, 0.6], [0.17, 0.46], [0.3, 0.55], [0.3, 1], [0.3, 0.55], [0.43, 0.46], [0.55, 0.55], [0.55, 1]]]],
  n: [[[[0.05, 1], [0.05, 0.45], [0.05, 0.6], [0.2, 0.46], [0.38, 0.48], [0.45, 0.6], [0.45, 1]]]],
  o: [[O(0.25, 0.73, 0.23, 0.27)]],
  p: [[[[0.05, 0.45], [0.05, 1.4]], bowl(0.28)], [[[[0.05, 1.4], [0.05, 0.45], ...arc(0.28, 0.73, 0.23, 0.27, 180, 540)]]]],
  q: [[bowl(), [[0.5, 0.45], [0.5, 1.4]]]],
  r: [[[[0.05, 1], [0.05, 0.45], [0.05, 0.65], [0.18, 0.49], [0.36, 0.46]]]],
  s: [[[[0.42, 0.5], [0.3, 0.45], [0.12, 0.48], [0.08, 0.6], [0.25, 0.72], [0.42, 0.82], [0.4, 0.95], [0.25, 1], [0.05, 0.95]]]],
  t: [[[[0.2, 0.12], [0.2, 0.92], [0.3, 1], [0.42, 0.97]], [[0.04, 0.45], [0.4, 0.45]]], [[[[0.2, 0.12], [0.2, 1]], [[0.04, 0.45], [0.4, 0.45]]]]],
  u: [[[[0.05, 0.45], [0.05, 0.85], [0.15, 1], [0.32, 1], [0.45, 0.85], [0.45, 0.45], [0.45, 1]]]],
  v: [[[[0, 0.45], [0.25, 1], [0.5, 0.45]]]],
  w: [[[[0, 0.45], [0.17, 1], [0.35, 0.6], [0.53, 1], [0.7, 0.45]]]],
  x: [[[[0, 0.45], [0.45, 1]], [[0.45, 0.45], [0, 1]]]],
  y: [[[[0, 0.45], [0.25, 1]], [[0.5, 0.45], [0.18, 1.4]]], [[[[0.05, 0.45], [0.05, 0.85], [0.2, 1], [0.45, 0.85]], [[0.45, 0.45], [0.45, 1.25], [0.3, 1.4], [0.08, 1.3]]]]],
  z: [[[[0.02, 0.45], [0.45, 0.45], [0.02, 1], [0.47, 1]]]],
  A: [[[[0, 1], [0.32, 0], [0.64, 1]], [[0.14, 0.62], [0.5, 0.62]]]],
  B: [[[[0.05, 0], [0.05, 1]], [[0.05, 0], [0.35, 0], [0.5, 0.12], [0.48, 0.38], [0.3, 0.48], [0.05, 0.48], [0.4, 0.48], [0.58, 0.62], [0.56, 0.88], [0.38, 1], [0.05, 1]]]],
  C: [[arc(0.36, 0.5, 0.34, 0.5, -45, -315)]],
  D: [[[[0.05, 0], [0.05, 1]], [[0.05, 0], [0.3, 0], [0.55, 0.2], [0.6, 0.5], [0.55, 0.8], [0.3, 1], [0.05, 1]]]],
  E: [[[[0.5, 0], [0.05, 0], [0.05, 1], [0.5, 1]], [[0.05, 0.5], [0.42, 0.5]]]],
  F: [[[[0.5, 0], [0.05, 0], [0.05, 1]], [[0.05, 0.48], [0.4, 0.48]]]],
  G: [[[...arc(0.36, 0.5, 0.34, 0.5, -45, -325), [0.7, 0.55], [0.45, 0.55]]]],
  H: [[[[0.05, 0], [0.05, 1]], [[0.55, 0], [0.55, 1]], [[0.05, 0.5], [0.55, 0.5]]]],
  J: [[[[0.45, 0], [0.45, 0.78], [0.35, 0.97], [0.18, 1], [0.05, 0.85]]]],
  K: [[[[0.05, 0], [0.05, 1]], [[0.55, 0], [0.05, 0.56], [0.58, 1]]]],
  L: [[[[0.05, 0], [0.05, 1], [0.5, 1]]]],
  M: [[[[0.02, 1], [0.08, 0], [0.38, 0.7], [0.68, 0], [0.74, 1]]]],
  N: [[[[0.05, 1], [0.05, 0], [0.55, 1], [0.55, 0]]]],
  P: [[[[0.05, 1], [0.05, 0], [0.35, 0], [0.52, 0.12], [0.52, 0.36], [0.35, 0.5], [0.05, 0.5]]], [[[[0.05, 1], [0.05, 0]], [[0.05, 0], [0.35, 0], [0.52, 0.12], [0.52, 0.36], [0.35, 0.5], [0.05, 0.5]]]]],
  Q: [[O(0.36, 0.5, 0.34, 0.5), [[0.42, 0.75], [0.74, 1.05]]]],
  R: [[[[0.05, 1], [0.05, 0], [0.35, 0], [0.52, 0.12], [0.52, 0.36], [0.35, 0.5], [0.05, 0.5], [0.55, 1]]], [[[[0.05, 1], [0.05, 0]], [[0.05, 0], [0.35, 0], [0.52, 0.12], [0.52, 0.36], [0.35, 0.5], [0.05, 0.5]], [[0.25, 0.5], [0.58, 1]]]]],
  S: [[[[0.55, 0.12], [0.4, 0], [0.15, 0.03], [0.05, 0.2], [0.2, 0.42], [0.45, 0.58], [0.58, 0.78], [0.48, 0.97], [0.25, 1], [0.02, 0.88]]]],
  T: [[[[0, 0], [0.6, 0]], [[0.3, 0], [0.3, 1]]]],
  U: [[[[0.05, 0], [0.05, 0.75], [0.2, 1], [0.42, 1], [0.57, 0.75], [0.57, 0]]]],
  V: [[[[0, 0], [0.32, 1], [0.64, 0]]]],
  W: [[[[0, 0], [0.2, 1], [0.42, 0.3], [0.64, 1], [0.84, 0]]]],
  X: [[[[0, 0], [0.6, 1]], [[0.6, 0], [0, 1]]]],
  Y: [[[[0, 0], [0.3, 0.5], [0.6, 0]], [[0.3, 0.5], [0.3, 1]]], [[[[0, 0], [0.3, 0.5]], [[0.6, 0], [0.12, 1]]]]],
  Z: [[[[0.02, 0], [0.58, 0], [0.02, 1], [0.6, 1]]]],
};
// a style written [[strokes]] instead of [strokes]: one level less
for (const k of Object.keys(T)) {
  T[k] = T[k].map((v) => {
    let w = v;
    while (w.length === 1 && Array.isArray(w[0][0]) && Array.isArray(w[0][0][0])) w = w[0];
    return w;
  });
}

// accented letters: the letter and a small stroke above it
const acute = [[0.2, 0.32], [0.36, 0.16]];
const grave = [[0.14, 0.16], [0.3, 0.32]];
const circ = [[0.1, 0.32], [0.25, 0.16], [0.4, 0.32]];
const plus = (k, extra) => T[k].map((v) => [...v, extra]);
Object.assign(T, {
  é: plus('e', acute), è: plus('e', grave), ê: plus('e', circ), à: plus('a', grave), ù: plus('u', grave),
  ç: plus('c', [[0.26, 1], [0.3, 1.18], [0.16, 1.3]]),
});

// what each symbol is, and where it sits on the line: x = x-height only, a = ascends (capitals,
// digits, b d f h k l t), d = descends, m = middle of the line (operators)
const KIND = {};
for (const k of Object.keys(T)) {
  if (/[0-9]/.test(k)) KIND[k] = { type: 'digit', pos: 'a' };
  else if ('+−×÷=/'.includes(k)) KIND[k] = { type: 'op', pos: 'm' };
  else if ('()'.includes(k)) KIND[k] = { type: 'op', pos: 'a' };
  else if (/[A-Z]/.test(k) || 'bdhklt'.includes(k) || 'f' === k) KIND[k] = { type: 'letter', pos: 'a' };
  else if ('gpqyj'.includes(k)) KIND[k] = { type: 'letter', pos: 'd' };
  else KIND[k] = { type: 'letter', pos: 'x' };
}
KIND['é'].pos = KIND['è'].pos = KIND['ê'].pos = KIND['à'].pos = KIND['ù'].pos = 'x';
KIND['ç'].pos = 'd';
export const SYMBOLS = Object.keys(T);
export const TEMPLATE_STROKES = T; // for the synthetic writer of the tests

const TEMPLATES = [];
const pathLen = (st) => st.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - st[i][0], p[1] - st[i][1]), 0);
for (const [k, variants] of Object.entries(T)) for (const strokes of variants) TEMPLATES.push({ k, cloud: cloud(strokes), dots: strokes.filter((st) => pathLen(st) < 0.05).length });

// ------------------------------------------------------------------ segmentation
const boxOf = (pts) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
};
const median = (a) => {
  const s = [...a].sort((p, q) => p - q);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};

// strokes: [{id, pts}] -> lines of characters: [{chars: [{strokes, box}], box}]
export function segment(strokes, o = INK_OPTIONS) {
  const items = strokes.map((s) => ({ ...s, box: boxOf(s.pts) })).filter((s) => Math.max(s.box[2] - s.box[0], s.box[3] - s.box[1]) <= o.maxChar);
  if (!items.length) return [];
  const hOf = (s) => s.box[3] - s.box[1];
  const sizeOf = (s) => Math.max(s.box[2] - s.box[0], hOf(s));
  const biggest = Math.max(...items.map(sizeOf));
  // dots (i, j, ÷): tiny strokes, placed after the lines are made
  const isDot = (s) => sizeOf(s) < Math.max(6, 0.16 * biggest);
  // lines: the tallest strokes first; a stroke joins the line it overlaps vertically, a flat one
  // (a bar, a minus) the line around its centre, a small one above a line (an accent) that line
  const lines = [];
  const isMark = (s) => sizeOf(s) < 0.4 * biggest;
  const order = items.filter((q) => !isDot(q)).sort((a, b) => (isMark(a) - isMark(b)) || hOf(b) - hOf(a));
  for (const s of order) {
    const h = Math.max(4, hOf(s));
    const cy = (s.box[1] + s.box[3]) / 2;
    let best = null;
    let bestOv = 0;
    for (const l of lines) {
      const lh = l.y1 - l.y0;
      const ov = Math.min(l.y1, s.box[3]) - Math.max(l.y0, s.box[1]);
      let r = ov / Math.min(h, lh);
      if (cy > l.y0 - 0.1 * lh && cy < l.y1 + 0.1 * lh) r = Math.max(r, 0.5);
      if (isMark(s) && s.box[3] <= l.y0 + 0.5 * lh && s.box[3] > l.y0 - 0.7 * lh) r = Math.max(r, 0.4);
      if (r > bestOv) {
        bestOv = r;
        best = l;
      }
    }
    if (best && bestOv > 0.35) {
      best.items.push(s);
      // the line band grows with its tall strokes only (accents and descenders do not move it)
      if (best.items.length < 3) {
        best.y0 = Math.min(best.y0, s.box[1]);
        best.y1 = Math.max(best.y1, s.box[3]);
      }
    } else lines.push({ y0: s.box[1], y1: s.box[3], items: [s] });
  }
  if (!lines.length) return [];
  const result = lines.map((l) => {
    const chars = [];
    for (const s of l.items.sort((a, b) => a.box[0] - b.box[0])) {
      const w = s.box[2] - s.box[0];
      let best = null;
      let bestOv = 0;
      for (const c of chars) {
        const ov = Math.min(c.box[2], s.box[2]) - Math.max(c.box[0], s.box[0]);
        const r = ov / Math.max(4, Math.min(w, c.box[2] - c.box[0]));
        if (r > bestOv) {
          bestOv = r;
          best = c;
        }
      }
      // or a stroke that touches the last character (the stem of a 9, a d, a q)
      const last = chars[chars.length - 1];
      const lh = l.y1 - l.y0;
      if (!(best && bestOv > 0.3) && last && s.box[0] - last.box[2] < 0.1 * lh && touches(last, s, 0.07 * lh)) {
        best = last;
        bestOv = 1;
      }
      if (best && bestOv > 0.3) add(best, s);
      else chars.push({ strokes: [s], box: [...s.box] });
    }
    return { chars, y0: l.y0, y1: l.y1 };
  });
  // each dot goes to the nearest character whose top is below it, or around it
  for (const d of items.filter(isDot)) {
    const [dx, dy] = [(d.box[0] + d.box[2]) / 2, (d.box[1] + d.box[3]) / 2];
    let best = null;
    let bd = Infinity;
    for (const l of result) {
      const lh = l.y1 - l.y0;
      for (const c of l.chars) {
        const cx = (c.box[0] + c.box[2]) / 2;
        const ddx = Math.abs(dx - cx) - (c.box[2] - c.box[0]) / 2;
        const ddy = dy < c.box[1] ? c.box[1] - dy : dy > c.box[3] ? dy - c.box[3] : 0;
        if (ddx > 0.35 * lh || ddy > 0.6 * lh) continue;
        const dist = Math.max(0, ddx) + ddy;
        if (dist < bd) {
          bd = dist;
          best = c;
        }
      }
    }
    if (best) add(best, { ...d, dot: true });
  }
  for (const l of result) {
    for (const c of l.chars) {
      // the body: without dots and accents (small strokes above the largest one)
      const main = c.strokes.filter((q) => !q.dot).reduce((m, q) => (sizeOf(q) > sizeOf(m) ? q : m));
      const mh = main.box[3] - main.box[1];
      let body = c.strokes.filter((q) => !q.dot && (q === main || !(q.box[3] < main.box[1] + 0.15 * mh && sizeOf(q) < 0.6 * sizeOf(main))));
      if (!body.length) body = [main];
      c.dots = c.strokes.filter((q) => q.dot).length;
      c.body = boxOf(body.flatMap((q) => [[q.box[0], q.box[1]], [q.box[2], q.box[3]]]));
    }
    l.chars.sort((a, b) => a.box[0] - b.box[0]);
    l.box = boxOf(l.chars.flatMap((c) => [[c.box[0], c.box[1]], [c.box[2], c.box[3]]]));
  }
  return result.sort((a, b) => a.y0 - b.y0);
}

function touches(c, s, tol) {
  const step = (a) => Math.max(1, Math.floor(a.length / 24));
  for (const q of c.strokes) {
    for (let i = 0; i < q.pts.length; i += step(q.pts)) {
      for (let j = 0; j < s.pts.length; j += step(s.pts)) {
        if (Math.hypot(q.pts[i][0] - s.pts[j][0], q.pts[i][1] - s.pts[j][1]) < tol) return true;
      }
    }
  }
  return false;
}

function add(c, s) {
  c.strokes.push(s);
  c.box = [Math.min(c.box[0], s.box[0]), Math.min(c.box[1], s.box[1]), Math.max(c.box[2], s.box[2]), Math.max(c.box[3], s.box[3])];
}

// ------------------------------------------------------------------ recognition of one line
// scores of every symbol for one character: best distance per symbol
function scores(c) {
  const cl = cloud(c.strokes.map((s) => s.pts));
  // one stroke: how far apart its ends are, for its size
  let open = null;
  if (c.strokes.length === 1 && c.strokes[0].pts.length > 4) {
    const q = c.strokes[0].pts;
    open = Math.hypot(q[0][0] - q[q.length - 1][0], q[0][1] - q[q.length - 1][1]) / Math.max(1, c.box[2] - c.box[0], c.box[3] - c.box[1]);
  }
  const best = {};
  for (const t of TEMPLATES) {
    // a dot (i, j, ÷) must be there when the symbol has one, and only then
    let pen = (t.dots > 0) !== (c.dots > 0) ? 1.2 : 0;
    // c / o: an o is closed (its ends meet), a c is open on the right
    if (open !== null) {
      if ('oO0'.includes(t.k) && open > 0.3) pen += 0.6;
      if ('cC'.includes(t.k) && open < 0.12) pen += 0.6;
    }
    const d = pDistance(cl, t.cloud, (best[t.k] ?? Infinity) - pen) + pen;
    if (d < (best[t.k] ?? Infinity)) best[t.k] = d;
  }
  return best;
}

const LOOKS = [['o', 'O', '0'], ['c', 'C'], ['s', 'S'], ['v', 'V'], ['w', 'W'], ['x', 'X', '×'], ['z', 'Z'], ['u', 'U'], ['l', 'I', '1'], ['p', 'P'], ['k', 'K'], ['y', 'Y'], ['−', '/']];
const family = (k) => LOOKS.find((f) => f.includes(k)) || [k];
const typeOf = (k) => (family(k).length > 1 ? 'any' : KIND[k].type === 'letter' ? 'letter' : 'num');

export function recognizeLine(line, o = INK_OPTIONS) {
  const chars = line.chars.filter((c) => Math.max(c.box[2] - c.box[0], c.box[3] - c.box[1]) >= o.minChar);
  if (!chars.length) return null;
  // the line: baseline and height of tall characters, from the bodies (no dots, no accents)
  const B = (c) => c.body || c.box;
  const hb = (c) => B(c)[3] - B(c)[1];
  const base = median(chars.map((c) => B(c)[3]));
  const medH = median(chars.map(hb));
  const tall = Math.max(...chars.filter((c) => B(c)[3] < base + 0.25 * medH).map(hb), 1);
  const flat = (c) => hb(c) < 0.3 * (B(c)[2] - B(c)[0]);
  const varied = chars.filter((c) => !flat(c)).some((c) => hb(c) < 0.72 * tall);
  const res = [];
  for (const c of chars) {
    const sc = scores(c);
    const desc = B(c)[3] > base + 0.22 * tall;
    const isTall = hb(c) > 0.78 * tall || B(c)[1] < base - 0.78 * tall;
    for (const k of Object.keys(sc)) {
      const pos = KIND[k].pos;
      let p = 0;
      if (pos === 'd' && !desc) p += 0.5;
      if (pos !== 'd' && desc) p += 0.5;
      if (varied && pos === 'x' && isTall && !desc) p += 0.45;
      if (varied && pos === 'a' && !isTall) p += 0.45;
      sc[k] += p;
    }
    const ranked = Object.entries(sc).sort((a, b) => a[1] - b[1]);
    const [k, d] = ranked[0];
    const fam = family(k);
    const other = ranked.find(([q]) => !fam.includes(q));
    res.push({ c, k, d, margin: other ? other[1] - d : 1, ranked, isTall });
  }
  line.debug = res.map((r) => `${r.k}:${r.d.toFixed(2)}/${r.margin.toFixed(2)}`).join(' ');
  const ink = (c) => c.strokes.reduce((n, q) => n + q.pts.slice(1).reduce((m, p, i) => m + Math.hypot(p[0] - q.pts[i][0], p[1] - q.pts[i][1]), 0), 0) / Math.max(1, c.box[2] - c.box[0], c.box[3] - c.box[1]);
  if (res.some((r) => r.d > o.maxDist || r.margin < o.minMargin || ink(r.c) > o.maxInk)) return null;
  // the height of a capital, from what each character is (x-height letters are about 0.55 of it)
  const POSH = { a: 1, x: 0.55, d: 0.95, m: 0 };
  const capH = median(res.map((r) => hb(r.c) / (POSH[KIND[r.k].pos] || 0)).filter((v) => Number.isFinite(v) && v > 0)) || tall;
  const gaps = [];
  for (let i = 1; i < res.length; i++) gaps.push(res[i].c.box[0] - res[i - 1].c.box[2]);
  const space = 0.55 * capH;
  const near = (i, j) => j >= 0 && j < res.length && gaps[Math.min(i, j)] < space;
  // a letter among digits is a digit, a digit among letters a letter (B/8, G/6...), when close
  const fewLetters = res.filter((r) => typeOf(r.k) === 'letter').length <= 1;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < res.length; i++) {
      const r = res[i];
      const t = typeOf(r.k);
      if (t === 'any') continue;
      // a neighbour like 0 or 1 counts as a digit for a letter that could be a digit
      const asNum = (q) => (typeOf(q) === 'any' && t === 'letter' && fewLetters && family(q).some((x) => /[0-9]/.test(x)) ? 'num' : typeOf(q));
      const nb = [i - 1, i + 1].filter((j) => near(i, j)).map((j) => asNum(res[j].k)).filter((q) => q !== 'any');
      if (!nb.length || nb.includes(t)) continue;
      const want = nb[0];
      const alt = r.ranked.find(([q]) => typeOf(q) === want || (typeOf(q) === 'any' && want === 'num' ? KIND[q].type !== 'letter' || q === '0' || q === '1' : false));
      if (alt && alt[1] < r.d + 0.45) r.k = alt[0];
    }
  }
  const nNum = res.filter((r) => typeOf(r.k) === 'num').length;
  const nLet = res.filter((r) => typeOf(r.k) === 'letter').length;
  // digits are more usual than letters on a board when nothing tells: "100", "11"
  const numeric = nNum > nLet || nLet === 0;
  // a letter alone in a calculation (G for 9...) is a digit when one is close in shape
  if (numeric) {
    for (const r of res) {
      if (typeOf(r.k) !== 'letter') continue;
      const alt = r.ranked.find(([q]) => KIND[q].type !== 'letter');
      if (alt && alt[1] < r.d + 0.45 && !res.some((q, j) => q !== r && Math.abs(j - res.indexOf(r)) === 1 && typeOf(q.k) === 'letter')) r.k = alt[0];
    }
  }
  // without two sizes on the line, the case of c/C, s/S... follows the other letters
  const caseVotes = res.filter((r) => typeOf(r.k) === 'letter');
  const upperLine = caseVotes.length > 0 && caseVotes.filter((r) => r.k !== r.k.toLowerCase()).length > caseVotes.length / 2;
  const isDigit = (q) => q && /[0-9]/.test(q.k) && typeOf(q.k) === 'num';
  const out = [];
  for (let i = 0; i < res.length; i++) {
    const r = res[i];
    let k = r.k;
    const nearDigit = (near(i, i - 1) && isDigit(res[i - 1])) || (near(i, i + 1) && isDigit(res[i + 1]));
    const nearLetter = [i - 1, i + 1].some((j) => near(i, j) && typeOf(res[j].k) === 'letter');
    const up = varied ? r.isTall : upperLine;
    const fam = family(k);
    if (fam.includes('0')) k = nearDigit || (numeric && !nearLetter) ? '0' : up ? 'O' : 'o';
    else if (fam.includes('1')) k = nearDigit || (numeric && !nearLetter) ? '1' : up && !varied ? 'I' : 'l';
    else if (fam.includes('×')) {
      const num = (q, p) => q && (/[0-9]/.test(q.k) || q.k === p);
      k = num(res[i - 1], ')') && num(res[i + 1], '(') && !nearLetter ? '×' : up ? 'X' : 'x';
    } else if (fam.length > 1 && KIND[k].type === 'letter') {
      const lower = fam.find((q) => q === q.toLowerCase());
      const upper = fam.find((q) => q !== q.toLowerCase());
      if (lower && upper && (KIND[lower].pos !== 'd' || !varied)) k = up ? upper : lower;
    }
    // accents: the slope of the small stroke above the letter (acute /, grave \\, circumflex ^)
    const base0 = { é: 'e', è: 'e', ê: 'e', à: 'a', ù: 'u' }[k] || k;
    const acc = accentOf(r.c);
    if ('eau'.includes(base0) && base0.length === 1) {
      const table = { e: { acute: 'é', grave: 'è', circ: 'ê' }, a: { grave: 'à' }, u: { grave: 'ù' } }[base0];
      k = acc && table[acc] ? table[acc] : base0;
    }
    if (k === '−' && !numeric) k = '-';
    out.push(k);
    if (i < res.length - 1 && gaps[i] >= space && k !== '(' && res[i + 1].k !== ')') out.push(' ');
  }
  // size: tall characters are about 0.72 of the font size
  return {
    text: out.join(''),
    x: Math.min(...res.map((r) => r.c.box[0])),
    baseline: base,
    size: Math.max(16, Math.min(260, capH / 0.72)),
    ids: res.flatMap((r) => r.c.strokes.map((s) => s.id)),
  };
}

// the accent above a letter: 'acute', 'grave', 'circ' or null
function accentOf(c) {
  const body = c.body || c.box;
  const marks = c.strokes.filter((s) => !s.dot && s.box[3] < body[1] + 0.15 * (body[3] - body[1]));
  if (!marks.length) return null;
  const pts = marks[0].pts;
  const top = pts.reduce((m, p) => (p[1] < m[1] ? p : m));
  const a = pts[0];
  const b = pts[pts.length - 1];
  const w = Math.abs(b[0] - a[0]) || 1;
  // a peak in the middle: circumflex
  if (top[0] > Math.min(a[0], b[0]) + 0.25 * w && top[0] < Math.max(a[0], b[0]) - 0.25 * w && top[1] < Math.min(a[1], b[1]) - 0.2 * w) return 'circ';
  const [l, r] = a[0] < b[0] ? [a, b] : [b, a];
  return r[1] < l[1] ? 'acute' : 'grave';
}

// strokes: [{id, pts}] of one colour -> [{text, x, baseline, size, ids}] for the lines recognised
export function recognizeInk(strokes, o = INK_OPTIONS) {
  return segment(strokes, o).map((l) => recognizeLine(l, o)).filter(Boolean);
}
