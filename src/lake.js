import * as THREE from 'three';
import { roadClearance } from './world/placement.js';

// Lake life (run 69, god mandate: world expansion + animals as residents).
//
// The baked world already reaches the neighbourhood lakes — Beratena
// Agrahara, Doddathogur and Komapana Agrahara around EC, Hosakerahalli
// beyond RR — but they were blue polygons nobody visited. Bengaluru
// lakes are not scenery; they are where the neighbourhood breathes:
// walkers doing their rounds at dawn and dusk, egrets working the
// shallows, a pond heron pretending to be a stone, kites riding the
// noon thermals, bats stitching the dusk, and one birdwatcher who has
// been coming every morning for eleven years and will happily tell you
// what you are looking at. Come quietly and the birds stay; charge in
// and the whole shore lifts, circles, and settles somewhere else —
// that is the lake teaching you manners.
//
// Everything anchors to the real baked lake polygons: walkers follow
// the shoreline, waders stand in the shallows inside it, the watcher
// stands on the shore nearest campus. Species keep real hours; your
// life list persists. Simulated only near the player.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerpAngle = (a, b, t) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
  return a + d * clamp(t, 0, 1);
};

export const LAKES = {
  ec: [
    { place: 'Beratena Agrahara Lake', main: true, watcher: 'Kamala aunty · birdwatcher' },
    { place: 'Doddathogur Lake' },
    { place: 'Komapana Agrahara Lake' },
  ],
  rr: [
    { place: 'Hosakerahalli Lake', main: true, watcher: 'Rao sir · birdwatcher' },
  ],
};

// Real lake birds, real hours. [from, to) in game hours; wraps past midnight.
export const SPECIES = [
  { id: 'egret', name: 'Little egret', from: 5.5, to: 19, fact: 'Black legs, yellow feet — it wiggles those feet to stir up fish. Fashion and fishing in one.' },
  { id: 'pond-heron', name: 'Indian pond heron', from: 5.5, to: 19.5, fact: 'Looks like a brown stone until it flies, then — white wings, total transformation. The lake\'s best disguise.' },
  { id: 'kingfisher', name: 'White-throated kingfisher', from: 6, to: 10, fact: 'That electric blue flash and the laughing call. It hunts frogs and lizards as happily as fish.' },
  { id: 'cormorant', name: 'Little cormorant', from: 6, to: 18, fact: 'Dives for fish, then stands with wings spread to dry — its feathers are not waterproof, by design.' },
  { id: 'moorhen', name: 'Common moorhen', from: 6.5, to: 18.5, fact: 'Black hen with a red-and-yellow bill, picking through the reeds like it owns the shoreline. It does.' },
  { id: 'kite', name: 'Black kite', from: 9.5, to: 17.5, fact: 'Forked tail, lazy circles on the noon thermal. Bengaluru\'s sky is never without one.' },
  { id: 'stork', name: 'Painted stork', from: 16.5, to: 19.5, fact: 'Pink-tinged wings, down-curved yellow bill, sweeping the shallows side to side. A visitor worth the walk.' },
  { id: 'bat', name: 'Indian flying fox', from: 18.3, to: 20.5, fact: 'Not a bird at all — a fruit bat the size of a small dog, commuting out over the water at dusk.' },
];
const presentAt = h => SPECIES.filter(s => s.from <= s.to ? (h >= s.from && h < s.to) : (h >= s.from || h < s.to));

const WALKER_LINES = [
  'Two rounds done, one to go. The lake keeps count so I don\'t have to.',
  'Egret count is up this week. Good water, good fish.',
  'Walk slow near the shore, the herons startle easy.',
  'Sunset from the bund is the best seat in Electronic City. Free, too.',
  'My doctor said walk. The lake said walk here. Both were right.',
];
const WATCHER_LINES = [
  'Eleven years I have come to this shore. The birds know my footsteps now.',
  'Patience is the whole trick. Sit, wait, and the lake performs.',
  'That heron has fished the same corner all season. We are colleagues.',
  'Bring a notebook next time. A list makes you look twice as carefully.',
];

