// Knautschzone – Soft-Body-Physik (Knoten-Balken-Modell)
// Jedes Fahrzeug besteht aus Massepunkten (Knoten), die durch Federbalken
// verbunden sind. Balken verformen sich plastisch und reißen bei Überlast.
// Reines JavaScript ohne Abhängigkeiten, damit es auch in Node testbar ist.

export const G = 9.81;

export const CAR = { nx: 3, ny: 3, nz: 7, halfW: 0.9, halfL: 2.2, yb: 0.42 };

// Dachlinie (Höhe der Oberkante) entlang der Fahrzeuglänge Z
export function roofHeight(Z) {
  if (Z > 1.5) return 0.98 - (Z - 1.5) * 0.12;            // Motorhaube
  if (Z > 0.75) return 1.42 + (0.98 - 1.42) * ((Z - 0.75) / 0.75); // Frontscheibe
  if (Z > -0.95) return 1.42;                              // Dach
  if (Z > -1.6) return 1.42 + (1.04 - 1.42) * ((-0.95 - Z) / 0.65); // Heckscheibe
  return 1.04;                                             // Kofferraum
}

export function makeOBB(center, axes, half, mu = 0.8) {
  return { c: center.slice(), ax: axes.map((a) => a.slice()), h: half.slice(), mu, br: Math.hypot(half[0], half[1], half[2]) };
}

export class SoftBody {
  constructor(nodes, beams) {
    const n = nodes.length;
    this.n = n;
    this.x = new Float64Array(n * 3);
    this.v = new Float64Array(n * 3);
    this.f = new Float64Array(n * 3);
    this.m = new Float64Array(n);
    this.r = new Float64Array(n);   // Kontaktradius Boden/Welt
    this.cr = new Float64Array(n);  // Kontaktradius gegen andere Fahrzeuge
    this.wheel = new Int8Array(n).fill(-1);
    nodes.forEach((nd, i) => {
      this.x[i * 3] = nd.x; this.x[i * 3 + 1] = nd.y; this.x[i * 3 + 2] = nd.z;
      this.m[i] = nd.m; this.r[i] = nd.r; this.cr[i] = nd.cr; this.wheel[i] = nd.wheel ?? -1;
    });
    const b = beams.length;
    this.nb = b;
    this.ba = new Int32Array(b); this.bb = new Int32Array(b);
    this.rest = new Float64Array(b); this.rest0 = new Float64Array(b);
    this.k = new Float64Array(b); this.c = new Float64Array(b);
    this.yieldS = new Float64Array(b); this.tear = new Float64Array(b);
    this.isBody = new Uint8Array(b); this.broken = new Uint8Array(b);
    beams.forEach((bm, i) => {
      this.ba[i] = bm.a; this.bb[i] = bm.b;
      const L = this.dist(bm.a, bm.b);
      this.rest[i] = L; this.rest0[i] = L;
      this.k[i] = bm.kAbs ?? bm.K / L; this.c[i] = bm.c;
      this.yieldS[i] = bm.yieldS; this.tear[i] = bm.tear; this.isBody[i] = bm.body ? 1 : 0;
    });
    this.ctrl = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };
    this.driveF = 0;
    this.impact = 0;      // plastische Verformung seit letztem Auslesen
    this.scrape = 0;
    this.slip = new Float64Array(4);
    this.basis = { c: [0, 0, 0], f: [0, 0, 1], r: [1, 0, 0], u: [0, 1, 0], vel: [0, 0, 0] };
    this.wheelDir = [[0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1]];
    this.steerAngle = 0;
  }
  dist(a, b) {
    const x = this.x;
    return Math.hypot(x[b * 3] - x[a * 3], x[b * 3 + 1] - x[a * 3 + 1], x[b * 3 + 2] - x[a * 3 + 2]);
  }
  damage() {
    let s = 0, cnt = 0;
    for (let i = 0; i < this.nb; i++) {
      if (!this.isBody[i]) continue;
      cnt++;
      s += this.broken[i] ? 0.5 : Math.abs(this.rest[i] - this.rest0[i]) / this.rest0[i];
    }
    return cnt ? Math.min(1, (s / cnt) * 6) : 0;
  }
  setVelocity(vx, vy, vz) {
    for (let i = 0; i < this.n; i++) { this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz; }
  }
}

