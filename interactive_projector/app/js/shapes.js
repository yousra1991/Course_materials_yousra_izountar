// shapes.js — turns a hand-drawn stroke into a clean shape ("Formes nettes"): a straight line,
// an arrow, a circle or an ellipse, a rectangle, a triangle or another quadrilateral. Pure
// (no DOM). Small strokes (letters, digits) are never changed: only strokes whose box is at least
// `minSize` board units across are looked at, and the stroke is kept when no shape fits well.

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export const SHAPE_OPTIONS = {
  minSize: 140, // board units (the page is 1600 x 900)
  lineDev: 0.06, // straight line: farthest point from the chord / chord length
  lineLen: 1.12, // and path length / chord length
  snapDeg: 7, // a line this close to horizontal or vertical becomes exactly so
  closedGap: 0.22, // closed shape: gap between the ends / box diagonal
  ellipseDev: 0.085, // mean distance to the ellipse of the box, in radii
  circleRatio: 1.22, // rx / ry below this: a circle
  cornerTurnDeg: 32, // a vertex turning less than this is not a corner
  axisDeg: 13, // a quadrilateral with all sides this close to the axes is a rectangle
};

// moving average over 5 points: hand jitter must not count as length
function smooth(pts) {
  return pts.map((_, i) => {
    let x = 0, y = 0, n = 0;
    for (let k = Math.max(0, i - 2); k <= Math.min(pts.length - 1, i + 2); k++) {
      x += pts[k][0];
      y += pts[k][1];
      n++;
    }
    return [x / n, y / n];
  });
}

function pathLength(pts) {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += dist(pts[i - 1], pts[i]);
  return l;
}

function segDist(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  if (!l2) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

// Ramer-Douglas-Peucker: the vertices of an open polyline.
export function simplify(pts, eps) {
  if (pts.length < 3) return pts.slice();
  let best = -1;
  let bi = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = segDist(pts[i], pts[0], pts[pts.length - 1]);
    if (d > best) {
      best = d;
      bi = i;
    }
  }
  if (best <= eps) return [pts[0], pts[pts.length - 1]];
  const left = simplify(pts.slice(0, bi + 1), eps);
  return left.slice(0, -1).concat(simplify(pts.slice(bi), eps));
}

function turnDeg(a, b, c) {
  const u = [b[0] - a[0], b[1] - a[1]];
  const v = [c[0] - b[0], c[1] - b[1]];
  const nu = Math.hypot(u[0], u[1]);
  const nv = Math.hypot(v[0], v[1]);
  if (!nu || !nv) return 0;
  const cos = Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (nu * nv)));
  return (Math.acos(cos) * 180) / Math.PI;
}

// Corners of a closed path: simplified, then vertices that hardly turn or sit too close are dropped.
function corners(pts, D, o) {
  // split at the point farthest from the start, so the start (often mid-side) is not forced in
  let far = 0;
  for (let i = 1; i < pts.length; i++) if (dist(pts[i], pts[0]) > dist(pts[far], pts[0])) far = i;
  const eps = 0.055 * D;
  const ring = simplify(pts.slice(0, far + 1), eps).slice(0, -1).concat(simplify(pts.slice(far).concat([pts[0]]), eps).slice(0, -1));
  let v = ring;
  for (let pass = 0; pass < 6; pass++) {
    const n = v.length;
    if (n < 3) return v;
    // merge vertices closer than 12 % of the diagonal
    let merged = false;
    for (let i = 0; i < n && !merged; i++) {
      const j = (i + 1) % n;
      if (dist(v[i], v[j]) < 0.12 * D) {
        const m = [(v[i][0] + v[j][0]) / 2, (v[i][1] + v[j][1]) / 2];
        v = v.filter((_, k) => k !== i && k !== j);
        v.splice(Math.min(i, v.length), 0, m);
        merged = true;
      }
    }
    if (merged) continue;
    // drop the vertex that turns least, if it turns less than cornerTurnDeg
    let worst = -1;
    let wt = Infinity;
    for (let i = 0; i < n; i++) {
      const t = turnDeg(v[(i - 1 + n) % n], v[i], v[(i + 1) % n]);
      if (t < wt) {
        wt = t;
        worst = i;
      }
    }
    if (wt >= o.cornerTurnDeg) return v;
    v = v.filter((_, k) => k !== worst);
  }
  return v;
}

