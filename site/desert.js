import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { sandBed } from './sand.js?v=25'

const V = T.Vector3,
  { sin, cos, exp, abs, floor, PI } = Math,
  { clamp, lerp, smoothstep } = T.MathUtils
export const SUN = new V(-0.48, 0.15, -0.87).normalize()
const N = 512,
  H = new Float32Array(N * N),
  R = 0.78
let tex
function hash(x, y) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
function noise(x, y) {
  const i = floor(x),
    j = floor(y),
    u = smoothstep(x - i, 0, 1),
    v = smoothstep(y - j, 0, 1)
  return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v)
}
function duneHeight(x, z) {
  // Wind warps each crest. Leave a shallow basin around the action.
  let f = noise(x * 0.052, z * 0.045) * 7 + noise(x * 0.15, z * 0.1) * 1.4
  let a = (z + x * 0.24 + f) * 0.42,
    b = (x - z * 0.66 + f) * 0.28
  let wave = 1 - abs(sin(a * 0.54 + 0.6 * sin(b))) ** 0.88
  let flank = smoothstep(abs(x) + Math.max(0, -z - 23) * 0.64, 3, 15)
  let far = smoothstep(-z, 20, 50)
  let amp = 0.22 + 1.85 * flank + 3.0 * far
  let d = wave * 0.7 + 0.23 * sin(b) + 0.4 * noise(x * 0.11 + 1, z * 0.085) + 0.04 * noise(x * 0.46, z * 0.25)
  return -1.42 + amp * (d - 0.37) + 0.09 * sin(x * 0.73 + z * 0.23) + 0.05 * sin(z * 1.7 + f) + 0.55 * far
}
function init() {
  if (tex) return
  const data = new Uint16Array(N * N * 4),
    s = 160 / (N - 1),
    half = T.DataUtils.toHalfFloat
  for (let j = 0, k = 0; j < N; j++)
    for (let i = 0; i < N; i++, k++) H[k] = duneHeight(s * i - 80, s * j - 125)
  const at = (i, j) => H[clamp(j, 0, N - 1) * N + clamp(i, 0, N - 1)]
  const flat = Math.hypot(SUN.x, SUN.z),
    sx = SUN.x / flat / s,
    sz = SUN.z / flat / s,
    climb = SUN.y / flat
  for (let j = 0, k = 0; j < N; j++)
    for (let i = 0; i < N; i++, k++) {
      const gx = (2 * (at(i + 1, j) - at(i - 1, j)) + at(i + 1, j - 1) - at(i - 1, j - 1) + at(i + 1, j + 1) - at(i - 1, j + 1)) / (8 * s),
        gz = (2 * (at(i, j + 1) - at(i, j - 1)) + at(i - 1, j + 1) - at(i - 1, j - 1) + at(i + 1, j + 1) - at(i + 1, j - 1)) / (8 * s)
      // walk toward the sun; shadows soften with distance
      let block = 0
      for (let d = 0.5; d < 34; d *= 1.2) {
        const over = at(Math.round(i + sx * d), Math.round(j + sz * d)) - H[k] - climb * d
        block = Math.max(block, 0.5 + over / (0.12 + d * 0.05))
      }
      data[k * 4] = half(H[k])
      data[k * 4 + 1] = half(gx)
      data[k * 4 + 2] = half(gz)
      data[k * 4 + 3] = half(smoothstep(block, 0, 1))
    }
  tex = new T.DataTexture(data, N, N, T.RGBAFormat, T.HalfFloatType)
  tex.minFilter = tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
}
export function groundAt(x, z) {
  init()
  let a = clamp(((x + 80) * 511) / 160, 0, 510.999),
    b = clamp(((z + 125) * 511) / 160, 0, 510.999),
    i = floor(a),
    j = floor(b),
    k = i + j * N
  return lerp(lerp(H[k], H[k + 1], a - i), lerp(H[k + N], H[k + N + 1], a - i), b - j)
}
export async function loadWorm(url = 'sandworm.glb') {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  try {
    return (await loader.loadAsync(url)).scene
  } catch (e) {
    if (url.startsWith('data:')) throw e
    const res = await fetch(url.replace('.glb', '.txt'))
    if (!res.ok) throw e
    const bytes = Uint8Array.from(atob(await res.text()), (s) => s.charCodeAt(0))
    return (await loader.parseAsync(bytes.buffer, '')).scene
  }
}
const shared = `
uniform float uTime,uPortal,uPx,uGust;
uniform vec4 bedBox,uShock;
uniform sampler2D bed;
uniform mat4 uW2L;
uniform vec3 uCam,sun;
uniform sampler2D heights;
vec4 dune(vec2 p){return texture2D(heights,((p+vec2(80.,125.))*511./160.+.5)/512.);}
float ground(vec2 p){return dune(p).r;}
// x: sand moved by the simulation, y: how freshly it was disturbed
vec2 moved(vec2 p){
 vec2 u=(p-bedBox.xy)*bedBox.zw;
 if(u.x<.004||u.y<.004||u.x>.996||u.y>.996)return vec2(0.);
 return texture2D(bed,u).rg;
}
// The jolt when the ground breaks: one low ring rolling outward. Returns height and slope.
vec3 jolt(vec2 p){
 if(uShock.w<=0.)return vec3(0.);
 vec2 v=p-uShock.xy;float r=length(v)+.001,front=r-uShock.z*5.2-.7;
 float h=uShock.w*exp(-front*front*3.4)/(1.+r*.23);
 return vec3(h,v/r*h*-6.8*front);
}
float rnd(vec2 p){vec3 a=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
float noise2(vec2 p){
 vec2 f=fract(p),i=floor(p);f=f*f*(3.-2.*f);
 return mix(mix(rnd(i),rnd(i+vec2(1,0)),f.x),mix(rnd(i+vec2(0,1)),rnd(i+1.),f.x),f.y);
}
float cloud(vec2 p){return .55*noise2(p)+.27*noise2(p*2.09)+.135*noise2(p*4.23)+.045*noise2(p*9.05);}
vec3 skyCol(vec3 d){
 float a=distance(d,sun);
 float v=smoothstep(-.07,.84,d.y);
 vec3 col=mix(vec3(1.26,.39,.073),vec3(.045,.009,.011),pow(v,.345));
 vec3 moon=normalize(vec3(.367,.34,-.9));
 vec3 right=normalize(cross(moon,vec3(0,1,0)));
 vec2 uv=vec2(dot(d,right),dot(d,cross(right,moon)))/.174;
 float r=length(uv);
 if(r<1.012&&dot(d,moon)>.0){
  vec3 normal=vec3(uv,sqrt(max(.0,1.-r*r)));
  float sunlit=max(.0,dot(normal,normalize(vec3(-.88,.35,.16))));
  float band=uv.y+.34*uv.x+.15*normal.z;
  float streaks=cloud(vec2(uv.x*2.,band*21.+.97*noise2(uv*6.)));
  float air=pow(1.-normal.z,3.);
  vec3 dustworld=col*.64+vec3(1.32,.76,.37)*(.49+.45*streaks)*sunlit+vec3(1.,.57,.25)*air*(.22+sunlit*.22);
  col=mix(col,dustworld,(1.-smoothstep(.994,1.009,r))*smoothstep(.055,.36,d.y)*.82);
 }
 float dust=cloud(d.xz*vec2(5.,7.)+vec2(uTime*.018,d.y*20.));
 col*=.79+.35*dust;
 col+=vec3(1.,.55,.18)*(.046/(a*a*6.+.06)+1.12*exp(-a*16.));
 col+=vec3(5.,4.,2.)*(1.-smoothstep(.038,.042,a));
 return col;
}
vec3 mist(vec3 col,vec3 delta){
 float d=length(delta);vec3 dir=delta/max(d,.001);
 float low=exp(-max(0.,uCam.y+delta.y*.6+1.25)*.62);
 float thick=.0125+low*(.0105+.012*uGust);
 float f=max(1.-exp(-thick*max(0.,d-3.)),smoothstep(46.,82.,d));
 vec3 air=skyCol(normalize(vec3(dir.x,max(dir.y,.012),dir.z)));
 air+=vec3(.42,.17,.04)*pow(max(0.,dot(dir,sun)),9.)*low;
 return mix(col,air,f);
}
`
const finish = `
#include <tonemapping_fragment>
#include <colorspace_fragment>
`
const terrainVS =
  shared +
  `
varying vec3 P;
void main(){
 // Allocate triangles to the near basin and leave the far horizon coarse.
 vec2 p=position.xz+vec2(0.,14.);
 vec2 q=abs(p)/vec2(80.,p.y<0.?111.:49.);
 p=p*(.19+.81*q*q)-vec2(0.,14.);
 P=vec3(p.x,ground(p)+moved(p).x+jolt(p).x,p.y);
 gl_Position=projectionMatrix*modelViewMatrix*vec4(P,1.);
}`
const terrainFS =
  shared +
  `
varying vec3 P;
uniform vec3 shadowPts[12]; uniform float castPower;
void main(){
 if(uPortal>.5&&P.z>-.01)discard;
 vec3 D=P-uCam;float d=length(D);vec3 view=D/d;
 vec4 rest=dune(P.xz);vec2 mv=moved(P.xz);
 vec2 e=vec2(.075,0.);
 vec2 dug=vec2(moved(P.xz+e).x-moved(P.xz-e).x,moved(P.xz+e.yx).x-moved(P.xz-e.yx).x)/.15;
 vec2 slope=rest.gb+dug+jolt(P.xz).yz;
 float steep=length(slope),fresh=smoothstep(.02,.62,mv.y+.10*(cloud(P.xz*2.3)-.5));

 // Wind ripples: gentle windward side, sharp lee side. They wander, merge, and cannot survive on slip faces or fresh sand.
 float drift=cloud(P.xz*.65);
 float w=P.x*31.+P.z*14.+drift*18.+1.45*sin(P.z*4.7+P.x*1.6)+2.4*sin(P.x*4.2+P.z*2.1)+1.35*noise2(P.xz*2.8);
 float px=fwidth(w);
 float keep=(1.-smoothstep(.5,2.6,px))*(1.-fresh)*(1.-smoothstep(.34,.62,steep))*(.22+1.15*drift);
 float ripple=sin(w+.62*sin(w));
 float w2=P.x*5.1+P.z*1.9+drift*7.+noise2(P.xz*.9)*3.;
 float swell=sin(w2+.5*sin(w2))*(1.-smoothstep(.6,2.6,fwidth(w2)))*(1.-fresh);
 slope+=vec2(.078,.036)*ripple*keep+vec2(.05,.02)*swell;
 // Fresh sand is clumped and pitted, and its surface crazes as it is pushed up.
 float near=1.-smoothstep(4.,17.,d);
 float grit=noise2(P.xz*23.)-.5,clump=noise2(P.xz*8.5+3.)-.5;
 float web=abs(noise2(P.xz*vec2(2.7,3.4)+drift*2.)-.5);
 float crack=(1.-smoothstep(.0,.045,web))*fresh*smoothstep(.10,.42,mv.x)*near;
 float foot=fwidth(P.x)+fwidth(P.z);
 slope+=vec2(grit*.24,(noise2(P.zx*21.+9.)-.5)*.24)*fresh*(1.-smoothstep(.012,.05,foot))
       +vec2(clump*.13,(noise2(P.zx*7.3+4.)-.5)*.13)*fresh*(1.-smoothstep(.03,.13,foot));
 vec3 N=normalize(vec3(-slope.x,1.,-slope.y));

 // Low sun: warm raking light, long soft shadows, cool violet bounce in the hollows.
 float shade=0.;
 if(castPower>0.)for(int i=0;i<12;i++){
  vec3 v=shadowPts[i]-P;
  vec2 delta=v.xz-sun.xz*max(0.,v.y)*2.;
  shade=max(shade,exp(-dot(delta,delta)*1.1)*smoothstep(-.85,0.,v.y));
 }
 float lit=smoothstep(-.10,.52,dot(N,sun))*(1.-.9*rest.a)*(1.-.86*shade*castPower);
 float hollow=clamp(1.+mv.x*1.15,.32,1.)*(1.-.72*crack);
 vec3 tone=mix(vec3(1.,.34,.082),vec3(1.12,.47,.15),drift);
 tone=mix(tone,vec3(.80,.255,.066),fresh*.62);
 vec3 base=tone*(vec3(.036,.017,.026)+vec3(.05,.022,.012)*N.y+vec3(1.24,1.02,.93)*lit)*hollow;
 float cellSize=foot;
 float grain=rnd(floor(P.xz*190.));
 base*=1.+(grain-.5)*.24*(1.-smoothstep(.006,.03,cellSize))+.05*ripple*keep;
 // Sand lets a little light through: grazing slopes glow toward the sun.
 float toSun=pow(max(0.,dot(view,sun)),6.);
 base+=vec3(1.,.42,.10)*toSun*pow(1.-max(0.,dot(N,-view)),3.)*(.25+lit)*.55;
 // Quartz: each grain is a tiny mirror with its own tilt, so they wink as you move.
 vec2 id=floor(P.xz*150.),in_=fract(P.xz*150.)-.5;
 vec3 facet=normalize(vec3(rnd(id)-.5,.62,rnd(id+17.3)-.5)+N*.45);
 float wink=pow(max(0.,dot(facet,normalize(sun-view))),220.)*step(.8,rnd(id+5.1))*(1.-smoothstep(.10,.34,length(in_+.3*vec2(rnd(id+2.)-.5,rnd(id+8.)-.5))));
 base+=vec3(2.6,1.75,.85)*wink*(.15+lit)*(1.-smoothstep(.002,.012,cellSize));
 // Sheets of loose sand skating over the surface with each gust.
 vec2 run=vec2(P.x*.42-uTime*1.55,P.z*2.3-P.x*.35+uTime*.22);
 float sheet=smoothstep(.50,.80,cloud(run)+.22*noise2(run*vec2(3.1,5.)-uTime*.8)-.08);
 base+=vec3(1.15,.55,.175)*sheet*(.10+.38*uGust)*(.30+.7*lit)*smoothstep(1.4,5.,d);
 gl_FragColor=vec4(mist(base,D),1.);
` +
  finish +
  '}'
