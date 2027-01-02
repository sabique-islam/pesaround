import * as THREE from 'three';
import { asset } from '../url.js';
import { waterMaterial } from './water.js';
import { Batch } from './buildings.js';
import { boxPts, circlePts } from '../physics/collide.js';
import { basketballLines } from './ground.js';
import { detailMaterial } from '../surface.js';
import { ENV } from '../env.js';
import { pushOffRoad, roadClearance } from './placement.js';
import { FOB_PATH, FOB_STAIRS, EC_EAST_FOB, LINK_FOB } from './fob.js';
import { EC_SIGNALS, EC_FURNITURE, EC_PEDESTRIAN, EC_ROADSIDE } from './signals.js';
import { NICE_TOLLS } from './toll.js';
import { HIGH_MASTS, HIGH_MAST_HEIGHT } from './highmast.js';
import { EC_WATER_TOWER, EC_PLAYGROUNDS, EC_FENCE } from './landmarks.js';
import { POWER_LINES } from './power.js';
import { AMPHITHEATRE } from './amphitheatre.js';
import { EAST_GATE, AD_COLUMN, GATES, RR_GATES } from './gates.js';
import { RR_GUARD_RAILS, RR_JERSEY } from './rr-barriers.js';
import { EC_GUARD_RAILS, EC_JERSEY } from './ec-barriers.js';
import { EC_CALMING } from './ec-calming.js';
import { EC_WALLS, EC_RETAINING } from './ec-walls.js';
import { EC_PITCHES } from './ec-pitches.js';
import { RR_PITCHES } from './rr-pitches.js';
import { RR_FOUNTAINS, RR_PI_R_CUBE, RR_GLOBE, RR_MURALS, RR_GAZEBOS, RR_SHELTER, RR_BENCH, RR_TOILETS } from './rr-features.js';
import { RR_WALL, RR_CHAIN_LINK, RR_TOLLS } from './rr-boundary.js';
import { RR_STEPS } from './rr-steps.js';
import { RR_OAT } from './rr-oat.js';
import { ENTRANCE } from './entrance.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { insideAny, toPiece } from './outline.js';
import { deckLampHeads } from './decks.js';
import { destSigns } from './dest-signs.js';

let PHYS = null; // collision collector for the current build

// Campus props from the bake: boxes / prisms / cylinders (theatre, stage, pool coping, compound wall, gates, masts,
// sightscreens, hoops, rooftop tanks), benches, the pool, street lights (glowing at night) and signboards.

const C = h => new THREE.Color(h);
function box(batch, x, y, z, w, h, d, col, rot = 0) {
  prism(batch, boxPts(x, z, w, d, rot), y, y + h, C(col));
}
function prism(batch, pts, y0, y1, color) {
  color = color.isColor ? color : C(color);
  PHYS?.push([pts, y0, y1]);
  // Orient counter-clockwise (positive shoelace) so side normals point out.
  let a = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  if (a < 0) pts = [...pts].reverse();
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length], dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz); if (L < 1e-3) continue;
    batch.quad([p[0], y0, p[1]], [p[0], y1, p[1]], [q[0], y1, q[1]], [q[0], y0, q[1]], [dz / L, 0, -dx / L], color.clone().multiplyScalar(0.92));
  }
  const tris = THREE.ShapeUtils.triangulateShape(pts.map(([x, z]) => new THREE.Vector2(x, z)), []);
  for (const [i, j, k] of tris) {
    let A = pts[i], B = pts[j], Cc = pts[k];
    const ny = (B[1] - A[1]) * (Cc[0] - A[0]) - (B[0] - A[0]) * (Cc[1] - A[1]);
    if (ny < 0) [B, Cc] = [Cc, B];
    batch.tri([A[0], y1, A[1]], [B[0], y1, B[1]], [Cc[0], y1, Cc[1]], [0, 1, 0], color);
  }
}
function cyl(batch, x, y, z, r, h, col, seg = 8) {
  prism(batch, circlePts(x, z, r, seg), y, y + h, C(col));
}
function bench(batch, x, y, z, rot) {
  const c = Math.cos(rot), s = Math.sin(rot), at = (u, v) => [x + u * c + v * s, z - u * s + v * c];
  for (const u of [-0.75, 0.75]) { const [px, pz] = at(u, 0); box(batch, px, y, pz, 0.08, 0.44, 0.5, '#5e6266', rot); }
  for (const v of [-0.18, 0, 0.18]) { const [px, pz] = at(0, v); box(batch, px, y + 0.44, pz, 1.8, 0.05, 0.12, '#9a6b45', rot); }
  for (const h of [0.62, 0.78]) { const [px, pz] = at(0, -0.26); box(batch, px, y + h, pz, 1.8, 0.1, 0.04, '#9a6b45', rot); }
}

function courtDecal(C, heightAt) {
  const W = C.w + 2, L = C.len + 2, k = 40;
  const cv = document.createElement('canvas'); cv.width = W * k; cv.height = L * k;
  basketballLines(cv.getContext('2d'), { ...C, c: [0, 0], rot: 0 }, ([x, z]) => [cv.width / 2 + x * k, cv.height / 2 + z * k], k);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 16;
  const geo = new THREE.PlaneGeometry(W, L, 10, 20).rotateX(-Math.PI / 2).rotateY(C.rot).translate(C.c[0], 0, C.c[1]);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)) + 0.04);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  m.receiveShadow = true; m.renderOrder = 1;
  return m;
}

export function buildProps(world, material, heightAt, phys) {
  PHYS = phys ?? null;
  const F = world.features; const g = new THREE.Group(); g.name = 'props';
  if (!F) return g;
  const batch = new Batch(), benchBatch = new Batch(), benches = [], kits = {}, placements = [];
  const record = (kind, x, z, rot = 0, hw = 0.3, hd = 0.3, allow) => placements.push({ kind, x, z, rot, hw, hd, allow });
  // Every ground prop stands clear of the carriageway: hand-authored coordinates that
  // landed on a service road are nudged onto the verge, keeping facing and context.
  const clear = (kind, x, z, rot = 0, hw = 0.3, hd = 0.3, margin = 0.35) => {
    const [cx, cz] = pushOffRoad(world, x, z, rot, hw, hd, margin);
    record(kind, cx, cz, rot, hw, hd);
    return [cx, cz];
  };
  for (const p of F.prims) {
    if (p[0] === 'b') box(batch, p[1], p[2], p[3], p[4], p[5], p[6], p[8], p[7]);
    else if (p[0] === 'p') prism(batch, p[1], p[2], p[3], p[4]);
    else if (p[0] === 'c') cyl(batch, p[1], p[2], p[3], p[4], p[5], p[6], p[7]);
    else if (p[0] === 'bench') { const [bx, bz] = clear('bench-baked', p[1], p[3], p[4], 0.95, 0.35); const by = heightAt(bx, bz); bench(benchBatch, bx, by, bz, p[4]); benches.push([bx, by, bz, p[4]]); }
    else if (p[0] === 'kit') ((kits[p[1]] ??= {})[p[2]] ??= []).push(p.slice(3));
  }
  const extra = campusFurniture(world, batch, benchBatch, benches, phys, heightAt, record, clear);
  const mesh = new THREE.Mesh(batch.geometry(), material); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh);
  // Simple benches stand in until the Blender bench (public/models/bench.glb) has loaded.
  const benchStandIn = new THREE.Mesh(benchBatch.geometry(), material); benchStandIn.castShadow = benchStandIn.receiveShadow = true; g.add(benchStandIn);
  // A green/blue twin waste bin beside every third bench (dry and wet waste, as on campus).
  const bins = benches.filter((_, i) => i % 3 === 1).map(([x, y, z, rot]) => { const [bx, bz] = clear('twin-bin', x + Math.cos(rot) * 1.4, z - Math.sin(rot) * 1.4, rot, 0.62, 0.3); return [bx, heightAt(bx, bz), bz, rot]; });
  for (const [x, y, z, rot] of bins) phys?.push([boxPts(x, z, 1.1, 0.5, rot), y, y + 0.95]);

  // Painted courts: a sharp decal draped on the terrain (the ground texture is far too coarse for 8 cm lines).
  for (const a of world.areas ?? []) if (a.kind === 'bball' && a.court) g.add(courtDecal(a.court, heightAt));

  // Pool water: the shared water shader, calmer and bluer than the lake.
  let poolMat = null;
  for (const w of F.water ?? []) {
    const shape = new THREE.Shape(w.pts.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geo = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, w.y, 0);
    poolMat ??= waterMaterial(material.userData.uniforms?.uNoise.value, { deep: '#123f5c', shallow: '#3f9fb8', rough: 0.25, scale: 2.4, amp: 0.25 });
    const water = new THREE.Mesh(geo, poolMat); g.add(water);
  }

  // Street lights: instanced poles + heads; heads and a soft ground pool of light glow at night.
  // Baked lamps cover campus roads; generate the same real spacing along outside
  // roads (Hosur Road, service roads, metro approaches, entrance) so night
  // routes are never pitch black. Alternating sides, verge offset, capped.
  // Motorway classes generate only where OSM tags lit=yes (run 252: the lit
  // NICE corridor stood pitch black); lit=no stays dark on every class.
  const L = [...(F.lamps ?? []), ...(extra.lamps ?? [])];
  // A pole must not stand inside a building or in water/on a court: generated
  // verge lamps landed inside houses all along RR's residential streets (132 of
  // 574 generated, plus baked poles inside GJB and Admission Enquiry), where the
  // pole was hidden, the head poked through the roof and the night halo/pool
  // light glowed inside the building. Bbox-prefiltered point-in-polygon.
  const lampBlocked = insideAny([...(world.buildings ?? []),
    ...(world.areas ?? []).filter(a => ['water', 'pool', 'court', 'bball', 'tennis', 'clay'].includes(a.kind))]);
  {
    let side = 1;
    for (const r of world.roads ?? []) {
      if (r.campus || r.lit === 'no' || r.tunnel) continue; // run 265: no verge poles inside an underpass
      if (!/^(trunk|tertiary|secondary|residential|primary)$/.test(r.kind)
        && !(/^(motorway|motorway_link|trunk_link)$/.test(r.kind) && r.lit === 'yes')) continue;
      let acc = 14;
      for (let i = 1; i < r.pts.length && L.length < 800; i++) {
        const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i];
        const seg = Math.hypot(bx - ax, bz - az); if (!seg) continue;
        while (acc < seg && L.length < 800) {
          const t = acc / seg, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
          const nx = (bz - az) / seg, nz = -(bx - ax) / seg;
          const px = x + nx * side * (r.w / 2 + 1.3), pz = z + nz * side * (r.w / 2 + 1.3);
          // Two roads meeting (or a baked lamp at the same verge) generated
          // twin poles 0.2 m apart; one lamp per spot.
          const rot = Math.atan2(-nx * side, -nz * side);
          const [qx, qz] = pushOffRoad(world, px, pz, rot, 0.14, 0.14, 1.4);
          if (!lampBlocked(px, pz) && !lampBlocked(qx, qz) && !L.some(e => Math.hypot(e[0] - px, e[2] - pz) < 3))
            L.push([px, heightAt(px, pz), pz, rot]);
          acc += 32; side = -side;
        }
        acc -= seg;
      }
    }
  }
  // Baked + extra lists can also carry the same verge twice (EC twin poles
  // 0.23 m apart at 120.9,-232.3); keep the first of any close pair.
  for (let i = L.length - 1; i > 0; i--)
    if (L.slice(0, i).some(e => Math.hypot(e[0] - L[i][0], e[2] - L[i][2]) < 3)) L.splice(i, 1);
  // Baked/extra lamps get the same building/water rejection at their cleared
  // position, and every pole's base height is re-read at the cleared x/z:
  // clear() moves EC lamps up to ~13 m but the baked y was kept, so 60 EC poles
  // floated/sank >0.25 m (worst 1.15 m in mid-air) and 13 RR poles >0.25 m.
  const lampFinal = [];
  for (const entry of L) {
    const [x, z] = pushOffRoad(world, entry[0], entry[2], entry[3], 0.14, 0.14, 1.4);
    if (lampBlocked(x, z)) continue;
    // Clearing can converge two distinct poles onto one spot (the two
    // trunk carriageways' median-side lamps after the run-188 width
    // rebake: 4 twin pairs NW of Beratena), so dedupe again at the
    // cleared position, not only before it.
    if (lampFinal.some(e => Math.hypot(e[0] - x, e[2] - z) < 2)) continue;
    record('lamp', x, z, entry[3], 0.14, 0.14);
    lampFinal.push([x, heightAt(x, z), z, entry[3]]);
  }
  L.length = 0; L.push(...lampFinal);
  const pole = new THREE.CylinderGeometry(0.07, 0.1, 8, 6).translate(0, 4, 0);
  const arm = new THREE.BoxGeometry(0.08, 0.08, 1.6).translate(0, 7.9, 0.75);
  const head = new THREE.BoxGeometry(0.34, 0.12, 0.7).translate(0, 7.82, 1.5);
  // Galvanised pole/arm: metal grain and sky glint (the Blender swap keeps this material, only tinting it).
  const poleMat = detailMaterial(new THREE.MeshLambertMaterial({ color: '#7c8086' }),
    { key: 'lamp-pole', mode: 'metal', grain: 0.08, scale: 0.7, bump: 0.3, env: 0.7 });
  const poles = new THREE.InstancedMesh(mergeTwo(pole, arm), poleMat, L.length);
  const headMat = new THREE.MeshBasicMaterial({ color: '#3a3a36' });
  const heads = new THREE.InstancedMesh(head, headMat, L.length);
  // Pale diffuser lens under the head: reads as the lamp's underside by day, the light source by night. It
  // sits a centimetre into the procedural head, so the Blender head swap can only bury it, never float it.
  const lensMat = new THREE.MeshBasicMaterial({ color: '#cfd4d2' });
  const lenses = new THREE.InstancedMesh(new THREE.BoxGeometry(0.26, 0.03, 0.55).translate(0, 7.755, 1.5), lensMat, L.length);
  const glowMat = new THREE.MeshBasicMaterial({ color: '#ffcf8a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, map: radialTexture() });
  // Lit deck lamp heads (run 254): decks.js draws the poles on lit=yes
  // decks; their halo/glow/pool light joins the ground lamps here, glow
  // pool on the deck surface instead of the terrain far below.
  const deckLamps = (world.decks ?? []).flatMap(d => deckLampHeads(world, d, heightAt));
  const glows = new THREE.InstancedMesh(new THREE.PlaneGeometry(14, 14).rotateX(-Math.PI / 2), glowMat, L.length + deckLamps.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  // Halos, pool lights and userData.lamps must use the cleared pole position,
  // not the baked entry: clear() moves every EC lamp (mean 2.15 m, max
  // 12.75 m), so halos floated metres away from their heads at night.
  const lampPts = [];
  L.forEach((entry, i) => {
    const [x, y, z, rot] = entry; // already cleared, filtered and grounded above
    lampPts.push([x, y, z, rot]);
    e.set(0, rot, 0); q.setFromEuler(e); m4.compose(p.set(x, y, z), q, one);
    phys?.push([circlePts(x, z, 0.1, 6), y - 0.2, y + 8]);
    poles.setMatrixAt(i, m4); heads.setMatrixAt(i, m4); lenses.setMatrixAt(i, m4);
    const gx = x + Math.sin(rot) * 1.5, gz = z + Math.cos(rot) * 1.5;
    glows.setMatrixAt(i, new THREE.Matrix4().makeTranslation(gx, heightAt(gx, gz) + 0.06, gz));
  });
  deckLamps.forEach((h, i) => {
    glows.setMatrixAt(L.length + i, new THREE.Matrix4().makeTranslation(h.x, h.deckY + 0.06, h.z));
  });
  for (const im of [poles, heads, lenses, glows]) im.computeBoundingSphere();
  poles.castShadow = true; g.add(poles, heads, lenses, glows);
  // Halo at each head + a small pool of real point lights that follow the
  // nearest lamps to the camera, so nearby surfaces actually light up.
  const haloGeo = new THREE.BufferGeometry();
  const haloPos = new Float32Array((L.length + deckLamps.length) * 3);
  lampPts.forEach((entry, i) => {
    haloPos[i * 3] = entry[0] + Math.sin(entry[3]) * 1.5;
    haloPos[i * 3 + 1] = entry[1] + 7.8;
    haloPos[i * 3 + 2] = entry[2] + Math.cos(entry[3]) * 1.5;
  });
  deckLamps.forEach((h, i) => {
    const j = L.length + i;
    haloPos[j * 3] = h.x; haloPos[j * 3 + 1] = h.y; haloPos[j * 3 + 2] = h.z;
  });
  haloGeo.setAttribute('position', new THREE.BufferAttribute(haloPos, 3));
  const haloMat = new THREE.PointsMaterial({ color: '#ffd9a0', size: 2.6, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, map: radialTexture(), sizeAttenuation: true });
  const halos = new THREE.Points(haloGeo, haloMat); halos.frustumCulled = false; g.add(halos);
  const poolLights = [];
  for (let i = 0; i < 6; i++) {
    const pl = new THREE.PointLight('#ffc98a', 0, 34, 1.6);
    g.add(pl); poolLights.push(pl);
  }
  g.userData.lamps = lampPts;
  g.userData.deckLamps = deckLamps;
  // Pooled point lights sit at lamp heads, ground and deck alike; 3D
  // distance so a deck lamp 14 m overhead never steals a ground pool
  // light (or the reverse) on x/z closeness alone.
  const poolPts = [
    ...lampPts.map(e => [e[0] + Math.sin(e[3]) * 1.5, e[1] + 7.6, e[2] + Math.cos(e[3]) * 1.5]),
    ...deckLamps.map(h => [h.x, h.y - 0.2, h.z]),
  ];
  let nightAmt = 0, poolT = 0;
  g.userData.updateNightLights = (camPos, dt) => {
    poolT -= dt;
    if (poolT > 0) return; poolT = 0.4;
    if (nightAmt < 0.25 || !camPos) { for (const pl of poolLights) pl.intensity = 0; return; }
    const near = poolPts
      .map(e => [(e[0] - camPos.x) ** 2 + (e[1] - camPos.y) ** 2 + (e[2] - camPos.z) ** 2, e])
      .sort((a, b) => a[0] - b[0]).slice(0, poolLights.length);
    poolLights.forEach((pl, i) => {
      const e = near[i]?.[1];
      if (!e) { pl.intensity = 0; return; }
      pl.position.set(e[0], e[1], e[2]);
      pl.intensity = 55 * nightAmt;
    });
  };
  // Fest string lights: one instanced bulb mesh + one line mesh for every catenary, glowing at night.
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#8a7a5c' });
  if (extra.bulbs.length) {
    const bulbs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.14, 0.09), bulbMat, extra.bulbs.length);
    extra.bulbs.forEach((b, i) => bulbs.setMatrixAt(i, new THREE.Matrix4().makeTranslation(b[0], b[1], b[2])));
    bulbs.computeBoundingSphere(); g.add(bulbs);
    const wireGeo = new THREE.BufferGeometry();
    wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(extra.wires, 3));
    g.add(new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: '#2e2a26', transparent: true, opacity: 0.75 })));
  }
  if (extra.flag) g.add(pesFlag(extra.flag));
  // Petrol forecourt light pools + canopy underside panels, lit at night.
  const forecourtGlowMat = new THREE.MeshBasicMaterial({ color: '#ffd9a0', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, map: radialTexture() });
  const canopyLightMat = new THREE.MeshBasicMaterial({ color: '#8a8d88' });
  for (const [x, y, z, w, d] of extra.glow ?? []) {
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), forecourtGlowMat);
    pool.position.set(x, y, z); pool.renderOrder = 2; g.add(pool);
    for (const dx of [-w / 4, w / 4]) for (const dz of [-d / 5, d / 5]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.06, 1.1), canopyLightMat);
      panel.position.set(x + dx, y + 5.28, z + dz); g.add(panel);
    }
  }
  g.userData.setNight = n => {
    nightAmt = n;
    headMat.color.setRGB(0.23 + n * 0.77, 0.23 + n * 0.62, 0.21 + n * 0.35);
    lensMat.color.setRGB(0.81 + n * 1.1, 0.83 + n * 0.65, 0.82 - n * 0.3);
    glowMat.opacity = Math.max(0, (n - 0.25) / 0.75) * 0.8;
    haloMat.opacity = Math.max(0, (n - 0.25) / 0.75) * 0.85;
    bulbMat.color.setRGB(0.54 + n * 0.9, 0.48 + n * 0.62, 0.36 + n * 0.18);
    forecourtGlowMat.opacity = Math.max(0, (n - 0.25) / 0.75) * 0.5;
    canopyLightMat.color.setRGB(0.54 + n * 0.9, 0.55 + n * 0.72, 0.53 + n * 0.3);
  };

  // Blender models (tools/blender/props.py): the lamp swaps its geometry in place under the same instances, the
  // bench replaces its stand-in, and the bins appear. If a model fails to load the simple versions stay.
  const at = list => list.map(([x, y, z, rot]) => { e.set(0, rot, 0); q.setFromEuler(e); return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, one); });
  loadModel('lamp').then(s => {
    const pick = n => s.getObjectByName(n)?.geometry;
    const pg = pick('pole'), hg = pick('head'); if (!pg || !hg) return;
    poles.geometry.dispose(); poles.geometry = pg; heads.geometry.dispose(); heads.geometry = hg;
    poles.material.color.copy(s.getObjectByName('pole').material.color);
    for (const im of [poles, heads]) im.computeBoundingSphere();
  }).catch(() => {});
  loadModel('bench').then(s => { g.add(instanced(s, at(benches))); g.remove(benchStandIn); benchStandIn.geometry.dispose(); }).catch(() => {});
  // Campus-specific Blender parts (tools/blender/ringroad.py and the like), one InstancedMesh per part and material.
  // Kit instances register like everything else: ground-level parts (cricket
  // nets) are pushed off carriageways and collide; overhead parts (facade fins,
  // bridge, gate, skylights) record an explicit overhead allow.
  for (const parts of Object.values(kits))
    for (const [part, list] of Object.entries(parts))
      list.forEach((inst, i) => {
        const [x, y, z, rot] = inst;
        if (y - heightAt(x, z) > 2.6) { record(`kit-${part}`, x, z, rot, 1, 1, 'overhead kit part'); return; }
        const [cx, cz] = clear(`kit-${part}`, x, z, rot, 1.2, 1.2);
        const cy = y + heightAt(cx, cz) - heightAt(x, z); // keep height above ground after the nudge
        list[i] = [cx, cy, cz, ...inst.slice(4)];
        phys?.push([boxPts(cx, cz, 2.4, 2.4, rot), cy, cy + 3]);
      });
  for (const [model, parts] of Object.entries(kits)) loadModel(model).then(s => {
    for (const [part, list] of Object.entries(parts)) {
      const o = s.getObjectByName(part); if (!o) continue;
      g.add(instanced(o, list.map(([x, y, z, rot, sx, sy, sz]) => { e.set(0, rot, 0); q.setFromEuler(e); return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz)); })));
    }
  }).catch(() => {});
  if (bins.length) loadModel('bins').then(s => g.add(instanced(s, at(bins)))).catch(() => {});

  // Signboards. Room-number plates are instanced digit planes (one shared texture per digit),
  // so hundreds of plates cost a handful of draw calls, not a canvas each.
  const plates = [];
  for (const raw of [...(F.signs ?? []), ...(world.interior?.signs ?? []), ...extra.signs]) {
    if (raw.plate) { plates.push(raw); continue; }
    let s = raw;
    if (!raw.wall && !raw.noFrame && !raw.letters) {
      const [sx, sz] = clear('signboard', raw.x, raw.z, raw.rot ?? 0, Math.min(2.2, (raw.w ?? 3) / 2), 0.16);
      s = { ...raw, x: sx, z: sz, ground: heightAt(sx, sz) };
    }
    g.add(signboard(s, phys));
  }
  if (plates.length) g.add(roomPlates(plates));
  // Destination direction gantries (run 262): OSM destination signing on the
  // NICE interchange — green/blue overhead boards naming where each ramp and
  // carriageway leads, posts clear of every carriageway by construction.
  for (const sign of destSigns(world)) g.add(destGantry(sign, heightAt, phys, record));
  g.userData.placements = placements;
  g.userData.benches = benches;
  PHYS = null;
  return g;
}
const MODELS = {};
function loadModel(name) {
  MODELS[name] ??= new GLTFLoader().loadAsync(asset(`models/${name}.glb`)).then(gl => { gl.scene.updateMatrixWorld(true); return gl.scene; });
  return MODELS[name];
}
/** One InstancedMesh per mesh in a loaded model, placed at each matrix; Lambert to match the rest of the campus. */
function instanced(scene, mats) {
  const g = new THREE.Group();
  scene.traverse(o => {
    if (!o.isMesh || !mats.length) return;
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
    const src = o.material, m = new THREE.MeshLambertMaterial({ color: src.color, transparent: src.transparent, opacity: src.opacity, depthWrite: !src.transparent, side: src.transparent ? THREE.DoubleSide : THREE.FrontSide });
    // Procedural grain and sky sheen over the kit colours; transparent parts (glass, leaves) stay cleaner.
    detailMaterial(m, src.transparent
      ? { key: 'glb-prop-clear', mode: 'generic', grain: 0.04, scale: 0.8, bump: 0.15, env: 0.8 }
      : { key: 'glb-prop', mode: 'generic', grain: 0.12, scale: 0.8, bump: 0.4, env: 0.45 });
    const im = new THREE.InstancedMesh(geo, m, mats.length);
    mats.forEach((M, i) => im.setMatrixAt(i, M));
    im.computeBoundingSphere(); im.castShadow = !src.transparent; im.receiveShadow = true; g.add(im);
  });
  return g;
}
function mergeTwo(a, b) {
  const A = a.toNonIndexed(), B = b.toNonIndexed(), g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal']) { const x = A.attributes[k].array, y = B.attributes[k].array, o = new Float32Array(x.length + y.length); o.set(x); o.set(y, x.length); g.setAttribute(k, new THREE.BufferAttribute(o, 3)); }
  return g;
}
let RADIAL;
function radialTexture() {
  if (RADIAL) return RADIAL;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  return (RADIAL = new THREE.CanvasTexture(c));
}
// Shared signboard hardware: painted-metal frame and posts with grain and a sky sheen. The printed face
// stays clean so the lettering reads at an angle.
const signFrameMat = detailMaterial(new THREE.MeshLambertMaterial({ color: '#3b3330' }),
  { key: 'sign-frame', mode: 'metal', grain: 0.1, scale: 0.6, bump: 0.3, env: 0.5 });
