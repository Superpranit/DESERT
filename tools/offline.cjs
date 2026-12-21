// Standalone desktop preview. Only the optional video fallback uses an adjacent file.
const esbuild = require('esbuild'),
  fs = require('fs'),
  path = require('path')
process.chdir(path.join(__dirname, '..'))
const data = (name, mime) => 'data:' + mime + ';base64,' + fs.readFileSync('site/' + name).toString('base64')
const script = esbuild.buildSync({
  entryPoints: ['site/app.js'],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  minify: true,
  write: false,
  external: ['mindar-image-three'],
  alias: {
    'three/addons': path.resolve('site/vendor'),
    three: path.resolve('site/vendor/three.module.js'),
  },
}).outputFiles[0].text
let html = fs
  .readFileSync('site/index.html', 'utf8')
  .replace(/<script type="importmap">.*?<\/script>/s, '')
  .replace(/else if\(!qs\.has\('home'\).*?\n/, '\n')
  .replace(/<button id="camera".*?<\/button>/s, '')
  .replace('An AR encounter for Vardaan', 'For Vardaan')
  .replace(/<p>Point your camera.*?<\/p>/, '<p>Watch the sand. Something beneath it is coming closer.</p>')
  .replace('Watch preview', 'Enter the desert')
for (const name of ['vendor/marcellus.woff2', 'vendor/manrope.woff2'])
  html = html.split(name).join(data(name, 'font/woff2'))
const pack = {
  ...JSON.parse(fs.readFileSync('site/target.json')),
  glb: data('sandworm.glb', 'model/gltf-binary'),
  jpg: data('target.jpg', 'image/jpeg'),
}
html = html.replace('url(cover.webp)', 'url("' + data('cover.webp', 'image/webp') + '")')
const vars = 'window.offline=' + JSON.stringify(pack) + ';'
html = html.replace(
  /<script type="module" src="app\.js[^"]*"><\/script>/,
  () => '<script>' + vars + script.replace(/<\/script/gi, '<\\/script') + '</script>',
)
fs.writeFileSync('OPEN.html', html)
