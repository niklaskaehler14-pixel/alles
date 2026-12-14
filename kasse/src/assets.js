// Lädt Modelle, Texturen, HDRI und Figuren. Alle Pfade relativ zu kasse/.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

export const manager = new THREE.LoadingManager();
const gltfLoader = new GLTFLoader(manager);
const texLoader = new THREE.TextureLoader(manager);
const rgbeLoader = new RGBELoader(manager);

export const MODEL_IDS = ['food_apple_01', 'bananas', 'lemon', 'food_avocado_01', 'yellow_onion', 'sweet_potato', 'food_kiwi_01',
  'croissant', 'hamburger_buns', 'russian_food_cans_01', 'wine_bottles_01', 'plastic_crate_01', 'cardboard_box_01',
  'potted_plant_01', 'security_camera_01', 'metal_trash_can', 'street_lamp_01', 'fire_hydrant', 'utility_box_01',
  'wall_clock', 'korean_fire_extinguisher_01', 'hand_truck', 'modular_street_seating', 'trashbag', 'covered_car'];
const TEX_KEYS = ['floor', 'ceiling', 'wall', 'asphalt', 'sidewalk', 'concrete', 'brick', 'brick2', 'facade', 'grass'];

// Lokal (Entwicklung) aus dem Ordner, in der Online-Vorschau über jsDelivr aus dem öffentlichen GitHub-Repo
const LOCAL = /^(localhost|127\.|0\.0\.0\.0)/.test(location.hostname) || location.protocol === 'file:';
export const BASE = LOCAL ? 'assets/' : 'https://cdn.jsdelivr.net/gh/niklaskaehler14-pixel/alles@a5b0f7ecde09a04a3a63726c0688a1af605c8111/kasse/assets/';
export const assets = { models: {}, tex: {}, hdri: null, chars: {} };

// Wiederholte PBR-Textur mit eigener Kachelgröße
export function pbr(key, repeatX, repeatY, extra = {}) {
  const set = assets.tex[key];
  const mk = (t) => { if (!t) return null; const c = t.clone(); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(repeatX, repeatY); c.needsUpdate = true; return c; };
  return new THREE.MeshStandardMaterial({ map: mk(set.diff), normalMap: mk(set.nor), roughnessMap: mk(set.rough), roughness: 1, ...extra });
}

export function loadAll(onProgress) {
  manager.onProgress = (url, done, total) => onProgress(done / total, url);
  const jobs = [];
  for (const id of MODEL_IDS) {
    jobs.push(gltfLoader.loadAsync(`${BASE}models/${id}/${id}_lod.glb`).then((g) => {
      g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      assets.models[id] = g.scene;
    }).catch((e) => console.warn('Modell fehlt', id, e)));
  }
  for (const k of TEX_KEYS) {
    assets.tex[k] = {};
    for (const kind of ['diff', 'nor', 'rough']) {
      jobs.push(texLoader.loadAsync(`${BASE}tex/${k}_${kind}.jpg`).then((t) => {
        if (kind === 'diff') t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 8;
        assets.tex[k][kind] = t;
      }).catch(() => {}));
    }
  }
  jobs.push(rgbeLoader.loadAsync(`${BASE}hdri/sky.hdr`).then((t) => { t.mapping = THREE.EquirectangularReflectionMapping; assets.hdri = t; }));
  for (const c of ['Xbot', 'Michelle']) {
    jobs.push(gltfLoader.loadAsync(`${BASE}chars/${c}.glb`).then((g) => { assets.chars[c] = g; }));
  }
  return Promise.all(jobs);
}
