// Autos (prozedural modelliert) und Straßenverkehr mit Ampel.
import * as THREE from 'three';
import { mergeStatic } from './optimize.js';

const PAINTS = ['#b3122e', '#1f3f73', '#e8e8e8', '#1b1b1d', '#7c858f', '#2d5a3d', '#c9b37e', '#0e6aa8', '#e0a01c', '#5b1f2b', '#f2f2f2', '#3b3f46'];
const glassMat = new THREE.MeshPhysicalMaterial({ color: '#0d141c', metalness: 0.2, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.88 });
const tireMat = new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.9 });
const rimMat = new THREE.MeshStandardMaterial({ color: '#c8ccd1', metalness: 0.95, roughness: 0.25 });
const trimMat = new THREE.MeshStandardMaterial({ color: '#111', roughness: 0.6 });
const headMat = new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#fff6dd', emissiveIntensity: 1.2, roughness: 0.1 });
const tailMat = new THREE.MeshStandardMaterial({ color: '#600', emissive: '#ff1a1a', emissiveIntensity: 0.9, roughness: 0.2 });
const plateMat = new THREE.MeshStandardMaterial({ color: '#f4f4f0', roughness: 0.5 });

function bodyShape(type) {
  const s = new THREE.Shape();
  const L = type === 'van' ? 2.35 : 2.15;
  s.moveTo(-L, 0.33);
  s.lineTo(-1.73, 0.33); s.absarc(-1.35, 0.33, 0.38, Math.PI, 0, true);
  s.lineTo(0.97, 0.33); s.absarc(1.35, 0.33, 0.38, Math.PI, 0, true);
  s.lineTo(L - 0.05, 0.33); s.quadraticCurveTo(L + 0.05, 0.36, L + 0.05, 0.6);
  s.lineTo(L, 0.8); s.quadraticCurveTo(1.6, 0.92, 1.15, 0.97);
  s.lineTo(-L + 0.15, 1.0); s.quadraticCurveTo(-L, 0.98, -L - 0.03, 0.85);
  s.lineTo(-L - 0.05, 0.5); s.quadraticCurveTo(-L - 0.03, 0.34, -L, 0.33);
  return s;
}
function cabinShape(type) {
  const s = new THREE.Shape();
  if (type === 'van') {
    s.moveTo(1.2, 0.96); s.lineTo(0.55, 1.62); s.lineTo(-2.2, 1.66); s.lineTo(-2.25, 0.98);
  } else if (type === 'kombi') {
    s.moveTo(1.12, 0.96); s.lineTo(0.42, 1.42); s.lineTo(-1.85, 1.44); s.lineTo(-2.05, 0.99);
  } else {
    s.moveTo(1.12, 0.96); s.lineTo(0.45, 1.42); s.lineTo(-0.85, 1.45); s.lineTo(-1.75, 1.03); s.lineTo(-1.8, 0.99);
  }
  return s;
}

