// 毛团子长什么样：和 Mac 版 Sources/Fuzz.swift 是同一套算法，三万根毛一根一根长出来，没有图片和模型文件。
// 改了形状、颜色、光，两边要一起改。

import * as THREE from './node_modules/three/build/three.module.js'
import {Rabbit} from './rabbit.js'
import {Desk, side, tap} from './desk.js'
import {pack, dress, grades} from './pack.js'
import {CALM, Feel} from './feel.js'

const V = (x, y, z) => new THREE.Vector3(x, y, z)
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))

/// 毛色。顶上、底下、背光面、毛尖、腮红各一个颜色，球才有体积。pop 是打字时蹦出来的字；line 是嘴巴和闭上的眼睛，毛深的用浅色，不然看不见。
export const skins = [
  {name: '雾蓝', top: 0xd3e3ff, low: 0x8da6ee, dark: 0x3b4292, tip: 0xf4f8ff, blush: 0xb99cf5, pop: 0x3d63f2},
  {name: '奶白', top: 0xfff4e6, low: 0xe6c9b4, dark: 0x80594f, tip: 0xffffff, blush: 0xf59a8c, pop: 0xd07a52},
  {name: '樱粉', top: 0xffdce8, low: 0xf48db2, dark: 0x8c2f69, tip: 0xfff3f7, blush: 0xff6f9c, pop: 0xee4f86},
  {name: '长毛兔', rabbit: true, pop: 0xe56a62},
  {name: '银灰', top: 0xeef1f5, low: 0xaab3c0, dark: 0x4a5362, tip: 0xffffff, blush: 0xe8a9b6, pop: 0x6f7f96},
  {name: '石墨', top: 0x7c828e, low: 0x434853, dark: 0x121419, tip: 0xc3c9d4, blush: 0xa0707c, pop: 0x5b6472, line: 0xd9dee7},
  {name: '香槟金', top: 0xf8e6c0, low: 0xd0a566, dark: 0x6a4520, tip: 0xfffaea, blush: 0xf2a27e, pop: 0xb8842f},
  {name: '焦糖', top: 0xeab98c, low: 0xb36d3c, dark: 0x48220f, tip: 0xffe6ca, blush: 0xf08a6a, pop: 0xb0622b},
  {name: '鼠尾草', top: 0xdde8d3, low: 0x94ad89, dark: 0x3a4f3f, tip: 0xf6fbf1, blush: 0xecb29c, pop: 0x5b8a57},
  {name: '祖母绿', top: 0x4a9a80, low: 0x14513f, dark: 0x04201a, tip: 0xa8dcc6, blush: 0x5fae8c, pop: 0x1d7d63, line: 0xd3f0e2},
  {name: '烟紫', top: 0xe0d5e9, low: 0x9b8bb3, dark: 0x43385a, tip: 0xf8f4fb, blush: 0xdca2c4, pop: 0x7e67ad},
  {name: '酒红', top: 0xb9495f, low: 0x6e1830, dark: 0x2a0615, tip: 0xeba3ae, blush: 0xd9535f, pop: 0xa32748, line: 0xffd9d6},
  {name: '午夜蓝', top: 0x4d64a8, low: 0x1b2b62, dark: 0x070c26, tip: 0xa9bcf0, blush: 0x6d6cc4, pop: 0x3a55b8, line: 0xd4deff},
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

/// 一把毛攒成一个网格。
class Coat {
  constructor(count, seg = 3) {
    this.seg = seg; this.v = 0; this.e = 0
    const n = count * (seg + 1) * 2
    this.pos = new Float32Array(n * 3); this.tan = new Float32Array(n * 3); this.nrm = new Float32Array(n * 4); this.info = new Float32Array(n * 4); this.ix = new Uint32Array(count * seg * 6)
  }
  /// 从 root 朝 n 长出来，弯向 tip。lit 是按哪个朝向受光；kind 是哪种颜色的毛，见 light 里的 tint。
  hair(root, n, tip, {wide, tone, pink = 0, loose = 1, kind = 0, lit = n}) {
    const m = root.clone().addScaledVector(n, tip.distanceTo(root) * 0.45), base = this.v
    for (let k = 0; k <= this.seg; k++) {
      const u = k / this.seg, a = root.clone().lerp(m, u), b = m.clone().lerp(tip, u), g = b.clone().sub(a).addScaledVector(n, 1e-4).normalize(), p = a.lerp(b, u)
      for (const s of [-1, 1]) {
        p.toArray(this.pos, this.v * 3); g.toArray(this.tan, this.v * 3)
        this.nrm.set([lit.x, lit.y, lit.z, loose], this.v * 4); this.info.set([u, s * wide * (1 - u * u * 0.88), tone + kind * 2, pink], this.v * 4)
        this.v++
      }
      if (k < this.seg) { const q = base + k * 2; this.ix.set([q, q + 1, q + 2, q + 1, q + 3, q + 2], this.e); this.e += 6 }
    }
  }
  mesh() {
    return pack({position: [this.pos, 3], tangentDir: [this.tan, 3], ball: [this.nrm, 4], info: [this.info, 4]}, this.ix, Uint32Array.from({length: this.ix.length / 3 / this.seg}, (_, i) => i % 2 ? this.seg : i * (this.seg + 1)))
  }
}

const golden = Math.PI * (3 - Math.sqrt(5))
const on = (i, n) => { const y = 1 - 2 * (i + 0.5) / n, q = Math.sqrt(Math.max(0, 1 - y * y)), a = i * golden; return V(Math.cos(a) * q, y, Math.sin(a) * q) }
const apart = (a, b) => Math.acos(clamp(a.dot(b), -1, 1))

/// 身上的毛；爪子是同一套，毛少一点、粗一点，没有眼睛嘴巴。
function grow(count = 30000, paw = false) {
  const coat = new Coat(count), r = dice(), up = V(0, 1, 0)
  const wild = k => { const x = r() - 0.5, y = r() - 0.5, z = r() - 0.5; return V(x * k, y * k, z * k) }
  // 先定一批簇，毛尖往自己那簇的方向靠，毛才会一绺一绺的
  const tufts = count / 20, tuft = Array.from({length: tufts}, (_, i) => ({at: on(i, tufts), lean: wild(0.26), long: 0.90 + r() * 0.20}))
  const cuts = paw ? [] : [[eye[0], 0.135, 0.235, 0.14, 0.55], [eye[1], 0.135, 0.235, 0.14, 0.55], [mouth, 0.085, 0.17, 0.18, 0.30], [dir(0, 3), 0.12, 0.42, 0.50, 0]]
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
    const wide = (0.0100 + r() * 0.0060) * Math.sqrt(30000 / count), tone = r()
    // 大于 0 是腮红，小于 0 是眼窝
    const pink = paw ? 0 : Math.max(...cheek.map(x => 1 - smooth(0.08, 0.34, apart(n, x)))) - Math.max(...eye.map(x => 1 - smooth(0.10, 0.25, apart(n, x))))
    coat.hair(root, n, tip, {wide, tone, pink, loose: trim})
  }
  return coat.mesh()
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
    this.look = {top: color(), low: color(), dark: color(), tip: color(), blush: color(), socket: {value: new THREE.Vector2(1, 1)}, push: {value: 0}, time: {value: 0}, gaze: {value: new THREE.Vector2()}, len: {value: 1}, fat: {value: 1}}

    const hair = new THREE.ShaderMaterial({
      uniforms: this.look, side: THREE.DoubleSide,
      vertexShader: `
        attribute vec3 tangentDir; attribute vec4 ball, info;
        uniform float push, time, len, fat;
        varying vec3 vn, vd; varying vec4 vi;
        void main() {
          float u = info.x, ph = ball.x * 3.1 + ball.y * 2.3 + ball.z * 1.7;
          vec3 air = vec3(sin(time * 1.3 + ph), 0.35 * sin(time * 1.7 + ph * 1.3), cos(time * 1.1 + ph * 0.8)) * 0.022;
          float grow = len > 1.0 ? 1.0 + (len - 1.0) * ball.w * ball.w : len;   // 眼睛嘴边上剪短了的，调长时不跟着长
          vec3 root = ball.xyz * 0.985, p = root + (position - root) * grow + (vec3(push, 0.0, 0.0) + air) * u * u * ball.w * grow;
          p.y -= max(grow - 1.0, 0.0) * u * u * 0.09;   // 长了就坠一点
          vec3 from = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          p += normalize(cross(tangentDir, normalize(from - p)) + vec3(1e-5, 0.0, 0.0)) * info.y * fat;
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
    const iris = glass(this.look)
    const ink = this.ink = new THREE.MeshBasicMaterial()

    this.shade = shadow()
    this.shade.position.set(0.10, -1.13, 0.05); 
    this.fluff = new THREE.Group(); this.fluff.rotation.order = 'ZYX'
    const fur = new THREE.Mesh(grow(), hair); fur.frustumCulled = false
    this.fluff.add(fur, new THREE.Mesh(new THREE.SphereGeometry(0.985, 96, 64), core))
    this.open = []; this.smile = []
    for (let i = 0; i < 2; i++) {
      const o = new THREE.Group(), b = new THREE.Mesh(new THREE.SphereGeometry(0.142, 48, 32), iris); b.scale.set(1, 1.14, 0.92); o.add(b)
      const m = arc(ink)
      this.open.push(o); this.smile.push(m); this.fluff.add(o, m)
    }
    this.lips = [-1, 1].map(s => { const m = arc(ink); stick(m, dir(s * 3.1, -10.5), 1.085); m.scale.set(0.48, -0.48, 0.62); this.fluff.add(m); return m })   // 小嘴：两道小弧拼成 ω
    this.gape = new THREE.Mesh(new THREE.SphereGeometry(0.1, 32, 24), new THREE.MeshBasicMaterial({color: 0x5b1f2b})); stick(this.gape, dir(0, -13.5), 1.06); this.gape.visible = false; this.fluff.add(this.gape)   // 打哈欠张开的嘴
    const soft = grow(2400, true), ball = new THREE.SphereGeometry(0.985, 32, 24)
    this.paws = [0, 1].map(() => { const o = new THREE.Group(), m = new THREE.Mesh(soft, hair); m.frustumCulled = false; o.add(m, new THREE.Mesh(ball, core)); o.visible = false; return o })
    this.desk = new Desk([0.02, -1.02, 1.55], 2.05, 0.42)
    this.scene.add(this.shade, this.fluff, ...this.paws, this.desk.group)
  }

  wear(i) { for (const k of ['top', 'low', 'dark', 'tip', 'blush']) this.look[k].value.set(skins[i][k]); this.ink.color.set(skins[i].line ?? 0x2a1b16); this.desk.wear(skins[i].low, 0xfffaf2, skins[i].blush) }

  /// 毛长到原来的几倍、眼睛什么颜色。只有毛球能调，兔子就是那一只的样子。
  groom(fur, eye) { this.look.len.value = fur; stain(this.look, eye) }

  /// t 是几秒了；look 是鼠标在哪个方向（x 右 y 上，越远越接近 1）；wink 是左右眼有没有被点；still 是不要动。
  /// 最后那个是心情，见 feel.js。
  set(t, look, wink, still = false, {pat, side, yawn, doze, start} = CALM) {
    if (still) { side = [0, 0]; start = 0 }
    look = look.map(x => x * (1 - doze) * (1 - pat))   // 睡着、被摸的时候不跟鼠标
    // 闲着：喘气、左右滚、隔几秒眨一下。睡着了喘得又慢又深，不滚了，塌下去一点；被摸就往手那边拱，舒服得直晃
    const s = still ? 1 : t, squash = 1 + Math.sin(s * 2.0) * 0.018 * (1 - doze) + (Math.sin(s * 1.05) * 0.028 - 0.035) * doze + yawn * 0.045 + start * 0.06 - pat * 0.02
    const yaw = Math.sin(s * 0.45) * 0.08 * (1 - doze), pitch = Math.sin(s * 0.61) * 0.03 - yawn * 0.13 + doze * 0.07 - side[1] * 0.12, roll = Math.sin(s * 0.8) * 0.13 * (1 - doze) - side[0] * 0.15 + (still ? 0 : Math.sin(t * 7.5) * 0.030 * pat), shut = s % 4.1 < 0.13
    // 身子动，毛慢半拍：往反方向甩，再晃回来
    const dt = clamp(t - this.was.t, 1 / 120, 0.2), vr = (roll - this.was.roll) / dt
    this.lag += (clamp(vr * 0.050, -0.20, 0.20) - this.lag) * Math.min(1, dt * 11); this.was = {roll, t}
    // 眼珠先转过去，身子慢半拍跟着扭
    for (const k of [0, 1]) { this.eyes[k] += (look[k] - this.eyes[k]) * Math.min(1, dt * 14); this.turn[k] += (look[k] - this.turn[k]) * Math.min(1, dt * 5) }
    const [ex, ey] = this.eyes, [tx, ty] = this.turn, line = wink.map(w => w || shut || pat > 0.5 || yawn > 0.4 || doze > 0.5)
    this.look.gaze.value.set(ex, ey); this.look.push.value = this.lag; this.look.time.value = still ? 1 : t
    const pit = 0.25 * (1 - Math.max(pat, yawn, doze)); this.look.socket.value.set(line[0] ? pit : 1, line[1] ? pit : 1)   // 眼窝：闭着就淡掉，闭得久的干脆没有

    const q = 1 + (1 - squash) * 0.62   // 压扁了就往两边摊，体积不变
    const x = -roll * 1.1
    this.fluff.scale.set(q, squash, q); this.fluff.position.set(x, -(1 - squash) * 1.08, 0); this.fluff.rotation.set(pitch - ty * 0.45, yaw + tx * 0.70, roll)
    for (const i of [0, 1]) {
      // 自己眨眼、睡着是一道往下弯的线，被点了抛媚眼、被摸舒服了是往上弯的
      const a = (i ? 18 : -18) + ex * 3.0, b = -3 + ey * 2.5
      this.open[i].visible = !line[i]; stick(this.open[i], dir(a, b), 1)
      this.smile[i].visible = line[i]; stick(this.smile[i], dir(a, b - 2.5), 1.085); this.smile[i].scale.set(1, (shut || pat <= 0.5) && !wink[i] ? -0.5 : 1, 1)
    }
    for (const m of this.lips) m.visible = yawn < 0.15
    this.gape.visible = yawn >= 0.15; this.gape.scale.set(0.75 + yawn * 0.25, Math.max(yawn, 0.01) * 1.25, 0.45)
    // 打字：两只爪子从身子底下伸出来，轮着敲
    this.desk.set(t); this.fluff.position.y -= this.desk.nod(t) * 0.035
    this.paws.forEach((o, i) => {
      const k = this.desk.out, p = this.desk.paw(i, t); o.visible = k > 0.02
      o.position.set(i ? 0.42 : -0.42, -0.75, 0.55).lerp(p.add(V(0, 0.11, -0.22)), k); o.scale.set(0.175, 0.155, 0.200).multiplyScalar(0.4 + 0.6 * k)
    })
    this.shade.position.x = 0.10 + x; this.shade.scale.set(q, q, 1)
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

/// 眼珠：深棕的玻璃珠子，上沿被毛挡着发暗，底下透一点光。
const glass = (uniforms, brown = 1) => { uniforms.tint = {value: new THREE.Color()}; uniforms.wide = {value: 0}; stain(uniforms, null, brown); return new THREE.ShaderMaterial({
      uniforms,
      vertexShader: 'varying vec3 vn, vp; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vn = normalMatrix * normal; vp = p.xyz; gl_Position = projectionMatrix * p; }',
      fragmentShader: `
        uniform vec2 gaze; uniform vec3 tint; uniform float wide; varying vec3 vn, vp;
        void main() {
          vec3 n = normalize(vn), v = normalize(-vp), r = reflect(-v, n);
          float pupil = smoothstep(wide, wide + 0.20, dot(n, normalize(vec3(gaze * 0.75, 0.80))));   // 大瞳孔朝鼠标那边偏，另一边露出眼睛的颜色
          vec3 c = mix(tint * mix(1.15, 0.55, smoothstep(-0.8, 0.8, n.y)), vec3(0.007, 0.004, 0.004), pupil);
          c *= mix(1.0, 0.25, smoothstep(0.55, 0.95, length(n.xy)));
          c += vec3(1.0, 0.98, 0.95) * smoothstep(0.925, 0.955, dot(r, normalize(vec3(-0.50, 0.50, 0.70))));
          c += vec3(1.0, 0.80, 0.70) * 0.035 * smoothstep(0.86, 0.99, dot(r, normalize(vec3(0.42, -0.62, 0.66))));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    }) }
/// 眼睛什么颜色；null 是原来的深棕，brown 是棕得多亮。另外挑了颜色，瞳孔就收小一点，不然看不见。
const stain = (look, eye, brown = 1) => { if (eye === null) look.tint.value.setRGB(0.190 * brown, 0.072 * brown, 0.034 * brown); else look.tint.value.set(eye).multiplyScalar(1.1); look.wide.value = eye === null ? 0.60 : 0.76 }
const shadow = () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 1.9), new THREE.MeshBasicMaterial({map: blob(), transparent: true, depthWrite: false})); m.rotation.x = -Math.PI / 2; m.renderOrder = -1; return m }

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
const calm = matchMedia('(prefers-reduced-motion: reduce)')
let made = {}
const feel = new Feel()
renderer.domElement.addEventListener('webglcontextrestored', () => { made = {} })   // 显卡重启过，毛的数据没了，重新长
/// 毛球和兔子各长一次毛，用到才长。
const puffFor = (skin, fur = now.fur, eye = now.eye, q = now.quality) => { const k = !!skins[skin].rabbit, p = made[k] ??= k ? new Rabbit({iris: glass, shade: shadow}) : new Puff(); p.wear(skin); p.groom?.(fur, eye); if (p.grade !== q) { p.grade = q; p.look.fat.value = grades[q].fat; dress(p.scene, q) } return p }
let now = {on: true, skin: 0, color: null, size: 1, fur: 1, eye: null, quality: 2, look: [0, 0], wink: [false, false], pat: false, side: [0, 0], nap: false, pad: {l: 0, t: 0, r: 0, b: 0}}, frames = 0, size = ''

