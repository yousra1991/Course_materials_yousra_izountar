// In-page gesture driver for the end-to-end tests: synthetic hands (app/js/synth.js) are placed
// so that the cursor lands on given screen points, then fed to the app through window.handboard.
// steps: [{pose, at | from + to, ms, pose2, at2 | from2 + to2}] — `at`/`from`/`to` are [x, y] screen px
// or a CSS selector; the second hand (pose2) is 520 px left of the first unless at2 / from2 + to2 place it.
export async function drive(steps) {
  const hb = window.handboard;
  const { synthHand, distanceForSize } = await import('/js/synth.js');
  const D = distanceForSize(90);
  let t = hb._t || 1000;
  const zone = hb.app.zone;
  const W = innerWidth;
  const H = innerHeight;
  const mirror = hb.settings.mirror;
  // Mode Air: a mirrored zone, the knuckles are the cursor. Mode Mur (tests calibrate with a
  // homography that scales the camera picture to the screen): the index tip is the cursor.
  const wall = hb.settings.mode === 'wall';
  const camFor = ([sx, sy]) => (wall
    ? [(sx / W) * hb.app.fw, (sy / H) * hb.app.fh]
    : [zone.x + (mirror ? 1 - sx / W : sx / W) * zone.w, zone.y + (sy / H) * zone.h]);
  const handAt = (pose, sxy, opts = {}) => {
    const target = camFor(sxy);
    let c = target.slice();
    for (let i = 0; i < 3; i++) {
      const h = synthHand(pose, { center: c, distance: D, ...opts });
      const k = wall ? h.image[8] : [(h.image[5][0] + h.image[9][0]) / 2, (h.image[5][1] + h.image[9][1]) / 2];
      c = [c[0] + target[0] - k[0], c[1] + target[1] - k[1]];
    }
    return synthHand(pose, { center: c, distance: D, ...opts });
  };
  const where = (at) => {
    if (typeof at !== 'string') return at;
    const r = document.querySelector(at).getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  };
  let snap = null;
  for (const s of steps) {
    const n = Math.max(1, Math.round(s.ms / 33));
    const a = where(s.at || s.from);
    const b = where(s.to || s.at || s.from);
    for (let i = 0; i < n; i++) {
      const f = n > 1 ? i / (n - 1) : 1;
      const p = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
      const hands = [];
      if (s.pose) hands.push(handAt(s.pose, p));
      if (s.pose2) {
        // the second hand: 520 px left of the first, or its own place (at2, or from2 -> to2)
        const a2 = s.at2 || s.from2;
        const b2 = s.to2 || a2;
        const p2 = a2 ? [a2[0] + (b2[0] - a2[0]) * f, a2[1] + (b2[1] - a2[1]) * f] : [p[0] - 520, p[1]];
        hands.push(handAt(s.pose2, p2, { mirror: true }));
      }
      snap = hb.feed(t, hands);
      t += 33;
    }
  }
  hb._t = t;
  return snap || hb.snapshot();
}
