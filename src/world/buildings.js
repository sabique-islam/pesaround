import * as THREE from 'three';
import { ENV, SKY_GLSL } from '../env.js';
import { PAL } from '../palette.js';
import { slabPts, boxPts } from '../physics/collide.js';
import { loadAround } from './stream.js';
import { loadTownKit, whenKit, kitReady, townGeometry } from './town.js';

// Facade styles (aFac.z). Windows, floor lines and plinths are drawn by one shared shader from these attributes.
export const STYLE = { plain: 0, beige: 0, pes: 1, pesLight: 1, ribbon: 2, shed: 3, kiosk: 4, glass: 5, pesGrid: 6, inner: 7, floor: 8, court: 9, pixel: 10, strip: 11, mrd: 12, kims: 13 };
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
const inside = ([x, z], pts) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, zi] = pts[i], [xj, zj] = pts[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };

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

/** A flat polygon at height y facing up (or down). */
export function cap(batch, pts, y, color, up = true) {
  const tris = THREE.ShapeUtils.triangulateShape(pts.map(([x, z]) => new THREE.Vector2(x, z)), []);
  for (const [i, j, k] of tris) {
    const a = pts[i], b = pts[j], c = pts[k];
    const ny = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
    const flip = (ny < 0) === up;
    const A = [a[0], y, a[1]], B = [b[0], y, b[1]], C = [c[0], y, c[1]];
    if (flip) batch.tri(A, C, B, [0, up ? 1 : -1, 0], color); else batch.tri(A, B, C, [0, up ? 1 : -1, 0], color);
  }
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
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    const dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz); if (L < 0.05) continue;
    const n = [dz / L, 0, -dx / L], half = L / 2, ux = dx / L, uz = dz / L;
    const court = intoCourt(p, q, n), est = court ? STYLE.court : style, ecol = court ? cream : wall;
    const f = (u, y) => [u - half, y - yOff, est, winTop];
    const at = (u, y) => [p[0] + ux * u, y, p[1] + uz * u];
    const piece = (ua, ub, ya, yb) => { if (ub - ua > 0.01 && yb - ya > 0.01) batch.quad(at(ua, ya), at(ua, yb), at(ub, yb), at(ub, ya), n, ecol, [f(ua, ya - y0), f(ua, yb - y0), f(ub, yb - y0), f(ub, ya - y0)], half); };
    const gaps = (b.doors ?? []).filter(d => d[0] === i).sort((a, c) => a[1] - c[1]);
    // Buildings you can walk into collide as 0.28 m wall slabs (outer face to the inner skin) around the open floor.
    const wallSolid = (ua, ub, ya, yb) => { if (phys && b.open && ub - ua > 0.01) phys.push([slabPts([p[0] + ux * ua, p[1] + uz * ua], [p[0] + ux * ub, p[1] + uz * ub], 0.28, -1), ya, yb]); };
    let u = 0;
    for (const [, g0, g1, gh] of gaps) {
      piece(u, g0, y0, y1); piece(g0, g1, y0 + gh, y1);
      wallSolid(u, g0, y0, b.open + 0.2); wallSolid(g0, g1, y0 + gh, b.open + 0.2);
      // Reveals: jambs and head, 0.3 m deep into the wall.
      const inX = -n[0] * 0.3, inZ = -n[2] * 0.3, top = y0 + gh;
      const A = at(g0, y0), B = at(g1, y0);
      batch.quad([A[0], y0, A[2]], [A[0] + inX, y0, A[2] + inZ], [A[0] + inX, top, A[2] + inZ], [A[0], top, A[2]], [ux, 0, uz], trim);
      batch.quad([B[0], top, B[2]], [B[0] + inX, top, B[2] + inZ], [B[0] + inX, y0, B[2] + inZ], [B[0], y0, B[2]], [-ux, 0, -uz], trim);
      batch.quad([A[0], top, A[2]], [A[0] + inX, top, A[2] + inZ], [B[0] + inX, top, B[2] + inZ], [B[0], top, B[2]], [0, -1, 0], trim);
      u = g1;
    }
    piece(u, L, y0, y1);
    wallSolid(u, L, y0, b.open + 0.2);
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
  if (phys) phys.push([pts, b.open ?? y0, roofY]);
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
      batch.quad([q[0], yr, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], [p[0], yr, p[1]], [-dz / L, 0, dx / L], trim);
      batch.quad([P[0], y1, P[1]], [p[0], y1, p[1]], [q[0], y1, q[1]], [Q[0], y1, Q[1]], [0, 1, 0], trim);
      if (phys) phys.push([[P, Q, q, p], yr, y1]); // parapet ring, edge by edge
    }
    cap(batch, inner, yr, col.set(b.roof ?? '#9a948a').clone());
    if (b.solar) solarRows(batch, inner, yr, phys, b.solarSkip);
  } else {
    cap(batch, pts, y1, col.set(b.style === 'shed' ? (b.roof ?? '#8d9499') : b.roof ?? '#9a948a').clone());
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
  const tri = (A, B, C) => { const n = new THREE.Vector3().crossVectors(new THREE.Vector3(...B).sub(new THREE.Vector3(...A)), new THREE.Vector3(...C).sub(new THREE.Vector3(...A))).normalize(); if (n.y < 0) { batch.tri(A, C, B, [-n.x, -n.y, -n.z], tile); } else batch.tri(A, B, C, [n.x, n.y, n.z], tile); };
  tri(e0, e1, r1); tri(e0, r1, r0); tri(e2, e3, r0); tri(e2, r0, r1); tri(e1, e2, r1); tri(e3, e0, r0);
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
    // Panel top surface tilted toward the south (+z), low edge at z + D.
    const a = [x, y + 0.25 + rise, z], b = [x + W, y + 0.25 + rise, z], c = [x + W, y + 0.25, z + D], d = [x, y + 0.25, z + D];
    const n = new THREE.Vector3(0, D, rise).normalize();
    batch.quad(a, d, c, b, [n.x, n.y, n.z], panel);
    // Back face (north) so the row reads from both sides.
    batch.quad([x, y + 0.2, z], a, b, [x + W, y + 0.2, z], [0, 0, -1], frame);
    if (phys) phys.push([[[x, z], [x + W, z], [x + W, z + D], [x, z + D]], y, y + 0.25 + rise * 0.5]);
  }
}

