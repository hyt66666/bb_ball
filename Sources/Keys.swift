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
    /// 键在键盘上的哪个位置：按键码认，跟输入法、键盘布局、按没按 Shift 都没关系。小键盘区的数字按到上面那排数字上。
    static let place: [Int: String] = {
        var s: [Int: String] = [kVK_ISO_Section: "`", kVK_ANSI_KeypadDecimal: ".", kVK_ANSI_KeypadMultiply: "8", kVK_ANSI_KeypadPlus: "=", kVK_ANSI_KeypadEquals: "=", kVK_ANSI_KeypadMinus: "-", kVK_ANSI_KeypadDivide: "/", kVK_ANSI_KeypadClear: "back"]
        for (codes, names) in [
            ([kVK_ANSI_Grave, kVK_ANSI_1, kVK_ANSI_2, kVK_ANSI_3, kVK_ANSI_4, kVK_ANSI_5, kVK_ANSI_6, kVK_ANSI_7, kVK_ANSI_8, kVK_ANSI_9, kVK_ANSI_0, kVK_ANSI_Minus, kVK_ANSI_Equal], "`1234567890-="),
            ([kVK_ANSI_Q, kVK_ANSI_W, kVK_ANSI_E, kVK_ANSI_R, kVK_ANSI_T, kVK_ANSI_Y, kVK_ANSI_U, kVK_ANSI_I, kVK_ANSI_O, kVK_ANSI_P, kVK_ANSI_LeftBracket, kVK_ANSI_RightBracket, kVK_ANSI_Backslash], "qwertyuiop[]\\"),
            ([kVK_ANSI_A, kVK_ANSI_S, kVK_ANSI_D, kVK_ANSI_F, kVK_ANSI_G, kVK_ANSI_H, kVK_ANSI_J, kVK_ANSI_K, kVK_ANSI_L, kVK_ANSI_Semicolon, kVK_ANSI_Quote], "asdfghjkl;'"),
            ([kVK_ANSI_Z, kVK_ANSI_X, kVK_ANSI_C, kVK_ANSI_V, kVK_ANSI_B, kVK_ANSI_N, kVK_ANSI_M, kVK_ANSI_Comma, kVK_ANSI_Period, kVK_ANSI_Slash], "zxcvbnm,./"),
            ([kVK_ANSI_Keypad0, kVK_ANSI_Keypad1, kVK_ANSI_Keypad2, kVK_ANSI_Keypad3, kVK_ANSI_Keypad4, kVK_ANSI_Keypad5, kVK_ANSI_Keypad6, kVK_ANSI_Keypad7, kVK_ANSI_Keypad8, kVK_ANSI_Keypad9], "0123456789"),
        ] { for (c, n) in zip(codes, names) { s[c] = String(n) } }
        return s
    }()
    /// key 是键盘上哪个位置的键，text 是要弹出来的字。
    static func name(_ e: NSEvent) -> (key: String, text: String)? {
        let f = e.modifierFlags, chord = f.contains(.command) || f.contains(.control), s = special[Int(e.keyCode)]
        let char = (e.characters(byApplyingModifiers: []) ?? "").lowercased(), key = s?.0 ?? place[Int(e.keyCode)] ?? char
        guard !key.isEmpty else { return nil }
        if chord { return (key, [(NSEvent.ModifierFlags.control, "⌃"), (.option, "⌥"), (.shift, "⇧"), (.command, "⌘")].filter { f.contains($0.0) }.map(\.1).joined() + (s?.1 ?? (char.isEmpty ? key : char).uppercased())) }
        let typed = (e.characters ?? "").filter { !$0.isWhitespace && $0.unicodeScalars.allSatisfy { $0.value >= 32 && !(0xf700...0xf8ff).contains($0.value) } }
        return (key, s?.1 ?? (typed.isEmpty ? (char.isEmpty ? key : char) : typed))
    }
}
