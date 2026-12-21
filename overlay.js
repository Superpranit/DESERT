// A clean ink-on-white comic balloon. The tail is redrawn each frame so it always points at the worm.
const think = document.querySelector('#think')
think.innerHTML = `<div class="cloud"><svg viewBox="0 0 320 200" aria-hidden="true"><path class="ink"/><path class="paper"/></svg>
<div class="words"><span>Karm karo,</span><span><i>Vardaan.</i></span><span>Fal ki chinta</span><span>mat karo!</span></div></div>`
const ink = think.querySelector('.ink'),
  paper = think.querySelector('.paper')
// Slightly squared oval, a touch uneven like a hand-drawn balloon.
function balloon(tx, ty, grow) {
  const cx = 160,
    cy = 100,
    aim = Math.atan2((ty - cy) / 88, (tx - cx) / 152),
    half = 0.075 + grow * 0.004,
    at = (a) => {
      const c = Math.cos(a),
        s = Math.sin(a),
        e = 2 / 2.35,
        wob = 1 + 0.008 * Math.sin(a * 3 + 1)
      return [
        cx + (152 + grow) * wob * Math.sign(c) * Math.abs(c) ** e,
        cy + (88 + grow) * wob * Math.sign(s) * Math.abs(s) ** e,
      ]
    }
  let d = ''
  for (let i = 0; i <= 90; i++) {
    const a = aim + half + ((Math.PI * 2 - half * 2) * i) / 90
    d += (i ? 'L' : 'M') + at(a).map((n) => n.toFixed(2)).join(' ')
  }
  // both sides of the tail bend the same way and meet in a sharp point
  const [ax, ay] = at(aim - half),
    [bx, by] = at(aim + half),
    len = Math.hypot(tx - cx, ty - cy) || 1,
    ux = (tx - cx) / len,
    uy = (ty - cy) / len,
    px = tx + ux * grow * 3.2,
    py = ty + uy * grow * 3.2,
    bend = 7,
    q = (x, y) => `${((x + px) / 2 - uy * bend).toFixed(2)} ${((y + py) / 2 + ux * bend).toFixed(2)}`
  return d + `Q${q(ax, ay)} ${px.toFixed(2)} ${py.toFixed(2)}Q${q(bx, by)} ${bx.toFixed(2)} ${by.toFixed(2)}Z`
}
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
  // stop the tail just short of the worm's lip
  const k = vertical ? 0.3 : 0.34,
    tx = ((x + (cx - x) * k - (cx - w / 2)) * 320) / w,
    ty = ((y + (cy - y) * k - (cy - h / 2)) * 320) / w
  ink.setAttribute('d', balloon(tx, ty, 2.1))
  paper.setAttribute('d', balloon(tx, ty, 0))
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
