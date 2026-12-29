// 在 Windows 上走一遍安装：盖过以前那种临时文件夹里跑的，连着双击，开着的时候重装，卸掉。最后留一份装好的给 smoke.mjs。
// 用法：node setup.mjs <安装包>

import {spawn, execFileSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const setup = path.resolve(process.argv[2]), home = path.join(process.env.LOCALAPPDATA, 'Programs', 'bb-ball'), exe = path.join(home, 'BB Ball.exe')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const until = async (f, ms) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(300)) if (await f()) return true; return false }
let bad = 0
const check = (name, ok, more = '') => { if (!ok) bad++; console.log(`::${ok ? 'notice' : 'error'} title=安装::${ok ? '通过' : '没过'}：${name} ${more}`) }
const ps = code => execFileSync('powershell', ['-NoProfile', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8; ' + code], {encoding: 'utf8'}).trim()
/// 正开着的主程序，每个一行路径；画面、显卡那几个子进程不算。
const running = () => ps(`Get-CimInstance Win32_Process -Filter "Name='BB Ball.exe'" | ? { $_.CommandLine -notmatch '--type=' } | % { $_.ExecutablePath }`).split(/\r?\n/).filter(Boolean)
const only = p => { const all = running(); return all.length === 1 && all[0].toLowerCase() === p.toLowerCase() }
/// 装好的目录里有哪些文件，多大。
const files = () => fs.existsSync(home) ? fs.readdirSync(home, {recursive: true, withFileTypes: true}).filter(f => f.isFile()).map(f => path.join(f.parentPath, f.name)).map(f => `${f} ${fs.statSync(f).size}`).sort().join('\n') : ''
const run = (file, args = [], ms = 120000) => new Promise(done => { const c = spawn(file, args, {stdio: 'ignore'}), t = setTimeout(() => done('没退'), ms); c.on('exit', code => { clearTimeout(t); done(code) }) })

const temp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'bb-old-'))), old = path.join(temp, 'BB Ball.exe')
fs.cpSync('dist/win-unpacked', temp, {recursive: true}); spawn(old, [], {stdio: 'ignore', detached: true}).unref()
check('从临时文件夹里开一只，当作旧版', await until(() => only(old), 20000), running().join('，'))

let code = await run(setup)   // 和双击一样，不加参数
check('双击安装包，装好就打开，旧的关掉了', code === 0 && await until(() => only(exe), 30000), `${code} ${running().join('，')}`)
const link = path.join(ps(`[Environment]::GetFolderPath('Desktop')`), 'BB Ball.lnk'); check('桌面上有图标', fs.existsSync(link), link)
await sleep(3000); const whole = files()
check('查鼠标键盘用的文件都在', /koffi-win32-x64[^\n]*index\.js /.test(whole) && /koffi\.node /.test(whole), `${whole.split('\n').length} 个文件`)

// 以前就是栽在这：再双击一次，正跑着的那份文件会被删掉，下次读就弹报错。弹着报错的进程不会自己退
const codes = await Promise.all([1, 2, 3, 4].map(() => run(exe, [], 30000)))
check('连着双击四次，多的都自己退了，没有弹报错', codes.every(c => c === 0) && only(exe), JSON.stringify(codes))
check('文件一个没少', files() === whole)

code = await run(setup)
check('开着的时候重装，装好又打开', code === 0 && await until(() => only(exe), 30000), `${code} ${running().join('，')}`)
await sleep(2000); check('重装以后文件齐全', files().split('\n').length === whole.split('\n').length)

await run(path.join(home, 'Uninstall BB Ball.exe'), ['/S'])
check('开着的时候卸载，关掉、删干净', await until(() => !fs.existsSync(exe) && !fs.existsSync(link) && running().length === 0, 60000), fs.existsSync(home) ? fs.readdirSync(home).join('，') : '')
await sleep(3000)

code = await run(setup, ['/S']); await sleep(1500)
check('不出界面也能装，装完不打开', code === 0 && fs.existsSync(exe) && running().length === 0, `${code} ${running().join('，')}`)
fs.rmSync(temp, {recursive: true, force: true, maxRetries: 5, retryDelay: 300})
console.log(bad ? `${bad} 项没过` : '全过')
process.exit(bad ? 1 : 0)
