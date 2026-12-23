// Builds the user manuals: French (docs/manuel/Manuel-HandBoard.pdf, from manuel.html, pictures in
// img/) and Arabic (Manuel-HandBoard-AR.pdf, from manuel-ar.html, pictures of the Arabic interface
// in img-ar/). Both share manuel.css.
//   node tools/make_manual.mjs [all|shots|pdf] [all|fr|ar]
//   all = screenshots of the real app, then the PDF; shots or pdf alone; both languages by default.
// The Arabic PDF needs a font with Arabic letters (Linux: apt-get install fonts-noto-core).
// The screenshots come from the real page, driven by synthetic hands (tests/e2e/driver.js) and by
// Chromium's fake webcam: a real hand photo (tests/fixtures/photos) and a simulated camera view of
// a projected image on a wall (made below). Needs Playwright + Chromium.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { startServer } from './serve.mjs';
import { makeY4m, rgbaToY4m } from './y4m.mjs';
import { homography, applyH } from '../app/js/homography.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'app');
const OUT = path.join(ROOT, 'docs', 'manuel');
// set for each language by setLang()
let LANG = 'fr';
let IMG = path.join(OUT, 'img');
const LANGS = {
  fr: { img: 'img', html: 'manuel.html', pdf: 'Manuel-HandBoard.pdf', locale: 'fr-FR', query: '', kicker: /CHAPITRE(\d+)(?!\d)/ },
  // pdftotext may give the digits before or after the Arabic word
  ar: { img: 'img-ar', html: 'manuel-ar.html', pdf: 'Manuel-HandBoard-AR.pdf', locale: 'ar-DZ', query: '&lang=ar', kicker: /(?:الفصل(\d+)(?!\d)|(?<!\d)(\d+)الفصل)/ },
};
function setLang(l) {
  LANG = l;
  IMG = path.join(OUT, LANGS[l].img);
}
// texts written on the board in the screenshots
const BOARD_AR = {
  'Révision : les 4 opérations': 'مراجعة: العمليات الأربع',
  'Sur la droite des nombres': 'على مستقيم الأعداد',
  'À main levée': 'باليد',
  'Formes nettes': 'الأشكال المرتبة',
  'Bonjour à tous': 'مرحباً بالجميع',
  'Le triangle ABC': 'المثلث ABC',
};
const bt = (s) => (LANG === 'ar' ? BOARD_AR[s] : s);
const TMP = path.join(OUT, '.tmp');
const PORT = 8840 + Math.floor(Math.random() * 50);
const VIEW = { width: 1366, height: 768 }; // the most common laptop / projector size
const DSF = 1.5;
const DRIVER = fs.readFileSync(path.join(ROOT, 'tests/e2e/driver.js'), 'utf8').replace('export async function drive', 'window.drive = async function drive');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ helpers
async function openPage(browser, query, { dsf = DSF } = {}) {
  const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: dsf, locale: LANGS[LANG].locale });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/TensorFlow Lite/.test(m.text()) && page.errors.push(m.text()));
  await page.goto(`http://127.0.0.1:${PORT}/?test=1${query}${LANGS[LANG].query}`);
  await page.waitForFunction(() => window.handboard);
  await page.addScriptTag({ content: DRIVER });
  return page;
}

const drive = (page, steps) => page.evaluate((s) => window.drive(s), steps);

// Removes toasts (unless kept) and waits for the next paint.
async function settle(page, { keepToasts = false, ms = 250 } = {}) {
  if (!keepToasts) await page.evaluate(() => (document.getElementById('toast').innerHTML = ''));
  await page.waitForTimeout(ms);
}

async function shot(page, name, opts = {}) {
  const file = path.join(IMG, name);
  const { el, pad = 0, clip, quality = 84 } = opts;
  if (el) {
    const b = await page.locator(el).boundingBox();
    const c = { x: Math.max(0, b.x - pad), y: Math.max(0, b.y - pad), width: b.width + 2 * pad, height: b.height + 2 * pad };
    c.width = Math.min(c.width, VIEW.width - c.x);
    c.height = Math.min(c.height, VIEW.height - c.y);
    await page.screenshot({ path: file, type: 'jpeg', quality, clip: c });
  } else await page.screenshot({ path: file, type: 'jpeg', quality, clip });
  console.log('  ', name);
}

// A pen stroke written by the hand along a path of board points (the real gesture engine draws it).
async function handStroke(page, boardPts, { speed = 650 } = {}) {
  const pts = await page.evaluate((bp) => bp.map((p) => window.handboard.board.toScreen(p[0], p[1])), boardPts);
  const last = await page.evaluate(() => {
    const c = window.handboard.app.cursor;
    return c && c.visible ? [c.x, c.y] : null;
  });
  const steps = [];
  if (last) steps.push({ pose: 'PINCH_OPEN', from: last, to: pts[0], ms: 260 });
  steps.push({ pose: 'PINCH_OPEN', at: pts[0], ms: 260 }, { pose: 'PINCH', at: pts[0], ms: 100 });
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    steps.push({ pose: 'PINCH', from: pts[i - 1], to: pts[i], ms: Math.max(33, (d / speed) * 1000) });
  }
  steps.push({ pose: 'PINCH', at: pts[pts.length - 1], ms: 120 });
  return { steps, end: pts[pts.length - 1] };
}

async function writeByHand(page, boardPts, opts) {
  const { steps, end } = await handStroke(page, boardPts, opts);
  steps.push({ pose: 'PINCH_OPEN', at: end, ms: 260 });
  return drive(page, steps);
}

