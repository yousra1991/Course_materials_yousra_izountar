// main.js — Hand Board: wires the board, the webcam, the hand tracker and the gesture engine.
//
//   webcam frame -> Tracker (MediaPipe, smart crop) -> hands in camera px
//   -> Engine (poses, pinch, holds, calculator symbols) -> cursor + events
//   -> board strokes, button clicks, actions, calculator keys
//
// URL options (tests and launchers): ?test=1 (test hook, no welcome, fresh board),
// &mode=air|wall|mouse, &delegate=CPU|GPU, &fresh=1 (do not reopen the saved board),
// &keep=1 (tests: save and reopen the board as usual), &camera=1 (tests: start the webcam).

import { BoardModel, W, H, makeText, makeStroke, newPage } from './boardmodel.js';
import { BoardView, AXES } from './board.js';
import { Keyboard } from './keyboard.js';
import { Instruments } from './instruments.js';
import { LessonRecorder } from './recorder.js';
import { compile, sample } from './expr.js';
import { d2 } from './hands.js';
import { Engine } from './engine.js';
import { PointFilter } from './filters.js';
import { Diag } from './diag.js';
import { Calculator, OPS, EQUALS_COLOR, tableLines, makeExercise, EXERCISE_LEVELS } from './calc.js';
import { Tracker, startCamera, stopCamera, listCameras, cameraError } from './tracker.js';
import {
  defaultZone, airMapper, wallMapper, screenQuad, quadRegion, autoCalibrateWall,
  zoneFromCorners, zoneToRel, zoneFromRel, applyAffine, solveFingerFix, DOT_GRID,
} from './calibration.js';
const DOT_COUNT = DOT_GRID.length;
// shown in Settings: tells which version is running (update it with each release)
const VERSION = '15/12/2026';
import { homography, isConvexQuad } from './homography.js';
import { loadSettings, saveSettings, DEFAULT_SETTINGS, loadDoc, AutoSave, pruneImages, imageIds } from './store.js';
import { play, setSound, unlockOnFirstGesture } from './sound.js';
import { ImageCache, importFile, exportPNG, exportPDF } from './files.js';
import * as ui from './ui.js';
import { tr, N_, setLang, getLang, applyStatic, missingKeys } from './i18n.js';

const { $, $$ } = ui;
const params = new URLSearchParams(location.search);
const TEST = params.has('test');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// cursor smoothing presets (One-Euro filter on screen pixels)
const SMOOTHING = {
  fast: { minCutoff: 1.6, beta: 0.012, deadZone: 0.8 },
  normal: { minCutoff: 1.1, beta: 0.008, deadZone: 1.2 },
  steady: { minCutoff: 0.7, beta: 0.006, deadZone: 2.0 },
};

// ------------------------------------------------------------------ state
const S = loadSettings();
// interface language: Settings → Langue (or ?lang=ar for the tests and the manual)
setLang(params.get('lang') || S.lang);
applyStatic();
if (params.get('mode')) S.mode = params.get('mode');
if (params.get('delegate')) S.delegate = params.get('delegate');
setSound(S.sound && !TEST);

const model = new BoardModel();
const board = new BoardView(model, { board: $('#board'), bg: $('#bgCanvas'), ink: $('#inkCanvas'), live: $('#liveCanvas') });
const cache = new ImageCache(board);
const diag = new Diag();
const engine = new Engine({ hover: SMOOTHING[S.smoothing] || SMOOTHING.normal });
const calc = new Calculator();
const tracker = new Tracker();
const video = $('#video');
const cursorView = new ui.CursorView($('#cursor'));
const preview = new ui.PreviewView($('#previewCanvas'));
const autosave = new AutoSave(model);
const instruments = new Instruments();
board.instruments = instruments;
board.beautify = S.beautify !== false;
board.neatInk = S.neatInk === true;
const kb = new Keyboard($('#keyboard'));
const recorder = new LessonRecorder(board);
// the second writer ("2 personnes"): its own engine, fed with the other hand; pen only
const engine2 = new Engine({ hover: SMOOTHING[S.smoothing] || SMOOTHING.normal });
engine2.o.holds = {};
engine2.o.swipe = { ...engine2.o.swipe, minDist: 99 };
const cursorView2 = new ui.CursorView($('#cursor2'));
if (TEST && !params.has('keep')) autosave.enabled = false;

const app = {
  camOn: false,
  starting: false,
  calibrating: false,
  fw: 0,
  fh: 0,
  zone: null, // Mode Air writing zone (camera px)
  quad: null, // Mode Mur projected screen (camera px)
  mapper: null,
  calcOpen: false,
  previewOpen: false,
  cursor: null,
  lastOut: null,
  lastDet: null,
  hoverEl: null,
  pressEl: null,
  zoneSetup: null,
  lastDrawTool: 'pen',
  frames: 0,
  perf: [],
  perfChecked: false,
  handHintShown: false,
  statusAt: 0,
  cameras: [],
  newAsked: 0,
  handClick: false,
  wheelFar: 0,
};

// ------------------------------------------------------------------ mapping camera -> screen
function setMapping() {
  engine.screen = { w: innerWidth, h: innerHeight };
  app.zone = null;
  app.quad = null;
  app.mapper = null;
  if (app.camOn && app.fw) {
    const { fw, fh } = app;
    if (S.mode === 'wall') {
      engine.anchor = 'indexTip';
      engine.o.predictMs = 60; // the line is drawn on the finger: draw its end a little ahead
      // a hand against the wall looks about 5 % of the board wide; a bigger one (closer to the
      // camera) is noisier, so the cursor filters grow with it
      engine.o.smoothRefPx = 0.08 * innerWidth;
      const w = S.wall;
      if (w && Math.abs(w.frame.w / w.frame.h - fw / fh) < 0.02) {
        const s = w.frame.w / fw; // a calibration made at another resolution still works
        const toCal = Math.abs(s - 1) < 1e-9 ? (p) => p : (p) => [p[0] * s, p[1] * s];
        const base = wallMapper(w.H, w.dist || null); // lens distortion, then homography
        app.baseMapper = (p) => base(toCal(p));
        // the finger correction ("affiner au doigt"), except while it is being measured
        app.mapper = w.fix && !app.fingerTune ? (p) => applyAffine(w.fix, app.baseMapper(p)) : app.baseMapper;
        const q = screenQuad(w.H, w.dist || null);
        app.quad = q ? q.map((p) => [p[0] / s, p[1] / s]) : null;
        tracker.setRegion(app.quad ? quadRegion(app.quad, fw, fh) : null);
      } else tracker.setRegion(null);
    } else {
      engine.anchor = 'knuckles';
      engine.o.predictMs = 0;
      engine.o.smoothRefPx = null;
      app.zone = S.zoneSize === 'custom' && S.zone
        ? zoneFromRel(S.zone, fw, fh)
        : defaultZone(fw, fh, S.zoneSize === 'custom' ? 'medium' : S.zoneSize, innerWidth / innerHeight);
      app.mapper = airMapper(app.zone, S.mirror);
      tracker.setRegion(null);
    }
  }
  const m = app.mapper;
  engine.enabled = !!m;
  engine.pointWrites = S.mode === 'wall' && S.wallPen !== 'pinch';
  engine.twoHandZoom = (S.twoHands || 'zoom') === 'zoom';
  if (!app.calcOpen) tracker.setNumHands(boardHands()).catch(() => {});
  wallBanner();
  engine.map = (p) => {
    if (!m) return [p[0], p[1]];
    const uv = m(p);
    return [clamp(uv[0], -0.02, 1.02) * innerWidth, clamp(uv[1], -0.02, 1.02) * innerHeight];
  };
  $('#preview').classList.toggle('mirror', S.mode !== 'wall' && S.mirror);
  // the second writer's engine follows the same mapping
  Object.assign(engine2, { screen: engine.screen, anchor: engine.anchor, enabled: engine.enabled, pointWrites: engine.pointWrites, map: engine.map, hitTest: hitTarget });
  engine2.o.predictMs = engine.o.predictMs;
  engine2.o.smoothRefPx = engine.o.smoothRefPx;
  $('#cursor2').classList.toggle('hidden', S.twoHands !== 'writers');
}

// hands looked for in board mode: two for the zoom and for two writers, one otherwise
function boardHands() {
  return S.twoHands === 'off' ? 1 : 2;
}

function applySmoothing() {
  engine.o.hover = { ...engine.o.hover, ...(SMOOTHING[S.smoothing] || SMOOTHING.normal) };
  engine.hover = new PointFilter(engine.o.hover);
}

// ------------------------------------------------------------------ what the hand points at
// Returns the button under (x, y), another interface element (no stroke there), or null (board).
function hitTarget(x, y) {
  if (x < 0 || y < 0 || x > innerWidth - 1 || y > innerHeight - 1) return null;
  const el = document.elementFromPoint(x, y);
  if (!el || el === document.body || el === document.documentElement || el.id === 'stage') return null;
  if (el.closest('#board')) return null;
  const btn = el.closest('button, [data-hand]');
  if (btn && !btn.disabled) return btn;
  return el;
}
engine.hitTest = hitTarget;

function activate(el) {
  if (!el || !el.isConnected) return;
  if (el.classList.contains('modal')) {
    if (el.id !== 'welcome') ui.closeModal(el.id);
    return;
  }
  const btn = el.closest('button, [data-hand]');
  if (!btn || btn.disabled) return;
  if (!btn.closest('.flyout') && !btn.matches('[data-action="backgrounds"], [data-action="file"], #shapeBtn, #mathBtn')) ui.closeFlyouts();
  if (!btn.closest('#calcKeys')) play('click');
  app.handClick = true;
  try {
    btn.click();
  } finally {
    app.handClick = false;
  }
}

function updateHover(c) {
  let el = null;
  if (c && c.visible && c.state !== 'draw') {
    const t = hitTarget(c.x, c.y);
    el = t && t.closest ? t.closest('button, [data-hand]') : null;
    if (el && el.disabled) el = null;
  }
  if (el !== app.hoverEl) {
    if (app.hoverEl) app.hoverEl.classList.remove('hand-hover');
    if (el) el.classList.add('hand-hover');
    app.hoverEl = el;
  }
}

function setPress(el) {
  const btn = el && el.closest ? el.closest('button') : null;
  if (app.pressEl && app.pressEl !== btn) app.pressEl.classList.remove('hand-press');
  if (btn) btn.classList.add('hand-press');
  app.pressEl = btn;
}

