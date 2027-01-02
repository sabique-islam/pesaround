// Campus layer of the bake: grading pads, terraced buildings, walkable interiors, open-air theatre, plaza, pool,
// props, parked vehicles, the NPC path graph and crowd spots. Everything here is data for the client; geometry is
// described as simple primitives (boxes, prisms, cylinders) that the client batches into a few meshes.
import { ShapeUtils, Vector2 } from 'three';
import { r1, r2, hash, area, inside, segDist, polyDist, bboxOf, centroid, arcPoly, starPoly, ellipsePoly, orient, insetRing } from './geo.mjs';
import { alongPiece } from '../src/world/outline.js';

export const LEVEL = 3.5, PLINTH = 0.45;

// ---------------------------------------------------------------- grading
/** Flatten pads into the terrain grid (campuses are graded; SRTM noise is not a real slope). Returns pad heights. */
export function gradeTerrain(T, specs, heightAt) {
  const pads = {};
  const { x0, z0, step, nx, nz } = T;
  for (const g of specs) {
    const inPad = g.circle ? ([x, z]) => Math.hypot(x - g.circle[0], z - g.circle[1]) <= g.circle[2] : p => inside(p, g.pts);
    const dist = g.circle ? ([x, z]) => Math.max(0, Math.hypot(x - g.circle[0], z - g.circle[1]) - g.circle[2]) : p => (inside(p, g.pts) ? 0 : polyDist(p, g.pts));
    let sum = 0, n = 0;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const p = [x0 + i * step, z0 + j * step]; if (inPad(p)) { sum += T.h[j * nx + i]; n++; } }
    const y = (n ? sum / n : heightAt(...(g.circle ?? centroid(g.pts)))) + (g.offset ?? 0);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const d = dist([x0 + i * step, z0 + j * step]); if (d > g.feather) continue;
      const t = d / g.feather, w = 1 - t * t * (3 - 2 * t);
      T.h[j * nx + i] = T.h[j * nx + i] * (1 - w) + y * w;
    }
    pads[g.name] = r2(y);
  }
  return pads;
}

// ---------------------------------------------------------------- frames (local u,v axes for rect-like shapes)
class Frame {
  constructor(o, ang) { this.o = o; this.c = Math.cos(ang); this.s = Math.sin(ang); this.ang = ang; }
  w(u, v) { return [r2(this.o[0] + u * this.c - v * this.s), r2(this.o[1] + u * this.s + v * this.c)]; }
  l([x, z]) { const dx = x - this.o[0], dz = z - this.o[1]; return [dx * this.c + dz * this.s, -dx * this.s + dz * this.c]; }
  rot(r) { return r - this.ang; } // local facing -> world rotation.y (model +z forward)
}
function frameFor(pts, axis, fr) {
  if (axis === 'x') return fr ? new Frame(fr.o, fr.ang) : new Frame([0, 0], 0);
  if (axis === 'z') return fr ? new Frame(fr.o, fr.ang + Math.PI / 2) : new Frame([0, 0], Math.PI / 2);
  // Longest edge decides the u axis.
  let best = 0, ang = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L > best) { best = L; ang = Math.atan2(b[1] - a[1], b[0] - a[0]); } }
  return new Frame(centroid(pts), ang);
}
const localBox = (f, pts) => { const l = pts.map(p => f.l(p)); return [Math.min(...l.map(p => p[0])), Math.min(...l.map(p => p[1])), Math.max(...l.map(p => p[0])), Math.max(...l.map(p => p[1]))]; };

// ---------------------------------------------------------------- buildings
/** One volume per building, exactly on its footprint. Upper floors used to step inward by rewriting the
 *  polygon as a shifted axis-aligned box; that walked the mass off the roof and into the road. */
export function expandBuilding(b, padY, baseFallback) {
  const ground = padY ?? baseFallback;
  const base = ground - 0.3;
  // A building may sit on a taller plinth (the EC main lobby: its entrance is
  // elevated, reached by a flight of stairs). Floor, facade rhythm and roof
  // all rise together so the door threshold matches the lobby plate.
  const plinth = b.plinth ?? PLINTH;
  const roofY = ground + plinth + b.levels * LEVEL;
  return [{
    id: b.id, name: b.name, group: b.group, pts: orient(b.pts.map(p => [r2(p[0]), r2(p[1])])),
    levels: b.levels, base: r2(base), h: r1(roofY - base + 1.1), yOff: r2(plinth + 0.3), ...(b.plinth ? { plinth: b.plinth } : {}),
    parapet: b.roof !== 'hip', style: b.style, ...(b.wall ? { wall: b.wall } : {}), ...(b.solarSkip ? { solarSkip: b.solarSkip } : {}), solar: !!b.solar, campus: true, curved: !!b.arc, roofShape: b.roof, ...(b.peaks ? { peaks: b.peaks } : {}),
    // Facade strips are authored on an edge of the authored outline; store the strip's centre so the renderer can
    // find the edge again after it orients the ring.
    ...(b.strips ? { strips: b.strips.map(sp => { const p = b.pts[sp.edge], q = b.pts[(sp.edge + 1) % b.pts.length]; return { c: [r2(p[0] + (q[0] - p[0]) * sp.at), r2(p[1] + (q[1] - p[1]) * sp.at)], w: sp.w, from: sp.from }; }) } : {}),
  }];
}

/** How far (x, z) sits inside a road, and the outward normal. Footways use a tighter margin. */
export function roadOverlap(x, z, roads, margin = 0) {
  let best = null;
  for (const r of roads) {
    if (r.kind === 'steps') continue;
    const extra = /footway|path|cycleway/.test(r.kind) ? Math.min(margin, 0.3) : margin;
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1], b = r.pts[i];
      const dx = b[0] - a[0], dz = b[1] - a[1], t = alongPiece(x, z, a, b);
      const cx = a[0] + dx * t, cz = a[1] + dz * t, d = Math.hypot(x - cx, z - cz);
      const pen = r.w / 2 + extra - d;
      if (pen > 0 && (!best || pen > best.pen)) {
        const len = Math.hypot(dx, dz) || 1;
        const nx = d > 0.05 ? (x - cx) / d : dz / len, nz = d > 0.05 ? (z - cz) / d : -dx / len;
        best = { pen, nx, nz };
      }
    }
  }
  return best;
}
/** Slide a point out of every road. Returns null when it is still in the carriageway. */
export function pushOffRoad(x, z, roads, margin) {
  for (let n = 0; n < 4; n++) {
    const hit = roadOverlap(x, z, roads, margin);
    if (!hit) return [r2(x), r2(z)];
    x += hit.nx * (hit.pen + 0.2); z += hit.nz * (hit.pen + 0.2);
  }
  return roadOverlap(x, z, roads, 0.2) ? null : [r2(x), r2(z)];
}

// ---------------------------------------------------------------- interiors
const COL = { wall: 0, corridor: 1, skin: 2, trim: 3, wood: 4 };
/** Generate walkable ground-floor interiors. Mutates the ground-band building (doors, open) and returns the data. */
const HALL = new Set(['library', 'foodcourt', 'auditorium', 'lobby', 'shop', 'mess', 'badminton', 'study']);
const ROOM = { class: ['class', 'class', 'lab', 'class', 'staff'], lab: ['lab', 'lab', 'class', 'staff'], office: ['office', 'staff', 'office'], dorm: ['dorm'], ward: ['ward', 'ward', 'staff', 'ward'], games: ['games', 'games', 'games', 'staff'], gym: ['gym', 'gym', 'office', 'gym'] };

/** Triangles covering ring minus holes. Collision prisms have no holes, so a plate with a stairwell is triangles. */
function plateTris(ring, holes) {
  const V = p => new Vector2(p[0], p[1]);
  const all = [...ring, ...holes.flat()];
  return ShapeUtils.triangulateShape(ring.map(V), holes.map(h => h.map(V))).map(t => t.map(i => all[i]));
}
/** Parameter intervals [t0, t1] of segment A-B that lie inside poly. */
function clipSeg(A, B, poly) {
  const ts = [0, 1];
  for (let i = 0; i < poly.length; i++) {
    const c = poly[i], d = poly[(i + 1) % poly.length];
    const r0 = B[0] - A[0], r1 = B[1] - A[1], s0 = d[0] - c[0], s1 = d[1] - c[1];
    const den = r0 * s1 - r1 * s0; if (Math.abs(den) < 1e-9) continue;
    const t = ((c[0] - A[0]) * s1 - (c[1] - A[1]) * s0) / den, u = ((c[0] - A[0]) * r1 - (c[1] - A[1]) * r0) / den;
    if (t > 0 && t < 1 && u >= 0 && u <= 1) ts.push(t);
  }
  ts.sort((a, b) => a - b);
  const out = [];
  for (let k = 1; k < ts.length; k++) {
    const m = (ts[k - 1] + ts[k]) / 2;
    if (ts[k] - ts[k - 1] > 1e-4 && inside([A[0] + (B[0] - A[0]) * m, A[1] + (B[1] - A[1]) * m], poly)) out.push([ts[k - 1], ts[k]]);
  }
  return out;
}
const signedArea = pts => { let a = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1]; return a / 2; };
const isConvex = pts => { let sg = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], c = pts[(i + 2) % pts.length]; const x = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]); if (Math.abs(x) < 1e-6) continue; if (sg && Math.sign(x) !== sg) return false; sg = Math.sign(x); } return true; };
/** A layout floor (stage, carpet row) cut to the room outline. */
function clipToRing(pts, ring) {
  if (!ring) return pts;
  if (!isConvex(ring)) return pts.every(p => inside(p, ring)) ? pts : null;
  const sg = Math.sign(signedArea(ring));
  let out = pts;
  for (let i = 0; i < ring.length && out.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const side = p => sg * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
    const inp = out; out = [];
    for (let k = 0; k < inp.length; k++) {
      const P = inp[k], Q = inp[(k + 1) % inp.length], sp = side(P), sq = side(Q);
      if (sp >= 0) out.push(P);
      if ((sp >= 0) !== (sq >= 0)) { const t = sp / (sp - sq); out.push([r2(P[0] + (Q[0] - P[0]) * t), r2(P[1] + (Q[1] - P[1]) * t)]); }
    }
  }
  return out.length >= 3 ? out : null;
}
/** Name board over a door, on the outside face, clear of anyone's head. */
function doorSign(I, spec, doors, floorY) {
  const d = doors[spec.sign.door ?? 0] ?? doors[0]; if (!d) return;
  const [mx, mz] = d.mid, [nx, nz] = d.n;
  I.signs.push({ text: spec.sign.text, sub: spec.sign.sub ?? '', x: r2(mx + nx * 0.2), z: r2(mz + nz * 0.2), rot: r2(Math.atan2(nx, nz)), w: r2(Math.max(2.6, Math.min(4, d.w + 1.4))), h: 0.8, y: r2(floorY + 3.05), wall: true });
}

// Stair core, in core coordinates (a along the frame's u, b away from the landing):
// two 1.4 m lanes split by a wall, eight risers up lane A to a half landing, eight back down lane B to the next floor.
// A 2.3 m lift shaft sits beside it with its door on the same landing.
const CORE = { lane: 1.4, wall: 0.1, run: 0.3, start: 1.3, land: 3.4, end: 5.0, liftA0: 3.2, liftA1: 5.5, liftB0: 0.4, liftB1: 2.7, gap: 1.1 };

