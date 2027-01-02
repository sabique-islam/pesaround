// Bake a campus's world pack: data/<campus>/raw/{osm,terrain}.json + data/<campus>/campus.json (+ local imagery for colours and trees)
// -> public/data/<campus>/world.json, all in local metres (+x east, +z south, y up, origin y = 0).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { makeTraffic } from './traffic.mjs';
import { gzipSync } from 'node:zlib';
import { project, CAMPUS_WAY, BBOX, DATA, RAW, OUT_DIR, WORLD } from './config.mjs';
import { openImagery } from './imagery.mjs';
import { r1, r2, hash, area, inside, segDist, simplify, bboxOf, centroid, arcPoly, orient, ellipsePoly } from './geo.mjs';
import { applyFrames } from './frames.mjs';
import { gradeTerrain, expandBuilding, makeInteriors, makeFeatures, makeProps, makeVehicles, makeNav, makeSpots, roadOverlap, LEVEL } from './bake-campus.mjs';

const osm = JSON.parse(readFileSync(`${RAW}/osm.json`, 'utf8'));
const rawTerrain = JSON.parse(readFileSync(`${RAW}/terrain.json`, 'utf8'));
const campus = applyFrames(JSON.parse(readFileSync(`${DATA}/campus.json`, 'utf8')));
const img = openImagery(19);
// Without imagery, reuse roof colours and imagery trees from an earlier bake (PES_CARRY=path/to/world.json).
const carry = !img && process.env.PES_CARRY ? JSON.parse(readFileSync(process.env.PES_CARRY, 'utf8')) : null;
const carryRoof = new Map([...(carry?.buildings ?? []), ...(carry?.canopies ?? [])].map(b => [b.id, b.roof ?? b.color]));
if (!img) console.warn(carry ? `! no imagery: carrying roof colours and trees from ${process.env.PES_CARRY}` : `! no imagery in ${RAW}/imagery/19: roof colours and trees fall back to defaults`);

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
// Buildings around campus traced by hand from satellite imagery; its drop list retires the OSM ways they replace.
const sur = (() => { try { return JSON.parse(readFileSync(`${DATA}/surroundings.json`, 'utf8')); } catch { return null; } })();
const removed = new Set([...campus.remove, ...(sur?.drop ?? [])]);
function relRings(rel, role) {
  const segs = rel.members.filter(m => m.type === 'way' && m.geometry
    && (role ? m.role === role : m.role !== 'inner')).map(m => m.geometry.slice());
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
// The campus outline: an OSM way (config campusWay), or one traced by hand in campus.json "boundary".
const campusPts = campus.boundary ? orient(campus.boundary.map(([x, z]) => [x, z])) : ring(ways.find(w => w.id === CAMPUS_WAY).geometry, 0.5);
const inCampus = p => inside(p, campusPts);

// ---------- imagery sampling ----------
function sampleColor(pts, insetM = 1.2, id) {
  if (!img) return carryRoof.get(id) ?? null;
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
  // roof:shape is real data (run 248): the NICE toll canopies are hipped, not flat slabs.
  if (t.building === 'roof') { canopies.push({ id: `osm${w.id}`, pts, h: 4, ridge: t['roof:shape'] === 'hipped' ? 'hip' : 'flat', color: sampleColor(pts, 1.2, `osm${w.id}`) ?? '#9aa3a8' }); continue; }
  const levels = o.levels ?? guessLevels(t, w.id);
  const height = o.height ?? (parseFloat(t.height) || levels * LEVEL + 1.2);
  const padY = o.pad ? pads[o.pad] : undefined;
  const base = (padY ?? minUnder(pts)) - 0.3;
  buildings.push({
    id: `osm${w.id}`, name: o.name ?? t.name, pts, levels, h: r1(height), base: r2(base), padY,
    style: o.style ?? (t.building === 'industrial' || t.building === 'warehouse' ? 'shed' : 'plain'),
    wall: o.wall ?? PALETTE[hash(w.id) % PALETTE.length],
    roof: o.roofColor ?? sampleColor(pts, 1.2, `osm${w.id}`) ?? '#a9a49c', solar: !!o.solar, parapet: height > 6,
    campus: !!o.campus || inCampus(centroid(pts)),
  });
}
for (const b of campus.buildings) {
  const pts = orient(b.pts ? b.pts.map(([x, z]) => [x, z]) : arcPoly(b.arc));
  const padY = b.pad ? pads[b.pad] : undefined;
  for (const band of expandBuilding({ ...b, pts }, padY, minUnder(pts))) {
    buildings.push({ ...band, padY, roof: b.roofColor ?? sampleColor(band.pts, 1.2, band.id) ?? '#8f8a84' });
  }
}
if (sur) {
  const traced = sur.buildings.filter(s => s.id.startsWith('tr-')).map(s => s.pts);
  // An OSM outline that sits inside a traced building is the same building drawn worse: keep the trace.
  for (let i = buildings.length - 1; i >= 0; i--) {
    const b = buildings[i];
    if (!b.campus && b.id.startsWith('osm') && traced.some(t => inside(centroid(b.pts), t))) buildings.splice(i, 1);
  }
  // The campus outline is hand-traced and every campus building in it is curated: extra house outlines never stand inside it.
  sur.buildings.forEach((s, i) => {
    if (inCampus(centroid(s.pts))) return;
    const pts = orient(s.pts), height = s.levels * LEVEL + 1.2;
    buildings.push({
      id: s.id, name: s.name, pts, levels: s.levels, h: r1(height), base: r2(minUnder(pts) - 0.3), style: s.style ?? 'plain',
      wall: s.wall ?? PALETTE[hash(i * 7919 + 13) % PALETTE.length], roof: s.roof ?? '#a9a49c', solar: false, parapet: height > 6, campus: false,
    });
  });
}
// Buildings mapped as multipolygon relations (run 245): the way loop above never saw them, so EC's
// 13-level apartment block (relation 3188402, courtyard inner ring) and its western neighbour
// (19652583, two light wells) stood missing entirely — 0% covered. Inner rings become `holes`
// (courtyard stays open ground). A relation whose footprint is already mostly standing as hand
// traces (RR college/E-Block/Clematis/Microsoft Lab, 61-87% covered joined) is skipped, and a
// parking deck (RR 9604126) bakes as parking paint via its amenity tag, never as a solid block.
// Member ways are arcs, not rings (run 289): every RR outer ring is two ways meeting end to end,
// so segments join by endpoint (relRings) before area/coverage — reading each arc as a chord-closed
// polygon baked Microsoft Lab's 65 m2 arc as a bogus sliver in a fresh bake.
for (const rel of rels) {
  const t = rel.tags;
  if (!t.building || t.building === 'roof' || t.building === 'parking' || removed.has(rel.id)) continue;
  const outerRings = relRings(rel, 'outer')
    .map(g => ring(g)).filter(p => p && Math.abs(area(p)) >= 12);
  const innerRings = relRings(rel, 'inner')
    .map(g => ring(g)).filter(p => p && Math.abs(area(p)) >= 4);
  let added = 0;
  for (const pts of outerRings) {
    const holes = innerRings.filter(h => inside(centroid(h), pts));
    // Coverage on a 2 m grid: skip footprints a hand trace already stands on.
    const [x0, z0, x1, z1] = bboxOf(pts);
    const near = buildings.filter(b => { const [a, c, d, e] = bboxOf(b.pts); return a < x1 && d > x0 && c < z1 && e > z0; });
    let tot = 0, cov = 0;
    for (let x = x0 + 1; x < x1; x += 2) for (let z = z0 + 1; z < z1; z += 2) {
      if (!inside([x, z], pts) || holes.some(h => inside([x, z], h))) continue;
      tot++; if (near.some(b => inside([x, z], b.pts))) cov++;
    }
    if (!tot || cov / tot > 0.5) continue;
    const levels = guessLevels(t, rel.id);
    const height = parseFloat(t.height) || levels * LEVEL + 1.2;
    buildings.push({
      id: added ? `osm${rel.id}-${added + 1}` : `osm${rel.id}`, name: t.name, pts,
      ...(holes.length ? { holes } : {}), levels, h: r1(height), base: r2(minUnder(pts) - 0.3),
      style: t.building === 'industrial' || t.building === 'warehouse' ? 'shed' : 'plain',
      wall: PALETTE[hash(rel.id) % PALETTE.length],
      roof: sampleColor(pts, 1.2, `osm${rel.id}`) ?? '#a9a49c', solar: false, parapet: height > 6,
      campus: inCampus(centroid(pts)),
    });
    added++;
  }
}
// Blender parts placed by the campus data (tools/blender/<model>.py): ['kit', model, part, x, y, z, rot, sx, sy, sz].
// { fins: id, spacing } stands a fin on every bay of a building's walls; { part: 'bridge', from, to, level } spans two
// points at a floor level; anything else sits at x, z on the ground, or on the roof of building `on`.
const kits = [];
for (const k of campus.kits ?? []) {
  const model = k.model ?? 'ringroad';
  const roofOf = id => { const b = buildings.find(b => b.id === id); if (!b) throw new Error(`kit: no building ${id}`); return b; };
  if (k.fins) {
    const b = roofOf(k.fins), pts = orient(b.pts), s = k.spacing ?? 1.5, y = b.base + 0.3, h = b.base + b.h - 1.1 - y + (k.above ?? 0.6);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], c = pts[(i + 1) % pts.length], len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (len < (k.minEdge ?? 3)) continue;
      const nx = (c[1] - a[1]) / len, nz = -(c[0] - a[0]) / len, n = Math.max(1, Math.round(len / s));
      for (let j = 0; j < n; j++) {
        const t = (j + 0.5) / n, x = a[0] + (c[0] - a[0]) * t + nx * 0.02, z = a[1] + (c[1] - a[1]) * t + nz * 0.02;
        kits.push(['kit', model, 'fin', r2(x), r2(y), r2(z), r2(Math.atan2(nx, nz)), 1, r2(h), 1]);
      }
    }
  } else if (k.part === 'bridge') {
    const [ax, az] = k.from, [bx, bz] = k.to, len = Math.hypot(bx - ax, bz - az), mx = (ax + bx) / 2, mz = (az + bz) / 2;
    const ground = Math.max(heightAt(ax, az), heightAt(bx, bz));
    kits.push(['kit', model, 'bridge', r2(mx), r2(ground + 0.3 + (k.level ?? 1) * LEVEL), r2(mz), r2(Math.atan2(bz - az, bx - ax) * -1), r2(len), 1, 1]);
  } else {
    const y = k.on ? (b => b.base + b.h - 1.1)(roofOf(k.on)) : heightAt(k.x, k.z);
    kits.push(['kit', model, k.part, r2(k.x), r2(y + (k.y ?? 0)), r2(k.z), r2(k.rot ?? 0), k.sx ?? 1, k.sy ?? 1, k.sz ?? 1]);
  }
}
for (const c of campus.canopies) canopies.push({ ...c, pts: orient(c.pts), base: r2(heightAt(...centroid(c.pts))) });
for (const c of canopies) c.base ??= r2(heightAt(...centroid(c.pts)));

