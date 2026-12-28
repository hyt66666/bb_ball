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
  {name: '长毛兔', top: 0xfffaf2, low: 0xe9d8cc, dark: 0x9a8a82, tip: 0xffffff, blush: 0xf5a8a0, rabbit: true},   // 这是白毛的颜色，灰棕、深灰、浅杏在光里往上乘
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
    const g = new THREE.BufferGeometry(), put = (name, a, n) => g.setAttribute(name, new THREE.BufferAttribute(a.subarray(0, this.v * n), n))
    put('position', this.pos, 3); put('tangentDir', this.tan, 3); put('ball', this.nrm, 4); put('info', this.info, 4)
    g.setIndex(new THREE.BufferAttribute(this.ix.subarray(0, this.e), 1))
    return g
  }
}

const golden = Math.PI * (3 - Math.sqrt(5))
const on = (i, n) => { const y = 1 - 2 * (i + 0.5) / n, q = Math.sqrt(Math.max(0, 1 - y * y)), a = i * golden; return V(Math.cos(a) * q, y, Math.sin(a) * q) }
const apart = (a, b) => Math.acos(clamp(a.dot(b), -1, 1))

function grow() {
  const count = 30000, coat = new Coat(count), r = dice(), up = V(0, 1, 0)
  const wild = k => { const x = r() - 0.5, y = r() - 0.5, z = r() - 0.5; return V(x * k, y * k, z * k) }
  // 先定一批簇，毛尖往自己那簇的方向靠，毛才会一绺一绺的
  const tufts = 1500, tuft = Array.from({length: tufts}, (_, i) => ({at: on(i, tufts), lean: wild(0.26), long: 0.90 + r() * 0.20}))
  const cuts = [[eye[0], 0.135, 0.235, 0.14, 0.55], [eye[1], 0.135, 0.235, 0.14, 0.55], [mouth, 0.085, 0.17, 0.18, 0.30], [dir(0, 3), 0.12, 0.42, 0.50, 0]]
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
    coat.hair(root, n, tip, {wide, tone, pink, loose: trim})
  }
  return coat.mesh()
}

// MARK: 长毛兔

const bunny = {
  eye: [dir(-29, 4), dir(29, 4)], scale: 0.86, x: 0.12,
  // 嘴巴那一坨：左右两瓣、下巴、鼻梁。圆心、半径
  snout: [[V(-0.135, -0.33, 0.92), V(0.235, 0.19, 0.24)], [V(0.135, -0.33, 0.92), V(0.235, 0.19, 0.24)], [V(0, -0.49, 0.86), V(0.17, 0.12, 0.17)], [V(0, -0.10, 0.90), V(0.20, 0.27, 0.15)]],
  // 耳朵中线的三个点：一只支棱着、尖上折下来，一只往旁边耷拉
  ear: [[V(-0.40, 0.80, 0.14), V(-0.90, 1.30, 0.10), V(-1.24, 0.92, 0.30)], [V(0.30, 0.86, 0.06), V(0.54, 1.72, 0.02), V(1.04, 1.52, 0.22)]],
}
/// 白鼻梁在这个高度（度）有多宽。
const blaze = p => [[90, -20], [46, -8], [32, 7], [14, 17], [2, 23], [-12, 34], [-30, 36], [-90, 30]].reduce((w, [at, to], i, all) => { const n = all[i + 1]; return n && p <= at && p >= n[0] ? to + (n[1] - to) * (at - p) / (at - n[0]) : w }, 0)

/// 耳朵上的一点：t 从根到尖，s 从一边到另一边，两边往前卷。
function ear([a, b, c], t, s) {
  const at = a.clone().multiplyScalar((1 - t) ** 2).addScaledVector(b, 2 * t * (1 - t)).addScaledVector(c, t * t)
  const along = b.clone().sub(a).multiplyScalar(1 - t).addScaledVector(c.clone().sub(b), t).normalize(), side = along.clone().cross(V(0, 0, 1)).normalize(), front = side.clone().cross(along).normalize()
  const w = 0.25 * Math.sin(Math.PI * (0.16 + 0.84 * t) ** 0.85) ** 0.8
  return {p: at.addScaledVector(side, s * w).addScaledVector(front, s * s * w * 0.75), along, side, front}
}
function earSkin(e) {
  const g = new THREE.PlaneGeometry(1, 1, 10, 20), p = g.attributes.position, n = g.attributes.normal
  for (let i = 0; i < p.count; i++) { const t = p.getY(i) + 0.5, s = p.getX(i) * 2, x = ear(e, t, s); x.p.toArray(p.array, i * 3); x.front.addScaledVector(x.side, -s * 0.8).normalize().toArray(n.array, i * 3) }
  return g
}