// ------------------------------------------------------------------ one camera frame
// "2 personnes": each hand keeps its writer from frame to frame (nearest wrist)
function splitWriters(hands, t) {
  const slots = app.slots || (app.slots = [null, null]);
  const live = slots.map((sl) => (sl && t - sl.t < 800 ? sl : null));
  const wr = (h) => h.image[0];
  const cost = (h, sl) => (sl ? d2(wr(h), sl.p) : 0);
  let a = [];
  let b = [];
  if (hands.length >= 2) {
    const [x, y] = hands;
    [a, b] = cost(x, live[0]) + cost(y, live[1]) <= cost(y, live[0]) + cost(x, live[1]) ? [[x], [y]] : [[y], [x]];
  } else if (hands.length === 1) {
    const h = hands[0];
    if (live[1] && (!live[0] || cost(h, live[1]) < cost(h, live[0]))) b = [h];
    else a = [h];
  }
  if (a.length) slots[0] = { p: wr(a[0]), t };
  if (b.length) slots[1] = { p: wr(b[0]), t };
  return [a, b];
}

function writersOn() {
  return S.twoHands === 'writers' && engine.mode === 'board' && !app.zoneSetup && !app.fingerTune;
}

function processHands(t, hands) {
  let mine = hands;
  app.out2 = null;
  if (writersOn()) {
    const [a, b] = splitWriters(hands, t);
    mine = a;
    const out2 = engine2.update(t, b);
    app.out2 = out2;
    for (const ev of out2.events) handleEvent2(ev);
  } else if (engine2.stroke) {
    engine2.update(t, []);
    board.live2 = null;
  }
  const out = engine.update(t, mine);
  app.lastOut = out;
  // look for a second hand only while no line is being written (see Tracker.chooseWindow)
  tracker.probe = !(out.cursor && out.cursor.state === 'draw') && !(app.out2 && app.out2.cursor && app.out2.cursor.state === 'draw');
  if (app.fingerTune) fingerTuneFrame(out, t);
  app.cursor = out.cursor;
  for (const ev of out.events) handleEvent(ev);
  board.setTip(out.cursor && out.cursor.state === 'draw' && out.cursor.tip ? out.cursor.tip : null);
  updateHover(out.cursor);
  if (app.calcOpen) ui.renderCalcSee(out.calc, { handsVisible: out.hands.length > 0 });
  if (!$('#wheel').classList.contains('hidden')) wheelWatch(out.cursor, t);
  updateStatus(out, t);
  board.settleInk(t, 'hand');
  return out;
}

function handleEvent(ev) {
  switch (ev.type) {
    case 'strokeStart':
      ui.closeFlyouts();
      board.begin(ev.x, ev.y, ev.t);
      break;
    case 'strokeMove':
      board.move(ev.x, ev.y, ev.t);
      break;
    case 'strokeEnd':
      board.end();
      break;
    case 'strokeCancel':
      board.cancel();
      break;
    case 'zoom':
      if (ev.phase === 'start') {
        ui.closeFlyouts();
        board.zoomStart(ev.a, ev.b);
      } else if (ev.phase === 'move') board.zoomMove(ev.a, ev.b);
      else board.zoomEnd();
      break;
    case 'uiDown':
      setPress(ev.target);
      break;
    case 'uiClick':
      setPress(null);
      activate(ev.target);
      break;
    case 'uiCancel':
      setPress(null);
      break;
    case 'action':
      doAction(ev.name, { gesture: true, repeat: !!ev.repeat });
      break;
    case 'calc':
      calcKey(ev.key);
      break;
    case 'zonePinch':
      zonePinch(ev.cam);
      break;
    default:
  }
}

// the second writer: pen strokes in the second colour; it can also press buttons
function handleEvent2(ev) {
  switch (ev.type) {
    case 'strokeStart':
      board.begin2(ev.x, ev.y);
      break;
    case 'strokeMove':
      board.move2(ev.x, ev.y);
      break;
    case 'strokeEnd':
      board.end2();
      break;
    case 'strokeCancel':
      board.live2 = null;
      break;
    case 'uiClick':
      activate(ev.target);
      break;
    default:
  }
}

function onVideoFrame(md) {
  const t = performance.now();
  const det = tracker.detect(video, t);
  app.lastDet = det;
  const out = processHands(t, det.hands);
  cameraTiming(md, t);
  const last = engine.rawHist.items[engine.rawHist.items.length - 1];
  diag.frame({
    t, ms: det.ms, m: out.active ? out.active.m : null, raw: out.active && last ? last.p : null,
    palm: out.active ? out.active.m.palm : null, events: out.events,
    camFps: app.camTiming && app.camTiming.fps, delay: app.camTiming && app.camTiming.delay,
  });
  if (app.previewOpen) drawPreview();
  checkPerformance(det);
}

let loopOn = false;
function startLoop() {
  if (loopOn) return;
  loopOn = true;
  let lastTime = -1;
  const step = (now, md) => {
    if (!loopOn) return;
    schedule();
    if (!app.camOn || app.calibrating || !tracker.landmarker) return;
    try {
      onVideoFrame(md);
    } catch (e) {
      console.warn(e);
    }
  };
  const schedule = () => {
    if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(step);
    else {
      requestAnimationFrame(() => {
        if (video.currentTime !== lastTime) {
          lastTime = video.currentTime;
          step();
        } else schedule();
      });
    }
  };
  schedule();
}

// Webcam frame rate and delay (capture -> line drawn), from the video frame metadata when the
// browser gives it. A webcam in a dark room slows to 15 images/s or less: the line lags.
function cameraTiming(md, t) {
  const c = app.camTiming || (app.camTiming = { t0: t, n0: md && md.presentedFrames, fps: 0, delay: 0 });
  if (md && typeof md.captureTime === 'number' && md.captureTime > 0) {
    const d = performance.now() - md.captureTime;
    if (d > 0 && d < 2000) c.delay = c.delay ? c.delay * 0.9 + d * 0.1 : d;
  }
  if (t - c.t0 >= 1000) {
    if (md && typeof md.presentedFrames === 'number' && typeof c.n0 === 'number') c.fps = ((md.presentedFrames - c.n0) * 1000) / (t - c.t0);
    else c.fps = tracker.fps;
    c.t0 = t;
    c.n0 = md && md.presentedFrames;
    c.seconds = (c.seconds || 0) + 1;
    if (c.fps > 0 && c.fps < 20) c.slow = (c.slow || 0) + 1;
    else c.slow = 0;
    if (c.slow >= 4 && !app.darkWarned) {
      app.darkWarned = true;
      ui.toast(tr('La webcam ne donne que {n} images par seconde : le trait sera en retard. Éclairez la salle ou votre main (dans le noir, la webcam ralentit).', { n: Math.round(c.fps) }), { emo: '💡', ms: 9000 });
    }
  }
}

// GPU or CPU: some PCs have a slow graphics chip; keep the faster one.
function checkPerformance(det) {
  app.frames++;
  if (!app.perfChecked && app.frames > 5 && app.frames <= 30) app.perf.push(det.ms);
  if (!app.perfChecked && app.frames === 30) {
    app.perfChecked = true;
    const s = app.perf.slice().sort((a, b) => a - b);
    const med = s[s.length >> 1] || 0;
    if (tracker.delegate === 'GPU' && S.delegate === 'auto' && med > 45) {
      tracker.fallbackToCpu().then((ok) => {
        if (ok) ui.toast(tr('Suivi de la main sur le processeur (plus rapide sur ce PC)'), { emo: '⚙️' });
      });
    } else if (tracker.delegate === 'GPU' && S.delegate === 'GPU' && med > 45) {
      ui.toast(tr('La carte graphique est lente sur ce PC ({ms} ms par image) : essayez Réglages → Calcul de la main → Processeur.', { ms: Math.round(med) }), { emo: '🐢', ms: 9000 });
    }
  }
  if (app.frames % 450 === 0 && tracker.fps > 0 && tracker.fps < 12 && !app.slowWarned) {
    app.slowWarned = true;
    ui.toast(tr('Le suivi est lent sur ce PC : Réglages → Qualité vidéo 480p, et fermez les autres applications.'), { emo: '🐢', ms: 8000 });
  }
}

// Mode Mur: the hand should be against the projected image. A hand that looks more than ~16 % of
// the board wide is close to the camera: its tip moves a lot in the picture and the cursor shakes.
function handTooClose(t) {
  const close = S.mode === 'wall' && !app.calcOpen && engine.handScreen > 0.16 * innerWidth;
  if (!close) {
    app.closeSince = null;
    return false;
  }
  if (app.closeSince == null) app.closeSince = t;
  if (t - app.closeSince > 1200 && !app.closeWarned) {
    app.closeWarned = true;
    ui.toast(tr('Mode Mur : la main doit être contre l’image projetée, loin de la caméra. Pour écrire assis devant la webcam, passez en Mode Air (Réglages).'), { emo: '✋', ms: 9000 });
  }
  return true;
}

// ------------------------------------------------------------------ status chip
const modeBadge = () => (app.calcOpen ? tr('Calcul') : S.mode === 'air' ? tr('Air') : S.mode === 'wall' ? tr('Mur') : tr('Souris'));

function updateStatus(out, t) {
  if (t - app.statusAt < 150) return;
  app.statusAt = t;
  const n = out.hands.length;
  if (S.mode === 'wall' && !app.mapper) {
    ui.setStatus({ dot: 'warn', text: tr('Calibration nécessaire'), pose: null, mode: modeBadge() });
    return;
  }
  if (!n) {
    ui.setStatus({ dot: 'on', text: app.zoneSetup ? tr('Montrez la main pour définir la zone') : tr('Montrez la main ✋'), pose: null, mode: modeBadge() });
    return;
  }
  const m = out.active ? out.active.m : null;
  let text = app.calcOpen ? (n > 1 ? tr('2 mains') : tr('1 main')) : tr('Main détectée');
  let dot = 'hand';
  if (m && m.size2 < 26) {
    text = tr('Main trop petite : approchez-vous');
    dot = 'warn';
  } else if (handTooClose(t)) {
    text = tr('Main trop près de la caméra');
    dot = 'warn';
  }
  ui.setStatus({ dot, text, pose: out.cursor && out.cursor.pose, mode: modeBadge() });
  if (!app.handHintShown && !TEST) {
    app.handHintShown = true;
    if (engine.pointWrites) ui.toast(tr('Main détectée — tendez l’index pour écrire, ouvrez la main pour lever le stylo'), { emo: '☝️', ms: 4500 });
    else ui.toast(tr('Main détectée — pincez le pouce et l’index pour écrire'), { emo: '🤏', ms: 3500 });
  }
}

// ------------------------------------------------------------------ camera
function showLoading(text) {
  $('#loadingText').textContent = text;
  $('#loading').classList.remove('hidden');
}
function hideLoading() {
  $('#loading').classList.add('hidden');
}

