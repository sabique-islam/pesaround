import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ENV } from '../env.js';
import { asset } from '../url.js';
import { readKit } from './town.js';

// Ground cover around the camera: grass tufts, lantana scrub, rocks and reeds made in Blender
// (tools/blender/ground.py -> public/models/ground.glb), scattered by the mapped land cover. Points are sampled on
// a jittered 1 m grid per 25 m cell (cached), and skip roads, paving, courts, water and buildings. Each part is one
// InstancedMesh refilled when the camera crosses a cell; instances shrink away toward the edge of the radius
// instead of popping. Tufts and shrubs beside the camera keep the Blender mesh. Past NEAR they become a crossed
// card or a low blob, which is the same colour at that distance and a fraction of the triangles.

const CELL = 25, RADIUS = 115, FADE = 35;
const PARTS = ['grassDry', 'grassGreen', 'shrub', 'rockRed', 'rockGrey', 'reeds'];
// Chance per square metre of each part, by land cover. 'open' is ground no area covers (dry grass over red earth).
const DENSITY = {
  open: { grassDry: 0.12, grassGreen: 0.02, shrub: 0.004, rockRed: 0.003, rockGrey: 0.001 },
  scrub: { grassDry: 0.2, grassGreen: 0.02, shrub: 0.03, rockRed: 0.006, rockGrey: 0.003 },
  bare: { grassDry: 0.04, rockRed: 0.01, rockGrey: 0.004 },
  spoil: { grassDry: 0.03, rockRed: 0.015, rockGrey: 0.01 },
  grass: { grassDry: 0.03, grassGreen: 0.2 },
  field: { grassDry: 0.04, grassGreen: 0.025 },
  farm: { grassDry: 0.05, grassGreen: 0.2, shrub: 0.004 },
  wood: { grassDry: 0.08, grassGreen: 0.08, shrub: 0.025, rockGrey: 0.002 },
  wetland: { grassGreen: 0.15, reeds: 0.05, shrub: 0.004 },
  urban: { grassDry: 0.025, rockRed: 0.001 },
};
const NONE = new Set(['water', 'pool', 'court', 'bball', 'pave', 'parking', 'plaza']);
const MAX = { grassDry: 7000, grassGreen: 5000, shrub: 1200, rockRed: 600, rockGrey: 500, reeds: 1500 };
// How far the Blender mesh is worth it. Rocks are already a handful of triangles, so they stay as they are.
const NEAR = { grassDry: 78, grassGreen: 78, reeds: 60, shrub: 70, rockRed: 1e9, rockGrey: 1e9 };
const NEAR_CAP = { grassDry: 4500, grassGreen: 3600, shrub: 900, reeds: 1000, rockRed: 600, rockGrey: 500 };

function partBounds(pos) {
  let minY = Infinity, maxY = -Infinity, maxR = 0;
  for (let i = 0; i < pos.length; i += 3) {
    const y = pos[i + 1];
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    const r = Math.hypot(pos[i], pos[i + 2]);
    if (r > maxR) maxR = r;
  }
  return { minY, maxY, maxR: Math.max(maxR, 0.05) };
}
function meanColor(col) {
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < col.length; i += 3) { r += col[i]; g += col[i + 1]; b += col[i + 2]; n++; }
  return [r / (n || 1), g / (n || 1), b / (n || 1)];
}
/** Two crossed quads the size of the tuft, in its average colour. */
function tuftCard(pos, col) {
  const { minY, maxY, maxR } = partBounds(pos);
  const [r, g, b] = meanColor(col);
  const y0 = minY, y1 = Math.max(minY + 0.15, maxY);
  const P = [], N = [], C = [];
  const push = (x, y, z) => { P.push(x, y, z); N.push(0, 1, 0); C.push(r, g, b); };
  for (const a of [0.35, Math.PI / 2 + 0.35]) {
    const c = Math.cos(a) * maxR, s = Math.sin(a) * maxR;
    push(-c, y0, -s); push(-c, y1, -s); push(c, y1, s);
    push(-c, y0, -s); push(c, y1, s); push(c, y0, s);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  return geo;
}
function shrubBlob(pos, col) {
  const { minY, maxY, maxR } = partBounds(pos);
  const [r, g, b] = meanColor(col);
  const geo = new THREE.IcosahedronGeometry(1, 0);
  geo.scale(maxR, Math.max(0.15, (maxY - minY) / 2), maxR);
  geo.translate(0, (minY + maxY) / 2, 0);
  const n = geo.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.set([r, g, b], i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return geo;
}

const inside = (x, z, pts) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, zi] = pts[i], [xj, zj] = pts[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };

/** Polygons bucketed into 25 m cells, so a point test only looks at the few that can contain it. */
function polyIndex(polys) {
  const cells = new Map(), boxes = [];
  polys.forEach((p, i) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of p.pts) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
    boxes.push([x0, z0, x1, z1]); // kept for an O(1) reject before the full point-in-polygon walk
    for (let gx = Math.floor(x0 / CELL); gx <= Math.floor(x1 / CELL); gx++) for (let gz = Math.floor(z0 / CELL); gz <= Math.floor(z1 / CELL); gz++) {
      const k = gx * 100003 + gz; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(i);
    }
  });
  return { cells, polys, boxes };
}

