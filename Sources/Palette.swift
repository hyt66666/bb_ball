// 挑颜色、调毛长的小窗口，一边拖一边生效。颜色用系统自带的调色盘。Windows 版自己画了，在 windows/palette.html、comb.html。

import AppKit
import SwiftUI

/// 开在它旁边，不挡着它。
@MainActor private func show(_ p: NSPanel, beside pet: NSRect) {
    let s = (NSScreen.screens.first { $0.frame.contains(NSPoint(x: pet.midX, y: pet.midY)) } ?? NSScreen.main ?? NSScreen.screens[0]).visibleFrame
    let left = pet.minX - p.frame.width - 30, x = left > s.minX ? left : pet.maxX + 30
    p.hidesOnDeactivate = false; p.level = .floating
    p.setFrameOrigin(NSPoint(x: min(max(x, s.minX), s.maxX - p.frame.width), y: min(max(pet.minY, s.minY), s.maxY - p.frame.height)))
    NSApp.activate(ignoringOtherApps: true); p.makeKeyAndOrderFront(nil)
}

@MainActor
final class Palette: NSObject {
    static let shared = Palette()
    private var pick: ((Int) -> Void)?

    func open(_ title: String, _ color: Int, beside pet: NSRect, _ pick: @escaping (Int) -> Void) {
        let p = NSColorPanel.shared
        self.pick = nil   // 先摆成现在的颜色，这一下不算挑
        p.title = title; p.showsAlpha = false; p.isContinuous = true
        p.color = rgb(color); p.setTarget(self); p.setAction(#selector(picked))
        self.pick = pick; show(p, beside: pet)
    }
    /// 正在挑的是它，就关掉。
    func close(_ title: String) { if pick != nil, NSColorPanel.shared.title == title { pick = nil; NSColorPanel.shared.close() } }
    @objc private func picked(_ p: NSColorPanel) {
        guard let c = p.color.usingColorSpace(.sRGB) else { return }
        pick?([c.redComponent, c.greenComponent, c.blueComponent].reduce(0) { $0 << 8 | Int((min(max($1, 0), 1) * 255).rounded()) })
    }
}

/// 毛的长度：一根滑杆。
@MainActor
final class Comb {
    static let shared = Comb()
    private var panel: NSPanel?

    func open(_ pet: Pet, beside at: NSRect) {
        let p = panel ?? NSPanel(contentRect: .zero, styleMask: [.titled, .closable, .nonactivatingPanel], backing: .buffered, defer: false)
        if panel == nil { panel = p; p.title = "毛的长度"; p.isReleasedWhenClosed = false; let v = PetHost(rootView: CombView(pet: pet)); p.contentView = v; p.setContentSize(v.fittingSize) }
        show(p, beside: at)
    }
    func close() { panel?.close() }
}
private struct CombView: View {
    @ObservedObject var pet: Pet
    var body: some View {
        VStack(spacing: 10) {
            HStack { Text("短"); Slider(value: Binding(get: { pet.fur }, set: { pet.fur = $0 }), in: Skin.furs).accessibilityLabel("毛的长度"); Text("长") }
            Button("恢复原样") { pet.fur = 1 }.disabled(pet.fur == 1)
        }.padding(16).frame(width: 260)
    }
}