async function startCam() {
  if (app.camOn) return true;
  if (app.starting) return false;
  app.starting = true;
  app.camTiming = null;
  diag.reset();
  ui.setStatus({ dot: 'warn', text: tr('Démarrage de la caméra…'), mode: modeBadge() });
  showLoading(tr('Démarrage de la caméra…'));
  try {
    await startCamera(video, { deviceId: S.cameraId, height: S.resolution });
    app.fw = video.videoWidth;
    app.fh = video.videoHeight;
    if (!tracker.landmarker) await tracker.init(S.delegate === 'auto' ? 'auto' : S.delegate, showLoading);
    app.camOn = true;
    setMapping();
    engine.reset();
    startLoop();
    ui.setStatus({ dot: 'on', text: tr('Montrez la main ✋'), mode: modeBadge() });
    listCameras().then((c) => (app.cameras = c));
    return true;
  } catch (e) {
    console.warn(e);
    stopCamera(video);
    app.camOn = false;
    const msg = e && e.name && /Error$/.test(e.name) && e.name !== 'Error' ? cameraError(e) : tr('Le suivi de la main n’a pas pu démarrer : {e}', { e: (e && e.message) || e });
    ui.toast(msg, { emo: '📷', kind: 'bad', ms: 10000 });
    ui.setStatus({ dot: 'off', text: tr('Caméra éteinte'), pose: null, mode: modeBadge() });
    return false;
  } finally {
    hideLoading();
    app.starting = false;
  }
}

function stopCam() {
  loopOn = false;
  stopCamera(video);
  app.camOn = false;
  engine.reset();
  app.cursor = null;
  updateHover(null);
  setMapping();
  closePreview();
  ui.setStatus({ dot: 'off', text: tr('Caméra éteinte'), pose: null, mode: modeBadge() });
}

async function restartCam() {
  if (!app.camOn) return startCam();
  stopCam();
  return startCam();
}

async function restartTracker() {
  if (tracker.landmarker) {
    tracker.landmarker.close();
    tracker.landmarker = null;
  }
  if (!app.camOn) return;
  showLoading(tr('Redémarrage du suivi de la main…'));
  try {
    await tracker.init(S.delegate === 'auto' ? 'auto' : S.delegate, showLoading);
    app.frames = 0;
    app.perf = [];
    app.perfChecked = false;
  } catch (e) {
    ui.toast(tr('Le suivi de la main n’a pas pu redémarrer : {e}', { e: e.message }), { kind: 'bad', emo: '⚠️' });
  } finally {
    hideLoading();
  }
}

// ------------------------------------------------------------------ preview
function openPreview() {
  app.previewOpen = true;
  $('#preview').classList.remove('hidden');
  refreshUI();
}
function closePreview() {
  app.previewOpen = false;
  $('#preview').classList.add('hidden');
  refreshUI();
}
async function togglePreview() {
  if (app.previewOpen) {
    closePreview();
    return;
  }
  if (!app.camOn && S.mode === 'mouse') {
    ui.toast(tr('Choisissez d’abord le Mode Air ou le Mode Mur (Réglages)'), { emo: '📷' });
    openSettings();
    return;
  }
  if (!app.camOn && !(await startCam())) return;
  openPreview();
}

const delayText = () => {
  const c = app.camTiming;
  return c && c.delay ? tr(' · retard ≈ {ms} ms', { ms: Math.round(c.delay) }) : '';
};

function drawPreview() {
  const det = app.lastDet || {};
  preview.draw(video, { hands: det.hands || [], window: det.window, zone: app.zone, quad: app.quad, activeId: engine.activeId, tracked: engine.tracked });
  if (app.frames % 10 === 0) {
    const d = tracker.delegate === 'GPU' ? tr('Carte graphique') : tr('Processeur');
    $('#previewInfo').innerHTML = `<span>${d} · ${Math.round(tracker.ms)} ms · ${Math.round(tracker.fps)} ${tr('i/s')}${delayText()}</span><span>${app.fw}×${app.fh}</span>`;
  }
}

// ------------------------------------------------------------------ tools, colours, pages
function setTool(tool) {
  if (tool !== 'eraser') app.lastDrawTool = tool;
  board.tool = tool;
  ui.updateToolbar(board);
}

function setColor(i) {
  board.colorIndex = i;
  if (board.tool === 'eraser' || board.tool === 'laser') setTool(app.lastDrawTool === 'laser' ? 'pen' : app.lastDrawTool);
  ui.updateToolbar(board);
}

function nextPage() {
  if (model.current < model.pages.length - 1) {
    model.next();
    ui.toast(tr('Page {i} / {n}', { i: model.current + 1, n: model.pages.length }), { emo: '📄', key: 'page', ms: 1100 });
  } else {
    model.addPage();
    ui.toast(tr('Nouvelle page {i}', { i: model.current + 1 }), { emo: '📄', key: 'page', ms: 1300 });
  }
  play('page');
}

function prevPage() {
  if (model.prev()) {
    play('page');
    ui.toast(tr('Page {i} / {n}', { i: model.current + 1, n: model.pages.length }), { emo: '📄', key: 'page', ms: 1100 });
  } else ui.toast(tr('Vous êtes sur la première page'), { emo: '📄', key: 'page', ms: 1300 });
}

let refreshQueued = false;
function refreshUI() {
  if (refreshQueued) return;
  refreshQueued = true;
  queueMicrotask(() => {
    refreshQueued = false;
    ui.updateBar(model, { calcOpen: app.calcOpen, previewOpen: app.previewOpen });
    ui.updateToolbar(board);
  });
}

function doAction(name, { gesture = false, repeat = false } = {}) {
  // a hand gesture never acts on the board behind an open window
  if (gesture && ui.anyModalOpen()) return;
  switch (name) {
    case 'undo':
      if (model.undo()) {
        play('undo');
        if (gesture) ui.toast(tr('Annulé'), { emo: '👎', key: 'undo', ms: 900 });
      } else if (!repeat) ui.toast(tr('Rien à annuler'), { emo: '👎', key: 'undo', ms: 1200 });
      break;
    case 'redo':
      if (model.redo()) {
        play('redo');
        if (gesture) ui.toast(tr('Rétabli'), { emo: '👍', key: 'undo', ms: 900 });
      } else if (!repeat) ui.toast(tr('Rien à rétablir'), { emo: '👍', key: 'undo', ms: 1200 });
      break;
    case 'toggleEraser':
      setTool(board.tool === 'eraser' ? app.lastDrawTool : 'eraser');
      play('done');
      ui.toast(board.tool === 'eraser' ? tr('Gomme : pincez pour effacer') : tr('Stylo'), { emo: board.tool === 'eraser' ? '🧽' : '✏️', key: 'tool', ms: 1400 });
      break;
    case 'colorWheel':
      openWheel();
      play('done');
      break;
    case 'calculator':
      toggleCalc();
      break;
    case 'nextPage':
      nextPage();
      break;
    case 'prevPage':
      prevPage();
      break;
    case 'addPage':
      model.addPage();
      play('page');
      ui.toast(tr('Nouvelle page {i}', { i: model.current + 1 }), { emo: '📄', key: 'page', ms: 1300 });
      break;
    case 'clearPage':
      if (model.clearPage()) ui.toast(tr('Page effacée — 👎 ou Ctrl+Z pour annuler'), { emo: '🧹', ms: 2800 });
      break;
    case 'backgrounds':
      ui.toggleFlyout($('#bgMenu'), $('[data-action="backgrounds"]'));
      break;
    case 'file':
      ui.toggleFlyout($('#fileMenu'), $('[data-action="file"]'));
      break;
    case 'camera':
      togglePreview();
      break;
    case 'help':
      openHelp();
      break;
    case 'settings':
      openSettings();
      break;
    case 'fullscreen':
      toggleFullscreen();
      break;
    default:
  }
  refreshUI();
}

function toggleFullscreen() {
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
    return;
  }
  const p = document.documentElement.requestFullscreen ? document.documentElement.requestFullscreen() : Promise.reject();
  p.catch(() => ui.toast(tr('Appuyez sur la touche F11 (ou F) pour le plein écran'), { emo: '🖥️', ms: 3500 }));
}

// ------------------------------------------------------------------ colour wheel
function openWheel() {
  const c = app.cursor && app.cursor.visible ? app.cursor : { x: innerWidth / 2, y: innerHeight / 2 };
  ui.openWheel(c.x, c.y, board, (i) => {
    setColor(i);
    play('done');
    ui.toast(tr('Couleur choisie'), { emo: '🎨', key: 'tool', ms: 1000 });
  });
  app.wheelFar = 0;
}

// The wheel closes when the hand goes far away from it, or after 12 s.
function wheelWatch(c, t) {
  const w = $('#wheel');
  if (performance.now() - w._opened > 12000) {
    ui.closeWheel();
    return;
  }
  if (!c || !c.visible) return;
  const d = Math.hypot(c.x - w._center[0], c.y - w._center[1]);
  if (d > 240) {
    if (!app.wheelFar) app.wheelFar = t;
    else if (t - app.wheelFar > 700) ui.closeWheel();
  } else app.wheelFar = 0;
}

// ------------------------------------------------------------------ calculator
function openCalc() {
  if (app.calcOpen) return;
  app.calcOpen = true;
  ui.closeFlyouts();
  $('#calc').classList.remove('hidden');
  if (!app.zoneSetup) engine.setMode('calc');
  tracker.setNumHands(2).catch(() => {});
  ui.renderCalc(calc);
  ui.renderCalcSee(null, { handsVisible: !!(app.lastOut && app.lastOut.hands.length) });
  play('done');
  refreshUI();
}

function closeCalc() {
  if (!app.calcOpen) return;
  app.calcOpen = false;
  $('#calc').classList.add('hidden');
  if (!app.zoneSetup) engine.setMode('board');
  exoStop(true);
  tracker.setNumHands(boardHands()).catch(() => {});
  refreshUI();
}

function toggleCalc() {
  if (app.calcOpen) closeCalc();
  else openCalc();
}

function calcKey(key) {
  if (app.exo) return exoKey(key);
  const changed = calc.input(key);
  ui.flashKey(key);
  if (calc.error) play('error');
  else if (key === '=') play(changed ? 'equals' : 'click');
  else if (key === 'C') play('clear');
  else if (/^[0-9]$/.test(key)) play('digit', Number(key));
  else if (OPS[key]) play('op');
  else play('click');
  ui.renderCalc(calc);
}

// Writes the calculation on the board, in colour: numbers in ink, signs in their colour.
function writeCalcToBoard() {
  let tokens = calc.tokens;
  let result = null;
  if (calc.done && calc.result) result = calc.result.frac ? `${calc.result.frac} = ${calc.result.text}` : calc.result.text;
  else if (!tokens.length && calc.history.length) {
    tokens = calc.history[0].tokens;
    result = calc.history[0].text;
  } else {
    const p = calc.preview();
    if (p !== null) result = p;
  }
  if (!tokens.length) {
    ui.toast(tr('Rien à écrire : faites d’abord un calcul'), { emo: '🧮' });
    return;
  }
  const runs = tokens.map((t) => (t.type === 'op' ? { text: ` ${t.op} `, color: OPS[t.op].color } : { text: t.text, color: 'ink' }));
  if (result !== null) runs.push({ text: ' = ', color: EQUALS_COLOR }, { text: result, color: EQUALS_COLOR });
  const size = 64;
  const ys = model.page.objects.filter((o) => o.calc).map((o) => o.y);
  let y = ys.length ? Math.max(...ys) + size * 1.45 : 120;
  if (y > H - 30) {
    model.addPage();
    y = 120;
  }
  const x = model.page.bg.type === 'seyes' ? 190 : 70;
  model.add({ ...makeText(x, y, runs, { size }), calc: true });
  play('done');
  ui.toast(tr('Calcul écrit au tableau'), { emo: '📝', kind: 'good' });
}

