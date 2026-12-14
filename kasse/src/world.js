// Aufbau der Welt: Supermarkt, Lager, Parkplatz, Straße und Häuserzeile.
import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { assets, pbr } from './assets.js';
import { productById, PRODUCTS } from './data.js';
import { InstancedProduct, productTemplate } from './products.js';
import { NavGrid } from './nav.js';
import { makeCar } from './traffic.js';
import { euro } from './pos.js';

export const STORE = { x0: -15, x1: 15, z0: -12, z1: 12, H: 4.2, doorX: 10.5, doorW: 3.2, storeDoorX: 10.75 };
export const CHECKOUTS = [
  { x: -8, open: true, z0: 4.4, z1: 9.2, beltStart: 4.7, beltEnd: 7.35, scanZ: 7.75, bagZ0: 8.15, bagZ1: 9.05, top: 0.9 },
  { x: -12, open: false, z0: 4.4, z1: 9.2, beltStart: 4.7, beltEnd: 7.35, scanZ: 7.75, bagZ0: 8.15, bagZ1: 9.05, top: 0.9 },
];

export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
export function textPlane(text, w, h, bg, fg, { font = 'bold 80px system-ui, Arial', glow = 0.4, sub = '' } = {}) {
  const tex = canvasTex(1024, Math.max(64, Math.round(1024 * h / w)), (g, cw, ch) => {
    g.fillStyle = bg; g.fillRect(0, 0, cw, ch);
    g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, cw / 2, sub ? ch * 0.4 : ch / 2);
    if (sub) { g.font = font.replace(/\d+px/, (m) => `${Math.round(parseInt(m, 10) * 0.45)}px`); g.fillText(sub, cw / 2, ch * 0.78); }
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, emissive: '#fff', emissiveMap: tex, emissiveIntensity: glow }));
}
function placeModel(id, parent, x, y, z, { scale = 1, rotY = 0, shadow = true } = {}) {
  const src = assets.models[id];
  if (!src) return null;
  const m = src.clone(true);
  m.position.set(x, y, z); m.rotation.y = rotY; m.scale.setScalar(scale);
  m.traverse((o) => { if (o.isMesh) { o.castShadow = shadow; o.receiveShadow = true; } });
  parent.add(m);
  return m;
}

