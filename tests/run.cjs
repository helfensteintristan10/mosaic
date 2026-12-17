// Browser tests: node tests/run.cjs  (needs Playwright with Chromium: npm i -D playwright && npx playwright install chromium)
// Serves Mosaic on a free local port and runs every tests/*.cjs file. AI answers are faked inside each test; no keys needed.
const http = require('http'), fs = require('fs'), path = require('path'), { execFile } = require('child_process');
const root = path.join(__dirname, '..');
const types = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css' };
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname === '/' ? 'index.html' : new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, body) => { if (err) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'content-type': types[path.extname(file).slice(1)] || 'application/octet-stream' }); res.end(body); });
});
server.listen(0, '127.0.0.1', () => {
  const BASE = `http://127.0.0.1:${server.address().port}`;
  const only = process.argv.slice(2);
  const files = fs.readdirSync(__dirname).filter(f => f.endsWith('.cjs') && f !== 'run.cjs' && (!only.length || only.some(o => f.includes(o))));
  let failed = 0;
  // One at a time, without blocking: this same process serves the app to the tests.
  const next = () => {
    const f = files.shift();
    if (!f) { console.log(failed ? `\n${failed} test file(s) failed` : '\nall browser tests passed'); server.close(); process.exitCode = failed ? 1 : 0; return; }
    execFile(process.execPath, [path.join(__dirname, f)], { env: { ...process.env, BASE }, timeout: 180000 }, (err, out, errOut) => {
      console.log(`\n# ${f}\n${out}${err ? errOut.slice(0, 2000) : ''}`);
      if (err) failed++;
      next();
    });
  };
  next();
});
