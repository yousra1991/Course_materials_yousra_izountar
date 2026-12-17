// engine.js — turns hands into board actions. Pure logic (no DOM): the app gives it the hands
// of each camera frame, a camera->screen mapper and a hit test for its buttons, and gets back
// the cursor and a list of events. The same code runs in the Node tests with synthetic hands.
//
// Board mode
//   any hand pose ............ moves the cursor (hover)
//   pinch (thumb + index) .... writes with the current tool; a short pinch on a button clicks it
//   fist ..................... pause: the cursor stops
//   index alone (pointWrites) . Mode Mur option: writes like a pinch, the open hand lifts the pen;
//                               on a button it clicks at once, like a finger on a touch screen
//   ✌️ fast sideways ......... next / previous page (like a two-finger swipe on a touchpad)
//   held poses (ring fills) .. 👎 undo, 👍 redo, ✌️ eraser <-> pen, 3 fingers colours, 🤙 calculator
//   both hands pinching ....... zoom and move the page (twoHandZoom): spread the hands to zoom in;
//                               a stroke the first hand had begun is cancelled (strokeCancel)
// Calculator mode
//   fingers 0-9 (one or two hands, held) type a digit; 👍 + 👎 − 🤘 × 🤙 ÷ 👌 =; both hands open C
// Zone mode (Mode Air setup)
//   each pinch reports the hand position in the camera picture (event zonePinch)

import { analyze, d2 } from './hands.js';
import { PointFilter, History } from './filters.js';

export const DEFAULTS = {
  stableFrames: 3, // a pose counts after this many identical frames
  pinchOnFrames: 2, // pinch closes after 2 pinched frames
  pinchOffFrames: 2, // and opens after 2 open frames
  pointOnFrames: 3, // Mode Mur "index tendu": the pen goes down after 3 POINT frames
  pointOffFrames: 3, // and up after 3 frames of another pose (a blurred frame does not lift it)
  lostGraceMs: 350, // a hand missing for less than this keeps its state (no broken strokes)
  freezeMs: 90, // pinch start uses the cursor of 90 ms earlier (the pinch itself moves the finger)
  clickMaxMs: 900,
  clickMaxMove: 50, // px on screen
  holdShowMs: 180, // the progress ring appears after this
  holdMaxSpeed: 1.6, // hand sizes per second: above this a held pose does not count
  holds: {
    THUMB_DOWN: { ms: 800, action: 'undo', repeatMs: 650 },
    THUMB_UP: { ms: 800, action: 'redo', repeatMs: 650 },
    TWO: { ms: 900, action: 'toggleEraser' },
    THREE: { ms: 800, action: 'colorWheel' },
    SHAKA: { ms: 1000, action: 'calculator' },
  },
  swipe: { pose: 'TWO', minDist: 0.22, windowMs: 380, ratio: 1.8, cooldownMs: 900 },
  calcHoldMs: 750,
  hover: { minCutoff: 1.1, beta: 0.008, deadZone: 1.2 },
  stroke: { minCutoff: 2.2, beta: 0.02, deadZone: 0 },
  strokeEndMs: 110, // the stroke ends where the hand was just before the fingers opened
  offsetFadeMs: 120, // Mode Air: the start offset of a stroke fades with this time constant
  // Stroke-tip prediction: the camera, the processing and the projector are ~100-200 ms behind the
  // finger. While writing, the end of the line is drawn ahead along the hand's motion (display
  // only, never saved). Less on turns, none when the hand stops; at most predictMaxPx.
  predictMs: 0,
  predictMaxPx: 70,
  // Size-aware smoothing (Mode Mur). The landmark noise grows with the size of the hand in the
  // picture, so a hand close to the camera makes a shaky cursor. When the hand looks bigger on the
  // screen than smoothRefPx, the filters get stronger in proportion (up to smoothMaxScale).
  // null = off (Mode Air keeps the tuned behaviour).
  smoothRefPx: null,
  smoothMaxScale: 6,
};