// ---------- interiors (mutates ground-floor bands: doors + open) ----------
const interior = makeInteriors(campus.interiors ?? [], buildings, pads);

// ---------- roads, rails, elevated decks ----------
// Ways such as the Yellow Line run for many kilometres. Keep only the part over the playable map.
const [limX0, limZ0] = project(BBOX.north, BBOX.west), [limX1, limZ1] = project(BBOX.south, BBOX.east);
const PAD = 40;
function clipSegRect(a, b, x0, z0, x1, z1) {
  let t0 = 0, t1 = 1;
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const pk = [-dx, dx, -dz, dz], qk = [a[0] - x0, x1 - a[0], a[1] - z0, z1 - a[1]];
  for (let i = 0; i < 4; i++) {
    if (Math.abs(pk[i]) < 1e-12) { if (qk[i] < 0) return null; }
    else {
      const t = qk[i] / pk[i];
      if (pk[i] < 0) { if (t > t1) return null; if (t > t0) t0 = t; }
      else { if (t < t0) return null; if (t < t1) t1 = t; }
    }
  }
  return [[a[0] + dx * t0, a[1] + dz * t0], [a[0] + dx * t1, a[1] + dz * t1]];
}
function clipPolylineRect(pts, x0, z0, x1, z1) {
  const parts = []; let cur = null;
  const flush = () => { if (cur && cur.length > 1) parts.push(cur.map(p => [r2(p[0]), r2(p[1])])); cur = null; };
  for (let i = 1; i < pts.length; i++) {
    const seg = clipSegRect(pts[i - 1], pts[i], x0, z0, x1, z1);
    if (!seg) { flush(); continue; }
    if (!cur) cur = [seg[0]];
    else if (Math.hypot(cur.at(-1)[0] - seg[0][0], cur.at(-1)[1] - seg[0][1]) > 0.4) { flush(); cur = [seg[0]]; }
    cur.push(seg[1]);
  }
  flush();
  return parts.filter(part => part.reduce((s, p, i) => i ? s + Math.hypot(p[0] - part[i - 1][0], p[1] - part[i - 1][1]) : 0, 0) > 3);
}
const ROAD_W = { motorway: 11, trunk: 10, primary: 9, secondary: 8, tertiary: 7, motorway_link: 7, trunk_link: 7, tertiary_link: 6, unclassified: 6, residential: 5.5, service: 4.5, living_street: 5, track: 3, footway: 2, path: 1.5, pedestrian: 4, steps: 2, cycleway: 2 };
const roads = [], decks = [];
for (const w of ways) {
  const t = w.tags;
  if (t.highway && ROAD_W[t.highway] && t.area !== 'yes') {
    const lanes = parseFloat(t.lanes);
    // Run 269: keep shoulder=left/right/both/no — paved width is lanes
    // plus a 1.5 m paved shoulder (IRC typical; OSM has no shoulder:width
    // here) per tagged side, so RR NICE shoulder=both is 10.0 m not the
    // generic 8.5, and EC shoulder=no ramps are 7.0 m lanes only.
    const shoulder = /^(left|right|both|no)$/.test(t.shoulder ?? '') ? { shoulder: t.shoulder } : {};
    const shoulderSides = t.shoulder === 'both' ? 2 : /^(left|right)$/.test(t.shoulder ?? '') ? 1 : 0;
    // NH44 trunk/motorway lanes are 3.5 m with paved shoulders (run 188 imagery
    // profiles: paved band ~2 m past the old 3.3 m-lane edges); other classes keep 3.3+1.
    // Run 273: service/residential join the lanes formula — a 2-lane EC
    // service road baked 4.5 m against a ~7.5 m imagery dark band, and
    // 2-lane residential rows baked 5.5 m. Campus service drives keep
    // their authored override below.
    const width = lanes && shoulder.shoulder
      ? lanes * 3.5 + 1.5 * shoulderSides
      : lanes && /motorway|trunk|primary|secondary|tertiary|service|residential/.test(t.highway)
        ? Math.max(ROAD_W[t.highway] * 0.6, /^(motorway|trunk)$/.test(t.highway) ? lanes * 3.5 + 1.5 : lanes * 3.3 + 1)
        : ROAD_W[t.highway];
    const layer = parseInt(t.layer ?? '0', 10);
    // Run 250: keep the paved surface OSM names — concrete NICE carriageways
    // and paving-stone footways stood asphalt-dark without it.
    const surf = /^(concrete|paving_stones)$/.test(t.surface ?? '') ? t.surface : null;
    // Run 252: keep lit=yes/no — the lit NICE motorway stood pitch black
    // because lamp generation never saw the tag; lit=no must stay dark.
    const lit = /^(yes|no)$/.test(t.lit ?? '') ? { lit: t.lit } : {};
    // Run 258: keep the posted limit (km/h) — traffic cruised at invented
    // class speeds (43 km/h on 80-limit Hosur Road) without it.
    const maxspeed = /^\d+$/.test(t.maxspeed ?? '') ? { maxspeed: +t.maxspeed } : {};
    // Run 260: keep restrictive access — ambient traffic drove a private
    // service loop beside Hosur Road and RR students cruised a private
    // residential street without it. Public values (yes/permissive) stay off.
    // Run 271: access=emergency joins the restrictive set — the RR
    // emergency-only motorway_link carried ambient traffic both ways.
    const access = /^(private|no|discouraged|emergency)$/.test(t.access ?? '') ? { access: t.access } : {};
    // Run 265: keep motor_vehicle=no/private when access does not already
    // restrict — a 352 m EC residential street bans motor vehicles with no
    // access tag, and student routes could take it as an ordinary road.
    const mv = !access.access && /^(no|private)$/.test(t.motor_vehicle ?? '') ? { mv: t.motor_vehicle } : {};
    // Run 263: keep sidewalk=no/separate — kerb + paver footpath was
    // generated both sides along 9.3 km of Hosur Road / campus service
    // OSM tags sidewalk=no; separate means the footway is its own way.
    const sidewalk = /^(no|separate)$/.test(t.sidewalk ?? '') ? { sidewalk: t.sidewalk } : {};
    // Run 271: keep lane_markings=no — EC NICE toll links (311 m) painted
    // full lane dashes and edge lines on unmarked carriageway without it.
    const markings = t.lane_markings === 'no' ? { markings: 'no' } : {};
    // Run 275: keep vehicle-class bans — auto_rickshaw=no (EC NICE, 20 rows)
    // and the motorcycle night ban (EC 23 + RR 23 rows) were dropped, so
    // ambient autos drove the NICE expressway and scooters ran it all
    // night. Only the clock-window conditional is a current ban; the
    // future-dated flyover conditional (2027 Sep 11) stays off.
    const mcCond = /^no @ \((\d{1,2}):00-(\d{1,2}):00\)$/.exec(t['motorcycle:conditional'] ?? '');
    const bans = { ...(t.auto_rickshaw === 'no' ? { noAuto: true } : {}),
      ...(mcCond ? { mcNight: [+mcCond[1], +mcCond[2]] } : {}) };
    // Run 277: keep maxspeed:motorcycle — RR Outer Ring Road limits
    // motorcycles to 50 against 60 for cars (12 rows); ambient scooters
    // cruised at full lane speed without it.
    const mcSpeed = /^\d+$/.test(t['maxspeed:motorcycle'] ?? '') ? { mcSpeed: +t['maxspeed:motorcycle'] } : {};
    // Run 262: keep destination signing — the NICE interchange had no
    // direction boards because destination* tags were dropped here.
    const dest = (t.destination || t['destination:ref'] || t['destination:street'])
      ? { dest: { ...(t.destination ? { to: t.destination.split(';') } : {}),
          ...(t['destination:ref'] ? { ref: t['destination:ref'] } : {}),
          ...(t['destination:street'] ? { street: t['destination:street'] } : {}),
          ...(t['destination:colour'] ? { colour: t['destination:colour'] } : {}) } }
      : {};
    const elevated = t.bridge && layer >= 1 && /motorway|trunk|primary/.test(t.highway);
    for (const pts of clipPolylineRect(line(w.geometry), limX0 - PAD, limZ0 - PAD, limX1 + PAD, limZ1 + PAD)) {
      if (elevated) decks.push({ kind: 'road', w: r1(width), y: layer >= 2 ? 14 : 9, pts, name: t.alt_name ?? t.name, ...(surf ? { surface: surf } : {}), ...lit, ...maxspeed, ...shoulder, ...dest, ...bans, ...mcSpeed, ...(t.oneway === 'yes' ? { oneway: true } : {}) });
      // Run 265: tunnel=yes is a real at-grade underpass (RR residential
      // under the NICE Expressway) — dropping it left a 42 m gap between
      // road ends meeting its portals. building_passage/culvert stay out.
      else if (!t.tunnel || t.tunnel === 'yes') {
        const road = { kind: t.highway, w: r1(t.highway === 'service' && pts.some(inCampus) ? (pts.reduce((a, q, i) => i ? a + Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) : 0, 0) > 140 ? 6.5 : 5.5) : width), pts, unpaved: /unpaved|dirt|ground|gravel|sand/.test(t.surface ?? '') || t.highway === 'track', ...(surf ? { surface: surf } : {}), ...lit, ...maxspeed, ...access, ...mv, ...sidewalk, ...shoulder, ...markings, ...dest, ...bans, ...mcSpeed, ...(t.tunnel === 'yes' ? { tunnel: true } : {}), name: t.name, campus: pts.some(inCampus), ...(t.oneway === 'yes' || t.junction === 'roundabout' ? { oneway: true } : {}) };
        // OSM maps some campus drives as one-way pairs where the ground has one carriageway; the authored cuts
        // drop the copy that runs over lawns and parking.
        const cut = (campus.roadCuts ?? []).filter(c => c.way === w.id).map(c => c.pts);
        if (cut.length) for (const part of clipPolyline(pts, cut)) roads.push({ ...road, pts: part });
        else roads.push(road);
      }
    }
  }
  if (t.railway && /subway|light_rail|rail/.test(t.railway) && t.bridge) {
    for (const pts of clipPolylineRect(line(w.geometry), limX0 - PAD, limZ0 - PAD, limX1 + PAD, limZ1 + PAD)) decks.push({ kind: 'rail', w: 9, y: 15, pts, name: t.name });
  }
}
for (const d of campus.decksAdd ?? []) decks.push({ kind: d.kind ?? 'road', w: d.w, y: d.y, pts: d.pts, name: d.name });
// Drop orphan rail fragments: short elevated stubs that connect to no other deck
// (OSM siding/crossover pieces) would float as disconnected slabs in game.
for (let i = decks.length - 1; i >= 0; i--) {
  const d = decks[i];
  const len = d.pts.reduce((a, q, k) => k ? a + Math.hypot(q[0] - d.pts[k - 1][0], q[1] - d.pts[k - 1][1]) : 0, 0);
  if (d.kind === 'rail' && len < 90) decks.splice(i, 1);
}

