// A small, real sand bed. Every cell holds a height; sand is pushed up, drained away and dropped back,
// and any slope steeper than sand can hold slides downhill until it settles.
import * as T from 'three'

export function sandBed(groundAt, lite) {
  const x0 = -20,
    z0 = -28,
    cell = lite ? 0.14 : 0.092,
    nx = Math.round(25 / cell),
    nz = Math.round(19.5 / cell),
    n = nx * nz
  const base = new Float32Array(n), // the resting dune
    D = new Float32Array(n), // height above or below it
    loose = new Float32Array(n), // 1 = freshly disturbed
    held = new Float32Array(n), // height the hidden body is holding up right now
    grip = new Float32Array(n), // each patch gives way at a slightly different angle
    px = new Uint16Array(n * 2)
  for (let j = 0, k = 0; j < nz; j++)
    for (let i = 0; i < nx; i++, k++) {
      base[k] = groundAt(x0 + i * cell, z0 + j * cell)
      const h = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453
      grip[k] = cell * (0.55 + 0.17 * (h - Math.floor(h))) // about 29 to 36 degrees
    }
  const tex = new T.DataTexture(px, nx, nz, T.RGFormat, T.HalfFloatType)
  tex.minFilter = tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  const box = new T.Vector4(x0 - cell / 2, z0 - cell / 2, 1 / (nx * cell), 1 / (nz * cell))
  const slides = []
  let awake = false,
    flowing = 0

  function near(x, z, r, fn) {
    const a = Math.max(2, Math.floor((x - r - x0) / cell)),
      b = Math.min(nx - 3, Math.ceil((x + r - x0) / cell)),
      c = Math.max(2, Math.floor((z - r - z0) / cell)),
      d = Math.min(nz - 3, Math.ceil((z + r - z0) / cell))
    for (let j = c; j <= d; j++)
      for (let i = a; i <= b; i++) {
        const dx = x0 + i * cell - x,
          dz = z0 + j * cell - z,
          q = dx * dx + dz * dz
        if (q < r * r) fn(j * nx + i, Math.sqrt(q), dx, dz)
      }
  }
  // Something solid moving under the surface between two points.
  function lift(ax, az, bx, bz, size) {
    if (size < 0.02) return
    const mx = (ax + bx) / 2,
      mz = (az + bz) / 2,
      vx = bx - ax,
      vz = bz - az,
      len = vx * vx + vz * vz + 1e-6
    // melt the bulge away at the far edge of the bed
    const edge = T.MathUtils.smoothstep(mx, x0 + 0.4, x0 + 4)
    near(mx, mz, size * 2.5 + 0.3, (k, _, dx, dz) => {
      const t = Math.min(1, Math.max(0, ((dx + mx - ax) * vx + (dz + mz - az) * vz) / len)),
        ex = dx + mx - ax - vx * t,
        ez = dz + mz - az - vz * t,
        h = size * edge * Math.exp((-0.72 * (ex * ex + ez * ez)) / (size * size))
      if (h > held[k]) held[k] = h
    })
    awake = true
  }
  // The body lying in the sand: presses a groove and shoulders the sand to both sides.
  function press(x, z, r, depth, amount) {
    near(x, z, r * 2, (k, d) => {
      const e = d / r,
        want = -depth * Math.exp(-1.35 * e * e) + depth * 0.62 * Math.exp(-7 * (e - 1.3) ** 2)
      D[k] += (want - D[k]) * amount * Math.exp(-0.5 * e * e)
      loose[k] = Math.min(1, loose[k] + amount)
    })
  }
  // Sand falling away into a hole.
  function drain(x, z, r, depth, amount) {
    near(x, z, r, (k, d) => {
      const want = -depth * (1 - (d / r) ** 4)
      if (D[k] > want) D[k] += (want - D[k]) * amount
      loose[k] = 1
    })
    awake = true
  }
  function add(x, z, volume) {
    const i = Math.round((x - x0) / cell),
      j = Math.round((z - z0) / cell)
    if (i < 3 || j < 3 || i > nx - 4 || j > nz - 4) return
    const k = j * nx + i
    D[k] += volume / (cell * cell)
    loose[k] = Math.min(1, loose[k] + 0.12)
  }
  function at(x, z) {
    const u = (x - x0) / cell,
      v = (z - z0) / cell
    if (u < 1 || v < 1 || u > nx - 3 || v > nz - 3) return 0
    const i = u | 0,
      j = v | 0,
      f = u - i,
      g = v - j,
      k = j * nx + i
    return (D[k] * (1 - f) + D[k + 1] * f) * (1 - g) + (D[k + nx] * (1 - f) + D[k + nx + 1] * f) * g
  }
  function pair(a, b, reach) {
    if (loose[a] < 0.03 && loose[b] < 0.03) return
    const diff = base[a] + D[a] - base[b] - D[b],
      hold = grip[a] * reach,
      over = Math.abs(diff) - hold
    if (over <= 0) return
    const m = over * 0.23,
      from = diff > 0 ? a : b,
      to = diff > 0 ? b : a
    D[from] -= m
    D[to] += m
    loose[to] = Math.max(loose[to], Math.min(1, loose[from] * 0.97))
    flowing += m
    if (m > cell * 0.05 && slides.length < 40 && Math.random() < 0.02)
      slides.push(x0 + (to % nx) * cell, z0 + ((to / nx) | 0) * cell)
  }
  function step(dt, settle) {
    slides.length = 0
    flowing = 0
    if (!awake) return
    const up = 1 - Math.exp(-dt * 15),
      fade = Math.exp(-dt * 0.035)
    for (let k = 0; k < n; k++) {
      const h = held[k]
      if (h > 0.004 && h > D[k]) {
        loose[k] = Math.min(1, loose[k] + (h - D[k]) * 5)
        D[k] += (h - D[k]) * up
      } else if (loose[k] > 0.002) {
        // unsupported sand slumps, leaving a shallow scar
        D[k] += (h - 0.09 * loose[k] - D[k]) * Math.min(1, dt * settle * loose[k])
        loose[k] *= fade
      }
      held[k] = 0
    }
    // alternate the sweep so slides never favour one direction
    for (let pass = 0; pass < 3; pass++)
      for (let j = 2; j < nz - 2; j++) {
        const row = (pass & 1 ? nz - 1 - j : j) * nx
        for (let i = 2; i < nx - 2; i++) {
          const k = row + (pass & 1 ? nx - 1 - i : i)
          if (loose[k] < 0.03) continue
          pair(k, k + 1, 1)
          pair(k, k - 1, 1)
          pair(k, k + nx, 1)
          pair(k, k - nx, 1)
          pair(k, k + nx + (pass & 1 ? 1 : -1), 1.414)
        }
      }
    for (let k = 0; k < n; k++) {
      px[k * 2] = T.DataUtils.toHalfFloat(D[k])
      px[k * 2 + 1] = T.DataUtils.toHalfFloat(loose[k])
    }
    tex.needsUpdate = true
  }
  return { tex, box, lift, press, drain, add, at, step, slides, flow: () => flowing, dispose: () => tex.dispose() }
}
