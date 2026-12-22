// Two flat caption boxes, stepped like a comic page. They pop in one after the other.
const think = document.querySelector('#think')
// The styling lives here with the markup, so a phone can never mix an old one with a new one.
const style = document.createElement('style')
style.textContent = `@font-face{font-family:Caption;src:url(vendor/caption.woff2)}
.cloud{aspect-ratio:320/200;container-type:inline-size}
.say{position:absolute;margin:0;padding:3.6cqw 5.4cqw 3.2cqw;background:#0f7f6b;color:#fffdf6;font:400 8.2cqw/1.16 Caption,'Comic Sans MS',sans-serif;-webkit-text-stroke:.16cqw #fffdf6;letter-spacing:.03em;text-transform:uppercase;text-align:center;white-space:nowrap;font-style:italic;animation:pop .26s cubic-bezier(.3,1.4,.5,1) both}
.one{left:1%;top:3%;clip-path:polygon(0 3%,99% 0,100% 96%,1.5% 100%)}.two{right:1%;bottom:3%;clip-path:polygon(1.2% 0,100% 4%,98.8% 100%,0 97%);animation-delay:.55s}
.saytail{position:absolute;inset:0;width:100%;height:100%;overflow:visible;fill:#0f7f6b;transform-origin:50% 90%;animation:drop .3s .72s cubic-bezier(.3,1.3,.5,1) both}@keyframes drop{from{transform:scaleY(0);opacity:0}to{transform:none;opacity:1}}
@keyframes pop{from{transform:scale(.02) rotate(-4deg);opacity:0}to{transform:scale(1);opacity:1}}
@media(prefers-reduced-motion:reduce){.say,.saytail{animation:none}}
`
document.head.append(style)
think.innerHTML = `<div class="cloud"><svg class="saytail" viewBox="0 0 320 200" aria-hidden="true"><path/></svg><p class="say one">Karm karo,<br>Vardaan.</p><p class="say two">Fal ki chinta<br>mat karo!</p></div>`
let hideTimer
export function showBubble(visible) {
  clearTimeout(hideTimer)
  if (visible) {
    think.classList.remove('puff')
    think.hidden = false
  } else {
    think.classList.add('puff')
    hideTimer = setTimeout(() => (think.hidden = true), 310)
  }
}
export function placeBubble(pt) {
  if (think.hidden) return
  const W = innerWidth,
    H = innerHeight,
    x = (W * (pt.x + 1)) / 2,
    y = (H * (1 - pt.y)) / 2
  const vertical = W / H < 1.15,
    w = vertical ? Math.min(W * 0.78, H * 0.36) : Math.min(460, W * 0.39, H * 0.52),
    h = w * 0.625
  const cx = Math.min(W - w * 0.58, x + (vertical ? 0.09 : 0.304) * W),
    cy = vertical ? H * 0.112 + h * 0.5 : Math.max(H * 0.135 + h * 0.5, y - h * 0.83)
  Object.assign(think.querySelector('.cloud').style, {
    left: cx - w / 2 + 'px',
    top: cy - h / 2 + 'px',
    width: w + 'px',
  })
  // a long tail drops from the lower box and bends to the worm's lip
  const r = vertical ? 0.27 : 0.36,
    tx = ((x + (cx - x) * r - (cx - w / 2)) * 320) / w,
    ty = Math.max(vertical ? 0 : 232, ((y + (cy - y) * r - (cy - h / 2)) * 320) / w),
    a = vertical ? 150 : 104,
    b = a + (vertical ? 34 : 38),
    my = 180 + (ty - 180) * 0.62
  think
    .querySelector('.saytail path')
    .setAttribute('d', `M${a} 178 Q${a + 3} ${my} ${tx} ${ty} Q${b - 3} ${my + 8} ${b} 178Z`)
}
// ---- sound. Three rendered tracks follow the story clock, over a live wind that never repeats.
let ctx,
  master,
  windLevel,
  muted = false
const tracks = {},
  playing = {}
for (const name of ['scan', 'cross', 'story'])
  tracks[name] = { file: fetch(name + '.mp3?v=26').then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null) }