// One-hand symbols of the calculator.
export const CALC_POSE_KEYS = { THUMB_UP: '+', THUMB_DOWN: '−', HORNS: '×', SHAKA: '÷', OK: '=' };
const COUNT_POSES = new Set(['FIST', 'POINT', 'TWO', 'THREE', 'FOUR', 'OPEN', 'L', 'ILY']);

function merge(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b || {})) {
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' ? merge(a[k], v) : v;
  }
  return out;
}

// Calculator symbol shown by the visible hands (null when none or ambiguous).
export function calcSymbol(ms) {
  if (!ms.length) return null;
  if (ms.length === 1) {
    const m = ms[0];
    if (m.pose in CALC_POSE_KEYS) return CALC_POSE_KEYS[m.pose];
    if (COUNT_POSES.has(m.pose)) return String(m.pose === 'FIST' ? 0 : m.count);
    return null;
  }
  const [a, b] = ms;
  if (a.pose === 'OPEN' && b.pose === 'OPEN') return 'C';
  if (!COUNT_POSES.has(a.pose) || !COUNT_POSES.has(b.pose)) return null;
  const n = (a.pose === 'FIST' ? 0 : a.count) + (b.pose === 'FIST' ? 0 : b.count);
  return n <= 9 ? String(n) : null;
}

export class Engine {
  constructor(options = {}) {
    this.o = merge(DEFAULTS, options);
    this.mode = 'board';
    this.anchor = 'knuckles'; // 'knuckles' (Mode Air) or 'indexTip' (Mode Mur)
    this.pointWrites = false; // Mode Mur option: the index alone writes (see DEFAULTS.pointOnFrames)
    this.twoHandZoom = false; // both hands pinching zoom the page (events 'zoom' start / move / end)
    this.map = (p) => p; // camera px -> screen px
    this.hitTest = () => null; // screen px -> button target (null = board)
    this.screen = { w: 1920, h: 1080 };
    this.enabled = true;
    this.reset();
  }

  reset() {
    this.tracked = []; // [{m, hand, seen}]
    this.activeId = null;
    this.nextId = 1;
    this.state = 'none';
    this.lastSeen = -1e9;
    this.rawPose = null;
    this.rawPoseFrames = 0;
    this.pose = null;
    this.pinchFrames = 0;
    this.openFrames = 0;
    this.pinch = false;
    this.pointDown = false; // pen down by the index alone (pointWrites)
    this.pointFrames = 0;
    this.notPointFrames = 0;
    this.pointSince = null; // time of the first frame of the current POINT run
    this.penHeld = false; // pen kept up until the hand opens (see holdPenUntilOpen)
    this.penBy = null; // 'pinch' | 'point' for the current stroke or press
    this.cursor = null;
    this.hover = new PointFilter(this.o.hover);
    this.strokeF = new PointFilter(this.o.stroke);
    this.handScreen = 0; // size of the hand (wrist to middle knuckle) on the screen, px, smoothed
    this.strokeRaw = new History(1200); // unfiltered stroke points (end of stroke)
    this.screenHist = new History(1200); // filtered cursor (freeze)
    this.rawHist = new History(1200); // unfiltered mapped point (swipes)
    this.camHist = new History(1200); // camera anchor (stillness)
    this.press = null; // {target, t0, p0}
    this.stroke = null; // {p0, a0}
    this.hold = null; // {pose, t0, fired, lastFire}
    this.swipeUntil = 0;
    this.calc = { symbol: null, since: 0, locked: null, progress: 0 };
    this.zoomFrames = 0;
    this.zooming = null; // {ids, off}
    this.events = [];
  }

  setMode(mode) {
    if (mode === this.mode) return;
    this.endInteractions(performanceNow());
    if (this.zooming) this.events.push({ type: 'zoom', phase: 'end', t: performanceNow() });
    this.zooming = null;
    this.mode = mode;
    this.hold = null;
    this.calc = { symbol: null, since: 0, locked: null, progress: 0 };
  }

  endInteractions(t) {
    if (this.stroke) this.events.push({ type: 'strokeEnd', t });
    if (this.press) this.events.push({ type: 'uiCancel', target: this.press.target });
    this.stroke = null;
    this.press = null;
  }

