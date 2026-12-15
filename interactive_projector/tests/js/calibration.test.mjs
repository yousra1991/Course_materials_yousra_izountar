// Calibration tests: dot finding on synthetic camera pictures, wall homography, Air zone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { findBlob, solveWall, solveCorners, defaultZone, airMapper, wallMapper, quadRegion, DOT_GRID, zoneFromCorners, zoneToRel, zoneFromRel, undistorter, distorter, solveFingerFix, applyAffine, screenQuad } from '../../app/js/calibration.js';
import { Engine } from '../../app/js/engine.js';
import { synthHand, distanceForSize } from '../../app/js/synth.js';
import { applyH, invert3 } from '../../app/js/homography.js';
import { makeRng } from '../../app/js/synth.js';

// camera (480 x 270 grab) seeing a screen through a projective map, with noise
const GW = 480;
const GH = 270;
const K = 1280 / GW; // grab -> camera px
const camQuad = [[260, 140], [1040, 170], [1010, 600], [280, 585]]; // screen corners in camera px
const Hs2c = invert3(solveCorners(camQuad)); // screen 0..1 -> camera px

function dotPicture([u, v], rng, { light = 0 } = {}) {
  const img = new Float32Array(GW * GH);
  const c = applyH(Hs2c, [u, v]);
  const cx = c[0] / K;
  const cy = c[1] / K;
  const r = 6;
  for (let y = 0; y < GH; y++) {
    for (let x = 0; x < GW; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      img[y * GW + x] = (d < r ? 120 : d < r + 2 ? 120 * (1 - (d - r) / 2) : 0) + (rng() - 0.5) * 8 + light;
    }
  }
  return { img, cx, cy };
}

test('findBlob finds the dot centre to a tenth of a pixel', () => {
  const rng = makeRng(1);
  const { img, cx, cy } = dotPicture([0.5, 0.5], rng);
  const b = findBlob(img, GW, GH);
  assert.ok(b.ok);
  assert.ok(Math.hypot(b.x + 0.5 - cx, b.y + 0.5 - cy) < 0.2, `${b.x},${b.y} vs ${cx},${cy}`);
});

test('findBlob refuses a dark picture and a global light change', () => {
  const rng = makeRng(2);
  const dark = new Float32Array(GW * GH).map(() => (rng() - 0.5) * 8);
  assert.equal(findBlob(dark, GW, GH).ok, false);
  const { img } = dotPicture([0.5, 0.5], rng, { light: 60 }); // the room light changed
  assert.equal(findBlob(img, GW, GH).ok, false);
});

test('the dots give a wall homography accurate to 0.3 % of the screen', () => {
  const rng = makeRng(3);
  const pairs = [];
  for (const g of DOT_GRID) {
    const { img } = dotPicture(g, rng);
    const b = findBlob(img, GW, GH);
    pairs.push({ cam: [(b.x + 0.5) * K, (b.y + 0.5) * K], scr: g });
  }
  const r = solveWall(pairs);
  assert.ok(r.ok, r.reason);
  for (const p of [[0.25, 0.3], [0.8, 0.75], [0.05, 0.95]]) {
    const cam = applyH(Hs2c, p);
    const q = applyH(r.H, cam);
    assert.ok(Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.003, `${q} vs ${p}`);
  }
  for (let i = 0; i < 4; i++) assert.ok(Math.hypot(r.quad[i][0] - camQuad[i][0], r.quad[i][1] - camQuad[i][1]) < 4);
  const reg = quadRegion(r.quad, 1280, 720);
  assert.ok(reg.x < 260 && reg.x + reg.w > 1040 && reg.y < 140 && reg.y + reg.h > 600);
});

test('a reflection seen instead of one dot is dropped', () => {
  const rng = makeRng(4);
  const pairs = DOT_GRID.map((g) => {
    const c = applyH(Hs2c, g);
    return { cam: [c[0] + (rng() - 0.5), c[1] + (rng() - 0.5)], scr: g };
  });
  pairs[2].cam = [pairs[2].cam[0] - 150, pairs[2].cam[1] + 90];
  const r = solveWall(pairs);
  assert.ok(r.ok);
  assert.equal(r.used, DOT_GRID.length - 1);
});

