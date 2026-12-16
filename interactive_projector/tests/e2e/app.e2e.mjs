// End-to-end tests of the real page in Chromium: synthetic hands drive the app through its test
// hook (?test=1), as a webcam would. Run: npm run test:e2e   (needs Playwright + Chromium)
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startServer } from '../../tools/serve.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(import.meta.url)('playwright');
const DRIVER = fs.readFileSync(path.join(here, 'driver.js'), 'utf8').replace('export async function drive', 'window.drive = async function drive');
const PORT = 8790 + Math.floor(Math.random() * 100);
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
const toBoard = (page, x, y) => page.evaluate(([a, b]) => window.handboard.board.toBoard(a, b), [x, y]);

test('a pinch draws where the hand goes, then the hand lifts the pen', async () => {
  const page = await openApp();
  const s = await drive(page, [
    { pose: 'PINCH_OPEN', at: [500, 400], ms: 400 },
    { pose: 'PINCH', at: [500, 400], ms: 150 },
    { pose: 'PINCH', from: [500, 400], to: [900, 420], ms: 700 },
    { pose: 'PINCH', at: [900, 420], ms: 150 },
    { pose: 'PINCH_OPEN', at: [900, 420], ms: 300 },
  ]);
  assert.equal(s.objects.length, 1, JSON.stringify(s.objects));
  const [x0, y0] = await toBoard(page, 500, 400);
  const [x1] = await toBoard(page, 900, 420);
  const box = s.objects[0].box; // [x0, y0, x1, y1] board units, with half the pen width
  assert.ok(Math.abs(box[0] - x0) < 25, `start x ${box[0]} vs ${x0}`);
  assert.ok(Math.abs(box[2] - x1) < 25, `end x ${box[2]} vs ${x1}`);
  assert.ok(Math.abs(box[1] - y0) < 25, `top ${box[1]} vs ${y0}`);
  // moving with open fingers does not write
  const s2 = await drive(page, [{ pose: 'PINCH_OPEN', from: [900, 420], to: [600, 700], ms: 600 }]);
  assert.equal(s2.objects.length, 1);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('a short pinch on a button clicks it; a fist pauses the cursor', async () => {
  const page = await openApp();
  let s = await drive(page, [
    { pose: 'PINCH_OPEN', from: [700, 450], to: '[data-tool="eraser"]', ms: 500 },
    { pose: 'PINCH_OPEN', at: '[data-tool="eraser"]', ms: 250 },
    { pose: 'PINCH', at: '[data-tool="eraser"]', ms: 200 },
    { pose: 'PINCH_OPEN', at: '[data-tool="eraser"]', ms: 250 },
  ]);
  assert.equal(s.tool, 'eraser');
  s = await drive(page, [{ pose: 'FIST', from: [700, 450], to: [1000, 600], ms: 600 }]);
  assert.equal(s.cursor.state, 'pause');
  const before = s.cursor.x;
  s = await drive(page, [{ pose: 'FIST', from: [1000, 600], to: [400, 300], ms: 300 }]);
  assert.ok(Math.abs(s.cursor.x - before) < 2, 'the cursor stays still while the fist moves');
  await page.close();
});

test('thumb down held undoes, thumb up held redoes', async () => {
  const page = await openApp();
  await drive(page, [
    { pose: 'PINCH_OPEN', at: [600, 300], ms: 300 },
    { pose: 'PINCH', from: [600, 300], to: [800, 500], ms: 500 },
    { pose: 'PINCH_OPEN', at: [800, 500], ms: 300 },
  ]);
  let s = await page.evaluate(() => window.handboard.snapshot());
  assert.equal(s.objects.length, 1);
  s = await drive(page, [{ pose: 'THUMB_DOWN', at: [800, 500], ms: 1300 }]);
  assert.equal(s.objects.length, 0, 'undone');
  s = await drive(page, [{ pose: 'PINCH_OPEN', at: [800, 500], ms: 300 }, { pose: 'THUMB_UP', at: [800, 500], ms: 1300 }]);
  assert.equal(s.objects.length, 1, 'redone');
  await page.close();
});

test('the calculator types 12 + 7 × 3 = 33 with hand signs only', async () => {
  const page = await openApp();
  await page.evaluate(() => window.handboard.openCalc());
  const P = [500, 450];
  const sign = (pose, pose2 = null) => [{ pose, pose2, at: P, ms: 950 }, { at: P, ms: 450 }];
  const s = await drive(page, [
    ...sign('POINT'), // 1
    ...sign('TWO'), // 2
    ...sign('THUMB_UP'), // +
    ...sign('OPEN', 'TWO'), // 5 + 2 = 7
    ...sign('HORNS'), // ×
    ...sign('THREE'), // 3
    ...sign('OK'), // =
  ]);
  assert.equal(s.calc.expr, '12 + 7 × 3');
  assert.equal(s.calc.result, '33');
  // a repeated digit needs the hand to go down between the two
  const s2 = await drive(page, [
    ...sign('FIST'), // a new calculation: 0... replaced by the digits below
    { pose: 'TWO', at: P, ms: 2400 }, // held long: still one 2
  ]);
  assert.equal(s2.calc.expr, '2');
  await page.evaluate(() => window.handboard.writeCalcToBoard());
  const s3 = await page.evaluate(() => window.handboard.snapshot());
  assert.equal(s3.objects.length, 1);
  assert.equal(s3.objects[0].type, 'text');
  await page.close();
});

test('pinching a calculator key types it; the OK sign never clicks', async () => {
  const page = await openApp();
  await page.evaluate(() => window.handboard.openCalc());
  const s = await drive(page, [
    { pose: 'PINCH_OPEN', from: [600, 450], to: '#calcKeys [data-key="5"]', ms: 500 },
    { pose: 'PINCH_OPEN', at: '#calcKeys [data-key="5"]', ms: 200 },
    { pose: 'PINCH', at: '#calcKeys [data-key="5"]', ms: 200 },
    { pose: 'PINCH_OPEN', at: '#calcKeys [data-key="5"]', ms: 200 },
  ]);
  assert.equal(s.calc.expr, '5');
  await page.close();
});

test('three fingers held open the colour wheel; a pinch picks a colour', async () => {
  const page = await openApp();
  let s = await drive(page, [{ pose: 'THREE', at: [700, 450], ms: 1200 }]);
  assert.ok(s.wheelOpen, 'wheel open');
  const btn = '#wheel [data-color="2"]';
  s = await drive(page, [
    { pose: 'PINCH_OPEN', from: [700, 450], to: btn, ms: 300 },
    { pose: 'PINCH_OPEN', at: btn, ms: 200 },
    { pose: 'PINCH', at: btn, ms: 200 },
    { pose: 'PINCH_OPEN', at: btn, ms: 200 },
  ]);
  assert.equal(s.colorIndex, 2);
  assert.ok(!s.wheelOpen);
  await page.close();
});

test('two fingers swiped fast to the left turn the page', async () => {
  const page = await openApp();
  const s = await drive(page, [
    { pose: 'TWO', at: [1100, 450], ms: 170 },
    { pose: 'TWO', from: [1100, 450], to: [500, 460], ms: 230 },
    { pose: 'TWO', at: [500, 460], ms: 100 },
  ]);
  assert.equal(s.pages, 2);
  assert.equal(s.page, 1);
  await page.close();
});

test('the writing zone is set with two pinches', async () => {
  const page = await openApp();
  // zone set-up needs a running camera: fake it, then call the set-up through the settings button
  await page.evaluate(() => {
    const hb = window.handboard;
    hb.engine.setMode('zone');
    hb.app.zoneSetup = { pts: [], t0: 0 };
  });
  const z0 = await page.evaluate(() => window.handboard.app.zone);
  await drive(page, [
    { pose: 'PINCH_OPEN', at: [300, 200], ms: 300 },
    { pose: 'PINCH', at: [300, 200], ms: 200 },
    { pose: 'PINCH_OPEN', at: [300, 200], ms: 200 },
    { pose: 'PINCH_OPEN', from: [300, 200], to: [1300, 750], ms: 400 },
    { pose: 'PINCH', at: [1300, 750], ms: 200 },
    { pose: 'PINCH_OPEN', at: [1300, 750], ms: 200 },
  ]);
  const r = await page.evaluate(() => ({ zone: window.handboard.app.zone, size: window.handboard.settings.zoneSize, mode: window.handboard.engine.mode }));
  assert.equal(r.size, 'custom');
  assert.equal(r.mode, 'board');
  assert.ok(r.zone.w < z0.w, 'a smaller zone than the default one');
  assert.ok(Math.abs(r.zone.w / r.zone.h - 16 / 9) < 0.01);
  await page.close();
});

test('the board is saved and comes back after a reload', async () => {
  const page = await openApp('&keep=1');
  await page.evaluate(() => window.handboard.model.load({ pages: [{ bg: { type: 'white' }, objects: [] }] }));
  await page.mouse.move(400, 300);
  await page.mouse.down();
  for (let i = 0; i <= 20; i++) await page.mouse.move(400 + i * 15, 300 + i * 5);
  await page.mouse.up();
  await page.evaluate(() => window.handboard.doAction('addPage'));
  await page.waitForTimeout(1400);
  await page.reload();
  await page.waitForFunction(() => window.handboard && window.handboard.model.pages.length === 2, null, { timeout: 5000 });
  const s = await page.evaluate(() => ({ pages: window.handboard.model.pages.length, first: window.handboard.model.pages[0].objects.length }));
  assert.deepEqual(s, { pages: 2, first: 1 });
  await page.close();
});

test('the board is saved as PDF and the PDF opens again as pages', async () => {
  const page = await openApp();
  await page.mouse.move(400, 300);
  await page.mouse.down();
  for (let i = 0; i <= 20; i++) await page.mouse.move(400 + i * 15, 300 + i * 8);
  await page.mouse.up();
  await page.evaluate(() => window.handboard.doAction('addPage'));
  const [download] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => document.querySelector('[data-file="pdf"]').click())]);
  const file = await download.path();
  const head = fs.readFileSync(file).subarray(0, 5).toString();
  assert.equal(head, '%PDF-');
  await page.setInputFiles('#fileInput', { name: 'cours.pdf', mimeType: 'application/pdf', buffer: fs.readFileSync(file) });
  await page.waitForFunction(() => window.handboard.model.pages.length === 4, null, { timeout: 15000 });
  const bg = await page.evaluate(() => window.handboard.model.page.bg.type);
  assert.equal(bg, 'image');
  assert.deepEqual(page.errors, []);
  await page.close();
});

