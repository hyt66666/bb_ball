// 打字时摆出来的小键盘：按哪个键，哪个键帽陷下去，管那半边的爪子过去敲一下。和 Mac 版 Sources/Desk.swift 是同一套，要一起改。

import * as THREE from './node_modules/three/build/three.module.js'

const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
/// 照着真键盘摆：一排一排从左到右，冒号后面是几格宽，没写就是一格。上下方向键叠在一格里。Mac 版摆的是苹果键盘，只有两头和最下面一排不一样。
const board = [
  'esc:1.5 f1 f2 f3 f4 f5 f6 f7 f8 f9 f10 f11 f12 del:1.5',
  '` 1 2 3 4 5 6 7 8 9 0 - = back:2',
  'tab:1.5 q w e r t y u i o p [ ] \\:1.5',
  "caps:1.75 a s d f g h j k l ; ' enter:2.25",
  'shift:2.25 z x c v b n m , . / shift2:2.75',
  'ctrl:1.25 win:1.25 alt:1.25 space:6.25 alt2 ctrl2 left up right',
]
/// 左手管到每排的第几格：5、t、g、b 归左手，6、y、h、n 归右手。
const split = [6.5, 6, 6.5, 6.75, 7.25, 6.9], WIDE = 15
/// 每个键：x、z 是离键盘正中几格，w、d 是几格宽、几格深。键盘朝着它自己，所以从屏幕外看是转了半圈的：空格挨着它，q 在右边，它的左手是画面右边那只爪子（1）。
export const plan = {}
for (const [r, line] of board.entries()) {
  let left = 0
  for (const one of line.split(' ')) {
    const [name, w = 1] = one.split(':'), x = left + w / 2; left += +w
    const put = (name, z, d) => { plan[name] = {x: WIDE / 2 - x, z: 2.5 - r - z, w: +w, d, hand: x < split[r] ? 1 : 0} }
    if (name === 'up') { put('up', -0.25, 0.5); put('down', 0.25, 0.5) } else put(name, 0, 1)
  }
}
/// 小键盘上没有的键，按到意思一样的那个上。
const same = {home: 'left', end: 'right', pgup: 'up', pgdn: 'down'}
export const spot = key => plan[key] ? key : same[key] ?? 'space'
/// 这个键在画面上偏左还是偏右，-1 到 1。
export const side = key => plan[spot(key)].x / (WIDE / 2)

/// 刚敲过的键：t 是几秒敲的，hand 是哪只爪子。空格两只爪子轮着来。
export const taps = {hits: [], last: -99, hand: 0}
export function tap(key, t) {
  const name = spot(key)
  taps.hand = name === 'space' ? 1 - taps.hand : plan[name].hand; taps.last = t
  taps.hits = [...taps.hits.filter(h => t - h.t < 4), {t, name, hand: taps.hand}].slice(-24)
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
    const u = this.u = wide / (WIDE + 0.6)
    this.at = at; this.out = 0; this.was = 0; this.top = u * 0.62
    this.group = new THREE.Group(); this.group.rotation.x = tilt; this.group.visible = false
    this.board = plastic(0xffffff); this.keys = plastic(0xffffff); this.mark = plastic(0xffffff); this.hot = plastic(0xffffff)
    const add = (w, h, d, r, m) => { const o = new THREE.Mesh(brick(w, h, d, r), m); this.group.add(o); return o }
    add(wide, u * 0.62, u * 6.6, u * 0.30, this.board)
    this.caps = Object.entries(plan).map(([name, k]) => {
      const dyed = ['esc', 'enter', 'space'].includes(name), o = add(u * (k.w - 0.13), u * 0.46, u * (k.d - 0.13), u * 0.15, dyed ? this.mark : this.keys)
      o.position.set(...this.key(k)); return {name, o, dyed}
    })
  }
  key(k) { return [k.x * this.u, this.top * 0.72, k.z * this.u] }
  wear(board, keys, mark, hot) { this.board.uniforms.paint.value.set(board); this.keys.uniforms.paint.value.set(keys); this.mark.uniforms.paint.value.set(mark); this.hot.uniforms.paint.value.set(hot) }

  /// 停下来三秒半就收回去。
  set(t) {
    const dt = clamp(t - this.was, 0, 0.2), to = t - taps.last < 3.5 && t >= taps.last ? 1 : 0; this.was = t
    this.out += (to - this.out) * Math.min(1, dt * (to ? 14 : 7)); if (Math.abs(to - this.out) < 0.004) this.out = to
    const k = this.out; this.group.visible = k > 0.02
    this.group.position.set(this.at[0], this.at[1] - (1 - k) * 0.20, this.at[2]); this.group.scale.setScalar(Math.max(k, 0.01))
    for (const c of this.caps) {
      const h = taps.hits.findLast(h => h.name === c.name), d = h ? t - h.t : 9
      c.o.position.y = this.top * 0.72 - this.u * 0.30 * (d < 0.10 ? 1 : clamp(1 - (d - 0.10) / 0.10, 0, 1))
      c.o.material = d < 0.35 ? this.hot : c.dyed ? this.mark : this.keys   // 刚敲的变个颜色，爪子抬起来看得见是哪个
    }
    this.group.updateMatrixWorld()
  }
  /// 第 i 只爪子的掌心该在哪：刚敲的时候贴着键，马上弹起来，然后悬在键上面等下一个。
  paw(i, t) {
    const all = taps.hits.filter(h => h.hand === i), h = all.at(-1), g = all.at(-2), d = h ? t - h.t : 9, home = plan[i ? 'd' : 'k']
    const from = g && h.t - g.t < 0.8 ? plan[g.name] : home, to = h && d < 1.2 ? plan[h.name] : home, k = h ? clamp((d < 1.2 ? d + 0.05 : d - 1.2) / 0.09, 0, 1) : 1, back = d < 1.2 || !h ? from : plan[h.name]
    const [x, y, z] = this.key({x: back.x + (to.x - back.x) * k, z: back.z + (to.z - back.z) * k})
    const up = d < 0.07 ? -0.10 : 0.30 + 1.5 * Math.max(0, Math.sin(clamp((d - 0.07) / 0.22, 0, 1) * Math.PI))
    return this.group.localToWorld(new THREE.Vector3(x, y + this.u * (0.21 + up), z))
  }
  /// 刚敲那一下，身子跟着顿一顿。
  nod(t) { const d = t - taps.last; return d >= 0 && d < 0.18 ? Math.sin(d / 0.18 * Math.PI) * this.out : 0 }
}
