import { randomFrom } from '../util.js';
import * as THREE from 'three';
import { ENV, SKY_GLSL } from '../env.js';
import { PAL } from '../palette.js';
import { slabPts, boxPts } from '../physics/collide.js';
import { loadAround } from './stream.js';
import { loadTownKit, whenKit, kitReady, townGeometry } from './town.js';
import { detailMaterial } from '../surface.js';
import { insideOutline, toPiece } from './outline.js';

// Facade styles (aFac.z). Windows, floor lines, weathering and roofs are drawn by one shared shader from
// these attributes; 14-18 are the roof surfaces (solar cells, flat-roof concrete, clay tiles, sheet metal,
// parapet trim). Walls of parapet buildings carry style + 0.25 so the shader can place the coping shadow.
export const STYLE = { plain: 0, beige: 0, pes: 1, pesLight: 1, ribbon: 2, shed: 3, kiosk: 4, glass: 5, pesGrid: 6, inner: 7, floor: 8, court: 9, pixel: 10, strip: 11, mrd: 12, kims: 13, solar: 14, roof: 15, tile: 16, sheet: 17, trim: 18 };
const LEVEL = 3.5;
const DETAIL_FAR = 110;
const col = new THREE.Color();

/** Orient a ring so that (dz, -dx) of each edge points outward (positive shoelace area in x,z). */
export function orient(pts) {
  let a = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  return a > 0 ? pts : [...pts].reverse();
}
/** Move every vertex inward by d (mitred, capped). */
export function inset(pts, d) {
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const p = pts[(i + n - 1) % n], c = pts[i], q = pts[(i + 1) % n];
    const e1 = norm(c[0] - p[0], c[1] - p[1]), e2 = norm(q[0] - c[0], q[1] - c[1]);
    const n1 = [e1[1], -e1[0]], n2 = [e2[1], -e2[0]];
    const k = 1 + n1[0] * n2[0] + n1[1] * n2[1];
    let mx = (n1[0] + n2[0]) / Math.max(k, 0.25), mz = (n1[1] + n2[1]) / Math.max(k, 0.25);
    const ml = Math.hypot(mx, mz); if (ml > 3) { mx *= 3 / ml; mz *= 3 / ml; }
    out.push([c[0] - mx * d, c[1] - mz * d]);
  }
  return out;
}
const norm = (x, z) => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
const inside = ([x, z], pts) => insideOutline(x, z, pts);

