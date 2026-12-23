// tracker.js — webcam frames -> hands (camera pixels), with MediaPipe Hand Landmarker.
//
// Smart crop: the palm detector sees the picture at 192 x 192, so a hand 3 m from a 720p
// webcam (about 20 px) is lost in the full frame. Real test (tests/fixtures, photo of a man
// standing): full frame finds 0 hands at half size, the 2 x 2 tiles find both, and a crop
// around the hand finds hands down to 8 px. So the tracker
//   - searches: full frame every other frame, and between them one tile of a grid of
//     overlapping squares (Mode Mur: only the projected board area);
//   - tracks: a square around the hand(s), moved only when the hand nears its border.
// Frames are only drawn into a canvas for the landmarker: nothing is stored or sent.

import { fromMediaPipe, palmSize2d } from './hands.js';
import { tr } from './i18n.js';

// absolute, so the tracker also works from pages outside app/ (course pages, see pagehand.js)
const MODEL = new URL('../models/hand_landmarker.task', import.meta.url).href;
const WASM = new URL('../vendor/mediapipe/wasm', import.meta.url).href;

export class Tracker {
  constructor() {
    this.landmarker = null;
    this.delegate = null;
    this.numHands = 1;
    this.probe = true; // see chooseWindow: the app turns it off while a line is being written
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: false });
    this.region = null; // search region in camera px (Mode Mur) or null = whole frame
    this.window = null; // current crop {x, y, w, h}
    this.last = []; // last hands
    this.lastFound = -1e9;
    this.searchIdx = 0;
    this.lastTs = 0;
    this.ms = 0;
    this.fps = 0;
    this.frames = 0;
    this.fpsT0 = 0;
  }

  async init(pref = 'auto', onStatus = () => {}) {
    onStatus(tr('Chargement du modèle de la main…'));
    const { FilesetResolver, HandLandmarker } = await import('../vendor/mediapipe/vision_bundle.mjs');
    this.HandLandmarker = HandLandmarker;
    const fileset = await FilesetResolver.forVisionTasks(WASM);
    const make = (delegate) => HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL, delegate },
      runningMode: 'VIDEO',
      numHands: this.numHands,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    const order = pref === 'CPU' ? ['CPU'] : pref === 'GPU' ? ['GPU', 'CPU'] : ['GPU', 'CPU'];
    let err = null;
    for (const d of order) {
      try {
        onStatus(d === 'GPU' ? tr('Démarrage (carte graphique)…') : tr('Démarrage (processeur)…'));
        this.landmarker = await make(d);
        this.delegate = d;
        break;
      } catch (e) {
        err = e;
        console.warn('Hand Landmarker', d, e);
      }
    }
    if (!this.landmarker) throw err || new Error('Hand Landmarker');
    this.make = make;
    return this.delegate;
  }

  // Switches to the CPU when the GPU path is slow on this PC (some integrated GPUs).
  async fallbackToCpu() {
    if (this.delegate === 'CPU' || !this.make) return false;
    try {
      const lm = await this.make('CPU');
      this.landmarker.close();
      this.landmarker = lm;
      this.delegate = 'CPU';
      this.window = null;
      return true;
    } catch (e) {
      console.warn(e);
      return false;
    }
  }

  async setNumHands(n) {
    if (n === this.numHands || !this.landmarker) {
      this.numHands = n;
      return;
    }
    this.numHands = n;
    await this.landmarker.setOptions({ numHands: n });
  }

  setRegion(r) {
    this.region = r;
    this.window = null;
    this.searchIdx = 0;
  }

  searchWindows(fw, fh) {
    const R = this.region || { x: 0, y: 0, w: fw, h: fh };
    const key = `${fw}x${fh}:${R.x},${R.y},${R.w},${R.h}`;
    if (this.tilesKey === key) return this.tiles;
    const tiles = [];
    const S = Math.round(Math.min(R.w, R.h) * 0.62);
    const nx = R.w > S ? Math.ceil((R.w - S) / (0.75 * S)) + 1 : 1;
    const ny = R.h > S ? Math.ceil((R.h - S) / (0.75 * S)) + 1 : 1;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const x = R.x + (nx === 1 ? (R.w - S) / 2 : ((R.w - S) * i) / (nx - 1));
        const y = R.y + (ny === 1 ? (R.h - S) / 2 : ((R.h - S) * j) / (ny - 1));
        tiles.push({ x: Math.round(x), y: Math.round(y), w: S, h: S });
      }
    }
    // the whole region every other frame (big, near hands are found at once), tiles between
    const seq = [];
    for (const t of tiles) seq.push({ ...R }, t);
    this.tiles = seq;
    this.tilesKey = key;
    return seq;
  }

  chooseWindow(fw, fh, now) {
    const tracking = this.last.length && now - this.lastFound < 450;
    // two hands wanted, one tracked: look at the whole picture 5 times a second for the other
    // one (not while writing: the crop keeps the writing hand big and precise)
    if (tracking && this.numHands > 1 && this.last.length < 2 && this.probe && now - (this.lastProbe || 0) > 200) {
      this.lastProbe = now;
      return { ...(this.region || { x: 0, y: 0, w: fw, h: fh }) };
    }
    if (!tracking) {
      const list = this.searchWindows(fw, fh);
      return list[this.searchIdx++ % list.length];
    }
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    let size = 0;
    for (const h of this.last) {
      for (const p of h.image) {
        x0 = Math.min(x0, p[0]);
        y0 = Math.min(y0, p[1]);
        x1 = Math.max(x1, p[0]);
        y1 = Math.max(y1, p[1]);
      }
      size = Math.max(size, palmSize2d(h.image));
    }
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const extent = Math.max(x1 - x0, y1 - y0);
    let side = Math.max(extent * 2.0, size * (this.last.length > 1 ? 9 : 5.5), 220);
    side = Math.min(side, fw, fh);
    const w = this.window;
    if (w && w.w === w.h) {
      const m = 0.12 * w.w;
      const inside = x0 > w.x + m && y0 > w.y + m && x1 < w.x + w.w - m && y1 < w.y + w.h - m;
      const ratio = side / w.w;
      if (inside && ratio > 0.72 && ratio < 1.38) return w; // keep it: MediaPipe tracks inside it
    }
    const x = Math.max(0, Math.min(fw - side, cx - side / 2));
    const y = Math.max(0, Math.min(fh - side, cy - side / 2));
    return { x: Math.round(x), y: Math.round(y), w: Math.round(side), h: Math.round(side) };
  }

  // Runs the landmarker on one video frame. Returns {hands, window, ms}.
  detect(video, now = performance.now()) {
    if (!this.landmarker || video.readyState < 2) return { hands: [], window: null, ms: 0 };
    const fw = video.videoWidth;
    const fh = video.videoHeight;
    const win = this.chooseWindow(fw, fh, now);
    this.window = win;
    // the landmarker gets the crop at 256..512 px on its longest side
    const maxSide = Math.max(win.w, win.h);
    const k = maxSide > 512 ? 512 / maxSide : maxSide < 256 ? 256 / maxSide : 1;
    const cw = Math.round(win.w * k);
    const ch = Math.round(win.h * k);
    if (this.canvas.width !== cw || this.canvas.height !== ch) {
      this.canvas.width = cw;
      this.canvas.height = ch;
    }
    this.ctx.drawImage(video, win.x, win.y, win.w, win.h, 0, 0, cw, ch);
    const ts = Math.max(this.lastTs + 1, Math.round(now));
    this.lastTs = ts;
    const t0 = performance.now();
    let res;
    try {
      res = this.landmarker.detectForVideo(this.canvas, ts);
    } catch (e) {
      console.warn(e);
      return { hands: [], window: win, ms: 0 };
    }
    const ms = performance.now() - t0;
    this.ms = this.ms ? this.ms * 0.9 + ms * 0.1 : ms;
    const hands = fromMediaPipe(res, win);
    if (hands.length) {
      this.last = hands;
      this.lastFound = now;
    } else if (now - this.lastFound > 450) {
      this.last = [];
    }
    this.frames++;
    if (now - this.fpsT0 > 1000) {
      this.fps = (this.frames * 1000) / (now - this.fpsT0);
      this.frames = 0;
      this.fpsT0 = now;
    }
    return { hands, window: win, ms };
  }
}

