import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { PRODUCTS, DEFAULT_SETTINGS, productById, LICENSES, FIXTURES, LEVEL_XP } from './data.js';
import { Register, euro, customerCash } from './pos.js';
import { assets, loadAll } from './assets.js';
import { buildWorld, layoutDisplay, refreshDisplay, drawTag, CHECKOUTS, STORE, canvasTex } from './world.js';
import { productObject, productTemplate, labelTexture } from './products.js';
import { Person, basketMesh } from './people.js';
import { Traffic } from './traffic.js';
import { mergeStatic } from './optimize.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// ---------------------------------------------------------------- Speicherstand (nur Einstellungen)
const SAVE_KEY = 'markt-sim-v2';
const saved = (() => { try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch { return {}; } })();
const settings = { ...DEFAULT_SETTINGS, ...(saved.settings || {}) };
for (const p of PRODUCTS) Object.assign(p, saved.products?.[p.id] || {});
function save() {
  const products = {};
  for (const p of PRODUCTS) products[p.id] = { price: p.price, cost: p.cost, vat: p.vat, pfand: p.pfand };
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ settings, products })); } catch { /* kein Speicher */ }
}

const game = { money: 250000, rating: 3.6, minutes: 8 * 60, day: 1, served: 0, spawnTimer: 2, orderQueue: [], shrink: 0, xp: 0, level: 1, licenses: new Set(['basis']), day0: null };
const licensed = (pid) => LICENSES.some((l) => game.licenses.has(l.id) && l.products.includes(pid));
function addXp(n) {
  game.xp += n;
  while (game.level < LEVEL_XP.length && game.xp >= LEVEL_XP[game.level]) {
    game.level++;
    chime();
    toast(`Ladenlevel ${game.level} erreicht! Neue Lizenzen und Möbel verfügbar (Tab → Lizenzen, B → Bauen).`);
  }
}
const register = new Register(settings);
register.now = () => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setMinutes(Math.floor(game.minutes % 1440)); return d; };

// ---------------------------------------------------------------- Renderer
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 0.85;
renderer.shadowMap.enabled = true; // wird in init je nach Qualität gesetzt
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.prepend(renderer.domElement);
const canvas = renderer.domElement;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.03, 400);
scene.add(camera);
let composer;
function setupPost() {
  const q = settings.quality;
  renderer.setPixelRatio(Math.min(devicePixelRatio, q === 'hoch' ? 1.5 : 1));
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  if (q === 'hoch') {
    const gtao = new GTAOPass(scene, camera, innerWidth, innerHeight);
    gtao.updateGtaoMaterial({ radius: 0.5, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: 12 });
    gtao.blendIntensity = 0.9;
    composer.addPass(gtao);
  }
  if (q !== 'niedrig') composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.22, 0.5, 0.92));
  composer.addPass(new OutputPass());
  composer.addPass(new SMAAPass(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio()));
  composer.setSize(innerWidth, innerHeight);
}
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer?.setSize(innerWidth, innerHeight);
});

// Sonne und Himmelslicht
const sun = new THREE.DirectionalLight('#fff1dc', 2.6);
sun.position.set(28, 42, 34);
sun.target.position.set(0, 0, 14);
sun.castShadow = settings.quality !== 'niedrig';
Object.assign(sun.shadow.camera, { left: -52, right: 52, top: 42, bottom: -42, near: 5, far: 120 });
sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight('#f4f8ff', '#a89f90', 0.9));

// ---------------------------------------------------------------- Laden
let W, traffic;
const $ = (id) => document.getElementById(id);
loadAll((f) => { $('loadBar').style.width = `${Math.round(f * 100)}%`; })
  .then(init)
  .catch((e) => { $('loadTxt').textContent = `Fehler beim Laden: ${e.message}`; console.error(e); });

function init() {
  const pmrem = new THREE.PMREMGenerator(renderer);
  // Cartoon-Himmel: Farbverlauf statt Foto-HDRI
  scene.background = canvasTex(4, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#5aa9f0'); gr.addColorStop(0.55, '#a9d8ff'); gr.addColorStop(1, '#eaf6ff'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  scene.fog = new THREE.Fog('#d6ecff', 60, 160);
  // Weiche, saubere Studio-Beleuchtung wie in modernen Shop-Simulatoren: Umgebungslicht aus einem virtuellen Raum
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.75;
  pmrem.dispose();
  const sm = settings.quality === 'hoch' ? 4096 : 2048;
  sun.shadow.mapSize.set(sm, sm);
  renderer.shadowMap.enabled = sun.castShadow;
  W = buildWorld(scene);
  {
    // Cartoon-Look: keine teuren Flächenlichter, Innenraum über Himmelslicht hell
    const rects = []; scene.traverse((o) => { if (o.isRectAreaLight) rects.push(o); });
    for (const r of rects) r.parent.remove(r);
  }

  scene.updateMatrixWorld(true);
  W.displays.forEach((d) => {
    layoutDisplay(d);
    d.count = Math.round(d.capacity * (0.55 + Math.random() * 0.3));
    refreshDisplay(d);
  });
  {
    const ex = new Set(W.interactables);
    ex.add(W.doors.doorL); ex.add(W.doors.doorR);
    for (const C of CHECKOUTS) for (const g of C.scanGlass || []) ex.add(g);
    for (const L of W.trafficLights) for (const m of [...L.lights, ...L.ped]) ex.add(m);
    for (const f of W.fixtures) ex.add(f.group);
    const n = mergeStatic(scene, ex);
    console.info(`Statische Meshes zusammengefasst: ${n}`);
  }
  for (const p of PRODUCTS) if (licensed(p.id)) stockBox(p.id, p.box);
  traffic = new Traffic(scene, { lanes: [{ z: 34.2, dir: 1 }, { z: 37.8, dir: -1 }], minX: -110, maxX: 110, count: 8, crosswalkX: 0 });
  for (let i = 0; i < 4; i++) makeCart(13.4 + (i % 2) * 0.15, 15.0 + i * 0.32, Math.PI);
  for (let i = 0; i < 3; i++) makeCart(STORE.doorX - 2.4, 9.4 + i * 0.32, Math.PI);
  for (let i = 0; i < 6; i++) spawnPedestrian(true);
  setupPost();
  perf.level = { hoch: 0, mittel: 1, niedrig: 2 }[settings.quality] ?? 1; applyPerf();
  $('load').style.display = 'none';
  $('start').style.display = 'flex';
  updateScreens();
  camera.position.set(player.pos.x, 1.66, player.pos.z);
  requestAnimationFrame(tick);
}

// ---------------------------------------------------------------- Kartons im Lager
function boxMesh(p) {
  const g = new THREE.Group();
  const src = assets.models.cardboard_box_01;
  if (src) g.add(src.clone(true));
  else { const m = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.34, 0.52), new THREE.MeshStandardMaterial({ color: '#b98a52' })); m.position.y = 0.17; g.add(m); }
  const lab = labelTexture(p, 256, 256);
  for (const s of [-1, 1]) {
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), new THREE.MeshStandardMaterial({ map: lab, roughness: 0.6 }));
    pl.position.set(s * 0.196, 0.17, 0); pl.rotation.y = s * Math.PI / 2; g.add(pl);
    const txt = canvasTex(256, 64, (c, w) => { c.fillStyle = '#f2e6cf'; c.fillRect(0, 0, w, 64); c.fillStyle = '#222'; c.font = 'bold 26px system-ui'; c.textAlign = 'center'; c.fillText(`${p.box} × ${p.name.slice(0, 20)}`, w / 2, 40); });
    const tp = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.1), new THREE.MeshStandardMaterial({ map: txt }));
    tp.position.set(0, 0.17, s * 0.262); if (s < 0) tp.rotation.y = Math.PI; g.add(tp);
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}
const BOX_H = 0.342;
const looseBoxes = [];
function stockBox(pid, count) {
  const p = productById(pid);
  let sp = W.spots.find((s) => s.boxes.length && s.boxes[0].pid === pid && s.boxes.length < 4) || W.spots.find((s) => !s.boxes.length);
  if (!sp) sp = W.spots.find((s) => s.boxes.length < 4);
  if (!sp) return false;
  const b = { pid, count, mesh: boxMesh(p), spot: sp };
  b.mesh.position.set(sp.x + (Math.random() - 0.5) * 0.06, 0.128 + sp.boxes.length * BOX_H, sp.z);
  b.mesh.rotation.y = Math.PI / 2 + (Math.random() - 0.5) * 0.08;
  b.mesh.userData = { kind: 'box', box: b };
  scene.add(b.mesh); W.interactables.push(b.mesh);
  sp.boxes.push(b);
  return true;
}
function removeBoxFromWorld(b) {
  scene.remove(b.mesh);
  const i = W.interactables.indexOf(b.mesh); if (i >= 0) W.interactables.splice(i, 1);
  if (b.spot) { b.spot.boxes.splice(b.spot.boxes.indexOf(b), 1); b.spot = null; }
  const li = looseBoxes.indexOf(b); if (li >= 0) looseBoxes.splice(li, 1);
}

// ---------------------------------------------------------------- Einkaufswagen
const carts = [];
const wire = new THREE.MeshStandardMaterial({ color: '#cfd5db', roughness: 0.25, metalness: 0.95 });
const cartRed = new THREE.MeshStandardMaterial({ color: '#c62828', roughness: 0.45 });
const rodGeo = new THREE.CylinderGeometry(0.006, 0.006, 1, 5);
function cartMesh() {
  const g = new THREE.Group();
  const bw = 0.56, bl = 0.88, bh = 0.46, by = 0.48;
  const rod = (len, x, y, z, axis) => {
    const m = new THREE.Mesh(rodGeo, wire); m.scale.y = len;
    m.position.set(x, y, z); if (axis === 'x') m.rotation.z = Math.PI / 2; if (axis === 'z') m.rotation.x = Math.PI / 2; g.add(m);
  };
  for (let i = 0; i <= 8; i++) { const x = -bw / 2 + (i * bw) / 8; rod(bl, x, by, 0, 'z'); rod(bh, x, by + bh / 2, -bl / 2, 'y'); rod(bh, x, by + bh / 2, bl / 2, 'y'); }
  for (let i = 0; i <= 11; i++) { const z = -bl / 2 + (i * bl) / 11; for (const s of [-1, 1]) rod(bh, s * bw / 2, by + bh / 2, z, 'y'); }
  for (let j = 0; j <= 3; j++) {
    const y = by + (j * bh) / 3;
    for (const s of [-1, 1]) { rod(bl, s * bw / 2, y, 0, 'z'); rod(bw, 0, y, s * bl / 2, 'x'); }
  }
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, bw + 0.04, 10), cartRed); handle.rotation.z = Math.PI / 2; handle.position.set(0, by + bh + 0.1, bl / 2 + 0.12); g.add(handle);
  for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.16, 0.14), wire); m.position.set(s * bw / 2, by + bh + 0.04, bl / 2 + 0.06); m.rotation.x = 0.6; g.add(m); }
  const lower = new THREE.Mesh(new THREE.BoxGeometry(bw - 0.06, 0.01, bl - 0.1), wire); lower.position.y = 0.17; g.add(lower);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 6), wire); leg.position.set(sx * (bw / 2 - 0.04), 0.27, sz * (bl / 2 - 0.06)); g.add(leg);
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.035, 14).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#222', roughness: 0.8 }));
    w.position.set(sx * (bw / 2 - 0.04), 0.055, sz * (bl / 2 - 0.06)); g.add(w);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  mergeStatic(g, new Set());
  return g;
}
function makeCart(x, z, rot, interactive = true) {
  const g = cartMesh(); g.position.set(x, 0, z); g.rotation.y = rot; scene.add(g);
  const c = { mesh: g, boxes: [] };
  if (interactive) {
    const hit = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.1, 1.1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }));
    hit.position.y = 0.55; hit.userData = { kind: 'cart', cart: c }; g.add(hit); W.interactables.push(hit);
    carts.push(c);
  }
  return c;
}
function layoutCartBoxes(c) {
  c.boxes.forEach((b, i) => {
    c.mesh.add(b.mesh);
    b.mesh.position.set(0, 0.5 + Math.floor(i / 2) * BOX_H * 0.85, i % 2 ? 0.2 : -0.2);
    b.mesh.rotation.set(0, Math.PI / 2, 0); b.mesh.scale.setScalar(0.85);
  });
}

