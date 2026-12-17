// instruments.js — the ruler and the protractor laid on the page (not part of the document:
// they are never saved or exported). Pinch on an instrument to move it; pinch on its round
// handle to turn it. With the pen, a line started along the ruler's edge is drawn straight
// along it. Board units (the page is 1600 x 900).

import { FONT } from './board.js';
import { tr } from './i18n.js';

const RULER = { len: 1000, w: 92, unit: 40 }; // one "centimetre" = 40 units, ticks every 4
const PROT = { r: 270 };
const HANDLE_R = 30;
const deg = (r) => (r * 180) / Math.PI;

function rot(p, c, a) {
  const s = Math.sin(a);
  const k = Math.cos(a);
  const dx = p[0] - c[0];
  const dy = p[1] - c[1];
  return [c[0] + dx * k - dy * s, c[1] + dx * s + dy * k];
}

export class Instruments {
  constructor() {
    this.ruler = { on: false, x: 300, y: 560, angle: 0 }; // (x, y) = left end of the drawing edge
    this.prot = { on: false, x: 800, y: 620, angle: 0 }; // (x, y) = centre of the base
    this.drag = null;
  }

  get any() {
    return this.ruler.on || this.prot.on;
  }

  toggle(name) {
    const it = name === 'ruler' ? this.ruler : this.prot;
    it.on = !it.on;
    return it.on;
  }

  // ruler drawing edge: from its left end along its angle
  rulerEdge() {
    const r = this.ruler;
    const a = [r.x, r.y];
    return { a, b: [r.x + RULER.len * Math.cos(r.angle), r.y + RULER.len * Math.sin(r.angle)] };
  }

  // Which part of an instrument is under p: {name, part: 'body'|'turn'} or null.
  hit(p) {
    if (this.ruler.on) {
      const r = this.ruler;
      const q = rot(p, [r.x, r.y], -r.angle); // in the ruler's frame: x along, y down into the body
      const handle = [r.x + RULER.len - 46, r.y + RULER.w / 2];
      if (Math.hypot(q[0] - handle[0], q[1] - handle[1]) <= HANDLE_R + 8) return { name: 'ruler', part: 'turn' };
      if (q[0] >= r.x && q[0] <= r.x + RULER.len && q[1] >= r.y + 14 && q[1] <= r.y + RULER.w) return { name: 'ruler', part: 'body' };
    }
    if (this.prot.on) {
      const o = this.prot;
      const q = rot(p, [o.x, o.y], -o.angle);
      const handle = [o.x + PROT.r + 34, o.y - 6];
      if (Math.hypot(q[0] - handle[0], q[1] - handle[1]) <= HANDLE_R + 8) return { name: 'prot', part: 'turn' };
      const d = Math.hypot(q[0] - o.x, q[1] - o.y);
      if (q[1] <= o.y + 4 && d <= PROT.r && d >= 70) return { name: 'prot', part: 'body' };
    }
    return null;
  }

  // the pen starts near the ruler edge: returns the line to follow, or null
  snapLine(p) {
    if (!this.ruler.on) return null;
    const { a, b } = this.rulerEdge();
    const L = RULER.len;
    const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const t = (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1];
    const n = -(p[0] - a[0]) * u[1] + (p[1] - a[1]) * u[0]; // > 0 inside the ruler
    if (t < -10 || t > L + 10 || n < -45 || n > 18) return null;
    return { a, u };
  }

  project(line, p) {
    const t = (p[0] - line.a[0]) * line.u[0] + (p[1] - line.a[1]) * line.u[1];
    return [line.a[0] + t * line.u[0], line.a[1] + t * line.u[1]];
  }

  begin(h, p) {
    const it = h.name === 'ruler' ? this.ruler : this.prot;
    const c = [it.x, it.y];
    this.drag = { ...h, it, p0: p, x0: it.x, y0: it.y, a0: it.angle, start: Math.atan2(p[1] - c[1], p[0] - c[0]) };
  }

  move(p) {
    const d = this.drag;
    if (!d) return;
    if (d.part === 'body') {
      d.it.x = d.x0 + p[0] - d.p0[0];
      d.it.y = d.y0 + p[1] - d.p0[1];
    } else {
      let a = d.a0 + Math.atan2(p[1] - d.y0, p[0] - d.x0) - d.start;
      // a gentle pull to the multiples of 15°
      const snap = (Math.round(deg(a) / 15) * 15 * Math.PI) / 180;
      if (Math.abs(a - snap) < (2 * Math.PI) / 180) a = snap;
      d.it.angle = a;
    }
  }