// ------------------------------------------------------------------ camera
export async function listCameras() {
  try {
    const devs = await navigator.mediaDevices.enumerateDevices();
    return devs.filter((d) => d.kind === 'videoinput');
  } catch {
    return [];
  }
}

export async function startCamera(video, { deviceId = '', height = 720 } = {}) {
  if (video.srcObject) stopCamera(video);
  const width = Math.round((height * 16) / 9);
  const constraints = {
    audio: false,
    video: {
      width: { ideal: width },
      height: { ideal: height },
      frameRate: { ideal: 30, max: 60 },
      ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: 'user' }),
    },
  };
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia(constraints);
  } catch (e) {
    if (deviceId && (e.name === 'OverconstrainedError' || e.name === 'NotFoundError')) {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: width }, height: { ideal: height } } });
    } else throw e;
  }
  video.srcObject = stream;
  video.muted = true;
  await video.play();
  if (!video.videoWidth) await new Promise((r) => video.addEventListener('loadedmetadata', r, { once: true }));
  const track = stream.getVideoTracks()[0];
  return { track, settings: track.getSettings ? track.getSettings() : {}, label: track.label };
}

export function stopCamera(video) {
  const s = video.srcObject;
  if (s) for (const t of s.getTracks()) t.stop();
  video.srcObject = null;
}

// French message for a camera error.
export function cameraError(e) {
  const n = e && e.name;
  if (n === 'NotAllowedError' || n === 'SecurityError') return tr('Accès à la caméra refusé. Cliquez sur l’icône de caméra dans la barre d’adresse et choisissez « Autoriser ».');
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return tr('Aucune webcam trouvée. Branchez la webcam puis rechargez la page.');
  if (n === 'NotReadableError') return tr('La webcam est déjà utilisée par une autre application (Teams, Zoom…). Fermez-la puis réessayez.');
  if (!window.isSecureContext) return 'La caméra demande une adresse sûre : ouvrez Hand Board avec HandBoard.exe ou par http://localhost.';
  return tr('La caméra n’a pas pu démarrer : {e}', { e: e && e.message ? e.message : e });
}
