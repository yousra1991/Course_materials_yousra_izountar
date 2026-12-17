// Offline evaluation for the conference paper (docs/paper/). Every number of the paper's tables
// comes from this script: node tools/paper_eval.mjs [out.json]
// It uses only the app's pure modules, the real MediaPipe landmarks of tests/fixtures and the
// synthetic hands of app/js/synth.js. No camera, no browser. Deterministic (seeded).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyze } from '../app/js/hands.js';
import { synthHand, makeRng, distanceForSize, SYNTH_POSES } from '../app/js/synth.js';
import { solveWall, solveFingerFix, wallMapper, distorter, DOT_GRID, applyAffine } from '../app/js/calibration.js';
import { homography, applyH, invert3 } from '../app/js/homography.js';
import { recognize } from '../app/js/shapes.js';
import { compile, sample } from '../app/js/expr.js';
import { Engine } from '../app/js/engine.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = { env: { node: process.version, cpu: os.cpus()[0].model, date: new Date().toISOString().slice(0, 10) } };
const pct = (a, n) => Math.round((1000 * a) / n) / 10;
const stats = (xs) => {
  const s = xs.slice().sort((a, b) => a - b);
  const q = (f) => s[Math.min(s.length - 1, Math.floor(f * s.length))];
  return { mean: +(s.reduce((a, x) => a + x, 0) / s.length).toFixed(2), median: +q(0.5).toFixed(2), p95: +q(0.95).toFixed(2), max: +s[s.length - 1].toFixed(2), n: s.length };
};
const gauss = (rng) => {
  const u = Math.max(1e-12, rng());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
};

// ------------------------------------------------------------------ E1 hand poses
{
  const fx = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/real_hands.json')));
  let n = 0;
  let ok = 0;
  const labels = {};
  for (const row of fx.photos) {
    for (const h of row.hands) {
      if (row.label === null) continue;
      const hand = { image: h.image.map((p) => [p[0] * row.width, p[1] * row.height, p[2] * row.width]), world: h.world, handedness: h.handedness, score: h.score };
      n++;
      labels[row.label] = (labels[row.label] || 0) + 1;
      if (analyze(hand).pose === row.label) ok++;
    }
  }
  out.realPoses = { photos: fx.photos.length, hands: n, correct: ok, accuracy: pct(ok, n), labels };

  // synthetic sweep: views x hand sizes, random rotation, joint jitter and landmark noise
  const rng = makeRng(11);
  const U = (a, b) => a + (b - a) * rng();
  const poses = SYNTH_POSES.filter((p) => p !== 'PINCH_OPEN');
  const views = { palm: () => U(-45, 45), back: () => U(140, 220), side: () => U(-75, -45) };
  const sizes = [[30, 45], [45, 70], [70, 140]];
  const N = 100;
  const table = {};
  let nearPinchFalse = 0;
  let nearPinchN = 0;
  for (const [view, yawF] of Object.entries(views)) {
    table[view] = {};
    for (const [s0, s1] of sizes) {
      let good = 0;
      let all = 0;
      for (const pose of poses) {
        for (let i = 0; i < N; i++) {
          const size = U(s0, s1);
          const h = synthHand(pose, { roll: U(-35, 35), yaw: yawF(), pitch: U(-30, 30), distance: distanceForSize(size), noise2: 0.01 * size, noise3: 0.003, jitter: 5, mirror: rng() < 0.5, rng });
          all++;
          if (analyze(h).pose === pose) good++;
        }
      }
      // a hand about to pinch must not be read as a pinch (no false clicks)
      for (let i = 0; i < N; i++) {
        const size = U(s0, s1);
        const m = analyze(synthHand('PINCH_OPEN', { roll: U(-35, 35), yaw: yawF(), pitch: U(-30, 30), distance: distanceForSize(size), noise2: 0.01 * size, noise3: 0.003, jitter: 5, mirror: rng() < 0.5, rng }));
        nearPinchN++;
        if (m.pinched) nearPinchFalse++;
      }
      table[view][`${s0}-${s1}px`] = pct(good, all);
    }
  }
  out.synthPoses = { poses: poses.length, perCell: N * poses.length, accuracy: table, nearPinchReadAsPinch: pct(nearPinchFalse, nearPinchN) };
}