/** Growable typed buffers for one merged geometry. */
export class Batch {
  constructor() { this.p = []; this.n = []; this.c = []; this.f = []; this.hl = []; }
  v(x, y, z, nx, ny, nz, c, f0 = 0, f1 = 0, f2 = -1, f3 = 0, half = 0) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(c.r, c.g, c.b); this.f.push(f0, f1, f2, f3); this.hl.push(half);
  }
  tri(a, b, c, n, color, fac = [0, 0, -1, 0], half = 0) {
    for (const [v, k] of [[a, 0], [b, 1], [c, 2]]) this.v(v[0], v[1], v[2], n[0], n[1], n[2], color, fac[k * 4 + 0] ?? fac[0], fac[k * 4 + 1] ?? fac[1], fac[k * 4 + 2] ?? fac[2], fac[k * 4 + 3] ?? fac[3], half);
  }
  /** Quad a-b-c-d (counter-clockwise seen from the front). */
  quad(a, b, c, d, n, color, facs, half = 0) {
    const [fa, fb, fc, fd] = facs ?? [[0, 0, -1, 0], [0, 0, -1, 0], [0, 0, -1, 0], [0, 0, -1, 0]];
    for (const [v, f] of [[a, fa], [b, fb], [c, fc], [a, fa], [c, fc], [d, fd]]) this.v(v[0], v[1], v[2], n[0], n[1], n[2], color, f[0], f[1], f[2], f[3], half);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aFac', new THREE.Float32BufferAttribute(this.f, 4));
    g.setAttribute('aHalf', new THREE.Float32BufferAttribute(this.hl, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

/** A flat polygon at height y facing up (or down). With a style, aFac carries world x/z for the roof shader.
 *  holes: courtyard rings cut out of the cap (run 245). */
export function cap(batch, pts, y, color, up = true, style = -1, holes = []) {
  const flat = [pts, ...holes].flat();
  const tris = THREE.ShapeUtils.triangulateShape(
    pts.map(([x, z]) => new THREE.Vector2(x, z)),
    holes.map(h => h.map(([x, z]) => new THREE.Vector2(x, z))));
  const fac = (...P) => style < 0 ? undefined : P.flatMap(p => [p[0], p[2], style, 0]);
  for (const [i, j, k] of tris) {
    const a = flat[i], b = flat[j], c = flat[k];
    const ny = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
    const flip = (ny < 0) === up;
    const A = [a[0], y, a[1]], B = [b[0], y, b[1]], C = [c[0], y, c[1]];
    if (flip) batch.tri(A, C, B, [0, up ? 1 : -1, 0], color, fac(A, C, B)); else batch.tri(A, B, C, [0, up ? 1 : -1, 0], color, fac(A, B, C));
  }
}

/** A yaw-rotated box merged into a batch (sides + top; the underside is never seen on steps/clutter). */
function batchBox(batch, x, y, z, w, h, d, rot, color, phys) {
  const pts = boxPts(x, z, w, d, rot);
  if (phys) phys.push([pts, y, y + h]);
  for (let i = 0; i < 4; i++) {
    const a = pts[i], b = pts[(i + 1) % 4], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
    batch.quad([a[0], y, a[1]], [a[0], y + h, a[1]], [b[0], y + h, b[1]], [b[0], y, b[1]], [dz / L, 0, -dx / L], color.clone().multiplyScalar(0.92));
  }
  cap(batch, pts, y + h, color);
}
/** A low-segment cylinder (water tank) merged into a batch. */
function batchCyl(batch, x, y, z, r, h, color, phys, seg = 10) {
  const pts = [];
  for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2; pts.push([x + Math.cos(a) * r, z + Math.sin(a) * r]); }
  if (phys) phys.push([pts, y, y + h]);
  for (let i = 0; i < seg; i++) {
    const a = pts[i], b = pts[(i + 1) % seg], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
    batch.quad([a[0], y, a[1]], [a[0], y + h, a[1]], [b[0], y + h, b[1]], [b[0], y, b[1]], [dz / L, 0, -dx / L], color.clone().multiplyScalar(0.9));
  }
  cap(batch, pts, y + h, color);
}
/** Entrance steps, a side ramp and (on wide doors) railings + a canopy slab.
 *  The door top gh gives the floor: floorY = y0 + gh - 2.6, graded ground is
 *  y0 + 0.3, so the flight rises plinth metres (0.45 normally, three 15 cm
 *  treads; the EC main lobby sits on a 1.5 m plinth and gets a broad ten-tread
 *  flight with a deep landing, cheek wall and stepped handrails). Every tread
 *  registers its own collision prism. */
function entrance(batch, phys, cx, cz, ux, uz, nx, nz, doorW, y0, gh = 3.35) {
  const rot = Math.atan2(-uz, ux), stone = new THREE.Color('#c9c0ae'), dark = new THREE.Color('#4a4d50');
  const floorY = y0 + gh - 2.6, groundY = y0 + 0.3, rise = Math.max(0.15, floorY - groundY);
  const grand = doorW >= 4 && rise > 0.8;
  const W = doorW + (grand ? 3.6 : 0.9);
  const steps = Math.max(1, Math.round(rise / 0.15)), riser = rise / steps;
  const treadD = grand ? 0.38 : 0.34, landingD = grand ? 1.7 : 0.56;
  const run = landingD + steps * treadD;
  const at = (u, v) => [cx + ux * u + nx * v, cz + uz * u + nz * v];
  // Paved apron in front of the door, flush with the graded ground: steps and
  // the side ramp land on paving, never straight onto grass.
  { const [x, z] = at(0.4, run / 2 + 0.6);
    batchBox(batch, x, y0 - 0.02, z, W + 3.4, 0.31, run + 2.6, rot, new THREE.Color('#b7ae9c'), null);
    const [kx, kz] = at(0.4, run + 1.92);
    batchBox(batch, kx, y0 - 0.02, kz, W + 3.4, 0.36, 0.16, rot, new THREE.Color('#8f897d'), null); }
  // Glazed sidelights + transom in a dark frame inside the opening, centre left
  // open to walk through: the doorway reads as a real entrance, not a glowing
  // portal into the lit hall. The transom is over head height.
  if (doorW >= 2.2) {
    const glass = new THREE.Color('#2c424e'), frame = new THREE.Color('#33373b');
    const sideW = Math.min(0.85, doorW * 0.24), openW = doorW - sideW * 2;
    for (const side of [-1, 1]) {
      const u = side * (openW / 2 + sideW / 2);
      const [x, z] = at(u, -0.06);
      batchBox(batch, x, floorY - 0.03, z, sideW, 2.42, 0.07, rot, glass, null); // no phys: sidelight collision blocked off-centre door paths (library probe)
      const [px, pz] = at(u, -0.02);
      batchBox(batch, px, floorY - 0.03, pz, sideW + 0.08, 0.1, 0.1, rot, frame, null); // sill
      batchBox(batch, px, floorY - 0.03, pz, 0.07, 2.42, 0.1, rot, frame, null); // centre mullion
      const [hx, hz] = at(side * (openW / 2 + 0.09), 0.1);
      batchBox(batch, hx, floorY + 0.8, hz, 0.05, 0.62, 0.05, rot, new THREE.Color('#c9cdd0'), null); // pull handle
    }
    const [tx, tz] = at(0, -0.06);
    batchBox(batch, tx, floorY + 2.39, tz, doorW, 0.21, 0.07, rot, glass, null); // transom glass
    const [fx, fz] = at(0, -0.02);
    batchBox(batch, fx, floorY + 2.33, fz, doorW + 0.1, 0.09, 0.11, rot, frame, null); // transom rail
    for (const side of [-1, 1]) { const [x, z] = at(side * (doorW / 2 - 0.04), -0.02); batchBox(batch, x, floorY - 0.03, z, 0.09, 2.63, 0.11, rot, frame, null); }
  }
  // Landing against the wall at floor level, then the flight down to the apron.
  // The -u side carries a stone cheek following the flight; the +u side is the ramp.
  const flight = [[landingD / 2, landingD, floorY]];
  for (let k = 1; k <= steps; k++) flight.push([landingD + (k - 0.5) * treadD, treadD, floorY - k * riser]);
  for (const [v, d, top] of flight) {
    const [x, z] = at(0, v); batchBox(batch, x, y0, z, W, top - y0, d, rot, stone, phys);
    if (rise > 0.8) { const [qx, qz] = at(-W / 2 - 0.14, v); batchBox(batch, qx, y0, qz, 0.28, top - y0 + 0.14, d, rot, stone.clone().multiplyScalar(0.94), phys); }
  }
  // Ramp wedge on the +u side, walked as shallow slabs under the sloped surface.
  const ru = W / 2 + 0.62;
  const A = at(ru - 0.55, 0.1), B = at(ru + 0.55, 0.1), C = at(ru + 0.55, run), D = at(ru - 0.55, run);
  batch.quad([A[0], floorY, A[1]], [B[0], floorY, B[1]], [C[0], groundY - 0.02, C[1]], [D[0], groundY - 0.02, D[1]], [nx * 0.27, 0.96, nz * 0.27], stone);
  batch.quad([D[0], y0, D[1]], [D[0], groundY - 0.02, D[1]], [A[0], floorY, A[1]], [A[0], y0, A[1]], [-ux, 0, -uz], stone.clone().multiplyScalar(0.88));
  batch.quad([B[0], y0, B[1]], [B[0], floorY, B[1]], [C[0], groundY - 0.02, C[1]], [C[0], y0, C[1]], [ux, 0, uz], stone.clone().multiplyScalar(0.88));
  const slabs = Math.max(3, steps);
  for (let k = 0; k < slabs; k++) {
    const v = 0.1 + (k + 0.5) * (run - 0.1) / slabs;
    const [x, z] = at(ru, v);
    if (phys) phys.push([boxPts(x, z, 1.1, (run - 0.1) / slabs + 0.04, rot), y0, floorY - (v / run) * rise]);
  }
  if (doorW < 2.2) return;
  // Railings: posts down both sides of the flight, stepped handrails between.
  for (const side of [-1, 1]) {
    const u = side * (W / 2 - 0.06) + (side > 0 && rise > 0.8 ? 1.24 : 0); // +u rail guards the ramp's outer edge on a raised entrance
    for (let k = 0; k < flight.length; k++) {
      const [v, d, top] = flight[k];
      if (k % 3 === 0 || k === flight.length - 1) { const [x, z] = at(u, v); batchBox(batch, x, top, z, 0.05, 0.85, 0.05, rot, dark, null); }
      const [x, z] = at(u, v); batchBox(batch, x, top + 0.85, z, 0.05, 0.05, d + 0.04, rot, dark, null);
    }
  }
  // Canopy over the door: a slab with a dark fascia edge, held by tie rods back
  // to wall plates (the old end brackets read as two floating speaker boxes).
  const canopyW = doorW + (grand ? 2.6 : 1.5), canopyD = grand ? 2.3 : 1.62;
  const [ax, az] = at(0, canopyD / 2 - 0.03);
  batchBox(batch, ax, floorY + 2.77, az, canopyW, 0.14, canopyD, rot, new THREE.Color(PAL.pesTrim), null);
  { const [x, z] = at(0, canopyD - 0.06); batchBox(batch, x, floorY + 2.69, z, canopyW, 0.3, 0.07, rot, dark, null); } // fascia
  for (const side of [-1, 1]) {
    const u = side * (canopyW / 2 - 0.2);
    // Stepped tie rod from the canopy front corner up to a plate on the wall.
    for (let k = 0; k < 5; k++) {
      const [x, z] = at(u, canopyD - 0.17 - k * 0.3);
      batchBox(batch, x, floorY + 2.87 + k * 0.22, z, 0.045, 0.05, 0.34, rot, dark, null);
    }
    const [px, pz] = at(u, 0.05);
    batchBox(batch, px, floorY + 3.8, pz, 0.22, 0.34, 0.08, rot, dark, null); // wall plate
    // PA speaker mounted flush under the canopy against the wall, grille out.
    const [sx, sz] = at(u, 0.2);
    batchBox(batch, sx, floorY + 2.03, sz, 0.36, 0.52, 0.3, rot, new THREE.Color('#24262a'), null);
    const [gx, gz] = at(u, 0.37);
    batchBox(batch, gx, floorY + 2.11, gz, 0.28, 0.36, 0.04, rot, new THREE.Color('#4c5157'), null);
    const [bx, bz] = at(u, 0.06);
    batchBox(batch, bx, floorY + 2.55, bz, 0.08, 0.24, 0.14, rot, dark, null); // wall bracket
  }
}
/** Roof clutter for campus blocks (the town kit dresses only non-campus roofs): AC outdoor units along
 *  the parapet strip the solar rows keep clear, and black water tanks at the corners, seeded by the
 *  building id so every visit matches. Returns solar-skip polygons around the tanks. */
function roofClutter(batch, phys, b, inner, yr) {
  const skips = [];
  let seed = 7; for (const ch of String(b.id ?? '')) seed = (seed * 31 + ch.charCodeAt(0)) % 2147483646;
  const rnd = randomFrom(seed);
  const ac = new THREE.Color('#cfd2d0'), grille = new THREE.Color('#555a5e'), tank = new THREE.Color('#26282a');
  let placed = 0;
  for (let i = 0; i < inner.length && placed < 12; i++) {
    const p = inner[i], q = inner[(i + 1) % inner.length];
    const dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz); if (L < 7) continue;
    const ux = dx / L, uz = dz / L, nx = dz / L, nz = -dx / L; // outward, toward the parapet
    for (let u = 3 + rnd() * 6; u < L - 2.5 && placed < 12; u += 13 + rnd() * 9) {
      const x = p[0] + ux * u - nx * 0.5, z = p[1] + uz * u - nz * 0.5, rot = Math.atan2(-uz, ux); // 0.85 m in from the outer wall, clear of the solar keep-out
      batchBox(batch, x, yr, z, 1.15, 0.78, 0.48, rot, ac, phys);
      batchBox(batch, x, yr + 0.78, z, 0.92, 0.05, 0.34, rot, grille, null);
      placed++;
    }
  }
  const area = Math.abs(inner.reduce((a, p, i) => { const q = inner[(i + 1) % inner.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
  const nTank = Math.min(3, Math.floor(area / 700));
  const cx = inner.reduce((a, p) => a + p[0], 0) / inner.length, cz = inner.reduce((a, p) => a + p[1], 0) / inner.length;
  const corners = [...inner].sort((a, b2) => Math.hypot(b2[0] - cx, b2[1] - cz) - Math.hypot(a[0] - cx, a[1] - cz));
  for (let k = 0; k < nTank && k < corners.length; k++) {
    const c = corners[k * 2 % corners.length];
    const x = c[0] + (cx - c[0]) * 0.09, z = c[1] + (cz - c[1]) * 0.09;
    if (!inside([x, z], inner)) continue;
    batchCyl(batch, x, yr + 0.18, z, 0.88, 1.3, tank, phys);
    batchCyl(batch, x, yr, z, 0.98, 0.18, grille, phys);
    skips.push([[x - 1.9, z - 1.9], [x + 1.9, z - 1.9], [x + 1.9, z + 1.9], [x - 1.9, z + 1.9]]);
  }
  return skips;
}

function wallColor(b) {
  if (b.style === 'pes' || b.style === 'pesGrid' || b.style === 'pixel') return col.set(PAL.pes).clone();
  if (b.style === 'pesLight') return col.set(PAL.pesLight).clone();
  if (b.style === 'beige') return col.set('#cdbba0').clone();
  return col.set(b.wall ?? '#e8e0d0').clone();
}

/** Add one building (walls with facade attributes, door openings, parapet, roof, optional solar rows) to a batch.
 *  phys (optional) collects the matching collision prisms: [pts, y0, y1]. */
function addBuilding(batch, b, phys, courts = []) {
  const pts = orient(b.pts);
  const y0 = b.base, H = Math.max(3, b.h), y1 = y0 + H, yOff = b.yOff ?? 0;
  const style = STYLE[b.style] ?? 0;
  const wall = wallColor(b);
  const pesLike = /pes/.test(b.style ?? '');
  const trim = pesLike ? new THREE.Color(PAL.pesTrim) : wall.clone().multiplyScalar(0.9);
  const parapet = (b.parapet ?? H > 6) && style !== STYLE.shed && b.roofShape !== 'hip' ? 1.1 : 0;
  const winTop = H - yOff - parapet - 0.4;
  const cream = new THREE.Color(PAL.pesCream);
  // Faces that look into a campus courtyard get the cream corridor facade instead of the terracotta skin.
  const intoCourt = (p, q, n) => pesLike && courts.some(c => inside([(p[0] + q[0]) / 2 + n[0] * 1.5, (p[1] + q[1]) / 2 + n[2] * 1.5], c));
  // Walls, split around door openings (with a lintel above and reveals through the wall's thickness).
  // Courtyard hole rings (run 245) traverse the other way so their faces look into the courtyard.
  const rings = [pts, ...(b.holes ?? []).map(h => [...orient(h)].reverse())];
  for (const [ringIdx, ring] of rings.entries()) for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    const dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz); if (L < 0.05) continue;
    const n = [dz / L, 0, -dx / L], half = L / 2, ux = dx / L, uz = dz / L;
    const court = intoCourt(p, q, n), est = court ? STYLE.court : style, ecol = court ? cream : wall;
    const f = (u, y) => [u - half, y - yOff, est + (parapet ? 0.25 : 0), winTop];
    const at = (u, y) => [p[0] + ux * u, y, p[1] + uz * u];
    const piece = (ua, ub, ya, yb) => { if (ub - ua > 0.01 && yb - ya > 0.01) batch.quad(at(ua, ya), at(ua, yb), at(ub, yb), at(ub, ya), n, ecol, [f(ua, ya - y0), f(ua, yb - y0), f(ub, yb - y0), f(ub, ya - y0)], half); };
    const gaps = ringIdx === 0 ? (b.doors ?? []).filter(d => d[0] === i).sort((a, c) => a[1] - c[1]) : [];
    // Buildings you can walk into collide as 0.28 m wall slabs (outer face to the inner skin) around the open floor.
    const wallSolid = (ua, ub, ya, yb) => { if (phys && b.open && ub - ua > 0.01) phys.push([slabPts([p[0] + ux * ua, p[1] + uz * ua], [p[0] + ux * ub, p[1] + uz * ub], 0.28, -1), ya, yb]); };
    let u = 0;
    for (const [, g0, g1, gh, primary, logicalW, centreU] of gaps) {
      piece(u, g0, y0, y1); piece(g0, g1, y0 + gh, y1);
      wallSolid(u, g0, y0, b.open + 0.2); wallSolid(g0, g1, y0 + gh, b.open + 0.2);
      // Reveals: jambs and head, 0.3 m deep into the wall.
      const inX = -n[0] * 0.3, inZ = -n[2] * 0.3, top = y0 + gh;
      const A = at(g0, y0), B = at(g1, y0);
      batch.quad([A[0], y0, A[2]], [A[0] + inX, y0, A[2] + inZ], [A[0] + inX, top, A[2] + inZ], [A[0], top, A[2]], [ux, 0, uz], trim);
      batch.quad([B[0], top, B[2]], [B[0] + inX, top, B[2] + inZ], [B[0] + inX, y0, B[2] + inZ], [B[0], y0, B[2]], [-ux, 0, -uz], trim);
      batch.quad([A[0], top, A[2]], [A[0] + inX, top, A[2] + inZ], [B[0] + inX, top, B[2] + inZ], [B[0], top, B[2]], [0, -1, 0], trim);
      if (b.campus && b.open && primary !== 0) { const mid = at(centreU ?? (g0 + g1) / 2, y0); entrance(batch, phys, mid[0], mid[2], ux, uz, n[0], n[2], logicalW ?? g1 - g0, y0, gh); }
      u = g1;
    }
    piece(u, L, y0, y1);
    wallSolid(u, L, y0, b.open + 0.2);
  }
  // Campus kiosks (the Food Truck by Boys Hostel, Food Point, security) are plain
  // painted boxes in the bake: dress each face with a glazed serving band, a
  // counter sill, an awning and a roof fascia so none reads as a blank white slab.
  if (b.campus && b.style === 'kiosk') {
    const glass = new THREE.Color('#26363f'), frame = new THREE.Color('#3b3330');
    const awning = new THREE.Color('#c4673f'), sill = new THREE.Color('#8a5a36');
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      const dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz); if (L < 3) continue;
      const ux = dx / L, uz = dz / L, nx = dz / L, nz = -dx / L, rot = Math.atan2(-uz, ux);
      const at = (u, v) => [(p[0] + q[0]) / 2 + ux * u + nx * v, (p[1] + q[1]) / 2 + uz * u + nz * v];
      const bandW = Math.min(L - 1.2, 7.5);
      let [x, z] = at(0, 0.07);
      batchBox(batch, x, y0 + 1.15, z, bandW, 1.35, 0.09, rot, glass, null); // serving glazing
      for (let k = -2; k <= 2; k++) { const [mx, mz] = at(k * bandW / 5, 0.12); batchBox(batch, mx, y0 + 1.15, mz, 0.07, 1.35, 0.05, rot, frame, null); }
      [x, z] = at(0, 0.3);
      batchBox(batch, x, y0 + 1.02, z, bandW + 0.3, 0.09, 0.55, rot, sill, null); // counter
      [x, z] = at(0, 0.55);
      batchBox(batch, x, y0 + 2.72, z, bandW + 0.8, 0.09, 1.15, rot, awning, null); // awning
      [x, z] = at(0, 1.1);
      batchBox(batch, x, y0 + 2.5, z, bandW + 0.8, 0.24, 0.05, rot, frame, null); // awning valance
      [x, z] = at(0, 0.09);
      batchBox(batch, x, y1 - 0.55, z, L - 0.2, 0.5, 0.12, rot, awning, null); // roof fascia band
      // A door leaf with a porthole at one end of each long face.
      if (L > 6) {
        const [dx2, dz2] = at(L / 2 - 1.1, 0.07);
        batchBox(batch, dx2, y0 + 0.05, dz2, 0.95, 2.15, 0.09, rot, frame, null);
        const [gx, gz] = at(L / 2 - 1.1, 0.13);
        batchBox(batch, gx, y0 + 1.45, gz, 0.5, 0.55, 0.04, rot, glass, null);
      }
    }
  }
  // Feature strip (Pixel Park's entrance bay): stacked blue curtain glass and yellow balconies, standing 0.12 m proud.
  for (let sp of b.strips ?? []) {
    // The edge nearest the strip's centre, and where along it the centre falls.
    let best = null;
    for (let i = 0; i < pts.length; i++) {
      const P = pts[i], Q = pts[(i + 1) % pts.length], ex = Q[0] - P[0], ez = Q[1] - P[1], l2 = ex * ex + ez * ez || 1;
      const t = Math.max(0, Math.min(1, ((sp.c[0] - P[0]) * ex + (sp.c[1] - P[1]) * ez) / l2));
      const d = Math.hypot(P[0] + ex * t - sp.c[0], P[1] + ez * t - sp.c[1]);
      if (!best || d < best.d) best = { d, P, Q, t };
    }
    const { P: p, Q: q } = best;
    const dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L, n = [dz / L, 0, -dx / L];
    sp = { ...sp, u0: best.t * L - sp.w / 2, u1: best.t * L + sp.w / 2 };
    const at = (u, y) => [p[0] + ux * u + n[0] * 0.12, y, p[1] + uz * u + n[2] * 0.12];
    const ya = y0 + (sp.from ?? 1.4) * LEVEL, yb = y1 - parapet - 0.5, hw = (sp.u1 - sp.u0) / 2, fs = (u, y) => [u, y - y0, STYLE.strip, yb - y0];
    batch.quad(at(sp.u0, ya), at(sp.u0, yb), at(sp.u1, yb), at(sp.u1, ya), n, col.set('#d9a93a').clone(), [fs(-hw, ya), fs(-hw, yb), fs(hw, yb), fs(hw, ya)], hw);
    const ledge = new THREE.Color(PAL.pesTrim);
    batch.quad(at(sp.u0 - 0.6, ya), at(sp.u0 - 0.6, ya + 0.3), at(sp.u1 + 0.6, ya + 0.3), at(sp.u1 + 0.6, ya), n, ledge);
  }
  // The building's volume: everything above the open ground floor, or all of it, up to the roof surface.
  const roofY = b.roofShape === 'hip' ? y1 : y1 - parapet;
  if (phys) phys.push([pts, b.open ?? y0, roofY, undefined, b.holes]);
  if (b.roofShape === 'hip' && pts.length === 4) {
    // A grid of small hip roofs (the food court's row of clay-tile peaks), or one over the whole block.
    const [nu, nv] = b.peaks ?? [1, 1], [A, B, C, D] = pts;
    const at = (s, t) => { const p = [A[0] + (B[0] - A[0]) * s, A[1] + (B[1] - A[1]) * s], q = [D[0] + (C[0] - D[0]) * s, D[1] + (C[1] - D[1]) * s]; return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; };
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) hipRoof(batch, [at(i / nu, j / nv), at((i + 1) / nu, j / nv), at((i + 1) / nu, (j + 1) / nv), at(i / nu, (j + 1) / nv)], y1, phys);
    return;
  }
  if (parapet) {
    const inner = inset(pts, 0.35), yr = y1 - parapet;
    for (let i = 0; i < inner.length; i++) {
      const p = inner[i], q = inner[(i + 1) % inner.length], P = pts[i], Q = pts[(i + 1) % pts.length];
      const dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz) || 1;
      // Terrace-side face and coping take the trim style: u along the parapet, v up the face / across the coping.
      batch.quad([q[0], yr, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], [p[0], yr, p[1]], [-dz / L, 0, dx / L], trim,
        [[L, 0, STYLE.trim, 0], [L, parapet, STYLE.trim, 0], [0, parapet, STYLE.trim, 0], [0, 0, STYLE.trim, 0]]);
      batch.quad([P[0], y1, P[1]], [p[0], y1, p[1]], [q[0], y1, q[1]], [Q[0], y1, Q[1]], [0, 1, 0], trim,
        [[0, 0, STYLE.trim, 1], [0, 0.35, STYLE.trim, 1], [L, 0.35, STYLE.trim, 1], [L, 0, STYLE.trim, 1]]);
      if (phys) phys.push([[P, Q, q, p], yr, y1]); // parapet ring, edge by edge
    }
    // Courtyard parapets mirror the outer one: coping on the hole edge, terrace face 0.35 m back into the roof.
    const holeCaps = [];
    for (const hole of b.holes ?? []) {
      const ring = orient(hole), back = inset(ring, -0.35);
      holeCaps.push(back);
      for (let i = 0; i < ring.length; i++) {
        const P = ring[i], Q = ring[(i + 1) % ring.length], p = back[i], q = back[(i + 1) % back.length];
        const dx = Q[0] - P[0], dz = Q[1] - P[1], L = Math.hypot(dx, dz) || 1;
        batch.quad([q[0], yr, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], [p[0], yr, p[1]], [-dz / L, 0, dx / L], trim,
          [[L, 0, STYLE.trim, 0], [L, parapet, STYLE.trim, 0], [0, parapet, STYLE.trim, 0], [0, 0, STYLE.trim, 0]]);
        batch.quad([P[0], y1, P[1]], [Q[0], y1, Q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], [0, 1, 0], trim,
          [[0, 0, STYLE.trim, 1], [L, 0, STYLE.trim, 1], [L, 0.35, STYLE.trim, 1], [0, 0.35, STYLE.trim, 1]]);
        if (phys) phys.push([[P, Q, q, p], yr, y1]);
      }
    }
    cap(batch, inner, yr, col.set(b.roof ?? '#9a948a').clone(), true, STYLE.roof, holeCaps);
    const skips = b.campus ? roofClutter(batch, phys, b, inner, yr) : [];
    if (b.solar) solarRows(batch, inner, yr, phys, [...(b.solarSkip ?? []), ...skips]);
  } else {
    cap(batch, pts, y1, col.set(b.style === 'shed' ? (b.roof ?? '#8d9499') : b.roof ?? '#9a948a').clone(), true,
      b.style === 'shed' ? STYLE.sheet : STYLE.roof, b.holes ?? []);
  }
}

