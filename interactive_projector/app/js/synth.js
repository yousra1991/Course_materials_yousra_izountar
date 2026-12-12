// synth.js — synthetic hands for tests and for the demo hand, with no camera.
// A kinematic hand (real bone lengths, finger joints that bend toward the palm, a thumb placed by
// inverse kinematics) is posed, rotated in 3D and projected by a pinhole camera. The output has
// the same form as hands.js expects: image points in camera pixels (x, y, depth z) and world
// points in metres around the hand centre.

const DEG = Math.PI / 180;

// Canonical right-ish hand: x right, y down, z away from the camera; fingers point up (-y);
// the palm faces the camera, so fingers curl toward -z. Lengths in metres.
const MCP = { index: [-0.024, -0.086, 0], middle: [0, -0.090, 0], ring: [0.020, -0.084, 0], pinky: [0.038, -0.073, 0] };
const BONES = {
  index: [0.040, 0.024, 0.020], middle: [0.044, 0.028, 0.022],
  ring: [0.041, 0.027, 0.021], pinky: [0.032, 0.019, 0.018],
};
const SPREAD = { index: -7, middle: 0, ring: 6, pinky: 13 }; // degrees, toward +x
const THUMB_CMC = [-0.022, -0.022, -0.006];
const THUMB_BONES = [0.042, 0.032, 0.028];
const BASE = { index: 5, middle: 9, ring: 13, pinky: 17 };

// Finger flexion (MCP, PIP, DIP) in degrees.
const STRAIGHT = [0, 0, 0];
const FOLDED = [75, 100, 55];
const HALF = [35, 55, 30];

// Pose -> finger flexions and thumb mode.
const POSES = {
  OPEN: { index: STRAIGHT, middle: STRAIGHT, ring: STRAIGHT, pinky: STRAIGHT, thumb: 'out' },
  FIST: { index: FOLDED, middle: FOLDED, ring: FOLDED, pinky: FOLDED, thumb: 'tuck' },
  POINT: { index: STRAIGHT, middle: FOLDED, ring: FOLDED, pinky: FOLDED, thumb: 'tuck' },
  TWO: { index: STRAIGHT, middle: STRAIGHT, ring: FOLDED, pinky: FOLDED, thumb: 'tuckRing' },
  THREE: { index: STRAIGHT, middle: STRAIGHT, ring: STRAIGHT, pinky: FOLDED, thumb: 'tuckPinky' },
  FOUR: { index: STRAIGHT, middle: STRAIGHT, ring: STRAIGHT, pinky: STRAIGHT, thumb: 'palm' },
  L: { index: STRAIGHT, middle: FOLDED, ring: FOLDED, pinky: FOLDED, thumb: 'out' },
  HORNS: { index: STRAIGHT, middle: FOLDED, ring: FOLDED, pinky: STRAIGHT, thumb: 'tuckRing' },
  SHAKA: { index: FOLDED, middle: FOLDED, ring: FOLDED, pinky: STRAIGHT, thumb: 'out' },
  ILY: { index: STRAIGHT, middle: FOLDED, ring: FOLDED, pinky: STRAIGHT, thumb: 'out' },
  THUMB_UP: { index: FOLDED, middle: FOLDED, ring: FOLDED, pinky: FOLDED, thumb: 'out', thumbTo: 0 },
  THUMB_DOWN: { index: FOLDED, middle: FOLDED, ring: FOLDED, pinky: FOLDED, thumb: 'out', thumbTo: 180 },
  OK: { index: [30, 62, 38], middle: STRAIGHT, ring: STRAIGHT, pinky: STRAIGHT, thumb: 'pinch' },
  PINCH: { index: [30, 62, 38], middle: HALF, ring: [45, 70, 40], pinky: [50, 75, 40], thumb: 'pinch' },
  PINCH_OPEN: { index: [22, 40, 22], middle: HALF, ring: [45, 70, 40], pinky: [50, 75, 40], thumb: 'nearPinch' },
};
export const SYNTH_POSES = Object.keys(POSES);

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => mul(a, 1 / (norm(a) || 1));