// ------------------------------------------------------------------ E2 Mode Mur calibration
{
  const SW = 1920;
  const SH = 1080;
  const frame = { w: 1280, h: 720 };
  const quad = [[236, 112], [1050, 130], [1074, 596], [214, 578]]; // projected screen in the camera picture
  const Hcam = homography([[0, 0], [1, 0], [1, 1], [0, 1]], quad); // screen 0..1 -> undistorted camera px
  const testPts = [];
  for (let j = 0; j <= 18; j++) for (let i = 0; i <= 32; i++) testPts.push([0.02 + (0.96 * i) / 32, 0.02 + (0.96 * j) / 18]);
  const cases = { none: { k1: 0, k2: 0 }, mild: { k1: -0.08, k2: 0.01 }, strong: { k1: -0.18, k2: 0.04 } };
  const res = {};
  for (const [name, k] of Object.entries(cases)) {
    const dist = { cx: frame.w / 2, cy: frame.h / 2, r0: Math.hypot(frame.w, frame.h) / 2, ...k };
    const toCam = (s) => distorter(dist)(applyH(Hcam, s)); // what the webcam sees of a screen point
    for (const sigma of [0.3, 1.0]) {
      const errH = [];
      const errHD = [];
      const rng = makeRng(21);
      for (let trial = 0; trial < 40; trial++) {
        const pairs = DOT_GRID.map((s) => {
          const c = toCam(s);
          return { scr: s, cam: [c[0] + sigma * gauss(rng), c[1] + sigma * gauss(rng)] };
        });
        const onlyH = solveWall(pairs, null);
        const full = solveWall(pairs, frame);
        for (const [sol, arr] of [[onlyH, errH], [full, errHD]]) {
          if (!sol.H) continue;
          const map = wallMapper(sol.H, sol.dist);
          for (const s of testPts) {
            const q = map(toCam(s));
            arr.push(Math.hypot((q[0] - s[0]) * SW, (q[1] - s[1]) * SH));
          }
        }
      }
      res[`${name} σ=${sigma}px`] = { homographyOnly: stats(errH), withDistortion: stats(errHD) };
    }
  }
  out.wallCalibration = { screen: `${SW}x${SH}`, camera: `${frame.w}x${frame.h}`, dots: DOT_GRID.length, trials: 40, testPoints: 33 * 19, errorsPx: res };

  // finger fine-tuning: the fingertip landmark is not the touch point (bias); 5 targets
  const rng = makeRng(5);
  const targets = [[0.12, 0.15], [0.88, 0.15], [0.5, 0.5], [0.12, 0.85], [0.88, 0.85]];
  const before = [];
  const after = [];
  for (let trial = 0; trial < 200; trial++) {
    const bias = [0.01 + 0.006 * gauss(rng), 0.018 + 0.006 * gauss(rng)];
    const scale = 1 + 0.02 * gauss(rng);
    const seen = (s) => [0.5 + (s[0] - 0.5) * scale + bias[0], 0.5 + (s[1] - 0.5) * scale + bias[1]];
    const measured = targets.map((tg) => {
      const q = seen(tg);
      return [q[0] + 0.003 * gauss(rng), q[1] + 0.003 * gauss(rng)];
    });
    const f = solveFingerFix(measured, targets);
    if (!f.fix) continue;
    for (let i = 0; i < 40; i++) {
      const s = [0.05 + 0.9 * rng(), 0.05 + 0.9 * rng()];
      const q = seen(s);
      before.push(Math.hypot((q[0] - s[0]) * 1920, (q[1] - s[1]) * 1080));
      const r = f.ok ? applyAffine(f.fix, q) : q;
      after.push(Math.hypot((r[0] - s[0]) * 1920, (r[1] - s[1]) * 1080));
    }
  }
  out.fingerFix = { trials: 200, beforePx: stats(before), afterPx: stats(after) };
}

