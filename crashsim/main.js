import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildCar, step, makeOBB, applyDriver, skinWeights } from './softbody.js';
import { buildBodyGeometry, makeBodyMaterials, buildWheel } from './carmodel.js';

// ---------- Renderer & Szene ----------
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.85;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xb9c7d3, 250, 1600);
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 5000);

// Echter HDRI-Himmel (Poly Haven, CC0) für Hintergrund und Beleuchtung
const pmrem = new THREE.PMREMGenerator(renderer);
scene.background = new THREE.Color(0xa9c0d6);
// Das HDR liegt als zwei PNGs vor (Mantisse RGB + gemeinsamer Exponent) und wird hier entpackt.
function loadImg(src) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; }); }
function pixels(img) { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d', { colorSpace: 'srgb' }); g.drawImage(img, 0, 0); return g.getImageData(0, 0, img.width, img.height).data; }
Promise.all([loadImg('./assets/sky_rgb.png'), loadImg('./assets/sky_exp.png')]).then(([a, b]) => {
  const w = a.width, h = a.height, m = pixels(a), e = pixels(b), out = new Uint16Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const ex = e[i * 4];
    const f = ex ? Math.pow(2, ex - 136) : 0;
    out[i * 4] = THREE.DataUtils.toHalfFloat((m[i * 4] + 0.5) * f);
    out[i * 4 + 1] = THREE.DataUtils.toHalfFloat((m[i * 4 + 1] + 0.5) * f);
    out[i * 4 + 2] = THREE.DataUtils.toHalfFloat((m[i * 4 + 2] + 0.5) * f);
    out[i * 4 + 3] = 15360; // 1.0
  }
  const hdr = new THREE.DataTexture(out, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  hdr.flipY = true; hdr.magFilter = hdr.minFilter = THREE.LinearFilter; hdr.generateMipmaps = false;
  hdr.colorSpace = THREE.LinearSRGBColorSpace; hdr.needsUpdate = true;
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = hdr;
  scene.environment = pmrem.fromEquirectangular(hdr).texture;
  scene.environmentIntensity = 0.9;
  scene.backgroundIntensity = 1.0;
});

const sun = new THREE.Vector3(-0.55, 0.62, 0.55).normalize();
scene.add(new THREE.HemisphereLight(0xd6e6ff, 0x55503f, 0.25));
const sunLight = new THREE.DirectionalLight(0xfff0dd, 3.2);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(4096, 4096);
Object.assign(sunLight.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 300 });
sunLight.shadow.bias = -0.0003;
sunLight.shadow.normalBias = 0.04;
scene.add(sunLight, sunLight.target);

// ---------- Nachbearbeitung: Umgebungsverdeckung, Bloom, Kantenglättung ----------
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const gtao = new GTAOPass(scene, camera, innerWidth, innerHeight);
gtao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1.0, scale: 1.2, samples: 12 });
gtao.blendIntensity = 0.9;
composer.addPass(gtao);
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.2, 0.4, 0.98);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const smaa = new SMAAPass(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio());
composer.addPass(smaa);
let hiQuality = true;