// ---------------------------------------------------------------- Ton
let actx;
function beep(freq = 2950, dur = 0.07, type = 'square', vol = 0.05) {
  try {
    actx ??= new AudioContext();
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.value = freq; g.gain.value = vol;
    o.connect(g).connect(actx.destination);
    g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + dur);
    o.start(); o.stop(actx.currentTime + dur);
  } catch { /* kein Ton */ }
}
const chime = () => { beep(988, 0.3, 'sine', 0.04); setTimeout(() => beep(784, 0.4, 'sine', 0.04), 230); };

// ---------------------------------------------------------------- Meldungen, Sprechblasen, HUD
function toast(text) {
  const d = document.createElement('div'); d.textContent = text; $('msg').prepend(d);
  setTimeout(() => d.remove(), 5500);
  while ($('msg').children.length > 5) $('msg').lastChild.remove();
}
const bubbles = [];
function say(agent, text, dur = 3) {
  for (const b of bubbles.filter((x) => x.agent === agent)) b.t = 0;
  const el = document.createElement('div'); el.className = 'bubble'; el.textContent = text; $('bubbles').append(el);
  bubbles.push({ agent, el, t: dur });
}
function updateBubbles(dt) {
  const v = new THREE.Vector3();
  for (const b of bubbles.slice()) {
    b.t -= dt;
    const a = b.agent;
    v.copy(a.root.position); v.y += (a.person?.height || 1.7) + 0.28;
    const dist = camera.position.distanceTo(v);
    v.project(camera);
    const vis = v.z < 1 && b.t > 0 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2 && dist < 18;
    b.el.style.display = vis ? 'block' : 'none';
    b.el.style.left = `${(v.x + 1) / 2 * innerWidth}px`; b.el.style.top = `${(1 - v.y) / 2 * innerHeight}px`;
    if (b.t <= 0) { b.el.remove(); bubbles.splice(bubbles.indexOf(b), 1); }
  }
}
function clockStr() { const m = Math.floor(game.minutes) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }
const isOpenHour = () => { const h = (game.minutes % 1440) / 60; return h >= 8 && h < 20; };
function updateHud() {
  const r = Math.round(game.rating);
  let carry = '–';
  if (player.box) carry = `Karton ${productById(player.box.pid).name} (${player.box.count})`;
  if (player.cart) carry += ` · Wagen ${player.cart.boxes.length}/4`;
  $('hud').innerHTML = `<b>${settings.storeName}</b><br>Tag ${game.day} · ${clockStr()} Uhr · ${settings.storeOpen && isOpenHour() ? '<span style="color:#4ade80">geöffnet</span>' : '<span style="color:#f87171">geschlossen</span>'}<br>`
    + `Konto: <b>${euro(game.money)}</b> · Level ${game.level}<br>Bewertung: ${'★'.repeat(r)}${'☆'.repeat(5 - r)} ${game.rating.toFixed(1)}<br>Kunden im Markt: ${customers.length} · an der Kasse: ${line.length}<br>In der Hand: ${carry}`;
}

// ---------------------------------------------------------------- Spieler
const player = { pos: new THREE.Vector3(STORE.doorX, 0, 19), yaw: 0, pitch: -0.05, box: null, cart: null, bob: 0 };
const keys = {};
let mode = 'walk'; // walk | checkout | settings
let started = false;
let eHeld = 0;
addEventListener('keydown', (e) => {
  if (e.code === 'Tab') { e.preventDefault(); toggleSettings(); return; }
  if (mode === 'settings') { if (e.code === 'Escape') toggleSettings(false); return; }
  if (mode === 'checkout') { keys[e.code] = true; posKey(e); return; }
  keys[e.code] = true;
  if (e.code === 'KeyE' && !e.repeat) { interact(false); eHeld = 0; }
  if (e.code === 'KeyQ') drop();
  if (e.code === 'KeyB') toggleBuild();
  if (e.code === 'KeyR' && build.sel) { build.rot = (build.rot + 1) % 4; updateGhost(); }
  if (e.code === 'KeyX' && build.active) sellFixture();
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
canvas.addEventListener('click', () => { if (mode === 'walk' && started) canvas.requestPointerLock?.(); });
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== canvas) return;
  player.yaw -= e.movementX * 0.0022;
  player.pitch = THREE.MathUtils.clamp(player.pitch - e.movementY * 0.0022, -1.45, 1.45);
});
const PR = 0.3;
function collide(p) {
  for (let it = 0; it < 2; it++) for (const o of W.obstacles) {
    const cx = Math.max(o[0], Math.min(p.x, o[1])), cz = Math.max(o[2], Math.min(p.z, o[3]));
    const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
    if (d2 < PR * PR) {
      if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x = cx + (dx / d) * PR; p.z = cz + (dz / d) * PR; } else p.z = o[3] + PR;
    }
  }
  p.x = THREE.MathUtils.clamp(p.x, -60, 60); p.z = THREE.MathUtils.clamp(p.z, -19.7, 46);
  for (const a of agents()) {
    const dx = p.x - a.root.position.x, dz = p.z - a.root.position.z, d = Math.hypot(dx, dz);
    if (d < 0.55 && d > 1e-4) { p.x = a.root.position.x + (dx / d) * 0.55; p.z = a.root.position.z + (dz / d) * 0.55; }
  }
}
function updatePlayer(dt) {
  if (mode === 'walk') {
    const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0), s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    const sp = (keys.ShiftLeft || keys.ShiftRight ? 5.0 : 2.6) * (player.cart ? 0.8 : 1);
    const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
    const len = Math.hypot(f, s) || 1;
    player.pos.x += ((fx * f - fz * s) / len) * sp * dt;
    player.pos.z += ((fz * f + fx * s) / len) * sp * dt;
    collide(player.pos);
    player.bob += f || s ? dt * sp * 2.3 : 0;
    camera.position.set(player.pos.x, 1.66 + Math.sin(player.bob) * 0.022, player.pos.z);
    camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
    if (player.cart) {
      const m = player.cart.mesh;
      m.position.set(player.pos.x - Math.sin(player.yaw) * 1.0, 0, player.pos.z - Math.cos(player.yaw) * 1.0);
      m.rotation.y = player.yaw;
    }
  } else if (mode === 'checkout') {
    const C = C0();
    chk.pan = THREE.MathUtils.clamp(chk.pan + ((keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0)) * dt * 1.6, -1.9, 0.9);
    const z = C.scanZ - 0.2 + chk.pan;
    camera.position.lerp(new THREE.Vector3(C.x - 1.25, 1.62, z), Math.min(1, dt * 6));
    const look = new THREE.Vector3(C.x + 0.15, C.top - 0.05, z + 0.05);
    const m = new THREE.Matrix4().lookAt(camera.position, look, new THREE.Vector3(0, 1, 0));
    camera.quaternion.slerp(new THREE.Quaternion().setFromRotationMatrix(m), Math.min(1, dt * 6));
  }
  // Schiebetür
  const D = W.doors;
  const near = [player.pos, ...agents().map((a) => a.root.position)].some((p) => Math.abs(p.x - D.x) < 2.2 && Math.abs(p.z - STORE.z1) < 2.8);
  const was = D.open;
  D.open = THREE.MathUtils.clamp(D.open + (near ? 1.8 : -1.1) * dt, 0, 1);
  if (was === 0 && D.open > 0 && customers.some((c) => c.state === 'arrive')) chime();
  D.doorL.position.x = D.x - D.w / 4 - D.open * D.w * 0.48;
  D.doorR.position.x = D.x + D.w / 4 + D.open * D.w * 0.48;
}

