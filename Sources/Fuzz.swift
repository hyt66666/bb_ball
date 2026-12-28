// 桌面上那个毛团子。身上每根毛都是真的几何：几万根，分簇、下垂、长短不一，在显卡上随风和惯性摆。
// 眼睛是颗玻璃珠子，眯眼和小嘴用距离场捏。没有图片，没有模型文件。

import AppKit
import os
import SceneKit
import SwiftUI

typealias V3 = SIMD3<Float>
func rgb(_ h: Int) -> NSColor { NSColor(srgbRed: Double(h >> 16 & 255) / 255, green: Double(h >> 8 & 255) / 255, blue: Double(h & 255) / 255, alpha: 1) }

// MARK: - 捏形状：距离场翻成光滑的网格

typealias SDF = (V3) -> Float
func mesh(_ f: SDF, _ lo: V3, _ hi: V3, _ step: Float) -> SCNGeometry {
    let n = SIMD3<Int>(Int((hi.x - lo.x) / step) + 2, Int((hi.y - lo.y) / step) + 2, Int((hi.z - lo.z) / step) + 2)
    let id = { (x: Int, y: Int, z: Int) in x + n.x * (y + n.y * z) }
    var d = [Float](repeating: 0, count: n.x * n.y * n.z)
    for z in 0..<n.z { for y in 0..<n.y { for x in 0..<n.x { d[id(x, y, z)] = f(lo + V3(Float(x), Float(y), Float(z)) * step) } } }
    var at = [Int32](repeating: -1, count: d.count), v: [SCNVector3] = [], nm: [SCNVector3] = [], ix: [Int32] = []
    let e = step * 0.5
    for z in 0..<(n.z - 1) { for y in 0..<(n.y - 1) { for x in 0..<(n.x - 1) {
        var s = V3.zero, c: Float = 0
        let g = { (i: Int) in d[id(x + (i & 1), y + ((i >> 1) & 1), z + ((i >> 2) & 1))] }
        for i in 0..<8 { for b in [1, 2, 4] where i & b == 0 { let a = g(i), q = g(i | b); if (a < 0) != (q < 0) { let t = a / (a - q); var p = V3(Float(i & 1), Float((i >> 1) & 1), Float((i >> 2) & 1)); if b == 1 { p.x += t } else if b == 2 { p.y += t } else { p.z += t }; s += p; c += 1 } } }
        if c > 0 {
            let p = lo + (V3(Float(x), Float(y), Float(z)) + s / c) * step
            let k = normalize(V3(f(p + V3(e, 0, 0)) - f(p - V3(e, 0, 0)), f(p + V3(0, e, 0)) - f(p - V3(0, e, 0)), f(p + V3(0, 0, e)) - f(p - V3(0, 0, e))))
            at[id(x, y, z)] = Int32(v.count); v.append(SCNVector3(p.x, p.y, p.z)); nm.append(SCNVector3(k.x, k.y, k.z))
        }
    } } }
    for z in 1..<(n.z - 1) { for y in 1..<(n.y - 1) { for x in 1..<(n.x - 1) {
        let a = d[id(x, y, z)]
        for (b, q) in [(d[id(x + 1, y, z)], [id(x, y - 1, z - 1), id(x, y, z - 1), id(x, y, z), id(x, y - 1, z)]), (d[id(x, y + 1, z)], [id(x - 1, y, z - 1), id(x - 1, y, z), id(x, y, z), id(x, y, z - 1)]), (d[id(x, y, z + 1)], [id(x - 1, y - 1, z), id(x, y - 1, z), id(x, y, z), id(x - 1, y, z)])] where (a < 0) != (b < 0) {
            let w = q.map { at[$0] }; if w.contains(-1) { continue }
            ix += a < 0 ? [w[0], w[1], w[2], w[0], w[2], w[3]] : [w[0], w[2], w[1], w[0], w[3], w[2]]
        }
    } } }
    return SCNGeometry(sources: [SCNGeometrySource(vertices: v), SCNGeometrySource(normals: nm)], elements: [SCNGeometryElement(indices: ix, primitiveType: .triangles)])
}

// MARK: - 长毛