// Smooth curves in board units.
const arc = (cx, cy, rx, ry, a0, a1, n = 40) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
  });
const wobble = (pts, amp = 1.6) => pts.map((p, i) => [p[0], p[1] + amp * Math.sin(i * 0.9)]);
const line = (a, b, n = 12) => Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);

// Colour calculation as the calculator writes it on the board (numbers in ink, signs in colour).
async function addCalc(page, x, y, expr, size = 58) {
  await page.evaluate(
    async ([x, y, expr, size]) => {
      const { makeText } = await import('/js/boardmodel.js');
      const { OPS, EQUALS_COLOR } = await import('/js/calc.js');
      const runs = [];
      const parts = expr.split(' ');
      let afterEq = false;
      for (const p of parts) {
        if (p === '=') {
          runs.push({ text: ' = ', color: EQUALS_COLOR });
          afterEq = true;
        } else if (OPS[p]) runs.push({ text: ` ${p} `, color: OPS[p].color });
        else runs.push({ text: p, color: afterEq ? EQUALS_COLOR : 'ink' });
      }
      window.handboard.model.add({ ...makeText(x, y, runs, { size }), calc: true });
    },
    [x, y, expr, size],
  );
}

async function addText(page, x, y, runs, size) {
  await page.evaluate(
    async ([x, y, runs, size]) => {
      const { makeText } = await import('/js/boardmodel.js');
      window.handboard.model.add(makeText(x, y, runs, { size }));
    },
    [x, y, runs, size],
  );
}

async function addShape(page, kind, a, b, color, width = 5) {
  await page.evaluate(
    async ([kind, a, b, color, width]) => {
      const { makeShape } = await import('/js/boardmodel.js');
      window.handboard.model.add(makeShape(kind, a, b, { color, width }));
    },
    [kind, a, b, color, width],
  );
}

// ------------------------------------------------------------------ simulated wall camera (Mode Mur)
// 1280x720 view of a whiteboard on a wall with the projected "4 corners" screen of the app on it,
// slightly in perspective, as a webcam placed next to the projector sees it.
export const WALL_QUAD = [[236, 112], [1050, 130], [1074, 596], [214, 578]]; // projected screen corners (camera px)
const MARK = 0.045;
const MARK_COLORS = [[239, 68, 68], [34, 197, 94], [59, 130, 246], [234, 179, 8]];

export function wallScene(W = 1280, H = 720) {
  const toCam = homography([[0, 0], [1, 0], [1, 1], [0, 1]], WALL_QUAD);
  const toScr = homography(WALL_QUAD, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  const rx = 23 / VIEW.width; // mark radius as on a 1366 x 768 screen
  const ry = 23 / VIEW.height;
  // the camera picture shown in the middle of the screen during the 4-corner step
  const k = Math.min((VIEW.width * 0.62) / W, (VIEW.height * 0.62) / H);
  const box = { x: (VIEW.width - W * k) / 2 / VIEW.width, y: ((VIEW.height - H * k) / 2 - VIEW.height * 0.04) / VIEW.height, w: (W * k) / VIEW.width, h: (H * k) / VIEW.height };
  const render = (inner) => {
    const px = Buffer.alloc(W * H * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        // wall, then the whiteboard with its frame
        const g = 1 - 0.1 * (y / H);
        let c = [208 * g, 203 * g, 194 * g];
        if (x > 150 && x < 1140 && y > 60 && y < 660) c = [150, 152, 158];
        if (x > 160 && x < 1130 && y > 70 && y < 650) c = [232, 234, 236];
        const [u, v] = applyH(toScr, [x, y]);
        if (u >= 0 && u <= 1 && v >= 0 && v <= 1) {
          // projected black is a dark grey on a whiteboard; the centre is a bit brighter
          const hot = 1 + 0.12 * Math.exp(-((u - 0.5) ** 2 + (v - 0.45) ** 2) * 6);
          c = [46 * hot, 49 * hot, 56 * hot];
          for (let m = 0; m < 4; m++) {
            const mu = m === 1 || m === 2 ? 1 - MARK : MARK;
            const mv = m >= 2 ? 1 - MARK : MARK;
            if (((u - mu) / rx) ** 2 + ((v - mv) / ry) ** 2 <= 1) c = MARK_COLORS[m].map((q) => q * 0.9 + 20);
          }
          if (inner && u > box.x && u < box.x + box.w && v > box.y && v < box.y + box.h) {
            const sx = Math.min(W - 1, Math.max(0, Math.round(((u - box.x) / box.w) * (W - 1))));
            const sy = Math.min(H - 1, Math.max(0, Math.round(((v - box.y) / box.h) * (H - 1))));
            const j = (sy * W + sx) * 4;
            c = [inner[j] * 0.78 + 10, inner[j + 1] * 0.78 + 10, inner[j + 2] * 0.78 + 12];
          }
        }
        px[i] = Math.max(0, Math.min(255, Math.round(c[0])));
        px[i + 1] = Math.max(0, Math.min(255, Math.round(c[1])));
        px[i + 2] = Math.max(0, Math.min(255, Math.round(c[2])));
        px[i + 3] = 255;
      }
    }
    return px;
  };
  // twice: the projected screen shows the camera picture, which shows the projected screen
  const once = render(null);
  const twice = render(once);
  const marks = [0, 1, 2, 3].map((m) => applyH(toCam, [m === 1 || m === 2 ? 1 - MARK : MARK, m >= 2 ? 1 - MARK : MARK]));
  return { rgba: render(twice), marks };
}