function growRabbit() {
  const count = 56000, coat = new Coat(count + 9000 + 2 * 5200 + 20, 4), r = dice(), up = V(0, 1, 0), face = dir(0, -8)
  const wild = k => { const x = r() - 0.5, y = r() - 0.5, z = r() - 0.5; return V(x * k, y * k, z * k) }
  const tufts = 520, tuft = Array.from({length: tufts}, (_, i) => ({at: on(i, tufts), lean: wild(0.7), long: 0.75 + r() * 0.5}))
  for (let i = 0; i < count; i++) {
    const n = on(i, count).add(wild(0.03)).normalize(), yaw = Math.atan2(n.x, n.z) * 180 / Math.PI, pitch = Math.asin(n.y) * 180 / Math.PI
    let best = 0, near = -2
    const c = Math.trunc((1 - n.y) / 2 * tufts)
    for (let k = Math.max(0, c - 52); k < Math.min(tufts, c + 52); k++) { const d = tuft[k].at.dot(n); if (d > near) { near = d; best = k } }
    const t = tuft[best], out = n.clone().addScaledVector(face, -n.dot(face)).normalize()
    // 脸上是短绒，越往外越长；头顶那撮最长，乱着往上翘
    const plain = 1 - smooth(20, 46, Math.hypot(yaw * 0.95, (pitch + 8) * 0.9)), crest = smooth(46, 70, pitch), chest = 1 - smooth(-56, -34, pitch), side = smooth(24, 60, Math.abs(yaw)) * (1 - crest)
    let trim = 1
    for (const e of bunny.eye) trim = Math.min(trim, smooth(0.13, 0.24, apart(n, e)) * 0.85 + 0.15)
    const len = (0.44 * (1 - plain) * (1 - chest * 0.45) * (1 - side * 0.30 * (1 - smooth(-60, -20, pitch))) + 0.125 * plain + crest * 0.24) * (plain > 0.9 ? 1 : t.long) * (0.75 + 0.5 * r()) * trim
    const root = n.clone().multiplyScalar(0.985), loose = 1 - plain
    const way = n.clone().multiplyScalar(1 - 0.45 * loose).addScaledVector(out, 0.35 + 0.55 * loose).add(t.lean.clone().multiplyScalar(0.25 + 0.75 * loose + crest * 1.1)).add(wild(0.35))
      .addScaledVector(up, crest * 0.5).add(V(Math.sin(n.x * 9 + n.z * 5) * crest * 0.9, 0, crest * 0.25))
    const tip = root.clone().addScaledVector(way.normalize(), len); tip.y -= len * loose * (0.42 + side * 0.55 - crest * 0.25)
    // 每根毛要么白要么灰，交界的地方两种掺着长
    const edge = Math.abs(yaw) - blaze(pitch), white = Math.max(1 - smooth(-5, 5, edge), chest), kind = r() < white ? 0 : r() < 0.55 * (1 - smooth(4, 15, edge)) * smooth(-12, 6, pitch) ? 3 : 1
    coat.hair(root, n, tip, {wide: 0.0068 + r() * 0.0052, tone: r() * 0.55 + t.long * 0.4 - 0.1, loose: trim * (0.2 + 0.8 * loose), kind, pink: -Math.max(...bunny.eye.map(e => 1 - smooth(0.10, 0.25, apart(n, e))))})
  }
  // 嘴巴上的短绒
  for (let i = 0; i < 9000; i++) {
    const [c, q] = bunny.snout[i % 4], n = on(i >> 2, 2250).add(wild(0.05)).normalize(), root = n.clone().multiply(q).add(c), lit = n.clone().divide(q).normalize()
    if (n.z < -0.3) continue
    const mouth = Math.hypot(root.x / 0.15, (root.y + 0.30) / 0.13)
    const tip = root.clone().addScaledVector(lit.clone().addScaledVector(up, -0.35).add(V(root.x * 2, 0, 0)).add(wild(0.6)).normalize(), 0.080 * (0.7 + r() * 0.6) * (root.z > 0.95 ? 0.35 + 0.65 * smooth(0.6, 1.3, mouth) : 1))
    coat.hair(root, lit, tip, {wide: 0.0080 + r() * 0.0045, tone: r(), loose: 0.1})
  }
  // 胡子
  for (let i = 0; i < 10; i++) { const s = i % 2 ? 1 : -1, root = V(s * 0.27, -0.30 - (i >> 1) * 0.025, 1.06), tip = root.clone().add(V(s * (0.50 + r() * 0.18), 0.10 - (i >> 1) * 0.075, 0.12)); coat.hair(root, V(s, 0.3, 0.2).normalize(), tip, {wide: 0.0055, tone: 0.9, loose: 0.5, lit: V(0, 0.6, 0.8)}) }
  // 耳朵：边上一圈长穗子顺着往下挂，背面盖一层
  for (const e of bunny.ear) for (let i = 0; i < 5200; i++) {
    const rim = i % 3 > 0, t = rim ? r() ** 0.8 : r(), s = rim ? (r() < 0.5 ? -1 : 1) * (0.90 + r() * 0.14) : r() * 2 - 1, x = ear(e, t, s), lock = Math.sin(Math.floor(t * 22 + r() * 0.8) * 12.9 + Math.sign(s) * 3) * 0.5
    const n = x.side.clone().multiplyScalar(s * 0.8).addScaledVector(x.front, rim ? -0.25 : -0.8).addScaledVector(x.along, 0.45).normalize()
    const len = (rim ? 0.22 + 0.34 * t : 0.20) * (0.45 + 0.95 * r()) * (1 + lock * 0.5)
    const tip = x.p.clone().addScaledVector(n.clone().addScaledVector(x.along, 0.5 + lock * 0.5).add(wild(0.9)).normalize(), len); tip.y -= len * (0.45 + 0.5 * t)
    coat.hair(x.p.clone().addScaledVector(x.front, -0.012), n, tip, {wide: 0.0065 + r() * 0.0050, tone: r(), kind: r() < 0.07 ? 3 : 1, lit: V(x.p.x * 0.45, 0.45, 0.75).normalize()})
  }
  return coat.mesh()
}

