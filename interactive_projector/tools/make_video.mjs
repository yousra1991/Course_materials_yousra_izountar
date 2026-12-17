// Builds the French tutorial video docs/video/Tutoriel-HandBoard.mp4 (1280x720, silent, captions).
//   node tools/make_video.mjs [chapter numbers, e.g. 3 4]   (all chapters by default)
// The real app is filmed in Chromium (CDP screencast frames, then ffmpeg) while synthetic hands
// (app/js/synth.js) drive it in real time, as in the manual screenshots. Each step has a caption,
// and an inset shows the hand as the camera sees it, with the name of the gesture.
// The Mode Mur chapter uses the simulated wall camera of tools/make_manual.mjs.
// Needs Playwright + Chromium and ffmpeg. No camera frames of a real person are used.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { startServer } from './serve.mjs';
import { rgbaToY4m } from './y4m.mjs';
import { wallScene } from './make_manual.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'app');
const OUT = path.join(ROOT, 'docs', 'video');
const TMP = path.join(OUT, '.tmp');
const FRAMES = path.join(TMP, 'frames');
const PORT = 8900 + Math.floor(Math.random() * 50);
const VIEW = { width: 1280, height: 720 };
const DSF = 1.5; // sharper text (the screencast frames stay 1280 x 720)
const FPS = 30;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// The e2e driver, in real time: one hand frame every 33 ms, and the inset follows the hands.
const DRIVER = fs
  .readFileSync(path.join(ROOT, 'tests/e2e/driver.js'), 'utf8')
  .replace('export async function drive', 'window.drive = async function drive')
  .replace('snap = hb.feed(t, hands);', 'snap = hb.feed(t, hands); window.__tut && window.__tut.hands(hands, s); await new Promise((r) => setTimeout(r, 33));');

// ------------------------------------------------------------------ recorder (CDP screencast)
// Frames arrive when the page changes; each one lasts until the next one (or until a cut).
class Recorder {
  constructor() {
    this.items = []; // {file, t} or {cut: t}
    this.n = 0;
    this.on = false;
  }
  async attach(page) {
    if (this.cdp) await this.stop();
    this.page = page;
    this.cdp = await page.context().newCDPSession(page);
    this.cdp.on('Page.screencastFrame', async (f) => {
      this.cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
      if (!this.on) return;
      const file = path.join(FRAMES, `f${String(this.n++).padStart(6, '0')}.jpg`);
      fs.writeFileSync(file, Buffer.from(f.data, 'base64'));
      this.items.push({ file, t: f.metadata.timestamp });
    });
  }
  async start() {
    if (this.on) return;
    this.on = true;
    await this.cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: VIEW.width * DSF, maxHeight: VIEW.height * DSF, everyNthFrame: 1 });
    await wait(150);
  }
  async stop() {
    if (!this.on) return;
    await wait(120);
    this.on = false;
    this.items.push({ cut: Date.now() / 1000 });
    await this.cdp.send('Page.stopScreencast').catch(() => {});
  }
  // ffconcat list: the screencast timestamps are wall-clock seconds
  write(file) {
    const lines = ['ffconcat version 1.0'];
    let total = 0;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (it.cut) continue;
      const next = this.items[i + 1];
      const end = next ? next.t ?? next.cut : it.t + 1;
      const d = Math.max(0.001, Math.min(30, end - it.t));
      lines.push(`file '${it.file}'`, `duration ${d.toFixed(4)}`);
      total += d;
    }
    // the concat demuxer ignores the last duration: repeat the last frame
    const last = [...this.items].reverse().find((x) => x.file);
    lines.push(`file '${last.file}'`);
    fs.writeFileSync(file, lines.join('\n') + '\n');
    return total;
  }
}
const rec = new Recorder();