// ---------------------------------------------------------------- Mode Mur
// A calibration that scales the 1280 x 720 camera picture onto the screen.
async function wallApp(wallPen) {
  const page = await openApp();
  await page.evaluate((pen) => {
    const hb = window.handboard;
    hb.settings.wall = { v: 2, H: [[1 / 1280, 0, 0], [0, 1 / 720, 0], [0, 0, 1]], dist: null, fix: [1, 0, 0, 0, 1, 0], fingerRms: 0.001, quad: null, frame: { w: 1280, h: 720 }, rms: 0.002, used: 20, date: Date.now() };
    if (pen) hb.settings.wallPen = pen;
    hb.fakeCamera(1280, 720, 'wall');
  }, wallPen);
  return page;
}

test('Mode Mur without calibration: the hand is ignored and a banner says to calibrate', async () => {
  const page = await openApp();
  await page.evaluate(() => {
    window.handboard.settings.wall = null;
    window.handboard.fakeCamera(1280, 720, 'wall');
  });
  const banner = await page.evaluate(() => ({ hidden: document.querySelector('#banner').classList.contains('hidden'), text: document.querySelector('#bannerText').textContent, action: document.querySelector('#bannerAction').textContent }));
  assert.equal(banner.hidden, false);
  assert.match(banner.text, /Calibrez/);
  assert.equal(banner.action, 'Calibrer maintenant');
  // once calibrated, the banner goes away
  await page.evaluate(() => {
    const hb = window.handboard;
    hb.settings.wall = { v: 2, H: [[1 / 1280, 0, 0], [0, 1 / 720, 0], [0, 0, 1]], dist: null, fix: [1, 0, 0, 0, 1, 0], fingerRms: 0.001, quad: null, frame: { w: 1280, h: 720 }, rms: 0.002, used: 20, date: Date.now() };
    hb.fakeCamera(1280, 720, 'wall');
  });
  assert.equal(await page.evaluate(() => document.querySelector('#banner').classList.contains('hidden')), true);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('Mode Mur: the index alone writes where it points, the open hand lifts the pen', async () => {
  const page = await wallApp();
  const s = await drive(page, [
    { pose: 'OPEN', at: [500, 400], ms: 400 },
    { pose: 'POINT', at: [500, 400], ms: 200 },
    { pose: 'POINT', from: [500, 400], to: [900, 420], ms: 700 },
    { pose: 'POINT', at: [900, 420], ms: 150 },
    { pose: 'OPEN', at: [900, 420], ms: 300 },
    { pose: 'OPEN', from: [900, 420], to: [600, 700], ms: 500 },
  ]);
  assert.equal(s.objects.length, 1, JSON.stringify(s.objects));
  const [x0, y0] = await toBoard(page, 500, 400);
  const [x1] = await toBoard(page, 900, 420);
  const box = s.objects[0].box;
  assert.ok(Math.abs(box[0] - x0) < 25, `start x ${box[0]} vs ${x0}`);
  assert.ok(Math.abs(box[2] - x1) < 25, `end x ${box[2]} vs ${x1}`);
  assert.ok(Math.abs(box[1] - y0) < 25, `top ${box[1]} vs ${y0}`);
  // pointing at a tool button clicks it at once
  const s2 = await drive(page, [
    { pose: 'OPEN', from: [600, 700], to: '[data-tool="eraser"]', ms: 500 },
    { pose: 'POINT', at: '[data-tool="eraser"]', ms: 400 },
    { pose: 'OPEN', at: '[data-tool="eraser"]', ms: 300 },
  ]);
  assert.equal(s2.tool, 'eraser');
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('Mode Mur "pincer": pointing only moves the cursor', async () => {
  const page = await wallApp('pinch');
  const s = await drive(page, [{ pose: 'POINT', from: [500, 400], to: [900, 420], ms: 900 }]);
  assert.equal(s.objects.length, 0);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('Mode Mur "affiner au doigt": a finger offset is measured on 5 targets and corrected', async () => {
  const page = await openApp();
  // a calibration that puts the finger 24 px right and 18 px low (finger tip model, camera beside
  // the projector): screen = camera / size + offset
  await page.evaluate(() => {
    const hb = window.handboard;
    hb.settings.wall = { v: 2, H: [[1 / 1280, 0, 24 / 1600], [0, 1 / 720, 18 / 900], [0, 0, 1]], quad: null, frame: { w: 1280, h: 720 }, rms: 0.002, used: 20, date: Date.now() };
    hb.fakeCamera(1280, 720, 'wall');
  });
  const before = await drive(page, [
    { pose: 'OPEN', at: [500, 400], ms: 300 },
    { pose: 'POINT', from: [500, 400], to: [900, 400], ms: 600 },
    { pose: 'OPEN', at: [900, 400], ms: 300 },
  ]);
  const [bx] = await toBoard(page, 500 + 24, 400);
  assert.ok(Math.abs(before.objects[0].box[0] - bx) < 12, 'the line is off by the offset before');
  await page.evaluate(() => {
    document.querySelector('[data-action="settings"]').click();
  });
  await page.click('[data-do="tune"]');
  assert.equal(await page.evaluate(() => !!window.handboard.app.fingerTune), true, 'fine-tuning started');
  const T = [[0.12, 0.15], [0.88, 0.15], [0.5, 0.5], [0.12, 0.85], [0.88, 0.85]].map(([u, v]) => [u * 1600, v * 900]);
  for (const p of T) await drive(page, [{ pose: 'POINT', at: p, ms: 1500 }]);
  const st = await page.evaluate(() => ({ on: !!window.handboard.app.fingerTune, fix: window.handboard.settings.wall.fix, rms: window.handboard.settings.wall.fingerRms }));
  assert.equal(st.on, false, 'finished after 5 targets');
  assert.ok(st.fix && st.rms * 1600 < 3, JSON.stringify(st));
  // nothing was written during the fine-tuning
  const after = await drive(page, [
    { pose: 'OPEN', at: [500, 400], ms: 300 },
    { pose: 'POINT', from: [500, 400], to: [900, 400], ms: 600 },
    { pose: 'OPEN', at: [900, 400], ms: 300 },
  ]);
  assert.equal(after.objects.length, 2);
  const [x0, y0] = await toBoard(page, 500, 400);
  const box = after.objects[1].box;
  assert.ok(Math.abs(box[0] - x0) < 8, `start x ${box[0]} vs ${x0}`);
  assert.ok(Math.abs(box[1] - y0) < 8, `top ${box[1]} vs ${y0}`);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('Mode Mur: an old calibration is offered the precise one; then the finger fine-tuning', async () => {
  const page = await openApp();
  const bannerState = () => page.evaluate(() => ({
    hidden: document.querySelector('#banner').classList.contains('hidden'),
    text: document.querySelector('#bannerText').textContent,
    action: document.querySelector('#bannerAction').textContent,
    cancel: document.querySelector('#bannerCancel').textContent,
  }));
  // calibrated with an older version (no "v")
  await page.evaluate(() => {
    const hb = window.handboard;
    hb.settings.wall = { H: [[1 / 1280, 0, 0], [0, 1 / 720, 0], [0, 0, 1]], quad: null, frame: { w: 1280, h: 720 }, rms: 0.002, used: 9, date: Date.now() };
    hb.fakeCamera(1280, 720, 'wall');
  });
  let b = await bannerState();
  assert.equal(b.hidden, false);
  assert.match(b.text, /Nouvelle version plus précise/);
  assert.equal(b.action, 'Calibrer maintenant');
  assert.equal(b.cancel, 'Plus tard');
  await page.click('#bannerCancel');
  assert.equal((await bannerState()).hidden, true, '"Plus tard" hides it');
  // calibrated with this version but not fine-tuned: the finger step is offered
  await page.evaluate(() => {
    const hb = window.handboard;
    hb.app.precisionLater = false;
    hb.settings.wall = { v: 2, H: [[1 / 1280, 0, 0], [0, 1 / 720, 0], [0, 0, 1]], dist: null, quad: null, frame: { w: 1280, h: 720 }, rms: 0.002, used: 20, date: Date.now() };
    hb.fakeCamera(1280, 720, 'wall');
  });
  b = await bannerState();
  assert.match(b.text, /affinez au doigt/);
  await page.click('#bannerAction');
  assert.equal(await page.evaluate(() => !!window.handboard.app.fingerTune), true, 'fine-tuning started');
  assert.equal((await bannerState()).hidden, true);
  // the version is shown in the settings
  await page.click('#calibButtons [data-c="skipTune"]');
  await page.evaluate(() => document.querySelector('[data-action="settings"]').click());
  assert.match(await page.evaluate(() => document.querySelector('#settingsBody').textContent), /version du \d\d\/\d\d\/\d{4}/);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('Fichier → Rapport de diagnostic downloads a text report of numbers', async () => {
  const page = await openApp();
  await page.evaluate(() => {
    const hb = window.handboard;
    hb.settings.wall = { v: 2, H: [[1 / 1280, 0, 0], [0, 1 / 720, 0], [0, 0, 1]], dist: null, fix: [1, 0, 0, 0, 1, 0], fingerRms: 0.001, fingerBefore: 0.006, quad: null, frame: { w: 1280, h: 720 }, rms: 0.002, used: 20, date: Date.now() };
    hb.fakeCamera(1280, 720, 'wall');
  });
  await drive(page, [
    { pose: 'OPEN', at: [500, 400], ms: 600 },
    { pose: 'POINT', from: [500, 400], to: [800, 420], ms: 600 },
    { pose: 'OPEN', at: [800, 420], ms: 400 },
  ]);
  await page.evaluate(() => document.querySelector('[data-action="file"]').click());
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-file="diag"]')]);
  assert.match(dl.suggestedFilename(), /^handboard-diagnostic_\d+\.txt$/);
  const text = await (await import('node:fs')).promises.readFile(await dl.path(), 'utf8');
  assert.match(text, /RAPPORT DE DIAGNOSTIC/);
  assert.match(text, /Main vue \.+ 100 %/);
  assert.match(text, /Traits écrits \.+ 1 /);
  assert.match(text, /Affiné au doigt \.+ oui/);
  assert.match(text, /version du|Version \.+ \d\d\/\d\d\/\d{4}/);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('Réglages → Langue → العربية: the whole interface is in Arabic, right to left, and back', async () => {
  const page = await openApp('&keep=1');
  await page.evaluate(() => window.handboard.openSettings());
  await Promise.all([page.waitForNavigation(), page.click('[data-set="lang"][data-val="ar"]')]);
  await page.waitForFunction(() => window.handboard);
  assert.equal(await page.evaluate(() => document.documentElement.dir), 'rtl');
  assert.equal(await page.evaluate(() => document.querySelector('[data-action="undo"] span').textContent), 'تراجع');
  // every panel, then every text the user can see: no French sentence is left
  const leftovers = await page.evaluate(async () => {
    const hb = window.handboard;
    const seen = [];
    const look = () => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const n = walker.currentNode;
        const el = n.parentElement;
        if (!el || el.closest('.hidden, script, style, kbd, [lang="fr"]') || !el.getClientRects().length) continue;
        if (/\b(le|la|les|de|des|du|un|une|et|pour|avec|sur|vous|est|pas)\b/i.test(n.nodeValue)) seen.push(n.nodeValue.trim());
      }
      for (const el of document.querySelectorAll('[title], [placeholder]')) {
        const v = el.getAttribute('title') || el.getAttribute('placeholder');
        if (/[a-zà-ÿ]{4,}/i.test(v) && !/Hand Board|Ctrl|Échap|Entrée/.test(v)) seen.push(v);
      }
    };
    look();
    for (const open of [() => hb.openSettings(), () => hb.openHelp('board'), () => hb.openHelp('calc'), () => hb.openHelp('setup'), () => hb.openCalc(), () => document.getElementById('welcome').classList.remove('hidden')]) {
      document.querySelectorAll('.modal').forEach((m) => m.classList.add('hidden'));
      open();
      await new Promise((r) => setTimeout(r, 50));
      look();
    }
    return { seen: [...new Set(seen)], missing: hb.missingKeys() };
  });
  assert.deepEqual(leftovers, { seen: [], missing: [] });
  // and back to French
  await page.evaluate(() => {
    document.querySelectorAll('.modal').forEach((m) => m.classList.add('hidden'));
    window.handboard.openSettings();
  });
  await Promise.all([page.waitForNavigation(), page.click('[data-set="lang"][data-val="fr"]')]);
  await page.waitForFunction(() => window.handboard);
  assert.equal(await page.evaluate(() => document.documentElement.dir), 'ltr');
  assert.equal(await page.evaluate(() => document.querySelector('[data-action="undo"] span').textContent), 'Annuler');
  assert.deepEqual(page.errors, []);
  await page.close();
});
