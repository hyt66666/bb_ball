// 刚按了哪个键（开了「跟着打字」才听）。只听不改，听到的只拿去画一下，不存、不写日志、不联网。
// 要系统的「输入监控」权限；在密码框里打字时系统不会告诉任何应用，它也就不知道。

import AppKit
import Carbon.HIToolbox

@MainActor
final class Keys {
    private var tap: CFMachPort?, loop: CFRunLoopSource?
    private let hit: (String, String) -> Void
    init(_ hit: @escaping (String, String) -> Void) { self.hit = hit }

    static var allowed: Bool { CGPreflightListenEventAccess() }
    /// 系统弹窗问一次；拒绝过就不再弹，只能去设置里勾。
    static func ask() { _ = CGRequestListenEventAccess() }
    static func settings() { NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_ListenEvent")!) }

    /// 没开始听、又有权限了，就开始听。
    func start() {
        guard tap == nil, Keys.allowed else { return }
        let me = Unmanaged.passUnretained(self).toOpaque()
        tap = CGEvent.tapCreate(tap: .cgSessionEventTap, place: .tailAppendEventTap, options: .listenOnly, eventsOfInterest: 1 << CGEventType.keyDown.rawValue, callback: { _, type, e, me in
            MainActor.assumeIsolated { Unmanaged<Keys>.fromOpaque(me!).takeUnretainedValue().heard(type, e) }
            return Unmanaged.passUnretained(e)
        }, userInfo: me)
        guard let tap else { return }
        loop = CFMachPortCreateRunLoopSource(nil, tap, 0)
        CFRunLoopAddSource(CFRunLoopGetMain(), loop, .commonModes)
    }
    func stop() {
        if let loop { CFRunLoopRemoveSource(CFRunLoopGetMain(), loop, .commonModes) }
        if let tap { CFMachPortInvalidate(tap) }
        tap = nil; loop = nil
    }

    private func heard(_ type: CGEventType, _ e: CGEvent) {
        if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput { if let tap { CGEvent.tapEnable(tap: tap, enable: true) }; return }
        guard type == .keyDown, e.getIntegerValueField(.keyboardEventAutorepeat) == 0, !IsSecureEventInputEnabled(), let n = NSEvent(cgEvent: e), let k = Keys.name(n) else { return }
        hit(k.key, k.text)
    }

    private static let special: [Int: (String, String)] = {
        var s: [Int: (String, String)] = [kVK_Return: ("enter", "⏎"), kVK_ANSI_KeypadEnter: ("enter", "⏎"), kVK_Tab: ("tab", "⇥"), kVK_Space: ("space", "␣"), kVK_Delete: ("back", "⌫"), kVK_Escape: ("esc", "Esc"), kVK_ForwardDelete: ("del", "Del"), kVK_LeftArrow: ("left", "←"), kVK_RightArrow: ("right", "→"), kVK_UpArrow: ("up", "↑"), kVK_DownArrow: ("down", "↓"), kVK_Home: ("home", "Home"), kVK_End: ("end", "End"), kVK_PageUp: ("pgup", "PgUp"), kVK_PageDown: ("pgdn", "PgDn")]
        for (i, k) in [kVK_F1, kVK_F2, kVK_F3, kVK_F4, kVK_F5, kVK_F6, kVK_F7, kVK_F8, kVK_F9, kVK_F10, kVK_F11, kVK_F12].enumerated() { s[k] = ("f\(i + 1)", "F\(i + 1)") }
        return s
    }()
    /// key 是哪个键，text 是要弹出来的字。
    static func name(_ e: NSEvent) -> (key: String, text: String)? {
        let f = e.modifierFlags, chord = f.contains(.command) || f.contains(.control), s = special[Int(e.keyCode)]
        let key = s?.0 ?? (e.characters(byApplyingModifiers: []) ?? "").lowercased()
        guard !key.isEmpty else { return nil }
        if chord { return (key, [(NSEvent.ModifierFlags.control, "⌃"), (.option, "⌥"), (.shift, "⇧"), (.command, "⌘")].filter { f.contains($0.0) }.map(\.1).joined() + (s?.1 ?? key.uppercased())) }
        let typed = (e.characters ?? "").filter { !$0.isWhitespace && $0.unicodeScalars.allSatisfy { $0.value >= 32 && !(0xf700...0xf8ff).contains($0.value) } }
        return (key, s?.1 ?? (typed.isEmpty ? key : typed))
    }
}
