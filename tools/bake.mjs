// Bake the game's world pack: data/raw/{osm,terrain}.json + data/campus.json (+ local imagery for colours and trees)
// -> public/data/world.json, all in local metres (+x east, +z south, y up, origin y = 0).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { project, CAMPUS_WAY, BBOX } from './config.mjs';
import { openImagery } from './imagery.mjs';
import { r1, r2, hash, area, inside, segDist, simplify, bboxOf, centroid, arcPoly, orient, ellipsePoly } from './geo.mjs';
import { gradeTerrain, expandBuilding, makeInteriors, makeFeatures, makeProps, makeVehicles, makeNav, makeSpots, roadOverlap, LEVEL } from './bake-campus.mjs';

const osm = JSON.parse(readFileSync('data/raw/osm.json', 'utf8'));
const rawTerrain = JSON.parse(readFileSync('data/raw/terrain.json', 'utf8'));
const campus = JSON.parse(readFileSync('data/campus.json', 'utf8'));
const img = openImagery(19);
if (!img) console.warn('! no imagery in data/raw/imagery/19: roof colours and trees fall back to defaults');

function ring(geom, eps = 0.4) {
  let pts = geom.map(p => project(p.lat, p.lon));
  if (pts.length > 1 && Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]) < 0.01) pts.pop();
  pts.push(pts[0]); pts = simplify(pts, eps); pts.pop();
  if (pts.length < 3) return null;
  return orient(pts.map(([x, z]) => [r2(x), r2(z)]));
}
const line = (geom, eps = 0.5) => simplify(geom.map(p => project(p.lat, p.lon)), eps).map(([x, z]) => [r2(x), r2(z)]);

// ---------- terrain: smooth, re-zero, grade ----------
const T = { ...rawTerrain };
{
  const { nx, nz, h } = rawTerrain, s = new Array(h.length);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    let sum = 0, w = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
      const k = di || dj ? 1 : 2; sum += h[jj * nx + ii] * k; w += k;
    }
    s[j * nx + i] = sum / w;
  }
  T.h = s;
}
// Exactly the client's height function: triangles split along the (i,j)-(i+1,j+1) diagonal.
function heightAt(x, z) {
  const { x0, z0, step, nx, nz, h } = T;
  let gx = (x - x0) / step, gz = (z - z0) / step;
  gx = Math.max(0, Math.min(nx - 1.001, gx)); gz = Math.max(0, Math.min(nz - 1.001, gz));
  const i = Math.floor(gx), j = Math.floor(gz), u = gx - i, v = gz - j;
  const a = h[j * nx + i], b = h[j * nx + i + 1], c = h[(j + 1) * nx + i], d = h[(j + 1) * nx + i + 1];
  return u >= v ? a + (b - a) * u + (d - b) * v : a + (d - c) * u + (c - a) * v;
}
const zero = heightAt(0, 0);
T.h = T.h.map(v => v - zero);
const pads = gradeTerrain(T, campus.grade ?? [], heightAt);

// ---------- index OSM ----------
const ways = osm.elements.filter(e => e.type === 'way' && e.geometry && e.tags);
const rels = osm.elements.filter(e => e.type === 'relation' && e.tags && e.members);
const removed = new Set(campus.remove);
function relRings(rel) {
  const segs = rel.members.filter(m => m.type === 'way' && m.role !== 'inner' && m.geometry).map(m => m.geometry.slice());
  const rings = [], key = p => `${p.lat.toFixed(7)},${p.lon.toFixed(7)}`;
  while (segs.length) {
    let cur = segs.shift();
    for (let guard = 0; guard < 500 && key(cur[0]) !== key(cur.at(-1)); guard++) {
      const k = key(cur.at(-1)); const i = segs.findIndex(s => key(s[0]) === k || key(s.at(-1)) === k);
      if (i < 0) break; const s = segs.splice(i, 1)[0];
      cur = cur.concat(key(s[0]) === k ? s.slice(1) : s.reverse().slice(1));
    }
    rings.push(cur);
  }
  return rings;
}
const campusPts = ring(ways.find(w => w.id === CAMPUS_WAY).geometry, 0.5);
const inCampus = p => inside(p, campusPts);

