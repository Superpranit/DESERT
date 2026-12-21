const { chromium } = require('playwright'),
  http = require('http'),
  fs = require('fs'),
  path = require('path')
exports.run = async (fn, args = []) => {
  const root = path.resolve(__dirname, '../site')
  const server = http.createServer((req, res) => {
    let name = new URL(req.url, 'http://localhost').pathname
    if (name === '/blank') {
      res.setHeader('Content-type', 'text/html')
      return res.end('<!doctype html><title>Compiler</title>')
    }
    const file = path.resolve(root, '.' + (name === '/' ? '/index.html' : name))
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) {
      res.writeHead(404)
      return res.end()
    }
    res.setHeader(
      'Content-Type',
      {
        mp4: 'video/mp4',
        js: 'application/javascript',
        html: 'text/html',
        json: 'application/json',
        jpg: 'image/jpeg',
        webp: 'image/webp',
        woff2: 'font/woff2',
      }[file.split('.').pop()] || 'application/octet-stream',
    )
    fs.createReadStream(file).pipe(res)
  })
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  let browser
  try {
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM || undefined,
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', ...args],
    })
    await fn(browser, 'http://127.0.0.1:' + server.address().port)
  } finally {
    await browser?.close()
    server.close()
  }
}