// ------------------------------------------------------------------ overlay (captions, hand inset, title cards)
function overlay() {
  if (window.__tut) return;
  const css = `
  #tutCap{position:fixed;left:50%;bottom:86px;transform:translateX(-50%);max-width:880px;z-index:99990;pointer-events:none;
    background:rgba(15,23,42,.9);color:#fff;border-radius:16px;padding:12px 22px 14px;font:500 21px/1.35 system-ui,'Segoe UI',sans-serif;
    box-shadow:0 10px 30px rgba(0,0,0,.35);opacity:0;transition:opacity .35s;text-align:center;border:1px solid rgba(255,255,255,.12)}
  #tutCap.on{opacity:1}
  #tutCap.top{bottom:auto;top:18px}
  #tutCap.left{left:28%;max-width:640px}
  #tutHand.left{right:auto;left:96px;top:230px}
  #tutCap .k{display:block;font:700 13px/1.2 system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#7dd3fc;margin-bottom:5px}
  #tutCap b{color:#fde68a}
  #tutHand{position:fixed;right:18px;top:64px;width:250px;z-index:99991;pointer-events:none;background:rgba(15,23,42,.92);
    border-radius:14px;padding:8px 8px 10px;color:#fff;font:600 15px/1.2 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.3);
    opacity:0;transition:opacity .3s;border:1px solid rgba(255,255,255,.12)}
  #tutHand.on{opacity:1}
  #tutHand .t{font:600 11px/1 system-ui,sans-serif;color:#94a3b8;letter-spacing:.06em;text-transform:uppercase;margin:2px 4px 6px}
  #tutHand canvas{display:block;width:234px;height:132px;border-radius:8px;background:#1e293b}
  #tutHand .g{margin:8px 4px 0;font-size:17px;min-height:21px}
  #tutCard{position:fixed;inset:0;z-index:99995;pointer-events:none;display:flex;flex-direction:column;align-items:center;justify-content:center;
    background:radial-gradient(1200px 700px at 30% 20%,#1d4ed8 0%,#0f172a 60%);color:#fff;opacity:0;transition:opacity .45s;text-align:center;
    font-family:system-ui,'Segoe UI',sans-serif}
  #tutCard.on{opacity:1}
  #tutCard .n{font:800 22px/1 system-ui,sans-serif;color:#7dd3fc;letter-spacing:.14em;text-transform:uppercase;margin-bottom:18px}
  #tutCard h1{font:800 64px/1.1 system-ui,sans-serif;margin:0 40px}
  #tutCard p{font:400 26px/1.45 system-ui,sans-serif;color:#cbd5e1;margin:22px 120px 0;max-width:1000px}
  #tutCard ul{list-style:none;padding:0;margin:26px 0 0;font:400 24px/1.5 system-ui,sans-serif;color:#e2e8f0;text-align:left}
  #tutCard li{margin:7px 0}
  #tutCard li span{display:inline-block;width:44px}
  #tutCard kbd{background:#334155;border-radius:6px;padding:1px 9px;font:600 20px system-ui,sans-serif;border:1px solid #475569}
  .tutRing{position:fixed;z-index:99989;pointer-events:none;border:4px solid #facc15;border-radius:12px;box-shadow:0 0 0 6px rgba(250,204,21,.25);
    animation:tutPulse 1s ease-in-out infinite}
  @keyframes tutPulse{50%{box-shadow:0 0 0 12px rgba(250,204,21,.08)}}`;
  const st = document.createElement('style');
  st.textContent = css;
  document.head.appendChild(st);
  const cap = Object.assign(document.createElement('div'), { id: 'tutCap' });
  const hand = Object.assign(document.createElement('div'), { id: 'tutHand' });
  hand.innerHTML = '<div class="t">Votre main vue par la caméra</div><canvas width="468" height="264"></canvas><div class="g"></div>';
  const card = Object.assign(document.createElement('div'), { id: 'tutCard' });
  document.body.append(cap, hand, card);
  const cv = hand.querySelector('canvas');
  const g = cv.getContext('2d');
  const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]];
  const NAMES = {
    OPEN: '✋ Main ouverte', PINCH_OPEN: '🖐️ Doigts presque pincés', PINCH: '🤏 Pincé : le stylo écrit', FIST: '✊ Poing : pause',
    POINT: '☝️ Index tendu', TWO: '✌️ Deux doigts', THREE: '🤟 Trois doigts', FOUR: '🖐️ Quatre doigts', THUMB_UP: '👍 Pouce en haut',
    THUMB_DOWN: '👎 Pouce en bas', OK: '👌 Le OK', HORNS: '🤘 Les cornes', SHAKA: '🤙 Le téléphone', L: 'L', ILY: '🤟',
  };
  let label = null;
  window.__tut = {
    caption(k, html) {
      if (!html) return cap.classList.remove('on');
      cap.innerHTML = (k ? `<span class="k">${k}</span>` : '') + html;
      cap.classList.add('on');
    },
    card(html) {
      if (!html) return card.classList.remove('on');
      card.innerHTML = html;
      card.classList.add('on');
    },
    label(t) {
      label = t;
    },
    layout({ cap: where = 'bottom', hand: side = 'right' } = {}) {
      cap.classList.toggle('top', where === 'top');
      cap.classList.toggle('left', where === 'left');
      hand.classList.toggle('left', side === 'left');
    },
    showHand(on) {
      hand.classList.toggle('on', on);
      if (!on) g.clearRect(0, 0, cv.width, cv.height);
    },
    hands(hands, step) {
      hand.classList.add('on');
      const hb = window.handboard;
      const mirror = hb.settings.mode !== 'wall' && hb.settings.mirror;
      const [W, H] = [1280, 720];
      // the part of the camera picture shown: the writing zone (Mode Air), or around the hand (Mode Mur)
      const z = hb.settings.mode === 'wall' ? null : hb.app.zone;
      let v;
      if (z) {
        // about 4 hand sizes wide, following the hand inside the zone (16:9)
        const c = hands[0] ? hands[0].image[9] : [z.x + z.w / 2, z.y + z.h / 2];
        const w = Math.min(z.w * 1.1, 400);
        const h = (w * 9) / 16;
        const x0 = z.x - z.w * 0.05;
        const y0 = z.y - z.h * 0.05;
        v = { x: Math.min(x0 + z.w * 1.1 - w, Math.max(x0, c[0] - w / 2)), y: Math.min(y0 + z.h * 1.1 - h, Math.max(y0, c[1] - h / 2)), w, h };
      } else {
        const c = hands[0] ? hands[0].image[9] : [W / 2, H / 2];
        v = { x: Math.min(W - 400, Math.max(0, c[0] - 200)), y: Math.min(H - 225, Math.max(0, c[1] - 112)), w: 400, h: 225 };
      }
      const k = cv.width / v.w;
      const X = (x) => (mirror ? v.x + v.w - x : x - v.x) * k;
      const Y = (y) => (y - v.y) * k;
      g.clearRect(0, 0, cv.width, cv.height);
      if (z) {
        g.strokeStyle = 'rgba(96,165,250,.55)';
        g.lineWidth = 3;
        g.setLineDash([10, 8]);
        g.strokeRect(Math.min(X(z.x), X(z.x + z.w)), Y(z.y), z.w * k, z.h * k);
        g.setLineDash([]);
      }
      hands.forEach((h, j) => {
        const P = h.image.map((p) => [X(p[0]), Y(p[1])]);
        g.lineCap = 'round';
        g.strokeStyle = j ? '#f9a8d4' : '#7dd3fc';
        g.lineWidth = 6;
        for (const [a, b] of BONES) {
          g.beginPath();
          g.moveTo(P[a][0], P[a][1]);
          g.lineTo(P[b][0], P[b][1]);
          g.stroke();
        }
        for (const [i, p] of P.entries()) {
          g.fillStyle = i === 4 || i === 8 ? '#facc15' : '#fff';
          g.beginPath();
          g.arc(p[0], p[1], i === 4 || i === 8 ? 8 : 5, 0, 7);
          g.fill();
        }
      });
      const names = [step.pose, step.pose2].filter(Boolean).map((p) => NAMES[p] || p);
      hand.querySelector('.g').textContent = label || (names.length === 2 && step.pose === step.pose2 ? `${names[0]} ×2` : names.join(' + ')) || '— aucune main —';
    },
    ring(sel, pad = 6) {
      this.unring();
      for (const el of document.querySelectorAll(sel)) {
        const r = el.getBoundingClientRect();
        const d = Object.assign(document.createElement('div'), { className: 'tutRing' });
        Object.assign(d.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + 2 * pad - 8}px`, height: `${r.height + 2 * pad - 8}px` });
        document.body.appendChild(d);
      }
    },
    unring() {
      document.querySelectorAll('.tutRing').forEach((d) => d.remove());
    },
  };
}

// ------------------------------------------------------------------ helpers
let page = null;
let browser = null;

async function open(query = '', { camera = null } = {}) {
  if (!browser || camera !== browser.camera) {
    if (browser) await browser.close();
    const args = camera ? ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${camera}`] : [];
    browser = await chromium.launch({ args });
    browser.camera = camera;
    const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: DSF, locale: 'fr-FR' });
    // full screen (Mode Mur calibration) would change the recorded picture: the page stays as it is
    await ctx.addInitScript(() => {
      Element.prototype.requestFullscreen = () => Promise.resolve();
    });
    page = await ctx.newPage();
    page.errors = [];
    page.on('pageerror', (e) => page.errors.push(e.message));
    await rec.attach(page);
  } else await rec.stop();
  await page.goto(`http://127.0.0.1:${PORT}/?test=1&fresh=1${query}`);
  await page.waitForFunction(() => window.handboard);
  await page.addScriptTag({ content: DRIVER });
  await page.evaluate(overlay);
  await page.evaluate(() => document.getElementById('welcome').classList.add('hidden'));
  if (!camera) await page.evaluate(() => window.handboard.fakeCamera(1280, 720, 'air'));
  return page;
}