// Run 281: man_made=bridge deck outlines — the village overbridge over
// the NICE Road (way 1287763858, 37.5 x 8.0 m concrete slab on z19
// imagery) carries no highway way, so the road loop above never saw it
// and both carriageways ran under open sky. An outline already covered
// by standing decks (1287763855, the Elevated Expressway, 95% covered)
// is skipped rather than double-decked. Centreline is the polygon long
// axis, width area/length; height is typical, not measured (OSM has no
// height tag): 5.6 m vehicle clearance + 1.7 m deck depth.
for (const w of ways) {
  if (w.tags.man_made !== 'bridge' || removed.has(w.id)) continue;
  const pts = ring(w.geometry, 0.5); if (!pts || pts.length < 4) continue;
  const [x0, z0, x1, z1] = bboxOf(pts);
  let tot = 0, cov = 0;
  for (let x = x0 + 0.5; x < x1; x += 1) for (let z = z0 + 0.5; z < z1; z += 1) {
    if (!inside([x, z], pts)) continue;
    tot++;
    if (decks.some(d => d.pts.some((q, i) => i && segDist([x, z], d.pts[i - 1], q) < d.w / 2))) cov++;
  }
  if (!tot || cov / tot > 0.5) continue;
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  let sxx = 0, sxz = 0, szz = 0;
  for (const [x, z] of pts) { sxx += (x - cx) ** 2; sxz += (x - cx) * (z - cz); szz += (z - cz) ** 2; }
  const th = 0.5 * Math.atan2(2 * sxz, sxx - szz);
  const ax = [Math.cos(th), Math.sin(th)];
  const us = pts.map(p => (p[0] - cx) * ax[0] + (p[1] - cz) * ax[1]);
  const u0 = Math.min(...us), u1 = Math.max(...us), len = u1 - u0;
  if (len < 8) continue;
  decks.push({
    kind: 'road', w: r1(Math.abs(area(pts)) / len), y: 7.3, surface: 'concrete',
    pts: [[r2(cx + ax[0] * u0), r2(cz + ax[1] * u0)], [r2(cx), r2(cz)], [r2(cx + ax[0] * u1), r2(cz + ax[1] * u1)]],
  });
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
for (const r of campus.roadsAdd ?? []) roads.push({ kind: r.kind ?? 'service', w: r.w ?? ROAD_W[r.kind ?? 'service'], pts: r.pts, unpaved: false, name: r.name, campus: true, ...(r.oneway ? { oneway: true } : {}) });
// Authored point corrections (campus.json roadPtFixes, run 284): a measured
// point the OSM line misses — e.g. the link footbridge west steps foot on
// its imagery roof band, 0.9 m west of the OSM steps line (run 243). The
// correction lived only in the shipped pack, so every rebake silently
// reverted it; now bake moves road points near the OSM point onto the
// measured one, adjoining footway endpoints included.
for (const f of campus.roadPtFixes ?? []) for (const r of roads) r.pts = r.pts.map(([x, z]) => Math.hypot(x - f.near[0], z - f.near[1]) < 1.5 ? [...f.to] : [x, z]);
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
  // Run 279: paved transport/utility polygons stood as dry grass — the
  // RR Pie R Cube pedestrian plaza (625 m², 100% bare), four fuel
  // forecourts, the BMTC bus station and the campus wastewater plant
  // had no kind. Hardstanding, so pave (ORDER with parking).
  if ((t.highway === 'pedestrian' && t.area === 'yes') || t.amenity === 'fuel' || t.amenity === 'bus_station' || t.man_made === 'wastewater_plant') return 'pave';
  if (/grass|recreation_ground|village_green|meadow/.test(t.landuse ?? '') || /park|garden|playground/.test(t.leisure ?? '')) return 'grass';
  if (t.landuse === 'forest' || t.natural === 'wood' || t.landuse === 'orchard') return 'wood';
  if (/scrub|heath|grassland/.test(t.natural ?? '')) return 'scrub';
  if (t.landuse === 'farmland') return 'farm';
  if (/construction|brownfield|landfill/.test(t.landuse ?? '') || /bare_rock|sand/.test(t.natural ?? '')) return 'bare';
  if (/residential|commercial|retail|industrial/.test(t.landuse ?? '')) return 'urban';
  // Run 242: these three stood as bare base ground — the EC cemetery
  // (9,155 m²), five RR garages plots (41,994 m², buildings on
  // unpainted ground) and the RR religious plot (30,525 m²).
  if (t.landuse === 'cemetery') return 'cemetery';
  if (t.landuse === 'garages') return 'garages';
  if (t.landuse === 'religious') return 'religious';
  return null;
}
const ORDER = { urban: 0, farm: 1, bare: 1, spoil: 6, scrub: 2, wood: 3, grass: 4, cemetery: 4, religious: 4, wetland: 5, parking: 6, pave: 6, garages: 6, asphalt: 6, field: 7, turf: 7, court: 8, bball: 8, channel: 8, tennis: 8, clay: 8, plaza: 9, water: 9, pool: 10 };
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

