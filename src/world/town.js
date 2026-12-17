import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { asset } from '../url.js';

// The streets around campus, dressed with the Blender building kit (tools/blender/town.py): a sunshade over every
// window the facade shader draws, balconies on apartment blocks, stair rooms, water tanks, solar water heaters,
// dishes and AC units on the roofs, low terrace parapets, and pitched sheet roofs on sheds. Campus buildings are
// left as they are. Placement is seeded by the building's id, so every visit looks the same.
// The kit is fetched in the background; until it arrives the buildings show without their detail.

const LEVEL = 3.5;
// Must match the plain facade in buildings.js: a window every 3.4 m along a wall, centred on its middle,
// 1.56 m wide, from 1.05 m to 2.8 m above each floor, none closer than 0.8 m to a corner.
const WIN_STEP = 3.4, WIN_W = 1.56, WIN_TOP = 2.8, EDGE = 0.8;
const TANK = ['#262626', '#262626', '#262626', '#262626', '#2c5a9a', '#d9d9d4'].map(h => new THREE.Color(h));
const RAIL = ['#efece4', '#d8cdb9', '#c9d3d6', '#e7dcc8'].map(h => new THREE.Color(h));
const SHEET = new THREE.Color('#9aa1a6');
const HEATER = ['heaterTubes', 'heaterDrum', 'heaterFrame'];

let kit = null;
const waiting = [];

/** Start fetching the kit; `ready` callbacks run once it is in (or never, if it fails: the game carries on). */
export function loadTownKit() {
  new GLTFLoader().loadAsync(asset('models/town.glb')).then(g => {
    kit = readKit(g.scene);
    for (const fn of waiting.splice(0)) fn();
  }, err => console.warn('town kit:', err?.message ?? err));
}
export function whenKit(fn) { if (kit) fn(); else waiting.push(fn); }
export const kitReady = () => !!kit;

/** Parts by the name of their top-level Blender object: flat arrays of position, normal, colour and a paint flag
 *  per vertex (0 keeps its colour, 1 takes the building's colour, 2 the part's own tint). */
export function readKit(scene) {
  scene.updateMatrixWorld(true);
  const parts = {};
  scene.traverse(o => {
    if (!o.isMesh) return;
    let top = o; while (top.parent && top.parent !== scene) top = top.parent;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    const m = o.material, kind = m.name === 'paint' ? 1 : m.name === 'tint' ? 2 : 0;
    const p = parts[top.name] ??= { pos: [], nrm: [], col: [], kind: [] };
    const a = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < a.count; i++) {
      p.pos.push(a.getX(i), a.getY(i), a.getZ(i)); p.nrm.push(n.getX(i), n.getY(i), n.getZ(i));
      p.col.push(m.color.r, m.color.g, m.color.b); p.kind.push(kind);
    }
  });
  return parts;
}

/** Growable buffers for one chunk's merged detail. */
class Out {
  constructor() { this.p = []; this.n = []; this.c = []; }
  /** Copy kit part `name` placed at (x, y, z), x axis along (ax, az), scaled by (sx, sy, sz). */
  put(name, x, y, z, ax, az, paint, tint, sx = 1, sy = 1, sz = 1) {
    const part = kit[name]; if (!part) return;
    // Local x runs along -(ax, az) so that local +z (the part's front) is the wall's outward normal (az, -ax).
    const X = [-ax, -az], Z = [az, -ax];
    const { pos, nrm, col, kind } = part;
    const flip = (sx < 0) !== (sz < 0);
    for (let t = 0; t < pos.length; t += 9) for (const k of flip ? [0, 2, 1] : [0, 1, 2]) {
      const i = t + k * 3, v = (t + k * 3) / 3;
      const lx = pos[i] * sx, ly = pos[i + 1] * sy, lz = pos[i + 2] * sz;
      this.p.push(x + X[0] * lx + Z[0] * lz, y + ly, z + X[1] * lx + Z[1] * lz);
      // Normals under a non-uniform scale: divide by the scale, then normalise.
      let nx = nrm[i] / sx, ny = nrm[i + 1] / sy, nz = nrm[i + 2] / sz; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      this.n.push(X[0] * nx + Z[0] * nz, ny, X[1] * nx + Z[1] * nz);
      const c = kind[v] === 1 ? paint : kind[v] === 2 ? tint : null;
      if (c) this.c.push(c.r, c.g, c.b); else this.c.push(col[i], col[i + 1], col[i + 2]);
    }
  }
  tri(a, b, c, color) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
    for (const q of [a, b, c]) { this.p.push(...q); this.n.push(nx / l, ny / l, nz / l); this.c.push(color.r, color.g, color.b); }
  }
  /** Quad a-b-c-d, wound so that it faces `facing` (a direction). */
  quad(a, b, c, d, color, facing) {
    const n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
    if (n[0] * facing[0] + n[1] * facing[1] + n[2] * facing[2] < 0) [b, d] = [d, b];
    this.tri(a, b, c, color); this.tri(a, c, d, color);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere();
    return g;
  }
}

