// End-to-end tests of the hand control of the course pages (app/js/pagehand.js) in the SSD (XML)
// course decks and the SSD labs page, with synthetic hands. Served as the launchers do: the board
// at /, the course folder (the repository) under /cours/. The web fonts are blocked (offline).
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { makeY4m } from '../../tools/y4m.mjs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startServer } from '../../tools/serve.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.join(here, '..', '..', '..');
const { chromium } = createRequire(import.meta.url)('playwright');
const PORT = 8990 + Math.floor(Math.random() * 100);
let server;
let browser;

before(async () => {
  server = await startServer(PORT, path.join(here, '..', '..', 'app'), REPO);
  browser = await chromium.launch();
});
after(async () => {
  await browser.close();
  server.close();
});

// In-page driver: places synthetic hands so the cursor (knuckles, mirrored Mode Air zone) lands
// on screen points or on the centre of an element, and feeds them to window.pageHand.
const DRIVER = `window.drive = async function (steps) {
  const ph = window.pageHand;
  const { synthHand, distanceForSize } = await import('/js/synth.js');
  const D = distanceForSize(90);
  let t = ph._t || 1000;
  const z = ph.zone;
  const camFor = ([sx, sy]) => [z.x + (1 - sx / innerWidth) * z.w, z.y + (sy / innerHeight) * z.h];
  const handAt = (pose, sxy) => {
    const target = camFor(sxy);
    let c = target.slice();
    for (let i = 0; i < 3; i++) {
      const h = synthHand(pose, { center: c, distance: D });
      const k = [(h.image[5][0] + h.image[9][0]) / 2, (h.image[5][1] + h.image[9][1]) / 2];
      c = [c[0] + target[0] - k[0], c[1] + target[1] - k[1]];
    }
    return synthHand(pose, { center: c, distance: D });
  };
  const where = (at) => {
    if (typeof at !== 'string') return at;
    const r = document.querySelector(at).getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  };
  const seen = [];
  for (const s of steps) {
    const n = Math.max(1, Math.round(s.ms / 33));
    const a = where(s.at || s.from);
    const b = where(s.to || s.at || s.from);
    for (let i = 0; i < n; i++) {
      const f = n > 1 ? i / (n - 1) : 1;
      const p = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
      ph.step(t, s.pose ? [handAt(s.pose, p)] : []);
      seen.push(...ph.events.map((e) => (e.type === 'action' ? 'action:' + e.name : e.type)));
      t += 33;
    }
  }
  ph._t = t;
  return { ...ph.snapshot(), seen };
};`;

async function open(url) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/ERR_|Failed to load resource/.test(m.text())) errors.push(m.text());
  });
  await page.route(/fonts\.(googleapis|gstatic)\.com|script\.google\.com/, (r) => r.abort());
  await page.goto(`http://127.0.0.1:${PORT}/cours${url}`);
  await page.waitForFunction(() => window.pageHand && document.getElementById('ph-go'));
  await page.addScriptTag({ content: DRIVER });
  await page.evaluate(() => window.pageHand.fakeCamera(1280, 720));
  page.errors = errors;
  return page;
}
const drive = (page, steps) => page.evaluate((s) => window.drive(s), steps);
const tap = (at) => [
  { pose: 'OPEN', at, ms: 230 },
  { pose: 'PINCH', at, ms: 130 },
  { pose: 'OPEN', at, ms: 230 },
];
function line(pts, ms = 200) {
  const steps = [{ pose: 'OPEN', at: pts[0], ms: 300 }, { pose: 'PINCH', at: pts[0], ms: 130 }];
  for (let i = 1; i < pts.length; i++) steps.push({ pose: 'PINCH', from: pts[i - 1], to: pts[i], ms });
  steps.push({ pose: 'PINCH', at: pts[pts.length - 1], ms: 130 }, { pose: 'OPEN', at: pts[pts.length - 1], ms: 300 });
  return steps;
}