// ---------------------------------------------------------------- Interaktion (Laufen)
const ray = new THREE.Raycaster();
let target = null;
function findTarget() {
  ray.setFromCamera(new THREE.Vector2(0, 0), camera); ray.far = 2.8;
  const hits = ray.intersectObjects(W.interactables, true).filter((h) => !player.cart || !isChildOf(h.object, player.cart.mesh));
  for (const h of hits) { let o = h.object; while (o && !o.userData?.kind) o = o.parent; if (o) return o.userData; }
  return null;
}
function isChildOf(o, parent) { for (; o; o = o.parent) if (o === parent) return true; return false; }
function hintFor(t) {
  if (!t) return '';
  if (t.kind === 'display') {
    const d = t.display, p = productById(d.pid);
    if (!p) return player.box ? `Leeres Fach – [E] mit ${productById(player.box.pid).name} belegen` : player.cart?.boxes.length ? 'Leeres Fach – Karton aus dem Wagen in die Hand nehmen, dann [E]' : 'Leeres Fach – Karton holen und einräumen';
    const info = `${p.name} · ${euro(p.price)}${p.perKg ? '/kg' : ''} · ${d.count}/${d.capacity}`;
    if (player.box) {
      if (player.box.pid === d.pid) return `${info} – [E] halten: einräumen`;
      if (d.count === 0) return `${info} – [E] Fach neu belegen mit ${productById(player.box.pid).name}`;
      return `${info} – falscher Artikel im Karton`;
    }
    if (player.cart?.boxes.some((b) => b.pid === d.pid)) return `${info} – [E] halten: aus dem Wagen einräumen`;
    return info;
  }
  if (t.kind === 'box') { const b = t.box; const w = `Karton ${productById(b.pid).name} (${b.count} Stück)`; return player.box ? w : player.cart ? `${w} – [E] in den Wagen` : `${w} – [E] nehmen`; }
  if (t.kind === 'cart') return player.box ? '[E] Karton in den Wagen legen' : `Einkaufswagen – [E] schieben${t.cart.boxes.length ? ` (${t.cart.boxes.length} Kartons)` : ''}`;
  if (t.kind === 'checkout') return t.checkout.open ? '[E] An der Kasse Platz nehmen' : 'Kasse 2 ist geschlossen';
  if (t.kind === 'bin') return player.box ? '[E] Karton in die Kartonage' : 'Kartonage';
  return '';
}
function interact(repeat) {
  const t = target;
  if (!t) return;
  if (t.kind === 'display') {
    const d = t.display;
    let src = player.box && player.box.count > 0 ? player.box : null;
    if (!src && player.cart) src = player.cart.boxes.find((b) => b.pid === d.pid && b.count > 0);
    if (!src) return;
    if (d.pid !== src.pid) {
      if (d.count > 0) { if (!repeat) toast('Hier liegt ein anderer Artikel. Erst leer verkaufen oder in den Einstellungen umbelegen.'); return; }
      d.pid = src.pid; d.count = 0; layoutDisplay(d); save();
      toast(`Fach neu belegt: ${productById(src.pid).name}`);
    }
    if (d.count >= d.capacity) { if (!repeat) toast('Das Fach ist voll.'); return; }
    d.count++; refreshDisplay(d); src.count--;
    beep(520 + Math.random() * 90, 0.025, 'triangle', 0.025);
    if (src.count === 0) {
      if (src === player.box) { camera.remove(player.box.mesh); player.box = null; toast('Karton leer – ab in die Kartonage im Lager.'); }
      else { player.cart.mesh.remove(src.mesh); player.cart.boxes.splice(player.cart.boxes.indexOf(src), 1); layoutCartBoxes(player.cart); }
    }
    return;
  }
  if (repeat) return;
  if (t.kind === 'box') {
    let b = t.box;
    if (b.spot) b = b.spot.boxes[b.spot.boxes.length - 1];
    if (player.box) return;
    if (player.cart) {
      if (player.cart.boxes.length >= 4) { toast('Der Wagen ist voll (4 Kartons).'); return; }
      removeBoxFromWorld(b); player.cart.boxes.push(b); layoutCartBoxes(player.cart); return;
    }
    removeBoxFromWorld(b);
    player.box = b;
    b.mesh.scale.setScalar(1); b.mesh.rotation.set(0, Math.PI / 2, 0); b.mesh.position.set(0, -0.5, -0.62);
    camera.add(b.mesh);
    return;
  }
  if (t.kind === 'cart') {
    const c = t.cart;
    if (player.box && c.boxes.length < 4) { camera.remove(player.box.mesh); c.boxes.push(player.box); player.box = null; layoutCartBoxes(c); return; }
    if (!player.cart && !player.box) { player.cart = c; toast('Du schiebst den Wagen. [Q] abstellen'); }
    return;
  }
  if (t.kind === 'checkout' && t.checkout.open) { enterCheckout(); return; }
  if (t.kind === 'bin' && player.box) {
    camera.remove(player.box.mesh);
    if (player.box.count) toast(`${player.box.count} Artikel mit entsorgt …`);
    player.box = null;
  }
}
function drop() {
  if (player.box) {
    const b = player.box; player.box = null; camera.remove(b.mesh);
    if (b.count === 0) { toast('Leeren Karton entsorgt.'); return; }
    b.mesh.position.set(player.pos.x - Math.sin(player.yaw) * 0.8, 0, player.pos.z - Math.cos(player.yaw) * 0.8);
    b.mesh.rotation.set(0, player.yaw, 0);
    scene.add(b.mesh); W.interactables.push(b.mesh); looseBoxes.push(b);
    return;
  }
  if (player.cart) { player.cart = null; toast('Wagen abgestellt.'); }
}

// ---------------------------------------------------------------- Baumodus: Möbel kaufen, platzieren, verkaufen
const build = { active: false, sel: null, rot: 0, ghost: null, valid: false, pos: new THREE.Vector2() };
const buildPanel = document.createElement('div');
buildPanel.id = 'build';
buildPanel.style.cssText = 'position:fixed;left:12px;bottom:12px;background:rgba(15,23,42,.92);color:#fff;padding:12px 14px;border-radius:10px;font:14px system-ui;display:none;max-width:340px;z-index:20';
document.body.append(buildPanel);
function renderBuild() {
  buildPanel.innerHTML = `<b>Baumodus</b> · Level ${game.level} · ${euro(game.money)}<br><small>Möbel wählen (1–${FIXTURES.length}), mit Linksklick platzieren, [R] drehen, [X] anvisiertes Möbel verkaufen (50 %), [B] fertig</small>`
    + FIXTURES.map((f, i) => {
      const lock = game.level < f.level;
      return `<div style="margin-top:6px;padding:6px 8px;border-radius:6px;background:${build.sel === f ? '#15803d' : '#1e293b'};opacity:${lock ? 0.5 : 1}">${i + 1}. ${f.name} – ${euro(f.price)}${lock ? ` · ab Level ${f.level}` : ''}</div>`;
    }).join('');
}
function toggleBuild(force) {
  if (mode === 'checkout' || mode === 'settings' || !W) return;
  build.active = force ?? !build.active;
  buildPanel.style.display = build.active ? 'block' : 'none';
  if (!build.active) selectFixture(null);
  renderBuild();
}
function selectFixture(f) {
  build.sel = f;
  if (build.ghost) { scene.remove(build.ghost); build.ghost = null; }
  if (f) {
    const [w, d] = W.FIXTURE_SIZE[f.type];
    build.ghost = new THREE.Mesh(new THREE.BoxGeometry(w, 1.8, d), new THREE.MeshBasicMaterial({ color: '#22c55e', transparent: true, opacity: 0.35, depthWrite: false }));
    build.ghost.position.y = 0.9;
    scene.add(build.ghost);
  }
  renderBuild();
}
addEventListener('keydown', (e) => {
  if (!build.active || mode !== 'walk') return;
  const n = parseInt(e.key, 10);
  if (n >= 1 && n <= FIXTURES.length) {
    const f = FIXTURES[n - 1];
    if (game.level < f.level) { toast(`${f.name} gibt es ab Ladenlevel ${f.level}.`); return; }
    selectFixture(build.sel === f ? null : f);
  }
  if (e.code === 'Escape') toggleBuild(false);
});
function fixtureRect(type, x, z, rot) {
  const [w, d] = W.FIXTURE_SIZE[type];
  const hw = rot % 2 ? d / 2 : w / 2, hd = rot % 2 ? w / 2 : d / 2;
  return [x - hw, x + hw, z - hd, z + hd];
}
function placementOk(r) {
  // im Verkaufsraum, nicht im Kassen- und Eingangsbereich, mit Gang (0,9 m) zu anderen Möbeln
  if (r[0] < STORE.x0 + 0.1 || r[1] > STORE.x1 - 0.1 || r[2] < STORE.z0 + 0.1 || r[3] > STORE.z1 - 0.6) return false;
  if (r[0] < -5 && r[3] > 3.6) return false;
  if (r[1] > 7.5 && r[3] > 8.5) return false;
  const gap = 0.9;
  for (const o of W.obstacles) if (r[0] < o[1] + gap && r[1] > o[0] - gap && r[2] < o[3] + gap && r[3] > o[2] - gap) {
    // Wände und Wandmöbel dürfen direkt anliegen
    if (r[0] < o[1] && r[1] > o[0] && r[2] < o[3] && r[3] > o[2]) return false;
    const isWall = (o[1] - o[0] > 20) || (o[3] - o[2] > 20);
    if (!isWall) return false;
  }
  const p = player.pos;
  if (p.x > r[0] - 0.3 && p.x < r[1] + 0.3 && p.z > r[2] - 0.3 && p.z < r[3] + 0.3) return false;
  return true;
}
function updateGhost() {
  if (!build.sel || !build.ghost) return;
  ray.setFromCamera(new THREE.Vector2(0, 0), camera); ray.far = 14;
  const hit = new THREE.Vector3();
  if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit) || hit.distanceTo(camera.position) > 14) { build.ghost.visible = false; build.valid = false; return; }
  const x = Math.round(hit.x * 4) / 4, z = Math.round(hit.z * 4) / 4;
  build.pos.set(x, z);
  build.ghost.visible = true;
  build.ghost.position.set(x, 0.9, z);
  build.ghost.rotation.y = build.rot * Math.PI / 2;
  build.valid = placementOk(fixtureRect(build.sel.type, x, z, build.rot)) && game.money >= build.sel.price;
  build.ghost.material.color.set(build.valid ? '#22c55e' : '#ef4444');
}
function placeFixture() {
  const f = build.sel;
  if (!f || !build.valid) { if (f) toast(game.money < f.price ? 'Nicht genug Geld.' : 'Hier ist kein Platz (Gang frei lassen, nicht vor Kasse/Eingang).'); return; }
  game.money -= f.price;
  const fx = W.createFixture(f.type, build.pos.x, build.pos.y, build.rot, []);
  for (const d of fx.displays) layoutDisplay(d);
  W.rebuildNav();
  repathCustomers();
  beep(700, 0.08, 'triangle', 0.05);
  toast(`${f.name} aufgestellt. Ware mit [E] einräumen – leere Fächer übernehmen den Artikel aus dem Karton.`);
  updateGhost(); renderBuild();
}
function sellFixture() {
  const t = findTarget();
  const fx = t?.display?.fixture;
  if (!fx) { toast('Ziele auf ein Regal, um es zu verkaufen.'); return; }
  if (customers.some((c) => c.display && fx.displays.includes(c.display) && (c.state === 'toShelf' || c.state === 'pick'))) { toast('Da steht gerade ein Kunde.'); return; }
  for (const d of fx.displays) if (d.count && d.pid) stockBox(d.pid, d.count);
  const info = FIXTURES.find((f) => f.type === fx.type);
  game.money += Math.round((info?.price || 0) / 2);
  W.removeFixture(fx);
  W.rebuildNav();
  repathCustomers();
  toast(`Verkauft. Ware zurück ins Lager, ${euro(Math.round((info?.price || 0) / 2))} erstattet.`);
  renderBuild();
}
function repathCustomers() {
  for (const c of customers) {
    if (c.state === 'toShelf') nextTargetAgain(c);
    else if (c.path.length) { const end = c.path[c.path.length - 1]; pathTo(c, end.x, end.y); }
  }
}
function nextTargetAgain(c) {
  if (!W.displays.includes(c.display)) { nextTarget(c); return; }
  const ap = c.display.approach(); pathTo(c, ap.x, ap.y);
}
canvas.addEventListener('mousedown', (e) => {
  if (mode === 'walk' && build.active && build.sel && document.pointerLockElement === canvas && e.button === 0) placeFixture();
});

