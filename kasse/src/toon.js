// Cartoon-Look: ersetzt die realistischen PBR-Materialien durch leichte Toon-Materialien.
// Spart Rechenleistung (keine Normal-/Rauheits-Maps, keine Umgebungsspiegelung) und sieht freundlich aus.
import * as THREE from 'three';

const ramp = (() => {
  const d = new Uint8Array([90, 170, 235, 255]);
  const t = new THREE.DataTexture(d, d.length, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
})();
const cache = new Map();
const done = new WeakSet();

function convert(m) {
  if (!m || done.has(m) || !(m.isMeshStandardMaterial || m.isMeshPhysicalMaterial)) return m;
  let t = cache.get(m);
  if (!t) {
    t = new THREE.MeshToonMaterial({
      color: m.color.clone(), map: m.map, gradientMap: ramp,
      emissive: m.emissive.clone(), emissiveMap: m.emissiveMap, emissiveIntensity: m.emissiveIntensity,
      transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite, side: m.side,
      alphaTest: m.alphaTest, vertexColors: m.vertexColors,
    });
    // Metall wirkt ohne Spiegelung zu dunkel: etwas aufhellen
    if (m.metalness > 0.5) t.color.lerp(new THREE.Color('#ffffff'), 0.25);
    t.name = m.name;
    cache.set(m, t);
    done.add(t);
    // Spätere Änderungen am Original (z. B. Leuchtstärke des Scanners) weiterreichen
    m.userData.toon = t;
  }
  return t;
}
export function toonify(root) {
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    o.material = Array.isArray(o.material) ? o.material.map(convert) : convert(o.material);
  });
}