// Run 267: open waterways are real channels, not bare ground — bake
// dropped every waterway way (~2.7 km EC ditch/stream, ~0.95 km RR
// V300/V304 drain in bounds). Culvert sections are covered and stay
// unpainted. Widths typical (OSM has no width tag here): ditch 2.5 m,
// stream 3 m, drain 4 m. Kind channel, not water: no lake surface or
// swimming, just a muddy ribbon roads paint over at crossings.
const CHANNEL_W = { ditch: 2.5, stream: 3, drain: 4 };
for (const w of ways) {
  const t = w.tags, cw = CHANNEL_W[t.waterway];
  if (!cw || t.tunnel === 'culvert') continue;
  for (const pts of clipPolylineRect(line(w.geometry), limX0 - PAD, limZ0 - PAD, limX1 + PAD, limZ1 + PAD)) {
    const half = cw / 2, left = [], right = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
      const nx = -dz / l, nz = dx / l;
      left.push([r2(pts[i][0] + nx * half), r2(pts[i][1] + nz * half)]);
      right.push([r2(pts[i][0] - nx * half), r2(pts[i][1] - nz * half)]);
    }
    areas.push({ kind: 'channel', pts: orient([...left, ...right.reverse()]), ...(t.name ? { name: t.name } : {}) });
  }
}