// ---------------------------------------------------------------- Bewegung von Personen (Kunden + Passanten)
const customers = [];
const pedestrians = [];
const agents = () => customers.concat(pedestrians);
const tmp = new THREE.Vector2();
const playerAgent = { root: { position: null } };
function moveAgent(a, dt, all) {
  const pos = a.root.position;
  let speed = 0;
  if (a.path.length) {
    const t = a.path[0];
    const dx = t.x - pos.x, dz = t.y - pos.z, dist = Math.hypot(dx, dz);
    if (dist < 0.12) a.path.shift();
    else {
      const dirX = dx / dist, dirZ = dz / dist;
      // Ausweichen: hinter anderen langsamer werden, seitlich vorbeigehen
      let slow = 1, sepX = 0, sepZ = 0;
      for (const o of all) {
        if (o === a) continue;
        const ox = o.root.position.x - pos.x, oz = o.root.position.z - pos.z, od = Math.hypot(ox, oz);
        if (od > 1.6 || od < 1e-4) continue;
        const ahead = (ox * dirX + oz * dirZ) / od;
        if (ahead > 0.55 && od < 1.25) {
          slow = Math.min(slow, THREE.MathUtils.clamp((od - 0.6) / 0.65, 0, 1));
          const side = (dirX * oz - dirZ * ox) > 0 ? -1 : 1;
          sepX += -dirZ * side * 0.6; sepZ += dirX * side * 0.6;
        }
        if (od < 0.7) { sepX -= (ox / od) * (0.7 - od) * 3; sepZ -= (oz / od) * (0.7 - od) * 3; }
      }
      if (dist < 0.6) { sepX *= 0.2; sepZ *= 0.2; }
      a.blocked = slow < 0.15 ? (a.blocked || 0) + dt : 0;
      const go = Math.max(slow, a.blocked > 1.2 ? 0.35 : 0);
      const vx = dirX * a.speed * go + sepX * a.speed * 0.5;
      const vz = dirZ * a.speed * go + sepZ * a.speed * 0.5;
      const nx = pos.x + vx * dt, nz = pos.z + vz * dt;
      if (a.ignoreNav || W.nav.freeAt(nx, nz) || !W.nav.freeAt(pos.x, pos.z)) { pos.x = nx; pos.z = nz; } else { pos.x += dirX * a.speed * go * dt; pos.z += dirZ * a.speed * go * dt; }
      speed = Math.hypot(vx, vz);
      if (speed > 0.05) turnTo(a, Math.atan2(vx, vz), dt * 7);
      if (a.blocked > 6 && a.path.length > 1) { a.path.shift(); a.blocked = 0; }
    }
  }
  // Harte Trennung: niemand steht ineinander
  for (const o of all) {
    if (o === a) continue;
    tmp.set(pos.x - o.root.position.x, pos.z - o.root.position.z);
    const d = tmp.length();
    if (d < 0.48 && d > 1e-4) {
      const push = (0.48 - d) / 2;
      const nx = pos.x + (tmp.x / d) * push, nz = pos.z + (tmp.y / d) * push;
      if (a.ignoreNav || W.nav.freeAt(nx, nz)) { pos.x = nx; pos.z = nz; }
    }
  }
  a.person.update(dt, speed);
}
function turnTo(a, ang, k) {
  let d = ang - a.root.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
  a.root.rotation.y += d * Math.min(1, k);
}
const v2 = (x, z) => new THREE.Vector2(x, z);
function pathTo(a, x, z) { a.path = W.nav.findPath(v2(a.root.position.x, a.root.position.z), v2(x, z)); }

// ---------------------------------------------------------------- Passanten
function spawnPedestrian(initial = false) {
  const person = new Person();
  const north = Math.random() < 0.5;
  const dir = Math.random() < 0.5 ? 1 : -1;
  const z = north ? 42 + (Math.random() - 0.5) * 1.4 : 30.2 + (Math.random() - 0.5) * 0.8;
  const x = initial ? -55 + Math.random() * 110 : dir > 0 ? -58 : 58;
  person.root.position.set(x, 0, z);
  person.root.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
  scene.add(person.root);
  const a = { person, root: person.root, path: [v2(dir * 60, z)], speed: 1.1 + Math.random() * 0.45, dir, lane: z, ignoreNav: true, crossed: Math.random() < 0.4, state: 'walk' };
  pedestrians.push(a);
  return a;
}
function updatePedestrian(a, dt, all) {
  const pos = a.root.position;
  if (a.state === 'walk') {
    if (!a.crossed && Math.abs(pos.x) < 1.3) { a.crossed = true; if (Math.random() < 0.5) { a.state = 'waitCross'; a.path = []; } }
    if (a.state === 'walk' && !a.path.length) a.path = [v2(a.dir * 60, a.lane)];
    if (Math.abs(pos.x) > 59) { scene.remove(a.root); pedestrians.splice(pedestrians.indexOf(a), 1); spawnPedestrian(); return; }
  } else if (a.state === 'waitCross') {
    turnTo(a, a.lane > 36 ? Math.PI : 0, dt * 4);
    if (traffic.light.phase === 'rot' && traffic.light.t < 4) { a.state = 'cross'; const nz = a.lane > 36 ? 30.2 : 42; a.lane = nz; a.path = [v2(pos.x + (Math.random() - 0.5), nz)]; a.speed = 1.45; }
  } else if (a.state === 'cross') {
    if (!a.path.length) { a.state = 'walk'; a.path = [v2(a.dir * 60, a.lane)]; }
  }
  moveAgent(a, dt, all);
}

// ---------------------------------------------------------------- Kunden
const NAMES = ['Anna', 'Jonas', 'Leonie', 'Mehmet', 'Sophie', 'Lukas', 'Fatima', 'Paul', 'Mia', 'Erik', 'Hannelore', 'Kai', 'Lena', 'Ole', 'Ayşe', 'Frieda', 'Bernd', 'Svenja', 'Tobias', 'Ingrid'];
const GREET = ['Moin!', 'Hallo!', 'Guten Tag!', 'Na, alles gut?', 'Moin moin!'];
const BYE = ['Tschüss!', 'Schönen Tag noch!', 'Danke, tschüss!', 'Bis dann!'];
const line = []; // Kunden an Kasse 1 in Reihenfolge
const C0 = () => CHECKOUTS[0];
const laneX = () => C0().x + 1.0;
const spotUnload = () => v2(laneX(), C0().beltStart + 0.55);
const spotPay = () => v2(laneX(), C0().bagZ0 + 0.3);
const spotQueue = (i) => v2(laneX(), C0().beltStart - 0.45 - i * 0.85);

function spawnCustomer() {
  const person = new Person();
  const fromLeft = Math.random() < 0.5;
  person.root.position.set(fromLeft ? -40 : 40, 0, 30.2);
  scene.add(person.root);
  const n = 2 + Math.floor(Math.random() * 4);
  const pool = PRODUCTS.filter((p) => licensed(p.id)).sort(() => Math.random() - 0.5).slice(0, n);
  const list = pool.map((p) => ({ pid: p.id, qty: p.perKg ? 3 + Math.floor(Math.random() * 4) : 1 + Math.floor(Math.random() * (p.price < 150 ? 3 : 2)) }));
  const c = {
    person, root: person.root, name: NAMES[Math.floor(Math.random() * NAMES.length)], list, carried: [], path: [],
    state: 'arrive', wait: 0, speed: 1.05 + Math.random() * 0.3, patience: 200 + Math.random() * 120, missing: 0,
    method: Math.random() < 0.58 ? 'karte' : 'bar', unloaded: false, paid: false,
  };
  pathTo(c, STORE.doorX + (Math.random() - 0.5), STORE.z1 + 1.8);
  const big = list.reduce((s, l) => s + (productById(l.pid).perKg ? 1 : l.qty), 0) > 6;
  if (big) {
    const g = cartMesh(); g.position.set(0, 0, 0.85); c.root.add(g); c.cart = g;
    c.slot = (i) => new THREE.Vector3(((i % 3) - 1) * 0.15, 0.5, ((Math.floor(i / 3) % 4) - 1.5) * 0.18);
    c.container = g;
  } else {
    const b = basketMesh(); b.position.set(0.24, 0.66, 0.08); b.rotation.y = Math.PI / 2; c.root.add(b); c.basket = b;
    c.slot = (i) => new THREE.Vector3(((i % 3) - 1) * 0.11, 0.02 + Math.floor(i / 6) * 0.07, ((Math.floor(i / 3) % 2) - 0.5) * 0.12);
    c.container = b;
  }
  customers.push(c);
  return c;
}
function nextTarget(c) {
  while (c.list.length) {
    const item = c.list[0];
    const ds = W.displays.filter((d) => d.pid === item.pid);
    if (!ds.length) { c.list.shift(); c.missing++; continue; }
    const d = ds.sort((a, b) => b.count - a.count)[0];
    c.display = d;
    const ap = d.approach();
    pathTo(c, ap.x, ap.y);
    c.state = 'toShelf';
    return;
  }
  if (!c.carried.length) {
    say(c, 'Hier gibt es ja nichts …');
    game.rating = Math.max(0.5, game.rating - 0.25);
    leave(c);
    return;
  }
  line.push(c);
  c.state = 'queue';
  c.spot = null;
}
function addCarried(c, p, weight, pieces = 1) {
  const o = productObject(p);
  const i = c.carried.length;
  if (i < 14) {
    o.position.copy(c.slot(i));
    if (productTemplate(p).size.y > 0.15) o.rotation.x = Math.PI / 2;
    c.container.add(o);
  }
  c.carried.push({ pid: p.id, weight, pieces, obj: o });
}
function leave(c) {
  const li = line.indexOf(c); if (li >= 0) line.splice(li, 1);
  c.state = 'leaving';
  const p = c.root.position;
  const side = Math.random() < 0.5 ? -1 : 1;
  const inside = p.z < STORE.z1;
  const a = inside ? W.nav.findPath(v2(p.x, p.z), v2(STORE.doorX, STORE.z1 - 1.2)).concat([v2(STORE.doorX, STORE.z1 + 2)]) : [];
  const b = W.nav.findPath(v2(STORE.doorX, STORE.z1 + 2), v2(side * 15, 30.2));
  c.path = [...a, ...b, v2(side * 58, 30.2)];
}
function lineSpot(c) {
  const i = line.indexOf(c);
  if (i === 0) return c.unloaded ? spotPay() : spotUnload();
  if (i === 1 && line[0].unloaded) return spotUnload();
  return spotQueue(Math.max(0, i - (line[0].unloaded ? 2 : 1)));
}
function updateCustomer(c, dt, all) {
  switch (c.state) {
    case 'arrive':
      if (!c.path.length) {
        if (c.root.position.z > STORE.z1 - 0.5) c.path = [v2(STORE.doorX + (Math.random() - 0.5), STORE.z1 - 1.6)];
        else { say(c, GREET[Math.floor(Math.random() * GREET.length)], 2); nextTarget(c); }
      }
      break;
    case 'toShelf':
      if (!c.path.length) { c.state = 'pick'; c.wait = 1.3 + Math.random() * 1.2; }
      break;
    case 'pick': {
      const wp = c.display.group.getWorldPosition(new THREE.Vector3());
      turnTo(c, Math.atan2(wp.x - c.root.position.x, wp.z - c.root.position.z), dt * 5);
      c.wait -= dt;
      if (c.wait <= 0) {
        const item = c.list.shift();
        const p = productById(item.pid);
        const d = c.display;
        const got = d.pid === item.pid ? Math.min(item.qty, d.count) : 0;
        d.count -= got; refreshDisplay(d);
        if (got < item.qty) { c.missing++; if (!got) say(c, `Kein ${p.name.split(' ')[0]} mehr da?`, 2.5); }
        if (got) {
          if (p.perKg) addCarried(c, p, Math.round(got * p.unitKg * (0.85 + Math.random() * 0.3) * 1000) / 1000, got);
          else for (let i = 0; i < got; i++) addCarried(c, p, null);
        }
        nextTarget(c);
      }
      break;
    }
    case 'queue': {
      const s = lineSpot(c);
      if (!c.spot || c.spot.distanceTo(s) > 0.05) { c.spot = s; pathTo(c, s.x, s.y); }
      const atCounter = s.equals(spotUnload()) || s.equals(spotPay());
      if (!c.path.length) turnTo(c, atCounter ? -Math.PI / 2 : 0, dt * 4);
      const i = line.indexOf(c);
      if (!c.path.length && s.equals(spotUnload()) && !c.unloaded) {
        const ownerOk = i === 0 || !beltItems.some((b) => b.owner === line[0] && (b.state === 'belt' || b.state === 'drag'));
        c.wait -= dt;
        if (ownerOk && c.wait <= 0 && c.carried.length && placeOnBelt(c, c.carried[0])) { c.carried.shift(); c.wait = 0.45; }
        if (!c.carried.length) { c.unloaded = true; c.spot = null; }
      }
      if (i === 0 && c.unloaded && !c.path.length && s.equals(spotPay()) && !c.greeted) { c.greeted = true; say(c, GREET[Math.floor(Math.random() * GREET.length)], 2.5); }
      if (i > 1) {
        c.patience -= dt;
        if (c.patience <= 0) {
          say(c, 'Das dauert mir zu lange!', 3);
          game.rating = Math.max(0.5, game.rating - 0.3);
          for (const it of c.carried) it.obj.parent?.remove(it.obj);
          c.carried = [];
          leave(c);
        }
      }
      break;
    }
    case 'leaving':
      if (!c.path.length) {
        scene.remove(c.root);
        customers.splice(customers.indexOf(c), 1);
        return;
      }
      break;
  }
  moveAgent(c, dt, all);
}

