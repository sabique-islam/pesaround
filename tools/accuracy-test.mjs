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
for (const [name, nx, nz] of [
  ['Hero', -638, -260], ['International Business School', -555, -155],
  ['Jubilan Motors Audi Showroom', -779, -445], ['Volvo Service Center', -509, -102],
  ['Navneeth Motors BMW Showroom', -473, -55], ['Income Tax CPC', -707, -142],
  ['White Feather Wedding Hall', -394, 297], ['Maruti Suzuki', -492, 113],
  ['GHPS Beratena Agrahara', -929, -641],
]) {
  const place = world.places.find(p => p.name === name && p.rank === 2);
  const cx = place ? place.pts.reduce((a, q) => a + q[0], 0) / place.pts.length : 1e9;
  const cz = place ? place.pts.reduce((a, q) => a + q[1], 0) / place.pts.length : 1e9;
  near(`place ${name} centroid within 30m of OSM node`,
    place && Math.hypot(cx - nx, cz - nz) <= 30 ? 1 : 0, 1, 0);
  near(`building named ${name}`,
    world.buildings.some(b => b.name === name) ? 1 : 0, 1, 0);
}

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
    const cx = lot.pts.reduce((t, p) => t + p[0], 0) / lot.pts.length;
    const cz = lot.pts.reduce((t, p) => t + p[1], 0) / lot.pts.length;
    near('EC Metro Parking centroid to OSM node (m)', Math.hypot(cx + 105.6, cz - 563.2), 0, 12);
    const inPoly = (x, z) => { let s = false; const pts = lot.pts;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, zi] = pts[i], [xj, zj] = pts[j];
        if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) s = !s; } return s; };
    near('OSM parking node inside lot', inPoly(-105.6, 563.2) ? 1 : 0, 1, 0);
    near('trees standing in EC Metro Parking', world.trees.filter(t => inPoly(t[0], t[1])).length, 0, 0);
    const segd = (p, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
      let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2 : 0; t = Math.max(0, Math.min(1, t));
      return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t); };
    let worst = 1e9;
    for (const q of lot.pts) for (const r of world.roads) {
      if (/footway|steps/.test(r.kind)) continue;
      for (let i = 1; i < r.pts.length; i++) worst = Math.min(worst, segd(q, r.pts[i - 1], r.pts[i]) - r.w / 2);
    }
    near('EC Metro Parking corners clear of carriageway', worst > 0 ? 1 : 0, 1, 0);
  }
  near('EC Metro Parking place label', world.places.some(p => p.name === 'Electronic City Metro Parking') ? 1 : 0, 1, 0);
}

// EC station surroundings named places (run 186, deferred from run 184):
// OSM named nodes falling inside baked but unnamed buildings south/east of
// Electronic City station. Each must be a rank-2 place on that footprint
// and the building must carry the name (campus.json osm override).
for (const [name, nx, nz, bid] of [
  ['Kauvery Hospital', -149.7, 726.0, 'osm1422502693'],
  ['Suchi Sagar Electronic City', 50.0, 641.7, 'osm347415087'],
  ['RR bar', 25.4, 598.1, 'osm347413772'],
]) {
  const place = world.places.find(p => p.name === name && p.rank === 2);
  const cx = place ? place.pts.reduce((a, q) => a + q[0], 0) / place.pts.length : 1e9;
  const cz = place ? place.pts.reduce((a, q) => a + q[1], 0) / place.pts.length : 1e9;
  near(`place ${name} centroid within 30m of OSM node`,
    place && Math.hypot(cx - nx, cz - nz) <= 30 ? 1 : 0, 1, 0);
  const b = world.buildings.find(b => b.id === bid);
  near(`building ${bid} named ${name}`, b && b.name === name ? 1 : 0, 1, 0);
  const inPoly = (x, z, pts) => { let s = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, zi] = pts[i], [xj, zj] = pts[j];
      if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) s = !s; } return s; };
  near(`OSM node for ${name} inside its building`, b && inPoly(nx, nz, b.pts) ? 1 : 0, 1, 0);
}

