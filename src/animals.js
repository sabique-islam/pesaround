import * as THREE from 'three';
import { ITEMS } from './shops.js';
import { roadClearance } from './world/placement.js';

// Campus animals (run 56, Ivy's god mandate: "animals as fellow residents").
// Named dogs and cats live at real campus places — each has a territory, a
// favourite sleeping spot, a daily rhythm (dawn patrol, midday shade-sleep,
// evening adda, night curl-up), and a memory of the player: petting and
// feeding build a bond that persists in the save, a bonded dog greets you
// and trots beside you, and every dog occasionally adopts a passing student
// for a while, the way real campus dogs do. Pigeon flocks peck at the plaza
// and scatter when you charge through. Procedural low-poly bodies, simulated
// only near the player, hidden past 110 m so they cost nothing from afar.
//
// Run 75: animals at play. A bonded dog who is trotting with you will find
// a stick, drop it at your feet and stare at you until you throw it —
// fetch, with the chase, the proud return and a daily bond cap so love
// cannot be farmed. Dogs also play with each other unprompted (play-bow,
// chase, bow again) and cats groom and stretch in the sun, because a
// resident's day is not only about the player.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerpAngle = (a, b, t) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
  return a + d * clamp(t, 0, 1);
};

// name, place (real baked place), offset from its centre, coat, personality.
// Personalities: beggar (haunts food spots, sits up for your bag), guard
// (gate territory, barks at fast vehicles), shadow (adopts students often),
// sleeper (mostly asleep, unbothered), player (chases around open ground).
const ROSTER = {
  ec: [
    { kind: 'dog', name: 'Biscuit', place: 'Mini Canteen', dx: 6, dz: 4, coat: '#b98a56', belly: '#e8dcc4', pers: 'beggar', size: 1 },
    { kind: 'dog', name: 'Raja', place: 'Campus Entrance', dx: 4, dz: -6, coat: '#8a6a48', belly: '#d9c9a8', pers: 'guard', size: 1.08 },
    { kind: 'dog', name: 'Chinnu', place: 'Boys Hostel', dx: 8, dz: 6, coat: '#d8cdb8', belly: '#f2ead8', pers: 'shadow', size: 0.92 },
    { kind: 'dog', name: 'Kaalu', place: 'Parking Lot', dx: -6, dz: 8, coat: '#33302e', belly: '#5a554e', pers: 'sleeper', size: 1.02 },
    { kind: 'dog', name: 'Brownie', place: 'Plaza', dx: 5, dz: 5, coat: '#9c6b3f', belly: '#e0cba6', pers: 'player', size: 0.97 },
    { kind: 'dog', name: 'Moti', place: 'Vakula Canteen', dx: -5, dz: 5, coat: '#e3d9c2', belly: '#f6efdd', pers: 'beggar', size: 0.9 },
    { kind: 'dog', name: 'Sheru', place: 'PES Cricket Ground', dx: 10, dz: -8, coat: '#a87c4c', belly: '#e6d3ae', pers: 'player', size: 1.1 },
    { kind: 'dog', name: 'Rani', place: 'Pixel Park', dx: 7, dz: 7, coat: '#c4a06a', belly: '#efe0c2', pers: 'shadow', size: 0.95 },
    { kind: 'cat', name: 'Mittu', place: 'PESU Library', dx: 6, dz: 3, coat: '#8d8578', belly: '#ddd5c4', pers: 'sleeper', size: 1 },
    { kind: 'cat', name: 'Kaapi', place: 'Pixel Park Food Court', dx: -6, dz: 4, coat: '#4a4238', belly: '#8a7c66', pers: 'beggar', size: 0.95 },
    { kind: 'cat', name: 'Simba', place: 'Boys Hostel', dx: -7, dz: -5, coat: '#c98d4e', belly: '#f0dcba', pers: 'shadow', size: 1.05 },
    { kind: 'cat', name: 'Chikki', place: 'MRD Student Center', dx: 5, dz: -6, coat: '#e8e2d4', belly: '#faf5e8', pers: 'player', size: 0.9 },
  ],
  rr: [
    { kind: 'dog', name: 'Tiger', place: 'Admission Enquiry', dx: 5, dz: 5, coat: '#a87c4c', belly: '#e6d3ae', pers: 'guard', size: 1.08 },
    { kind: 'dog', name: 'Bunty', place: 'PES Food Court', dx: 7, dz: 4, coat: '#b98a56', belly: '#e8dcc4', pers: 'beggar', size: 0.98 },
    { kind: 'dog', name: 'Chotu', place: 'Sutta Galli Road', dx: 4, dz: -5, coat: '#8a6a48', belly: '#d9c9a8', pers: 'shadow', size: 0.88 },
    { kind: 'dog', name: 'Kaalu', place: 'PES Boys Hostel', dx: 8, dz: 6, coat: '#33302e', belly: '#5a554e', pers: 'sleeper', size: 1.02 },
    { kind: 'dog', name: 'Pinky', place: 'PES Lawn', dx: 6, dz: 6, coat: '#d8cdb8', belly: '#f2ead8', pers: 'player', size: 0.94 },
    { kind: 'dog', name: 'Rocky', place: 'PES University Cricket Ground', dx: 10, dz: -8, coat: '#9c6b3f', belly: '#e0cba6', pers: 'player', size: 1.1 },
    { kind: 'dog', name: 'Lucky', place: 'Student Lounge', dx: -5, dz: 5, coat: '#c4a06a', belly: '#efe0c2', pers: 'beggar', size: 0.96 },
    { kind: 'dog', name: 'Gunda', place: 'BE Block', dx: 7, dz: 7, coat: '#7a5c3e', belly: '#d9c9a8', pers: 'guard', size: 1.05 },
    { kind: 'cat', name: 'Mittu', place: 'Golden Jubilee Block', dx: 6, dz: 3, coat: '#8d8578', belly: '#ddd5c4', pers: 'sleeper', size: 1 },
    { kind: 'cat', name: 'Kaapi', place: 'South Thindies', dx: -6, dz: 4, coat: '#4a4238', belly: '#8a7c66', pers: 'beggar', size: 0.95 },
    { kind: 'cat', name: 'Simba', place: 'PES Boys Hostel', dx: -7, dz: -5, coat: '#c98d4e', belly: '#f0dcba', pers: 'shadow', size: 1.05 },
    { kind: 'cat', name: 'Chikki', place: 'MRD Block', dx: 5, dz: -6, coat: '#e8e2d4', belly: '#faf5e8', pers: 'player', size: 0.9 },
  ],
};
const FLOCKS = {
  ec: [{ place: 'Plaza', dx: -4, dz: -4 }, { place: 'Pixel Park Food Court', dx: 8, dz: 8 }],
  rr: [{ place: 'PES Lawn', dx: -5, dz: -5 }, { place: 'PES Food Court', dx: 9, dz: 7 }],
};

