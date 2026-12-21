const fs = require('fs'),
  path = require('path')
require('./shared.cjs').run(async (browser, url) => {
  const page = await browser.newPage()
  page.on('pageerror', console.error)
  await page.goto(url + '/blank')
  const data = await page.evaluate(async () => {
    const { Compiler } = await import('/vendor/mindar-image.prod.js')
    const image = new Image()
    image.src = '/target.jpg'
    await image.decode()
    const c = new Compiler()
    await c.compileImageTargets([image], () => {})
    return Array.from(new Uint8Array(c.exportData()))
  })
  if (data.length < 1000) throw Error('Empty target')
  fs.writeFileSync(path.resolve(__dirname, '../site/targets.mind'), Buffer.from(data))
  console.log('Compiled', data.length, 'bytes')
})
