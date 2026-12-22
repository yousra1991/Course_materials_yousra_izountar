/* SSD course decks – live "Try it" boxes (run in the browser, nothing sent anywhere).
   <div class="try" data-lang="xpath|xquery|wf|dtd|xsd|xslt|json" data-doc="library" data-out="160">
     <textarea rows="3">//book/title</textarea>
     <script type="text/plain" class="doc">…optional XML document…</script>
   </div>
   Uses the same libraries as the lab platform (../../Labs/ssd/vendor). Ctrl+Enter runs. */
const V = '../../Labs/ssd/';
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
let fxP = null, libP = null, lxP = null;

function loadScript(src) {
  return new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => ko(new Error('Cannot load ' + src)); document.head.appendChild(s); });
}
function fontox() {
  if (!fxP) fxP = (async () => { for (const f of ['whynot.js', 'xspattern.js', 'prsc.js', 'fontoxpath.js']) await loadScript(V + 'vendor/' + f); return window.fontoxpath; })();
  return fxP;
}
function library() {
  if (!libP) libP = (async () => { if (!window.SSD) await loadScript(V + 'ssd-lab-content.js?v=4'); return window.SSD.docs.library; })();
  return libP;
}
function lx() { if (!lxP) lxP = import(V + 'vendor/libxml2/index.mjs'); return lxP; }
function lxErr(e) {
  const d = (e && e.details) || [];
  if (!d.length) return String((e && e.message) || e).trim();
  return d.slice(0, 4).map(x => (x.line ? 'Line ' + x.line + ': ' : '') + String(x.message || '').trim()).join('\n');
}
function pretty(v) {
  if (v && typeof v === 'object' && 'nodeType' in v) {
    if (v.nodeType === 2) return v.name + '="' + v.value + '"';
    if (v.nodeType === 3) return '"' + v.nodeValue + '"';
    return new XMLSerializer().serializeToString(v).replace(/ xmlns="[^"]*"/g, '');
  }
  if (Array.isArray(v)) return '[' + v.map(pretty).join(', ') + ']';
  if (v instanceof Map) return 'map{' + Array.from(v.entries()).map(([k, x]) => JSON.stringify(k) + ': ' + pretty(x)).join(', ') + '}';
  if (typeof v === 'string') return '"' + v + '"';
  return String(v);
}
function setOut(box, cls, html) { const o = box.querySelector('.out'); o.className = 'out ' + cls; o.innerHTML = html; }

