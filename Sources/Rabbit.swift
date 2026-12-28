// 长毛兔：灰棕长毛、白鼻梁、粉鼻子，一只耳朵支棱着、一只耷拉着，耳朵边挂着长穗子。毛和光跟毛球是同一套，见 Fuzz.swift。

import SceneKit

enum Rabbit {
    static let eyeAt = (yaw: Float(29), pitch: Float(4)), scale = 0.86, x = 0.12
    static let eye = [Fur.dir(-29, 4), Fur.dir(29, 4)]
    /// 嘴巴那一坨：左右两瓣、下巴、鼻梁。圆心、半径。
    static let snout: [(V3, V3)] = [([-0.135, -0.33, 0.92], [0.235, 0.19, 0.24]), ([0.135, -0.33, 0.92], [0.235, 0.19, 0.24]), ([0, -0.49, 0.86], [0.17, 0.12, 0.17]), ([0, -0.10, 0.90], [0.20, 0.27, 0.15])]
    /// 耳朵中线的三个点。
    static let ears: [[V3]] = [[[-0.40, 0.80, 0.14], [-0.90, 1.30, 0.10], [-1.24, 0.92, 0.30]], [[0.30, 0.86, 0.06], [0.54, 1.72, 0.02], [1.04, 1.52, 0.22]]]

    /// 白鼻梁在这个高度（度）有多宽。
    static func blaze(_ p: Float) -> Float {
        let w: [(Float, Float)] = [(90, -20), (46, -8), (32, 7), (14, 17), (2, 23), (-12, 34), (-30, 36), (-90, 30)]
        for (a, b) in zip(w, w.dropFirst()) where p >= b.0 { return a.1 + (b.1 - a.1) * (a.0 - p) / (a.0 - b.0) }
        return 30
    }

    /// 耳朵上的一点：t 从根到尖，s 从一边到另一边，两边往前卷。
    static func ear(_ e: [V3], _ t: Float, _ s: Float) -> (p: V3, along: V3, side: V3, front: V3) {
        let k = 1 - t, a = e[0] * (k * k), b = e[1] * (2 * t * k), c = e[2] * (t * t)
        let along = normalize((e[1] - e[0]) * k + (e[2] - e[1]) * t), side = normalize(cross(along, V3(0, 0, 1))), front = normalize(cross(side, along))
        let w = 0.25 * pow(max(0, sin(Float.pi * pow(0.16 + 0.84 * t, 0.85))), 0.8)
        return (a + b + c + side * (s * w) + front * (s * s * w * 0.75), along, side, front)
    }

    /// 耳朵里面那层深色的皮。
    static func skin(_ e: [V3]) -> SCNGeometry {
        var v: [SCNVector3] = [], n: [SCNVector3] = [], ix: [Int32] = []
        for j in 0...20 { for i in 0...10 { let s = Float(i) / 5 - 1, x = ear(e, Float(j) / 20, s); v.append(SCNVector3(x.p)); n.append(SCNVector3(normalize(x.front - x.side * (s * 0.8)))) } }
        for j in 0..<20 { for i in 0..<10 { let q = Int32(j * 11 + i); ix += [q, q + 1, q + 11, q + 1, q + 12, q + 11] } }
        return SCNGeometry(sources: [SCNGeometrySource(vertices: v), SCNGeometrySource(normals: n)], elements: [SCNGeometryElement(indices: ix, primitiveType: .triangles)])
    }

