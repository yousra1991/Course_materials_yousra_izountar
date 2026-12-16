// i18n.js — interface language: French (the source text) or Arabic.
// tr("French text {n}", {n}) returns the Arabic text when the board is in Arabic, else the French.
// A key may carry a context before a '|' when one French word has two meanings
// ('cancel|Annuler' is "cancel", the toolbar's 'Annuler' is "undo"); the French shown is the
// part after the '|'. The static texts of index.html are translated in place (applyStatic).
// The tests check that every key of the code and of index.html has an Arabic text.

import AR from './lang-ar.js';

let lang = 'fr';
const missing = new Set();

export function setLang(l) {
  lang = l === 'ar' ? 'ar' : 'fr';
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.body && document.body.classList.toggle('rtl', lang === 'ar');
  }
}
export const getLang = () => lang;
export const isAr = () => lang === 'ar';
export const missingKeys = () => [...missing];

const fill = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m)) : s);

// N_("text") only marks a text to translate later (lists built before the language is known).
export const N_ = (s) => s;

export function tr(key, vars) {
  const fr = key.includes('|') ? key.slice(key.indexOf('|') + 1) : key;
  if (lang !== 'ar') return fill(fr, vars);
  const ar = AR[key];
  if (ar === undefined) {
    missing.add(key);
    return fill(fr, vars);
  }
  return fill(ar, vars);
}

// Date in the interface language (digits stay Western: 0-9, as in the Algerian school books).
export const dateText = (d) => new Date(d).toLocaleDateString(lang === 'ar' ? 'ar-DZ' : 'fr-FR', { day: 'numeric', month: 'numeric', year: 'numeric', numberingSystem: 'latn' });

// Static texts of index.html: text nodes and the title / placeholder / aria-label / alt attributes.
// The French text is kept on the node, so the page can be translated again.
const ATTRS = ['title', 'placeholder', 'aria-label', 'alt'];
export function applyStatic(root = document.body) {
  if (lang !== 'ar') return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) {
    const p = n.parentElement;
    if (!p || p.closest('script, style, kbd, [data-no-t]')) continue;
    const raw = n.__fr ?? n.nodeValue;
    const key = raw.trim();
    if (!key || !/[A-Za-zÀ-ÿ]/.test(key)) continue;
    n.__fr = raw;
    const ctx = p.closest('[data-t]');
    const k = ctx && ctx.dataset.t ? `${ctx.dataset.t}|${key}` : key;
    n.nodeValue = raw.replace(key, tr(k));
  }
  for (const el of root.querySelectorAll(ATTRS.map((a) => `[${a}]`).join(','))) {
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (!v || !/[A-Za-zÀ-ÿ]/.test(v)) continue;
      const fr = el[`__fr_${a}`] ?? v;
      el[`__fr_${a}`] = fr;
      el.setAttribute(a, tr(el.dataset.t ? `${el.dataset.t}|${fr}` : fr));
    }
  }
  document.title = tr('Hand Board — tableau interactif à la main');
}
