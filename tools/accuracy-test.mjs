// Accuracy regression probe (run 173): baked EC world vs real-world constants
// measured from OpenStreetMap (tiles fetched 2026-12-28, run 171) and the
// hand-traced satellite notes in data/ec/campus.json. Reference only — no
// tiles/photos/models imported. Run: node tools/accuracy-test.mjs
// A failure means the baked map drifted from the measured real place; fix the
// bake/campus data, or re-measure against a newer source and update the
// constant with its source and date. Never silence a check to make it pass.
import { readFileSync } from 'node:fs';
import { medianSegments } from '../src/world/median.js';
import { CIRCUIT, circuitLengths } from '../src/race-circuit.js';

const world = JSON.parse(readFileSync(new URL('../public/data/ec/world.json', import.meta.url)));
const campus = JSON.parse(readFileSync(new URL('../data/ec/campus.json', import.meta.url)));
let pass = 0, fail = 0;
const near = (name, got, want, tol) => {
  const ok = Math.abs(got - want) <= tol;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${got.toFixed(1)} vs real ${want} (±${tol})`);
  ok ? pass++ : fail++;
};
const bbox = pts => {
  const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]);
  return { w: Math.max(...xs) - Math.min(...xs), d: Math.max(...zs) - Math.min(...zs),
    cx: (Math.max(...xs) + Math.min(...xs)) / 2, cz: (Math.max(...zs) + Math.min(...zs)) / 2 };
};

// Campus boundary way 359626598: OSM bbox 734 x 711 m.
const cb = bbox(world.campus);
near('campus bbox width', cb.w, 734, 6);
near('campus bbox depth', cb.d, 711, 6);

// PES Cricket Ground (OSM way 230401366): 132 x 132 m, centre (-20, 140).
const cricket = world.areas.find(a => a.name === 'PES Cricket Ground');
const kb = bbox(cricket.pts);
near('cricket width', kb.w, 132, 3);
near('cricket depth', kb.d, 132, 3);
near('cricket centre x', kb.cx, -20, 4);
near('cricket centre z', kb.cz, 140, 4);

// MRD Auditorium (OSM way 1349913932): footprint 104 x 72 m bbox.
const mrd = world.buildings.find(b => b.id === 'osm1349913932');
const mb = bbox(mrd.pts);
near('MRD bbox width', mb.w, 104, 3);
near('MRD bbox depth', mb.d, 72, 3);

// Main gate: OSM barrier=gate nodes at (-224, 303) and (-219, 310).
const gate = campus.gates[0];
near('gate a x', gate.a[0], -224, 4);
near('gate a z', gate.a[1], 303, 4);
near('gate b x', gate.b[0], -219, 4);
near('gate b z', gate.b[1], 310, 4);

// Parking east of main block (OSM way 520321678): 50 x 135 m.
// South-west parking (OSM way 520321693): 177 x 135 m.
const park = world.areas.filter(a => a.kind === 'parking').map(a => bbox(a.pts));
const east = park.find(p => Math.abs(p.w - 50) < 4 && Math.abs(p.d - 135) < 4);
const sw = park.find(p => Math.abs(p.w - 177) < 4 && Math.abs(p.d - 135) < 4);
near('east parking present (50x135)', east ? 1 : 0, 1, 0);
near('SW parking present (177x135)', sw ? 1 : 0, 1, 0);

// Station slab lengths = OSM station box lengths (run 172):
// Electronic City 137.1 m, Beratena Agrahara 140.5 m.
for (const [name, len] of [['Electronic City', 137.1], ['Beratena Agrahara', 140.5]]) {
  const slab = world.decks.find(d => d.name === name && d.w >= 16);
  const l = Math.hypot(slab.pts[1][0] - slab.pts[0][0], slab.pts[1][1] - slab.pts[0][1]);
  near(`${name} station slab length`, l, len, 1.5);
}

// Hosur Road carriageway widths follow OSM lane tags: 2 lanes beside
// Electronic City station (7.6 m baked), 3 lanes at Beratena (10.9 m).
const hosur = world.roads.filter(r => r.name === 'Hosur Road' && r.kind === 'trunk');
near('Hosur 2-lane trunk width present', hosur.some(r => Math.abs(r.w - 7.6) < 0.2) ? 1 : 0, 1, 0);
near('Hosur 3-lane trunk width present', hosur.some(r => Math.abs(r.w - 10.9) < 0.2) ? 1 : 0, 1, 0);

// Hosur Road median (run 174, Esri z19 satellite + OSM graph): continuous
// concrete barrier, gaps only at the Hewlett Packard Avenue break and the
// Beratena station-end turnaround. No informal median breaks exist.
const median = medianSegments(world);
near('Hosur median barrier length (m)', median.length, 1950, 250);
const gapNear = (x, z) => median.gaps.some(([gx, gz]) => Math.hypot(gx - x, gz - z) < 45);
near('median gap at HP Avenue break', gapNear(-25, 625) ? 1 : 0, 1, 0);
near('median gap at Beratena turnaround', gapNear(-723, -285) ? 1 : 0, 1, 0);
near('median gap count (HP + Beratena only)', median.gaps.length <= 5 ? 1 : 0, 1, 0);

// Hosur Road Loop circuit (run 174): every checkpoint on a drivable
// carriageway, lap length honest, and the racing line crosses the median
// barrier only inside a real gap.
const clearance = (x, z) => {
  let best = Infinity;
  for (const r of world.roads) {
    if (/footway|path|steps|cycleway/.test(r.kind)) continue;
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i];
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t) - r.w / 2);
    }
  }
  return best;
};
for (const [x, z, label] of CIRCUIT.points)
  near(`circuit checkpoint on carriageway: ${label}`, clearance(x, z) <= 1.5 ? 1 : 0, 1, 0);
near('Hosur Loop lap length (m)', circuitLengths().total, 2540, 150);
let medianCrossings = 0;
const pts = CIRCUIT.points;
for (let i = 0; i < pts.length; i++) {
  const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length];
  const L = Math.hypot(bx - ax, bz - az);
  for (let d = 0; d < L; d += 3) {
    const x = ax + (bx - ax) * d / L, z = az + (bz - az) * d / L;
    const onBarrier = median.runs.some(run => run.some(p => Math.hypot(p.x - x, p.z - z) < 1.6));
    const inGap = median.gaps.some(([gx, gz]) => Math.hypot(gx - x, gz - z) < 45);
    if (onBarrier && !inGap) medianCrossings++;
  }
}
near('circuit crosses median only at real gaps', medianCrossings, 0, 0);

// Beratena Agrahara surroundings (run 176, OSM north tile fetched run 171):
// BMRCL station codes from OSM ref:BMRCL / code tags — Beratena Agrahara
// HOSR (node 5760198146), Hosa Road BSRD, Infosys Foundation Konappana
// Agrahara ECTN, Electronic City ETCT. Invented codes BEAG/HSRD/IFKA must
// not come back. (Text check: metro.js pulls in THREE, too heavy to import.)
const metroSrc = readFileSync(new URL('../src/world/metro.js', import.meta.url), 'utf8');
for (const code of ['HOSR', 'BSRD', 'ECTN', 'ETCT'])
  near(`station code ${code} in metro.js`, metroSrc.includes(`code: '${code}'`) ? 1 : 0, 1, 0);
for (const code of ['BEAG', 'HSRD', 'IFKA'])
  near(`invented station code ${code} absent`, metroSrc.includes(`'${code}'`) ? 0 : 1, 1, 0);

// Beratena foot overbridge (run 176): real OSM bridge polyline ways
// 1240101172 + 1240101170, (-676,-197) -> (-676,-173) -> (-666,-154) ->
// (-645,-127) -> (-588,-172), ~151 m, with mapped stair flights east
// (-588,-172)->(-576,-181) way 1240101169 and north (-645,-127)->
// (-639,-118) way 1240101168. The old straight 40 m deck at (-598,-163)
// covered barely a quarter of it.
const { FOB_PATH, FOB_STAIRS } = await import('../src/world/fob.js');
let fobLen = 0;
for (let i = 1; i < FOB_PATH.length; i++)
  fobLen += Math.hypot(FOB_PATH[i][0] - FOB_PATH[i - 1][0], FOB_PATH[i][1] - FOB_PATH[i - 1][1]);
near('Beratena FOB deck length (m)', fobLen, 151, 8);
near('Beratena FOB west end x', FOB_PATH[0][0], -676, 3);
near('Beratena FOB west end z', FOB_PATH[0][1], -197, 3);
const fobEast = FOB_PATH[FOB_PATH.length - 1];
near('Beratena FOB east end x', fobEast[0], -588, 3);
near('Beratena FOB east end z', fobEast[1], -172, 3);
near('Beratena FOB mapped stair flights', FOB_STAIRS.length, 2, 0);
for (const [label, , foot] of FOB_STAIRS)
  near(`FOB stair foot clear of carriageway: ${label}`, clearance(foot[0], foot[1]) > 0 ? 1 : 0, 1, 0);

// Known unresolved conflict (run 173): DESIGN.md says Pixel Park is nine
// storeys; campus.json builds 13 and OSM way 345016906 has no level tag.
// Warn until a real source (photo count / Ivy) settles it — do not guess.
const pixel = campus.buildings.find(b => b.id === 'pixel-park');
if (pixel.levels !== 9) console.log(`WARN Pixel Park levels: built ${pixel.levels}, DESIGN says 9, OSM silent — unresolved`);

console.log(`\naccuracy-test: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