// Erzeugt ein Fahrzeug. Rückgabe: SoftBody mit Zusatzinfos in body.info
export function buildCar(opts = {}) {
  const { x: px = 0, y: py = 0, z: pz = 0, yaw = 0, stiffness = 1, mass = 1250 } = opts;
  const { nx, ny, nz, halfW, halfL, yb } = CAR;
  const nodes = [];
  const topH = [];
  const lat = (i, j, k) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) topH.push(roofHeight(-halfL + (k * 2 * halfL) / (nz - 1)));
  const nm = mass / (nx * ny * nz);
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const X = -halfW + (i * 2 * halfW) / (nx - 1);
        const Z = -halfL + (k * 2 * halfL) / (nz - 1);
        const Y = yb + (j / (ny - 1)) * (topH[k] - yb);
        nodes.push({ x: X, y: Y, z: Z, m: nm, r: 0.07, cr: 0.26 });
      }
  const latticeCount = nodes.length;
  const wheelPos = [[-0.8, 1.35], [0.8, 1.35], [-0.8, -1.35], [0.8, -1.35]];
  wheelPos.forEach(([X, Z], w) => nodes.push({ x: X, y: 0.34, z: Z, m: 22, r: 0.34, cr: 0.36, wheel: w }));

  const beams = [];
  const K = 2.6e5 * stiffness;
  for (let a = 0; a < latticeCount; a++)
    for (let b = a + 1; b < latticeCount; b++) {
      const ia = a % nx, ja = Math.floor(a / nx) % ny, ka = Math.floor(a / (nx * ny));
      const ib = b % nx, jb = Math.floor(b / nx) % ny, kb = Math.floor(b / (nx * ny));
      if (Math.abs(ia - ib) <= 1 && Math.abs(ja - jb) <= 1 && Math.abs(ka - kb) <= 1)
        beams.push({ a, b, K, c: 320, yieldS: 0.022, tear: 0.45, body: true });
    }
  // Radaufhängung: Radknoten weich mit nahen Karosserieknoten verbunden
  for (let w = 0; w < 4; w++) {
    const wi = latticeCount + w;
    const W = nodes[wi];
    for (let a = 0; a < latticeCount; a++) {
      const N = nodes[a];
      const j = Math.floor(a / nx) % ny;
      if (j > 1) continue;
      if (Math.sign(N.x) === -Math.sign(W.x)) continue;
      const d = Math.hypot(N.x - W.x, N.y - W.y, N.z - W.z);
      if (d < 1.3) beams.push({ a, b: wi, kAbs: 3.2e4, c: 1400, yieldS: 0.18, tear: 0.6, body: false });
    }
  }
  // Transformation in Weltlage
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  for (const nd of nodes) {
    const X = nd.x, Z = nd.z;
    nd.x = px + X * cy + Z * sy;
    nd.z = pz - X * sy + Z * cy;
    nd.y += py;
  }
  const body = new SoftBody(nodes, beams);
  const front = [], rear = [], left = [], right = [];
  for (let j = 0; j < ny; j++)
    for (let k = 0; k < nz; k++) { left.push(lat(0, j, k)); right.push(lat(nx - 1, j, k)); }
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) { front.push(lat(i, j, nz - 1)); rear.push(lat(i, j, 0)); }
  body.info = { lat, latticeCount, topH, front, rear, left, right, wheels: [0, 1, 2, 3].map((w) => latticeCount + w) };
  computeBasis(body);
  return body;
}

function avg(b, list, out) {
  out[0] = out[1] = out[2] = 0;
  for (const i of list) { out[0] += b.x[i * 3]; out[1] += b.x[i * 3 + 1]; out[2] += b.x[i * 3 + 2]; }
  out[0] /= list.length; out[1] /= list.length; out[2] /= list.length;
  return out;
}
function norm(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; return v; }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }

const _a = [0, 0, 0], _b = [0, 0, 0];
export function computeBasis(b) {
  const info = b.info, B = b.basis;
  avg(b, info.front, _a); avg(b, info.rear, _b);
  const f = norm([_a[0] - _b[0], _a[1] - _b[1], _a[2] - _b[2]]);
  avg(b, info.right, _a); avg(b, info.left, _b);
  let r = [_a[0] - _b[0], _a[1] - _b[1], _a[2] - _b[2]];
  const u = norm(cross(f, r));
  r = norm(cross(u, f));
  let cx = 0, cy = 0, cz = 0, vx = 0, vy = 0, vz = 0, M = 0;
  for (let i = 0; i < info.latticeCount; i++) {
    const m = b.m[i];
    cx += b.x[i * 3] * m; cy += b.x[i * 3 + 1] * m; cz += b.x[i * 3 + 2] * m;
    vx += b.v[i * 3] * m; vy += b.v[i * 3 + 1] * m; vz += b.v[i * 3 + 2] * m; M += m;
  }
  B.c = [cx / M, cy / M, cz / M]; B.vel = [vx / M, vy / M, vz / M];
  B.f = f; B.r = r; B.u = u;
  B.speed = B.vel[0] * f[0] + B.vel[1] * f[1] + B.vel[2] * f[2];
  const s = b.steerAngle, cs = Math.cos(s), sn = Math.sin(s);
  const fw = [f[0] * cs + r[0] * sn, f[1] * cs + r[1] * sn, f[2] * cs + r[2] * sn];
  b.wheelDir[0] = fw; b.wheelDir[1] = fw; b.wheelDir[2] = f; b.wheelDir[3] = f;
  return B;
}

