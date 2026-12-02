import * as THREE from 'three';
import { Batch, STYLE } from './buildings.js';
import { slabPts, boxPts } from '../physics/collide.js';

// Interior rendering: walls (inner skin with daylight windows, partitions), tiled floors, ceilings, instanced
// furniture, tube lights and ceiling fans that actually turn.

const WALL_COLORS = ['#efe8dc', '#e3d6bf', '#f1ebe0', '#d9c9ae', '#8a5a3a'];
const c3 = h => new THREE.Color(h);

function boxQuads(batch, a, b, y0, y1, t, color, style = STYLE.kiosk, floorY = y0) {
  // A wall slab of thickness t between a and b.
  const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz); if (L < 0.01) return;
  const nx = dz / L, nz = -dx / L, h = t / 2;
  const A = [a[0] + nx * h, a[1] + nz * h], B = [b[0] + nx * h, b[1] + nz * h], A2 = [a[0] - nx * h, a[1] - nz * h], B2 = [b[0] - nx * h, b[1] - nz * h];
  const f = (u, y) => [u - L / 2, y - floorY, style, y1 - floorY + 1];
  batch.quad([A[0], y0, A[1]], [A[0], y1, A[1]], [B[0], y1, B[1]], [B[0], y0, B[1]], [nx, 0, nz], color, [f(0, y0), f(0, y1), f(L, y1), f(L, y0)], L / 2 + 2);
  batch.quad([B2[0], y0, B2[1]], [B2[0], y1, B2[1]], [A2[0], y1, A2[1]], [A2[0], y0, A2[1]], [-nx, 0, -nz], color, [f(L, y0), f(L, y1), f(0, y1), f(0, y0)], L / 2 + 2);
  batch.quad([A[0], y1, A[1]], [A2[0], y1, A2[1]], [B2[0], y1, B2[1]], [B[0], y1, B[1]], [0, 1, 0], color);
  batch.quad([A2[0], y0, A2[1]], [A2[0], y1, A2[1]], [A[0], y1, A[1]], [A[0], y0, A[1]], [-dx / L, 0, -dz / L], color);
  batch.quad([B[0], y0, B[1]], [B[0], y1, B[1]], [B2[0], y1, B2[1]], [B2[0], y0, B2[1]], [dx / L, 0, dz / L], color);
}

function tileCap(batch, pts, y, color, up, tiled) {
  const tris = THREE.ShapeUtils.triangulateShape(pts.map(([x, z]) => new THREE.Vector2(x, z)), []);
  for (const [i, j, k] of tris) {
    let A = pts[i], B = pts[j], C = pts[k];
    const ny = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]);
    if ((ny < 0) === up) [B, C] = [C, B];
    for (const P of [A, B, C]) batch.v(P[0], y, P[1], 0, up ? 1 : -1, 0, color, P[0], P[1], tiled ? STYLE.floor : -1, 0, 0);
  }
}

