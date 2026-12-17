// Gesture engine tests: frame sequences of synthetic hands at 30 fps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine, calcSymbol } from '../../app/js/engine.js';
import { analyze } from '../../app/js/hands.js';
import { synthHand, makeRng, distanceForSize } from '../../app/js/synth.js';

const FPS = 30;
const DT = 1000 / FPS;
// camera zone [320..960] x [180..540] -> screen 1600 x 900 (gain 2.5)
const map = (p) => [(p[0] - 320) * 2.5, (p[1] - 180) * 2.5];
const unmap = (s) => [s[0] / 2.5 + 320, s[1] / 2.5 + 180];

function makeEngine(opts) {
  const e = new Engine(opts);
  e.map = map;
  e.screen = { w: 1600, h: 900 };
  return e;
}

// Runs a script of segments: {pose, from: screen point, to, ms, hands?: extra hand specs, gap?}
function run(engine, segments, { noise = 0, seed = 5, size = 110, t0 = 0 } = {}) {
  const rng = makeRng(seed);
  const frames = [];
  let t = t0;
  for (const seg of segments) {
    const n = Math.max(1, Math.round(seg.ms / DT));
    for (let i = 0; i < n; i++) {
      const f = n === 1 ? 1 : i / (n - 1);
      const s = seg.from && seg.to ? [seg.from[0] + (seg.to[0] - seg.from[0]) * f, seg.from[1] + (seg.to[1] - seg.from[1]) * f] : seg.from;
      let hands = [];
      if (seg.pose) {
        // place the hand so that its knuckles (the Mode Air anchor) are at the wanted point
        const h0 = synthHand(seg.pose, { center: [640, 360], distance: distanceForSize(size), roll: seg.roll || 0 });
        const k0 = [(h0.image[5][0] + h0.image[9][0]) / 2, (h0.image[5][1] + h0.image[9][1]) / 2];
        const target = unmap(s);
        const center = [640 + target[0] - k0[0], 360 + target[1] - k0[1]];
        hands.push(synthHand(seg.pose, {
          center, distance: distanceForSize(size), roll: seg.roll || 0, noise2: noise, noise3: noise ? 0.002 : 0, rng,
        }));
      }
      for (const extra of seg.extra || []) {
        hands.push(synthHand(extra.pose, { center: extra.center, distance: distanceForSize(size), mirror: true }));
      }
      if (seg.gap) hands = [];
      const out = engine.update(t, hands);
      frames.push({ t, out, seg });
      t += DT;
    }
  }
  return frames;
}

const events = (frames) => frames.flatMap((f) => f.out.events);
const types = (frames) => events(frames).map((e) => e.type);

test('hover follows the hand and emits nothing', () => {
  const e = makeEngine();
  const fr = run(e, [{ pose: 'OPEN', from: [400, 300], to: [1200, 600], ms: 1500 }, { pose: 'OPEN', from: [1200, 600], ms: 500 }]);
  assert.deepEqual(events(fr), []);
  const c = fr[fr.length - 1].out.cursor;
  assert.ok(Math.hypot(c.x - 1200, c.y - 600) < 6, `cursor ${c.x},${c.y}`);
  assert.equal(c.state, 'hover');
});

test('pinch writes a stroke that starts where the cursor was before the pinch', () => {
  const e = makeEngine();
  const fr = run(e, [
    { pose: 'OPEN', from: [500, 400], ms: 600 },
    { pose: 'PINCH_OPEN', from: [500, 400], ms: 200 },
    { pose: 'PINCH', from: [500, 400], to: [900, 500], ms: 800 },
    { pose: 'PINCH', from: [900, 500], ms: 200 },
    { pose: 'PINCH_OPEN', from: [900, 500], ms: 300 },
  ]);
  const ev = events(fr);
  const start = ev.find((x) => x.type === 'strokeStart');
  assert.ok(start, 'stroke started');
  assert.ok(Math.hypot(start.x - 500, start.y - 400) < 12, `start ${start.x},${start.y}`);
  assert.equal(ev.filter((x) => x.type === 'strokeStart').length, 1);
  assert.equal(ev.filter((x) => x.type === 'strokeEnd').length, 1);
  const moves = ev.filter((x) => x.type === 'strokeMove');
  assert.ok(moves.length > 20);
  const last = moves[moves.length - 1];
  assert.ok(Math.hypot(last.x - 900, last.y - 500) < 15, `end ${last.x},${last.y}`);
});