// ---------- PBR-Fotoscan-Texturen (Poly Haven, CC0) ----------
const texLoader = new THREE.TextureLoader();
const aniso = renderer.capabilities.getMaxAnisotropy();
function pbr(name, repeat, extra = {}) {
  const load = (suffix, srgb) => {
    const t = texLoader.load(`./assets/tex/${name}_${suffix}_2k.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = aniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const arm = load('arm');
  return new THREE.MeshStandardMaterial({ map: load('diff', true), normalMap: load('nor_gl'), aoMap: arm, roughnessMap: arm, metalnessMap: arm, metalness: 1, roughness: 1, ...extra });
}

const PAD = 320; // Asphaltfläche ±PAD
const grassMat = pbr('aerial_grass_rock', 900);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000), grassMat);
ground.rotation.x = -Math.PI / 2; ground.position.y = -0.04; ground.receiveShadow = true; scene.add(ground);
const asphaltMat = pbr('asphalt_02', 140, { normalScale: new THREE.Vector2(1.2, 1.2) });
const pad = new THREE.Mesh(new THREE.PlaneGeometry(PAD * 2, PAD * 2), asphaltMat);
pad.rotation.x = -Math.PI / 2; pad.receiveShadow = true; scene.add(pad);

// Fahrbahnmarkierungen
const lineMat = new THREE.MeshStandardMaterial({ color: 0xb9b6ae, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4 });
const yellowMat = new THREE.MeshStandardMaterial({ color: 0xd9a521, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -4 });
function line(x, z, w, l, mat = lineMat, rot = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), mat);
  m.rotation.set(-Math.PI / 2, 0, rot); m.position.set(x, 0.005, z); m.receiveShadow = true; scene.add(m);
}
for (let z = -300; z < 300; z += 12) line(0, z, 0.15, 6);           // Mittellinie
for (const x of [-7.5, 7.5]) line(x, 0, 0.2, 600);                    // Randlinien
for (let z = -300; z < 300; z += 12) line(-70, z, 0.15, 6, yellowMat); // Rampenspur
for (let i = 0; i < 10; i++) line(20 + i * 3.2, -20, 0.12, 5.5);     // Parkplatz
line(0, 100, 15, 0.5, lineMat); // Startlinie Crashtest

// ---------- Statische Welt (Kollisionsboxen + Meshes) ----------
const world = { groundY: 0, obbs: [], groundMu: (x, z) => (Math.abs(x) < PAD && Math.abs(z) < PAD ? 1.0 : 0.65) };
function addOBB(mesh, w, h, d, mu) {
  mesh.updateMatrixWorld();
  const e = mesh.matrixWorld.elements;
  const sx = Math.hypot(e[0], e[1], e[2]), sy = Math.hypot(e[4], e[5], e[6]), sz = Math.hypot(e[8], e[9], e[10]);
  const axes = [[e[0] / sx, e[1] / sx, e[2] / sx], [e[4] / sy, e[5] / sy, e[6] / sy], [e[8] / sz, e[9] / sz, e[10] / sz]];
  world.obbs.push(makeOBB([e[12], e[13], e[14]], axes, [w / 2, h / 2, d / 2], mu));
}
function addBox(w, h, d, pos, rot = new THREE.Euler(), mat, mu = 0.7) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.copy(pos); mesh.rotation.copy(rot); mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh); addOBB(mesh, w, h, d, mu);
  return mesh;
}
// Beton aus dem Barrieren-Fotoscan
const concTex = (f, srgb, r) => { const t = texLoader.load(`./assets/models/concrete_road_barrier/textures/concrete_road_barrier_${f}_1k.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(r[0], r[1]); t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
// Wände/Rampen: glatter Sichtbeton mit kachelbarer Asphalt-Struktur als Oberflächenrelief
const concreteMat = (rx, ry) => pbr('asphalt_02', Math.max(rx, ry), { color: 0xd8d2c8, normalScale: new THREE.Vector2(0.5, 0.5) });

// Crashwand
addBox(24, 4, 3, new THREE.Vector3(0, 2, 150), undefined, concreteMat(8, 1.5), 0.6);
// Rampen
function ramp(x, z, len, ang, width = 9) {
  const t = 2, a = THREE.MathUtils.degToRad(ang);
  const cy = (len / 2) * Math.sin(a) - (t / 2) * Math.cos(a);
  addBox(width, t, len, new THREE.Vector3(x, cy, z), new THREE.Euler(-a, 0, 0), concreteMat(3, 7), 0.9);
}
ramp(-70, 60, 22, 14); ramp(-70, 140, 26, 8); ramp(90, -60, 16, 18, 7);
// Stahlpfähle
const poleMat = new THREE.MeshStandardMaterial({ color: 0x9a9da2, metalness: 1, roughness: 0.3 });
for (let i = 0; i < 6; i++) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 4, 24), poleMat);
  m.position.set(60, 2, 40 + i * 14); m.castShadow = m.receiveShadow = true; scene.add(m); addOBB(m, 0.45, 4, 0.45, 0.5);
}
// Leitplanken um die Asphaltfläche (unsichtbar hinter den Barrieren)
for (const s of [-1, 1]) {
  const a = new THREE.Object3D(); a.position.set(0, 0.6, s * PAD); addOBB(a, PAD * 2, 1.2, 0.6, 0.4);
  const b = new THREE.Object3D(); b.position.set(s * PAD, 0.6, 0); addOBB(b, 0.6, 1.2, PAD * 2, 0.4);
}

