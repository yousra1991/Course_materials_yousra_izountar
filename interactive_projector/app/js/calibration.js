// calibration.js — where the hand is on the screen.
//   Mode Air: a rectangle of the camera picture (the "writing zone") is stretched over the
//             screen, mirrored like a looking-glass.
//   Mode Mur: a homography from the camera picture to the projected screen, measured by
//             projecting white dots one by one (auto) or by clicking the 4 corners (manual).
//             The 20 dots also measure the lens distortion of the webcam (barrel: straight
//             lines bend near the edges), which a homography alone cannot follow. A last,
//             optional step, "affiner au doigt", corrects what is left with the finger itself
//             (where the hand model puts the finger tip, camera beside the projector).

import { robustHomography, homography, reprojectionErrors, applyH, invert3, isConvexQuad, solve } from './homography.js';
import { tr, N_ } from './i18n.js';

// ------------------------------------------------------------------ mappers (camera px -> 0..1)
export function defaultZone(fw, fh, size = 'medium', screenAspect = 16 / 9) {
  const frac = { small: 0.42, medium: 0.56, large: 0.72 }[size] || 0.56;
  const w = fw * frac;
  const h = Math.min(fh * 0.9, w / screenAspect); // same shape as the screen: same gain in x and y
  return { x: (fw - w) / 2, y: (fh - h) / 2, w, h };
}

// Writing zone from two pinches (two opposite corners, in camera px). The zone gets the shape of
// the screen (same gain in x and y): the shorter side grows around the centre. Null if too small.
export function zoneFromCorners(a, b, fw, fh, screenAspect = 16 / 9) {
  let w = Math.abs(b[0] - a[0]);
  let h = Math.abs(b[1] - a[1]);
  if (w < fw * 0.12 && h < fh * 0.12) return null;
  if (w / h > screenAspect) h = w / screenAspect;
  else w = h * screenAspect;
  w = Math.min(w, fw);
  h = Math.min(h, fh);
  const cx = (a[0] + b[0]) / 2;
  const cy = (a[1] + b[1]) / 2;
  const x = Math.max(0, Math.min(fw - w, cx - w / 2));
  const y = Math.max(0, Math.min(fh - h, cy - h / 2));
  return { x, y, w, h };
}

// A zone kept in the settings is relative to the frame (it survives a resolution change).
export const zoneToRel = (z, fw, fh) => ({ x: z.x / fw, y: z.y / fh, w: z.w / fw, h: z.h / fh });
export const zoneFromRel = (r, fw, fh) => ({ x: r.x * fw, y: r.y * fh, w: r.w * fw, h: r.h * fh });

export function airMapper(zone, mirror = true) {
  return (p) => {
    let u = (p[0] - zone.x) / zone.w;
    const v = (p[1] - zone.y) / zone.h;
    if (mirror) u = 1 - u;
    return [u, v];
  };
}

// Radial lens distortion about the frame centre, in camera px:
//   undistorted = c + (p - c) (1 + k1 r^2 + k2 r^4), r = |p - c| / half diagonal.
export function undistorter(dist) {
  if (!dist || (!dist.k1 && !dist.k2)) return (p) => p;
  const { cx, cy, r0, k1, k2 } = dist;
  return (p) => {
    const dx = (p[0] - cx) / r0;
    const dy = (p[1] - cy) / r0;
    const r2 = dx * dx + dy * dy;
    const f = 1 + k1 * r2 + k2 * r2 * r2;
    return [cx + dx * f * r0, cy + dy * f * r0];
  };
}

// The inverse (screen corners -> camera picture), by fixed-point iteration.
export function distorter(dist) {
  if (!dist || (!dist.k1 && !dist.k2)) return (p) => p;
  const { cx, cy, r0, k1, k2 } = dist;
  return (q) => {
    const ux = (q[0] - cx) / r0;
    const uy = (q[1] - cy) / r0;
    let dx = ux;
    let dy = uy;
    for (let i = 0; i < 30; i++) {
      const r2 = dx * dx + dy * dy;
      const f = 1 + k1 * r2 + k2 * r2 * r2;
      dx = ux / f;
      dy = uy / f;
    }
    return [cx + dx * r0, cy + dy * r0];
  };
}