export function buildInteriors(world, facade, phys) {
  const I = world.interior; if (!I) return new THREE.Group();
  const group = new THREE.Group(); group.name = 'interiors';
  const batch = new Batch();
  // Walls.
  for (const w of I.walls) {
    if (w.t === 0 || w.skin) {
      // Inner skin faces into the room; same slit rhythm as outside so windows line up.
      const [a, b] = [w.a, w.b], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.01) continue;
      const nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L;
      const style = w.lintel || !/pes/.test(w.skin ?? '') ? STYLE.kiosk : STYLE.inner;
      const f = (u, y) => [w.u0 + u, y - (w.lintel ? w.y0 - 2.6 : w.y0), style, 9];
      batch.quad([b[0], w.y0, b[1]], [b[0], w.y1, b[1]], [a[0], w.y1, a[1]], [a[0], w.y0, a[1]], [nx, 0, nz], c3(WALL_COLORS[2]), [f(L, w.y0), f(L, w.y1), f(0, w.y1), f(0, w.y0)], 999);
    } else { boxQuads(batch, w.a, w.b, w.y0, w.y1, w.t, c3(WALL_COLORS[w.col] ?? WALL_COLORS[0]), STYLE.kiosk, w.y0); phys?.push([slabPts(w.a, w.b, w.t), w.y0, w.y1]); }
  }
  // Floors, raised edges (stage, auditorium tiers, steps) and ceilings.
  const FLOOR = { tile: '#cbc3b3', carpet: '#7c3036', step: '#cfc6b6', stage: '#7a5a3e' };
  for (const fl of I.floors) {
    // Floors are solid slabs; steps, stages and seating tiers are solid down to below the ground (their risers).
    phys?.push([fl.pts, fl.y - (fl.kind === 'tile' || fl.kind === 'carpet' && !fl.edge ? 0.6 : 2.0), fl.y + (fl.kind === 'tile' ? 0.005 : 0)]);
    const col = c3(FLOOR[fl.kind] ?? FLOOR.tile);
    tileCap(batch, fl.pts, fl.y + 0.005, col, true, fl.kind === 'tile');
    if (fl.ceil) tileCap(batch, fl.pts, fl.ceil, c3('#f3f0ea'), false, false);
    if (fl.kind === 'step' || fl.edge) {
      // Risers around the edge, down to just below the ground.
      for (let i = 0; i < fl.pts.length; i++) {
        const a = fl.pts[i], b = fl.pts[(i + 1) % fl.pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.01) continue;
        let nx = (b[1] - a[1]) / L, nz = -(a[0] - b[0]) / L; nz = -(b[0] - a[0]) / L;
        const y0 = fl.y - 1.2;
        batch.quad([a[0], y0, a[1]], [a[0], fl.y, a[1]], [b[0], fl.y, b[1]], [b[0], y0, b[1]], [nx, 0, nz], col.clone().multiplyScalar(0.86));
        batch.quad([b[0], y0, b[1]], [b[0], fl.y, b[1]], [a[0], fl.y, a[1]], [a[0], y0, a[1]], [-nx, 0, -nz], col.clone().multiplyScalar(0.86));
      }
    }
  }
  const mesh = new THREE.Mesh(batch.geometry(), facade);
  mesh.receiveShadow = true; mesh.castShadow = true; mesh.name = 'interior-shell';
  group.add(mesh);

  // Furniture, instanced per type.
  const byType = {};
  for (const r of I.furn) (byType[r[0]] ??= []).push(r);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  const mat = indoorLit(new THREE.MeshLambertMaterial({ vertexColors: true }), 0.42);
  for (const [type, list] of Object.entries(byType)) {
    const geo = FURN[type]?.(); if (!geo) continue;
    geo.computeBoundingBox(); const bb = geo.boundingBox;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach(([, x, z, rot, y, extra], i) => {
      e.set(0, rot, 0); q.setFromEuler(e);
      s.set(1, 1, 1); if (type === 'screen' && extra?.w) s.set(extra.w / 8, 1, 1);
      im.setMatrixAt(i, m4.compose(p.set(x, y, z), q, s));
      // Collision: the piece's own bounding box, placed exactly like the instance.
      if (phys && !NO_COLLIDE.has(type)) {
        const cx = (bb.min.x + bb.max.x) / 2 * s.x, cz = (bb.min.z + bb.max.z) / 2, c = Math.cos(rot), sn = Math.sin(rot);
        phys.push([boxPts(x + cx * c + cz * sn, z - cx * sn + cz * c, (bb.max.x - bb.min.x) * s.x, bb.max.z - bb.min.z, rot), y + bb.min.y, y + bb.max.y]);
      }
    });
    im.castShadow = false; im.receiveShadow = true; im.computeBoundingSphere(); im.name = `furn:${type}`;
    group.add(im);
  }
  // Tube lights: always on indoors.
  const tube = new THREE.InstancedMesh(new THREE.BoxGeometry(1.2, 0.05, 0.09), new THREE.MeshBasicMaterial({ color: '#fbfbf6' }), I.lights.length);
  I.lights.forEach(([x, z, y, rot], i) => { e.set(0, rot, 0); q.setFromEuler(e); tube.setMatrixAt(i, m4.compose(p.set(x, y, z), q, s.set(1, 1, 1))); });
  tube.computeBoundingSphere(); group.add(tube);
  // Ceiling fans (turned every frame when the camera is near).
  const fanGeo = fanGeometry(), fan = new THREE.InstancedMesh(fanGeo, mat, I.fans.length);
  group.userData.fans = { mesh: fan, list: I.fans, angle: 0 };
  I.fans.forEach(([x, z, y], i) => fan.setMatrixAt(i, m4.compose(p.set(x, y, z), q.identity(), s.set(1, 1, 1))));
  fan.computeBoundingSphere(); group.add(fan);
  group.userData.update = (dt, cam) => {
    const F = group.userData.fans; F.angle += dt * 9;
    let n = 0;
    F.list.forEach(([x, z, y], i) => {
      if (Math.abs(x - cam.x) > 45 || Math.abs(z - cam.z) > 45) return;
      e.set(0, F.angle + i, 0); q.setFromEuler(e); F.mesh.setMatrixAt(i, m4.compose(p.set(x, y, z), q, s.set(1, 1, 1))); n++;
    });
    if (n) F.mesh.instanceMatrix.needsUpdate = true;
  };
  return group;
}

