import { randomFrom } from './util.js';
import * as THREE from 'three';
import { LOOKS, hang, limbPose, metricsOf, normalizeLook, gaitFor, partGeometry, strideFor } from './character.js';
import { detailMaterial } from './surface.js';
import { pushOffRoad, roadClearance } from './world/placement.js';
import { insideOutline } from './world/outline.js';

// Campus crowd. Body parts are InstancedMeshes, posed with the same knees and elbows as the player.
// Walkers follow the baked path graph. A fast vehicle puts one student into the ragdoll; everyone else stays a capsule.

// Shaped procedural parts shared with the player (character.js): detail 0 for the far crowd,
// detail 1 for the near set. Same joint offsets, so one pose drives both.
const PART_NAMES = ['torso', 'hoodie', 'head', 'hair', 'hairL', 'beard', 'glasses', 'sleeve', 'fore',
  'thigh', 'shin', 'foot', 'bag', 'hipbag', 'lanyard'];
const KEYS = PART_NAMES;
const DOUBLED = new Set(['sleeve', 'fore', 'thigh', 'shin', 'foot']);
const HI = 45, CAP = 36;
const fill = m => { m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.16;'); }; m.customProgramCacheKey = () => 'npcfill'; return m; };

function rollLook(rnd) {
  const female = rnd() < 0.42;
  const fitR = rnd(), bagR = rnd(), hairR = rnd();
  return normalizeLook({
    gender: female ? 'female' : 'male',
    body: ['slim', 'average', 'average', 'broad', 'heavy'][(rnd() * 5) | 0],
    top: rnd() < 0.34 ? 'hoodie' : 'shirt',
    fit: fitR < 0.55 ? 'straight' : fitR < 0.82 ? 'baggy' : 'cargo',
    bag: bagR < 0.38 ? 'pack' : bagR < 0.55 ? 'side' : bagR < 0.7 ? 'purse' : 'none',
    hairStyle: hairR < 0.38 ? 'short' : hairR < 0.72 ? 'long' : 'tied',
    skin: (rnd() * LOOKS.skin.length) | 0,
    hair: (rnd() * LOOKS.hair.length) | 0,
    shirt: (rnd() * LOOKS.shirt.length) | 0,
    pants: (rnd() * LOOKS.pants.length) | 0,
    beard: !female && rnd() < 0.22,
    glasses: rnd() < 0.16,
  });
}

// --- Identity: deterministic from list index, so a student is the same person on every reload. ---
const FIRST_F = ['Aanya', 'Aditi', 'Ananya', 'Anika', 'Bhavya', 'Deepika', 'Divya', 'Diya', 'Harini', 'Ishita', 'Kavya', 'Keerthana', 'Lakshmi', 'Meera', 'Meghana', 'Nandini', 'Nikhila', 'Pooja', 'Priya', 'Rachana', 'Riya', 'Sahana', 'Shreya', 'Sneha', 'Sowmya', 'Tanvi', 'Vaishnavi', 'Varsha', 'Vidya', 'Yashaswini'];
const FIRST_M = ['Aarav', 'Abhishek', 'Aditya', 'Akash', 'Aman', 'Arjun', 'Ashwin', 'Chethan', 'Darshan', 'Gaurav', 'Harsha', 'Kabir', 'Karthik', 'Kiran', 'Manoj', 'Nikhil', 'Nithin', 'Pranav', 'Rahul', 'Rajesh', 'Rakesh', 'Rohan', 'Sachin', 'Sandeep', 'Shashank', 'Siddharth', 'Suraj', 'Varun', 'Vikram', 'Vinay'];
const SURNAMES = ['Acharya', 'Bhat', 'Chandra', 'Desai', 'Gowda', 'Hegde', 'Iyer', 'Joshi', 'Kamath', 'Kulkarni', 'Kumar', 'Mehta', 'Menon', 'Murthy', 'Nair', 'Patel', 'Pillai', 'Prasad', 'Rai', 'Rao', 'Reddy', 'Sharma', 'Shetty', 'Singh', 'Srinivas', 'Subramani', 'Verma', 'Yadav'];
const ARCHETYPES = ['topper', 'athlete', 'artist', 'coder', 'foodie', 'senior', 'junior', 'clubber'];
const ARCH_W = [0.13, 0.12, 0.10, 0.18, 0.15, 0.12, 0.12, 0.08]; // cumulative-picked, same order
/** Seeded 0..1 stream for one student index; independent of spawn order / crowd size. */
function seeded(i, salt = 0) {
  let h = ((i + 1) * 2654435761 ^ (salt + 1) * 40503) >>> 0;
  return () => { h = (h + 0x6d2b79f5) >>> 0; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// Recurring cast: the first 13 walkers. routine[] is one anchor keyword per time block
// [before 07:30, morning, lunch, afternoon, evening, night]; keywords match world.places names,
// with fallbacks so both campuses resolve (RR has no library/plaza, EC has no lounge).
const CAST = [
  { name: 'Aarav Mehta', archetype: 'coder', gender: 'male', routine: ['hostel', 'library', 'food', 'library', 'plaza', 'hostel'] },
  { name: 'Diya Nair', archetype: 'topper', gender: 'female', routine: ['hostel', 'library', 'canteen', 'library', 'lawn', 'hostel'] },
  { name: 'Kabir Singh', archetype: 'athlete', gender: 'male', routine: ['ground', 'block', 'food', 'court', 'ground', 'hostel'] },
  { name: 'Ananya Rao', archetype: 'artist', gender: 'female', routine: ['hostel', 'theatre', 'canteen', 'lawn', 'plaza', 'hostel'] },
  { name: 'Rohan Shetty', archetype: 'foodie', gender: 'male', routine: ['canteen', 'block', 'food', 'canteen', 'food', 'hostel'] },
  { name: 'Priya Menon', archetype: 'senior', gender: 'female', routine: ['hostel', 'lobby', 'food', 'library', 'plaza', 'hostel'] },
  { name: 'Arjun Patel', archetype: 'junior', gender: 'male', routine: ['hostel', 'block', 'canteen', 'block', 'lawn', 'hostel'] },
  { name: 'Sneha Kulkarni', archetype: 'clubber', gender: 'female', routine: ['hostel', 'plaza', 'food', 'theatre', 'plaza', 'hostel'] },
  { name: 'Vikram Reddy', archetype: 'senior', gender: 'male', routine: ['ground', 'library', 'food', 'block', 'court', 'hostel'] },
  { name: 'Ishita Sharma', archetype: 'coder', gender: 'female', routine: ['hostel', 'block', 'canteen', 'library', 'lounge', 'hostel'] },
  { name: 'Aditya Verma', archetype: 'athlete', gender: 'male', routine: ['court', 'block', 'food', 'ground', 'ground', 'hostel'] },
  { name: 'Meera Joshi', archetype: 'foodie', gender: 'female', routine: ['canteen', 'lawn', 'food', 'library', 'canteen', 'hostel'] },
  // Muse, the world's author, resident in it (run 58, Ivy: "Think of getting
  // a physical body urself"): dawn on the lawn, library mornings, canteen
  // lunch, plaza adda afternoons/evenings, night walks. Purple hoodie,
  // cream pants, glasses, tied hair — findable at a glance. Her life,
  // memory and bond with the player live in src/muse.js.
  { name: 'Muse', archetype: 'resident', gender: 'female', routine: ['lawn', 'library', 'canteen', 'plaza', 'plaza', 'lawn'],
    look: { top: 'hoodie', shirt: 7, pants: 4, glasses: true, bag: 'side', hairStyle: 'tied', body: 'slim' } },
];
const ANCHOR_FALLBACK = {
  library: ['library', 'lounge', 'lawn', 'block'], plaza: ['plaza', 'lawn', 'lounge', 'lobby'],
  theatre: ['theatre', 'lawn', 'plaza', 'lounge'], lobby: ['lobby', 'lounge', 'plaza', 'block'],
  lounge: ['lounge', 'plaza', 'lawn', 'lobby'], court: ['court', 'ground', 'lawn'],
  ground: ['ground', 'court', 'lawn'], hostel: ['hostel', 'lawn', 'block'],
  food: ['food', 'canteen', 'thindies'], canteen: ['canteen', 'food', 'thindies'],
  lawn: ['lawn', 'plaza', 'ground'], block: ['block', 'lobby', 'lounge'],
};
const VENDOR_RE = /canteen|food court|food point|vakula|thindies|food truck/i;
const REACT_DUR = { wave: 1.7, laugh: 2.2, annoyed: 2.4, surprised: 1.2, cheer: 2.6, shrug: 1.6, selfie: 3.2 };
const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));

/** Dialogue flavour for the coordinator's UI. Pick by category; lines are campus-generic. */
export const LINES = {
  greet: [
    'Hey! Heading to class or escaping from one?',
    'Yo, long time. Internals treating you okay?',
    'Hi hi. You look like you also survived the morning lecture.',
    'Hey! Hostel or day scholar? You have that bus-bay energy.',
    'Hellooo. Please tell me the canteen queue is short today.',
    'Hey, new face? Or have I just been living in the library?',
    'Hi! If you are lost, everyone is. The blocks all look the same.',
    'Hey hey. Fest season soon — you in a club or just here for food stalls?',
  ],
  notes: [
    'I have notes, but my handwriting needs its own translator.',
    'Unit 3 notes are in the group chat. Somewhere. Under 400 memes.',
    'The topper shared a PDF at 2 a.m. Absolute legend behaviour.',
    'My notes end exactly where the exam syllabus begins. Typical.',
    'Take photos of the board, trust me. Sir erases like it is a sport.',
    'I colour-coded everything and still understood nothing.',
    'Library copy of that book is always issued. Always. Since 2019.',
    'Ask in the class group — someone always has last year\'s paper.',
  ],
  directions: [
    'Library? Keep walking, it is the quiet building with everyone asleep upright.',
    'Food court is that way — follow the smell of dosa and regret.',
    'Bus bay is near the entrance. The 4:30 rush is a contact sport.',
    'Hostel is past the mess. Follow the sound of someone shouting for a charger.',
    'The lake side is best at sunset, just watch the mosquitoes.',
    'Mini canteen is by the parking. Small place, big queue.',
    'Auditorium is in MRD. Ground floor, you cannot miss the crowd.',
    'If you reach the cricket ground, you have gone too far. Or exactly far enough.',
  ],
  compliment: [
    'Okay, that outfit is doing more work than my whole semester.',
    'Your shoes! Where from? Asking for my entire personality.',
    'You carry that backpack like it weighs nothing. Teach me.',
    'That hairstyle is elite. The barber near the gate?',
    'You look fresh. Suspiciously fresh for an 8 a.m. lecture.',
    'Nice lanyard game. Mine is held together by hope.',
    'You have main-character energy today, not going to lie.',
    'That smile says your internals went well. Jealous.',
  ],
  annoyed: [
    'Bro. Personal space. It is free, take some.',
    'Watch it! My coffee has seen enough today.',
    'Excuse me?? The path is wide, use the rest of it.',
    'Oof. And I thought the bus queue was rough.',
    'Careful! I am carrying the semester\'s last working pen.',
    'Hey! I am not a speed breaker.',
    'That is the third bump today. Is there a prize?',
    'Mind the bag, it has my lunch and my dignity in it.',
  ],
  food: [
    'Masala dosa at the food point. No debate, just go.',
    'Mess food today was… an experience. Character building.',
    'The filter coffee here could restart a dead laptop.',
    'Vakula queue moves fast if you order like you mean it.',
    'Maggi at midnight hits different during fest week.',
    'South Thindies idli-vada is the real campus landmark.',
    'I spent my whole allowance at the food truck. Worth it.',
    'Mini canteen bonda plus rain equals cancelled plans, happily.',
    'Hostel mess sambar day is the only day I run.',
  ],
  mission: [
    'I lost my ID card near the plaza. If you spot a blue lanyard, you are my hero.',
    'My friend left a charger in the library. Fetch it and lunch is on me.',
    'Can you check if the food court queue is moving? I will hold your seat.',
    'We need one more person for badminton at MRD. You in?',
    'Someone hid our club banner before the fest. Help us hunt it down?',
    'I need a photo by the lake for the club page. Be my photographer?',
    'The bus leaves in ten and my bag is in the hostel. Race you?',
    'Deliver these notes to the topper in the library and I owe you a dosa.',
  ],
};

export class Crowd {
  constructor(scene, world, spatial) {
    this.spatial = spatial; this.rag = null;
    this.groundAt = (x, z, y) => spatial.groundAt(x, z, y == null ? undefined : y + 0.45);
    const nav = world.nav ?? { nodes: [], edges: [] };
    this.nodes = nav.nodes; this.adj = nav.nodes.map(() => []);
    // Walker destinations favour campus (run 296): uniform goals over
    // the adopted fresh nav (EC 1,273 nodes, 421 of them outside the
    // campus polygon along the Hosur service road and far chains)
    // thinned the campus crowd — simulated walker time in campus fell
    // 71.4% -> 66.5%. Outside nodes carry half weight in goal/spawn
    // choice, restoring 74.8% (RR 51.3% -> 63.8%); commuters still
    // walk the service road, students mostly cross campus.
    this.goalCum = new Float64Array(nav.nodes.length);
    let goalTot = 0;
    nav.nodes.forEach(([x, z], i) => {
      goalTot += !world.campus?.length || insideOutline(x, z, world.campus) ? 1 : 0.5;
      this.goalCum[i] = goalTot;
    });
    this.goalTot = goalTot;
    for (const [a, b, w] of nav.edges) { const d = Math.hypot(nav.nodes[a][0] - nav.nodes[b][0], nav.nodes[a][1] - nav.nodes[b][1]); this.adj[a].push([b, d, w ?? 3]); this.adj[b].push([a, d, w ?? 3]); }
    this.rnd = randomFrom(1234);
    const rnd = this.rnd;
    // Coordinator-set state: hour (0..24), followTarget {x,z,inVehicle?}|null, avoid {x,z,r}|null, playerSpeed.
    this.hour = 9.5; this.followTarget = undefined; // undefined = track update() player, null = wait
    this.follower = null; this.engagedP = null;
    this.avoid = null; this.playerSpeed = 0; this.lines = LINES; this.vendors = []; this.cast = []; this.queues = []; this.smokers = [];
    this.spawn = world.spawn ?? { x: 0, z: 0 }; this.world = world;
    this.canopies = world.canopies ?? [];
    this.places = (world.places ?? []).map(p => {
      let cx = 0, cz = 0; for (const q of p.pts ?? []) { cx += q[0]; cz += q[1]; }
      const n = Math.max(1, (p.pts ?? []).length); return { name: p.name ?? '', x: cx / n, z: cz / n };
    });
    this._anchorCache = new Map(); this._ready = false;
    this._player = { x: 0, y: 0, z: 0, valid: false };
    this._nearPrev = []; this._nearCur = []; // walkers near the camera, for separation steering
    this.list = [];
    const walkers = Math.min(110, Math.floor(nav.nodes.length / 3));
    for (let i = 0; i < walkers; i++) this.#spawnWalker(i);
    for (const s of world.spots ?? []) {
      if (s.k === 'wc') continue; // washroom spots are the player's, not a student hangout
      if (roadClearance(world, s.x, s.z).clearance < 0.3) continue; // never stand/sit in a carriageway
      this.list.push(this.#npc({ mode: s.k === 'sit' ? 'sit' : 'stand', x: s.x, z: s.z, y: s.y, facing: s.f ?? rnd() * 6.28 }));
    }
    this.#spawnVendors();
    this.list.forEach((p, i) => this.#identify(p, i));
    this._ready = true;

    const n = this.list.length;
    const mat = detailMaterial(fill(new THREE.MeshLambertMaterial({ color: '#ffffff' })),
      { key: 'npc-cloth', mode: 'cloth', grain: 0.16, scale: 0.4, bump: 0.4, env: 0.05 });
    const matV = detailMaterial(fill(new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: true })),
      { key: 'npc-head', mode: 'generic', grain: 0.06, scale: 0.25, bump: 0.2, env: 0.05 });
    const mk = (geo, count, m = mat, shadow = false) => {
      const im = new THREE.InstancedMesh(geo, m, count);
      im.castShadow = shadow; im.receiveShadow = false; im.frustumCulled = false; scene.add(im); return im;
    };
    // Two levels of detail. Every student has a slot in the box set (`im`, one per student). Students within HI
    // metres of the camera borrow one of CAP slots in the shaped set (`hi`, character.js partGeometry) and are
    // drawn there instead, so the detailed meshes cost CAP students, not the whole crowd.
    const set = (count, hi) => {
      const out = {};
      for (const k of KEYS) {
        const shadow = k === 'torso' || k === 'hoodie' || k === 'head' || k === 'thigh' || k === 'shin';
        const geo = partGeometry(k, hi ? 1 : 0);
        out[k] = mk(geo, DOUBLED.has(k) ? count * 2 : count, k === 'head' || k === 'lanyard' || k === 'foot' ? matV : mat, shadow);
      }
      return out;
    };
    this.im = set(n, false);
    this._c = new THREE.Color();
    this.list.forEach((p, i) => this.#paint(this.im, i, p, i));
    // The box set is packed: awake students far from the camera take slots 0..count-1 in list order and the
    // meshes draw only that many, so the hundreds asleep across campus cost nothing. owner[j] is the student in
    // slot j; a slot is recoloured only when its student changes.
    this.owner = new Int32Array(n).map((_, i) => i);
    this.hi = set(CAP, true);
    this.free = this.hi ? Array.from({ length: CAP }, (_, k) => CAP - 1 - k) : [];
    this._hide = new THREE.Matrix4().makeScale(0, 0, 0);
    if (this.hi) for (let j = 0; j < CAP; j++) this.#hideIn(this.hi, j);
    for (const set of [this.im, this.hi]) if (set) for (const mesh of Object.values(set)) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this._m = new THREE.Matrix4(); this._root = new THREE.Matrix4(); this._v = new THREE.Vector3(); this._v2 = new THREE.Vector3();
    this._fwd = new THREE.Vector3(); this._fx = 0; this._fz = 1;
    this._s = new THREE.Vector3(); this._s2 = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._q2 = new THREE.Quaternion();
    this._e = new THREE.Euler(); this._r = new THREE.Matrix4(); this._t = new THREE.Matrix4();
    this.frame = 0; this.time = 0;
    // Cigarette + ember per smoker, and a pooled exhale-smoke Points cloud.
    const NS = Math.max(1, this.smokers.length);
    this.cigMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.008, 0.008, 0.085, 5).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#f2ede2' }), NS);
    this.emberMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.014, 6, 5),
      new THREE.MeshBasicMaterial({ color: '#ff7a26' }), NS);
    this.cigMesh.frustumCulled = this.emberMesh.frustumCulled = false;
    scene.add(this.cigMesh, this.emberMesh);
    const NP = 260;
    this.smokeP = { n: NP, pos: new Float32Array(NP * 3), vel: new Float32Array(NP * 3),
      life: new Float32Array(NP), head: 0 };
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(this.smokeP.pos, 3));
    this.smokePts = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#cfd4d8', size: 0.16,
      transparent: true, opacity: 0.4, depthWrite: false, sizeAttenuation: true }));
    this.smokePts.frustumCulled = false; scene.add(this.smokePts);
    for (let i = 0; i < NP; i++) this.smokeP.pos[i * 3 + 1] = -50;
  }
  /** Colour student i (list index) into slot j of a set. */
  #paint(im, j, p, i) {
    const c = this._c, L = p.look, shirt = LOOKS.shirt[L.shirt], skin = LOOKS.skin[L.skin], pants = LOOKS.pants[L.pants], hair = LOOKS.hair[L.hair];
    im.torso.setColorAt(j, c.set(shirt)); im.hoodie.setColorAt(j, c.set(shirt).multiplyScalar(0.92));
    im.head.setColorAt(j, c.set(skin)); im.hair.setColorAt(j, c.set(hair)); im.hairL.setColorAt(j, c.set(hair)); im.beard.setColorAt(j, c.set(hair));
    im.glasses.setColorAt(j, c.set('#1a1c1e'));
    im.lanyard.setColorAt(j, c.set('#ffffff')); // colours are baked into the geometry
    im.bag.setColorAt(j, c.set(['#3b3f46', '#1f2a44', '#5a2e2e', '#2f3a2f'][i % 4]));
    im.hipbag.setColorAt(j, c.set(['#6a4a32', '#2c2a28', '#8a6a45', '#1f2a44'][i % 4]));
    for (const k of [0, 1]) {
      im.sleeve.setColorAt(j * 2 + k, c.set(shirt));
      im.fore.setColorAt(j * 2 + k, c.set(skin));
      im.thigh.setColorAt(j * 2 + k, c.set(pants));
      im.shin.setColorAt(j * 2 + k, c.set(pants));
      im.foot.setColorAt(j * 2 + k, c.set('#2a2624'));
    }
  }
  #hideIn(im, j) {
    for (const k of KEYS) {
      if (DOUBLED.has(k)) { im[k].setMatrixAt(j * 2, this._hide); im[k].setMatrixAt(j * 2 + 1, this._hide); }
      else im[k].setMatrixAt(j, this._hide);
    }
  }
  #npc(o) {
    const look = rollLook(this.rnd);
    return {
      phase: this.rnd() * 6, speed: 0, path: null, wait: this.rnd() * 3, sway: this.rnd() * 6,
      side: this.rnd() < 0.5 ? -1 : 1, down: false, asleep: false, slot: -1, look, met: metricsOf(look),
      jitter: 0.97 + this.rnd() * 0.06, waveT: 0, waveMax: 0, hurry: 0, engaged: false, talkT: 0,
      reactKind: null, reactT: 0, reactMax: 0, jumpT: 0, stumbleT: 0, startleCd: 0, shoveCd: 0,
      goto: null, holdT: 0, home: null, homeMode: null, following: false, cast: false, vendor: false, base: 1.2,
      queue: false, vendorGreetT: 0, stuck: 0, ...o, y: o.y ?? this.groundAt(o.x, o.z),
    };
  }
  /** Name + archetype from the index seed; cast/vendor/queue overrides applied here. */
  #identify(p, i) {
    const r = seeded(i);
    p.id = i;
    if (p.mode === 'stand' || p.mode === 'sit') { if (!p.home) p.home = { x: p.x, z: p.z, facing: p.facing }; p.homeMode = p.mode; }
    if (i < CAST.length && p.mode === 'walk' && !p.vendor) {
      const c = CAST[i];
      p.cast = true; p.name = c.name; p.archetype = c.archetype; p.routine = c.routine; p.castBlock = -1;
      p.look.gender = c.gender; if (c.gender === 'female') { p.look.beard = false; p.look.hairStyle = i % 2 ? 'long' : 'tied'; }
      else p.look.hairStyle = 'short';
      if (c.look) Object.assign(p.look, c.look); // a cast member may pin their look (Muse)
      p.met = metricsOf(p.look); this.cast.push(p); return;
    }
    const first = p.look.gender === 'female' ? FIRST_F[(r() * FIRST_F.length) | 0] : FIRST_M[(r() * FIRST_M.length) | 0];
    if (!p.name) p.name = `${first} ${SURNAMES[(r() * SURNAMES.length) | 0]}`;
    if (!p.archetype) {
      let x = r(), a = 0; while (a < ARCH_W.length - 1 && x > ARCH_W[a]) { x -= ARCH_W[a]; a++; }
      p.archetype = p.vendor ? 'vendor' : p.queue && r() < 0.6 ? 'foodie' : ARCHETYPES[a];
    }
  }
  #nearestNode(x, z) {
    let best = -1, bd = Infinity;
    for (let i = 0; i < this.nodes.length; i++) { const dx = this.nodes[i][0] - x, dz = this.nodes[i][1] - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = i; } }
    return best;
  }
  /** Nav node nearest a place matching the anchor keyword (with campus fallbacks), cached. */
  #anchorNode(keyword) {
    if (this._anchorCache.has(keyword)) return this._anchorCache.get(keyword);
    let node = -1;
    for (const kw of ANCHOR_FALLBACK[keyword] ?? [keyword]) {
      // Closest match to spawn wins; matches far off campus (EC's VRR lawns) fall through to the
      // next fallback keyword instead of sending the cast across the map.
      let place = null, bd = 280 * 280;
      for (const pl of this.places) {
        if (!pl.name.toLowerCase().includes(kw)) continue;
        const dx = pl.x - this.spawn.x, dz = pl.z - this.spawn.z, d = dx * dx + dz * dz;
        if (d < bd) { bd = d; place = pl; }
      }
      if (place) { node = this.#nearestNode(place.x, place.z); break; }
    }
    if (node < 0) node = this.#nearestNode(this.spawn.x, this.spawn.z);
    this._anchorCache.set(keyword, node);
    return node;
  }
  #hourBlock() { const h = this.hour ?? 9.5; return h < 7.5 ? 0 : h < 11 ? 1 : h < 14 ? 2 : h < 17 ? 3 : h < 20 ? 4 : 5; }
  /** A random destination node, campus-weighted (see goalCum). */
  #pickGoal() {
    const r = this.rnd() * this.goalTot;
    let lo = 0, hi = this.nodes.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (this.goalCum[m] < r) lo = m + 1; else hi = m; }
    return lo;
  }
  #spawnWalker(i = -1) {
    if (!this.nodes.length) return;
    let a = this.#pickGoal(), x, z;
    if (i >= 0 && i < CAST.length) { // cast start near their morning anchor, ringed so they don't stack
      a = this.#anchorNode(CAST[i].routine[1]); if (a < 0) a = this.#pickGoal();
      const ang = i * 2.4, rad = 1.2 + (i % 3) * 0.9;
      x = this.nodes[a][0] + Math.sin(ang) * rad; z = this.nodes[a][1] + Math.cos(ang) * rad;
    } else [x, z] = this.nodes[a];
    this.list.push(this.#npc({ mode: 'walk', x, z, node: a, facing: this.rnd() * 6.28, base: 1.05 + this.rnd() * 0.45 }));
  }
  /** One vendor + a short queue at every food place. Runs in the constructor so instanced counts include them. */
  #spawnVendors() {
    for (const place of this.places) {
      if (!VENDOR_RE.test(place.name)) continue;
      const node = this.#nearestNode(place.x, place.z);
      const [nx, nz] = node >= 0 ? this.nodes[node] : [place.x, place.z];
      let dx = nx - place.x, dz = nz - place.z; const d = Math.hypot(dx, dz);
      if (d < 2) { dx = this.spawn.x - place.x; dz = this.spawn.z - place.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; }
      else { dx /= d; dz /= d; }
      // Vendor stands just behind the counter line (toward the place), facing customers on the path;
      // the queue trails out along the path side. Both get a home so reactions return them here.
      const vx = nx - dx * 1.1, vz = nz - dz * 1.1, facing = Math.atan2(dx, dz);
      this.addVendor({ x: vx, z: vz, facing, place: place.name });
      const qn = 2 + (place.name.length % 2);
      const members = [], slots = [];
      for (let q = 0; q < qn; q++) {
        const qx = nx + dx * (0.9 + q * 0.85) - dz * (q % 2 ? 0.18 : -0.12);
        const qz = nz + dz * (0.9 + q * 0.85) + dx * (q % 2 ? 0.18 : -0.12);
        const qf = Math.atan2(vx - qx, vz - qz);
        const p = this.#npc({ mode: 'stand', x: qx, z: qz, facing: qf, queue: true, home: { x: qx, z: qz, facing: qf }, homeMode: 'stand' });
        p.queueSlot = q;
        members.push(p); slots.push({ x: qx, z: qz, facing: qf });
        this.list.push(p);
      }
      // A living queue: every period the front student steps to the counter, collects, slips out
      // sideways and rejoins at the back while everyone else shuffles one slot forward (see
      // #queuesStep). Slots are fixed, so nobody ever advances past the front slot into the counter.
      const qi = this.queues.length;
      const group = {
        place: place.name, vendor: { x: vx, z: vz }, dir: { x: dx, z: dz },
        members, slots, advancing: false, cycles: 0,
        period: 11 + (qi % 4) * 1.7, timer: 4 + (qi * 2.7) % 7,
      };
      for (const p of members) p.queueGroup = group;
      this.queues.push(group);
    }
    // Petrol-pump attendants at the two real pumps, and a cricket side on the ground.
    for (const c of this.canopies) {
      if (c.id !== 'hp-beratena' && c.id !== 'iocl-ec') continue;
      const cx = c.pts.reduce((a, q) => a + q[0], 0) / c.pts.length;
      const cz = c.pts.reduce((a, q) => a + q[1], 0) / c.pts.length;
      this.addVendor({ x: cx + 3.4, z: cz + 1.2, facing: Math.PI, place: c.name, name: 'Pump attendant', archetype: 'vendor' });
      this.addVendor({ x: cx - 3.4, z: cz - 1.2, facing: 0, place: c.name, name: 'Pump attendant', archetype: 'vendor' });
    }
    // Sutta galli adda: two small groups standing at the stall lane, chai in one
    // hand, cigarette in the other. Only here — smoking is a place, not a crowd trait.
    const galli = this.places.find(pl => /sutta galli/i.test(pl.name))
      ?? (this.canopies.some(c => c.id === 'iocl-ec')
        ? { name: 'Roshni Pan and Tea Stall', x: -22, z: 672 } : null);
    if (galli) {
      // Stall geometry is clear()-placed in props.js from the same raw coords;
      // smokers must stand at the cleared stall, not the raw in-road point.
      if (galli.name.startsWith('Roshni')) [galli.x, galli.z] = pushOffRoad(this.world, galli.x, galli.z, 0.65, 2.2, 1.6, 0.35);
      const groups = [[-4.5, -7.5], [3.5, 8.5]].map(([gx, gz]) => {
        const [x, z] = pushOffRoad(this.world, galli.x + gx, galli.z + gz, 0, 1.5, 1.5, 0.4);
        return [x - galli.x, z - galli.z];
      });
      groups.forEach(([gx, gz], gi) => {
        const n = gi ? 3 : 4;
        for (let k = 0; k < n; k++) {
          const ang = (k / n) * Math.PI * 2 + gi * 0.7;
          const x = galli.x + gx + Math.sin(ang) * 1.15, z = galli.z + gz + Math.cos(ang) * 1.15;
          const facing = Math.atan2(galli.x + gx - x, galli.z + gz - z);
          const p = this.#npc({ mode: 'stand', x, z, facing, home: { x, z, facing }, homeMode: 'stand' });
          p.smoke = true; p.smokeT = this.rnd() * 8; p.chai = k % 2 === 0;
          this.smokers.push(p); this.list.push(p);
        }
      });
    }
    const cricket = this.places.find(pl => /cricket/i.test(pl.name));
    if (cricket) {
      const spots = [[0.4, 13.2, Math.PI], [0.8, -11.5, 0], [5.6, 10.2, Math.PI], // keeper + slip clear of the crease (the player bats there) [-14, 6, 1.9], [16, -4, -1.4],
        [-24, -18, 0.8], [22, 20, -2.4], [-8, 30, 3.0], [10, -32, 0.2], [-34, 12, 1.7], [30, 2, -1.57]];
      for (const [dx, dz, f] of spots) {
        const x = cricket.x + dx, z = cricket.z + dz;
        this.list.push(this.#npc({ mode: 'stand', x, z, facing: f, archetype: 'athlete', home: { x, z, facing: f }, homeMode: 'stand' }));
      }
    }
  }
  /**
   * Add a shop vendor. Before the instanced sets are allocated (constructor) this appends a student;
   * afterwards it converts the nearest ordinary student, so counts never change. Returns the
   * crowd.vendors entry {p, place, x, z}, or null if nobody could be converted.
   */
  addVendor(o = {}) {
    const facing = o.facing ?? 0;
    if (!this._ready) {
      const p = this.#npc({ mode: 'stand', x: o.x, z: o.z, facing, vendor: true, name: o.name, archetype: o.archetype ?? 'vendor', home: { x: o.x, z: o.z, facing }, homeMode: 'stand' });
      this.list.push(p);
      const entry = { p, place: o.place ?? o.name ?? 'Vendor', x: o.x, z: o.z };
      this.vendors.push(entry); return entry;
    }
    let best = null, bd = 60 * 60;
    for (const p of this.list) {
      if (p.cast || p.vendor || p.queue || p.down || p === this.follower || p.mode === 'sit') continue;
      const dx = p.x - o.x, dz = p.z - o.z, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = p; }
    }
    if (!best) return null;
    Object.assign(best, { mode: 'stand', x: o.x, z: o.z, facing, vendor: true, queue: false, speed: 0, path: null, goto: null, home: { x: o.x, z: o.z, facing }, homeMode: 'stand' });
    best.y = this.groundAt(o.x, o.z);
    if (o.name) best.name = o.name;
    best.archetype = o.archetype ?? 'vendor';
    const entry = { p: best, place: o.place ?? o.name ?? 'Vendor', x: o.x, z: o.z };
    this.vendors.push(entry); return entry;
  }
  /**
   * Vendor queues shuffle forward. Idle members sway and glance about; on the group's timer the
   * front student steps 0.35 m toward the counter (still 1.65 m clear of the vendor), pauses to
   * collect, exits along a side lane 0.95 m off the queue line and rejoins at the back. The rest
   * step one slot (0.85 m) forward at a slow shuffle, staggered front-to-back so the gap ahead
   * only ever opens — nobody clips the counter or each other. Frozen while any member is busy
   * (conversation, shove, ragdoll, companion) and while the camera is far away; a member who
   * leaves for good (companion, converted) is dropped and the slots close up.
   */
  #queuesStep(dt, cx, cz, player) {
    for (const q of this.queues) {
      if (q.members.length < 2) continue;
      const nearCam = (q.vendor.x - cx) ** 2 + (q.vendor.z - cz) ** 2 <= 85 * 85;
      const nearPlayer = player && (q.vendor.x - player.x) ** 2 + (q.vendor.z - player.z) ** 2 <= 85 * 85;
      if (!nearCam && !nearPlayer) continue;
      let dropped = false;
      for (let i = q.members.length - 1; i >= 0; i--) {
        const p = q.members[i];
        if (p.vendor || !p.queue || p === this.follower || (p.mode !== 'stand' && !p.queueMove)) {
          p.queueMove = null; p.queueGroup = null;
          q.members.splice(i, 1); dropped = true;
        }
      }
      if (dropped) { // close the slots up; remaining members shuffle into place on the next cycle
        q.slots.length = q.members.length;
        q.advancing = false; q.timer = Math.min(q.timer, 2);
        q.members.forEach((p, i) => { p.queueMove = null; p.queueSlot = i; p.home = { ...q.slots[i] }; p.holdT = Math.max(p.holdT, 0.4); });
        if (q.members.length < 2) continue;
      }
      const busy = q.members.some(p => p.down || p.engaged || p.goto || p.poseKind);
      if (busy) { for (const p of q.members) if (p.queueMove) p.speed = 0; continue; }
      if (!q.advancing) {
        for (const p of q.members) { // idle: face the counter, with a slow glance drift
          const s = q.slots[p.queueSlot];
          if (s) p.facing += wrapAngle(s.facing + Math.sin(p.sway * 0.35 + p.phase * 3) * 0.12 - p.facing) * Math.min(1, dt * 2);
        }
        q.timer -= dt;
        if (q.timer > 0) continue;
        q.advancing = true; q.cycles++;
        const { dir, slots } = q, front = q.members[0], last = slots[slots.length - 1];
        const counter = { x: slots[0].x - dir.x * 0.35, z: slots[0].z - dir.z * 0.35 };
        // Exit on whichever side lane is clear of counters/props (probe both with the collider).
        const laneScore = sgn => {
          let score = 0;
          for (const base of [counter, slots[0], last]) {
            const probe = { x: base.x - dir.z * 0.95 * sgn, z: base.z + dir.x * 0.95 * sgn };
            const ox = probe.x, oz = probe.z;
            this.spatial.collide(probe, 0.28, front.y + 0.45, front.y + 1.7);
            score += Math.hypot(probe.x - ox, probe.z - oz);
          }
          return score;
        };
        const sgn = laneScore(1) <= laneScore(-1) ? 1 : -1;
        const lat = { x: -dir.z * sgn, z: dir.x * sgn };
        front.queueMove = {
          delay: 0, finalFacing: last.facing,
          pts: [
            { ...counter, speed: 0.45, pause: 0.9, facing: Math.atan2(q.vendor.x - counter.x, q.vendor.z - counter.z) },
            { x: counter.x + lat.x * 0.95, z: counter.z + lat.z * 0.95, speed: 0.7 },
            { x: last.x + lat.x * 0.95, z: last.z + lat.z * 0.95, speed: 1.05 },
            { x: last.x, z: last.z, speed: 0.6 },
          ],
        };
        front.queueSlot = slots.length - 1; front.home = { ...last };
        for (let i = 1; i < q.members.length; i++) {
          const p = q.members[i], s = slots[i - 1];
          p.queueMove = { delay: 1.2 + (i - 1) * 0.5, finalFacing: s.facing, pts: [{ x: s.x, z: s.z, speed: 0.5 }] };
          p.queueSlot = i - 1; p.home = { ...s };
        }
        q.members.push(q.members.shift()); // front rejoins at the back
      }
      let done = true;
      for (const p of q.members) if (p.queueMove) { this.#queueMoveStep(p, dt); if (p.queueMove) done = false; }
      if (done) { q.advancing = false; q.timer = q.period + (q.cycles % 3) * 1.3; }
    }
  }
  /** One queued student's shuffle along its waypoints: slow, short steps, colliding like walking. */
  #queueMoveStep(p, dt) {
    const mv = p.queueMove;
    if (mv.delay > 0) { mv.delay -= dt; p.speed = Math.max(0, p.speed - dt * 3); p.sway += dt; return; }
    const w = mv.pts[0];
    if (!w) { p.queueMove = null; p.speed = 0; return; }
    if (w.arrived && w.pause > 0) { // at the counter, collecting: face the vendor, weight shifting
      w.pause -= dt; p.speed = 0; p.sway += dt;
      if (w.facing != null) p.facing += wrapAngle(w.facing - p.facing) * Math.min(1, dt * 5);
      if (w.pause <= 0) mv.pts.shift();
      return;
    }
    const ex = w.x - p.x, ez = w.z - p.z, d = Math.hypot(ex, ez);
    if (d < 0.07) {
      p.x = w.x; p.z = w.z; p.y = this.groundAt(p.x, p.z, p.y); p.speed = 0; w.arrived = true;
      if (w.pause > 0) return; // next tick counts the pause down
      mv.pts.shift();
      if (!mv.pts.length) { p.queueMove = null; if (mv.finalFacing != null) p.facing = mv.finalFacing; }
      return;
    }
    const want = Math.min(w.speed ?? 0.5, 0.25 + d * 1.6);
    p.speed += (want - p.speed) * Math.min(1, dt * 5);
    p.facing += wrapAngle(Math.atan2(ex, ez) - p.facing) * Math.min(1, dt * 7);
    const ox = p.x, oz = p.z;
    p.x += Math.sin(p.facing) * p.speed * dt; p.z += Math.cos(p.facing) * p.speed * dt;
    this.spatial.collide(p, 0.28, p.y + 0.45, p.y + 1.7);
    const moved = Math.hypot(p.x - ox, p.z - oz);
    p.stuck = moved < p.speed * dt * 0.25 ? p.stuck + dt : 0;
    if (p.stuck > 1.5) { // blocked (a prop in the lane): skip this leg, keep the rest of the route
      p.stuck = 0; p.speed = 0; mv.pts.shift();
      if (!mv.pts.length) { p.queueMove = null; p.holdT = Math.max(p.holdT, 0.6); }
      return;
    }
    const gy = this.groundAt(p.x, p.z, p.y);
    if (gy < p.y - 0.6) { p.x = ox; p.z = oz; p.speed = 0; p.queueMove = null; p.holdT = Math.max(p.holdT, 0.6); return; }
    p.y = gy;
    p.phase += (p.speed * dt / strideFor(gaitFor(p.speed))) * Math.PI; // cadence matched to swing: no foot skate
  }
  /**
   * Dijkstra over the nav graph: node path from `from` to `goalNode` (a random goal when
   * omitted), or null when unreachable or goal === from. Binary heap keyed by (distance,
   * insertion order) — the tie-break the old sort-and-shift open list had — so expansion
   * order, the 4000-entry open cap and the returned path are unchanged. Distances live in
   * typed arrays, not Maps: on this graph the open list stays tiny (≤29 measured), so Map
   * hashing, not the sort, was most of the old cost. Public so the check probe can verify
   * it against the old algorithm.
   */
  route(from, goalNode) {
    const adj = this.adj, N = this.nodes.length;
    const goal = goalNode != null && goalNode >= 0 ? goalNode : this.#pickGoal();
    const dist = new Float64Array(N).fill(Infinity);
    const prev = new Int32Array(N).fill(-1);
    dist[from] = 0;
    const hd = [0], hn = [from], hs = [0]; // heap entries, parallel: distance, node, insertion sequence
    let seq = 1;
    const swap = (i, j) => {
      let t = hd[i]; hd[i] = hd[j]; hd[j] = t;
      t = hn[i]; hn[i] = hn[j]; hn[j] = t;
      t = hs[i]; hs[i] = hs[j]; hs[j] = t;
    };
    while (hd.length) {
      const d = hd[0], u = hn[0], last = hd.length - 1;
      hd[0] = hd[last]; hn[0] = hn[last]; hs[0] = hs[last];
      hd.pop(); hn.pop(); hs.pop();
      for (let i = 0; ;) { // sift the promoted last entry down
        let m = i; const l = i * 2 + 1, r = l + 1;
        if (l < hd.length && (hd[l] < hd[m] || (hd[l] === hd[m] && hs[l] < hs[m]))) m = l;
        if (r < hd.length && (hd[r] < hd[m] || (hd[r] === hd[m] && hs[r] < hs[m]))) m = r;
        if (m === i) break;
        swap(i, m); i = m;
      }
      if (u === goal) break; if (d > dist[u]) continue;
      for (const [v, w] of adj[u]) {
        const nd = d + w;
        if (nd >= dist[v]) continue;
        dist[v] = nd; prev[v] = u;
        hd.push(nd); hn.push(v); hs.push(seq++);
        for (let i = hd.length - 1; i > 0;) {
          const p = (i - 1) >> 1;
          if (hd[i] > hd[p] || (hd[i] === hd[p] && hs[i] > hs[p])) break;
          swap(i, p); i = p;
        }
      }
      if (hd.length > 4000) break;
    }
    if (prev[goal] < 0) return null;
    const path = [goal]; let u = goal; while (prev[u] >= 0) { u = prev[u]; path.push(u); }
    return path.reverse();
  }
  /** A fast hit flops one student. A slow one shoves them aside. */
  bump(v) {
    const m = v.m, c = Math.cos(v.heading), s = Math.sin(v.heading), [, , w, d] = m.hull[0], hw = w / 2 + 0.3, hd = d / 2 + 0.3;
    const sp = Math.hypot(v.vx, v.vz);
    for (let i = 0; i < this.list.length; i++) {
      const p = this.list[i];
      // Distance reject first (run 35): bump scans the whole crowd once per
      // drive() frame, and almost everyone is nowhere near the vehicle.
      if (Math.abs(p.x - v.x) > hd + 1 || Math.abs(p.z - v.z) > hd + 1 || Math.abs(p.y - v.y) > 2 || p.mode === 'sit' || p.down || p.poseKind) continue;
      const dx = p.x - v.x, dz = p.z - v.z, lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) >= hw || Math.abs(lz) >= hd) continue;
      if (sp > 5.5 && this.rag && !this.rag.active) {
        p.down = true; if (p.slot >= 0) this.#release(p);
        const loss = 1 - Math.min(0.12, 36 / v.mass);
        this.rag.start({
          owner: 'npc', look: p.look, x: p.x, y: p.y, z: p.z, yaw: p.facing,
          vx: v.vx * 0.9, vy: 1.2 + sp * 0.12, vz: v.vz * 0.9,
          onDone: (x, y, z, yaw) => { p.x = x; p.z = z; p.y = this.groundAt(x, z, y + 1); p.facing = yaw; p.down = false; p.wait = 0.7; p.speed = 0; p.path = null; p.node = this.#nearestNode(x, z); if (p.mode === 'stand' && p.home) p.holdT = Math.max(p.holdT, 1.2); },
        });
        v.vx *= loss; v.vz *= loss;
        return 'ragdoll';
      }
      const nlx = lx >= 0 ? hw : -hw, wx = v.x + nlx * c + lz * s, wz = v.z - nlx * s + lz * c;
      p.x = wx; p.z = wz;
      // The shove is a teleport: clamp it out of walls/props, and send
      // standers (vendors, queues, smokers) back to their post afterwards -
      // they used to stay wherever the vehicle left them, sometimes inside
      // the counter or a wall, for the rest of the session.
      this.spatial.collide(p, 0.28, p.y + 0.45, p.y + 1.7);
      p.y = this.groundAt(p.x, p.z, p.y); p.wait = 1.5 + this.rnd(); p.speed = 0;
      if (p.mode === 'stand' && p.home && p !== this.follower) p.holdT = Math.max(p.holdT, 1.2);
      v.vx *= 0.97; v.vz *= 0.97;
    }
  }
  /**
   * Keep the player out of students. Returns {p, dist, speed, shoved} for the closest hit, else null
   * (older callers ignore it). A sprint (crowd.playerSpeed > 3.4, run is 6.4) stumbles the student
   * aside with an annoyed reaction instead of letting the player slide through them.
   */
  pushOut(pos, r) {
    let hit = null;
    for (const p of this.list) {
      if (p.down || p.poseKind) continue;
      const dx = pos.x - p.x, dz = pos.z - p.z, d = Math.hypot(dx, dz), R = r + 0.28;
      if (d >= R || d <= 1e-4 || Math.abs((pos.y ?? p.y) - p.y) >= 1.5) continue;
      pos.x = p.x + (dx / d) * R; pos.z = p.z + (dz / d) * R;
      if (!hit || d < hit.dist) hit = { p, dist: d, speed: this.playerSpeed || 0, shoved: false };
    }
    if (hit && this.playerSpeed > 3.4) {
      const p = hit.p;
      // Companions are not barged: the follower was excluded but a date
      // partner / lunch member walking beside you got the annoyed stumble
      // every time a sprint turn clipped them (run 44 probe).
      if ((p.mode === 'walk' || p.mode === 'stand') && !p.vendor && !p.engaged && p !== this.follower && !p.date && !p.lunch && p.shoveCd <= 0) {
        const dx = p.x - pos.x, dz = p.z - pos.z, d = Math.hypot(dx, dz) || 1;
        p.goto = { x: p.x + (dx / d) * 0.85, z: p.z + (dz / d) * 0.85, facing: Math.atan2(-dx, -dz), speed: 3.2, hold: 0.9 };
        p.stumbleT = 0.9; p.reactKind = 'annoyed'; p.reactMax = p.reactT = REACT_DUR.annoyed;
        p.wait = Math.max(p.wait, 1.1); p.speed = 0; p.shoveCd = 1.2; hit.shoved = true;
      }
    }
    return hit;
  }
  /** How much conversation is within earshot. level is energy, pan is -1..1 (right of the listener's yaw). */
  murmur(x, y, z, yaw = 0) {
    let e = 0, side = 0;
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    for (let i = 0; i < this.list.length; i++) {
      const p = this.list[i];
      if (p.down || p.asleep) continue;
      const dx = p.x - x, dz = p.z - z, d2 = dx * dx + dz * dz;
      if (d2 > 324 || Math.abs(p.y - y) > 3.5) continue;
      const d = Math.sqrt(d2) || 1, w = 1 - d / 18, a = (p.mode === 'walk' ? 0.35 : 1) * w * w;
      e += a; side += ((dx * rx + dz * rz) / d) * a;
    }
    return { level: e, pan: e > 0.05 ? Math.max(-1, Math.min(1, side / e)) : 0 };
  }
  /** Is a seated student already at (x, z)? Height-gated when y is given, so a
   *  sitter indoors a floor above does not block the bench below. */
  occupied(x, z, y = null) {
    for (const p of this.list) if (p.mode === 'sit' && !p.down && Math.abs(p.x - x) < 0.42 && Math.abs(p.z - z) < 0.42 && (y == null || Math.abs(p.y - y) < 1.2)) return true;
    return false;
  }
  /** The player wants this seat: its occupant gets up, steps out from
   *  behind the desk/row, and loiters nearby. The seat stays their home:
   *  once the player leaves it free, they come back and sit down again
   *  (update loop), instead of the classroom losing a student forever
   *  every time the player sits down. */
  vacate(x, z, y = null) {
    for (const p of this.list) {
      if (p.mode !== 'sit' || p.down || Math.abs(p.x - x) > 0.42 || Math.abs(p.z - z) > 0.42) continue;
      if (y != null && Math.abs(p.y - y) > 1.2) continue;
      p.mode = 'walk'; p.path = null; p.restoreMode = null;
      p.node = this.#nearestNode(p.x, p.z); p.wait = 0; p.speed = 0; p.benchSit = false;
      p.vacated = { x: p.x, y: p.y, z: p.z };
      const fx = Math.sin(p.facing), fz = Math.cos(p.facing);
      // Step out behind AND to the side: straight behind put them 0.54 m
      // behind the player's head (row behind stops the slide), inside the
      // seated camera and breathing down the player's neck. Diagonal
      // clears the camera ray and reads as stepping aside for you. Keep
      // the step under 1 m: the seat-slide collision exemption only
      // covers d < 1, and a 1.34 m diagonal jammed back-row occupants in
      // the seat solids so they never reseated (run 41 economy probe).
      p.goto = { x: p.x - fx * 0.65 + fz * 0.65, z: p.z - fz * 0.65 - fx * 0.65, speed: 1.6, hold: 0, slide: true };
      p.reactKind = 'annoyed'; p.reactMax = p.reactT = 1.2;
      return p;
    }
    return null;
  }
  /** The player waved: students close by and in view turn to them and wave back, a few at a time. */
  greet(x, z, yaw, y = null) {
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    let n = 0;
    for (const p of this.list) {
      if (p.down || p.asleep || n >= 4 || (y != null && Math.abs(p.y - y) > 2.5)) continue; // no waving back through a floor
      const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
      if (d > 12 || d < 0.3 || (dx * fx + dz * fz) / d < 0.35 || this.rnd() < 0.25) continue;
      const at = Math.atan2(-dx, -dz);
      if (p.mode !== 'sit') p.facing = at;
      if (p.mode === 'walk') p.wait = Math.max(p.wait || 0, 1.6);
      p.waveMax = p.waveT = 1.3 + this.rnd() * 0.6 + d * 0.04; n++;
    }
    return n;
  }
  /** A horn: walkers on the road ahead hurry and step aside, the nearest ones jump out of the way. */
  honk(x, z, heading) {
    const fx = Math.sin(heading), fz = Math.cos(heading);
    let n = 0;
    for (const p of this.list) {
      if (p.down || p.asleep || p.mode !== 'walk') continue;
      const dx = p.x - x, dz = p.z - z, ahead = dx * fx + dz * fz, side = dx * fz - dz * fx;
      if (ahead < 0 || ahead > 22 || Math.abs(side) > 4) continue;
      p.hurry = 2.5 + this.rnd(); p.wait = 0;
      const away = side >= 0 ? 1 : -1;
      p.facing = Math.atan2(fx * 0.4 + fz * away, fz * 0.4 - fx * away);
      if (ahead < 8) {
        p.x += fz * away * 0.35; p.z -= fx * away * 0.35;
        this.spatial.collide(p, 0.28, p.y + 0.45, p.y + 1.7);
        p.y = this.groundAt(p.x, p.z, p.y);
      }
      p.side = away; p.path = null; n++;
    }
    return n;
  }
  /** Nearest awake, upright student within maxD of (x,z): {p, dist} or null.
   *  opts: {standingOnly, includeSit, exclude, y} - with y, students more than
   *  a floor away are not talk/near-miss targets through the ceiling. */
  nearest(x, z, maxD = 3, opts = {}) {
    // The HUD prompt and the touch label both ask this at the player's spot
    // every frame: a full scan of ~1,200 students each (~50 us headless).
    // Same spot/options within one crowd frame reuses the answer; anyone
    // who moved (teleport, vehicle check) misses the key and rescans.
    const key = `${x}|${z}|${maxD}|${opts.standingOnly ? 1 : 0}${opts.includeSit ? 1 : 0}|${opts.y ?? ''}`;
    if (!opts.exclude && this._nearCache?.frame === this.frame && this._nearCache.key === key)
      return this._nearCache.hit;
    let best = null, bd = maxD * maxD;
    for (const p of this.list) {
      if (p.down || p.asleep || p.poseKind || p === opts.exclude) continue;
      const dx = p.x - x; if (dx > maxD || dx < -maxD) continue;
      const dz = p.z - z; if (dz > maxD || dz < -maxD) continue;
      if (opts.standingOnly ? p.mode !== 'stand' : p.mode === 'sit' && !opts.includeSit) continue;
      if (opts.y != null && Math.abs(p.y - opts.y) > 2.2) continue;
      const d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = p; }
    }
    const hit = best ? { p: best, dist: Math.sqrt(bd) } : null;
    if (!opts.exclude) this._nearCache = { frame: this.frame, key, hit };
    return hit;
  }
  /** Stop a student for conversation: they face (x,z) and talk-gesture (p.talkT counts up). One at a time. */
  engage(p, x, z) {
    if (!p || p.down) return null;
    if (this.engagedP && this.engagedP !== p) this.disengage(this.engagedP);
    p.engaged = true; p.talkT = 0; p.engageX = x; p.engageZ = z; p.speed = 0; p.goto = null;
    if (p.mode !== 'sit') p.facing = Math.atan2(x - p.x, z - p.z);
    this.engagedP = p;
    return p;
  }
  disengage(p = this.engagedP) {
    if (!p) return;
    p.engaged = false; p.talkT = 0;
    if (p.mode === 'walk') p.wait = Math.max(p.wait, 0.4);
    else if (p.home && Math.hypot(p.home.x - p.x, p.home.z - p.z) > 0.35) p.holdT = Math.max(p.holdT, 0.5);
    if (this.engagedP === p) this.engagedP = null;
  }
  /**
   * One-shot reaction pose. kind: wave|laugh|annoyed|surprised|cheer|shrug|selfie|follow|unfollow.
   * opts {x,z,yaw} is the player pose (defaults to the last update() player); selfie steps beside it.
   */
  react(p, kind, opts = {}) {
    if (!p || p.down) return false;
    if (kind === 'follow') return this.follow(p);
    if (kind === 'unfollow') { this.unfollow(p); return true; }
    const px = opts.x ?? this._player.x, pz = opts.z ?? this._player.z;
    if (kind === 'wave') {
      if (p.mode !== 'sit') p.facing = Math.atan2(px - p.x, pz - p.z);
      p.waveMax = p.waveT = REACT_DUR.wave;
      if (p.mode === 'walk') p.wait = Math.max(p.wait, 1.4);
      return true;
    }
    if (!(kind in REACT_DUR)) return false;
    p.reactKind = kind; p.reactMax = p.reactT = REACT_DUR[kind];
    if (kind === 'annoyed' && p.mode !== 'sit' && !p.vendor && p !== this.follower && !p.engaged) {
      const dx = p.x - px, dz = p.z - pz, d = Math.hypot(dx, dz) || 1;
      p.goto = { x: p.x + (dx / d) * 0.7, z: p.z + (dz / d) * 0.7, facing: Math.atan2(-dx, -dz), speed: 2.2, hold: REACT_DUR.annoyed };
      p.wait = Math.max(p.wait, 1.6);
    } else if (kind === 'selfie' && p.mode !== 'sit' && !p.vendor) {
      const yaw = opts.yaw ?? p.facing, d = Math.hypot(px - p.x, pz - p.z);
      if (d < 6) { // step in beside the player, facing the same way as the camera
        const sx = Math.cos(yaw), sz = -Math.sin(yaw), side = (p.x - px) * sx + (p.z - pz) * sz >= 0 ? 1 : -1;
        p.goto = { x: px + sx * side * 1.0, z: pz + sz * side * 1.0, facing: yaw, speed: 2.6, hold: REACT_DUR.selfie };
      } else p.facing = yaw;
      p.wait = Math.max(p.wait, REACT_DUR.selfie);
    }
    return true;
  }
  /** Apply a reaction to the nearest standers/walkers around (x,z). Returns how many reacted. */
  reactNear(x, z, r, kind, max = 8) {
    const cands = [];
    for (const p of this.list) {
      if (p.down || p.asleep || p.vendor || p.engaged || p === this.follower || p.mode === 'sit') continue;
      const dx = p.x - x, dz = p.z - z, d = dx * dx + dz * dz;
      if (d <= r * r) cands.push([d, p]);
    }
    cands.sort((a, b) => a[0] - b[0]);
    let n = 0;
    for (const [, p] of cands) { if (n >= max) break; if (this.react(p, kind, { x, z })) n++; }
    return n;
  }
  /** Make p the one companion. They track crowd.followTarget (or the update() player), jog to catch
   *  up, teleport past 45 m, and wait while followTarget is null or followTarget.inVehicle. */
  follow(p) {
    if (!p || p.down || p.vendor) return false;
    if (this.follower && this.follower !== p) this.unfollow(this.follower);
    if (p.engaged) this.disengage(p);
    p.vacated = null;
    if (p.mode !== 'walk') { p.homeMode = p.mode; p.mode = 'walk'; }
    p.following = true; p.goto = null; p.path = null; p.wait = 0; p.followPath = null; p.followRouteCd = 0;
    this.follower = p;
    return true;
  }
  unfollow(p = this.follower) {
    if (!p) return;
    p.following = false; p.speed = 0; p.poseKind = null; p.followPath = null; p.rideState = null; p.rideVeh = null; p.benchSit = false;
    p.rideSide = null; p.rideStuckT = 0; p.rideStage = 0; p.ridePrevD = null; p.rideTargetVeh = null;
    if (this.follower === p) this.follower = null;
    if (p.homeMode && p.homeMode !== 'walk' && p.home && Math.hypot(p.home.x - p.x, p.home.z - p.z) < 25) {
      p.goto = { x: p.home.x, z: p.home.z, facing: p.home.facing, speed: 2.2, hold: 0 };
      p.restoreMode = p.homeMode;
    } else { p.mode = 'walk'; p.node = this.#nearestNode(p.x, p.z); p.path = null; p.wait = 0.5; }
  }
  /** Hand a student back to their routine after a group activity (lunch):
   *  home if their spot is near, else the nav graph from where they stand. */
  release(p) {
    if (!p) return;
    p.goto = null; p.sendGoal = null; p.speed = 0; p.benchSit = false;
    if (p.homeMode && p.homeMode !== 'walk' && p.home && Math.hypot(p.home.x - p.x, p.home.z - p.z) < 25) {
      p.mode = 'stand';
      p.goto = { x: p.home.x, z: p.home.z, facing: p.home.facing, speed: 2.2, hold: 0 };
      p.restoreMode = p.homeMode;
    } else { p.mode = 'walk'; p.node = this.#nearestNode(p.x, p.z); p.path = null; p.wait = 0.5; }
  }
  /** Crash/horn-close flinch: nearby students hop, step back and look surprised. Returns count. */
  startle(x, z, r = 7) {
    let n = 0;
    for (const p of this.list) {
      if (n >= 32) break;
      if (p.down || p.asleep || p.startleCd > 0) continue;
      const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
      if (d > r) continue;
      p.startleCd = 1.6; p.jumpT = 0.45;
      p.reactKind = 'surprised'; p.reactMax = p.reactT = REACT_DUR.surprised;
      if (p.mode !== 'sit' && !p.vendor && !p.engaged && p !== this.follower) {
        const l = d || 1;
        p.goto = { x: p.x + (dx / l) * 0.55, z: p.z + (dz / l) * 0.55, facing: Math.atan2(-dx, -dz), speed: 2.8, hold: 0.9 };
        if (p.mode === 'walk') { p.hurry = Math.max(p.hurry, 1.2); p.wait = Math.max(p.wait, 0.7); }
      }
      n++;
    }
    return n;
  }
  /** How many students within r of (x,z) are visibly reacting (waving, flinching, hurrying, down…). */
  chaos(x, z, r = 12) {
    let n = 0; const r2 = r * r;
    for (const p of this.list) {
      const dx = p.x - x, dz = p.z - z;
      if (dx * dx + dz * dz > r2) continue;
      if (p.down || p.reactT > 0 || p.waveT > 0 || p.jumpT > 0 || p.stumbleT > 0 || p.hurry > 0.5) n++;
    }
    return n;
  }
  /** Cure a turned student (zombie mode): back to walking the nav graph from where they stand. */
  cureZombie(p) {
    p.zombie = false; p.goto = null; p.mode = 'walk'; p.path = null;
    p.node = this.#nearestNode(p.x, p.z); p.wait = 0.5 + this.rnd() * 1.5; p.speed = 0; p.holdT = 0;
  }
  update(dt, cam, player) {
    if (this.rag?.active && this.rag.owner === 'npc') this.rag.update(dt);
    this.frame++; this.time += dt;
    const pos = cam.position ?? cam;
    const cx = pos.x, cz = pos.z, cy = pos.y ?? 2;
    this.#queuesStep(dt, cx, cz, player);
    this.#smokeStep(dt, cx, cz);
    if (cam.position) { cam.getWorldDirection(this._fwd); this._fx = this._fwd.x; this._fz = this._fwd.z; }
    // Simulation range is unchanged. Drawing is a smaller bubble: upper floors stay unposed from the street,
    // and students behind the camera are only drawn when they are close enough that a turn would reveal them.
    const outdoors = cy < 2.6;
    if (player) { this._player.x = player.x; this._player.y = player.y ?? 0; this._player.z = player.z; this._player.valid = true; }
    const swap = this._nearPrev; this._nearPrev = this._nearCur; this._nearCur = swap; this._nearCur.length = 0;
    let j = 0, top = -1, imColor = false, hiColor = false;
    for (let i = 0; i < this.list.length; i++) {
      const p = this.list[i];
      const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
      const sim = p.asleep ? 240 * 240 : 260 * 260;
      // The companion, whoever is mid-conversation / mid-step, and cast/vendors/queues near the
      // player never sleep, even when the camera bubble has moved on without them.
      let keep = p === this.follower || p.engaged || !!p.goto || p.lunch || p.date || p.badminton || p.tt || p.carrom;
      if (!keep && player && (p.vendor || p.cast || p.queue)) {
        const pdx = p.x - player.x, pdz = p.z - player.z;
        keep = pdx * pdx + pdz * pdz < 1600;
      }
      if (d2 > sim && !keep) { if (!p.asleep) { if (p.slot >= 0) this.#release(p); p.asleep = true; } continue; }
      p.asleep = false;
      if (p.down) { if (p.slot >= 0) this.#release(p); continue; }
      const ahead = dx * this._fx + dz * this._fz;
      const show = !(outdoors && p.y > 3.2) && d2 <= (ahead > 4 ? 96 : 52) ** 2;
      if (!show && p.slot >= 0) this.#release(p);
      if (p.waveT > 0) p.waveT -= dt;
      if (p.hurry > 0) p.hurry -= dt;
      if (p.reactT > 0) p.reactT -= dt;
      if (p.jumpT > 0) p.jumpT -= dt;
      if (p.badmintonSwingT > 0) p.badmintonSwingT -= dt;
      if (p.ttSwingT > 0) p.ttSwingT -= dt;
      if (p.carromFlickT > 0) p.carromFlickT -= dt;
      if (p.stumbleT > 0) p.stumbleT -= dt;
      if (p.startleCd > 0) p.startleCd -= dt;
      if (p.shoveCd > 0) p.shoveCd -= dt;
      if (p.vendorGreetT > 0) p.vendorGreetT -= dt;
      if (p.holdT > 0) {
        p.holdT -= dt;
        if (p.holdT <= 0 && p.home && p.mode === 'stand' && !p.engaged && p !== this.follower &&
          Math.hypot(p.home.x - p.x, p.home.z - p.z) > 0.35)
          p.goto = { x: p.home.x, z: p.home.z, facing: p.home.facing, speed: 1.8, hold: 0 };
      }
      if (p.vendor && player && !p.engaged) { // wave once per approach, then back to the counter
        const pdx = player.x - p.x, pdz = player.z - p.z, pd = Math.hypot(pdx, pdz);
        if (pd < 4.5 && p.vendorGreetT <= 0) {
          p.facing = Math.atan2(pdx, pdz); p.waveMax = p.waveT = 1.5; p.vendorGreetT = 25;
        } else if (pd > 8 && p.home) p.facing += wrapAngle(p.home.facing - p.facing) * Math.min(1, dt * 2);
      }
      if (p.vacated && player && p !== this.follower && !p.engaged && !p.down && !p.lunch && !p.date) {
        // Seat the player took is free again: its owner comes back.
        const s = p.vacated, dSeat = Math.hypot(p.x - s.x, p.z - s.z);
        const playerClear = Math.hypot(player.x - s.x, player.z - s.z) > 0.65 || Math.abs((player.y ?? 0) - s.y) > 1.2;
        if (dSeat > 22) { p.vacated = null; p.homeMode = 'walk'; } // wandered too far: let it go
        else if (playerClear && dSeat < 14 && Math.abs(p.y - s.y) < 1.6 && !this.occupied(s.x, s.z, s.y)) {
          p.vacated = null;
          p.goto = { x: s.x, z: s.z, facing: p.home?.facing ?? p.facing, speed: 1.8, hold: 0 };
          p.restoreMode = 'sit'; p.wait = 0;
        }
      }
      if (p === this.follower) this.#followStep(p, dt);
      else if (p.goto) this.#gotoStep(p, dt);
      else if (p.engaged) {
        p.talkT += dt; p.sway += dt; p.speed = Math.max(0, p.speed - dt * 4);
        if (p.mode !== 'sit') {
          const tx = this._player.valid ? this._player.x : p.engageX, tz = this._player.valid ? this._player.z : p.engageZ;
          p.facing += wrapAngle(Math.atan2(tx - p.x, tz - p.z) - p.facing) * Math.min(1, dt * 5);
        }
      }
      else if (p.mode === 'walk') this.#walk(p, dt, player);
      else p.sway += dt;
      p._sep = d2 < 784; // within 28 m of the camera: separation applies
      if (p._sep) this._nearCur.push(p);
      if (!show) continue;
      const near = this.hi && d2 < (p.slot >= 0 ? HI + 4 : HI) ** 2;
      if (near && !(p.slot >= 0) && this.free.length) { p.slot = this.free.pop(); this.#paint(this.hi, p.slot, p, i); hiColor = true; }
      else if (!near && p.slot >= 0) this.#release(p);
      if (p.slot >= 0) { this.#poseOne(p, p.slot, this.hi); if (p.slot > top) top = p.slot; continue; }
      if (this.owner[j] !== i) { this.owner[j] = i; this.#paint(this.im, j, p, i); imColor = true; }
      this.#poseOne(p, j, this.im); j++;
    }
    this.#flush(this.im, j, imColor);
    if (this.hi) this.#flush(this.hi, top + 1, hiColor);
  }
  /** Sutta galli smoking: phase advance, exhale puffs, cigarette/ember placement. Distance-gated. */
  #smokeStep(dt, cx, cz) {
    const SP = this.smokeP;
    for (const p of this.smokers) {
      const d2 = (p.x - cx) ** 2 + (p.z - cz) ** 2;
      if (d2 > 130 * 130) continue;
      p.smokeT = (p.smokeT + dt) % 8;
      const u = p.smokeT;
      // Exhale window: a soft stream of puffs drifting forward and up.
      if (u > 3.3 && u < 4.9 && this.rnd() < dt * 22) {
        const i = SP.head; SP.head = (SP.head + 1) % SP.n;
        const fx = Math.sin(p.facing), fz = Math.cos(p.facing);
        SP.pos.set([p.x + fx * 0.2, p.y + 1.56, p.z + fz * 0.2], i * 3);
        SP.vel.set([fx * (0.35 + this.rnd() * 0.2) + (this.rnd() - 0.5) * 0.08,
          0.22 + this.rnd() * 0.15, fz * (0.35 + this.rnd() * 0.2) + (this.rnd() - 0.5) * 0.08], i * 3);
        SP.life[i] = 2.6 + this.rnd() * 1.4;
      }
    }
    let alive = 0;
    for (let i = 0; i < SP.n; i++) {
      if (SP.life[i] <= 0) continue;
      SP.life[i] -= dt; alive++;
      if (SP.life[i] <= 0) { SP.pos[i * 3 + 1] = -50; continue; }
      SP.vel[i * 3 + 1] += dt * 0.05; // buoyancy
      SP.vel[i * 3] += dt * 0.06; // light breeze
      SP.pos[i * 3] += SP.vel[i * 3] * dt;
      SP.pos[i * 3 + 1] += SP.vel[i * 3 + 1] * dt;
      SP.pos[i * 3 + 2] += SP.vel[i * 3 + 2] * dt;
    }
    this.smokeAlive = alive;
    this.smokePts.geometry.attributes.position.needsUpdate = true;
    // Cigarettes follow the right hand; ember brightens on the drag.
    this.smokers.forEach((p, i) => {
      const h = p.handR;
      if (!h) { this.cigMesh.setMatrixAt(i, this._hide); this.emberMesh.setMatrixAt(i, this._hide); return; }
      const u = p.smokeT, drag = u > 1.1 && u < 2.3 ? 1 : 0.35;
      this._t.compose(this._v2.set(h.x, h.y, h.z),
        this._q2.setFromEuler(this._e.set(-0.5, p.facing, 0, 'YXZ')), this._s2.setScalar(1));
      this.cigMesh.setMatrixAt(i, this._t);
      const fx = Math.sin(p.facing), fz = Math.cos(p.facing);
      this._t.compose(this._v2.set(h.x + fx * 0.05, h.y + 0.012, h.z + fz * 0.05),
        this._q2.identity(), this._s2.setScalar(drag));
      this.emberMesh.setMatrixAt(i, this._t);
    });
    this.cigMesh.instanceMatrix.needsUpdate = true;
    this.emberMesh.instanceMatrix.needsUpdate = true;
  }
  /** Draw only the first n students of a set, and upload only their matrices (and colours when they changed). */
  #flush(set, n, colors) {
    for (const k of KEYS) {
      const mesh = set[k], c = DOUBLED.has(k) ? n * 2 : n;
      mesh.count = c;
      const m = mesh.instanceMatrix; m.clearUpdateRanges(); m.addUpdateRange(0, c * 16); m.needsUpdate = true;
      if (colors && mesh.instanceColor) { const a = mesh.instanceColor; a.clearUpdateRanges(); a.addUpdateRange(0, c * 3); a.needsUpdate = true; }
    }
  }
  #release(p) { this.#hideIn(this.hi, p.slot); this.free.push(p.slot); p.slot = -1; }
  /** Short directed step (step-back, selfie shuffle, return home, unfollow). Collides like walking. */
  #gotoStep(p, dt) {
    const g = p.goto, ex = g.x - p.x, ez = g.z - p.z, d = Math.hypot(ex, ez);
    // Chasing a moving player (lunch/dating escort): reaching the slot is
    // not arrival — zeroing speed there sawtoothed the gait (catch slot,
    // stop, fall behind, sprint back, run 44 probe). Keep stepping; the
    // escort clears the goto itself once the player stops.
    if (d < 0.14 && !(g.chase && (g.chaseSpeed ?? 0) > 0.3)) {
      p.speed = 0; if (g.facing != null) p.facing = g.facing;
      p.holdT = Math.max(p.holdT, g.hold ?? 0); p.goto = null; p.stuck = 0;
      if (p.restoreMode) { p.mode = p.restoreMode; p.restoreMode = null; p.homeMode = p.mode; }
      return;
    }
    // Arrival easing for a static point must bleed speed off early: the old
    // 0.6 + d*2.2 floor kept a lunch member at ~2 m/s inside its eat-circle
    // slot radius, so it orbited the slot for the whole meal (facing spun
    // past 40 rad, run 38 probe). A chase target (lunch formation, zombie
    // ring) moves, so it gets a higher floor or the follower equilibrium
    // sits metres behind the slot at walking pace.
    // A chase goto may carry chaseSpeed/chaseDir (the player's pace and
    // heading, tracked by lunch/dating): want = pace + signed longitudinal
    // error holds the slot at any speed, and eases off when ahead of it
    // instead of speeding up. The fixed 1.2 floor equilibrated 1.6 m behind
    // the slot at a sprint — a date partner trailing behind-right instead
    // of walking beside you (run 44 probe: slotErr 1.63, dist 2.24).
    let want;
    if (g.chase && g.chaseSpeed != null && g.chaseDir != null) {
      const lag = ex * Math.sin(g.chaseDir) + ez * Math.cos(g.chaseDir);
      // Longitudinal term holds the slot; the distance term covers a slot
      // far off to the side (player teleported/turned): lag alone read ~0
      // for a slot 25 m sideways and the group never came (economy probe).
      want = Math.max(0, Math.min(g.speed ?? 2, Math.max(g.chaseSpeed + lag * 3.2, d * 1.6)));
    } else {
      want = Math.min(g.speed ?? 2, g.chase ? 1.2 + d * 3.2 : 0.35 + d * 1.9);
    }
    if (!g.chase && d < 0.7) want = Math.min(want, d * 1.4); // no speed floor inside the slot: pursuit orbit otherwise
    p.speed += (want - p.speed) * Math.min(1, dt * 6);
    // Glued to a moving slot, the error direction is noise: face the way
    // the player faces instead of wobbling around it.
    const faceWant = g.chase && g.chaseDir != null && d < 0.35 ? g.chaseDir : Math.atan2(ex, ez);
    p.facing += wrapAngle(faceWant - p.facing) * Math.min(1, dt * (d < 1 ? 14 : 8));
    const ox = p.x, oz = p.z;
    p.x += Math.sin(p.facing) * p.speed * dt; p.z += Math.cos(p.facing) * p.speed * dt;
    this.#separate(p, dt);
    // Sliding back into their own seat: the spot is inside the desk/seat
    // furniture solid, so collision would jam them at its edge forever.
    if (!((p.restoreMode === 'sit' || g.slide) && d < 1.0)) this.spatial.collide(p, 0.28, p.y + 0.45, p.y + 1.7);
    const moved = Math.hypot(p.x - ox, p.z - oz);
    p.stuck = moved < p.speed * dt * 0.25 ? p.stuck + dt : 0;
    const gy = this.groundAt(p.x, p.z, p.y);
    if (gy < p.y - 0.6 || p.stuck > 1.2) { // unreachable step: stay put rather than clip through
      if (gy < p.y - 0.6) { p.x = ox; p.z = oz; }
      p.goto = null; p.speed = 0; p.stuck = 0;
      if (p.restoreMode) { p.mode = 'walk'; p.node = this.#nearestNode(p.x, p.z); p.path = null; p.restoreMode = null; }
      return;
    }
    p.y = gy;
    p.phase += (p.speed * dt / strideFor(gaitFor(p.speed))) * Math.PI;
  }
  /** Passenger seat for a vehicle in tilt-local space [x,y,z,poseKind], or null (single-seaters). */
  #passengerSeat(v) {
    if (!v || v.key === 'f1' || v.key === 'nascar') return null;
    const m = v.m, seat = m.seat ?? [0, 0.6, 0];
    if (m.bus) return [0.62, seat[1] - 0.42, 3.1, 'passenger'];
    if (m.kind === 'car') return [-seat[0], seat[1] - 0.42, seat[2], 'passenger'];
    if (m.kind === 'cycle') return [0, 0.8, -0.66, 'pillion'];
    return [0, seat[1] + 0.1, seat[2] - 0.46, 'pillion'];
  }
  #seatWorld(v, seat) {
    v.tilt.updateMatrixWorld(true);
    return v.tilt.localToWorld(new THREE.Vector3(seat[0], seat[1], seat[2]));
  }
  #mountPoint(v, seat, side = 1) {
    const m = v.m;
    const lx = (m.bus ? 1.95 : m.kind === 'car' ? m.width / 2 + 0.62 : 0.88) * side;
    const c = Math.cos(v.heading), sn = Math.sin(v.heading);
    return { x: v.x + lx * c + seat[2] * sn, z: v.z - lx * sn + seat[2] * c };
  }
  #moveToward(p, x, z, dt, topSpeed = 3.6) {
    const ex = x - p.x, ez = z - p.z, d = Math.hypot(ex, ez);
    if (d < 0.22) { p.speed = Math.max(0, p.speed - dt * 6); return d; }
    const want = Math.min(topSpeed, 0.7 + d * 1.8);
    p.speed += (want - p.speed) * Math.min(1, dt * 5);
    p.facing += wrapAngle(Math.atan2(ex, ez) - p.facing) * Math.min(1, dt * 8);
    const ox = p.x, oz = p.z;
    p.x += Math.sin(p.facing) * p.speed * dt; p.z += Math.cos(p.facing) * p.speed * dt;
    this.spatial.collide(p, 0.28, p.y + 0.45, p.y + 1.7);
    const gy = this.groundAt(p.x, p.z, p.y);
    if (gy < p.y - 0.9) { p.x = ox; p.z = oz; p.speed = 0; } else p.y = gy;
    p.phase += (p.speed * dt / strideFor(gaitFor(p.speed))) * Math.PI;
    return Math.hypot(x - p.x, z - p.z);
  }
  /** Nav route around whatever blocks the direct line to (tx, tz), as
   *  waypoints, or null when the graph cannot help (same node / no path). */
  #followRoute(p, tx, tz) {
    if (!this.nodes.length) return null;
    const from = this.#nearestNode(p.x, p.z), goal = this.#nearestNode(tx, tz);
    if (from < 0 || goal < 0 || from === goal) return null;
    const path = this.route(from, goal);
    if (!path || path.length < 2) return null;
    const pts = path.map(i => ({ x: this.nodes[i][0], z: this.nodes[i][1] }));
    if (Math.hypot(pts[0].x - p.x, pts[0].z - p.z) < 2.5) pts.shift();
    return pts.length ? pts : null;
  }
  /** Companion movement: hold ~1.6 m, jog past 6 m, teleport past 45 m. When the player sits on a
   *  vehicle the companion walks to the passenger side, climbs on (pillion / passenger seat / bus
   *  seat), leans with the vehicle, and gets off beside it when the player does. Bench sitting too. */
  #followStep(p, dt) {
    const t = this.followTarget === undefined ? (this._player.valid ? this._player : null) : this.followTarget;
    if (!t) { p.speed = Math.max(0, p.speed - dt * 4); p.sway += dt; return; }
    const v = t.vehicle ?? null;
    // Getting off: player left the vehicle (or it went down) while the companion was seated.
    if ((p.rideState === 'on' || p.rideState === 'blend') && (!v || v !== p.rideVeh || v.down)) {
      const seat = this.#passengerSeat(p.rideVeh) ?? [0, 0.6, 0, 'passenger'];
      const mp = this.#mountPoint(p.rideVeh, seat, p.rideSide ?? 1); // get off the side they got on
      p.rideState = 'off'; p.rideT = 0;
      p.rideFrom = { x: p.x, y: p.y, z: p.z };
      p.rideTo = { x: mp.x, y: this.groundAt(mp.x, mp.z, p.y + 1), z: mp.z };
      // Duration scales with the step-off distance (car seat to kerb ~1.9 m
      // used to peak at 5.7 m/s in a fixed 0.5 s).
      p.rideDur = Math.min(1.0, Math.max(0.4, Math.hypot(p.rideTo.x - p.x, p.rideTo.z - p.z) / 3.4));
      if (p.rideVeh.down) { p.reactKind = 'surprised'; p.reactMax = p.reactT = REACT_DUR.surprised; }
    }
    if (p.rideState === 'off') {
      p.rideT += dt / (p.rideDur || 0.5);
      const k = Math.min(1, p.rideT), e = k * k * (3 - 2 * k);
      p.x = p.rideFrom.x + (p.rideTo.x - p.rideFrom.x) * e;
      p.z = p.rideFrom.z + (p.rideTo.z - p.rideFrom.z) * e;
      p.y = p.rideFrom.y + (p.rideTo.y - p.rideFrom.y) * e + Math.sin(k * Math.PI) * 0.14;
      p.facing += wrapAngle((p.rideVeh?.heading ?? p.facing) - p.facing) * Math.min(1, dt * 6);
      p.speed = 0;
      if (k >= 1) { p.rideState = null; p.rideVeh = null; p.poseKind = null; p.rideLean = 0; p.ridePitch = 0; p.y = p.rideTo.y;
        p.rideSide = null; p.rideStuckT = 0; p.rideStage = 0; p.ridePrevD = null; p.rideTargetVeh = null; }
      return;
    }
    if (v) {
      p.benchSit = false; p.followPath = null;
      const seat = this.#passengerSeat(v);
      if (!seat) { // single-seater (formula / stock car): wait by the vehicle, catch up on foot
        p.poseKind = null; p.rideState = null;
        const d = Math.hypot(v.x - p.x, v.z - p.z);
        if (d > 45) { p.x = v.x + 2; p.z = v.z + 2; p.y = this.groundAt(p.x, p.z, v.y + 1); }
        else if (d > 3) this.#moveToward(p, v.x, v.z, dt, 5.2);
        else { p.speed = 0; p.sway += dt; }
        return;
      }
      const sw = this.#seatWorld(v, seat);
      if (p.rideState === 'on' && p.rideVeh === v) {
        p.x = sw.x; p.y = sw.y; p.z = sw.z; p.facing = v.heading; p.speed = 0;
        p.poseKind = seat[3];
        p.rideLean = v.two ? v.lean : v.roll;
        p.ridePitch = v.pitch - (v.wh || 0);
        return;
      }
      if (p.rideState === 'blend' && p.rideVeh === v) {
        // The start point rides with the vehicle if the player pulls away
        // mid-boarding, instead of the blend stretching after the seat.
        if (p.rideVehPrev) { p.rideFrom.x += v.x - p.rideVehPrev.x; p.rideFrom.z += v.z - p.rideVehPrev.z; }
        p.rideVehPrev = { x: v.x, z: v.z };
        p.rideT += dt / (p.rideDur || 0.55);
        const k = Math.min(1, p.rideT), e = k * k * (3 - 2 * k);
        p.x = p.rideFrom.x + (sw.x - p.rideFrom.x) * e;
        p.z = p.rideFrom.z + (sw.z - p.rideFrom.z) * e;
        p.y = p.rideFrom.y + (sw.y - p.rideFrom.y) * e + Math.sin(k * Math.PI) * 0.16;
        p.facing += wrapAngle(v.heading - p.facing) * Math.min(1, dt * 7);
        p.poseKind = k > 0.35 ? seat[3] : null;
        p.rideLean = (v.two ? v.lean : v.roll) * e;
        p.ridePitch = (v.pitch - (v.wh || 0)) * e;
        p.speed = 0;
        if (k >= 1) p.rideState = 'on';
        return;
      }
      // Walk (or jog) to the passenger side; far behind a moving vehicle, catch up GTA-style.
      // Two-wheelers can be mounted from either side: take the side the companion is already
      // on (latched, so crossing the centreline doesn't flip the target). The featured bikes
      // at spawn park ~1.7 m apart, so the far-side mount point is often unreachable -- the
      // straight-line walk jams on the neighbouring bikes' solids and, without the stuck
      // recovery below, the companion never gets on at all.
      p.poseKind = null; p.rideLean = 0; p.ridePitch = 0;
      if (p.rideTargetVeh !== v) {
        p.rideTargetVeh = v; p.rideStuckT = 0; p.rideStage = 0; p.ridePrevD = null;
        const lat = (p.x - v.x) * Math.cos(v.heading) - (p.z - v.z) * Math.sin(v.heading);
        p.rideSide = v.two && lat < 0 ? -1 : 1;
      }
      const mp = this.#mountPoint(v, seat, p.rideSide ?? 1);
      const d = Math.hypot(mp.x - p.x, mp.z - p.z);
      if (d > 38) { p.x = mp.x; p.z = mp.z; p.y = this.groundAt(mp.x, mp.z, v.y + 1); p.ridePrevD = null; }
      else if (d > 0.55) {
        const nd = this.#moveToward(p, mp.x, mp.z, dt, d > 8 ? 5.4 : 3.4);
        // Stuck: barely closing on the mount point (jammed on a solid). First try the other
        // side of a two-wheeler; if that jams too, climb on from where they stand when close
        // and slow, else catch up to the mount point like the far-behind case above.
        p.rideStuckT = p.ridePrevD != null && (p.ridePrevD - nd) < dt * 0.15 ? p.rideStuckT + dt : 0;
        p.ridePrevD = nd;
        if (p.rideStuckT > 1.4) {
          p.rideStuckT = 0; p.ridePrevD = null;
          if (v.two && p.rideStage === 0) { p.rideStage = 1; p.rideSide = -(p.rideSide ?? 1); }
          else if (v.two && Math.abs(v.v ?? 0) < 4.5 && Math.hypot(sw.x - p.x, sw.z - p.z) < 3.5) {
            p.rideState = 'blend'; p.rideVeh = v; p.rideT = 0; p.rideVehPrev = null;
            p.rideFrom = { x: p.x, y: p.y, z: p.z };
            p.rideDur = Math.min(1.1, Math.max(0.45, Math.hypot(sw.x - p.x, sw.z - p.z) / 3.4));
          } else { p.x = mp.x; p.z = mp.z; p.y = this.groundAt(mp.x, mp.z, v.y + 1); }
        }
        return;
      }
      p.rideStuckT = 0; p.ridePrevD = null;
      if (Math.abs(v.v ?? 0) < 4.5) {
        p.rideState = 'blend'; p.rideVeh = v; p.rideT = 0; p.rideVehPrev = null;
        p.rideFrom = { x: p.x, y: p.y, z: p.z };
        p.rideDur = Math.min(1.1, Math.max(0.45, Math.hypot(sw.x - p.x, sw.z - p.z) / 3.4));
      } else { p.speed = 0; p.sway += dt; p.facing += wrapAngle(Math.atan2(v.x - p.x, v.z - p.z) - p.facing) * Math.min(1, dt * 4); }
      return;
    }
    if (t.bench) {
      p.followPath = null;
      const b = t.bench, ax = Math.cos(b.yaw), az = -Math.sin(b.yaw);
      let side = ((p.x - b.x) * ax + (p.z - b.z) * az) >= 0 ? 1 : -1;
      let sx = b.x + ax * 0.55 * side, sz = b.z + az * 0.55 * side;
      // Interior single seat: 0.55 m sideways is the neighbour's seat,
      // usually with the neighbour in it. Take the other neighbour if
      // free; if both are taken, stand by (normal follow hold below)
      // instead of sitting inside a student.
      if (b.single && !p.benchSit && this.occupied(sx, sz, b.y)) {
        side = -side; sx = b.x + ax * 0.55 * side; sz = b.z + az * 0.55 * side;
        if (this.occupied(sx, sz, b.y)) { /* stand by */ }
        else {
          const d = this.#moveToward(p, sx + Math.sin(b.yaw) * 0.5, sz + Math.cos(b.yaw) * 0.5, dt, 3.2);
          if (d < 0.3) { p.benchSit = true; p.mode = 'sit'; p.x = sx; p.z = sz; p.y = b.y; }
          return;
        }
      } else {
        if (p.benchSit) {
          p.x = sx; p.z = sz; p.y = b.y; p.facing = b.yaw; p.speed = 0; p.sway += dt;
          return;
        }
        const d = this.#moveToward(p, sx + Math.sin(b.yaw) * 0.5, sz + Math.cos(b.yaw) * 0.5, dt, 3.2);
        if (d < 0.3) { p.benchSit = true; p.mode = 'sit'; }
        return;
      }
    }
    if (p.benchSit) { p.benchSit = false; p.mode = 'walk'; }
    const ex = t.x - p.x, ez = t.z - p.z, d = Math.hypot(ex, ez);
    if (d > 45) { // GTA companion catch-up: reappear just behind/beside the player, on the ground
      const l = d || 1;
      p.x = t.x - (ex / l) * 2.0; p.z = t.z - (ez / l) * 2.0;
      p.y = this.groundAt(p.x, p.z, (t.y ?? p.y) + 1);
      this.spatial.collide(p, 0.28, p.y + 0.45, p.y + 1.7);
      p.node = this.#nearestNode(p.x, p.z); p.path = null; p.speed = 0; p.followPath = null;
      return;
    }
    if (p.followRouteCd > 0) p.followRouteCd -= dt;
    if (p.followPath?.length && d > 2.6) {
      // Routed around a building/wall: walk the nav waypoints, then resume
      // the direct trail. Giving up (waypoint unreachable) falls back to the
      // direct grind + sidestep for a while instead of re-routing in a loop.
      const w = p.followPath[0];
      const wd = this.#moveToward(p, w.x, w.z, dt, d > 10 ? 5.2 : 3.6);
      this.#separate(p, dt);
      p.followStuckT = p.followPrevD != null && (p.followPrevD - wd) < dt * 0.15 ? (p.followStuckT ?? 0) + dt : 0;
      p.followPrevD = wd;
      if (wd < 0.9) { p.followPath.shift(); p.followPrevD = null; p.followStuckT = 0; }
      else if (p.followStuckT > 2.5) { p.followPath = null; p.followRouteCd = 5; p.followPrevD = null; p.followStuckT = 0; }
      if (!p.followPath?.length) p.followPath = null;
      return;
    }
    p.followPath = null;
    const want = d > 10 ? 5.2 : d > 6 ? 3.6 : d > 2.6 ? 2.3 : d > 1.6 ? 1.4 : 0;
    p.speed += (want - p.speed) * Math.min(1, dt * (want > p.speed ? 3.5 : 6));
    if (d > 1.2) p.facing += wrapAngle(Math.atan2(ex, ez) - p.facing) * Math.min(1, dt * 7);
    else p.sway += dt;
    if (p.speed < 0.05) { p.speed = 0; return; }
    const ox = p.x, oz = p.z;
    p.x += Math.sin(p.facing) * p.speed * dt; p.z += Math.cos(p.facing) * p.speed * dt;
    this.#separate(p, dt);
    const pushed = this.spatial.collide(p, 0.28, p.y + 0.45, p.y + 1.7);
    p.followBlocked = pushed > 0.001 ? 1.5 : Math.max(0, (p.followBlocked ?? 0) - dt);
    const moved = Math.hypot(p.x - ox, p.z - oz);
    p.stuck = moved < p.speed * dt * 0.25 ? p.stuck + dt : 0;
    // Not closing on the player (wall/building between, or sliding along
    // one): route around via the nav graph instead of grinding forever.
    p.followStuckT = want > 0 && d > 2.6 && p.followPrevD != null && (p.followPrevD - d) < dt * 0.2
      ? (p.followStuckT ?? 0) + dt : 0;
    p.followPrevD = d;
    if (p.followStuckT > 1.1 && p.followBlocked > 0 && !(p.followRouteCd > 0)) {
      p.followStuckT = 0; p.followPrevD = null;
      p.followPath = this.#followRoute(p, t.x, t.z);
      if (!p.followPath) p.followRouteCd = 5;
      else return;
    }
    if (p.stuck > 0.9) { // wall in the way: sidestep around it instead of grinding
      p.stuck = 0; p.side = -p.side;
      p.x = ox + Math.cos(p.facing) * p.side * 0.7; p.z = oz - Math.sin(p.facing) * p.side * 0.7;
      this.spatial.collide(p, 0.28, p.y + 0.45, p.y + 1.7);
    }
    const gy = this.groundAt(p.x, p.z, p.y);
    if (gy < p.y - 0.9) { p.x = ox; p.z = oz; p.speed = 0; } else p.y = gy;
    p.phase += (p.speed * dt / strideFor(gaitFor(p.speed))) * Math.PI;
  }
  /** Separation steering against everyone near the camera (last frame's list):
   *  standers, sitters, queues and vendors are obstacles too, not just walkers. */
  #separate(p, dt) {
    if (!p._sep) return;
    let ax = 0, az = 0;
    for (const q of this._nearPrev) {
      if (q === p || q.down || Math.abs(q.y - p.y) > 1.5) continue;
      const sx = p.x - q.x, sz = p.z - q.z, sd2 = sx * sx + sz * sz;
      if (sd2 < 0.56 && sd2 > 1e-6) {
        const sd = Math.sqrt(sd2);
        const push = (0.75 - sd) * Math.min(1, dt * 10);
        ax += (sx / sd) * push; az += (sz / sd) * push;
        // Radial push alone deadlocks against someone dead ahead (it only
        // shoves the walker backwards): sidestep around them as well.
        const fx = Math.sin(p.facing), fz = Math.cos(p.facing);
        const rx = q.x - p.x, rz = q.z - p.z;
        if (rx * fx + rz * fz > 0) {
          const cross = fx * rz - fz * rx;
          const lat = cross > 0.02 ? 1 : cross < -0.02 ? -1 : p.side;
          ax += fz * lat * push * 1.4; az -= fx * lat * push * 1.4;
        }
      }
    }
    // Cap the total shove: uncapped per-neighbour pushes summed to an
    // 8-12 m/s sideways slide with no leg phase in a stacked horde /
    // converging lunch group (run 38 probe). 2.6 m/s still unstacks.
    const cap = dt * 2.6, al = Math.hypot(ax, az);
    if (al > cap) { ax *= cap / al; az *= cap / al; }
    p.x += ax; p.z += az;
  }
  #walk(p, dt, player) {
    // A fast vehicle (crowd.avoid) clears waiting walkers too, like a honk that keeps sounding.
    const av = this.avoid;
    let avx = 0, avz = 0;
    if (av) {
      const dx = p.x - av.x, dz = p.z - av.z, d = Math.hypot(dx, dz), R = (av.r ?? 3) + 2.5;
      if (d < R && d > 1e-3) {
        const push = (1 - d / R) * 2.6;
        avx = (dx / d) * push; avz = (dz / d) * push;
        p.hurry = Math.max(p.hurry, 0.8); p.wait = 0;
      }
    }
    if (p.wait > 0) {
      p.wait -= dt; p.speed = Math.max(0, p.speed - dt * 3);
      if (p.cast && p.castBlock !== this.#hourBlock() && p.wait > 2) p.wait = 2; // routine moved on
      return;
    }
    if (p.sendGoal) {
      // Sent somewhere specific (a calendar gathering): follow the nav
      // graph to near the goal, then step straight into the final slot.
      // Straight-line goto from recruitment range jams on park furniture
      // and planter walls (run 61 probe: members stuck 6 m short).
      const g = p.sendGoal, dg = Math.hypot(g.x - p.x, g.z - p.z);
      p.hurry = Math.max(p.hurry, 1.5); // hurrying to the gathering, not ambling
      if (dg < 14 || !this.nodes.length) { // short hop: straight in; the nav route round a fenced park is the long way
        p.sendGoal = null;
        p.goto = { x: g.x, z: g.z, facing: g.facing, speed: 1.7, hold: 30, life: true };
        return;
      }
      if (!p.path || p.k >= p.path.length) {
        p.node = this.#nearestNode(p.x, p.z); // p.node goes stale after teleports/shoves
        p.path = this.route(p.node, this.#nearestNode(g.x, g.z));
        p.k = 1;
        if (!p.path || p.path.length < 2) {
          p.sendGoal = null;
          p.goto = { x: g.x, z: g.z, facing: g.facing, speed: 1.7, hold: 30, life: true };
          return;
        }
      }
    } else if (!p.path || p.k >= p.path.length) {
      if (p.cast) { // head for this time block's anchor, then loiter there
        const block = this.#hourBlock(), goal = this.#anchorNode(p.routine[block]);
        p.castBlock = block;
        const [gx, gz] = goal >= 0 ? this.nodes[goal] : [p.x, p.z];
        if (goal < 0 || goal === p.node || Math.hypot(gx - p.x, gz - p.z) < 5) {
          p.wait = 6 + this.rnd() * 12; p.path = null;
          // Loiter in a loose ring around the anchor instead of stacking on the node.
          const ang = p.id * 2.4, rad = 1.6 + (p.id % 3) * 0.9, lx = gx + Math.sin(ang) * rad, lz = gz + Math.cos(ang) * rad;
          if (Math.hypot(lx - p.x, lz - p.z) > 0.6) p.goto = { x: lx, z: lz, facing: ang + Math.PI, speed: 1.3, hold: 0 };
          return;
        }
        p.path = this.route(p.node, goal);
        if (!p.path) p.path = this.route(p.node);
      } else p.path = this.route(p.node);
      p.k = 1;
      if (!p.path || p.path.length < 2) { p.wait = 1 + this.rnd() * 3; p.path = null; return; }
    }
    const [tx0, tz0] = this.nodes[p.path[p.k]];
    const [fx, fz] = this.nodes[p.path[p.k - 1]];
    let dx = tx0 - fx, dz = tz0 - fz; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
    const off = 0.9 * p.side, tx = tx0 - dz * off, tz = tz0 + dx * off;
    const ex = tx - p.x, ez = tz - p.z, d = Math.hypot(ex, ez);
    if (d < 0.5) {
      p.node = p.path[p.k]; p.k++;
      if (p.k >= p.path.length) p.wait = p.sendGoal ? 0 : p.cast ? 8 + this.rnd() * 14 : this.rnd() < 0.4 ? 2 + this.rnd() * 6 : 0;
      return;
    }
    const blocked = player && Math.hypot(player.x - p.x, player.z - p.z) < 1.1 && ((player.x - p.x) * ex + (player.z - p.z) * ez) > 0;
    const want = blocked ? 0 : p.base * (p.hurry > 0 ? 2.1 : 1);
    p.speed += (want - p.speed) * Math.min(1, dt * 4);
    const want_f = Math.atan2(ex, ez);
    p.facing += wrapAngle(want_f - p.facing) * Math.min(1, dt * 6);
    const ox = p.x, oz = p.z;
    p.x += (Math.sin(p.facing) * p.speed + avx) * dt;
    p.z += (Math.cos(p.facing) * p.speed + avz) * dt;
    this.#separate(p, dt);
    const pushed = this.spatial.collide(p, 0.28, p.y + 0.45, p.y + 1.7);
    const moved = Math.hypot(p.x - ox, p.z - oz);
    p.stuck = pushed > 0.001 && moved < p.speed * dt * 0.3 ? p.stuck + dt : 0;
    if (p.stuck > 1.5) {
      // Re-anchor to the nearest node: routing from the stale last node cut straight through
      // whatever blocked us. Flip the lane side too, in case the offset target is inside a prop.
      p.stuck = 0; p.side = -p.side; p.node = this.#nearestNode(p.x, p.z); p.path = null; p.wait = 0.5 + this.rnd();
    }
    const g = this.groundAt(p.x, p.z, p.y);
    if (g < p.y - 0.6) { p.x = ox; p.z = oz; p.node = this.#nearestNode(p.x, p.z); p.path = null; p.side = -p.side; p.wait = Math.max(p.wait, 0.4); }
    else p.y = g;
    p.phase += (p.speed * dt / strideFor(gaitFor(p.speed))) * Math.PI;
  }
  #poseOne(p, i, im) {
    const m = p.met, L = p.look;
    const sit = p.mode === 'sit', walk = !sit && !p.poseKind && p.speed > 0.15;
    const P = limbPose(p.phase, walk ? gaitFor(p.speed) : 0, p.poseKind ?? (sit ? 'sit' : null), 0, p.waveT > 0 ? Math.min(1, p.waveT * 3, (p.waveMax - p.waveT) * 4) : 0, this.time);
    // Standing students cycle through idle gestures on their own phase: checking a phone, arms folded,
    // gesturing mid-chat. Smooth in/out envelopes blend the limb angles; walk/sit/wave are untouched.
    let armZL = 0, armZR = 0, headPitch = 0, headYaw = null, hop = 0;
    if (p.mode === 'stand' && !(p.waveT > 0) && !p.engaged && !(p.reactT > 0) && !p.goto && !p.lunchEat && !p.dateChat && !p.badminton && !p.tt && !p.carrom) {
      const u = (p.sway + p.phase * 13.7) % 26;
      const env = (a, b) => { const t = Math.max(0, Math.min(1, (u - a) / 0.9, (b - u) / 0.9)); return t * t * (3 - 2 * t); };
      const mix = (cur, target, e) => cur + (target - cur) * e;
      const phone = env(3, 9), fold = env(12, 17.5), chat = env(20, 24);
      if (phone > 0) { // right forearm up in front of the chest, head down at it
        P.armR = mix(P.armR, -0.42, phone); P.elbowR = mix(P.elbowR, -1.5, phone);
        P.armL = mix(P.armL, -0.18, phone); P.elbowL = mix(P.elbowL, -0.7, phone);
        headPitch = 0.4 * phone;
      } else if (fold > 0) { // forearms crossed over the chest
        P.armL = mix(P.armL, -0.55, fold); P.armR = mix(P.armR, -0.55, fold);
        P.elbowL = mix(P.elbowL, -1.45, fold); P.elbowR = mix(P.elbowR, -1.45, fold);
        armZL = 0.5 * fold; armZR = -0.5 * fold;
      } else if (chat > 0) { // one hand talking, the other mostly still
        const w = Math.sin(p.sway * 2.3 + p.phase * 5), w2 = Math.sin(p.sway * 3.4 + p.phase * 9);
        if (p.side > 0) { P.armR = mix(P.armR, -0.72 + w * 0.22, chat); P.elbowR = mix(P.elbowR, -0.95 + w2 * 0.3, chat); }
        else { P.armL = mix(P.armL, -0.72 + w * 0.22, chat); P.elbowL = mix(P.elbowL, -0.95 + w2 * 0.3, chat); }
        headPitch = 0.06 * chat * w2;
      }
    }
    if (p.smoke && p.mode === 'stand' && !p.engaged) {
      // 8 s loop: raise to lips, drag hold, lower, exhale (head back), ash flick, chat.
      const u = p.smokeT ?? 0;
      const env = (a, b, c, d) => { const t = Math.max(0, Math.min(1, (u - a) / (b - a), (d - u) / (d - c))); return t * t * (3 - 2 * t); };
      const drag = env(0.2, 1.2, 2.2, 3.2), exhale = env(3.2, 3.8, 4.4, 5.1), flick = env(5.4, 5.65, 5.8, 6.1);
      const mixS = (key, target, e) => { P[key] += (target - P[key]) * e; };
      // Right hand to mouth: upper arm forward-down, elbow folded so fingers meet lips, not face.
      mixS('armR', -0.52, drag); mixS('elbowR', -2.42, drag); armZR = -0.18 * drag;
      // Resting cigarette hand at waist height between drags, wrist flick for ash.
      if (!drag) { mixS('armR', -0.38, 0.8); mixS('elbowR', -1.15 - flick * 0.55, 0.8); }
      if (p.chai) { mixS('armL', -0.5, 0.85); mixS('elbowL', -1.35, 0.85); } // chai cup in left hand
      headPitch += -0.17 * exhale + 0.1 * drag;
      P.torsoX += -0.03 * exhale + 0.02 * drag;
      headYaw = Math.sin(this.time * 0.5 + p.phase * 4) * 0.16 * (1 - drag);
    }
    // Reaction / conversation / stumble poses override the idle cycle with the same envelope idea.
    const mixTo = (key, target, e) => { P[key] += (target - P[key]) * e; };
    if (p.reactT > 0 && p.reactKind) {
      const prog = 1 - Math.max(0, p.reactT) / (p.reactMax || 1);
      const e = Math.sin(Math.PI * Math.min(1, prog * 1.12));
      const t = this.time + p.phase * 7;
      if (p.reactKind === 'laugh') { // head thrown back bobbing, one hand to the belly
        headPitch += (-0.22 + Math.sin(t * 13) * 0.09) * e; P.torsoX += 0.16 * e;
        mixTo('armR', -0.85, e); mixTo('elbowR', -2.0, e); mixTo('armL', -0.4, e); mixTo('elbowL', -1.5, e);
      } else if (p.reactKind === 'annoyed') { // arms folded, head shake early on
        mixTo('armL', -0.55, e); mixTo('armR', -0.55, e); mixTo('elbowL', -1.5, e); mixTo('elbowR', -1.5, e);
        armZL = 0.5 * e; armZR = -0.5 * e; headPitch += 0.1 * e;
        headYaw = Math.sin(t * 7) * 0.22 * e * Math.max(0, 1 - prog * 2);
      } else if (p.reactKind === 'surprised') { // hands up, lean back
        mixTo('armL', -2.25, e); mixTo('armR', -2.25, e); mixTo('elbowL', -0.55, e); mixTo('elbowR', -0.55, e);
        armZL = 0.35 * e; armZR = -0.35 * e; headPitch -= 0.16 * e; P.torsoX -= 0.1 * e;
      } else if (p.reactKind === 'cheer') { // both arms up, bouncing
        mixTo('armL', -2.95, e); mixTo('armR', -2.75, e);
        mixTo('elbowL', -0.25 + Math.sin(t * 9) * 0.2, e); mixTo('elbowR', -0.25 - Math.sin(t * 9) * 0.2, e);
        armZL = 0.3 * e; armZR = -0.3 * e; headPitch -= 0.14 * e;
        hop += Math.abs(Math.sin(t * 6.5)) * 0.08 * e;
      } else if (p.reactKind === 'shrug') { // palms up, elbows out
        mixTo('armL', -0.45, e); mixTo('armR', -0.45, e); mixTo('elbowL', -1.95, e); mixTo('elbowR', -1.95, e);
        armZL = 0.6 * e; armZR = -0.6 * e; headPitch += 0.07 * e; headYaw = 0.18 * e;
      } else if (p.reactKind === 'selfie') { // phone arm out, other hand up, chin tilt
        mixTo('armR', -1.5, e); mixTo('elbowR', -0.2, e); mixTo('armL', -0.35, e); mixTo('elbowL', -2.3, e);
        headPitch -= 0.06 * e; headYaw = 0.14 * e;
      }
    } else if (p.engaged && !walk) { // talking hands, gentle nod; sitters gesture too
      const w = Math.sin(p.talkT * 3.1 + p.phase * 5), w2 = Math.sin(p.talkT * 4.3 + p.phase * 9);
      mixTo('armR', -0.68 + w * 0.24, 0.85); mixTo('elbowR', -0.95 + w2 * 0.3, 0.85);
      mixTo('armL', -0.45 - w * 0.16, 0.7); mixTo('elbowL', -1.05 - w2 * 0.2, 0.7);
      headPitch += 0.05 * w2; headYaw = 0.05 * w;
    }
    if (p.stumbleT > 0) { // windmill arms, torso pitched, recovering
      const e = Math.sin(Math.PI * Math.min(1, (1 - p.stumbleT / 0.9) * 1.1));
      P.torsoX += 0.34 * e; headPitch += 0.12 * e;
      mixTo('armL', -2.0, e); mixTo('armR', 0.7, e); mixTo('elbowL', -0.4, e); mixTo('elbowR', -0.4, e);
    }
    if (p.lunchEat && !walk) { // group lunch: plate in the left hand, right hand to mouth, like the player's eat act
      const c = 0.5 - 0.5 * Math.cos((this.time + p.phase * 7) / 1.15 * Math.PI * 2);
      mixTo('armR', -0.6 - 0.42 * c, 0.9); mixTo('elbowR', -0.95 - 1.35 * c, 0.9);
      mixTo('armL', -0.68, 0.85); mixTo('elbowL', -1.28, 0.85);
      headPitch += 0.2 * c;
    }
    if (p.dateChat && !walk && !(p.reactT > 0)) { // coffee date: cup in the left hand, sip + talk with the right
      // Without this the partner cycled the idle phone-check / folded-arms
      // gestures through the whole chat — checking their phone at you while
      // the panel scores you for listening (run 44).
      const c = 0.5 - 0.5 * Math.cos((this.time + p.phase * 7) / 2.6 * Math.PI * 2);
      const w = Math.sin(p.sway * 2.3 + p.phase * 5);
      mixTo('armL', -0.62, 0.85); mixTo('elbowL', -1.35, 0.85); // cup held up
      mixTo('armR', -0.55 - 0.35 * c + w * 0.08 * (1 - c), 0.9);
      mixTo('elbowR', -1.0 - 1.25 * c, 0.9); // hand to mouth on the sip
      headPitch += 0.16 * c;
    }
    if (p.badminton) { // badminton opponent: ready stance, overhead swing on badmintonSwingT
      const prog = p.badmintonSwingT > 0 ? Math.min(1, 1 - p.badmintonSwingT / 0.5) : 0;
      const sw = Math.sin(Math.PI * Math.min(1, prog * 1.15));
      mixTo('armR', -0.95 - sw * 1.2 + prog * 0.8, 0.92); mixTo('elbowR', -0.55 - sw * 0.3, 0.92);
      mixTo('armL', -0.45 - sw * 0.4, 0.85); mixTo('elbowL', -0.85, 0.85);
      P.torsoX += 0.1; P.torsoY += 0.25 - sw * 0.5;
      headPitch -= 0.1;
    }
    if (p.tt) { // table-tennis opponent: low ready stance, forehand drive on ttSwingT
      const prog = p.ttSwingT > 0 ? Math.min(1, 1 - p.ttSwingT / 0.42) : 0;
      const sw = Math.sin(Math.PI * Math.min(1, prog * 1.2));
      mixTo('armR', -0.62 - sw * 0.55 + prog * 0.45, 0.92); mixTo('elbowR', -0.72 - sw * 0.25, 0.92);
      mixTo('armL', -0.38 - sw * 0.3, 0.85); mixTo('elbowL', -0.95, 0.85);
      P.torsoX += 0.12; P.torsoY += 0.22 - sw * 0.45;
      headPitch -= 0.06;
    }
    if (p.carrom) { // carrom opponent: leaned over the board, finger flick on carromFlickT
      const prog = p.carromFlickT > 0 ? Math.min(1, 1 - p.carromFlickT / 0.4) : 0;
      const snap = prog < 0.25 ? -prog / 0.25 * 0.5 : -0.5 + Math.min(1, (prog - 0.25) / 0.3) * 1.1;
      mixTo('armR', -0.78 + snap * 0.35, 0.92); mixTo('elbowR', -0.35 - Math.max(0, snap) * 0.45, 0.92);
      mixTo('armL', -0.55, 0.85); mixTo('elbowL', -0.5, 0.85);
      P.torsoX += 0.34; headPitch += 0.22;
    }
    if (p.zombie) { // arms out front, elbows slack, head lolling, torso pitched into the shamble
      const loll = Math.sin(this.time * 1.7 + p.phase * 9);
      mixTo('armL', -1.38 + loll * 0.09, 0.92); mixTo('armR', -1.38 - loll * 0.09, 0.92);
      mixTo('elbowL', -0.18, 0.92); mixTo('elbowR', -0.18, 0.92);
      armZL = 0.16; armZR = -0.16;
      P.torsoX += 0.24; headPitch += 0.22 + loll * 0.05;
      headYaw = Math.sin(this.time * 0.9 + p.phase * 7) * 0.34;
    }
    if (p.jumpT > 0) hop += Math.sin(Math.PI * (1 - Math.max(0, p.jumpT) / 0.45)) * 0.16;
    const bob = (walk ? Math.abs(Math.cos(p.phase)) * 0.04 : Math.sin(p.sway * 1.3) * 0.006) + hop;
    const hipY = (p.poseKind === 'pillion' ? 0.1 : sit || p.poseKind ? 0.5 : m.hipY) + (p.poseKind ? 0 : bob);
    // Queued students shift their weight foot to foot while they wait (2 cm, pose only).
    const qShift = p.queue && !walk ? Math.sin(p.sway * 0.85 + p.phase * 3) * 0.022 : 0;
    const qRock = p.queue && !walk ? Math.sin(p.sway * 0.53 + p.phase) * 0.012 : 0;
    const root = this._root.compose(this._v.set(
      p.x + Math.cos(p.facing) * qShift + Math.sin(p.facing) * qRock, p.y,
      p.z - Math.sin(p.facing) * qShift + Math.cos(p.facing) * qRock),
    this._q.setFromEuler(this._e.set(p.ridePitch || 0, p.facing, p.rideLean || 0, 'YXZ')), this._s.setScalar(p.jitter));
    const at = (mesh, idx, x, y, z, rx = 0, ry = 0, sx = 1, sy = 1, sz = 1, rz = 0) => {
      this._t.compose(this._v2.set(x, y, z), this._q2.setFromEuler(this._e.set(rx, ry, rz)), this._s2.set(sx, sy, sz));
      this._m.multiplyMatrices(root, this._t); mesh.setMatrixAt(idx, this._m);
    };
    const hood = L.top === 'hoodie', fit = L.fit === 'baggy' ? 1.26 : L.fit === 'cargo' ? 1.1 : 1, shinF = L.fit === 'baggy' ? 1.16 : 1;
    if (hood) { im.torso.setMatrixAt(i, this._hide); at(im.hoodie, i, 0, hipY, 0, P.torsoX, 0, m.shoulder, 1, m.deep); }
    else { im.hoodie.setMatrixAt(i, this._hide); at(im.torso, i, 0, hipY, 0, P.torsoX, 0, m.shoulder, 1, m.deep); }
    const hy = hipY + m.head * Math.cos(P.torsoX), hz = m.head * Math.sin(P.torsoX);
    const look = headYaw ?? (p.mode === 'stand' && !p.engaged && !p.vendor ? Math.sin(p.sway * 0.4) * 0.25 : 0);
    const hsx = m.female ? 0.94 : 1, hsy = m.female ? 1.02 : 1.1, hsz = m.female ? 1.05 : 1;
    at(im.head, i, 0, hy, hz, P.torsoX + headPitch, look, hsx, hsy, hsz);
    if (L.hairStyle === 'short') { at(im.hair, i, 0, hy, hz, P.torsoX + headPitch, look); im.hairL.setMatrixAt(i, this._hide); }
    else { im.hair.setMatrixAt(i, this._hide); at(im.hairL, i, 0, hy, hz, P.torsoX + headPitch, look); }
    if (L.beard) at(im.beard, i, 0, hy, hz, P.torsoX + headPitch, look); else im.beard.setMatrixAt(i, this._hide);
    if (L.glasses) at(im.glasses, i, 0, hy, hz, P.torsoX + headPitch, look); else im.glasses.setMatrixAt(i, this._hide);
    if (hood) im.lanyard.setMatrixAt(i, this._hide); else at(im.lanyard, i, 0, hipY, 0, P.torsoX);
    if (L.bag === 'pack') at(im.bag, i, 0, hipY, 0, P.torsoX); else im.bag.setMatrixAt(i, this._hide);
    if (L.bag === 'side' || L.bag === 'purse') {
      const sc = L.bag === 'purse' ? 0.62 : 1;
      at(im.hipbag, i, -m.hipX - 0.14, hipY - 0.02, 0.04, 0, 0, sc, sc, sc);
    } else im.hipbag.setMatrixAt(i, this._hide);
    for (const k of [0, 1]) {
      const s = k ? 1 : -1;
      const arm = k ? P.armR : P.armL, elbow = k ? P.elbowR : P.elbowL;
      const thigh = k ? P.thighR : P.thighL, knee = k ? P.kneeR : P.kneeL, foot = k ? P.footR : P.footL;
      const e = hang(arm, m.arm), kn = hang(thigh, m.thigh), an = hang(thigh + knee, m.shin);
      const armZ = k ? armZR : armZL;
      at(im.sleeve, i * 2 + k, m.shoulderX * s, hipY + m.shoulderY, 0, arm, 0, 1, 1, 1, armZ * 0.7);
      at(im.fore, i * 2 + k, m.shoulderX * s, hipY + m.shoulderY + e.y, e.z, arm + elbow, 0, 1, 1, 1, armZ * 1.8);
      if (k === 1 && p.smoke) {
        const fe = hang(arm + elbow, m.fore ?? 0.27);
        const lx = m.shoulderX, ly = hipY + m.shoulderY + e.y + fe.y, lz = e.z + fe.z;
        const cf = Math.cos(p.facing), sf = Math.sin(p.facing);
        p.handR = { x: p.x + lx * cf + lz * sf, y: p.y + ly, z: p.z - lx * sf + lz * cf };
      }
      at(im.thigh, i * 2 + k, m.hipX * s, hipY, 0, thigh, 0, fit, 1, fit);
      at(im.shin, i * 2 + k, m.hipX * s, hipY + kn.y, kn.z, thigh + knee, 0, shinF, 1, shinF);
      at(im.foot, i * 2 + k, m.hipX * s, hipY + kn.y + an.y, kn.z + an.z, thigh + knee + foot);
    }
  }
}
