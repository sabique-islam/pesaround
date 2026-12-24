import * as THREE from 'three';
import { ITEMS } from './shops.js';
import { roadClearance } from './world/placement.js';

// Street life beyond the gate (run 63, god mandate: world expansion —
// "expand outward in real geography... inhabited and playable, not empty
// map filler. Each expansion slice lands a place with life in it: people,
// animals, a reason to go, something to do, a way back.").
//
// The baked world already reaches past the fence — Hosur Road, the two
// Yellow Line stations, the neighbourhood lakes and parks — but nobody
// lived out there. Now the street districts do: a chai stall with a named
// vendor who learns your order at the Beratena Agrahara metro entrance,
// commuters streaming with the peak-hour rhythm at both stations and the
// campus gate, and Lakshmi the cow, who grazes the verge by the entrance
// and ambles across the road when she feels like it while the traffic
// brakes and waits, the way Bengaluru traffic does. Ring Road gets the
// same life at Sutta Galli, the admission gate and Vidyanagara Park,
// where Gowri holds the road instead.
//
// Everything anchors to real baked places; stalls and waypoints are
// searched clear of solids and carriageways at boot, never eyeballed into
// a road. Simulated only near the player, hidden past 170 m.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerpAngle = (a, b, t) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
  return a + d * clamp(t, 0, 1);
};

export const DISTRICTS = {
  ec: [
    { place: 'Beratena Agrahara Metro', kind: 'stall', n: 6, stall: 'Beratena chai stall', vendor: 'Raju · chai anna' },
    { place: 'Electronic City Metro', kind: 'flow', n: 6 },
    { place: 'Campus Entrance', kind: 'gate', n: 4 },
  ],
  rr: [
    { place: 'Sutta Galli Road', kind: 'stall', n: 5, stall: 'Galli chai stall', vendor: 'Manju · chai anna' },
    { place: 'Admission Enquiry', kind: 'gate', n: 4 },
    { place: 'Vidyanagara Park', kind: 'flow', n: 4 },
  ],
};
export const COWS = {
  ec: { name: 'Lakshmi', place: 'Campus Entrance' },
  rr: { name: 'Gowri', place: 'Admission Enquiry' },
};

const COMMUTER_LINES = [
  'Yellow Line is running on time today. Miracles happen.',
  'One chai, then the metro, then the city. Order matters.',
  'Auto anna quoted double. I am walking. Principle.',
  'Hosur Road traffic is a personality test and I am failing.',
  'Gate, chai, metro. The holy trinity of leaving campus.',
  'She crosses when she crosses. We wait. That is the rule.',
];
const VENDOR_LINES = [
  'Kadak chai, less sugar — I remember. Sit, sit.',
  'Metro crowd comes in waves. You came between waves. Lucky.',
  'Bun nippat is fresh. The cow outside approves of nobody, but the buns she tolerates.',
  'Rain or shine, the kettle is on. That is my whole philosophy.',
];

function buildPerson(rnd) {
  const shirts = ['#7a4a6b', '#2e5f8a', '#8a5a2e', '#3f6b4f', '#a03a3a', '#44506b', '#c4a06a', '#5b3a6b'];
  const skins = ['#8d5a3b', '#a06a42', '#6e452a', '#b57e52'];
  const shirt = new THREE.MeshLambertMaterial({ color: shirts[(rnd() * shirts.length) | 0] });
  const pants = new THREE.MeshLambertMaterial({ color: ['#2a2a33', '#3a3f4a', '#4a3a2a'][(rnd() * 3) | 0] });
  const skin = new THREE.MeshLambertMaterial({ color: skins[(rnd() * skins.length) | 0] });
  const hair = new THREE.MeshLambertMaterial({ color: '#1a1412' });
  const g = new THREE.Group();
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.58, 0.22), shirt);
  torso.position.y = 1.18; torso.castShadow = true; g.add(torso);
  const headG = new THREE.Group(); headG.position.y = 1.58; g.add(headG);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 9, 7), skin);
  head.position.y = 0.1; head.castShadow = true; headG.add(head);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.135, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.55), hair);
  cap.position.y = 0.12; headG.add(cap);
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 0.14),
    new THREE.MeshLambertMaterial({ color: ['#23262b', '#6a4a32', '#7a2433'][(rnd() * 3) | 0] }));
  bag.position.set(0, 1.2, -0.2); g.add(bag);
  const limbs = [];
  for (const [x, y, len, mat, w] of [[-0.11, 0.92, 0.88, pants, 0.13], [0.11, 0.92, 0.88, pants, 0.13],
                                     [-0.26, 1.42, 0.62, shirt, 0.09], [0.26, 1.42, 0.62, shirt, 0.09]]) {
    const hip = new THREE.Group(); hip.position.set(x, y, 0);
    const limb = new THREE.Mesh(new THREE.BoxGeometry(w, len, w), mat);
    limb.position.y = -len / 2; limb.castShadow = true; hip.add(limb); g.add(hip); limbs.push(hip);
  }
  return { group: g, headG, legs: [limbs[0], limbs[1]], arms: [limbs[2], limbs[3]] };
}