// Punkt in Fahrzeugkoordinaten (Ruhelage) -> Gewichte der 8 umgebenden Gitterknoten
export function skinWeights(X, Y, Z) {
  const { nx, ny, nz, halfW, halfL, yb } = CAR;
  const lat = (i, j, k) => (k * ny + j) * nx + i;
  const fx = ((X + halfW) / (2 * halfW)) * (nx - 1);
  const fz = ((Z + halfL) / (2 * halfL)) * (nz - 1);
  const i0 = Math.min(nx - 2, Math.max(0, Math.floor(fx))), u = fx - i0;
  const k0 = Math.min(nz - 2, Math.max(0, Math.floor(fz))), w = fz - k0;
  const t0 = roofHeight(-halfL + (k0 * 2 * halfL) / (nz - 1));
  const t1 = roofHeight(-halfL + ((k0 + 1) * 2 * halfL) / (nz - 1));
  const yt = t0 + (t1 - t0) * w;
  const fy = ((Y - yb) / (yt - yb)) * (ny - 1);
  const j0 = Math.min(ny - 2, Math.max(0, Math.floor(fy))), v = fy - j0;
  const idx = [], wt = [];
  for (let dk = 0; dk < 2; dk++)
    for (let dj = 0; dj < 2; dj++)
      for (let di = 0; di < 2; di++) {
        idx.push(lat(i0 + di, j0 + dj, k0 + dk));
        wt.push((di ? u : 1 - u) * (dj ? v : 1 - v) * (dk ? w : 1 - w));
      }
  return { idx, wt };
}

// ---------------- Simulation ----------------

function contact(b, i, nx, ny, nz, pen, mu, dt) {
  const o = i * 3, x = b.x, v = b.v;
  x[o] += nx * pen; x[o + 1] += ny * pen; x[o + 2] += nz * pen;
  const vn = v[o] * nx + v[o + 1] * ny + v[o + 2] * nz;
  let jn = 0;
  if (vn < 0) {
    v[o] -= nx * vn; v[o + 1] -= ny * vn; v[o + 2] -= nz * vn;
    jn = -vn;
  }
  const w = b.wheel[i];
  if (w >= 0) { tire(b, i, w, nx, ny, nz, jn, mu, dt); return; }
  // Gleitreibung der Karosserie
  const tx = v[o], ty = v[o + 1], tz = v[o + 2];
  const tl = Math.hypot(tx, ty, tz);
  if (tl > 1e-6) {
    const dv = Math.min(tl, mu * jn);
    v[o] -= (tx / tl) * dv; v[o + 1] -= (ty / tl) * dv; v[o + 2] -= (tz / tl) * dv;
    if (tl > 2 && jn > 0) b.scrape += jn * tl * b.m[i];
  }
}

function tire(b, i, w, nx, ny, nz, jn, mu, dt) {
  const o = i * 3, v = b.v, m = b.m[i];
  const d = b.wheelDir[w];
  let fx = d[0], fy = d[1], fz = d[2];
  const dn = fx * nx + fy * ny + fz * nz;
  fx -= nx * dn; fy -= ny * dn; fz -= nz * dn;
  const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
  const sx = ny * fz - nz * fy, sy = nz * fx - nx * fz, sz = nx * fy - ny * fx;
  const vf = v[o] * fx + v[o + 1] * fy + v[o + 2] * fz;
  const vs = v[o] * sx + v[o + 1] * sy + v[o + 2] * sz;
  const rear = w >= 2;
  const c = b.ctrl;
  let dvL = 0;
  if (rear) dvL += (b.driveF * 0.5 * dt) / m;
  if (c.brake > 0) {
    const cap = (16000 * 0.25 * c.brake * dt) / m;
    dvL -= Math.sign(vf) * Math.min(Math.abs(vf), cap);
  }
  if (rear && c.handbrake) dvL = -vf;
  dvL -= Math.sign(vf) * Math.min(Math.abs(vf), 0.015 * jn);
  let dvS = -vs;
  let limit = mu * 1.05 * jn;
  if (rear && c.handbrake) limit *= 0.5;
  const mag = Math.hypot(dvL, dvS);
  b.slip[w] = Math.max(b.slip[w], mag > limit && jn > 0 ? Math.min(1, (mag - limit) / (limit + 1e-3) * 0.2) : 0);
  if (mag > limit) { const s = limit / mag; dvL *= s; dvS *= s; }
  v[o] += fx * dvL + sx * dvS; v[o + 1] += fy * dvL + sy * dvS; v[o + 2] += fz * dvL + sz * dvS;
}