/** Terracotta hip roof over a rectangle: ridge along the long side. */
function hipRoof(batch, pts, y, phys) {
  const tile = new THREE.Color('#b25b3c'), eave = 0.5;
  const [a, b, c, d] = pts, lab = Math.hypot(b[0] - a[0], b[1] - a[1]), lbc = Math.hypot(c[0] - b[0], c[1] - b[1]);
  const [p0, p1, p2, p3] = lab >= lbc ? [a, b, c, d] : [b, c, d, a];
  const cx = (p0[0] + p2[0]) / 2, cz = (p0[1] + p2[1]) / 2, ux = (p1[0] - p0[0]), uz = (p1[1] - p0[1]), L = Math.hypot(ux, uz), S = Math.hypot(p3[0] - p0[0], p3[1] - p0[1]);
  const r = Math.max(0, (L - S) / 2) / L, rise = S * 0.38;
  const r0 = [cx - ux * r, y + rise, cz - uz * r], r1 = [cx + ux * r, y + rise, cz + uz * r];
  const grow = q => [cx + (q[0] - cx) * (1 + eave / S), cz + (q[1] - cz) * (1 + eave / S)];
  const [e0, e1, e2, e3] = [p0, p1, p2, p3].map(grow).map(q => [q[0], y - 0.15, q[1]]);
  // Tile style: u along the face's contour axis, v the height above the eave, w the rise (for the ridge cap).
  const rl = L || 1, rx = ux / rl, rz = uz / rl;
  const tri = (A, B, C, ax, az) => {
    const n = new THREE.Vector3().crossVectors(new THREE.Vector3(...B).sub(new THREE.Vector3(...A)), new THREE.Vector3(...C).sub(new THREE.Vector3(...A))).normalize();
    const fac = (...P) => P.flatMap(p => [p[0] * ax + p[2] * az, p[1] - y, STYLE.tile, rise]);
    if (n.y < 0) batch.tri(A, C, B, [-n.x, -n.y, -n.z], tile, fac(A, C, B)); else batch.tri(A, B, C, [n.x, n.y, n.z], tile, fac(A, B, C));
  };
  tri(e0, e1, r1, rx, rz); tri(e0, r1, r0, rx, rz); tri(e2, e3, r0, rx, rz); tri(e2, r0, r1, rx, rz);
  tri(e1, e2, r1, -rz, rx); tri(e3, e0, r0, -rz, rx);
  // Collision: the roof as a stack of shrinking slabs following the hip planes (0.25 m steps).
  if (phys) for (let k = 1; k <= 4; k++) { const f = 1 - k / 5; phys.push([[p0, p1, p2, p3].map(q => [cx + (q[0] - cx) * f, cz + (q[1] - cz) * f]), y, y + rise * (k / 5)]); }
}

/** Rows of south-tilted panels over a flat roof, as seen on every PES EC roof. */
function solarRows(batch, ring, y, phys, skip = []) {
  const xs = ring.map(p => p[0]), zs = ring.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const panel = new THREE.Color(PAL.solar), frame = new THREE.Color('#8b8f94');
  const W = 1.9, D = 1.1, rise = 0.45, gapZ = 2.4;
  const keep = inset(ring, 1.4);
  for (let z = z0 + 1.6; z < z1 - 1.2; z += gapZ) for (let x = x0 + 1.4; x < x1 - 1.4; x += W + 0.15) {
    if (!inside([x, z], keep) || !inside([x + W, z + D], keep) || !inside([x + W, z], keep) || !inside([x, z + D], keep)) continue;
    if (skip.some(s => inside([x + W / 2, z + D / 2], s))) continue; // a terrace or skylight kept clear of panels
    // Panel top surface tilted toward the south (+z), low edge at z + D. Solar style: u/v across the panel
    // and a per-panel seed in w, so cell tones and the reflection tilt vary panel to panel.
    const a = [x, y + 0.25 + rise, z], b = [x + W, y + 0.25 + rise, z], c = [x + W, y + 0.25, z + D], d = [x, y + 0.25, z + D];
    const n = new THREE.Vector3(0, D, rise).normalize();
    const seed = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
    batch.quad(a, d, c, b, [n.x, n.y, n.z], panel,
      [[0, 1, STYLE.solar, seed], [0, 0, STYLE.solar, seed], [1, 0, STYLE.solar, seed], [1, 1, STYLE.solar, seed]]);
    // Back face (north) so the row reads from both sides: sheet metal in metres across/up.
    batch.quad([x, y + 0.2, z], a, b, [x + W, y + 0.2, z], [0, 0, -1], frame,
      [[0, 0, STYLE.sheet, 0], [0, 0.5, STYLE.sheet, 0], [W, 0.5, STYLE.sheet, 0], [W, 0, STYLE.sheet, 0]]);
    if (phys) phys.push([[[x, z], [x + W, z], [x + W, z + D], [x, z + D]], y, y + 0.25 + rise * 0.5]);
  }
}