/** Indoors there is no sun: add tube-light fill as emissive proportional to the surface colour. */
export function indoorLit(m, k) {
  m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * ${k.toFixed(2)};`); };
  m.customProgramCacheKey = () => `indoor${k}`;
  return m;
}

// Wall-mounted or overhead pieces that never block anyone.
const NO_COLLIDE = new Set(['board', 'notice', 'screen']);

// ---------- furniture geometry (model +z faces the way a seated person looks) ----------
function merged(parts) {
  const geos = [], cols = [];
  for (const [w, h, d, x, y, z, col, ry = 0, rx = 0] of parts) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.rotateX(rx); g.rotateY(ry); g.translate(x, y + h / 2, z);
    geos.push(g); cols.push(new THREE.Color(col));
  }
  let n = 0; for (const g of geos) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  geos.forEach((g, k) => { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); for (let i = 0; i < g.attributes.position.count; i++) col.set([cols[k].r, cols[k].g, cols[k].b], (o + i) * 3); o += g.attributes.position.count; });
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}
const WOOD = '#8a5a36', WOOD_L = '#a77a4f', STEEL = '#6d7378', DARK = '#2b2d31', GREEN = '#2f4f3a', CREAM = '#efe9dd';
const FURN = {
  // Classic three-seater desk-bench: sloped desk in front, bench behind, steel frame.
  bench: () => merged([[1.5, 0.04, 0.42, 0, 0.74, 0.18, WOOD], [1.5, 0.04, 0.3, 0, 0.42, -0.32, WOOD], [1.5, 0.3, 0.03, 0, 0.44, 0.38, WOOD_L], [0.04, 0.74, 0.04, -0.7, 0, 0.2, STEEL], [0.04, 0.74, 0.04, 0.7, 0, 0.2, STEEL], [0.04, 0.42, 0.04, -0.7, 0, -0.4, STEEL], [0.04, 0.42, 0.04, 0.7, 0, -0.4, STEEL], [1.5, 0.03, 0.03, 0, 0.12, -0.1, STEEL]]),
  board: () => merged([[3.6, 1.2, 0.04, 0, 0.9, 0, GREEN], [3.7, 0.06, 0.08, 0, 0.84, 0.02, WOOD_L], [3.7, 0.05, 0.05, 0, 2.1, 0, WOOD_L], [3.2, 0.03, 0.02, 0, 1.6, 0.03, '#dfe6df']]),
  tdesk: () => merged([[1.4, 0.05, 0.7, 0, 0.75, 0, WOOD], [1.38, 0.72, 0.03, 0, 0.03, -0.33, WOOD_L], [0.03, 0.75, 0.66, -0.68, 0, 0, WOOD], [0.03, 0.75, 0.66, 0.68, 0, 0, WOOD], [0.45, 0.04, 0.45, 0, 0.45, -0.75, DARK], [0.45, 0.5, 0.04, 0, 0.47, -0.97, DARK]]),
  labdesk: () => merged([[2.4, 0.04, 0.75, 0, 0.74, 0, '#e8e4dc'], [0.05, 0.74, 0.7, -1.15, 0, 0, STEEL], [0.05, 0.74, 0.7, 1.15, 0, 0, STEEL], [0.5, 0.34, 0.03, -0.6, 0.85, 0.22, DARK], [0.5, 0.34, 0.03, 0.6, 0.85, 0.22, DARK], [0.46, 0.3, 0.01, -0.6, 0.87, 0.2, '#30475e'], [0.46, 0.3, 0.01, 0.6, 0.87, 0.2, '#30475e'], [0.4, 0.02, 0.15, -0.6, 0.78, -0.12, '#cfcfcf'], [0.4, 0.02, 0.15, 0.6, 0.78, -0.12, '#cfcfcf'], [0.44, 0.04, 0.44, -0.6, 0.45, -0.65, '#1f3a5c'], [0.44, 0.04, 0.44, 0.6, 0.45, -0.65, '#1f3a5c']]),
  desk: () => merged([[1.4, 0.04, 0.75, 0, 0.74, 0, WOOD], [1.38, 0.7, 0.03, 0, 0.04, 0.35, WOOD_L], [0.4, 0.7, 0.7, 0.48, 0.04, 0, WOOD_L], [0.5, 0.32, 0.03, -0.2, 0.78, 0.2, DARK], [0.48, 0.04, 0.48, 0, 0.45, -0.65, DARK], [0.48, 0.55, 0.05, 0, 0.48, -0.88, DARK]]),
  almirah: () => merged([[1.0, 1.95, 0.5, 0, 0, 0, '#7e8a8f'], [0.01, 1.8, 0.02, 0, 0.08, 0.26, '#4e585c'], [0.03, 0.2, 0.03, 0.06, 1.0, 0.27, '#c9cdd0']]),
  sofa: () => merged([[2.0, 0.42, 0.85, 0, 0, 0, '#5b3b2e'], [2.0, 0.5, 0.22, 0, 0.42, -0.32, '#5b3b2e'], [0.22, 0.25, 0.85, -0.9, 0.42, 0, '#5b3b2e'], [0.22, 0.25, 0.85, 0.9, 0.42, 0, '#5b3b2e'], [1.6, 0.12, 0.6, 0, 0.42, 0.06, '#7a5242']]),
  plant: () => merged([[0.5, 0.45, 0.5, 0, 0, 0, '#b0643f'], [0.7, 0.6, 0.7, 0, 0.45, 0, '#4f7a33'], [0.45, 0.5, 0.45, 0.1, 0.9, 0.05, '#5f8a3a']]),
  shelf: () => {
    const p = [[2.0, 2.1, 0.06, 0, 0, 0, WOOD], [0.05, 2.1, 0.5, -0.98, 0, 0, WOOD], [0.05, 2.1, 0.5, 0.98, 0, 0, WOOD], [2.0, 0.05, 0.5, 0, 2.05, 0, WOOD]];
    const books = ['#8a2b2b', '#2b4a8a', '#c49a3a', '#2f6b4a', '#6b2f6b', '#d8d0c0', '#3a3a3a'];
    for (let k = 0; k < 5; k++) { const y = 0.08 + k * 0.4; p.push([1.9, 0.03, 0.48, 0, y, 0, WOOD_L]); for (const side of [-1, 1]) for (let b = 0; b < 8; b++) p.push([0.2, 0.26 + ((b * 7 + k) % 4) * 0.03, 0.2, -0.82 + b * 0.235, y + 0.03, side * 0.13, books[(b + k * 3 + (side > 0 ? 2 : 0)) % books.length]]); }
    return merged(p);
  },
  rtable: () => { const p = [[2.4, 0.05, 1.0, 0, 0.74, 0, WOOD], [0.06, 0.74, 0.9, -1.1, 0, 0, WOOD_L], [0.06, 0.74, 0.9, 1.1, 0, 0, WOOD_L]]; for (const u of [-0.7, 0, 0.7]) for (const s of [-1, 1]) p.push([0.42, 0.04, 0.42, u, 0.45, s * 0.75, WOOD], [0.42, 0.45, 0.04, u, 0.47, s * 0.96, WOOD]); return merged(p); },
  counter: () => merged([[3.2, 1.05, 0.75, 0, 0, 0, '#c4673f'], [3.3, 0.05, 0.85, 0, 1.05, 0, '#e9e2d4'], [0.5, 0.3, 0.04, -0.6, 1.1, -0.2, DARK]]),
  stall: () => merged([[4.6, 1.05, 0.9, 0, 0, 0, '#d9cdb8'], [4.7, 0.05, 1.0, 0, 1.05, 0, '#efe9dd'], [4.6, 0.9, 0.06, 0, 2.2, -0.6, '#2a2a2a'], [4.4, 0.7, 0.02, 0, 2.3, -0.56, '#c4673f'], [4.8, 0.08, 1.4, 0, 3.1, -0.1, '#c27a2c']]),
  table: () => { const p = [[1.0, 0.04, 1.0, 0, 0.74, 0, '#e8e1d2'], [0.08, 0.74, 0.08, 0, 0, 0, STEEL]]; for (const [x, z] of [[0, -0.75], [0, 0.75], [-0.75, 0], [0.75, 0]]) p.push([0.36, 0.45, 0.36, x, 0, z, '#c4673f']); return merged(p); },
  seat: () => merged([[0.52, 0.08, 0.46, 0, 0.42, 0, '#7a1f2a'], [0.52, 0.55, 0.08, 0, 0.45, -0.24, '#7a1f2a'], [0.05, 0.62, 0.46, -0.27, 0, 0, DARK], [0.05, 0.62, 0.46, 0.27, 0, 0, DARK]]),
  screen: () => merged([[8, 4.5, 0.05, 0, 1.4, 0, '#f4f4f1'], [8.2, 0.1, 0.1, 0, 5.9, 0, DARK]]),
  notice: () => merged([[1.5, 1.0, 0.03, 0, 1.2, 0, '#9b6b42'], [1.4, 0.9, 0.01, 0, 1.25, 0.02, '#e7dfc9'], [0.3, 0.4, 0.01, -0.4, 1.6, 0.03, '#f3f0e8'], [0.3, 0.25, 0.01, 0.2, 1.5, 0.03, '#d8e6f3']]),
  cooler: () => merged([[0.6, 1.3, 0.55, 0, 0, 0, '#d8dadc'], [0.5, 0.15, 0.05, 0, 0.8, 0.28, '#3a6a9a']]),
  bin: () => merged([[0.4, 0.6, 0.4, 0, 0, 0, '#2f6b3a']]),
};
function fanGeometry() {
  const parts = [[0.08, 0.35, 0.08, 0, -0.1, 0, '#dcdcdc'], [0.28, 0.12, 0.28, 0, -0.22, 0, '#e8e6e0']];
  for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2; parts.push([0.14, 0.015, 0.62, Math.sin(a) * 0.42, -0.2, Math.cos(a) * 0.42, '#d6d3cc', a]); }
  return merged(parts);
}
