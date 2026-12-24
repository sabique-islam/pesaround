import * as THREE from 'three';
import { ITEMS } from './shops.js';
import { roadClearance } from './world/placement.js';

// Squirrels and crows (run 82, god mandate: "animals as fellow residents"
// — the dogs, cats, pigeons and lake birds were here, but no campus is
// complete without palm squirrels striping down the trees and house crows
// holding parliament on the walls). Named residents with home trees,
// territories and a memory of kindness: walk slow and they stay, charge
// and the squirrel is up its trunk in a blink while the crows scatter,
// circle and resettle. Feed them from your bag or just watch quietly —
// trust persists, and a crow who trusts you enough brings back something
// shiny, the way crows do. At night they roost; an outbreak empties the
// trees. Procedural bodies, simulated near the player, hidden far away.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerpAngle = (a, b, t) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
  return a + d * clamp(t, 0, 1);
};
const dayKeyOf = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const ROSTER = {
  ec: [
    { kind: 'squirrel', name: 'Tipu', place: 'Plaza', dx: 9, dz: -6 },
    { kind: 'squirrel', name: 'Mili', place: 'PESU Library', dx: -8, dz: 6 },
    { kind: 'squirrel', name: 'Kesar', place: 'Pixel Park', dx: 10, dz: 6 },
    { kind: 'squirrel', name: 'Bhoomi', place: 'Boys Hostel', dx: -9, dz: -7 },
    { kind: 'squirrel', name: 'Pip', place: 'Mini Canteen', dx: 7, dz: 8 },
    { kind: 'squirrel', name: 'Anju', place: 'Vakula Canteen', dx: -7, dz: 9 },
    { kind: 'crow', name: 'Kaage', place: 'Plaza', dx: -10, dz: 7 },
    { kind: 'crow', name: 'Kaala', place: 'Mini Canteen', dx: -6, dz: -8 },
    { kind: 'crow', name: 'Professor', place: 'PESU Library', dx: 9, dz: -7 },
    { kind: 'crow', name: 'Munshi', place: 'Campus Entrance', dx: -8, dz: 5 },
    { kind: 'crow', name: 'Chatur', place: 'Parking Lot', dx: 6, dz: -9 },
    { kind: 'crow', name: 'Bansi', place: 'MRD Student Center', dx: -9, dz: 6 },
    { kind: 'crow', name: 'Ravan', place: 'PES Cricket Ground', dx: 12, dz: 9 },
  ],
  rr: [
    { kind: 'squirrel', name: 'Tipu', place: 'PES Lawn', dx: 9, dz: -6 },
    { kind: 'squirrel', name: 'Mili', place: 'Golden Jubilee Block', dx: -8, dz: 6 },
    { kind: 'squirrel', name: 'Kesar', place: 'PES Food Court', dx: 10, dz: 6 },
    { kind: 'squirrel', name: 'Bhoomi', place: 'PES Boys Hostel', dx: -9, dz: -7 },
    { kind: 'squirrel', name: 'Pip', place: 'Student Lounge', dx: 7, dz: 8 },
    { kind: 'squirrel', name: 'Anju', place: 'MRD Block', dx: -7, dz: 9 },
    { kind: 'crow', name: 'Kaage', place: 'PES Lawn', dx: -10, dz: 7 },
    { kind: 'crow', name: 'Kaala', place: 'PES Food Court', dx: -6, dz: -8 },
    { kind: 'crow', name: 'Professor', place: 'Golden Jubilee Block', dx: 9, dz: -7 },
    { kind: 'crow', name: 'Munshi', place: 'Admission Enquiry', dx: -8, dz: 5 },
    { kind: 'crow', name: 'Chatur', place: 'BE Block', dx: 6, dz: -9 },
    { kind: 'crow', name: 'Bansi', place: 'Student Lounge', dx: -9, dz: 6 },
    { kind: 'crow', name: 'Ravan', place: 'PES University Cricket Ground', dx: 12, dz: 9 },
  ],
};
export const GIFT_AT = [25, 50, 75];
const trustWord = t => t >= 75 ? 'family, basically' : t >= 50 ? 'devoted' : t >= 25 ? 'fond of you' : t >= 8 ? 'knows your face' : 'wary stranger';
const FEED_LINES = {
  squirrel: [
    n => `${n} takes it in both paws, sits up tall, and eats like royalty surveying a small kingdom.`,
    n => `${n} stuffs cheeks first, questions later. The tail approves, flicking.`,
    n => `${n} carries it two hops away — trust, but verify — then nibbles facing you.`,
  ],
  crow: [
    n => `${n} hops once, twice, takes it sideways in the beak. *kaa* — receipt acknowledged.`,
    n => `${n} weighs it, approves it, and struts off like a landlord collecting rent.`,
    n => `${n} dips it in an imaginary puddle first. Standards. Then eats.`,
  ],
};
const WATCH_LINES = {
  squirrel: [
    n => `You watch ${n} work the ground in hop-pause-hop, tail writing punctuation in the air.`,
    n => `${n} freezes, reads you, decides you are furniture, and goes back to breakfast.`,
    n => `${n} sits up, paws folded, and audits the whole plaza before descending.`,
  ],
  crow: [
    n => `${n} preens one wing, then the other, then looks at you like you owe rent.`,
    n => `You watch ${n} hop in a small, serious circle, pecking at important nothing.`,
    n => `${n} caws once at the sky. Somewhere, another crow answers. Parliament is in session.`,
  ],
};

