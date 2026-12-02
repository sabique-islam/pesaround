import * as THREE from 'three';
import { makeHeight, terrainGeometry, outerGround } from './world/terrain.js';
import { paintGround, noiseTexture } from './world/ground.js';
import { buildBuildings, buildCanopies, buildSails, facadeMaterial } from './world/buildings.js';
import { buildInteriors } from './world/interiors.js';
import { buildProps } from './world/props.js';
import { buildDecks } from './world/decks.js';
import { buildTrees } from './world/trees.js';
import { Spatial } from './world/spatial.js';
import { createSky } from './sky.js';
import { Player, DEFAULT_LOOK } from './player.js';
import { Garage, MODELS } from './vehicles.js';
import { Crowd } from './npc.js';
import { Lifts } from './lift.js';
import { Ragdoll } from './physics/ragdoll.js';
import { Spectator } from './spectator.js';
import { createUI } from './ui.js';
import { createSound } from './audio.js';
import { PAL } from './palette.js';
import { readMachine } from './machine.js';
import { loadPack } from './pack.js';

const host = location.hostname;

const params = new URLSearchParams(location.search);
const store = {
  get(k, d) { try { const v = localStorage.getItem('pesec:' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('pesec:' + k, JSON.stringify(v)); } catch {} },
};
const SETTINGS_V = 2;
const settings = Object.assign({ quality: 'auto', hour: 9.25, clock: 'real', sens: 1, invertY: false, minimap: true, npcs: true, sound: true, vol: 0.75 }, store.get('settings', {}));
// v1 saved a fixed clock by default; the clock now follows the player's local time unless they choose otherwise.
if ((settings.v ?? 1) < SETTINGS_V) { settings.clock = 'real'; settings.v = SETTINGS_V; }
if (params.has('q')) settings.quality = params.get('q');
if (params.has('t')) { settings.hour = parseFloat(params.get('t')); settings.clock = 'fixed'; }
/** The user's local time of day in hours (real-time clock). */
const localHour = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; };

// ---------- renderer ----------
const canvas = document.getElementById('gl');
// Logarithmic depth: no z-fighting anywhere from 10 cm to 5 km (roof parapets, floor tiles, far terraces).
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('shot'), logarithmicDepthBuffer: true });
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 5000);
const QUALITY = {
  low: { dpr: 1, shadow: 0, shadowSize: 1024, range: 60 },
  medium: { dpr: 1.5, shadow: 1, shadowSize: 2048, range: 90 },
  high: { dpr: 2, shadow: 1, shadowSize: 4096, range: 130 },
};
let autoDpr = 1.5, autoTier = 'medium', sky = null;
const machine = readMachine();
// Auto starts from the machine. A saved Low / Med / High still wins, and a weak machine never gets the big texture.
if (settings.quality === 'auto') {
  if (machine.frail) { autoDpr = 1; autoTier = 'low'; }
  else if (machine.weak) { autoDpr = 1.2; autoTier = 'medium'; }
  else autoDpr = Math.min(2, Math.max(1.5, machine.dpr));
}
function applyQuality() {
  const q = QUALITY[settings.quality] ?? QUALITY.medium;
  const dpr = settings.quality === 'auto' ? Math.min(devicePixelRatio, autoDpr) : Math.min(devicePixelRatio, q.dpr);
  renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  if (!sky) return;
  // Auto keeps the medium shadow until the frame rate has already forced the resolution down, then turns it off.
  // The gap between 1.15 and 1.35 keeps the map from being rebuilt on every small step.
  if (settings.quality === 'auto') {
    if (autoDpr < 1.15) autoTier = 'low';
    else if (autoDpr > 1.35) autoTier = 'medium';
  }
  const sq = settings.quality === 'auto' ? QUALITY[autoTier] : q;
  sky.sun.castShadow = !!sq.shadow;
  if (sky.sun.shadow.mapSize.x !== sq.shadowSize) { sky.sun.shadow.mapSize.set(sq.shadowSize, sq.shadowSize); sky.sun.shadow.map?.dispose(); sky.sun.shadow.map = null; }
  const c = sky.sun.shadow.camera; c.left = -sq.range; c.right = sq.range; c.top = sq.range; c.bottom = -sq.range; c.near = 50; c.far = 900; c.updateProjectionMatrix();
}
addEventListener('resize', applyQuality);