const ev = (fn, ...a) => page.evaluate(fn, ...a);
let allowWheel = false;
// drives the hands; a colour wheel opened by accident (a hover read as three fingers) stops the build
async function drive(steps) {
  const s = await page.evaluate((st) => window.drive(st), steps);
  if (s.wheelOpen && !allowWheel) throw new Error('the colour wheel opened by accident');
  return s;
}
const hb = (code) => page.evaluate(`window.handboard.${code}`);
const toScreen = (x, y) => page.evaluate(([x, y]) => window.handboard.board.toScreen(x, y), [x, y]);
const center = (sel) => page.evaluate((s) => {
  const r = document.querySelector(s).getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
}, sel);
const layout = (o) => ev((o) => window.__tut.layout(o), o);
const label = (t) => ev((t) => window.__tut.label(t), t);

// A caption for `ms` (reading time: about 14 characters a second, at least 2.6 s).
async function say(k, html, ms) {
  await ev(([k, h]) => window.__tut.caption(k, h), [k, html]);
  const plain = html.replace(/<[^>]+>/g, '');
  await wait(ms ?? Math.max(2600, plain.length * 70));
}
const unsay = () => ev(() => window.__tut.caption(null));

// A title card over the page; the recording starts on it (no page loading on screen).
async function card(html, ms = 4200) {
  await ev((h) => window.__tut.card(h), html);
  await wait(500);
  await rec.start();
  await wait(ms);
  await ev(() => window.__tut.card(null));
  await wait(500);
}

let cursorAt = [640, 420];
// moves the open hand (cursor) to a point or element
async function moveTo(target, { pose = 'OPEN', ms = 700, hold = 250 } = {}) {
  const to = typeof target === 'string' ? await center(target) : target;
  await drive([{ pose, from: cursorAt, to, ms }, { pose, at: to, ms: hold }]);
  cursorAt = to;
}
// a short pinch on an element: a click
async function pinchOn(target, opts = {}) {
  await moveTo(target, opts);
  await drive([{ pose: 'PINCH_OPEN', at: cursorAt, ms: 200 }, { pose: 'PINCH', at: cursorAt, ms: 200 }, { pose: 'PINCH_OPEN', at: cursorAt, ms: 150 }, { pose: 'OPEN', at: cursorAt, ms: 250 }]);
}
// a gesture held still (undo, redo, eraser, colours...)
async function hold(pose, ms = 1300, at = cursorAt) {
  await drive([{ pose: 'OPEN', at, ms: 250 }, { pose, at, ms }, { pose: 'OPEN', at, ms: 300 }]);
}
async function noHand(ms = 400) {
  await drive([{ at: cursorAt, ms }]);
}

// A stroke written by hand along board points (the real gesture engine draws it).
async function write(boardPts, { speed = 520 } = {}) {
  const pts = await page.evaluate((bp) => bp.map((p) => window.handboard.board.toScreen(p[0], p[1])), boardPts);
  const steps = [{ pose: 'OPEN', from: cursorAt, to: pts[0], ms: 450 }, { pose: 'PINCH_OPEN', at: pts[0], ms: 200 }, { pose: 'PINCH', at: pts[0], ms: 120 }];
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    steps.push({ pose: 'PINCH', from: pts[i - 1], to: pts[i], ms: Math.max(33, (d / speed) * 1000) });
  }
  steps.push({ pose: 'PINCH', at: pts.at(-1), ms: 100 }, { pose: 'PINCH_OPEN', at: pts.at(-1), ms: 150 }, { pose: 'OPEN', at: pts.at(-1), ms: 150 });
  await drive(steps);
  cursorAt = pts.at(-1);
}
const arc = (cx, cy, rx, ry, a0, a1, n = 40) => Array.from({ length: n + 1 }, (_, i) => {
  const a = a0 + ((a1 - a0) * i) / n;
  return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
});
const wobble = (pts, amp = 1.6) => pts.map((p, i) => [p[0], p[1] + amp * Math.sin(i * 0.9)]);
const line = (a, b, n = 12) => Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
const poly = (...pts) => pts.slice(1).flatMap((p, i) => line(pts[i], p, 10).slice(i ? 1 : 0));

// Handwritten digits and letters (single strokes in a 0.6 x 1 box, y down).
const GLYPHS = {
  1: [[[0.12, 0.24], [0.4, 0.0], [0.4, 1.0]]],
  2: [[[0.04, 0.25], [0.14, 0.07], [0.32, 0.0], [0.5, 0.08], [0.56, 0.26], [0.47, 0.46], [0.25, 0.7], [0.02, 1.0], [0.62, 1.0]]],
  4: [[[0.44, 0.0], [0.0, 0.66], [0.64, 0.66]], [[0.47, 0.34], [0.47, 1.0]]],
  5: [[[0.56, 0.0], [0.13, 0.0], [0.08, 0.43], [0.27, 0.36], [0.46, 0.42], [0.58, 0.6], [0.55, 0.83], [0.4, 0.98], [0.2, 1.0], [0.03, 0.9]]],
  7: [[[0.0, 0.03], [0.6, 0.03], [0.22, 1.0]]],
  8: [[[0.52, 0.14], [0.32, 0.0], [0.1, 0.08], [0.08, 0.29], [0.3, 0.45], [0.52, 0.6], [0.57, 0.83], [0.4, 1.0], [0.17, 1.0], [0.03, 0.83], [0.09, 0.6], [0.3, 0.45], [0.49, 0.31], [0.54, 0.16]]],
  9: [[[0.56, 0.22], [0.42, 0.04], [0.22, 0.0], [0.06, 0.12], [0.05, 0.33], [0.2, 0.47], [0.42, 0.45], [0.56, 0.3], [0.56, 0.22], [0.55, 0.55], [0.46, 0.85], [0.28, 1.0], [0.06, 0.93]]],
  '+': [[[0.3, 0.3], [0.3, 0.9]], [[0.02, 0.6], [0.58, 0.6]]],
  '=': [[[0.04, 0.45], [0.56, 0.45]], [[0.04, 0.75], [0.56, 0.75]]],
};
async function writeText(text, x, baseline, h = 60) {
  let cx = x;
  for (const ch of text) {
    if (ch !== ' ') for (const st of GLYPHS[ch]) await write(st.map(([u, v]) => [cx + u * h, baseline - h + v * h]), { speed: 480 });
    cx += h * 0.8;
  }
}

// ------------------------------------------------------------------ chapters
const CH = {};
const step = (n) => `<div class="n">Étape ${n}</div>`;
const ring = (sel, pad) => ev(([s, p]) => window.__tut.ring(s, p), [sel, pad]);
const unring = () => ev(() => window.__tut.unring());
const tap = async (sel) => pinchOn(sel, { ms: 600 });
const snap = () => ev(() => window.handboard.snapshot());
function check(ok, what) {
  if (!ok) throw new Error(`the video shows something that did not happen: ${what}`);
}

