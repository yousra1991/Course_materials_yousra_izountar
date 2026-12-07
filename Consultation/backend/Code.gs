/**
 * Consultation des copies – CC IHM
 * Prof. Izountar Yousra
 *
 * A student types their student ID (matricule) on the GitHub page.
 * This web app looks in a PRIVATE Drive folder for the files whose name starts
 * with that ID and sends back only those files (paper copy, second scan, online test).
 *
 * The folder is never shared. The web app runs as the teacher ("Execute as: Me")
 * and is the only link between the page and the folder.
 *
 * Functions to run by hand from the editor:
 *   setup()       creates the private folder once and prints its address
 *   testFolder()  prints the number of files and the answer for TEST_ID
 */

const OPEN = true;              // false = the consultation is closed for everybody
const TEST_ID = '';             // type a student ID here, then run testFolder()

const FOLDER_NAME = 'Copies CC IHM (consultation - ne pas partager)';
const MAX_WRONG = 40;           // wrong IDs allowed in 10 minutes (all students together)
const WINDOW_S = 600;           // 10 minutes
const WRONG_SLEEP_MS = 1200;    // wait after each wrong ID

/* ---------- setup ---------- */

function setup() {
  const props = PropertiesService.getScriptProperties();
  let folder = null;
  const id = props.getProperty('FOLDER_ID');
  if (id) { try { folder = DriveApp.getFolderById(id); } catch (e) { folder = null; } }
  if (!folder) {
    const it = DriveApp.getFoldersByName(FOLDER_NAME);
    folder = it.hasNext() ? it.next() : DriveApp.createFolder(FOLDER_NAME);
    props.setProperty('FOLDER_ID', folder.getId());
  }
  console.log('Folder: ' + folder.getName());
  console.log('Upload the copies here: ' + folder.getUrl());
  console.log('Do not share this folder.');
  return folder.getUrl();
}

function getFolder_() {
  const id = PropertiesService.getScriptProperties().getProperty('FOLDER_ID');
  if (!id) throw new Error('Run setup() first.');
  return DriveApp.getFolderById(id);
}

/* ---------- web app ---------- */

function doGet() {
  return json_({ ok: true, service: 'consultation' });
}

function doPost(e) {
  let req = {};
  try { req = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { req = {}; }
  if (req.action !== 'copy') return json_({ ok: false, error: 'format' });
  return json_(findCopy_(req.id));
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- the search ---------- */

function normId_(id) {
  return String(id == null ? '' : id).replace(/\s+/g, '').toUpperCase();
}

function keysFor_(id) {
  const keys = [id];
  if (/^\d+$/.test(id) && id.length > 8) keys.push(id.slice(-8));
  return keys;
}

function matches_(first, k) {
  return first === k || (k.length === 8 && first.length > 8 && first.slice(-8) === k);
}

/** Reads one file name. Returns null for any file that must never be sent. */
function parseName_(name) {
  const low = name.toLowerCase();
  if (low === 'index_notes.csv' || /^sans-matricule/i.test(name)) return null;
  let kind = null;
  if (/\.(jpe?g)$/i.test(name)) kind = 'jpg';
  else if (/\.html?$/i.test(name)) kind = 'html';
  if (!kind) return null;
  const base = name.replace(/\.[^.]+$/, '');
  const parts = base.split('_');
  const first = parts[0].toUpperCase();
  const lower = parts.map(function (p) { return p.toLowerCase(); });

  if (kind === 'jpg') {
    const i = lower.indexOf('papier');
    if (i < 1 || i + 1 >= parts.length) return null;
    const scan2 = lower.slice(i + 2).indexOf('scan2') >= 0;
    const v = parts[i + 1].toUpperCase();
    return {
      first: first, kind: 'jpg', order: scan2 ? 2 : 1,
      name: parts.slice(1, i).join(' '),
      title: 'Paper test, version ' + v + (scan2 ? ' (second scan)' : '')
    };
  }
  const j = lower.indexOf('en-ligne');
  if (j < 1 || j + 1 >= parts.length) return null;
  return {
    first: first, kind: 'html', order: 3,
    name: parts.slice(1, j).join(' '),
    title: 'Online test of 14/11, subject ' + parts[j + 1].toUpperCase()
  };
}

function wrongCount_(add) {
  const cache = CacheService.getScriptCache();
  const key = 'wrong_' + Math.floor(Date.now() / (WINDOW_S * 1000));
  let n = Number(cache.get(key) || 0);
  if (add) { n += 1; cache.put(key, String(n), WINDOW_S + 60); }
  return n;
}

function findCopy_(rawId) {
  if (!OPEN) return { ok: false, error: 'closed' };
  if (wrongCount_(false) > MAX_WRONG) return { ok: false, error: 'busy' };

  const id = normId_(rawId);
  if (!/^[A-Z0-9]{6,14}$/.test(id)) {
    wrongCount_(true);
    Utilities.sleep(WRONG_SLEEP_MS);
    return { ok: false, error: 'format' };
  }

  const folder = getFolder_();
  const seen = {};
  const found = [];
  keysFor_(id).forEach(function (k) {
    const it = folder.searchFiles("title contains '" + k + "' and trashed = false");
    while (it.hasNext()) {
      const f = it.next();
      const fid = f.getId();
      if (seen[fid]) continue;
      const info = parseName_(f.getName());
      if (!info || !matches_(info.first, k)) continue;
      seen[fid] = true;
      info.file = f;
      found.push(info);
    }
  });

  if (!found.length) {
    wrongCount_(true);
    Utilities.sleep(WRONG_SLEEP_MS);
    console.log('Consultation ' + id + ' -> not found');
    return { ok: false, error: 'none' };
  }

  found.sort(function (a, b) { return a.order - b.order || a.title.localeCompare(b.title); });
  let name = '';
  found.forEach(function (x) { if (x.name.length > name.length) name = x.name; });

  const items = found.map(function (x) {
    const blob = x.file.getBlob();
    return {
      kind: x.kind,
      title: x.title,
      data: x.kind === 'jpg' ? Utilities.base64Encode(blob.getBytes()) : blob.getDataAsString('UTF-8')
    };
  });

  console.log('Consultation ' + id + ' -> ' + name + ', ' + items.length + ' file(s)');
  return { ok: true, name: name, items: items };
}

/* ---------- check by hand ---------- */

function testFolder() {
  const folder = getFolder_();
  const it = folder.getFiles();
  let n = 0;
  while (it.hasNext()) { it.next(); n++; }
  console.log('Files in the folder: ' + n);
  if (!TEST_ID) { console.log('Type a student ID in TEST_ID at the top, then run testFolder again.'); return; }
  const r = findCopy_(TEST_ID);
  if (!r.ok) { console.log(TEST_ID + ' -> ' + r.error); return; }
  console.log(TEST_ID + ' -> ' + r.name);
  r.items.forEach(function (x) {
    console.log('  ' + x.title + ' (' + x.kind + ', ' + x.data.length + ' characters)');
  });
}
