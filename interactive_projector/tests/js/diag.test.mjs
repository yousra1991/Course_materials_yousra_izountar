// Diagnostic report: numbers from the frames, never a picture.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Diag } from '../../app/js/diag.js';
import { analyze } from '../../app/js/hands.js';
import { synthHand, makeRng, distanceForSize } from '../../app/js/synth.js';

test('the report sums up speed, hand size, jitter, poses and calibration', () => {
  const d = new Diag();
  const rng = makeRng(1);
  for (let i = 0; i < 120; i++) {
    const t = 1000 + i * 33;
    const seen = i % 10 !== 0; // the hand is missing in 10 % of the frames
    const h = synthHand(i < 60 ? 'POINT' : 'OPEN', { center: [640, 360], distance: distanceForSize(70), noise2: 0.5, rng });
    const m = seen ? analyze(h) : null;
    const raw = [800 + (rng() - 0.5) * 4, 450 + (rng() - 0.5) * 4];
    d.frame({ t, ms: 20 + (i % 5), m, raw: seen ? raw : null, palm: seen ? m.palm : null, camFps: 30, delay: 60, events: i === 30 ? [{ type: 'strokeStart' }] : [] });
  }
  const s = d.summary();
  assert.ok(Math.abs(s.handRate - 0.9) < 0.01);
  assert.ok(s.size.median > 55 && s.size.median < 85, `size ${s.size.median}`);
  assert.ok(s.jitter > 0.5 && s.jitter < 3, `jitter ${s.jitter}`);
  assert.equal(s.strokes, 1);
  assert.deepEqual(s.poses.map((p) => p[0]).sort(), ['OPEN', 'POINT']);
  const text = d.report({
    version: 'v', screen: { w: 1920, h: 1080, dpr: 1, full: true }, mode: 'wall', delegate: 'GPU', trackerFps: 30,
    settings: { smoothing: 'normal' },
    wall: { v: 2, used: 20, rms: 0.002, dist: { k1: 0.1, k2: 0.01 }, fix: [1, 0, 0, 0, 1, 0], fingerRms: 0.002, fingerBefore: 0.008, date: 0 },
  });
  for (const k of ['Taille de la main', 'Tremblement', 'Retard caméra→trait  60 ms', 'webcam 30 images/s', 'corrigé (k1 0.100', 'Affiné au doigt .... oui', 'smoothing : normal', 'aucune image']) {
    assert.ok(text.includes(k), `missing "${k}"\n${text}`);
  }
});