/** Stairs and a lift through every storey, a plate per storey with a ceiling under it, and the rooms on each. */
function buildStack(I, spec, b, ring, floorY0, node, edge, exclude = []) {
  const storeys = Math.max(2, Math.min(spec.storeys, b.levels || spec.storeys));
  const f = frameFor(ring, spec.axis ?? (b.curved ? 'x' : undefined), spec.frame);
  const inner = insetRing(ring, 0.28);
  const [u0, v0, u1, v1] = localBox(f, inner);
  // The landing faces the corridor (or the middle of a hall); the core runs back into the room band.
  const [wu, wv] = spec.well ? f.l(spec.well) : [(u0 + u1) / 2, v0 + 2];
  const [, rv0, , rv1] = localBox(f, ring);
  const strips = corridorStrips(spec, rv0 + 0.3, rv1 - 0.3);
  const vc = (strips.find(st => wv >= st.v0 && wv <= st.v1) ?? strips[0]).vc;
  const pref = wv < vc ? -1 : 1;
  const W = CORE.liftA1;
  const ok = (ua, vb, dv) => {
    const P = (a, bb) => f.w(ua + a, vb + dv * bb);
    for (let a = -0.3; a <= W + 0.31; a += 0.5) for (const bb of [-1.4, 1.5, 3.5, CORE.end + 0.3]) { const p = P(a, bb); if (!inside(p, inner) || polyDist(p, inner) < 0.12) return false; }
    for (let bb = -1.4; bb <= CORE.end + 0.31; bb += 0.5) for (const a of [-0.3, W + 0.3]) { const p = P(a, bb); if (!inside(p, inner) || polyDist(p, inner) < 0.12) return false; }
    return !(b._doors ?? []).some(d => { const l = f.l(d.mid); return l[0] > ua - 1.8 && l[0] < ua + W + 1.8 && (l[1] - vb) * dv > -2.2 && (l[1] - vb) * dv < CORE.end + 1.5; });
  };
  let at = null;
  search: for (let r = 0; r <= 60; r++) for (const dv of [pref, -pref]) for (let dvs = 0; dvs <= Math.min(r, 14); dvs++) for (const sv of dvs ? [1, -1] : [1]) {
    const du = r - dvs;
    for (const su of du ? [1, -1] : [1]) {
      const ua = wu - W / 2 + su * du * 0.5, vb = (dv === pref ? vc + dv * 1.5 : wv) + sv * dvs * 0.5;
      if (ok(ua, vb, dv)) { at = { ua, vb, dv }; break search; }
    }
  }
  if (!at) { console.warn(`stack ${b.id}: no room for a stair core`); return; }
  const { ua, vb, dv } = at;
  const C = (a, bb) => f.w(ua + a, vb + dv * bb);
  const rectC = (a0, b0, a1, b1) => [C(a0, b0), C(a1, b0), C(a1, b1), C(a0, b1)];
  const lo = (x, y) => Math.min(x, y), hi = (x, y) => Math.max(x, y);
  const coreL = { u0: ua - 0.3, u1: ua + W + 0.3, v0: lo(vb - dv * 1.2, vb + dv * (CORE.end + 0.3)), v1: hi(vb - dv * 1.2, vb + dv * (CORE.end + 0.3)) };
  const top = r2(floorY0 + storeys * LEVEL - 0.12);
  b.open = top;
  const rise = LEVEL / 16, { lane, run, start, land, end } = CORE;
  const aA0 = 0.08, aA1 = lane - 0.01, aB0 = lane + CORE.wall + 0.01, aB1 = 2 * lane + CORE.wall - 0.08, aMid = lane + CORE.wall / 2;
  const wallC = (a0, b0, a1, b1, y0, y1, t = 0.16) => I.walls.push({ a: C(a0, b0), b: C(a1, b1), y0: r2(y0), y1: r2(y1), t, col: COL.wall });
  // Stairwell walls and the lane divider, full height.
  wallC(0, start, 0, end, floorY0, top);
  wallC(2 * lane + CORE.wall, start, 2 * lane + CORE.wall, end, floorY0, top);
  wallC(0, end, 2 * lane + CORE.wall, end, floorY0, top);
  wallC(aMid, start, aMid, land, floorY0, top, 0.12);
  // Under the first flight back down there is no headroom: shut that bay on the ground floor.
  wallC(aMid, start, 2 * lane + CORE.wall, start, floorY0, floorY0 + 2.2, 0.12);
  // Lift shaft: three solid sides, the door side per storey.
  const { liftA0: la0, liftA1: la1, liftB0: lb0, liftB1: lb1 } = CORE;
  wallC(la0, lb0, la0, lb1, floorY0, top); wallC(la1, lb0, la1, lb1, floorY0, top); wallC(la0, lb1, la1, lb1, floorY0, top);
  const g0 = (la0 + la1) / 2 - CORE.gap / 2, g1 = g0 + CORE.gap;
  const ys = [];
  const liveNode = node, liveEdge = edge;
  for (let s = 0; s < storeys; s++) {
    const floorY = r2(floorY0 + s * LEVEL), ceilY = r2(floorY + LEVEL - 0.12);
    ys.push(floorY);
    wallC(la0, lb0, g0, lb0, floorY, ceilY); wallC(g1, lb0, la1, lb0, floorY, ceilY); wallC(g0, lb0, g1, lb0, floorY + 2.2, ceilY);
    // The plate: the whole inner outline, open above the flights and the shaft on every upper floor.
    // A contained building's footprint (KIMS tower inside the hospital podium) is a hole, not a
    // second plate at the same height z-fighting the first.
    const holes = exclude.map(r => clipToRing(r, inner)).filter(Boolean);
    if (s === 0) {
      if (holes.length) for (const t of plateTris(inner, holes)) I.floors.push({ pts: t, y: floorY, kind: 'tile' });
      else I.floors.push({ pts: inner, y: floorY, kind: 'tile' });
    }
    else for (const t of plateTris(inner, [rectC(0, start, 2 * lane + CORE.wall, end), rectC(la0, lb0, la1, lb1), ...holes])) I.floors.push({ pts: t, y: floorY, ceil: r2(floorY - 0.12), kind: 'tile' });
    if (s === storeys - 1) {
      if (holes.length) for (const t of plateTris(inner, holes)) I.floors.push({ pts: t, y: ceilY, kind: 'ceil' });
      else I.floors.push({ pts: inner, y: ceilY, kind: 'ceil' });
      wallC(0, start, aMid, start, floorY, floorY + 1.1, 0.08); // guard over the last flight
    } else {
      for (let i = 0; i < 7; i++) { const b0 = start + i * run; I.floors.push({ pts: rectC(aA0, b0, aA1, b0 + run + 0.02), y: r2(floorY + (i + 1) * rise), kind: 'tread' }); }
      I.floors.push({ pts: rectC(aA0, land, aB1, end - 0.08), y: r2(floorY + 8 * rise), kind: 'tread' });
      for (let j = 0; j < 7; j++) { const b1 = land - j * run; I.floors.push({ pts: rectC(aB0, b1, aB1, b1 - run - 0.02), y: r2(floorY + (9 + j) * rise), kind: 'tread' }); }
      I.lights.push([...C(aMid, (land + end) / 2), r2(floorY + 8 * rise + 2.6), r2(f.rot(0))]);
    }
    // Inner skin for this storey. Ground doors are cut; upper floors are closed.
    const skinStyle = b.style;
    for (let i = 0; i < inner.length; i++) {
      const a = inner[i], c = inner[(i + 1) % inner.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const gaps = s === 0 ? (b._doors ?? []).flatMap(d => d.segs.filter(sg => sg[0] === i).map(sg => [sg[1], sg[2]])) : [];
      let u = 0;
      const seg = (s0, s1, y0, y1, lintel) => { if (s1 - s0 < 0.08) return; I.walls.push({ a: lerp2(a, c, s0 / L), b: lerp2(a, c, s1 / L), y0, y1, t: 0, col: COL.skin, skin: skinStyle, u0: s0 - L / 2, lintel }); };
      for (const [g0, g1] of gaps) { seg(u, g0, floorY, ceilY); seg(g0, g1, floorY + 2.6, ceilY, true); u = g1; }
      seg(u, L, floorY, ceilY);
    }
    const use = (spec.floorUses ?? [])[s] ?? spec.use ?? 'class';
    const sub = { ...spec, use: use === 'mess' ? 'foodcourt' : use, uses: ROOM[use] ?? spec.uses, core: coreL, upper: s > 0, floor: s, dept: (spec.deptByFloor ?? [])[s] };
    I.skip = (u, v) => u > coreL.u0 && u < coreL.u1 && v > coreL.v0 && v < coreL.v1;
    I.core = coreL;
    I.ring = inner;
    const nodeS = s === 0 ? liveNode : () => -1;
    const edgeS = s === 0 ? liveEdge : () => {};
    const doorsS = s === 0 ? (b._doors ?? []) : [];
    const spot0 = I.spots.length;
    if (HALL.has(use)) hallLayout(I, sub, b, ring, floorY, ceilY, doorsS, nodeS, edgeS);
    else corridorLayout(I, sub, b, ring, floorY, ceilY, doorsS, nodeS, edgeS);
    I.skip = null; I.ring = null; I.core = null;
    // Every seated student is a live NPC; upper floors keep one in four so the crowd stays inside the frame budget.
    if (s > 0) I.spots.splice(spot0, I.spots.length - spot0, ...I.spots.slice(spot0).filter((sp, i) => sp.k === 'wc' || i % 4 === 0)); // washroom spots are gameplay, never thinned
  }
  if (spec.sign) doorSign(I, spec, b._doors ?? [], floorY0);
  const [cx, cz] = C((la0 + la1) / 2, (lb0 + lb1) / 2);
  I.lifts.push({ id: b.id, x: cx, z: cz, hw: 0.95, hd: 0.95, rot: r2(-f.ang), ys, door: [C(g0, lb0), C(g1, lb0)] });
}

export function makeInteriors(specs, buildings, pads) {
  const I = { floors: [], walls: [], furn: [], lights: [], fans: [], spots: [], nav: { nodes: [], edges: [] }, doorsOut: [], signs: [], lifts: [] };
  const node = (x, z) => { I.nav.nodes.push([r1(x), r1(z)]); return I.nav.nodes.length - 1; };
  const edge = (a, b, w = 2) => { if (a !== b) I.nav.edges.push([a, b, w]); };
  // A building with its own interior standing inside another's footprint (the
  // KIMS tower on the hospital podium) owns that ground: the outer spec must
  // not also furnish it. Unfiltered, both lobbies baked waiting-chair grids
  // over the same hall, perpendicular and interpenetrating (149 furniture
  // pairs within 0.35 m, crowd seated in both).
  const specRings = specs.map(s => buildings.find(x => x.id === s.building)?.pts);
  const exclusionsFor = (ring, self) => specRings.filter((r, i) => r && i !== self &&
    Math.abs(area(r)) < Math.abs(area(ring)) && inside(centroid(r), ring));
  for (const [si, spec] of specs.entries()) {
    const b = buildings.find(x => x.id === spec.building);
    if (!b) { console.warn(`interior: no building ${spec.building}`); continue; }
    const ring = b.pts; // oriented
    const exclude = exclusionsFor(ring, si);
    const mark = { furn: I.furn.length, lights: I.lights.length, fans: I.fans.length, spots: I.spots.length, walls: I.walls.length };
    const dropContained = () => {
      if (!exclude.length) return;
      const inEx = p => exclude.some(r => inside(p, r));
      for (const [k, xi] of [['furn', 1], ['lights', 0], ['fans', 0]]) {
        const kept = I[k].slice(mark[k]).filter(it => !inEx([it[xi], it[xi + 1]]));
        I[k].length = mark[k]; I[k].push(...kept);
      }
      const keptSpots = I.spots.slice(mark.spots).filter(s => !inEx([s.x, s.z]));
      I.spots.length = mark.spots; I.spots.push(...keptSpots);
      const keptWalls = I.walls.slice(mark.walls).filter(w =>
        !inEx([(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2]));
      I.walls.length = mark.walls; I.walls.push(...keptWalls);
      I._wg = null; // put()'s wall grid must not keep dropped walls
    };
    const plinth = b.plinth ?? PLINTH;
    const floorY = r2((b.padY ?? b.base + 0.3) + plinth), ceilY = r2(floorY + LEVEL - 0.12);
    b.open = r2(ceilY); b.doors = [];
    // Doors on the outline: [edge, u0, u1, top]
    const doors = [];
    for (const d of spec.doors) {
      let p, w;
      if (Array.isArray(d)) { p = [d[0], d[1]]; w = d[2]; }
      else {
        // {dir, f, w}: the edge whose outward normal best matches dir.
        const dirs = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }, dv = dirs[d.dir];
        let best = -2, bi = 0;
        for (let i = 0; i < ring.length; i++) { const a = ring[i], c = ring[(i + 1) % ring.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]); const dot = ((c[1] - a[1]) / L) * dv[0] + (-(c[0] - a[0]) / L) * dv[1]; if (dot * Math.min(1, L / 20) > best) { best = dot * Math.min(1, L / 20); bi = i; } }
        const a = ring[bi], c = ring[(bi + 1) % ring.length]; p = [a[0] + (c[0] - a[0]) * d.f, a[1] + (c[1] - a[1]) * d.f]; w = d.w;
      }
      let bi = 0, bd = Infinity;
      for (let i = 0; i < ring.length; i++) { const dd = segDist(p, ring[i], ring[(i + 1) % ring.length]); if (dd < bd) { bd = dd; bi = i; } }
      if (bd > 3) { console.warn(`interior ${spec.building}: door ${p} is ${bd.toFixed(1)} m off the outline`); continue; }
      const a = ring[bi], c = ring[(bi + 1) % ring.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const u = ((p[0] - a[0]) * (c[0] - a[0]) + (p[1] - a[1]) * (c[1] - a[1])) / L;
      // The opening is w metres of outline centred on the authored point. On a
      // curved facade the segments are ~2 m, so clamping to one edge clipped
      // the main lobby's 4.2 m front door to 1.5 m and its courtyard door to
      // 0.32 m; walk the outline both ways and cut every edge it crosses.
      const edgeLen = e => { const q = ring[e], r = ring[(e + 1) % ring.length]; return Math.hypot(r[0] - q[0], r[1] - q[1]); };
      const segs = [];
      if (u - w / 2 >= 0.3 && u + w / 2 <= L - 0.3) segs.push([bi, u - w / 2, u + w / 2]);
      else {
        let e = bi, end = u, rem = w / 2;
        while (rem > 1e-6) { const start = Math.max(0, end - rem); if (end - start > 0.02) segs.push([e, start, end]); rem -= end - start; if (start > 0) break; e = (e - 1 + ring.length) % ring.length; end = edgeLen(e); }
        e = bi; let start = u; rem = w / 2;
        while (rem > 1e-6) { const el = edgeLen(e), en = Math.min(el, start + rem); if (en - start > 0.02) segs.push([e, start, en]); rem -= en - start; if (en < el) break; e = (e + 1) % ring.length; start = 0; }
        segs.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
        for (let i = segs.length - 2; i >= 0; i--) if (segs[i][0] === segs[i + 1][0] && segs[i + 1][1] - segs[i][2] < 0.02) { segs[i][2] = segs[i + 1][2]; segs.splice(i + 1, 1); }
      }
      const nx = (c[1] - a[1]) / L, nz = -(c[0] - a[0]) / L; // outward
      const mid = [a[0] + ((c[0] - a[0]) * u) / L, a[1] + ((c[1] - a[1]) * u) / L];
      doors.push({ edge: bi, u0: segs.find(sg => sg[0] === bi)?.[1] ?? u, u1: segs.find(sg => sg[0] === bi)?.[2] ?? u, segs, mid, n: [nx, nz], w });
      // [edge, u0, u1, top, primary, logical width, centre u]: only the centre
      // segment builds the entrance steps/glass, at the door's full authored
      // width and centred on the authored point, not the segment midpoint.
      for (const sg of segs) b.doors.push([sg[0], r2(sg[1]), r2(sg[2]), r2(floorY + 2.6 - b.base), sg[0] === bi ? 1 : 0, r2(w), r2(u)]);
    }
    b._doors = doors;
    // Door thresholds: a step outside and nav nodes in/out.
    for (const d of doors) {
      const [mx, mz] = d.mid, [nx, nz] = d.n;
      const tx = -nz, tz = nx, hw = d.w / 2 + 0.4;
      I.floors.push({ pts: [[mx - tx * hw, mz - tz * hw], [mx + tx * hw, mz + tz * hw], [mx + tx * hw + nx * 1.3, mz + tz * hw + nz * 1.3], [mx - tx * hw + nx * 1.3, mz - tz * hw + nz * 1.3]].map(p => p.map(r2)), y: r2(floorY - plinth / 2), kind: 'step' });
      const nIn = node(mx - nx * 1.8, mz - nz * 1.8), nOut = node(mx + nx * 2.2, mz + nz * 2.2);
      edge(nIn, nOut, d.w);
      d.nIn = nIn; d.nOut = nOut; I.doorsOut.push(nOut);
    }
    if ((spec.storeys ?? 1) > 1) {
      // Rooms are laid out on the footprint's main rectangle, which overhangs a fanned or angled outline (Pixel
      // Park, the hostel hub): drop fittings that would hang outside the walls.
      const n0 = { furn: I.furn.length, lights: I.lights.length, fans: I.fans.length }, keep = insetRing(ring, 0.3);
      buildStack(I, spec, b, ring, floorY, node, edge, exclude);
      for (const k of ['furn', 'lights', 'fans']) {
        const xi = k === 'furn' ? 1 : 0, kept = I[k].slice(n0[k]).filter(it => inside([it[xi], it[xi + 1]], keep));
        I[k].length = n0[k]; I[k].push(...kept);
      }
      dropContained();
      continue;
    }
    // Floor + ceiling.
    const inner = insetRing(ring, 0.28);
    I.floors.push({ pts: inner, y: floorY, ceil: ceilY, kind: spec.use === 'auditorium' ? 'carpet' : 'tile' });
    // Inner skin of the exterior wall (with the same window rhythm as outside) and gaps at doors.
    const skinStyle = b.style;
    for (let i = 0; i < inner.length; i++) {
      const a = inner[i], c = inner[(i + 1) % inner.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const gaps = doors.flatMap(d => d.segs.filter(sg => sg[0] === i).map(sg => [sg[1], sg[2]])).sort((x, y) => x[0] - y[0]);
      let u = 0;
      const seg = (s0, s1, y0, y1, lintel) => { if (s1 - s0 < 0.05) return; I.walls.push({ a: lerp2(a, c, s0 / L), b: lerp2(a, c, s1 / L), y0, y1, t: 0, col: COL.skin, skin: skinStyle, u0: s0 - L / 2, lintel }); };
      for (const [g0, g1] of gaps) { seg(u, g0, floorY, ceilY + 0.1); seg(g0, g1, floorY + 2.6, ceilY + 0.1, true); u = g1; }
      seg(u, L, floorY, ceilY + 0.1);
    }
    // Layout.
    I.ring = inner;
    if (spec.layout === 'corridor') corridorLayout(I, spec, b, ring, floorY, ceilY, doors, node, edge);
    else hallLayout(I, spec, b, ring, floorY, ceilY, doors, node, edge);
    I.ring = null;
    if (spec.sign) doorSign(I, spec, doors, floorY);
    dropContained();
  }
  return I;
}
const lerp2 = (a, b, t) => [r2(a[0] + (b[0] - a[0]) * t), r2(a[1] + (b[1] - a[1]) * t)];

function wallLine(I, f, u0, v0, u1, v1, y0, y1, gaps = [], col = COL.wall, t = 0.18) {
  // Straight partition in local coords with door gaps [[s0, s1]] measured along the wall.
  const L = Math.hypot(u1 - u0, v1 - v0), A = f.w(u0, v0), B = f.w(u1, v1);
  let s = 0;
  const piece = (s0, s1, ya, yb) => {
    if (s1 - s0 <= 0.05) return;
    const P = lerp2(A, B, s0 / L), Q = lerp2(A, B, s1 / L);
    for (const [t0, t1] of I.ring ? clipSeg(P, Q, I.ring) : [[0, 1]]) if ((t1 - t0) * (s1 - s0) > 0.05) I.walls.push({ a: lerp2(P, Q, t0), b: lerp2(P, Q, t1), y0: ya, y1: yb, t, col });
  };
  // Partitions never run through the stair core or across its landing.
  let cut = null;
  if (I.core) {
    const c = I.core, du = u1 - u0, dv = v1 - v0;
    let ta = 0, tb = 1;
    for (const [p, q, lo, hi] of [[u0, du, c.u0, c.u1], [v0, dv, c.v0, c.v1]]) {
      if (Math.abs(q) < 1e-9) { if (p <= lo || p >= hi) { ta = 1; tb = 0; } continue; }
      let t0 = (lo - p) / q, t1 = (hi - p) / q; if (t0 > t1) [t0, t1] = [t1, t0];
      ta = Math.max(ta, t0); tb = Math.min(tb, t1);
    }
    if (tb > ta) cut = [ta * L, tb * L];
  }
  const span = (s0, s1, ya, yb) => {
    if (!cut || s1 <= cut[0] || s0 >= cut[1]) return piece(s0, s1, ya, yb);
    piece(s0, cut[0], ya, yb); piece(cut[1], s1, ya, yb);
  };
  for (const [g0, g1] of gaps.sort((p, q) => p[0] - q[0])) { span(s, g0, y0, y1); span(g0, g1, y0 + 2.4, y1); s = g1; }
  span(s, L, y0, y1);
}
/** Floor footprint (model x by z by height) per furniture type, mirroring src/world/interiors.js FURN.
 *  Wall-mounted/overhead pieces are absent: they are placed against a wall on purpose. */
const FURN_SIZE = { bench: [1.5, 1.0, 0.8], labdesk: [2.4, 1.55, 1.2], desk: [1.4, 1.65, 1.1], almirah: [1.0, 0.5, 1.95],
  sofa: [2.0, 0.85, 0.92], shelf: [2.0, 0.5, 2.1], rtable: [2.4, 2.1, 0.8], table: [1.9, 1.9, 0.85], ctable: [1.1, 1.1, 0.85],
  seat: [0.6, 0.55, 1.0], bed: [2.1, 0.95, 0.6], tt: [2.74, 1.53, 0.8], treadmill: [0.8, 1.9, 1.55], stall: [4.8, 1.4, 3.18],
  counter: [3.3, 0.85, 1.65], plant: [0.7, 0.7, 1.4], cooler: [0.6, 0.55, 1.82], bin: [0.4, 0.4, 0.6], carrom: [0.98, 2.1, 0.75],
  weights: [1.6, 0.5, 1.0], bench2: [1.4, 1.25, 1.3], net: [6.2, 0.05, 1.55], tdesk: [1.4, 1.35, 0.8],
  wcstall: [1.4, 1.6, 2.1], basin: [1.8, 0.55, 0.95] };
/** Incremental grid over I.walls so put() can test the walls built so far
 *  (skin, core, room dividers) without rescanning every wall per piece. */
const wallGrid = (I) => {
  if (!I._wg) { I._wg = new Map(); I._wgN = 0; }
  for (; I._wgN < I.walls.length; I._wgN++) {
    const wl = I.walls[I._wgN], L = Math.hypot(wl.b[0] - wl.a[0], wl.b[1] - wl.a[1]);
    const steps = Math.max(1, Math.ceil(L / 5)), seen = new Set();
    for (let s = 0; s <= steps; s++) {
      const cx = Math.floor((wl.a[0] + (wl.b[0] - wl.a[0]) * s / steps) / 10);
      const cz = Math.floor((wl.a[1] + (wl.b[1] - wl.a[1]) * s / steps) / 10);
      for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gz = cz - 1; gz <= cz + 1; gz++) {
        const k = gx + ',' + gz; if (seen.has(k)) continue; seen.add(k);
        if (!I._wg.has(k)) I._wg.set(k, []); I._wg.get(k).push(wl);
      }
    }
  }
  return I._wg;
};
/** Place a piece unless it falls in the stair core or too near the outline. Returns whether it was placed.
 *  The footprint corners must fit too, not just the centre: centre-only checks let reading tables,
 *  desks and stalls poke up to 0.68 m through angled outline and core walls (run 21 audit:
 *  55 EC + 100 RR pieces penetrated a wall by >0.15 m). Corners are shrunk 0.12 m so a piece
 *  standing flush against a wall still places. */
const put = (I, f, type, u, v, rotLocal, y, extra) => {
  if (I.skip?.(u, v)) return false;
  const [x, z] = f.w(u, v);
  if (I.ring && (!inside([x, z], I.ring) || polyDist([x, z], I.ring) < 0.55)) return false;
  const size = FURN_SIZE[type];
  if (size) {
    const hw = Math.max(0, size[0] / 2 - 0.12), hd = Math.max(0, size[1] / 2 - 0.12);
    const eu = hw * Math.abs(Math.cos(rotLocal)) + hd * Math.abs(Math.sin(rotLocal));
    const ev = hw * Math.abs(Math.sin(rotLocal)) + hd * Math.abs(Math.cos(rotLocal));
    const c = I.core;
    if (c && u + eu > c.u0 && u - eu < c.u1 && v + ev > c.v0 && v - ev < c.v1) return false;
    if (I.ring) for (const du of [-eu, eu]) for (const dv of [-ev, ev])
      if (!inside(f.w(u + du, v + dv), I.ring)) return false;
    // No wall built so far may cross the footprint: angled wings make
    // trapezoid rooms whose divider cuts the corner desk (KIMS staff rooms,
    // 0.46 m through the partition). The corridor wall is built after its
    // rooms, so this covers skin/core/dividers, not that one.
    const cs = Math.cos(rotLocal), sn = Math.sin(rotLocal);
    for (const wl of wallGrid(I).get(Math.floor(x / 10) + ',' + Math.floor(z / 10)) ?? []) {
      if (wl.y1 < y + 0.15 || wl.y0 > y + size[2] - 0.1) continue;
      const loc = (p) => { const [pu, pv] = f.l(p), du = pu - u, dv = pv - v; return [du * cs - dv * sn, du * sn + dv * cs]; };
      const A = loc(wl.a), B = loc(wl.b);
      for (let t = 0; t <= 1.001; t += 0.02) {
        const px = A[0] + (B[0] - A[0]) * t, pz = A[1] + (B[1] - A[1]) * t;
        if (Math.abs(px) < hw && Math.abs(pz) < hd && Math.min(hw - Math.abs(px), hd - Math.abs(pz)) > 0.03) return false;
      }
    }
  }
  I.furn.push([type, x, z, r2(f.rot(rotLocal)), y, ...(extra ? [extra] : [])]);
  return true;
};
/** put() for the few pieces authored in world coords (lobby counters, foyer arc). */
const putAt = (I, f, type, x, z, rotWorld, y) => put(I, f, type, ...f.l([x, z]), rotWorld + f.ang, y);
const floorIn = (I, fl) => { const pts = clipToRing(fl.pts, I.ring); if (pts) I.floors.push({ ...fl, pts }); };

/** Double-loaded corridor strips across the plate: one for a wing with a set corridor, several for a deep plate. */
function corridorStrips(spec, iv0, iv1) {
  if (spec.axis != null) return [{ v0: iv0, v1: iv1, vc: spec.axis === 'x' ? spec.corridorAt : -spec.corridorAt }];
  const depth = spec.depth ?? 9.5, n = Math.max(1, Math.round((iv1 - iv0) / (2 * depth + 3))), h = (iv1 - iv0) / n;
  return Array.from({ length: n }, (_, k) => ({ v0: iv0 + k * h, v1: iv0 + (k + 1) * h, vc: iv0 + (k + 0.5) * h }));
}

function corridorLayout(I, spec, b, ring, floorY, ceilY, doors, node, edge) {
  const f = frameFor(ring, spec.axis, spec.frame);
  const [u0, v0, u1, v1] = localBox(f, ring.map(p => p));
  const iu0 = u0 + 0.3, iu1 = u1 - 0.3, iv0 = v0 + 0.3, iv1 = v1 - 0.3, cw = 3;
  const strips = corridorStrips(spec, iv0, iv1);
  // Several strips are joined by a cross corridor through the middle bays.
  const xc = (iu0 + iu1) / 2, cross = strips.length > 1 ? [xc - cw / 2, xc + cw / 2] : null;
  const core = spec.core;
  const ld = doors.map(d => ({ ...d, l: f.l(d.mid) }));
  const uses = spec.uses ?? ['class'];
  let k = 0;
  // One washroom per corridor floor (run 45): the mid room of the first
  // strip's first side, or the first eligible room after that if the mid
  // room is the core/cross/passage. Every real floor has one; before this
  // the campus had none at all.
  let wcDone = false, wcMissed = false;
  const hubs = [];
  strips.forEach((st, si) => {
    const { vc } = st, ca = vc - cw / 2, cb = vc + cw / 2;
    const cn = [], cu = [];
    for (let u = iu0 + 1.5; u <= iu1 - 1.4; u += 4) {
      if (core && u > core.u0 - 0.5 && u < core.u1 + 0.5 && vc > core.v0 - 0.5 && vc < core.v1 + 0.5) continue;
      cn.push(node(...f.w(u, vc))); cu.push(u);
    }
    for (let j = 1; j < cn.length; j++) if (!(core && cu[j - 1] < core.u0 && cu[j] > core.u1)) edge(cn[j - 1], cn[j], cw);
    const nearestC = (u) => cn[Math.max(0, Math.min(cn.length - 1, Math.round((u - iu0 - 1.5) / 4)))];
    hubs.push(cn.length ? nearestC(xc) : -1);
    for (const d of ld) if (d.l[1] >= st.v0 - 1 && d.l[1] <= st.v1 + 1) edge(d.nIn, nearestC(d.l[0]), 2);
    for (const side of [-1, 1]) {
      const va = side < 0 ? st.v0 : cb, vb = side < 0 ? ca : st.v1;
      if (vb - va < 3) continue;
      const n = Math.max(1, Math.round((iu1 - iu0) / (spec.room || 9))), w = (iu1 - iu0) / n;
      const corridorWallV = side < 0 ? ca : cb;
      const gaps = [];
      let prevOpen = false;
      for (let r = 0; r < n; r++) {
        const ra = iu0 + r * w, rb = ra + w;
        // A door on this room's outer wall turns the room into a passage.
        const passage = ld.some(d => d.l[0] > ra - 0.2 && d.l[0] < rb + 0.2 && d.l[1] > va - 1 && d.l[1] < vb + 1 && (side < 0 ? d.l[1] < ca : d.l[1] > cb));
        // The bay holding the stair core is a stair lobby; bays on the cross corridor are part of it.
        const isCore = !!core && ra < core.u1 && rb > core.u0 && va < core.v1 && vb > core.v0;
        const isCross = !!cross && ra < cross[1] && rb > cross[0];
        const open = isCore || isCross;
        if (r > 0 && !(open && prevOpen)) wallLine(I, f, ra, va, ra, vb, floorY, ceilY + 0.1);
        prevOpen = open;
        if (open) { gaps.push([ra - iu0 + 0.15, rb - iu0 - 0.15]); continue; }
        if (passage) { gaps.push([ra - iu0, rb - iu0]); continue; }
        const doorU = side < 0 ? rb - 1.6 : ra + 1.6;
        gaps.push([doorU - iu0 - 0.6, doorU - iu0 + 0.6]);
        const isWc = !wcDone && (wcMissed || (si === 0 && side === -1 && r >= Math.floor(n / 2)));
        if (isWc) wcDone = true;
        // Curtains belong on the window wall: in a deep plate the inner strips'
        // far wall is the partition to the next strip, and every such classroom
        // baked red curtains on a solid internal wall (658 of 884 RR curtains
        // stood >1.2 m from the outline, worst 24 m, run 21).
        const farExterior = side < 0 ? st.v0 <= iv0 + 0.01 : st.v1 >= iv1 - 0.01;
        furnishRoom(I, f, isWc ? 'wc' : uses[k++ % uses.length], ra, va, rb, vb, floorY, ceilY, side, doorU, farExterior);
        if (isWc) { // sign over the door, on the corridor face
          const [sx, sz] = f.w(doorU, corridorWallV + (side < 0 ? 0.16 : -0.16));
          I.signs.push({ text: 'WASHROOM', sub: '', x: sx, z: sz, rot: r2(f.rot(side < 0 ? 0 : Math.PI)), w: 2.0, h: 0.5, y: r2(floorY + 2.72), wall: true });
        } else if (spec.roomNumbers) {
          // Floor-prefixed room number plate beside the door (official venues list 001-004 and
          // 505B, run 294). Rendered as instanced digit planes, not a canvas per room.
          const [sx, sz] = f.w(doorU + 0.85, corridorWallV + (side < 0 ? 0.14 : -0.14));
          const num = `${spec.floor ?? 0}${String(k).padStart(2, '0')}`;
          I.signs.push({ text: num, plate: true, x: r2(sx), z: r2(sz), rot: r2(f.rot(side < 0 ? 0 : Math.PI)), w: 0.62, h: 0.3, y: r2(floorY + 2.2), wall: true });
        }
        const dn = node(...f.w(doorU, corridorWallV));
        if (cn.length) edge(dn, nearestC(doorU), 1.2);
      }
      wallLine(I, f, iu0, corridorWallV, iu1, corridorWallV, floorY, ceilY + 0.1, gaps, COL.corridor);
      if (si === 0 && side === -1 && !wcDone) wcMissed = true;
    }
    // The back wall between this strip and the next, open where the cross corridor runs.
    if (si < strips.length - 1) {
      const n = Math.max(1, Math.round((iu1 - iu0) / (spec.room || 9))), w = (iu1 - iu0) / n;
      const open = [];
      for (let r = 0; r < n; r++) { const ra = iu0 + r * w, rb = ra + w; if (cross && ra < cross[1] && rb > cross[0]) open.push([ra - iu0 + 0.15, rb - iu0 - 0.15]); }
      wallLine(I, f, iu0, st.v1, iu1, st.v1, floorY, ceilY + 0.1, open, COL.wall);
    }
    for (let u = iu0 + 2; u < iu1 - 1; u += 4.5) I.lights.push([...f.w(u, vc), r2(ceilY - 0.05), r2(f.rot(Math.PI / 2))]);
    for (let u = iu0 + 6; u < iu1 - 3; u += 14) put(I, f, 'notice', u, ca + 0.12, 0, floorY);
    put(I, f, 'cooler', iu0 + 1.0, cb - 0.45, Math.PI, floorY);
    put(I, f, 'bin', iu1 - 1.0, ca + 0.4, 0, floorY);
  });
  for (let j = 1; j < hubs.length; j++) if (hubs[j - 1] >= 0 && hubs[j] >= 0) edge(hubs[j - 1], hubs[j], cw);
  if (spec.dept && strips.length) {
    const st = strips[0], [sx, sz] = f.w(xc, st.vc - cw / 2 + 0.14);
    I.signs.push({ text: spec.dept, sub: spec.floor === 0 ? 'GROUND FLOOR' : `FLOOR ${spec.floor}`, x: r2(sx), z: r2(sz), rot: r2(f.rot(0)), w: 2.6, h: 0.62, y: r2(floorY + 2.75), wall: true, small: true });
  }
}

function furnishRoom(I, f, use, u0, v0, u1, v1, floorY, ceilY, side, doorU, farExterior = true) {
  const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, W = u1 - u0, D = v1 - v0;
  const boardAtLow = doorU > cu; // board on the wall away from the door
  const bu = boardAtLow ? u0 : u1, dir = boardAtLow ? 1 : -1; // benches face the board: -dir
  const face = boardAtLow ? -Math.PI / 2 : Math.PI / 2; // local rotation so model +z looks toward the board
  I.lights.push([...f.w(cu - W * 0.22, cv), r2(ceilY - 0.05), r2(f.rot(0))], [...f.w(cu + W * 0.22, cv), r2(ceilY - 0.05), r2(f.rot(0))]);
  if (use === 'class' || use === 'seminar') {
    put(I, f, 'board', bu + dir * 0.1, cv, face + Math.PI, floorY);
    put(I, f, 'tdesk', bu + dir * 1.4, cv + D * 0.22, face + Math.PI, floorY);
    const tvV = Math.min(2.75, D / 2 - 0.85);
    if (tvV > 2.55) put(I, f, 'tv', bu + dir * 0.1, cv - tvV, face + Math.PI, floorY);
    const cols = D > 8 ? [-1.65, -3.35, 1.65, 3.35] : [-1.7, 1.7];
    for (let row = 0, u = bu + dir * 2.9; dir > 0 ? u < u1 - 0.7 : u > u0 + 0.7; u += dir * (use === 'seminar' ? 1.0 : 1.15), row++)
      for (const dv of cols) {
        if (Math.abs(dv) > D / 2 - 0.9) continue;
        if (!put(I, f, 'bench', u, cv + dv, face, floorY)) continue;
        // Students at some desks (three seats per bench).
        for (const s of [-0.5, 0, 0.5]) if ((hash(row * 97 + dv * 13 + s * 7 + u * 3) % 100) < 28) { const [x, z] = f.w(u - dir * 0.42, cv + dv + s); I.spots.push({ x, z, y: floorY, f: r2(f.rot(face)), k: 'sit' }); }
      }
    for (const du of [-W * 0.22, W * 0.22]) for (const dv of [-D * 0.22, D * 0.22]) I.fans.push([...f.w(cu + du, cv + dv), r2(ceilY - 0.35)]);
    // As in the campus classroom photo: red curtains along the window wall, a cassette AC in the middle of the
    // ceiling, and a framed portrait with the clock on the back wall.
    const far = side < 0 ? v0 : v1, inw = side < 0 ? 1 : -1;
    if (farExterior) for (let u = u0 + 1.4; u < u1 - 1.0; u += 2.6) put(I, f, 'curtain', u, far + inw * 0.6, side < 0 ? 0 : Math.PI, floorY);
    put(I, f, 'ac', cu, cv, 0, r2(ceilY - 0.27));
    put(I, f, 'backwall', boardAtLow ? u1 - 0.6 : u0 + 0.6, cv, face, floorY);
  } else if (use === 'lab') {
    put(I, f, 'board', bu + dir * 0.1, cv, face + Math.PI, floorY);
    // Two bench columns against the side walls. The old offset (0.55 of the
    // half-depth) put the 2.4 m-wide benches 1.98 m apart in a 6.2 m-deep
    // lab, interpenetrating by 0.42 m (158 overlapping pairs on EC, run 21);
    // a room too shallow for two columns gets one down the middle.
    const off = D / 2 - 1.35, cols = off >= 1.3 ? [-off, off] : [0];
    for (let u = bu + dir * 2.2; dir > 0 ? u < u1 - 1.2 : u > u0 + 1.2; u += dir * 1.9)
      for (const dv of cols) {
        if (put(I, f, 'labdesk', u, cv + dv, face, floorY) && (hash(u * 31 + dv * 7) % 100) < 35) { const [x, z] = f.w(u - dir * 0.7, cv + dv); I.spots.push({ x, z, y: floorY, f: r2(f.rot(face)), k: 'sit' }); }
      }
    // Fans offset along the room depth: at cu ± W*0.22, cv they sat exactly
    // under the pair of tube lights furnishRoom already placed there.
    for (const dv of [-D * 0.25, D * 0.25]) I.fans.push([...f.w(cu, cv + dv), r2(ceilY - 0.35)]);
  } else if (use === 'staff' || use === 'office') {
    for (const [du, dv] of [[-W * 0.25, -D * 0.2], [W * 0.25, -D * 0.2], [-W * 0.25, D * 0.2], [W * 0.25, D * 0.2]]) {
      if (put(I, f, 'desk', cu + du, cv + dv, face, floorY) && (hash(du * 11 + dv * 5) % 3) === 0) { const [x, z] = f.w(cu + du - dir * 0.6, cv + dv); I.spots.push({ x, z, y: floorY, f: r2(f.rot(face)), k: 'sit' }); }
    }
    put(I, f, 'almirah', u0 + 0.4, v0 + 0.6, Math.PI / 2, floorY); put(I, f, 'almirah', u0 + 0.4, v0 + 1.7, Math.PI / 2, floorY);
    put(I, f, 'sofa', cu, side < 0 ? v0 + 0.6 : v1 - 0.6, side < 0 ? 0 : Math.PI, floorY);
    put(I, f, 'plant', u1 - 0.6, side < 0 ? v0 + 0.6 : v1 - 0.6, 0, floorY);
    I.fans.push([...f.w(cu, cv), r2(ceilY - 0.35)]);
  } else if (use === 'dorm') {
    // Twin-sharing: a bed along each side wall, head to the window, a study desk and an almirah each.
    const far = side < 0 ? v0 : v1, near = side < 0 ? v1 : v0, inw = side < 0 ? 1 : -1;
    for (const u of [u0 + 0.75, u1 - 0.75]) {
      put(I, f, 'bed', u, far + inw * 1.25, side < 0 ? -Math.PI / 2 : Math.PI / 2, floorY, undefined);
      // Desk and almirah measured from opposite walls with a floor under the
      // gap: in the hostel's shallow end rooms the fixed offsets put their
      // centres 0.35 m apart, interpenetrating.
      put(I, f, 'desk', u === u0 + 0.75 ? u0 + 0.9 : u1 - 0.9, far + inw * Math.min(3.3, D - 1.6), u === u0 + 0.75 ? Math.PI / 2 : -Math.PI / 2, floorY);
      put(I, f, 'almirah', u === u0 + 0.75 ? u0 + 0.55 : u1 - 0.55, near - inw * 0.45, u === u0 + 0.75 ? Math.PI / 2 : -Math.PI / 2, floorY);
    }
    // No centre tube: the pair at cu ± W*0.22 is already there, and a third
    // at cu, cv passed straight over the fan motor (and crossed the pair
    // in narrow rooms). The fan keeps the centre.
    I.fans.push([...f.w(cu, cv), r2(ceilY - 0.35)]);
  } else if (use === 'games') {
    // One table-tennis table with playing room, carrom boards along the far wall.
    if (W > 5.5 && D > 6.5) {
      put(I, f, 'tt', cu, cv - side * 0.8, 0, floorY);
      for (const s of [-1, 1]) if (hash(cu * 7 + s) % 100 < 50) { const [x, z] = f.w(cu + s * 2.1, cv - side * 0.8); I.spots.push({ x, z, y: floorY, f: r2(f.rot(s < 0 ? Math.PI / 2 : -Math.PI / 2)), k: 'stand' }); }
    }
    const far = side < 0 ? v0 + 1.2 : v1 - 1.2;
    for (let u = u0 + 1.4; u < u1 - 1.2; u += 2.4) put(I, f, 'carrom', u, far, 0, floorY);
    // (tube pair already placed at cu ± W*0.22 above; a second pair at
    // ±W*0.25 baked twin tubes 0.27 m apart in every such room)
  } else if (use === 'gym') {
    const far = side < 0 ? v0 + 1.3 : v1 - 1.3, inw = side < 0 ? 1 : -1;
    for (let u = u0 + 1.0; u < u1 - 0.8; u += 1.3) put(I, f, 'treadmill', u, far, side < 0 ? Math.PI : 0, floorY);
    put(I, f, 'weights', cu, far + inw * 3.2, 0, floorY);
    put(I, f, 'bench2', cu - 2, far + inw * 4.8, Math.PI / 2, floorY);
    put(I, f, 'bench2', cu + 2, far + inw * 4.8, Math.PI / 2, floorY);
    I.fans.push([...f.w(cu, cv), r2(ceilY - 0.35)]);
  } else if (use === 'wc') {
    // Washroom: cubicles along the far wall, basins + mirrors flanking the
    // door on the corridor wall, and the gameplay spot in the middle.
    const far = side < 0 ? v0 : v1, near = side < 0 ? v1 : v0, inw = side < 0 ? 1 : -1;
    for (let u = u0 + 1.0; u < u1 - 0.6; u += 1.5)
      put(I, f, 'wcstall', u, far + inw * 0.85, side < 0 ? 0 : Math.PI, floorY);
    for (const du of [-2.2, 2.2]) {
      const bu = Math.max(u0 + 1.1, Math.min(u1 - 1.1, doorU + du));
      if (put(I, f, 'basin', bu, near - inw * 0.35, side < 0 ? Math.PI : 0, floorY))
        put(I, f, 'mirror', bu, near - inw * 0.08, side < 0 ? Math.PI : 0, floorY);
    }
    const [wx, wz] = f.w(cu, cv);
    // Carry the room rect (frame angle + half extents): a centre-radius test
    // leaked through the corridor wall wherever the room is shallow (27 of
    // 128 washrooms had their door inside the radius, run 46), and missed the
    // basins in deep rooms. Gameplay tests inside-the-rect instead.
    I.spots.push({ x: wx, z: wz, y: floorY, f: r2(f.rot(side < 0 ? Math.PI : 0)), k: 'wc', a: r2(f.ang), hw: r2(W / 2), hd: r2(D / 2) });
  } else if (use === 'ward') {
    // General ward: beds head to the outside wall, 2.4 m apart, a nurses' table by the door.
    const far = side < 0 ? v0 : v1, inw = side < 0 ? 1 : -1;
    for (let u = u0 + 1.4; u < u1 - 1.0; u += 2.4) put(I, f, 'bed', u, far + inw * 1.15, side < 0 ? -Math.PI / 2 : Math.PI / 2, floorY);
    put(I, f, 'desk', doorU, (v0 + v1) / 2 + inw * 1.2, side < 0 ? Math.PI : 0, floorY);
  }
}

function hallLayout(I, spec, b, ring, floorY, ceilY, doors, node, edge) {
  const f = frameFor(ring, spec.axis ?? (b.curved ? 'x' : undefined), spec.frame);
  const [u0, v0, u1, v1] = localBox(f, ring);
  const iu0 = u0 + 0.6, iu1 = u1 - 0.6, iv0 = v0 + 0.6, iv1 = v1 - 0.6, cu = (iu0 + iu1) / 2, cv = (iv0 + iv1) / 2;
  const inRing = (u, v, m = 1.2) => { const p = f.w(u, v); return inside(p, ring) && polyDist(p, ring) > m; };
  const hub = node(...f.w(cu, cv));
  const inCore = (u, v, m = 0.9) => { const c = spec.core; return !!c && u > c.u0 - m && u < c.u1 + m && v > c.v0 - m && v < c.v1 + m; };
  // Nav grid across the hall, not one centre hub: a single hub made door
  // links up to 82 m straight through the hospital podium's chairs and
  // counters (44 m through MRD), and walkers ground along whatever blocked
  // the line before skipping the leg. Grid nodes every ~13 m inside the
  // ring and clear of the core, linked to their neighbours; doors join the
  // nearest grid node.
  const grid = new Map();
  for (let u = iu0 + 6; u < iu1 - 2; u += 13) for (let v = iv0 + 6; v < iv1 - 2; v += 13) {
    if (!inRing(u, v, 1.5) || inCore(u, v, 1.5)) continue;
    grid.set(`${Math.round(u)},${Math.round(v)}`, { u, v, n: node(...f.w(u, v)) });
  }
  const gridPts = [...grid.values()];
  for (const g of gridPts) for (const h of gridPts)
    if (h.u > g.u && Math.abs(h.u - g.u) < 14 && Math.abs(h.v - g.v) < 1 && !inCore((g.u + h.u) / 2, g.v, 0.5)) edge(g.n, h.n, 3);
    else if (h.v > g.v && Math.abs(h.v - g.v) < 14 && Math.abs(h.u - g.u) < 1 && !inCore(g.u, (g.v + h.v) / 2, 0.5)) edge(g.n, h.n, 3);
  const nearestGrid = (x, z) => {
    let best = hub, bd = Infinity;
    for (const g of gridPts) { const p = f.w(g.u, g.v), dd = Math.hypot(p[0] - x, p[1] - z); if (dd < bd) { bd = dd; best = g.n; } }
    return best;
  };
  if (gridPts.length) edge(hub, nearestGrid(...f.w(cu, cv)), 3);
  if (!b.curved) for (const d of doors) edge(d.nIn, nearestGrid(d.mid[0], d.mid[1]), 2);
  // Ceiling fittings must not land in the stair/lift core: the hall grids
  // ignored it, so fans spun with blades through the core wall and tubes
  // hung inside the shaft (RR food court, BE cafe). Furniture via put()
  // already skips the core; direct lights/fans pushes did not.
  const lightsGrid = (step) => { for (let u = iu0 + step / 2; u < iu1; u += step) for (let v = iv0 + step / 2; v < iv1; v += step) if (inRing(u, v, 0.5) && !inCore(u, v)) I.lights.push([...f.w(u, v), r2(ceilY - 0.05), r2(f.rot(0))]); };
  if (spec.use === 'library') {
    // Shelves in the north half, reading tables in the south half, issue counter by the main door.
    const long = (iu1 - iu0) > (iv1 - iv0); // library long axis
    for (let u = iu0 + 2; u < iu1 - 1.5; u += 2.6) for (let v = iv0 + 2.5; v < iv1 - 2.5; v += 2.4) {
      const t = long ? (u - iu0) / (iu1 - iu0) : (v - iv0) / (iv1 - iv0);
      if (t < 0.55) put(I, f, 'shelf', u, v, 0, floorY);
    }
    for (let u = iu0 + 2; u < iu1 - 1.5; u += 3.6) for (let v = iv0 + 3; v < iv1 - 2.5; v += 4) {
      const t = long ? (u - iu0) / (iu1 - iu0) : (v - iv0) / (iv1 - iv0);
      if (t > 0.62 && put(I, f, 'rtable', u, v, 0, floorY)) { for (const s of [-0.7, 0, 0.7]) for (const side of [-1, 1]) if (hash(u * 7 + v * 13 + s * 5 + side) % 100 < 25) { const [x, z] = f.w(u + s, v + side * 0.75); I.spots.push({ x, z, y: floorY, f: r2(f.rot(side < 0 ? 0 : Math.PI)), k: 'sit' }); } }
    }
    const main = doors[0]; if (main) { const l = f.l(main.mid); put(I, f, 'counter', l[0] + Math.sign(cu - l[0]) * 3, l[1] + 3, Math.PI / 2, floorY); }
    lightsGrid(4);
  } else if (spec.use === 'lobby' && !b.curved) {
    // Hospital entrance hall: reception counter facing the main door, rows of waiting chairs, planters.
    const main = doors[0];
    let ru = cu, rv = cv;
    if (main) {
      const [mx, mz] = main.mid, [nx, nz] = main.n;
      [ru, rv] = f.l([mx - nx * 6, mz - nz * 6]);
      if (putAt(I, f, 'counter', mx - nx * 6, mz - nz * 6, Math.atan2(nx, nz), floorY))
        I.spots.push({ x: r2(mx - nx * 6.9), z: r2(mz - nz * 6.9), y: floorY, f: r2(Math.atan2(nx, nz)), k: 'stand' });
    } else put(I, f, 'counter', cu, cv, 0, floorY);
    // Waiting chairs cluster around reception, they do not carpet the whole
    // plate: unbounded, the hospital podium (190 m long) baked 6,498 chairs
    // and BE Block's lobby a similar sea (2026-12-21 placement tour).
    for (let u = iu0 + 3; u < iu1 - 3; u += 2.2) for (let v = iv0 + 3; v < iv1 - 3; v += 3.2) {
      const d = Math.hypot(u - ru, v - rv);
      if (d < 7 || d > 17) continue;
      let seated = false;
      for (const du of [-0.6, 0, 0.6]) { if (!put(I, f, 'seat', u + du, v, 0, floorY)) break; if (du === 0) seated = true; }
      // Spot only where the middle seat actually landed: unguarded spots
      // left students sitting in mid-air where put() rejected the chair.
      if (seated && hash(u * 13 + v * 7) % 100 < 22) { const [x, z] = f.w(u, v + 0.05); I.spots.push({ x, z, y: floorY, f: r2(f.rot(0)), k: 'sit' }); }
    }
    for (let u = iu0 + 1.4; u < iu1 - 1; u += 9) for (const v of [iv0 + 1.2, iv1 - 1.2])
      if (Math.hypot(u - ru, v - rv) < 26) put(I, f, 'plant', u, v, 0, floorY);
    lightsGrid(Math.max(5, Math.sqrt(Math.abs(area(ring)) / 220)));
    for (let u = iu0 + 5; u < iu1; u += 8) for (let v = iv0 + 5; v < iv1; v += 8)
      if (Math.hypot(u - ru, v - rv) < 26 && !inCore(u, v)) I.fans.push([...f.w(u, v), r2(ceilY - 0.4)]);
  } else if (spec.use === 'lobby') {
    // The curved foyer: reception desk facing the main door, sofas, planters, notice screens.
    const main = doors[0];
    if (main) {
      const [mx, mz] = main.mid, [nx, nz] = main.n;
      const rx = mx - nx * 5, rz = mz - nz * 5, rot = Math.atan2(nx, nz);
      if (putAt(I, f, 'counter', rx, rz, rot, floorY))
        I.spots.push({ x: r2(rx - nx * 0.9), z: r2(rz - nz * 0.9), y: floorY, f: r2(rot), k: 'stand' });
      I.signs.push({ text: 'PES UNIVERSITY', sub: 'SCHOOL OF ENGINEERING', x: r2(mx - nx * 9.6), z: r2(mz - nz * 9.6), rot: r2(rot), w: 5.5, h: 1.2, y: r2(floorY + 2.1), wall: true });
    }
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = (-80 + (i * 75) / (n - 1)) * Math.PI / 180, r = 29.2, x = 1 + Math.cos(a) * r, z = -3 + Math.sin(a) * r;
      putAt(I, f, i % 3 === 1 ? 'plant' : 'sofa', x, z, Math.atan2(Math.cos(a), Math.sin(a)) + Math.PI, floorY);
      const ln = node(1 + Math.cos(a) * 32, -3 + Math.sin(a) * 32); if (i) edge(ln - 1, ln, 4); else edge(hub, ln, 3);
      I.lights.push([r2(1 + Math.cos(a) * 32), r2(-3 + Math.sin(a) * 32), r2(ceilY - 0.05), r2(-a)]);
    }
    for (const d of doors) { let bi = 0, bd = Infinity; I.nav.nodes.forEach((p, k) => { if (k >= I.nav.nodes.length - 9) { const dd = Math.hypot(p[0] - d.mid[0], p[1] - d.mid[1]); if (dd < bd) { bd = dd; bi = k; } } }); edge(d.nIn, bi, 2); }
  } else if (spec.use === 'foodcourt') {
    // Stalls along the far wall, square tables with stools in a grid.
    const far = iv0 + 1.0;
    for (let u = iu0 + 3; u < iu1 - 3; u += 5.5) { if (put(I, f, 'stall', u, far, 0, floorY)) I.spots.push({ ...xz(f.w(u, far + 1.6)), y: floorY, f: r2(f.rot(Math.PI)), k: 'stand' }); }
    for (let u = iu0 + 3; u < iu1 - 2; u += 3.8) for (let v = iv0 + 6; v < iv1 - 2.5; v += 3.8) {
      if (!inRing(u, v, 1.5)) continue;
      if (!put(I, f, 'table', u, v, 0, floorY)) continue;
      for (const [du, dv, r] of [[0, -0.75, 0], [0, 0.75, Math.PI], [-0.75, 0, Math.PI / 2], [0.75, 0, -Math.PI / 2]]) if (hash(u * 17 + v * 3 + du * 11 + dv * 5) % 100 < 14) { const [x, z] = f.w(u + du, v + dv); I.spots.push({ x, z, y: floorY, f: r2(f.rot(r)), k: 'sit' }); }
    }
    lightsGrid(4.5);
    for (let u = iu0 + 4; u < iu1; u += 7) for (let v = iv0 + 4; v < iv1; v += 7) if (!inCore(u, v)) I.fans.push([...f.w(u, v), r2(ceilY - 0.4)]);
  } else if (spec.use === 'auditorium') {
    // Stage at the low-u end, seats in curved-ish rows facing it, aisles every 12 seats.
    const stageU = iu0 + 5;
    floorIn(I, { pts: [f.w(iu0, iv0 + 4), f.w(stageU, iv0 + 4), f.w(stageU, iv1 - 4), f.w(iu0, iv1 - 4)], y: r2(floorY + 1.0), kind: 'stage', edge: true });
    put(I, f, 'screen', iu0 + 0.3, cv, -Math.PI / 2 + Math.PI, floorY + 1.0, { w: Math.min(14, iv1 - iv0 - 12) });
    // The hall itself is ~30 x 28 m in front of the stage; the rest of the floor is foyer.
    let row = 0;
    const hv0 = Math.max(iv0 + 3, cv - 14), hv1 = Math.min(iv1 - 3, cv + 14), hu1 = Math.min(iu1 - 3, stageU + 32);
    wallLine(I, f, hu1 + 1.5, iv0, hu1 + 1.5, iv1, floorY, ceilY + 0.1, [[(iv1 - iv0) / 2 - 2, (iv1 - iv0) / 2 + 2], [3, 6], [iv1 - iv0 - 6, iv1 - iv0 - 3]]);
    for (let u = stageU + 4; u < hu1; u += 1.05, row++) {
      // Cap the rake under the 3.38 m ceiling: at rise 3 the back-row seat
      // backs (and seated heads) poked through the plate above (MRD EC
      // badminton floor, GJB RR roof). Rear rows level off instead.
      const rise = Math.min(1.8, row * 0.12);
      for (let v = hv0; v < hv1; v += 0.58) {
        if (Math.abs(v - cv) < 0.8 || Math.abs(v - cv - 9) < 0.6 || Math.abs(v - cv + 9) < 0.6) continue;
        const placed = put(I, f, 'seat', u, v, -Math.PI / 2, r2(floorY + rise));
        if (placed && hash(row * 1000 + Math.round(v * 10)) % 100 < 10) { const [x, z] = f.w(u + 0.05, v); I.spots.push({ x, z, y: r2(floorY + rise), f: r2(f.rot(-Math.PI / 2)), k: 'sit' }); }
      }
      // The rake plate must not span the stair core: seats skip it via put(),
      // but the plate itself roofed the MRD stairwell at 0.37 m headroom over
      // the lower flight (run 21). Split the row plate around the core.
      const core = spec.core;
      const vSpans = core && u + 0.53 > core.u0 && u - 0.52 < core.u1
        ? [[hv0 - 1, core.v0], [core.v1, hv1 + 1]].filter(([a, b]) => b - a > 0.1)
        : [[hv0 - 1, hv1 + 1]];
      for (const [va, vb] of vSpans)
        floorIn(I, { pts: [f.w(u - 0.52, va), f.w(u + 0.53, va), f.w(u + 0.53, vb), f.w(u - 0.52, vb)], y: r2(floorY + rise), kind: 'carpet', edge: rise > 0 });
    }
    for (let u = hu1 + 6; u < iu1 - 3; u += 9) for (let v = iv0 + 5; v < iv1 - 4; v += 9) { put(I, f, (u + v) % 2 ? 'sofa' : 'plant', u, v, Math.PI / 2, floorY); }
    lightsGrid(6);
  } else if (spec.use === 'shop') {
    for (let u = iu0 + 2.4; u < iu1 - 2; u += 5) if (inRing(u, iv0 + 1.4, 0.8)) put(I, f, 'stall', u, iv0 + 1.2, 0, floorY);
    for (let u = iu0 + 3; u < iu1 - 2; u += 3.2) for (let v = iv0 + 5; v < iv1 - 2; v += 3.4) if (inRing(u, v, 1.3)) put(I, f, 'shelf', u, v, 0, floorY);
    put(I, f, 'counter', cu, iv1 - 2.2, Math.PI, floorY);
    lightsGrid(5);
  } else if (spec.use === 'badminton') {
    // Indoor badminton: 13.4 x 6.1 m courts with 2 m run-off, nets across the middle.
    const c = I.core;
    let courts = 0;
    for (let u = iu0 + 2 + 6.7; u + 6.7 < iu1 - 2 && courts < 8; u += 13.4 + 4) for (let v = iv0 + 2 + 3.05; v + 3.05 < iv1 - 2 && courts < 8; v += 6.1 + 3) {
      const pts = [f.w(u - 6.7, v - 3.05), f.w(u + 6.7, v - 3.05), f.w(u + 6.7, v + 3.05), f.w(u - 6.7, v + 3.05)];
      if (!pts.every(p => inside(p, I.ring ?? ring) && polyDist(p, I.ring ?? ring) > 0.8)) continue;
      if (c && u - 8.7 < c.u1 && u + 8.7 > c.u0 && v - 5 < c.v1 && v + 5 > c.v0) continue;
      I.floors.push({ pts, y: r2(floorY + 0.01), kind: 'court' });
      put(I, f, 'net', u, v, Math.PI / 2, floorY);
      courts++;
    }
    lightsGrid(4);
  } else if (spec.use === 'study') {
    // Upper galleries of the foyer: reading tables along the outer windows.
    for (let u = iu0 + 2; u < iu1 - 2; u += 3.4) for (let v = iv0 + 2; v < iv1 - 2; v += 3.4) {
      if (!inRing(u, v, 2)) continue;
      if (put(I, f, 'rtable', u, v, 0, floorY) && hash(u * 9 + v * 4) % 100 < 30) { const [x, z] = f.w(u, v + 0.75); I.spots.push({ x, z, y: floorY, f: r2(f.rot(Math.PI)), k: 'sit' }); }
    }
    lightsGrid(4);
  }
}
const xz = ([x, z]) => ({ x, z });

