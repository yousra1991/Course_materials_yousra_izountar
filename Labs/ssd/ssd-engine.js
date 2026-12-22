/* SSD labs - checking engine (runs in the browser, no server needed).
   XML parsing and DTD / XSD validation: libxml2-wasm. XPath 3.1 / XQuery 3.1: fontoxpath.
   XSLT 1.0: xslt-processor. All libraries are in ./vendor (MIT / LGPL, see vendor/README.md). */
import { XmlDocument, XmlDtd, DtdValidator, XsdValidator, ParseOption } from './vendor/libxml2/index.mjs';
import { Xslt, XmlParser } from './vendor/xslt/xslt-processor.mjs';

const fx = window.fontoxpath;

function errList(e) {
  const d = (e && e.details) || [];
  if (!d.length) return [String((e && e.message) || e).trim()];
  return d.slice(0, 4).map(x => (x.line ? 'Line ' + x.line + ': ' : '') + String(x.message || '').trim());
}

export function docText(spec) {
  const S = window.SSD;
  let t = spec.from === 'library' ? S.docs.library : S.base[spec.from];
  (spec.rep || []).forEach(([a, b]) => { t = t.replace(a, b); });
  return t;
}

function parseLx(text, opt) {
  return XmlDocument.fromString(text, opt ? { option: opt } : undefined);
}

export function wellFormed(text) {
  if (!String(text).trim()) return { ok: false, msg: 'The editor is empty.' };
  let d;
  try { d = parseLx(text); return { ok: true }; }
  catch (e) { return { ok: false, msg: errList(e).join('\n') }; }
  finally { if (d) d.dispose(); }
}

function domOf(text) { return new DOMParser().parseFromString(text, 'application/xml'); }

function xpBool(expr, node) {
  try { return !!fx.evaluateXPathToBoolean(expr, node); } catch (e) { return false; }
}

function runChecks(checks, code, dom, htmlDoc) {
  return (checks || []).map(c => {
    let ok = false;
    if (c.re) { try { ok = new RegExp(c.re, c.f || '').test(code); } catch (e) { ok = false; } }
    else if (htmlDoc) {
      try { ok = htmlDoc.evaluate('boolean(' + c.x + ')', htmlDoc, null, XPathResult.BOOLEAN_TYPE, null).booleanValue; } catch (e) { ok = false; }
    } else ok = xpBool(c.x, dom);
    if (c.no) ok = !ok;
    return { ok, label: c.t };
  });
}

/* ---------- canonical form of a query result ---------- */
function canonNode(n) {
  switch (n.nodeType) {
    case 9: return Array.from(n.childNodes).map(canonNode).join('');
    case 1: {
      const attrs = Array.from(n.attributes).filter(a => !/^xmlns(:|$)/.test(a.name))
        .map(a => a.name + '="' + a.value.replace(/\s+/g, ' ').trim() + '"').sort();
      const kids = Array.from(n.childNodes).map(canonNode).join('');
      return '<' + n.nodeName + (attrs.length ? ' ' + attrs.join(' ') : '') + '>' + kids + '</' + n.nodeName + '>';
    }
    case 2: return n.name + '="' + n.value.replace(/\s+/g, ' ').trim() + '"';
    case 3: case 4: return n.nodeValue.replace(/\s+/g, ' ').trim();
    case 8: return '';
    default: return '';
  }
}
function atomStr(v) {
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Math.round(v * 1e6) / 1e6);
  if (v && typeof v === 'object' && 'nodeType' in v) return (v.nodeType === 2 ? v.value : v.textContent).replace(/\s+/g, ' ').trim();
  if (Array.isArray(v)) return v.map(atomStr).join(' ');
  if (v instanceof Map || (v && typeof v === 'object')) return JSON.stringify(v);
  return String(v);
}
function canonItem(v) {
  if (v && typeof v === 'object' && 'nodeType' in v) return canonNode(v);
  return atomStr(v);
}
async function sha(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 24);
}
export async function querySig(items, unordered) {
  let c = items.map(canonItem), s = items.map(atomStr);
  if (unordered) { c = c.slice().sort(); s = s.slice().sort(); }
  return { canon: await sha(c.join('\n')), str: await sha(s.join('\n')), n: items.length };
}
function pretty(v) {
  if (v && typeof v === 'object' && 'nodeType' in v) {
    if (v.nodeType === 2) return v.name + '="' + v.value + '"';
    if (v.nodeType === 3) return '"' + v.nodeValue + '"';
    return new XMLSerializer().serializeToString(v).replace(/ xmlns="[^"]*"/g, '');
  }
  return atomStr(v);
}

function runQuery(lang, code, docTextStr) {
  const dom = domOf(docTextStr);
  const opts = { language: lang === 'xquery' ? fx.evaluateXPath.XQUERY_3_1_LANGUAGE : fx.evaluateXPath.XPATH_3_1_LANGUAGE };
  const r = fx.evaluateXPath(code, dom, null, null, fx.evaluateXPath.ALL_RESULTS_TYPE, opts);
  return Array.isArray(r) ? r : [r];
}

