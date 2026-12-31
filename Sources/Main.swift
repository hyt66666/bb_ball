import AppKit
import SwiftUI

@main
enum Main {
    @MainActor static func main() {
        let args = Array(CommandLine.arguments.dropFirst())
        let draw: [String: @MainActor (String) throws -> Void] = ["--icon": drawIcon, "--faces": drawFaces, "--colors": drawColors, "--looks": drawLooks, "--typing": drawTyping, "--moods": drawMoods]
        if args.count == 2, let f = draw[args[0]] {   // 打包时画图标、说明图，画完就走
            do { try f(args[1]); exit(0) } catch { print(error); exit(1) }
        }
        BallApp.main()
    }
}

@MainActor
final class Life: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ n: Notification) { Pet.shared.start() }
    /// 收起来以后再打开一次，就是要它出来。
    func applicationShouldHandleReopen(_ a: NSApplication, hasVisibleWindows: Bool) -> Bool { Pet.shared.on = true; return false }
}

/// 没有主窗口，也不进程序坞，菜单栏上一个小爪印管着它。
struct BallApp: App {
    @NSApplicationDelegateAdaptor(Life.self) private var life
    @ObservedObject private var pet = Pet.shared

    var body: some Scene {
        MenuBarExtra("BB Ball", systemImage: "pawprint.fill") {
            Toggle("放在桌面上", isOn: Binding(get: { pet.on }, set: { pet.on = $0 }))
            SkinPicker(pet: pet)
            TypeSwitch(pet: pet)
            BootSwitch(pet: pet)
            Divider()
            Button("退出") { NSApp.terminate(nil) }
        }
    }
}
