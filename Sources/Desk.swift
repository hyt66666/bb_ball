// 打字时摆出来的小键盘：按哪个键，哪个键帽陷下去，管那半边的爪子过去敲一下。和 Windows 版 windows/desk.js 是同一套，要一起改。

import AppKit
import os
import SceneKit
import SwiftUI

/// 刚敲过的键：t 是几秒敲的，hand 是哪只爪子。只留最近几个，几秒就忘。
enum Taps {
    struct Hit { let t: Double, name: String, hand: Int }
    struct Log { var hits: [Hit] = [], last = -1e9, hand = 0 }
    static let log = OSAllocatedUnfairLock(initialState: Log())
    /// 照着真键盘摆：一排一排从左到右，冒号后面是几格宽，没写就是一格。上下方向键叠在一格里。Windows 版摆的是 Windows 键盘，只有两头和最下面一排不一样。
    private static let board = [
        "esc:1.5 f1 f2 f3 f4 f5 f6 f7 f8 f9 f10 f11 f12 lock",
        "` 1 2 3 4 5 6 7 8 9 0 - = back:1.5",
        "tab:1.5 q w e r t y u i o p [ ] \\",
        "caps:1.75 a s d f g h j k l ; ' enter:1.75",
        "shift:2.25 z x c v b n m , . / shift2:2.25",
        "fn ctrl alt cmd:1.25 space:5 cmd2:1.25 alt2 left up right",
    ]
    /// 左手管到每排的第几格：5、t、g、b 归左手，6、y、h、n 归右手。
    private static let split: [Float] = [6.5, 6, 6.5, 6.75, 7.25, 6.9]
    static let wide: Float = 14.5
    /// 每个键：x、z 是离键盘正中几格，w、d 是几格宽、几格深。键盘朝着它自己，所以从屏幕外看是转了半圈的：空格挨着它，q 在右边，它的左手是画面右边那只爪子（1）。
    struct Cap { let x, z, w, d: Float, hand: Int }
    static let plan: [String: Cap] = {
        var all: [String: Cap] = [:]
        for (r, line) in board.enumerated() {
            var left: Float = 0
            for one in line.split(separator: " ") {
                let p = one.split(separator: ":"), w = p.count > 1 ? Float(p[1])! : 1, x = left + w / 2; left += w
                func put(_ name: String, _ z: Float, _ d: Float) { all[name] = Cap(x: wide / 2 - x, z: 2.5 - Float(r) - z, w: w, d: d, hand: x < split[r] ? 1 : 0) }
                if p[0] == "up" { put("up", -0.25, 0.5); put("down", 0.25, 0.5) } else { put(String(p[0]), 0, 1) }
            }
        }
        return all
    }()
    /// 小键盘上没有的键，按到意思一样的那个上：苹果键盘上 Home 就是 fn 加左箭头。
    private static let same = ["home": "left", "end": "right", "pgup": "up", "pgdn": "down", "del": "back"]
    static func spot(_ key: String) -> String { plan[key] != nil ? key : same[key] ?? "space" }
    /// 这个键在画面上偏左还是偏右，-1 到 1。
    static func side(_ key: String) -> Double { Double(plan[spot(key)]!.x / (wide / 2)) }

    /// 空格两只爪子轮着来。
    static func tap(_ key: String, _ t: Double) {
        let name = spot(key)
        log.withLock { l in
            l.hand = name == "space" ? 1 - l.hand : plan[name]!.hand; l.last = t
            l.hits = Array((l.hits.filter { t - $0.t < 4 } + [Hit(t: t, name: name, hand: l.hand)]).suffix(24))
        }
    }
}

private func clamp(_ x: Double, _ a: Double = 0, _ b: Double = 1) -> Double { min(b, max(a, x)) }

/// 塑料：左上来的柔光，和身上同一盏灯。
private func plastic() -> SCNMaterial {
    let m = SCNMaterial(); m.lightingModel = .constant
    m.shaderModifiers = [.fragment: "#pragma arguments\nfloat3 dye;\n#pragma body\nfloat3 n = normalize((scn_frame.inverseViewTransform * float4(_surface.normal, 0)).xyz); float s = saturate(dot(n, normalize(float3(-0.45, 0.78, 0.62))) * 0.5 + 0.5); float3 c = dye * mix(0.34, 1.04, s * s);" + paint("c")]
    return m
}

