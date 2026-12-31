// Windows 版的外壳：一个透明、置顶、不抢焦点的小窗口，加一个托盘图标。长什么样在 puff.js。
// 行为和 Mac 版 Sources/Pet.swift 一样：眼睛跟着鼠标，点左右键眨眼，能拖，能换样子。

const {app, BrowserWindow, Menu, Tray, ipcMain, nativeImage, powerMonitor, screen} = require('electron')
const fs = require('fs'), path = require('path')

const names = ['雾蓝', '奶白', '樱粉', '长毛兔', '银灰', '石墨', '香槟金', '焦糖', '鼠尾草', '祖母绿', '烟紫', '酒红', '午夜蓝'], order = [0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 3]   // 新颜色往后加，存着的编号才不会乱；菜单里兔子排最后
                                                                         // 和 puff.js 里的 skins 对着
const grades = ['低', '中', '高']   // 画质，和 pack.js 里的对着；电脑卡就调低
const sizes = ['小', '中', '大', '特大']   // 打字时蹦出来的字，和 puff.js 里的对着
// 窗口多大，身子的圆心（从左上角量）和半径；兔子比毛球大一圈
const BALL = {w: 124, h: 112, x: 53, y: 60, r: 44}, RABBIT = {w: 256, h: 216, x: 118, y: 118, r: 84}, shape = (skin = saved.skin) => skin === 3 ? RABBIT : BALL
// 跟着打字时窗口往外多留一圈：上面给蹦出来的字，下面给小键盘。毛球的毛调长了，四周也多留一点，不然毛尖被窗口边切掉。记住的位置不算这一圈
const pad = () => { const [l, t, r, b] = !saved.type ? [0, 0, 0, 0] : saved.skin === 3 ? [0, 10, 0, 26] : [12, 40, 4, 22], k = saved.fur > 1 && saved.skin !== 3 ? 16 : 0; return {l: l + k, t: t + k, r: r + k, b: b + k} }
const FUR = [0.3, 2.5]   // 毛能调到原来的几倍
const file = path.join(app.getPath('userData'), 'settings.json')
let saved = {on: true, skin: 0, type: true, color: 0xffffff, size: 0, fur: 1, eye: null, quality: 2}, win, tray, palette, comb, mixing, grab, solid = false, last = '', at = {x: 0, y: 0}
const winked = [0, 0]

const real = c => Number.isInteger(c) && c >= 0 && c <= 0xffffff, fits = x => Number.isFinite(x) && x >= FUR[0] && x <= FUR[1]
function load() {
  try {
    const s = JSON.parse(fs.readFileSync(file, 'utf8'))
    saved = {on: s.on !== false, skin: names[s.skin] ? s.skin : 0, type: s.type !== false, color: s.color === null || real(s.color) ? s.color : 0xffffff, size: sizes[s.size] ? s.size : 0, fur: fits(s.fur) ? s.fur : 1, eye: real(s.eye) ? s.eye : null, quality: grades[s.quality] ? s.quality : 2, ...(Number.isFinite(s.x) && Number.isFinite(s.y) ? {x: s.x, y: s.y} : {})}
  } catch {}   // 第一次开，或者文件坏了，就用默认的
}
function save(s) {
  Object.assign(saved, s)
  try { fs.writeFileSync(file, JSON.stringify(saved)) } catch (e) { console.error('没存上：', e.message) }
}

/// 窗口还在不在。退出时窗口先没，计时器、菜单还会再来一下，这时碰它就会弹报错。
const alive = () => !!win && !win.isDestroyed()

/// 上次放在哪就还在哪；没放过，或者那块屏幕拔了，就待在右下角。
function home() {
  const {w, h} = shape(), inside = ({workArea: a}) => saved.x < a.x + a.width && saved.x + w > a.x && saved.y < a.y + a.height && saved.y + h > a.y
  if (saved.x !== undefined && screen.getAllDisplays().some(inside)) return {x: saved.x, y: saved.y}
  const a = screen.getPrimaryDisplay().workArea
  return {x: a.x + a.width - w - 56, y: a.y + a.height - h - 34}
}
// 每次都连大小一起给：缩放不是 100% 的屏幕上只改位置，窗口会越拖越大
function outer(p) { const m = pad(), b = shape(); return {x: p.x - m.l, y: p.y - m.t, width: b.w + m.l + m.r, height: b.h + m.t + m.b} }
function move(p) { at = {x: Math.round(p.x), y: Math.round(p.y)}; if (alive()) win.setBounds(outer(at)) }

/// 鼠标键有没有按下，点在哪个窗口上都算。Windows 上直接问系统，不装钩子。
const pressed = process.platform !== 'win32' ? () => [false, false] : (() => {
  const user32 = require('koffi').load('user32.dll')
  const key = user32.func('short __stdcall GetAsyncKeyState(int)'), metric = user32.func('int __stdcall GetSystemMetrics(int)')
  // 最低位是「上次问过之后按过」，点得再快也不会漏；左右键对调过的（SM_SWAPBUTTON）换回来
  return () => { const [l, r] = [key(1) !== 0, key(2) !== 0]; return metric(23) ? [r, l] : [l, r] }
})()
let held = [false, false]
let keys, rub
/// 几秒没人动鼠标键盘它就睡；走查时用 --nap=2 调短。
const NAP = Number(app.commandLine.getSwitchValue('nap')) || 300

