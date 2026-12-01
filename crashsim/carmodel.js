// Detailliertes, prozedurales Fahrzeugmodell (Limousine)
// Die Karosserie wird aus Querschnitten entlang der Länge "geloftet":
// glatte Flächen, Radhäuser, abgerundete Front und Heck, Glasflächen.
// Alle Koordinaten in Fahrzeug-Ruhelage (x rechts, y oben, z vorne).
import * as THREE from 'three';

const smooth = (t) => t * t * (3 - 2 * t);
// Stückweise glatte Interpolation durch Stützpunkte [[z, wert], ...] (z absteigend sortiert egal)
function curve(points) {
  const p = points.slice().sort((a, b) => a[0] - b[0]);
  return (z) => {
    if (z <= p[0][0]) return p[0][1];
    for (let i = 1; i < p.length; i++) {
      if (z <= p[i][0]) {
        const t = (z - p[i - 1][0]) / (p[i][0] - p[i - 1][0]);
        return p[i - 1][1] + (p[i][1] - p[i - 1][1]) * smooth(t);
      }
    }
    return p[p.length - 1][1];
  };
}

export const BODY = {
  len: 2.27,
  wheelZ: [1.35, -1.35],
  wheelR: 0.34,
  wheelY: 0.34,
};

// Oberkante (Haube, Scheibe, Dach, Kofferraum)
export const topY = curve([[-2.27, 0.86], [-2.18, 0.99], [-1.75, 1.03], [-1.6, 1.06], [-0.95, 1.40], [-0.7, 1.43], [0.35, 1.43], [0.6, 1.40], [1.2, 1.00], [1.35, 0.98], [2.05, 0.90], [2.22, 0.80], [2.27, 0.66]]);
// Gürtellinie (Unterkante der Fenster)
const beltY = curve([[-2.27, 0.92], [-1.6, 0.99], [0, 0.98], [1.2, 0.97], [2.27, 0.9]]);
// Unterkante
const bottomY = curve([[-2.27, 0.42], [-1.95, 0.30], [1.95, 0.28], [2.27, 0.40]]);
// halbe Breite
const halfW = curve([[-2.27, 0.70], [-2.15, 0.84], [-1.8, 0.89], [1.8, 0.9], [2.12, 0.84], [2.27, 0.68]]);
// halbe Dachbreite
const roofW = curve([[-2.27, 0.7], [-1.6, 0.72], [-0.9, 0.68], [0.5, 0.68], [1.2, 0.74], [2.27, 0.78]]);

// Querschnitt: Halbkontur von unten-Mitte nach oben-Mitte als [x, y]
function sectionHalf(Z) {
  const yb = bottomY(Z), hw = halfW(Z), top = topY(Z), belt = Math.min(beltY(Z), top - 0.02);
  const pts = [[0, yb], [hw - 0.12, yb]];
  // abgerundete untere Ecke
  for (let i = 1; i <= 4; i++) { const a = (i / 4) * Math.PI / 2; pts.push([hw - 0.12 + Math.sin(a) * 0.12, yb + 0.12 - Math.cos(a) * 0.12]); }
  // Flanke mit leichtem Bauch (Schulter)
  const shoulder = belt - 0.08;
  pts.push([hw + 0.015, yb + (shoulder - yb) * 0.55]);
  pts.push([hw, shoulder]);
  pts.push([hw - 0.03, belt]);
  if (top - belt > 0.08) {
    const rw = Math.min(roofW(Z), hw - 0.05);
    pts.push([rw + (hw - 0.03 - rw) * 0.45, belt + (top - belt) * 0.5]);
    pts.push([rw, top - 0.06]);
    pts.push([rw - 0.07, top - 0.005]);
    pts.push([rw * 0.5, top + 0.02]);
  } else {
    pts.push([hw - 0.12, top - 0.005]);
    pts.push([hw * 0.5, top + 0.015]);
  }
  pts.push([0, top + 0.02]);
  return { pts, belt, top, yb, hw };
}

