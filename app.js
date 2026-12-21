// Scan the photo -> it blows away as sand -> a desert opens behind it -> the leviathan breaches
// -> a gust of sand carries you through the print into the desert, where it keeps rising and diving.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildDesert, groundAt, loadWorm } from './desert.js';
const WORM = 'sandworm.glb';
loadWorm(WORM).catch(() => {});                       // start fetching the sandworm while the camera wakes up

const $ = (id) => document.getElementById(id);
const V3 = THREE.Vector3;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const clamp01 = (x) => clamp(x, 0, 1);
const ease = (t) => 1 - Math.pow(1 - t, 3);
const easeIO = (t) => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const now = () => performance.now() / 1000;
const html = document.documentElement;
const PREVIEW = html.classList.contains('preview');
const STILL = new URLSearchParams(location.search).has('still');
const LITE = Math.min(screen.width, screen.height) < 600 || matchMedia('(pointer: coarse)').matches;
const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
const isHttps = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
const IN_APP = /FBAN|FBAV|Instagram|Line\/|Snapchat|MicroMessenger|WhatsApp|; wv\)/i.test(navigator.userAgent);

/* =====================================================================
   SOUND — wind, a deep rumble, the call of the creature (after a first touch)
   ===================================================================== */
let actx = null, wind = null;
function audio(){ try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (e) {} return actx; }
function noiseBuf(a, sec, brown){
  const b = a.createBuffer(1, a.sampleRate * sec, a.sampleRate), d = b.getChannelData(0); let l = 0;
  for (let i = 0; i < d.length; i++){ const w = Math.random() * 2 - 1; if (brown){ l = (l + .02 * w) / 1.02; d[i] = l * 3.5; } else d[i] = w; }
  return b;
}
function startWind(){
  const a = audio(); if (!a || wind) return;
  const src = a.createBufferSource(); src.buffer = noiseBuf(a, 5, true); src.loop = true;
  const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = .6;
  const lfo = a.createOscillator(), lg = a.createGain(); lfo.frequency.value = .07; lg.gain.value = 220; lfo.connect(lg); lg.connect(bp.frequency); lfo.start();
  wind = a.createGain(); wind.gain.value = 0; src.connect(bp); bp.connect(wind); wind.connect(a.destination); src.start();
  wind.gain.linearRampToValueAtTime(.12, a.currentTime + 3);
}
function rumble(sec = 3.2, gain = .5){
  const a = actx; if (!a) return;
  const t = a.currentTime, src = a.createBufferSource(); src.buffer = noiseBuf(a, sec + .5, true);
  const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 90;
  const g = a.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + sec * .6); g.gain.exponentialRampToValueAtTime(.001, t + sec);
  src.connect(lp); lp.connect(g); g.connect(a.destination); src.start(t); src.stop(t + sec + .4);
}
function call(){                                   // a long, low call, like a whale's but older
  const a = actx; if (!a) return;
  const t = a.currentTime, out = a.createGain(); out.gain.value = .22; out.connect(a.destination);
  [[46, 1], [69, .45], [92, .25]].forEach(([f, amp]) => {
    const o = a.createOscillator(), g = a.createGain(), lp = a.createBiquadFilter(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(f * 1.25, t); o.frequency.exponentialRampToValueAtTime(f, t + 1.2); o.frequency.exponentialRampToValueAtTime(f * .78, t + 3.6);
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(260, t); lp.frequency.linearRampToValueAtTime(700, t + 1); lp.frequency.linearRampToValueAtTime(180, t + 3.6);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + .6); g.gain.exponentialRampToValueAtTime(.001, t + 3.8);
    o.connect(lp); lp.connect(g); g.connect(out); o.start(t); o.stop(t + 4);
  });
  rumble(4, .45);
}
const buzz = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
/* the thought bubble: a hand-inked manga cloud with screentone, plus focus lines rushing in toward the creature */
const thinkEl = document.getElementById('think');
(() => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const cx = 160, cy = 110, rx = 140, ry = 88, n = 11, pts = [];
  for (let i = 0; i < n; i++){ const a = (i + (rnd() - .5) * .35) / n * Math.PI * 2 + .3, f = .93 + rnd() * .1; pts.push([cx + Math.cos(a) * rx * f, cy + Math.sin(a) * ry * f]); }
  const cloud = (dx = 0, dy = 0, wob = 0) => {
    let d = `M${(pts[0][0] + dx).toFixed(1)} ${(pts[0][1] + dy).toFixed(1)}`;
    for (let i = 0; i < n; i++){
      const [x, y] = pts[(i + 1) % n], [px, py] = pts[i], r = Math.hypot(x - px, y - py) * (.56 + ((i * 37) % 11) / 11 * .14) + wob;
      d += ` A${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${(x + dx).toFixed(1)} ${(y + dy).toFixed(1)}`;
    }
    return d + 'Z';
  };
  const q = (c) => thinkEl.querySelector('.cloud .' + c);
  q('sh').setAttribute('d', cloud(9, 10)); q('paper').setAttribute('d', cloud()); q('tone').setAttribute('d', cloud());
  q('ink').setAttribute('d', cloud()); q('ink2').setAttribute('d', cloud(1.6, -1.2, 2));   // a second, looser pen line
  // two sets of focus lines that flicker against each other; drawn on a unit circle, stretched to the screen
  const [g1, g2] = thinkEl.querySelectorAll('.focus g');
  for (const g of [g1, g2]){
    let d = '';
    for (let a = 0; a < Math.PI * 2; a += .035 + rnd() * .045){
      const r0 = .8 + rnd() * .32, w = .004 + rnd() * .009, R = 3;
      d += `M${(Math.cos(a) * r0).toFixed(3)} ${(Math.sin(a) * r0).toFixed(3)}L${(Math.cos(a - w) * R).toFixed(3)} ${(Math.sin(a - w) * R).toFixed(3)}L${(Math.cos(a + w) * R).toFixed(3)} ${(Math.sin(a + w) * R).toFixed(3)}Z`;
    }
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('d', d); g.appendChild(path);
  }
})();
let thinking = false;
const think = (on) => { thinking = on; thinkEl.classList.toggle('on', on); thinkEl.classList.toggle('gone', !on && thinkEl.classList.contains('was')); if (on) thinkEl.classList.add('was'); if (on) buzz([40, 30, 40]); };
const thinkReset = () => { thinking = false; thinkEl.classList.remove('on', 'gone', 'was'); };
const headV = new THREE.Vector3();
function placeThought(world, camera, box){
  if (!thinking) return;
  world.headWorld(headV).project(camera);
  const r = box.getBoundingClientRect(), W = r.width, H = r.height;
  const hx = (headV.x * .5 + .5) * W, hy = (-headV.y * .5 + .5) * H;
  const cloud = thinkEl.querySelector('.cloud'), cw = cloud.offsetWidth, ch = cloud.offsetHeight;
  const cx = clamp(hx + cw * .12, cw / 2 + 10, W - cw / 2 - 10), cy = clamp(hy - ch * .9 - 36, ch / 2 + 70, H - ch / 2 - 40);
  cloud.style.transform = `translate(${(cx - cw / 2).toFixed(1)}px, ${(cy - ch / 2).toFixed(1)}px)`;
  // three little bubbles rising from the head to the cloud
  const ex = cx - cw * .2, ey = cy + ch * .44;
  thinkEl.querySelectorAll('i').forEach((el, k) => {
    const f = [.2, .45, .72][k], x = hx + (ex - hx) * f, y = hy + (ey - hy) * f, sz = el.offsetWidth;
    el.style.transform = `translate(${(x - sz / 2).toFixed(1)}px, ${(y - sz / 2).toFixed(1)}px)`;
  });
  // the focus lines converge between the head and the cloud, scaled to the screen
  const fx = W / 2 + ((hx + cx) / 2 - W / 2) * .4, fy = H * .45 + ((hy + cy) / 2 - H * .45) * .4;
  thinkEl.querySelectorAll('.focus g').forEach((g) => g.setAttribute('transform', `translate(${fx.toFixed(1)} ${fy.toFixed(1)}) scale(${(W * .56).toFixed(1)} ${(H * .5).toFixed(1)})`));
}
function onWorldEvent(e){
  if (location.search.includes('debug')) console.warn('EVENT', e, (performance.now() / 1000).toFixed(1));
  if (e === 'rumble'){ buzz([60, 50, 90, 50, 140, 40, 200]); rumble(2.6, .4); }
  if (e === 'emerge'){ buzz(320); call(); }
  if (e === 'dive'){ buzz([120, 60, 200]); rumble(2.4, .5); }
}
addEventListener('pointerdown', () => { audio(); startWind(); }, { once: false, passive: true });

