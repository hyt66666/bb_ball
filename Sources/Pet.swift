// 桌面上那个毛团子怎么活着：摆在哪、怎么拖、怎么跟着鼠标。长什么样在 Fuzz.swift。

import AppKit
import SwiftUI

@MainActor
final class Pet: NSObject, ObservableObject {
    static let shared = Pet()
    @AppStorage("petOn") var on = true { didSet { objectWillChange.send(); layout() } }
    @AppStorage("petSkin") var skin = 0 { didSet { objectWillChange.send(); fit(from: oldValue) } }

    private var body: PetPanel?
    private var grab: NSPoint?

    func start() {
        guard body == nil else { return }
        let p = PetPanel(size: Skin.at(skin).size, view: PetHost(rootView: PetView().environmentObject(self)))
        body = p
        p.setFrameOrigin(home())
        layout()
        // 周围那圈空白要点得透，不挡后面的窗口：鼠标到了身上才接。顺便告诉它鼠标在哪个方向
        Timer.scheduledTimer(withTimeInterval: 0.05, repeats: true) { _ in MainActor.assumeIsolated { self.reach() } }
        // 点在别的窗口上和点在自己窗口上，系统分两处通知
        let clicks: NSEvent.EventTypeMask = [.leftMouseDown, .rightMouseDown]
        NSEvent.addGlobalMonitorForEvents(matching: clicks) { Wink.hit(right: $0.type == .rightMouseDown) }
        NSEvent.addLocalMonitorForEvents(matching: clicks) { Wink.hit(right: $0.type == .rightMouseDown); return $0 }
    }

    private func layout() { on ? body?.orderFrontRegardless() : body?.orderOut(nil) }

    /// 上次放在哪就还在哪；没放过，或者那块屏幕拔了，就待在右下角。
    private func home() -> NSPoint {
        let d = UserDefaults.standard, size = Skin.at(skin).size
        let saved = NSRect(x: d.double(forKey: "petX"), y: d.double(forKey: "petY"), width: size.width, height: size.height)
        if d.object(forKey: "petX") != nil, NSScreen.screens.contains(where: { $0.visibleFrame.intersects(saved) }) { return saved.origin }
        let s = (NSScreen.main ?? NSScreen.screens[0]).visibleFrame
        return NSPoint(x: s.maxX - size.width - 56, y: s.minY + 34)
    }

    /// 兔子比毛球大一圈：换样子时窗口跟着变，身子还在原地，底边不动。
    private func fit(from old: Int) {
        let a = Skin.at(old), b = Skin.at(skin)
        guard let p = body, a.size != b.size else { return }
        p.setFrame(NSRect(origin: NSPoint(x: p.frame.minX + a.body.x - b.body.x, y: p.frame.minY), size: b.size), display: true)
        drop()
    }

    private func reach() {
        guard let body, body.isVisible else { return }
        let m = NSEvent.mouseLocation, b = Skin.at(skin).body, c = NSPoint(x: body.frame.minX + b.x, y: body.frame.minY + b.y)
        Gaze.look(m.x - c.x, m.y - c.y)
        guard grab == nil else { return }
        let on = hypot(m.x - c.x, m.y - c.y) < b.r
        if body.ignoresMouseEvents == on { body.ignoresMouseEvents = !on }
    }

    func drag() {
        guard let body else { return }
        let m = NSEvent.mouseLocation
        if let g = grab { body.setFrameOrigin(NSPoint(x: m.x - g.x, y: m.y - g.y)) } else { grab = NSPoint(x: m.x - body.frame.minX, y: m.y - body.frame.minY) }
    }

    func drop() {
        grab = nil
        guard let o = body?.frame.origin else { return }
        UserDefaults.standard.set(o.x, forKey: "petX")
        UserDefaults.standard.set(o.y, forKey: "petY")
    }
}

/// 浮在所有窗口上面、每个桌面都在，点它不会把正在用的窗口挤到后面。
final class PetPanel: NSPanel {
    override var canBecomeKey: Bool { false }

    init(size: NSSize, view: NSView) {
        super.init(contentRect: NSRect(origin: .zero, size: size), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        contentView = view
        isOpaque = false
        backgroundColor = .clear
        hasShadow = false
        level = .floating
        hidesOnDeactivate = false
        isReleasedWhenClosed = false
        collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
    }
}

/// 宠物从不到前台，系统默认会吞掉后台窗口的第一下点击，那就永远点不动、拖不动。
final class PetHost<V: View>: NSHostingView<V> {
    override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
}

struct PetView: View {
    @EnvironmentObject var pet: Pet
    @Environment(\.accessibilityReduceMotion) private var still

    var body: some View {
        PuffView(now: .init(skin: pet.skin, still: still)).frame(width: Skin.at(pet.skin).size.width, height: Skin.at(pet.skin).size.height)
            .contentShape(Rectangle().inset(by: 8))
            .gesture(DragGesture(minimumDistance: 4).onChanged { _ in pet.drag() }.onEnded { _ in pet.drop() })
            .contextMenu {
                SkinPicker(pet: pet)
                Button("收起来") { pet.on = false }
                Divider()
                Button("退出") { NSApp.terminate(nil) }
            }
            .accessibilityLabel("BB Ball")
    }
}

struct SkinPicker: View {
    @ObservedObject var pet: Pet
    var body: some View {
        Picker("换样子", selection: Binding(get: { pet.skin }, set: { pet.skin = $0 })) { ForEach(Skin.all.indices, id: \.self) { Text(Skin.all[$0].name).tag($0) } }
    }
}
