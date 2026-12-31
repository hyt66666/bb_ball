// 桌面上那个毛团子。身上每根毛都是真的几何：几万根，分簇、下垂、长短不一，在显卡上随风和惯性摆。
// 眼睛是颗玻璃珠子，眯眼和小嘴用距离场捏。没有图片，没有模型文件。

import AppKit
import MetalKit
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

/// 着色器里算的是线性颜色，最后自己转成 sRGB。SceneKit 自带的那一套关掉了（build.sh 里的 SCNDisableLinearSpaceRendering）：它先抗锯齿再转，透明背景上毛边会多一圈白。
func paint(_ c: String) -> String { "\n_output.color = float4(mix(\(c) * 12.92, 1.055 * pow(max(\(c), 0.0), float3(1.0 / 2.4)) - 0.055, step(0.0031308, \(c))), 1.0);" }

func source<T>(_ a: [T], _ s: SCNGeometrySource.Semantic, _ n: Int) -> SCNGeometrySource { a.withUnsafeBytes { SCNGeometrySource(data: Data($0), semantic: s, vectorCount: a.count, usesFloatComponents: true, componentsPerVector: n, bytesPerComponent: 4, dataOffset: 0, dataStride: MemoryLayout<T>.stride) } }

let gpu = MTLCreateSystemDefaultDevice()!

/// 毛的一路数据，几百万个数。直接写在显卡要读的那块内存里，从头到尾只有这一份；用数组攒好再交给 SceneKit 的话，前后要留三份，还有一堆扔掉的旧块系统收不回去。
struct Run {
    /// 先占一大片地址，写到哪页才真的用到哪页的内存。
    private static let room = 128 << 20
    private let at = mmap(nil, room, PROT_READ | PROT_WRITE, MAP_ANON | MAP_PRIVATE, -1, 0)!, size: Int
    private(set) var count = 0
    /// 每次往后加 n 个数，都是 4 个字节的。
    init(_ n: Int) { size = n * 4; precondition(at != MAP_FAILED) }
    mutating func add<T>(_ x: T) { let to = count * size; precondition(to + size <= Self.room); withUnsafeBytes(of: x) { (at + to).copyMemory(from: $0.baseAddress!, byteCount: size) }; count += 1 }
    private func done() -> MTLBuffer {
        let page = Int(getpagesize()), used = max(1, (count * size + page - 1) / page) * page
        munmap(at + used, Self.room - used)
        return gpu.makeBuffer(bytesNoCopy: at, length: used, options: .storageModeShared) { munmap($0, $1) }!
    }
    /// 攒完了，变成一张网格。这之后就不能再加了。
    static func mesh(pos: Run, tan: Run, uv: Run, uv2: Run, color: Run, ix: Run) -> SCNGeometry {
        func source(_ r: Run, _ f: MTLVertexFormat, _ s: SCNGeometrySource.Semantic) -> SCNGeometrySource { SCNGeometrySource(buffer: r.done(), vertexFormat: f, semantic: s, vertexCount: r.count, dataOffset: 0, dataStride: r.size) }
        return SCNGeometry(sources: [source(pos, .float3, .vertex), source(tan, .float3, .normal), source(uv, .float2, .texcoord), source(uv2, .float2, .texcoord), source(color, .float4, .color)], elements: [SCNGeometryElement(buffer: ix.done(), primitiveType: .triangles, primitiveCount: ix.count * 2, bytesPerIndex: 4)])
    }
}

enum Fur {
    static let seg = 3
    static let eye: [V3] = [dir(-18, -3), dir(18, -3)], cheek: [V3] = [dir(-34, -15), dir(34, -15)], mouth = dir(0, -11)
    /// 经度、纬度（度）朝哪。正前方是 +z。
    static func dir(_ yaw: Float, _ pitch: Float) -> V3 { let a = yaw * .pi / 180, b = pitch * .pi / 180; return V3(sin(a) * cos(b), sin(b), cos(a) * cos(b)) }

    /// 第 i 根长在球面哪里，n 根铺匀。
    static func on(_ i: Int, _ n: Int) -> V3 { let y = 1 - 2 * (Float(i) + 0.5) / Float(n), q = max(0, 1 - y * y).squareRoot(), a = Float(i) * (Float.pi * (3 - Float(5).squareRoot())); return V3(cos(a) * q, y, sin(a) * q) }

    /// 一把毛攒成一个网格。
    private struct Coat {
        var pos = Run(3), tan = Run(3), uv = Run(2), uv2 = Run(2), nrm = Run(4), ix = Run(6)
        /// 从 root 朝 n 长出来，弯向 tip。
        mutating func hair(_ root: V3, _ n: V3, _ tip: V3, wide: Float, tone: Float, pink: Float, loose: Float) {
            let base = Int32(pos.count), m = root + n * length(tip - root) * 0.45
            for k in 0...seg {
                let u = Float(k) / Float(seg), a = root + (m - root) * u, b = m + (tip - m) * u, g = normalize(b - a + n * 1e-4)
                for s: Float in [-1, 1] { pos.add(a + (b - a) * u); tan.add(g); uv.add(SIMD2(u, s * wide * (1 - u * u * 0.88))); uv2.add(SIMD2(tone, pink)); nrm.add(SIMD4(n.x * 0.5 + 0.5, n.y * 0.5 + 0.5, n.z * 0.5 + 0.5, loose)) }
                if k < seg { let q = base + Int32(k * 2); ix.add(SIMD8(q, q + 1, q + 2, q + 1, q + 3, q + 2, 0, 0)) }
            }
        }
        func mesh() -> SCNGeometry { Run.mesh(pos: pos, tan: tan, uv: uv, uv2: uv2, color: nrm, ix: ix) }
    }