const PET_LINES = [
  n => `${n} leans into your hand, tail thumping the ground.`,
  n => `${n} sighs happily and presents the other ear.`,
  n => `${n} does a full-body wag. This is the best part of ${n}'s day.`,
  n => `${n} flops onto one side — belly rub protocol initiated.`,
];
const CAT_LINES = [
  n => `${n} permits exactly four strokes, then audits your technique.`,
  n => `${n} purrs like a small auto-rickshaw.`,
  n => `${n} headbutts your shin. You have been claimed.`,
];
const bondWord = b => b >= 75 ? 'your dog, basically' : b >= 50 ? 'devoted' : b >= 25 ? 'fond of you' : b >= 8 ? 'knows you' : 'campus regular';

function buildBody(def) {
  const dog = def.kind === 'dog';
  const s = def.size * (dog ? 1 : 0.62);
  const coat = new THREE.MeshLambertMaterial({ color: def.coat });
  const belly = new THREE.MeshLambertMaterial({ color: def.belly });
  const dark = new THREE.MeshLambertMaterial({ color: '#26221e' });
  const g = new THREE.Group();
  const body = new THREE.Group(); // pitches/rolls for sit/sleep/groom poses
  g.add(body);
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.30, 10, 8), coat);
  torso.scale.set(0.82, 0.78, 1.45); torso.position.y = 0.52; torso.castShadow = true;
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.24, 9, 7), belly);
  chest.scale.set(0.8, 0.85, 1.0); chest.position.set(0, 0.47, 0.30);
  body.add(torso, chest);
  const head = new THREE.Group(); head.position.set(0, 0.72, 0.46);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.175, 10, 8), coat);
  skull.scale.set(0.92, 0.9, 1.0); skull.castShadow = true;
  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.10, 8, 6), belly);
  snout.scale.set(0.78, 0.66, dog ? 1.5 : 0.9); snout.position.set(0, -0.045, 0.16);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5), dark);
  nose.position.set(0, -0.03, dog ? 0.30 : 0.24);
  head.add(skull, snout, nose);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 5), dark);
    eye.position.set(side * 0.085, 0.045, 0.145); head.add(eye);
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.065, dog ? 0.17 : 0.13, 5), coat);
    ear.position.set(side * 0.105, 0.16, -0.02);
    ear.rotation.z = side * (dog ? 0.85 : 0.25); // dogs: floppy, cats: upright
    head.add(ear);
  }
  body.add(head);
  const tail = new THREE.Group(); tail.position.set(0, 0.58, -0.42);
  const tailMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.045, dog ? 0.42 : 0.55, 6), coat);
  tailMesh.position.y = (dog ? 0.42 : 0.55) / 2; tailMesh.castShadow = true;
  tail.add(tailMesh); tail.rotation.x = dog ? -0.7 : -0.25;
  body.add(tail);
  const legs = [];
  for (const [lx, lz] of [[-0.15, 0.30], [0.15, 0.30], [-0.16, -0.30], [0.16, -0.30]]) {
    const hip = new THREE.Group(); hip.position.set(lx, 0.42, lz);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.036, 0.42, 6), coat);
    leg.position.y = -0.21; leg.castShadow = true;
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), belly);
    paw.scale.set(1, 0.55, 1.35); paw.position.set(0, -0.42, 0.03);
    hip.add(leg, paw); body.add(hip); legs.push(hip);
  }
  g.scale.setScalar(s);
  return { group: g, body, head, tail, legs };
}

