// 桌面上那个毛团子怎么活着：摆在哪、怎么拖、怎么跟着鼠标。长什么样在 Fuzz.swift。

import AppKit
import ServiceManagement
import simd
import SwiftUI

@MainActor
final class Pet: NSObject, ObservableObject {
    static let shared = Pet()
    @AppStorage("petOn") var on = true { didSet { objectWillChange.send(); layout() } }
    @AppStorage("petSkin") var skin = 0 { didSet { objectWillChange.send(); fit(from: oldValue); if Skin.at(skin).rabbit { Comb.shared.close(); Palette.shared.close("眼睛的颜色") } } }

    @AppStorage("petType") var type = true { didSet { objectWillChange.send(); follow() } }
    /// 字的颜色，-1 是跟着毛色；大小是 Ink.sizes 里的第几个。
    @AppStorage("petColor") var color = 0xffffff { didSet { objectWillChange.send(); sample() } }
    @AppStorage("petSize") var size = 0 { didSet { objectWillChange.send(); sample() } }
    /// 毛长到原来的几倍；眼睛的颜色，-1 是原来的。只管毛球，兔子不变。
    @AppStorage("petFur") var fur = 1.0 { didSet { objectWillChange.send(); if (fur > 1) != (oldValue > 1) { refit(Skin.at(skin).pad(type, oldValue)) } } }
    @AppStorage("petEye") var eye = -1 { didSet { objectWillChange.send() } }
    /// 头顶上正飘着的字。
    @Published private(set) var pops: [Pop] = []
    /// 正冒着的爱心；从什么时候起没人理了，睡熟了没有。
    @Published private(set) var hearts: [Heart] = []
    @Published private(set) var asleep: Double?
    @Published private(set) var deep = false
    private var rub = Rub(), loved = 0.0
    private var count = 0, beat = 0, soon = false
    private lazy var keys = Keys { [unowned self] in typed($0, $1) }

    private var body: PetPanel?
    private var grab: NSPoint?

    func start() {
        guard body == nil else { return }
        let p = PetPanel(size: outer(.zero).size, view: PetHost(rootView: PetView().environmentObject(self)))
        body = p
        p.setFrame(outer(home()), display: false)
        layout()
        if type { if !Keys.allowed { Keys.ask() }; keys.start() }
        // 周围那圈空白要点得透，不挡后面的窗口：鼠标到了身上才接。顺便告诉它鼠标在哪个方向
        Timer.scheduledTimer(withTimeInterval: 0.05, repeats: true) { _ in MainActor.assumeIsolated { self.reach() } }
        // 点在别的窗口上和点在自己窗口上，系统分两处通知
        let clicks: NSEvent.EventTypeMask = [.leftMouseDown, .rightMouseDown]
        NSEvent.addGlobalMonitorForEvents(matching: clicks) { Wink.hit(right: $0.type == .rightMouseDown) }
        NSEvent.addLocalMonitorForEvents(matching: clicks) { Wink.hit(right: $0.type == .rightMouseDown); return $0 }
    }

    /// 身子那块的左下角在 o 时，整个窗口占哪；反过来，窗口在这时身子那块的左下角在哪。
    private func outer(_ o: NSPoint) -> NSRect { let m = Skin.at(skin).pad(type, fur), s = Skin.at(skin).size; return NSRect(x: o.x - m.left, y: o.y - m.bottom, width: s.width + m.left + m.right, height: s.height + m.top + m.bottom) }
    private var origin: NSPoint { let m = Skin.at(skin).pad(type, fur), f = body?.frame ?? .zero; return NSPoint(x: f.minX + m.left, y: f.minY + m.bottom) }

    /// 原来多留的是 m，现在变了：窗口跟着变，身子不挪。
    private func refit(_ m: NSEdgeInsets) { if let body { body.setFrame(outer(NSPoint(x: body.frame.minX + m.left, y: body.frame.minY + m.bottom)), display: true) } }