test('a short pinch on a button clicks it and draws nothing', () => {
  const e = makeEngine();
  e.hitTest = (x, y) => (x > 100 && x < 200 && y > 100 && y < 200 ? 'pen' : null);
  const fr = run(e, [
    { pose: 'OPEN', from: [150, 150], ms: 500 },
    { pose: 'PINCH', from: [150, 150], ms: 250 },
    { pose: 'OPEN', from: [150, 150], ms: 300 },
  ]);
  const t = types(fr);
  assert.deepEqual(t, ['uiDown', 'uiClick']);
  assert.equal(events(fr)[1].target, 'pen');
});

test('fist pauses the cursor', () => {
  const e = makeEngine();
  const fr = run(e, [
    { pose: 'OPEN', from: [800, 450], ms: 500 },
    { pose: 'FIST', from: [800, 450], to: [300, 200], ms: 900 },
  ]);
  const c = fr[fr.length - 1].out.cursor;
  assert.equal(c.state, 'pause');
  assert.ok(Math.hypot(c.x - 800, c.y - 450) < 40, `paused cursor moved to ${c.x},${c.y}`);
  assert.deepEqual(events(fr), []);
});

test('thumb down held = undo, held longer = undo again', () => {
  const e = makeEngine();
  const fr = run(e, [{ pose: 'OPEN', from: [800, 450], ms: 300 }, { pose: 'THUMB_DOWN', from: [800, 450], ms: 1300 }]);
  assert.deepEqual(events(fr).map((x) => x.name), ['undo']);
  const fr2 = run(e, [{ pose: 'THUMB_DOWN', from: [800, 450], ms: 1400 }], { t0: fr[fr.length - 1].t + DT });
  assert.ok(events(fr2).filter((x) => x.name === 'undo').length >= 2);
  // the ring is shown while the pose is held
  assert.ok(fr.some((f) => f.out.cursor.progress > 0.3 && f.out.cursor.holdAction === 'undo'));
});

test('a held pose that moves does not fire', () => {
  const e = makeEngine();
  const fr = run(e, [{ pose: 'THUMB_DOWN', from: [200, 200], to: [1400, 800], ms: 1500 }]);
  assert.deepEqual(events(fr), []);
});

test('other held poses: redo, eraser, colours, calculator', () => {
  for (const [pose, name] of [['THUMB_UP', 'redo'], ['TWO', 'toggleEraser'], ['THREE', 'colorWheel'], ['SHAKA', 'calculator']]) {
    const e = makeEngine();
    const fr = run(e, [{ pose, from: [800, 450], ms: 1300 }]);
    assert.deepEqual(events(fr).map((x) => x.name), [name], pose);
  }
});

test('two-finger swipe turns the page; an open hand moving fast does not', () => {
  const e = makeEngine();
  const fr = run(e, [
    { pose: 'TWO', from: [1200, 450], ms: 200 },
    { pose: 'TWO', from: [1200, 450], to: [500, 470], ms: 260 },
    { pose: 'TWO', from: [500, 470], ms: 300 },
  ]);
  assert.deepEqual(events(fr).map((x) => x.name), ['nextPage']);
  const e2 = makeEngine();
  const fr2 = run(e2, [{ pose: 'TWO', from: [400, 450], ms: 200 }, { pose: 'TWO', from: [400, 450], to: [1100, 430], ms: 260 }]);
  assert.deepEqual(events(fr2).map((x) => x.name), ['prevPage']);
  const e3 = makeEngine();
  const fr3 = run(e3, [{ pose: 'OPEN', from: [1300, 450], ms: 200 }, { pose: 'OPEN', from: [1300, 450], to: [300, 450], ms: 260 }]);
  assert.deepEqual(events(fr3), []);
});

