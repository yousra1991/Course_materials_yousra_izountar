/**
 * Inscription à l'examen de remplacement — Université Alger 1, Département d'Informatique
 * Prof. Izountar Yousra
 *
 * Script lié à la Google Sheet. Onglets créés par setupSheets() :
 *   - Settings      : Key / Value  (Ouvert = OUI ou NON, Titre, Date limite)
 *   - Inscriptions  : une ligne par étudiant (le matricule est unique)
 *   - Log           : chaque envoi, y compris les modifications
 */

const SHEET_SETTINGS = 'Settings';
const SHEET_DATA = 'Inscriptions';
const SHEET_LOG = 'Log';
const HEADERS = ['Date', 'Matricule', 'Nom et prénom', 'Section', 'Groupe', 'Modifié le'];

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Examen de remplacement')
    .addItem('Créer les onglets', 'setupSheets')
    .addItem('Ouvrir les inscriptions', 'openRegistrations')
    .addItem('Fermer les inscriptions', 'closeRegistrations')
    .addToUi();
}

function setupSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  let st = ss.getSheetByName(SHEET_SETTINGS);
  if (!st) {
    st = ss.insertSheet(SHEET_SETTINGS);
    st.getRange(1, 1, 4, 2).setValues([
      ['Key', 'Value'],
      ['Ouvert', 'OUI'],
      ['Titre', "Formulaire d'inscription à l'examen de remplacement"],
      ['Date limite', ''],
    ]);
    st.getRange(1, 1, 1, 2).setFontWeight('bold');
    st.setColumnWidth(2, 380);
  }

  let d = ss.getSheetByName(SHEET_DATA);
  if (!d) {
    d = ss.insertSheet(SHEET_DATA);
    d.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
    d.setFrozenRows(1);
    d.getRange('B:B').setNumberFormat('@'); // garder les zéros du matricule
  }

  let lg = ss.getSheetByName(SHEET_LOG);
  if (!lg) {
    lg = ss.insertSheet(SHEET_LOG);
    lg.getRange(1, 1, 1, 6).setValues([['Date', 'Action', 'Matricule', 'Nom et prénom', 'Section', 'Groupe']]).setFontWeight('bold');
    lg.setFrozenRows(1);
  }
}

function openRegistrations() { setSetting_('Ouvert', 'OUI'); }
function closeRegistrations() { setSetting_('Ouvert', 'NON'); }

/* ---------- Web app ---------- */

function doGet(e) {
  return handle_({ action: (e && e.parameter && e.parameter.action) || 'status' });
}

function doPost(e) {
  let body = {};
  try { body = JSON.parse(e.postData.contents || '{}'); } catch (err) { body = {}; }
  return handle_(body);
}

function handle_(body) {
  try {
    switch (body.action) {
      case 'status':   return json_(status_());
      case 'register': return json_(register_(body));
      default:         return json_({ ok: false, error: 'Action inconnue.' });
    }
  } catch (err) {
    return json_({ ok: false, error: 'Erreur du serveur : ' + err.message });
  }
}

function status_() {
  const s = settings_();
  return {
    ok: true,
    open: isOpen_(s),
    title: s['Titre'] || "Formulaire d'inscription à l'examen de remplacement",
    deadline: deadlineText_(s['Date limite']),
  };
}

function register_(b) {
  const s = settings_();
  if (!isOpen_(s)) return { ok: false, closed: true, error: 'Les inscriptions sont fermées.' };

  const nom = clean_(b.nom).replace(/\s+/g, ' ');
  const matricule = clean_(b.matricule).replace(/\s+/g, '');
  const section = clean_(b.section).toUpperCase();
  const groupe = clean_(b.groupe).toUpperCase();

  if (nom.length < 3) return { ok: false, error: 'Indiquez votre nom et prénom.' };
  if (!/^\d{6,16}$/.test(matricule)) return { ok: false, error: 'Le matricule doit contenir uniquement des chiffres.' };
  if (!section) return { ok: false, error: 'Indiquez votre section.' };
  if (!groupe) return { ok: false, error: 'Indiquez votre groupe.' };

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sh = ss.getSheetByName(SHEET_DATA);
    const now = new Date();
    const last = sh.getLastRow();
    let row = -1;
    if (last > 1) {
      const mats = sh.getRange(2, 2, last - 1, 1).getDisplayValues();
      for (let i = 0; i < mats.length; i++) {
        if (String(mats[i][0]).trim() === matricule) { row = i + 2; break; }
      }
    }

    let updated = false;
    if (row > 0) {
      sh.getRange(row, 3, 1, 4).setValues([[nom, section, groupe, now]]);
      updated = true;
    } else {
      sh.appendRow([now, "'" + matricule, nom, section, groupe, '']);
    }
    ss.getSheetByName(SHEET_LOG).appendRow([now, updated ? 'Modification' : 'Inscription', "'" + matricule, nom, section, groupe]);

    return {
      ok: true,
      updated: updated,
      when: Utilities.formatDate(now, 'Africa/Algiers', 'dd/MM/yyyy HH:mm'),
      data: { nom: nom, matricule: matricule, section: section, groupe: groupe },
    };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- Outils ---------- */

function settings_() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_SETTINGS);
  const out = {};
  if (!sh) return out;
  sh.getDataRange().getValues().slice(1).forEach(r => { if (r[0]) out[String(r[0]).trim()] = r[1]; });
  return out;
}

function setSetting_(key, value) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_SETTINGS);
  const vals = sh.getDataRange().getValues();
  for (let i = 1; i < vals.length; i++) {
    if (String(vals[i][0]).trim() === key) { sh.getRange(i + 1, 2).setValue(value); return; }
  }
  sh.appendRow([key, value]);
}

function isOpen_(s) {
  const open = String(s['Ouvert'] || '').trim().toUpperCase();
  if (!['OUI', 'YES', 'TRUE', '1'].includes(open)) return false;
  const dl = s['Date limite'];
  if (dl instanceof Date && !isNaN(dl) && new Date() > dl) return false;
  return true;
}

function deadlineText_(dl) {
  if (dl instanceof Date && !isNaN(dl)) return Utilities.formatDate(dl, 'Africa/Algiers', 'dd/MM/yyyy à HH:mm');
  return '';
}

function clean_(v) { return String(v == null ? '' : v).trim().slice(0, 120); }

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