/** Road segments in 25 m cells; near(x, z) is true on a road or its shoulder. */
function roadIndex(roads) {
  const cells = new Map();
  for (const r of roads) for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1], b = r.pts[i], pad = r.w / 2 + 2;
    for (let gx = Math.floor((Math.min(a[0], b[0]) - pad) / CELL); gx <= Math.floor((Math.max(a[0], b[0]) + pad) / CELL); gx++)
      for (let gz = Math.floor((Math.min(a[1], b[1]) - pad) / CELL); gz <= Math.floor((Math.max(a[1], b[1]) + pad) / CELL); gz++) {
        const k = gx * 100003 + gz; if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push([a, b, r.w / 2 + (r.kind === 'footway' || r.kind === 'path' ? 0.4 : 1.2),
          Math.min(a[0], b[0]) - pad, Math.min(a[1], b[1]) - pad, Math.max(a[0], b[0]) + pad, Math.max(a[1], b[1]) + pad]);
      }
  }
  return (x, z) => {
    for (const [a, b, hw, x0, z0, x1, z1] of cells.get(Math.floor(x / CELL) * 100003 + Math.floor(z / CELL)) ?? []) {
      if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
      if (Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < hw) return true;
    }
    return false;
  };
}

// kind: 'grass' | 'reed' (swaying blades, backlit glow, dry seed-head tips on grass) or 'hard' (shrubs, rocks).
// Gusts travel across the ground in bands — phase from world xz — so a wave visibly runs through the grass,
// with a smaller per-tuft flutter on top. Backlit blades glow where the sun shines through them toward the
// camera, like the tree foliage.
function coverMaterial(kind) {
  const sway = kind !== 'hard';
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: sway ? THREE.DoubleSide : THREE.FrontSide });
  m.customProgramCacheKey = () => `cover-${kind}`;
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = ENV.uTime;
    if (sway) { sh.uniforms.uSunDir = ENV.uSunDir; sh.uniforms.uSunCol = ENV.uSunCol; sh.uniforms.uNight = ENV.uNight; }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;${sway ? ' varying vec3 vCovW; varying float vCovY;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 base = instanceMatrix[3].xyz;
        float fade = 1.0 - smoothstep(${(RADIUS - FADE).toFixed(1)}, ${RADIUS.toFixed(1)}, distance(base.xz, cameraPosition.xz));
        transformed *= fade;
        ${sway ? `vCovY = position.y;
        float gust = pow(0.5 + 0.5 * sin(dot(base.xz, vec2(0.11, 0.075)) - uTime * 1.7), 2.0);
        float hgt = max(position.y, 0.0);
        float bend = hgt * 0.085 * (0.3 + 1.05 * gust) + sin(uTime * 1.9 + base.x * 0.31 + base.z * 0.17) * hgt * 0.03;
        transformed.xz += vec2(0.83, 0.55) * bend;
        transformed.z += cos(uTime * 1.5 + base.z * 0.29 + base.x * 0.11) * hgt * 0.025;
        vCovW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;` : ''}`);
    if (sway) {
      // Blades are drawn from both sides but keep their upward normal on the back face too, so none turn black.
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <normal_fragment_begin>',
          THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''))
        .replace('#include <common>', `#include <common>
          uniform vec3 uSunDir, uSunCol; uniform float uNight; varying vec3 vCovW; varying float vCovY;
          float ch(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float cn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(ch(i), ch(i + vec2(1, 0)), f.x), mix(ch(i + vec2(0, 1)), ch(i + vec2(1, 1)), f.x), f.y); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.rgb *= mix(0.72, 1.06, smoothstep(0.0, ${kind === 'reed' ? '0.9' : '0.35'}, vCovY));
          ${kind === 'grass' ? `float seed = smoothstep(0.16, 0.48, vCovY) * smoothstep(0.45, 0.75, cn(vCovW.xz * 1.7)) * 0.65;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.52, 0.38, 0.14), seed);` : ''}`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          vec3 toCam = normalize(vCovW - cameraPosition);
          float through = pow(max(dot(toCam, uSunDir), 0.0), 4.0) * 0.55 + pow(max(dot(toCam, uSunDir), 0.0), 2.0) * 0.12;
          float tipGlow = smoothstep(0.05, ${kind === 'reed' ? '1.2' : '0.4'}, vCovY);
          totalEmissiveRadiance += diffuseColor.rgb * uSunCol * through * tipGlow * (1.0 - uNight) * step(0.0, uSunDir.y);`);
    }
  };
  return m;
}