// Rodrigues rotation of v around unit axis k by angle a (radians).
function rot(v, k, a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return add(add(mul(v, c), mul(cross(k, v), s)), mul(k, dot(k, v) * (1 - c)));
}

function matMul(A, B) {
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) C[i][j] += A[i][k] * B[k][j];
  return C;
}
const apply = (M, v) => [dot(M[0], v), dot(M[1], v), dot(M[2], v)];
function rotation(rollDeg, yawDeg, pitchDeg) {
  const r = rollDeg * DEG;
  const y = yawDeg * DEG;
  const p = pitchDeg * DEG;
  const Rz = [[Math.cos(r), -Math.sin(r), 0], [Math.sin(r), Math.cos(r), 0], [0, 0, 1]];
  const Ry = [[Math.cos(y), 0, Math.sin(y)], [0, 1, 0], [-Math.sin(y), 0, Math.cos(y)]];
  const Rx = [[1, 0, 0], [0, Math.cos(p), -Math.sin(p)], [0, Math.sin(p), Math.cos(p)]];
  return matMul(Rz, matMul(Ry, Rx));
}

// CCD inverse kinematics: moves the chain pts[1..] (pts[0] fixed) so that its end reaches target.
function ccd(pts, target, iterations = 30) {
  for (let it = 0; it < iterations; it++) {
    for (let j = pts.length - 2; j >= 0; j--) {
      const end = pts[pts.length - 1];
      const a = unit(sub(end, pts[j]));
      const b = unit(sub(target, pts[j]));
      const axis = cross(a, b);
      const s = norm(axis);
      if (s < 1e-9) continue;
      const ang = Math.atan2(s, dot(a, b));
      const k = mul(axis, 1 / s);
      for (let i = j + 1; i < pts.length; i++) pts[i] = add(pts[j], rot(sub(pts[i], pts[j]), k, ang));
    }
  }
  return pts;
}

// 21 canonical points (metres) for a pose; `jitter(deg)` adds per-joint variation.
export function canonicalPoints(pose, jitter = () => 0) {
  const spec = POSES[pose];
  if (!spec) throw new Error('unknown pose ' + pose);
  const P = new Array(21);
  P[0] = [0, 0, 0];
  const palmSide = [0, 0, -1];
  for (const f of ['index', 'middle', 'ring', 'pinky']) {
    const m = MCP[f];
    const spread = (SPREAD[f] + jitter(3)) * DEG;
    const d = [Math.sin(spread), -Math.cos(spread), 0];
    const axis = unit(cross(d, palmSide)); // a positive turn around it bends d toward the palm side
    let p = m;
    let acc = 0;
    P[BASE[f]] = m;
    for (let j = 0; j < 3; j++) {
      acc += Math.max(0, spec[f][j] + jitter(6)) * DEG;
      p = add(p, mul(rot(d, axis, acc), BONES[f][j]));
      P[BASE[f] + 1 + j] = p;
    }
  }
  // thumb
  P[1] = THUMB_CMC;
  const out = unit([-0.78 + jitter(0.05 * 57) / 57, -0.55, -0.28]);
  let chain = [P[1]];
  let p = P[1];
  for (let j = 0; j < 3; j++) {
    const bendJ = (j === 0 ? 0 : 8 + jitter(5)) * DEG;
    const dir = rot(out, unit(cross(out, [0, 0, -1])), -bendJ * j);
    p = add(p, mul(dir, THUMB_BONES[j]));
    chain.push(p);
  }
  const towardCamera = (pt, mm) => add(pt, [0, 0, -mm]);
  const targets = {
    tuck: towardCamera(mix(P[10], P[11], 0.4), 0.016),
    tuckRing: towardCamera(mix(P[14], P[15], 0.3), 0.016),
    tuckPinky: towardCamera(mix(P[18], P[19], 0.3), 0.014),
    palm: towardCamera(mix(P[9], P[13], 0.5), 0.012),
    pinch: towardCamera(P[8], 0.004),
    nearPinch: towardCamera(add(P[8], [-0.028, 0.022, 0]), 0.004),
  };
  if (spec.thumb !== 'out') {
    const t = targets[spec.thumb];
    chain = ccd(chain, t);
  }
  for (let j = 0; j < 4; j++) P[1 + j] = chain[j];
  return P;
}