function buildPerson(rnd, bright = false) {
  const shirts = bright ? ['#c96a2e', '#2e7a6b', '#a03a5a'] : ['#7a4a6b', '#2e5f8a', '#3f6b4f', '#a03a3a', '#c4a06a', '#44506b'];
  const skins = ['#8d5a3b', '#a06a42', '#6e452a', '#b57e52'];
  const shirt = new THREE.MeshLambertMaterial({ color: shirts[(rnd() * shirts.length) | 0] });
  const pants = new THREE.MeshLambertMaterial({ color: ['#2a2a33', '#3a3f4a', '#e8e2d4'][(rnd() * 3) | 0] });
  const skin = new THREE.MeshLambertMaterial({ color: skins[(rnd() * skins.length) | 0] });
  const hair = new THREE.MeshLambertMaterial({ color: bright ? '#cfc8bd' : '#1a1412' });
  const g = new THREE.Group();
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.58, 0.22), shirt);
  torso.position.y = 1.18; torso.castShadow = true; g.add(torso);
  const headG = new THREE.Group(); headG.position.y = 1.58; g.add(headG);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 9, 7), skin);
  head.position.y = 0.1; head.castShadow = true; headG.add(head);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.135, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.55), hair);
  cap.position.y = 0.12; headG.add(cap);
  const limbs = [];
  for (const [x, y, len, mat, w] of [[-0.11, 0.92, 0.88, pants, 0.13], [0.11, 0.92, 0.88, pants, 0.13],
                                     [-0.26, 1.42, 0.62, shirt, 0.09], [0.26, 1.42, 0.62, shirt, 0.09]]) {
    const hip = new THREE.Group(); hip.position.set(x, y, 0);
    const limb = new THREE.Mesh(new THREE.BoxGeometry(w, len, w), mat);
    limb.position.y = -len / 2; limb.castShadow = true; hip.add(limb); g.add(hip); limbs.push(hip);
  }
  return { group: g, headG, legs: [limbs[0], limbs[1]], arms: [limbs[2], limbs[3]] };
}

function buildBird(kind) {
  // kind: egret (white, long neck/legs) | heron (brown) | kite (dark, broad wings) | bat
  const col = { egret: '#f4f1e8', heron: '#8a6f4d', kite: '#4a3a2c', bat: '#2e2620' }[kind];
  const mat = new THREE.MeshLambertMaterial({ color: col });
  const dark = new THREE.MeshLambertMaterial({ color: '#241d16' });
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 9, 7), mat);
  body.scale.set(0.8, 0.75, 1.5); body.castShadow = true; g.add(body);
  const neck = new THREE.Group(); neck.position.set(0, 0.06, 0.2); g.add(neck);
  const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, kind === 'egret' ? 0.42 : 0.22, 6), mat);
  neckMesh.position.y = (kind === 'egret' ? 0.42 : 0.22) / 2; neck.add(neckMesh);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), mat);
  head.position.y = kind === 'egret' ? 0.46 : 0.26; neck.add(head);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.2, 6),
    new THREE.MeshLambertMaterial({ color: kind === 'egret' ? '#1a1a1a' : '#c9a227' }));
  beak.rotation.x = Math.PI / 2; beak.position.set(0, head.position.y, 0.14); neck.add(beak);
  const wings = [];
  for (const s of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(s * 0.1, 0.08, 0);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(kind === 'kite' || kind === 'bat' ? 0.85 : 0.55, 0.02, 0.3), mat);
    wing.position.x = s * (kind === 'kite' || kind === 'bat' ? 0.45 : 0.3);
    wing.castShadow = true; hip.add(wing); g.add(hip); wings.push(hip);
    hip.rotation.z = s * 1.25; // folded against the body until flight
  }
  const legs = [];
  if (kind === 'egret' || kind === 'heron') {
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.5, 5), dark);
      leg.position.set(s * 0.06, -0.32, 0); g.add(leg); legs.push(leg);
    }
  }
  return { group: g, neck, wings, legs };
}

