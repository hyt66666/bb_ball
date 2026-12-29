// 打字时摆出来的小键盘：按哪个键，哪个键帽陷下去，管那半边的爪子过去敲一下。和 Mac 版 Sources/Desk.swift 是同一套，要一起改。

import * as THREE from './node_modules/three/build/three.module.js'

const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
const rows = ['qwertyuiop', 'asdfghjkl;', 'zxcvbnm,./'], digits = '1234567890'
const named = {space: [4.5, 3], enter: [9, 1], back: [9, 0], tab: [0, 0], esc: [0, 0], left: [7, 3], up: [8, 2], down: [8, 3], right: [9, 3]}
/// 这个键在第几列（0 到 9）、第几排（0 到 3）。小键盘上没有的键，随便找个固定的地方。
export function spot(key) {
  if (named[key]) return named[key]
  const d = digits.indexOf(key); if (d >= 0) return [d, 0]
  for (const [r, s] of rows.entries()) { const c = s.indexOf(key); if (c >= 0) return [c, r] }
  const n = key.charCodeAt(0); return [n % 10, (n >> 2) % 3]
}

/// 刚敲过的键：t 是几秒敲的，hand 是哪只爪子。
export const taps = {hits: [], last: -99, hand: 0}
export function tap(key, t) {
  const [col, row] = spot(key)
  taps.hand = col === 4.5 ? 1 - taps.hand : col < 4.5 ? 0 : 1; taps.last = t
  taps.hits = [...taps.hits.filter(h => t - h.t < 4), {t, col, row, hand: taps.hand}].slice(-24)
}

/// 圆角的方块。
function brick(w, h, d, r, n = 4) {
  const g = new THREE.BoxGeometry(w, h, d, n, n, n), p = g.attributes.position, q = g.attributes.normal, a = new THREE.Vector3(), b = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    a.fromBufferAttribute(p, i); b.set(clamp(a.x, r - w / 2, w / 2 - r), clamp(a.y, r - h / 2, h / 2 - r), clamp(a.z, r - d / 2, d / 2 - r)); a.sub(b)
    if (a.lengthSq() < 1e-12) a.fromBufferAttribute(q, i)
    a.normalize(); q.setXYZ(i, a.x, a.y, a.z); p.setXYZ(i, b.x + a.x * r, b.y + a.y * r, b.z + a.z * r)
  }
  return g
}
/// 塑料：左上来的柔光，和身上同一盏灯。
const plastic = c => new THREE.ShaderMaterial({
  uniforms: {paint: {value: new THREE.Color(c)}},
  vertexShader: 'varying vec3 vn; void main() { vn = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform vec3 paint; varying vec3 vn;
    void main() { vec3 n = normalize(vn); float s = clamp(dot(n, normalize(vec3(-0.45, 0.78, 0.62))) * 0.5 + 0.5, 0.0, 1.0); gl_FragColor = vec4(paint * mix(0.34, 1.04, s * s), 1.0);
      #include <colorspace_fragment>
    }`,
})

export class Desk {
  /// at 是键盘中间放哪，wide 多宽，tilt 往镜头这边翻多少。
  constructor(at, wide, tilt) {
    const u = this.u = wide / 10.7, cap = [u * 0.86, u * 0.42, u * 0.86]
    this.at = at; this.out = 0; this.was = 0; this.deep = u * 4.6; this.top = u * 0.62
    this.group = new THREE.Group(); this.group.rotation.x = tilt; this.group.visible = false
    this.board = plastic(0xffffff); this.keys = plastic(0xffffff); this.mark = plastic(0xffffff)
    const add = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); this.group.add(o); return o }
    add(brick(wide, u * 0.62, this.deep, u * 0.28), this.board, 0, 0, 0)
    const small = brick(...cap, u * 0.16), long = brick(u * 4.86, cap[1], cap[2], u * 0.16)
    this.caps = []
    for (let r = 0; r < 4; r++) for (let c = 0; c < 10; c++) {
      if (r === 3 && c > 2 && c < 7) continue
      const bar = r === 3 && c === 2; if (r === 3 && c === 2) { this.caps.push({col: 4.5, row: 3, o: add(long, this.mark, 0, 0, 0)}); continue }
      this.caps.push({col: c, row: r, o: add(small, r === 1 && c === 9 || r === 0 && c === 0 ? this.mark : this.keys, 0, 0, 0)})
    }
    for (const k of this.caps) k.o.position.set(...this.key(k.col, k.row))
  }
  key(col, row) { return [(col - 4.5) * this.u, this.top * 0.72, (row - 1.5) * this.u * 1.04] }
  wear(board, keys, mark) { this.board.uniforms.paint.value.set(board); this.keys.uniforms.paint.value.set(keys); this.mark.uniforms.paint.value.set(mark) }

  /// 停下来三秒半就收回去。
  set(t) {
    const dt = clamp(t - this.was, 0, 0.2), to = t - taps.last < 3.5 && t >= taps.last ? 1 : 0; this.was = t
    this.out += (to - this.out) * Math.min(1, dt * (to ? 14 : 7)); if (Math.abs(to - this.out) < 0.004) this.out = to
    const k = this.out; this.group.visible = k > 0.02
    this.group.position.set(this.at[0], this.at[1] - (1 - k) * 0.20, this.at[2]); this.group.scale.setScalar(Math.max(k, 0.01))
    for (const c of this.caps) {
      const h = taps.hits.findLast(h => h.col === c.col && h.row === c.row), d = h ? t - h.t : 9
      c.o.position.y = this.top * 0.72 - this.u * 0.30 * (d < 0.10 ? 1 : clamp(1 - (d - 0.10) / 0.10, 0, 1))
    }
    this.group.updateMatrixWorld()
  }
  /// 第 i 只爪子的掌心该在哪：刚敲的时候贴着键，马上弹起来，然后悬在键上面等下一个。
  paw(i, t) {
    const all = taps.hits.filter(h => h.hand === i), h = all.at(-1), g = all.at(-2), d = h ? t - h.t : 9, home = [i ? 6.6 : 2.4, 1.4]
    const from = g && h.t - g.t < 0.8 ? [g.col, g.row] : home, to = h && d < 1.2 ? [h.col, h.row] : home, k = h ? clamp((d < 1.2 ? d + 0.05 : d - 1.2) / 0.09, 0, 1) : 1, back = d < 1.2 ? from : [h?.col ?? home[0], h?.row ?? home[1]]
    const [x, y, z] = this.key(back[0] + (to[0] - back[0]) * k, back[1] + (to[1] - back[1]) * k)
    const up = d < 0.07 ? -0.10 : 0.22 + 1.6 * Math.max(0, Math.sin(clamp((d - 0.07) / 0.22, 0, 1) * Math.PI))
    return this.group.localToWorld(new THREE.Vector3(x, y + this.u * (0.21 + up), z))
  }
  /// 刚敲那一下，身子跟着顿一顿。
  nod(t) { const d = t - taps.last; return d >= 0 && d < 0.18 ? Math.sin(d / 0.18 * Math.PI) * this.out : 0 }
}