// ---------- load ----------
function fetchWorld() {
  const fresh = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]' || params.has('step') || params.has('shot');
  return loadPack(`${import.meta.env.BASE_URL}data/world.json`, { fresh });
}
const tick = () => new Promise(r => requestAnimationFrame(() => r()));

async function boot() {
  const world = await fetchWorld();
  await tick();
  const heightAt = makeHeight(world.terrain);
  const noise = noiseTexture();

  // Ground: 4096 px is ~0.33 m per pixel. The machine caps it, and an explicit Low stays at 1024.
  const asked = settings.quality === 'low' ? 1024 : settings.quality === 'medium' ? 2048 : settings.quality === 'high' ? 4096 : machine.ground;
  const groundTex = new THREE.CanvasTexture(paintGround(world, Math.min(asked, machine.ground)));
  groundTex.colorSpace = THREE.SRGBColorSpace; groundTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const groundMat = new THREE.MeshLambertMaterial({ map: groundTex });
  groundMat.onBeforeCompile = sh => {
    sh.uniforms.uNoise = { value: noise };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vWXZ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWXZ = (modelMatrix * vec4(position, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vWXZ; uniform sampler2D uNoise;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float n1 = texture2D(uNoise, vWXZ * 0.031).r, n2 = texture2D(uNoise, vWXZ * 0.23).g, n3 = texture2D(uNoise, vWXZ * 1.7).b;
        diffuseColor.rgb *= 0.86 + 0.14 * n1 + 0.10 * (n2 - 0.5) + 0.08 * (n3 - 0.5);`);
  };
  const ground = new THREE.Mesh(terrainGeometry(world.terrain, world.bounds), groundMat);
  ground.receiveShadow = true; ground.name = 'ground'; scene.add(ground);
  const outer = new THREE.Mesh(outerGround(world.bounds, Math.min(...world.terrain.h)), new THREE.MeshLambertMaterial({ color: PAL.groundBase }));
  scene.add(outer);
  await tick();

  // Every builder registers the exact prisms it draws into `phys`; the collision world is built from that list.
  // Buildings, interiors and trees are chunked and only the chunks near the player are built before play.
  const phys = [];
  const facade = facadeMaterial(noise);
  const buildings = buildBuildings(world, facade, phys); scene.add(buildings);
  const facadeIn = facadeMaterial(noise, 0.5);
  const interiors = buildInteriors(world, facadeIn, phys); scene.add(interiors);
  scene.add(buildCanopies(world, new THREE.MeshLambertMaterial({ vertexColors: true }), phys));
  scene.add(buildSails(world));
  // Signboards are drawn into canvases: make sure the mono font is ready first (or give up after 3 s).
  await Promise.race([document.fonts?.load("800 40px 'JetBrains Mono'"), new Promise(r => setTimeout(r, 3000))]).catch(() => {});
  const props = buildProps(world, facade, heightAt, phys); scene.add(props);
  scene.add(buildDecks(world, heightAt, phys));
  await tick();
  const trees = buildTrees(world, heightAt, phys); scene.add(trees);
  const scripted = params.has('step') || params.has('shot');
  // The boot check and screenshots need the whole campus. A player gets the disk around spawn
  // (it covers the title flyby); everything past that appears as the camera gets close.
  const bootRadius = scripted ? 1e9 : 420;
  const [sx, sz] = [world.spawn.x, world.spawn.z];
  for (;;) {
    const n = buildings.userData.loadAround(sx, sz, bootRadius, 1)
      + interiors.userData.loadAround(sx, sz, bootRadius, 1)
      + trees.userData.loadAround(sx, sz, bootRadius, scripted ? 4 : 1);
    if (!n) break;
    await tick();
  }
  const spatial = new Spatial(world, heightAt, phys);
  buildings.userData.use(spatial); interiors.userData.use(spatial); trees.userData.use(spatial);
  const lifts = new Lifts(scene, spatial, world.interior?.lifts);
  await tick();
  const garage = new Garage(scene, world, spatial);
  const crowd = settings.npcs ? new Crowd(scene, world, spatial) : null;
  garage.crowd = crowd;
  await tick();

  sky = createSky(scene);
  applyQuality();
  // three.js shares one shadow depth material between all casters and re-resolves its shader whenever consecutive
  // casters differ in instancing or instance colours; each kind gets its own so none ever switches.
  const depth = [0, 1].map(() => new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
  const shade = o => { if (o.isInstancedMesh && o.castShadow) o.customDepthMaterial = depth[o.instanceColor ? 1 : 0]; };
  scene.traverse(shade);
  buildings.userData.arm(shade); interiors.userData.arm(shade); trees.userData.arm(shade);
  // A teleport (map click, drop, debug) builds the neighbourhood before the student is put down, so they don't fall through it.
  const warm = (x, z) => {
    const r = scripted ? 1e9 : machine.near;
    for (let i = 0; i < 80; i++) {
      const n = buildings.userData.loadAround(x, z, r, 4) + interiors.userData.loadAround(x, z, r, 4) + trees.userData.loadAround(x, z, r, 4);
      if (!n) break;
    }
  };

  const look = Object.assign({}, DEFAULT_LOOK, store.get('look', {}));
  const player = new Player({ scene, camera, spatial, look, dom: canvas });
  const rag = new Ragdoll(scene, spatial);
  player.rag = rag; if (crowd) crowd.rag = rag;
  player.garage = garage; player.crowd = crowd;
  player.sens = settings.sens; player.invertY = settings.invertY;
  player.place(world.spawn.x, world.spawn.z, world.spawn.yaw ?? 0);
  player.beforePlace = warm;
  player.bindStick(document.getElementById('stick'));
  const spectator = new Spectator(camera, canvas); spectator.sens = settings.sens;
  spectator.stick = player.stick; // the same on-screen stick flies the spectator camera
  if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');

  // ---------- state ----------
  let mode = 'title', hour = settings.clock === 'real' ? localHour() : settings.hour, last = performance.now(), frameMs = 16, flyT = 0, saved = null;
  const focus = new THREE.Vector3();
  function setMode(m) {
    if (mode === 'look' && m !== 'look' && saved) { Object.assign(player, saved); saved = null; }
    if (mode === 'spectate' && m !== 'spectate') spectator.exit();
    if ((m === 'play' || m === 'spectate') && mode === 'title') ui.enterGame();
    player.enabled = m === 'play';
    if (m === 'spectate' && mode !== 'spectate') spectator.enter();
    document.body.classList.toggle('spectating', m === 'spectate');
    if (m === 'look') {
      saved = { yaw: player.yaw, pitch: player.pitch, dist: player.dist };
      player.yaw = player.facing; player.pitch = 0.06; player.dist = 3.0; player.lastLook = player.time + 1e6;
      if (mode === 'title') player.distNow = 3.0;
    }
    if (mode === 'look' && m !== 'look') player.lastLook = player.time;
    mode = m;
  }
  const sound = createSound();
  const unlockSound = () => sound.unlock();
  addEventListener('pointerdown', unlockSound);
  addEventListener('keydown', unlockSound);
  let murmur = { level: 0, pan: 0 }, murmurT = 0;
  function setCreative(on) {
    const next = !!on;
    if (player.creative && !next && player.flying) player.toggleFly();
    player.creative = next;
    if (!next && player.vehicle) { player.vehicle.fly = false; player.vehicle.noclip = false; player.vehicle.crash = false; }
    document.body.classList.toggle('creative', next);
    document.body.classList.toggle('flying', player.flying);
    ui.syncCreative();
  }
  function lookTeleport() {
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    const o = camera.position;
    let x = o.x, y = o.y, z = o.z, hit = null;
    for (let i = 0; i < 240; i++) {
      x += dir.x * 2; y += dir.y * 2; z += dir.z * 2;
      const ground = heightAt(x, z);
      if (y <= ground + 0.4) { hit = [x, z, ground + 0.15]; break; }
      if (spatial.camBlocked(x, y, z, 0.02)) { hit = [x, z, y]; break; }
    }
    if (!hit) {
      const d = 80, tx = o.x + dir.x * d, tz = o.z + dir.z * d;
      hit = [tx, tz, Math.max(heightAt(tx, tz) + 1, o.y + dir.y * d)];
    }
    player.teleport(hit[0], hit[2], hit[1]);
  }
  const ui = createUI({ world, player, spectator, settings, store, applyQuality, paintGround, spatial, setMode, setCreative, drop: () => drop() });
  player.onFly = on => { document.body.classList.toggle('flying', !!on); ui.syncCreative(); sound.gust(on ? 0.8 : 0.4); };
  ui.setHour = h => { hour = h; };

  /** Spectator -> student: put the student on the highest free floor under the camera (nearest free spot if that
   *  is inside something), facing where the camera looks. */
  function drop() {
    warm(spectator.pos.x, spectator.pos.z);
    const { x, y, z } = spectator.pos;
    if (player.vehicle) player.dismount();
    let best = null;
    for (let r = 0; r <= 40 && !best; r += 1) for (let a = 0; a < (r ? 12 : 1); a++) {
      const px = x + Math.cos((a / 12) * Math.PI * 2) * r, pz = z + Math.sin((a / 12) * Math.PI * 2) * r;
      const g = spatial.groundAt(px, pz, y);
      const t = { x: px, z: pz };
      if (spatial.solidAt(px, pz, g + 0.6) < 0 && spatial.collide(t, 0.32, g + 0.45, g + 1.78) < 0.01) { best = [px, pz, g]; break; }
    }
    if (!best) return;
    player.place(best[0], best[1], spectator.yaw, best[2] + 0.01);
    setMode('play'); ui.setMode?.('play');
  }
  addEventListener('keydown', e => {
    if (e.repeat || ['INPUT', 'BUTTON'].includes(e.target?.tagName)) return;
    if (e.code === 'KeyV' && (mode === 'play' || mode === 'spectate')) { const m = mode === 'play' ? 'spectate' : 'play'; setMode(m); ui.setMode?.(m); }
    else if ((e.code === 'KeyT' || e.code === 'Enter') && mode === 'spectate') drop();
    else if (e.code === 'KeyG' && mode === 'play') setCreative(!player.creative);
    else if (e.code === 'KeyT' && mode === 'play' && player.creative) lookTeleport();
  });

  // Ride / get off with E (or the on-screen button).
  const prompt = document.getElementById('prompt'), speedo = document.getElementById('speedo');
  let nearHit = null;
  function interact() {
    if (mode !== 'play') return;
    if (player.vehicle) { if (player.creative || Math.abs(player.vehicle.v) < 3) player.dismount(); return; }
    if (lifts.interact(player, player.keys.has('ShiftLeft') || player.keys.has('ShiftRight'))) return;
    if (nearHit) { const v = garage.take(nearHit); player.mount(v); nearHit = null; }
  }
  addEventListener('keydown', e => { if ((e.code === 'KeyE' || e.code === 'KeyF') && !e.repeat) interact(); });
  const rideBtn = document.createElement('button'); rideBtn.className = 'ride-btn'; rideBtn.textContent = 'Ride';
  document.getElementById('hud').append(rideBtn); rideBtn.addEventListener('click', interact);
  function hudVehicle() {
    if (player.vehicle) {
      const v = player.vehicle;
      const canOff = player.creative || Math.abs(v.v) < 3;
      prompt.innerHTML = canOff ? `<kbd>E</kbd>Get off the ${v.m.name}` : ''; prompt.classList.toggle('on', canOff && mode === 'play');
      speedo.classList.add('on'); speedo.querySelector('b').textContent = Math.round((v.fly ? Math.hypot(v.vx, v.vy, v.vz) : Math.abs(v.v)) * 3.6);
      rideBtn.textContent = 'Off'; rideBtn.classList.add('on');
      return;
    }
    speedo.classList.remove('on');
    const lift = mode === 'play' && !player.vehicle ? lifts.label(player.pos) : '';
    if (lift) { prompt.innerHTML = `<kbd>E</kbd>${lift}`; prompt.classList.add('on'); rideBtn.textContent = 'Lift'; rideBtn.classList.add('on'); nearHit = null; return; }
    nearHit = mode === 'play' ? garage.nearest(player.pos.x, player.pos.z) : null;
    const m = nearHit ? MODELS[nearHit.live ? nearHit.live.key : nearHit.parked.key] : null;
    prompt.innerHTML = m ? `<kbd>E</kbd>${m.kind === 'car' ? 'Drive' : 'Ride'} the ${m.name}` : '';
    prompt.classList.toggle('on', !!m);
    rideBtn.textContent = 'Ride'; rideBtn.classList.toggle('on', !!m);
  }

  // Title flyby: orbit each landmark in turn.
  function flyby(dt) {
    flyT += dt;
    const list = world.flyby, per = 14, i = Math.floor(flyT / per) % list.length, f = (flyT % per) / per;
    const s = list[i], a = -0.6 + f * 1.2 + i * 1.7;
    const tx = s.target[0], tz = s.target[1], ty = heightAt(tx, tz);
    camera.position.set(tx + Math.sin(a) * s.radius, ty + s.height, tz + Math.cos(a) * s.radius);
    camera.lookAt(tx, ty + 12, tz);
    ui.titlePlace(s.name, f);
    focus.set(tx, ty, tz);
  }

  // ---------- debug / automation handles ----------
  const api = window.pes = {
    ready: false, world, scene, camera, renderer, player, garage, crowd, spatial,
    tp(x, z, yaw) { if (player.vehicle) player.dismount(); player.place(x, z, yaw ?? player.yaw); },
    cam(yaw, pitch, dist) { player.yaw = yaw; player.lastLook = player.time + 1e6; if (pitch != null) player.pitch = pitch; if (dist != null) { player.dist = dist; player.distNow = dist; } },
    time(h) { hour = h; settings.clock = 'fixed'; },
    hourNow() { return settings.clock === 'real' ? localHour() : hour; },
    play() { setMode('play'); ui.setMode?.('play'); },
    creative(on = true) { setCreative(on); if (mode === 'title' || mode === 'paused') { setMode('play'); ui.setMode?.('play'); } return player.creative; },
    fly(on) { if (!player.creative) setCreative(true); const want = on == null ? !player.flying : !!on; if (player.flying !== want) player.toggleFly(); return player.flying; },
    teleport(x, z, y) { player.teleport(x, z, y); },
    spectate(on = true) { const m = on ? 'spectate' : 'play'; setMode(m); ui.setMode?.(m); },
    drop() { drop(); },
    spectator,
    ride() { const hit = garage.nearest(player.pos.x, player.pos.z, 6); if (hit) player.mount(garage.take(hit)); return !!hit; },
    frames(n = 1, withUI = false) { for (let i = 0; i < n; i++) frame(1 / 60, !withUI); },
    /** Advance the simulation by `seconds` in fixed 1/60 s steps without rendering (deterministic tests). */
    sim(seconds) { for (let i = 0, n = Math.round(seconds * 60); i < n; i++) { player.update(1 / 60); lifts.update(1 / 60, player); if (mode === 'spectate') spectator.update(1 / 60); crowd?.update(1 / 60, camera.position, player.pos); } },
    stats() { const i = renderer.info; return { ms: +frameMs.toFixed(2), calls: i.render.calls, tris: i.render.triangles, geos: i.memory.geometries, dpr: renderer.getPixelRatio() }; },
    bench(n = 60) { const t0 = performance.now(); for (let i = 0; i < n; i++) { frame(1 / 60, true); renderer.getContext().finish(); } return { msPerFrame: +((performance.now() - t0) / n).toFixed(2), ...api.stats() }; },
  };

  function pull() {
    const x = mode === 'play' ? player.pos.x : camera.position.x;
    const z = mode === 'play' ? player.pos.z : camera.position.z;
    const r = machine.near, b = machine.perFrame;
    buildings.userData.loadAround(x, z, r, b);
    interiors.userData.loadAround(x, z, r, b);
    trees.userData.loadAround(x, z, r, b);
    if (mode === 'title' && world.flyby?.length) {
      const i = Math.floor(flyT / 14) % world.flyby.length;
      const t = world.flyby[(i + 1) % world.flyby.length].target;
      buildings.userData.loadAround(t[0], t[1], r, 1);
      interiors.userData.loadAround(t[0], t[1], r, 1);
      trees.userData.loadAround(t[0], t[1], r, 1);
    }
  }
  function frame(dt, forced = false) {
    pull();
    if (settings.clock === 'real') hour = localHour();
    if (mode === 'title') flyby(dt);
    else if (mode === 'spectate') { player.update(dt); spectator.update(dt); focus.set(camera.position.x, heightAt(camera.position.x, camera.position.z), camera.position.z); }
    else { player.update(dt); focus.copy(player.pos); }
    if (api.freeCam) { const [x, y, z, tx, ty, tz] = api.freeCam; camera.position.set(x, y, z); camera.lookAt(tx, ty, tz); focus.set(tx, heightAt(tx, tz), tz); }
    crowd?.update(dt, camera.position, mode === 'title' ? null : player.pos);
    murmurT -= dt;
    if (murmurT <= 0) {
      murmurT = 0.25;
      if (crowd && mode !== 'title') {
        const sx = mode === 'spectate' ? spectator.pos.x : player.pos.x;
        const sy = mode === 'spectate' ? spectator.pos.y : player.pos.y;
        const sz = mode === 'spectate' ? spectator.pos.z : player.pos.z;
        const yaw = mode === 'spectate' ? spectator.yaw : player.yaw;
        murmur = crowd.murmur(sx, sy, sz, yaw);
      } else murmur = { level: 0, pan: 0 };
    }
    const ridden = player.vehicle;
    const hearX = mode === 'spectate' ? camera.position.x : player.pos.x;
    const hearZ = mode === 'spectate' ? camera.position.z : player.pos.z;
    const hearY = mode === 'spectate' ? camera.position.y : player.pos.y;
    sound.update(dt, {
      muted: settings.sound === false, volume: settings.vol ?? 0.75, mode,
      speed: ridden ? Math.hypot(ridden.vx, ridden.vz) : Math.hypot(player.vel.x, player.vel.z),
      vertical: ridden ? ridden.vy : player.vel.y,
      alt: hearY - heightAt(hearX, hearZ),
      flying: !!(player.flying || ridden?.fly),
      grounded: player.grounded && !player.flying,
      onFoot: mode === 'play' && !ridden && !player.flying,
      phase: player.phase,
      vehicle: !!ridden && mode !== 'title',
      vSpeed: ridden ? Math.hypot(ridden.vx, ridden.vy, ridden.vz) : 0,
      kind: ridden?.m.kind,
      hit: player.hit, land: player.land, impact: ridden?.impact ?? 0,
      murmur: murmur.level, pan: murmur.pan,
    });
    const st = sky.update(hour, focus);
    facade.userData.uniforms.uNight.value = st.night; facadeIn.userData.uniforms.uNight.value = st.night;
    props.userData.setNight(st.night);
    trees.userData.updateLOD(camera.position);
    interiors.userData.update(dt, camera.position);
    if (mode !== 'title') lifts.update(dt, mode === 'play' ? player : null);
    renderer.render(scene, camera);
    if (!forced) { ui.frame(dt, hour, mode); hudVehicle(); }
  }
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const t0 = performance.now();
    frame(dt);
    frameMs = frameMs * 0.95 + (performance.now() - t0) * 0.05;
    if (settings.quality === 'auto' && mode !== 'title') {
      const real = dt * 1000;
      if (real > 24 && autoDpr > 0.8) { autoDpr = Math.max(0.8, autoDpr - 0.1); applyQuality(); }
      else if (real < 13 && autoDpr < Math.min(2, devicePixelRatio)) { autoDpr = Math.min(2, autoDpr + 0.05); applyQuality(); }
    }
    requestAnimationFrame(loop);
  }

  // URL-driven start for snapshots and links: ?play&x=..&z=..&yaw=..&pitch=..&dist=..&cam=..&ride
  if (params.has('creative')) setCreative(true);
  if (params.has('play') || params.has('shot') || params.has('creative')) {
    if (params.has('x')) player.place(+params.get('x'), +params.get('z'), +(params.get('yaw') ?? 0));
    if (params.has('pitch')) player.pitch = +params.get('pitch');
    if (params.has('dist')) { player.dist = player.distNow = +params.get('dist'); }
    if (params.has('yaw')) player.lastLook = 1e6;
    if (params.has('cam')) api.freeCam = params.get('cam').split(',').map(Number);
    setMode('play'); ui.setMode?.('play');
    if (params.has('ride')) api.ride();
    if (params.has('spectate')) api.spectate();
  }
  frame(1 / 60, true);
  ui.ready();
  // Snapshot and step modes render only on demand (pes.frames), so a software-GL browser stays responsive.
  if (!params.has('shot') && !params.has('step')) requestAnimationFrame(t => { last = t; requestAnimationFrame(loop); });
  await tick(); await tick();
  api.ready = true;
}

boot().catch(e => { console.error(e); window.__fail?.(e.message); });