CH[1] = async () => {
  await open();
  await card(`<div class="n">Tutoriel</div><h1>Hand Board</h1><p>Un tableau interactif piloté <b>par la main seule</b> : une webcam et un PC suffisent.<br>Ce tutoriel montre chaque geste, pas à pas.</p>`, 5200);
  await card(`${step(1)}<h1>Lancer l’application</h1><ul>
    <li><span>🪟</span>Windows : double-cliquez <b>HandBoard.exe</b></li>
    <li><span>🛡️</span>Si Windows le bloque : <b>HandBoard-secours.bat</b></li>
    <li><span>🍎</span>Mac / Linux : <b>handboard.sh</b></li>
    <li><span>🌐</span>Le tableau s’ouvre dans le navigateur, <b>sans Internet</b></li></ul>`, 7500);
  await ev(() => document.getElementById('welcome').classList.remove('hidden'));
  await wait(300);
  await say('Premier lancement', 'Au premier lancement, l’écran d’accueil s’affiche : <b>autorisez la caméra</b>. Les images restent dans le PC : rien n’est enregistré ni envoyé.', 6500);
  await ev(() => document.getElementById('welcome').classList.add('hidden'));
  await say('Le tableau', 'À gauche, les <b>outils</b> et les <b>couleurs</b>. En bas, la <b>barre</b> : annuler, pages, calculatrice, fond, fichier, caméra, aide, réglages.', 6000);
  await ring('#tools', 4);
  await wait(1800);
  await ring('#bar', 4);
  await wait(2000);
  await ring('#status', 4);
  await say('L’état', 'En haut à droite, l’<b>état</b> : il dit si la main est vue et quel mode est actif.', 3800);
  await unring();
  await unsay();
  await rec.stop();
};

CH[2] = async () => {
  await open();
  await card(`${step(2)}<h1>Les réglages</h1><p>Bouton <b>Réglages</b> ⚙️ en bas à droite. On les choisit une fois : ils sont gardés.</p>`);
  await say('Cliquer un bouton', 'Visez le bouton avec la main (il s’entoure de bleu), puis faites un <b>pincement court</b> : c’est un clic.', 1200);
  await pinchOn('[data-action="settings"]');
  await wait(600);
  check(await page.isVisible('#settings'), 'settings open');
  await ev(() => window.__tut.showHand(false));
  const row = async (i, k, html, ms) => {
    await ev((i) => document.querySelector(`#settingsBody .set:nth-of-type(${i})`).scrollIntoView({ block: 'center' }), i);
    await wait(350);
    await ring(`#settingsBody .set:nth-of-type(${i})`, 4);
    await say(k, html, ms);
  };
  await row(1, 'Mode', '<b>🖐️ Mode Air</b> : la webcam vous regarde et vous écrivez dans l’air. C’est le plus simple, et le bon mode pour écrire <b>assis devant le PC</b>.', 6500);
  await row(1, 'Mode', '<b>🧱 Mode Mur</b> : la webcam regarde l’image projetée et vous écrivez <b>sur le mur</b>, comme sur un TBI. Il demande une calibration (étape 10).', 6500);
  await row(4, 'Zone d’écriture (Mode Air)', 'Le rectangle de la caméra où la main travaille. <b>Petite</b> : petits gestes. <b>Grande</b> : plus précis. Ou <b>Définir avec la main</b>.', 6500);
  await row(7, 'Curseur', '<b>Très stable</b> : idéal pour écrire, un peu plus lent. <b>Réactif</b> : suit la main plus vite.', 5000);
  await row(8, 'Calcul de la main', 'Si le tableau est lent sur votre PC, choisissez <b>Processeur</b> au lieu de Carte graphique.', 5000);
  await row(9, 'Options', '<b>✨ Formes nettes</b> redresse les cercles, rectangles et triangles dessinés à main levée. <b>🔊 Sons</b> : un petit son à chaque action.', 6000);
  await row(10, 'Deux mains', '<b>🔍 Zoom</b> avec deux mains, <b>👥 À deux</b> pour que deux élèves écrivent ensemble, ou <b>✋ 1 main</b>.', 5500);
  await unring();
  await unsay();
  await page.keyboard.press('Escape');
  await wait(600);
  await rec.stop();
};

CH[3] = async () => {
  await open();
  await card(`${step(3)}<h1>Écrire avec la main</h1><p>Le curseur suit la main. On écrit en <b>pinçant</b> le pouce et l’index.</p>`);
  await say('Le curseur', 'Montrez la main à la caméra : le <b>curseur</b> suit le milieu de la main. L’encadré en haut à droite montre la main vue par la caméra.', 1500);
  await moveTo([420, 300], { ms: 1100 });
  await moveTo([800, 380], { ms: 1100 });
  await moveTo([300, 220], { ms: 1100 });
  await say('Écrire', '<b>Pincez</b> le pouce et l’index : le trait suit la main. <b>Ouvrez</b> les doigts pour lever le stylo.', 800);
  await writeText('12 + 7 = ', 160, 250, 80);
  await say('Choisir une couleur', 'Pour changer de couleur : visez une <b>pastille</b> et pincez.', 400);
  await tap('#swatches [data-color="1"]');
  check((await snap()).colorIndex === 1, 'red chosen');
  await writeText('19', 700, 250, 80);
  await say('L’épaisseur', 'Le bouton <b>Épaisseur</b> passe de fin à moyen puis épais à chaque pincement.', 400);
  await tap('#sizeBtn');
  await write(wobble(line([690, 290], [830, 290], 16), 2), { speed: 600 });
  await tap('#sizeBtn');
  await tap('#sizeBtn');
  await say('Lever la main', '✋ Rien ne s’écrit et rien ne s’efface <b>sans pincement</b> : vous pouvez parler avec les mains sans crainte.', 400);
  await moveTo([700, 520], { pose: 'OPEN', ms: 900 });
  await moveTo([360, 460], { pose: 'OPEN', ms: 900 });
  await moveTo([560, 380], { pose: 'TWO', ms: 700 });
  await wait(1200);
  await say('Pause', '<b>✊ Poing fermé</b> : le curseur s’arrête. Replacez la main sans rien écrire, puis rouvrez-la.', 300);
  await drive([{ pose: 'FIST', from: cursorAt, to: [900, 300], ms: 1400 }, { pose: 'FIST', at: [900, 300], ms: 600 }, { pose: 'OPEN', at: [900, 300], ms: 800 }]);
  await wait(2500);
  await unsay();
  await rec.stop();
};

