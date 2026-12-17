// calc.js — the gesture calculator: tokens, operator precedence (no eval), French formatting.

export const OPS = {
  '+': { prec: 1, color: '#16a34a', name: 'plus' },
  '−': { prec: 1, color: '#dc2626', name: 'moins' },
  '×': { prec: 2, color: '#2563eb', name: 'fois' },
  '÷': { prec: 2, color: '#9333ea', name: 'divisé par' },
};
export const EQUALS_COLOR = '#ea580c';
export const MAX_DIGITS = 9;

const toNumber = (text) => Number(text.replace('−', '-').replace(',', '.'));

// Rounds away binary noise (0.1 + 0.2) and formats in French: "1 234,5".
export function formatNumber(v) {
  if (!Number.isFinite(v)) return 'Erreur';
  const r = Number(v.toPrecision(12));
  const abs = Math.abs(r);
  if (abs !== 0 && (abs >= 1e12 || abs < 1e-6)) return r.toExponential(6).replace('.', ',').replace('e', ' × 10^');
  const s = r.toLocaleString('fr-FR', { maximumFractionDigits: 8, useGrouping: true });
  return s.replace(/ | /g, ' ').replace('-', '−');
}

// Evaluates [num, op, num, op, num...]: × and ÷ before + and −. Returns {value} or {error}.
export function evaluate(tokens) {
  if (!tokens.length) return { error: 'vide' };
  const nums = [];
  const ops = [];
  for (let i = 0; i < tokens.length; i++) {
    const tk = tokens[i];
    if (i % 2 === 0) {
      if (tk.type !== 'num') return { error: 'expression' };
      const v = toNumber(tk.text);
      if (!Number.isFinite(v)) return { error: 'expression' };
      nums.push(v);
    } else {
      if (tk.type !== 'op') return { error: 'expression' };
      ops.push(tk.op);
    }
  }
  if (nums.length !== ops.length + 1) return { error: 'expression' };
  // first pass: × ÷
  const n2 = [nums[0]];
  const o2 = [];
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    const b = nums[i + 1];
    if (op === '×' || op === '÷') {
      if (op === '÷' && b === 0) return { error: 'division par zéro' };
      const a = n2.pop();
      n2.push(op === '×' ? a * b : a / b);
    } else {
      o2.push(op);
      n2.push(b);
    }
  }
  let v = n2[0];
  for (let i = 0; i < o2.length; i++) v = o2[i] === '+' ? v + n2[i + 1] : v - n2[i + 1];
  return { value: Number(v.toPrecision(12)) };
}

// ------------------------------------------------------------------ exact fractions
const babs = (a) => (a < 0n ? -a : a);
function gcd(a, b) {
  a = babs(a);
  b = babs(b);
  while (b) [a, b] = [b, a % b];
  return a || 1n;
}
function frac(n, d) {
  if (d < 0n) [n, d] = [-n, -d];
  const g = gcd(n, d);
  return [n / g, d / g];
}
// "12,25" -> [49n, 4n]
function textFraction(text) {
  const t = text.replace('−', '-');
  const [i, f = ''] = t.split(',');
  const d = 10n ** BigInt(f.length);
  const sign = t.startsWith('-') ? -1n : 1n;
  return frac(sign * (babs(BigInt(i.replace('-', '') || '0')) * d + BigInt(f || '0')), d);
}

// The exact value of [num, op, num...] as an irreducible fraction [num, den] (BigInt), or null
// (division by zero, bad expression). Same precedence as evaluate().
export function evaluateFraction(tokens) {
  if (!tokens.length || tokens.length % 2 === 0) return null;
  const nums = [];
  const ops = [];
  for (let i = 0; i < tokens.length; i++) {
    const tk = tokens[i];
    if (i % 2 === 0) {
      if (tk.type !== 'num' || !/^−?\d*(,\d*)?$/.test(tk.text) || tk.text === '−') return null;
      nums.push(textFraction(tk.text.endsWith(',') ? tk.text.slice(0, -1) : tk.text));
    } else ops.push(tk.op);
  }
  const n2 = [nums[0]];
  const o2 = [];
  for (let i = 0; i < ops.length; i++) {
    const [bn, bd] = nums[i + 1];
    if (ops[i] === '×' || ops[i] === '÷') {
      const [an, ad] = n2.pop();
      if (ops[i] === '÷' && bn === 0n) return null;
      n2.push(ops[i] === '×' ? frac(an * bn, ad * bd) : frac(an * bd, ad * bn));
    } else {
      o2.push(ops[i]);
      n2.push([bn, bd]);
    }
  }
  let [vn, vd] = n2[0];
  for (let i = 0; i < o2.length; i++) {
    const [bn, bd] = n2[i + 1];
    [vn, vd] = frac(o2[i] === '+' ? vn * bd + bn * vd : vn * bd - bn * vd, vd * bd);
  }
  return [vn, vd];
}

// "1/3" for a result that is not a whole number and whose denominator stays readable, else null.
export function fractionText(tokens, maxDen = 1000n) {
  const f = evaluateFraction(tokens);
  if (!f || f[1] === 1n || f[1] > maxDen) return null;
  return `${f[0] < 0n ? '−' : ''}${babs(f[0])}/${f[1]}`;
}

