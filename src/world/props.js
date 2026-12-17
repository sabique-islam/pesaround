import * as THREE from 'three';
import { asset } from '../url.js';
import { waterMaterial } from './water.js';
import { Batch } from './buildings.js';
import { boxPts, circlePts } from '../physics/collide.js';
import { basketballLines } from './ground.js';
import { detailMaterial } from '../surface.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

let PHYS = null; // collision collector for the current build

// Campus props from the bake: boxes / prisms / cylinders (theatre, stage, pool coping, compound wall, gates, masts,
// sightscreens, hoops, rooftop tanks), benches, the pool, street lights (glowing at night) and signboards.

const C = h => new THREE.Color(h);
function box(batch, x, y, z, w, h, d, col, rot = 0) {
  prism(batch, boxPts(x, z, w, d, rot), y, y + h, C(col));
}
function prism(batch, pts, y0, y1, color) {
  color = color.isColor ? color : C(color);
  PHYS?.push([pts, y0, y1]);
  // Orient counter-clockwise (positive shoelace) so side normals point out.
  let a = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  if (a < 0) pts = [...pts].reverse();
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length], dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz); if (L < 1e-3) continue;
    batch.quad([p[0], y0, p[1]], [p[0], y1, p[1]], [q[0], y1, q[1]], [q[0], y0, q[1]], [dz / L, 0, -dx / L], color.clone().multiplyScalar(0.92));
  }
  const tris = THREE.ShapeUtils.triangulateShape(pts.map(([x, z]) => new THREE.Vector2(x, z)), []);
  for (const [i, j, k] of tris) {
    let A = pts[i], B = pts[j], Cc = pts[k];
    const ny = (B[1] - A[1]) * (Cc[0] - A[0]) - (B[0] - A[0]) * (Cc[1] - A[1]);
    if (ny < 0) [B, Cc] = [Cc, B];
    batch.tri([A[0], y1, A[1]], [B[0], y1, B[1]], [Cc[0], y1, Cc[1]], [0, 1, 0], color);
  }
}
function cyl(batch, x, y, z, r, h, col, seg = 8) {
  prism(batch, circlePts(x, z, r, seg), y, y + h, C(col));
}
function bench(batch, x, y, z, rot) {
  const c = Math.cos(rot), s = Math.sin(rot), at = (u, v) => [x + u * c + v * s, z - u * s + v * c];
  for (const u of [-0.75, 0.75]) { const [px, pz] = at(u, 0); box(batch, px, y, pz, 0.08, 0.44, 0.5, '#5e6266', rot); }
  for (const v of [-0.18, 0, 0.18]) { const [px, pz] = at(0, v); box(batch, px, y + 0.44, pz, 1.8, 0.05, 0.12, '#9a6b45', rot); }
  for (const h of [0.62, 0.78]) { const [px, pz] = at(0, -0.26); box(batch, px, y + h, pz, 1.8, 0.1, 0.04, '#9a6b45', rot); }
}

function courtDecal(C, heightAt) {
  const W = C.w + 2, L = C.len + 2, k = 40;
  const cv = document.createElement('canvas'); cv.width = W * k; cv.height = L * k;
  basketballLines(cv.getContext('2d'), { ...C, c: [0, 0], rot: 0 }, ([x, z]) => [cv.width / 2 + x * k, cv.height / 2 + z * k], k);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const geo = new THREE.PlaneGeometry(W, L, 10, 20).rotateX(-Math.PI / 2).rotateY(C.rot).translate(C.c[0], 0, C.c[1]);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)) + 0.04);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  m.receiveShadow = true; m.renderOrder = 1;
  return m;
}

