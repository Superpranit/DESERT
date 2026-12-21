// The desert: dunes, sky, the sand leviathan, flying sand and dust.
// World units: 1 unit = the width of the print (in the story, about 12 m of desert).
// The print sits at z = 0; the desert lies behind it, towards -z. y is up.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const V3 = THREE.Vector3;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const SUN = new V3(-.62, .17, -.77).normalize();        // a low sun ahead, through thick amber haze
const PLANET = new V3(.62, .4, -.68).normalize();             // a vast pale world hanging in the haze
const WIND = new V3(1, 0, -.25).normalize();

/* =====================================================================
   HEIGHTFIELD — made on the CPU so sand, creature and camera agree
   ===================================================================== */
const HN = 512, HSIZE = 160, HCX = 0, HCZ = -45;          // covers x -80…80, z -125…35
function hash(ix, iy){ let n = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263)) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y){
  const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
function fbm(x, y, oct){ let s = 0, a = .5, f = 1; for (let i = 0; i < oct; i++){ s += a * vnoise(x * f, y * f); f *= 2.03; a *= .5; } return s; }
function duneHeight(x, z){
  const warp = (fbm(x * .03 + 5.2, z * .03 + 1.3, 3) - .5) * 5;
  const n = fbm(x * .055 + warp, z * .028 + warp * .3, 3);
  let ridge = 1 - Math.abs(n * 2 - 1); ridge = Math.pow(ridge, 3.0);              // long sweeping dunes, knife-edge crests
  const big = fbm(x * .012 + 9, z * .012 + 3, 3);
  let h = ridge * 2.6 + big * 2.4 - 4.0;
  const near = smooth(1.5, 10, -z);                                              // keep the view from the print open
  return h * near + (-2.25 + (vnoise(x * .25, z * .25) - .5) * .25) * (1 - near);
}
const HEIGHT = new Float32Array(HN * HN);
for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++){
  const x = HCX - HSIZE / 2 + (i + .5) / HN * HSIZE, z = HCZ - HSIZE / 2 + (j + .5) / HN * HSIZE;
  HEIGHT[j * HN + i] = duneHeight(x, z);
}
export function groundAt(x, z){
  const u = (x - (HCX - HSIZE / 2)) / HSIZE * HN - .5, v = (z - (HCZ - HSIZE / 2)) / HSIZE * HN - .5;
  const i = clamp(Math.floor(u), 0, HN - 2), j = clamp(Math.floor(v), 0, HN - 2), fu = clamp(u - i, 0, 1), fv = clamp(v - j, 0, 1);
  const a = HEIGHT[j * HN + i], b = HEIGHT[j * HN + i + 1], c = HEIGHT[(j + 1) * HN + i], d = HEIGHT[(j + 1) * HN + i + 1];
  return a + (b - a) * fu + (c - a) * fv + (a - b - c + d) * fu * fv;
}
const heightTex = (() => {
  const half = new Uint16Array(HN * HN);
  for (let k = 0; k < half.length; k++) half[k] = THREE.DataUtils.toHalfFloat(HEIGHT[k]);
  const t = new THREE.DataTexture(half, HN, HN, THREE.RedFormat, THREE.HalfFloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
  return t;
})();

/* =====================================================================
   SHARED SHADER CODE: sky colour, haze, the heightfield
   ===================================================================== */
const SKY = `
  uniform vec3 uSun, uCam; uniform mat4 uW2L; uniform float uFogK, uFogFar, uExpo;
  vec3 skyCol(vec3 d){
    float y = d.y;
    vec3 c = mix(vec3(1.0, .56, .2), vec3(.9, .43, .14), smoothstep(0.0, .22, y));
    c = mix(c, vec3(.62, .27, .08), smoothstep(.2, .85, y));
    c = mix(c, vec3(.88, .44, .16), smoothstep(0.0, -.25, y));
    float s = max(dot(d, uSun), 0.0);
    c += vec3(1.0, .62, .22) * pow(s, 6.0) * .28 + vec3(1.0, .8, .42) * pow(s, 60.0) * .35;
    return c * uExpo;
  }
  vec3 haze(vec3 col, vec3 wp){
    vec3 v = wp - uCam; float d = length(v);
    float f = 1.0 - exp(-d * uFogK); f = max(f, smoothstep(uFogFar * .5, uFogFar, d));
    vec3 hd = normalize(vec3(v.x, max(v.y, 0.0) * .25 + .02, v.z));
    return mix(col, skyCol(hd) * .93, clamp(f, 0.0, 1.0));
  }`;
const NOISE = `
  float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float n21(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
  float fbm2(vec2 p){ float s = 0.0, a = .5; for (int i = 0; i < 4; i++){ s += a * n21(p); p = p * 2.07 + 3.1; a *= .5; } return s; }`;
const HF = `
  uniform sampler2D uHeight; uniform vec4 uHoles[2]; uniform vec4 uTr[40]; uniform float uTime;
  float trail(vec2 xz){                        // troughs over the body, berms either side, a wake that slowly fills
    float dig = 0.0, heap = 0.0;
    for (int i = 0; i < 40; i++){
      vec4 T = uTr[i]; if (T.w <= 0.0) continue;
      float r = distance(xz, T.xy); if (r > 5.0) continue;
      if (T.z < -1.5){ heap = max(heap, .34 * T.w * exp(-r * r / 2.4)); }
      else if (T.z < 0.0){ dig = min(dig, -.3 * T.w * exp(-r * r / .8)); heap = max(heap, .24 * T.w * exp(-pow((r - 1.25) / .62, 2.0))); }
      else { float f = T.w * exp(-T.z * .08); dig = min(dig, -.18 * f * exp(-r * r / .95)); heap = max(heap, .09 * f * exp(-pow((r - 1.45) / .62, 2.0))); }
    }
    return dig + heap;
  }
  float hgt(vec2 xz){ vec2 uv = (xz - vec2(${(HCX - HSIZE / 2).toFixed(2)}, ${(HCZ - HSIZE / 2).toFixed(2)})) / ${HSIZE.toFixed(2)}; return texture2D(uHeight, uv).r; }
  float holes(vec2 xz){                       // sand heaving before a breach, a crater and rings after it
    float y = 0.0;
    for (int i = 0; i < 2; i++){
      vec4 H = uHoles[i]; if (H.w < .5) continue;
      float r = distance(xz, H.xy), a = H.z;
      if (a < 0.0) y += smoothstep(-3.0, 0.0, a) * .22 * exp(-r * r / 1.6) * (1.0 + .35 * sin(uTime * 37.0 + r * 9.0));
      else {
        y -= .42 * exp(-r * r / 1.3) * min(a * 1.5, 1.0) * exp(-a * .07);
        y += sin(r * 4.5 - a * 6.0) * .07 * exp(-a * .45) * smoothstep(.4, 1.6, r) * exp(-max(r - a * 1.3, 0.0) * 1.4);
      }
    }
    return y;
  }`;

/* =====================================================================
   SAND PARTICLES (CPU) — bursts, streams off the body, the spray
   ===================================================================== */
class Grains {
  constructor(max, parent, U){
    this.max = max; this.n = 0; this.head = 0;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max).fill(1); this.span = new Float32Array(max).fill(1); this.size = new Float32Array(max); this.tone = new Float32Array(max);
    this.col = new Float32Array(max * 3); this.tint = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aLife = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    this.aTint = new THREE.BufferAttribute(this.tint, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos); g.setAttribute('aLife', this.aLife); g.setAttribute('aSize', this.aSize); g.setAttribute('aCol', this.aCol); g.setAttribute('aTint', this.aTint);
    this.mat = new THREE.ShaderMaterial({
      uniforms: U, transparent: true, depthWrite: false,
      vertexShader: `${SKY} uniform float uPx; attribute float aLife, aSize, aTint; attribute vec3 aCol; varying vec3 vC; varying float vA;
        void main(){
          vec4 wp = uW2L * modelMatrix * vec4(position, 1.0); vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float l = aLife;
          vec3 sand = mix(vec3(.62, .3, .1), vec3(1.0, .62, .3), aTint);
          vec3 base = mix(sand, aCol, step(.001, aCol.r + aCol.g + aCol.b));
          vC = haze(base * (.55 + .35 * max(dot(normalize(uCam - wp.xyz), -uSun), 0.0)) * uExpo, wp.xyz);
          vA = smoothstep(0.0, .06, l) * (1.0 - smoothstep(.55, 1.0, l)) * step(l, .999);
          gl_PointSize = clamp(uPx * aSize / -mv.z, 0.0, 48.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `varying vec3 vC; varying float vA;
        void main(){ float r = length(gl_PointCoord - .5) * 2.0; if (r > 1.0) discard; gl_FragColor = vec4(vC, vA * smoothstep(1.0, .35, r) * .9);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 6; parent.add(this.points);
  }
  emit(x, y, z, vx, vy, vz, span, size, col){
    const k = this.head; this.head = (this.head + 1) % this.max;
    this.pos[k * 3] = x; this.pos[k * 3 + 1] = y; this.pos[k * 3 + 2] = z;
    this.vel[k * 3] = vx; this.vel[k * 3 + 1] = vy; this.vel[k * 3 + 2] = vz;
    this.life[k] = 0; this.span[k] = span; this.size[k] = size; this.tint[k] = Math.random();
    if (col){ this.col[k * 3] = col[0]; this.col[k * 3 + 1] = col[1]; this.col[k * 3 + 2] = col[2]; } else this.col[k * 3] = this.col[k * 3 + 1] = this.col[k * 3 + 2] = 0;
  }
  update(dt, ground){
    const L = this.aLife.array;
    for (let k = 0; k < this.max; k++){
      if (this.life[k] >= 1){ L[k] = 1; continue; }
      this.life[k] += dt / this.span[k];
      const i = k * 3;
      this.vel[i + 1] -= 2.6 * dt;                                       // gravity (slowed, it is a big world)
      const drag = Math.pow(.55, dt);
      this.vel[i] = this.vel[i] * drag + WIND.x * .35 * dt; this.vel[i + 2] = this.vel[i + 2] * drag + WIND.z * .35 * dt; this.vel[i + 1] *= Math.pow(.8, dt);
      this.pos[i] += this.vel[i] * dt; this.pos[i + 1] += this.vel[i + 1] * dt; this.pos[i + 2] += this.vel[i + 2] * dt;
      if (ground && this.pos[i + 1] < ground(this.pos[i], this.pos[i + 2]) - .02 && this.vel[i + 1] < 0) this.life[k] = Math.max(this.life[k], .985);
      L[k] = this.life[k];
    }
    this.aPos.needsUpdate = this.aLife.needsUpdate = this.aSize.needsUpdate = this.aCol.needsUpdate = this.aTint.needsUpdate = true;
  }
}

/* dust clouds: soft sprites that billow, drift and fade */
function smokeTexture(){
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  for (let i = 0; i < 22; i++){
    const x = 34 + Math.random() * 60, y = 34 + Math.random() * 60, r = 18 + Math.random() * 30;
    const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.2)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
class Dust {
  constructor(max, parent){
    this.list = []; const tex = smokeTexture();
    for (let i = 0; i < max; i++){
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xe0b27a, transparent: true, depthWrite: false, opacity: 0, fog: false }));
      m.renderOrder = 7; m.visible = false; parent.add(m); this.list.push({ m, life: 1, span: 1, v: new V3(), s0: 1, grow: 1, a: .5, spin: 0 });
    }
    this.k = 0;
  }
  puff(p, v, size, span, a = .55){
    const d = this.list[this.k]; this.k = (this.k + 1) % this.list.length;
    d.m.position.copy(p); d.v.copy(v); d.life = 0; d.span = span; d.s0 = size; d.grow = 1.8 + Math.random() * 1.4; d.a = a; d.spin = (Math.random() - .5) * .3;
    d.m.material.rotation = Math.random() * 6.28; d.m.visible = true;
  }
  update(dt, light){
    for (const d of this.list){
      if (d.life >= 1){ d.m.visible = false; continue; }
      d.life += dt / d.span;
      d.v.multiplyScalar(Math.pow(.6, dt)); d.v.addScaledVector(WIND, .25 * dt); d.v.y += .05 * dt;
      d.m.position.addScaledVector(d.v, dt);
      d.m.scale.setScalar(d.s0 * (1 + d.grow * Math.sqrt(d.life)));
      d.m.material.rotation += d.spin * dt;
      d.m.material.opacity = d.a * Math.sin(Math.min(d.life, 1) * Math.PI) ** .7;
      d.m.material.color.setRGB(.86 * light, .5 * light, .22 * light);
    }
  }
}

/* =====================================================================
   THE SAND LEVIATHAN — a long, whale-like body swept along a moving spine
   ===================================================================== */
const NR = 88, NS = 30, LEN = 7.4, RAD = .62;
function radiusAt(s){
  const head = Math.pow(clamp(s / .15, 0, 1), .42);
  const tail = s < .3 ? 1 : 1 - Math.pow((s - .3) / .7, 1.55) * .9;
  return RAD * head * tail * (s < .002 ? .2 : 1);
}
function buildLeviathan(U){
  const nv = NR * NS;
  const pos = new Float32Array(nv * 3), col = new Float32Array(nv * 3), st = new Float32Array(nv * 2);
  const idx = [];
  for (let i = 0; i < NR - 1; i++) for (let j = 0; j < NS; j++){
    const a = i * NS + j, b = i * NS + (j + 1) % NS, c = (i + 1) * NS + j, d = (i + 1) * NS + (j + 1) % NS;
    idx.push(a, c, b, b, c, d);
  }
  // hide: dark weathered skin, pale grooved belly, darker plates along the spine
  for (let i = 0; i < NR; i++){
    const s = i / (NR - 1);
    for (let j = 0; j < NS; j++){
      const th = j / NS * Math.PI * 2, k = (i * NS + j) * 3;
      const up = Math.sin(th);                                     // +1 = back, -1 = belly
      const mott = vnoise(s * 40, j * .9) * .6 + vnoise(s * 120, j * 3) * .4;
      let r = .13 + .08 * mott, g = .11 + .065 * mott, b = .1 + .05 * mott;
      const belly = smooth(-.2, -.75, up);
      const groove = .5 + .5 * Math.cos(th * 22);
      r += belly * (.34 + groove * .06); g += belly * (.28 + groove * .05); b += belly * (.22 + groove * .04);
      if (s < .14 && Math.abs(up) < .22 && Math.abs(Math.cos(th)) > .9) { r *= .45; g *= .45; b *= .45; }   // the long seam of the jaw
      col[k] = r; col[k + 1] = g; col[k + 2] = b;
      st[(i * NS + j) * 2] = s; st[(i * NS + j) * 2 + 1] = j / NS;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSt', new THREE.BufferAttribute(st, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({
    uniforms: U, vertexColors: true,
    vertexShader: `uniform mat4 uW2L; attribute vec2 aSt; varying vec3 vN, vW, vC; varying vec2 vSt;
      void main(){ vSt = aSt; vC = color; vN = normalize(mat3(uW2L) * mat3(modelMatrix) * normal); vec4 wp = modelMatrix * vec4(position, 1.0); vW = (uW2L * wp).xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `${SKY} ${NOISE} uniform float uDust; varying vec3 vN, vW, vC; varying vec2 vSt;
      void main(){
        vec3 n = normalize(vN), v = normalize(uCam - vW);
        // weathered hide: scales and scars
        float sc = n21(vSt * vec2(140.0, 46.0)); float scar = smoothstep(.62, .7, fbm2(vSt * vec2(30.0, 9.0)));
        vec3 base = vC * (.8 + .4 * sc) * (1.0 - scar * .35);
        // sand caked on its back, thicker where the body faces up
        float caked = smoothstep(.15, .7, n.y + (fbm2(vSt * vec2(60.0, 18.0)) - .5) * .8) * uDust * (vSt.x > 1.5 ? .2 : 1.0);
        base = mix(base, vec3(.62, .43, .27), caked * .85);
        float dif = max(dot(n, uSun), 0.0);
        float amb = .28 + .22 * n.y;
        float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0) * (.4 + .9 * max(dot(-v, uSun), 0.0));
        float spec = pow(max(dot(reflect(-uSun, n), v), 0.0), 24.0) * .18 * (1.0 - caked);
        vec3 c = base * (vec3(1.0, .82, .6) * dif * 1.55 + vec3(.5, .55, .7) * amb) + vec3(1.0, .78, .5) * (rim * .55 + spec);
        gl_FragColor = vec4(haze(c * uExpo, vW), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const body = new THREE.Mesh(g, mat); body.frustumCulled = false;
  // flippers and the horizontal tail fluke share the hide shader
  const finGeo = (w, l, t) => { const s = new THREE.SphereGeometry(1, 20, 10); s.scale(l, t, w); s.translate(l * .9, 0, 0);
    const c = new Float32Array(s.attributes.position.count * 3).fill(.11); s.setAttribute('color', new THREE.BufferAttribute(c, 3));
    s.setAttribute('aSt', new THREE.BufferAttribute(new Float32Array(s.attributes.position.count * 2).fill(2), 2)); return s; };
  const finL = new THREE.Mesh(finGeo(.28, 1.15, .06), mat), finR = new THREE.Mesh(finGeo(.28, 1.15, .06), mat);
  const flukeGeo = (() => {
    const shp = new THREE.Shape(); shp.moveTo(0, 0); shp.bezierCurveTo(.3, .5, .9, 1.3, 1.1, 1.55); shp.bezierCurveTo(.7, 1.2, .55, .5, .2, 0); shp.bezierCurveTo(.55, -.5, .7, -1.2, 1.1, -1.55); shp.bezierCurveTo(.9, -1.3, .3, -.5, 0, 0);
    const e = new THREE.ExtrudeGeometry(shp, { depth: .07, bevelEnabled: true, bevelThickness: .03, bevelSize: .03, bevelSegments: 2, curveSegments: 14 });
    e.translate(0, 0, -.035); e.rotateX(Math.PI / 2);
    const c = new Float32Array(e.attributes.position.count * 3).fill(.15); e.setAttribute('color', new THREE.BufferAttribute(c, 3));
    e.setAttribute('aSt', new THREE.BufferAttribute(new Float32Array(e.attributes.position.count * 2).fill(2), 2)); e.computeVertexNormals(); return e;
  })();
  const fluke = new THREE.Mesh(flukeGeo, mat);
  // eyes: small, deep and wet, catching the sun
  const eyeMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: `uniform mat4 uW2L; varying vec3 vN, vW; void main(){ vN = normalize(mat3(uW2L) * mat3(modelMatrix) * normal); vec4 wp = modelMatrix * vec4(position, 1.0); vW = (uW2L * wp).xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `${SKY} varying vec3 vN, vW; void main(){ vec3 n = normalize(vN), v = normalize(uCam - vW); float sp = pow(max(dot(reflect(-uSun, n), v), 0.0), 60.0);
      vec3 c = vec3(.05, .03, .02) + vec3(.9, .45, .1) * pow(1.0 - max(dot(n, v), 0.0), 2.0) * .5 + vec3(1.0, .9, .7) * sp * 2.0; gl_FragColor = vec4(haze(c * uExpo, vW), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(.05, 16, 10), eyeMat), eyeR = eyeL.clone();
  const grp = new THREE.Group(); grp.add(body, finL, finR, fluke, eyeL, eyeR);
  [finL, finR, fluke].forEach((m) => { m.frustumCulled = false; });
  return { grp, body, g, pos, finL, finR, fluke, eyeL, eyeR };
}

/* =====================================================================
   THE SANDWORM MODEL (sandworm.glb) — a straight body, bent along the path in the shader
   The model lies along z, maw at +z. Each vertex finds its place on the moving spine.
   ===================================================================== */
const WS = 40;                                     // spine samples sent to the shader
let wormGLTF = null;
export function loadWorm(url){
  if (!wormGLTF){
    const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder);
    // hosts that refuse .glb files can serve the same bytes as base64 text beside it (sandworm.txt)
    wormGLTF = l.loadAsync(url).catch(async () => {
      const r = await fetch(url.replace(/\.glb$/, '.txt')); if (!r.ok) throw new Error('no sandworm model');
      const b = atob((await r.text()).trim()), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
      return l.parseAsync(u.buffer, '');
    });
  }
  return wormGLTF;
}
const WORM_VS = `
  uniform mat4 uDQ; uniform vec3 uSP[${WS}], uSN[${WS}], uSB[${WS}]; uniform float uZ0, uZ1, uScale;
  varying vec3 vL, vNrm, vC; varying vec2 vUv;
  void main(){
    vec3 m = (uDQ * vec4(position, 1.0)).xyz;
    vec3 n = normalize(mat3(uDQ) * normal);
    float s = clamp((uZ1 - m.z) / (uZ1 - uZ0), 0.0, 1.0) * ${(WS - 1).toFixed(1)};
    int i = min(int(floor(s)), ${WS - 2}); float t = s - float(i);
    vec3 P = mix(uSP[i], uSP[i + 1], t), N = normalize(mix(uSN[i], uSN[i + 1], t)), B = normalize(mix(uSB[i], uSB[i + 1], t));
    vec3 T = normalize(cross(B, N));
    vec3 lp = P + (B * m.x + N * m.y) * uScale;
    vL = lp; vNrm = normalize(B * n.x + N * n.y + T * n.z); vUv = uv;
  #ifdef USE_COLOR
    vC = color.rgb;
  #else
    vC = vec3(1.0);
  #endif
    gl_Position = projectionMatrix * modelViewMatrix * vec4(lp, 1.0);
  }`;
const WORM_FS = (SKYC, NOISEC) => `${SKYC} ${NOISEC}
  uniform sampler2D uMap, uNMap; uniform float uHasMap, uDust; uniform vec3 uTint;
  varying vec3 vL, vNrm, vC; varying vec2 vUv;
  void main(){
    vec3 n = normalize(vNrm); if (!gl_FrontFacing) n = -n;
    vec3 base = vC * uTint;
    if (uHasMap > .5){
      base *= texture2D(uMap, vUv).rgb;
      vec3 q0 = dFdx(vL), q1 = dFdy(vL); vec2 s0 = dFdx(vUv), s1 = dFdy(vUv);
      vec3 q1p = cross(q1, n), q0p = cross(n, q0);
      vec3 T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y;
      float det = max(dot(T, T), dot(B, B)), sc = det == 0.0 ? 0.0 : inversesqrt(det);
      vec3 mn = texture2D(uNMap, vUv).xyz * 2.0 - 1.0; mn.xy *= .86;
      n = normalize(T * (mn.x * sc) + B * (mn.y * sc) + n * mn.z);
    }
    vec3 v = normalize(uCam - vL);
    float caked = smoothstep(.35, .85, n.y + (fbm2(vL.xz * 3.0) - .5) * .6) * uDust;          // fresh sand on its back
    base = mix(base * vec3(.95, .72, .52), vec3(.74, .4, .16), caked * .4);
    float dif = max(dot(n, uSun), 0.0);
    float amb = .3 + .22 * n.y;
    float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0) * (.35 + .9 * max(dot(-v, uSun), 0.0));
    float spec = pow(max(dot(reflect(-uSun, n), v), 0.0), 18.0) * .12;
    vec3 c = base * (vec3(1.0, .74, .42) * dif * 1.6 + vec3(.62, .36, .18) * amb) + vec3(1.0, .66, .32) * (rim * .5 + spec);
    gl_FragColor = vec4(haze(c * uExpo, vL), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/* =====================================================================
   THE WORLD
   ===================================================================== */
export function buildDesert(parent, opts = {}){
  const root = new THREE.Group(); parent.add(root);
  const U = {
    uSun: { value: SUN.clone() }, uFogK: { value: .02 }, uFogFar: { value: 82 }, uExpo: { value: 1 }, uTime: { value: 0 },
    uHeight: { value: heightTex }, uHoles: { value: [new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0)] }, uPx: { value: 1 }, uDust: { value: 1 },
    uCam: { value: new V3() }, uW2L: { value: new THREE.Matrix4() }, uPortal: { value: opts.portal ? 1 : 0 }, uTr: { value: Array.from({ length: 40 }, () => new THREE.Vector4(0, 0, 0, 0)) }, uShadow: { value: Array.from({ length: 12 }, () => new THREE.Vector4(0, -99, 0, 0)) }, uReveal: { value: 1 }
  };

  // the print is a window: these invisible walls hide the desert everywhere except through it
  const PH = opts.ph || 4 / 3;
  const occ = new THREE.Group();
  if (opts.portal){
    const om = new THREE.MeshBasicMaterial({ colorWrite: false });
    [[0, PH / 2 + 6, 40, 12], [0, -PH / 2 - 6, 40, 12], [-.5 - 10, 0, 20, PH + .02], [.5 + 10, 0, 20, PH + .02]].forEach(([x, y, w, h]) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), om); m.position.set(x, y, 0); m.renderOrder = -1; occ.add(m);
    });
    root.add(occ);
  }

  // sky
  const sky = new THREE.Mesh(new THREE.SphereGeometry(60, 48, 24), new THREE.ShaderMaterial({
    uniforms: U, side: THREE.BackSide, depthWrite: false,
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * .99999; }`,   // always at the far plane (the phone camera's far plane is short)
    fragmentShader: `${SKY} ${NOISE} uniform float uTime; varying vec3 vD;
      void main(){
        vec3 d = normalize(vD); vec3 c = skyCol(d);
        float s = max(dot(d, uSun), 0.0);
        c += vec3(1.0, .84, .5) * smoothstep(.9986, .999, s) * .9 * uExpo;                   // the sun, a soft disc in the haze
        // the pale world: craters and seas faintly through the dust, its edge lost in haze
        vec3 pl = normalize(vec3(${PLANET.x.toFixed(3)}, ${PLANET.y.toFixed(3)}, ${PLANET.z.toFixed(3)}));
        float pa = acos(clamp(dot(d, pl), -1.0, 1.0)), PR = .34;
        if (pa < PR * 1.05){
          vec3 ax = normalize(cross(pl, vec3(0.0, 1.0, 0.0))), ay = cross(ax, pl);
          vec2 q = vec2(dot(d, ax), dot(d, ay)) / PR;
          float rr = length(q), z = sqrt(max(1.0 - rr * rr, 0.0));
          float tex = fbm2(q * 3.0 + 7.0) * .6 + fbm2(q * 9.0) * .3 + smoothstep(.55, .5, fbm2(q * 2.2 + 3.0)) * .25;
          vec3 world = vec3(1.0, .72, .38) * (.55 + .45 * tex) * (.55 + .45 * z);
          c = mix(c, world * uExpo, smoothstep(1.0, .96, rr) * .32);
        }
        // the sand storm in the air: slow drifting bands of dust
        float dustB = fbm2(vec2(atan(d.x, -d.z) * 3.0 + uTime * .01, d.y * 9.0 - uTime * .004));
        c *= .92 + .14 * dustB;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  sky.renderOrder = 0; sky.frustumCulled = false; root.add(sky);

  // dunes
  const tg = new THREE.PlaneGeometry(HSIZE, HSIZE, opts.lite ? 280 : 440, opts.lite ? 280 : 440); tg.rotateX(-Math.PI / 2); tg.translate(HCX, 0, HCZ);
  const terrain = new THREE.Mesh(tg, new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: `${HF} varying vec3 vW; varying float vTr;
      void main(){ vec3 p = position; float tr = trail(p.xz); p.y = hgt(p.xz) + holes(p.xz) + tr; vTr = clamp(abs(tr) * 9.0, 0.0, 1.0); vW = p; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `${SKY} ${NOISE} ${HF} uniform vec4 uShadow[12]; uniform float uPortal; varying vec3 vW; varying float vTr;
      void main(){
        if (uPortal > .5 && vW.z > -.01) discard;
        vec2 xz = vW.xz; float e = .32;
        vec3 n = normalize(vec3(hgt(xz - vec2(e, 0.0)) - hgt(xz + vec2(e, 0.0)), 2.0 * e, hgt(xz - vec2(0.0, e)) - hgt(xz + vec2(0.0, e))));
        if (vTr > .005){                                                   // where the sand was pushed aside: its own smooth slope
          float e2 = .14, t0 = trail(xz);
          vec3 nt = normalize(vec3(-(trail(xz + vec2(e2, 0.0)) - t0) / e2, 1.0, -(trail(xz + vec2(0.0, e2)) - t0) / e2));
          n = normalize(vec3(n.x / max(n.y, .2) + nt.x / nt.y, 1.0, n.z / max(n.y, .2) + nt.z / nt.y));
        }
        float dist = length(vW - uCam);
        // wind ripples across the sand, fading with distance
        float rw = smoothstep(7.0, .5, dist) * .4;
        vec2 rp = xz * vec2(34.0, 8.0) + vec2(fbm2(xz * 2.5) * 6.0, 0.0);
        float rip = sin(rp.x + rp.y * .3);
        n = normalize(n + vec3(cos(rp.x) * .16, 0.0, sin(rp.y) * .03) * rw);
        float tone = fbm2(xz * .35);
        vec3 sand = mix(vec3(.8, .4, .14), vec3(1.0, .6, .25), tone);
        sand *= 1.0 - .05 * rip * rw;
        float dif = max(dot(n, uSun), 0.0);
        // the leviathan's shadow, cast along the low sun
        float sh = 1.0;
        for (int i = 0; i < 12; i++){
          vec4 S = uShadow[i]; if (S.w <= 0.0) continue;
          float t = dot(S.xyz - vW, uSun); if (t < 0.0) continue;
          float d = length(S.xyz - (vW + uSun * t));
          sh = min(sh, mix(1.0, .25, smoothstep(S.w * 1.25, S.w * .55, d)));
        }
        vec3 c = sand * (vec3(1.0, .74, .42) * pow(dif, .75) * 1.9 * sh + vec3(.34, .15, .06) * (.3 + .2 * n.y));
        // glints of quartz in the sun
        float g = h21(floor(xz * 60.0)); vec3 v = normalize(uCam - vW);
        c += vec3(1.0, .7, .35) * step(.993, g) * pow(max(dot(reflect(-uSun, n), v), 0.0), 8.0) * .6 * smoothstep(6.0, 1.0, dist) * sh;
        gl_FragColor = vec4(haze(c * uExpo, vW), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  terrain.frustumCulled = false; terrain.renderOrder = 1; root.add(terrain);

  // sand blowing low across the dunes (GPU only)
  const WN = opts.lite ? 2200 : 4200, ws = new Float32Array(WN * 3);
  for (let i = 0; i < WN; i++){ ws[i * 3] = Math.random(); ws[i * 3 + 1] = Math.random(); ws[i * 3 + 2] = Math.random(); }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(ws, 3));
  const blow = new THREE.Points(wg, new THREE.ShaderMaterial({
    uniforms: { ...U, uCenter: { value: new V3(0, 0, -8) } }, transparent: true, depthWrite: false,
    vertexShader: `${HF} ${SKY} uniform vec3 uCenter; uniform float uPx; varying float vA; varying vec3 vC;
      void main(){
        vec3 s = position; float sp = 1.2 + s.z * 1.6;
        vec2 xz = uCenter.xz + (s.xy - .5) * vec2(36.0, 30.0);
        xz.x = uCenter.x - 18.0 + mod(xz.x - uCenter.x + 18.0 + uTime * sp, 36.0);
        xz.y += sin(uTime * .7 + s.x * 30.0) * .3;
        float y = hgt(xz) + .04 + s.z * .25 + abs(sin(uTime * 2.0 + s.y * 40.0)) * .08 * s.z;
        vec4 wp = vec4(xz.x, y, xz.y, 1.0);
        vec4 mv = modelViewMatrix * wp; vA = .35 * (1.0 - s.z * .5) * smoothstep(0.0, 2.0, abs(mod(xz.x - uCenter.x + 18.0, 36.0) - 18.0) * -1.0 + 18.0);
        vC = haze(vec3(1.0, .64, .3) * uExpo, wp.xyz);
        gl_PointSize = clamp(uPx * .018 / -mv.z, 0.0, 6.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying float vA; varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.0; if (r > 1.0) discard; gl_FragColor = vec4(vC, vA * (1.0 - r));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  }));
  blow.frustumCulled = false; blow.renderOrder = 5; root.add(blow);

  const grains = new Grains(opts.lite ? 5000 : 9000, root, U);
  const dust = new Dust(opts.lite ? 60 : 110, root);
  const L = buildLeviathan(U); root.add(L.grp); L.grp.visible = false;

  // the sandworm model, when it has loaded: same uniforms, its own spine
  let W = null;
  const wormU = { uSP: { value: Array.from({ length: WS }, () => new V3()) }, uSN: { value: Array.from({ length: WS }, () => new V3(0, 1, 0)) }, uSB: { value: Array.from({ length: WS }, () => new V3(1, 0, 0)) } };
  const ready = opts.worm ? loadWorm(opts.worm).then((g) => {
    const grp = new THREE.Group(); let z0 = Infinity, z1 = -Infinity, rMax = 0;
    g.scene.updateMatrixWorld(true);
    const parts = [];
    g.scene.traverse((o) => { if (o.isMesh) parts.push(o); });
    const box = new THREE.Box3();
    parts.forEach((o) => { box.setFromBufferAttribute(o.geometry.attributes.position).applyMatrix4(o.matrixWorld); z0 = Math.min(z0, box.min.z); z1 = Math.max(z1, box.max.z); rMax = Math.max(rMax, -box.min.x, box.max.x); });
    const scale = .78 / Math.max(.8, rMax * .85);                         // a body about 18 m thick
    parts.forEach((o) => {
      const src = o.material, hasMap = !!(src.map);
      const m = new THREE.ShaderMaterial({
        uniforms: { ...U, ...wormU, uDQ: { value: o.matrixWorld.clone() }, uZ0: { value: z0 }, uZ1: { value: z1 }, uScale: { value: scale },
          uMap: { value: src.map || null }, uNMap: { value: src.normalMap || null }, uHasMap: { value: hasMap ? 1 : 0 }, uDust: { value: hasMap ? 1 : 0 },
          uTint: { value: src.color ? src.color.clone() : new THREE.Color(1, 1, 1) } },
        vertexShader: WORM_VS, fragmentShader: WORM_FS(SKY, NOISE), vertexColors: !!o.geometry.attributes.color, side: THREE.DoubleSide
      });
      const mesh = new THREE.Mesh(o.geometry, m); mesh.frustumCulled = false; mesh.renderOrder = 2; grp.add(mesh);
    });
    grp.visible = false; root.add(grp);
    W = { grp, len: (z1 - z0) * scale, rad: (s) => .78 * (s > .85 ? 1 - (s - .85) / .15 * .4 : 1) };
    return true;
  }).catch((e) => { console.warn('sandworm.glb did not load; using the built-in creature', e); return false; }) : Promise.resolve(false);


  /* --- the run: it swims just under the surface like a crocodile, back and head breaking the sand --- */
  const B = { on: false, t0: 0, E: new V3(), dir: new V3(1, 0, 0), side: new V3(0, 0, 1), span: 18, speed: 2.6, path: [], cum: [], total: 0, emerged: false, dived: false, wakeD: 0 };
  function planRun(E, dir, span, straightEnd = false){
    B.E.copy(E); B.dir.copy(dir).setY(0).normalize(); B.side.set(-B.dir.z, 0, B.dir.x); B.span = span;
    const len = W ? W.len : LEN, amp = .55 + Math.random() * .45, wl = 9 + Math.random() * 4, ph = Math.random() * 6.28;
    B.path = []; B.cum = [];
    const x1 = span + len + 10, steps = 640;
    let acc = 0, prev = null;
    for (let i = 0; i <= steps; i++){
      const x = x1 * i / steps;
      const lat = amp * Math.sin(x / wl * 6.2832 + ph) * Math.min(1, x / 5) * (straightEnd ? 1 - smooth(span - 9, span - 1, x) : 1);   // a slow S, like a swimming tail
      const p = B.E.clone().addScaledVector(B.dir, x).addScaledVector(B.side, lat); p.y = groundAt(p.x, p.z);
      if (prev) acc += p.distanceTo(prev);
      B.path.push(p); B.cum.push(acc); prev = p;
    }
    B.total = acc; B.stopD = B.cum[Math.round(steps * span / x1)];
  }
  function pathAt(d, out){
    if (d <= 0){ return out.copy(B.path[0]).addScaledVector(tmpA.copy(B.path[1]).sub(B.path[0]).normalize(), d); }
    let lo = 0, hi = B.cum.length - 1;
    if (d >= B.cum[hi]) return out.copy(B.path[hi]);
    while (hi - lo > 1){ const m = (lo + hi) >> 1; if (B.cum[m] < d) lo = m; else hi = m; }
    const f = (d - B.cum[lo]) / (B.cum[hi] - B.cum[lo]);
    return out.copy(B.path[lo]).lerp(B.path[hi], f);
  }
  const tmpA = new V3(), tmpB = new V3(), tmpC = new V3(), up = new V3(0, 1, 0);
  const spine = Array.from({ length: NR }, () => new V3()), rise = new Float32Array(NR);
  let rumbleCb = null, breachCount = 0;

  // how far up a point of the body is: buried at the start, surfaced while it swims, buried again at the end
  const surfacing = (d) => smooth(0, 3.2, d) * (1 - smooth(B.span, B.span + 3.8, d));
  // the sand it leaves: troughs over the body, berms either side, a wake that slowly fills
  const WAKE = 26, wake = [];
  function updateTrail(t, K){
    const tr = U.uTr.value;
    for (let k = 0; k < 14; k++){
      const T = tr[k];
      if (!B.on){ T.w = 0; continue; }
      const i = Math.round(k * (K - 1) / 13);
      if (B.kind === 'journey') T.set(spine[i].x, spine[i].z, B.hk[k], B.hs[k]);
      else if (B.kind === 'attack') T.set(spine[i].x, spine[i].z, B.hump[k] > 0 ? -2 : -1, B.hump[k] > 0 ? B.hump[k] : rise[i] * (1 - i / K * .4));
      else T.set(spine[i].x, spine[i].z, -1, rise[i] * (1 - i / K * .4));
    }
    for (let k = 0; k < WAKE; k++){
      const T = tr[14 + k], w = wake[k];
      if (!w || t - w.t > 40){ T.w = 0; continue; }
      T.set(w.x, w.z, t - w.t, 1);
    }
  }

  function breach(E, dir, o = {}){
    planRun(E, dir, o.span || 18);
    B.kind = 'swim'; B.on = true; B.t0 = U.uTime.value + (o.lead ?? 1.4); B.speed = o.speed || 2.6; B.emerged = B.dived = false; B.wakeD = 0;
    breachCount++;
    if (rumbleCb) rumbleCb('rumble');
  }
  // the attack: a mound of sand races at you, stops, swells like a bubble, and the head bursts up out of it
  function planJourney(stop, laneBack, fromX, rTurn){
    const laneZ = stop.z - laneBack, C = new V3(stop.x - rTurn, 0, laneZ + rTurn), pts = [];
    for (let x = fromX; x < stop.x - rTurn; x += .1) pts.push(new V3(x, 0, laneZ + Math.sin(x * .35) * .35 * smooth(fromX, fromX + 6, x) * (1 - smooth(stop.x - rTurn - 5, stop.x - rTurn, x))));
    for (let a = -Math.PI / 2; a < 0; a += .02) pts.push(new V3(C.x + Math.cos(a) * rTurn, 0, C.z + Math.sin(a) * rTurn));
    for (let z = laneZ + rTurn; z <= stop.z + 2; z += .1) pts.push(new V3(stop.x, 0, z));
    B.path = []; B.cum = []; let acc = 0, prev = null, stopD = 0, turnD = 0;
    for (const p of pts){
      p.y = groundAt(p.x, p.z);
      if (prev) acc += p.distanceTo(prev);
      if (!turnD && p.x >= stop.x - rTurn - .05) turnD = acc;
      if (!stopD && p.z >= stop.z) stopD = acc;
      B.path.push(p); B.cum.push(acc); prev = p;
    }
    B.total = acc; B.stopD = stopD; B.turnD = turnD; B.appD = turnD + rTurn * 1.57;
  }
  function journey(o = {}){
    const stop = (o.stop || new V3(0, 0, -3.6)).clone();
    planJourney(stop, o.laneBack || 10, o.fromX ?? -16, o.turn || 3);
    B.kind = 'journey'; B.on = true; B.t0 = U.uTime.value + (o.lead ?? .6); B.speed = o.speed || 3.2; B.rear = o.rear || 3.7;
    B.d = 0; B.stopped = false; B.stopAt = null; B.lastT = null; B.ev = {}; B.hk = new Float32Array(14); B.hs = new Float32Array(14);
    B.dirF = new V3(0, 0, 1); B.sideF = new V3(-1, 0, 0); B.side.copy(B.sideF);
    breachCount++;
  }
  function attack(target, dir, o = {}){
    const dist = o.dist || 26, d = new V3().copy(dir).setY(0).normalize();
    planRun(target.clone().addScaledVector(d, -dist), d, dist, true);
    B.kind = 'attack'; B.on = true; B.t0 = U.uTime.value + (o.lead ?? 1.2); B.speed = o.speed || 4.2; B.rear = o.rear || 5;
    B.emerged = B.dived = false; B.wakeD = 0; B.arriveAt = null; B.ev = {}; B.hump = new Float32Array(14);
    breachCount++;
    if (rumbleCb) rumbleCb('rumble');
  }
  const busy = () => B.on;
  const easeBack = (x) => { const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };

  function updateBody(t, dt){
    const T = t - B.t0;
    const K = W ? WS : NR, LENc = W ? W.len : LEN, rad = W ? W.rad : radiusAt;
    updateTrail(t, K);
    if (!B.on){ L.grp.visible = false; if (W) W.grp.visible = false; return; }
    const head = B.kind === 'attack' ? Math.min(T * B.speed, B.stopD) : T * B.speed;
    L.grp.visible = !W && T > -.5; if (W) W.grp.visible = T > -.5;
    if (B.kind === 'journey'){
      const ev = (name, cond) => { if (cond && !B.ev[name]){ B.ev[name] = true; if (rumbleCb) rumbleCb(name); return true; } return false; };
      // the head slides along, slowing gently to a stop just behind the print
      const dtj = Math.min(.25, t - (B.lastT ?? t)); B.lastT = t;            // wall-clock time, so a slow phone keeps the same pace
      if (T > 0 && !B.stopped){ const rem = B.stopD - B.d; B.d = Math.min(B.stopD, B.d + B.speed * clamp(rem / 6, .1, 1) * dtj); if (B.stopD - B.d < .01){ B.stopped = true; B.stopAt = t; } }
      ev('rumble', B.d > B.turnD - 2);
      const ta = B.stopped ? t - B.stopAt : -1;
      const tThink = 3.8, tUnthink = tThink + 4, tLower = tUnthink + .6, tGone = tLower + 4.4;
      // it rises slowly out of the sand, then bends towards you so the maw faces you
      const q = ta < 0 ? 0 : ta < tLower ? smooth(0, 3.4, ta) : 1 - smooth(tLower, tLower + 2.2, ta);
      const sinkF = ta < tLower + 1.6 ? 0 : smooth(tLower + 1.6, tGone - .4, ta);
      const base = pathAt(B.stopD, tmpC.set(0, 0, 0)).clone(), rho = 2 * B.rear / Math.PI, Lq = B.rear * q, fl = B.dirF;
      for (let i = 0; i < K; i++){
        const s = i / (K - 1), u = s * LENc, R = rad(s);
        if (u < Lq){
          const th = (Lq - u) / rho;
          spine[i].copy(base).addScaledVector(up, rho * Math.sin(th) - R * .2).addScaledVector(fl, rho * (1 - Math.cos(th)));
          rise[i] = 1;
        } else {
          const d = B.d - (u - Lq);
          pathAt(d, spine[i]);
          const r = smooth(B.appD + 1, B.stopD, d) * (1 - sinkF);                     // it surfaces as it comes closer
          rise[i] = r;
          spine[i].y += -R * 1.3 + R * .85 * r - sinkF * R * 1.6 + Math.sin(t * 1.6 - s * 8) * R * .03;
        }
      }
      // the bulge in the sand while it is hidden, troughs once it breaks out
      for (let k = 0; k < 14; k++){
        const i = Math.round(k * (K - 1) / 13), r = rise[i];
        if (r < .3 && sinkF < .5){ B.hk[k] = -2; B.hs[k] = (1 - r / .3) * (k < 7 ? 1 - k / 9 : 0) * smooth(0, 2, B.d) * (1 - sinkF); }
        else { B.hk[k] = -1; B.hs[k] = Math.max(r, q * (k < 4 ? 1 : 0)) * (1 - i / K * .4); }
      }
      // sand: thrown off the front of the bulge while it travels, a burst as the head breaks out
      const H0 = spine[0], gyH = groundAt(H0.x, H0.z);
      if (!B.stopped && T > 0){
        const n = Math.round(8 * (opts.lite ? .6 : 1)), fwd = tmpA.copy(spine[0]).sub(spine[2]).setY(0).normalize(), sd = tmpB.set(-fwd.z, 0, fwd.x);
        for (let j = 0; j < n; j++){ const sg = Math.random() < .5 ? -1 : 1; grains.emit(H0.x + sd.x * sg * .6, gyH + .25, H0.z + sd.z * sg * .6, fwd.x * 1.2 + sd.x * sg * (.6 + Math.random()), .7 + Math.random() * 1.3, fwd.z * 1.2 + sd.z * sg * (.6 + Math.random()), 1.2, .012 + Math.random() * .014); }
        if (Math.random() < dt * 3) dust.puff(new V3(H0.x, gyH + .3, H0.z), new V3((Math.random() - .5) * .4, .2 + Math.random() * .3, (Math.random() - .5) * .4), .8 + Math.random() * .6, 6, .28);
      }
      if (ev('emerge', H0.y - rad(0) * .2 > gyH)) burst(H0, .35);
      ev('think', ta >= tThink); ev('unthink', ta >= tUnthink);
      if (ev('dive', ta >= tLower + 1.6)) burst(base, .3);
      if (ta >= tGone){ B.on = false; L.grp.visible = false; if (W) W.grp.visible = false; ev('gone', true); return; }
    }
    let ta = -1, rearQ = 0, bubble = 0;
    if (B.kind === 'attack'){
      if (T * B.speed >= B.stopD && B.arriveAt === null){ B.arriveAt = t; if (rumbleCb) rumbleCb('rumble'); }
      ta = B.arriveAt === null ? -1 : t - B.arriveAt;
      // 0–1.4 s the bubble swells · 1.4–2.6 the head bursts up · holds · 8.6–10.4 lowers · then gone
      rearQ = ta < 1.4 ? 0 : ta < 2.6 ? easeBack((ta - 1.4) / 1.2) : ta < 8.6 ? 1 + Math.sin((ta - 2.6) * 1.7) * .025 : ta < 10.4 ? 1 - smooth(8.6, 10.4, ta) : 0;
      bubble = ta < 0 ? 0 : ta < 1.4 ? smooth(0, 1.4, ta) : Math.max(0, 1 - (ta - 1.4) * 4);
      const base = pathAt(B.stopD, tmpC.set(0, 0, 0)).clone(), fl = B.dir, Lr = B.rear * rearQ;
      for (let i = 0; i < K; i++){
        const s = i / (K - 1), u = s * LENc, R = rad(s);
        if (u < Lr){                                                          // the rearing column, leaning towards you
          const v = Lr - u;
          spine[i].copy(base).addScaledVector(up, v * .9).addScaledVector(fl, v * v / Math.max(B.rear, 1) * .32);
          rise[i] = 1;
        } else {
          pathAt(head - (u - Lr), spine[i]);
          rise[i] = 0;
          spine[i].y += -R * 1.25 + Math.sin(t * 2 - s * 9) * R * .04;       // hidden just under the sand
        }
      }
      // the moving mound: strongest over the head, swelling and trembling when it stops
      for (let k = 0; k < 14; k++){
        const s = k / 13;
        B.hump[k] = rearQ > .05 ? 0 : (s < .45 ? (1 - s / .45) : 0) * (1 + bubble * 1.4 * (1 + .25 * Math.sin(t * 31 + k))) * smooth(0, 3, T * B.speed);
      }
      const ev = (name, cond) => { if (cond && !B.ev[name]){ B.ev[name] = true; if (rumbleCb) rumbleCb(name); return true; } return false; };
      if (ev('emerge', ta >= 1.4)){ burst(base, 1.15); wake.push({ x: base.x, z: base.z, t }); }
      ev('reared', ta >= 2.4); ev('lower', ta >= 8.6);
      if (ev('dive', ta >= 10.2)) burst(base, .35);
      if (ta >= 11.6){ B.on = false; L.grp.visible = false; if (W) W.grp.visible = false; if (rumbleCb) rumbleCb('gone'); return; }
      // sand trickling off the swelling bubble
      if (bubble > 0 && ta < 1.4){ const gy = groundAt(base.x, base.z); for (let q = 0; q < 6 * bubble; q++){ const a = Math.random() * 6.28, r = Math.random() * 1.2; grains.emit(base.x + Math.cos(a) * r, gy + .25 * bubble, base.z + Math.sin(a) * r, Math.cos(a) * .5, .6 + Math.random() * .8, Math.sin(a) * .5, 1.2, .015 + Math.random() * .015); } }
      // the mound throws sand forward as it comes
      if (ta < 0 && T > 0){ const H0 = spine[0], gy = groundAt(H0.x, H0.z); for (let q = 0; q < 10 * (opts.lite ? .6 : 1); q++){ const sg = Math.random() < .5 ? -1 : 1; grains.emit(H0.x + B.side.x * sg * .5, gy + .2, H0.z + B.side.z * sg * .5, fl.x * B.speed * .5 + B.side.x * sg * (.8 + Math.random()), .8 + Math.random() * 1.6, fl.z * B.speed * .5 + B.side.z * sg * (.8 + Math.random()), 1.3, .016 + Math.random() * .016); } }
    }
    for (let i = 0; i < (B.kind === 'swim' ? K : 0); i++){
      const s = i / (K - 1), d = head - s * LENc, R = rad(s);
      pathAt(d, spine[i]);
      rise[i] = surfacing(d);
      const surf = -R * (s < .1 ? -.12 + s * 4.2 : .3);                           // the head rides high, the back breaks the sand
      spine[i].y += -R * 2.8 + (surf + R * 2.8) * rise[i] + Math.sin(t * 1.4 - s * 7) * R * .05 * rise[i];
    }
    if (W){                                                                   // frames along the spine for the shader
      for (let i = 0; i < K; i++){
        const Tn = (i < K - 1 ? tmpA.copy(spine[i]).sub(spine[i + 1]) : tmpA.copy(spine[i - 1]).sub(spine[i])).normalize();
        const sway = Math.sin(T * .8 + i * .25) * .04;
        const Bn = B.kind === 'journey' ? tmpB.crossVectors(up, Tn).addScaledVector(B.sideF, -1e-3).normalize()
          : B.kind === 'attack'                                                // side (for a rearing body: square to the plane it rises in)
          ? tmpB.copy(B.side).multiplyScalar(-1).addScaledVector(Tn, B.side.dot(Tn)).normalize()
          : tmpB.crossVectors(up, Tn).normalize();
        const Nn = tmpC.crossVectors(Tn, Bn).normalize();                     // up, square to the body
        const c = Math.cos(sway), sn = Math.sin(sway);
        wormU.uSP.value[i].copy(spine[i]);
        wormU.uSN.value[i].set(Nn.x * c + Bn.x * sn, Nn.y * c + Bn.y * sn, Nn.z * c + Bn.z * sn);
        wormU.uSB.value[i].set(Bn.x * c - Nn.x * sn, Bn.y * c - Nn.y * sn, Bn.z * c - Nn.z * sn);
      }
    } else {
    // a slow roll and a breathing sway of the whole body
    const pos = L.pos;
    for (let i = 0; i < NR; i++){
      const s = i / (NR - 1), P = spine[i];
      const T1 = (i < NR - 1 ? tmpA.copy(spine[i]).sub(spine[i + 1]) : tmpA.copy(spine[i - 1]).sub(spine[i])).normalize();
      const Bn = tmpB.crossVectors(T1, up).normalize();
      const N = tmpC.crossVectors(Bn, T1).normalize();
      const roll = B.roll * Math.sin(s * 2 + T * .5);
      const cr = Math.cos(roll), sr = Math.sin(roll);
      const nx = N.x * cr + Bn.x * sr, ny = N.y * cr + Bn.y * sr, nz = N.z * cr + Bn.z * sr;
      const bx = Bn.x * cr - N.x * sr, by = Bn.y * cr - N.y * sr, bz = Bn.z * cr - N.z * sr;
      const R = radiusAt(s);
      for (let j = 0; j < NS; j++){
        const th = j / NS * Math.PI * 2, c = Math.cos(th), sn = Math.sin(th);
        let rr = R;
        if (sn > .75 && s > .12 && s < .86) rr += R * .09 * Math.pow(Math.max(0, Math.sin(s * 120)), 3) * (sn - .75) * 4;   // ridge of plates
        const yy = sn < 0 ? sn * .82 : sn;                               // a flatter belly
        const k = (i * NS + j) * 3;
        pos[k] = P.x + (bx * c + nx * yy) * rr; pos[k + 1] = P.y + (by * c + ny * yy) * rr; pos[k + 2] = P.z + (bz * c + nz * yy) * rr;
      }
      if (i === Math.round(NR * .27)) placeFins(P, T1, new V3(nx, ny, nz), new V3(bx, by, bz), R, T);
      if (i === Math.round(NR * .055)) placeEyes(P, new V3(nx, ny, nz), new V3(bx, by, bz), R);
      if (i === NR - 1){ L.fluke.position.copy(P); orient(L.fluke, T1.clone().negate(), new V3(nx, ny, nz)); L.fluke.rotateZ(Math.sin(T * 1.3) * .25); L.fluke.scale.setScalar(1.05); }
    }
    L.g.attributes.position.needsUpdate = true; L.g.computeVertexNormals();
    }

    // shadow samples
    let si = 0;
    const stepS = Math.max(1, Math.floor(K / 12));
    for (let i = 0; i < K; i += stepS){
      const P = spine[i], gy = groundAt(P.x, P.z), r = rad(i / (K - 1));
      const S = U.uShadow.value[si++]; if (!S) break;
      if (P.y + r > gy) S.set(P.x, P.y, P.z, r); else S.w = 0;
    }
    for (; si < 12; si++) U.uShadow.value[si].w = 0;

    // sand: a bow wave thrown off the head, sand sliding off the back, a wake behind
    const lite = opts.lite ? .6 : 1, Hp = spine[0], gy0 = groundAt(Hp.x, Hp.z), upH = B.kind === 'swim' ? rise[0] : 0, R0 = rad(.05);
    const fwd = tmpA.copy(spine[0]).sub(spine[2]).setY(0).normalize(), side = tmpB.set(-fwd.z, 0, fwd.x);
    if (upH > .15){
      const n = Math.round(22 * dt * 60 * upH * lite);
      for (let q = 0; q < n; q++){
        const sg = Math.random() < .5 ? -1 : 1, f = .6 + Math.random() * 1.4, sw = 1 + Math.random() * 1.8;
        grains.emit(Hp.x + fwd.x * R0 * .7 + side.x * sg * R0 * .7, gy0 + .05, Hp.z + fwd.z * R0 * .7 + side.z * sg * R0 * .7,
          fwd.x * f * B.speed * .45 + side.x * sg * sw, .9 + Math.random() * 2.2, fwd.z * f * B.speed * .45 + side.z * sg * sw, 1.6 + Math.random(), .016 + Math.random() * .02);
      }
      if (Math.random() < dt * 5 * upH) dust.puff(new V3(Hp.x + side.x * (Math.random() - .5) * 2, gy0 + .35, Hp.z + side.z * (Math.random() - .5) * 2), new V3((Math.random() - .5) * .5, .25 + Math.random() * .35, (Math.random() - .5) * .5), 1.1 + Math.random() * .9, 7 + Math.random() * 3, .32);
    }
    for (let i = 2; i < K; i += 2){
      const P = spine[i], gy = groundAt(P.x, P.z), R = rad(i / (K - 1));
      if (P.y + R * .45 > gy && Math.random() < .3 * lite * rise[i]){
        const sg = Math.random() < .5 ? -1 : 1;
        grains.emit(P.x + side.x * sg * R * .4, P.y + R * .8, P.z + side.z * sg * R * .4, side.x * sg * .6, .2, side.z * sg * .6, 1.4, .02 + Math.random() * .02);
      }
    }
    if (upH > .3 && head - B.wakeD > .45){ B.wakeD = head; wake.push({ x: Hp.x, z: Hp.z, t }); if (wake.length > WAKE) wake.shift(); }

    // events: it breaks the surface, it goes under, it has gone
    if (B.kind !== 'swim') return;
    if (!B.emerged && upH > .35){ B.emerged = true; burst(Hp, .45); if (rumbleCb) rumbleCb('emerge'); }
    if (B.emerged && !B.dived && head > B.span + 2.6){ B.dived = true; burst(Hp, .35); if (rumbleCb) rumbleCb('dive'); }
    if (B.dived && head - LENc > B.span + 4.2){ B.on = false; L.grp.visible = false; if (W) W.grp.visible = false; if (rumbleCb) rumbleCb('gone'); }
  }
  function orient(obj, fwd, upv){ const m = new THREE.Matrix4(); const x = fwd.clone().normalize(), y = upv.clone().normalize(), z = new V3().crossVectors(x, y).normalize(); y.crossVectors(z, x); m.makeBasis(x, y, z); obj.quaternion.setFromRotationMatrix(m); }
  function placeFins(P, T1, N, Bn, R, T){
    const flap = Math.sin(T * .9) * .25;
    [[L.finL, 1], [L.finR, -1]].forEach(([f, sgn]) => {
      f.position.copy(P).addScaledVector(Bn, R * .7 * sgn).addScaledVector(N, -R * .55);
      const out = Bn.clone().multiplyScalar(sgn).addScaledVector(T1, -.7).addScaledVector(N, -.75 + flap).normalize();
      orient(f, out, N); if (sgn < 0) f.rotateX(Math.PI);
    });
  }
  function placeEyes(P, N, Bn, R){
    [[L.eyeL, 1], [L.eyeR, -1]].forEach(([e, sgn]) => { e.position.copy(P).addScaledVector(Bn, R * .9 * sgn).addScaledVector(N, R * .1); });
  }
  function burst(at, power){
    const gy = groundAt(at.x, at.z), n = Math.round((opts.lite ? 700 : 1300) * power);
    for (let q = 0; q < n; q++){
      const a = Math.random() * 6.28, r = Math.random() * .8, sp = (1 + Math.random() * 3.2) * power;
      grains.emit(at.x + Math.cos(a) * r, gy + .05, at.z + Math.sin(a) * r, Math.cos(a) * sp * .8, (2.5 + Math.random() * 4.5) * power, Math.sin(a) * sp * .8, 2.2 + Math.random() * 1.6, .03 + Math.random() * .05);
    }
    for (let q = 0; q < (opts.lite ? 10 : 18); q++){
      const a = Math.random() * 6.28, r = .5 + Math.random() * 1.5;
      dust.puff(new V3(at.x + Math.cos(a) * r, gy + .2 + Math.random() * 1.2, at.z + Math.sin(a) * r), new V3(Math.cos(a) * .8, .4 + Math.random() * .9, Math.sin(a) * .8), 1.0 + Math.random() * 1.2, 7 + Math.random() * 4, .38);
    }
  }

  /* --- the photo on the print, blowing away as sand --- */
  let photo = null, photoPix = null;
  function setPhoto(img){
    const tex = new THREE.Texture(img); tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, PH), new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, uT: { value: 0 }, uTime: U.uTime }, transparent: true, depthWrite: false,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `${NOISE} uniform sampler2D map; uniform float uT; varying vec2 vUv;
        void main(){
          vec4 c = texture2D(map, vUv);
          float edge = vUv.x * .75 + (1.0 - vUv.y) * .25 + (fbm2(vUv * 9.0) - .5) * .35;          // the wind eats it from the left
          float k = uT * 1.5 - .25;
          float gone = smoothstep(k - .03, k + .03, edge);
          float glow = smoothstep(.05, 0.0, abs(edge - k)) * step(.001, uT) * step(uT, .99);
          gl_FragColor = vec4(c.rgb + vec3(1.0, .78, .5) * glow * .35, gone);
          #include <colorspace_fragment>
        }`
    }));
    m.position.z = .002; m.renderOrder = 9; root.add(m); photo = m;
    // sample the photo's colours so the grains carry it away
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = Math.round(64 * PH); const g = cv.getContext('2d'); g.drawImage(img, 0, 0, cv.width, cv.height);
    photoPix = { w: cv.width, h: cv.height, d: g.getImageData(0, 0, cv.width, cv.height).data };
  }
  let dissolveAt = null, lastK = -1;
  let reformAt = null;
  function dissolve(at){ dissolveAt = at; reformAt = null; if (photo) photo.visible = true; }
  function reform(at){ reformAt = at; if (photo) photo.visible = true; }
  function updatePhoto(t, dt){
    if (!photo) return;
    if (dissolveAt === null){ photo.material.uniforms.uT.value = 0; return; }
    if (reformAt !== null){ photo.material.uniforms.uT.value = 1 - clamp((t - reformAt) / 1.8, 0, 1); return; }
    const k = clamp((t - dissolveAt) / 2.4, 0, 1); photo.material.uniforms.uT.value = k;
    // shed grains along the moving edge, coloured like the photo there
    if (k > 0 && k < 1 && photoPix){
      const n = Math.round(90 * dt * 60 * (opts.lite ? .6 : 1));
      for (let q = 0; q < n; q++){
        const v = Math.random(), edge = k * 1.5 - .25, u = clamp((edge - (1 - v) * .25 + (Math.random() - .5) * .08) / .75, 0, 1);
        const px = Math.min(photoPix.w - 1, Math.floor(u * photoPix.w)), py = Math.min(photoPix.h - 1, Math.floor((1 - v) * photoPix.h)), o = (py * photoPix.w + px) * 4;
        const c = [Math.pow(photoPix.d[o] / 255, 2.2), Math.pow(photoPix.d[o + 1] / 255, 2.2), Math.pow(photoPix.d[o + 2] / 255, 2.2)];
        grains.emit(u - .5, (v - .5) * PH, .01, .25 + Math.random() * .7, .1 + Math.random() * .35, (Math.random() - .45) * .8, 1.4 + Math.random(), .0035 + Math.random() * .004, c);
      }
    }
    if (k >= 1){ photo.visible = false; }
  }

  // sand pouring over the bottom edge of the print, and spray blown out of it
  function spill(dt, amount){
    const n = Math.round(amount * dt * 60);
    for (let q = 0; q < n; q++) grains.emit((Math.random() - .5) * .98, -PH / 2 + .01, -.05 + Math.random() * .04, (Math.random() - .5) * .05, .05, .2 + Math.random() * .25, 1.2, .003 + Math.random() * .004);
  }
  function gust(power){
    for (let q = 0; q < 900 * power; q++){
      grains.emit((Math.random() - .5) * 1.0, (Math.random() - .5) * PH * .9, -.3 - Math.random() * .5, (Math.random() - .5) * .8, (Math.random() - .3) * .5, 1.5 + Math.random() * 2.5, 1.8, .01 + Math.random() * .02);
    }
    for (let q = 0; q < 10 * power; q++) dust.puff(new V3((Math.random() - .5) * .8, (Math.random() - .5) * .8, -.2), new V3((Math.random() - .5) * .3, .05, .7 + Math.random() * .6), .35 + Math.random() * .4, 3.5, .5);
  }

  function update(t, dt, camera, renderer){
    U.uTime.value = t;
    U.uPx.value = camera.projectionMatrix.elements[5] * renderer.domElement.height * .5;
    root.updateMatrixWorld(true); camera.updateMatrixWorld(true);
    U.uW2L.value.copy(root.matrixWorld).invert();
    const cl = U.uCam.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(U.uW2L.value);
    blow.material.uniforms.uCenter.value.set(cl.x, 0, Math.min(cl.z - 10, -6));
    updateBody(t, dt);
    updatePhoto(t, dt);
    grains.update(dt, groundAt);
    dust.update(dt, U.uExpo.value);
    // the far hole relaxes back to flat after a while
    if (U.uHoles.value[0].z > 40) U.uHoles.value[0].w = 0;
    if (U.uHoles.value[1].w > .5 && U.uHoles.value[1].z > 40) U.uHoles.value[1].w = 0;
  }

  return {
    root, U, update, breach, attack, journey, reform, busy, ready,
    debug(){ return { spine: spine.slice(0, 41).map((v) => v.toArray().map((x) => +x.toFixed(2))), vis: W ? W.grp.visible : L.grp.visible, B: { d: B.d, stopD: B.stopD, stopped: B.stopped, on: B.on }, sp0: W ? wormU.uSP.value[0].toArray() : null, sn0: W ? wormU.uSN.value[0].toArray() : null }; },
    headWorld(out){ return root.localToWorld(out.copy(spine[0]).addScaledVector(up, .35)); }, get attacking(){ return B.on && B.kind === 'attack'; },
    focus(out){ return B.kind === 'attack' || B.kind === 'journey' ? out.copy(spine[0]) : out.copy(B.E).addScaledVector(B.dir, B.span / 2); }, get hasWorm(){ return !!W; }, setPhoto, dissolve, spill, gust, burst, occ, sky, terrain,
    onEvent(cb){ rumbleCb = cb; }, get count(){ return breachCount; }
  };
}
