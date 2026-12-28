// 毛团子长什么样：和 Mac 版 Sources/Fuzz.swift 是同一套算法，三万根毛一根一根长出来，没有图片和模型文件。
// 改了形状、颜色、光，两边要一起改。

import * as THREE from './node_modules/three/build/three.module.js'

const V = (x, y, z) => new THREE.Vector3(x, y, z)
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))

/// 毛色。顶上、底下、背光面、毛尖、腮红各一个颜色，球才有体积。
export const skins = [
  {name: '雾蓝', top: 0xd3e3ff, low: 0x8da6ee, dark: 0x3b4292, tip: 0xf4f8ff, blush: 0xb99cf5},
  {name: '奶白', top: 0xfff4e6, low: 0xe6c9b4, dark: 0x80594f, tip: 0xffffff, blush: 0xf59a8c},
  {name: '樱粉', top: 0xffdce8, low: 0xf48db2, dark: 0x8c2f69, tip: 0xfff3f7, blush: 0xff6f9c},
]

/// 固定的随机数，和 Mac 版同一串，每根毛都长在同一个地方。64 位的 xorshift 拆成高低两半算。
function dice() {
  let hi = 0x9e3779b9, lo = 0x7f4a7c15
  return () => {
    let h = hi ^ (hi << 13 | lo >>> 19), l = lo ^ (lo << 13)
    l ^= l >>> 7 | h << 25; h ^= h >>> 7
    h ^= h << 17 | l >>> 15; l ^= l << 17
    hi = h >>> 0; lo = l >>> 0
    return ((hi % 1000003) * (4294967296 % 1000003) + lo) % 1000003 / 1000003
  }
}

/// 经度、纬度（度）朝哪。正前方是 +z。
function dir(yaw, pitch) { const a = yaw * Math.PI / 180, b = pitch * Math.PI / 180; return V(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)) }
const eye = [dir(-18, -3), dir(18, -3)], cheek = [dir(-34, -15), dir(34, -15)], mouth = dir(0, -11)

