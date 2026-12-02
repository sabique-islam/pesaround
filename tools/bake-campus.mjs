// Campus layer of the bake: grading pads, terraced buildings, walkable interiors, open-air theatre, plaza, pool,
// props, parked vehicles, the NPC path graph and crowd spots. Everything here is data for the client; geometry is
// described as simple primitives (boxes, prisms, cylinders) that the client batches into a few meshes.
import { r1, r2, hash, area, inside, segDist, polyDist, bboxOf, centroid, arcPoly, starPoly, ellipsePoly, orient, insetRing } from './geo.mjs';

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
    const y = n ? sum / n : heightAt(...(g.circle ?? centroid(g.pts)));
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
function frameFor(pts, axis) {
  if (axis === 'x') return new Frame([0, 0], 0);
  if (axis === 'z') return new Frame([0, 0], Math.PI / 2);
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
  const roofY = ground + PLINTH + b.levels * LEVEL;
  return [{
    id: b.id, name: b.name, group: b.group, pts: orient(b.pts.map(p => [r2(p[0]), r2(p[1])])),
    levels: b.levels, base: r2(base), h: r1(roofY - base + 1.1), yOff: r2(PLINTH + 0.3),
    parapet: b.roof !== 'hip', style: b.style, solar: !!b.solar, campus: true, curved: !!b.arc, roofShape: b.roof,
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
      const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
      let t = ((x - a[0]) * dx + (z - a[1]) * dz) / l2;
      t = Math.max(0, Math.min(1, t));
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
const HALL = new Set(['library', 'foodcourt', 'auditorium', 'lobby', 'shop', 'mess', 'games']);
const ROOM = { class: ['class', 'class', 'lab', 'class'], lab: ['lab', 'lab', 'class'], office: ['office', 'staff', 'office'], dorm: ['dorm'], shop: ['shop'], mess: ['mess'], games: ['office'] };

/** Stairs (16 risers, each under the player's step) and a lift shaft, one plate per storey. */
function buildStack(I, spec, b, ring, floorY0, node, edge) {
  const storeys = Math.max(2, Math.min(spec.storeys, b.levels || spec.storeys));
  const f = frameFor(ring, spec.axis ?? (b.curved ? 'x' : undefined));
  const [u0, v0, u1, v1] = localBox(f, ring);
  let [wu, wv] = spec.well ? f.l(spec.well) : [(u0 + u1) / 2, v0 + 4];
  const sw = 1.6, sl = 6.2, lw = 2.3;
  wu = Math.min(Math.max(wu, u0 + 1.2), u1 - sw - lw - 1.2);
  wv = Math.min(Math.max(wv, v0 + 1.2), v1 - sl - 1.2);
  const core = { u0: wu, v0: wv, u1: wu + sw + lw + 0.4, v1: wv + sl };
  const stair = { u0: wu, u1: wu + sw, v0: wv, v1: wv + sl };
  const lift = { u0: wu + sw + 0.35, u1: wu + sw + 0.35 + lw, v0: wv + 0.3, v1: wv + 0.3 + lw };
  const mid = f.w((stair.u0 + stair.u1) / 2, (stair.v0 + stair.v1) / 2);
  if (!inside(mid, ring)) console.warn(`stair ${b.id} sits outside the footprint`);
  const liveNode = node, liveEdge = edge;
  const top = r2(floorY0 + storeys * LEVEL - 0.12);
  b.open = top;
  // Shaft walls for the whole height, with a door facing into the floor.
  const side = (uA, vA, uB, vB, y0, y1) => I.walls.push({ a: f.w(uA, vA), b: f.w(uB, vB), y0, y1, t: 0.16, col: COL.wall });
  side(lift.u1, lift.v0, lift.u1, lift.v1, floorY0, top);
  side(lift.u0, lift.v1, lift.u1, lift.v1, floorY0, top);
  side(lift.u0, lift.v0, lift.u0, lift.v1, floorY0, top);
  const gap0 = (lift.v0 + lift.v1) / 2 - 0.55, gap1 = gap0 + 1.1;
  const ys = [];
  for (let s = 0; s < storeys; s++) {
    const floorY = r2(floorY0 + s * LEVEL), ceilY = r2(floorY + LEVEL - 0.12);
    ys.push(floorY);
    // Door side of the shaft: jambs and a lintel on this storey.
    side(lift.u0, lift.v0, lift.u0, gap0, floorY, ceilY);
    side(lift.u0, gap1, lift.u0, lift.v1, floorY, ceilY);
    side(lift.u0, gap0, lift.u0, gap1, floorY + 2.2, ceilY);
    // Plates, with a rectangular hole for the shaft and (below the top) the flight.
    // Cells are cut around the hole so the landing sits against the last tread.
    const holes = [[lift.u0, lift.v0, lift.u1, lift.v1]];
    if (s < storeys - 1) holes.push([stair.u0, stair.v0, stair.u1, stair.v1]);
    const cut = (rect, hole) => {
      const [u, v, uu, vv] = rect, [hu, hv, huu, hvv] = hole;
      const iu0 = Math.max(u, hu), iu1 = Math.min(uu, huu), iv0 = Math.max(v, hv), iv1 = Math.min(vv, hvv);
      if (iu1 - iu0 < 0.02 || iv1 - iv0 < 0.02) return [rect];
      const out = [];
      if (iu0 - u > 0.12) out.push([u, v, iu0, vv]);
      if (uu - iu1 > 0.12) out.push([iu1, v, uu, vv]);
      if (iv0 - v > 0.12) out.push([iu0, v, iu1, iv0]);
      if (vv - iv1 > 0.12) out.push([iu0, iv1, iu1, vv]);
      return out;
    };
    const cell = 6;
    for (let u = u0; u < u1 - 0.3; u += cell) for (let v = v0; v < v1 - 0.3; v += cell) {
      const uu = Math.min(u + cell, u1), vv = Math.min(v + cell, v1);
      let rects = [[u, v, uu, vv]];
      for (const h of holes) { const next = []; for (const r of rects) next.push(...cut(r, h)); rects = next; }
      for (const [a, b, c, d] of rects) {
        const p = f.w((a + c) / 2, (b + d) / 2);
        if (!inside(p, ring) || polyDist(p, ring) < 0.45) continue;
        I.floors.push({ pts: [f.w(a, b), f.w(c, b), f.w(c, d), f.w(a, d)], y: floorY, kind: 'tile' });
      }
    }
    if (s < storeys - 1) {
      const n = 16, rise = LEVEL / n, run = sl / n;
      for (let i = 0; i < n; i++) {
        const v = stair.v0 + i * run, y = r2(floorY + (i + 1) * rise);
        I.floors.push({ pts: [f.w(stair.u0, v), f.w(stair.u1, v), f.w(stair.u1, v + run + 0.06), f.w(stair.u0, v + run + 0.06)], y, kind: 'tread' });
      }
    }
    // Inner skin for this storey. Ground doors are cut; upper floors are closed.
    const skinStyle = b.style;
    const inner = insetRing(ring, 0.28);
    for (let i = 0; i < inner.length; i++) {
      const a = inner[i], c = inner[(i + 1) % inner.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const gaps = s === 0 ? (b._doors ?? []).filter(d => d.edge === i).map(d => [d.u0, d.u1]) : [];
      let u = 0;
      const seg = (s0, s1, y0, y1, lintel) => { if (s1 - s0 < 0.08) return; I.walls.push({ a: lerp2(a, c, s0 / L), b: lerp2(a, c, s1 / L), y0, y1, t: 0, col: COL.skin, skin: skinStyle, u0: s0 - L / 2, lintel }); };
      for (const [g0, g1] of gaps) { seg(u, g0, floorY, ceilY); seg(g0, g1, floorY + 2.6, ceilY, true); u = g1; }
      seg(u, L, floorY, ceilY);
    }
    const use = (spec.floorUses ?? [])[s] ?? spec.use ?? 'class';
    const bare = spec.bareFrom != null && s >= spec.bareFrom;
    if (bare) {
      for (let u = u0 + 4; u < u1; u += 8) for (let v = v0 + 4; v < v1; v += 8) if (inside(f.w(u, v), ring)) I.lights.push([...f.w(u, v), r2(ceilY - 0.05), 0]);
      continue;
    }
    const sub = { ...spec, use: use === 'mess' ? 'foodcourt' : use, uses: ROOM[use] ?? spec.uses, core, sparse: s > 0 && !HALL.has(use) };
    I.skip = (u, v) => u > core.u0 - 0.3 && u < core.u1 + 0.3 && v > core.v0 - 0.3 && v < core.v1 + 0.3;
    I.sparse = sub.sparse;
    const nodeS = s === 0 ? liveNode : () => -1;
    const edgeS = s === 0 ? liveEdge : () => {};
    if (HALL.has(use) || use === 'mess') hallLayout(I, sub, b, ring, floorY, ceilY, s === 0 ? (b._doors ?? []) : [], nodeS, edgeS);
    else corridorLayout(I, sub, b, ring, floorY, ceilY, s === 0 ? (b._doors ?? []) : [], nodeS, edgeS);
    I.skip = null; I.sparse = false;
    if (s === 0 && spec.sign) {
      const [x, z] = f.w(wu - 1.2, wv + 1);
      I.signs.push({ text: spec.sign.text, sub: spec.sign.sub ?? '', x, z, rot: r2(f.rot(0)), w: 3.2, h: 0.9, y: r2(floorY + 1.7), wall: true });
    }
  }
  // Pit, so the shaft is never a hole through to the earth.
  I.floors.push({ pts: [f.w(lift.u0, lift.v0), f.w(lift.u1, lift.v0), f.w(lift.u1, lift.v1), f.w(lift.u0, lift.v1)], y: floorY0, kind: 'tile' });
  const [cx, cz] = f.w((lift.u0 + lift.u1) / 2, (lift.v0 + lift.v1) / 2);
  I.lifts.push({
    id: b.id, x: cx, z: cz, hw: 0.85, hd: 0.85, ys,
    door: [f.w(lift.u0, gap0), f.w(lift.u0, gap1)],
  });
}

export function makeInteriors(specs, buildings, pads) {
  const I = { floors: [], walls: [], furn: [], lights: [], fans: [], spots: [], nav: { nodes: [], edges: [] }, doorsOut: [], signs: [], lifts: [] };
  const node = (x, z) => { I.nav.nodes.push([r1(x), r1(z)]); return I.nav.nodes.length - 1; };
  const edge = (a, b, w = 2) => { if (a !== b) I.nav.edges.push([a, b, w]); };
  for (const spec of specs) {
    const b = buildings.find(x => x.id === spec.building);
    if (!b) { console.warn(`interior: no building ${spec.building}`); continue; }
    const ring = b.pts; // oriented
    const floorY = r2((b.padY ?? b.base + 0.3) + PLINTH), ceilY = r2(floorY + LEVEL - 0.12);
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
      const u0 = Math.max(0.3, u - w / 2), u1 = Math.min(L - 0.3, u + w / 2);
      const nx = (c[1] - a[1]) / L, nz = -(c[0] - a[0]) / L; // outward
      const mid = [a[0] + ((c[0] - a[0]) * (u0 + u1)) / 2 / L, a[1] + ((c[1] - a[1]) * (u0 + u1)) / 2 / L];
      doors.push({ edge: bi, u0, u1, mid, n: [nx, nz], w: u1 - u0 });
      b.doors.push([bi, r2(u0), r2(u1), r2(floorY + 2.6 - b.base)]);
    }
    b._doors = doors;
    // Door thresholds: a step outside and nav nodes in/out.
    for (const d of doors) {
      const [mx, mz] = d.mid, [nx, nz] = d.n;
      const tx = -nz, tz = nx, hw = d.w / 2 + 0.4;
      I.floors.push({ pts: [[mx - tx * hw, mz - tz * hw], [mx + tx * hw, mz + tz * hw], [mx + tx * hw + nx * 1.3, mz + tz * hw + nz * 1.3], [mx - tx * hw + nx * 1.3, mz - tz * hw + nz * 1.3]].map(p => p.map(r2)), y: r2(floorY - PLINTH / 2), kind: 'step' });
      const nIn = node(mx - nx * 1.8, mz - nz * 1.8), nOut = node(mx + nx * 2.2, mz + nz * 2.2);
      edge(nIn, nOut, d.w);
      d.nIn = nIn; d.nOut = nOut; I.doorsOut.push(nOut);
    }
    if ((spec.storeys ?? 1) > 1) { buildStack(I, spec, b, ring, floorY, node, edge); continue; }
    // Floor + ceiling.
    const inner = insetRing(ring, 0.28);
    I.floors.push({ pts: inner, y: floorY, ceil: ceilY, kind: spec.use === 'auditorium' ? 'carpet' : 'tile' });
    // Inner skin of the exterior wall (with the same window rhythm as outside) and gaps at doors.
    const skinStyle = b.style;
    for (let i = 0; i < inner.length; i++) {
      const a = inner[i], c = inner[(i + 1) % inner.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const gaps = doors.filter(d => d.edge === i).map(d => [d.u0, d.u1]).sort((x, y) => x[0] - y[0]);
      let u = 0;
      const seg = (s0, s1, y0, y1, lintel) => { if (s1 - s0 < 0.05) return; I.walls.push({ a: lerp2(a, c, s0 / L), b: lerp2(a, c, s1 / L), y0, y1, t: 0, col: COL.skin, skin: skinStyle, u0: s0 - L / 2, lintel }); };
      for (const [g0, g1] of gaps) { seg(u, g0, floorY, ceilY + 0.1); seg(g0, g1, floorY + 2.6, ceilY + 0.1, true); u = g1; }
      seg(u, L, floorY, ceilY + 0.1);
    }
    // Layout.
    if (spec.layout === 'corridor') corridorLayout(I, spec, b, ring, floorY, ceilY, doors, node, edge);
    else hallLayout(I, spec, b, ring, floorY, ceilY, doors, node, edge);
    if (spec.sign) {
      const c = centroid(ring);
      I.signs.push({ text: spec.sign.text, sub: spec.sign.sub ?? '', x: r2(c[0]), z: r2(c[1]), rot: 0, w: 3.4, h: 0.9, y: r2(floorY + 1.7), wall: true });
    }
  }
  return I;
}
const lerp2 = (a, b, t) => [r2(a[0] + (b[0] - a[0]) * t), r2(a[1] + (b[1] - a[1]) * t)];

function wallLine(I, f, u0, v0, u1, v1, y0, y1, gaps = [], col = COL.wall, t = 0.18) {
  // Straight partition in local coords with door gaps [[s0, s1]] measured along the wall.
  const L = Math.hypot(u1 - u0, v1 - v0), A = f.w(u0, v0), B = f.w(u1, v1);
  let s = 0;
  const piece = (s0, s1, ya, yb) => { if (s1 - s0 > 0.05) I.walls.push({ a: lerp2(A, B, s0 / L), b: lerp2(A, B, s1 / L), y0: ya, y1: yb, t, col }); };
  for (const [g0, g1] of gaps.sort((p, q) => p[0] - q[0])) { piece(s, g0, y0, y1); piece(g0, g1, y0 + 2.4, y1); s = g1; }
  piece(s, L, y0, y1);
}
const put = (I, f, type, u, v, rotLocal, y, extra) => {
  if (I.skip?.(u, v)) return;
  const [x, z] = f.w(u, v); I.furn.push([type, x, z, r2(f.rot(rotLocal)), y, ...(extra ? [extra] : [])]);
};

function corridorLayout(I, spec, b, ring, floorY, ceilY, doors, node, edge) {
  const f = frameFor(ring, spec.axis);
  const [u0, v0, u1, v1] = localBox(f, ring.map(p => p));
  const iu0 = u0 + 0.3, iu1 = u1 - 0.3, iv0 = v0 + 0.3, iv1 = v1 - 0.3;
  const vc = spec.axis == null ? (iv0 + iv1) / 2 : spec.axis === 'x' ? spec.corridorAt : -spec.corridorAt, cw = 3;
  const ca = vc - cw / 2, cb = vc + cw / 2;
  // Door positions in local coords (for passages through rooms).
  const ld = doors.map(d => ({ ...d, l: f.l(d.mid) }));
  // Corridor nav line.
  const cn = []; for (let u = iu0 + 1.5; u <= iu1 - 1.4; u += 4) cn.push(node(...f.w(u, vc)));
  for (let k = 1; k < cn.length; k++) edge(cn[k - 1], cn[k], cw);
  const nearestC = (u) => cn[Math.max(0, Math.min(cn.length - 1, Math.round((u - iu0 - 1.5) / 4)))];
  for (const d of ld) if (Math.abs(d.l[1] - vc) < cw / 2 + 0.5 || d.l[1] < ca || d.l[1] > cb) edge(d.nIn, nearestC(d.l[0]), 2);
  // Rooms on each side.
  const uses = spec.uses ?? ['class'];
  let k = 0;
  for (const side of [-1, 1]) {
    const va = side < 0 ? iv0 : cb, vb = side < 0 ? ca : iv1;
    if (vb - va < 3) continue;
    const n = Math.max(1, Math.round((iu1 - iu0) / (spec.room || 9))), w = (iu1 - iu0) / n;
    const corridorWallV = side < 0 ? ca : cb;
    const gaps = [];
    for (let r = 0; r < n; r++) {
      const ra = iu0 + r * w, rb = ra + w;
      // A door on this room's outer wall or partition turns the room into a passage.
      const passage = ld.some(d => d.l[0] > ra - 0.2 && d.l[0] < rb + 0.2 && (side < 0 ? d.l[1] < ca : d.l[1] > cb));
      const core = spec.core;
      if (core && ra < core.u1 && rb > core.u0 && va < core.v1 && vb > core.v0) { gaps.push([ra - iu0 + 0.15, rb - iu0 - 0.15]); continue; }
      if (r > 0) wallLine(I, f, ra, va, ra, vb, floorY, ceilY + 0.1);
      if (passage) { gaps.push([ra - iu0, rb - iu0]); continue; }
      const doorU = side < 0 ? rb - 1.6 : ra + 1.6;
      gaps.push([doorU - iu0 - 0.6, doorU - iu0 + 0.6]);
      const use = uses[k++ % uses.length];
      furnishRoom(I, f, use, ra, va, rb, vb, floorY, ceilY, side, doorU);
      const rn = node(...f.w((ra + rb) / 2, (va + vb) / 2)), dn = node(...f.w(doorU, corridorWallV));
      edge(rn, dn, 1.2); edge(dn, nearestC(doorU), 1.2);
    }
    wallLine(I, f, iu0, corridorWallV, iu1, corridorWallV, floorY, ceilY + 0.1, gaps, COL.corridor);
  }
  // Corridor dressing: tube lights, notice boards, a water cooler.
  for (let u = iu0 + 2; u < iu1 - 1; u += 4.5) I.lights.push([...f.w(u, vc), r2(ceilY - 0.05), r2(f.rot(Math.PI / 2))]);
  for (let u = iu0 + 6; u < iu1 - 3; u += 14) put(I, f, 'notice', u, ca + 0.12, 0, floorY);
  put(I, f, 'cooler', iu0 + 1.0, cb - 0.45, Math.PI, floorY);
  put(I, f, 'bin', iu1 - 1.0, ca + 0.4, 0, floorY);
}

function furnishRoom(I, f, use, u0, v0, u1, v1, floorY, ceilY, side, doorU) {
  const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, W = u1 - u0, D = v1 - v0;
  const boardAtLow = doorU > cu; // board on the wall away from the door
  const bu = boardAtLow ? u0 : u1, dir = boardAtLow ? 1 : -1; // benches face the board: -dir
  const face = boardAtLow ? -Math.PI / 2 : Math.PI / 2; // local rotation so model +z looks toward the board
  I.lights.push([...f.w(cu - W * 0.22, cv), r2(ceilY - 0.05), r2(f.rot(0))], [...f.w(cu + W * 0.22, cv), r2(ceilY - 0.05), r2(f.rot(0))]);
  if (use === 'class' || use === 'seminar') {
    put(I, f, 'board', bu + dir * 0.1, cv, face + Math.PI, floorY);
    put(I, f, 'tdesk', bu + dir * 1.4, cv + D * 0.22, face + Math.PI, floorY);
    const cols = D > 8 ? [-1.65, -3.35, 1.65, 3.35] : [-1.7, 1.7];
    for (let row = 0, u = bu + dir * 2.9; dir > 0 ? u < u1 - 0.7 : u > u0 + 0.7; u += dir * (use === 'seminar' ? 1.0 : 1.15), row++)
      for (const dv of cols) {
        if (Math.abs(dv) > D / 2 - 0.9) continue;
        if (I.sparse && row > 0) continue;
        put(I, f, 'bench', u, cv + dv, face, floorY);
        // Students at some desks (three seats per bench).
        for (const s of [-0.5, 0, 0.5]) if ((hash(row * 97 + dv * 13 + s * 7 + u * 3) % 100) < 28) { const [x, z] = f.w(u - dir * 0.42, cv + dv + s); I.spots.push({ x, z, y: floorY, f: r2(f.rot(face)), k: 'sit' }); }
      }
    for (const du of [-W * 0.22, W * 0.22]) for (const dv of [-D * 0.22, D * 0.22]) I.fans.push([...f.w(cu + du, cv + dv), r2(ceilY - 0.35)]);
  } else if (use === 'lab') {
    put(I, f, 'board', bu + dir * 0.1, cv, face + Math.PI, floorY);
    for (let u = bu + dir * 2.2; dir > 0 ? u < u1 - 1.2 : u > u0 + 1.2; u += dir * 1.9)
      for (const dv of [-D / 2 + 1.3, D / 2 - 1.3]) {
        put(I, f, 'labdesk', u, cv + dv * 0.55, face, floorY);
        if ((hash(u * 31 + dv * 7) % 100) < 35) { const [x, z] = f.w(u - dir * 0.7, cv + dv * 0.55); I.spots.push({ x, z, y: floorY, f: r2(f.rot(face)), k: 'sit' }); }
      }
    for (const du of [-W * 0.22, W * 0.22]) I.fans.push([...f.w(cu + du, cv), r2(ceilY - 0.35)]);
  } else if (use === 'staff' || use === 'office') {
    for (const [du, dv] of [[-W * 0.25, -D * 0.2], [W * 0.25, -D * 0.2], [-W * 0.25, D * 0.2], [W * 0.25, D * 0.2]]) {
      put(I, f, 'desk', cu + du, cv + dv, face, floorY);
      if ((hash(du * 11 + dv * 5) % 3) === 0) { const [x, z] = f.w(cu + du - dir * 0.6, cv + dv); I.spots.push({ x, z, y: floorY, f: r2(f.rot(face)), k: 'sit' }); }
    }
    put(I, f, 'almirah', u0 + 0.4, v0 + 0.6, Math.PI / 2, floorY); put(I, f, 'almirah', u0 + 0.4, v0 + 1.7, Math.PI / 2, floorY);
    put(I, f, 'sofa', cu, side < 0 ? v0 + 0.6 : v1 - 0.6, side < 0 ? 0 : Math.PI, floorY);
    put(I, f, 'plant', u1 - 0.6, side < 0 ? v0 + 0.6 : v1 - 0.6, 0, floorY);
    I.fans.push([...f.w(cu, cv), r2(ceilY - 0.35)]);
  } else if (use === 'dorm') {
    for (let u = u0 + 1.3; u < u1 - 1.1; u += 2.2) for (const v of [v0 + 1.1, v1 - 1.1]) put(I, f, 'bed', u, v, v < cv ? 0 : Math.PI, floorY);
    put(I, f, 'almirah', u0 + 0.45, cv, Math.PI / 2, floorY);
    I.lights.push([...f.w(cu, cv), r2(ceilY - 0.05), 0]);
  }
}

function hallLayout(I, spec, b, ring, floorY, ceilY, doors, node, edge) {
  const f = frameFor(ring, b.curved ? 'x' : undefined);
  const [u0, v0, u1, v1] = localBox(f, ring);
  const iu0 = u0 + 0.6, iu1 = u1 - 0.6, iv0 = v0 + 0.6, iv1 = v1 - 0.6, cu = (iu0 + iu1) / 2, cv = (iv0 + iv1) / 2;
  const inRing = (u, v, m = 1.2) => { const p = f.w(u, v); return inside(p, ring) && polyDist(p, ring) > m; };
  const hub = node(...f.w(cu, cv));
  if (!b.curved) for (const d of doors) edge(d.nIn, hub, 2);
  const lightsGrid = (step) => { for (let u = iu0 + step / 2; u < iu1; u += step) for (let v = iv0 + step / 2; v < iv1; v += step) if (inRing(u, v, 0.5)) I.lights.push([...f.w(u, v), r2(ceilY - 0.05), r2(f.rot(0))]); };
  if (spec.use === 'library') {
    // Shelves in the north half, reading tables in the south half, issue counter by the main door.
    const long = (iu1 - iu0) > (iv1 - iv0); // library long axis
    for (let u = iu0 + 2; u < iu1 - 1.5; u += 2.6) for (let v = iv0 + 2.5; v < iv1 - 2.5; v += 2.4) {
      const t = long ? (u - iu0) / (iu1 - iu0) : (v - iv0) / (iv1 - iv0);
      if (t < 0.55) put(I, f, 'shelf', u, v, 0, floorY);
    }
    for (let u = iu0 + 2; u < iu1 - 1.5; u += 3.6) for (let v = iv0 + 3; v < iv1 - 2.5; v += 4) {
      const t = long ? (u - iu0) / (iu1 - iu0) : (v - iv0) / (iv1 - iv0);
      if (t > 0.62) { put(I, f, 'rtable', u, v, 0, floorY); for (const s of [-0.7, 0, 0.7]) for (const side of [-1, 1]) if (hash(u * 7 + v * 13 + s * 5 + side) % 100 < 25) { const [x, z] = f.w(u + s, v + side * 0.75); I.spots.push({ x, z, y: floorY, f: r2(f.rot(side < 0 ? 0 : Math.PI)), k: 'sit' }); } }
    }
    const main = doors[0]; if (main) { const l = f.l(main.mid); put(I, f, 'counter', l[0] + Math.sign(cu - l[0]) * 3, l[1] + 3, Math.PI / 2, floorY); }
    lightsGrid(4);
  } else if (spec.use === 'lobby') {
    // The curved foyer: reception desk facing the main door, sofas, planters, notice screens.
    const main = doors[0];
    if (main) {
      const [mx, mz] = main.mid, [nx, nz] = main.n;
      const rx = mx - nx * 5, rz = mz - nz * 5, rot = Math.atan2(nx, nz);
      I.furn.push(['counter', r2(rx), r2(rz), r2(rot), floorY]);
      I.spots.push({ x: r2(rx - nx * 0.9), z: r2(rz - nz * 0.9), y: floorY, f: r2(rot), k: 'stand' });
      I.signs.push({ text: 'PES UNIVERSITY', sub: 'SCHOOL OF ENGINEERING', x: r2(mx - nx * 9.6), z: r2(mz - nz * 9.6), rot: r2(rot), w: 5.5, h: 1.2, y: r2(floorY + 2.1), wall: true });
    }
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = (-80 + (i * 75) / (n - 1)) * Math.PI / 180, r = 29.2, x = 1 + Math.cos(a) * r, z = -3 + Math.sin(a) * r;
      I.furn.push([i % 3 === 1 ? 'plant' : 'sofa', r2(x), r2(z), r2(Math.atan2(Math.cos(a), Math.sin(a)) + Math.PI), floorY]);
      const ln = node(1 + Math.cos(a) * 32, -3 + Math.sin(a) * 32); if (i) edge(ln - 1, ln, 4); else edge(hub, ln, 3);
      I.lights.push([r2(1 + Math.cos(a) * 32), r2(-3 + Math.sin(a) * 32), r2(ceilY - 0.05), r2(-a)]);
    }
    for (const d of doors) { let bi = 0, bd = Infinity; I.nav.nodes.forEach((p, k) => { if (k >= I.nav.nodes.length - 9) { const dd = Math.hypot(p[0] - d.mid[0], p[1] - d.mid[1]); if (dd < bd) { bd = dd; bi = k; } } }); edge(d.nIn, bi, 2); }
  } else if (spec.use === 'foodcourt') {
    // Stalls along the far wall, square tables with stools in a grid.
    const far = iv0 + 1.0;
    for (let u = iu0 + 3; u < iu1 - 3; u += 5.5) { put(I, f, 'stall', u, far, 0, floorY); I.spots.push({ ...xz(f.w(u, far + 1.6)), y: floorY, f: r2(f.rot(Math.PI)), k: 'stand' }); }
    for (let u = iu0 + 3; u < iu1 - 2; u += 3.8) for (let v = iv0 + 6; v < iv1 - 2.5; v += 3.8) {
      if (!inRing(u, v, 1.5)) continue;
      put(I, f, 'table', u, v, 0, floorY);
      for (const [du, dv, r] of [[0, -0.75, 0], [0, 0.75, Math.PI], [-0.75, 0, Math.PI / 2], [0.75, 0, -Math.PI / 2]]) if (hash(u * 17 + v * 3 + du * 11 + dv * 5) % 100 < 14) { const [x, z] = f.w(u + du, v + dv); I.spots.push({ x, z, y: floorY, f: r2(f.rot(r)), k: 'sit' }); }
    }
    lightsGrid(4.5);
    for (let u = iu0 + 4; u < iu1; u += 7) for (let v = iv0 + 4; v < iv1; v += 7) I.fans.push([...f.w(u, v), r2(ceilY - 0.4)]);
  } else if (spec.use === 'auditorium') {
    // Stage at the low-u end, seats in curved-ish rows facing it, aisles every 12 seats.
    const stageU = iu0 + 5;
    I.floors.push({ pts: [f.w(iu0, iv0 + 4), f.w(stageU, iv0 + 4), f.w(stageU, iv1 - 4), f.w(iu0, iv1 - 4)], y: r2(floorY + 1.0), kind: 'stage', edge: true });
    put(I, f, 'screen', iu0 + 0.3, cv, -Math.PI / 2 + Math.PI, floorY + 1.0, { w: Math.min(14, iv1 - iv0 - 12) });
    // The hall itself is ~30 x 28 m in front of the stage; the rest of the floor is foyer.
    let row = 0;
    const hv0 = Math.max(iv0 + 3, cv - 14), hv1 = Math.min(iv1 - 3, cv + 14), hu1 = Math.min(iu1 - 3, stageU + 32);
    wallLine(I, f, hu1 + 1.5, iv0, hu1 + 1.5, iv1, floorY, ceilY + 0.1, [[(iv1 - iv0) / 2 - 2, (iv1 - iv0) / 2 + 2], [3, 6], [iv1 - iv0 - 6, iv1 - iv0 - 3]]);
    for (let u = stageU + 4; u < hu1; u += 1.05, row++) {
      const rise = Math.min(3, row * 0.12);
      for (let v = hv0; v < hv1; v += 0.58) {
        if (Math.abs(v - cv) < 0.8 || Math.abs(v - cv - 9) < 0.6 || Math.abs(v - cv + 9) < 0.6) continue;
        put(I, f, 'seat', u, v, -Math.PI / 2, r2(floorY + rise));
        if (hash(row * 1000 + Math.round(v * 10)) % 100 < 10) { const [x, z] = f.w(u + 0.05, v); I.spots.push({ x, z, y: r2(floorY + rise), f: r2(f.rot(-Math.PI / 2)), k: 'sit' }); }
      }
      I.floors.push({ pts: [f.w(u - 0.52, hv0 - 1), f.w(u + 0.53, hv0 - 1), f.w(u + 0.53, hv1 + 1), f.w(u - 0.52, hv1 + 1)], y: r2(floorY + rise), kind: 'carpet', edge: rise > 0 });
    }
    for (let u = hu1 + 6; u < iu1 - 3; u += 9) for (let v = iv0 + 5; v < iv1 - 4; v += 9) { put(I, f, (u + v) % 2 ? 'sofa' : 'plant', u, v, Math.PI / 2, floorY); }
    lightsGrid(6);
  } else if (spec.use === 'shop') {
    for (let u = iu0 + 2.4; u < iu1 - 2; u += 5) if (inRing(u, iv0 + 1.4, 0.8)) put(I, f, 'stall', u, iv0 + 1.2, 0, floorY);
    for (let u = iu0 + 3; u < iu1 - 2; u += 3.2) for (let v = iv0 + 5; v < iv1 - 2; v += 3.4) if (inRing(u, v, 1.3)) put(I, f, 'shelf', u, v, 0, floorY);
    put(I, f, 'counter', cu, iv1 - 2.2, Math.PI, floorY);
    lightsGrid(5);
  } else if (spec.use === 'games') {
    for (let u = iu0 + 4; u < iu1 - 3; u += 6) for (let v = iv0 + 4; v < iv1 - 3; v += 5) if (inRing(u, v, 1.4)) put(I, f, (u + v) % 2 ? 'sofa' : 'table', u, v, 0, floorY);
    lightsGrid(5);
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
    for (const [x, z] of [[x0 + 0.4, z0 + 0.4], [x1 - 0.4, z0 + 0.4], [x0 + 0.4, z1 - 0.4], [x1 - 0.4, z1 - 0.4]]) box(x, y, z, 0.35, s.canopy - s.h, 0.35, '#e6e1d8');
    box((x0 + x1) / 2, coreY + s.canopy, (z0 + z1) / 2, x1 - x0 + 2, 0.35, z1 - z0 + 2, '#f1ede6');
    // Two steps up to the stage on its open side.
    box(x0 - 0.5, coreY, (z0 + z1) / 2, 1.0, s.h / 2, 6, '#cfc7b8');
    F.floors.push({ pts: [[x0 - 1, (z0 + z1) / 2 - 3], [x0, (z0 + z1) / 2 - 3], [x0, (z0 + z1) / 2 + 3], [x0 - 1, (z0 + z1) / 2 + 3]], y: r2(coreY + s.h / 2), kind: 'step' });
  }
  for (const p of c.paving ?? []) F.paint.push({ kind: p.kind, pts: p.star ? starPoly(p.star) : p.pts });
  if (c.pool) {
    const pts = c.pool.pts, [x0, z0, x1, z1] = bboxOf(pts), y = heightAt((x0 + x1) / 2, (z0 + z1) / 2);
    F.water.push({ pts, y: r2(y + 0.18) });
    // Coping: four low walls.
    for (const [ax, az, bx, bz] of [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]]) {
      const len = Math.hypot(bx - ax, bz - az); box((ax + bx) / 2, y - 0.2, (az + bz) / 2, len + 0.5, 0.65, 0.5, '#cfc8bb', Math.atan2(bx - ax, bz - az) + Math.PI / 2);
      F.walls.push([ax, az, bx, bz, y + 0.45, y - 0.2]);
    }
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
  // Signs (texture drawn client-side).
  for (const s of c.signs ?? []) P.signs.push({ ...s, ground: r2(heightAt(s.x, s.z)) });
  // Compound walls. Authored fences follow the built campus; the OSM estate line is only the fallback.
  const gateMid = (c.gates ?? []).map(g => [(g.a[0] + g.b[0]) / 2, (g.a[1] + g.b[1]) / 2, Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]) / 2 + 2]);
  const fences = c.fences?.length ? c.fences : [{ pts: campusPts }];
  for (const fence of fences) {
    const pts = fence.pts, gaps = [...gateMid, ...(fence.gaps ?? [])];
    const cutRoads = !c.fences?.length;
    for (let i = 0; i < pts.length; i++) {
      const j = (i + 1) % pts.length;
      if (j === 0 && fence.closed === false) break;
      const a = pts[i], b = pts[j], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 0.5) continue;
      const n = Math.max(1, Math.ceil(len / 6));
      for (let k = 0; k < n; k++) {
        const p = lerp2(a, b, (k + 0.5) / n);
        if (gaps.some(([gx, gz, gr]) => Math.hypot(p[0] - gx, p[1] - gz) < gr)) continue;
        if (cutRoads && world.roads.some(r => !/footway|path/.test(r.kind) && r.pts.some((q, qi) => qi && segDist(p, r.pts[qi - 1], q) < r.w / 2 + 1.2))) continue;
        const y = heightAt(...p), sl = len / n, h = fence.h ?? 2.3;
        box(p[0], y - 0.3, p[1], sl + 0.05, h, 0.25, fence.color ?? '#d6cdbd', Math.atan2(b[0] - a[0], b[1] - a[1]) + Math.PI / 2);
        box(p[0], y + h - 0.3, p[1], sl + 0.1, 0.12, 0.34, '#b9ab98', Math.atan2(b[0] - a[0], b[1] - a[1]) + Math.PI / 2);
        const p0 = lerp2(a, b, k / n), p1 = lerp2(a, b, (k + 1) / n);
        P.walls.push([p0[0], p0[1], p1[0], p1[1], y + h - 0.3, y - 0.3]);
      }
    }
  }
  // Main gate: pillars, sliding gate (open), security booth, boom barrier.
  for (const g of c.gates ?? []) {
    for (const p of [g.a, g.b]) { const y = heightAt(...p); box(p[0], y - 0.2, p[1], 1.0, 3.4, 1.0, '#c4673f'); box(p[0], y + 3.2, p[1], 1.2, 0.25, 1.2, '#e4dccc'); P.walls.push([p[0] - 0.5, p[1] - 0.5, p[0] + 0.5, p[1] + 0.5, y + 3, y]); }
    const [bx, bz] = g.booth, by = heightAt(bx, bz);
    box(bx, by - 0.2, bz, 2.4, 2.8, 2.4, '#e8e0cf'); box(bx, by + 2.6, bz, 3.0, 0.2, 3.0, '#c4673f');
    P.walls.push([bx - 1.2, bz - 1.2, bx + 1.2, bz - 1.2, by + 2.5, by], [bx + 1.2, bz - 1.2, bx + 1.2, bz + 1.2, by + 2.5, by], [bx + 1.2, bz + 1.2, bx - 1.2, bz + 1.2, by + 2.5, by], [bx - 1.2, bz + 1.2, bx - 1.2, bz - 1.2, by + 2.5, by]);
    const ang = Math.atan2(g.b[0] - g.a[0], g.b[1] - g.a[1]);
    box((g.a[0] + g.b[0]) / 2, heightAt(...g.a) + 0.95, (g.a[1] + g.b[1]) / 2, 0.08, 0.08, Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]) * 0.45, '#d9312b', ang);
  }
  // Cricket: floodlight masts, sightscreens, boundary rope is painted.
  for (const [x, z] of c.floodlights ?? []) { const y = heightAt(x, z); cyl(x, y, z, 0.35, 30, '#9da2a6', 8); box(x, y + 30, z, 4.2, 2.6, 0.5, '#5c6064', Math.atan2(-20 - x, 165 - z)); P.trunks.push([x, z, 0.45]); }
  for (const s of c.sightscreens ?? []) { const y = heightAt(...s.c); box(s.c[0], y, s.c[1], 12, 5, 0.25, '#f3f1ea', s.rot); for (const d of [-5.5, 5.5]) box(s.c[0] + Math.cos(s.rot) * d, y, s.c[1] - Math.sin(s.rot) * d, 0.2, 5, 0.6, '#9a9a9a', s.rot); }
  // Basketball hoops at both ends of the court.
  for (const h of c.hoops ?? []) for (const e of [-1, 1]) {
    const x = h.c[0] + Math.sin(h.rot) * e * (h.len / 2 - 0.5), z = h.c[1] + Math.cos(h.rot) * e * (h.len / 2 - 0.5), y = heightAt(x, z);
    cyl(x, y, z, 0.08, 3.6, '#3a3d41', 6); box(x - Math.sin(h.rot) * e * 0.9, y + 3.05, z - Math.cos(h.rot) * e * 0.9, 1.8, 1.05, 0.06, '#f5f5f2', h.rot);
    cyl(x - Math.sin(h.rot) * e * 1.2, y + 3.05, z - Math.cos(h.rot) * e * 1.2, 0.23, 0.03, '#d8521e', 10);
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
        for (let k = 1; k <= n; k++) { const t = k / (n + 1), q = roadNode(px + (x - px) * t, pz + (z - pz) * t); if (prev !== null) edges.push([prev, q, r.w]); prev = q; }
      }
      const q = roadNode(x, z); if (prev !== null && prev !== q) edges.push([prev, q, r.w]); prev = q;
    }
  }
  // Link every outside door to the nearest road node.
  const roadIdx = [...key.values()];
  for (const d of interior.doorsOut) {
    const [x, z] = nodes[d]; let bi = -1, bd = 70;
    for (const k of roadIdx) { const dd = Math.hypot(nodes[k][0] - x, nodes[k][1] - z); if (dd < bd) { bd = dd; bi = k; } }
    if (bi >= 0) edges.push([d, bi, 3]);
  }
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