export function createLake(deps) {
  const { scene, world, player, spatial, api, state, save, say, dialogue, banner,
    openPanel, closePanel, sound, getHour } = deps;
  const campusId = api.campus === 'rr' ? 'rr' : 'ec';
  let seed = campusId === 'rr' ? 424243 : 1717;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  state.lake ??= { seen: {}, watches: 0, dawns: 0, lastDawn: '' };
  const hour = () => getHour?.() ?? 10;
  const speciesNow = () => presentAt(hour());
  // Walkers keep Bengaluru hours: dawn and dusk rounds, thin at noon, none at night.
  const walkerFrac = () => { const h = hour();
    if (h >= 5.5 && h < 9) return 1;
    if (h >= 16.5 && h < 20) return 1;
    if (h >= 9 && h < 16.5) return 0.35;
    return 0; };

  const lakes = [], walkers = [], waders = [], skyBirds = [];
  let watcher = null;
  // Shore geometry must be repaired against the real bake (run 70): a
  // concave lake (Doddathogur) puts naive radial shore points in the
  // water and shallows on dry land, and chords cut through buildings
  // (Komapana). Points are pushed out / pulled in until they sit where
  // walkers and egrets belong; bad chords get a repaired midpoint.
  const inPoly = (x, z, pts) => { let c = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, zi] = pts[i], [xj, zj] = pts[j];
      if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
    } return c; };
  const bldgs = (world.buildings ?? []).filter(b => b.pts?.length > 2).map(b => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of b.pts) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
    return { pts: b.pts, x0, z0, x1, z1 };
  });
  const inBuilding = (x, z) => bldgs.some(b =>
    x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && inPoly(x, z, b.pts));
  const spawn = world.spawn ?? { x: 0, z: 0 };
  for (const def of LAKES[campusId]) {
    const place = (world.places ?? []).find(p => p.name === def.place);
    if (!place?.pts?.length) continue;
    const pts = place.pts;
    let cx = 0, cz = 0;
    for (const q of pts) { cx += q[0]; cz += q[1]; }
    cx /= pts.length; cz /= pts.length;
    // Shore loop just outside the water polygon; shallows just inside it.
    const dryLand = (x, z) => !inPoly(x, z, pts) && !inBuilding(x, z) &&
      (!world.roads?.length || roadClearance(world, x, z).clearance >= 0.2);
    const repairOut = (x, z) => {
      const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz) || 1;
      for (let r = 3.5; r <= 30; r += 1.5) {
        const px = x + dx / d * r, pz = z + dz / d * r;
        if (dryLand(px, pz)) return { x: px, z: pz };
      }
      return null;
    };
    let shore = pts.map(([x, z]) => repairOut(x, z)).filter(Boolean);
    // Chords between valid points can still cut water or a building
    // corner (Komapana shore sheds): insert a detour point whose own
    // sub-chords walk dry, searched perpendicular to the chord first.
    const chordBad = (p, q) => {
      for (let t = 0.1; t < 1; t += 0.1) {
        const x = p.x + (q.x - p.x) * t, z = p.z + (q.z - p.z) * t;
        if (inPoly(x, z, pts) || inBuilding(x, z)) return true;
      }
      return false;
    };
    for (let pass = 0; pass < 8; pass++) {
      const next = []; let inserted = false;
      shore.forEach((p, i) => {
        next.push(p);
        const q = shore[(i + 1) % shore.length];
        if (!chordBad(p, q)) return;
        const mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2;
        const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 1;
        const cands = [];
        for (const r of [3, 5, 7, 9, 12, 16, 22])
          for (const sgn of [1, -1])
            cands.push({ x: mx - dz / d * r * sgn, z: mz + dx / d * r * sgn });
        for (let r = 3; r <= 18; r += 3)
          for (let k = 0; k < 12; k++) {
            const a = k / 12 * Math.PI * 2;
            cands.push({ x: mx + Math.sin(a) * r, z: mz + Math.cos(a) * r });
          }
        const mid = cands.find(c => dryLand(c.x, c.z) &&
          Math.hypot(c.x - p.x, c.z - p.z) > 2 && Math.hypot(c.x - q.x, c.z - q.z) > 2 &&
          !chordBad(p, c) && !chordBad(c, q));
        if (mid) { next.push(mid); inserted = true; }
      });
      shore = next;
      if (!inserted) break;
    }
    const shallows = pts.map(([x, z]) => {
      const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz) || 1;
      for (let r = 2.5; r <= 26; r += 1.5) {
        const px = x - dx / d * r, pz = z - dz / d * r;
        if (inPoly(px, pz, pts)) return { x: px, z: pz };
      }
      return null;
    }).filter(Boolean);
    if (shore.length < 3 || !shallows.length) continue;
    const group = new THREE.Group(); group.name = `lake:${def.place}`;
    scene.add(group);
    const lake = { ...def, cx, cz, shore, shallows, group,
      radius: Math.max(...pts.map(([x, z]) => Math.hypot(x - cx, z - cz))) };
    lakes.push(lake);
    const nWalk = def.main ? 6 : 4;
    for (let i = 0; i < nWalk; i++) {
      const parts = buildPerson(rnd);
      const idx = Math.floor(rnd() * shore.length);
      group.add(parts.group);
      walkers.push({ ...parts, lake, idx, dir: rnd() < 0.5 ? 1 : -1,
        x: shore[idx].x, z: shore[idx].z, y: 0, yaw: 0, phase: rnd() * 6.28,
        speed: 1.15 + rnd() * 0.5, n: i, total: nWalk, pauseT: 0 });
    }
    // Wading flock in the shallows: egrets and pond herons working the edge.
    const nWade = def.main ? 8 : 5;
    for (let i = 0; i < nWade; i++) {
      const kind = i % 3 === 2 ? 'heron' : 'egret';
      const parts = buildBird(kind);
      const idx = Math.floor((i / nWade) * shallows.length + rnd() * 3) % shallows.length;
      group.add(parts.group);
      waders.push({ ...parts, lake, kind, idx, x: shallows[idx].x, z: shallows[idx].z, y: 0,
        hx: shallows[idx].x, hz: shallows[idx].z,
        yaw: rnd() * 6.28, phase: rnd() * 6.28, mode: 'wade', t: 0, ang: 0, tx: 0, tz: 0 });
    }
    // Sky residents: kites on the noon thermal, flying foxes at dusk.
    for (let i = 0; i < 2; i++) {
      const parts = buildBird('kite'); group.add(parts.group);
      skyBirds.push({ ...parts, lake, kind: 'kite', ang: rnd() * 6.28, r: 45 + rnd() * 35,
        h: 34 + rnd() * 16, speed: 0.05 + rnd() * 0.02, phase: rnd() * 6.28 });
    }
    for (let i = 0; i < 4; i++) {
      const parts = buildBird('bat'); group.add(parts.group);
      skyBirds.push({ ...parts, lake, kind: 'bat', ang: rnd() * 6.28, r: 25 + rnd() * 30,
        h: 9 + rnd() * 7, speed: 0.22 + rnd() * 0.1, phase: rnd() * 6.28 });
    }
    if (def.main) {
      // The watcher stands on the shore nearest campus, facing the water.
      let bi = 0, bd = Infinity;
      shore.forEach((p, i) => { const d = Math.hypot(p.x - spawn.x, p.z - spawn.z);
        if (d < bd) { bd = d; bi = i; } });
      const at = shore[bi];
      const parts = buildPerson(rnd, true);
      const yaw = Math.atan2(cx - at.x, cz - at.z);
      parts.group.position.set(at.x, spatial.groundAt(at.x, at.z), at.z);
      parts.group.rotation.y = yaw;
      group.add(parts.group);
      // Binoculars on a strap, raised now and then.
      const bin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.07),
        new THREE.MeshLambertMaterial({ color: '#23262b' }));
      bin.position.set(0, 1.32, 0.17); parts.group.add(bin);
      watcher = { ...parts, lake, x: at.x, z: at.z, y: spatial.groundAt(at.x, at.z),
        yaw, name: def.watcher, raiseT: 4 };
    }
  }

  const distToShore = (lake, x, z) => {
    let d = Infinity;
    for (const p of lake.shore) d = Math.min(d, Math.hypot(p.x - x, p.z - z));
    return d;
  };
  const nearLake = () => lakes.find(l => distToShore(l, player.pos.x, player.pos.z) < 26) ?? null;
  let watchCd = 0;

  // kind: 'watcher' (a person at arm's length — high F priority) or
  // 'shore' (an ambient zone — yields to students/shops/givers, run 70).
  function nearest(kind) {
    if (player.vehicle || player.flying || player.seat) return null;
    const h = hour();
    if (kind !== 'shore' && watcher && h >= 5.5 && h < 19.5 &&
        Math.hypot(watcher.x - player.pos.x, watcher.z - player.pos.z) < 3.4 &&
        Math.abs(watcher.y - player.pos.y) < 2.5) return { kind: 'watcher', d: 0 };
    if (kind !== 'watcher' && watchCd <= 0 && speciesNow().length && !player.swimming) {
      const lake = nearLake();
      if (lake && distToShore(lake, player.pos.x, player.pos.z) < 7 &&
          Math.abs(player.pos.y - spatial.groundAt(player.pos.x, player.pos.z)) < 3.5)
        return { kind: 'shore', lake, d: 1 };
    }
    return null;
  }

  function logSighting(withWatcher = false) {
    const lake = withWatcher ? watcher?.lake : nearLake();
    if (!lake) return false;
    const now = speciesNow();
    if (!now.length) {
      dialogue(lake.place, 'The lake is asleep. The birds keep office hours — dawn and dusk are the show.', 4);
      return true;
    }
    // Prefer a bird you have never logged; otherwise the shore's regulars.
    const unseen = now.filter(s => !state.lake.seen[s.id]);
    const pick = unseen.length ? unseen[(rnd() * unseen.length) | 0] : now[(rnd() * now.length) | 0];
    watchCd = 25;
    if (api.rewardsOff?.()) {
      dialogue(pick.name, `${pick.fact} (Rewards paused — not logged in your life list.)`, 5);
      sound?.blip?.('talk'); return true;
    }
    const first = !state.lake.seen[pick.id];
    state.lake.seen[pick.id] = (state.lake.seen[pick.id] ?? 0) + 1;
    state.lake.watches++;
    const total = Object.keys(state.lake.seen).length;
    dialogue(withWatcher ? watcher.name.split(' ·')[0] : pick.name,
      first ? `New for your life list: ${pick.name}. ${pick.fact}`
            : `${pick.name}, again — an old friend by now. ${pick.fact}`, 5.5);
    if (first) banner?.(`Life list ${total}/${SPECIES.length} · ${pick.name}`);
    api.gainXp?.(first ? 8 : 2, 'lake birdwatching');
    sound?.blip?.(first ? 'cash' : 'talk'); save(); api.refreshHud?.(true);
    return true;
  }

  function openWatcher() {
    if (!watcher) return false;
    const esc = api.esc ?? (s => s);
    const now = speciesNow();
    const seen = Object.keys(state.lake.seen).length;
    const rows = SPECIES.map(s => {
      const here = now.includes(s), got = state.lake.seen[s.id];
      return `<button disabled><span>${got ? '✓' : '·'} ${esc(s.name)}<br><small>${got ? `seen ${got}×` : 'not yet'} · ${here ? 'about now' : `best ${Math.floor(s.from)}:${String(Math.round((s.from % 1) * 60)).padStart(2, '0')}–${Math.floor(s.to)}:${String(Math.round((s.to % 1) * 60)).padStart(2, '0')}`}</small></span></button>`;
    }).join('');
    openPanel('lake', `
      <h3>${esc(watcher.lake.place)}</h3>
      <p class="gp-sub">${esc(watcher.name)} · your life list ${seen}/${SPECIES.length} · ${state.lake.watches} watches · ${state.lake.dawns} dawn choruses</p>
      <button data-lake-watch><span>Watch through her binoculars<br><small>${now.length ? `about now: ${now.map(s => esc(s.name)).join(', ')}` : 'nothing about — come at dawn or dusk'}</small></span><span><small>1</small></span></button>
      <button data-lake-ask><span>Ask about the lake</span><span><small>2</small></span></button>
      ${rows}
      <button data-close><span>Leave quietly</span><small>Esc</small></button>
      <p class="gp-note">Walk slow near the shore — charge in and the whole flock lifts. Dawn (5:45–7:15) is the chorus.</p>`);
    const panel = typeof document !== 'undefined' ? document.querySelector('.gp-panel') : null;
    if (panel) panel.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.close != null) { closePanel(); return; }
      if (b.dataset.lakeWatch != null) { closePanel(); logSighting(true); }
      if (b.dataset.lakeAsk != null) dialogue(watcher.name.split(' ·')[0],
        WATCHER_LINES[(rnd() * WATCHER_LINES.length) | 0], 4.5);
    };
    dialogue(watcher.name.split(' ·')[0], 'Shh — come, stand here. See the white one working the edge?', 3.6);
    return true;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (api.panelKind !== 'lake') return;
    if (e.code === 'Digit1') { closePanel(); logSighting(true); }
    if (e.code === 'Digit2') dialogue(watcher.name.split(' ·')[0],
      WATCHER_LINES[(rnd() * WATCHER_LINES.length) | 0], 4.5);
  });

  function interact() {
    const hit = nearest();
    if (!hit) return false;
    return hit.kind === 'watcher' ? openWatcher() : logSighting(false);
  }

  function flush(lake) {
    for (const b of waders) {
      if (b.lake !== lake || b.mode !== 'wade') continue;
      b.mode = 'fly'; b.t = 14 + rnd() * 10;
      b.ang = Math.atan2(b.x - lake.cx, b.z - lake.cz);
      const idx = Math.floor(rnd() * lake.shallows.length);
      b.tx = lake.shallows[idx].x; b.tz = lake.shallows[idx].z;
    }
  }

  let lineCd = 30;
  function update(dt, mode) {
    watchCd = Math.max(0, watchCd - dt);
    lineCd = Math.max(0, lineCd - dt);
    const px = player.pos.x, pz = player.pos.z, h = hour();
    const frac = walkerFrac();
    for (const lake of lakes) {
      const near = Math.hypot(lake.cx - px, lake.cz - pz) < lake.radius + 190;
      lake.group.visible = near; lake.near = near;
    }
    // Dawn chorus: be at the main lake as the light comes up, once a day.
    const main = lakes.find(l => l.main);
    if (main && mode === 'play' && h >= 5.75 && h < 7.25 && !player.vehicle &&
        !api.zombie?.active && !api.missions?.active && !api.panelOpen) {
      const day = new Date().toDateString();
      if (state.lake.lastDawn !== day && distToShore(main, px, pz) < 30 &&
          !api.rewardsOff?.()) {
        state.lake.lastDawn = day;
        {
          state.lake.dawns++;
          banner?.(`Dawn chorus · ${main.place}`);
          dialogue(main.place, 'Egrets lifting off the mist, a kingfisher laughing somewhere, the whole shore waking at once. This is why people live by lakes.', 6);
          api.gainXp?.(8, 'dawn chorus'); save();
        }
      }
    }
    if (watcher) {
      const awake = h >= 5.5 && h < 19.5;
      watcher.group.visible = awake && watcher.lake.group.visible;
      if (awake && watcher.lake.near) {
        watcher.raiseT -= dt;
        const raised = (watcher.raiseT % 9) > 6; // binoculars up a third of the time
        watcher.arms[0].rotation.x = watcher.arms[1].rotation.x = raised ? -1.25 : -0.15;
        watcher.headG.rotation.y = Math.sin(performance.now() / 2600) * 0.4;
      }
    }
    for (const w of walkers) {
      const active = w.n < Math.ceil(w.total * frac);
      w.group.visible = active && w.lake.group.visible;
      if (!active || !w.lake.near || mode !== 'play') continue;
      const shore = w.lake.shore;
      const target = shore[((w.idx + w.dir) % shore.length + shore.length) % shore.length];
      const dx = target.x - w.x, dz = target.z - w.z, dist = Math.hypot(dx, dz);
      // Step aside for a fast vehicle on the bund road, like everyone.
      const v = player.vehicle;
      let dodge = null;
      if (v && Math.abs(v.v ?? 0) > 4) {
        const vx = w.x - v.x, vz = w.z - v.z, vd = Math.hypot(vx, vz);
        if (vd < 7 && vd > 0.01) dodge = { x: vx / vd, z: vz / vd };
      }
      if (dodge) {
        w.x += dodge.x * dt * 2.4; w.z += dodge.z * dt * 2.4;
        w.yaw = lerpAngle(w.yaw, Math.atan2(dodge.x, dodge.z), dt * 6);
        w.phase += dt * 7;
      } else if (dist < 1.2) {
        w.idx = ((w.idx + w.dir) % shore.length + shore.length) % shore.length;
      } else {
        w.x += dx / dist * w.speed * dt; w.z += dz / dist * w.speed * dt;
        w.yaw = lerpAngle(w.yaw, Math.atan2(dx, dz), dt * 4);
        w.phase += dt * (2 + w.speed * 3.2);
      }
      w.y = spatial.groundAt(w.x, w.z);
      const swing = 0.5;
      w.legs[0].rotation.x = Math.sin(w.phase) * swing;
      w.legs[1].rotation.x = -Math.sin(w.phase) * swing;
      w.arms[0].rotation.x = -Math.sin(w.phase) * swing * 0.7;
      w.arms[1].rotation.x = Math.sin(w.phase) * swing * 0.7;
      w.group.position.set(w.x, w.y + Math.abs(Math.sin(w.phase)) * 0.03, w.z);
      w.group.rotation.y = w.yaw;
      if (lineCd <= 0 && mode === 'play' && !api.panelOpen && !api.zombie?.active && !api.missions?.active &&
          !api.story?.scene && !api.lunch?.active && !api.dating?.active &&
          Math.hypot(w.x - px, w.z - pz) < 6) {
        dialogue('Lake walker', WALKER_LINES[(rnd() * WALKER_LINES.length) | 0], 3.6);
        lineCd = 35 + rnd() * 30;
      }
    }
    // Waders: peck in the shallows; flush if you charge the shore.
    const pv = player.vehicle;
    const pSpeed = pv ? Math.abs(pv.v ?? 0)
      : Math.hypot(player.vel?.x ?? 0, player.vel?.z ?? 0);
    // Gaits (player.js BODY): sneak 1.4, walk 2.6, sprint 6.4. Walking
    // the bund must keep the flock; only a sprint charge lifts it.
    const wadersAwake = h >= 5.5 && h < 19.5;
    for (const lake of lakes) {
      if (!lake.near || mode !== 'play' || !wadersAwake) continue;
      const dShore = distToShore(lake, px, pz);
      if ((dShore < 4 && pSpeed > 3.4) || (dShore < 9 && pSpeed > 5.2) || (pv && dShore < 14 && pSpeed > 8))
        flush(lake);
    }
    for (const b of waders) {
      const awake = h >= 5.5 && h < 19.5;
      b.group.visible = awake && b.lake.group.visible;
      if (!awake || !b.lake.near || mode !== 'play') continue;
      b.phase += dt;
      if (b.mode === 'wade') {
        b.y = spatial.groundAt(b.x, b.z) + 0.55;
        b.neck.rotation.x = 0.55 + Math.sin(b.phase * 1.6) * 0.5; // pecking the shallows
        b.wings[0].rotation.z = 1.25; b.wings[1].rotation.z = -1.25;
        if (rnd() < dt * 0.02) b.yaw += (rnd() - 0.5) * 1.6;
        // Leashed to its shallows: drift is a stroll, not a migration.
        if (Math.hypot(b.hx - b.x, b.hz - b.z) > 5)
          b.yaw = lerpAngle(b.yaw, Math.atan2(b.hx - b.x, b.hz - b.z), dt * 0.8);
        b.x += Math.sin(b.yaw) * dt * 0.12; b.z += Math.cos(b.yaw) * dt * 0.12;
      } else {
        b.t -= dt;
        b.ang += dt * 0.16;
        const r = Math.max(18, b.lake.radius * 0.45);
        const cxp = b.lake.cx + Math.sin(b.ang) * r, czp = b.lake.cz + Math.cos(b.ang) * r;
        const tx = b.t > 4 ? cxp : b.tx, tz = b.t > 4 ? czp : b.tz;
        const ty = spatial.groundAt(b.lake.cx, b.lake.cz) + (b.t > 4 ? 13 : 0.55);
        const dx = tx - b.x, dz = tz - b.z, dist = Math.hypot(dx, dz) || 1;
        const sp = Math.min(11, 3 + dist * 0.25);
        b.x += dx / dist * sp * dt; b.z += dz / dist * sp * dt;
        b.y += clamp(ty - b.y, -dt * 3.2, dt * 3.2);
        b.yaw = lerpAngle(b.yaw, Math.atan2(dx, dz), dt * 2.5);
        b.neck.rotation.x = -0.25;
        const flap = Math.sin(b.phase * 9) * 0.75;
        b.wings[0].rotation.z = flap; b.wings[1].rotation.z = -flap;
        if (b.t <= 0 && Math.hypot(b.tx - b.x, b.tz - b.z) < 2.5) { b.mode = 'wade'; b.hx = b.tx; b.hz = b.tz; b.y = spatial.groundAt(b.x, b.z) + 0.55; }
        else if (b.t <= -20) { b.mode = 'wade'; b.x = b.tx; b.z = b.tz; b.hx = b.tx; b.hz = b.tz; } // never stuck in the sky
      }
      b.group.position.set(b.x, b.y, b.z);
      b.group.rotation.y = b.yaw;
    }
    for (const b of skyBirds) {
      const awake = b.kind === 'kite' ? (h >= 9.5 && h < 17.5) : (h >= 18.3 && h < 20.5);
      b.group.visible = awake && b.lake.group.visible;
      if (!awake || !b.lake.near || mode !== 'play') continue;
      b.ang += dt * b.speed * (b.kind === 'bat' ? 2.2 : 1);
      b.phase += dt;
      const x = b.lake.cx + Math.sin(b.ang) * b.r, z = b.lake.cz + Math.cos(b.ang) * b.r;
      const y = spatial.groundAt(b.lake.cx, b.lake.cz) + b.h +
        Math.sin(b.phase * (b.kind === 'bat' ? 2.6 : 0.5)) * (b.kind === 'bat' ? 2.2 : 1.4);
      b.group.position.set(x, y, z);
      b.group.rotation.y = b.ang + Math.PI / 2;
      const flap = b.kind === 'bat' ? Math.sin(b.phase * 11) * 0.8 : Math.sin(b.phase * 1.8) * 0.14 - 0.08;
      b.wings[0].rotation.z = flap; b.wings[1].rotation.z = -flap;
    }
  }

  function pushOut(pos, r = 0.35) {
    const bodies = [];
    if (watcher?.group.visible) bodies.push([watcher.x, watcher.z, watcher.y, 0.32]);
    for (const w of walkers) if (w.group.visible) bodies.push([w.x, w.z, w.y, 0.32]);
    for (const [bx, bz, by, br] of bodies) {
      if (Math.abs((pos.y ?? by) - by) > 2.2) continue;
      const dx = pos.x - bx, dz = pos.z - bz, d = Math.hypot(dx, dz), min = br + r;
      if (d >= min) continue;
      const nx = d > 0.01 ? dx / d : 1, nz = d > 0.01 ? dz / d : 0;
      pos.x = bx + nx * min; pos.z = bz + nz * min;
    }
  }

  function diaryHtml() {
    const esc = api.esc ?? (s => s);
    const seen = Object.keys(state.lake.seen).length;
    const now = speciesNow();
    const main = lakes.find(l => l.main);
    if (!main) return '';
    return `<p class="gp-note">Lake life · ${esc(main.place)}: life list ${seen}/${SPECIES.length}, ${state.lake.dawns} dawn choruses. ${now.length ? `About now: ${now.map(s => esc(s.name)).join(', ')}.` : 'Birds keep dawn and dusk hours.'} ${esc(watcher?.name ?? '')} knows every one of them.</p>`;
  }

  return {
    update, nearest, interact, pushOut, diaryHtml, lakes, walkers, waders, skyBirds,
    speciesNow, walkerFrac, logSighting, openWatcher, flush,
    get watcher() { return watcher; },
  };
}
