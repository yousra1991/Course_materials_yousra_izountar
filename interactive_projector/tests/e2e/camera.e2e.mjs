// The real pipeline without a webcam: a photo of a hand becomes Chromium's fake camera (y4m
// file), and the real page must find the hand with MediaPipe and show the pose.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startServer } from '../../tools/serve.mjs';
import { makeY4m } from '../../tools/y4m.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(import.meta.url)('playwright');
const PORT = 8890 + Math.floor(Math.random() * 100);
const W = 1280;
const H = 720;
let server;
let tmp;

before(async () => {
  server = await startServer(PORT, path.join(here, '..', '..', 'app'));
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'handboard-'));
});
after(() => {
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

async function runWithPhoto(photo, expectPose) {
  const y4m = path.join(tmp, path.basename(photo) + '.y4m');
  await makeY4m(path.join(here, '..', 'fixtures', 'photos', photo), y4m);
  const browser = await chromium.launch({
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${y4m}`],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${PORT}/?test=1&camera=1&mode=air&delegate=CPU`);
  await page.waitForFunction(() => window.handboard && window.handboard.app.camOn, null, { timeout: 30000 });
  await page.waitForFunction(() => {
    const o = window.handboard.app.lastOut;
    return o && o.hands.length > 0 && o.cursor && o.cursor.pose;
  }, null, { timeout: 30000 });
  await page.waitForTimeout(600);
  const r = await page.evaluate(() => {
    const hb = window.handboard;
    const o = hb.app.lastOut;
    return { pose: o.cursor.pose, n: o.hands.length, size: o.active ? o.active.m.size2 : 0, frame: [hb.app.fw, hb.app.fh], status: hb.snapshot().status, delegate: hb.tracker.delegate, ms: hb.tracker.ms };
  });
  await browser.close();
  assert.deepEqual(errors, []);
  assert.deepEqual(r.frame, [W, H]);
  assert.equal(r.delegate, 'CPU');
  assert.equal(r.n, 1);
  assert.equal(r.pose, expectPose, JSON.stringify(r));
  assert.match(r.status, /Main détectée/);
  return r;
}

test('a real pointing hand seen by the fake webcam is found and classified', async () => {
  const r = await runWithPhoto('pointing_up.jpg', 'POINT');
  assert.ok(r.size > 40, 'hand size in camera pixels');
});

test('a real victory hand gives TWO', async () => {
  await runWithPhoto('victory.jpg', 'TWO');
});