final class Desk {
    let group = SCNNode()
    private(set) var out = 0.0
    private let at: V3, u: Float, top: Float, board = plastic(), keys = plastic(), mark = plastic(), hot = plastic()
    private var was = 0.0, caps: [(name: String, node: SCNNode, dyed: Bool, lit: Bool)] = [], log = Taps.Log()

    /// at 是键盘中间放哪，wide 多宽，tilt 往镜头这边翻多少。
    init(_ at: V3, wide: Float, tilt: Float) {
        self.at = at; u = wide / (Taps.wide + 0.6); top = u * 0.62
        group.eulerAngles.x = CGFloat(tilt); group.isHidden = true
        func add(_ w: Float, _ h: Float, _ d: Float, _ r: Float, _ m: SCNMaterial) -> SCNNode { let b = SCNBox(width: CGFloat(w), height: CGFloat(h), length: CGFloat(d), chamferRadius: CGFloat(r)); b.materials = [m]; let n = SCNNode(geometry: b); group.addChildNode(n); return n }
        _ = add(wide, u * 0.62, u * 6.6, u * 0.30, board)
        for (name, k) in Taps.plan {
            let dyed = ["esc", "enter", "space"].contains(name), n = add(u * (k.w - 0.13), u * 0.46, u * (k.d - 0.13), u * 0.15, dyed ? mark : keys)
            n.simdPosition = key(k.x, k.z); caps.append((name, n, dyed, false))
        }
    }
    private func key(_ col: Float, _ row: Float) -> V3 { V3(col * u, top * 0.72, row * u) }
    func wear(_ b: Int, _ k: Int, _ m: Int) { for (x, c) in [(board, b), (keys, k), (mark, m), (hot, 0xb2b2b6)] { x.setValue(linear(c), forKey: "dye") } }

    /// 停下来三秒半就收回去。
    func set(_ t: Double) {
        log = Taps.log.withLock { $0 }
        let dt = clamp(t - was, 0, 0.2), to = t >= log.last && t - log.last < 3.5 ? 1.0 : 0; was = t
        out += (to - out) * min(1, dt * (to > 0 ? 14 : 7)); if abs(to - out) < 0.004 { out = to }
        group.isHidden = out <= 0.02
        group.simdPosition = V3(at.x, at.y - Float(1 - out) * 0.20, at.z); group.simdScale = V3(repeating: max(Float(out), 0.01))
        for (i, c) in caps.enumerated() {
            let d = log.hits.last { $0.name == c.name }.map { t - $0.t } ?? 9
            c.node.simdPosition.y = top * 0.72 - u * 0.30 * Float(d < 0.10 ? 1 : clamp(1 - (d - 0.10) / 0.10))
            if c.lit != (d < 0.35) { caps[i].lit.toggle(); c.node.geometry!.materials = [caps[i].lit ? hot : c.dyed ? mark : keys] }   // 刚敲的变灰，爪子抬起来看得见是哪个
        }
    }
    /// 第 i 只爪子的掌心该在哪：刚敲的时候贴着键，马上弹起来，然后悬在键上面等下一个。
    func paw(_ i: Int, _ t: Double) -> V3 {
        let all = log.hits.filter { $0.hand == i }, h = all.last, g = all.dropLast().last, d = h.map { t - $0.t } ?? 9, spot = { (n: String) in let k = Taps.plan[n]!; return SIMD2(k.x, k.z) }, home = spot(i == 1 ? "d" : "k")
        let here = h.map { spot($0.name) } ?? home, busy = h != nil && d < 1.2
        let from = busy ? (g != nil && h!.t - g!.t < 0.8 ? spot(g!.name) : home) : here, to = busy ? here : home
        let k = h == nil ? 1 : Float(clamp((d < 1.2 ? d + 0.05 : d - 1.2) / 0.09)), s = from + (to - from) * k, p = key(s.x, s.y)
        let up = d < 0.07 ? -0.10 : 0.30 + 1.5 * max(0, sin(clamp((d - 0.07) / 0.22) * .pi))
        return group.simdConvertPosition(V3(p.x, p.y + u * Float(0.21 + up), p.z), to: nil)
    }
    /// 刚敲那一下，身子跟着顿一顿。
    func nod(_ t: Double) -> Double { let d = t - log.last; return d >= 0 && d < 0.18 ? sin(d / 0.18 * .pi) * out : 0 }
}

// MARK: - 蹦出来的字

