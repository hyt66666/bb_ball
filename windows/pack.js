// 一大把毛的数据怎么交给显卡。

import * as THREE from './node_modules/three/build/three.module.js'

/// 几百万个数传给显卡以后，自己手里这份就扔掉，再叫它收一次垃圾：一直在画，没有闲下来的时候，等它自己收要等很久。显卡那份要是丢了，重新长一次，见 webglcontextrestored。
let tidy
/// hairs 记着每根毛从第几个点开始、分几段，两个数一根，画质调低时照着它少画几根。
export function pack(all, ix, hairs) {
  const g = new THREE.BufferGeometry(), once = (a, n) => new THREE.BufferAttribute(a, n).onUpload(function () { this.array = null; clearTimeout(tidy); tidy = setTimeout(() => globalThis.gc?.(), 500) })
  for (const k in all) g.setAttribute(k, once(...all[k]))
  g.setIndex(once(ix, 1)); g.computeBoundingSphere(); g.userData = {hairs, less: {}}; return g   // three 排先后要用这个球，数据扔了就算不出来了，先算好
}

/// 画质：低、中、高，和 main.js 里的名字对着。高就是全画；往下每 one 根毛只画一根，隔 skip 节连一段，剩下的画粗 fat 倍补上；fps 是一秒画几次，rabbit 是兔子按几倍大小画。
export const grades = [{one: 7, skip: 2, fat: 2.1, fps: 15, rabbit: 1}, {one: 3, skip: 1, fat: 1.5, fps: 20, rabbit: 1.5}, {one: 1, skip: 1, fat: 1, fps: 24, rabbit: 2}]

/// 换画质：毛的数据还是那一份，只换一张「画哪几根」的单子，用到才列。
export function dress(scene, grade) {
  scene.traverse(o => {
    const full = o.geometry?.userData.full ?? o.geometry, {hairs, less} = full?.userData ?? {}
    if (hairs) o.geometry = grade === 2 ? full : less[grade] ??= thin(full, hairs, grades[grade])
  })
}
function thin(full, hairs, {one, skip}) {
  const ix = new Run(Uint32Array), g = new THREE.BufferGeometry()
  for (let i = 0; i < hairs.length / 2; i++) {
    const v = hairs[i * 2], seg = hairs[i * 2 + 1] & 255, stay = hairs[i * 2 + 1] > 255
    // 挨着的 one 根里随便挑一根；老挑同一个位置的，剩下的毛会排成一道一道
    if (!stay && i % one !== (Math.imul(Math.floor(i / one) + 1, 0x9e3779b1) >>> 16) % one) continue
    for (let k = 0; k < seg;) { const n = stay ? k + 1 : Math.min(seg, k + skip), p = v + k * 2, q = v + n * 2; ix.push(p, p + 1, q, p + 1, q + 1, q); k = n }
  }
  for (const k in full.attributes) g.setAttribute(k, full.attributes[k])
  g.setIndex(new THREE.BufferAttribute(ix.done(), 1)); g.boundingSphere = full.boundingSphere; g.userData = {full}; return g
}

/// 能一直往后加的一串数，不够长了就接长一倍，攒完了把多的剪掉。
export class Run {
  constructor(Kind) { this.a = new Kind(1 << 12); this.n = 0 }
  long(n) { this.a = new this.a.constructor(this.a.buffer.transfer(n * this.a.BYTES_PER_ELEMENT)) }
  push(...x) { if (this.n + x.length > this.a.length) this.long(this.a.length * 2); for (const v of x) this.a[this.n++] = v }
  done() { this.long(this.n); return this.a }
}