function collideOBB(b, i, ob, dt) {
  const o = i * 3, r = b.r[i];
  const dx = b.x[o] - ob.c[0], dy = b.x[o + 1] - ob.c[1], dz = b.x[o + 2] - ob.c[2];
  if (dx * dx + dy * dy + dz * dz > (ob.br + r) * (ob.br + r)) return;
  const l = [0, 0, 0], q = [0, 0, 0];
  let outside = false;
  for (let a = 0; a < 3; a++) {
    const A = ob.ax[a];
    l[a] = dx * A[0] + dy * A[1] + dz * A[2];
    q[a] = Math.max(-ob.h[a], Math.min(ob.h[a], l[a]));
    if (q[a] !== l[a]) outside = true;
  }
  let n0, n1, n2, pen;
  if (outside) {
    const e0 = l[0] - q[0], e1 = l[1] - q[1], e2 = l[2] - q[2];
    const dist = Math.hypot(e0, e1, e2);
    if (dist >= r || dist < 1e-9) return;
    n0 = e0 / dist; n1 = e1 / dist; n2 = e2 / dist; pen = r - dist;
  } else {
    let best = 0, bd = Infinity;
    for (let a = 0; a < 3; a++) { const dd = ob.h[a] - Math.abs(l[a]); if (dd < bd) { bd = dd; best = a; } }
    n0 = n1 = n2 = 0;
    const s = l[best] >= 0 ? 1 : -1;
    if (best === 0) n0 = s; else if (best === 1) n1 = s; else n2 = s;
    pen = bd + r;
  }
  const A = ob.ax;
  const nx = n0 * A[0][0] + n1 * A[1][0] + n2 * A[2][0];
  const ny = n0 * A[0][1] + n1 * A[1][1] + n2 * A[2][1];
  const nz = n0 * A[0][2] + n1 * A[1][2] + n2 * A[2][2];
  contact(b, i, nx, ny, nz, pen, ob.mu, dt);
}

function collideBodies(A, B) {
  // Grobtest über Bounding-Kugeln
  const ca = A.basis.c, cb = B.basis.c;
  if (Math.hypot(ca[0] - cb[0], ca[1] - cb[1], ca[2] - cb[2]) > 6.5) return;
  for (let i = 0; i < A.n; i++) {
    const oi = i * 3;
    for (let j = 0; j < B.n; j++) {
      const oj = j * 3;
      const dx = B.x[oj] - A.x[oi], dy = B.x[oj + 1] - A.x[oi + 1], dz = B.x[oj + 2] - A.x[oi + 2];
      const R = A.cr[i] + B.cr[j];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= R * R || d2 < 1e-12) continue;
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d;
      const ia = 1 / A.m[i], ib = 1 / B.m[j], s = ia + ib;
      const pen = R - d;
      A.x[oi] -= nx * pen * ia / s; A.x[oi + 1] -= ny * pen * ia / s; A.x[oi + 2] -= nz * pen * ia / s;
      B.x[oj] += nx * pen * ib / s; B.x[oj + 1] += ny * pen * ib / s; B.x[oj + 2] += nz * pen * ib / s;
      const rvx = B.v[oj] - A.v[oi], rvy = B.v[oj + 1] - A.v[oi + 1], rvz = B.v[oj + 2] - A.v[oi + 2];
      const vn = rvx * nx + rvy * ny + rvz * nz;
      if (vn < 0) {
        const jimp = -vn / s;
        A.v[oi] -= nx * jimp * ia; A.v[oi + 1] -= ny * jimp * ia; A.v[oi + 2] -= nz * jimp * ia;
        B.v[oj] += nx * jimp * ib; B.v[oj + 1] += ny * jimp * ib; B.v[oj + 2] += nz * jimp * ib;
        // Reibung zwischen den Fahrzeugen
        const tx = rvx - nx * vn, ty = rvy - ny * vn, tz = rvz - nz * vn;
        const tl = Math.hypot(tx, ty, tz);
        if (tl > 1e-6) {
          const jt = Math.min(tl / s, 0.4 * jimp);
          A.v[oi] += (tx / tl) * jt * ia; A.v[oi + 1] += (ty / tl) * jt * ia; A.v[oi + 2] += (tz / tl) * jt * ia;
          B.v[oj] -= (tx / tl) * jt * ib; B.v[oj + 1] -= (ty / tl) * jt * ib; B.v[oj + 2] -= (tz / tl) * jt * ib;
        }
      }
    }
  }
}

