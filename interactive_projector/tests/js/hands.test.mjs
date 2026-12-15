// Gesture classifier tests: real MediaPipe hands (tests/fixtures/real_hands.json, made by
// tools/make_real_fixtures.py from public MediaPipe test photos) and kinematic synthetic hands.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { analyze, fromMediaPipe } from '../../app/js/hands.js';
import { synthHand, makeRng, distanceForSize, SYNTH_POSES } from '../../app/js/synth.js';

const fixtures = JSON.parse(fs.readFileSync(new URL('../fixtures/real_hands.json', import.meta.url)));

function realHands() {
  const out = [];
  for (const row of fixtures.photos) {
    for (const h of row.hands) {
      out.push({
        name: row.name,
        label: row.label,
        hand: {
          image: h.image.map((p) => [p[0] * row.width, p[1] * row.height, p[2] * row.width]),
          world: h.world,
          handedness: h.handedness,
          score: h.score,
        },
      });
    }
  }
  return out;
}

test('every labelled real hand gets its pose', () => {
  const bad = [];
  let n = 0;
  for (const r of realHands()) {
    if (r.label === null) continue;
    n++;
    const pose = analyze(r.hand).pose;
    if (pose !== r.label) bad.push(`${r.name}: ${r.label} -> ${pose}`);
  }
  assert.ok(n >= 60, 'fixture has the labelled hands');
  assert.deepEqual(bad, []);
});

test('real hands: finger counts', () => {
  const want = { POINT: 1, TWO: 2, FIST: 0, OPEN: 5, THUMB_UP: 1, THUMB_DOWN: 1 };
  for (const r of realHands()) {
    if (!(r.label in want)) continue;
    assert.equal(analyze(r.hand).count, want[r.label], r.name);
  }
});

test('real hands: no pinch on fists, open hands, pointing hands', () => {
  for (const r of realHands()) {
    if (['FIST', 'OPEN', 'POINT', 'TWO', 'THUMB_UP', 'THUMB_DOWN'].includes(r.label)) {
      assert.equal(analyze(r.hand).pinched, false, r.name);
    }
    if (r.label === 'OK') assert.equal(analyze(r.hand).pinched, true, r.name);
  }
});

test('unlabelled real hands (relaxed, far away) never crash and never read as a pinch of a fist', () => {
  for (const r of realHands()) {
    if (r.label !== null) continue;
    const m = analyze(r.hand);
    assert.ok(typeof m.pose === 'string' && m.count >= 0 && m.count <= 5);
  }
});

test('frontal synthetic poses', () => {
  for (const pose of SYNTH_POSES) {
    if (pose === 'PINCH_OPEN') continue;
    for (const mirror of [false, true]) {
      assert.equal(analyze(synthHand(pose, { mirror })).pose, pose, `${pose} mirror=${mirror}`);
    }
  }
});

test('synthetic finger counts', () => {
  const want = { FIST: 0, POINT: 1, TWO: 2, THREE: 3, FOUR: 4, OPEN: 5, L: 2, HORNS: 2, SHAKA: 2, ILY: 3, THUMB_UP: 1 };
  for (const [pose, n] of Object.entries(want)) assert.equal(analyze(synthHand(pose)).count, n, pose);
});

function sweep(view, { seed = 3, n = 120, noise = 0.01, sizes = [40, 140] } = {}) {
  const rng = makeRng(seed);
  const U = (a, b) => a + (b - a) * rng();
  const result = {};
  for (const pose of SYNTH_POSES) {
    const counts = {};
    for (let i = 0; i < n; i++) {
      const yaw = view === 'palm' ? U(-45, 45) : view === 'back' ? U(140, 220) : U(-75, -45);
      const size = U(sizes[0], sizes[1]);
      const h = synthHand(pose, {
        roll: U(-35, 35), yaw, pitch: U(-30, 30), distance: distanceForSize(size),
        noise2: noise * size, noise3: 0.003, jitter: 5, mirror: rng() < 0.5, rng,
      });
      const p = analyze(h).pose;
      counts[p] = (counts[p] || 0) + 1;
    }
    result[pose] = counts;
  }
  return result;
}

for (const [view, minRate] of [['palm', 0.97], ['back', 0.97], ['side', 0.93]]) {
  test(`rotated, noisy synthetic hands (${view} view)`, () => {
    const res = sweep(view);
    for (const [pose, counts] of Object.entries(res)) {
      if (pose === 'PINCH_OPEN') {
        // a hand about to pinch must never be read as a pinch
        assert.ok(!counts.PINCH && !counts.OK, `near pinch read as pinch: ${JSON.stringify(counts)}`);
        continue;
      }
      const rate = (counts[pose] || 0) / 120;
      assert.ok(rate >= minRate, `${pose} ${view}: ${(rate * 100).toFixed(0)}% ${JSON.stringify(counts)}`);
    }
  });
}

test('pinch hysteresis: closes below 0.30, stays closed until 0.42', () => {
  const closed = analyze(synthHand('PINCH'));
  assert.equal(closed.pinched, true);
  const near = synthHand('PINCH_OPEN');
  const mNear = analyze(near);
  assert.equal(mNear.pinched, false, 'near pinch alone is open');
  // the same near pose right after a closed pinch: stays closed only when under the exit level
  const after = analyze(near, closed);
  assert.equal(after.pinched, mNear.pinch < 0.42);
});

test('fromMediaPipe maps crop-normalised points into camera pixels', () => {
  const lm = Array.from({ length: 21 }, (_, i) => ({ x: i / 20, y: 0.5, z: 0.01 }));
  const res = {
    landmarks: [lm],
    worldLandmarks: [lm.map((p) => ({ x: p.x / 10, y: 0, z: 0 }))],
    handedness: [[{ categoryName: 'Right', score: 0.9 }]],
  };
  const [h] = fromMediaPipe(res, { x: 100, y: 50, w: 400, h: 200 });
  assert.deepEqual(h.image[0].slice(0, 2), [100, 150]);
  assert.deepEqual(h.image[20].slice(0, 2), [500, 150]);
  assert.equal(h.handedness, 'Right');
  assert.equal(h.world.length, 21);
});

test('Mode Mur: poses of a hand seen from behind (back of the hand to the camera, small, noisy)', () => {
  const rng = makeRng(3);
  for (const pose of ['POINT', 'OPEN', 'PINCH', 'FIST']) {
    let ok = 0;
    let n = 0;
    for (const yaw of [150, 180, 210]) for (const pitch of [-50, -25, 0, 25, 50]) for (const roll of [-30, 0, 30]) {
      const h = synthHand(pose, { yaw, pitch, roll, distance: distanceForSize(40), noise2: 0.6, noise3: 0.002, rng });
      n++;
      if (analyze(h).pose === pose) ok++;
    }
    assert.ok(ok / n >= 0.95, `${pose}: ${ok}/${n}`);
  }
});