test('a pinch held still draws a still point (stroke jitter below 1.5 px)', () => {
  const e = makeEngine();
  const fr = run(e, [{ pose: 'OPEN', from: [800, 450], ms: 400 }, { pose: 'PINCH', from: [800, 450], ms: 2000 }], { noise: 1.0, seed: 4 });
  const pts = events(fr).filter((x) => x.type === 'strokeMove').slice(10).map((x) => [x.x, x.y]);
  const mean = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
  const sd = Math.sqrt(pts.reduce((a, p) => a + (p[0] - mean[0]) ** 2 + (p[1] - mean[1]) ** 2, 0) / pts.length);
  assert.ok(sd < 1.5, `stroke jitter ${sd.toFixed(2)} px`);
});

test('a short dropout during a stroke does not break it', () => {
  const e = makeEngine();
  const fr = run(e, [
    { pose: 'OPEN', from: [500, 400], ms: 400 },
    { pose: 'PINCH', from: [500, 400], to: [700, 400], ms: 400 },
    { gap: true, from: [700, 400], ms: 200 },
    { pose: 'PINCH', from: [720, 400], to: [900, 400], ms: 400 },
    { pose: 'OPEN', from: [900, 400], ms: 200 },
  ]);
  const t = types(fr);
  assert.equal(t.filter((x) => x === 'strokeStart').length, 1);
  assert.equal(t.filter((x) => x === 'strokeEnd').length, 1);
});

test('a long dropout ends the stroke', () => {
  const e = makeEngine();
  const fr = run(e, [
    { pose: 'PINCH', from: [500, 400], to: [700, 400], ms: 400 },
    { gap: true, from: [700, 400], ms: 700 },
  ]);
  assert.deepEqual(types(fr).filter((x) => x !== 'strokeMove'), ['strokeStart', 'strokeEnd']);
});

test('still hand: cursor jitter below 1.5 px with 1 px landmark noise', () => {
  const e = makeEngine();
  const fr = run(e, [{ pose: 'POINT', from: [800, 450], ms: 3000 }], { noise: 1.0, seed: 11 });
  const pts = fr.slice(30).map((f) => [f.out.cursor.x, f.out.cursor.y]);
  const mean = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
  const sd = Math.sqrt(pts.reduce((a, p) => a + (p[0] - mean[0]) ** 2 + (p[1] - mean[1]) ** 2, 0) / pts.length);
  assert.ok(sd < 1.5, `jitter ${sd.toFixed(2)} px`);
});

test('no false click or stroke in 60 s of pointing and moving with noise', () => {
  const e = makeEngine();
  const segs = [];
  const rng = makeRng(3);
  let p = [800, 450];
  for (let i = 0; i < 60; i++) {
    const q = [200 + rng() * 1200, 150 + rng() * 600];
    segs.push({ pose: ['POINT', 'OPEN', 'PINCH_OPEN'][i % 3], from: p, to: q, ms: 1000 });
    p = q;
  }
  const fr = run(e, segs, { noise: 1.0, seed: 9 });
  const bad = events(fr).filter((x) => x.type === 'strokeStart' || x.type === 'uiDown');
  assert.equal(bad.length, 0);
});

// ---------------------------------------------------------------- Mode Mur: the index alone writes
function wallEngine() {
  const e = makeEngine();
  e.anchor = 'indexTip';
  e.pointWrites = true;
  return e;
}

test('Mode Mur "index tendu": pointing writes, the open hand lifts the pen', () => {
  const e = wallEngine();
  const fr = run(e, [
    { pose: 'OPEN', from: [500, 400], ms: 500 },
    { pose: 'POINT', from: [500, 400], ms: 200 },
    { pose: 'POINT', from: [500, 400], to: [900, 500], ms: 800 },
    { pose: 'OPEN', from: [900, 500], ms: 400 },
    { pose: 'OPEN', from: [900, 500], to: [600, 700], ms: 500 },
  ], { noise: 0.8, seed: 4 });
  const t = types(fr);
  assert.equal(t.filter((x) => x === 'strokeStart').length, 1, 'one stroke');
  assert.equal(t.filter((x) => x === 'strokeEnd').length, 1, 'the open hand ends it');
  assert.ok(t.filter((x) => x === 'strokeMove').length > 20);
  assert.ok(fr.slice(-10).every((f) => f.out.cursor.state === 'hover'), 'hover after the stroke');
});

test('without the option, pointing only moves the cursor (pinch writes)', () => {
  const e = wallEngine();
  e.pointWrites = false;
  const fr = run(e, [{ pose: 'POINT', from: [500, 400], to: [900, 500], ms: 1200 }]);
  assert.deepEqual(types(fr), []);
});

