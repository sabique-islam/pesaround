// Studio page for tools/sheets.mjs. Renders character and model sheets to one canvas each.
// Nothing here is part of the game. It imports the player rig and the furniture geometries so the
// sheets stay on the same meshes the game draws.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { DEFAULT_LOOK, LOOKS, makeStudent, normalizeLook } from '../src/character.js';
import { preloadModels, modelsWithin, modelPiece } from '../src/models.js';

const BG = 0xe6e4de;
const NOTES = [];
const note = m => { NOTES.push(m); console.warn(m); };

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.setClearColor(BG, 1);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.08, 80);
const content = new THREE.Group();
scene.add(content);

const hemi = new THREE.HemisphereLight(0xf7f7f4, 0xb5b5b0, 0.78);
const sun = new THREE.DirectionalLight(0xffffff, 1.2);
sun.position.set(3.2, 6.4, 4.1);
scene.add(hemi, sun, new THREE.AmbientLight(0xffffff, 0.16));
const grid = new THREE.GridHelper(30, 30, 0x8e8e88, 0xc2c0b8);
grid.position.y = -0.012;
scene.add(grid);
const floor = new THREE.Mesh(new THREE.CircleGeometry(0.95, 40), new THREE.MeshBasicMaterial({ color: 0xd5d3cc }));
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.02;

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
pmrem.dispose();

const loader = new GLTFLoader();
let hero, npc, proc, charDist = 5;

const NPC_HIDE = new Set(['lanyard', 'idcard', 'cargo', 'bun', 'helmet']);
function present(student, mode) {
  if (mode !== 'npc' && mode !== 'boxnpc') return;
  student.root.traverse(o => { if (NPC_HIDE.has(o.name)) o.visible = false; });
}

function mount(...objs) {
  while (content.children.length) content.remove(content.children[0]);
  for (const o of objs) if (o) content.add(o);
}

function newCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function grab(w, h) {
  const c = newCanvas(w, h);
  c.getContext('2d').drawImage(renderer.domElement, 0, 0, w, h);
  return c;
}

function stamp(canvas, text) {
  if (!text) return canvas;
  const g = canvas.getContext('2d');
  g.fillStyle = 'rgba(22,22,22,0.78)';
  g.fillRect(0, canvas.height - 24, canvas.width, 24);
  g.fillStyle = '#f4f4f2';
  g.font = '12px ui-monospace, monospace';
  g.fillText(text, 8, canvas.height - 8);
  return canvas;
}

function renderGL(w, h, setup) {
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.up.set(0, 1, 0);
  setup();
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
  return grab(w, h);
}

function frameCharacter(yawDeg, dist) {
  const yaw = yawDeg * Math.PI / 180;
  const target = new THREE.Vector3(0, 0.94, 0);
  camera.fov = 30;
  camera.near = 0.08;
  camera.far = 40;
  camera.position.set(Math.sin(yaw) * dist, 0.94, Math.cos(yaw) * dist);
  camera.lookAt(target);
}

function frameBox(box, yawDeg, pitchDeg) {
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const radius = Math.max(0.04, 0.5 * Math.hypot(size.x, size.y, size.z));
  const fov = 32 * Math.PI / 180;
  const dist = (radius / Math.sin(fov / 2)) * 1.12;
  const yaw = yawDeg * Math.PI / 180;
  const pitch = pitchDeg * Math.PI / 180;
  camera.fov = 32;
  camera.near = Math.max(0.04, dist - radius * 3);
  camera.far = dist + radius * 8 + 20;
  camera.position.set(
    center.x + Math.sin(yaw) * Math.cos(pitch) * dist,
    center.y + Math.sin(pitch) * dist,
    center.z + Math.cos(yaw) * Math.cos(pitch) * dist,
  );
  camera.lookAt(center);
}

function charShot(student, yaw, w, h) {
  student.root.visible = true;
  student.root.position.set(0, 0, 0);
  student.root.rotation.set(0, 0, 0);
  // Ride poses drop the hips onto a seat that is not in the shot. Put the lowest point on the ground.
  student.root.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(student.root);
  if (box.min.y < 0) student.root.position.y = -box.min.y;
  grid.visible = false;
  return renderGL(w, h, () => {
    mount(student.root, floor);
    frameCharacter(yaw, charDist);
  });
}