/// 字能选的颜色和大小；颜色的第一个是跟着毛色。
enum Ink {
    static let all: [(name: String, color: Int?)] = [("跟着毛色", nil), ("黑", 0x26262b), ("白", 0xffffff), ("红", 0xe5383b), ("橙", 0xf5852a), ("黄", 0xf7c325), ("绿", 0x2fa84f), ("蓝", 0x2f6df6), ("紫", 0x8b4fe0)]
    static let sizes: [(name: String, px: Double)] = [("小", 15), ("中", 20), ("大", 26), ("特大", 32)]
    static func bright(_ c: Int) -> Bool { Double(c >> 16) * 0.299 + Double(c >> 8 & 255) * 0.587 + Double(c & 255) * 0.114 > 150 }
}

/// 从头顶蹦出来，飘上去，淡掉。左边的键从左边蹦，右边的从右边。x、y 从左上角量，不算多留的那一圈。
struct Pop: Identifiable {
    static let life = 1.05
    let id: Int, text: String, x, y, rise, px, big: Double, ink: Int, born: Double, at, reach: Int

    @MainActor init(id: Int, key: String, text: String, skin: Skin, born: Double, ink pick: Int = 0, size: Int = 1) {
        big = Ink.sizes[min(max(size, 0), Ink.sizes.count - 1)].px
        let step = big * 1.1, n = Int((skin.rabbit ? 132 : 88) / step) + 1, mid = Double(n - 1) / 2, long = text.count > 1
        reach = long ? 1 : 0; at = Pop.lane(mid + Taps.side(key) * mid, n, reach, born)
        self.id = id; self.text = text; self.born = born; ink = Ink.all[min(max(pick, 0), Ink.all.count - 1)].color ?? skin.pop; px = long ? big * 0.75 : big; rise = skin.rabbit ? -34 : -30
        x = (skin.rabbit ? 82 : 53) + (Double(at) - mid) * step; y = (skin.rabbit ? 50 : 14) + [0, -5, 3][id % 3]
    }
    /// 字没有底，叠在一起就糊了，所以分几条道，挑离那个键最近、刚才没人用过的；都用过就用最早用的，旧字还没飘开、会撞上的就顶掉。长的（像 ⌘C）小一号，占三条。
    func bumps(_ old: Pop) -> Bool { born - old.born < big / 55 && abs(at - old.at) <= reach + old.reach }
    @MainActor private static var lanes: [Int: Double] = [:]
    @MainActor private static func lane(_ want: Double, _ n: Int, _ r: Int, _ t: Double) -> Int {
        lanes = lanes.filter { $0.value < t }
        func last(_ i: Int) -> Double { (i - r...i + r).map { lanes[$0] ?? -99 }.max()! }
        let all = (r..<n - r).sorted { (abs(Double($0) - want), $0) < (abs(Double($1) - want), $1) }
        let at = all.first { t - last($0) > 0.7 } ?? all.min { last($0) < last($1) }!
        for k in at - r...at + r { lanes[k] = t }
        return at
    }
    /// 过了多久（0 到 1）时的大小、高低、深浅。
    func pose(_ now: Double, still: Bool) -> (size: Double, dy: Double, show: Double) {
        let u = clamp((now - born) / Pop.life)
        if still { return (1, 0, u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3) }
        func go(_ a: Double, _ b: Double, _ x: Double, _ y: Double) -> Double { let k = clamp((u - a) / (b - a)); return x + (y - x) * k * k * (3 - 2 * k) }
        if u < 0.14 { return (go(0, 0.14, 0.3, 1.18), go(0, 0.14, 12, -3), go(0, 0.14, 0, 1)) }
        if u < 0.26 { return (go(0.14, 0.26, 1.18, 1), go(0.14, 0.26, -3, -5), 1) }
        let k = 1 - clamp((u - 0.26) / 0.74); return (go(0.26, 1, 1, 0.92), rise + (-5 - rise) * k * k, u < 0.65 ? 1 : go(0.65, 1, 1, 0))
    }
}

struct PopView: View {
    let pop: Pop, now: Double, still: Bool
    var body: some View {
        let p = pop.pose(now, still: still), rim = Ink.bright(pop.ink) ? Color.black.opacity(0.75) : .white   // 边上描一圈细的反色，什么背景上都看得清
        Text(pop.text).font(.system(size: pop.px, weight: .heavy, design: .rounded)).foregroundStyle(Color(nsColor: rgb(pop.ink))).fixedSize()
            .shadow(color: rim, radius: 0.5).shadow(color: rim, radius: 0.7).shadow(color: .black.opacity(0.3), radius: 1.2, y: 1)
            .scaleEffect(p.size).opacity(p.show).offset(y: p.dy)
    }
}
