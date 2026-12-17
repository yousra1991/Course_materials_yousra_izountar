// ui.js — the parts of the interface that are pure DOM: icons, toasts, modals, help, settings,
// calculator panel, colour wheel, the hand cursor and the camera preview drawing.

import { icon } from './icons.js';
import { COLORS, SIZES } from './board.js';
import { OPS, EQUALS_COLOR } from './calc.js';
import { LINKS } from './hands.js';
import { tr, N_, dateText } from './i18n.js';

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];

export function fillIcons(root = document) {
  for (const el of $$('[data-icon]', root)) el.innerHTML = icon(el.dataset.icon, Number(el.dataset.size) || 26);
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ------------------------------------------------------------------ toasts
const toastKeys = new Map();
export function toast(text, { emo = '', kind = '', ms = 2200, key = null } = {}) {
  const box = $('#toast');
  if (key && toastKeys.has(key)) {
    const old = toastKeys.get(key);
    old.remove();
    clearTimeout(old._t);
  }
  const el = document.createElement('div');
  el.className = 'toastItem ' + kind;
  el.innerHTML = (emo ? `<span class="emo">${emo}</span>` : '') + `<span>${esc(text)}</span>`;
  box.appendChild(el);
  while (box.children.length > 3) box.firstChild.remove();
  el._t = setTimeout(() => {
    el.remove();
    if (key && toastKeys.get(key) === el) toastKeys.delete(key);
  }, ms);
  if (key) toastKeys.set(key, el);
  return el;
}

// ------------------------------------------------------------------ modals and flyouts
export function openModal(id) {
  $('#' + id).classList.remove('hidden');
}
export function closeModal(id) {
  $('#' + id).classList.add('hidden');
}
export const isOpen = (id) => !$('#' + id).classList.contains('hidden');
export const anyModalOpen = () => $$('.modal').some((m) => !m.classList.contains('hidden')) || isOpen('calib');

export function closeFlyouts(except = null) {
  for (const f of $$('.flyout')) if (f !== except) f.classList.add('hidden');
}

// Shows a flyout next to its button: to the right of a toolbar button, above a bar button.
export function toggleFlyout(fly, btn) {
  const show = fly.classList.contains('hidden');
  closeFlyouts(fly);
  if (!show) {
    fly.classList.add('hidden');
    return false;
  }
  fly.classList.remove('hidden');
  const r = btn.getBoundingClientRect();
  const f = fly.getBoundingClientRect();
  if (btn.closest('#tools')) {
    fly.style.left = Math.round(r.right + 10) + 'px';
    fly.style.top = Math.round(Math.max(8, Math.min(innerHeight - f.height - 8, r.top + r.height / 2 - f.height / 2))) + 'px';
  } else {
    fly.style.left = Math.round(Math.max(8, Math.min(innerWidth - f.width - 8, r.left + r.width / 2 - f.width / 2))) + 'px';
    fly.style.top = Math.round(Math.max(8, r.top - f.height - 10)) + 'px';
  }
  return true;
}

// ------------------------------------------------------------------ status chip
const POSE_EMOJI = {
  OPEN: '🖐️', FIST: '✊', POINT: '☝️', TWO: '✌️', THREE: '3', FOUR: '4', PINCH: '🤏', OK: '👌',
  THUMB_UP: '👍', THUMB_DOWN: '👎', THUMB_SIDE: '👍', L: '🤟', HORNS: '🤘', SHAKA: '🤙', ILY: '🤟', OTHER: '✋',
};
export const poseEmoji = (p) => (p ? POSE_EMOJI[p] || '' : '');

export function setStatus({ dot = null, text = null, pose = undefined, mode = null } = {}) {
  if (dot !== null) $('#statusDot').className = 'dot ' + dot;
  if (text !== null) $('#statusText').textContent = text;
  if (pose !== undefined) $('#statusPose').textContent = poseEmoji(pose);
  if (mode !== null) {
    const b = $('#statusMode');
    b.textContent = mode;
    b.classList.toggle('hidden', !mode);
  }
}

// ------------------------------------------------------------------ toolbar
export function buildSwatches(onPick) {
  const box = $('#swatches');
  box.innerHTML = COLORS.map((c, i) => `<button class="swatch" data-color="${i}" title="${esc(tr(c.name))}"></button>`).join('');
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-color]');
    if (b) onPick(Number(b.dataset.color));
  });
}