// ---------- campus features (theatre, plaza, pool, garden) ----------
const features = makeFeatures(campus, pads, heightAt);
for (const p of features.paint) areas.push({ ...p });
// The authored court replaces OSM's grey pitch polygon under it.
if (campus.bball) for (let i = areas.length - 1; i >= 0; i--) {
  const a = areas[i]; if (a.kind !== 'court') continue;
  const cx = a.pts.reduce((s, p) => s + p[0], 0) / a.pts.length, cz = a.pts.reduce((s, p) => s + p[1], 0) / a.pts.length;
  if (Math.hypot(cx - campus.bball.c[0], cz - campus.bball.c[1]) < 15) areas.splice(i, 1);
}
// Paved aprons (campus.json "aprons"), e.g. around EC's main block and Pixel Park so they don't sit in dry grass.
for (const pts of campus.aprons ?? []) areas.push({ kind: 'pave', pts });
// Authored parking lots whose OSM feature is a node, not a way (e.g. the
// BMRCL motorcycle parking under Electronic City station, run 185).
for (const a of campus.parkingAreas ?? []) areas.push({ kind: 'parking', pts: a.pts, name: a.name });
// Beratana and Komapana Agrahara lakes are reed-choked or dry beds today; Beratena's open ponds are authored in campus.json paving.
for (const a of areas) if (/Berat[ae]na|Komapana/.test(a.name ?? '') && a.kind === 'water') a.kind = 'wetland';
areas.sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || Math.abs(area(b.pts)) - Math.abs(area(a.pts)));

