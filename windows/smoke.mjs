// 走查：把程序真的跑起来，从调试端口看它的状态。在 Windows 上还会真的动鼠标、按键盘：跟随、眨眼、拖动、点透、换样子、收起来、跟着打字。
// 用法：node smoke.mjs <程序> [启动参数…]；截图放在 dist/smoke/

import {spawn, execFileSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const [exe, ...args] = process.argv.slice(2), win = process.platform === 'win32', out = path.resolve('dist/smoke'), port = 9333
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-ball-')), prefs = path.join(data, 'settings.json')
fs.mkdirSync(out, {recursive: true})
const sleep = ms => new Promise(r => setTimeout(r, ms))
const near = (a, b, d = 2) => Math.abs(a - b) <= d
let bad = 0
const check = (name, ok, more = '') => { if (!ok) bad++; const s = `${ok ? '通过' : '没过'}：${name} ${more}`; console.log(process.env.GITHUB_ACTIONS ? `::${ok ? 'notice' : 'error'} title=走查::${s}` : s) }
const until = async (f, ms = 5000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(60)) { try { const v = await f(); if (v) return v } catch {} } return null }

/// nap 是几秒没人动就睡；平时调得很长，免得走查到一半它睡着了。
const start = (nap = 99999) => spawn(exe, [...args, `--nap=${nap}`, `--remote-debugging-port=${port}`, `--user-data-dir=${data}`], {stdio: 'inherit'})
/// 连上页面，返回一个能在里面算东西的函数。
async function connect(ms = 60000, file = 'index.html') {
  const page = await until(async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(p => p.type === 'page' && p.url.endsWith(file) && p.webSocketDebuggerUrl), ms)
  if (!page) throw new Error('程序没起来')
  const ws = new WebSocket(page.webSocketDebuggerUrl), wait = new Map(); let id = 0
  await new Promise((r, no) => { ws.onopen = r; ws.onerror = no })
  ws.onmessage = e => { const m = JSON.parse(e.data); wait.get(m.id)?.(m); wait.delete(m.id) }
  const send = (method, params = {}) => new Promise(r => { wait.set(++id, r); ws.send(JSON.stringify({id, method, params})) })
  const run = async code => { const m = await send('Runtime.evaluate', {expression: code, returnByValue: true, awaitPromise: true}); if (m.result?.exceptionDetails) throw new Error(m.result.exceptionDetails.exception?.description); return m.result.result.value }
  return {run, send, close: () => ws.close()}
}
const png = (name, url) => fs.writeFileSync(path.join(out, name), Buffer.from(url.replace(/^.*,/, ''), 'base64'))