CH[4] = async () => {
  await open();
  await card(`${step(4)}<h1>Annuler, gomme, couleurs</h1><p>Des gestes <b>tenus une seconde</b> : un cercle se remplit autour du curseur, l’action part quand il est plein.</p>`);
  await hb("setColor(2)");
  await write(wobble(arc(900, 220, 120, 70, -Math.PI / 2, Math.PI * 1.45, 40), 2), { speed: 700 });
  await writeText('25 + 8', 140, 250, 80);
  await moveTo([760, 470], { ms: 600 });
  await say('Annuler', '<b>👎 Pouce vers le bas</b>, tenu 1 seconde : annule le dernier trait. Gardez-le : il annule encore toutes les 0,6 s.', 800);
  let n = (await snap()).objects.length;
  await hold('THUMB_DOWN', 1300);
  check((await snap()).objects.length === n - 1, 'undo');
  await wait(1500);
  await say('Rétablir', '<b>👍 Pouce vers le haut</b>, tenu 1 seconde : le trait revient.', 800);
  await hold('THUMB_UP', 1300);
  check((await snap()).objects.length === n, 'redo');
  await wait(1500);
  await say('La gomme', '<b>✌️ Deux doigts</b> tenus 1 seconde, sans bouger : la <b>gomme</b>. Puis pincez et passez sur ce qu’il faut effacer.', 800);
  await hold('TWO', 1400);
  check((await snap()).tool === 'eraser', 'eraser');
  await wait(800);
  await write(line([760, 150], [1040, 300], 14), { speed: 420 });
  await write(line([1040, 160], [760, 300], 14), { speed: 420 });
  await wait(800);
  await say('Retour au stylo', 'Encore <b>✌️ deux doigts</b> tenus 1 seconde : retour au stylo.', 600);
  await hold('TWO', 1400);
  check((await snap()).tool === 'pen', 'pen again');
  await wait(1000);
  await say('La roue des couleurs', '<b>🤟 Trois doigts</b> tenus 1 seconde : la roue des couleurs s’ouvre. Visez une couleur et pincez.', 600);
  allowWheel = true;
  await hold('THREE', 1300);
  check((await snap()).wheelOpen, 'wheel open');
  await wait(600);
  await tap('#wheel [data-color="3"]');
  allowWheel = false;
  check((await snap()).colorIndex === 3, 'green chosen');
  await write(wobble(line([140, 300], [560, 300], 24), 3), { speed: 600 });
  await write([[600, 220], [625, 250], [672, 182]]);
  await wait(2000);
  await say('Aussi en bas', 'Les boutons <b>Annuler</b> et <b>Rétablir</b> de la barre font la même chose.', 3500);
  await unsay();
  await rec.stop();
};

CH[5] = async () => {
  await open();
  await card(`${step(5)}<h1>Formes nettes et texte</h1><p>Des figures propres à main levée, et un <b>clavier</b> sur le tableau.</p>`);
  await say('Formes nettes', 'Avec <b>✨ Formes nettes</b> (activé par défaut), un cercle, un rectangle ou un triangle dessiné à main levée est <b>redressé</b>.', 800);
  await hb('setColor(2)');
  await write(wobble(arc(300, 330, 150, 115, -Math.PI / 2, Math.PI * 1.5, 56), 6), { speed: 800 });
  await wait(900);
  await write(wobble(poly([560, 220], [920, 230], [915, 440], [565, 432], [560, 236]), 5), { speed: 800 });
  await wait(900);
  await write(wobble(poly([1040, 440], [1250, 225], [1460, 436], [1050, 444]), 5), { speed: 800 });
  await wait(1500);
  await say('Formes nettes', 'Un trait redressé par erreur ? <b>👎 Annuler</b> une fois rend le trait à main levée.', 4500);
  await layout({ cap: 'top' });
  await say('L’outil Texte', 'Outil <b>Texte</b> (T) : pincez à l’endroit voulu, un <b>clavier</b> s’ouvre sur le tableau.', 400);
  await tap('[data-tool="text"]');
  await tap(await toScreen(160, 640));
  await wait(500);
  check(await page.isVisible('#keyboard'), 'keyboard open');
  await say('Taper avec la main', 'Visez une touche et pincez. Le clavier du PC marche aussi.', 400);
  for (const k of ['F', 'i', 'g', 'u']) {
    const key = k === 'F' ? '⇧' : k;
    await tap(`#keyboard [data-key="${key}"]`);
    if (k === 'F') await tap('#keyboard [data-key="f"]');
  }
  await ev(() => window.handboard.kb.type('res : cercle, rectangle, triangle'));
  await wait(900);
  await say('Écrire le texte', 'Puis la touche <b>Écrire</b> : le texte se pose sur le tableau.', 400);
  await tap('#keyboard [data-key="⏎"]');
  await wait(2500);
  await unsay();
  await rec.stop();
};

CH[6] = async () => {
  await open();
  await card(`${step(6)}<h1>La calculatrice gestuelle</h1><p>On compte avec les doigts. Chaque opération a sa <b>couleur</b>.</p>`);
  await layout({ cap: 'left', hand: 'left' });
  await say('Ouvrir', '<b>🤙 Le téléphone</b> (pouce et petit doigt) tenu 1 seconde, ou le bouton <b>Calcul</b>.', 400);
  await moveTo([520, 420], { pose: 'OPEN', ms: 500 });
  await hold('SHAKA', 1300);
  check((await snap()).calcOpen !== false && (await page.isVisible('#calc')), 'calculator open');
  await say('Le principe', 'Montrez un chiffre ou un signe et <b>tenez-le ¾ de seconde</b> : il s’écrit quand le cercle est plein.', 4500);
  const P = [520, 420];
  const sign = async (k, html, pose, pose2 = null) => {
    await say(k, html, 200);
    await drive([{ pose, pose2, at: P, ms: 1000 }, { at: P, ms: 700 }]);
  };
  await sign('Le chiffre 1', '<b>☝️ Un doigt</b> : 1', 'POINT');
  await sign('Le chiffre 2', '<b>✌️ Deux doigts</b> : 2. Entre deux signes, <b>baissez la main</b>.', 'TWO');
  await sign('Addition', '<b>👍 Pouce en haut</b> : + (vert)', 'THUMB_UP');
  await sign('Le chiffre 7', '<b>Deux mains</b> : 5 + 2 doigts = 7', 'OPEN', 'TWO');
  await sign('Multiplication', '<b>🤘 Les cornes</b> : × (bleu)', 'HORNS');
  await sign('Le chiffre 3', '<b>🤟 Trois doigts</b> : 3', 'THREE');
  await sign('Résultat', '<b>👌 Le OK</b> : = (orange). × passe avant + : 12 + 7 × 3 = <b>33</b>.', 'OK');
  const s = await snap();
  check(s.calc.expr === '12 + 7 × 3' && s.calc.result === '33', `calculator ${s.calc.expr} = ${s.calc.result}`);
  await wait(2500);
  await say('Les autres signes', '<b>👎</b> − (rouge) · <b>🤙</b> ÷ (violet) · <b>✊</b> 0 · <b>🙌 deux mains ouvertes</b> : tout effacer. Le rappel est sous les touches.', 400);
  await ring('#calcLegend', 6);
  await wait(5500);
  await unring();
  await say('Au tableau', 'Le bouton <b>Écrire au tableau</b> recopie le calcul en couleurs sur la page.', 300);
  await tap('#calcWrite');
  await wait(800);
  await ring('#calcTable, #calcExoBtn', 4);
  await say('Pour la classe', 'Aussi : les <b>fractions</b>, la <b>table</b> d’un nombre au tableau, et des <b>exercices</b> à résoudre avec les doigts.', 5500);
  await unring();
  await page.keyboard.press('Escape');
  await wait(400);
  await moveTo([700, 600], { pose: 'OPEN', ms: 600 });
  await say('Résultat', 'Le calcul est sur la page : les nombres à l’encre, chaque signe dans sa couleur.', 4000);
  await unsay();
  await rec.stop();
};