// The multiplication table of the last number shown (1 to 20), written in colour on a new page.
function writeTable() {
  let n = null;
  const last = calc.tokens.filter((t) => t.type === 'num').pop();
  if (calc.done && calc.result) n = calc.result.value;
  else if (last) n = Number(last.text.replace(',', '.'));
  else if (calc.history.length) n = calc.history[0].value;
  if (!Number.isInteger(n) || n < 1 || n > 20) {
    ui.toast(tr('Montrez d’abord un nombre de 1 à 20, puis « Table × »'), { emo: '✖️', ms: 4000 });
    return;
  }
  if (model.page.objects.length) model.addPage(model.page.bg.type);
  const objs = [{ ...makeText(70, 110, [{ text: tr('Table de {n}', { n }), color: EQUALS_COLOR }], { size: 70 }) }];
  tableLines(n).forEach((l, i) => {
    const x = i < 5 ? 110 : 860;
    const y = 240 + (i % 5) * 120;
    objs.push(makeText(x, y, [
      { text: String(l.a), color: 'ink' }, { text: ' × ', color: OPS['×'].color }, { text: String(l.b), color: 'ink' },
      { text: ' = ', color: EQUALS_COLOR }, { text: String(l.value), color: EQUALS_COLOR },
    ], { size: 72 }));
  });
  model.commit(model.current, objs, 'table');
  play('done');
  ui.toast(tr('Table de {n} écrite au tableau', { n }), { emo: '✖️', kind: 'good' });
}

// Exercises: a question, the pupil shows the answer with the fingers, 👌 checks it.
function exoStart(level = (app.exo && app.exo.level) || 'add10') {
  app.exo = { level, q: makeExercise(level), answer: '', ok: 0, tries: 0, feedback: null };
  $('#calcExo').classList.remove('hidden');
  $('#calcExoBtn').classList.add('on');
  renderExo();
}

function exoStop(quiet = false) {
  if (!app.exo) return;
  app.exo = null;
  $('#calcExo').classList.add('hidden');
  $('#calcExoBtn').classList.remove('on');
  if (!quiet) ui.renderCalc(calc);
}

const EXO_LEVEL_NAMES = { add10: N_('+ jusqu’à 10'), add20: N_('+ jusqu’à 20'), sub20: N_('− jusqu’à 20'), mul: N_('× tables'), mix: N_('Mélange') };
function renderExo() {
  const x = app.exo;
  if (!x) return;
  $('#calcExo .exoLevels').innerHTML = EXERCISE_LEVELS.map((l) => `<button data-level="${l}" class="${l === x.level ? 'on' : ''}">${tr(EXO_LEVEL_NAMES[l])}</button>`).join('');
  $('#calcExo .exoScore').textContent = tr('Bonnes réponses : {ok} / {n}', { ok: x.ok, n: x.tries });
  const op = x.q.op;
  $('#calcExpr').innerHTML = `<span>${x.q.a}</span><span class="op" style="color:${OPS[op].color}"> ${op} </span><span>${x.q.b}</span><span class="op" style="color:${EQUALS_COLOR}"> = </span><span class="exoAnswer">${x.answer || '?'}</span>`;
  const r = $('#calcResult');
  r.className = 'result ' + (x.feedback === 'good' ? 'final' : x.feedback === 'bad' ? 'error' : '');
  r.textContent = x.feedback === 'good' ? tr('✓ Bravo !') : x.feedback === 'bad' ? tr('Pas encore : essayez encore') : tr('Montrez la réponse avec les doigts, puis 👌');
}

function exoKey(key) {
  const x = app.exo;
  ui.flashKey(key);
  if (/^[0-9]$/.test(key)) {
    if (x.answer.length < 3) x.answer += key;
    x.feedback = null;
    play('digit', Number(key));
  } else if (key === '⌫') x.answer = x.answer.slice(0, -1);
  else if (key === 'C') x.answer = '';
  else if (key === '=') {
    if (!x.answer) return renderExo();
    x.tries++;
    if (Number(x.answer) === x.q.answer) {
      x.ok++;
      x.feedback = 'good';
      play('equals');
      const q = x.q;
      setTimeout(() => {
        if (app.exo === x && x.q === q) {
          x.q = makeExercise(x.level);
          x.answer = '';
          x.feedback = null;
          renderExo();
        }
      }, 1400);
    } else {
      x.feedback = 'bad';
      x.answer = '';
      play('error');
    }
  } else play('click');
  return renderExo();
}

$('#calcTable').addEventListener('click', () => writeTable());
$('#calcExoBtn').addEventListener('click', () => (app.exo ? exoStop() : exoStart()));
$('#calcExo').addEventListener('click', (e) => {
  const b = e.target.closest('[data-level]');
  if (b) exoStart(b.dataset.level);
});

// ------------------------------------------------------------------ Mode Air: writing zone set by hand
function banner(text, cancel = false, action = null) {
  const b = $('#banner');
  app.bannerAction = action;
  app.bannerCancelFn = cancel && typeof cancel === 'object' ? cancel.fn : null;
  if (!text) {
    b.classList.add('hidden');
    return;
  }
  $('#bannerText').textContent = text;
  $('#bannerCancel').textContent = cancel && typeof cancel === 'object' ? cancel.label : tr('cancel|Annuler');
  $('#bannerCancel').classList.toggle('hidden', !cancel);
  $('#bannerAction').classList.toggle('hidden', !action);
  if (action) $('#bannerAction').textContent = action.label;
  b.classList.toggle('warn', !!(action && action.warn));
  b.classList.remove('hidden');
}

// Mode Mur without a usable calibration: the hand is ignored, so say it where it cannot be missed.
function wallBanner() {
  const need = S.mode === 'wall' && app.camOn && !app.mapper && !app.calibrating && !app.zoneSetup;
  if (need) {
    const text = S.wall
      ? tr('🎯 Mode Mur : la caméra a changé depuis la calibration. Refaites-la pour écrire.')
      : tr('🎯 Mode Mur : la webcam ne sait pas encore où est l’image projetée. Calibrez (15 s) pour écrire.');
    banner(text, false, { label: tr('Calibrer maintenant'), warn: true, fn: () => calibrateWall() });
    app.wallBannerOn = true;
    return;
  }
  // calibrated, but not with the precise method of this version (20 dots + lens, then the finger)
  const later = { label: tr('Plus tard'), fn: () => {
    app.precisionLater = true;
    wallBanner();
  } };
  const idle = S.mode === 'wall' && app.camOn && app.mapper && S.wall && !app.calibrating && !app.zoneSetup && !app.fingerTune && !app.precisionLater;
  if (idle && !S.wall.v) {
    banner(tr('✨ Nouvelle version plus précise : refaites la calibration (20 points, puis 5 cibles au doigt).'), later, { label: tr('Calibrer maintenant'), fn: () => calibrateWall() });
    app.wallBannerOn = true;
  } else if (idle && !S.wall.fix) {
    banner(tr('☝️ Pour que le trait tombe sous le doigt : affinez au doigt (5 cibles, 20 s).'), later, { label: tr('Affiner maintenant'), fn: () => fingerTune() });
    app.wallBannerOn = true;
  } else if (app.wallBannerOn) {
    app.wallBannerOn = false;
    if (!app.zoneSetup) banner(null);
  }
}

async function startZoneSetup() {
  if (S.mode !== 'air') {
    S.mode = 'air';
    saveSettings(S);
  }
  if (!app.camOn && !(await startCam())) return;
  setMapping();
  app.zoneSetup = { pts: [], t0: performance.now() };
  engine.setMode('zone');
  openPreview();
  banner(tr('✋ Mettez la main en HAUT À GAUCHE de la zone où vous voulez écrire, puis pincez (pouce + index).'), true);
}

function zonePinch(cam) {
  const z = app.zoneSetup;
  if (!z || !cam) return;
  z.pts.push(cam);
  play('tick');
  if (z.pts.length === 1) {
    banner(tr('👍 Maintenant en BAS À DROITE de la zone, puis pincez.'), true);
    return;
  }
  const zone = zoneFromCorners(z.pts[0], z.pts[1], app.fw, app.fh, innerWidth / innerHeight);
  if (!zone) {
    z.pts = [];
    play('error');
    banner(tr('Zone trop petite : recommencez en écartant plus les mains. HAUT À GAUCHE, puis pincez.'), true);
    return;
  }
  S.zone = zoneToRel(zone, app.fw, app.fh);
  S.zoneSize = 'custom';
  saveSettings(S);
  endZoneSetup();
  setMapping();
  play('equals');
  ui.toast(tr('Zone d’écriture enregistrée'), { emo: '✅', kind: 'good', ms: 3000 });
}

function endZoneSetup() {
  if (!app.zoneSetup) return;
  app.zoneSetup = null;
  engine.setMode(app.calcOpen ? 'calc' : 'board');
  banner(null);
}

// ------------------------------------------------------------------ Mode Mur: calibration
const CALIB_REASONS = {
  'pas assez de points': N_('la webcam n’a pas vu assez de points'),
  'calcul impossible': N_('les points vus ne vont pas ensemble'),
  'image projetée mal vue': N_('l’image projetée est mal vue'),
  'points imprécis': N_('les points vus sont imprécis'),
};

function closeAllModals() {
  for (const m of $$('.modal')) m.classList.add('hidden');
  ui.closeFlyouts();
  ui.closeWheel();
}

async function prepareWall() {
  if (S.mode !== 'wall') {
    S.mode = 'wall';
    saveSettings(S);
  }
  if (!app.camOn && !(await startCam())) return false;
  closeAllModals();
  setMapping();
  return true;
}