// Screen correction measured with the finger: an affine map [a, b, c, d, e, f] of 0..1 points.
export const applyAffine = (A, p) => [A[0] * p[0] + A[1] * p[1] + A[2], A[3] * p[0] + A[4] * p[1] + A[5]];

export function wallMapper(H, dist = null, fix = null) {
  const und = undistorter(dist);
  return fix ? (p) => applyAffine(fix, applyH(H, und(p))) : (p) => applyH(H, und(p));
}

// Camera-pixel quad of the projected screen (Mode Mur), from the calibration homography.
export function screenQuad(H, dist = null) {
  const Hi = invert3(H);
  if (!Hi) return null;
  const dis = distorter(dist);
  return [[0, 0], [1, 0], [1, 1], [0, 1]].map((p) => dis(applyH(Hi, p)));
}

// Bounding box of the quad with a margin, clamped to the frame: the tracker searches there.
export function quadRegion(quad, fw, fh, margin = 0.12) {
  const xs = quad.map((p) => p[0]);
  const ys = quad.map((p) => p[1]);
  const w = Math.max(...xs) - Math.min(...xs);
  const h = Math.max(...ys) - Math.min(...ys);
  const x0 = Math.max(0, Math.min(...xs) - w * margin);
  const y0 = Math.max(0, Math.min(...ys) - h * margin);
  const x1 = Math.min(fw, Math.max(...xs) + w * margin);
  const y1 = Math.min(fh, Math.max(...ys) + h * margin);
  return { x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), h: Math.round(y1 - y0) };
}

// ------------------------------------------------------------------ dot finding (pure)
// Median of a sample of the picture: the background level of the difference picture.
function sampleMedian(a, n = 2000) {
  const step = Math.max(1, Math.floor(a.length / n));
  const s = [];
  for (let i = 0; i < a.length; i += step) s.push(a[i]);
  s.sort((p, q) => p - q);
  return s[s.length >> 1];
}

// diff: Float32Array (gw*gh) of "dot frame - black frame" brightness. Returns the weighted
// centre of the bright blob around the brightest pixel. A picture whose whole background
// moved (room light, camera exposure) is refused: the black reference must be taken again.
export function findBlob(diff, gw, gh, { minPeak = 22, maxAreaFrac = 0.06, maxShift = 14 } = {}) {
  const base = sampleMedian(diff);
  if (Math.abs(base) > maxShift) return { ok: false, reason: 'light', base, peak: 0 };
  let peak = -Infinity;
  let pi = -1;
  for (let i = 0; i < diff.length; i++) {
    if (diff[i] > peak) {
      peak = diff[i];
      pi = i;
    }
  }
  peak -= base;
  if (pi < 0 || peak < minPeak) return { ok: false, reason: 'dot not seen', peak };
  const thr = base + Math.max(minPeak * 0.6, peak * 0.45);
  const seen = new Uint8Array(diff.length);
  const stack = [pi];
  seen[pi] = 1;
  let sw = 0;
  let sx = 0;
  let sy = 0;
  let area = 0;
  while (stack.length) {
    const i = stack.pop();
    const x = i % gw;
    const y = (i - x) / gw;
    const v = diff[i] - thr;
    sw += v;
    sx += v * x;
    sy += v * y;
    area++;
    if (area > diff.length * maxAreaFrac) return { ok: false, reason: 'too big (light changed?)', peak };
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
      const j = ny * gw + nx;
      if (!seen[j] && diff[j] > thr) {
        seen[j] = 1;
        stack.push(j);
      }
    }
  }
  if (area < 3) return { ok: false, reason: 'too small', peak };
  return { ok: true, x: sx / sw, y: sy / sw, area, peak };
}

