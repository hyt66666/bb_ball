// 它现在什么心情：被摸着、打哈欠、睡着；还有身边冒的爱心、飘的 z。和 Windows 版 windows/feel.js 是同一套，改了一边另一边要跟着改。

import AppKit
import os
import simd
import SwiftUI

/// 各有几分。平时都是 0，样子和没这些功能时一样。side 是开始摸的时候手大概在身上哪边（右、上是正，边上是 1）；start 是醒的时候那一激灵。
struct Mood {
    var pat = 0.0, side = SIMD2<Double>.zero, yawn = 0.0, doze = 0.0, start = 0.0
}

/// 外面看到的事实：是不是正在摸，手在哪边，是不是没人理了。
enum Care {
    struct Now { var pat = false, side = SIMD2<Double>.zero, nap = false }
    static let at = OSAllocatedUnfairLock(initialState: Now())
    /// 几秒没人动鼠标键盘它就睡；试的时候用 -nap 2 调短。
    static let wait = { let n = UserDefaults.standard.double(forKey: "nap"); return n > 0 ? n : 300 }()
    /// 多久没人动鼠标键盘了。只问多久，不看动了什么，不用权限。
    static var idle: Double { CGEventSource.secondsSinceLastEventType(.hidSystemState, eventType: CGEventType(rawValue: ~0)!) }
}

/// 把事实慢慢变成心情。
struct Feel {
    private(set) var mood = Mood()
    private var nap = false, turned = -99.0, deep = 0.0, was = 0.0

    mutating func step(_ t: Double, _ now: Care.Now) -> Mood {
        func smooth(_ a: Double, _ b: Double, _ x: Double) -> Double { let t = min(max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t) }
        let dt = min(max(t - was, 0), 0.2); was = t
        func go(_ a: Double, _ b: Double, _ k: Double) -> Double { abs(b - a) < 0.003 ? b : a + (b - a) * min(1, dt * k) }
        if now.nap != nap { nap = now.nap; turned = t; deep = mood.doze }
        let d = t - turned, side = now.pat ? now.side : .zero
        mood.pat = go(mood.pat, now.pat ? 1 : 0, 8); mood.side = SIMD2(go(mood.side.x, side.x, 9), go(mood.side.y, side.y, 9))
        mood.yawn = nap ? smooth(0.1, 0.8, d) * smooth(2.5, 1.7, d) : 0   // 先打个哈欠
        mood.doze = go(mood.doze, nap && d > 2.2 ? 1 : 0, nap ? 1.8 : 10)
        mood.start = !nap && d < 0.55 ? sin(d / 0.55 * .pi) * deep : 0
        return mood
    }
}

/// 被摸时耳朵怎么动。
enum Ears {
    /// 同样的数进去，同样的 0…1 出来，前后看不出规律。
    private static func luck(_ n: Int, _ k: Int) -> Double {
        var h = (UInt32(truncatingIfNeeded: n) &* 0x9e3779b1) ^ (UInt32(k + 1) &* 0x85ebca6b)
        h = (h ^ h >> 16) &* 0x45d9f3b; h = (h ^ h >> 16) &* 0x45d9f3b; return Double(h ^ h >> 16) / 4294967296
    }
    /// 一只耳朵自己抖的：两只各走各的，隔多久、多大劲、一下还是连着两下都不一定；猛地一弹，再晃几下停住。
    /// 两串长短不一的叠在一起，间隔才散得开。
    private static func jerk(_ i: Int, _ t: Double) -> SIMD2<Double> { once(3.3 + Double(i) * 0.7, i * 32, t) + once(4.9 + Double(i) * 0.7, i * 32 + 16, t) }
    private static func once(_ slot: Double, _ seed: Int, _ t: Double) -> SIMD2<Double> {
        let n = Int((t / slot).rounded(.down)), r = { (k: Int) in luck(n, seed + k) }
        func hit(_ x: Double, _ power: Double, _ beat: Double, _ fade: Double) -> Double { x < 0 ? 0 : sin(x / beat * .pi * 2) * exp(-x / fade) * power }
        if r(0) > 0.72 { return .zero }
        let x = t - Double(n) * slot - r(1) * (slot - 1.1), power = 0.12 + r(2) * r(2) * 0.26, beat = 0.22 + r(3) * 0.14, fade = 0.09 + r(4) * 0.09
        let v = hit(x, power, beat, fade) + (r(5) < 0.35 ? hit(x - 0.16 - r(6) * 0.22, power * (0.4 + r(7) * 0.5), beat, fade) : 0)
        return SIMD2(v, v * (r(8) * 1.4 - 0.7))
    }
    /// 第 i 只转多少：往外、往前。慢慢地飘一点，隔一阵抖一下，另一只抖的时候也被带着动一点。
    static func twitch(_ i: Int, _ t: Double) -> SIMD2<Double> {
        let a = jerk(i, t), b = jerk(1 - i, t - 0.05), k = Double(i)
        func slow(_ p: Double, _ q: Double, _ s: Double) -> Double { sin(t * p + k * 2.1 + s) * 0.6 + sin(t * q + k * 4.7 + s) * 0.4 }
        return a + b * 0.22 + SIMD2(slow(0.83, 1.94, 0) * 0.035, slow(0.61, 1.47, 1.3) * 0.04)
    }
}