// ---------- imagery sampling ----------
function sampleColor(pts, insetM = 1.2) {
  if (!img) return null;
  const [x0, z0, x1, z1] = bboxOf(pts), st = Math.max(0.6, Math.sqrt(Math.abs(area(pts))) / 30);
  const cols = [];
  for (let z = z0; z <= z1; z += st) for (let x = x0; x <= x1; x += st) {
    if (!inside([x, z], pts)) continue;
    let near = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) if (segDist([x, z], pts[j], pts[i]) < insetM) { near = true; break; }
    if (near) continue; const c = img.rgb(x, z); if (c) cols.push(c);
  }
  if (cols.length < 4) return null;
  const med = k => cols.map(c => c[k]).sort((a, b) => a - b)[cols.length >> 1];
  return '#' + [0, 1, 2].map(k => med(k).toString(16).padStart(2, '0')).join('');
}

// ---------- buildings ----------
const PALETTE = ['#ece4d4', '#efe9df', '#e8d9b0', '#e6c3a8', '#d7dcd8', '#d9e2cf', '#e9d1c4', '#dfe3e6', '#f0e6c8', '#cfd9dc'];
function guessLevels(t, id) {
  const lv = parseFloat(t['building:levels']); if (lv) return lv;
  switch (t.building) {
    case 'apartments': return 8 + (hash(id) % 6);
    case 'commercial': case 'office': return 4 + (hash(id) % 3);
    case 'hospital': return 6;
    case 'college': case 'university': return 5;
    case 'warehouse': case 'industrial': return 2;
    case 'roof': return 1;
    default: return 1 + (hash(id) % 3) + (hash(id >> 3) % 5 === 0 ? 1 : 0);
  }
}
const buildings = [], canopies = [];
const minUnder = pts => { const [cx, cz] = centroid(pts); let m = heightAt(cx, cz); for (const p of pts) m = Math.min(m, heightAt(p[0], p[1])); return m; };
for (const w of ways) {
  const t = w.tags;
  if (!t.building || t['building:part'] || removed.has(w.id)) continue;
  const o = campus.osm[w.id] ?? {};
  const pts = o.pts ? orient(o.pts) : ring(w.geometry); if (!pts || Math.abs(area(pts)) < 12) continue;
  if (t.building === 'roof') { canopies.push({ id: `osm${w.id}`, pts, h: 4, ridge: 'flat', color: sampleColor(pts) ?? '#9aa3a8' }); continue; }
  const levels = o.levels ?? guessLevels(t, w.id);
  const height = o.height ?? (parseFloat(t.height) || levels * LEVEL + 1.2);
  const padY = o.pad ? pads[o.pad] : undefined;
  const base = (padY ?? minUnder(pts)) - 0.3;
  buildings.push({
    id: `osm${w.id}`, name: o.name ?? t.name, pts, levels, h: r1(height), base: r2(base), padY,
    style: o.style ?? (t.building === 'industrial' || t.building === 'warehouse' ? 'shed' : 'plain'),
    wall: o.wall ?? PALETTE[hash(w.id) % PALETTE.length],
    roof: sampleColor(pts) ?? '#a9a49c', solar: !!o.solar, parapet: height > 6,
    campus: !!o.campus || inCampus(centroid(pts)),
  });
}
for (const b of campus.buildings) {
  const pts = orient(b.pts ? b.pts.map(([x, z]) => [x, z]) : arcPoly(b.arc));
  const padY = b.pad ? pads[b.pad] : undefined;
  for (const band of expandBuilding({ ...b, pts }, padY, minUnder(pts))) {
    buildings.push({ ...band, padY, roof: sampleColor(band.pts) ?? '#8f8a84' });
  }
}
for (const c of campus.canopies) canopies.push({ ...c, pts: orient(c.pts), base: r2(heightAt(...centroid(c.pts))) });
for (const c of canopies) c.base ??= r2(heightAt(...centroid(c.pts)));

// ---------- interiors (mutates ground-floor bands: doors + open) ----------
const interior = makeInteriors(campus.interiors ?? [], buildings, pads);

