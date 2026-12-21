// Teach the camera the print: memory/memory-target.jpg -> memory/targets.mind
// Usage (repo root, after `npm install --ignore-scripts`):  node tools/compile-target.cjs [image] [out]
// Runs MindAR's compiler in headless Chromium (Playwright). Takes about a minute.
// No Node? Open tools/compile-target.html through `npm run serve` instead and click "Compile target".
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const ROOT = path.resolve(__dirname, '..');
const img = path.resolve(process.argv[2] || path.join(ROOT, 'site/target.jpg'));
const out = path.resolve(process.argv[3] || path.join(ROOT, 'site/targets.mind'));
const lib = path.join(ROOT, 'node_modules/mind-ar/dist');
if (!fs.existsSync(lib)) { console.error('Run `npm install --ignore-scripts` first.'); process.exit(1); }

const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  if (u === '/') { res.setHeader('Content-Type', 'text/html'); return res.end('<!doctype html><script type="module" src="/lib/mindar-image.prod.js"></script>'); }
  if (u === '/target.jpg') { res.setHeader('Content-Type', 'image/jpeg'); return res.end(fs.readFileSync(img)); }
  const f = path.join(lib, u.replace(/^\/lib\//, ''));
  if (!f.startsWith(lib) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.setHeader('Content-Type', 'text/javascript'); res.end(fs.readFileSync(f));
});

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.waitForFunction(() => window.MINDAR && window.MINDAR.IMAGE, null, { timeout: 60000 });
  let last = -10;
  await page.exposeFunction('progress', (p) => { if (p - last >= 10) { last = p; process.stdout.write(`\rcompiling ${Math.round(p)}%`); } });
  const bytes = await page.evaluate(async () => {
    const im = new Image(); im.src = '/target.jpg'; await im.decode();
    const c = new window.MINDAR.IMAGE.Compiler();
    await c.compileImageTargets([im], (p) => window.progress(p));
    return Array.from(new Uint8Array(await c.exportData()));
  });
  fs.writeFileSync(out, Buffer.from(bytes));
  console.log(`\nwrote ${path.relative(ROOT, out)} (${bytes.length} bytes)`);
  await browser.close(); server.close();
})().catch((e) => { console.error(e); server.close(); process.exit(1); });