/** Shared facade material: Lambert lighting + procedural windows with frames/mullions/curtains, render-panel
 *  joints and floor-slab lines, rain streaks, base dirt and algae, panel patching, lit windows at night, and
 *  the roof surfaces (solar cells, flat-roof concrete, clay tiles, sheet metal, parapet trim) as styles 14-18.
 *  aFac = (u along the wall from its centre, y above the building base, style, window top). A fractional .25
 *  on the style marks a parapet building, so the shader knows where the coping sits (winTop + 1.5 m, else the
 *  eave at winTop + 0.4 m). Roof styles reuse the slots: solar (u, v across the panel, seed in w), flat roof
 *  and sheet (world x, z), tile (u along the contour, height above the eave, rise in w), trim (u along the
 *  parapet, height above the roof or across the coping, w = 1 on the coping top). Fine detail is faded with
 *  distance and every hard edge is fwidth-antialiased, so distant facades average instead of shimmering. */
export function facadeMaterial(noiseTex, indoor = 0) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.userData.uniforms = { uNight: { value: 0 }, uNoise: { value: noiseTex }, uIndoor: { value: indoor }, ...ENV };
  m.customProgramCacheKey = () => `facade${indoor ? '-in' : ''}`;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, m.userData.uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aFac; attribute float aHalf; varying vec4 vFac; varying float vHalf; varying vec3 vFacW; varying vec3 vFacN;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vFac = aFac; vHalf = aHalf;
