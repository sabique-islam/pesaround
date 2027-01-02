// Accuracy regression probe (run 173): baked EC world vs real-world constants
// measured from OpenStreetMap (tiles fetched 2026-12-28, run 171) and the
// hand-traced satellite notes in data/ec/campus.json. Reference only — no
// tiles/photos/models imported. Run: node tools/accuracy-test.mjs
// A failure means the baked map drifted from the measured real place; fix the
// bake/campus data, or re-measure against a newer source and update the
// constant with its source and date. Never silence a check to make it pass.
import { readFileSync } from 'node:fs';
import { medianSegments, medianAprons } from '../src/world/median.js';
import { CIRCUIT, circuitLengths, circuitPointAt } from '../src/race-circuit.js';
import { RACERS } from '../src/race.js';
import { ENTRANCE } from '../src/world/entrance.js';
import { hasPavements } from '../src/world/roads.js';
import * as roadsMod from '../src/world/roads.js';
import { AMPHITHEATRE } from '../src/world/amphitheatre.js';
import { insideOutline, toPiece } from '../src/world/outline.js';
import { centroid } from './geo.mjs';
import { EAST_GATE, AD_COLUMN } from '../src/world/gates.js';
import * as gatesMod from '../src/world/gates.js';
import * as signalsMod from '../src/world/signals.js';
import * as landmarksMod from '../src/world/landmarks.js';
import { makeInteriors, makeNav } from './bake-campus.mjs';
import { makeTraffic } from './traffic.mjs';
import { applyFrames } from './frames.mjs';