const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h; };
const rng = seed => { let s = seed % 2147483646 + 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
const orient = pts => { let a = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1]; return a > 0 ? pts : [...pts].reverse(); };
const area = pts => { let a = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1]; return Math.abs(a) / 2; };
const inside = ([x, z], pts) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, zi] = pts[i], [xj, zj] = pts[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };

/** Edges as the facade draws them: start, unit direction, outward normal, length. */
function walls(pts) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length], dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz);
    if (L >= 0.05) out.push({ i, p, d: [dx / L, dz / L], n: [dz / L, -dx / L], L });
  }
  return out;
}
/** Distances from a wall's start to the centre of every window the facade shader draws in full. */
function windows(L) {
  const half = L / 2, out = [];
  for (let k = 0; WIN_STEP * k + WIN_W / 2 <= half - EDGE; k++) { out.push(half + WIN_STEP * k); if (k) out.push(half - WIN_STEP * k); }
  return out.sort((a, b) => a - b);
}
/** Unit axis along the longest edge and the footprint's extents in that frame (u along, v across). */
function frame(pts) {
  let best = 0, ux = 1, uz = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[(i + pts.length - 1) % pts.length], q = pts[i], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L > best) { best = L; ux = (q[0] - p[0]) / L; uz = (q[1] - p[1]) / L; } }
  const us = pts.map(([x, z]) => x * ux + z * uz), vs = pts.map(([x, z]) => -x * uz + z * ux);
  return { ux, uz, u0: Math.min(...us), u1: Math.max(...us), v0: Math.min(...vs), v1: Math.max(...vs) };
}
const at = (f, u, v) => [u * f.ux - v * f.uz, u * f.uz + v * f.ux];
/** Centre of a w x d rectangle (u x v) tucked into a corner of the roof, fully inside the footprint, or null. */
function corner(pts, f, w, d, start, pad = 0.5) {
  const c = [[f.u0 + pad + w / 2, f.v0 + pad + d / 2], [f.u1 - pad - w / 2, f.v0 + pad + d / 2], [f.u1 - pad - w / 2, f.v1 - pad - d / 2], [f.u0 + pad + w / 2, f.v1 - pad - d / 2]];
  for (let k = 0; k < 4; k++) {
    const [cu, cv] = c[(start + k) % 4];
    if ([[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([a, b]) => inside(at(f, cu + a * w / 2, cv + b * d / 2), pts))) return { u: cu, v: cv, p: at(f, cu, cv) };
  }
  return null;
}

/** A stair room on the roof at height y, door toward the roof's middle; returns where its top is, or null. */
function stairRoom(out, pts, f, y, wall, rnd, sw = 1, sd = 1, sh = 1) {
  const w = 3.4 * sw, d = 3.8 * sd, spot = corner(pts, f, w, d, Math.floor(rnd() * 4));
  if (!spot) return null;
  // The kit's door is on its +z face; turn it to face the roof's middle along v.
  const towardV = (f.v0 + f.v1) / 2 > spot.v ? 1 : -1;
  // Part axis x along (ax, az) with front n = (az, -ax): pick the axis so n points along +-v = (-uz, ux).
  const [ax, az] = towardV > 0 ? [-f.ux, -f.uz] : [f.ux, f.uz];
  out.put('stairPaint', spot.p[0], y, spot.p[1], ax, az, wall, null, sw, sh, sd);
  out.put('stairSlab', spot.p[0], y + 2.7 * (sh - 1), spot.p[1], ax, az, wall, null, sw, 1, sd);
  out.put('stairDoor', spot.p[0], y, spot.p[1], ax, az, wall, null, 1, 1, sd);
  return { p: spot.p, y: y + 2.82 * sh, ax, az };
}
function tanks(out, x, y, z, ax, az, n, rnd) {
  for (let i = 0; i < n; i++) {
    const o = (i - (n - 1) / 2) * 1.45, s = 0.9 + rnd() * 0.25;
    out.put('tankBase', x + ax * o, y, z + az * o, ax, az, null, null);
    out.put('tankTint', x + ax * o, y, z + az * o, ax, az, null, TANK[Math.floor(rnd() * TANK.length)], s, s, s);
  }
}
/** A loose item somewhere on the open roof (heater, dish, AC unit), facing south-ish. */
function roofItem(out, names, pts, f, y, rnd, keep, r = 1.2) {
  for (let t = 0; t < 6; t++) {
    const u = f.u0 + r + rnd() * Math.max(0, f.u1 - f.u0 - 2 * r), v = f.v0 + r + rnd() * Math.max(0, f.v1 - f.v0 - 2 * r);
    const p = at(f, u, v);
    if (!inside(p, pts) || keep.some(k => Math.hypot(k[0] - p[0], k[1] - p[1]) < k[2] + r)) continue;
    if (![[r, 0], [-r, 0], [0, r], [0, -r]].every(([a, b]) => inside([p[0] + a, p[1] + b], pts))) continue;
    keep.push([p[0], p[1], r]);
    // Front (+z of the part) faces south, give or take 30 degrees; for a part axis (ax, az) the front is (az, -ax).
    const a = (rnd() - 0.5) * 1.0;
    for (const name of names) out.put(name, p[0], y, p[1], -Math.cos(a), Math.sin(a), null, null);
    return true;
  }
  return false;
}

function parapet(out, pts, y, h, c) {
  const t = 0.18, top = c.clone().multiplyScalar(1.08);
  for (const w of walls(pts)) {
    const [px, pz] = w.p, [dx, dz] = w.d, [nx, nz] = w.n, L = w.L;
    const P = (s, o, yy) => [px + dx * s - nx * o, yy, pz + dz * s - nz * o];
    out.quad(P(0, 0, y), P(L, 0, y), P(L, 0, y + h), P(0, 0, y + h), c, [nx, 0, nz]);                            // outside, flush with the wall
    out.quad(P(0, t, y), P(L, t, y), P(L, t, y + h), P(0, t, y + h), c.clone().multiplyScalar(0.9), [-nx, 0, -nz]); // terrace side
    out.quad(P(0, 0, y + h), P(L, 0, y + h), P(L, t, y + h), P(0, t, y + h), top, [0, 1, 0]);                    // coping
  }
}

function shedRoof(out, b, y, wall) {
  if (b.pts.length !== 4) return;
  const f = frame(b.pts), L = f.u1 - f.u0, span = f.v1 - f.v0, rise = Math.min(2.4, span * 0.14), o = 0.4;
  const c = at(f, (f.u0 + f.u1) / 2, (f.v0 + f.v1) / 2);
  // The satellite's roof colour, pulled toward galvanised grey (blue and red sheds stay blue and red).
  const sheet = b.roof ? new THREE.Color(b.roof).lerp(SHEET, 0.4) : SHEET;
  // The sheet runs out past the walls and passes over their tops; lower it so it meets them there.
  const yb = y - rise * (2 * o) / (span + 2 * o);
  // Ridge along u: the part's x axis is along (ax, az) = u, its z across.
  for (const name of ['roofSheet', 'roofUnder', 'roofRidge']) out.put(name, c[0], yb, c[1], f.ux, f.uz, null, sheet, L + 2 * o, rise, span + 2 * o);
  // Gable ends in the wall colour, seen from both sides.
  for (const u of [f.u0, f.u1]) {
    const A = at(f, u, f.v0), B = at(f, u, f.v1), C = at(f, u, (f.v0 + f.v1) / 2);
    const a = [A[0], y, A[1]], bb = [B[0], y, B[1]], cc = [C[0], yb + rise, C[1]];
    out.tri(a, bb, cc, wall); out.tri(bb, a, cc, wall);
  }
}

function house(out, b, rnd, wall, pts, f, y0, lv, top, yr) {
  chajjas(out, pts, y0, lv, top, wall, new Set());
  const keep = [];
  const big = area(pts) > 350;
  if (big) {
    const n = Math.min(14, Math.floor(area(pts) / 180));
    for (let i = 0; i < n; i++) roofItem(out, ['acBody', 'acFan'], pts, f, yr, rnd, keep, 0.7);
    stairRoom(out, pts, f, yr, wall, rnd);
    return;
  }
  if (area(pts) > 40 && Math.min(f.u1 - f.u0, f.v1 - f.v0) > 5.5) {
    const s = stairRoom(out, pts, f, yr, wall, rnd);
    if (s) {
      tanks(out, s.p[0], s.y, s.p[1], s.ax, s.az, 1 + Math.floor(rnd() * 2), rnd);
      keep.push([s.p[0], s.p[1], 2.6]);
    }
    if (rnd() < 0.45) roofItem(out, HEATER, pts, f, yr, rnd, keep, 1.3);
    if (rnd() < 0.5) roofItem(out, ['dish'], pts, f, yr, rnd, keep, 0.5);
  } else if (area(pts) > 12) {
    const c = [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
    if (inside(c, pts)) tanks(out, c[0], yr, c[1], f.ux, f.uz, 1, rnd);
  }
}

function chajjas(out, pts, y0, floors, top, wall, skip) {
  // Sunshades are cast concrete, usually left unpainted or faded well past the wall colour.
  const shade = wall.clone().lerp(new THREE.Color('#cfc8ba'), 0.45);
  for (const w of walls(pts)) {
    if (w.L < 2.6 || skip.has(w.i)) continue;
    for (const s of windows(w.L)) for (let fl = 0; fl < floors; fl++) {
      if (fl * LEVEL + WIN_TOP > top) continue;
      out.put('chajja', w.p[0] + w.d[0] * s, y0 + fl * LEVEL + WIN_TOP + 0.08, w.p[1] + w.d[1] * s, w.d[0], w.d[1], shade, null);
    }
  }
}

function apartment(out, b, rnd, wall, pts, f, y0, lv, top, yr) {
  const rail = RAIL[Math.floor(rnd() * RAIL.length)];
  // Balconies on the two longest faces, every second window bay, on every floor above the ground.
  const long = walls(pts).sort((a, c) => c.L - a.L).slice(0, 2);
  const bleached = wall.clone().lerp(new THREE.Color('#e8e2d4'), 0.18); // balcony concrete weathers paler than the wall
  for (const w of long) windows(w.L).forEach((s, j) => {
    if (j % 2) return;
    for (let fl = 1; fl < lv; fl++) for (const name of ['balconySlab', 'balconyTint', 'balconyTrim'])
      out.put(name, w.p[0] + w.d[0] * s, y0 + fl * LEVEL, w.p[1] + w.d[1] * s, w.d[0], w.d[1], bleached, rail);
  });
  chajjas(out, pts, y0, lv, top, wall, new Set(long.map(w => w.i)));
  const lift = stairRoom(out, pts, f, yr, wall, rnd, 1.2, 1.6, 1.2);
  const stair = stairRoom(out, pts, f, yr, wall, rnd, 1, 1.1, 1.3);
  if (lift) tanks(out, lift.p[0], lift.y, lift.p[1], lift.ax, lift.az, 3, rnd);
  if (stair) tanks(out, stair.p[0], stair.y, stair.p[1], stair.ax, stair.az, 2, rnd);
  const keep = [lift, stair].filter(Boolean).map(s => [s.p[0], s.p[1], 3.5]);
  for (let i = 0; i < 3; i++) roofItem(out, HEATER, pts, f, yr, rnd, keep, 1.3);
}

/** One chunk's detail as a single geometry, or null when there is nothing to add. */
export function townGeometry(list) {
  if (!kit) return null;
  const out = new Out();
  for (const b of list) {
    if (b.campus) continue;
    const pts = orient(b.pts), rnd = rng(hash(b.id)), wall = new THREE.Color(b.wall ?? '#e8e0d0');
    const y0 = b.base, H = Math.max(3, b.h), y1 = y0 + H, lv = b.levels;
    if (b.style === 'shed') { shedRoof(out, b, y1 + 0.02, wall); continue; }
    const hasPar = b.parapet ?? H > 6, par = hasPar ? 1.1 : 0, top = H - par - 0.4;
    let yr = y1 - par;
    if (!hasPar && area(pts) > 12) { parapet(out, pts, y1, 0.9, wall.clone().multiplyScalar(0.96)); yr = y1; }
    const f = frame(pts);
    if (lv >= 5) apartment(out, b, rnd, wall, pts, f, y0, lv, top, yr);
    else house(out, b, rnd, wall, pts, f, y0, lv, top, yr);
  }
  return out.p.length ? out.geometry() : null;
}