const signPostMat = detailMaterial(new THREE.MeshLambertMaterial({ color: '#4a4440' }),
  { key: 'sign-post', mode: 'metal', grain: 0.1, scale: 0.6, bump: 0.3, env: 0.45 });

// Real PES signage is bilingual: English over Kannada, with the compass-and-Earth emblem on the
// university boards. Keyed by board text so baked data and hand-placed signs both pick it up.
const KANNADA = {
  'PES UNIVERSITY': 'ಪಿಇಎಸ್ ವಿಶ್ವವಿದ್ಯಾಲಯ', 'PIXEL PARK': 'ಪಿಕ್ಸೆಲ್ ಪಾರ್ಕ್',
  'MRD BLOCK': 'ಎಂಆರ್‌ಡಿ ಬ್ಲಾಕ್', 'MRD STUDENT CENTER': 'ಎಂಆರ್‌ಡಿ ವಿದ್ಯಾರ್ಥಿ ಕೇಂದ್ರ',
  'PESU LIBRARY': 'ಗ್ರಂಥಾಲಯ', 'BOYS HOSTEL': 'ಬಾಲಕರ ಹಾಸ್ಟೆಲ್', 'VAKULA CANTEEN': 'ವಕುಳ ಕ್ಯಾಂಟೀನ್',
  'MINI CANTEEN': 'ಮಿನಿ ಕ್ಯಾಂಟೀನ್', 'CAMPUS ENTRANCE': 'ಕ್ಯಾಂಪಸ್ ಪ್ರವೇಶ', 'PARKING LOT': 'ಪಾರ್ಕಿಂಗ್',
  'SECURITY': 'ಭದ್ರತೆ', 'BUS STOP': 'ಬಸ್ ನಿಲ್ದಾಣ', 'PIXEL PARK FOOD COURT': 'ಫುಡ್ ಕೋರ್ಟ್',
  'PES FOOD COURT': 'ಫುಡ್ ಕೋರ್ಟ್', 'PES FOOD POINT': 'ಫುಡ್ ಪಾಯಿಂಟ್', 'KIMS HOSPITALS': 'ಕಿಮ್ಸ್ ಆಸ್ಪತ್ರೆ',
  'GOLDEN JUBILEE BLOCK': 'ಗೋಲ್ಡನ್ ಜುಬಿಲಿ ಬ್ಲಾಕ್', 'BE BLOCK': 'ಬಿಇ ಬ್ಲಾಕ್',
  'HINDUSTAN PETROLEUM': 'ಹಿಂದೂಸ್ತಾನ್ ಪೆಟ್ರೋಲಿಯಂ', 'INDIAN OIL': 'ಇಂಡಿಯನ್ ಆಯಿಲ್',
  'WASHROOM': 'ಶೌಚಾಲಯ', 'CANTEEN': 'ಕ್ಯಾಂಟೀನ್', 'MAIN BLOCK': 'ಮುಖ್ಯ ಬ್ಲಾಕ್',
  'BOOKSTORE': 'ಪುಸ್ತಕ ಮಳಿಗೆ', 'SEMINAR HALL 2': 'ಸೆಮಿನಾರ್ ಹಾಲ್ 2', 'CSE': 'ಸಿಎಸ್‌ಇ',
  'ECE': 'ಇಸಿಇ', 'S&H': 'ವಿಜ್ಞಾನ ಮತ್ತು ಮಾನವಿಕ',
};
/** The PES emblem, drawn small: dark-blue Earth disc, four long red and four short orange compass points. */
function drawEmblem(x, cx, cy, r) {
  x.save();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, long = i % 2 === 0, L = r * (long ? 1.55 : 1.15), w = r * 0.16;
    x.fillStyle = long ? '#c0392b' : '#e67e22';
    x.beginPath();
    x.moveTo(cx + Math.cos(a) * L, cy + Math.sin(a) * L);
    x.lineTo(cx + Math.cos(a + Math.PI / 2) * w, cy + Math.sin(a + Math.PI / 2) * w);
    x.lineTo(cx + Math.cos(a - Math.PI / 2) * w, cy + Math.sin(a - Math.PI / 2) * w);
    x.closePath(); x.fill();
  }
  x.fillStyle = '#1d3f7d'; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
  x.strokeStyle = 'rgba(255,255,255,0.85)'; x.lineWidth = r * 0.09;
  x.beginPath(); x.arc(cx, cy, r * 0.86, 0, Math.PI * 2); x.stroke();
  x.beginPath(); x.ellipse(cx, cy, r * 0.42, r * 0.86, 0, 0, Math.PI * 2); x.stroke();
  x.beginPath(); x.moveTo(cx - r * 0.86, cy); x.lineTo(cx + r * 0.86, cy); x.stroke();
  x.restore();
}

/** A board with the name in the campus type, on two posts (or flat on a wall). */
/** Instanced room-number plates: dark backing + one digit plane per character position. */
function roomPlates(plates) {
  const g = new THREE.Group();
  const digitTex = d => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const x = cv.getContext('2d');
    x.fillStyle = '#2b2b2e'; x.fillRect(0, 0, 128, 128);
    x.fillStyle = '#fff4e6'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = "800 84px 'JetBrains Mono', ui-monospace, monospace";
    x.fillText(d, 64, 68);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const byDigit = new Map();
  const e = new THREE.Euler(), q = new THREE.Quaternion(), M = new THREE.Matrix4();
  for (const p of plates) {
    const chars = String(p.text).padStart(3, '0').slice(-3);
    for (let i = 0; i < 3; i++) {
      const off = (i - 1) * 0.2;
      const x = p.x + Math.cos(p.rot) * off, z = p.z - Math.sin(p.rot) * off;
      e.set(0, p.rot, 0); q.setFromEuler(e);
      M.compose(new THREE.Vector3(x, p.y, z), q, new THREE.Vector3(1, 1, 1));
      if (!byDigit.has(chars[i])) byDigit.set(chars[i], []);
      byDigit.get(chars[i]).push(M.clone());
    }
  }
  const geo = new THREE.PlaneGeometry(0.19, 0.3);
  for (const [d, mats] of byDigit) {
    const im = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ map: digitTex(d) }), mats.length);
    mats.forEach((m, i) => im.setMatrixAt(i, m));
    im.computeBoundingSphere();
    g.add(im);
  }
  return g;
}
function signboard(s, phys) {
  const g = new THREE.Group();
  const cv = document.createElement('canvas'), W = s.small ? 512 : 1024, H = Math.round((W * s.h) / s.w);
  cv.width = W; cv.height = H; const x = cv.getContext('2d');
  // Letters mounted straight on a wall (MRD's lettering) have no board behind them.
  if (!s.letters) { x.fillStyle = s.bg ?? '#c4673f'; x.fillRect(0, 0, W, H); }
  x.fillStyle = s.letters ?? s.fg ?? '#fff4e6'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const fs = s.letters ? H * 0.9 : H * 0.34;
  x.font = `${s.letters ? 700 : 800} ${Math.round(fs)}px ${s.letters ? 'Arial, sans-serif' : "'JetBrains Mono', ui-monospace, monospace"}`;
  if (s.letters) {
    // Stretch the lettering to the board's width, like letters spaced out along a facade.
    const m = x.measureText(s.text).width; x.save(); x.translate(W / 2, H / 2); x.scale(W * 0.97 / m, 1); x.fillText(s.text, 0, 0); x.restore();
  } else {
    // Shrink long names to fit the board instead of spilling off both edges.
    const kn = s.kn ?? KANNADA[s.text];
    const emblem = s.text === 'PES UNIVERSITY';
    if (emblem) drawEmblem(x, H * 0.52, H * 0.5, H * 0.3);
    const cx = emblem ? W / 2 + H * 0.45 : W / 2, avail = emblem ? W * 0.92 - H * 0.9 : W * 0.92;
    const m = x.measureText(s.text).width;
    if (m > avail) x.font = `800 ${Math.round(fs * avail / m)}px 'JetBrains Mono', ui-monospace, monospace`;
    x.fillText(s.text, cx, H * (kn ? 0.3 : s.sub ? 0.4 : 0.5));
    if (s.sub) { x.globalAlpha = 0.85; x.font = `400 ${Math.round(H * (kn ? 0.12 : 0.14))}px 'JetBrains Mono', ui-monospace, monospace`; x.fillText(s.sub.split('').join(String.fromCharCode(8202)), cx, H * (kn ? 0.58 : 0.76)); x.globalAlpha = 1; }
    if (kn) {
      x.globalAlpha = 0.92;
      x.font = `600 ${Math.round(H * 0.17)}px 'Noto Sans Kannada', 'Nirmala UI', sans-serif`;
      const km = x.measureText(kn).width;
      if (km > avail) x.font = `600 ${Math.round(H * 0.17 * avail / km)}px 'Noto Sans Kannada', 'Nirmala UI', sans-serif`;
      x.fillText(kn, cx, H * (s.sub ? 0.82 : 0.68));
      x.globalAlpha = 1;
    }
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 16;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), new THREE.MeshLambertMaterial({ map: tex, transparent: !!s.letters, alphaTest: s.letters ? 0.4 : 0 }));
  face.position.z = 0.065; // 15 mm proud of the frame: no z-fighting at grazing angles
  g.add(face);
  // Freestanding boards read from both sides, never mirrored.
  if (!s.wall && !s.letters && s.double !== false) { const back = new THREE.Mesh(face.geometry, face.material); back.position.z = -0.065; back.rotation.y = Math.PI; g.add(back); }
  if (!s.letters && !s.noFrame) g.add(new THREE.Mesh(new THREE.BoxGeometry(s.w + 0.12, s.h + 0.12, 0.1), signFrameMat));
  if (!s.wall && !s.noFrame) for (const d of [-s.w * 0.35, s.w * 0.35]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, s.y + s.h / 2, 0.14), signPostMat); post.position.set(d, -(s.y + s.h / 2) / 2, -0.06); g.add(post); }
  g.position.set(s.x, (s.wall ? s.y : (s.ground ?? 0) + s.y + s.h / 2), s.z); g.rotation.y = s.rot;
  if (phys && !s.wall && !s.letters && !s.noFrame) {
    // Collision must match what is drawn: frame + posts exist only for framed
    // boards. noFrame boards (gate arch, fascia, helper signs) previously got
    // invisible solid posts to the ground — two ghost posts across the entrance
    // drive under the PES UNIVERSITY arch board.
    const cy = g.position.y, c = Math.cos(s.rot), sn = Math.sin(s.rot), at = (u, v) => [s.x + u * c + v * sn, s.z - u * sn + v * c];
    phys.push([boxPts(s.x, s.z, s.w + 0.12, 0.1, s.rot), cy - (s.h + 0.12) / 2, cy + (s.h + 0.12) / 2]);
    for (const d of [-s.w * 0.35, s.w * 0.35]) { const [px, pz] = at(d, -0.06); phys.push([boxPts(px, pz, 0.14, 0.14, s.rot), (s.ground ?? 0) - 0.1, cy]); }
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

/** An overhead destination gantry: two steel posts, a truss beam and the
 *  green/blue board, face turned back along the signed direction of travel
 *  so oncoming drivers read it. Collision matches the drawing: posts solid
 *  to the ground, board solid only above its clearance. */
function destGantry(sign, heightAt, phys, record) {
  const g = new THREE.Group();
  const ground = heightAt(sign.x, sign.z) + sign.baseY;
  const panelH = 0.55 + sign.lines.length * 0.8;
  const panelY = ground + sign.clearance + panelH / 2, topY = ground + sign.clearance + panelH;
  const rot = Math.atan2(-sign.dir[0], -sign.dir[1]);
  const steel = new THREE.MeshLambertMaterial({ color: '#6b7178' });
  const boardCol = sign.colour === 'blue' ? '#14499e' : '#0b6e3c';
  for (const [px, pz] of sign.posts) {
    const foot = heightAt(px, pz) + sign.baseY;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.35, topY - foot, 0.35), steel);
    post.position.set(px, (topY + foot) / 2, pz); g.add(post);
    phys?.push([boxPts(px, pz, 0.35, 0.35, rot), foot - 0.1, topY]);
    record('dest-sign-post', px, pz, rot, 0.18, 0.18);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(sign.span + 0.7, 0.4, 0.4), steel);
  beam.position.set(sign.x, topY + 0.2, sign.z); beam.rotation.y = rot; g.add(beam);
  const board = new THREE.Group();
  board.position.set(sign.x, panelY, sign.z); board.rotation.y = rot;
  board.add(new THREE.Mesh(new THREE.BoxGeometry(sign.span, panelH, 0.12),
    new THREE.MeshLambertMaterial({ color: boardCol })));
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = Math.round((1024 * panelH) / sign.span);
  const x = cv.getContext('2d');
  x.fillStyle = boardCol; x.fillRect(0, 0, cv.width, cv.height);
  x.strokeStyle = '#fff'; x.lineWidth = 6; x.strokeRect(14, 14, cv.width - 28, cv.height - 28);
  x.fillStyle = '#fff'; x.textBaseline = 'middle';
  const lineH = cv.height / sign.lines.length;
  x.font = `700 ${Math.round(lineH * 0.52)}px Arial, sans-serif`;
  sign.lines.forEach((line, i) => x.fillText(line, 48, lineH * (i + 0.5)));
  // Straight-on arrow at the right edge, like the real boards.
  const ax = cv.width - 70, ay = cv.height / 2, ah = Math.min(120, cv.height * 0.4);
  x.beginPath();
  x.moveTo(ax, ay - ah); x.lineTo(ax + 34, ay - ah + 44); x.lineTo(ax + 13, ay - ah + 44);
  x.lineTo(ax + 13, ay + ah); x.lineTo(ax - 13, ay + ah); x.lineTo(ax - 13, ay - ah + 44);
  x.lineTo(ax - 34, ay - ah + 44); x.closePath(); x.fill();
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 16;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(sign.span, panelH),
    new THREE.MeshLambertMaterial({ map: tex }));
  face.position.z = 0.075; board.add(face);
  g.add(board);
  phys?.push([boxPts(sign.x, sign.z, sign.span, 0.15, rot), ground + sign.clearance, topY]);
  record('dest-sign-board', sign.x, sign.z, rot, sign.span / 2, 0.1, 'overhead destination board');
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