export function buildCover(world, heightAt) {
  const group = new THREE.Group(); group.name = 'cover';
  const areas = (world.areas ?? []).map(a => ({ kind: a.kind, pts: a.pts, area: Math.abs(a.pts.reduce((s, p, i, P) => s + P[(i + P.length - 1) % P.length][0] * p[1] - p[0] * P[(i + P.length - 1) % P.length][1], 0) / 2) }));
  areas.sort((a, b) => a.area - b.area);           // the smallest area containing a point decides its cover
  const A = polyIndex(areas);
  const B = polyIndex(world.buildings);
  const P = polyIndex((world.features?.prims ?? []).filter(p => p[0] === 'p').map(p => ({ pts: p[1] })));
  const onRoad = roadIndex((world.roads ?? []).filter(r => r.kind !== 'motorway'));
  const hit = (I, x, z) => (I.cells.get(Math.floor(x / CELL) * 100003 + Math.floor(z / CELL)) ?? [])
    .find(i => { const b = I.boxes[i]; return x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3] && inside(x, z, I.polys[i].pts); });
  const [bx0, bz0, bx1, bz1] = world.bounds;

  const cache = new Map();
  /** Instances in one cell: per part, a flat list of [x, y, z, yaw, scale, tint]. */
  function cell(gx, gz) {
    const key = gx * 100003 + gz;
    if (cache.has(key)) return cache.get(key).out;
    const out = {}; for (const n of PARTS) out[n] = [];
    let s = (key * 2654435761) >>> 0 || 1; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < CELL; i++) for (let j = 0; j < CELL; j++) {
      const x = gx * CELL + i + rnd(), z = gz * CELL + j + rnd();
      const roll = rnd();
      if (x < bx0 || x > bx1 || z < bz0 || z > bz1) continue;
      const ai = hit(A, x, z), kind = ai === undefined ? 'open' : areas[ai].kind;
      if (NONE.has(kind)) continue;
      const d = DENSITY[kind] ?? DENSITY.open;
      // Clumping: low-frequency noise thins cover in patches so it doesn't read as an even carpet.
      const clump = 0.35 + 0.65 * Math.max(0, Math.sin(x * 0.11 + Math.sin(z * 0.07) * 2) * Math.cos(z * 0.09 + x * 0.03) + 0.4);
      let acc = 0, part = null;
      for (const n in d) { acc += d[n] * (n === 'rockRed' || n === 'rockGrey' ? 1 : clump); if (roll < acc) { part = n; break; } }
      if (!part || onRoad(x, z) || hit(B, x, z) !== undefined || hit(P, x, z) !== undefined) continue;
      out[part].push(x, heightAt(x, z), z, rnd() * Math.PI * 2, 0.7 + rnd() * 0.6, 0.85 + rnd() * 0.3);
    }
    cache.set(key, { gx, gz, out });
    return out;
  }
  // The sampled-cell cache grew for the whole session (a full tour is ~4,600
  // cells of instance lists). Keep a generous ring around the camera and drop
  // the rest; returning regenerates deterministically from the same seed.
  function trimCache(cx, cz) {
    if (cache.size <= 700) return;
    for (const [key, c] of cache)
      if (Math.hypot((c.gx + 0.5) * CELL - cx, (c.gz + 0.5) * CELL - cz) > 320) cache.delete(key);
  }

  let meshes = null, lastKey = null;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), scl = new THREE.Vector3(), col = new THREE.Color();
  const farMeshes = {};
  function place(mesh, n, i, L) {
    q.setFromAxisAngle(up, L[i + 3]); pos.set(L[i], L[i + 1], L[i + 2]); scl.setScalar(L[i + 4]);
    mesh.setMatrixAt(n, m4.compose(pos, q, scl));
    // Tint: brightness from the cell sampler, plus a warm/cool hue swing hashed from position so neighbouring
    // tufts differ; the warmest few read as dried-out patches.
    const t = L[i + 5], hx = Math.sin(L[i] * 12.9898 + L[i + 2] * 78.233) * 43758.5453, h = hx - Math.floor(hx);
    const warm = (h - 0.5) * 0.24, dry = h > 0.86 ? 1 : 0;
    mesh.setColorAt(n, col.setRGB(t * (1 + warm + dry * 0.12), t * (1 + warm * 0.25 - dry * 0.02), t * (1 - warm * 0.9 - dry * 0.28)));
  }
  function refill(cx, cz) {
    const gx0 = Math.floor((cx - RADIUS) / CELL), gx1 = Math.floor((cx + RADIUS) / CELL), gz0 = Math.floor((cz - RADIUS) / CELL), gz1 = Math.floor((cz + RADIUS) / CELL);
    const count = {}, farCount = {};
    for (const n of PARTS) { count[n] = 0; farCount[n] = 0; }
    const near = [];
    for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
      const d = Math.hypot((gx + 0.5) * CELL - cx, (gz + 0.5) * CELL - cz);
      if (d <= RADIUS + CELL * 0.71) near.push([d, gx, gz]);
    }
    near.sort((a, b) => a[0] - b[0]);            // nearest first, so a full budget drops the far edge
    const cap = n => Math.min(MAX[n], NEAR_CAP[n] ?? MAX[n]);
    for (const [, gx, gz] of near) {
      const c = cell(gx, gz);
      for (const n of PARTS) {
        const mesh = meshes[n], far = farMeshes[n], L = c[n];
        if (!mesh) continue;
        const lim = NEAR[n] ?? 24;
        for (let i = 0; i < L.length; i += 6) {
          const close = (L[i] - cx) ** 2 + (L[i + 2] - cz) ** 2 < lim * lim;
          if (close && count[n] < cap(n)) place(mesh, count[n]++, i, L);
          else if (far && farCount[n] < MAX[n]) place(far, farCount[n]++, i, L);
          else if (!far && count[n] < MAX[n]) place(mesh, count[n]++, i, L);
        }
      }
    }
    // Ranged upload: capacities total 25,800 instances but a refill places
    // ~3,000, so a full-buffer needsUpdate shipped ~2 MB to the GPU per cell
    // crossing for ~0.2 MB of live matrices.
    const flush = (mesh, n) => {
      if (!mesh) return; mesh.count = n;
      const m = mesh.instanceMatrix; m.clearUpdateRanges(); m.addUpdateRange(0, n * 16); m.needsUpdate = true;
      if (mesh.instanceColor) { const c = mesh.instanceColor; c.clearUpdateRanges(); c.addUpdateRange(0, n * 3); c.needsUpdate = true; }
    };
    for (const n of PARTS) { flush(meshes[n], count[n]); flush(farMeshes[n], farCount[n]); }
  }

  new GLTFLoader().loadAsync(asset('models/ground.glb')).then(g => {
    const kit = readKit(g.scene), grassMat = coverMaterial('grass'), reedMat = coverMaterial('reed'), hard = coverMaterial('hard');
    meshes = {};
    const add = (mesh, name) => {
      mesh.setColorAt(0, col.setScalar(1));
      mesh.count = 0; mesh.frustumCulled = false; mesh.name = name;
      group.add(mesh);
    };
    for (const n of PARTS) {
      const k = kit[n]; if (!k) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(k.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(k.nrm, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(k.col, 3));
      const blades = n.startsWith('grass') || n === 'reeds';
      if (blades) {
        // Grass lit like the ground it grows from: normals point up, so tufts don't flicker light and dark.
        const nr = geo.attributes.normal; for (let i = 0; i < nr.count; i++) nr.setXYZ(i, 0, 1, 0);
      }
      const mat = blades ? (n === 'reeds' ? reedMat : grassMat) : hard;
      const mesh = new THREE.InstancedMesh(geo, mat, Math.min(MAX[n], NEAR_CAP[n] ?? MAX[n]));
      mesh.receiveShadow = true; mesh.castShadow = n === 'shrub';
      add(mesh, `cover-${n}`); meshes[n] = mesh;
      if (blades) {
        const far = new THREE.InstancedMesh(tuftCard(k.pos, k.col), mat, MAX[n]);
        far.receiveShadow = false; far.castShadow = false;
        add(far, `cover-${n}-far`); farMeshes[n] = far;
      } else if (n === 'shrub') {
        const far = new THREE.InstancedMesh(shrubBlob(k.pos, k.col), hard, MAX[n]);
        far.receiveShadow = false; far.castShadow = false;
        add(far, `cover-${n}-far`); farMeshes[n] = far;
      }
    }
    lastKey = null;
  }, err => console.warn('ground kit:', err?.message ?? err));

  /** Call every frame with the camera position; refills only when the camera enters another cell. */
  group.userData.update = p => {
    if (!meshes) return;
    const key = `${Math.floor(p.x / CELL)},${Math.floor(p.z / CELL)}`;
    if (key === lastKey) return;
    lastKey = key; refill(p.x, p.z); trimCache(p.x, p.z);
  };
  group.userData.cacheSize = () => cache.size;
  return group;
}
