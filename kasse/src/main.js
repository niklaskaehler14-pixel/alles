import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PRODUCTS, DEFAULT_SETTINGS, DEFAULT_FACES, productById } from './data.js';
import { Register, euro, customerCash } from './pos.js';

// ---------------------------------------------------------------- Speicherstand
const SAVE_KEY = 'markt-sim-v1';
const saved = (() => { try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch { return {}; } })();
const settings = { ...DEFAULT_SETTINGS, ...(saved.settings || {}) };
for (const p of PRODUCTS) Object.assign(p, saved.products?.[p.id] || {});
const faceProducts = Array.isArray(saved.faces) && saved.faces.length === DEFAULT_FACES.length ? saved.faces.slice() : DEFAULT_FACES.slice();
function save() {
  const products = {};
  for (const p of PRODUCTS) products[p.id] = { price: p.price, cost: p.cost, vat: p.vat, pfand: p.pfand };
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ settings, products, faces: faceProducts })); } catch { /* kein Speicher */ }
}

const register = new Register(settings);
register.now = () => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setMinutes(Math.floor(game.minutes % 1440)); return d; };
const game = { money: 50000, rating: 3.5, minutes: 8 * 60, day: 1, served: 0, spawnTimer: 3, orderQueue: [] };

// ---------------------------------------------------------------- Renderer
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.82;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#a9cbe8');
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;