export function buildWorld(scene) {
  RectAreaLightUniformsLib.init();
  const W = { obstacles: [], interactables: [], displays: [], spots: [], lamps: [], trafficLights: [], doors: null, checkoutMeshes: [] };
  const solid = (x0, x1, z0, z1) => W.obstacles.push([Math.min(x0, x1), Math.max(x0, x1), Math.min(z0, z1), Math.max(z0, z1)]);
  const box = (w, h, d, mat, x, y, z, parent = scene, cast = true) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m;
  };
  const S = STORE;

  // ---------------------------------------------------------------- Materialien
  const M = {
    floor: pbr('floor', 15, 12, { roughness: 0.9 }),
    ceiling: pbr('ceiling', 10, 8),
    wall: pbr('wall', 8, 2),
    brick: pbr('brick', 10, 2.2),
    concrete: pbr('concrete', 8, 3),
    white: new THREE.MeshStandardMaterial({ color: '#eef0f2', roughness: 0.45, metalness: 0.15 }),
    grey: new THREE.MeshStandardMaterial({ color: '#4d5560', roughness: 0.55, metalness: 0.3 }),
    dark: new THREE.MeshStandardMaterial({ color: '#202429', roughness: 0.5 }),
    steel: new THREE.MeshStandardMaterial({ color: '#b9c0c8', roughness: 0.28, metalness: 0.9 }),
    led: new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#fffaf2', emissiveIntensity: 3 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#dfeef5', roughness: 0.03, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false }),
    frame: new THREE.MeshStandardMaterial({ color: '#3c4148', roughness: 0.35, metalness: 0.85 }),
    wood: new THREE.MeshStandardMaterial({ color: '#a77b4f', roughness: 0.7 }),
    green: new THREE.MeshStandardMaterial({ color: '#1f7a46', roughness: 0.5 }),
    hit: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }),
  };

  // ---------------------------------------------------------------- Boden außen
  const plane = (w, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; scene.add(m); return m; };
  plane(400, 400, pbr('grass', 120, 120, { roughness: 1 }), 0, -0.02, 0);
  plane(70, 17, pbr('asphalt', 14, 4), 0, 0.005, 21); // Parkplatz
  plane(240, 9, pbr('asphalt', 48, 2), 0, 0.006, 36); // Straße
  plane(240, 2.6, pbr('sidewalk', 80, 1), 0, 0.03, 30.2); // Gehweg Süd
  plane(240, 3, pbr('sidewalk', 80, 1), 0, 0.03, 42); // Gehweg Nord
  plane(36, 1.6, pbr('sidewalk', 12, 0.6), 0, 0.03, 12.8); // Gehweg vor dem Markt
  plane(70, 34, pbr('grass', 30, 15, { roughness: 1 }), 0, -0.01, -4);
  // Bordsteine
  const curbMat = new THREE.MeshStandardMaterial({ color: '#b5b3ad', roughness: 0.8 });
  for (const z of [31.5, 40.5]) box(240, 0.13, 0.18, curbMat, 0, 0.06, z, scene, false);
  // Markierungen
  const paint = new THREE.MeshStandardMaterial({ color: '#f2f2ee', roughness: 0.6 });
  for (let x = -118; x < 118; x += 6) box(3, 0.01, 0.14, paint, x, 0.012, 36, scene, false);
  for (let i = 0; i < 8; i++) box(4, 0.01, 0.5, paint, 0, 0.013, 32.2 + i * 1.1, scene, false); // Zebrastreifen
  for (const z of [17.5, 25.5]) for (let x = -27; x <= 27; x += 2.7) box(0.12, 0.01, 4.8, paint, x, 0.012, z, scene, false);
  // Einkaufswagen-Unterstand
  {
    const g = new THREE.Group(); g.position.set(14, 0, 15.5); scene.add(g);
    for (const [x, z] of [[-1.5, -0.8], [1.5, -0.8], [-1.5, 0.8], [1.5, 0.8]]) box(0.08, 2.3, 0.08, M.frame, x, 1.15, z, g);
    box(3.3, 0.06, 1.9, new THREE.MeshStandardMaterial({ color: '#cfd8dc', transparent: true, opacity: 0.5, roughness: 0.1 }), 0, 2.32, 0, g, false);
    const s = textPlane('Einkaufswagen', 1.6, 0.3, '#1f7a46', '#fff', { font: 'bold 90px system-ui' }); s.position.set(0, 2.1, 0.96); g.add(s);
    solid(12.4, 15.6, 14.6, 16.4);
  }

  // ---------------------------------------------------------------- Gebäude Supermarkt
  const H = S.H;
  // Innenboden, Lagerboden, Decke
  plane(30, 24, M.floor, 0, 0.02, 0);
  plane(30, 8, pbr('concrete', 10, 3), 0, 0.02, -16);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(30, 32), M.ceiling); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, H, -4); scene.add(ceil);
  const roof = box(31, 0.4, 33, pbr('concrete', 10, 10), 0, H + 0.2, -4); roof.castShadow = true;
  // Wand: innen Putz, außen Klinker
  const wall = (x0, x1, z0, z1, h = H, outer = true) => {
    const w = Math.max(0.1, x1 - x0), d = Math.max(0.1, z1 - z0);
    const inner = box(w, h, d, M.wall, (x0 + x1) / 2, h / 2, (z0 + z1) / 2);
    if (outer) {
      const ox = w > d ? 0 : (x0 + x1) / 2 < 0 ? -0.06 : 0.06, oz = w > d ? ((z0 + z1) / 2 < 0 ? -0.06 : 0.06) : 0;
      box(w + (w > d ? 0.14 : 0), h + 0.6, d + (w > d ? 0 : 0.14), M.brick, (x0 + x1) / 2 + ox, (h + 0.6) / 2, (z0 + z1) / 2 + oz);
    }
    solid(x0, x1, z0, z1);
    return inner;
  };
  wall(S.x0 - 0.15, S.x0, -20.15, S.z1);
  wall(S.x1, S.x1 + 0.15, -20.15, S.z1);
  wall(S.x0, S.x1, -20.15, -20);
  // Rückwand Verkaufsraum mit Lagertür bei x 9.5..12
  wall(S.x0, 9.5, -12.1, -11.9, H, false); wall(12, S.x1, -12.1, -11.9, H, false);
  box(2.5, H - 2.4, 0.2, M.wall, 10.75, 2.4 + (H - 2.4) / 2, -12);
  // Lagertür-Rahmen + Pendeltür-Streifen
  const stripMat = new THREE.MeshStandardMaterial({ color: '#cfe3ef', transparent: true, opacity: 0.35, roughness: 0.2 });
  for (let i = 0; i < 9; i++) box(0.24, 2.35, 0.01, stripMat, 9.65 + i * 0.27, 1.2, -12, scene, false);
  {
    const s = textPlane('LAGER · nur Personal', 2.4, 0.36, '#263238', '#ffd54a', { font: 'bold 64px system-ui' }); s.position.set(10.75, 2.65, -11.88); scene.add(s);
  }
  // Front: Glasfassade mit Schiebetür
  const glassFront = (x0, x1) => {
    const w = x1 - x0, cx = (x0 + x1) / 2;
    box(w, 0.35, 0.3, M.grey, cx, 0.175, S.z1);
    box(w, 1.1, 0.3, M.brick, cx, H - 0.55 + 0.3, S.z1 + 0.05);
    const g = new THREE.Mesh(new THREE.BoxGeometry(w, H - 1.45, 0.025), M.glass); g.position.set(cx, 0.35 + (H - 1.45) / 2, S.z1); scene.add(g);
    for (let i = 0; i <= Math.round(w / 2.5); i++) box(0.09, H - 1.45, 0.14, M.frame, x0 + i * w / Math.round(w / 2.5), 0.35 + (H - 1.45) / 2, S.z1, scene, false);
    box(w, 0.08, 0.14, M.frame, cx, 0.35 + H - 1.45, S.z1, scene, false);
    solid(x0, x1, S.z1 - 0.15, S.z1 + 0.15);
  };
  glassFront(S.x0, S.doorX - S.doorW / 2); glassFront(S.doorX + S.doorW / 2, S.x1);
  box(S.doorW, 1.45, 0.3, M.brick, S.doorX, H - 0.725 + 0.3, S.z1 + 0.05);
  const doorL = box(S.doorW / 2, H - 1.5, 0.04, M.glass, S.doorX - S.doorW / 4, (H - 1.5) / 2, S.z1 + 0.05, scene, false);
  const doorR = box(S.doorW / 2, H - 1.5, 0.04, M.glass, S.doorX + S.doorW / 4, (H - 1.5) / 2, S.z1 + 0.05, scene, false);
  for (const d of [doorL, doorR]) {
    for (const [w, h, x, y] of [[S.doorW / 2, 0.07, 0, -(H - 1.5) / 2 + 0.035], [S.doorW / 2, 0.07, 0, (H - 1.5) / 2 - 0.035], [0.07, H - 1.5, -S.doorW / 4 + 0.035, 0], [0.07, H - 1.5, S.doorW / 4 - 0.035, 0]]) box(w, h, 0.06, M.frame, x, y, 0, d, false);
  }
  W.doors = { doorL, doorR, x: S.doorX, w: S.doorW, open: 0 };
  // Werbeschild an der Fassade
  {
    const sign = textPlane('', 12, 1.3, '#1f7a46', '#fff');
    const tex = canvasTex(2048, 222, (g, w, h) => {
      g.fillStyle = '#1f7a46'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffd54a'; g.beginPath(); g.arc(120, h / 2, 80, 0, 7); g.fill();
      g.fillStyle = '#1f7a46'; g.font = 'bold 110px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('K', 120, h / 2 + 6);
      g.fillStyle = '#fff'; g.font = 'bold 120px system-ui'; g.textAlign = 'left'; g.fillText('Nachbarschaftsmarkt', 240, h / 2 + 6);
      g.font = '60px system-ui'; g.fillStyle = '#d7f5e1'; g.fillText('täglich frisch · 8 – 20 Uhr', 1440, h / 2 + 6);
    });
    sign.material.map = tex; sign.material.emissiveMap = tex; sign.material.emissiveIntensity = 0.55;
    sign.position.set(-3, H + 0.05, S.z1 + 0.22); scene.add(sign);
    W.storeSign = sign;
  }
  // Vordach über dem Eingang
  box(5, 0.15, 2.2, M.grey, S.doorX, H - 0.6, S.z1 + 1.1);
  for (const x of [S.doorX - 2.3, S.doorX + 2.3]) box(0.1, H - 0.6, 0.1, M.frame, x, (H - 0.6) / 2, S.z1 + 2.1);

  // ---------------------------------------------------------------- Beleuchtung innen
  for (let x = -12; x <= 12; x += 4.8) for (let z = -10; z <= 10; z += 2.5) box(3.2, 0.05, 0.18, M.led, x, H - 0.03, z, scene, false);
  for (const [x, z, w, d] of [[-7.5, -5, 14, 14], [7.5, -5, 14, 14], [-7.5, 6, 14, 10], [7.5, 6, 14, 10]]) {
    const ra = new THREE.RectAreaLight('#fff5e6', 2.6, w, d);
    ra.position.set(x, H - 0.05, z); ra.lookAt(x, 0, z); scene.add(ra);
  }
  {
    const ra = new THREE.RectAreaLight('#f2f6ff', 3.5, 22, 6); ra.position.set(0, H - 0.05, -16); ra.lookAt(0, 0, -16); scene.add(ra);
    for (let x = -12; x <= 12; x += 6) box(2.4, 0.05, 0.16, M.led, x, H - 0.03, -16, scene, false);
  }

  // ---------------------------------------------------------------- Warenträger
  const addDisplay = (d) => { W.displays.push(d); return d; };
  // Gondelregal: Länge 3.4, doppelseitig, Böden auf 4 Ebenen
  const LEVELS = [0.14, 0.56, 0.98, 1.4];
  const LEN = 3.4, DEPTH = 0.96;
  const pegTex = canvasTex(256, 256, (g, w) => { g.fillStyle = '#e6e9ec'; g.fillRect(0, 0, w, w); g.fillStyle = '#c3c8ce'; for (let y = 8; y < w; y += 16) for (let x = 8; x < w; x += 16) { g.beginPath(); g.arc(x, y, 2.4, 0, 7); g.fill(); } });
  pegTex.wrapS = pegTex.wrapT = THREE.RepeatWrapping; pegTex.repeat.set(12, 7);
  const pegMat = new THREE.MeshStandardMaterial({ map: pegTex, roughness: 0.5, metalness: 0.2 });
  const gondola = (x, z, products, rotY = 0, oneSided = false, header = '') => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rotY; scene.add(g);
    box(LEN, 0.12, DEPTH, M.grey, 0, 0.06, 0, g);
    box(LEN, 1.95, 0.05, pegMat, 0, 1.03, oneSided ? -DEPTH / 2 + 0.03 : 0, g);
    for (const sx of [-LEN / 2, LEN / 2]) box(0.05, 2.0, DEPTH, M.white, sx, 1.0, 0, g);
    const sides = oneSided ? [1] : [1, -1];
    for (const s of sides) for (const y of LEVELS) {
      box(LEN - 0.06, 0.025, DEPTH / 2 - 0.04, M.white, 0, y, s * DEPTH / 4, g);
      box(LEN - 0.06, 0.05, 0.012, M.white, 0, y - 0.01, s * (DEPTH / 2 - 0.02), g, false);
    }
    if (header) { const hd = textPlane(header, LEN, 0.34, '#1f7a46', '#fff', { font: 'bold 74px system-ui' }); hd.position.set(0, 2.2, 0); g.add(hd); const h2 = hd.clone(); h2.rotation.y = Math.PI; g.add(h2); box(LEN, 0.34, 0.03, M.green, 0, 2.2, 0, g, false); }
    const wpos = new THREE.Vector3(x, 0, z);
    sides.forEach((s, i) => {
      const pid = products[i];
      const normal = new THREE.Vector3(0, 0, s).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
      addDisplay(shelfDisplay({ group: g, side: s, pid, levels: LEVELS, len: LEN - 0.12, depth: DEPTH / 2 - 0.06, world: wpos, normal, kind: 'regal' }));
    });
    const hw = Math.abs(Math.cos(rotY)) * LEN / 2 + Math.abs(Math.sin(rotY)) * DEPTH / 2;
    const hd2 = Math.abs(Math.sin(rotY)) * LEN / 2 + Math.abs(Math.cos(rotY)) * DEPTH / 2;
    solid(x - hw, x + hw, z - hd2, z + hd2);
    return g;
  };
  const shelfDisplay = ({ group, side, pid, levels, len, depth, world, normal, kind, frontInset = 0.02, maxStack = 3 }) => {
    const d = { kind, group, side, pid, levels, len, depth, world, normal, frontInset, maxStack, count: 0, inst: null, slots: [] };
    // Klickbereich und Preisschild
    const hit = new THREE.Mesh(new THREE.BoxGeometry(len, levels[levels.length - 1] + 0.35, depth), M.hit);
    hit.position.set(0, (levels[levels.length - 1] + 0.35) / 2, side * (depth / 2 + 0.04)); hit.userData = { kind: 'display', display: d };
    group.add(hit); W.interactables.push(hit);
    d.tagTex = canvasTex(320, 120, () => {});
    const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.09), new THREE.MeshStandardMaterial({ map: d.tagTex, emissive: '#fff', emissiveMap: d.tagTex, emissiveIntensity: 0.15, roughness: 0.6 }));
    tag.position.set(-len / 2 + 0.25, levels[1] - 0.012, side * (depth + 0.1)); if (side < 0) tag.rotation.y = Math.PI;
    group.add(tag);
    const tag2 = tag.clone(); tag2.position.y = levels[2] - 0.012; tag2.position.x = len / 2 - 0.25; group.add(tag2);
    d.approach = () => {
      const t = (Math.random() - 0.5) * Math.max(0.2, len - 0.8);
      const wp = group.localToWorld(new THREE.Vector3(t, 0, side * (depth + 0.8)));
      return new THREE.Vector2(wp.x, wp.z);
    };
    return d;
  };

  // Belegung der Gondeln: [x, z, vorne(+z), hinten(-z), Kopfschild]
  const GONDOLAS = [
    [-10, -7.6, 'kaffee', 'nudeln', 'Kaffee · Nudeln'], [-5.5, -7.6, 'reis', 'schoko', 'Reis · Süßes'], [-1, -7.6, 'chips', 'schoko', 'Snacks'], [3.5, -7.6, 'fisch', 'kondensmilch', 'Konserven'], [8, -7.6, 'salz', 'wasch', 'Grundbedarf · Drogerie'],
    [-10, -2.6, 'wasser', 'cola', 'Getränke'], [-5.5, -2.6, 'cola', 'wasser', 'Getränke'], [-1, -2.6, 'rotwein', 'weisswein', 'Wein'], [3.5, -2.6, 'sekt', 'rotwein', 'Wein · Sekt'], [8, -2.6, 'nudeln', 'chips', 'Aktion'],
  ];
  for (const [x, z, a, b, h] of GONDOLAS) gondola(x, z, [a, b], 0, false, h);
  // Kühlregal an der Rückwand (offenes Multideck)
  {
    const g = new THREE.Group(); g.position.set(-9, 0, -11.35); scene.add(g);
    const cool = new THREE.MeshStandardMaterial({ color: '#e9eef2', roughness: 0.35, metalness: 0.3 });
    box(8.2, 0.3, 1.1, M.dark, 0, 0.15, 0, g);
    box(8.2, 2.25, 0.08, cool, 0, 1.2, -0.5, g);
    box(8.2, 0.35, 1.15, cool, 0, 2.3, -0.02, g);
    box(8.2, 0.05, 0.05, new THREE.MeshStandardMaterial({ color: '#cfe9ff', emissive: '#d5ecff', emissiveIntensity: 2.5 }), 0, 2.1, 0.45, g, false);
    for (const sx of [-4.1, 0, 4.1]) box(0.06, 2.3, 1.1, cool, sx, 1.15, 0, g);
    const sign = textPlane('Molkerei · Kühlung', 3, 0.3, '#1565c0', '#fff', { font: 'bold 80px system-ui' }); sign.position.set(0, 2.32, 0.58); g.add(sign);
    const lv = [0.32, 0.72, 1.12, 1.52];
    for (const [i, pid] of [['milch'], ['butter']].map((a, i) => [i, a[0]])) {
      const sub = new THREE.Group(); sub.position.x = i ? 2.05 : -2.05; g.add(sub);
      for (const y of lv) box(4.0, 0.025, 0.85, cool, 0, y, 0.05, sub);
      const coolLight = new THREE.RectAreaLight('#e6f3ff', 6, 3.9, 0.5); coolLight.position.set(0, 2.05, 0.15); coolLight.rotation.x = -Math.PI / 2; sub.add(coolLight);
      addDisplay(shelfDisplay({ group: sub, side: 1, pid, levels: lv, len: 3.9, depth: 0.42, world: new THREE.Vector3(-9 + (i ? 2.05 : -2.05), 0, -11.35), normal: new THREE.Vector3(0, 0, 1), kind: 'kuehl' }));
    }
    solid(-13.1, -4.9, -11.95, -10.75);
  }
  // Backstation an der rechten Wand
  {
    const g = new THREE.Group(); g.position.set(14.25, 0, -4); g.rotation.y = -Math.PI / 2; scene.add(g);
    box(3.6, 0.85, 0.9, M.wood, 0, 0.425, 0, g);
    box(3.6, 2.3, 0.06, M.wood, 0, 1.15, -0.42, g);
    const sign = textPlane('Backstation', 2.2, 0.36, '#6d4c2f', '#ffe9c4', { font: 'bold italic 84px Georgia' }); sign.position.set(0, 2.15, -0.38); g.add(sign);
    const trayMat = new THREE.MeshStandardMaterial({ color: '#3a2a1c', roughness: 0.6 });
    const lv = [0.88, 1.3, 1.72];
    for (const [i, pid] of [[0, 'croissant'], [1, 'broetchen']]) {
      const sub = new THREE.Group(); sub.position.x = i ? 0.9 : -0.9; g.add(sub);
      for (const y of lv) { box(1.7, 0.02, 0.62, trayMat, 0, y, -0.06, sub); box(1.7, 0.08, 0.01, M.glass, 0, y + 0.05, 0.25, sub, false); }
      addDisplay(shelfDisplay({ group: sub, side: 1, pid, levels: lv, len: 1.6, depth: 0.3, world: new THREE.Vector3(14.25, 0, -4 + (i ? -0.9 : 0.9)), normal: new THREE.Vector3(-1, 0, 0), kind: 'back', frontInset: -0.25 }));
    }
    solid(13.7, 15, -5.85, -2.15);
  }
  // Obst & Gemüse: zwei Tische mit je vier schrägen Kisten
  {
    const crateSrc = assets.models.plastic_crate_01;
    const produce = ['aepfel', 'bananen', 'zitronen', 'avocado', 'kiwi', 'zwiebeln', 'suesskartoffel', 'aepfel'];
    let k = 0;
    for (const [tx, tz] of [[3.3, 5.2], [7.3, 5.2]]) {
      const t = new THREE.Group(); t.position.set(tx, 0, tz); scene.add(t);
      box(2.6, 0.07, 1.8, M.wood, 0, 0.72, 0, t);
      for (const [x, z] of [[-1.2, -0.8], [1.2, -0.8], [-1.2, 0.8], [1.2, 0.8]]) box(0.07, 0.72, 0.07, M.wood, x, 0.36, z, t);
      box(0.06, 0.5, 1.7, M.wood, 0, 1.0, 0, t);
      const sgn = textPlane('Obst & Gemüse', 2.4, 0.35, '#2e7d32', '#fff', { font: 'bold 80px system-ui' }); sgn.position.set(0, 2.6, 0); t.add(sgn); const s2 = sgn.clone(); s2.rotation.y = Math.PI; t.add(s2);
      for (const dx of [-0.9, 0.9]) box(0.01, 1.5, 0.01, M.frame, dx, 3.3, 0, t, false);
      for (const side of [1, -1]) for (const cx of [-0.65, 0.65]) {
        const cg = new THREE.Group(); cg.position.set(cx, 0.76, side * 0.45); cg.rotation.y = side > 0 ? 0 : Math.PI; cg.rotation.x = 0; t.add(cg);
        const tilt = new THREE.Group(); tilt.rotation.x = 0.22; cg.add(tilt);
        if (crateSrc) { const c = crateSrc.clone(true); c.scale.set(1.85, 0.6, 1.84); c.rotation.y = Math.PI / 2; tilt.add(c); }
        const pid = produce[k++ % produce.length];
        const d = { kind: 'kiste', group: tilt, pid, count: 0, inst: null, crate: { w: 0.66, d: 0.46, h: 0.12 }, side: 1 };
        const hit = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.4, 0.6), M.hit); hit.position.set(0, 0.15, 0); hit.userData = { kind: 'display', display: d }; tilt.add(hit); W.interactables.push(hit);
        d.tagTex = canvasTex(320, 120, () => {});
        const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.1), new THREE.MeshStandardMaterial({ map: d.tagTex, emissive: '#fff', emissiveMap: d.tagTex, emissiveIntensity: 0.15 }));
        tag.position.set(0, 0.06, 0.33); tag.rotation.x = -0.6; tilt.add(tag);
        d.approach = () => { const wp = new THREE.Vector3((Math.random() - 0.5) * 0.4, 0, 0.95).applyQuaternion(cg.getWorldQuaternion(new THREE.Quaternion())).add(cg.getWorldPosition(new THREE.Vector3())); return new THREE.Vector2(wp.x, wp.z); };
        addDisplay(d);
      }
      solid(tx - 1.35, tx + 1.35, tz - 1.25, tz + 1.25);
    }
  }

  // ---------------------------------------------------------------- Kassen
  for (const [ci, C] of CHECKOUTS.entries()) {
    const len = C.z1 - C.z0, cz = (C.z0 + C.z1) / 2;
    const top = C.top;
    const body = new THREE.MeshStandardMaterial({ color: '#2f3b48', roughness: 0.45, metalness: 0.2 });
    box(0.86, top - 0.04, len, body, C.x, (top - 0.04) / 2, cz);
    box(0.92, 0.04, len, M.steel, C.x, top - 0.02, cz);
    // Band mit Rillen
    const beltTex = canvasTex(64, 256, (g, w, h) => { g.fillStyle = '#18191b'; g.fillRect(0, 0, w, h); g.fillStyle = '#25272a'; for (let y = 0; y < h; y += 16) g.fillRect(0, y, w, 6); });
    beltTex.wrapS = beltTex.wrapT = THREE.RepeatWrapping; beltTex.repeat.set(1, 12);
    const belt = box(0.56, 0.02, C.beltEnd - C.beltStart + 0.15, new THREE.MeshStandardMaterial({ map: beltTex, roughness: 0.85 }), C.x + 0.06, top + 0.012, (C.beltStart + C.beltEnd) / 2, scene, false);
    C.beltTex = beltTex;
    for (const s of [-1, 1]) box(0.03, 0.05, C.beltEnd - C.beltStart + 0.15, M.steel, C.x + 0.06 + s * 0.3, top + 0.03, (C.beltStart + C.beltEnd) / 2, scene, false);
    // Scanner mit Waage, Glasfläche und Scanbogen
    box(0.56, 0.02, 0.42, M.dark, C.x + 0.06, top + 0.012, C.scanZ, scene, false);
    const glass = box(0.4, 0.004, 0.26, new THREE.MeshStandardMaterial({ color: '#300', emissive: '#ff2020', emissiveIntensity: 0.5, roughness: 0.05, metalness: 0.5 }), C.x + 0.06, top + 0.024, C.scanZ, scene, false);
    const tower = box(0.08, 0.3, 0.38, M.dark, C.x - 0.26, top + 0.15, C.scanZ);
    const towerGlass = box(0.005, 0.2, 0.26, new THREE.MeshStandardMaterial({ color: '#200', emissive: '#ff2a2a', emissiveIntensity: 0.4 }), C.x - 0.218, top + 0.16, C.scanZ, scene, false);
    C.scanGlass = [glass, towerGlass];
    // Ablage (Einpackmulde) mit Kante
    box(0.6, 0.012, C.bagZ1 - C.bagZ0, M.steel, C.x + 0.06, top + 0.006, (C.bagZ0 + C.bagZ1) / 2, scene, false);
    box(0.6, 0.06, 0.02, M.steel, C.x + 0.06, top + 0.03, C.bagZ0 - 0.02, scene, false);
    // Warentrenner-Ablage
    box(0.5, 0.04, 0.06, new THREE.MeshStandardMaterial({ color: '#d32f2f' }), C.x + 0.06, top + 0.04, C.beltStart - 0.1);
    // Monitor
    const mon = new THREE.Group(); mon.position.set(C.x - 0.22, top, C.bagZ1 - 0.05); scene.add(mon);
    box(0.06, 0.32, 0.06, M.dark, 0, 0.16, 0, mon);
    box(0.05, 0.3, 0.42, M.dark, 0, 0.42, 0, mon);
    const scrTex = canvasTex(512, 384, () => {});
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.39, 0.27), new THREE.MeshBasicMaterial({ map: scrTex, toneMapped: false }));
    scr.position.set(-0.027, 0.42, 0); scr.rotation.y = -Math.PI / 2; mon.add(scr);
    C.screen = scrTex;
    // Kundendisplay und Kartenterminal
    box(0.04, 0.13, 0.26, M.dark, C.x + 0.38, top + 0.32, C.bagZ1 - 0.1);
    const cdTex = canvasTex(256, 128, () => {});
    const cd = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.11), new THREE.MeshBasicMaterial({ map: cdTex, toneMapped: false }));
    cd.position.set(C.x + 0.402, top + 0.32, C.bagZ1 - 0.1); cd.rotation.y = Math.PI / 2; scene.add(cd);
    C.custDisplay = cdTex;
    box(0.02, 0.25, 0.02, M.dark, C.x + 0.38, top + 0.13, C.bagZ1 - 0.1);
    const term = box(0.1, 0.035, 0.18, M.dark, C.x + 0.33, top + 0.02, C.bagZ0 - 0.25);
    term.rotation.z = 0.3;
    C.terminal = term;
    // Schublade und Stuhl
    box(0.44, 0.13, 0.46, M.dark, C.x - 0.15, top - 0.1, C.bagZ0 - 0.1);
    const chair = new THREE.Group(); chair.position.set(C.x - 1.05, 0, C.scanZ); scene.add(chair);
    box(0.46, 0.07, 0.46, new THREE.MeshStandardMaterial({ color: '#263238', roughness: 0.7 }), 0, 0.62, 0, chair);
    box(0.06, 0.5, 0.42, new THREE.MeshStandardMaterial({ color: '#263238', roughness: 0.7 }), -0.22, 0.9, 0, chair);
    box(0.05, 0.6, 0.05, M.steel, 0, 0.3, 0, chair);
    box(0.5, 0.03, 0.06, M.steel, 0, 0.03, 0, chair);
    box(0.06, 0.03, 0.5, M.steel, 0, 0.03, 0, chair);
    // Kassennummer-Leuchte
    const num = textPlane(`${ci + 1}`, 0.4, 0.4, C.open ? '#1f7a46' : '#555', '#fff', { font: 'bold 400px system-ui', glow: C.open ? 1 : 0.2 });
    num.position.set(C.x, 2.7, C.z1 - 0.2); num.rotation.y = Math.PI / 2; scene.add(num);
    const num2 = num.clone(); num2.rotation.y = -Math.PI / 2; scene.add(num2);
    box(0.02, H - 2.9, 0.02, M.steel, C.x, 2.9 + (H - 2.9) / 2, C.z1 - 0.2, scene, false);
    C.numSign = num;
    if (!C.open) { const cl = textPlane('Kasse geschlossen', 0.5, 0.16, '#b71c1c', '#fff', { font: 'bold 110px system-ui' }); cl.position.set(C.x + 0.06, top + 0.1, C.beltStart + 0.25); cl.rotation.x = -Math.PI / 2 + 0.6; scene.add(cl); }
    // Klickbereich: Sitzplatz
    const hit = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.4, 1.2), M.hit); hit.position.set(C.x - 0.9, 0.7, C.scanZ); hit.userData = { kind: 'checkout', checkout: C }; scene.add(hit); W.interactables.push(hit);
    solid(C.x - 0.46, C.x + 0.46, C.z0, C.z1);
  }
  // Abtrennung zwischen Kassenzone und Gängen
  box(0.06, 1.0, 3.2, M.steel, -14.0, 0.5, 6.4);

  // ---------------------------------------------------------------- Ausstattung innen
  const deco = (id, x, y, z, o = {}) => placeModel(id, scene, x, y, z, o);
  deco('security_camera_01', -14.6, 3.6, 11.4, { rotY: -2.4 });
  deco('security_camera_01', 14.6, 3.6, -11.4, { rotY: 0.8 });
  deco('wall_clock', 0, 3.1, -11.88, { scale: 1.6 });
  deco('korean_fire_extinguisher_01', -14.75, 0, -1, { rotY: Math.PI / 2 });
  deco('korean_fire_extinguisher_01', 14.75, 0, 6, { rotY: -Math.PI / 2 });
  deco('potted_plant_01', S.doorX - 2.3, 0, S.z1 + 1.2, { scale: 1.1 });
  deco('potted_plant_01', S.doorX + 2.3, 0, S.z1 + 1.2, { scale: 1.1 });
  deco('metal_trash_can', S.doorX + 3.5, 0, S.z1 + 1.0);
  deco('hand_truck', 13.5, 0, -18.6, { rotY: -0.5 });
  // Pfandautomat
  {
    const g = new THREE.Group(); g.position.set(14.45, 0, 9.5); g.rotation.y = -Math.PI / 2; scene.add(g);
    box(1.0, 2.0, 0.7, new THREE.MeshStandardMaterial({ color: '#e8eaed', roughness: 0.3, metalness: 0.4 }), 0, 1.0, 0, g);
    box(0.3, 0.3, 0.05, M.dark, -0.2, 1.1, 0.36, g, false);
    const s = textPlane('Leergut', 0.9, 0.2, '#1565c0', '#fff', { font: 'bold 100px system-ui' }); s.position.set(0, 1.8, 0.36); g.add(s);
    const scr = textPlane('Flasche einlegen', 0.3, 0.2, '#0d47a1', '#bbdefb', { font: 'bold 70px system-ui' }); scr.position.set(0.25, 1.35, 0.36); g.add(scr);
    solid(14.05, 15, 8.95, 10.05);
  }
  // Werbe-Aufsteller „Angebot“
  for (const [x, z, t] of [[1.3, 1.2, 'Angebot der Woche: Bananen 1,69 €/kg'], [-3.2, 1.2, 'Frisch gebacken – ab 0,39 €']]) {
    const s = textPlane(t.split(':')[0], 0.8, 1.1, '#ffd54a', '#c62828', { font: 'bold 120px system-ui', sub: t.split(':')[1] || '' });
    s.position.set(x, 0.7, z); scene.add(s);
  }

  // ---------------------------------------------------------------- Lager
  const palletMat = new THREE.MeshStandardMaterial({ color: '#c49a63', roughness: 0.85 });
  const pallet = (x, z) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
    for (const dz of [-0.45, 0, 0.45]) box(1.2, 0.1, 0.12, palletMat, 0, 0.05, dz, g);
    for (let i = 0; i < 7; i++) box(0.12, 0.025, 1.0, palletMat, -0.55 + i * 0.183, 0.115, 0, g);
    return g;
  };
  for (const z of [-19.1, -14.6]) for (const x of [-13.2, -11.2, -9.2, -7.2, -5.2, -3.2, -1.2, 0.8, 2.8, 4.8, 6.8]) {
    pallet(x, z);
    W.spots.push({ x, z, boxes: [] });
    solid(x - 0.62, x + 0.62, z - 0.52, z + 0.52);
  }
  const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.36, 1.0, 24), new THREE.MeshStandardMaterial({ color: '#1565c0', roughness: 0.4 }));
  bin.position.set(13.6, 0.5, -14.5); bin.castShadow = true; bin.userData = { kind: 'bin' }; scene.add(bin); W.interactables.push(bin);
  { const s = textPlane('Kartonage', 0.7, 0.2, '#1565c0', '#fff', { font: 'bold 110px system-ui' }); s.position.set(13.6, 1.15, -14.08); scene.add(s); }
  solid(13.15, 14.05, -14.95, -14.05);

  // ---------------------------------------------------------------- Stadt: Häuserzeile gegenüber
  const shops = [['Bäckerei Sonnenschein', '#8d5524'], ['Apotheke am Markt', '#2e7d32'], ['Café Ecke', '#6d4c41'], ['Friseur Schnittpunkt', '#37474f'], ['Blumen Lotte', '#ad1457'], ['Fahrrad Petersen', '#1565c0'], ['Döner Palast', '#c62828'], ['Sparkasse', '#d32f2f']];
  const facades = ['brick', 'brick2', 'facade'];
  const winMatDark = new THREE.MeshPhysicalMaterial({ color: '#1d2a36', roughness: 0.05, metalness: 0.6, clearcoat: 1 });
  const winMatLit = new THREE.MeshStandardMaterial({ color: '#ffe8b0', emissive: '#ffcf7a', emissiveIntensity: 0.8 });
  const frameMat = new THREE.MeshStandardMaterial({ color: '#f0ede6', roughness: 0.6 });
  let bx = -70, si = 0;
  const building = (x0, w, d, floors, zFront, face, shop, dir = 1) => {
    const h = floors * 3.1 + 0.8;
    const fm = pbr(facades[face % 3], w / 4, h / 4);
    const b = box(w, h, d, fm, x0 + w / 2, h / 2, zFront + dir * d / 2);
    b.castShadow = true;
    box(w + 0.2, 0.4, d + 0.2, M.grey, x0 + w / 2, h + 0.2, zFront + dir * d / 2);
    // Fenster
    const winGeo = new THREE.PlaneGeometry(1.2, 1.5);
    const frGeo = new THREE.BoxGeometry(1.36, 1.66, 0.08);
    const n = Math.floor(w / 2.6);
    const sx = (w - n * 2.6) / 2 + 1.3;
    const dark = [], lit = [], frames = [];
    const rot = dir > 0 ? new THREE.Matrix4().makeRotationY(Math.PI) : new THREE.Matrix4();
    for (let f = 1; f < floors; f++) for (let i = 0; i < n; i++) {
      const x = x0 + sx + i * 2.6, y = f * 3.1 + 1.5;
      const m = new THREE.Matrix4().makeTranslation(x, y, zFront - dir * 0.07).multiply(rot);
      (Math.random() < 0.18 ? lit : dark).push(m);
      frames.push(new THREE.Matrix4().makeTranslation(x, y, zFront - dir * 0.02).multiply(rot));
    }
    for (const [list, mat, geo] of [[dark, winMatDark, winGeo], [lit, winMatLit, winGeo], [frames, frameMat, frGeo]]) {
      if (!list.length) continue;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((m, i) => im.setMatrixAt(i, m));
      im.castShadow = false;
      scene.add(im);
    }
    // Ladenlokal im Erdgeschoss
    if (shop) {
      const sw = Math.min(w - 1, 9);
      const shopWin = box(sw, 2.3, 0.1, winMatDark, x0 + w / 2, 1.35, zFront - dir * 0.04, scene, false);
      const lit2 = box(sw - 0.2, 2.1, 0.02, new THREE.MeshStandardMaterial({ color: '#fff3d6', emissive: '#ffe2a8', emissiveIntensity: 0.35, transparent: true, opacity: 0.5 }), x0 + w / 2, 1.35, zFront - dir * 0.1, scene, false);
      const sg = textPlane(shop[0], sw, 0.6, shop[1], '#fff', { font: 'bold 64px system-ui', glow: 0.5 });
      sg.position.set(x0 + w / 2, 2.9, zFront - dir * 0.08); if (dir > 0) sg.rotation.y = Math.PI; scene.add(sg);
      // Markise
      const aw = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.06, 1.2), new THREE.MeshStandardMaterial({ color: shop[1], roughness: 0.8 }));
      aw.position.set(x0 + w / 2, 3.35, zFront - dir * 0.6); aw.rotation.x = dir * 0.25; aw.castShadow = true; scene.add(aw);
    }
    solid(x0, x0 + w, Math.min(zFront, zFront + dir * d), Math.max(zFront, zFront + dir * d));
  };
  while (bx < 70) {
    const w = 9 + Math.floor(Math.random() * 8);
    building(bx, w, 10, 3 + Math.floor(Math.random() * 3), 43.6, si, shops[si % shops.length], 1);
    bx += w + 0.3; si++;
  }
  // Seitliche Gebäude am Parkplatz
  building(-46, 14, 12, 4, 26, 1, null, -1);
  building(32, 16, 12, 3, 26, 2, null, -1);
  building(-46, 14, 14, 2, 8, 0, null, -1);
  building(34, 12, 14, 2, 6, 0, null, -1);

  // ---------------------------------------------------------------- Straßenmöbel und Bäume
  for (let x = -60; x <= 60; x += 16) {
    deco('street_lamp_01', x, 0, 31.2, { rotY: -Math.PI / 2 });
    deco('street_lamp_01', x + 8, 0, 41.2, { rotY: Math.PI / 2 });
    W.lamps.push(new THREE.Vector3(x, 0, 31.2));
  }
  deco('fire_hydrant', 6, 0, 30.6);
  deco('utility_box_01', -9, 0, 30.4, { rotY: Math.PI });
  deco('modular_street_seating', 4, 0, 13.2, { rotY: Math.PI });
  deco('modular_street_seating', -4, 0, 13.2, { rotY: Math.PI });
  deco('metal_trash_can', 18, 0, 30.5);
  deco('trashbag', 17.4, 0, 30.4);
  deco('covered_car', -24, 0, 21.5, { rotY: 0.04 });
  solid(-25, -23, 19.3, 23.7);
  // Laubbäume (prozedural)
  const barkMat = new THREE.MeshStandardMaterial({ color: '#4a3a2c', roughness: 0.95 });
  const leafMats = ['#3f6e2a', '#4d7f33', '#365f24', '#5b8a3a'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, flatShading: true }));
  const leafGeo = new THREE.IcosahedronGeometry(1, 2);
  { const p = leafGeo.attributes.position; for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i); v.multiplyScalar(0.85 + Math.sin(v.x * 9) * 0.08 + Math.cos(v.y * 7 + v.z * 5) * 0.08); p.setXYZ(i, v.x, v.y, v.z); } leafGeo.computeVertexNormals(); }
  const tree = (x, z, s = 1) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s); scene.add(g);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 3.2, 8), barkMat); trunk.position.y = 1.6; trunk.castShadow = true; g.add(trunk);
    for (let i = 0; i < 6; i++) {
      const l = new THREE.Mesh(leafGeo, leafMats[i % 4]);
      l.position.set((Math.random() - 0.5) * 1.6, 3.4 + Math.random() * 1.4, (Math.random() - 0.5) * 1.6);
      l.scale.setScalar(1.0 + Math.random() * 0.6); l.castShadow = true; g.add(l);
    }
    solid(x - 0.3, x + 0.3, z - 0.3, z + 0.3);
  };
  for (let x = -56; x <= 56; x += 11) tree(x + 4, 41.6, 0.9 + Math.random() * 0.3);
  for (let x = -30; x <= 30; x += 10) if (Math.abs(x) > 3) tree(x, 29.2, 0.8 + Math.random() * 0.3);
  for (const z of [-15, -6, 3]) { tree(-19, z, 1.1); tree(19, z, 1.1); }
  // Ampeln am Zebrastreifen
  for (const [x, z, rot] of [[-2.6, 31.3, 0], [2.6, 40.7, Math.PI]]) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot; scene.add(g);
    box(0.1, 3.2, 0.1, M.frame, 0, 1.6, 0, g);
    box(0.3, 0.85, 0.25, M.dark, 0, 2.9, 0.16, g);
    const lights = ['#ff1a1a', '#ffb300', '#26d43a'].map((c, i) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 10), new THREE.MeshStandardMaterial({ color: '#111', emissive: c, emissiveIntensity: 0 }));
      m.position.set(0, 3.15 - i * 0.26, 0.3); g.add(m); return m;
    });
    box(0.22, 0.45, 0.2, M.dark, 0, 1.9, 0.14, g);
    const ped = ['#ff1a1a', '#26d43a'].map((c, i) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.02), new THREE.MeshStandardMaterial({ color: '#111', emissive: c, emissiveIntensity: 0 })); m.position.set(0, 2.0 - i * 0.18, 0.25); g.add(m); return m; });
    W.trafficLights.push({ lights, ped });
    solid(x - 0.2, x + 0.2, z - 0.2, z + 0.2);
  }
  // Geparkte Autos
  for (const [x, z] of [[-20.3, 17.5], [-12.2, 17.5], [-6.8, 17.5], [5.4, 17.5], [13.5, 25.5], [-1.4, 25.5], [-17.6, 25.5], [21.6, 17.5], [8.1, 25.5]]) {
    const car = makeCar();
    car.position.set(x + 1.35, 0, z + (Math.random() < 0.5 ? -0.2 : 0.2));
    car.rotation.y = Math.PI / 2 + (Math.random() < 0.5 ? Math.PI : 0) + (Math.random() - 0.5) * 0.04;
    scene.add(car);
    solid(x + 1.35 - 1.0, x + 1.35 + 1.0, z - 2.35, z + 2.35);
  }

  // ---------------------------------------------------------------- Navigationsraster
  const nav = new NavGrid(-62, 62, -21, 47, 0.35);
  for (const o of W.obstacles) nav.block(o[0], o[1], o[2], o[3]);
  // Straße für Fußgänger sperren (außer Zebrastreifen)
  nav.block(-62, -2.3, 31.6, 40.4, 0); nav.block(2.3, 62, 31.6, 40.4, 0);
  W.nav = nav;
  return W;
}