  // Matches the new hands to the hands of the previous frame (nearest wrist) and analyses them.
  track(hands, t) {
    const prev = this.tracked;
    const used = new Set();
    const out = [];
    for (const hand of hands) {
      let best = null;
      let bestD = Infinity;
      for (const p of prev) {
        if (used.has(p.id)) continue;
        const dd = d2(p.hand.image[0], hand.image[0]);
        if (dd < bestD && dd < 2.5 * (p.m.size2 || 100)) {
          best = p;
          bestD = dd;
        }
      }
      if (best) used.add(best.id);
      const m = analyze(hand, best ? best.m : null);
      out.push({ id: best ? best.id : this.nextId++, m, hand, seen: t });
    }
    // keep recently lost hands for the grace period (their state survives a short dropout)
    for (const p of prev) if (!used.has(p.id) && t - p.seen < this.o.lostGraceMs) out.push({ ...p, lost: true });
    this.tracked = out;
    return out.filter((h) => !h.lost);
  }

  pickActive(visible) {
    if (!visible.length) return null;
    const cur = visible.find((h) => h.id === this.activeId);
    if (cur && (this.stroke || this.press || this.mode === 'board')) return cur;
    // calculator: the pinching hand drives the cursor, else the biggest (nearest) hand
    const pinching = visible.find((h) => h.m.pinched);
    if (pinching) return pinching;
    if (cur) return cur;
    return visible.reduce((a, b) => (b.m.size2 > a.m.size2 ? b : a));
  }

  // Keeps the pen up until the hand shows another pose than POINT or PINCH (or leaves).
  holdPenUntilOpen() {
    this.penHeld = true;
  }

  // Size of the hand on the screen through the current mapping (both axes), smoothed over a few
  // frames; sets the smoothing scale of the cursor filters.
  measureHandOnScreen(a, raw, size2) {
    const s = Math.max(1, size2 || 0);
    const px = this.map([a[0] + s, a[1]]);
    const py = this.map([a[0], a[1] + s]);
    const hs = (Math.hypot(px[0] - raw[0], px[1] - raw[1]) + Math.hypot(py[0] - raw[0], py[1] - raw[1])) / 2;
    if (Number.isFinite(hs)) this.handScreen = this.handScreen ? 0.8 * this.handScreen + 0.2 * hs : hs;
    const ref = this.o.smoothRefPx;
    const k = ref ? Math.min(this.o.smoothMaxScale, Math.max(1, this.handScreen / ref)) : 1;
    this.hover.setScale(k);
    this.strokeF.setScale(k);
  }

  anchorPoint(m) {
    if (this.anchor === 'indexTip') return this.stroke && this.penBy === 'pinch' ? m.pinchPoint : m.indexTip;
    return m.knuckles;
  }

