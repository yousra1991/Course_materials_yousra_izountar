// Pure parts of the newer board features: shape recognition ("Formes nettes"), the function
// plotter parser, exact fractions, finger-answer exercises and multiplication tables.
import test from 'node:test';
import assert from 'node:assert/strict';
import { recognize } from '../../app/js/shapes.js';
import { compile, sample, tokenize } from '../../app/js/expr.js';
import { evaluateFraction, fractionText, makeExercise, tableLines, EXERCISE_LEVELS, Calculator } from '../../app/js/calc.js';

// deterministic noise
function rng(seed = 7) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
}
function noisy(pts, amp, seed) {
  const r = rng(seed);
  return pts.map(([x, y]) => [x + (r() - 0.5) * 2 * amp, y + (r() - 0.5) * 2 * amp]);
}
function polyline(vs, step = 6) {
  const out = [];
  for (let i = 1; i < vs.length; i++) {
    const [a, b] = [vs[i - 1], vs[i]];
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  out.push(vs[vs.length - 1]);
  return out;
}
function ellipsePts(cx, cy, rx, ry, start = 0.3, turn = 1.0, n = 90) {
  const out = [];
  for (let k = 0; k <= n; k++) {
    const a = start + (k / n) * 2 * Math.PI * turn;
    out.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
  }
  return out;
}

test('shapes: lines, snapped to the axes when nearly flat', () => {
  for (let seed = 1; seed < 6; seed++) {
    const r = recognize(noisy(polyline([[200, 300], [900, 322]]), 4, seed));
    assert.equal(r && r.kind, 'line', `seed ${seed}`);
    assert.equal(r.a[1], r.b[1], 'snapped horizontal');
  }
  const d = recognize(noisy(polyline([[200, 200], [700, 600]]), 4, 3));
  assert.equal(d.kind, 'line');
  assert.ok(Math.abs(d.a[1] - d.b[1]) > 300, 'a diagonal stays diagonal');
});

test('shapes: circles and ellipses, even with an overlap or a small gap', () => {
  for (let seed = 1; seed < 6; seed++) {
    const c = recognize(noisy(ellipsePts(800, 450, 200, 190, seed, 1.04), 5, seed));
    assert.equal(c && c.kind, 'ellipse', `circle seed ${seed}`);
    assert.ok(Math.abs((c.b[0] - c.a[0]) - (c.b[1] - c.a[1])) < 1e-6, 'a round one becomes a circle');
    const e = recognize(noisy(ellipsePts(800, 450, 320, 150, seed, 0.95), 5, seed));
    assert.equal(e && e.kind, 'ellipse', `ellipse seed ${seed}`);
    assert.ok(e.b[0] - e.a[0] > 1.6 * (e.b[1] - e.a[1]));
  }
});

test('shapes: rectangles, triangles and arrows', () => {
  for (let seed = 1; seed < 6; seed++) {
    const rect = recognize(noisy(polyline([[400, 220], [1000, 230], [995, 600], [405, 590], [398, 232]]), 5, seed));
    assert.equal(rect && rect.kind, 'rect', `rect seed ${seed}`);
    assert.ok(Math.abs(rect.a[0] - 402) < 15 && Math.abs(rect.b[1] - 595) < 15);
    // starting in the middle of a side
    const tri = recognize(noisy(polyline([[650, 600], [900, 600], [700, 250], [400, 600], [660, 600]]), 4, seed));
    assert.equal(tri && tri.kind, 'poly', `triangle seed ${seed}`);
    assert.equal(tri.pts.length, 3);
    const arrow = recognize(noisy(polyline([[200, 450], [800, 450], [740, 410], [800, 450], [740, 495]]), 3, seed));
    assert.equal(arrow && arrow.kind, 'arrow', `arrow seed ${seed}`);
    assert.ok(Math.abs(arrow.b[0] - 800) < 20);
  }
});

test('shapes: handwriting and small strokes are kept', () => {
  // a letter-sized loop, a zigzag word and an S curve
  assert.equal(recognize(noisy(ellipsePts(300, 300, 30, 40), 2, 1)), null);
  const zig = [];
  for (let k = 0; k < 12; k++) zig.push([200 + k * 40, k % 2 ? 300 : 380]);
  assert.equal(recognize(polyline(zig)), null);
  const s = [];
  for (let k = 0; k <= 60; k++) s.push([300 + 400 * (k / 60), 400 + 150 * Math.sin((k / 60) * 2 * Math.PI)]);
  assert.equal(recognize(s), null);
  assert.equal(recognize([[0, 0], [1, 1]]), null);
});

test('expr: the way a teacher writes a function', () => {
  const cases = [
    ['x² - 2x + 1', 3, 4], ['y = 2x + 3', 2, 7], ['f(x) = 3(x+1)', 1, 6], ['x(x−1)', 4, 12],
    ['1/x', 4, 0.25], ['√x', 9, 3], ['2sin(x)', Math.PI / 2, 2], ['-x^2', 3, -9], ['2^-1', 0, 0.5],
    ['0,5x', 4, 2], ['πx', 1, Math.PI], ['abs(x-3)', 1, 2], ['x³', 2, 8], ['3 × x ÷ 2', 2, 3], ['e^x', 0, 1],
    ['2(x+1)(x-1)', 3, 16], ['ln(e)', 0, 1],
  ];
  for (const [src, x, y] of cases) assert.ok(Math.abs(compile(src)(x) - y) < 1e-9, `${src} at ${x}`);
  for (const bad of ['', '2+', '(x+1', 'x)', 'foo(x)', 'x # 2']) assert.throws(() => compile(bad), (e) => !!e.key, bad);
  assert.deepEqual(tokenize('2x').map((t) => t.t), ['num', '*', 'x']);
});

test('expr: sampling breaks at poles and gaps', () => {
  const runs = sample(compile('1/x'), -5, 5, -5, 5, 400);
  assert.ok(runs.length >= 2, 'two branches');
  assert.ok(runs.every((r) => r.every(([x]) => Math.abs(x) > 0)));
  assert.equal(sample(compile('sqrt(x)'), -4, 4, -5, 5, 200).length, 1);
});

test('calc: exact fractions', () => {
  const T = (...xs) => xs.map((x, i) => (i % 2 ? { type: 'op', op: x } : { type: 'num', text: x }));
  assert.deepEqual(evaluateFraction(T('1', '÷', '3', '+', '1', '÷', '6')), [1n, 2n]);
  assert.equal(fractionText(T('1', '÷', '3')), '1/3');
  assert.equal(fractionText(T('0,25', '+', '0,5')), '3/4');
  assert.equal(fractionText(T('2', '−', '7', '÷', '2')), '−3/2');
  assert.equal(fractionText(T('6', '÷', '3')), null, 'whole numbers stay whole');
  assert.equal(evaluateFraction(T('1', '÷', '0')), null);
  const c = new Calculator();
  for (const k of ['1', '÷', '4', '+', '1', '÷', '4', '=']) c.input(k);
  assert.equal(c.result.text, '0,5');
  assert.equal(c.result.frac, '1/2');
});

test('calc: exercises and tables', () => {
  const r = rng(3);
  for (const level of EXERCISE_LEVELS) {
    for (let i = 0; i < 200; i++) {
      const q = makeExercise(level, r);
      assert.ok(Number.isInteger(q.answer) && q.answer >= 0, `${level} ${q.text}`);
      if (level === 'add10') assert.ok(q.answer <= 10);
      if (level === 'add20' || level === 'sub20') assert.ok(q.answer <= 20);
      if (level === 'mul') assert.ok(q.answer <= 90);
    }
  }
  const t = tableLines(7);
  assert.equal(t.length, 10);
  assert.equal(t[9].text, '7 × 10 = 70');
});
