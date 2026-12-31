// 长毛兔（安哥拉那种）：有头有身子，长毛一根根按重力垂下来，贴着脸滑过去，成绺。
// 和 windows/rabbit.js 是同一套，随机数也按同样的顺序掷，要一起改。

import SceneKit

private func mix(_ a: Float, _ b: Float, _ t: Float) -> Float { a + (b - a) * t }
private func lerp(_ a: V3, _ b: V3, _ t: Float) -> V3 { a + (b - a) * t }
private func smooth(_ a: Float, _ b: Float, _ x: Float) -> Float { let t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
private func clamp(_ x: Float, _ a: Float, _ b: Float) -> Float { min(b, max(a, x)) }
private func unit(_ a: V3) -> V3 { let l = length(a); return l == 0 ? a : a / l }
private func sign(_ x: Float) -> Float { x > 0 ? 1 : x < 0 ? -1 : 0 }
private func lin(_ h: Int) -> V3 { let c = linear(h); return V3(Float(c.x), Float(c.y), Float(c.z)) }

// 颜色是从照片上量的，稍微提亮一点，光打上去才对得上
private let TAUPE = lin(0xb8a693), DEEP = lin(0x87776a), WHITE = lin(0xfaf5ec), CREAM = lin(0xe2d6c8), PEACH = lin(0xd9bd9a), AMBER = lin(0xb0946f), PINK = lin(0xecc0b8), SEAM = lin(0xa8706c)
private let GREY = lin(0x6c635d), ASH = lin(0xa0958b), TAN = lin(0xb49c80), UMBER = lin(0x806d59), INNER = lin(0x4a3d36)

// MARK: - 形状：几个椭球揉在一起

private struct Ball { let c, r: V3; init(_ c: V3, _ r: V3) { self.c = c; self.r = r }
    func at(_ p: V3) -> Float { let q = (p - c) / r, a = length(q), b = length(q / r); return b == 0 ? -r.min() : a * (a - 1) / b } }
private struct Lump { let k: Float, parts: [Ball]; var dents: [Ball] = [], shape: ((V3) -> V3)?   // dents 是从外面按进去的坑，shape 是先把空间捏一下
    func at(_ o: V3) -> Float { let p = shape?(o) ?? o; var a = parts[0].at(p); for i in 1..<parts.count { let b = parts[i].at(p), h = max(k - abs(a - b), 0) / k; a = min(a, b) - h * h * h * k / 6 }
        for d in dents { let b = d.at(p), k: Float = 0.16, h = max(k - abs(-a - b), 0) / k; a = -(min(-a, b) - h * h * h * k / 6) }
        return a }
    func grad(_ p: V3) -> V3 { let e: Float = 0.004, d = at(p); return unit(V3(at(p + V3(e, 0, 0)) - d, at(p + V3(0, e, 0)) - d, at(p + V3(0, 0, e)) - d)) }
    /// 从里面的 c 往 d 走，走到皮上。
    func reach(_ c: V3, _ d: V3) -> V3 { var a: Float = 0, b: Float = 1.8; for _ in 0..<18 { let m = (a + b) / 2; if at(c + d * m) < 0 { a = m } else { b = m } }; return c + d * ((a + b) / 2) }
}

private let HEAD = V3(-0.56, -0.10, 0.78), SMALL: Float = 0.71   // 头的圆心和缩小多少；头上的东西都相对它，按没缩小的算
// 从鼻头到脑门，侧面看是一条往外鼓的弧，中间不能塌。嘴是圆墩墩两瓣，鼻头微微拱起来；两边腮帮子和下巴底下也往前鼓，把嘴围在中间
private let head = Lump(k: 0.22, parts: [Ball(V3(0, 0.02, 0), V3(0.68, 0.68, 0.62)), Ball(V3(0, 0.34, 0.02), V3(0.54, 0.56, 0.52)), Ball(V3(-0.40, -0.14, 0.14), V3(0.41, 0.42, 0.42)), Ball(V3(0.40, -0.14, 0.14), V3(0.41, 0.42, 0.42)), Ball(V3(0, -0.36, 0.14), V3(0.50, 0.33, 0.46)), Ball(V3(0, 0.02, 0.35), V3(0.27, 0.61, 0.48)), Ball(V3(-0.110, -0.385, 0.48), V3(0.200, 0.190, 0.29)), Ball(V3(0.110, -0.385, 0.48), V3(0.200, 0.190, 0.29)), Ball(V3(0, -0.28, 0.52), V3(0.17, 0.15, 0.22)), Ball(V3(0, -0.47, 0.44), V3(0.14, 0.09, 0.19))],
    // 眼窝：眼睛那里稍微往里收一点
    dents: [-1, 1].map { Ball(V3($0 * 0.98, 0.16, 0.46), V3(0.46, 0.34, 0.46)) },
    // 腮帮子从眼睛往下一路收进去，下半截不能比上面宽；下巴底下磨平，不许戳出个尖
    shape: { V3($0.x * (1 + 0.34 * smooth(0.02, -0.50, $0.y) * smooth(0.16, 0.42, abs($0.x))), $0.y * (1 + 0.12 * smooth(-0.52, -0.68, $0.y)), $0.z) })
// 身子是一颗斜着往右后方趴的大蛋，比头宽一倍
private let body = Lump(k: 0.30, parts: [Ball(V3(0.62, -0.28, -0.62), V3(0.98, 0.82, 0.98)), Ball(V3(0.22, -0.40, -0.18), V3(0.80, 0.68, 0.72)), Ball(V3(-0.36, -0.58, 0.30), V3(0.48, 0.46, 0.44))]), BODY = V3(0.30, -0.38, -0.26), BACK = V3(0.62, 0, -0.78)
private func leg(_ s: Float) -> Lump { Lump(k: 0.08, parts: [Ball(V3(HEAD.x + s * 0.25, -0.92, 0.78), V3(0.165, 0.20, 0.18)), Ball(V3(HEAD.x + s * 0.25, -1.05, 0.94), V3(0.170, 0.095, 0.21))]) }
private func inLeg(_ s: Float) -> V3 { V3(HEAD.x + s * 0.25, -1.00, 0.86) }
/// 打字时伸出来的胳膊：一整条，朝着 +z，尽头是爪子。平时整条藏在身子里，打字时朝着键伸出去，后半截一直埋在胸口的毛里，跟身子才连得上。
private let PALM: Float = 0.79   // 掌心在胳膊的多远处
private func shoulder(_ s: Float) -> V3 { V3(HEAD.x + s * 0.27, -0.58, 0.46) }
private func thick(_ z: Float) -> Float { let a = mix(0.165, 0.120, smooth(0.2, 0.68, z)) * smooth(0.90, 0.78, z), q = (z - PALM) / 0.175, b = 0.158 * max(0, 1 - q * q).squareRoot(); return max(a, b) + 0.02 * smooth(0.05, 0, abs(a - b)) * (z < PALM ? 1 : 0) }
private func arm(_ z: Float, _ a: Float) -> (p: V3, n: V3) { let e: Float = 0.006, d = (thick(z + e) - thick(z - e)) / (2 * e), flat = 1 - 0.16 * smooth(0.60, PALM, z); return (V3(cos(a) * thick(z), sin(a) * thick(z) * flat, z), unit(V3(cos(a), sin(a) / flat, -d))) }
private let CHEST = V3(HEAD.x + 0.02, -0.70, 0.52), chest = Lump(k: 0.1, parts: [Ball(CHEST, V3(0.66, 0.46, 0.44))])   // 下巴底下蓬蓬的白胸口
/// 身上这一点有多黄：脖子后面一整圈是白披肩，再往后到屁股都是黄棕的，肚皮底下白。
private func tan(_ p: V3) -> Float { smooth(0.06, 0.18, dot(p, BACK) + 0.05 * sin(p.y * 7)) * smooth(-1.06, -0.90, p.y) }
private let ears: [[V3]] = [[V3(-0.34, 0.66, 0.02), V3(-0.60, 1.26, 0.00), V3(-1.02, 0.94, 0.24)], [V3(0.32, 0.68, 0.00), V3(0.52, 1.46, -0.04), V3(0.98, 1.22, 0.20)]]
// 右眼，左眼对称：长在脑袋两侧，比鼻子高出头高的四分之一，朝着侧面（约 92 度），正面看不到，转过头去才看得到
private let EYE = head.reach(V3(0, 0.0886, 0), unit(V3(0.9078, 0, 0.4193))), AIM = unit(V3(0.9942, 0.1011, -0.0367))
/// 离眼睛多远，竖着的方向按 tall 倍算。
private func eyeward(_ p: V3, _ tall: Float = 1) -> Float { length(V3(abs(p.x) - EYE.x, (p.y - EYE.y) * tall, p.z - EYE.z)) }
/// 离“眼角到鼻梁”这条斜线多远：照片里这一道是深灰的短毛，把眼睛和鼻子连起来。
private func crease(_ p: V3) -> Float { let u = abs(p.x) - 0.27, v = p.y + 0.12, t = clamp((u * 0.16 + v * 0.26) / 0.0932, 0, 1); return hypot(u - 0.16 * t, v - 0.26 * t) }
private let PEEP = EYE + AIM * 0.09, FAR = EYE + AIM * 0.30, SLANT = EYE + V3(0.20, 0.09, 0.18)   // 从侧面、斜前方看眼睛，视线经过的地方；正面不用让，本来就看不到
/// 一根毛要是挡到眼睛前面，就缩短到眼边上为止；根就在眼睛上的不要。
private func clear(_ pts: [V3], _ wide: Float = 0.185) -> [V3]? {
    guard let i = pts.firstIndex(where: { q in [PEEP, FAR, SLANT].contains { length(V3(abs(q.x) - $0.x, q.y - $0.y + 0.02, q.z - $0.z)) < wide } }) else { return pts }
    if i == 0 { return nil }
    return pts.indices.map { j in let t = Float(j) / Float(pts.count - 1) * (Float(i) - 0.4), a = Int(t); return lerp(pts[a], pts[a + 1], t - Float(a)) }
}

/// 耳朵上的一点：t 从根到尖，s 从一边到另一边，两边往前卷。
private func ear(_ e: [V3], _ t: Float, _ s: Float) -> (p: V3, along: V3, side: V3, front: V3) {
    let k = 1 - t, at = e[0] * (k * k) + e[1] * (2 * t * k) + e[2] * (t * t)
    let along = unit((e[1] - e[0]) * k + (e[2] - e[1]) * t), side = unit(cross(along, V3(0, 0, 1))), front = unit(cross(side, along))
    let w = 0.29 * pow(max(0, sin(Float.pi * pow(0.20 + 0.80 * t, 0.9))), 0.7)
    return (at + side * (s * w) + front * (s * s * w * 0.8), along, side, front)
}

/// 白脸在这个高度有多宽：鼻梁是一条窄窄的直带子，到眼睛上面往两边撇开成两道白眉毛，嘴那里宽一点，下巴收住。
private let brim: [(Float, Float)] = [(-0.65, -0.12), (-0.61, 0.10), (-0.56, 0.175), (-0.48, 0.240), (-0.39, 0.262), (-0.30, 0.235), (-0.20, 0.18), (-0.02, 0.165), (0.10, 0.18), (0.20, 0.22), (0.30, 0.30), (0.40, 0.26), (0.48, 0.05), (0.56, -0.12)]
private func mask(_ y: Float) -> Float { for i in 1..<brim.count where y < brim[i].0 { let a = brim[i - 1], b = brim[i]; return mix(a.1, b.1, clamp((y - a.0) / (b.0 - a.0), 0, 1)) }; return brim.last!.1 }

/// 鼻头有多粉。
private func snout(_ p: V3) -> Float { smooth(0.150, 0.03, hypot(p.x * 1.15, (p.y + 0.295) * 1.25)) * (p.z > 0.5 ? 0.70 : 0) }

// MARK: - 毛

/// 一把毛。每根是一条正对镜头的细带子，沿着一串点走。
private struct Coat {
    var pos = Run(3), tan = Run(3), lit = Run(4), info = Run(2), more = Run(2), ix = Run(6)
    mutating func strand(_ p: [V3], _ l: [V3], wide: Float, color: V3, ao: Float = 1, loose: Float = 1, taper: Float = 0.9) {
        // 颜色压进一个数里，省一路数据：每个分量 7 位
        let q = simd_clamp(color, .zero, .one).squareRoot() * 127, pack = (q.x.rounded() * 128 + q.y.rounded()) * 128 + q.z.rounded(), K = p.count - 1
        for k in 0...K {
            let u = Float(k) / Float(K), g = unit(p[min(K, k + 1)] - p[max(0, k - 1)]), w = wide * (1 - taper * pow(u, 2.2)), n = k < l.count ? l[k] : l[0]
            if k < K { let q = Int32(pos.count); ix.add(SIMD8(q, q + 1, q + 2, q + 1, q + 3, q + 2, 0, 0)) }
            for s: Float in [-1, 1] { pos.add(p[k]); tan.add(g); lit.add(SIMD4(n * 0.5 + 0.5, loose)); info.add(SIMD2(u, s * w)); more.add(SIMD2(pack, ao)) }
        }
    }
    func mesh() -> SCNGeometry { Run.mesh(pos: pos, tan: tan, uv: info, uv2: more, color: lit, ix: ix) }
}

private extension Dice { mutating func wild(_ k: Float) -> V3 { let x = roll() - 0.5, y = roll() - 0.5, z = roll() - 0.5; return V3(x, y, z) * k } }

/// 让一根毛自己长出来：先朝 d 走，越走越往下坠，碰到皮就贴着滑。
private func fall(_ p: V3, _ way: V3, _ long: Float, steps: Int = 6, drop: Float, pull: V3 = .zero, skin: Lump? = nil, off: Float = 0.02, bend: V3 = .zero, turn: Float = 0) -> (pts: [V3], lit: [V3]) {
    var pts = [p], d = way; let h = long / Float(steps)
    pts.reserveCapacity(steps + 1)
    for k in 0..<steps {
        d = unit(d + pull - V3(0, drop, 0) + bend * sin(turn + Float(k) * 6 / Float(steps) * 1.15))   // 一路上来回弯，软毛才不像稻草
        var q = pts[k] + d * h
        if let skin { let far = skin.at(q), gap = off * min(1, Float(k + 1) / 2); if far < gap { q += skin.grad(q) * (gap - far); d = unit(q - pts[k]) } }
        pts.append(q)
    }
    return (pts, skin.map { s in pts.map { s.grad($0) } } ?? [])
}

/// 找最近的那一绺。
private func nearest(_ at: [V3], _ d: V3, _ span: Int) -> Int {
    let c = Int((1 - d.y) / 2 * Float(at.count)); var best = 0, near: Float = -2
    for k in max(0, c - span)..<min(at.count, c + span) { let x = dot(at[k], d); if x > near { near = x; best = k } }
    return best
}

private func growHead() -> (face: SCNGeometry, flaps: [SCNGeometry]) {
    var r = Dice(), coat = Coat()
    let count = 64000, locks = 700
    struct Plan { let root, n: V3; let long, top, out: Float; let comb: V3; let puff, beard: Float }
    func plan(_ dir: V3) -> Plan {
        let root = head.reach(.zero, dir), n = head.grad(root), x = root.x, y = root.y, z = root.z, ax = abs(x), out = z > 0.05 || y < -0.45 ? ax - mask(y) : 1
        let brow = z > 0 ? smooth(0.12, 0.34, y) * smooth(0.03, 0.22, ax) * (1 - smooth(-0.01, 0.24, out)) : 0, top = smooth(0.50, 0.72, y), side = sign(x) * smooth(0, 0.16, ax), puff = smooth(0.38, 0.66, ax) * (1 - top)
        let beard = z > 0.2 ? smooth(0.14, 0.27, ax) * smooth(-0.11, -0.27, y) * smooth(-0.58, -0.48, y) * (1 - smooth(0.02, 0.10, out)) : 0   // 嘴两边那两撇
        var long = max(smooth(-0.01, 0.24, out), brow * 0.42 * smooth(0.48, 0.34, y), beard * 0.20)
        let bare = z > 0 ? smooth(-0.34, -0.48, y) * smooth(0.60, 0.36, ax) : 0; long = min(long, mix(1, 0.17, bare))   // 下巴底下只有一层短绒
        let round = z > -0.2 ? smooth(0.0, -0.42, y) : 0; long *= 1 - 0.42 * round   // 腮帮子越往下越短一点，散到胸口上
        // 眼睛周围的毛短；眼睛正上方的也得短，不然垂下来就盖住了
        let near = smooth(0.26, 0.09, eyeward(root)), over = y > EYE.y ? smooth(0.22, 0.08, hypot(ax - EYE.x, z - EYE.z)) * smooth(0.55, 0.15, y - EYE.y) : 0
        long *= (1 - 0.74 * max(near, over)) * (z > 0 ? 1 - 0.55 * smooth(0.30, 0.08, crease(root)) : 1)   // 眼圈的毛短，不然深灰拖成两道泪痕
        // 眼睛前面到鼻梁这一片毛短一点
        long *= 1 - 0.40 * smooth(EYE.z + 0.10, EYE.z + 0.26, z) * smooth(-0.34, -0.08, y) * smooth(0.50, 0.30, y)
        let down = mix(mix(mix(-0.75, -0.95, puff), 0.15, brow), -0.10, top)
        var comb = long > 0.02 ? V3(side * mix(mix(mix(0.55, 0.34, puff), 0.8, brow), 1.0, top), down, mix(-0.30, -0.05, top)) : unit(root - V3(0, -0.35, 0.52))
        comb.x = mix(comb.x, side * -0.45, round * (1 - top))
        if beard > 0 { comb = lerp(comb, V3(side * 0.50, -0.80, 0.10), beard) }
        return Plan(root: root, n: n, long: long, top: top, out: out, comb: comb, puff: puff, beard: beard)
    }
    func grow(_ s: Plan, _ lean: V3, _ k: Float, _ off: Float, _ steps: Int, _ bend: V3, _ turn: Float) -> (pts: [V3], lit: [V3]) {
        let long = (0.075 + s.long * mix(mix(0.58, 0.54, s.puff), 0.50, s.top)) * k
        let d = unit(s.n * mix(0.32, 0.70 - s.top * 0.25 - s.puff * 0.25, s.long) + s.comb * 0.9 + lean * (0.18 + (0.45 - 0.22 * s.puff) * s.long))
        return fall(s.root, d, long, steps: steps, drop: s.long * mix(mix(0.25, 0.30, s.puff), 0.34, s.top), pull: V3(s.comb.x * 0.10 * s.long, 0, s.comb.z * 0.10 * s.long), skin: head, off: off, bend: bend, turn: turn)
    }
    // 每一绺先长一根领头的，别的往它身上靠，毛尖才会并成一缕一缕
    let at = (0..<locks).map { Fur.on($0, locks) }
    let lead = at.map { a in let lean = r.wild(1.1), long = 0.75 + r.roll() * 0.5, tone = r.roll(), bend = r.wild(0.75), turn = r.roll() * 6.28; return (lean: lean, long: long, tone: tone, bend: bend, turn: turn, pts: grow(plan(a), lean, long, 0.05, 6, bend, turn).pts) }
    for i in 0..<count {
        let dir = unit(Fur.on(i, count) + r.wild(0.02)), s = plan(dir), x = s.root.x, y = s.root.y, z = s.root.z, ax = abs(x)
        if z < -0.42 || y < -0.5 && z < 0.25 && s.n.y < -0.72 || eyeward(s.root, 1.35) < 0.110 { continue }
        let g = lead[nearest(at, dir, 70)], layer = r.roll(), lean = g.lean + r.wild(0.5 + s.puff * 0.4)
        let k = g.long * (0.60 + 0.62 * r.roll()), bend = g.bend + r.wild(0.55), turn = g.turn + r.roll() * 1.2
        var (pts, lit) = grow(s, lean, k, 0.010 + layer * 0.11 * s.long + s.beard * 0.035 + s.puff * layer * 0.07, s.long > 0.3 ? 6 : 3, bend, turn)
        let stray: Float = r.roll() < 0.14 ? 0.15 : 1
        if s.long > 0.3 { for k in 1..<pts.count { pts[k] = lerp(pts[k], g.pts[k], mix(0.58, 0.26, s.puff) * stray * pow(Float(k) / Float(pts.count - 1), 1.3) * s.long) } }
        for k in pts.indices { pts[k].y = max(pts[k].y, -1.26) }
        guard let cut = clear(pts) else { continue }
        // 颜色：白脸、边上一圈浅杏、外面灰棕；每绺深浅不一，外层亮里层暗
        let white = 1 - smooth(-0.05, 0.06, s.out + r.wild(mix(0.07, 0.26, smooth(0.10, 0.34, y))).x), warm = smooth(0.20, 0.03, s.out) * smooth(0.12, 0.30, y) * (x < 0 ? 1 : 0.45), nose = snout(s.root)
        let shade = mix(clamp(0.42 + g.tone * 0.38 + r.roll() * 0.16 + layer * 0.14, 0, 1.1), 0.72, s.puff * 0.55), patch = z > 0 ? 0.48 * smooth(0.26, 0.04, crease(s.root) + r.wild(0.10).x) : 0, ring = 0.85 * smooth(0.27, 0.09, eyeward(s.root) + r.wild(0.08).x)
        var color = lerp(lerp(DEEP, TAUPE, shade), lerp(GREY, ASH, shade), s.top)
        let pale = smooth(0.34, 0.68, ax + r.wild(0.10).x) * smooth(0.10, -0.30, y) * 0.35 + smooth(0.06, -0.34, y + r.wild(0.34).x) * 0.92
        color = lerp(color, CREAM, clamp(pale, 0, 0.90))             // 腮帮子外圈、下边越来越浅
        let bib: Float = (z > -0.1 ? 0.40 : 0) * smooth(-0.46, -0.62, y + r.wild(0.12).x) * smooth(0.66, 0.46, ax)
        color = lerp(lerp(color, WHITE, bib), lerp(GREY, ASH, shade * 0.35), max(patch, ring))    // 眼睛埋在一块深灰里
        color = lerp(lerp(lerp(color, PEACH, warm * 0.75), lerp(WHITE, CREAM, 0.45), white), PINK, nose * 0.85)
        let low = cut[cut.count - 1].y + (g.tone - 0.5) * 0.14 + r.wild(0.12).y
        color = lerp(color, lerp(CREAM, WHITE, 0.10 + 0.5 * shade), 0.92 * smooth(-0.52, -0.80, low))   // 垂到最下面的毛化进白胸口里，看不出一道边
        let tuck = z > 0.2 ? smooth(0.48, 0.10, s.out) * smooth(-0.44, -0.52, y) * smooth(-0.66, -0.56, y) * (1 - white) * 0.16 : 0   // 嘴底下背光
        // 嘴的圆鼓靠明暗：往下、往两边转过去的地方暗一点，两瓣中间一道浅沟
        let under = 0.22 * smooth(-0.10, -0.80, s.n.y), flank = 0.20 * smooth(0.50, 0.95, abs(s.n.x)), groove = 0.16 * smooth(0.06, 0.0, ax) * smooth(-0.40, -0.46, y)
        let form = z > 0.2 ? white * smooth(-0.05, -0.25, y) * smooth(-0.62, -0.50, y) * (under + flank + groove) : 0
        let veil = z > 0.2 ? 0.24 * smooth(-0.30, -0.10, y) * smooth(0.55, 0.35, ax) : 0   // 刘海投下来的影子
        let chin = z > -0.42 ? 0.8 * smooth(-0.46, -0.62, y) : 0   // 下巴那把毛按朝前受光
        if chin > 0 { lit = lit.map { unit(lerp($0, V3($0.x * 0.5, 0.25, 0.9), chin)) } }
        coat.strand(cut, lit, wide: mix(0.0070, 0.0050 - 0.0014 * s.puff, s.long) * (0.75 + r.roll() * 0.5), color: color, ao: mix(1, mix(0.86, 1, layer), s.long) * (1 - tuck) * (1 - form) * (1 - veil), loose: s.long * (0.9 - 0.5 * s.top) + 0.05)
    }
    // 鼻缝：一个宽 V 接一道竖线，浮在短毛上面。嘴缝埋在毛里，看不见
    func line(_ p: [(Float, Float)], _ wide: Float, _ color: V3) {
        let q = p.map { a in let q = head.reach(V3(0, a.1, 0), unit(V3(a.0, 0, 0.8))); return q + head.grad(q) * 0.082 }
        for w: Float in [0, 0.004, -0.004] { coat.strand(q.map { $0 + V3(0, w, 0) }, [V3(0, 0.3, 0.95)], wide: wide, color: color, loose: 0, taper: 0.6) }
    }
    for s: Float in [-1, 1] { line([(0, -0.366), (s * 0.022, -0.361), (s * 0.044, -0.349), (s * 0.066, -0.333), (s * 0.088, -0.320), (s * 0.108, -0.315)], 0.0070, lerp(SEAM, PINK, 0.58)) }
    line([(0, -0.366), (0, -0.386), (0, -0.406), (0, -0.428)], 0.0105, lerp(SEAM, PINK, 0.15))
    // 头顶那撮：从中间分开，贴着头往两边趴下去，三成搭到脑门前面。随机数重新起头：前面差一根毛，后面就全错开了，两个版本会长得不一样
    r = Dice()
    for j in 0..<64 {
        let x = (r.roll() - 0.5) * 0.66, z = 0.06 + r.roll() * 0.32, p = head.reach(V3(x, 0, z), V3(0, 1, 0)), s = sign(x + (r.roll() - 0.5) * 0.25)
        let a = r.roll(), b = r.roll(), c = r.roll()
        var d = unit(V3(s * (0.60 + a * 0.7), 0.12 + b * 0.28, (c - 0.35) * 1.0))
        let long = (0.46 + pow(r.roll(), 1.5) * 0.60) * (j % 10 > 6 ? 0.32 : 1), tone = r.roll(), bend = r.wild(0.45), turn = r.roll() * 6.28, front = j % 10 > 6, pull = V3(s * 0.05, 0, front ? 0.07 : 0.03)
        if front { d = unit(V3(d.x * 0.8, 0.45, 0.8)) }
        let g = fall(p, d, long, steps: 8, drop: 0.20 + r.roll() * 0.16, pull: pull, skin: head, off: 0.07, bend: bend, turn: turn).pts
        for _ in 0..<62 {
            let q = p + r.wild(0.10), e = unit(d + r.wild(0.24)), k = long * (0.55 + r.roll() * 0.65), h = fall(q, e, k, steps: 8, drop: 0.28, pull: pull, skin: head, off: 0.05 + 0.05 * r.roll(), bend: bend + r.wild(0.5), turn: turn), shade = r.roll()
            guard let pts = clear(h.pts.enumerated().map({ k, a in lerp(a, g[k], 0.60 * pow(Float(k) / 8, 0.8)) })) else { continue }
            coat.strand(pts, h.lit, wide: 0.0046 * (0.75 + r.roll() * 0.5), color: lerp(GREY, lerp(ASH, TAUPE, 0.4), clamp(0.35 + tone * 0.50 + shade * 0.2, 0, 1.1)), ao: 0.72 + 0.28 * shade)
        }
    }
    // 白刘海：从额头中间一小片地方扇形盖下来，厚厚一层搭在眼睛上，根上是一撮琥珀黄
    r = Dice()
    for j in 0..<132 {
        let amber = j >= 110, a = Float(amber ? (Double(j) - 109.5) / 22 : (Double(j) * 0.618034).truncatingRemainder(dividingBy: 1)) * 2 - 1, up: Float = amber ? 0.56 + r.roll() * 0.44 * (1 - 0.6 * abs(a)) : 0.42 + r.roll() * 0.20
        let p = head.reach(V3(a * (amber ? 0.17 : 0.30), 0, 0), unit(V3(a * 0.10, up, 0.74))), n = head.grad(p), d = unit(V3(a * (amber ? 1.05 : 0.95), amber ? -0.25 : -0.75, amber ? 0.50 : 0.30)), pull = V3(a * 0.07, 0, 0)
        let long = amber ? 0.16 + r.roll() * 0.16 : 0.48 + r.roll() * 0.22 - 0.12 * abs(a), tone = r.roll(), bend = r.wild(0.45), turn = r.roll() * 6.28, high = amber ? 0.07 + r.roll() * 0.08 : 0.03 + 0.09 * abs(a) + r.roll() * 0.055
        let g = fall(p + n * 0.03, d, long, steps: 7, drop: 0.15, pull: pull, skin: head, off: high, bend: bend, turn: turn).pts
        for _ in 0..<44 {
            let q = p + r.wild(0.09), e = unit(d + r.wild(0.34)), k = long * (0.55 + r.roll() * 0.55), h = fall(q, e, k, steps: 7, drop: 0.15, pull: pull, skin: head, off: high * (0.6 + 0.5 * r.roll()), bend: bend + r.wild(0.45), turn: turn), shade = r.roll()
            guard let pts = clear(h.pts.enumerated().map({ k, b in lerp(b, g[k], 0.52 * pow(Float(k) / 7, 0.9)) }), 0.135) else { continue }   // 刘海可以搭到一点眼睛上沿
            let wide = 0.0046 * (0.75 + r.roll() * 0.5)
            let color = amber ? lerp(AMBER, tone > 0.5 ? TAUPE : DEEP, clamp(0.25 + tone * 0.45 + shade * 0.4, 0, 1)) : lerp(CREAM, WHITE, clamp(tone * 0.7 + shade * 0.5, 0, 1))
            coat.strand(pts, h.lit, wide: wide, color: color, ao: 0.84 + 0.10 * tone + 0.08 * shade, loose: 0.7)
        }
    }
    // 耳朵：背面一层，边上长穗子垂下来，里面斜着几缕细毛
    // 两只耳朵各是一把，能单独抖
    let flaps = ears.enumerated().map { which, e -> SCNGeometry in
        var coat = Coat(); r = Dice(); for _ in 0..<which { _ = r.roll() }
        for j in 0..<150 {
            let rim = j % 5 > 0, t = rim ? 0.12 + 0.88 * pow(r.roll(), 0.75) : r.roll(), s: Float = rim ? (r.roll() < 0.5 ? -1 : 1) : r.roll() * 1.8 - 0.9, tone = r.roll(), a = ear(e, t, s), up = rim && a.side.y * s > 0.15
            let d0 = unit(a.side * (s * (up ? 1.0 : 0.75)) + a.along * (up ? 1.1 : 0.75) + a.front * (rim ? (up ? -0.8 : -0.05) : -0.9))
            let base: Float = rim ? (up ? 0.12 + 0.66 * smooth(0.50, 0.95, t) : 0.30 + 0.45 * t) : 0.22, long = base * (0.75 + r.roll() * 0.5)
            let drop: Float = rim ? (up ? mix(0.02, 0.26, smooth(0.2, 0.9, t)) : 0.26) + 0.08 * r.roll() : 0.16
            let bend = r.wild(0.7), turn = r.roll() * 6.28, g = fall(a.p, unit(d0 + r.wild(0.5)), long, steps: 8, drop: drop, bend: bend, turn: turn).pts
            for _ in 0..<52 {
                let bt = clamp(t + (r.roll() - 0.5) * 0.09, 0, 1), bs = rim ? s * (0.92 + r.roll() * 0.12) : clamp(s + (r.roll() - 0.5) * 0.3, -1, 1), b = ear(e, bt, bs).p, way = unit(d0 + r.wild(0.60))
                let k = long * (0.38 + r.roll() * 0.85), h = fall(b, way, k, steps: 8, drop: drop, bend: bend + r.wild(0.4), turn: turn).pts, shade = r.roll()
                guard let pts = clear(h.enumerated().map { k, q in lerp(q, g[k] + (b - a.p) * 0.35, 0.55 * Float(k) / 8) }) else { continue }   // 穗子也别糊住眼睛
                coat.strand(pts, [unit(V3(b.x * 0.4, 0.5, 0.75))], wide: 0.0046 * (0.75 + r.roll() * 0.5), color: lerp(lerp(GREY, DEEP, 0.5), lerp(ASH, TAUPE, 0.5), clamp(0.35 + tone * 0.5 + shade * 0.25, 0, 1.15)), ao: rim ? 0.78 + 0.22 * shade : 0.6)
            }
        }
        for _ in 0..<46 {   // 耳朵里斜过去的几根长毛
            let t = 0.05 + r.roll() * 0.75, s = which == 1 ? -0.95 + r.roll() * 0.3 : 0.95 - r.roll() * 0.3, a = ear(e, t, s), d = unit(a.side * (-s * 0.8) + a.along * 0.7 + a.front * 0.40), way = unit(d + r.wild(0.4))
            coat.strand(fall(a.p, way, 0.26 + r.roll() * 0.26, drop: 0.12).pts, [V3(0, 0.4, 0.9)], wide: 0.0036, color: lerp(DEEP, TAUPE, r.roll()), ao: 0.7)
        }
        for _ in 0..<2600 {  // 耳朵里那层深色短绒
            let t = r.roll(), s = r.roll() * 1.9 - 0.95, a = ear(e, t, s), d = unit(a.along + a.front * 0.5 + r.wild(0.6)), rim = abs(s)
            coat.strand(fall(a.p + a.front * 0.004, d, 0.05 + r.roll() * 0.05, steps: 2, drop: 0.05).pts, [a.front], wide: 0.0065, color: lerp(INNER, DEEP, r.roll() * 0.25 + rim * rim * rim * 0.4), ao: mix(0.42, 0.95, rim * rim), loose: 0.05)
        }
        return coat.mesh()
    }
    return (coat.mesh(), flaps)
}

private func growBody() -> (trunk: SCNGeometry, paws: [SCNGeometry]) {
    var r = Dice(), coat = Coat()
    let count = 62000, locks = 900, at = (0..<locks).map { Fur.on($0, locks) }
    let lead = at.map { _ in (lean: r.wild(1.1), long: 0.75 + r.roll() * 0.5, tone: r.roll(), bend: r.wild(1.2), turn: r.roll() * 6.28) }
    for i in 0..<count {
        let dir = unit(Fur.on(i, count) + r.wild(0.03))
        let root = body.reach(BODY, dir), n = body.grad(root)
        if dot(n, V3(0, 0.35, 0.94)) < -0.40 || n.y < -0.80 { continue }   // 背面看不到，不长
        let rust: Float = tan(root + r.wild(0.05)), g = lead[nearest(at, dir, 48)], layer = r.roll(), d = unit(V3(0.62, -0.42, -0.62) + n * 0.62 + g.lean * 0.42 + r.wild(0.55))
        let k = mix(0.46, 0.44, rust) * g.long * (0.55 + r.roll() * 0.65)
        var h = fall(root, d, k, steps: 5, drop: 0.14, skin: body, off: 0.01 + layer * 0.10, bend: g.bend * 0.6 + r.wild(0.5), turn: g.turn)
        for k in h.pts.indices { h.pts[k].y = max(h.pts[k].y, -1.12 + 0.02 * r.roll()) }
        let wide = 0.0038 * (0.75 + r.roll() * 0.5), white = lerp(CREAM, WHITE, clamp(0.25 + g.tone * 0.4 + r.roll() * 0.5, 0, 1)), back = lerp(UMBER, TAN, clamp(g.tone * 0.6 + r.roll() * 0.5, 0, 1.1)), brown = lerp(back, lerp(GREY, UMBER, 0.5), 0.75 * smooth(-0.30, -0.85, root.y + (g.tone - 0.5) * 0.3))
        coat.strand(h.pts, h.lit, wide: wide, color: lerp(white, brown, rust), ao: mix(0.86, 1, layer), loose: 0.45)
    }
    for i in 0..<11000 {
        let p = chest.reach(CHEST, unit(Fur.on(i, 11000) + r.wild(0.04))), n = chest.grad(p)
        if n.z < -0.2 || n.y < -0.8 { continue }
        let g = lead[i * 7 % locks], d = unit(n + V3(n.x * 0.5, -1.0, 0.15) + r.wild(0.7)), k = 0.20 * (0.6 + r.roll() * 0.7)
        var h = fall(p, d, k, steps: 4, drop: 0.12, skin: chest, off: 0.01 + r.roll() * 0.08, bend: r.wild(0.8), turn: g.turn)
        for k in h.pts.indices { h.pts[k].y = max(h.pts[k].y, -1.12) }
        let wide = 0.0046 * (0.75 + r.roll() * 0.5), white = lerp(CREAM, WHITE, r.roll())
        coat.strand(h.pts, h.lit, wide: wide, color: lerp(white, TAUPE, 0.50 * smooth(-0.84, -0.40, p.y) * r.roll()), ao: mix(0.86, 1, smooth(-0.45, -0.75, p.y)), loose: 0.3)
    }
    let paws = [Float(-1), 1].map { s in var coat = Coat(); let f = leg(s); for i in 0..<3200 {
        let p = f.reach(inLeg(s), unit(Fur.on(i, 3200) + r.wild(0.05))), n = f.grad(p)
        if n.y < -0.6 || n.z < -0.3 { continue }
        let foot = smooth(-0.84, -1.06, p.y), d = unit(n + V3(0, mix(-1.1, -0.4, foot), foot * 1.1) + r.wild(0.5))
        var h = fall(p, d, mix(0.13, 0.06, foot) * (0.7 + r.roll() * 0.6), steps: 3, drop: 0.12)
        for k in h.pts.indices { h.pts[k].y = max(h.pts[k].y, -1.125) }
        coat.strand(h.pts, [n], wide: 0.0055, color: lerp(CREAM, WHITE, 0.4 + r.roll() * 0.6), loose: 0.08)
    }; return coat.mesh() }   // 两只前脚单独长，打字要用
    return (coat.mesh(), paws)
}

private func growArm() -> SCNGeometry {
    var r = Dice(), coat = Coat()
    for i in 0..<5200 {
        let z = 0.12 + 0.843 * r.roll(), at = arm(z, Float(i) * 2.399963), paw = smooth(0.58, 0.76, z), d = unit(at.n * 0.75 + V3(0, 0, mix(1.1, 0.7, paw)) + r.wild(0.6)), tone = r.roll()
        coat.strand(fall(at.p, d, mix(0.14, 0.065, paw) * (0.7 + r.roll() * 0.6), steps: 3, drop: 0.12).pts, [at.n], wide: 0.0055, color: lerp(lerp(CREAM, TAUPE, 0.25 * tone), lerp(CREAM, WHITE, 0.4 + tone * 0.6), smooth(0.30, 0.66, z)), ao: mix(0.86, 1, smooth(0.35, 0.65, z)), loose: 0.08)
    }
    return coat.mesh()
}

// MARK: - 皮：毛底下垫着的，免得缝里透光

/// 一张 cols × rows 的网，每个点在哪、朝哪、什么颜色由 at 说（u、v 都是 0 到 1）。
private func sheet(_ cols: Int, _ rows: Int, _ at: (Float, Float) -> (V3, V3, V3)) -> SCNGeometry {
    var p: [V3] = [], n: [V3] = [], c: [V3] = [], ix: [Int32] = []
    for y in 0...rows { for x in 0...cols {
        let a = at(Float(x) / Float(cols), Float(y) / Float(rows)); p.append(a.0); n.append(a.1); c.append(a.2)
        if x < cols, y < rows { let q = Int32(y * (cols + 1) + x), w = Int32(cols + 1); ix += [q, q + w, q + 1, q + 1, q + w, q + w + 1] }
    } }
    return SCNGeometry(sources: [source(p, .vertex, 3), source(n, .normal, 3), source(c, .color, 3)], elements: [SCNGeometryElement(indices: ix, primitiveType: .triangles)])
}
private func onBall(_ u: Float, _ v: Float) -> V3 { V3(-cos(u * 2 * .pi) * sin(v * .pi), cos(v * .pi), sin(u * 2 * .pi) * sin(v * .pi)) }
private func hide(_ f: Lump, _ c: V3, _ paint: (V3) -> V3) -> SCNGeometry { sheet(80, 56) { u, v in let q = f.reach(c, unit(onBall(u, v))), m = f.grad(q); return (q - m * 0.012, m, paint(q)) } }

// MARK: - 光

/// 柔光从左上来，毛有丝一样的反光（顺着毛的方向算），毛根暗、毛尖亮。
private let light = """
    float3 l = normalize(float3(-0.45, 0.78, 0.62)), v = normalize(float3(0.0, 0.18, 0.98)), h = normalize(l + v);
    float3 sky = mix(float3(0.72, 0.66, 0.61), float3(0.76, 0.76, 0.78), n.y * 0.5 + 0.5);
    float sun = saturate((dot(n, l) + 0.40) / 1.40);
    float3 c = albedo * (sky * 0.62 + sun * float3(1.0, 0.97, 0.92) * 0.62) * mix(mix(0.94, 0.58, deep), 1.04, smoothstep(0.0, 0.62, u)) * ao;
    float a = dot(t, h), s1 = pow(sqrt(max(0.0, 1.0 - a * a)), 48.0), b = dot(normalize(t + n * 0.22), h), s2 = pow(sqrt(max(0.0, 1.0 - b * b)), 12.0);
    c += (float3(0.035) * s1 + albedo * 0.12 * s2) * silk * sun * smoothstep(0.1, 0.6, u) * ao;
    """ + paint("c")

private func furry() -> SCNMaterial {
    let m = SCNMaterial(); m.lightingModel = .constant; m.isDoubleSided = true
    m.shaderModifiers = [
        .geometry: """
        #pragma arguments
        float push;
        float time;
        #pragma varyings
        float3 vn;
        float3 vt;
        float3 vc;
        float3 vi;
        #pragma body
        float u = _geometry.texcoords[0].x, pack = _geometry.texcoords[1].x;
        float3 n = _geometry.color.rgb * 2.0 - 1.0, p = _geometry.position.xyz, g = normalize(_geometry.normal);
        float ph = n.x * 3.1 + n.y * 2.3 + n.z * 1.7 + p.x * 2.0, loose = _geometry.color.a;
        float3 air = float3(sin(time * 1.3 + ph), 0.35 * sin(time * 1.7 + ph * 1.3), cos(time * 1.1 + ph * 0.8)) * 0.014;
        p += (float3(push, 0.0, 0.0) + air) * u * u * loose;
        float3 eye = (scn_node.inverseModelViewTransform * float4(0, 0, 0, 1)).xyz;
        p += normalize(cross(g, normalize(eye - p)) + float3(1e-5, 0, 0)) * _geometry.texcoords[0].y;
        _geometry.position.xyz = p;
        out.vn = normalize((scn_node.modelTransform * float4(n, 0)).xyz);
        out.vt = normalize((scn_node.modelTransform * float4(g, 0)).xyz);
        out.vi = float3(u, _geometry.texcoords[1].y, saturate(loose * 1.1));
        float3 k = float3(floor(pack / 16384.0), fmod(floor(pack / 128.0), 128.0), fmod(pack, 128.0)) / 127.0;
        out.vc = k * k;
        """,
        .fragment: "#pragma body\nfloat3 n = normalize(in.vn), t = normalize(in.vt), albedo = in.vc; float u = in.vi.x, ao = in.vi.y, deep = in.vi.z, silk = mix(0.35, 1.0, deep);" + light,
    ]
    return m
}
private func leather() -> SCNMaterial {
    let m = SCNMaterial(); m.lightingModel = .constant; m.isDoubleSided = true
    m.shaderModifiers = [
        .geometry: "#pragma varyings\nfloat3 vn;\nfloat3 vc;\n#pragma body\nout.vn = (scn_node.modelTransform * float4(_geometry.normal, 0)).xyz; out.vc = _geometry.color.rgb;",
        .fragment: "#pragma body\nfloat3 n = normalize(in.vn), t = n, albedo = in.vc; float u = 0.45, ao = 0.95, deep = 0.2, silk = 0.0;" + light,
    ]
    return m
}

// MARK: - 兔子

final class Rabbit: Doll, @unchecked Sendable {
    /// 睡眼惺忪地睁着多少。
    private static let lid = -0.927

    let scene = SCNScene(), camera = SCNNode()
    private let trunk = SCNNode(), face = SCNNode(), fur = furry(), iris = glass(0.18)
    private let desk = Desk(V3(HEAD.x, -1.05, 1.42), wide: 1.62, tilt: 0.18)
    private var paws: [SCNNode] = [], arms: [SCNNode] = [], lids: [SCNNode] = [], flaps: [SCNNode] = [], close = [lid, lid]
    private var eyes = SIMD2<Double>.zero, turn = SIMD2<Double>.zero, lag = 0.0, was = (roll: 0.0, t: 0.0)

    init() {
        let skin = leather()
        @discardableResult func put(_ g: SCNGeometry, _ m: SCNMaterial, _ to: SCNNode) -> SCNNode { g.materials = [m]; let n = SCNNode(geometry: g); to.addChildNode(n); return n }
        let grown = growBody(); put(grown.trunk, fur, trunk); put(hide(body, BODY) { lerp(CREAM, UMBER, tan($0)) }, skin, trunk)
        put(hide(chest, CHEST) { _ in CREAM }, skin, trunk)
        for (i, s) in [Float(-1), 1].enumerated() { let o = SCNNode(); put(grown.paws[i], fur, o); put(hide(leg(s), inLeg(s)) { _ in CREAM }, skin, o); paws.append(o); scene.rootNode.addChildNode(o) }
        let sleeve = growArm(), tube = sheet(28, 40) { u, v in let a = arm(0.05 + v * 0.914, u * 2 * .pi); return (a.p - a.n * 0.012, a.n, CREAM) }
        for _ in 0..<2 { let o = SCNNode(); put(sleeve, fur, o); put(tube, skin, o); o.isHidden = true; arms.append(o); scene.rootNode.addChildNode(o) }
        desk.wear(0xcdb9a6, 0xfff8ee, 0xecc0b8); scene.rootNode.addChildNode(desk.group)
        let top = growHead(); put(top.face, fur, face)
        put(hide(head, .zero) { q in q.z > 0.05 && abs(q.x) < mask(q.y) + 0.01 ? lerp(WHITE, PINK, snout(q) * 0.85) : eyeward(q) < 0.20 ? GREY : q.y > 0.30 && q.z > 0 ? TAUPE : lerp(lerp(DEEP, TAUPE, 0.4), CREAM, smooth(-0.35, -0.55, q.y)) }, skin, face)
        for (i, e) in ears.enumerated() { let o = SCNNode(); o.simdPivot.columns.3 = SIMD4(e[0], 1); o.simdPosition = e[0]; face.addChildNode(o); flaps.append(o); put(top.flaps[i], fur, o)   // 绕着耳朵根转
            put(sheet(12, 24) { u, v in let s = u * 2 - 1, a = ear(e, 1 - v, s); return (a.p, unit(a.front - a.side * (s * 0.8)), INNER * (0.45 + 0.4 * abs(s))) }, skin, o) }
        // 眼睛：近乎黑的珠子，上下两片深灰眼皮，边上一圈浅灰
        for s: Float in [-1, 1] {
            let at = V3(s * EYE.x, EYE.y, EYE.z), n = V3(s * AIM.x, AIM.y, AIM.z), o = SCNNode(), ball = SCNSphere(radius: 0.1382)
            o.simdPosition = at - n * 0.1488; o.simdOrientation = simd_quatf(from: V3(0, 0, 1), to: n); face.addChildNode(o)
            ball.segmentCount = 40; put(ball, iris, o)
            // 杏仁眼：上下两片眼皮，靠鼻子那头往下斜
            func shell(_ r: Float, _ rim: Float) -> SCNNode { put(sheet(32, 16) { u, v in let d = onBall(u, v / 2); return (d * r, d, v > rim ? ASH : lerp(GREY, DEEP, 0.4)) }, skin, o) }
            let m = shell(0.1474, 0.90), low = shell(0.1451, 0.84)
            m.eulerAngles.z = CGFloat(s) * 0.22; low.eulerAngles = SCNVector3(-0.72, 0, Double(s) * 0.36 + .pi); lids.append(m)
        }
        let shade = shadow(); shade.scale = SCNVector3(1.60, 1.60, 1); shade.position = SCNVector3(0.30, -1.13, -0.15)
        face.simdScale = V3(repeating: SMALL)
        for n in [shade, trunk, face, camera] { scene.rootNode.addChildNode(n) }
        scene.background.contents = NSColor.clear
        let v = SCNCamera(); v.fieldOfView = 30; camera.camera = v; camera.position = SCNVector3(0.06, 2.60, 6.55); camera.look(at: SCNVector3(0.06, -0.06, 0))
    }

    func wear(_ i: Int) {}

    func set(_ t: Double, look: SIMD2<Double>, wink: [Bool], still: Bool, mood m: Mood) {
        let side = still ? .zero : m.side, start = still ? 0 : m.start, look = look * ((1 - m.doze) * (1 - m.pat))   // 睡着、被摸的时候不跟鼠标
        let s = still ? 1 : t, breath = sin(s * 1.7) * (1 - m.doze) + sin(s * 1.05) * 2.4 * m.doze, roll = sin(s * 0.55) * 0.035 * (1 - m.doze) - side.x * 0.13, blink = s.truncatingRemainder(dividingBy: 5.3) < 0.16
        let dt = min(max(t - was.t, 1 / 120), 0.2)
        eyes += (look - eyes) * min(1, dt * 14); turn += (look - turn) * min(1, dt * 4)
        // 头转得快，长毛就往反方向甩
        let spin = turn.x * 0.52 + roll, v = (spin - was.roll) / dt
        lag += (min(max(-v * 0.045, -0.16), 0.16) - lag) * min(1, dt * 7); was = (spin, t)
        fur.setValue(Float(lag), forKey: "push"); fur.setValue(Float(s.truncatingRemainder(dividingBy: 20 * .pi)), forKey: "time")   // 时间太大精度不够，绕回来；1.3、1.7、1.1 乘 20π 都是整圈
        iris.setValue(CGPoint(x: eyes.x, y: eyes.y), forKey: "gaze")
        trunk.scale = SCNVector3(1 + breath * 0.006, 1 + breath * 0.010, 1 + breath * 0.006)
        face.position = SCNVector3(Double(HEAD.x) + turn.x * 0.06, Double(HEAD.y) + breath * 0.010 + turn.y * 0.03, Double(HEAD.z))
        face.eulerAngles = SCNVector3(-turn.y * (turn.y > 0 ? 0.32 : 0.16) - 0.14, turn.x * 0.52 + 0.10, roll - 0.11 - turn.x * 0.05)
        // 被摸：头往手那边拱，耳朵一下一下抖；困了：仰头打个哈欠，再把头埋低
        face.position.x += CGFloat(side.x * 0.05); face.position.y += CGFloat(m.pat * 0.03 - m.doze * 0.07 + m.yawn * 0.03 + start * 0.05)
        face.eulerAngles.x += CGFloat(m.doze * 0.17 - m.yawn * 0.20 - (m.pat * 0.05 + side.y * 0.07))
        for (i, o) in flaps.enumerated() {
            let u = (s + Double(i) * 0.55).truncatingRemainder(dividingBy: 1.3) / 0.32, flick = u < 1 && !still ? sin(u * .pi * 4) * sin(u * .pi) * 0.16 * m.pat : 0
            o.eulerAngles.z = CGFloat((i == 1 ? -1 : 1) * (flick + m.doze * 0.05 - start * 0.10))
        }
        // 打字：两只前脚缩进胸口的毛里，换成两条胳膊朝键盘伸出去，轮着敲
        desk.set(t); face.position.y -= CGFloat(desk.nod(t) * 0.022)
        for i in 0..<2 {
            let s: Float = i == 1 ? 1 : -1, p = desk.paw(i, t), k = Float(desk.out), x = HEAD.x + s * 0.25, from = shoulder(s)
            paws[i].simdPosition = V3(0, 0.12, -0.46) * k; paws[i].isHidden = k > 0.98
            let to = lerp(V3(x, -1.00, 0.96), V3(x + clamp((p.x - x) * 0.92, -0.46, 0.46), p.y + 0.115, p.z - 0.03), k), way = unit(to - from)
            arms[i].isHidden = k <= 0.02; arms[i].simdPosition = to - way * PALM; arms[i].simdOrientation = simd_quatf(from: V3(0, 0, 1), to: way)
        }
        for i in 0..<2 {
            let awake = wink[i] || blink ? 0.95 : Self.lid - eyes.y * 0.22, half = awake + (0.95 - awake) * max(m.doze, m.yawn), to = half + (max(half, 0.55) - half) * m.pat   // 摸着眯起来，睡着闭上
            close[i] += (to - close[i]) * min(1, dt * 26)
            lids[i].eulerAngles.x = close[i]
        }
    }
}