// ---------------------------------------------------------------- outdoor features (theatre, plaza, pool, garden)
export function makeFeatures(c, pads, heightAt) {
  const F = { prims: [], floors: [], paint: [], water: [], walls: [], navLinks: [] };
  const coreY = pads.core ?? 0;
  const box = (x, y, z, w, h, d, col, rot = 0) => F.prims.push(['b', r2(x), r2(y), r2(z), r2(w), r2(h), r2(d), r2(rot), col]);
  const prism = (pts, y0, y1, col) => F.prims.push(['p', pts.map(p => p.map(r2)), r2(y0), r2(y1), col]);
  if (c.amphitheatre) {
    const a = c.amphitheatre, dr = (a.r1 - a.r0) / a.tiers;
    for (let k = 0; k < a.tiers; k++) {
      const pts = arcPoly({ c: a.c, r0: a.r0 + k * dr, r1: a.r1 + 0.01, a0: a.a0, a1: a.a1, seg: 22 });
      const y = coreY + (k + 1) * a.rise;
      prism(pts, coreY - 0.2, y, k % 2 ? '#bdb5a6' : '#c8c0b1');
      F.floors.push({ pts, y: r2(y), kind: 'step' });
    }
    F.paint.push({ kind: 'court', pts: ellipsePoly(a.c, a.r0 + 0.2, a.r0 + 0.2, 0, 28) });
  }
  if (c.stage) {
    const s = c.stage, y = coreY + s.h;
    prism(s.pts, coreY - 0.2, y, '#d8d0c0'); F.floors.push({ pts: s.pts, y: r2(y), kind: 'step' });
    const [x0, z0, x1, z1] = bboxOf(s.pts);
    if (s.canopy) {
      for (const [x, z] of [[x0 + 0.4, z0 + 0.4], [x1 - 0.4, z0 + 0.4], [x0 + 0.4, z1 - 0.4], [x1 - 0.4, z1 - 0.4]]) box(x, y, z, 0.35, s.canopy - s.h, 0.35, '#e6e1d8');
      box((x0 + x1) / 2, coreY + s.canopy, (z0 + z1) / 2, x1 - x0 + 2, 0.35, z1 - z0 + 2, '#f1ede6');
    }
    // Two steps up to the stage on its open side.
    box(x0 - 0.5, coreY, (z0 + z1) / 2, 1.0, s.h / 2, 6, '#cfc7b8');
    F.floors.push({ pts: [[x0 - 1, (z0 + z1) / 2 - 3], [x0, (z0 + z1) / 2 - 3], [x0, (z0 + z1) / 2 + 3], [x0 - 1, (z0 + z1) / 2 + 3]], y: r2(coreY + s.h / 2), kind: 'step' });
  }
  for (const p of c.paving ?? []) F.paint.push({ kind: p.kind, pts: p.star ? starPoly(p.star) : p.pts });
  if (c.bball) {
    // Basketball court: terracotta plot with painted lines (drawn by the ground texture), tiered concrete steps
    // along the west side, each tier walkable.
    const B = c.bball;
    F.paint.push({ kind: 'bball', pts: B.plot, court: { c: B.c, rot: B.rot, len: B.len, w: B.w } });
    const s = B.steps;
    if (s) {
      const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], L = Math.hypot(dx, dz);
      // Outward = away from the court centre.
      let nx = -dz / L, nz = dx / L;
      if ((s.a[0] - B.c[0]) * nx + (s.a[1] - B.c[1]) * nz < 0) { nx = -nx; nz = -nz; }
      const y0 = heightAt((s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2);
      for (let k = 0; k < s.tiers; k++) {
        const o0 = k * s.depth, o1 = s.tiers * s.depth + 0.4;
        const pts = [[s.a[0] + nx * o0, s.a[1] + nz * o0], [s.b[0] + nx * o0, s.b[1] + nz * o0], [s.b[0] + nx * o1, s.b[1] + nz * o1], [s.a[0] + nx * o1, s.a[1] + nz * o1]];
        const y = y0 + (k + 1) * s.rise;
        prism(pts, y0 - 0.2, y, k % 2 ? '#8f8a82' : '#9b968d');
        F.floors.push({ pts, y: r2(y), kind: 'step' });
      }
    }
  }
  if (c.pool) {
    const pts = c.pool.pts, [x0, z0, x1, z1] = bboxOf(pts), y = heightAt((x0 + x1) / 2, (z0 + z1) / 2);
    F.water.push({ pts, y: r2(y + 0.18) });
    // Coping: four low walls.
    for (const [ax, az, bx, bz] of pts.map((p, i) => [...p, ...pts[(i + 1) % pts.length]])) {
      const len = Math.hypot(bx - ax, bz - az); box((ax + bx) / 2, y - 0.2, (az + bz) / 2, len + 0.5, 0.65, 0.5, '#cfc8bb', Math.atan2(bx - ax, bz - az) + Math.PI / 2);
      F.walls.push([ax, az, bx, bz, y + 0.45, y - 0.2]);
    }
  }
  for (const fo of c.fountains ?? []) {
    // Round courtyard fountain: blue-tiled basin behind a low cream rim, a short jet column in the middle.
    const [fx, fz] = fo.c, y = heightAt(fx, fz), seg = 24, rim = ellipsePoly(fo.c, fo.r + 0.35, fo.r + 0.35, 0, seg), bowl = ellipsePoly(fo.c, fo.r, fo.r, 0, seg);
    for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; prism([rim[i], rim[j], bowl[j], bowl[i]], y - 0.2, y + 0.5, '#e4dccb'); }
    prism(bowl, y - 0.2, y + 0.05, '#1f5f9e');
    F.water.push({ pts: bowl, y: r2(y + 0.32) });
    F.prims.push(['c', r2(fx), r2(y), r2(fz), 0.3, 1.1, '#2a6db0', 10]);
    F.prims.push(['c', r2(fx), r2(y + 1.1), r2(fz), 0.55, 0.12, '#e4dccb', 12]);
    F.walls.push(...rim.map((q, i) => { const n = rim[(i + 1) % seg]; return [q[0], q[1], n[0], n[1], y + 0.5, y - 0.2]; }));
  }
  if (c.sunken) {
    // Elliptical garden: lawn in the middle, a ring of seating steps rising to a rim (amphitheatre-like).
    const s = c.sunken, y = heightAt(...s.c), seg = 32;
    for (let k = 1; k <= s.tiers; k++) {
      const fo = 1 + k * 0.12, fi = 1 + (k - 1) * 0.12;
      const outer = ellipsePoly(s.c, s.rx * fo, s.rz * fo, s.rot, seg), inner = ellipsePoly(s.c, s.rx * fi, s.rz * fi, s.rot, seg);
      // Each tier is a ring: drawn as segments, walkable as one ring polygon (outer, slit, inner reversed).
      for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; prism([outer[i], outer[j], inner[j], inner[i]], y - 0.2, y + k * s.drop, k % 2 ? '#c9c1b2' : '#d4ccbd'); }
      F.floors.push({ pts: [...outer, outer[0], inner[0], ...inner.slice().reverse()], y: r2(y + k * s.drop), kind: 'ring' });
    }
    prism(ellipsePoly(s.c, s.rx, s.rz, s.rot, seg), y - 0.2, y + 0.05, '#6e8c3c');
  }
  return F;
}