// Preisschild einer Auslage zeichnen
export function drawTag(d) {
  const p = productById(d.pid);
  const c = d.tagTex.image, g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#ffd400'; g.fillRect(0, 0, c.width, 34);
  g.fillStyle = '#111'; g.font = 'bold 24px system-ui'; g.textAlign = 'left';
  g.fillText(p ? p.name.slice(0, 24) : 'leer', 8, 26);
  if (p) {
    g.font = 'bold 64px system-ui'; g.textAlign = 'right'; g.fillStyle = '#c62828';
    g.fillText(euro(p.price).replace(' €', ''), c.width - 12, 104);
    g.font = '18px system-ui'; g.fillStyle = '#444'; g.textAlign = 'left';
    g.fillText(p.perKg ? 'Preis je kg' : 'je Stück', 8, 70);
    g.fillText(`PLU ${p.plu}`, 8, 96);
  }
  d.tagTex.needsUpdate = true;
}

// Plätze für die Ware einer Auslage berechnen und Instanzen anlegen
export function layoutDisplay(d) {
  const p = productById(d.pid);
  const t = productTemplate(p);
  const sz = t.size;
  d.slots = [];
  const rnd = (a) => (Math.random() - 0.5) * a;
  if (d.kind === 'kiste') {
    // Haufen in der Kiste: Schichten mit leichtem Versatz
    const { w, d: dep } = d.crate;
    const sx = sz.x + 0.008, sz2 = sz.z + 0.008;
    const nx = Math.max(1, Math.floor(w / sx)), nz = Math.max(1, Math.floor(dep / sz2));
    for (let layer = 0; layer < 2; layer++) {
      const lx = nx - layer, lz = nz - layer;
      if (lx < 1 || lz < 1) break;
      for (let i = 0; i < lx; i++) for (let k = 0; k < lz; k++) {
        const pos = new THREE.Vector3(-((lx - 1) * sx) / 2 + i * sx + rnd(0.012), 0.02 + layer * sz.y * 0.8, -((lz - 1) * sz2) / 2 + k * sz2 + rnd(0.012));
        d.slots.push(new THREE.Matrix4().compose(pos, new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(0.5), Math.random() * 6.28, rnd(0.5))), new THREE.Vector3(1, 1, 1)));
      }
    }
  } else {
    const { levels, len, depth, side } = d;
    const stackable = p.model === 'bar' || p.model === 'butter';
    const sx = sz.x + 0.012, sd = sz.z + 0.01;
    const cols = Math.max(1, Math.floor(len / sx));
    const rows = Math.max(1, Math.min(2, Math.floor(depth / sd)));
    const levelH = levels.length > 1 ? levels[1] - levels[0] : 0.4;
    const stack = stackable ? Math.max(1, Math.min(4, Math.floor((levelH - 0.06) / sz.y))) : 1;
    const used = cols * sx;
    for (let li = 0; li < levels.length; li++) for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) for (let s = 0; s < stack; s++) {
      if (sz.y > levelH - 0.03 && li < levels.length - 1) continue; // passt nicht unter den nächsten Boden
      const pos = new THREE.Vector3(-used / 2 + sx * (c + 0.5), levels[li] + 0.013 + s * sz.y, side * (0.04 + d.frontInset + sd * (r + 0.5)));
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (side < 0 ? Math.PI : 0) + rnd(0.05), 0));
      d.slots.push(new THREE.Matrix4().compose(pos, q, new THREE.Vector3(1, 1, 1)));
    }
  }
  d.capacity = d.slots.length;
  if (d.inst) d.inst.dispose();
  d.inst = new InstancedProduct(p, Math.max(1, d.capacity), d.group);
  d.count = Math.min(d.count, d.capacity);
  refreshDisplay(d);
  drawTag(d);
}
export function refreshDisplay(d) {
  d.inst.setMatrices(d.slots.slice(0, d.count));
}
export { PRODUCTS };