// ------------------------------------------------------------------ E3 Formes nettes
{
  const rng = makeRng(31);
  const U = (a, b) => a + (b - a) * rng();
  // a hand-drawn stroke: points every ~6 units with a smooth wobble (random walk, low-passed) + jitter
  const hand = (pts, amp) => {
    let w = [0, 0];
    return pts.map(([x, y]) => {
      w = [0.85 * w[0] + 0.15 * amp * gauss(rng), 0.85 * w[1] + 0.15 * amp * gauss(rng)];
      return [x + 2.2 * w[0] + 0.4 * amp * gauss(rng), y + 2.2 * w[1] + 0.4 * amp * gauss(rng)];
    });
  };
  const poly = (vs, step = 6) => {
    const o = [];
    for (let i = 1; i < vs.length; i++) {
      const [a, b] = [vs[i - 1], vs[i]];
      const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
      for (let k = 0; k < n; k++) o.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    o.push(vs[vs.length - 1]);
    return o;
  };
  const rot = (p, c, a) => [c[0] + (p[0] - c[0]) * Math.cos(a) - (p[1] - c[1]) * Math.sin(a), c[1] + (p[0] - c[0]) * Math.sin(a) + (p[1] - c[1]) * Math.cos(a)];
  const gens = {
    line: () => {
      const c = [U(500, 1100), U(300, 600)];
      const L = U(250, 800);
      const a = U(0, Math.PI);
      return { want: 'line', pts: poly([[c[0] - (L / 2) * Math.cos(a), c[1] - (L / 2) * Math.sin(a)], [c[0] + (L / 2) * Math.cos(a), c[1] + (L / 2) * Math.sin(a)]]) };
    },
    arrow: () => {
      const a0 = [U(200, 500), U(250, 650)];
      const L = U(350, 700);
      const ang = U(-0.6, 0.6);
      const b = [a0[0] + L * Math.cos(ang), a0[1] + L * Math.sin(ang)];
      const h = U(50, 90);
      const w1 = rot([b[0] - h, b[1] - h * 0.7], b, ang);
      const w2 = rot([b[0] - h, b[1] + h * 0.7], b, ang);
      return { want: 'arrow', pts: poly([a0, b, w1, b, w2]) };
    },
    ellipse: () => {
      const c = [U(500, 1100), U(350, 550)];
      const rx = U(110, 320);
      const ry = rx * U(0.45, 1);
      const s = U(0, 6.28);
      const turn = U(0.96, 1.06);
      const n = 100;
      return { want: 'ellipse', pts: Array.from({ length: n + 1 }, (_, k) => { const a = s + (k / n) * 2 * Math.PI * turn; return [c[0] + rx * Math.cos(a), c[1] + ry * Math.sin(a)]; }) };
    },
    rectangle: () => {
      const c = [U(500, 1100), U(350, 550)];
      const w = U(250, 600);
      const h = U(160, 380);
      const a = U(-0.07, 0.07);
      const vs = [[c[0] - w / 2, c[1] - h / 2], [c[0] + w / 2, c[1] - h / 2], [c[0] + w / 2, c[1] + h / 2], [c[0] - w / 2, c[1] + h / 2], [c[0] - w / 2, c[1] - h / 2 + 6]].map((p) => rot(p, c, a));
      return { want: 'rect', pts: poly(vs) };
    },
    triangle: () => {
      const c = [U(500, 1100), U(350, 550)];
      const r = U(150, 330);
      const a0 = U(0, 6.28);
      const vs = [0, 1, 2].map((k) => { const a = a0 + (k * 2 * Math.PI) / 3 + U(-0.35, 0.35); return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]; });
      return { want: 'poly3', pts: poly([...vs, [vs[0][0] + 5, vs[0][1] + 4]]) };
    },
  };
  // strokes that must stay as drawn: writing and free curves
  const negs = {
    'wave (≈ letters m, w)': () => {
      const x0 = U(200, 600);
      const A = U(40, 120);
      const L = U(300, 700);
      const per = U(80, 180);
      return Array.from({ length: 120 }, (_, k) => { const x = (k / 119) * L; return [x0 + x, 450 + A * Math.sin((2 * Math.PI * x) / per)]; });
    },
    'spiral': () => {
      const c = [800, 450];
      const R = U(150, 300);
      return Array.from({ length: 160 }, (_, k) => { const f = k / 159; const a = f * 2 * Math.PI * U(1.6, 2.4); return [c[0] + R * (0.25 + 0.75 * f) * Math.cos(a), c[1] + R * (0.25 + 0.75 * f) * Math.sin(a)]; });
    },
    'open arc (C, U)': () => {
      const c = [800, 450];
      const r = U(120, 300);
      const s = U(0, 6.28);
      const turn = U(0.45, 0.72);
      return Array.from({ length: 80 }, (_, k) => { const a = s + (k / 79) * 2 * Math.PI * turn; return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]; });
    },
    'letter S': () => {
      const c = [800, 450];
      const r = U(70, 160);
      const top = Array.from({ length: 40 }, (_, k) => { const a = -0.3 - (k / 39) * Math.PI * 1.3; return [c[0] + r * Math.cos(a), c[1] - r + r * Math.sin(a)]; });
      const bot = Array.from({ length: 40 }, (_, k) => { const a = -Math.PI / 2 + (k / 39) * Math.PI * 1.3; return [c[0] + r * Math.cos(a), c[1] + r + r * Math.sin(a)]; });
      return [...top, ...bot];
    },
    'zigzag (N, Z, M)': () => {
      const x0 = U(300, 600);
      const y0 = U(300, 400);
      const w = U(140, 260);
      const h = U(180, 320);
      const n = 3 + Math.floor(rng() * 3);
      return poly(Array.from({ length: n + 1 }, (_, k) => [x0 + (k * w) / n, k % 2 ? y0 : y0 + h]));
    },
    'check mark': () => {
      const a = [U(400, 600), U(350, 450)];
      const s = U(60, 120);
      const L = U(220, 420);
      return poly([a, [a[0] + s * 0.7, a[1] + s], [a[0] + s * 0.7 + L * 0.55, a[1] + s - L]]);
    },
  };
  const N = 300;
  const amps = [2, 4, 7, 12];
  // the real size of the wobble: RMS distance of a hand-drawn line from the true line
  const wobbleRms = amps.map((amp) => {
    const L = Array.from({ length: 150 }, (_, k) => [300 + 6 * k, 450]);
    let sq = 0;
    let n = 0;
    for (let r = 0; r < 50; r++) for (const q of hand(L, amp)) { sq += (q[1] - 450) ** 2; n++; }
    return +Math.sqrt(sq / n).toFixed(1);
  });
  const posRes = {};
  const wrongRes = {}; // recognised as another shape (a miss that changes the drawing)
  for (const [name, g] of Object.entries(gens)) {
    posRes[name] = {};
    wrongRes[name] = {};
    for (const amp of amps) {
      let ok = 0;
      let wrong = 0;
      for (let i = 0; i < N; i++) {
        const { want, pts } = g();
        const r = recognize(hand(pts, amp));
        const kind = r ? (r.kind === 'poly' ? `poly${r.pts.length}` : r.kind) : null;
        if (kind === want) ok++;
        else if (kind) wrong++;
      }
      posRes[name][`±${amp}`] = pct(ok, N);
      wrongRes[name][`±${amp}`] = pct(wrong, N);
    }
  }
  const negRes = {};
  for (const [name, g] of Object.entries(negs)) {
    negRes[name] = {};
    for (const amp of amps) {
      let changed = 0;
      for (let i = 0; i < N; i++) if (recognize(hand(g(), amp))) changed++;
      negRes[name][`±${amp}`] = pct(changed, N);
    }
  }
  out.shapes = { perCell: N, wobble: amps, wobbleRmsUnits: wobbleRms, recognisedPct: posRes, wrongShapePct: wrongRes, falseChangePct: negRes };
}

