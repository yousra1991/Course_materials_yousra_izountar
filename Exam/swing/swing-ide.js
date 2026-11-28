/*
 * SwingIDE - write, compile and run Java Swing in a web page.
 * Prof. Izountar Yousra - University of Algiers 1
 *
 *   <script src="swing/swing-ide.js"></script>
 *   <div id="ide"></div>
 *   <script>
 *     var ide = SwingIDE.create(document.getElementById('ide'), {
 *       code: 'import javax.swing.*;\n...',
 *       onCompile: function (r) { console.log(r.ok, r.errors); }
 *     });
 *   </script>
 *
 * The code is compiled by the real Java 8 compiler and run by Java in the browser
 * (CheerpJ), inside a frame. Nothing is sent to a server. The page must be served over
 * http(s) (GitHub Pages is fine), not opened as a file.
 *
 * SwingIDE.create(element, options) -> ide
 *   options.code        starting code
 *   options.fileName    force the file name (normally found from "public class X")
 *   options.mainClass   force the class to run (normally the one with main)
 *   options.height      height of the editor in px (default 300)
 *   options.windowHeight height of the window area in px (default 420)
 *   options.readOnly    true = the code cannot be changed
 *   options.runnerUrl   address of swing-runner.html (default: next to this script)
 *   options.preload     false = do not start Java before the first click (default: start it
 *                       at once, so the first compilation is faster)
 *   options.onChange(code)       at every change of the code
 *   options.onCompile(result)    after every compilation (see result below)
 *   options.onStatus(state)      'preparing' 'ready' 'starting' 'compiling' 'compiled' 'errors'
 *                                'running' 'ended' 'failed'
 *
 * ide.getCode() / ide.setCode(text)
 * ide.run()      compile, and run if it compiles   -> Promise<result>
 * ide.compile()  compile only                     -> Promise<result>
 * ide.result     the last result, or null
 * ide.ownsFocus() true when the student is working in the Swing window (the frame)
 * ide.destroy()
 *
 * result = { ok, errorCount, errors:[{file,line,message,detail}], raw, fileName,
 *            mainClass, code, time }
 *
 * SwingIDE.detect(code)       -> { fileName, mainClass, packageName, publicClass }
 * SwingIDE.parseErrors(text)  -> errors as above
 * SwingIDE.ownsFocus()        true when any SwingIDE frame has the focus
 */
