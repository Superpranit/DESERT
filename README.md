# Sand Leviathan

A 30-second desert encounter for Vardan. An original sandworm breaks the surface, pauses, delivers a four-second thought and disappears beneath the dunes.

## Watch first

Open **site/encounter.mp4** in a video player for the recorded version with sound. For the real-time version, open a terminal in the extracted Sand-Leviathan folder and run

```sh
python3 -m http.server 8000 --directory site
```

Open [the start screen](http://localhost:8000/?home) and select **Watch preview**. A tap unlocks audio. The web page needs an HTTP server, so opening index.html as a file will not load the modules. The ready-to-serve site includes Three.js 0.160.0, MindAR 1.2.5, fonts, the compressed GLB and the tracking data. There is no site build step.

- **?preview** starts without a camera. Use Sound on the top right if you started without tapping.
- **?home** keeps the two choices visible on a phone. **#ar** requests the camera. A secure, top-level phone page defaults to the camera in the GitHub edition. The private review edition opens on the two choices.
- **?preview&lite** lowers the terrain detail and particle count. **?preview&video** forces the recorded version. WebGL 2 is required for the 3D scenes and tracking.
- **?orbit** flies into an empty desert for lighting review. **?still** freezes near the reveal. **?preview&dist=2.1** adjusts the virtual viewing distance.
- The optional command `node tools/cdn.cjs` switches the import map to the specified jsDelivr releases. `node tools/cdn.cjs --local` restores the bundled modules. Use the bundled version at a venue with unreliable internet.

## Camera rehearsal

Open **artwork/poster-30x40cm.pdf** full screen on a second display, or print at actual size. Open the hosted experience directly in Safari or Chrome, choose **Start camera** and allow access. Frame the full poster in good light. Hold steady until you enter the desert. At the end, turn away from the poster for at least one second, then return. In preview mode select **Play again**.

The QR encodes **https://superpranit.github.io/DESERT/**. This is the proposed GitHub destination. The separately hosted private review site is independent of it. Confirm that the public address works on another device before ordering production prints. Phone camera access requires HTTPS. A laptop's localhost address works on that laptop only.

## Sequence

```mermaid
flowchart TD
 A[Camera or desktop preview] --> B[Recognise poster]
 B --> C[Disperse print into sand]
 C --> D[Fly through window]
 D --> E[Track the underground wake]
 E --> F[Rise and reveal the message]
 F --> G[Submerge and fade]
 G --> H{Replay mode}
 H -->|Camera| I[Look away for one second]
 I --> B
 H -->|Preview| J[Play again]
 J --> B
```

The camera pose is measured relative to the tracked poster. Tracking pauses when the second renderer takes over. Motion follows elapsed time. Reduced-motion mode shortens the flight and disables breathing movement, vibration and flashing comic lines. The native preview uses generated wind, bass and an emergence call. The recorded film has a separately synthesised stereo mix.

## Regenerate assets and test

The runtime needs none of these development packages. For the tools use a current Node.js LTS version, Python 3.10 or later and npm. The checks here used Node 24 and Python 3.12.

```sh
npm ci
npx playwright install chromium
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install -r tools/requirements.txt
npm test
npm run ar
```

The camera test builds a looping Y4M from the final poster, records eight screenshots under test-frames and checks for the desktop browser's ended state and script errors. Use CHROMIUM to point at an existing Chromium executable if required. The test logs in tools are from simulated input. The preview check samples the timeline and runs replay in a second viewport. Physical prints, iPhone Safari, Android Chrome and haptics need venue testing.

### Poster and target

```sh
python3 tools/make_poster.py artwork/source.png https://superpranit.github.io/DESERT/ --x 158 --y 170 --size 460
node tools/compile-target.cjs
npm run ar
```

Coordinates are pixels after cropping and scaling to 3:4. Omitting x and y picks the lowest-detail area. The 460 px patch measures 57.5 mm on this print, including the quiet zone. The QR tool checks 30 synthetic camera variations on the patch. If a proof is difficult to scan, use --plain or increase --size. Recompile after **every** change, including edits to the QR. Keep the printed artwork and site target together. The image is upscaled from the generated portrait, with the QR drawn at output resolution.

### Worm

The included 4.46 MB mesh uses your original model, reduced from 36.56 MB. Its mouth faces +Z. Keep a separate copy of the source GLB. To rebuild it from a full-size source, pass its absolute path.

```sh
bash tools/compress.sh /absolute/path/to/Sandworm.glb
```

The script runs weld, simplify at 0.14, resize to fit 1024 × 2048, JPEG quality 82 and meshopt, then exports a base64 fallback. A replacement mesh with different bounds, colour attributes or axis orientation needs matching changes in desert.js.

### Regenerate the video fallback

Use FFmpeg with libx264, plus the tools installed above. The recording takes 12 distinct simulation samples per second and blends frames to encode at 24 fps. The live renderer runs at the device refresh rate when performance allows. Keep the film and the live sequence in sync after edits.

```sh
node tools/render.cjs
bash tools/encode.sh
```

## Deploy to the proposed GitHub address

With write access to the **Superpranit/DESERT** repository, run the following from the project folder. The repository must exist. This updates the contents of its gh-pages branch with the static site only and retains the branch history. Use a dedicated publishing branch.

```sh
bash tools/deploy.sh https://github.com/Superpranit/DESERT.git
```

In GitHub Pages settings select **Deploy from a branch**, **gh-pages** and **/ (root)**. Check target.jpg, targets.mind and sandworm.glb at the published path, then test a real QR scan. The script was tested with a local Git remote. No GitHub push was made during the rebuild.

## Editing guide

| Change | File and control |
| --- | --- |
| Flight and stop distance | site/app.js, makeFilm, duration and cruise.z - 6.6 |
| Print delay and sand spill | site/app.js, printSequence |
| Worm speed and turn | site/app.js, world.journey options |
| Rise, thought duration and dive | site/desert.js, creature tick events at 3.8, 7.8, 8.4 and 12.8 seconds after stopping |
| Mouth size and posture | site/desert.js, R, wormVS scale and rear |
| Lighting and colours | site/desert.js, SUN, skyCol and terrainFS |
| Thought and layout | site/overlay.js, words and placeBubble, plus site/index.html |
| Audio | site/overlay.js and tools/score.py |
| Motion sensitivity | site/app.js and the reduced-motion CSS rule |

The third-party licence files are in site/vendor. Keep them with the deployed files.
