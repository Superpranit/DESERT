const assert = require('node:assert/strict')
const file = require('url').pathToFileURL(require('path').resolve(__dirname, '../OPEN.html')).href
require('./shared.cjs').run(async (b) => {
  const p = await b.newPage({ viewport: { width: 390, height: 844 } })
  const errors = []
  p.on('pageerror', (e) => {
    errors.push(e)
    console.error(e)
  })
  p.on('console', (e) => {
    if (e.type() === 'error') {
      errors.push(e.text().slice(0, 160))
      console.error(errors.at(-1))
    }
  })
  p.on('request', (r) => {
    if (r.url().startsWith('http')) errors.push('network request')
  })
  const fs = require('fs')
  fs.mkdirSync('test-frames', { recursive: true })
  await p.goto(file + '?capture&lite')
  await p.screenshot({ path: 'test-frames/menu.jpg' })
  assert.equal(await p.locator('#camera').count(), 0)
  await p.click('#preview')
  await p.waitForFunction(() => !!window.seek)
  for (const t of [
    0, 0.8, 1.4, 2.2, 3.65, 5, 6, 7, 7.5, 9, 10, 11, 12, 13, 14, 15, 15.4, 16, 16.5, 17, 17.4, 17.9, 18.5, 19,
    19.4, 19.8, 20, 20.2, 20.5, 21, 22, 23, 24, 26, 28, 30, 31,
  ]) {
    await p.evaluate((t) => window.seek(t), t)
    if (t === 21) {
      await p.waitForTimeout(720)
      await p.screenshot({ path: 'test-frames/phone.jpg' })
      assert.ok((await p.locator('.words').innerText()).toLowerCase().includes('vardaan'))
      await p.click('#sound')
      assert.equal(await p.locator('#sound').textContent(), 'Sound off')
      await p.click('#sound')
      assert.equal(await p.locator('#sound').textContent(), 'Sound on')
    }
  }
  await p.waitForSelector('html.ended', { state: 'attached' })
  assert.deepEqual(errors, [])
  console.log('PASS - local file playback, four-second thought sequence, sound controls and offline assets')
})
