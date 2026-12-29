// 打字时摆出来的小键盘：按哪个键，哪个键帽陷下去，管那半边的爪子过去敲一下。和 Windows 版 windows/desk.js 是同一套，要一起改。

import AppKit
import os
import SceneKit
import SwiftUI

/// 刚敲过的键：t 是几秒敲的，hand 是哪只爪子。只留最近几个，几秒就忘。
enum Taps {
    struct Hit { let t: Double, col: Float, row: Float, hand: Int }
    struct Log { var hits: [Hit] = [], last = -1e9, hand = 0 }
    static let log = OSAllocatedUnfairLock(initialState: Log())
    private static let rows = ["qwertyuiop", "asdfghjkl;", "zxcvbnm,./", ""].map(Array.init), digits = Array("1234567890")
    private static let named: [String: (Float, Float)] = ["space": (4.5, 3), "enter": (9, 1), "back": (9, 0), "tab": (0, 0), "esc": (0, 0), "left": (7, 3), "up": (8, 2), "down": (8, 3), "right": (9, 3)]
    /// 这个键在第几列（0 到 9）、第几排（0 到 3）。小键盘上没有的键，随便找个固定的地方。
    static func spot(_ key: String) -> (Float, Float) {
        if let p = named[key] { return p }
        guard let k = key.first else { return (4.5, 1) }
        if let d = digits.firstIndex(of: k), key.count == 1 { return (Float(d), 0) }
        if key.count == 1 { for (r, s) in rows.enumerated() { if let c = s.firstIndex(of: k) { return (Float(c), Float(r)) } } }
        let n = Int(k.utf16.first!); return (Float(n % 10), Float((n >> 2) % 3))
    }
    static func tap(_ key: String, _ t: Double) {
        let (col, row) = spot(key)
        log.withLock { l in
            l.hand = col == 4.5 ? 1 - l.hand : col < 4.5 ? 0 : 1; l.last = t
            l.hits = Array((l.hits.filter { t - $0.t < 4 } + [Hit(t: t, col: col, row: row, hand: l.hand)]).suffix(24))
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
    private let at: V3, u: Float, top: Float, board = plastic(), keys = plastic(), mark = plastic()
    private var was = 0.0, caps: [(col: Float, row: Float, node: SCNNode)] = [], log = Taps.Log()

    /// at 是键盘中间放哪，wide 多宽，tilt 往镜头这边翻多少。
    init(_ at: V3, wide: Float, tilt: Float) {
        self.at = at; u = wide / 10.7; top = u * 0.62
        group.eulerAngles.x = CGFloat(tilt); group.isHidden = true
        func add(_ w: Float, _ h: Float, _ d: Float, _ r: Float, _ m: SCNMaterial) -> SCNNode { let b = SCNBox(width: CGFloat(w), height: CGFloat(h), length: CGFloat(d), chamferRadius: CGFloat(r)); b.materials = [m]; let n = SCNNode(geometry: b); group.addChildNode(n); return n }
        _ = add(wide, u * 0.62, u * 4.6, u * 0.28, board)
        for r in 0..<4 { for c in 0..<10 {
            if r == 3, c > 2, c < 7 { continue }
            let bar = r == 3 && c == 2, dyed = bar || r == 1 && c == 9 || r == 0 && c == 0
            caps.append((bar ? 4.5 : Float(c), Float(r), add(bar ? u * 4.86 : u * 0.86, u * 0.42, u * 0.86, u * 0.16, dyed ? mark : keys)))
        } }
        for k in caps { k.node.simdPosition = key(k.col, k.row) }
    }
    private func key(_ col: Float, _ row: Float) -> V3 { V3((col - 4.5) * u, top * 0.72, (row - 1.5) * u * 1.04) }
    func wear(_ b: Int, _ k: Int, _ m: Int) { for (x, c) in [(board, b), (keys, k), (mark, m)] { x.setValue(linear(c), forKey: "dye") } }

    /// 停下来三秒半就收回去。
    func set(_ t: Double) {
        log = Taps.log.withLock { $0 }
        let dt = clamp(t - was, 0, 0.2), to = t >= log.last && t - log.last < 3.5 ? 1.0 : 0; was = t
        out += (to - out) * min(1, dt * (to > 0 ? 14 : 7)); if abs(to - out) < 0.004 { out = to }
        group.isHidden = out <= 0.02
        group.simdPosition = V3(at.x, at.y - Float(1 - out) * 0.20, at.z); group.simdScale = V3(repeating: max(Float(out), 0.01))
        for c in caps {
            let d = log.hits.last { $0.col == c.col && $0.row == c.row }.map { t - $0.t } ?? 9
            c.node.simdPosition.y = top * 0.72 - u * 0.30 * Float(d < 0.10 ? 1 : clamp(1 - (d - 0.10) / 0.10))
        }
    }
    /// 第 i 只爪子的掌心该在哪：刚敲的时候贴着键，马上弹起来，然后悬在键上面等下一个。
    func paw(_ i: Int, _ t: Double) -> V3 {
        let all = log.hits.filter { $0.hand == i }, h = all.last, g = all.dropLast().last, d = h.map { t - $0.t } ?? 9, home = SIMD2<Float>(i == 1 ? 6.6 : 2.4, 1.4)
        let here = h.map { SIMD2($0.col, $0.row) } ?? home, busy = h != nil && d < 1.2
        let from = busy ? (g != nil && h!.t - g!.t < 0.8 ? SIMD2(g!.col, g!.row) : home) : here, to = busy ? here : home
        let k = h == nil ? 1 : Float(clamp((d < 1.2 ? d + 0.05 : d - 1.2) / 0.09)), s = from + (to - from) * k, p = key(s.x, s.y)
        let up = d < 0.07 ? -0.10 : 0.22 + 1.6 * max(0, sin(clamp((d - 0.07) / 0.22) * .pi))
        return group.simdConvertPosition(V3(p.x, p.y + u * Float(0.21 + up), p.z), to: nil)
    }
    /// 刚敲那一下，身子跟着顿一顿。
    func nod(_ t: Double) -> Double { let d = t - log.last; return d >= 0 && d < 0.18 ? sin(d / 0.18 * .pi) * out : 0 }
}

// MARK: - 蹦出来的字

/// 从头顶蹦出来，飘上去，淡掉。左边的键从左边蹦，右边的从右边。x、y 从左上角量，不算多留的那一圈。
struct Pop: Identifiable {
    static let life = 1.05
    let id: Int, text: String, x, y, rise: Double, ink: Int, born: Double

    init(id: Int, key: String, text: String, skin: Skin, born: Double) {
        let far = skin.rabbit ? 62.0 : 38, side = Double(Taps.spot(key).0) / 4.5 - 1
        self.id = id; self.text = text; self.born = born; ink = skin.rabbit ? 0x6c5547 : skin.dark; rise = skin.rabbit ? -34 : -30
        x = (skin.rabbit ? 82 : 53) + side * far * 0.9 + [-8, 8, 0][id % 3]; y = (skin.rabbit ? 50 : 14) + [0, -7, 4][id % 3]
    }
    /// 过了多久（0 到 1）时的大小、高低、深浅。
    func pose(_ now: Double, still: Bool) -> (size: Double, dy: Double, show: Double) {
        let u = clamp((now - born) / Pop.life)
        if still { return (1, 0, u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3) }
        func go(_ a: Double, _ b: Double, _ x: Double, _ y: Double) -> Double { let k = clamp((u - a) / (b - a)); return x + (y - x) * k * k * (3 - 2 * k) }
        if u < 0.14 { return (go(0, 0.14, 0.3, 1.18), go(0, 0.14, 12, -3), go(0, 0.14, 0, 1)) }
        if u < 0.26 { return (go(0.14, 0.26, 1.18, 1), go(0.14, 0.26, -3, -5), 1) }
        return (go(0.26, 1, 1, 0.92), go(0.26, 1, -5, rise), u < 0.65 ? 1 : go(0.65, 1, 1, 0))
    }
}

struct PopView: View {
    let pop: Pop, now: Double, still: Bool
    var body: some View {
        let p = pop.pose(now, still: still)
        Text(pop.text).font(.system(size: 15, weight: .semibold, design: .rounded)).foregroundStyle(Color(nsColor: rgb(pop.ink))).fixedSize()
            .padding(.horizontal, 5).frame(minWidth: 20, minHeight: 20)
            .background(RoundedRectangle(cornerRadius: 7).fill(Color(nsColor: rgb(0xfffdf9))).shadow(color: .black.opacity(0.28), radius: 2.5, y: 2))
            .scaleEffect(p.size).opacity(p.show).offset(y: p.dy)
    }
}