export function buildProps(world, material, heightAt, phys) {
  PHYS = phys ?? null;
  const F = world.features; const g = new THREE.Group(); g.name = 'props';
  if (!F) return g;
  const batch = new Batch(), benchBatch = new Batch(), benches = [], kits = {};
  for (const p of F.prims) {
    if (p[0] === 'b') box(batch, p[1], p[2], p[3], p[4], p[5], p[6], p[8], p[7]);
    else if (p[0] === 'p') prism(batch, p[1], p[2], p[3], p[4]);
    else if (p[0] === 'c') cyl(batch, p[1], p[2], p[3], p[4], p[5], p[6], p[7]);
    else if (p[0] === 'bench') { bench(benchBatch, p[1], p[2], p[3], p[4]); benches.push(p.slice(1, 5)); }
    else if (p[0] === 'kit') ((kits[p[1]] ??= {})[p[2]] ??= []).push(p.slice(3));
  }
  const mesh = new THREE.Mesh(batch.geometry(), material); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh);
  // Simple benches stand in until the Blender bench (public/models/bench.glb) has loaded.
  const benchStandIn = new THREE.Mesh(benchBatch.geometry(), material); benchStandIn.castShadow = benchStandIn.receiveShadow = true; g.add(benchStandIn);
  // A green/blue twin waste bin beside every third bench (dry and wet waste, as on campus).
  const bins = benches.filter((_, i) => i % 3 === 1).map(([x, y, z, rot]) => [x + Math.cos(rot) * 1.4, y, z - Math.sin(rot) * 1.4, rot]);
  for (const [x, y, z, rot] of bins) phys?.push([boxPts(x, z, 1.1, 0.5, rot), y, y + 0.95]);

  // Painted courts: a sharp decal draped on the terrain (the ground texture is far too coarse for 8 cm lines).
  for (const a of world.areas ?? []) if (a.kind === 'bball' && a.court) g.add(courtDecal(a.court, heightAt));

  // Pool water: the shared water shader, calmer and bluer than the lake.
  let poolMat = null;
  for (const w of F.water ?? []) {
    const shape = new THREE.Shape(w.pts.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geo = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, w.y, 0);
    poolMat ??= waterMaterial(material.userData.uniforms?.uNoise.value, { deep: '#123f5c', shallow: '#3f9fb8', rough: 0.25, scale: 2.4, amp: 0.25 });
    const water = new THREE.Mesh(geo, poolMat); g.add(water);
  }

  // Street lights: instanced poles + heads; heads and a soft ground pool of light glow at night.
  const L = F.lamps ?? [];
  const pole = new THREE.CylinderGeometry(0.07, 0.1, 8, 6).translate(0, 4, 0);
  const arm = new THREE.BoxGeometry(0.08, 0.08, 1.6).translate(0, 7.9, 0.75);
  const head = new THREE.BoxGeometry(0.34, 0.12, 0.7).translate(0, 7.82, 1.5);
  // Galvanised pole/arm: metal grain and sky glint (the Blender swap keeps this material, only tinting it).
  const poleMat = detailMaterial(new THREE.MeshLambertMaterial({ color: '#7c8086' }),
    { key: 'lamp-pole', mode: 'metal', grain: 0.08, scale: 0.7, bump: 0.3, env: 0.7 });
  const poles = new THREE.InstancedMesh(mergeTwo(pole, arm), poleMat, L.length);
  const headMat = new THREE.MeshBasicMaterial({ color: '#3a3a36' });
  const heads = new THREE.InstancedMesh(head, headMat, L.length);
  // Pale diffuser lens under the head: reads as the lamp's underside by day, the light source by night. It
  // sits a centimetre into the procedural head, so the Blender head swap can only bury it, never float it.
  const lensMat = new THREE.MeshBasicMaterial({ color: '#cfd4d2' });
  const lenses = new THREE.InstancedMesh(new THREE.BoxGeometry(0.26, 0.03, 0.55).translate(0, 7.755, 1.5), lensMat, L.length);
  const glowMat = new THREE.MeshBasicMaterial({ color: '#ffcf8a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, map: radialTexture() });
  const glows = new THREE.InstancedMesh(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), glowMat, L.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  L.forEach(([x, y, z, rot], i) => {
    e.set(0, rot, 0); q.setFromEuler(e); m4.compose(p.set(x, y, z), q, one);
    phys?.push([circlePts(x, z, 0.1, 6), y - 0.2, y + 8]);
    poles.setMatrixAt(i, m4); heads.setMatrixAt(i, m4); lenses.setMatrixAt(i, m4);
    const gx = x + Math.sin(rot) * 1.5, gz = z + Math.cos(rot) * 1.5;
    glows.setMatrixAt(i, new THREE.Matrix4().makeTranslation(gx, heightAt(gx, gz) + 0.06, gz));
  });
  for (const im of [poles, heads, lenses, glows]) im.computeBoundingSphere();
  poles.castShadow = true; g.add(poles, heads, lenses, glows);
  g.userData.setNight = n => {
    headMat.color.setRGB(0.23 + n * 0.77, 0.23 + n * 0.62, 0.21 + n * 0.35);
    lensMat.color.setRGB(0.81 + n * 0.85, 0.83 + n * 0.45, 0.82 - n * 0.3);
    glowMat.opacity = Math.max(0, (n - 0.3) / 0.7) * 0.55;
  };

  // Blender models (tools/blender/props.py): the lamp swaps its geometry in place under the same instances, the
  // bench replaces its stand-in, and the bins appear. If a model fails to load the simple versions stay.
  const at = list => list.map(([x, y, z, rot]) => { e.set(0, rot, 0); q.setFromEuler(e); return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, one); });
  loadModel('lamp').then(s => {
    const pick = n => s.getObjectByName(n)?.geometry;
    const pg = pick('pole'), hg = pick('head'); if (!pg || !hg) return;
    poles.geometry.dispose(); poles.geometry = pg; heads.geometry.dispose(); heads.geometry = hg;
    poles.material.color.copy(s.getObjectByName('pole').material.color);
    for (const im of [poles, heads]) im.computeBoundingSphere();
  }).catch(() => {});
  loadModel('bench').then(s => { g.add(instanced(s, at(benches))); g.remove(benchStandIn); benchStandIn.geometry.dispose(); }).catch(() => {});
  // Campus-specific Blender parts (tools/blender/ringroad.py and the like), one InstancedMesh per part and material.
  for (const [model, parts] of Object.entries(kits)) loadModel(model).then(s => {
    for (const [part, list] of Object.entries(parts)) {
      const o = s.getObjectByName(part); if (!o) continue;
      g.add(instanced(o, list.map(([x, y, z, rot, sx, sy, sz]) => { e.set(0, rot, 0); q.setFromEuler(e); return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz)); })));
    }
  }).catch(() => {});
  if (bins.length) loadModel('bins').then(s => g.add(instanced(s, at(bins)))).catch(() => {});

  // Signboards.
  for (const s of [...(F.signs ?? []), ...(world.interior?.signs ?? [])]) g.add(signboard(s, phys));
  PHYS = null;
  return g;
}
const MODELS = {};
function loadModel(name) {
  MODELS[name] ??= new GLTFLoader().loadAsync(asset(`models/${name}.glb`)).then(gl => { gl.scene.updateMatrixWorld(true); return gl.scene; });
  return MODELS[name];
}
/** One InstancedMesh per mesh in a loaded model, placed at each matrix; Lambert to match the rest of the campus. */
function instanced(scene, mats) {
  const g = new THREE.Group();
  scene.traverse(o => {
    if (!o.isMesh || !mats.length) return;
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
    const src = o.material, m = new THREE.MeshLambertMaterial({ color: src.color, transparent: src.transparent, opacity: src.opacity, depthWrite: !src.transparent, side: src.transparent ? THREE.DoubleSide : THREE.FrontSide });
    // Procedural grain and sky sheen over the kit colours; transparent parts (glass, leaves) stay cleaner.
    detailMaterial(m, src.transparent
      ? { key: 'glb-prop-clear', mode: 'generic', grain: 0.04, scale: 0.8, bump: 0.15, env: 0.8 }
      : { key: 'glb-prop', mode: 'generic', grain: 0.12, scale: 0.8, bump: 0.4, env: 0.45 });
    const im = new THREE.InstancedMesh(geo, m, mats.length);
    mats.forEach((M, i) => im.setMatrixAt(i, M));
    im.computeBoundingSphere(); im.castShadow = !src.transparent; im.receiveShadow = true; g.add(im);
  });
  return g;
}
function mergeTwo(a, b) {
  const A = a.toNonIndexed(), B = b.toNonIndexed(), g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal']) { const x = A.attributes[k].array, y = B.attributes[k].array, o = new Float32Array(x.length + y.length); o.set(x); o.set(y, x.length); g.setAttribute(k, new THREE.BufferAttribute(o, 3)); }
  return g;
}
let RADIAL;
function radialTexture() {
  if (RADIAL) return RADIAL;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  return (RADIAL = new THREE.CanvasTexture(c));
}
// Shared signboard hardware: painted-metal frame and posts with grain and a sky sheen. The printed face
// stays clean so the lettering reads at an angle.
const signFrameMat = detailMaterial(new THREE.MeshLambertMaterial({ color: '#3b3330' }),
  { key: 'sign-frame', mode: 'metal', grain: 0.1, scale: 0.6, bump: 0.3, env: 0.5 });