/** Shared facade material: Lambert lighting + procedural windows, floor lines, plinth, lit windows at night. */
export function facadeMaterial(noiseTex, indoor = 0) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.userData.uniforms = { uNight: { value: 0 }, uNoise: { value: noiseTex }, uIndoor: { value: indoor }, ...ENV };
  m.customProgramCacheKey = () => `facade${indoor ? '-in' : ''}`;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, m.userData.uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aFac; attribute float aHalf; varying vec4 vFac; varying float vHalf;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFac = aFac; vHalf = aHalf;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec4 vFac; varying float vHalf; uniform sampler2D uNoise; uniform float uIndoor;
${SKY_GLSL}
const vec3 GLASS = vec3(${hex3(PAL.glass)}); const vec3 GLASS_SKY = vec3(${hex3(PAL.glassSky)}); const vec3 LIT = vec3(${hex3(PAL.litWindow)});`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float litAmt = 0.0, dayPane = 0.0, winAmt = 0.0;
float st = vFac.z;
if (st > -0.5) {
  float u = vFac.x, y = vFac.y, top = vFac.w;
  float fl = floor(y / ${LEVEL.toFixed(1)}), fy = fract(y / ${LEVEL.toFixed(1)});
  float edgeOK = step(abs(u), vHalf - 0.8);
  float band = step(0.0, y) * step(y, top);
  float win = 0.0, cell = 0.0;
  if (st < 0.5) {
    float fu = fract(u / 3.4 + 0.5); cell = floor(u / 3.4 + 0.5);
    win = step(0.27, fu) * step(fu, 0.73) * step(0.30, fy) * step(fy, 0.80);
    diffuseColor.rgb *= 1.0 - 0.06 * step(fy, 0.06);
  } else if (st < 1.5) {
    float fu = fract(u / 4.8 + 0.5); cell = floor(u / 4.8 + 0.5);
    win = (step(0.31, fu) * step(fu, 0.45) + step(0.55, fu) * step(fu, 0.69)) * step(0.10, fy) * step(fy, 0.95);
    // Recessed reveal around the slit pair reads as depth at a distance.
    float rev = step(0.27, fu) * step(fu, 0.73) * (1.0 - win);
    diffuseColor.rgb *= 1.0 - 0.13 * rev * band * edgeOK;
  } else if (st < 2.5) {
    float fu = fract(u / 1.6); cell = floor(u / 6.4);
    win = step(0.05, fu) * step(0.36, fy) * step(fy, 0.82);
  } else if (st < 3.5) {
    diffuseColor.rgb *= 0.9 + 0.1 * step(0.5, fract(u / 0.6));
  } else if (st < 4.5) {
    // Plain painted wall (kiosks, interior partitions): no windows.
  } else if (st < 5.5) {
    float fu = fract(u / 1.5); cell = floor(u / 3.0);
    win = step(0.04, fu) * step(0.06, fy);
  } else if (st < 6.5) {
    // Deep square punched windows in a grid, framed by a lighter reveal.
    float fu = fract(u / 2.4 + 0.5); cell = floor(u / 2.4 + 0.5);
    float w0 = step(0.22, fu) * step(fu, 0.78) * step(0.3, fy) * step(fy, 0.78);
    float rev = step(0.16, fu) * step(fu, 0.84) * step(0.24, fy) * step(fy, 0.84) * (1.0 - w0);
    win = w0; diffuseColor.rgb *= 1.0 - 0.18 * rev * band * edgeOK;
  } else if (st > 12.5) {
    // KIMS / PES University Hospital (place photos, 2026): full-height exposed-brick piers every 3.2 m, a dark
    // grey-framed window per floor between them over a brick spandrel, and a blue glass band on the top storey.
    float fu = fract(u / 3.2 + 0.5); cell = floor(u / 3.2 + 0.5);
    vec2 bg = vec2(u / 0.23 + 0.5 * mod(floor(y / 0.075), 2.0), y / 0.075);
    float joint = step(fract(bg.x), 0.08) + step(fract(bg.y), 0.12);
    vec3 brick = vec3(0.6, 0.29, 0.19) * (0.9 + 0.12 * texelFetch(uNoise, ivec2(mod(floor(bg), 256.0)), 0).g);
    brick = mix(brick, vec3(0.52, 0.44, 0.38), min(joint, 1.0) * 0.45);
    float pier = step(fu, 0.24) + step(0.84, fu);
    float topBand = step(top - ${LEVEL.toFixed(1)}, y) * step(y, top - 0.6);
    vec3 c = brick;
    float frame = (1.0 - pier) * step(0.26, fy) * step(fy, 0.94) * (1.0 - topBand);
    c = mix(c, vec3(0.27, 0.28, 0.3), frame);
    win = (1.0 - pier) * step(0.3, fy) * step(fy, 0.9) * step(fract(u / 1.6), 0.94) * (1.0 - topBand) * edgeOK;
    c = mix(c, mix(vec3(0.18, 0.45, 0.78), vec3(0.42, 0.66, 0.88), fy), topBand * band);
    c = mix(c, vec3(0.78, 0.77, 0.74), step(top - 0.6, y));
    diffuseColor.rgb = c;
    win *= band;
  } else if (st > 11.5) {
    // MRD Student Center (campus photo, 2025): two storeys of exposed brick with ribbon windows, a white storey
    // with grey-framed windows, and a charcoal perforated (jali) box on top.
    float fu = fract(u / 3.0 + 0.5); cell = floor(u / 3.0 + 0.5);
    vec2 bg = vec2(u / 0.23 + 0.5 * mod(floor(y / 0.075), 2.0), y / 0.075);
    float joint = step(fract(bg.x), 0.08) + step(fract(bg.y), 0.12);
    vec3 brick = vec3(0.58, 0.27, 0.17) * (0.9 + 0.12 * texelFetch(uNoise, ivec2(mod(floor(bg), 256.0)), 0).g);
    brick = mix(brick, vec3(0.5, 0.42, 0.36), min(joint, 1.0) * 0.5);
    vec3 c = brick;
    if (fl < 0.5) {
      win = step(0.1, fract(u / 6.0)) * step(fract(u / 6.0), 0.45) * step(0.04, fy) * step(fy, 0.8);
    } else if (fl < 1.5) {
      win = step(0.45, fy) * step(fy, 0.62) * step(0.06, fract(u / 1.2)) * edgeOK;
      c = mix(c, vec3(0.33, 0.33, 0.35), step(0.9, fy));
    } else if (fl < 2.5) {
      c = vec3(0.9, 0.9, 0.88);
      float fr = step(0.2, fu) * step(fu, 0.8) * step(0.28, fy) * step(fy, 0.8);
      win = step(0.24, fu) * step(fu, 0.76) * step(0.32, fy) * step(fy, 0.76);
      c = mix(c, vec3(0.32, 0.33, 0.35), fr * (1.0 - win));
    } else {
      vec2 jg = fract(vec2(u, y) / 0.42);
      float hole = step(0.25, jg.x) * step(jg.x, 0.75) * step(0.25, jg.y) * step(jg.y, 0.75);
      c = mix(vec3(0.24, 0.25, 0.27), vec3(0.12, 0.12, 0.13), hole * step(0.08, fy + fl - 3.0) * band);
      win = 0.0; cell = floor(u / 0.42);
    }
    diffuseColor.rgb = c;
    win *= band * edgeOK;
  } else if (st > 10.5) {
    // Pixel Park's entrance strip: three floors of blue curtain glass, then two of recessed yellow balconies.
    float k = mod(fl, 5.0), glassF = step(k, 2.5);
    float mull = step(fract(u / 1.2), 0.05) + step(fy, 0.04);
    float rail = (1.0 - glassF) * step(0.1, fy) * step(fy, 0.36) * step(fract(u / 0.15), 0.3);
    float pane = glassF * (1.0 - min(mull, 1.0)) * band;
    diffuseColor.rgb = mix(diffuseColor.rgb * (0.7 + 0.3 * step(0.36, fy)), vec3(0.12), rail);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.16, 0.42, 0.78), vec3(0.3, 0.6, 0.9), fy), pane);
    cell = floor(u / 1.2) + fl * 9.0;
  } else if (st > 9.5) {
    // Pixel Park: two wide punched windows per 4.8 m bay.
    float fu = fract(u / 4.8 + 0.5); cell = floor(u / 4.8 + 0.5);
    win = (step(0.08, fu) * step(fu, 0.44) + step(0.56, fu) * step(fu, 0.92)) * step(0.36, fy) * step(fy, 0.72) * edgeOK * band;
    float rev = (step(0.05, fu) * step(fu, 0.47) + step(0.53, fu) * step(fu, 0.95)) * step(0.32, fy) * step(fy, 0.76) * (1.0 - win);
    diffuseColor.rgb *= 1.0 - 0.15 * rev * band * edgeOK;
  } else if (st > 8.5) {
    // Courtyard face (photos of the main block's inner courts): open corridors on every floor, an orange slab
    // edge per floor, black railings, cream columns every bay, a blue window and a brown door on the back wall.
    float fu = fract(u / 4.8 + 0.5); cell = floor(u / 4.8 + 0.5);
    float colm = step(fu, 0.05) + step(0.95, fu);
    float slab = step(fy, 0.13) * step(0.5, fl + 0.5) + step(top, y);
    float upper = step(0.5, fl);
    float bay = (1.0 - colm) * (1.0 - slab) * band;
    vec3 cream = diffuseColor.rgb, c = cream * 0.8;
    float wn = step(0.12, fu) * step(fu, 0.5) * step(0.42, fy) * step(fy, 0.82);
    float dr = step(0.64, fu) * step(fu, 0.8) * step(0.13, fy) * step(fy, 0.82);
    c = mix(c, vec3(0.34, 0.19, 0.11), dr * bay);
    c = mix(c, cream, colm);
    c = mix(c, vec3(0.85, 0.43, 0.17), min(slab, 1.0));
    float bars = step(fract(u / 0.14), 0.22) + step(0.39, fy) * step(fy, 0.42);
    c = mix(c, vec3(0.05), min(bars, 1.0) * bay * upper * step(0.13, fy) * step(fy, 0.42));
    diffuseColor.rgb = c;
    win = wn * bay;
  } else if (st > 7.5) {
    // Floor tiles in world x/z (u, y carry x, z here): 60 cm kota stone with dark joints and slight tone variation.
    vec2 g = vec2(u, y) / 0.6, fg = fract(g);
    float joint = step(fg.x, 0.03) + step(fg.y, 0.03);
    float tone = texelFetch(uNoise, ivec2(mod(floor(g), 256.0)), 0).g;
    diffuseColor.rgb *= (0.93 + 0.1 * tone) * (1.0 - 0.22 * min(joint, 1.0));
    top = -1.0;
  } else {
    // Interior side of an exterior wall: the same slit rhythm, seen as bright daylight panes.
    float fu = fract(u / 4.8 + 0.5); cell = floor(u / 4.8 + 0.5);
    float pane = (step(0.31, fu) * step(fu, 0.45) + step(0.55, fu) * step(fu, 0.69)) * step(0.1, fy) * step(fy, 0.95) * edgeOK;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.95), pane);
    dayPane = pane;
  }
  if (st < 6.5) win *= edgeOK * band;
  if (st < 7.5) diffuseColor.rgb *= mix(0.72, 1.0, smoothstep(-0.2, 0.15, y));
  vec3 glass = mix(GLASS, GLASS_SKY, 0.15 + 0.5 * fy);
  diffuseColor.rgb = mix(diffuseColor.rgb, glass * 0.55, win);
  winAmt = win * (1.0 - uIndoor);
  float r = texelFetch(uNoise, ivec2(mod(vec2(cell * 7.0 + fl * 3.0, fl * 11.0 + cell), 256.0)), 0).r;
  litAmt = win * step(0.52, r) * uNight * (0.6 + 0.4 * fract(r * 13.0));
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
  float tilt = texelFetch(uNoise, ivec2(mod(vec2(floor(vFac.x / 1.2) * 7.0, floor(vFac.y / 3.5) * 13.0 + 5.0), 256.0)), 0).r - 0.5;
  Rw = normalize(Rw + vec3(tilt * 0.06, tilt * 0.04, -tilt * 0.05));
  float cosT = clamp(dot(-Vv, Nv), 0.0, 1.0);
  float fres = 0.05 + 0.4 * pow(1.0 - cosT, 4.0);
  vec3 refl = envSky(Rw) * fres * 0.6 + envGlint(Rw, 1400.0) * 0.5;
  totalEmissiveRadiance += refl * winAmt * (1.0 - litAmt) * (1.0 - 0.85 * uNight);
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
  const sink = { push(item) { if (linked) linked.addSolid(item[0], item[1], item[2]); else phys?.push(item); } };
  // Sunshades, balconies and roof clutter from the Blender kit (town.js), drawn within DETAIL_FAR of the camera.
  // Chunks that mount before the kit arrives get theirs when it does.
  const detailMat = new THREE.MeshLambertMaterial({ vertexColors: true });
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
      const a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
      let t = ((x - a[0]) * dx + (z - a[1]) * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      if (Math.hypot(x - (a[0] + dx * t), z - (a[1] + dz * t)) < hw) return true;
    }
  }
  return false;
}

/** Roofs on columns: the parking sheds, the main block's porch, OSM building=roof. */
export function buildCanopies(world, material, phys) {
  const batch = new Batch();
  const post = new THREE.Color('#d8cfc2');
  for (const c of world.canopies) {
    const pts = orient(c.pts), y0 = c.base, h = c.h ?? 4, color = new THREE.Color(c.color ?? '#b7b0a6');
    const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    const box = (x, z, w, d, ya, yb, cl) => {
      const P = [[x - w, z - d], [x + w, z - d], [x + w, z + d], [x - w, z + d]];
      if (phys) phys.push([P, ya, yb]);
      for (let i = 0; i < 4; i++) { const p = P[i], q = P[(i + 1) % 4]; const dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz); batch.quad([p[0], ya, p[1]], [p[0], yb, p[1]], [q[0], yb, q[1]], [q[0], ya, q[1]], [dz / L, 0, -dx / L], cl); }
    };
    if (c.ridge === 'hip') {
      for (const [x, z] of pts) box(x + Math.sign((x0 + x1) / 2 - x) * 0.6, z + Math.sign((z0 + z1) / 2 - z) * 0.6, 0.3, 0.3, y0, y0 + h, post);
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, apex = [cx, y0 + h + 1.3, cz];
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[(i + 1) % pts.length];
        const A = [p[0], y0 + h, p[1]], B = [q[0], y0 + h, q[1]];
        const n = new THREE.Vector3().crossVectors(new THREE.Vector3(...apex).sub(new THREE.Vector3(...A)), new THREE.Vector3(...B).sub(new THREE.Vector3(...A))).normalize();
        batch.tri(A, apex, B, [n.x, n.y, n.z], color);
        batch.tri(A, B, apex, [-n.x, -n.y, -n.z], color.clone().multiplyScalar(0.85));
      }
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
        if (!postInRoad(world.roads, ax, az)) box(ax, az, 0.18, 0.18, y0, y0 + h, post);
        if (!postInRoad(world.roads, bx, bz)) box(bx, bz, 0.18, 0.18, y0, y0 + h, post);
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
        if (!postInRoad(world.roads, x, z)) box(x, z, 0.18, 0.18, y0, y0 + h, post);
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
  const mat = new THREE.MeshLambertMaterial({ color: '#f3ede2', side: THREE.DoubleSide });
  const mast = new THREE.MeshLambertMaterial({ color: '#c9c3b8' });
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