vFacW = (modelMatrix * vec4(transformed, 1.0)).xyz;
vFacN = normalize(mat3(modelMatrix) * objectNormal);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec4 vFac; varying float vHalf; varying vec3 vFacW; varying vec3 vFacN;
uniform sampler2D uNoise; uniform float uIndoor;
${SKY_GLSL}
const vec3 GLASS = vec3(${hex3(PAL.glass)}); const vec3 GLASS_SKY = vec3(${hex3(PAL.glassSky)}); const vec3 LIT = vec3(${hex3(PAL.litWindow)});
// A repeating joint line: x in cycles, w its half-width in cycles. The clamp keeps the average darkening
// honest when a pixel covers many joints, so lines fade out with distance instead of greying the wall.
float facLine(float x, float w) {
  float d = min(fract(x), 1.0 - fract(x));
  float aa = fwidth(x) * 0.7 + 1e-5;
  return (1.0 - smoothstep(w - aa, w + aa, d)) * clamp(w / (w + aa), 0.0, 1.0);
}
float facRectE(float x, float a, float b, float e) { return smoothstep(a - e, a + e, x) * (1.0 - smoothstep(b - e, b + e, x)); }
float facRect(float x, float a, float b) { return facRectE(x, a, b, fwidth(x) * 0.8 + 1e-5); }
// One window in bay coords (fu across the bay, fy up the floor, rect a..b x c..d, bay = bay width in metres).
// o = (pane, frame + mullions, sill shadow, head shadow); v = height within the pane, 0..1.
// mull: 0 none, 1 centre bar, 2 centre + transom, 3 thirds, 4 two transoms (the tall PES slits).
void facWin(float fu, float fy, float a, float b, float c, float d, float bay, float mull, out vec4 o, out float v) {
  float tu = 0.05 / bay, ty = 0.0143; // a 5 cm frame, in fu and fy units
  float eu = fwidth(fu) * 0.8 + 1e-5, ey = fwidth(fy) * 0.8 + 1e-5;
  float outer = facRectE(fu, a, b, eu) * facRectE(fy, c, d, ey);
  float pane = facRectE(fu, a + tu, b - tu, eu) * facRectE(fy, c + ty, d - ty, ey);
  float mid = (a + b) * 0.5, mw = 0.024 / bay, bars = 0.0;
  if (mull > 0.5 && mull < 2.5) bars += facRectE(fu, mid - mw, mid + mw, eu);
  if (mull > 2.5 && mull < 3.5) bars += facRectE(fu, a + (b - a) / 3.0 - mw, a + (b - a) / 3.0 + mw, eu)
                                     + facRectE(fu, b - (b - a) / 3.0 - mw, b - (b - a) / 3.0 + mw, eu);
  v = clamp((fy - c) / max(d - c, 0.01), 0.0, 1.0);
  if (mull > 1.5 && mull < 2.5) bars += facRectE(fy, c + (d - c) * 0.68 - 0.007, c + (d - c) * 0.68 + 0.007, ey);
  if (mull > 3.5) bars += facRectE(fy, c + (d - c) * 0.36 - 0.007, c + (d - c) * 0.36 + 0.007, ey)
                        + facRectE(fy, c + (d - c) * 0.68 - 0.007, c + (d - c) * 0.68 + 0.007, ey);
  pane *= 1.0 - min(bars, 1.0) * pane;
  float sill = facRectE(fu, a - tu * 0.6, b + tu * 0.6, eu) * smoothstep(c - 0.08, c - 0.008, fy) * (1.0 - step(c, fy));
  float head = facRectE(fu, a, b, eu) * (1.0 - smoothstep(d, d + 0.055, fy)) * step(d, fy);
  o = vec4(pane, clamp(outer - pane, 0.0, 1.0), sill * (1.0 - outer), head * (1.0 - outer));
}
// Rain streaks below a sill at fy = c under a window spanning fu a..b: noise rivulets fading down the wall.
float facStreak(float fu, float fy, float a, float b, float c, float rivN) {
  float ds = mod(c - fy, 1.0) * ${LEVEL.toFixed(1)}; // metres below the nearest sill above
  float fall = clamp(1.0 - ds / 0.85, 0.0, 1.0);
  return facRect(fu, a + 0.015, b - 0.015) * fall * fall * (0.25 + 0.75 * smoothstep(0.32, 0.78, rivN));
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float litAmt = 0.0, dayPane = 0.0, winAmt = 0.0, reflBoost = 1.0;
float st = vFac.z;
if (st > -0.5) {
  float u = vFac.x, y = vFac.y, top = vFac.w;
  float parFlag = step(0.1, fract(st)), stI = floor(st + 0.001);
  float fl = floor(y / ${LEVEL.toFixed(1)}), fy = fract(y / ${LEVEL.toFixed(1)});
  float edgeOK = step(abs(u), vHalf - 0.8);
  float band = step(0.0, y) * step(y, top);
  float dist = length(vViewPosition);
  float fadeFine = 1.0 - smoothstep(30.0, 90.0, dist);  // grain, mullions, tile grooves
  float fadeMid = 1.0 - smoothstep(80.0, 220.0, dist);  // joints, streaks, blotches
  // Noise fields: mid blotch, large patching (world-based, so it wraps corners) and roof stains are
  // large-scale and always fetched. The fine grain (nzA) and the rivulet field (rivN) are skipped once
  // they are sub-pixel / fully faded (fwidth footprint in metres per pixel, or past their fade range)
  // and replaced by their averages, so near facades are bit-identical and far ones save 2 of 5 fetches.
  // The branch is coherent over whole distant walls; only the fade boundary pays for both paths.
  float px = max(fwidth(u), fwidth(y));
  vec4 nzA = vec4(0.5);
  if (fadeFine > 0.001 && px < 0.30) nzA = texture2D(uNoise, vec2(u, y) * 0.11);
  vec4 nzB = texture2D(uNoise, vec2(u, y) * 0.028 + 0.13);
  vec4 nzC = texture2D(uNoise, vec2(vFacW.x + vFacW.z, vFacW.y) * 0.0022 + 0.41);
  vec4 nzE = texture2D(uNoise, vFacW.xz * 0.021 + 0.57);
  float rivN = 0.55;
  if (fadeMid > 0.001 && px < 0.25) rivN = texture2D(uNoise, vec2(u * 2.4 + 0.31, y * 0.06)).r;
  float win = 0.0, cell = 0.0, paneCell = -1.0, winV = fy, varW = 1.0, extraRefl = 0.0;
  float frameM = 0.0, sillM = 0.0, headM = 0.0, streakM = 0.0;
  vec3 frameCol = vec3(0.15, 0.14, 0.13);
  float jStep = 0.0, jOff = 0.0, jStr = 0.1, slabStr = 0.1, hStr = 0.05, patchStr = 1.0, edgeW = edgeOK;
  vec4 wo, w2; float wv, v2;
  if (stI > 17.5) {
    // Parapet trim: coping top (w = 1) or the terrace-side face, with joints and coping streaks.
    diffuseColor.rgb *= (0.93 + 0.12 * nzB.g) * (0.96 + 0.08 * nzA.r * fadeFine);
    diffuseColor.rgb *= 1.0 - 0.16 * facLine(u / 3.0, 0.008);
    if (top > 0.5) {
      diffuseColor.rgb *= 1.0 - 0.14 * (1.0 - smoothstep(0.0, 0.35, y)) * nzE.r; // dirt toward the outer edge
    } else {
      float dt = 1.1 - y;
      diffuseColor.rgb *= 1.0 - 0.2 * (1.0 - smoothstep(0.0, 0.9, dt)) * smoothstep(0.35, 0.8, rivN);
      diffuseColor.rgb *= mix(0.78, 1.0, smoothstep(0.0, 0.45, y)); // grime at the roof junction
    }
    varW = 0.0;
  } else if (stI > 16.5) {
    // Sheet metal: solar-panel backs and shed roofs. Corrugation, sheet seams, rust at the foot.
    float corr = 0.5 + 0.5 * sin(u * 34.9);
    diffuseColor.rgb *= 0.86 + 0.14 * corr * (0.4 + 0.6 * fadeFine) + 0.06 * (nzB.g - 0.5);
    diffuseColor.rgb *= 1.0 - 0.12 * facLine(u / 1.9, 0.006);
    float rust = smoothstep(0.62, 0.85, nzE.g) * (1.0 - smoothstep(0.0, 0.4, y)) * (1.0 - step(0.5, vFacN.y));
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.72, 0.5, 0.38), rust * 0.5);
    varW = 0.0; extraRefl = 0.12;
  } else if (stI > 15.5) {
    // Clay hip tiles: courses up the slope (y = height above the eave), barrel grooves along the contour.
    float row = floor(y / 0.21), fv = fract(y / 0.21);
    float uu = u + mod(row, 2.0) * 0.14, colI = floor(uu / 0.28);
    float th = texelFetch(uNoise, ivec2(mod(vec2(colI * 3.0 + row * 7.0, row * 11.0 + colI), 256.0)), 0).g;
    vec3 tile = diffuseColor.rgb * (0.82 + 0.36 * th);
    tile = mix(tile, tile * vec3(1.08, 0.82, 0.7), step(0.82, th) * 0.6);   // pale over-fired tiles
    tile = mix(tile, tile * vec3(0.62, 0.55, 0.52), step(th, 0.14) * 0.55); // dark weathered ones
    float rowShade = (1.0 - smoothstep(0.0, 0.32, fv)) * 0.34
                   + smoothstep(0.32, 0.55, fv) * (1.0 - smoothstep(0.75, 1.0, fv)) * 0.08;
    tile *= 1.0 - rowShade * (0.45 + 0.55 * fadeMid);
    tile *= 1.0 - 0.28 * facLine(uu / 0.28, 0.035) * (0.4 + 0.6 * fadeFine);
    tile *= 0.94 + 0.1 * nzA.r * fadeFine;
    float moss = (1.0 - smoothstep(0.0, 0.7, y)) * smoothstep(0.45, 0.8, nzB.b);
    tile = mix(tile, tile * vec3(0.55, 0.72, 0.45), moss * 0.4);
    tile = mix(tile, tile * 1.12 + vec3(0.03, 0.015, 0.0), smoothstep(top - 0.22, top - 0.05, y) * 0.7); // ridge cap
    diffuseColor.rgb = tile; varW = 0.0;
  } else if (stI > 14.5) {
    // Flat roof concrete in world x/z: expansion joints, stains, dust wash, ponding sheen, gravel speckle.
    vec3 rc = diffuseColor.rgb;
    rc *= 0.9 + 0.16 * nzB.g + 0.1 * (nzA.r - 0.5) * fadeFine;
    rc *= 1.0 - 0.14 * facLine(u / 3.2, 0.007);
    rc *= 1.0 - 0.14 * facLine(y / 3.2, 0.007);
    float stain = smoothstep(0.55, 0.85, nzE.r);
    rc *= 1.0 - 0.22 * stain;
    rc = mix(rc, rc * vec3(0.8, 0.72, 0.62), smoothstep(0.6, 0.9, nzC.b) * 0.5);
    float pond = smoothstep(0.58, 0.75, nzC.g) * (1.0 - stain * 0.5);
    rc *= 1.0 - 0.28 * pond;
    diffuseColor.rgb = rc; varW = 0.0; extraRefl = pond * 0.5; reflBoost = 0.8;
  } else if (stI > 13.5) {
    // Solar panel, u/v across the panel, seed in w: cell grid, busbars, aluminium frame, dust film.
    vec2 cellId = vec2(floor(u * 12.0), floor(vFac.y * 6.0));
    float ch = texelFetch(uNoise, ivec2(mod(cellId * vec2(7.0, 13.0) + top * 91.0, 256.0)), 0).b;
    vec3 cellCol = mix(vec3(0.035, 0.07, 0.14), vec3(0.09, 0.15, 0.27), ch) * (0.85 + 0.3 * vFac.y);
    float grid = max(facLine(u * 12.0, 0.045), facLine(vFac.y * 6.0, 0.04));
    cellCol = mix(cellCol, vec3(0.55, 0.58, 0.6), grid * 0.75 * (0.35 + 0.65 * fadeFine));
    cellCol = mix(cellCol, vec3(0.7, 0.72, 0.75), facLine(u * 36.0 + 0.5, 0.02) * 0.35 * fadeFine);
    float dust = smoothstep(0.4, 0.8, nzE.r);
    cellCol = mix(cellCol, vec3(0.42, 0.38, 0.32), dust * 0.22);
    float fr = max(max(1.0 - smoothstep(0.013, 0.021, u), smoothstep(0.979, 0.987, u)),
                   max(1.0 - smoothstep(0.023, 0.035, vFac.y), smoothstep(0.965, 0.977, vFac.y)));
    cellCol = mix(cellCol, vec3(0.52, 0.54, 0.56) * (0.85 + 0.3 * vFac.y), fr);
    diffuseColor.rgb = cellCol; varW = 0.0;
    extraRefl = (1.0 - fr) * (1.0 - dust * 0.55); reflBoost = 1.8;
  } else if (stI < 0.5) {
    // Plain town render: one window per 3.4 m bay, pale frames (the chajjas in town.js sit over these).
    float fu = fract(u / 3.4 + 0.5); cell = floor(u / 3.4 + 0.5);
    facWin(fu, fy, 0.27, 0.73, 0.30, 0.80, 3.4, 1.0, wo, wv);
    win = wo.x; frameM = wo.y; sillM = wo.z; headM = wo.w; winV = wv;
    frameCol = vec3(0.72, 0.7, 0.66);
    streakM = facStreak(fu, fy, 0.27, 0.73, 0.30, rivN);
    jStep = 3.4; jOff = 1.7; jStr = 0.07; slabStr = 0.12; hStr = 0.04; patchStr = 1.5;
  } else if (stI < 1.5) {
    // PES terracotta: the slit pair in a recessed reveal, sky-occluded toward the head.
    float fu = fract(u / 4.8 + 0.5); cell = floor(u / 4.8 + 0.5);
    facWin(fu, fy, 0.31, 0.45, 0.10, 0.95, 4.8, 4.0, wo, wv);
    facWin(fu, fy, 0.55, 0.69, 0.10, 0.95, 4.8, 4.0, w2, v2);
    win = wo.x + w2.x; frameM = wo.y + w2.y; sillM = wo.z + w2.z; winV = wv;
    paneCell = cell * 2.0 + step(0.5, fu);
    frameCol = vec3(0.13, 0.11, 0.1);
    float rev = facRect(fu, 0.27, 0.73) * (1.0 - min(win + frameM, 1.0));
    diffuseColor.rgb *= 1.0 - (0.08 + 0.13 * smoothstep(0.55, 0.98, fy)) * rev * band * edgeOK;
    streakM = facStreak(fu, fy, 0.29, 0.71, 0.10, rivN);
    jStep = 2.4; jOff = 1.2; jStr = 0.09; slabStr = 0.1; hStr = 0.055;
  } else if (stI < 2.5) {
    float fu = fract(u / 1.6); cell = floor(u / 6.4); paneCell = floor(u / 1.6);
    facWin(fu, fy, 0.02, 0.98, 0.36, 0.82, 1.6, 0.0, wo, wv);
    win = wo.x; frameM = wo.y; sillM = wo.z; headM = wo.w; winV = wv;
    streakM = facStreak(fu, fy, 0.05, 0.95, 0.36, rivN) * 0.8;
    slabStr = 0.08; hStr = 0.0;
  } else if (stI < 3.5) {
    // Shed cladding: smooth corrugation shading instead of hard stripes, dirt streaks below the eave.
    diffuseColor.rgb *= 0.88 + 0.12 * (0.5 + 0.5 * sin(u * 10.47)) * (0.4 + 0.6 * fadeFine);
    varW = 0.0; jStep = 3.0; jStr = 0.12; slabStr = 0.0; hStr = 0.0; patchStr = 0.7;
    streakM = smoothstep(0.4, 0.8, rivN) * (1.0 - smoothstep(0.0, 2.2, top - y)) * 0.7;
  } else if (stI < 4.5) {
    // Plain painted wall (kiosks outside; interior partitions get no weathering via uIndoor).
    varW = 0.0; jStep = 1.2; jOff = 0.6; jStr = 0.06; slabStr = 0.05; hStr = 0.04; patchStr = 0.8;
  } else if (stI < 5.5) {
    // Curtain glass: full-height panes with a transom, slab band per floor.
    float fu = fract(u / 1.5); cell = floor(u / 3.0); paneCell = floor(u / 1.5);
    facWin(fu, fy, 0.015, 0.985, 0.03, 0.97, 1.5, 2.0, wo, wv);
    win = wo.x; frameM = wo.y; winV = wv;
    frameCol = vec3(0.2, 0.21, 0.22); varW = 0.7;
    slabStr = 0.0; hStr = 0.0; patchStr = 0.3;
  } else if (stI < 6.5) {
    // Deep square punched windows in a grid, framed by a lighter reveal.
    float fu = fract(u / 2.4 + 0.5); cell = floor(u / 2.4 + 0.5);
    facWin(fu, fy, 0.22, 0.78, 0.30, 0.78, 2.4, 2.0, wo, wv);
    win = wo.x; frameM = wo.y; sillM = wo.z; winV = wv;
    float rev = facRect(fu, 0.16, 0.84) * facRect(fy, 0.24, 0.84) * (1.0 - min(win + frameM, 1.0));
    diffuseColor.rgb *= 1.0 - (0.12 + 0.14 * smoothstep(0.5, 0.84, fy)) * rev * band * edgeOK;
    streakM = facStreak(fu, fy, 0.22, 0.78, 0.30, rivN);
    jStep = 2.4; jOff = 1.2; jStr = 0.08; slabStr = 0.1; hStr = 0.05;
  } else if (stI < 7.5) {
    // Interior side of an exterior wall: the same slit rhythm, seen as bright daylight panes.
    float fu = fract(u / 4.8 + 0.5); cell = floor(u / 4.8 + 0.5);
    facWin(fu, fy, 0.31, 0.45, 0.10, 0.95, 4.8, 4.0, wo, wv);
    facWin(fu, fy, 0.55, 0.69, 0.10, 0.95, 4.8, 4.0, w2, v2);
    float pane = (wo.x + w2.x) * edgeOK;
    frameM = (wo.y + w2.y) * edgeOK;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.95) * (0.82 + 0.18 * wv), pane);
    dayPane = pane; varW = 0.0; patchStr = 0.0;
  } else if (stI < 8.5) {
    // Floor tiles in world x/z (u, y carry x, z here): 60 cm kota stone with dark joints and slight tone variation.
    vec2 g = vec2(u, y) / 0.6, fg = fract(g);
    float joint = step(fg.x, 0.03) + step(fg.y, 0.03);
    float tone = texelFetch(uNoise, ivec2(mod(floor(g), 256.0)), 0).g;
    diffuseColor.rgb *= (0.93 + 0.1 * tone) * (1.0 - 0.22 * min(joint, 1.0));
    diffuseColor.rgb *= 0.96 + 0.07 * nzB.g + 0.05 * (nzA.r - 0.5) * fadeFine; // wear and dust
    top = -1.0; varW = 0.0; patchStr = 0.0;
  } else if (stI < 9.5) {
    // Courtyard face (photos of the main block's inner courts): open corridors on every floor, an orange slab
    // edge per floor, black railings, cream columns every bay, a blue window and a brown door on the back wall.
    float fu = fract(u / 4.8 + 0.5); cell = floor(u / 4.8 + 0.5);
    float colm = step(fu, 0.05) + step(0.95, fu);
    float slab = step(fy, 0.13) * step(0.5, fl + 0.5) + step(top, y);
    float upper = step(0.5, fl);
    float bay = (1.0 - colm) * (1.0 - slab) * band;
    vec3 cream = diffuseColor.rgb, c = cream * 0.8;
    facWin(fu, fy, 0.12, 0.50, 0.42, 0.82, 4.8, 1.0, wo, wv);
    float dr = step(0.64, fu) * step(fu, 0.8) * step(0.13, fy) * step(fy, 0.82);
    float drF = facRect(fu, 0.635, 0.805) * facRect(fy, 0.125, 0.825) * (1.0 - dr);
    c = mix(c, vec3(0.2, 0.12, 0.07), drF * bay);
    c = mix(c, vec3(0.34, 0.19, 0.11), dr * bay);
    c = mix(c, cream, colm);
    c = mix(c, vec3(0.85, 0.43, 0.17), min(slab, 1.0));
    float bars = step(fract(u / 0.14), 0.22) + step(0.39, fy) * step(fy, 0.42);
    c = mix(c, vec3(0.05), min(bars, 1.0) * bay * upper * step(0.13, fy) * step(fy, 0.42));
    diffuseColor.rgb = c;
    win = wo.x * bay; frameM = wo.y * bay; sillM = wo.z * bay; winV = wv; paneCell = cell;
    edgeW = 1.0; slabStr = 0.0; hStr = 0.0; patchStr = 0.5;
    streakM = facStreak(fu, fy, 0.12, 0.5, 0.42, rivN) * 0.5;
  } else if (stI < 10.5) {
    // Pixel Park: two wide punched windows per 4.8 m bay.
    float fu = fract(u / 4.8 + 0.5); cell = floor(u / 4.8 + 0.5);
    facWin(fu, fy, 0.08, 0.44, 0.36, 0.72, 4.8, 2.0, wo, wv);
    facWin(fu, fy, 0.56, 0.92, 0.36, 0.72, 4.8, 2.0, w2, v2);
    win = (wo.x + w2.x) * edgeOK * band; frameM = wo.y + w2.y; sillM = wo.z + w2.z; winV = wv;
    paneCell = cell * 2.0 + step(0.5, fu);
    float rev = (facRect(fu, 0.05, 0.47) + facRect(fu, 0.53, 0.95)) * facRect(fy, 0.32, 0.76) * (1.0 - min(win + frameM, 1.0));
    diffuseColor.rgb *= 1.0 - (0.1 + 0.13 * smoothstep(0.45, 0.76, fy)) * min(rev, 1.0) * band * edgeOK;
    streakM = facStreak(fu, fy, 0.08, 0.44, 0.36, rivN) + facStreak(fu, fy, 0.56, 0.92, 0.36, rivN);
    jStep = 2.4; jStr = 0.09; slabStr = 0.1; hStr = 0.055;
  } else if (stI < 11.5) {
    // Pixel Park's entrance strip: three floors of blue curtain glass, then two of recessed yellow balconies.
    float k = mod(fl, 5.0), glassF = step(k, 2.5);
    float mull = min(facLine(u / 1.2, 0.035) + facLine(fy, 0.014), 1.0);
    float rail = (1.0 - glassF) * step(0.1, fy) * step(fy, 0.36) * step(fract(u / 0.15), 0.3) * (0.35 + 0.65 * fadeFine);
    float pane = glassF * (1.0 - mull) * band;
    diffuseColor.rgb = mix(diffuseColor.rgb * (0.7 + 0.3 * step(0.36, fy)), vec3(0.12), rail);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.16, 0.42, 0.78), vec3(0.3, 0.6, 0.9), fy), pane);
    cell = floor(u / 1.2) + fl * 9.0; varW = 0.0; extraRefl = pane * 0.75;
    slabStr = 0.0; hStr = 0.0; patchStr = 0.4;
  } else if (stI < 12.5) {
    // MRD Student Center (campus photo, 2025): two storeys of exposed brick with ribbon windows, a white storey
    // with grey-framed windows, and a charcoal perforated (jali) box on top.
    float fu = fract(u / 3.0 + 0.5); cell = floor(u / 3.0 + 0.5);
    vec2 bg = vec2(u / 0.23 + 0.5 * mod(floor(y / 0.075), 2.0), y / 0.075);
    float joint = step(fract(bg.x), 0.08) + step(fract(bg.y), 0.12);
    vec3 brick = vec3(0.58, 0.27, 0.17) * (0.9 + 0.12 * texelFetch(uNoise, ivec2(mod(floor(bg), 256.0)), 0).g);
    brick = mix(brick, vec3(0.5, 0.42, 0.36), min(joint, 1.0) * 0.5);
    vec3 c = brick;
    if (fl < 0.5) {
      float fu6 = fract(u / 6.0);
      facWin(fu6, fy, 0.10, 0.45, 0.06, 0.80, 6.0, 3.0, wo, wv);
      win = wo.x; frameM = wo.y; sillM = wo.z; headM = wo.w; winV = wv; paneCell = floor(u / 2.0);
      streakM = facStreak(fu6, fy, 0.10, 0.45, 0.06, rivN) * 0.6;
    } else if (fl < 1.5) {
      float fu12 = fract(u / 1.2);
      facWin(fu12, fy, 0.03, 0.97, 0.45, 0.62, 1.2, 0.0, wo, wv);
      win = wo.x; frameM = wo.y; sillM = wo.z; headM = wo.w; winV = wv; paneCell = floor(u / 1.2);
      c = mix(c, vec3(0.33, 0.33, 0.35), step(0.9, fy));
      streakM = facStreak(fu12, fy, 0.05, 0.95, 0.45, rivN) * 0.7;
    } else if (fl < 2.5) {
      c = vec3(0.9, 0.9, 0.88);
      facWin(fu, fy, 0.20, 0.80, 0.28, 0.80, 3.0, 1.0, wo, wv);
      win = wo.x; frameM = wo.y; sillM = wo.z; headM = wo.w; winV = wv; paneCell = cell;
      frameCol = vec3(0.32, 0.33, 0.35);
      streakM = facStreak(fu, fy, 0.20, 0.80, 0.28, rivN);
    } else {
      vec2 jg = fract(vec2(u, y) / 0.42);
      float hole = step(0.25, jg.x) * step(jg.x, 0.75) * step(0.25, jg.y) * step(jg.y, 0.75) * (0.4 + 0.6 * fadeFine);
      c = mix(vec3(0.24, 0.25, 0.27), vec3(0.12, 0.12, 0.13), hole * step(0.08, fy + fl - 3.0) * band);
      win = 0.0; cell = floor(u / 0.42); varW = 0.0;
    }
    diffuseColor.rgb = c;
    win *= band * edgeOK;
    patchStr = 0.7; slabStr = 0.05; hStr = 0.0;
  } else {
    // KIMS / PES University Hospital (place photos, 2026): full-height exposed-brick piers every 3.2 m, a dark
    // grey-framed window per floor between them over a brick spandrel, and a blue glass band on the top storey.
    float fu = fract(u / 3.2 + 0.5); cell = floor(u / 3.2 + 0.5);
    vec2 bg = vec2(u / 0.23 + 0.5 * mod(floor(y / 0.075), 2.0), y / 0.075);
    float joint = step(fract(bg.x), 0.08) + step(fract(bg.y), 0.12);
    vec3 brick = vec3(0.6, 0.29, 0.19) * (0.9 + 0.12 * texelFetch(uNoise, ivec2(mod(floor(bg), 256.0)), 0).g);
    brick = mix(brick, vec3(0.52, 0.44, 0.38), min(joint, 1.0) * 0.45);
    float topBand = step(top - ${LEVEL.toFixed(1)}, y) * step(y, top - 0.6);
    facWin(fu, fy, 0.255, 0.825, 0.30, 0.90, 3.2, 3.0, wo, wv);
    win = wo.x * (1.0 - topBand) * edgeOK; frameM = wo.y * (1.0 - topBand); sillM = wo.z; headM = wo.w;
    winV = wv; paneCell = cell; frameCol = vec3(0.27, 0.28, 0.3);
    vec3 blue = mix(vec3(0.18, 0.45, 0.78), vec3(0.42, 0.66, 0.88), fy);
    blue *= 1.0 - 0.3 * facLine(u / 1.6, 0.02); // curtain mullions on the top band
    vec3 c = mix(brick, blue, topBand * band);
    c = mix(c, vec3(0.78, 0.77, 0.74), step(top - 0.6, y));
    diffuseColor.rgb = c;
    win *= band;
    extraRefl = topBand * band * 0.85;
    streakM = facStreak(fu, fy, 0.26, 0.82, 0.30, rivN) * 0.8;
    patchStr = 0.7; slabStr = 0.04; hStr = 0.0;
  }
  if (stI < 6.5) win *= edgeOK * band;
  frameM *= band * edgeW; sillM *= band * edgeW; headM *= band * edgeW;
  // Weathering and render detail on exterior walls (never indoors, on the inner skin, or on floors/roofs).
  // It composes with the brick styles too: streaks and damp over brick read as monsoon staining.
  float extW = clamp(1.0 - uIndoor * 2.0, 0.0, 1.0);
  float wallW = (stI < 13.5 && !(stI > 6.5 && stI < 8.5)) ? 1.0 : 0.0;
  float weaW = wallW * extW;
  if (stI > 10.5 && stI < 11.5) weaW *= 0.3;  // entrance strip: mostly glass and balcony paint
  if (stI > 8.5 && stI < 9.5) weaW *= 0.45;   // courtyard corridor, sheltered from rain
  if (stI > 4.5 && stI < 5.5) weaW *= 0.35;   // curtain glass
  if (weaW > 0.001) {
    // Large-scale tonal patching and per-panel repair tones.
    diffuseColor.rgb *= 1.0 + (nzC.b - 0.5) * 0.1 * patchStr * weaW;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.04, 0.99, 0.93),
                           smoothstep(0.62, 0.88, nzC.b) * 0.45 * patchStr * weaW);
    float pStep = jStep > 0.0 ? jStep : 2.4;
    float pTone = 0.5;
    if (fadeMid > 0.001) pTone = texelFetch(uNoise, ivec2(mod(vec2(floor((u + jOff) / pStep) * 5.0 + floor(y / 1.75) * 3.0 + 37.0,
                                                    floor(y / 1.75) * 7.0 + floor((u + jOff) / pStep)), 256.0)), 0).b;
    diffuseColor.rgb *= 1.0 + (pTone - 0.5) * 0.055 * patchStr * weaW * step(y, top + 0.05);
    // Mid blotches and fine render grain.
    diffuseColor.rgb *= 1.0 + (nzB.g - 0.5) * 0.07 * weaW * (0.4 + 0.6 * fadeMid);
    diffuseColor.rgb *= 1.0 + (nzA.r - 0.5) * 0.09 * weaW * fadeFine;
    // Panel joints, half-floor joints and the floor-slab shadow line (glass covers them where they cross).
    if (jStep > 0.0) diffuseColor.rgb *= 1.0 - jStr * facLine((u + jOff) / jStep, 0.011 / jStep) * weaW * (0.35 + 0.65 * fadeMid);
    diffuseColor.rgb *= 1.0 - hStr * facLine(fy * 2.0, 0.0063) * weaW * (0.35 + 0.65 * fadeMid) * step(y, top + 0.05);
    diffuseColor.rgb *= 1.0 - slabStr * facLine(fy, 0.006) * weaW * (0.4 + 0.6 * fadeMid) * step(y, top + 0.05) * step(0.2, y);
    // Rain streaks below the sills.
    float streak = min(streakM, 1.0) * weaW * edgeW * step(y, top + 0.1);
    diffuseColor.rgb *= 1.0 - 0.17 * streak * (0.4 + 0.6 * fadeMid);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.88, 0.84, 0.8), streak * 0.5);
    // Coping shadow line, light on the coping edge, streaks and grime below the parapet.
    float dt = top + (parFlag > 0.5 ? 1.5 : 0.4) - y;
    diffuseColor.rgb *= 1.0 - 0.2 * (1.0 - smoothstep(0.03, 0.2, dt)) * step(0.0, dt) * weaW;
    diffuseColor.rgb *= 1.0 + 0.06 * (1.0 - smoothstep(0.0, 0.035, dt)) * step(0.0, dt) * weaW;
    diffuseColor.rgb *= 1.0 - 0.15 * (1.0 - smoothstep(0.1, 1.25, dt)) * step(0.0, dt) * smoothstep(0.38, 0.82, rivN) * weaW * (0.4 + 0.6 * fadeMid);
    diffuseColor.rgb *= 1.0 - 0.07 * (1.0 - smoothstep(0.0, 1.1, dt)) * step(0.0, dt) * weaW;
    // Dust and splash at the base, algae on the shaded north side. y sits up to 0.75 m below the wall foot
    // on campus buildings (the plinth offset), so the gradients are centred a little below zero.
    float baseG = 1.0 - smoothstep(-0.6, 1.3, y);
    float splash = (1.0 - smoothstep(-0.5, 0.4, y)) * (0.35 + 0.65 * nzA.g);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.6, 0.53, 0.45), weaW * (baseG * 0.26 + splash * 0.2));
    float algae = (1.0 - smoothstep(-0.4, 0.8, y)) * clamp(0.5 - 0.55 * vFacN.z, 0.0, 1.0) * (0.3 + 0.7 * nzB.b);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.52, 0.7, 0.48), weaW * algae * 0.38);
    if (stI > 8.5) diffuseColor.rgb *= 1.0 - weaW * 0.16 * (1.0 - smoothstep(-0.2, 0.35, y)); // plinth shade
  }
  if (stI < 7.5) diffuseColor.rgb *= mix(0.72, 1.0, smoothstep(-0.2, 0.15, y));
  // Frames and mullions over the weathered wall, sill and head shadows under/over them.
  diffuseColor.rgb = mix(diffuseColor.rgb, frameCol * (0.9 + 0.2 * nzA.b * fadeFine), clamp(frameM, 0.0, 1.0));
  diffuseColor.rgb *= 1.0 - 0.24 * clamp(sillM, 0.0, 1.0);
  diffuseColor.rgb *= 1.0 - 0.18 * clamp(headM, 0.0, 1.0);
  // Per-pane variation: tint, some curtained or blinded pale, a few open and dark. Night lighting is kept,
  // softer behind curtains, brighter through open panes; curtains and open panes barely reflect the sky.
  float pc = paneCell > -0.5 ? paneCell : cell;
  vec3 wh = texelFetch(uNoise, ivec2(mod(vec2(pc * 7.0 + fl * 3.0, fl * 11.0 + pc), 256.0)), 0).rgb;
  vec3 glass = mix(GLASS, GLASS_SKY, 0.18 + 0.48 * winV) * (0.82 + 0.36 * wh.b);
  glass = mix(glass, glass * vec3(0.85, 1.0, 1.05), step(0.75, wh.b) * 0.5);
  float curt = smoothstep(0.7, 0.8, wh.g) * varW;
  float openW = (1.0 - smoothstep(0.08, 0.16, wh.g)) * varW;
  vec3 curtCol = vec3(0.74, 0.71, 0.64) * (0.78 + 0.22 * winV);
  curtCol *= (0.92 + 0.08 * sin(u * 26.0) * fadeFine) * (0.94 + 0.06 * step(0.5, fract(winV * 10.0)) * fadeFine);
  vec3 paneCol = mix(glass * 0.72 * (1.0 - 0.45 * openW), curtCol * 0.92, curt);
  diffuseColor.rgb = mix(diffuseColor.rgb, paneCol, win);
  winAmt = (win * (1.0 - curt * 0.85) * (1.0 - openW * 0.65) + extraRefl) * (1.0 - uIndoor);
  litAmt = win * step(0.52, wh.r) * uNight * (0.6 + 0.4 * fract(wh.r * 13.0)) * mix(1.0, 0.5, curt) * (1.0 + 0.25 * openW);
  if (stI > 13.5) litAmt = 0.0;
}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + GLASS_REFLECT + '\ntotalEmissiveRadiance += LIT * litAmt * 1.6 + vec3(0.75, 0.8, 0.88) * dayPane * (1.0 - uNight) * 0.85 + diffuseColor.rgb * uIndoor * (1.0 - dayPane);');
  };
  return m;
}
// Window glass mirrors the sky: Fresnel-weighted sky colour along the reflected view ray, plus a hard sun glint.
// Each pane gets a slight random tilt so a facade doesn't read as one flat mirror. Unlit windows only; at night the
// reflection fades and the lit rooms take over.
const GLASS_REFLECT = `
if (winAmt > 0.0) {
  vec3 Vv = normalize(vViewPosition);
  vec3 Nv = normalize(normal);
  vec3 Rw = inverseTransformDirection(reflect(Vv, Nv), viewMatrix);
  float tilt = texelFetch(uNoise, ivec2(mod(vec2(floor(vFac.x / 1.2) * 7.0 + vFac.w * 17.0, floor(vFac.y / 3.5) * 13.0 + 5.0), 256.0)), 0).r - 0.5;
  Rw = normalize(Rw + vec3(tilt * 0.06, tilt * 0.04, -tilt * 0.05));
  float cosT = clamp(dot(-Vv, Nv), 0.0, 1.0);
  float fres = 0.10 + 0.55 * pow(1.0 - cosT, 4.0);
  vec3 refl = envSky(Rw) * fres * 0.85 + envGlint(Rw, 1400.0) * 0.6;
  totalEmissiveRadiance += refl * reflBoost * winAmt * (1.0 - litAmt) * (1.0 - 0.85 * uNight);
}`;
const hex3 = h => { const c = new THREE.Color(h); return `${c.r.toFixed(3)}, ${c.g.toFixed(3)}, ${c.b.toFixed(3)}`; };