function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

// Gaussian random from a uniform generator.
function gauss(rng) {
  let u = 0;
  let v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Small deterministic random generator (tests must be repeatable).
export function makeRng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

// A synthetic hand.
// opts: roll, yaw, pitch (degrees; yaw 180 shows the back of the hand), center [u, v] in pixels
// (palm centre), distance (metres), focal (pixels), frame [w, h], noise2 (px), noise3 (m),
// mirror (other hand), rng, jitter (degrees of random joint variation).
export function synthHand(pose, opts = {}) {
  const o = {
    roll: 0, yaw: 0, pitch: 0, center: null, distance: 0.6, focal: 900, frame: [1280, 720],
    noise2: 0, noise3: 0, mirror: false, rng: null, jitter: 0, ...opts,
  };
  const rng = o.rng || makeRng(7);
  const jit = (s) => (o.jitter ? gauss(rng) * s * (o.jitter / 5) : 0);
  let P = canonicalPoints(pose, jit);
  if (o.mirror) P = P.map((p) => [-p[0], p[1], p[2]]);
  let R = rotation(o.roll, o.yaw, o.pitch);
  const to = POSES[pose].thumbTo;
  if (to !== undefined) {
    // thumb up / down: after yaw and pitch, roll the hand so that the thumb points to `to`
    // degrees from up in the picture, then add the random roll
    const R0 = rotation(0, o.yaw, o.pitch);
    const t = sub(apply(R0, P[4]), apply(R0, P[2]));
    const now = Math.atan2(t[0], -t[1]) / DEG; // 0 = up, clockwise positive (y down)
    R = rotation(to - now + o.roll, o.yaw, o.pitch);
  }
  const palmC = mix(mix(P[0], P[9], 0.5), mix(P[5], P[17], 0.5), 0.5);
  const world = P.map((p) => apply(R, sub(p, palmC)));
  const [W, H] = o.frame;
  const c = o.center || [W / 2, H / 2];
  const Z0 = o.distance;
  const X0 = ((c[0] - W / 2) * Z0) / o.focal;
  const Y0 = ((c[1] - H / 2) * Z0) / o.focal;
  const zw = world[0][2];
  const image = world.map((p) => {
    const Z = Z0 + p[2];
    return [W / 2 + (o.focal * (X0 + p[0])) / Z, H / 2 + (o.focal * (Y0 + p[1])) / Z, ((p[2] - zw) * o.focal) / Z0];
  });
  const n2 = o.noise2;
  const n3 = o.noise3;
  return {
    image: image.map((p) => (n2 ? [p[0] + gauss(rng) * n2, p[1] + gauss(rng) * n2, p[2] + gauss(rng) * n2] : p)),
    world: world.map((p) => (n3 ? [p[0] + gauss(rng) * n3, p[1] + gauss(rng) * n3, p[2] + gauss(rng) * n3] : p)),
    handedness: o.mirror ? 'Left' : 'Right',
    score: 0.95,
  };
}

// Pixel size (wrist -> middle knuckle) of a synthetic hand at a distance.
export function synthSizePx(distance = 0.6, focal = 900) {
  return (0.09 * focal) / distance;
}

// Distance that gives a wanted pixel size.
export function distanceForSize(sizePx, focal = 900) {
  return (0.09 * focal) / sizePx;
}