const MAT = {
  squirrel: new THREE.MeshLambertMaterial({ color: '#8a7a63' }),
  squirrelPale: new THREE.MeshLambertMaterial({ color: '#e6dcc4' }),
  crow: new THREE.MeshLambertMaterial({ color: '#1d1d22' }),
  crowNeck: new THREE.MeshLambertMaterial({ color: '#5d6066' }),
  dark: new THREE.MeshLambertMaterial({ color: '#17140f' }),
  trunk: new THREE.MeshLambertMaterial({ color: '#5d4630' }),
  canopy: new THREE.MeshLambertMaterial({ color: '#3f6034' }),
  canopy2: new THREE.MeshLambertMaterial({ color: '#4d7038' }),
};

function buildSquirrel() {
  const g = new THREE.Group();
  const body = new THREE.Group(); g.add(body);
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.11, 9, 7), MAT.squirrel);
  torso.scale.set(0.85, 0.9, 1.5); torso.position.y = 0.13; torso.castShadow = true; body.add(torso);
  // The three pale stripes of the Indian palm squirrel, down the back.
  for (const sx of [-0.045, 0, 0.045]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.012, 0.24), MAT.squirrelPale);
    stripe.position.set(sx, 0.225, -0.01); body.add(stripe);
  }
  const head = new THREE.Group(); head.position.set(0, 0.22, 0.16); body.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.075, 9, 7), MAT.squirrel);
  skull.castShadow = true; head.add(skull);
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.04, 7, 6), MAT.squirrelPale);
  muzzle.scale.set(0.8, 0.7, 1.2); muzzle.position.set(0, -0.02, 0.07); head.add(muzzle);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 5), MAT.dark);
    eye.position.set(s * 0.05, 0.025, 0.055); head.add(eye);
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.06, 5), MAT.squirrel);
    ear.position.set(s * 0.045, 0.085, -0.01); head.add(ear);
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 5), MAT.squirrelPale);
    paw.position.set(s * 0.07, 0.03, 0.1); body.add(paw);
  }
  // The great question-mark tail, bigger than the squirrel's opinions.
  const tail = new THREE.Group(); tail.position.set(0, 0.14, -0.16); body.add(tail);
  const plume = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.055, 7, 12, Math.PI * 1.15), MAT.squirrel);
  plume.rotation.y = Math.PI / 2; plume.rotation.z = -0.4; plume.castShadow = true; tail.add(plume);
  return { group: g, body, head, tail, wings: [] };
}

