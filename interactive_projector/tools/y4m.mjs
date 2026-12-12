// Photo -> y4m video file (YUV 4:2:0) for Chromium's fake webcam:
//   chromium --use-fake-device-for-media-stream --use-file-for-fake-video-capture=hand.y4m
// The photo is decoded by the browser itself, so no image library is needed.
// Usage: node tools/y4m.mjs photo.jpg out.y4m
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');

export async function makeY4m(photo, out, { W = 1280, H = 720, frames = 4, fill = 0.92 } = {}) {
  const b = await chromium.launch();
  const p = await b.newPage();
  const url = 'data:image/jpeg;base64,' + fs.readFileSync(photo).toString('base64');
  const b64 = await p.evaluate(async ([u, w, h, f]) => {
    const img = new Image();
    img.src = u;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#8b95a5';
    ctx.fillRect(0, 0, w, h);
    const k = Math.min(w / img.width, h / img.height) * f;
    ctx.drawImage(img, (w - img.width * k) / 2, (h - img.height * k) / 2, img.width * k, img.height * k);
    const d = ctx.getImageData(0, 0, w, h).data;
    let s = '';
    for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode.apply(null, d.subarray(i, i + 0x8000));
    return btoa(s);
  }, [url, W, H, fill]);
  await b.close();
  fs.writeFileSync(out, rgbaToY4m(Buffer.from(b64, 'base64'), W, H, frames));
}

// RGBA pixels (W x H) -> y4m bytes, the same picture repeated `frames` times.
export function rgbaToY4m(rgba, W, H, frames = 4) {
  const Y = Buffer.alloc(W * H);
  const U = Buffer.alloc((W * H) / 4);
  const V = Buffer.alloc((W * H) / 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      Y[y * W + x] = Math.round(0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]);
    }
  }
  for (let y = 0; y < H; y += 2) {
    for (let x = 0; x < W; x += 2) {
      let r = 0;
      let g = 0;
      let bl = 0;
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const i = ((y + dy) * W + x + dx) * 4;
        r += rgba[i] / 4;
        g += rgba[i + 1] / 4;
        bl += rgba[i + 2] / 4;
      }
      const j = (y / 2) * (W / 2) + x / 2;
      U[j] = Math.max(0, Math.min(255, Math.round(-0.1687 * r - 0.3313 * g + 0.5 * bl + 128)));
      V[j] = Math.max(0, Math.min(255, Math.round(0.5 * r - 0.4187 * g - 0.0813 * bl + 128)));
    }
  }
  const parts = [Buffer.from(`YUV4MPEG2 W${W} H${H} F15:1 Ip A1:1 C420jpeg\n`)];
  for (let f = 0; f < frames; f++) parts.push(Buffer.from('FRAME\n'), Y, U, V);
  return Buffer.concat(parts);
}


if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  makeY4m(process.argv[2], process.argv[3]).then(() => console.log('written', process.argv[3]));
}