  end() {
    this.drag = null;
  }

  // the angle shown while turning (degrees, 0-359)
  angleText() {
    const d = this.drag;
    if (!d || d.part !== 'turn') return null;
    return `${((Math.round(-deg(d.it.angle)) % 360) + 360) % 360}°`;
  }

  draw(ctx, dark) {
    if (this.ruler.on) this.drawRuler(ctx, dark);
    if (this.prot.on) this.drawProt(ctx, dark);
    const txt = this.angleText();
    if (txt) {
      const it = this.drag.it;
      ctx.save();
      ctx.font = `800 40px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#0891b2';
      ctx.fillText(txt, it.x, it.y - 30);
      ctx.restore();
    }
  }

  drawRuler(ctx, dark) {
    const r = this.ruler;
    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.rotate(r.angle);
    ctx.fillStyle = dark ? 'rgba(255, 255, 255, 0.18)' : 'rgba(254, 240, 138, 0.55)';
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.7)' : 'rgba(161, 98, 7, 0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(0, 0, RULER.len, RULER.w, 6);
    ctx.fill();
    ctx.stroke();
    const ink = dark ? '#f8fafc' : '#422006';
    ctx.strokeStyle = ink;
    ctx.fillStyle = ink;
    ctx.font = `700 17px ${FONT}`;
    ctx.textAlign = 'center';
    // a small tick every 4 units ("mm"), numbered every 40 units ("cm")
    for (let k = 0; 20 + k * (RULER.unit / 10) <= RULER.len - 90; k++) {
      const x = k * (RULER.unit / 10);
      const major = k % 10 === 0;
      const mid = k % 5 === 0;
      ctx.lineWidth = major ? 2 : 1.2;
      ctx.beginPath();
      ctx.moveTo(20 + x, 0);
      ctx.lineTo(20 + x, major ? 30 : mid ? 22 : 13);
      ctx.stroke();
      if (major) ctx.fillText(String(k / 10), 20 + x, 50);
    }
    // turn handle
    ctx.fillStyle = 'rgba(8, 145, 178, 0.85)';
    ctx.beginPath();
    ctx.arc(RULER.len - 46, RULER.w / 2, HANDLE_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = `800 32px ${FONT}`;
    ctx.textBaseline = 'middle';
    ctx.fillText('⟳', RULER.len - 46, RULER.w / 2 + 2);
    ctx.restore();
  }

  drawProt(ctx, dark) {
    const o = this.prot;
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(o.angle);
    ctx.fillStyle = dark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(186, 230, 253, 0.5)';
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.75)' : 'rgba(3, 105, 161, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, PROT.r, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 70, Math.PI, 0);
    ctx.stroke();
    const ink = dark ? '#f8fafc' : '#0c4a6e';
    ctx.strokeStyle = ink;
    ctx.fillStyle = ink;
    ctx.font = `700 16px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let a = 0; a <= 180; a++) {
      const t = Math.PI + (a * Math.PI) / 180;
      const len = a % 10 === 0 ? 26 : a % 5 === 0 ? 17 : 9;
      ctx.lineWidth = a % 10 === 0 ? 1.8 : 1;
      ctx.beginPath();
      ctx.moveTo(PROT.r * Math.cos(t), PROT.r * Math.sin(t));
      ctx.lineTo((PROT.r - len) * Math.cos(t), (PROT.r - len) * Math.sin(t));
      ctx.stroke();
      if (a % 10 === 0) ctx.fillText(String(a), (PROT.r - 44) * Math.cos(t), (PROT.r - 44) * Math.sin(t));
    }
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-12, 0);
    ctx.lineTo(12, 0);
    ctx.moveTo(0, -12);
    ctx.lineTo(0, 0);
    ctx.stroke();
    ctx.fillStyle = 'rgba(8, 145, 178, 0.85)';
    ctx.beginPath();
    ctx.arc(PROT.r + 34, -6, HANDLE_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = `800 32px ${FONT}`;
    ctx.fillText('⟳', PROT.r + 34, -4);
    ctx.restore();
  }
}

export const instrumentLabel = (name) => (name === 'ruler' ? tr('Règle') : tr('Rapporteur'));