/// 鼠标是不是在它身上来回蹭：蹭过的路攒起来，停下来慢慢散掉。直直穿过去最多攒到 2，不算摸。
struct Rub {
    private var sum = 0.0, last: SIMD2<Double>?, was = 0.0
    private var mid = SIMD2<Double>.zero
    private(set) var on = false
    /// 大概在摸哪边，开始摸的时候定下来；手来回动，它不跟着晃。
    private(set) var hand = SIMD2<Double>.zero
    /// p 是离身子中间几个半径；held 是正按着鼠标键，那是在点它、拖它。
    mutating func move(_ p: SIMD2<Double>, held: Bool, _ t: Double) {
        let inside = simd_length(p) < 1 && !held
        sum = min(4, sum * exp(-(t - was) / 1.2) + (inside && last != nil ? simd_length(p - last!) : 0)); was = t
        if inside { mid = last == nil ? p : mid + (p - mid) * 0.12 }
        last = inside ? p : nil
        let now = !held && sum > (on ? 1 : 2.3)
        if now, !on { hand = mid }
        on = now
    }
}

/// 被摸时冒的小爱心，在它右上角，窗口不用为这个变大。
struct Heart: Identifiable { static let life = 1.3; let id: Int, born: Double }

/// 睡着飘的 z。交给 SwiftUI 一帧帧排，睡着反而比醒着还费，所以画好一张，三个图层自己掐表挪。
@MainActor enum Zee {
    private static var made: (ink: Int, image: NSImage)?
    static func image(_ ink: Int) -> NSImage {
        if let made, made.ink == ink { return made.image }
        let rim = Ink.bright(ink) ? Color.black.opacity(0.75) : .white
        let r = ImageRenderer(content: Text("z").font(.system(size: 20, weight: .heavy, design: .rounded)).foregroundStyle(Color(nsColor: rgb(ink))).fixedSize()
            .shadow(color: rim, radius: 0.6).shadow(color: rim, radius: 0.9).shadow(color: .black.opacity(0.3), radius: 1.4, y: 1).padding(4)); r.scale = 3
        let i = r.nsImage ?? NSImage(); made = (ink, i); return i
    }
    /// 第 i 个 z 这时在哪（从左上角量）、是 20 号字的几倍大、多深；d 是睡下多久了。
    static func pose(_ i: Int, _ now: Double, _ d: Double, rabbit: Bool, still: Bool) -> (x: Double, y: Double, size: Double, show: Double) {
        let k = rabbit ? 1.25 : 1, u = still ? 0.25 + Double(i) * 0.25 : (now / 3.6 + Double(i) / 3).truncatingRemainder(dividingBy: 1)
        return ((rabbit ? 112 : 90) + u * 20 * k + (still ? 0 : sin(u * 9 + Double(i)) * 2), (rabbit ? 54 : 32) - u * 25 * k, (8 + u * 9) * k / 20, min(max((d - 2.4) / 1.5, 0), 1) * min(1, u * 5, (1 - u) * 3.5))
    }
}
struct ZeeView: NSViewRepresentable {
    let since: Double, rabbit: Bool, ink: Int, still: Bool
    func makeNSView(context: Context) -> Stage { let v = Stage(); v.show(self); return v }
    func updateNSView(_ v: Stage, context: Context) { v.show(self) }
    static func dismantleNSView(_ v: Stage, coordinator: ()) { v.clock?.invalidate() }

