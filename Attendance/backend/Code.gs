/**
 * Attendance with a session code - server
 * Izountar Yousra
 *
 * Bound to a Google Sheet (Extensions > Apps Script).
 * Published as a web app: Deploy > New deployment > Web app,
 * execute as me, access: anyone.
 *
 * The teacher opens a session from the dashboard: the server makes a short code.
 * The teacher shows the code on the datashow. Students type their name, their group and the code.
 * The code, the teacher key and the list of present students never reach the student page.
 */

var TEACHER_KEY = 'CHANGE-THIS-KEY';   // the key you type in the dashboard
var SH = { S: 'Settings', SE: 'Sessions', A: 'Attendance', L: 'Log' };

var SE_COLS = ['Id', 'Label', 'Groups', 'Code', 'Opened', 'ClosesAt', 'Status'];
var A_COLS  = ['Time', 'SessionId', 'Session', 'Name', 'Group', 'Device'];
var L_COLS  = ['Time', 'Device', 'Event'];

var DEFAULTS = [
  ['Title', 'Attendance', 'Title shown to the students'],
  ['Groups', 'G1,G2,G3,G4,G5,G6,G7,G8,G9,G10', 'Groups offered in the list, separated by commas'],
  ['CodeLength', 4, 'Number of characters of the session code (4 to 8)'],
  ['Minutes', 15, 'Default time a session stays open, in minutes']
];

/* letters and digits that cannot be confused on a projector (no 0/O, 1/I/L) */
var CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/* ------------------------------------------------------------------ */
/* entry points                                                        */
/* ------------------------------------------------------------------ */

function doGet(e) { return json({ ok: true, service: 'attendance', time: Date.now() }); }