const clock = () => performance.now() / 1000
function label() {
  const on = ctx?.state === 'running' && !muted
  document.querySelector('#sound').textContent = on ? 'Sound on' : 'Sound off'
  document.documentElement.classList.toggle('heard', on)
}
// If sound is allowed late, each track joins at the right moment instead of from its start.
function join(name) {
  const cue = playing[name],
    audio = tracks[name].audio
  if (!cue || cue.source || !audio || ctx?.state !== 'running') return
  const at = clock() - cue.began
  if (at >= audio.duration - 0.05) return
  const source = ctx.createBufferSource(),
    gain = ctx.createGain()
  source.buffer = audio
  source.connect(gain).connect(master)
  gain.gain.setValueAtTime(at > 0.12 ? 0 : 1, ctx.currentTime)
  if (at > 0.12) gain.gain.linearRampToValueAtTime(1, ctx.currentTime + 0.25)
  source.start(0, Math.max(0, at))
  cue.source = source
  cue.gain = gain
}
export function stopCue(name, fade = 0.25) {
  const cue = playing[name]
  delete playing[name]
  if (!cue?.source) return
  cue.gain.gain.setTargetAtTime(0, ctx.currentTime, fade / 3)
  cue.source.stop(ctx.currentTime + fade * 2)
}
export function cue(name, late = 0) {
  stopCue(name, 0.1)
  playing[name] = { began: clock() - late }
  if (name === 'story' && windLevel) {
    // the wind steps back for the encounter, then returns
    const t = ctx.currentTime
    windLevel.gain.cancelScheduledValues(t)
    windLevel.gain.setTargetAtTime(0.35, t, 1.5)
    windLevel.gain.setTargetAtTime(1, t + 20.5, 1.2)
  }
  join(name)
}
export function sound(toggle = false) {
  if (ctx) {
    if (ctx.state !== 'running') {
      muted = false
      ctx.resume()
    } else if (toggle) muted = !muted
    master.gain.setTargetAtTime(muted ? 0 : 0.95, ctx.currentTime, 0.012)
    label()
    return
  }
  if (!window.AudioContext) return
  // play through the speaker even when an iPhone is on silent, like a film would
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'playback'
  } catch {}
  ctx = new AudioContext({ latencyHint: 'interactive' })
  master = ctx.createGain()
  master.gain.value = 0.95
  master.connect(ctx.destination)
  for (const [name, track] of Object.entries(tracks))
    track.file
      .then((data) => data && ctx.decodeAudioData(data))
      .then((audio) => {
        track.audio = audio
        join(name)
      })
      .catch(() => {})
  // two takes of wind, one per ear, each breathing at its own pace
  windLevel = ctx.createGain()
  windLevel.connect(master)
  const length = ctx.sampleRate * 6,
    noise = ctx.createBuffer(2, length, ctx.sampleRate)
  for (let c = 0; c < 2; c++) {
    const data = noise.getChannelData(c)
    let soft = 0
    for (let i = 0; i < length; i++) {
      soft += (2 * Math.random() - 1 - soft) * 0.32
      data[i] = soft * Math.min(1, i / 4000, (length - i) / 4000)
    }
  }
  for (const [side, tone, pace, depth, level] of [
    [-0.75, 330, 0.083, 150, 0.15],
    [0.75, 470, 0.061, 210, 0.12],
    [0.1, 1250, 0.137, 420, 0.03],
  ]) {
    const source = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      gain = ctx.createGain(),
      place = ctx.createStereoPanner(),
      breath = ctx.createOscillator(),
      sway = ctx.createGain(),
      sigh = ctx.createGain()
    source.buffer = noise
    source.loop = true
    source.playbackRate.value = 0.9 + 0.2 * Math.random()
    filter.type = 'bandpass'
    filter.Q.value = tone > 1000 ? 5 : 1.1
    filter.frequency.value = tone
    place.pan.value = side
    breath.frequency.value = pace
    sway.gain.value = depth
    sigh.gain.value = level * 0.45
    gain.gain.setValueAtTime(0, ctx.currentTime)
    gain.gain.linearRampToValueAtTime(level, ctx.currentTime + 2.5)
    source.connect(filter).connect(gain).connect(place).connect(windLevel)
    breath.connect(sway).connect(filter.frequency)
    breath.connect(sigh).connect(gain.gain)
    breath.start()
    source.start()
  }
  ctx.onstatechange = () => {
    label()
    for (const name in playing) join(name)
  }
  ctx.resume()
  label()
}
// Browsers keep a page silent until it is touched: let any tap, anywhere, open the sound.
addEventListener('pointerdown', (e) => {
  if (!e.target.closest?.('button,a') && (!ctx || ctx.state !== 'running')) sound()
})