function stand(student, look) {
  student.apply(normalizeLook(look));
  student.pose(0, 0, false, 0, null);
}

function figure(look, yaws, mode, w, h) {
  const student = mode === 'npc' ? npc : mode === 'box' || mode === 'boxnpc' ? proc : hero;
  stand(student, look);
  present(student, mode);
  return yaws.map(yaw => charShot(student, yaw, w, h));
}

function measure(obj) {
  obj.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  return { box, size, label: `${size.x.toFixed(2)} × ${size.y.toFixed(2)} × ${size.z.toFixed(2)} m` };
}

function modelViews(group, angles, view) {
  group.position.set(0, 0, 0);
  group.rotation.set(0, 0, 0);
  grid.visible = true;
  mount(group);
  const { box, size } = measure(group);
  const maxDim = Math.max(size.x, size.y, size.z);
  const withStudent = maxDim >= 0.9 && maxDim < 14;
  if (withStudent) {
    stand(hero, DEFAULT_LOOK);
    hero.root.visible = true;
    hero.root.rotation.set(0, 0.55, 0);
    hero.root.position.set(box.min.x - 0.75, 0, (box.min.z + box.max.z) / 2);
    mount(group, hero.root);
  }
  const framed = new THREE.Box3().setFromObject(content);
  return angles.map(a => renderGL(view, view, () => frameBox(framed, a.yaw, a.pitch)));
}

function blank(w, h, text) {
  const c = newCanvas(w, h);
  const g = c.getContext('2d');
  g.fillStyle = '#eadfdb';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#6d2a2a';
  g.font = '13px ui-monospace, monospace';
  wrap(g, text, 10, 24, w - 20, 16);
  return c;
}

function wrap(g, text, x, y, maxW, lineH) {
  const words = String(text).split(/\s+/);
  let line = '', yy = y;
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (g.measureText(t).width > maxW && line) { g.fillText(line, x, yy); yy += lineH; line = w; }
    else line = t;
  }
  if (line) g.fillText(line, x, yy);
  return yy;
}

function drawSheet({ title, subtitle, footer, sections }) {
  const pad = 22;
  let width = 720;
  const blocks = [];
  let y = 108;
  for (const sec of sections) {
    const cols = Math.max(1, sec.cols);
    const rows = Math.max(1, Math.ceil(sec.items.length / cols));
    const titleH = sec.title ? 30 : 0;
    width = Math.max(width, pad * 2 + cols * sec.cellW);
    blocks.push({ sec, y, cols, titleH });
    y += titleH + rows * sec.cellH + 16;
  }
  if (footer) y += 40;
  const canvas = newCanvas(width, y + 8);
  const g = canvas.getContext('2d');
  g.fillStyle = '#e6e4de';
  g.fillRect(0, 0, width, canvas.height);
  g.fillStyle = '#1a1a1a';
  g.font = '600 26px ui-monospace, monospace';
  g.fillText(title, pad, 38);
  g.font = '14px ui-monospace, monospace';
  g.fillStyle = '#333';
  wrap(g, subtitle, pad, 64, width - pad * 2, 18);
  for (const b of blocks) {
    const { sec } = b;
    if (sec.title) {
      g.fillStyle = '#1a1a1a';
      g.font = '600 15px ui-monospace, monospace';
      g.fillText(sec.title, pad, b.y + 16);
    }
    sec.items.forEach((item, i) => {
      const col = i % b.cols;
      const row = Math.floor(i / b.cols);
      const x = pad + col * sec.cellW;
      const iy = b.y + b.titleH + row * sec.cellH;
      const views = item.views;
      const gap = 6;
      let vx = x + 4;
      for (const v of views) {
        g.drawImage(v, vx, iy + 4, sec.viewW, sec.viewH);
        g.strokeStyle = '#cfcbc2';
        g.strokeRect(vx + 0.5, iy + 4.5, sec.viewW - 1, sec.viewH - 1);
        vx += sec.viewW + gap;
      }
      g.fillStyle = '#222';
      g.font = '12px ui-monospace, monospace';
      const ly = wrap(g, item.label, x + 6, iy + sec.viewH + 20, sec.cellW - 12, 14);
      if (item.dims) { g.fillStyle = '#555'; wrap(g, item.dims, x + 6, ly + 14, sec.cellW - 12, 14); }
    });
  }
  if (footer) {
    g.fillStyle = '#555';
    g.font = '12px ui-monospace, monospace';
    wrap(g, footer, pad, canvas.height - 16, width - pad * 2, 14);
  }
  return canvas;
}

