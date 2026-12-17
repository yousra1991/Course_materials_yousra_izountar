// Synthetic handwriting for the tests of "Écriture nette": each character is one of the template
// styles, slanted, stretched, turned, wobbled, with strokes reversed and shuffled, at a random size.
import { TEMPLATE_STROKES } from '../../app/js/handwriting.js';

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

const densify = (pts, step) => {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let j = 1; j <= n; j++) out.push([a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]);
  }
  return out;
};

// text -> [{id, pts}] in board units, written from x on the baseline, capitals h high
export function writeLine(text, { seed = 1, x = 100, baseline = 300, h = 60, slant = null, wobble = 0.03 } = {}) {
  const r = rng(seed);
  const strokes = [];
  let cx = x;
  let id = 0;
  const sl = slant ?? (r() - 0.5) * 0.36;
  for (const ch of text) {
    if (ch === ' ') {
      cx += 0.6 * h;
      continue;
    }
    const variants = TEMPLATE_STROKES[ch];
    if (!variants) throw new Error(`no glyph for ${ch}`);
    const v = variants[Math.floor(r() * variants.length)];
    const sx = 0.85 + r() * 0.3;
    const rot = (r() - 0.5) * 0.14;
    const k = h * (0.92 + r() * 0.16);
    const ph = r() * 6;
    let maxX = 0;
    const list = v.map((st) => {
      let pts = densify(st, 0.04).map(([u, w], i) => {
        const nx = u * sx + wobble * Math.sin(i * 0.7 + ph);
        const ny = w + wobble * Math.cos(i * 0.9 + ph);
        const rx = nx * Math.cos(rot) - (ny - 1) * Math.sin(rot);
        const ry = nx * Math.sin(rot) + (ny - 1) * Math.cos(rot) + 1;
        maxX = Math.max(maxX, rx + (1 - ry) * sl);
        return [cx + (rx + (1 - ry) * sl) * k, baseline - k + ry * k];
      });
      if (r() < 0.3) pts = pts.reverse();
      return pts;
    });
    if (r() < 0.3) list.reverse();
    for (const pts of list) strokes.push({ id: `s${id++}`, pts });
    cx += (maxX + 0.22 + r() * 0.1) * k;
  }
  return strokes;
}

export { recognizeInk } from '../../app/js/handwriting.js';
