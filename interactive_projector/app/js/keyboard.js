// keyboard.js — the keyboard drawn on the board, typed with the hand: aim at a key and pinch
// (Mode Mur: touch it with the index), or click / touch it. Layouts: French (AZERTY), Arabic and
// "123" (digits and maths signs). It types into a target given by the app: a text placed on
// the page (Texte tool) or the function of the plotter (y = …). The physical keyboard types into
// it too while it is open.

import { tr, N_ } from './i18n.js';

// special keys: ⇧ shift, ⌫ backspace, ␣ space, ⏎ write, ✕ close, and layout switches
const LAYOUTS = {
  fr: [
    ['a', 'z', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
    ['q', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'm'],
    ['⇧', 'w', 'x', 'c', 'v', 'b', 'n', 'é', 'è', '⌫'],
    ['@123', '@ar', 'à', 'ç', '␣', "'", '.', '?', '⏎'],
  ],
  ar: [
    ['ض', 'ص', 'ث', 'ق', 'ف', 'غ', 'ع', 'ه', 'خ', 'ح', 'ج'],
    ['ش', 'س', 'ي', 'ب', 'ل', 'ا', 'ت', 'ن', 'م', 'ك', 'ط'],
    ['ئ', 'ء', 'ؤ', 'ر', 'ى', 'ة', 'و', 'ز', 'ظ', 'د', '⌫'],
    ['@123', '@fr', 'ذ', 'أ', '␣', 'إ', '،', '؟', '⏎'],
  ],
  num: [
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
    ['+', '−', '×', '÷', '=', '(', ')', '²', '³', '√'],
    ['x', 'y', '<', '>', '≤', '≥', '%', 'π', ',', '⌫'],
    ['@abc', '/', '^', '°', '␣', ':', '.', '!', '⏎'],
  ],
};
const WIDE = { '␣': 3, '⏎': 1.6, '@123': 1.3, '@abc': 1.3, '@ar': 1.1, '@fr': 1.1, '⇧': 1.2, '⌫': 1.2 };
const LABELS = { '␣': N_('espace'), '@123': '123', '@abc': 'abc', '@ar': 'ع', '@fr': 'FR', '⏎': N_('Écrire'), '⇧': '⇧', '⌫': '⌫' };

export class Keyboard {
  constructor(el) {
    this.el = el;
    this.text = '';
    this.shift = false;
    this.layout = 'fr';
    this.letters = 'fr'; // layout to come back to from "123"
    this.target = null; // {kind: 'text'|'plot', ...}
    this.onChange = null; // (text) => void
    this.onSubmit = null; // (text, target) => void
    this.onClose = null; // (target) => void
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-key]');
      if (b) this.press(b.dataset.key);
      else if (e.target.closest('[data-kb-close]')) this.close();
    });
  }

  get isOpen() {
    return !this.el.classList.contains('hidden');
  }

  // target: {kind, title, prefix, text, layout}
  open(target) {
    this.target = target;
    this.text = target.text || '';
    this.shift = false;
    const lay = target.layout || this.letters;
    this.layout = lay;
    if (lay !== 'num') this.letters = lay;
    this.el.classList.remove('hidden');
    this.render();
    this.changed();
  }

  close(submitted = false) {
    if (!this.isOpen) return;
    this.el.classList.add('hidden');
    const t = this.target;
    this.target = null;
    if (!submitted && this.onClose) this.onClose(t);
  }

  press(key) {
    if (key === '⏎') {
      const t = this.target;
      const text = this.text;
      this.close(true);
      if (this.onSubmit) this.onSubmit(text, t);
      return;
    }
    if (key === '⌫') this.text = Array.from(this.text).slice(0, -1).join('');
    else if (key === '⇧') {
      this.shift = !this.shift;
      this.render();
      return;
    } else if (key.startsWith('@')) {
      const lay = key === '@123' ? 'num' : key === '@abc' ? this.letters : key.slice(1);
      this.layout = lay;
      if (lay !== 'num') this.letters = lay;
      this.render();
      return;
    } else this.type(key === '␣' ? ' ' : key);
    this.changed();
  }

  // one or more characters (also from the physical keyboard)
  type(chars) {
    let c = chars;
    if (this.shift && c.length === 1) {
      c = c.toUpperCase();
      this.shift = false;
      this.render();
    }
    if (Array.from(this.text).length + Array.from(c).length > 120) return;
    this.text += c;
    this.changed();
  }

  backspace() {
    this.press('⌫');
  }

  changed() {
    const line = this.el.querySelector('.kbText');
    if (line) {
      line.textContent = this.text;
      line.dir = /[\u0590-\u08ff]/.test(this.text) ? 'rtl' : 'ltr';
    }
    if (this.onChange) this.onChange(this.text, this.target);
  }

  render() {
    const t = this.target || {};
    const rows = LAYOUTS[this.layout]
      .map((row) => {
        const keys = row
          .map((k) => {
            const label = k in LABELS ? tr(LABELS[k]) : this.shift ? k.toUpperCase() : k;
            const cls = [k.length > 1 || k in LABELS ? 'fn' : '', k === '⏎' ? 'primary' : '', k === '⇧' && this.shift ? 'on' : ''].filter(Boolean).join(' ');
            return `<button data-key="${k}" style="flex:${WIDE[k] || 1}"${cls ? ` class="${cls}"` : ''}>${label}</button>`;
          })
          .join('');
        return `<div class="kbRow">${keys}</div>`;
      })
      .join('');
    this.el.innerHTML =
      `<header><span class="kbTitle">${t.title || tr('Clavier')}</span>` +
      `<div class="kbLine">${t.prefix ? `<b class="kbPrefix">${t.prefix}</b>` : ''}<span class="kbText"></span><span class="caret"></span></div>` +
      `<button class="round" data-kb-close title="${tr('Fermer (Échap)')}">✕</button></header>` +
      `<div class="kbKeys" data-layout="${this.layout}">${rows}</div>`;
    const line = this.el.querySelector('.kbText');
    line.textContent = this.text;
    line.dir = /[\u0590-\u08ff]/.test(this.text) ? 'rtl' : 'ltr';
  }
}