function draw() {
  if (!now.on) return
  const k = devicePixelRatio * (skins[now.skin].rabbit ? grades[now.quality].rabbit : 1), s = `${innerWidth} ${innerHeight} ${k}`   // 兔子的毛太细，按两倍大小画再缩回去才软
  if (s !== size) { size = s; renderer.setPixelRatio(k); renderer.setSize(innerWidth, innerHeight) }   // 拖到缩放不一样的屏幕上，跟着变清楚
  const puff = puffFor(now.skin), m = now.pad, w = innerWidth - m.l - m.r, h = innerHeight - m.t - m.b
  puff.camera.aspect = w / h; puff.camera.setViewOffset(w, h, -m.l, -m.t, innerWidth, innerHeight)   // 多留的那一圈不改变它的大小和位置
  const t = performance.now() / 1000; feel.step(t, now.pat, now.side, now.nap)
  puff.set(t, calm.matches ? [0, 0] : now.look, now.wink, calm.matches, feel)
  renderer.render(puff.scene, puff.camera)
  frames++; float(t); pace()
}
/// 一秒画几次，按画质来；睡熟了喘得慢，八次就够，省电。
let rate = 0, timer
function pace() { const r = now.nap && feel.doze > 0.98 ? 8 : grades[now.quality].fps; if (r !== rate) { rate = r; clearInterval(timer); timer = setInterval(draw, 1000 / r) } }
let told = false, soon = 0, posed = {}
window.pet?.state(s => {
  const same = s.color === now.color && s.size === now.size; now = {...s, ...posed}; pace()
  if (told && !same && s.on && s.type) soon ||= setTimeout(() => { soon = 0; pop('h', 'A') }, 120)   // 在挑颜色、大小：蹦一个看看
  told = true
})

