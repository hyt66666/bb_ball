// Windows 版的外壳：一个透明、置顶、不抢焦点的小窗口，加一个托盘图标。长什么样在 puff.js。
// 行为和 Mac 版 Sources/Pet.swift 一样：眼睛跟着鼠标，点左右键眨眼，能拖，能换样子。

const {app, BrowserWindow, Menu, Tray, ipcMain, nativeImage, screen} = require('electron')
const fs = require('fs'), path = require('path')

const names = ['雾蓝', '奶白', '樱粉', '长毛兔']                   // 和 puff.js 里的 skins 对着
// 窗口多大，身子的圆心（从左上角量）和半径；兔子比毛球大一圈
const BALL = {w: 124, h: 112, x: 53, y: 60, r: 44}, RABBIT = {w: 256, h: 216, x: 118, y: 118, r: 84}, shape = (skin = saved.skin) => skin === 3 ? RABBIT : BALL
const file = path.join(app.getPath('userData'), 'settings.json')
let saved = {on: true, skin: 0}, win, tray, grab, solid = false, last = '', at = {x: 0, y: 0}
const winked = [0, 0]

function load() {
  try {
    const s = JSON.parse(fs.readFileSync(file, 'utf8'))
    saved = {on: s.on !== false, skin: names[s.skin] ? s.skin : 0, ...(Number.isFinite(s.x) && Number.isFinite(s.y) ? {x: s.x, y: s.y} : {})}
  } catch {}   // 第一次开，或者文件坏了，就用默认的
}
function save(s) {
  Object.assign(saved, s)
  try { fs.writeFileSync(file, JSON.stringify(saved)) } catch (e) { console.error('没存上：', e.message) }
}

/// 上次放在哪就还在哪；没放过，或者那块屏幕拔了，就待在右下角。
function home() {
  const {w, h} = shape(), inside = ({workArea: a}) => saved.x < a.x + a.width && saved.x + w > a.x && saved.y < a.y + a.height && saved.y + h > a.y
  if (saved.x !== undefined && screen.getAllDisplays().some(inside)) return {x: saved.x, y: saved.y}
  const a = screen.getPrimaryDisplay().workArea
  return {x: a.x + a.width - w - 56, y: a.y + a.height - h - 34}
}
// 每次都连大小一起给：缩放不是 100% 的屏幕上只改位置，窗口会越拖越大
function move(p) { at = {x: Math.round(p.x), y: Math.round(p.y)}; win.setBounds({...at, width: shape().w, height: shape().h}) }

/// 鼠标键有没有按下，点在哪个窗口上都算。Windows 上直接问系统，不装钩子。
const pressed = process.platform !== 'win32' ? () => [false, false] : (() => {
  const user32 = require('koffi').load('user32.dll')
  const key = user32.func('short __stdcall GetAsyncKeyState(int)'), metric = user32.func('int __stdcall GetSystemMetrics(int)')
  // 最低位是「上次问过之后按过」，点得再快也不会漏；左右键对调过的（SM_SWAPBUTTON）换回来
  return () => { const [l, r] = [key(1) !== 0, key(2) !== 0]; return metric(23) ? [r, l] : [l, r] }
})()
let held = [false, false]

function tick() {
  if (!saved.on) return
  const m = screen.getCursorScreenPoint(), t = Date.now()
  if (grab) move({x: m.x - grab.x, y: m.y - grab.y})
  const b = shape(), x = m.x - at.x - b.x, y = at.y + b.y - m.y, far = Math.hypot(x, y)
  // 周围那圈空白要点得透，不挡后面的窗口：鼠标到了身上才接
  const on = !!grab || far < b.r
  if (on !== solid) { solid = on; win.setIgnoreMouseEvents(!on) }
  const down = pressed()
  down.forEach((d, i) => { if (d && !held[i]) winked[i] = t })
  held = down
  tell({look: [x / (far + 150), y / (far + 150)], wink: winked.map(w => t - w < 240)})
}

function tell(s) {
  const all = {on: saved.on, skin: saved.skin, look: [0, 0], wink: [false, false], ...s}, text = JSON.stringify(all)
  if (text !== last) { last = text; win.webContents.send('state', all) }
}

function show(on) {
  save({on})
  if (on) { move(home()); win.showInactive() } else { grab = undefined; win.hide() }
  tell({}); menus()
}

/// 换样子：大小变了的话身子还在原地，底边不动。
function wear(skin) {
  const a = shape(), b = shape(skin)
  save({skin})
  if (a !== b) { move({x: at.x + a.x - b.x, y: at.y + a.h - b.h}); save(at) }
  tell({}); menus()
}

const colors = () => ({label: '换样子', submenu: names.map((label, skin) => ({label, type: 'radio', checked: saved.skin === skin, click: () => wear(skin)}))})
function menus() {
  tray.setContextMenu(Menu.buildFromTemplate([
    {label: '放在桌面上', type: 'checkbox', checked: saved.on, click: () => show(!saved.on)}, colors(), {type: 'separator'}, {label: '退出', click: () => app.quit()},
  ]))
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { if (win) show(true) })   // 收起来以后再双击一次，就是要它出来
  app.on('window-all-closed', () => app.quit())
  app.whenReady().then(() => {
    app.dock?.hide()
    load()
    win = new BrowserWindow({
      ...home(), width: shape().w, height: shape().h, show: false, frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false, resizable: false, maximizable: false, fullscreenable: false,
      skipTaskbar: true, alwaysOnTop: true, focusable: false, title: 'BB Ball',
      webPreferences: {preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false},
    })
    win.setIgnoreMouseEvents(true)
    win.webContents.on('will-navigate', e => e.preventDefault())
    win.webContents.setWindowOpenHandler(() => ({action: 'deny'}))
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({width: 32, height: 32, quality: 'best'}))
    tray.setToolTip('BB Ball')
    tray.on('click', () => { if (!saved.on) show(true) })
    menus()
    ipcMain.on('grab', () => { const m = screen.getCursorScreenPoint(); grab = {x: m.x - at.x, y: m.y - at.y} })
    ipcMain.on('drop', () => { if (grab) { grab = undefined; save(at) } })
    ipcMain.on('menu', () => Menu.buildFromTemplate([colors(), {label: '收起来', click: () => show(false)}, {type: 'separator'}, {label: '退出', click: () => app.quit()}]).popup({window: win}))
    win.webContents.on('did-finish-load', () => { last = ''; show(saved.on); clearInterval(app.tick); app.tick = setInterval(tick, 33) })
    win.loadFile('index.html')
    for (const k of ['display-removed', 'display-metrics-changed']) screen.on(k, () => { if (!grab) move(home()) })
  })
}