// ---------------------------------------------------------------- props
export function makeProps(c, world, heightAt, campusPts) {
  const P = { prims: [], walls: [], signs: [], lamps: [], tanks: [], trunks: [] };
  const box = (x, y, z, w, h, d, col, rot = 0) => P.prims.push(['b', r2(x), r2(y), r2(z), r2(w), r2(h), r2(d), r2(rot), col]);
  const cyl = (x, y, z, r, h, col, seg = 8) => P.prims.push(['c', r2(x), r2(y), r2(z), r2(r), r2(h), col, seg]);
  // Street lights along campus roads, alternating sides.
  const L = c.lights;
  for (const r of world.roads) {
    if (!r.campus || /footway|path|steps|track/.test(r.kind)) continue;
    let acc = L.every / 2, side = 1;
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i], seg = Math.hypot(bx - ax, bz - az);
      while (acc < seg) {
        const t = acc / seg, x = ax + (bx - ax) * t, z = az + (bz - az) * t, nx = (bz - az) / seg, nz = -(bx - ax) / seg;
        let px = x + nx * side * (r.w / 2 + L.offset), pz = z + nz * side * (r.w / 2 + L.offset);
        const clear = pushOffRoad(px, pz, world.roads, 0.6);
        if (clear) { px = clear[0]; pz = clear[1]; }
        if (inside([px, pz], campusPts) && !world.buildings.some(b => inside([px, pz], b.pts)) && !roadOverlap(px, pz, world.roads, 0.2)) {
          const y = heightAt(px, pz);
          P.lamps.push([r2(px), r2(y), r2(pz), r2(Math.atan2(-nx * side, -nz * side))]);
          P.trunks.push([r2(px), r2(pz), 0.15]);
        }
        acc += L.every; side = -side;
      }
      acc -= seg;
    }
  }
  // Benches. Nudge any that were authored on the asphalt onto the verge.
  for (const [x, z, rot] of c.benches ?? []) {
    const p = pushOffRoad(x, z, world.roads, 0.5) ?? [x, z];
    if (roadOverlap(p[0], p[1], world.roads, 0)) continue;
    P.prims.push(['bench', r2(p[0]), r2(heightAt(p[0], p[1])), r2(p[1]), r2(rot)]);
  }
  // Signs (texture drawn client-side). Freestanding boards are pushed off the
  // carriageway at bake time too (runtime clear() is the second line of defence):
  // PIXEL PARK / KIMS / gate boards were authored in service roads.
  for (const s of c.signs ?? []) {
    let { x, z } = s;
    if (!s.wall && !s.letters) {
      const off = pushOffRoad(x, z, world.roads, Math.min(2.2, (s.w ?? 3) / 2) + 0.35);
      if (off) [x, z] = off;
    }
    P.signs.push({ ...s, x: r2(x), z: r2(z), ground: r2(heightAt(x, z)) });
  }
  // Compound walls. Authored fences follow the built campus; the OSM estate line is only the fallback.
  const gateMid = (c.gates ?? []).map(g => [(g.a[0] + g.b[0]) / 2, (g.a[1] + g.b[1]) / 2, Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]) / 2 + 2]);
  const fences = c.fences?.length ? c.fences : [{ pts: campusPts }];
  for (const fence of fences) {
    const pts = fence.pts, gaps = [...gateMid, ...(fence.gaps ?? [])];
    const cutRoads = fence.roads !== false;
    for (let i = 0; i < pts.length; i++) {
      const j = (i + 1) % pts.length;
      if (j === 0 && fence.closed === false) break;
      const a = pts[i], b = pts[j], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 0.5) continue;
      const n = Math.max(1, Math.ceil(len / 6));
      for (let k = 0; k < n; k++) {
        const p = lerp2(a, b, (k + 0.5) / n);
        if (gaps.some(([gx, gz, gr]) => Math.hypot(p[0] - gx, p[1] - gz) < gr)) continue;
        // Sample the whole piece, not just its centre: a 6 m wall piece crossing a
        // road at a shallow angle used to slip through with its centre clear.
        const pieceClear = () => {
          for (let s = 0; s <= 6; s++) {
            const q = lerp2(a, b, (k + s / 6) / n);
            if (world.roads.some(r => !/footway|path/.test(r.kind) && r.pts.some((rp, qi) => qi && segDist(q, r.pts[qi - 1], rp) < r.w / 2 + 0.45))) return false;
          }
          return true;
        };
        if (cutRoads && !pieceClear()) continue;
        const y = heightAt(...p), sl = len / n, h = fence.h ?? 2.3;
        box(p[0], y - 0.3, p[1], sl + 0.05, h, 0.25, fence.color ?? '#d6cdbd', Math.atan2(b[0] - a[0], b[1] - a[1]) + Math.PI / 2);
        box(p[0], y + h - 0.3, p[1], sl + 0.1, 0.12, 0.34, fence.cap ?? '#b9ab98', Math.atan2(b[0] - a[0], b[1] - a[1]) + Math.PI / 2);
        const p0 = lerp2(a, b, k / n), p1 = lerp2(a, b, (k + 1) / n);
        P.walls.push([p0[0], p0[1], p1[0], p1[1], y + h - 0.3, y - 0.3]);
      }
    }
  }
  // Main gate pillars only. The security cabin is built in props.js (detailed,
  // clear()-placed on the verge); the old baked booth at gates[].booth sat dead
  // centre in the exit carriageway (-208,302, clearance -3.13 m) and was never
  // registered in any placement audit. No boom barrier either (user: purposeless).
  for (const g of c.gates ?? []) {
    for (const p of [g.a, g.b]) {
      const off = pushOffRoad(p[0], p[1], world.roads, 0.85) ?? p;
      const y = heightAt(...off);
      box(off[0], y - 0.2, off[1], 1.0, 3.4, 1.0, '#c4673f'); box(off[0], y + 3.2, off[1], 1.2, 0.25, 1.2, '#e4dccc');
      P.walls.push([off[0] - 0.5, off[1] - 0.5, off[0] + 0.5, off[1] + 0.5, y + 3, y]);
    }
  }
  // Canteen in the main block courtyard: a white tensile roof on steel columns over long tables and benches,
  // with a row of food counters along the side that faces the arc building (Google satellite z19 and the
  // PESU Canteen pin, Dec 2026).
  if (c.canteen) {
    const K = c.canteen, [A, B, C, D] = K.pts, y = heightAt(...centroid(K.pts)), H = K.h ?? 7;
    const at = (s, t) => [A[0] + (D[0] - A[0]) * s + (B[0] - A[0]) * t, A[1] + (D[1] - A[1]) * s + (B[1] - A[1]) * t];
    const lenU = Math.hypot(D[0] - A[0], D[1] - A[1]), lenV = Math.hypot(B[0] - A[0], B[1] - A[1]);
    const rotU = Math.atan2(D[0] - A[0], D[1] - A[1]) + Math.PI / 2; // box width along the long side
    const grow = (k) => { const [cx, cz] = centroid(K.pts); return K.pts.map(([x, z]) => [cx + (x - cx) * k, cz + (z - cz) * k]); };
    P.prims.push(['p', grow(1.06).map(p => p.map(r2)), r2(y + H), r2(y + H + 0.3), '#f4f2ee']);
    P.prims.push(['p', grow(0.55).map(p => p.map(r2)), r2(y + H + 0.3), r2(y + H + 1.1), '#e9e6df']);
    // Columns down both long sides.
    const nCol = Math.max(2, Math.round(lenU / 5.5));
    for (const t of [0.04, 0.96]) for (let i = 0; i <= nCol; i++) {
      const [x, z] = at(0.03 + 0.94 * i / nCol, t);
      cyl(x, y, z, 0.2, H, '#d9dcdf', 10); P.trunks.push([r2(x), r2(z), 0.25]);
    }
    // Food counters with a back wall and menu boards.
    const ct = 1 - 1.6 / lenV, bt = 1 - 0.5 / lenV;
    const [c0x, c0z] = at(0.06, ct), [c1x, c1z] = at(0.94, ct), [m0x, m0z] = at(0.5, ct), [w0x, w0z] = at(0.5, bt);
    box(m0x, y, m0z, lenU * 0.88, 1.05, 0.8, '#aeb4b8', rotU);
    box(m0x, y + 1.05, m0z, lenU * 0.88 + 0.1, 0.06, 0.95, '#e3dfd6', rotU);
    box(w0x, y, w0z, lenU * 0.9, 3.0, 0.3, '#c4673f', rotU);
    P.walls.push([c0x, c0z, c1x, c1z, y + 1.1, y]);
    const out = (() => { const [cx, cz] = centroid(K.pts), [mx, mz] = at(0.5, 0), dx = mx - cx, dz = mz - cz, L = Math.hypot(dx, dz); return [dx / L, dz / L]; })();
    const faceIn = Math.atan2(out[0], out[1]);
    (K.stalls ?? []).forEach((text, i, all) => {
      const [x, z] = at(0.1 + 0.8 * (i + 0.5) / all.length, bt - 0.25 / lenV);
      P.signs.push({ text, x: r2(x), z: r2(z), rot: r2(faceIn), w: Math.min(3.2, lenU * 0.8 / all.length - 0.3), h: 0.9, y: r2(y + 2.2), wall: true });
    });
    const [sx, sz] = at(0.5, 0);
    P.signs.push({ text: 'CANTEEN', sub: 'PES UNIVERSITY EC CAMPUS', x: r2(sx + out[0] * 0.5), z: r2(sz + out[1] * 0.5), rot: r2(faceIn), w: 7, h: 1.6, y: r2(y + H + 1.25), wall: true });
    // Long tables with a bench on each side, in rows between the columns and the counters.
    const rows = Math.max(1, Math.floor((ct - 0.18) * lenV / 2.6)), per = Math.max(1, Math.floor(lenU * 0.86 / 3.2));
    for (let r = 0; r < rows; r++) for (let i = 0; i < per; i++) {
      const [x, z] = at(0.07 + 0.86 * (i + 0.5) / per, 0.14 + (r + 0.5) * 2.6 / lenV);
      if ((c.canteenSkip ?? []).some(q => inside([x, z], q))) continue;
      box(x, y + 0.72, z, 2.4, 0.05, 0.8, '#d7d2c7', rotU);
      box(x, y, z, 2.0, 0.72, 0.08, '#6f747a', rotU);
      for (const sd of [-0.7, 0.7]) {
        const bx = x + Math.sin(rotU) * sd, bz = z + Math.cos(rotU) * sd;
        box(bx, y, bz, 2.4, 0.45, 0.3, '#8a8f95', rotU);
      }
    }
  }
  // Shops along a street: each named shop gets a rolling shutter, an awning and its board on the facade
  // that faces the nearest road; where no building stands within reach it gets a small one-room shop of its
  // own. Unnamed fronts fill the rest of the frontage on streets listed in shopStreets.
  {
    const SHOPCOL = ['#c0392b', '#1f6fb2', '#2e8b57', '#d68910', '#7d3c98', '#117a65', '#b03a2e', '#1a5276', '#af601a', '#6c3483'];
    const streetRoads = world.roads.filter(r => !/footway|path|steps|track/.test(r.kind));
    const nearestRoad = (x, z) => {
      let best = null;
      for (const r of streetRoads) for (let i = 1; i < r.pts.length; i++) {
        const a = r.pts[i - 1], b = r.pts[i], d = segDist([x, z], a, b);
        if (!best || d < best.d) best = { d, a, b, r };
      }
      return best;
    };
    const rayHit = (ox, oz, dx, dz, maxD) => {
      let t = Infinity;
      for (const bd of world.buildings) {
        const q = bd.pts;
        for (let k = 0; k < q.length; k++) {
          const a = q[k], b = q[(k + 1) % q.length], sx = b[0] - a[0], sz = b[1] - a[1], den = dx * sz - dz * sx;
          if (Math.abs(den) < 1e-9) continue;
          const tt = ((a[0] - ox) * sz - (a[1] - oz) * sx) / den, u = ((a[0] - ox) * dz - (a[1] - oz) * dx) / den;
          if (tt >= 0 && u >= 0 && u <= 1 && tt < t) t = tt;
        }
      }
      return t <= maxD ? t : null;
    };
    const used = [];
    const front = (x, z, name, sub, i, own) => {
      const nr = nearestRoad(x, z); if (!nr) return false;
      const { a, b, r } = nr, L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
      const t = Math.max(0, Math.min(L, (x - a[0]) * ux + (z - a[1]) * uz)), fx = a[0] + ux * t, fz = a[1] + uz * t;
      let nx = -uz, nz = ux; if ((x - fx) * nx + (z - fz) * nz < 0) { nx = -nx; nz = -nz; }
      const edge = r.w / 2 + 2.2, ox = fx + nx * edge, oz = fz + nz * edge;
      if (used.some(([ux2, uz2]) => Math.hypot(ux2 - ox, uz2 - oz) < 4.6)) return false;
      if (roadOverlap(ox, oz, world.roads, 0.6) || roadOverlap(ox + nx * 3, oz + nz * 3, world.roads, 0.2)) return false;
      const hit = rayHit(ox - nx * 1.5, oz - nz * 1.5, nx, nz, 12);
      let px, pz;
      if (hit !== null) { px = ox - nx * 1.5 + nx * (hit - 0.08); pz = oz - nz * 1.5 + nz * (hit - 0.08); }
      else if (own) {
        // A small shop of its own: 5 m frontage, 6 m deep, one storey with a parapet.
        px = ox + nx * 0.6; pz = oz + nz * 0.6;
        const g = heightAt(px, pz), cx = px + nx * 3, cz = pz + nz * 3, hw = 2.5, hd = 3;
        const pts = [[cx - ux * hw - nx * hd, cz - uz * hw - nz * hd], [cx + ux * hw - nx * hd, cz + uz * hw - nz * hd], [cx + ux * hw + nx * hd, cz + uz * hw + nz * hd], [cx - ux * hw + nx * hd, cz - uz * hw + nz * hd]].map(p => p.map(r2));
        P.prims.push(['p', pts, r2(g - 0.3), r2(g + 3.9), ['#e8dcc4', '#d9cbb0', '#efe6d2', '#d6d0c2'][i % 4]]);
        for (let k = 0; k < 4; k++) P.walls.push([...pts[k], ...pts[(k + 1) % 4], g + 3.9, g - 0.3]);
      } else return false;
      used.push([ox, oz]);
      const g = heightAt(px, pz), rot = Math.atan2(-nx, -nz), rw = Math.atan2(ux, uz) + Math.PI / 2, col = SHOPCOL[i % SHOPCOL.length];
      const at = d => [px - nx * d, pz - nz * d];
      let [sx, sz] = at(0.08); box(sx, g, sz, 3.6, 2.7, 0.12, '#8e9398', rw);            // shutter (rolled up half)
      [sx, sz] = at(0.1); box(sx, g + 2.05, sz, 3.6, 0.65, 0.22, '#6f7479', rw);          // shutter box
      [sx, sz] = at(0.75); box(sx, g + 2.75, sz, 4.2, 0.08, 1.4, col, rw);               // awning
      [sx, sz] = at(0.12);
      P.signs.push({ text: name, ...(sub ? { sub } : {}), x: r2(sx), z: r2(sz), rot: r2(rot), w: 4.2, h: 0.95, y: r2(g + 3.4), wall: true, small: true, bg: col, fg: i % 3 === 1 ? '#fff3c4' : '#ffffff' });
      return true;
    };
    (c.shops ?? []).forEach((s, i) => front(s.at[0], s.at[1], s.name, s.sub, i, true));
    let gi = 0;
    for (const st of c.shopStreets ?? []) {
      const [[ax, az], [bx, bz]] = st.seg, L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
      for (const side of [1, -1]) for (let d = 3; d < L - 3; d += st.every ?? 5.2) {
        const x = ax + ux * d - uz * side * 8, z = az + uz * d + ux * side * 8;
        const nm = st.names[gi % st.names.length];
        if (gi < (st.max ?? 24) && front(x, z, nm, null, gi + 3, false)) gi++;
      }
    }
  }
  // Cricket: floodlight masts, sightscreens, boundary rope is painted.
  for (let [x, z] of c.floodlights ?? []) { const off = pushOffRoad(x, z, world.roads, 1.5); if (off) [x, z] = off; const y = heightAt(x, z); cyl(x, y, z, 0.35, 30, '#9da2a6', 8); box(x, y + 30, z, 4.2, 2.6, 0.5, '#5c6064', Math.atan2((c.cricket?.c[0] ?? -20) - x, (c.cricket?.c[1] ?? 165) - z)); P.trunks.push([x, z, 0.45]); }
  for (const s of c.sightscreens ?? []) { const y = heightAt(...s.c); box(s.c[0], y, s.c[1], 12, 5, 0.25, '#f3f1ea', s.rot); for (const d of [-5.5, 5.5]) box(s.c[0] + Math.cos(s.rot) * d, y, s.c[1] - Math.sin(s.rot) * d, 0.2, 5, 0.6, '#9a9a9a', s.rot); }
  // Basketball hoops at both ends of the court: a cream lattice stand behind the baseline (as in the court photo),
  // an arm reaching over the line, a white board and an orange rim.
  for (const h of c.hoops ?? []) for (const e of [-1, 1]) {
    const ax = Math.sin(h.rot) * e, az = Math.cos(h.rot) * e; // unit vector from the centre towards this end
    const at = d => [h.c[0] + ax * d, h.c[1] + az * d];
    const [bx, bz] = at(h.len / 2 + 0.9), y = heightAt(bx, bz), stand = '#e2d6a8';
    for (const s of [-0.55, 0.55]) {
      const px = bx + Math.cos(h.rot) * s, pz = bz - Math.sin(h.rot) * s;
      box(px, y, pz, 0.12, 3.3, 0.12, stand, h.rot);
      for (let k = 0; k < 4; k++) box(px - ax * 0.35, y + 0.4 + k * 0.75, pz - az * 0.35, 0.06, 0.06, 0.8, stand, h.rot);
      box(px - ax * 0.7, y, pz - az * 0.7, 0.1, 0.25, 1.6, stand, h.rot);
    }
    box(bx - ax * 0.7, y + 3.2, bz - az * 0.7, 1.2, 0.14, 1.6, stand, h.rot);
    const [fx, fz] = at(h.len / 2 - 1.2);
    box(fx + ax * 0.05, y + 2.9, fz + az * 0.05, 1.8, 1.05, 0.05, '#f5f5f2', h.rot);
    box(fx, y + 3.08, fz, 0.59, 0.45, 0.06, '#d8521e', h.rot);
    cyl(fx - ax * 0.25, y + 3.05, fz - az * 0.25, 0.23, 0.03, '#d8521e', 10);
    P.trunks.push([bx, bz, 0.7]);
  }
  // Tall light masts beside the court with a ring of lamps on top.
  for (const [x, z] of c.bball?.masts ?? []) {
    const y = heightAt(x, z);
    box(x, y - 0.2, z, 0.9, 0.7, 0.9, '#c7c0b3'); cyl(x, y, z, 0.16, 12, '#8f959b', 8);
    box(x, y + 12, z, 1.5, 0.12, 0.5, '#6e7378');
    for (const s of [-0.5, 0, 0.5]) box(x + s, y + 11.7, z + 0.3, 0.38, 0.3, 0.12, '#dfe3e6');
    P.trunks.push([x, z, 0.3]);
  }
  // Rooftops: black water tanks on houses, stair/lift heads on campus blocks.
  for (const b of world.buildings) {
    if (b.parapet === false && !b.campus) continue;
    const [x0, z0, x1, z1] = bboxOf(b.pts), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, top = b.base + b.h - (b.parapet ? 1.1 : 0);
    if (!b.campus && b.levels <= 4 && (x1 - x0) * (z1 - z0) < 900 && inside([cx, cz], b.pts)) {
      const n = 1 + (hash(b.id.length * 31 + x0) % 2);
      for (let k = 0; k < n; k++) { const tx = cx + (k - (n - 1) / 2) * 1.6, tz = cz + 1.2; if (inside([tx, tz], b.pts)) { cyl(tx, top + 0.9, tz, 0.62, 1.25, '#1f1f1f', 10); box(tx, top, tz, 1.4, 0.9, 1.4, '#b8b2a6'); } }
    }
    if (b.campus && !b.src && (x1 - x0) > 15 && (z1 - z0) > 15 && b.levels > 2 && inside([cx + 3, cz + 3], b.pts) && !b.curved) box(cx + 3, top, cz + 3, 4.5, 3.0, 6, '#c9b9a6');
  }
  return P;
}

