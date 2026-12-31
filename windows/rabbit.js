// 长毛兔（安哥拉那种）：有头有身子，长毛一根根按重力垂下来，贴着脸滑过去，成绺。和 Mac 版 Sources/Rabbit.swift 是同一套，要一起改。

import {CALM} from './feel.js'
import * as THREE from './node_modules/three/build/three.module.js'
import {Desk} from './desk.js'
import {pack, Run} from './pack.js'

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => add(a, b, -1), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = a => Math.hypot(a[0], a[1], a[2]), norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }, lerp = (a, b, t) => add(a, sub(b, a), t)
/// 折线取值：表里是 [位置, 值]，位置从小到大。
const curve = (table, x) => { for (let i = 1; i < table.length; i++) if (x < table[i][0]) { const [a, b] = [table[i - 1], table[i]]; return mix(a[1], b[1], clamp((x - a[0]) / (b[0] - a[0]), 0, 1)) } return table.at(-1)[1] }

// 颜色是从照片上量的，稍微提亮一点，光打上去才对得上
const lin = h => [h >> 16, h >> 8, h].map(v => { const c = (v & 255) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
const TAUPE = lin(0xb8a693), DEEP = lin(0x87776a), WHITE = lin(0xfaf5ec), CREAM = lin(0xe2d6c8), PEACH = lin(0xd9bd9a), AMBER = lin(0xb0946f), PINK = lin(0xecc0b8), SEAM = lin(0xa8706c), GREY = lin(0x6c635d), ASH = lin(0xa0958b), TAN = lin(0xb49c80), UMBER = lin(0x806d59), INNER = lin(0x4a3d36)

// MARK: 形状：几个椭球揉在一起

const ball = (c, r) => p => { const q = [(p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2]], a = len(q), b = Math.hypot(q[0] / r[0], q[1] / r[1], q[2] / r[2]); return b === 0 ? -Math.min(...r) : a * (a - 1) / b }
const blend = (k, ...s) => p => { let a = s[0](p); for (let i = 1; i < s.length; i++) { const b = s[i](p), h = Math.max(k - Math.abs(a - b), 0) / k; a = Math.min(a, b) - h * h * h * k / 6 } return a }
const grad = (f, p) => { const e = 0.004, d = f(p); return norm([f([p[0] + e, p[1], p[2]]) - d, f([p[0], p[1] + e, p[2]]) - d, f([p[0], p[1], p[2] + e]) - d]) }
/// 从里面的 c 往 d 走，走到皮上。
const reach = (f, c, d) => { let a = 0, b = 1.8; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; f(add(c, d, m)) < 0 ? a = m : b = m } return add(c, d, (a + b) / 2) }

const HEAD = [-0.56, -0.10, 0.78], SMALL = 0.71   // 头的圆心和缩小多少；头上的东西都相对它，按没缩小的算
// 从鼻头到脑门，侧面看是一条往外鼓的弧，中间不能塌。嘴是圆墩墩两瓣，鼻头微微拱起来；两边腮帮子和下巴底下也往前鼓，把嘴围在中间
const skull = blend(0.22, ball([0, 0.02, 0], [0.68, 0.68, 0.62]), ball([0, 0.34, 0.02], [0.54, 0.56, 0.52]), ball([-0.40, -0.14, 0.14], [0.41, 0.42, 0.42]), ball([0.40, -0.14, 0.14], [0.41, 0.42, 0.42]), ball([0, -0.36, 0.14], [0.50, 0.33, 0.46]), ball([0, 0.02, 0.35], [0.27, 0.61, 0.48]), ball([-0.110, -0.385, 0.48], [0.200, 0.190, 0.29]), ball([0.110, -0.385, 0.48], [0.200, 0.190, 0.29]), ball([0, -0.28, 0.52], [0.17, 0.15, 0.22]), ball([0, -0.47, 0.44], [0.14, 0.09, 0.19]))
// 眼窝：眼睛那里稍微往里收一点
const dent = [-1, 1].map(s => ball([s * 0.98, 0.16, 0.46], [0.46, 0.34, 0.46]))
// 腮帮子从眼睛往下一路收进去，下半截不能比上面宽；下巴底下磨平，不许戳出个尖
const tuck = ([x, y, z]) => [x * (1 + 0.34 * smooth(0.02, -0.50, y) * smooth(0.16, 0.42, Math.abs(x))), y * (1 + 0.12 * smooth(-0.52, -0.68, y)), z], head = p => -blend(0.16, q => -skull(q), ...dent)(tuck(p))
// 身子是一颗斜着往右后方趴的大蛋，比头宽一倍
const body = blend(0.30, ball([0.62, -0.28, -0.62], [0.98, 0.82, 0.98]), ball([0.22, -0.40, -0.18], [0.80, 0.68, 0.72]), ball([-0.36, -0.58, 0.30], [0.48, 0.46, 0.44])), BODY = [0.30, -0.38, -0.26], BACK = [0.62, 0, -0.78]
const inLeg = s => [HEAD[0] + s * 0.25, -1.00, 0.86], leg = s => blend(0.08, ball([HEAD[0] + s * 0.25, -0.92, 0.78], [0.165, 0.20, 0.18]), ball([HEAD[0] + s * 0.25, -1.05, 0.94], [0.170, 0.095, 0.21]))
const CHEST = [HEAD[0] + 0.02, -0.70, 0.52], chest = ball(CHEST, [0.66, 0.46, 0.44])   // 下巴底下蓬蓬的白胸口
/// 身上这一点有多黄：脖子后面一整圈是白披肩，再往后到屁股都是黄棕的，肚皮底下白。
const tan = p => smooth(0.06, 0.18, dot(p, BACK) + 0.05 * Math.sin(p[1] * 7)) * smooth(-1.06, -0.90, p[1])
const ears = [[[-0.34, 0.66, 0.02], [-0.60, 1.26, 0.00], [-1.02, 0.94, 0.24]], [[0.32, 0.68, 0.00], [0.52, 1.46, -0.04], [0.98, 1.22, 0.20]]]
// 右眼，左眼对称：长在脑袋两侧，比鼻子高出头高的四分之一，朝着侧面（约 92 度），正面看不到，转过头去才看得到
const EYE = reach(head, [0, 0.0886, 0], norm([0.9078, 0, 0.4193])), AIM = norm([0.9942, 0.1011, -0.0367])
/// 离眼睛多远，竖着的方向按 tall 倍算。
const eyeward = ([x, y, z], tall = 1) => Math.hypot(Math.abs(x) - EYE[0], (y - EYE[1]) * tall, z - EYE[2])
/// 离“眼角到鼻梁”这条斜线多远：照片里这一道是深灰的短毛，把眼睛和鼻子连起来。
const crease = ([x, y]) => { const u = Math.abs(x) - 0.27, v = y + 0.12, t = clamp((u * 0.16 + v * 0.26) / 0.0932, 0, 1); return Math.hypot(u - 0.16 * t, v - 0.26 * t) }
const PEEP = add(EYE, AIM, 0.09), FAR = add(EYE, AIM, 0.30), SLANT = add(EYE, [0.20, 0.09, 0.18])   // 从侧面、斜前方看眼睛，视线经过的地方；正面不用让，本来就看不到
/// 一根毛要是挡到眼睛前面，就缩短到眼边上为止；根就在眼睛上的不要。
function clear(pts, wide = 0.185) {
  const i = pts.findIndex(q => [PEEP, FAR, SLANT].some(e => Math.hypot(Math.abs(q[0]) - e[0], q[1] - e[1] + 0.02, q[2] - e[2]) < wide))
  if (i <= 0) return i ? pts : null
  return pts.map((_, j) => { const t = j / (pts.length - 1) * (i - 0.4), a = Math.floor(t); return lerp(pts[a], pts[a + 1], t - a) })
}

/// 耳朵上的一点：t 从根到尖，s 从一边到另一边，两边往前卷。
function ear([a, b, c], t, s) {
  const k = 1 - t, at = add(add([a[0] * k * k, a[1] * k * k, a[2] * k * k], b, 2 * t * k), c, t * t)
  const along = norm(add([(b[0] - a[0]) * k, (b[1] - a[1]) * k, (b[2] - a[2]) * k], sub(c, b), t)), side = norm(cross(along, [0, 0, 1])), front = norm(cross(side, along))
  const w = 0.29 * Math.max(0, Math.sin(Math.PI * (0.20 + 0.80 * t) ** 0.9)) ** 0.7
  return {p: add(add(at, side, s * w), front, s * s * w * 0.8), along, side, front}
}

// MARK: 毛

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
const golden = Math.PI * (3 - Math.sqrt(5))
const on = (i, n) => { const y = 1 - 2 * (i + 0.5) / n, q = Math.sqrt(Math.max(0, 1 - y * y)), a = i * golden; return [Math.cos(a) * q, y, Math.sin(a) * q] }

/// 一把毛。每根是一条正对镜头的细带子，沿着一串点走。
class Coat {
  constructor() { for (const k of ['pos', 'tan', 'lit', 'info']) this[k] = new Run(Float32Array); this.ix = new Run(Uint32Array); this.hairs = new Run(Uint32Array); this.v = 0 }
  strand(points, lit, {wide, color, ao = 1, loose = 1, taper = 0.9, stay = false}) {   // stay 是画质再低也得画的
    // 颜色压进一个数里，省一路数据：每个分量 7 位
    const ink = color.reduce((s, c) => s * 128 + Math.round(Math.sqrt(clamp(c, 0, 1)) * 127), 0), K = points.length - 1
    points.forEach((p, k) => {
      const u = k / K, g = norm(sub(points[Math.min(K, k + 1)], points[Math.max(0, k - 1)])), w = wide * (1 - taper * u ** 2.2), l = lit[k] ?? lit[0]
      for (const s of [-1, 1]) { this.pos.push(...p); this.tan.push(...g); this.lit.push(...l, loose); this.info.push(u, s * w, ink, ao) }
      if (k < K) { const q = this.v + k * 2; this.ix.push(q, q + 1, q + 2, q + 1, q + 3, q + 2) }
    })
    this.hairs.push(this.v, K + (stay ? 256 : 0)); this.v += points.length * 2
  }
  mesh() { return pack({position: [this.pos.done(), 3], tangentDir: [this.tan.done(), 3], ball: [this.lit.done(), 4], info: [this.info.done(), 4]}, this.ix.done(), this.hairs.done()) }
}

/// 让一根毛自己长出来：先朝 d 走，越走越往下坠，碰到皮就贴着滑。
function fall(p, d, long, {steps = 6, drop, pull = [0, 0, 0], skin, off = 0.02, bend = [0, 0, 0], turn = 0}) {
  const pts = [p], lit = [], h = long / steps
  for (let k = 0; k < steps; k++) {
    const w = Math.sin(turn + k * 6 / steps * 1.15)   // 一路上来回弯，软毛才不像稻草
    d = norm([d[0] + pull[0] + bend[0] * w, d[1] + pull[1] - drop + bend[1] * w, d[2] + pull[2] + bend[2] * w])
    let q = add(pts[k], d, h)
    if (skin) {
      const far = skin(q), gap = off * Math.min(1, (k + 1) / 2)
      if (far < gap) { const g = grad(skin, q); q = add(q, g, gap - far); d = norm(sub(q, pts[k])) }
    }
    pts.push(q)
  }
  if (skin) for (const q of pts) lit.push(grad(skin, q))
  return {pts, lit}
}

/// 白脸在这个高度有多宽：鼻梁是一条窄窄的直带子，到眼睛上面往两边撇开成两道白眉毛，嘴那里宽一点，下巴收住。
const mask = y => curve([[-0.65, -0.12], [-0.61, 0.10], [-0.56, 0.175], [-0.48, 0.240], [-0.39, 0.262], [-0.30, 0.235], [-0.20, 0.18], [-0.02, 0.165], [0.10, 0.18], [0.20, 0.22], [0.30, 0.30], [0.40, 0.26], [0.48, 0.05], [0.56, -0.12]], y)

/// 鼻头有多粉。
const snout = ([x, y, z]) => smooth(0.150, 0.03, Math.hypot(x * 1.15, (y + 0.295) * 1.25)) * (z > 0.5 ? 0.70 : 0)

function growHead() {
  let r = dice()
  const coat = new Coat(), wild = k => { const x = r() - 0.5, y = r() - 0.5, z = r() - 0.5; return [x * k, y * k, z * k] }
  const count = 64000, locks = 700
  // 每一绺先长一根领头的，别的往它身上靠，毛尖才会并成一缕一缕
  const plan = dir => {
    const root = reach(head, [0, 0, 0], dir), n = grad(head, root), [x, y, z] = root, ax = Math.abs(x), out = z > 0.05 || y < -0.45 ? ax - mask(y) : 1
    let long = smooth(-0.01, 0.24, out), brow = z > 0 ? smooth(0.12, 0.34, y) * smooth(0.03, 0.22, ax) * (1 - smooth(-0.01, 0.24, out)) : 0, top = smooth(0.50, 0.72, y), side = Math.sign(x) * smooth(0, 0.16, ax), puff = smooth(0.38, 0.66, ax) * (1 - top)
    const beard = z > 0.2 ? smooth(0.14, 0.27, ax) * smooth(-0.11, -0.27, y) * smooth(-0.58, -0.48, y) * (1 - smooth(0.02, 0.10, out)) : 0   // 嘴两边那两撇
    long = Math.max(long, brow * 0.42 * smooth(0.48, 0.34, y), beard * 0.20)
    const bare = z > 0 ? smooth(-0.34, -0.48, y) * smooth(0.60, 0.36, ax) : 0; long = Math.min(long, mix(1, 0.17, bare))   // 下巴底下只有一层短绒
    const round = z > -0.2 ? smooth(0.0, -0.42, y) : 0; long *= 1 - 0.42 * round   // 腮帮子越往下越短一点，散到胸口上
    // 眼睛周围的毛短；眼睛正上方的也得短，不然垂下来就盖住了
    const near = smooth(0.26, 0.09, eyeward(root)), over = y > EYE[1] ? smooth(0.22, 0.08, Math.hypot(ax - EYE[0], z - EYE[2])) * smooth(0.55, 0.15, y - EYE[1]) : 0
    long *= (1 - 0.74 * Math.max(near, over)) * (z > 0 ? 1 - 0.55 * smooth(0.30, 0.08, crease(root)) : 1)   // 眼圈的毛短，不然深灰拖成两道泪痕
    // 眼睛前面到鼻梁这一片毛短一点
    long *= 1 - 0.40 * smooth(EYE[2] + 0.10, EYE[2] + 0.26, z) * smooth(-0.34, -0.08, y) * smooth(0.50, 0.30, y)
    const comb = long > 0.02 ? [side * mix(mix(mix(0.55, 0.34, puff), 0.8, brow), 1.0, top), mix(mix(mix(-0.75, -0.95, puff), 0.15, brow), -0.10, top), mix(-0.30, -0.05, top)] : norm(sub(root, [0, -0.35, 0.52]))
    comb[0] = mix(comb[0], side * -0.45, round * (1 - top))
    if (beard > 0) { comb[0] = mix(comb[0], side * 0.50, beard); comb[1] = mix(comb[1], -0.80, beard); comb[2] = mix(comb[2], 0.10, beard) }
    return {root, n, long, top, out, comb, puff, beard}
  }
  const lead = Array.from({length: locks}, (_, i) => {
    const s = plan(on(i, locks)), lean = wild(1.1), long = 0.75 + r() * 0.5, tone = r(), bend = wild(0.75), turn = r() * 6.28
    return {at: on(i, locks), lean, long, tone, bend, turn, ...grow(s, lean, long, 0.05, 6, bend, turn)}
  })
  function grow(s, lean, k, off, steps, bend, turn) {
    const long = (0.075 + s.long * mix(mix(0.58, 0.54, s.puff), 0.50, s.top)) * k
    const d = norm(add(add(add([0, 0, 0], s.n, mix(0.32, 0.70 - s.top * 0.25 - s.puff * 0.25, s.long)), s.comb, 0.9), lean, 0.18 + (0.45 - 0.22 * s.puff) * s.long))
    return fall(s.root, d, long, {steps, drop: s.long * mix(mix(0.25, 0.30, s.puff), 0.34, s.top), pull: [s.comb[0] * 0.10 * s.long, 0, s.comb[2] * 0.10 * s.long], skin: head, off, bend, turn})
  }
  for (let i = 0; i < count; i++) {
    const dir = norm(add(on(i, count), wild(0.02))), s = plan(dir), [x, y, z] = s.root
    if (z < -0.42 || y < -0.5 && z < 0.25 && s.n[1] < -0.72 || eyeward(s.root, 1.35) < 0.110) continue
    let best = 0, near = -2
    const c = Math.trunc((1 - dir[1]) / 2 * locks)
    for (let k = Math.max(0, c - 70); k < Math.min(locks, c + 70); k++) { const d = dot(lead[k].at, dir); if (d > near) { near = d; best = k } }
    const g = lead[best], layer = r(), {pts, lit} = grow(s, add(g.lean, wild(0.5 + s.puff * 0.4)), g.long * (0.60 + 0.62 * r()), 0.010 + layer * 0.11 * s.long + s.beard * 0.035 + s.puff * layer * 0.07, s.long > 0.3 ? 6 : 3, add(g.bend, wild(0.55)), g.turn + r() * 1.2)
    const stray = r() < 0.14 ? 0.15 : 1
    if (s.long > 0.3) for (let k = 1; k < pts.length; k++) pts[k] = lerp(pts[k], g.pts[k], mix(0.58, 0.26, s.puff) * stray * (k / (pts.length - 1)) ** 1.3 * s.long)
    for (const q of pts) q[1] = Math.max(q[1], -1.26)
    const cut = clear(pts); if (!cut) continue
    // 颜色：白脸、边上一圈浅杏、外面灰棕；每绺深浅不一，外层亮里层暗
    const white = 1 - smooth(-0.05, 0.06, s.out + wild(mix(0.07, 0.26, smooth(0.10, 0.34, y)))[0]), warm = smooth(0.20, 0.03, s.out) * smooth(0.12, 0.30, y) * (x < 0 ? 1 : 0.45), nose = snout(s.root)
    const shade = mix(clamp(0.42 + g.tone * 0.38 + r() * 0.16 + layer * 0.14, 0, 1.1), 0.72, s.puff * 0.55), patch = z > 0 ? 0.48 * smooth(0.26, 0.04, crease(s.root) + wild(0.10)[0]) : 0, ring = 0.85 * smooth(0.27, 0.09, eyeward(s.root) + wild(0.08)[0])
    let color = lerp(lerp(DEEP, TAUPE, shade), lerp(GREY, ASH, shade), s.top)
    color = lerp(color, CREAM, clamp(smooth(0.34, 0.68, Math.abs(x) + wild(0.10)[0]) * smooth(0.10, -0.30, y) * 0.35 + smooth(0.06, -0.34, y + wild(0.34)[0]) * 0.92, 0, 0.90))   // 腮帮子外圈、下边越来越浅
    color = lerp(color, WHITE, (z > -0.1 ? 0.40 : 0) * smooth(-0.46, -0.62, y + wild(0.12)[0]) * smooth(0.66, 0.46, Math.abs(x)))
    color = lerp(color, lerp(GREY, ASH, shade * 0.35), Math.max(patch, ring))   // 眼睛埋在一块深灰里
    color = lerp(lerp(color, PEACH, warm * 0.75), lerp(WHITE, CREAM, 0.45), white); color = lerp(color, PINK, nose * 0.85)
    const tip = cut.at(-1); color = lerp(color, lerp(CREAM, WHITE, 0.10 + 0.5 * shade), 0.92 * smooth(-0.52, -0.80, tip[1] + (g.tone - 0.5) * 0.14 + wild(0.12)[1]))   // 垂到最下面的毛化进白胸口里，看不出一道边
    const under = z > 0.2 ? smooth(0.48, 0.10, s.out) * smooth(-0.44, -0.52, y) * smooth(-0.66, -0.56, y) * (1 - white) * 0.16 : 0   // 嘴底下背光
    // 嘴的圆鼓靠明暗：往下、往两边转过去的地方暗一点，两瓣中间一道浅沟
    const form = z > 0.2 ? white * smooth(-0.05, -0.25, y) * smooth(-0.62, -0.50, y) * (0.22 * smooth(-0.10, -0.80, s.n[1]) + 0.20 * smooth(0.50, 0.95, Math.abs(s.n[0])) + 0.16 * smooth(0.06, 0.0, Math.abs(x)) * smooth(-0.40, -0.46, y)) : 0
    const veil = z > 0.2 ? 0.24 * smooth(-0.30, -0.10, y) * smooth(0.55, 0.35, Math.abs(x)) : 0   // 刘海投下来的影子
    const chin = z > -0.42 ? 0.8 * smooth(-0.46, -0.62, y) : 0
    coat.strand(cut, chin > 0 ? lit.map(l => norm(lerp(l, [l[0] * 0.5, 0.25, 0.9], chin))) : lit, {wide: mix(0.0070, 0.0050 - 0.0014 * s.puff, s.long) * (0.75 + r() * 0.5), color, ao: mix(1, mix(0.86, 1, layer), s.long) * (1 - under) * (1 - form) * (1 - veil), loose: s.long * (0.9 - 0.5 * s.top) + 0.05})
  }
  // 鼻缝：一个宽 V 接一道竖线，浮在短毛上面。嘴缝埋在毛里，看不见
  const line = (pts, wide, color) => { const p = pts.map(([x, y]) => { const q = reach(head, [0, y, 0], norm([x, 0, 0.8])); return add(q, grad(head, q), 0.082) }); for (const w of [0, 0.004, -0.004]) coat.strand(p.map(q => add(q, [0, w, 0])), p.map(() => [0, 0.3, 0.95]), {wide, color, loose: 0, taper: 0.6, stay: true}) }
  for (const s of [-1, 1]) { line([[0, -0.366], [s * 0.022, -0.361], [s * 0.044, -0.349], [s * 0.066, -0.333], [s * 0.088, -0.320], [s * 0.108, -0.315]], 0.0070, lerp(SEAM, PINK, 0.58)) }
  line([[0, -0.366], [0, -0.386], [0, -0.406], [0, -0.428]], 0.0105, lerp(SEAM, PINK, 0.15))
  // 头顶那撮：从中间分开，贴着头往两边趴下去，三成搭到脑门前面。随机数重新起头：前面差一根毛，后面就全错开了，两个版本会长得不一样
  r = dice()
  for (let j = 0; j < 64; j++) {
    const x = (r() - 0.5) * 0.66, z = 0.06 + r() * 0.32, p = reach(head, [x, 0, z], [0, 1, 0]), s = Math.sign(x + (r() - 0.5) * 0.25)
    let d = norm([s * (0.60 + r() * 0.7), 0.12 + r() * 0.28, (r() - 0.35) * 1.0])
    const long = (0.46 + r() ** 1.5 * 0.60) * (j % 10 > 6 ? 0.32 : 1), tone = r(), bend = wild(0.45), turn = r() * 6.28, front = j % 10 > 6, pull = [s * 0.05, 0, front ? 0.07 : 0.03]
    if (front) d = norm([d[0] * 0.8, 0.45, 0.8])
    const g = fall(p, d, long, {steps: 8, drop: 0.20 + r() * 0.16, pull, skin: head, off: 0.07, bend, turn})
    for (let i = 0; i < 62; i++) {
      const q = add(p, wild(0.10)), h = fall(q, norm(add(d, wild(0.24))), long * (0.55 + r() * 0.65), {steps: 8, drop: 0.28, pull, skin: head, off: 0.05 + 0.05 * r(), bend: add(bend, wild(0.5)), turn})
      const pts = clear(h.pts.map((a, k) => lerp(a, g.pts[k], 0.60 * (k / 8) ** 0.8))), shade = r()
      if (!pts) continue
      coat.strand(pts, h.lit, {wide: 0.0046 * (0.75 + r() * 0.5), color: lerp(GREY, lerp(ASH, TAUPE, 0.4), clamp(0.35 + tone * 0.50 + shade * 0.2, 0, 1.1)), ao: 0.72 + 0.28 * shade})
    }
  }
  // 白刘海：从额头中间一小片地方扇形盖下来，厚厚一层搭在眼睛上，根上是一撮琥珀黄
  r = dice()
  for (let j = 0; j < 132; j++) {
    const amber = j >= 110, a = (amber ? (j - 109.5) / 22 : (j * 0.618034) % 1) * 2 - 1, p = reach(head, [a * (amber ? 0.17 : 0.30), 0, 0], norm([a * 0.10, amber ? 0.56 + r() * 0.44 * (1 - 0.6 * Math.abs(a)) : 0.42 + r() * 0.20, 0.74])), n = grad(head, p)
    const d = norm([a * (amber ? 1.05 : 0.95), amber ? -0.25 : -0.75, amber ? 0.50 : 0.30]), long = amber ? 0.16 + r() * 0.16 : 0.48 + r() * 0.22 - 0.12 * Math.abs(a), tone = r(), bend = wild(0.45), turn = r() * 6.28, high = amber ? 0.07 + r() * 0.08 : 0.03 + 0.09 * Math.abs(a) + r() * 0.055
    const g = fall(add(p, n, 0.03), d, long, {steps: 7, drop: 0.15, pull: [a * 0.07, 0, 0], skin: head, off: high, bend, turn})
    for (let i = 0; i < 44; i++) {
      const q = add(p, wild(0.09)), h = fall(q, norm(add(d, wild(0.34))), long * (0.55 + r() * 0.55), {steps: 7, drop: 0.15, pull: [a * 0.07, 0, 0], skin: head, off: high * (0.6 + 0.5 * r()), bend: add(bend, wild(0.45)), turn}), shade = r()
      const pts = clear(h.pts.map((b, k) => lerp(b, g.pts[k], 0.52 * (k / 7) ** 0.9)), 0.135)   // 刘海可以搭到一点眼睛上沿
      if (pts) coat.strand(pts, h.lit, {wide: 0.0046 * (0.75 + r() * 0.5), color: amber ? lerp(AMBER, tone > 0.5 ? TAUPE : DEEP, clamp(0.25 + tone * 0.45 + shade * 0.4, 0, 1)) : lerp(CREAM, WHITE, clamp(tone * 0.7 + shade * 0.5, 0, 1)), ao: 0.84 + 0.10 * tone + 0.08 * shade, loose: 0.7})
    }
  }
  // 耳朵：背面一层，边上长穗子垂下来，里面斜着几缕细毛
  // 两只耳朵各是一把，能单独抖
  const flaps = ears.map((e, which) => {
    const coat = new Coat(); r = dice(); for (let i = 0; i < which; i++) r()
    for (let j = 0; j < 150; j++) {
      const rim = j % 5 > 0, t = rim ? 0.12 + 0.88 * r() ** 0.75 : r(), s = rim ? (r() < 0.5 ? -1 : 1) : r() * 1.8 - 0.9, tone = r(), a = ear(e, t, s)
      const up = rim && a.side[1] * s > 0.15, d0 = norm(add(add(add([0, 0, 0], a.side, s * (up ? 1.0 : 0.75)), a.along, up ? 1.1 : 0.75), a.front, rim ? (up ? -0.8 : -0.05) : -0.9)), long = (rim ? (up ? 0.12 + 0.66 * smooth(0.50, 0.95, t) : 0.30 + 0.45 * t) : 0.22) * (0.75 + r() * 0.5), drop = rim ? (up ? mix(0.02, 0.26, smooth(0.2, 0.9, t)) : 0.26) + 0.08 * r() : 0.16
      const bend = wild(0.7), turn = r() * 6.28, g = fall(a.p, norm(add(d0, wild(0.5))), long, {steps: 8, drop, bend, turn})
      for (let i = 0; i < 52; i++) {
        const b = ear(e, clamp(t + (r() - 0.5) * 0.09, 0, 1), rim ? s * (0.92 + r() * 0.12) : clamp(s + (r() - 0.5) * 0.3, -1, 1)), h = fall(b.p, norm(add(d0, wild(0.60))), long * (0.38 + r() * 0.85), {steps: 8, drop, bend: add(bend, wild(0.4)), turn}), shade = r()
        const pts = clear(h.pts.map((q, k) => lerp(q, add(g.pts[k], sub(b.p, a.p), 0.35), 0.55 * k / 8)))   // 穗子也别糊住眼睛
        if (pts) coat.strand(pts, [norm([b.p[0] * 0.4, 0.5, 0.75])], {wide: 0.0046 * (0.75 + r() * 0.5), color: lerp(lerp(GREY, DEEP, 0.5), lerp(ASH, TAUPE, 0.5), clamp(0.35 + tone * 0.5 + shade * 0.25, 0, 1.15)), ao: rim ? 0.78 + 0.22 * shade : 0.6})
      }
    }
    for (let i = 0; i < 46; i++) {   // 耳朵里斜过去的几根长毛
      const t = 0.05 + r() * 0.75, s = which ? -0.95 + r() * 0.3 : 0.95 - r() * 0.3, a = ear(e, t, s), d = norm(add(add(add([0, 0, 0], a.side, -s * 0.8), a.along, 0.7), a.front, 0.40))
      coat.strand(fall(a.p, norm(add(d, wild(0.4))), 0.26 + r() * 0.26, {drop: 0.12}).pts, [[0, 0.4, 0.9]], {wide: 0.0036, color: lerp(DEEP, TAUPE, r()), ao: 0.7})
    }
    for (let i = 0; i < 2600; i++) {  // 耳朵里那层深色短绒
      const t = r(), s = r() * 1.9 - 0.95, a = ear(e, t, s), d = norm(add(add(a.along, a.front, 0.5), wild(0.6)))
      coat.strand(fall(add(a.p, a.front, 0.004), d, 0.05 + r() * 0.05, {steps: 2, drop: 0.05}).pts, [a.front], {wide: 0.0065, color: lerp(INNER, DEEP, r() * 0.25 + Math.abs(s) ** 3 * 0.4), ao: mix(0.42, 0.95, Math.abs(s) ** 2), loose: 0.05})
    }
    return coat.mesh()
  })
  return {face: coat.mesh(), flaps}
}

function growBody() {
  const r = dice(), coat = new Coat(), wild = k => { const x = r() - 0.5, y = r() - 0.5, z = r() - 0.5; return [x * k, y * k, z * k] }
  const count = 62000, locks = 900, c = BODY
  const lead = Array.from({length: locks}, (_, i) => ({at: on(i, locks), lean: wild(1.1), long: 0.75 + r() * 0.5, tone: r(), bend: wild(1.2), turn: r() * 6.28}))
  for (let i = 0; i < count; i++) {
    const dir = norm(add(on(i, count), wild(0.03)))
    const root = reach(body, c, dir), n = grad(body, root)
    if (dot(n, [0, 0.35, 0.94]) < -0.40 || n[1] < -0.80) continue   // 背面看不到，不长
    const brown = tan(add(root, wild(0.05)))
    let best = 0, near = -2
    const b = Math.trunc((1 - dir[1]) / 2 * locks)
    for (let k = Math.max(0, b - 48); k < Math.min(locks, b + 48); k++) { const d = dot(lead[k].at, dir); if (d > near) { near = d; best = k } }
    const g = lead[best], layer = r(), d = norm(add(add(add([0.62, -0.42, -0.62], n, 0.62), g.lean, 0.42), wild(0.55)))
    const h = fall(root, d, mix(0.46, 0.44, brown) * g.long * (0.55 + r() * 0.65), {steps: 5, drop: 0.14, skin: body, off: 0.01 + layer * 0.10, bend: add(lerp([0, 0, 0], g.bend, 0.6), wild(0.5)), turn: g.turn})
    for (const q of h.pts) q[1] = Math.max(q[1], -1.12 + 0.02 * r())
    coat.strand(h.pts, h.lit, {wide: 0.0038 * (0.75 + r() * 0.5), color: lerp(lerp(CREAM, WHITE, clamp(0.25 + g.tone * 0.4 + r() * 0.5, 0, 1)), lerp(lerp(UMBER, TAN, clamp(g.tone * 0.6 + r() * 0.5, 0, 1.1)), lerp(GREY, UMBER, 0.5), 0.75 * smooth(-0.30, -0.85, root[1] + (g.tone - 0.5) * 0.3)), brown), ao: mix(0.86, 1, layer), loose: 0.45})
  }
  for (let i = 0; i < 11000; i++) {
    const p = reach(chest, CHEST, norm(add(on(i, 11000), wild(0.04)))), n = grad(chest, p)
    if (n[2] < -0.2 || n[1] < -0.8) continue
    const g = lead[i * 7 % locks], h = fall(p, norm(add(add(n, [n[0] * 0.5, -1.0, 0.15]), wild(0.7))), 0.20 * (0.6 + r() * 0.7), {steps: 4, drop: 0.12, skin: chest, off: 0.01 + r() * 0.08, bend: wild(0.8), turn: g.turn})
    for (const q of h.pts) q[1] = Math.max(q[1], -1.12)
    coat.strand(h.pts, h.lit, {wide: 0.0046 * (0.75 + r() * 0.5), color: lerp(lerp(CREAM, WHITE, r()), TAUPE, 0.50 * smooth(-0.84, -0.40, p[1]) * r()), ao: mix(0.86, 1, smooth(-0.45, -0.75, p[1])), loose: 0.3})
  }
  const paws = [-1, 1].map(s => { const coat = new Coat(); for (let i = 0; i < 3200; i++) {
    const f = leg(s), p = reach(f, inLeg(s), norm(add(on(i, 3200), wild(0.05)))), n = grad(f, p)
    if (n[1] < -0.6 || n[2] < -0.3) continue
    const foot = smooth(-0.84, -1.06, p[1]), h = fall(p, norm(add(add(n, [0, mix(-1.1, -0.4, foot), foot * 1.1]), wild(0.5))), mix(0.13, 0.06, foot) * (0.7 + r() * 0.6), {steps: 3, drop: 0.12})
    for (const q of h.pts) q[1] = Math.max(q[1], -1.125)
    coat.strand(h.pts, [n], {wide: 0.0055, color: lerp(CREAM, WHITE, 0.4 + r() * 0.6), loose: 0.08})
  } return coat.mesh() })   // 两只前脚单独长，打字要用
  return {trunk: coat.mesh(), paws}
}

/// 打字时伸出来的胳膊：一整条，朝着 +z，尽头是爪子。平时整条藏在身子里，打字时朝着键伸出去，后半截一直埋在胸口的毛里，跟身子才连得上。
const PALM = 0.79   // 掌心在胳膊的多远处
const shoulder = s => [HEAD[0] + s * 0.27, -0.58, 0.46]
const thick = z => { const a = mix(0.165, 0.120, smooth(0.2, 0.68, z)) * smooth(0.90, 0.78, z), q = (z - PALM) / 0.175, b = 0.158 * Math.sqrt(Math.max(0, 1 - q * q)); return Math.max(a, b) + 0.02 * smooth(0.05, 0, Math.abs(a - b)) * (z < PALM ? 1 : 0) }
const arm = (z, a) => { const e = 0.006, d = (thick(z + e) - thick(z - e)) / (2 * e), flat = 1 - 0.16 * smooth(0.60, PALM, z); return {p: [Math.cos(a) * thick(z), Math.sin(a) * thick(z) * flat, z], n: norm([Math.cos(a), Math.sin(a) / flat, -d])} }
function growArm() {
  const r = dice(), coat = new Coat()
  for (let i = 0; i < 5200; i++) {
    const z = 0.12 + 0.843 * r(), at = arm(z, i * 2.399963), paw = smooth(0.58, 0.76, z), x = r() - 0.5, y = r() - 0.5, w = r() - 0.5, d = norm(add(add([0, 0, mix(1.1, 0.7, paw)], at.n, 0.75), [x, y, w], 0.6)), tone = r()
    coat.strand(fall(at.p, d, mix(0.14, 0.065, paw) * (0.7 + r() * 0.6), {steps: 3, drop: 0.12}).pts, [at.n], {wide: 0.0055, color: lerp(lerp(CREAM, TAUPE, 0.25 * tone), lerp(CREAM, WHITE, 0.4 + tone * 0.6), smooth(0.30, 0.66, z)), ao: mix(0.86, 1, smooth(0.35, 0.65, z)), loose: 0.08})
  }
  return coat.mesh()
}

/// 皮：毛底下垫着的，免得缝里透光。
function hide(f, c, paint) {
  const g = new THREE.SphereGeometry(1, 80, 56), p = g.attributes.position, n = g.attributes.normal, col = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) { const q = reach(f, c, norm([p.getX(i), p.getY(i), p.getZ(i)])), m = grad(f, q); p.setXYZ(i, ...add(q, m, -0.012)); n.setXYZ(i, ...m); col.set(paint(q), i * 3) }
  g.setAttribute('paint', new THREE.BufferAttribute(col, 3)); return g
}
function armHide() {
  const g = new THREE.PlaneGeometry(1, 1, 28, 40), p = g.attributes.position, n = g.attributes.normal, col = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) { const a = arm(0.05 + (p.getY(i) + 0.5) * 0.914, (p.getX(i) + 0.5) * Math.PI * 2); p.setXYZ(i, ...add(a.p, a.n, -0.012)); n.setXYZ(i, ...a.n); col.set(CREAM, i * 3) }
  g.setAttribute('paint', new THREE.BufferAttribute(col, 3)); return g
}
function earHide(e) {
  const g = new THREE.PlaneGeometry(1, 1, 12, 24), p = g.attributes.position, n = g.attributes.normal, col = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) { const t = p.getY(i) + 0.5, s = p.getX(i) * 2, a = ear(e, t, s); p.setXYZ(i, ...a.p); n.setXYZ(i, ...norm(add(a.front, a.side, -s * 0.8))); col.set(INNER.map(c => c * (0.45 + 0.4 * Math.abs(s))), i * 3) }
  g.setAttribute('paint', new THREE.BufferAttribute(col, 3)); return g
}