const signPostMat = detailMaterial(new THREE.MeshLambertMaterial({ color: '#4a4440' }),
  { key: 'sign-post', mode: 'metal', grain: 0.1, scale: 0.6, bump: 0.3, env: 0.45 });

/** A board with the name in the campus type, on two posts (or flat on a wall). */
function signboard(s, phys) {
  const g = new THREE.Group();
  const cv = document.createElement('canvas'), W = s.small ? 512 : 1024, H = Math.round((W * s.h) / s.w);
  cv.width = W; cv.height = H; const x = cv.getContext('2d');
  // Letters mounted straight on a wall (MRD's lettering) have no board behind them.
  if (!s.letters) { x.fillStyle = s.bg ?? '#c4673f'; x.fillRect(0, 0, W, H); }
  x.fillStyle = s.letters ?? s.fg ?? '#fff4e6'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const fs = s.letters ? H * 0.9 : H * 0.34;
  x.font = `${s.letters ? 700 : 800} ${Math.round(fs)}px ${s.letters ? 'Arial, sans-serif' : "'JetBrains Mono', ui-monospace, monospace"}`;
  if (s.letters) {
    // Stretch the lettering to the board's width, like letters spaced out along a facade.
    const m = x.measureText(s.text).width; x.save(); x.translate(W / 2, H / 2); x.scale(W * 0.97 / m, 1); x.fillText(s.text, 0, 0); x.restore();
  } else x.fillText(s.text, W / 2, H * (s.sub ? 0.4 : 0.5));
  if (s.sub) { x.globalAlpha = 0.85; x.font = `400 ${Math.round(H * 0.14)}px 'JetBrains Mono', ui-monospace, monospace`; x.fillText(s.sub.split('').join(String.fromCharCode(8202)), W / 2, H * 0.76); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), new THREE.MeshLambertMaterial({ map: tex, transparent: !!s.letters, alphaTest: s.letters ? 0.4 : 0 }));
  face.position.z = 0.051; g.add(face);
  if (!s.letters) g.add(new THREE.Mesh(new THREE.BoxGeometry(s.w + 0.12, s.h + 0.12, 0.1), signFrameMat));
  if (!s.wall) for (const d of [-s.w * 0.35, s.w * 0.35]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, s.y + s.h / 2, 0.14), signPostMat); post.position.set(d, -(s.y + s.h / 2) / 2, -0.06); g.add(post); }
  g.position.set(s.x, (s.wall ? s.y : (s.ground ?? 0) + s.y + s.h / 2), s.z); g.rotation.y = s.rot;
  if (phys && !s.wall && !s.letters) {
    // Same placement as the group: board centred at g.position, posts behind it reaching the ground.
    const cy = g.position.y, c = Math.cos(s.rot), sn = Math.sin(s.rot), at = (u, v) => [s.x + u * c + v * sn, s.z - u * sn + v * c];
    phys.push([boxPts(s.x, s.z, s.w + 0.12, 0.1, s.rot), cy - (s.h + 0.12) / 2, cy + (s.h + 0.12) / 2]);
    if (!s.wall) for (const d of [-s.w * 0.35, s.w * 0.35]) { const [px, pz] = at(d, -0.06); phys.push([boxPts(px, pz, 0.14, 0.14, s.rot), (s.ground ?? 0) - 0.1, cy]); }
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}
