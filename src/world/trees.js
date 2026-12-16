import * as THREE from 'three';
import { PAL } from '../palette.js';
import { ENV } from '../env.js';
import { loadAround } from './stream.js';

// Tree prototypes. Positions and crown sizes come from canopy detected in imagery at bake time (type 0-3), palms
// are hand placed (type 9). Each prototype is instanced per ~200 m chunk so chunks frustum-cull and shadow-cull.

function crown(blobs, seed, detail = 1) {
  const parts = [];
  let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (const [x, y, z, r, sy] of blobs) {
    const g = new THREE.IcosahedronGeometry(r, detail);
    const p = g.attributes.position, jit = new Map(), off = rnd();
    for (let i = 0; i < p.count; i++) {
      // Jitter keyed by vertex position so the shared corners of neighbouring faces move together (no cracks).
      const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
      if (!jit.has(key)) jit.set(key, 1 + (((Math.sin(jit.size * 12.9898 + off * 78.233) * 43758.5453) % 1 + 1) % 1 - 0.5) * 0.3);
      const k = jit.get(key);
      p.setXYZ(i, p.getX(i) * k + x, p.getY(i) * k * sy + y, p.getZ(i) * k + z);
    }
    parts.push(g);
  }
  const g = mergeGeos(parts);
  // Soft foliage shading: normals point away from the crown centre instead of following facets.
  const p = g.attributes.position, n = g.attributes.normal, c = new THREE.Vector3(0, blobs[0][1], 0), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.set(p.getX(i), p.getY(i), p.getZ(i)).sub(c); v.y *= 1.6; v.normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return g;
}
// Foliage: leafy light-and-shadow breakup from 3D noise, darker toward the crown's underside and core, a sunlit
// glow where light comes through the leaves toward the camera, and a slow wind sway that grows toward the top.
function foliageMaterial() {
  const m = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  m.customProgramCacheKey = () => 'foliage';
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = ENV.uTime; sh.uniforms.uSunDir = ENV.uSunDir; sh.uniforms.uSunCol = ENV.uSunCol; sh.uniforms.uNight = ENV.uNight;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; varying vec3 vLeafW; varying float vLeafY;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vLeafY = position.y;
        #ifdef USE_INSTANCING
          vec2 ph = instanceMatrix[3].xz * 0.13;
        #else
          vec2 ph = vec2(0.0);
        #endif
        float sway = max(position.y, 0.0) * 0.035;
        transformed.x += sin(uTime * 1.3 + ph.x + position.z * 1.7) * sway;
        transformed.z += cos(uTime * 1.1 + ph.y + position.x * 1.9) * sway * 0.8;
        #ifdef USE_INSTANCING
          vLeafW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #else
          vLeafW = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uSunDir, uSunCol; uniform float uNight; varying vec3 vLeafW; varying float vLeafY;
        float lh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float ln(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(lh(i), lh(i + vec3(1,0,0)), f.x), mix(lh(i + vec3(0,1,0)), lh(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(lh(i + vec3(0,0,1)), lh(i + vec3(1,0,1)), f.x), mix(lh(i + vec3(0,1,1)), lh(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float fd = length(cameraPosition - vLeafW);
        float leaf = ln(vLeafW * 2.3) * 0.6 + ln(vLeafW * 6.1) * 0.4;
        float clump = ln(vLeafW * 0.7);
        float detail = 1.0 - smoothstep(40.0, 160.0, fd);
        diffuseColor.rgb *= mix(1.0, 0.62 + 0.62 * leaf, detail) * (0.82 + 0.3 * clump);
        diffuseColor.rgb *= mix(0.55, 1.08, smoothstep(0.05, 1.1, vLeafY));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 toCam = normalize(vLeafW - cameraPosition);
        float through = pow(max(dot(toCam, uSunDir), 0.0), 5.0);
        totalEmissiveRadiance += diffuseColor.rgb * uSunCol * through * 0.55 * (1.0 - uNight) * step(0.0, uSunDir.y);`);
  };
  return m;
}
function mergeGeos(list) {
  let count = 0; for (const g of list) count += g.attributes.position.count;
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3);
  let o = 0;
  for (const g of list) { g.computeVertexNormals(); pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}

// Unit-sized crowns (radius ~1) sitting with their base at y = 0; scaled per instance.
const PROTOS = [
  d => crown([[0, 0.55, 0, 0.75, 0.62], [0.45, 0.5, 0.15, 0.55, 0.6], [-0.4, 0.5, -0.2, 0.55, 0.6], [0.05, 0.8, -0.35, 0.5, 0.6]], 5, d), // rain tree: wide, flat
  d => crown([[0, 0.8, 0, 0.8, 0.95], [0.25, 1.15, 0.15, 0.55, 0.9]], 9, d), // mango / neem: round
  d => crown([[0, 1.0, 0, 0.55, 1.9], [0.1, 1.7, 0.05, 0.4, 1.4]], 13, d), // tall columnar
  d => crown([[0, 0.45, 0, 0.85, 0.45], [0.5, 0.42, 0.3, 0.5, 0.45], [-0.5, 0.42, 0.2, 0.5, 0.45]], 17, d), // gulmohar: umbrella
];

function palmGeometry() {
  // Fronds: 10 drooping V-section leaves from a crown point at y = 0.
  const pos = [];
  const n = 10;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (i % 2) * 0.2, ca = Math.cos(a), sa = Math.sin(a);
    const L = 3.6 + (i % 3) * 0.4, segs = 5;
    let prev = null;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs, r = t * L, y = 0.6 * Math.sin(t * Math.PI * 0.9) - 1.9 * t * t, w = 0.55 * Math.sin(Math.min(1, t * 1.4) * Math.PI) + 0.05;
      const c = [ca * r, y, sa * r], left = [c[0] - sa * w, c[1] - 0.12, c[2] + ca * w], right = [c[0] + sa * w, c[1] - 0.12, c[2] - ca * w];
      if (prev) pos.push(...prev.c, ...prev.l, ...left, ...prev.c, ...left, ...c, ...prev.c, ...c, ...right, ...prev.c, ...right, ...prev.r);
      prev = { c, l: left, r: right };
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}

const chunkSeed = key => {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return (h >>> 0) % 2147483646 + 1;
};

export function buildTrees(world, heightAt, phys) {
  const group = new THREE.Group(); group.name = 'trees';
  const crownMat = foliageMaterial();
  const trunkMat = new THREE.MeshLambertMaterial({ color: PAL.trunk });
  const palmMat = new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide });
  const palmTrunkMat = new THREE.MeshLambertMaterial({ color: PAL.palmTrunk });
  const protos = PROTOS.map(f => f(1)), lowProtos = PROTOS.map(f => f(0));
  const lod = [];
  const trunk = new THREE.CylinderGeometry(0.11, 0.16, 1, 6).translate(0, 0.5, 0);
  const palm = palmGeometry();
  const palmTrunk = new THREE.CylinderGeometry(0.17, 0.24, 1, 7).translate(0, 0.5, 0);

  // Bucket by chunk and type. A chunk is meshed only once the player (or the title camera) is near it.
  const pending = new Map();
  for (const t of world.trees) {
    const k = `${Math.floor(t[0] / 200)},${Math.floor(t[1] / 200)},${t[3]}`;
    if (!pending.has(k)) pending.set(k, []);
    pending.get(k).push(t);
  }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
  let linked = null, onMesh = () => {};
  const solid = (shape, y0, y1) => { if (linked) linked.addSolid(shape, y0, y1); else phys?.push([shape, y0, y1]); };
  const add = (im, shadow = true) => { im.castShadow = shadow; im.receiveShadow = true; im.computeBoundingSphere(); group.add(im); if (shadow) onMesh(im); };

  group.userData.loadAround = (x, z, radius, budget = 1) => loadAround(pending, 200, x, z, radius, budget, (key, list) => {
    let seed = chunkSeed(key); const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const type = Number(key.split(',')[2]);
    if (type === 9) {
      const fr = new THREE.InstancedMesh(palm, palmMat, list.length), tr = new THREE.InstancedMesh(palmTrunk, palmTrunkMat, list.length);
      list.forEach(([x0, z0], i) => {
        const y = heightAt(x0, z0), h = 8 + rnd() * 3, lean = (rnd() - 0.5) * 0.12;
        e.set(lean, rnd() * 6.28, lean); q.setFromEuler(e);
        m.compose(p.set(x0, y, z0), q, s.set(1, h, 1)); tr.setMatrixAt(i, m);
        solid([x0, z0, 0.24], y - 0.2, y + h);
        const top = new THREE.Vector3(0, h, 0).applyQuaternion(q);
        e.set(0, rnd() * 6.28, 0); q.setFromEuler(e);
        m.compose(p.set(x0 + top.x, y + top.y, z0 + top.z), q, s.setScalar(0.9 + rnd() * 0.25)); fr.setMatrixAt(i, m);
        fr.setColorAt(i, c.set(PAL.palm).offsetHSL((rnd() - 0.5) * 0.03, 0, (rnd() - 0.5) * 0.08));
      });
      add(fr); add(tr);
      return;
    }
    const crown = protos[type], low = lowProtos[type]; if (!crown || !low) return;
    const cr = new THREE.InstancedMesh(crown, crownMat, list.length), tk = new THREE.InstancedMesh(trunk, trunkMat, list.length);
    const far = new THREE.InstancedMesh(low, crownMat, list.length);
    list.forEach(([x0, z0, r], i) => {
      const y = heightAt(x0, z0);
      const R = r * (0.95 + rnd() * 0.2), trunkH = Math.max(1.6, R * (type === 2 ? 0.9 : 0.75)) + rnd();
      e.set(0, rnd() * 6.28, 0); q.setFromEuler(e);
      m.compose(p.set(x0, y, z0), q, s.set(R * 0.35, trunkH + R * 0.4, R * 0.35)); tk.setMatrixAt(i, m);
      solid([x0, z0, 0.16 * R * 0.35], y - 0.2, y + trunkH);
      m.compose(p.set(x0, y + trunkH, z0), q, s.set(R, R * (type === 2 ? 1.1 : 0.95), R)); cr.setMatrixAt(i, m);
      const base = PAL.crowns[(rnd() * PAL.crowns.length) | 0];
      c.set(base).offsetHSL((rnd() - 0.5) * 0.04, (rnd() - 0.5) * 0.1, (rnd() - 0.5) * 0.1);
      if (type === 3 && rnd() < 0.12) c.set('#bf6a3e').offsetHSL((rnd() - 0.5) * 0.03, 0, (rnd() - 0.5) * 0.08); // gulmohar in bloom
      cr.setColorAt(i, c); far.setMatrixAt(i, m); far.setColorAt(i, c);
    });
    far.count = 0;
    add(cr); add(tk); add(far, false);
    const items = [];
    for (let i = 0; i < list.length; i++) {
      const [x0, z0] = list[i];
      cr.getMatrixAt(i, m); const crownM = m.clone();
      tk.getMatrixAt(i, m); const trunkM = m.clone();
      cr.getColorAt(i, c);
      items.push({ x: x0, z: z0, crownM, trunkM, col: c.clone() });
    }
    lod.push({ items, near: cr, far, trunk: tk, center: cr.boundingSphere.center.clone(), radius: cr.boundingSphere.radius });
    group.userData._lodDirty = true;
  });
  group.userData.use = s => { linked = s; };
  group.userData.arm = fn => { onMesh = fn; };
  // Each tree, not each chunk: a chunk's bounding sphere reaches the camera long before most of its trees do,
  // and that used to keep hundreds of full crowns in the shadow and colour passes. Close trees keep the
  // detailed crown and a trunk. The rest are the 20-triangle blob, which does not cast.
  const NEAR = 80, FAR = 460;
  let lx = 1e9, lz = 1e9;
  const flush = mesh => { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; };
  group.userData.updateLOD = cam => {
    const moved = (cam.x - lx) ** 2 + (cam.z - lz) ** 2 >= 36;
    if (!moved && !group.userData._lodDirty) return;
    group.userData._lodDirty = false;
    lx = cam.x; lz = cam.z;
    for (const c of lod) {
      const rough = Math.hypot(cam.x - c.center.x, cam.z - c.center.z) - c.radius;
      if (rough > FAR) {
        if (c.near.count || c.far.count || c.trunk.count) { c.near.count = c.far.count = c.trunk.count = 0; c.near.visible = c.far.visible = c.trunk.visible = false; }
        continue;
      }
      let n = 0, f = 0;
      for (const it of c.items) {
        const d2 = (it.x - cam.x) ** 2 + (it.z - cam.z) ** 2;
        if (d2 < NEAR * NEAR) {
          c.near.setMatrixAt(n, it.crownM); c.near.setColorAt(n, it.col);
          c.trunk.setMatrixAt(n, it.trunkM); n++;
        } else if (d2 < FAR * FAR) {
          c.far.setMatrixAt(f, it.crownM); c.far.setColorAt(f, it.col); f++;
        }
      }
      c.near.count = n; c.far.count = f; c.trunk.count = n;
      c.near.visible = n > 0; c.far.visible = f > 0; c.trunk.visible = n > 0;
      flush(c.near); flush(c.far); flush(c.trunk);
    }
  };
  return group;
}
