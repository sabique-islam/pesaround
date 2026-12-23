import * as THREE from 'three';
import { Batch, STYLE } from './buildings.js';
import { slabPts, boxPts } from '../physics/collide.js';
import { loadAround } from './stream.js';
import { detailMaterial } from '../surface.js';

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

const CELL = 120;
const cellKey = (x, z) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;

export function buildInteriors(world, facade, phys) {
  const I = world.interior;
  const group = new THREE.Group(); group.name = 'interiors';
  if (!I) { group.userData.loadAround = () => 0; group.userData.update = () => {}; return group; }
  const pending = new Map();
  const bucket = (x, z) => { const k = cellKey(x, z); if (!pending.has(k)) pending.set(k, { walls: [], floors: [], furn: [], lights: [], fans: [] }); return pending.get(k); };
  for (const w of I.walls) bucket((w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2).walls.push(w);
  for (const fl of I.floors) {
    let x = 0, z = 0; for (const p of fl.pts) { x += p[0]; z += p[1]; } const n = fl.pts.length || 1;
    bucket(x / n, z / n).floors.push(fl);
  }
  // Door fronts stay clear: loose furniture baked within 2.3 m of a door centre
  // (the table cluster right inside the Pixel Park entrance, food-court tables
  // in the doorway) is dropped. Counters/stalls stay — they face the queue.
  const doorPts = [];
  for (const b of world.buildings ?? []) for (const d of b.doors ?? []) {
    const p = b.pts[d[0]], q = b.pts[(d[0] + 1) % b.pts.length];
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, t = (d[1] + d[2]) / 2 / L;
    doorPts.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
  }
  const BLOCKS_DOOR = new Set(['table', 'seat', 'sofa', 'desk', 'tdesk', 'bench2', 'plant']);
  const furn = I.furn.filter(r => !(BLOCKS_DOOR.has(r[0]) && r[4] < 1 &&
    doorPts.some(([x, z]) => (r[1] - x) ** 2 + (r[2] - z) ** 2 < 2.3 ** 2)));
  // Extra cafe tables in the Pixel food-court hall aisles, so chair clusters
  // there always have a table (ctable = table only, chairs already baked).
  if (doorPts.some(([x, z]) => Math.abs(x - 43) < 3 && Math.abs(z + 127) < 3))
    for (const [x, z] of [[42.6, -119.6], [46.2, -116.2], [39, -112.8], [45.8, -131.5]])
      furn.push(['ctable', x, z, 1.29, -0.14]);
  for (const r of furn) bucket(r[1], r[2]).furn.push(r);
  // Menu boards over every food counter/stall, derived from the counter's own placement (behind it,
  // facing the queue): the bake has no separate menu rows, and this keeps both campuses in step.
  for (const r of I.furn) if (r[0] === 'counter') { // stalls already carry their own board
    const [, x0, z0, rot, y] = r, back = 0.85;
    bucket(x0, z0).furn.push(['menuboard', x0 - Math.sin(rot) * back, z0 - Math.cos(rot) * back, rot, y]);
  }
  for (const L of I.lights) bucket(L[0], L[1]).lights.push(L);
  for (const f of I.fans) bucket(f[0], f[1]).fans.push(f);

  const FLOOR = { tile: '#cbc3b3', carpet: '#7c3036', step: '#cfc6b6', stage: '#7a5a3e', tread: '#b7ad9c', court: '#2f6b55' };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  const mat = detailMaterial(indoorLit(new THREE.MeshLambertMaterial({ vertexColors: true }), 0.42), { key: 'furniture', mode: 'generic', grain: 0.14, scale: 0.55, bump: 0.35, env: 0.12 });
  const tubeGeo = new THREE.BoxGeometry(1.2, 0.05, 0.09), tubeMat = new THREE.MeshBasicMaterial({ color: '#fbfbf6' });
  const fanGeo = fanGeometry();
  const furnGeo = new Map();
  const fanSets = [];
  let linked = null, onMesh = () => {}, angle = 0;
  const solid = (shape, y0, y1, kind) => { if (linked) linked.addSolid(shape, y0, y1, kind); else phys?.push([shape, y0, y1, kind]); };

  // Furniture and tube lights draw only within DETAIL metres of the camera: through a window you can't tell a
  // classroom's benches from 100 m, and a campus of them is over a million triangles. Each instanced set keeps
  // its full matrix list and packs the near ones to the front (mesh.count) whenever the camera has moved a bit.
  const DETAIL = 70, packs = [], lastAt = new THREE.Vector2(1e9, 1e9);
  const packable = (mesh, xz) => packs.push({ mesh, src: mesh.instanceMatrix.array.slice(), xz });
  const repack = cam => {
    if (Math.abs(cam.x - lastAt.x) < 4 && Math.abs(cam.z - lastAt.y) < 4) return;
    lastAt.set(cam.x, cam.z);
    const r2 = DETAIL * DETAIL;
    for (const P of packs) {
      const dst = P.mesh.instanceMatrix.array; let n = 0;
      for (let i = 0; i < P.xz.length / 2; i++) {
        if ((P.xz[i * 2] - cam.x) ** 2 + (P.xz[i * 2 + 1] - cam.z) ** 2 > r2) continue;
        if (n !== i) dst.set(P.src.subarray(i * 16, i * 16 + 16), n * 16);
        n++;
      }
      P.mesh.count = n; P.mesh.visible = n > 0;
      const m = P.mesh.instanceMatrix; m.clearUpdateRanges(); m.addUpdateRange(0, n * 16); m.needsUpdate = true;
    }
  };
  group.userData.loadAround = (x, z, radius, budget = 1) => loadAround(pending, CELL, x, z, radius, budget, (_key, cell) => {
    lastAt.set(1e9, 1e9);
    const batch = new Batch();
    for (const w of cell.walls) {
      if (w.t === 0 || w.skin) {
        const [a, b] = [w.a, w.b], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.01) continue;
        const nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L;
        const style = w.lintel || !/pes/.test(w.skin ?? '') ? STYLE.kiosk : STYLE.inner;
        const f = (u, y) => [w.u0 + u, y - (w.lintel ? w.y0 - 2.6 : w.y0), style, 9];
        batch.quad([b[0], w.y0, b[1]], [b[0], w.y1, b[1]], [a[0], w.y1, a[1]], [a[0], w.y0, a[1]], [nx, 0, nz], c3(WALL_COLORS[2]), [f(L, w.y0), f(L, w.y1), f(0, w.y1), f(0, w.y0)], 999);
      } else { boxQuads(batch, w.a, w.b, w.y0, w.y1, w.t, c3(WALL_COLORS[w.col] ?? WALL_COLORS[0]), STYLE.kiosk, w.y0); solid(slabPts(w.a, w.b, w.t), w.y0, w.y1); }
    }
    for (const fl of cell.floors) {
      if (fl.kind === 'ceil') { tileCap(batch, fl.pts, fl.y, c3('#f3f0ea'), false, false); continue; }
      const thin = fl.kind === 'tread' || fl.kind === 'court' ? 0.04 : fl.kind === 'tile' || (fl.kind === 'carpet' && !fl.edge) ? 0.6 : 2.0;
      solid(fl.pts, fl.y - thin, fl.y + (fl.kind === 'tile' || fl.kind === 'tread' ? 0.005 : 0), fl.kind === 'tread' ? 'tread' : undefined);
      const col = c3(FLOOR[fl.kind] ?? FLOOR.tile);
      tileCap(batch, fl.pts, fl.y + 0.005, col, true, fl.kind === 'tile');
      if (fl.ceil) tileCap(batch, fl.pts, fl.ceil, c3('#f3f0ea'), false, false);
      if (fl.kind === 'tread') tileCap(batch, fl.pts, fl.y - 0.22, col.clone().multiplyScalar(0.8), false, false);
      if (fl.kind === 'tread') {
        const a = fl.pts[0], b = fl.pts[1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (L > 0.05) {
          const nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L, yR = fl.y - 0.22, face = col.clone().multiplyScalar(0.88);
          batch.quad([a[0], yR, a[1]], [a[0], fl.y, a[1]], [b[0], fl.y, b[1]], [b[0], yR, b[1]], [nx, 0, nz], face);
          batch.quad([b[0], yR, b[1]], [b[0], fl.y, b[1]], [a[0], fl.y, a[1]], [a[0], yR, a[1]], [-nx, 0, -nz], face);
        }
      }
      if (fl.kind === 'step' || fl.edge) {
        for (let i = 0; i < fl.pts.length; i++) {
          const a = fl.pts[i], b = fl.pts[(i + 1) % fl.pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.01) continue;
          const nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L, y0 = fl.y - 1.2;
          batch.quad([a[0], y0, a[1]], [a[0], fl.y, a[1]], [b[0], fl.y, b[1]], [b[0], y0, b[1]], [nx, 0, nz], col.clone().multiplyScalar(0.86));
          batch.quad([b[0], y0, b[1]], [b[0], fl.y, b[1]], [a[0], fl.y, a[1]], [a[0], y0, a[1]], [-nx, 0, -nz], col.clone().multiplyScalar(0.86));
        }
      }
    }
    if (batch.p.length) {
      const mesh = new THREE.Mesh(batch.geometry(), facade);
      mesh.receiveShadow = true; mesh.castShadow = true; mesh.name = 'interior-shell';
      group.add(mesh); onMesh(mesh);
    }
    const byType = {};
    for (const r of cell.furn) (byType[r[0]] ??= []).push(r);
    for (const [type, list] of Object.entries(byType)) {
      let geo = furnGeo.get(type);
      if (geo === undefined) { geo = FURN[type]?.() ?? null; if (geo) geo.computeBoundingBox(); furnGeo.set(type, geo); }
      if (!geo) continue;
      const bb = geo.boundingBox;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach(([, x0, z0, rot, y, extra], i) => {
        e.set(0, rot, 0); q.setFromEuler(e);
        s.set(1, 1, 1); if (type === 'screen' && extra?.w) s.set(extra.w / 8, 1, 1);
        im.setMatrixAt(i, m4.compose(p.set(x0, y, z0), q, s));
        if (!NO_COLLIDE.has(type)) {
          const cx = (bb.min.x + bb.max.x) / 2 * s.x, cz = (bb.min.z + bb.max.z) / 2, cs = Math.cos(rot), sn = Math.sin(rot);
          solid(boxPts(x0 + cx * cs + cz * sn, z0 - cx * sn + cz * cs, (bb.max.x - bb.min.x) * s.x, bb.max.z - bb.min.z, rot), y + bb.min.y, y + bb.max.y);
        }
      });
      im.castShadow = false; im.receiveShadow = true; im.computeBoundingSphere(); im.name = `furn:${type}`;
      group.add(im); onMesh(im); packable(im, Float32Array.from(list.flatMap(r => [r[1], r[2]])));
    }
    if (cell.lights.length) {
      const tube = new THREE.InstancedMesh(tubeGeo, tubeMat, cell.lights.length);
      cell.lights.forEach(([x0, z0, y, rot], i) => { e.set(0, rot, 0); q.setFromEuler(e); tube.setMatrixAt(i, m4.compose(p.set(x0, y, z0), q, s.set(1, 1, 1))); });
      tube.computeBoundingSphere(); group.add(tube); packable(tube, Float32Array.from(cell.lights.flatMap(L => [L[0], L[1]])));
    }
    if (cell.fans.length) {
      const fan = new THREE.InstancedMesh(fanGeo, mat, cell.fans.length);
      cell.fans.forEach(([x0, z0, y], i) => fan.setMatrixAt(i, m4.compose(p.set(x0, y, z0), q.identity(), s.set(1, 1, 1))));
      fan.computeBoundingSphere(); group.add(fan);
      // Centre + reach so update() can skip whole cells: after touring, every
      // loaded cell's fans (1,602 EC / 3,878 RR) were iterated every frame.
      let cx = 0, cz = 0;
      for (const [x0, z0] of cell.fans) { cx += x0; cz += z0; }
      cx /= cell.fans.length; cz /= cell.fans.length;
      let reach = 0;
      for (const [x0, z0] of cell.fans) reach = Math.max(reach, Math.hypot(x0 - cx, z0 - cz));
      fanSets.push({ mesh: fan, list: cell.fans, cx, cz, reach });
    }
  });
  group.userData.use = s => { linked = s; };
  group.userData.arm = fn => { onMesh = fn; };
  group.userData.update = (dt, cam) => {
    if (cam) repack(cam);
    angle += dt * 9;
    for (const F of fanSets) {
      if (Math.abs(F.cx - cam.x) > 45 + F.reach || Math.abs(F.cz - cam.z) > 45 + F.reach) continue;
      let lo = Infinity, hi = -1;
      F.list.forEach(([x0, z0, y], i) => {
        if (Math.abs(x0 - cam.x) > 45 || Math.abs(z0 - cam.z) > 45) return;
        e.set(0, angle + i, 0); q.setFromEuler(e); F.mesh.setMatrixAt(i, m4.compose(p.set(x0, y, z0), q, s.set(1, 1, 1)));
        if (i < lo) lo = i; if (i > hi) hi = i;
      });
      if (hi >= 0) { // upload only the spun range, not the whole cell buffer
        const m = F.mesh.instanceMatrix;
        m.clearUpdateRanges(); m.addUpdateRange(lo * 16, (hi - lo + 1) * 16); m.needsUpdate = true;
      }
    }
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
const NO_COLLIDE = new Set(['board', 'notice', 'screen', 'tv', 'curtain', 'backwall', 'ac', 'menuboard', 'mirror']);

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
  // PES EC lecture row (from a campus classroom photo): one continuous dark laminated desk with a modesty panel,
  // and three separate brown chairs on steel side frames behind it.
  bench: () => { const LAM = '#5e3a24', CH = '#7a4a2c'; const p = [[1.5, 0.04, 0.5, 0, 0.74, 0.2, LAM], [1.5, 0.42, 0.02, 0, 0.32, 0.44, LAM], [0.04, 0.74, 0.04, -0.72, 0, 0.42, STEEL], [0.04, 0.74, 0.04, 0.72, 0, 0.42, STEEL]];
    for (const x of [-0.5, 0, 0.5]) p.push([0.42, 0.04, 0.4, x, 0.45, -0.3, CH], [0.42, 0.36, 0.03, x, 0.55, -0.5, CH], [0.025, 0.45, 0.36, x - 0.19, 0, -0.3, STEEL], [0.025, 0.45, 0.36, x + 0.19, 0, -0.3, STEEL]);
    return merged(p); },
  // Deep red pleated curtains on a steel rod, hung in front of a classroom window.
  curtain: () => { const p = [[1.3, 0.03, 0.03, 0, 2.68, -0.42, STEEL]]; for (let k = 0; k < 6; k++) p.push([0.22, 2.3, 0.05, -0.5 + k * 0.2, 0.36, -0.45 + (k % 2) * 0.04, k % 2 ? '#8e1420' : '#b3192b']); return merged(p); },
  // Back wall: a framed portrait and the wall clock above eye level.
  backwall: () => merged([[0.55, 0.7, 0.03, -0.8, 1.9, -0.5, '#6b4a2a'], [0.45, 0.6, 0.01, -0.8, 1.95, -0.48, '#c9b89a'], [0.4, 0.4, 0.03, 0.3, 2.28, -0.52, DARK], [0.35, 0.35, 0.02, 0.3, 2.3, -0.5, '#f4f2ee'], [0.02, 0.13, 0.01, 0.3, 2.47, -0.485, DARK], [0.1, 0.02, 0.01, 0.35, 2.47, -0.485, DARK]]),
  // Ceiling cassette AC (four-way).
  ac: () => merged([[0.84, 0.25, 0.84, 0, 0, 0, '#f2f2ef'], [0.62, 0.01, 0.62, 0, -0.006, 0, '#cfd0cc'], [0.7, 0.012, 0.08, 0, -0.008, 0.36, '#9a9c98'], [0.7, 0.012, 0.08, 0, -0.008, -0.36, '#9a9c98']]),
  // Wall-mounted 65-inch smart TV beside the board (every PES EC classroom has one).
  tv: () => merged([[1.48, 0.88, 0.06, 0, 1.0, 0, '#121314'], [1.4, 0.8, 0.01, 0, 1.04, 0.035, '#1d2f45'], [0.3, 0.04, 0.02, 0, 1.02, 0.04, '#2b2d30']]),
  board: () => { const p = [[3.6, 1.2, 0.04, 0, 0.9, 0, GREEN], [3.7, 0.06, 0.08, 0, 0.84, 0.02, WOOD_L], [3.7, 0.05, 0.05, 0, 2.1, 0, WOOD_L]];
    // Chalk writing: ruled lines of uneven length, a diagram box, duster and chalk on the tray.
    for (let r = 0; r < 4; r++) p.push([1.5 - (r % 3) * 0.32, 0.025, 0.012, -0.85 + (r % 2) * 0.12, 1.82 - r * 0.22, 0.028, '#dfe6df']);
    p.push([0.85, 0.025, 0.012, 1.05, 1.86, 0.028, '#dfe6df'], [0.85, 0.025, 0.012, 1.05, 1.28, 0.028, '#dfe6df'],
      [0.025, 0.6, 0.012, 0.64, 1.28, 0.028, '#dfe6df'], [0.025, 0.6, 0.012, 1.46, 1.28, 0.028, '#dfe6df'],
      [0.16, 0.05, 0.06, -1.4, 0.9, 0.05, '#5e3a24'], [0.09, 0.02, 0.02, 1.2, 0.9, 0.05, '#f4f2ee']);
    return merged(p); },
  tdesk: () => merged([[1.4, 0.05, 0.7, 0, 0.75, 0, WOOD], [1.38, 0.72, 0.03, 0, 0.03, -0.33, WOOD_L], [0.03, 0.75, 0.66, -0.68, 0, 0, WOOD], [0.03, 0.75, 0.66, 0.68, 0, 0, WOOD], [0.45, 0.04, 0.45, 0, 0.45, -0.75, DARK], [0.45, 0.5, 0.04, 0, 0.47, -0.97, DARK]]),
  labdesk: () => merged([[2.4, 0.04, 0.75, 0, 0.74, 0, '#e8e4dc'], [0.05, 0.74, 0.7, -1.15, 0, 0, STEEL], [0.05, 0.74, 0.7, 1.15, 0, 0, STEEL], [0.5, 0.34, 0.03, -0.6, 0.85, 0.22, DARK], [0.5, 0.34, 0.03, 0.6, 0.85, 0.22, DARK], [0.46, 0.3, 0.01, -0.6, 0.87, 0.2, '#30475e'], [0.46, 0.3, 0.01, 0.6, 0.87, 0.2, '#30475e'], [0.4, 0.02, 0.15, -0.6, 0.78, -0.12, '#cfcfcf'], [0.4, 0.02, 0.15, 0.6, 0.78, -0.12, '#cfcfcf'], [0.44, 0.04, 0.44, -0.6, 0.45, -0.65, '#1f3a5c'], [0.44, 0.04, 0.44, 0.6, 0.45, -0.65, '#1f3a5c']]),
  desk: () => merged([[1.4, 0.04, 0.75, 0, 0.74, 0, WOOD], [1.38, 0.7, 0.03, 0, 0.04, 0.35, WOOD_L], [0.4, 0.7, 0.7, 0.48, 0.04, 0, WOOD_L], [0.5, 0.32, 0.03, -0.2, 0.78, 0.2, DARK], [0.48, 0.04, 0.48, 0, 0.45, -0.65, DARK], [0.48, 0.55, 0.05, 0, 0.48, -0.88, DARK]]),
  almirah: () => merged([[1.0, 1.95, 0.5, 0, 0, 0, '#7e8a8f'], [0.01, 1.8, 0.02, 0, 0.08, 0.26, '#4e585c'], [0.03, 0.2, 0.03, 0.06, 1.0, 0.27, '#c9cdd0']]),
  sofa: () => merged([[2.0, 0.42, 0.85, 0, 0, 0, '#5b3b2e'], [2.0, 0.5, 0.22, 0, 0.42, -0.32, '#5b3b2e'], [0.22, 0.25, 0.85, -0.9, 0.42, 0, '#5b3b2e'], [0.22, 0.25, 0.85, 0.9, 0.42, 0, '#5b3b2e'], [1.6, 0.12, 0.6, 0, 0.42, 0.06, '#7a5242']]),
  plant: () => merged([[0.5, 0.45, 0.5, 0, 0, 0, '#b0643f'], [0.7, 0.6, 0.7, 0, 0.45, 0, '#466e2f'], [0.45, 0.5, 0.45, 0.1, 0.9, 0.05, '#557f36']]),
  shelf: () => {
    const p = [[2.0, 2.1, 0.06, 0, 0, 0, WOOD], [0.05, 2.1, 0.5, -0.98, 0, 0, WOOD], [0.05, 2.1, 0.5, 0.98, 0, 0, WOOD], [2.0, 0.05, 0.5, 0, 2.05, 0, WOOD]];
    const books = ['#8a2b2b', '#2b4a8a', '#c49a3a', '#2f6b4a', '#6b2f6b', '#d8d0c0', '#3a3a3a'];
    for (let k = 0; k < 5; k++) { const y = 0.08 + k * 0.4; p.push([1.9, 0.03, 0.48, 0, y, 0, WOOD_L]); for (const side of [-1, 1]) for (let b = 0; b < 8; b++) p.push([0.2, 0.26 + ((b * 7 + k) % 4) * 0.03, 0.2, -0.82 + b * 0.235, y + 0.03, side * 0.13, books[(b + k * 3 + (side > 0 ? 2 : 0)) % books.length]]); }
    return merged(p);
  },
  rtable: () => { const p = [[2.4, 0.05, 1.0, 0, 0.74, 0, WOOD], [0.06, 0.74, 0.9, -1.1, 0, 0, WOOD_L], [0.06, 0.74, 0.9, 1.1, 0, 0, WOOD_L]]; for (const u of [-0.7, 0, 0.7]) for (const s of [-1, 1]) p.push([0.42, 0.04, 0.42, u, 0.45, s * 0.75, WOOD], [0.42, 0.45, 0.04, u, 0.47, s * 0.96, WOOD]); return merged(p); },
  counter: () => { const p = [[3.2, 1.05, 0.75, 0, 0, 0, '#c4673f'], [3.3, 0.05, 0.85, 0, 1.05, 0, '#e9e2d4'], [0.5, 0.3, 0.04, -0.6, 1.1, -0.2, DARK],
      [0.44, 0.22, 0.02, -0.6, 1.16, -0.17, '#7fd4c9'], [0.7, 0.5, 0.5, 0.75, 1.1, -0.05, '#9fc4d4'], [0.62, 0.08, 0.42, 0.75, 1.18, -0.05, '#e8c33a']];
    for (let k = 0; k < 4; k++) p.push([0.16, 0.24, 0.16, 1.25, 1.1 + k * 0.0, -0.24 + k * 0.17, ['#d8521e', '#2b7a4a', '#e8c33a', '#c23a6e'][k]]);
    for (let k = 0; k < 3; k++) p.push([0.34, 0.03, 0.26, -1.25 + k * 0.45, 1.1, 0.18, '#cfd2d0']);
    return merged(p); },
  // Menu board hung over a counter: dark board, coloured header strip, price rows.
  // Hung 0.12 lower than first drawn: the rods topped out at 3.45, through
  // the 3.38 m ceiling.
  menuboard: () => { const p = [[2.6, 0.85, 0.05, 0, 1.93, 0, '#26282a'], [2.6, 0.16, 0.02, 0, 2.62, 0.035, '#c4673f'],
      [0.05, 0.55, 0.05, -1.1, 2.78, 0, STEEL], [0.05, 0.55, 0.05, 1.1, 2.78, 0, STEEL]];
    for (let r = 0; r < 3; r++) { p.push([1.15 - r * 0.18, 0.055, 0.02, -0.55, 2.36 - r * 0.19, 0.035, '#e8e4d8'],
      [0.34, 0.055, 0.02, 0.92, 2.36 - r * 0.19, 0.035, '#e8c33a']); }
    return merged(p); },
  stall: () => { const p = [[4.6, 1.05, 0.9, 0, 0, 0, '#d9cdb8'], [4.7, 0.05, 1.0, 0, 1.05, 0, '#efe9dd'], [4.6, 0.9, 0.06, 0, 2.2, -0.6, '#2a2a2a'], [4.4, 0.7, 0.02, 0, 2.3, -0.56, '#c4673f'], [4.8, 0.08, 1.4, 0, 3.1, -0.1, '#c27a2c'],
      [0.9, 0.55, 0.6, -1.5, 1.1, -0.05, '#9fc4d4'], [0.8, 0.1, 0.5, -1.5, 1.2, -0.05, '#d8521e'], [0.55, 0.34, 0.04, 1.55, 1.12, -0.25, DARK]];
    for (let k = 0; k < 5; k++) p.push([0.15, 0.26, 0.15, 0.1 + k * 0.24, 1.1, 0.22, ['#d8521e', '#2b7a4a', '#e8c33a', '#2b5f8a', '#c23a6e'][k]]);
    for (let k = 0; k < 4; k++) p.push([0.36, 0.03, 0.28, -0.4 + k * 0.5, 1.1, 0.25, '#cfd2d0']);
    return merged(p); },
  table: () => { const p = [[1.0, 0.04, 1.0, 0, 0.74, 0, '#e8e1d2'], [0.08, 0.74, 0.08, 0, 0, 0, STEEL],
      [0.36, 0.025, 0.28, -0.22, 0.78, 0.18, '#2b5f8a'], [0.2, 0.03, 0.2, -0.22, 0.805, 0.18, '#f4f2ee'], [0.07, 0.14, 0.07, 0.28, 0.78, -0.2, '#d8521e'],
      [0.3, 0.04, 0.22, 0.24, 0.78, 0.24, '#8a2b2b']];
    // Red moulded-plastic canteen chairs: seat, backrest, four legs.
    for (const [x, z, ry] of [[0, -0.75, 0], [0, 0.75, Math.PI], [-0.75, 0, Math.PI / 2], [0.75, 0, -Math.PI / 2]]) {
      const c = Math.cos(ry), sn = Math.sin(ry), at = (u, v) => [x + u * c + v * sn, z - u * sn + v * c];
      const [sx, sz] = at(0, 0); p.push([0.42, 0.05, 0.42, sx, 0.44, sz, '#b23a2e', ry]);
      const [bx, bz] = at(0, -0.2); p.push([0.42, 0.46, 0.05, bx, 0.52, bz, '#a83428', ry]);
      for (const [u, v] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) {
        const [lx, lz] = at(u, v); p.push([0.05, 0.44, 0.05, lx, 0, lz, '#8e2c22', ry]);
      }
    }
    return merged(p); },
  // Cafe table only (no chairs): fills chair clusters in food-court aisles.
  ctable: () => merged([[1.1, 0.04, 1.1, 0, 0.74, 0, '#e8e1d2'], [0.08, 0.74, 0.08, 0, 0, 0, STEEL],
    [0.6, 0.04, 0.6, 0, 0, 0, STEEL], [0.36, 0.025, 0.28, -0.2, 0.78, 0.16, '#2b5f8a'],
    [0.2, 0.03, 0.2, -0.2, 0.805, 0.16, '#f4f2ee'], [0.07, 0.14, 0.07, 0.3, 0.78, -0.24, '#d8521e'],
    [0.3, 0.04, 0.22, 0.26, 0.78, 0.26, '#8a2b2b']]),
  seat: () => merged([[0.52, 0.08, 0.46, 0, 0.42, 0, '#7a1f2a'], [0.52, 0.55, 0.08, 0, 0.45, -0.24, '#7a1f2a'], [0.05, 0.62, 0.46, -0.27, 0, 0, DARK], [0.05, 0.62, 0.46, 0.27, 0, 0, DARK]]),
  // Sized to the 3.38 m storey ceiling (placed at stage height, floor + 1):
  // the old 4.5 m screen topped out at floor + 6.9 and poked through the
  // plate above (GJB auditorium roof, RR).
  screen: () => merged([[8, 2.0, 0.05, 0, 0.15, 0, '#f4f4f1'], [8.2, 0.1, 0.1, 0, 2.15, 0, DARK]]),
  notice: () => { const p = [[1.5, 1.0, 0.03, 0, 1.2, 0, '#9b6b42'], [1.4, 0.9, 0.01, 0, 1.25, 0.02, '#e7dfc9']];
    const papers = ['#f3f0e8', '#d8e6f3', '#f6e3c8', '#e3f0dc', '#f0d8d8', '#f3f0e8'];
    papers.forEach((col, i) => p.push([0.34, 0.36, 0.012, -0.44 + (i % 3) * 0.44, 1.68 - Math.floor(i / 3) * 0.44, 0.032, col]));
    return merged(p); },
  cooler: () => merged([[0.6, 1.3, 0.55, 0, 0, 0, '#d8dadc'], [0.5, 0.15, 0.05, 0, 0.8, 0.28, '#3a6a9a'], [0.34, 0.42, 0.34, 0, 1.3, 0, '#7fb8d8'], [0.12, 0.1, 0.12, 0, 1.72, 0, '#3a6a9a'], [0.4, 0.3, 0.03, 0, 0.25, 0.28, '#b9bcbe']]),
  bin: () => merged([[0.4, 0.6, 0.4, 0, 0, 0, '#2f6b3a']]),
  tt: () => merged([[2.74, 0.04, 1.525, 0, 0.72, 0, '#1f4f7a'], [0.02, 0.15, 1.6, 0, 0.76, 0, '#e8e8e8'], [0.06, 0.72, 0.06, -1.1, 0, -0.6, STEEL], [0.06, 0.72, 0.06, 1.1, 0, -0.6, STEEL], [0.06, 0.72, 0.06, -1.1, 0, 0.6, STEEL], [0.06, 0.72, 0.06, 1.1, 0, 0.6, STEEL]]),
  carrom: () => merged([[0.9, 0.05, 0.9, 0, 0.68, 0, '#d9b98a'], [0.98, 0.07, 0.06, 0, 0.7, 0.46, WOOD], [0.98, 0.07, 0.06, 0, 0.7, -0.46, WOOD], [0.06, 0.07, 0.98, 0.46, 0.7, 0, WOOD], [0.06, 0.07, 0.98, -0.46, 0.7, 0, WOOD], [0.12, 0.68, 0.12, 0, 0, 0, WOOD], [0.4, 0.05, 0.4, 0, 0.44, 0.85, '#b23a2e'], [0.4, 0.05, 0.4, 0, 0.44, -0.85, '#b23a2e'], [0.36, 0.44, 0.36, 0, 0, 0.85, '#8e2c22'], [0.36, 0.44, 0.36, 0, 0, -0.85, '#8e2c22']]),
  net: () => merged([[0.05, 1.55, 0.05, -3.1, 0, 0, STEEL], [0.05, 1.55, 0.05, 3.1, 0, 0, STEEL], [6.2, 0.76, 0.01, 0, 0.79, 0, '#e8e8e2'], [6.2, 0.04, 0.02, 0, 1.53, 0, '#f6f6f2']]),
  treadmill: () => merged([[0.8, 0.18, 1.9, 0, 0, 0, DARK], [0.6, 0.02, 1.5, 0, 0.18, 0.1, '#3a3a3a'], [0.06, 1.2, 0.06, -0.36, 0.18, -0.85, STEEL], [0.06, 1.2, 0.06, 0.36, 0.18, -0.85, STEEL], [0.8, 0.3, 0.12, 0, 1.25, -0.85, DARK]]),
  weights: () => merged([[1.6, 0.05, 0.5, 0, 0.0, 0, STEEL], [1.6, 0.05, 0.5, 0, 0.45, 0, STEEL], [1.6, 0.05, 0.5, 0, 0.9, 0, STEEL], [0.05, 1.0, 0.5, -0.78, 0, 0, STEEL], [0.05, 1.0, 0.5, 0.78, 0, 0, STEEL], [1.4, 0.12, 0.18, 0, 0.5, 0, DARK], [1.4, 0.12, 0.18, 0, 0.95, 0, DARK]]),
  bench2: () => merged([[0.35, 0.06, 1.25, 0, 0.42, 0, '#7a1f2a'], [0.06, 0.42, 0.06, 0, 0, -0.5, STEEL], [0.06, 0.42, 0.06, 0, 0, 0.5, STEEL], [0.06, 1.3, 0.06, -0.55, 0, -0.55, STEEL], [0.06, 1.3, 0.06, 0.55, 0, -0.55, STEEL], [1.4, 0.04, 0.04, 0, 1.25, -0.55, '#c9cdd0']]),
  // Washroom cubicle (model +z faces out of the stall): partitions, a door
  // standing ajar, cistern and bowl inside.
  wcstall: () => { const P = '#7d8b91', p = [[0.04, 2.1, 1.6, -0.68, 0, 0, P], [0.04, 2.1, 1.6, 0.68, 0, 0, P],
      [1.4, 0.06, 1.6, 0, 2.04, 0, '#6b787e'], [0.62, 1.9, 0.04, -0.36, 0.08, 0.78, '#93a3aa'],
      [0.5, 0.55, 0.18, 0, 0.55, -0.68, '#e8ecec'], [0.42, 0.4, 0.55, 0, 0, -0.42, '#f2f4f4'],
      [0.46, 0.05, 0.5, 0, 0.4, -0.4, '#dfe6e6']];
    return merged(p); },
  // Basin counter: stone top, two bowls, taps, cabinet below.
  basin: () => { const p = [[1.8, 0.78, 0.52, 0, 0, 0, '#5d6a70'], [1.86, 0.05, 0.58, 0, 0.78, 0, '#e6e2d8']];
    for (const x of [-0.45, 0.45]) p.push([0.5, 0.1, 0.38, x, 0.8, 0.02, '#f4f6f6'], [0.05, 0.22, 0.05, x, 0.83, -0.2, STEEL], [0.05, 0.04, 0.16, x, 1.02, -0.13, STEEL]);
    return merged(p); },
  mirror: () => merged([[1.7, 0.95, 0.03, 0, 1.05, 0, '#9fb6bd'], [1.76, 0.05, 0.04, 0, 2.0, 0, STEEL], [1.76, 0.05, 0.04, 0, 1.0, 0, STEEL]]),
  bed: () => merged([[2.05, 0.28, 0.95, 0, 0.15, 0, '#efeae2'], [1.9, 0.08, 0.82, 0, 0.43, 0, '#6a8fbe'], [0.06, 0.55, 0.95, -1.0, 0.15, 0, '#8a5a36'], [0.06, 0.28, 0.95, 1.0, 0.15, 0, '#8a5a36'], [0.35, 0.1, 0.55, -0.55, 0.5, 0, '#f7f4ee']]),
};
function fanGeometry() {
  const parts = [[0.08, 0.35, 0.08, 0, -0.1, 0, '#dcdcdc'], [0.28, 0.12, 0.28, 0, -0.22, 0, '#e8e6e0']];
  for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2; parts.push([0.14, 0.015, 0.62, Math.sin(a) * 0.42, -0.2, Math.cos(a) * 0.42, '#d6d3cc', a]); }
  return merged(parts);
}

// Reference sheets (tools/sheets.mjs) draw these. The game still builds furniture inside buildInteriors.
export { FURN, fanGeometry };