// ---------------------------------------------------------------- Kassenband
const beltItems = []; // { obj, pid, weight, pieces, owner, scans, state, len }
function placeOnBelt(c, it) {
  const C = C0();
  const p = productById(it.pid);
  const s = productTemplate(p).size;
  const lying = s.y > 0.2; // Flaschen und hohe Packungen legt man aufs Band
  const len = lying ? s.y : Math.max(s.x, s.z);
  const onBelt = beltItems.filter((b) => b.state === 'belt');
  const minZ = onBelt.reduce((m, b) => Math.min(m, b.obj.position.z - b.len / 2), Infinity);
  if (minZ < C.beltStart + len + 0.04) return false; // Band voll
  it.obj.parent?.remove(it.obj);
  const o = new THREE.Group();
  const inner = productObject(p);
  if (lying) { inner.rotation.x = -Math.PI / 2; inner.position.set(0, Math.min(s.x, s.z) / 2, s.y / 2); }
  else if (s.x > s.z) inner.rotation.y = Math.PI / 2;
  o.add(inner);
  o.position.set(C.x + 0.06 + (Math.random() - 0.5) * 0.08, C.top + 0.022, C.beltStart + len / 2 + 0.02);
  scene.add(o);
  const b = { obj: o, pid: it.pid, weight: it.weight, pieces: it.pieces, owner: c, scans: 0, state: 'belt', len };
  o.traverse((m) => { m.userData.beltItem = b; });
  beltItems.push(b);
  return true;
}
function updateBelt(dt) {
  const C = C0();
  const onBelt = beltItems.filter((b) => b.state === 'belt').sort((a, b) => b.obj.position.z - a.obj.position.z);
  let limit = C.beltEnd;
  let running = false;
  for (const b of onBelt) {
    const zMax = limit - b.len / 2;
    if (b.obj.position.z < zMax - 0.002) { b.obj.position.z = Math.min(zMax, b.obj.position.z + 0.32 * dt); running = true; }
    limit = Math.min(limit, b.obj.position.z) - b.len / 2 - 0.015;
  }
  if (running) C.beltTex.offset.y -= dt * 0.32 * 12 / (C.beltEnd - C.beltStart);
  chk.flash = Math.max(0, chk.flash - dt * 4);
  for (const g of C.scanGlass) g.material.emissiveIntensity = 0.45 + chk.flash * 3;
}