function buildCow() {
  const coat = new THREE.MeshLambertMaterial({ color: '#e6ddcb' });
  const patch = new THREE.MeshLambertMaterial({ color: '#9c7a54' });
  const dark = new THREE.MeshLambertMaterial({ color: '#3a332a' });
  const g = new THREE.Group();
  const body = new THREE.Group(); g.add(body);
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.62, 12, 9), coat);
  torso.scale.set(0.78, 0.82, 1.55); torso.position.y = 1.12; torso.castShadow = true; body.add(torso);
  const blotch = new THREE.Mesh(new THREE.SphereGeometry(0.4, 9, 7), patch);
  blotch.scale.set(0.85, 0.7, 1.1); blotch.position.set(0.18, 1.28, -0.35); body.add(blotch);
  const hump = new THREE.Mesh(new THREE.SphereGeometry(0.3, 9, 7), coat);
  hump.scale.set(0.8, 0.9, 1); hump.position.set(0, 1.52, 0.55); body.add(hump);
  const headG = new THREE.Group(); headG.position.set(0, 1.32, 1.05); body.add(headG);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), coat);
  skull.scale.set(0.8, 0.95, 1.25); skull.castShadow = true; headG.add(skull);
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6),
    new THREE.MeshLambertMaterial({ color: '#c9a68e' }));
  muzzle.scale.set(0.85, 0.75, 1); muzzle.position.set(0, -0.1, 0.3); headG.add(muzzle);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.13, 7, 5), coat);
    ear.scale.set(1.4, 0.45, 0.7); ear.position.set(s * 0.3, 0.08, -0.02);
    ear.rotation.z = s * -0.5; headG.add(ear);
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.34, 6), dark);
    horn.position.set(s * 0.17, 0.3, -0.05); horn.rotation.z = s * -0.55; headG.add(horn);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5), dark);
    eye.position.set(s * 0.17, 0.05, 0.2); headG.add(eye);
  }
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.07, 7, 6),
    new THREE.MeshLambertMaterial({ color: '#c9a227' }));
  bell.position.set(0, -0.42, 0.12); headG.add(bell);
  const legs = [];
  for (const [lx, lz] of [[-0.3, 0.62], [0.3, 0.62], [-0.3, -0.62], [0.3, -0.62]]) {
    const hip = new THREE.Group(); hip.position.set(lx, 0.85, lz);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.065, 0.85, 7), coat);
    leg.position.y = -0.42; leg.castShadow = true; hip.add(leg); body.add(hip); legs.push(hip);
  }
  const tail = new THREE.Group(); tail.position.set(0, 1.38, -0.95); body.add(tail);
  const tailMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.95, 6), coat);
  tailMesh.position.y = -0.47; tail.add(tailMesh);
  const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 5), dark);
  tuft.position.y = -0.98; tail.add(tuft);
  return { group: g, body, headG, legs, tail };
}

