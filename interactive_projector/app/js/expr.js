// expr.js — a small parser for the function plotter: "y = f(x)" as a teacher writes it.
// No eval. Accepts: numbers (2,5 or 2.5), x, + - − × * · ÷ / ^ ² ³, parentheses, implicit
// products (2x, 3(x+1), x(x-1), 2sin(x)), sqrt √, |x| through abs(), sin cos tan, ln log exp,
// pi π and e. compile('x² - 2x + 1') returns a function of x, or throws an Error with `key`
// (French text for tr()) and `vars`.

import { N_ } from './i18n.js';

function fail(key, vars = {}) {
  const e = new Error(key.replace(/\{(\w+)\}/g, (_, k) => vars[k]));
  e.key = key;
  e.vars = vars;
  return e;
}

const FUNCS = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, sqrt: Math.sqrt, racine: Math.sqrt, abs: Math.abs,
  ln: Math.log, log: Math.log10, exp: Math.exp,
};
const CONSTS = { pi: Math.PI, 'π': Math.PI, e: Math.E };

export function tokenize(src) {
  const s = String(src)
    .replace(/^\s*(y|f\s*\(\s*x\s*\))\s*=/i, '')
    .replace(/[−–]/g, '-')
    .replace(/[×·*]/g, '*')
    .replace(/[÷:]/g, '/')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/√/g, 'sqrt');
  const out = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    const num = /^(\d+(?:[.,]\d+)?|[.,]\d+)/.exec(s.slice(i));
    if (num) {
      out.push({ t: 'num', v: parseFloat(num[1].replace(',', '.')) });
      i += num[1].length;
      continue;
    }
    const word = /^[a-zA-Zπ]+/.exec(s.slice(i));
    if (word) {
      let w = word[0].toLowerCase();
      // split runs like "xsin" or "2pix": longest known names first
      while (w) {
        const name = Object.keys(FUNCS).concat(Object.keys(CONSTS), ['x']).sort((a, b) => b.length - a.length).find((n) => w.startsWith(n));
        if (!name) throw fail(N_('Je ne connais pas « {w} »'), { w: word[0] });
        out.push(name === 'x' ? { t: 'x' } : name in FUNCS ? { t: 'fn', v: name } : { t: 'num', v: CONSTS[name] });
        w = w.slice(name.length);
      }
      i += word[0].length;
      continue;
    }
    if ('+-*/^()'.includes(c)) {
      out.push({ t: c });
      i++;
      continue;
    }
    throw fail(N_('Caractère inattendu : {c}'), { c });
  }
  // implicit products: 2x, 2(, x(, )(, )x, x x, 2sin
  const res = [];
  for (const tk of out) {
    const prev = res[res.length - 1];
    const endsValue = prev && (prev.t === 'num' || prev.t === 'x' || prev.t === ')');
    const startsValue = tk.t === 'num' || tk.t === 'x' || tk.t === '(' || tk.t === 'fn';
    if (endsValue && startsValue) res.push({ t: '*' });
    res.push(tk);
  }
  return res;
}

// Recursive descent: expr = term (('+'|'-') term)*, term = unary (('*'|'/') unary)*,
// unary = '-' unary | power, power = atom ('^' unary)?, atom = num | x | fn atom | '(' expr ')'
export function compile(src) {
  const tks = tokenize(src);
  if (!tks.length) throw fail(N_('Écrivez une fonction de x, par exemple x² − 2x + 1'));
  let i = 0;
  const peek = () => tks[i];
  const take = (t) => {
    if (!tks[i] || tks[i].t !== t) throw fail(t === ')' ? N_('Il manque une parenthèse fermante') : N_('Expression incomplète'));
    return tks[i++];
  };
  function expr() {
    let f = term();
    while (peek() && (peek().t === '+' || peek().t === '-')) {
      const op = tks[i++].t;
      const a = f;
      const b = term();
      f = op === '+' ? (x) => a(x) + b(x) : (x) => a(x) - b(x);
    }
    return f;
  }
  function term() {
    let f = unary();
    while (peek() && (peek().t === '*' || peek().t === '/')) {
      const op = tks[i++].t;
      const a = f;
      const b = unary();
      f = op === '*' ? (x) => a(x) * b(x) : (x) => a(x) / b(x);
    }
    return f;
  }
  function unary() {
    if (peek() && peek().t === '-') {
      i++;
      const a = unary();
      return (x) => -a(x);
    }
    if (peek() && peek().t === '+') {
      i++;
      return unary();
    }
    return power();
  }
  function power() {
    const a = atom();
    if (peek() && peek().t === '^') {
      i++;
      const b = unary();
      return (x) => Math.pow(a(x), b(x));
    }
    return a;
  }
  function atom() {
    const tk = peek();
    if (!tk) throw fail(N_('Expression incomplète'));
    i++;
    if (tk.t === 'num') return () => tk.v;
    if (tk.t === 'x') return (x) => x;
    if (tk.t === 'fn') {
      const fn = FUNCS[tk.v];
      const a = atom();
      return (x) => fn(a(x));
    }
    if (tk.t === '(') {
      const f = expr();
      take(')');
      return f;
    }
    throw fail(N_('Expression incomplète'));
  }
  const f = expr();
  if (i < tks.length) throw fail(tks[i].t === ')' ? N_('Parenthèse fermante en trop') : N_('Expression mal écrite'));
  return f;
}

// Samples f on [x0, x1] for a plot: returns runs of [x, y] points (a run breaks where f is not
// defined or jumps off the window, as tan(x) or 1/x do).
export function sample(f, x0, x1, yMin, yMax, n = 600) {
  const runs = [];
  let cur = [];
  const span = yMax - yMin;
  let prevY = null;
  for (let k = 0; k <= n; k++) {
    const x = x0 + ((x1 - x0) * k) / n;
    let y;
    try {
      y = f(x);
    } catch {
      y = NaN;
    }
    const ok = Number.isFinite(y) && y > yMin - span && y < yMax + span;
    const jump = prevY !== null && ok && Math.abs(y - prevY) > span;
    if (!ok || jump) {
      if (cur.length > 1) runs.push(cur);
      cur = [];
    }
    if (ok) cur.push([x, y]);
    prevY = ok ? y : null;
  }
  if (cur.length > 1) runs.push(cur);
  return runs;
}