// MARK: 光

/// 柔光从左上来，毛有丝一样的反光（顺着毛的方向算），毛根暗、毛尖亮。
const light = `
  vec3 glow(vec3 albedo, vec3 n, vec3 t, float u, float ao, float silk, float deep) {
    vec3 l = normalize(vec3(-0.45, 0.78, 0.62)), v = normalize(vec3(0.0, 0.18, 0.98)), h = normalize(l + v);
    vec3 sky = mix(vec3(0.72, 0.66, 0.61), vec3(0.76, 0.76, 0.78), n.y * 0.5 + 0.5);
    float sun = clamp((dot(n, l) + 0.40) / 1.40, 0.0, 1.0);
    vec3 c = albedo * (sky * 0.62 + sun * vec3(1.0, 0.97, 0.92) * 0.62) * mix(mix(0.94, 0.58, deep), 1.04, smoothstep(0.0, 0.62, u)) * ao;
    float a = dot(t, h), s1 = pow(sqrt(max(0.0, 1.0 - a * a)), 48.0), b = dot(normalize(t + n * 0.22), h), s2 = pow(sqrt(max(0.0, 1.0 - b * b)), 12.0);
    return c + (vec3(0.035) * s1 + albedo * 0.12 * s2) * silk * sun * smoothstep(0.1, 0.6, u) * ao;
  }`