async function calibrateWall() {
  if (!(await prepareWall())) return;
  const el = $('#calib');
  el.classList.remove('hidden');
  $('#calibButtons').innerHTML = '';
  $('#calibMsg').textContent = '';
  app.calibrating = true;
  wallBanner();
  engine.reset();
  app.cursor = null;
  if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
    try {
      await document.documentElement.requestFullscreen();
      await wait(600);
    } catch {
      /* not from a real click: the window size is used as it is */
    }
  }
  let res;
  try {
    res = await autoCalibrateWall(video, { canvas: $('#calibCanvas'), say: (t) => ($('#calibMsg').textContent = t) });
  } catch (e) {
    res = { ok: false, reason: (e && e.message) || String(e), pairs: [] };
  }
  app.calibrating = false;
  if (res.ok) {
    S.wall = { v: 2, H: res.H, dist: res.dist || null, quad: res.quad, frame: res.frame, rms: res.rms, used: res.used, date: Date.now() };
    saveSettings(S);
    setMapping();
    el.classList.add('hidden');
    play('equals');
    ui.toast(tr('Calibration réussie — précision ≈ {px} px{lens}. Dernière étape : affiner au doigt.', { px: Math.max(1, Math.round(res.rms * innerWidth)), lens: res.dist ? tr(' (objectif de la webcam corrigé)') : '' }), { emo: '🎯', kind: 'good', ms: 5000 });
    fingerTune();
  } else {
    play('error');
    wallBanner();
    const seen = res.pairs ? tr(' ({n} points vus sur {all})', { n: res.pairs.length, all: DOT_COUNT }) : '';
    calibFailure(tr('La calibration n’a pas réussi : {why}{seen}.', { why: tr(CALIB_REASONS[res.reason] || res.reason), seen }));
  }
}

function calibFailure(text) {
  $('#calib').classList.remove('hidden');
  $('#calibMsg').innerHTML = `${text}<br><small>${tr('Vérifiez que la webcam voit toute l’image projetée, qu’elle ne bouge pas et que personne ne passe devant. Baissez la lumière si l’image est pâle.')}</small>`;
  $('#calibButtons').innerHTML = `<button class="primary" data-c="retry">${tr('Réessayer')}</button><button data-c="corners">${tr('4 coins à la souris')}</button><button data-c="cancel">${tr('cancel|Annuler')}</button>`;
}

$('#calibButtons').addEventListener('click', (e) => {
  const b = e.target.closest('[data-c]');
  if (!b) return;
  const c = b.dataset.c;
  if (c === 'retry') calibrateWall();
  else if (c === 'corners') manualCorners();
  else if (c === 'skipTune') fingerTuneEnd(false);
  else if (c === 'restartTune') fingerTune();
  else if (c === 'cancel') {
    if (app.cornersStop) app.cornersStop();
    $('#calib').classList.add('hidden');
    app.calibrating = false;
    wallBanner();
  }
});

// ------------------------------------------------------------------ affiner au doigt (Mode Mur)
// The dots tell where the projected image is in the camera picture; what is left is the finger
// itself: the hand model's finger tip is not exactly where the finger touches the wall, and a
// webcam beside the projector sees the finger a little off. The teacher points the index at 5
// targets and holds still; an affine correction is fitted (calibration.js solveFingerFix).
const TUNE_TARGETS = [[0.12, 0.15], [0.88, 0.15], [0.5, 0.5], [0.12, 0.85], [0.88, 0.85]];
const TUNE_HOLD_MS = 650;
const TUNE_STILL = 0.006; // spread of the finger (fraction of the screen) that counts as still

function fingerTune() {
  if (S.mode !== 'wall' || !S.wall || !app.camOn) return;
  if (app.fingerTune) fingerTuneEnd(false, true);
  app.fingerTune = { i: 0, measured: [], samples: [], nextAt: 0, startedAt: performance.now(), raf: 0, finger: null };
  setMapping(); // measure without the old correction
  engine.reset();
  engine.setMode('zone'); // the hand is followed, nothing is written
  const el = $('#calib');
  el.classList.remove('hidden');
  el.classList.add('light');
  $('#calibButtons').innerHTML = `<button data-c="restartTune">${tr('Recommencer')}</button><button data-c="skipTune">${tr('Passer')}</button>`;
  fingerTuneSay();
  const draw = () => {
    const ft = app.fingerTune;
    if (!ft) return;
    const cv = $('#calibCanvas');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = innerWidth;
    const Hh = innerHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(Hh * dpr)) {
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(Hh * dpr);
    }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#e5e7eb'; // a light picture: the projector lights the hand
    ctx.fillRect(0, 0, W, Hh);
    TUNE_TARGETS.forEach(([u, v], i) => {
      const x = u * W;
      const y = v * Hh;
      const done = i < ft.measured.length;
      const cur = i === ft.measured.length;
      const R = Math.max(26, 0.035 * Math.min(W, Hh));
      ctx.globalAlpha = cur ? 1 : 0.35;
      ctx.strokeStyle = done ? '#16a34a' : '#0f172a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, R, 0, Math.PI * 2);
      ctx.moveTo(x - R * 1.5, y);
      ctx.lineTo(x + R * 1.5, y);
      ctx.moveTo(x, y - R * 1.5);
      ctx.lineTo(x, y + R * 1.5);
      ctx.stroke();
      ctx.fillStyle = done ? '#16a34a' : '#dc2626';
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
      if (cur && ft.progress > 0) {
        ctx.strokeStyle = '#7c3aed';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(x, y, R + 9, -Math.PI / 2, -Math.PI / 2 + ft.progress * Math.PI * 2);
        ctx.stroke();
      }
    });
    ctx.globalAlpha = 1;
    if (ft.finger) {
      // where the webcam sees the finger, before the correction
      ctx.fillStyle = 'rgba(124, 58, 237, 0.75)';
      ctx.beginPath();
      ctx.arc(ft.finger[0] * W, ft.finger[1] * Hh, 8, 0, Math.PI * 2);
      ctx.fill();
    }
    ft.raf = requestAnimationFrame(draw);
  };
  draw();
}

function fingerTuneSay() {
  const ft = app.fingerTune;
  $('#calibMsg').innerHTML = tr('Affiner au doigt — cible <b>{i} / {n}</b> : posez le <b>bout de l’index</b> au centre de la cible, sur le mur, et ne bougez plus (le cercle violet se remplit).<br><small>Tenez-vous sur le côté, comme pour écrire.</small>', { i: ft.measured.length + 1, n: TUNE_TARGETS.length });
}

// One camera frame during the fine-tuning (from processHands).
function fingerTuneFrame(out, t) {
  const ft = app.fingerTune;
  const a = out.active;
  ft.progress = 0;
  if (!a || a.m.pose !== 'POINT' || !app.baseMapper) {
    ft.samples = [];
    ft.finger = a && app.baseMapper ? app.baseMapper(a.m.indexTip) : null;
    return;
  }
  const p = app.baseMapper(a.m.indexTip);
  ft.finger = p;
  if (t < ft.nextAt) return;
  ft.samples.push({ t, p });
  // keep the still part: drop older samples far from the newest
  while (ft.samples.length > 1 && Math.hypot(ft.samples[0].p[0] - p[0], ft.samples[0].p[1] - p[1]) > TUNE_STILL * 3) ft.samples.shift();
  const span = t - ft.samples[0].t;
  ft.progress = Math.min(1, span / TUNE_HOLD_MS);
  if (span < TUNE_HOLD_MS) return;
  const xs = ft.samples.map((s) => s.p[0]).sort((x, y) => x - y);
  const ys = ft.samples.map((s) => s.p[1]).sort((x, y) => x - y);
  const med = [xs[xs.length >> 1], ys[ys.length >> 1]];
  const spread = Math.sqrt(ft.samples.reduce((acc, s) => acc + (s.p[0] - med[0]) ** 2 + (s.p[1] - med[1]) ** 2, 0) / ft.samples.length);
  if (spread > TUNE_STILL) {
    ft.samples = ft.samples.slice(-3);
    return;
  }
  ft.measured.push(med);
  ft.samples = [];
  ft.nextAt = t + 700; // time to move to the next target
  play('tick');
  if (ft.measured.length === TUNE_TARGETS.length) fingerTuneEnd(true);
  else fingerTuneSay();
}

function fingerTuneEnd(finished, quiet = false) {
  const ft = app.fingerTune;
  if (!ft) return;
  cancelAnimationFrame(ft.raf);
  app.fingerTune = null;
  const el = $('#calib');
  el.classList.add('hidden');
  el.classList.remove('light');
  engine.reset();
  engine.setMode(app.calcOpen ? 'calc' : 'board');
  engine.holdPenUntilOpen(); // the finger is still on the last target
  if (finished && S.wall) {
    const r = solveFingerFix(ft.measured, TUNE_TARGETS);
    if (r.ok) {
      S.wall = { ...S.wall, fix: r.fix, fingerRms: r.rms, fingerBefore: r.rmsBefore };
      saveSettings(S);
      play('equals');
      ui.toast(tr('Affiné au doigt — écart ≈ {px} px (avant : {before} px)', { px: Math.max(1, Math.round(r.rms * innerWidth)), before: Math.round(r.rmsBefore * innerWidth) }), { emo: '☝️', kind: 'good', ms: 5000 });
    } else {
      play('error');
      ui.toast(tr('Affinage non retenu : {why}. Réglages → Mode Mur → ✨ Affiner pour recommencer.', { why: tr(r.reason) }), { emo: '☝️', ms: 7000 });
    }
  } else if (!quiet) {
    app.precisionLater = true;
    ui.toast(tr('Affinage passé. Réglages → Mode Mur → ✨ Affiner, quand vous voulez.'), { emo: '☝️', ms: 4500 });
  }
  setMapping();
}