function resample(pts, n) {
  const d = [0];
  for (let i = 1; i < pts.length; i++) d.push(d[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = d[d.length - 1], out = [];
  let j = 1;
  for (let k = 0; k < n; k++) {
    const s = (k / (n - 1)) * L;
    while (j < d.length - 1 && d[j] < s) j++;
    const t = (s - d[j - 1]) / (d[j] - d[j - 1] || 1);
    out.push([pts[j - 1][0] + (pts[j][0] - pts[j - 1][0]) * t, pts[j - 1][1] + (pts[j][1] - pts[j - 1][1]) * t]);
  }
  return out;
}

// Materialklassen der Flächen
export const MAT = { PAINT: 0, GLASS: 1, TRIM: 2, HEAD: 3, TAIL: 4, CHROME: 5 };

function classify(x, y, z, sec) {
  const ax = Math.abs(x);
  if (z > 2.08 && y > 0.66 && y < 0.82 && ax > 0.42 && ax < 0.82) return MAT.HEAD;
  if (z < -2.1 && y > 0.8 && y < 0.95 && ax > 0.38) return MAT.TAIL;
  if (z > 2.12 && y > 0.38 && y < 0.62 && ax < 0.55) return MAT.TRIM; // Kühlergrill
  if (z > 2.12 && y > 0.62 && y < 0.66 && ax < 0.42) return MAT.CHROME;
  if (y < sec.yb + 0.13) return MAT.TRIM; // Schweller / Stoßfänger unten
  if (y > sec.belt + 0.025 && y < sec.top - 0.035) {
    if (Math.abs(z + 0.18) < 0.07 && ax > 0.45) return MAT.TRIM; // B-Säule
    return MAT.GLASS;
  }
  if (Math.abs(y - sec.belt) < 0.02 && ax > 0.6 && z > -1.6 && z < 1.2) return MAT.CHROME; // Zierleiste
  return MAT.PAINT;
}

export function buildBodyGeometry() {
  const NZ = 70, NH = 30; // Ringe entlang der Länge, Punkte je Halbkontur
  const ring = NH * 2 - 1;
  const pos = [], secs = [];
  for (let iz = 0; iz < NZ; iz++) {
    const t = iz / (NZ - 1);
    const Z = -BODY.len + t * 2 * BODY.len;
    const sec = sectionHalf(Z);
    secs.push(sec);
    const half = resample(sec.pts, NH);
    const full = [];
    for (let k = NH - 1; k >= 0; k--) full.push([-half[k][0], half[k][1]]);
    for (let k = 1; k < NH; k++) full.push(half[k]);
    for (const [x, y0] of full) {
      let y = y0;
      // Radhäuser: Unterkante über den Rädern anheben
      for (const wz of BODY.wheelZ) {
        const dz = Z - wz, R = BODY.wheelR + 0.07;
        if (Math.abs(dz) < R && Math.abs(x) > 0.5) {
          const arch = BODY.wheelY + Math.sqrt(R * R - dz * dz);
          if (y < arch) y = Math.min(arch, sec.belt - 0.15);
        }
      }
      pos.push(x, y, Z);
    }
  }
  // Endkappen: Mittelpunkt vorne/hinten
  const capF = pos.length / 3; pos.push(0, (secs[NZ - 1].yb + secs[NZ - 1].top) / 2, BODY.len + 0.02);
  const capR = pos.length / 3; pos.push(0, (secs[0].yb + secs[0].top) / 2, -BODY.len - 0.02);

  const groups = [[], [], [], [], [], []];
  const P = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  const addTri = (a, b, c) => {
    const pa = P(a), pb = P(b), pc = P(c);
    const cx = (pa[0] + pb[0] + pc[0]) / 3, cy = (pa[1] + pb[1] + pc[1]) / 3, cz = (pa[2] + pb[2] + pc[2]) / 3;
    const iz = Math.round(((cz + BODY.len) / (2 * BODY.len)) * (NZ - 1));
    groups[classify(cx, cy, cz, secs[Math.max(0, Math.min(NZ - 1, iz))])].push(a, b, c);
  };
  for (let iz = 0; iz < NZ - 1; iz++)
    for (let k = 0; k < ring; k++) {
      const k2 = (k + 1) % ring;
      const a = iz * ring + k, b = iz * ring + k2, c = (iz + 1) * ring + k, d = (iz + 1) * ring + k2;
      addTri(a, c, b); addTri(b, c, d);
    }
  for (let k = 0; k < ring; k++) {
    const k2 = (k + 1) % ring;
    addTri((NZ - 1) * ring + k, capF, (NZ - 1) * ring + k2);
    addTri(k2, capR, k);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const index = [];
  groups.forEach((g, m) => { geo.addGroup(index.length, g.length, m); index.push(...g); });
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

export function makeBodyMaterials(paint) {
  return [
    new THREE.MeshPhysicalMaterial({ color: paint, metalness: 0.55, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.03 }),
    new THREE.MeshPhysicalMaterial({ color: 0x0b1015, metalness: 0.1, roughness: 0.02, clearcoat: 1, clearcoatRoughness: 0, envMapIntensity: 1.4 }),
    new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.65 }),
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, emissive: 0xfff4e0, emissiveIntensity: 2.2, roughness: 0.05, clearcoat: 1 }),
    new THREE.MeshPhysicalMaterial({ color: 0x5a0006, emissive: 0xff1a1a, emissiveIntensity: 0.8, roughness: 0.1, clearcoat: 1 }),
    new THREE.MeshStandardMaterial({ color: 0xdadde0, metalness: 1, roughness: 0.12 }),
  ];
}