// ------------------------------------------------------------------ the scenes
async function lessonBoard(page, { hover = false } = {}) {
  await page.evaluate(() => window.handboard.fakeCamera(1280, 720, 'air'));
  // title, number line and notes typed with the text tool; calculations from the calculator
  await addText(page, 70, 104, [{ text: bt('Révision : les 4 opérations'), color: 'ink' }], 54);
  await addCalc(page, 90, 232, '12 + 7 = 19');
  await addCalc(page, 90, 336, '45 − 18 = 27');
  await addCalc(page, 90, 440, '6 × 8 = 48');
  await addCalc(page, 90, 544, '56 ÷ 7 = 8');
  await addText(page, 880, 226, [{ text: bt('Sur la droite des nombres'), color: '#2563eb' }], 38);
  const X = (n) => 920 + (n - 10) * 56;
  await addShape(page, 'arrow', [890, 430], [1530, 430], '#111827', 5);
  for (let n = 10; n <= 20; n++) await addShape(page, 'line', [X(n), 414], [X(n), 446], '#111827', n % 5 === 0 ? 5 : 3);
  for (const n of [10, 12, 15, 19, 20]) {
    await addText(page, X(n) - (n === 12 || n === 19 ? 20 : 19), 492, [{ text: String(n), color: n === 12 || n === 19 ? '#16a34a' : 'ink' }], 34);
  }
  await addText(page, 1190, 298, [{ text: '+ 7', color: '#16a34a' }], 44);
  const rule = LANG === 'ar'
    ? [{ text: '− و +', color: '#16a34a' }, { text: ' قبل ', color: 'ink' }, { text: '÷ و ×', color: '#2563eb' }] // runs go left to right
    : [{ text: '× et ÷ ', color: '#2563eb' }, { text: 'passent avant ', color: 'ink' }, { text: '+ et −', color: '#16a34a' }];
  await addText(page, 90, 700, rule, 40);
  await addShape(page, 'rect', [70, 640], [760, 730], '#9333ea', 4);
  // what the hand wrote: underline, the jump on the number line, a highlight and a tick
  const hb = 'window.handboard';
  await page.evaluate(`${hb}.setTool('pen'); ${hb}.setColor(2)`);
  await writeByHand(page, wobble(line([72, 128], [720, 128], 30), 1.4));
  await page.evaluate(`${hb}.setColor(3)`);
  await writeByHand(page, arc((X(12) + X(19)) / 2, 420, (X(19) - X(12)) / 2, 100, Math.PI * 1.02, Math.PI * 1.98, 48), { speed: 700 });
  await writeByHand(page, [[X(19) - 22, 390], [X(19) - 1, 414], [X(19) + 18, 388]]);
  await page.evaluate(`${hb}.setTool('highlighter'); ${hb}.setColor(6)`);
  await writeByHand(page, line([80, 424], [402, 424], 16), { speed: 900 });
  await page.evaluate(`${hb}.setTool('pen'); ${hb}.setColor(3)`);
  await writeByHand(page, [[600, 214], [622, 238], [660, 186]]);
  await writeByHand(page, [[600, 318], [622, 342], [652, 300]]);
  // in the hero picture the open hand goes on to the next line
  if (hover) {
    const [a, b] = await page.evaluate(() => [window.handboard.board.toScreen(652, 300), window.handboard.board.toScreen(700, 440)]);
    await drive(page, [{ pose: 'PINCH_OPEN', from: a, to: b, ms: 500 }, { pose: 'PINCH_OPEN', at: b, ms: 300 }]);
  }
}

// Handwritten digits (single strokes in a 0.6 x 1 box, y down), for answers written by hand.
const DIGITS = {
  1: [[[0.12, 0.24], [0.4, 0.0], [0.4, 1.0]]],
  2: [[[0.04, 0.25], [0.14, 0.07], [0.32, 0.0], [0.5, 0.08], [0.56, 0.26], [0.47, 0.46], [0.25, 0.7], [0.02, 1.0], [0.62, 1.0]]],
  4: [[[0.44, 0.0], [0.0, 0.66], [0.64, 0.66]], [[0.47, 0.34], [0.47, 1.0]]],
  5: [[[0.56, 0.0], [0.13, 0.0], [0.08, 0.43], [0.27, 0.36], [0.46, 0.42], [0.58, 0.6], [0.55, 0.83], [0.4, 0.98], [0.2, 1.0], [0.03, 0.9]]],
  7: [[[0.0, 0.03], [0.6, 0.03], [0.22, 1.0]]],
  8: [[[0.52, 0.14], [0.32, 0.0], [0.1, 0.08], [0.08, 0.29], [0.3, 0.45], [0.52, 0.6], [0.57, 0.83], [0.4, 1.0], [0.17, 1.0], [0.03, 0.83], [0.09, 0.6], [0.3, 0.45], [0.49, 0.31], [0.54, 0.16]]],
};

async function writeNumber(page, text, x, baseline, h = 46) {
  let cx = x;
  for (const ch of text) {
    for (const st of DIGITS[ch]) await writeByHand(page, st.map(([u, v]) => [cx + u * h, baseline - h + v * h]), { speed: 520 });
    cx += h * 0.78;
  }
}