CH[7] = async () => {
  await open();
  await card(`${step(7)}<h1>Les outils de maths</h1><p>Courbes, règle, rapporteur, compas et repère.</p>`);
  await say('Le menu Maths', 'L’outil <b>Maths</b> ouvre la règle, le rapporteur, le compas, la courbe <b>y = f(x)</b> et le repère.', 400);
  await tap('#mathBtn');
  await wait(400);
  await ring('#mathMenu', 4);
  await wait(3000);
  await unring();
  await say('Une courbe', '<b>Courbe</b> : tapez la fonction sur le clavier du tableau, puis <b>Écrire</b>.', 400);
  await tap('#mathMenu [data-math="plot"]');
  await wait(500);
  await ev(() => window.handboard.kb.type('x²-2'));
  await wait(800);
  await tap('#keyboard [data-key="⏎"]');
  await wait(1200);
  await hb('setColor(1)');
  await ev(() => window.handboard.plotFunction('2sin(x)'));
  await say('Le repère', 'La courbe se trace sur le <b>repère</b>, avec son nom. Une deuxième courbe prend la couleur choisie.', 5000);
  await say('La règle', '<b>La règle</b> : un trait tiré le long de son bord est droit. Pincez son corps pour la déplacer.', 400);
  await ev(() => window.handboard.model.addPage());
  await ev(() => {
    const h = window.handboard;
    h.instruments.toggle('ruler');
    Object.assign(h.instruments.ruler, { x: 260, y: 560, angle: -0.12 });
  });
  await hb('setColor(2)');
  const a = [380, 560 - 0.12 * 120 - 4];
  await write([[a[0], a[1]], [560, a[1] - 26], [760, a[1] - 46], [900, a[1] - 66]].map(([x, y], i) => [x, y + (i % 2 ? 7 : -5)]), { speed: 500 });
  await wait(1200);
  await say('Le compas', '<b>Le compas</b> : pincez au centre, tirez jusqu’au rayon, relâchez.', 400);
  await ev(() => window.handboard.instruments.toggle('ruler'));
  await hb("setTool('compass')");
  await hb('setColor(4)');
  await write([[1120, 360], [1200, 330], [1300, 360]], { speed: 300 });
  await hb("setTool('pen')");
  await wait(1000);
  await say('Le rapporteur', '<b>Le rapporteur</b> se place et se tourne de la même façon.', 400);
  await ev(() => {
    const h = window.handboard;
    h.instruments.toggle('prot');
    Object.assign(h.instruments.prot, { x: 640, y: 330, angle: 0 });
  });
  await wait(3500);
  await unsay();
  await rec.stop();
};