test('Mode Mur "index tendu": pointing at a button clicks it once, at once', () => {
  const e = wallEngine();
  e.hitTest = (x, y) => (x > 50 && x < 1000 && y > 50 && y < 800 ? 'pen' : null);
  const fr = run(e, [
    { pose: 'OPEN', from: [500, 400], ms: 400 },
    { pose: 'POINT', from: [500, 400], ms: 1500 },
    { pose: 'OPEN', from: [500, 400], ms: 400 },
  ]);
  assert.deepEqual(types(fr), ['uiDown', 'uiClick']);
});

test('Mode Mur "index tendu": no stroke in 40 s of open hands and fists moving with noise', () => {
  const e = wallEngine();
  const segs = [];
  const rng = makeRng(8);
  let p = [800, 450];
  for (let i = 0; i < 40; i++) {
    const q = [200 + rng() * 1200, 150 + rng() * 600];
    segs.push({ pose: ['OPEN', 'FIST', 'PINCH_OPEN', 'TWO'][i % 4], from: p, to: q, ms: 1000 });
    p = q;
  }
  const fr = run(e, segs, { noise: 1.0, seed: 11 });
  assert.equal(events(fr).filter((x) => x.type === 'strokeStart' || x.type === 'uiDown').length, 0);
});

test('Mode Mur "index tendu" is off in the calculator (pointing is the digit 1)', () => {
  const e = wallEngine();
  e.setMode('calc');
  const fr = run(e, [{ pose: 'POINT', from: [500, 400], ms: 1200 }]);
  const ev = events(fr);
  assert.equal(ev.filter((x) => x.type === 'strokeStart' || x.type === 'uiDown').length, 0);
  assert.deepEqual(ev.filter((x) => x.type === 'calc').map((x) => x.key), ['1']);
});

// ---------------------------------------------------------------- calculator
function calcRun(segments, opts) {
  const e = makeEngine();
  e.setMode('calc');
  return events(run(e, segments, opts)).filter((x) => x.type === 'calc').map((x) => x.key);
}

test('calculator: one hand digits and operators, held 0.75 s', () => {
  assert.deepEqual(calcRun([{ pose: 'THREE', from: [800, 450], ms: 1000 }]), ['3']);
  assert.deepEqual(calcRun([{ pose: 'THREE', from: [800, 450], ms: 500 }]), [], 'too short');
  assert.deepEqual(calcRun([{ pose: 'FIST', from: [800, 450], ms: 1000 }]), ['0']);
  assert.deepEqual(calcRun([{ pose: 'OPEN', from: [800, 450], ms: 1000 }]), ['5']);
  assert.deepEqual(calcRun([{ pose: 'THUMB_UP', from: [800, 450], ms: 1000 }]), ['+']);
  assert.deepEqual(calcRun([{ pose: 'THUMB_DOWN', from: [800, 450], ms: 1000 }]), ['−']);
  assert.deepEqual(calcRun([{ pose: 'HORNS', from: [800, 450], ms: 1000 }]), ['×']);
  assert.deepEqual(calcRun([{ pose: 'SHAKA', from: [800, 450], ms: 1000 }]), ['÷']);
  assert.deepEqual(calcRun([{ pose: 'OK', from: [800, 450], ms: 1000 }]), ['=']);
});

test('calculator: a held digit is typed once; showing it again types it again', () => {
  assert.deepEqual(calcRun([{ pose: 'TWO', from: [800, 450], ms: 3000 }]), ['2']);
  assert.deepEqual(calcRun([
    { pose: 'TWO', from: [800, 450], ms: 1000 },
    { gap: true, from: [800, 450], ms: 600 },
    { pose: 'TWO', from: [800, 450], ms: 1000 },
  ]), ['2', '2']);
});

test('calculator: two hands add up (6-9) and both hands open clear', () => {
  const left = { pose: 'OPEN', center: [420, 380] };
  assert.deepEqual(calcRun([{ pose: 'POINT', from: [1300, 450], ms: 1100, extra: [left] }]), ['6']);
  assert.deepEqual(calcRun([{ pose: 'THREE', from: [1300, 450], ms: 1100, extra: [left] }]), ['8']);
  assert.deepEqual(calcRun([{ pose: 'OPEN', from: [1300, 450], ms: 1100, extra: [left] }]), ['C']);
});