// ---------- roads, rails, elevated decks ----------
const ROAD_W = { motorway: 11, trunk: 10, primary: 9, secondary: 8, tertiary: 7, motorway_link: 7, trunk_link: 7, tertiary_link: 6, unclassified: 6, residential: 5.5, service: 4.5, living_street: 5, track: 3, footway: 2, path: 1.5, pedestrian: 4, steps: 2, cycleway: 2 };
const roads = [], decks = [];
for (const w of ways) {
  const t = w.tags;
  if (t.highway && ROAD_W[t.highway] && t.area !== 'yes') {
    const lanes = parseFloat(t.lanes);
    const width = lanes && /motorway|trunk|primary|secondary|tertiary/.test(t.highway) ? Math.max(ROAD_W[t.highway] * 0.6, lanes * 3.3 + 1) : ROAD_W[t.highway];
    const pts = line(w.geometry);
    const layer = parseInt(t.layer ?? '0', 10);
    if (t.bridge && layer >= 1 && /motorway|trunk|primary/.test(t.highway)) decks.push({ kind: 'road', w: r1(width), y: layer >= 2 ? 14 : 9, pts, name: t.alt_name ?? t.name });
    else if (!t.tunnel) roads.push({ kind: t.highway, w: r1(width), pts, unpaved: /unpaved|dirt|ground|gravel|sand/.test(t.surface ?? '') || t.highway === 'track', name: t.name, campus: pts.some(inCampus) });
  }
  if (t.railway && /subway|light_rail|rail/.test(t.railway) && t.bridge) decks.push({ kind: 'rail', w: 9, y: 15, pts: line(w.geometry), name: t.name });
}

// A road stops at a wall. Drop every span whose centreline runs through a building so the carriageway
// is not painted, pathed or planted through the footprint.
function clipPolyline(pts, blockers) {
  const parts = [];
  let cur = null;
  const flush = () => { if (cur && cur.length > 1) parts.push(cur); cur = null; };
  const blocked = p => blockers.some(poly => inside(p, poly));
  const hit = (a, b, c, d) => {
    const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1];
    const den = rx * sz - rz * sx; if (Math.abs(den) < 1e-9) return null;
    const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / den;
    const u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / den;
    return t >= -1e-4 && t <= 1 + 1e-4 && u >= -1e-4 && u <= 1 + 1e-4 ? Math.min(1, Math.max(0, t)) : null;
  };
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], ts = [0, 1];
    for (const poly of blockers) for (let k = 0; k < poly.length; k++) { const t = hit(a, b, poly[k], poly[(k + 1) % poly.length]); if (t !== null) ts.push(t); }
    ts.sort((p, q) => p - q);
    const u = []; for (const t of ts) if (!u.length || t - u.at(-1) > 1e-4) u.push(t);
    for (let k = 0; k < u.length - 1; k++) {
      const t0 = u[k], t1 = u[k + 1]; if (t1 - t0 < 1e-3) continue;
      const at = t => [r2(a[0] + (b[0] - a[0]) * t), r2(a[1] + (b[1] - a[1]) * t)];
      if (blocked(at((t0 + t1) / 2))) { flush(); continue; }
      const p0 = at(t0), p1 = at(t1);
      if (!cur) cur = [p0];
      else if (Math.hypot(cur.at(-1)[0] - p0[0], cur.at(-1)[1] - p0[1]) > 0.2) { flush(); cur = [p0]; }
      cur.push(p1);
    }
  }
  flush();
  return parts.filter(line => line.reduce((s, p, i) => i ? s + Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) : 0, 0) > 3);
}
{
  const blockers = buildings.map(b => b.pts);
  const kept = [];
  for (const r of roads) for (const pts of clipPolyline(r.pts, blockers)) kept.push({ ...r, pts });
  roads.length = 0; roads.push(...kept);
}