// Solves the screen mapping from dot pairs (camera px -> screen 0..1). With a frame size and
// enough dots (>= 12), the webcam's lens distortion is measured too (k1, k2) and kept only when
// it makes the fit clearly better.
export function solveWall(pairs, frame = null) {
  if (pairs.length < 4) return { ok: false, reason: N_('pas assez de points') };
  const cam = pairs.map((p) => p.cam);
  const scr = pairs.map((p) => p.scr);
  let r = robustHomography(cam, scr, 0.015);
  if (!r) return { ok: false, reason: N_('calcul impossible') };
  let dist = null;
  if (frame && r.inliers.length >= 12) {
    const base = { cx: frame.w / 2, cy: frame.h / 2, r0: Math.hypot(frame.w, frame.h) / 2, k1: 0, k2: 0 };
    const inCam = r.inliers.map((i) => cam[i]);
    const inScr = r.inliers.map((i) => scr[i]);
    const cost = (k1, k2) => {
      const u = undistorter({ ...base, k1, k2 });
      const H = homography(inCam.map(u), inScr);
      if (!H) return Infinity;
      const e = reprojectionErrors(H, inCam.map(u), inScr);
      return Math.sqrt(e.reduce((a, x) => a + x * x, 0) / e.length);
    };
    let k = [0, 0];
    let best = cost(0, 0);
    const rms0 = best;
    for (let step = 0.08; step > 0.0005; step /= 2) {
      let moved = true;
      while (moved) {
        moved = false;
        for (const [i, d] of [[0, step], [0, -step], [1, step], [1, -step]]) {
          const t = k.slice();
          t[i] += d;
          if (Math.abs(t[0]) > 0.8 || Math.abs(t[1]) > 0.8) continue;
          const c = cost(t[0], t[1]);
          if (c < best - 1e-12) {
            best = c;
            k = t;
            moved = true;
          }
        }
      }
    }
    if (best < rms0 * 0.85) {
      dist = { ...base, k1: k[0], k2: k[1] };
      const u = undistorter(dist);
      const r2 = robustHomography(cam.map(u), scr, 0.015);
      if (r2) r = r2;
      else dist = null;
    }
  }
  const quad = screenQuad(r.H, dist);
  if (!quad || !isConvexQuad(quad)) return { ok: false, reason: N_('image projetée mal vue') };
  const ok = r.inliers.length >= 4 && r.rms < 0.01;
  return { ok, H: r.H, dist, rms: r.rms, used: r.inliers.length, quad, reason: ok ? '' : N_('points imprécis') };
}

// "Affiner au doigt": the finger pointed at a few targets. measured / target: screen 0..1 points.
// Least-squares affine map measured -> target. Refused when the correction is not plausible
// (aimed beside the targets, or a calibration far off: redo the dots instead).
export function solveFingerFix(measured, targets) {
  const n = measured.length;
  if (n < 3) return { ok: false, reason: N_('pas assez de cibles') };
  const AtA = Array.from({ length: 3 }, () => [0, 0, 0]);
  const bx = [0, 0, 0];
  const by = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const row = [measured[i][0], measured[i][1], 1];
    for (let a = 0; a < 3; a++) {
      bx[a] += row[a] * targets[i][0];
      by[a] += row[a] * targets[i][1];
      for (let b = 0; b < 3; b++) AtA[a][b] += row[a] * row[b];
    }
  }
  const X = solve(AtA, bx);
  const Y = solve(AtA, by);
  if (!X || !Y) return { ok: false, reason: N_('cibles mal placées') };
  const fix = [X[0], X[1], X[2], Y[0], Y[1], Y[2]];
  const errs = measured.map((p, i) => {
    const q = applyAffine(fix, p);
    return Math.hypot(q[0] - targets[i][0], q[1] - targets[i][1]);
  });
  const before = measured.map((p, i) => Math.hypot(p[0] - targets[i][0], p[1] - targets[i][1]));
  const rms = Math.sqrt(errs.reduce((a, e) => a + e * e, 0) / n);
  const rmsBefore = Math.sqrt(before.reduce((a, e) => a + e * e, 0) / n);
  const shift = Math.max(...measured.map((p) => {
    const q = applyAffine(fix, p);
    return Math.hypot(q[0] - p[0], q[1] - p[1]);
  }));
  const scaleOk = [fix[0], fix[4]].every((v) => v > 0.85 && v < 1.18) && Math.abs(fix[1]) < 0.12 && Math.abs(fix[3]) < 0.12;
  if (!scaleOk || shift > 0.12) return { ok: false, reason: N_('correction trop grande : refaites la calibration'), fix, rms, rmsBefore };
  if (rms > 0.025) return { ok: false, reason: N_('visez bien le centre des cibles'), fix, rms, rmsBefore };
  return { ok: true, fix, rms, rmsBefore };
}

