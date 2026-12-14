// Lädt Modelle, Texturen, HDRI und Figuren. Alle Pfade relativ zu kasse/.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const manager = new THREE.LoadingManager();
const gltfLoader = new GLTFLoader(manager);

export const MODEL_IDS = ['food_apple_01', 'bananas', 'lemon', 'food_avocado_01', 'yellow_onion', 'sweet_potato', 'food_kiwi_01',
  'croissant', 'hamburger_buns', 'russian_food_cans_01', 'wine_bottles_01', 'plastic_crate_01', 'cardboard_box_01',
  'potted_plant_01', 'security_camera_01', 'metal_trash_can', 'street_lamp_01', 'fire_hydrant', 'utility_box_01',
  'wall_clock', 'korean_fire_extinguisher_01', 'hand_truck', 'modular_street_seating', 'trashbag', 'covered_car'];

// Lokal (Entwicklung) aus dem Ordner, in der Online-Vorschau über jsDelivr aus dem öffentlichen GitHub-Repo
const LOCAL = /^(localhost|127\.|0\.0\.0\.0)/.test(location.hostname) || location.protocol === 'file:';
export const BASE = LOCAL ? 'assets/' : 'https://cdn.jsdelivr.net/gh/niklaskaehler14-pixel/alles@a5b0f7ecde09a04a3a63726c0688a1af605c8111/kasse/assets/';
export const assets = { models: {}, tex: {}, hdri: null, chars: {} };

// Cartoon-Look: statt Fototexturen flache Farben, nur der Boden bekommt ein Fliesenraster
const FLAT = { floor: '#dedad2', ceiling: '#3b4048', wall: '#f1ece2', asphalt: '#55585e', sidewalk: '#c4c0b6', concrete: '#b3b1aa', brick: '#d8cfc0', brick2: '#c0604a', facade: '#e2d4bc', grass: '#79b84f' };
function tileTex(rx, ry) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#aaa59a'; g.fillRect(0, 0, 64, 2); g.fillRect(0, 0, 2, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx * 4, ry * 4); t.anisotropy = 4;
  return t;
}
export function pbr(key, repeatX, repeatY, extra = {}) {
  return new THREE.MeshStandardMaterial({ color: FLAT[key] || '#cccccc', map: key === 'floor' ? tileTex(repeatX, repeatY) : null, roughness: key === 'floor' ? 0.32 : 0.85, ...extra });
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
  for (const c of ['Xbot']) {
    jobs.push(gltfLoader.loadAsync(`${BASE}chars/${c}.glb`).then((g) => { assets.chars[c] = g; }));
  }
  return Promise.all(jobs);
}