  // hands: list of {image, world, handedness, score}; t in ms. Returns the frame output.
  update(t, hands) {
    this.events = [];
    const visible = this.enabled ? this.track(hands, t) : [];
    if (this.mode === 'board' && (this.twoHandZoom || this.zooming)) {
      const z = this.zoomStep(t, visible);
      if (z) return z;
    }
    const active = this.pickActive(visible);
    if (!active) return this.noHand(t, visible);
    this.lastSeen = t;
    this.activeId = active.id;
    const m = active.m;

    // stable pose
    if (m.pose === this.rawPose) this.rawPoseFrames++;
    else {
      this.rawPose = m.pose;
      this.rawPoseFrames = 1;
    }
    if (this.rawPoseFrames >= this.o.stableFrames || this.pose === null) this.pose = this.rawPose;

    // debounced pinch (the OK sign is a calculator symbol, not a click, in calculator mode)
    const pinchNow = m.pinched && !(this.mode === 'calc' && m.pose === 'OK');
    if (pinchNow) {
      this.pinchFrames++;
      this.openFrames = 0;
    } else {
      this.openFrames++;
      this.pinchFrames = 0;
    }
    const wasPen = this.pinch || this.pointDown;
    if (!this.pinch && this.pinchFrames >= this.o.pinchOnFrames) this.pinch = true;
    if (this.pinch && this.openFrames >= this.o.pinchOffFrames) this.pinch = false;
    // Mode Mur option: the index alone is the pen (seen from behind, a pinch is hard to see)
    if (this.pointWrites && this.mode === 'board' && m.pose === 'POINT') {
      if (this.pointFrames === 0) this.pointSince = t;
      this.pointFrames++;
      this.notPointFrames = 0;
    } else {
      this.notPointFrames++;
      this.pointFrames = 0;
    }
    if (!this.pointDown && this.pointFrames >= this.o.pointOnFrames) this.pointDown = true;
    if (this.pointDown && (this.notPointFrames >= this.o.pointOffFrames || !this.pointWrites || this.mode !== 'board')) this.pointDown = false;
    // after a fine-tuning or a dialog, the finger may still be on the wall: no line until it opens
    if (this.penHeld && m.pose !== 'POINT' && !m.pinched) this.penHeld = false;
    if (this.penHeld) {
      this.pinch = false;
      this.pointDown = false;
    }
    const pen = this.pinch || this.pointDown;
    const penBy = this.pinch ? 'pinch' : 'point';

    // cursor
    const a = this.anchorPoint(m);
    this.lastCam = a;
    const raw = this.map(a);
    this.measureHandOnScreen(a, raw, m.size2);
    this.rawHist.push(t, raw);
    this.camHist.push(t, m.palm);
    const camSpeed = this.camHist.speed(200) / Math.max(1, m.size2); // hand sizes per second
    const paused = this.mode !== 'calc' && this.pose === 'FIST' && !this.stroke && !this.press;

    if (!paused) {
      if (this.stroke) {
        // stroke point = hand point + offset. The offset makes the line start where the cursor
        // was before the pinch. Mode Mur keeps it (the pen is the pinch point, aimed with the
        // index tip); Mode Air lets it fade, as the knuckles do not move when pinching.
        const st = this.stroke;
        if (this.anchor === 'knuckles') {
          const k = Math.exp(-(t - st.tLast) / this.o.offsetFadeMs);
          st.off = [st.off[0] * k, st.off[1] * k];
        }
        st.tLast = t;
        const p = [raw[0] + st.off[0], raw[1] + st.off[1]];
        this.cursor = this.strokeF.filter(p, t);
        this.strokeRaw.push(t, p);
      } else {
        this.cursor = this.hover.filter(raw, t);
      }
    } else if (!this.cursor) {
      this.cursor = this.hover.filter(raw, t);
    }
    this.screenHist.push(t, this.cursor);

    // pen (pinch or index) down / up
    if (pen && !wasPen) this.pinchStart(t, raw, penBy);
    else if (!pen && wasPen) this.pinchEnd(t);
    else if (this.stroke) this.events.push({ type: 'strokeMove', x: this.cursor[0], y: this.cursor[1], t });

    let progress = null;
    let holdAction = null;
    if (this.mode === 'board') {
      ({ progress, holdAction } = this.boardHolds(t, camSpeed));
      this.swipes(t);
    } else if (this.mode === 'calc') {
      ({ progress, holdAction } = this.calcSymbols(t, visible.filter((h) => !h.lost).map((h) => h.m)));
    }

    const state = this.stroke ? 'draw' : this.press ? 'press' : paused ? 'pause' : progress !== null ? 'hold' : 'hover';
    this.state = state;
    const tip = this.stroke ? this.predictTip() : null;
    return {
      cursor: { x: this.cursor[0], y: this.cursor[1], visible: true, state, progress, holdAction, pose: this.pose, count: m.count, tip },
      events: this.events,
      hands: visible,
      active,
      calc: this.mode === 'calc' ? { symbol: this.calc.symbol, progress: this.calc.progress, locked: this.calc.locked } : null,
    };
  }

