// End-to-end tests of the newer board features with synthetic hands: the keyboard on the board,
// "Formes nettes", "Écriture nette", the two-hand zoom, two writers, the maths tools (plot, ruler, compass), the
// calculator's fractions, tables and exercises, and filming the lesson.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startServer } from '../../tools/serve.mjs';
import { writeLine } from '../js/handwriting-synth.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(import.meta.url)('playwright');
const DRIVER = fs.readFileSync(path.join(here, 'driver.js'), 'utf8').replace('export async function drive', 'window.drive = async function drive');
const PORT = 8890 + Math.floor(Math.random() * 100);
let server;
let browser;

before(async () => {
  server = await startServer(PORT, path.join(here, '..', '..', 'app'));
  browser = await chromium.launch();
});
after(async () => {
  await browser.close();
  server.close();
});

async function openApp(query = '') {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto(`http://127.0.0.1:${PORT}/?test=1${query}`);
  await page.waitForFunction(() => window.handboard);
  await page.addScriptTag({ content: DRIVER });
  await page.evaluate(() => window.handboard.fakeCamera(1280, 720, 'air'));
  page.errors = errors;
  return page;
}
const drive = (page, steps) => page.evaluate((s) => window.drive(s), steps);
const objects = (page) => page.evaluate(() => window.handboard.model.page.objects);
// a short pinch on a button (or any selector)
const tap = (sel) => [
  { pose: 'PINCH_OPEN', at: sel, ms: 230 },
  { pose: 'PINCH', at: sel, ms: 130 },
  { pose: 'PINCH_OPEN', at: sel, ms: 200 },
];
// a line drawn through points (screen px)
function path2(pts, ms = 160) {
  const steps = [{ pose: 'PINCH_OPEN', at: pts[0], ms: 300 }, { pose: 'PINCH', at: pts[0], ms: 130 }];
  for (let i = 1; i < pts.length; i++) steps.push({ pose: 'PINCH', from: pts[i - 1], to: pts[i], ms });
  steps.push({ pose: 'PINCH', at: pts[pts.length - 1], ms: 130 }, { pose: 'PINCH_OPEN', at: pts[pts.length - 1], ms: 300 });
  return steps;
}