/// 打了一个字：键盘上敲一下，头顶蹦出来一个。左边的键从左边蹦，右边的从右边。
/// 字有几种大小，和 main.js 里的名字对着。颜色没另外挑就跟着毛色；边上描一圈细的反色，什么背景上都看得清。
const sizes = [15, 20, 26, 32]
const bright = c => (c >> 16) * 0.299 + (c >> 8 & 255) * 0.587 + (c & 255) * 0.114 > 150
/// 字没有底，叠在一起就糊了，所以分几条道，挑离那个键最近、刚才没人用过的；都用过就用最早用的，旧字还没飘开、会撞上的就顶掉。长的（像 Ctrl+C）小一号，占三条。
const lanes = []; let nth = 0
function lane(want, n, r, t) {
  const last = i => { let m = -99; for (let k = i - r; k <= i + r; k++) m = Math.max(m, lanes[k] ?? -99); return m }
  const all = Array.from({length: n - 2 * r}, (_, i) => i + r).sort((a, b) => Math.abs(a - want) - Math.abs(b - want))
  const at = all.find(i => t - last(i) > 0.7) ?? all.reduce((a, b) => last(b) < last(a) ? b : a)
  for (let k = at - r; k <= at + r; k++) lanes[k] = t
  return at
}
function type({key, text}) {
  tap(key, performance.now() / 1000); pop(key, text)
}
function pop(key, text) {
  const t = performance.now() / 1000
  const [x, y, far, rise] = skins[now.skin].rabbit ? [82, 50, 66, -34] : [53, 14, 44, -30], px = sizes[now.size], step = px * 1.1, n = Math.floor(far * 2 / step) + 1, ink = now.color ?? skins[now.skin].pop, o = document.createElement('span'), all = document.querySelectorAll('.pop'), r = [...text].length > 1 ? 1 : 0, mid = (n - 1) / 2, at = lane(mid + side(key) * mid, n, r, t)
  for (const p of all) if (t - p.born < Math.max(px, p.px) / 55 && Math.abs(p.at - at) <= p.reach + r) p.remove()
  Object.assign(o, {className: 'pop', textContent: text, born: t, px, at, reach: r})
  o.style.cssText = `left: ${now.pad.l + x + (at - mid) * step}px; top: ${now.pad.t + y + [0, -5, 3][nth++ % 3]}px; --rise: ${rise}px; --ink: #${ink.toString(16).padStart(6, '0')}; --rim: ${bright(ink) ? '#000b' : '#fff'}; font-size: ${r ? px * 0.75 : px}px`
  o.onanimationend = () => o.remove(); document.body.append(o)
}
window.pet?.key(type)

