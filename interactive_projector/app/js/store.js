// store.js — what Hand Board remembers on this PC (nothing leaves it):
//   settings  -> localStorage (small)
//   the board -> IndexedDB (pages, strokes, and the pictures of imported PDF pages as Blobs)
// Camera frames are never stored.

const SETTINGS_KEY = 'handboard.settings.v1';

export const DEFAULT_SETTINGS = {
  mode: null, // 'air' | 'wall' | 'mouse' (null = first launch: the welcome screen asks)
  cameraId: '',
  resolution: 720,
  zoneSize: 'medium', // Mode Air: small | medium | large | custom
  zone: null, // Mode Air custom zone, relative to the frame {x, y, w, h}
  mirror: true, // Mode Air: the picture works like a looking-glass
  wall: null, // Mode Mur: {H, quad, frame: {w, h}, rms, used, date}
  wallPen: 'point', // Mode Mur: 'point' (the index alone writes) | 'pinch' (thumb + index)
  smoothing: 'normal', // fast | normal | steady
  delegate: 'auto', // auto | GPU | CPU
  sound: true,
  beautify: true, // "Formes nettes": hand-drawn lines, circles, boxes... become clean shapes
  neatInk: false, // "Écriture nette": handwritten digits and letters become typed text after a pause
  twoHands: 'zoom', // both hands: 'zoom' (pinch with both to zoom) | 'writers' (two people write) | 'off'
  lang: 'fr', // interface language: 'fr' | 'ar'
  preview: false,
};

export function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    return { ...DEFAULT_SETTINGS, ...s };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* private mode: settings live for this session only */
  }
}

// ------------------------------------------------------------------ IndexedDB
const DB_NAME = 'handboard';
let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    if (!('indexedDB' in window)) {
      resolve(null);
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('docs')) db.createObjectStore('docs');
      if (!db.objectStoreNames.contains('images')) db.createObjectStore('images');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
  });
  return dbPromise;
}

function tx(db, store, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let out;
    Promise.resolve(fn(s)).then((v) => {
      out = v;
    });
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

const reqP = (r) => new Promise((resolve, reject) => {
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});

export async function saveImage(id, blob) {
  const db = await openDb();
  if (!db) return false;
  await tx(db, 'images', 'readwrite', (s) => s.put(blob, id));
  return true;
}

export async function loadImage(id) {
  const db = await openDb();
  if (!db) return null;
  let r = null;
  await tx(db, 'images', 'readonly', async (s) => {
    r = await reqP(s.get(id));
  });
  return r;
}

export async function saveDoc(data) {
  const db = await openDb();
  if (!db) return false;
  await tx(db, 'docs', 'readwrite', (s) => s.put({ ...data, savedAt: Date.now() }, 'current'));
  return true;
}

export async function loadDoc() {
  const db = await openDb();
  if (!db) return null;
  let r = null;
  await tx(db, 'docs', 'readonly', async (s) => {
    r = await reqP(s.get('current'));
  });
  return r;
}

// Removes the pictures no page uses any more (after "new board" or deleted PDF pages).
export async function pruneImages(usedIds) {
  const db = await openDb();
  if (!db) return;
  const keep = new Set(usedIds);
  await tx(db, 'images', 'readwrite', async (s) => {
    const keys = await reqP(s.getAllKeys());
    for (const k of keys) if (!keep.has(k)) s.delete(k);
  });
}

// Ids of the pictures used by a document.
export function imageIds(doc) {
  const ids = new Set();
  for (const p of doc.pages) {
    if (p.bg && p.bg.type === 'image' && p.bg.src) ids.add(p.bg.src);
    for (const o of p.objects) if (o.type === 'image' && o.src) ids.add(o.src);
  }
  return [...ids];
}

// Saves the board a moment after the last change (and at once with flush()).
export class AutoSave {
  constructor(model, { delay = 900, onSaved = () => {} } = {}) {
    this.model = model;
    this.delay = delay;
    this.onSaved = onSaved;
    this.timer = null;
    this.enabled = true;
    model.on((ev) => {
      if (ev.live) return; // erasing in progress: saved at the end
      this.schedule();
    });
    window.addEventListener('pagehide', () => this.flush());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.flush();
    });
  }

  schedule() {
    if (!this.enabled) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), this.delay);
  }

  async flush() {
    clearTimeout(this.timer);
    this.timer = null;
    if (!this.enabled) return;
    try {
      await saveDoc(this.model.toJSON());
      this.onSaved();
    } catch (e) {
      console.warn('autosave', e);
    }
  }
}
