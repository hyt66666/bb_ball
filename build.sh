#!/bin/bash
# 编译并装到 ~/Applications/BB Ball.app。想装到别处：./build.sh 目录
set -euo pipefail
cd "$(dirname "$0")"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
APP="$TMP/BB Ball.app"; BIN="$APP/Contents/MacOS/bb-ball"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
swiftc -parse-as-library -O -swift-version 5 -target "$(uname -m)-apple-macos14.0" Sources/*.swift -o "$BIN"
strip -S -x "$BIN"   # 去掉调试信息，里面有本机路径
cat > "$APP/Contents/Info.plist" <<'P'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>io.github.hyt66666.bb-ball</string>
  <key>CFBundleName</key><string>BB Ball</string>
  <key>CFBundleExecutable</key><string>bb-ball</string>
  <key>CFBundleIconFile</key><string>icon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>CFBundleDevelopmentRegion</key><string>zh_CN</string>
  <key>LSMinimumSystemVersion</key><string>14.0</string>
  <key>LSUIElement</key><true/>
  <key>NSHighResolutionCapable</key><true/>
  <key>SCNDisableLinearSpaceRendering</key><true/>
</dict></plist>
P
# 图标是它自己画的
"$BIN" --icon "$TMP/icon.png"
mkdir "$TMP/icon.iconset"
for s in 16 32 128 256 512; do
  sips -z $s $s "$TMP/icon.png" --out "$TMP/icon.iconset/icon_${s}x${s}.png" >/dev/null
  sips -z $((s * 2)) $((s * 2)) "$TMP/icon.png" --out "$TMP/icon.iconset/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$TMP/icon.iconset" -o "$APP/Contents/Resources/icon.icns"
# 有自己的签名证书（swift local-sign.swift 建的）就用它，重装后「输入监控」权限还在；没有就临时签一个
ID="BB Ball Local Signing"
security find-certificate -c "$ID" >/dev/null 2>&1 || ID=-
codesign --force --sign "$ID" "$APP"
DEST="${1:-$HOME/Applications}"
mkdir -p "$DEST"; rm -rf "$DEST/BB Ball.app"; cp -R "$APP" "$DEST/"
echo "装好了：$DEST/BB Ball.app"