// ---------------------------------------------------------------- Kasse: Sitzen, Ziehen, Scannen
const chk = { pan: 0, drag: null, inScanner: false, flash: 0, mode: 'scan', input: '', qty: 1, sel: -1, given: 0, entered: 0, handed: 0, msg: 'Kasse bereit' };
const mouse = new THREE.Vector2();
const dragPlane = new THREE.Plane();
function enterCheckout() {
  mode = 'checkout';
  document.exitPointerLock?.();
  if (player.cart) player.cart = null;
  player.pos.set(C0().x - 1.05, 0, C0().scanZ);
  $('pos').style.display = 'flex'; $('posHelp').style.display = 'block'; $('cross').style.display = 'none'; $('hint').style.display = 'none';
  chk.pan = 0;
  renderPos();
}
function leaveCheckout() {
  mode = 'walk';
  $('pos').style.display = 'none'; $('posHelp').style.display = 'none'; $('cross').style.display = 'block'; $('receipt').style.display = 'none';
  player.pos.set(C0().x - 1.05, 0, C0().scanZ - 1.2);
  player.yaw = Math.PI / 2; player.pitch = -0.2;
  canvas.requestPointerLock?.();
}
function pickItem(e) {
  mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(mouse, camera); ray.far = 6;
  const hit = ray.intersectObjects(beltItems.map((b) => b.obj), true)[0];
  return hit ? hit.object.userData.beltItem : null;
}
canvas.addEventListener('mousedown', (e) => {
  if (mode !== 'checkout' || e.button !== 0) return;
  const b = pickItem(e);
  if (!b) return;
  chk.drag = b; b.state = 'drag';
  chk.inScanner = inScanner(b.obj.position);
  dragPlane.set(new THREE.Vector3(0, 1, 0), -(C0().top + 0.07));
});
addEventListener('mousemove', (e) => {
  if (mode !== 'checkout') return;
  const b = chk.drag;
  if (!b) { canvas.style.cursor = pickItem(e) ? 'grab' : 'default'; return; }
  canvas.style.cursor = 'grabbing';
  dragTo(e.clientX, e.clientY);
});
function dragTo(cx, cy) {
  const b = chk.drag;
  mouse.set((cx / innerWidth) * 2 - 1, -(cy / innerHeight) * 2 + 1);
  ray.setFromCamera(mouse, camera);
  const p = new THREE.Vector3();
  if (!ray.ray.intersectPlane(dragPlane, p)) return;
  const C = C0();
  p.x = THREE.MathUtils.clamp(p.x, C.x - 0.22, C.x + 0.32);
  p.z = THREE.MathUtils.clamp(p.z, C.beltStart + b.len / 2, C.bagZ1 - 0.05);
  b.obj.position.set(p.x, C.top + 0.07, p.z);
  const inside = inScanner(b.obj.position);
  if (inside && !chk.inScanner) onScannerPass(b);
  chk.inScanner = inside;
}
function release() {
  if (mode !== 'checkout' || !chk.drag) return;
  const b = chk.drag; chk.drag = null; canvas.style.cursor = 'default';
  const C = C0(), pz = b.obj.position.z;
  b.obj.position.y = C.top + 0.014;
  if (inScanner(b.obj.position)) {
    for (const o of beltItems) if (o !== b && o.state === 'scale') { o.state = 'bag'; o.obj.position.set(C.x + 0.06, C.top + 0.014, C.bagZ0 + 0.25); }
    b.state = 'scale';
    b.obj.position.set(C.x + 0.06, C.top + 0.028, C.scanZ);
    const p = productById(b.pid);
    if (!hasBarcode(p)) { chk.msg = `Waage: ${(b.weight ?? 0).toFixed(3).replace('.', ',')} kg\n${p.name} – PLU ${p.plu} eingeben`; renderPos(); }
  } else if (pz > C.bagZ0 - 0.02) b.state = 'bag';
  else if (pz < C.scanZ - 0.18) { b.state = 'belt'; b.obj.position.x = C.x + 0.06; }
  else { b.state = 'bag'; b.obj.position.z = C.bagZ0 + 0.12; }
}
addEventListener('mouseup', release);
function inScanner(v) { const C = C0(); return Math.abs(v.x - (C.x + 0.06)) < 0.22 && Math.abs(v.z - C.scanZ) < 0.15; }
const hasBarcode = (p) => p.dept !== 'obst' && p.dept !== 'back';
function onScannerPass(b) {
  const p = productById(b.pid);
  if (!hasBarcode(p)) { chk.msg = `${p.name}: kein Barcode\nAuf die Waage legen, PLU ${p.plu} tippen`; renderPos(); return; }
  if (chk.mode !== 'scan') { chk.msg = 'Zahlvorgang läuft – erst abschließen'; beep(300, 0.2, 'sawtooth'); renderPos(); return; }
  const cur = line[0];
  if (b.owner !== cur) { chk.msg = `Gehört schon zum nächsten Kunden.\nErst ${cur ? cur.name : 'den Bon'} abkassieren!`; beep(300, 0.25, 'sawtooth'); renderPos(); return; }
  b.scans++;
  register.add(p, { qty: 1, ref: [b] });
  if (settings.scannerBeep) beep();
  chk.flash = 1;
  chk.msg = `${p.name}\n${euro(p.price)}${p.pfand ? ` + Pfand ${euro(p.pfand)}` : ''}`;
  chk.sel = register.lines.length - 1;
  renderPos();
}
function enterPlu(code, qty) {
  const p = PRODUCTS.find((x) => String(x.plu) === String(code) || x.ean === String(code));
  if (!p) { chk.msg = `PLU/EAN ${code} unbekannt`; beep(300, 0.25, 'sawtooth'); renderPos(); return; }
  if (chk.mode !== 'scan') return;
  const cur = line[0];
  if (p.perKg) {
    const s = beltItems.find((b) => b.state === 'scale');
    if (!s) { chk.msg = 'Waage leer – Ware auf den Scanner legen'; beep(300, 0.2, 'sawtooth'); renderPos(); return; }
    if (s.owner !== cur) { chk.msg = 'Gehört schon zum nächsten Kunden.'; renderPos(); return; }
    s.scans++;
    const w = s.weight ?? 0.5;
    const l = register.add(p, { weight: w, ref: [s] });
    l.wrongPid = s.pid !== p.id;
    chk.msg = `${p.name}\n${w.toFixed(3).replace('.', ',')} kg × ${euro(p.price)}/kg = ${euro(l.amount)}`;
  } else {
    const free = (x) => x.pid === p.id && x.owner === cur && x.scans === 0;
    const refs = beltItems.filter((x) => free(x) && x.state !== 'belt').slice(0, qty);
    for (const x of beltItems.filter((y) => free(y) && y.state === 'belt' && !refs.includes(y))) if (refs.length < qty) refs.push(x);
    refs.forEach((x) => x.scans++);
    const l = register.add(p, { qty, ref: refs.length ? refs : null });
    l.over = Math.max(0, qty - refs.length);
    chk.msg = `${qty} × ${p.name}\n${euro(p.price * qty)}`;
  }
  if (settings.scannerBeep) beep(2400, 0.06);
  chk.sel = register.lines.length - 1;
  renderPos();
}
function voidLine() {
  const i = chk.sel >= 0 ? chk.sel : register.lines.length - 1;
  const l = register.voidLine(i);
  if (!l) return;
  for (const b of l.ref || []) b.scans = Math.max(0, b.scans - 1);
  chk.msg = `STORNO ${l.name}`; chk.sel = -1; beep(400, 0.15, 'square'); renderPos();
}
function voidAll() {
  const old = register.voidAll();
  for (const l of old) for (const b of l.ref || []) b.scans = Math.max(0, b.scans - 1);
  chk.mode = 'scan'; chk.msg = 'Bon abgebrochen'; renderPos();
}
function readyToPay() {
  const c = line[0];
  if (!register.lines.length) { chk.msg = 'Keine Artikel gebucht'; renderPos(); return false; }
  if (c && beltItems.some((b) => b.owner === c && (b.state === 'belt' || b.state === 'drag'))) { chk.msg = 'Es liegt noch Ware von diesem Kunden auf dem Band!'; beep(300, 0.2, 'sawtooth'); renderPos(); return false; }
  if (c && !c.unloaded) { chk.msg = 'Der Kunde legt noch Ware aufs Band …'; renderPos(); return false; }
  return true;
}
function pressTotal() {
  if (!readyToPay()) return;
  const c = line[0];
  chk.msg = `ZU ZAHLEN ${euro(register.totals().total)}`;
  renderPos();
  if (!c || chk.mode !== 'scan') return;
  // Der Kunde entscheidet, wie er bezahlt
  if (c.method === 'karte') {
    say(c, 'Mit Karte, bitte.', 3);
    chk.mode = 'terminal'; chk.input = '';
    chk.msg = `Kunde zahlt mit KARTE\nBetrag ${euro(register.totals().total)} ins Terminal tippen, OK`;
    renderPos();
  } else {
    say(c, 'Ich zahle bar.', 2);
    setTimeout(() => { if (chk.mode === 'scan' && line[0] === c) startCash(); }, 900);
  }
}
function confirmTerminal() {
  const entered = parseInt(chk.input || '0', 10), t = register.totals();
  if (entered !== t.total) {
    beep(300, 0.25, 'sawtooth'); chk.input = '';
    chk.msg = `Falscher Betrag im Terminal (${euro(entered)})!\nZu zahlen: ${euro(t.total)}`;
    if (line[0]) { say(line[0], entered > t.total ? 'Moment, das ist zu viel!' : 'Das ist zu wenig …', 2.5); line[0].termErr = (line[0].termErr || 0) + 1; }
    renderPos(); return;
  }
  chk.mode = 'scan';
  startCard();
}
function pay(kind) {
  if (line[0]) { pressTotal(); return; } // mit Kunde entscheidet der Kunde
  if (kind === 'karte') startCard(); else startCash();
}
function startCash() {
  if (!readyToPay()) return;
  const c = line[0];
  if (c && c.method === 'karte') { say(c, 'Ich möchte mit Karte zahlen.', 2.5); return; }
  const t = register.totals();
  chk.mode = 'cash'; chk.input = '';
  chk.given = c ? customerCash(t.total) : 0;
  if (c) say(c, `Hier, ${euro(chk.given)}.`, 3);
  chk.msg = c ? `Kunde gibt ${euro(chk.given)}\nBetrag eintippen, OK` : 'Gegebenen Betrag eintippen, OK';
  renderPos();
}
function startCard() {
  if (!readyToPay()) return;
  const c = line[0];
  chk.mode = 'card'; chk.msg = 'Kartenterminal: Karte einstecken …'; renderPos();
  setTimeout(() => { if (chk.mode === 'card') { chk.msg = 'PIN-Eingabe …'; renderPos(); } }, 1000);
  setTimeout(() => {
    if (chk.mode !== 'card') return;
    if (c && Math.random() * 100 < settings.cardDeclineRate) {
      chk.msg = 'Karte abgelehnt'; beep(250, 0.4, 'sawtooth'); c.method = 'bar';
      say(c, 'Oh, komisch … dann bar.', 3); chk.mode = 'scan'; renderPos();
      setTimeout(startCash, 1500);
      return;
    }
    finish('karte', 0, 0, 0);
  }, 2400);
}
function confirmCash() {
  const entered = parseInt(chk.input || '0', 10);
  const t = register.totals();
  if (entered < t.total) { chk.msg = `Betrag zu niedrig (${euro(entered)})`; beep(300, 0.2, 'sawtooth'); renderPos(); return; }
  const trueGiven = line[0] ? chk.given : entered;
  if (entered === t.total) { finish('bar', entered, trueGiven, trueGiven - t.total); return; }
  chk.mode = 'change'; chk.entered = entered; chk.handed = 0;
  chk.msg = `Rückgeld: ${euro(entered - t.total)}\nAus der Schublade abzählen`;
  beep(900, 0.15, 'triangle', 0.05);
  renderPos();
}
function giveChange() {
  const t = register.totals();
  const trueGiven = line[0] ? chk.given : chk.entered;
  // Was wirklich in der Kasse bleibt, ergibt sich aus dem herausgegebenen Wechselgeld
  const effective = trueGiven - chk.handed + (chk.entered - t.total);
  finish('bar', chk.entered, effective, trueGiven - t.total - chk.handed);
}
function finish(method, given, trueGiven, handDiff) {
  const c = line[0];
  const lines = register.lines.slice();
  let res;
  try { res = register.pay(method, given, trueGiven); } catch (e) { chk.msg = e.message; renderPos(); return; }
  beep(1200, 0.08, 'sine'); setTimeout(() => beep(1600, 0.12, 'sine'), 90);
  game.money += method === 'bar' ? trueGiven - res.change : res.totals.total;
  game.dayRevenue = (game.dayRevenue || 0) + res.totals.total; game.dayCustomers = (game.dayCustomers || 0) + 1;
  $('receipt').textContent = res.text; $('receipt').style.display = 'block';
  chk.msg = method === 'bar' ? `Rückgeld: ${euro(res.change)}\nDanke!` : 'Zahlung erfolgt – Danke!';
  if (c) {
    let mood = 0.1 - c.missing * 0.12;
    const mine = beltItems.filter((b) => b.owner === c);
    const doubles = mine.filter((b) => b.scans > 1).length;
    const over = lines.reduce((s, l) => s + (l.over || 0) + (l.wrongPid ? 1 : 0), 0);
    if (doubles) { mood -= 0.3; say(c, 'Das haben Sie doppelt berechnet!', 3.5); }
    else if (over) { mood -= 0.25; say(c, 'Da stimmt was nicht auf dem Bon!', 3.5); }
    if (c.termErr) mood -= 0.1 * c.termErr;
    if (method === 'bar' && handDiff > 0) { mood -= 0.3; say(c, `Da fehlen ${euro(handDiff)} Wechselgeld!`, 3.5); }
    else if (method === 'bar' && handDiff < 0) setTimeout(() => say(c, 'Oh, das war zu viel Wechselgeld … danke!', 3), 1200);
    for (const u of mine.filter((b) => b.scans === 0)) { const p = productById(u.pid); game.shrink += p.perKg ? Math.round(p.price * (u.weight || 0)) : p.price; }
    if (!doubles && !over && handDiff <= 0) setTimeout(() => say(c, BYE[Math.floor(Math.random() * BYE.length)], 2.5), 600);
    game.rating = THREE.MathUtils.clamp(game.rating + mood, 0.5, 5);
    game.served++;
    addXp(3 + lines.length);
    for (const b of mine) { scene.remove(b.obj); beltItems.splice(beltItems.indexOf(b), 1); }
    c.paid = true;
    leave(c);
  } else {
    for (const b of beltItems.filter((x) => x.state === 'bag' || x.state === 'scale')) { scene.remove(b.obj); beltItems.splice(beltItems.indexOf(b), 1); }
  }
  chk.mode = 'scan'; chk.input = ''; chk.sel = -1;
  renderPos();
}
function pressKey(k) {
  if (k === 'C') { chk.input = ''; chk.qty = 1; }
  else if (k === '⌫') chk.input = chk.input.slice(0, -1);
  else if (k === 'X') { chk.qty = Math.max(1, parseInt(chk.input || '1', 10)); chk.input = ''; chk.msg = `Menge ${chk.qty} ×`; }
  else if (k === 'PLU') { if (chk.input) { enterPlu(chk.input, chk.qty); chk.input = ''; chk.qty = 1; } return; }
  else if (k === 'OK') { if (chk.mode === 'change') return giveChange(); if (chk.mode === 'cash') return confirmCash(); if (chk.mode === 'terminal') return confirmTerminal(); if (chk.input) return pressKey('PLU'); return pressTotal(); }
  else if (/^\d+$/.test(k)) { if (chk.input.length < 13) chk.input += k; }
  else if (k.endsWith('€')) chk.input = String(parseInt(k, 10) * 100);
  renderPos();
}
function posKey(e) {
  if (e.code === 'Escape') { leaveCheckout(); return; }
  if (/^\d$/.test(e.key)) pressKey(e.key);
  else if (e.key === 'Enter') pressKey('OK');
  else if (e.key === 'Backspace') pressKey('⌫');
  else if (e.key === 'x' || e.key === '*') pressKey('X');
  else if (e.key === 'Delete') voidLine();
  else if (e.key === 'ArrowUp') { chk.sel = Math.max(0, (chk.sel < 0 ? register.lines.length : chk.sel) - 1); renderPos(); }
  else if (e.key === 'ArrowDown') { chk.sel = Math.min(register.lines.length - 1, chk.sel + 1); renderPos(); }
}
function custInfo() {
  const c = line[0];
  const onBelt = c ? beltItems.filter((b) => b.owner === c && b.state === 'belt').length : 0;
  return c ? `${c.name} · ${onBelt} auf dem Band · ${Math.max(0, line.length - 1)} warten` : `Kein Kunde · Warteschlange ${line.length}`;
}
function renderPos() {
  const t = register.totals();
  $('posTitle').textContent = `Kasse ${settings.registerNo}`;
  $('posInfo').textContent = `${settings.cashier} · ${clockStr()} · Bon ${register.receiptNo}`;
  $('lines').innerHTML = register.lines.map((l, i) => `<tr data-i="${i}" class="${i === chk.sel ? 'sel' : ''}"><td>${l.name}${l.weight != null ? `<br><small>${l.weight.toFixed(3).replace('.', ',')} kg × ${euro(l.unit)}/kg</small>` : l.qty > 1 ? `<br><small>${l.qty} × ${euro(l.unit)}</small>` : ''}${l.pfand ? `<br><small>+ Pfand ${euro(l.pfand)}</small>` : ''}</td><td class="r">${euro(l.amount + l.pfand)} ${l.vat}</td></tr>`).join('')
    + (t.discount ? `<tr><td>Rabatt ${register.discountPct} %</td><td class="r">${euro(-t.discount)}</td></tr>` : '');
  $('sum').textContent = euro(t.total);
  $('custInfo').textContent = custInfo();
  let inp = chk.input;
  if (chk.mode === 'cash' || chk.mode === 'terminal') inp = euro(parseInt(inp || '0', 10));
  if (chk.mode === 'change') inp = euro(chk.entered);
  $('disp').textContent = `${chk.msg}\n${chk.mode === 'terminal' ? 'TERMINAL: ' : chk.mode === 'cash' || chk.mode === 'change' ? 'GEGEBEN: ' : chk.qty > 1 ? `${chk.qty} × ` : '> '}${inp}`;
  $('drawer').style.display = chk.mode === 'change' ? 'block' : 'none';
  $('keys').style.display = chk.mode === 'change' ? 'none' : 'grid';
  if (chk.mode === 'change') { $('handed').textContent = euro(chk.handed); $('due').textContent = euro(chk.entered - t.total); }
  updateScreens();
}
function updateScreens() {
  const C = C0();
  const t = register.totals();
  {
    const g = C.screen.image.getContext('2d'), w = 512, h = 384;
    g.fillStyle = '#0f172a'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1e3a5f'; g.fillRect(0, 0, w, 40);
    g.fillStyle = '#fff'; g.font = 'bold 20px system-ui'; g.textAlign = 'left'; g.fillText(`Kasse ${settings.registerNo} · ${settings.cashier}`, 12, 27);
    g.font = '18px system-ui';
    register.lines.slice(-9).forEach((l, i) => { g.fillStyle = '#e2e8f0'; g.textAlign = 'left'; g.fillText(l.name.slice(0, 28), 12, 72 + i * 28); g.textAlign = 'right'; g.fillText(euro(l.amount + l.pfand), w - 12, 72 + i * 28); });
    g.fillStyle = '#22c55e'; g.font = 'bold 40px system-ui'; g.textAlign = 'right'; g.fillText(euro(t.total), w - 12, h - 18);
    C.screen.needsUpdate = true;
  }
  {
    const g = C.custDisplay.image.getContext('2d');
    g.fillStyle = '#04160b'; g.fillRect(0, 0, 256, 128);
    g.fillStyle = '#4ade80'; g.font = 'bold 22px monospace'; g.textAlign = 'left';
    const last = register.lines[register.lines.length - 1];
    g.fillText((last ? last.name : 'Willkommen').slice(0, 17), 10, 44);
    g.textAlign = 'right'; g.font = 'bold 36px monospace'; g.fillText(euro(t.total).replace(' €', ''), 246, 104);
    C.custDisplay.needsUpdate = true;
  }
}
{
  for (const k of ['7', '8', '9', 'X', 'C', '4', '5', '6', '00', '⌫', '1', '2', '3', 'PLU', 'OK', '0', '5 €', '10 €', '20 €', '50 €']) {
    const b = document.createElement('button');
    b.textContent = k;
    if (k === 'OK') b.style.background = '#15803d'; if (k === 'C') b.style.background = '#b91c1c'; if (k === 'PLU') b.style.background = '#1d4ed8';
    b.onclick = () => pressKey(k.replace(' ', ''));
    $('keys').append(b);
  }
  for (const p of PRODUCTS.filter((x) => !hasBarcode(x))) {
    const b = document.createElement('button');
    b.innerHTML = `<b>${p.plu}</b> ${p.name.split(' ')[0]}`;
    b.onclick = () => { enterPlu(p.plu, chk.qty); chk.qty = 1; chk.input = ''; };
    $('plu').append(b);
  }
  for (const c of [5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1]) {
    const b = document.createElement('button');
    b.className = c >= 500 ? 'note' : c >= 10 ? 'coin' : 'cu';
    b.textContent = c >= 100 ? `${c / 100} €` : `${c} ct`;
    b.onclick = () => { chk.handed += c; beep(c >= 500 ? 300 : 2400, 0.04, 'triangle', 0.04); renderPos(); };
    $('money').append(b);
  }
  $('handReset').onclick = () => { chk.handed = 0; renderPos(); };
  $('handGive').onclick = giveChange;
  $('total').onclick = pressTotal;
  $('payCash').onclick = () => pay('bar');
  $('payCard').onclick = () => pay('karte');
  $('voidLine').onclick = voidLine;
  $('voidAll').onclick = voidAll;
  $('lines').onclick = (e) => { const tr = e.target.closest('tr[data-i]'); if (tr) { chk.sel = +tr.dataset.i; renderPos(); } };
  $('discount').onclick = () => {
    if (!settings.allowDiscount) { chk.msg = 'Rabatt in den Einstellungen gesperrt'; renderPos(); return; }
    const p = parseInt(chk.input || '0', 10);
    if (p < 0 || p > settings.maxDiscount) { chk.msg = `Rabatt max. ${settings.maxDiscount} %`; renderPos(); return; }
    register.discountPct = p; chk.input = ''; chk.msg = p ? `Rabatt ${p} %` : 'Erst Prozent tippen, dann Rabatt';
    renderPos();
  };
  $('zrep').onclick = () => {
    if (register.lines.length) { chk.msg = 'Erst den offenen Bon abschließen'; renderPos(); return; }
    $('receipt').textContent = `${register.zReport()}\nInventurdifferenz (nicht gescannt): ${euro(game.shrink)}`; $('receipt').style.display = 'block';
    game.shrink = 0;
    chk.msg = 'Z-Bericht gedruckt'; renderPos();
  };
}