    /// 跟着打字：开着才听键盘。没权限就让系统问一次，点了允许它自己就接上。
    private func follow() {
        refit(Skin.at(skin).pad(!type, fur))
        pops = []
        if type { if !Keys.allowed { Keys.ask() }; keys.start() } else { keys.stop() }
    }
    private func typed(_ key: String, _ text: String) {
        guard on, type else { return }
        Taps.tap(key, Date().timeIntervalSinceReferenceDate); pop(key, text)
    }
    private func pop(_ key: String, _ text: String) {
        let t = Date().timeIntervalSinceReferenceDate; count += 1
        let new = Pop(id: count, key: key, text: text, skin: Skin.at(skin), born: t, color: color < 0 ? nil : color, size: size)
        pops = pops.filter { !new.bumps($0) } + [new]
        DispatchQueue.main.asyncAfter(deadline: .now() + Pop.life + 0.05) { [id = count] in self.pops.removeAll { $0.id == id } }
    }

    /// 在挑颜色、大小：蹦一个看看。拖着的时候一直在变，隔一会儿才蹦一个。
    private func sample() {
        guard on, type, !soon else { return }
        soon = true
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.12) { self.soon = false; self.pop("h", "A") }
    }
    func mix() { Palette.shared.open("字的颜色", color < 0 ? Skin.at(skin).pop : color, beside: body?.frame ?? .zero) { [unowned self] in color = $0 } }
    func mixEye() { Palette.shared.open("眼睛的颜色", eye < 0 ? 0xa9683f : eye, beside: body?.frame ?? .zero) { [unowned self] in eye = $0 } }
    func comb() { Comb.shared.open(self, beside: body?.frame ?? .zero) }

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
        let m = a.pad(type, fur)
        p.setFrame(outer(NSPoint(x: p.frame.minX + m.left + a.body.x - b.body.x, y: p.frame.minY + m.bottom)), display: true)
        drop()
    }

    private func reach() {
        beat += 1; if type, beat % 40 == 0 { keys.start() }   // 权限可能是刚给的
        guard let body, body.isVisible else { return }
        let m = NSEvent.mouseLocation, b = Skin.at(skin).body, o = origin, c = NSPoint(x: o.x + b.x, y: o.y + b.y)
        Gaze.look(m.x - c.x, m.y - c.y); care(SIMD2(m.x - c.x, m.y - c.y) / b.r)
        guard grab == nil else { return }
        let on = hypot(m.x - c.x, m.y - c.y) < b.r * (Skin.at(skin).rabbit ? 1 : 1 + (fur - 1) * 0.14)
        if body.ignoresMouseEvents == on { body.ignoresMouseEvents = !on }
    }

    /// 在身上来回蹭就是摸它；好一会儿没人动鼠标键盘，它就睡。p 是鼠标离身子中间几个半径。
    private func care(_ p: SIMD2<Double>) {
        let t = Date().timeIntervalSinceReferenceDate, nap = Care.idle >= Care.wait
        rub.move(p, held: grab != nil || NSEvent.pressedMouseButtons != 0, t)
        let head = Skin.at(skin).rabbit ? SIMD2(rub.hand.x * 1.6 + 0.55, rub.hand.y) : rub.hand   // 兔子按离头多远算手在哪边
        Care.at.withLock { [on = rub.on] in $0 = .init(pat: on, side: on ? simd_clamp(head, SIMD2(-1, -1), SIMD2(1, 1)) : .zero, nap: nap) }
        if nap != (asleep != nil) { asleep = nap ? t : nil }
        let sound = asleep.map { t - $0 > 6 } ?? false; if sound != deep { deep = sound }
        guard rub.on, t - loved > 0.55 else { return }
        loved = t; count += 1; hearts.append(Heart(id: count, born: t + 0.1))
        DispatchQueue.main.asyncAfter(deadline: .now() + Heart.life + 0.15) { [id = count] in self.hearts.removeAll { $0.id == id } }
    }

    func drag() {
        guard let body else { return }
        let m = NSEvent.mouseLocation
        if let g = grab { body.setFrameOrigin(NSPoint(x: m.x - g.x, y: m.y - g.y)) } else { grab = NSPoint(x: m.x - body.frame.minX, y: m.y - body.frame.minY) }
    }

    func drop() {
        grab = nil
        guard body != nil else { return }
        let o = origin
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
        let s = Skin.at(pet.skin), m = s.pad(pet.type, pet.fur)
        PuffView(now: .init(skin: pet.skin, still: still, deep: pet.deep, type: pet.type, fur: pet.fur, eye: pet.eye < 0 ? nil : pet.eye)).frame(width: s.size.width + m.left + m.right, height: s.size.height + m.top + m.bottom)
            .overlay(alignment: .topLeading) {
                if !pet.pops.isEmpty {
                    TimelineView(.animation(minimumInterval: 1 / 30)) { c in
                        ZStack { ForEach(pet.pops) { PopView(pop: $0, now: c.date.timeIntervalSinceReferenceDate, still: still).position(x: m.left + $0.x, y: m.top + $0.y) } }
                    }.allowsHitTesting(false).accessibilityHidden(true)
                }
            }
            .overlay(alignment: .topLeading) {
                if !pet.hearts.isEmpty {
                    TimelineView(.animation(minimumInterval: 1 / 30)) { c in
                        HeartsView(hearts: pet.hearts, rabbit: s.rabbit, now: c.date.timeIntervalSinceReferenceDate, still: still).frame(width: s.size.width, height: s.size.height).offset(x: m.left, y: m.top)
                    }.allowsHitTesting(false).accessibilityHidden(true)
                }
            }
            .overlay(alignment: .topLeading) {
                if let t = pet.asleep {
                    ZeeView(since: t, rabbit: s.rabbit, ink: pet.color < 0 ? s.pop : pet.color, still: still).frame(width: s.size.width, height: s.size.height).offset(x: m.left, y: m.top).allowsHitTesting(false).accessibilityHidden(true)
                }
            }
            .contentShape(Rectangle().inset(by: 8))
            .gesture(DragGesture(minimumDistance: 4).onChanged { _ in pet.drag() }.onEnded { _ in pet.drop() })
            .contextMenu {
                SkinPicker(pet: pet)
                TypeSwitch(pet: pet)
                BootSwitch(pet: pet)
                Button("收起来") { pet.on = false }
                Divider()
                Button("退出") { NSApp.terminate(nil) }
            }
            .accessibilityLabel("BB Ball")
    }
}