async function scenesNoCamera(browser) {
  console.log('screens without camera');
  let page = await openPage(browser, '&fresh=1');
  await page.evaluate(() => document.getElementById('welcome').classList.remove('hidden'));
  await settle(page);
  await shot(page, 'accueil.jpg');
  await page.evaluate(() => document.getElementById('welcome').classList.add('hidden'));

  await lessonBoard(page, { hover: true });
  await settle(page);
  await shot(page, 'tableau.jpg');
  await shot(page, 'outils.jpg', { el: '#tools', pad: 6 });
  await shot(page, 'barre.jpg', { el: '#bar', pad: 6 });
  await shot(page, 'statut.jpg', { el: '#status', pad: 6 });

  // calculator: 45 − 18 = 27 done, then 12 + 7 × 3 typed and 👌 (=) being held
  await page.evaluate(() => {
    const hb = window.handboard;
    hb.openCalc();
    for (const k of ['4', '5', '−', '1', '8', '=']) hb.calcKey(k);
    for (const k of ['1', '2', '+', '7', '×', '3']) hb.calcKey(k);
  });
  await drive(page, [{ pose: 'OPEN', from: [520, 420], to: [480, 430], ms: 300 }, { at: [480, 430], ms: 300 }, { pose: 'OK', at: [480, 430], ms: 520 }]);
  await settle(page, { ms: 700 });
  await shot(page, 'calculatrice.jpg');
  await shot(page, 'calculatrice-panneau.jpg', { el: '#calc', pad: 4 });
  await drive(page, [{ pose: 'OK', at: [480, 430], ms: 600 }, { at: [480, 430], ms: 300 }]);
  await page.evaluate(() => {
    window.handboard.writeCalcToBoard();
    window.handboard.closeCalc();
  });

  // cursor states (crops)
  const crop = (x, y, s = 150) => ({ clip: { x: x - s / 2, y: y - s / 2, width: s, height: s } });
  await page.evaluate(() => window.handboard.model.addPage('grid'));
  await page.evaluate(() => window.handboard.setTool('pen'));
  let s = await drive(page, [{ pose: 'PINCH_OPEN', from: [700, 400], to: '[data-action="undo"]', ms: 400 }, { pose: 'PINCH_OPEN', at: '[data-action="undo"]', ms: 300 }]);
  await settle(page, { ms: 120 });
  await shot(page, 'curseur-bouton.jpg', crop(s.cursor.x + 34, s.cursor.y - 4, 170));
  s = await drive(page, [{ pose: 'PINCH_OPEN', from: [s.cursor.x, s.cursor.y], to: [600, 360], ms: 400 }, { pose: 'PINCH_OPEN', at: [600, 360], ms: 300 }]);
  await settle(page, { ms: 120 });
  await shot(page, 'curseur-survol.jpg', crop(600, 360));
  await page.evaluate(() => window.handboard.setColor(2));
  const w = await handStroke(page, [[520, 520], [560, 480], [600, 520], [640, 480], [680, 520], [700, 500]]);
  s = await drive(page, w.steps);
  await settle(page, { ms: 120 });
  await shot(page, 'curseur-ecrire.jpg', crop(s.cursor.x - 40, s.cursor.y - 10, 190));
  s = await drive(page, [{ pose: 'PINCH_OPEN', at: w.end, ms: 250 }, { pose: 'FIST', from: w.end, to: [760, 300], ms: 500 }]);
  await settle(page, { ms: 120 });
  await shot(page, 'curseur-pause.jpg', crop(s.cursor.x, s.cursor.y));
  s = await drive(page, [{ pose: 'OPEN', at: [760, 300], ms: 300 }, { pose: 'THUMB_DOWN', at: [760, 300], ms: 560 }]);
  await settle(page, { ms: 120 });
  await shot(page, 'curseur-annuler.jpg', crop(s.cursor.x, s.cursor.y + 30, 190));
  s = await drive(page, [{ pose: 'OPEN', from: [760, 300], to: [900, 420], ms: 400 }]);
  await page.evaluate(() => window.handboard.setTool('eraser'));
  s = await drive(page, [{ pose: 'PINCH_OPEN', at: [900, 420], ms: 300 }]);
  await settle(page, { ms: 120 });
  await shot(page, 'curseur-gomme.jpg', crop(900, 420));
  await page.evaluate(() => window.handboard.setTool('pen'));
  await drive(page, [{ pose: 'THREE', at: [900, 420], ms: 1100 }]);
  const wc = await page.evaluate(() => document.getElementById('wheel')._center);
  await drive(page, [{ pose: 'POINT', from: wc, to: [wc[0] + 108, wc[1] + 4], ms: 350 }, { pose: 'POINT', at: [wc[0] + 108, wc[1] + 4], ms: 200 }]);
  await settle(page, { ms: 200 });
  await shot(page, 'roue-couleurs.jpg', crop(wc[0], wc[1], 330));
  await page.close();

  // help, settings and menus on the lesson board
  page = await openPage(browser, '&fresh=1');
  await lessonBoard(page);
  await drive(page, [{ at: [700, 600], ms: 450 }]);
  for (const [tab, name] of [['board', 'aide-gestes.jpg'], ['calc', 'aide-calculatrice.jpg'], ['setup', 'aide-installation.jpg']]) {
    await page.evaluate((t) => window.handboard.openHelp(t), tab);
    await settle(page);
    await shot(page, name);
  }
  await page.evaluate(() => document.getElementById('help').classList.add('hidden'));
  await page.evaluate(() => window.handboard.openSettings());
  await settle(page);
  await shot(page, 'reglages.jpg');
  await page.evaluate(() => document.getElementById('settings').classList.add('hidden'));
  await page.click('[data-action="backgrounds"]');
  await settle(page);
  await shot(page, 'menu-fonds.jpg');
  await page.click('[data-action="backgrounds"]');
  await page.click('[data-action="file"]');
  await settle(page);
  await shot(page, 'menu-fichier.jpg');
  await page.click('[data-action="file"]');

  // a PDF opened, then annotated by hand
  const pdf = await page.evaluate(() => {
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
    d.setFont('helvetica', 'bold');
    d.text('Exercice 2. Vrai ou faux ?', 520, 120);
    d.setFont('helvetica', 'normal');
    ['25 + 25 + 25 = 3 × 25', '100 - 1 = 9 × 12', '6 × 7 = 7 × 6'].forEach((r, i) => d.text(r, 540, 170 + i * 44));
    d.setDrawColor(203, 213, 225);
    d.line(490, 100, 490, 330);
    d.setFontSize(16);
    d.setTextColor(100, 116, 139);
    d.text('Astuce : arrondir à la dizaine, puis corriger (38 + 47 = 40 + 47 - 2).', 40, 400);
    return Array.from(new Uint8Array(d.output('arraybuffer')));
  });
  await page.setInputFiles('#fileInput', { name: 'TD3-calcul-mental.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf) });
  await page.waitForFunction(() => window.handboard.model.page.bg.type === 'image', null, { timeout: 20000 });
  await page.waitForTimeout(600);
  // board units = PDF points x 1.6667; rows of exercise 1 at baselines 283, 357, 430, 503
  await page.evaluate(() => {
    window.handboard.setTool('pen');
    window.handboard.setColor(1);
  });
  await writeNumber(page, '85', 350, 280);
  await writeNumber(page, '57', 338, 354);
  await writeNumber(page, '84', 322, 427);
  await writeNumber(page, '12', 360, 500);
  // exercise 2: two ticks and a cross, the wrong part circled
  await page.evaluate(() => window.handboard.setColor(3));
  await writeByHand(page, [[1296, 268], [1314, 290], [1346, 246]]);
  await writeByHand(page, [[1296, 415], [1314, 437], [1346, 393]]);
  await page.evaluate(() => window.handboard.setColor(1));
  await writeByHand(page, [[1298, 326], [1340, 366]]);
  await writeByHand(page, [[1340, 326], [1298, 366]]);
  await writeByHand(page, wobble(arc(1108, 346, 66, 32, -Math.PI * 0.55, Math.PI * 1.5, 44), 1.2), { speed: 700 });
  await page.evaluate(() => {
    window.handboard.setTool('highlighter');
    window.handboard.setColor(6);
  });
  await writeByHand(page, line([64, 660], [1010, 660], 30), { speed: 1100 });
  await page.evaluate(() => {
    window.handboard.setTool('pen');
    window.handboard.setColor(1);
  });
  const rest = await page.evaluate(() => window.handboard.board.toScreen(1330, 640));
  await drive(page, [{ pose: 'PINCH_OPEN', from: [700, 600], to: rest, ms: 400 }, { pose: 'PINCH_OPEN', at: rest, ms: 200 }]);
  await settle(page);
  await shot(page, 'pdf-annote.jpg');
  if (page.errors.length) console.log('page errors:', page.errors);
  await page.close();
}

// The newer tools: the keyboard on the board, Formes nettes, the maths tools, the calculator's
// fractions, tables and exercises, two writers and filming the lesson.
async function scenesTools(browser) {
  console.log('newer tools');
  const hb = 'window.handboard';
  let page = await openPage(browser, '&fresh=1');
  await page.evaluate(() => window.handboard.fakeCamera(1280, 720, 'air'));

  // keyboard: a title already written, a second text being typed, the hand over a key
  await addText(page, 90, 120, [{ text: bt('Le triangle ABC'), color: '#2563eb' }], 56);
  await page.evaluate(`${hb}.setTool('text')`);
  const [tx, ty] = await page.evaluate(() => window.handboard.board.toScreen(90, 250));
  await drive(page, [{ pose: 'PINCH_OPEN', at: [tx, ty], ms: 260 }]);
  await page.evaluate(() => window.handboard.board.onText([90, 250])); // as a pinch on the page does
  const typed = bt('Bonjour à tous');
  await page.evaluate((t) => window.handboard.kb.type(t.slice(0, -1)), typed);
  const key = LANG === 'ar' ? 'ع' : 's';
  const kp = await page.evaluate((k) => {
    const r = document.querySelector(`#keyboard [data-key="${k}"]`).getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  }, key);
  await drive(page, [{ pose: 'PINCH_OPEN', from: [tx, ty], to: kp, ms: 500 }, { pose: 'PINCH_OPEN', at: kp, ms: 300 }]);
  await settle(page, { ms: 600 });
  await shot(page, 'clavier.jpg');
  await page.evaluate(() => window.handboard.kb.close());
  await page.close();

  // Formes nettes: the same shapes drawn by hand, without and with the option
  page = await openPage(browser, '&fresh=1');
  await page.evaluate(() => window.handboard.fakeCamera(1280, 720, 'air'));
  await page.evaluate(`${hb}.setTool('pen'); ${hb}.setColor(2)`);
  const shapes = (dy) => [
    wobble(arc(250, 330 + dy, 140, 110, -Math.PI / 2, Math.PI * 1.5, 56), 5),
    wobble([...line([540, 220 + dy], [900, 228 + dy], 14), ...line([900, 228 + dy], [895, 430 + dy], 10), ...line([895, 430 + dy], [545, 424 + dy], 14), ...line([545, 424 + dy], [540, 232 + dy], 10)], 4),
    wobble([...line([1030, 430 + dy], [1240, 222 + dy], 10), ...line([1240, 222 + dy], [1450, 426 + dy], 10), ...line([1450, 426 + dy], [1040, 432 + dy], 14)], 4),
  ];
  await page.evaluate(() => window.handboard.changeSetting('beautify', 'false'));
  await addText(page, 60, 90, [{ text: bt('À main levée'), color: 'ink' }], 44);
  for (const s of shapes(0)) await writeByHand(page, s, { speed: 900 });
  await page.evaluate(() => window.handboard.changeSetting('beautify', 'true'));
  await page.evaluate(`${hb}.setColor(3)`);
  await addText(page, 60, 540, [{ text: '✨ ' + bt('Formes nettes'), color: 'ink' }], 44);
  for (const s of shapes(400)) await writeByHand(page, s, { speed: 900 });
  await addShape(page, 'line', [40, 488], [1560, 488], '#94a3b8', 2);
  const [fx, fy] = await page.evaluate(() => window.handboard.board.toScreen(1500, 560));
  await drive(page, [{ pose: 'OPEN', at: [fx, fy], ms: 300 }]);
  await settle(page, { ms: 300 });
  await shot(page, 'formes-nettes.jpg');
  await page.close();

  // maths: two curves on the "Repère", the ruler and the protractor, the maths menu open
  page = await openPage(browser, '&fresh=1');
  await page.evaluate(() => window.handboard.fakeCamera(1280, 720, 'air'));
  await page.evaluate(() => {
    const h = window.handboard;
    h.setColor(4);
    h.plotFunction('x² − 2');
    h.setColor(2);
    h.plotFunction('2sin(x)');
    h.instruments.toggle('ruler');
    Object.assign(h.instruments.ruler, { x: 300, y: 820, angle: -0.2 });
    h.instruments.toggle('prot');
    Object.assign(h.instruments.prot, { x: 1260, y: 330, angle: 0 });
  });
  await page.click('#mathBtn');
  await drive(page, [{ pose: 'PINCH_OPEN', at: '#mathMenu [data-math="compass"]', ms: 400 }]);
  await settle(page, { ms: 300 });
  await shot(page, 'maths.jpg');
  await shot(page, 'menu-maths.jpg', { el: '#mathMenu', pad: 8 });
  await page.close();

  // calculator: a fraction, then an exercise; the table of 7 on the board
  page = await openPage(browser, '&fresh=1');
  await page.evaluate(() => window.handboard.fakeCamera(1280, 720, 'air'));
  await page.evaluate(() => {
    const h = window.handboard;
    h.openCalc();
    for (const k of ['1', '÷', '3', '+', '1', '÷', '6', '=']) h.calcKey(k);
  });
  await settle(page, { ms: 500 });
  await shot(page, 'calc-fraction.jpg', { el: '#calc', pad: 4 });
  await page.evaluate(() => {
    const h = window.handboard;
    h.calcKey('C');
    h.calcKey('7');
  });
  await page.click('#calcTable');
  await page.evaluate(() => window.handboard.closeCalc());
  await settle(page, { ms: 300 });
  await shot(page, 'table.jpg');
  await page.evaluate(() => {
    const h = window.handboard;
    h.openCalc();
    h.exoStart('mul');
    h.app.exo.q = { a: 6, op: '×', b: 7, answer: 42, text: '6 × 7', level: 'mul' };
    h.app.exo.ok = 3;
    h.app.exo.tries = 4;
    h.calcKey('4');
  });
  await settle(page, { ms: 400 });
  await shot(page, 'calc-exercice.jpg', { el: '#calc', pad: 4 });
  await page.close();

  // two writers: each hand writes in its colour; then the recording badge
  page = await openPage(browser, '&fresh=1');
  await page.evaluate(() => window.handboard.fakeCamera(1280, 720, 'air'));
  await page.evaluate(() => {
    window.handboard.changeSetting('beautify', 'false');
    window.handboard.changeSetting('twoHands', 'writers');
  });
  const two = [];
  const A = (i) => [300 + i * 22, 430 + 90 * Math.sin(i * 0.5)];
  const B = (i) => [900 + i * 22, 430 + 90 * Math.cos(i * 0.5)];
  two.push({ pose: 'PINCH_OPEN', pose2: 'PINCH_OPEN', at: A(0), at2: B(0), ms: 400 });
  two.push({ pose: 'PINCH', pose2: 'PINCH', at: A(0), at2: B(0), ms: 150 });
  for (let i = 1; i <= 16; i++) two.push({ pose: 'PINCH', pose2: 'PINCH', from: A(i - 1), to: A(i), from2: B(i - 1), to2: B(i), ms: 70 });
  // both hands open at the end: the two cursor rings show, each in its writer's colour
  two.push({ pose: 'PINCH_OPEN', pose2: 'PINCH_OPEN', at: A(16), at2: B(16), ms: 500 });
  await drive(page, two);
  await page.evaluate(() => (document.getElementById('toast').innerHTML = ''));
  await shot(page, 'a-deux.jpg');
  await page.evaluate(() => window.handboard.toggleRecording());
  await page.waitForTimeout(2300);
  await settle(page, { ms: 200 });
  await shot(page, 'video-badge.jpg', { el: '#recBadge', pad: 8 });
  await page.evaluate(() => window.handboard.stopRecording());
  await page.close();
}

async function scenesCamera(browser) {
  console.log('screens with the hand photo as webcam');
  const page = await openPage(browser, '&camera=1&mode=air&delegate=CPU');
  await page.waitForFunction(() => window.handboard.app.lastOut && window.handboard.app.lastOut.hands.length, null, { timeout: 40000 });
  await page.evaluate(() => window.handboard.togglePreview());
  await page.waitForTimeout(1600);
  await settle(page, { ms: 400 });
  await shot(page, 'apercu-camera.jpg');
  await shot(page, 'apercu-panneau.jpg', { el: '#preview', pad: 4 });
  await page.evaluate(() => window.handboard.startZoneSetup());
  await page.waitForTimeout(1200);
  await settle(page, { ms: 300 });
  await shot(page, 'zone-etape1.jpg');
  await page.evaluate(() => window.handboard.endZoneSetup());
  if (page.errors.length) console.log('page errors:', page.errors);
  await page.close();
}

async function scenesWall(browser, marks) {
  console.log('screens with the simulated wall camera (Mode Mur)');
  const page = await openPage(browser, '&camera=1&mode=wall&delegate=CPU');
  await page.waitForFunction(() => window.handboard.app.camOn && window.handboard.app.fw > 0, null, { timeout: 40000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => window.handboard.togglePreview());
  await page.waitForTimeout(800);
  await settle(page, { ms: 300 });
  await shot(page, 'mur-avant-calibration.jpg');
  await page.evaluate(() => window.handboard.togglePreview());
  // automatic calibration: one of the 20 dots (it fails here: the simulated camera does not change)
  page.evaluate(() => window.handboard.calibrateWall()).catch(() => {});
  await page.waitForTimeout(2350);
  await shot(page, 'calibration-points.jpg');
  await page.waitForFunction(() => document.querySelector('#calibButtons [data-c="retry"]'), null, { timeout: 30000 });
  await page.waitForTimeout(300);
  await shot(page, 'calibration-echec.jpg');
  // 4 corners with the mouse
  await page.click('#calibButtons [data-c="corners"]');
  await page.waitForTimeout(800);
  const box = await page.evaluate(() => {
    const W = innerWidth;
    const H = innerHeight;
    const v = document.getElementById('video');
    const k = Math.min((W * 0.62) / v.videoWidth, (H * 0.62) / v.videoHeight);
    return { x: (W - v.videoWidth * k) / 2, y: (H - v.videoHeight * k) / 2 - H * 0.04, k };
  });
  const click = (m) => page.mouse.click(box.x + m[0] * box.k, box.y + m[1] * box.k);
  await click(marks[0]);
  await click(marks[1]);
  await page.waitForTimeout(400);
  await shot(page, 'calibration-coins.jpg');
  await click(marks[2]);
  await click(marks[3]);
  await page.waitForTimeout(600);
  // then "affiner au doigt" starts: first target done, the second one waits for the finger
  await page.evaluate(() => {
    const ft = window.handboard.app.fingerTune;
    if (ft) ft.measured.push([0.125, 0.16]);
  });
  await page.waitForTimeout(300);
  await shot(page, 'affiner-doigt.jpg');
  await page.click('#calibButtons [data-c="skipTune"]');
  await page.waitForTimeout(300);
  await page.evaluate(() => window.handboard.togglePreview());
  await page.waitForTimeout(1200);
  await settle(page, { keepToasts: true, ms: 300 });
  await shot(page, 'mur-apercu-panneau.jpg', { el: '#preview', pad: 4 });
  const wall = await page.evaluate(() => window.handboard.settings.wall);
  console.log('   wall calibration:', wall ? `ok, quad ${JSON.stringify(wall.quad.map((p) => p.map(Math.round)))}` : 'missing');
  if (page.errors.length) console.log('page errors:', page.errors);
  await page.close();
}

// The SSD (XML) course deck driven by the hand (app/js/pagehand.js): the repository root is
// served, the real gesture engine writes a line on a slide, the help of the gestures is open.
async function scenesCourse(browser) {
  const port = PORT + 50;
  const server = await startServer(port, path.resolve(ROOT, '..'));
  try {
    const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: DSF, locale: LANGS[LANG].locale });
    const page = await ctx.newPage();
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await page.goto(`http://127.0.0.1:${port}/lectures/ssd/chapter5.html#3`);
    await page.waitForFunction(() => window.pageHand);
    await page.evaluate(async () => {
      const ph = window.pageHand;
      ph.fakeCamera(1280, 720);
      ph.$('ph-bar').hidden = false;
      ph.$('ph-go').classList.add('on');
      ph.$('ph-go').textContent = '■ Arrêter la main';
      const { synthHand, distanceForSize } = await import('/interactive_projector/app/js/synth.js');
      const D = distanceForSize(90);
      const z = ph.zone;
      const hand = (pose, [sx, sy]) => {
        const target = [z.x + (1 - sx / innerWidth) * z.w, z.y + (sy / innerHeight) * z.h];
        let c = target.slice();
        for (let i = 0; i < 3; i++) {
          const h = synthHand(pose, { center: c, distance: D });
          const k = [(h.image[5][0] + h.image[9][0]) / 2, (h.image[5][1] + h.image[9][1]) / 2];
          c = [c[0] + target[0] - k[0], c[1] + target[1] - k[1]];
        }
        return synthHand(pose, { center: c, distance: D });
      };
      // underline "select nodes" by hand, then hover
      let t = 1000;
      const feed = (pose, p, n) => { for (let i = 0; i < n; i++) { ph.step(t, [hand(pose, p(i / Math.max(1, n - 1)))]); t += 33; } };
      const r = document.querySelector('.slide.on .def b:nth-of-type(2)').getBoundingClientRect();
      const a = [r.left, r.bottom + 6];
      const b = [r.right, r.bottom + 6];
      feed('OPEN', () => a, 10);
      feed('PINCH', () => a, 4);
      feed('PINCH', (f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f + Math.sin(f * 9) * 3], 22);
      feed('PINCH', () => b, 4);
      feed('OPEN', () => b, 8);
      feed('OPEN', (f) => [b[0] + 220 * f, b[1] + 120 * f], 12);
      ph.$('ph-helpb').click();
      ph.status('Main détectée ✋ — « ? Gestes » pour l’aide');
    });
    await page.waitForTimeout(300);
    await shot(page, 'cours-ssd.jpg');
    await ctx.close();
  } finally {
    server.close();
  }
}

async function shots() {
  fs.mkdirSync(IMG, { recursive: true });
  fs.mkdirSync(TMP, { recursive: true });
  const server = await startServer(PORT, APP);
  try {
    const hand = path.join(TMP, 'main.y4m');
    await makeY4m(path.join(ROOT, 'tests/fixtures/photos/pointing_up.jpg'), hand, { frames: 4, fill: 0.92 });
    const wall = wallScene();
    const wallFile = path.join(TMP, 'mur.y4m');
    fs.writeFileSync(wallFile, rgbaToY4m(wall.rgba, 1280, 720, 4));
    // the simulated camera picture itself, for the manual
    {
      const b = await chromium.launch();
      const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
      await p.setContent('<canvas id="c" width="1280" height="720" style="display:block"></canvas>');
      await p.evaluate((data) => {
        const c = document.getElementById('c');
        c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data), 1280, 720), 0, 0);
      }, Array.from(wall.rgba));
      await p.screenshot({ path: path.join(IMG, 'vue-camera-mur.jpg'), type: 'jpeg', quality: 84 });
      await b.close();
    }

    let browser = await chromium.launch();
    await scenesNoCamera(browser);
    await scenesTools(browser);
    await scenesCourse(browser);
    await browser.close();

    const fake = (file) => ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${file}`];
    browser = await chromium.launch({ args: fake(hand) });
    await scenesCamera(browser);
    await browser.close();

    browser = await chromium.launch({ args: fake(wallFile) });
    await scenesWall(browser, wall.marks);
    await browser.close();
  } finally {
    server.close();
    fs.rmSync(TMP, { recursive: true, force: true });
  }
}

// French typography: a no-break space before : ; ! ? » and after «, so that a line never
// starts with a punctuation mark. Existing spaces only (URLs and times are left alone).
function frenchSpaces() {
  const NNBSP = ' ', NBSP = ' ';
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) {
    if (n.parentElement.closest('kbd, code, style, script, svg')) continue;
    n.nodeValue = n.nodeValue
      .replace(/[  ]+([;!?])/g, NNBSP + '$1')
      .replace(/[  ]+([:»])/g, NBSP + '$1')
      .replace(/«[  ]+/g, '«' + NBSP);
  }
}

// Page of each chapter, read back from a rendered PDF ("CHAPITRE N" or "الفصل N" kickers).
function chapterPages(file) {
  const text = execFileSync('pdftotext', ['-enc', 'UTF-8', file, '-'], { encoding: 'utf8' });
  // drop whitespace and the bidi marks pdftotext puts around Arabic runs
  const pages = text.split('\f').map((t) => t.replace(/[\s\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g, ''));
  const found = {};
  pages.forEach((t, i) => {
    if (i < 2) return; // cover and contents
    // the kicker opens its page; a "chapter N" cross-reference in the text must not count
    const m = t.slice(0, 40).match(LANGS[LANG].kicker);
    if (m) found[m[1] || m[2]] ??= i + 1;
  });
  return { found, count: pages.filter((t, i) => t || i < pages.length - 1).length };
}

async function pdf() {
  fs.mkdirSync(TMP, { recursive: true });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto('file://' + path.join(OUT, LANGS[LANG].html));
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => document.fonts.ready);
    if (LANG === 'fr') await page.evaluate(frenchSpaces);
    const opts = { format: 'A4', printBackground: true, preferCSSPageSize: true, outline: true, tagged: true };
    // pass 1: find the page of each chapter, pass 2: print them in the contents
    const draft = path.join(TMP, 'draft.pdf');
    await page.pdf({ ...opts, path: draft });
    const first = chapterPages(draft);
    const chapters = await page.$$eval('.toc li[data-ch]', (lis) => lis.map((li) => li.dataset.ch));
    const missing = chapters.filter((c) => !first.found[c]);
    if (missing.length) throw new Error(`chapters not found in the PDF: ${missing.join(', ')}`);
    await page.evaluate((found) => {
      for (const li of document.querySelectorAll('.toc li[data-ch]')) li.querySelector('.p').textContent = found[li.dataset.ch];
    }, first.found);
    const file = path.join(OUT, LANGS[LANG].pdf);
    await page.pdf({ ...opts, path: file });
    const second = chapterPages(file);
    if (JSON.stringify(second.found) !== JSON.stringify(first.found)) throw new Error('page numbers moved between the two passes');
    console.log('chapters on pages', Object.entries(first.found).map(([c, p]) => `${c}:${p}`).join(' '));
    console.log('written', path.relative(ROOT, file), `${second.count} pages, ${(fs.statSync(file).size / 1e6).toFixed(1)} MB`);
  } finally {
    await browser.close();
    fs.rmSync(TMP, { recursive: true, force: true });
  }
}

// run only as a script (tools/make_video.mjs imports wallScene from here)
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const what = process.argv[2] || 'all';
  const langs = !process.argv[3] || process.argv[3] === 'all' ? ['fr', 'ar'] : [process.argv[3]];
  for (const l of langs) {
    setLang(l);
    console.log(`== ${l}`);
    if (what === 'shots' || what === 'all') await shots();
    if (what === 'pdf' || what === 'all') await pdf();
  }
}