// Manual calibration: the 4 corners of the screen get coloured marks; click them in the camera picture.
async function manualCorners() {
  if (!(await prepareWall())) return;
  const el = $('#calib');
  el.classList.remove('hidden');
  app.calibrating = true;
  wallBanner();
  engine.reset();
  app.cursor = null;
  const cv = $('#calibCanvas');
  const ctx = cv.getContext('2d');
  const MARK = 0.045;
  const marks = [[MARK, MARK], [1 - MARK, MARK], [1 - MARK, 1 - MARK], [MARK, 1 - MARK]];
  const colors = ['#ef4444', '#22c55e', '#3b82f6', '#eab308'];
  const pts = [];
  let box = null;
  let raf = 0;
  const say = () => {
    $('#calibMsg').innerHTML = pts.length < 4
      ? tr('Dans l’image de la caméra, cliquez sur la marque <b style="color:{c}">{i}</b> ({where}).', { c: colors[pts.length], i: pts.length + 1, where: [tr('en haut à gauche'), tr('en haut à droite'), tr('en bas à droite'), tr('en bas à gauche')][pts.length] })
      : '';
  };
  $('#calibButtons').innerHTML = `<button data-c="restart">${tr('Recommencer')}</button><button data-c="cancel">${tr('cancel|Annuler')}</button>`;
  const draw = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const Wd = innerWidth;
    const Hd = innerHeight;
    if (cv.width !== Math.round(Wd * dpr)) {
      cv.width = Math.round(Wd * dpr);
      cv.height = Math.round(Hd * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, Wd, Hd);
    const r = Math.max(16, 0.03 * Math.min(Wd, Hd));
    marks.forEach((m, i) => {
      ctx.fillStyle = colors[i];
      ctx.beginPath();
      ctx.arc(m[0] * Wd, m[1] * Hd, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#000';
      ctx.font = `800 ${Math.round(r * 1.2)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), m[0] * Wd, m[1] * Hd + 1);
    });
    // the camera picture in the middle
    const fw = video.videoWidth;
    const fh = video.videoHeight;
    const k = Math.min((Wd * 0.62) / fw, (Hd * 0.62) / fh);
    box = { x: (Wd - fw * k) / 2, y: (Hd - fh * k) / 2 - Hd * 0.04, k };
    ctx.drawImage(video, box.x, box.y, fw * k, fh * k);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(box.x, box.y, fw * k, fh * k);
    pts.forEach((p, i) => {
      const x = box.x + p[0] * k;
      const y = box.y + p[1] * k;
      ctx.strokeStyle = colors[i];
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, 9, 0, Math.PI * 2);
      ctx.moveTo(x - 14, y);
      ctx.lineTo(x + 14, y);
      ctx.moveTo(x, y - 14);
      ctx.lineTo(x, y + 14);
      ctx.stroke();
    });
    raf = requestAnimationFrame(draw);
  };
  const stop = () => {
    cancelAnimationFrame(raf);
    cv.onclick = null;
    $('#calibButtons').onclick = null;
    app.cornersStop = null;
    app.calibrating = false;
    wallBanner();
  };
  app.cornersStop = stop;
  cv.onclick = (e) => {
    if (!box || pts.length >= 4) return;
    const x = (e.clientX - box.x) / box.k;
    const y = (e.clientY - box.y) / box.k;
    if (x < 0 || y < 0 || x > video.videoWidth || y > video.videoHeight) return;
    pts.push([x, y]);
    play('tick');
    say();
    if (pts.length === 4) {
      if (!isConvexQuad(pts)) {
        play('error');
        $('#calibMsg').textContent = tr('Les points se croisent : cliquez les marques dans l’ordre 1, 2, 3, 4. Recommencez.');
        pts.length = 0;
        setTimeout(say, 2500);
        return;
      }
      const Hm = homography(pts, marks);
      S.wall = { v: 2, H: Hm, quad: screenQuad(Hm), frame: { w: video.videoWidth, h: video.videoHeight }, rms: 0.004, used: 4, date: Date.now(), manual: true };
      saveSettings(S);
      stop();
      setMapping();
      $('#calib').classList.add('hidden');
      play('equals');
      ui.toast(tr('Calibration enregistrée. Dernière étape : affiner au doigt.'), { emo: '🎯', kind: 'good', ms: 3500 });
      fingerTune();
    }
  };
  $('#calibButtons').onclick = (e) => {
    const b = e.target.closest('[data-c]');
    if (b && b.dataset.c === 'restart') {
      pts.length = 0;
      say();
    }
  };
  say();
  draw();
}

// ------------------------------------------------------------------ help, settings, welcome
function openHelp(tab = 'board') {
  ui.renderHelp(tab);
  ui.openModal('help');
}

function openSettings() {
  renderSettingsNow();
  ui.openModal('settings');
  listCameras().then((c) => {
    if (c.length !== app.cameras.length) {
      app.cameras = c;
      if (ui.isOpen('settings')) renderSettingsNow();
    }
  });
}

function renderSettingsNow() {
  ui.renderSettings(S, { cameras: app.cameras, cameraOn: app.camOn, delegate: tracker.delegate, ms: tracker.ms, fps: tracker.fps, camFps: app.camTiming && app.camTiming.fps, delay: app.camTiming && app.camTiming.delay, version: VERSION });
}

async function changeSetting(key, raw) {
  const v = raw === 'true' ? true : raw === 'false' ? false : key === 'resolution' ? Number(raw) : raw;
  if (S[key] === v) return;
  S[key] = v;
  saveSettings(S);
  switch (key) {
    case 'mode':
      if (v === 'mouse') stopCam();
      else {
        if (!app.camOn) await startCam();
        setMapping();
        if (v === 'wall' && !S.wall) ui.toast(tr('Mode Mur : lancez la calibration automatique'), { emo: '🎯', ms: 4000 });
      }
      ui.setStatus({ mode: modeBadge() });
      break;
    case 'cameraId':
    case 'resolution':
      if (app.camOn) await restartCam();
      break;
    case 'wallPen':
      setMapping();
      ui.toast(v === 'pinch' ? tr('Mode Mur : pincez le pouce et l’index pour écrire') : tr('Mode Mur : tendez l’index pour écrire, ouvrez la main pour lever le stylo'), { emo: v === 'pinch' ? '🤏' : '☝️', ms: 4500 });
      break;
    case 'zoneSize':
    case 'mirror':
      setMapping();
      if (app.camOn && !app.previewOpen) openPreview();
      break;
    case 'smoothing':
      applySmoothing();
      break;
    case 'delegate':
      await restartTracker();
      break;
    case 'sound':
      setSound(v);
      play('done');
      break;
    case 'beautify':
      board.beautify = v;
      ui.toast(v ? tr('Formes nettes : un cercle, un trait, un rectangle… dessinés à la main deviennent nets') : tr('Formes nettes désactivées'), { emo: '✨', ms: 3500 });
      break;
    case 'neatInk':
      board.neatInk = v;
      if (!v) board.ink = null;
      ui.toast(v ? tr('Écriture nette : après une courte pause, les chiffres et les lettres écrits à la main deviennent du texte net (👎 pour revenir à l’écriture)') : tr('Écriture nette désactivée'), { emo: '✍️', ms: 4500 });
      break;
    case 'twoHands':
      setMapping();
      ui.toast(v === 'writers' ? tr('Deux personnes écrivent en même temps : la 2e main écrit en bleu (ou en rouge)') : v === 'zoom' ? tr('Pincez avec les deux mains pour zoomer') : tr('Une seule main suivie : précision maximale'), { emo: v === 'writers' ? '👥' : v === 'zoom' ? '🔍' : '✋', ms: 4000 });
      break;
    case 'lang': {
      // the whole page is drawn again in the new language (the board is saved first)
      await autosave.flush();
      const u = new URL(location.href);
      u.searchParams.delete('lang');
      location.replace(u.href);
      break;
    }
    default:
  }
}

$('#settings .sheet').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.set) {
    await changeSetting(b.dataset.set, b.dataset.val);
    if (ui.isOpen('settings')) renderSettingsNow();
    return;
  }
  const d = b.dataset.do;
  if (d === 'cameraStart') {
    if (S.mode === 'mouse') {
      S.mode = 'air';
      saveSettings(S);
    }
    await startCam();
  } else if (d === 'cameraStop') stopCam();
  else if (d === 'zone') {
    ui.closeModal('settings');
    startZoneSetup();
    return;
  } else if (d === 'calibrate') {
    ui.closeModal('settings');
    calibrateWall();
    return;
  } else if (d === 'corners') {
    ui.closeModal('settings');
    manualCorners();
    return;
  } else if (d === 'tune') {
    ui.closeModal('settings');
    if (S.mode !== 'wall' || !S.wall) {
      ui.toast(tr('Mode Mur : calibrez d’abord (🎯 Calibrer)'), { emo: '🎯' });
      return;
    }
    if (!app.camOn && !(await startCam())) return;
    fingerTune();
    return;
  } else if (d === 'resetSettings') {
    const keep = { mode: S.mode, wall: S.wall, lang: S.lang };
    Object.assign(S, DEFAULT_SETTINGS, keep);
    saveSettings(S);
    setSound(S.sound);
    applySmoothing();
    setMapping();
    ui.toast(tr('Réglages par défaut'), { emo: '↺' });
  }
  if (ui.isOpen('settings')) renderSettingsNow();
});

$('#welcome').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-mode]');
  if (!b) return;
  S.mode = b.dataset.mode;
  saveSettings(S);
  ui.closeModal('welcome');
  ui.setStatus({ mode: modeBadge() });
  if (S.mode === 'mouse') {
    ui.toast(tr('Écrivez à la souris, au stylet ou au doigt sur écran tactile. Réglages → Mode pour la caméra.'), { emo: '🖱️', ms: 5000 });
    return;
  }
  if (!(await startCam())) return;
  if (S.mode === 'wall') {
    if (!S.wall) {
      openPreview();
      ui.toast(tr('Placez la webcam face à l’image projetée, puis Réglages → Calibration automatique'), { emo: '🎯', ms: 7000 });
    }
  } else {
    openPreview();
    ui.toast(tr('Le rectangle bleu de l’aperçu est votre zone d’écriture'), { emo: '🖐️', ms: 5000 });
  }
});

// ------------------------------------------------------------------ files
async function importFlow(file) {
  if (!file) return;
  showLoading(tr('Ouverture du fichier…'));
  try {
    const r = await importFile(file, cache, (i, n) => showLoading(tr('Import du PDF : page {i} / {n}', { i, n })));
    model.insertPages(r.pages);
    await cache.ensure(model.pages, model.current);
    board.renderAll();
    const msg = r.total > r.kept ? tr('{k} pages importées (sur {n})', { k: r.kept, n: r.total }) : r.pages.length > 1 ? tr('{n} pages importées', { n: r.pages.length }) : tr('Page importée');
    ui.toast(tr('{msg} — écrivez dessus !', { msg }), { emo: '📄', kind: 'good', ms: 3500 });
  } catch (e) {
    console.warn(e);
    ui.toast(tr('Impossible d’ouvrir ce fichier : {e}', { e: (e && e.message) || e }), { emo: '⚠️', kind: 'bad', ms: 6000 });
  } finally {
    hideLoading();
  }
}

async function newBoard() {
  model.load({ version: 1, current: 0, pages: [newPage('white')] });
  for (const id of [...board.images.keys()]) {
    const b = board.images.get(id);
    if (b && b.close) b.close();
    board.images.delete(id);
  }
  cache.order = [];
  await autosave.flush();
  pruneImages([]).catch(() => {});
  ui.toast(tr('Nouveau tableau'), { emo: '✨' });
}

// ------------------------------------------------------------------ diagnostic report
function diagnosticText() {
  const track = video.srcObject && video.srcObject.getVideoTracks ? video.srcObject.getVideoTracks()[0] : null;
  const keys = ['mode', 'resolution', 'smoothing', 'delegate', 'wallPen', 'mirror', 'zoneSize', 'cameraId', 'sound', 'lang'];
  const settings = {};
  for (const k of keys) if (S[k] !== undefined) settings[k] = k === 'cameraId' ? (S[k] ? 'choisie' : 'par défaut') : S[k];
  return diag.report({
    version: VERSION,
    date: new Date().toISOString().slice(0, 16).replace('T', ' '),
    ua: navigator.userAgent,
    screen: { w: innerWidth, h: innerHeight, dpr: window.devicePixelRatio || 1, full: !!document.fullscreenElement },
    mode: S.mode,
    camera: app.camOn ? (track && track.label) || 'oui' : 'éteinte',
    frame: app.camOn ? `${app.fw} x ${app.fh}` : '—',
    delegate: tracker.delegate,
    trackerFps: tracker.fps,
    settings,
    wall: S.mode === 'wall' || S.wall ? S.wall : null,
  });
}

function saveDiagnostic() {
  const text = diagnosticText();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  a.download = `handboard-diagnostic_${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}.txt`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  ui.toast(tr('Rapport enregistré (dossier Téléchargements) : envoyez-le pour régler le tableau. Il ne contient que des nombres, aucune image.'), { emo: '📋', kind: 'good', ms: 6000 });
}

$('#fileMenu').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-file]');
  if (!b) return;
  ui.closeFlyouts();
  const f = b.dataset.file;
  if (f === 'courses') {
    openCourses();
  } else if (f === 'import') {
    if (app.handClick) ui.toast(tr('Pour choisir un fichier, cliquez avec la souris (ou glissez le fichier sur le tableau)'), { emo: '🖱️', ms: 4500 });
    $('#fileInput').click();
  } else if (f === 'png') {
    try {
      await exportPNG(model, cache);
      ui.toast(tr('Page enregistrée en PNG (dossier Téléchargements)'), { emo: '💾', kind: 'good', ms: 3500 });
    } catch (err) {
      ui.toast(tr('Enregistrement impossible : {e}', { e: err.message }), { emo: '⚠️', kind: 'bad' });
    }
  } else if (f === 'pdf') {
    showLoading(tr('Création du PDF…'));
    try {
      await exportPDF(model, cache, (i, n) => showLoading(tr('Création du PDF : page {i} / {n}', { i, n })));
      ui.toast(tr('Tableau enregistré en PDF (dossier Téléchargements)'), { emo: '💾', kind: 'good', ms: 3500 });
    } catch (err) {
      ui.toast(tr('Enregistrement impossible : {e}', { e: err.message }), { emo: '⚠️', kind: 'bad' });
    } finally {
      hideLoading();
    }
  } else if (f === 'video') {
    toggleRecording();
  } else if (f === 'diag') {
    saveDiagnostic();
  } else if (f === 'new') {
    const now = performance.now();
    if (app.newAsked && now - app.newAsked < 5000) {
      app.newAsked = 0;
      newBoard();
    } else {
      app.newAsked = now;
      ui.toast(tr('Tout le tableau sera effacé. Choisissez encore « Nouveau tableau » pour confirmer.'), { emo: '⚠️', ms: 5000 });
    }
  }
});

// ------------------------------------------------------------------ the teacher's courses
// The launcher serves the downloaded course folder under /cours/ (GitHub Pages: two folders up).
// They open in this window, so a hand pinch works (a new window would need a mouse click); the
// board is saved and comes back with the course pages' "Tableau" button. The hand stays on.
async function courseHome() {
  const tries = ['/cours/'];
  if (/\/interactive_projector\/app\//.test(location.pathname)) tries.push(new URL('../../index.html', location.href).pathname);
  for (const u of tries) {
    try {
      const r = await fetch(u, { method: 'HEAD', cache: 'no-store' });
      if (r.ok) return u;
    } catch {
      /* offline file or no server: try the next one */
    }
  }
  return null;
}

async function openCourses() {
  const u = await courseHome();
  if (!u) {
    ui.toast(tr('Cours introuvables : lancez Hand Board depuis le dossier des cours téléchargé (celui qui contient « lectures »).'), { emo: '📚', kind: 'bad', ms: 7000 });
    return;
  }
  try {
    if (app.camOn) sessionStorage.setItem('pagehand.on', '1');
  } catch {
    /* private mode */
  }
  await autosave.flush();
  location.href = u;
}

// ------------------------------------------------------------------ filming the lesson (board only)
const two = (n) => String(n).padStart(2, '0');
async function toggleRecording() {
  if (recorder.on) return stopRecording();
  try {
    const { sound } = await recorder.start({ mic: !TEST });
    $('#recBadge').classList.remove('hidden');
    $('[data-file="video"] span').textContent = tr('Arrêter le film');
    ui.toast(sound ? tr('Le film de la leçon commence : le tableau et votre voix (jamais la caméra)') : tr('Le film de la leçon commence : le tableau, sans le son (micro non autorisé)'), { emo: '🎬', kind: 'good', ms: 4500 });
  } catch (err) {
    ui.toast(tr('Ce navigateur ne peut pas filmer le tableau'), { emo: '⚠️', kind: 'bad' });
  }
  return undefined;
}

async function stopRecording() {
  const ms = recorder.elapsed();
  const blob = await recorder.stop();
  $('#recBadge').classList.add('hidden');
  $('[data-file="video"] span').textContent = tr('Filmer la leçon (vidéo)');
  if (!blob || !blob.size) return;
  const d = new Date();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `lecon-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}h${two(d.getMinutes())}.webm`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  app.lastVideo = { size: blob.size, ms, type: blob.type };
  ui.toast(tr('Film enregistré ({m} min {s} s) dans Téléchargements', { m: Math.floor(ms / 60000), s: Math.floor(ms / 1000) % 60 }), { emo: '🎬', kind: 'good', ms: 4500 });
}
$('#recStop').addEventListener('click', () => stopRecording());

// ------------------------------------------------------------------ zoom badge, Ctrl + wheel
board.on((ev) => {
  if (ev.kind === 'zoom') {
    $('#zoomBadge').classList.toggle('hidden', ev.k <= 1.001);
    $('#zoomText').textContent = `${Math.round(ev.k * 100)} %`;
  } else if (ev.kind === 'beautify') play('done');
  else if (ev.kind === 'handwriting') {
    play('done');
    // the first times, say what happened and how to go back
    if ((app.inkToasts = (app.inkToasts || 0) + 1) <= 3) ui.toast(tr('Écriture nette : « {t} » — 👎 pour garder l’écriture à la main', { t: ev.text }), { emo: '✍️', ms: 3500 });
  }
});
// "Écriture nette" with the mouse or a stylus: the page clock
setInterval(() => board.settleInk(performance.now(), 'pointer'), 200);
$('#zoomBadge').addEventListener('click', () => board.resetZoom());
window.addEventListener('wheel', (e) => {
  if (!e.ctrlKey || !board.view) return;
  e.preventDefault();
  board.zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY);
}, { passive: false });

$('#fileInput').addEventListener('change', () => {
  const f = $('#fileInput').files[0];
  $('#fileInput').value = '';
  importFlow(f);
});

window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  const f = e.dataTransfer && e.dataTransfer.files[0];
  if (f) importFlow(f);
});

// ------------------------------------------------------------------ toolbar and bar
$('#tools').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tool]');
  if (!b) return;
  const tool = b.dataset.tool;
  setTool(tool);
  if (tool === 'shape') ui.toggleFlyout($('#shapeMenu'), b);
  else ui.closeFlyouts();
});
$('#sizeBtn').addEventListener('click', () => {
  board.sizeIndex = (board.sizeIndex + 1) % 3;
  ui.updateToolbar(board);
  ui.toast(tr('Épaisseur : {s}', { s: tr(board.size.name) }), { key: 'tool', ms: 1000 });
});
$('#shapeMenu').addEventListener('click', (e) => {
  const b = e.target.closest('[data-shape]');
  if (!b) return;
  board.shapeKind = b.dataset.shape;
  setTool('shape');
  ui.closeFlyouts();
});
$('#bgMenu').addEventListener('click', (e) => {
  const b = e.target.closest('[data-bg]');
  if (!b) return;
  model.setBackground(b.dataset.bg);
  ui.closeFlyouts();
  refreshUI();
});
$('#bar').addEventListener('click', (e) => {
  const b = e.target.closest('[data-action]');
  if (b) doAction(b.dataset.action);
});
$('#status').addEventListener('click', () => togglePreview());
$('#bannerCancel').addEventListener('click', () => (app.bannerCancelFn ? app.bannerCancelFn() : endZoneSetup()));
$('#bannerAction').addEventListener('click', () => app.bannerAction && app.bannerAction.fn());

for (const b of $$('.modal [data-close]')) b.addEventListener('click', () => ui.closeModal(b.closest('.modal').id));
for (const m of $$('.modal')) {
  m.addEventListener('click', (e) => {
    if (e.target === m && m.id !== 'welcome') ui.closeModal(m.id);
  });
}
$('#help .tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]');
  if (b) ui.renderHelp(b.dataset.tab);
});

ui.buildSwatches((i) => setColor(i));
ui.buildCalcPanel((k) => calcKey(k));
$('[data-calc-close]').addEventListener('click', () => closeCalc());
$('#calcWrite').addEventListener('click', () => writeCalcToBoard());

// ------------------------------------------------------------------ the keyboard on the board
// Texte tool: pinch where the text goes, type it on the keyboard (hand, mouse or real keyboard).
const letters = () => (getLang() === 'ar' ? 'ar' : 'fr');
board.onText = (p) => {
  ui.closeFlyouts();
  if (kb.isOpen && kb.target && kb.target.kind === 'text') {
    kb.target.p = p; // a new pinch moves the text
    kb.changed();
    return;
  }
  kb.open({ kind: 'text', p, title: tr('Texte au tableau'), layout: letters() });
};
kb.onChange = (text, t) => {
  board.textPreview = t && t.kind === 'text' ? { p: t.p, text, color: board.color, size: 56 } : null;
};
kb.onClose = () => {
  board.textPreview = null;
};
kb.onSubmit = (text, t) => {
  board.textPreview = null;
  if (!t) return;
  if (t.kind === 'text') {
    if (text.trim()) {
      board.addText(t.p, text);
      play('done');
    }
  } else if (t.kind === 'plot') plotFunction(text);
};

function openKeyboard() {
  if (kb.isOpen) return kb.close();
  setTool('text');
  ui.toast(tr('Pincez sur la page à l’endroit du texte'), { emo: '⌨️', ms: 3000 });
  return undefined;
}

// ------------------------------------------------------------------ maths: ruler, protractor, compass, plots
function openPlot(text = app.lastPlot || '') {
  kb.open({ kind: 'plot', title: tr('Courbe : tapez une fonction de x'), prefix: 'y =', text, layout: 'num' });
}

// Draws y = f(x) on the "Repère" background, in the current colour, with its name.
function plotFunction(src) {
  if (!src.trim()) return;
  let f;
  try {
    f = compile(src);
  } catch (e) {
    ui.toast(tr(e.key || 'Expression mal écrite', e.vars), { emo: '⚠️', kind: 'bad', ms: 4500 });
    openPlot(src);
    return;
  }
  app.lastPlot = src;
  if (model.page.bg.type !== 'axes') model.setBackground('axes');
  const { ox, oy, unit } = AXES;
  const runs = sample(f, -ox / unit, (W - ox) / unit, -(H - oy) / unit, oy / unit, 900);
  const color = board.color === 'ink' ? '#2563eb' : board.color;
  const strokes = runs
    .map((r) => r.map(([x, y]) => [ox + x * unit, oy - y * unit]))
    .map((pts) => pts.filter((p) => p[1] > -60 && p[1] < H + 60))
    .filter((pts) => pts.length > 1)
    .map((pts) => ({ ...makeStroke(pts, { color, width: 5, tool: 'pen' }), plot: true }));
  if (!strokes.length) {
    ui.toast(tr('Aucun point de cette courbe n’est visible sur le repère'), { emo: '📈', ms: 4000 });
    return;
  }
  const n = model.page.objects.filter((o) => o.plotLabel).length;
  const name = src.trim().replace(/^\s*(y|f\s*\(\s*x\s*\))\s*=\s*/i, '');
  const label = { ...makeText(40, 60 + 58 * n, [{ text: 'y = ' + name, color }], { size: 44 }), plotLabel: true };
  model.commit(model.current, [...model.page.objects, ...strokes, label], 'plot');
  play('done');
  ui.toast(tr('Courbe tracée : y = {f}', { f: name }), { emo: '📈', kind: 'good' });
}

function toggleInstrument(name) {
  const on = instruments.toggle(name);
  if (on && ['eraser', 'laser', 'text', 'compass'].includes(board.tool)) setTool('pen');
  if (name === 'ruler') ui.toast(on ? tr('Règle posée : pincez-la pour la déplacer, pincez ⟳ pour la tourner. Un trait le long du bord est droit.') : tr('Règle rangée'), { emo: '📏', ms: on ? 5000 : 1500 });
  else ui.toast(on ? tr('Rapporteur posé : pincez-le pour le déplacer, pincez ⟳ pour le tourner') : tr('Rapporteur rangé'), { emo: '📐', ms: on ? 4500 : 1500 });
  refreshUI();
}

$('#mathBtn').addEventListener('click', () => ui.toggleFlyout($('#mathMenu'), $('#mathBtn')));
$('#mathMenu').addEventListener('click', (e) => {
  const b = e.target.closest('[data-math]');
  if (!b) return;
  ui.closeFlyouts();
  const m = b.dataset.math;
  if (m === 'ruler' || m === 'prot') toggleInstrument(m);
  else if (m === 'compass') {
    setTool('compass');
    ui.toast(tr('Compas : pincez au centre, écartez jusqu’au rayon, ouvrez la main'), { emo: '🧭', ms: 4500 });
  } else if (m === 'plot') openPlot();
  else if (m === 'axes') {
    model.setBackground('axes');
    refreshUI();
  }
});

// ------------------------------------------------------------------ keyboard
const CALC_KEYS = { Enter: '=', '=': '=', Backspace: '⌫', Delete: 'C', c: 'C', C: 'C', '+': '+', '-': '−', '*': '×', x: '×', '/': '÷', ',': ',', '.': ',' };

function escape() {
  if (kb.isOpen) return kb.close();
  if (app.zoneSetup) return endZoneSetup();
  if (!$('#calib').classList.contains('hidden') && !app.calibrating) {
    $('#calib').classList.add('hidden');
    return undefined;
  }
  const open = $$('.modal').filter((m) => !m.classList.contains('hidden') && m.id !== 'welcome');
  if (open.length) return open.forEach((m) => m.classList.add('hidden'));
  if (!$('#wheel').classList.contains('hidden')) return ui.closeWheel();
  if ($$('.flyout').some((f) => !f.classList.contains('hidden'))) return ui.closeFlyouts();
  if (app.calcOpen) return closeCalc();
  return undefined;
}

window.addEventListener('keydown', (e) => {
  if (e.target.matches && e.target.matches('input, textarea, select')) {
    if (e.key === 'Escape') escape();
    return;
  }
  const k = e.key;
  if (k === 'Escape') {
    escape();
    return;
  }
  // the board keyboard is open: the real keyboard types into it too
  if (kb.isOpen && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (k === 'Enter') kb.press('⏎');
    else if (k === 'Backspace') kb.backspace();
    else if (k.length === 1) kb.type(k);
    else return;
    e.preventDefault();
    return;
  }
  if (e.ctrlKey || e.metaKey) {
    const l = k.toLowerCase();
    if (l === 'z') doAction(e.shiftKey ? 'redo' : 'undo');
    else if (l === 'y') doAction('redo');
    else if (l === 's') $('[data-file="pdf"]').click();
    else return;
    e.preventDefault();
    return;
  }
  if (app.calcOpen) {
    if (/^[0-9]$/.test(k)) return calcKey(k);
    if (k in CALC_KEYS) {
      e.preventDefault();
      return calcKey(CALC_KEYS[k]);
    }
  }
  if (ui.anyModalOpen()) return undefined;
  switch (k.toLowerCase()) {
    case 'p': return setTool('pen');
    case 'h': return setTool('highlighter');
    case 'e': return setTool('eraser');
    case 's': return setTool('shape');
    case 't': return setTool('text');
    case 'l': return setTool('laser');
    case 'm': return ui.toggleFlyout($('#mathMenu'), $('#mathBtn'));
    case 'k': return openKeyboard();
    case 'w': return $('#sizeBtn').click();
    case 'arrowright': case 'pagedown': return nextPage();
    case 'arrowleft': case 'pageup': return prevPage();
    case 'n': return doAction('addPage');
    case 'c': return toggleCalc();
    case 'v': return togglePreview();
    case 'f': return toggleFullscreen();
    case '?': case 'f1':
      e.preventDefault();
      return openHelp();
    default:
      if (/^[1-8]$/.test(k)) return setColor(Number(k) - 1);
  }
  return undefined;
});

// ------------------------------------------------------------------ board events, layout, render loop
model.on((ev) => {
  if ((ev.kind === 'page' || ev.kind === 'pages') && board.zk > 1) board.resetZoom();
  if (ev.kind === 'page' || ev.kind === 'pages' || ev.kind === 'bg') {
    cache.ensure(model.pages, model.current).then((loaded) => {
      if (loaded) board.renderAll();
    });
  }
  refreshUI();
});

window.addEventListener('resize', () => {
  board.layout();
  cursorView.resize();
  cursorView2.resize();
  setMapping();
});
document.addEventListener('fullscreenchange', () => ui.updateFullscreenButton());

function renderLoop(now) {
  board.renderLive(now);
  const sz = board.size;
  const s = board.view ? board.view.s : 1;
  const c = app.cursor;
  // while writing, the ring sits on the predicted end of the line
  cursorView.draw(c && c.state === 'draw' && c.tip ? { ...c, x: c.tip[0], y: c.tip[1] } : c, {
    tool: board.tool,
    color: board.displayColor(),
    penPx: (board.tool === 'highlighter' ? sz.highlighter : sz.pen) * s,
    eraserPx: sz.eraser * s,
    calcOpen: app.calcOpen,
  });
  if (S.twoHands === 'writers') {
    const c2 = app.out2 ? app.out2.cursor : null;
    cursorView2.draw(c2 && c2.state === 'draw' && c2.tip ? { ...c2, x: c2.tip[0], y: c2.tip[1] } : c2, {
      tool: 'pen', color: board.color2, penPx: sz.pen * s, eraserPx: 0, calcOpen: false,
    });
  }
  if (recorder.on) {
    recorder.frame(c);
    const sec = Math.floor(recorder.elapsed() / 1000);
    const txt = `${two(Math.floor(sec / 60))}:${two(sec % 60)}`;
    if ($('#recTime').textContent !== txt) $('#recTime').textContent = txt;
  }
  requestAnimationFrame(renderLoop);
}

// ------------------------------------------------------------------ start
async function restore() {
  try {
    const doc = await loadDoc();
    if (doc && model.load(doc)) {
      await cache.ensure(model.pages, model.current);
      board.renderAll();
      pruneImages(imageIds(model.toJSON())).catch(() => {});
    }
  } catch (e) {
    console.warn('restore', e);
  }
}

async function start() {
  ui.fillIcons();
  board.layout();
  setTool('pen');
  setMapping();
  unlockOnFirstGesture();
  ui.updateFullscreenButton();
  refreshUI();
  requestAnimationFrame(renderLoop);
  ui.setStatus({ dot: 'off', text: tr('Caméra éteinte'), mode: S.mode ? modeBadge() : '' });
  if ((!TEST || params.has('keep')) && !params.has('fresh')) await restore();
  if (TEST) {
    exposeTestHook();
    if (!params.has('camera')) return;
  }
  if (!S.mode) ui.openModal('welcome');
  else if (S.mode !== 'mouse') {
    const ok = await startCam();
    if (ok && S.mode === 'wall' && !app.mapper) ui.toast(tr('Mode Mur : Réglages → Calibration automatique'), { emo: '🎯', ms: 6000 });
  }
}

// ------------------------------------------------------------------ test hook (?test=1)
function snapshot() {
  return {
    cursor: app.cursor,
    tool: board.tool,
    colorIndex: board.colorIndex,
    page: model.current,
    pages: model.pages.length,
    objects: model.page.objects.map((o) => ({ type: o.type, n: o.pts ? o.pts.length : 0, box: o.box, color: o.color, runs: o.runs })),
    calc: { expr: calc.expression(), result: calc.result ? calc.result.text : null, error: calc.error },
    calcOpen: app.calcOpen,
    wheelOpen: !$('#wheel').classList.contains('hidden'),
    modal: ui.anyModalOpen(),
    status: $('#statusText').textContent,
    camOn: app.camOn,
    delegate: tracker.delegate,
    zone: app.zone,
  };
}

function exposeTestHook() {
  window.handboard = {
    model, board, engine, engine2, calc, tracker, settings: S, app, diag, diagnosticText, tr, missingKeys,
    kb, instruments, recorder, plotFunction, openPlot, writeTable, exoStart, exoStop, toggleRecording, stopRecording, changeSetting,
    feed(t, hands) {
      const out = processHands(t, hands);
      const last = engine.rawHist.items[engine.rawHist.items.length - 1];
      diag.frame({ t, ms: 12, m: out.active ? out.active.m : null, raw: out.active && last ? last.p : null, palm: out.active ? out.active.m.palm : null, events: out.events });
      return snapshot();
    },
    // simulated camera of fw x fh pixels (gesture tests without a webcam)
    fakeCamera(fw, fh, mode = 'air') {
      app.camOn = true;
      app.fw = fw;
      app.fh = fh;
      S.mode = mode;
      setMapping();
      return app.zone;
    },
    doAction, openCalc, closeCalc, calcKey, setTool, setColor, writeCalcToBoard, openHelp, openSettings,
    startCam, stopCam, togglePreview, snapshot, calibrateWall, manualCorners, startZoneSetup, endZoneSetup, openWheel,
    hit: (x, y) => {
      const t = hitTarget(x, y);
      return t ? (t.id || t.dataset.action || t.dataset.tool || t.dataset.key || t.className || t.tagName) : null;
    },
  };
}

start();