test('SSD course deck: the hand writes on a slide, swipes, clicks, undoes and changes the colour', async () => {
  const page = await open('/lectures/ssd/chapter5.html#3');
  assert.equal(await page.evaluate(() => window.SSDDeck.cur), 2);
  assert.equal(await page.locator('#ph-go').textContent(), '✋ Main');

  // a line on the slide is kept for this slide only
  let s = await drive(page, line([[500, 450], [800, 470], [1000, 600]]));
  assert.equal(s.strokes, 1, 'one line on slide 3');
  assert.equal(s.key, 'slide:2');

  // ✌️ fast to the left: next slide (no ink there); to the right: back, the line is still there
  s = await drive(page, [{ pose: 'TWO', at: [1100, 450], ms: 260 }, { pose: 'TWO', from: [1100, 450], to: [450, 460], ms: 200 }, { pose: 'OPEN', at: [450, 460], ms: 1000 }]);
  assert.ok(s.seen.includes('action:nextPage'), s.seen.join(','));
  assert.equal(s.slide, 3);
  assert.equal(s.strokes, 0);
  s = await drive(page, [{ pose: 'TWO', at: [450, 450], ms: 260 }, { pose: 'TWO', from: [450, 450], to: [1100, 460], ms: 200 }, { pose: 'OPEN', at: [1100, 460], ms: 1000 }]);
  assert.equal(s.slide, 2);
  assert.equal(s.strokes, 1);

  // 👎 held: the line goes; 👍 held: it comes back
  s = await drive(page, [{ pose: 'THUMB_DOWN', at: [800, 500], ms: 1300 }, { pose: 'OPEN', at: [800, 500], ms: 300 }]);
  assert.equal(s.strokes, 0, 'undo ' + s.seen.join(',') + ' ' + s.pose);
  s = await drive(page, [{ pose: 'THUMB_UP', at: [800, 500], ms: 1300 }, { pose: 'OPEN', at: [800, 500], ms: 300 }]);
  assert.equal(s.strokes, 1, 'redo');

  // 3 fingers held: next colour
  s = await drive(page, [{ pose: 'THREE', at: [800, 500], ms: 1300 }, { pose: 'OPEN', at: [800, 500], ms: 300 }]);
  assert.equal(s.color, 1);

  // a short pinch on the deck's ▶ button clicks it
  s = await drive(page, tap('#ctl button[data-a="next"]'));
  assert.ok(s.seen.includes('uiClick'), s.seen.join(','));
  assert.equal(s.slide, 3);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('SSD course deck: a pinch on a Try box puts the text cursor in it, and its Run button works', async () => {
  const page = await open('/lectures/ssd/chapter5.html');
  const k = await page.evaluate(() => {
    const sl = [...document.querySelectorAll('#stage > .slide')];
    const i = sl.findIndex((x) => x.querySelector('.try textarea'));
    window.SSDDeck.show(i);
    return i;
  });
  assert.ok(k > 0);
  const box = '.slide.on .try textarea';
  let s = await drive(page, tap(box));
  assert.ok(s.seen.includes('uiClick'));
  assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.matches('.slide.on .try textarea')), true);
  assert.equal(s.strokes, 0, 'the pinch clicked, it did not write');
  // ▶ Run, pinched: the XPath runs on library.xml (the lab platform's engine) and shows a result
  await drive(page, tap('.slide.on .try button.go'));
  await page.waitForFunction(() => {
    const o = document.querySelector('.slide.on .try .out');
    return o && !/Ctrl\+Enter/.test(o.textContent) && o.textContent.trim().length > 0;
  }, null, { timeout: 15000 });
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('SSD labs page: the hand button is there, ✌️ scrolls the page and the ink stays on the text', async () => {
  const page = await open('/Labs/ssd/ssd-lab.html');
  await page.evaluate(() => {
    const d = document.createElement('div');
    d.style.height = '3000px';
    document.body.appendChild(d);
    scrollTo(0, 0);
  });
  let s = await drive(page, line([[600, 400], [900, 420]]));
  assert.equal(s.key, 'page');
  assert.equal(s.strokes, 1);
  // ✌️ moved up slowly: the page scrolls down (the content follows the hand)
  s = await drive(page, [{ pose: 'TWO', at: [800, 700], ms: 260 }, { pose: 'TWO', from: [800, 700], to: [800, 300], ms: 1000 }, { pose: 'OPEN', at: [800, 300], ms: 200 }]);
  const y = await page.evaluate(() => scrollY);
  assert.ok(y > 300, 'scrolled ' + y);
  assert.ok(!s.seen.includes('action:nextPage') && !s.seen.includes('action:prevPage'));
  assert.equal(s.strokes, 1);
  await page.close();
});

test('SSD course deck: the ✋ button starts the real webcam pipeline (fake camera: a photo of a hand)', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pagehand-'));
  const y4m = path.join(tmp, 'pointing.y4m');
  await makeY4m(path.join(here, '..', 'fixtures', 'photos', 'pointing_up.jpg'), y4m);
  const b = await chromium.launch({
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${y4m}`],
  });
  try {
    const page = await b.newPage({ viewport: { width: 1600, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await page.goto(`http://127.0.0.1:${PORT}/cours/lectures/ssd/chapter2.html`);
    // the board's settings are shared (same origin): run on the CPU like the other camera tests
    await page.evaluate(() => localStorage.setItem('handboard.settings.v1', JSON.stringify({ delegate: 'CPU' })));
    await page.waitForFunction(() => window.pageHand);
    await page.click('#ph-go');
    await page.waitForFunction(() => window.pageHand.camOn && window.pageHand.engine.pose === 'POINT', null, { timeout: 30000 });
    assert.equal(await page.locator('#ph-cur').isVisible(), true);
    assert.match(await page.locator('#ph-status').textContent(), /Main détectée/);
    // the camera picture is never put in the page
    assert.equal(await page.evaluate(() => document.querySelectorAll('canvas:not(#ph-ink)').length), 0);
    await page.click('#ph-go');
    assert.equal(await page.evaluate(() => window.pageHand.camOn), false);
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('local use: the board opens the courses (Fichier → Mes cours), a pinch opens a chapter, 🖍️ Tableau comes back', async () => {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.goto(`http://127.0.0.1:${PORT}/?test=1`);
  await page.waitForFunction(() => window.handboard);
  await page.evaluate(() => window.handboard.doAction('file'));
  await page.click('[data-file="courses"]');
  await page.waitForURL(/\/cours\/$/);
  // the course portal has the hand too
  await page.waitForFunction(() => window.pageHand && document.getElementById('ph-board'));
  await page.addScriptTag({ content: DRIVER });
  await page.evaluate(() => window.pageHand.fakeCamera(1280, 720));
  // the list of the XML lectures (the portal's own hash), then chapter 5 by hand: a link to a new
  // tab opens in this window, as a hand click cannot open a new tab
  await page.evaluate(() => {
    /* global DATA, TYPES */
    DATA.forEach((sp, si) => sp.modules.forEach((m, mi) => TYPES.forEach((t, ti) => {
      if ((m[t.key] || []).some((f) => f.f === 'lectures/ssd/chapter5.html')) location.hash = `${si}/${mi}/${ti}`;
    })));
  });
  await page.waitForSelector('a[href="lectures/ssd/chapter5.html"]');
  await page.evaluate(() => (document.querySelector('a[href="lectures/ssd/chapter5.html"]').id = 'ch5'));
  await drive(page, tap('#ch5'));
  await page.waitForURL(/chapter5\.html/);
  await page.waitForFunction(() => window.SSDDeck && window.pageHand);
  assert.equal(await page.locator('#ph-board').count(), 1);
  await page.click('#ph-go').catch(() => {}); // no webcam here: the start fails quietly
  await page.evaluate(() => window.pageHand.stop());
  await page.evaluate(() => (document.getElementById('ph-bar').hidden = false));
  await page.click('#ph-board');
  await page.waitForURL(`http://127.0.0.1:${PORT}/`);
  await page.waitForFunction(() => window.handboard || document.getElementById('board'));
  assert.deepEqual(errors, []);
  await page.close();
});