/// 固定的随机数，每次长出来都一样。
struct Dice { var s: UInt64 = 0x9e3779b97f4a7c15; mutating func roll() -> Float { s ^= s << 13; s ^= s >> 7; s ^= s << 17; return Float(s % 1_000_003) / 1_000_003 } }

enum Fur {
    static let count = 30_000
    static let eye: [V3] = [dir(-18, -3), dir(18, -3)], cheek: [V3] = [dir(-34, -15), dir(34, -15)], mouth = dir(0, -11)
    /// 经度、纬度（度）朝哪。正前方是 +z。
    static func dir(_ yaw: Float, _ pitch: Float) -> V3 { let a = yaw * .pi / 180, b = pitch * .pi / 180; return V3(sin(a) * cos(b), sin(b), cos(a) * cos(b)) }

    /// 第 i 根长在球面哪里，n 根铺匀。
    static func on(_ i: Int, _ n: Int) -> V3 { let y = 1 - 2 * (Float(i) + 0.5) / Float(n), q = max(0, 1 - y * y).squareRoot(), a = Float(i) * (Float.pi * (3 - Float(5).squareRoot())); return V3(cos(a) * q, y, sin(a) * q) }

    /// 一把毛攒成一个网格。
    struct Coat {
        var seg = 3
        var pos: [V3] = [], tan: [V3] = [], uv: [SIMD2<Float>] = [], uv2: [SIMD2<Float>] = [], nrm: [SIMD4<Float>] = [], ix: [Int32] = []
        /// 从 root 朝 n 长出来，弯向 tip。lit 是按哪个朝向受光；kind 是哪种颜色的毛，见 light 里的 tint。
        mutating func hair(_ root: V3, _ n: V3, _ tip: V3, wide: Float, tone: Float, pink: Float = 0, loose: Float = 1, kind: Int = 0, lit: V3? = nil) {
            let c = (lit ?? n) * 0.5 + 0.5, base = Int32(pos.count), m = root + n * length(tip - root) * 0.45
            for k in 0...seg {
                let u = Float(k) / Float(seg), a = root + (m - root) * u, b = m + (tip - m) * u, g = normalize(b - a + n * 1e-4)
                for s: Float in [-1, 1] { pos.append(a + (b - a) * u); tan.append(g); uv.append([u, s * wide * (1 - u * u * 0.88)]); uv2.append([tone + Float(kind * 2), pink]); nrm.append(SIMD4(c, loose)) }
                if k < seg { let q = base + Int32(k * 2); ix += [q, q + 1, q + 2, q + 1, q + 3, q + 2] }
            }
        }
        func mesh() -> SCNGeometry {
            func src<T>(_ a: [T], _ s: SCNGeometrySource.Semantic, _ n: Int) -> SCNGeometrySource { a.withUnsafeBytes { SCNGeometrySource(data: Data($0), semantic: s, vectorCount: a.count, usesFloatComponents: true, componentsPerVector: n, bytesPerComponent: 4, dataOffset: 0, dataStride: MemoryLayout<T>.stride) } }
            return SCNGeometry(sources: [src(pos, .vertex, 3), src(tan, .normal, 3), src(uv, .texcoord, 2), src(uv2, .texcoord, 2), src(nrm, .color, 4)], elements: [SCNGeometryElement(indices: ix, primitiveType: .triangles)])
        }
    }

