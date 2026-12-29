// 一大把毛的数据怎么交给显卡。

import * as THREE from './node_modules/three/build/three.module.js'

/// 几百万个数传给显卡以后，自己手里这份就扔掉，再叫它收一次垃圾：一直在画，没有闲下来的时候，等它自己收要等很久。显卡那份要是丢了，重新长一次，见 webglcontextrestored。
let tidy
export function pack(all, ix) {
  const g = new THREE.BufferGeometry(), once = (a, n) => new THREE.BufferAttribute(a, n).onUpload(function () { this.array = null; clearTimeout(tidy); tidy = setTimeout(() => globalThis.gc?.(), 500) })
  for (const k in all) g.setAttribute(k, once(...all[k]))
  g.setIndex(once(ix, 1)); g.computeBoundingSphere(); return g   // three 排先后要用这个球，数据扔了就算不出来了，先算好
}

/// 能一直往后加的一串数，不够长了就接长一倍，攒完了把多的剪掉。
export class Run {
  constructor(Kind) { this.a = new Kind(1 << 12); this.n = 0 }
  long(n) { this.a = new this.a.constructor(this.a.buffer.transfer(n * this.a.BYTES_PER_ELEMENT)) }
  push(...x) { if (this.n + x.length > this.a.length) this.long(this.a.length * 2); for (const v of x) this.a[this.n++] = v }
  done() { this.long(this.n); return this.a }
}