    static func grow() -> SCNGeometry {
        var r = Dice(), coat = Fur.Coat(seg: 4)
        func wild(_ k: Float) -> V3 { let x = r.roll() - 0.5, y = r.roll() - 0.5, z = r.roll() - 0.5; return V3(x, y, z) * k }
        let up = V3(0, 1, 0), face = Fur.dir(0, -8), count = 56_000, tufts = 520
        let tuft = (0..<tufts).map { i in (at: Fur.on(i, tufts), lean: wild(0.7), long: 0.75 + r.roll() * 0.5) }
        for i in 0..<count {
            let n = normalize(Fur.on(i, count) + wild(0.03)), yaw = atan2(n.x, n.z) * 180 / .pi, pitch = asin(n.y) * 180 / .pi
            var best = 0, near: Float = -2
            let c = Int((1 - n.y) / 2 * Float(tufts))
            for k in max(0, c - 52)..<min(tufts, c + 52) { let d = dot(tuft[k].at, n); if d > near { near = d; best = k } }
            let t = tuft[best], out = normalize(n - face * dot(n, face))
            // 脸上是短绒，越往外越长；头顶那撮最长，乱着往上翘
            let plain = 1 - simd_smoothstep(20, 46, hypot(yaw * 0.95, (pitch + 8) * 0.9)), crest = simd_smoothstep(46, 70, pitch), chest = 1 - simd_smoothstep(-56, -34, pitch)
            let side = simd_smoothstep(24, 60, abs(yaw)) * (1 - crest), loose = 1 - plain
            var trim: Float = 1, socket: Float = 0
            for e in eye { let d = acos(min(1, dot(n, e))); trim = min(trim, simd_smoothstep(0.13, 0.24, d) * 0.85 + 0.15); socket = max(socket, 1 - simd_smoothstep(0.10, 0.25, d)) }
            let mane = 0.44 * loose * (1 - chest * 0.45) * (1 - side * 0.30 * (1 - simd_smoothstep(-60, -20, pitch)))
            var len = mane + 0.125 * plain + crest * 0.24
            len *= (plain > 0.9 ? 1 : t.long) * (0.75 + 0.5 * r.roll()) * trim
            let root = n * 0.985
            var way = n * (1 - 0.45 * loose) + out * (0.35 + 0.55 * loose)
            way += t.lean * (0.25 + 0.75 * loose + crest * 1.1); way += wild(0.35)
            way += V3(sin(n.x * 9 + n.z * 5) * crest * 0.9, crest * 0.5, crest * 0.25)
            var tip = root + normalize(way) * len
            tip.y -= len * loose * (0.42 + side * 0.55 - crest * 0.25)
            // 每根毛要么白要么灰，交界的地方两种掺着长
            let edge = abs(yaw) - blaze(pitch), white = max(1 - simd_smoothstep(-5, 5, edge), chest), warm = 0.55 * (1 - simd_smoothstep(4, 15, edge)) * simd_smoothstep(-12, 6, pitch)
            let kind = r.roll() < white ? 0 : r.roll() < warm ? 3 : 1
            coat.hair(root, n, tip, wide: 0.0068 + r.roll() * 0.0052, tone: r.roll() * 0.55 + t.long * 0.4 - 0.1, pink: -socket, loose: trim * (0.2 + 0.8 * loose), kind: kind)
        }
        // 嘴巴上的短绒，正中间给鼻子和嘴让开
        for i in 0..<9000 {
            let (c, q) = snout[i % 4], n = normalize(Fur.on(i / 4, 2250) + wild(0.05)), root = n * q + c, lit = normalize(n / q)
            if n.z < -0.3 { continue }
            let clear = root.z > 0.95 ? 0.35 + 0.65 * simd_smoothstep(0.6, 1.3, hypot(root.x / 0.15, (root.y + 0.30) / 0.13)) : 1
            let way = normalize(lit - up * 0.35 + V3(root.x * 2, 0, 0) + wild(0.6)), len = 0.080 * (0.7 + r.roll() * 0.6) * clear
            coat.hair(root, lit, root + way * len, wide: 0.0080 + r.roll() * 0.0045, tone: r.roll(), loose: 0.1)
        }
        // 胡子
        for i in 0..<10 {
            let s: Float = i % 2 == 1 ? 1 : -1, k = Float(i / 2), root = V3(s * 0.27, -0.30 - k * 0.025, 1.06), tip = root + V3(s * (0.50 + r.roll() * 0.18), 0.10 - k * 0.075, 0.12)
            coat.hair(root, normalize(V3(s, 0.3, 0.2)), tip, wide: 0.0055, tone: 0.9, loose: 0.5, lit: V3(0, 0.6, 0.8))
        }
        // 耳朵：边上一圈长穗子顺着往下挂，背面盖一层
        for e in ears { for i in 0..<5200 {
            let rim = i % 3 > 0, t = rim ? pow(r.roll(), 0.8) : r.roll()
            let s = rim ? (r.roll() < 0.5 ? -1 : 1) * (0.90 + r.roll() * 0.14) : r.roll() * 2 - 1
            let x = ear(e, t, s), lock = sin(floor(t * 22 + r.roll() * 0.8) * 12.9 + (s < 0 ? -3 : 3)) * 0.5
            let n = normalize(x.side * (s * 0.8) + x.front * (rim ? -0.25 : -0.8) + x.along * 0.45)
            let len = (rim ? 0.22 + 0.34 * t : 0.20) * (0.45 + 0.95 * r.roll()) * (1 + lock * 0.5)
            var tip = x.p + normalize(n + x.along * (0.5 + lock * 0.5) + wild(0.9)) * len
            tip.y -= len * (0.45 + 0.5 * t)
            coat.hair(x.p - x.front * 0.012, n, tip, wide: 0.0065 + r.roll() * 0.0050, tone: r.roll(), kind: r.roll() < 0.07 ? 3 : 1, lit: normalize(V3(x.p.x * 0.45, 0.45, 0.75)))
        } }
        return coat.mesh()
    }
}