const wormVS =
  shared +
  `
uniform mat4 uDQ;uniform vec3 uSP[40],uSN[40],uSB[40];
varying vec3 P,n,col; varying vec2 tex;varying float radial;
void main(){
 vec3 src=(uDQ*vec4(position,1.)).xyz;
 float u=clamp((12.526-src.z)*39./24.878,.0,38.999);
 int i=int(u);float f=fract(u);
 vec3 X=normalize(mix(uSN[i],uSN[i+1],f)),Y=normalize(mix(uSB[i],uSB[i+1],f));
 P=mix(uSP[i],uSP[i+1],f)+.78*(X*src.x+Y*src.y);
 n=normalize(mat3(X,Y,cross(X,Y))*normal);
 col=color.rgb;tex=uv;radial=length(src.xy);
 gl_Position=projectionMatrix*modelViewMatrix*vec4(P,1.);
}`
const wormFS =
  shared +
  `
uniform sampler2D skin,bump;uniform bool teeth;
varying vec3 P,n,col;varying vec2 tex;varying float radial;
void main(){
 vec3 N=normalize(n),V=normalize(uCam-P);
 vec3 c=col;
 if(!teeth){
  vec3 a=dFdx(P),b=dFdy(P);vec2 s=dFdx(tex),t=dFdy(tex);
  vec3 X=cross(b,N)*s.x+cross(N,a)*t.x,Y=cross(b,N)*s.y+cross(N,a)*t.y;
  vec3 m=texture2D(bump,tex).xyz*2.-1.;
  N=normalize(N*m.z+.76*(m.x*X+m.y*Y)*inversesqrt(max(1e-10,max(dot(X,X),dot(Y,Y)))));
  c*=texture2D(skin,tex).rgb;
 }
 float h=P.y-ground(P.xz)-moved(P.xz).x;
 if(h<-.12)discard;
 float rim=pow(1.-abs(dot(N,V)),3.);
 float inside=smoothstep(.3,1.,radial);
 float lighting=max(.0,dot(N,sun)*.82+.18);
 vec3 albedo=c*vec3(1.35,.78,.4);
 if(teeth)albedo=mix(albedo,vec3(.99,.71,.37),.52);
 else albedo=mix(albedo,vec3(.74,.37,.12),.54*smoothstep(.43,1.,N.y)*noise2(P.xz*11.));
 vec3 outCol=albedo*(.25+lighting*2.8+.16*max(dot(N,V),0.))*(.014+.986*inside);
 outCol+=vec3(1.,.52,.17)*rim*(.13+lighting*1.4)*inside*(teeth?.07:1.);
 outCol+=vec3(.52,.26,.12)*pow(max(0.,dot(reflect(-sun,N),V)),22.)*(1.-inside);
 outCol*=smoothstep(-.3,.24,h);gl_FragColor=vec4(mix(outCol,mist(outCol,P-uCam),.16+.52*inside),1.);
` +
  finish +
  '}'

