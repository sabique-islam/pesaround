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

console.log(`\naccuracy-test: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