// ---------- areas ----------
function areaKind(t) {
  if (t.leisure === 'pitch') return t.sport === 'cricket' || t.sport === 'soccer' || t.surface === 'grass' ? 'field' : 'court';
  if (t.leisure === 'swimming_pool') return 'pool';
  if (t.natural === 'water' || t.water || t.landuse === 'basin' || t.landuse === 'reservoir') return 'water';
  if (t.natural === 'wetland') return 'wetland';
  if (t.amenity === 'parking' || t.amenity === 'motorcycle_parking') return 'parking';
  if (/grass|recreation_ground|village_green|meadow/.test(t.landuse ?? '') || /park|garden|playground/.test(t.leisure ?? '')) return 'grass';
  if (t.landuse === 'forest' || t.natural === 'wood' || t.landuse === 'orchard') return 'wood';
  if (/scrub|heath|grassland/.test(t.natural ?? '')) return 'scrub';
  if (t.landuse === 'farmland') return 'farm';
  if (/construction|brownfield|landfill/.test(t.landuse ?? '') || /bare_rock|sand/.test(t.natural ?? '')) return 'bare';
  if (/residential|commercial|retail|industrial/.test(t.landuse ?? '')) return 'urban';
  return null;
}
const ORDER = { urban: 0, farm: 1, bare: 1, scrub: 2, wood: 3, grass: 4, wetland: 5, parking: 6, pave: 6, field: 7, court: 8, plaza: 9, water: 9, pool: 10 };
const areas = [];
for (const w of ways) {
  const k = areaKind(w.tags); if (!k) continue;
  const g = w.geometry; if (g.length < 4) continue;
  const pts = ring(g, 0.5); if (pts && Math.abs(area(pts)) > 20) areas.push({ kind: k, pts, name: w.tags.name });
}
for (const r of rels) {
  const k = areaKind(r.tags); if (!k) continue;
  for (const g of relRings(r)) { const pts = ring(g, 0.5); if (pts && Math.abs(area(pts)) > 20) areas.push({ kind: k, pts, name: r.tags.name }); }
}

// ---------- campus features (theatre, plaza, pool, garden) ----------
const features = makeFeatures(campus, pads, heightAt);
for (const p of features.paint) areas.push({ kind: p.kind, pts: p.pts });
// A paved apron around the main block and Pixel Park so they don't sit in dry grass.
areas.push({ kind: 'pave', pts: [[-92, -60], [62, -60], [62, 50], [-92, 50]] });
areas.sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || Math.abs(area(b.pts)) - Math.abs(area(a.pts)));