const TURN = [0, 38, 90, 180];
const TURN_NAME = ['front', '3/4', 'side', 'back'];
const PAIR = [0, 38];

function viewsOf(look, yaws, mode, w, h) {
  try { return figure(look, yaws, mode, w, h); }
  catch (e) { note(e.message); return yaws.map(() => blank(w, h, e.message)); }
}

function poseShot(label, fn, w, h) {
  try {
    stand(hero, DEFAULT_LOOK);
    fn(hero);
    return { label, views: [charShot(hero, 32, w, h)] };
  } catch (e) {
    note(`${label}: ${e.message}`);
    return { label, views: [blank(w, h, e.message)] };
  }
}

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

/** First `n` walking students. Matches src/npc.js: seed 1234, one rnd for the node, one for speed, then rollLook. */
function walkerLooks(n) {
  let seed = 1234;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const out = [];
  for (let i = 0; i < n; i++) {
    rnd(); rnd();
    out.push(rollLook(rnd));
    rnd(); rnd(); rnd(); rnd(); rnd();
  }
  return out;
}

function both(label, patch) {
  return [
    { label: `${label} · male`, look: { ...DEFAULT_LOOK, ...patch, gender: 'male' } },
    { label: `${label} · female`, look: { ...DEFAULT_LOOK, ...patch, gender: 'female', beard: false } },
  ];
}

function sheetPlayer() {
  const W = 280, H = 424;
  const male = { label: 'Male · default look', views: viewsOf(DEFAULT_LOOK, TURN, 'player', W, H).map((c, i) => stamp(c, TURN_NAME[i])) };
  const female = { label: 'Female · tied hair', views: viewsOf({ ...DEFAULT_LOOK, gender: 'female', hairStyle: 'tied' }, TURN, 'player', W, H).map((c, i) => stamp(c, TURN_NAME[i])) };
  const pw = 230, ph = 348;
  const poses = [
    ['Stand', s => s.pose(0, 0, false, 0, null)],
    ['Walk', s => s.pose(1.05, 0.65, false, 0, null)],
    ['Run', s => s.pose(1.15, 1, false, 0, null)],
    ['Jump', s => s.pose(0, 0, true, 0, null)],
    ['Crouch', s => s.pose(0, 0, false, 0, null, 1, 0)],
    ['Wave', s => s.pose(0, 0, false, 0.4, null, 0, 1)],
    ['Sit', s => s.pose(0, 0, false, 0, 'sit')],
    ['Cycle', s => s.pose(0.7, 0.45, false, 0, 'cycle')],
    ['Scooter · helmet', s => s.pose(0, 0, false, 0, 'scooter')],
    ['Classic · helmet', s => s.pose(0, 0, false, 0, 'classic')],
    ['Duke · helmet', s => s.pose(0, 0, false, 0, 'bike')],
    ['Sport · helmet', s => s.pose(0, 0, false, 0, 'sport')],
  ].map(([label, fn]) => poseShot(label, fn, pw, ph));
  const bw = 240, bh = 360;
  const boxes = [
    { label: 'Procedural player (no people.glb)', views: viewsOf(DEFAULT_LOOK, [0, 90], 'box', bw, bh) },
    { label: 'Procedural crowd stand-in', views: viewsOf({ ...DEFAULT_LOOK, gender: 'female', hairStyle: 'long', bag: 'side' }, [0, 90], 'boxnpc', bw, bh) },
  ];
  return drawSheet({
    title: 'Player',
    subtitle: 'The student you walk as (src/character.js). Front, three-quarter, side and back share one camera distance. Ride poses are the joint poses only — the bike is not in the shot. A helmet replaces the hair on Duke, sport, classic and scooter.',
    footer: 'Procedural boxes are the fallback makeStudent builds before people.glb loads. The far crowd uses the same idea (src/npc.js PARTS) without the lanyard, ID card, bun or cargo pockets.',
    sections: [
      { title: 'Turnaround · male, default (blue shirt, straight pants, backpack, short hair)', items: [male], cols: 1, cellW: W * 4 + 28, cellH: H + 36, viewW: W, viewH: H },
      { title: 'Turnaround · female, tied hair, otherwise the default', items: [female], cols: 1, cellW: W * 4 + 28, cellH: H + 36, viewW: W, viewH: H },
      { title: 'Poses · default male, three-quarter', items: poses, cols: 6, cellW: pw + 12, cellH: ph + 40, viewW: pw, viewH: ph },
      { title: 'Without the Blender body', items: boxes, cols: 2, cellW: bw * 2 + 16, cellH: bh + 44, viewW: bw, viewH: bh },
    ],
  });
}