// EC entry corridor (run 187, Ivy: entry/pavements/boundaries/roads near
// academic block + cricket wrong). OSM gate pair + Esri z19 transects:
// entry centre v-5.4, exit v+3.4 in gate frame, median v-2.15..+0.15;
// campus drives have pavements both sides; south academic road centre
// z~52 at x0; south/west boundary is hedge, not 2.4 m wall.
near('entry arrow on entry carriageway centre', ENTRANCE.arrowEntryV, ENTRANCE.entryV, 0.6);
near('exit arrow on exit carriageway centre', ENTRANCE.arrowExitV, ENTRANCE.exitV, 0.6);
near('zebra spans both carriageways', ENTRANCE.zebraHalf * 2, 13.2, 1.5);
near('speed breaker spans both carriageways', ENTRANCE.breakerW, 13.2, 1.5);
near('cabin in median, not on exit carriageway', Math.abs(ENTRANCE.cabinV - ENTRANCE.medianV) < 0.6 ? 1 : 0, 1, 0);
near('median kerb strip built', ENTRANCE.medianStrip ? 1 : 0, 1, 0);
near('no dashes painted on median grass', ENTRANCE.medianDashes ? 0 : 1, 1, 0);
near('no invented visitor bays on verge', ENTRANCE.visitorBays ? 0 : 1, 1, 0);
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
for (const [name, nx, nz, bid] of [
  ['Reliance Digital', -847.0, -348.1, 'osm122376171'],
  ['Trelleborg', -889.0, -616.5, 'osm1240101164'],
  ['Act Secondary HPS , Beratena Agrahara', -684.3, -514.8, 'osm1349913886'],
  ['Purva Gainz', -770.6, -524.6, 'osm1240101167'],
]) {
  const place = world.places.find(p => p.name === name && p.rank === 2);
  const cx = place ? place.pts.reduce((a, q) => a + q[0], 0) / place.pts.length : 1e9;
  const cz = place ? place.pts.reduce((a, q) => a + q[1], 0) / place.pts.length : 1e9;
  near(`place ${name} centroid within 35m of OSM point`,
    place && Math.hypot(cx - nx, cz - nz) <= 35 ? 1 : 0, 1, 0);
  const b = world.buildings.find(b => b.id === bid);
  near(`building ${bid} named ${name}`, b && b.name === name ? 1 : 0, 1, 0);
  const inPoly = (x, z, pts) => { let s = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, zi] = pts[i], [xj, zj] = pts[j];
      if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) s = !s; } return s; };
  near(`OSM point for ${name} inside its building`, b && inPoly(nx, nz, b.pts) ? 1 : 0, 1, 0);
}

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
  const segDist = (a, b, c, d) => {
    const pt = (p, q, r) => {
      const dx = r[0] - q[0], dz = r[1] - q[1], L = dx * dx + dz * dz;
      const t = L ? Math.max(0, Math.min(1, ((p[0] - q[0]) * dx + (p[1] - q[1]) * dz) / L)) : 0;
      return Math.hypot(p[0] - (q[0] + t * dx), p[1] - (q[1] + t * dz));
    };
    return Math.min(pt(a, c, d), pt(b, c, d), pt(c, a, b), pt(d, a, b));
  };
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
  const inWing = (x, z) => { let s = false;
    for (let i = 0, j = wing.pts.length - 1; i < wing.pts.length; j = i++) {
      const [xi, zi] = wing.pts[i], [xj, zj] = wing.pts[j];
      if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) s = !s; } return s; };
  let through = 0;
  for (const r of world.roads) for (let i = 1; i < r.pts.length; i++)
    for (const t of [0.25, 0.5, 0.75]) {
      const x = r.pts[i - 1][0] + t * (r.pts[i][0] - r.pts[i - 1][0]);
      const z = r.pts[i - 1][1] + t * (r.pts[i][1] - r.pts[i - 1][1]);
      if (inWing(x, z)) through++;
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
for (const [name, nx, nz, bid] of [
  ['MedPlus', 591.6, 549.9, 'osm347217719'],
  ['Union Bank of India', 625.9, 165.2, 'osm346818399'],
  ['Sharada Shri Public School', -19.4, 573.6, 'osm351306766'],
  ['Indira Canteen', 42.4, -186.4, 'osm1265721091'],
  ['Shri Vidhyanagara BMTC Bus station', 553, 68, 'osm1217326882'],
]) {
  const place = rr.places.find(p => p.name === name && p.rank === 2);
  const cx = place ? place.pts.reduce((a, q) => a + q[0], 0) / place.pts.length : 1e9;
  const cz = place ? place.pts.reduce((a, q) => a + q[1], 0) / place.pts.length : 1e9;
  near(`RR place ${name} centroid within 35m of OSM point`,
    place && Math.hypot(cx - nx, cz - nz) <= 35 ? 1 : 0, 1, 0);
  const b = rr.buildings.find(b => b.id === bid);
  near(`RR building ${bid} named ${name}`, b && b.name === name ? 1 : 0, 1, 0);
  const inPoly = (x, z, pts) => { let s = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, zi] = pts[i], [xj, zj] = pts[j];
      if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) s = !s; } return s; };
  near(`OSM point for ${name} inside its RR building`, b && inPoly(nx, nz, b.pts) ? 1 : 0, 1, 0);
}

console.log(`\naccuracy-test: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
