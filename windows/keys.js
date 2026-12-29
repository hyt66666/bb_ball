// 刚按了哪些键（只在 Windows 上，开了「跟着打字」才问）。直接问系统，不装钩子；问到的只拿去画一下，不存、不写日志、不联网。

const special = {8: ['back', '⌫'], 9: ['tab', '⇥'], 13: ['enter', '⏎'], 27: ['esc', 'Esc'], 32: ['space', '␣'], 33: ['pgup', 'PgUp'], 34: ['pgdn', 'PgDn'], 35: ['end', 'End'], 36: ['home', 'Home'], 37: ['left', '←'], 38: ['up', '↑'], 39: ['right', '→'], 40: ['down', '↓'], 46: ['del', 'Del']}
for (let i = 1; i <= 12; i++) special[111 + i] = [`f${i}`, `F${i}`]
/// 键在键盘上的哪个位置：按扫描码认，跟输入法、键盘布局、按没按 Shift 都没关系。小键盘区的数字按到上面那排数字上。
const place = {0x56: 'shift'}
for (const [from, s] of [[0x02, '1234567890-='], [0x10, 'qwertyuiop[]'], [0x1e, "asdfghjkl;'`"], [0x2b, '\\zxcvbnm,./']]) [...s].forEach((c, i) => { place[from + i] = c })
const pad = {106: '8', 107: '=', 109: '-', 110: '.', 111: '/'}
for (let i = 0; i < 10; i++) pad[96 + i] = `${i}`
const span = (a, b) => Array.from({length: b - a + 1}, (_, i) => a + i)
const all = [...Object.keys(special).map(Number), ...span(48, 57), ...span(65, 90), ...span(96, 107), ...span(109, 111), ...span(186, 192), ...span(219, 222), 226]

module.exports = () => {
  const koffi = require('koffi'), u = koffi.load('user32.dll')
  const state = u.func('short __stdcall GetAsyncKeyState(int)'), lock = u.func('short __stdcall GetKeyState(int)'), front = u.func('void* __stdcall GetForegroundWindow()'), thread = u.func('uint __stdcall GetWindowThreadProcessId(void*, void*)')
  const layout = u.func('void* __stdcall GetKeyboardLayout(uint)'), scan = u.func('uint __stdcall MapVirtualKeyW(uint, uint)'), read = u.func('int __stdcall ToUnicodeEx(uint, uint, uint8*, uint16*, int, uint, void*)')
  koffi.struct('GUITHREADINFO', {size: 'uint', flags: 'uint', active: 'void*', focus: 'void*', capture: 'void*', menu: 'void*', move: 'void*', caret: 'void*', l: 'int', t: 'int', r: 'int', b: 'int'})
  const gui = u.func('int __stdcall GetGUIThreadInfo(uint, _Inout_ GUITHREADINFO*)'), style = u.func('int __stdcall GetWindowLongW(void*, int)'), kind = u.func('int __stdcall GetClassNameW(void*, uint16*, int)')
  const down = k => state(k) < 0, size = koffi.sizeof('GUITHREADINFO')
  let held = new Set(), fresh = true

  /// 光标在系统自带的密码框里。浏览器自己画的密码框，系统说不出来。
  function secret(id) {
    const g = {size, flags: 0, active: null, focus: null, capture: null, menu: null, move: null, caret: null, l: 0, t: 0, r: 0, b: 0}
    if (!gui(id, g) || !g.focus || !(style(g.focus, -16) & 0x20)) return false
    const s = new Uint16Array(64), n = kind(g.focus, s, 64); return /edit/i.test(String.fromCharCode(...s.subarray(0, n)))
  }
  /// 这个键在现在的键盘布局上打出来是什么。标志 4 是别动系统里的状态，不然会把正在打的重音符号吃掉。
  function letter(vk, id, shift, caps, alt) {
    const on = new Uint8Array(256), s = new Uint16Array(8)
    if (shift) on[16] = 0x80; if (caps) on[20] = 1; if (alt) on[17] = on[18] = 0x80
    const n = read(vk, scan(vk, 0), on, s, 8, 4, layout(id)); return n ? String.fromCharCode(...s.subarray(0, Math.abs(n))).replace(/[\0-\x20\x7f]/g, '') : ''
  }
  return {
    rest() { fresh = true; held = new Set() },
    /// 上次问过之后新按下去的键：key 是键盘上哪个位置的键，text 是要弹出来的字。
    poll() {
      const now = new Set(), hit = []
      for (const k of all) { const s = state(k); if (s < 0) now.add(k); if ((s < 0 || s & 1) && !held.has(k)) hit.push(k) }
      held = now
      if (fresh) { fresh = false; return [] }   // 刚打开时，以前按过的不算
      if (!hit.length) return []
      const id = thread(front(), null); if (secret(id)) return []
      const shift = down(16), ctrl = down(17), alt = down(18), win = down(91) || down(92), graph = ctrl && alt, caps = !!(lock(20) & 1)
      return hit.map(vk => {
        const char = letter(vk, id), [key, name] = special[vk] ?? [pad[vk] ?? place[scan(vk, 0) & 0xff] ?? char, letter(vk, id, shift, caps, graph)], mods = `${ctrl && !graph ? 'Ctrl+' : ''}${alt && !graph ? 'Alt+' : ''}${win ? 'Win+' : ''}`
        return {key, text: mods ? mods + (special[vk] ? name : char.toUpperCase()) : name || char || '?'}
      })
    },
  }
}
