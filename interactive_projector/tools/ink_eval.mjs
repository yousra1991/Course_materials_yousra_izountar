// Offline check of "Écriture nette" (app/js/handwriting.js): words and calculations written with
// distorted strokes (slant, stretch, wobble, reversed strokes, random size), then recognised.
//   node tools/ink_eval.mjs   -> line accuracy and the lines that failed
import { recognizeInk, writeLine } from '../tests/js/handwriting-synth.mjs';

const LINES = [
  '12 + 7 = 19', '45 − 18 = 27', '6 × 8 = 48', '56 ÷ 7 = 8', '3 + 4 = 7', '100', '2024', '9 − 5 = 4', '(3 + 2) × 4 = 20',
  'bonjour', 'le cercle', 'un triangle', 'Alger', 'ABC', 'Exercice 2', 'x + 2 = 5', 'aire', 'demi droite', 'Le rectangle',
  'cours', 'fin', 'TD', 'Paris', 'chapitre 3', 'é', 'élève', 'mesure', 'angle', 'somme', 'produit',
];
let ok = 0;
let none = 0;
const bad = [];
const TRIALS = 6;
for (let seed = 1; seed <= TRIALS; seed++) {
  for (const text of LINES) {
    const strokes = writeLine(text, { seed: seed * 977 + text.length, x: 100, baseline: 300, h: 50 + (seed % 3) * 25 });
    const r = recognizeInk(strokes);
    const got = r.map((l) => l.text).join(' / ');
    if (got === text) ok++;
    else {
      if (!r.length) none++;
      bad.push(`${JSON.stringify(text)} -> ${r.length ? JSON.stringify(got) : '(kept as handwriting)'}`);
    }
  }
}
const n = LINES.length * TRIALS;
console.log(`exact ${ok}/${n} (${((100 * ok) / n).toFixed(0)} %), kept as handwriting ${none}, wrong text ${n - ok - none}`);
for (const b of [...new Set(bad)].slice(0, 40)) console.log('  ', b);