export function createAnimals(deps) {
  const { scene, world, player, crowd, spatial, api, state, save, say, dialogue, place, sound, getHour, traffic } = deps;
  const campusId = api.campus === 'rr' ? 'rr' : 'ec';
  let seed = campusId === 'rr' ? 777 : 4242;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  state.animals ??= { bonds: {}, pets: 0, feeds: 0, throws: 0, fetchDay: '', fetchToday: 0 };

  const animals = [];
  for (const def of ROSTER[campusId]) {
    const at = place(def.place);
    if (!at) continue;
    const home = { x: at.x + def.dx, z: at.z + def.dz };
    // Nudge the home spot out of walls and off carriageways (Kaalu's first
    // parking-lot spot was 3.2 m into the road): try a ring of offsets and
    // keep the first clear of solids at animal height and off the road.
    let spot = null;
    for (let i = 0; i < 16 && !spot; i++) {
      const a = i * 2.4, r = i === 0 ? 0 : 2 + i * 0.9;
      const x = home.x + Math.sin(a) * r, z = home.z + Math.cos(a) * r;
      const y = spatial.groundAt(x, z);
      const probe = { x, z };
      spatial.collide(probe, 0.3, y + 0.1, y + 0.8);
      if (Math.hypot(probe.x - x, probe.z - z) < 0.05 && spatial.solidAt(x, z, y + 0.4) < 0 &&
          roadClearance(world, x, z).clearance > 0.4) spot = { x, z, y };
    }
    if (!spot) continue;
    const parts = buildBody(def);
    parts.group.position.set(spot.x, spot.y, spot.z);
    parts.group.visible = false;
    scene.add(parts.group);
    animals.push({
      ...def, id: `${campusId}:${def.name}`, home: spot, placeName: at.name,
      x: spot.x, z: spot.z, y: spot.y, yaw: rnd() * 6.28, speed: 0,
      state: 'sleep', t: rnd() * 20, tx: spot.x, tz: spot.z,
      followT: 0, followWho: null, petCd: 0, greetCd: 0, barkCd: 0, phase: rnd() * 6.28,
      playCd: rnd() * 60, fetchCd: 0, groomCd: 0, partner: null, playMid: null, playA: 0,
      ...parts,
    });
  }

  // Pigeons: three instanced meshes for every flock (body, head, wing pair
  // as one flapping plane pair via two instances per bird).
  const birds = [];
  for (const f of FLOCKS[campusId]) {
    const at = place(f.place);
    if (!at) continue;
    const home = { x: at.x + f.dx, z: at.z + f.dz };
    home.y = spatial.groundAt(home.x, home.z);
    for (let i = 0; i < 12; i++) {
      birds.push({
        home, x: home.x + (rnd() - 0.5) * 7, z: home.z + (rnd() - 0.5) * 7, y: home.y,
        yaw: rnd() * 6.28, state: 'peck', t: rnd() * 4, phase: rnd() * 6.28,
        tx: 0, tz: 0, orbit: 0, grey: 0.45 + rnd() * 0.35,
      });
    }
  }
  const birdMat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  const mkInst = (geo, n) => {
    const im = new THREE.InstancedMesh(geo, birdMat, Math.max(1, n));
    im.frustumCulled = false; im.castShadow = true; scene.add(im); return im;
  };
  const birdBody = mkInst(new THREE.SphereGeometry(0.11, 8, 6), birds.length);
  const birdHead = mkInst(new THREE.SphereGeometry(0.055, 7, 5), birds.length);
  const birdWing = mkInst(new THREE.BoxGeometry(0.34, 0.012, 0.16), birds.length * 2);
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(),
    _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
  birds.forEach((b, i) => {
    birdBody.setColorAt(i, _c.setHSL(0.6, 0.08, b.grey));
    birdHead.setColorAt(i, _c.setHSL(0.55, 0.25, b.grey * 0.75));
    birdWing.setColorAt(i * 2, _c.setHSL(0.6, 0.08, b.grey * 0.9));
    birdWing.setColorAt(i * 2 + 1, _c.setHSL(0.6, 0.08, b.grey * 0.9));
  });
  for (const im of [birdBody, birdHead, birdWing]) if (im.instanceColor) im.instanceColor.needsUpdate = true;

  const bond = a => state.animals.bonds[a.id] ?? 0;
  const foodInBag = () => Object.keys(state.inventory)
    .filter(id => ITEMS[id]?.kind === 'food' && id !== 'chocolate' && state.inventory[id] > 0)
    .sort((a, b) => ITEMS[a].price - ITEMS[b].price)[0] ?? null;
  const hour = () => getHour?.() ?? 10;
  // Daily rhythm: deep night and midday heat are for sleeping; dawn and
  // evening are patrol/adda hours. Sleepers sleep through almost everything.
  function sleepy(a) {
    const h = hour();
    if (h >= 22.5 || h < 5) return true;
    if (a.pers === 'sleeper') return !(h >= 6 && h < 9) && !(h >= 16.5 && h < 19.5);
    if (h >= 12.5 && h < 15) return a.kind === 'cat' || a.pers !== 'player';
    return false;
  }

  // One stick in the world at a time: offered at your feet, flying, landed,
  // or carried back in a proud mouth.
  const stickMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.55, 5),
    new THREE.MeshLambertMaterial({ color: '#7a5c3e' }));
  stickMesh.rotation.z = Math.PI / 2; stickMesh.visible = false; stickMesh.castShadow = true;
  scene.add(stickMesh);
  const stick = { phase: 'none', dog: null, x: 0, z: 0, y: 0, fx: 0, fz: 0, fy: 0, tx: 0, tz: 0, t: 0 };
  let playSayCd = 0;
  const busy = (withPanel = true) => (withPanel && api.panelOpen) || api.zombie?.active ||
    api.missions?.active || api.lunch?.active || api.dating?.active || api.cricket?.active ||
    api.hoops?.active || api.badminton?.active || api.tabletennis?.active || api.carrom?.active ||
    api.seminar?.active || api.academics?.studying || api.academics?.exam;
  function endFetch(cd = 60, keepState = false) {
    const dog = stick.dog;
    stick.phase = 'none'; stick.dog = null; stickMesh.visible = false;
    if (dog) { dog.fetchCd = Math.max(dog.fetchCd, cd);
      if (!keepState && dog.state.startsWith('fetch')) { dog.state = 'idle'; dog.t = 4; dog.speed = 0; } }
  }
  // Water is not a fetch field: landing, chase path and play orbits all
  // stay out of the baked lake/pool polygons.
  const waterAreas = (world.areas ?? []).filter(ar => (ar.kind === 'water' || ar.kind === 'pool') && ar.pts?.length >= 3)
    .map(ar => { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
      for (const [x, z] of ar.pts) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
      return { pts: ar.pts, x0, z0, x1, z1 }; });
  function inWater(x, z) {
    for (const ar of waterAreas) {
      if (x < ar.x0 || x > ar.x1 || z < ar.z0 || z > ar.z1) continue;
      let c = false; const pts = ar.pts;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const xi = pts[i][0], zi = pts[i][1], xj = pts[j][0], zj = pts[j][1];
        if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
      }
      if (c) return true;
    }
    return false;
  }
  function fetchOffer() {
    if (stick.phase !== 'offered' || !stick.dog) return null;
    const a = stick.dog, d = Math.hypot(a.x - player.pos.x, a.z - player.pos.z);
    return d < 2.9 && Math.abs(a.y - player.pos.y) < 2.2 && !player.vehicle && !player.flying && !player.seat && !player.swimming
      ? { a, d } : null;
  }
  function throwStick(a) {
    const dir = player.facing ?? (player.yaw ?? 0) + Math.PI;
    // A real throw, angled off whatever is in the way: never into the
    // carriageway, a wall or the lake, and the chase path stays dry too.
    // Nowhere clear at all: no throw — the offer stands, she keeps waiting.
    let lx = null, lz = null;
    outer: for (const off of [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35]) {
      for (let dist = 15; dist >= 6; dist -= 1.5) {
        const x = player.pos.x + Math.sin(dir + off) * dist, z = player.pos.z + Math.cos(dir + off) * dist;
        if (roadClearance(world, x, z).clearance <= 0.4 || inWater(x, z) ||
            spatial.solidAt(x, z, spatial.groundAt(x, z) + 0.4) >= 0) continue;
        let dry = true;
        for (let k = 1; k < 5 && dry; k++) {
          const sx = player.pos.x + (x - player.pos.x) * k / 5, sz = player.pos.z + (z - player.pos.z) * k / 5;
          if (inWater(sx, sz) || roadClearance(world, sx, sz).clearance <= -0.2) dry = false;
        }
        if (dry) { lx = x; lz = z; break outer; }
      }
    }
    if (lx === null) { say(`Nowhere clear to throw — ${a.name} keeps the stick, hopeful.`); return; }
    stick.phase = 'flying'; stick.t = 0;
    stick.fx = player.pos.x + Math.sin(dir) * 0.5; stick.fz = player.pos.z + Math.cos(dir) * 0.5;
    stick.fy = player.pos.y + 1.25; stick.tx = lx; stick.tz = lz;
    a.state = 'fetch-chase'; a.t = 22; a.followT = Math.max(a.followT, 30);
    say(`You throw the stick. ${a.name} is already gone.`);
    sound?.blip?.('talk');
  }

  function nearest() {
    if (player.vehicle || player.flying || player.seat) return null;
    const offer = fetchOffer();
    if (offer) return offer; // the stick at your feet outranks petting, even on pet cooldown
    let best = null;
    for (const a of animals) {
      if (a.petCd > 0) continue; // just petted/fed: F belongs to the shop/Muse/student now
      if (a.state === 'fetch-chase' || a.state === 'fetch-return') continue; // mid-fetch: petting her idle would strand the stick
      const d = Math.hypot(a.x - player.pos.x, a.z - player.pos.z);
      if (d < 2.6 && Math.abs(a.y - player.pos.y) < 2.2 && (!best || d < best.d)) best = { a, d };
    }
    return best;
  }

  function interact() {
    const offer = fetchOffer();
    if (offer) { throwStick(offer.a); return true; }
    const hit = nearest();
    if (!hit) return false;
    const a = hit.a, food = foodInBag();
    if (api.rewardsOff?.()) { // creative/cheats: affection yes, bond farming no
      a.state = 'idle'; a.t = Math.max(a.t, 4); a.petCd = 20;
      say(`${a.name} accepts the attention. (Rewards paused — no bond, nothing fed.)`);
      sound?.blip?.('talk'); return true;
    }
    a.followWho = null;
    if (a.state === 'sleep') { a.state = 'idle'; a.t = 6; }
    if (food && a.petCd <= 0) {
      // Feeding beats petting when you carry food: one item, real bond.
      state.inventory[food]--;
      if (!state.inventory[food]) delete state.inventory[food];
      const before = bond(a);
      state.animals.bonds[a.id] = clamp(before + 9, 0, 100);
      state.animals.feeds++;
      a.petCd = 45; a.followT = a.kind === 'dog' ? 90 : 0; a.state = 'idle'; a.t = 5;
      api.gainXp(4, `fed ${a.name}`);
      dialogue(a.name, a.kind === 'cat'
        ? `*accepts the ${ITEMS[food].name.toLowerCase()} like tribute*`
        : `*wolfs the ${ITEMS[food].name.toLowerCase()}, then looks for seconds*`, 3.6);
      say(`${a.name} — ${bondWord(bond(a))} · bond ${Math.round(bond(a))}`);
      sound?.blip?.('eat');
    } else {
      const before = bond(a);
      if (a.petCd <= 0) {
        state.animals.bonds[a.id] = clamp(before + 2.5, 0, 100);
        state.animals.pets++;
        a.petCd = 20;
        api.gainXp(2, `petted ${a.name}`);
        if (bond(a) >= 25 && before < 25) dialogue(a.name, `*${a.name} has decided you are one of ${a.kind === 'cat' ? 'the staff' : 'the pack'} now*`, 4);
      }
      a.state = 'idle'; a.t = Math.max(a.t, 4);
      const lines = a.kind === 'cat' ? CAT_LINES : PET_LINES;
      say(lines[Math.floor(rnd() * lines.length)](a.name) +
        (food ? '' : ` · ${a.name} is a ${bondWord(bond(a))} (${Math.round(bond(a))})`));
      sound?.blip?.('talk');
      if (a.kind === 'dog' && bond(a) >= 25) a.followT = Math.max(a.followT, 45);
    }
    save();
    return true;
  }

  function moveToward(a, tx, tz, speed, dt) {
    const dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz);
    if (d < 0.05) { a.speed = 0; return d; }
    const want = Math.atan2(dx, dz);
    a.yaw = lerpAngle(a.yaw, want, dt * 5);
    const step = Math.min(d, speed * dt);
    a.x += Math.sin(a.yaw) * step; a.z += Math.cos(a.yaw) * step;
    a.speed = speed;
    const probe = { x: a.x, z: a.z };
    spatial.collide(probe, 0.28, a.y + 0.1, a.y + 0.8);
    a.x = probe.x; a.z = probe.z;
    a.y = spatial.groundAt(a.x, a.z, a.y + 1.0);
    return d - step;
  }

  let threatVehicles = [];
  function updateAnimal(a, dt, px, pz, pSpeed) {
    a.t -= dt; a.petCd = Math.max(0, a.petCd - dt);
    a.greetCd = Math.max(0, a.greetCd - dt); a.barkCd = Math.max(0, a.barkCd - dt);
    a.playCd = Math.max(0, a.playCd - dt); a.fetchCd = Math.max(0, a.fetchCd - dt);
    a.groomCd = Math.max(0, a.groomCd - dt);
    const dPlayer = Math.hypot(a.x - px, a.z - pz);
    // Traffic sense: a fast vehicle bearing down — yours or ambient traffic —
    // sends any animal darting sideways out of the lane. Road-wise, never roadkill.
    for (const v of threatVehicles) {
      if (Math.abs(v.v ?? 0) <= 4) continue;
      const dv = Math.hypot(a.x - v.x, a.z - v.z);
      if (dv >= 9 || Math.abs(a.y - (v.y ?? a.y)) >= 2) continue;
      const yaw = v.yaw ?? v.heading ?? 0;
      if (v === player.vehicle && a.pers === 'guard' && a.barkCd <= 0 && dv > 5) {
        a.barkCd = 14; a.state = 'idle'; a.t = 2.5;
        a.yaw = Math.atan2(v.x - a.x, v.z - a.z);
        say(`${a.name} barks at the ${v.m.name} — gate security, self-appointed.`);
      } else if (dv < 6) {
        if (stick.dog === a) endFetch(60, true); // traffic beats fetch, always
        a.state = 'flee'; a.t = 1.6;
        const side = ((a.x - v.x) * Math.cos(yaw) - (a.z - v.z) * Math.sin(yaw)) >= 0 ? 1 : -1;
        a.tx = a.x + Math.cos(yaw) * side * 7; a.tz = a.z - Math.sin(yaw) * side * 7;
      }
      break;
    }
    // Charging a cat scatters it whatever it was doing — walk, don't charge.
    if (a.kind === 'cat' && a.state !== 'flee' && dPlayer < 2.2 && pSpeed > 3.2 && bond(a) < 40 && !player.vehicle) {
      a.state = 'flee'; a.t = 1.4;
      a.tx = a.x + (a.x - px) * 3; a.tz = a.z + (a.z - pz) * 3;
      say(`${a.name} vanishes like a rumour. Walk, don't charge, for cats.`);
    }
    // A bonded dog who spots you comes to say hello, once in a while.
    const playerBusy = busy();
    if (a.kind === 'dog' && bond(a) >= 50 && dPlayer < 26 && dPlayer > 3 && !playerBusy &&
        a.greetCd <= 0 && a.followT <= 0 && !a.followWho && !player.vehicle && !sleepy(a)) {
      a.greetCd = 240; a.followT = 60;
      say(`${a.name} spots you across ${a.placeName} and comes trotting over.`);
    }
    switch (a.state) {
      case 'sleep': {
        a.speed = 0;
        if (dPlayer < 1.6 && pSpeed > 3.5) { a.state = 'idle'; a.t = 5; say(`${a.name} wakes with a start. Rude.`); }
        else if (!sleepy(a) && a.t <= 0) { a.state = 'idle'; a.t = 3 + rnd() * 6; }
        else if (a.t <= 0) a.t = 20 + rnd() * 30;
        break;
      }
      case 'flee': {
        moveToward(a, a.tx, a.tz, a.kind === 'cat' ? 5.2 : 4.6, dt);
        if (a.t <= 0) { a.state = 'idle'; a.t = 4 + rnd() * 5; }
        break;
      }
      case 'wander': {
        const left = moveToward(a, a.tx, a.tz, a.kind === 'cat' ? 1.1 : 1.7, dt);
        if (left < 0.4 || a.t <= 0) { a.state = 'idle'; a.t = 3 + rnd() * 8; }
        break;
      }
      case 'follow': {
        const who = a.followWho;
        // Left behind is left behind: mounting up, teleporting away, or the
        // adopted student sitting down / going down ends the escort at once
        // instead of a 30 s trek after a vehicle or into a classroom seat.
        if ((!who && (player.vehicle || player.swimming || dPlayer > 70)) ||
            (who && (who.mode !== 'walk' || who.down))) {
          a.state = 'idle'; a.t = 4; a.followWho = null; a.followT = 0; a.speed = 0; break;
        }
        const tx = who ? who.x : px, tz = who ? who.z : pz;
        const d = Math.hypot(tx - a.x, tz - a.z);
        if (d > 2.2) moveToward(a, tx + Math.sin(a.phase) * 1.2, tz + Math.cos(a.phase) * 1.2,
          clamp(d * 0.9, 1.6, 5.4), dt);
        else { a.speed = 0; a.yaw = lerpAngle(a.yaw, Math.atan2(tx - a.x, tz - a.z), dt * 4); }
        if (a.t <= 0) { a.state = 'idle'; a.t = 4; a.followWho = null; }
        break;
      }
      case 'fetch-offer': { // stick at your feet, eyes on you, whole body wagging
        if (api.panelOpen) a.t += dt; // she waits while you read — no expiring behind a panel
        const d = Math.hypot(px - a.x, pz - a.z);
        if (d > 2.0) moveToward(a, px, pz, 3.4, dt);
        else { a.speed = 0; a.yaw = lerpAngle(a.yaw, Math.atan2(px - a.x, pz - a.z), dt * 5); }
        stick.x = (a.x + px) / 2; stick.z = (a.z + pz) / 2;
        stick.y = spatial.groundAt(stick.x, stick.z) + 0.05;
        if (a.t <= 0) { endFetch(90); say(`${a.name} picks the stick back up. Another time, then.`); }
        break;
      }
      case 'fetch-chase': {
        moveToward(a, stick.tx, stick.tz, 5.6, dt);
        if (stick.phase === 'landed' && Math.hypot(stick.x - a.x, stick.z - a.z) < 0.8) {
          stick.phase = 'carried'; a.state = 'fetch-return'; a.t = 25;
        } else if (a.t <= 0) { endFetch(60); say(`${a.name} loses the stick in the grass. It happens to the best.`); }
        break;
      }
      case 'fetch-return': {
        const d = Math.hypot(px - a.x, pz - a.z);
        if (d > 2.1) moveToward(a, px, pz, 5.0, dt);
        else {
          a.speed = 0; stick.phase = 'offered'; a.state = 'fetch-offer'; a.t = 30;
          a.followT = Math.max(a.followT, 45);
          if (api.rewardsOff?.()) say(`${a.name} drops the stick at your feet. Again? (Rewards paused.)`);
          else {
            const today = new Date().toDateString();
            if (state.animals.fetchDay !== today) { state.animals.fetchDay = today; state.animals.fetchToday = 0; }
            state.animals.throws = (state.animals.throws ?? 0) + 1;
            state.animals.fetchToday++;
            if (state.animals.fetchToday <= 8) {
              state.animals.bonds[a.id] = clamp(bond(a) + 1.5, 0, 100);
              api.gainXp(2, `fetch with ${a.name}`);
              say(`${a.name} drops the stick at your feet, delighted with both of you · bond ${Math.round(bond(a))}`);
            } else say(`${a.name} drops the stick at your feet. Pure joy now — the bond is already made.`);
            save();
          }
          sound?.blip?.('talk');
        }
        if (a.t <= 0 && a.state === 'fetch-return') { endFetch(60); say(`${a.name} gives up catching you and drops the stick. Walk slower, human.`); }
        break;
      }
      case 'play': { // two dogs, one orbit, periodic play-bows
        const other = a.partner;
        if (!other || other.state !== 'play' || a.t <= 0 || sleepy(a)) {
          a.state = 'idle'; a.t = 4 + rnd() * 5; a.partner = null; a.speed = 0; break;
        }
        a.playA += dt * 1.15;
        const bowPhase = Math.sin(performance.now() / 1000 * 0.9 + a.phase) > 0.72;
        a._bow = bowPhase ? 1 : 0;
        const tx = a.playMid.x + Math.sin(a.playA) * 3.2, tz = a.playMid.z + Math.cos(a.playA) * 3.2;
        if (bowPhase && Math.hypot(tx - a.x, tz - a.z) < 2.4) {
          a.speed = 0; a.yaw = lerpAngle(a.yaw, Math.atan2(other.x - a.x, other.z - a.z), dt * 5);
        } else moveToward(a, tx, tz, 3.7, dt);
        break;
      }
      case 'groom': { // cats: wash, stretch, audit the world, in that order
        a.speed = 0;
        if (a.t <= 0) { a.state = 'idle'; a.t = 3 + rnd() * 6; }
        break;
      }
      default: { // idle: sit/stand, watch the world, decide what's next
        a.speed = 0;
        if (dPlayer < 7 && !player.vehicle) a.yaw = lerpAngle(a.yaw, Math.atan2(px - a.x, pz - a.z), dt * 3);
        if (a.t > 0) break;
        const roll = rnd();
        const deepNight = hour() >= 22.5 || hour() < 5;
        if (a.kind === 'cat' && a.groomCd <= 0 && !deepNight) { // groom first, then the nap — but deep night is for sleeping
          a.state = 'groom'; a.t = 6 + rnd() * 5; a.groomCd = 240; break; // cooldown from the start: an interrupted groom still counts
        }
        if (sleepy(a) && Math.hypot(a.x - a.home.x, a.z - a.home.z) < 14) { a.state = 'sleep'; a.t = 25 + rnd() * 40; break; }
        if (a.kind === 'dog' && a.followT > 0 && !player.vehicle) { a.state = 'follow'; a.t = Math.min(a.followT, 30); }
        else if (a.kind === 'dog' && a.pers !== 'sleeper' && a.playCd <= 0 && roll < 0.65 &&
            hour() >= 6 && hour() <= 20.5 && !sleepy(a) && !api.zombie?.active && !api.missions?.active) {
          // Find a playmate: another awake dog nearby, neither on escort duty.
          let mate = null, md = 21;
          for (const b of animals) {
            if (b === a || b.kind !== 'dog' || b.playCd > 0 || b.followT > 0 || sleepy(b)) continue;
            if (b.state !== 'idle' && b.state !== 'wander') continue;
            const d = Math.hypot(b.x - a.x, b.z - a.z);
            if (d < md) { md = d; mate = b; }
          }
          const mid = mate && { x: (a.x + mate.x) / 2, z: (a.z + mate.z) / 2 };
          // The whole orbit (r=3.2) must clear the carriageway and stay dry,
          // not just its midpoint — a clear centre still chases through traffic.
          const orbitClear = mid && Array.from({ length: 8 }, (_, k) => k * Math.PI / 4)
            .every(ang => { const ox = mid.x + Math.sin(ang) * 3.2, oz = mid.z + Math.cos(ang) * 3.2;
              return roadClearance(world, ox, oz).clearance > 0.4 && !inWater(ox, oz); });
          if (mate && orbitClear) {
            for (const [d, off] of [[a, 0], [mate, Math.PI]]) {
              d.state = 'play'; d.partner = d === a ? mate : a; d.playMid = mid;
              d.playA = Math.atan2(d.x - mid.x, d.z - mid.z) + off * 0; d.t = 13 + rnd() * 6;
              d.playCd = 200 + rnd() * 120; d.followWho = null;
            }
            if (dPlayer < 26 && playSayCd <= 0) {
              playSayCd = 180;
              say(`${a.name} play-bows at ${mate.name}. ${mate.name} accepts. The chase is on.`);
            }
          } else { a.state = 'wander'; pickWander(a); }
        }
        else if (a.pers === 'shadow' && roll < 0.4 && crowd?.list) {
          // Adopt a passing student for a bit — the defining campus-dog move.
          const near = crowd.list.filter(p => p.mode === 'walk' && !p.down &&
            Math.hypot(p.x - a.x, p.z - a.z) < 16 && Math.abs((p.y ?? a.y) - a.y) < 2);
          if (near.length) { a.followWho = near[Math.floor(rnd() * near.length)]; a.state = 'follow'; a.t = 18 + rnd() * 22; }
          else { a.state = 'wander'; pickWander(a); }
        } else if (roll < (a.pers === 'sleeper' ? 0.25 : 0.65)) { a.state = 'wander'; pickWander(a); }
        else if (sleepy(a)) { a.state = 'sleep'; a.t = 25 + rnd() * 40; }
        else a.t = 3 + rnd() * 7;
      }
    }
    if (a.followT > 0) {
      a.followT -= dt;
      if (!['follow', 'flee', 'play', 'groom'].includes(a.state) && !a.state.startsWith('fetch') &&
          a.kind === 'dog' && !player.vehicle && !sleepy(a)) {
        a.state = 'follow'; a.t = Math.min(a.followT, 30); a.followWho = null;
      }
      if (player.vehicle || Math.hypot(a.x - px, a.z - pz) > 70) a.followT = 0; // left behind: goes home
    }
    // Pose: gait swing while moving, curl to sleep, sit to beg/idle, tail
    // wag speed tells you how the animal feels about you right now.
    const t = performance.now() / 1000 + a.phase;
    const moving = a.speed > 0.1;
    const wag = a.state === 'sleep' ? 0.4 : a.state === 'play' || a.state.startsWith('fetch') ? 14 : dPlayer < 6 ? 9 + bond(a) * 0.08 : 3.5;
    a.tail.rotation.y = Math.sin(t * wag) * (a.state === 'sleep' ? 0.08 : 0.55);
    a.tail.rotation.x = a.kind === 'cat' ? -0.25 + Math.sin(t * 1.7) * 0.3 : (moving ? -0.95 : -0.55);
    const curl = a.state === 'sleep' ? 1 : 0;
    a._curl = (a._curl ?? 0) + (curl - (a._curl ?? 0)) * Math.min(1, dt * 2.5);
    const sit = !moving && a.state !== 'sleep' && (a.pers === 'beggar' && dPlayer < 8 || a.kind === 'cat' || a.state === 'fetch-offer') ? 1 : 0;
    a._sit = (a._sit ?? 0) + (sit - (a._sit ?? 0)) * Math.min(1, dt * 4);
    a._bowSm = (a._bowSm ?? 0) + ((a.state === 'play' ? a._bow ?? 0 : 0) - (a._bowSm ?? 0)) * Math.min(1, dt * 6);
    const groomDip = a.state === 'groom' ? Math.max(0, Math.sin(t * 1.4)) : 0;
    a.body.position.y = -0.30 * a._curl - 0.16 * a._sit - 0.10 * a._bowSm + (a.state === 'sleep' ? Math.sin(t * 1.6) * 0.012 : 0);
    a.body.rotation.x = -0.38 * a._sit + 0.12 * a._curl + 0.42 * a._bowSm + 0.18 * groomDip;
    a.body.rotation.z = 0.5 * a._curl;
    a.head.rotation.x = 0.55 * a._curl - 0.25 * a._sit - 0.3 * a._bowSm + (a.state === 'groom' ? Math.max(0, Math.sin(t * 1.4)) * 0.55 : a.state === 'idle' && a.kind === 'cat' ? Math.max(0, Math.sin(t * 0.9)) * 0.35 : 0);
    a.head.rotation.y = moving || a.state === 'sleep' ? 0 : Math.sin(t * 0.6) * 0.35;
    const stride = moving ? clamp(a.speed / 2.2, 0.4, 1.6) : 0;
    a._gait = (a._gait ?? 0) + dt * (4 + a.speed * 2.6) * (moving ? 1 : 0);
    a.legs.forEach((leg, i) => {
      const diag = (i === 0 || i === 3) ? 0 : Math.PI; // trot: diagonal pairs
      leg.rotation.x = moving ? Math.sin(a._gait + diag) * 0.55 * stride
        : a._curl * (i < 2 ? -1.25 : 1.25) + a._sit * (i < 2 ? 0.12 : -1.35)
          + a._bowSm * (i < 2 ? -1.15 : 0.25)
          + (a.state === 'groom' && i === 0 ? -0.9 * Math.max(0, Math.sin(t * 1.4)) : 0);
    });
    a.group.position.set(a.x, a.y, a.z);
    a.group.rotation.y = a.yaw;
  }
  function pickWander(a) {
    const r = a.kind === 'cat' ? 9 : a.pers === 'guard' ? 13 : 20;
    for (let i = 0; i < 6; i++) { // territory yes, carriageway no
      const ang = rnd() * Math.PI * 2, dist = 3 + rnd() * r;
      a.tx = a.home.x + Math.sin(ang) * dist;
      a.tz = a.home.z + Math.cos(ang) * dist;
      if (roadClearance(world, a.tx, a.tz).clearance > 0.4) break;
      if (i === 5) { a.tx = a.home.x; a.tz = a.home.z; }
    }
    a.t = 14 + rnd() * 10;
  }

  function updateBirds(dt, px, pz, pSpeed) {
    const t = performance.now() / 1000;
    birds.forEach((b, i) => {
      const dPlayer = Math.hypot(b.x - px, b.z - pz);
      const v = player.vehicle;
      const h = hour(), night = h >= 22.5 || h < 5;
      if (night && b.state !== 'roost') { b.state = 'roost'; }
      else if (!night && b.state === 'roost') { b.state = 'land'; }
      const threat = (dPlayer < 3.4 && pSpeed > 2.6) || dPlayer < 1.7 ||
        (v && Math.hypot(b.x - v.x, b.z - v.z) < 5 && Math.abs(v.v ?? 0) > 3);
      if (b.state === 'peck' && threat) {
        b.state = 'fly'; b.t = 5 + rnd() * 4; b.orbit = rnd() * Math.PI * 2;
        if (i % 12 === 0) sound?.blip?.('talk');
      }
      if (b.state === 'roost') {
        // Night: up on the ledges, out of the plaza — they return at dawn.
        const tx = b.home.x + Math.sin(b.phase * 7) * 6, tz = b.home.z + Math.cos(b.phase * 7) * 6;
        const k = Math.min(1, dt * 1.4);
        b.x += (tx - b.x) * k; b.z += (tz - b.z) * k;
        b.y += (b.home.y + 8 + Math.sin(b.phase * 3) * 1.5 - b.y) * Math.min(1, dt * 1.8);
      } else if (b.state === 'fly') {
        b.t -= dt; b.orbit += dt * 0.85;
        const R = 9 + Math.sin(b.phase) * 3;
        const tx = b.home.x + Math.sin(b.orbit) * R, tz = b.home.z + Math.cos(b.orbit) * R;
        const ty = b.home.y + 6.5 + Math.sin(t * 0.9 + b.phase) * 1.6;
        const k = Math.min(1, dt * 1.6);
        b.yaw = lerpAngle(b.yaw, Math.atan2(tx - b.x, tz - b.z), dt * 3);
        b.x += (tx - b.x) * k; b.z += (tz - b.z) * k; b.y += (ty - b.y) * Math.min(1, dt * 2.2);
        if (b.t <= 0 && dPlayer > 7) { b.state = 'land'; }
      } else if (b.state === 'land') {
        b.tx = b.home.x + Math.sin(b.phase * 7) * 3.4; b.tz = b.home.z + Math.cos(b.phase * 7) * 3.4;
        const k = Math.min(1, dt * 1.8);
        b.yaw = lerpAngle(b.yaw, Math.atan2(b.tx - b.x, b.tz - b.z), dt * 3);
        b.x += (b.tx - b.x) * k; b.z += (b.tz - b.z) * k;
        b.y += (spatial.groundAt(b.x, b.z) - b.y) * Math.min(1, dt * 2.4);
        if (Math.abs(b.y - spatial.groundAt(b.x, b.z)) < 0.06) { b.state = 'peck'; b.t = rnd() * 3; }
      } else {
        b.t -= dt;
        if (b.t <= 0) {
          b.t = 1.5 + rnd() * 3.5;
          b.tx = b.home.x + (rnd() - 0.5) * 8; b.tz = b.home.z + (rnd() - 0.5) * 8;
        }
        const d = Math.hypot(b.tx - b.x, b.tz - b.z);
        if (d > 0.25) {
          b.yaw = lerpAngle(b.yaw, Math.atan2(b.tx - b.x, b.tz - b.z), dt * 6);
          b.x += Math.sin(b.yaw) * dt * 0.55; b.z += Math.cos(b.yaw) * dt * 0.55;
        }
        b.y = spatial.groundAt(b.x, b.z);
      }
      const flying = b.state === 'fly' || b.state === 'land' || (b.state === 'roost' && b.y < b.home.y + 6); // settled roost: wings folded
      const peck = !flying && Math.max(0, Math.sin(t * 5 + b.phase * 9)) ** 3;
      _e.set(peck * 0.7, b.yaw, 0); _q.setFromEuler(_e);
      _v.set(b.x, b.y + 0.13, b.z); _s.set(0.85, 0.8, 1.35);
      _m.compose(_v, _q, _s); birdBody.setMatrixAt(i, _m);
      _v.set(b.x + Math.sin(b.yaw) * 0.13, b.y + 0.21 - peck * 0.09, b.z + Math.cos(b.yaw) * 0.13);
      _s.set(1, 1, 1); _m.compose(_v, _q, _s); birdHead.setMatrixAt(i, _m);
      const flap = flying ? Math.sin(t * 17 + b.phase * 7) * 0.95 : 0.06;
      for (const side of [-1, 1]) {
        _e.set(0, b.yaw, side * flap); _q.setFromEuler(_e);
        _v.set(b.x + Math.cos(b.yaw) * side * 0.17, b.y + 0.17, b.z - Math.sin(b.yaw) * side * 0.17);
        _s.set(flying ? 1 : 0.45, 1, 1);
        _m.compose(_v, _q, _s); birdWing.setMatrixAt(i * 2 + (side + 1) / 2, _m);
      }
    });
    birdBody.instanceMatrix.needsUpdate = true;
    birdHead.instanceMatrix.needsUpdate = true;
    birdWing.instanceMatrix.needsUpdate = true;
    const anyNear = birds.some(b => Math.hypot(b.x - px, b.z - pz) < 110);
    birdBody.visible = birdHead.visible = birdWing.visible = anyNear;
  }

  return {
    list: animals, birds, nearest, interact, bond, foodInBag, fetchOffer,
    update(dt, mode) {
      if (mode === 'title') return;
      const px = player.pos.x, pz = player.pos.z;
      const pSpeed = player.vehicle ? Math.abs(player.vehicle.v ?? 0)
        : Math.hypot(player.vel?.x ?? 0, player.vel?.z ?? 0);
      threatVehicles = player.vehicle ? [player.vehicle] : [];
      if (traffic?.cars) for (const c of traffic.cars)
        if (Math.abs(c.x - px) < 140 && Math.abs(c.z - pz) < 140) threatVehicles.push(c);
      playSayCd = Math.max(0, playSayCd - dt);
      // Fetch lifecycle: abandon cleanly, fly the stick, offer a new game.
      if (stick.dog && (player.vehicle || player.flying || player.seat || player.swimming || busy(false) ||
          Math.hypot(stick.dog.x - px, stick.dog.z - pz) > 45)) endFetch(60);
      if (stick.phase === 'flying') {
        stick.t += dt / 0.85;
        const k = Math.min(1, stick.t);
        stick.x = stick.fx + (stick.tx - stick.fx) * k;
        stick.z = stick.fz + (stick.tz - stick.fz) * k;
        stick.y = stick.fy + (spatial.groundAt(stick.tx, stick.tz) + 0.05 - stick.fy) * k +
          Math.sin(k * Math.PI) * 2.1;
        if (k >= 1) { stick.phase = 'landed'; stick.x = stick.tx; stick.z = stick.tz;
          stick.y = spatial.groundAt(stick.x, stick.z) + 0.05; }
      } else if (stick.phase === 'carried' && stick.dog) {
        const a = stick.dog;
        stick.x = a.x + Math.sin(a.yaw) * 0.42; stick.z = a.z + Math.cos(a.yaw) * 0.42;
        stick.y = a.y + 0.42;
      }
      if (stick.phase !== 'none') {
        stickMesh.visible = true;
        stickMesh.position.set(stick.x, stick.y, stick.z);
        stickMesh.rotation.y = stick.dog?.yaw ?? 0;
      }
      if (stick.phase === 'none' && !busy() && !player.vehicle && !player.flying && !player.seat && !player.swimming) {
        for (const a of animals) {
          if (a.kind !== 'dog' || bond(a) < 25 || a.fetchCd > 0 || a.followT <= 0 || sleepy(a)) continue;
          if (a.state !== 'follow' && a.state !== 'idle') continue;
          if (a.followWho) continue; // escorting a student is a job, not an interruption
          const d = Math.hypot(a.x - px, a.z - pz);
          if (d < 1.6 || d > 14 || Math.abs(a.y - player.pos.y) >= 2.2) continue;
          stick.phase = 'offered'; stick.dog = a;
          a.state = 'fetch-offer'; a.t = 30;
          say(`${a.name} drops a stick at your feet and stares at you. Then at the stick. Then at you.`);
          break;
        }
      }
      for (const a of animals) {
        const d = Math.hypot(a.x - px, a.z - pz);
        a.group.visible = d < 110;
        if (d < 130) updateAnimal(a, dt, px, pz, pSpeed);
        else if (a.state === 'follow') { a.state = 'idle'; a.followWho = null; a.followT = 0; }
      }
      updateBirds(dt, px, pz, pSpeed);
    },
  };
}