/* ---------- run one exercise ---------- */
export async function run(ex, code) {
  code = String(code == null ? '' : code);
  const res = { frac: 0, items: [], error: '', output: null, html: null };
  try {
    if (ex.type === 'text') { res.frac = null; return res; }

    if (ex.type === 'xml' || ex.type === 'xmldtd') {
      if (ex.type === 'xmldtd') {
        let d;
        try { d = parseLx(code, ParseOption.XML_PARSE_DTDVALID | ParseOption.XML_PARSE_NOENT); res.items.push({ ok: true, label: 'Valid against its own DTD' }); }
        catch (e) {
          const w = wellFormed(code);
          if (!w.ok) { res.error = 'Not well-formed.\n' + w.msg; return res; }
          res.items.push({ ok: false, label: 'Valid against its own DTD', msg: errList(e).join('\n') });
        } finally { if (d) d.dispose(); }
      } else {
        const w = wellFormed(code);
        if (!w.ok) { res.error = 'Not well-formed.\n' + w.msg; return res; }
      }
      res.items = res.items.concat(runChecks(ex.checks, code, domOf(code)));
    }

    else if (ex.type === 'dtd' || ex.type === 'xsd') {
      let dtd = null, xsdDoc = null, val = null;
      try {
        if (ex.type === 'dtd') {
          if (!code.trim()) throw new Error('The editor is empty.');
          dtd = XmlDtd.fromString(code);
          val = new DtdValidator(dtd);
        } else {
          const w = wellFormed(code);
          if (!w.ok) { res.error = 'Your schema is not well-formed.\n' + w.msg; return res; }
          xsdDoc = parseLx(code);
          val = XsdValidator.fromDoc(xsdDoc);
        }
      } catch (e) {
        res.error = 'Your ' + (ex.type === 'dtd' ? 'DTD' : 'schema') + ' has an error.\n' + errList(e).join('\n');
        if (xsdDoc) xsdDoc.dispose();
        return res;
      }
      try {
        res.items = runChecks(ex.checks, code, null);
        for (const t of ex.tests) {
          let d, accepted = true, msg = '';
          try { d = parseLx(docText(t.doc)); val.validate(d); }
          catch (e) { accepted = false; msg = errList(e).join('\n'); }
          finally { if (d) d.dispose(); }
          const ok = accepted === t.valid;
          res.items.push({
            ok, test: t.n, label: 'Document ' + t.n + ' - ' + t.why + (t.valid ? ' → must be accepted' : ' → must be rejected'),
            msg: t.valid ? (accepted ? '' : 'Rejected: ' + msg) : (accepted ? 'Accepted, but it is wrong: your ' + (ex.type === 'dtd' ? 'DTD' : 'schema') + ' is too loose.' : 'Rejected: ' + msg)
          });
        }
      } finally { try { val.dispose(); } catch (e) {} if (xsdDoc) xsdDoc.dispose(); }
    }

    else if (ex.type === 'query') {
      if (!code.trim()) { res.error = 'The editor is empty.'; return res; }
      let items;
      try { items = runQuery(ex.lang, code, window.SSD.docs.library); }
      catch (e) { res.error = 'Error in your ' + (ex.lang === 'xquery' ? 'XQuery' : 'XPath') + ' expression.\n' + String(e.message || e).split('\n').slice(0, 6).join('\n'); return res; }
      const sig = await querySig(items, ex.expect.unordered);
      const h = ex.expect.h || [];
      const ok = h.includes(sig.canon) || (ex.expect.mode === 'both' && h.includes(sig.str));
      res.output = items.slice(0, 60).map(pretty);
      res.count = items.length;
      res.items.push({ ok, label: 'Correct result', msg: ok ? '' : 'Your query returns ' + items.length + ' item(s); ' + ex.expect.n + ' expected.' + (items.length === ex.expect.n ? ' The number is right: check the values, the order or the shape.' : '') });
    }

    else if (ex.type === 'xslt') {
      const w = wellFormed(code);
      if (!w.ok) { res.error = 'Your stylesheet is not well-formed.\n' + w.msg; return res; }
      let out;
      try {
        const p = new XmlParser();
        out = await new Xslt().xsltProcess(p.xmlParse(window.SSD.docs.library), p.xmlParse(code));
      } catch (e) { res.error = 'The transformation failed.\n' + String(e.message || e).split('\n').slice(0, 4).join('\n'); return res; }
      res.html = out;
      const hd = new DOMParser().parseFromString(out, 'text/html');
      res.items = runChecks(ex.checks, code, null, hd);
    }

    res.frac = score(ex, res.items);
  } catch (e) {
    res.error = 'Unexpected error: ' + String(e.message || e);
  }
  return res;
}

/* DTD / XSD: (share of valid documents accepted) x (share of wrong documents rejected),
   so a grammar that accepts everything, or rejects everything, gets 0.
   Document with its own DTD: half marks while it is not valid. */
function score(ex, items) {
  const n = items.length;
  if (!n) return 0;
  const okShare = list => list.length ? list.filter(i => i.ok).length / list.length : 1;
  if (ex.type === 'dtd' || ex.type === 'xsd') {
    const tests = items.filter(i => i.test), checks = items.filter(i => !i.test);
    const byN = {}; ex.tests.forEach(t => { byN[t.n] = t.valid; });
    const good = tests.filter(i => byN[i.test]), bad = tests.filter(i => !byN[i.test]);
    const p = okShare(good) * okShare(bad);
    return checks.length ? p * (0.7 + 0.3 * okShare(checks)) : p;
  }
  const f = okShare(items);
  if (ex.type === 'xmldtd' && !items[0].ok) return f / 2;
  return f;
}

export function points(ex, frac) {
  if (frac == null) return null;
  return Math.round(ex.pts * frac * 4) / 4;
}