// CPU particles share the height field with the displaced mesh.
function particles(root, U, bed, lite) {
  const surface = (x, z) => groundAt(x, z) + bed.at(x, z)
  const cap = lite ? 2600 : 8200,
    rand = Math.random
  const pos = new Float32Array(cap * 3),
    vel = new Float32Array(cap * 3),
    life = new Float32Array(cap),
    kind = Float32Array.from({ length: cap }, rand), // 0 is dust-fine, 1 is coarse
    down = new Uint8Array(cap)
  let next = 0
  function points(p, vertexShader, fragmentShader) {
    const geom = new T.BufferGeometry()
    geom.setAttribute('position', new T.BufferAttribute(p, 3))
    const obj = new T.Points(
      geom,
      new T.ShaderMaterial({
        uniforms: U,
        vertexShader: shared + vertexShader,
        fragmentShader: shared + fragmentShader + finish + '}',
        transparent: true,
        depthWrite: false,
      }),
    )
    obj.frustumCulled = false
    root.add(obj)
    return obj
  }
  const grains = points(
    pos,
    `attribute float life,kind;attribute vec3 vel;varying float alpha,tone;varying vec3 run;
 void main(){
 vec4 v=modelViewMatrix*vec4(position,1.);
 gl_Position=projectionMatrix*v;
 // falling sand reads as streaks, resting sand as dots
 vec2 go=(modelViewMatrix*vec4(vel,0.)).xy;float speed=length(go);
 float dot_=clamp((1.2+kind*1.9)*uPx*2.4/max(.5,-v.z),1.,5.);
 float len=clamp(speed*uPx*7./max(.5,-v.z),0.,9.);
 run=vec3(speed>.01?go/speed:vec2(0.,1.),dot_/(dot_+len));
 alpha=min(1.,life*3.)*(.62+.38*kind);tone=.32+.68*fract(kind*7.3);
 gl_PointSize=dot_+len;
 }`,
    `varying float alpha,tone;varying vec3 run;void main(){
 vec2 q=(gl_PointCoord-.5)*vec2(2.,-2.);
 q=vec2(dot(q,vec2(run.y,-run.x))/run.z,dot(q,run.xy));
 if(dot(q,q)>1.||alpha<=0.)discard;
 gl_FragColor=vec4(vec3(1.28,.62,.19)*tone,alpha*(1.-.45*abs(q.y)));
 `,
  )
  grains.geometry.setAttribute('kind', new T.BufferAttribute(kind, 1))
  grains.geometry.setAttribute('vel', new T.BufferAttribute(vel, 3))
  grains.geometry.setAttribute('life', new T.BufferAttribute(life, 1))
  function emit(x, y, z, vx, vy, vz, l = 1.4) {
    let k = next++ % cap,
      i = k * 3
    life[k] = l * (1.25 - 0.4 * kind[k])
    down[k] = 0
    pos[i] = x
    pos[i + 1] = y
    pos[i + 2] = z
    vel[i] = vx
    vel[i + 1] = vy
    vel[i + 2] = vz
  }
  function burst(p, power = 1) {
    for (let j = 0; j < (lite ? 460 : 1500) * power; j++) {
      let a = rand() * PI * 2,
        s = rand() * power
      emit(
        p.x + cos(a) * 0.56,
        p.y + rand() * 0.4,
        p.z + sin(a) * 0.56,
        cos(a) * s * 3,
        rand() * 3.5 * power,
        sin(a) * s * 3,
      )
    }
  }
  // Soft, backlit puffs drift downwind, spreading as their velocity falls.
  const count = lite ? 110 : 230
  const centers = new Float32Array(count * 3),
    motion = new Float32Array(count * 3)
  const info = new Float32Array(count * 4)
  const plume = points(
    centers,
    `uniform float screenH; attribute vec4 info; varying vec3 puff;
    void main(){
      vec4 eye=modelViewMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*eye;
      float age=info.x;
      float radius=info.y*(.34+age);
      gl_PointSize=clamp(radius*screenH*projectionMatrix[1][1]/max(.1,-eye.z),1.,440.);
      puff=vec3(info.z,info.w*smoothstep(.0,.095,age)*(1.-smoothstep(.11,1.,age)),age);
    }`,
    `varying vec3 puff;void main(){
      vec2 uv=gl_PointCoord-.5;
      float d=length(uv);
      if(puff.y<.001||d>.5)discard;
      float turn=(puff.x-.5)*2.6*puff.z+puff.x*6.;
      vec2 spin=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*uv;
      float billow=cloud(spin*4.6+puff.x*17.+vec2(-puff.z*.7,0.));
      billow+=.45*(cloud(spin*11.-puff.x*9.+puff.z)-.5);
      float density=(1.-smoothstep(.06,.50,d+.34*(.55-billow)))*puff.y*smoothstep(.12,.52,billow+.22);
      gl_FragColor=vec4(mix(vec3(.34,.105,.052),vec3(1.95,.97,.33),clamp(.46-uv.x*.75-uv.y*.95+1.05*(billow-.5),0.,1.)),density);
    `,
  )
  plume.geometry.setAttribute('info', new T.BufferAttribute(info, 4))
  let cursor = 0,
    accumulated = 0
  function puff(x, y, z, vx, vy, vz, scale, strength) {
    const k = cursor++ % count
    centers.set([x, y, z], 3 * k)
    motion.set([vx, vy, vz], 3 * k)
    info.set([0.001, scale, rand(), strength], 4 * k)
  }
  function wake(p, dt, strength, burst = false) {
    accumulated += dt * (lite ? 29 : 47) * strength
    while (accumulated >= 1) {
      accumulated--
      const a = rand() * 2 * PI,
        dx = cos(a),
        dz = sin(a)
      const speed = burst ? 0.8 + rand() * 2.15 : 0.45 + rand() * 0.72
      const gap = burst ? 0.78 : 0.33
      puff(
        p.x + dx * gap,
        p.y + 0.18 + rand() * (burst ? 0.25 : 0.42),
        p.z + dz * gap,
        dx * speed,
        (0.15 + rand()) * (burst ? 1.55 : 0.57),
        dz * speed,
        (0.59 + rand() * 0.52) * (burst ? 1.26 : 1),
        burst ? 0.44 : 0.36,
      )
    }
  }
  const seeds = Float32Array.from({ length: (lite ? 380 : 1100) * 3 }, rand)
  points(
    seeds,
    `varying float alpha,band;void main(){
 vec3 p=position;
 band=step(.65,p.y);
 p.x=mod(p.x*48.+uTime*(.34+p.y*1.15),48.)-24.;
 p.z= -p.z*31.-.3;
 p.y=ground(p.xz)+mix(8.*p.y+.17*sin(uTime+p.x),.14+.17*sin(p.x+uTime),band);
 vec4 eye=modelViewMatrix*vec4(p,1.);
 gl_Position=projectionMatrix*eye;
 gl_PointSize=clamp(uPx*mix(26.,440.,band)/max(.2,-eye.z),1.,170.);
 alpha=mix(.30,.055+.075*uGust,band)*smoothstep(.5,4.,-eye.z);
 }`,
    `varying float alpha,band;void main(){
 vec2 xy=(gl_PointCoord-.5)*vec2(1.,1.+band*6.);
 gl_FragColor=vec4(1.45,.84,.27,alpha*(1.-smoothstep(.0,.5,length(xy))));
 `,
  )
  // Spindrift: find the real dune crests upwind and let the gusts tear plumes from them.
  const crest = []
  for (let z = -19; z > -66; z -= 1.3)
    for (let x = -44; x < 44; x += 1.5) {
      const jx = x + rand() * 1.4,
        h = groundAt(jx, z)
      if (h > -0.35 && h > groundAt(jx - 1.1, z) + 0.05 && h > groundAt(jx + 1.1, z) + 0.12)
        crest.push([jx, h, z, rand()])
    }
  crest.sort((a, b) => a[3] - b[3]).length = Math.min(crest.length, lite ? 40 : 90)
  if (crest.length) {
    const plumes = points(
      Float32Array.from(crest.flatMap((c) => c.slice(0, 3))),
      `uniform float screenH;attribute float seed;varying vec3 q;void main(){
   float age=fract(seed*7.+uTime*(.10+.05*seed));
   vec3 p=position+vec3(age*(2.6+2.*uGust),.12+age*(.35+.5*seed),age*.5);
   vec4 eye=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*eye;
   gl_PointSize=clamp((1.1+age*3.2)*screenH*projectionMatrix[1][1]*.5/max(.5,-eye.z),1.,300.);
   q=vec3(seed*31.,sin(3.1416*age)*(.07+.24*uGust)*exp(eye.z*.016),age);}`,
      `varying vec3 q;void main(){
   vec2 uv=gl_PointCoord-.5;uv.y=uv.y*2.5+uv.x*.35;
   float wisp=cloud(vec2(uv.x*2.6-q.z*1.8,uv.y*5.)+q.x);
   float a=(1.-smoothstep(.05,.5,length(uv)))*smoothstep(.30,.72,wisp)*q.y;
   if(a<.004)discard;gl_FragColor=vec4(1.5,.72,.24,a);
   `,
    )
    plumes.geometry.setAttribute('seed', new T.BufferAttribute(Float32Array.from(crest.map((c) => c[3])), 1))
  }
  return {
    emit,
    burst,
    wake,
    puff,
    spill(dt, rate) {
      for (let i = 0; i < dt * rate * 120; i++)
        emit(rand() - 0.5, -U.ph.value * 0.5, 0.014, rand() * 0.18, -rand() * 0.25, rand() * 0.26, 0.6)
    },
    gust(power = 1) {
      for (let j = 0; j < (lite ? 370 : 1200) * power; j++)
        emit(rand() * 2 - 1, rand() * 1.8 - 0.5, -rand() * 2.6, 0.8 + rand(), rand(), 3 * rand(), 0.84)
    },
    update(dt) {
      for (let k = 0; k < count; k++) {
        const i = k * 3,
          j = k * 4
        if (info[j + 3] === 0) continue
        info[j] += dt * (0.47 + 0.28 * info[j + 2])
        if (info[j] >= 1) {
          info[j + 3] = 0
          continue
        }
        motion[i] += (0.35 + 0.95 * U.uGust.value - motion[i]) * dt * 0.85
        motion[i + 1] *= 1 - dt * 1.8
        motion[i + 2] *= 1 - dt * 0.94
        for (let a = 0; a < 3; a++) centers[i + a] += motion[i + a] * dt
      }
      for (const a of Object.values(plume.geometry.attributes)) a.needsUpdate = true
      // Fine sand is carried by the wind, coarse sand falls through it. Landing grains slide downhill and join the bed.
      const breeze = 0.35 + 1.25 * U.uGust.value,
        reach = 0.12
      for (let k = 0, i = 0; k < cap; k++, i += 3) {
        if (life[k] <= 0) continue
        life[k] -= dt
        const drag = Math.min(1, dt * (2.5 - 2.05 * kind[k]))
        vel[i] += (breeze - vel[i]) * drag
        vel[i + 1] -= vel[i + 1] * drag + 7.2 * dt
        vel[i + 2] += (0.12 - vel[i + 2]) * drag
        pos[i] += vel[i] * dt
        pos[i + 1] += vel[i + 1] * dt
        pos[i + 2] += vel[i + 2] * dt
        const x = pos[i],
          z = pos[i + 2],
          h = surface(x, z)
        if (pos[i + 1] > h) continue
        pos[i + 1] = h + 0.006
        const sx = (surface(x + reach, z) - surface(x - reach, z)) / (2 * reach),
          sz = (surface(x, z + reach) - surface(x, z - reach)) / (2 * reach)
        if (!down[k]) {
          down[k] = 1
          bed.add(x, z, lite ? 0.0001 : 0.00006)
          vel[i + 1] = Math.abs(vel[i + 1]) * 0.16 * kind[k]
          life[k] = Math.min(0.3 + 0.55 * kind[k], life[k])
        } else vel[i + 1] = 0
        const rub = Math.exp(-dt * 6)
        vel[i] = vel[i] * rub - sx * 7.2 * dt
        vel[i + 2] = vel[i + 2] * rub - sz * 7.2 * dt
      }
      for (let a of Object.values(grains.geometry.attributes)) a.needsUpdate = true
    },
  }
}