/** Buildings stay in ~250 m chunks. Only chunks near the player are meshed; the rest mount as they approach.
 *  Collision for a chunk is registered at the same time as its mesh, into `phys` until the collision world exists. */
export function buildBuildings(world, material, phys) {
  const pending = new Map();
  for (const b of world.buildings) {
    const cx = b.pts.reduce((s, p) => s + p[0], 0) / b.pts.length, cz = b.pts.reduce((s, p) => s + p[1], 0) / b.pts.length;
    const k = `${Math.floor(cx / 250)},${Math.floor(cz / 250)}`;
    if (!pending.has(k)) pending.set(k, []);
    pending.get(k).push(b);
  }
  const group = new THREE.Group(); group.name = 'buildings';
  let linked = null, onMesh = () => {};
  const sink = { push(item) { if (linked) linked.addSolid(item[0], item[1], item[2], undefined, item[4]); else phys?.push(item); } };
  // Sunshades, balconies and roof clutter from the Blender kit (town.js), drawn within DETAIL_FAR of the camera.
  // Chunks that mount before the kit arrives get theirs when it does.
  // Chajjas, balconies, tanks and AC units: procedural grain and a slight sky sheen over the kit colours.
  const detailMat = detailMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }),
    { key: 'town-detail', mode: 'generic', grain: 0.13, scale: 0.9, bump: 0.45, env: 0.4 });
  const mounted = [];
  const dress = list => {
    const geo = townGeometry(list); if (!geo) return;
    const c = geo.boundingSphere.center.clone(); geo.translate(-c.x, -c.y, -c.z); geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, detailMat); mesh.castShadow = mesh.receiveShadow = true; mesh.name = 'town';
    const lod = new THREE.LOD(); lod.position.copy(c);
    lod.addLevel(mesh, 0); lod.addLevel(new THREE.Object3D(), DETAIL_FAR);
    group.add(lod); onMesh(mesh);
  };
  loadTownKit();
  whenKit(() => { for (const list of mounted.splice(0)) dress(list); });
  group.userData.loadAround = (x, z, radius, budget = 1) => loadAround(pending, 250, x, z, radius, budget, (_key, list) => {
    const batch = new Batch();
    for (const b of list) addBuilding(batch, b, sink, b.campus ? world.courts ?? [] : []);
    if (!batch.p.length) return;
    const mesh = new THREE.Mesh(batch.geometry(), material);
    mesh.name = 'building';
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh); onMesh(mesh);
    if (kitReady()) dress(list); else mounted.push(list);
  });
  group.userData.use = s => { linked = s; };
  group.userData.arm = fn => { onMesh = fn; };
  return group;
}