function tick() {
  if (!saved.on || !alive()) return
  const m = screen.getCursorScreenPoint(), t = Date.now()
  if (grab) move({x: m.x - grab.x, y: m.y - grab.y})
  const b = shape(), x = m.x - at.x - b.x, y = at.y + b.y - m.y, far = Math.hypot(x, y)
  // 周围那圈空白要点得透，不挡后面的窗口：鼠标到了身上才接
  const on = !!grab || far < b.r * (saved.skin === 3 ? 1 : 1 + (saved.fur - 1) * 0.14)
  if (on !== solid) { solid = on; win.setIgnoreMouseEvents(!on) }
  const down = pressed()
  down.forEach((d, i) => { if (d && !held[i]) winked[i] = t })
  held = down
  // 在身上来回蹭就是摸它。兔子只有头的地方算手在哪边
  const pat = !!rub?.move(x / b.r, y / b.r, !!grab || down[0] || down[1], t / 1000), k = v => Math.round(Math.min(1, Math.max(-1, v)) * 20) / 20
  if (saved.type && keys) for (const k of keys.poll()) win.webContents.send('key', k)
  tell({look: [x / (far + 150), y / (far + 150)], wink: winked.map(w => t - w < 240), pat, side: pat ? saved.skin === 3 ? [k(x / b.r * 1.6 + 0.55), k(y / b.r)] : [k(x / b.r), k(y / b.r)] : [0, 0], nap: powerMonitor.getSystemIdleTime() >= NAP})
}

function tell(s) {
  if (!alive()) return
  const all = {on: saved.on, skin: saved.skin, type: saved.type, color: saved.color, size: saved.size, fur: saved.fur, eye: saved.eye, quality: saved.quality, pad: pad(), look: [0, 0], wink: [false, false], pat: false, side: [0, 0], nap: false, ...s}, text = JSON.stringify(all)
  if (text !== last) { last = text; win.webContents.send('state', all) }
}

function show(on) {
  if (!alive()) return
  save({on})
  if (on) { move(home()); win.showInactive() } else { grab = undefined; win.hide() }
  tell({}); menus()
}

/// 换样子：大小变了的话身子还在原地，底边不动。
function wear(skin) {
  const a = shape(), b = shape(skin)
  save({skin})
  if (a !== b) { move({x: at.x + a.x - b.x, y: at.y + a.h - b.h}); save(at) }
  if (skin === 3) { comb?.close(); if (mixing === 'eye') palette?.close() }   // 毛长和眼睛的颜色只管毛球
  tell({}); menus()
}

/// 跟着打字：开着才去问按了什么键。
function follow(type) {
  save({type})
  if (type && process.platform === 'win32') keys ??= require('./keys.js')()
  keys?.rest(); move(at); tell({}); menus()
}