// ---------------------------------------------------------------- parked vehicles
export function makeVehicles(c, blockedAt) {
  const V = [];
  let seed = 99; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pick = kind => {
    const r = rnd();
    if (kind === 'bike') {
      if (r < 0.012) return 'panigale';
      if (r < 0.024) return 's1000rr';
      const pool = ['scooter', 'scooter', 'scooter', 'duke', 'duke', 'guerrilla', 'hunter', 'hunter', 'mt15', 'mt15', 'cycle', 'cycle', 'rs457'];
      return pool[(r * pool.length) | 0];
    }
    if (kind === 'car') return r < 0.4 ? 'hatch' : r < 0.64 ? 'sedan' : r < 0.86 ? 'suv' : r < 0.96 ? 'nascar' : 'hatch';
    return kind;
  };
  const add = (m, x, z, h) => { if (!blockedAt(x, z)) V.push({ m, x: r2(x), z: r2(z), h: r2(h) }); };
  for (const p of c.parking ?? []) {
    if (p.row) {
      const [[ax, az], [bx, bz]] = p.row, len = Math.hypot(bx - ax, bz - az), n = Math.floor(len / p.every);
      const along = Math.atan2(bx - ax, bz - az);
      for (let i = 0; i <= n; i++) {
        if (rnd() > p.fill) continue;
        const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        const h = p.parallel ? along + (rnd() < 0.5 ? 0 : Math.PI) : p.face + (rnd() - 0.5) * (p.kind === 'bike' ? 0.25 : 0.06) + (p.kind === 'car' && rnd() < 0.3 ? Math.PI : 0);
        add(pick(p.kind), x, z, h);
      }
    } else if (p.area) {
      // Rows along the polygon's longest edge with aisles between double rows.
      const pts = p.area; let best = 0, ang = 0;
      for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L > best) { best = L; ang = Math.atan2(b[1] - a[1], b[0] - a[0]); } }
      const cs = Math.cos(ang), sn = Math.sin(ang), [ox, oz] = centroid(pts);
      const loc = pts.map(([x, z]) => [(x - ox) * cs + (z - oz) * sn, -(x - ox) * sn + (z - oz) * cs]);
      const [u0, v0, u1, v1] = bboxOf(loc), depth = p.kind === 'car' ? 5 : 2;
      let k = 0;
      for (let v = v0 + depth / 2 + 0.5; v < v1 - depth / 2; v += depth + (k++ % 2 ? p.aisle : 0)) {
        for (let u = u0 + 1; u < u1 - 1; u += p.every) {
          if (rnd() > p.fill) continue;
          const x = ox + u * cs - v * sn, z = oz + u * sn + v * cs;
          if (!inside([x, z], pts) || polyDist([x, z], pts) < 1.5) continue;
          add(pick(p.kind), x, z, Math.atan2(-sn, cs) + Math.PI / 2 + (k % 2 ? 0 : Math.PI) + (rnd() - 0.5) * 0.08);
        }
      }
    }
  }
  for (const f of c.featured ?? []) V.push({ m: f.m, x: f.x, z: f.z, h: f.h, c: f.c });
  return V;
}