export function updateToolbar(board) {
  for (const b of $$('#tools .tool')) b.classList.toggle('on', b.dataset.tool === board.tool);
  document.body.className = document.body.className.replace(/\btool-\S+/g, '').trim() + ' tool-' + board.tool;
  $$('#swatches .swatch').forEach((s, i) => {
    s.style.background = board.displayColor(i);
    s.classList.toggle('on', i === board.colorIndex);
  });
  const dot = $('#sizeBtn .sizeDot');
  const px = [7, 12, 19][board.sizeIndex];
  Object.assign(dot.style, { width: px + 'px', height: px + 'px', background: board.displayColor() });
  $('#sizeBtn').title = tr('Épaisseur : {s} (W)', { s: tr(SIZES[board.sizeIndex].name) });
  for (const b of $$('#shapeMenu [data-shape]')) b.classList.toggle('on', b.dataset.shape === board.shapeKind);
  const ins = board.instruments;
  $('#mathBtn').classList.toggle('on', board.tool === 'compass' || !!(ins && ins.any));
  for (const b of $$('#mathMenu [data-math]')) {
    const m = b.dataset.math;
    b.classList.toggle('on', m === 'compass' ? board.tool === 'compass' : m === 'ruler' ? !!(ins && ins.ruler.on) : m === 'prot' ? !!(ins && ins.prot.on) : false);
  }
  const sb = $('#shapeBtn [data-icon]');
  if (sb && sb.dataset.icon !== board.shapeKind) {
    sb.dataset.icon = board.shapeKind;
    sb.innerHTML = icon(board.shapeKind);
  }
}

export function updateBar(model, { calcOpen = false, previewOpen = false } = {}) {
  $('#pageInfo').textContent = `${model.current + 1} / ${model.pages.length}`;
  $('[data-action="undo"]').disabled = !model.undoStack.length;
  $('[data-action="redo"]').disabled = !model.redoStack.length;
  $('[data-action="prevPage"]').disabled = model.current === 0;
  $('[data-action="calculator"]').classList.toggle('on', calcOpen);
  $('[data-action="camera"]').classList.toggle('on', previewOpen);
  for (const b of $$('#bgMenu [data-bg]')) b.classList.toggle('on', model.page.bg.type === b.dataset.bg);
}

export function updateFullscreenButton() {
  const fs = !!document.fullscreenElement;
  const i = $('[data-action="fullscreen"] [data-icon]');
  i.dataset.icon = fs ? 'exitFullscreen' : 'fullscreen';
  i.innerHTML = icon(i.dataset.icon);
}

// ------------------------------------------------------------------ help
const card = (emo, title, text, color = '') =>
  `<div class="card${color ? ' colored' : ''}"${color ? ` style="--c:${color}"` : ''}><div class="emo">${emo}</div><div><strong>${title}</strong><span>${text}</span></div></div>`;