struct TypeSwitch: View {
    @ObservedObject var pet: Pet
    var body: some View {
        Toggle("跟着打字", isOn: Binding(get: { pet.type }, set: { pet.type = $0 }))
        if pet.type, !Keys.allowed { Button("还差一步：允许它看键盘…") { Keys.settings() } }
        Menu("字的颜色") {
            Toggle("跟着毛色", isOn: Binding(get: { pet.color < 0 }, set: { _ in pet.color = -1 }))
            Button("调色盘…") { pet.mix() }
        }
        Picker("字的大小", selection: Binding(get: { pet.size }, set: { pet.size = $0 })) { ForEach(Ink.sizes.indices, id: \.self) { Text(Ink.sizes[$0].name).tag($0) } }
    }
}

/// 开机自己启动：记在系统的「登录项」里，不在自己的设置里。
struct BootSwitch: View {
    @ObservedObject var pet: Pet
    var body: some View {
        Toggle("开机自己启动", isOn: Binding(get: { SMAppService.mainApp.status == .enabled }, set: { on in
            do { on ? try SMAppService.mainApp.register() : try SMAppService.mainApp.unregister() } catch { NSLog("开机启动没改成：%@", error.localizedDescription) }
            if on, SMAppService.mainApp.status != .enabled { SMAppService.openSystemSettingsLoginItems() }   // 以前在系统设置里关过，得在那儿打开
            pet.objectWillChange.send()
        }))
    }
}

struct SkinPicker: View {
    @ObservedObject var pet: Pet
    var body: some View {
        Picker("换样子", selection: Binding(get: { pet.skin }, set: { pet.skin = $0 })) { ForEach(Skin.order, id: \.self) { Text(Skin.all[$0].name).tag($0) } }
        if !Skin.at(pet.skin).rabbit {
            Button("毛的长度…") { pet.comb() }
            Menu("眼睛的颜色") {
                Toggle("原来的颜色", isOn: Binding(get: { pet.eye < 0 }, set: { _ in pet.eye = -1 }))
                Button("调色盘…") { pet.mixEye() }
            }
        }
    }
}