// ---------- trees from imagery canopy ----------
const [bx0, bz0] = project(BBOX.north, BBOX.west), [bx1, bz1] = project(BBOX.south, BBOX.east);
const trees = [];
// No trees in the courtyard (theatre + stage), on the plaza, pool, garden or under canopies.
const keepClear = [...features.paint.map(p => p.pts), ...(features.water ?? []).map(w => w.pts), [[-60, -26], [21, -26], [21, 12], [-60, 12]], ...canopies.map(c => c.pts)];
if (campus.sunken) { const s = campus.sunken, f = 1 + s.tiers * 0.12 + 0.15; keepClear.push(ellipsePoly(s.c, s.rx * f, s.rz * f, s.rot, 24)); }
if (img) {
  const C = 1.0, nx = Math.floor((bx1 - bx0) / C), nz = Math.floor((bz1 - bz0) / C);
  const canopy = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = bx0 + (i + 0.5) * C, z = bz0 + (j + 0.5) * C;
    let r = 0, g = 0, b = 0, n = 0;
    for (const [dx, dz] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) { const c = img.rgb(x + dx, z + dz); if (c) { r += c[0]; g += c[1]; b += c[2]; n++; } }
    if (!n) continue; r /= n; g /= n; b /= n;
    const exg = 2 * g - r - b, lum = 0.3 * r + 0.59 * g + 0.11 * b;
    if (exg > 16 && lum < 92 && g >= r) canopy[j * nx + i] = 1;
  }
  const block = (pts, pad = 0) => { const [x0, z0, x1, z1] = bboxOf(pts); for (let j = Math.max(0, Math.floor((z0 - pad - bz0) / C)); j <= Math.min(nz - 1, Math.ceil((z1 + pad - bz0) / C)); j++) for (let i = Math.max(0, Math.floor((x0 - pad - bx0) / C)); i <= Math.min(nx - 1, Math.ceil((x1 + pad - bx0) / C)); i++) if (inside([bx0 + (i + 0.5) * C, bz0 + (j + 0.5) * C], pts)) canopy[j * nx + i] = 0; };
  for (const b of buildings) block(b.pts);
  for (const p of keepClear) block(p);
  for (const a of areas) if (/water|field|court|pool|parking/.test(a.kind)) block(a.pts);
  for (const r of roads) for (let s = 1; s < r.pts.length; s++) {
    const foot = /footway|path|steps|cycleway/.test(r.kind);
    const [a, b] = [r.pts[s - 1], r.pts[s]], half = r.w / 2 + (foot ? 0.4 : 1.6);
    const [x0, z0, x1, z1] = bboxOf([a, b]);
    for (let j = Math.max(0, Math.floor((z0 - half - bz0) / C)); j <= Math.min(nz - 1, Math.ceil((z1 + half - bz0) / C)); j++)
      for (let i = Math.max(0, Math.floor((x0 - half - bx0) / C)); i <= Math.min(nx - 1, Math.ceil((x1 + half - bx0) / C)); i++)
        if (segDist([bx0 + (i + 0.5) * C, bz0 + (j + 0.5) * C], a, b) < half) canopy[j * nx + i] = 0;
  }
  const dist = new Float32Array(nx * nz).fill(0);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (canopy[j * nx + i]) dist[j * nx + i] = Math.min(i > 0 ? dist[j * nx + i - 1] + 1 : 1, j > 0 ? dist[(j - 1) * nx + i] + 1 : 1);
  for (let j = nz - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) if (canopy[j * nx + i]) dist[j * nx + i] = Math.min(dist[j * nx + i], i < nx - 1 ? dist[j * nx + i + 1] + 1 : 1, j < nz - 1 ? dist[(j + 1) * nx + i] + 1 : 1);
  const cells = []; for (let k = 0; k < nx * nz; k++) if (canopy[k] && dist[k] >= 1.5) cells.push(k);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = cells.length - 1; k > 0; k--) { const m = Math.floor(rnd() * (k + 1)); [cells[k], cells[m]] = [cells[m], cells[k]]; }
  cells.sort((a, b) => dist[b] - dist[a]);
  const G = 8, grid = new Map(), gk = (x, z) => `${Math.floor(x / G)},${Math.floor(z / G)}`;
  for (const k of cells) {
    const i = k % nx, j = (k / nx) | 0, x = bx0 + (i + 0.5) * C + (rnd() - 0.5) * C, z = bz0 + (j + 0.5) * C + (rnd() - 0.5) * C;
    const r = Math.min(7, Math.max(2.2, dist[k] * C * 0.9));
    if (roadOverlap(x, z, roads, 0.8) || buildings.some(b => inside([x, z], b.pts))) continue;
    let ok = true;
    for (let dz = -1; dz <= 1 && ok; dz++) for (let dx = -1; dx <= 1 && ok; dx++) for (const t of grid.get(`${Math.floor(x / G) + dx},${Math.floor(z / G) + dz}`) ?? []) if (Math.hypot(t[0] - x, t[1] - z) < (t[2] + r) * 0.72) { ok = false; break; }
    if (!ok) continue;
    const t = [r1(x), r1(z), r1(r), hash(k) % 4];
    trees.push(t); const key = gk(x, z); if (!grid.has(key)) grid.set(key, []); grid.get(key).push(t);
  }
}
for (const p of campus.palms) {
  const [ax, az] = p.from, [bx, bz] = p.to, L = Math.hypot(bx - ax, bz - az);
  for (let d = 0; d <= L; d += p.every) {
    let x = ax + ((bx - ax) * d) / L, z = az + ((bz - az) * d) / L;
    // Palms were drawn down the middle of the south and east drives. Walk each one onto the verge.
    for (let n = 0; n < 4; n++) {
      const hit = roadOverlap(x, z, roads, 1.6);
      if (!hit) break;
      x += hit.nx * (hit.pen + 0.25); z += hit.nz * (hit.pen + 0.25);
    }
    if (roadOverlap(x, z, roads, 0.4) || buildings.some(b => inside([x, z], b.pts))) continue;
    trees.push([r1(x), r1(z), 2.6, 9]);
  }
}