const HELP = {
  board: () => `
    <div class="cards">
      ${card('🖐️', tr('Déplacer le curseur'), tr('Montrez la main à la caméra. Le curseur suit le milieu de la main (Mode Air) ou le bout de l’index (Mode Mur).'), '#22d3ee')}
      ${card('🤏', tr('Écrire'), tr('Pincez le pouce et l’index : le trait suit la main tant que les doigts restent pincés. Ouvrez les doigts pour lever le stylo. Mode Mur : l’index tendu seul écrit aussi.'), '#22d3ee')}
      ${card('👆', tr('Cliquer un bouton'), tr('Placez le curseur sur le bouton (il s’entoure de bleu) puis faites un pincement court.'), '#22d3ee')}
      ${card('✊', tr('Pause'), tr('Fermez le poing : le curseur s’arrête. Replacez la main sans rien écrire, puis rouvrez-la.'), '#94a3b8')}
      ${card('👎', tr('Annuler'), tr('Pouce vers le bas, tenu 1 seconde. Gardez-le : annule encore toutes les 0,6 s.'), '#f97316')}
      ${card('👍', tr('Rétablir'), tr('Pouce vers le haut, tenu 1 seconde.'), '#22c55e')}
      ${card('✌️', tr('Gomme ⇄ stylo'), tr('Deux doigts tenus 1 seconde, sans bouger. Avec la gomme, pincez pour effacer.'), '#f472b6')}
      ${card('✌️💨', tr('Changer de page'), tr('Deux doigts et un geste rapide vers la gauche : page suivante. Vers la droite : page précédente.'), '#38bdf8')}
      ${card('🎨', tr('Couleurs'), tr('Trois doigts tenus 1 seconde : la roue des couleurs s’ouvre. Visez une couleur et pincez.'), '#eab308')}
      ${card('🤙', tr('Calculatrice'), tr('Pouce et petit doigt (le « téléphone ») tenus 1 seconde.'), '#a78bfa')}
    </div>
    <div class="tip">${tr('⏳ Un geste tenu remplit un cercle autour du curseur : l’action part quand le cercle est plein. Bougez la main pour l’arrêter.')}<br>${tr('✋ Rien ne s’écrit et rien ne s’efface sans pincement : vous pouvez parler avec les mains sans crainte.')}</div>`,
  calc: () => `
    <p>${tr('Ouvrez la calculatrice (bouton <b>Calcul</b> ou 🤙 tenu 1 s). Montrez un chiffre ou un signe et <b>tenez-le ¾ de seconde</b> : il s’écrit quand le cercle est plein.')}</p>
    <div class="cards">
      ${card('✊', '0', tr('Poing fermé.'))}
      ${card('☝️ ✌️ 🖐️', tr('1 à 5'), tr('Comptez avec les doigts d’une main (le pouce compte quand il est bien ouvert).'))}
      ${card('🖐️+✌️', tr('6 à 9'), tr('Deux mains : les doigts s’additionnent (5 + 2 = 7).'))}
      ${card('👍', tr('+  Addition'), tr('Pouce vers le haut.'), OPS['+'].color)}
      ${card('👎', tr('−  Soustraction'), tr('Pouce vers le bas.'), OPS['−'].color)}
      ${card('🤘', tr('×  Multiplication'), tr('Index et petit doigt levés (les cornes).'), OPS['×'].color)}
      ${card('🤙', tr('÷  Division'), tr('Pouce et petit doigt (le téléphone).'), OPS['÷'].color)}
      ${card('👌', tr('=  Résultat'), tr('Le signe OK : pouce et index en rond, les autres doigts tendus.'), EQUALS_COLOR)}
      ${card('🙌', tr('C  Effacer'), tr('Les deux mains ouvertes.'), '#ef4444')}
    </div>
    <div class="tip">${tr('🔁 Pour écrire deux fois le même chiffre (22), baissez la main entre les deux.')}<br>${tr('📝 Exemple <b>12 + 7 =</b> : ☝️ 1, ✌️ 2, 👍 +, 🖐️+✌️ 7, 👌 = → <b style="color:{c}">19</b>.', { c: EQUALS_COLOR })}<br>${tr('🧮 × et ÷ passent avant + et − (12 + 7 × 3 = 33). Le bouton <b>Écrire au tableau</b> recopie le calcul en couleurs sur la page.')}</div>`,
  setup: () => `
    <div class="cards two">
      <div class="card col"><div><strong>${tr('🖐️ Mode Air (le plus simple)')}</strong>
        <ol class="setupList">
          <li>${tr('La webcam du PC (ou une webcam USB posée sur l’écran) regarde la classe.')}</li>
          <li>${tr('Branchez le projecteur, touches <b>Windows + P</b> → <b>Dupliquer</b>.')}</li>
          <li>${tr('Tenez-vous à 1–2 m de la webcam, face à elle, la main à hauteur de poitrine.')}</li>
          <li>${tr('Ouvrez l’<b>aperçu caméra</b> : le rectangle bleu est votre zone d’écriture. Réglages → <b>Définir avec la main</b> pour la placer où vous êtes.')}</li>
        </ol></div></div>
      <div class="card col"><div><strong>${tr('🧱 Mode Mur (écrire sur l’image projetée)')}</strong>
        <ol class="setupList">
          <li>${tr('Posez la webcam près du projecteur (ou sur un trépied), tournée vers l’image projetée, qui doit être entière dans l’aperçu.')}</li>
          <li>${tr('Plein écran (touche <b>F</b>), puis Réglages → <b>Calibration automatique</b> : 20 points blancs s’affichent (15 s). Ne passez pas devant. Puis <b>affinez au doigt</b> : index sur 5 cibles.')}</li>
          <li>${tr('Écrivez <b>index tendu</b> (les autres doigts pliés), sur le côté de l’image ; <b>ouvrez la main</b> pour lever le stylo. Pointer un bouton le clique.')}</li>
          <li>${tr('Si la webcam bouge, refaites la calibration.')}</li>
        </ol></div></div>
    </div>
    <div class="tip">${tr('💡 Une pièce éclairée et la main bien visible donnent le meilleur résultat. Évitez le soleil en face de la caméra.')}<br>${tr('🔒 Les images de la caméra restent dans ce PC : rien n’est enregistré ni envoyé.')}</div>
    <h3>${tr('Raccourcis clavier')}</h3>
    <div class="keys">
      ${[
        ['P', N_('stylo')], ['H', N_('surligneur')], ['E', N_('gomme')], ['S', N_('formes')], ['T', N_('texte')], ['L', N_('laser')], ['W', N_('épaisseur')],
        ['1…8', N_('couleurs')], ['← →', N_('pages')], ['N', N_('nouvelle page')], ['Ctrl+Z', N_('annuler')], ['Ctrl+Y', N_('rétablir')],
        ['C', N_('calculatrice')], ['V', N_('aperçu caméra')], ['F', N_('plein écran')], ['?', N_('aide')],
      ].map(([k, what]) => `<span><span class="keyCombo">${k.split(/([+ ]|…)/).map((p) => (/^[+ …]$/.test(p) || !p ? p : `<kbd>${p}</kbd>`)).join('')}</span> ${tr(what)}</span>`).join('')}
    </div>`,
};

