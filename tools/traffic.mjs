// Moving traffic lanes for the bake. Each OSM carriageway inside the traffic circle becomes one directed polyline per
// direction of travel (one for a one-way carriageway such as each side of the Outer Ring Road); polylines whose
// ends meet are chained so cars run the whole road instead of popping at every OSM way break. Lanes keep left (India)
// and are resampled every few metres. The client (src/world/traffic.js) loops vehicles along them.
//
// opts (campus.json `traffic`): { c: [x, z], r, kinds: [...highway kinds], spacing: {kind: metres}, speed: {kind: m/s} }

import { segDist } from './geo.mjs';

const DEF_KINDS = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'motorway_link', 'trunk_link', 'tertiary_link', 'unclassified'];
const DEF_SPEED = { motorway: 16, trunk: 12, primary: 10, secondary: 9, tertiary: 8, motorway_link: 9, trunk_link: 8, tertiary_link: 7, unclassified: 6, service: 6, deck: 15 };
const DEF_SPACING = { motorway: 30, trunk: 26, primary: 34, secondary: 40, tertiary: 50, motorway_link: 45, trunk_link: 45, tertiary_link: 60, unclassified: 70, service: 60, deck: 34 };
const r1 = v => Math.round(v * 10) / 10;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const dir = (a, b) => { const l = dist(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };

// Clip by segment, interpolating the circle crossing (run 217): the old
// point-sampling dropped a whole carriageway when it was one long segment
// crossing the boundary — EC's NW Hosur trunk is a single 1,087 m segment
// from PESU to the map corner, so no traffic lane existed past PESU.
function clipToCircle(pts, c, r) {
  const parts = []; let cur = [];
  const push = p => { if (!cur.length || dist(cur.at(-1), p) > 0.01) cur.push(p); };
  const flush = () => { if (cur.length > 1) parts.push(cur); cur = []; };
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const dx = b[0] - a[0], dz = b[1] - a[1], fx = a[0] - c[0], fz = a[1] - c[1];
    const A = dx * dx + dz * dz, B = 2 * (fx * dx + fz * dz), C = fx * fx + fz * fz - r * r;
    const disc = B * B - 4 * A * C;
    // Parameter interval of this segment inside the circle, if any.
    let t0 = 0, t1 = 1;
    if (disc < 0) { if (C > 0) { flush(); continue; } }
    else {
      const sq = Math.sqrt(disc);
      t0 = Math.max(0, (-B - sq) / (2 * A)); t1 = Math.min(1, (-B + sq) / (2 * A));
      if (t1 <= t0) { flush(); continue; }
    }
    if (t0 > 0) flush(); // entered the circle mid-segment: new part
    push([a[0] + dx * t0, a[1] + dz * t0]);
    push([a[0] + dx * t1, a[1] + dz * t1]);
    if (t1 < 1) flush(); // left the circle mid-segment
  }
  flush();
  return parts;
}

function offset(pts, d) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], [dx, dz] = dir(a, b);
    return [p[0] + dz * d, p[1] - dx * d]; // left of travel: (dz, -dx)
  });
}

function resample(pts, step) {
  const out = [pts[0]]; let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], L = dist(a, b);
    let t = step - carry;
    while (t < L) { out.push([a[0] + (b[0] - a[0]) * t / L, a[1] + (b[1] - a[1]) * t / L]); t += step; }
    carry = L - (t - step);
  }
  if (dist(out.at(-1), pts.at(-1)) > 0.5) out.push(pts.at(-1));
  return out;
}