// ---------- props, vehicles, nav, crowd spots ----------
const world0 = { buildings, roads };
const props = makeProps(campus, world0, heightAt, campusPts);
// The sunken garden is a stepped bowl. A bike left in it cannot be ridden out.
const sunkenPoly = campus.sunken ? ellipsePoly(campus.sunken.c, campus.sunken.rx * (1 + campus.sunken.tiers * 0.12 + 0.15), campus.sunken.rz * (1 + campus.sunken.tiers * 0.12 + 0.15), campus.sunken.rot, 24) : null;
const blockedAt = (x, z) => (sunkenPoly && inside([x, z], sunkenPoly)) || buildings.some(b => inside([x, z], b.pts) && b.base + b.h > heightAt(x, z) + 1) || trees.some(t => Math.hypot(t[0] - x, t[1] - z) < 0.9 && t[3] !== 9 ? false : false);
const vehicles = makeVehicles(campus, blockedAt);
const nav = makeNav({ roads }, interior, campusPts);
// A path that crosses a compound wall is not a way through. Drop those edges so students route through the gates.
{
  const tall = [...features.walls, ...props.walls].filter(w => w[4] - w[5] > 1.2);
  const cuts = (a, b, c, d) => {
    const r0 = b[0] - a[0], r1 = b[1] - a[1], s0 = d[0] - c[0], s1 = d[1] - c[1];
    const den = r0 * s1 - r1 * s0; if (Math.abs(den) < 1e-9) return false;
    const t = ((c[0] - a[0]) * s1 - (c[1] - a[1]) * s0) / den;
    const u = ((c[0] - a[0]) * r1 - (c[1] - a[1]) * r0) / den;
    return t > 0.04 && t < 0.96 && u > 0.04 && u < 0.96;
  };
  nav.edges = nav.edges.filter(([i, j]) => !tall.some(w => cuts(nav.nodes[i], nav.nodes[j], [w[0], w[1]], [w[2], w[3]])));
}
const spots = makeSpots(campus, interior, heightAt, pads.core);

// ---------- places ----------
const places = [];
for (const p of campus.places) places.push({ name: p.name, rank: p.rank, pts: p.arc ? arcPoly(p.arc) : p.pts });
const seen = new Set(places.map(p => p.name));
for (const b of buildings) if (b.name && b.campus && !seen.has(b.name) && !b.group) { places.push({ name: b.name, rank: 1, pts: b.pts }); seen.add(b.name); }
for (const a of areas) if (a.name && !seen.has(a.name) && /field|court|water|wetland|grass/.test(a.kind)) { places.push({ name: a.name, rank: a.kind === 'field' ? 1 : 2, pts: a.pts }); seen.add(a.name); }
places.push({ name: 'PES University, EC Campus', rank: 4, pts: campusPts });

// ---------- write ----------
const world = {
  v: 2,
  bounds: [r1(bx0), r1(bz0), r1(bx1), r1(bz1)],
  terrain: { x0: T.x0, z0: T.z0, step: T.step, nx: T.nx, nz: T.nz, h: T.h.map(v => Math.round(v * 100) / 100) },
  pads, campus: campusPts,
  buildings: buildings.map(({ padY, _doors, ...b }) => b), canopies, roads, decks, areas, trees, places,
  interior: { floors: [...interior.floors, ...features.floors], walls: interior.walls, furn: interior.furn, lights: interior.lights, fans: interior.fans, signs: interior.signs, lifts: interior.lifts ?? [] },
  features: { prims: [...features.prims, ...props.prims], water: features.water, walls: [...features.walls, ...props.walls], lamps: props.lamps, signs: props.signs, trunks: props.trunks },
  vehicles, nav, spots,
  spawn: { ...campus.spawn, y: r2(heightAt(campus.spawn.x, campus.spawn.z)) }, flyby: campus.flyby,
  credits: 'Map data (c) OpenStreetMap contributors (ODbL). Elevation: AWS Terrain Tiles (SRTM, Copernicus). Tree positions and roof colours derived from Esri World Imagery.',
};
mkdirSync('public/data', { recursive: true });
const json = JSON.stringify(world);
writeFileSync('public/data/world.json', json);
console.log(`world.json ${(json.length / 1024).toFixed(0)} KB (gzip ${(gzipSync(json).length / 1024).toFixed(0)} KB): ${buildings.length} buildings, ${canopies.length} canopies, ${roads.length} roads, ${areas.length} areas, ${trees.length} trees`);
console.log(`  interiors: ${interior.floors.length} floors, ${interior.walls.length} walls, ${interior.furn.length} furniture, ${interior.lights.length} lights, ${interior.fans.length} fans`);
console.log(`  props: ${world.features.prims.length} prims, ${props.lamps.length} street lights; vehicles: ${vehicles.length}; nav: ${nav.nodes.length} nodes / ${nav.edges.length} edges; spots: ${spots.length}; pads ${JSON.stringify(pads)}`);
