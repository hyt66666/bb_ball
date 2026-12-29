// 毛的长度：一根滑杆，一边拖一边生效。Mac 版在 Sources/Palette.swift。

const len = document.getElementById('len'), back = document.getElementById('back')
const go = () => { back.disabled = +len.value === 1; window.pet?.trim(+len.value) }
len.oninput = go
back.onclick = () => { len.value = 1; go() }
window.pet?.picked(({now, range}) => { [len.min, len.max] = range; len.value = now; back.disabled = now === 1 })