function buildCrow() {
  const g = new THREE.Group();
  const body = new THREE.Group(); g.add(body);
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), MAT.crow);
  torso.scale.set(0.85, 0.95, 1.55); torso.position.y = 0.2; torso.rotation.x = -0.35;
  torso.castShadow = true; body.add(torso);
  const neck = new THREE.Mesh(new THREE.SphereGeometry(0.095, 9, 7), MAT.crowNeck); // house crow grey
  neck.position.set(0, 0.3, 0.13); body.add(neck);
  const head = new THREE.Group(); head.position.set(0, 0.38, 0.2); body.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.075, 9, 7), MAT.crow);
  skull.castShadow = true; head.add(skull);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.13, 6), MAT.dark);
  beak.rotation.x = Math.PI / 2 + 0.25; beak.position.set(0, -0.01, 0.11); head.add(beak);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 5), MAT.dark);
    eye.position.set(s * 0.05, 0.02, 0.05); head.add(eye);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 5), MAT.dark);
    leg.position.set(s * 0.05, 0.08, 0.02); body.add(leg);
  }
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.015, 0.24), MAT.crow);
  tail.position.set(0, 0.16, -0.26); tail.rotation.x = 0.3; body.add(tail);
  const wings = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(s * 0.09, 0.3, 0.02); body.add(pivot);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.012, 0.2), MAT.crow);
    wing.position.x = s * 0.21; wing.castShadow = true; pivot.add(wing);
    pivot.rotation.z = s * 1.25; // folded against the body
    wings.push(pivot);
  }
  return { group: g, body, head, tail: null, wings };
}

function buildTree(seedRnd) {
  const g = new THREE.Group(); g.name = 'critter-tree';
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 3.4, 7), MAT.trunk);
  trunk.position.y = 1.7; trunk.castShadow = true; g.add(trunk);
  for (let i = 0; i < 3; i++) {
    const blob = new THREE.Mesh(new THREE.SphereGeometry(1.15 - i * 0.18, 9, 7),
      i % 2 ? MAT.canopy2 : MAT.canopy);
    blob.position.set((seedRnd() - 0.5) * 1.1, 3.6 + i * 0.55, (seedRnd() - 0.5) * 1.1);
    blob.scale.y = 0.82; blob.castShadow = true; g.add(blob);
  }
  return g;
}

