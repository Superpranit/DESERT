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
let ctx,
  master,
  buffer,
  muted = false
export function sound(toggle = false) {
  if (toggle && ctx) {
    if (ctx.state !== 'running') {
      muted = false
      ctx.resume()
    } else muted = !muted
    master.gain.setTargetAtTime(muted ? 0 : 0.68, ctx.currentTime, 0.012)
    ctx.onstatechange()
    return
  }
  if (ctx || !window.AudioContext) return
  ctx = new AudioContext()
  master = ctx.createGain()
  master.gain.value = 0.68
  master.connect(ctx.destination)
  buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = 2 * Math.random() - 1
  const wind = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter(),
    gain = ctx.createGain()
  wind.buffer = buffer
  wind.loop = true
  filter.type = 'bandpass'
  filter.frequency.value = 395
  wind.connect(filter).connect(gain).connect(master)
  gain.gain.value = 0
  gain.gain.linearRampToValueAtTime(0.12, ctx.currentTime + 2)
  const breath = ctx.createOscillator(),
    sway = ctx.createGain(),
    sigh = ctx.createGain()
  breath.frequency.value = 0.097
  sway.gain.value = 150
  sigh.gain.value = 0.035
  breath.connect(sway).connect(filter.frequency)
  breath.connect(sigh).connect(gain.gain)
  breath.start()
  wind.start()
  ctx.onstatechange = () =>
    (document.querySelector('#sound').textContent =
      ctx.state === 'running' && !muted ? 'Sound on' : 'Sound off')
  ctx.resume()
  ctx.onstatechange()
}
export function rumble(sec, volume, call = false) {
  if (!ctx || ctx.state !== 'running') return
  const now = ctx.currentTime
  for (let i = 0; i < 4; i++) {
    const osc = ctx.createOscillator(),
      gain = ctx.createGain()
    osc.type = call ? 'triangle' : 'sine'
    osc.frequency.value = call ? [48, 72, 96, 145][i] : [31, 38, 41, 77][i]
    osc.frequency.exponentialRampToValueAtTime(osc.frequency.value * (call ? 0.52 : 1.29), now + sec)
    gain.gain.value = 0
    gain.gain.linearRampToValueAtTime(volume / (i + 1), now + 0.21 * sec)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + sec)
    osc.connect(gain).connect(master)
    osc.start()
    osc.stop(now + sec)
  }
}

// All cues follow scene events so the sound can wait for a poster lock.
export function scatter(duration, low, high, level, from = 0, to = 0) {
  if (!ctx || ctx.state !== 'running') return
  const noise = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter()
  const gain = ctx.createGain(),
    pan = ctx.createStereoPanner(),
    t = ctx.currentTime
  noise.buffer = buffer
  noise.loop = true
  filter.type = 'bandpass'
  filter.Q.value = 0.84
  filter.frequency.setValueAtTime(low, t)
  filter.frequency.exponentialRampToValueAtTime(high, t + duration)
  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.linearRampToValueAtTime(level, t + duration * 0.23)
  gain.gain.linearRampToValueAtTime(level * 0.62, t + duration * 0.56)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
  pan.pan.setValueAtTime(from, t)
  pan.pan.linearRampToValueAtTime(to, t + duration * 0.81)
  noise.connect(filter).connect(gain).connect(pan).connect(master)
  noise.start(t)
  noise.stop(t + duration)
}
export function thoughtCue() {
  if (!ctx || ctx.state !== 'running') return
  for (const [i, pitch] of [345, 475, 605, 740].entries()) {
    const t = ctx.currentTime + i * 0.117
    const osc = ctx.createOscillator(),
      gain = ctx.createGain()
    osc.frequency.setValueAtTime(pitch, t)
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.65, t + 0.158)
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.linearRampToValueAtTime(0.063, t + 0.014)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18)
    osc.connect(gain).connect(master)
    osc.start(t)
    osc.stop(t + 0.18)
  }
}