// ------------------------------------------------------------------ E4 click freeze and E5 tip prediction (engine)
{
  // Mode Mur engine: the anchor is the index tip; camera px -> screen px with a gain of 1.5
  const G = 1.5;
  const mk = (o) => {
    const e = new Engine(o);
    e.anchor = 'indexTip';
    e.map = (p) => [p[0] * G, p[1] * G];
    e.screen = { w: 1920, h: 1080 };
    return e;
  };
  const tipOf = (pose, size, roll) => {
    const h = synthHand(pose, { center: [640, 360], distance: distanceForSize(size), roll });
    return [h.image[8][0] - 640, h.image[8][1] - 360];
  };
  // E4: the hand aims at a button with the index tip, then pinches. Error of the click point.
  const res = {};
  for (const freezeMs of [0, 90]) {
    const errs = [];
    const rng = makeRng(41);
    for (let trial = 0; trial < 200; trial++) {
      const e = mk({ freezeMs });
      const size = 60 + 60 * rng();
      const roll = -20 + 40 * rng();
      const aim = [400 + 400 * rng(), 200 + 300 * rng()]; // camera px of the aimed point
      let click = null;
      e.hitTest = () => ({ id: 'btn' });
      let t = 0;
      const seq = [...Array(15).fill('PINCH_OPEN'), ...Array(8).fill('PINCH')];
      const off = tipOf('PINCH_OPEN', size, roll); // the hand is placed so that its open index tip is on the target
      for (const pose of seq) {
        const h = synthHand(pose, { center: [aim[0] - off[0], aim[1] - off[1]], distance: distanceForSize(size), roll, noise2: 0.008 * size, rng });
        const o = e.update(t, [h]);
        for (const ev of o.events) if (ev.type === 'uiDown' && !click) click = [ev.x, ev.y];
        t += 1000 / 30;
      }
      if (click) errs.push(Math.hypot(click[0] - aim[0] * G, click[1] - aim[1] * G));
    }
    res[`freeze ${freezeMs} ms`] = stats(errs);
  }
  out.clickFreeze = { trials: 200, errorPx: res };

  // E5: writing a cursive-like curve at 30 fps with a camera + processing delay. The drawn end
  // of the line is compared with where the finger really is now.
  // about 0.3 m/s on a 2 m wide projection (1920 px): a brisk handwriting speed
  const path = (t) => {
    const s = t / 1000;
    return [700 + 90 * Math.sin(2 * Math.PI * 0.55 * s) + 70 * s, 450 + 45 * Math.sin(2 * Math.PI * 1.3 * s + 0.6)];
  };
  const pred = {};
  for (const delay of [100, 150]) {
    for (const predictMs of [0, 60, 100]) {
      const e = mk({ predictMs });
      e.pointWrites = true; // Mode Mur default: the extended index is the pen
      const rng = makeRng(51);
      const errs = [];
      const size = 80;
      const off = tipOf('POINT', size, 0);
      for (let k = 0; k < 120; k++) {
        const t = k * (1000 / 30);
        const seen = path(Math.max(0, t - delay)); // the camera picture is `delay` ms old
        const c = [seen[0] / G, seen[1] / G];
        const h = synthHand('POINT', { center: [c[0] - off[0], c[1] - off[1]], distance: distanceForSize(size), noise2: 0.006 * size, rng });
        const o = e.update(t, [h]);
        if (k > 20 && o.cursor.state === 'draw') {
          const shown = o.cursor.tip || [o.cursor.x, o.cursor.y];
          const truth = path(t);
          errs.push(Math.hypot(shown[0] - truth[0], shown[1] - truth[1]));
        }
      }
      pred[`delay ${delay} ms, predict ${predictMs} ms`] = stats(errs);
    }
  }
  const sp = [];
  for (let k = 1; k < 120; k++) {
    const a = path((k - 1) * 33.3);
    const b = path(k * 33.3);
    sp.push(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.0333);
  }
  out.tipPrediction = { meanSpeedPxPerS: Math.round(stats(sp).mean), errorPx: pred };
}