    /// 身上的毛。
    static func grow() -> SCNGeometry {
        var r = Dice(), coat = Coat()
        // 先定一批簇，毛尖往自己那簇的方向靠，毛才会一绺一绺的
        let tufts = 1500, tuft = (0..<tufts).map { i in (at: on(i, tufts), lean: V3(r.roll() - 0.5, r.roll() - 0.5, r.roll() - 0.5) * 0.26, long: 0.90 + r.roll() * 0.20) }
        for i in 0..<count {
            let n = normalize(on(i, count) + V3(r.roll() - 0.5, r.roll() - 0.5, r.roll() - 0.5) * 0.03)
            var best = 0, near: Float = -2
            let c = Int((1 - n.y) / 2 * Float(tufts))
            for k in max(0, c - 90)..<min(tufts, c + 90) { let d = dot(tuft[k].at, n); if d > near { near = d; best = k } }
            // 毛朝四面八方炸开，只略微往下坠：边缘一圈都是毛尖，正面看到的是毛尖戳过来，才是个球
            let t = tuft[best], fluff = r.roll(), down = normalize(V3(0, -1, 0) + n * n.y + V3(1e-4, 0, 0))
            var trim: Float = 1, part = V3.zero
            for (e, a, b, short, comb) in [(eye[0], 0.135, 0.235, 0.14, 0.55), (eye[1], 0.135, 0.235, 0.14, 0.55), (mouth, 0.085, 0.17, 0.18, 0.30), (dir(0, 3), 0.12, 0.42, 0.50, 0)] as [(V3, Float, Float, Float, Float)] {   // 眼睛和嘴的位置剪短，边上的毛留着，会盖过来一点；眉心也修短，不然内眼角被切斜，看着凶
                let d = acos(min(1, dot(n, e))); trim = min(trim, simd_smoothstep(a, b, d) * (1 - short) + short); part += normalize(n - e + V3(1e-4, 0, 0)) * simd_smoothstep(b, a, d) * comb
            }
            let len = 0.240 * t.long * (0.78 + 0.34 * r.roll()) * (fluff > 0.94 ? 1.18 : 1) * trim   // 零星几根翘出来的，边缘才不死板
            let wild = V3(r.roll() - 0.5, r.roll() - 0.5, r.roll() - 0.5) * (0.20 + fluff * 0.18)
            let root = n * 0.985, free = root + normalize(n + down * 0.32 + cross(n, V3(0, 1, 0)) * 0.10 + t.lean + wild + part) * len
            let tip = free + (normalize(t.at + t.lean * 0.5 + down * 0.07) * (1 + len * 0.94) - free) * (0.26 * trim * trim) - V3(0, len * 0.03, 0)
            coat.hair(root, n, tip, wide: 0.0100 + r.roll() * 0.0060, tone: r.roll(), pink: cheek.map { simd_smoothstep(0.34, 0.08, acos(min(1, dot(n, $0)))) }.max()! - eye.map { simd_smoothstep(0.25, 0.10, acos(min(1, dot(n, $0)))) }.max()!, loose: trim)
        }
        return coat.mesh()
    }

    /// 怎么受光：左上主光、右后轮廓光、底下压暗。n 是球面朝向，u 是在毛的哪一段。
    private static let args = "#pragma arguments\nfloat3 top;\nfloat3 low;\nfloat3 dark;\nfloat3 tip;\nfloat3 blush;\nfloat2 socket;\n"
    private static let light = """
        float kind = floor(tone * 0.5 + 0.01); tone -= kind * 2.0;
        float3 tint = kind < 0.5 ? float3(1.0) : kind < 1.5 ? float3(0.43, 0.355, 0.295) * (0.72 + tone * 0.60) : kind < 2.5 ? float3(0.085, 0.070, 0.066) : float3(0.84, 0.68, 0.51);   // 白、灰棕、深灰、浅杏
        float3 v = normalize(float3(0.0, 0.20, 0.98)), l = normalize(float3(-0.52, 0.74, 0.60));
        float nl = dot(normalize(n + h * 0.25), l);
        float3 c = mix(low, top, smoothstep(-0.75, 0.85, n.y - n.x * 0.25)) * (0.95 + tone * 0.10);
        c = mix(c, blush, saturate(pink) * 0.45 * smoothstep(0.2, 0.9, u));
        float3 lit = mix(dark, c, smoothstep(-0.55, 0.80, nl));
        lit = mix(lit * mix(float3(0.80), c, 0.35), lit, smoothstep(0.0, 0.80, u));
        lit *= mix(0.42, 1.0, smoothstep(-1.0, -0.10, n.y));
        lit += tip * pow(saturate(nl), 4.0) * 0.20 * smoothstep(0.3, 1.0, u);
        float edge = pow(1.0 - saturate(dot(n, v)), 2.2);
        lit += tip * edge * smoothstep(0.2, 1.0, u) * (0.55 * saturate(dot(n, normalize(float3(0.80, 0.42, -0.42)))) + 0.16 * saturate(n.y + 0.3));
        lit *= 1.0 - (side < 0.0 ? socket.x : socket.y) * saturate(-pink) * mix(0.70, 0.46, u);   // pink 小于 0 是眼窝，side 分左右
        _output.color = float4(lit * tint, 1.0);
        """