test('the keyboard on the board: the hand and the real keyboard type a text', async () => {
  const page = await openApp();
  await page.evaluate(() => window.handboard.setTool('text'));
  await drive(page, tap([700, 380]));
  assert.ok(await page.isVisible('#keyboard'), 'a pinch on the page opens the keyboard');
  await drive(page, [...tap('#keyboard [data-key="b"]'), ...tap('#keyboard [data-key="o"]')]);
  await page.keyboard.type('njour');
  assert.equal(await page.textContent('#keyboard .kbText'), 'bonjour');
  await drive(page, tap('#keyboard [data-key="⏎"]'));
  const objs = await objects(page);
  assert.equal(objs.length, 1);
  assert.equal(objs[0].type, 'text');
  assert.equal(objs[0].runs[0].text, 'bonjour');
  assert.ok(!(await page.isVisible('#keyboard')));
  // Arabic and the "123" page
  await drive(page, tap([700, 560]));
  await page.click('#keyboard [data-key="@ar"]');
  await page.click('#keyboard [data-key="س"]');
  await page.click('#keyboard [data-key="@123"]');
  await page.click('#keyboard [data-key="7"]');
  await page.keyboard.press('Enter');
  const t = (await objects(page))[1];
  assert.equal(t.runs[0].text, 'س7');
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('in the Arabic interface the keyboard opens on Arabic letters', async () => {
  const page = await openApp('&lang=ar');
  await page.evaluate(() => window.handboard.setTool('text'));
  await drive(page, tap([700, 380]));
  assert.equal(await page.getAttribute('#keyboard .kbKeys', 'data-layout'), 'ar');
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('Formes nettes: a hand-drawn box becomes a rectangle, one undo brings the hand line back', async () => {
  const page = await openApp();
  await drive(page, path2([[500, 250], [1000, 255], [995, 600], [505, 595], [500, 262]]));
  let objs = await objects(page);
  assert.equal(objs.length, 1);
  assert.equal(objs[0].type, 'shape');
  assert.equal(objs[0].kind, 'rect');
  await page.evaluate(() => window.handboard.doAction('undo'));
  objs = await objects(page);
  assert.equal(objs.length, 1);
  assert.equal(objs[0].type, 'stroke', 'the hand-drawn line is back');
  // off: strokes stay as drawn
  await page.evaluate(() => window.handboard.changeSetting('beautify', 'false'));
  await drive(page, path2([[400, 700], [1100, 705]]));
  objs = await objects(page);
  assert.equal(objs[objs.length - 1].type, 'stroke');
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('Écriture nette: a calculation written by hand becomes text after a pause; one undo brings the hand writing back', async () => {
  const page = await openApp();
  await page.evaluate(() => window.handboard.changeSetting('neatInk', 'true'));
  // the strokes of the line, in board units, written by the hand through the gesture engine
  const strokes = writeLine('12 + 7 = 19', { seed: 5, x: 260, baseline: 360, h: 90, wobble: 0.02 });
  const steps = [];
  for (const st of strokes) {
    const pts = await page.evaluate((bp) => bp.filter((_, i) => i % 2 === 0 || i === bp.length - 1).map((p) => window.handboard.board.toScreen(p[0], p[1])), st.pts);
    steps.push({ pose: 'PINCH_OPEN', at: pts[0], ms: 200 }, { pose: 'PINCH', at: pts[0], ms: 100 });
    for (let i = 1; i < pts.length; i++) steps.push({ pose: 'PINCH', from: pts[i - 1], to: pts[i], ms: 40 });
    steps.push({ pose: 'PINCH', at: pts[pts.length - 1], ms: 100 }, { pose: 'PINCH_OPEN', at: pts[pts.length - 1], ms: 150 });
  }
  await drive(page, steps);
  let objs = await objects(page);
  assert.ok(objs.length >= 8 && objs.every((o) => o.type === 'stroke'), 'still hand writing while the hand writes');
  // the hand rests: after the pause, one line of text
  await drive(page, [{ pose: 'OPEN', at: [800, 700], ms: 1400 }]);
  objs = await objects(page);
  assert.equal(objs.length, 1, JSON.stringify(objs.map((o) => o.type)));
  assert.equal(objs[0].type, 'text');
  assert.equal(objs[0].runs[0].text, '12 + 7 = 19');
  const [x0] = await page.evaluate(() => window.handboard.board.toBoard(0, 0));
  assert.ok(Math.abs(objs[0].x - 260) < 40 + Math.abs(x0), `text at the hand writing (${objs[0].x})`);
  await page.evaluate(() => window.handboard.doAction('undo'));
  objs = await objects(page);
  assert.ok(objs.length >= 8 && objs.every((o) => o.type === 'stroke'), 'one undo: the hand writing is back');
  // off (the default): nothing changes
  await page.evaluate(() => window.handboard.changeSetting('neatInk', 'false'));
  await drive(page, steps.slice(0, 6));
  await drive(page, [{ pose: 'OPEN', at: [800, 700], ms: 1400 }]);
  assert.ok((await objects(page)).every((o) => o.type === 'stroke'));
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('two hands pinching zoom the page, and nothing is drawn', async () => {
  const page = await openApp();
  await drive(page, [
    { pose: 'PINCH_OPEN', pose2: 'PINCH_OPEN', at: [1050, 450], at2: [530, 450], ms: 400 },
    { pose: 'PINCH', pose2: 'PINCH', at: [1050, 450], at2: [530, 450], ms: 200 },
    { pose: 'PINCH', pose2: 'PINCH', from: [1050, 450], to: [1300, 450], at2: [530, 450], ms: 600 },
    { pose: 'PINCH_OPEN', pose2: 'PINCH_OPEN', at: [1300, 450], at2: [530, 450], ms: 300 },
  ]);
  const z = await page.evaluate(() => window.handboard.board.zk);
  assert.ok(z > 1.25, `zoom ${z}`);
  assert.equal((await objects(page)).length, 0, 'the zoom draws nothing');
  assert.ok(await page.isVisible('#zoomBadge'));
  // a line drawn while zoomed lands where the hand is, in page units
  await drive(page, path2([[600, 300], [700, 300]]));
  const [o] = await objects(page);
  const [bx] = await page.evaluate(() => window.handboard.board.toBoard(600, 300));
  assert.ok(Math.abs(o.box[0] - bx) < 20, `${o.box[0]} vs ${bx}`);
  await page.click('#zoomBadge');
  assert.equal(await page.evaluate(() => window.handboard.board.zk), 1);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('two people write at the same time, each in a colour', async () => {
  const page = await openApp();
  await page.evaluate(() => window.handboard.changeSetting('twoHands', 'writers'));
  await page.evaluate(() => window.handboard.changeSetting('beautify', 'false'));
  await drive(page, [
    { pose: 'PINCH_OPEN', pose2: 'PINCH_OPEN', at: [1100, 300], ms: 400 },
    { pose: 'PINCH', pose2: 'PINCH', at: [1100, 300], ms: 150 },
    { pose: 'PINCH', pose2: 'PINCH', from: [1100, 300], to: [1200, 600], ms: 700 },
    { pose: 'PINCH_OPEN', pose2: 'PINCH_OPEN', at: [1200, 600], ms: 300 },
  ]);
  const objs = await objects(page);
  assert.equal(objs.length, 2, JSON.stringify(objs.map((o) => o.type)));
  assert.notEqual(objs[0].color, objs[1].color);
  assert.ok(objs.some((o) => o.color === '#2563eb'), 'the second writer is blue');
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('maths: a curve y = f(x), the ruler and the compass', async () => {
  const page = await openApp();
  await page.evaluate(() => window.handboard.plotFunction('x² − 2'));
  let objs = await objects(page);
  assert.equal(await page.evaluate(() => window.handboard.model.page.bg.type), 'axes');
  assert.ok(objs.some((o) => o.plot) && objs.some((o) => o.plotLabel && o.runs[0].text === 'y = x² − 2'));
  // the parabola goes through (0, -2) and (2, 2): board points of the "Repère"
  const plotPts = objs.filter((o) => o.plot).flatMap((o) => o.pts);
  const near = (bx, by) => plotPts.some((p) => Math.hypot(p[0] - bx, p[1] - by) < 6);
  assert.ok(near(800, 450 + 160) && near(800 + 160, 450 - 160));
  // a wrong function: a message, the keyboard comes back with it
  await page.evaluate(() => window.handboard.plotFunction('x +* 2('));
  assert.ok(await page.isVisible('#keyboard'));
  await page.keyboard.press('Escape');
  // ruler: a wobbly line along its edge is straight; pinching its body moves it
  await page.evaluate(() => window.handboard.model.addPage());
  await page.evaluate(() => {
    const r = window.handboard.instruments.ruler;
    window.handboard.instruments.toggle('ruler');
    Object.assign(r, { x: 300, y: 500, angle: 0 });
  });
  const [ex, ey] = await page.evaluate(() => window.handboard.board.toScreen(400, 497));
  await drive(page, path2([[ex, ey], [ex + 150, ey - 9], [ex + 300, ey + 6]]));
  objs = await objects(page);
  assert.equal(objs.length, 1);
  assert.equal(objs[0].kind, 'line');
  assert.ok(Math.abs(objs[0].a[1] - 500) < 0.5 && Math.abs(objs[0].b[1] - 500) < 0.5, JSON.stringify(objs[0]));
  const [rx, ry] = await page.evaluate(() => window.handboard.board.toScreen(700, 560));
  await drive(page, [...path2([[rx, ry], [rx + 100, ry + 60]])]);
  const r = await page.evaluate(() => window.handboard.instruments.ruler);
  assert.ok(r.x > 340 && r.y > 530, JSON.stringify(r));
  assert.equal((await objects(page)).length, 1, 'moving the ruler draws nothing');
  // compass: centre, then radius
  await page.evaluate(() => {
    window.handboard.instruments.toggle('ruler');
    window.handboard.setTool('compass');
  });
  await drive(page, path2([[800, 400], [950, 400]]));
  objs = await objects(page);
  const c = objs[objs.length - 1];
  assert.equal(c.kind, 'ellipse');
  assert.ok(Math.abs((c.b[0] - c.a[0]) - (c.b[1] - c.a[1])) < 1e-6, 'a circle');
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('calculator: a fraction, the table of 7, an exercise answered with the fingers', async () => {
  const page = await openApp();
  await page.evaluate(() => window.handboard.openCalc());
  for (const k of ['1', '÷', '3', '+', '1', '÷', '6', '=']) await page.evaluate((key) => window.handboard.calcKey(key), k);
  assert.match(await page.textContent('#calcResult'), /1\/2/);
  await page.evaluate(() => window.handboard.calcKey('C'));
  await page.evaluate(() => window.handboard.calcKey('7'));
  await page.click('#calcTable');
  const objs = await objects(page);
  assert.equal(objs.length, 11);
  assert.ok(objs.some((o) => o.runs.map((r) => r.text).join('') === '7 × 10 = 70'));
  // exercise: show the answer with the fingers, then 👌
  await page.click('#calcExoBtn');
  const q = await page.evaluate(() => window.handboard.app.exo.q);
  for (const d of String(q.answer)) await page.evaluate((key) => window.handboard.calcKey(key), d);
  await page.evaluate(() => window.handboard.calcKey('='));
  const exo = await page.evaluate(() => window.handboard.app.exo);
  assert.equal(exo.ok, 1);
  assert.equal(exo.tries, 1);
  assert.match(await page.textContent('#calcExo .exoScore'), /1 \/ 1/);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('filming the lesson makes a WebM video of the board', async () => {
  const page = await openApp();
  const dl = page.waitForEvent('download');
  await page.evaluate(() => window.handboard.toggleRecording());
  assert.ok(await page.isVisible('#recBadge'));
  await drive(page, path2([[400, 400], [800, 450]]));
  await page.waitForTimeout(1500);
  await page.click('#recStop');
  const d = await dl;
  assert.match(d.suggestedFilename(), /^lecon-.*\.webm$/);
  const v = await page.evaluate(() => window.handboard.app.lastVideo);
  assert.ok(v.size > 1000, JSON.stringify(v));
  assert.ok(!(await page.isVisible('#recBadge')));
  assert.deepEqual(page.errors, []);
  await page.close();
});