/// 被摸的时候冒小爱心，睡着了飘 z。都在它右上角，窗口不用为这个变大。
let loved = 0, zs = []
const spot = () => { const r = skins[now.skin].rabbit, [x, y] = r ? [112, 54] : [90, 32]; return [now.pad.l + x, now.pad.t + y, r ? 1.25 : 1] }
function float(t) {
  const [x, y, k] = spot()
  if (now.pat && feel.pat > 0.6 && t - loved > 0.55) {
    loved = t; const o = document.createElement('span'), a = nth++ % 3; o.className = 'love'; o.innerHTML = '<svg viewBox="0 0 24 22"><path d="M12 21C5 15.500 1.500 11.500 1.500 7.200 1.500 4 4 1.500 7 1.500c2 0 3.900 1.100 5 2.900 1.100-1.800 3-2.900 5-2.900 3 0 5.500 2.500 5.500 5.700 0 4.300-3.500 8.300-10.500 13.800z"/></svg>'
    o.style.cssText = `left: ${x + [0, 11, 4][a]}px; top: ${y - [0, 5, 9][a]}px; width: ${[13, 10, 15][a] * k}px`; o.onanimationend = () => o.remove(); document.body.append(o)
  }
  if (feel.doze < 0.05) { for (const o of zs) o.remove(); zs = []; return }
  if (!zs.length) zs = [0, 1, 2].map(() => { const o = document.createElement('span'); o.className = 'z'; o.textContent = 'z'; document.body.append(o); return o })
  const ink = now.color ?? skins[now.skin].pop
  zs.forEach((o, i) => { const u = calm.matches ? 0.25 + i * 0.25 : (t / 3.6 + i / 3) % 1; o.style.cssText = `left: ${x + u * 20 * k + (calm.matches ? 0 : Math.sin(u * 9 + i) * 2)}px; top: ${y - u * 25 * k}px; font-size: ${(8 + u * 9) * k}px; opacity: ${feel.doze * Math.min(1, u * 5, (1 - u) * 3.5)}; --ink: #${ink.toString(16).padStart(6, '0')}; --rim: ${bright(ink) ? '#000b' : '#fff'}` })
}
pace()
addEventListener('pointerdown', e => { if (e.button === 0) { document.body.setPointerCapture(e.pointerId); window.pet?.grab() } })
for (const k of ['pointerup', 'pointercancel']) addEventListener(k, () => window.pet?.drop())
addEventListener('contextmenu', e => { e.preventDefault(); window.pet?.menu() })