// ---------------------------------------------------------------- nav graph + crowd spots
export function makeNav(world, interior, campusPts) {
  const nodes = [...interior.nav.nodes], edges = [...interior.nav.edges];
  // A nav edge must not cut through a building or across water: door links
  // chose the nearest road node blind (the hospital door linked 82 m through
  // its own block, MRD's 44 m), and OSM road stubs through buildings became
  // walker routes. Walkers collide-clamp, so they ground along the wall and
  // then skipped the leg. Samples within 2.5 m of an end are exempt (door
  // thresholds, road nodes at a facade).
  const obstacles = [...(world.buildings ?? []), ...(world.areas ?? []).filter(a => a.kind === 'water' || a.kind === 'pool')]
    .map(o => ({ pts: o.pts, bb: bboxOf(o.pts) })).filter(o => o.bb[2] - o.bb[0] < 300 && o.bb[3] - o.bb[1] < 300);
  const segBlocked = (a, b) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 5.5) return false;
    const cand = obstacles.filter(o => Math.max(a[0], b[0]) >= o.bb[0] && Math.min(a[0], b[0]) <= o.bb[2]
      && Math.max(a[1], b[1]) >= o.bb[1] && Math.min(a[1], b[1]) <= o.bb[3]);
    if (!cand.length) return false;
    for (let s = 2.5; s <= L - 2.5; s += 2) {
      const p = [a[0] + (b[0] - a[0]) * s / L, a[1] + (b[1] - a[1]) * s / L];
      if (cand.some(o => p[0] >= o.bb[0] && p[0] <= o.bb[2] && p[1] >= o.bb[1] && p[1] <= o.bb[3] && inside(p, o.pts))) return true;
    }
    return false;
  };
  const key = new Map();
  const roadNode = (x, z) => {
    const k = `${Math.round(x / 2.5)},${Math.round(z / 2.5)}`;
    if (key.has(k)) return key.get(k);
    nodes.push([r1(x), r1(z)]); key.set(k, nodes.length - 1); return nodes.length - 1;
  };
  const near = p => polyDist(p, campusPts) < 60 || inside(p, campusPts);
  for (const r of world.roads) {
    if (/motorway|trunk/.test(r.kind)) continue;
    if (!r.pts.some(near)) continue;
    let prev = null;
    for (let i = 0; i < r.pts.length; i++) {
      const [x, z] = r.pts[i];
      if (i > 0) { // resample long segments
        const [px, pz] = r.pts[i - 1], L = Math.hypot(x - px, z - pz), n = Math.floor(L / 8);
        for (let k = 1; k <= n; k++) { const t = k / (n + 1), q = roadNode(px + (x - px) * t, pz + (z - pz) * t); if (prev !== null) edges.push([prev, q, r.w, segBlocked(nodes[prev], nodes[q]) ? 1 : 0]); prev = q; }
      }
      const q = roadNode(x, z); if (prev !== null && prev !== q) edges.push([prev, q, r.w, segBlocked(nodes[prev], nodes[q]) ? 1 : 0]); prev = q;
    }
  }
  // Link every outside door to the nearest road node it can actually reach:
  // the straight line must not pass through a building or water. The nearest
  // node stays as fallback so a door never disconnects its interior.
  const roadIdx = [...key.values()];
  for (const d of interior.doorsOut) {
    const [x, z] = nodes[d];
    const cand = roadIdx.map(k => [Math.hypot(nodes[k][0] - x, nodes[k][1] - z), k])
      .filter(([dd]) => dd < 70).sort((p, q) => p[0] - q[0]);
    if (!cand.length) continue;
    const pick = cand.find(([, k]) => !segBlocked(nodes[d], nodes[k]));
    edges.push([d, (pick ?? cand[0])[1], 3, pick ? 0 : 1]);
  }
  // No edge may cross a ground-floor interior wall segment either: hall
  // grid links crossed the KIMS tower skin inside the hospital podium, and
  // corridor/hub links crossed partitions. Wall segments already have door
  // gaps, so a proper crossing is a real wall. (y0 < 4.5: EC ground -0.14
  // and first floor 3.36 share the partition layout; RR ground is 3.2.)
  const gwalls = (interior.walls ?? []).filter(w => w.y0 < 4.5 && w.y1 - w.y0 > 2);
  const wgrid = new Map();
  gwalls.forEach((w, wi) => {
    for (let gx = Math.floor(Math.min(w.a[0], w.b[0]) / 10); gx <= Math.floor(Math.max(w.a[0], w.b[0]) / 10); gx++)
      for (let gz = Math.floor(Math.min(w.a[1], w.b[1]) / 10); gz <= Math.floor(Math.max(w.a[1], w.b[1]) / 10); gz++) {
        const k = `${gx},${gz}`; if (!wgrid.has(k)) wgrid.set(k, []); wgrid.get(k).push(wi);
      }
  });
  const crossesWall = (a, b) => {
    const seen = new Set();
    for (let gx = Math.floor(Math.min(a[0], b[0]) / 10); gx <= Math.floor(Math.max(a[0], b[0]) / 10); gx++)
      for (let gz = Math.floor(Math.min(a[1], b[1]) / 10); gz <= Math.floor(Math.max(a[1], b[1]) / 10); gz++)
        for (const wi of wgrid.get(`${gx},${gz}`) ?? []) {
          if (seen.has(wi)) continue; seen.add(wi);
          const w = gwalls[wi], r0 = b[0] - a[0], r1 = b[1] - a[1], s0 = w.b[0] - w.a[0], s1 = w.b[1] - w.a[1];
          const den = r0 * s1 - r1 * s0; if (Math.abs(den) < 1e-9) continue;
          const t = ((w.a[0] - a[0]) * s1 - (w.a[1] - a[1]) * s0) / den;
          const u = ((w.a[0] - a[0]) * r1 - (w.a[1] - a[1]) * r0) / den;
          if (t > 0.04 && t < 0.96 && u > 0.04 && u < 0.96) return true;
        }
    return false;
  };
  // Junction links (run 287): road chains only joined at a shared OSM
  // vertex landing in the same 2.5 m dedupe cell, so a chain crossing
  // or ending 1-3 m from another — the Hosur Road tertiary chain
  // crosses the authored campus road at (-64, 50) with nodes 1.3 m
  // apart in adjacent cells — stayed a separate component and the
  // largest-component filter below dropped it whole (367 nodes: the
  // Hosur service road and the campus service chains), while the
  // shipped pack, baked from older geometry, still walks them. Link
  // every node pair within 5 m; a link whose midpoint stands inside a
  // building or water is flagged bad, so the classification below
  // keeps it only when connectivity needs it, like a door link.
  {
    const LINK_R = 5, grid = new Map();
    nodes.forEach(([x, z], i) => {
      const k = `${Math.floor(x / LINK_R)},${Math.floor(z / LINK_R)}`;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(i);
    });
    const have = new Set(edges.map(([a, b]) => a < b ? `${a},${b}` : `${b},${a}`));
    nodes.forEach(([x, z], i) => {
      for (let gx = Math.floor(x / LINK_R) - 1; gx <= Math.floor(x / LINK_R) + 1; gx++)
        for (let gz = Math.floor(z / LINK_R) - 1; gz <= Math.floor(z / LINK_R) + 1; gz++)
          for (const j of grid.get(`${gx},${gz}`) ?? []) {
            if (j <= i || have.has(`${i},${j}`)) continue;
            const [qx, qz] = nodes[j];
            if (Math.hypot(qx - x, qz - z) > LINK_R) continue;
            const mx = (x + qx) / 2, mz = (z + qz) / 2;
            const inSolid = obstacles.some(o => mx >= o.bb[0] && mx <= o.bb[2]
              && mz >= o.bb[1] && mz <= o.bb[3] && inside([mx, mz], o.pts));
            edges.push([i, j, 2, inSolid ? 1 : 0]);
          }
    });
  }
  // An edge that cuts a wall/building is kept only when the graph needs it
  // to stay connected (a courtyard door whose every road link crosses a
  // wing, a corridor whose door link crosses a partition): clean edges
  // union first, then bad edges shortest-first join separate components.
  // Dropping them outright disconnected EC's interiors entirely (405 of
  // 1017 nodes survived the component filter).
  const badBuilding = (a, b) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 5.5) return false;
    const cand = obstacles.filter(o => Math.max(a[0], b[0]) >= o.bb[0] && Math.min(a[0], b[0]) <= o.bb[2]
      && Math.max(a[1], b[1]) >= o.bb[1] && Math.min(a[1], b[1]) <= o.bb[3]
      && !(inside(a, o.pts) && inside(b, o.pts)));
    for (let s = 2.5; s <= L - 2.5; s += 2) {
      const p = [a[0] + (b[0] - a[0]) * s / L, a[1] + (b[1] - a[1]) * s / L];
      if (cand.some(o => p[0] >= o.bb[0] && p[0] <= o.bb[2] && p[1] >= o.bb[1] && p[1] <= o.bb[3] && inside(p, o.pts))) return true;
    }
    return false;
  };
  const parent = nodes.map((_, i) => i);
  const find = i => parent[i] === i ? i : (parent[i] = find(parent[i]));
  const kept = [];
  const classified = edges.map(e => [e[0], e[1], e[2], e[3] ?? 0,
    (e[3] || crossesWall(nodes[e[0]], nodes[e[1]]) || badBuilding(nodes[e[0]], nodes[e[1]])) ? 1 : 0]);
  for (const e of classified) if (!e[4]) { kept.push(e); parent[find(e[0])] = find(e[1]); }
  const bad = classified.filter(e => e[4]).sort((p, q) =>
    Math.hypot(nodes[p[0]][0] - nodes[p[1]][0], nodes[p[0]][1] - nodes[p[1]][1])
    - Math.hypot(nodes[q[0]][0] - nodes[q[1]][0], nodes[q[0]][1] - nodes[q[1]][1]));
  let badKept = 0;
  for (const e of bad) if (find(e[0]) !== find(e[1])) { kept.push(e); parent[find(e[0])] = find(e[1]); badKept++; }
  console.warn(`nav: ${bad.length} wall/building-crossing edges, ${badKept} kept for connectivity`);
  edges.length = 0; edges.push(...kept);
  // Keep the largest connected component so walkers never get stranded.
  const adj = nodes.map(() => []); for (const [a, b] of edges) { adj[a].push(b); adj[b].push(a); }
  const comp = new Int32Array(nodes.length).fill(-1); let best = -1, bestN = 0, cid = 0;
  for (let s = 0; s < nodes.length; s++) {
    if (comp[s] >= 0) continue; const st = [s]; comp[s] = cid; let n = 0;
    while (st.length) { const u = st.pop(); n++; for (const v of adj[u]) if (comp[v] < 0) { comp[v] = cid; st.push(v); } }
    if (n > bestN) { bestN = n; best = cid; } cid++;
  }
  const remap = new Map(), outNodes = [];
  nodes.forEach((p, i) => { if (comp[i] === best) { remap.set(i, outNodes.length); outNodes.push(p); } });
  const outEdges = edges.filter(([a, b]) => remap.has(a) && remap.has(b)).map(([a, b, w]) => [remap.get(a), remap.get(b), r1(w ?? 3)]);
  return { nodes: outNodes, edges: outEdges };
}