/** A drivable carriageway. Footways stay clear so a post may stand on a path. */
function postInRoad(roads, x, z) {
  for (const r of roads ?? []) {
    if (r.kind === 'steps' || /footway|path|cycleway/.test(r.kind ?? '')) continue;
    const hw = (r.w || 4) / 2 + 0.2, pts = r.pts ?? [];
    for (let i = 1; i < pts.length; i++) {
      if (toPiece(x, z, pts[i - 1], pts[i]) < hw) return true;
    }
  }
  return false;
}

/** Roofs on columns: the parking sheds, the main block's porch, OSM building=roof. */
export function buildCanopies(world, material, phys, heightAt = null) {
  const batch = new Batch();
  const post = new THREE.Color('#d8cfc2');
  // The dressed petrol canopies (props.js fascia, pumps, office) replace the raw
  // OSM roof polygons over the same forecourts: those duplicates rendered as a
  // blank grey slab beside HP and a second dark slab behind the IOCL canopy.
  const petrol = (world.canopies ?? []).filter(c => c.id === 'hp-beratena' || c.id === 'iocl-ec')
    .map(c => { const xs = c.pts.map(p => p[0]), zs = c.pts.map(p => p[1]);
      return [Math.min(...xs) - 4, Math.max(...xs) + 4, Math.min(...zs) - 4, Math.max(...zs) + 4]; });
  const overlapsPetrol = c => petrol.some(([x0, x1, z0, z1]) => {
    const xs = c.pts.map(p => p[0]), zs = c.pts.map(p => p[1]);
    return Math.min(...xs) < x1 && Math.max(...xs) > x0 && Math.min(...zs) < z1 && Math.max(...zs) > z0;
  });
  // Named duplicates: the long diagonal grey roof north of HP (osm1419654780),
  // the pale roof over HP's own forecourt (osm1349913898) and the dark roof
  // behind IOCL's orange canopy (osm1422502699).
  const petrolDuplicates = new Set(['osm1419654780', 'osm1349913898', 'osm1422502699']);
  for (const c of world.canopies) {
    if (petrolDuplicates.has(c.id)) continue;
    if (c.id !== 'hp-beratena' && c.id !== 'iocl-ec' && overlapsPetrol(c)) continue;
    const pts = orient(c.pts), y0 = c.base, h = c.h ?? 4, color = new THREE.Color(c.color ?? '#b7b0a6');
    const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    const box = (x, z, w, d, ya, yb, cl) => {
      const P = [[x - w, z - d], [x + w, z - d], [x + w, z + d], [x - w, z + d]];
      if (phys) phys.push([P, ya, yb]);
      for (let i = 0; i < 4; i++) { const p = P[i], q = P[(i + 1) % 4]; const dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz); batch.quad([p[0], ya, p[1]], [p[0], yb, p[1]], [q[0], yb, q[1]], [q[0], ya, q[1]], [dz / L, 0, -dx / L], cl); }
    };
    if (c.ridge === 'hip' && pts.length === 4) {
      // Ridge hip (run 248): the NICE toll canopies are long hipped roofs —
      // a ridge along the long axis inset by half the span, hipped ends —
      // not a centre-apex pyramid. Posts follow the long edges.
      const seg = i => { const a = pts[i], b = pts[(i + 1) % 4]; return { a, b, dx: b[0] - a[0], dz: b[1] - a[1], L: Math.hypot(b[0] - a[0], b[1] - a[1]) }; };
      let li = 0; for (let i = 1; i < 4; i++) if (seg(i).L > seg(li).L) li = i;
      const eA = seg(li), eB = seg((li + 2) % 4);
      let b0 = eB.a, b1 = eB.b;
      if (eA.dx * (b1[0] - b0[0]) + eA.dz * (b1[1] - b0[1]) < 0) { const t = b0; b0 = b1; b1 = t; }
      const len = eA.L || 1, ux = eA.dx / len, uz = eA.dz / len;
      const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const mA = mid(eA.a, eA.b), mB = mid(b0, b1);
      let ix = mB[0] - mA[0], iz = mB[1] - mA[1]; const span = Math.hypot(ix, iz) || 1; ix /= span; iz /= span;
      const nPost = Math.max(1, Math.round(len / 8));
      for (let i = 0; i <= nPost; i++) {
        const t = (0.5 + ((len - 1) * i) / nPost) / len;
        const ax = eA.a[0] + eA.dx * t + ix * 0.5, az = eA.a[1] + eA.dz * t + iz * 0.5;
        const bx = b0[0] + (b1[0] - b0[0]) * t - ix * 0.5, bz = b0[1] + (b1[1] - b0[1]) * t - iz * 0.5;
        if (!postInRoad(world.roads, ax, az)) box(ax, az, 0.18, 0.18, Math.min(y0, (heightAt?.(ax, az) ?? y0) - 0.3), y0 + h, post);
        if (!postInRoad(world.roads, bx, bz)) box(bx, bz, 0.18, 0.18, Math.min(y0, (heightAt?.(bx, bz) ?? y0) - 0.3), y0 + h, post);
      }
      const top = y0 + h, rise = Math.min(2, span * 0.16), inset = Math.min(span / 2, len / 2 - 0.5);
      const cx = (mA[0] + mB[0]) / 2, cz = (mA[1] + mB[1]) / 2, half = Math.max(0, len / 2 - inset);
      const r0 = [cx - ux * half, top + rise, cz - uz * half], r1 = [cx + ux * half, top + rise, cz + uz * half];
      const E = p => [p[0], top, p[1]];
      const tri = (A, B, C) => {
        const n = new THREE.Vector3().crossVectors(new THREE.Vector3(...B).sub(new THREE.Vector3(...A)), new THREE.Vector3(...C).sub(new THREE.Vector3(...A))).normalize();
        const under = color.clone().multiplyScalar(0.85);
        if (n.y >= 0) { batch.tri(A, B, C, [n.x, n.y, n.z], color); batch.tri(A, C, B, [-n.x, -n.y, -n.z], under); }
        else { batch.tri(A, C, B, [-n.x, -n.y, -n.z], color); batch.tri(A, B, C, [n.x, n.y, n.z], under); }
      };
      // Long slopes are trapezoids eave->ridge; ends are hip triangles.
      tri(E(eA.a), E(eA.b), r1); tri(E(eA.a), r1, r0);
      tri(E(b1), E(b0), r0); tri(E(b1), r0, r1);
      tri(E(eA.b), E(b1), r1);
      tri(E(b0), E(eA.a), r0);
      if (phys) phys.push([pts, top - 0.1, top + rise * 0.5 + 0.02]);
      continue;
    }
    // A rotated shed follows its own long edges. The axis-aligned box around that quad
    // is what used to land the roof and the posts on the drive beside the lot.
    if (c.ridge !== 'flat' && pts.length === 4) {
      const seg = i => { const a = pts[i], b = pts[(i + 1) % 4]; return { a, b, dx: b[0] - a[0], dz: b[1] - a[1], L: Math.hypot(b[0] - a[0], b[1] - a[1]) }; };
      let li = 0; for (let i = 1; i < 4; i++) if (seg(i).L > seg(li).L) li = i;
      const eA = seg(li), eB = seg((li + 2) % 4);
      let b0 = eB.a, b1 = eB.b;
      if (eA.dx * (b1[0] - b0[0]) + eA.dz * (b1[1] - b0[1]) < 0) { const t = b0; b0 = b1; b1 = t; }
      const len = eA.L || 1, ux = eA.dx / len, uz = eA.dz / len;
      const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const mA = mid(eA.a, eA.b), mB = mid(b0, b1);
      let ix = mB[0] - mA[0], iz = mB[1] - mA[1]; const span = Math.hypot(ix, iz) || 1; ix /= span; iz /= span;
      const nPost = Math.max(1, Math.round(len / 8));
      for (let i = 0; i <= nPost; i++) {
        const t = (0.5 + ((len - 1) * i) / nPost) / len;
        const ax = eA.a[0] + eA.dx * t + ix * 0.5, az = eA.a[1] + eA.dz * t + iz * 0.5;
        const bx = b0[0] + (b1[0] - b0[0]) * t - ix * 0.5, bz = b0[1] + (b1[1] - b0[1]) * t - iz * 0.5;
        if (!postInRoad(world.roads, ax, az)) box(ax, az, 0.18, 0.18, Math.min(y0, (heightAt?.(ax, az) ?? y0) - 0.3), y0 + h, post);
        if (!postInRoad(world.roads, bx, bz)) box(bx, bz, 0.18, 0.18, Math.min(y0, (heightAt?.(bx, bz) ?? y0) - 0.3), y0 + h, post);
      }
      const rise = Math.min(1.6, span * 0.12), side = 0.6, ext = 0.3, top = y0 + h;
      const A0 = [eA.a[0] - ux * ext - ix * side, eA.a[1] - uz * ext - iz * side];
      const A1 = [eA.b[0] + ux * ext - ix * side, eA.b[1] + uz * ext - iz * side];
      const B0 = [b0[0] - ux * ext + ix * side, b0[1] - uz * ext + iz * side];
      const B1 = [b1[0] + ux * ext + ix * side, b1[1] + uz * ext + iz * side];
      const R0 = [(eA.a[0] + b0[0]) / 2 - ux * ext, (eA.a[1] + b0[1]) / 2 - uz * ext];
      const R1 = [(eA.b[0] + b1[0]) / 2 + ux * ext, (eA.b[1] + b1[1]) / 2 + uz * ext];
      const slope = (e0, e1, r0, r1) => {
        const A = [e0[0], top, e0[1]], B = [r0[0], top + rise, r0[1]], C = [r1[0], top + rise, r1[1]], D = [e1[0], top, e1[1]];
        const n = new THREE.Vector3().crossVectors(new THREE.Vector3(...B).sub(new THREE.Vector3(...A)), new THREE.Vector3(...C).sub(new THREE.Vector3(...A))).normalize();
        const under = color.clone().multiplyScalar(0.82);
        if (n.y >= 0) { batch.quad(A, B, C, D, [n.x, n.y, n.z], color); batch.quad(A, D, C, B, [-n.x, -n.y, -n.z], under); }
        else { batch.quad(A, D, C, B, [-n.x, -n.y, -n.z], color); batch.quad(A, B, C, D, [n.x, n.y, n.z], under); }
      };
      slope(A0, A1, R0, R1); slope(B0, B1, R0, R1);
      if (phys) phys.push([[A0, B0, B1, A1], top - 0.1, top + rise * 0.5 + 0.02]);
      continue;
    }
    // Gable along the long axis (or flat), columns every ~8 m along the long sides.
    const alongZ = c.ridge === 'z' || (c.ridge !== 'x' && z1 - z0 > x1 - x0);
    const len = alongZ ? z1 - z0 : x1 - x0, span = alongZ ? x1 - x0 : z1 - z0;
    const nPost = Math.max(1, Math.round(len / 8));
    for (let i = 0; i <= nPost; i++) {
      const t = (alongZ ? z0 : x0) + 0.5 + ((len - 1) * i) / nPost;
      for (const s of [0.5, span - 0.5]) {
        const a = (alongZ ? x0 : z0) + s, x = alongZ ? a : t, z = alongZ ? t : a;
        if (!postInRoad(world.roads, x, z)) box(x, z, 0.18, 0.18, Math.min(y0, (heightAt?.(x, z) ?? y0) - 0.3), y0 + h, post);
      }
    }
    const rise = c.ridge === 'flat' ? 0 : Math.min(1.6, span * 0.12);
    const P = (a, b, y) => (alongZ ? [a, y, b] : [b, y, a]);
    const a0 = (alongZ ? x0 : z0) - 0.6, a1 = (alongZ ? x1 : z1) + 0.6, am = (a0 + a1) / 2, b0 = (alongZ ? z0 : x0) - 0.3, b1 = (alongZ ? z1 : x1) + 0.3;
    const top = y0 + h;
    const slope = (aa, ab) => {
      const A = P(aa, b0, top), B = P(ab, b0, top + rise), C = P(ab, b1, top + rise), D = P(aa, b1, top);
      // Geometric normal of A-B-C-D decides which winding is the top face; the other is the darker underside.
      const n = new THREE.Vector3().crossVectors(new THREE.Vector3(...B).sub(new THREE.Vector3(...A)), new THREE.Vector3(...C).sub(new THREE.Vector3(...A))).normalize();
      const under = color.clone().multiplyScalar(0.82);
      if (n.y >= 0) { batch.quad(A, B, C, D, [n.x, n.y, n.z], color); batch.quad(A, D, C, B, [-n.x, -n.y, -n.z], under); }
      else { batch.quad(A, D, C, B, [-n.x, -n.y, -n.z], color); batch.quad(A, B, C, D, [n.x, n.y, n.z], under); }
    };
    slope(a0, am); slope(a1, am);
    // Roof collision: a slab whose top sits halfway up the pitch (flat roofs: exactly the roof).
    if (phys) phys.push([[P(a0, b0, 0), P(a1, b0, 0), P(a1, b1, 0), P(a0, b1, 0)].map(q => [q[0], q[2]]), top - 0.1, top + rise * 0.5 + 0.02]);
  }
  const mesh = new THREE.Mesh(batch.geometry(), material);
  mesh.castShadow = mesh.receiveShadow = true; mesh.name = 'canopies';
  return mesh;
}