export function makeCar(color, type) {
  type ??= ['limo', 'kombi', 'limo', 'van'][Math.floor(Math.random() * 4)];
  color ??= PAINTS[Math.floor(Math.random() * PAINTS.length)];
  const g = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ color, metalness: 0.55, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08 });
  const W = 1.74;
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(bodyShape(type), { depth: W - 0.16, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.07, bevelSegments: 4, curveSegments: 18 }).translate(0, 0, -(W - 0.16) / 2), paint);
  body.castShadow = true; body.receiveShadow = true; g.add(body);
  const cab = new THREE.Mesh(new THREE.ExtrudeGeometry(cabinShape(type), { depth: W - 0.42, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 3, curveSegments: 8 }).translate(0, 0, -(W - 0.42) / 2), glassMat);
  cab.castShadow = true; g.add(cab);
  // Dach und Säulen in Wagenfarbe
  const roofLen = type === 'van' ? 2.6 : type === 'kombi' ? 2.15 : 1.25;
  const roofX = type === 'van' ? -0.82 : type === 'kombi' ? -0.72 : -0.2;
  const roofY = type === 'van' ? 1.66 : 1.45;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(roofLen, 0.05, W - 0.34), paint); roof.position.set(roofX, roofY + 0.04, 0); roof.castShadow = true; g.add(roof);
  for (const s of [-1, 1]) {
    const pil = new THREE.Mesh(new THREE.BoxGeometry(0.1, roofY - 0.98, 0.03), paint); pil.position.set(-0.25, (roofY + 0.98) / 2, s * (W / 2 - 0.19)); g.add(pil);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.16), paint); mirror.position.set(0.95, 1.02, s * (W / 2 + 0.04)); g.add(mirror);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 0.02), trimMat); handle.position.set(0.2, 0.88, s * (W / 2 + 0.005)); g.add(handle);
  }
  // Räder
  const tireGeo = new THREE.CylinderGeometry(0.33, 0.33, 0.22, 28).rotateX(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.23, 12).rotateX(Math.PI / 2);
  g.userData.wheels = [];
  for (const x of [-1.35, 1.35]) for (const s of [-1, 1]) {
    const w = new THREE.Group(); w.position.set(x, 0.33, s * (W / 2 - 0.12));
    const t = new THREE.Mesh(tireGeo, tireMat); t.castShadow = true; w.add(t);
    const r = new THREE.Mesh(rimGeo, rimMat); w.add(r);
    for (let i = 0; i < 5; i++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.36, 0.02), rimMat); sp.rotation.z = i / 5 * Math.PI; sp.position.z = s * 0.11; w.add(sp); }
    g.add(w); g.userData.wheels.push(w);
  }
  // Lichter, Kennzeichen, Grill
  const L = type === 'van' ? 2.35 : 2.15;
  for (const s of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.3), headMat); h.position.set(L + 0.04, 0.72, s * 0.58); g.add(h);
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, 0.32), tailMat); t.position.set(-L - 0.05, 0.78, s * 0.58); g.add(t);
  }
  const grill = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.7), trimMat); grill.position.set(L + 0.06, 0.55, 0); g.add(grill);
  for (const x of [L + 0.1, -L - 0.08]) { const pl = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.11, 0.52), plateMat); pl.position.set(x, 0.45, 0); g.add(pl); }
  g.userData.length = L * 2 + 0.2;
  for (const w of g.userData.wheels) mergeStatic(w, new Set());
  mergeStatic(g, new Set(g.userData.wheels));
  return g;
}

// Straßenverkehr auf zwei Spuren entlang der x-Achse
export class Traffic {
  constructor(scene, { lanes, minX, maxX, count, crosswalkX }) {
    Object.assign(this, { scene, lanes, minX, maxX, crosswalkX });
    this.cars = [];
    this.light = { phase: 'gruen', t: 0 }; // Ampel für Autos
    for (let i = 0; i < count; i++) {
      const lane = lanes[i % lanes.length];
      const mesh = makeCar();
      const x = minX + Math.random() * (maxX - minX);
      mesh.position.set(x, 0, lane.z);
      mesh.rotation.y = lane.dir > 0 ? 0 : Math.PI;
      scene.add(mesh);
      this.cars.push({ mesh, lane, x, v: 9, vmax: 9 + Math.random() * 4.5 });
    }
  }
  update(dt, blockers) {
    // Ampel: 22 s grün für Autos, 3 s gelb, 9 s rot (Fußgänger gehen)
    const L = this.light;
    L.t += dt;
    const dur = { gruen: 22, gelb: 3, rot: 9, rotgelb: 1.5 }[L.phase];
    if (L.t > dur) { L.t = 0; L.phase = { gruen: 'gelb', gelb: 'rot', rot: 'rotgelb', rotgelb: 'gruen' }[L.phase]; }
    for (const c of this.cars) {
      const d = c.lane.dir;
      // Abstand zum Vordermann
      let gap = Infinity;
      for (const o of this.cars) {
        if (o === c || o.lane !== c.lane) continue;
        const dx = (o.x - c.x) * d;
        if (dx > 0 && dx < gap) gap = dx;
      }
      // Ampel / Haltelinie
      const stopX = this.crosswalkX - d * 4.2;
      const toStop = (stopX - c.x) * d;
      if (L.phase !== 'gruen' && toStop > 0.2 && toStop < 30 && !(L.phase === 'gelb' && toStop < 6)) gap = Math.min(gap, toStop + 2.5);
      // Personen auf der Fahrbahn
      for (const b of blockers) {
        if (Math.abs(b.z - c.lane.z) > 1.6) continue;
        const dx = (b.x - c.x) * d;
        if (dx > 0 && dx < gap) gap = dx;
      }
      const want = gap < 6 ? 0 : gap < 22 ? c.vmax * (gap - 6) / 16 : c.vmax;
      c.v += THREE.MathUtils.clamp(want - c.v, -9 * dt, 3 * dt);
      c.v = Math.max(0, c.v);
      c.x += c.v * d * dt;
      if (d > 0 && c.x > this.maxX) c.x = this.minX;
      if (d < 0 && c.x < this.minX) c.x = this.maxX;
      c.mesh.position.x = c.x;
      for (const w of c.mesh.userData.wheels) w.rotation.z -= (c.v * dt) / 0.33;
    }
  }
}
