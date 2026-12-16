// diag.js — diagnostic report: numbers only (never a camera picture). The app feeds it each
// camera frame; "Fichier → Rapport de diagnostic" writes a text file the teacher can send, so the
// gestures, the calibration and the speed can be tuned for her room. Pure (no DOM).

const median = (a) => {
  if (!a.length) return null;
  const s = a.slice().sort((x, y) => x - y);
  return s[s.length >> 1];
};
const quantile = (a, q) => {
  if (!a.length) return null;
  const s = a.slice().sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};
const push = (arr, v, max = 3000) => {
  arr.push(v);
  if (arr.length > max) arr.shift();
};
const r1 = (v) => (v === null || v === undefined || Number.isNaN(v) ? '—' : String(Math.round(v * 10) / 10));
const r0 = (v) => (v === null || v === undefined || Number.isNaN(v) ? '—' : String(Math.round(v)));

export class Diag {
  constructor() {
    this.reset();
  }

  reset() {
    this.t0 = null;
    this.tLast = null;
    this.frames = 0;
    this.withHand = 0;
    this.sizes = []; // hand size in camera px
    this.ms = []; // detection time per frame
    this.camFps = [];
    this.delays = [];
    this.poses = {};
    this.jitter = []; // px on screen, raw point of a still hand
    this.win = []; // last raw points for the jitter
    this.strokes = 0;
    this.clicks = 0;
    this.actions = {};
    this.tooSmall = 0;
  }

  // One camera frame. f = {t, ms, hands: n, m (active hand analysis or null), raw (screen px of the
  // active hand point, before smoothing), palm (camera px), camFps, delay, events}
  frame(f) {
    if (this.t0 === null) this.t0 = f.t;
    this.tLast = f.t;
    this.frames++;
    if (f.ms) push(this.ms, f.ms);
    if (f.camFps) push(this.camFps, f.camFps, 600);
    if (f.delay) push(this.delays, f.delay, 600);
    for (const ev of f.events || []) {
      if (ev.type === 'strokeStart') this.strokes++;
      else if (ev.type === 'uiClick') this.clicks++;
      else if (ev.type === 'action') this.actions[ev.name] = (this.actions[ev.name] || 0) + 1;
    }
    if (!f.m) return; // a missed frame does not break the jitter window
    this.withHand++;
    push(this.sizes, f.m.size2);
    if (f.m.size2 < 26) this.tooSmall++;
    this.poses[f.m.pose] = (this.poses[f.m.pose] || 0) + 1;
    // jitter: spread of the raw point over 15 frames while the palm stays still
    if (f.raw && f.palm) {
      this.win.push({ raw: f.raw, palm: f.palm, size: f.m.size2 });
      if (this.win.length > 15) this.win.shift();
      if (this.win.length === 15) {
        const p0 = this.win[0].palm;
        const still = this.win.every((w) => Math.hypot(w.palm[0] - p0[0], w.palm[1] - p0[1]) < 0.06 * w.size);
        if (still) {
          const mx = this.win.reduce((a, w) => a + w.raw[0], 0) / 15;
          const my = this.win.reduce((a, w) => a + w.raw[1], 0) / 15;
          push(this.jitter, Math.sqrt(this.win.reduce((a, w) => a + (w.raw[0] - mx) ** 2 + (w.raw[1] - my) ** 2, 0) / 15), 1000);
        }
      }
    }
  }

  summary() {
    const secs = this.t0 === null ? 0 : (this.tLast - this.t0) / 1000;
    const poses = Object.entries(this.poses).sort((a, b) => b[1] - a[1]);
    return {
      seconds: secs,
      frames: this.frames,
      handRate: this.frames ? this.withHand / this.frames : 0,
      size: { median: median(this.sizes), p10: quantile(this.sizes, 0.1), min: this.sizes.length ? Math.min(...this.sizes) : null },
      tooSmallRate: this.withHand ? this.tooSmall / this.withHand : 0,
      ms: { median: median(this.ms), p90: quantile(this.ms, 0.9) },
      camFps: median(this.camFps),
      delay: median(this.delays),
      jitter: median(this.jitter),
      poses: poses.map(([p, n]) => [p, this.withHand ? n / this.withHand : 0]),
      strokes: this.strokes,
      clicks: this.clicks,
      actions: this.actions,
    };
  }

