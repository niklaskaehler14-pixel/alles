// Animierte Menschen auf Basis der Mixamo-Figuren aus den three.js-Beispielen.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { assets } from './assets.js';

let clips = null;
function getClips() {
  if (clips) return clips;
  const src = assets.chars.Xbot.animations;
  const pick = (n) => {
    const c = src.find((a) => a.name === n).clone();
    // Nur Rotationen übernehmen, damit die Clips auf beide Figuren passen
    c.tracks = c.tracks.filter((t) => !t.name.endsWith('.position'));
    return c;
  };
  clips = { walk: pick('walk'), idle: pick('idle') };
  return clips;
}

const CLOTHES = ['#2f4b7c', '#7a2e2e', '#3c6e47', '#c49a2c', '#5b3f8c', '#2b2b2b', '#b65a7a', '#2a7f8a', '#8a8f96', '#a0522d', '#d8d2c4', '#1e3d59'];
const TINTS = ['#ffffff', '#f3e6da', '#e6eef8', '#f0f0e0', '#f7e1e1', '#dfeee0'];
const rnd = (a) => a[Math.floor(Math.random() * a.length)];

export class Person {
  constructor() {
    const useMichelle = false; // Michelle passt nicht zu den Xbot-Animationen (verdrehte Haltung)
    const src = useMichelle ? assets.chars.Michelle : assets.chars.Xbot;
    const model = SkeletonUtils.clone(src.scene);
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = false;
      o.frustumCulled = false;
      const m = o.material.clone();
      if (useMichelle) m.color = new THREE.Color(rnd(TINTS));
      else if (/HighLimbs|Body|Surface/i.test(m.name)) { m.color = new THREE.Color(rnd(CLOTHES)); m.roughness = 0.75; m.metalness = 0.05; }
      else { m.color = new THREE.Color(rnd(['#e0c3a5', '#c7926a', '#8d5a3b', '#f2d4bb'])); m.roughness = 0.5; }
      o.material = m;
    });
    // Größe normalisieren
    // (genau, mit Skelett und der 0,01-Skalierung der Armatur – sonst werden die Figuren riesig)
    const target = (useMichelle ? 1.62 : 1.72) + (Math.random() - 0.5) * 0.14;
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model, true);
    model.scale.multiplyScalar(target / Math.max(0.01, box.max.y - box.min.y));
    model.updateMatrixWorld(true);
    box.setFromObject(model, true);
    model.position.y = -box.min.y;
    this.root = new THREE.Group();
    this.root.add(model);
    this.model = model;
    this.height = target;
    this.mixer = new THREE.AnimationMixer(model);
    const c = getClips();
    this.walk = this.mixer.clipAction(c.walk);
    this.idle = this.mixer.clipAction(c.idle);
    this.walk.play(); this.idle.play();
    this.walk.time = Math.random() * c.walk.duration;
    this.idle.time = Math.random() * c.idle.duration;
    this.blend = 0;
    this.hand = model.getObjectByName('mixamorigRightHand') || model.getObjectByName('mixamorig:RightHand');
    this.leftHand = model.getObjectByName('mixamorigLeftHand') || model.getObjectByName('mixamorig:LeftHand');
  }
  // speed in m/s
  update(dt, speed) {
    const target = speed > 0.08 ? 1 : 0;
    this.blend += (target - this.blend) * Math.min(1, dt * 6);
    this.walk.setEffectiveWeight(this.blend);
    this.idle.setEffectiveWeight(1 - this.blend);
    this.walk.timeScale = THREE.MathUtils.clamp(speed / 1.25, 0.6, 1.6);
    this.mixer.update(dt);
  }
}

// Roter Einkaufskorb mit Gitterwänden
export function basketMesh() {
  const g = new THREE.Group();
  const red = new THREE.MeshStandardMaterial({ color: '#c62828', roughness: 0.45 });
  const w = 0.42, d = 0.28, h = 0.2;
  const add = (geo, x, y, z, mat = red) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); };
  add(new THREE.BoxGeometry(w, 0.012, d), 0, 0, 0);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(w, 0.012, 0.008), 0, 0.04 + i * 0.05, s * d / 2);
    for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(0.008, 0.012, d), s * w / 2, 0.04 + i * 0.05, 0);
    for (let i = 0; i <= 6; i++) add(new THREE.BoxGeometry(0.008, h, 0.008), -w / 2 + i * w / 6, h / 2, s * d / 2);
    for (let i = 0; i <= 4; i++) add(new THREE.BoxGeometry(0.008, h, 0.008), s * w / 2, h / 2, -d / 2 + i * d / 4);
  }
  const handleMat = new THREE.MeshStandardMaterial({ color: '#222', roughness: 0.6 });
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.008, 6, 24, Math.PI), handleMat);
  handle.position.y = h; g.add(handle);
  return g;
}
