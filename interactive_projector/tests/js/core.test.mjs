// Filters, homography and calculator tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OneEuro, PointFilter, History } from '../../app/js/filters.js';
import { homography, applyH, robustHomography, invert3, isConvexQuad } from '../../app/js/homography.js';
import { Calculator, evaluate, formatNumber } from '../../app/js/calc.js';
import { makeRng } from '../../app/js/synth.js';

test('One-Euro: smooths a still noisy value, follows a fast move', () => {
  const rng = makeRng(1);
  const f = new OneEuro({ minCutoff: 1, beta: 0.01 });
  let out = [];
  for (let i = 0; i < 90; i++) out.push(f.filter(100 + (rng() - 0.5) * 4, i * 33));
  const tail = out.slice(30);
  const spread = Math.max(...tail) - Math.min(...tail);
  assert.ok(spread < 2, `spread ${spread}`);
  // fast ramp: little lag
  out = [];
  for (let i = 0; i < 30; i++) out.push(f.filter(100 + i * 40, (90 + i) * 33));
  assert.ok(Math.abs(out[29] - (100 + 29 * 40)) < 60, `lag ${100 + 29 * 40 - out[29]}`);
});

test('PointFilter dead zone holds still output', () => {
  const p = new PointFilter({ minCutoff: 5, beta: 0, deadZone: 2 });
  p.filter([10, 10], 0);
  const a = p.filter([10.5, 10.5], 33);
  assert.deepEqual(a, [10, 10]);
  const b = p.filter([30, 10], 66);
  assert.ok(b[0] > 12);
});

test('History.at gives the position some time ago', () => {
  const h = new History(1000);
  for (let i = 0; i <= 10; i++) h.push(i * 30, [i, 0]);
  assert.deepEqual(h.at(300 - 90), [7, 0]);
  assert.deepEqual(h.at(-50), [0, 0]);
  assert.ok(Math.abs(h.speed(150) - 33.3) < 1);
});

test('homography: exact on 4 points, recovers a projective map, inverse works', () => {
  const H0 = [[1.2, 0.1, 30], [-0.05, 1.1, 12], [0.0002, 0.0001, 1]];
  const src = [[100, 80], [1180, 90], [1200, 640], [90, 650], [640, 360], [400, 200]];
  const dst = src.map((p) => applyH(H0, p));
  const H = homography(src, dst);
  for (const p of [[0, 0], [640, 360], [1280, 720]]) {
    const a = applyH(H, p);
    const b = applyH(H0, p);
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6);
  }
  const Hi = invert3(H);
  const q = applyH(Hi, applyH(H, [300, 400]));
  assert.ok(Math.hypot(q[0] - 300, q[1] - 400) < 1e-6);
});

test('robust homography drops a wrong calibration point', () => {
  const H0 = [[1.5, 0.05, -100], [0.02, 1.45, -50], [0.0001, 0.00005, 1]];
  const rng = makeRng(2);
  const src = [];
  for (const u of [0.1, 0.5, 0.9]) for (const v of [0.1, 0.5, 0.9]) src.push([200 + u * 900, 100 + v * 500]);
  const dst = src.map((p) => {
    const q = applyH(H0, p);
    return [q[0] + (rng() - 0.5), q[1] + (rng() - 0.5)];
  });
  dst[4] = [dst[4][0] + 80, dst[4][1] - 50]; // a reflection seen as a dot
  const r = robustHomography(src, dst, 5);
  assert.ok(!r.inliers.includes(4));
  assert.ok(r.rms < 1.5, `rms ${r.rms}`);
});

test('convex quad check', () => {
  assert.ok(isConvexQuad([[0, 0], [10, 0], [10, 10], [0, 10]]));
  assert.ok(!isConvexQuad([[0, 0], [10, 10], [10, 0], [0, 10]]));
});