  // Two hands pinching: zoom. Returns the frame output while zooming, else null.
  zoomStep(t, visible) {
    const pinched = visible.filter((h) => h.m.pinched);
    this.zoomFrames = pinched.length >= 2 ? this.zoomFrames + 1 : 0;
    const pt = (h) => this.map(h.m.pinchPoint);
    let pair;
    if (!this.zooming) {
      if (this.zoomFrames < this.o.pinchOnFrames || !this.twoHandZoom) return null;
      if (this.stroke) this.events.push({ type: 'strokeCancel', t });
      if (this.press) this.events.push({ type: 'uiCancel', target: this.press.target });
      this.stroke = null;
      this.press = null;
      this.hold = null;
      pair = pinched.slice(0, 2);
      this.zooming = { ids: pair.map((h) => h.id), off: 0 };
      const [a, b] = pair.map(pt);
      this.events.push({ type: 'zoom', phase: 'start', a, b, t });
    } else {
      pair = this.zooming.ids.map((id) => visible.find((h) => h.id === id));
      if (pair.every((h) => h && h.m.pinched)) {
        this.zooming.off = 0;
        const [a, b] = pair.map(pt);
        this.events.push({ type: 'zoom', phase: 'move', a, b, t });
      } else if (++this.zooming.off >= this.o.pinchOffFrames) {
        // a hand opened: the zoom ends; no line until the other hand opens too
        this.events.push({ type: 'zoom', phase: 'end', t });
        this.zooming = null;
        this.zoomFrames = 0;
        this.pinch = false;
        this.pinchFrames = 0;
        this.pointDown = false;
        this.holdPenUntilOpen();
        this.hover.reset();
        return null;
      }
    }
    const ps = pair.filter(Boolean).map(pt);
    const mid = ps.length ? [ps.reduce((a, p) => a + p[0], 0) / ps.length, ps.reduce((a, p) => a + p[1], 0) / ps.length] : this.cursor || [0, 0];
    this.cursor = mid;
    this.lastSeen = t;
    this.state = 'zoom';
    return {
      cursor: { x: mid[0], y: mid[1], visible: true, state: 'zoom', progress: null, pose: 'PINCH' },
      events: this.events,
      hands: visible,
      active: null,
      calc: null,
    };
  }

  noHand(t, visible) {
    // short dropout: keep everything as it is
    if (t - this.lastSeen < this.o.lostGraceMs && this.cursor) {
      return {
        cursor: { x: this.cursor[0], y: this.cursor[1], visible: true, state: this.state, progress: null, pose: this.pose },
        events: this.events,
        hands: visible,
        active: null,
        calc: this.mode === 'calc' ? { symbol: this.calc.symbol, progress: 0, locked: this.calc.locked } : null,
      };
    }
    if (this.stroke || this.press) this.endInteractions(t);
    this.pinch = false;
    this.pinchFrames = 0;
    this.pointDown = false;
    this.pointFrames = 0;
    this.penHeld = false; // the hand left
    this.hold = null;
    this.pose = null;
    this.rawPose = null;
    this.state = 'none';
    this.hover.reset();
    this.calc.symbol = null;
    this.calc.locked = null; // taking the hands away releases the last symbol
    this.calc.progress = 0;
    return {
      cursor: this.cursor ? { x: this.cursor[0], y: this.cursor[1], visible: false, state: 'none', progress: null } : null,
      events: this.events,
      hands: visible,
      active: null,
      calc: this.mode === 'calc' ? { symbol: null, progress: 0, locked: null } : null,
    };
  }

  pinchStart(t, raw, by = 'pinch') {
    this.penBy = by;
    // zone mode (Mode Air setup): a pinch only reports where the hand is in the camera picture
    if (this.mode === 'zone') {
      this.events.push({ type: 'zonePinch', cam: this.lastCam, t });
      return;
    }
    // index pen (Mode Mur): the writing began with the first POINT frame, a few frames ago.
    // Start there and replay the path since, so the line is neither late nor shifted.
    if (by === 'point') return this.pointStart(t, raw);
    // the cursor from just before the pinch (the pinch pulls the finger tip)
    const p0 = this.screenHist.at(t - this.o.freezeMs) || this.cursor;
    const target = this.hitTest(p0[0], p0[1]);
    this.hold = null;
    if (target) {
      this.events.push({ type: 'uiDown', target, x: p0[0], y: p0[1] });
      this.press = { target, t0: t, p0 };
      return;
    }
    if (this.mode !== 'board') return;
    this.stroke = { p0, off: [p0[0] - raw[0], p0[1] - raw[1]], tLast: t };
    this.strokeF.reset(p0, t);
    this.strokeRaw.clear();
    this.cursor = p0;
    this.events.push({ type: 'strokeStart', x: p0[0], y: p0[1], t });
  }