/** Tensile sail canopies (the main block's rooftop café). */
export function buildSails(world) {
  const g = new THREE.Group();
  const mat = detailMaterial(new THREE.MeshLambertMaterial({ color: '#f3ede2', side: THREE.DoubleSide }),
    { key: 'sail-cloth', mode: 'cloth', grain: 0.08, scale: 0.7, bump: 0.3, env: 0.3 });
  const mast = detailMaterial(new THREE.MeshLambertMaterial({ color: '#c9c3b8' }),
    { key: 'sail-mast', mode: 'metal', grain: 0.06, scale: 0.5, bump: 0.25, env: 0.6 });
  for (const s of world.sails ?? []) {
    const host = world.buildings.find(b => b.id === s.base);
    const y = host ? host.base + host.h : 8;
    const n = 6, geo = new THREE.BufferGeometry(), pos = [];
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, am = (a0 + a1) / 2;
      const p0 = [Math.cos(a0) * s.r, 0.6, Math.sin(a0) * s.r], p1 = [Math.cos(a1) * s.r, 0.6, Math.sin(a1) * s.r];
      const mid = [Math.cos(am) * s.r * 0.78, 1.3, Math.sin(am) * s.r * 0.78];
      pos.push(...p0, 0, s.h, 0, ...mid, ...mid, 0, s.h, 0, ...p1);
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals();
    const tent = new THREE.Mesh(geo, mat); tent.position.set(s.c[0], y, s.c[1]); tent.castShadow = true;
    g.add(tent);
    for (let i = 0; i < n; i += 2) {
      const a = (i / n) * Math.PI * 2, m = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.4, 5), mast);
      m.position.set(s.c[0] + Math.cos(a) * s.r, y + 0.7, s.c[1] + Math.sin(a) * s.r); g.add(m);
    }
  }
  return g;
}