export function makeSpots(c, interior, heightAt, coreY = 0) {
  const spots = [...interior.spots];
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const g of c.crowds ?? []) {
    // Small chatting circles: 3-5 people facing a shared centre.
    let left = g.n;
    while (left > 0) {
      const k = Math.min(left, 3 + ((rnd() * 3) | 0)); left -= k;
      const a = rnd() * 6.28, d = rnd() * g.r, cx = g.c[0] + Math.cos(a) * d, cz = g.c[1] + Math.sin(a) * d;
      for (let i = 0; i < k; i++) { const b = (i / k) * 6.28 + rnd() * 0.4, x = cx + Math.cos(b) * 0.7, z = cz + Math.sin(b) * 0.7; spots.push({ x: r2(x), z: r2(z), y: r2(heightAt(x, z)), f: r2(Math.atan2(cx - x, cz - z)), k: 'stand' }); }
    }
  }
  // Students sitting on the open-air theatre steps.
  if (c.amphitheatre) {
    const a = c.amphitheatre, dr = (a.r1 - a.r0) / a.tiers;
    for (let k = 0; k < a.tiers; k++) for (let ang = a.a0 + 6; ang < a.a1 - 6; ang += 7) {
      if (rnd() > 0.22) continue;
      const r = a.r0 + (k + 0.6) * dr, t = (ang * Math.PI) / 180, x = a.c[0] + Math.cos(t) * r, z = a.c[1] + Math.sin(t) * r;
      spots.push({ x: r2(x), z: r2(z), y: r2(coreY + (k + 1) * a.rise), f: r2(Math.atan2(a.c[0] - x, a.c[1] - z)), k: 'sit' });
    }
  }
  return spots;
}