    /// 毛底下的芯，跟毛一套光。
    static func hide(_ kind: Int = 0) -> SCNMaterial {
        let m = SCNMaterial(); m.lightingModel = .constant; m.isDoubleSided = true
        m.shaderModifiers = [.fragment: args + "#pragma body\nfloat u = 0.12, tone = \(kind * 2).5, pink = 0.0, side = 0.0; float3 n = normalize((scn_frame.inverseViewTransform * float4(_surface.normal, 0)).xyz), h = n;" + light]
        return m
    }

    /// 毛怎么动。
    static func material() -> SCNMaterial {
        let m = SCNMaterial()
        m.lightingModel = .constant; m.isDoubleSided = true
        m.shaderModifiers = [
            .geometry: """
            #pragma arguments
            float3 push;
            #pragma varyings
            float3 nrm;
            float3 dirv;
            float4 info;
            #pragma body
            float u = _geometry.texcoords[0].x;
            float w = _geometry.texcoords[0].y;
            float3 n = _geometry.color.rgb * 2.0 - 1.0;
            float3 p = _geometry.position.xyz;
            float t = scn_frame.time;
            float ph = n.x * 3.1 + n.y * 2.3 + n.z * 1.7;
            float3 air = float3(sin(t * 1.3 + ph), 0.35 * sin(t * 1.7 + ph * 1.3), cos(t * 1.1 + ph * 0.8)) * 0.022;
            p += (push + air) * u * u * _geometry.color.a;
            float3 eye = (scn_node.inverseModelViewTransform * float4(0, 0, 0, 1)).xyz;
            float3 g = normalize(_geometry.normal);
            float3 side = normalize(cross(g, normalize(eye - p)) + float3(1e-5, 0, 0));
            p += side * w;
            _geometry.position.xyz = p;
            out.nrm = normalize((scn_node.modelTransform * float4(n, 0)).xyz);
            out.dirv = normalize((scn_node.modelTransform * float4(g, 0)).xyz);
            out.info = float4(u, _geometry.texcoords[1].x, _geometry.texcoords[1].y, n.x);
            """,
            .fragment: args + "#pragma body\nfloat u = in.info.x, tone = in.info.y, pink = in.info.z, side = in.info.w; float3 n = normalize(in.nrm), h = normalize(in.dirv);" + light,
        ]
        return m
    }
}

/// 毛色，右键能换。别用肉色，缩小了像个光头。顶上、底下、背光面各一个颜色，球才有体积。
struct Skin {
    let name: String
    let top, low, dark, tip, blush: Int
    var rabbit = false
    static let all = [
        Skin(name: "雾蓝", top: 0xd3e3ff, low: 0x8da6ee, dark: 0x3b4292, tip: 0xf4f8ff, blush: 0xb99cf5),
        Skin(name: "奶白", top: 0xfff4e6, low: 0xe6c9b4, dark: 0x80594f, tip: 0xffffff, blush: 0xf59a8c),
        Skin(name: "樱粉", top: 0xffdce8, low: 0xf48db2, dark: 0x8c2f69, tip: 0xfff3f7, blush: 0xff6f9c),
        Skin(name: "长毛兔", top: 0xfffaf2, low: 0xe9d8cc, dark: 0x9a8a82, tip: 0xffffff, blush: 0xf5a8a0, rabbit: true),   // 这是白毛的颜色，灰棕、深灰、浅杏在光里往上乘
    ]
}
func linear(_ h: Int) -> SCNVector3 { func f(_ v: Int) -> Double { let c = Double(v & 255) / 255; return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4) }; return SCNVector3(f(h >> 16), f(h >> 8), f(h)) }

// MARK: - 姿势

