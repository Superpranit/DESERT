// Toggle between the bundled modules and the matching jsDelivr releases.
const fs = require('fs'),
  path = require('path')
const file = path.join(__dirname, '../site/index.html')
const imports = process.argv.includes('--local')
  ? {
      three: './vendor/three.module.js',
      'three/addons/': './vendor/',
      'mindar-image-three': './vendor/mindar-image-three.prod.js',
    }
  : {
      three: 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js',
      'three/addons/': 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/',
      'mindar-image-three': 'https://cdn.jsdelivr.net/npm/mind-ar@1.2.5/dist/mindar-image-three.prod.js',
    }
fs.writeFileSync(
  file,
  fs
    .readFileSync(file, 'utf8')
    .replace(
      /<script type="importmap">[\s\S]*?<\/script>/,
      '<script type="importmap">' + JSON.stringify({ imports }) + '</script>',
    ),
)