CH[8] = async () => {
  await open();
  await card(`${step(8)}<h1>Pages, fonds et fichiers</h1><p>Plusieurs pages, des fonds de cahier, et vos <b>PDF</b> à annoter.</p>`);
  await hb('setColor(2)');
  await writeText('1', 200, 260, 90);
  await say('Nouvelle page', 'Le bouton <b>Nouvelle</b> ajoute une page.', 300);
  await tap('[data-action="addPage"]');
  check((await snap()).pages === 2, 'page added');
  await writeText('2', 200, 260, 90);
  await say('Changer de page', '<b>✌️ Deux doigts et un geste rapide vers la droite</b> : page précédente. Vers la gauche : page suivante.', 1500);
  await drive([{ pose: 'TWO', at: [300, 420], ms: 300 }, { pose: 'TWO', from: [300, 420], to: [900, 430], ms: 230 }, { pose: 'TWO', at: [900, 430], ms: 300 }, { pose: 'OPEN', at: [900, 430], ms: 300 }]);
  cursorAt = [900, 430];
  check((await snap()).page === 0, 'previous page');
  await wait(1500);
  await drive([{ pose: 'TWO', at: [900, 420], ms: 300 }, { pose: 'TWO', from: [900, 420], to: [300, 430], ms: 230 }, { pose: 'TWO', at: [300, 430], ms: 300 }, { pose: 'OPEN', at: [300, 430], ms: 300 }]);
  cursorAt = [300, 430];
  check((await snap()).page === 1, 'next page');
  await wait(1500);
  await say('Le fond', 'Le bouton <b>Fond</b> : blanc, quadrillage, Seyès, points, noir, vert craie ou repère.', 300);
  await tap('[data-action="backgrounds"]');
  await wait(600);
  await tap('#bgMenu [data-bg="seyes"]');
  await wait(1500);
  await say('Le menu Fichier', '<b>Fichier</b> : ouvrir un PDF ou une image, enregistrer la page (PNG) ou tout le tableau (<b>PDF</b>), filmer la leçon.', 300);
  await tap('[data-action="file"]');
  await ring('#fileMenu', 4);
  await wait(4500);
  await unring();
  await tap('[data-action="file"]');
  // a PDF worksheet, opened and corrected by hand
  const pdf = await ev(() => {
    const { jsPDF } = window.jspdf;
    const d = new jsPDF({ orientation: 'landscape', unit: 'pt', format: [960, 540] });
    d.setFillColor(37, 99, 235);
    d.rect(0, 0, 960, 70, 'F');
    d.setTextColor(255, 255, 255);
    d.setFont('helvetica', 'bold');
    d.setFontSize(30);
    d.text('TD 3  -  Calcul mental', 40, 46);
    d.setTextColor(17, 24, 39);
    d.setFontSize(22);
    d.text('Exercice 1. Calculez de tête :', 40, 120);
    d.setFont('helvetica', 'normal');
    ['a)  38 + 47 = ......', 'b)  92 - 35 = ......', 'c)  7 × 12 = ......', 'd)  144 ÷ 12 = ......'].forEach((r, i) => d.text(r, 70, 170 + i * 44));
    return Array.from(new Uint8Array(d.output('arraybuffer')));
  });
  await say('Annoter un PDF', 'Ouvrez un PDF : chaque page devient une page du tableau. Écrivez dessus comme sur une feuille.', 300);
  await page.setInputFiles('#fileInput', { name: 'TD3-calcul-mental.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf) });
  await page.waitForFunction(() => window.handboard.model.page.bg.type === 'image', null, { timeout: 20000 });
  await wait(1200);
  await hb('setColor(1)');
  await writeText('85', 350, 280, 50);
  await writeText('57', 338, 354, 50);
  await writeText('84', 322, 427, 50);
  await writeText('12', 360, 500, 50);
  await hb('setColor(3)');
  for (const y of [268, 342, 415, 488]) await write([[560, y - 10], [578, y + 12], [610, y - 32]], { speed: 600 });
  await say('Enregistrer', 'Pour garder le cours : <b>Fichier → Enregistrer tout (PDF)</b>. Le tableau est aussi gardé tout seul dans le navigateur.', 6000);
  await unsay();
  await rec.stop();
};

CH[9] = async () => {
  await open();
  await card(`${step(9)}<h1>Deux mains et vidéo</h1><p>Zoomer avec deux mains, écrire à deux, et <b>filmer la leçon</b>.</p>`);
  await hb('setColor(2)');
  await writeText('7 + 5 = 12', 560, 470, 70);
  await say('Zoomer', 'Réglage <b>Deux mains : Zoom</b>. Pincez avec les <b>deux mains</b> et écartez-les : la page grandit. Rien ne s’écrit.', 300);
  await drive([
    { pose: 'PINCH_OPEN', pose2: 'PINCH_OPEN', at: [760, 400], at2: [520, 400], ms: 600 },
    { pose: 'PINCH', pose2: 'PINCH', at: [760, 400], at2: [520, 400], ms: 250 },
    { pose: 'PINCH', pose2: 'PINCH', from: [760, 400], to: [960, 400], from2: [520, 400], to2: [330, 400], ms: 1200 },
    { pose: 'PINCH_OPEN', pose2: 'PINCH_OPEN', at: [960, 400], at2: [330, 400], ms: 500 },
  ]);
  cursorAt = [960, 400];
  check((await ev(() => window.handboard.board.zk)) > 1.2, 'zoomed');
  await wait(1500);
  await say('Revenir', 'Le badge du zoom, en haut : pincez-le pour revenir à 100 %.', 300);
  await tap('#zoomBadge');
  await wait(1200);
  await say('Écrire à deux', 'Réglage <b>Deux mains : À deux</b>. Deux élèves écrivent en même temps, chacun dans sa couleur.', 300);
  await ev(() => {
    window.handboard.changeSetting('beautify', 'false');
    window.handboard.changeSetting('twoHands', 'writers');
  });
  const A = (i) => [260 + i * 22, 250 + 60 * Math.sin(i * 0.5)];
  const B = (i) => [760 + i * 22, 250 + 60 * Math.cos(i * 0.5)];
  const two = [{ pose: 'PINCH_OPEN', pose2: 'PINCH_OPEN', at: A(0), at2: B(0), ms: 600 }, { pose: 'PINCH', pose2: 'PINCH', at: A(0), at2: B(0), ms: 150 }];
  for (let i = 1; i <= 16; i++) two.push({ pose: 'PINCH', pose2: 'PINCH', from: A(i - 1), to: A(i), from2: B(i - 1), to2: B(i), ms: 90 });
  two.push({ pose: 'PINCH_OPEN', pose2: 'PINCH_OPEN', at: A(16), at2: B(16), ms: 800 });
  await drive(two);
  cursorAt = A(16);
  await wait(1500);
  await ev(() => window.handboard.changeSetting('twoHands', 'zoom'));
  await say('Filmer la leçon', '<b>Fichier → Filmer la leçon</b> : le tableau est filmé (vidéo WebM) pour les absents. Le badge rouge montre la durée.', 300);
  await tap('[data-action="file"]');
  await tap('[data-file="video"]');
  await wait(800);
  await ring('#recBadge', 6);
  await hb('setColor(4)');
  await write(wobble(line([200, 640], [700, 640], 20), 3), { speed: 500 });
  await wait(2500);
  await unring();
  await say('Arrêter', 'Pincez <b>■</b> sur le badge pour arrêter : la vidéo est enregistrée dans le PC.', 300);
  await tap('#recStop');
  await wait(2500);
  await unsay();
  await rec.stop();
};

CH[10] = async () => {
  // A: the simulated webcam of a projected image on a whiteboard
  const wall = wallScene();
  const cam = path.join(TMP, 'mur.y4m');
  fs.writeFileSync(cam, rgbaToY4m(wall.rgba, 1280, 720, 4));
  await open('&camera=1&mode=wall&delegate=CPU', { camera: cam });
  await page.waitForFunction(() => window.handboard.app.camOn && window.handboard.app.fw > 0, null, { timeout: 40000 });
  await card(`${step(10)}<h1>Le Mode Mur</h1><p>Écrire <b>sur l’image projetée</b>, comme sur un TBI. La webcam regarde le mur.</p>`, 4500);
  await card(`<div class="n">Installation</div><h1>Placer la webcam</h1><ul>
    <li><span>📷</span>Près du projecteur, tournée vers l’image projetée</li>
    <li><span>🖼️</span>L’image doit être <b>entière</b> dans l’aperçu caméra</li>
    <li><span>📏</span>La main travaille <b>contre le mur</b>, loin de la caméra</li>
    <li><span>⛶</span>Plein écran (touche <b>F</b>) avant de calibrer</li></ul>`, 8000);
  await page.evaluate(() => window.handboard.togglePreview());
  await wait(900);
  await say('L’aperçu caméra', 'Bouton <b>Caméra</b> : l’aperçu montre ce que voit la webcam. Ici, le tableau projeté sur le mur.', 5500);
  await page.evaluate(() => window.handboard.togglePreview());
  await say('Calibration automatique', 'Réglages → <b>🎯 Calibrer</b> : 20 points blancs s’affichent pendant 15 s. Ne passez pas devant.', 300);
  page.evaluate(() => window.handboard.calibrateWall()).catch(() => {});
  await wait(5500);
  await page.waitForFunction(() => document.querySelector('#calibButtons [data-c="retry"]'), null, { timeout: 30000 });
  await say('Si elle échoue', 'Si la caméra ne voit pas bien les points (comme ici), le <b>plan B</b> : les <b>4 coins à la souris</b>.', 5000);
  await page.click('#calibButtons [data-c="corners"]');
  await wait(800);
  const box = await ev(() => {
    const W = innerWidth;
    const H = innerHeight;
    const v = document.getElementById('video');
    const k = Math.min((W * 0.62) / v.videoWidth, (H * 0.62) / v.videoHeight);
    return { x: (W - v.videoWidth * k) / 2, y: (H - v.videoHeight * k) / 2 - H * 0.04, k };
  });
  await layout({ cap: 'top' });
  await say('4 coins', 'Cliquez dans l’image les <b>4 points de couleur</b> des coins, dans l’ordre demandé.', 2500);
  for (const m of wall.marks) {
    const x = box.x + m[0] * box.k;
    const y = box.y + m[1] * box.k;
    await page.mouse.move(x, y, { steps: 18 });
    await wait(300);
    await page.mouse.click(x, y);
    await wait(900);
  }
  await wait(600);
  await say('Affiner au doigt', 'Dernière étape : <b>affiner au doigt</b>. Posez l’index sur 5 cibles : le trait tombe exactement sous le doigt.', 6500);
  await page.click('#calibButtons [data-c="skipTune"]').catch(() => {});
  await wait(500);
  await rec.stop();

  // B: writing on the wall (a calibrated camera; the synthetic hand points on the projected image)
  await browser.close();
  browser = null;
  await open();
  await ev(() => {
    const h = window.handboard;
    h.settings.wall = { v: 2, H: [[1 / 1280, 0, 0], [0, 1 / 720, 0], [0, 0, 1]], dist: null, fix: [1, 0, 0, 0, 1, 0], fingerRms: 0.001, quad: null, frame: { w: 1280, h: 720 }, rms: 0.002, used: 20, date: Date.now() };
    h.fakeCamera(1280, 720, 'wall');
  });
  await ev(() => window.__tut.card('<div class="n">Mode Mur</div><h1>Écrire sur le mur</h1><p><b>☝️ Index tendu</b> (les autres doigts pliés) : il écrit. <b>✋ Main ouverte</b> : le stylo se lève.</p>'));
  await wait(500);
  await rec.start();
  await wait(4500);
  await ev(() => window.__tut.card(null));
  await wait(500);
  await hb('setColor(2)');
  await say('Écrire', '<b>☝️ Index tendu</b> : le trait suit le bout du doigt. <b>✋ Main ouverte</b> pour lever.', 300);
  const pts = (await Promise.all(wobble(arc(400, 400, 180, 130, Math.PI, Math.PI * 3, 50), 2).map(([x, y]) => toScreen(x, y))));
  const steps = [{ pose: 'OPEN', from: [640, 600], to: pts[0], ms: 700 }, { pose: 'POINT', at: pts[0], ms: 250 }];
  for (let i = 1; i < pts.length; i++) steps.push({ pose: 'POINT', from: pts[i - 1], to: pts[i], ms: 45 });
  steps.push({ pose: 'POINT', at: pts.at(-1), ms: 150 }, { pose: 'OPEN', at: pts.at(-1), ms: 500 });
  await drive(steps);
  const s2 = [];
  const q = await Promise.all([[760, 300], [1000, 520], [1240, 300]].map(([x, y]) => toScreen(x, y)));
  s2.push({ pose: 'OPEN', from: pts.at(-1), to: q[0], ms: 700 }, { pose: 'POINT', at: q[0], ms: 250 });
  s2.push({ pose: 'POINT', from: q[0], to: q[1], ms: 700 }, { pose: 'POINT', from: q[1], to: q[2], ms: 700 }, { pose: 'POINT', at: q[2], ms: 150 }, { pose: 'OPEN', at: q[2], ms: 500 });
  await drive(s2);
  check((await snap()).objects.length >= 2, 'wall strokes');
  await say('Cliquer', 'En Mode Mur, <b>pointer un bouton</b> avec l’index le clique.', 300);
  await drive([{ pose: 'OPEN', from: q[2], to: '[data-tool="highlighter"]', ms: 900 }, { pose: 'POINT', at: '[data-tool="highlighter"]', ms: 500 }, { pose: 'OPEN', at: '[data-tool="highlighter"]', ms: 400 }]);
  check((await snap()).tool === 'highlighter', 'wall click');
  await wait(1500);
  await say('Main trop près ?', 'Si la main est <b>trop près de la caméra</b>, le curseur tremble et un message le dit. Pour écrire <b>assis devant la webcam</b>, passez en <b>Mode Air</b>.', 7500);
  await say('Si la webcam bouge', 'Si la webcam ou le projecteur bouge, <b>refaites la calibration</b>.', 4000);
  await unsay();
  await rec.stop();
};

CH[11] = async () => {
  await open();
  await card(`<div class="n">Conseils</div><h1>Pour un cours sans souci</h1><ul>
    <li><span>💡</span>Une pièce éclairée, pas de soleil en face de la caméra</li>
    <li><span>🧍</span>Mode Air : à 1–2 m de la webcam, la main à hauteur de poitrine</li>
    <li><span>🐢</span>Tableau lent ? Réglages → Calcul de la main → <b>Processeur</b></li>
    <li><span>❓</span>Le rappel des gestes : bouton <b>Gestes</b> (touche <kbd>?</kbd>)</li>
    <li><span>📘</span>Tout est détaillé dans le <b>manuel PDF</b> (français et arabe)</li></ul>`, 10000);
  await card(`<div class="n">Hand Board</div><h1>Bon cours !</h1><p>Une webcam, un PC, et la main.</p>`, 4500);
  await rec.stop();
};

// ------------------------------------------------------------------ main
async function main() {
  const only = process.argv.slice(2).map(Number).filter(Boolean);
  fs.rmSync(TMP, { recursive: true, force: true });
  fs.mkdirSync(FRAMES, { recursive: true });
  const server = await startServer(PORT, APP);
  try {
    for (const n of Object.keys(CH).map(Number)) {
      if (only.length && !only.includes(n)) continue;
      const t0 = Date.now();
      await CH[n]();
      console.log(`chapter ${n}: ${((Date.now() - t0) / 1000).toFixed(1)} s, ${rec.n} frames so far`);
      if (page.errors.length) console.log('  page errors:', page.errors);
    }
  } finally {
    await rec.stop().catch(() => {});
    if (browser) await browser.close();
    server.close();
  }
  const list = path.join(TMP, 'list.txt');
  const secs = rec.write(list);
  const out = path.join(OUT, only.length ? `test-${only.join('-')}.mp4` : 'Tutoriel-HandBoard.mp4');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-vf', `fps=${FPS},format=yuv420p`,
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '22', '-tune', 'stillimage', '-movflags', '+faststart', out], { stdio: 'inherit' });
  console.log(`written ${path.relative(ROOT, out)}: ${secs.toFixed(0)} s, ${(fs.statSync(out).size / 1e6).toFixed(1)} MB`);
  if (!only.length) fs.rmSync(TMP, { recursive: true, force: true });
}

await main();
