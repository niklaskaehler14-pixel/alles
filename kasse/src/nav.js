// Rasterbasierte Wegfindung (A*) mit Pfadglättung für Kunden und Passanten.
import * as THREE from 'three';

export class NavGrid {
  constructor(minX, maxX, minZ, maxZ, cell = 0.35) {
    Object.assign(this, { minX, minZ, cell });
    this.w = Math.ceil((maxX - minX) / cell);
    this.h = Math.ceil((maxZ - minZ) / cell);
    this.blocked = new Uint8Array(this.w * this.h);
  }
  idx(x, z) { return z * this.w + x; }
  cellOf(px, pz) { return [Math.floor((px - this.minX) / this.cell), Math.floor((pz - this.minZ) / this.cell)]; }
  center(cx, cz) { return new THREE.Vector2(this.minX + (cx + 0.5) * this.cell, this.minZ + (cz + 0.5) * this.cell); }
  // Rechteck sperren, mit Sicherheitsabstand
  block(x0, x1, z0, z1, pad = 0.28) {
    const [a, b] = this.cellOf(Math.min(x0, x1) - pad, Math.min(z0, z1) - pad);
    const [c, d] = this.cellOf(Math.max(x0, x1) + pad, Math.max(z0, z1) + pad);
    for (let z = Math.max(0, b); z <= Math.min(this.h - 1, d); z++) for (let x = Math.max(0, a); x <= Math.min(this.w - 1, c); x++) this.blocked[this.idx(x, z)] = 1;
  }
  free(x, z) { return x >= 0 && z >= 0 && x < this.w && z < this.h && !this.blocked[this.idx(x, z)]; }
  freeAt(px, pz) { const [x, z] = this.cellOf(px, pz); return this.free(x, z); }
  nearestFree(cx, cz) {
    if (this.free(cx, cz)) return [cx, cz];
    for (let r = 1; r < 12; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) === r && this.free(cx + dx, cz + dz)) return [cx + dx, cz + dz];
    }
    return [cx, cz];
  }
  lineFree(a, b) {
    const d = a.distanceTo(b), n = Math.ceil(d / (this.cell * 0.5));
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (!this.freeAt(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)) return false;
    }
    return true;
  }
  findPath(from, to) {
    const [sx, sz] = this.nearestFree(...this.cellOf(from.x, from.y));
    const [tx, tz] = this.nearestFree(...this.cellOf(to.x, to.y));
    const start = this.idx(sx, sz), goal = this.idx(tx, tz);
    const g = new Float32Array(this.w * this.h).fill(Infinity);
    const came = new Int32Array(this.w * this.h).fill(-1);
    const closed = new Uint8Array(this.w * this.h);
    const heap = new MinHeap();
    g[start] = 0; heap.push(start, 0);
    const D = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
    let found = false, iter = 0;
    while (heap.size && iter++ < 60000) {
      const cur = heap.pop();
      if (cur === goal) { found = true; break; }
      if (closed[cur]) continue;
      closed[cur] = 1;
      const cx = cur % this.w, cz = (cur / this.w) | 0;
      for (const [dx, dz, c] of D) {
        const nx = cx + dx, nz = cz + dz;
        if (!this.free(nx, nz)) continue;
        if (dx && dz && (!this.free(cx + dx, cz) || !this.free(cx, cz + dz))) continue;
        const ni = this.idx(nx, nz), ng = g[cur] + c;
        if (ng < g[ni]) { g[ni] = ng; came[ni] = cur; heap.push(ni, ng + Math.hypot(nx - tx, nz - tz)); }
      }
    }
    if (!found) return [to.clone()];
    const cells = [];
    for (let c = goal; c !== -1; c = came[c]) cells.unshift(c);
    let pts = cells.map((c) => this.center(c % this.w, (c / this.w) | 0));
    pts[pts.length - 1] = to.clone();
    // Glätten: Punkte überspringen, solange die Sicht frei ist
    const out = [];
    let a = from.clone(), i = 0;
    while (i < pts.length - 1) {
      let j = pts.length - 1;
      while (j > i + 1 && !this.lineFree(a, pts[j])) j--;
      out.push(pts[j]); a = pts[j]; i = j;
    }
    if (!out.length) out.push(to.clone());
    return out;
  }
}

class MinHeap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(k, v) {
    const a = this.k, b = this.v; a.push(k); b.push(v);
    let i = a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (b[p] <= b[i]) break; [a[p], a[i]] = [a[i], a[p]]; [b[p], b[i]] = [b[i], b[p]]; i = p; }
  }
  pop() {
    const a = this.k, b = this.v, top = a[0], lk = a.pop(), lv = b.pop();
    if (a.length) {
      a[0] = lk; b[0] = lv;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < a.length && b[l] < b[m]) m = l;
        if (r < a.length && b[r] < b[m]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]]; [b[m], b[i]] = [b[i], b[m]]; i = m;
      }
    }
    return top;
  }
}