    /// 身上的毛；爪子是同一套，毛少一点、粗一点，没有眼睛嘴巴。
    static func grow(_ count: Int = 30_000, paw: Bool = false) -> SCNGeometry {
        var r = Dice(), coat = Coat()
        // 先定一批簇，毛尖往自己那簇的方向靠，毛才会一绺一绺的
        let tufts = count / 20, thick = (30_000 / Float(count)).squareRoot(), cuts: [(V3, Float, Float, Float, Float)] = paw ? [] : [(eye[0], 0.135, 0.235, 0.14, 0.55), (eye[1], 0.135, 0.235, 0.14, 0.55), (mouth, 0.085, 0.17, 0.18, 0.30), (dir(0, 3), 0.12, 0.42, 0.50, 0)]
        let tuft = (0..<tufts).map { i in (at: on(i, tufts), lean: V3(r.roll() - 0.5, r.roll() - 0.5, r.roll() - 0.5) * 0.26, long: 0.90 + r.roll() * 0.20) }
        for i in 0..<count {
            let n = normalize(on(i, count) + V3(r.roll() - 0.5, r.roll() - 0.5, r.roll() - 0.5) * 0.03)
            var best = 0, near: Float = -2
            let c = Int((1 - n.y) / 2 * Float(tufts))
            for k in max(0, c - 90)..<min(tufts, c + 90) { let d = dot(tuft[k].at, n); if d > near { near = d; best = k } }
            // 毛朝四面八方炸开，只略微往下坠：边缘一圈都是毛尖，正面看到的是毛尖戳过来，才是个球
            let t = tuft[best], fluff = r.roll(), down = normalize(V3(0, -1, 0) + n * n.y + V3(1e-4, 0, 0))
            var trim: Float = 1, part = V3.zero
            for (e, a, b, short, comb) in cuts {   // 眼睛和嘴的位置剪短，边上的毛留着，会盖过来一点；眉心也修短，不然内眼角被切斜，看着凶
                let d = acos(min(1, dot(n, e))); trim = min(trim, simd_smoothstep(a, b, d) * (1 - short) + short); part += normalize(n - e + V3(1e-4, 0, 0)) * simd_smoothstep(b, a, d) * comb
            }
            let len = 0.240 * t.long * (0.78 + 0.34 * r.roll()) * (fluff > 0.94 ? 1.18 : 1) * trim   // 零星几根翘出来的，边缘才不死板
            let wild = V3(r.roll() - 0.5, r.roll() - 0.5, r.roll() - 0.5) * (0.20 + fluff * 0.18)
            let root = n * 0.985, free = root + normalize(n + down * 0.32 + cross(n, V3(0, 1, 0)) * 0.10 + t.lean + wild + part) * len
            let tip = free + (normalize(t.at + t.lean * 0.5 + down * 0.07) * (1 + len * 0.94) - free) * (0.26 * trim * trim) - V3(0, len * 0.03, 0)
            coat.hair(root, n, tip, wide: (0.0100 + r.roll() * 0.0060) * thick, tone: r.roll(), pink: paw ? 0 : cheek.map { simd_smoothstep(0.34, 0.08, acos(min(1, dot(n, $0)))) }.max()! - eye.map { simd_smoothstep(0.25, 0.10, acos(min(1, dot(n, $0)))) }.max()!, loose: trim)
        }
        return coat.mesh()
    }

    /// 怎么受光：左上主光、右后轮廓光、底下压暗。n 是球面朝向，u 是在毛的哪一段。
    private static let args = "#pragma arguments\nfloat3 top;\nfloat3 low;\nfloat3 dark;\nfloat3 tip;\nfloat3 blush;\nfloat2 socket;\n"
    private static let light = """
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
        """ + paint("lit")

