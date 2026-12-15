// hands.js — hand shape analysis from the 21 MediaPipe Hand Landmarker points.
// Pure functions (no DOM), shared by the app and the Node tests.
//
// A hand is { image: [[x, y, z] x21] in camera pixels, world: [[x, y, z] x21] in metres,
//             handedness: 'Left' | 'Right', score }.
// The image points carry the true up/down/left/right of the camera picture. The world points
// are metric and keep their shape when a finger points at the camera, where the image points
// are foreshortened. Each finger therefore gets a "curl" from both views (0 = straight,
// 1 = folded), and the image view weighs less when that finger is foreshortened.

export const WRIST = 0;
export const CHAINS = {
  thumb: [1, 2, 3, 4],
  index: [5, 6, 7, 8],
  middle: [9, 10, 11, 12],
  ring: [13, 14, 15, 16],
  pinky: [17, 18, 19, 20],
};
export const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'];
export const LINKS = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11],
  [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

// Thresholds measured on real MediaPipe output (tests/fixtures/real_hands.json) and on the
// kinematic hands of tests/js/synth.mjs. Change them only with the tests.
export const T = {
  extendedBelow: 0.42,     // finger curl below this = extended
  foldedAbove: 0.58,       // finger curl above this = folded (between: uncertain)
  thumbExtendedBelow: 0.40,
  thumbFoldedAbove: 0.62,
  pinchEnter: 0.30,        // thumb tip - index tip distance / hand size: pinch closes below
  pinchExit: 0.42,         // and opens again above (hysteresis)
  okFingersBelow: 0.45,    // OK sign: middle, ring and pinky curls below this
  okIndexAbove: 0.12,      // OK sign: the index is bent (a straight index is not an OK)
  thumbVertical: 60,       // degrees from vertical for thumb up / thumb down
};

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lin = (v, a, b) => clamp01((v - a) / (b - a)); // a -> 0, b -> 1

export function d2(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}
export function d3(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

// Bend at b in degrees: 0 when a-b-c is a straight line, 180 when folded back.
function bend(a, b, c, dims) {
  const u = [a[0] - b[0], a[1] - b[1], dims === 3 ? a[2] - b[2] : 0];
  const v = [c[0] - b[0], c[1] - b[1], dims === 3 ? c[2] - b[2] : 0];
  const nu = Math.hypot(u[0], u[1], u[2]);
  const nv = Math.hypot(v[0], v[1], v[2]);
  if (nu < 1e-9 || nv < 1e-9) return 0;
  const cos = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (nu * nv);
  return 180 - (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

function chainLength(pts, idx, dist) {
  let s = 0;
  for (let i = 1; i < idx.length; i++) s += dist(pts[idx[i - 1]], pts[idx[i]]);
  return s;
}

// Pixels per metre of the palm segment that is the least foreshortened.
function pixelsPerMetre(im, w) {
  let k = 0;
  for (const [a, b] of [[0, 5], [0, 9], [0, 13], [0, 17], [5, 17]]) {
    const m = d3(w[a], w[b]);
    if (m > 1e-6) k = Math.max(k, d2(im[a], im[b]) / m);
  }
  return k;
}

function fingerCurl(im, w, chain, k) {
  const [m, p, d, t] = chain;
  // image view
  const tail2 = bend(im[m], im[p], im[d], 2) + bend(im[p], im[d], im[t], 2);
  const r2 = d2(im[t], im[WRIST]) / Math.max(1e-6, d2(im[p], im[WRIST]));
  const curl2 = 0.5 * lin(tail2, 50, 150) + 0.5 * lin(r2, 1.18, 0.82);
  // world view
  const tail3 = bend(w[m], w[p], w[d], 3) + bend(w[p], w[d], w[t], 3);
  const r3 = d3(w[t], w[WRIST]) / Math.max(1e-6, d3(w[p], w[WRIST]));
  const curl3 = 0.5 * lin(tail3, 75, 150) + 0.5 * lin(r3, 1.18, 0.85);
  // how much of the finger lies in the image plane (1 = all of it)
  const proj = chainLength(im, chain, d2) / Math.max(1e-6, k * chainLength(w, chain, d3));
  const w2 = 0.65 * lin(proj, 0.35, 0.75);
  return { curl: w2 * curl2 + (1 - w2) * curl3, curl2, curl3, proj, tail2, tail3, r2, r3 };
}

// Thumb: folded when its tip rests on the other fingers (close to one of their knuckles), out
// when it is away from all of them. Real hands: out 0.49-1.01 (world), folded 0.10-0.29.
const KNUCKLES = [5, 6, 9, 10, 13, 14, 17, 18];
function thumbCurl(im, w, k, size3, size2) {
  let near2 = Infinity;
  let near3 = Infinity;
  for (const j of KNUCKLES) {
    near2 = Math.min(near2, d2(im[4], im[j]));
    near3 = Math.min(near3, d3(w[4], w[j]));
  }
  near2 /= Math.max(1e-6, size2);
  near3 /= Math.max(1e-6, size3);
  const curl2 = lin(near2, 0.50, 0.25);
  const curl3 = lin(near3, 0.48, 0.30);
  // the image view is trusted only when the thumb lies across the picture: a thumb that
  // points at the camera projects onto the knuckles although it is out
  const proj = chainLength(im, CHAINS.thumb, d2) / Math.max(1e-6, k * chainLength(w, CHAINS.thumb, d3));
  const w2 = 0.5 * lin(proj, 0.55, 0.9);
  return { curl: w2 * curl2 + (1 - w2) * curl3, curl2, curl3, proj, near2, near3 };
}

// Hand size in pixels (wrist -> middle knuckle) from the least foreshortened palm segment,
// with the palm proportions of real hands.
export function palmSize2d(im) {
  return Math.max(d2(im[0], im[9]), d2(im[0], im[5]) / 1.05, d2(im[0], im[13]) / 0.94,
    d2(im[0], im[17]) / 0.9, d2(im[5], im[17]) / 0.8);
}

// Measurements of one hand. `prev` is the measurement of the same hand at the previous frame
// (or null): it gives the hysteresis of the pinch and of each finger.
export function measure(hand, prev = null) {
  const im = hand.image;
  const w = hand.world;
  const size3 = Math.max(1e-6, d3(w[0], w[9]));
  const k = pixelsPerMetre(im, w);
  const size2 = palmSize2d(im); // hand size in pixels
  const fingers = {};
  for (const f of FINGERS) {
    const r = f === 'thumb' ? thumbCurl(im, w, k, size3, size2) : fingerCurl(im, w, CHAINS[f], k);
    const lo = f === 'thumb' ? T.thumbExtendedBelow : T.extendedBelow;
    const hi = f === 'thumb' ? T.thumbFoldedAbove : T.foldedAbove;
    let state = r.curl < lo ? 'ext' : r.curl > hi ? 'fold' : 'mid';
    const was = prev && prev.fingers[f] && prev.fingers[f].state;
    // hysteresis: a finger keeps its state while it stays in the uncertain band
    if (state === 'mid' && (was === 'ext' || was === 'fold')) state = was;
    fingers[f] = { ...r, state };
  }
  // Thumb tip - index tip distance. The image view (x, y and the predicted depth z) is the most
  // reliable when both fingers lie across the picture (an OK sign facing the camera: 0.14-0.25
  // in the image view but up to 0.7 in the world view). When one of them points at the camera
  // the world view takes over.
  const pinch25 = d3(im[4], im[8]) / Math.max(1e-6, size2);
  const pinch3 = d3(w[4], w[8]) / size3;
  const wp = lin(Math.min(fingers.index.proj, fingers.thumb.proj), 0.35, 0.7);
  const pinch = wp * pinch25 + (1 - wp) * pinch3;
  const wasPinched = !!(prev && prev.pinched);
  const indexFist = fingers.index.curl > 0.8 && d3(w[8], w[5]) / size3 < 0.42;
  const pinched = !indexFist && (wasPinched ? pinch < T.pinchExit : pinch < T.pinchEnter);
  // cursor anchors, in camera pixels
  const knuckles = mid(im[5], im[9]);
  const pinchPoint = mid(im[4], im[8]);
  const palm = avg(im, [0, 5, 9, 13, 17]);
  return {
    size2, size3, k, fingers, pinch, pinch25, pinch3, pinched,
    indexTip: im[8], knuckles, pinchPoint, palm,
    handedness: hand.handedness, score: hand.score,
  };
}

function mid(a, b) {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}
function avg(pts, idx) {
  let x = 0;
  let y = 0;
  for (const i of idx) {
    x += pts[i][0];
    y += pts[i][1];
  }
  return [x / idx.length, y / idx.length];
}

// Direction of the thumb in the image, in degrees: 0 = up, 90 = sideways, 180 = down.
export function thumbAngleFromUp(hand) {
  const a = hand.image[2];
  const b = hand.image[4];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  return (Math.acos(-dy / Math.max(1e-6, Math.hypot(dx, dy))) * 180) / Math.PI;
}

// Pose name from a measurement. Poses: FIST, POINT, TWO, THREE, FOUR, OPEN, THUMB_UP,
// THUMB_DOWN, THUMB_SIDE, L, HORNS, SHAKA, ILY, OK, PINCH, OTHER.
export function classify(hand, m) {
  const f = m.fingers;
  const ext = (n) => f[n].state === 'ext';
  const fold = (n) => f[n].state === 'fold';
  const four = ['index', 'middle', 'ring', 'pinky'];
  // OK sign: thumb and index tips touch, the index is bent, the three other fingers are straight
  if (m.pinched && f.index.curl > T.okIndexAbove &&
      ['middle', 'ring', 'pinky'].every((n) => f[n].curl < T.okFingersBelow)) {
    return 'OK';
  }
  if (m.pinched) return 'PINCH';
  const pattern = four.map((n) => (ext(n) ? 1 : fold(n) ? 0 : -1)).join('');
  const thumbOut = ext('thumb');
  const thumbIn = !thumbOut; // folded or uncertain
  if (pattern === '0000') {
    if (thumbOut) {
      const a = thumbAngleFromUp(hand);
      if (a < T.thumbVertical) return 'THUMB_UP';
      if (a > 180 - T.thumbVertical) return 'THUMB_DOWN';
      return 'THUMB_SIDE';
    }
    return 'FIST';
  }
  const table = {
    '1000': thumbIn ? 'POINT' : 'L',
    '1100': thumbIn ? 'TWO' : 'THREE',
    '1110': thumbIn ? 'THREE' : 'FOUR',
    '1111': thumbIn ? 'FOUR' : 'OPEN',
    '1001': thumbIn ? 'HORNS' : 'ILY',
    '0001': thumbOut ? 'SHAKA' : 'OTHER',
  };
  return table[pattern] || 'OTHER';
}

// Number of straight fingers of one hand (0..5); the thumb counts only when clearly out.
export function fingerCount(m) {
  let n = 0;
  for (const f of FINGERS) if (m.fingers[f].state === 'ext') n++;
  return n;
}

// Full analysis of one hand: measurement + pose + count.
export function analyze(hand, prev = null) {
  const m = measure(hand, prev);
  m.pose = classify(hand, m);
  m.count = fingerCount(m);
  return m;
}

// Converts MediaPipe results (normalised image points) into camera-pixel hands.
// `rect` is the crop given to the landmarker, in camera pixels: {x, y, w, h}.
export function fromMediaPipe(result, rect) {
  const out = [];
  const lms = result.landmarks || [];
  for (let i = 0; i < lms.length; i++) {
    const image = lms[i].map((p) => [rect.x + p.x * rect.w, rect.y + p.y * rect.h, p.z * rect.w]);
    const ww = result.worldLandmarks && result.worldLandmarks[i];
    const world = ww ? ww.map((p) => [p.x, p.y, p.z]) : image.map((p) => [p[0] / 1000, p[1] / 1000, p[2] / 1000]);
    const hd = (result.handedness && result.handedness[i] && result.handedness[i][0]) ||
      (result.handednesses && result.handednesses[i] && result.handednesses[i][0]) || {};
    out.push({ image, world, handedness: hd.categoryName || hd.displayName || '', score: hd.score ?? 1 });
  }
  return out;
}