/// 鼠标在它的哪个方向：x 右 y 上，越远越接近 1；就在身上时是 0，看着正前方。
enum Gaze {
    static let at = OSAllocatedUnfairLock(initialState: SIMD2<Double>.zero)
    static func look(_ x: Double, _ y: Double) { let v = SIMD2(x, y), far = simd_length(v); at.withLock { $0 = v / (far + 150) } }
}

/// 点鼠标左键眨左边的眼，右键眨右边的（按看它的人的左右）。
enum Wink {
    private static let at = OSAllocatedUnfairLock(initialState: [0.0, 0.0])
    static func hit(right: Bool) { let t = Date().timeIntervalSinceReferenceDate; at.withLock { $0[right ? 1 : 0] = t } }
    static func now(_ t: Double) -> [Bool] { at.withLock { $0.map { t - $0 < 0.24 } } }
}

struct Pose {
    var squash = 1.0                            // 压扁多少（别超过一成，再多就不像球了）
    var yaw = 0.0, pitch = 0.0, roll = 0.0      // 整个团子转向哪；roll 是在地上滚，会跟着挪地方
    var shut = false                            // 自己眨眼

    /// 闲着：喘气、左右滚、隔几秒眨一下。
    static func at(_ t: Double) -> Pose {
        Pose(squash: 1 + sin(t * 2.0) * 0.018, yaw: sin(t * 0.45) * 0.08, pitch: sin(t * 0.61) * 0.03, roll: sin(t * 0.8) * 0.13, shut: t.truncatingRemainder(dividingBy: 4.1) < 0.13)
    }
}

// MARK: - 毛团子

final class Puff: @unchecked Sendable {
    /// 长毛、捏形状都在后台做。
    struct Parts { let fur, arc: SCNGeometry; let rabbit: Bool }
    static func sculpt(rabbit: Bool = false) -> Parts {
        let arc: SDF = { p in
            let r: Float = 0.125, a = atan2(p.y, p.x), e: Float = 0.30
            let q = a > e && a < .pi - e ? V3(cos(a) * r, sin(a) * r, 0) : V3((p.x > 0 ? 1 : -1) * cos(e) * r, sin(e) * r, 0)
            return length(p - q) - 0.036
        }
        return Parts(fur: rabbit ? Rabbit.grow() : Fur.grow(), arc: mesh(arc, [-0.19, -0.03, -0.06], [0.19, 0.19, 0.06], 0.009), rabbit: rabbit)
    }

    let scene = SCNScene(), camera = SCNNode(), rabbit: Bool
    private let fluff = SCNNode(), face = SCNNode(), shade: SCNNode
    private var open: [SCNNode] = [], smile: [SCNNode] = []
    private let hair = Fur.material(), iris = SCNMaterial(), eyeAt: (yaw: Float, pitch: Float)
    private var cores: [SCNMaterial] = [], worn = -1
    private var lag = V3.zero, eyes = SIMD2<Double>.zero, turn = SIMD2<Double>.zero, was = (roll: 0.0, t: 0.0)

