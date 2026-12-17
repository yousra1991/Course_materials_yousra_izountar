// filters.js — cursor smoothing. One-Euro filter (Casiez et al., CHI 2012): strong smoothing
// when the hand is slow (no jitter), little smoothing when it is fast (no lag).

function alpha(cutoff, dt) {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
}

export class OneEuro {
  constructor({ minCutoff = 1.0, beta = 0.007, dCutoff = 1.0 } = {}) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.reset();
  }

  reset(value = null, t = null) {
    this.x = value;
    this.dx = 0;
    this.t = t;
  }

  // t in milliseconds. scale >= 1 means the input is that many times noisier than the tuning
  // (a hand that looks bigger): the speed term is divided by it and the base cut-off by its
  // square root, so the filter is calmer (and a little slower). scale 1 is the plain filter.
  filter(value, t, scale = 1) {
    if (this.x === null || this.t === null) {
      this.x = value;
      this.dx = 0;
      this.t = t;
      return value;
    }
    const dt = Math.max(1e-3, (t - this.t) / 1000);
    this.t = t;
    const dRaw = (value - this.x) / dt;
    this.dx += alpha(this.dCutoff, dt) * (dRaw - this.dx);
    const cutoff = this.minCutoff / Math.sqrt(scale) + (this.beta * Math.abs(this.dx)) / scale;
    this.x += alpha(cutoff, dt) * (value - this.x);
    return this.x;
  }
}

// Two One-Euro filters for a point, plus a small dead zone that holds the output still while
// the filtered point stays within `deadZone` pixels.
export class PointFilter {
  constructor({ minCutoff = 1.0, beta = 0.007, dCutoff = 1.0, deadZone = 0 } = {}) {
    this.fx = new OneEuro({ minCutoff, beta, dCutoff });
    this.fy = new OneEuro({ minCutoff, beta, dCutoff });
    this.deadZone = deadZone;
    this.scale = 1; // see OneEuro.filter; the dead zone grows with it too (x1 at 1, x5.5 at 4)
    this.out = null;
  }

  setScale(k) {
    this.scale = Math.max(1, k || 1);
  }

  reset(p = null, t = null) {
    this.fx.reset(p ? p[0] : null, t);
    this.fy.reset(p ? p[1] : null, t);
    this.out = p ? [p[0], p[1]] : null;
  }

  filter(p, t) {
    const q = [this.fx.filter(p[0], t, this.scale), this.fy.filter(p[1], t, this.scale)];
    if (this.out && this.deadZone > 0 && Math.hypot(q[0] - this.out[0], q[1] - this.out[1]) < this.deadZone * (1.5 * this.scale - 0.5)) {
      return this.out;
    }
    this.out = q;
    return q;
  }
}

// Time-stamped history of points: gives the position some milliseconds ago (click freeze).
export class History {
  constructor(maxMs = 1000) {
    this.maxMs = maxMs;
    this.items = [];
  }

  clear() {
    this.items = [];
  }

  push(t, p) {
    this.items.push({ t, p: [p[0], p[1]] });
    while (this.items.length > 2 && t - this.items[0].t > this.maxMs) this.items.shift();
  }

  // Position at time t (the newest item not after t; the oldest one if t is older).
  at(t) {
    if (!this.items.length) return null;
    for (let i = this.items.length - 1; i >= 0; i--) if (this.items[i].t <= t) return this.items[i].p;
    return this.items[0].p;
  }

  // Speed (px/s) over the last `ms` milliseconds.
  speed(ms = 150) {
    const n = this.items.length;
    if (n < 2) return 0;
    const last = this.items[n - 1];
    let first = last;
    for (let i = n - 2; i >= 0; i--) {
      first = this.items[i];
      if (last.t - first.t >= ms) break;
    }
    const dt = (last.t - first.t) / 1000;
    if (dt <= 0) return 0;
    return Math.hypot(last.p[0] - first.p[0], last.p[1] - first.p[1]) / dt;
  }

  // Displacement [dx, dy] and duration (ms) over the last `ms` milliseconds.
  motion(ms) {
    const n = this.items.length;
    if (n < 2) return { dx: 0, dy: 0, dt: 0 };
    const last = this.items[n - 1];
    let first = last;
    for (let i = n - 2; i >= 0; i--) {
      if (last.t - this.items[i].t > ms) break;
      first = this.items[i];
    }
    return { dx: last.p[0] - first.p[0], dy: last.p[1] - first.p[1], dt: last.t - first.t };
  }
}