const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 120);
scene.add(camera);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------------------------------------------------------------- Texturen
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
function wrapText(g, text, x, y, maxW, lh) {
  const words = text.split(' ');
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (g.measureText(test).width > maxW && line) { g.fillText(line, x, y); line = w; y += lh; } else line = test;
  }
  g.fillText(line, x, y);
}
const floorTex = canvasTex(512, 512, (g, w) => {
  g.fillStyle = '#cfc7b8'; g.fillRect(0, 0, w, w);
  for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${Math.random() * 0.05})`; g.fillRect(Math.random() * w, Math.random() * w, 3, 3); }
  g.strokeStyle = '#a9a59c'; g.lineWidth = 3;
  for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128, w); g.stroke(); g.beginPath(); g.moveTo(0, i * 128); g.lineTo(w, i * 128); g.stroke(); }
}, [12, 10]);
const concreteTex = canvasTex(256, 256, (g, w) => {
  g.fillStyle = '#9a9a96'; g.fillRect(0, 0, w, w);
  for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.08})`; g.fillRect(Math.random() * w, Math.random() * w, 2, 2); }
}, [8, 3]);
const asphaltTex = canvasTex(256, 256, (g, w) => {
  g.fillStyle = '#4a4c50'; g.fillRect(0, 0, w, w);
  for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.06})`; g.fillRect(Math.random() * w, Math.random() * w, 2, 2); }
}, [20, 10]);

const labelTexCache = new Map();
function labelTex(p) {
  if (labelTexCache.has(p.id)) return labelTexCache.get(p.id);
  const t = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = p.color; g.fillRect(0, 0, w, h);
    g.fillStyle = p.accent; g.fillRect(0, h * 0.34, w, h * 0.34);
    g.fillStyle = luminance(p.accent) > 0.6 ? '#111' : '#fff';
    g.font = 'bold 34px system-ui, Arial'; g.textAlign = 'center';
    wrapText(g, p.name.split(' ').slice(0, 2).join(' '), w / 2, h * 0.47, w - 20, 36);
    g.fillStyle = '#fff'; g.fillRect(w * 0.3, h * 0.78, w * 0.4, h * 0.16);
    g.fillStyle = '#000';
    for (let i = 0; i < 30; i++) if ((p.ean.charCodeAt(i % 13) + i) % 3) g.fillRect(w * 0.31 + i * 3.3, h * 0.8, 2, h * 0.12);
  });
  labelTexCache.set(p.id, t);
  return t;
}
function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}
const boxTexCache = new Map();
function boxTex(p) {
  if (boxTexCache.has(p.id)) return boxTexCache.get(p.id);
  const t = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#b98a52'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(80,50,20,${Math.random() * 0.12})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    g.fillStyle = '#d6b98c'; g.fillRect(w * 0.44, 0, w * 0.12, h);
    g.fillStyle = p.accent; g.fillRect(16, h * 0.25, w - 32, h * 0.18);
    g.fillStyle = '#2b1d0e'; g.font = 'bold 28px system-ui, Arial'; g.textAlign = 'center';
    wrapText(g, p.name, w / 2, h * 0.62, w - 30, 30);
    g.font = '22px system-ui'; g.fillText(`${p.box} Stück`, w / 2, h * 0.9);
  });
  boxTexCache.set(p.id, t);
  return t;
}
function textPlane(text, w, h, bg, fg, font = 'bold 72px system-ui, Arial') {
  const tex = canvasTex(1024, Math.round(1024 * h / w), (g, cw, ch) => {
    g.fillStyle = bg; g.fillRect(0, 0, cw, ch);
    g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, cw / 2, ch / 2);
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.35 }));
}

// ---------------------------------------------------------------- Materialien
const M = {
  floor: new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.35, metalness: 0 }),
  concrete: new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.9 }),
  asphalt: new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.95 }),
  wall: new THREE.MeshStandardMaterial({ color: '#e4ddd0', roughness: 0.9 }),
  stripe: new THREE.MeshStandardMaterial({ color: '#2f8f4e', roughness: 0.7 }),
  ceiling: new THREE.MeshStandardMaterial({ color: '#d8d6d0', roughness: 1 }),
  lamp: new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fffaf0', emissiveIntensity: 2.2 }),
  shelfMetal: new THREE.MeshStandardMaterial({ color: '#dfe3e8', roughness: 0.4, metalness: 0.6 }),
  shelfBack: new THREE.MeshStandardMaterial({ color: '#6f7c88', roughness: 0.6, metalness: 0.3 }),
  priceRail: new THREE.MeshStandardMaterial({ color: '#f6e03c', roughness: 0.5 }),
  fridge: new THREE.MeshStandardMaterial({ color: '#e8f1f7', roughness: 0.3, metalness: 0.2 }),
  fridgeGlow: new THREE.MeshStandardMaterial({ color: '#cfe9ff', emissive: '#bfe3ff', emissiveIntensity: 1.6 }),
  counter: new THREE.MeshStandardMaterial({ color: '#33475c', roughness: 0.5 }),
  counterTop: new THREE.MeshStandardMaterial({ color: '#b9bec4', roughness: 0.3, metalness: 0.7 }),
  belt: new THREE.MeshStandardMaterial({ color: '#1b1b1d', roughness: 0.85 }),
  glass: new THREE.MeshPhysicalMaterial({ color: '#cfe8f5', roughness: 0.05, transmission: 0, transparent: true, opacity: 0.22, metalness: 0 }),
  frame: new THREE.MeshStandardMaterial({ color: '#555b63', roughness: 0.4, metalness: 0.8 }),
  black: new THREE.MeshStandardMaterial({ color: '#111317', roughness: 0.4 }),
  screen: new THREE.MeshStandardMaterial({ color: '#0e2a46', emissive: '#2e7bd6', emissiveIntensity: 0.9 }),
  scanner: new THREE.MeshStandardMaterial({ color: '#ff2a2a', emissive: '#ff1a1a', emissiveIntensity: 1.5, transparent: true, opacity: 0.8 }),
  pallet: new THREE.MeshStandardMaterial({ color: '#c49a63', roughness: 0.9 }),
  cartMetal: new THREE.MeshStandardMaterial({ color: '#c9ced4', roughness: 0.3, metalness: 0.9 }),
  cartRed: new THREE.MeshStandardMaterial({ color: '#c62828', roughness: 0.5 }),
  hitbox: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }),
  grass: new THREE.MeshStandardMaterial({ color: '#5f8f45', roughness: 1 }),
};
function box(w, h, d, mat, x, y, z, parent = scene, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = shadow; m.receiveShadow = true;
  parent.add(m);
  return m;
}

// ---------------------------------------------------------------- Licht
scene.add(new THREE.HemisphereLight('#fffdf6', '#7d7466', 0.8));
const sun = new THREE.DirectionalLight('#fff4e2', 1.6);
sun.position.set(6, 14, 8);
sun.target.position.set(0, 0, -2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 40 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);

// ---------------------------------------------------------------- Kollision
const obstacles = []; // [minX, maxX, minZ, maxZ]
function solid(x0, x1, z0, z1) { obstacles.push([Math.min(x0, x1), Math.max(x0, x1), Math.min(z0, z1), Math.max(z0, z1)]); }

// ---------------------------------------------------------------- Gebäude
const H = 3.6;
{
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(24, 20), M.floor);
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const sfloor = new THREE.Mesh(new THREE.PlaneGeometry(24, 6), M.concrete);
  sfloor.rotation.x = -Math.PI / 2; sfloor.position.set(0, 0, -13); sfloor.receiveShadow = true; scene.add(sfloor);
  const lot = new THREE.Mesh(new THREE.PlaneGeometry(80, 40), M.asphalt);
  lot.rotation.x = -Math.PI / 2; lot.position.set(0, -0.01, 30); lot.receiveShadow = true; scene.add(lot);
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), M.grass);
  grass.rotation.x = -Math.PI / 2; grass.position.y = -0.03; scene.add(grass);
  // Parkplatz-Markierungen
  const lineMat = new THREE.MeshBasicMaterial({ color: '#e8e8e8' });
  for (let i = -6; i <= 6; i++) { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 5), lineMat); l.rotation.x = -Math.PI / 2; l.position.set(i * 2.6 + 0.5, 0, 18); scene.add(l); }
  // Decke + Lampen
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(24, 26), M.ceiling);
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, H, -3); scene.add(ceil);
  for (let x = -9; x <= 9; x += 4.5) for (let z = -8; z <= 8; z += 3.2) box(1.2, 0.04, 0.5, M.lamp, x, H - 0.03, z, scene, false);
  for (let x = -8; x <= 8; x += 5.3) box(1.2, 0.04, 0.5, M.lamp, x, H - 0.03, -13, scene, false);
  for (const [x, z] of [[-6, -2.5], [6, -2.5], [-6, 5], [6, 5], [0, -13]]) {
    const pl = new THREE.PointLight('#fff6e8', 9, 12, 1.6); pl.position.set(x, H - 0.3, z); scene.add(pl);
  }
  // Wände Laden
  const wallH = H;
  const W = (w, d, x, z) => { box(w, wallH, d, M.wall, x, wallH / 2, z); solid(x - w / 2, x + w / 2, z - d / 2, z + d / 2); };
  W(0.2, 26, -12.1, -3); W(0.2, 26, 12.1, -3);
  W(10.5, 0.2, -6.75, -10); W(10.5, 0.2, 6.75, -10); // Rückwand mit Lagertür
  box(3, 0.9, 0.2, M.wall, 0, H - 0.45, -10);
  W(24.4, 0.2, 0, -16.1);
  // grüner Streifen
  for (const [w, d, x, z] of [[0.02, 20, -11.99, 0], [0.02, 20, 11.99, 0], [10.5, 0.02, -6.75, -9.89], [10.5, 0.02, 6.75, -9.89]]) box(w, 0.25, d, M.stripe, x, 2.6, z, scene, false);
  // Front: Glasfassade mit Automatiktür
  const glassWall = (x0, x1) => {
    const w = x1 - x0, cx = (x0 + x1) / 2;
    box(w, 0.4, 0.25, M.wall, cx, 0.2, 10);
    box(w, 0.8, 0.25, M.wall, cx, H - 0.4, 10);
    const g = new THREE.Mesh(new THREE.BoxGeometry(w, H - 1.2, 0.03), M.glass); g.position.set(cx, 0.4 + (H - 1.2) / 2, 10); scene.add(g);
    for (let x = x0; x <= x1 + 0.01; x += w / Math.max(1, Math.round(w / 2.2))) box(0.08, H - 1.2, 0.1, M.frame, x, 0.4 + (H - 1.2) / 2, 10, scene, false);
    solid(x0, x1, 9.85, 10.15);
  };
  glassWall(-12.2, 1.2); glassWall(4.8, 12.2);
  box(3.6, 0.8, 0.25, M.wall, 3, H - 0.4, 10);
  const sign = textPlane(settings.storeName, 9, 1.0, '#2f8f4e', '#ffffff', 'bold 82px system-ui, Arial');
  sign.position.set(-4, H - 0.4, 10.14); scene.add(sign);
  window.__storeSign = sign;
  // Lagertor-Schild
  const ls = textPlane('LAGER · nur Personal', 2.6, 0.4, '#333', '#ffd54a', 'bold 64px system-ui'); ls.position.set(0, H - 0.45, -9.88); scene.add(ls);
  const ls2 = ls.clone(); ls2.rotation.y = Math.PI; ls2.position.z = -10.12; ls2.material = ls.material; scene.add(ls2);
}
// Automatiktür
const doorL = box(1.8, H - 1.2, 0.04, M.glass, 2.1, 0.4 + (H - 1.2) / 2, 10.05, scene, false);
const doorR = box(1.8, H - 1.2, 0.04, M.glass, 3.9, 0.4 + (H - 1.2) / 2, 10.05, scene, false);
for (const d of [doorL, doorR]) { const f = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.06, 0.06), M.frame); f.position.y = -(H - 1.2) / 2; d.add(f); }
let doorOpen = 0;

// ---------------------------------------------------------------- Produkte (3D)
const geoCache = new Map();
function productGeo(p) {
  if (geoCache.has(p.shape)) return geoCache.get(p.shape);
  let g;
  switch (p.shape) {
    case 'carton': g = new THREE.BoxGeometry(0.09, 0.2, 0.09); break;
    case 'brick': g = new THREE.BoxGeometry(0.13, 0.07, 0.08); break;
    case 'loaf': g = new THREE.CapsuleGeometry(0.06, 0.14, 4, 10).rotateZ(Math.PI / 2); break;
    case 'tall': g = new THREE.BoxGeometry(0.08, 0.27, 0.04); break;
    case 'pack': g = new THREE.BoxGeometry(0.16, 0.24, 0.07); break;
    case 'bar': g = new THREE.BoxGeometry(0.17, 0.02, 0.08); break;
    case 'chips': g = new THREE.CapsuleGeometry(0.06, 0.14, 4, 10).scale(1.4, 1, 0.6); break;
    case 'fruit': g = new THREE.SphereGeometry(0.055, 16, 12); break;
    case 'bottle': {
      const pts = [[0, 0], [0.045, 0], [0.047, 0.02], [0.047, 0.2], [0.03, 0.26], [0.014, 0.29], [0.014, 0.32], [0, 0.32]].map(([x, y]) => new THREE.Vector2(x, y));
      g = new THREE.LatheGeometry(pts, 20).translate(0, -0.16, 0); break;
    }
    default: g = new THREE.BoxGeometry(0.1, 0.15, 0.1);
  }
  g.computeBoundingBox();
  geoCache.set(p.shape, g);
  return g;
}
const matCache = new Map();
function productMat(p) {
  if (!matCache.has(p.id)) {
    const m = p.shape === 'fruit'
      ? new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.45 })
      : new THREE.MeshStandardMaterial({ map: labelTex(p), roughness: p.shape === 'bottle' ? 0.15 : 0.55, transparent: p.id === 'wasser', opacity: p.id === 'wasser' ? 0.85 : 1 });
    matCache.set(p.id, m);
  }
  return matCache.get(p.id);
}
function productMesh(p) {
  const m = new THREE.Mesh(productGeo(p), productMat(p));
  m.castShadow = true;
  m.userData.halfH = (productGeo(p).boundingBox.max.y - productGeo(p).boundingBox.min.y) / 2;
  return m;
}

// ---------------------------------------------------------------- Regale
const units = [
  { x: -6, z: -5 }, { x: 0, z: -5 }, { x: 6, z: -5 },
  { x: 0, z: 0 }, { x: 6, z: 0 }, { x: -6, z: 0, fridge: true },
];
const LEVELS = [0.18, 0.68, 1.18];
const COLS = 6;
const faces = [];
const interactables = [];
for (const [ui, u] of units.entries()) {
  const g = new THREE.Group(); g.position.set(u.x, 0, u.z); scene.add(g);
  const body = u.fridge ? M.fridge : M.shelfMetal;
  box(3.6, 0.12, 0.9, M.black, 0, 0.06, 0, g);
  box(3.6, 1.75, 0.05, M.shelfBack, 0, 0.95, 0, g);
  for (const x of [-1.8, 1.8]) box(0.05, 1.85, 0.9, body, x, 0.93, 0, g);
  for (const y of LEVELS) {
    box(3.55, 0.03, 0.86, body, 0, y, 0, g);
    for (const s of [1, -1]) box(3.55, 0.04, 0.012, M.priceRail, 0, y - 0.01, s * 0.435, g, false);
  }
  box(3.6, 0.04, 0.9, body, 0, 1.85, 0, g);
  if (u.fridge) {
    for (const y of LEVELS) box(3.5, 0.015, 0.02, M.fridgeGlow, 0, y + 0.42, 0, g, false);
    box(3.6, 0.25, 0.9, M.fridge, 0, 1.98, 0, g);
    const kl = textPlane('KÜHLREGAL', 2.2, 0.22, '#1d5fa8', '#ffffff', 'bold 90px system-ui');
    kl.position.set(0, 1.98, 0.452); g.add(kl);
    const kl2 = kl.clone(); kl2.rotation.y = Math.PI; kl2.position.z = -0.452; g.add(kl2);
  }
  solid(u.x - 1.85, u.x + 1.85, u.z - 0.47, u.z + 0.47);
  for (const side of [0, 1]) {
    const s = side === 0 ? 1 : -1;
    const fi = ui * 2 + side;
    const face = { index: fi, unit: ui, side, s, x: u.x, z: u.z, items: [], group: g, pid: faceProducts[fi], capacity: LEVELS.length * COLS };
    // Preisschild
    const tagTex = canvasTex(256, 96, () => {}); face.tagTex = tagTex;
    const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.13), new THREE.MeshStandardMaterial({ map: tagTex, emissive: '#fff', emissiveMap: tagTex, emissiveIntensity: 0.25 }));
    tag.position.set(0, LEVELS[1] - 0.03, s * 0.445); if (s < 0) tag.rotation.y = Math.PI; g.add(tag);
    // Unsichtbarer Klickbereich
    const hit = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.7, 0.45), M.hitbox);
    hit.position.set(0, 0.95, s * 0.22); hit.userData = { kind: 'face', face }; g.add(hit); interactables.push(hit);
    faces.push(face);
  }
}
function drawTag(face) {
  const p = productById(face.pid);
  faceLayout(face);
  const c = face.tagTex.image, g = c.getContext('2d');
  g.fillStyle = '#fffbe0'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#111'; g.font = 'bold 22px system-ui'; g.textAlign = 'left';
  g.fillText(p ? p.name.slice(0, 20) : 'leer', 8, 26);
  if (p) {
    g.font = 'bold 46px system-ui'; g.textAlign = 'right'; g.fillStyle = '#c62828';
    g.fillText(euro(p.price).replace(' €', ''), c.width - 10, 80);
    g.font = '16px system-ui'; g.fillStyle = '#333'; g.textAlign = 'left';
    g.fillText(p.perKg ? 'je kg' : `PLU ${p.plu}`, 8, 84);
  }
  face.tagTex.needsUpdate = true;
}
// Dichte Regalbestückung: so viele Reihen nebeneinander, wie die Ware breit ist, drei Reihen in die Tiefe
const DEPTH_ROWS = 3;
function faceLayout(face) {
  const p = productById(face.pid);
  const bb = productGeo(p).boundingBox;
  const w = bb.max.x - bb.min.x;
  face.cols = Math.max(3, Math.min(10, Math.floor(3.4 / (w + 0.035))));
  face.capacity = LEVELS.length * face.cols * DEPTH_ROWS;
}
function slotPos(face, i) {
  const n = face.cols * DEPTH_ROWS;
  const level = Math.floor(i / n), r = i % n;
  const row = Math.floor(r / face.cols), col = r % face.cols;
  const step = 3.4 / face.cols;
  return new THREE.Vector3(-1.7 + step * (col + 0.5), LEVELS[level] + 0.015, face.s * (0.07 + row * 0.13));
}
function addToFace(face, p) {
  if (face.items.length >= face.capacity) return false;
  const m = productMesh(p);
  const pos = slotPos(face, face.items.length);
  m.position.set(pos.x, pos.y + m.userData.halfH, pos.z);
  m.rotation.y = (face.s < 0 ? Math.PI : 0) + (Math.random() - 0.5) * 0.06;
  m.castShadow = false;
  face.group.add(m);
  face.items.push(m);
  return true;
}
function takeFromFace(face) {
  const m = face.items.pop();
  if (m) face.group.remove(m);
  return !!m;
}
for (const f of faces) {
  drawTag(f);
  const p = productById(f.pid);
  const n = Math.round(f.capacity * 0.55); for (let i = 0; i < n; i++) addToFace(f, p);
}
// Gang-Schilder
const aisleNames = ['Drogerie & Snacks', 'Nudeln & Reis', 'Kaffee & Süßes', 'Getränke', 'Brot & Obst', 'Molkerei'];
for (const [i, u] of units.entries()) {
  const s = textPlane(aisleNames[i], 2.4, 0.4, '#2f8f4e', '#ffffff', 'bold 68px system-ui');
  s.position.set(u.x, 2.9, u.z); scene.add(s);
  const s2 = s.clone(); s2.rotation.y = Math.PI; scene.add(s2);
  for (const dx of [-0.9, 0.9]) box(0.01, H - 3.1, 0.01, M.frame, u.x + dx, 3.1 + (H - 3.1) / 2, u.z, scene, false);
}

// ---------------------------------------------------------------- Kasse
const CHECK = { x: -8, z0: 4, z1: 7.5, beltStart: 4.3, beltEnd: 6.35, scanZ: 6.6, bagZ: 7.15, top: 0.88 };
{
  const len = CHECK.z1 - CHECK.z0, cz = (CHECK.z0 + CHECK.z1) / 2;
  box(0.8, CHECK.top - 0.04, len, M.counter, CHECK.x, (CHECK.top - 0.04) / 2, cz);
  box(0.84, 0.04, len, M.counterTop, CHECK.x, CHECK.top - 0.02, cz);
  box(0.5, 0.02, CHECK.beltEnd - CHECK.beltStart + 0.1, M.belt, CHECK.x + 0.05, CHECK.top + 0.01, (CHECK.beltStart + CHECK.beltEnd) / 2, scene, false);
  // Scanner
  box(0.5, 0.02, 0.3, M.black, CHECK.x + 0.05, CHECK.top + 0.01, CHECK.scanZ, scene, false);
  box(0.36, 0.005, 0.16, M.scanner, CHECK.x + 0.05, CHECK.top + 0.025, CHECK.scanZ, scene, false);
  box(0.06, 0.25, 0.3, M.black, CHECK.x - 0.27, CHECK.top + 0.13, CHECK.scanZ, scene);
  // Warentrenner
  box(0.4, 0.04, 0.05, M.cartRed, CHECK.x + 0.05, CHECK.top + 0.04, CHECK.beltStart - 0.05);
  // Monitor (Kassierer) und Kundendisplay
  const mon = new THREE.Group(); mon.position.set(CHECK.x - 0.25, CHECK.top, 7.15); scene.add(mon);
  box(0.06, 0.3, 0.06, M.black, 0, 0.15, 0, mon);
  box(0.05, 0.3, 0.42, M.black, 0, 0.4, 0, mon);
  const screen = box(0.005, 0.26, 0.38, M.screen, -0.028, 0.4, 0, mon, false);
  screen.userData = { kind: 'terminal' }; interactables.push(screen);
  const term = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.9, 0.7), M.hitbox); term.position.set(-0.4, 0.3, 0); term.userData = { kind: 'terminal' }; mon.add(term); interactables.push(term);
  // Kundendisplay
  box(0.03, 0.12, 0.25, M.black, CHECK.x + 0.35, CHECK.top + 0.3, 7.3);
  const cdTex = canvasTex(256, 128, () => {});
  const cd = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.11), new THREE.MeshBasicMaterial({ map: cdTex }));
  cd.position.set(CHECK.x + 0.368, CHECK.top + 0.3, 7.3); cd.rotation.y = Math.PI / 2; scene.add(cd);
  window.__custDisplay = cdTex;
  // Kartenterminal
  box(0.09, 0.03, 0.17, M.black, CHECK.x + 0.28, CHECK.top + 0.02, 6.95);
  // Kassenschublade + Stuhl
  box(0.45, 0.12, 0.45, M.black, CHECK.x - 0.15, CHECK.top - 0.12, 6.9);
  const chair = new THREE.Group(); chair.position.set(CHECK.x - 1.0, 0, 6.6); scene.add(chair);
  box(0.45, 0.06, 0.45, M.counter, 0, 0.6, 0, chair); box(0.05, 0.55, 0.05, M.frame, 0, 0.3, 0, chair); box(0.06, 0.45, 0.45, M.counter, -0.22, 0.85, 0, chair);
  solid(CHECK.x - 0.42, CHECK.x + 0.42, CHECK.z0, CHECK.z1);
  const ks = textPlane(`Kasse ${settings.registerNo}`, 0.9, 0.3, '#16324f', '#ffffff', 'bold 120px system-ui');
  ks.position.set(CHECK.x, 2.4, 7.3); ks.rotation.y = Math.PI / 2; scene.add(ks);
  box(0.02, H - 2.55, 0.02, M.frame, CHECK.x, 2.55 + (H - 2.55) / 2, 7.3, scene, false);
  // Papierkorb
  const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.22, 0.6, 18), new THREE.MeshStandardMaterial({ color: '#1f5fa8', roughness: 0.5 }));
  bin.position.set(1.6, 0.3, -11); bin.castShadow = true; bin.userData = { kind: 'bin' }; scene.add(bin); interactables.push(bin);
  const bs = textPlane('Papier', 0.5, 0.15, '#1f5fa8', '#fff', 'bold 120px system-ui'); bs.position.set(1.6, 0.75, -10.75); scene.add(bs);
}
function updateCustomerDisplay(text1, text2) {
  const t = window.__custDisplay, g = t.image.getContext('2d');
  g.fillStyle = '#071a0d'; g.fillRect(0, 0, 256, 128);
  g.fillStyle = '#6dff8b'; g.font = 'bold 22px monospace'; g.textAlign = 'left';
  g.fillText(text1.slice(0, 18), 10, 45); g.textAlign = 'right'; g.font = 'bold 34px monospace'; g.fillText(text2, 246, 105);
  t.needsUpdate = true;
}
updateCustomerDisplay(settings.storeName.slice(0, 18), 'Willkommen');

// ---------------------------------------------------------------- Lager: Kartons
const SPOTS = [];
for (const z of [-14.9, -11.3]) for (const x of [-10, -7.8, -5.6, -3.4, 3.4, 5.6, 7.8, 10]) SPOTS.push({ x, z, boxes: [] });
for (const sp of SPOTS) {
  box(1.2, 0.14, 0.95, M.pallet, sp.x, 0.07, sp.z);
  solid(sp.x - 0.62, sp.x + 0.62, sp.z - 0.5, sp.z + 0.5);
}
const BOX_SIZE = [0.55, 0.32, 0.42];
const boxGeo = new THREE.BoxGeometry(...BOX_SIZE);
const boxMatCache = new Map();
function boxMesh(p) {
  if (!boxMatCache.has(p.id)) boxMatCache.set(p.id, new THREE.MeshStandardMaterial({ map: boxTex(p), roughness: 0.85 }));
  const m = new THREE.Mesh(boxGeo, boxMatCache.get(p.id));
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
const looseBoxes = [];
function stockBox(pid, count) {
  const p = productById(pid);
  let sp = SPOTS.find((s) => s.boxes.length && s.boxes[0].pid === pid && s.boxes.length < 4) || SPOTS.find((s) => !s.boxes.length);
  if (!sp) sp = SPOTS.find((s) => s.boxes.length < 4);
  if (!sp) return false;
  const b = { pid, count, mesh: boxMesh(p), spot: sp };
  b.mesh.position.set(sp.x, 0.14 + BOX_SIZE[1] / 2 + sp.boxes.length * BOX_SIZE[1], sp.z);
  b.mesh.rotation.y = (Math.random() - 0.5) * 0.08;
  b.mesh.userData = { kind: 'box', box: b };
  scene.add(b.mesh); interactables.push(b.mesh);
  sp.boxes.push(b);
  return true;
}
function removeBoxFromWorld(b) {
  scene.remove(b.mesh);
  const i = interactables.indexOf(b.mesh); if (i >= 0) interactables.splice(i, 1);
  if (b.spot) { b.spot.boxes.splice(b.spot.boxes.indexOf(b), 1); b.spot = null; }
  const li = looseBoxes.indexOf(b); if (li >= 0) looseBoxes.splice(li, 1);
}
for (const p of PRODUCTS) { stockBox(p.id, p.box); stockBox(p.id, p.box); }

// ---------------------------------------------------------------- Einkaufswagen
const carts = [];
function cartMesh() {
  const g = new THREE.Group();
  const wire = M.cartMetal;
  const bw = 0.55, bl = 0.85, bh = 0.45, by = 0.5;
  box(bw, 0.02, bl, wire, 0, by, 0, g);
  for (const s of [-1, 1]) {
    box(0.02, bh, bl, wire, s * bw / 2, by + bh / 2, 0, g);
    for (let i = 0; i < 6; i++) box(0.012, bh, 0.012, wire, s * bw / 2, by + bh / 2, -bl / 2 + i * bl / 5, g, false);
  }
  box(bw, bh, 0.02, wire, 0, by + bh / 2, -bl / 2, g); box(bw, bh, 0.02, wire, 0, by + bh / 2, bl / 2, g);
  for (let i = 1; i < 5; i++) box(bw, 0.012, 0.012, wire, 0, by + i * bh / 5, bl / 2, g, false);
  box(bw + 0.04, 0.04, 0.04, M.cartRed, 0, by + bh + 0.12, bl / 2 + 0.12, g); // Griff
  for (const s of [-1, 1]) box(0.02, 0.15, 0.02, wire, s * bw / 2, by + bh + 0.05, bl / 2 + 0.06, g, false);
  box(bw - 0.05, 0.02, bl - 0.1, wire, 0, 0.18, 0, g);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    box(0.02, 0.4, 0.02, wire, sx * (bw / 2 - 0.03), 0.3, sz * (bl / 2 - 0.05), g, false);
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 12), M.black); w.rotation.z = Math.PI / 2; w.position.set(sx * (bw / 2 - 0.03), 0.05, sz * (bl / 2 - 0.05)); g.add(w);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function makeCart(x, z, rot, interactive = true) {
  const g = cartMesh(); g.position.set(x, 0, z); g.rotation.y = rot; scene.add(g);
  const c = { mesh: g, boxes: [], items: [] };
  if (interactive) {
    const hit = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.1, 1.1), M.hitbox); hit.position.y = 0.55; hit.userData = { kind: 'cart', cart: c }; g.add(hit); interactables.push(hit);
    carts.push(c);
  }
  return c;
}
for (let i = 0; i < 4; i++) makeCart(8.5, 6.2 + i * 0.32, Math.PI);
for (let i = 0; i < 2; i++) makeCart(-2 + i * 0.9, -12.5, 0.3);
{
  const s = textPlane('Einkaufswagen', 1.6, 0.3, '#c62828', '#fff', 'bold 90px system-ui'); s.position.set(8.5, 1.6, 8.2); scene.add(s);
}
function layoutCartBoxes(c) {
  c.boxes.forEach((b, i) => {
    c.mesh.add(b.mesh);
    b.mesh.position.set(0, 0.68 + Math.floor(i / 2) * BOX_SIZE[1], (i % 2 ? 0.2 : -0.2));
    b.mesh.rotation.set(0, Math.PI / 2, 0);
    b.mesh.scale.setScalar(0.8);
  });
}

// ---------------------------------------------------------------- Wegnetz für Kunden
const NODE_X = [-10.5, -3, 3, 10.5];
const NODE_Z = [-7.6, -2.5, 2.3];
const nodes = [];
for (const x of NODE_X) for (const z of NODE_Z) nodes.push(new THREE.Vector2(x, z));
nodes.push(new THREE.Vector2(3, 8.6), new THREE.Vector2(-7, 8.6), new THREE.Vector2(-7, 2.3));
const pathObstacles = () => obstacles.filter((o) => o[2] > -10.5 && o[3] < 9.8);
function segClear(a, b, pad = 0.32) {
  for (const o of pathObstacles()) {
    const minX = o[0] - pad, maxX = o[1] + pad, minZ = o[2] - pad, maxZ = o[3] + pad;
    let t0 = 0, t1 = 1;
    const dx = b.x - a.x, dz = b.y - a.y;
    let ok = true;
    for (const [p, q] of [[-dx, a.x - minX], [dx, maxX - a.x], [-dz, a.y - minZ], [dz, maxZ - a.y]]) {
      if (p === 0) { if (q < 0) { ok = false; break; } continue; }
      const r = q / p;
      if (p < 0) { if (r > t1) { ok = false; break; } if (r > t0) t0 = r; } else { if (r < t0) { ok = false; break; } if (r < t1) t1 = r; }
    }
    if (ok && t0 <= t1) return false;
  }
  return true;
}
function route(from, to) {
  if (segClear(from, to)) return [to.clone()];
  const all = [from, ...nodes, to];
  const n = all.length, dist = Array(n).fill(Infinity), prev = Array(n).fill(-1), done = Array(n).fill(false);
  dist[0] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0 || u === n - 1) break;
    done[u] = true;
    for (let v = 0; v < n; v++) {
      if (done[v] || v === u) continue;
      const d = all[u].distanceTo(all[v]);
      if (dist[u] + d < dist[v] && segClear(all[u], all[v])) { dist[v] = dist[u] + d; prev[v] = u; }
    }
  }
  if (prev[n - 1] < 0) return [to.clone()];
  const path = [];
  for (let v = n - 1; v > 0; v = prev[v]) path.unshift(all[v].clone());
  return path;
}

// ---------------------------------------------------------------- Kunden
const customers = [];
const queue = [];
const QUEUE_X = -7;
const queueSpot = (i) => new THREE.Vector2(QUEUE_X, 6.9 - i * 1.0);
const skin = ['#f1c9a5', '#e0ac85', '#c68b5f', '#8d5a3b', '#f6d7bd'];
const shirts = ['#3a6ea5', '#a53a3a', '#3aa56e', '#d9a32b', '#6b3aa5', '#333', '#e86a92', '#2b8f8f'];
const firstNames = ['Anna', 'Jonas', 'Leonie', 'Mehmet', 'Sophie', 'Lukas', 'Fatima', 'Paul', 'Mia', 'Erik', 'Hannelore', 'Kai', 'Lena', 'Ole', 'Ayşe', 'Frieda'];
function personMesh() {
  const g = new THREE.Group();
  const mat = (c, r = 0.7) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  const shirt = mat(shirts[Math.floor(Math.random() * shirts.length)]);
  const pants = mat(['#2c3e50', '#3b3b3b', '#5b4a3a', '#1f3a5f'][Math.floor(Math.random() * 4)]);
  const sk = mat(skin[Math.floor(Math.random() * skin.length)], 0.6);
  const h = 0.92 + Math.random() * 0.12;
  const legs = [];
  for (const s of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(s * 0.1, 0.85 * h, 0); g.add(hip);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.65 * h, 4, 8), pants); leg.position.y = -0.4 * h; hip.add(leg);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.22), mat('#222')); shoe.position.set(0, -0.82 * h, 0.04); hip.add(shoe);
    legs.push(hip);
  }
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.42 * h, 4, 12), shirt); torso.position.y = 1.2 * h; torso.scale.z = 0.7; g.add(torso);
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(s * 0.25, 1.42 * h, 0); g.add(sh);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.5 * h, 4, 8), shirt); arm.position.y = -0.3 * h; sh.add(arm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), sk); hand.position.y = -0.6 * h; sh.add(hand);
    arms.push(sh);
  }
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 18, 14), sk); head.position.y = 1.67 * h; g.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.135, 18, 10, 0, Math.PI * 2, 0, Math.PI * (0.4 + Math.random() * 0.25)), mat(['#2a1b10', '#6b4a2a', '#d9c27a', '#999', '#111'][Math.floor(Math.random() * 5)], 0.9));
  hair.position.y = 1.69 * h; hair.rotation.x = -0.25; g.add(hair);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), mat('#111')); e.position.set(s * 0.045, 1.69 * h, 0.115); g.add(e); }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return { g, legs, arms };
}
function basketMesh() {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: '#d32f2f', roughness: 0.5 });
  box(0.42, 0.02, 0.28, m, 0, 0, 0, g);
  for (const s of [-1, 1]) { box(0.42, 0.18, 0.02, m, 0, 0.09, s * 0.14, g); box(0.02, 0.18, 0.28, m, s * 0.21, 0.09, 0, g); }
  box(0.02, 0.02, 0.3, M.black, 0, 0.3, 0, g);
  return g;
}
function spawnCustomer() {
  const { g, legs, arms } = personMesh();
  g.position.set(3 + (Math.random() - 0.5), 0, 14);
  scene.add(g);
  // Einkaufsliste
  const n = 1 + Math.floor(Math.random() * 4);
  const pool = PRODUCTS.slice().sort(() => Math.random() - 0.5).slice(0, n);
  const list = pool.map((p) => ({ pid: p.id, qty: p.perKg ? 3 + Math.floor(Math.random() * 4) : 1 + Math.floor(Math.random() * (p.price < 200 ? 3 : 2)) }));
  const total = list.reduce((a, l) => a + (productById(l.pid).perKg ? 1 : l.qty), 0);
  const c = {
    g, legs, arms, name: firstNames[Math.floor(Math.random() * firstNames.length)],
    list, carried: [], path: [new THREE.Vector2(3, 8.6)], state: 'enter', wait: 0, phase: 0,
    patience: 120 + Math.random() * 80, mood: 0, missing: 0, speed: 1.05 + Math.random() * 0.35,
  };
  if (total > 4) {
    c.cart = makeCart(0, 0, 0, false);
    scene.remove(c.cart.mesh); g.add(c.cart.mesh);
    c.cart.mesh.position.set(0, 0, 0.75); c.cart.mesh.rotation.y = Math.PI;
    c.container = c.cart.mesh; c.slotFn = (i) => new THREE.Vector3(((i % 3) - 1) * 0.15, 0.6 + Math.floor(i / 9) * 0.1, ((Math.floor(i / 3) % 3) - 1) * 0.22);
    for (const a of arms) a.rotation.x = -1.2;
  } else {
    c.basket = basketMesh(); arms[1].add(c.basket); c.basket.position.set(-0.02, -0.66, 0); c.basket.rotation.y = Math.PI / 2;
    c.container = c.basket; c.slotFn = (i) => new THREE.Vector3(((i % 3) - 1) * 0.11, 0.06 + Math.floor(i / 6) * 0.08, ((Math.floor(i / 3) % 2) - 0.5) * 0.12);
  }
  customers.push(c);
  return c;
}
function nextShoppingTarget(c) {
  while (c.list.length) {
    const item = c.list[0];
    const fs = faces.filter((f) => f.pid === item.pid);
    if (!fs.length) { c.list.shift(); c.missing++; continue; }
    const f = fs.sort((a, b) => b.items.length - a.items.length)[0];
    c.face = f;
    const stand = new THREE.Vector2(f.x + (Math.random() - 0.5) * 2.6, f.z + f.s * 1.05);
    c.path = route(new THREE.Vector2(c.g.position.x, c.g.position.z), stand);
    c.state = 'toShelf';
    return;
  }
  if (!c.carried.length) {
    toast(`😠 ${c.name} hat nichts gefunden und geht wieder.`);
    game.rating = Math.max(0.5, game.rating - 0.25);
    leave(c);
    return;
  }
  queue.push(c);
  c.state = 'queue';
  c.queueIndex = -1;
}
function leave(c) {
  const qi = queue.indexOf(c); if (qi >= 0) queue.splice(qi, 1);
  const from = new THREE.Vector2(c.g.position.x, c.g.position.z);
  c.path = [...route(from, new THREE.Vector2(3, 8.6)), new THREE.Vector2(3, 11), new THREE.Vector2(3 + (Math.random() - 0.5) * 6, 16)];
  if (c.g.position.x < -5 && c.g.position.z > 3) c.path = [new THREE.Vector2(-7, 8.6), new THREE.Vector2(3, 8.6), new THREE.Vector2(3, 11), new THREE.Vector2(2, 16)];
  c.state = 'leaving';
}
function addCarried(c, p, weight) {
  const m = productMesh(p);
  if (p.perKg) m.scale.setScalar(0.9);
  const pos = c.slotFn(c.carried.length);
  m.position.copy(pos); m.position.y += m.userData.halfH * (p.shape === 'bar' ? 1 : 0.3);
  if (['bottle', 'carton', 'tall', 'pack'].includes(p.shape)) m.rotation.x = Math.PI / 2;
  c.container.add(m);
  c.carried.push({ pid: p.id, weight, mesh: m });
}
function updateCustomer(c, dt) {
  // Bewegung entlang des Pfades
  let moving = false;
  if (c.path.length) {
    const t = c.path[0];
    const pos = c.g.position;
    const dx = t.x - pos.x, dz = t.y - pos.z, d = Math.hypot(dx, dz);
    if (d < 0.06) { c.path.shift(); } else {
      const step = Math.min(d, c.speed * dt);
      pos.x += (dx / d) * step; pos.z += (dz / d) * step;
      const target = Math.atan2(dx, dz);
      let diff = target - c.g.rotation.y; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      c.g.rotation.y += diff * Math.min(1, dt * 8);
      moving = true;
    }
  }
  c.phase += dt * (moving ? 7 : 0);
  const sw = moving ? Math.sin(c.phase) * 0.5 : 0;
  c.legs[0].rotation.x = sw; c.legs[1].rotation.x = -sw;
  if (!c.cart) { c.arms[0].rotation.x = -sw * 0.7; }
  const facing = (ang) => { let diff = ang - c.g.rotation.y; diff = Math.atan2(Math.sin(diff), Math.cos(diff)); c.g.rotation.y += diff * Math.min(1, dt * 6); };

  switch (c.state) {
    case 'enter':
      if (!c.path.length) nextShoppingTarget(c);
      break;
    case 'toShelf':
      if (!c.path.length) { c.state = 'pick'; c.wait = 1.2 + Math.random(); }
      break;
    case 'pick': {
      facing(c.face.s > 0 ? Math.PI : 0);
      c.arms[0].rotation.x = -1.3;
      c.wait -= dt;
      if (c.wait <= 0) {
        c.arms[0].rotation.x = 0;
        const item = c.list.shift();
        const p = productById(item.pid);
        let got = 0;
        for (let i = 0; i < item.qty; i++) if (c.face.pid === item.pid && takeFromFace(c.face)) got++;
        if (got < item.qty) c.missing++;
        if (got) {
          if (p.perKg) addCarried(c, p, Math.round(got * (0.15 + Math.random() * 0.06) * 1000) / 1000);
          else for (let i = 0; i < got; i++) addCarried(c, p, null);
        }
        if (got < item.qty) toast(`⚠️ ${c.name}: „${p.name}“ ist ${got ? 'fast' : ''} ausverkauft!`);
        nextShoppingTarget(c);
      }
      break;
    }
    case 'queue': {
      const qi = queue.indexOf(c);
      if (qi !== c.queueIndex) {
        c.queueIndex = qi;
        c.path = route(new THREE.Vector2(c.g.position.x, c.g.position.z), queueSpot(Math.min(qi, 6)));
      }
      if (!c.path.length) facing(0);
      c.patience -= dt * (qi > 0 ? 1 : 0.5);
      if (qi === 0 && !c.path.length && !belt.length && register.lines.length === 0) {
        c.state = 'register';
        putOnBelt(c);
      } else if (c.patience <= 0 && qi > 0) {
        toast(`😤 ${c.name} hatte keine Lust mehr zu warten und lässt den Einkauf stehen.`);
        game.rating = Math.max(0.5, game.rating - 0.3);
        for (const it of c.carried) { const f = faces.find((x) => x.pid === it.pid && x.items.length < x.capacity); if (f) addToFace(f, productById(it.pid)); }
        for (const it of c.carried) it.mesh.parent?.remove(it.mesh);
        c.carried = [];
        leave(c);
      }
      break;
    }
    case 'register':
      facing(-Math.PI / 2);
      break;
    case 'leaving':
      if (!c.path.length) {
        scene.remove(c.g);
        customers.splice(customers.indexOf(c), 1);
      }
      break;
  }
}

// ---------------------------------------------------------------- Kassenband
const belt = []; // { pid, weight, mesh, customer }
const bagged = [];
function putOnBelt(c) {
  // Gleichartige Artikel bleiben zusammen, Äpfel als ein Beutel
  for (const it of c.carried) {
    c.container.remove(it.mesh);
    const p = productById(it.pid);
    const m = productMesh(p);
    m.rotation.y = Math.PI / 2;
    m.position.set(CHECK.x + 0.05, CHECK.top + 0.02 + m.userData.halfH, CHECK.beltStart);
    scene.add(m);
    belt.push({ pid: it.pid, weight: it.weight, mesh: m, customer: c });
  }
  c.carried = [];
  posUI.customerArrived(c);
}
function updateBelt(dt) {
  // Zwei Spuren nebeneinander; bei sehr vielen Artikeln werden die Abstände enger
  const lens = belt.map((b) => { const s = productById(b.pid).shape; return s === 'loaf' || s === 'chips' || s === 'pack' ? 0.24 : 0.17; });
  const room = CHECK.beltEnd - CHECK.beltStart;
  let need = 0; for (let i = 0; i < lens.length; i += 2) need += Math.max(lens[i], lens[i + 1] || 0) + 0.03;
  const k = need > room ? room / need : 1;
  let z = CHECK.beltEnd;
  for (let i = 0; i < belt.length; i += 2) {
    const len = Math.max(lens[i], lens[i + 1] || 0) * k + 0.03 * k;
    const target = z - len / 2;
    for (const [j, lane] of [[i, -0.12], [i + 1, 0.12]]) {
      const b = belt[j]; if (!b) continue;
      const m = b.mesh;
      m.position.x += (CHECK.x + 0.05 + lane - m.position.x) * Math.min(1, dt * 6);
      if (m.position.z < target) m.position.z = Math.min(target, m.position.z + 0.8 * dt);
      else m.position.z = target;
    }
    z -= len;
  }
}

// ---------------------------------------------------------------- Ton
let actx;
function beep(freq = 1800, dur = 0.08, type = 'square', vol = 0.06) {
  try {
    actx ??= new AudioContext();
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.value = freq; g.gain.value = vol;
    o.connect(g).connect(actx.destination);
    g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + dur);
    o.start(); o.stop(actx.currentTime + dur);
  } catch { /* kein Audio */ }
}
const chime = () => { beep(880, 0.25, 'sine', 0.05); setTimeout(() => beep(660, 0.35, 'sine', 0.05), 220); };

// ---------------------------------------------------------------- Meldungen & HUD
const msgEl = document.getElementById('msg');
function toast(text) {
  const d = document.createElement('div'); d.textContent = text; msgEl.prepend(d);
  setTimeout(() => d.remove(), 5000);
  while (msgEl.children.length > 5) msgEl.lastChild.remove();
}
const hudEl = document.getElementById('hud');
const hintEl = document.getElementById('hint');
function clockStr() { const m = Math.floor(game.minutes) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }
function updateHud() {
  const stars = '★'.repeat(Math.round(game.rating)) + '☆'.repeat(5 - Math.round(game.rating));
  let carry = '–';
  if (player.box) carry = `Karton ${productById(player.box.pid).name} (${player.box.count})`;
  if (player.cart) carry += ` · Wagen mit ${player.cart.boxes.length}/4 Kartons`;
  hudEl.innerHTML = `<b>${settings.storeName}</b><br>Tag ${game.day} · 🕗 ${clockStr()} · ${settings.storeOpen && isOpenHour() ? '<span style="color:#7f7">geöffnet</span>' : '<span style="color:#f77">geschlossen</span>'}<br>`
    + `💰 Konto: ${euro(game.money)}<br>⭐ ${stars} (${game.rating.toFixed(1)})<br>👥 Kunden: ${customers.length} · an der Kasse: ${queue.length}<br>📦 Hand: ${carry}`;
}
const isOpenHour = () => { const h = (game.minutes % 1440) / 60; return h >= 8 && h < 20; };

// ---------------------------------------------------------------- Spieler
const player = { pos: new THREE.Vector3(3, 0, 7.5), yaw: 0, pitch: 0, box: null, cart: null };
const keys = {};
let uiOpen = null; // 'pos' | 'set' | null
addEventListener('keydown', (e) => {
  if (e.code === 'Tab') { e.preventDefault(); toggleSettings(); return; }
  if (uiOpen === 'pos') { posUI.key(e); return; }
  if (uiOpen === 'set') { if (e.code === 'Escape') toggleSettings(false); return; }
  keys[e.code] = true;
  if (e.code === 'KeyE' && !e.repeat) { interact(); eHeld = 0; }
  if (e.code === 'KeyQ') drop();
  if (e.code === 'KeyB') { toggleSettings(true, 'order'); }
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
let eHeld = 0;
const canvas = renderer.domElement;
canvas.addEventListener('click', () => { if (!uiOpen && started) canvas.requestPointerLock(); });
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== canvas) return;
  player.yaw -= e.movementX * 0.0022;
  player.pitch = Math.max(-1.45, Math.min(1.45, player.pitch - e.movementY * 0.0022));
});
const PR = 0.3;
function collide(p) {
  for (let it = 0; it < 2; it++) for (const o of obstacles) {
    const cx = Math.max(o[0], Math.min(p.x, o[1])), cz = Math.max(o[2], Math.min(p.z, o[3]));
    const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
    if (d2 < PR * PR) {
      if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x = cx + (dx / d) * PR; p.z = cz + (dz / d) * PR; } else p.z = o[3] + PR;
    }
  }
  p.x = Math.max(-11.7, Math.min(11.7, p.x));
  p.z = Math.max(-15.7, Math.min(9.6, p.z));
  for (const c of customers) {
    const dx = p.x - c.g.position.x, dz = p.z - c.g.position.z, d = Math.hypot(dx, dz);
    if (d < 0.55 && d > 1e-4) { p.x = c.g.position.x + (dx / d) * 0.55; p.z = c.g.position.z + (dz / d) * 0.55; }
  }
}
function updatePlayer(dt) {
  if (!uiOpen) {
    const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0), s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    const sp = (keys.ShiftLeft || keys.ShiftRight ? 5.2 : 2.8) * (player.cart ? 0.75 : 1);
    const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
    const len = Math.hypot(f, s) || 1;
    player.pos.x += ((fx * f - fz * s) / len) * sp * dt;
    player.pos.z += ((fz * f + fx * s) / len) * sp * dt;
    collide(player.pos);
    player.bob = (player.bob || 0) + (f || s ? dt * sp * 2.2 : 0);
  }
  camera.position.set(player.pos.x, 1.65 + Math.sin(player.bob || 0) * 0.025, player.pos.z);
  camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
  if (player.cart) {
    const m = player.cart.mesh;
    m.position.set(player.pos.x - Math.sin(player.yaw) * 1.0, 0, player.pos.z - Math.cos(player.yaw) * 1.0);
    m.rotation.y = player.yaw;
  }
  // Tür
  const near = [player.pos, ...customers.map((c) => c.g.position)].some((p) => Math.abs(p.x - 3) < 2.5 && Math.abs(p.z - 10) < 2.6);
  const prev = doorOpen;
  doorOpen = THREE.MathUtils.clamp(doorOpen + (near ? 2 : -1.4) * dt, 0, 1);
  if (prev === 0 && doorOpen > 0 && customers.some((c) => c.state === 'enter')) chime();
  doorL.position.x = 2.1 - doorOpen * 1.7; doorR.position.x = 3.9 + doorOpen * 1.7;
}

// ---------------------------------------------------------------- Interaktion
const ray = new THREE.Raycaster();
ray.far = 2.8;
let target = null;
function findTarget() {
  ray.setFromCamera(new THREE.Vector2(0, 0), camera);
  const hits = ray.intersectObjects(interactables, false).filter((h) => !player.cart || !isChildOf(h.object, player.cart.mesh));
  return hits[0]?.object.userData || null;
}
function isChildOf(o, parent) { for (; o; o = o.parent) if (o === parent) return true; return false; }
function hintFor(t) {
  if (!t) return '';
  if (t.kind === 'face') {
    const f = t.face, p = productById(f.pid);
    const info = `${p ? p.name : 'leeres Fach'} · ${f.items.length}/${f.capacity}`;
    if (player.box) {
      if (player.box.count === 0) return `${info} – Karton leer`;
      if (player.box.pid === f.pid || (f.items.length === 0)) return `${info} – [E] halten: einräumen`;
      return `${info} – passt nicht (${productById(player.box.pid).name})`;
    }
    if (player.cart?.boxes.some((b) => b.pid === f.pid)) return `${info} – [E] halten: aus dem Wagen einräumen`;
    return info;
  }
  if (t.kind === 'box') {
    const b = t.box;
    const what = `Karton ${productById(b.pid).name} (${b.count} Stück)`;
    if (player.box) return what;
    if (player.cart) return `${what} – [E] in den Wagen laden`;
    return `${what} – [E] nehmen`;
  }
  if (t.kind === 'cart') {
    if (player.box) return '[E] Karton in den Wagen legen';
    return `Einkaufswagen – [E] schieben${t.cart.boxes.length ? `, ${t.cart.boxes.length} Kartons drin` : ''}`;
  }
  if (t.kind === 'terminal') return '[E] Kasse bedienen';
  if (t.kind === 'bin') return player.box ? '[E] Karton entsorgen' : 'Papiermüll';
  return '';
}
function interact(repeat = false) {
  const t = target;
  if (!t) return;
  if (t.kind === 'face') {
    const f = t.face;
    let src = player.box && player.box.count > 0 ? player.box : null;
    if (!src && player.cart) src = player.cart.boxes.find((b) => b.pid === f.pid && b.count > 0);
    if (!src) return;
    if (f.items.length === 0 && f.pid !== src.pid) {
      f.pid = src.pid; faceProducts[f.index] = src.pid; drawTag(f); save();
      toast(`Fach neu belegt: ${productById(src.pid).name}`);
    }
    if (src.pid !== f.pid) { if (!repeat) toast('Dieser Artikel gehört nicht in dieses Fach.'); return; }
    if (addToFace(f, productById(src.pid))) {
      src.count--;
      beep(500 + Math.random() * 80, 0.03, 'triangle', 0.03);
      if (src.count === 0) {
        if (src === player.box) { camera.remove(player.box.mesh); player.box = null; toast('Karton leer – ab ins Altpapier.'); }
        else { player.cart.mesh.remove(src.mesh); player.cart.boxes.splice(player.cart.boxes.indexOf(src), 1); layoutCartBoxes(player.cart); }
      }
    } else if (!repeat) toast('Das Fach ist voll.');
    return;
  }
  if (repeat) return;
  if (t.kind === 'box') {
    let b = t.box;
    if (b.spot) b = b.spot.boxes[b.spot.boxes.length - 1];
    if (player.box) return;
    if (player.cart) {
      if (player.cart.boxes.length >= 4) { toast('Der Wagen ist voll (4 Kartons).'); return; }
      removeBoxFromWorld(b); player.cart.boxes.push(b); layoutCartBoxes(player.cart);
      return;
    }
    removeBoxFromWorld(b);
    player.box = b;
    b.mesh.scale.setScalar(1); b.mesh.rotation.set(0, 0, 0);
    b.mesh.position.set(0, -0.42, -0.62);
    camera.add(b.mesh);
    return;
  }
  if (t.kind === 'cart') {
    const c = t.cart;
    if (player.box && c.boxes.length < 4) {
      camera.remove(player.box.mesh); c.boxes.push(player.box); player.box = null; layoutCartBoxes(c);
      return;
    }
    if (!player.cart && !player.box) { player.cart = c; toast('Du schiebst den Wagen. [Q] loslassen'); }
    return;
  }
  if (t.kind === 'terminal') { posUI.open(); return; }
  if (t.kind === 'bin' && player.box) {
    camera.remove(player.box.mesh);
    if (player.box.count) toast(`${player.box.count} Artikel mit entsorgt …`);
    player.box = null;
  }
}
function drop() {
  if (player.box) {
    const b = player.box; player.box = null;
    camera.remove(b.mesh);
    const x = player.pos.x - Math.sin(player.yaw) * 0.8, z = player.pos.z - Math.cos(player.yaw) * 0.8;
    b.mesh.position.set(x, BOX_SIZE[1] / 2, z); b.mesh.rotation.set(0, player.yaw, 0);
    scene.add(b.mesh); interactables.push(b.mesh); looseBoxes.push(b);
    if (b.count === 0) { removeBoxFromWorld(b); toast('Leeren Karton entsorgt.'); }
    return;
  }
  if (player.cart) { player.cart = null; toast('Wagen abgestellt.'); }
}

// ---------------------------------------------------------------- Kassen-Oberfläche
const $ = (id) => document.getElementById(id);
const posEl = $('pos');
const posUI = {
  mode: 'scan', input: '', qty: 1, sel: -1, customer: null, given: 0, msg: 'Kasse bereit',
  open() {
    uiOpen = 'pos'; document.exitPointerLock?.();
    player.pos.set(CHECK.x - 0.95, 0, 6.9); player.yaw = -Math.PI / 2; player.pitch = -0.35;
    if (player.cart) { player.cart = null; }
    posEl.style.display = 'block';
    this.render();
  },
  close() { uiOpen = null; posEl.style.display = 'none'; canvas.requestPointerLock?.(); },
  customerArrived(c) {
    this.customer = c; this.mode = 'scan';
    this.msg = `${c.name} legt ${belt.length} Artikel aufs Band`;
    $('receiptWrap').style.display = 'none';
    if (uiOpen === 'pos') this.render();
    else toast(`🛒 ${c.name} wartet an Kasse ${settings.registerNo} – [E] am Monitor`);
  },
  lines() { return register.lines; },
  scanNext() {
    if (this.mode !== 'scan') return;
    const b = belt.shift();
    if (!b) { this.msg = 'Kein Artikel auf dem Band'; this.render(); return; }
    this.scanItem(b);
  },
  scanItem(b) {
    const p = productById(b.pid);
    if (settings.scannerBeep) beep();
    // auf die Ablage schieben
    b.mesh.position.set(CHECK.x + 0.05 + (Math.random() - 0.5) * 0.2, b.mesh.position.y, CHECK.bagZ + (Math.random() - 0.5) * 0.2);
    bagged.push(b);
    if (p.perKg) register.add(p, { weight: b.weight, ref: [b] });
    else register.add(p, { qty: 1, ref: [b] });
    this.msg = p.perKg ? `${p.name}  ${b.weight.toFixed(3).replace('.', ',')} kg` : p.name;
    this.sel = register.lines.length - 1;
    this.render();
  },
  plu(code, qty) {
    const p = PRODUCTS.find((x) => String(x.plu) === String(code) || x.ean === String(code));
    if (!p) { this.msg = `PLU/EAN ${code} unbekannt`; beep(300, 0.25, 'sawtooth'); this.render(); return; }
    const refs = [];
    for (let i = 0; i < qty; i++) { const bi = belt.findIndex((b) => b.pid === p.id); if (bi < 0) break; refs.push(belt.splice(bi, 1)[0]); }
    if (settings.scannerBeep) beep(1400, 0.06);
    for (const b of refs) { b.mesh.position.set(CHECK.x + 0.05 + (Math.random() - 0.5) * 0.2, b.mesh.position.y, CHECK.bagZ + (Math.random() - 0.5) * 0.2); bagged.push(b); }
    if (p.perKg) {
      const w = refs[0]?.weight ?? Math.round((0.5 + Math.random()) * 1000) / 1000;
      register.add(p, { weight: w, ref: refs.length ? refs : null });
      this.msg = `Waage: ${w.toFixed(3).replace('.', ',')} kg`;
    } else {
      register.add(p, { qty, ref: refs.length ? refs : null });
      this.msg = `${qty} x ${p.name}`;
    }
    this.sel = register.lines.length - 1;
    this.render();
  },
  voidLine() {
    const i = this.sel >= 0 ? this.sel : register.lines.length - 1;
    const l = register.voidLine(i);
    if (!l) return;
    for (const b of l.ref || []) { bagged.splice(bagged.indexOf(b), 1); belt.unshift(b); b.mesh.position.z = CHECK.beltStart; }
    this.msg = `STORNO ${l.name}`; this.sel = -1; beep(400, 0.15, 'square');
    this.render();
  },
  voidAll() {
    const old = register.voidAll();
    for (const l of old) for (const b of l.ref || []) { bagged.splice(bagged.indexOf(b), 1); belt.unshift(b); b.mesh.position.z = CHECK.beltStart; }
    this.mode = 'scan'; this.msg = 'Bon abgebrochen'; this.render();
  },
  startCash() {
    if (!register.lines.length) { this.msg = 'Keine Artikel'; this.render(); return; }
    if (belt.length && this.customer) { this.msg = 'Es liegt noch Ware auf dem Band!'; beep(300, 0.2, 'sawtooth'); this.render(); return; }
    const t = register.totals();
    this.mode = 'cash'; this.input = '';
    this.given = this.customer ? customerCash(t.total) : 0;
    this.msg = this.customer ? `${this.customer.name} gibt ${euro(this.given)} – Betrag eintippen, OK` : 'Gegebenen Betrag eintippen, OK';
    this.render();
  },
  startCard() {
    if (!register.lines.length) { this.msg = 'Keine Artikel'; this.render(); return; }
    if (belt.length && this.customer) { this.msg = 'Es liegt noch Ware auf dem Band!'; this.render(); return; }
    this.mode = 'card'; this.msg = 'Bitte Karte einstecken …'; this.render();
    setTimeout(() => { this.msg = 'PIN-Eingabe …'; this.render(); }, 900);
    setTimeout(() => {
      if (this.mode !== 'card') return;
      if (this.customer && Math.random() * 100 < settings.cardDeclineRate) {
        this.msg = '❌ Karte abgelehnt – Kunde zahlt bar'; beep(250, 0.4, 'sawtooth'); this.render();
        setTimeout(() => this.startCash(), 1200);
        return;
      }
      this.finish('karte', 0, 0);
    }, 2200);
  },
  confirmCash() {
    const entered = parseInt(this.input || '0', 10);
    const t = register.totals();
    if (entered < t.total) { this.msg = `Betrag zu niedrig (${euro(entered)})`; beep(300, 0.2, 'sawtooth'); this.render(); return; }
    const change = entered - t.total;
    if (change === 0) { this.finish('bar', entered, this.customer ? this.given : entered); return; }
    // Rückgeld aus der Schublade abzählen
    this.mode = 'change'; this.entered = entered; this.handed = 0;
    this.msg = `Rückgeld: ${euro(change)} – aus der Schublade geben`;
    beep(900, 0.15, 'triangle', 0.05);
    this.render();
  },
  giveChange() {
    const t = register.totals();
    const trueGiven = this.customer ? this.given : this.entered;
    // Kassendifferenz ergibt sich aus dem, was wirklich herausgegeben wurde
    const effective = trueGiven - this.handed + (this.entered - t.total);
    this.finish('bar', this.entered, effective, trueGiven - t.total - this.handed);
  },
  finish(method, given, trueGiven, handDiff = 0) {
    const extra = register.lines.filter((l) => !l.ref).length;
    let res;
    try { res = register.pay(method, given, trueGiven); } catch (e) { this.msg = e.message; this.render(); return; }
    beep(1200, 0.08, 'sine'); setTimeout(() => beep(1600, 0.12, 'sine'), 90);
    game.money += res.totals.total + (method === 'bar' ? trueGiven - given : 0);
    $('receipt').textContent = res.text; $('receiptWrap').style.display = 'block';
    updateCustomerDisplay('Danke!', euro(res.totals.total).replace(' €', ''));
    this.msg = method === 'bar' ? `Rückgeld: ${euro(res.change)}` : 'Kartenzahlung erfolgreich';
    const c = this.customer;
    if (c) {
      let mood = 0.08 - c.missing * 0.15;
      if (extra) { mood -= 0.2; toast(`😠 ${c.name}: „Das habe ich gar nicht gekauft!“`); }
      if (method === 'bar' && handDiff !== 0) {
        const diff = handDiff;
        toast(diff > 0 ? `😠 ${c.name}: „Sie haben mir ${euro(diff)} zu wenig rausgegeben!“` : `😊 ${c.name} freut sich über ${euro(-diff)} zu viel Wechselgeld.`);
        if (diff > 0) mood -= 0.25;
      }
      if (register.discountPct) mood += 0.05;
      game.rating = THREE.MathUtils.clamp(game.rating + mood, 0.5, 5);
      game.served++;
      // Ware einpacken
      for (const b of bagged) scene.remove(b.mesh);
      bagged.length = 0;
      for (const b of res.sold.flatMap((l) => l.ref || [])) scene.remove(b.mesh);
      leave(c);
      this.customer = null;
    } else {
      for (const b of bagged) scene.remove(b.mesh); bagged.length = 0;
    }
    this.mode = 'scan'; this.input = ''; this.sel = -1;
    this.render();
  },
  pressKey(k) {
    if (k === 'C') { this.input = ''; this.qty = 1; }
    else if (k === '⌫') this.input = this.input.slice(0, -1);
    else if (k === 'X') { this.qty = Math.max(1, parseInt(this.input || '1', 10)); this.input = ''; this.msg = `Menge ${this.qty} x`; }
    else if (k === 'PLU') { if (this.input) { this.plu(this.input, this.qty); this.input = ''; this.qty = 1; } return; }
    else if (k === 'OK') { if (this.mode === 'change') { this.giveChange(); return; } if (this.mode === 'cash') this.confirmCash(); else if (this.input) this.pressKey('PLU'); else this.scanNext(); return; }
    else if (/^\d+$/.test(k)) { if (this.input.length < 13) this.input += k; }
    else if (k.endsWith('€')) { this.input = String(parseInt(k, 10) * 100); }
    this.render();
  },
  key(e) {
    if (e.code === 'Escape') { this.close(); return; }
    if (/^\d$/.test(e.key)) this.pressKey(e.key);
    else if (e.key === 'Enter') this.pressKey('OK');
    else if (e.key === 'Backspace') this.pressKey('⌫');
    else if (e.key === 'x' || e.key === '*') this.pressKey('X');
    else if (e.key === ' ') { e.preventDefault(); this.scanNext(); }
    else if (e.key === 'Delete') this.voidLine();
    else if (e.key === 'ArrowUp') { this.sel = Math.max(0, (this.sel < 0 ? register.lines.length : this.sel) - 1); this.render(); }
    else if (e.key === 'ArrowDown') { this.sel = Math.min(register.lines.length - 1, this.sel + 1); this.render(); }
  },
  render() {
    $('posTitle').textContent = `Kasse ${settings.registerNo} · ${settings.storeName}`;
    $('posInfo').textContent = `${settings.cashier} · ${new Date().toLocaleDateString('de-DE')} ${clockStr()} · Bon ${register.receiptNo}`;
    const t = register.totals();
    $('lines').innerHTML = register.lines.map((l, i) => `<tr data-i="${i}" class="${i === this.sel ? 'sel' : ''}"><td>${l.name}${l.ref ? '' : ' <small style="color:#c33">(manuell)</small>'}${l.pfand ? `<br><small>+ Pfand ${euro(l.pfand)}</small>` : ''}</td>`
      + `<td class="r">${l.weight != null ? l.weight.toFixed(3).replace('.', ',') + ' kg' : l.qty}</td><td class="r">${euro(l.unit)}${l.weight != null ? '/kg' : ''}</td><td class="r">${euro(l.amount + l.pfand)}</td><td>${l.vat}</td></tr>`).join('')
      + (t.discount ? `<tr><td>Rabatt ${register.discountPct} %</td><td></td><td></td><td class="r">${euro(-t.discount)}</td><td></td></tr>` : '');
    $('sum').textContent = euro(t.total);
    const c = this.customer;
    $('queueInfo').innerHTML = c ? `Kunde: <b>${c.name}</b> · auf dem Band: <b>${belt.length}</b> Artikel · Warteschlange: ${Math.max(0, queue.length - 1)}` : `Kein Kunde an der Kasse · Warteschlange: ${queue.length}`;
    let inp = this.input;
    if (this.mode === 'cash') inp = euro(parseInt(inp || '0', 10));
    if (this.mode === 'change') inp = euro(this.entered);
    $('disp').textContent = `${this.msg}\n${this.mode === 'cash' || this.mode === 'change' ? 'GEGEBEN: ' : this.qty > 1 ? `${this.qty} X ` : 'EINGABE: '}${inp}`;
    if (register.lines.length) {
      const last = register.lines[register.lines.length - 1];
      updateCustomerDisplay(last.name, euro(t.total).replace(' €', ''));
    }
    $('scanNext').disabled = this.mode !== 'scan';
    $('drawer').style.display = this.mode === 'change' ? 'block' : 'none';
    $('keys').style.display = this.mode === 'change' ? 'none' : '';
    if (this.mode === 'change') { $('handed').textContent = euro(this.handed); $('due').textContent = euro(this.entered - t.total); }
  },
};
{
  const keysEl = $('keys');
  for (const k of ['7', '8', '9', 'C', '4', '5', '6', 'X', '1', '2', '3', '⌫', '0', '00', 'PLU', 'OK', '5 €', '10 €', '20 €', '50 €']) {
    const b = document.createElement('button');
    b.textContent = k; b.className = /^[\d]+$/.test(k) ? 'sec' : k === 'OK' ? 'grn' : k === 'C' ? 'red' : '';
    b.onclick = () => posUI.pressKey(k.replace(' ', ''));
    keysEl.append(b);
  }
  const plu = $('plu');
  for (const p of PRODUCTS) {
    const b = document.createElement('button');
    b.innerHTML = `<b>${p.plu}</b> ${p.name.split(' ').slice(0, 2).join(' ')}`;
    b.onclick = () => { posUI.plu(p.plu, posUI.qty); posUI.qty = 1; posUI.input = ''; };
    plu.append(b);
  }
  const money = $('money');
  for (const c of [5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1]) {
    const b = document.createElement('button');
    b.className = c >= 500 ? 'note' : c >= 10 ? 'coin' : 'cu';
    b.textContent = c >= 100 ? `${c / 100} €` : `${c} ct`;
    b.onclick = () => { posUI.handed += c; beep(c >= 500 ? 300 : 2400, 0.04, 'triangle', 0.04); posUI.render(); };
    money.append(b);
  }
  $('handReset').onclick = () => { posUI.handed = 0; posUI.render(); };
  $('handGive').onclick = () => posUI.giveChange();
  $('scanNext').onclick = () => posUI.scanNext();
  $('scanAll').onclick = () => { let n = 0; const go = () => { if (belt.length && posUI.mode === 'scan') { posUI.scanNext(); n++; setTimeout(go, 180); } }; go(); };
  $('voidLine').onclick = () => posUI.voidLine();
  $('voidAll').onclick = () => posUI.voidAll();
  $('payCash').onclick = () => posUI.startCash();
  $('payCard').onclick = () => posUI.startCard();
  $('posClose').onclick = () => posUI.close();
  $('lines').onclick = (e) => { const tr = e.target.closest('tr[data-i]'); if (tr) { posUI.sel = +tr.dataset.i; posUI.render(); } };
  $('discount').onclick = () => {
    if (!settings.allowDiscount) { posUI.msg = 'Rabatt ist in den Einstellungen gesperrt'; posUI.render(); return; }
    const p = parseInt(posUI.input || '0', 10);
    if (p < 0 || p > settings.maxDiscount) { posUI.msg = `Rabatt max. ${settings.maxDiscount} %`; posUI.render(); return; }
    register.discountPct = p; posUI.input = ''; posUI.msg = p ? `Rabatt ${p} % (erst Zahl, dann Rabatt)` : 'Zahl eingeben, dann Rabatt % drücken';
    posUI.render();
  };
  $('zrep').onclick = () => {
    if (register.lines.length) { posUI.msg = 'Erst den offenen Bon abschließen'; posUI.render(); return; }
    $('receipt').textContent = register.zReport(); $('receiptWrap').style.display = 'block';
    posUI.msg = 'Z-Bericht gedruckt, Tageszähler zurückgesetzt'; posUI.render();
  };
}

// ---------------------------------------------------------------- Einstellungen & Bestellung
const setEl = $('set');
let setTab = 'kasse';
function toggleSettings(force, tab) {
  const open = force ?? uiOpen !== 'set';
  if (uiOpen === 'pos') return;
  if (tab) setTab = tab;
  if (open) { uiOpen = 'set'; document.exitPointerLock?.(); setEl.style.display = 'block'; renderSettings(); } else { uiOpen = null; setEl.style.display = 'none'; }
}
function stockSummary(pid) {
  const shelf = faces.filter((f) => f.pid === pid).reduce((a, f) => a + f.items.length, 0);
  const store = SPOTS.flatMap((s) => s.boxes).concat(looseBoxes).filter((b) => b.pid === pid).reduce((a, b) => a + b.count, 0);
  return { shelf, store };
}
function renderSettings() {
  const tabs = [['kasse', 'Kasse'], ['artikel', 'Artikel & Preise'], ['regale', 'Regale'], ['order', 'Bestellen'], ['markt', 'Markt']];
  let h = `<div style="display:flex;justify-content:space-between;align-items:center"><h2>⚙️ Einstellungen</h2><button class="sec" data-close>Schließen (Tab)</button></div>`;
  h += `<div style="display:flex;gap:6px;margin-bottom:12px">${tabs.map(([k, n]) => `<button data-tab="${k}" class="${k === setTab ? '' : 'sec'}">${n}</button>`).join('')}</div>`;
  const inp = (key, type = 'text', extra = '') => `<input data-set="${key}" type="${type}" value="${settings[key]}" ${extra}>`;
  const chk = (key) => `<input data-set="${key}" type="checkbox" ${settings[key] ? 'checked' : ''}>`;
  if (setTab === 'kasse') {
    h += `<div class="grid">
      <label>Kassennummer ${inp('registerNo', 'number', 'min=1 max=99 style="width:70px"')}</label>
      <label>Kassierer / Bediener ${inp('cashier')}</label>
      <label>MwSt. A (regulär) % ${inp('vatA', 'number', 'min=0 max=30 step=0.5 style="width:70px"')}</label>
      <label>MwSt. B (ermäßigt) % ${inp('vatB', 'number', 'min=0 max=30 step=0.5 style="width:70px"')}</label>
      <label>Scanner-Piepton ${chk('scannerBeep')}</label>
      <label>Rabatte erlaubt ${chk('allowDiscount')}</label>
      <label>Max. Rabatt % ${inp('maxDiscount', 'number', 'min=0 max=100 style="width:70px"')}</label>
      <label>Karte abgelehnt (Wahrsch. %) ${inp('cardDeclineRate', 'number', 'min=0 max=100 style="width:70px"')}</label>
      <label>Bon-Kopf: Marktname ${inp('storeName')}</label>
      <label>Bon-Kopf: Adresse ${inp('storeAddress')}</label>
      <label>Bon-Fuß ${inp('receiptFooter')}</label></div>
      <p style="font-size:13px;color:#556">Tastatur an der Kasse: Ziffern, <kbd>Enter</kbd> = OK/PLU, <kbd>Leertaste</kbd> = scannen, <kbd>X</kbd> = Menge, <kbd>Entf</kbd> = Storno Zeile, <kbd>↑↓</kbd> Zeile wählen.
      Die TSE-Angabe auf dem Bon ist nur simuliert.</p>`;
  } else if (setTab === 'artikel') {
    h += `<table><tr><th>PLU</th><th>EAN</th><th>Artikel</th><th>VK €</th><th>EK €</th><th>Marge</th><th>MwSt</th><th>Pfand €</th><th>Regal</th><th>Lager</th></tr>`;
    for (const p of PRODUCTS) {
      const s = stockSummary(p.id);
      const margin = p.price ? Math.round(((p.price - p.cost) / p.price) * 100) : 0;
      h += `<tr><td>${p.plu}</td><td><small>${p.ean}</small></td><td>${p.name}${p.perKg ? ' <small>(je kg)</small>' : ''}</td>
        <td><input data-prod="${p.id}" data-f="price" type="number" step="0.01" min="0" value="${(p.price / 100).toFixed(2)}" style="width:80px"></td>
        <td><input data-prod="${p.id}" data-f="cost" type="number" step="0.01" min="0" value="${(p.cost / 100).toFixed(2)}" style="width:80px"></td>
        <td style="color:${margin < 15 ? '#c33' : '#286'}">${margin} %</td>
        <td><select data-prod="${p.id}" data-f="vat"><option value="A" ${p.vat === 'A' ? 'selected' : ''}>A ${settings.vatA}%</option><option value="B" ${p.vat === 'B' ? 'selected' : ''}>B ${settings.vatB}%</option></select></td>
        <td><input data-prod="${p.id}" data-f="pfand" type="number" step="0.01" min="0" value="${(p.pfand / 100).toFixed(2)}" style="width:70px"></td>
        <td>${s.shelf}</td><td>${s.store}</td></tr>`;
    }
    h += '</table><p style="font-size:13px;color:#556">Preise ändern sich sofort an der Kasse und auf den Preisschildern. Zu teure Preise verärgern Kunden nicht – aber zu wenig Ware schon.</p>';
  } else if (setTab === 'regale') {
    h += `<table><tr><th>Regal</th><th>Seite</th><th>Artikel</th><th>Bestand</th></tr>`;
    for (const f of faces) {
      h += `<tr><td>${aisleNames[f.unit]}</td><td>${f.side ? 'hinten' : 'vorne'}</td><td><select data-face="${f.index}">${PRODUCTS.map((p) => `<option value="${p.id}" ${p.id === f.pid ? 'selected' : ''}>${p.name}</option>`).join('')}</select></td><td>${f.items.length}/${f.capacity}</td></tr>`;
    }
    h += '</table><p style="font-size:13px;color:#556">Beim Umbelegen kommt die vorhandene Ware als Karton zurück ins Lager.</p>';
  } else if (setTab === 'order') {
    h += `<p>Kontostand: <b>${euro(game.money)}</b>. Die Lieferung kommt nach etwa 10 Sekunden ins Lager (hinter der Tür „LAGER“).</p><table><tr><th>Artikel</th><th>Regal</th><th>Lager</th><th>Karton</th><th>EK je Karton</th><th></th></tr>`;
    for (const p of PRODUCTS) {
      const s = stockSummary(p.id);
      h += `<tr><td>${p.name}</td><td>${s.shelf}</td><td>${s.store}</td><td>${p.box} Stk</td><td>${euro(p.cost * p.box)}</td><td><button data-order="${p.id}">Bestellen</button></td></tr>`;
    }
    h += `</table>${game.orderQueue.length ? `<p>Unterwegs: ${game.orderQueue.map((o) => productById(o.pid).name).join(', ')}</p>` : ''}`;
  } else if (setTab === 'markt') {
    h += `<div class="grid">
      <label>Markt geöffnet ${chk('storeOpen')}</label>
      <label>Sekunden zwischen Kunden ${inp('customerInterval', 'number', 'min=4 max=120 style="width:70px"')}</label>
      <label>Max. Kunden gleichzeitig ${inp('maxCustomers', 'number', 'min=1 max=15 style="width:70px"')}</label></div>
      <p>Bediente Kunden heute: ${game.served}</p>
      <button class="red" data-reset>Einstellungen auf Standard zurücksetzen</button>`;
  }
  setEl.innerHTML = h;
}
setEl.addEventListener('click', (e) => {
  const t = e.target;
  if (t.dataset.close !== undefined) toggleSettings(false);
  else if (t.dataset.tab) { setTab = t.dataset.tab; renderSettings(); }
  else if (t.dataset.order) {
    const p = productById(t.dataset.order), cost = p.cost * p.box;
    if (game.money < cost) { toast('Nicht genug Geld auf dem Konto.'); return; }
    game.money -= cost; game.orderQueue.push({ pid: p.id, eta: 10 });
    toast(`📦 Bestellt: ${p.name} (${euro(cost)})`); renderSettings();
  } else if (t.dataset.reset !== undefined) {
    if (t.dataset.reset !== 'sure') { t.dataset.reset = 'sure'; t.textContent = 'Wirklich zurücksetzen? Nochmal klicken'; } else { try { localStorage.removeItem(SAVE_KEY); } catch {} location.reload(); }
  }
});
setEl.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.set) {
    const k = t.dataset.set;
    settings[k] = t.type === 'checkbox' ? t.checked : t.type === 'number' ? Number(t.value) : t.value;
    if (k === 'vatA' || k === 'vatB') renderSettings();
  } else if (t.dataset.prod) {
    const p = productById(t.dataset.prod), f = t.dataset.f;
    p[f] = f === 'vat' ? t.value : Math.max(0, Math.round(Number(t.value) * 100));
    for (const face of faces) if (face.pid === p.id) drawTag(face);
    // offene Positionen nicht nachträglich ändern (wie an echten Kassen)
    renderSettings();
  } else if (t.dataset.face) {
    const f = faces[+t.dataset.face];
    if (f.items.length) {
      const n = f.items.length;
      while (f.items.length) takeFromFace(f);
      if (!stockBox(f.pid, n)) toast('Lager voll – Ware ging verloren.');
      else toast(`${n} x ${productById(f.pid).name} als Karton ins Lager gebracht.`);
    }
    f.pid = t.value; faceProducts[f.index] = t.value; drawTag(f);
    renderSettings();
  }
  save();
});

// ---------------------------------------------------------------- Spielschleife
let started = false;
$('go').onclick = () => { $('start').style.display = 'none'; started = true; canvas.requestPointerLock(); beep(1000, 0.01, 'sine', 0.001); };
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && started && !uiOpen) { hintEl.style.display = 'block'; hintEl.textContent = 'Klicken, um weiterzuspielen'; }
});
const clock = new THREE.Clock();
let hudTimer = 0;
function tick() {
  const dt = Math.min(0.05, clock.getDelta());
  if (started) {
    const night = !isOpenHour() && !customers.length;
    game.minutes += dt * (night ? 40 : 1);
    if (Math.floor(game.minutes / 1440) + 1 > game.day) { game.day = Math.floor(game.minutes / 1440) + 1; toast(`☀️ Tag ${game.day} beginnt.`); }
    // Kunden erzeugen
    game.spawnTimer -= dt;
    if (game.spawnTimer <= 0) {
      game.spawnTimer = settings.customerInterval * (1.3 - game.rating / 10) * (0.6 + Math.random() * 0.8);
      if (settings.storeOpen && isOpenHour() && customers.length < settings.maxCustomers) spawnCustomer();
    }
    // Lieferungen
    for (const o of game.orderQueue) o.eta -= dt;
    for (const o of game.orderQueue.filter((x) => x.eta <= 0)) {
      if (stockBox(o.pid, productById(o.pid).box)) toast(`🚚 Lieferung angekommen: ${productById(o.pid).name}`);
      else { toast('Lager voll! Lieferung zurückerstattet.'); game.money += productById(o.pid).cost * productById(o.pid).box; }
    }
    game.orderQueue = game.orderQueue.filter((x) => x.eta > 0);
  }
  for (const c of customers.slice()) updateCustomer(c, dt);
  updatePlayer(dt);
  updateBelt(dt);
  if (!uiOpen && started) {
    target = findTarget();
    if (keys.KeyE && target?.kind === 'face') { eHeld += dt; if (eHeld > 0.25) { eHeld -= 0.1; interact(true); } }
    const h = hintFor(target);
    if (document.pointerLockElement === canvas) { hintEl.style.display = h ? 'block' : 'none'; hintEl.textContent = h; }
  } else if (uiOpen) hintEl.style.display = 'none';
  hudTimer -= dt;
  if (hudTimer <= 0) { updateHud(); hudTimer = 0.25; }
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}
tick();

// Für automatische Tests
window.__game = { game, player, customers, queue, belt, register, posUI, faces, spawnCustomer, settings, SPOTS, interact: () => interact(), get target() { return target; } };