  // info: {version, date, ua, screen, mode, camera, frame, delegate, trackerFps, settings, wall}
  report(info) {
    const s = this.summary();
    const L = [];
    const w = info.wall;
    const W = info.screen ? info.screen.w : 1;
    L.push('HAND BOARD — RAPPORT DE DIAGNOSTIC');
    L.push('(uniquement des nombres : aucune image de la caméra)');
    L.push('');
    L.push(`Version ............ ${info.version || '—'}`);
    L.push(`Date ............... ${info.date || '—'}`);
    L.push(`Navigateur ......... ${info.ua || '—'}`);
    if (info.screen) L.push(`Écran .............. ${info.screen.w} x ${info.screen.h} px, échelle ${info.screen.dpr}, plein écran : ${info.screen.full ? 'oui' : 'non'}`);
    L.push(`Mode ............... ${info.mode || '—'}`);
    L.push(`Caméra ............. ${info.camera || '—'} · image ${info.frame || '—'}`);
    L.push('');
    L.push('— Vitesse');
    L.push(`Calcul de la main .. ${info.delegate || '—'} · ${r1(s.ms.median)} ms par image (90 % < ${r1(s.ms.p90)} ms)`);
    L.push(`Suivi .............. ${r1(info.trackerFps)} images/s · webcam ${r1(s.camFps)} images/s`);
    L.push(`Retard caméra→trait  ${r0(s.delay)} ms`);
    L.push('');
    L.push(`— Main (pendant ${r0(s.seconds)} s, ${s.frames} images)`);
    L.push(`Main vue ........... ${r0(s.handRate * 100)} % des images`);
    L.push(`Taille de la main .. ${r0(s.size.median)} px (10 % des images < ${r0(s.size.p10)} px, min ${r0(s.size.min)} px) · trop petite : ${r0(s.tooSmallRate * 100)} %`);
    L.push(`Tremblement ........ ${r1(s.jitter)} px à l’écran, main immobile (avant lissage)`);
    L.push(`Poses vues ......... ${s.poses.slice(0, 8).map(([p, f]) => `${p} ${r0(f * 100)} %`).join(', ') || '—'}`);
    L.push(`Traits écrits ...... ${s.strokes} · clics ${s.clicks} · actions ${Object.entries(s.actions).map(([k, v]) => `${k} ${v}`).join(', ') || '—'}`);
    L.push('');
    L.push('— Calibration (Mode Mur)');
    if (!w) L.push('Aucune');
    else {
      L.push(`Date ............... ${w.date ? new Date(w.date).toISOString().slice(0, 16).replace('T', ' ') : '—'} · ${w.manual ? '4 coins à la souris' : `${w.used} points`} · version ${w.v || 1}`);
      L.push(`Précision des points ${r1(w.rms * W)} px`);
      L.push(`Objectif webcam .... ${w.dist ? `corrigé (k1 ${w.dist.k1.toFixed(3)}, k2 ${w.dist.k2.toFixed(3)})` : 'non corrigé'}`);
      L.push(`Affiné au doigt .... ${w.fix ? `oui : écart ${r1(w.fingerRms * W)} px (avant ${r1(w.fingerBefore * W)} px) · correction [${w.fix.map((v) => v.toFixed(4)).join(', ')}]` : 'non'}`);
    }
    L.push('');
    L.push('— Réglages');
    for (const [k, v] of Object.entries(info.settings || {})) L.push(`${k} : ${typeof v === 'object' ? JSON.stringify(v) : v}`);
    return L.join('\n') + '\n';
  }
}