function sheetVariants() {
  const W = 168, H = 254;
  const cellW = W * 2 + 16;
  const cellH = H + 48;
  const pack = (items) => items.map(it => ({ label: it.label, views: viewsOf(it.look, PAIR, 'player', W, H) }));
  const builds = ['slim', 'average', 'broad', 'heavy'].flatMap(b => both(b, { body: b }));
  const tops = ['shirt', 'hoodie'].flatMap(t => both(t, { top: t }));
  const fits = ['straight', 'cargo', 'baggy'].flatMap(f => both(f, { fit: f }));
  const bags = ['pack', 'side', 'purse', 'none'].flatMap(b => both(b === 'none' ? 'no bag' : b, { bag: b }));
  const hairs = ['short', 'long', 'tied'].flatMap(h => both(h, { hairStyle: h }));
  const beard = [
    { label: 'Beard off · male', look: { ...DEFAULT_LOOK, beard: false } },
    { label: 'Beard on · male', look: { ...DEFAULT_LOOK, beard: true } },
  ];
  const glasses = both('glasses', { glasses: true }).map((it, i) => ({ ...it, label: i ? 'Glasses · female' : 'Glasses · male' }));
  const cw = 132, ch = 200;
  const colors = [];
  for (let i = 0; i < LOOKS.skin.length; i++) colors.push({ label: `Skin ${i} ${LOOKS.skin[i]}`, look: { ...DEFAULT_LOOK, skin: i } });
  for (let i = 0; i < LOOKS.hair.length; i++) colors.push({ label: `Hair ${i} ${LOOKS.hair[i]}`, look: { ...DEFAULT_LOOK, hair: i, hairStyle: 'long' } });
  for (let i = 0; i < LOOKS.shirt.length; i++) colors.push({ label: `Clothes ${i} ${LOOKS.shirt[i]}`, look: { ...DEFAULT_LOOK, shirt: i } });
  for (let i = 0; i < LOOKS.pants.length; i++) colors.push({ label: `Pants ${i} ${LOOKS.pants[i]}`, look: { ...DEFAULT_LOOK, pants: i } });
  return drawSheet({
    title: 'Appearance options',
    subtitle: 'Every option in the title-screen look panel, on the player rig. Each cell is front and three-quarter. Gender changes height, shoulders and hips. Beard is ignored on a female student. Side and purse are the box in character.js; the crowd wears people.glb hipbag instead.',
    footer: 'Colours are the swatches in LOOKS (src/character.js). One channel changes per figure; the rest stay on the default.',
    sections: [
      { title: 'Build', items: pack(builds), cols: 4, cellW, cellH, viewW: W, viewH: H },
      { title: 'Top', items: pack(tops), cols: 4, cellW, cellH, viewW: W, viewH: H },
      { title: 'Pants', items: pack(fits), cols: 4, cellW, cellH, viewW: W, viewH: H },
      { title: 'Bag', items: pack(bags), cols: 4, cellW, cellH, viewW: W, viewH: H },
      { title: 'Hair', items: pack(hairs), cols: 4, cellW, cellH, viewW: W, viewH: H },
      { title: 'Beard and glasses', items: pack([...beard, ...glasses]), cols: 4, cellW, cellH, viewW: W, viewH: H },
      { title: 'Colours · front only', items: colors.map(it => ({ label: it.label, views: viewsOf(it.look, [0], 'player', cw, ch) })), cols: 8, cellW: cw + 10, cellH: ch + 40, viewW: cw, viewH: ch },
    ],
  });
}

