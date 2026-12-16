// The Arabic interface: every French text of the code and of index.html has an Arabic text,
// with the same {placeholders}, and tr() fills them in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import AR from '../../app/js/lang-ar.js';
import { tr, setLang, missingKeys } from '../../app/js/i18n.js';

const APP = fileURLToPath(new URL('../../app/', import.meta.url));

// keys in the code: tr('…') and N_('…'), single-quoted literals only
export function codeKeys() {
  const keys = new Set();
  for (const f of readdirSync(APP + 'js')) {
    if (!f.endsWith('.js') || f.startsWith('lang-')) continue;
    const src = readFileSync(APP + 'js/' + f, 'utf8');
    for (const m of src.matchAll(/\b(?:tr|N_)\(\s*'((?:[^'\\]|\\.)*)'/g)) keys.add(m[1].replace(/\\'/g, "'"));
  }
  return keys;
}

// keys in index.html: the texts between tags, and the title / placeholder / aria-label / alt attributes
export function htmlKeys() {
  const html = readFileSync(APP + 'index.html', 'utf8')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<head>[\s\S]*?<\/head>/, '')
    .replace(/<kbd>[^<]*<\/kbd>/g, '');
  const keys = new Set();
  const letters = /[A-Za-zÀ-ÿ]/;
  for (const m of html.matchAll(/>([^<]+)</g)) {
    const text = m[1].trim();
    if (text && letters.test(text)) keys.add(text);
  }
  // a text inside an element with data-t="ctx" gets the key "ctx|text"
  for (const m of html.matchAll(/<[^>]*data-t="([^"]+)"[^>]*>([^<]+)</g)) keys.add(`${m[1]}|${m[2].trim()}`);
  for (const m of html.matchAll(/\s(?:title|placeholder|aria-label|alt)="([^"]+)"/g)) if (letters.test(m[1])) keys.add(m[1]);
  keys.add('Hand Board — tableau interactif à la main');
  return keys;
}

const holes = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

test('every French text of the code and of index.html has an Arabic text', () => {
  const missing = [...codeKeys(), ...htmlKeys()].filter((k) => !(k in AR));
  assert.deepEqual(missing, []);
});

test('Arabic texts keep the placeholders and the HTML tags of the French', () => {
  for (const [k, v] of Object.entries(AR)) {
    assert.equal(holes(v), holes(k), `placeholders of: ${k}`);
    const tags = (s) => (s.match(/<\/?[a-z]+/g) || []).sort().join(' ');
    assert.equal(tags(v), tags(k), `tags of: ${k}`);
    assert.ok(v.trim().length, `empty: ${k}`);
  }
});

test('no Arabic text is left over that the code does not use', () => {
  const used = new Set([...codeKeys(), ...htmlKeys()]);
  assert.deepEqual(Object.keys(AR).filter((k) => !used.has(k)), []);
});

test('tr() gives the French or the Arabic, with the values filled in', () => {
  setLang('fr');
  assert.equal(tr('Page {i} / {n}', { i: 2, n: 5 }), 'Page 2 / 5');
  assert.equal(tr('cancel|Annuler'), 'Annuler');
  setLang('ar');
  assert.equal(tr('Page {i} / {n}', { i: 2, n: 5 }), AR['Page {i} / {n}'].replace('{i}', '2').replace('{n}', '5'));
  assert.notEqual(tr('cancel|Annuler'), tr('Annuler')); // "cancel" and "undo" are two words in Arabic
  assert.equal(tr('a text with no translation'), 'a text with no translation');
  assert.ok(missingKeys().includes('a text with no translation'));
  setLang('fr');
});