/// 按说明图的摆法画一张，一行 cols 个。
function sheet(cols, w, h, cells) {
  clearInterval(timer)
  const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = w * cols; c.height = h * Math.ceil(cells.length / cols); x.imageSmoothingQuality = 'high'
  renderer.setPixelRatio(2); renderer.setSize(w, h)
  cells.forEach(({skin, look = [0, 0], wink = [false, false], fur = 1, eye = null, mood, bg}, i) => {
    const puff = puffFor(skin, fur, eye), l = i % cols * w, t = Math.floor(i / cols) * h; puff.camera.aspect = w / h; puff.camera.clearViewOffset()
    for (let k = 0; k < 60; k++) puff.set(1 + (k - 59) / 40, look, wink, false, mood)
    x.fillStyle = bg; x.fillRect(l, t, w, h); renderer.render(puff.scene, puff.camera); x.drawImage(renderer.domElement, l, t, w, h)
  })
  return c
}
/// 走查用：看看现在什么样、画了几帧；画说明图里那几张。
window.check = {
  /// 摆成被摸、没人理的样子，走查用；{} 是不摆了。
  pose(x) { posed = x; now = {...now, pat: false, side: [0, 0], nap: false, ...x} },
  type,
  now: () => ({...now, frames, rate, turn: made[!!skins[now.skin].rabbit]?.turn, feel: {pat: feel.pat, doze: feel.doze, yawn: feel.yawn}, hearts: document.querySelectorAll('.love').length, zs: zs.length, triangles: renderer.info.render.triangles, gpu: renderer.getContext().getParameter(renderer.getContext().VERSION)}),
  faces() {
    const all = [[[0, 0], [false, false]], [[-0.9, 0.1], [false, false]], [[0.65, 0.65], [false, false]], [[0, 0], [true, false]], [[0, 0], [false, true]]]
    return sheet(5, 320, 270, ['#e3e8ee', '#e9e4db', '#2a2c34', '#cfd8d3'].flatMap((bg, skin) => all.map(([look, wink]) => ({skin, look, wink, bg})))).toDataURL()
  },
  colors: () => sheet(6, 260, 230, skins.flatMap((s, skin) => s.rabbit ? [] : [{skin, bg: '#e6e8ea'}])).toDataURL(),
  pixels: (skin, fur, eye) => sheet(1, 512, 432, [{skin, fur, eye, bg: '#dde1e4'}]).getContext('2d').getImageData(0, 0, 512, 432).data,
  furs: () => sheet(5, 330, 290, [0, 12].flatMap(skin => [0.3, 1, 1.5, 2, 2.5].map(fur => ({skin, fur, bg: '#e3e8ee'})))).toDataURL(),
  eyes: () => sheet(6, 330, 290, [[1, 0], [5, -0.6]].flatMap(([skin, x]) => [null, 0xc98a2b, 0x4f9a5b, 0x3f8fe0, 0x8b5fd6, 0xd8434a].map(eye => ({skin, eye, look: [x, 0.1], bg: '#dde1e4'})))).toDataURL(),
  /// 说明图：平时、被摸、打哈欠、睡着。
  moods: () => sheet(4, 330, 290, [0, 1, 12, 3].flatMap((skin, i) => [{}, {pat: 1, side: [0.5, 0.5]}, {yawn: 1}, {doze: 1}].map(m => ({skin, mood: {...CALM, ...m}, bg: ['#e3e8ee', '#e9e4db', '#dde1e4', '#cfd8d3'][i]})))).toDataURL(),
  one(skin, look = [0, 0], w = 900, h = 810, wink = [false, false]) {
    clearInterval(timer); renderer.setPixelRatio(2); renderer.setSize(w, h)
    const puff = puffFor(skin); puff.camera.aspect = w / h; puff.camera.clearViewOffset()
    for (let k = 0; k < 60; k++) puff.set(1 + (k - 59) / 40, look, wink)
    renderer.setClearColor(0xcfd8d3, 1); renderer.render(puff.scene, puff.camera)
    const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = w; c.height = h; x.imageSmoothingQuality = 'high'; x.drawImage(renderer.domElement, 0, 0, w, h)
    return c.toDataURL()
  },
}