function creature(root, U, source, sand, bed, lite) {
  const model = new T.Group()
  root.add(model)
  const vecs = (n) => Array.from({ length: n }, () => new V())
  const spine = vecs(40),
    lane = vecs(40),
    X = vecs(40),
    Y = vecs(40),
    up = new V(0, 1, 0)
  Object.assign(U, { uSP: { value: spine }, uSN: { value: X }, uSB: { value: Y } })
  let notify = () => {},
    plan = null,
    still = null,
    loaded = false
  const ready = source
    ? Promise.resolve(source).then((group) => {
        group.updateMatrixWorld(true)
        group.traverse((m) => {
          if (!m.isMesh) return
          const uniforms = {
            ...U,
            uDQ: { value: m.matrixWorld.clone() },
            teeth: { value: !m.material.map },
            skin: { value: m.material.map },
            bump: { value: m.material.normalMap },
          }
          const mat = new T.ShaderMaterial({
            uniforms,
            vertexColors: true,
            side: T.DoubleSide,
            vertexShader: wormVS,
            fragmentShader: wormFS,
          })
          const part = new T.Mesh(m.geometry, mat)
          part.frustumCulled = false
          model.add(part)
        })
        loaded = true
      })
    : Promise.resolve()
  model.visible = false
  function journey(o) {
    const { stop, laneBack = 9, fromX = -13, turn = 3, speed = 3.4, rear = 3, lead = 0.4 } = o
    const turnD = stop.x - turn - fromX,
      appD = turnD + (turn * PI) / 2,
      stopD = appD + laneBack - turn
    const duration = (stopD + 6) / speed
    function path(d, p) {
      if (d < turnD)
        p.set(fromX + d, 0, stop.z - laneBack + 0.21 * sin((d - turnD) * 1.05) * smoothstep(turnD - d, 0, 2))
      else if (d < appD) {
        const a = (d - turnD) / turn
        p.set(stop.x - turn + turn * sin(a), 0, stop.z - laneBack + turn * (1 - cos(a)))
      } else p.set(stop.x, 0, stop.z + d - stopD)
      p.y = groundAt(p.x, p.z)
      return p
    }
    plan = {
      stop,
      turnD,
      appD,
      stopD,
      duration,
      speed,
      rear,
      lead,
      path,
      start: o.start ?? U.uTime.value,
      sent: new Set(),
    }
    notify('rumble')
  }
  function frames() {
    const t = new V()
    for (let i = 0; i < 40; i++) {
      t.subVectors(spine[Math.max(i - 1, 0)], spine[Math.min(i + 1, 39)]).normalize()
      if (plan && i < 9) X[i].set(1, 0, 0).addScaledVector(t, -t.x)
      else X[i].crossVectors(up, t)
      X[i].x += 0.001
      X[i].normalize()
      Y[i].crossVectors(t, X[i]).normalize()
      if (i < 12) U.shadowPts.value[i].copy(spine[i])
    }
  }
  function tick(time, dt) {
    if (still) {
      for (let i = 0; i < 40; i++) {
        const p = spine[i]
          .copy(still.start)
          .addScaledVector(still.dir, (time - still.t) * still.speed - i * 0.498)
        p.y = groundAt(p.x, p.z) + 1.32 * cos((i * PI) / still.span) - 0.14
      }
      frames()
      model.visible = loaded
      return
    }
    if (!plan) return
    const { start, duration, stopD, appD, stop, speed, path, rear, lead, sent } = plan
    const elapsed = time - start,
      age = elapsed - duration
    const d = age >= 0 ? stopD : age < -12 / speed ? elapsed * speed : stopD - (age * speed) ** 2 / 24
    const rise = smoothstep(age, 0, 3.4),
      sink = smoothstep(age, 8.4, 12.8),
      q = rise * (1 - sink)
    const rho = (2 * rear) / PI,
      base = groundAt(stop.x, stop.z)
    model.visible = loaded && age >= 0 && age < 12.8
    const hold = 1 - smoothstep(age, 0, 0.6)
    U.castPower.value = smoothstep(q, 0, 0.6)
    for (let i = 0; i < 40; i++) {
      const u = (i * 24.878 * R) / 39,
        p = path(d - u, spine[i])
      const h = p.y
      lane[i].copy(p)
      // Raise the nose in a quarter arc. Progressively release each buried ring.
      const arc = rear * q - u
      if (arc > 0) {
        let a = arc / rho
        p.y = base + rho * sin(a) - 0.2 * R
        p.z = stop.z + rho * (1 - cos(a))
        const sway = q * smoothstep(arc, 0, rear)
        p.x += 0.125 * sin(age * 1.34 + 0.27) * sway
        p.y += 0.069 * sin(age * 2.22) * sway
        p.z += 0.175 * cos(age * 1.61) * sway - 0.09 * sin(age * 1.14) * q * arc
      } else {
        let lift = smoothstep(d - u, appD + 1, stopD) * (1 - sink)
        p.y = h + R * (-1.3 + 0.85 * lift) + 0.25 * R * lift * smoothstep(arc, -1.3, 0)
        if (age > 0) p.z += rear * q * (1 - smoothstep(u, rear, rear + 4))
      }
      if (age >= 8.4) p.y -= sink * 0.38
    }
    frames()
    // Hand the body to the sand: it lifts, presses and drains; gravity does the rest.
    const swell = smoothstep(elapsed, 0, 0.7) * hold
    if (swell > 0.01)
      for (let i = 0; i < 39; i++) {
        const u = (i * 24.878 * R) / 39
        bed.lift(lane[i].x, lane[i].z, lane[i + 1].x, lane[i + 1].z, R * (0.4 + 0.62 * exp(-u * 0.3)) * swell)
      }
    if (age > 0.1 && age < 12.8) {
      const ease = 1 - exp(-dt * 3.4)
      if (age < 8.4)
        for (let i = 3; i < 13; i++) bed.press(lane[i].x, lane[i].z, R * 1.05, 0.22 * rise, ease * 0.5)
      bed.press(stop.x, stop.z + 0.35 * q, R * 1.24, 0.34 * rise * (1 - sink), ease * (1 - sink))
      // as it leaves, the hole empties beneath it and the rim keeps sliding in
      if (sink > 0) bed.drain(stop.x, stop.z + 0.1, R * 1.02, 1.5 * smoothstep(sink, 0, 0.8), 1 - exp(-dt * 5))
    }
    bed.step(Math.min(dt, 0.05), age < 0.6 ? 1.25 : age < 12.8 ? 0.12 : 0.42)
    for (let i = 0; i < bed.slides.length; i += 2) {
      const x = bed.slides[i],
        z = bed.slides[i + 1],
        y = groundAt(x, z) + bed.at(x, z)
      for (let k = 0; k < 2; k++) sand.emit(x, y + 0.03, z, Math.random() * 0.5 - 0.25, 0.35 * Math.random(), Math.random() * 0.5 - 0.25, 0.7)
      if (Math.random() < 0.1) sand.puff(x, y + 0.08, z, 0.2, 0.12, 0.1, 0.42, 0.2)
    }
    const jolt = age - 0.32
    U.uShock.value.set(stop.x, stop.z, Math.max(0, jolt), jolt > 0 && jolt < 3.2 ? 0.2 * exp(-jolt * 1.15) * smoothstep(jolt, 0, 0.12) : 0)
    const front = spine[0],
      rand = Math.random
    if (age < 0) {
      let a = path(d + lead, new V())
      sand.wake(a, dt, smoothstep(elapsed, 0, 0.55))
      for (let j = 0; j < (lite ? 320 : 900) * dt; j++)
        sand.emit(
          a.x + rand() * 0.52 - 0.26,
          a.y + bed.at(a.x, a.z) + 0.02 + rand() * 0.1,
          a.z + rand() * 0.5 - 0.25,
          rand() * 1.8 - 0.9,
          rand() * 1.65,
          rand() * 1.7 - 0.85,
        )
    } else if (age < 12.4) {
      sand.wake(
        new V(stop.x, base, stop.z + 0.56 * q),
        dt,
        age < 1.6 ? 1.92 : age < 3.6 ? 0.62 : age < 8.4 ? 0.14 : 0.69,
        true,
      )
      const amount = age < 3.6 ? 1 : age > 8.4 ? 0.72 : 0.12
      for (let j = 0; j < dt * (lite ? 760 : 2300) * amount; j++) {
        const a = rand() * PI * 2,
          r = 0.72 + rand() * 0.22
        sand.emit(
          front.x + r * cos(a),
          front.y + r * sin(a),
          front.z - rand() * 0.7,
          cos(a) * 0.38,
          -rand() * 0.4,
          rand() * 0.34,
        )
      }
    }
    for (const [at, event] of [
      [0.32, 'emerge'],
      [3.8, 'think'],
      [7.8, 'unthink'],
      [8.4, 'dive'],
      [12.8, 'gone'],
    ]) {
      if (age >= at && !sent.has(event)) {
        sent.add(event)
        if (event === 'emerge' || event === 'dive') sand.burst(new V(stop.x, base + 0.2, stop.z), 1.15)
        notify(event, age - at)
      }
    }
  }
  return {
    ready,
    tick,
    onEvent(fn) {
      notify = fn
    },
    journey,
    busy: () => !!plan && !plan.sent.has('gone'),
    focus: (out) => out.copy(spine[0]),
    headWorld: (out) => root.localToWorld(out.copy(spine[0]).addScaledVector(up, 0.35)),
    breach(start, dir, { span = 8, speed = 0.35 } = {}) {
      still = { start, dir, t: U.uTime.value, span, speed }
    },
  }
}

