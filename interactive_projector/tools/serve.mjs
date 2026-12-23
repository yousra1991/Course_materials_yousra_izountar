// Small static server for development and tests: node tools/serve.mjs [port] [folder]
// (Teachers use HandBoard.exe or the launch scripts instead; both serve the same app/ folder.)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2] || 8765);
const root = path.resolve(process.argv[3] || path.join(here, '..', 'app'));

export const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm', '.task': 'application/octet-stream', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.pdf': 'application/pdf', '.woff2': 'font/woff2', '.y4m': 'video/x-yuv4mpeg',
  '.webp': 'image/webp',
};

// courses: the course folder served under /cours/, as the launchers do (null = none)
export function startServer(p = port, r = root, courses = null) {
  const server = http.createServer((req, res) => {
    let u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let base = r;
    if (u === '/cours') {
      res.writeHead(301, { Location: '/cours/' }).end();
      return;
    }
    if (u.startsWith('/cours/') && courses) {
      base = path.resolve(courses);
      u = u.slice(6);
    }
    if (u.endsWith('/')) u += 'index.html';
    const f = path.join(base, path.normalize(u));
    if (!f.startsWith(base)) {
      res.writeHead(403).end();
      return;
    }
    fs.stat(f, (err, st) => {
      if (err || !st.isFile()) {
        res.writeHead(404).end('not found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream',
        'Content-Length': st.size,
        'Cache-Control': 'no-cache',
      });
      fs.createReadStream(f).pipe(res);
    });
  });
  return new Promise((resolve) => server.listen(p, '127.0.0.1', () => resolve(server)));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // the course folder (it holds interactive_projector and lectures), like the launchers
  const courses = path.resolve(root, '..', '..');
  const has = fs.existsSync(path.join(courses, 'lectures'));
  startServer(port, root, has ? courses : null).then(() => console.log(`Hand Board: http://localhost:${port}/  (folder ${root})${has ? `, courses: http://localhost:${port}/cours/` : ''}`));
}
