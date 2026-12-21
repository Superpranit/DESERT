// End-to-end test without a phone: a fake camera shows the print -> the photo blows away ->
// the worm swims under the sand, turns, rises facing you, thinks, dives -> the AR fades out.
// Usage: python tools/make_fake_camera.py && node tools/ar-check.cjs   (screenshots in qa/)
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const ROOT = path.resolve(__dirname, '../site'), NM = path.resolve(__dirname, '../node_modules'), QA = path.resolve(__dirname, '../qa');
const T = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png' };
const srv = http.createServer((q, s) => { let u = decodeURIComponent(q.url.split('?')[0].split('#')[0]); if (u.endsWith('/')) u += 'index.html'; const f = path.join(ROOT, u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.setHeader('Content-Type', T[path.extname(f)] || 'application/octet-stream'); s.end(fs.readFileSync(f)); });
(async () => {
  await new Promise((r) => srv.listen(8790, '127.0.0.1', r));
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + path.join(QA, 'fake.y4m')] });
  const ctx = await b.newContext({ viewport: { width: 393, height: 851 }, deviceScaleFactor: 1, permissions: ['camera'] });
  await ctx.route('https://cdn.jsdelivr.net/npm/**', (r) => { const u = r.request().url(); let f;
    if (u.includes('/three@0.160.0/')) f = path.join(NM, 'three', u.split('/three@0.160.0/')[1]);
    if (u.includes('/mind-ar@1.2.5/')) f = path.join(NM, 'mind-ar', u.split('/mind-ar@1.2.5/')[1]);
    return f && fs.existsSync(f) ? r.fulfill({ path: f, contentType: 'text/javascript' }) : r.continue(); });
  const p = await ctx.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.stack || e.message));
  p.on('console', (m) => { const x = m.text(); if (m.type() === 'error' && !/Failed to load resource|vibrate/.test(x)) errs.push(x.slice(0, 300)); });
  const t0 = Date.now(); await p.goto('http://127.0.0.1:8790/#ar');
  for (const s of (process.env.TIMES || '6,14,20,24,28,34,42,48').split(',').map(Number)) { const w = s * 1000 - (Date.now() - t0); if (w > 0) await p.waitForTimeout(w); await p.screenshot({ path: path.join(QA, 'ar-' + s + '.png') }); }
  const st = await p.evaluate(() => ({ end: document.documentElement.classList.contains('ended') }));
  const inside = st.end;
  console.log(inside ? 'PASS: found the print and played the whole story to the end' : 'FAIL: the story never reached its end');
  console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
  await b.close(); srv.close(); process.exitCode = inside && !errs.length ? 0 : 1;
})();