/// 怎么受光：左上主光、右后轮廓光、底下压暗。n 是球面朝向，u 是在毛的哪一段。算的都是线性颜色，最后再转。
const light = `
  uniform vec3 top, low, dark, tip, blush; uniform vec2 socket;
  vec4 shade(float u, float tone, float pink, float side, vec3 n, vec3 h) {
    float kind = floor(tone * 0.5 + 0.01); tone -= kind * 2.0;
    vec3 tint = kind < 0.5 ? vec3(1.0) : kind < 1.5 ? vec3(0.43, 0.355, 0.295) * (0.72 + tone * 0.60) : kind < 2.5 ? vec3(0.085, 0.070, 0.066) : vec3(0.84, 0.68, 0.51);   // 白、灰棕、深灰、浅杏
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
    return vec4(lit * tint, 1.0);
  }`

export class Puff {
  constructor(rabbit = false) {
    this.rabbit = rabbit; this.eyeAt = rabbit ? [29, 4] : [18, -3]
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
    const hide = kind => new THREE.ShaderMaterial({
      uniforms: this.look, side: THREE.DoubleSide,
      vertexShader: 'varying vec3 vn; void main() { vn = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `${light}
        varying vec3 vn;
        void main() { vec3 n = normalize(vn); gl_FragColor = shade(0.12, ${kind}.5, 0.0, 0.0, n, n);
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
    const fur = new THREE.Mesh(rabbit ? growRabbit() : grow(), hair); fur.frustumCulled = false
    this.fluff.add(fur, new THREE.Mesh(new THREE.SphereGeometry(0.985, 96, 64), hide(rabbit ? 6 : 0)))
    if (rabbit) {
      for (const e of bunny.ear) this.fluff.add(new THREE.Mesh(earSkin(e), hide(4)))
      for (const [c, q] of bunny.snout) { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), hide(0)); m.position.copy(c); m.scale.copy(q); this.fluff.add(m) }
      const nose = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshBasicMaterial({color: 0xe99a98})); nose.position.set(0, -0.225, 1.150); nose.scale.set(0.088, 0.056, 0.050); this.fluff.add(nose)
    }
    this.open = []; this.smile = []
    for (let i = 0; i < 2; i++) {
      const o = new THREE.Group(), b = new THREE.Mesh(new THREE.SphereGeometry(0.142, 48, 32), iris); b.scale.set(1, 1.14, 0.92); o.add(b)
      const m = arc(ink)
      this.open.push(o); this.smile.push(m); this.fluff.add(o, m)
    }
    for (const s of [-1, 1]) { const m = arc(ink); if (rabbit) m.position.set(s * 0.058, -0.325, 1.185); else stick(m, dir(s * 3.1, -10.5), 1.085); m.scale.set(0.48, -0.48, 0.62); this.fluff.add(m) }   // 小嘴：两道小弧拼成 ω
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
    const k = this.rabbit ? bunny.scale : 1, x = (this.rabbit ? bunny.x : 0) - roll * 1.1
    this.fluff.scale.set(q * k, squash * k, q * k); this.fluff.position.set(x, -(1 - squash * k) * 1.08, 0); this.fluff.rotation.set(pitch - ty * 0.45, yaw + tx * 0.70, roll)
    for (const i of [0, 1]) {
      // 自己眨眼是一道往下弯的线，被点了抛媚眼是往上弯的
      const a = (i ? 1 : -1) * this.eyeAt[0] + ex * 3.0, b = this.eyeAt[1] + ey * 2.5
      this.open[i].visible = !line[i]; stick(this.open[i], dir(a, b), 1)
      this.smile[i].visible = line[i]; stick(this.smile[i], dir(a, b - 2.5), 1.085); this.smile[i].scale.set(1, shut && !wink[i] ? -0.5 : 1, 1)
    }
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
const made = {}
/// 毛球和兔子各长一次毛，用到才长。
const puffFor = skin => { const k = !!skins[skin].rabbit, p = made[k] ??= new Puff(k); p.wear(skin); return p }
let now = {on: true, skin: 0, look: [0, 0], wink: [false, false]}, frames = 0, size = ''

function draw() {
  if (!now.on) return
  const s = `${innerWidth} ${innerHeight} ${devicePixelRatio}`
  if (s !== size) { size = s; renderer.setPixelRatio(devicePixelRatio); renderer.setSize(innerWidth, innerHeight) }   // 拖到缩放不一样的屏幕上，跟着变清楚
  const puff = puffFor(now.skin)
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
    const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = w * all.length; c.height = h * skins.length
    renderer.setPixelRatio(1); renderer.setSize(w, h)
    ;['#e3e8ee', '#e9e4db', '#2a2c34', '#cfd8d3'].forEach((bg, r) => { const puff = puffFor(r); puff.camera.aspect = w / h; puff.camera.updateProjectionMatrix(); all.forEach(([look, wink], i) => {
      for (let k = 0; k < 60; k++) { const d = (k - 59) / 40; puff.set(1 + d, look, wink) }
      x.fillStyle = bg; x.fillRect(i * w, r * h, w, h)
      renderer.render(puff.scene, puff.camera); x.drawImage(renderer.domElement, i * w, r * h)
    }) })
    return c.toDataURL()
  },
  one(skin, look = [0, 0], w = 900, h = 810) {
    clearInterval(timer); renderer.setPixelRatio(1); renderer.setSize(w, h)
    const puff = puffFor(skin); puff.camera.aspect = w / h; puff.camera.updateProjectionMatrix()
    for (let k = 0; k < 60; k++) puff.set(1 + (k - 59) / 40, look, [false, false])
    renderer.setClearColor(0xcfd8d3, 1); renderer.render(puff.scene, puff.camera)
    return renderer.domElement.toDataURL()
  },
}
