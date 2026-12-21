# Sand Leviathan

Web AR, no app. Scan the QR on the poster: the camera opens, the photo blows away as sand, you fly through it into a desert, a bulge moves under the sand from left to right, turns, and the sandworm rises facing you. A manga thought bubble says **Karm karo, Vardan / Fal ki chinta mat karo!** for 4 seconds, the worm sinks, and the desert fades back to the camera. Look away and back at the poster to replay.

Live: https://superpranit.github.io/DESERT/

## Folders
- `site/` — the website (index.html, app.js, desert.js, overlay.js, sandworm.glb/.txt, target.jpg/.json, targets.mind, vendor/ = three.js 0.160 + MindAR 1.2.5 + fonts, served locally)
- `tools/` — poster/QR maker, target compiler, tests, deploy
- `artwork/` — the poster and its 30 × 40 cm PDF

## Common jobs
```bash
npm install && npx playwright install chromium
pip install -r tools/requirements.txt

# new poster art -> poster + PDF + target (QR hidden automatically)
python3 tools/make_poster.py my-art.png https://superpranit.github.io/DESERT/
node tools/compile-target.cjs          # ALWAYS after changing the poster

npm run serve                          # http://localhost:8765/?preview
npm run test:preview && npm run test:ar
bash tools/deploy.sh                   # publishes site/ to the gh-pages branch
```
GitHub Pages: Settings → Pages → Deploy from a branch → `gh-pages` / root.

Note: `site/encounter.mp4` (the fallback film for devices without WebGL2) is not included yet. Make it with `node tools/render.cjs frames && bash tools/encode.sh frames`.