// ---------- campus furniture, signage and landmark dressing (phase 2) ----------
// Everything merges into the props batch (no new draw calls) except the flag, the fest bulbs/wires and
// the signboards. Placements key off place names in the baked world, so each campus only gets its own;
// coordinates sit on the doors, plaza, pool and food spots those places describe. Solid bodies register
// collision prisms; small detail (papers, cups, lines, rope) is non-solid.
function campusFurniture(world, batch, benchBatch, benches, phys, heightAt, record = () => {}, clear = (k, x, z) => [x, z]) {
  const signs = [], bulbs = [], wires = [], glow = [], extraLamps = [];
  let flag = null;
  const has = name => (world.places ?? []).some(p => p.name === name);
  const place = name => (world.places ?? []).find(p => p.name === name);
  const solid = on => { PHYS = on ? phys : null; };
  const addBench = (x, z, rot) => { [x, z] = clear('bench', x, z, rot, 0.95, 0.35); const y = heightAt(x, z); bench(benchBatch, x, y, z, rot); benches.push([x, y, z, rot]); };
  // Frame and posts merge into the props batch; only the two printed faces are meshes per sign.
  const sign = (text, x, z, rot, w = 3.8, sub) => {
    [x, z] = clear('sign', x, z, rot, w / 2, 0.16);
    const h = w > 4.4 ? 1.15 : 1.0, ground = heightAt(x, z), f = frame(x, z, rot);
    f.box(0, 0, 0.55 + h / 2 - (h + 0.12) / 2, w + 0.12, h + 0.12, 0.1, '#3b3330');
    for (const u of [-w * 0.35, w * 0.35]) f.box(u, -0.06, 0, 0.14, 0.55 + h / 2, 0.14, '#4a4440');
    signs.push({ text, sub, x, z, rot, w, h, y: 0.55, ground, double: true, noFrame: true, small: w < 3 });
  };
  // Local frame: u across the front, v out of the front (front direction is (sin rot, cos rot)).
  const frame = (x, z, rot, y0) => {
    const c = Math.cos(rot), s = Math.sin(rot), y = y0 ?? heightAt(x, z);
    return { y, at: (u, v) => [x + u * c + v * s, z - u * s + v * c],
      box(u, v, dy, w, h, d, col, isSolid = false) { const [px, pz] = this.at(u, v); solid(isSolid); box(batch, px, y + dy, pz, w, h, d, col, rot); solid(true); } };
  };
  const bollard = (x, z) => { [x, z] = clear('bollard', x, z, 0, 0.12, 0.12); const y = heightAt(x, z); solid(true); cyl(batch, x, y, z, 0.09, 0.78, '#3c4043', 8); solid(false); cyl(batch, x, y + 0.52, z, 0.098, 0.14, '#e8c33a', 8); solid(true); };
  const twinBin = (x, z, rot) => { [x, z] = clear('twinBin', x, z, rot, 0.65, 0.3); const f = frame(x, z, rot);
    f.box(-0.32, 0, 0, 0.58, 0.92, 0.5, '#2f6b3a', true); f.box(0.32, 0, 0, 0.58, 0.92, 0.5, '#2b5f8a', true);
    f.box(-0.32, 0, 0.92, 0.62, 0.07, 0.54, '#24512c'); f.box(0.32, 0, 0.92, 0.62, 0.07, 0.54, '#1f4768');
    f.box(-0.32, 0.27, 0.62, 0.4, 0.22, 0.03, '#e8e4d8'); f.box(0.32, 0.27, 0.62, 0.4, 0.22, 0.03, '#e8e4d8'); };
  const notice = (x, z, rot) => { [x, z] = clear('notice', x, z, rot, 0.95, 0.16); const f = frame(x, z, rot);
    f.box(-0.75, 0, 0, 0.07, 2.1, 0.07, '#4a4440', true); f.box(0.75, 0, 0, 0.07, 2.1, 0.07, '#4a4440', true);
    f.box(0, 0, 0.95, 1.7, 1.15, 0.06, '#6b4a2a', true); f.box(0, 0.045, 1.02, 1.54, 1.0, 0.02, '#e7dfc9');
    const papers = ['#f3f0e8', '#d8e6f3', '#f6e3c8', '#e3f0dc', '#f3f0e8', '#f0d8d8'];
    papers.forEach((col, i) => f.box(-0.52 + (i % 3) * 0.52, 0.065, 1.62 - Math.floor(i / 3) * 0.48, 0.36, 0.4, 0.012, col));
    f.box(0, 0.1, 2.14, 1.84, 0.06, 0.3, '#c4673f'); };
  const cycleStand = (x, z, rot) => { [x, z] = clear('cycleStand', x, z, rot, 1.85, 0.5); const f = frame(x, z, rot);
    for (let i = 0; i < 5; i++) { const u = -1.6 + i * 0.8;
      f.box(u, -0.35, 0, 0.05, 0.75, 0.05, '#7c8086'); f.box(u, 0.35, 0, 0.05, 0.75, 0.05, '#7c8086'); f.box(u, 0, 0.72, 0.05, 0.05, 0.75, '#7c8086'); }
    f.box(0, 0, 0, 3.6, 0.06, 0.9, '#9a948a', true); };
  // Outdoor cafe set: table with four red canteen chairs, for terraces where
  // chair clusters otherwise sat with no table.
  const cafeSet = (x, z, rot) => { [x, z] = clear('cafeSet', x, z, rot, 1.15, 1.15); const f = frame(x, z, rot);
    f.box(0, 0, 0.72, 1.05, 0.05, 1.05, '#e8e1d2', true);
    f.box(0, 0, 0, 0.09, 0.72, 0.09, '#6d7378', true);
    f.box(0, 0, 0, 0.6, 0.04, 0.6, '#6d7378');
    f.box(-0.22, 0.18, 0.77, 0.34, 0.025, 0.26, '#2b5f8a'); f.box(0.26, -0.2, 0.77, 0.08, 0.13, 0.08, '#d8521e');
    for (const [u, v, ry] of [[0, -0.82, 0], [0, 0.82, Math.PI], [-0.82, 0, Math.PI / 2], [0.82, 0, -Math.PI / 2]]) {
      const [px, pz] = f.at(u, v), cf = frame(px, pz, rot + ry);
      cf.box(0, 0, 0.44, 0.42, 0.05, 0.42, '#b23a2e', true);
      cf.box(0, -0.2, 0.5, 0.42, 0.46, 0.05, '#a83428');
      for (const [lu, lv] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) cf.box(lu, lv, 0, 0.05, 0.44, 0.05, '#8e2c22');
    } };
  const vending = (x, z, rot, col = '#b3312c') => { [x, z] = clear('vending', x, z, rot, 0.62, 0.45); const f = frame(x, z, rot);
    f.box(0, 0, 0, 1.15, 1.92, 0.78, col, true);
    f.box(-0.14, 0.4, 0.42, 0.78, 1.28, 0.03, '#1d262e');
    const drinks = ['#d8521e', '#2b7a4a', '#e8c33a', '#2b5f8a', '#c23a6e', '#e8e4d8'];
    for (let r = 0; r < 4; r++) { f.box(-0.14, 0.42, 0.52 + r * 0.32, 0.72, 0.025, 0.02, '#cfd2d0');
      for (let k = 0; k < 6; k++) f.box(-0.43 + k * 0.115, 0.42, 0.56 + r * 0.32, 0.075, 0.2, 0.02, drinks[(r * 2 + k) % drinks.length]); }
    f.box(0.42, 0.4, 1.25, 0.2, 0.42, 0.03, '#26282a'); f.box(0.42, 0.42, 1.45, 0.13, 0.1, 0.02, '#7fd4c9');
    f.box(-0.14, 0.4, 0.08, 0.78, 0.26, 0.03, '#26282a'); f.box(0, 0.4, 1.78, 1.0, 0.12, 0.02, '#f4f2ee'); };
  const coffeeKiosk = (x, z, rot) => { [x, z] = clear('coffeeKiosk', x, z, rot, 1.6, 1.45); const f = frame(x, z, rot);
    f.box(0, 0.35, 0, 2.7, 1.04, 0.8, '#8a5a36', true); f.box(0, 0.35, 1.04, 2.85, 0.06, 0.95, '#e9e2d4');
    f.box(0, -0.55, 0, 2.7, 0.9, 0.45, '#6b4a2a', true);
    for (const u of [-1.3, 1.3]) { f.box(u, 0.72, 0, 0.07, 2.55, 0.07, '#4a4440', true); f.box(u, -0.72, 0, 0.07, 2.55, 0.07, '#4a4440', true); }
    f.box(0, 0, 2.55, 3.1, 0.09, 1.9, '#c4673f'); f.box(0, 0.92, 2.28, 3.1, 0.3, 0.05, '#3b3330');
    f.box(-0.75, -0.1, 1.1, 0.85, 0.52, 0.55, '#3a3d40'); f.box(-0.75, 0.2, 1.32, 0.5, 0.16, 0.04, '#c9cdd0');
    f.box(0.55, -0.72, 1.55, 1.15, 0.75, 0.04, '#26282a'); f.box(0.55, -0.69, 1.66, 1.0, 0.12, 0.02, '#e8c33a');
    for (let k = 0; k < 3; k++) f.box(0.55, -0.69, 1.78 + k * 0.16, 0.85 - k * 0.15, 0.05, 0.02, '#e8e4d8');
    solid(false); for (const u of [0.25, 0.5, 0.75]) { const [px, pz] = f.at(u, 0.45); cyl(batch, px, f.y + 1.1, pz, 0.045, 0.16, '#f4f2ee', 6); }
    for (const u of [-0.8, 0, 0.8]) { const [px, pz] = f.at(u, 1.25); cyl(batch, px, f.y, pz, 0.19, 0.62, '#c4673f', 8); } solid(true); };
  const atm = (x, z, rot) => { [x, z] = clear('atm', x, z, rot, 0.8, 0.6); const f = frame(x, z, rot);
    f.box(0, 0, 0, 1.5, 2.45, 1.05, '#d8d2c4', true);
    f.box(0, 0.54, 2.08, 1.5, 0.34, 0.04, '#1f4f8a'); f.box(0, 0.57, 2.2, 0.9, 0.12, 0.02, '#f4f2ee');
    f.box(-0.22, 0.54, 1.05, 0.62, 0.5, 0.04, '#1d262e'); f.box(-0.22, 0.57, 1.13, 0.5, 0.34, 0.02, '#7fd4c9');
    f.box(0.38, 0.54, 0.95, 0.3, 0.45, 0.04, '#3a3d40'); f.box(-0.22, 0.54, 0.72, 0.62, 0.09, 0.04, '#26282a');
    f.box(0, 0.75, 2.45, 1.7, 0.08, 0.7, '#c4673f'); };
  // Traffic signal: pole + three-aspect head facing (sin rot, cos rot).
  // Static aspect (signals.js); the lit lamp is bright, the others dark.
  const trafficSignal = ({ pole: [x, z], rot, lit }) => {
    [x, z] = clear('traffic-signal', x, z, rot, 0.2, 0.2);
    const f = frame(x, z, rot);
    solid(true); cyl(batch, x, f.y, z, 0.09, 3.9, '#3c4043', 8); solid(true);
    f.box(0, 0, 2.55, 0.42, 1.15, 0.3, '#22252a', true);
    const lamps = [['red', '#e0342a', 3.32], ['amber', '#e8a33a', 2.95], ['green', '#2ec95e', 2.58]];
    for (const [name, col, dy] of lamps)
      f.box(0, 0.17, dy, 0.24, 0.24, 0.05, name === lit ? col : '#2c2f33');
    f.box(0, 0.05, 3.74, 0.5, 0.06, 0.42, '#22252a'); // visor cap
  };
  // NICE Road toll booth (toll.js): cabin on the verge under the baked
  // canopy, window face to the lane, raised striped barrier arm and a
  // green lane lamp. The arm stays up — traffic does not stop to pay yet.
  const tollBooth = ({ cabin: [x, z], rot }) => {
    [x, z] = clear('toll-booth', x, z, rot, 1.7, 0.9);
    const f = frame(x, z, rot);
    f.box(0, 0, 0, 3.8, 0.18, 2.2, '#9a948a', true); // island plinth
    f.box(0, 0, 0.18, 3.2, 2.45, 1.6, '#e3ded2', true); // cabin
    f.box(0, 0.82, 1.35, 2.9, 0.95, 0.04, '#1d262e'); // lane-side window band
    f.box(0, -0.82, 1.35, 2.9, 0.95, 0.04, '#1d262e');
    f.box(0, 0, 2.63, 3.5, 0.12, 1.9, '#3f5a6b'); // cabin roof under the canopy
    f.box(1.35, 0.82, 0.55, 0.5, 0.7, 0.04, '#7fd4c9'); // payment window
    // Barrier unit at the cabin's downstream end, arm raised vertical.
    f.box(2.15, 0.55, 0.18, 0.45, 1.05, 0.45, '#c8ccd0', true);
    for (let i = 0; i < 4; i++) f.box(2.15, 0.55, 1.23 + i * 0.72, 0.09, 0.72, 0.09, i % 2 ? '#f4f2ee' : '#d63a2e');
    f.box(-1.85, 0.55, 2.2, 0.3, 0.3, 0.08, '#22252a'); // lane lamp housing
    f.box(-1.85, 0.6, 2.28, 0.18, 0.18, 0.04, '#2ec95e');
  };
  // Transmission tower (power.js, run 205): galvanised lattice, four
  // legs tapering to a waist, X-braced faces, three crossarm levels a
  // side for the double circuit, insulator drops at the arm tips.
  // Members are beams merged into the props batch; only leg footings
  // clear of the carriageway are solid (two OSM centres sit on a road
  // edge and their legs straddle the verge, as the real ones do).
  const beam = (a, b, t, col) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d) || 1;
    const u = Math.abs(d[1] / L) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let e1 = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
    const l1 = Math.hypot(...e1) || 1; e1 = e1.map(v => v / l1 * t / 2);
    let e2 = [d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0]];
    const l2 = Math.hypot(...e2) || 1; e2 = e2.map(v => v / l2 * t / 2);
    const corner = (p, s1, s2) => [p[0] + s1 * e1[0] + s2 * e2[0], p[1] + s1 * e1[1] + s2 * e2[1], p[2] + s1 * e1[2] + s2 * e2[2]];
    const A = [corner(a, 1, 1), corner(a, 1, -1), corner(a, -1, -1), corner(a, -1, 1)];
    const B = [corner(b, 1, 1), corner(b, 1, -1), corner(b, -1, -1), corner(b, -1, 1)];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const n = [0, 0, 0];
      const e = [B[i][0] - A[i][0], B[i][1] - A[i][1], B[i][2] - A[i][2]];
      const f = [A[j][0] - A[i][0], A[j][1] - A[i][1], A[j][2] - A[i][2]];
      n[0] = e[1] * f[2] - e[2] * f[1]; n[1] = e[2] * f[0] - e[0] * f[2]; n[2] = e[0] * f[1] - e[1] * f[0];
      const nl = Math.hypot(...n) || 1;
      batch.quad(A[i], B[i], B[j], A[j], n.map(v => v / nl), C(col));
    }
  };
  const powerLines = () => {
    const steel = '#6d7276', brace = '#585d60';
    for (const line of POWER_LINES) {
      const H = line.height, baseHalf = line.kv > 100 ? 4.4 : 3.4;
      const waistHalf = line.kv > 100 ? 1.5 : 1.2, topHalf = 0.9;
      const armLen = line.kv > 100 ? 6.4 : 4.8;
      const armLevels = [0.93, 0.83, 0.73].map(f => f * H);
      const levels = [0, 0.16, 0.32, 0.48, 0.62, 0.78, 0.9, 1].map(f => f * H);
      const halfAt = y => y <= 0.62 * H
        ? baseHalf + (waistHalf - baseHalf) * (y / (0.62 * H))
        : waistHalf + (topHalf - waistHalf) * ((y - 0.62 * H) / (0.38 * H));
      // Attachment points per support (exit towers reuse the end tower's
      // ground and arm axis; conductors clip at the bounds rectangle).
      const supports = [line.exits[0], ...line.towers.map(t => t.at), line.exits[1]];
      const attach = supports.map((at, si) => {
        const t = line.towers[Math.min(line.towers.length - 1, Math.max(0, si - 1))];
        const ground = heightAt(t.at[0], t.at[1]);
        const pts = [];
        for (const sgn of [-1, 1]) for (const ay of armLevels)
          pts.push([at[0] + sgn * armLen * t.arm[0], ground + ay - 1.7, at[1] + sgn * armLen * t.arm[1]]);
        pts.push([at[0], ground + H + 1.4, at[1]]); // earth wire peak
        return pts;
      });
      for (const t of line.towers) {
        const [cx, cz] = t.at, ground = heightAt(cx, cz);
        const u = t.arm, v = [-u[1], u[0]];
        record('power-tower', cx, cz, 0, 0.5, 0.5, 'OSM tower node; lattice legs straddle verge');
        const corner = (su, sv, y) => {
          const h = halfAt(y);
          return [cx + (su * u[0] + sv * v[0]) * h, ground + y, cz + (su * u[1] + sv * v[1]) * h];
        };
        const signs = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
        for (const [su, sv] of signs) {
          const foot = corner(su, sv, 0), fy = heightAt(foot[0], foot[2]);
          const solidLeg = roadClearance(world, foot[0], foot[2]).clearance > 0.35;
          solid(solidLeg); box(batch, foot[0], fy - 0.2, foot[2], 1.1, 0.7, 1.1, '#9a948a'); solid(true);
          foot[1] = fy + 0.4;
          let prev = foot;
          for (const y of levels.slice(1)) { const p = corner(su, sv, y); beam(prev, p, 0.24, steel); prev = p; }
        }
        for (let li = 0; li < levels.length; li++) {
          const ring = signs.map(([su, sv]) => corner(su, sv, levels[li]));
          for (let i = 0; i < 4; i++) beam(ring[i], ring[(i + 1) % 4], 0.13, brace);
          if (li + 1 < levels.length) {
            const up = signs.map(([su, sv]) => corner(su, sv, levels[li + 1]));
            for (let i = 0; i < 4; i++) {
              const j = (i + 1) % 4;
              beam(ring[i], up[j], 0.09, brace); beam(ring[j], up[i], 0.09, brace);
            }
          }
        }
        // Peak mast + crossarms with insulator drops at the tips.
        beam([cx, ground + H - 2, cz], [cx, ground + H + 1.4, cz], 0.18, steel);
        for (const ay of armLevels) for (const sgn of [-1, 1]) {
          const tip = [cx + sgn * armLen * u[0], ground + ay, cz + sgn * armLen * u[1]];
          beam([cx, ground + ay + 0.8, cz], tip, 0.16, steel);
          beam([cx, ground + ay - 0.8, cz], tip, 0.16, steel);
          beam([cx + sgn * armLen * 0.55 * u[0], ground + ay - 0.45, cz + sgn * armLen * 0.55 * u[1]],
               [cx + sgn * armLen * 0.55 * u[0], ground + ay + 0.45, cz + sgn * armLen * 0.55 * u[1]], 0.09, brace);
          solid(false); cyl(batch, tip[0], tip[1] - 1.7, tip[2], 0.09, 1.7, '#3a3d40', 6); solid(true);
        }
      }
      // Conductors: catenary sag ~span/45 between attachment points,
      // clipped to the baked bounds so nothing floats over the void.
      const [bx0, bz0, bx1, bz1] = world.bounds;
      for (let si = 0; si + 1 < supports.length; si++) {
        const span = Math.hypot(supports[si + 1][0] - supports[si][0], supports[si + 1][1] - supports[si][1]);
        const sag = Math.min(7, span / 45);
        for (let c = 0; c < attach[si].length; c++) {
          const A = attach[si][c], B = attach[si + 1][c];
          let t0 = 0, t1 = 1;
          for (const [p, d, lo, hi] of [[A[0], B[0] - A[0], bx0, bx1], [A[2], B[2] - A[2], bz0, bz1]]) {
            if (Math.abs(d) < 1e-6) continue;
            let ta = (lo - p) / d, tb = (hi - p) / d;
            if (ta > tb) [ta, tb] = [tb, ta];
            t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
          }
          if (t1 <= t0) continue;
          let prev = null;
          const steps = 28;
          for (let k = 0; k <= steps; k++) {
            const t = t0 + (t1 - t0) * k / steps;
            const p = [A[0] + (B[0] - A[0]) * t,
              A[1] + (B[1] - A[1]) * t - sag * 4 * t * (1 - t),
              A[2] + (B[2] - A[2]) * t];
            if (prev) wires.push(...prev, ...p);
            prev = p;
          }
        }
      }
    }
  };
  // VRR Nest Amphitheater (amphitheatre.js, OSM way 1558911793, run 208):
  // stepped seating tiers following the measured fan polygon, scaled
  // toward the stage apex and rising away from it. Radial edges (into
  // the apex) carry no row; segments landing inside a building footprint
  // (the polygon's south edge overlaps traced block tr-g22-4) are skipped.
  const amphitheatre = () => {
    const [sx, sz] = AMPHITHEATRE.stage;
    const inBuilding = insideAny(world.buildings);
    AMPHITHEATRE.tiers.forEach((tier, ti) => {
      const ring = AMPHITHEATRE.pts.map(([x, z]) => [sx + (x - sx) * tier.scale, sz + (z - sz) * tier.scale]);
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length];
        if (Math.hypot(a[0] - sx, a[1] - sz) < 0.01 || Math.hypot(b[0] - sx, b[1] - sz) < 0.01) continue;
        const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
        const segs = Math.max(1, Math.round(L / 1.8));
        for (let k = 0; k < segs; k++) {
          const t = (k + 0.5) / segs, cx = a[0] + dx * t, cz = a[1] + dz * t;
          if (inBuilding(cx, cz)) continue;
          const rot = Math.atan2(-dz, dx), gy = heightAt(cx, cz);
          solid(true);
          box(batch, cx, gy - 0.15, cz, L / segs + 0.06, tier.h + 0.15, 1.7,
            ti % 2 ? '#b3aa9c' : '#c0b8a8', rot);
          solid(true);
          record('amphitheatre-tier', cx, cz, rot, L / segs / 2, 0.85);
        }
      }
    });
    // Stage slab at the apex, facing the seating arc.
    const gy = heightAt(sx - 1.6, sz);
    solid(true); box(batch, sx - 1.6, gy - 0.1, sz, 3.2, 0.45, 4.4, '#8f897d'); solid(true);
    record('amphitheatre-stage', sx - 1.6, sz, 0, 1.6, 2.2);
  };
  // East private gate (gates.js, OSM node 11173367423, run 210): pillars
  // on both verges of the 5.5 m campus road at the boundary, leaves shut
  // across it — access=private, so no open shortcut to Doddanagamangala
  // Road. The leaves stand on the carriageway by design (recorded allow).
  const eastGate = () => {
    const { node: [gx, gz], rot } = EAST_GATE, f = frame(gx, gz, rot);
    for (const v of [-3.35, 3.35]) {
      const [px, pz] = clear('east-gate-pillar', ...f.at(0, v), rot, 0.4, 0.4);
      const pf = frame(px, pz, rot);
      pf.box(0, 0, 0, 0.8, 2.6, 0.8, '#c4673f', true);
      pf.box(0, 0, 2.6, 1.0, 0.22, 1.0, '#e4dccc');
    }
    for (const side of [-1, 1]) {
      f.box(0, side * 1.65, 0.15, 0.07, 1.7, 3.3, '#2e3438', true); // leaf frame
      for (let i = 0; i < 7; i++)
        f.box(0.06, side * (0.35 + i * 0.45), 0.25, 0.05, 1.5, 0.07, '#4a5258');
      f.box(0, side * 1.65, 1.78, 0.09, 0.12, 3.3, '#4a5258'); // top rail
    }
    record('east-gate-leaves', gx, gz, rot, 0.1, 3.3, 'private gate leaves shut across the campus road');
  };
  // Compound gates (gates.js GATES, run 212): every remaining OSM
  // barrier=gate node in bounds. Pillars on both verges; private leaves
  // shut across the road (solid, recorded allow), permissive leaves folded
  // open along the verge so the road stays passable.
  const compoundGate = ([, gx, gz, rot, roadW, open]) => {
    const f = frame(gx, gz, rot), pv = roadW / 2 + 0.6, leaf = pv - 0.05;
    for (const side of [-1, 1]) {
      const [px, pz] = clear('gate-pillar', ...f.at(0, side * pv), rot, 0.3, 0.3);
      const pf = frame(px, pz, rot);
      pf.box(0, 0, 0, 0.55, 2.2, 0.55, '#b8ab96', true);
      pf.box(0, 0, 2.2, 0.72, 0.18, 0.72, '#8f8271');
    }
    for (const side of [-1, 1]) {
      if (open) {
        // Leaf folded back along the verge, clear of the carriageway.
        f.box(leaf / 2, side * pv, 0.15, leaf, 1.6, 0.07, '#2e3438', true);
        for (let i = 0; i < Math.floor(leaf / 0.45); i++)
          f.box(0.3 + i * 0.45, side * pv + 0.06, 0.25, 0.07, 1.4, 0.05, '#4a5258');
      } else {
        f.box(0, side * (leaf / 2 + 0.05), 0.15, 0.07, 1.6, leaf, '#2e3438', true);
        for (let i = 0; i < Math.floor(leaf / 0.45); i++)
          f.box(0.06, side * (0.35 + i * 0.45), 0.25, 0.05, 1.4, 0.07, '#4a5258');
        f.box(0, side * (leaf / 2 + 0.05), 1.68, 0.09, 0.12, leaf, '#4a5258');
      }
    }
    if (!open) record('gate-leaves', gx, gz, rot, 0.1, pv,
      'private compound gate leaves shut across its road (OSM barrier=gate)');
  };
  // Advertising column (gates.js, OSM node 14183361816, run 210): poster
  // column inside the SW boundary near the main entrance.
  const adColumn = () => {
    const [x, z] = clear('advertising-column', ...AD_COLUMN.node, 0, 0.6, 0.6);
    const y = heightAt(x, z);
    solid(true); cyl(batch, x, y, z, 0.62, 0.35, '#8f897d', 12); solid(true);
    solid(true); cyl(batch, x, y + 0.35, z, 0.55, 2.6, '#d8d2c4', 12); solid(true);
    cyl(batch, x, y + 1.0, z, 0.57, 0.8, '#1f4f8a', 12); // poster band
    cyl(batch, x, y + 2.95, z, 0.68, 0.22, '#3b3330', 12); // cap
  };

  // EC pedestrian furniture (signals.js EC_PEDESTRIAN, run 214): turnstiles
  // on their park footways (cabinets solid, rotor arms not, so the footway
  // stays walkable), fitness station, guidepost, junction CCTV pole and
  // the Service Road zebra the junction shader does not reach.
  const ecPedestrian = () => {
    for (const t of EC_PEDESTRIAN.turnstiles) {
      const f = frame(t.at[0], t.at[1], t.rot);
      for (const u of [-0.62, 0.62]) f.box(u, 0, 0, 0.34, 1.0, 1.15, '#7c8288', true);
      f.box(0, 0, 0.92, 0.16, 0.16, 0.3, '#3c4043'); // rotor hub
      for (const dy of [0.35, 0.62, 0.88]) f.box(0, 0.28, dy, 0.05, 0.05, 0.62, '#c8ccd0');
      record('turnstile', t.at[0], t.at[1], t.rot, 0.8, 0.6,
        'foot-only turnstile standing on its OSM footway');
    }
    { const [x0, z0, rot] = EC_PEDESTRIAN.fitness;
      const [x, z] = clear('fitness-station', x0, z0, rot, 2.2, 1.4);
      const f = frame(x, z, rot);
      for (const u of [-1.9, -0.7]) f.box(u, -0.8, 0, 0.09, 2.35, 0.09, '#2b5f8a', true);
      f.box(-1.3, -0.8, 2.3, 1.35, 0.06, 0.06, '#c8ccd0'); // pull-up bar
      for (const v of [0.35, 0.95]) { // parallel bars
        for (const u of [0.3, 1.9]) f.box(u, v, 0, 0.07, 1.05, 0.07, '#2b5f8a', true);
        f.box(1.1, v, 1.05, 1.75, 0.05, 0.05, '#c8ccd0');
      }
      f.box(-1.3, 0.65, 0.28, 1.7, 0.08, 0.42, '#8a5a36', true); // sit-up bench
      for (const u of [-1.95, -0.65]) f.box(u, 0.65, 0, 0.08, 0.28, 0.36, '#5e6266', true);
    }
    { const [x0, z0, rot] = EC_PEDESTRIAN.guidepost;
      const [x, z] = clear('guidepost', x0, z0, rot, 0.15, 0.15);
      const f = frame(x, z, rot);
      f.box(0, 0, 0, 0.12, 2.6, 0.12, '#4a4440', true);
      f.box(0.45, 0, 2.15, 1.05, 0.24, 0.04, '#1f6b3a', true); // finger boards
      f.box(-0.4, 0, 1.85, 0.95, 0.24, 0.04, '#f4f2ee', true);
    }
    { const { pole: [x0, z0], rot } = EC_PEDESTRIAN.cctv;
      const [x, z] = clear('cctv-pole', x0, z0, rot, 0.15, 0.15);
      const y = heightAt(x, z), f = frame(x, z, rot);
      solid(true); cyl(batch, x, y, z, 0.09, 6.0, '#3c4043', 8); solid(true);
      solid(false); cyl(batch, x, y + 5.55, z, 0.19, 0.24, '#22252a', 10); solid(true); // dome
      f.box(0, 0.32, 5.95, 0.16, 0.16, 0.5, '#e8e8e8'); // fixed camera facing NE
      f.box(0, 0.6, 5.95, 0.1, 0.1, 0.06, '#1d262e');
    }
    { const { at: [x, z], rot, width } = EC_PEDESTRIAN.zebra;
      const f = frame(x, z, rot);
      for (let v = -width / 2 + 0.55; v <= width / 2 - 0.5; v += 1.1) {
        const [px, pz] = f.at(0, v);
        solid(false);
        box(batch, px, heightAt(px, pz) + 0.03, pz, 2.6, 0.02, 0.55, '#f4f2ee', rot);
        solid(true);
      }
    }
  };
  // Roadside leftovers (signals.js EC_ROADSIDE, run 218): memorial
  // stone in Doddathogur Park, SOS phone on the expressway deck verge
  // (recorded allow — it stands over the ground trunk, on the deck),
  // and the 50 km/h sign on the NICE link verge.
  const roadside = () => {
    { const { at: [x0, z0], rot } = EC_ROADSIDE.memorial;
      const [x, z] = clear('memorial-stone', x0, z0, rot, 0.55, 0.35);
      const f = frame(x, z, rot);
      f.box(0, 0, 0, 1.3, 0.25, 0.8, '#8a8578', true); // plinth
      f.box(0, 0, 0.25, 0.95, 1.15, 0.28, '#6e6a60', true); // stone slab
      f.box(0, 0.16, 0.62, 0.7, 0.55, 0.03, '#3a3d40'); // plaque
      f.box(0, 0, 1.4, 1.05, 0.09, 0.38, '#7d786c'); // cap
    }
    { const { at: [x, z], rot, y } = EC_ROADSIDE.sosPhone;
      record('sos-phone', x, z, rot, 0.3, 0.3,
        'SOS phone on the Elevated Expressway deck verge (OSM emergency=phone), over the ground trunk');
      const f = frame(x, z, rot, y);
      f.box(0, 0, 0, 0.12, 1.15, 0.12, '#5a6066', true); // post
      f.box(0, 0, 1.15, 0.55, 0.75, 0.32, '#d86a1e', true); // SOS cabinet
      f.box(0, 0.18, 1.42, 0.4, 0.34, 0.03, '#f4f2ee'); // face plate
      f.box(0, 0.2, 1.28, 0.16, 0.2, 0.03, '#22252a'); // handset recess
      f.box(0, 0, 1.92, 0.62, 0.07, 0.4, '#b3541a'); // hood
    }
    { const { at: [x0, z0], rot, limit } = EC_ROADSIDE.maxspeed;
      const [x, z] = clear('maxspeed-sign', x0, z0, rot, 0.35, 0.15);
      const f = frame(x, z, rot);
      solid(true); cyl(batch, x, f.y, z, 0.05, 2.6, '#7c8288', 8); solid(true);
      f.box(0, 0, 1.95, 0.78, 0.78, 0.05, '#c22e24', true); // red ring plate
      signs.push({ text: String(limit), x, z, rot, w: 0.62, h: 0.62, y: 2.03,
        ground: f.y, bg: '#f4f2ee', fg: '#1d262e', double: false, noFrame: true, small: true });
    }
  };
  // NICE Road high-mast lamps (highmast.js, run 216): tapered pole on a
  // concrete plinth, crown ring of floodlights at the standard 25 m.
  // Base solid; crown detail is not.
  const highMast = m => {
    const [x, z] = clear('high-mast', m.at[0], m.at[1], 0, 0.55, 0.55);
    const y = heightAt(x, z), H = HIGH_MAST_HEIGHT;
    solid(true); cyl(batch, x, y, z, 0.85, 0.5, '#9a948a', 10); solid(true);
    const segs = 5;
    for (let i = 0; i < segs; i++) {
      const r = 0.34 - i * 0.045;
      solid(i === 0); cyl(batch, x, y + 0.5 + (H - 0.5) * i / segs, z, r, (H - 0.5) / segs + 0.02, '#7c8288', 10); solid(true);
    }
    solid(false);
    cyl(batch, x, y + H - 0.35, z, 1.7, 0.18, '#5e6266', 16); // crown ring deck
    cyl(batch, x, y + H - 0.17, z, 0.3, 0.5, '#7c8288', 8); // crown hub
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2, px = x + Math.sin(a) * 1.45, pz = z + Math.cos(a) * 1.45;
      box(batch, px, y + H - 0.62, pz, 0.55, 0.28, 0.4, '#3c4043', a); // floodlight housing
      box(batch, px, y + H - 0.68, pz, 0.45, 0.06, 0.3, '#e8e4d8', a); // lens underside
    }
    solid(true);
  };
  // Landmark leftovers (landmarks.js, run 220): overhead water tower,
  // playground equipment inside the five measured polygons, and the
  // metal fence along the trunk verge.
  const waterTower = () => {
    const { at: [x0, z0], r, h } = EC_WATER_TOWER;
    const [x, z] = clear('water-tower', x0, z0, 0, r, r);
    const y = heightAt(x, z), tankY = y + h - 4.2;
    solid(true); cyl(batch, x, y, z, r - 0.6, 0.4, '#9a948a', 16); solid(true); // plinth
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2, px = x + Math.sin(a) * (r - 1.1), pz = z + Math.cos(a) * (r - 1.1);
      solid(true); cyl(batch, px, y, pz, 0.32, h - 4.2, '#a39d92', 8); solid(true); // columns
      const b = (i + 1) / 6 * Math.PI * 2;
      const mx = x + Math.sin((a + b) / 2) * (r - 1.1), mz = z + Math.cos((a + b) / 2) * (r - 1.1);
      solid(false); box(batch, mx, y + (h - 4.2) / 2, mz, 2.9, 0.28, 0.28, '#8f897e', (a + b) / 2); solid(true); // brace ring
    }
    solid(false);
    cyl(batch, x, tankY - 0.5, z, r - 0.7, 0.5, '#8f897e', 16); // ring beam
    cyl(batch, x, tankY, z, r, 3.4, '#b5afa2', 20); // tank, Ø7.5 m measured
    cyl(batch, x, tankY + 3.4, z, r + 0.15, 0.25, '#9a948a', 20); // rim
    cyl(batch, x, tankY + 3.65, z, r - 0.9, 0.55, '#a39d92', 16); // roof steps
    cyl(batch, x, tankY + 4.2, z, r - 2.0, 0.5, '#9a948a', 12);
    cyl(batch, x, tankY + 4.7, z, 0.5, 0.45, '#8f897e', 8); // vent
    box(batch, x + r - 1.1, y, z, 0.4, h - 4.2, 0.08, '#5e6266'); // ladder
    solid(true);
  };
  const playground = pg => {
    const [slide, swings, seesaw, roundabout, climber] = pg.kit.map(([u, v]) => {
      const c = Math.cos(pg.rot), s = Math.sin(pg.rot);
      return [pg.at[0] + u * c + v * s, pg.at[1] - u * s + v * c];
    });
    { const [x, z] = clear('pg-slide', slide[0], slide[1], pg.rot, 1.9, 0.6);
      const f = frame(x, z, pg.rot);
      f.box(-1.2, 0, 0, 0.9, 1.7, 0.9, '#c23a2e', true); // tower
      f.box(-1.2, 0, 1.7, 1.1, 0.12, 1.1, '#8a2a20');
      f.box(0.5, 0, 0.55, 2.6, 0.1, 0.55, '#e8c33a', true); // chute (stepped)
      f.box(-0.3, 0, 1.05, 1.0, 0.1, 0.55, '#e8c33a');
      for (let i = 0; i < 4; i++) f.box(-1.95, 0, 0.25 + i * 0.42, 0.5, 0.07, 0.6, '#5e6266', true); // steps
    }
    { const [x, z] = clear('pg-swings', swings[0], swings[1], pg.rot, 1.9, 0.7);
      const f = frame(x, z, pg.rot);
      for (const u of [-1.7, 1.7]) for (const v of [-0.55, 0.55])
        f.box(u, v, 0, 0.09, 2.3, 0.09, '#2b5f8a', true); // A-frame legs
      f.box(0, 0, 2.25, 3.7, 0.1, 0.1, '#2b5f8a'); // top bar
      for (const u of [-0.85, 0.85]) {
        f.box(u - 0.22, 0, 0.85, 0.04, 1.4, 0.04, '#3c4043'); // chains
        f.box(u + 0.22, 0, 0.85, 0.04, 1.4, 0.04, '#3c4043');
        f.box(u, 0, 0.78, 0.55, 0.07, 0.28, '#22252a', true); // seat
      }
    }
    { const [x, z] = clear('pg-seesaw', seesaw[0], seesaw[1], pg.rot, 1.6, 0.35);
      const f = frame(x, z, pg.rot);
      f.box(0, 0, 0, 0.35, 0.62, 0.35, '#5e6266', true); // fulcrum
      f.box(0, 0, 0.66, 3.1, 0.09, 0.3, '#2b7a4a', true); // plank
      for (const u of [-1.35, 1.35]) f.box(u, 0, 0.75, 0.45, 0.08, 0.34, '#1f5c36');
    }
    { const [x, z] = clear('pg-roundabout', roundabout[0], roundabout[1], 0, 1.15, 1.15);
      const y = heightAt(x, z);
      solid(true); cyl(batch, x, y, z, 0.16, 0.75, '#5e6266', 8); solid(true);
      solid(false); cyl(batch, x, y + 0.32, z, 1.1, 0.09, '#c4673f', 16); solid(true); // deck
      for (let i = 0; i < 4; i++) {
        const a = i / 4 * Math.PI * 2 + 0.4;
        solid(false); cyl(batch, x + Math.sin(a) * 0.85, y + 0.41, z + Math.cos(a) * 0.85, 0.035, 0.62, '#3c4043', 6); solid(true);
      }
    }
    { const [x, z] = clear('pg-climber', climber[0], climber[1], pg.rot, 1.3, 1.3);
      const f = frame(x, z, pg.rot);
      for (let i = 0; i < 3; i++) { // dome rings, shrinking with height
        const rr = 1.25 - i * 0.38, dy = 0.55 + i * 0.55;
        for (let j = 0; j < 8; j++) {
          const a = j / 8 * Math.PI * 2;
          f.box(Math.sin(a) * rr, Math.cos(a) * rr, dy, 0.85 - i * 0.22, 0.06, 0.06, '#7a3a8a', j === 0);
        }
      }
      for (let j = 0; j < 4; j++) {
        const a = j / 4 * Math.PI * 2 + 0.4;
        f.box(Math.sin(a) * 1.25, Math.cos(a) * 1.25, 0, 0.07, 1.7, 0.07, '#7a3a8a', true); // legs
      }
    }
  };
  const trunkFence = () => {
    const pts = EC_FENCE.pts;
    let prev = null;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 3));
      for (let k = i === 0 ? 0 : 1; k <= n; k++) {
        const t = k / n, px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
        const [x, z] = clear('fence-post', px, pz, 0, 0.12, 0.12);
        const y = heightAt(x, z);
        solid(true); cyl(batch, x, y, z, 0.055, 2.0, '#6e747a', 6); solid(true);
        if (prev) {
          const mx = (prev[0] + x) / 2, mz = (prev[1] + z) / 2;
          const segL = Math.hypot(x - prev[0], z - prev[1]);
          const rot = Math.atan2(-(z - prev[1]), x - prev[0]);
          record('fence-rail', mx, mz, rot, segL / 2, 0.06,
            'metal fence rail on the trunk verge between clear posts (OSM barrier=fence)');
          const my = (prev[2] + y) / 2;
          solid(false);
          box(batch, mx, my + 1.92, mz, segL, 0.07, 0.05, '#6e747a', rot); // top rail
          box(batch, mx, my + 1.0, mz, segL, 0.05, 0.04, '#7c8288', rot); // mid rail
          box(batch, mx, my + 0.12, mz, segL, 0.05, 0.04, '#7c8288', rot); // bottom rail
          solid(true);
          phys?.push([boxPts(mx, mz, segL, 0.12, rot), my, my + 2.0]); // mesh stops you
        }
        prev = [x, z, y];
      }
    }
  };
  // Road barriers (rr-barriers.js run 224, ec-barriers.js run 231):
  // guard rails and jersey barriers along their OSM polylines, subdivided
  // to ~6 m. A segment of a deck kind beside an elevated deck stands on
  // the deck (the NICE bridge jerseys), the rest on the terrain. One
  // collision prism per segment, so the expressway edge and the median
  // stop a car like the real thing.
  const roadBarriers = (rails, jersey, deckKinds) => {
    const deckY = (x, z) => {
      let y = -Infinity;
      for (const d of world.decks ?? [])
        for (let i = 1; i < d.pts.length; i++)
          if (toPiece(x, z, d.pts[i - 1], d.pts[i]) < d.w / 2 + 2.5) y = Math.max(y, d.y);
      return y;
    };
    const baseAt = (x, z, kind) => deckKinds.includes(kind) ? Math.max(heightAt(x, z), deckY(x, z)) : heightAt(x, z);
    const run = (rows, kind, build) => {
      for (const [, pts] of rows) {
        for (let i = 1; i < pts.length; i++) {
          const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
          const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 6));
          for (let k = 0; k < n; k++) {
            const x0 = ax + (bx - ax) * k / n, z0 = az + (bz - az) * k / n;
            const x1 = ax + (bx - ax) * (k + 1) / n, z1 = az + (bz - az) * (k + 1) / n;
            const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, segL = L / n;
            const rot = Math.atan2(-(z1 - z0), x1 - x0);
            let y0 = baseAt(x0, z0, kind), y1 = baseAt(x1, z1, kind);
            // A deck segment whose far end steps off the deck edge would
            // otherwise rise the whole deck height as a wall from the
            // ground (run 231 audit: prism y -0.9..15.8 over the link
            // below). The barrier is on the deck for its whole length.
            if (deckKinds.includes(kind) && Math.abs(y1 - y0) > 3) y0 = y1 = Math.max(y0, y1);
            const yb = Math.min(y0, y1) - 0.15, rise = Math.abs(y1 - y0);
            record(kind, mx, mz, rot, segL / 2, 0.3,
              'road barrier on its OSM line at the carriageway edge/median (OSM barrier)');
            build(mx, mz, rot, segL, yb, rise);
            phys?.push([boxPts(mx, mz, segL, 0.6, rot), yb, yb + rise + (kind === 'jersey' ? 0.9 : 0.75)]);
          }
        }
      }
    };
    run(rails, 'guard-rail', (mx, mz, rot, segL, yb, rise) => {
      solid(false);
      box(batch, mx, yb + rise + 0.42, mz, segL, 0.33, 0.08, '#9aa0a4', rot); // W-beam band
      box(batch, mx, yb + rise + 0.2, mz, segL, 0.1, 0.06, '#7c8288', rot);
      const c = Math.cos(rot), s = Math.sin(rot);
      for (const u of [-segL / 2 + 0.4, segL / 2 - 0.4])
        box(batch, mx + u * c, yb, mz - u * s, 0.14, rise + 0.72, 0.14, '#6e747a', rot); // posts
      solid(true);
    });
    run(jersey, 'jersey', (mx, mz, rot, segL, yb, rise) => {
      solid(false);
      box(batch, mx, yb, mz, segL, rise + 0.55, 0.6, '#9a968e', rot); // concrete base
      box(batch, mx, yb + rise + 0.55, mz, segL, 0.35, 0.28, '#b0aca2', rot); // stepped top
      solid(true);
    });
  };

  // EC traffic calming (ec-calming.js, run 232): rumble strips, humps,
  // a bump and a speed table across their real carriageways at their
  // OSM nodes. Segmented across the width so each piece sits on the
  // terrain; visual only, drive-over like the roads.js breakers.
  const ecCalming = () => {
    for (const [, kind, x, z, tx, tz, w] of EC_CALMING) {
      const rot = Math.atan2(-tx, -tz); // box x-axis across the carriageway
      const span = w - 0.6, n = Math.max(2, Math.round(span / 1.7)), seg = span / n;
      record('traffic-calming', x, z, rot, span / 2, 2.4,
        'traffic calming across its carriageway at its OSM node (OSM traffic_calming)');
      const piece = (along, depth, h, col) => {
        solid(false);
        for (let i = 0; i < n; i++) {
          const v = -span / 2 + seg * (i + 0.5);
          const px = x + tx * along - tz * v, pz = z + tz * along + tx * v;
          const c = kind === 'hump' || kind === 'bump' ? (i % 2 ? '#2c2c2c' : '#e8c33a') : col;
          box(batch, px, heightAt(px, pz) + 0.04, pz, seg, h, depth, c, rot);
        }
        solid(true);
      };
      if (kind === 'rumble_strip') for (let k = -2; k <= 2; k++) piece(k * 0.9, 0.35, 0.025, '#d8d4c8');
      else if (kind === 'hump') piece(0, 0.9, 0.09);
      else if (kind === 'bump') piece(0, 0.4, 0.07);
      else { // table: plateau with stepped ramps and white edge lines
        piece(0, 3.6, 0.1, '#4a4a4c');
        for (const sgn of [-1, 1]) {
          piece(sgn * 2.05, 0.5, 0.065, '#4a4a4c');
          piece(sgn * 2.5, 0.4, 0.035, '#4a4a4c');
          piece(sgn * 1.72, 0.16, 0.105, '#e8e4d8');
        }
      }
    }
  };
  // Boundary lines on their OSM polylines, subdivided to ~6 m on the
  // terrain, one collision prism per segment: RR's 86.7 m
  // barrier=wall and 114 m chain-link fence east of NICE
  // (rr-boundary.js, run 226), EC's 452 m of barrier=wall and 36 m of
  // concrete retaining wall around the NICE/Hosur interchange
  // (ec-walls.js, run 233).
  const boundaryLines = (walls, chainLink, retaining) => {
    const run = (rows, kind, height, build) => {
     for (const [, pts] of rows) {
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
        const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 6));
        for (let k = 0; k < n; k++) {
          const x0 = ax + (bx - ax) * k / n, z0 = az + (bz - az) * k / n;
          const x1 = ax + (bx - ax) * (k + 1) / n, z1 = az + (bz - az) * (k + 1) / n;
          const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, segL = L / n;
          const rot = Math.atan2(-(z1 - z0), x1 - x0);
          const y0 = heightAt(x0, z0), y1 = heightAt(x1, z1);
          const yb = Math.min(y0, y1) - 0.15, rise = Math.abs(y1 - y0);
          record(kind, mx, mz, rot, segL / 2, 0.15,
            'boundary on its OSM line east of the NICE carriageway (OSM barrier)');
          build(mx, mz, rot, segL, yb, rise);
          phys?.push([boxPts(mx, mz, segL, 0.3, rot), yb, yb + rise + height]);
        }
      }
     }
    };
    run(walls, 'boundary-wall', 2.2, (mx, mz, rot, segL, yb, rise) => {
      solid(false);
      box(batch, mx, yb, mz, segL, rise + 2.2, 0.25, '#a89a86', rot); // masonry
      box(batch, mx, yb + rise + 2.2, mz, segL, 0.12, 0.35, '#8d7f6c', rot); // coping
      solid(true);
    });
    if (chainLink) run(chainLink, 'chain-link-fence', 2.0, (mx, mz, rot, segL, yb, rise) => {
      solid(false);
      const c = Math.cos(rot), s = Math.sin(rot);
      for (const u of [-segL / 2 + 0.3, segL / 2 - 0.3])
        box(batch, mx + u * c, yb, mz - u * s, 0.09, rise + 2.0, 0.09, '#6e747a', rot); // posts
      box(batch, mx, yb + rise + 1.92, mz, segL, 0.06, 0.05, '#8a9096', rot); // top rail
      box(batch, mx, yb + rise + 1.0, mz, segL, 0.04, 0.03, '#7c8288', rot); // mid wire
      box(batch, mx, yb + rise + 0.15, mz, segL, 0.04, 0.03, '#7c8288', rot); // bottom wire
      solid(true);
    });
    if (retaining) run(retaining, 'retaining-wall', 1.2, (mx, mz, rot, segL, yb, rise) => {
      solid(false);
      box(batch, mx, yb, mz, segL, rise + 1.2, 0.35, '#9a968e', rot); // concrete
      box(batch, mx, yb + rise + 1.2, mz, segL, 0.1, 0.45, '#b0aca2', rot); // coping
      solid(true);
    });
  };
  // EC pitch equipment (ec-pitches.js, run 239): tennis nets, single
  // basketball hoops and football goals on their OSM pitch polygons,
  // which baked as flat court colour. Frame v runs along the court.
  const pitchEquipment = rows => {
    for (const [, sport, [cx, cz], rot, len, wid] of rows) {
      record(`pitch-${sport}`, cx, cz, rot, wid / 2, len / 2,
        'pitch equipment on its OSM polygon (OSM leisure=pitch)');
      const f = frame(cx, cz, rot);
      if (sport === 'tennis') {
        const span = Math.min(wid, 12.8); // posts at doubles sideline + 0.91
        for (const u of [-span / 2, span / 2]) f.box(u, 0, -0.1, 0.12, 1.17, 0.12, '#3c4043', true);
        f.box(0, 0, 0.12, span, 0.88, 0.03, '#2e3236', true); // net mesh
        f.box(0, 0, 1.0, span, 0.07, 0.05, '#f4f2ee'); // top tape
      } else if (sport === 'basketball') {
        const v = -len / 2 + 0.7; // single hoop at the far end (typical)
        f.box(0, v, -0.1, 0.18, 3.9, 0.18, '#3c4043', true); // post
        f.box(0, v + 0.55, 3.72, 0.12, 0.12, 1.3, '#3c4043'); // arm
        f.box(0, v + 1.15, 2.9, 1.8, 1.05, 0.06, '#e8e4d8', true); // backboard
        f.box(0, v + 1.19, 3.08, 0.59, 0.45, 0.02, '#c4502e'); // square
        for (const [du, dv, w, d] of [[0, 0.22, 0.45, 0.04], [0, -0.22, 0.45, 0.04],
          [-0.22, 0, 0.04, 0.45], [0.22, 0, 0.04, 0.45]])
          f.box(du, v + 1.42 + dv, 3.03, w, 0.04, d, '#c4502e'); // rim
      } else { // football: small-sided goals at both ends
        for (const sgn of [-1, 1]) {
          const v = sgn * (len / 2 - 1.0);
          for (const u of [-2.5, 2.5]) f.box(u, v, -0.05, 0.12, 2.05, 0.12, '#f4f2ee', true);
          f.box(0, v, 2.0, 5.12, 0.12, 0.12, '#f4f2ee'); // crossbar
          for (const u of [-2.5, 2.5]) f.box(u, v + sgn * 0.7, 0.9, 0.06, 0.06, 1.5, '#c9cdd0'); // back stays
          f.box(0, v + sgn * 1.35, 0.05, 5.0, 1.9, 0.03, '#d8dcd8'); // net back
        }
      }
    }
  };
  // RR campus features (rr-features.js, run 225): fountains on their
  // OSM outlines, Pi R Cube, PES Globe, mural walls facing their
  // footways, park gazebos, and the 24.6 x 24.5 m open shelter the
  // bake never emitted. Heights OSM does not carry are typical.
  const rrFeatures = () => {
    const centroid = pts => [pts.reduce((s, p) => s + p[0], 0) / pts.length,
      pts.reduce((s, p) => s + p[1], 0) / pts.length];
    for (const [, pts] of RR_FOUNTAINS) {
      const [cx, cz] = centroid(pts), y = heightAt(cx, cz);
      const hw = (Math.max(...pts.map(p => p[0])) - Math.min(...pts.map(p => p[0]))) / 2;
      const hd = (Math.max(...pts.map(p => p[1])) - Math.min(...pts.map(p => p[1]))) / 2;
      record('fountain', cx, cz, 0, hw, hd, 'fountain basin on its OSM outline (OSM amenity=fountain)');
      solid(true); prism(batch, pts, y - 0.1, y + 0.45, '#9a948a'); // stone basin
      solid(false);
      prism(batch, pts.map(([x, z]) => [cx + (x - cx) * 0.9, cz + (z - cz) * 0.9]), y + 0.3, y + 0.38, '#3f7f9f'); // water
      cyl(batch, cx, y + 0.38, cz, 0.35, 0.3, '#8a8478', 10); // centre stone
      cyl(batch, cx, y + 0.68, cz, 0.07, 0.85, '#cfe8f2', 6); // jet
      solid(true);
    }
    { // Pi R Cube: cube on a plinth in a round basin
      const [x, z] = RR_PI_R_CUBE, y = heightAt(x, z);
      record('fountain', x, z, 0, 2.3, 2.3, 'Pi R Cube fountain at its OSM node (OSM amenity=fountain)');
      solid(true); cyl(batch, x, y - 0.1, z, 2.3, 0.55, '#9a948a', 18);
      solid(false); cyl(batch, x, y + 0.32, z, 2.05, 0.08, '#3f7f9f', 18);
      solid(true); box(batch, x, y + 0.4, z, 0.7, 0.8, 0.7, '#8a8478');
      solid(false); box(batch, x, y + 1.2, z, 1.5, 1.5, 1.5, '#b0563a', 0.4); // the cube
      solid(true);
    }
    { // PES Globe: sphere on a plinth, procedural land/sea shading
      const [x, z] = RR_GLOBE, y = heightAt(x, z);
      record('globe', x, z, 0, 1.1, 1.1, 'PES Globe sculpture at its OSM node (OSM tourism=artwork)');
      solid(true); cyl(batch, x, y - 0.1, z, 1.1, 1.0, '#9a948a', 14);
      solid(false);
      const R = 1.35, cy = y + 0.9 + R, seg = 14, rings = 9;
      const pt = (i, j) => {
        const th = (i / seg) * Math.PI * 2, ph = (j / rings) * Math.PI;
        return [x + R * Math.sin(ph) * Math.cos(th), cy + R * Math.cos(ph), z + R * Math.sin(ph) * Math.sin(th)];
      };
      for (let i = 0; i < seg; i++) for (let j = 0; j < rings; j++) {
        const land = ((i * 7 + j * 13) % 5) < 2;
        const col = C(land ? '#4a7a4a' : '#2b5f8a');
        const [a, b, c, d] = [pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1)];
        const nrm = p => [(p[0] - x) / R, (p[1] - cy) / R, (p[2] - z) / R];
        batch.tri(a, d, c, nrm(a), col); batch.tri(a, c, b, nrm(a), col);
      }
      solid(true);
    }
    for (const [, x, z, rot] of RR_MURALS) {
      record('mural', x, z, rot, 3.2, 0.2, 'mural wall at its OSM node facing the footway (OSM tourism=artwork)');
      const f = frame(x, z, rot);
      f.box(0, 0, 0, 6.4, 2.6, 0.25, '#e8e2d4', true); // wall
      f.box(0, 0, 2.6, 6.6, 0.12, 0.4, '#c4673f'); // coping
      const cols = ['#c4673f', '#e8c33a', '#2b7a4a', '#2b5f8a', '#c23a6e', '#3f7f9f'];
      cols.forEach((col, i) => f.box(-2.5 + i, 0.14, 0.45, 0.92, 1.7, 0.03, col)); // painted panels
    }
    for (const [, x, z] of RR_GAZEBOS) {
      const y = heightAt(x, z);
      record('gazebo', x, z, 0, 2.2, 2.2, 'park gazebo at its OSM node (OSM amenity=shelter)');
      solid(true); cyl(batch, x, y - 0.05, z, 2.2, 0.12, '#b7ae9c', 6); // slab
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.26;
        box(batch, x + Math.cos(a) * 1.9, y, z + Math.sin(a) * 1.9, 0.14, 2.5, 0.14, '#6b4a2a');
      }
      solid(false);
      const apex = [x, y + 3.6, z];
      for (let i = 0; i < 6; i++) {
        const a0 = (i / 6) * Math.PI * 2 + 0.26, a1 = ((i + 1) / 6) * Math.PI * 2 + 0.26;
        batch.tri([x + Math.cos(a0) * 2.5, y + 2.5, z + Math.sin(a0) * 2.5],
          [x + Math.cos(a1) * 2.5, y + 2.5, z + Math.sin(a1) * 2.5], apex, [0, 1, 0], C('#8a4a3a'));
      }
      solid(true);
      bench(benchBatch, x, y + 0.07, z, 0); benches.push([x, y + 0.07, z, 0]);
    }
    { // Open shelter on its OSM outline: posts + flat roof, no walls
      const [cx, cz] = centroid(RR_SHELTER), y = heightAt(cx, cz);
      record('shelter-big', cx, cz, 0, 12.3, 12.3, 'open shelter on its OSM outline (OSM amenity=shelter)');
      solid(true);
      for (let i = 0; i < RR_SHELTER.length; i++) {
        const a = RR_SHELTER[i], b = RR_SHELTER[(i + 1) % RR_SHELTER.length];
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 6));
        for (let k = 0; k < n; k++) {
          const px = a[0] + (b[0] - a[0]) * k / n, pz = a[1] + (b[1] - a[1]) * k / n;
          const ix = px + (cx - px) * 0.02, iz = pz + (cz - pz) * 0.02;
          box(batch, ix, heightAt(ix, iz) - 0.1, iz, 0.28, 3.3, 0.28, '#7c8288');
        }
      }
      solid(false);
      prism(batch, RR_SHELTER, y + 3.2, y + 3.42, '#5c7a8a'); // roof slab
      solid(true);
    }
    // The only mapped bench in the RR bounds, facing the Pi R Cube
    // (rr-features.js, run 299); addBench records it like every
    // other bench, so it is sittable and gets its bin share.
    addBench(RR_BENCH[1], RR_BENCH[2], RR_BENCH[3]);
    { // Public toilets block on its OSM node (run 299): entrance
      // faces the footway 6.2 m south; footprint/height typical.
      const [, x, z, rot] = RR_TOILETS;
      record('toilets', x, z, rot, 2.4, 1.3, 'public toilets block at its OSM node (OSM amenity=toilets)');
      const f = frame(x, z, rot);
      f.box(0, 0, -0.05, 5.2, 0.12, 3.0, '#9a948a', true); // plinth
      f.box(0, 0, 0.07, 4.8, 2.55, 2.6, '#d8cfb8', true); // walls
      f.box(0, 0, 2.62, 5.1, 0.14, 2.9, '#8a4a3a'); // roof slab
      for (const u of [-1.2, 1.2]) f.box(u, 1.31, 0.07, 0.95, 2.05, 0.05, '#4a5a6a'); // doors
      sign('TOILETS', x, z + 2.6, rot, 2.2);
    }
  };
  // RR campus steps (rr-steps.js, run 235): treads on the 9 mapped
  // highway=steps lines, clustered at the entrance (top) end — the
  // rest of each OSM line is the approach path the bake already
  // paints. 0.45 m going, ~0.15 m riser, 2 m wide (bake steps
  // width); handrail only where OSM tags it (MRD flight). Treads are
  // solid so the player climbs them like the FOB stairs.
  const rrSteps = () => {
    for (const [, a, b, rise, handrail, topAtA] of RR_STEPS) {
      const top = topAtA ? a : b, foot = topAtA ? b : a;
      const dx = top[0] - foot[0], dz = top[1] - foot[1], L = Math.hypot(dx, dz);
      const ux = dx / L, uz = dz / L, rot = Math.atan2(-dz, dx);
      const n = Math.max(2, Math.round(rise / 0.15)), going = 0.45;
      const flight = Math.min(L, n * going), base = heightAt(foot[0], foot[1]);
      solid(true);
      for (let i = 0; i < n; i++) {
        const d = L - flight + (i + 0.5) * (flight / n);
        const px = foot[0] + ux * d, pz = foot[1] + uz * d;
        const treadY = base + rise * (i + 1) / n;
        box(batch, px, base - 0.15, pz, flight / n + 0.04, treadY - base + 0.15, 2.0,
          i % 2 ? '#a8a29a' : '#b3aa9c', rot);
        if (handrail) {
          solid(false);
          for (const sgn of [-1, 1]) {
            const ox = -uz * sgn * 0.95, oz = ux * sgn * 0.95;
            box(batch, px + ox, treadY, pz + oz, 0.06, 0.9, 0.06, '#5a6068', rot); // post
            box(batch, px + ox, treadY + 0.88, pz + oz, flight / n + 0.1, 0.06, 0.06, '#79828c', rot); // rail
          }
          solid(true);
        }
      }
      const mx = foot[0] + ux * (L - flight / 2), mz = foot[1] + uz * (L - flight / 2);
      record('rr-steps', mx, mz, rot, flight / 2, 1.0,
        'mapped entrance steps on their OSM line over the approach path (OSM highway=steps)');
    }
  };
