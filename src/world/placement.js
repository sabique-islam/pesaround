// Placement audit: every ground prop registers a footprint; this checks those footprints
// against the drivable-road centrelines (buffered by half the baked carriageway width).
// Genuine road furniture (speed breakers, markings, manholes) is never registered, and
// entries may carry an explicit `allow` reason (forecourt aprons, wall-mounted boards…).
const NON_DRIVABLE = /^(footway|path|steps|cycleway|pedestrian)$/;

function segDist(px, pz, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / l2));
  return Math.hypot(px - a[0] - dx * t, pz - a[1] - dz * t);
}

/** Signed clearance (m) from a point to the nearest drivable carriageway edge; negative = on the road. */
const grids = new WeakMap();
function roadGrid(world) {
  let g = grids.get(world);
  if (g) return g;
  g = new Map();
  const CELL = 40;
  for (const r of world.roads ?? []) {
    if (NON_DRIVABLE.test(r.kind)) continue;
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1], b = r.pts[i], pad = r.w / 2 + 12;
      for (let gx = Math.floor((Math.min(a[0], b[0]) - pad) / CELL); gx <= Math.floor((Math.max(a[0], b[0]) + pad) / CELL); gx++)
        for (let gz = Math.floor((Math.min(a[1], b[1]) - pad) / CELL); gz <= Math.floor((Math.max(a[1], b[1]) + pad) / CELL); gz++) {
          const k = gx * 100003 + gz;
          if (!g.has(k)) g.set(k, []);
          g.get(k).push([a, b, r]);
        }
    }
  }
  grids.set(world, g);
  return g;
}

export function roadClearance(world, x, z) {
  let best = Infinity, road = null, closest = null;
  const segs = roadGrid(world).get(Math.floor(x / 40) * 100003 + Math.floor(z / 40)) ?? [];
  for (const [a, b, r] of segs) {
    const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
    const cx = a[0] + dx * t, cz = a[1] + dz * t;
    const c = Math.hypot(x - cx, z - cz) - r.w / 2;
    if (c < best) { best = c; road = r; closest = [cx, cz]; }
  }
  return { clearance: best, road, closest };
}

/**
 * Nudge a footprint off the carriageway: repeatedly move away from the nearest road
 * centreline until every footprint sample clears the road edge by `margin`.
 * This is the systematic fix for hand-authored placements that were eyeballed onto
 * what turned out to be a service road — the prop keeps its facing and context,
 * it just stands on the verge instead of in the road.
 */
export function pushOffRoad(world, x, z, rot = 0, hw = 0.3, hd = 0.3, margin = 0.35) {
  const clearanceAt = (px, pz) => {
    let worst = Infinity;
    for (const [sx, sz] of footprintPoints({ x: px, z: pz, rot, hw, hd }))
      worst = Math.min(worst, roadClearance(world, sx, sz).clearance);
    return worst;
  };
  if (clearanceAt(x, z) >= margin) return [x, z];
  // Cheap directional push away from the nearest centreline first.
  const near = roadClearance(world, x, z);
  if (near.closest) {
    let dx = x - near.closest[0], dz = z - near.closest[1];
    const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    for (let r = 0.5; r <= 10; r += 0.5) {
      const px = x + dx * r, pz = z + dz * r;
      if (clearanceAt(px, pz) >= margin) return [px, pz];
    }
  }
  // Spiral search for the nearest spot that fully clears: pushing straight away
  // from one carriageway can land a prop on the next road over (bus-bay shelter).
  let best = [x, z], bestClear = clearanceAt(x, z);
  for (let r = 0.75; r <= 13; r += 0.75) {
    let ringBest = null, ringClear = -Infinity;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      const c = clearanceAt(px, pz);
      if (c > ringClear) { ringClear = c; ringBest = [px, pz]; }
    }
    if (ringClear > bestClear) { bestClear = ringClear; best = ringBest; }
    if (ringClear >= margin) return ringBest;
  }
  return best;
}

/** Footprint sample points for a placement {x,z,rot,hw,hd}: corners, edge midpoints, centre. */
export function footprintPoints(p) {
  const c = Math.cos(p.rot ?? 0), s = Math.sin(p.rot ?? 0), pts = [];
  for (const u of [-1, -0.5, 0, 0.5, 1]) for (const v of [-1, 0, 1]) {
    if (u !== 0 && v === 0 && Math.abs(u) !== 1) continue;
    const du = u * (p.hw ?? 0.3), dv = v * (p.hd ?? 0.3);
    pts.push([p.x + du * c + dv * s, p.z - du * s + dv * c]);
  }
  return pts;
}

/**
 * Audit placements against drivable roads. Returns counts plus the worst offenders.
 * A placement violates when any footprint sample sits on the carriageway (clearance < margin).
 */
export function auditPlacements(world, placements, margin = 0.02) {
  const violations = [];
  let allowed = 0;
  for (const p of placements) {
    let worst = Infinity, road = null;
    for (const [x, z] of footprintPoints(p)) {
      const r = roadClearance(world, x, z);
      if (r.clearance < worst) { worst = r.clearance; road = r.road; }
    }
    if (worst < margin) {
      if (p.allow) allowed++;
      else violations.push({ kind: p.kind, x: +p.x.toFixed(1), z: +p.z.toFixed(1),
        clearance: +worst.toFixed(2), road: road ? `${road.kind}${road.name ? ' ' + road.name : ''}` : null });
    }
  }
  violations.sort((a, b) => a.clearance - b.clearance);
  return { total: placements.length, violations: violations.length, allowed, worst: violations.slice(0, 40) };
}