export function renderHelp(tab = 'board') {
  for (const b of $$('#help [data-tab]')) b.classList.toggle('on', b.dataset.tab === tab);
  $('#helpBody').innerHTML = HELP[tab]();
}

// ------------------------------------------------------------------ settings
const seg = (key, value, options) =>
  `<div class="seg">${options.map(([v, label]) => `<button data-set="${key}" data-val="${esc(v)}" class="${String(v) === String(value) ? 'on' : ''}">${label}</button>`).join('')}</div>`;

// info: {cameras, cameraOn, delegate, ms, fps, frame, wallInfo}
export function renderSettings(s, info) {
  const cams = info.cameras.length
    ? info.cameras.map((c, i) => [c.deviceId, esc(c.label || tr('Caméra {n}', { n: i + 1 }))])
    : [['', tr('Caméra par défaut')]];
  const px = (v) => Math.max(1, Math.round(v * innerWidth));
  const wall = s.wall
    ? tr('Calibré le {date} — précision ≈ {px} px ({n} points{lens})', { date: dateText(s.wall.date), px: px(s.wall.rms), n: s.wall.used, lens: s.wall.dist ? tr(', objectif corrigé') : '' }) +
      (s.wall.fix ? tr(' · affiné au doigt ≈ {px} px', { px: px(s.wall.fingerRms) }) : tr(' · ✨ Affiner : plus précis au doigt'))
    : tr('Pas encore calibré : sans calibration, la main est ignorée.');
  const timing = (info.camFps ? tr(' · webcam {n} images/s', { n: Math.round(info.camFps) }) : '') + (info.delay ? tr(' · retard caméra → trait ≈ {ms} ms', { ms: Math.round(info.delay) }) : '');
  const engine = info.delegate
    ? tr('{chip} · {ms} ms par image · {fps} images/s', { chip: info.delegate === 'GPU' ? tr('carte graphique') : tr('processeur'), ms: Math.round(info.ms), fps: Math.round(info.fps) }) + timing
    : tr('non démarré');
  const lang = s.lang === 'ar' ? 'ar' : 'fr';
  $('#settingsBody').innerHTML = `
    <div class="set"><label>${tr('Mode')}</label>${seg('mode', s.mode, [['air', tr('🖐️ Mode Air')], ['wall', tr('🧱 Mode Mur')], ['mouse', tr('🖱️ Sans caméra')]])}
      <div class="hint">${tr('Air : la webcam vous regarde, vous écrivez dans l’air. Mur : la webcam regarde l’image projetée.')}</div></div>
    <div class="set"><label>${tr('Caméra')}</label><div class="seg">${cams.map(([id, label]) => `<button data-set="cameraId" data-val="${esc(id)}" class="${id === s.cameraId || (!s.cameraId && cams[0][0] === id) ? 'on' : ''}">${label}</button>`).join('')}
      <button data-do="${info.cameraOn ? 'cameraStop' : 'cameraStart'}">${info.cameraOn ? tr('⏹ Arrêter') : tr('▶ Démarrer')}</button></div></div>
    <div class="set"><label>${tr('Qualité vidéo')}</label>${seg('resolution', s.resolution, [[480, tr('480p (PC lent)')], [720, tr('720p (conseillé)')], [1080, tr('1080p (main loin)')]])}</div>
    <div class="set ${s.mode === 'air' ? '' : 'dim'}"><label>${tr('Zone d’écriture')}<br><small>${tr('Mode Air')}</small></label>
      <div class="seg">${[['small', tr('Petite')], ['medium', tr('Moyenne')], ['large', tr('Grande')]].map(([v, l]) => `<button data-set="zoneSize" data-val="${v}" class="${s.zoneSize === v ? 'on' : ''}">${l}</button>`).join('')}
      <button data-do="zone" class="${s.zoneSize === 'custom' ? 'on' : ''}">${tr('✋ Définir avec la main')}</button></div>
      <div class="hint">${tr('Petite zone : petits gestes, curseur plus sensible. Grande zone : plus précis, gestes plus amples.')}</div></div>
    <div class="set ${s.mode === 'air' ? '' : 'dim'}"><label>${tr('Effet miroir')}<br><small>${tr('Mode Air')}</small></label>${seg('mirror', s.mirror, [[true, tr('Oui (conseillé)')], [false, tr('Non')]])}</div>
    <div class="set ${s.mode === 'wall' ? '' : 'dim'}"><label>${tr('Mode Mur')}<br><small>${tr('calibrer · affiner · écrire avec')}</small></label>
      <div class="seg"><button data-do="calibrate">${tr('🎯 Calibrer')}</button><button data-do="tune">${tr('✨ Affiner')}</button>${[['point', tr('☝️ Index')], ['pinch', tr('🤏 Pincer')]].map(([v, l]) => `<button data-set="wallPen" data-val="${v}" class="${(s.wallPen || 'point') === v ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="hint">${tr('☝️ Index : écrire index tendu, main ouverte pour lever.')} ${wall}</div></div>
    <div class="set"><label>${tr('Curseur')}</label>${seg('smoothing', s.smoothing, [['fast', tr('Réactif')], ['normal', tr('Normal')], ['steady', tr('Très stable')]])}
      <div class="hint">${tr('Très stable : idéal pour écrire, un peu plus lent.')}</div></div>
    <div class="set"><label>${tr('Calcul de la main')}</label>${seg('delegate', s.delegate, [['auto', tr('Automatique')], ['GPU', tr('Carte graphique')], ['CPU', tr('Processeur')]])}
      <div class="hint">${tr('En ce moment : {engine}', { engine })}</div></div>
    <div class="set"><label>${tr('Options')}</label><div class="seg">
      <button data-set="sound" data-val="${!s.sound}" class="${s.sound ? 'on' : ''}">${tr('🔊 Sons')}</button>
      <button data-set="beautify" data-val="${s.beautify === false}" class="${s.beautify !== false ? 'on' : ''}">${tr('✨ Formes nettes')}</button>
      <button data-set="neatInk" data-val="${s.neatInk !== true}" class="${s.neatInk === true ? 'on' : ''}" title="${esc(tr('Écriture nette : après une pause, les chiffres et les lettres écrits à la main deviennent du texte. 👎 rend l’écriture.'))}">${tr('✍️ Écriture nette')}</button></div></div>
    <div class="set"><label>${tr('Deux mains')}</label>${seg('twoHands', s.twoHands || 'zoom', [['zoom', tr('🔍 Zoom')], ['writers', tr('👥 À deux')], ['off', tr('✋ 1 main')]])}</div>
    <p class="small">${tr('Hand Board, version du {v} — sans Internet ; les images de la caméra ne sont ni enregistrées ni envoyées.', { v: esc(info.version || '') })}
      <button data-do="resetSettings" class="push">${tr('↺ Réglages par défaut')}</button></p>`;
  // the language, next to the title
  $('#settings .langSeg').innerHTML = [['fr', 'Français'], ['ar', 'العربية']].map(([v, l]) => `<button data-set="lang" data-val="${v}" lang="${v}" class="${lang === v ? 'on' : ''}">${l}</button>`).join('');
}

// ------------------------------------------------------------------ calculator panel
const KEYS = [
  ['C', 'clr'], ['⌫', 'clr'], ['÷', 'op'], ['×', 'op'],
  ['7'], ['8'], ['9'], ['−', 'op'],
  ['4'], ['5'], ['6'], ['+', 'op'],
  ['1'], ['2'], ['3'], ['=', 'eq tall'],
  ['0', 'wide'], [','],
];

export function buildCalcPanel(onKey) {
  $('#calcKeys').innerHTML = KEYS.map(([k, cls = '']) => {
    const style = OPS[k] ? ` style="background:${OPS[k].color}"` : '';
    return `<button data-key="${k}" class="${cls}"${style}>${k === '⌫' ? icon('backspace', 26) : k}</button>`;
  }).join('');
  $('#calcKeys').addEventListener('click', (e) => {
    const b = e.target.closest('[data-key]');
    if (b) onKey(b.dataset.key);
  });
  const chip = (emo, sym, color) => `<span class="chip" style="${color ? `color:${color};box-shadow:0 0 0 2px ${color} inset` : ''}"><span class="emo">${emo}</span>${sym}</span>`;
  $('#calcLegend').innerHTML = [
    chip('✊', '0'), chip('☝️…🖐️', '1–5'), chip('🖐️+☝️', '6–9'), '<span class="brk"></span>', // digits, then signs
    chip('👍', '+', OPS['+'].color), chip('👎', '−', OPS['−'].color), chip('🤘', '×', OPS['×'].color),
    chip('🤙', '÷', OPS['÷'].color), chip('👌', '=', EQUALS_COLOR), chip('🙌', 'C', '#ef4444'),
  ].join('');
}

export const symbolColor = (s) => (OPS[s] ? OPS[s].color : s === '=' ? EQUALS_COLOR : s === 'C' ? '#ef4444' : '#22d3ee');

function exprHTML(calc) {
  if (!calc.tokens.length) return '<span class="muted">0</span><span class="caret"></span>';
  const parts = calc.tokens.map((t) => (t.type === 'op' ? `<span class="op" style="color:${OPS[t.op].color}">${t.op}</span>` : `<span>${esc(t.text)}</span>`));
  return parts.join('') + (calc.done ? '' : '<span class="caret"></span>');
}

export function renderCalc(calc) {
  $('#calcExpr').innerHTML = exprHTML(calc);
  const r = $('#calcResult');
  if (calc.error) {
    r.className = 'result error';
    r.textContent = calc.error === 'division par zéro' ? tr('Division par zéro impossible') : tr('Calcul incomplet');
  } else if (calc.done && calc.result) {
    r.className = 'result final';
    r.textContent = calc.result.frac ? `= ${calc.result.frac} = ${calc.result.text}` : '= ' + calc.result.text;
  } else {
    r.className = 'result';
    const p = calc.preview();
    r.textContent = p !== null ? '= ' + p : '';
  }
  $('#calcHistory').innerHTML = calc.history
    .map((h) => `<li>${h.tokens.map((t) => (t.type === 'op' ? `<span style="color:${OPS[t.op].color}">${t.op}</span>` : esc(t.text))).join(' ')} = <b>${esc(h.text)}</b></li>`)
    .join('');
}

// What the hands show now, with the hold ring.
export function renderCalcSee(see, { handsVisible = true } = {}) {
  const ring = $('#calcRing');
  const glyph = $('#calcGlyph');
  const hint = $('#calcHint');
  const sym = see && see.symbol;
  const progress = see ? (see.locked !== null && see.locked === sym ? 1 : see.progress || 0) : 0;
  ring.style.strokeDashoffset = String(276.5 * (1 - Math.max(0, Math.min(1, progress))));
  const color = sym ? symbolColor(sym) : '#22d3ee';
  ring.style.stroke = color;
  glyph.textContent = sym || '–';
  glyph.style.color = sym ? color : '';
  if (!handsVisible) hint.textContent = tr('Montrez la main à la caméra');
  else if (!sym) hint.textContent = tr('Montrez un chiffre ou un signe');
  else if (see.locked === sym) hint.textContent = tr('Écrit ✓ — changez de geste (ou baissez la main pour le répéter)');
  else hint.textContent = tr('Tenez… le cercle se remplit');
}

export function flashKey(key) {
  const b = $(`#calcKeys [data-key="${CSS.escape(key)}"]`);
  if (!b) return;
  b.classList.remove('flash');
  void b.offsetWidth;
  b.classList.add('flash');
}