function grow() {
  const count = 30000, seg = 3, rows = (seg + 1) * 2, r = dice(), golden = Math.PI * (3 - Math.sqrt(5))
  const on = (i, n) => { const y = 1 - 2 * (i + 0.5) / n, q = Math.sqrt(Math.max(0, 1 - y * y)), a = i * golden; return V(Math.cos(a) * q, y, Math.sin(a) * q) }
  const wild = k => { const x = r() - 0.5, y = r() - 0.5, z = r() - 0.5; return V(x * k, y * k, z * k) }
  const pos = new Float32Array(count * rows * 3), tan = new Float32Array(count * rows * 3), nrm = new Float32Array(count * rows * 4), info = new Float32Array(count * rows * 4), ix = new Uint32Array(count * seg * 6)
  // 先定一批簇，毛尖往自己那簇的方向靠，毛才会一绺一绺的
  const tufts = 1500, tuft = Array.from({length: tufts}, (_, i) => ({at: on(i, tufts), lean: wild(0.26), long: 0.90 + r() * 0.20}))
  const cuts = [[eye[0], 0.135, 0.235, 0.14, 0.55], [eye[1], 0.135, 0.235, 0.14, 0.55], [mouth, 0.085, 0.17, 0.18, 0.30], [dir(0, 3), 0.12, 0.42, 0.50, 0]]
  const apart = (a, b) => Math.acos(clamp(a.dot(b), -1, 1)), up = V(0, 1, 0)
  let v = 0, e = 0
  for (let i = 0; i < count; i++) {
    const n = on(i, count).add(wild(0.03)).normalize()
    let best = 0, near = -2
    const c = Math.trunc((1 - n.y) / 2 * tufts)
    for (let k = Math.max(0, c - 90); k < Math.min(tufts, c + 90); k++) { const d = tuft[k].at.dot(n); if (d > near) { near = d; best = k } }
    // 毛朝四面八方炸开，只略微往下坠：正面看到的是毛尖戳过来，才是个球
    const t = tuft[best], fluff = r(), down = V(1e-4, -1, 0).addScaledVector(n, n.y).normalize()
    let trim = 1
    const part = V(0, 0, 0)
    for (const [at, a, b, short, comb] of cuts) {   // 眼睛和嘴的位置剪短，边上的毛留着，会盖过来一点；眉心也修短，不然看着凶
      const d = apart(n, at)
      trim = Math.min(trim, smooth(a, b, d) * (1 - short) + short)
      part.addScaledVector(n.clone().sub(at).add(V(1e-4, 0, 0)).normalize(), (1 - smooth(a, b, d)) * comb)
    }
    const len = 0.240 * t.long * (0.78 + 0.34 * r()) * (fluff > 0.94 ? 1.18 : 1) * trim   // 零星几根翘出来的，边缘才不死板
    const root = n.clone().multiplyScalar(0.985)
    const free = n.clone().addScaledVector(down, 0.32).addScaledVector(n.clone().cross(up), 0.10).add(t.lean).add(wild(0.20 + fluff * 0.18)).add(part).normalize().multiplyScalar(len).add(root)
    const pull = t.at.clone().addScaledVector(t.lean, 0.5).addScaledVector(down, 0.07).normalize().multiplyScalar(1 + len * 0.94).sub(free)
    const tip = free.addScaledVector(pull, 0.26 * trim * trim); tip.y -= len * 0.03
    const wide = 0.0100 + r() * 0.0060, tone = r()
    // 大于 0 是腮红，小于 0 是眼窝
    const pink = Math.max(...cheek.map(x => 1 - smooth(0.08, 0.34, apart(n, x)))) - Math.max(...eye.map(x => 1 - smooth(0.10, 0.25, apart(n, x))))
    // 从 root 朝 n 长出来，弯向 tip
    const m = root.clone().addScaledVector(n, tip.distanceTo(root) * 0.45), base = v
    for (let k = 0; k <= seg; k++) {
      const u = k / seg, a = root.clone().lerp(m, u), b = m.clone().lerp(tip, u), g = b.clone().sub(a).addScaledVector(n, 1e-4).normalize(), p = a.lerp(b, u)
      for (const s of [-1, 1]) {
        p.toArray(pos, v * 3); g.toArray(tan, v * 3)
        nrm.set([n.x, n.y, n.z, trim], v * 4); info.set([u, s * wide * (1 - u * u * 0.88), tone, pink], v * 4)
        v++
      }
      if (k < seg) { const q = base + k * 2; ix.set([q, q + 1, q + 2, q + 1, q + 3, q + 2], e); e += 6 }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('tangentDir', new THREE.BufferAttribute(tan, 3))
  g.setAttribute('ball', new THREE.BufferAttribute(nrm, 4)); g.setAttribute('info', new THREE.BufferAttribute(info, 4))
  g.setIndex(new THREE.BufferAttribute(ix, 1))
  return g
}

/// 怎么受光：左上主光、右后轮廓光、底下压暗。n 是球面朝向，u 是在毛的哪一段。算的都是线性颜色，最后再转。
const light = `
  uniform vec3 top, low, dark, tip, blush; uniform vec2 socket;
  vec4 shade(float u, float tone, float pink, float side, vec3 n, vec3 h) {
    vec3 v = normalize(vec3(0.0, 0.20, 0.98)), l = normalize(vec3(-0.52, 0.74, 0.60));
    float nl = dot(normalize(n + h * 0.25), l);
    vec3 c = mix(low, top, smoothstep(-0.75, 0.85, n.y - n.x * 0.25)) * (0.95 + tone * 0.10);
    c = mix(c, blush, clamp(pink, 0.0, 1.0) * 0.45 * smoothstep(0.2, 0.9, u));
    vec3 lit = mix(dark, c, smoothstep(-0.55, 0.80, nl));
    lit = mix(lit * mix(vec3(0.80), c, 0.35), lit, smoothstep(0.0, 0.80, u));
    lit *= mix(0.42, 1.0, smoothstep(-1.0, -0.10, n.y));
    lit += tip * pow(clamp(nl, 0.0, 1.0), 4.0) * 0.20 * smoothstep(0.3, 1.0, u);
    float edge = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.2);
    lit += tip * edge * smoothstep(0.2, 1.0, u) * (0.55 * clamp(dot(n, normalize(vec3(0.80, 0.42, -0.42))), 0.0, 1.0) + 0.16 * clamp(n.y + 0.3, 0.0, 1.0));
    lit *= 1.0 - (side < 0.0 ? socket.x : socket.y) * clamp(-pink, 0.0, 1.0) * mix(0.70, 0.46, u);
    return vec4(lit, 1.0);
  }`

export class Puff {
  constructor() {
    this.scene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(30, 124 / 112, 1, 100)
    this.camera.position.set(0.20, 1.58, 6.87); this.camera.lookAt(0.20, 0.18, 0)
    this.lag = 0; this.eyes = [0, 0]; this.turn = [0, 0]; this.was = {roll: 0, t: 0}
    const color = () => ({value: new THREE.Color()})
    this.look = {top: color(), low: color(), dark: color(), tip: color(), blush: color(), socket: {value: new THREE.Vector2(1, 1)}, push: {value: 0}, time: {value: 0}, gaze: {value: new THREE.Vector2()}}

    const hair = new THREE.ShaderMaterial({
      uniforms: this.look, side: THREE.DoubleSide,
      vertexShader: `
        attribute vec3 tangentDir; attribute vec4 ball, info;
        uniform float push, time;
        varying vec3 vn, vd; varying vec4 vi;
        void main() {
          float u = info.x, ph = ball.x * 3.1 + ball.y * 2.3 + ball.z * 1.7;
          vec3 air = vec3(sin(time * 1.3 + ph), 0.35 * sin(time * 1.7 + ph * 1.3), cos(time * 1.1 + ph * 0.8)) * 0.022;
          vec3 p = position + (vec3(push, 0.0, 0.0) + air) * u * u * ball.w;
          vec3 from = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          p += normalize(cross(tangentDir, normalize(from - p)) + vec3(1e-5, 0.0, 0.0)) * info.y;
          vn = normalize(mat3(modelMatrix) * ball.xyz); vd = normalize(mat3(modelMatrix) * tangentDir);
          vi = vec4(u, info.z, info.w, ball.x);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `${light}
        varying vec3 vn, vd; varying vec4 vi;
        void main() { gl_FragColor = shade(vi.x, vi.y, vi.z, vi.w, normalize(vn), normalize(vd));
          #include <colorspace_fragment>
        }`,
    })
    // 毛底下那颗深色的芯，跟毛一套光，缝里才不会透
    const core = new THREE.ShaderMaterial({
      uniforms: this.look,
      vertexShader: 'varying vec3 vn; void main() { vn = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `${light}
        varying vec3 vn;
        void main() { vec3 n = normalize(vn); gl_FragColor = shade(0.12, 0.5, 0.0, 0.0, n, n);
          #include <colorspace_fragment>
        }`,
    })
    // 眼珠：深棕的玻璃珠子，上沿被毛挡着发暗，底下透一点光
    const iris = new THREE.ShaderMaterial({
      uniforms: this.look,
      vertexShader: 'varying vec3 vn, vp; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vn = normalMatrix * normal; vp = p.xyz; gl_Position = projectionMatrix * p; }',
      fragmentShader: `
        uniform vec2 gaze; varying vec3 vn, vp;
        void main() {
          vec3 n = normalize(vn), v = normalize(-vp), r = reflect(-v, n);
          float pupil = smoothstep(0.60, 0.80, dot(n, normalize(vec3(gaze * 0.75, 0.80))));   // 大瞳孔朝鼠标那边偏，另一边露出棕色
          vec3 c = mix(vec3(0.190, 0.072, 0.034) * mix(1.15, 0.55, smoothstep(-0.8, 0.8, n.y)), vec3(0.007, 0.004, 0.004), pupil);
          c *= mix(1.0, 0.25, smoothstep(0.55, 0.95, length(n.xy)));
          c += vec3(1.0, 0.98, 0.95) * smoothstep(0.925, 0.955, dot(r, normalize(vec3(-0.50, 0.50, 0.70))));
          c += vec3(1.0, 0.80, 0.70) * 0.035 * smoothstep(0.86, 0.99, dot(r, normalize(vec3(0.42, -0.62, 0.66))));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    })
    const ink = new THREE.MeshBasicMaterial({color: 0x2a1b16})

    this.shade = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 1.9), new THREE.MeshBasicMaterial({map: blob(), transparent: true, depthWrite: false}))
    this.shade.position.set(0.10, -1.13, 0.05); this.shade.rotation.x = -Math.PI / 2; this.shade.renderOrder = -1
    this.fluff = new THREE.Group(); this.fluff.rotation.order = 'ZYX'
    const fur = new THREE.Mesh(grow(), hair); fur.frustumCulled = false
    this.fluff.add(fur, new THREE.Mesh(new THREE.SphereGeometry(0.985, 96, 64), core))
    this.open = []; this.smile = []
    for (let i = 0; i < 2; i++) {
      const o = new THREE.Group(), b = new THREE.Mesh(new THREE.SphereGeometry(0.142, 48, 32), iris); b.scale.set(1, 1.14, 0.92); o.add(b)
      const m = arc(ink)
      this.open.push(o); this.smile.push(m); this.fluff.add(o, m)
    }
    for (const s of [-1, 1]) { const m = arc(ink); stick(m, dir(s * 3.1, -10.5), 1.085); m.scale.set(0.48, -0.48, 0.62); this.fluff.add(m) }   // 小嘴：两道小弧拼成 ω
    this.scene.add(this.shade, this.fluff)
  }

  wear(i) { for (const k of ['top', 'low', 'dark', 'tip', 'blush']) this.look[k].value.set(skins[i][k]) }

  /// t 是几秒了；look 是鼠标在哪个方向（x 右 y 上，越远越接近 1）；wink 是左右眼有没有被点；still 是不要动。
  set(t, look, wink, still = false) {
    // 闲着：喘气、左右滚、隔几秒眨一下
    const s = still ? 1 : t, squash = 1 + Math.sin(s * 2.0) * 0.018, yaw = Math.sin(s * 0.45) * 0.08, pitch = Math.sin(s * 0.61) * 0.03, roll = Math.sin(s * 0.8) * 0.13, shut = s % 4.1 < 0.13
    // 身子动，毛慢半拍：往反方向甩，再晃回来
    const dt = clamp(t - this.was.t, 1 / 120, 0.2), vr = (roll - this.was.roll) / dt
    this.lag += (clamp(vr * 0.050, -0.20, 0.20) - this.lag) * Math.min(1, dt * 11); this.was = {roll, t}
    // 眼珠先转过去，身子慢半拍跟着扭
    for (const k of [0, 1]) { this.eyes[k] += (look[k] - this.eyes[k]) * Math.min(1, dt * 14); this.turn[k] += (look[k] - this.turn[k]) * Math.min(1, dt * 5) }
    const [ex, ey] = this.eyes, [tx, ty] = this.turn, line = wink.map(w => w || shut)
    this.look.gaze.value.set(ex, ey); this.look.push.value = this.lag; this.look.time.value = still ? 1 : t
    this.look.socket.value.set(line[0] ? 0.25 : 1, line[1] ? 0.25 : 1)

    const q = 1 + (1 - squash) * 0.62   // 压扁了就往两边摊，体积不变
    this.fluff.scale.set(q, squash, q); this.fluff.position.set(-roll * 1.1, -(1 - squash) * 1.08, 0); this.fluff.rotation.set(pitch - ty * 0.45, yaw + tx * 0.70, roll)
    for (const i of [0, 1]) {
      // 自己眨眼是一道往下弯的线，被点了抛媚眼是往上弯的
      const a = (i ? 18 : -18) + ex * 3.0, b = ey * 2.5
      this.open[i].visible = !line[i]; stick(this.open[i], dir(a, -3 + b), 1)
      this.smile[i].visible = line[i]; stick(this.smile[i], dir(a, -5.5 + b), 1.085); this.smile[i].scale.set(1, shut && !wink[i] ? -0.5 : 1, 1)
    }
    this.shade.position.x = 0.10 - roll * 1.1; this.shade.scale.set(q, q, 1)
  }
}

/// 贴在球面上，正面朝外。
function stick(o, d, r) { o.position.copy(d).multiplyScalar(r); o.quaternion.setFromUnitVectors(V(0, 0, 1), d) }

/// 一道圆头的小弧。
function arc(ink) {
  const g = new THREE.Group(), r = 0.125, e = 0.30, thick = 0.036, bend = new THREE.Mesh(new THREE.TorusGeometry(r, thick, 16, 32, Math.PI - 2 * e), ink)
  bend.rotation.z = e; g.add(bend)
  for (const s of [-1, 1]) { const b = new THREE.Mesh(new THREE.SphereGeometry(thick, 16, 12), ink); b.position.set(s * Math.cos(e) * r, Math.sin(e) * r, 0); g.add(b) }
  return g
}

/// 脚下的影子。
function blob() {
  const c = document.createElement('canvas'); c.width = c.height = 256
  const x = c.getContext('2d'), g = x.createRadialGradient(128, 128, 0, 128, 128, 128)
  for (const [at, a] of [[0, 0.62], [0.24, 0.40], [0.52, 0.13], [0.78, 0.03], [1, 0]]) g.addColorStop(at, `rgba(0,0,0,${a})`)
  x.fillStyle = g; x.fillRect(0, 0, 256, 256)
  return new THREE.CanvasTexture(c)
}

// MARK: 放到窗口里

const renderer = new THREE.WebGLRenderer({canvas: document.querySelector('canvas'), alpha: true, antialias: true})
const puff = new Puff(), calm = matchMedia('(prefers-reduced-motion: reduce)')
let now = {on: true, skin: 0, look: [0, 0], wink: [false, false]}, frames = 0, size = ''

function draw() {
  if (!now.on) return
  const s = `${innerWidth} ${innerHeight} ${devicePixelRatio}`
  if (s !== size) { size = s; renderer.setPixelRatio(devicePixelRatio); renderer.setSize(innerWidth, innerHeight) }   // 拖到缩放不一样的屏幕上，跟着变清楚
  puff.wear(now.skin)
  puff.set(performance.now() / 1000, calm.matches ? [0, 0] : now.look, now.wink, calm.matches)
  renderer.render(puff.scene, puff.camera)
  frames++
}
window.pet?.state(s => { now = s })
let timer = setInterval(draw, 1000 / 24)
addEventListener('pointerdown', e => { if (e.button === 0) { document.body.setPointerCapture(e.pointerId); window.pet?.grab() } })
for (const k of ['pointerup', 'pointercancel']) addEventListener(k, () => window.pet?.drop())
addEventListener('contextmenu', e => { e.preventDefault(); window.pet?.menu() })

/// 走查用：看看现在什么样、画了几帧；按说明图的摆法画一排。
window.check = {
  now: () => ({...now, frames, gpu: renderer.getContext().getParameter(renderer.getContext().VERSION)}),
  faces() {
    clearInterval(timer)
    const all = [[[0, 0], [false, false]], [[-0.9, 0.1], [false, false]], [[0.65, 0.65], [false, false]], [[0, 0], [true, false]], [[0, 0], [false, true]]], w = 300, h = 270
    const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = w * all.length; c.height = h * 3
    renderer.setPixelRatio(1); renderer.setSize(w, h)
    puff.camera.aspect = w / h; puff.camera.updateProjectionMatrix()
    ;['#e3e8ee', '#e9e4db', '#2a2c34'].forEach((bg, r) => { puff.wear(r); all.forEach(([look, wink], i) => {
      for (let k = 0; k < 60; k++) { const d = (k - 59) / 40; puff.set(1 + d, look, wink) }
      x.fillStyle = bg; x.fillRect(i * w, r * h, w, h)
      renderer.render(puff.scene, puff.camera); x.drawImage(renderer.domElement, i * w, r * h)
    }) })
    return c.toDataURL()
  },
}