// ---------- Räder ----------
function tireNormalMap() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = 'rgb(128,128,255)'; g.fillRect(0, 0, 64, 512);
  for (let y = 0; y < 512; y += 16) { g.fillStyle = 'rgb(128,70,255)'; g.fillRect(0, y, 64, 3); g.fillStyle = 'rgb(128,190,255)'; g.fillRect(0, y + 6, 64, 3); }
  g.fillStyle = 'rgb(128,128,200)'; g.fillRect(20, 0, 4, 512); g.fillRect(40, 0, 4, 512);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

let wheelParts = null;
export function wheelTemplate() {
  if (wheelParts) return wheelParts;
  const R = BODY.wheelR, W = 0.23, rimR = 0.235;
  // Reifenprofil (Lathe um die Y-Achse, danach auf X gedreht)
  const prof = [];
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const a = -Math.PI / 2 + (i / steps) * Math.PI;
    const bulge = Math.cos(a);
    prof.push(new THREE.Vector2(rimR + (R - rimR) * (0.55 + 0.45 * bulge) + 0.012 * bulge, Math.sin(a) * W / 2));
  }
  prof.unshift(new THREE.Vector2(rimR, -W / 2 + 0.01));
  prof.push(new THREE.Vector2(rimR, W / 2 - 0.01));
  const tire = new THREE.LatheGeometry(prof, 48);
  tire.rotateZ(Math.PI / 2);
  const nm = tireNormalMap(); nm.repeat.set(1, 6);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1b1b1c, roughness: 0.88, normalMap: nm, normalScale: new THREE.Vector2(0.6, 0.6) });
  // Felge: 5-Speichen-Stern
  const shape = new THREE.Shape();
  shape.absarc(0, 0, rimR - 0.005, 0, Math.PI * 2, false);
  for (let s = 0; s < 5; s++) {
    const a0 = (s / 5) * Math.PI * 2 + 0.28, a1 = ((s + 1) / 5) * Math.PI * 2 - 0.28;
    const hole = new THREE.Path();
    hole.moveTo(Math.cos(a0) * 0.075, Math.sin(a0) * 0.075);
    hole.absarc(0, 0, rimR - 0.03, a0 + 0.12, a1 - 0.12, false);
    hole.lineTo(Math.cos(a1) * 0.075, Math.sin(a1) * 0.075);
    shape.holes.push(hole);
  }
  const rim = new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.008, bevelSegments: 2, curveSegments: 32 });
  rim.translate(0, 0, W / 2 - 0.08);
  rim.rotateY(Math.PI / 2);
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xc8ccd2, metalness: 1, roughness: 0.22 });
  const barrel = new THREE.CylinderGeometry(rimR, rimR, W - 0.03, 40, 1, true); barrel.rotateZ(Math.PI / 2);
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x8b8f95, metalness: 1, roughness: 0.4, side: THREE.DoubleSide });
  const disc = new THREE.CylinderGeometry(0.17, 0.17, 0.025, 32); disc.rotateZ(Math.PI / 2);
  const discMat = new THREE.MeshStandardMaterial({ color: 0x6d6a66, metalness: 0.9, roughness: 0.5 });
  const caliper = new THREE.BoxGeometry(0.06, 0.12, 0.09);
  const caliperMat = new THREE.MeshStandardMaterial({ color: 0xb3121b, roughness: 0.4, metalness: 0.2 });
  const nut = new THREE.CylinderGeometry(0.035, 0.035, 0.03, 10); nut.rotateZ(Math.PI / 2); nut.translate(W / 2 - 0.03, 0, 0);
  wheelParts = { tire, tireMat, rim, rimMat, barrel, barrelMat, disc, discMat, caliper, caliperMat, nut };
  return wheelParts;
}

export function buildWheel() {
  const t = wheelTemplate();
  const group = new THREE.Group(), spin = new THREE.Group();
  const tire = new THREE.Mesh(t.tire, t.tireMat); tire.castShadow = true; tire.receiveShadow = true;
  const rim = new THREE.Mesh(t.rim, t.rimMat); rim.castShadow = true;
  spin.add(tire, rim, new THREE.Mesh(t.barrel, t.barrelMat), new THREE.Mesh(t.disc, t.discMat), new THREE.Mesh(t.nut, t.rimMat));
  const caliper = new THREE.Mesh(t.caliper, t.caliperMat); caliper.position.set(0.02, 0.1, -0.1);
  const outer = new THREE.Group(); outer.add(spin, caliper);
  group.add(outer);
  return { group, outer, spin };
}