test('calculator symbol table', () => {
  const m = (pose) => analyze(synthHand(pose));
  assert.equal(calcSymbol([]), null);
  assert.equal(calcSymbol([m('L')]), '2');
  assert.equal(calcSymbol([m('ILY')]), '3');
  assert.equal(calcSymbol([m('FOUR')]), '4');
  assert.equal(calcSymbol([m('PINCH')]), null);
  assert.equal(calcSymbol([m('OPEN'), m('FOUR')]), '9');
  assert.equal(calcSymbol([m('THUMB_UP'), m('TWO')]), null, 'operator + digit is ambiguous');
});

test('calculator: a pinch clicks buttons, an OK sign does not', () => {
  const e = makeEngine();
  e.setMode('calc');
  e.hitTest = () => 'key7';
  const fr = run(e, [
    { pose: 'OPEN', from: [800, 450], ms: 300 },
    { pose: 'PINCH', from: [800, 450], ms: 250 },
    { pose: 'OPEN', from: [800, 450], ms: 200 },
    { pose: 'OK', from: [800, 450], ms: 1000 },
  ]);
  const ev = events(fr).filter((x) => x.type !== 'calc' || x.key === '=');
  assert.deepEqual(ev.map((x) => x.type + (x.key || '')), ['uiDown', 'uiClick', 'calc=']);
});

test('Mode Mur index pen: a line started while moving is not shifted behind the finger', () => {
  const e = wallEngine();
  // the hand is already moving at 450 px/s when the index goes out
  const fr = run(e, [
    { pose: 'OPEN', from: [300, 400], ms: 400 },
    { pose: 'OPEN', from: [300, 400], to: [390, 400], ms: 200 },
    { pose: 'POINT', from: [390, 400], to: [1290, 400], ms: 2000 },
    { pose: 'OPEN', from: [1290, 400], ms: 300 },
  ], { noise: 0.6, seed: 8 });
  const start = events(fr).find((x) => x.type === 'strokeStart');
  assert.ok(start, 'stroke started');
  // the line starts where the index went out (the first POINT frame), not 3 frames later
  const firstPoint = fr.find((f) => f.seg.pose === 'POINT');
  const tip0 = map(firstPoint.out.active.m.indexTip);
  assert.ok(Math.hypot(start.x - tip0[0], start.y - tip0[1]) < 12, `start ${start.x},${start.y} vs ${tip0}`);
  // and every point of the line is on the finger (filter lag only, no constant offset)
  const gaps = [];
  for (const f of fr) {
    if (!f.out.active) continue;
    const tip = map(f.out.active.m.indexTip);
    for (const ev of f.out.events) if (ev.type === 'strokeMove' && !ev.end && ev.t === f.t) gaps.push(Math.hypot(ev.x - tip[0], ev.y - tip[1]));
  }
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  assert.ok(gaps.length > 40 && mean < 10, `mean gap ${mean.toFixed(1)} px over ${gaps.length} points`);
});

test('stroke tip prediction: ahead along the motion, capped, none when still, never in the saved line', () => {
  const e = wallEngine();
  e.o.predictMs = 60;
  const fr = run(e, [
    { pose: 'OPEN', from: [300, 400], ms: 400 },
    { pose: 'POINT', from: [300, 400], ms: 300 },
    { pose: 'POINT', from: [300, 400], to: [1100, 400], ms: 1600 },
    { pose: 'POINT', from: [1100, 400], ms: 700 },
    { pose: 'OPEN', from: [1100, 400], ms: 300 },
  ], { noise: 0.6, seed: 2 });
  const moving = fr.filter((f) => f.seg.to && f.out.cursor.state === 'draw' && f.t > 1000);
  const ahead = moving.map((f) => f.out.cursor.tip[0] - f.out.cursor.x);
  const meanAhead = ahead.reduce((a, b) => a + b, 0) / ahead.length;
  // 500 px/s x 60 ms = 30 px
  assert.ok(meanAhead > 15 && meanAhead < 40, `ahead ${meanAhead.toFixed(1)} px`);
  assert.ok(ahead.every((d) => d <= e.o.predictMaxPx + 1e-9));
  const still = fr.filter((f) => !f.seg.to && f.seg.pose === 'POINT' && f.out.cursor.state === 'draw').slice(-8);
  assert.ok(still.length && still.every((f) => Math.hypot(f.out.cursor.tip[0] - f.out.cursor.x, f.out.cursor.tip[1] - f.out.cursor.y) < 3), 'no lead when still');
  const xs = events(fr).filter((x) => x.type === 'strokeMove').map((x) => x.x);
  assert.ok(Math.max(...xs) < 1100 + 8, 'the saved line does not overshoot');
  assert.ok(fr.filter((f) => f.out.cursor.state !== 'draw').every((f) => !f.out.cursor.tip), 'no tip outside a stroke');
});