async function run(box) {
  const lang = box.dataset.lang, code = box.querySelector('textarea').value;
  const inline = box.querySelector('script.doc');
  setOut(box, '', '<span class="n">Running…</span>');
  try {
    const docText = inline ? inline.textContent.replace(/^\s*\n/, '') : (box.dataset.doc === 'library' ? await library() : '');
    if (lang === 'xpath' || lang === 'xquery') {
      const fx = await fontox();
      const dom = new DOMParser().parseFromString(docText, 'application/xml');
      let r;
      try {
        r = fx.evaluateXPath(code, dom, null, null, fx.evaluateXPath.ALL_RESULTS_TYPE, { language: lang === 'xquery' ? fx.evaluateXPath.XQUERY_3_1_LANGUAGE : fx.evaluateXPath.XPATH_3_1_LANGUAGE });
      } catch (e) { setOut(box, 'bad', esc(String(e.message || e).split('\n').slice(0, 4).join('\n'))); return; }
      const items = Array.isArray(r) ? r : [r];
      const max = 40;
      setOut(box, 'ok', '<span class="n">' + items.length + ' item' + (items.length === 1 ? '' : 's') + '</span>\n' + items.slice(0, max).map(pretty).map(esc).join('\n') + (items.length > max ? '\n<span class="n">…</span>' : ''));
    } else if (lang === 'wf') {
      const { XmlDocument } = await lx(); let d;
      try { d = XmlDocument.fromString(code); setOut(box, 'ok', '✔ Well-formed: a parser accepts this document.'); }
      catch (e) { setOut(box, 'bad', '✘ Not well-formed\n' + esc(lxErr(e))); }
      finally { if (d) d.dispose(); }
    } else if (lang === 'dtd' || lang === 'xsd') {
      const L = await lx(); let val, sd, d;
      try {
        if (lang === 'dtd') val = new L.DtdValidator(L.XmlDtd.fromString(code));
        else { sd = L.XmlDocument.fromString(code); val = L.XsdValidator.fromDoc(sd); }
      } catch (e) { setOut(box, 'bad', '✘ The ' + (lang === 'dtd' ? 'DTD' : 'schema') + ' itself has an error\n' + esc(lxErr(e))); if (sd) sd.dispose(); return; }
      try {
        d = L.XmlDocument.fromString(docText); val.validate(d);
        setOut(box, 'ok', '✔ Valid: the document respects the ' + (lang === 'dtd' ? 'DTD' : 'schema') + '.');
      } catch (e) { setOut(box, 'bad', '✘ Not valid\n' + esc(lxErr(e))); }
      finally { if (d) d.dispose(); try { val.dispose(); } catch (e) {} if (sd) sd.dispose(); }
    } else if (lang === 'xslt') {
      const p = new DOMParser(), xsl = p.parseFromString(code, 'application/xml');
      if (xsl.getElementsByTagName('parsererror').length) { setOut(box, 'bad', '✘ The stylesheet is not well-formed.'); return; }
      const proc = new XSLTProcessor();
      let out;
      try { proc.importStylesheet(xsl); out = proc.transformToDocument(p.parseFromString(docText, 'application/xml')); } catch (e) { out = null; }
      if (!out) { setOut(box, 'bad', '✘ The transformation failed (check the XSLT elements).'); return; }
      const html = out.documentElement ? out.documentElement.outerHTML : new XMLSerializer().serializeToString(out);
      const o = box.querySelector('.out'); o.className = 'out'; o.innerHTML = '';
      const f = document.createElement('iframe'); f.style.height = (box.dataset.out || 220) + 'px';
      f.srcdoc = '<style>body{font:20px/1.4 Arial,sans-serif;margin:12px;color:#10201A}table{border-collapse:collapse}td,th{border:1px solid #bbb;padding:4px 10px}th{background:#D5EEDF}</style>' + html;
      o.appendChild(f);
      if (box.dataset.src !== undefined) { const pre = document.createElement('div'); pre.className = 'out'; pre.style.marginTop = '8px'; pre.textContent = html.replace(/></g, '>\n<'); o.appendChild(pre); }
    } else if (lang === 'json') {
      try { const v = JSON.parse(code); setOut(box, 'ok', '✔ Valid JSON. Top value: ' + (Array.isArray(v) ? 'an array of ' + v.length + ' value(s)' : v === null ? 'null' : typeof v === 'object' ? 'an object with ' + Object.keys(v).length + ' member(s): ' + esc(Object.keys(v).join(', ')) : 'a ' + typeof v)); }
      catch (e) { setOut(box, 'bad', '✘ Not valid JSON\n' + esc(e.message)); }
    }
  } catch (e) { setOut(box, 'bad', esc('Error: ' + (e.message || e))); }
}

const LBL = { xpath: 'XPath', xquery: 'XQuery', wf: 'Well-formed?', dtd: 'Validate with this DTD', xsd: 'Validate with this schema', xslt: 'Transform the library', json: 'Parse the JSON' };
document.querySelectorAll('.try').forEach(box => {
  const ta = box.querySelector('textarea');
  ta.spellcheck = false;
  ta.value = ta.value.replace(/^\n/, '');
  const tb = document.createElement('div'); tb.className = 'tb';
  tb.innerHTML = '<span class="lbl">Try it · ' + (LBL[box.dataset.lang] || '') + (box.dataset.doc === 'library' ? ' · on library.xml' : '') + '</span><span style="flex:1"></span><button class="go" type="button">▶ Run</button>';
  box.insertBefore(tb, ta);
  const o = document.createElement('div'); o.className = 'out'; o.innerHTML = '<span class="n">Ctrl+Enter or ▶ Run</span>';
  if (box.dataset.out && box.dataset.lang !== 'xslt') o.style.maxHeight = box.dataset.out + 'px';
  box.appendChild(o);
  tb.querySelector('.go').onclick = e => { e.stopPropagation(); run(box); };
  ta.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(box); } e.stopPropagation(); });
});