    init(_ p: Parts) {
        rabbit = p.rabbit; eyeAt = p.rabbit ? Rabbit.eyeAt : (18, -3)
        let ink = SCNMaterial(); ink.lightingModel = .constant; ink.diffuse.contents = rgb(0x2a1b16)
        // 眼珠：深棕的玻璃珠子，跟身上同一盏灯；上沿被毛挡着发暗，底下透一点光
        iris.lightingModel = .constant
        iris.shaderModifiers = [.fragment: """
        #pragma arguments
        float2 gaze;
        #pragma body
        float3 n = normalize(_surface.normal), v = normalize(_surface.view), r = reflect(-v, n);
        float pupil = smoothstep(0.60, 0.80, dot(n, normalize(float3(gaze * 0.75, 0.80))));   // 大瞳孔朝鼠标那边偏，另一边露出棕色
        float3 c = mix(float3(0.190, 0.072, 0.034) * mix(1.15, 0.55, smoothstep(-0.8, 0.8, n.y)), float3(0.007, 0.004, 0.004), pupil);
        c *= mix(1.0, 0.25, smoothstep(0.55, 0.95, length(n.xy)));
        c += float3(1.0, 0.98, 0.95) * smoothstep(0.925, 0.955, dot(r, normalize(float3(-0.50, 0.50, 0.70))));
        c += float3(1.0, 0.80, 0.70) * 0.035 * smoothstep(0.86, 0.99, dot(r, normalize(float3(0.42, -0.62, 0.66))));
        _output.color = float4(c, 1.0);
        """]
        func put(_ g: SCNGeometry, _ to: SCNNode, _ m: SCNMaterial, _ at: V3 = .zero) -> SCNNode { let q = g.copy() as! SCNGeometry; q.materials = [m]; let n = SCNNode(geometry: q); n.simdPosition = at; to.addChildNode(n); return n }
        /// 贴在球面上，正面朝外。
        func stick(_ n: SCNNode, _ d: V3, _ r: Float) { n.simdPosition = d * r; n.simdOrientation = simd_quatf(from: V3(0, 0, 1), to: d) }
        let blob = NSImage(size: NSSize(width: 256, height: 256), flipped: false) { r in
            let c = NSPoint(x: r.midX, y: r.midY)
            NSGradient(colorsAndLocations: (NSColor(white: 0, alpha: 0.62), 0), (NSColor(white: 0, alpha: 0.40), 0.24), (NSColor(white: 0, alpha: 0.13), 0.52), (NSColor(white: 0, alpha: 0.03), 0.78), (NSColor(white: 0, alpha: 0), 1))!.draw(fromCenter: c, radius: 0, toCenter: c, radius: r.width / 2, options: []); return true
        }
        let sm = SCNMaterial(); sm.lightingModel = .constant; sm.diffuse.contents = blob; sm.isDoubleSided = true; sm.writesToDepthBuffer = false
        shade = put(SCNPlane(width: 2.5, height: 1.9), scene.rootNode, sm, V3(0.10, -1.13, 0.05)); shade.eulerAngles.x = -.pi / 2; shade.renderingOrder = -1

        // 毛 + 底下那颗深色的芯，缝里才不会透
        _ = put(p.fur, fluff, hair)
        let c = SCNSphere(radius: 0.985); c.segmentCount = 96
        func hide(_ g: SCNGeometry, _ kind: Int, _ at: V3 = .zero) -> SCNNode { let m = Fur.hide(kind); cores.append(m); return put(g, fluff, m, at) }
        _ = hide(c, rabbit ? 3 : 0)
        if rabbit {
            for e in Rabbit.ears { _ = hide(Rabbit.skin(e), 2) }
            for (at, r) in Rabbit.snout { let b = SCNSphere(radius: 1); b.segmentCount = 32; hide(b, 0, at).simdScale = r }
            let pink = SCNMaterial(); pink.lightingModel = .constant; pink.diffuse.contents = rgb(0xe99a98)
            put(SCNSphere(radius: 1), fluff, pink, V3(0, -0.225, 1.150)).simdScale = V3(0.088, 0.056, 0.050)
        }
        fluff.addChildNode(face)
        for _ in 0..<2 {
            let o = SCNNode(); face.addChildNode(o)
            let b = SCNSphere(radius: 0.142); b.segmentCount = 48; put(b, o, iris).simdScale = V3(1, 1.14, 0.92)
            open.append(o)
            smile.append(put(p.arc, face, ink))
        }
        // 小嘴：两道小弧拼成 ω
        for s: Float in [-1, 1] { let m = put(p.arc, face, ink); if rabbit { m.simdPosition = V3(s * 0.058, -0.325, 1.185) } else { stick(m, Fur.dir(s * 3.1, -10.5), 1.085) }; m.simdScale = V3(0.48, -0.48, 0.62) }
        scene.rootNode.addChildNode(fluff)
        scene.background.contents = NSColor.clear
        let v = SCNCamera(); camera.camera = v; v.fieldOfView = 30; camera.position = SCNVector3(0.20, 1.58, 6.87); camera.look(at: SCNVector3(0.20, 0.18, 0)); scene.rootNode.addChildNode(camera)
    }