// ------------------------------------------------------------------ colour wheel
export function openWheel(x, y, board, onPick) {
  const wheel = $('#wheel');
  const R = 110;
  const n = COLORS.length;
  wheel.innerHTML =
    COLORS.map((c, i) => {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      const bx = 150 + R * Math.cos(a) - 37;
      const by = 150 + R * Math.sin(a) - 37;
      return `<button data-color="${i}" title="${esc(tr(c.name))}" style="left:${bx}px;top:${by}px;background:${board.displayColor(i)}"></button>`;
    }).join('') + `<button class="center" data-wheel-close style="left:115px;top:115px" title="${tr('Fermer')}">${icon('close', 30)}</button>`;
  const cx = Math.max(160, Math.min(innerWidth - 160, x));
  const cy = Math.max(160, Math.min(innerHeight - 160, y));
  Object.assign(wheel.style, { left: cx - 150 + 'px', top: cy - 150 + 'px' });
  wheel.classList.remove('hidden');
  wheel.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.color !== undefined) onPick(Number(b.dataset.color));
    closeWheel();
  };
  wheel._center = [cx, cy];
  wheel._opened = performance.now();
}
export function closeWheel() {
  $('#wheel').classList.add('hidden');
}

// ------------------------------------------------------------------ hand cursor
const HOLD_LABELS = {
  undo: [N_('↶ Annuler'), '#f97316'],
  redo: [N_('↷ Rétablir'), '#22c55e'],
  colorWheel: [N_('🎨 Couleurs'), '#eab308'],
  calculator: [N_('🧮 Calculatrice'), '#a78bfa'],
};