// ------------------------------------------------------------------ E7 jitter and lag of the hover cursor
// A pointing hand (Mode Mur mapping, gain 1.5 to a 1080p screen) is held still, then moved at a
// constant speed. Jitter: RMS distance of the cursor to its mean while the hand is still.
// Lag: mean distance between the cursor and the true point while the hand moves.
{
  const G = 1.5;
  const configs = {
    'no filter': { hover: { minCutoff: 1e9, beta: 0, deadZone: 0 } },
    'One-Euro': { hover: { deadZone: 0 } },
    'One-Euro + dead zone (default)': {},
  };
  const size = 80;
  const off = (() => {
    const h = synthHand('POINT', { center: [640, 360], distance: distanceForSize(size) });
    return [h.image[8][0] - 640, h.image[8][1] - 360];
  })();
  const run = (cfg, noiseFrac, speed, seed) => {
    const e = new Engine(cfg);
    e.anchor = 'indexTip';
    e.map = (p) => [p[0] * G, p[1] * G];
    const rng = makeRng(seed);
    const pts = [];
    for (let k = 0; k < 150; k++) {
      const t = k * (1000 / 30);
      const tip = [500 + (speed / G) * (t / 1000), 360]; // camera px of the true index tip
      const h = synthHand('POINT', { center: [tip[0] - off[0], tip[1] - off[1]], distance: distanceForSize(size), noise2: noiseFrac * size, rng });
      const o = e.update(t, [h]);
      if (k >= 30 && o.cursor) pts.push([o.cursor.x, o.cursor.y, tip[0] * G, tip[1] * G]);
    }
    return pts;
  };
  const noises = [0.005, 0.01, 0.02];
  const jitter = {};
  const lag = {};
  for (const [name, cfg] of Object.entries(configs)) {
    jitter[name] = {};
    for (const nf of noises) {
      const per = [];
      for (let s = 0; s < 40; s++) {
        const pts = run(cfg, nf, 0, 700 + s);
        const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
        const my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
        per.push(Math.sqrt(pts.reduce((a, p) => a + (p[0] - mx) ** 2 + (p[1] - my) ** 2, 0) / pts.length));
      }
      jitter[name][`noise ${nf * 100}%`] = +(per.reduce((a, b) => a + b, 0) / per.length).toFixed(2);
    }
    const errs = [];
    for (let s = 0; s < 40; s++) for (const p of run(cfg, 0.01, 300, 900 + s)) errs.push(Math.hypot(p[0] - p[2], p[1] - p[3]));
    lag[name] = +stats(errs).mean.toFixed(2);
  }
  out.cursorFilter = { handPx: size, trials: 40, jitterPx: jitter, lagPxAt300pxPerS: lag };
}

