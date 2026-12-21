// The outline and the two sets of ink strokes are stable across frames.
let seed = 187
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const think = document.querySelector('#think')
let points = Array.from({ length: 11 }, (_, i) => {
  const a = (i * Math.PI * 2) / 11,
    r = 0.93 + rand() * 0.08
  return [160 + 138 * Math.cos(a) * r, 110 + 84 * Math.sin(a) * r]
})
const path =
  'M' +
  points[0] +
  points
    .slice(1)
    .concat([points[0]])
    .map(([x, y], i) => {
      const r = Math.hypot(x - points[i][0], y - points[i][1]) * (0.54 + 0.09 * rand())
      return `A${r} ${r} 0 0 1 ${x} ${y}`
    })
    .join('') +
  'Z'
function lines() {
  return (
    '<g>' +
    Array.from({ length: 117 }, (_, i) => {
      const a = ((i + rand()) * 360) / 117,
        b = rand() * 0.012
      return `<path transform="rotate(${a})" d="M${0.8 + rand() * 0.32} 0 L1.75 ${b} V-${b} Z"/>`
    }).join('') +
    '</g>'
  )
}
think.innerHTML = `<svg class="rays" viewBox="-1 -1 2 2" preserveAspectRatio="none" fill="#190f05"><g style="animation:none" transform="scale(1.12 1)">${lines()}${lines()}</g></svg>
<div class="cloud"><svg viewBox="0 0 320 220">
<defs><pattern id="dots" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><circle cx="3" cy="3" r="1.35" fill="#b8461b" opacity=".6"/></pattern>
<linearGradient id="fade" x2="80%" y2="80%"><stop offset=".36" stop-color="black"/><stop offset="1" stop-color="white"/></linearGradient>
<mask id="tint"><rect width="320" height="220" fill="url(#fade)"/></mask>
<path id="outline" d="${path}"/></defs>
<use href="#outline" x="9" y="10" fill="#b8461b"/><use href="#outline" fill="#fbf1dc"/><use href="#outline" fill="url(#dots)" mask="url(#tint)"/>
<use href="#outline" fill="none" stroke="#140a04" stroke-width="5"/><use href="#outline" x="-3" y="3" fill="none" stroke="#140a04" stroke-width="1.6"/></svg>
<div class="words">Karm karo, Vardaan<b>Fal ki chinta mat karo!</b></div><span class="sfx">ゴゴゴ</span></div>`
const dots = [12, 20, 31].map((d, i) => {
  const e = document.createElement('div')
  e.className = 'dot'
  e.style.cssText = `width:${d}px;height:${d}px;animation-delay:${i * 0.12}s`
  think.append(e)
  return e
})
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
    h = w * 0.6875
  const cx = Math.min(W - w * 0.58, x + (vertical ? 0.09 : 0.304) * W),
    cy = vertical ? H * 0.112 + h * 0.5 : Math.max(H * 0.135 + h * 0.5, y - h * 0.83)
  Object.assign(think.querySelector('.cloud').style, {
    left: cx - w / 2 + 'px',
    top: cy - h / 2 + 'px',
    width: w + 'px',
  })
  dots.forEach((e, i) => {
    const k = vertical ? 0.311 + i * 0.093 : 0.348 + i * 0.085
    const size = [0.035, 0.052, 0.073][i] * w
    e.style.width = e.style.height = size + 'px'
    e.style.left = x + (cx - x) * k - e.offsetWidth / 2 + 'px'
    e.style.top = y + (cy - y) * k - e.offsetHeight / 2 + 'px'
  })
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
