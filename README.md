# Sand Leviathan

Scan the QR hidden in the printed photo. The camera opens by itself and finds the photo. The photo blows away as sand, and the camera flies through the picture into a full-screen desert. A bulge moves under the sand from left to right: the sandworm, hidden. It turns and comes straight at you, slowly rises out of the sand facing you, and stops. A manga-style thought bubble slams in with focus lines: *Karm karo, Vardan / Fal ki chinta mat karo!* It stays 4 seconds and vanishes, the worm sinks back under the sand and the whole desert fades away, back to the camera. That's the end. Point away and back at the print to watch it again.

No app: it runs in Safari on iPhone and Chrome on Android, from a normal web address.

## How it fits together

```
QR in the print ─► https://USER.github.io/REPO/      (site/index.html)
                    phone: camera starts at once      laptop: intro, "Play without a camera"
                    │
                    ▼
       MindAR finds the print (site/targets.mind)
       the photo dissolves into sand ─► the camera flies through it into the desert
       a bulge travels under the sand, left to right ─► turns toward you
       the worm rises out of the sand facing you ─► manga thought bubble (4 s)
       it sinks ─► the desert fades out to the camera. End.
       (look away and back at the print to replay)
```

| File | What it is |
|---|---|
| `site/index.html` | the page: intro, camera view, error messages |
| `site/app.js` | the story: scan → fly into the desert → the worm's journey → thought bubble → fade out |
| `site/desert.js` | the desert itself: dunes, sky, the sandworm's movement, sand and dust |
| `site/sandworm.glb` | the sandworm model (your `Sandworm.glb`, made 10× smaller) |
| `site/target.jpg` + `target.json` | the photo the camera looks for, and its size |
| `site/targets.mind` | that photo compiled for tracking |
| `artwork/poster.jpg`, `artwork/poster-30x40cm.pdf` | the print, with the QR woven in |
| `tools/` | poster, tracking target, tests and publishing |

## Use your own photo

1. Install once: Python 3.10+ with `pip install -r tools/requirements.txt`, and Node 18+ with `npm install --ignore-scripts` then `npx playwright install chromium`.
2. Make the print:
   ```bash
   python tools/make_poster.py path/to/photo.jpg --url https://USER.github.io/REPO/
   ```
   It finds the calmest area near an edge (sky, plain wall) and hides the QR there. It keeps the faintest version that phones still read in 29/30 simulated shots. Use `--x --y --size` to place it yourself, or `--plain` for a normal visible QR.
3. Teach the camera the print: `node tools/compile-target.cjs` (about 30 s).
4. Test without a phone: `python tools/make_fake_camera.py && node tools/ar-check.cjs` → `PASS`, screenshots in `qa/`.
5. Publish: `bash tools/deploy.sh`, then on GitHub → **Settings → Pages → Deploy from a branch → `gh-pages` / root**.
6. Print `artwork/poster-30x40cm.pdf` at 100 %, on matte paper, and hang it on a wall.

**Photos that track well** have lots of detail and contrast: people, buildings, textures. Large empty skies or plain areas give the camera little to hold on to. If the poster image changes, rerun steps 3 and 5.

## Try it on a laptop

```bash
npm run serve        # then open http://localhost:8765/#preview
```

The preview hangs the print on a plain wall and plays the whole story without a camera, with a **Play again** button at the end. Add `&dist=1.2` to set how far away you stand (in print widths).

## Settings worth changing

| File | Setting | What it does |
|---|---|---|
| `app.js` | `world.journey({ stop: STOP, laneBack, fromX, turn, speed, rear })` and `const STOP` | where it stops (how far in front of you), how far back its left-to-right path runs, where it starts, how wide it turns, how fast it travels, how tall it rises |
| `desert.js` | `const tThink = 3.8, tUnthink = tThink + 4 …` | when the bubble appears after it stops, how long it stays (4 s), how soon it sinks |
| `index.html` | `<div class="think">` and the `.think` styles | the words in the thought bubble, its colours, screentone and the ゴゴゴ sound effect |
| `app.js` | `t - goneAt > .9` | how long after it sinks the desert fades out |
| `app.js` | `k > 2.8` in `printShow` | how long you see the photo blow away before flying in |
| `desert.js` | `export const SUN` | the sun's direction (low = long shadows) |
| `desert.js` | `const scale = .78 / …` | the sandworm's thickness (its length follows) |
| `desert.js` | `const surf = -R * (…)` | how much of the head and back show above the sand |
| `desert.js` | `skyCol`, `PLANET`, `uFogK` | the amber haze, the pale world in the sky, how thick the dust is |
| `desert.js` | `uFogK`, `uFogFar` | how hazy the distance is |
| `desert.js` | `duneHeight()` | the shape of the dunes |

## Notes

- Hang the print **upright on a wall**. The desert's "up" is the print's up.
- Sound starts after the first touch (phone browsers only allow it then). On Android the phone also rumbles; iPhones don't allow vibration from web pages.
- Opened inside Instagram/WhatsApp? Those built-in browsers block the camera. Use ⋯ → Open in browser.
- The model is straight; the page bends it along each arc in the shader, so any long body lying along its z axis, head at +z, works.
- To swap in a new model, shrink it first (phones need it small):
  ```bash
  npm i -g @gltf-transform/cli
  gltf-transform weld in.glb w.glb && gltf-transform simplify w.glb s.glb --ratio 0.14 --error 0.0008 \
    && gltf-transform resize s.glb r.glb --width 1024 --height 2048 && gltf-transform jpeg r.glb j.glb --quality 82 \
    && gltf-transform meshopt j.glb site/sandworm.glb --level medium
  ```
- If the model fails to load, a built-in creature takes its place so the experience still plays.

Built with three.js 0.160 and MindAR 1.2.5 from the jsDelivr CDN. No build step.