export function step(bodies, world, dt) {
  for (const b of bodies) {
    computeBasis(b);
    const { x, v, f, m } = b;
    for (let i = 0; i < b.n; i++) { f[i * 3] = 0; f[i * 3 + 1] = -G * m[i]; f[i * 3 + 2] = 0; }
    // Balkenkräfte mit Plastizität
    for (let e = 0; e < b.nb; e++) {
      if (b.broken[e]) continue;
      const a = b.ba[e] * 3, c = b.bb[e] * 3;
      const dx = x[c] - x[a], dy = x[c + 1] - x[a + 1], dz = x[c + 2] - x[a + 2];
      const L = Math.hypot(dx, dy, dz);
      if (L < 1e-9) continue;
      const nx = dx / L, ny = dy / L, nz = dz / L;
      let rest = b.rest[e];
      const ext = L - rest;
      const ys = b.yieldS[e] * b.rest0[e];
      if (ext > ys || ext < -ys) {
        const nr = L - Math.sign(ext) * ys;
        const r0 = b.rest0[e];
        b.impact += Math.abs(nr - rest);
        rest = Math.max(r0 * 0.25, nr);
        if (rest > r0 * (1 + b.tear[e])) { b.broken[e] = 1; b.impact += 0.3; continue; }
        b.rest[e] = rest;
      }
      const vr = (v[c] - v[a]) * nx + (v[c + 1] - v[a + 1]) * ny + (v[c + 2] - v[a + 2]) * nz;
      const F = b.k[e] * (L - rest) + b.c[e] * vr;
      f[a] += F * nx; f[a + 1] += F * ny; f[a + 2] += F * nz;
      f[c] -= F * nx; f[c + 1] -= F * ny; f[c + 2] -= F * nz;
    }
    // Luftwiderstand
    const vel = b.basis.vel, sp = Math.hypot(vel[0], vel[1], vel[2]);
    if (sp > 0.1) {
      let M = 0; for (let i = 0; i < b.n; i++) M += m[i];
      const k = (0.42 * sp) / M;
      for (let i = 0; i < b.n; i++) {
        f[i * 3] -= k * vel[0] * m[i]; f[i * 3 + 1] -= k * vel[1] * m[i]; f[i * 3 + 2] -= k * vel[2] * m[i];
      }
    }
    for (let i = 0; i < b.n; i++) {
      const o = i * 3, im = dt / m[i];
      v[o] += f[o] * im; v[o + 1] += f[o + 1] * im; v[o + 2] += f[o + 2] * im;
      x[o] += v[o] * dt; x[o + 1] += v[o + 1] * dt; x[o + 2] += v[o + 2] * dt;
    }
    // Kontakte mit Boden und statischer Welt
    for (let i = 0; i < b.n; i++) {
      const o = i * 3;
      const pen = b.r[i] - (x[o + 1] - world.groundY);
      if (pen > 0) contact(b, i, 0, 1, 0, pen, world.groundMu(x[o], x[o + 2]), dt);
      for (const ob of world.obbs) collideOBB(b, i, ob, dt);
    }
  }
  for (let a = 0; a < bodies.length; a++)
    for (let c = a + 1; c < bodies.length; c++) collideBodies(bodies[a], bodies[c]);
}

// Motor-/Lenklogik pro Bild (nicht pro Teilschritt)
export function applyDriver(b, input, frameDt) {
  const sp = b.basis.speed;
  const c = b.ctrl;
  c.handbrake = input.handbrake ? 1 : 0;
  c.brake = 0; c.throttle = 0;
  if (input.up) c.throttle = 1;
  if (input.down) { if (sp > 0.8) c.brake = 1; else c.throttle = -0.55; }
  if (input.up && sp < -0.8) { c.throttle = 0; c.brake = 1; }
  const as = Math.max(Math.abs(sp), 0.5);
  b.driveF = c.throttle >= 0 ? c.throttle * Math.min(9000, 165000 / as) : c.throttle * 6000;
  if (c.throttle < 0 && sp < -12) b.driveF = 0;
  const maxSteer = 0.58 / (1 + Math.abs(sp) / 16);
  const target = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const rate = 2.6 * frameDt;
  const want = target * maxSteer;
  b.steerAngle += Math.max(-rate, Math.min(rate, want - b.steerAngle));
}
