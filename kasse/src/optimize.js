import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Fasst unbewegliche Meshes mit gleichem Material zu wenigen großen Meshes zusammen.
// Das spart tausende Draw-Calls (Regalböden, Fensterrahmen, Gitterstäbe …).
export function mergeStatic(root, exclude) {
  root.updateMatrixWorld(true);
  const groups = new Map();
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || exclude.has(o) || !o.visible) return;
    for (let p = o.parent; p; p = p.parent) if (exclude.has(p)) return;
    if (o.material.transparent && o.material.opacity === 0) return;
    const g = o.geometry;
    const attrs = Object.keys(g.attributes).sort().join(',');
    const key = `${o.material.uuid}|${o.castShadow}|${o.receiveShadow}|${attrs}|${g.index ? 1 : 0}|${o.renderOrder}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(o);
  });
  const inv = root.matrixWorld.clone().invert();
  const mat = new THREE.Matrix4();
  let removed = 0;
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const geos = list.map((m) => {
      const g = m.geometry.clone();
      for (const k of Object.keys(g.morphAttributes)) delete g.morphAttributes[k];
      mat.multiplyMatrices(inv, m.matrixWorld);
      g.applyMatrix4(mat);
      if (mat.determinant() < 0 && g.index) { const a = g.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 2]; a[i + 2] = t; } }
      return g;
    });
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) continue;
    merged.computeBoundingSphere();
    const m0 = list[0];
    const mesh = new THREE.Mesh(merged, m0.material);
    mesh.castShadow = m0.castShadow; mesh.receiveShadow = m0.receiveShadow; mesh.renderOrder = m0.renderOrder;
    root.add(mesh);
    for (const m of list) m.parent.remove(m);
    removed += list.length - 1;
  }
  return removed;
}