test('manual corners and mappers', () => {
  const H = solveCorners(camQuad);
  const m = wallMapper(H);
  const c = m(camQuad[2]);
  assert.ok(Math.hypot(c[0] - 1, c[1] - 1) < 1e-9);
  assert.equal(solveCorners([[0, 0], [10, 10], [10, 0], [0, 10]]), null, 'crossed corners refused');
  const z = defaultZone(1280, 720, 'medium');
  assert.ok(Math.abs(z.w / z.h - 16 / 9) < 1e-9);
  const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-9;
  const a = airMapper(z, true);
  assert.ok(near(a([z.x, z.y]), [1, 0])); // mirrored: the left of the picture is the right of the screen
  const b = airMapper(z, false);
  assert.ok(near(b([z.x + z.w, z.y + z.h]), [1, 1]));
});

test('a small even light change is tolerated, the dot is still found', () => {
  const rng = makeRng(5);
  const { img, cx, cy } = dotPicture([0.1, 0.9], rng, { light: 8 });
  const b = findBlob(img, GW, GH);
  assert.ok(b.ok, b.reason);
  assert.ok(Math.hypot(b.x + 0.5 - cx, b.y + 0.5 - cy) < 0.3);
});

test('a zone from two pinches gets the screen shape and stays in the frame', () => {
  const z = zoneFromCorners([900, 200], [400, 520], 1280, 720, 16 / 9);
  assert.ok(Math.abs(z.w / z.h - 16 / 9) < 1e-9);
  assert.ok(z.w >= 500 && z.h >= 320);
  assert.ok(z.x >= 0 && z.y >= 0 && z.x + z.w <= 1280 && z.y + z.h <= 720);
  assert.equal(zoneFromCorners([600, 300], [640, 330], 1280, 720), null, 'too small');
  const r = zoneFromRel(zoneToRel(z, 1280, 720), 1920, 1080);
  assert.ok(Math.abs(r.w - z.w * 1.5) < 1e-9);
});

test('zone mode reports pinches in camera pixels and never draws', () => {
  const e = new Engine();
  e.setMode('zone');
  const D = distanceForSize(80);
  const events = [];
  let t = 0;
  const frame = (pose, cx, cy) => {
    const h = synthHand(pose, { center: [cx, cy], distance: D, frame: [1280, 720] });
    const out = e.update(t, [h]);
    t += 33;
    events.push(...out.events);
    return out;
  };
  for (let i = 0; i < 8; i++) frame('PINCH_OPEN', 400, 300);
  for (let i = 0; i < 8; i++) frame('PINCH', 400, 300);
  for (let i = 0; i < 8; i++) frame('PINCH_OPEN', 800, 500);
  for (let i = 0; i < 8; i++) frame('PINCH', 800, 500);
  const z = events.filter((ev) => ev.type === 'zonePinch');
  assert.equal(z.length, 2);
  assert.ok(Math.hypot(z[0].cam[0] - 400, z[0].cam[1] - 300) < 60, String(z[0].cam));
  assert.ok(Math.hypot(z[1].cam[0] - 800, z[1].cam[1] - 500) < 60, String(z[1].cam));
  assert.ok(!events.some((ev) => ev.type.startsWith('stroke') || ev.type === 'action'));
});

// ---------------------------------------------------------------- lens distortion, finger fix
const LENS = (k1, k2) => ({ cx: 640, cy: 360, r0: Math.hypot(1280, 720) / 2, k1, k2 });
// camera px of a screen point seen through a webcam lens (barrel distortion) and a little noise
const seen = (g, lens, rng) => {
  const c = distorter(lens)(applyH(Hs2c, g));
  return [c[0] + (rng() - 0.5) * 0.8, c[1] + (rng() - 0.5) * 0.8];
};
const gridErrors = (m, lens) => {
  const out = [];
  for (let u = 0.02; u <= 0.981; u += 0.06) for (let v = 0.02; v <= 0.981; v += 0.06) {
    const q = m(distorter(lens)(applyH(Hs2c, [u, v])));
    out.push(Math.hypot((q[0] - u) * 1920, (q[1] - v) * 1080));
  }
  return out;
};

