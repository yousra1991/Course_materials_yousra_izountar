// The interface must fit on the screens found in classrooms, without scrolling: a hand cannot
// scroll, and a button cut by the edge of the screen cannot be reached. Run: npm run test:e2e
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startServer } from '../../tools/serve.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(import.meta.url)('playwright');
const PORT = 8890 + Math.floor(Math.random() * 100);
let server;
let browser;

// full HD, laptop 16:9, laptop with a maximised window (taskbar + title bar), old XGA projector, 720p projector
const SCREENS = [
  [1920, 1080],
  [1600, 900],
  [1366, 768],
  [1366, 690],
  [1280, 800],
  [1280, 720],
  [1024, 768],
];

before(async () => {
  server = await startServer(PORT, path.join(here, '..', '..', 'app'));
  browser = await chromium.launch();
});
after(async () => {
  await browser.close();
  server.close();
});

// Boxes of the elements that must be entirely on screen, and the scroll state of the modals.
async function measure(page) {
  return page.evaluate(() => {
    const box = (sel) => {
      const el = document.querySelector(sel);
      if (!el || el.closest('.hidden')) return null;
      const r = el.getBoundingClientRect();
      return { l: r.left, t: r.top, r: r.right, b: r.bottom };
    };
    return { tools: box('#tools'), bar: box('#bar'), status: box('#status') };
  });
}

const inside = (b, W, H, what) => {
  assert.ok(b, `${what} is shown`);
  assert.ok(b.l >= 0 && b.t >= 0 && b.r <= W + 0.5 && b.b <= H + 0.5, `${what} ${JSON.stringify(b)} fits in ${W}x${H}`);
};
const apart = (a, b, what) => assert.ok(a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t, `${what} do not overlap`);

// the Arabic interface is tested on every screen too: its texts have other lengths
for (const lang of ['fr', 'ar'])
for (const [W, H] of SCREENS) {
  test(`everything fits on a ${W} x ${H} screen (${lang})`, async () => {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${PORT}/?test=1&fresh=1&lang=${lang}`);
    await page.waitForFunction(() => window.handboard);
    const m = await measure(page);
    inside(m.tools, W, H, 'toolbar');
    inside(m.bar, W, H, 'bottom bar');
    inside(m.status, W, H, 'status');
    apart(m.tools, m.bar, 'toolbar and bottom bar');
    apart(m.status, m.bar, 'status and bottom bar');

    // calculator, then its exercises: every key and button above the bottom bar
    await page.evaluate(() => window.handboard.openCalc());
    for (const mode of ['calculator', 'exercises']) {
      if (mode === 'exercises') await page.evaluate(() => window.handboard.exoStart('mul'));
      const calc = await page.evaluate(() => {
        const r = (el) => el.getBoundingClientRect();
        const panel = r(document.getElementById('calc'));
        const items = [...document.querySelectorAll('#calcKeys button, .calcFoot button, #calcScreen, #calcSee, [data-calc-close], #calcExo:not(.hidden) button')].map(r);
        return { panel: { l: panel.left, t: panel.top, r: panel.right, b: panel.bottom }, lowest: Math.max(...items.map((b) => b.bottom)), bar: r(document.getElementById('bar')).top };
      });
      inside(calc.panel, W, H, mode);
      assert.ok(calc.lowest <= calc.panel.b - 4, `${mode}: content (${calc.lowest}) inside its panel (${calc.panel.b})`);
      assert.ok(calc.panel.b <= calc.bar, `${mode} above the bottom bar`);
    }
    await page.evaluate(() => window.handboard.closeCalc());

    // the step banner (writing zone) beside the camera preview; the calibration message above its buttons
    const extra = await page.evaluate(() => {
      const tr = window.handboard.tr;
      document.getElementById('bannerText').textContent = tr('✋ Mettez la main en HAUT À GAUCHE de la zone où vous voulez écrire, puis pincez (pouce + index).');
      document.getElementById('banner').classList.remove('hidden');
      document.getElementById('preview').classList.remove('hidden');
      const box = (id) => {
        const r = document.getElementById(id).getBoundingClientRect();
        return { l: r.left, t: r.top, r: r.right, b: r.bottom };
      };
      const out = { banner: box('banner'), preview: box('preview'), status: box('status'), tools: box('tools') };
      document.getElementById('banner').classList.add('hidden');
      document.getElementById('preview').classList.add('hidden');
      document.getElementById('calib').classList.remove('hidden');
      const why = tr('La calibration n’a pas réussi : {why}{seen}.', { why: tr('la webcam n’a pas vu assez de points'), seen: tr(' ({n} points vus sur {all})', { n: 0, all: 20 }) });
      document.getElementById('calibMsg').innerHTML = `${why}<br><small>${tr('Vérifiez que la webcam voit toute l’image projetée, qu’elle ne bouge pas et que personne ne passe devant. Baissez la lumière si l’image est pâle.')}</small>`;
      document.getElementById('calibButtons').innerHTML = `<button class="primary">${tr('Réessayer')}</button><button>${tr('4 coins à la souris')}</button><button>${tr('cancel|Annuler')}</button>`;
      out.msg = box('calibMsg');
      out.buttons = box('calibButtons');
      document.getElementById('calib').classList.add('hidden');
      return out;
    });
    inside(extra.banner, W, H, 'banner');
    apart(extra.banner, extra.preview, 'banner and camera preview');
    apart(extra.banner, extra.status, 'banner and status');
    apart(extra.banner, extra.tools, 'banner and toolbar');
    inside(extra.msg, W, H, 'calibration message');
    inside(extra.buttons, W, H, 'calibration buttons');
    apart(extra.msg, extra.buttons, 'calibration message and buttons');

    // modals: nothing to scroll, close button on screen
    const modals = [
      ['welcome', () => document.getElementById('welcome').classList.remove('hidden')],
      ['settings', () => window.handboard.openSettings()],
      ['help board', () => window.handboard.openHelp('board')],
      ['help calc', () => window.handboard.openHelp('calc')],
      ['help setup', () => window.handboard.openHelp('setup')],
    ];
    for (const [name, open] of modals) {
      await page.evaluate(open);
      const s = await page.evaluate(() => {
        const sheet = [...document.querySelectorAll('.modal')].find((m) => !m.classList.contains('hidden')).querySelector('.sheet');
        const r = sheet.getBoundingClientRect();
        return { over: sheet.scrollHeight - sheet.clientHeight, b: { l: r.left, t: r.top, r: r.right, b: r.bottom } };
      });
      inside(s.b, W, H, name);
      assert.ok(s.over <= 2, `${name}: ${s.over}px would need scrolling`);
      await page.evaluate(() => document.querySelectorAll('.modal').forEach((m) => m.classList.add('hidden')));
    }
    assert.deepEqual(errors, []);
    await page.close();
  });
}