/// 睡眼惺忪地睁着多少。
const LID = -0.927

export class Rabbit {
  constructor(shared) {
    this.scene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(30, 256 / 216, 1, 100); this.camera.position.set(0.06, 2.60, 6.55); this.camera.lookAt(0.06, -0.06, 0)
    this.eyes = [0, 0]; this.turn = [0, 0]; this.lag = 0; this.was = {roll: 0, t: 0}; this.close = [LID, LID]
    this.look = {push: {value: 0}, time: {value: 0}, gaze: {value: new THREE.Vector2()}, fat: {value: 1}}
    const fur = new THREE.ShaderMaterial({
      uniforms: this.look, side: THREE.DoubleSide,
      vertexShader: `
        attribute vec3 tangentDir; attribute vec4 ball, info; uniform float push, time, fat;
        varying vec3 vn, vt, vc; varying vec3 vi;
        void main() {
          float u = info.x, ph = ball.x * 3.1 + ball.y * 2.3 + ball.z * 1.7 + position.x * 2.0;
          vec3 air = vec3(sin(time * 1.3 + ph), 0.35 * sin(time * 1.7 + ph * 1.3), cos(time * 1.1 + ph * 0.8)) * 0.014;
          vec3 p = position + (vec3(push, 0.0, 0.0) + air) * u * u * ball.w, from = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          p += normalize(cross(tangentDir, normalize(from - p)) + vec3(1e-5, 0.0, 0.0)) * info.y * (ball.w > 0.0 ? fat : 1.0);   // 鼻缝不跟着变粗
          vn = normalize(mat3(modelMatrix) * ball.xyz); vt = normalize(mat3(modelMatrix) * tangentDir); vi = vec3(u, info.w, clamp(ball.w * 1.1, 0.0, 1.0));
          vec3 c = vec3(floor(info.z / 16384.0), mod(floor(info.z / 128.0), 128.0), mod(info.z, 128.0)) / 127.0; vc = c * c;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `${light}
        varying vec3 vn, vt, vc; varying vec3 vi;
        void main() { gl_FragColor = vec4(glow(vc, normalize(vn), normalize(vt), vi.x, vi.y, mix(0.35, 1.0, vi.z), vi.z), 1.0);
          #include <colorspace_fragment>
        }`,
    })
    const skin = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      vertexShader: 'attribute vec3 paint; varying vec3 vn, vc; void main() { vn = mat3(modelMatrix) * normal; vc = paint; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `${light}
        varying vec3 vn, vc;
        void main() { vec3 n = normalize(vn); gl_FragColor = vec4(glow(vc, n, n, 0.45, 0.95, 0.0, 0.2), 1.0);
          #include <colorspace_fragment>
        }`,
    })
    this.body = new THREE.Group(); this.head = new THREE.Group(); this.head.rotation.order = 'ZYX'
    const place = (g, m, to) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; to.add(o); return o }
    const grown = growBody(); place(grown.trunk, fur, this.body); place(hide(body, BODY, p => lerp(CREAM, UMBER, tan(p))), skin, this.body)
    place(hide(chest, CHEST, () => CREAM), skin, this.body)
    this.paws = [-1, 1].map((s, i) => { const o = new THREE.Group(); place(grown.paws[i], fur, o); place(hide(leg(s), inLeg(s), () => CREAM), skin, o); this.scene.add(o); return o })
    const sleeve = growArm(), tube = armHide()
    this.arms = [0, 1].map(() => { const o = new THREE.Group(); place(sleeve, fur, o); place(tube, skin, o); o.visible = false; this.scene.add(o); return o })
    this.desk = new Desk([HEAD[0], -1.05, 1.42], 1.62, 0.18); this.desk.wear(0xcdb9a6, 0xfff8ee, 0xecc0b8); this.scene.add(this.desk.group)
    const top = growHead(); place(top.face, fur, this.head)
    place(hide(head, [0, 0, 0], q => q[2] > 0.05 && Math.abs(q[0]) < mask(q[1]) + 0.01 ? lerp(WHITE, PINK, snout(q) * 0.85) : eyeward(q) < 0.20 ? GREY : q[1] > 0.30 && q[2] > 0 ? TAUPE : lerp(lerp(DEEP, TAUPE, 0.4), CREAM, smooth(-0.35, -0.55, q[1]))), skin, this.head)
    this.ears = ears.map((e, i) => { const o = new THREE.Group(); for (const m of [place(top.flaps[i], fur, o), place(earHide(e), skin, o)]) m.position.set(...e[0].map(x => -x)); o.position.set(...e[0]); this.head.add(o); return o })   // 绕着耳朵根转
    // 眼睛：近乎黑的珠子，上下两片深灰眼皮，边上一圈浅灰
    this.lids = []
    for (const s of [-1, 1]) {
      const at = [s * EYE[0], EYE[1], EYE[2]], n = [s * AIM[0], AIM[1], AIM[2]], o = new THREE.Group(), shell = (r, rim) => {
        const g = new THREE.SphereGeometry(r, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2)
        g.setAttribute('paint', new THREE.BufferAttribute(new Float32Array(Array.from({length: g.attributes.position.count}, (_, i) => Math.trunc(i / 33) / 16 > rim ? ASH : lerp(GREY, DEEP, 0.4)).flat()), 3)); return g
      }
      o.position.set(...add(at, n, -0.1488)); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...n)); this.head.add(o)
      place(new THREE.SphereGeometry(0.1382, 40, 28), shared.iris(this.look, 0.18), o)
      // 杏仁眼：上下两片眼皮，靠鼻子那头往下斜
      const m = place(shell(0.1474, 0.90), skin, o), low = place(shell(0.1451, 0.84), skin, o)
      m.rotation.order = low.rotation.order = 'ZYX'; m.rotation.z = s * 0.22; low.rotation.z = s * 0.36 + Math.PI; low.rotation.x = -0.72; this.lids.push(m)
    }
    this.shade = shared.shade(); this.shade.scale.set(1.60, 1.60, 1); this.shade.position.set(0.30, -1.13, -0.15)
    this.head.position.set(...HEAD); this.head.scale.setScalar(SMALL); this.scene.add(this.shade, this.body, this.head)
  }
  wear() {}

  set(t, look, wink, still = false, {pat, side, yawn, doze, start} = CALM) {
    if (still) { side = [0, 0]; start = 0 }
    look = look.map(x => x * (1 - doze) * (1 - pat))   // 睡着、被摸的时候不跟鼠标
    const s = still ? 1 : t, breath = Math.sin(s * 1.7) * (1 - doze) + Math.sin(s * 1.05) * 2.4 * doze, roll = Math.sin(s * 0.55) * 0.035 * (1 - doze) - side[0] * 0.13, blink = s % 5.3 < 0.16
    const dt = clamp(t - this.was.t, 1 / 120, 0.2)
    for (const k of [0, 1]) { this.eyes[k] += (look[k] - this.eyes[k]) * Math.min(1, dt * 14); this.turn[k] += (look[k] - this.turn[k]) * Math.min(1, dt * 4) }
    // 头转得快，长毛就往反方向甩
    const spin = this.turn[0] * 0.52 + roll, v = (spin - this.was.roll) / dt
    this.lag += (clamp(-v * 0.045, -0.16, 0.16) - this.lag) * Math.min(1, dt * 7); this.was = {roll: spin, t}
    this.look.push.value = this.lag; this.look.time.value = s; this.look.gaze.value.set(...this.eyes)
    this.body.scale.set(1 + breath * 0.006, 1 + breath * 0.010, 1 + breath * 0.006)
    this.head.position.set(HEAD[0] + this.turn[0] * 0.06, HEAD[1] + breath * 0.010 + this.turn[1] * 0.03, HEAD[2])
    this.head.rotation.set(-this.turn[1] * (this.turn[1] > 0 ? 0.32 : 0.16) - 0.14,   // 低头少低一点，不然只看得见头顶
       this.turn[0] * 0.52 + 0.10, roll - 0.11 - this.turn[0] * 0.05)
    // 被摸：头往手那边拱，耳朵一下一下抖；困了：仰头打个哈欠，再把头埋低
    this.head.position.x += side[0] * 0.05; this.head.position.y += pat * 0.03 - doze * 0.07 + yawn * 0.03 + start * 0.05
    this.head.rotation.x += doze * 0.17 - yawn * 0.20 - (pat * 0.05 + side[1] * 0.07)
    this.ears.forEach((o, i) => { const u = (s + i * 0.55) % 1.3 / 0.32; o.rotation.z = (i ? -1 : 1) * ((u < 1 && !still ? Math.sin(u * Math.PI * 4) * Math.sin(u * Math.PI) * 0.16 * pat : 0) + doze * 0.05 - start * 0.10) })
    // 打字：两只前脚缩进胸口的毛里，换成两条胳膊朝键盘伸出去，轮着敲
    this.desk.set(t)
    for (const i of [0, 1]) {
      const s = i ? 1 : -1, p = this.desk.paw(i, t), k = this.desk.out, x = HEAD[0] + s * 0.25, from = shoulder(s), o = this.arms[i]
      this.paws[i].position.set(0, 0.12 * k, -0.46 * k); this.paws[i].visible = k <= 0.98
      const to = lerp([x, -1.00, 0.96], [x + clamp((p.x - x) * 0.92, -0.46, 0.46), p.y + 0.115, p.z - 0.03], k), way = norm(sub(to, from))
      o.visible = k > 0.02; o.position.set(...add(to, way, -PALM)); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...way))
    }
    this.head.position.y -= this.desk.nod(t) * 0.022
    for (const i of [0, 1]) {
      const awake = wink[i] || blink ? 0.95 : LID - this.eyes[1] * 0.22, shut = Math.max(doze, yawn), half = awake + (0.95 - awake) * shut, to = half + (Math.max(half, 0.55) - half) * pat   // 摸着眯起来，睡着闭上
      this.close[i] += (to - this.close[i]) * Math.min(1, dt * 26); this.lids[i].rotation.x = this.close[i]
    }
  }
}
