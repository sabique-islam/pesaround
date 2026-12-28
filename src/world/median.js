// Hosur Road median barrier centreline, derived from the baked trunk
// carriageway pair (run 174). Satellite check (Esri z19, 2026-12-28):
// the median between Beratena Agrahara and Electronic City is a
// continuous concrete barrier — there are no informal median breaks.
// The only at-grade crossings are the Hewlett Packard Avenue junction
// connectors south of Electronic City station and the Beratena
// service-road crossing at the station's north end, both present as
// baked connector roads. So: barrier along the midpoint between the
// two one-way trunk centrelines, with a gap wherever a non-trunk
// carriageway crosses that midpoint. Never invent a break.

const STEP = 6;          // metres between centreline samples
const MAX_SEP = 26;      // carriageway centrelines further apart than this are not a pair
const CROSS = 5;         // a connector centreline this close to the midpoint opens a gap
// Named gap the connector rule cannot see: the Beratena Agrahara station-end
// turnaround, where the OSM trunk_link (-793,-361) and the station service
// loop let traffic turn around the north end of the station. Satellite is
// inconclusive under the flyover there; OSM graph evidence wins, and the
// racing circuit's north turnaround uses it. Everywhere else the barrier
// is continuous — no informal breaks exist on this stretch.
const GAP_EXCEPTIONS = [{ x: -723, z: -285, r: 14, why: 'Beratena station-end turnaround (OSM trunk_link + service loop)' }];

function segmentsOf(roads, pred) {
  const out = [];
  for (const r of roads) {
    if (!pred(r)) continue;
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1], b = r.pts[i];
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
      if (l > 0.5) out.push({ a, b, dx: dx / l, dz: dz / l, l, w: r.w });
    }
  }
  return out;
}

function distToSeg(x, z, s) {
  const t = Math.max(0, Math.min(1, ((x - s.a[0]) * s.dx + (z - s.a[1]) * s.dz) / s.l));
  const cx = s.a[0] + s.dx * s.l * t, cz = s.a[1] + s.dz * s.l * t;
  return { d: Math.hypot(x - cx, z - cz), cx, cz };
}

function medianSamples(world) {
  const roads = world.roads ?? [];
  const trunk = segmentsOf(roads, r => r.kind === 'trunk' && r.name === 'Hosur Road' && r.oneway);
  if (!trunk.length) return [];
  const connectors = segmentsOf(roads, r =>
    !/footway|path|steps|cycleway/.test(r.kind) && !(r.kind === 'trunk' && r.name === 'Hosur Road'));
  // Sample the south-east-bound carriageway only (dz > 0): one centreline,
  // not two. Each sample's opposite partner is the nearest trunk segment
  // travelling the other way.
  const samples = [];
  for (const s of trunk) {
    if (s.dz <= 0) continue;
    for (let d = 0; d <= s.l; d += STEP) {
      const x = s.a[0] + s.dx * d, z = s.a[1] + s.dz * d;
      let best = null, bestSeg = null;
      for (const o of trunk) {
        if (o.dx * s.dx + o.dz * s.dz > -0.7) continue;
        const n = distToSeg(x, z, o);
        if (!best || n.d < best.d) { best = n; bestSeg = o; }
      }
      if (!best || best.d > MAX_SEP || best.d < 6) { samples.push(null); continue; }
      const mx = (x + best.cx) / 2, mz = (z + best.cz) / 2;
      const crossed = connectors.some(c => distToSeg(mx, mz, c).d < CROSS)
        || GAP_EXCEPTIONS.some(g => Math.hypot(mx - g.x, mz - g.z) < g.r);
      // strip: unpaved width between the two carriageway edges at this sample
      samples.push({ x: mx, z: mz, gap: crossed, tx: s.dx, tz: s.dz,
        strip: best.d - (s.w + bestSeg.w) / 2 });
    }
    samples.push(null); // carriageway segment boundary: do not bridge it blindly
  }
  return samples;
}

/**
 * Median barrier segments for Hosur Road: runs of consecutive samples,
 * plus the gap centres where real connectors cross. Pure (no three.js)
 * so tools/accuracy-test.mjs can probe it in node.
 */
export function medianSegments(world) {
  const samples = medianSamples(world);
  const runs = [], gaps = [];
  let run = null, length = 0;
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i], q = samples[i + 1];
    if (p?.gap && (samples[i - 1]?.gap !== true)) gaps.push([p.x, p.z]);
    if (p && q && !p.gap && !q.gap && Math.hypot(q.x - p.x, q.z - p.z) < STEP * 2.2) {
      if (!run) { run = [p]; runs.push(run); }
      run.push(q);
      length += Math.hypot(q.x - p.x, q.z - p.z);
    } else run = null;
  }
  return { runs: runs.filter(r => r.length > 1), gaps, length };
}

/**
 * Paved aprons across the median strip at each real gap (run 180): in
 * real life both crossings are asphalt junction mouths, but the baked
 * connector ribbons cover only part of the strip (HP Avenue) or none of
 * it (Beratena turnaround, 6.9 m of grass between carriageway edges).
 * One merged rectangle per crossing: along-road length covers the whole
 * gap span plus a sample step to each barrier end, across width covers
 * the strip plus 1 m overlap under each carriageway edge. Rectangles
 * whose centres lie within 30 m merge (the HP junction samples as three
 * close gap starts). Pure, like medianSegments.
 */
export function medianAprons(world) {
  const spans = [];
  let span = null;
  for (const p of medianSamples(world)) {
    if (p?.gap) { if (!span) { span = []; spans.push(span); } span.push(p); }
    else span = null;
  }
  const rects = spans.map(span => {
    const mid = span[Math.floor(span.length / 2)];
    const along = span.reduce((m, p) =>
      Math.max(m, Math.abs((p.x - mid.x) * mid.tx + (p.z - mid.z) * mid.tz)), 0) * 2 + STEP * 2;
    const across = Math.max(...span.map(p => p.strip)) + 2;
    return { x: mid.x, z: mid.z, tx: mid.tx, tz: mid.tz, along, across };
  });
  const merged = [];
  for (const r of rects) {
    const m = merged.find(o => Math.hypot(o.x - r.x, o.z - r.z) < 30);
    if (!m) { merged.push({ ...r }); continue; }
    // extend m along its axis to cover r's centre, keep the wider strip
    const d = Math.abs((r.x - m.x) * m.tx + (r.z - m.z) * m.tz);
    m.along = Math.max(m.along, d * 2 + r.along);
    m.across = Math.max(m.across, r.across);
  }
  return merged;
}