const world = JSON.parse(readFileSync(new URL('../public/data/ec/world.json', import.meta.url)));
const campus = JSON.parse(readFileSync(new URL('../data/ec/campus.json', import.meta.url)));
let pass = 0, fail = 0;
const near = (name, got, want, tol) => {
  const ok = Math.abs(got - want) <= tol;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${got.toFixed(1)} vs real ${want} (±${tol})`);
  ok ? pass++ : fail++;
};
/** Each named place shows on the map within `within` metres of its OSM spot, and its building carries the name. With a
 *  building id in the row, that very building must carry it and hold the spot. */
const namedPlaces = (w, campusName, within, rows) => {
  for (const [name, nx, nz, id] of rows) {
    const place = w.places.find(p => p.name === name && p.rank === 2), [cx, cz] = place ? centroid(place.pts) : [];
    near(`${campusName} place ${name} centroid within ${within}m of its OSM spot`,
      place && Math.hypot(cx - nx, cz - nz) <= within ? 1 : 0, 1, 0);
    const b = w.buildings.find(b => id ? b.id === id : b.name === name);
    near(`${campusName} building ${id ?? ''} named ${name}`, b?.name === name ? 1 : 0, 1, 0);
    if (id) near(`${campusName} OSM spot for ${name} inside its building`, b && insideOutline(nx, nz, b.pts) ? 1 : 0, 1, 0);
  }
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

// Hosur Road carriageway widths follow OSM lane tags at real NH44 lane
// width (run 188, Esri z19 profiles south of HP / north of Beratena: paved
// band reaches ~2 m past the old baked edges): 2 lanes = 8.5 m beside
// Electronic City station, 3 lanes = 12.0 m at Beratena. No trunk/motorway
// carriageway or flyover deck may keep the old 3.3 m-lane widths.
const hosur = world.roads.filter(r => r.name === 'Hosur Road' && r.kind === 'trunk');
near('Hosur 2-lane trunk width 8.5 present', hosur.some(r => Math.abs(r.w - 8.5) < 0.2) ? 1 : 0, 1, 0);
near('Hosur 3-lane trunk width 12.0 present', hosur.some(r => Math.abs(r.w - 12.0) < 0.2) ? 1 : 0, 1, 0);
const narrow = [...world.roads.filter(r => r.kind === 'trunk' || r.kind === 'motorway'),
  ...world.decks.filter(d => d.kind === 'road' && /Expressway/.test(d.name ?? ''))]
  .filter(r => Math.abs(r.w - 7.6) < 0.2 || Math.abs(r.w - 10.9) < 0.2).length;
near('no trunk/motorway at old 7.6/10.9 widths', narrow, 0, 0);
// RR pack (Outer Ring Road / NICE Expressway) trunk+motorway widths must
// follow the same real 3.5 m-lane formula as Hosur Road (run 188/190):
// 2 lanes 8.5, 3 lanes 12.0, 4 lanes 15.5. The RR pack was baked before
// the formula change and kept 7.6/10.9/14.2 (3.3 m lanes).
const rr = JSON.parse(readFileSync(new URL('../public/data/rr/world.json', import.meta.url)));
const rrMain = [...rr.roads.filter(r => r.kind === 'trunk' || r.kind === 'motorway'),
  ...rr.decks.filter(d => d.kind === 'road')];
near('RR no trunk/motorway/deck at old 7.6/10.9/14.2 widths',
  rrMain.filter(r => [7.6, 10.9, 14.2].some(w => Math.abs(r.w - w) < 0.2)).length, 0, 0);
near('RR 4-lane NICE width 15.5 present', rrMain.some(r => Math.abs(r.w - 15.5) < 0.2) ? 1 : 0, 1, 0);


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
      best = Math.min(best, toPiece(x, z, r.pts[i - 1], r.pts[i]) - r.w / 2);
    }
  }
  return best;
};
for (const [x, z, label] of CIRCUIT.points)
  near(`circuit checkpoint on carriageway: ${label}`, clearance(x, z) <= 1.5 ? 1 : 0, 1, 0);
near('Hosur Loop lap length (m)', circuitLengths().total, 2340, 60);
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
// Run 179: checkpoints on a carriageway is not enough — the line between
// them is what AI mates steer along. Sample the centreline and every
// racer's lane offset every 2 m; outside the two median-gap crossings
// (30 m around a gap centre) every sample must sit on a carriageway.
// Pre-fix this failed: the invented (-600,-120) checkpoint put Arjun's
// lane off-road for ~270 m, and the Beratena overshoot diagonal ran
// ~42 m off-road across the median strip.
{
  const total = circuitLengths().total;
  for (const lane of [0, ...RACERS.map(r => r.lane)]) {
    let off = 0, worst = -Infinity;
    for (let d = 0; d < total; d += 2) {
      const at = circuitPointAt(d);
      const x = at.x + Math.cos(at.heading) * lane, z = at.z - Math.sin(at.heading) * lane;
      if (median.gaps.some(([gx, gz]) => Math.hypot(gx - x, gz - z) < 30)) continue;
      const c = clearance(x, z);
      if (c > 0) off++;
      worst = Math.max(worst, c);
    }
    near(`circuit lane ${lane} off-carriageway samples`, off, 0, 0);
    console.log(`     lane ${lane} worst clearance ${worst.toFixed(2)} m`);
  }
}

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

// Electronic City B footway bridge east landing (run 177, OSM mid tile
// run 171): bridge ways 1422247351 + 1419994036 end at world (-40,653);
// B lift/entrance node 13048471371 (-40.2,652.7); steps way 1419994035
// (-40,653) -> foot (-36,659), 7.2 m. In station-local coords (centre
// slab midpoint, axis along slab): deck end/lift ~(108.9,-2.1/-2.4),
// foot (116.1,-1.3). The run-172 build put lift (111.5,0.2) and foot
// (118.5,0.6): foot 3.4 m past the real one, on the tertiary_link
// centreline (clearance -2.9 m), 4 audit violations.
const { EC_FOB } = await import('../src/world/fob.js');
near('EC FOB deck end local x', EC_FOB.deck.at(-1)[0], 108.9, 0.6);
near('EC FOB deck end local z', EC_FOB.deck.at(-1)[1], -2.1, 0.6);
near('EC FOB B lift local x', EC_FOB.lift[0], 108.9, 0.6);
near('EC FOB B lift local z', EC_FOB.lift[1], -2.4, 0.6);
near('EC FOB stair foot local x', EC_FOB.foot[0], 116.1, 0.6);
near('EC FOB stair foot local z', EC_FOB.foot[1], -1.3, 0.6);
near('EC FOB stair run (m)', Math.hypot(EC_FOB.foot[0] - EC_FOB.deck.at(-1)[0],
  EC_FOB.foot[1] - EC_FOB.deck.at(-1)[1]), 7.2, 0.8);
near('EC FOB stair foot world clearance > -0.3', clearance(-36, 659) > -0.3 ? 1 : 0, 1, 0);


// Station ground datum (run 178): terrain at the entrance feet is NOT the
// station-centre datum. Measured from baked terrain vs baseY: Electronic
// City A feet -7.33 m (NW) / +4.29 m (SE), Beratena Agrahara A feet
// -1.98/-2.58 m and B foot -2.78 m, Konappana A NW -1.31 m. Flights built
// from baseY floated up to 7.3 m or buried 4.3 m. Every ground flight must
// start at its local ground and keep each rise walkable (player step
// 0.45 m), and every column/lift/totem span must reach local ground.
const { groundFlight, spanToGround } = await import('../src/world/station-ground.js');
for (const [label, gy] of [['EC A NW', -7.33], ['EC A SE', 4.29],
  ['Beratena A NW', -1.98], ['Beratena A SE', -2.58], ['Beratena B', -2.78],
  ['Konappana A NW', -1.31], ['flat', 0]]) {
  const f = groundFlight(gy, 8.05);
  near(`station flight rise walkable: ${label}`, f.rise <= 0.28 ? 1 : 0, 1, 0);
  near(`station flight foot at local ground: ${label}`, gy + f.rise * f.steps, 8.05, 0.01);
  const span = spanToGround(gy, 8.05);
  near(`station span reaches local ground: ${label}`, span.centre - span.height / 2, gy - 0.3, 0.01); // sunk 0.3 m footing
}
const metroGround = (metroSrc.match(/groundLocal\(/g) ?? []).length;
near('metro ground parts use local ground (columns/lift/totem/flights/piers)', metroGround >= 6 ? 1 : 0, 1, 0);

// Median-gap aprons (run 180): the two real crossings are paved in real
// life, but in game the strip between the trunk carriageway edges was
// grass — Beratena gap centre clearance +3.43 m to BOTH carriageways
// (6.9 m unpaved strip, no connector road baked there), HP Avenue strip
// ~11.5 m with the 7.6 m connector covering only the middle. Every
// racing-lane sample inside a gap must now sit on carriageway or apron.
{
  const aprons = medianAprons(world);
  const apronNear = (x, z) => aprons.some(a => Math.hypot(a.x - x, a.z - z) < 45);
  near('apron at HP Avenue break', apronNear(-25, 618) ? 1 : 0, 1, 0);
  near('apron at Beratena turnaround', apronNear(-723, -285) ? 1 : 0, 1, 0);
  near('apron count (merged, HP + Beratena)', aprons.length, 2, 0);
  for (const a of aprons)
    near(`apron spans median strip at (${a.x.toFixed(0)},${a.z.toFixed(0)}) across>=6m`,
      a.across >= 6 ? 1 : 0, 1, 0);
  const onApron = (x, z) => aprons.some(a => {
    const dx = x - a.x, dz = z - a.z;
    return Math.abs(dx * a.tx + dz * a.tz) <= a.along / 2
      && Math.abs(-dx * a.tz + dz * a.tx) <= a.across / 2;
  });
  const total = circuitLengths().total;
  for (const lane of [0, ...RACERS.map(r => r.lane)]) {
    let grass = 0;
    for (let d = 0; d < total; d += 2) {
      const at = circuitPointAt(d);
      const x = at.x + Math.cos(at.heading) * lane, z = at.z - Math.sin(at.heading) * lane;
      if (!median.gaps.some(([gx, gz]) => Math.hypot(gx - x, gz - z) < 30)) continue;
      if (clearance(x, z) > 0 && !onApron(x, z)) grass++;
    }
    near(`circuit lane ${lane} gap-crossing samples on grass`, grass, 0, 0);
  }
}

// Hosur corridor named landmarks (run 181, deferred from run 176): OSM
// named nodes/ways whose baked buildings were unnamed and unlabelled.
// Each must exist as a rank-2 place (map label + banner) whose centroid
// sits within 30 m of the OSM node, on a building carrying the same name.
// Coordinates are the OSM node positions projected to local metres
// (run-171 tiles; run 176's sheet coords for GHPS/Canply/SBI were in the
// wrong frame — GHPS node 6347228492 is at (-929,-641), Canply Plywood
// node 9858691355 at (-270,222), SBI node 12876472294 at (-1025,-751),
// outside the baked bounds, so SBI is not named).
namedPlaces(world, 'EC', 30, [
  ['Hero', -638, -260], ['International Business School', -555, -155],
  ['Jubilan Motors Audi Showroom', -779, -445], ['Volvo Service Center', -509, -102],
  ['Navneeth Motors BMW Showroom', -473, -55], ['Income Tax CPC', -707, -142],
  ['White Feather Wedding Hall', -394, 297], ['Maruti Suzuki', -492, 113],
  ['GHPS Beratena Agrahara', -929, -641],
]);

// Pixel Park storeys (run 183, resolving run 173's conflict): facade photo
// shows 11 window rows above the ground-floor canopy, the Pixel Park B
// directory sign runs GF, I-X (cropped), and occupant addresses put people
// on the 11th floor of both blocks (PES-IUP "Pixel Park B 11th floor").
// GF + I-XI = 12 levels. DESIGN's nine and the built 13 were both wrong;
// OSM way 345016906 has no level tag. Exterior, interior storeys, baked
// height (plinth 0.45 + 12 x 3.5 m LEVEL + 0.3 + 1.1 parapet = 43.9,
// expandBuilding campus branch) and lift stops must all agree at 12.
const pixel = campus.buildings.find(b => b.id === 'pixel-park');
near('Pixel Park levels (GF + I-XI)', pixel.levels, 12, 0);
const pixelIn = campus.interiors.find(i => i.building === 'pixel-park');
near('Pixel Park interior storeys', pixelIn.storeys, 12, 0);
near('Pixel Park floorUses count', pixelIn.floorUses.length, 12, 0);
const pixelBaked = world.buildings.find(b => b.id === 'pixel-park');
near('Pixel Park baked levels', pixelBaked.levels, 12, 0);
near('Pixel Park baked height', pixelBaked.h, 43.9, 0.05);
const pixelLift = world.interior.lifts.find(l => l.id === 'pixel-park');
near('Pixel Park lift stops', pixelLift.ys.length, 12, 0);

// Electronic City bus stops (run 184, OSM mid tile run 171): the BMTC
// "Konnappana Agrahara" platform pair serving Electronic City station /
// the Hewlett Packard Avenue junction — NW platform node 12030513658 at
// (-63.9, 611.3), SE platform node 13062091915 at (-63.4, 676.9). Beratena
// Agrahara got shelters at its real stops in run 176; this pair had none.
// Shelter calls in props.js must sit on the OSM spots (clear() may nudge
// off carriageway, hence 6 m), long axis along the road, open front
// facing the carriageway (NW rot 2.23, SE rot -2.29).
{
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  const shelters = [...propsSrc.matchAll(/shelter\((-?[\d.]+),\s*(-?[\d.]+),\s*(-?[\d.]+|Math\.PI)\)/g)]
    .map(m => [Number(m[1]), Number(m[2]), m[3] === 'Math.PI' ? Math.PI : Number(m[3])]);
  for (const [label, sx, sz, rot] of [['NW', -63.9, 611.3, 2.23], ['SE', -63.4, 676.9, -2.29]]) {
    const hit = shelters.find(([x, z]) => Math.hypot(x - sx, z - sz) <= 6);
    near(`Konnappana Agrahara ${label} bus shelter at OSM stop`, hit ? 1 : 0, 1, 0);
    near(`Konnappana Agrahara ${label} shelter rot faces road`, hit ? hit[2] : 0, rot, 0.05);
  }
}

// Electronic City Metro Parking (run 185, OSM node 13070296267): BMRCL
// motorcycle parking, capacity 980, surface, at (-105.6, 563.2) under the
// station box SW of its centreline. Bake dropped it (node, not way): no
// parking area, no place, trees in the strip. Authored strip 78x12 m
// parallel to the station axis containing the node (OSM has no polygon;
// imagery cannot see under the box — extent stated in DESIGN).
{
  const lot = world.areas.find(a => a.kind === 'parking' && a.name === 'Electronic City Metro Parking');
  near('EC Metro Parking area present', lot ? 1 : 0, 1, 0);
  const authored = (campus.parkingAreas ?? []).find(a => a.name === 'Electronic City Metro Parking');
  near('EC Metro Parking authored in campus.json', authored ? 1 : 0, 1, 0);
  if (lot) {
    const [cx, cz] = centroid(lot.pts);
    near('EC Metro Parking centroid to OSM node (m)', Math.hypot(cx + 105.6, cz - 563.2), 0, 12);
    near('OSM parking node inside lot', insideOutline(-105.6, 563.2, lot.pts) ? 1 : 0, 1, 0);
    near('trees standing in EC Metro Parking', world.trees.filter(t => insideOutline(t[0], t[1], lot.pts)).length, 0, 0);
    let worst = 1e9;
    for (const q of lot.pts) for (const r of world.roads) {
      if (/footway|steps/.test(r.kind)) continue;
      for (let i = 1; i < r.pts.length; i++) worst = Math.min(worst, toPiece(...q, r.pts[i - 1], r.pts[i]) - r.w / 2);
    }
    near('EC Metro Parking corners clear of carriageway', worst > 0 ? 1 : 0, 1, 0);
  }
  near('EC Metro Parking place label', world.places.some(p => p.name === 'Electronic City Metro Parking') ? 1 : 0, 1, 0);
}

// EC station surroundings named places (run 186, deferred from run 184):
// OSM named nodes falling inside baked but unnamed buildings south/east of
// Electronic City station. Each must be a rank-2 place on that footprint
// and the building must carry the name (campus.json osm override).
namedPlaces(world, 'EC', 30, [
  ['Kauvery Hospital', -149.7, 726.0, 'osm1422502693'],
  ['Suchi Sagar Electronic City', 50.0, 641.7, 'osm347415087'],
  ['RR bar', 25.4, 598.1, 'osm347413772'],
]);

// EC entry corridor (run 187, Ivy: entry/pavements/boundaries/roads near
// academic block + cricket wrong). OSM gate pair + Esri z19 transects:
// entry centre v-5.4, exit v+3.4 in gate frame, median v-2.15..+0.15;
// campus drives have pavements both sides; south academic road centre
// z~52 at x0; south/west boundary is hedge, not 2.4 m wall.
// The gate furniture against the baked one-way pair itself, not against other numbers in the same file: where
// each carriageway crosses a line `u` metres in from the gate, in the frame that src/world/props.js draws in.
{
  const { gx, gz, rot, entryV, exitV, medianV, zebraHalf, breakerV, breakerW, cabinU, cabinV, cabinDepth } = ENTRANCE;
  const c = Math.cos(rot), s = Math.sin(rot), local = ([x, z]) => [(x - gx) * c - (z - gz) * s, (x - gx) * s + (z - gz) * c];
  const lanesAt = u => world.roads.filter(r => r.campus).flatMap(r => r.pts.slice(1).flatMap((q, i) => {
    const [au, av] = local(r.pts[i]), [bu, bv] = local(q);
    return (au > u) === (bu > u) ? [] : [{ v: av + (bv - av) * (u - au) / (bu - au), w: r.w }];
  })).filter(l => Math.abs(l.v) < 12).sort((a, b) => a.v - b.v);
  const [entry] = lanesAt(-14), exit = lanesAt(16)[1], [zIn, zOut] = lanesAt(7.5), [bIn, bOut] = lanesAt(11.5), [cIn, cOut] = lanesAt(cabinU);
  near('entry arrow on the entry carriageway', entryV, entry?.v, 0.6);
  near('exit arrow on the exit carriageway', exitV, exit?.v, 0.6);
  const crosses = (from, to, a, b) => (from < a?.v && to > b?.v ? 1 : 0);
  near('zebra crosses both carriageways', crosses(medianV - zebraHalf, medianV + zebraHalf, zIn, zOut), 1, 0);
  near('speed breaker crosses both carriageways', crosses(breakerV - breakerW / 2, breakerV + breakerW / 2, bIn, bOut), 1, 0);
  const between = (v, half, a, b) => (v - half > a?.v + a?.w / 2 - 0.2 && v + half < b?.v - b?.w / 2 + 0.2 ? 1 : 0);
  near('median kerb stands between the carriageways', between(medianV, 1, zIn, zOut), 1, 0);
  near('security cabin stands between the carriageways', between(cabinV, cabinDepth / 2, cIn, cOut), 1, 0);
}
{
  const entry = world.roads.find(r => r.campus && r.pts.some(q => Math.hypot(q[0] + 224, q[1] - 303) < 3));
  const ring = world.roads.find(r => r.campus && r.pts.some(q => Math.hypot(q[0] + 92, q[1] - 136) < 3));
  near('campus entry road has pavements', entry && hasPavements(entry) ? 1 : 0, 1, 0);
  near('cricket ring road has pavements', ring && hasPavements(ring) ? 1 : 0, 1, 0);
  // South academic road centre at x=0 (imagery concrete centre z~52).
  let southZ = 1e9;
  for (const r of world.roads) for (let i = 1; i < r.pts.length; i++) {
    const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i];
    if (ax < 0 && bx >= 0 && az > 35 && az < 65 && bz > 35 && bz < 65)
      southZ = Math.min(southZ, az + (bz - az) * (0 - ax) / (bx - ax));
  }
  near('south academic road centre z at x0', southZ, 52, 2.5);
  const hedge = (campus.fences ?? []).find(f => (f.h ?? 2.3) <= 1.3 && f.pts.some(q => Math.hypot(q[0] + 181, q[1] - 352) < 3));
  near('south/west boundary is hedge height', hedge ? 1 : 0, 1, 0);
}

// Beratena Agrahara surroundings named places (run 192): OSM named
// nodes/ways within 500 m of the station falling inside baked but unnamed
// buildings. Each must be a rank-2 place on that footprint and the
// building must carry the name (campus.json osm override).
namedPlaces(world, 'EC', 35, [
  ['Reliance Digital', -847.0, -348.1, 'osm122376171'],
  ['Trelleborg', -889.0, -616.5, 'osm1240101164'],
  ['Act Secondary HPS , Beratena Agrahara', -684.3, -514.8, 'osm1349913886'],
  ['Purva Gainz', -770.6, -524.6, 'osm1240101167'],
]);

// PESU EC inside road connectivity (run 194): OSM service way 520321687
// runs (4,-60) -> (14,-90) -> (27,-126) -> (73,-209) west/south of Pixel
// Park, but Esri z19 shows the hand-traced pixel-west wing standing on its
// northern leg -- no paved road west of Pixel Park, so the bake correctly
// clips that leg at the wall. The surviving southern leg (basketball /
// food-court service road) was left an island: both ends dead, nearest
// other carriageway 61.8 m / 32.6 m. Its south stub (73,-209) and the
// hostel road stub (91,-236, OSM 520321689) point at each other across a
// 32 m gap clear of every building; the authored link joins them. Guard:
// the island road must reach the main-gate road component, and no road
// centreline may run through the pixel-west wing (the OSM leg stays out).
{
  const segDist = (a, b, c, d) => Math.min(toPiece(...a, c, d), toPiece(...b, c, d), toPiece(...c, a, b), toPiece(...d, a, b));
  const roads = world.roads.filter(r => r.campus);
  const parent = roads.map((_, i) => i);
  const find = i => parent[i] === i ? i : (parent[i] = find(parent[i]));
  for (let i = 0; i < roads.length; i++) for (let j = i + 1; j < roads.length; j++) {
    let joined = false;
    for (let a = 1; a < roads[i].pts.length && !joined; a++)
      for (let b = 1; b < roads[j].pts.length && !joined; b++)
        if (segDist(roads[i].pts[a - 1], roads[i].pts[a], roads[j].pts[b - 1], roads[j].pts[b]) < 3) joined = true;
    if (joined) parent[find(i)] = find(j);
  }
  const roadAt = (x, z) => {
    let best = -1, bd = 1e9;
    roads.forEach((r, i) => { for (const p of r.pts) { const d = Math.hypot(p[0] - x, p[1] - z); if (d < bd) { bd = d; best = i; } } });
    return best;
  };
  near('basketball service road reaches main-gate road network',
    find(roadAt(65, -184)) === find(roadAt(-221, 306)) ? 1 : 0, 1, 0);
  const wing = world.buildings.find(b => b.id === 'pixel-west');
  let through = 0;
  for (const r of world.roads) for (let i = 1; i < r.pts.length; i++)
    for (const t of [0.25, 0.5, 0.75]) {
      const x = r.pts[i - 1][0] + t * (r.pts[i][0] - r.pts[i - 1][0]);
      const z = r.pts[i - 1][1] + t * (r.pts[i][1] - r.pts[i - 1][1]);
      if (insideOutline(x, z, wing.pts)) through++;
    }
  near('no road centreline through pixel-west wing', through, 0, 0);
  const link = (campus.roadsAdd ?? []).find(r =>
    r.pts.some(p => Math.hypot(p[0] - 73, p[1] + 210) < 3) &&
    r.pts.some(p => Math.hypot(p[0] - 91, p[1] + 237) < 3));
  near('authored link joins island stub to hostel road stub', link ? 1 : 0, 1, 0);
}


// RR surroundings named places (run 196): OSM named nodes falling inside
// baked but unnamed RR buildings, plus the Shri Vidhyanagara BMTC bus
// station amenity polygon (way 420181759) around its shelter building.
// Each must be a rank-2 place on that footprint, building named too.
namedPlaces(rr, 'RR', 35, [
  ['MedPlus', 591.6, 549.9, 'osm347217719'],
  ['Union Bank of India', 625.9, 165.2, 'osm346818399'],
  ['Sharada Shri Public School', -19.4, 573.6, 'osm351306766'],
  ['Indira Canteen', 42.4, -186.4, 'osm1265721091'],
  ['Shri Vidhyanagara BMTC Bus station', 553, 68, 'osm1217326882'],
]);

// Hosur Road corridor named places (run 198): OSM named nodes falling
// inside baked but unnamed buildings on the corridor stretches outside
// the EC/Beratena 500 m sweeps (runs 186/192), plus OSM-named baked
// buildings carrying no place label. Each must be a rank-2 place on that
// footprint, building named too.
for (const [name, nx, nz, bid] of [
  ['Anugrahaa Hospital', 388.1, 747.5, 'osm347217888'],
  ["Sham's LPS Govindashetty Palya", 610.8, 705.9, 'osm347218310'],
  ['Rainbow Childrens', -325.0, 68.4, 'osm1349913949'],
  ['VRR Nest Club House', -207.8, -331.9, 'osm1558911790'],
  ['Bakery, Grocery, Workshop', -213.7, -84.5, 'osm1558911797'],
  ['Kiran General and Rice Store', 491.9, 712.8, 'osm347413110'],
]) {
  const place = world.places.find(p => p.name === name && p.rank === 2);
  const cx = place ? place.pts.reduce((a, q) => a + q[0], 0) / place.pts.length : 1e9;
  const cz = place ? place.pts.reduce((a, q) => a + q[1], 0) / place.pts.length : 1e9;
  near(`place ${name} centroid within 35m of OSM point`,
    place && Math.hypot(cx - nx, cz - nz) <= 35 ? 1 : 0, 1, 0);
  const b = world.buildings.find(b => b.id === bid);
  near(`building ${bid} named ${name}`, b && b.name === name ? 1 : 0, 1, 0);
  near(`OSM point for ${name} inside its building`, b && insideOutline(nx, nz, b.pts) ? 1 : 0, 1, 0);
}

// PESU-inside deeper (run 200): OSM node 13468544960 Food Shack
// (amenity=fast_food) at (56.11, 106.52) and way 520321679
// amenity=motorcycle_parking (34x36 m, entrances at (69.44,68.39) and
// (72.94,75.44)) sat unlabelled inside campus — the authored Mini
// Canteen zone covers the bike lot. Both must be rank-2 places; the
// motorcycle place must be the exact OSM polygon the bake already
// carries as a parking area.
{
  const shack = world.places.find(p => p.name === 'Food Shack' && p.rank === 2);
  near('Food Shack place contains OSM node', shack && insideOutline(56.11, 106.52, shack.pts) ? 1 : 0, 1, 0);
  const moto = world.places.find(p => p.name === 'Motorcycle Parking' && p.rank === 2);
  near('Motorcycle Parking place contains OSM way centre', moto && insideOutline(72, 99, moto.pts) ? 1 : 0, 1, 0);
  const area = world.areas.find(a => a.kind === 'parking' && insideOutline(72, 99, a.pts));
  near('Motorcycle Parking pts = baked OSM polygon',
    moto && area && JSON.stringify(moto.pts) === JSON.stringify(area.pts) ? 1 : 0, 1, 0);
  // The campus banner polygon is the rank-4 place; surgical place
  // appends (runs 185+) mean it is NOT world.places.at(-1) any more,
  // so ui.js must look it up by rank, never by position.
  const rank4 = world.places.filter(p => p.rank === 4);
  near('exactly one rank-4 campus place', rank4.length, 1, 0);
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  near('ui.js finds campus place by rank not last index',
    /places\.length - 1/.test(ui) ? 0 : 1, 1, 0);
}

// EC metro / HP Avenue junction furniture (run 202, OSM mid tile run 171):
// the junction is signalised in OSM (nodes 11941563822 southbound Hosur,
// 11941563820 northbound Hosur, 2407514798 eastbound HP Avenue) but the
// game had no traffic signals anywhere. Signal nodes sit on centrelines, so
// poles stand on the left verge of each approach (<=7 m from the node,
// clear of carriageway), head facing oncoming traffic: front (sin,cos)
// must oppose the approach travel direction. Plus the sheltered BMTC
// platform 7179096794 (-78.8,707.7), Yulu dock 7179096793 (-59.7,671.9),
// three stone benches and a waste basket west toward Doddathogur.
{
  let mod = null;
  try { mod = await import('../src/world/signals.js'); } catch { /* pre-fix */ }
  near('signals module present', mod ? 1 : 0, 1, 0);
  const sigs = mod?.EC_SIGNALS ?? [];
  near('EC junction signal count', sigs.length, 3, 0);
  for (const [id, nx, nz, tx, tz] of [
    [11941563822, -23.8, 602.0, 0.61, 0.79],
    [11941563820, -20.7, 637.7, -0.61, -0.79],
    [2407514798, -67.2, 656.1, 0.64, -0.76],
  ]) {
    const s = sigs.find(q => q.id === id);
    near(`signal ${id} present`, s ? 1 : 0, 1, 0);
    if (!s) continue;
    near(`signal ${id} pole within 7m of OSM node`,
      Math.hypot(s.pole[0] - nx, s.pole[1] - nz) <= 7 ? 1 : 0, 1, 0);
    near(`signal ${id} pole clear of carriageway`, clearance(s.pole[0], s.pole[1]) > 0.35 ? 1 : 0, 1, 0);
    const dot = Math.sin(s.rot) * -tx + Math.cos(s.rot) * -tz;
    near(`signal ${id} head faces oncoming traffic`, dot > 0.95 ? 1 : 0, 1, 0);
  }
  const furn = mod?.EC_FURNITURE ?? {};
  near('HP Ave sheltered platform at OSM node',
    furn.shelter && Math.hypot(furn.shelter[0] + 78.8, furn.shelter[1] - 707.7) <= 1 ? 1 : 0, 1, 0);
  near('Yulu dock at OSM node',
    furn.yulu && Math.hypot(furn.yulu[0] + 59.7, furn.yulu[1] - 671.9) <= 1 ? 1 : 0, 1, 0);
  near('stone bench count', furn.benches?.length ?? 0, 3, 0);
  for (const [bx, bz] of [[-185.8, 673.0], [-187.0, 677.1], [-185.5, 684.9]])
    near(`stone bench at (${bx},${bz})`,
      (furn.benches ?? []).some(([x, z]) => Math.hypot(x - bx, z - bz) <= 1) ? 1 : 0, 1, 0);
  near('waste basket at OSM node',
    furn.basket && Math.hypot(furn.basket[0] + 235.7, furn.basket[1] - 685.0) <= 1 ? 1 : 0, 1, 0);
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  near('props builds EC signals + furniture',
    /EC_SIGNALS/.test(propsSrc) && /EC_FURNITURE/.test(propsSrc) ? 1 : 0, 1, 0);
}

// NICE Road toll booths south-west of Beratena Agrahara (run 203, OSM
// north tile run 171): barrier=toll_booth nodes 11942790889 (-813.7,290.1,
// under canopy way 723548056 "NICE Toll Booth - Hosur Road Exit") and
// 459504845 (-947.4,311.5, under canopy way 372785868) sat on the NICE
// Road carriageway centrelines (clearance -4.2 m) with canopies baked but
// no booths at all. Cabins stand on the verge beside each node (clear of
// the carriageway, under/near the canopy), long axis along the road.
{
  let mod = null;
  try { mod = await import('../src/world/toll.js'); } catch { /* pre-fix */ }
  near('toll module present', mod ? 1 : 0, 1, 0);
  const tolls = mod?.NICE_TOLLS ?? [];
  near('NICE toll booth count', tolls.length, 2, 0);
  for (const [id, nx, nz, canopy] of [
    [11942790889, -813.7, 290.1, 'osm723548056'],
    [459504845, -947.4, 311.5, 'osm372785868'],
  ]) {
    const t = tolls.find(q => q.id === id);
    near(`toll ${id} present`, t ? 1 : 0, 1, 0);
    if (!t) continue;
    near(`toll ${id} node matches OSM`, Math.hypot(t.node[0] - nx, t.node[1] - nz) <= 0.5 ? 1 : 0, 1, 0);
    near(`toll ${id} canopy baked`, world.canopies.some(c => c.id === canopy) ? 1 : 0, 1, 0);
    near(`toll ${id} cabin within 9m of node`,
      Math.hypot(t.cabin[0] - nx, t.cabin[1] - nz) <= 9 ? 1 : 0, 1, 0);
    near(`toll ${id} cabin clear of carriageway`, clearance(t.cabin[0], t.cabin[1]) > 0.35 ? 1 : 0, 1, 0);
  }
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  near('props builds NICE tolls', /NICE_TOLLS/.test(propsSrc) ? 1 : 0, 1, 0);
}

// Transmission lines (run 205, OSM north tile run 171): a 220 kV line
// (way 279368505, cables=6) crosses PESU EC with five towers inside the
// campus polygon, and a 66 kV line (way 383587957, cables=6) crosses
// the north of the baked area. Neither was built at all. Tower
// positions/spans/voltages are measured; heights are the standard
// double-circuit lattice sizes (OSM has no height tags).
{
  let mod = null;
  try { mod = await import('../src/world/power.js'); } catch { /* pre-fix */ }
  near('power module present', mod ? 1 : 0, 1, 0);
  const lines = mod?.POWER_LINES ?? [];
  near('power line count', lines.length, 2, 0);
  for (const [kv, towers, inside] of [
    [220, [[691.7,-463.9],[450.6,-343.4],[186.6,-203.3],[48.0,81.1],[-49.3,69.6],[-158.0,168.2],[-244.9,252.6],[-340.9,330.1],[-627.1,504.0],[-794.3,611.5],[-1011.8,733.7]], 5],
    [66, [[-436.5,-720.1],[-263.5,-492.3],[2.6,-195.3],[136.5,-50.3],[289.0,43.2],[495.9,170.1],[701.9,297.5]], 0],
  ]) {
    const line = lines.find(l => l.kv === kv);
    near(`${kv}kV line present`, line ? 1 : 0, 1, 0);
    if (!line) continue;
    near(`${kv}kV cables`, line.cables, 6, 0);
    near(`${kv}kV tower count in bounds`, line.towers.length, towers.length, 0);
    for (const [tx, tz] of towers)
      near(`${kv}kV tower at (${tx},${tz})`,
        line.towers.some(t => Math.hypot(t.at[0] - tx, t.at[1] - tz) <= 0.5) ? 1 : 0, 1, 0);
    near(`${kv}kV towers inside campus`, line.towers.filter(t => insideOutline(t.at[0], t.at[1], world.campus)).length, inside, 0);
    // No tower stands inside a building; centres clear the carriageway
    // or sit on its edge (legs straddle the verge, run 205 sheet).
    near(`${kv}kV towers inside buildings`,
      line.towers.filter(t => world.buildings.some(b => insideOutline(t.at[0], t.at[1], b.pts))).length, 0, 0);
    // Tower 2836072453's real node centre sits 1.41 m inside a campus
    // service-road edge (legs straddle the verge; run 297 re-projection
    // — the old >= -1 bound was calibrated on the scaled-z position).
    near(`${kv}kV tower centres road clearance >= -1.5m`,
      line.towers.every(t => clearance(t.at[0], t.at[1]) >= -1.5) ? 1 : 0, 1, 0);
    // Crossarms perpendicular to the line: arm axis dot span direction ~0.
    let worstDot = 0;
    line.towers.forEach((t, i) => {
      const a = line.towers[Math.max(0, i - 1)].at, b = line.towers[Math.min(line.towers.length - 1, i + 1)].at;
      const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
      worstDot = Math.max(worstDot, Math.abs((t.arm[0] * dx + t.arm[1] * dz) / L));
    });
    near(`${kv}kV crossarms perpendicular to spans`, worstDot <= 0.05 ? 1 : 0, 1, 0);
    // Conductors leave the baked bounds toward the next real towers.
    near(`${kv}kV line has exit points both ends`,
      line.exits?.length === 2 && line.exits.every(e =>
        e[0] < world.bounds[0] || e[0] > world.bounds[2] || e[1] < world.bounds[1] || e[1] > world.bounds[3]) ? 1 : 0, 1, 0);
  }
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  near('props builds power lines', /POWER_LINES/.test(propsSrc) ? 1 : 0, 1, 0);
}

// EC metro surroundings deeper (run 207, OSM tiles run 171): named nodes
// inside baked but unnamed buildings around Electronic City station, plus
// two BMTC platforms with no shelter. Axis Bank's host also carries its
// ATM and Felicity Spa (Western silicon hotel Building), so it gets a
// place label only — the building must stay unnamed.
{
  for (const [name, nx, nz, bid, named] of [
    ['Action One Shop', 68.9, 790.9, 'osm344699307', true],
    ['Canply Plywood', -269.9, 221.7, 'osm345013835', true],
    ['Wipro Ahmed Plaza', -289.0, 200.6, 'osm345013837', true],
    ['Axis Bank', 178.8, 803.5, 'osm347415452', false],
  ]) {
    const place = world.places.find(p => p.name === name && p.rank === 2);
    near(`place ${name} present rank 2`, place ? 1 : 0, 1, 0);
    near(`OSM point for ${name} inside its place`, place && insideOutline(nx, nz, place.pts) ? 1 : 0, 1, 0);
    const b = world.buildings.find(b => b.id === bid);
    near(`OSM point for ${name} inside host ${bid}`, b && insideOutline(nx, nz, b.pts) ? 1 : 0, 1, 0);
    near(`building ${bid} ${named ? `named ${name}` : 'stays unnamed (multi-tenant)'}`,
      b && (named ? b.name === name : !b.name) ? 1 : 0, 1, 0);
  }
  // BMTC platforms: Electronic City PESIT College node 13062011352 at
  // (-314.0, 275.3) and Konappana Agrahara node 1726116452 at (170.2, 832.5)
  // (its sheltered pair at z 925 is beyond the baked bounds). Rot 2.23:
  // long axis along the road, front (sin, cos) NE toward the carriageway.
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  const shelters = [...propsSrc.matchAll(/shelter\((-?[\d.]+),\s*(-?[\d.]+),\s*(-?[\d.]+|Math\.PI)\)/g)]
    .map(m => [Number(m[1]), Number(m[2]), m[3] === 'Math.PI' ? Math.PI : Number(m[3])]);
  for (const [label, sx, sz] of [['Electronic City PESIT College', -314.0, 275.3],
    ['Konappana Agrahara south', 170.2, 832.5]]) {
    const hit = shelters.find(([x, z]) => Math.hypot(x - sx, z - sz) <= 6);
    near(`${label} bus shelter at OSM platform`, hit ? 1 : 0, 1, 0);
    near(`${label} shelter rot faces road`, hit ? hit[2] : 0, 2.23, 0.05);
  }
}

// VRR Nest Amphitheater (run 208, OSM way 1558911793): fan polygon
// 18.0 x 13.5 m, stage apex east at (-229.3,-362.3), seating arc west.
// It was the only leisure polygon in bounds with no structure or label.
{
  const ab = bbox(AMPHITHEATRE.pts);
  near('amphitheatre bbox width', ab.w, 18.0, 0.3);
  near('amphitheatre bbox depth', ab.d, 13.5, 0.3);
  near('amphitheatre stage is east apex',
    AMPHITHEATRE.stage[0] === Math.max(...AMPHITHEATRE.pts.map(p => p[0])) ? 1 : 0, 1, 0);
  near('amphitheatre tiers rise away from stage',
    AMPHITHEATRE.tiers.every((t, i, a) => i === 0 || (t.scale > a[i - 1].scale && t.h > a[i - 1].h)) ? 1 : 0, 1, 0);
  const scaled = AMPHITHEATRE.tiers.flatMap(t => AMPHITHEATRE.pts.map(([x, z]) => [
    AMPHITHEATRE.stage[0] + (x - AMPHITHEATRE.stage[0]) * t.scale,
    AMPHITHEATRE.stage[1] + (z - AMPHITHEATRE.stage[1]) * t.scale]));
  const edgeDist = (x, z, pts) => Math.min(...pts.map((p, i) => toPiece(x, z, p, pts[(i + 1) % pts.length])));
  near('amphitheatre tier points inside OSM polygon',
    scaled.every(([x, z]) => insideOutline(x, z, AMPHITHEATRE.pts) || edgeDist(x, z, AMPHITHEATRE.pts) <= 0.05) ? 1 : 0, 1, 0);
  const place = world.places.find(p => p.name === AMPHITHEATRE.name && p.rank === 2);
  near('place VRR Nest Amphitheater present rank 2', place ? 1 : 0, 1, 0);
  near('amphitheatre centroid inside its place',
    place && insideOutline(ab.cx, ab.cz, place.pts) ? 1 : 0, 1, 0);
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  near('props builds amphitheatre tiers', /AMPHITHEATRE/.test(propsSrc) ? 1 : 0, 1, 0);
}

// East private gate + advertising column (run 210, OSM nodes 11173367423 /
// 14183361816): gate on the 5.5 m campus-road centreline at the boundary,
// column inside the SW boundary near the main entrance.
{
  const roadDist = (x, z) => Math.min(...world.roads.flatMap(r =>
    r.pts.slice(1).map((b, i) => toPiece(x, z, r.pts[i], b) - r.w / 2)));
  near('east gate node on campus road centreline', roadDist(...EAST_GATE.node), -EAST_GATE.roadW / 2, 0.3);
  const boundDist = Math.min(...world.campus.map((a, i) =>
    toPiece(...EAST_GATE.node, a, world.campus[(i + 1) % world.campus.length])));
  near('east gate at campus boundary', boundDist, 2.7, 0.6);
  near('advertising column clear of carriageways', roadDist(...AD_COLUMN.node) > 20 ? 1 : 0, 1, 0);
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  near('props builds east gate', /EAST_GATE/.test(propsSrc) ? 1 : 0, 1, 0);
  near('props builds advertising column', /AD_COLUMN/.test(propsSrc) ? 1 : 0, 1, 0);
}

// Compound gates (run 212, OSM barrier=gate sweep of run-171 tiles): 74 gate
// nodes in baked bounds; main pair + east gate already built, the other 71
// (67 private, 3 permissive, 1 untagged) must stand in GATES at their nodes.
{
  const GATES = gatesMod.GATES ?? [];
  near('compound gates count', GATES.length, 71, 0);
  near('permissive gates open', GATES.filter(g => g[5]).length, 3, 0);
  const byId = id => GATES.find(g => g[0] === id);
  const hpA = byId(12695919897), hpB = byId(12695919896);
  near('HP Avenue gate A x', hpA?.[1] ?? 0, -65.6, 0.6);
  near('HP Avenue gate A z', hpA?.[2] ?? 0, 654.2, 0.6);
  near('HP Avenue gate B x', hpB?.[1] ?? 0, -56.4, 0.6);
  near('HP Avenue gates span the 7.6 m avenue',
    hpA && hpB && hpA[4] === 7.6 && hpB[4] === 7.6 && hpA[5] && hpB[5] ? 1 : 0, 1, 0);
  const gate1 = byId(14181321211);
  near('Gate 1 layout gate shut on its road',
    gate1 && Math.abs(gate1[1] + 158.3) < 0.6 && Math.abs(gate1[2] + 270.4) < 0.6 && !gate1[5] ? 1 : 0, 1, 0);
  near('no compound gate inside campus polygon',
    GATES.some(g => insideOutline(g[1], g[2], world.campus)) ? 1 : 0, 0, 0);
  const roadDist = (x, z) => Math.min(...world.roads.flatMap(r =>
    r.pts.slice(1).map((b, i) => toPiece(x, z, r.pts[i], b))));
  // On-road gates sit on their centreline; the two standalone driveway gates
  // (11010107060/61) sit 9.2/9.8 m off the main road by measurement.
  const offRoad = new Set([11010107060, 11010107061]);
  // 11383111825's node measures 2.86 m off the baked centreline (baked road
  // simplified away from the OSM way); the gate stays at its node.
  near('gates on road centrelines',
    GATES.filter(g => !offRoad.has(g[0]) && g[0] !== 11383111825)
      .every(g => roadDist(g[1], g[2]) <= 1.2) ? 1 : 0, 1, 0);
  const offsetGate = byId(11383111825);
  near('offset gate node distance as measured',
    offsetGate ? roadDist(offsetGate[1], offsetGate[2]) : 0, 2.86, 0.3);
  near('driveway gates off main road as measured',
    GATES.filter(g => offRoad.has(g[0])).every(g => roadDist(g[1], g[2]) > 8) ? 1 : 0, 1, 0);
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  near('props builds compound gates', /GATES/.test(propsSrc) ? 1 : 0, 1, 0);
}

// EC pedestrian furniture (run 214, OSM run-171 tiles): two turnstiles on
// the park footways west of the station, the fitness station by the stone
// benches, a guidepost by the NICE link, the HP Avenue CCTV pole pair and
// the Service Road zebra — none existed in game.
{
  const P = signalsMod.EC_PEDESTRIAN ?? {};
  const roadClear = (x, z) => Math.min(...world.roads.flatMap(r =>
    r.pts.slice(1).map((b, i) => toPiece(x, z, r.pts[i], b) - r.w / 2)));
  near('turnstiles count', (P.turnstiles ?? []).length, 2, 0);
  near('turnstile 1 x', P.turnstiles?.[0]?.at[0] ?? 0, -333.7, 0.6);
  near('turnstile 1 z', P.turnstiles?.[0]?.at[1] ?? 0, 642.2, 0.6);
  near('turnstile 2 x', P.turnstiles?.[1]?.at[0] ?? 0, -307.5, 0.6);
  near('turnstile 2 z', P.turnstiles?.[1]?.at[1] ?? 0, 659.0, 0.6);
  near('fitness station x', P.fitness?.[0] ?? 0, -175.4, 0.6);
  near('fitness station z', P.fitness?.[1] ?? 0, 676.8, 0.6);
  near('fitness clear of carriageways', P.fitness && roadClear(P.fitness[0], P.fitness[1]) > 5 ? 1 : 0, 1, 0);
  near('guidepost x', P.guidepost?.[0] ?? 0, -52.0, 0.6);
  near('guidepost z', P.guidepost?.[1] ?? 0, 525.1, 0.6);
  // The second tourism=information node (11942790682, -658.7, 388.5)
  // stays unbuilt (DESIGN, reaffirmed run 304): it is a vertex of the
  // NICE viaduct bridge outline 4.8 m from the motorway centreline,
  // inside the 12 m carriageway — no honest host for a finger post.
  // Guard it so a later sweep does not build it without new evidence.
  near('guidepost 2 deliberately unbuilt', P.guidepost2 ? 1 : 0, 0, 0);
  near('cctv pole by its nodes', P.cctv && Math.hypot(P.cctv.pole[0] + 55.9, P.cctv.pole[1] - 661.85) < 2.5 ? 1 : 0, 1, 0);
  near('cctv fixed camera faces NE (dir 30)', P.cctv && Math.abs(P.cctv.rot - 2.62) < 0.05 ? 1 : 0, 1, 0);
  near('zebra x', P.zebra?.at[0] ?? 0, 110.6, 0.6);
  near('zebra z', P.zebra?.at[1] ?? 0, 758.5, 0.6);
  near('zebra spans Service Road width', P.zebra?.width ?? 0, 7.6, 0.1);
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  near('props builds EC pedestrian furniture', /EC_PEDESTRIAN/.test(propsSrc) ? 1 : 0, 1, 0);
}

// NICE Road high-mast lamps (run 216, OSM run-171 tiles): the only four
// highway=street_lamp nodes in the baked bounds, all lamp_mount=
// high_mast on the NICE corridor — none existed in game.
{
  const mod = await import('../src/world/highmast.js').catch(() => ({}));
  const M = mod.HIGH_MASTS ?? [];
  const roadClear = (x, z) => Math.min(...world.roads.flatMap(r =>
    r.pts.slice(1).map((b, i) => toPiece(x, z, r.pts[i], b) - r.w / 2)));
  const want = [
    [11942790479, -425.7, 400.2], [11942790622, -699.7, 393.7],
    [11942790636, -877.3, 367.8], [11944017981, -786.1, 316.1],
  ];
  near('high-mast count', M.length, 4, 0);
  for (const [id, x, z] of want) {
    const m = M.find(e => e.id === id);
    near(`high-mast ${id} x`, m?.at[0] ?? 0, x, 0.6);
    near(`high-mast ${id} z`, m?.at[1] ?? 0, z, 0.6);
    near(`high-mast ${id} clear of carriageways`, m && roadClear(m.at[0], m.at[1]) > 4 ? 1 : 0, 1, 0);
  }
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  near('props builds high-masts', /HIGH_MASTS/.test(propsSrc) ? 1 : 0, 1, 0);
}


// EC ambient traffic (run 217): the EC pack had NO traffic lanes at all
// (campus.json had no `traffic` config; only RR did), so Hosur Road was
// empty and the run-189 mate-traffic code never met a car. Lanes must
// exist, cover both Hosur carriageways end to end (HP break to Beratena
// turnaround), and stay on baked carriageways.
{
  const lanes = world.traffic?.lanes ?? [];
  near('EC traffic lanes exist', lanes.length >= 40 ? 1 : 0, 1, 0);
  const cars = lanes.reduce((n, l) => n + Math.max(1, Math.floor(l.len / l.every)), 0);
  near('EC traffic car count sane', cars >= 200 && cars <= 550 ? 1 : 0, 1, 0);
  near('campus.json carries traffic config', campus.traffic?.r > 0 ? 1 : 0, 1, 0);
  // Ground trunk lanes near each circuit checkpoint on both carriageways
  // (turnaround crossing itself has no through lane; checkpoints 0..7 NW
  // and 8..13 SE, sampled at the named points).
  const trunk = lanes.filter(l => l.kind === 'trunk' && !l.y);
  for (const [i, label] of [[3, 'NW EC station'], [5, 'NW PESU'], [6, 'NW Beratena leg'],
      [9, 'SE Beratena station'], [10, 'SE PESU'], [12, 'SE EC station']]) {
    const [x, z] = CIRCUIT.points[i];
    const d = Math.min(...trunk.flatMap(l => l.pts.map(q => Math.hypot(q[0] - x, q[1] - z))), 999);
    near(`trunk traffic lane at ${label}`, d <= 6 ? 1 : 0, 1, 0);
  }
  // Every lane point sits on/near a baked road or deck centreline.
  const centrelines = [...world.roads, ...world.decks];
  let worst = 0;
  for (const l of lanes) for (let k = 0; k < l.pts.length; k += 5) {
    const [x, z] = l.pts[k];
    let best = 999;
    for (const r of centrelines) for (let j = 1; j < r.pts.length; j++)
      best = Math.min(best, toPiece(x, z, r.pts[j - 1], r.pts[j]) - r.w / 2);
    worst = Math.max(worst, best);
  }
  near('traffic lanes on carriageways (worst overshoot m)', worst <= 1.5 ? 1 : 0, 1, 0);
}

// Roadside leftovers (run 218, whole-bounds class sweep of run-171 OSM
// tiles): memorial stone in Doddathogur Park, SOS emergency phone on
// the Elevated Expressway deck, 50 km/h sign on the NICE link, and
// four named places the earlier radius sweeps missed.
{
  const R = signalsMod.EC_ROADSIDE ?? {};
  const roadClear = (x, z) => Math.min(...world.roads.flatMap(r =>
    r.pts.slice(1).map((b, i) => toPiece(x, z, r.pts[i], b) - r.w / 2)));
  near('memorial stone x', R.memorial?.at[0] ?? 0, -320.1, 0.6);
  near('memorial stone z', R.memorial?.at[1] ?? 0, 607.7, 0.6);
  near('memorial clear of carriageways', R.memorial && roadClear(...R.memorial.at) > 0 ? 1 : 0, 1, 0);
  // SOS phone: OSM node is a vertex of the baked expressway deck; the
  // box stands on its left verge at deck height, not on the road below.
  const deck = world.decks.find(d => d.name === 'Electronic City Elevated Expressway');
  near('expressway deck exists', deck ? 1 : 0, 1, 0);
  const deckOff = R.sosPhone && deck ? Math.min(...deck.pts.slice(1).map((b, i) =>
    toPiece(R.sosPhone.at[0], R.sosPhone.at[1], deck.pts[i], b))) : 0;
  near('SOS phone on deck verge (offset from centreline)', deckOff > deck.w / 2 && deckOff < deck.w / 2 + 1.5 ? 1 : 0, 1, 0);
  near('SOS phone at deck height', R.sosPhone?.y ?? 0, deck?.y ?? -1, 0.1);
  near('maxspeed sign limit', R.maxspeed?.limit ?? 0, 50, 0);
  near('maxspeed sign near its OSM node', R.maxspeed &&
    Math.hypot(R.maxspeed.at[0] + 286.4, R.maxspeed.at[1] - 416.6) < 7 ? 1 : 0, 1, 0);
  near('maxspeed sign clear of carriageways', R.maxspeed && roadClear(...R.maxspeed.at) > 0 ? 1 : 0, 1, 0);
  for (const [name, nx, nz] of [
    ['Delhivery Courier and Cargo', 300.6, 659.0],
    ['Wow! Momo', -393.3, 17.0],
    ['Looking Good Furniture', -991.1, -572.4],
    ['Mme Sch Konnappana Agrahara', -572.2, 770.7],
  ]) {
    const place = world.places.find(p => p.name === name && p.rank === 2);
    const [cx, cz] = place ? centroid(place.pts) : [0, 0];
    near(`place ${name} within 25m of OSM node`, place && Math.hypot(cx - nx, cz - nz) <= 25 ? 1 : 0, 1, 0);
    near(`campus.json carries ${name}`, campus.places.some(p => p.name === name) ? 1 : 0, 1, 0);
  }
  // EC named-node sweep (run 229): every named non-highway way was
  // already labelled; these 6 named nodes stood unlabelled (3
  // hospitals, locksmith, spa, Suzuki). Station/entrance nodes and
  // the campus's old PESIT name are duplicates of standing places.
  for (const [name, nx, nz] of [
    ['Swamy Hospital', -29.0, 724.8],
    ['Computerised Keys Locksmith', 8.5, 701.4],
    ['Oxford Hospital', 86.2, 353.3],
    ['Ramakrishna Hospital', -223.5, 829.1],
    ['Felicity Spa', 180.4, 806.5],
    ['Suzuki', -1008.1, -720.5],
  ]) {
    const place = world.places.find(p => p.name === name && p.rank === 2);
    const [cx, cz] = place ? centroid(place.pts) : [0, 0];
    near(`place ${name} within 25m of OSM node`, place && Math.hypot(cx - nx, cz - nz) <= 25 ? 1 : 0, 1, 0);
    near(`campus.json carries ${name}`, campus.places.some(p => p.name === name) ? 1 : 0, 1, 0);
  }
  near('Metro building keeps its name', world.buildings.find(b => b.id === 'osm250070608')?.name === 'Metro' ? 1 : 0, 1, 0);
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  near('props builds roadside furniture', /EC_ROADSIDE/.test(propsSrc) ? 1 : 0, 1, 0);
}

// Landmark leftovers (run 220, from the run-218 sheet): the only
// in-bounds water tower, five playgrounds baked as bare grass, the
// metal fence along the trunk verge, three rooftop solar plants whose
// hosts had no solar rows, and the two campus parking entrances
// (vertices of the already-baked private parking aisle — no separate
// geometry, recorded so the class is closed).
{
  const roadClear = (x, z) => Math.min(...world.roads.flatMap(r =>
    r.pts.slice(1).map((b, i) => toPiece(x, z, r.pts[i], b) - r.w / 2)));
  const WT = landmarksMod.EC_WATER_TOWER;
  near('water tower x', WT?.at[0] ?? 0, -829.2, 0.6);
  near('water tower z', WT?.at[1] ?? 0, 739.9, 0.6);
  near('water tower tank radius (7.5m footprint)', WT?.r ?? 0, 3.75, 0.3);
  near('water tower clear of carriageways', WT && roadClear(...WT.at) > 5 ? 1 : 0, 1, 0);
  const PG = landmarksMod.EC_PLAYGROUNDS ?? [];
  near('playgrounds in bounds', PG.length, 5, 0);
  for (const [id, cx, cz] of [
    [1150351162, 208.3, -541.2], [1327760568, -474.4, -693.3],
    [1433506084, -866.4, -198.4], [1433506088, -914.3, -268.5],
    [1422502690, -267.9, 686.6],
  ]) {
    const pg = PG.find(p => p.id === id);
    near(`playground ${id} centre`, pg && Math.hypot(pg.at[0] - cx, pg.at[1] - cz) < 2 ? 1 : 0, 1, 0);
    near(`playground ${id} equipment inside its polygon`,
      pg && pg.kit.every(([u, v]) => {
        const c = Math.cos(pg.rot), s = Math.sin(pg.rot);
        return insideOutline(pg.at[0] + u * c + v * s, pg.at[1] - u * s + v * c, pg.pts);
      }) ? 1 : 0, 1, 0);
    near(`playground ${id} clear of carriageways`, pg && roadClear(...pg.at) > 3 ? 1 : 0, 1, 0);
  }
  // Playground equipment nodes (run 305): OSM does carry equipment
  // nodes for the fifth playground — playground=slide 13072783976 at
  // (-271.8, 688.9) and playground=seesaw 13072783975 at
  // (-267.0, 688.6), projected with the EC origin — but the kit was
  // authored generic: the built slide stood 7.9 m east of its node,
  // the seesaw 5.1 m north, and the swings sat on the real slide
  // spot. Slide/seesaw anchors must sit on their nodes.
  {
    const pg = PG.find(p => p.id === 1422502690);
    const anchor = i => {
      const [u, v] = pg.kit[i], c = Math.cos(pg.rot), s = Math.sin(pg.rot);
      return [pg.at[0] + u * c + v * s, pg.at[1] - u * s + v * c];
    };
    const [sx, sz] = anchor(0), [ex, ez] = anchor(2);
    near('playground slide on OSM node 13072783976',
      Math.hypot(sx + 271.8, sz - 688.9) < 0.6 ? 1 : 0, 1, 0);
    near('playground seesaw on OSM node 13072783975',
      Math.hypot(ex + 267.0, ez - 688.6) < 0.6 ? 1 : 0, 1, 0);
  }
  const F = landmarksMod.EC_FENCE;
  near('fence polyline points', F?.pts.length ?? 0, 6, 0);
  near('fence starts at OSM vertex', F && Math.hypot(F.pts[0][0] - 114.0, F.pts[0][1] - 771.5) < 0.6 ? 1 : 0, 1, 0);
  near('fence length ~140m', F ? F.pts.slice(1).reduce((a, p, i) =>
    a + Math.hypot(p[0] - F.pts[i][0], p[1] - F.pts[i][1]), 0) : 0, 140, 8);
  for (const id of ['osm345018272', 'osm345018273', 'osm1267842326']) {
    near(`solar host ${id} has solar rows`, world.buildings.find(b => b.id === id)?.solar ? 1 : 0, 1, 0);
    near(`campus.json override solar ${id}`, campus.osm[id.slice(3)]?.solar ? 1 : 0, 1, 0);
  }
  const PE = landmarksMod.EC_PARKING_ENTRANCES ?? [];
  near('parking entrances recorded', PE.length, 2, 0);
  for (const [x, z] of [[69.4, 68.4], [72.9, 75.4]])
    near(`parking entrance (${x},${z}) on baked aisle`,
      PE.some(p => Math.hypot(p[0] - x, p[1] - z) < 0.6) && roadClear(x, z) < 0 ? 1 : 0, 1, 0);
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  near('props builds landmarks', /EC_WATER_TOWER/.test(propsSrc) && /EC_PLAYGROUNDS/.test(propsSrc) ? 1 : 0, 1, 0);
}

// RR compound gates (run 222, OSM barrier=gate sweep of data/rr/raw/osm.json,
// the RR bake source): 28 gate nodes in baked bounds stood as nothing —
// private compounds/layouts read as open shortcuts, the EC run-212 class on
// the RR map. 27 private + 1 untagged; the 4 at the campus entrance cluster
// (165,-44)/(166,-39) service + footway pair, on the entrance road from the
// tertiary at (196,-50)) stay open like EC's main pair, the other 24 shut.
{
  const rr = JSON.parse(readFileSync(new URL('../public/data/rr/world.json', import.meta.url)));
  const G = gatesMod.RR_GATES ?? [];
  near('RR compound gates count', G.length, 28, 0);
  near('RR entrance gates open', G.filter(g => g[5]).length, 4, 0);
  const byId = id => G.find(g => g[0] === id);
  const ent = byId(6484944133);
  near('RR entrance gate x', ent?.[1] ?? 0, 165.6, 0.6);
  near('RR entrance gate z', ent?.[2] ?? 0, -44.2, 0.6);
  near('RR entrance gates span the 5.5 m campus road open',
    [6484944133, 6484944169].every(id => { const g = byId(id); return g && g[4] === 5.5 && g[5]; }) ? 1 : 0, 1, 0);
  const shut = byId(6484944151);
  near('RR untagged campus-stub gate shut at its node',
    shut && Math.abs(shut[1] - 130.2) < 0.6 && Math.abs(shut[2] - 10) < 0.6 && !shut[5] ? 1 : 0, 1, 0);
  const roadDist = (x, z) => Math.min(...rr.roads.flatMap(r =>
    r.pts.slice(1).map((b, i) => toPiece(x, z, r.pts[i], b))));
  // On-road gates sit on their centreline (measured d <= 0.44 m); the
  // pedestrian entrance node 6484950574 measures 1.62 m off the footway
  // centreline and stays at its node.
  near('RR gates on road centrelines',
    G.filter(g => g[0] !== 6484950574).every(g => roadDist(g[1], g[2]) <= 0.6) ? 1 : 0, 1, 0);
  const ped = byId(6484950574);
  near('RR pedestrian gate node distance as measured',
    ped ? roadDist(ped[1], ped[2]) : 0, 1.62, 0.3);
  near('no shut RR gate inside campus entrance road',
    G.filter(g => !g[5] && Math.hypot(g[1] - 165, g[2] + 41) < 15).length, 0, 0);
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  near('props builds RR gates', /RR_GATES/.test(propsSrc) ? 1 : 0, 1, 0);
}

// RR road barriers (run 224, OSM barrier sweep of data/rr/raw/osm.json):
// 8 guard_rail ways (2008 m in bounds) + 5 jersey_barrier ways (310 m)
// stood as nothing — the NICE Expressway edges, the ORR/NICE interchange
// loops and the Outer Ring Road median read as open grass. Ways clipped
// to the baked bounds (z ±640); endpoints/lengths below are the OSM
// polylines projected with the RR origin, measured run 224.
{
  const mod = await import('../src/world/rr-barriers.js').catch(() => ({}));
  const rails = mod.RR_GUARD_RAILS ?? [], jersey = mod.RR_JERSEY ?? [];
  const len = pts => pts.reduce((a, p, i) => i ? a + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0, 0);
  near('RR guard rail ways', rails.length, 8, 0);
  near('RR jersey barrier ways', jersey.length, 5, 0);
  near('RR guard rail length in bounds (m)', rails.reduce((a, [, pts]) => a + len(pts), 0), 2008, 6);
  near('RR jersey length in bounds (m)', jersey.reduce((a, [, pts]) => a + len(pts), 0), 310, 4);
  const byId = (rows, id) => rows.find(r => r[0] === id)?.[1] ?? [];
  const east = byId(rails, 1287465047), orr = byId(jersey, 1365868051);
  near('NICE east guard rail north end x', east[0]?.[0] ?? 0, -315.2, 0.6);
  near('NICE east guard rail north end z', east[0]?.[1] ?? 0, -91.4, 0.6);
  near('ORR median jersey east end x', orr[0]?.[0] ?? 0, 533.7, 0.6);
  near('ORR median jersey west end x', orr.at(-1)?.[0] ?? 0, 415.3, 0.6);
  near('barriers clipped to baked bounds',
    [...rails, ...jersey].every(([, pts]) => pts.every(p => Math.abs(p[1]) <= 640.1)) ? 1 : 0, 1, 0);
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  near('props builds RR barriers', /RR_GUARD_RAILS/.test(propsSrc) && /RR_JERSEY/.test(propsSrc) ? 1 : 0, 1, 0);
}

// RR campus features (run 225, OSM sweep of data/rr/raw/osm.json):
// 3 fountains (incl. Pi R Cube), PES Globe sculpture, 2 mural walls,
// 2 park gazebos and the 24.6 x 24.5 m shelter way stood as nothing.
// Motorcycle parking already bakes to parking areas; pitches to
// field/court areas. Positions below are the OSM nodes/polygons
// projected with the RR origin, measured run 225.
{
  const mod = await import('../src/world/rr-features.js').catch(() => ({}));
  const fountains = mod.RR_FOUNTAINS ?? [], shelter = mod.RR_SHELTER ?? [];
  const bbox = pts => [Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1])),
    Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1]))];
  near('RR fountain basins', fountains.length, 2, 0);
  const big = bbox(fountains.find(f => f[0] === 691142527)?.[1] ?? [[0, 0]]);
  near('big fountain width (m)', big[2] - big[0], 11.0, 0.3);
  near('big fountain depth (m)', big[3] - big[1], 18.1, 0.3);
  const sh = bbox(shelter.length ? shelter : [[0, 0]]);
  near('RR shelter width (m)', sh[2] - sh[0], 24.6, 0.3);
  near('RR shelter depth (m)', sh[3] - sh[1], 24.5, 0.3);
  near('Pi R Cube x', mod.RR_PI_R_CUBE?.[0] ?? 0, 4.6, 0.3);
  near('PES Globe x', mod.RR_GLOBE?.[0] ?? 0, 95.8, 0.3);
  near('PES Globe z', mod.RR_GLOBE?.[1] ?? 0, -48.9, 0.3);
  near('RR mural walls', (mod.RR_MURALS ?? []).length, 2, 0);
  near('RR gazebos', (mod.RR_GAZEBOS ?? []).length, 2, 0);
  // Run 299 sweep leftovers: the only amenity=bench node in the RR
  // bounds (4243886023, by the Pi R Cube fountain) and the only
  // amenity=toilets node (11279447635, Vidyanagara Park south end)
  // stood as nothing.
  near('RR bench x', mod.RR_BENCH?.[1] ?? 0, -2.4, 0.3);
  near('RR bench z', mod.RR_BENCH?.[2] ?? 0, 111.0, 0.3);
  near('RR toilets x', mod.RR_TOILETS?.[1] ?? 0, 537.2, 0.3);
  near('RR toilets z', mod.RR_TOILETS?.[2] ?? 0, 95.0, 0.3);
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  near('props builds RR features', /RR_FOUNTAINS/.test(propsSrc) && /RR_GLOBE/.test(propsSrc) ? 1 : 0, 1, 0);
  near('props builds RR bench + toilets', /RR_BENCH/.test(propsSrc) && /RR_TOILETS/.test(propsSrc) ? 1 : 0, 1, 0);
}

// RR boundary leftovers (run 226, OSM sweep of data/rr/raw/osm.json):
// barrier=wall 86.7 m, barrier=fence chain_link 114 m and 2 NICE
// barrier=toll_booth nodes under canopy osm172851181 stood as nothing.
// Positions are the OSM ways/nodes projected with the RR origin.
{
  const mod = await import('../src/world/rr-boundary.js').catch(() => ({}));
  const len = pts => pts.reduce((a, p, i) => i ? a + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0, 0);
  near('RR boundary wall length (m)', len(mod.RR_WALL?.[1] ?? []), 86.7, 0.5);
  near('RR chain-link fence length (m)', len(mod.RR_CHAIN_LINK?.[1] ?? []), 114, 0.5);
  near('RR wall north end x', mod.RR_WALL?.[1]?.[0]?.[0] ?? 0, -273.1, 0.3);
  near('RR fence south end z', mod.RR_CHAIN_LINK?.[1]?.at(-1)?.[1] ?? 0, -173.2, 0.3);
  const tolls = mod.RR_TOLLS ?? [];
  near('RR toll booths', tolls.length, 2, 0);
  near('RR toll node 1 x', tolls[0]?.node?.[0] ?? 0, -364.7, 0.3);
  near('RR toll node 2 x', tolls[1]?.node?.[0] ?? 0, -307, 0.3);
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  near('props builds RR boundary', /RR_WALL/.test(propsSrc) && /RR_TOLLS/.test(propsSrc) ? 1 : 0, 1, 0);
}

// RR named nodes (run 227, last run-222 sweep class): 23 OSM named
// nodes in the RR bounds carried no place label — campus shops,
// libraries, mess, gym, artwork built in run 225, off-campus shops.
// Each must be a rank-2 place containing its OSM node (8x8 m square
// on the node, or the host footprint for Krishna Cake Palace /
// Coffee House, whose buildings also carry the name). The campus
// Union Bank branch node shares its name with the existing place
// and gets no duplicate.
{
  const rrCampus = JSON.parse(readFileSync(new URL('../data/rr/campus.json', import.meta.url)));
  for (const [name, nx, nz] of [
    ['Cafe Coffee Day Express', -7.62, 129.81], ['PES South Indian Mess', 50.44, 155.35],
    ['Shapes Gym', 623.42, 157.18], ['Castrol Bike Repairs', 627.65, 429.85],
    ['PESU Sports Center', -29.42, 62.09], ['Celestial Heights', -8.97, 78.14],
    ['Lending Library', 115.70, 144.08], ['Krishna Cake Palace', 41.69, 564.91],
    ['Nandini', 50.14, 567.24], ['Ba Guru Thindi Madona', 75.02, 584.47],
    ['Sundar Mahal', 507.55, -460.13], ['Campus Mart', 0.14, -107.84],
    ['Nescafe', -2.08, -90.68], ['Food Corner', -6.03, -95.42],
    ['Fruit Juice Shop', -3.81, -82.44], ['Reference Library', 61.27, -66.67],
    ['Nandini Parlour', 227.82, -25.48], ['Coffee House', 240.19, -18.63],
    ['HDFC Bank', 234.00, -24.10], ['Pi R Cube', 4.59, 124.71],
    ['PES Globe', 95.81, -48.92], ['PES Wall Art - 1', 108.81, 83.62],
    ['PES Wall Art 2', 199.36, -36.19],
  ]) {
    const place = rr.places.find(p => p.name === name && p.rank === 2);
    near(`RR place ${name} contains its OSM node`,
      place && insideOutline(nx, nz, place.pts) ? 1 : 0, 1, 0);
    near(`RR campus.json carries ${name}`,
      rrCampus.places.some(p => p.name === name) ? 1 : 0, 1, 0);
  }
  for (const [name, id] of [['Krishna Cake Palace', 'ob-1370'], ['Coffee House', 'osm347044166']]) {
    const b = rr.buildings.find(b => b.id === id);
    near(`RR building ${id} named ${name}`, b?.name === name ? 1 : 0, 1, 0);
  }
}

// RR named ways (run 228): 9 OSM named ways in the RR bounds carried
// no place label — the NICE toll canopy, two fuel polygons, the Open
// Air Theatre on campus, Pase Sports Arena, and four residential /
// religious landuse polygons. Each must be a rank-2 place on its OSM
// polygon (bbox below, projected with the RR origin). Name variants
// already labelled (G-Block/G Block, F-Block/F Block, Prof.MRD
// Block/MRD Block, South Thindies (Food Point)/South Thindies,
// Golden Jubilee Block (GJBC)) and the descriptive 'former football
// ground' (now the turf) get no duplicate.
{
  const rrCampus = JSON.parse(readFileSync(new URL('../data/rr/campus.json', import.meta.url)));
  for (const [name, w, d] of [
    ['NICE Tollgate', 115.1, 29.9], ['Skyline Apartments', 138.5, 141.5],
    ['Kalabhyraveshwara Service Station', 41.2, 71.4], ['Go Gas', 25.2, 19.5],
    ['Pase Sports Arena', 226.0, 265.3], ['Open Air Theatre', 27.8, 29.9],
    ['Vasundhara Krithika', 74.9, 117.3], ['Sri Ramakrishna Seva Trust', 157.6, 234.6],
    ['Sobha Royal Crest', 130.0, 295.4],
  ]) {
    const place = rr.places.find(p => p.name === name && p.rank === 2);
    const xs = place?.pts.map(p => p[0]) ?? [0], zs = place?.pts.map(p => p[1]) ?? [0];
    near(`RR place ${name} width (m)`, Math.max(...xs) - Math.min(...xs), w, 0.3);
    near(`RR place ${name} depth (m)`, Math.max(...zs) - Math.min(...zs), d, 0.3);
    near(`RR campus.json carries ${name}`,
      rrCampus.places.some(p => p.name === name) ? 1 : 0, 1, 0);
  }
}

// EC road barriers (run 231, OSM barrier sweep of data/ec/raw/osm.json):
// 11 guard_rail ways (1606 m) + 3 jersey_barrier ways (335 m, layer=1)
// around the NICE/Hosur interchange south-west of Beratena Agrahara stood
// as nothing — RR got its barriers in run 224, EC never did. Endpoints/
// lengths are the OSM polylines projected with the EC origin, run 231.
{
  const mod = await import('../src/world/ec-barriers.js').catch(() => ({}));
  const rails = mod.EC_GUARD_RAILS ?? [], jersey = mod.EC_JERSEY ?? [];
  const len = pts => pts.reduce((a, p, i) => i ? a + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0, 0);
  near('EC guard rail ways', rails.length, 11, 0);
  near('EC jersey barrier ways', jersey.length, 3, 0);
  near('EC guard rail length (m)', rails.reduce((a, [, pts]) => a + len(pts), 0), 1606, 6);
  near('EC jersey length (m)', jersey.reduce((a, [, pts]) => a + len(pts), 0), 335, 4);
  const byId = (rows, id) => rows.find(r => r[0] === id)?.[1] ?? [];
  const west = byId(rails, 1287763839), deck = byId(jersey, 1287763849);
  near('NICE west guard rail west end x', west[0]?.[0] ?? 0, -454.4, 0.6);
  near('NICE west guard rail west end z', west[0]?.[1] ?? 0, 406.8, 0.6);
  near('deck jersey west end x', deck[0]?.[0] ?? 0, -272.6, 0.6);
  near('deck jersey east end x', deck.at(-1)?.[0] ?? 0, -156.4, 0.6);
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  near('props builds EC barriers', /EC_GUARD_RAILS/.test(propsSrc) && /EC_JERSEY/.test(propsSrc) ? 1 : 0, 1, 0);
}

// EC traffic calming (run 232, OSM traffic_calming sweep of
// data/ec/raw/osm.json): 23 nodes, 18 inside the baked bounds — 7
// rumble strips and a speed table on the Hosur Road trunk, a bump on
// the tertiary link, 9 humps on the NICE motorway/links — stood as
// nothing; the only breakers in game were invented side-street ones.
// 5 nodes sit outside the bounds; 5 traffic_calming ways are road
// segments duplicating the hump nodes, no separate geometry.
{
  const mod = await import('../src/world/ec-calming.js').catch(() => ({}));
  const rows = mod.EC_CALMING ?? [];
  const count = k => rows.filter(r => r[1] === k).length;
  near('EC traffic calming nodes', rows.length, 18, 0);
  near('EC rumble strips', count('rumble_strip'), 7, 0);
  near('EC speed humps', count('hump'), 9, 0);
  near('EC speed table', count('table'), 1, 0);
  near('EC speed bump', count('bump'), 1, 0);
  const byId = id => rows.find(r => r[0] === id) ?? [];
  near('Hosur table x', byId(11665582365)[2] ?? 0, -265.4, 0.6);
  near('Hosur table z', byId(11665582365)[3] ?? 0, 290.2, 0.6);
  near('NICE hump x', byId(11942790635)[2] ?? 0, -780.9, 0.6);
  near('rumble strip carriageway width', byId(11941563850)[6] ?? 0, 8.5, 0.1);
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  near('props builds EC calming', /EC_CALMING/.test(propsSrc) ? 1 : 0, 1, 0);
}

// EC boundary/retaining walls (run 233, OSM barrier sweep of
// data/ec/raw/osm.json): 5 barrier=wall ways (452 m) and 4 concrete
// barrier=retaining_wall ways (36 m) west/south-west of Beratena
// Agrahara around the NICE interchange stood as nothing — the EC
// mirror of RR's run-226 wall. All inside the baked bounds, every
// point clear of carriageway edges (min 0.67 m from a track edge).
{
  const mod = await import('../src/world/ec-walls.js').catch(() => ({}));
  const walls = mod.EC_WALLS ?? [], retaining = mod.EC_RETAINING ?? [];
  const len = rows => rows.reduce((s, [, pts]) => s + pts.reduce((a, p, i) =>
    i ? a + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : a, 0), 0);
  near('EC barrier wall ways', walls.length, 5, 0);
  near('EC retaining wall ways', retaining.length, 4, 0);
  near('EC barrier wall length', len(walls), 452, 3);
  near('EC retaining wall length', len(retaining), 36, 2);
  const byId = (rows, id) => rows.find(r => r[0] === id)?.[1] ?? [];
  const long = byId(walls, 1287763867);
  near('EC long wall west end x', long[0]?.[0] ?? 0, -885.7, 0.6);
  near('EC long wall east end x', long.at(-1)?.[0] ?? 0, -716.2, 0.6);
  near('EC long wall east end z', long.at(-1)?.[1] ?? 0, 403.2, 0.6);
  const ret = byId(retaining, 1287763862);
  near('EC retaining wall start x', ret[0]?.[0] ?? 0, -656, 0.6);
  near('EC retaining wall start z', ret[0]?.[1] ?? 0, 404.9, 0.6);
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  near('props builds EC walls', /EC_WALLS/.test(propsSrc) && /EC_RETAINING/.test(propsSrc) ? 1 : 0, 1, 0);
}

// EC station east footbridge (run 234, OSM footway-bridge sweep of
// data/ec/raw/osm.json): bridge way 1240101176 (73.7 m across the
// Hosur/HP Avenue junction) and its east steps 1240101173 stood as
// nothing; the B-bridge segment it joins is built in metro.js.
{
  const mod = await import('../src/world/fob.js').catch(() => ({}));
  const fob = mod.EC_EAST_FOB ?? {};
  const deck = fob.deck ?? [], steps = fob.steps ?? [];
  near('EC east FOB deck points', deck.length, 2, 0);
  near('EC east FOB deck east x', deck[0]?.[0] ?? 0, -7.7, 0.6);
  near('EC east FOB deck east z', deck[0]?.[1] ?? 0, 582.9, 0.6);
  near('EC east FOB deck west x', deck[1]?.[0] ?? 0, -63.7, 0.6);
  near('EC east FOB deck west z', deck[1]?.[1] ?? 0, 630.8, 0.6);
  near('EC east FOB deck length', deck.length === 2
    ? Math.hypot(deck[1][0] - deck[0][0], deck[1][1] - deck[0][1]) : 0, 73.7, 1);
  near('EC east FOB steps foot x', steps[0]?.[0] ?? 0, -23.0, 0.6);
  near('EC east FOB steps foot z', steps[0]?.[1] ?? 0, 565.0, 0.6);
  near('EC east FOB deck height', fob.deckY ?? 0, 16.0, 0.3);
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  near('props builds EC east FOB', /EC_EAST_FOB/.test(propsSrc) ? 1 : 0, 1, 0);
}

// RR campus steps (run 235, OSM steps/drain sweep of
// data/rr/raw/osm.json): 9 highway=steps ways in bounds stood as flat
// paint (6 baked as 2 m steps paths, the South Thindies pair and the
// G Block flight as footway/service). The 5 waterway=drain ways are
// layer=-1 culverts (V300/V304) or out of bounds — correctly absent.
{
  const mod = await import('../src/world/rr-steps.js').catch(() => ({}));
  const rows = mod.RR_STEPS ?? [];
  near('RR steps ways', rows.length, 9, 0);
  const byId = id => rows.find(r => r[0] === id) ?? [];
  const len = r => r.length ? Math.hypot(r[2][0] - r[1][0], r[2][1] - r[1][1]) : 0;
  near('MRD steps length', len(byId(691141393)), 12.3, 0.6);
  near('MRD steps entrance x', byId(691141393)[2]?.[0] ?? 0, 66.6, 0.6);
  near('MRD steps entrance z', byId(691141393)[2]?.[1] ?? 0, -65.5, 0.6);
  near('MRD steps handrail', byId(691141393)[4] ? 1 : 0, 1, 0);
  near('F Block steps length', len(byId(691141373)), 11.7, 0.6);
  near('hostel steps rise', byId(691141374)[3] ?? 0, 0.6, 0.05);
  near('Thindies east steps rise', byId(687921108)[3] ?? 0, 0.91, 0.1);
  near('Thindies return steps top at a', byId(687921110)[5] ?? 0, 1, 0);
  near('food court steps length', len(byId(691141377)), 7.9, 0.6);
  near('east steps rise', byId(1182453235)[3] ?? 0, 0.29, 0.1);
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  near('props builds RR steps', /RR_STEPS/.test(propsSrc) ? 1 : 0, 1, 0);
}
// RR Open Air Theatre (run 236, OSM way 687910157): named rank-2 place
// since run 228 but no structure stood on the 27.8 x 29.9 m polygon.
// Its 7 points sit 13-15 m from centre (17.5,-50) — a circular arena,
// so tiers ring the centre; no stage side is sourced, none invented.
{
  const mod = await import('../src/world/rr-oat.js').catch(() => ({}));
  const oat = mod.RR_OAT ?? {};
  const pts = oat.pts ?? [];
  near('RR OAT way', oat.way ?? 0, 687910157, 0);
  near('RR OAT points', pts.length, 7, 0);
  near('RR OAT centre x', oat.centre?.[0] ?? 0, 17.5, 0.6);
  near('RR OAT centre z', oat.centre?.[1] ?? 0, -50, 0.6);
  near('RR OAT width', pts.length ? Math.max(...pts.map(p => p[0])) - Math.min(...pts.map(p => p[0])) : 0, 27.8, 0.6);
  near('RR OAT depth', pts.length ? Math.max(...pts.map(p => p[1])) - Math.min(...pts.map(p => p[1])) : 0, 29.9, 0.6);
  near('RR OAT tiers', (oat.tiers ?? []).length, 6, 0);
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  near('props builds RR OAT', /RR_OAT/.test(propsSrc) ? 1 : 0, 1, 0);
}

// Station A entrance flights (run 237, OSM ways 1422247341/42 Beratena,
// 1422247348/49 EC, fetched 2026-12-31): twin flights on the west face,
// feet |x| 41-45, tops |x| 7-11 leaving a centre gap, z 9.1-9.8. The old
// template ran 42 m to tops |x|=3 at z ~11.8 for every station.
{
  const mod = await import('../src/world/station-entries.js').catch(() => ({}));
  const ber = mod.A_ENTRIES?.['Beratena Agrahara'] ?? {};
  const ec = mod.A_ENTRIES?.['Electronic City'] ?? {};
  near('Beratena A flight z', ber.z ?? 0, 9.8, 0.3);
  near('Beratena A SE foot', ber.flights?.[0]?.[0] ?? 0, 43.8, 0.6);
  near('Beratena A SE top', ber.flights?.[0]?.[1] ?? 0, 11.4, 0.6);
  near('Beratena A NW foot', ber.flights?.[1]?.[0] ?? 0, -41.0, 0.6);
  near('Beratena A NW top', ber.flights?.[1]?.[1] ?? 0, -6.9, 0.6);
  near('EC A flight z', ec.z ?? 0, 9.1, 0.3);
  near('EC A SE foot', ec.flights?.[0]?.[0] ?? 0, 44.7, 0.6);
  near('EC A SE top', ec.flights?.[0]?.[1] ?? 0, 9.5, 0.6);
  near('EC A NW foot', ec.flights?.[1]?.[0] ?? 0, -45.1, 0.6);
  near('EC A NW top', ec.flights?.[1]?.[1] ?? 0, -10.9, 0.6);
  const metro = readFileSync(new URL('../src/world/metro.js', import.meta.url), 'utf8');
  near('metro builds A flights from measured entries', /A_ENTRIES/.test(metro) ? 1 : 0, 1, 0);
}

// Station lifts (run 303, OSM highway=elevator nodes 13070438108 Beratena,
// 13070438138 Electronic City): both sit INSIDE the station box at its
// centre on the west side (local x ~0/-1.9, z 6.2/4.8), concourse to
// platform. The old template put a street-to-platform shaft outside the
// west face at x=-9, z~15.4 for every station — ~11 m from the real node
// and outside the box where no lift is mapped. (EC's B lift at the FOB
// landing, node 13048471371, was already on-node since run 177.)
{
  const mod = await import('../src/world/station-entries.js').catch(() => ({}));
  const raw = JSON.parse(readFileSync(new URL('../data/ec/raw/osm.json', import.meta.url)));
  const proj = (lat, lon) => [(lon - 77.66454) * 108530, -(lat - 12.86161) * 110700];
  for (const [place, nodeId] of [['Beratena Agrahara Metro', 13070438108], ['Electronic City Metro', 13070438138]]) {
    const p = world.places.find(q => q.name === place);
    let cx = 0, cz = 0;
    for (const q of p.pts) { cx += q[0]; cz += q[1]; }
    cx /= p.pts.length; cz /= p.pts.length;
    const slab = (world.decks ?? []).filter(d => d.kind === 'station' && d.w >= 16)
      .sort((a, b) => {
        const mid = d => [(d.pts[0][0] + d.pts[1][0]) / 2, (d.pts[0][1] + d.pts[1][1]) / 2];
        const [ax, az] = mid(a), [bx, bz] = mid(b);
        return Math.hypot(ax - cx, az - cz) - Math.hypot(bx - cx, bz - cz);
      })[0];
    let ax = slab.pts[1][0] - slab.pts[0][0], az = slab.pts[1][1] - slab.pts[0][1];
    const al = Math.hypot(ax, az); ax /= al; az /= al;
    cx = (slab.pts[0][0] + slab.pts[1][0]) / 2; cz = (slab.pts[0][1] + slab.pts[1][1]) / 2;
    const node = raw.elements.find(e => e.id === nodeId);
    const [wx, wz] = proj(node.lat, node.lon);
    const lx = (wx - cx) * ax + (wz - cz) * az, lz = -(wx - cx) * az + (wz - cz) * ax;
    const lift = mod.A_ENTRIES?.[place.replace(' Metro', '')]?.lift ?? [999, 999];
    near(`${place} lift local x on OSM node`, lift[0], lx, 0.6);
    near(`${place} lift local z on OSM node`, lift[1], lz, 0.6);
  }
  const metro = readFileSync(new URL('../src/world/metro.js', import.meta.url), 'utf8');
  near('metro builds lift from measured entry', /\.lift/.test(metro) ? 1 : 0, 1, 0);
  near('no invented outside-face lift template', /clearZ\(1, HW \+ 1\.7/.test(metro) ? 1 : 0, 0, 0);
}

// EC pitch equipment (run 239, OSM leisure=pitch sweep + Esri z19
// reference): the two non-campus tennis courts, two single-hoop
// basketball courts and the FootLife football pitch baked as flat
// court colour with no nets, hoops or goals. Campus cricket/basketball
// already built; badminton polygon is parking in imagery, volleyball
// net axis unsettleable, Sobha basketball mostly out of bounds.
{
  const mod = await import('../src/world/ec-pitches.js').catch(() => ({}));
  const rows = mod.EC_PITCHES ?? [];
  near('EC pitch equipment rows', rows.length, 5, 0);
  const byId = id => rows.find(r => r[0] === id) ?? [];
  near('Salarpuria tennis centre x', byId(236976151)[2]?.[0] ?? 0, -803.0, 0.6);
  near('Salarpuria tennis length', byId(236976151)[4] ?? 0, 24.4, 0.6);
  near('Keerthi tennis centre z', byId(1327760574)[2]?.[1] ?? 0, -283.3, 0.6);
  near('Keerthi tennis width', byId(1327760574)[5] ?? 0, 20.7, 0.6);
  near('Salarpuria basketball length', byId(1101688820)[4] ?? 0, 13.4, 0.6);
  near('Keerthi basketball hoops', byId(1434903999)[6] ?? 0, 1, 0);
  near('FootLife football length', byId(1559139787)[4] ?? 0, 31.3, 0.6);
  near('FootLife football width', byId(1559139787)[5] ?? 0, 16.6, 0.6);
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  near('props builds EC pitch equipment', /EC_PITCHES/.test(propsSrc) ? 1 : 0, 1, 0);
}

// Covered footbridge over the Hosur Road motorway link by the PESIT
// College bus stop (run 241, OSM bridge way 1287929296 covered=yes
// layer=1, steps 1287929295 east / 1287929297 west covered+handrail):
// 11.6 m deck east-west at z 270 crossing the 7 m link at x -357, east
// flight 11.2 m down to (-351.6,258.9), west flight 17.1 m down to
// (-362.9,253.2). It baked as flat footway/steps paint with no deck —
// the last unbuilt footway bridge in the EC bounds (Beratena run 176,
// EC B run 172/177, EC east run 234).
{
  const mod = await import('../src/world/fob.js').catch(() => ({}));
  const f = mod.LINK_FOB ?? {};
  near('link FOB deck east x', f.deck?.[0]?.[0] ?? 0, -350.1, 0.6);
  near('link FOB deck east z', f.deck?.[0]?.[1] ?? 0, 270.0, 0.6);
  near('link FOB deck west x', f.deck?.[1]?.[0] ?? 0, -361.7, 0.6);
  near('link FOB deck length', f.deck ? Math.hypot(f.deck[1][0] - f.deck[0][0], f.deck[1][1] - f.deck[0][1]) : 0, 11.6, 0.6);
  near('link FOB east foot x', f.eastFoot?.[0] ?? 0, -351.6, 0.6);
  near('link FOB east foot z', f.eastFoot?.[1] ?? 0, 258.9, 0.6);
  near('link FOB west foot x', f.westFoot?.[0] ?? 0, -363.8, 0.6);
  near('link FOB west foot z', f.westFoot?.[1] ?? 0, 253.2, 0.6);
  near('link FOB covered', f.covered ? 1 : 0, 1, 0);
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  near('props builds link FOB', /LINK_FOB/.test(propsSrc) ? 1 : 0, 1, 0);
}

// Link FOB west flight vs imagery (run 243): Esri z19 roof band
// x~-364.5..-362 (centre ~-363.2, ~2.3 m wide) at z256-268, while the
// OSM steps line sits 0.7-1.4 m east of that centre, on the nominal
// w7 link edge (centreline clearance 0.1-1.0 m). Authored 2.6 m treads
// put the east edge ~1.2 m over the carriageway (run-242 audit, 4
// violations). Deck roof measures ~2.7 m (bright z268.5-271).
{
  const mod = await import('../src/world/fob.js').catch(() => ({}));
  const f = mod.LINK_FOB ?? {};
  near('link FOB stair width', f.stairW ?? 0, 2.0, 0.1);
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  near('props treads use measured stair width', /stairW/.test(propsSrc) ? 1 : 0, 1, 0);
  const steps = world.roads.find(r => r.kind === 'steps' &&
    r.pts.some(p => Math.abs(p[1] - 253.2) < 1 && p[0] < -360));
  near('baked west steps foot x', steps?.pts.at(-1)?.[0] ?? 0, -363.8, 0.6);
}

// Dropped landuse polygons (run 242): bake areaKind returned null for
// landuse=cemetery/garages/religious, so the EC cemetery (way
// 1419964493, 9,155 m² at (-841,546)), five RR garages plots
// (41,994 m² total, buildings standing on bare base ground) and the RR
// Sri Ramakrishna Seva Trust religious plot (way 1157397996,
// 30,525 m²) stood as unpainted base ground — 100% uncovered by any
// baked area on a 5 m grid sample.
{
  const rrW = JSON.parse(readFileSync(new URL('../public/data/rr/world.json', import.meta.url)));
  const areaOf = pts => Math.abs(pts.reduce((a, p, i) => {
    const q = pts[(i + 1) % pts.length]; return a + p[0] * q[1] - q[0] * p[1];
  }, 0) / 2);
  const sum = (w, kind) => w.areas.filter(a => a.kind === kind)
    .reduce((t, a) => t + areaOf(a.pts), 0);
  const count = (w, kind) => w.areas.filter(a => a.kind === kind).length;
  near('EC cemetery areas', count(world, 'cemetery'), 1, 0);
  near('EC cemetery m2', sum(world, 'cemetery'), 9155, 900);
  near('EC cemetery holds its centre', world.areas.some(a => a.kind === 'cemetery'
    && insideOutline(-840.9, 545.8, a.pts)) ? 1 : 0, 1, 0);
  near('RR garages areas', count(rrW, 'garages'), 5, 0);
  near('RR garages m2', sum(rrW, 'garages'), 41994, 4000);
  near('RR religious areas', count(rrW, 'religious'), 1, 0);
  near('RR religious m2', sum(rrW, 'religious'), 30525, 3000);
  near('RR religious holds its centre', rrW.areas.some(a => a.kind === 'religious'
    && insideOutline(363.0, -408.5, a.pts)) ? 1 : 0, 1, 0);
  const bakeSrc = readFileSync(new URL('./bake.mjs', import.meta.url), 'utf8');
  near('bake maps cemetery/garages/religious landuse',
    /cemetery/.test(bakeSrc) && /garages/.test(bakeSrc) && /religious/.test(bakeSrc) ? 1 : 0, 1, 0);
  const palSrc = readFileSync(new URL('../src/palette.js', import.meta.url), 'utf8');
  near('palette paints cemetery/garages/religious',
    /cemetery:/.test(palSrc) && /garages:/.test(palSrc) && /religious:/.test(palSrc) ? 1 : 0, 1, 0);
}

// Multipolygon buildings (run 245): the bake only read building WAYS, so
// every building mapped as a multipolygon relation stood missing unless a
// hand trace covered it. EC relation 3188402 is a 13-level apartment block
// (outer 92x103 m at (-905,-260), courtyard inner ring) and 19652583 a
// 44x74 m apartment block west of it with two light-well inners — both 0%
// covered by baked buildings on a 1 m grid, both plainly standing in Esri
// z19 imagery. RR relations are already covered by hand traces (college
// 66%, E-Block 86%, Clematis 71%, Microsoft Lab 65%) and the RR parking
// relation (9604126) bakes as parking paint, so none may duplicate.
{
  const apt = world.buildings.find(b => b.id === 'osm3188402');
  near('EC 13-level multipolygon apartments present', apt ? 1 : 0, 1, 0);
  near('EC apartments levels', apt?.levels ?? 0, 13, 0);
  const ab = apt ? bbox(apt.pts) : { w: 0, d: 0, cx: 0, cz: 0 };
  near('EC apartments bbox width', ab.w, 92.4, 2);
  near('EC apartments bbox depth', ab.d, 103.3, 2);
  near('EC apartments courtyard hole kept', apt?.holes?.length ?? 0, 1, 0);
  near('EC apartments band point inside outer', apt && insideOutline(-880, -290, apt.pts) ? 1 : 0, 1, 0);
  near('EC apartments courtyard point in hole', apt?.holes?.some(h => insideOutline(-905, -260, h)) ? 1 : 0, 1, 0);
  const west = world.buildings.find(b => b.id === 'osm19652583');
  near('EC west multipolygon apartments present', west ? 1 : 0, 1, 0);
  near('EC west apartments light wells kept', west?.holes?.length ?? 0, 2, 0);
  // Collision: the courtyard is open ground, the ring band is solid.
  const { CollisionWorld } = await import('../src/physics/collide.js');
  const cw = new CollisionWorld(() => 0);
  if (apt) cw.add(apt.pts, apt.base, apt.base + apt.h, 'solid', undefined, apt.holes);
  near('courtyard point not solid', cw.solidAt(-905, (apt?.base ?? 0) + 2, -260) ? 1 : 0, 0, 0);
  near('ring band point solid', cw.solidAt(-880, (apt?.base ?? 0) + 2, -290) ? 1 : 0, 1, 0);
  const pos = { x: -905, z: -260 };
  cw.collideCircle(pos, 0.35, (apt?.base ?? 0) + 0.2, (apt?.base ?? 0) + 1.8);
  near('courtyard centre not pushed out', Math.hypot(pos.x + 905, pos.z + 260), 0, 0.01);
  const rrW = JSON.parse(readFileSync(new URL('../public/data/rr/world.json', import.meta.url)));
  for (const id of ['osm9604205', 'osm9604204', 'osm9996607', 'osm9604127', 'osm9604126'])
    near(`RR multipolygon ${id} not duplicated as building`, rrW.buildings.some(b => b.id === id) ? 1 : 0, 0, 0);
  near('RR parking relation still parking paint', rrW.areas.some(a => a.kind === 'parking'
    && insideOutline(124, 40, a.pts)) ? 1 : 0, 1, 0);
  const bakeSrc = readFileSync(new URL('./bake.mjs', import.meta.url), 'utf8');
  near('bake reads multipolygon buildings', /multipolygon/.test(bakeSrc) && /holes/.test(bakeSrc) ? 1 : 0, 1, 0);
}

// RR class-sweep leftovers (run 246, amenity/leisure/man_made sweep of
// data/rr/raw/osm.json vs bake + props): the Pase Sports Arena soccer
// pitch (way 1449386785, 58.8 x 36.1 m striped turf in Esri z19) baked
// as flat field paint with no goals — EC pitches got equipment in run
// 239, RR never did. Shri Venugopala Swami Devasthana (way 347044129,
// amenity=place_of_worship building=yes, 29.4 x 15.6 m) stands named on
// its footprint but carried no place label; run 228's named-way sweep
// missed it. The wastewater plant polygon already has its traced tank
// buildings inside it, and the east toilets node's footprint is not
// settleable in imagery, so neither is built on a guess.
{
  const mod = await import('../src/world/rr-pitches.js').catch(() => ({}));
  const rows = mod.RR_PITCHES ?? [];
  near('RR pitch equipment rows', rows.length, 1, 0);
  const pase = rows.find(r => r[0] === 1449386785) ?? [];
  near('Pase soccer centre x', pase[2]?.[0] ?? 0, -466.5, 0.6);
  near('Pase soccer centre z', pase[2]?.[1] ?? 0, -206.7, 0.6);
  near('Pase soccer length', pase[4] ?? 0, 58.8, 0.6);
  near('Pase soccer width', pase[5] ?? 0, 36.1, 0.6);
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  near('props builds RR pitch equipment', /RR_PITCHES/.test(propsSrc) ? 1 : 0, 1, 0);
  const rrW = JSON.parse(readFileSync(new URL('../public/data/rr/world.json', import.meta.url)));
  const temple = rrW.places.find(p => p.name === 'Shri Venugopala Swami Devasthana' && p.rank === 2);
  near('RR temple place label present', temple ? 1 : 0, 1, 0);
  const tb = temple ? bbox(temple.pts) : { w: 0, d: 0 };
  near('RR temple place width (m)', tb.w, 29.4, 0.3);
  near('RR temple place depth (m)', tb.d, 15.6, 0.3);
  const rrCampus = JSON.parse(readFileSync(new URL('../data/rr/campus.json', import.meta.url)));
  near('RR campus.json carries temple place',
    rrCampus.places.some(p => p.name === 'Shri Venugopala Swami Devasthana') ? 1 : 0, 1, 0);
}

// NICE toll canopy roofs (run 248): OSM tags both canopy ways
// roof:shape=hipped (372785868 "NICE Toll booth", 82 x 11.5 m;
// 723548056 "NICE Toll Booth - Hosur Road Exit", ~30 x 17 m) and Esri
// z19 shows a ridge along the long axis with hipped ends, terracotta.
// The bake hardcoded ridge 'flat' for every OSM building=roof canopy,
// so both stood as flat slabs. Bake must map roof:shape, and the
// renderer hip must be a ridge hip, not a centre-apex pyramid (an
// 82 m pyramid is not the real roof).
{
  for (const [id, len, span] of [['osm372785868', 82, 11.5], ['osm723548056', 30, 17]]) {
    const c = world.canopies.find(q => q.id === id);
    near(`toll canopy ${id} ridge hip`, c?.ridge === 'hip' ? 1 : 0, 1, 0);
    const edges = (c?.pts ?? []).map((p, i, a) => Math.hypot(a[(i + 1) % a.length][0] - p[0], a[(i + 1) % a.length][1] - p[1])).sort((x, y) => y - x);
    near(`toll canopy ${id} long edge (m)`, edges[0] ?? 0, len, 3);
    near(`toll canopy ${id} short edge (m)`, edges.at(-1) ?? 0, span, 3);
  }
  const bakeSrc = readFileSync(new URL('./bake.mjs', import.meta.url), 'utf8');
  near('bake maps roof:shape to canopy ridge', /roof:shape/.test(bakeSrc) ? 1 : 0, 1, 0);
  const buildingsSrc = readFileSync(new URL('../src/world/buildings.js', import.meta.url), 'utf8');
  near('canopy hip is a ridge hip', /ridge hip/i.test(buildingsSrc) ? 1 : 0, 1, 0);
}

// Road surface tags (run 250): bake dropped surface=concrete/paving_stones,
// so the pale concrete NICE ramps (EC 6 motorway_link, 637 m), RR NICE
// carriageways (11 roads, 2,352 m + 2 decks, 139 m; run 293 removed a
// 12th, a 6.5 m service stub OSM way 1100604810 does not tag concrete)
// and RR concrete
// service/tertiary/residential all rendered asphalt-dark. OSM ways:
// EC 24430008/24437492/1287763846/53/54/1433511975; RR 70537554 etc.
// Paving-stone footways: EC 5 (1,862 m), RR 2.
{
  const len = r => r.pts.reduce((a, q, i) => i ? a + Math.hypot(q[0] - r.pts[i - 1][0], q[1] - r.pts[i - 1][1]) : 0, 0);
  const sum = (rows, s) => rows.filter(r => r.surface === s);
  near('EC concrete roads', sum(world.roads, 'concrete').length, 6, 0);
  near('EC concrete road length (m)', sum(world.roads, 'concrete').reduce((a, r) => a + len(r), 0), 637, 5);
  near('EC paving-stone footways', sum(world.roads, 'paving_stones').length, 5, 0);
  const rrW = JSON.parse(readFileSync(new URL('../public/data/rr/world.json', import.meta.url)));
  near('RR concrete roads', sum(rrW.roads, 'concrete').length, 11, 0);
  near('RR concrete road length (m)', sum(rrW.roads, 'concrete').reduce((a, r) => a + len(r), 0), 2352, 5);
  near('RR concrete decks', sum(rrW.decks, 'concrete').length, 2, 0);
  near('RR concrete deck length (m)', sum(rrW.decks, 'concrete').reduce((a, r) => a + len(r), 0), 139, 5);
  near('RR paving-stone footways', sum(rrW.roads, 'paving_stones').length, 2, 0);
  const bakeSrc = readFileSync(new URL('./bake.mjs', import.meta.url), 'utf8');
  near('bake keeps concrete/paving surface', /surface.*concrete.*paving_stones|concrete.*paving_stones.*surface/.test(bakeSrc) ? 1 : 0, 1, 0);
  const roadsSrc = readFileSync(new URL('../src/world/roads.js', import.meta.url), 'utf8');
  near('roads render concrete surface', /surface === 'concrete'/.test(roadsSrc) ? 1 : 0, 1, 0);
  const groundSrc = readFileSync(new URL('../src/world/ground.js', import.meta.url), 'utf8');
  near('ground paint renders concrete surface', /concreteRoad/.test(groundSrc) ? 1 : 0, 1, 0);
  const decksSrc = readFileSync(new URL('../src/world/decks.js', import.meta.url), 'utf8');
  near('decks render concrete surface', /surface === 'concrete'|surface.*concrete/.test(decksSrc) ? 1 : 0, 1, 0);
}

// Lit roads (run 252): bake dropped lit=yes/no and props generated verge
// lamps only along trunk/tertiary/secondary/residential/primary, so the
// lit NICE motorway + ramps (EC 2,326 m, RR 1,289 m) stood pitch black at
// night apart from the 4 high masts. RR lit=no motorway (1,218 m) must
// stay dark; untagged motorway/link gets nothing invented. Lamp cap 620
// bound exactly in simulation, so it rises with the new class.
{
  const len = r => r.pts.reduce((a, q, i) => i ? a + Math.hypot(q[0] - r.pts[i - 1][0], q[1] - r.pts[i - 1][1]) : 0, 0);
  const lit = (rows, kind, v) => rows.filter(r => r.kind === kind && r.lit === v);
  near('EC lit motorway roads', lit(world.roads, 'motorway', 'yes').length, 10, 0);
  near('EC lit motorway length (m)', lit(world.roads, 'motorway', 'yes').reduce((a, r) => a + len(r), 0), 1332, 5);
  near('EC lit motorway_link roads', lit(world.roads, 'motorway_link', 'yes').length, 6, 0);
  near('EC lit motorway_link length (m)', lit(world.roads, 'motorway_link', 'yes').reduce((a, r) => a + len(r), 0), 994, 5);
  near('EC lit trunk length (m)', lit(world.roads, 'trunk', 'yes').reduce((a, r) => a + len(r), 0), 4119, 5);
  near('EC lit decks', world.decks.filter(d => d.lit === 'yes').length, 5, 0);
  const rrW = JSON.parse(readFileSync(new URL('../public/data/rr/world.json', import.meta.url)));
  near('RR lit motorway roads', lit(rrW.roads, 'motorway', 'yes').length, 7, 0);
  near('RR lit motorway length (m)', lit(rrW.roads, 'motorway', 'yes').reduce((a, r) => a + len(r), 0), 1289, 5);
  near('RR unlit motorway roads', lit(rrW.roads, 'motorway', 'no').length, 4, 0);
  near('RR unlit motorway length (m)', lit(rrW.roads, 'motorway', 'no').reduce((a, r) => a + len(r), 0), 1218, 5);
  const bakeSrc = readFileSync(new URL('./bake.mjs', import.meta.url), 'utf8');
  near('bake keeps lit tag', /t\.lit/.test(bakeSrc) ? 1 : 0, 1, 0);
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  near('lamps along lit motorway classes', /motorway/.test(propsSrc.match(/generated[\s\S]{0,400}L\.length < \d+/)?.[0] ?? '') || /lit === 'yes'/.test(propsSrc) ? 1 : 0, 1, 0);
  near('lamps skip lit=no roads', /lit === 'no'/.test(propsSrc) ? 1 : 0, 1, 0);
  near('lamp cap raised past 620', Math.max(...[...propsSrc.matchAll(/L\.length < (\d+)/g)].map(m => +m[1])), 800, 0);
}

// Lit deck lamps (run 254): decks.js built visual poles every 40 m on
// narrow long road decks regardless of lit tag, but props' night system
// (halo/glow/pool lights) only knew ground lamps, so the lit Elevated
// Expressway (4,118 m, 106 poles) read dark at night, and RR's lit w15.5
// NICE deck (39 m) had no pole at all. lit=no must never get poles/glow;
// untagged decks keep poles as furniture but no invented glow.
{
  const len = r => r.pts.reduce((a, q, i) => i ? a + Math.hypot(q[0] - r.pts[i - 1][0], q[1] - r.pts[i - 1][1]) : 0, 0);
  const heads = d => { let n = 0; for (let s = 24; s < len(d) - 10; s += 40) n++; return n; };
  const ecLit = world.decks.filter(d => d.kind === 'road' && d.lit === 'yes');
  near('EC lit road decks', ecLit.length, 5, 0);
  near('EC lit deck lamp heads', ecLit.reduce((a, d) => a + heads(d), 0), 106, 0);
  const rrW = JSON.parse(readFileSync(new URL('../public/data/rr/world.json', import.meta.url)));
  const rrLit = rrW.decks.filter(d => d.kind === 'road' && d.lit === 'yes');
  near('RR lit road decks', rrLit.length, 1, 0);
  near('RR lit deck lamp heads', rrLit.reduce((a, d) => a + heads(d), 0), 1, 0);
  near('RR unlit decks', rrW.decks.filter(d => d.lit === 'no').length, 2, 0);
  const decksSrc = readFileSync(new URL('../src/world/decks.js', import.meta.url), 'utf8');
  near('deck poles lit-aware', /deckHasLamps\(d, total\)/.test(decksSrc) && /d\.lit !== 'no'/.test(decksSrc) ? 1 : 0, 1, 0);
  near('deck profile shared', /function deckProfile/.test(decksSrc) ? 1 : 0, 1, 0);
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  near('props glows lit deck heads', /deckLampHeads/.test(propsSrc) && /userData\.deckLamps/.test(propsSrc) ? 1 : 0, 1, 0);
}

// Fetch query coverage (run 256): re-running tools/fetch-osm.mjs with its
// old query silently stripped whole sweep classes from raw/osm.json --
// power (209 EC elements, source for power.js), traffic_calming (28,
// run 232), public_transport/station codes, highway nodes (crossings,
// signals), man_made nodes (surveillance) -- because the query never
// asked for them. The fetch must ask for every class the sweeps read,
// and must refuse to overwrite raw data that loses a class outright.
{
  const fetchSrc = readFileSync(new URL('./fetch-osm.mjs', import.meta.url), 'utf8');
  for (const clause of ['way["power"]', 'node["power"]', 'node["traffic_calming"]',
    'way["traffic_calming"]', 'node["public_transport"]', 'way["public_transport"]',
    'node["highway"]', 'node["man_made"]', 'node["historic"]', 'way["historic"]',
    'relation["route"]', 'node["railway"]']) {
    near(`fetch query asks ${clause}`, fetchSrc.includes(clause) ? 1 : 0, 1, 0);
  }
  near('fetch refuses class-losing overwrite', /classCounts|lostClasses/.test(fetchSrc) ? 1 : 0, 1, 0);
  near('fetch refuses >half class drop', /after\[k\] < before\[k\] \/ 2/.test(fetchSrc) ? 1 : 0, 1, 0);
}

// Posted speed limits (run 258): bake dropped maxspeed, so ambient traffic
// cruised at invented class speeds -- 43 km/h on 80-limit Hosur Road trunk,
// 32 km/h on 30-limit NICE ramps. OSM EC NICE motorway says 40, which
// contradicts the Aug 2024 Bengaluru police notification (120 cars / 100
// buses / 80 bikes+goods on NICE Road), so expressway classes keep their
// class speed as a floor and the limit only raises cruise; other classes
// follow the limit. Cruise is 80% of the limit, capped at 22 m/s and at
// 1.5x the class speed. Matched baked rows: EC 54 roads + 5 decks,
// RR 31 roads + 4 decks (geometry match, no ambiguity).
{
  const len = r => r.pts.reduce((a, q, i) => i ? a + Math.hypot(q[0] - r.pts[i - 1][0], q[1] - r.pts[i - 1][1]) : 0, 0);
  const lim = (rows, kind, v) => rows.filter(r => r.kind === kind && r.maxspeed === v);
  const rrW = JSON.parse(readFileSync(new URL('../public/data/rr/world.json', import.meta.url)));
  near('EC roads with maxspeed', world.roads.filter(r => r.maxspeed).length, 55, 0); // 55 since run 284 split the merged south road
  near('EC decks with maxspeed', world.decks.filter(d => d.maxspeed).length, 5, 0);
  near('RR roads with maxspeed', rrW.roads.filter(r => r.maxspeed).length, 31, 0);
  near('RR decks with maxspeed', rrW.decks.filter(d => d.maxspeed).length, 4, 0);
  near('EC Hosur trunk 80 length (m)', lim(world.roads, 'trunk', 80).reduce((a, r) => a + len(r), 0), 3795, 5);
  near('EC tertiary 40 length (m)', lim(world.roads, 'tertiary', 40).reduce((a, r) => a + len(r), 0), 4110, 5);
  near('RR NICE motorway 80 length (m)', lim(rrW.roads, 'motorway', 80).reduce((a, r) => a + len(r), 0), 2424, 5);
  near('RR ORR trunk 60 length (m)', lim(rrW.roads, 'trunk', 60).reduce((a, r) => a + len(r), 0), 1231, 5);
  const laneV = (w, kind) => w.traffic.lanes.filter(l => l.kind === kind).map(l => l.v);
  near('EC trunk traffic top lane cruise (m/s)', Math.max(...laneV(world, 'trunk')), 17.8, 0.3);
  near('EC trunk traffic kerb lane cruise (m/s)', Math.min(...laneV(world, 'trunk')), 14.1, 0.3);
  near('RR trunk traffic top lane cruise (m/s)', Math.max(...laneV(rrW, 'trunk')), 13.3, 0.3);
  near('EC ramp traffic slowest cruise (m/s)', Math.min(...laneV(world, 'motorway_link')), 6.0, 0.3);
  near('EC tertiary traffic top cruise (m/s)', Math.max(...laneV(world, 'tertiary')), 8.9, 0.3);
  const bakeSrc = readFileSync(new URL('./bake.mjs', import.meta.url), 'utf8');
  near('bake keeps maxspeed tag', /t\.maxspeed/.test(bakeSrc) ? 1 : 0, 1, 0);
  const trafficSrc = readFileSync(new URL('./traffic.mjs', import.meta.url), 'utf8');
  near('traffic lanes cruise from maxspeed', /maxspeed/.test(trafficSrc) ? 1 : 0, 1, 0);
  const clientSrc = readFileSync(new URL('../src/world/traffic.js', import.meta.url), 'utf8');
  near('student traffic capped by maxspeed', /maxspeed/.test(clientSrc) ? 1 : 0, 1, 0);
}

// Restrictive access tags (run 260): bake dropped access=private/no/
// discouraged, so ambient traffic drove a 149 m private service loop beside
// Hosur Road (EC lane 32) and RR student traffic cruised a 511 m private
// residential street. Campus roads are private in OSM too and student inside
// routes keep them; outside routes and ambient lanes must not use private
// roads. Matched baked rows: EC 153, RR 66 (geometry match, run 260 sheet);
// RR 67 since run 271 added access=emergency to the restrictive set.
{
  const len = r => r.pts.reduce((a, q, i) => i ? a + Math.hypot(q[0] - r.pts[i - 1][0], q[1] - r.pts[i - 1][1]) : 0, 0);
  const rrW = JSON.parse(readFileSync(new URL('../public/data/rr/world.json', import.meta.url)));
  const acc = (w, kind, v) => w.roads.filter(r => r.kind === kind && r.access === v);
  near('EC roads with restrictive access', world.roads.filter(r => r.access).length, 154, 0); // 154 since run 284
  near('RR roads with restrictive access', rrW.roads.filter(r => r.access).length, 67, 0);
  near('EC private service length (m)', acc(world, 'service', 'private').reduce((a, r) => a + len(r), 0), 10429, 5); // incl. south stub since run 284
  near('EC private residential length (m)', acc(world, 'residential', 'private').reduce((a, r) => a + len(r), 0), 2176, 5);
  near('RR private residential length (m)', acc(rrW, 'residential', 'private').reduce((a, r) => a + len(r), 0), 1088, 5);
  near('RR access=no roads', rrW.roads.filter(r => r.access === 'no').length, 1, 0);
  near('EC campus private service rows kept', world.roads.filter(r => r.campus && r.access === 'private').length, 33, 0); // 33 since run 284
  near('EC traffic lanes', world.traffic.lanes.length, 55, 0); // 55 since run 290 (private-road lane removed; 56 since run 285)
  near('EC service traffic lanes', world.traffic.lanes.filter(l => l.kind === 'service').length, 6, 0);
  const bakeSrc = readFileSync(new URL('./bake.mjs', import.meta.url), 'utf8');
  near('bake keeps access tag', /t\.access/.test(bakeSrc) ? 1 : 0, 1, 0);
  const trafficSrc = readFileSync(new URL('./traffic.mjs', import.meta.url), 'utf8');
  near('ambient lanes skip private roads', /r\.access/.test(trafficSrc) ? 1 : 0, 1, 0);
  const clientSrc = readFileSync(new URL('../src/world/traffic.js', import.meta.url), 'utf8');
  near('student outside routes skip private roads', /!r\.access/.test(clientSrc) ? 1 : 0, 1, 0);
}

// Destination direction signs (run 262): bake dropped destination /
// destination:ref / destination:street / destination:colour, so the NICE
// interchange had no direction boards at all. Geometry-matched baked rows:
// EC 15 roads + 2 decks, RR 1 road; chains sharing one destination
// signature give EC 7 gantry sites, RR 1 (run 262 sheet).
{
  const rrW = JSON.parse(readFileSync(new URL('../public/data/rr/world.json', import.meta.url)));
  near('EC roads with destination', world.roads.filter(r => r.dest).length, 15, 0);
  near('EC decks with destination', world.decks.filter(d => d.dest).length, 2, 0);
  near('RR roads with destination', rrW.roads.filter(r => r.dest).length, 1, 0);
  const bakeSrc = readFileSync(new URL('./bake.mjs', import.meta.url), 'utf8');
  near('bake keeps destination tags', /t\.destination/.test(bakeSrc) && /destination:ref/.test(bakeSrc) ? 1 : 0, 1, 0);
  const mod = await import('../src/world/dest-signs.js').catch(() => ({}));
  const ecSigns = mod.destSigns ? mod.destSigns(world) : [];
  const rrSigns = mod.destSigns ? mod.destSigns(rrW) : [];
  near('EC destination gantry signs', ecSigns.length, 7, 0);
  near('RR destination gantry signs', rrSigns.length, 1, 0);
  const lines = ecSigns.flatMap(s => s.lines);
  near('EC sign lines name Bangalore', lines.includes('Bangalore') ? 1 : 0, 1, 0);
  near('EC sign lines name NH 44', lines.includes('NH 44') ? 1 : 0, 1, 0);
  near('EC sign lines name Hosur Road', lines.includes('Hosur Road') ? 1 : 0, 1, 0);
  near('RR sign lines name Vijayanagara', rrSigns.flatMap(s => s.lines).includes('Vijayanagara') ? 1 : 0, 1, 0);
  near('EC blue destination signs', ecSigns.filter(s => s.colour === 'blue').length, 1, 0);
  near('EC cantilever destination signs', ecSigns.filter(s => s.posts.length === 1).length, 1, 0);
  near('sign clearance at least 5.5 m', [...ecSigns, ...rrSigns].every(s => s.clearance >= 5.5) ? 1 : 0, 1, 0);
  // Gantry posts stand clear of every carriageway (own road included):
  // distance from post to each centreline minus half width stays positive.
  const postClear = (w, s) => Math.min(...s.posts.map(p =>
    Math.min(...w.roads.map(r => Math.min(...r.pts.slice(1).map((q, i) => toPiece(p[0], p[1], r.pts[i], q))) - r.w / 2))));
  near('EC gantry posts clear of carriageways', ecSigns.length && ecSigns.every(s => postClear(world, s) > 0.2) ? 1 : 0, 1, 0);
  near('RR gantry posts clear of carriageways', rrSigns.length && rrSigns.every(s => postClear(rrW, s) > 0.2) ? 1 : 0, 1, 0);
  const propsSrc = readFileSync(new URL('../src/world/props.js', import.meta.url), 'utf8');
  near('props builds destination signs', /destSigns/.test(propsSrc) ? 1 : 0, 1, 0);
}

// Sidewalk tags (run 263): bake dropped sidewalk=no/separate, so
// hasPavements invented kerb + paver footpath both sides along 21 EC
// off-campus rows / 8,229 m OSM explicitly tags sidewalk=no (Hosur
// Road trunk + tertiary) and 9 RR rows / 1,002 m (Outer Ring Road).
// Counts are the geometry-matched baked rows from raw OSM
// (sidewalk-match-run263); untagged roads keep typical pavements, and
// campus drives keep theirs despite the tag — satellite shows
// pavements on the entry pair/cricket ring OSM tags sidewalk=no.
{
  const rrW = JSON.parse(readFileSync(new URL('../public/data/rr/world.json', import.meta.url)));
  const ecSw = world.roads.filter(r => r.sidewalk);
  const rrSw = rrW.roads.filter(r => r.sidewalk);
  near('EC sidewalk=no rows kept', ecSw.filter(r => r.sidewalk === 'no').length, 53, 0); // 53 since run 284
  near('RR sidewalk=no rows kept', rrSw.filter(r => r.sidewalk === 'no').length, 8, 0);
  near('RR sidewalk=separate rows kept', rrSw.filter(r => r.sidewalk === 'separate').length, 2, 0);
  near('EC off-campus tagged rows get no invented pavement', ecSw.filter(r => !r.campus && hasPavements(r)).length, 0, 0);
  near('RR tagged rows get no invented pavement', rrSw.filter(r => hasPavements(r)).length, 0, 0);
  const hosur = world.roads.find(r => r.kind === 'trunk' && r.pts.some(q => Math.hypot(q[0] + 345, q[1] - 188) < 5));
  near('Hosur Road trunk carries sidewalk=no', hosur?.sidewalk === 'no' ? 1 : 0, 1, 0);
  const orr = rrW.roads.find(r => r.kind === 'trunk' && r.pts.some(q => Math.hypot(q[0] - 15, q[1] + 157) < 5));
  near('Outer Ring Road trunk carries sidewalk=no', orr?.sidewalk === 'no' ? 1 : 0, 1, 0);
}

// motor_vehicle + tunnel (run 265): bake dropped motor_vehicle=no where
// no access tag backed it (EC 352 m residential @ (579,-484), RR 3
// residential + 1 living_street), so student outside routes could take a
// no-motor-vehicle street; and dropped the RR residential tunnel=yes
// underpass under the NICE Expressway, leaving a 42 m gap between road
// ends that meet its portals exactly. Geometry match run 265 sheet.
{
  const rrW = JSON.parse(readFileSync(new URL('../public/data/rr/world.json', import.meta.url)));
  const len = r => r.pts.reduce((a, q, i) => i ? a + Math.hypot(q[0] - r.pts[i - 1][0], q[1] - r.pts[i - 1][1]) : 0, 0);
  near('EC motor_vehicle=no rows kept', world.roads.filter(r => r.mv === 'no').length, 1, 0);
  near('RR motor_vehicle=no rows kept', rrW.roads.filter(r => r.mv === 'no').length, 4, 0);
  near('EC no-motor-vehicle residential length (m)', world.roads.filter(r => r.mv).reduce((a, r) => a + len(r), 0), 352, 5);
  const tun = rrW.roads.find(r => r.tunnel);
  near('RR tunnel underpass road kept', tun ? 1 : 0, 1, 0);
  near('RR tunnel underpass length (m)', tun ? len(tun) : 0, 42, 2);
  near('RR tunnel portals meet neighbour roads', tun && [tun.pts[0], tun.pts.at(-1)].every(p =>
    rrW.roads.some(r => r !== tun && [r.pts[0], r.pts.at(-1)].some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1.5))) ? 1 : 0, 1, 0);
  const bakeSrc = readFileSync(new URL('./bake.mjs', import.meta.url), 'utf8');
  near('bake keeps motor_vehicle tag', /motor_vehicle/.test(bakeSrc) ? 1 : 0, 1, 0);
  near('bake keeps tunnel=yes roads', /tunnel === 'yes'|tunnel=='yes'/.test(bakeSrc) ? 1 : 0, 1, 0);
  const trafficSrc = readFileSync(new URL('./traffic.mjs', import.meta.url), 'utf8');
  near('ambient lanes skip no-motor-vehicle roads', /r\.mv/.test(trafficSrc) ? 1 : 0, 1, 0);
  const clientSrc = readFileSync(new URL('../src/world/traffic.js', import.meta.url), 'utf8');
  near('student outside routes skip no-motor-vehicle roads', /!r\.mv/.test(clientSrc) ? 1 : 0, 1, 0);
}

// Waterway channels (run 267): bake dropped every waterway way, so
// ~2,673 m of open EC ditch/stream and ~952 m of RR V300/V304 drain
// stood as bare ground. Culvert sections (EC 253 m, RR 1,786 m in
// bounds) are covered and must stay unpainted. Ribbon widths typical
// (no OSM width tag): ditch 2.5 m, stream 3 m, drain 4 m, so area
// checks carry a wide tolerance. Sheet waterway-2027-01-01-run267.md.
{
  const rrW = JSON.parse(readFileSync(new URL('../public/data/rr/world.json', import.meta.url)));
  const areaOf = a => Math.abs(a.pts.reduce((s, p, i, P) => s + P[(i + P.length - 1) % P.length][0] * p[1] - p[0] * P[(i + P.length - 1) % P.length][1], 0) / 2);
  const ecCh = world.areas.filter(a => a.kind === 'channel');
  const rrCh = rrW.areas.filter(a => a.kind === 'channel');
  near('EC open waterway channel ribbons', ecCh.length, 3, 0);
  near('RR open waterway channel ribbons', rrCh.length, 3, 0);
  near('EC channel area (m2)', ecCh.reduce((s, a) => s + areaOf(a), 0), 7461, 1100);
  near('RR channel area (m2)', rrCh.reduce((s, a) => s + areaOf(a), 0), 3924, 700);
  near('RR V300 drain name kept', rrCh.filter(a => a.name === 'V300').length, 2, 0);
  near('channel is not lake water (no swim/block kind)', world.areas.filter(a => a.kind === 'water').length, 8, 0);
  const bakeSrc = readFileSync(new URL('./bake.mjs', import.meta.url), 'utf8');
  near('bake keeps waterway, skips culverts', /waterway/.test(bakeSrc) && /culvert/.test(bakeSrc) ? 1 : 0, 1, 0);
  const palSrc = readFileSync(new URL('../src/palette.js', import.meta.url), 'utf8');
  near('palette paints channel ground+map', (palSrc.match(/channel:/g) ?? []).length, 2, 0);
  const coverSrc = readFileSync(new URL('../src/world/cover.js', import.meta.url), 'utf8');
  near('no cover scatter in channel', /NONE = new Set\(\[[^\]]*'channel'/.test(coverSrc) ? 1 : 0, 1, 0);
  const spatialSrc = readFileSync(new URL('../src/world/spatial.js', import.meta.url), 'utf8');
  near('channel grip is muddy', /channel: 0\.45/.test(spatialSrc) ? 1 : 0, 1, 0);
}

// Shoulder tags (run 269): bake dropped shoulder=left/both/no, so the
// NICE Road carriageways all stood at the generic lanes*3.5+1.5 width
// with symmetric edge lines: RR shoulder=both segments (1,051 m) were
// 8.5 m instead of 7 m lanes + two 1.5 m paved shoulders, EC
// shoulder=no ramps (511 m) carried an invented shoulder at 7.6 m, and
// EC shoulder=left segments (711 m) painted symmetric shoulders. The
// asphalt EC motorway also rendered as minor kind (MAJOR excluded
// motorway), so it had no lane paint at all. Geometry match run 269
// sheet; shoulder width 1.5 m is the IRC paved-shoulder typical, OSM
// carries no shoulder:width here.
{
  const rrW = JSON.parse(readFileSync(new URL('../public/data/rr/world.json', import.meta.url)));
  const len = r => r.pts.reduce((a, q, i) => i ? a + Math.hypot(q[0] - r.pts[i - 1][0], q[1] - r.pts[i - 1][1]) : 0, 0);
  const sh = (w, v) => w.roads.filter(r => r.shoulder === v);
  near('EC shoulder=left rows kept', sh(world, 'left').length, 6, 0);
  near('EC shoulder=no rows kept', sh(world, 'no').length, 2, 0);
  near('RR shoulder=both rows kept', sh(rrW, 'both').length, 2, 0);
  near('EC shoulder=left length (m)', sh(world, 'left').reduce((a, r) => a + len(r), 0), 711, 5);
  near('RR shoulder=both length (m)', sh(rrW, 'both').reduce((a, r) => a + len(r), 0), 1051, 5);
  near('EC left-shoulder width lanes+1 shoulder (m)', sh(world, 'left')[0]?.w ?? 0, 8.5, 0);
  near('EC no-shoulder ramp width lanes only (m)', sh(world, 'no')[0]?.w ?? 0, 7.0, 0);
  near('RR both-shoulder width lanes+2 shoulders (m)', sh(rrW, 'both')[0]?.w ?? 0, 10.0, 0);
  const code = roadsMod.shoulderCode ?? (() => 0);
  near('shoulder code left', code({ shoulder: 'left' }), 1, 0);
  near('shoulder code both', code({ shoulder: 'both' }), 3, 0);
  near('shoulder code no', code({ shoulder: 'no' }), 4, 0);
  near('motorway gets no invented pavement', world.roads.filter(r => /^motorway/.test(r.kind) && hasPavements(r)).length, 0, 0);
  const bakeSrc = readFileSync(new URL('./bake.mjs', import.meta.url), 'utf8');
  near('bake keeps shoulder tag', /t\.shoulder/.test(bakeSrc) ? 1 : 0, 1, 0);
  const roadsSrc = readFileSync(new URL('../src/world/roads.js', import.meta.url), 'utf8');
  near('motorway paints as major', /motorway/.test(roadsSrc.match(/const kind = foot[^\n]*/)?.[0] ?? '') ? 1 : 0, 1, 0);
  near('edge lines follow shoulder', /laneHalf/.test(roadsSrc) ? 1 : 0, 1, 0);
}

// Run 271: lane_markings=no + access=emergency were dropped at bake.
// EC NICE toll links way 96639925 (295 m @(-376,341)) + 1411140884
// (16 m @(-379,186)) painted full lane dashes/edge lines on carriageway
// OSM says is unmarked; RR emergency-only motorway_link way 1149669438
// (55 m @(-356,-257)) carried ambient traffic lanes both ways. Tertiary
// widths were re-measured the same run (Esri z19 profiles): no evidence
// for widening past nominal 7.6/7.0 m, so widths stay (sheet run271).
{
  const rrW = JSON.parse(readFileSync(new URL('../public/data/rr/world.json', import.meta.url)));
  const len = r => r.pts.reduce((a, q, i) => i ? a + Math.hypot(q[0] - r.pts[i - 1][0], q[1] - r.pts[i - 1][1]) : 0, 0);
  const unmarked = world.roads.filter(r => r.markings === 'no');
  near('EC lane_markings=no rows kept', unmarked.length, 2, 0);
  near('EC lane_markings=no length (m)', unmarked.reduce((a, r) => a + len(r), 0), 311, 5);
  const emerg = rrW.roads.filter(r => r.access === 'emergency');
  near('RR access=emergency rows kept', emerg.length, 1, 0);
  near('RR access=emergency length (m)', emerg.reduce((a, r) => a + len(r), 0), 55, 3);
  const emergRow = rrW.roads.find(r => r.kind === 'motorway_link'
    && Math.hypot(r.pts[Math.floor(r.pts.length / 2)][0] + 356, r.pts[Math.floor(r.pts.length / 2)][1] + 257) < 3);
  const lanesOn = rrW.traffic.lanes.filter(l => l.len < 70 && l.pts.every(p =>
    Math.min(...emergRow.pts.slice(1).map((q, i) => toPiece(p[0], p[1], emergRow.pts[i], q))) < 3.5));
  near('RR ambient lanes on emergency-only link', lanesOn.length, 0, 0);
  const paint = roadsMod.lanePaint ?? (() => 1);
  near('lane paint off where markings=no', paint({ markings: 'no' }), 0, 0);
  near('lane paint on by default', paint({}), 1, 0);
  const bakeSrc = readFileSync(new URL('./bake.mjs', import.meta.url), 'utf8');
  near('bake keeps lane_markings tag', /lane_markings/.test(bakeSrc) ? 1 : 0, 1, 0);
  near('bake access regex includes emergency', /private\|no\|discouraged\|emergency/.test(bakeSrc) ? 1 : 0, 1, 0);
}

// Run 273: lanes-tagged service/residential roads were excluded from the
// lanes width formula, so a 2-lane EC service road (way 362976262, 705 m
// of rows) baked 4.5 m wide while its Esri z19 dark band measures ~7.5 m,
// and 2-lane residential rows baked 5.5 m. Same 3.3 m lanes + 1 m as
// tertiary (7.6 m for 2 lanes); the 1-lane Gate 1 residential way
// 1558911786 narrows 5.5 -> 4.3 m. Campus service drives keep their
// authored 5.5/6.5 m override (control row at (268,-41) stays 6.5).
{
  const rrW = JSON.parse(readFileSync(new URL('../public/data/rr/world.json', import.meta.url)));
  const rowAt = (w, kind, x, z) => w.roads.filter(r => r.kind === kind)
    .map(r => ({ r, d: Math.min(...r.pts.map(p => Math.hypot(p[0] - x, p[1] - z))) }))
    .sort((a, b) => a.d - b.d)[0]?.r;
  near('EC 2-lane service width (m)', rowAt(world, 'service', -440, 799)?.w ?? 0, 7.6, 0);
  near('EC 2-lane residential width (m)', rowAt(world, 'residential', -943, -287)?.w ?? 0, 7.6, 0);
  near('EC 1-lane Gate 1 residential width (m)', rowAt(world, 'residential', -151, -267)?.w ?? 0, 4.3, 0);
  near('RR 2-lane service width (m)', rowAt(rrW, 'service', 542, 87)?.w ?? 0, 7.6, 0);
  near('RR 2-lane residential width (m)', rowAt(rrW, 'residential', 404, 81)?.w ?? 0, 7.6, 0);
  near('campus service override kept (m)', rowAt(world, 'service', 268, -41)?.w ?? 0, 6.5, 0);
  const bakeSrc = readFileSync(new URL('./bake.mjs', import.meta.url), 'utf8');
  near('bake lanes formula covers service/residential', /tertiary\|service\|residential/.test(bakeSrc) ? 1 : 0, 1, 0);
}

// Run 275: vehicle-class bans were dropped at bake — auto_rickshaw=no
// (EC NICE, 20 rows / 2,819 m) and motorcycle:conditional night ban
// 22:00-05:00 (EC 23 rows / 3,148 m, RR 23 rows / 3,981 m) never reached
// the traffic lanes, so autos drove the NICE expressway and scooters ran
// it all night. Lanes on flagged carriageway: EC 17, RR 15 (night ban).
{
  const rrW = JSON.parse(readFileSync(new URL('../public/data/rr/world.json', import.meta.url)));
  const len = r => r.pts.reduce((a, q, i) => i ? a + Math.hypot(q[0] - r.pts[i - 1][0], q[1] - r.pts[i - 1][1]) : 0, 0);
  const rows = w => [...w.roads, ...(w.decks ?? [])];
  const ecAuto = rows(world).filter(r => r.noAuto);
  near('EC auto_rickshaw=no rows kept', ecAuto.length, 20, 0);
  near('EC auto_rickshaw=no length (m)', ecAuto.reduce((a, r) => a + len(r), 0), 2819, 10);
  const ecMc = rows(world).filter(r => r.mcNight);
  near('EC motorcycle night-ban rows kept', ecMc.length, 23, 0);
  near('EC motorcycle night-ban length (m)', ecMc.reduce((a, r) => a + len(r), 0), 3148, 10);
  const rrMc = rows(rrW).filter(r => r.mcNight);
  near('RR motorcycle night-ban rows kept', rrMc.length, 23, 0);
  near('RR motorcycle night-ban length (m)', rrMc.reduce((a, r) => a + len(r), 0), 3981, 10);
  near('EC noAuto traffic lanes', world.traffic.lanes.filter(l => l.noAuto).length, 17, 0);
  near('EC mcNight traffic lanes', world.traffic.lanes.filter(l => l.mcNight).length, 17, 0);
  near('RR mcNight traffic lanes', rrW.traffic.lanes.filter(l => l.mcNight).length, 22, 0); // 22 since run 290 lane rebake
  const trafficMod = await import('../src/world/traffic.js').catch(() => ({}));
  const mix = trafficMod.vehicleMix ?? (() => [['auto', 1], ['scooter', 1]]);
  near('no auto in mix on noAuto lane', mix({ kind: 'motorway', noAuto: true }).some(([k]) => k === 'auto') ? 1 : 0, 0, 0);
  near('auto stays in mix on ordinary lane', mix({ kind: 'other' }).some(([k]) => k === 'auto') ? 1 : 0, 1, 0);
  const banned = trafficMod.mcBanned ?? (() => false);
  near('scooter banned 23:00 on mcNight lane', banned({ mcNight: [22, 5] }, 23) ? 1 : 0, 1, 0);
  near('scooter banned 04:00 on mcNight lane', banned({ mcNight: [22, 5] }, 4) ? 1 : 0, 1, 0);
  near('scooter allowed 12:00 on mcNight lane', banned({ mcNight: [22, 5] }, 12) ? 1 : 0, 0, 0);
  near('scooter allowed 23:00 on ordinary lane', banned({}, 23) ? 1 : 0, 0, 0);
  const bakeSrc = readFileSync(new URL('./bake.mjs', import.meta.url), 'utf8');
  near('bake keeps auto_rickshaw tag', /auto_rickshaw/.test(bakeSrc) ? 1 : 0, 1, 0);
  near('bake keeps motorcycle:conditional tag', /motorcycle:conditional/.test(bakeSrc) ? 1 : 0, 1, 0);
}

// Run 277: maxspeed:motorcycle=50 dropped at bake — 12 RR Outer Ring Road
// rows (1,242 m, general limit 60) carried nothing for motorcycles, so
// ambient scooters cruised at full lane speed (up to 13.3 m/s) where the
// motorcycle limit gives 11.1 m/s at the 80%-of-limit rule. Lanes
// majority-on flagged rows: 4.
{
  const rrW = JSON.parse(readFileSync(new URL('../public/data/rr/world.json', import.meta.url)));
  const len = r => r.pts.reduce((a, q, i) => i ? a + Math.hypot(q[0] - r.pts[i - 1][0], q[1] - r.pts[i - 1][1]) : 0, 0);
  const mcRows = [...rrW.roads, ...(rrW.decks ?? [])].filter(r => r.mcSpeed);
  near('RR maxspeed:motorcycle rows kept', mcRows.length, 12, 0);
  near('RR maxspeed:motorcycle length (m)', mcRows.reduce((a, r) => a + len(r), 0), 1242, 10);
  near('RR mcSpeed value (km/h)', mcRows[0]?.mcSpeed ?? 0, 50, 0);
  const mcLanes = rrW.traffic.lanes.filter(l => l.mcV);
  near('RR mcV traffic lanes', mcLanes.length, 6, 0); // 6 since run 290 (kerb lanes restored)
  near('every mcV below its lane speed', mcLanes.every(l => l.mcV < l.v) ? 1 : 0, 1, 0);
  near('top mcV within weighted-cruise band', Math.max(...mcLanes.map(l => l.mcV)) >= 11 && Math.max(...mcLanes.map(l => l.mcV)) <= 11.9 ? 1 : 0, 1, 0); // kerb mcV scales with lane since run 290
  const trafficMod = await import('../src/world/traffic.js').catch(() => ({}));
  const cruiseOf = trafficMod.cruiseOf ?? ((lane) => lane.v);
  near('scooter capped at mcV', cruiseOf({ v: 13.3, mcV: 11.1 }, 'scooter'), 11.1, 0.001);
  near('sedan keeps lane speed on mcV lane', cruiseOf({ v: 13.3, mcV: 11.1 }, 'sedan'), 13.3, 0.001);
  near('scooter keeps lane speed on ordinary lane', cruiseOf({ v: 8 }, 'scooter'), 8, 0.001);
  const bakeSrc = readFileSync(new URL('./bake.mjs', import.meta.url), 'utf8');
  near('bake keeps maxspeed:motorcycle tag', /maxspeed:motorcycle/.test(bakeSrc) ? 1 : 0, 1, 0);
}

// Run 279: paved transport/utility polygons dropped at bake — the RR
// Pie R Cube pedestrian plaza (highway=pedestrian, area=yes, 625 m²,
// 100% bare ground), four fuel forecourts (EC 751+997 m², RR
// 1744+374 m²), the Shri Vidhyanagara BMTC bus station (3006 m²) and
// the RR campus wastewater plant (379 m²) had no areaKind, so they
// stood as dry grass under their canopies/pumps. They bake as pave.
{
  const rrW = JSON.parse(readFileSync(new URL('../public/data/rr/world.json', import.meta.url)));
  const polyArea = pts => Math.abs(pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
  const paveNamed = (w, name) => w.areas.find(a => a.kind === 'pave' && a.name === name);
  for (const [w, label, name, want] of [
    [world, 'EC', 'Hindustan Petroleum', 751],
    [world, 'EC', 'Indian Oil', 997],
    [rrW, 'RR', 'Pie R Cube', 625],
    [rrW, 'RR', 'Shri Vidhyanagara BMTC Bus station', 3006],
    [rrW, 'RR', 'Kalabhyraveshwara Service Station', 1744],
    [rrW, 'RR', 'Go Gas', 374],
  ]) {
    const a = paveNamed(w, name);
    near(`${label} pave polygon ${name} area (m²)`, a ? polyArea(a.pts) : 0, want, want * 0.05);
  }
  const ww = rrW.areas.find(a => a.kind === 'pave' && !a.name && Math.hypot(...centroid(a.pts).map((v, i) => v - [-54, 160][i])) < 15);
  near('RR wastewater plant pave area (m²)', ww ? polyArea(ww.pts) : 0, 379, 25);
  const bakeSrc = readFileSync(new URL('./bake.mjs', import.meta.url), 'utf8');
  near('bake maps fuel/bus_station/pedestrian-area to pave', /amenity === 'fuel'/.test(bakeSrc) && /bus_station/.test(bakeSrc) && /pedestrian/.test(bakeSrc) ? 1 : 0, 1, 0);
}

// Run 281: man_made=bridge outlines dropped at bake — the village
// overbridge over the NICE Road (way 1287763858, 37.5 x 8.0 m concrete
// slab, centroid (-659.8, 379.1), z19 imagery viewed) had no highway way
// over it, so it stood missing entirely (0% deck coverage) while both
// NICE carriageways ran under open sky. The other outline (1287763855,
// Elevated Expressway) is already 95% covered by its decks and must not
// double-deck. Height typical: 5.6 m clearance + 1.7 m depth = 7.3 m.
{
  const len = r => r.pts.reduce((a, q, i) => i ? a + Math.hypot(q[0] - r.pts[i - 1][0], q[1] - r.pts[i - 1][1]) : 0, 0);
  const covers = (x, z) => world.decks.filter(d =>
    Math.min(...d.pts.slice(1).map((q, i) => toPiece(x, z, d.pts[i], q))) < d.w / 2);
  const west = covers(-659.8, 379.1);
  near('NICE overbridge deck stands over centroid', west.length, 1, 0);
  near('NICE overbridge width (m)', west[0]?.w ?? 0, 8.0, 0.6);
  near('NICE overbridge length (m)', west[0] ? len(west[0]) : 0, 37.5, 2);
  near('NICE overbridge deck height (m)', west[0]?.y ?? 0, 7.3, 0.1);
  const ends = west[0] ? [west[0].pts[0], west[0].pts.at(-1)] : [[0, 0], [0, 0]];
  const endErr = Math.min(
    Math.hypot(ends[0][0] + 664.4, ends[0][1] - 396.2) + Math.hypot(ends[1][0] + 654.6, ends[1][1] - 360.0),
    Math.hypot(ends[0][0] + 654.6, ends[0][1] - 360.0) + Math.hypot(ends[1][0] + 664.4, ends[1][1] - 396.2));
  near('NICE overbridge ends on outline axis (m err)', endErr, 0, 4);
  near('Elevated Expressway outline not double-decked', covers(-201.6, 390.0).length, 1, 0);
  near('no ambient traffic lane on overbridge',
    world.traffic.lanes.filter(l => l.y > 2 && l.pts.some(q => Math.hypot(q[0] + 659.8, q[1] - 379.1) < 12)).length, 0, 0);
  const bakeSrc = readFileSync(new URL('./bake.mjs', import.meta.url), 'utf8');
  near('bake keeps man_made=bridge outlines', /man_made !== 'bridge'/.test(bakeSrc) ? 1 : 0, 1, 0);
}

// Run 282: Pase Sports Arena stood as bare ground. OSM maps only the
// soccer pitch (way 1449386785) inside the sports_centre polygon;
// Esri z19 (local tiles, viewed + colour-segmented this run) shows an
// indoor hall (white roof 58.8 x 27.4 m, centre (-377, -376)), four
// blue tennis courts (~10.8 x 22.4 m) on a green surround, a clay
// court (37 x 32 m, centre (-421, -249)), a grass field east of the
// soccer turf, a dark asphalt lot east of the tennis block and a pale
// pad beside it — none painted, no hall building, and imagery trees
// planted across the courts. Hall height typical (3 levels), not
// measured; the yellow-striped structure south of the soccer pitch is
// unidentified in imagery and stays unbuilt.
{
  const rrW = JSON.parse(readFileSync(new URL('../public/data/rr/world.json', import.meta.url)));
  const areaAt = (kind, x, z) => rrW.areas.find(a => a.kind === kind && insideOutline(x, z, a.pts));
  const hall = rrW.buildings.find(b => b.id === 'pase-hall');
  near('Pase hall stands', hall ? 1 : 0, 1, 0);
  const hb = hall ? bbox(hall.pts) : { w: 0, d: 0, cx: 0, cz: 0 };
  near('Pase hall width (m)', hb.w, 58.8, 2);
  near('Pase hall depth (m)', hb.d, 27.4, 2);
  near('Pase hall centre x', hb.cx, -374.6, 2);
  near('Pase hall centre z', hb.cz, -374.4, 2);
  for (const [cx, cz] of [[-429.2, -331.1], [-412.7, -330.1], [-432.6, -294.4], [-415.7, -293.1]])
    near(`Pase blue tennis court at ${cx},${cz}`, areaAt('tennis', cx, cz) ? 1 : 0, 1, 0);
  near('Pase tennis surround is turf', areaAt('turf', -421.6, -309.9) ? 1 : 0, 1, 0);
  near('Pase clay court painted', areaAt('clay', -418.6, -246.9) ? 1 : 0, 1, 0);
  near('Pase grass field painted', areaAt('turf', -418.6, -200.9) ? 1 : 0, 1, 0);
  near('Pase asphalt lot painted', areaAt('asphalt', -372.6, -317.9) ? 1 : 0, 1, 0);
  near('Pase pale pad painted', areaAt('pave', -399.6, -287.9) ? 1 : 0, 1, 0);
  const paseKinds = ['tennis', 'clay', 'turf', 'asphalt', 'court', 'pave'];
  const paseAreas = rrW.areas.filter(a => paseKinds.includes(a.kind)
    && a.pts.some(p => p[0] > -500 && p[0] < -330 && p[1] > -400 && p[1] < -130));
  const treesOnCourts = rrW.trees.filter(t =>
    paseAreas.some(a => insideOutline(t[0], t[1], a.pts))
    || (hall && insideOutline(t[0], t[1], hall.pts))).length;
  near('no trees on Pase courts/hall', treesOnCourts, 0, 0);
  const rrCampus = JSON.parse(readFileSync(new URL('../data/rr/campus.json', import.meta.url)));
  near('rr campus.json carries Pase hall', rrCampus.buildings.some(b => b.id === 'pase-hall') ? 1 : 0, 1, 0);
  near('rr campus.json carries Pase paving kinds',
    ['tennis', 'clay', 'turf', 'asphalt'].every(k => rrCampus.paving.some(p => p.kind === k)) ? 1 : 0, 1, 0);
}

// Bake-vs-shipped convergence (run 284): a fresh EC bake (scratch copy,
// 4m54) vs the shipped pack diverged in nav/prims/trees/places/walls
// (sheet bake-divergence-2027-01-02-run284.md) and in three clear
// rows. The two NICE bridge-link deck stubs are shoulder=no in OSM:
// lanes only, 7.0 m (run 269) — shipped still stood 7.6 m with no
// shoulder tag because the run-269 surgical match missed them. The
// south academic road stood as one surgically merged row that had
// lost the OSM private service stub's access/maxspeed/sidewalk tags
// and painted the pre-run-187 centreline; bake splits it into the
// private stub (ending (-66.1,56.2)) plus the authored oneway leg on
// the imagery centreline. The link-FOB west steps foot (-363.8,253.2,
// run 243 imagery) must live in campus.json roadPtFixes so a rebake
// reproduces it instead of the OSM line at -362.9.
{
  const stubs = world.decks.filter(d => d.pts.length === 2 && Math.abs(d.pts[0][1] - 396.85) < 1 || d.pts.length === 2 && Math.abs(d.pts[0][1] - 383.24) < 1);
  near('NICE deck stubs found', stubs.length, 2, 0);
  near('NICE deck stubs lanes-only width (m)', stubs.every(d => d.w === 7) ? 1 : 0, 1, 0);
  near('NICE deck stubs keep shoulder=no', stubs.every(d => d.shoulder === 'no') ? 1 : 0, 1, 0);
  const stub = world.roads.find(r => r.kind === 'service' && r.access === 'private' && r.pts.some(q => Math.hypot(q[0] + 66.09, q[1] - 56.19) < 0.5));
  near('south private service stub is its own row', stub ? 1 : 0, 1, 0);
  near('south stub keeps maxspeed 30 + sidewalk=no', stub?.maxspeed === 30 && stub?.sidewalk === 'no' ? 1 : 0, 1, 0);
  const leg = world.roads.find(r => r.kind === 'service' && r.oneway && r.pts[0][0] === -64 && r.pts[0][1] === 50);
  near('south authored oneway leg stands', leg ? 1 : 0, 1, 0);
  const merged = world.roads.some(r => r.pts.some(q => q[0] === -81.77) && r.pts.some(q => q[0] === 34.2));
  near('no merged south road row', merged ? 0 : 1, 1, 0);
  const aisles = world.roads.filter(r => r.kind === 'service' && r.pts.length === 2 && r.pts.some(q => q[1] > 880 && q[0] < -530 && q[0] > -600));
  near('south parking aisles found', aisles.length, 3, 0);
  near('south parking aisles nominal width (no lanes tag)', aisles.every(r => r.w === 4.5) ? 1 : 0, 1, 0);
  const fix = (campus.roadPtFixes ?? []).find(f => Math.hypot(f.to[0] + 363.8, f.to[1] - 253.2) < 0.5);
  near('campus.json carries west steps foot fix', fix ? 1 : 0, 1, 0);
  const bakeSrc = readFileSync(new URL('./bake.mjs', import.meta.url), 'utf8');
  near('bake applies roadPtFixes', /roadPtFixes/.test(bakeSrc) ? 1 : 0, 1, 0);
  // Station slabs are not carriageways (run 285): the authored
  // concourse/platform decks carried kind 'road', so makeTraffic
  // laid 20 ambient lanes through both metro stations (12 at
  // concourse y=8, 8 at platform y=14.2) and cars drove the
  // platforms. They bake as kind 'station'; only real road decks
  // (NICE stubs y=9, Elevated Expressway y=14) carry deck lanes.
  near('EC station decks bake as station kind', world.decks.filter(d => d.kind === 'station').length, 4, 0);
  near('campus.json station decks authored station kind',
    (campus.decksAdd ?? []).filter(d => d.kind === 'station').length, 4, 0);
  near('no traffic lanes on station slabs',
    world.traffic.lanes.filter(l => l.kind === 'deck' && (l.y === 8 || l.y === 14.2)).length, 0, 0);
  near('EC deck traffic lanes (road decks only)',
    world.traffic.lanes.filter(l => l.kind === 'deck').length, 10, 0);
  const metroSrc = readFileSync(new URL('../src/world/metro.js', import.meta.url), 'utf8');
  near('metro slab lookup accepts station decks', /kind === 'station'/.test(metroSrc) ? 1 : 0, 1, 0);
}

// Bake/shipped nav convergence (run 287): a fresh makeNav from the
// shipped EC inputs kept only 690 of 1,451 nodes — road chains that
// cross or end 1-3 m from another chain (adjacent 2.5 m dedupe cells,
// no shared OSM vertex) never linked, so the largest-component filter
// dropped the whole Hosur Road tertiary chain (198 nodes, students
// walking the service road) and the campus service-road chains, while
// the shipped pack (baked from older geometry) still carries 1,051.
// A rebake would silently strand campus walking routes. RR fresh nav
// already matches its shipped pack, so it is the control.
{
  const freshNav = (w, campusRaw) => {
    const interior = makeInteriors(applyFrames(campusRaw).interiors ?? [],
      structuredClone(w.buildings), w.pads);
    return makeNav({ roads: w.roads, buildings: w.buildings, areas: w.areas }, interior, w.campus);
  };
  const ecFresh = freshNav(world, campus);
  near('EC fresh-bake nav keeps the shipped walking graph (nodes >= 1000)',
    ecFresh.nodes.length >= 1000 ? 1 : 0, 1, 0);
  const hosur = world.roads.filter(r => r.kind === 'tertiary' && r.name === 'Hosur Road')
    .sort((a, b) => b.pts.length - a.pts.length)[0]; // the 1.5 km service-road chain, 7 pts
  const onHosur = ecFresh.nodes.filter(([x, z]) =>
    hosur.pts.some((p, i) => i && toPiece(x, z, hosur.pts[i - 1], p) < 2)).length;
  near('EC fresh-bake nav walks the Hosur Road service road (nodes >= 150)',
    onHosur >= 150 ? 1 : 0, 1, 0);
  const rrW2 = JSON.parse(readFileSync(new URL('../public/data/rr/world.json', import.meta.url)));
  const rrCampus = JSON.parse(readFileSync(new URL('../data/rr/campus.json', import.meta.url)));
  const rrFresh = freshNav(rrW2, rrCampus);
  near('RR fresh-bake nav never loses shipped nodes (control)',
    rrFresh.nodes.length >= rrW2.nav.nodes.length - 30 ? 1 : 0, 1, 0);
  // Nav adoption (run 296): shipped nav is the fresh makeNav of the
  // shipped inputs, exactly, both campuses — any roads/interior edit
  // that skips the nav rebake fails here instead of stranding walkers
  // on stale geometry (shipped EC had unreachable goals: 14/4000
  // random routes null; fresh single component, 0).
  const navEq = (a, b) => JSON.stringify(a.nodes) === JSON.stringify(b.nodes)
    && JSON.stringify(a.edges) === JSON.stringify(b.edges) ? 1 : 0;
  near('EC shipped nav == fresh makeNav of shipped inputs (run 296)', navEq(world.nav, ecFresh), 1, 0);
  near('RR shipped nav == fresh makeNav of shipped inputs (run 296)', navEq(rrW2.nav, rrFresh), 1, 0);
}

// RR multipolygon rings are split arcs (run 289): every RR building
// relation's outer ring is two member ways meeting end to end, never a
// closed way. The bake treated each open arc as its own chord-closed
// polygon, so Microsoft Lab's 65 m2 arc (12.5% covered) baked as a bogus
// sliver building in a fresh bake (run 284) while the joined 253 m2 ring
// is 61% covered by the hand trace and must skip like the rest. Joined
// coverage vs shipped buildings, 2 m grid: college 66%, Clematis 81%,
// Microsoft Lab 61%, E-Block 87% — all skip. EC relations carry one
// closed outer way each (control: joining changes nothing there).
{
  const rrOsm = JSON.parse(readFileSync(new URL('../data/rr/raw/osm.json', import.meta.url)));
  const rrW3 = JSON.parse(readFileSync(new URL('../public/data/rr/world.json', import.meta.url)));
  const proj = (lat, lon) => [((lon - 77.53455) * Math.PI / 180) * 6378137 * Math.cos(12.93475 * Math.PI / 180),
    -((lat - 12.93475) * Math.PI / 180) * 6378137];
  const joinSegs = segs => {
    const key = p => `${p.lat.toFixed(7)},${p.lon.toFixed(7)}`;
    const rings = []; segs = segs.map(s => s.slice());
    while (segs.length) {
      let cur = segs.shift();
      for (let g = 0; g < 500 && key(cur[0]) !== key(cur.at(-1)); g++) {
        const k = key(cur.at(-1)), i = segs.findIndex(s => key(s[0]) === k || key(s.at(-1)) === k);
        if (i < 0) break;
        const s = segs.splice(i, 1)[0];
        cur = cur.concat(key(s[0]) === k ? s.slice(1) : s.reverse().slice(1));
      }
      rings.push(cur);
    }
    return rings;
  };
  const coverage = pts => {
    const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]);
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    const nearB = rrW3.buildings.filter(b => {
      const bx = b.pts.map(p => p[0]), bz = b.pts.map(p => p[1]);
      return Math.min(...bx) < x1 && Math.max(...bx) > x0 && Math.min(...bz) < z1 && Math.max(...bz) > z0;
    });
    let tot = 0, cov = 0;
    for (let x = x0 + 1; x < x1; x += 2) for (let z = z0 + 1; z < z1; z += 2) {
      if (!insideOutline(x, z, pts)) continue;
      tot++; if (nearB.some(b => insideOutline(x, z, b.pts))) cov++;
    }
    return tot ? cov / tot : 0;
  };
  const ringArea = pts => Math.abs(pts.reduce((s, p, i, a) =>
    s + (a[(i + a.length - 1) % a.length][0] - p[0]) * (a[(i + a.length - 1) % a.length][1] + p[1]), 0) / 2);
  for (const [id, wantArea] of [[9604205, 16553], [9996607, 1161], [9604127, 253], [9604204, 2455]]) {
    const rel = rrOsm.elements.find(e => e.type === 'relation' && e.id === id);
    const arcs = rel.members.filter(m => m.role === 'outer');
    near(`RR relation ${id} outer ring is split arcs`, arcs.length, 2, 0);
    const rings = joinSegs(arcs.map(m => m.geometry));
    near(`RR relation ${id} arcs join to one ring`, rings.length, 1, 0);
    const pts = rings[0].map(p => proj(p.lat, p.lon));
    near(`RR relation ${id} joined area (m2)`, ringArea(pts), wantArea, wantArea * 0.02);
    near(`RR relation ${id} joined ring mostly standing (skip)`, coverage(pts) > 0.5 ? 1 : 0, 1, 0);
  }
  const ecOsm = JSON.parse(readFileSync(new URL('../data/ec/raw/osm.json', import.meta.url)));
  for (const id of [3188402, 19652583]) {
    const rel = ecOsm.elements.find(e => e.type === 'relation' && e.id === id);
    near(`EC relation ${id} outer is one closed way (control)`,
      rel.members.filter(m => m.role === 'outer').length, 1, 0);
  }
  const bakeSrc2 = readFileSync(new URL('./bake.mjs', import.meta.url), 'utf8');
  near('bake joins outer arcs before coverage', /relRings\(rel, 'outer'\)/.test(bakeSrc2) ? 1 : 0, 1, 0);
  near('bake joins inner arcs before holes', /relRings\(rel, 'inner'\)/.test(bakeSrc2) ? 1 : 0, 1, 0);
}

// Shipped traffic lanes are the bake's lanes (run 290): run 284's fresh
// bake had 42 RR lanes vs 31 shipped. Rebuilding makeTraffic from the
// shipped roads/decks alone also gives 42 — the pack lanes predate the
// run-190 ORR/NICE widening (kerb lanes missing on motorway/trunk/deck
// carriageways, whole chains clipped short), and EC still carried a
// pre-run-260 lane up a private service road plus stale deck cruises.
// Surgical road edits must rebake lanes in the same pass; this probe
// rebuilds from shipped inputs and matches lane for lane.
{
  for (const [label, w, camp] of [['EC', world, campus],
      ['RR', JSON.parse(readFileSync(new URL('../public/data/rr/world.json', import.meta.url))),
       JSON.parse(readFileSync(new URL('../data/rr/campus.json', import.meta.url)))]]) {
    const fresh = makeTraffic(w.roads, w.decks, camp.traffic).lanes;
    const shipped = w.traffic?.lanes ?? [];
    near(`${label} traffic lane count is bake count`, shipped.length, fresh.length, 0);
    const pool = [...fresh];
    let unmatched = 0;
    for (const l of shipped) {
      const i = pool.findIndex(f => f.kind === l.kind && Math.abs(f.len - l.len) <= 3 &&
        Math.hypot(f.pts[0][0] - l.pts[0][0], f.pts[0][1] - l.pts[0][1]) <= 1.5 &&
        Math.hypot(f.pts.at(-1)[0] - l.pts.at(-1)[0], f.pts.at(-1)[1] - l.pts.at(-1)[1]) <= 1.5 &&
        Math.abs(f.v - l.v) <= 0.25 && !!f.noAuto === !!l.noAuto &&
        !!f.mcNight === !!l.mcNight && Math.abs((f.mcV ?? 0) - (l.mcV ?? 0)) <= 0.25);
      if (i < 0) unmatched++; else pool.splice(i, 1);
    }
    near(`${label} shipped lanes all match bake lanes`, unmatched, 0, 0);
    near(`${label} bake lanes all shipped`, pool.length, 0, 0);
    const cars = shipped.reduce((n, l) => n + Math.max(1, Math.floor(l.len / l.every)), 0);
    near(`${label} traffic cars from shipped lanes`, cars,
      fresh.reduce((n, l) => n + Math.max(1, Math.floor(l.len / l.every)), 0), 0);
  }
  // RR lanes on carriageways, same overshoot rule EC got in run 217.
  const rrW = JSON.parse(readFileSync(new URL('../public/data/rr/world.json', import.meta.url)));
  let worst = 0;
  for (const l of rrW.traffic.lanes) for (let k = 0; k < l.pts.length; k += 5) {
    const [x, z] = l.pts[k];
    let best = 999;
    for (const r of [...rrW.roads, ...rrW.decks]) for (let j = 1; j < r.pts.length; j++)
      best = Math.min(best, toPiece(x, z, r.pts[j - 1], r.pts[j]) - r.w / 2);
    worst = Math.max(worst, best);
  }
  near('RR traffic lanes on carriageways (worst overshoot m)', worst <= 1.5 ? 1 : 0, 1, 0);
}

// Shipped trees/prims are the bake's trees/prims (run 292): run 284's
// fresh bake diverged in prims/trees and the shipped packs kept the
// drift. Shipped EC trees predate the run-245 multipolygon blocks (7
// trees through their roofs) and run-267 waterways (89 trees standing
// in open channels; RR 3); EC benches/lamps predate road widening (a
// bench 2.0 m inside a carriageway, 2 lamps on road); the run-187
// boundary hedge shipped without its 138 cap boxes and its wall tops
// 0.3 m low; RR's Pase hall (run 282) shipped without its roof box.
// Surgical building/area/road edits must rebake trees+features in the
// same pass; this probe guards the defect class on both maps.
{
  const rrW = JSON.parse(readFileSync(new URL('../public/data/rr/world.json', import.meta.url)));
  const bbOf = pts => [Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1])),
    Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1]))];
  const inBB = (x, z, b) => x >= b[0] && z >= b[1] && x <= b[2] && z <= b[3];
  for (const [label, w, wantTrees] of [['EC', world, 17482], ['RR', rrW, 9079]]) {
    near(`${label} tree count is bake count`, w.trees.length, wantTrees, 0);
    const solids = w.buildings.map(b => [bbOf(b.pts), b.pts]);
    const blocked = w.areas.filter(a => /water|channel|field|court|bball|pool|parking|tennis|clay|turf|asphalt/.test(a.kind))
      .map(a => [bbOf(a.pts), a.pts]);
    const roadBB = w.roads.map(r => { const b = bbOf(r.pts), m = r.w / 2; return [[b[0] - m, b[1] - m, b[2] + m, b[3] + m], r]; });
    const roadClear = (x, z) => {
      let best = 999;
      for (const [b, r] of roadBB) {
        if (!inBB(x, z, b)) continue;
        for (let i = 1; i < r.pts.length; i++)
          best = Math.min(best, toPiece(x, z, r.pts[i - 1], r.pts[i]) - r.w / 2);
      }
      return best;
    };
    let inB = 0, inBlocked = 0, onRoad = 0;
    for (const t of w.trees) {
      if (t[3] === 9) continue; // authored palms sit on verges by construction
      if (solids.some(([b, pts]) => inBB(t[0], t[1], b) && insideOutline(t[0], t[1], pts))) inB++;
      if (blocked.some(([b, pts]) => inBB(t[0], t[1], b) && insideOutline(t[0], t[1], pts))) inBlocked++;
      if (roadClear(t[0], t[1]) < 0) onRoad++;
    }
    near(`${label} no trees inside buildings`, inB, 0, 0);
    near(`${label} no trees in water/court/parking areas`, inBlocked, 0, 0);
    near(`${label} no trees on carriageways`, onRoad, 0, 0);
    const benches = w.features.prims.filter(p => p[0] === 'bench');
    near(`${label} benches off carriageways`,
      benches.filter(b => roadClear(b[1], b[3]) < 0).length, 0, 0);
    near(`${label} lamps off carriageways`,
      w.features.lamps.filter(l => roadClear(l[0], l[2]) < 0).length, 0, 0);
  }
  // EC boundary hedge (run 187): cap boxes shipped, wall top = base + h.
  near('EC hedge cap boxes shipped',
    world.features.prims.filter(p => p.at(-1) === '#3d5c38').length, 138, 0);
  const hedgeWalls = world.features.walls.filter(w =>
    Math.abs((w[4] - w[5]) - 1.2) < 0.01 || Math.abs((w[4] - w[5]) - 0.9) < 0.01);
  near('EC hedge walls at full height', hedgeWalls.filter(w => Math.abs((w[4] - w[5]) - 1.2) < 0.01).length, 138, 0);
  // RR Pase hall roof box (bake-campus rooftop rule for campus blocks).
  near('RR Pase hall roof box shipped',
    rrW.features.prims.filter(p => p[0] === 'b' && p.at(-1) === '#c9b9a6'
      && Math.hypot(p[1] + 371.6, p[3] + 371.4) < 1).length, 1, 0);
}

// Shipped RR roads/places/vehicles are the bake's (run 293): run 292's
// remaining drift. The shipped pack predated run 282's authored Pase
// hall in roads/places/vehicles: a service road ran straight through
// the hall (the only shipped road segment crossing any RR building;
// the bake clips it into two), the hall had no map place, parked
// vehicles sat on the pre-282 layout (277 vs the bake's 273), and a
// 6.5 m service stub carried a surgically-applied concrete surface
// OSM does not tag (run 250 keeps only OSM-named surfaces). Authored
// building edits must rebake roads+places+vehicles in the same pass,
// like lanes (run 290) and trees/features (run 292).
{
  const rrW = JSON.parse(readFileSync(new URL('../public/data/rr/world.json', import.meta.url)));
  near('RR road count is bake count', rrW.roads.length, 567, 0);
  near('RR place count is bake count', rrW.places.length, 61, 0);
  near('RR vehicle count is bake count', rrW.vehicles.length, 273, 0);
  near('RR Pase hall has a map place',
    rrW.places.some(p => p.name === 'Pase Sports Arena Hall') ? 1 : 0, 1, 0);
  const bbOf = pts => [Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1])),
    Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1]))];
  const solids = rrW.buildings.map(b => [bbOf(b.pts), b.pts]);
  const inBuilding = (x, z) => solids.some(([b, pts]) =>
    x >= b[0] && z >= b[1] && x <= b[2] && z <= b[3] && insideOutline(x, z, pts));
  let crossing = 0;
  for (const r of rrW.roads) for (let i = 1; i < r.pts.length; i++) {
    const [x1, z1] = r.pts[i - 1], [x2, z2] = r.pts[i];
    const L = Math.hypot(x2 - x1, z2 - z1);
    for (let d = 1; d < L; d += 2)
      if (inBuilding(x1 + (x2 - x1) * d / L, z1 + (z2 - z1) * d / L)) { crossing++; break; }
  }
  near('RR no road segment crosses a building', crossing, 0, 0);
  near('RR no parked vehicle inside a building',
    rrW.vehicles.filter(v => inBuilding(v.x, v.z)).length, 0, 0);
  near('RR untagged service stub not concrete',
    rrW.roads.some(r => r.surface === 'concrete'
      && Math.hypot(r.pts[0][0] - 584.47, r.pts[0][1] - 87.92) < 1) ? 1 : 0, 0, 0);
}

// Run 294: EC academic block interior vs sourced facts (discrepancy sheet
// ec-academic-interior-2027-01-02-run294.md). OSM way 315319359 levels=7;
// handbook floor uses; AICTE classroom 66 m2; floor-prefixed room numbers.
{
  const signs = world.interior?.signs ?? [];
  const plates = signs.filter(x => x.plate);
  near('main block room plates exist', plates.length > 150 ? 1 : 0, 1, 0);
  near('room plates floor-prefixed 0xx-6xx',
    plates.every(x => /^[0-6]\d\d$/.test(x.text)) ? 1 : 0, 1, 0);
  for (const dept of ['SEMINAR HALL 2', 'S&H', 'CSE', 'ECE'])
    near(`dept sign ${dept} baked`, signs.some(x => x.text === dept) ? 1 : 0, 1, 0);
  near('CSE signs on floors 2-5', signs.filter(x => x.text === 'CSE').length >= 8 ? 1 : 0, 1, 0);
  near('ECE signs on 6th floor only',
    signs.filter(x => x.text === 'ECE' && x.sub?.startsWith('FLOOR')).every(x => x.sub === 'FLOOR 6') ? 1 : 0, 1, 0);
  const specs = Object.fromEntries(campus.interiors.map(x => [x.building, x]));
  // Classroom area = room width x room depth (wing depth minus 3 m corridor, halved).
  const area = (b, depth) => specs[b].room * ((depth - 3) / 2);
  near('north classroom area ~AICTE 66 m2', area('main-north', 16), 66, 8);
  near('mid classroom area ~AICTE 66 m2', area('main-mid', 14), 66, 8);
  near('east classroom area ~AICTE 66 m2', area('main-east', 15), 66, 8);
  near('south classroom area 66-95 m2', area('main-south', 28) >= 66 && area('main-south', 28) <= 95 ? 1 : 0, 1, 0);
  const main = campus.buildings.filter(x => x.group === 'main' && x.id !== 'main-annex' && x.id !== 'main-arc');
  near('main wings 7 levels (OSM)', main.every(x => x.levels === 7) ? 1 : 0, 1, 0);
  near('canteen signs 4th + 5th', signs.some(x => x.text === 'CANTEEN' && x.sub === '4TH FLOOR')
    && signs.some(x => x.text === 'CANTEEN' && x.sub === '5TH FLOOR') ? 1 : 0, 1, 0);
  near('library west floors 1-3, bookstore ground',
    JSON.stringify(specs['main-west'].floorUses.slice(0, 4)) === JSON.stringify(['shop', 'library', 'library', 'library']) ? 1 : 0, 1, 0);
}

// Shipped EC pack vs fresh bake of standing raw data (run 295): roads,
// places and vehicles have converged (525/81/654 both sides; places
// differ only in key order, vehicles identical, two road endpoints by
// 1 cm of rounding). The real drift was spots: run 294 adopted the
// resized academic-block interior surgically but not the crowd spots
// generated from it, so shipped seats (1063, 915 sit) pointed at desks
// the new rooms no longer have; the bake's spots are 991 (843 sit).
// Authored interior edits must rebake spots in the same pass, like
// roads/places/vehicles (run 293). Nav still waits (run 287).
{
  near('EC road count is bake count', world.roads.length, 525, 0);
  near('EC place count is bake count', world.places.length, 81, 0);
  near('EC vehicle count is bake count', world.vehicles.length, 654, 0);
  near('EC spot count is bake count', world.spots.length, 991, 0);
  near('EC sit spots match shipped furniture',
    world.spots.filter(x => x.k === 'sit').length, 843, 0);
  near('EC wc spots are bake count',
    world.spots.filter(x => x.k === 'wc').length, 60, 0);
}

// Authored constants sit on their OSM nodes (run 297): the run-205 power
// towers, run-214 pedestrian furniture and run-216 high-masts were
// projected with a wrong metres-per-degree latitude, so every z was
// scaled ~0.993 — x exact, z off by up to 5.1 m at the bounds, growing
// with |z|. The zebra sat 2.6 m off the Service Road centreline and the
// turnstiles 3.6 m off their footways, while the per-batch pins above
// encoded the wrong numbers. Project the raw nodes with the repo
// projection (tools/config.mjs) and hold every id-bearing authored
// constant to its node, so a hand-projected batch cannot drift again.
{
  const raw = JSON.parse(readFileSync(new URL('../data/ec/raw/osm.json', import.meta.url)));
  const cfg = JSON.parse(readFileSync(new URL('../data/ec/config.json', import.meta.url)));
  const R = 6378137, cosLat = Math.cos((cfg.origin.lat * Math.PI) / 180);
  const nodeAt = new Map(raw.elements.filter(e => e.type === 'node').map(e => [e.id, [
    ((e.lon - cfg.origin.lon) * Math.PI / 180) * R * cosLat,
    -((e.lat - cfg.origin.lat) * Math.PI / 180) * R,
  ]]));
  const onNode = (label, id, at) => {
    const n = nodeAt.get(id);
    near(`${label} on OSM node ${id} (m)`, n && at ? Math.hypot(at[0] - n[0], at[1] - n[1]) : 99, 0, 0.6);
  };
  for (const s of signalsMod.EC_SIGNALS ?? []) onNode('signal', s.id, s.node);
  const P = signalsMod.EC_PEDESTRIAN ?? {};
  for (const t of P.turnstiles ?? []) onNode('turnstile', t.id, t.at);
  onNode('fitness station', 13072783965, P.fitness);
  onNode('guidepost', 11944018004, P.guidepost);
  onNode('waste basket', 13072783974, signalsMod.EC_FURNITURE?.basket);
  onNode('cctv pole', 6548057248, P.cctv?.pole);
  onNode('zebra', P.zebra?.id, P.zebra?.at);
  const Rr = signalsMod.EC_ROADSIDE ?? {};
  onNode('memorial', Rr.memorial?.id, Rr.memorial?.at);
  onNode('sos phone node', Rr.sosPhone?.id, Rr.sosPhone?.node);
  onNode('maxspeed sign node', Rr.maxspeed?.id, Rr.maxspeed?.node);
  onNode('east gate', EAST_GATE.id, EAST_GATE.node);
  onNode('ad column', AD_COLUMN.id, AD_COLUMN.node);
  const hm = await import('../src/world/highmast.js').catch(() => ({}));
  for (const m of hm.HIGH_MASTS ?? []) onNode('high-mast', m.id, m.at);
  const pw = await import('../src/world/power.js').catch(() => ({}));
  for (const line of pw.POWER_LINES ?? [])
    for (const t of line.towers) onNode(`${line.kv}kV tower`, t.id, t.at);
  // The water tower is a way; hold it to its footprint centroid.
  const wt = raw.elements.find(e => e.type === 'way' && e.id === landmarksMod.EC_WATER_TOWER?.id);
  if (wt?.geometry) {
    const pts = wt.geometry.map(g => [
      ((g.lon - cfg.origin.lon) * Math.PI / 180) * R * cosLat,
      -((g.lat - cfg.origin.lat) * Math.PI / 180) * R,
    ]);
    const c = [pts.reduce((a, p) => a + p[0], 0) / pts.length,
      pts.reduce((a, p) => a + p[1], 0) / pts.length];
    const at = landmarksMod.EC_WATER_TOWER.at;
    near('water tower on footprint centroid (m)', Math.hypot(at[0] - c[0], at[1] - c[1]), 0, 0.6);
  }
  // Run 298 sweep of every remaining id-bearing authored batch, both
  // maps: EC compound gates (run 212), NICE tolls (203), traffic
  // calming (232) and the whole RR set (gates 222, barriers 224,
  // features 225, boundary 226, steps 235, OAT 236, pitches 246).
  // EC barriers/walls, playgrounds, fence, amphitheatre and pitch
  // centres measured exact in the sweep (worst 0.06 m) and stay
  // covered by their per-batch pins; node/endpoint batches join the
  // on-node guard here so no hand-projected batch drifts again.
  for (const g of gatesMod.GATES ?? []) onNode('compound gate', g[0], [g[1], g[2]]);
  const toll = await import('../src/world/toll.js').catch(() => ({}));
  for (const t of toll.NICE_TOLLS ?? []) onNode('nice toll', t.id, t.node);
  const calm = await import('../src/world/ec-calming.js').catch(() => ({}));
  for (const c of calm.EC_CALMING ?? []) onNode('calming', c[0], [c[2], c[3]]);
  const rawRR = JSON.parse(readFileSync(new URL('../data/rr/raw/osm.json', import.meta.url)));
  const cfgRR = JSON.parse(readFileSync(new URL('../data/rr/config.json', import.meta.url)));
  const cosRR = Math.cos((cfgRR.origin.lat * Math.PI) / 180);
  const projRR = (lat, lon) => [
    ((lon - cfgRR.origin.lon) * Math.PI / 180) * R * cosRR,
    -((lat - cfgRR.origin.lat) * Math.PI / 180) * R,
  ];
  const nodeRR = new Map(rawRR.elements.filter(e => e.type === 'node')
    .map(e => [e.id, projRR(e.lat, e.lon)]));
  const onNodeRR = (label, id, at) => {
    const n = nodeRR.get(id);
    near(`RR ${label} on OSM node ${id} (m)`, n && at ? Math.hypot(at[0] - n[0], at[1] - n[1]) : 99, 0, 0.6);
  };
  for (const g of gatesMod.RR_GATES ?? []) onNodeRR('gate', g[0], [g[1], g[2]]);
  const bnd = await import('../src/world/rr-boundary.js').catch(() => ({}));
  for (const t of bnd.RR_TOLLS ?? []) onNodeRR('toll', t.id, t.node);
  const feat = await import('../src/world/rr-features.js').catch(() => ({}));
  onNodeRR('pi r cube', 4243885680, feat.RR_PI_R_CUBE);
  onNodeRR('globe', 4243928006, feat.RR_GLOBE);
  for (const m of feat.RR_MURALS ?? []) onNodeRR('mural', m[0], [m[1], m[2]]);
  for (const g of feat.RR_GAZEBOS ?? []) onNodeRR('gazebo', g[0], [g[1], g[2]]);
  if (feat.RR_BENCH) onNodeRR('bench', feat.RR_BENCH[0], [feat.RR_BENCH[1], feat.RR_BENCH[2]]);
  if (feat.RR_TOILETS) onNodeRR('toilets', feat.RR_TOILETS[0], [feat.RR_TOILETS[1], feat.RR_TOILETS[2]]);
  // Steps endpoints are the way's own endpoints.
  const wayRR = new Map(rawRR.elements.filter(e => e.type === 'way').map(e => [e.id, e]));
  const steps = await import('../src/world/rr-steps.js').catch(() => ({}));
  for (const [id, a, b] of steps.RR_STEPS ?? []) {
    const g = wayRR.get(id)?.geometry ?? [];
    const ends = g.length ? [projRR(g[0].lat, g[0].lon), projRR(g[g.length - 1].lat, g[g.length - 1].lon)] : [];
    near(`RR steps ${id} foot on way end (m)`,
      ends.length ? Math.hypot(a[0] - ends[0][0], a[1] - ends[0][1]) : 99, 0, 0.6);
    near(`RR steps ${id} head on way end (m)`,
      ends.length ? Math.hypot(b[0] - ends[1][0], b[1] - ends[1][1]) : 99, 0, 0.6);
  }
}

console.log(`\naccuracy-test: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