export class CursorView {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.resize();
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.dpr = dpr;
    this.cv.width = Math.round(innerWidth * dpr);
    this.cv.height = Math.round(innerHeight * dpr);
    this.drawn = true;
  }

  clear() {
    if (!this.drawn) return;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.cv.width, this.cv.height);
    this.drawn = false;
  }

  // c: engine cursor; look: {tool, color, eraserPx, penPx, calcOpen}
  draw(c, look) {
    this.clear();
    if (!c || !c.visible) return;
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawn = true;
    const { x, y } = c;
    const ring = (r, color, w = 3.5, dash = null) => {
      ctx.save();
      if (dash) ctx.setLineDash(dash);
      ctx.lineWidth = w + 3;
      ctx.strokeStyle = 'rgba(2,6,23,0.55)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = w;
      ctx.strokeStyle = color;
      ctx.stroke();
      ctx.restore();
    };
    const disc = (r, color, outline = '#fff') => {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = outline;
      ctx.stroke();
    };
    const drawingTool = look.tool === 'pen' || look.tool === 'highlighter' || look.tool === 'shape' || look.tool === 'text';
    const st = c.state;
    if (st === 'draw') {
      if (look.tool === 'eraser') ring(Math.max(8, look.eraserPx), '#f472b6', 3, [6, 5]);
      else if (look.tool === 'laser') disc(9, '#ff3b4f');
      else disc(Math.max(4, look.penPx / 2), look.color);
    } else if (st === 'pause') {
      ring(18, '#94a3b8', 3);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(x - 6, y - 7, 4, 14);
      ctx.fillRect(x + 2, y - 7, 4, 14);
    } else if (st === 'zoom') {
      ring(24, '#a78bfa', 4);
      ring(9, '#a78bfa', 3);
    } else if (st === 'press') {
      ring(15, '#22d3ee', 5);
      ctx.globalAlpha = 0.35;
      disc(15, '#22d3ee', 'transparent');
      ctx.globalAlpha = 1;
    } else {
      // hover (and hold): a ring, with the colour or the eraser that a pinch would use
      if (look.tool === 'eraser' && !look.calcOpen) ring(Math.max(8, look.eraserPx), '#f472b6', 2.5, [6, 5]);
      ring(18, '#22d3ee', 3.5);
      if (look.calcOpen) disc(4, '#22d3ee', 'transparent');
      else if (drawingTool) disc(6, look.color);
      else if (look.tool === 'laser') disc(6, '#ff3b4f');
      else disc(3, '#22d3ee', 'transparent');
    }
    // hold progress: an arc and a label
    if (c.progress !== null && c.progress !== undefined && c.holdAction) {
      let label;
      let color;
      if (c.holdAction.startsWith('calc:')) {
        const sym = c.holdAction.slice(5);
        label = sym;
        color = symbolColor(sym);
      } else if (c.holdAction === 'toggleEraser') {
        label = look.tool === 'eraser' ? tr('✏️ Stylo') : tr('🧽 Gomme');
        color = '#f472b6';
      } else {
        [label, color] = HOLD_LABELS[c.holdAction] || [c.holdAction, '#22d3ee'];
        label = tr(label);
      }
      const p = Math.max(0, Math.min(1, c.progress));
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineWidth = 9;
      ctx.strokeStyle = 'rgba(2,6,23,0.5)';
      ctx.beginPath();
      ctx.arc(x, y, 32, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 7;
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, 32, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
      ctx.stroke();
      const big = c.holdAction.startsWith('calc:');
      ctx.font = `800 ${big ? 34 : 18}px "Segoe UI", system-ui, sans-serif`;
      const tw = ctx.measureText(label).width;
      const bw = tw + 26;
      const bh = big ? 50 : 34;
      const bx = Math.max(6, Math.min(innerWidth - bw - 6, x - bw / 2));
      const by = y + 44 + bh > innerHeight ? y - 44 - bh : y + 44;
      ctx.fillStyle = 'rgba(15,23,42,0.92)';
      roundRect(ctx, bx, by, bw, bh, bh / 2);
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = color;
      ctx.stroke();
      ctx.fillStyle = big ? color : '#f8fafc';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left'; // measured from the left edge, in Arabic too
      ctx.fillText(label, bx + 13, by + bh / 2 + 1);
      ctx.restore();
    }
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ------------------------------------------------------------------ camera preview
// The picture is blurred everywhere except around the hands (privacy), then the hand skeleton,
// the writing zone (Mode Air) or the projected screen (Mode Mur) and the crop window are drawn.
export class PreviewView {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.small = document.createElement('canvas');
    this.small.width = 48;
    this.small.height = 27;
    this.sctx = this.small.getContext('2d');
  }

  draw(video, { hands = [], window: win = null, zone = null, quad = null, activeId = null, tracked = [] } = {}) {
    const box = this.cv.parentElement.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round(box.width * dpr);
    const H = Math.round(box.height * dpr);
    if (this.cv.width !== W || this.cv.height !== H) {
      this.cv.width = W;
      this.cv.height = H;
    }
    const ctx = this.ctx;
    const fw = video.videoWidth;
    const fh = video.videoHeight;
    if (!fw || !fh) return;
    // cover-fit of the frame in the box
    const k = Math.max(W / fw, H / fh);
    const ox = (W - fw * k) / 2;
    const oy = (H - fh * k) / 2;
    const P = (p) => [ox + p[0] * k, oy + p[1] * k];
    // blurred picture
    this.sctx.drawImage(video, 0, 0, this.small.width, this.small.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.small, ox, oy, fw * k, fh * k);
    ctx.fillStyle = 'rgba(2,6,23,0.25)';
    ctx.fillRect(0, 0, W, H);
    // sharp boxes around the hands
    for (const h of hands) {
      let x0 = Infinity;
      let y0 = Infinity;
      let x1 = -Infinity;
      let y1 = -Infinity;
      for (const p of h.image) {
        x0 = Math.min(x0, p[0]);
        y0 = Math.min(y0, p[1]);
        x1 = Math.max(x1, p[0]);
        y1 = Math.max(y1, p[1]);
      }
      const m = 0.25 * Math.max(x1 - x0, y1 - y0);
      x0 = Math.max(0, x0 - m);
      y0 = Math.max(0, y0 - m);
      x1 = Math.min(fw, x1 + m);
      y1 = Math.min(fh, y1 + m);
      if (x1 > x0 && y1 > y0) ctx.drawImage(video, x0, y0, x1 - x0, y1 - y0, ox + x0 * k, oy + y0 * k, (x1 - x0) * k, (y1 - y0) * k);
    }
    // the writing zone (Mode Air) or the projected screen (Mode Mur): a bright line on a dark one
    const outline = (path, color) => {
      ctx.setLineDash([]);
      path();
      ctx.lineWidth = 5 * dpr;
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.65)';
      ctx.stroke();
      ctx.lineWidth = 2.5 * dpr;
      ctx.strokeStyle = color;
      ctx.stroke();
    };
    if (zone) {
      const a = P([zone.x, zone.y]);
      outline(() => {
        ctx.beginPath();
        ctx.rect(a[0], a[1], zone.w * k, zone.h * k);
      }, '#22d3ee');
    }
    if (quad) {
      outline(() => {
        ctx.beginPath();
        quad.forEach((q, i) => {
          const p = P(q);
          if (i) ctx.lineTo(p[0], p[1]);
          else ctx.moveTo(p[0], p[1]);
        });
        ctx.closePath();
      }, '#a78bfa');
    }
    ctx.lineWidth = 2 * dpr;
    if (win) {
      ctx.strokeStyle = 'rgba(250,204,21,0.8)';
      ctx.setLineDash([6 * dpr, 5 * dpr]);
      const a = P([win.x, win.y]);
      ctx.strokeRect(a[0], a[1], win.w * k, win.h * k);
      ctx.setLineDash([]);
    }
    for (const h of hands) {
      const t = tracked.find((x) => x.hand === h);
      const active = t && t.id === activeId;
      ctx.strokeStyle = active ? '#22d3ee' : '#e2e8f0';
      ctx.lineWidth = (active ? 3 : 2) * dpr;
      ctx.beginPath();
      for (const [i, j] of LINKS) {
        const a = P(h.image[i]);
        const b = P(h.image[j]);
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
      }
      ctx.stroke();
      ctx.fillStyle = active ? '#f472b6' : '#e2e8f0';
      for (const i of [4, 8]) {
        const p = P(h.image[i]);
        ctx.beginPath();
        ctx.arc(p[0], p[1], 4 * dpr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}