    final class Stage: NSView {
        private let zs = [CALayer(), CALayer(), CALayer()]
        private var now: ZeeView?
        fileprivate var clock: Timer?
        override var isFlipped: Bool { true }
        override func hitTest(_ p: NSPoint) -> NSView? { nil }
        func show(_ n: ZeeView) {
            now = n; wantsLayer = true
            if clock == nil {
                for z in zs { layer?.addSublayer(z) }
                let t = Timer(timeInterval: 1 / 8, repeats: true) { [weak self] _ in MainActor.assumeIsolated { self?.move() } }
                t.tolerance = 0.02; RunLoop.main.add(t, forMode: .common); clock = t
            }
            let i = Zee.image(n.ink); for z in zs { z.contents = i; z.contentsGravity = .resize }
            move()
        }
        private func move() {
            guard let now, window?.occlusionState.contains(.visible) != false else { return }
            let t = Date().timeIntervalSinceReferenceDate, s = Zee.image(now.ink).size
            CATransaction.begin(); CATransaction.setDisableActions(true)
            for (i, z) in zs.enumerated() {
                let p = Zee.pose(i, t, t - now.since, rabbit: now.rabbit, still: now.still)
                z.bounds = CGRect(x: 0, y: 0, width: s.width * p.size, height: s.height * p.size); z.position = CGPoint(x: p.x, y: p.y); z.opacity = Float(p.show)
            }
            CATransaction.commit()
        }
    }
}

/// 冒着的爱心。位置从左上角量，不算多留的那一圈。
struct HeartsView: View {
    let hearts: [Heart], rabbit: Bool, now: Double, still: Bool
    var body: some View {
        let x = rabbit ? 112.0 : 90, y = rabbit ? 54.0 : 32, k = rabbit ? 1.25 : 1
        ZStack {
            ForEach(hearts) { h in
                let u = min(max((now - h.born) / Heart.life, 0), 1), a = h.id % 3, p = pose(u)
                Image(systemName: "heart.fill").font(.system(size: [13, 10, 15][a] * k * 0.92, weight: .bold)).foregroundStyle(Color(nsColor: rgb(0xff5f8f)))
                    .shadow(color: .white, radius: 0.4).shadow(color: .white, radius: 0.5).shadow(color: .white, radius: 0.6).shadow(color: .black.opacity(0.25), radius: 1, y: 1)
                    .scaleEffect(p.size).opacity(p.show).position(x: x + [0, 11, 4][a] + p.dx, y: y - [0, 5, 9][a] + p.dy)
            }
        }
    }
    private func pose(_ u: Double) -> (size: Double, dx: Double, dy: Double, show: Double) {
        if still { return (1, 0, 0, u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3) }
        func go(_ a: Double, _ b: Double, _ x: Double, _ y: Double) -> Double { let k = min(max((u - a) / (b - a), 0), 1); return x + (y - x) * k * k * (3 - 2 * k) }
        if u < 0.18 { return (go(0, 0.18, 0.2, 1.15), 0, go(0, 0.18, 6, 0), go(0, 0.18, 0, 1)) }
        return (u < 0.32 ? go(0.18, 0.32, 1.15, 1) : go(0.32, 1, 1, 0.9), go(0.32, 1, 0, 5), go(0.18, 1, 0, -20), u < 0.7 ? 1 : go(0.7, 1, 1, 0))
    }
}
