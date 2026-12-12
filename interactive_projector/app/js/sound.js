// sound.js — short feedback sounds made with WebAudio (no sound files). A gesture has no
// physical click, so a soft sound tells the hand that the board understood.

let ctx = null;
let enabled = true;

export function setSound(on) {
  enabled = !!on;
}

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

// One tone: frequency f (Hz), from time t0 (s from now), duration d (s).
function tone(f, t0, d, { type = 'sine', gain = 0.16, slide = 0 } = {}) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + t0;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(f * slide, t + d);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + d + 0.02);
}

const SOUNDS = {
  click: () => tone(1250, 0, 0.06, { type: 'triangle', gain: 0.12 }),
  tick: () => tone(880, 0, 0.08, { type: 'triangle', gain: 0.12 }),
  done: () => {
    tone(660, 0, 0.09, { gain: 0.12 });
    tone(990, 0.07, 0.12, { gain: 0.12 });
  },
  page: () => tone(420, 0, 0.18, { type: 'sine', gain: 0.1, slide: 1.8 }),
  undo: () => tone(700, 0, 0.12, { type: 'triangle', gain: 0.1, slide: 0.6 }),
  redo: () => tone(500, 0, 0.12, { type: 'triangle', gain: 0.1, slide: 1.5 }),
  digit: (n = 5) => tone(520 + 45 * n, 0, 0.11, { type: 'triangle', gain: 0.14 }),
  op: () => {
    tone(600, 0, 0.08, { type: 'square', gain: 0.05 });
    tone(800, 0.06, 0.1, { type: 'square', gain: 0.05 });
  },
  equals: () => {
    tone(523, 0, 0.12, { gain: 0.13 });
    tone(659, 0.09, 0.12, { gain: 0.13 });
    tone(784, 0.18, 0.22, { gain: 0.13 });
  },
  clear: () => tone(900, 0, 0.16, { type: 'sine', gain: 0.1, slide: 0.4 }),
  error: () => {
    tone(180, 0, 0.16, { type: 'sawtooth', gain: 0.06 });
    tone(140, 0.12, 0.2, { type: 'sawtooth', gain: 0.06 });
  },
};

export function play(name, arg) {
  if (!enabled) return;
  const s = SOUNDS[name];
  if (!s) return;
  try {
    s(arg);
  } catch {
    /* audio not available */
  }
}

// Browsers start audio only after a real user gesture: unlock it on the first one.
export function unlockOnFirstGesture() {
  const go = () => {
    audio();
    window.removeEventListener('pointerdown', go);
    window.removeEventListener('keydown', go);
  };
  window.addEventListener('pointerdown', go);
  window.addEventListener('keydown', go);
}
