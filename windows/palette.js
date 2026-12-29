// 调色盘：上面的方块挑深浅和鲜艳，下面的彩条挑色相，也能点现成的、填色号。一边拖一边生效。Mac 上用的是系统自带的。

const $ = id => document.getElementById(id), clamp = x => Math.min(1, Math.max(0, x)), text = c => '#' + c.toString(16).padStart(6, '0')
let h = 0, s = 0, v = 1   // 色相、鲜艳、亮，都是 0 到 1

const mix = () => [5, 3, 1].reduce((c, n) => { const k = (n + h * 6) % 6; return c * 256 + Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))) }, 0)
function split(c) {
  const [r, g, b] = [c >> 16, c >> 8 & 255, c & 255].map(x => x / 255), top = Math.max(r, g, b), d = top - Math.min(r, g, b)
  v = top; s = top ? d / top : 0
  if (d) h = ((top === r ? (g - b) / d : top === g ? 2 + (b - r) / d : 4 + (r - g) / d) / 6 + 1) % 1   // 灰的没有色相，留着原来的
}
function draw(typing) {
  const c = text(mix())
  $('field').style.setProperty('--pure', `hsl(${h * 360} 100% 50%)`)
  Object.assign($('field').firstChild.style, {left: `${s * 100}%`, top: `${(1 - v) * 100}%`, background: c})
  Object.assign($('hue').firstChild.style, {left: `${h * 100}%`, background: `hsl(${h * 360} 100% 50%)`})
  $('now').style.background = c; if (!typing) $('hex').value = c
}
const pick = typing => { draw(typing); window.pet?.pick(mix()) }

function drag(box, f) {
  const go = e => { const r = box.getBoundingClientRect(); f(clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height)); pick() }
  box.onpointerdown = e => { box.setPointerCapture(e.pointerId); go(e) }
  box.onpointermove = e => { if (box.hasPointerCapture(e.pointerId)) go(e) }
}
drag($('field'), (x, y) => { s = x; v = 1 - y })
drag($('hue'), x => { h = Math.min(x, 0.9999) })
/// 现成的几个：字的，眼睛的。
const ready = {color: [0xffffff, 0x26262b, 0xe5383b, 0xf5852a, 0xf7c325, 0x2fa84f, 0x2f6df6, 0x8b4fe0, 0xee4f86], eye: [0xa9683f, 0xc98a2b, 0x8a9a3c, 0x4f9a5b, 0x3aa6a0, 0x3f8fe0, 0x8b5fd6, 0xd8434a, 0x8a94a3]}
const offer = key => { $('ready').replaceChildren(); for (const c of ready[key]) {
  const b = document.createElement('button'); b.style.background = b.title = text(c); b.onclick = () => { split(c); pick() }; $('ready').append(b)
} }
$('hex').oninput = () => { const m = /^#?([0-9a-f]{6})$/i.exec($('hex').value.trim()); if (m) { split(parseInt(m[1], 16)); pick(true) } }
$('hex').onblur = () => draw()
window.pet?.picked(({key, now}) => { offer(key); split(now); draw() })