    /// 毛底下的芯，跟毛一套光。
    static func hide() -> SCNMaterial {
        let m = SCNMaterial(); m.lightingModel = .constant
        m.shaderModifiers = [.fragment: args + "#pragma body\nfloat u = 0.12, tone = 0.5, pink = 0.0, side = 0.0; float3 n = normalize((scn_frame.inverseViewTransform * float4(_surface.normal, 0)).xyz), h = n;" + light]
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
            float len;
            #pragma varyings
            float3 nrm;
            float3 dirv;
            float4 info;
            #pragma body
            float u = _geometry.texcoords[0].x;
            float w = _geometry.texcoords[0].y;
            float3 n = _geometry.color.rgb * 2.0 - 1.0;
            float grow = len > 1.0 ? 1.0 + (len - 1.0) * _geometry.color.a * _geometry.color.a : len;   // 眼睛嘴边上剪短了的，调长时不跟着长
            float3 root = n * 0.985, p = root + (_geometry.position.xyz - root) * grow;
            p.y -= max(grow - 1.0, 0.0) * u * u * 0.09;   // 长了就坠一点
            float t = scn_frame.time;
            float ph = n.x * 3.1 + n.y * 2.3 + n.z * 1.7;
            float3 air = float3(sin(t * 1.3 + ph), 0.35 * sin(t * 1.7 + ph * 1.3), cos(t * 1.1 + ph * 0.8)) * 0.022;
            p += (push + air) * u * u * _geometry.color.a * grow;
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
    var top = 0, low = 0, dark = 0, tip = 0, blush = 0
    var rabbit = false
    var pop = 0xe56a62   // 打字时蹦出来的字，没另外挑颜色时用
    var line = 0x2a1b16   // 嘴巴和闭上的眼睛；毛深的用浅色，不然看不见
    static let all = [
        Skin(name: "雾蓝", top: 0xd3e3ff, low: 0x8da6ee, dark: 0x3b4292, tip: 0xf4f8ff, blush: 0xb99cf5, pop: 0x3d63f2),
        Skin(name: "奶白", top: 0xfff4e6, low: 0xe6c9b4, dark: 0x80594f, tip: 0xffffff, blush: 0xf59a8c, pop: 0xd07a52),
        Skin(name: "樱粉", top: 0xffdce8, low: 0xf48db2, dark: 0x8c2f69, tip: 0xfff3f7, blush: 0xff6f9c, pop: 0xee4f86),
        Skin(name: "长毛兔", rabbit: true),   // 颜色在 Rabbit.swift 里
        Skin(name: "银灰", top: 0xeef1f5, low: 0xaab3c0, dark: 0x4a5362, tip: 0xffffff, blush: 0xe8a9b6, pop: 0x6f7f96),
        Skin(name: "石墨", top: 0x7c828e, low: 0x434853, dark: 0x121419, tip: 0xc3c9d4, blush: 0xa0707c, pop: 0x5b6472, line: 0xd9dee7),
        Skin(name: "香槟金", top: 0xf8e6c0, low: 0xd0a566, dark: 0x6a4520, tip: 0xfffaea, blush: 0xf2a27e, pop: 0xb8842f),
        Skin(name: "焦糖", top: 0xeab98c, low: 0xb36d3c, dark: 0x48220f, tip: 0xffe6ca, blush: 0xf08a6a, pop: 0xb0622b),
        Skin(name: "鼠尾草", top: 0xdde8d3, low: 0x94ad89, dark: 0x3a4f3f, tip: 0xf6fbf1, blush: 0xecb29c, pop: 0x5b8a57),
        Skin(name: "祖母绿", top: 0x4a9a80, low: 0x14513f, dark: 0x04201a, tip: 0xa8dcc6, blush: 0x5fae8c, pop: 0x1d7d63, line: 0xd3f0e2),
        Skin(name: "烟紫", top: 0xe0d5e9, low: 0x9b8bb3, dark: 0x43385a, tip: 0xf8f4fb, blush: 0xdca2c4, pop: 0x7e67ad),
        Skin(name: "酒红", top: 0xb9495f, low: 0x6e1830, dark: 0x2a0615, tip: 0xeba3ae, blush: 0xd9535f, pop: 0xa32748, line: 0xffd9d6),
        Skin(name: "午夜蓝", top: 0x4d64a8, low: 0x1b2b62, dark: 0x070c26, tip: 0xa9bcf0, blush: 0x6d6cc4, pop: 0x3a55b8, line: 0xd4deff),
    ]
    /// 新颜色往后加，存着的编号才不会乱；菜单里兔子排最后。
    static let order = all.indices.sorted { (all[$0].rabbit ? 1 : 0, $0) < (all[$1].rabbit ? 1 : 0, $1) }
    static func at(_ i: Int) -> Skin { all[min(max(i, 0), all.count - 1)] }
    /// 窗口多大；身子的圆心（从左下角量）和半径，鼠标到了里面才接。
    var size: CGSize { rabbit ? CGSize(width: 256, height: 216) : CGSize(width: 124, height: 112) }
    /// 跟着打字时窗口往外多留一圈：上面给蹦出来的字，下面给小键盘。记住的位置不算这一圈。
    /// 毛球的毛调长了，四周也多留一点，不然毛尖被窗口边切掉。
    func pad(_ type: Bool, _ fur: Double = 1) -> NSEdgeInsets {
        let m = !type ? NSEdgeInsets() : rabbit ? NSEdgeInsets(top: 10, left: 0, bottom: 26, right: 0) : NSEdgeInsets(top: 40, left: 12, bottom: 22, right: 4), k: CGFloat = fur > 1 && !rabbit ? 16 : 0
        return NSEdgeInsets(top: m.top + k, left: m.left + k, bottom: m.bottom + k, right: m.right + k)
    }
    /// 毛能调到原来的几倍。
    static let furs = 0.3...2.5
    var body: (x: Double, y: Double, r: Double) { rabbit ? (118, 98, 84) : (53, 52, 44) }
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

/// 眼珠：深棕的玻璃珠子，跟身上同一盏灯；上沿被毛挡着发暗，底下透一点光。
func glass(_ brown: Double = 1) -> SCNMaterial {
    let m = SCNMaterial(); m.lightingModel = .constant
    m.shaderModifiers = [.fragment: """
    #pragma arguments
    float2 gaze;
    float3 tint;
    float wide;
    #pragma body
    float3 n = normalize(_surface.normal), v = normalize(_surface.view), r = reflect(-v, n);
    float pupil = smoothstep(wide, wide + 0.20, dot(n, normalize(float3(gaze * 0.75, 0.80))));   // 大瞳孔朝鼠标那边偏，另一边露出眼睛的颜色
    float3 c = mix(tint * mix(1.15, 0.55, smoothstep(-0.8, 0.8, n.y)), float3(0.007, 0.004, 0.004), pupil);
    c *= mix(1.0, 0.25, smoothstep(0.55, 0.95, length(n.xy)));
    c += float3(1.0, 0.98, 0.95) * smoothstep(0.925, 0.955, dot(r, normalize(float3(-0.50, 0.50, 0.70))));
    c += float3(1.0, 0.80, 0.70) * 0.035 * smoothstep(0.86, 0.99, dot(r, normalize(float3(0.42, -0.62, 0.66))));
    """ + paint("c")]
    stain(m, nil, brown); return m
}
/// 眼睛什么颜色；nil 是原来的深棕，brown 是棕得多亮。另外挑了颜色，瞳孔就收小一点，不然看不见。
func stain(_ m: SCNMaterial, _ eye: Int?, _ brown: Double = 1) {
    let c = eye.map { let c = linear($0); return SCNVector3(c.x * 1.1, c.y * 1.1, c.z * 1.1) } ?? SCNVector3(0.190 * brown, 0.072 * brown, 0.034 * brown)
    m.setValue(c, forKey: "tint"); m.setValue(Float(eye == nil ? 0.60 : 0.76), forKey: "wide")
}

/// 脚下的影子。
func shadow() -> SCNNode {
    let blob = NSImage(size: NSSize(width: 256, height: 256), flipped: false) { r in
        let c = NSPoint(x: r.midX, y: r.midY)
        NSGradient(colorsAndLocations: (NSColor(white: 0, alpha: 0.62), 0), (NSColor(white: 0, alpha: 0.40), 0.24), (NSColor(white: 0, alpha: 0.13), 0.52), (NSColor(white: 0, alpha: 0.03), 0.78), (NSColor(white: 0, alpha: 0), 1))!.draw(fromCenter: c, radius: 0, toCenter: c, radius: r.width / 2, options: []); return true
    }
    let m = SCNMaterial(), g = SCNPlane(width: 2.5, height: 1.9), n = SCNNode(geometry: g)
    m.lightingModel = .constant; m.diffuse.contents = blob; m.isDoubleSided = true; m.writesToDepthBuffer = false
    g.materials = [m]; n.eulerAngles.x = -.pi / 2; n.renderingOrder = -1; return n
}

/// 桌面上能摆的东西：毛球、兔子。t 是几秒了；look 是鼠标在哪个方向；wink 是左右眼有没有被点；still 是不要动。
protocol Doll: AnyObject, Sendable {
    var scene: SCNScene { get }
    var camera: SCNNode { get }
    func wear(_ i: Int)
    func set(_ t: Double, look: SIMD2<Double>, wink: [Bool], still: Bool, mood: Mood)
}
extension Doll { func set(_ t: Double, look: SIMD2<Double>, wink: [Bool], still: Bool) { set(t, look: look, wink: wink, still: still, mood: Mood()) } }
func sculpt(rabbit: Bool) -> any Doll { rabbit ? Rabbit() : Puff(Puff.sculpt()) }

final class Puff: Doll, @unchecked Sendable {
    /// 长毛、捏形状都在后台做。
    struct Parts { let fur, paw, arc: SCNGeometry }
    static func sculpt() -> Parts {
        let arc: SDF = { p in
            let r: Float = 0.125, a = atan2(p.y, p.x), e: Float = 0.30
            let q = a > e && a < .pi - e ? V3(cos(a) * r, sin(a) * r, 0) : V3((p.x > 0 ? 1 : -1) * cos(e) * r, sin(e) * r, 0)
            return length(p - q) - 0.036
        }
        return Parts(fur: Fur.grow(), paw: Fur.grow(2400, paw: true), arc: mesh(arc, [-0.19, -0.03, -0.06], [0.19, 0.19, 0.06], 0.009))
    }

    let scene = SCNScene(), camera = SCNNode()
    private let fluff = SCNNode(), face = SCNNode(), shade = shadow()
    private var open: [SCNNode] = [], smile: [SCNNode] = [], lips: [SCNNode] = [], paws: [SCNNode] = []
    private let gape = SCNNode(geometry: SCNSphere(radius: 0.1))
    private let desk = Desk(V3(0.02, -1.02, 1.55), wide: 2.05, tilt: 0.42)
    private let hair = Fur.material(), iris = glass(), core = Fur.hide(), ink = SCNMaterial()
    private var worn = -1, lag = V3.zero, eyes = SIMD2<Double>.zero, turn = SIMD2<Double>.zero, was = (roll: 0.0, t: 0.0)

    init(_ p: Parts) {
        ink.lightingModel = .constant
        func put(_ g: SCNGeometry, _ to: SCNNode, _ m: SCNMaterial, _ at: V3 = .zero) -> SCNNode { let q = g.copy() as! SCNGeometry; q.materials = [m]; let n = SCNNode(geometry: q); n.simdPosition = at; to.addChildNode(n); return n }
        /// 贴在球面上，正面朝外。
        func stick(_ n: SCNNode, _ d: V3, _ r: Float) { n.simdPosition = d * r; n.simdOrientation = simd_quatf(from: V3(0, 0, 1), to: d) }
        shade.position = SCNVector3(0.10, -1.13, 0.05); scene.rootNode.addChildNode(shade)

        // 毛 + 底下那颗深色的芯，缝里才不会透
        _ = put(p.fur, fluff, hair)
        let c = SCNSphere(radius: 0.985); c.segmentCount = 96; _ = put(c, fluff, core)
        fluff.addChildNode(face)
        for (i, s) in [Float(-1), 1].enumerated() {
            let d = Fur.eye[i], o = SCNNode(); stick(o, d, 1.000); face.addChildNode(o)
            let b = SCNSphere(radius: 0.142); b.segmentCount = 48; put(b, o, iris).simdScale = V3(1, 1.14, 0.92)
            open.append(o)
            let m = put(p.arc, face, ink); stick(m, Fur.dir(s * 18, -5.5), 1.085); smile.append(m)
        }
        // 小嘴：两道小弧拼成 ω
        for s: Float in [-1, 1] { let m = put(p.arc, face, ink); stick(m, Fur.dir(s * 3.1, -10.5), 1.085); m.simdScale = V3(0.48, -0.48, 0.62); lips.append(m) }
        // 打哈欠张开的嘴
        let deep = SCNMaterial(); deep.lightingModel = .constant; deep.diffuse.contents = rgb(0x5b1f2b); gape.geometry?.materials = [deep]; stick(gape, Fur.dir(0, -13.5), 1.06); gape.isHidden = true; face.addChildNode(gape)
        scene.rootNode.addChildNode(fluff)
        for _ in 0..<2 { let o = SCNNode(), b = SCNSphere(radius: 0.985); b.segmentCount = 32; _ = put(p.paw, o, hair); _ = put(b, o, core); o.isHidden = true; paws.append(o); scene.rootNode.addChildNode(o) }
        scene.rootNode.addChildNode(desk.group)
        scene.background.contents = NSColor.clear
        let v = SCNCamera(); camera.camera = v; v.fieldOfView = 30; camera.position = SCNVector3(0.20, 1.58, 6.87); camera.look(at: SCNVector3(0.20, 0.18, 0)); scene.rootNode.addChildNode(camera)
    }

    func wear(_ i: Int) {
        guard i != worn else { return }
        worn = i; let k = Skin.all[i]
        for (n, c) in [("top", k.top), ("low", k.low), ("dark", k.dark), ("tip", k.tip), ("blush", k.blush)] { hair.setValue(linear(c), forKey: n); core.setValue(linear(c), forKey: n) }
        ink.diffuse.contents = rgb(k.line); desk.wear(k.low, 0xfffaf2, k.blush)
    }

    /// 毛长到原来的几倍、眼睛什么颜色。只有毛球能调，兔子就是那一只的样子。
    func groom(_ fur: Double, _ eye: Int?) { hair.setValue(Float(fur), forKey: "len"); stain(iris, eye) }

    func set(_ t: Double, look: SIMD2<Double>, wink: [Bool], still: Bool, mood m: Mood) {
        let s = still ? 1 : t, side = still ? .zero : m.side, start = still ? 0 : m.start, look = look * ((1 - m.doze) * (1 - m.pat))   // 睡着、被摸的时候不跟鼠标
        var p = Pose.at(s)
        // 睡着了喘得又慢又深，不滚了，塌下去一点；被摸就往手那边拱，舒服得直晃
        p.squash = 1 + (p.squash - 1) * (1 - m.doze) + (sin(s * 1.05) * 0.028 - 0.035) * m.doze + m.yawn * 0.045 + start * 0.06 - m.pat * 0.02
        p.yaw *= 1 - m.doze; p.pitch += -m.yawn * 0.13 + m.doze * 0.07 - side.y * 0.12
        p.roll = p.roll * (1 - m.doze) - side.x * 0.15 + (still ? 0 : sin(t * 7.5) * 0.030 * m.pat)
        // 身子动，毛慢半拍：往反方向甩，再晃回来
        let dt = min(max(t - was.t, 1 / 120), 0.2), vr = Float((p.roll - was.roll) / dt)
        lag += (V3(simd_clamp(vr * 0.050, -0.20, 0.20), 0, 0) - lag) * Float(min(1, dt * 11)); was = (p.roll, t)
        // 眼珠先转过去，身子慢半拍跟着扭
        eyes += (look - eyes) * min(1, dt * 14); turn += (look - turn) * min(1, dt * 5)
        iris.setValue(CGPoint(x: eyes.x, y: eyes.y), forKey: "gaze")
        hair.setValue(SCNVector3(lag.x, lag.y, lag.z), forKey: "push")
        let line = wink.map { $0 || p.shut || m.pat > 0.5 || m.yawn > 0.4 || m.doze > 0.5 }, pit = 0.25 * (1 - max(m.pat, m.yawn, m.doze))   // 眼窝：闭着就淡掉，闭得久的干脆没有
        hair.setValue(CGPoint(x: line[0] ? pit : 1, y: line[1] ? pit : 1), forKey: "socket")

        let q = 1 + (1 - p.squash) * 0.62   // 压扁了就往两边摊，体积不变
        fluff.scale = SCNVector3(q, p.squash, q); fluff.position = SCNVector3(-p.roll * 1.1, -(1 - p.squash) * 1.08, 0); fluff.eulerAngles = SCNVector3(p.pitch - turn.y * 0.45, p.yaw + turn.x * 0.70, p.roll)
        for i in 0..<2 {
            // 自己眨眼、睡着是一道往下弯的线，被点了抛媚眼、被摸舒服了是往上弯的
            open[i].isHidden = line[i]
            let yaw = Float(i == 0 ? -18 : 18) + Float(eyes.x) * 3.0, up = Float(eyes.y) * 2.5
            let d = Fur.dir(yaw, -3 + up); open[i].simdPosition = d; open[i].simdOrientation = simd_quatf(from: V3(0, 0, 1), to: d)
            let c = Fur.dir(yaw, -5.5 + up); smile[i].simdPosition = c * 1.085; smile[i].simdOrientation = simd_quatf(from: V3(0, 0, 1), to: c)
            smile[i].isHidden = !line[i]; smile[i].simdScale = V3(1, (p.shut || m.pat <= 0.5) && !wink[i] ? -0.5 : 1, 1)
        }
        for n in lips { n.isHidden = m.yawn >= 0.15 }
        gape.isHidden = m.yawn < 0.15; gape.simdScale = V3(Float(0.75 + m.yawn * 0.25), Float(max(m.yawn, 0.01) * 1.25), 0.45)
        // 打字：两只爪子从身子底下伸出来，轮着敲
        desk.set(t); fluff.position.y -= CGFloat(desk.nod(t) * 0.035)
        for (i, o) in paws.enumerated() {
            let k = Float(desk.out), a = V3(i == 1 ? 0.42 : -0.42, -0.75, 0.55); o.isHidden = k <= 0.02
            o.simdPosition = a + (desk.paw(i, t) + V3(0, 0.11, -0.22) - a) * k; o.simdScale = V3(0.175, 0.155, 0.200) * (0.4 + 0.6 * k)
        }
        shade.position.x = 0.10 - p.roll * 1.1; shade.scale = SCNVector3(q, q, 1)
    }
}

// MARK: - 放到界面上

/// 鼠标从它身上穿过去，点击、拖动由外面那层接。
private final class PuffStage: MTKView { override func hitTest(_ p: NSPoint) -> NSView? { nil } }

/// 画布是自己的，不用 SCNView：它一定会把颜色再转一遍，毛边就发白。
struct PuffView: NSViewRepresentable {
    struct Now { var skin = 0, still = false, deep = false, type = false, fur = 1.0, eye: Int? }
    var now: Now

    func makeCoordinator() -> Driver { Driver() }

    func makeNSView(context c: Context) -> MTKView {
        let v = PuffStage(frame: .zero, device: c.coordinator.pen.device)
        v.colorPixelFormat = .bgra8Unorm; v.colorspace = CGColorSpace(name: CGColorSpace.sRGB); v.depthStencilPixelFormat = .depth32Float; v.sampleCount = 4
        v.clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0); v.layer?.isOpaque = false; v.delegate = c.coordinator; v.autoResizeDrawable = false
        v.isPaused = true; v.enableSetNeedsDisplay = false   // 什么时候画自己掐表，见 Driver.pace
        updateNSView(v, context: c)
        return v
    }

    func updateNSView(_ v: MTKView, context c: Context) {
        c.coordinator.now = now
        c.coordinator.pace(v, now.still ? 4 : now.deep ? 8 : 24)   // 睡熟了喘得慢，八次就够，省电
        c.coordinator.pick(rabbit: Skin.at(now.skin).rabbit)
    }

    @MainActor final class Driver: NSObject, MTKViewDelegate {
        let pen = SCNRenderer(device: gpu, options: nil)
        var now = Now()
        private var feel = Feel()
        private lazy var queue = pen.device?.makeCommandQueue()
        private var made: [Bool: any Doll] = [:], shown: Bool?
        private var clock: Timer?, rate = 0.0

        /// 一秒画几张。不用 MTKView 自带的节拍：屏幕黑着时打开，它要不到节拍，屏幕亮了也不会再要，窗口就一直是空的。
        func pace(_ v: MTKView, _ fps: Double) {
            guard fps != rate else { return }
            rate = fps; clock?.invalidate()
            let t = Timer(timeInterval: 1 / fps, repeats: true) { [weak v] t in
                MainActor.assumeIsolated {
                    guard let v else { return t.invalidate() }
                    if v.window?.occlusionState.contains(.visible) == true { v.draw() }   // 看不见就歇着
                }
            }
            t.tolerance = 0.1 / fps; RunLoop.main.add(t, forMode: .common); clock = t   // .common：菜单开着也照样动
        }

        /// 毛球和兔子各长一次毛，用到才长；长好之前先空着，窗口大小已经变了，留着原来那个会忽然变大。
        func pick(rabbit: Bool) {
            guard shown != rabbit else { return }
            shown = rabbit
            guard made[rabbit] == nil else { return }
            Task.detached(priority: .userInitiated) { let d = sculpt(rabbit: rabbit); await MainActor.run { self.made[rabbit] = d } }
        }

        func mtkView(_ v: MTKView, drawableSizeWillChange _: CGSize) {}
        func draw(in v: MTKView) {
            // 兔子的毛太细，按两倍大小画再缩回去才软，不然全是锯齿
            let k = (v.window?.backingScaleFactor ?? 2) * (shown == true ? 2 : 1), size = CGSize(width: v.bounds.width * k, height: v.bounds.height * k)
            if v.drawableSize != size { v.drawableSize = size }
            guard v.window?.isVisible == true, let pass = v.currentRenderPassDescriptor, let to = v.currentDrawable, let job = queue?.makeCommandBuffer() else { return }
            if let shown, let d = made[shown] {
                let t = Date().timeIntervalSinceReferenceDate
                d.wear(min(max(now.skin, 0), Skin.all.count - 1))
                d.set(t, look: now.still ? .zero : Gaze.at.withLock { $0 }, wink: Wink.now(t), still: now.still, mood: feel.step(t, Care.at.withLock { $0 }))
                (d as? Puff)?.groom(now.fur, now.eye); widen(d.camera, now.type, Skin.at(now.skin), now.fur)
                pen.scene = d.scene; pen.pointOfView = d.camera
                pen.render(atTime: CACurrentMediaTime(), viewport: CGRect(origin: .zero, size: v.drawableSize), commandBuffer: job, passDescriptor: pass)
            } else { job.makeRenderCommandEncoder(descriptor: pass)?.endEncoding() }   // 还没长好，擦干净
            job.present(to); job.commit()
        }
    }
}

/// 窗口多留一圈时，镜头也往外多看一圈，它自己的大小和位置不变。
@MainActor func widen(_ camera: SCNNode, _ type: Bool, _ s: Skin, _ fur: Double = 1) {
    guard let c = camera.camera else { return }
    let m = s.pad(type, fur), w = s.size.width, h = s.size.height, W = w + m.left + m.right, H = h + m.top + m.bottom, f = 1 / tan(c.fieldOfView * .pi / 360)
    var p = c.projectionTransform
    p.m11 = f * h / w * (w / W); p.m22 = f * (h / H); p.m31 = ((w + 2 * m.left) / W - 1) * p.m34; p.m32 = ((h + 2 * m.bottom) / H - 1) * p.m34
    c.projectionTransform = p
}

/// 画一张静止的：做图标、做说明图用。
@MainActor func snap(_ puff: any Doll, _ skin: Int, look: SIMD2<Double> = .zero, wink: [Bool] = [false, false], fur: Double = 1, eye: Int? = nil, mood: Mood = Mood(), size: CGSize) -> NSImage {
    let ren = SCNRenderer(device: gpu, options: nil)
    ren.scene = puff.scene; ren.pointOfView = puff.camera
    puff.wear(skin); (puff as? Puff)?.groom(fur, eye)
    // 毛和眼睛都是慢慢跟过去的，先空跑一小段让它们到位
    for i in 0..<60 { let d = Double(i - 59) / 40; puff.set(1 + d, look: look, wink: wink, still: false, mood: mood) }
    return ren.snapshot(atTime: 1, with: CGSize(width: size.width * 2, height: size.height * 2), antialiasingMode: .multisampling4X)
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
    let img = snap(sculpt(rabbit: false), 0, look: [0.3, 0.2], size: CGSize(width: 930, height: 840))
    try save(path, 1024, 1024) {
        let plate = NSBezierPath(roundedRect: NSRect(x: 100, y: 100, width: 824, height: 824), xRadius: 186, yRadius: 186)
        NSGradient(colors: [rgb(0xffd9a0), rgb(0xfff3dc)])!.draw(in: plate, angle: 90)
        img.draw(in: NSRect(x: 119, y: 116, width: 930, height: 840))
    }
}

/// 说明图：头四个样子一行一个，依次是正着看、往左看、往右上看、眨左眼、眨右眼。
@MainActor func drawFaces(to path: String) throws {
    let all: [(SIMD2<Double>, [Bool])] = [(.zero, [false, false]), ([-0.9, 0.1], [false, false]), ([0.65, 0.65], [false, false]), (.zero, [true, false]), (.zero, [false, true])]
    let w = 320, h = 270, ball = sculpt(rabbit: false), rabbit = sculpt(rabbit: true)
    try save(path, w * all.count, h * 4) {
        for (r, bg) in [0xe3e8ee, 0xe9e4db, 0x2a2c34, 0xcfd8d3].enumerated() {
            for (c, x) in all.enumerated() {
                let q = NSRect(x: c * w, y: h * (3 - r), width: w, height: h)
                rgb(bg).setFill(); q.fill()
                snap(Skin.all[r].rabbit ? rabbit : ball, r, look: x.0, wink: x.1, size: CGSize(width: w, height: h)).draw(in: q)
            }
        }
    }
}

/// 说明图：毛球的十二种颜色，和菜单里一个顺序。
@MainActor func drawColors(to path: String) throws {
    let w = 260, h = 230, ball = sculpt(rabbit: false), all = Skin.order.filter { !Skin.all[$0].rabbit }, rows = (all.count + 5) / 6
    try save(path, w * 6, h * rows) {
        rgb(0xe6e8ea).setFill(); NSRect(x: 0, y: 0, width: w * 6, height: h * rows).fill()
        for (n, i) in all.enumerated() { snap(ball, i, size: CGSize(width: w, height: h)).draw(in: NSRect(x: n % 6 * w, y: h * (rows - 1 - n / 6), width: w, height: h)) }
    }
}

/// 说明图：毛从短到长，再是几种眼睛颜色。
@MainActor func drawLooks(to path: String) throws {
    let w = 260, h = 250, ball = sculpt(rabbit: false), s = Skin.all[0], m = s.pad(false, 2), W = s.size.width + m.left + m.right, H = s.size.height + m.top + m.bottom, k = min(Double(w) / W, Double(h) / H)
    let all: [(Int, Double, Int?)] = [(0, 0.3, nil), (0, 0.6, nil), (0, 1, nil), (0, 1.5, nil), (0, 2, nil), (0, 2.5, nil), (1, 1, 0xc98a2b), (3 + 6, 1, 0xf0c030), (3 + 1, 1, 0x3f8fe0), (3 + 2, 1, 0x4fb06a), (3 + 7, 1, 0x8b5fd6), (2, 1, 0xd8434a)]
    widen(ball.camera, false, s, 2)
    try save(path, w * 6, h * 2) {
        rgb(0xe6e8ea).setFill(); NSRect(x: 0, y: 0, width: w * 6, height: h * 2).fill()
        for (n, a) in all.enumerated() { snap(ball, a.0, fur: a.1, eye: a.2, size: CGSize(width: W * k, height: H * k)).draw(in: NSRect(x: Double(n % 6 * w) + (Double(w) - W * k) / 2, y: Double(h * (1 - n / 6)) + (Double(h) - H * k) / 2, width: W * k, height: H * k)) }
    }
}

/// 说明图：平时、被摸、打哈欠、睡着。
@MainActor func drawMoods(to path: String) throws {
    let w = 330, h = 290, ball = sculpt(rabbit: false), rabbit = sculpt(rabbit: true), all = [Mood(), Mood(pat: 1, side: [0.5, 0.5]), Mood(yawn: 1), Mood(doze: 1)]
    try save(path, w * 4, h * 2) {
        for (r, i) in [1, 3].enumerated() {
            let s = Skin.at(i), k = min(Double(w) / s.size.width, Double(h) / s.size.height) * (s.rabbit ? 0.94 : 0.9), W = s.size.width * k, H = s.size.height * k
            widen((s.rabbit ? rabbit : ball).camera, false, s)
            for (c, m) in all.enumerated() {
                rgb([0xe9e4db, 0xcfd8d3][r]).setFill(); NSRect(x: c * w, y: h * (1 - r), width: w, height: h).fill()
                let q = NSRect(x: Double(c * w) + (Double(w) - W) / 2, y: Double(h * (1 - r)) + (Double(h) - H) / 2, width: W, height: H)
                snap(s.rabbit ? rabbit : ball, i, mood: m, size: q.size).draw(in: q)
                let hearts = m.pat > 0 ? [Heart(id: 1, born: 9.1), Heart(id: 2, born: 9.6)] : []
                let air = ImageRenderer(content: HeartsView(hearts: hearts, rabbit: s.rabbit, now: 10, still: false).frame(width: s.size.width, height: s.size.height)); air.scale = k * 2
                air.nsImage?.draw(in: q)
                for n in 0..<3 where m.doze > 0 {
                    let i = Zee.image(0xffffff), p = Zee.pose(n, 10, 9, rabbit: s.rabbit, still: false), a = i.size.width * p.size * k, b = i.size.height * p.size * k
                    i.draw(in: NSRect(x: q.minX + p.x * k - a / 2, y: q.maxY - p.y * k - b / 2, width: a, height: b), from: .zero, operation: .sourceOver, fraction: p.show)
                }
            }
        }
    }
}

/// 说明图：打字的时候什么样，头四个样子一个一格。
@MainActor func drawTyping(to path: String) throws {
    let w = 420, h = 420, word = ["t", "a", "p", "s"], ball = sculpt(rabbit: false), rabbit = sculpt(rabbit: true)
    try save(path, w * 4, h) {
        for (i, bg) in [0xe3e8ee, 0xe9e4db, 0x2a2c34, 0xcfd8d3].enumerated() {
            let s = Skin.all[i], m = s.pad(true), W = s.size.width + m.left + m.right, H = s.size.height + m.top + m.bottom, k = min(Double(w) / W, Double(h) / H) * 0.94, d = s.rabbit ? rabbit : ball
            let q = NSRect(x: Double(i * w) + (Double(w) - W * k) / 2, y: (Double(h) - H * k) / 2, width: W * k, height: H * k)
            rgb(bg).setFill(); NSRect(x: i * w, y: 0, width: w, height: h).fill()
            Taps.log.withLock { $0 = .init() }
            let pops = word.enumerated().map { n, c in let t = 0.96 - Double(3 - n) * 0.19; Taps.tap(c, t); return Pop(id: n, key: c, text: c, skin: s, born: t - 0.10, color: 0xffffff, size: 0) }
            Taps.log.withLock { $0.last = 0 }   // 键盘早就摆好了
            widen(d.camera, true, s)
            snap(d, i, size: q.size).draw(in: q)
            let r = ImageRenderer(content: ZStack { ForEach(pops) { PopView(pop: $0, now: 1, still: false).position(x: m.left + $0.x, y: m.top + $0.y) } }.frame(width: W, height: H)); r.scale = k * 2
            r.nsImage?.draw(in: q)
        }
    }
}