/* =====================================================================
   THE PRINT
   ===================================================================== */
const target = await fetch('target.json').then((r) => r.json()).catch(() => ({ w: 3, h: 4 }));
const PH = target.h / target.w;
const photo = new Image(); photo.src = 'target.jpg';
const photoReady = photo.decode().catch(() => null);
document.documentElement.style.setProperty('--ar', `${target.w}/${target.h}`);

/* =====================================================================
   PART 1 — on the print: the photo blows away and the desert opens
   ===================================================================== */
function printShow(world){
  const S = { found: null, dissolved: false, flown: false, ready: false };
  world.ready.then(() => { S.ready = true; });
  return {
    S,
    tick(t, dt, tracking){
      if (tracking && S.found === null) S.found = t;
      if (S.found === null || S.flown) return null;
      const k = t - S.found;
      if (k > .6 && !S.dissolved){ S.dissolved = true; world.dissolve(t); buzz(40); }
      if (k > 1.2) world.spill(dt, LITE ? 2 : 4);                                          // sand slipping over the bottom edge
      if (k > 2.8 && (S.ready || k > 14)){ S.flown = true; return 'fly'; }               // waits for the sandworm to load
      return null;
    }
  };
}

/* =====================================================================
   PART 2 — the film: through the print, into the desert, the sandworm's visit, the end
   ===================================================================== */