(function () {
'use strict';

var SCRIPT = document.currentScript;
var BASE = SCRIPT && SCRIPT.src ? SCRIPT.src.replace(/[^\/]*(\?.*)?$/, '') : '';
var FRAMES = [];

var CSS = [
'.swi{--swg:#1f7a4d;--swg2:#dcebe1;--swl:#c9d8cf;--swm:#4f6158;--swb:#b3261e;--swb2:#fbe3e0;',
'  --swd:#0f1d16;border:1px solid var(--swl);border-radius:12px;background:#fff;color:#14231c;',
'  font:14px/1.45 "Segoe UI",Roboto,Arial,sans-serif;overflow:hidden;display:flex;flex-direction:column}',
'.swi{position:relative}',
'.swi *{box-sizing:border-box}',
'.swi-off{position:absolute!important;left:-99999px;top:0;width:100%;visibility:hidden}',
'.swi-bar{display:flex;gap:8px;align-items:center;padding:7px 10px;background:var(--swd);color:#e6f2ea;flex-wrap:wrap}',
'.swi-file{font:700 13px Consolas,"Courier New",monospace;background:#ffffff1a;border-radius:7px;padding:3px 9px}',
'.swi-sp{flex:1}',
'.swi-st{font-size:13px;font-weight:700;border-radius:99px;padding:3px 11px;background:#ffffff1a;white-space:nowrap}',
'.swi-st.ok{background:#2fb56a;color:#06210f}.swi-st.bad{background:var(--swb);color:#fff}',
'.swi-st.busy{background:#c98a12;color:#111}',
'.swi-b{font:700 13.5px inherit;border:0;border-radius:8px;padding:6px 13px;cursor:pointer;background:var(--swg);color:#fff}',
'.swi-b.gh{background:transparent;color:#e6f2ea;border:1.5px solid #ffffff55}',
'.swi-b:disabled{opacity:.45;cursor:default}',
'.swi-ed{position:relative;display:flex;border-bottom:1px solid var(--swl);background:#fbfcfb}',
'.swi-gut{margin:0;padding:10px 8px 10px 4px;min-width:44px;text-align:right;overflow:hidden;',
'  font:14px/21px Consolas,"Courier New",monospace;color:#9aa9a1;background:#f0f4f1;user-select:none;',
'  -webkit-user-select:none;border-right:1px solid var(--swl)}',
'.swi-gut div{height:21px;padding-right:2px;border-radius:4px}',
'.swi-gut div.bad{background:var(--swb);color:#fff;font-weight:700;cursor:pointer}',
'.swi-ta{flex:1;margin:0;border:0;outline:0;resize:none;padding:10px 12px;background:transparent;color:#14231c;',
'  font:14px/21px Consolas,"Courier New",monospace;white-space:pre;overflow:auto;tab-size:4;',
'  -webkit-user-select:text;user-select:text}',
'.swi-tabs{display:flex;gap:2px;padding:6px 8px 0;background:#f0f4f1;border-bottom:1px solid var(--swl)}',
'.swi-tabs button{font:700 13px inherit;border:1px solid var(--swl);border-bottom:0;background:var(--swg2);',
'  color:var(--swm);border-radius:8px 8px 0 0;padding:5px 12px;cursor:pointer}',
'.swi-tabs button.on{background:#fff;color:var(--swg)}',
'.swi-tabs .swi-n{background:var(--swb);color:#fff;border-radius:99px;padding:0 6px;margin-left:4px;font-size:11.5px}',
'.swi-tabs .swi-n:empty{display:none}',
'.swi-tabs .swi-sp{flex:1}',
'.swi-big{font:700 12.5px inherit;border:0;background:transparent;color:var(--swg);cursor:pointer;padding:4px 8px}',
'.swi-pane{position:relative;background:#fff}',
'.swi-pane[hidden]{display:none}',
'.swi-win iframe{display:block;width:100%;height:100%;border:0;background:#e9eef0}',
'.swi-ph[hidden]{display:none!important}',
'.swi-ph{position:absolute;inset:0;display:grid;place-items:center;color:var(--swm);text-align:center;padding:20px;background:#e9eef0}',
'.swi-msg{overflow:auto;padding:4px 0}',
'.swi-err{padding:8px 12px;border-top:1px solid var(--swl);cursor:pointer}',
'.swi-err:first-child{border-top:0}',
'.swi-err:hover{background:var(--swb2)}',
'.swi-err b{color:var(--swb)}',
'.swi-err pre,.swi-raw pre{margin:5px 0 0;font:13px/1.4 Consolas,monospace;background:#f3f6f2;border-radius:7px;',
'  padding:6px 9px;white-space:pre-wrap;color:#14231c}',
'.swi-okmsg{padding:14px;color:var(--swg);font-weight:700}',
'.swi-raw{padding:6px 12px 10px;color:var(--swm);font-size:13px}',
'.swi-out{margin:0;padding:10px 12px;overflow:auto;font:13px/1.45 Consolas,monospace;white-space:pre-wrap;',
'  background:var(--swd);color:#d9eadf}',
'.swi.swi-full .swi-win{position:fixed;inset:0;z-index:60;height:auto!important}',
'.swi-close{display:none}',
'.swi.swi-full .swi-close{display:block;position:fixed;top:10px;right:14px;z-index:61}'
].join('\n');

function injectCss() {
  if (document.getElementById('swi-css')) return;
  var s = document.createElement('style');
  s.id = 'swi-css';
  s.textContent = CSS;
  document.head.appendChild(s);
}

/* ---------------------------------------------------------------- */
/* reading the code                                                  */
/* ---------------------------------------------------------------- */

/* the code with comments and the inside of strings blanked, same length, same lines */
function strip(src) {
  var out = '', i = 0, n = src.length, c, d, q;
  while (i < n) {
    c = src[i]; d = src[i + 1];
    if (c === '/' && d === '/') {
      while (i < n && src[i] !== '\n') { out += ' '; i++; }
    } else if (c === '/' && d === '*') {
      out += '  '; i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) { out += src[i] === '\n' ? '\n' : ' '; i++; }
      if (i < n) { out += '  '; i += 2; }
    } else if (c === '"' || c === "'") {
      q = c; out += q; i++;
      while (i < n && src[i] !== q && src[i] !== '\n') {
        if (src[i] === '\\') { out += ' '; i++; }
        if (i < n) { out += src[i] === '\n' ? '\n' : ' '; i++; }
      }
      if (i < n && src[i] === q) { out += q; i++; }
    } else { out += c; i++; }
  }
  return out;
}

function closing(s, open) {
  var depth = 0;
  for (var i = open; i < s.length; i++) {
    if (s[i] === '{') depth++;
    else if (s[i] === '}') { depth--; if (depth === 0) return i; }
  }
  return s.length;
}

function detect(code) {
  var s = strip(String(code || ''));
  var pkg = (/^\s*package\s+([\w.]+)\s*;/m.exec(s) || [])[1] || '';
  var pub = (/\bpublic\s+(?:(?:final|abstract|strictfp)\s+)*(?:class|interface|enum)\s+([A-Za-z_$][\w$]*)/.exec(s) || [])[1] || '';
  var re = /\b(?:class|interface|enum)\s+([A-Za-z_$][\w$]*)/g, m, types = [];
  while ((m = re.exec(s))) {
    if (s[m.index - 1] === '.') continue;           /* Foo.class */
    var open = s.indexOf('{', m.index);
    if (open < 0) continue;
    types.push({ name: m[1], from: open, to: closing(s, open) });
  }
  var main = '';
  var mm = /\bstatic\s+(?:final\s+)?(?:public\s+)?void\s+main\s*\(|\bpublic\s+static\s+void\s+main\s*\(/.exec(s);
  if (mm) {
    var chain = types.filter(function (t) { return t.from < mm.index && mm.index < t.to; })
                     .sort(function (a, b) { return a.from - b.from; })
                     .map(function (t) { return t.name; });
    main = chain.join('$');
  }
  var first = types.length ? types[0].name : '';
  var top = pub || (main ? main.split('$')[0] : '') || first || 'Main';
  var run = main || pub || first;
  return {
    packageName: pkg,
    publicClass: pub,
    fileName: top + '.java',
    mainClass: run ? (pkg ? pkg + '.' : '') + run : ''
  };
}

function parseErrors(text) {
  var out = [], cur = null;
  String(text || '').split('\n').forEach(function (line) {
    var m = /^(?:\/str\/)?([^:\n]*\.java):(\d+): (error|warning): (.*)$/.exec(line);
    if (m) {
      cur = { file: m[1].replace(/^.*\//, ''), line: Number(m[2]), kind: m[3], message: m[4], detail: '' };
      out.push(cur);
    } else if (cur && !/^\d+ (errors?|warnings?)$/.test(line) && !/^Note: /.test(line)) {
      cur.detail += (cur.detail ? '\n' : '') + line;
    }
  });
  return out.filter(function (e) { return e.kind === 'error'; });
}

/* ---------------------------------------------------------------- */
/* the editor                                                        */
/* ---------------------------------------------------------------- */

function create(host, opt) {
  opt = opt || {};
  injectCss();
  var runnerUrl = opt.runnerUrl || (BASE + 'swing-runner.html');
  var self = { result: null };
  var job = null, bad = {}, busy = false, t0 = 0, clock = null, waitT = null;

  host.innerHTML = '';
  var root = el('div', 'swi');
  root.innerHTML =
    '<div class="swi-bar"><span class="swi-file"></span><span class="swi-sp"></span>' +
    '<span class="swi-st">Ready</span>' +
    '<button type="button" class="swi-b gh" data-k="compile" title="Compile only">Compile</button>' +
    '<button type="button" class="swi-b" data-k="run" title="Ctrl+Enter">&#9654; Compile and run</button></div>' +
    '<div class="swi-ed"><pre class="swi-gut"></pre>' +
    '<textarea class="swi-ta" spellcheck="false" wrap="off" autocomplete="off" autocapitalize="off"></textarea></div>' +
    '<div class="swi-tabs"><button type="button" data-t="win" class="on">Window</button>' +
    '<button type="button" data-t="msg">Compiler<span class="swi-n"></span></button>' +
    '<button type="button" data-t="out">Console</button><span class="swi-sp"></span>' +
    '<button type="button" class="swi-big" title="Show the window on the whole screen">&#x26F6; Larger</button></div>' +
    '<div class="swi-pane swi-win"><div class="swi-ph">Press <b>&nbsp;Compile and run&nbsp;</b> to see your window here.</div></div>' +
    '<div class="swi-pane swi-msg" hidden><div class="swi-okmsg" style="color:#4f6158;font-weight:400">' +
    'Nothing compiled yet.</div></div>' +
    '<pre class="swi-pane swi-out" hidden></pre>' +
    '<button type="button" class="swi-b swi-close">Close the large view</button>';
  host.appendChild(root);

  var q = function (s) { return root.querySelector(s); };
  var ta = q('.swi-ta'), gut = q('.swi-gut'), st = q('.swi-st'), file = q('.swi-file');
  var win = q('.swi-win'), msg = q('.swi-msg'), out = q('.swi-out'), ph = q('.swi-ph');
  var bRun = q('[data-k=run]'), bComp = q('[data-k=compile]');
  q('.swi-ed').style.height = (opt.height || 300) + 'px';
  win.style.height = msg.style.height = out.style.height = (opt.windowHeight || 420) + 'px';
  ta.value = opt.code || '';
  ta.readOnly = !!opt.readOnly;

  var frame = document.createElement('iframe');
  frame.title = 'Java window';
  win.insertBefore(frame, ph);
  FRAMES.push(frame);

  /* ---- gutter ---- */
  function lines() {
    var n = ta.value.split('\n').length, h = '';
    for (var i = 1; i <= n; i++) h += '<div' + (bad[i] ? ' class="bad" title="' + attr(bad[i]) + '"' : '') + '>' + i + '</div>';
    gut.innerHTML = h;
    gut.scrollTop = ta.scrollTop;
    file.textContent = name();
  }
  function name() { return opt.fileName || detect(ta.value).fileName; }
  ta.addEventListener('scroll', function () { gut.scrollTop = ta.scrollTop; });
  ta.addEventListener('input', function () {
    if (Object.keys(bad).length) bad = {};
    lines();
    if (opt.onChange) opt.onChange(ta.value);
  });
  gut.addEventListener('click', function (e) {
    var n = Number(e.target.textContent);
    if (e.target.classList.contains('bad')) go(n);
  });

  /* ---- typing help: Tab, Shift+Tab, Enter keeps the indent, } goes back ---- */
  ta.addEventListener('keydown', function (e) {
    if (ta.readOnly) return;
    var v = ta.value, a = ta.selectionStart, b = ta.selectionEnd;
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); self.run(); return; }
    if (e.key === 'Tab') {
      e.preventDefault();
      var ls = v.lastIndexOf('\n', a - 1) + 1;
      if (a === b && !e.shiftKey) { put('    '); return; }
      var le = v.indexOf('\n', b - (b > a && v[b - 1] === '\n' ? 1 : 0)); if (le < 0) le = v.length;
      var block = v.slice(ls, le).split('\n').map(function (l) {
        return e.shiftKey ? l.replace(/^ {1,4}|^\t/, '') : '    ' + l; }).join('\n');
      ta.setSelectionRange(ls, le); put(block);
      ta.setSelectionRange(ls, ls + block.length);
      return;
    }
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      var start = v.lastIndexOf('\n', a - 1) + 1;
      var ind = (/^[ \t]*/.exec(v.slice(start, a)) || [''])[0];
      var before = v.slice(start, a).replace(/\s+$/, '');
      var after = v.slice(b, (v.indexOf('\n', b) + 1 || v.length + 1) - 1);
      if (/[{(]$/.test(before) && /^\s*[})]/.test(after)) {
        put('\n' + ind + '    ' + '\n' + ind);
        ta.selectionStart = ta.selectionEnd = a + 1 + ind.length + 4;
      } else {
        put('\n' + ind + (/[{(]$/.test(before) ? '    ' : ''));
      }
      return;
    }
    if (e.key === '}' && a === b) {
      var s2 = v.lastIndexOf('\n', a - 1) + 1, pre = v.slice(s2, a);
      if (/^ {4,}$/.test(pre)) { ta.setSelectionRange(a - 4, a); put('}'); e.preventDefault(); }
    }
  });
  function put(text) {
    ta.focus();
    var done = false;
    try { done = document.execCommand('insertText', false, text); } catch (x) { }
    if (!done) {
      ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, 'end');
      ta.dispatchEvent(new Event('input'));
    }
  }
  function go(n) {
    var L = ta.value.split('\n'), p = 0;
    for (var i = 0; i < n - 1 && i < L.length; i++) p += L[i].length + 1;
    ta.focus();
    ta.setSelectionRange(p, p + (L[n - 1] || '').length);
    ta.scrollTop = Math.max(0, (n - 4) * 21);
  }

  /* ---- tabs. The window pane is moved out of sight, never hidden: a hidden frame has
     no size, and Java would draw the windows in a screen of 0 x 0. ---- */
  function tab(t) {
    Array.prototype.forEach.call(root.querySelectorAll('.swi-tabs [data-t]'), function (b) {
      b.classList.toggle('on', b.dataset.t === t); });
    win.classList.toggle('swi-off', t !== 'win'); msg.hidden = t !== 'msg'; out.hidden = t !== 'out';
  }
  Array.prototype.forEach.call(root.querySelectorAll('.swi-tabs [data-t]'), function (b) {
    b.onclick = function () { tab(b.dataset.t); }; });
  q('.swi-big').onclick = function () { tab('win'); root.classList.add('swi-full'); };
  q('.swi-close').onclick = function () { root.classList.remove('swi-full'); };

  /* ---- status ---- */
  var LABEL = { preparing: 'Preparing Java…', ready: 'Ready', starting: 'Starting Java…',
                compiling: 'Compiling…', compiled: 'Compiled ✔', errors: 'Errors', running: 'Running',
                ended: 'Program ended', failed: 'Java did not start' };
  function state(s, extra) {
    st.className = 'swi-st' + ({ compiled: ' ok', running: ' ok', ready: ' ok', errors: ' bad', failed: ' bad',
                                 starting: ' busy', compiling: ' busy', preparing: ' busy' }[s] || '');
    st.textContent = (LABEL[s] || s) + (extra || '');
    if (opt.onStatus) opt.onStatus(s);
  }
  function secs(ms) { return (Math.round(ms / 100) / 10) + ' s'; }
  function tickClock() {
    clearInterval(clock);
    clock = setInterval(function () {
      if (!busy) { clearInterval(clock); return; }
      var s = Math.round((Date.now() - t0) / 1000);
      if (s >= 3) st.textContent = st.textContent.replace(/ · \d+ s$/, '') + ' · ' + s + ' s';
    }, 1000);
  }

  /* ---- the frame where Java runs. Java starts once and takes job after job. ---- */
  var seq = 0, hello = false, usable = false, waiting = null, warm = null, javaAt = 0, token = '';

  /* every load of the frame has its own token: messages of an earlier load are ignored */
  function load(first) {
    hello = false; usable = false; waiting = first; javaAt = Date.now();
    token = String(Date.now()) + Math.random().toString(36).slice(2, 7);
    frame.src = runnerUrl + (runnerUrl.indexOf('?') < 0 ? '?' : '&') + 't=' + token;
  }
  function post(j) {
    frame.contentWindow.postMessage({ sw: 1, type: 'job', id: j.id, files: j.files, main: j.main, run: j.run },
                                    location.origin);
  }
  function dispatch(j) { if (hello && usable) post(j); else load(j); }
  function mine(d) { return job && d.id === job.id; }

  function onMsg(e) {
    if (e.source !== frame.contentWindow || !e.data || e.data.sw !== 1 || e.data.load !== token) return;
    var d = e.data;
    if (d.type === 'hello') {
      hello = true; usable = true;
      if (waiting) { post(waiting); waiting = null; }
    } else if (d.type === 'java') {
      javaReady = true;
    } else if (d.type === 'out') {
      out.textContent += d.text;
      out.scrollTop = out.scrollHeight;
    } else if (d.type === 'exit' || d.type === 'error') {
      usable = false;
      if (busy && !job.compiled) {
        var m = d.type === 'error' ? d.message : 'Java stopped. Press the button again.';
        endBusy(); state('failed'); showFail(m); settle(fail(m));
      } else if (d.type === 'exit' && job && job.run && self.result && self.result.ok) {
        state('ended');
      } else if (warm && !busy) {
        state('failed'); showFail(d.message || 'Java stopped.');
      }
    } else if (warm && d.id === warm.id) {
      if (d.type === 'compiled') {
        if (!d.warm) usable = false;
        warm = null; javaReady = true;
        if (!busy) state('ready', ' · Java loaded in ' + secs(Date.now() - javaAt));
      }
    } else if (!mine(d)) {
      return;
    } else if (d.type === 'cold') {
      load(job);
    } else if (d.type === 'status') {
      state(d.state === 'compiling' ? 'compiling' : 'starting');
    } else if (d.type === 'compiled') {
      if (!d.warm) usable = false;
      finish(d);
    } else if (d.type === 'running') {
      ph.hidden = true; state('running');
    } else if (d.type === 'crash') {
      if (out.textContent.indexOf(d.text.split('\n')[0]) < 0) out.textContent += d.text;
      state('errors'); st.textContent = 'The program stopped (exception)';
      tab('out');
    } else if (d.type === 'nomain') {
      state('errors'); st.textContent = 'No main method'; out.textContent += d.text + '\n'; tab('out');
    } else if (d.type === 'ended') {
      state('ended');
      ph.hidden = false;
      ph.textContent = d.text + ' Press Compile and run to start it again.';
    }
  }
  window.addEventListener('message', onMsg);
  var javaReady = false;

  function setButtons() { bRun.disabled = bComp.disabled = busy; }
  function endBusy() { busy = false; clearTimeout(waitT); setButtons(); }

  function start(run) {
    if (busy) return job.promise;
    var code = ta.value, info = detect(code);
    var fname = opt.fileName || info.fileName;
    var main = opt.mainClass || info.mainClass || '?';
    var p = new Promise(function (res) {
      job = { id: 'j' + (++seq), files: [{ name: fname, code: code }], main: main, run: run, code: code,
              resolve: res, fileName: fname, done: false, compiled: false };
    });
    job.promise = p;
    busy = true; t0 = Date.now(); setButtons();
    bad = {}; lines();
    q('.swi-n').textContent = '';
    state(javaReady && usable ? 'compiling' : 'starting'); tickClock();
    if (run) {
      out.textContent = '';
      tab('win');
      ph.hidden = false;
      ph.textContent = javaReady && usable ? 'Compiling…'
        : 'Starting Java… The first time takes longer: Java is downloaded into the browser.';
    }
    dispatch(job);
    armTimer(job);
    return p;
  }

  function armTimer(j) {
    clearTimeout(waitT);
    waitT = setTimeout(function () {
      if (!busy || job !== j) return;
      if (javaReady && !j.retried) {            /* a Java that was alive stopped answering */
        j.retried = true; load(j); armTimer(j); return;
      }
      endBusy(); state('failed');
      var m = 'Java did not answer. Check the internet connection, then try again.';
      showFail(m); settle(fail(m));
    }, javaReady ? 90000 : 240000);
  }

  function finish(d) {
    job.compiled = true;
    endBusy();
    var errs = parseErrors(d.raw);
    bad = {};
    errs.forEach(function (x) { bad[x.line] = (bad[x.line] ? bad[x.line] + '\n' : '') + x.message; });
    lines();
    var r = { ok: !!d.ok, errorCount: d.ok ? 0 : (errs.length || 1), errors: errs, raw: d.raw || '',
              fileName: job.fileName, mainClass: job.main, code: job.code,
              time: Math.round((Date.now() - t0) / 100) / 10 };
    self.result = r;
    drawMsg(r);
    if (r.ok) {
      state('compiled', ' · ' + secs(Date.now() - t0));
      if (job.run) {
        ph.textContent = 'Compiled. Starting the program…';
        tab('win');
        if (!d.warm) setTimeout(function () { ph.hidden = true; }, 2500);
      }
    } else {
      state('errors', ': ' + r.errorCount);
      q('.swi-n').textContent = r.errorCount;
      ph.hidden = false;
      ph.textContent = 'It does not compile. Read the messages of the compiler.';
      tab('msg');
    }
    if (opt.onCompile) { try { opt.onCompile(r); } catch (x) { } }
    settle(r);
  }

  function settle(r) { if (job && !job.done) { job.done = true; job.resolve(r); } }

  function fail(m) {
    return { ok: false, failed: true, errorCount: 0, errors: [], raw: m, fileName: job.fileName,
             mainClass: job.main, code: job.code, time: 0 };
  }
  function showFail(m) {
    ph.hidden = false; ph.textContent = m;
    msg.innerHTML = '<div class="swi-raw"></div>'; msg.firstChild.textContent = m;
  }

  function drawMsg(r) {
    msg.innerHTML = '';
    if (r.ok) {
      var ok = el('div', 'swi-okmsg');
      ok.textContent = 'No error. ' + r.fileName + ' compiles.';
      msg.appendChild(ok);
    }
    r.errors.forEach(function (x) {
      var d = el('div', 'swi-err');
      d.innerHTML = '<b></b> <span></span><pre></pre>';
      d.querySelector('b').textContent = 'Line ' + x.line;
      d.querySelector('span').textContent = x.message;
      if (x.detail.trim()) d.querySelector('pre').textContent = x.detail.replace(/^\n+|\s+$/g, '');
      else d.removeChild(d.querySelector('pre'));
      d.onclick = function () { go(x.line); };
      msg.appendChild(d);
    });
    if (!r.ok && r.raw) {
      var raw = el('details', 'swi-raw');
      raw.innerHTML = '<summary>Full message of the compiler</summary><pre></pre>';
      raw.querySelector('pre').textContent = r.raw;
      if (!r.errors.length) raw.open = true;
      msg.appendChild(raw);
    }
  }

  bRun.onclick = function () { self.run(); };
  bComp.onclick = function () { self.compile(); };

  self.el = root;
  self.getCode = function () { return ta.value; };
  self.setCode = function (c) { ta.value = c == null ? '' : String(c); bad = {}; lines(); };
  self.run = function () { return start(true); };
  self.compile = function () { return start(false); };
  self.ownsFocus = function () { return document.activeElement === frame; };
  self.focus = function () { ta.focus(); };
  self.destroy = function () {
    window.removeEventListener('message', onMsg);
    clearTimeout(waitT); clearInterval(clock);
    FRAMES = FRAMES.filter(function (f) { return f !== frame; });
    host.innerHTML = '';
  };
  lines();
  if (opt.preload !== false) {
    warm = { id: 'w' + (++seq), run: false, main: '-',
             files: [{ name: 'Warm.java', code: 'import javax.swing.*;\nimport java.awt.*;\n' +
               'public class Warm { JFrame f = new JFrame("x"); JButton b = new JButton("y"); }\n' }] };
    state('preparing');
    load(warm);
  }
  return self;
}

function el(tag, cls) { var e = document.createElement(tag); if (cls) e.className = cls; return e; }
function attr(s) { return String(s).replace(/[&<>"]/g, function (c) {
  return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

window.SwingIDE = {
  create: create,
  detect: detect,
  parseErrors: parseErrors,
  ownsFocus: function () { return FRAMES.indexOf(document.activeElement) >= 0; }
};
})();