// ------------------------------------------------------------------ E6 run time of the pure parts
{
  const time = (f, n) => {
    for (let i = 0; i < Math.min(50, n); i++) f(i);
    const t0 = process.hrtime.bigint();
    for (let i = 0; i < n; i++) f(i);
    return Number(process.hrtime.bigint() - t0) / 1e6 / n; // ms per call
  };
  const hands = Array.from({ length: 64 }, (_, i) => synthHand(['OPEN', 'PINCH', 'POINT', 'FIST'][i % 4], { roll: i, noise2: 1, rng: makeRng(i + 1) }));
  const e = new Engine();
  e.map = (p) => p;
  const ellipse = Array.from({ length: 200 }, (_, k) => [800 + 300 * Math.cos((k / 199) * 6.4), 450 + 180 * Math.sin((k / 199) * 6.4)]);
  const f = compile('2sin(x) + x²/4');
  out.runtimeMs = {
    analyzeHand: +time((i) => analyze(hands[i % 64]), 20000).toFixed(4),
    engineFrame: +time((i) => e.update(i * 33.3, [hands[i % 64]]), 20000).toFixed(4),
    recogniseStroke200pts: +time(() => recognize(ellipse), 3000).toFixed(4),
    compileAndSample900: +time(() => sample(compile('2sin(x) + x²/4'), -10, 10, -6, 6, 900), 1000).toFixed(4),
    evaluateOnce: +time((i) => f(i / 100), 200000).toFixed(6),
  };
}

const file = process.argv[2] || path.join(ROOT, 'docs/paper/results.json');
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, JSON.stringify(out, null, 2) + '\n');
console.log(JSON.stringify(out, null, 2));