// ------------------------------------------------------------------ exercises (answer with the fingers)
export const EXERCISE_LEVELS = ['add10', 'add20', 'sub20', 'mul', 'mix'];

// A question for the level: {a, op, b, answer, text}. rnd() in [0, 1).
export function makeExercise(level, rnd = Math.random) {
  const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
  if (level === 'mix') level = EXERCISE_LEVELS[int(0, 3)];
  let a, b, op;
  if (level === 'add10') {
    a = int(0, 10);
    b = int(0, 10 - a);
    op = '+';
  } else if (level === 'add20') {
    a = int(1, 19);
    b = int(1, 20 - a);
    op = '+';
  } else if (level === 'sub20') {
    a = int(2, 20);
    b = int(0, a);
    op = '−';
  } else {
    a = int(2, 9);
    b = int(1, 10);
    op = '×';
  }
  const answer = op === '+' ? a + b : op === '−' ? a - b : a * b;
  return { a, op, b, answer, text: `${a} ${op} ${b}`, level };
}

// "7 × 1 = 7" ... "7 × 10 = 70"
export function tableLines(n, upTo = 10) {
  const out = [];
  for (let i = 1; i <= upTo; i++) out.push({ a: n, b: i, value: n * i, text: `${n} × ${i} = ${n * i}` });
  return out;
}

export class Calculator {
  constructor() {
    this.history = [];
    this.clear();
  }

  clear() {
    this.tokens = [];
    this.result = null; // {value, text} after '='
    this.error = null;
    this.done = false; // the last key was '='
  }

  last() {
    return this.tokens[this.tokens.length - 1];
  }

  // key: '0'..'9', ',', '+', '−', '×', '÷', '=', 'C', '⌫'. Returns true if something changed.
  input(key) {
    if (key === '-') key = '−';
    if (key === '*' || key === 'x') key = '×';
    if (key === '/') key = '÷';
    if (key === '.') key = ',';
    if (key === 'C') {
      this.clear();
      return true;
    }
    if (key === '⌫') return this.backspace();
    if (/^[0-9]$/.test(key)) return this.digit(key);
    if (key === ',') return this.comma();
    if (key in OPS) return this.operator(key);
    if (key === '=') return this.equals();
    return false;
  }

  digit(d) {
    if (this.done || this.error) this.clear();
    const last = this.last();
    if (last && last.type === 'num') {
      const digits = last.text.replace(/[^0-9]/g, '').length;
      if (digits >= MAX_DIGITS) return false;
      if (last.text === '0') last.text = d;
      else if (last.text === '−0') last.text = '−' + d;
      else last.text += d;
    } else {
      this.tokens.push({ type: 'num', text: d });
    }
    return true;
  }

  comma() {
    if (this.done || this.error) this.clear();
    const last = this.last();
    if (last && last.type === 'num') {
      if (last.text.includes(',')) return false;
      last.text += last.text === '−' ? '0,' : ',';
    } else {
      this.tokens.push({ type: 'num', text: '0,' });
    }
    return true;
  }

  operator(op) {
    if (this.error) this.clear();
    if (this.done && this.result) {
      this.tokens = [{ type: 'num', text: this.result.text.replace(/ /g, '') }];
      this.done = false;
      this.result = null;
    }
    const last = this.last();
    if (!last) {
      if (op === '−') {
        this.tokens.push({ type: 'num', text: '−' });
        return true;
      }
      return false;
    }
    if (last.type === 'op') {
      last.op = op; // a new operator replaces the previous one
      return true;
    }
    if (last.text === '−') return false;
    if (last.text.endsWith(',')) last.text = last.text.slice(0, -1);
    this.tokens.push({ type: 'op', op });
    return true;
  }

  equals() {
    if (this.done) return false;
    while (this.tokens.length && (this.last().type === 'op' || this.last().text === '−')) this.tokens.pop();
    if (!this.tokens.length) return false;
    const r = evaluate(this.tokens);
    if (r.error) {
      this.error = r.error;
      return true;
    }
    this.result = { value: r.value, text: formatNumber(r.value), frac: fractionText(this.tokens) };
    this.history.unshift({ expr: this.expression(), tokens: this.tokens.map((t) => ({ ...t })), ...this.result });
    if (this.history.length > 30) this.history.pop();
    this.done = true;
    return true;
  }

  backspace() {
    if (this.done) {
      this.done = false;
      this.result = null;
      return true;
    }
    this.error = null;
    const last = this.last();
    if (!last) return false;
    if (last.type === 'op') this.tokens.pop();
    else {
      last.text = last.text.slice(0, -1);
      if (!last.text) this.tokens.pop();
    }
    return true;
  }

  // "12 + 7 × 3"
  expression() {
    return this.tokens.map((t) => (t.type === 'op' ? t.op : t.text)).join(' ');
  }

  // Value of the expression as typed so far (null if incomplete).
  preview() {
    const tk = this.tokens.slice();
    while (tk.length && tk[tk.length - 1].type === 'op') tk.pop();
    if (tk.length < 3) return null;
    const r = evaluate(tk);
    return r.error ? null : formatNumber(r.value);
  }
}