// ---------- Fotoscan-Modelle (Poly Haven, CC0) ----------
const gltfLoader = new GLTFLoader();
function loadModel(name) {
  return new Promise((res) => gltfLoader.load(`./assets/models/${name}/${name}.json`, (g) => {
    g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
    res(g.scene);
  }, undefined, () => res(null)));
}
function placeAll(model, list, collide, mu = 0.6) {
  if (!model) return;
  const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3());
  for (const [x, z, yaw, y = 0] of list) {
    const m = model.clone();
    m.position.set(x, y, z); m.rotation.y = yaw; scene.add(m);
    if (collide) {
      const o = new THREE.Object3D(); o.position.set(x, y, z); o.rotation.y = yaw; o.updateMatrixWorld();
      const c = ctr.clone().applyMatrix4(o.matrixWorld); o.position.copy(c);
      addOBB(o, size.x, size.y, size.z, mu);
    }
  }
}
loadModel('concrete_road_barrier').then((m) => {
  if (!m) return;
  const len = new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3());
  const along = len.x > len.z ? 'x' : 'z', L = Math.max(len.x, len.z) + 0.02;
  const yawFor = (dir) => (along === 'x' ? (dir === 'x' ? 0 : Math.PI / 2) : (dir === 'z' ? 0 : Math.PI / 2));
  const list = [];
  // Spur zur Crashwand säumen
  for (let z = 105; z < 148; z += L) { list.push([-12.5, z, yawFor('z')]); list.push([12.5, z, yawFor('z')]); }
  // Rand der Asphaltfläche (Abschnitte)
  for (let x = -PAD + 4; x < PAD - 4; x += L) { list.push([x, PAD - 1.2, yawFor('x')]); list.push([x, -PAD + 1.2, yawFor('x')]); }
  for (let z = -PAD + 4; z < PAD - 4; z += L) { list.push([PAD - 1.2, z, yawFor('z')]); list.push([-PAD + 1.2, z, yawFor('z')]); }
  // Barrieren-Hindernisse in der Mitte
  for (let i = 0; i < 4; i++) list.push([-25 + i * (L + 0.5), -60, yawFor('x')]);
  placeAll(m, list, true, 0.6);
});
loadModel('street_lamp_01').then((m) => {
  const list = [];
  for (let z = -280; z <= 280; z += 40) { list.push([-10, z, Math.PI / 2]); list.push([10, z, -Math.PI / 2]); }
  placeAll(m, list, false);
});
loadModel('old_tyre').then((m) => {
  if (!m) return;
  const h = new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3()).y;
  const list = [];
  // Reifenstapel als Puffer vor den Pfählen und an der Rampe
  for (const [x, z] of [[64, 30], [64, 31.4], [-64, 50], [-76, 50], [95, -70], [-30, 20]])
    for (let k = 0; k < 4; k++) list.push([x, z, k * 0.7, k * h]);
  placeAll(m, list, true, 0.9);
});

// ---------- Fahrzeug-Optik ----------
const PAINTS = [0x9e0f14, 0x163f9a, 0xe8e8e4, 0x111214, 0x4d5660, 0x1e5a3c];
let playerPaint = PAINTS[0];
const bodyTemplate = buildBodyGeometry();

class CarView {
  constructor(body, paint) {
    this.body = body;
    const geo = bodyTemplate.clone();
    const pos = geo.attributes.position, n = pos.count;
    this.skinI = new Int32Array(n * 8); this.skinW = new Float32Array(n * 8);
    for (let v = 0; v < n; v++) {
      const s = skinWeights(pos.getX(v), pos.getY(v), pos.getZ(v));
      for (let k = 0; k < 8; k++) { this.skinI[v * 8 + k] = s.idx[k]; this.skinW[v * 8 + k] = s.wt[k]; }
    }
    this.geo = geo;
    this.mats = makeBodyMaterials(paint);
    this.mesh = new THREE.Mesh(geo, this.mats);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.wheels = [];
    for (let w = 0; w < 4; w++) {
      const wh = buildWheel();
      if (w % 2 === 0) wh.outer.scale.x = -1; // linke Räder spiegeln, Felge nach außen
      scene.add(wh.group);
      this.wheels.push({ ...wh, angle: 0 });
    }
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
    const dmg = body.damage();
    this.mats[0].clearcoatRoughness = 0.03 + dmg * 0.5;
    this.mats[0].roughness = 0.32 + dmg * 0.3;
    this.mats[4].emissiveIntensity = body.ctrl.brake > 0 ? 4 : 0.8;
    const B = body.basis;
    this.mtx.makeBasis(new THREE.Vector3(...B.r), new THREE.Vector3(...B.u), new THREE.Vector3(...B.f));
    for (let w = 0; w < 4; w++) {
      const wi = body.info.wheels[w], Wh = this.wheels[w];
      Wh.group.position.set(x[wi * 3], x[wi * 3 + 1], x[wi * 3 + 2]);
      Wh.group.quaternion.setFromRotationMatrix(this.mtx);
      if (w < 2) Wh.group.rotateY(-body.steerAngle);
      const d = body.wheelDir[w], o = wi * 3;
      const vf = body.v[o] * d[0] + body.v[o + 1] * d[1] + body.v[o + 2] * d[2];
      if (!(body.ctrl.handbrake && w >= 2)) Wh.angle += (vf / 0.34) * dt;
      Wh.spin.rotation.x = Wh.angle;
    }
  }
  dispose() {
    scene.remove(this.mesh); this.geo.dispose(); this.mats.forEach((m) => m.dispose());
    for (const w of this.wheels) scene.remove(w.group);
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
  if (e.code === 'KeyG') { hiQuality = !hiQuality; flash(hiQuality ? 'Grafik: Hoch' : 'Grafik: Schnell'); }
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
  if (hiQuality) composer.render(); else renderer.render(scene, camera);
}

addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); });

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
