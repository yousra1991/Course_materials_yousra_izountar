// files.js — open a PDF or a picture as board pages, save a page as PNG, save the whole board
// as PDF. Imported pages are pictures kept in IndexedDB; only the pages near the current one
// are decoded in memory (a 60-page PDF stays light).

import { W, H, newId, newPage } from './boardmodel.js';
import { drawPage } from './board.js';
import { saveImage, loadImage } from './store.js';
import { tr } from './i18n.js';

const MAX_PAGES = 120;
const PAGE_PX = 2048; // longest side of an imported page picture

// ------------------------------------------------------------------ decoded picture cache
export class ImageCache {
  constructor(board, max = 8) {
    this.board = board; // BoardView: board.images is the map the drawing code reads
    this.max = max;
    this.order = [];
    this.pending = new Map();
  }

  touch(id) {
    const i = this.order.indexOf(id);
    if (i >= 0) this.order.splice(i, 1);
    this.order.push(id);
  }

  put(id, bmp, keep = []) {
    this.board.images.set(id, bmp);
    this.touch(id);
    this.evict(keep);
  }

  evict(keep = []) {
    const k = new Set(keep);
    while (this.order.length > this.max) {
      const idx = this.order.findIndex((id) => !k.has(id));
      if (idx < 0) break;
      const [id] = this.order.splice(idx, 1);
      const b = this.board.images.get(id);
      if (b && b.close) b.close();
      this.board.images.delete(id);
    }
  }

  async get(id, keep = []) {
    if (this.board.images.has(id)) {
      this.touch(id);
      return this.board.images.get(id);
    }
    if (this.pending.has(id)) return this.pending.get(id);
    const p = (async () => {
      const blob = await loadImage(id);
      if (!blob) return null;
      const bmp = await createImageBitmap(blob);
      this.put(id, bmp, keep);
      return bmp;
    })().finally(() => this.pending.delete(id));
    this.pending.set(id, p);
    return p;
  }

  // Loads the pictures of a page (and of its neighbours, ahead of time). True if one was loaded.
  async ensure(pages, index) {
    const ids = (i) => {
      const p = pages[i];
      if (!p) return [];
      const out = [];
      if (p.bg && p.bg.type === 'image') out.push(p.bg.src);
      for (const o of p.objects) if (o.type === 'image') out.push(o.src);
      return out;
    };
    const keep = [...ids(index), ...ids(index - 1), ...ids(index + 1)];
    const missing = ids(index).filter((id) => !this.board.images.has(id));
    await Promise.all(missing.map((id) => this.get(id, keep).catch(() => null)));
    for (const id of [...ids(index + 1), ...ids(index - 1)]) if (!this.board.images.has(id)) this.get(id, keep).catch(() => null);
    return missing.length > 0;
  }
}

// ------------------------------------------------------------------ import
let pdfjsPromise = null;
function pdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import('../vendor/pdfjs/pdf.min.mjs').then((lib) => {
      lib.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
      return lib;
    });
  }
  return pdfjsPromise;
}

const toBlob = (canvas, type = 'image/jpeg', q = 0.9) => new Promise((r) => canvas.toBlob(r, type, q));

async function pictureToPage(blob, cache) {
  const id = newId('img');
  await saveImage(id, blob);
  const bmp = await createImageBitmap(blob);
  const page = newPage('white');
  page.bg = { type: 'image', src: id, w: bmp.width, h: bmp.height };
  cache.put(id, bmp, [id]);
  return page;
}

// Opens a PDF or a picture file; returns the new pages (to insert after the current one).
export async function importFile(file, cache, progress = () => {}) {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (!isPdf) {
    if (!file.type.startsWith('image/')) throw new Error(tr('Format non pris en charge : choisissez un PDF ou une image.'));
    // pictures bigger than PAGE_PX are reduced (memory)
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, PAGE_PX / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    const blob = await toBlob(c, 'image/jpeg', 0.92);
    return { pages: [await pictureToPage(blob, cache)], total: 1, kept: 1 };
  }
  const lib = await pdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  const task = lib.getDocument({ data, isEvalSupported: false });
  const pdf = await task.promise;
  const n = Math.min(pdf.numPages, MAX_PAGES);
  const pages = [];
  for (let i = 1; i <= n; i++) {
    progress(i, n);
    const page = await pdf.getPage(i);
    const v1 = page.getViewport({ scale: 1 });
    // fit the page in the board shape at PAGE_PX, sharp enough for a 1080p projector
    const scale = Math.min(PAGE_PX / v1.width, (PAGE_PX * H) / W / v1.height);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport, background: '#ffffff' }).promise;
    const blob = await toBlob(canvas, 'image/jpeg', 0.9);
    pages.push(await pictureToPage(blob, cache));
    page.cleanup();
  }
  const total = pdf.numPages;
  await task.destroy();
  return { pages, total, kept: n };
}

// ------------------------------------------------------------------ export
function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function renderPage(page, images, scale) {
  const c = document.createElement('canvas');
  c.width = Math.round(W * scale);
  c.height = Math.round(H * scale);
  const ctx = c.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  drawPage(ctx, page, images);
  return c;
}

const stamp = () => {
  const d = new Date();
  const z = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}h${z(d.getMinutes())}`;
};

export async function exportPNG(model, cache) {
  await cache.ensure(model.pages, model.current);
  const c = renderPage(model.page, cache.board.images, 1.2); // 1920 x 1080
  const blob = await toBlob(c, 'image/png');
  download(blob, `tableau_page-${model.current + 1}_${stamp()}.png`);
}

export async function exportPDF(model, cache, progress = () => {}) {
  const jsPDF = window.jspdf && window.jspdf.jsPDF;
  if (!jsPDF) throw new Error(tr('Module PDF non chargé.'));
  // 960 x 540 pt = the usual 16:9 slide size
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: [960, 540], compress: true });
  for (let i = 0; i < model.pages.length; i++) {
    progress(i + 1, model.pages.length);
    await cache.ensure(model.pages, i);
    const c = renderPage(model.pages[i], cache.board.images, 1.25); // 2000 x 1125
    if (i > 0) doc.addPage([960, 540], 'landscape');
    doc.addImage(c.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, 960, 540, undefined, 'FAST');
  }
  download(doc.output('blob'), `tableau_${stamp()}.pdf`);
  await cache.ensure(model.pages, model.current);
}
