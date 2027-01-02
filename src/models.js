import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { asset } from './url.js';

// Blender-made models (tools/blender/*.py) that replace procedural parts. They are loaded once at boot, before the
// garage and the crowd are built, and read back as plain parts: geometry in the model's own frame, the colour of
// its material, and the name of the Blender object it came from. If a file fails to load the procedural part
// stays, so the game never depends on them.

const loaded = {};
const loader = new GLTFLoader();

/** Load models by name from public/models; resolves when all settle (loaded or warned). No timeout
 *  here: the clock must start when the caller actually waits, not when the fetch starts — boot
 *  spends seconds building geometry first, and an 8 s race from fetch start pinned the procedural
 *  vehicles for the whole session on a slow first load (run 301). Pair with modelsWithin. */
export function preloadModels(names) {
  const one = name => loader.loadAsync(asset(`models/${name}.glb`)).then(g => adoptModel(name, g.scene), err => console.warn(`model ${name}:`, err?.message ?? err));
  return Promise.all(names.map(one));
}

/** Wait for a preloadModels promise, but at most `ms` from now. Late models still land in
 *  `loaded`; consumers that cached a procedural stand-in upgrade on their next build/refresh. */
export function modelsWithin(promise, ms = 8000) {
  return Promise.race([promise, new Promise(r => setTimeout(r, ms))]);
}

/** Register a loaded model's scene under `name` (the preload path; also the test seam). */
export function adoptModel(name, scene) {
  loaded[name] = read(scene);
}

/** [{ name, geo, color }] for a loaded model, or null. `name` is the top-level object's name in Blender. */
export function modelParts(name) {
  return loaded[name] ?? null;
}

function read(scene) {
  scene.updateMatrixWorld(true);
  const out = [];
  scene.traverse(o => {
    if (!o.isMesh) return;
    let top = o; while (top.parent && top.parent !== scene) top = top.parent;
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    out.push({ name: top.name, geo: geo.index ? geo.toNonIndexed() : geo, color: m?.color?.clone() ?? new THREE.Color(1, 1, 1), paint: m?.name === 'paint' });
  });
  return out;
}

/**
 * One object of a loaded model as a single geometry (position and normal; with `colors`, a colour attribute from
 * each material, the paint/dye/skin materials left white so an instance colour dyes them). Null if not loaded.
 */
export function modelPiece(model, name, colors = false) {
  const parts = loaded[model]?.filter(p => p.name === name);
  if (!parts?.length) return null;
  let n = 0; for (const p of parts) n += p.geo.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = colors ? new Float32Array(n * 3) : null;
  let o = 0;
  for (const p of parts) {
    const a = p.geo.attributes.position; if (!p.geo.attributes.normal) p.geo.computeVertexNormals();
    pos.set(a.array, o * 3); nor.set(p.geo.attributes.normal.array, o * 3);
    if (col) for (let i = 0; i < a.count; i++) col.set([p.color.r, p.color.g, p.color.b], (o + i) * 3);
    o += a.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}