function sheetNpc() {
  const W = 250, H = 378;
  const male = { label: 'Crowd male · default colours', views: viewsOf(DEFAULT_LOOK, TURN, 'npc', W, H).map((c, i) => stamp(c, TURN_NAME[i])) };
  const female = { label: 'Crowd female · long hair', views: viewsOf({ ...DEFAULT_LOOK, gender: 'female', hairStyle: 'long', beard: false }, TURN, 'npc', W, H).map((c, i) => stamp(c, TURN_NAME[i])) };
  const dw = 168, dh = 254, cellW = dw * 2 + 16, cellH = dh + 48;
  const diffs = [
    { label: 'Side bag · hipbag', look: { ...DEFAULT_LOOK, bag: 'side' } },
    { label: 'Purse · smaller hipbag', look: { ...DEFAULT_LOOK, gender: 'female', bag: 'purse' } },
    { label: 'Tied hair · no bun', look: { ...DEFAULT_LOOK, gender: 'female', hairStyle: 'tied' } },
    { label: 'Beard and glasses', look: { ...DEFAULT_LOOK, beard: true, glasses: true } },
  ].map(it => ({ label: it.label, views: viewsOf(it.look, PAIR, 'npc', dw, dh) }));
  const pw = 200, ph = 300;
  const poses = [
    poseOn(npc, 'Walk', s => { stand(s, DEFAULT_LOOK); present(s, 'npc'); s.pose(1.05, 0.65, false, 0, null); present(s, 'npc'); }, pw, ph),
    poseOn(npc, 'Sit', s => { stand(s, { ...DEFAULT_LOOK, gender: 'female', hairStyle: 'tied' }); present(s, 'npc'); s.pose(0, 0, false, 0, 'sit'); present(s, 'npc'); }, pw, ph),
  ];
  const rw = 150, rh = 226;
  const rolls = walkerLooks(12).map((L, i) => ({
    label: `Walker ${i + 1}`,
    dims: `${L.gender === 'female' ? 'F' : 'M'} ${L.body} ${L.top} ${L.fit} ${L.bag} ${L.hairStyle}${L.beard ? ' beard' : ''}${L.glasses ? ' glasses' : ''}`,
    views: viewsOf(L, [0], 'npc', rw, rh),
  }));
  return drawSheet({
    title: 'Crowd',
    subtitle: 'Near students use the same Blender parts as the player (people.glb) but not the lanyard, ID card, cargo pockets or bun. Tied hair is the long mesh only. Side bag and purse are hipbag. Walkers 1–12 are the first twelve spawn looks (src/npc.js, seed 1234).',
    footer: 'Far students, past about 45 m, swap to the box parts in src/npc.js. Those boxes are on the player sheet.',
    sections: [
      { title: 'Turnaround · crowd rig, male', items: [male], cols: 1, cellW: W * 4 + 28, cellH: H + 36, viewW: W, viewH: H },
      { title: 'Turnaround · crowd rig, female, long hair', items: [female], cols: 1, cellW: W * 4 + 28, cellH: H + 36, viewW: W, viewH: H },
      { title: 'Where the crowd differs from the player', items: diffs, cols: 4, cellW, cellH, viewW: dw, viewH: dh },
      { title: 'Shared gait', items: poses, cols: 2, cellW: pw + 12, cellH: ph + 40, viewW: pw, viewH: ph },
      { title: 'First twelve walkers', items: rolls, cols: 6, cellW: rw + 12, cellH: rh + 78, viewW: rw, viewH: rh },
    ],
  });
}

function poseOn(student, label, fn, w, h) {
  try {
    fn(student);
    return { label, views: [charShot(student, 32, w, h)] };
  } catch (e) {
    note(`${label}: ${e.message}`);
    return { label, views: [blank(w, h, e.message)] };
  }
}

function cloneMat(m) {
  return Array.isArray(m) ? m.map(x => x.clone()) : m.clone();
}

function splitTops(root) {
  root.updateMatrixWorld(true);
  const groups = new Map();
  root.traverse(o => {
    if (!o.isMesh) return;
    let top = o;
    while (top.parent && top.parent !== root) top = top.parent;
    if (!groups.has(top.name)) groups.set(top.name, new THREE.Group());
    const mesh = new THREE.Mesh(o.geometry.clone().applyMatrix4(o.matrixWorld), cloneMat(o.material));
    mesh.name = o.name;
    for (const m of [].concat(mesh.material)) if (m) m.side = THREE.DoubleSide;
    groups.get(top.name).add(mesh);
  });
  return groups;
}