    func wear(_ i: Int) {
        guard i != worn else { return }
        worn = i; let k = Skin.all[i]
        for (n, c) in [("top", k.top), ("low", k.low), ("dark", k.dark), ("tip", k.tip), ("blush", k.blush)] { for m in [hair] + cores { m.setValue(linear(c), forKey: n) } }
    }

    func set(_ p: Pose, _ t: Double, look: SIMD2<Double> = .zero, wink: [Bool] = [false, false]) {
        // 身子动，毛慢半拍：往反方向甩，再晃回来
        let dt = min(max(t - was.t, 1 / 120), 0.2), vr = Float((p.roll - was.roll) / dt)
        lag += (V3(simd_clamp(vr * 0.050, -0.20, 0.20), 0, 0) - lag) * Float(min(1, dt * 11)); was = (p.roll, t)
        // 眼珠先转过去，身子慢半拍跟着扭
        eyes += (look - eyes) * min(1, dt * 14); turn += (look - turn) * min(1, dt * 5)
        iris.setValue(CGPoint(x: eyes.x, y: eyes.y), forKey: "gaze")
        hair.setValue(SCNVector3(lag.x, lag.y, lag.z), forKey: "push")
        let line = wink.map { $0 || p.shut }
        hair.setValue(CGPoint(x: line[0] ? 0.25 : 1, y: line[1] ? 0.25 : 1), forKey: "socket")

        let q = 1 + (1 - p.squash) * 0.62   // 压扁了就往两边摊，体积不变
        let k = rabbit ? Rabbit.scale : 1, x = (rabbit ? Rabbit.x : 0) - p.roll * 1.1
        fluff.scale = SCNVector3(q * k, p.squash * k, q * k); fluff.position = SCNVector3(x, -(1 - p.squash * k) * 1.08, 0); fluff.eulerAngles = SCNVector3(p.pitch - turn.y * 0.45, p.yaw + turn.x * 0.70, p.roll)
        for i in 0..<2 {
            // 自己眨眼是一道往下弯的线，被点了抛媚眼是往上弯的
            open[i].isHidden = line[i]
            let yaw = (i == 0 ? -1 : 1) * eyeAt.yaw + Float(eyes.x) * 3.0, up = eyeAt.pitch + Float(eyes.y) * 2.5
            let d = Fur.dir(yaw, up); open[i].simdPosition = d; open[i].simdOrientation = simd_quatf(from: V3(0, 0, 1), to: d)
            let c = Fur.dir(yaw, up - 2.5); smile[i].simdPosition = c * 1.085; smile[i].simdOrientation = simd_quatf(from: V3(0, 0, 1), to: c)
            smile[i].isHidden = !line[i]; smile[i].simdScale = V3(1, p.shut && !wink[i] ? -0.5 : 1, 1)
        }
        shade.position.x = 0.10 + x; shade.scale = SCNVector3(q, q, 1)
    }
}

// MARK: - 放到界面上

/// 鼠标从它身上穿过去，点击、拖动由外面那层接。
private final class PuffStage: SCNView { override func hitTest(_ p: NSPoint) -> NSView? { nil } }

struct PuffView: NSViewRepresentable {
    struct Now { var skin = 0, still = false }
    static let size = CGSize(width: 124, height: 112)
    var now: Now

    func makeCoordinator() -> Driver { Driver() }

    func makeNSView(context c: Context) -> SCNView {
        let v = PuffStage(frame: .zero, options: nil)
        v.backgroundColor = .clear; v.antialiasingMode = .multisampling4X; v.delegate = c.coordinator; v.rendersContinuously = true
        updateNSView(v, context: c)
        return v
    }

    func updateNSView(_ v: SCNView, context c: Context) {
        let n = now
        c.coordinator.now.withLock { $0 = n }
        v.preferredFramesPerSecond = n.still ? 4 : 24
        c.coordinator.pick(rabbit: Skin.all[min(max(n.skin, 0), Skin.all.count - 1)].rabbit, on: v)
    }

    final class Driver: NSObject, SCNSceneRendererDelegate, @unchecked Sendable {
        let now = OSAllocatedUnfairLock(initialState: Now())
        private let puff = OSAllocatedUnfairLock<Puff?>(uncheckedState: nil)
        @MainActor private var made: [Bool: Puff] = [:], shown: Bool?

