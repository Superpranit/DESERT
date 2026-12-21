// Render the same timeline at fixed intervals for the WebGL-free film.
const fs = require('fs'),
  path = require('path')
require('./shared.cjs').run(async (b, url) => {
  const p = await b.newPage({ viewport: { width: 960, height: 540 } })
  p.on('pageerror', console.error)
  p.on('console', (e) => {
    if (e.type() === 'error') console.log(e.text().slice(0, 900))
  })
  await p.goto(url + '/?preview&lite&capture')
  await p.waitForFunction(() => !!window.seek)
  await p.addStyleTag({
    content: '.tools,.end{display:none!important}.bars:before,.bars:after{transition:none!important}',
  })
  const dir = process.argv[2] || 'frames'
  fs.mkdirSync(dir, { recursive: true })
  for (let i = 0; i < 620; i++) {
    const t = i / 20
    await p.evaluate((t) => {
      window.seek(t)
      let time = t - (3.6 + 5.2 * 0.72 + (10 + Math.PI * 1.5 + 6 + 6) / 3.4 + 3.8)
      for (const a of document.querySelector('#think').getAnimations({ subtree: true })) {
        a.pause()
        a.currentTime = Math.max(0, time - (a.transitionProperty ? 4 : 0)) * 1000
      }
    }, t)
    await p.screenshot({ path: path.join(dir, String(i).padStart(4, '0') + '.jpg'), quality: 97 })
    if (!(i % 20)) console.log(i, new Date().toISOString())
  }
})