export function buildDesert(parent, { portal = false, ph = 4 / 3, lite = false, worm } = {}) {
  init()
  const bed = sandBed(groundAt, lite)
  const root = new T.Group()
  parent.add(root)
  const U = {}
  for (const [k, value] of Object.entries({
    uTime: 0,
    uPx: 1,
    screenH: 720,
    uGust: 0.4,
    uShock: new T.Vector4(0, 0, 0, 0),
    bed: bed.tex,
    bedBox: bed.box,
    uW2L: new T.Matrix4(),
    uCam: new V(),
    sun: SUN,
    heights: tex,
    ph,
    uPortal: +portal,
    castPower: 0,
    shadowPts: Array.from({ length: 12 }, () => new V()),
    uT: 0,
    photo: null,
  }))
    U[k] = { value }
  function mesh(geometry, vertexShader, fragmentShader, opts = {}) {
    const m = new T.Mesh(
      geometry,
      new T.ShaderMaterial({ uniforms: U, vertexShader, fragmentShader, ...opts }),
    )
    root.add(m)
    m.frustumCulled = false
    return m
  }
  const seg = lite ? 280 : 440
  mesh(new T.PlaneGeometry(160, 160, seg, seg).rotateX(-PI / 2).translate(0, 0, -45), terrainVS, terrainFS)
  const sky = mesh(
    new T.SphereGeometry(60, 48, 28),
    `varying vec3 ray;
 void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w*.99999;}`,
    shared + `varying vec3 ray;void main(){gl_FragColor=vec4(skyCol(normalize(ray)),1.);` + finish + '}',
    { side: T.BackSide, depthWrite: false },
  )
  sky.renderOrder = 2
  const occ = new T.Group()
  root.add(occ)
  occ.visible = portal
  for (const [w, h, x, y] of [
    [100, 200, -50.5, 0],
    [100, 200, 50.5, 0],
    [1, 100, 0, 50 + ph / 2],
    [1, 100, 0, -50 - ph / 2],
  ]) {
    const slab = new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({ colorWrite: false, depthWrite: true, side: T.DoubleSide }),
    )
    slab.position.set(x, y, 0)
    slab.renderOrder = -1
    occ.add(slab)
  }
  const sand = particles(root, U, bed, lite),
    animal = creature(root, U, worm, sand, bed, lite)
  let start = null,
    reverse = false,
    photo,
    shards
  function setPhoto(texture) {
    U.photo.value = texture
    if (photo) return
    const fn = `uniform float uT;uniform sampler2D photo;
  float edge(vec2 uv){return .42*uv.x+.23*uv.y+.30*cloud(uv*6.)+.05*rnd(floor(uv*400.));}`
    photo = mesh(
      new T.PlaneGeometry(1, ph),
      `varying vec2 v;
   void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      shared +
        fn +
        `varying vec2 v;void main(){float e=edge(v)-uT;if(e<0.)discard;
   gl_FragColor=texture2D(photo,v);gl_FragColor.rgb+=vec3(1.,.43,.12)*.35*(1.-smoothstep(.0,.05,e));` +
        finish +
        '}',
      { toneMapped: false },
    )
    photo.position.z = 0.002
    let g = new T.BufferGeometry()
    g.setAttribute(
      'position',
      new T.BufferAttribute(Float32Array.from({ length: (lite ? 15000 : 42000) * 3 }, Math.random), 3),
    )
    shards = new T.Points(
      g,
      new T.ShaderMaterial({
        uniforms: U,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        vertexShader:
          shared +
          fn +
          `uniform float ph;varying vec4 rgba;
   void main(){
    vec2 uv=position.xy;float t=uT-edge(uv),r=position.z;
    vec3 p=vec3((uv-.5)*vec2(1.,ph),.008);
    p.x+=t*(.45+r*1.76+.32*sin(uv.y*31.+t*16.));p.y+=t*(sin(r*67.+uv.x*17.)*.76+.43)-t*t*3.;p.z+=t*(.06+r);
    rgba=vec4(texture2D(photo,uv).rgb+vec3(.29,.125,.028),step(.0,t)*(1.-smoothstep(.04,.34,t)));
    gl_PointSize=(1.1+r*2.)*uPx;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
   }`,
        fragmentShader: `varying vec4 rgba;void main(){if(rgba.a<.01)discard;gl_FragColor=rgba;
    #include <colorspace_fragment>
   }`,
      }),
    )
    shards.frustumCulled = false
    root.add(shards)
  }
  return {
    ...animal,
    ...sand,
    U,
    occ,
    setPhoto,
    dissolve(t) {
      start = t
      reverse = false
    },
    reform(t) {
      start = t
      reverse = true
    },
    update(t, dt, camera, renderer) {
      root.updateWorldMatrix(true, false)
      U.uW2L.value.copy(root.matrixWorld).invert()
      camera.getWorldPosition(U.uCam.value).applyMatrix4(U.uW2L.value)
      sky.position.copy(U.uCam.value)
      U.uPx.value = renderer.getPixelRatio()
      U.screenH.value = renderer.domElement.height
      U.uTime.value = t
      // gusts: slow swells with quicker flutter on top
      U.uGust.value = clamp(0.42 + 0.34 * sin(t * 0.61 + 1) * sin(t * 0.23) + 0.2 * sin(t * 1.37) + 0.08 * sin(t * 3.1), 0.05, 1)
      if (photo) {
        let k = start == null ? 0 : clamp((t - start) / 1.8, 0, 1)
        U.uT.value = reverse ? 1 - k : k
        photo.visible = U.uT.value < 1
        shards.visible = U.uT.value > 0 && photo.visible
      }
      animal.tick(t, dt)
      sand.update(dt)
    },
    dispose() {
      bed.dispose()
      root.traverse((o) => {
        o.material?.dispose()
        if (o.material?.vertexShader !== wormVS) o.geometry?.dispose()
      })
      root.removeFromParent()
    },
  }
}
