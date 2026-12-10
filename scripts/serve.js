#!/usr/bin/env node
'use strict';
/* Local preview: builds the site, serves dist/ at http://localhost:4000 and rebuilds when you save. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const PORT = +process.env.PORT || 4000;

function build() {
  try { execFileSync(process.execPath, [path.join(ROOT, 'build.js')], { stdio: 'inherit' }); }
  catch (e) { console.error('Build failed — fix the error above and save again.'); }
}
build();

let timer;
const rebuild = () => { clearTimeout(timer); timer = setTimeout(build, 150); };
for (const p of ['posts', 'public', 'src', 'site.config.json']) {
  try { fs.watch(path.join(ROOT, p), { recursive: true }, rebuild); } catch (e) { /* not present */ }
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
  '.xml': 'application/xml', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.txt': 'text/plain', '.ico': 'image/x-icon',
};

http.createServer((req, res) => {
  let rel = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  let file = path.join(DIST, path.normalize(rel));
  if (!file.startsWith(DIST)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file)) {
    res.writeHead(404, { 'content-type': TYPES['.html'] });
    return fs.createReadStream(path.join(DIST, '404.html')).pipe(res);
  }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(`\n  Your site is running at http://localhost:${PORT}\n  Edit posts/ and refresh to see changes.\n`));