function buildStall() {
  const g = new THREE.Group();
  const wood = new THREE.MeshLambertMaterial({ color: '#7a5c3e' });
  const steel = new THREE.MeshLambertMaterial({ color: '#9aa0a6' });
  const box = (w, h, d, x, y, z, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
  };
  box(2.4, 0.9, 0.9, 0, 0.45, 0, wood);                       // counter
  box(2.5, 0.06, 1.0, 0, 0.93, 0, steel);                     // counter top
  for (const [x, z] of [[-1.15, -0.5], [1.15, -0.5], [-1.15, 0.55], [1.15, 0.55]])
    box(0.06, 2.3, 0.06, x, 1.15, z, wood);                   // canopy poles
  const canopy = box(2.9, 0.05, 1.7, 0, 2.34, 0.02,
    new THREE.MeshLambertMaterial({ color: '#b8433a' }));     // tarpaulin
  canopy.rotation.x = 0.1;
  box(2.2, 0.42, 0.04, 0, 1.95, 0.62,
    new THREE.MeshLambertMaterial({ color: '#f2c230' }));     // sign board
  const kettle = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.34, 10), steel);
  kettle.position.set(-0.7, 1.13, 0.1); kettle.castShadow = true; g.add(kettle);
  const burner = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.14, 10),
    new THREE.MeshLambertMaterial({ color: '#3a3f4a' }));
  burner.position.set(-0.7, 1.0, 0.1); g.add(burner);
  for (let i = 0; i < 5; i++) {                               // glass tumblers in a row
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.028, 0.09, 7),
      new THREE.MeshLambertMaterial({ color: '#d8c9a8' }));
    cup.position.set(0.15 + i * 0.14, 1.0, 0.32); g.add(cup);
  }
  box(0.55, 0.4, 0.55, 1.55, 0.2, 0.25, wood);                // crate
  box(0.45, 0.35, 0.45, -1.55, 0.18, 0.3, wood);
  // Kettle steam: a dozen points rising and fading, only while watched.
  const N = 14, pos = new Float32Array(N * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const steam = new THREE.Points(geo, new THREE.PointsMaterial({
    color: '#ffffff', size: 0.14, transparent: true, opacity: 0.35, depthWrite: false }));
  steam.frustumCulled = false; steam.name = 'street-steam'; g.add(steam);
  return { group: g, steam, steamPos: pos };
}