  pointStart(t, raw) {
    const its = this.rawHist.items.filter((it) => it.t >= (this.pointSince ?? t));
    const first = its.length ? its[0] : { t, p: raw };
    const p0 = first.p;
    const target = this.hitTest(p0[0], p0[1]);
    this.hold = null;
    if (target) {
      // a finger on a projected button: click at once (the camera cannot see it leave the wall)
      this.events.push({ type: 'uiDown', target, x: p0[0], y: p0[1] });
      this.events.push({ type: 'uiClick', target, x: p0[0], y: p0[1] });
      this.press = { target, t0: t, p0, done: true };
      return;
    }
    if (this.mode !== 'board') return;
    this.stroke = { p0, off: [0, 0], tLast: t };
    this.strokeF.reset(p0, first.t);
    this.strokeRaw.clear();
    this.strokeRaw.push(first.t, p0);
    this.events.push({ type: 'strokeStart', x: p0[0], y: p0[1], t: first.t });
    let q = p0;
    for (const it of its.slice(1)) {
      q = this.strokeF.filter(it.p, it.t);
      this.strokeRaw.push(it.t, it.p);
      this.events.push({ type: 'strokeMove', x: q[0], y: q[1], t: it.t });
    }
    this.cursor = q;
  }

  pinchEnd(t) {
    if (this.stroke) {
      // the filter lags a little behind a hand that stops: end the line where the hand was
      // just before the fingers opened (mean of the raw points of that short moment)
      const tEnd = t - this.o.strokeEndMs;
      const its = this.strokeRaw.items.filter((it) => it.t <= tEnd && it.t > tEnd - 100);
      if (its.length) {
        const q = its.reduce((a, it) => [a[0] + it.p[0] / its.length, a[1] + it.p[1] / its.length], [0, 0]);
        this.events.push({ type: 'strokeMove', x: q[0], y: q[1], t: tEnd, end: true });
        this.cursor = q;
      }
      this.events.push({ type: 'strokeEnd', t });
      this.stroke = null;
      this.hover.reset(this.cursor, t);
    }
    if (this.press && this.press.done) this.press = null;
    if (this.press) {
      const { target, t0, p0 } = this.press;
      const moved = Math.hypot(this.cursor[0] - p0[0], this.cursor[1] - p0[1]);
      const ok = t - t0 <= this.o.clickMaxMs && moved <= this.o.clickMaxMove;
      this.events.push({ type: ok ? 'uiClick' : 'uiCancel', target, x: p0[0], y: p0[1] });
      this.press = null;
    }
  }

  // Where the stroke will be in predictMs: the filtered cursor moved on by its recent velocity.
  // The velocity is cut down when the hand turns (the two last 60 ms steps point different ways)
  // or slows down, so a corner or a stop does not throw the line past the finger.
  predictTip() {
    const P = this.o.predictMs;
    const it = this.screenHist.items;
    if (!P || it.length < 3) return null;
    const c = it[it.length - 1];
    const back = (ms) => {
      for (let i = it.length - 2; i >= 0; i--) if (c.t - it[i].t >= ms) return it[i];
      return null;
    };
    const a = back(55);
    const b = a && back(110 + (c.t - a.t - 55));
    if (!a || !b || a.t <= b.t) return null;
    const v1 = [(c.p[0] - a.p[0]) / (c.t - a.t), (c.p[1] - a.p[1]) / (c.t - a.t)];
    const v0 = [(a.p[0] - b.p[0]) / (a.t - b.t), (a.p[1] - b.p[1]) / (a.t - b.t)];
    const n1 = Math.hypot(v1[0], v1[1]);
    const n0 = Math.hypot(v0[0], v0[1]);
    if (n1 < 0.05) return [c.p[0], c.p[1]]; // < 50 px/s: still
    const cos = n0 > 1e-6 ? (v1[0] * v0[0] + v1[1] * v0[1]) / (n1 * n0) : 1;
    const turn = Math.min(1, Math.max(0, (cos - 0.2) / 0.7));
    const slow = n0 > n1 ? n1 / n0 : 1;
    let d = [v1[0] * P * turn * slow, v1[1] * P * turn * slow];
    const len = Math.hypot(d[0], d[1]);
    if (len > this.o.predictMaxPx) d = [(d[0] * this.o.predictMaxPx) / len, (d[1] * this.o.predictMaxPx) / len];
    return [c.p[0] + d[0], c.p[1] + d[1]];
  }

