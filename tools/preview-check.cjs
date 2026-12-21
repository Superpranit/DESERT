const assert = require('node:assert/strict')
require('./shared.cjs').run(async (browser, url) => {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } })
  const errors = []
  p.on('pageerror', (e) => {
    errors.push(e)
    console.error(e)
  })
  p.on('console', (e) => {
    if (e.type() === 'error') {
      errors.push(e.text())
      console.error(e.text())
    }
  })
  await p.goto(url + '/?home&capture&lite')
  await p.click('#preview')
  await p.waitForFunction(() => !!window.seek)
  for (let run = 0; run < 2; run++) {
    if (run) {
      await p.setViewportSize({ width: 950, height: 550 })
      await p.click('#again')
      await p.waitForSelector('html[data-stage=print]', { state: 'attached' })
    }
    for (const t of [
      0, 0.8, 2.1, 3.7, 5.4, 6.5, 7.6, 8.8, 11, 14, 15, 16, 17, 18, 19.1, 19.5, 20, 22.9, 23.2, 24, 27, 29,
      31.5,
    ]) {
      let status = await p.evaluate((t) => {
        window.seek(t)
        return document.documentElement.dataset.event
      }, t)
      if (t === 19.5 || t === 22.9) assert.equal(status, 'think')
      if (t === 23.2) assert.equal(status, 'unthink')
      if (t === 20) {
        await p.waitForTimeout(700)
        const b = await p.locator('.cloud').boundingBox(),
          v = p.viewportSize()
        assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.width < v.width && b.y + b.height < v.height)
      }
    }
    await p.waitForSelector('html.ended', { state: 'attached' })
  }
  assert.equal(errors.length, 0)
  console.log('PASS - portrait, landscape, four-second bubble and replay')
})
