// 它现在什么心情：被摸着、打哈欠、睡着。只管算「有几分」，怎么动在 puff.js 和 rabbit.js 里。和 Mac 版 Sources/Feel.swift 是同一套，改了一边另一边要跟着改。

const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
/// 平时：什么都没有，样子和没这些功能时一样。
export const CALM = {pat: 0, side: [0, 0], yawn: 0, doze: 0, start: 0}

export class Feel {
  constructor() { Object.assign(this, CALM, {side: [0, 0], nap: false, turned: -99, deep: 0, was: 0}) }
  /// pat 是正在摸，side 是开始摸的时候手大概在身上哪边（右、上是正，边上是 1），nap 是没人理它了。
  step(t, pat, side, nap) {
    const dt = clamp(t - this.was, 0, 0.2), go = (a, b, k) => Math.abs(b - a) < 0.003 ? b : a + (b - a) * Math.min(1, dt * k); this.was = t
    if (nap !== this.nap) { this.nap = nap; this.turned = t; this.deep = this.doze }
    const d = t - this.turned
    this.pat = go(this.pat, pat ? 1 : 0, 8); this.side = this.side.map((s, i) => go(s, pat ? side[i] : 0, 9))
    this.yawn = nap ? smooth(0.1, 0.8, d) * smooth(2.5, 1.7, d) : 0   // 先打个哈欠
    this.doze = go(this.doze, nap && d > 2.2 ? 1 : 0, nap ? 1.8 : 10)
    this.start = !nap && d < 0.55 ? Math.sin(d / 0.55 * Math.PI) * this.deep : 0   // 醒的时候一激灵
    return this
  }
}

/// 鼠标是不是在它身上来回蹭：蹭过的路攒起来，停下来慢慢散掉。直直穿过去最多攒到 2，不算摸。
export class Rub {
  constructor() { this.sum = 0; this.on = false; this.last = null; this.t = 0; this.mid = [0, 0]; this.hand = [0, 0] }
  /// x、y 是离身子中间几个半径；held 是正按着鼠标键，那是在点它、拖它。
  move(x, y, held, t) {
    const inside = Math.hypot(x, y) < 1 && !held
    this.sum = Math.min(4, this.sum * Math.exp(-(t - this.t) / 1.2) + (inside && this.last ? Math.hypot(x - this.last[0], y - this.last[1]) : 0)); this.t = t
    this.mid = !inside ? this.mid : this.last ? this.mid.map((m, i) => m + ([x, y][i] - m) * 0.08) : [x, y]
    this.last = inside ? [x, y] : null
    const on = !held && this.sum > (this.on ? 1 : 2.3)
    if (on && !this.on) this.hand = this.mid   // 大概在摸哪边，开始摸的时候定下来；手来回动，它不跟着晃
    return this.on = on
  }
}