export function solveCorners(corners) {
  if (corners.length !== 4 || !isConvexQuad(corners)) return null;
  return homography(corners, [[0, 0], [1, 0], [1, 1], [0, 1]]);
}

// ------------------------------------------------------------------ automatic calibration (DOM)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function nextFrame(video) {
  return new Promise((r) => {
    if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(() => r());
    else setTimeout(r, 40);
  });
}

function grabber(video, maxW = 960) {
  const fw = video.videoWidth;
  const fh = video.videoHeight;
  const gw = Math.min(maxW, fw);
  const gh = Math.round((gw * fh) / fw);
  const c = document.createElement('canvas');
  c.width = gw;
  c.height = gh;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  return {
    gw,
    gh,
    k: fw / gw,
    async avg(n) {
      const acc = new Float32Array(gw * gh);
      for (let f = 0; f < n; f++) {
        await nextFrame(video);
        ctx.drawImage(video, 0, 0, gw, gh);
        const d = ctx.getImageData(0, 0, gw, gh).data;
        for (let i = 0, j = 0; i < acc.length; i++, j += 4) acc[i] += 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2];
      }
      for (let i = 0; i < acc.length; i++) acc[i] /= n;
      return acc;
    },
  };
}

// 5 x 4 dots, close to the edges: enough to measure the lens distortion of the webcam.
export const DOT_GRID = [0.08, 0.36, 0.64, 0.92].flatMap((v) => [0.06, 0.28, 0.5, 0.72, 0.94].map((u) => [u, v]));

// Projects the dots and measures them. `ui` = {canvas, say(text)}. Returns solveWall() + pairs.
export async function autoCalibrateWall(video, ui) {
  const cv = ui.canvas;
  const W = window.innerWidth;
  const H = window.innerHeight;
  const dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(W * dpr);
  cv.height = Math.round(H * dpr);
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const black = () => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
  };
  const g = grabber(video);
  black();
  ui.say(tr('Calibration : ne bougez pas la caméra et restez hors de l’image…'));
  await wait(1000);
  let ref = await g.avg(5);
  const pairs = [];
  const r = Math.max(14, 0.035 * Math.min(W, H));
  const dot = (u, v) => {
    black();
    const grad = ctx.createRadialGradient(u * W, v * H, 0, u * W, v * H, r);
    grad.addColorStop(0, '#fff');
    grad.addColorStop(0.75, '#fff');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(u * W, v * H, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (let i = 0; i < DOT_GRID.length; i++) {
    const [u, v] = DOT_GRID[i];
    let b = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      dot(u, v);
      ui.say(tr('Point {i} / {n}', { i: i + 1, n: DOT_GRID.length }));
      await wait(420);
      const img = await g.avg(3);
      const diff = new Float32Array(img.length);
      for (let k = 0; k < img.length; k++) diff[k] = img[k] - ref[k];
      b = findBlob(diff, g.gw, g.gh);
      if (b.ok || b.reason !== 'light') break;
      // the room light or the camera exposure changed: take the black picture again
      black();
      await wait(700);
      ref = await g.avg(5);
    }
    if (b.ok) pairs.push({ cam: [(b.x + 0.5) * g.k, (b.y + 0.5) * g.k], scr: [u, v], peak: b.peak });
    if (ui.onDot) ui.onDot(i, b);
  }
  black();
  const res = solveWall(pairs, { w: video.videoWidth, h: video.videoHeight });
  res.pairs = pairs;
  res.frame = { w: video.videoWidth, h: video.videoHeight };
  return res;
}