export function makeTraffic(roads, decks, opts) {
  const kinds = new Set(opts.kinds ?? DEF_KINDS), c = opts.c ?? [0, 0], R = opts.r ?? 400;
  const speed = { ...DEF_SPEED, ...(opts.speed ?? {}) }, spacing = { ...DEF_SPACING, ...(opts.spacing ?? {}) };
  // Cruise from the posted limit where OSM tags one (run 258): 80% of the
  // limit, capped at 22 m/s and 1.5x the class speed. Expressway classes
  // keep the class speed as a floor — OSM tags EC's NICE motorway 40 km/h,
  // contradicting the Aug 2024 police notification (120/100/80), so a stale
  // low tag must not slow the expressway; the limit only raises it.
  const cruise = (kind, limit) => {
    const base = speed[kind];
    if (!limit) return base;
    const floor = /^(motorway|trunk|deck)$/.test(kind) ? base : 0;
    return Math.max(floor, Math.min(22, base * 1.5, limit * 0.8 / 3.6));
  };
  // Directed pieces: { pts, kind, w, y, oneway, maxspeed }
  const pieces = [];
  const add = (src, kind, y) => {
    for (const pts of clipToCircle(src.pts, c, R)) {
      pieces.push({ pts, kind, w: src.w, y, oneway: !!src.oneway, maxspeed: src.maxspeed, mcSpeed: src.mcSpeed, noAuto: !!src.noAuto, mcNight: src.mcNight });
      if (!src.oneway) pieces.push({ pts: [...pts].reverse(), kind, w: src.w, y, oneway: false, maxspeed: src.maxspeed, mcSpeed: src.mcSpeed, noAuto: !!src.noAuto, mcNight: src.mcNight });
    }
  };
  // Service roads count only as the frontage roads beside a trunk road (the Outer Ring Road service lanes), not the
  // driveways and parking aisles that are also tagged service.
  const trunks = roads.filter(r => /trunk|motorway/.test(r.kind));
  const nearTrunk = p => trunks.some(t => t.pts.some((q, i) => i && segDist(p, t.pts[i - 1], q) < 30));
  const frontage = r => { let n = 0; for (const p of r.pts) if (nearTrunk(p)) n++; return n / r.pts.length > 0.6 && r.pts.reduce((s, p, i) => i ? s + dist(p, r.pts[i - 1]) : 0, 0) > 60; };
  for (const r of roads) {
    // Restrictive access (run 260): through traffic never uses a private
    // road — the EC frontage rule had admitted a private service loop.
    if (r.unpaved || r.campus || r.access || r.mv || !(kinds.has(r.kind) || (r.kind === 'service' && opts.frontage !== false))) continue;
    if (r.kind === 'service' && !frontage(r)) continue;
    add(r, r.kind, 0);
  }
  for (const d of decks) if (d.kind === 'road') add(d, 'deck', d.y);
  // Chain pieces whose end meets another's start heading the same way (same level, same carriageway type).
  const used = new Array(pieces.length).fill(false);
  const next = i => {
    const p = pieces[i], e = p.pts.at(-1), de = dir(p.pts.at(-2), e);
    let best = -1, bs = 0.7;
    pieces.forEach((q, j) => {
      if (used[j] || j === i || q.y !== p.y || q.oneway !== p.oneway) return;
      if (dist(q.pts[0], e) > 2) return;
      const dq = dir(q.pts[0], q.pts[1]), s = de[0] * dq[0] + de[1] * dq[1];
      if (s > bs) { bs = s; best = j; }
    });
    return best;
  };
  const prev = i => {
    const p = pieces[i], b = p.pts[0], db = dir(b, p.pts[1]);
    let best = -1, bs = 0.7;
    pieces.forEach((q, j) => {
      if (used[j] || j === i || q.y !== p.y || q.oneway !== p.oneway) return;
      if (dist(q.pts.at(-1), b) > 2) return;
      const dq = dir(q.pts.at(-2), q.pts.at(-1)), s = db[0] * dq[0] + db[1] * dq[1];
      if (s > bs) { bs = s; best = j; }
    });
    return best;
  };
  const lanes = [];
  for (let i = 0; i < pieces.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    const chain = [i];
    for (let j = prev(i); j >= 0; j = prev(j)) { used[j] = true; chain.unshift(j); }
    for (let j = next(i); j >= 0; j = next(j)) { used[j] = true; chain.push(j); }
    let pts = [];
    for (const j of chain) pts.push(...(pts.length ? pieces[j].pts.slice(1) : pieces[j].pts));
    const p = pieces[chain[0]];
    let len = 0; for (let k = 1; k < pts.length; k++) len += dist(pts[k - 1], pts[k]);
    if (len < 40) continue;
    // A chained lane can cross limit changes (Hosur trunk 80 into a 60
    // stretch): cruise is the length-weighted mean over its pieces.
    let cruiseSum = 0;
    for (const j of chain) {
      const q = pieces[j];
      let qLen = 0; for (let k = 1; k < q.pts.length; k++) qLen += dist(q.pts[k - 1], q.pts[k]);
      cruiseSum += qLen * cruise(q.kind, q.maxspeed);
    }
    const laneCruise = cruiseSum / len;
    // Vehicle-class bans (run 275): a chained lane carries a ban when a
    // majority of its length is on flagged carriageway, so ambient autos
    // never spawn on the NICE expressway and its scooters keep the night ban.
    let noAutoLen = 0, mcNightLen = 0, mcNight;
    for (const j of chain) {
      const q = pieces[j];
      let qLen = 0; for (let k = 1; k < q.pts.length; k++) qLen += dist(q.pts[k - 1], q.pts[k]);
      if (q.noAuto) noAutoLen += qLen;
      if (q.mcNight) { mcNightLen += qLen; mcNight = q.mcNight; }
    }
    const laneBans = { ...(noAutoLen > len / 2 ? { noAuto: true } : {}),
      ...(mcNightLen > len / 2 ? { mcNight } : {}) };
    // Motorcycle speed limit (run 277): where a majority of the chained
    // length carries maxspeed:motorcycle (RR ORR: 50 vs 60), scooters get
    // their own cruise — length-weighted, flagged pieces at 80% of the mc
    // limit with no expressway floor (the tag is deliberate, not stale),
    // the rest at ordinary cruise.
    let mcLen = 0, mcCruiseSum = 0;
    for (const j of chain) {
      const q = pieces[j];
      let qLen = 0; for (let k = 1; k < q.pts.length; k++) qLen += dist(q.pts[k - 1], q.pts[k]);
      if (q.mcSpeed) { mcLen += qLen; mcCruiseSum += qLen * Math.min(22, speed[q.kind] * 1.5, q.mcSpeed * 0.8 / 3.6); }
      else mcCruiseSum += qLen * cruise(q.kind, q.maxspeed);
    }
    const mcCruise = mcLen > len / 2 ? mcCruiseSum / len : 0;
    // Lanes: a one-way carriageway spreads its lanes over its width; a two-way road keeps them in its left half.
    const half = p.oneway ? p.w : p.w / 2, n = Math.max(1, Math.min(3, Math.round(half / 3.4))), lw = half / n;
    for (let k = 0; k < n; k++) {
      const off = p.w / 2 - lw * (k + 0.5); // k = 0 is the kerb-side (left) lane
      const line = resample(offset(pts, off), 4);
      // mcV scales with the lane like v (run 290): unscaled, a kerb lane's
      // mcV sat above its own v once the missing kerb lanes were restored.
      const laneMcV = mcCruise ? { mcV: r1(mcCruise * (1 - 0.1 * (n - 1 - k))) } : {};
      lanes.push({ kind: p.kind, ...laneBans, ...laneMcV, y: p.y, v: r1(laneCruise * (1 - 0.1 * (n - 1 - k))), every: spacing[p.kind] * (1 + 0.3 * k), len: Math.round(len), pts: line.map(q => [r1(q[0]), r1(q[1])]) });
    }
  }
  return { lanes };
}