test('stroke tip prediction: a corner taken at full speed overshoots for 100 ms at most, within the cap', () => {
  const e = wallEngine();
  e.o.predictMs = 60;
  const fr = run(e, [
    { pose: 'OPEN', from: [400, 300], ms: 400 },
    { pose: 'POINT', from: [400, 300], ms: 300 },
    { pose: 'POINT', from: [400, 300], to: [700, 650], ms: 450 },
    { pose: 'POINT', from: [700, 650], to: [1000, 300], ms: 450 },
    { pose: 'OPEN', from: [1000, 300], ms: 300 },
  ], { noise: 0.6, seed: 5 });
  const draw = fr.filter((f) => f.out.cursor.state === 'draw');
  const lowest = Math.max(...draw.map((f) => map(f.out.active.m.indexTip)[1])); // the finger's corner
  const over = draw.map((f) => f.out.cursor.tip[1] - lowest);
  assert.ok(Math.max(...over) <= e.o.predictMaxPx, `overshoot ${Math.max(...over).toFixed(0)} px`);
  // (real handwriting slows down at corners, which shrinks the lead)
  assert.ok(over.filter((d) => d > 10).length <= 3, `frames past the corner: ${over.filter((d) => d > 10).length}`);
  assert.ok(draw.slice(-4).every((f) => f.out.cursor.tip[1] < lowest), 'back on the line after the corner');
});

test('holdPenUntilOpen: a finger still on the wall writes nothing until the hand opens', () => {
  const e = wallEngine();
  e.holdPenUntilOpen();
  const fr = run(e, [
    { pose: 'POINT', from: [500, 400], to: [700, 400], ms: 600 },
    { pose: 'OPEN', at: [700, 400], from: [700, 400], ms: 200 },
    { pose: 'POINT', from: [700, 400], to: [900, 400], ms: 600 },
    { pose: 'OPEN', from: [900, 400], ms: 200 },
  ]);
  const starts = events(fr).filter((x) => x.type === 'strokeStart');
  assert.equal(starts.length, 1, 'only after the hand opened');
  assert.ok(starts[0].t >= 790, `start at ${starts[0].t} ms`);
});

test('Mode Mur size-aware smoothing: a hand close to the camera shakes much less; off by default', () => {
  const jitter = (ref, size) => {
    const e = new Engine({ smoothRefPx: ref });
    e.anchor = 'indexTip';
    e.map = (p) => [p[0] * 3, p[1] * 3]; // projection seen small: gain 3
    e.screen = { w: 1920, h: 1080 };
    const rng = makeRng(11);
    const pts = [];
    for (let k = 0; k < 120; k++) {
      const h = synthHand('POINT', { center: [420, 300], distance: distanceForSize(size), noise2: 0.012 * size, rng });
      const o = e.update(k * DT, [h]);
      if (k >= 40 && o.cursor) pts.push([o.cursor.x, o.cursor.y]);
    }
    const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
    const my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    return { j: Math.sqrt(pts.reduce((a, p) => a + (p[0] - mx) ** 2 + (p[1] - my) ** 2, 0) / pts.length), hs: e.handScreen };
  };
  const off = jitter(null, 220);
  const on = jitter(154, 220);
  assert.ok(off.hs > 500, `hand on screen ${off.hs}`); // 220 px hand x gain 3
  assert.ok(on.j < off.j / 2, `with ${on.j} vs without ${off.j}`);
  // a hand of normal size (against the wall) is not affected
  const normalOff = jitter(null, 40);
  const normalOn = jitter(154, 40);
  assert.equal(normalOn.j, normalOff.j);
});
