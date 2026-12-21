import * as THREE from 'three';
import { PAL } from '../palette.js';
import { ENV } from '../env.js';
import { loadAround } from './stream.js';

// Tree prototypes. Positions and crown sizes come from canopy detected in imagery at bake time (type 0-3), palms
// are hand placed (type 9). Each prototype is instanced per ~200 m chunk so chunks frustum-cull and shadow-cull.

// Near crowns get extra small satellite blobs (detail 0, 20 tris each) around the main masses so the
// silhouette breaks up instead of reading as one smooth lollipop. Far crowns keep the main blobs only.
function crown(blobs, seed, detail = 1, sats = null) {
  const parts = [];
  let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const entries = blobs.map(b => [...b, detail, 0.3]);
  if (sats) for (const b of sats) entries.push([...b, 0, 0.46]);
  for (const [x, y, z, r, sy, det, amp] of entries) {
    const g = new THREE.IcosahedronGeometry(r, det);
    const p = g.attributes.position, jit = new Map(), off = rnd();
    for (let i = 0; i < p.count; i++) {
      // Jitter keyed by vertex position so the shared corners of neighbouring faces move together (no cracks).
      const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
      if (!jit.has(key)) jit.set(key, 1 + (((Math.sin(jit.size * 12.9898 + off * 78.233) * 43758.5453) % 1 + 1) % 1 - 0.5) * amp);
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
// Foliage: leafy light-and-shadow breakup from 3D noise (fine speckle close up, faded with distance so it
// cannot shimmer), occasional yellowed dry patches, darker toward the crown's underside and core, a sunlit
// glow where light comes through the leaves toward the camera plus a sun-side rim, and wind gusts that travel
// across the canopy in bands (phase from world position) with a smaller per-crown flutter on top.
function foliageMaterial() {
  const m = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  m.customProgramCacheKey = () => 'foliage';
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = ENV.uTime; sh.uniforms.uSunDir = ENV.uSunDir; sh.uniforms.uSunCol = ENV.uSunCol; sh.uniforms.uNight = ENV.uNight;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; varying vec3 vLeafW; varying vec3 vLeafN; varying vec2 vLeafSeed; varying float vLeafY;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vLeafY = position.y;
        #ifdef USE_INSTANCING
          vec2 ipos = instanceMatrix[3].xz;
          vLeafN = normalize(mat3(instanceMatrix) * objectNormal);
        #else
          vec2 ipos = vec2(0.0);
          vLeafN = objectNormal;
        #endif
        vLeafSeed = ipos;
        float gust = pow(0.5 + 0.5 * sin(dot(ipos, vec2(0.085, 0.058)) - uTime * 1.75), 2.0);
        float hgt = max(position.y, 0.0);
        float bend = (0.38 * gust + 0.16 * sin(uTime * 1.35 + dot(ipos, vec2(0.31, 0.23)) + position.z * 1.7)) * hgt * 0.05;
        float flutter = sin(uTime * 2.7 + ipos.x * 0.7 + ipos.y * 0.9 + position.x * 3.1 + position.z * 2.7) * 0.011 * hgt;
        transformed.xz += vec2(0.83, 0.55) * bend + vec2(flutter, flutter * 0.7);
        #ifdef USE_INSTANCING
          vLeafW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #else
          vLeafW = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uSunDir, uSunCol; uniform float uNight; varying vec3 vLeafW; varying vec3 vLeafN; varying vec2 vLeafSeed; varying float vLeafY;
        float lh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float ln(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(lh(i), lh(i + vec3(1,0,0)), f.x), mix(lh(i + vec3(0,1,0)), lh(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(lh(i + vec3(0,0,1)), lh(i + vec3(1,0,1)), f.x), mix(lh(i + vec3(0,1,1)), lh(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float fd = length(cameraPosition - vLeafW);
        float detail = 1.0 - smoothstep(40.0, 160.0, fd);
        float fineD = 1.0 - smoothstep(10.0, 55.0, fd);
        // Each ln() is 8 hashes: skip the leaf/fine fields once their fade reaches zero (averages
        // substituted, so near crowns are unchanged and far crowns save 3 of 5 noise evaluations).
        float leaf = 0.5, clump = 0.5;
        if (detail > 0.001) { leaf = ln(vLeafW * 2.3) * 0.6 + ln(vLeafW * 6.1) * 0.4; clump = ln(vLeafW * 0.7); }
        diffuseColor.rgb *= mix(1.0, 0.60 + 0.64 * leaf, detail) * (0.80 + 0.34 * clump);
        if (fineD > 0.001) diffuseColor.rgb *= mix(1.0, 0.70 + 0.58 * ln(vLeafW * 16.0), fineD * 0.85);
        float dryN = ln(vec3(vLeafW.x * 0.32 + vLeafSeed.x * 0.017, vLeafW.y * 0.32, vLeafW.z * 0.32 + vLeafSeed.y * 0.017));
        float dry = smoothstep(0.72, 0.88, dryN) * 0.32 * (0.55 + 0.45 * leaf);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.33, 0.12) * (0.65 + 0.55 * leaf), dry);
        diffuseColor.rgb *= mix(0.55, 1.08, smoothstep(0.05, 1.1, vLeafY));
        float leafGlow = 0.6 + 0.75 * leaf;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 toCam = normalize(vLeafW - cameraPosition);
        float sunAmt = (1.0 - uNight) * step(0.0, uSunDir.y);
        float through = pow(max(dot(toCam, uSunDir), 0.0), 5.0) * 0.8 + pow(max(dot(toCam, uSunDir), 0.0), 2.0) * 0.18;
        vec3 leafN = normalize(vLeafN);
        float rim = pow(1.0 - max(dot(leafN, -toCam), 0.0), 3.0) * max(dot(leafN, uSunDir), 0.0);
        totalEmissiveRadiance += diffuseColor.rgb * uSunCol * (through * leafGlow + rim * 0.4) * sunAmt;`);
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

// Unit-sized crowns (radius ~1) sitting with their base at y = 0; scaled per instance. The second list is
// near-only satellite blobs that break up the silhouette.
const PROTOS = [
  { seed: 5, main: [[0, 0.55, 0, 0.75, 0.62], [0.45, 0.5, 0.15, 0.55, 0.6], [-0.4, 0.5, -0.2, 0.55, 0.6], [0.05, 0.8, -0.35, 0.5, 0.6]],
    sat: [[0.72, 0.64, -0.3, 0.34, 0.6], [-0.68, 0.68, 0.35, 0.32, 0.6], [0.15, 0.95, 0.45, 0.36, 0.62], [-0.2, 0.38, 0.62, 0.3, 0.55], [0.55, 0.4, -0.55, 0.3, 0.55]] }, // rain tree: wide, flat
  { seed: 9, main: [[0, 0.8, 0, 0.8, 0.95], [0.25, 1.15, 0.15, 0.55, 0.9]],
    sat: [[-0.62, 0.95, 0.25, 0.38, 0.9], [0.66, 0.7, -0.3, 0.36, 0.85], [0.05, 1.45, -0.2, 0.34, 0.85], [-0.3, 0.45, -0.55, 0.32, 0.8]] }, // mango / neem: round
  { seed: 13, main: [[0, 1.0, 0, 0.55, 1.9], [0.1, 1.7, 0.05, 0.4, 1.4]],
    sat: [[0.42, 0.75, 0.15, 0.3, 1.3], [-0.4, 1.25, -0.1, 0.28, 1.25], [0.3, 1.95, -0.25, 0.26, 1.1]] }, // tall columnar
  { seed: 17, main: [[0, 0.45, 0, 0.85, 0.45], [0.5, 0.42, 0.3, 0.5, 0.45], [-0.5, 0.42, 0.2, 0.5, 0.45]],
    sat: [[0.85, 0.55, -0.35, 0.34, 0.45], [-0.85, 0.52, -0.3, 0.33, 0.45], [0.1, 0.68, 0.55, 0.36, 0.45], [-0.15, 0.6, -0.65, 0.32, 0.45]] }, // gulmohar: umbrella
];

// --- Trunks -----------------------------------------------------------------------------------------------
// Unit-height trunk (y 0..1) scaled per instance as before: xz by 0.35 * crown radius, y by trunk height
// plus a bite into the crown, so branch spread is written wide in unit space to land at a natural angle
// after that anisotropic scale. One merged geometry: bent tapered trunk, primary branches with a twig or
// two, and root-flare fins. Vertex colours carry the dark base / lighter branch ramp for the bark shader.
function tube(parts, pts, radii, sides, col0, col1) {
  const rings = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
    const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
    const ref = Math.abs(ty) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let nx = ref[1] * tz - ref[2] * ty, ny = ref[2] * tx - ref[0] * tz, nz = ref[0] * ty - ref[1] * tx;
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    const mx = ty * nz - tz * ny, my = tz * nx - tx * nz, mz = tx * ny - ty * nx;
    const ring = [];
    for (let j = 0; j < sides; j++) {
      const a2 = (j / sides) * Math.PI * 2 + i * 0.35, ca = Math.cos(a2), sa = Math.sin(a2);
      const dx = nx * ca + mx * sa, dy = ny * ca + my * sa, dz = nz * ca + mz * sa;
      ring.push({ p: [p[0] + dx * radii[i], p[1] + dy * radii[i], p[2] + dz * radii[i]], n: [dx, dy, dz] });
    }
    return ring;
  });
  const colAt = i => { const t = i / (pts.length - 1); return col0 + (col1 - col0) * t; };
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < sides; j++) {
    const j2 = (j + 1) % sides;
    for (const [ring, jj] of [[i, j], [i + 1, j], [i + 1, j2], [i, j], [i + 1, j2], [i, j2]]) {
      const v = rings[ring][jj];
      parts.pos.push(...v.p); parts.nor.push(...v.n);
      const c = colAt(ring); parts.col.push(c, c, c);
    }
  }
}
function partsGeometry(parts) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(parts.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(parts.nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(parts.col, 3));
  return g;
}
/** kind: 0 wide-spreading (rain tree / gulmohar), 1 round (mango), 2 narrow upright (columnar). */
function trunkGeometry(kind) {
  const parts = { pos: [], nor: [], col: [] };
  const bend = kind === 2 ? 0.05 : 0.13;
  tube(parts,
    [[0, -0.02, 0], [0, 0.06, 0], [bend * 0.35, 0.35, 0.01], [bend * 0.75, 0.65, 0.02], [bend, 1.0, 0.03]],
    [0.21, 0.145, 0.115, 0.09, 0.05], 6, 0.6, 1.0);
  // Root flare: five thin fins running out from the base.
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.4, dx = Math.cos(a), dz = Math.sin(a), tx = -dz * 0.04, tz = dx * 0.04;
    const top = [dx * 0.1, 0.17, dz * 0.1], out = [dx * 0.3, -0.02, dz * 0.3], inn = [dx * 0.07, -0.02, dz * 0.07];
    const quad = (A, B, C, D, n) => { for (const P of [A, B, C, A, C, D]) { parts.pos.push(...P); parts.nor.push(...n); parts.col.push(0.55, 0.55, 0.55); } };
    const off = (P, s) => [P[0] + tx * s, P[1], P[2] + tz * s];
    quad(off(top, 1), off(out, 1), off(inn, 1), off(top, 1), [-dz, 0, dx]);
    quad(off(out, -1), off(top, -1), off(inn, -1), off(out, -1), [dz, 0, -dx]);
    quad(off(top, -1), off(top, 1), off(out, 1), off(out, -1), [dx * 0.5, 0.85, dz * 0.5]);
  }
  const conf = [
    { n: 5, spread: 1.3, y0: 0.42, y1: 0.9, r: 0.085 },
    { n: 4, spread: 0.95, y0: 0.5, y1: 1.0, r: 0.08 },
    { n: 3, spread: 0.52, y0: 0.55, y1: 1.05, r: 0.07 },
  ][kind];
  let s = 31 + kind * 17; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < conf.n; i++) {
    const a = (i / conf.n) * Math.PI * 2 + rnd() * 0.9, dx = Math.cos(a), dz = Math.sin(a);
    const y0 = conf.y0 + rnd() * 0.18, sp = conf.spread * (0.8 + rnd() * 0.45), y1 = conf.y1 + (rnd() - 0.5) * 0.12;
    const bx = bend * y0;
    const p0 = [bx, y0, 0.01], p1 = [bx + dx * sp * 0.45, y0 + (y1 - y0) * 0.45, 0.01 + dz * sp * 0.45];
    const p2 = [bx + dx * sp, y1, 0.01 + dz * sp];
    tube(parts, [p0, p1, p2], [conf.r, conf.r * 0.62, conf.r * 0.28], 5, 0.85, 1.05);
    if (i % 2 === 0) { // a twig forking off the branch, angled away and up into the crown
      const a2 = a + (rnd() < 0.5 ? -0.7 : 0.7), ex = Math.cos(a2), ez = Math.sin(a2);
      tube(parts, [p1, [p1[0] + ex * sp * 0.3, p1[1] + (y1 - y0) * 0.4, p1[2] + ez * sp * 0.3],
        [p1[0] + ex * sp * 0.55, y1 + 0.06, p1[2] + ez * sp * 0.55]], [conf.r * 0.45, conf.r * 0.3, conf.r * 0.14], 4, 0.95, 1.1);
    }
  }
  return partsGeometry(parts);
}
// Bark: vertical fissure streaks from vertically-stretched world noise, a dark foot, and a mossy tint on
// the shaded side low down. Fine detail fades with distance. (Custom injection rather than surface.js
// grain: the streaks need anisotropic world noise, which triplanar grain cannot give.)
const BARK_GLSL = `
  float bh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float bn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(bh(i), bh(i + vec3(1,0,0)), f.x), mix(bh(i + vec3(0,1,0)), bh(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(bh(i + vec3(0,0,1)), bh(i + vec3(1,0,1)), f.x), mix(bh(i + vec3(0,1,1)), bh(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
function barkMaterial() {
  const m = new THREE.MeshLambertMaterial({ color: PAL.trunk, vertexColors: true });
  m.customProgramCacheKey = () => 'bark';
  m.onBeforeCompile = sh => {
    sh.uniforms.uSunDir = ENV.uSunDir;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBarkW; varying vec3 vBarkN; varying float vBarkY;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vBarkY = position.y;
        #ifdef USE_INSTANCING
          vBarkW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
          vBarkN = normalize(mat3(instanceMatrix) * objectNormal);
        #else
          vBarkW = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vBarkN = objectNormal;
        #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uSunDir; varying vec3 vBarkW; varying vec3 vBarkN; varying float vBarkY; ${BARK_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float bfade = 1.0 - smoothstep(25.0, 75.0, length(cameraPosition - vBarkW));
        float streak = bn(vec3(vBarkW.x * 9.0, vBarkW.y * 0.9, vBarkW.z * 9.0));
        float fiss = smoothstep(0.40, 0.50, streak) * smoothstep(0.64, 0.54, streak);
        diffuseColor.rgb *= mix(1.0, 0.58 + 0.55 * streak, 0.35 + 0.65 * bfade);
        diffuseColor.rgb *= 1.0 - fiss * 0.45 * bfade;
        if (bfade > 0.001) diffuseColor.rgb *= mix(1.0, 0.82 + 0.36 * bn(vBarkW * vec3(26.0, 4.0, 26.0)), bfade);
        diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(0.0, 0.22, vBarkY));
        vec2 sunXZ = uSunDir.xz; float sunLen = max(length(sunXZ), 0.001);
        float shadeSide = smoothstep(0.15, -0.55, dot(normalize(vBarkN.xz + vec2(0.0001)), sunXZ / sunLen));
        float moss = shadeSide * smoothstep(0.55, 0.78, bn(vBarkW * 2.2)) * (1.0 - smoothstep(0.12, 0.45, vBarkY)) * 0.55;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.16, 0.05), moss);`);
  };
  return m;
}
// Palm trunk: ringed bands up the stem (spacing in metres, from the instance's height scale), vertical
// streaking and a dark foot, over a slightly bent, top-bulged stem.
function palmTrunkMaterial() {
  const m = new THREE.MeshLambertMaterial({ color: PAL.palmTrunk, vertexColors: true });
  m.customProgramCacheKey = () => 'palm-trunk';
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPalmW; varying float vPalmY; varying float vPalmLocalY;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vPalmLocalY = position.y;
        #ifdef USE_INSTANCING
          vPalmY = position.y * length(instanceMatrix[1].xyz);
          vPalmW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #else
          vPalmY = position.y;
          vPalmW = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vPalmW; varying float vPalmY; varying float vPalmLocalY; ${BARK_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float pfade = 1.0 - smoothstep(30.0, 85.0, length(cameraPosition - vPalmW));
        float ring = sin(vPalmY * 22.0 + bn(vPalmW * 3.0) * 2.5);
        diffuseColor.rgb *= 1.0 - smoothstep(0.5, 0.95, ring) * 0.38 * (0.3 + 0.7 * pfade);
        diffuseColor.rgb *= mix(1.0, 0.80 + 0.40 * bn(vec3(vPalmW.x * 12.0, vPalmW.y * 1.5, vPalmW.z * 12.0)), pfade);
        diffuseColor.rgb *= mix(0.6, 1.0, smoothstep(0.0, 0.14, vPalmLocalY));`);
  };
  return m;
}
function palmTrunkGeometry() {
  const parts = { pos: [], nor: [], col: [] };
  tube(parts,
    [[0, -0.02, 0], [0.02, 0.25, 0], [0.07, 0.55, 0.01], [0.14, 0.85, 0.02], [0.2, 1.0, 0.03]],
    [0.26, 0.2, 0.175, 0.16, 0.2], 7, 0.75, 1.05);
  return partsGeometry(parts);
}

// Feathered palm crown: each frond is a rachis strip with leaflet triangles angled forward and drooping
// off it, leaving notched gaps between leaflets. Fronds come in tiers (upright spears, arched mid fronds,
// drooping lower ones) at golden-angle spacing. Vertex colours shade the midrib dark and tips yellow-green;
// the instance colour still sets the overall palm green.
function palmGeometry() {
  const pos = [], col = [];
  const tri = (A, B, C, ca, cb, cc) => { pos.push(...A, ...B, ...C); col.push(...ca, ...cb, ...cc); };
  const hash = i => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const n = 14, segs = 11;
  for (let i = 0; i < n; i++) {
    const tier = i < 2 ? 0 : i < 7 ? 1 : i < 11 ? 2 : 3; // spear, upper, mid, lower
    const a = i * 2.39996 + hash(i) * 0.35, ca = Math.cos(a), sa = Math.sin(a);
    const L = [2.6, 3.2, 3.9, 3.6][tier] * (0.9 + hash(i + 40) * 0.25);
    const lift = [1.9, 1.15, 0.75, 0.35][tier], droop = [0.7, 1.15, 1.9, 2.6][tier];
    const leafLen = [0.45, 0.8, 1.0, 0.9][tier];
    const tone = 0.85 + hash(i + 80) * 0.3;
    const rachis = [];
    for (let sIdx = 0; sIdx <= segs; sIdx++) {
      const t = sIdx / segs;
      rachis.push([ca * t * L, lift * Math.sin(t * Math.PI * 0.85) - droop * t * t, sa * t * L]);
    }
    const dark = [0.5 * tone, 0.58 * tone, 0.34 * tone];
    for (let sIdx = 0; sIdx < segs; sIdx++) {
      const t = (sIdx + 0.5) / segs, B0 = rachis[sIdx], B1 = rachis[sIdx + 1];
      // Rachis strip, tapering.
      const w0 = 0.045 * (1 - sIdx / segs * 0.7), w1 = 0.045 * (1 - (sIdx + 1) / segs * 0.7);
      const l0 = [B0[0] - sa * w0, B0[1], B0[2] + ca * w0], r0 = [B0[0] + sa * w0, B0[1], B0[2] - ca * w0];
      const l1 = [B1[0] - sa * w1, B1[1], B1[2] + ca * w1], r1 = [B1[0] + sa * w1, B1[1], B1[2] - ca * w1];
      tri(l0, r0, r1, dark, dark, dark); tri(l0, r1, l1, dark, dark, dark);
      // Leaflets both sides: longest mid-frond, angled toward the tip, drooping more near the end.
      const ll = leafLen * Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.95)), 0.7) * (0.85 + hash(i * 31 + sIdx) * 0.3);
      if (ll < 0.08) continue;
      const mid = [(B0[0] + B1[0]) / 2, (B0[1] + B1[1]) / 2, (B0[2] + B1[2]) / 2];
      const tipC = [1.1 * tone, 1.04 * tone, 0.7 * tone];
      for (const side of [-1, 1]) {
        const tip = [
          mid[0] + (-sa * side) * ll + ca * ll * 0.42,
          mid[1] - ll * (0.3 + 0.4 * t) + 0.06,
          mid[2] + (ca * side) * ll + sa * ll * 0.42,
        ];
        tri(B0, B1, tip, dark, dark, tipC);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
// The bits under the fronds, in true colours (so no instance tint): a crown bulb hiding the frond origins,
// a skirt of dead hanging fronds, and a cluster of coconuts. Same instance matrix as the fronds.
function palmExtrasGeometry() {
  const pos = [], col = [];
  const tri = (A, B, C, c) => { pos.push(...A, ...B, ...C); col.push(...c, ...c, ...c); };
  const hash = i => { const x = Math.sin(i * 269.5 + 183.3) * 43758.5453; return x - Math.floor(x); };
  for (let i = 0; i < 8; i++) { // dead skirt
    const a = (i / 8) * Math.PI * 2 + hash(i) * 0.5, ca = Math.cos(a), sa = Math.sin(a);
    const len = 1.2 + hash(i + 9) * 0.6, shade = 0.8 + hash(i + 20) * 0.45;
    const c = [0.19 * shade, 0.105 * shade, 0.04 * shade];
    let prev = null;
    for (let sIdx = 0; sIdx <= 4; sIdx++) {
      const t = sIdx / 4, r = 0.16 + 0.5 * Math.sin(t * 1.25), y = -0.1 - len * Math.pow(t, 1.25);
      const w = 0.15 * (1 - t * 0.8);
      const ctr = [ca * r, y, sa * r];
      const l = [ctr[0] - sa * w, y, ctr[2] + ca * w], rgt = [ctr[0] + sa * w, y, ctr[2] - ca * w];
      if (prev) { tri(prev.l, prev.r, rgt, c); tri(prev.l, rgt, l, c); }
      prev = { l, r: rgt };
    }
  }
  const blob = (cx, cy, cz, r, sy, c) => {
    const g = new THREE.IcosahedronGeometry(r, 0), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i) + cx, p.getY(i) * sy + cy, p.getZ(i) + cz);
      const v = 0.85 + hash(i + cx * 91) * 0.3;
      col.push(c[0] * v, c[1] * v, c[2] * v);
    }
  };
  blob(0, -0.08, 0, 0.34, 0.85, [0.11, 0.14, 0.045]); // crown bulb
  for (let i = 0; i < 6; i++) { // coconuts
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const ripe = hash(i + 50) < 0.35;
    blob(Math.cos(a) * 0.24, -0.34 - hash(i + 60) * 0.12, Math.sin(a) * 0.24, 0.15 + hash(i + 70) * 0.05, 1.15,
      ripe ? [0.16, 0.09, 0.03] : [0.24, 0.31, 0.04]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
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
  const trunkMat = barkMaterial();
  const palmMat = new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: true, side: THREE.DoubleSide });
  // Leaflets keep their upward normal on the back face too, so frond undersides don't turn black.
  palmMat.customProgramCacheKey = () => 'palm-frond';
  palmMat.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
  };
  const palmTrunkMat = palmTrunkMaterial();
  const protos = PROTOS.map(p => crown(p.main, p.seed, 1, p.sat)), lowProtos = PROTOS.map(p => crown(p.main, p.seed, 0));
  const lod = [];
  const trunks = [trunkGeometry(0), trunkGeometry(1), trunkGeometry(2), trunkGeometry(0)];
  const palm = palmGeometry();
  const palmExtras = palmExtrasGeometry();
  const palmTrunk = palmTrunkGeometry();

  // Exclusion zones: baked canopy positions that grew through the petrol
  // forecourts/canopies, the pool, flyover decks, the entrance arch and the
  // Boys Hostel sign are dropped. Crown radius scales with t[2], so margins do.
  const segDist = (px, pz, a, b) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / l2));
    return Math.hypot(px - a[0] - dx * t, pz - a[1] - dz * t);
  };
  const polyDist = (px, pz, pts) => {
    let inside = false, d = Infinity;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, zi] = pts[i], [xj, zj] = pts[j];
      if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi) inside = !inside;
      d = Math.min(d, segDist(px, pz, pts[j], pts[i]));
    }
    return inside ? 0 : d;
  };
  const petrolBoxes = (world.canopies ?? []).filter(c => c.id === 'hp-beratena' || c.id === 'iocl-ec')
    .map(c => { const xs = c.pts.map(p => p[0]), zs = c.pts.map(p => p[1]);
      return [Math.min(...xs) - 7, Math.max(...xs) + 7, Math.min(...zs) - 7, Math.max(...zs) + 7]; });
  const excluded = t => {
    const [x, z, r] = t;
    if (petrolBoxes.some(([x0, x1, z0, z1]) => x > x0 && x < x1 && z > z0 && z < z1)) return true;
    for (const w of world.features?.water ?? []) if (polyDist(x, z, w.pts) < Math.max(1.5, r * 0.6)) return true;
    for (const c of world.canopies ?? []) if (polyDist(x, z, c.pts) < 1.2) return true;
    for (const d of world.decks ?? []) {
      if ((d.y ?? 9) > 2.2 * r + 2) continue; // crown passes under this deck
      for (let i = 1; i < d.pts.length; i++)
        if (segDist(x, z, d.pts[i - 1], d.pts[i]) < (d.w ?? 7) / 2 + r * 0.5) return true;
    }
    if ((world.places ?? []).some(p => p.name === 'Plaza')) { // Electronic City only
      if (Math.hypot(x + 216, z - 303) < 14) return true; // entrance arch / sign sightline
      if (Math.hypot(x - 108, z + 258.5) < 6) return true; // Boys Hostel sign
    }
    return false;
  };
  // Bucket by chunk and type. A chunk is meshed only once the player (or the title camera) is near it.
  const pending = new Map();
  for (const t of world.trees) {
    if (excluded(t)) continue;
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
      const ex = new THREE.InstancedMesh(palmExtras, palmMat, list.length);
      list.forEach(([x0, z0], i) => {
        const y = heightAt(x0, z0), h = 8 + rnd() * 3, lean = (rnd() - 0.5) * 0.12;
        e.set(lean, rnd() * 6.28, lean); q.setFromEuler(e);
        m.compose(p.set(x0, y, z0), q, s.set(1, h, 1)); tr.setMatrixAt(i, m);
        solid([x0, z0, 0.24], y - 0.2, y + h);
        const top = new THREE.Vector3(0.2, h, 0.03).applyQuaternion(q); // the stem bends; crown sits on its tip
        e.set(0, rnd() * 6.28, 0); q.setFromEuler(e);
        m.compose(p.set(x0 + top.x, y + top.y, z0 + top.z), q, s.setScalar(0.9 + rnd() * 0.25));
        fr.setMatrixAt(i, m); ex.setMatrixAt(i, m);
        fr.setColorAt(i, c.set(PAL.palm).offsetHSL((rnd() - 0.5) * 0.03, 0, (rnd() - 0.5) * 0.08));
      });
      add(fr); add(tr); add(ex);
      return;
    }
    const crown = protos[type], low = lowProtos[type]; if (!crown || !low) return;
    const cr = new THREE.InstancedMesh(crown, crownMat, list.length), tk = new THREE.InstancedMesh(trunks[type], trunkMat, list.length);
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
  const flush = mesh => {
    const m = mesh.instanceMatrix; m.clearUpdateRanges(); m.addUpdateRange(0, mesh.count * 16); m.needsUpdate = true;
    if (mesh.instanceColor) { const c = mesh.instanceColor; c.clearUpdateRanges(); c.addUpdateRange(0, mesh.count * 3); c.needsUpdate = true; }
  };
  // Repacking every in-range chunk in one frame was a ~3.4 ms hitch every 6 m
  // of travel (200 m chunks mostly straddle a band boundary, so the band skip
  // alone cannot save them). Queue the chunks and spread the repack over
  // frames: LOD settles a few frames later, no single frame pays for it all.
  let queue = [], qi = 0;
  group.userData.updateLOD = cam => {
    const moved = (cam.x - lx) ** 2 + (cam.z - lz) ** 2 >= 36;
    // Rebuild only once the queue has drained (or the camera teleported far
    // from its origin): rebuilding every 6 m would starve chunks late in the
    // list for as long as the player keeps moving.
    const far = (cam.x - lx) ** 2 + (cam.z - lz) ** 2 >= 3600;
    if (group.userData._lodDirty && qi < queue.length && !far) {
      group.userData._lodDirty = false;
      queue.push(...lod.slice(queue.length)); // newly streamed chunks join the queue
    } else if ((moved && qi >= queue.length) || far || group.userData._lodDirty) {
      group.userData._lodDirty = false;
      lx = cam.x; lz = cam.z;
      queue = lod.slice(); qi = 0;
    }
    let budget = 64;
    while (qi < queue.length) {
      const c = queue[qi++];
      const dist = Math.hypot(cam.x - c.center.x, cam.z - c.center.z);
      const rough = dist - c.radius, farthest = dist + c.radius;
      // A chunk wholly inside one band repacks to identical matrices: every
      // 6 m of camera travel used to rewrite and re-upload ~338 meshes.
      // Only band changes and boundary-straddling (mixed) chunks repack.
      const band = rough > FAR ? 'out' : farthest < NEAR ? 'near' : rough >= NEAR && farthest < FAR ? 'far' : 'mixed';
      if (band === c.band && band !== 'mixed') continue;
      if (budget-- <= 0) { qi--; break; } // defer the rest to the next frames
      c.band = band;
      if (band === 'out') {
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
