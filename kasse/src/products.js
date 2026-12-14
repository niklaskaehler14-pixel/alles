// 3D-Vorlagen für alle Artikel. Eine Vorlage besteht aus Teilen (Geometrie + Material), deren
// Unterkante bei y = 0 liegt und die in x/z zentriert sind. So lassen sich Artikel instanziert ins Regal stellen.
import * as THREE from 'three';
import { SimplifyModifier } from 'three/addons/modifiers/SimplifyModifier.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { assets } from './assets.js';

const cache = new Map();

function canvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const BRANDS = { nudeln: 'Bella Pasta', reis: 'Goldkorn', kaffee: 'Röstwerk', schoko: 'Alpenzart', chips: 'Knusperland', wasser: 'Quellblau', cola: 'Kola Max', milch: 'Hof Frisch', butter: 'Weidegold', wasch: 'Strahlweiß' };
function lum(hex) { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; }
function wrap(g, text, x, y, maxW, lh) {
  let line = '';
  for (const w of text.split(' ')) {
    const t = line ? `${line} ${w}` : w;
    if (g.measureText(t).width > maxW && line) { g.fillText(line, x, y); line = w; y += lh; } else line = t;
  }
  g.fillText(line, x, y);
  return y;
}
// Verpackungsdruck: Marke, Produktname, Bildmotiv, Gewicht, Barcode
const DEPT_COL = { obst: ['#4f8a2f', '#f4d35e'], back: ['#a86b2d', '#f6e7c8'], getraenke: ['#6b1f2e', '#e8d9b0'], trocken: ['#8a5a2b', '#f2e6cf'] };
export function labelTexture(p, w = 512, h = 512) {
  const dc = DEPT_COL[p.dept] || ['#3d5a80', '#f2e6cf'];
  p = { ...p, color: p.color || dc[0], accent: p.accent || dc[1] };
  return canvas(w, h, (g) => {
    const grd = g.createLinearGradient(0, 0, w, h);
    grd.addColorStop(0, p.color); grd.addColorStop(1, shade(p.color, -0.25));
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    // Welle als Gestaltungselement
    g.fillStyle = p.accent;
    g.beginPath(); g.moveTo(0, h * 0.62);
    for (let x = 0; x <= w; x += 8) g.lineTo(x, h * 0.62 + Math.sin(x / w * Math.PI * 2) * h * 0.04);
    g.lineTo(w, h); g.lineTo(0, h); g.fill();
    const ink = lum(p.color) > 0.55 ? '#1a1a1a' : '#ffffff';
    const ink2 = lum(p.accent) > 0.55 ? '#1a1a1a' : '#ffffff';
    // Marke
    g.fillStyle = p.accent; g.beginPath(); g.ellipse(w / 2, h * 0.16, w * 0.34, h * 0.08, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = ink; g.lineWidth = w * 0.008; g.stroke();
    g.fillStyle = ink2; g.font = `italic bold ${Math.round(w * 0.085)}px Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(BRANDS[p.id] || 'Kählers', w / 2, h * 0.165);
    // Produktname
    g.fillStyle = ink; g.font = `bold ${Math.round(w * 0.075)}px system-ui, Arial`; g.textBaseline = 'alphabetic';
    const words = p.name.replace(/\s\d.*$/, '');
    wrap(g, words, w / 2, h * 0.35, w * 0.86, w * 0.085);
    // Motiv
    motif(g, p, w / 2, h * 0.5, w * 0.13);
    // Gewicht/Inhalt
    const amount = (p.name.match(/(\d+[,.]?\d*\s?(g|kg|l))\s*$/) || [])[1] || '';
    g.fillStyle = ink2; g.font = `bold ${Math.round(w * 0.06)}px system-ui`; g.fillText(amount, w * 0.24, h * 0.86);
    // Barcode
    g.fillStyle = '#fff'; g.fillRect(w * 0.52, h * 0.76, w * 0.4, h * 0.17);
    g.fillStyle = '#000';
    for (let i = 0; i < 42; i++) { const d = (p.ean.charCodeAt(i % 13) * (i + 3)) % 4; if (d) g.fillRect(w * 0.54 + i * w * 0.0085, h * 0.775, w * 0.0035 * d, h * 0.11); }
    g.font = `${Math.round(w * 0.028)}px monospace`; g.fillText(p.ean, w * 0.72, h * 0.92);
  });
}
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(v + (f < 0 ? v * f : (255 - v) * f)))));
  return `rgb(${c.join(',')})`;
}
function motif(g, p, x, y, r) {
  g.save();
  switch (p.id) {
    case 'nudeln': g.strokeStyle = '#f3d27a'; g.lineWidth = r * 0.06; for (let i = -5; i <= 5; i++) { g.beginPath(); g.moveTo(x + i * r * 0.12, y - r); g.lineTo(x + i * r * 0.12 + r * 0.2, y + r); g.stroke(); } break;
    case 'reis': g.fillStyle = '#fffbe8'; for (let i = 0; i < 60; i++) { g.beginPath(); g.ellipse(x + (Math.random() - 0.5) * r * 2.4, y + (Math.random() - 0.5) * r * 1.4, r * 0.09, r * 0.035, Math.random() * 3, 0, 7); g.fill(); } break;
    case 'kaffee': for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28; g.fillStyle = '#5a3418'; g.beginPath(); g.ellipse(x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.5, r * 0.22, r * 0.15, a, 0, 7); g.fill(); g.strokeStyle = '#2a170b'; g.lineWidth = r * 0.04; g.beginPath(); g.moveTo(x + Math.cos(a) * r * 0.7 - r * 0.15, y + Math.sin(a) * r * 0.5); g.lineTo(x + Math.cos(a) * r * 0.7 + r * 0.15, y + Math.sin(a) * r * 0.5); g.stroke(); } break;
    case 'schoko': g.fillStyle = '#4a2512'; g.fillRect(x - r * 1.2, y - r * 0.6, r * 2.4, r * 1.2); g.strokeStyle = '#2f150a'; g.lineWidth = r * 0.05; for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(x - r * 1.2 + i * r * 0.6, y - r * 0.6); g.lineTo(x - r * 1.2 + i * r * 0.6, y + r * 0.6); g.stroke(); } break;
    case 'chips': g.fillStyle = '#f7c948'; for (let i = 0; i < 7; i++) { g.beginPath(); g.ellipse(x + (i - 3) * r * 0.35, y + Math.sin(i) * r * 0.3, r * 0.45, r * 0.3, i, 0, 7); g.fill(); g.strokeStyle = '#d98b1a'; g.lineWidth = 2; g.stroke(); } break;
    case 'milch': case 'butter': g.fillStyle = '#2d7a3a'; g.beginPath(); g.moveTo(x - r * 1.6, y + r * 0.8); g.quadraticCurveTo(x, y - r * 0.6, x + r * 1.6, y + r * 0.8); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x, y, r * 0.45, r * 0.28, 0, 0, 7); g.fill(); g.fillStyle = '#222'; g.beginPath(); g.arc(x - r * 0.15, y - r * 0.05, r * 0.1, 0, 7); g.fill(); break;
    case 'wasser': g.fillStyle = 'rgba(255,255,255,.8)'; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(x - r * 1.4, y + i * r * 0.3); g.bezierCurveTo(x - r * 0.5, y - r * 0.3 + i * r * 0.3, x + r * 0.5, y + r * 0.3 + i * r * 0.3, x + r * 1.4, y + i * r * 0.3); g.lineWidth = r * 0.08; g.strokeStyle = '#fff'; g.stroke(); } break;
    case 'wasch': g.fillStyle = '#fff'; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(x + (i - 2) * r * 0.45, y + Math.sin(i * 2) * r * 0.3, r * (0.25 + (i % 2) * 0.12), 0, 7); g.fill(); } break;
    default: break;
  }
  g.restore();
}

// ---------------------------------------------------------------- Formen der verpackten Artikel
function pillowGeometry(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d, 5, 7, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / (w / 2), y = p.getY(i) / (h / 2);
    const f = (1 - x * x * 0.85) * (1 - Math.pow(Math.abs(y), 6));
    p.setZ(i, p.getZ(i) * Math.max(0.08, f));
  }
  g.computeVertexNormals();
  return g;
}
function bottleParts(p) {
  const water = p.id === 'wasser';
  const pts = [[0, 0], [0.04, 0], [0.044, 0.008], [0.044, 0.05], [0.04, 0.06], [0.044, 0.07], [0.044, 0.19], [0.036, 0.23], [0.017, 0.275], [0.015, 0.29], [0.0001, 0.29]].map(([x, y]) => new THREE.Vector2(x, y));
  const body = new THREE.LatheGeometry(pts, 12);
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: water ? '#d7eefa' : '#2a0d06', roughness: 0.08, metalness: 0, transparent: true, opacity: water ? 0.45 : 0.92,
    clearcoat: 1, clearcoatRoughness: 0.05, depthWrite: !water,
  });
  const lab = new THREE.CylinderGeometry(0.0455, 0.0455, 0.08, 12, 1, true).translate(0, 0.12, 0);
  const labMat = new THREE.MeshStandardMaterial({ map: labelTexture(p, 512, 256), roughness: 0.45 });
  labMat.map.wrapS = THREE.RepeatWrapping;
  const cap = new THREE.CylinderGeometry(0.0165, 0.0165, 0.02, 16).translate(0, 0.297, 0);
  const capMat = new THREE.MeshStandardMaterial({ color: p.accent, roughness: 0.4 });
  return [{ geometry: body, material: bodyMat }, { geometry: lab, material: labMat }, { geometry: cap, material: capMat }];
}
function boxParts(p, w, h, d, r, opts = {}) {
  const geo = new RoundedBoxGeometry(w, h, d, 1, r).translate(0, h / 2, 0);
  const tex = labelTexture(p);
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: opts.rough ?? 0.5, metalness: opts.metal ?? 0 });
  return [{ geometry: geo, material: mat }];
}
function proceduralParts(p) {
  switch (p.model) {
    case 'bottle': return bottleParts(p);
    case 'carton': {
      const parts = boxParts(p, 0.072, 0.2, 0.072, 0.004);
      const roof = new THREE.CylinderGeometry(0.001, 0.051, 0.03, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 0.98).translate(0, 0.215, 0);
      parts.push({ geometry: roof, material: new THREE.MeshStandardMaterial({ color: '#f4f6fa', roughness: 0.6 }) });
      const cap = new THREE.CylinderGeometry(0.012, 0.012, 0.012, 14).translate(0.0, 0.222, 0.015);
      parts.push({ geometry: cap, material: new THREE.MeshStandardMaterial({ color: p.accent, roughness: 0.4 }) });
      return parts;
    }
    case 'butter': return boxParts(p, 0.12, 0.05, 0.068, 0.006, { metal: 0.35, rough: 0.35 });
    case 'pasta': return boxParts(p, 0.07, 0.27, 0.036, 0.004);
    case 'pack': return boxParts(p, p.id === 'wasch' ? 0.2 : 0.14, p.id === 'wasch' ? 0.25 : 0.21, p.id === 'wasch' ? 0.1 : 0.06, 0.006);
    case 'coffee': return boxParts(p, 0.095, 0.17, 0.06, 0.018, { rough: 0.3, metal: 0.2 });
    case 'bar': return boxParts(p, 0.16, 0.016, 0.075, 0.003, { rough: 0.35 });
    case 'chips': {
      const g = pillowGeometry(0.19, 0.27, 0.09).translate(0, 0.135, 0);
      return [{ geometry: g, material: new THREE.MeshStandardMaterial({ map: labelTexture(p), roughness: 0.3, metalness: 0.45 }) }];
    }
    default: return boxParts(p, 0.1, 0.15, 0.1, 0.005);
  }
}
function gltfParts(spec) {
  const [, id, meshName] = spec.split(':');
  const root = assets.models[id];
  if (!root) return null;
  root.updateMatrixWorld(true);
  let node = root;
  if (meshName) node = root.getObjectByName(meshName) || root;
  const parts = [];
  // Weltmatrix genügt: die Vorlage wird danach ohnehin auf ihre Bounding-Box zentriert
  node.traverse((o) => { if (o.isMesh) parts.push({ geometry: o.geometry.clone().applyMatrix4(o.matrixWorld), material: o.material }); });
  return parts;
}

// Liefert { parts, size } – Teile mit Unterkante y = 0, in x/z zentriert
export function productTemplate(p) {
  if (cache.has(p.id)) return cache.get(p.id);
  let parts = p.model.startsWith('gltf:') ? gltfParts(p.model) : null;
  if (!parts || !parts.length) parts = proceduralParts({ ...p, model: p.model.startsWith('gltf:') ? 'pack' : p.model, color: p.color || '#888', accent: p.accent || '#fff' });
  const box = new THREE.Box3();
  for (const pt of parts) { pt.geometry.computeBoundingBox(); box.union(pt.geometry.boundingBox); }
  const c = box.getCenter(new THREE.Vector3());
  for (const pt of parts) pt.geometry.translate(-c.x, -box.min.y, -c.z);
  const size = box.getSize(new THREE.Vector3());
  const t = { parts, size };
  cache.set(p.id, t);
  return t;
}

// Einzelnes Objekt (für Band, Korb, Hand)
export function productObject(p) {
  const t = productTemplate(p);
  const g = new THREE.Group();
  for (const pt of t.parts) {
    const m = new THREE.Mesh(pt.geometry, pt.material);
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
  }
  g.userData.size = t.size;
  return g;
}

// Vereinfachte Geometrie für Regalware (hunderte Exemplare, auf dem Bildschirm klein)
const simplifier = new SimplifyModifier();
const lowCache = new Map(); // Original-Geometrie -> { geo, users: Set<InstancedMesh> }
function lowPoly(geo, mesh) {
  let e = lowCache.get(geo);
  if (!e) {
    e = { geo, users: new Set() };
    lowCache.set(geo, e);
    if (geo.type === 'RoundedBoxGeometry') {
      geo.computeBoundingBox();
      const b = geo.boundingBox, s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
      e.geo = new THREE.BoxGeometry(s.x, s.y, s.z).translate(c.x, c.y, c.z);
    } else if ((geo.index ? geo.index.count : geo.attributes.position.count) / 3 > 160) {
      const g = geo.clone();
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      // modify() ist asynchron: bis es fertig ist, wird das Original gezeigt
      Promise.resolve(simplifier.modify(g, Math.floor(g.attributes.position.count * 0.75))).then((r) => {
        if (!r || (r.index ? r.index.count : r.attributes.position.count) / 3 < 8) return;
        e.geo = r;
        for (const m of e.users) m.geometry = r;
      }).catch(() => { /* Original behalten */ });
    }
  }
  if (mesh) e.users.add(mesh);
  return e.geo;
}

// Instanzierte Darstellung für viele gleiche Artikel (Regal, Kiste)
export class InstancedProduct {
  constructor(p, capacity, parent) {
    const t = productTemplate(p);
    this.meshes = t.parts.map((pt) => {
      const m = new THREE.InstancedMesh(lowPoly(pt.geometry), pt.material, capacity);
      lowPoly(pt.geometry, m);
      m.count = 0; m.castShadow = false; m.receiveShadow = true;
      parent.add(m);
      return m;
    });
    this.size = t.size;
  }
  setMatrices(list) {
    for (const m of this.meshes) {
      m.count = list.length;
      list.forEach((mat, i) => m.setMatrixAt(i, mat));
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
    }
  }
  dispose() { for (const m of this.meshes) { m.parent?.remove(m); for (const e of lowCache.values()) e.users.delete(m); } }
}