// ---------- trees from imagery canopy ----------
const [bx0, bz0] = project(BBOX.north, BBOX.west), [bx1, bz1] = project(BBOX.south, BBOX.east);
const trees = [];
// No trees in the courtyard (theatre + stage), on the plaza, pool, garden or under canopies.
const keepClear = [...features.paint.map(p => p.pts), ...(features.water ?? []).map(w => w.pts), ...(campus.clear ?? []).map(c => c.pts), ...(campus.parkingAreas ?? []).map(a => a.pts), ...canopies.map(c => c.pts)];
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
  for (const a of areas) if (/water|channel|field|court|bball|pool|parking|tennis|clay|turf|asphalt/.test(a.kind)) block(a.pts);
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
if (!img && carry) {
  for (const t of carry.trees) {
    const [x, z] = t;
    if (t[3] === 9 || roadOverlap(x, z, roads, 0.8) || buildings.some(b => inside([x, z], b.pts)) || keepClear.some(p => inside([x, z], p))) continue;
    trees.push(t);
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
const nav = makeNav({ roads, buildings, areas }, interior, campusPts);
// A path that crosses a compound wall is not a way through. Drop those edges so students route through the gates.
{
  const tall = [...features.walls, ...props.walls].filter(w => w[4] - w[5] > 0.5); // anything a student bumps into (they collide from 0.45 m up)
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
places.push({ name: campus.title ?? 'PES University', rank: 4, pts: campusPts });

// ---------- traffic ----------
const traffic = campus.traffic ? makeTraffic(roads, decks, campus.traffic) : undefined;

// ---------- write ----------
const world = {
  v: 2,
  bounds: [r1(bx0), r1(bz0), r1(bx1), r1(bz1)],
  terrain: { x0: T.x0, z0: T.z0, step: T.step, nx: T.nx, nz: T.nz, h: T.h.map(v => Math.round(v * 100) / 100) },
  pads, campus: campusPts,
  buildings: buildings.map(({ padY, _doors, ...b }) => b), canopies, roads, decks, areas, trees, places,
  interior: { floors: [...interior.floors, ...features.floors], walls: interior.walls, furn: interior.furn, lights: interior.lights, fans: interior.fans, signs: interior.signs, lifts: interior.lifts ?? [] },
  features: { prims: [...features.prims, ...props.prims, ...kits], water: features.water, walls: [...features.walls, ...props.walls], lamps: props.lamps, signs: props.signs, trunks: props.trunks },
  vehicles, nav, spots, ...(traffic ? { traffic } : {}),
  spawn: { ...campus.spawn, y: r2(heightAt(campus.spawn.x, campus.spawn.z)) }, flyby: campus.flyby, sails: campus.sails ?? [], courts: (campus.clear ?? []).map(c => c.pts),
  credits: ['Map data (c) OpenStreetMap contributors (ODbL).', ...(campus.credits ?? []), 'Elevation: AWS Terrain Tiles (SRTM, Copernicus). Tree positions and roof colours derived from Esri World Imagery.'].join(' '),
};
mkdirSync(OUT_DIR, { recursive: true });
const json = JSON.stringify(world);
writeFileSync(WORLD, json);
console.log(`${WORLD} ${(json.length / 1024).toFixed(0)} KB (gzip ${(gzipSync(json).length / 1024).toFixed(0)} KB): ${buildings.length} buildings, ${canopies.length} canopies, ${roads.length} roads, ${areas.length} areas, ${trees.length} trees`);
console.log(`  interiors: ${interior.floors.length} floors, ${interior.walls.length} walls, ${interior.furn.length} furniture, ${interior.lights.length} lights, ${interior.fans.length} fans`);
if (traffic) console.log(`  traffic: ${traffic.lanes.length} lanes, ${traffic.lanes.reduce((s, l) => s + l.len, 0).toFixed(0)} m`);
console.log(`  props: ${world.features.prims.length} prims, ${props.lamps.length} street lights; vehicles: ${vehicles.length}; nav: ${nav.nodes.length} nodes / ${nav.edges.length} edges; spots: ${spots.length}; pads ${JSON.stringify(pads)}`);