export function createCritters(deps) {
  const { scene, world, spatial, player, api, state, save, say, dialogue, banner, place, sound, getHour } = deps;
  const esc = api.esc ?? (s => s);
  const campusId = api.campus === 'rr' ? 'rr' : 'ec';
  const S = () => (state.critters ??= { trust: {}, feeds: 0, watches: 0, gifts: 0, watched: {}, lastDay: '' });
  S();
  let seed = campusId === 'rr' ? 31337 : 90210;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const hour = () => getHour?.() ?? 10;
  const isNight = () => hour() >= 19.5 || hour() < 5.5;
  const trust = c => S().trust[c.id] ?? 0;
  const foodInBag = () => Object.keys(state.inventory ?? {})
    .filter(id => ITEMS[id]?.kind === 'food' && id !== 'chocolate' && state.inventory[id] > 0)
    .sort((a, b) => ITEMS[a].price - ITEMS[b].price)[0] ?? null;
  const busy = () => api.panelOpen || api.zombie?.active || api.missions?.active ||
    api.lunch?.active || api.dating?.active || api.cricket?.active || api.hoops?.active ||
    api.badminton?.active || api.tabletennis?.active || api.carrom?.active ||
    api.seminar?.active || api.academics?.studying || api.academics?.exam;

  // Home trees searched clear of solids and carriageways, like every
  // resident — a squirrel tree in the road would be Ivy's guard post again.
  function clearSpot(cx, cz) {
    for (let r = 0; r <= 22; r += 2.2) {
      const steps = r === 0 ? 1 : 10;
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2 + r * 0.7;
        const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
        const y = spatial.groundAt(x, z);
        if (spatial.solidAt?.(x, z, y + 0.5) > 0) continue;
        if (roadClearance(world, x, z).clearance < 1.2) continue;
        const probe = { x, z };
        spatial.collide?.(probe, 0.5, y + 0.1, y + 1.8);
        if (Math.hypot(probe.x - x, probe.z - z) > 0.08) continue;
        return { x, z, y };
      }
    }
    return null;
  }

  const list = [];
  for (const def of ROSTER[campusId]) {
    const at = place(def.place);
    if (!at) continue;
    const home = clearSpot(at.x + def.dx, at.z + def.dz);
    if (!home) continue;
    const tree = buildTree(rnd);
    tree.position.set(home.x, home.y, home.z);
    scene.add(tree);
    spatial.addSolid?.([home.x, home.z, 0.24], home.y - 0.2, home.y + 3.4); // trunk is real: no walking/driving through it (run 83)
    const rig = def.kind === 'squirrel' ? buildSquirrel() : buildCrow();
    rig.group.name = `critter:${def.name}`;
    scene.add(rig.group);
    const c = {
      id: `${campusId}:${def.kind}:${def.name.toLowerCase()}`, // Tipu at RR is a different squirrel
      kind: def.kind, name: def.name,
      placeName: def.place, home, rig,
      x: home.x + 1.5, z: home.z + 1, y: home.y, yaw: rnd() * Math.PI * 2,
      state: 'forage', t: 2 + rnd() * 5, cd: 0, tx: home.x, tz: home.z,
      phase: rnd() * 10, giftT: 0, giftAmt: 0, cawCd: 20 + rnd() * 60,
    };
    if (def.kind === 'crow') { c.state = rnd() < 0.5 ? 'peck' : 'perch'; }
    if (isNight()) { c.state = 'roost'; c.x = home.x + 0.3; c.z = home.z; c.y = home.y + 3.1; }
    else if (c.state === 'perch') { c.x = home.x + 0.4; c.z = home.z; c.y = home.y + 2.7; }
    list.push(c);
  }

  function nearest() {
    if (player.vehicle || player.flying || player.seat || player.swimming || busy()) return null;
    let best = null;
    for (const c of list) {
      if (c.cd > 0 || c.y - spatial.groundAt(c.x, c.z) > 1.2) continue; // up a tree: F belongs to whoever is near
      if (!['forage', 'nibble', 'peck', 'preen', 'alert'].includes(c.state)) continue;
      const d = Math.hypot(c.x - player.pos.x, c.z - player.pos.z);
      if (d < 3.2 && Math.abs(c.y - player.pos.y) < 2.2 && (!best || d < best.d)) best = { c, d };
    }
    return best;
  }

  function interact() {
    const hit = nearest();
    if (!hit) return false;
    const c = hit.c, food = foodInBag();
    c.yaw = Math.atan2(player.pos.x - c.x, player.pos.z - c.z);
    if (api.rewardsOff?.()) { // affection yes, trust farming no
      c.state = c.kind === 'squirrel' ? 'nibble' : 'preen'; c.t = 4; c.cd = 25;
      say(`${c.name} the ${c.kind} accepts the attention. (Rewards paused — nothing fed, no trust.)`);
      sound?.blip?.('talk'); return true;
    }
    const before = trust(c);
    if (food) {
      state.inventory[food]--;
      if (!state.inventory[food]) delete state.inventory[food];
      S().trust[c.id] = clamp(before + 7, 0, 100);
      S().feeds++;
      c.cd = 60; c.state = c.kind === 'squirrel' ? 'nibble' : 'peck'; c.t = 6;
      api.gainXp(3, `fed ${c.name} the ${c.kind}`);
      const lines = FEED_LINES[c.kind];
      dialogue(`${c.name} · ${c.kind}`, lines[Math.floor(rnd() * lines.length)](c.name), 4);
      say(`${c.name} the ${c.kind} — ${trustWord(trust(c))} · trust ${Math.round(trust(c))}`);
      sound?.blip?.('eat');
      scheduleGift(c, before);
    } else {
      const today = dayKeyOf();
      if (S().lastDay !== today) { S().lastDay = today; S().watched = {}; }
      c.cd = 30; c.state = c.kind === 'squirrel' ? 'nibble' : 'preen'; c.t = 5;
      const lines = WATCH_LINES[c.kind];
      say(lines[Math.floor(rnd() * lines.length)](c.name));
      sound?.blip?.('talk');
      if (S().watched[c.id] !== today) { // watching quietly pays once a day each
        S().watched[c.id] = today;
        S().trust[c.id] = clamp(before + 2, 0, 100);
        S().watches++;
        api.gainXp(2, `watched ${c.name} the ${c.kind}`);
        scheduleGift(c, before); // kindness by watching counts too (run 83)
      } else {
        say(`${c.name} has been watched enough today — bring food, or come back tomorrow.`);
      }
    }
    save();
    return true;
  }

  // A crow repays kindness in shiny things, once per trust milestone —
  // however the milestone was crossed, feeding or watching (run 83).
  function scheduleGift(c, before) {
    if (c.kind !== 'crow') return;
    const crossed = GIFT_AT.find(g => before < g && trust(c) >= g);
    if (crossed) { c.giftT = 2.2; c.giftAmt = crossed === 25 ? 10 : crossed === 50 ? 20 : 50; }
  }

  function moveGround(c, tx, tz, speed, dt) {
    const dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz);
    if (d < 0.08) return d;
    c.yaw = lerpAngle(c.yaw, Math.atan2(dx, dz), dt * 7);
    // Hop-pause-hop: squirrels and crows do not glide, they punctuate.
    const burst = c.state === 'flee' ? 1.35 // panic is not punctuated, it is flat-out
      : c.kind === 'squirrel'
      ? 0.35 + Math.max(0, Math.sin(c.phase * 9)) * 1.15
      : 0.5 + Math.max(0, Math.sin(c.phase * 6)) * 0.8;
    const step = Math.min(d, speed * burst * dt);
    c.x += Math.sin(c.yaw) * step; c.z += Math.cos(c.yaw) * step;
    const probe = { x: c.x, z: c.z };
    spatial.collide?.(probe, 0.22, c.y + 0.05, c.y + 0.6);
    c.x = probe.x; c.z = probe.z;
    c.y = spatial.groundAt(c.x, c.z, c.y + 1);
    return d - step;
  }

  function scatter(c, why) {
    if (['flee', 'climb', 'fly', 'roost', 'perch', 'descend'].includes(c.state)) return; // already escaping
    if (c.kind === 'squirrel') { c.state = 'flee'; c.t = 6; }
    else if (c.state !== 'fly' && c.state !== 'roost') {
      c.state = 'fly'; c.t = 5 + rnd() * 4; c.phase = rnd() * Math.PI * 2;
      if (why && Math.hypot(c.x - player.pos.x, c.z - player.pos.z) < 16)
        say(`${c.name} bursts up — *kaa kaa kaa!* The whole parliament objects.`);
    }
  }

  function updateCritter(c, dt, px, pz, pSpeed) {
    c.t -= dt; c.cd = Math.max(0, c.cd - dt); c.cawCd -= dt; c.phase += dt;
    const dPlayer = Math.hypot(c.x - px, c.z - pz);
    const gy = spatial.groundAt(c.x, c.z);
    // A crow's gift arrives a beat after the kindness, dropped at your feet.
    if (c.giftT > 0) {
      c.giftT -= dt;
      // The gift waits for a sane moment — never lands over a panel, an
      // outbreak, a mount or a swim, and a rewards toggle mid-gift defers
      // it instead of swallowing the milestone (run 83).
      if (c.giftT <= 0 && (api.panelOpen || api.zombie?.active || player.vehicle ||
          player.swimming || api.rewardsOff?.())) c.giftT = 0.4;
      else if (c.giftT <= 0) {
        S().gifts++;
        api.earn?.(c.giftAmt, `${c.name}'s shiny gift`);
        dialogue(`${c.name} · crow`, `*drops something shiny at your feet, hops back, and pretends it was nothing*`, 4.5);
        banner?.('A CROW REMEMBERS', `${c.name} brought you a shiny coin`, 'Kindness, repaid in crow currency');
        save();
        c.giftAmt = 0;
      }
    }
    // Threat sense: speed is what scares them, not presence. Trust shrinks
    // the panic radius — a fond squirrel lets you pass close and slow.
    const panicR = (c.kind === 'squirrel' ? 6.5 : 7.5) - trust(c) * 0.03;
    const vehicleFast = player.vehicle && Math.abs(player.vehicle.v ?? 0) > 4 &&
      Math.hypot(c.x - player.vehicle.x, c.z - player.vehicle.z) < 9;
    if (api.zombie?.active) {
      if (c.state !== 'roost' && c.state !== 'climb') scatter(c, false);
      if (c.kind === 'squirrel' && c.state === 'flee') { /* handled below */ }
    } else if (!player.vehicle && pSpeed > 3.4 && dPlayer < panicR && c.y - gy < 1.2) {
      scatter(c, true);
    } else if (vehicleFast && c.y - gy < 1.2) {
      scatter(c, false);
    }
    const night = isNight();
    switch (c.state) {
      case 'roost': {
        c.x += (c.home.x + 0.3 - c.x) * dt * 2; c.z += (c.home.z - c.z) * dt * 2;
        c.y += (c.home.y + 3.1 - c.y) * dt * 2;
        if (!night && !api.zombie?.active && c.t <= 0) {
          c.state = c.kind === 'squirrel' ? 'descend' : 'fly'; c.t = 4;
          if (c.kind === 'crow' && dPlayer < 30) say(`Dawn parliament: ${c.name} caws the campus awake. *kaa!*`);
        }
        break;
      }
      case 'flee': { // squirrel: home, then straight up the trunk
        const left = moveGround(c, c.home.x + 0.25, c.home.z, 4.6, dt);
        if (left < 0.45 || c.t <= 0) { c.state = 'climb'; c.t = 8; }
        break;
      }
      case 'climb': {
        c.x += (c.home.x + 0.3 - c.x) * dt * 4; c.z += (c.home.z - c.z) * dt * 4;
        c.y = Math.min(c.home.y + 3.1, c.y + dt * 2.4);
        c.yaw = Math.atan2(px - c.x, pz - c.z); // watches you from the trunk
        if (c.y >= c.home.y + 3.05) { c.state = night || api.zombie?.active ? 'roost' : 'perch'; c.t = 6 + rnd() * 8; }
        break;
      }
      case 'perch': {
        const py = c.home.y + (c.kind === 'squirrel' ? 3.1 : 2.7);
        c.x += (c.home.x + (c.kind === 'squirrel' ? 0.3 : 0.4) - c.x) * dt * 3;
        c.z += (c.home.z - c.z) * dt * 3;
        c.y += (py - c.y) * dt * 3;
        if (c.kind === 'crow' && c.cawCd <= 0 && dPlayer < 26 && !night) {
          c.cawCd = 45 + rnd() * 75;
          say(`${c.name} caws from the branch — *kaa!* — and somebody answers across campus.`);
        }
        if (night || api.zombie?.active) { c.state = 'roost'; c.t = 20; }
        else if (c.t <= 0) {
          if (c.kind === 'squirrel') { c.state = 'descend'; c.t = 6; }
          else { c.state = 'fly'; c.t = 3.5 + rnd() * 3; c.phase = rnd() * Math.PI * 2; }
        }
        break;
      }
      case 'descend': {
        c.y = Math.max(gy, c.y - dt * 1.6);
        c.x += Math.sin(c.yaw) * dt * 0.7; c.z += Math.cos(c.yaw) * dt * 0.7;
        if (c.y <= gy + 0.02 || c.t <= 0) { c.y = gy; c.state = 'forage'; c.t = 3 + rnd() * 5; }
        break;
      }
      case 'fly': { // crow: scatter, circle the home tree, resettle
        c.phase += dt * 1.5;
        const r = 7 + Math.sin(c.phase * 0.7) * 2;
        const tx = c.home.x + Math.sin(c.phase) * r, tz = c.home.z + Math.cos(c.phase) * r;
        const ty = c.home.y + 6.5 + Math.sin(c.phase * 2.3) * 1.2;
        const dx = tx - c.x, dz = tz - c.z;
        c.yaw = lerpAngle(c.yaw, Math.atan2(dx, dz), dt * 4);
        c.x += dx * dt * 1.6; c.z += dz * dt * 1.6; c.y += (ty - c.y) * dt * 1.8;
        if (c.t <= 0) { c.state = night || api.zombie?.active ? 'roost' : (rnd() < 0.55 ? 'perch' : 'peck'); c.t = 16 + rnd() * 14; // settled means settled for a while
          if (c.state === 'peck') { c.x = c.home.x + 1.6; c.z = c.home.z + 1.2; c.y = spatial.groundAt(c.x, c.z); } }
        break;
      }
      case 'alert': {
        c.yaw = lerpAngle(c.yaw, Math.atan2(px - c.x, pz - c.z), dt * 8);
        if (dPlayer > panicR + 2 || c.t <= 0) { c.state = c.kind === 'squirrel' ? 'forage' : 'peck'; c.t = 3 + rnd() * 5; }
        break;
      }
      default: { // forage / nibble / peck / preen on the ground
        if (night) { c.state = c.kind === 'squirrel' ? 'flee' : 'fly'; c.t = 6; break; }
        if (!player.vehicle && dPlayer < panicR * 0.55 && pSpeed > 1.6 && trust(c) < 40) {
          c.state = 'alert'; c.t = 2.5; break;
        }
        if (c.state === 'forage' || c.state === 'peck') {
          const left = moveGround(c, c.tx, c.tz, c.kind === 'squirrel' ? 1.7 : 0.85, dt);
          if (left < 0.3 || c.t <= 0) {
            c.state = c.kind === 'squirrel' ? 'nibble' : 'preen'; c.t = 2.5 + rnd() * 4;
          }
        } else if (c.t <= 0) {
          // Next foraging spot stays in the home territory, off the road.
          for (let i = 0; i < 6; i++) {
            const a = rnd() * Math.PI * 2, r = 2 + rnd() * 6.5;
            const x = c.home.x + Math.sin(a) * r, z = c.home.z + Math.cos(a) * r;
            if (roadClearance(world, x, z).clearance < 0.5) continue;
            if (spatial.solidAt?.(x, z, spatial.groundAt(x, z) + 0.4) > 0) continue;
            c.tx = x; c.tz = z; break;
          }
          c.state = c.kind === 'squirrel' ? 'forage' : 'peck'; c.t = 6 + rnd() * 6;
        }
        break;
      }
    }
    // Pose: tail flicks, nibble bobs, wingbeats in flight, folded at rest.
    const g = c.rig.group;
    g.position.set(c.x, c.y, c.z);
    g.rotation.y = c.yaw;
    const flying = c.state === 'fly';
    if (c.rig.tail) {
      const flick = c.state === 'alert' || c.state === 'flee' ? Math.sin(c.phase * 16) * 0.35
        : Math.sin(c.phase * 3.2) * 0.12;
      c.rig.tail.rotation.x = flick;
      c.rig.body.rotation.x = c.state === 'nibble' ? -0.55 + Math.sin(c.phase * 10) * 0.06
        : c.state === 'climb' ? -1.1 : 0;
      c.rig.head.rotation.x = c.state === 'nibble' ? 0.5 : 0;
    }
    for (const [i, w] of c.rig.wings.entries()) {
      const s = i === 0 ? -1 : 1;
      const target = flying ? s * (0.15 + Math.sin(c.phase * 22) * 0.75) : s * 1.25;
      w.rotation.z += (target - w.rotation.z) * Math.min(1, dt * (flying ? 30 : 6));
    }
    if (c.kind === 'crow') {
      c.rig.body.rotation.x = c.state === 'peck' ? 0.45 + Math.max(0, Math.sin(c.phase * 7)) * 0.3
        : c.state === 'preen' ? 0.25 : flying ? 0.1 : 0;
      c.rig.head.rotation.y = c.state === 'preen' ? Math.sin(c.phase * 2.4) * 0.9 : 0;
    }
  }

  function diaryHtml() {
    const s = S();
    const known = list.filter(c => trust(c) > 0)
      .sort((a, b) => trust(b) - trust(a)).slice(0, 3)
      .map(c => `${esc(c.name)} the ${c.kind} (${trustWord(trust(c))}, ${Math.round(trust(c))})`).join(' · ');
    return `<p class="gp-note"><b>Squirrels &amp; crows</b> — ${list.filter(c => c.kind === 'squirrel').length} palm squirrels and ${list.filter(c => c.kind === 'crow').length} house crows live in the campus trees. Walk slow and they stay; charge and they are gone up the trunk. Feed them or watch quietly to earn trust — a fond crow brings back something shiny. ${known ? `Known to you: ${known}. ` : ''}Fed ${s.feeds ?? 0}, watched ${s.watches ?? 0}, shiny gifts ${s.gifts ?? 0}.</p>`;
  }

  return {
    list, nearest, interact, diaryHtml, foodInBag, trust,
    update(dt, mode) {
      if (mode && mode !== 'play' && mode !== 'title') return;
      const px = player.pos.x, pz = player.pos.z;
      const pSpeed = Math.hypot(player.vel?.x ?? 0, player.vel?.z ?? 0);
      for (const c of list) {
        const d = Math.hypot(c.x - px, c.z - pz);
        c.rig.group.visible = d < 130;
        if (d > 130) { // far residents cost nothing, but their day still passes
          c.cd = Math.max(0, c.cd - dt); c.t -= dt;
          if (c.t <= 0) { // settle at home rather than freezing mid-flight
            c.state = isNight() || api.zombie?.active ? 'roost' : c.kind === 'squirrel' ? 'forage' : 'perch';
            c.x = c.home.x + 1.2; c.z = c.home.z + 0.8;
            c.y = c.state === 'roost' ? c.home.y + 3.1 : c.state === 'perch' ? c.home.y + 2.7 : c.home.y;
            c.t = 10 + rnd() * 10;
          }
          continue;
        }
        updateCritter(c, dt, px, pz, pSpeed);
      }
    },
  };
}