test('evaluate: precedence, decimals, division by zero', () => {
  const T = (s) => s.split(' ').map((x, i) => (i % 2 ? { type: 'op', op: x } : { type: 'num', text: x }));
  assert.equal(evaluate(T('12 + 7 × 3')).value, 33);
  assert.equal(evaluate(T('20 − 8 ÷ 4')).value, 18);
  assert.equal(evaluate(T('2 × 3 + 4 × 5')).value, 26);
  assert.equal(evaluate(T('0,1 + 0,2')).value, 0.3);
  assert.equal(evaluate(T('7 ÷ 0')).error, 'division par zéro');
  assert.equal(evaluate(T('−5 + 2')).value, -3);
});

test('formatNumber: French style', () => {
  assert.equal(formatNumber(33), '33');
  assert.equal(formatNumber(3.5), '3,5');
  assert.equal(formatNumber(-2), '−2');
  assert.equal(formatNumber(12345.5), '12 345,5');
  assert.equal(formatNumber(1 / 3), '0,33333333');
});

test('Calculator: typing, operators, equals, chaining, clear, backspace', () => {
  const c = new Calculator();
  for (const k of ['1', '2', '+', '7', '×', '3']) c.input(k);
  assert.equal(c.expression(), '12 + 7 × 3');
  assert.equal(c.preview(), '33');
  c.input('=');
  assert.equal(c.result.text, '33');
  assert.equal(c.history[0].expr, '12 + 7 × 3');
  c.input('−'); // continue from the result
  c.input('3');
  c.input('=');
  assert.equal(c.result.text, '30');
  c.input('5'); // a digit after = starts again
  assert.equal(c.expression(), '5');
  c.input('+');
  c.input('×'); // replaces the operator
  assert.equal(c.expression(), '5 ×');
  c.input('⌫');
  assert.equal(c.expression(), '5');
  c.input('C');
  assert.equal(c.expression(), '');
  c.input('−');
  c.input('4');
  c.input('+');
  c.input('1');
  c.input('=');
  assert.equal(c.result.text, '−3');
  c.input('9');
  c.input('÷');
  c.input('0');
  c.input('=');
  assert.equal(c.error, 'division par zéro');
  c.input('2'); // typing after an error starts again
  assert.equal(c.expression(), '2');
});

test('Calculator: leading zeros, comma, digit limit', () => {
  const c = new Calculator();
  c.input('0');
  c.input('0');
  c.input('7');
  assert.equal(c.expression(), '7');
  c.input(',');
  c.input('5');
  c.input(',');
  assert.equal(c.expression(), '7,5');
  const d = new Calculator();
  for (let i = 0; i < 12; i++) d.input('9');
  assert.equal(d.expression(), '999999999');
});

test('PointFilter scale: a noisier input (bigger hand) is held as still; scale 1 is unchanged', () => {
  const run = (scale, amp) => {
    const rng = makeRng(7);
    const p = new PointFilter({ minCutoff: 1.1, beta: 0.008, deadZone: 1.2 });
    p.setScale(scale);
    const out = [];
    for (let i = 0; i < 120; i++) out.push(p.filter([500 + amp * (rng() - 0.5), 300 + amp * (rng() - 0.5)], i * 33));
    const tail = out.slice(30);
    const mx = tail.reduce((a, q) => a + q[0], 0) / tail.length;
    return Math.sqrt(tail.reduce((a, q) => a + (q[0] - mx) ** 2, 0) / tail.length);
  };
  const plain = new PointFilter({ minCutoff: 1.1, beta: 0.008, deadZone: 1.2 });
  const scaled1 = new PointFilter({ minCutoff: 1.1, beta: 0.008, deadZone: 1.2 });
  scaled1.setScale(1);
  for (let i = 0; i < 20; i++) assert.deepEqual(scaled1.filter([i * 7, 3], i * 33), plain.filter([i * 7, 3], i * 33));
  // 5x the noise: without scaling the cursor shakes, with scale 5 it is about as calm as before
  const small = run(1, 4);
  const bigUnscaled = run(1, 20);
  const bigScaled = run(5, 20);
  assert.ok(bigScaled < bigUnscaled / 2, `scaled ${bigScaled} vs unscaled ${bigUnscaled}`);
  assert.ok(bigScaled < small * 2.5, `scaled ${bigScaled} vs small hand ${small}`);
});