        /// 毛球和兔子各长一次毛，用到才长，长好之前先留着原来那个。
        @MainActor func pick(rabbit: Bool, on v: SCNView) {
            guard shown != rabbit else { return }
            shown = rabbit
            if let p = made[rabbit] { return put(p, v) }
            Task.detached(priority: .userInitiated) {
                let p = Puff(Puff.sculpt(rabbit: rabbit))
                await MainActor.run { self.made[rabbit] = p; if self.shown == rabbit { self.put(p, v) } }
            }
        }
        @MainActor private func put(_ p: Puff, _ v: SCNView) { puff.withLockUnchecked { $0 = p }; v.scene = p.scene; v.pointOfView = p.camera; v.isPlaying = true }

        func renderer(_ r: SCNSceneRenderer, updateAtTime _: TimeInterval) {
            guard let puff = puff.withLockUnchecked({ $0 }) else { return }
            let n = now.withLock { $0 }, t = Date().timeIntervalSinceReferenceDate, k = min(max(n.skin, 0), Skin.all.count - 1)
            guard Skin.all[k].rabbit == puff.rabbit else { return }   // 刚换，新的还没长好
            puff.wear(k)
            puff.set(.at(n.still ? 1 : t), t, look: n.still ? .zero : Gaze.at.withLock { $0 }, wink: Wink.now(t))
        }
    }
}

/// 画一张静止的：做图标、做说明图用。
@MainActor func snap(_ puff: Puff, _ skin: Int, look: SIMD2<Double> = .zero, wink: [Bool] = [false, false], size: CGSize) -> NSImage {
    let ren = SCNRenderer(device: nil, options: nil)
    ren.scene = puff.scene; ren.pointOfView = puff.camera
    puff.wear(skin)
    // 毛和眼睛都是慢慢跟过去的，先空跑一小段让它们到位
    for i in 0..<60 { let d = Double(i - 59) / 40; puff.set(.at(1 + d), 101 + d, look: look, wink: wink) }
    return ren.snapshot(atTime: 1, with: size, antialiasingMode: .multisampling4X)
}

@MainActor func save(_ path: String, _ w: Int, _ h: Int, _ draw: () -> Void) throws {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: w, pixelsHigh: h, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState(); NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    draw()
    NSGraphicsContext.restoreGraphicsState()
    try rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: path))
}

/// 应用图标：圆角底板上坐着它自己。
@MainActor func drawIcon(to path: String) throws {
    let img = snap(Puff(Puff.sculpt()), 0, look: [0.3, 0.2], size: CGSize(width: 930, height: 840))
    try save(path, 1024, 1024) {
        let plate = NSBezierPath(roundedRect: NSRect(x: 100, y: 100, width: 824, height: 824), xRadius: 186, yRadius: 186)
        NSGradient(colors: [rgb(0xffd9a0), rgb(0xfff3dc)])!.draw(in: plate, angle: 90)
        img.draw(in: NSRect(x: 119, y: 116, width: 930, height: 840))
    }
}

/// 说明图：一行一个样子，依次是正着看、往左看、往右上看、眨左眼、眨右眼。
@MainActor func drawFaces(to path: String) throws {
    let all: [(SIMD2<Double>, [Bool])] = [(.zero, [false, false]), ([-0.9, 0.1], [false, false]), ([0.65, 0.65], [false, false]), (.zero, [true, false]), (.zero, [false, true])]
    let w = 300, h = 270, ball = Puff(Puff.sculpt()), rabbit = Puff(Puff.sculpt(rabbit: true))
    try save(path, w * all.count, h * Skin.all.count) {
        for (r, bg) in [0xe3e8ee, 0xe9e4db, 0x2a2c34, 0xcfd8d3].enumerated() {
            for (c, x) in all.enumerated() {
                let q = NSRect(x: c * w, y: h * (Skin.all.count - 1 - r), width: w, height: h)
                rgb(bg).setFill(); q.fill()
                snap(Skin.all[r].rabbit ? rabbit : ball, r, look: x.0, wink: x.1, size: CGSize(width: w, height: h)).draw(in: q)
            }
        }
    }
}