/// 字的颜色、眼睛的颜色、毛的长度：一边拖一边生效，停下来才存。颜色是 null 就用原来的。
let later
function tune(key, v) { saved[key] = v; tell({}); clearTimeout(later); later = setTimeout(() => { later = undefined; save({}); menus() }, 200) }
function trim(fur) { const was = saved.fur > 1; tune('fur', fur); if (was !== fur > 1) move(at) }
/// 小窗口开在它旁边，不挡着它。
function beside(page, title, w, h, ready) {
  const p = outer(at), a = screen.getDisplayNearestPoint(at).workArea, left = p.x - w - 44
  const x = Math.min(Math.max(left > a.x ? left : p.x + p.width + 30, a.x), a.x + a.width - w - 16), y = Math.min(Math.max(p.y, a.y), a.y + a.height - h - 48)
  const b = new BrowserWindow({x, y, width: w, height: h, useContentSize: true, title, alwaysOnTop: true, resizable: false, minimizable: false, maximizable: false, fullscreenable: false, icon: path.join(__dirname, 'icon.png'), webPreferences: {preload: path.join(__dirname, 'preload.js')}})
  b.removeMenu(); b.on('page-title-updated', e => e.preventDefault())
  b.webContents.on('will-navigate', e => e.preventDefault()); b.webContents.setWindowOpenHandler(() => ({action: 'deny'}))
  b.webContents.on('did-finish-load', ready); b.loadFile(page)
  return b
}
/// 调色盘：key 是在挑哪个的颜色。
const mixes = {color: '字的颜色', eye: '眼睛的颜色'}
function mixer(key) {
  mixing = key
  const fill = () => palette?.webContents.send('picked', {key: mixing, now: saved[mixing] ?? (mixing === 'eye' ? 0xa9683f : 0xffffff)})
  if (palette) { palette.setTitle(mixes[key]); fill(); return palette.focus() }
  palette = beside('palette.html', mixes[key], 270, 268, fill); palette.on('closed', () => { palette = undefined })
}
function combing() {
  if (comb) return comb.focus()
  comb = beside('comb.html', '毛的长度', 270, 92, () => comb?.webContents.send('picked', {now: saved.fur, range: FUR})); comb.on('closed', () => { comb = undefined })
}
/// 只有毛球能调，兔子不变。
const looks = () => saved.skin === 3 ? [] : [
  {label: '毛的长度…', click: combing},
  {label: '眼睛的颜色', submenu: [{label: '原来的颜色', type: 'checkbox', checked: saved.eye === null, click: () => tune('eye', null)}, {label: '调色盘…', click: () => mixer('eye')}]},
]
const letters = () => [
  {label: '字的颜色', submenu: [{label: '跟着毛色', type: 'checkbox', checked: saved.color === null, click: () => tune('color', null)}, {label: '调色盘…', click: () => mixer('color')}]},
  {label: '字的大小', submenu: sizes.map((label, size) => ({label, type: 'radio', checked: saved.size === size, click: () => { save({size}); tell({}); menus() }}))},
]
const colors = () => ({label: '换样子', submenu: order.map(skin => ({label: names[skin], type: 'radio', checked: saved.skin === skin, click: () => wear(skin)}))})
const clarity = () => ({label: '画质', submenu: grades.map((label, quality) => ({label, type: 'radio', checked: saved.quality === quality, click: () => { save({quality}); tell({}); menus() }})).reverse()})
/// 开机自己启动：记在系统里，不在自己的设置里；在任务管理器里关掉了，这里也跟着不勾。没装、直接跑源码的时候不给选。
const boot = () => !app.isPackaged ? [] : [{label: '开机自己启动', type: 'checkbox', checked: app.getLoginItemSettings().executableWillLaunchAtLogin, click: i => { app.setLoginItemSettings({openAtLogin: i.checked, name: 'BB Ball'}); menus() }}]
const typing = () => ({label: '跟着打字', type: 'checkbox', checked: saved.type, click: () => follow(!saved.type)})
function menus() {
  tray.setContextMenu(Menu.buildFromTemplate([
    {label: '放在桌面上', type: 'checkbox', checked: saved.on, click: () => show(!saved.on)}, colors(), ...looks(), typing(), ...letters(), clarity(), ...boot(), {type: 'separator'}, {label: '退出', click: () => app.quit()},
  ]))
}

app.commandLine.appendSwitch('js-flags', '--expose-gc')   // 见 pack.js
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { if (win) show(true) })   // 收起来以后再双击一次，就是要它出来
  app.on('window-all-closed', () => app.quit())
  app.whenReady().then(() => {
    rub = new (require('./feel.js').Rub)()
    app.dock?.hide()
    load()
    win = new BrowserWindow({
      ...outer(home()), show: false, frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false, resizable: false, maximizable: false, fullscreenable: false,
      skipTaskbar: true, alwaysOnTop: true, focusable: false, title: 'BB Ball',
      webPreferences: {preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false},
    })
    win.setIgnoreMouseEvents(true)
    // 它没了就整个退出：计时器停掉，刚调的还没存就存上，别的小窗口一起关
    win.on('closed', () => { clearInterval(app.tick); if (later) { clearTimeout(later); later = undefined; save({}) } win = undefined; app.quit() })
    win.webContents.on('will-navigate', e => e.preventDefault())
    win.webContents.setWindowOpenHandler(() => ({action: 'deny'}))
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({width: 32, height: 32, quality: 'best'}))
    tray.setToolTip('BB Ball')
    tray.on('click', () => { if (!saved.on) show(true) })
    menus()
    ipcMain.on('grab', () => { const m = screen.getCursorScreenPoint(); grab = {x: m.x - at.x, y: m.y - at.y} })
    ipcMain.on('drop', () => { if (grab) { grab = undefined; save(at) } })
    ipcMain.on('pick', (_, c) => { if (real(c)) tune(mixing, c) }); ipcMain.on('mixer', (_, k) => { if (Object.hasOwn(mixes, k)) mixer(k) })
    ipcMain.on('trim', (_, x) => { if (fits(x)) trim(x) }); ipcMain.on('comb', combing)
    ipcMain.on('menu', () => Menu.buildFromTemplate([colors(), ...looks(), typing(), ...letters(), clarity(), ...boot(), {label: '收起来', click: () => show(false)}, {type: 'separator'}, {label: '退出', click: () => app.quit()}]).popup({window: win}))
    win.webContents.on('did-finish-load', () => { last = ''; show(saved.on); follow(saved.type); clearInterval(app.tick); app.tick = setInterval(tick, 33) })
    win.loadFile('index.html')
    for (const k of ['display-removed', 'display-metrics-changed']) screen.on(k, () => { if (!grab) move(home()) })
  })
}