async function loadFile(name) {
  try {
    const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}models/${name}.glb`);
    const groups = splitTops(gltf.scene);
    console.log(`${name}.glb`, [...groups.keys()].join(', '));
    return groups;
  } catch (e) {
    note(`${name}.glb: ${e.message}`);
    return null;
  }
}

function dye(root, hex, names) {
  if (!hex) return;
  root.traverse(o => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      if (m && names.includes(m.name)) m.color.set(hex);
    }
  });
}

function take(kit, names) {
  const g = new THREE.Group();
  const missing = [];
  for (const n of names) {
    const part = kit?.get(n);
    if (!part) missing.push(n);
    else g.add(part);
  }
  if (missing.length) note(`missing ${missing.join(', ')}`);
  return g;
}

function modelItems(entries, angles, view) {
  return entries.map(e => {
    if (!e.group || !e.group.children.length) {
      return { label: e.label, dims: e.file || '', views: angles.map(() => blank(view, view, e.missing || 'missing mesh')) };
    }
    try {
      const dims = measure(e.group).label;
      return { label: e.label, dims, views: modelViews(e.group, angles, view) };
    } catch (err) {
      note(`${e.label}: ${err.message}`);
      return { label: e.label, views: angles.map(() => blank(view, view, err.message)) };
    }
  });
}

function sheetModels(kind, kits) {
  const V = 340;
  const angles = {
    vehicles: [{ yaw: 38, pitch: 16 }, { yaw: 92, pitch: 10 }],
    town: [{ yaw: 42, pitch: 20 }, { yaw: 128, pitch: 16 }],
    ground: [{ yaw: 36, pitch: 28 }, { yaw: 12, pitch: 58 }],
    props: [{ yaw: 36, pitch: 14 }, { yaw: 96, pitch: 10 }],
    people: [{ yaw: 28, pitch: 12 }, { yaw: 90, pitch: 8 }],
    furniture: [{ yaw: 40, pitch: 18 }, { yaw: 118, pitch: 16 }],
  }[kind];
  let title = '', subtitle = '', entries = [];
  if (kind === 'vehicles') {
    title = 'Vehicles';
    subtitle = 'Blender bodies in public/models. Paint is white in the file and tinted here with the first colour the game uses. A student stands in when the asset is person-sized; the grid is 1 m. Two angles: three-quarter and side.';
    const spec = [
      ['hatch', 'Hatchback', '#e7e7e4'],
      ['sedan', 'Sedan', '#1d2a44'],
      ['suv', 'SUV', '#1f3a5c'],
      ['duke', 'KTM Duke 250', '#f26b1d'],
      ['guerrilla', 'Royal Enfield Guerrilla 450', '#2f6db5'],
      ['scooter', 'Scooter', '#c9ccd0'],
      ['cycle', 'Bicycle', '#1d1d1f'],
    ];
    entries = spec.map(([file, label, tint]) => {
      const kit = kits[file];
      const group = kit ? take(kit, [...kit.keys()]) : new THREE.Group();
      dye(group, tint, ['paint']);
      return { label: `${label} · ${file}.glb`, group, file };
    });
  } else if (kind === 'town') {
    title = 'Town kit';
    subtitle = 'public/models/town.glb, the pieces dressed onto the streets around campus. White paint and tint materials are shown in terracotta #c27b5a. The sheet roof is a 1 m unit; the game scales it to each shed. Grid is 1 m.';
    const groups = [
      ['Chajja', ['chajja']],
      ['Balcony', ['balconySlab', 'balconyTint', 'balconyTrim']],
      ['Stair room', ['stairPaint', 'stairSlab', 'stairDoor']],
      ['Water tank', ['tankTint', 'tankBase']],
      ['Solar heater', ['heaterTubes', 'heaterDrum', 'heaterFrame']],
      ['TV dish', ['dish']],
      ['AC unit', ['acBody', 'acFan']],
      ['Sheet roof (unit)', ['roofSheet', 'roofUnder', 'roofRidge']],
    ];
    const kit = kits.town;
    entries = groups.map(([label, names]) => {
      const group = take(kit, names);
      dye(group, '#c27b5a', ['paint', 'tint']);
      return { label, group, file: names.join(', ') };
    });
  } else if (kind === 'ground') {
    title = 'Ground cover and street parts';
    subtitle = 'ground.glb and street.glb. Clumps are the instances the game scatters, not a whole lawn. The speed hump is one metre wide in the file and is scaled to the road. Grid is 1 m.';
    const groundNames = ['grassDry', 'grassGreen', 'shrub', 'rockRed', 'rockGrey', 'reeds'];
    const groundLabels = { grassDry: 'Dry grass', grassGreen: 'Green grass', shrub: 'Lantana shrub', rockRed: 'Laterite rock', rockGrey: 'Granite rock', reeds: 'Reeds' };
    entries = groundNames.map(n => ({ label: `${groundLabels[n]} · ground.glb`, group: take(kits.ground, [n]), file: n }));
    entries.push(
      { label: 'Manhole · street.glb', group: take(kits.street, ['manholeFrame', 'manholeLid']), file: 'manhole' },
      { label: 'Speed hump, yellow', group: take(kits.street, ['humpYellow']), file: 'humpYellow' },
      { label: 'Speed hump, black', group: take(kits.street, ['humpBlack']), file: 'humpBlack' },
    );
  } else if (kind === 'props') {
    title = 'Props';
    subtitle = 'Bench, twin waste bins and the street lamp (public/models). The lamp head sits about 8 m up. Grid is 1 m and a student stands in for scale.';
    entries = [
      { label: 'Bench · bench.glb', group: take(kits.bench, [...(kits.bench?.keys() ?? [])]) },
      { label: 'Waste bins · bins.glb', group: take(kits.bins, [...(kits.bins?.keys() ?? [])]) },
      { label: 'Street lamp · lamp.glb', group: take(kits.lamp, [...(kits.lamp?.keys() ?? [])]) },
    ];
  } else if (kind === 'people') {
    title = 'Body parts';
    subtitle = 'people.glb, the pieces the player and the near crowd are built from. Dye and skin materials are coloured as the default student. Beard, glasses and the bun are not in the file: beard and glasses are boxes, and the bun is player-only.';
    const dyeOf = {
      torso: '#1f4e9c', hoodie: '#1c487f', sleeve: '#1f4e9c', thigh: '#2f3e5c', shin: '#2f3e5c',
      foot: '#2a2624', fore: '#d9a47a', hair: '#1a1412', hairL: '#1a1412', bag: '#3b3f46', hipbag: '#6a4a32', head: '#d9a47a',
    };
    const names = ['head', 'hair', 'hairL', 'torso', 'hoodie', 'sleeve', 'fore', 'thigh', 'shin', 'foot', 'bag', 'hipbag'];
    entries = names.map(n => {
      const group = take(kits.people, [n]);
      dye(group, dyeOf[n], ['dye', 'skin']);
      return { label: n, group, file: 'people.glb' };
    });
    const beard = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.06), new THREE.MeshLambertMaterial({ color: '#1a1412' }));
    const glasses = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.028, 0.02), new THREE.MeshLambertMaterial({ color: '#1a1c1e' }));
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshLambertMaterial({ color: '#1a1412' }));
    entries.push(
      { label: 'Beard (box, not in the glb)', group: new THREE.Group().add(beard) },
      { label: 'Glasses (box, not in the glb)', group: new THREE.Group().add(glasses) },
      { label: 'Bun (player only)', group: new THREE.Group().add(bun) },
    );
  }
  const items = modelItems(entries, angles, V);
  const cols = kind === 'vehicles' ? 2 : kind === 'people' ? 4 : 3;
  return drawSheet({
    title, subtitle,
    footer: kind === 'vehicles'
      ? 'Sizes are the axis-aligned bounds of the file, in metres. Vehicles face +Z, the same way they face in the game.'
      : 'Sizes are the axis-aligned bounds of the file, in metres. The grid is 1 m.',
    sections: [{ title: '', items, cols, cellW: V * 2 + 20, cellH: V + 58, viewW: V, viewH: V }],
  });
}

const FURN_LABELS = {
  bench: 'Lecture bench', curtain: 'Curtain', backwall: 'Portrait and clock', ac: 'Cassette AC', tv: 'Classroom TV',
  board: 'Blackboard', tdesk: 'Staff desk', labdesk: 'Lab bench', desk: 'Desk', almirah: 'Almirah', sofa: 'Sofa',
  plant: 'Plant', shelf: 'Library shelf', rtable: 'Reading table', counter: 'Counter', stall: 'Food stall',
  table: 'Canteen table', seat: 'Auditorium seat', screen: 'Auditorium screen', notice: 'Notice board',
  cooler: 'Water cooler', bin: 'Bin', tt: 'Table tennis', carrom: 'Carrom', net: 'Badminton net',
  treadmill: 'Treadmill', weights: 'Weight rack', bench2: 'Gym bench', bed: 'Hostel bed', fan: 'Ceiling fan',
};

async function sheetFurniture() {
  const V = 300;
  let entries = [];
  try {
    const mod = await import('../src/world/interiors.js');
    const furn = mod.FURN;
    entries = Object.keys(furn).map(k => {
      const group = new THREE.Group();
      group.add(new THREE.Mesh(furn[k](), new THREE.MeshLambertMaterial({ vertexColors: true })));
      return { label: `${FURN_LABELS[k] || k} · ${k}`, group };
    });
    const fan = new THREE.Group();
    fan.add(new THREE.Mesh(mod.fanGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true })));
    entries.push({ label: 'Ceiling fan · fan', group: fan });
  } catch (e) {
    note(`furniture: ${e.message}`);
    entries = [{ label: 'Furniture', group: new THREE.Group(), missing: e.message }];
  }
  const angles = [{ yaw: 40, pitch: 18 }, { yaw: 118, pitch: 16 }];
  const items = modelItems(entries, angles, V);
  return drawSheet({
    title: 'Furniture',
    subtitle: 'Interior pieces built in src/world/interiors.js (there is no furniture glb). Same geometries the rooms instance. Grid is 1 m. A student stands beside anything person-sized.',
    footer: 'Lecture bench, lab bench, library shelf, food stall, auditorium seat and screen, hostel bed, gym kit.',
    sections: [{ title: '', items, cols: 3, cellW: V * 2 + 20, cellH: V + 58, viewW: V, viewH: V }],
  });
}

const SHEETS = {
  player: sheetPlayer,
  variants: sheetVariants,
  npc: sheetNpc,
  vehicles: () => sheetModels('vehicles', KITS),
  town: () => sheetModels('town', KITS),
  ground: () => sheetModels('ground', KITS),
  props: () => sheetModels('props', KITS),
  people: () => sheetModels('people', KITS),
  furniture: sheetFurniture,
};

const KITS = {};

async function init() {
  proc = makeStudent(DEFAULT_LOOK);
  await modelsWithin(preloadModels(['people']), 20000);
  if (!modelPiece('people', 'torso')) note('people.glb did not load; characters are the procedural boxes');
  hero = makeStudent(DEFAULT_LOOK);
  npc = makeStudent(DEFAULT_LOOK);
  const hip = modelPiece('people', 'hipbag');
  const side = npc.root.getObjectByName('sidebag');
  if (side && hip) side.geometry = hip;
  else note('hipbag missing; crowd side bag stays the player box');
  stand(hero, DEFAULT_LOOK);
  hero.root.position.set(0, 0, 0);
  mount(hero.root);
  const box = new THREE.Box3().setFromObject(hero.root);
  const h = Math.max(1.7, box.max.y - Math.min(0, box.min.y));
  charDist = (h / 1.32) / Math.tan(15 * Math.PI / 180);
  const files = ['hatch', 'sedan', 'suv', 'duke', 'guerrilla', 'scooter', 'cycle', 'town', 'ground', 'street', 'bench', 'bins', 'lamp', 'people'];
  await Promise.all(files.map(async n => { KITS[n] = await loadFile(n); }));
  window.__sheet = {
    notes: () => NOTES.slice(),
    async render(name) {
      const fn = SHEETS[name];
      if (!fn) throw new Error(`unknown sheet ${name}`);
      console.log('render', name);
      const canvas = await fn();
      console.log('rendered', name, canvas.width, canvas.height);
      return canvas.toDataURL('image/png');
    },
  };
  window.__sheetReady = true;
}

init().catch(e => { window.__sheetError = e?.stack || String(e); console.error(e); });