fs.writeFileSync(prefs, JSON.stringify({type: false}))   // 前半截先关着「跟着打字」：窗口不多留那一圈，位置好算
let child = start(), app
const quit = async () => { await Promise.race([app.send('Browser.close'), sleep(1000)]); app.close() }   // 关得快的话等不到回话
try {
  app = await connect()
  const now = () => app.run('check.now()'), box = () => app.run('({x: screenX, y: screenY, w: innerWidth, h: innerHeight, k: devicePixelRatio})')
  const a = await until(async () => { const s = await now(); return s.frames > 5 && s }, 30000)
  check('画出来了', a, JSON.stringify(a))
  await sleep(1000); const f0 = (await now()).frames; await sleep(3000); const fps = ((await now()).frames - f0) / 3
  check('一秒画二十来帧', fps > (process.env.CI ? 3 : 18), fps.toFixed(1))   // 打包机没有显卡，慢是正常的
  const b = await box(); check('窗口大小对', b.w === 124 && b.h === 112, JSON.stringify(b))
  png('pet.png', (await app.send('Page.captureScreenshot', {format: 'png'})).result.data)

  if (win) {
    const koffi = (await import('koffi')).default, u = koffi.load('user32.dll')
    const put = u.func('int __stdcall SetCursorPos(int, int)'), mouse = u.func('void __stdcall mouse_event(uint, int, int, uint, uintptr_t)')
    u.func('int __stdcall SetProcessDPIAware()')()
    const POINT = koffi.struct('POINT', {x: 'int', y: 'int'}), under = u.func('void* __stdcall WindowFromPoint(POINT)'), pid = u.func('uint __stdcall GetWindowThreadProcessId(void*, _Out_ uint*)')
    const owner = (x, y) => { const p = [0]; pid(under({x: Math.round(x * k), y: Math.round(y * k)}), p); return p[0] }
    const k = b.k, go = (x, y) => put(Math.round(x * k), Math.round(y * k))
    const click = async (down, up) => { mouse(down, 0, 0, 0, 0); await sleep(50); mouse(up, 0, 0, 0, 0) }
    const cx = b.x + 53, cy = b.y + 60
    const shot = name => execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $s=[Windows.Forms.Screen]::PrimaryScreen.Bounds; $b=New-Object Drawing.Bitmap $s.Width,$s.Height; [Drawing.Graphics]::FromImage($b).CopyFromScreen(0,0,0,0,$b.Size); $b.Save('${path.join(out, name)}')`])

    go(100, 100); check('眼睛跟着鼠标：左上', await until(async () => { const [x, y] = (await now()).look; return x < -0.3 && y > 0.3 }), JSON.stringify((await now()).look))
    go(b.x + 110, b.y + 150); check('眼睛跟着鼠标：右下', await until(async () => { const [x, y] = (await now()).look; return x > 0.1 && y < -0.1 }), JSON.stringify((await now()).look))
    go(100, 100); await sleep(300)
    let seen = until(async () => { const w = (await now()).wink; return w[0] && !w[1] }, 2000); await click(2, 4); check('点左键眨左眼', await seen)
    await sleep(500)
    seen = until(async () => { const w = (await now()).wink; return w[1] && !w[0] }, 2000); await click(8, 16); check('点右键眨右眼', await seen)
    await sleep(300); mouse(2, 0, 0, 0, 0); mouse(4, 0, 0, 0, 0); await sleep(300)   // 收掉刚才那一下弹出来的菜单

    const back = owner(b.x + 118, b.y + 6); go(b.x + 118, b.y + 6); await sleep(300)
    const corner = owner(b.x + 118, b.y + 6); go(cx, cy); await sleep(400); const mine = owner(cx, cy)
    check('空白处点得透，身上接得住', corner === back && mine !== corner, `空白处 ${corner}，身上 ${mine}`)
    shot('desktop.png')

    // 在身上来回蹭就是摸它；从身上路过不算
    go(cx - 90, cy); await sleep(2500); for (let i = 0; i <= 12; i++) { go(cx - 90 + i * 15, cy); await sleep(25) }
    await sleep(300); check('从身上路过，不算摸', !(await now()).pat)
    let loved = false; for (let i = 0; i < 160 && !loved; i++) { go(cx + Math.sin(i * 0.8) * 30, cy - 12); await sleep(35); if (i % 5 === 4) { const s = await now(); loved = s.pat && s.feel.pat > 0.6 && s.hearts > 0 } }
    shot('pat.png'); check('来回蹭，眯起眼、冒爱心', loved, JSON.stringify((await now()).feel))
    const turns = [], sides = new Set(); for (let i = 0; i < 150; i++) { go(cx + Math.sin(i * 0.8) * 30, cy - 12); await sleep(35); if (i > 90 && i % 6 === 0) { const s = await now(); turns.push(s.turn[0]); sides.add(String(s.side)) } }
    check('摸着的时候不跟鼠标', turns.every(x => Math.abs(x) < 0.03) && sides.size === 1, JSON.stringify([turns.map(x => +x.toFixed(3)), [...sides]]))
    go(100, 100); check('手拿开就停', await until(async () => { const s = await now(); return !s.pat && s.feel.pat === 0 && s.hearts === 0 }, 9000), JSON.stringify((await now()).feel))
    go(cx, cy); await sleep(400)

    mouse(2, 0, 0, 0, 0); await sleep(150)
    for (let i = 1; i <= 10; i++) { go(cx - i * 30, cy - i * 20); await sleep(40) }
    await sleep(200); mouse(4, 0, 0, 0, 0); await sleep(500)
    const c = await box(), s = JSON.parse(fs.readFileSync(prefs, 'utf8'))
    check('能拖走，大小不变', near(c.x, b.x - 300, 4) && near(c.y, b.y - 200, 4) && c.w === b.w && c.h === b.h, JSON.stringify(c))
    check('位置记住了', near(s.x, c.x) && near(s.y, c.y), JSON.stringify(s))

    // 右键菜单：用鼠标点。小窗口不抢焦点，键盘按键到不了菜单
    const RECT = koffi.struct('RECT', {l: 'int', t: 'int', r: 'int', b: 'int'}), next = u.func('void* __stdcall FindWindowExW(void*, void*, str16, str16)'), shown = u.func('int __stdcall IsWindowVisible(void*)'), rect = u.func('int __stdcall GetWindowRect(void*, _Out_ RECT*)')
    const paper = u.func('void* __stdcall GetDC(void*)')(null), dot = koffi.load('gdi32.dll').func('uint __stdcall GetPixel(void*, int, int)')
    /// 我们自己开着的窗口；坐标都是屏幕上的真像素。
    const windows = () => { const all = []; for (let h = next(null, null, null, null), i = 0; h && i < 5000; h = next(null, h, null, null), i++) { const p = [0], q = {}; pid(h, p); if (p[0] === mine && shown(h) && rect(h, q) && q.r - q.l > 40 && q.b - q.t > 40) all.push({id: String(h), ...q}) } return all }
    const fresh = old => until(() => windows().find(w => !old.some(o => o.id === w.id)), 1500), mid = w => Math.round((w.l + w.r) / 2)
    /// 从 y 往上找到第一个鼠标一放就变色的地方，那就是最下面一项。
    const last = async w => { const x = mid(w); for (let y = w.b - 2; y > w.t; y -= 4) { const was = dot(paper, x, y); put(x, y); await sleep(150); if (dot(paper, x, y) !== was) { put(x, y - 8); await sleep(150); return true } } return false }
    const before = windows(); go(c.x + 53, c.y + 60); await sleep(300); await click(8, 16)
    const menu = await fresh(before); check('点右键出菜单', menu, JSON.stringify(menu ?? before)); await sleep(300); shot('menu.png')
    if (menu) {
      const open = windows(); let sub   // 第一项是「换样子」，鼠标停上去会展开
      for (let y = menu.t + 14; !sub && y < menu.t + 60; y += 8) { put(mid(menu), y); await sleep(100); put(mid(menu) + 3, y); sub = await fresh(open) }
      await sleep(300); shot('submenu.png'); check('「换样子」能展开', sub, JSON.stringify(sub ?? open))
      if (sub) { const hit = await last(sub); shot('last.png'); check('鼠标停在最后一项上', hit); if (hit) await click(2, 4) }
    }
    check('右键菜单换成长毛兔', await until(async () => (await now()).skin === 3), JSON.stringify(await now()))
    await until(async () => (await box()).w === 256, 15000); await sleep(1500); shot('rabbit.png')   // 打包机慢，长完毛才轮得到改大小
    const d = await box(); check('兔子大一圈，身子还在原地', d.w === 256 && d.h === 216 && near(d.x + 118, c.x + 53, 3) && near(d.y + 216, c.y + 112, 3), JSON.stringify(d))
  }

  // 关掉再开：颜色、位置还在；收起来以后再开一次，它就出来
  const old = child; await quit()
  await until(() => old.exitCode !== null, 15000); check('退得干净', old.exitCode !== null)
  fs.writeFileSync(prefs, JSON.stringify({on: false, skin: 1, x: 200, y: 200, type: false}))
  child = start(); app = await connect(); await sleep(2500)
  const h = await now(); check('收起来的，开了也不露面', !h.on && h.skin === 1, JSON.stringify(h))
  const again = start(); check('再开一次就叫出来，不会有两只', await until(async () => { const s = await now(); return s.on && s.frames > 0 && again.exitCode !== null }, 40000), JSON.stringify(await now()))
  const p = await box(); check('还在上次的地方', near(p.x, 200) && near(p.y, 200), JSON.stringify(p))
  let press = async () => {}, heard = async () => [], keysHeard = []
  if (win) {
    const koffi = (await import('koffi')).default, u = koffi.load('user32.dll'), key = u.func('void __stdcall keybd_event(uint8, uint8, uint, uintptr_t)')
    press = async (v, shift) => { if (shift) key(16, 0, 0, 0); key(v, 0, 0, 0); await sleep(60); key(v, 0, 2, 0); if (shift) key(16, 0, 2, 0); await sleep(120) }
    // 打包机上一帧要画很久，最后一个字可能晚到：等够 n 个再看，最多 8 秒；够了还再等一会儿，多弹、不该弹的也逃不掉。晚了多少写出来，真漏了照样不过。
    heard = async (f, n = 0) => {
      await app.run('window.heard = []; window.listening ??= (pet.key(k => window.heard.push(k)), true); 1'); await f()
      const from = Date.now(); await until(async () => await app.run('window.heard.length') >= n, 8000); const late = Date.now() - from; await sleep(1000)
      const all = await app.run('window.heard'); if (late > 400) console.log(`::warning title=走查::按完等了 ${late} 毫秒，要 ${n} 个，到了 ${all.length} 个`)
      keysHeard = all.map(k => k.key); return all.map(k => k.text)
    }
    const off = await heard(async () => { await press(0x48); await press(0x49) }); check('没开「跟着打字」，按键它不听', off.length === 0, JSON.stringify(off))
  }
  png('faces.png', await app.run('check.faces()')); png('colors.png', await app.run('check.colors()'))
  await quit()
  await until(() => child.exitCode !== null, 15000)

  // 跟着打字：窗口往外多留一圈，身子不挪
  fs.writeFileSync(prefs, JSON.stringify({on: true, skin: 0, x: 200, y: 200, type: true, color: 0xe5383b, size: 2}))
  child = start(); app = await connect(); await until(async () => (await now()).frames > 5, 30000); await sleep(800)
  const y = await box(); check('跟着打字，窗口多留一圈', y.w === 140 && y.h === 174 && near(y.x, 188) && near(y.y, 160), JSON.stringify(y))
  if (win) {
    const got = await heard(async () => { await press(0x48); await press(0x49, true); await press(0x20) }, 3); check('按什么弹什么', got.join(' ') === 'h I ␣', JSON.stringify(got))
    // 键盘最边上的几个：位置认对了，中间的也错不了
    await heard(async () => { for (const v of [0xc0, 0x31, 0xbb, 0x51, 0xdc, 0x41, 0xde, 0x5a, 0xbf, 0x08, 0x0d]) await press(v); await press(0x32, true) }, 12)
    check('按哪个键就是哪个位置', keysHeard.join(' ') === "` 1 = q \\ a ' z / back enter 2", JSON.stringify(keysHeard))
    for (const v of [0x54, 0x41, 0x50]) await press(v)
    execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=New-Object Drawing.Bitmap 500,500; [Drawing.Graphics]::FromImage($b).CopyFromScreen(0,0,0,0,$b.Size); $b.Save('${path.join(out, 'typing.png')}')`])
    // 开一个小窗口，里面一个密码框、一个普通的框
    const koffi = (await import('koffi')).default, u = koffi.load('user32.dll'), put = u.func('int __stdcall SetCursorPos(int, int)'), mouse = u.func('void __stdcall mouse_event(uint, int, int, uint, uintptr_t)')
    const form = spawn('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $f=New-Object Windows.Forms.Form; $f.FormBorderStyle='None'; $f.TopMost=$true; $f.StartPosition='Manual'; $f.Location='500,400'; $f.Size='300,120'; $a=New-Object Windows.Forms.TextBox; $a.UseSystemPasswordChar=$true; $a.Location='20,20'; $a.Width=200; $b=New-Object Windows.Forms.TextBox; $b.Location='20,70'; $b.Width=200; $f.Controls.AddRange(@($a,$b)); [Windows.Forms.Application]::Run($f)`], {stdio: 'ignore'})
    await sleep(6000)
    const into = async dy => { put(600, 400 + dy); await sleep(150); mouse(2, 0, 0, 0, 0); await sleep(50); mouse(4, 0, 0, 0, 0); await sleep(400) }
    await into(80); const plain = await heard(() => press(0x48), 1); await into(30); const hidden = await heard(() => press(0x48)); form.kill()
    check('普通的框里打字会弹', plain.join('') === 'h', JSON.stringify(plain)); check('密码框里打字不弹', hidden.length === 0, JSON.stringify(hidden))
  }
  for (const k of ['h', 'i']) await app.run(`check.type({key: '${k}', text: '${k}'})`)
  await sleep(150); check('字蹦出来了', await app.run('document.querySelectorAll(".pop").length') >= 2)
  const look = await app.run('(s => s.color + " " + s.fontSize)(getComputedStyle(document.querySelector(".pop")))'); check('字的颜色和大小按选的来', look === 'rgb(229, 56, 59) 26px', look)
  png('typing-page.png', (await app.send('Page.captureScreenshot', {format: 'png'})).result.data)
  await sleep(1500); check('飘完就没了', await app.run('document.querySelectorAll(".pop").length') === 0)

  // 调色盘：打开、拖一下、填色号，字的颜色当场跟着变，还记得住
  await app.run('pet.mixer("color")'); const mix = await connect(15000, 'palette.html'); await sleep(500)
  check('调色盘打开就是现在的颜色', await mix.run('document.getElementById("hex").value') === '#e5383b')
  const at = async (id, x, y) => { const r = await mix.run(`(r => [r.x, r.y, r.width, r.height])(document.getElementById('${id}').getBoundingClientRect())`); return [r[0] + r[2] * x, r[1] + r[3] * y] }
  const mouse = (type, [x, y], buttons = 1) => mix.send('Input.dispatchMouseEvent', {type, x, y, button: 'left', buttons, clickCount: 1})
  await mouse('mousePressed', await at('hue', 0.2, 0.5)); for (const x of [0.4, 0.6]) await mouse('mouseMoved', await at('hue', x, 0.5)); await mouse('mouseReleased', await at('hue', 0.6, 0.5), 0)
  await mouse('mousePressed', await at('field', 0.5, 0.5)); await mouse('mouseMoved', await at('field', 0.8, 0.1)); await mouse('mouseReleased', await at('field', 0.8, 0.1), 0)
  const c = await until(async () => { const v = (await now()).color; return v !== 0xe5383b && v }), rgb = [c >> 16, c >> 8 & 255, c & 255]
  check('拖调色盘，字的颜色跟着变', rgb[2] > 210 && rgb[2] > rgb[1] && rgb[1] > rgb[0], JSON.stringify(rgb))
  check('拖的时候蹦一个字看看', await until(() => app.run('document.querySelectorAll(".pop").length > 0'), 2000))
  png('palette.png', (await mix.send('Page.captureScreenshot', {format: 'png'})).result.data)
  await mix.run('(h => { h.value = "2fa84f"; h.dispatchEvent(new Event("input")) })(document.getElementById("hex"))'); await sleep(600)
  check('填色号也行，存下来了', (await now()).color === 0x2fa84f && JSON.parse(fs.readFileSync(prefs, 'utf8')).color === 0x2fa84f, JSON.stringify((await now()).color))
  await app.run('pet.mixer("eye")'); await sleep(400); check('换成挑眼睛的颜色，摆的是原来的棕', await mix.run('document.getElementById("hex").value') === '#a9683f')
  await mix.run('document.querySelectorAll("#ready button")[5].click()'); await sleep(600)
  const e = await now(); check('点现成的，眼睛变了，字没变', e.eye === 0x3f8fe0 && e.color === 0x2fa84f && JSON.parse(fs.readFileSync(prefs, 'utf8')).eye === 0x3f8fe0, JSON.stringify([e.eye, e.color]))
  mix.close()

  // 毛的长度：真的拖一下滑杆。长了窗口四周多留一圈，身子不挪；恢复原样就收回去
  await app.run('pet.comb()'); const comb = await connect(15000, 'comb.html'); await sleep(500)
  const bar = await comb.run('(r => [r.x, r.y, r.width, r.height])(document.getElementById("len").getBoundingClientRect())'), slide = async x => { const f = (type, k, buttons) => comb.send('Input.dispatchMouseEvent', {type, x: bar[0] + bar[2] * k, y: bar[1] + bar[3] / 2, button: 'left', buttons, clickCount: 1}); await f('mousePressed', 0.32, 1); await f('mouseMoved', (x + 0.32) / 2, 1); await f('mouseMoved', x, 1); await f('mouseReleased', x, 0); await sleep(600) }
  await slide(0.95); const long = await now(), wide = await box(); check('拖到长，毛变长，窗口多留一圈', long.fur > 2.2 && wide.w === y.w + 32 && wide.h === y.h + 32 && near(wide.x, y.x - 16) && near(wide.y, y.y - 16), JSON.stringify([long.fur, wide]))
  png('long.png', (await app.send('Page.captureScreenshot', {format: 'png'})).result.data)
  png('comb.png', (await comb.send('Page.captureScreenshot', {format: 'png'})).result.data)
  await comb.run('document.getElementById("back").click()'); await sleep(600)
  const same = await now(), tidy = await box(); check('恢复原样', same.fur === 1 && tidy.w === y.w && near(tidy.x, y.x) && JSON.parse(fs.readFileSync(prefs, 'utf8')).fur === 1, JSON.stringify([same.fur, tidy]))
  comb.close()
  await app.run('pet.trim(2)'); await sleep(400); check('毛球：调长了', (await box()).w === y.w + 32)
  const child2 = child; await quit(); await until(() => child2.exitCode !== null, 15000)
  fs.writeFileSync(prefs, JSON.stringify({on: true, skin: 3, x: 200, y: 200, type: false, fur: 2.5, eye: 0xd8434a}))
  child = start(); app = await connect(); await until(async () => (await now()).frames > 2, 30000); await sleep(500)
  const bun = await box(); check('兔子不受毛长影响', bun.w === 256 && bun.h === 216 && near(bun.x, 200), JSON.stringify(bun))
  const most = await now(); check('没选过画质就是高，毛一根不少', most.quality === 2 && most.triangles === 1368100, String(most.triangles))
  // 一张和一张比，数差得多的像素。先空画两次：头几张是从正在动的姿势接着画的，会差一点点
  const diff = await app.run(`(() => {
    const shot = (fur, eye) => check.pixels(3, fur, eye), off = (a, b) => a.reduce((n, x, i) => n + (Math.abs(x - b[i]) > 8), 0)
    shot(1, null); shot(1, null); const a = shot(1, null), b = shot(1, null), c = shot(2.5, 0xd8434a); return [off(a, b), off(b, c)]
  })()`)
  check('兔子的毛和眼睛没变', diff[1] <= diff[0] + 20, `同样的画两次差 ${diff[0]}，调过的差 ${diff[1]}`)
  // 毛传给显卡以后自己不留底，显卡重启过（睡醒、换驱动）得能重新长出来
  const back = await app.run(`(async () => {
    const shot = () => check.pixels(3, 1, null), nap = m => new Promise(r => setTimeout(r, m)), gl = document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context')
    shot(); shot(); const a = shot(); gl.loseContext(); await nap(300); gl.restoreContext(); await nap(300); shot(); shot(); const b = shot()
    return [a.reduce((n, x, i) => n + (Math.abs(x - b[i]) > 8), 0), new Set(b).size]
  })()`)
  check('显卡重启过，毛能长回来', back[0] <= diff[0] + 20 && back[1] > 50, `差 ${back[0]}`)
  png('furs.png', await app.run('check.furs()')); png('eyes.png', await app.run('check.eyes()'))

  // 画质低：毛少画九成，一秒也少画几次
  const child3 = child; await quit(); await until(() => child3.exitCode !== null, 15000)
  fs.writeFileSync(prefs, JSON.stringify({on: true, skin: 3, x: 200, y: 200, type: false, quality: 0}))
  child = start(); app = await connect(); await until(async () => (await now()).frames > 2, 30000); await sleep(500)
  const g0 = await now(); await sleep(3000); const g1 = await now(), slow = (g1.frames - g0.frames) / 3
  check('画质低：毛少画了，一秒最多画十五次', g1.quality === 0 && g1.triangles > 5e4 && g1.triangles < 2e5 && slow > (process.env.CI ? 2 : 12) && slow < 16.5, `${g1.triangles} 个三角形，${slow.toFixed(1)} 次`)
  png('low.png', (await app.send('Page.captureScreenshot', {format: 'png'})).result.data)

  // 调色盘开着、刚调完就关：要退得干净，刚调的也得存上。以前计时器还在碰没了的窗口，会一直弹报错
  await app.run('pet.mixer("color")'); const open = await connect(15000, 'palette.html'); await sleep(400); open.close()
  const dying = child; app.run('pet.pick(0x123456); setTimeout(() => window.close(), 60); 1').catch(() => {})
  await until(() => dying.exitCode !== null, 8000); check('开着调色盘关掉，退得干净', dying.exitCode !== null)
  check('刚调的颜色存上了', JSON.parse(fs.readFileSync(prefs, 'utf8')).color === 0x123456); if (dying.exitCode === null) dying.kill()

  // 头一回打开，什么都没存过：「跟着打字」就是开着的
  app.close(); fs.rmSync(prefs, {force: true})
  child = start(); app = await connect(); await until(async () => (await now()).frames > 2, 30000); await sleep(500)
  const first = await now(), room = await box(); check('第一次打开，「跟着打字」就开着', first.type === true && room.w === 140 && room.h === 174, JSON.stringify([first.type, room]))
  check('第一次打开，字是白色小号，画质是高', first.color === 0xffffff && first.size === 0 && first.quality === 2, JSON.stringify([first.color, first.size]))
  if (win) { const got = await heard(() => press(0x48), 1); check('第一次打开，按键就会弹', got.join('') === 'h', JSON.stringify(got)) }
  await quit()
  await until(() => child.exitCode !== null, 15000)

  // 没人理就睡，一动就醒。Windows 上真的等它睡；别处可能有人正在用电脑，就摆个样子
  fs.writeFileSync(prefs, JSON.stringify({on: true, skin: 0, x: 200, y: 200, type: false}))
  child = start(win ? 3 : 99999); app = await connect(); await until(async () => (await now()).frames > 2, 30000)
  if (!win) await app.run('check.pose({nap: true})')
  check('没人理，先打个哈欠', await until(async () => (await now()).feel.yawn > 0.5, 15000))
  const deep = await until(async () => { const s = await now(); return s.feel.doze === 1 && s.rate === 8 && s.zs === 3 && s }, 30000)
  check('睡着了，飘着 z，一秒只画八次', deep, JSON.stringify((await now()).feel)); png('nap.png', (await app.send('Page.captureScreenshot', {format: 'png'})).result.data)
  if (win) { const u = (await import('koffi')).default.load('user32.dll'); u.func('void __stdcall mouse_event(uint, int, int, uint, uintptr_t)')(1, 7, 7, 0, 0) } else await app.run('check.pose({})')
  check('一动鼠标就醒', await until(async () => { const s = await now(); return !s.nap && s.rate === 24 && s.feel.doze === 0 && s.zs === 0 }, 2900), JSON.stringify((await now()).feel))
  await quit()
  await until(() => child.exitCode !== null, 15000)
} catch (e) { check('走查跑完', false, String(e.stack || e)) }
if (child.exitCode === null) child.kill()
fs.rmSync(data, {recursive: true, force: true, maxRetries: 5, retryDelay: 300})
console.log(bad ? `${bad} 项没过` : '全过')
process.exit(bad ? 1 : 0)
