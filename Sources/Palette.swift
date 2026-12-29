// 挑字的颜色：用系统自带的调色盘，一边拖一边生效。Windows 版自己画了一个，在 windows/palette.html。

import AppKit

@MainActor
final class Palette: NSObject {
    static let shared = Palette()
    private var pick: ((Int) -> Void)?

    /// 开在它旁边，不挡着它。
    func open(_ color: Int, beside pet: NSRect, _ pick: @escaping (Int) -> Void) {
        let p = NSColorPanel.shared, s = (NSScreen.screens.first { $0.frame.contains(NSPoint(x: pet.midX, y: pet.midY)) } ?? NSScreen.main ?? NSScreen.screens[0]).visibleFrame
        self.pick = nil
        p.title = "字的颜色"; p.showsAlpha = false; p.isContinuous = true; p.hidesOnDeactivate = false; p.level = .floating
        p.color = rgb(color); p.setTarget(self); p.setAction(#selector(picked))
        let left = pet.minX - p.frame.width - 12, x = left > s.minX ? left : pet.maxX + 12
        p.setFrameOrigin(NSPoint(x: min(max(x, s.minX), s.maxX - p.frame.width), y: min(max(pet.minY, s.minY), s.maxY - p.frame.height)))
        self.pick = pick
        NSApp.activate(ignoringOtherApps: true); p.makeKeyAndOrderFront(nil)
    }
    @objc private func picked(_ p: NSColorPanel) {
        guard let c = p.color.usingColorSpace(.sRGB) else { return }
        pick?([c.redComponent, c.greenComponent, c.blueComponent].reduce(0) { $0 << 8 | Int((min(max($1, 0), 1) * 255).rounded()) })
    }
}
