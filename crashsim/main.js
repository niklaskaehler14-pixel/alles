import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildCar, step, makeOBB, applyDriver, skinWeights, roofHeight, CAR } from './softbody.js';

// ---------- Renderer & Szene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xc9d6e2, 180, 1100);
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 6000);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;

const sky = new Sky();
sky.scale.setScalar(5000);
const sun = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(62), THREE.MathUtils.degToRad(140));
const su = sky.material.uniforms;
su.turbidity.value = 5; su.rayleigh.value = 1.4; su.mieCoefficient.value = 0.004; su.mieDirectionalG.value = 0.8;
su.sunPosition.value.copy(sun);
scene.add(sky);

scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x4a4136, 0.55));
const sunLight = new THREE.DirectionalLight(0xfff1dc, 2.6);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
Object.assign(sunLight.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 300 });
sunLight.shadow.bias = -0.0004;
sunLight.shadow.normalBias = 0.03;
scene.add(sunLight, sunLight.target);

// ---------- Prozedurale Texturen ----------
function canvasTex(size, draw, repeat) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  t.anisotropy = renderer.capabilities.getMaxAnisotropy(); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function noise(g, s, base, spread, n) {
  g.fillStyle = base; g.fillRect(0, 0, s, s);
  for (let i = 0; i < n; i++) {
    const l = Math.random() * spread - spread / 2, c = l > 0 ? 255 : 0;
    g.fillStyle = `rgba(${c},${c},${c},${Math.abs(l)})`;
    g.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}
const asphaltTex = canvasTex(1024, (g, s) => {
  noise(g, s, '#3b3e42', 0.22, 90000);
  g.strokeStyle = 'rgba(240,240,235,.8)'; g.lineWidth = 6;
  g.strokeRect(3, 3, s - 6, s - 6); // Rasterlinien wie auf einem Testgelände
  g.strokeStyle = 'rgba(255,200,40,.7)'; g.lineWidth = 3; g.setLineDash([40, 30]);
  g.beginPath(); g.moveTo(s / 2, 0); g.lineTo(s / 2, s); g.stroke();
}, 40);
const grassTex = canvasTex(512, (g, s) => {
  noise(g, s, '#56703a', 0.3, 60000);
  for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(${90 + Math.random() * 40},${120 + Math.random() * 50},50,.5)`; g.fillRect(Math.random() * s, Math.random() * s, 1, 3); }
}, 300);
const concreteTex = canvasTex(512, (g, s) => { noise(g, s, '#a7a39b', 0.25, 50000); g.strokeStyle = 'rgba(0,0,0,.25)'; g.strokeRect(0, 0, s, s); }, 1);

const PAD = 320; // Asphaltfläche ±PAD
const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 }));
ground.rotation.x = -Math.PI / 2; ground.position.y = -0.05; ground.receiveShadow = true; scene.add(ground);
const pad = new THREE.Mesh(new THREE.PlaneGeometry(PAD * 2, PAD * 2), new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.88 }));
pad.rotation.x = -Math.PI / 2; pad.position.y = 0; pad.receiveShadow = true; scene.add(pad);

// ---------- Statische Welt (Kollisionsboxen + Meshes) ----------
const world = { groundY: 0, obbs: [], groundMu: (x, z) => (Math.abs(x) < PAD && Math.abs(z) < PAD ? 1.0 : 0.65) };
const concreteMat = new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.92 });
function addBox(w, h, d, pos, rot = new THREE.Euler(), mat = concreteMat, mu = 0.7) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.copy(pos); mesh.rotation.copy(rot); mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh); mesh.updateMatrixWorld();
  const e = mesh.matrixWorld.elements;
  const axes = [[e[0], e[1], e[2]], [e[4], e[5], e[6]], [e[8], e[9], e[10]]];
  world.obbs.push(makeOBB([pos.x, pos.y, pos.z], axes, [w / 2, h / 2, d / 2], mu));
  return mesh;
}
// Crashwand mit Warnstreifen
const wallMat = new THREE.MeshStandardMaterial({
  map: canvasTex(512, (g, s) => { noise(g, s, '#d9d6cf', 0.2, 30000); for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#f2c230' : '#222'; g.fillRect((i * s) / 8, s * 0.75, s / 8, s * 0.25); } }, 1),
  roughness: 0.85,
});
addBox(24, 4, 3, new THREE.Vector3(0, 2, 150), undefined, wallMat, 0.6);
// Rampen
function ramp(x, z, len, ang, width = 9) {
  const t = 2, a = THREE.MathUtils.degToRad(ang);
  const cy = (len / 2) * Math.sin(a) - (t / 2) * Math.cos(a);
  addBox(width, t, len, new THREE.Vector3(x, cy, z), new THREE.Euler(-a, 0, 0), concreteMat, 0.9);
}
ramp(-70, 60, 22, 14); ramp(-70, 140, 26, 8); ramp(90, -60, 16, 18, 7);
// Pfähle und Betonblöcke
const poleMat = new THREE.MeshStandardMaterial({ color: 0x8c8f93, metalness: 0.8, roughness: 0.35 });
for (let i = 0; i < 6; i++) addBox(0.5, 4, 0.5, new THREE.Vector3(60, 2, 40 + i * 14), undefined, poleMat, 0.5);
for (let i = 0; i < 12; i++) addBox(2, 1, 1, new THREE.Vector3(-20 + (i % 4) * 2.1, 0.5 + Math.floor(i / 4), -60), undefined, concreteMat);
// Leitplanken um die Asphaltfläche
const railMat = new THREE.MeshStandardMaterial({ color: 0xb8bcc0, metalness: 0.9, roughness: 0.3 });
for (const s of [-1, 1]) {
  addBox(PAD * 2, 0.8, 0.4, new THREE.Vector3(0, 0.6, s * PAD), undefined, railMat, 0.4);
  addBox(0.4, 0.8, PAD * 2, new THREE.Vector3(s * PAD, 0.6, 0), undefined, railMat, 0.4);
}
// Hallen (Deko, aber auch kollidierbar)
const hallMat = new THREE.MeshStandardMaterial({ color: 0x6f7c88, roughness: 0.6, metalness: 0.4 });
for (const [x, z, w, d] of [[-200, -200, 60, 40], [-120, -230, 40, 30], [200, -210, 70, 35]]) addBox(w, 14, d, new THREE.Vector3(x, 7, z), undefined, hallMat);
// Wald außerhalb der Fläche
{
  const n = 900;
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.35, 3, 6), new THREE.MeshStandardMaterial({ color: 0x4a3626 }), n);
  const crown = new THREE.InstancedMesh(new THREE.ConeGeometry(2.4, 7, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), n);
  crown.castShadow = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), col = new THREE.Color();
  for (let i = 0; i < n; i++) {
    let x, z;
    do { x = (Math.random() - 0.5) * 1800; z = (Math.random() - 0.5) * 1800; } while (Math.abs(x) < PAD + 20 && Math.abs(z) < PAD + 20);
    const s = 0.7 + Math.random() * 0.8; sc.set(s, s, s);
    m.compose(p.set(x, 1.5 * s, z), q, sc); trunk.setMatrixAt(i, m);
    m.compose(p.set(x, 6.5 * s, z), q, sc); crown.setMatrixAt(i, m);
    crown.setColorAt(i, col.setHSL(0.27 + Math.random() * 0.06, 0.4, 0.2 + Math.random() * 0.1));
  }
  scene.add(trunk, crown);
}

// ---------- Fahrzeug-Optik ----------
const PAINTS = [0xc2161b, 0x1e5bd6, 0xf2f2ee, 0x1a1c1f, 0xf0a020, 0x2e8b57];
let playerPaint = PAINTS[0];

function carShape(xn, yn, zn) {
  const Z = zn * CAR.halfL;
  const Y = CAR.yb + ((yn + 1) / 2) * (roofHeight(Z) - CAR.yb);
  let X = xn * CAR.halfW;
  if (Y > 1.0) X *= 1 - 0.2 * Math.min(1, (Y - 1.0) / 0.42);
  const az = Math.abs(Z);
  if (az > 1.95) X *= 1 - 0.18 * ((az - 1.95) / 0.25) ** 2;
  if (Y < 0.5) X *= 0.97;
  return [X, Y, Z];
}

const tireG = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 28); tireG.rotateZ(Math.PI / 2);
const rimG = new THREE.CylinderGeometry(0.23, 0.23, 0.26, 12); rimG.rotateZ(Math.PI / 2);
const spokeG = new THREE.BoxGeometry(0.27, 0.06, 0.42);
const tireM = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 });
const rimM = new THREE.MeshStandardMaterial({ color: 0xc9ccd0, metalness: 1, roughness: 0.25 });
const lampG = new THREE.SphereGeometry(0.09, 12, 8);

class CarView {
  constructor(body, paint) {
    this.body = body;
    const geo = new THREE.BoxGeometry(2, 2, 2, 10, 8, 30);
    const pos = geo.attributes.position;
    const n = pos.count;
    this.skinI = new Int32Array(n * 8); this.skinW = new Float32Array(n * 8);
    const colors = new Float32Array(n * 3);
    const paintC = new THREE.Color(paint), glass = new THREE.Color(0x0c1016), dark = new THREE.Color(0x15171a);
    const lamp = new THREE.Color(0xfff6e0), tail = new THREE.Color(0xb00010), chrome = new THREE.Color(0x777b80);
    for (let v = 0; v < n; v++) {
      const [X, Y, Z] = carShape(pos.getX(v), pos.getY(v), pos.getZ(v));
      pos.setXYZ(v, X, Y, Z);
      const s = skinWeights(X, Y, Z);
      for (let k = 0; k < 8; k++) { this.skinI[v * 8 + k] = s.idx[k]; this.skinW[v * 8 + k] = s.wt[k]; }
      let c = paintC;
      if (Y > 1.03 && Y < roofHeight(Z) - 0.04 && Z > -1.55 && Z < 1.45) c = glass;
      if (Y < 0.56) c = dark;
      if (Z > 2.1 && Y > 0.66 && Y < 0.84 && Math.abs(X) > 0.42) c = lamp;
      if (Z > 2.1 && Y > 0.5 && Y < 0.62) c = chrome;
      if (Z < -2.1 && Y > 0.74 && Y < 0.92 && Math.abs(X) > 0.4) c = tail;
      colors[v * 3] = c.r; colors[v * 3 + 1] = c.g; colors[v * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.geo = geo;
    this.mat = new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.45, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06 });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    // Räder
    this.wheels = [];
    for (let w = 0; w < 4; w++) {
      const g = new THREE.Group(), spin = new THREE.Group();
      const t = new THREE.Mesh(tireG, tireM); t.castShadow = true;
      const s1 = new THREE.Mesh(spokeG, rimM), s2 = new THREE.Mesh(spokeG, rimM); s2.rotation.x = Math.PI / 2;
      spin.add(t, new THREE.Mesh(rimG, rimM), s1, s2);
      g.add(spin); scene.add(g);
      this.wheels.push({ g, spin, angle: 0 });
    }
    // Lichter folgen der verformten Karosserie
    this.lights = [];
    const mk = (X, Y, Z, col, inten) => {
      const m = new THREE.Mesh(lampG, new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: inten }));
      scene.add(m); this.lights.push({ m, s: skinWeights(X, Y, Z), base: inten });
    };
    mk(-0.62, 0.75, 2.2, 0xfff3d6, 3); mk(0.62, 0.75, 2.2, 0xfff3d6, 3);
    mk(-0.66, 0.83, -2.22, 0xff1020, 1.2); mk(0.66, 0.83, -2.22, 0xff1020, 1.2);
    this.mtx = new THREE.Matrix4();
  }
  point(idx, wt, out) {
    const x = this.body.x; let a = 0, b = 0, c = 0;
    for (let k = 0; k < 8; k++) { const i = idx[k] * 3, w = wt[k]; a += x[i] * w; b += x[i + 1] * w; c += x[i + 2] * w; }
    return out.set(a, b, c);
  }
  update(dt) {
    const body = this.body, x = body.x, pos = this.geo.attributes.position, arr = pos.array, I = this.skinI, W = this.skinW;
    for (let v = 0, n = pos.count; v < n; v++) {
      let a = 0, b = 0, c = 0;
      for (let k = 0; k < 8; k++) { const i = I[v * 8 + k] * 3, w = W[v * 8 + k]; a += x[i] * w; b += x[i + 1] * w; c += x[i + 2] * w; }
      arr[v * 3] = a; arr[v * 3 + 1] = b; arr[v * 3 + 2] = c;
    }
    pos.needsUpdate = true;
    this.geo.computeVertexNormals();
    // Je stärker beschädigt, desto stumpfer der Lack
    this.mat.clearcoatRoughness = 0.06 + body.damage() * 0.5;
    const B = body.basis;
    this.mtx.makeBasis(new THREE.Vector3(...B.r), new THREE.Vector3(...B.u), new THREE.Vector3(...B.f));
    const brake = body.ctrl.brake > 0;
    this.lights.forEach((l, i) => { this.point(l.s.idx, l.s.wt, l.m.position); if (i >= 2) l.m.material.emissiveIntensity = brake ? 6 : l.base; });
    for (let w = 0; w < 4; w++) {
      const wi = body.info.wheels[w], Wh = this.wheels[w];
      Wh.g.position.set(x[wi * 3], x[wi * 3 + 1], x[wi * 3 + 2]);
      Wh.g.quaternion.setFromRotationMatrix(this.mtx);
      if (w < 2) Wh.g.rotateY(-body.steerAngle);
      const d = body.wheelDir[w], o = wi * 3;
      const vf = body.v[o] * d[0] + body.v[o + 1] * d[1] + body.v[o + 2] * d[2];
      if (!(body.ctrl.handbrake && w >= 2)) Wh.angle += (vf / 0.34) * dt;
      Wh.spin.rotation.x = Wh.angle;
    }
  }
  dispose() {
    scene.remove(this.mesh); this.geo.dispose(); this.mat.dispose();
    for (const w of this.wheels) scene.remove(w.g);
    for (const l of this.lights) { scene.remove(l.m); l.m.material.dispose(); }
  }
}

// ---------- Reifenspuren ----------
const SKIDS = 3000;
const skidGeo = new THREE.BufferGeometry();
skidGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SKIDS * 18), 3));
const skidMesh = new THREE.Mesh(skidGeo, new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }));
skidMesh.frustumCulled = false; scene.add(skidMesh);
let skidI = 0;
const lastSkid = new Map();
function addSkid(key, px, pz, sx, sz) {
  const prev = lastSkid.get(key);
  lastSkid.set(key, [px, pz]);
  if (!prev || Math.hypot(prev[0] - px, prev[1] - pz) > 2) return;
  const a = skidGeo.attributes.position.array, o = (skidI % SKIDS) * 18, y = 0.03, h = 0.11;
  a.set([prev[0] - sx * h, y, prev[1] - sz * h, prev[0] + sx * h, y, prev[1] + sz * h, px + sx * h, y, pz + sz * h,
    prev[0] - sx * h, y, prev[1] - sz * h, px + sx * h, y, pz + sz * h, px - sx * h, y, pz - sz * h], o);
  skidI++; skidGeo.attributes.position.needsUpdate = true;
}

// ---------- Funken ----------
const SPARKS = 500;
const sparkGeo = new THREE.BufferGeometry();
sparkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3).fill(-100), 3));
const sparkV = new Float32Array(SPARKS * 3), sparkL = new Float32Array(SPARKS);
const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ color: 0xffb347, size: 0.12, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
sparks.frustumCulled = false; scene.add(sparks);
let sparkI = 0;
function emitSparks(px, py, pz, count) {
  const a = sparkGeo.attributes.position.array;
  for (let i = 0; i < count; i++) {
    const k = sparkI++ % SPARKS;
    a[k * 3] = px; a[k * 3 + 1] = py; a[k * 3 + 2] = pz;
    sparkV[k * 3] = (Math.random() - 0.5) * 8; sparkV[k * 3 + 1] = Math.random() * 5; sparkV[k * 3 + 2] = (Math.random() - 0.5) * 8;
    sparkL[k] = 0.3 + Math.random() * 0.5;
  }
}
function updateSparks(dt) {
  const a = sparkGeo.attributes.position.array;
  for (let k = 0; k < SPARKS; k++) {
    if (sparkL[k] <= 0) { a[k * 3 + 1] = -100; continue; }
    sparkL[k] -= dt; sparkV[k * 3 + 1] -= 9.81 * dt;
    a[k * 3] += sparkV[k * 3] * dt; a[k * 3 + 1] += sparkV[k * 3 + 1] * dt; a[k * 3 + 2] += sparkV[k * 3 + 2] * dt;
    if (a[k * 3 + 1] < 0.02) { a[k * 3 + 1] = 0.02; sparkV[k * 3 + 1] *= -0.3; }
  }
  sparkGeo.attributes.position.needsUpdate = true;
}

// ---------- Audio (synthetisch) ----------
let audio = null;
function initAudio() {
  if (audio) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  const ctx = new AC();
  const master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
  const osc = ctx.createOscillator(); osc.type = 'sawtooth';
  const osc2 = ctx.createOscillator(); osc2.type = 'square';
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600;
  const eg = ctx.createGain(); eg.gain.value = 0.05;
  osc.connect(lp); osc2.connect(lp); lp.connect(eg); eg.connect(master); osc.start(); osc2.start();
  const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const tireN = ctx.createBufferSource(); tireN.buffer = buf; tireN.loop = true;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 2;
  const tg = ctx.createGain(); tg.gain.value = 0; tireN.connect(bp); bp.connect(tg); tg.connect(master); tireN.start();
  audio = { ctx, osc, osc2, lp, eg, tg, buf, master, lastCrash: 0 };
}
function crashSound(strength) {
  if (!audio) return;
  const { ctx, buf, master } = audio;
  if (ctx.currentTime - audio.lastCrash < 0.08) return;
  audio.lastCrash = ctx.currentTime;
  const s = ctx.createBufferSource(); s.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400 + strength * 2500;
  const g = ctx.createGain();
  g.gain.setValueAtTime(Math.min(1, 0.15 + strength), ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25 + strength * 0.6);
  s.connect(f); f.connect(g); g.connect(master); s.start(); s.stop(ctx.currentTime + 1.2);
}

// ---------- Szenarien ----------
let bodies = [], views = [], player = null, scenario = 'free';
const SCEN = {
  free: () => [{ x: 0, z: 0, yaw: 0, player: true }, { x: 8, z: 30, yaw: 0, paint: 0x1e5bd6 }, { x: -8, z: 30, yaw: Math.PI, paint: 0xf2f2ee }],
  wall: () => [{ x: 0, z: 95, yaw: 0, player: true, vel: 80 }],
  ramp: () => [{ x: -70, z: 5, yaw: 0, player: true, vel: 95 }],
  cars: () => [{ x: 0, z: 0, yaw: 0, player: true, vel: 70 }, { x: 0.4, z: 35, yaw: 0, paint: 0x1e5bd6 }, { x: -0.3, z: 41, yaw: 0, paint: 0xf0a020 }],
  pole: () => [{ x: 52, z: 68, yaw: 0, player: true, vel: 50, side: true }],
};
const NAMES = { free: 'Freie Fahrt', wall: 'Crashtest: Wand mit 80 km/h', ramp: 'Rampensprung', cars: 'Auffahrunfall', pole: 'Seitlicher Pfahlaufprall' };

function loadScenario(name) {
  scenario = name;
  views.forEach((v) => v.dispose()); views = []; bodies = [];
  for (const s of SCEN[name]()) {
    const b = buildCar({ x: s.x, y: 0.02, z: s.z, yaw: s.yaw });
    if (s.vel) {
      const v = s.vel / 3.6;
      if (s.side) b.setVelocity(v, 0, 0); // rutscht quer gegen den Pfahl
      else b.setVelocity(Math.sin(s.yaw) * v, 0, Math.cos(s.yaw) * v);
    }
    bodies.push(b); views.push(new CarView(b, s.player ? playerPaint : s.paint));
    if (s.player) player = b;
  }
  lastSkid.clear();
  flash(NAMES[name]);
}

// ---------- Eingabe ----------
const keys = {};
let camMode = 0, camYaw = 0, camPitch = 0.22, camDist = 8, dragging = false;
let slow = 1, paused = false;
addEventListener('keydown', (e) => {
  keys[e.code] = true; initAudio();
  if (e.repeat) return;
  if (e.code === 'KeyR') loadScenario(scenario);
  if (e.code === 'KeyC') camMode = (camMode + 1) % 3;
  if (e.code === 'KeyT') { slow = slow === 1 ? 0.2 : 1; flash(slow < 1 ? 'Zeitlupe' : 'Echtzeit'); }
  if (e.code === 'KeyP') { paused = !paused; flash(paused ? 'Pause' : 'Weiter'); }
  const num = { Digit1: 'free', Digit2: 'wall', Digit3: 'ramp', Digit4: 'cars', Digit5: 'pole' }[e.code];
  if (num) loadScenario(num);
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
document.querySelectorAll('#scen button').forEach((b) => b.addEventListener('click', () => { initAudio(); loadScenario(b.dataset.s); b.blur(); }));

let msgT;
function flash(t) { const m = document.getElementById('msg'); m.textContent = t; m.style.opacity = 1; clearTimeout(msgT); msgT = setTimeout(() => (m.style.opacity = 0), 1800); }

renderer.domElement.addEventListener('pointerdown', () => (dragging = true));
addEventListener('pointerup', () => (dragging = false));
addEventListener('pointermove', (e) => { if (dragging) { camYaw -= e.movementX * 0.006; camPitch = THREE.MathUtils.clamp(camPitch + e.movementY * 0.004, -0.1, 1.3); } });
addEventListener('wheel', (e) => { camDist = THREE.MathUtils.clamp(camDist * (1 + Math.sign(e.deltaY) * 0.1), 4, 30); });

// ---------- Hauptschleife ----------
const DT = 1 / 1000;  // Physik mit 1000 Hz
let acc = 0;
const clock = new THREE.Clock();
const dmgEl = document.getElementById('dmg'), dmgTxt = document.getElementById('dmgTxt'), kmhEl = document.getElementById('kmh');
const camPos = new THREE.Vector3(0, 4, -10), camLook = new THREE.Vector3(), tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
const cockpit = skinWeights(-0.35, 1.25, 0.1);

function frame() {
  requestAnimationFrame(frame);
  const fdt = Math.min(clock.getDelta(), 0.05);
  if (!paused) {
    const input = { up: keys.KeyW || keys.ArrowUp, down: keys.KeyS || keys.ArrowDown, left: keys.KeyA || keys.ArrowLeft, right: keys.KeyD || keys.ArrowRight, handbrake: keys.Space };
    for (const b of bodies) applyDriver(b, b === player ? input : {}, fdt * slow);
    for (const b of bodies) { b.impact = 0; b.scrape = 0; b.slip.fill(0); }
    acc += fdt * slow;
    let n = 0;
    while (acc >= DT && n < 40) { step(bodies, world, DT); acc -= DT; n++; }
    if (n === 40) acc = 0;
    for (const v of views) v.update(fdt * slow);
    bodies.forEach((b, bi) => {
      if (b.impact > 0.05) { crashSound(Math.min(1, b.impact * 0.8)); emitSparks(b.basis.c[0], b.basis.c[1], b.basis.c[2], Math.min(40, b.impact * 40)); }
      if (b.scrape > 50 && Math.random() < 0.5) {
        let lo = 0; for (let i = 1; i < b.info.latticeCount; i++) if (b.x[i * 3 + 1] < b.x[lo * 3 + 1]) lo = i;
        emitSparks(b.x[lo * 3], b.x[lo * 3 + 1], b.x[lo * 3 + 2], 4);
      }
      for (let w = 0; w < 4; w++) {
        const wi = b.info.wheels[w], key = bi * 4 + w;
        if (b.slip[w] > 0.15 && b.x[wi * 3 + 1] < 0.42) addSkid(key, b.x[wi * 3], b.x[wi * 3 + 2], b.basis.r[0], b.basis.r[2]);
        else lastSkid.delete(key);
      }
    });
    updateSparks(fdt * slow);
  }
  // Kamera
  const B = player.basis, c = tmp.set(...B.c), f = tmp2.set(...B.f);
  const yaw = Math.atan2(f.x, f.z);
  if (camMode === 0) {
    const a = yaw + Math.PI + camYaw;
    const want = new THREE.Vector3(Math.sin(a) * Math.cos(camPitch), Math.sin(camPitch), Math.cos(a) * Math.cos(camPitch)).multiplyScalar(camDist).add(c);
    want.y = Math.max(want.y, 0.5);
    camPos.lerp(want, 1 - Math.exp(-fdt * 6));
    camLook.lerp(new THREE.Vector3(c.x, c.y + 0.6, c.z), 1 - Math.exp(-fdt * 12));
    camera.fov = 60 + Math.min(18, Math.abs(B.speed) * 0.35);
  } else if (camMode === 1) {
    views[bodies.indexOf(player)].point(cockpit.idx, cockpit.wt, camPos);
    camLook.copy(camPos).addScaledVector(f, 10); camera.fov = 75;
  } else {
    const a = camYaw + clock.elapsedTime * 0.15;
    camPos.set(c.x + Math.sin(a) * camDist * 1.6, c.y + 3 + camPitch * 6, c.z + Math.cos(a) * camDist * 1.6); camLook.copy(c); camera.fov = 50;
  }
  camera.updateProjectionMatrix();
  camera.position.copy(camPos); camera.lookAt(camLook);
  sunLight.target.position.copy(c); sunLight.position.copy(c).addScaledVector(sun, 120);
  // HUD & Motorsound
  const kmh = Math.abs(B.speed) * 3.6;
  kmhEl.textContent = kmh.toFixed(0);
  const d = player.damage() * 100;
  dmgEl.style.width = d.toFixed(0) + '%'; dmgTxt.textContent = `Schaden ${d.toFixed(0)} %`;
  if (audio) {
    const gear = (kmh % 55) / 55, rpm = 0.25 + gear * 0.75 * (0.6 + 0.4 * Math.min(1, kmh / 60));
    const t = audio.ctx.currentTime, thr = Math.abs(player.ctrl.throttle);
    audio.osc.frequency.setTargetAtTime(40 + rpm * 160, t, 0.05); audio.osc2.frequency.setTargetAtTime(20 + rpm * 80, t, 0.05);
    audio.lp.frequency.setTargetAtTime(300 + thr * 900 + rpm * 600, t, 0.05);
    audio.eg.gain.setTargetAtTime(paused ? 0 : 0.04 + thr * 0.05, t, 0.1);
    audio.tg.gain.setTargetAtTime(paused ? 0 : Math.min(0.25, Math.max(...player.slip) * 0.6), t, 0.05);
  }
  renderer.render(scene, camera);
}

addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

// ---------- Startbildschirm ----------
const colorsEl = document.getElementById('colors');
PAINTS.forEach((p, i) => {
  const el = document.createElement('i'); el.style.background = '#' + p.toString(16).padStart(6, '0');
  if (!i) el.classList.add('sel');
  el.onclick = () => { playerPaint = p; colorsEl.querySelectorAll('i').forEach((x) => x.classList.remove('sel')); el.classList.add('sel'); };
  colorsEl.appendChild(el);
});
document.getElementById('go').onclick = () => { initAudio(); document.getElementById('start').remove(); loadScenario('free'); };
loadScenario('free');
frame();
// Test-Hilfe: Physik ohne Rendern vorspulen
window.__game = {
  get player() { return player; }, loadScenario, keys, setCam(m, yaw = 0) { camMode = m; camYaw = yaw; },
  simulate(sec, input = {}) { for (let i = 0; i < sec * 1000; i++) { if (i % 16 === 0) for (const b of bodies) applyDriver(b, b === player ? input : {}, 0.016); step(bodies, world, DT); } },
};