  boardHolds(t, camSpeed) {
    const spec = this.o.holds[this.pose];
    const pen = this.pinch || this.pointDown;
    if (!spec || this.stroke || this.press || pen || camSpeed > this.o.holdMaxSpeed) {
      if (!spec || this.stroke || this.press || pen) this.hold = null;
      else if (this.hold && !this.hold.fired) this.hold.t0 = t; // moving: start again
      return { progress: null, holdAction: null };
    }
    if (!this.hold || this.hold.pose !== this.pose) this.hold = { pose: this.pose, t0: t, fired: false, lastFire: 0 };
    const el = t - this.hold.t0;
    if (!this.hold.fired) {
      if (el >= spec.ms) {
        this.hold.fired = true;
        this.hold.lastFire = t;
        this.events.push({ type: 'action', name: spec.action });
        return { progress: 1, holdAction: spec.action };
      }
      if (el < this.o.holdShowMs) return { progress: null, holdAction: null };
      return { progress: (el - this.o.holdShowMs) / (spec.ms - this.o.holdShowMs), holdAction: spec.action };
    }
    if (spec.repeatMs && t - this.hold.lastFire >= spec.repeatMs) {
      this.hold.lastFire = t;
      this.events.push({ type: 'action', name: spec.action, repeat: true });
    }
    return { progress: spec.repeatMs ? 1 : null, holdAction: spec.repeatMs ? spec.action : null };
  }

  swipes(t) {
    const s = this.o.swipe;
    if (this.pose === s.pose) this.swipePoseT = t;
    if (this.stroke || this.press || t < this.swipeUntil) return;
    // the pose is often blurred during a fast move: it must have been seen just before
    if (!(t - (this.swipePoseT ?? -1e9) < 200 && (this.rawPose === s.pose || this.pose === s.pose))) return;
    const { dx, dy, dt } = this.rawHist.motion(s.windowMs);
    if (dt <= 0) return;
    if (Math.abs(dx) >= s.minDist * this.screen.w && Math.abs(dx) >= s.ratio * Math.abs(dy)) {
      this.events.push({ type: 'action', name: dx < 0 ? 'nextPage' : 'prevPage' });
      this.swipeUntil = t + s.cooldownMs;
      this.hold = null;
    }
  }

  calcSymbols(t, ms) {
    const usable = ms.filter((m) => !(m.pinched && m.pose !== 'OK'));
    const sym = usable.length === ms.length ? calcSymbol(usable) : null;
    const c = this.calc;
    if (sym !== c.symbol) {
      c.symbol = sym;
      c.since = t;
      if (c.locked !== null && sym !== c.locked) c.locked = null; // the shown symbol changed: released
    }
    c.progress = 0;
    if (sym === null || sym === c.locked || this.press) return { progress: null, holdAction: null };
    const el = t - c.since;
    if (el >= this.o.calcHoldMs) {
      this.events.push({ type: 'calc', key: sym });
      c.locked = sym;
      c.progress = 1;
      return { progress: 1, holdAction: 'calc:' + sym };
    }
    c.progress = el / this.o.calcHoldMs;
    return { progress: c.progress, holdAction: 'calc:' + sym };
  }
}

function performanceNow() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}
