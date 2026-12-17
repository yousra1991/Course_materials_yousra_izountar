// "Écriture nette" (app/js/handwriting.js): handwritten digits, signs and letters become text.
import test from 'node:test';
import assert from 'node:assert/strict';
import { recognizeInk, segment, cloud, pDistance, TEMPLATE_STROKES } from '../../app/js/handwriting.js';
import { writeLine } from './handwriting-synth.mjs';

test('every template is a list of strokes of [x, y] points', () => {
  for (const [k, variants] of Object.entries(TEMPLATE_STROKES)) {
    for (const v of variants) {
      assert.ok(v.every((s) => s.length >= 2 && s.every((p) => p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]))), k);
    }
  }
});

test('$P: the order and direction of the strokes do not matter', () => {
  const plus = [[[0.3, 0.2], [0.3, 0.8]], [[0, 0.5], [0.6, 0.5]]];
  const other = [[[0.6, 0.5], [0, 0.5]], [[0.3, 0.8], [0.3, 0.2]]];
  assert.ok(pDistance(cloud(plus), cloud(other)) < 0.15);
  assert.ok(pDistance(cloud(plus), cloud([[[0, 0], [0.6, 0.02], [0.2, 1]]])) > 0.5);
});

test('calculations and words written with varied hands come back as text', () => {
  const LINES = ['12 + 7 = 19', '45 − 18 = 27', '6 × 8 = 48', '56 ÷ 7 = 8', '(3 + 2) × 4 = 20', '100', 'x + 2 = 5',
    'bonjour', 'le cercle', 'Le rectangle', 'ABC', 'Exercice 2', 'élève', 'Paris', 'somme'];
  let ok = 0;
  let wrong = 0;
  for (let seed = 1; seed <= 4; seed++) {
    for (const text of LINES) {
      const r = recognizeInk(writeLine(text, { seed: seed * 131 + text.length, h: 45 + seed * 15 }));
      if (r.length === 1 && r[0].text === text) ok++;
      else if (r.length) wrong++;
    }
  }
  const n = LINES.length * 4;
  assert.ok(ok >= 0.9 * n, `${ok}/${n} lines exact`);
  assert.ok(wrong <= 0.08 * n, `${wrong}/${n} lines wrong`);
});

test('the text is placed where the hand wrote, at the size of the writing', () => {
  const [r] = recognizeInk(writeLine('2024', { seed: 3, x: 300, baseline: 500, h: 80, slant: 0 }));
  assert.equal(r.text, '2024');
  assert.ok(Math.abs(r.x - 300) < 15, `x ${r.x}`);
  assert.ok(Math.abs(r.baseline - 500) < 12, `baseline ${r.baseline}`);
  assert.ok(r.size > 80 && r.size < 150, `size ${r.size}`);
});

test('two lines are read apart; a drawing stays a drawing', () => {
  const a = writeLine('3 + 4 = 7', { seed: 8, x: 100, baseline: 200, h: 60 });
  const b = writeLine('le cercle', { seed: 9, x: 120, baseline: 360, h: 60 }).map((s) => ({ ...s, id: `b${s.id}` }));
  const lines = segment([...a, ...b]);
  assert.equal(lines.length, 2);
  const r = recognizeInk([...a, ...b]);
  assert.deepEqual(r.map((l) => l.text), ['3 + 4 = 7', 'le cercle']);
  // a large spiral (a drawing, not a character) is left alone
  const spiral = Array.from({ length: 120 }, (_, i) => [600 + Math.cos(i / 6) * i * 3, 400 + Math.sin(i / 6) * i * 3]);
  assert.deepEqual(recognizeInk([{ id: 's', pts: spiral }]), []);
  // scribbles that are no character are not turned into text
  const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  let converted = 0;
  for (let k = 0; k < 20; k++) {
    const pts = Array.from({ length: 30 }, () => [200 + rnd() * 60, 300 + rnd() * 60]);
    if (recognizeInk([{ id: `r${k}`, pts }]).length) converted++;
  }
  assert.ok(converted <= 4, `${converted}/20 scribbles became text`);
});