// ---------------------------------------------------------------- Einstellungen & Bestellung
let setTab = 'kasse';
function toggleSettings(force, tab) {
  if (mode === 'checkout' || !W) return;
  const open = force ?? mode !== 'settings';
  if (tab) setTab = tab;
  if (open) { mode = 'settings'; document.exitPointerLock?.(); $('set').style.display = 'block'; renderSettings(); } else { mode = 'walk'; $('set').style.display = 'none'; }
}
function stockSummary(pid) {
  const shelf = W.displays.filter((d) => d.pid === pid).reduce((a, d) => a + d.count, 0);
  const store = W.spots.flatMap((s) => s.boxes).concat(looseBoxes).filter((b) => b.pid === pid).reduce((a, b) => a + b.count, 0);
  return { shelf, store };
}
const KIND = { regal: 'Regal', kuehl: 'Kühlregal', back: 'Backstation', kiste: 'Obstkiste' };
function renderSettings() {
  const tabs = [['kasse', 'Kasse'], ['artikel', 'Artikel & Preise'], ['regale', 'Regale'], ['order', 'Bestellen'], ['lizenzen', 'Lizenzen'], ['markt', 'Markt & Grafik']];
  let h = `<div style="display:flex;justify-content:space-between;align-items:center"><h2 style="margin:4px 0">Einstellungen</h2><button class="sec" data-close>Schließen (Tab)</button></div>`;
  h += `<div style="display:flex;gap:6px;margin:10px 0 14px;flex-wrap:wrap">${tabs.map(([k, n]) => `<button data-tab="${k}" class="${k === setTab ? '' : 'sec'}">${n}</button>`).join('')}</div>`;
  const inp = (key, type = 'text', extra = '') => `<input data-set="${key}" type="${type}" value="${String(settings[key]).replace(/"/g, '&quot;')}" ${extra}>`;
  const box2 = (key) => `<input data-set="${key}" type="checkbox" ${settings[key] ? 'checked' : ''}>`;
  if (setTab === 'kasse') {
    h += `<div class="grid">
      <label>Kassennummer ${inp('registerNo', 'number', 'min=1 max=99 style="width:80px"')}</label>
      <label>Bediener ${inp('cashier')}</label>
      <label>MwSt. A (regulär) % ${inp('vatA', 'number', 'min=0 max=30 step=0.5 style="width:80px"')}</label>
      <label>MwSt. B (ermäßigt) % ${inp('vatB', 'number', 'min=0 max=30 step=0.5 style="width:80px"')}</label>
      <label>Scanner-Piepton ${box2('scannerBeep')}</label>
      <label>Rabatte erlaubt ${box2('allowDiscount')}</label>
      <label>Max. Rabatt % ${inp('maxDiscount', 'number', 'min=0 max=100 style="width:80px"')}</label>
      <label>Karte abgelehnt (%) ${inp('cardDeclineRate', 'number', 'min=0 max=100 style="width:80px"')}</label>
      <label>Bon-Kopf: Marktname ${inp('storeName')}</label>
      <label>Bon-Kopf: Adresse ${inp('storeAddress')}</label>
      <label>Bon-Fuß ${inp('receiptFooter')}</label></div>
      <p style="font-size:13px;color:#475569">Kasse per Tastatur: Ziffern, <kbd>Enter</kbd> = OK/PLU/Summe, <kbd>X</kbd> = Menge, <kbd>Entf</kbd> = Storno, <kbd>↑</kbd><kbd>↓</kbd> Zeile wählen. Die TSE-Angabe auf dem Bon ist simuliert.</p>`;
  } else if (setTab === 'artikel') {
    h += `<table><tr><th>PLU</th><th>Artikel</th><th>VK €</th><th>EK €</th><th>Marge</th><th>MwSt</th><th>Pfand €</th><th>Regal</th><th>Lager</th></tr>`;
    for (const p of PRODUCTS) {
      const s = stockSummary(p.id);
      const margin = p.price ? Math.round(((p.price - p.cost) / p.price) * 100) : 0;
      h += `<tr><td>${p.plu}</td><td>${p.name}${p.perKg ? ' <small>(je kg)</small>' : ''}</td>
        <td><input data-prod="${p.id}" data-f="price" type="number" step="0.01" min="0" value="${(p.price / 100).toFixed(2)}" style="width:86px"></td>
        <td><input data-prod="${p.id}" data-f="cost" type="number" step="0.01" min="0" value="${(p.cost / 100).toFixed(2)}" style="width:86px"></td>
        <td style="color:${margin < 15 ? '#b91c1c' : '#15803d'}">${margin} %</td>
        <td><select data-prod="${p.id}" data-f="vat"><option value="A" ${p.vat === 'A' ? 'selected' : ''}>A ${settings.vatA} %</option><option value="B" ${p.vat === 'B' ? 'selected' : ''}>B ${settings.vatB} %</option></select></td>
        <td><input data-prod="${p.id}" data-f="pfand" type="number" step="0.01" min="0" value="${(p.pfand / 100).toFixed(2)}" style="width:76px"></td>
        <td>${s.shelf}</td><td>${s.store}</td></tr>`;
    }
    h += '</table>';
  } else if (setTab === 'regale') {
    h += `<table><tr><th>Nr.</th><th>Platz</th><th>Artikel</th><th>Bestand</th></tr>`;
    W.displays.forEach((d, i) => {
      h += `<tr><td>${i + 1}</td><td>${KIND[d.kind]}</td><td><select data-disp="${i}"><option value="" ${d.pid ? '' : 'selected'}>– leer –</option>${PRODUCTS.filter((p) => licensed(p.id) || p.id === d.pid).map((p) => `<option value="${p.id}" ${p.id === d.pid ? 'selected' : ''}>${p.name}</option>`).join('')}</select></td><td>${d.count}/${d.capacity}</td></tr>`;
    });
    h += '</table><p style="font-size:13px;color:#475569">Beim Umbelegen kommt vorhandene Ware als Karton zurück ins Lager.</p>';
  } else if (setTab === 'order') {
    h += `<p>Kontostand: <b>${euro(game.money)}</b> · Lieferung nach ca. 15 Sekunden ins Lager (hinten rechts, Tür „LAGER“).</p><table><tr><th>Artikel</th><th>Regal</th><th>Lager</th><th>Karton</th><th>EK je Karton</th><th></th></tr>`;
    for (const p of PRODUCTS.filter((x) => licensed(x.id))) {
      const s = stockSummary(p.id);
      h += `<tr><td>${p.name}</td><td>${s.shelf}</td><td>${s.store}</td><td>${p.box} Stk</td><td>${euro(p.cost * p.box)}</td><td><button data-order="${p.id}">Bestellen</button></td></tr>`;
    }
    h += `</table>${game.orderQueue.length ? `<p>Unterwegs: ${game.orderQueue.map((o) => productById(o.pid).name).join(', ')}</p>` : ''}`;
  } else if (setTab === 'lizenzen') {
    const next = LEVEL_XP[game.level];
    h += `<p>Ladenlevel <b>${game.level}</b> · Erfahrung ${game.xp}${next ? ` / ${next}` : ''} (jeder bediente Kunde bringt Erfahrung) · Konto <b>${euro(game.money)}</b></p><table><tr><th>Lizenz</th><th>Artikel</th><th>ab Level</th><th>Preis</th><th></th></tr>`;
    for (const l of LICENSES) {
      const have = game.licenses.has(l.id);
      h += `<tr><td>${l.name}</td><td>${l.products.map((id) => productById(id).name.split(' ')[0]).join(', ')}</td><td>${l.level}</td><td>${l.price ? euro(l.price) : '–'}</td><td>${have ? '✔ aktiv' : game.level < l.level ? 'gesperrt' : `<button data-lic="${l.id}">Kaufen</button>`}</td></tr>`;
    }
    h += '</table><p style="font-size:13px;color:#475569">Kunden fragen nur nach Artikeln, für die du eine Lizenz hast. Fehlt die Ware im Regal, sinkt die Bewertung.</p>';
  } else if (setTab === 'markt') {
    h += `<div class="grid">
      <label>Markt geöffnet ${box2('storeOpen')}</label>
      <label>Sekunden zwischen Kunden ${inp('customerInterval', 'number', 'min=4 max=120 style="width:80px"')}</label>
      <label>Max. Kunden gleichzeitig ${inp('maxCustomers', 'number', 'min=1 max=20 style="width:80px"')}</label>
      <label>Grafikqualität <select data-set="quality">${['hoch', 'mittel', 'niedrig'].map((q) => `<option ${settings.quality === q ? 'selected' : ''}>${q}</option>`).join('')}</select></label></div>
      <p>Bediente Kunden: ${game.served} · Grafikänderungen wirken nach dem Neuladen.</p>
      <button class="red" data-reset="">Einstellungen zurücksetzen</button>`;
  }
  $('set').innerHTML = h;
}
$('set').addEventListener('click', (e) => {
  const t = e.target;
  if (t.dataset.close !== undefined) toggleSettings(false);
  else if (t.dataset.tab) { setTab = t.dataset.tab; renderSettings(); }
  else if (t.dataset.lic) {
    const l = LICENSES.find((x) => x.id === t.dataset.lic);
    if (game.money < l.price) { toast('Nicht genug Geld für die Lizenz.'); return; }
    game.money -= l.price; game.licenses.add(l.id); chime();
    toast(`Lizenz „${l.name}“ gekauft – jetzt unter „Bestellen“ verfügbar.`); renderSettings();
  } else if (t.dataset.order) {
    const p = productById(t.dataset.order), cost = p.cost * p.box;
    if (game.money < cost) { toast('Nicht genug Geld auf dem Konto.'); return; }
    game.money -= cost; game.orderQueue.push({ pid: p.id, eta: 15 });
    toast(`Bestellt: ${p.name} (${euro(cost)})`); renderSettings();
  } else if (t.dataset.reset !== undefined) {
    if (t.dataset.reset !== 'sure') { t.dataset.reset = 'sure'; t.textContent = 'Wirklich? Nochmal klicken'; } else { try { localStorage.removeItem(SAVE_KEY); } catch { /* */ } location.reload(); }
  }
});
$('set').addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.set) {
    const k = t.dataset.set;
    settings[k] = t.type === 'checkbox' ? t.checked : t.type === 'number' ? Number(t.value) : t.value;
    if (k === 'vatA' || k === 'vatB') renderSettings();
  } else if (t.dataset.prod) {
    const p = productById(t.dataset.prod), f = t.dataset.f;
    p[f] = f === 'vat' ? t.value : Math.max(0, Math.round(Number(t.value) * 100));
    for (const d of W.displays) if (d.pid === p.id) drawTag(d);
    renderSettings();
  } else if (t.dataset.disp) {
    const d = W.displays[+t.dataset.disp];
    if (d.count) { if (stockBox(d.pid, d.count)) toast(`${d.count} × ${productById(d.pid).name} als Karton ins Lager.`); else toast('Lager voll – Ware verloren.'); }
    d.pid = t.value || null; d.count = 0; layoutDisplay(d); renderSettings();
  }
  save();
});

