import * as T from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { loadWorm, buildDesert, groundAt, SUN } from './desert.js?v=25'
import { sound, rumble, scatter, thoughtCue, showBubble, placeBubble } from './overlay.js?v=25'

const $ = (s) => document.querySelector(s),
  V = T.Vector3,
  { lerp, smoothstep, clamp } = T.MathUtils
const root = document.documentElement,
  params = new URLSearchParams(location.search)
const ar = $('#ar'),
  track = $('#track'),
  cinema = $('#cinema'),
  scan = $('#scan')
const pack = window.offline,
  manual = params.has('capture'),
  still = params.has('still'),
  orbit = params.has('orbit')
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const lite =
  params.has('lite') ||
  navigator.deviceMemory <= 4 ||
  navigator.hardwareConcurrency <= 4 ||
  (innerWidth < 600 && devicePixelRatio > 2)
const ratio = Math.min(devicePixelRatio, lite ? 1.5 : 1.75)
const now = () => performance.now() * 0.001
const buzz = (pattern) => {
  if (!reduced && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(pattern)
}
let model,
  photo,
  ph,
  mind,
  anchor,
  tracking = false,
  film,
  printWorld,
  renderer,
  scene,
  camera,
  preview,
  phase,
  lostAt,
  printShow
function state(name) {
  phase = name
  root.dataset.stage = name
}
const intro = () => {
  if (pack) {
    location.reload()
    return
  }
  location.href = location.pathname + (matchMedia('(pointer:coarse)').matches ? '?home' : '')
}
$('#close').onclick = $('#home').onclick = intro
$('#preview').onclick = () => start(true, true)
if (!pack) $('#camera').onclick = () => start(false, true)
$('#sound').onclick = () => sound(true)
$('#fallback').onclick = () => {
  if (pack) location.reload()
  else location.href = location.pathname + '?preview'
}
$('#again').onclick = () => {
  sound()
  reset()
}
function fail(e) {
  console.error(e)
  mind?.video?.srcObject?.getTracks().forEach((t) => t.stop())
  renderer?.setAnimationLoop(null)
  $('#loading').hidden = scan.hidden = true
  $('#error').hidden = false
  $('#error p').textContent =
    {
      NotAllowedError:
        'Camera access is off. On iPhone, open Safari’s website settings and allow Camera. In Android Chrome, tap the site controls beside the address and allow Camera under Permissions.',
      NotFoundError: 'No camera was found. Connect a camera or watch the preview.',
      NotReadableError: 'Another app may be using your camera. Close it and try again.',
    }[e?.name] ||
    e?.message ||
    'The camera could not start. Allow camera access or watch the preview.'
}
function makeRenderer() {
  let r = new T.WebGLRenderer({ alpha: true, antialias: !lite, powerPreference: 'high-performance' })
  r.setPixelRatio(ratio)
  r.setSize(innerWidth, innerHeight)
  r.toneMapping = T.ACESFilmicToneMapping
  r.toneMappingExposure = 0.87
  r.outputColorSpace = T.SRGBColorSpace
  return r
}
function gradePass() {
  return new ShaderPass({
    uniforms: { tDiffuse: { value: null }, time: { value: 0 }, flash: { value: 0 }, sunAt: { value: new T.Vector3() } },
    defines: { RAYS: lite ? 8 : 16 },
    vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform sampler2D tDiffuse;uniform float time,flash;uniform vec3 sunAt;varying vec2 v;
 void main(){
 vec2 uv=v;float haze=exp(-abs(v.y-.52)*19.);
 uv.x+=.00095*haze*sin(v.y*351.+time*3.+sin(v.x*27.+time));
 vec3 col=texture2D(tDiffuse,uv).rgb;
 // Light shafts: anything standing in front of the glow, dust included, throws a soft streak of shade.
 if(sunAt.z>.01){
  vec2 toward=(sunAt.xy-v)*.62/float(RAYS);
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583))));
  vec2 at=v+toward*jitter;float fall=1.;vec3 shaft=vec3(0.);
  for(int i=0;i<RAYS;i++){at+=toward;vec3 s=texture2D(tDiffuse,clamp(at,.002,.998)).rgb;shaft+=max(s-.62,0.)*fall;fall*=.93;}
  col+=min(shaft/float(RAYS),1.6)*vec3(.62,.40,.20)*sunAt.z;
 }
 float l=dot(col,vec3(.299,.587,.114));
 col=mix(vec3(l),col,1.045);col=mix(col,col*vec3(1.12,.93,.79),.28);
 col*=.92+.14*smoothstep(.15,.68,l);
 col*=1.-.33*smoothstep(.18,.73,distance(v,vec2(.5)));
 float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583))+time*.41));
 col+=(grain-.5)*(.018+.043*min(1.,l));
 gl_FragColor=vec4(mix(max(col,0.),vec3(2.8,1.72,.64),flash),1.);
 }`,
  })
}
function makeFilm() {
  const r = makeRenderer(),
    s = new T.Scene(),
    c = new T.PerspectiveCamera(54, innerWidth / innerHeight, 0.013, 180)
  cinema.replaceChildren(r.domElement)
  const world = buildDesert(s, { portal: true, ph, lite, worm: model })
  const composer = new EffectComposer(r),
    grade = gradePass()
  composer.addPass(new RenderPass(s, c))
  const bloom = new UnrealBloomPass(new T.Vector2(innerWidth, innerHeight), 0.42, 0.55, 0.88)
  composer.addPass(bloom)
  composer.addPass(grade)
  composer.addPass(new OutputPass())
  let flight,
    from,
    beginTime,
    crossed = false,
    crossTime,
    started = false,
    gone = null,
    yaw = 0,
    pitch = 0
  const duration = reduced ? 3 : 5.2,
    cruise = new V(0, -0.35, -6.5),
    focus = new V(),
    aim = new V()
  for (let z = -6.5; z >= -10.5; z -= 0.1) cruise.y = Math.max(cruise.y, groundAt(0, z) + 0.85)
  world.onEvent((event, late) => {
    root.dataset.event = event
    if (event === 'rumble') {
      rumble(9, 0.25)
      scatter(8.8, 205, 730, 0.21, -0.91, 0.19)
    }
    if (event === 'emerge') {
      rumble(4, 0.38, true)
      scatter(3.1, 310, 112, 0.62)
      scatter(3.8, 3900, 630, 0.116, -0.3, 0.58)
      buzz([130, 80, 220])
    }
    if (event === 'think') {
      showBubble(true)
      thoughtCue()
      buzz(70)
    }
    if (event === 'unthink') showBubble(false)
    if (event === 'dive') {
      rumble(4, 0.27)
      scatter(4.5, 2250, 245, 0.16, 0.2, -0.3)
    }
    if (event === 'gone') gone = world.U.uTime.value - late
  })
  function begin(pose, t) {
    from = pose
    beginTime = t
    flight = new T.CatmullRomCurve3([
      from.pos,
      from.pos.clone().lerp(new V(0, 0, 0.12), 0.6),
      new V(0, -0.04, -0.35),
      new V(0, cruise.y / 2, -2.6),
      cruise,
    ])
    state('flight')
    world.gust()
    scatter(5.1, 140, 510, 0.23)
    cinema.style.opacity = '1'
    cinema.hidden = false
    track.querySelector('canvas').style.visibility = 'hidden'
    if (mind) {
      anchor.group.visible = false
      mind.controller.stopProcessVideo()
    }
  }
  // If a phone struggles, trade a little sharpness for smooth motion.
  let clock = 0,
    slow = 0,
    sharp = ratio
  function pace() {
    const wall = performance.now(),
      took = wall - clock
    clock = wall
    if (manual || took > 400) return
    slow = lerp(slow, took, 0.05)
    if (slow > 31 && sharp > 0.85) {
      sharp = Math.max(0.85, sharp * 0.84)
      slow = 18
      r.setPixelRatio(sharp)
      composer.setPixelRatio(sharp)
    }
  }
  function render(t, dt) {
    pace()
    const age = t - beginTime,
      k = clamp(age / duration, 0, 1),
      f = smoothstep(k, 0, 1)
    c.position.copy(flight.getPoint(f))
    c.quaternion.copy(from.quat).slerp(new T.Quaternion(), f)
    c.fov = lerp(from.fov, innerWidth / innerHeight < 0.88 ? 66 : 54, f)
    if (!reduced) {
      const beat = age - duration * 0.72 - (22 + Math.PI * 1.5) / 3.4
      const push = smoothstep(beat, -2.5, 5.7) * (1 - smoothstep(beat, 8, 12.4))
      const kick = smoothstep(beat, 0.15, 0.48) * (1 - smoothstep(beat, 0.48, 1.85))
      c.position.z -= 0.36 * push
      c.position.x +=
        0.19 * Math.sin(age * 0.68) * smoothstep(k, 0.41, 1) + 0.014 * kick * Math.sin(beat * 31)
      c.position.y += 0.018 * kick * Math.sin(beat * 37)
      c.fov -= (c.aspect > 0.95 ? 3.5 : 1.4) * push
    }
    c.updateProjectionMatrix()
    if (!crossed && c.position.z < -0.02) {
      crossed = true
      crossTime = t
      world.occ.visible = false
      world.U.uPortal.value = 0
    }
    if (crossed && t - crossTime > 0.25 && gone === null) ar.classList.add('on')
    if (!started && k >= 0.72 && !orbit) {
      started = true
      world.journey({
        start: beginTime + 0.72 * duration,
        stop: new V(0, 0, cruise.z - 6.6),
        laneBack: 9,
        fromX: -13,
        turn: 3,
        speed: 3.4,
        rear: 3,
        lead: 0.4,
      })
    }
    if (k >= 1 && phase === 'flight') state('desert')
    if (k >= 1 && !reduced) c.position.y += Math.sin(age * 1.4) * 0.012
    world.update(t, dt, c, r)
    if (orbit) {
      c.position.set(Math.sin(age * 0.1) * 8, 1, -14 + Math.cos(age * 0.1) * 8)
      c.lookAt(0, -0.65, -25)
    } else if (started) {
      world.focus(focus).sub(c.position)
      const follow = world.busy(),
        pan = follow ? clamp(Math.atan2(-focus.x, -focus.z), -0.75, 0.75) : 0
      const headroom = innerWidth / innerHeight < 1.15 ? 0.19 : 0.048
      const tilt = follow
        ? clamp(
            Math.atan2(focus.y, Math.hypot(focus.x, focus.z)) + headroom * smoothstep(focus.y, -0.2, 0.58),
            -0.12,
            0.45,
          )
        : 0
      yaw = lerp(yaw, pan, 1 - Math.pow(0.975, dt * 60))
      pitch = lerp(pitch, tilt, 1 - Math.pow(0.97, dt * 60))
      c.rotation.set(pitch * smoothstep(k, 0.72, 1), yaw * smoothstep(k, 0.72, 1), 0, 'YXZ')
      c.updateMatrixWorld()
      placeBubble(world.headWorld(focus).project(c))
    }
    if (crossed) {
      grade.uniforms.time.value = t
      c.updateMatrixWorld()
      const face = c.getWorldDirection(aim).dot(SUN)
      aim.copy(c.position).addScaledVector(SUN, 60).project(c)
      grade.uniforms.sunAt.value.set(aim.x * 0.5 + 0.5, aim.y * 0.5 + 0.5, smoothstep(face, 0.35, 0.85))
      grade.uniforms.flash.value = 0.54 * (1 - smoothstep(t - crossTime, 0, 0.69))
      composer.render(dt)
    } else r.render(s, c)
    if (gone != null && t - gone > 0.9) {
      ar.classList.remove('on')
      cinema.style.opacity = String(1 - smoothstep(t - gone, 0.9, 2.3))
      if (t - gone >= 2.5) end()
    }
  }
  return {
    begin,
    render,
    ready: world.ready.then(() => {
      r.compile(s, c)
    }),
    resize() {
      r.setSize(innerWidth, innerHeight)
      composer.setSize(innerWidth, innerHeight)
      c.aspect = innerWidth / innerHeight
      c.updateProjectionMatrix()
    },
    dispose() {
      world.dispose()
      composer.passes.forEach((p) => p.dispose())
      composer.dispose()
      r.dispose()
      r.forceContextLoss()
      r.domElement.remove()
    },
  }
}
function printSequence() {
  let first = null,
    falling = false
  return (t, dt) => {
    if (!tracking) {
      first = null
      falling = false
      printWorld.dissolve(null)
      scan.hidden = preview
      return
    }
    scan.hidden = true
    if (first === null) first = t
    const age = t - first
    if (age >= 0.6 && !falling) {
      falling = true
      printWorld.dissolve(first + 0.6)
      buzz(38)
      rumble(2, 0.1)
      scatter(2.4, 3800, 1050, 0.114, -0.75, 0.85)
    }
    if (age >= 1.2) printWorld.spill(dt, lite ? 2 : 4)
    if (age >= 2.8) {
      const relative = new T.Matrix4().copy(camera.matrixWorld)
      if (mind) relative.premultiply(anchor.group.matrixWorld.clone().invert())
      const pos = new V(),
        quat = new T.Quaternion()
      relative.decompose(pos, quat, new V())
      film.begin({ pos, quat, fov: camera.fov }, first + 2.8)
    }
  }
}
function end() {
  state('ended')
  root.classList.add('ended')
  cinema.hidden = true
  film.dispose()
  film = null
  if (mind) {
    tracking = anchor.visible
    lostAt = null
    mind.controller.processVideo(mind.video)
  } else {
    $('.end').hidden = false
    renderer.setAnimationLoop(null)
  }
}
let origin,
  previous = 0
function tick(t) {
  const dt = Math.min(0.1, Math.max(0, t - previous))
  previous = t
  if (phase === 'loading') return
  if (phase === 'ended') {
    if (!tracking && lostAt == null) lostAt = t
    if (tracking && lostAt != null) {
      if (t - lostAt >= 1) reset()
      lostAt = null
    }
    return
  }
  if (phase === 'print') {
    if (preview) {
      const dist =
        Number(params.get('dist')) ||
        (Math.max(ph, 1 / camera.aspect) * 0.615) / Math.tan((camera.fov * Math.PI) / 360)
      camera.position.z = dist * (1 - 0.125 * smoothstep(t, 0, 3.6))
      const edge = innerHeight / (2 * camera.position.z * Math.tan((camera.fov * Math.PI) / 360))
      track.style.setProperty('--pw', edge + 'px')
      track.style.setProperty('--ph', edge * ph + 'px')
      camera.updateMatrixWorld()
      tracking = t >= 0.8
    }
    camera.updateMatrixWorld()
    scene.updateMatrixWorld(true)
    printShow(t, dt)
    if (phase === 'print') {
      if (tracking || preview) printWorld.update(t, dt, camera, renderer)
      renderer.render(scene, camera)
    }
  }
  if (phase === 'flight' || phase === 'desert') film.render(t, dt)
}
async function reset() {
  if (phase === 'loading') return
  state('loading')
  $('.end').hidden = true
  root.classList.remove('ended')
  delete root.dataset.event
  film?.dispose()
  film = makeFilm()
  await film.ready
  cinema.hidden = true
  renderer.domElement.style.visibility = 'visible'
  printWorld.dissolve(null)
  printShow = printSequence()
  if (mind) anchor.group.visible = tracking
  state('print')
  origin = now()
  previous = 0
  $('#loading').hidden = true
  if (manual) window.seek = (t) => tick(t)
  else if (still) {
    for (let i = 0; i < 190; i++) tick(i * 0.1)
  } else renderer.setAnimationLoop(() => tick(now() - origin))
}

// Use a recording of this exact timeline when a GPU context is unavailable.
function playFilm(gesture) {
  const video = document.createElement('video')
  video.playsInline = true
  video.controls = true
  video.muted = !gesture
  video.style.cssText = 'width:100%;height:100%;object-fit:contain;background:#100905'
  video.src = pack ? 'site/encounter.mp4' : 'encounter.mp4'
  track.replaceChildren(video)
  $('#sound').hidden = true
  $('#loading').hidden = true
  $('#error').hidden = true
  const play = () => {
    root.classList.remove('ended')
    $('.end').hidden = true
    state('movie')
    video.play().catch(() => {
      video.controls = true
    })
  }
  video.onended = () => {
    state('ended')
    root.classList.add('ended')
    $('.end').hidden = false
  }
  video.onerror = () => {
    fail(Error('Video playback is unavailable in this browser. Open the experience in Safari or Chrome.'))
  }
  $('#again').onclick = () => {
    video.currentTime = 0
    play()
  }
  play()
}
async function start(isPreview, gesture = false) {
  preview = isPreview || !!pack
  $('#intro').hidden = true
  ar.hidden = false
  if (preview && (params.has('video') || !document.createElement('canvas').getContext('webgl2'))) {
    playFilm(gesture)
    return
  }
  if (gesture)
    try {
      sound()
    } catch {}
  try {
    if (!preview) {
      if (!document.createElement('canvas').getContext('webgl2'))
        throw Error('Camera tracking needs WebGL. You can still watch the film on this device.')
      if (!isSecureContext) throw Error('Open this page over HTTPS to use the camera.')
      if (/Instagram|FBAV|FBAN|LinkedIn|WhatsApp/i.test(navigator.userAgent))
        throw Error('Open this link in Safari or Chrome to use the camera.')
      if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('No camera', 'NotFoundError')
    }
    const assets = Promise.all([
      loadWorm(pack?.glb || 'sandworm.glb'),
      new T.TextureLoader().loadAsync(pack?.jpg || 'target.jpg'),
      pack || fetch('target.json').then((r) => r.json()),
    ])
    if (preview) {
      scene = new T.Scene()
      renderer = makeRenderer()
      track.append(renderer.domElement)
      camera = new T.PerspectiveCamera(48, innerWidth / innerHeight, 0.012, 180)
      track.style.background = 'radial-gradient(ellipse at 42% 27%,#9c7046,#432a1b 49%,#170d08 95%)'
    } else {
      scan.hidden = false // straight to the scan frame, no loading screen
      const { MindARThree } = await import('mindar-image-three')
      mind = new MindARThree({
        container: track,
        imageTargetSrc: 'targets.mind',
        uiScanning: 'no',
        uiLoading: 'no',
        uiError: 'no',
        filterMinCF: 0.001,
        filterBeta: 1000,
        maxTrack: 1,
      })
      ;({ scene, camera, renderer } = mind)
      renderer.setPixelRatio(ratio)
      renderer.toneMapping = T.ACESFilmicToneMapping
      anchor = mind.addAnchor(0)
      anchor.onTargetFound = () => (tracking = true)
      anchor.onTargetLost = () => (tracking = false)
      const original = mind._startVideo.bind(mind)
      mind._startVideo = async () => {
        try {
          await original()
        } catch (e) {
          throw e || new DOMException('Camera unavailable', 'NotAllowedError')
        }
      }
      await Promise.race([
        mind.start(),
        new Promise((_, bad) =>
          setTimeout(() => bad(Error('Camera startup timed out. Check the permission and reload.')), 60000),
        ),
      ])
      scan.hidden = false
    }
    let size
    ;[model, photo, size] = await assets
    // Trust the picture itself: a stale target.json would squash the AR page against the real one.
    const pic = photo.image
    ph = pic?.width && pic?.height ? pic.height / pic.width : size.h / size.w
    photo.colorSpace = T.SRGBColorSpace
    printWorld = buildDesert(anchor?.group || scene, { portal: true, ph, lite })
    printWorld.setPhoto(photo)
    addEventListener('resize', () => {
      if (preview) {
        camera.aspect = innerWidth / innerHeight
        camera.updateProjectionMatrix()
        renderer.setSize(innerWidth, innerHeight)
      }
      film?.resize()
    })
    await reset()
  } catch (e) {
    if (preview) {
      renderer?.setAnimationLoop(null)
      playFilm(false)
    } else fail(e)
  }
}
if (root.classList.contains('preview')) start(true)
else if (root.classList.contains('auto')) start(false)
addEventListener('pagehide', () => mind?.video?.srcObject?.getTracks().forEach((track) => track.stop()))