test('distorter inverts undistorter', () => {
  const L = LENS(0.2, 0.05);
  for (const p of [[10, 10], [640, 360], [1270, 20], [900, 700]]) {
    const q = distorter(L)(undistorter(L)(p));
    assert.ok(Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-6);
  }
});

test('the webcam lens distortion is measured: the whole image is right to 2 px (9 dots, no lens: up to 20)', () => {
  const lens = LENS(0.12, 0.03);
  const rng = makeRng(21);
  const r = solveWall(DOT_GRID.map((g) => ({ cam: seen(g, lens, rng), scr: g })), { w: 1280, h: 720 });
  assert.ok(r.ok && r.dist, 'lens measured');
  assert.ok(Math.abs(r.dist.k1 - 0.12) < 0.03, `k1 ${r.dist.k1}`);
  const errs = gridErrors(wallMapper(r.H, r.dist), lens);
  assert.ok(Math.max(...errs) < 2, `max ${Math.max(...errs).toFixed(1)} px`);
  // the old way (9 dots, homography only) for comparison
  const old = [0.1, 0.5, 0.9].flatMap((v) => [0.1, 0.5, 0.9].map((u) => [u, v]));
  const r9 = solveWall(old.map((g) => ({ cam: seen(g, lens, makeRng(21)), scr: g })));
  assert.ok(Math.max(...gridErrors(wallMapper(r9.H), lens)) > 10);
  // the screen quad follows the lens too
  const q = screenQuad(r.H, r.dist);
  const true0 = distorter(lens)(applyH(Hs2c, [0, 0]));
  assert.ok(Math.hypot(q[0][0] - true0[0], q[0][1] - true0[1]) < 2);
});

test('no lens distortion: none is invented', () => {
  const rng = makeRng(22);
  const r = solveWall(DOT_GRID.map((g) => ({ cam: seen(g, LENS(0, 0), rng), scr: g })), { w: 1280, h: 720 });
  assert.ok(r.ok);
  assert.equal(r.dist, null);
});

test('affiner au doigt: the finger bias is corrected, implausible corrections refused', () => {
  const targets = [[0.12, 0.15], [0.88, 0.15], [0.5, 0.5], [0.12, 0.85], [0.88, 0.85]];
  const rng = makeRng(23);
  // the hand model puts the finger tip 14 px low and 1 % too wide, with 2 px noise
  const measured = targets.map(([u, v]) => [0.5 + (u - 0.5) * 1.01 + (rng() - 0.5) * 0.002, v + 14 / 1080 + (rng() - 0.5) * 0.003]);
  const r = solveFingerFix(measured, targets);
  assert.ok(r.ok, r.reason);
  assert.ok(r.rms * 1920 < 4 && r.rmsBefore * 1920 > 10, `${r.rms * 1920} / ${r.rmsBefore * 1920}`);
  const q = applyAffine(r.fix, [0.5 + 0.2 * 1.01, 0.3 + 14 / 1080]);
  assert.ok(Math.hypot((q[0] - 0.7) * 1920, (q[1] - 0.3) * 1080) < 4);
  // aimed beside the targets: refused
  const wild = targets.map(([u, v], i) => [u + (i % 2 ? 0.05 : -0.05), v + (i === 2 ? 0.06 : 0)]);
  assert.equal(solveFingerFix(wild, targets).ok, false);
  // far off (a calibration that is wrong): refused, redo the dots
  assert.equal(solveFingerFix(targets.map(([u, v]) => [u + 0.2, v]), targets).ok, false);
  // the mapper applies the fix after the homography
  const m = wallMapper([[1 / 1280, 0, 0], [0, 1 / 720, 0], [0, 0, 1]], null, [1, 0, 0.01, 0, 1, -0.02]);
  const z = m([640, 360]);
  assert.ok(Math.abs(z[0] - 0.51) < 1e-9 && Math.abs(z[1] - 0.48) < 1e-9);
});