// ---------------------------------------------------------------- Spielschleife
$('go').onclick = () => { $('start').style.display = 'none'; started = true; canvas.requestPointerLock?.(); beep(1000, 0.01, 'sine', 0.001); };
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && started && mode === 'walk') { $('hint').style.display = 'block'; $('hint').textContent = 'Klicken, um weiterzuspielen'; }
});
const clock = new THREE.Clock();
let hudT = 0, infoT = 0;
function tick() {
  requestAnimationFrame(tick);
  const rawDt = clock.getDelta();
  const dt = Math.min(0.05, rawDt);
  if (started) {
    const night = !isOpenHour() && !customers.length;
    game.minutes += dt * (night ? 30 : 1);
    if (!isOpenHour() && !customers.length && game.minutes % 1440 >= 20 * 60 && !game.dayShown && mode === 'walk') showDayEnd();
    if (Math.floor(game.minutes / 1440) + 1 > game.day) { game.day = Math.floor(game.minutes / 1440) + 1; toast(`Tag ${game.day} beginnt.`); }
    game.spawnTimer -= dt;
    if (game.spawnTimer <= 0) {
      game.spawnTimer = settings.customerInterval * (1.35 - game.rating / 10) * (0.6 + Math.random() * 0.8);
      if (settings.storeOpen && isOpenHour() && customers.length < settings.maxCustomers) spawnCustomer();
    }
    for (const o of game.orderQueue) o.eta -= dt;
    for (const o of game.orderQueue.filter((x) => x.eta <= 0)) {
      const p = productById(o.pid);
      if (stockBox(o.pid, p.box)) toast(`Lieferung im Lager: ${p.name}`); else { toast('Lager voll – Lieferung zurück.'); game.money += p.cost * p.box; }
    }
    game.orderQueue = game.orderQueue.filter((x) => x.eta > 0);
  }
  const all = agents();
  playerAgent.root.position = player.pos;
  all.push(playerAgent);
  for (const c of customers.slice()) updateCustomer(c, dt, all);
  for (const p of pedestrians.slice()) updatePedestrian(p, dt, all);
  traffic.update(dt, [player.pos, ...pedestrians.filter((p) => p.state === 'cross').map((p) => p.root.position)]);
  const ph = traffic.light.phase;
  for (const L of W.trafficLights) {
    L.lights[0].material.emissiveIntensity = ph === 'rot' || ph === 'rotgelb' ? 3 : 0;
    L.lights[1].material.emissiveIntensity = ph === 'gelb' || ph === 'rotgelb' ? 3 : 0;
    L.lights[2].material.emissiveIntensity = ph === 'gruen' ? 3 : 0;
    L.ped[0].material.emissiveIntensity = ph === 'rot' ? 0 : 2.5;
    L.ped[1].material.emissiveIntensity = ph === 'rot' ? 2.5 : 0;
  }
  updatePlayer(dt);
  updateBelt(dt);
  updateBubbles(dt);
  if (mode === 'walk' && started) {
    if (build.active) updateGhost();
    target = findTarget();
    if (keys.KeyE && target?.kind === 'display') { eHeld += dt; if (eHeld > 0.3) { eHeld -= 0.09; interact(true); } }
    const h = hintFor(target);
    if (document.pointerLockElement === canvas) { $('hint').style.display = h ? 'block' : 'none'; $('hint').textContent = h; }
  }
  hudT -= dt; if (hudT <= 0) { updateHud(); hudT = 0.25; }
  infoT -= dt; if (infoT <= 0 && mode === 'checkout') { $('custInfo').textContent = custInfo(); infoT = 0.4; }
  governor(rawDt);
  if (perf.level >= 1) renderer.render(scene, camera); else composer.render();
}

// ---------------------------------------------------------------- Automatische Leistungsanpassung
// Läuft das Spiel zu langsam, wird die Grafik schrittweise reduziert (ohne Neuladen).
const perf = { level: 0, frames: 0, time: 0, cooldown: 1.5 };
function applyPerf() {
  const L = perf.level;
  const scale = [Math.min(devicePixelRatio, settings.quality === 'hoch' ? 1.5 : 1), 0.85, 0.7, 0.55, 0.42][L];
  renderer.setPixelRatio(scale);
  renderer.setSize(innerWidth, innerHeight);
  if (L >= 2 && sun.castShadow) { sun.castShadow = false; renderer.shadowMap.enabled = false; scene.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; }); }
  if (L >= 3) { scene.traverse((o) => { if (o.isPointLight || o.isRectAreaLight) o.visible = false; }); scene.children.find((o) => o.isHemisphereLight).intensity = 1.6; camera.far = 140; camera.updateProjectionMatrix(); }
  $('fps').textContent = `Grafikstufe ${['voll', 'ohne Effekte', 'ohne Schatten', 'sparsam', 'minimal'][L]}`;
}
function governor(dt) {
  perf.frames++; perf.time += dt; perf.cooldown -= dt;
  if (dt > 0.25) perf.spikes = (perf.spikes || 0) + 1;
  const slow = perf.spikes >= 3 || (perf.time > 2 && perf.frames / perf.time < 25);
  if (perf.time > 2 || perf.spikes >= 3) {
    perf.spikes = 0;
    if (slow && perf.cooldown <= 0 && perf.level < 4) { perf.level++; perf.cooldown = 1.5; applyPerf(); toast('Grafik automatisch reduziert, damit es flüssig läuft.'); }
    perf.frames = 0; perf.time = 0;
  }
}

// Tagesabschluss
function showDayEnd() {
  game.dayShown = true;
  document.exitPointerLock?.();
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.55);z-index:50;font:16px system-ui';
  el.innerHTML = `<div style="background:#fff;color:#111;padding:24px 28px;border-radius:12px;min-width:300px">
    <h2 style="margin:0 0 10px">Feierabend – Tag ${game.day}</h2>
    <p>Umsatz: <b>${euro(game.dayRevenue || 0)}</b><br>Kunden bedient: <b>${game.dayCustomers || 0}</b><br>Bewertung: ${game.rating.toFixed(1)} ★<br>Ladenlevel ${game.level} (${game.xp} EP)<br>Kontostand: <b>${euro(game.money)}</b></p>
    <button id="nextDay" style="padding:10px 16px;font-size:16px;border:0;border-radius:8px;background:#15803d;color:#fff;cursor:pointer">Nächster Tag</button></div>`;
  document.body.append(el);
  el.querySelector('#nextDay').onclick = () => {
    el.remove();
    game.minutes = (Math.floor(game.minutes / 1440) + 1) * 1440 + 7 * 60 + 55;
    game.dayRevenue = 0; game.dayCustomers = 0; game.dayShown = false;
    canvas.requestPointerLock?.();
  };
}

// Für automatische Tests
window.__game = { build, toggleBuild, selectFixture, placeFixture, updateGhost, renderer, game, player, customers, pedestrians, line, beltItems, register, settings, chk, spawnCustomer, enterCheckout, leaveCheckout, pressTotal, startCash, startCard, giveChange, enterPlu, onScannerPass, dragTo, release, get W() { return W; }, get traffic() { return traffic; }, camera, scene, get started() { return started; }, set started(v) { started = v; } };