function snapLine(a, b, o) {
  const ang = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  const m = ((ang % 90) + 90) % 90;
  if (m < o.snapDeg || m > 90 - o.snapDeg) {
    const horiz = Math.abs(Math.cos((ang * Math.PI) / 180)) > 0.7;
    if (horiz) {
      const y = (a[1] + b[1]) / 2;
      return [[a[0], y], [b[0], y]];
    }
    const x = (a[0] + b[0]) / 2;
    return [[x, a[1]], [x, b[1]]];
  }
  return [a, b];
}

function asArrow(pts, L, D) {
  const v = simplify(pts, 0.05 * D);
  if (v.length < 3) return null;
  const shaft = dist(v[0], v[1]);
  if (shaft < 0.5 * L || shaft < 0.6 * D) return null;
  // everything after the shaft is a short head around its end
  for (const p of v.slice(2)) if (dist(p, v[1]) > 0.42 * shaft) return null;
  const back = [v[0][0] - v[1][0], v[0][1] - v[1][1]];
  const h = [v[2][0] - v[1][0], v[2][1] - v[1][1]];
  const ang = (Math.acos((back[0] * h[0] + back[1] * h[1]) / (Math.hypot(...back) * Math.hypot(...h) || 1)) * 180) / Math.PI;
  if (ang < 12 || ang > 75 || Math.hypot(...h) < 0.08 * shaft) return null;
  return { kind: 'arrow', a: v[0], b: v[1] };
}

// pts: [[x, y], ...] in board units. Returns null (keep the stroke) or
// {kind: 'line'|'arrow'|'ellipse'|'rect', a, b} or {kind: 'poly', a, b, pts}.
export function recognize(pts, options = {}) {
  const o = { ...SHAPE_OPTIONS, ...options };
  if (!pts || pts.length < 6) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  const D = Math.hypot(x1 - x0, y1 - y0);
  if (D < o.minSize) return null;
  const L = pathLength(smooth(pts));
  const first = pts[0];
  const last = pts[pts.length - 1];
  const chord = dist(first, last);

  // straight line
  if (chord > 0.5 * D) {
    let dev = 0;
    for (const p of pts) dev = Math.max(dev, segDist(p, first, last));
    if (dev <= o.lineDev * chord && L <= o.lineLen * chord) {
      const [a, b] = snapLine(first, last, o);
      return { kind: 'line', a, b };
    }
  }

  if (chord <= o.closedGap * D && L > 1.5 * D) {
    // ellipse of the bounding box
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    let rx = (x1 - x0) / 2;
    let ry = (y1 - y0) / 2;
    if (rx > 4 && ry > 4) {
      let dev = 0;
      for (const [x, y] of pts) dev += Math.abs(Math.hypot((x - cx) / rx, (y - cy) / ry) - 1);
      dev /= pts.length;
      if (dev <= o.ellipseDev) {
        if (Math.max(rx, ry) / Math.min(rx, ry) < o.circleRatio) rx = ry = (rx + ry) / 2;
        return { kind: 'ellipse', a: [cx - rx, cy - ry], b: [cx + rx, cy + ry] };
      }
    }
    const v = corners(pts, D, o);
    if (v.length === 3) return poly(v);
    if (v.length === 4) {
      const axis = v.every((p, i) => {
        const q = v[(i + 1) % 4];
        const ang = (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI;
        const m = ((ang % 90) + 90) % 90;
        return m < o.axisDeg || m > 90 - o.axisDeg;
      });
      if (axis) {
        const xs = v.map((p) => p[0]).sort((a, b) => a - b);
        const ys = v.map((p) => p[1]).sort((a, b) => a - b);
        // each side at the mean of its two corners
        return { kind: 'rect', a: [(xs[0] + xs[1]) / 2, (ys[0] + ys[1]) / 2], b: [(xs[2] + xs[3]) / 2, (ys[2] + ys[3]) / 2] };
      }
      return poly(v);
    }
    return null;
  }
  return asArrow(pts, L, D);
}

function poly(v) {
  const xs = v.map((p) => p[0]);
  const ys = v.map((p) => p[1]);
  return { kind: 'poly', a: [Math.min(...xs), Math.min(...ys)], b: [Math.max(...xs), Math.max(...ys)], pts: v.map((p) => [p[0], p[1]]) };
}
