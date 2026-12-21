const fs = require('fs'),
  path = require('path')
const fixture = path.resolve(__dirname, '../camera.y4m')
if (!fs.existsSync(fixture)) throw Error('Run python tools/make_fake_camera.py first')
require('./shared.cjs').run(
  async (browser, url) => {
    const p = await browser.newPage({ viewport: { width: 640, height: 480 } })
    const errors = [],
      seen = new Set()
    p.on('pageerror', (e) => {
      errors.push(e)
      console.error(e)
    })
    p.on('console', (m) => {
      if (m.type() === 'error') {
        console.error(m.text().slice(0, 900))
        errors.push(m.text())
      }
    })
    fs.mkdirSync('test-frames', { recursive: true })
    await p.goto(url + '/?lite#ar')
    let t0 = Date.now()
    for (let sec of [6, 14, 20, 24, 28, 34, 42, 48]) {
      await p.waitForTimeout(Math.max(0, sec * 1000 + t0 - Date.now()))
      const result = await p.evaluate(() => [
        { ...document.documentElement.dataset },
        document.body.innerText.slice(0, 260),
      ])
      console.log(sec, result)
      seen.add(result[0].stage)
      await p.screenshot({ path: 'test-frames/ar-' + sec + '.jpg' })
    }
    const passed = await p.locator('html.ended').count()
    if (!passed || errors.length || !seen.has('desert')) throw Error('The AR run did not finish cleanly.')
    console.log('PASS')
  },
  [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--use-file-for-fake-video-capture=' + fixture,
  ],
)