function doPost(e) {
  var out;
  try { out = route(JSON.parse((e && e.postData && e.postData.contents) || '{}')); }
  catch (err) { out = { ok: false, error: String(err && err.message || err) }; }
  out.now = Date.now();
  return json(out);
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function route(b) {
  var a = String(b.action || '');
  if (a === 'info') return sInfo(b);
  if (a === 'mark') return sMark(b);
  if (a.charAt(0) === 't') {
    /* the key shipped with the code is public: it must be changed first */
    if (norm(TEACHER_KEY) === 'CHANGE-THIS-KEY') {
      return { ok: false, error: 'Set your own TEACHER_KEY at the top of Code.gs, then deploy a new version.' };
    }
    if (norm(b.key) !== norm(TEACHER_KEY)) return { ok: false, error: 'Wrong teacher key' };
    if (a === 'tstate')    return tState(b);
    if (a === 'topen')     return tOpen(b);
    if (a === 'tclose')    return tClose(b);
    if (a === 'textend')   return tExtend(b);
    if (a === 'tnewcode')  return tNewCode(b);
    if (a === 'tadd')      return tAdd(b);
    if (a === 'tremove')   return tRemove(b);
    if (a === 'tsettings') return tSettings(b);
  }
  return { ok: false, error: 'Unknown action: ' + a };
}

/* the teacher key and the codes are compared tolerantly: spaces and case do not count */
function norm(s) { return String(s || '').replace(/\s/g, '').toUpperCase(); }
/* names: one space between words, capitals do not count when comparing */
function cleanName(s) { return String(s || '').replace(/\s+/g, ' ').trim().slice(0, 80); }
function nameKey(s) {
  return cleanName(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/* ------------------------------------------------------------------ */
/* sheet helpers                                                       */
/* ------------------------------------------------------------------ */

function ss() { return SpreadsheetApp.getActive(); }
function sheet(n) { return ss().getSheetByName(n) || ss().insertSheet(n); }

function rows(name) {
  var s = ss().getSheetByName(name);
  if (!s || s.getLastRow() < 2) return [];
  var v = s.getRange(1, 1, s.getLastRow(), s.getLastColumn()).getValues();
  var head = v[0].map(function (h) { return String(h).trim(); });
  var out = [];
  for (var i = 1; i < v.length; i++) {
    var o = { _row: i + 1 }, any = false;
    head.forEach(function (h, c) { if (h) { o[h] = v[i][c]; if (String(v[i][c]).length) any = true; } });
    if (any) out.push(o);
  }
  return out;
}

function setCells(name, row, obj) {
  var s = sheet(name), head = s.getRange(1, 1, 1, s.getLastColumn()).getValues()[0];
  Object.keys(obj).forEach(function (k) {
    var c = head.indexOf(k);
    if (c >= 0) s.getRange(row, c + 1).setValue(obj[k]);
  });
}

function append(name, cols, obj) {
  sheet(name).appendRow(cols.map(function (c) { return obj[c] === undefined ? '' : obj[c]; }));
}

function settings() {
  var o = {};
  rows(SH.S).forEach(function (r) { o[r.Key] = r.Value; });
  DEFAULTS.forEach(function (d) { if (o[d[0]] === undefined || o[d[0]] === '') o[d[0]] = d[1]; });
  return o;
}

function setSetting(key, value) {
  var r = rows(SH.S).filter(function (x) { return x.Key === key; })[0];
  if (r) sheet(SH.S).getRange(r._row, 2).setValue(value);
  else sheet(SH.S).appendRow([key, value, '']);
}

function groupList(s) {
  return String(s || '').split(',').map(function (g) { return g.trim(); }).filter(String);
}

function withLock(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function log(dev, ev) { append(SH.L, L_COLS, { Time: new Date(), Device: dev || '', Event: ev }); }

function ms(v) { return v instanceof Date ? v.getTime() : (Number(v) || new Date(v).getTime() || 0); }

/* a session is open while its Status is Open and its closing time is not passed */
function isOpen(se, now) { return se.Status === 'Open' && ms(se.ClosesAt) > now; }

function newCode(len, used) {
  len = Math.max(4, Math.min(8, Number(len) || 4));
  for (var t = 0; t < 50; t++) {
    var c = '';
    for (var i = 0; i < len; i++) c += CODE_CHARS.charAt(Math.floor(Math.random() * CODE_CHARS.length));
    if (used.indexOf(c) < 0) return c;
  }
  return c;
}

/* ------------------------------------------------------------------ */
/* setup (run once from the editor or from the menu)                   */
/* ------------------------------------------------------------------ */

function setupSheets() {
  var s = sheet(SH.S);
  if (s.getLastRow() === 0) s.appendRow(['Key', 'Value', 'What it is']);
  var have = rows(SH.S).map(function (r) { return r.Key; });
  DEFAULTS.forEach(function (d) { if (have.indexOf(d[0]) < 0) s.appendRow(d); });
  [[SH.SE, SE_COLS], [SH.A, A_COLS], [SH.L, L_COLS]].forEach(function (p) {
    var t = sheet(p[0]);
    if (t.getLastRow() === 0) { t.appendRow(p[1]); t.setFrozenRows(1); t.getRange(1, 1, 1, p[1].length).setFontWeight('bold'); }
  });
  var first = ss().getSheetByName('Sheet1') || ss().getSheetByName('Feuille 1');
  if (first && first.getLastRow() === 0 && ss().getSheets().length > 1) ss().deleteSheet(first);
  return 'Tabs ready: Settings, Sessions, Attendance, Log';
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Attendance')
    .addItem('Create the tabs (once)', 'setupSheets')
    .addItem('Close every open session', 'closeAll')
    .addToUi();
}

function closeAll() {
  withLock(function () {
    rows(SH.SE).forEach(function (r) { if (r.Status === 'Open') setCells(SH.SE, r._row, { Status: 'Closed' }); });
  });
}

/* ------------------------------------------------------------------ */
/* student actions                                                     */
/* ------------------------------------------------------------------ */

function sInfo(b) {
  var st = settings(), now = Date.now();
  var open = rows(SH.SE).filter(function (r) { return isOpen(r, now); });
  return {
    ok: true,
    title: st.Title,
    groups: groupList(st.Groups),
    codeLength: Number(st.CodeLength) || 4,
    /* only the labels: the codes stay here */
    open: open.map(function (r) { return { label: r.Label, closesAt: ms(r.ClosesAt) }; })
  };
}

function sMark(b) {
  var name = cleanName(b.name), group = String(b.group || '').trim(), code = norm(b.code), dev = String(b.device || '').slice(0, 40);
  if (name.split(' ').length < 2 || name.length < 5) return { ok: false, error: 'Write your full name: first name and last name.' };
  if (!group) return { ok: false, error: 'Choose your group.' };
  if (!code) return { ok: false, error: 'Type the code shown on the screen.' };

  /* too many wrong codes from one device: wait */
  var cache = CacheService.getScriptCache(), ck = 'bad:' + (dev || 'none');
  var bad = Number(cache.get(ck) || 0);
  if (bad >= 8) return { ok: false, error: 'Too many wrong codes. Wait 10 minutes, or ask the teacher.' };

  return withLock(function () {
    var now = Date.now();
    var se = rows(SH.SE).filter(function (r) { return isOpen(r, now) && norm(r.Code) === code; })[0];
    if (!se) {
      cache.put(ck, String(bad + 1), 600);
      var closed = rows(SH.SE).filter(function (r) { return norm(r.Code) === code; })[0];
      log(dev, 'Wrong code "' + code + '" by ' + name + ' (' + group + ')' + (closed ? ' - session closed' : ''));
      return { ok: false, error: closed ? 'This session is closed. Ask the teacher.' : 'Wrong code. Look at the screen again.' };
    }
    var allowed = groupList(se.Groups);
    if (allowed.length && allowed.indexOf(group) < 0) {
      return { ok: false, error: 'This session is for ' + allowed.join(', ') + '. Check your group.' };
    }
    var list = rows(SH.A).filter(function (r) { return String(r.SessionId) === String(se.Id); });
    var me = list.filter(function (r) { return nameKey(r.Name) === nameKey(name); })[0];
    if (me) return { ok: true, already: true, session: se.Label, name: me.Name, group: me.Group, time: ms(me.Time) };
    /* one phone or computer marks one student per session */
    var other = dev && list.filter(function (r) { return r.Device === dev; })[0];
    if (other) {
      log(dev, 'Refused: device already used by ' + other.Name + ', tried ' + name);
      return { ok: false, error: 'This device has already marked ' + other.Name + ' for this session. Each student uses their own device.' };
    }
    var t = new Date();
    append(SH.A, A_COLS, { Time: t, SessionId: se.Id, Session: se.Label, Name: name, Group: group, Device: dev });
    return { ok: true, session: se.Label, name: name, group: group, time: t.getTime() };
  });
}

/* ------------------------------------------------------------------ */
/* teacher actions                                                     */
/* ------------------------------------------------------------------ */

function sessionOut(r, now) {
  return { id: String(r.Id), label: r.Label, groups: r.Groups, code: r.Code, opened: ms(r.Opened),
           closesAt: ms(r.ClosesAt), open: isOpen(r, now) };
}

function tState(b) {
  var now = Date.now(), st = settings();
  var all = rows(SH.SE), att = rows(SH.A);
  var count = {};
  att.forEach(function (r) { count[r.SessionId] = (count[r.SessionId] || 0) + 1; });
  var sessions = all.map(function (r) { var o = sessionOut(r, now); o.count = count[r.Id] || 0; return o; })
    .sort(function (x, y) { return y.opened - x.opened; });
  var id = String(b.id || '');
  if (!id) { var op = sessions.filter(function (s) { return s.open; })[0]; id = op ? op.id : (sessions[0] ? sessions[0].id : ''); }
  var list = att.filter(function (r) { return String(r.SessionId) === id; }).map(function (r) {
    return { row: r._row, time: ms(r.Time), name: r.Name, group: r.Group, device: r.Device === 'teacher' ? 'by hand' : String(r.Device || '').slice(-6) };
  });
  return { ok: true, settings: { Title: st.Title, Groups: st.Groups, CodeLength: st.CodeLength, Minutes: st.Minutes },
           sessions: sessions, id: id, list: list };
}

function tOpen(b) {
  var st = settings();
  var label = String(b.label || '').trim().slice(0, 80);
  if (!label) return { ok: false, error: 'Give the session a name, e.g. "HCI Lab 5 - G1".' };
  var minutes = Math.max(1, Math.min(600, Number(b.minutes) || Number(st.Minutes) || 15));
  var groups = groupList(b.groups).join(',');
  return withLock(function () {
    var all = rows(SH.SE), now = Date.now();
    var used = all.filter(function (r) { return isOpen(r, now); }).map(function (r) { return norm(r.Code); });
    var code = norm(b.code) || newCode(st.CodeLength, used);
    if (used.indexOf(code) >= 0) return { ok: false, error: 'Another open session already uses this code.' };
    var id = 'S' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyMMdd-HHmmss');
    append(SH.SE, SE_COLS, { Id: id, Label: label, Groups: groups, Code: code, Opened: new Date(now),
                             ClosesAt: new Date(now + minutes * 60000), Status: 'Open' });
    return { ok: true, id: id };
  });
}

function findSession(id) { return rows(SH.SE).filter(function (r) { return String(r.Id) === String(id); })[0]; }

function tClose(b) {
  return withLock(function () {
    var r = findSession(b.id); if (!r) return { ok: false, error: 'Session not found' };
    setCells(SH.SE, r._row, { Status: 'Closed', ClosesAt: new Date(Math.min(ms(r.ClosesAt), Date.now())) });
    return { ok: true };
  });
}

/* add minutes, or reopen a closed session */
function tExtend(b) {
  var add = Math.max(1, Math.min(600, Number(b.minutes) || 5));
  return withLock(function () {
    var r = findSession(b.id); if (!r) return { ok: false, error: 'Session not found' };
    var base = Math.max(ms(r.ClosesAt), Date.now());
    setCells(SH.SE, r._row, { Status: 'Open', ClosesAt: new Date(base + add * 60000) });
    return { ok: true };
  });
}

/* a new code for the same session: students who are already marked stay marked */
function tNewCode(b) {
  var st = settings();
  return withLock(function () {
    var r = findSession(b.id); if (!r) return { ok: false, error: 'Session not found' };
    var now = Date.now();
    var used = rows(SH.SE).filter(function (x) { return isOpen(x, now); }).map(function (x) { return norm(x.Code); });
    setCells(SH.SE, r._row, { Code: newCode(st.CodeLength, used) });
    return { ok: true };
  });
}

/* the teacher marks a student by hand (no phone, flat battery...) */
function tAdd(b) {
  var name = cleanName(b.name), group = String(b.group || '').trim();
  if (!name || !group) return { ok: false, error: 'Name and group are needed.' };
  return withLock(function () {
    var r = findSession(b.id); if (!r) return { ok: false, error: 'Session not found' };
    var dup = rows(SH.A).filter(function (x) { return String(x.SessionId) === String(r.Id) && nameKey(x.Name) === nameKey(name); })[0];
    if (dup) return { ok: false, error: name + ' is already in the list.' };
    append(SH.A, A_COLS, { Time: new Date(), SessionId: r.Id, Session: r.Label, Name: name, Group: group, Device: 'teacher' });
    return { ok: true };
  });
}

function tRemove(b) {
  return withLock(function () {
    var row = Number(b.row), s = sheet(SH.A);
    if (!(row >= 2 && row <= s.getLastRow())) return { ok: false, error: 'Row not found' };
    var head = s.getRange(1, 1, 1, s.getLastColumn()).getValues()[0];
    var v = s.getRange(row, 1, 1, head.length).getValues()[0];
    if (String(v[head.indexOf('SessionId')]) !== String(b.id) || String(v[head.indexOf('Name')]) !== String(b.name)) {
      return { ok: false, error: 'The list changed. Reload and try again.' };
    }
    s.deleteRow(row);
    return { ok: true };
  });
}

function tSettings(b) {
  var keys = ['Title', 'Groups', 'CodeLength', 'Minutes'];
  withLock(function () { keys.forEach(function (k) { if (b[k] !== undefined) setSetting(k, String(b[k]).trim()); }); });
  return { ok: true };
}