function makeFilm({ onEnd, still } = {}){
  const box = $('cinema');
  const W = () => box.clientWidth || innerWidth, H = () => box.clientHeight || innerHeight;
  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, LITE ? 1.5 : 1.75));
  renderer.setSize(W(), H());
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.setClearColor(0x000000, 0);
  renderer.domElement.style.visibility = 'hidden';
  box.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, W() / H(), .01, 320);
  const world = buildDesert(scene, { portal: true, ph: PH, lite: LITE, worm: WORM });
  let goneAt = null, done = false;
  let frozen = false;
  world.onEvent((e) => { onWorldEvent(e); if (e === 'think'){ think(true); if (still && still.hold) frozen = true; } if (e === 'unthink') think(false); if (e === 'gone') goneAt = now(); });

  // film look: bloom, heat shimmer, warm grade, grain, a sand flash on crossing
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(W() / 2, H() / 2), .42, .55, .88); composer.addPass(bloom);
  const grade = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uAspect: { value: W() / H() }, uFlash: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, uAspect, uFlash; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main(){
        vec2 uv = vUv;
        float band = smoothstep(.28, .46, uv.y) * smoothstep(.64, .5, uv.y);              // heat shimmer over the far dunes
        uv += vec2(n(uv * vec2(38.0, 140.0) + vec2(0.0, uTime * 2.0)) - .5, n(uv * vec2(24.0, 110.0) + vec2(uTime * .9, 7.0)) - .5) * .0032 * band;
        vec3 c = texture2D(tDiffuse, uv).rgb;
        float l = dot(c, vec3(.2126, .7152, .0722));
        c = max(mix(vec3(l), c, 1.2), 0.0);                                                   // a little richer
        c = mix(c, c * c * (3.0 - 2.0 * min(c, 1.0)), .25);                                    // gentle S-curve
        c = mix(c, vec3(l) * vec3(1.25, .82, .45), .28);                                       // everything through amber dust
        c *= vec3(1.04, .97, .86);
        vec2 q = (vUv - .5) * vec2(uAspect, 1.0);
        c *= mix(1.0, smoothstep(1.1, .3, length(q)), .55);
        c += (h(vUv * 701.0 + fract(uTime) * 31.0) - .5) * .022;
        c = mix(c, vec3(1.0, .86, .64), uFlash);
        gl_FragColor = vec4(c, 1.0);
      }`
  });
  composer.addPass(grade); composer.addPass(new OutputPass());
  const onResize = () => { renderer.setSize(W(), H()); composer.setSize(W(), H()); camera.aspect = W() / H(); camera.updateProjectionMatrix(); grade.uniforms.uAspect.value = W() / H(); };
  addEventListener('resize', onResize);
  try { renderer.compile(scene, camera); } catch (e) {}                                  // compile now, so the fly-in starts smoothly

  // where you end up inside: just above the sand, high enough to see over the nearest dune
  let gmax = -9; for (let z = -6.5; z >= -10.5; z -= .5) gmax = Math.max(gmax, groundAt(0, z));
  const cruise = new V3(0, Math.max(-.35, gmax + .85), -6.5);
  const STOP = new V3(0, 0, cruise.z - 6.6);
  const FLY = REDUCE ? 3 : 5.2;
  let curve = null, startQ = null, fov0 = 50, t0 = 0, crossed = false, inside = false, started = false, crossFlash = -9;
  const lookQ = new THREE.Quaternion(), tmpM = new THREE.Matrix4(), look = new V3(), camPos = new V3(), focusP = new V3(), view = { yaw: Math.PI, pitch: -.05 };

  function cross(){
    crossed = true; crossFlash = now();
    world.occ.visible = false; world.U.uPortal.value = 0;
    setTimeout(() => { renderer.setClearColor(0x000000, 1); scene.background = null; $('ar').classList.add('on'); }, 250);
  }

  function loop(){
    const t = now(), dt = Math.min(.05, t - (renderer.__last || t)); renderer.__last = t;
    const k = clamp01((t - t0) / FLY), e = easeIO(k);
    if (!inside){
      curve.getPointAt(e, camPos); camera.position.copy(camPos);
      tmpM.lookAt(camPos, look.copy(camPos).add(new V3(0, -.05, -1)), new V3(0, 1, 0)); lookQ.setFromRotationMatrix(tmpM);
      camera.quaternion.copy(startQ).slerp(lookQ, ease(clamp01(k * 1.3)));
      camera.fov = fov0 + (54 - fov0) * e; camera.updateProjectionMatrix();
      if (!crossed && camPos.z < -.02) cross();
      if (k >= 1){ inside = true; view.yaw = Math.PI; view.pitch = -.05; }
    } else {
      // stand still on the sand; the camera turns slowly to follow the worm, like someone watching it
      camera.position.set(cruise.x + Math.sin(t * .7) * .006, cruise.y + Math.sin(t * 1.1) * .005, cruise.z);
      let wy = Math.PI, wp = -.05;
      if (world.busy()){
        world.focus(focusP);
        const dx = focusP.x - camera.position.x, dz = focusP.z - camera.position.z, dist = Math.hypot(dx, dz);
        wy = Math.PI + clamp(Math.atan2(Math.sin(Math.atan2(dx, dz) - Math.PI), Math.cos(Math.atan2(dx, dz) - Math.PI)), -.75, .75) * .8;
        wp = clamp(Math.atan2(focusP.y - camera.position.y, dist) * .7, -.12, .45);
      }
      view.yaw += (wy - view.yaw) * .025; view.pitch += (wp - view.pitch) * .03;
      if (still && still.yaw !== undefined){ view.yaw = Math.PI + still.yaw; view.pitch = still.pitch; }
      const dir = new V3(Math.sin(view.yaw) * Math.cos(view.pitch), Math.sin(view.pitch), Math.cos(view.yaw) * Math.cos(view.pitch));
      tmpM.lookAt(camera.position, look.copy(camera.position).add(dir), new V3(0, 1, 0)); lookQ.setFromRotationMatrix(tmpM);
      camera.quaternion.slerp(lookQ, .2);
    }
    if (!started && !still && k > .72){ started = true; world.journey({ stop: STOP, laneBack: 9, fromX: -13, turn: 3, speed: 3.4, rear: 3.0, lead: .4 }); }
    // the end: a moment after it has gone under, the whole thing fades away
    if (goneAt !== null && !done && !still){
      if (t - goneAt > .9){ box.style.opacity = '0'; $('ar').classList.remove('on'); }
      if (t - goneAt > 2.5){ done = true; renderer.setAnimationLoop(null); onEnd && onEnd(); return; }
    }
    grade.uniforms.uFlash.value = clamp01(1 - (t - crossFlash) / .9) * .85;
    grade.uniforms.uTime.value = t;
    if (!frozen || !window.__posed){ world.update(t, dt, camera, renderer); if (frozen) window.__posedN = (window.__posedN || 0) + 1; if (window.__posedN > 3) window.__posed = true; }
    if (crossed) composer.render(); else renderer.render(scene, camera);
    placeThought(world, camera, box);
  }

  return {
    world, camera,
    // from = where the phone was, in the print's own units (width 1), and its lens
    begin(from){
      startQ = from.quat.clone(); fov0 = from.fov || 50; camera.fov = fov0; camera.updateProjectionMatrix();
      if (from.background !== undefined) scene.background = new THREE.Color(from.background);
      const p0 = from.pos.clone();
      curve = new THREE.CatmullRomCurve3([p0, p0.clone().lerp(new V3(0, 0, .12), .6), new V3(0, -.04, -.35), new V3(0, cruise.y * .5, -2.6), cruise], false, 'centripetal', .5);
      t0 = now() + (from.delay || 0);
      box.style.transition = 'none'; box.style.opacity = '1'; box.classList.remove('hidden');
      void box.offsetWidth; box.style.transition = 'opacity 1.4s ease';
      renderer.domElement.style.visibility = 'visible';
      world.gust && world.gust(LITE ? .6 : 1);
      renderer.setAnimationLoop(loop);
    },
    dispose(){
      done = true; renderer.setAnimationLoop(null); removeEventListener('resize', onResize);
      try { composer.dispose && composer.dispose(); } catch (e) {}
      renderer.dispose(); renderer.domElement.remove();
      box.classList.add('hidden'); box.style.opacity = '1'; $('ar').classList.remove('on');
    }
  };
}

/* =====================================================================
   RUN: on a phone (MindAR) or as a preview on a laptop
   ===================================================================== */
let arStarting = false, liveMindar = null;
async function startAR(){
  if (arStarting) return; arStarting = true;
  $('intro').classList.add('hidden'); $('ar').classList.remove('hidden');
  $('err').classList.add('hidden'); $('loading').classList.remove('hidden');
  $('arStage').innerHTML = '';
  try {
    const { MindARThree } = await import('mindar-image-three');
    if (liveMindar){ try { liveMindar.stop(); } catch (e) {} liveMindar = null; }
    const mindar = new MindARThree({ container: $('arStage'), imageTargetSrc: 'targets.mind', maxTrack: 1, uiLoading: 'no', uiError: 'no', uiScanning: '#scanning', filterMinCF: .0001, filterBeta: .001 });
    liveMindar = mindar;
    const { renderer, scene, camera } = mindar;
    renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    camera.near = .01; camera.far = 320; camera.updateProjectionMatrix();
    const anchor = mindar.addAnchor(0);
    let tracking = false;
    anchor.onTargetFound = () => { tracking = true; };
    anchor.onTargetLost = () => { tracking = false; };
    await mindar.start();                                          // the camera comes first
    $('loading').classList.add('hidden');
    const world = buildDesert(anchor.group, { portal: true, ph: PH, lite: LITE, worm: WORM });
    const img = await photoReady; if (img !== null) world.setPhoto(photo);
    const html = document.documentElement, cv = renderer.domElement;
    let show = printShow(world), film = null, phase = 'print', lostAt = null;
    const invA = new THREE.Matrix4(), rel = new THREE.Matrix4(), sc = new V3();
    const onEnd = () => {
      phase = 'ended'; lostAt = null; html.classList.add('ended');
      try { mindar.controller.processVideo(mindar.video); } catch (e) {}                // start looking for the print again, for a replay
    };
    let last = now();
    renderer.setAnimationLoop(() => {
      const t = now(), dt = Math.min(.05, t - last); last = t;
      if (phase === 'film') return;                                                    // the film draws itself
      if (phase === 'ended'){                                                          // the end: look away and back at the photo to replay
        if (!tracking){ if (lostAt === null) lostAt = t; }
        else if (lostAt !== null && t - lostAt > 1){
          film && film.dispose(); film = null; thinkReset();
          world.dissolve(null); anchor.group.visible = true; cv.style.visibility = 'visible';
          show = printShow(world); phase = 'print'; html.classList.remove('ended');
        }
        if (phase === 'ended') return;
      }
      if (show.S.found !== null && !film) film = makeFilm({ onEnd });                 // get the film ready while the photo blows away
      if (show.tick(t, dt, tracking) === 'fly'){
        // where the phone is, seen from the print
        invA.copy(anchor.group.matrixWorld).invert(); rel.multiplyMatrices(invA, camera.matrixWorld);
        const pos = new V3(), quat = new THREE.Quaternion(); rel.decompose(pos, quat, sc);
        phase = 'film'; film.begin({ pos, quat, fov: camera.fov });
        anchor.group.visible = false; cv.style.visibility = 'hidden';
        try { mindar.controller.stopProcessVideo(); } catch (e) {}                     // no tracking needed inside: saves the battery
        return;
      }
      world.update(t, dt, camera, renderer);
      renderer.render(scene, camera);
    });
  } catch (e) {
    console.error(e); arStarting = false;
    $('loading').classList.add('hidden');
    const n = (e && e.name) || '';
    $('errMsg').textContent = !isHttps ? 'The camera only starts on an https:// page.'
      : IN_APP ? 'This app\u2019s built-in browser can\u2019t use the camera. Open the link in Chrome or Safari (menu \u2192 Open in browser).'
      : n === 'NotAllowedError' || n === 'SecurityError' ? 'Camera access is turned off for this site. Tap the icon next to the web address, allow Camera, then tap Try again.'
      : n === 'NotReadableError' || n === 'AbortError' || n === 'TrackStartError' ? 'The camera is busy. Close other tabs or apps using it, then tap Try again.'
      : n === 'NotFoundError' || n === 'OverconstrainedError' ? 'No camera was found on this device.'
      : 'The camera could not start (' + (n || (e && e.message) || 'unknown') + '). Tap Try again.';
    $('err').classList.remove('hidden');
  }
}

// laptop preview: the print hangs on a plain wall; the same story plays without a camera
async function startPreview(){
  $('intro').classList.add('hidden'); $('ar').classList.remove('hidden');
  const stage = $('arStage');
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75)); renderer.setSize(innerWidth, innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  stage.appendChild(renderer.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x8a8378);
  const camera = new THREE.PerspectiveCamera(innerWidth < innerHeight ? 62 : 46, innerWidth / innerHeight, .01, 320);
  const holder = new THREE.Group(); scene.add(holder);
  const world = buildDesert(holder, { portal: true, ph: PH, lite: LITE, worm: WORM });
  await photoReady; world.setPhoto(photo);
  let show = printShow(world), film = null, phase = 'print';
  addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
  let t0 = now(), last = t0;
  const onEnd = () => { phase = 'ended'; $('again').classList.add('on'); document.documentElement.classList.add('ended'); };
  $('again').addEventListener('click', () => {
    $('again').classList.remove('on'); document.documentElement.classList.remove('ended');
    film && film.dispose(); film = null; thinkReset(); world.dissolve(null); show = printShow(world); phase = 'print'; t0 = now();
  });
  const dist0 = +new URLSearchParams(location.search).get('dist') || Math.max(1.7, PH * 1.25 / Math.tan(camera.fov * Math.PI / 360));
  renderer.setAnimationLoop(() => {
    const t = now(), dt = Math.min(.05, t - last); last = t;
    const k = t - t0;
    camera.position.set(Math.sin(k * .3) * .06, Math.sin(k * .4) * .03, dist0 - Math.min(k, 12) * .045 * Math.min(1, dist0 / 1.7));   // a person stepping closer
    camera.lookAt(0, 0, 0);
    if (phase === 'print'){
      if (show.S.found !== null && !film){ film = makeFilm({ onEnd }); if (location.search.includes('debug')) window.__w = film.world; }
      if (show.tick(t, dt, k > .8) === 'fly'){ phase = 'film'; film.begin({ pos: camera.position.clone(), quat: camera.quaternion.clone(), fov: camera.fov }); world.dissolve(null); }
    }
    if (phase === 'film') return;                                   // the wall waits underneath while the film plays
    world.update(t, dt, camera, renderer);
    renderer.render(scene, camera);
  });
}

// ?still: one quiet frame of the desert, used to make the stand-in poster
function startStill(){
  $('intro').classList.add('hidden'); $('ar').classList.remove('hidden'); html.classList.add('still');
  const q0 = new URLSearchParams(location.search);
  const f = makeFilm({ still: q0.has('yaw') ? { yaw: +q0.get('yaw'), pitch: +q0.get('pitch') || 0, hold: q0.has('hold') } : true });
  f.begin({ pos: new V3(0, -.35, -6.5), quat: new THREE.Quaternion(), fov: 54, delay: -99 });
  const q = new URLSearchParams(location.search), z = -(+q.get('z') || 15), sp = +q.get('span') || 22;
  if (q.get('pose') === 'rise') f.world.ready.then(() => f.world.journey({ stop: new V3(+q.get('sx') || 0, 0, -(+q.get('sz') || 13)), laneBack: 9, fromX: -13, turn: 3, speed: 3.4, rear: +q.get('rear') || 3, lead: 0 }));
  else f.world.ready.then(() => f.world.breach(new V3(-sp / 2, 0, z), new V3(1, 0, -.1), { span: sp, lead: 0, speed: +q.get('speed') || 3 }));
}

$('startBtn').addEventListener('click', startAR);
$('previewLink').addEventListener('click', (e) => { e.preventDefault(); history.replaceState(null, '', '#preview'); startPreview(); });
$('retryBtn').addEventListener('click', () => startAR());
$('closeBtn').addEventListener('click', () => { location.href = location.pathname; });
addEventListener('pagehide', () => { if (liveMindar){ try { liveMindar.stop(); } catch (e) {} } });
try {
  if (/^https?:/.test(location.protocol) && window.QRCode) new QRCode($('qr'), { text: location.href.split(/[?#]/)[0], width: 220, height: 220, colorDark: '#1a1009', colorLight: '#f3e6d2', correctLevel: QRCode.CorrectLevel.M });
  else $('qrWrap').classList.add('hidden');
} catch (e) { $('qrWrap').classList.add('hidden'); }
if (!isHttps) $('httpsWarn').classList.remove('hidden');
if (STILL) startStill();
else if (PREVIEW) startPreview();
else if (html.classList.contains('auto')) startAR();