// RR Open Air Theatre (rr-oat.js, run 236): concentric stepped
  // tiers on the measured circular polygon, rising away from a flat
  // centre floor. No stage side is sourced, so none is invented.
  const rrOat = () => {
    const [cx, cz] = RR_OAT.centre, gy = heightAt(cx, cz);
    record('rr-oat', cx, cz, 0, 14, 15,
      'open air theatre tiers on their OSM polygon (OSM amenity=theatre)');
    solid(true);
    prism(batch, RR_OAT.pts.map(([x, z]) => [cx + (x - cx) * 0.5, cz + (z - cz) * 0.5]),
      gy - 0.1, gy + 0.12, '#b7ae9c'); // centre floor
    RR_OAT.tiers.forEach((tier, ti) => {
      const ring = RR_OAT.pts.map(([x, z]) => [cx + (x - cx) * tier.scale, cz + (z - cz) * tier.scale]);
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length];
        const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
        const segs = Math.max(1, Math.round(L / 1.8));
        for (let k = 0; k < segs; k++) {
          const t = (k + 0.5) / segs, px = a[0] + dx * t, pz = a[1] + dz * t;
          box(batch, px, gy - 0.15, pz, L / segs + 0.06, tier.h + 0.15, 1.7,
            ti % 2 ? '#b3aa9c' : '#c0b8a8', Math.atan2(-dz, dx));
        }
      }
    });
    solid(true);
  };
  const shelter = (x, z, rot) => { [x, z] = clear('shelter', x, z, rot, 2.7, 1.05); const f = frame(x, z, rot);
    for (const u of [-2.3, 2.3]) { f.box(u, 0.75, 0, 0.09, 2.55, 0.09, '#4a6a7a', true); f.box(u, -0.75, 0, 0.09, 2.55, 0.09, '#4a6a7a', true); }
    f.box(0, 0, 2.55, 5.3, 0.1, 2.0, '#5c7a8a'); f.box(0, 0.98, 2.32, 5.3, 0.26, 0.05, '#3b5566');
    f.box(0, -0.78, 0.45, 4.7, 1.75, 0.04, '#9fc4d4', true);
    f.box(-2.38, 0, 0.45, 0.04, 1.75, 1.5, '#9fc4d4', true);
    const [bx, bz] = f.at(0, -0.35); addBench(bx, bz, rot);
    const [sx, sz] = f.at(2.9, 0.9); sign('BUS STOP', sx, sz, rot, 1.7); };
  const festRect = (corners, diagonals = false) => {
    const tops = corners.map(([ox, oz]) => { const [x, z] = clear('fest-pole', ox, oz, 0, 0.12, 0.12); const y = heightAt(x, z);
      solid(true); cyl(batch, x, y, z, 0.06, 5.2, '#4a4440', 6); solid(false); cyl(batch, x, y + 5.2, z, 0.11, 0.16, '#e8c33a', 6); solid(true);
      return [x, y + 5.15, z]; });
    const pairs = [[0, 1], [1, 2], [2, 3], [3, 0], ...(diagonals ? [[0, 2], [1, 3]] : [])];
    const bunt = ['#c4673f', '#e8c33a', '#2b7a4a', '#2b5f8a', '#c23a6e'].map(h => new THREE.Color(h));
    for (const [i, j] of pairs) {
      const A = tops[i], B = tops[j]; let prev = null;
      for (let k = 0; k <= 16; k++) { const t = k / 16;
        const p = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t - Math.sin(Math.PI * t) * 0.75, A[2] + (B[2] - A[2]) * t];
        if (prev) wires.push(...prev, ...p);
        if (k > 0 && k < 16 && k % 2 === 0) bulbs.push([p[0], p[1] - 0.1, p[2]]);
        if (diagonals && k > 0 && k < 16) { // bunting triangles along the plaza strings
          const dx = (B[0] - A[0]) / 16, dz = (B[2] - A[2]) / 16, col = bunt[k % bunt.length];
          const a = [p[0] - dx * 0.45, p[1], p[2] - dz * 0.45], b = [p[0] + dx * 0.45, p[1], p[2] + dz * 0.45], c = [p[0], p[1] - 0.34, p[2]];
          batch.tri(a, b, c, [0, 0, 1], col); batch.tri(b, a, c, [0, 0, -1], col);
        }
        prev = p;
      }
    }
  };
  const flagPole = (x, z, rot) => { [x, z] = clear('flag-pole', x, z, rot, 0.45, 0.45); const y = heightAt(x, z);
    solid(true); cyl(batch, x, y, z, 0.07, 8.0, '#c9cdd0', 8); cyl(batch, x, y, z, 0.38, 0.5, '#9a948a', 10);
    solid(false); cyl(batch, x, y + 8.0, z, 0.12, 0.18, '#e8c33a', 8); solid(true);
    flag = [x, y + 7.95, z, rot]; };
  // Foot overbridge: deck, stairs both ends, railings, piers clear of the carriageway.
  // Beratena Agrahara foot overbridge on its real OSM polyline (fob.js,
  // run 176): ~151 m of deck turning from the west side of Hosur Road
  // across the carriageways to the HP pump side, stairs at the two mapped
  // flights. Piers land only where the footprint clears the carriageway.
  const footOverbridge = () => {
    const H = 5.6;
    const seg = (a, b, y, h, d, col, isSolid = false) => {
      const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
      solid(isSolid);
      box(batch, (a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, L + 0.4, h, d, col, Math.atan2(-dz, dx));
      solid(true);
      return L;
    };
    for (let i = 1; i < FOB_PATH.length; i++) {
      const a = FOB_PATH[i - 1], b = FOB_PATH[i];
      const gy = heightAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      seg(a, b, gy + H - 0.25, 0.5, 3.2, '#b8b2a6', true); // deck
      seg(a, b, gy + H + 0.02, 0.08, 2.8, '#8f897d');
      const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
      const nx = dz / L, nz = -dx / L;
      for (const sgn of [-1, 1]) {
        const o = sgn * 1.55;
        seg([a[0] + nx * o, a[1] + nz * o], [b[0] + nx * o, b[1] + nz * o], gy + H + 1.05, 0.08, 0.08, '#5a6068');
        seg([a[0] + nx * o, a[1] + nz * o], [b[0] + nx * o, b[1] + nz * o], gy + H + 0.55, 0.05, 0.05, '#5a6068');
        for (let d = 1; d < L; d += 2.2) {
          const px = a[0] + dx * d / L + nx * o, pz = a[1] + dz * d / L + nz * o;
          solid(false); box(batch, px, gy + H, pz, 0.06, 1.1, 0.06, '#79828c'); solid(true);
        }
      }
      // Piers every ~18 m, only on verges that clear the carriageway.
      for (let d = 9; d < L; d += 18) {
        const px = a[0] + dx * d / L, pz = a[1] + dz * d / L;
        if (roadClearance(world, px, pz).clearance < 0.35) continue;
        const py = heightAt(px, pz);
        solid(true); box(batch, px, py, pz, 1.1, H - 0.4, 2.6, '#c4bdb1', Math.atan2(-dz, dx)); solid(true);
        record('foot-overbridge-pier', px, pz, Math.atan2(-dz, dx), 0.55, 1.3);
      }
      record('foot-overbridge-deck', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2,
        Math.atan2(-dz, dx), L / 2, 1.7, 'deck spans the carriageway overhead');
    }
    // Mapped stair flights down from the deck (east + north, fob.js).
    for (const [, top, foot] of FOB_STAIRS) {
      const dx = foot[0] - top[0], dz = foot[1] - top[1], L = Math.hypot(dx, dz);
      const gy = heightAt(foot[0], foot[1]), steps = 18;
      for (let i = 0; i < steps; i++) {
        const t = (i + 0.5) / steps;
        const px = top[0] + dx * t, pz = top[1] + dz * t;
        solid(true);
        box(batch, px, gy + H * (1 - t) - 0.18, pz, L / steps + 0.08, 0.36, 2.6, '#a8a29a', Math.atan2(-dz, dx));
        solid(true);
      }
      record('foot-overbridge-stairs', (top[0] + foot[0]) / 2, (top[1] + foot[1]) / 2,
        Math.atan2(-dz, dx), L / 2, 1.3);
    }
  };

  // Electronic City station east footbridge (fob.js, run 234): the OSM
  // bridge segment across the Hosur/HP Avenue junction joining the
  // B-bridge (metro.js) to the east footway steps. Level deck at
  // concourse height, railings, piers only where they clear the
  // carriageway, and the mapped east stair flight down to the footway.
  const ecEastFob = () => {
    const { deck, steps, deckY } = EC_EAST_FOB;
    const [a, b] = deck;
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
    const rot = Math.atan2(-dz, dx), nx = dz / L, nz = -dx / L;
    solid(true);
    box(batch, (a[0] + b[0]) / 2, deckY - 0.5, (a[1] + b[1]) / 2, L + 0.4, 0.5, 3.2, '#b8b2a6', rot);
    solid(false);
    box(batch, (a[0] + b[0]) / 2, deckY, (a[1] + b[1]) / 2, L + 0.4, 0.08, 2.8, '#8f897d', rot);
    for (const sgn of [-1, 1]) {
      const o = sgn * 1.55, ox = nx * o, oz = nz * o;
      box(batch, (a[0] + b[0]) / 2 + ox, deckY + 1.0, (a[1] + b[1]) / 2 + oz, L + 0.4, 0.08, 0.08, '#5a6068', rot);
      box(batch, (a[0] + b[0]) / 2 + ox, deckY + 0.5, (a[1] + b[1]) / 2 + oz, L + 0.4, 0.05, 0.05, '#5a6068', rot);
      for (let d = 1; d < L; d += 2.2)
        box(batch, a[0] + dx * d / L + ox, deckY, a[1] + dz * d / L + oz, 0.06, 1.05, 0.06, '#79828c');
    }
    solid(true);
    for (let d = 9; d < L; d += 18) {
      const px = a[0] + dx * d / L, pz = a[1] + dz * d / L;
      if (roadClearance(world, px, pz).clearance < 0.35) continue;
      const py = heightAt(px, pz);
      box(batch, px, py, pz, 1.1, deckY - 0.5 - py, 2.6, '#c4bdb1', rot);
      record('ec-east-fob-pier', px, pz, rot, 0.55, 1.3);
    }
    record('ec-east-fob-deck', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, rot, L / 2, 1.7,
      'deck spans the junction overhead');
    const [foot, top] = steps;
    const sx = top[0] - foot[0], sz = top[1] - foot[1], sL = Math.hypot(sx, sz);
    const gy = heightAt(foot[0], foot[1]), n = 30;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      box(batch, foot[0] + sx * t, gy + (deckY - gy) * t - 0.18, foot[1] + sz * t,
        sL / n + 0.08, 0.36, 2.6, '#a8a29a', Math.atan2(-sz, sx));
    }
    // Mid-flight the mapped stair line crosses the residential road
    // edge, but ~4.5 m above it there — an elevated flight, recorded.
    record('ec-east-fob-stairs', (foot[0] + top[0]) / 2, (foot[1] + top[1]) / 2,
      Math.atan2(-sz, sx), sL / 2, 1.3, 'mapped stair flight elevated over the road edge');
  };

  // Covered footbridge over the Hosur Road motorway link by the PESIT
  // College bus stop (fob.js, run 241): 11.6 m deck across the 7 m link,
  // covered stair flights down south both ends, roof over deck and
  // flights (OSM covered=yes), abutments at the deck ends clear of the
  // link carriageway. Deck height typical 5.6 m over the link.
  const linkFob = () => {
    const { deck, eastFoot, westFoot, stairW } = LINK_FOB;
    const [a, b] = deck;
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
    const rot = Math.atan2(-dz, dx), nx = dz / L, nz = -dx / L;
    const deckY = heightAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) + 5.6;
    solid(true);
    box(batch, (a[0] + b[0]) / 2, deckY - 0.5, (a[1] + b[1]) / 2, L + 0.4, 0.5, 2.6, '#b8b2a6', rot);
    solid(false);
    box(batch, (a[0] + b[0]) / 2, deckY, (a[1] + b[1]) / 2, L + 0.4, 0.08, 2.3, '#8f897d', rot);
    for (const sgn of [-1, 1]) {
      const o = sgn * 1.25, ox = nx * o, oz = nz * o;
      box(batch, (a[0] + b[0]) / 2 + ox, deckY + 1.0, (a[1] + b[1]) / 2 + oz, L + 0.4, 0.08, 0.08, '#5a6068', rot);
      box(batch, (a[0] + b[0]) / 2 + ox, deckY + 0.5, (a[1] + b[1]) / 2 + oz, L + 0.4, 0.05, 0.05, '#5a6068', rot);
      for (let d = 1; d < L; d += 2.2)
        box(batch, a[0] + dx * d / L + ox, deckY, a[1] + dz * d / L + oz, 0.06, 1.05, 0.06, '#79828c');
    }
    // Roof over the deck on posts at both ends (clear of the link).
    box(batch, (a[0] + b[0]) / 2, deckY + 2.55, (a[1] + b[1]) / 2, L + 0.8, 0.12, 2.8, '#7a6a58', rot);
    solid(true);
    for (const end of [a, b]) {
      const gy = heightAt(end[0], end[1]);
      box(batch, end[0], gy, end[1], 1.1, deckY - 0.5 - gy, 2.4, '#c4bdb1', rot);
      record('link-fob-abutment', end[0], end[1], rot, 0.55, 1.2);
      for (const sgn of [-1, 1])
        box(batch, end[0] + nx * sgn * 1.25, deckY, end[1] + nz * sgn * 1.25, 0.09, 2.55, 0.09, '#5a6068');
    }
    record('link-fob-deck', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, rot, L / 2, 1.6,
      'deck spans the motorway link overhead');
    // Mapped covered stair flights down from each deck end.
    for (const [top, foot] of [[a, eastFoot], [b, westFoot]]) {
      const sx = foot[0] - top[0], sz = foot[1] - top[1], sL = Math.hypot(sx, sz);
      const gy = heightAt(foot[0], foot[1]), n = Math.max(12, Math.round(sL / 0.55));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        box(batch, top[0] + sx * t, deckY + (gy - deckY) * t - 0.18, top[1] + sz * t,
          sL / n + 0.08, 0.36, stairW, '#a8a29a', Math.atan2(-sz, sx));
      }
      // Sloped roof following the flight (covered=yes), in segments.
      solid(false);
      const m = 4;
      for (let i = 0; i < m; i++) {
        const t = (i + 0.5) / m;
        box(batch, top[0] + sx * t, deckY + (gy - deckY) * t + 2.45, top[1] + sz * t,
          sL / m + 0.3, 0.1, 2.4, '#7a6a58', Math.atan2(-sz, sx));
      }
      solid(true);
      record('link-fob-stairs', (top[0] + foot[0]) / 2, (top[1] + foot[1]) / 2,
        Math.atan2(-sz, sx), sL / 2, stairW / 2);
    }
  };
  // Main entrance dressing: arch + bilingual board over the gate, security cabin
  // detail, entry/exit lane arrows, median kerb, zebra, speed breaker.
  const entrance = () => {
    if (!has('Plaza')) return;
    // Real gate pin 12.858872,77.662546 -> (-216,303); arch centred between the
    // entry/exit carriageways. Frame u runs along the drive (NE), v across it,
    // so pillars/beam span v — the old build spanned u and ran along the road.
    const { gx, gz, rot } = ENTRANCE, f = frame(gx, gz, rot);
    for (const v of [-8.2, 8.2]) {
      const [px, pz] = clear('gate-pillar', ...f.at(0, v), rot, 0.65, 0.65);
      const pf = frame(px, pz, rot);
      pf.box(0, 0, 0, 1.2, 6.6, 1.2, '#c4673f', true); // gate pillars on the verges
      pf.box(0, 0, 6.6, 1.6, 0.35, 1.6, '#e4dccc');
    }
    f.box(0, 0, 5.7, 0.55, 1.25, 17.6, '#3b3330'); // arch beam across both carriageways
    for (const v of [-8.2, 8.2]) { const [lx, lz] = f.at(-2.5, v); extraLamps.push([lx, heightAt(lx, lz), lz, rot + Math.PI / 2]); }
    signs.push({ text: 'PES UNIVERSITY', sub: 'ELECTRONIC CITY CAMPUS',
      x: gx - Math.cos(rot) * 0.34, z: gz + Math.sin(rot) * 0.34,
      rot: rot + Math.PI / 2, w: 13, h: 1.1, y: 5.72, ground: f.y, bg: '#17283f', fg: '#ffffff', double: true, noFrame: true });
    // Second board on the campus face of the beam, readable driving out: the
    // single board's back face sat flush inside the 0.55 m beam, so from inside
    // the arch was a blank black bar.
    signs.push({ text: 'PES UNIVERSITY', sub: 'ELECTRONIC CITY CAMPUS',
      x: gx + Math.cos(rot) * 0.34, z: gz - Math.sin(rot) * 0.34,
      rot: rot + Math.PI / 2, w: 13, h: 1.1, y: 5.72, ground: f.y, bg: '#17283f', fg: '#ffffff', double: false, noFrame: true });
    // Security cabin beside the entry lane (booth at -208,302 in the bake).
    const [cabX, cabZ] = clear('security-cabin', ...f.at(ENTRANCE.cabinU, ENTRANCE.cabinV), rot, 1.8, ENTRANCE.cabinDepth / 2 + 0.1, 0.1);
    const cf = frame(cabX, cabZ, rot);
    cf.box(0, 0, 0, 3.4, 2.9, ENTRANCE.cabinDepth, '#e8e0cf', true);
    cf.box(0, 1.52, 1.15, 3.0, 1.1, 0.06, '#24343f'); // glazing
    cf.box(0, 0, 2.9, 3.9, 0.28, ENTRANCE.cabinDepth + 0.5, '#c4673f'); // terracotta roof
    signs.push({ text: 'SECURITY', x: cabX + Math.sin(rot) * 1.75, z: cabZ + Math.cos(rot) * 1.75, rot,
      w: 2.6, h: 0.55, y: 2.35, ground: cf.y, bg: '#17283f', fg: '#ffffff', double: false, noFrame: true, small: true });
    solid(false);
    // Kerb between the two carriageways and an arrow on each, zebra + speed
    // breaker just inside the gate.
    for (let u = -30; u <= 34; u += 4) { if (Math.abs(u - 7.5) < 3) continue; f.box(u, ENTRANCE.medianV, 0, 4.05, 0.18, 2.0, '#b9b2a4', true); }
    for (const [u, v, dir] of [[-14, ENTRANCE.entryV, 1], [16, ENTRANCE.exitV, -1]]) {
      f.box(u, v, 0.06, 3.0, 0.02, 0.34, '#e8e4d8');
      f.box(u + dir * 1.9, v, 0.06, 0.4, 0.02, 1.3, '#e8e4d8');
    }
    for (let v = ENTRANCE.medianV - ENTRANCE.zebraHalf; v <= ENTRANCE.medianV + ENTRANCE.zebraHalf; v += 1.2) f.box(7.5, v, 0.06, 2.6, 0.02, 0.65, '#f4f2ee'); // zebra
    f.box(11.5, ENTRANCE.breakerV, 0.02, 0.55, 0.14, ENTRANCE.breakerW, '#2c2c2c'); // speed breaker
    for (let v = ENTRANCE.breakerV - ENTRANCE.breakerW / 2 + 0.4; v <= ENTRANCE.breakerV + ENTRANCE.breakerW / 2 - 0.4; v += 1.7) f.box(11.5, v, 0.16, 0.57, 0.03, 0.85, '#e8c33a');
    solid(true);
  };
  const cricket = () => {
    const p = place('PES Cricket Ground') ?? place('PES University Cricket Ground'); if (!p) return;
    const cx = p.pts.reduce((a, q) => a + q[0], 0) / p.pts.length, cz = p.pts.reduce((a, q) => a + q[1], 0) / p.pts.length;
    const y = heightAt(cx, cz), f = frame(cx, cz, 0.041); // pitch axis aligned to the two sightscreens
    solid(false);
    f.box(0, 0, 0.01, 3.05, 0.05, 20.12, '#cbb98d'); // the pitch strip
    f.box(-1.56, 0, 0.012, 0.07, 0.05, 20.12, '#b39d6e'); f.box(1.56, 0, 0.012, 0.07, 0.05, 20.12, '#b39d6e'); // worn edges
    for (const s of [-1, 1]) {
      f.box(0, s * 10.06, 0.065, 2.64, 0.015, 0.06, '#f4f2ee');  // bowling crease
      f.box(0, s * 8.84, 0.065, 3.66, 0.015, 0.06, '#f4f2ee');   // popping crease
      f.box(-1.32, s * 9.45, 0.065, 0.06, 0.015, 1.22, '#f4f2ee'); f.box(1.32, s * 9.45, 0.065, 0.06, 0.015, 1.22, '#f4f2ee');
      for (const u of [-0.11, 0, 0.11]) { const [px, pz] = f.at(u, s * 10.06); cyl(batch, px, y + 0.05, pz, 0.035, 0.71, '#e8c33a', 6); }
      f.box(0, s * 10.06, 0.78, 0.24, 0.03, 0.05, '#e8c33a'); // bails
      f.box(0, s * 6.2, 0.062, 2.2, 0.012, 0.5, '#bfae82'); // bowler's follow-through wear
    }
    // 30-yard circle discs.
    for (let k = 0; k < 28; k++) {
      const a = (k / 28) * Math.PI * 2, x = cx + Math.cos(a) * 27.4, z = cz + Math.sin(a) * 27.4;
      box(batch, x, heightAt(x, z) + 0.02, z, 0.34, 0.025, 0.34, '#e8e4d8', -a);
    }
    const ring = p.pts.map(q => [cx + (q[0] - cx) * 0.94, cz + (q[1] - cz) * 0.94]);
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
      if (L < 0.5) continue;
      box(batch, (a[0] + b[0]) / 2, heightAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) + 0.04, (a[1] + b[1]) / 2, L, 0.09, 0.09, i % 2 ? '#e8e4d8' : '#c23a2e', Math.atan2(-dz, dx));
    }
    solid(true);
    // Sightscreen dressing over the baked screens: slats, frame, wheels (EC positions).
    if (has('Plaza')) for (const [sx, sz] of [[-23.6, 72.3], [-18.2, 202.3]]) {
      const sf = frame(sx, sz, 0.09);
      for (let k = 0; k < 7; k++) sf.box(0, sz < cz ? 0.16 : -0.16, 0.35 + k * 0.66, 11.6, 0.09, 0.05, '#d9d4c6');
      sf.box(0, 0, 4.92, 12.1, 0.18, 0.34, '#8a8d88');
      for (const u of [-4.6, 4.6]) { const [px, pz] = sf.at(u, 0); cyl(batch, px, sf.y, pz, 0.34, 0.16, '#2c2c2c', 10); }
    }
    if (!has('Plaza')) return;
    // Practice nets, south-east: three lanes, poles, netting lines, worn strips.
    { const nf = frame(24, 96, 0.5);
      for (let lane = 0; lane < 3; lane++) {
        const u = (lane - 1) * 3.4;
        nf.box(u, 0, 0.02, 2.6, 0.04, 16, '#c2b088');
        for (const du of [-1.5, 1.5]) for (const v of [-8, -4, 0, 4, 8]) nf.box(u + du, v, 0, 0.07, 3.1, 0.07, '#4a6a4a', true);
        for (const du of [-1.5, 1.5]) for (const h of [1.0, 2.0, 3.05]) nf.box(u + du, 0, h, 0.025, 0.025, 16, '#2e3a2e');
        for (const v of [-8, 0, 8]) nf.box(u, v, 3.05, 3.05, 0.025, 0.025, '#2e3a2e');
        for (let k = 0; k < 9; k++) nf.box(u - 1.5 + k * 0.375, -8, 1.5, 0.02, 3.0, 0.02, '#2e3a2e');
      } }
    // Scoreboard on the west boundary, facing the pitch.
    { const bf = frame(-78, 138, Math.PI / 2);
      bf.box(-2.6, 0, 0, 0.22, 3.4, 0.22, '#4a4440', true); bf.box(2.6, 0, 0, 0.22, 3.4, 0.22, '#4a4440', true);
      bf.box(0, 0, 1.5, 6.4, 2.5, 0.18, '#1c1e20', true);
      bf.box(0, 0.12, 3.62, 6.4, 0.42, 0.1, '#c4673f');
      const digits = [[-2.2, 2.9], [-1.5, 2.9], [-0.2, 2.9], [0.9, 2.9], [1.7, 2.9], [-2.2, 2.05], [-0.9, 2.05], [0.4, 2.05], [1.8, 2.05]];
      for (const [u, h] of digits) bf.box(u, 0.12, h, 0.42, 0.55, 0.04, '#f4f2ee');
      signs.push({ text: 'PES CRICKET', x: -77.8, z: 138, rot: Math.PI / 2, w: 5.6, h: 0.8, y: 3.62, ground: bf.y, bg: '#c4673f', fg: '#fff4e6', double: false, noFrame: true, small: true });
    }
    // Dugout / team shelter on the east boundary with benches and kit bags; roller and covers nearby.
    { const df = frame(38, 158, -Math.PI / 2);
      for (const u of [-3.4, 3.4]) { df.box(u, 0.9, 0, 0.09, 2.5, 0.09, '#4a6a7a', true); df.box(u, -0.9, 0, 0.09, 2.5, 0.09, '#4a6a7a', true); }
      df.box(0, 0, 2.5, 7.6, 0.09, 2.3, '#c4673f'); df.box(0, 1.12, 2.24, 7.6, 0.3, 0.05, '#3b3330');
      df.box(0, -0.95, 0.5, 7.2, 1.5, 0.05, '#7a8a92', true);
      const [bx, bz] = df.at(-1.8, -0.3); addBench(bx, bz, -Math.PI / 2);
      const [bx2, bz2] = df.at(1.8, -0.3); addBench(bx2, bz2, -Math.PI / 2);
      const bags = ['#1d3f7d', '#c23a2e', '#232323'];
      bags.forEach((col, i) => df.box(-2.4 + i * 1.1, 0.55, 0, 0.85, 0.42, 0.4, col));
    }
    { const rf = frame(28, 178, 0.7);
      rf.box(0, 0, 0.12, 1.5, 0.55, 0.55, '#5c6064', true); // heavy roller drum housing
      rf.box(0, 1.15, 0.35, 0.08, 0.08, 1.4, '#8a8d88');
      rf.box(3.2, 0, 0, 4.6, 0.5, 1.3, '#d8d2c0', true); // pitch covers on wheels
      rf.box(3.2, 0, 0.5, 4.7, 0.12, 1.4, '#b9b3a0');
    }
  };
  cricket();

  // ---------- petrol pumps: HP Beratena Agrahara + Indian Oil EC ----------
  const petrolPump = c => {
    const hp = c.id === 'hp-beratena';
    const brand = hp ? '#123f7b' : '#e86a17', accent = hp ? '#d22630' : '#1b3a6b';
    const name = hp ? 'HINDUSTAN PETROLEUM' : 'INDIAN OIL';
    const xs = c.pts.map(q => q[0]), zs = c.pts.map(q => q[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
    const w = Math.max(...xs) - Math.min(...xs), d = Math.max(...zs) - Math.min(...zs);
    const base = heightAt(cx, cz);
    const f = frame(cx, cz, 0); f.y = base;
    solid(false);
    // Forecourt apron draped on the terrain and clipped at the carriageway edge.
    // (The old single flat slab at canopy-base height floated up to 2 m over the
    // falling ground on one corner, buried itself on the other, and ran out into
    // Hosur Road / Hewlett Packard Avenue — the "weird elevated" pump.)
    record('petrol-apron', cx, cz, 0, (w + 10) / 2, (d + 10) / 2, 'draped apron clipped at road edge');
    const cell = 2.5;
    for (let gx = cx - (w + 10) / 2; gx < cx + (w + 10) / 2; gx += cell)
      for (let gz = cz - (d + 10) / 2; gz < cz + (d + 10) / 2; gz += cell) {
        const px = gx + cell / 2, pz = gz + cell / 2;
        if (roadClearance(world, px, pz).clearance < 0.05) continue; // kerb line: apron stops at the road
        const gy = heightAt(px, pz);
        box(batch, px, gy - 0.16, pz, cell + 0.04, 0.24, cell + 0.04,
          ((Math.round(gx / cell) + Math.round(gz / cell)) % 2) ? '#b3aa9c' : '#aca294', 0);
      }
    for (const s of [-1, 1]) { // lane lines beside the islands, on the local grade
      for (const lx of [s * w / 4 - 2.6, s * w / 4 + 2.6])
        for (let lz = -d / 2; lz < d / 2; lz += 3)
          box(batch, cx + lx, heightAt(cx + lx, cz + lz + 1.5) + 0.09, cz + lz + 1.5, 0.14, 0.014, 3, '#d8b93a', 0);
    }
    // Canopy fascia: brand band + accent stripe on all four edges, name boards front and back.
    const fy = (c.h ?? 5.4) - 0.85;
    for (const s of [-1, 1]) {
      f.box(0, s * (d / 2 + 0.06), fy, w + 0.24, 0.85, 0.12, brand);
      f.box(0, s * (d / 2 + 0.08), fy - 0.18, w + 0.28, 0.18, 0.13, accent);
      f.box(s * (w / 2 + 0.06), 0, fy, 0.12, 0.85, d + 0.24, brand);
      f.box(s * (w / 2 + 0.08), 0, fy - 0.18, 0.13, 0.18, d + 0.28, accent);
    }
    for (const s of [-1, 1]) signs.push({ text: name, x: cx, z: cz + s * (d / 2 + 0.16), rot: s > 0 ? 0 : Math.PI,
      w: Math.min(13, w * 0.62), h: 0.78, y: fy + 0.04, ground: base, bg: brand, fg: '#ffffff', double: false, noFrame: true });
    glow.push([cx, base + 0.12, cz, w + 6, d + 6]);
    // Two pump islands, two dispensers each: body, brand panel, display, hose loop, nozzle, labels.
    const dispenser = (u, v, face) => {
      record('petrol-dispenser', cx + u, cz + v, face > 0 ? 0 : Math.PI, 0.55, 0.35);
      const g = frame(cx + u, cz + v, face > 0 ? 0 : Math.PI); g.y = heightAt(cx + u, cz + v) + 0.18;
      g.box(0, 0, 0.16, 0.95, 1.5, 0.52, '#e9e7e2', true);
      g.box(0, 0.28, 1.18, 0.95, 0.48, 0.04, brand);
      g.box(0, 0.29, 1.66, 0.95, 0.14, 0.04, accent);
      g.box(-0.2, 0.29, 0.92, 0.42, 0.24, 0.03, '#14202a'); // display
      g.box(-0.2, 0.305, 0.98, 0.34, 0.1, 0.015, '#7fd4c9');
      g.box(0.26, 0.29, 0.92, 0.2, 0.24, 0.03, '#26282a'); // keypad / card slot
      g.box(0, 0.29, 0.52, 0.7, 0.3, 0.03, '#f4f2ee'); // price label panel
      g.box(-0.18, 0.305, 0.62, 0.28, 0.07, 0.015, accent);
      g.box(0.16, 0.305, 0.62, 0.28, 0.07, 0.015, '#2b7a4a');
      for (const s of [-1, 1]) { // hose hanging in a loop on each flank, nozzle holstered
        g.box(s * 0.52, 0, 0.55, 0.05, 0.95, 0.05, '#1c1c1e');
        g.box(s * 0.52, 0.14, 0.5, 0.05, 0.05, 0.3, '#1c1c1e');
        g.box(s * 0.52, 0.26, 1.18, 0.09, 0.34, 0.12, s < 0 ? '#2b7a4a' : accent, true);
      }
    };
    for (const s of [-1, 1]) {
      // Island must sit on the forecourt, not in the avenue: IOCL's east island
      // was 1.88 m inside Hewlett Packard Avenue. Slide inward until clear.
      let u = s * w / 4;
      const islandClear = uu => Math.min(...[-0.85, 0.85].flatMap(dx => [-3.8, 0, 3.8].map(dz =>
        roadClearance(world, cx + uu + dx, cz + dz).clearance)));
      while (islandClear(u) < 0.35 && Math.abs(u) > 2.2) u -= s * 0.5;
      record('petrol-island', cx + u, cz, 0, 0.87, 3.82);
      const iy = heightAt(cx + u, cz);
      solid(true); box(batch, cx + u, iy - 0.05, cz, 1.7, 0.24, 7.6, '#c9c2b2', 0); solid(false); // island plinth
      box(batch, cx + u, iy + 0.19, cz, 1.74, 0.05, 7.64, accent, 0);
      dispenser(u, -1.9, 1); dispenser(u, 1.9, -1);
      for (const v of [-3.9, 3.9]) { const [px, pz] = f.at(u, v), py = heightAt(px, pz); solid(true); cyl(batch, px, py, pz, 0.09, 0.85, '#e8c33a', 8); solid(false); cyl(batch, px, py + 0.55, pz, 0.098, 0.16, '#1c1c1e', 8); }
    }
    // Office / kiosk at the back edge, glazed front, brand roof band.
    { const [ox, oz] = clear('petrol-office', cx - w / 2 + 4.2, cz - d / 2 + 2.2, 0, 3.9, 2.1);
      const g = frame(ox, oz, 0); g.y = heightAt(ox, oz);
      g.box(0, 0, 0, 7.6, 3.3, 4.0, '#e6e1d4', true);
      g.box(0, 2.02, 0.7, 6.8, 1.7, 0.06, '#24343f');
      for (let k = -2; k <= 2; k++) g.box(k * 1.35, 2.06, 0.7, 0.07, 1.7, 0.05, '#8a8d88');
      g.box(2.6, 2.04, 0, 0.95, 2.2, 0.07, '#3a3d40', true);
      g.box(0, 0, 3.3, 8.0, 0.5, 4.4, brand);
      g.box(0, 2.24, 3.42, 8.0, 0.16, 0.05, accent);
      signs.push({ text: hp ? 'CLUB HP' : 'INDIAN OIL', sub: 'PETROL · DIESEL', x: ox, z: oz + 2.25, rot: 0,
        w: 5.6, h: 0.72, y: 2.62, ground: g.y, bg: brand, fg: '#ffffff', double: false, noFrame: true, small: true });
    }
    // Price totem by the entry, air/water tower, extinguisher, cones, no-smoking board.
    { const [tx, tz] = clear('petrol-totem', cx + w / 2 + 3.4, cz + d / 2 + 2.6, 0.5, 1.2, 0.25);
      const g = frame(tx, tz, 0.5); g.y = heightAt(tx, tz);
      g.box(0, 0, 0, 0.34, 5.6, 0.34, '#3c4043', true);
      g.box(0, 0, 3.1, 2.3, 2.5, 0.22, brand, true);
      signs.push({ text: 'PETROL 111.68', sub: 'DIESEL 99.56', x: tx + Math.sin(0.5) * 0.14, z: tz + Math.cos(0.5) * 0.14, rot: 0.5,
        w: 2.2, h: 1.15, y: 4.25, ground: g.y, bg: '#f4f2ee', fg: brand, double: true, noFrame: true, small: true });
      signs.push({ text: name, x: tx + Math.sin(0.5) * 0.14, z: tz + Math.cos(0.5) * 0.14, rot: 0.5,
        w: 2.2, h: 0.62, y: 3.3, ground: g.y, bg: brand, fg: '#ffffff', double: true, noFrame: true, small: true });
    }
    { const [ax, az] = clear('petrol-air', cx + w / 2 - 1.6, cz - d / 2 + 1.8, 0, 0.45, 0.35);
      const g = frame(ax, az, 0); g.y = heightAt(ax, az);
      g.box(0, 0, 0, 0.72, 1.55, 0.55, brand, true); // air / water tower
      g.box(0, 0.29, 1.05, 0.5, 0.34, 0.03, '#f4f2ee');
      g.box(0, 0.305, 1.16, 0.36, 0.1, 0.015, accent);
      g.box(0.44, 0.1, 0.5, 0.05, 0.8, 0.05, '#1c1c1e');
      const [ex, ez] = g.at(-1.1, 0.3); cyl(batch, ex, g.y, ez, 0.11, 0.52, '#c2261e', 8); // extinguisher
      signs.push({ text: 'AIR · WATER', x: ax, z: az + 0.32, rot: 0, w: 1.5, h: 0.42, y: 1.62, ground: g.y,
        bg: brand, fg: '#ffffff', double: false, noFrame: true, small: true });
    }
    for (const [u, v] of [[-w / 2 + 1, d / 2 + 2], [0, d / 2 + 3], [w / 2 - 2, -d / 2 - 2]]) {
      const [ox, oz] = f.at(u, v);
      const [px, pz] = clear('petrol-cone', ox, oz, 0, 0.22, 0.22);
      const py = heightAt(px, pz);
      cyl(batch, px, py + 0.08, pz, 0.2, 0.55, '#d8521e', 8);
      cyl(batch, px, py + 0.33, pz, 0.14, 0.12, '#f4f2ee', 8);
    }
    signs.push({ text: 'NO SMOKING', sub: 'SWITCH OFF ENGINE', x: cx + 2.2, z: cz - d / 2 + 0.4, rot: 0, w: 2.4, h: 0.66, y: 1.5, ground: base,
      bg: '#f4f2ee', fg: '#c2261e', double: true, noFrame: false, small: true });
    solid(true);
  };
  for (const c of world.canopies ?? []) if (c.id === 'hp-beratena' || c.id === 'iocl-ec') petrolPump(c);

  if (has('Plaza')) { // ---- Electronic City ----
    sign('PESU LIBRARY', -72, -2, -Math.PI / 2, 4.2, 'WEST WING');
    sign('PIXEL PARK FOOD COURT', 57, -130, Math.PI / 2, 5.2); // on the east terrace, not inside the hall
    sign('PIXEL PARK', 25.5, -57.5, Math.PI, 4.6, 'A BLOCK · B BLOCK'); // directory totem at the Pixel entrance
    sign('VAKULA CANTEEN', 125, -266, 0, 4.4, 'BOYS HOSTEL');
    sign('BOYS HOSTEL', 108, -258.5, 0.2, 4.2);
    sign('MINI CANTEEN', 61, 91, -Math.PI / 2, 4.0);
    sign('SECURITY', 90, -63.5, 0, 3.2);
    sign('CAMPUS ENTRANCE', -210, 303, 0.6, 4.6);
    sign('PARKING LOT', 66, -18, -Math.PI / 2, 4.0, 'TWO-WHEELERS');
    // Plaza: flag at the red star, fest strings over it, bollards, benches, coffee + ATM at its edges.
    // The main block's elevated entrance flight lands on this plaza along the
    // axis from the lobby door (38,-21) toward (45,-27): nothing may sit on
    // that axis — the ATM and notice board used to stand in the doorway/stair.
    flagPole(40, -30, -0.5);
    festRect([[33, -23], [47, -23], [47, -37], [33, -37]], true);
    for (const [x, z] of [[49, -21], [50, -30], [49, -39], [40, -40], [31, -39], [30, -30]]) bollard(x, z);
    addBench(34, -36, 0); addBench(46, -36, 0);
    coffeeKiosk(29.5, -25.5, -2.2); atm(30, -38, 0.8); twinBin(31.5, -33, Math.PI / 2); notice(47, -38, 0.8);
    // Pool lane ropes + ladder (long blue pool north of the lobby).
    solid(false);
    for (const off of [-2.2, 2.2]) for (let k = 0; k < 22; k++) { const t = k / 21;
      box(batch, -2 + t * 27 + off * -0.14, -0.38, -52.4 + t * 3.9 + off * 0.99, 0.55, 0.09, 0.16, k % 2 ? '#2b5f8a' : '#e8e4d8', -0.14); }
    for (const dz of [-0.25, 0.25]) cyl(batch, 25.6, -0.75, -43.4 + dz, 0.035, 1.15, '#c9cdd0', 6);
    for (let k = 0; k < 3; k++) box(batch, 25.6, -0.55 + k * 0.32, -43.4, 0.05, 0.04, 0.55, '#c9cdd0', 0);
    solid(true);
    // Open-air theatre badminton court: lines, net posts and a string net.
    { const f = frame(5.26, 0.21, -0.61); solid(false);
      f.box(-3.05, 0, 0.02, 0.07, 0.02, 13.4, '#f4f2ee'); f.box(3.05, 0, 0.02, 0.07, 0.02, 13.4, '#f4f2ee');
      f.box(0, -6.7, 0.02, 6.17, 0.02, 0.07, '#f4f2ee'); f.box(0, 6.7, 0.02, 6.17, 0.02, 0.07, '#f4f2ee');
      f.box(0, -1.98, 0.02, 6.17, 0.02, 0.07, '#f4f2ee'); f.box(0, 1.98, 0.02, 6.17, 0.02, 0.07, '#f4f2ee');
      for (let k = 0; k <= 12; k++) f.box(-3.05 + k * 0.51, 0, 0.85, 0.015, 0.7, 0.015, '#d8d8d2');
      f.box(0, 0, 1.5, 6.2, 0.07, 0.03, '#f4f2ee'); f.box(0, 0, 1.18, 6.2, 0.02, 0.02, '#d8d8d2'); f.box(0, 0, 0.86, 6.2, 0.02, 0.02, '#d8d8d2');
      solid(true); f.box(-3.2, 0, 0, 0.07, 1.62, 0.07, '#4a6a7a', true); f.box(3.2, 0, 0, 0.07, 1.62, 0.07, '#4a6a7a', true); }
    // Food court: the hall (Pixel ground floor + annex, z -102..-142) keeps only
    // interior props against its walls, clear of the door at (43,-127). The
    // roofed coffee kiosk, fest poles, benches and notice board are exterior
    // furniture and live on the terrace south of the annex instead of inside.
    vending(35.2, -124.6, Math.PI); twinBin(52.2, -124.6, Math.PI);
    // East terrace beside the annex (south is the basketball court steps),
    // on its own paving slab so the furniture does not sit on grass.
    { const tf = frame(58.5, -132, 0); solid(false);
      tf.box(0, 0, -0.02, 9.5, 0.09, 13.5, '#b7ae9c');
      tf.box(0, 0, 0.07, 9.5, 0.015, 0.14, '#8f897d'); solid(true); }
    coffeeKiosk(59, -133, Math.PI / 2); notice(55.5, -136.5, Math.PI / 2);
    festRect([[55, -126], [62, -126], [62, -138], [55, -138]]);
    addBench(56, -127.5, Math.PI / 2); addBench(61, -137, -Math.PI / 2);
    cafeSet(57.5, -136, 0.3); cafeSet(60.5, -129.5, -0.2);
    cycleStand(58, -66, 0);
    vending(63, 84, -Math.PI / 2, '#2b5f8a'); twinBin(63, 98, -Math.PI / 2); cycleStand(64, 106, Math.PI / 2);
    // East verge by the Food Point, facing the ground — not in the ring road (was 52,120, on the carriageway).
    addBench(57.6, 111.5, -Math.PI / 2); addBench(52, 155, -Math.PI / 2); twinBin(55, 128, -Math.PI / 2);
    coffeeKiosk(55, 126, -Math.PI / 2);
    // Hostel frontage: props east of the door, clear of the BOYS HOSTEL sign.
    vending(118, -260.5, 0.2, '#2b7a4a'); notice(101, -255.5, 0.2); twinBin(122, -259, 0.2); cycleStand(128, -257, 0.2);
    // MRD frontage: cluster west along the forecourt, facing out over it, clear
    // of the door at (175,-223) it used to block.
    vending(152, -229, -0.3); notice(156.5, -227.5, -0.3); twinBin(148.5, -230, -0.3); cycleStand(144, -231, -0.3);
    notice(34, -64, Math.PI); notice(-71, 6, -Math.PI / 2); addBench(-74, -10, Math.PI / 2);
    // Bus bay shelter on the north drive + one at the campus entrance, gate leaves swung open.
    entrance();
    // Beratena Agrahara foot overbridge on its real OSM polyline (fob.js).
    // No FOB at the PES gate in sources — none built there. (Electronic City
    // station's B-entrance footway bridge is built in metro.js, run 172.)
    footOverbridge();
    ecEastFob();
    linkFob();
    // Beratena Agrahara bus stops (OSM stop nodes 13046007563 west side,
    // 13046007558 east side by the HP pump): shelters on the real spots,
    // clear-searched onto the verge, long axis along Hosur Road.
    shelter(-689, -218, -0.91);
    shelter(-572, -182, -0.91);
    // Konnappana Agrahara bus stops (OSM platform nodes 12030513658 NW side
    // of the HP Avenue junction, 13062091915 SE side; BMTC): the pair
    // serving Electronic City station, shelters on the real spots, long
    // axis along the road, open front facing the carriageway (run 184).
    shelter(-63.9, 611.3, 2.23);
    shelter(-63.4, 676.9, -2.29);
    // Electronic City PESIT College BMTC platform (OSM node 13062011352) on
    // Hosur Road and Konappana Agrahara platform (node 1726116452) on the
    // south Service Road: shelters on the real spots, rot 2.23 puts the
    // long axis along the road with the open front NE to the carriageway
    // (run 207). The Konappana pair's sheltered platform at z 925 is
    // beyond the baked bounds — not built, no map expansion yet.
    shelter(-314.0, 275.3, 2.23);
    shelter(170.2, 832.5, 2.23);
    // Electronic City Metro Parking (OSM node 13070296267, BMRCL motorcycle
    // parking under the station, run 185): board at the strip's SE end
    // facing out over the service road.
    sign('METRO PARKING', -76.4, 587, 2.27, 3.2, 'TWO WHEELERS');
    // HP Avenue / Hosur Road junction signals + mapped street furniture
    // around Electronic City station (signals.js, OSM run 171/202): the
    // junction is signalised in real life and had no signals in game.
    for (const s of EC_SIGNALS) trafficSignal(s);
    ecPedestrian();
    roadside();
    // NICE Road toll booths south-west of Beratena Agrahara (toll.js, OSM
    // run 171/203): cabins under the baked canopies, which stood empty.
    for (const t of NICE_TOLLS) tollBooth(t);
    // NICE Road high-mast lamps at their OSM nodes (highmast.js, run 216).
    for (const m of HIGH_MASTS) highMast(m);
    // Landmark leftovers (landmarks.js, run 220).
    waterTower();
    for (const pg of EC_PLAYGROUNDS) playground(pg);
    trunkFence();
    // Transmission lines over the campus (power.js, OSM run 171/205):
    // 220 kV across PESU EC, 66 kV across the north — neither existed.
    powerLines();
    // VRR Nest Amphitheater tiers on the OSM fan polygon (run 208).
    amphitheatre();
    eastGate();
    for (const g of GATES) compoundGate(g);
    adColumn();
    shelter(...EC_FURNITURE.shelter);
    cycleStand(...EC_FURNITURE.yulu);
    sign('YULU', EC_FURNITURE.yulu[0] + 2.6, EC_FURNITURE.yulu[1] - 1.8, EC_FURNITURE.yulu[2], 1.7);
    for (const [bx, bz, brot] of EC_FURNITURE.benches) addBench(bx, bz, brot);
    { const [wx, wz] = clear('waste-basket', EC_FURNITURE.basket[0], EC_FURNITURE.basket[1], 0, 0.3, 0.3);
      const wy = heightAt(wx, wz);
      solid(true); cyl(batch, wx, wy, wz, 0.3, 0.75, '#4a6a4a', 10); solid(false);
      cyl(batch, wx, wy + 0.68, wz, 0.33, 0.09, '#3a563a', 10); solid(true); }
    // Roshni Pan and Tea Stall, Konappana Agrahara signal (-22,672): the real EC
    // sutta spot — pan/tea stall outside campus where students stand and smoke.
    {
      const [sx, sz] = clear('sutta-stall', -22, 672, 0.65, 2.2, 1.6);
      const sf = frame(sx, sz, 0.65);
      sf.box(0, 0, 0, 4.2, 2.5, 2.6, '#e8ddc8', true);
      sf.box(0, 1.35, 0, 3.8, 1.0, 0.5, '#7a5a3a'); // counter
      // Sign/canopy: life.js stall dressing (boards on 3 faces).
    }
    shelter(8, -63.5, Math.PI); shelter(-198, 292, 0.6); twinBin(-204, 300, 0.6); addBench(-200, 306, 0.6);
    // Painted bus bays on the paved strip between pool and north drive, angled
    // with the drive: the college buses park in these, clear of the carriageway.
    { const bf = frame(5.5, -55.8, -0.158); solid(false);
      for (const v of [-1.75, 1.75]) bf.box(0, v, 0.05, 54, 0.02, 0.16, '#e8e4d8');
      for (let u = -26; u <= 26; u += 13) bf.box(u, 0, 0.05, 0.16, 0.02, 3.5, '#e8e4d8');
      solid(true); }
    // Paved two-wheeler strip on the south kerb of the north drive, under the
    // featured bike row: they park on paving, not on the Pixel lawn.
    { const bf = frame(50, -62.2, -0.158); solid(false);
      bf.box(0, 0, 0, 19, 0.07, 3.6, '#b7ae9c');
      for (let u = -8.5; u <= 8.5; u += 1.7) bf.box(u, 0, 0.075, 0.09, 0.015, 3.2, '#e8e4d8');
      solid(true); }
    for (const [x, z, rot] of [[-228.5, 297.5, 2.36], [-213.5, 315.5, -0.79]]) { const f = frame(x, z, rot);
      for (const dy of [0.35, 1.15, 1.95]) f.box(0, 0, dy, 5.2, 0.07, 0.07, '#4a4440', true);
      for (const u of [-2.5, -1.25, 0, 1.25, 2.5]) f.box(u, 0, 0.2, 0.06, 1.95, 0.06, '#4a4440'); }
    for (let k = 0; k < 6; k++) bollard(70, -24 + k * 10); // parking shed west edge
    cycleStand(72, 66, 0);
    // Guard rails + deck jersey barriers on their OSM lines around the
    // NICE/Hosur interchange (ec-barriers.js, run 231); only the jerseys
    // are layer=1, so only they stand on the deck.
    roadBarriers(EC_GUARD_RAILS, EC_JERSEY, ['jersey']);
    // Rumble strips/humps/table at their OSM nodes (ec-calming.js, run 232).
    ecCalming();
    // Boundary + retaining walls on their OSM lines (ec-walls.js, run 233).
    boundaryLines(EC_WALLS, null, EC_RETAINING);
    // Pitch nets/hoops/goals on their OSM polygons (ec-pitches.js, run 239).
    pitchEquipment(EC_PITCHES);
  }
  if (has('PES Lawn')) { // ---- Ring Road ----
    sign('PES FOOD COURT', -19.3, 106, Math.PI, 4.6);
    sign('SOUTH THINDIES', 136, 74, -Math.PI / 2, 4.4);
    sign('BE BLOCK', -1, -52, 0.71, 3.8);
    sign('MRD BLOCK', 26, -70, -Math.PI / 2, 3.8);
    sign('GOLDEN JUBILEE BLOCK', 38.5, -26, Math.PI, 5.4);
    flagPole(118, -66, -0.5);
    festRect([[-27, 102.5], [-11, 102.5], [-11, 110], [-27, 110]]);
    vending(-24, 106.5, Math.PI); coffeeKiosk(-13.5, 106.5, Math.PI); twinBin(-19, 104.5, Math.PI); notice(-28.5, 106.5, Math.PI);
    vending(135.5, 80, -Math.PI / 2, '#2b7a4a'); twinBin(135.5, 68, -Math.PI / 2); addBench(134, 74, Math.PI / 2);
    atm(0.5, -49, 0.71); notice(3, -46, 0.71); cycleStand(6, -43, 0.71);
    notice(24, -64, -Math.PI / 2); notice(44, -27, Math.PI); cycleStand(48, -29, 0);
    addBench(112, -60, Math.PI); addBench(124, -60, Math.PI); twinBin(118, -58, Math.PI);
    shelter(150, -44, Math.PI);
    // Lawn-corner bollards, nudged out: (104,-56) is a baked bench's exact spot.
    for (const [x, z] of [[102.8, -54.8], [133.2, -54.8], [102.8, -77.2], [133.2, -77.2]]) bollard(x, z);
    // Every OSM barrier=gate node in the RR bounds (gates.js RR_GATES,
    // run 222): entrance cluster open, private leaves shut.
    for (const g of RR_GATES) compoundGate(g);
    // Guard rails + jersey barriers on their OSM lines (rr-barriers.js).
    roadBarriers(RR_GUARD_RAILS, RR_JERSEY, ['guard-rail', 'jersey']);
    // Fountains, globe, murals, gazebos, big shelter (rr-features.js).
    rrFeatures();
    // Boundary wall + chain-link fence east of NICE, and the two toll
    // cabins under the baked NICE canopy (rr-boundary.js, run 226).
    boundaryLines([RR_WALL], [RR_CHAIN_LINK], null);
    for (const t of RR_TOLLS) tollBooth(t);
    // Entrance steps on their OSM lines (rr-steps.js, run 235).
    rrSteps();
    // Open Air Theatre tiers on their OSM polygon (rr-oat.js, run 236).
    rrOat();
    // Pase soccer goals on their OSM pitch polygon (rr-pitches.js, run 246).
    pitchEquipment(RR_PITCHES);
  }
  PHYS = phys;
  return { signs, bulbs, wires, flag, glow, lamps: extraLamps };
}

/** The PES flag: terracotta cloth with the name in white, waving in the vertex shader off ENV time. */
function pesFlag([x, y, z, rot]) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 320;
  const c = cv.getContext('2d');
  c.fillStyle = '#c4673f'; c.fillRect(0, 0, 512, 320);
  c.fillStyle = '#f4f2ee'; c.fillRect(0, 238, 512, 26);
  c.font = "800 150px 'JetBrains Mono', ui-monospace, monospace"; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('PES', 256, 128);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mat = new THREE.MeshLambertMaterial({ map: tex });
  mat.customProgramCacheKey = () => 'pes-flag';
  mat.onBeforeCompile = sh => {
    sh.uniforms.uTime = ENV.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float fw = clamp(position.x / 2.7, 0.0, 1.0);
        transformed.z += sin(fw * 7.0 - uTime * 7.0) * 0.17 * fw;
        transformed.y += sin(fw * 5.0 - uTime * 5.3) * 0.06 * fw;`);
  };
  const geo = new THREE.PlaneGeometry(2.7, 1.65, 16, 8).translate(1.35, -0.83, 0);
  mat.transparent = false; mat.depthWrite = true; mat.side = THREE.FrontSide;
  const m = new THREE.Group();
  const front = new THREE.Mesh(geo, mat); front.position.z = 0.035;
  // The back face is its own plane turned around, so PES reads correctly from both sides of the pole
  // (a single DoubleSide plane mirrors the lettering — visible from spawn). The
  // faces sit 7 cm apart: at 1.2 cm they z-fought into a translucent slab.
  const backGeo = new THREE.PlaneGeometry(2.7, 1.65, 16, 8).rotateY(Math.PI).translate(1.35, -0.83, 0);
  const back = new THREE.Mesh(backGeo, mat); back.position.z = -0.035;
  m.add(front, back);
  m.position.set(x, y, z); m.rotation.y = rot; m.name = 'pes-flag';
  m.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return m;
}
