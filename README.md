# BB Ball

Mac 和 Windows 桌面上的一个毛团子：比拇指大一点，在原地滚来滚去，眼睛一直跟着鼠标。也能换成一只长毛兔，个头大一圈。

![三种颜色的毛球和一只长毛兔，依次是正着看、往左看、往右上看、眨左眼、眨右眼](docs/faces.png)

## 它会什么

- 眼珠跟着鼠标转，身子慢半拍跟着扭。
- 点鼠标左键它眨左眼，点右键眨右眼，点在哪个窗口上都算。
- 按住能拖走，位置会记住。
- 右键它，或者点菜单栏（Windows 是托盘）上的图标，能换样子：雾蓝、奶白、樱粉三种毛球，还有一只长毛兔。
- 右键「收起来」；想叫回来，在菜单栏或托盘里勾上「放在桌面上」，或者再打开一次应用。

它浮在所有窗口上面，不抢焦点，身子以外的空白处点得透。系统开了「减弱动态效果」（Windows 是关掉「动画效果」）它就不动。不联网，也不需要任何权限。

## Windows 上安装

到[下载页](https://github.com/hyt66666/bb_ball/releases/tag/windows)下 `BB-Ball-Windows.exe`，双击就能用，不用安装。要 64 位的 Windows 10 或 11。

没有买签名证书，第一次打开会被 SmartScreen 拦一下，点「更多信息 → 仍要运行」。想开机就在：按 Win + R，输入 `shell:startup`，把它的快捷方式放进去。

## Mac 上安装

要 macOS 14 以上（在 macOS 26 上开发和测试）和 Xcode 命令行工具（`xcode-select --install`）。

```bash
./build.sh
open ~/Applications/"BB Ball.app"
```

想开机就在：系统设置 → 通用 → 登录项，把它加进去。

## 代码

Mac 版是 Swift 写的：

- `Sources/Fuzz.swift`：长什么样。三万根毛、眼睛和嘴都是代码算出来的，没有图片和模型文件。加颜色就在 `Skin.all` 里加一行。`Sources/Rabbit.swift` 是长毛兔：头、身子、耳朵捏成什么形状，十来万根长毛怎么垂下来，哪里白哪里灰哪里黄。
- `Sources/Pet.swift`：摆在哪、怎么拖、怎么跟着鼠标。
- `Sources/Main.swift`：启动和菜单栏。
- `build.sh`：编译、画图标、打包、安装。

Windows 版在 `windows/`，用 Electron 和 Three.js 写，毛的长法、颜色、光和 Mac 版是同一套算法，改了一边另一边要跟着改：

- `puff.js`：长什么样，对应 `Fuzz.swift`；`rabbit.js` 是长毛兔，对应 `Rabbit.swift`。
- `main.js`：窗口、拖动、鼠标和托盘，对应 `Pet.swift`。
- `smoke.mjs`：走查，把程序跑起来真的动鼠标试一遍。
- 改完推到 `main`，GitHub 会在 Windows 上打包、走查，全过了才更新下载。本机调试：`cd windows && npm ci && npm start`。