export function createStreet(deps) {
  const { scene, world, player, crowd, spatial, api, state, save, spend, say, dialogue,
    openPanel, closePanel, place, sound, getHour, traffic } = deps;
  const campusId = api.campus === 'rr' ? 'rr' : 'ec';
  let seed = campusId === 'rr' ? 31337 : 2718;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  state.street ??= { chais: 0, cowBond: 0, cowPets: 0 };
  const hour = () => getHour?.() ?? 10;
  const peak = () => { const h = hour(); return (h >= 7.5 && h < 10.5) || (h >= 16.5 && h < 20.5); };
  const night = () => { const h = hour(); return h >= 23 || h < 5; };
  const activeFrac = () => night() ? 0.25 : peak() ? 1 : 0.65;

  // First clear ground spot in a ring search: off the carriageway, out of
  // solids. Street furniture never sits in the road (the guard-post lesson).
  function clearSpot(cx, cz, r0 = 0, r1 = 34) {
    for (let r = r0; r <= r1; r += 2.5) {
      const steps = r === 0 ? 1 : 12;
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2 + r * 0.7;
        const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
        const y = spatial.groundAt(x, z);
        if (spatial.solidAt?.(x, z, y + 0.5) > 0) continue;
        if (roadClearance(world, x, z).clearance < 0.6) continue;
        const probe = { x, z };
        spatial.collide?.(probe, 0.5, y + 0.1, y + 1.6);
        if (Math.hypot(probe.x - x, probe.z - z) > 0.08) continue;
        return { x, z, y };
      }
    }
    return { x: cx, z: cz, y: spatial.groundAt(cx, cz) };
  }

  const districts = [], commuters = [];
  let stall = null;
  for (const def of DISTRICTS[campusId]) {
    const at = place(def.place);
    if (!at) continue;
    const centre = clearSpot(at.x, at.z, 4);
    const group = new THREE.Group(); group.name = `street:${def.place}`;
    scene.add(group);
    const d = { ...def, at, centre, group, waypoints: [] };
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + rnd();
      d.waypoints.push(clearSpot(centre.x + Math.sin(a) * (8 + rnd() * 9),
        centre.z + Math.cos(a) * (8 + rnd() * 9), 0, 18));
    }
    if (def.kind === 'stall') {
      const parts = buildStall();
      const yaw = Math.atan2(d.waypoints[0].x - centre.x, d.waypoints[0].z - centre.z);
      parts.group.position.set(centre.x, centre.y, centre.z);
      parts.group.rotation.y = yaw;
      group.add(parts.group);
      const front = { x: centre.x + Math.sin(yaw) * 1.6, z: centre.z + Math.cos(yaw) * 1.6 };
      const vendorAt = { x: centre.x - Math.sin(yaw) * 1.1, z: centre.z - Math.cos(yaw) * 1.1 };
      const vendor = crowd?.addVendor?.({ x: vendorAt.x, z: vendorAt.z, facing: yaw,
        place: def.stall, name: def.vendor }) ?? null;
      // The station stall is far from the campus crowd, so conversion can
      // find nobody to convert — then the vendor gets his own body behind
      // the counter rather than an empty stall (probe-caught, run 63).
      let vendorBody = null;
      if (!vendor) {
        vendorBody = buildPerson(rnd);
        vendorBody.group.position.set(vendorAt.x, spatial.groundAt(vendorAt.x, vendorAt.z), vendorAt.z);
        vendorBody.group.rotation.y = yaw;
        group.add(vendorBody.group);
      }
      stall = { ...d, ...parts, yaw, front, vendor, vendorBody, vendorName: def.vendor, name: def.stall };
      d.stall = stall;
    }
    for (let i = 0; i < def.n; i++) {
      const parts = buildPerson(rnd);
      const wp = d.waypoints[i % d.waypoints.length];
      parts.group.position.set(wp.x, wp.y, wp.z);
      group.add(parts.group);
      commuters.push({ ...parts, district: d, x: wp.x, z: wp.z, y: wp.y,
        yaw: rnd() * 6.28, tx: wp.x, tz: wp.z, t: rnd() * 6, phase: rnd() * 6.28,
        speed: 0, phone: false, idx: i });
    }
    districts.push(d);
  }

  // The cow: grazes one verge, ambles to the other across the nearest
  // carriageway, sometimes stops in the middle to think about it.
  const cowDef = COWS[campusId];
  const cowAt = place(cowDef.place);
  let cow = null;
  if (cowAt) {
    // Nearest drivable carriageway by direct scan: roadClearance's grid
    // only pads 19 m, and the gate centroid sits further than that from
    // the road she actually crosses (probe-caught, run 63).
    let near = { closest: null, road: null }, bestD = Infinity;
    for (const r of world.roads ?? []) {
      if (/^(footway|path|steps|cycleway|pedestrian)$/.test(r.kind)) continue;
      for (let i = 1; i < r.pts.length; i++) {
        const a = r.pts[i - 1], b = r.pts[i];
        const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
        const t = clamp(((cowAt.x - a[0]) * dx + (cowAt.z - a[1]) * dz) / l2, 0, 1);
        const cx = a[0] + dx * t, cz = a[1] + dz * t;
        const d = Math.hypot(cowAt.x - cx, cowAt.z - cz);
        if (d < bestD) { bestD = d; near = { closest: [cx, cz], road: r }; }
      }
    }
    if (bestD > 220) near = { closest: null, road: null };
    let a, b;
    if (near.closest && near.road) {
      const dx = cowAt.x - near.closest[0], dz = cowAt.z - near.closest[1];
      const dl = Math.hypot(dx, dz) || 1;
      const off = near.road.w / 2 + 3.2;
      a = { x: near.closest[0] + dx / dl * off, z: near.closest[1] + dz / dl * off };
      b = { x: near.closest[0] - dx / dl * off, z: near.closest[1] - dz / dl * off };
      a = clearSpot(a.x, a.z, 0, 12); b = clearSpot(b.x, b.z, 0, 12);
    } else {
      a = clearSpot(cowAt.x + 8, cowAt.z, 0, 12);
      b = clearSpot(cowAt.x - 8, cowAt.z, 0, 12);
    }
    const parts = buildCow();
    parts.group.position.set(a.x, a.y, a.z);
    scene.add(parts.group);
    cow = { ...parts, name: cowDef.name, placeName: cowDef.place, a, b,
      x: a.x, z: a.z, y: a.y, yaw: rnd() * 6.28, state: 'graze', t: 40 + rnd() * 60,
      phase: rnd() * 6.28, petCd: 0, midPause: false, waitSayCd: 0 };
  }

  const foodInBag = () => Object.keys(state.inventory ?? {})
    .filter(id => ITEMS[id]?.kind === 'food' && id !== 'chocolate' && state.inventory[id] > 0)
    .sort((x, y) => ITEMS[x].price - ITEMS[y].price)[0] ?? null;

  function nearest() {
    if (player.vehicle || player.flying || player.seat) return null;
    if (cow && cow.petCd <= 0) {
      const d = Math.hypot(cow.x - player.pos.x, cow.z - player.pos.z);
      if (d < 3.2 && Math.abs(cow.y - player.pos.y) < 2.5) return { kind: 'cow', d };
    }
    if (stall) {
      const d = Math.hypot(stall.front.x - player.pos.x, stall.front.z - player.pos.z);
      if (d < 3.4 && Math.abs(stall.centre.y - player.pos.y) < 2.5) return { kind: 'stall', d };
    }
    return null;
  }

  function greetCow() {
    if (!cow) return false;
    const food = foodInBag();
    cow.petCd = 30;
    if (api.rewardsOff?.()) {
      say(`${cow.name} accepts the attention. Traffic waits. (Rewards paused — no bond, nothing fed.)`);
      sound?.blip?.('talk'); return true;
    }
    if (food) {
      state.inventory[food]--;
      if (!state.inventory[food]) delete state.inventory[food];
      state.street.cowBond = clamp(state.street.cowBond + 8, 0, 100);
      dialogue(cow.name, `*${cow.name} takes the ${ITEMS[food].name.toLowerCase()} with enormous dignity. You are known to her now.*`, 4);
    } else {
      state.street.cowBond = clamp(state.street.cowBond + 2, 0, 100);
      dialogue(cow.name, state.street.cowBond >= 25
        ? `*${cow.name} leans her forehead into your hand. The road can wait; it does.*`
        : `*${cow.name} regards you, decides you are traffic-shaped, and resumes grazing.*`, 4);
    }
    state.street.cowPets++;
    api.gainXp?.(2, 'street cow');
    sound?.blip?.('talk'); save(); api.refreshHud?.(true);
    return true;
  }

  const MENU = [
    { id: 'tea', price: 15, label: 'Kadak chai', fx: 'THR+24 ENG+10' },
    { id: 'bun', price: 25, label: 'Bun nippat', fx: 'HUN+18' },
  ];
  function buy(id) {
    const item = MENU.find(m => m.id === id);
    if (!item || night()) return false;
    const regular = id === 'tea' && state.street.chais > 0 && state.street.chais % 10 === 9;
    if (!regular && !spend(item.price)) {
      say(`Not enough cash — ${item.label.toLowerCase()} is ₹${item.price}`);
      sound?.blip?.('deny'); return false;
    }
    if (id === 'tea') state.street.chais++; // a bun is not a chai: it neither counts nor takes the tenth-free slot
    const it = ITEMS[id];
    state.hunger = clamp((state.hunger ?? 80) + (it.hunger || 0), 0, 100);
    state.thirst = clamp((state.thirst ?? 80) + (it.thirst || 0), 0, 100);
    state.energy = clamp((state.energy ?? 80) + (it.energy || 0), 0, 100);
    if (it.boost) api.boost?.(it.boost[0], it.boost[1]);
    if (!['bat', 'ball', 'racket', 'paddle', 'carrom'].includes(player.held)) player.held = it.held;
    player.act?.(it.kind === 'drink' ? 'drink' : 'eat', 2.6);
    dialogue(stall.vendor?.p?.name ?? stall.vendorName ?? stall.name,
      regular ? 'Tenth chai is on the house. Regulars are family.' :
      state.street.chais >= 5 ? VENDOR_LINES[state.street.chais % VENDOR_LINES.length] :
      'First chai here? Then it is a good day already.', 3.6);
    sound?.blip?.('buy'); save(); api.refreshHud?.(true);
    return true;
  }

  function openStall() {
    if (!stall) return false;
    const esc = api.esc ?? (s => s);
    if (night()) {
      dialogue(stall.name, 'Shutter down, kettle cold. The street sleeps — chai returns at five.', 3.6);
      return true;
    }
    const tenthFree = state.street.chais > 0 && state.street.chais % 10 === 9;
    const rows = MENU.map((m, i) => {
      const free = m.id === 'tea' && tenthFree;
      return `<button data-street-buy="${m.id}" ${!free && state.cash < m.price ? 'disabled' : ''}>
        <span>${esc(m.label)}<br><small>${m.fx} · street-side, standing up</small></span>
        <span>${free ? 'FREE<br><small>on the house</small>' : `₹${m.price}`}<br><small>${i + 1}</small></span></button>`;
    }).join('');
    openPanel('street', `
      <h3>${esc(stall.name)}</h3>
      <p class="gp-sub">${esc(stall.vendor?.p?.name ?? stall.vendorName ?? 'Chai anna')} · ${state.street.chais} chai${state.street.chais === 1 ? '' : 's'} deep${state.street.chais >= 5 ? ' · a regular' : ''} · wallet ₹${Math.round(state.cash)}</p>
      ${rows}
      <button data-close><span>Leave</span><small>Esc</small></button>
      <p class="gp-note">Street chai outside the gate. Every tenth one is on the house — regulars are family.</p>`);
    const panel = typeof document !== 'undefined' ? document.querySelector('.gp-panel') : null;
    if (panel) panel.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.close != null) { closePanel(); return; }
      if (b.dataset.streetBuy && buy(b.dataset.streetBuy)) openStall();
    };
    dialogue(stall.vendor?.p?.name ?? stall.vendorName ?? stall.name, 'Chai? Bun? Metro can wait two minutes.', 3.2);
    return true;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (api.panelKind !== 'street') return;
    const n = ['Digit1', 'Digit2'].indexOf(e.code);
    if (n >= 0 && buy(MENU[n].id)) openStall();
  });

  function interact() {
    const hit = nearest();
    if (!hit) return false;
    return hit.kind === 'cow' ? greetCow() : openStall();
  }

  let lineCd = 25, steamT = 0;
  function update(dt, mode) {
    vehicleSolidity(dt);
    const px = player.pos.x, pz = player.pos.z;
    const frac = activeFrac();
    for (const d of districts) {
      const dist = Math.hypot(d.centre.x - px, d.centre.z - pz);
      d.group.visible = dist < 170;
      d.near = dist < 160;
    }
    // Kettle steam while the stall is watched.
    if (stall && stall.group.visible && !night()) {
      steamT += dt;
      const pos = stall.steamPos;
      for (let i = 0; i < pos.length / 3; i++) {
        const k = ((steamT * 0.55 + i / (pos.length / 3)) % 1);
        pos[i * 3] = -0.7 + Math.sin((steamT + i) * 2.1) * 0.05 * k;
        pos[i * 3 + 1] = 1.32 + k * 0.55;
        pos[i * 3 + 2] = 0.1 + Math.cos((steamT + i) * 1.7) * 0.04 * k;
      }
      stall.steam.geometry.attributes.position.needsUpdate = true;
    } else if (stall) stall.steam.visible = !night();

    if (stall?.vendorBody) stall.vendorBody.group.visible = !night(); // shutter down, he has gone home
    if (stall?.vendorBody && stall.group.visible && !night()) {
      const vb = stall.vendorBody, t = performance.now() / 1000;
      vb.arms[1].rotation.x = -0.85 + Math.sin(t * 2.6) * 0.18; // stirring the kettle
      vb.arms[0].rotation.x = -0.25;
      vb.headG.rotation.y = Math.sin(t * 0.5) * 0.35;            // watching the street
    }

    for (const c of commuters) {
      const active = c.idx < Math.ceil(c.district.n * frac);
      c.group.visible = active && c.district.group.visible;
      if (!active || !c.district.near || mode !== 'play') continue;
      c.t -= dt;
      const dx = c.tx - c.x, dz = c.tz - c.z, dist = Math.hypot(dx, dz);
      // Step out of a fast vehicle's way, like everyone on Hosur Road —
      // yours or ambient traffic (the gate district stands in its path).
      let dodge = null, dodgeD = 7;
      const threats = player.vehicle ? [player.vehicle] : [];
      if (traffic?.cars) for (const car of traffic.cars)
        if (Math.abs(car.x - c.x) < 9 && Math.abs(car.z - c.z) < 9) threats.push(car);
      for (const v of threats) {
        if (Math.abs(v.v ?? 0) <= 4) continue;
        const vx = c.x - v.x, vz = c.z - v.z, vd = Math.hypot(vx, vz);
        if (vd < dodgeD && vd > 0.01) { dodgeD = vd; dodge = { x: vx / vd, z: vz / vd }; }
      }
      if (dodge) {
        c.x += dodge.x * dt * 2.4; c.z += dodge.z * dt * 2.4;
        c.yaw = lerpAngle(c.yaw, Math.atan2(dodge.x, dodge.z), dt * 6);
        c.speed = 2.4;
      } else if (dist > 0.5) {
        const sp = peak() ? 1.65 : 1.25;
        c.speed = sp;
        c.x += dx / dist * sp * dt; c.z += dz / dist * sp * dt;
        c.yaw = lerpAngle(c.yaw, Math.atan2(dx, dz), dt * 5);
        c.phone = false;
      } else {
        c.speed = 0;
        if (c.t <= 0) {
          const wp = c.district.waypoints[(rnd() * c.district.waypoints.length) | 0];
          c.tx = wp.x + (rnd() - 0.5) * 3; c.tz = wp.z + (rnd() - 0.5) * 3;
          if (roadClearance(world, c.tx, c.tz).clearance < 0.6) { c.tx = wp.x; c.tz = wp.z; }
          c.t = 2 + rnd() * 7; c.phone = rnd() < 0.4;
        }
      }
      c.y = spatial.groundAt(c.x, c.z);
      c.phase += dt * (2 + c.speed * 3.4);
      const swing = Math.min(1, c.speed / 1.4) * 0.55;
      c.legs[0].rotation.x = Math.sin(c.phase) * swing;
      c.legs[1].rotation.x = -Math.sin(c.phase) * swing;
      c.arms[0].rotation.x = c.phone ? -0.9 : -Math.sin(c.phase) * swing * 0.7;
      c.arms[1].rotation.x = c.phone ? -0.9 : Math.sin(c.phase) * swing * 0.7;
      c.headG.rotation.x = c.phone && c.speed === 0 ? 0.42 : 0;
      c.group.position.set(c.x, c.y + Math.abs(Math.sin(c.phase)) * 0.03 * Math.min(1, c.speed), c.z);
      c.group.rotation.y = c.yaw;
      // Ambient street talk, never over a panel or a system that owns the moment.
      if (lineCd <= 0 && mode === 'play' && !api.panelOpen && !api.zombie?.active && !api.missions?.active) {
        const pd = Math.hypot(c.x - px, c.z - pz);
        if (pd < 7 && c.speed > 0) {
          dialogue('Commuter', COMMUTER_LINES[(rnd() * COMMUTER_LINES.length) | 0], 3.4);
          lineCd = 28 + rnd() * 30;
        }
      }
    }
    lineCd = Math.max(0, lineCd - dt);

    if (cow) {
      cow.petCd = Math.max(0, cow.petCd - dt);
      cow.waitSayCd = Math.max(0, cow.waitSayCd - dt);
      const distP = Math.hypot(cow.x - px, cow.z - pz);
      cow.group.visible = distP < 200;
      cow.t -= dt;
      const target = cow.state === 'cross' ? (cow.toB ? cow.b : cow.a) : null;
      if (cow.state === 'graze') {
        cow.headG.rotation.x = lerpAngle(cow.headG.rotation.x, 0.85 + Math.sin(cow.phase * 0.7) * 0.12, dt * 2);
        if (cow.t <= 0) {
          cow.state = 'cross'; cow.toB = Math.hypot(cow.x - cow.a.x, cow.z - cow.a.z) < 2;
          cow.midPause = rnd() < 0.45; cow.paused = false;
        }
      } else if (target) {
        const dx = target.x - cow.x, dz = target.z - cow.z, dist = Math.hypot(dx, dz);
        const clearance = roadClearance(world, cow.x, cow.z).clearance;
        if (cow.midPause && !cow.paused && clearance < -1 && dist > 4) {
          cow.paused = true; cow.midPause = false; cow.t = 5 + rnd() * 6; // stops mid-road to think — once, not forever (run 64)
          if (distP < 60 && cow.waitSayCd <= 0) {
            say(`${cow.name} has stopped in the road to think. Traffic waits. Bengaluru rules.`);
            cow.waitSayCd = 120;
          }
        }
        if (cow.paused && cow.t > 0) {
          cow.headG.rotation.x = lerpAngle(cow.headG.rotation.x, 0.3, dt * 2);
        } else if (dist > 0.6) {
          cow.paused = false;
          const sp = 0.55;
          cow.x += dx / dist * sp * dt; cow.z += dz / dist * sp * dt;
          cow.yaw = lerpAngle(cow.yaw, Math.atan2(dx, dz), dt * 1.6);
          cow.phase += dt * 3.2;
          cow.headG.rotation.x = lerpAngle(cow.headG.rotation.x, 0.08, dt * 2);
          cow.legs.forEach((leg, i) => { leg.rotation.x = Math.sin(cow.phase + (i % 2) * Math.PI + (i > 1 ? 0.4 : 0)) * 0.32; });
        } else {
          cow.state = 'graze'; cow.t = 70 + rnd() * 80;
          cow.legs.forEach(leg => { leg.rotation.x = 0; });
        }
      }
      cow.y = spatial.groundAt(cow.x, cow.z);
      cow.tail.rotation.z = Math.sin(cow.phase * 1.7 + performance.now() / 420) * 0.4;
      cow.group.position.set(cow.x, cow.y, cow.z);
      cow.group.rotation.y = cow.yaw;
    }
  }

  // Street life is solid: you walk around the cow, the stall counter and
  // commuters, and your vehicle stops for her the way traffic does —
  // nobody drives through Lakshmi (run 64).
  function pushOut(pos, r = 0.35) {
    const bodies = [];
    if (cow) bodies.push([cow.x, cow.z, cow.y, 0.95]);
    if (stall) bodies.push([stall.centre.x, stall.centre.z, stall.centre.y, 1.15]);
    for (const c of commuters) if (c.group.visible) bodies.push([c.x, c.z, c.y, 0.32]);
    for (const [bx, bz, by, br] of bodies) {
      if (Math.abs((pos.y ?? by) - by) > 2.2) continue;
      const dx = pos.x - bx, dz = pos.z - bz, d = Math.hypot(dx, dz), min = br + r;
      if (d >= min) continue;
      const nx = d > 0.01 ? dx / d : 1, nz = d > 0.01 ? dz / d : 0;
      pos.x = bx + nx * min; pos.z = bz + nz * min;
    }
  }
  let cowStopCd = 0;
  function vehicleSolidity(dt) {
    cowStopCd = Math.max(0, cowStopCd - dt);
    const v = player.vehicle;
    if (!v || v.fly || v.noclip) return;
    // Body radius only; the vehicle's own extent along the approach is
    // added per body below, so a car's nose stops before Lakshmi instead
    // of its centre stopping 1.6 m from her with the bonnet inside her.
    const bodies = [];
    if (cow) bodies.push([cow.x, cow.z, cow.y, 0.95, 'cow']);
    if (stall) bodies.push([stall.centre.x, stall.centre.z, stall.centre.y, 1.15, 'stall']);
    for (const [bx, bz, by, br, kind] of bodies) {
      if (Math.abs((v.y ?? by) - by) > 2.5) continue;
      const dx = v.x - bx, dz = v.z - bz, d = Math.hypot(dx, dz);
      const nx = d > 0.01 ? dx / d : Math.sin(v.heading ?? 0);
      const nz = d > 0.01 ? dz / d : Math.cos(v.heading ?? 0);
      // Vehicle half-extent projected on the contact normal (OBB vs circle):
      // long nose-first, narrow side-on, so glancing contact slides round.
      const fx = Math.sin(v.heading ?? 0), fz = Math.cos(v.heading ?? 0);
      const extent = Math.abs(nx * fx + nz * fz) * (v.m?.len ?? 2) / 2
        + Math.abs(nx * fz - nz * fx) * (v.m?.width ?? 0.8) / 2;
      const reach = br + extent * 0.92;
      if (d >= reach) continue;
      const vx = v.vx ?? 0, vz = v.vz ?? 0;
      const speed = Math.hypot(vx, vz);
      if (speed < 0.4) continue; // parked: she walks around you, you are not shoved
      v.x = bx + nx * reach; v.z = bz + nz * reach;
      const vn = vx * nx + vz * nz; // velocity along the outward normal
      if (vn < 0) { // moving into the body: kill the inward part, keep a damped slide
        // NOTE (run 80, Ivy's cow crash): never assign v.v — Vehicle.v is a
        // getter-only property, and `v.v = 0` threw TypeError inside
        // frame(), killing the rAF loop and freezing the game on device.
        // vx/vz are the real velocity; v reads back from them.
        v.vx = (vx - vn * nx) * 0.55;
        v.vz = (vz - vn * nz) * 0.55;
        if (v.w != null) v.w *= 0.5;
        v.impact = Math.max(v.impact ?? 0, Math.min(0.6, -vn * 0.035));
        v.sync?.();
        if (kind === 'cow' && cowStopCd <= 0) {
          say(`${cow.name} does not move for vehicles. You wait, like everyone.`);
          cowStopCd = 60;
        }
      }
    }
  }

  /** Traffic obstacles: the cow, while she is on or near the carriageway. */
  function obstacles() {
    if (!cow || cow.state !== 'cross') return [];
    return [{ x: cow.x, z: cow.z, y: cow.y }];
  }

  return {
    update, nearest, interact, obstacles, pushOut, districts, commuters, buy, openStall,
    get cow() { return cow; }, get stall() { return stall; },
    activeFrac, peak, night,
    debugCross() { if (cow) { cow.state = 'graze'; cow.t = 0; } },
  };
}
