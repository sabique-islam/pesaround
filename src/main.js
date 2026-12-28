import * as THREE from 'three';
import { makeHeight, terrainGeometry, outerGround } from './world/terrain.js';
import { paintGround, noiseTexture } from './world/ground.js';
import { buildBuildings, buildCanopies, buildSails, facadeMaterial } from './world/buildings.js';
import { buildInteriors } from './world/interiors.js';
import { buildProps } from './world/props.js';
import { buildDecks } from './world/decks.js';
import { buildMetro } from './world/metro.js';
import { auditPlacements, auditCollision, roadClearance } from './world/placement.js';
import { buildRoads } from './world/roads.js';
import { buildCover } from './world/cover.js';
import { buildTrees } from './world/trees.js';
import { Spatial } from './world/spatial.js';
import { createSky } from './sky.js';
import { createPost } from './post.js';
import { ENV } from './env.js';
import { buildWater } from './world/water.js';
import { Player, DEFAULT_LOOK } from './player.js';
import { Garage, MODELS } from './vehicles.js';
import { Traffic, StudentTraffic } from './world/traffic.js';
import { specFor } from './physics/handling.js';
import { Crowd } from './npc.js';
import { preloadModels } from './models.js';
import { Lifts } from './lift.js';
import { Ragdoll } from './physics/ragdoll.js';
import { Spectator } from './spectator.js';
import { createUI } from './ui.js';
import { createSound } from './audio.js';
import { createGamepad } from './gamepad.js';
import { createTouch, touchMode } from './touch.js';
import { PAL } from './palette.js';
import { detailMaterial, contactShadowMaterial } from './surface.js';
import { createLife } from './world/life.js';
import { createGameplay } from './gameplay.js';
import { readMachine } from './machine.js';
import { makeAdaptive, stepAdaptive } from './adaptive.js';
import { loadPack } from './pack.js';
import { CAMPUS } from './campus.js';
import { mouseCaptured, captureEngagedAt } from './capture.js';

const host = location.hostname;

const params = new URLSearchParams(location.search);
const store = {
  get(k, d) { try { const v = localStorage.getItem('pesec:' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  // Returns false on quota/blocked storage: saves.persist() used to wrap this
  // in try/catch and report success forever, because the throw died in here.
  set(k, v) { try { localStorage.setItem('pesec:' + k, JSON.stringify(v)); return true; } catch { return false; } },
};
const SETTINGS_V = 2;
const SETTINGS_DEFAULTS = { quality: 'auto', hour: 9.25, clock: 'real', sens: 1, invertY: false, minimap: true, npcs: true, sound: true, vol: 0.75, touchSize: 1, touchOpacity: 0.9, touchLefty: false, touchSens: 1, touchSprintToggle: false, haptics: true };
/** Settings from storage or an imported save are untrusted: a sens of "x" NaN'd
 *  the camera yaw, quality "bogus" persisted, hour 99 broke the clock. */
function cleanSettings(raw) {
  const s = Object.assign({}, SETTINGS_DEFAULTS, raw && typeof raw === 'object' ? raw : {});
  if (!['auto', 'low', 'medium', 'high'].includes(s.quality)) s.quality = 'auto';
  if (!['real', 'fixed'].includes(s.clock)) s.clock = 'real';
  const num = (v, d, a, b) => Number.isFinite(+v) ? Math.min(b, Math.max(a, +v)) : d;
  s.hour = num(s.hour, 9.25, 0, 23.99); s.sens = num(s.sens, 1, 0.3, 2.5); s.vol = num(s.vol, 0.75, 0, 1);
  s.touchSize = num(s.touchSize, 1, 0.7, 1.4); s.touchOpacity = num(s.touchOpacity, 0.9, 0.35, 1); s.touchSens = num(s.touchSens, 1, 0.3, 2.5);
  for (const k of ['invertY', 'minimap', 'npcs', 'sound', 'touchLefty', 'touchSprintToggle', 'haptics'])
    if (typeof s[k] !== 'boolean') s[k] = SETTINGS_DEFAULTS[k];
  s.v = SETTINGS_V;
  return s;
}
const rawSettings = store.get('settings', {});
const settings = cleanSettings(rawSettings);
// v1 saved a fixed clock by default; the clock now follows the player's local time unless they choose otherwise.
if ((rawSettings?.v ?? 1) < SETTINGS_V) settings.clock = 'real';
if (params.has('q') && ['auto', 'low', 'medium', 'high'].includes(params.get('q'))) settings.quality = params.get('q');
if (params.has('t') && Number.isFinite(parseFloat(params.get('t')))) { settings.hour = Math.min(23.99, Math.max(0, parseFloat(params.get('t')))); settings.clock = 'fixed'; }
/** The user's local time of day in hours (real-time clock). */
const localHour = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; };

// ---------- renderer ----------
let canvas = document.getElementById('gl');
// Logarithmic depth: no z-fighting anywhere from 10 cm to 5 km (roof parapets, floor tiles, far terraces).
// FXAA in the post chain replaces MSAA. Software GL pays for every sample of the facade shader.
// Logarithmic depth disables early-z on every shader, so walls hidden behind other walls still run the
// facade fragment shader. The camera near/far and polygon offset hold the coplanar surfaces.
//
// iPad Safari can hand back a context that is born lost (GPU memory pressure after reloads):
// getShaderPrecisionFormat returns null and Three throws inside its constructor, which used to
// dead-end on "Could not start". Probe precision ourselves and walk a fallback ladder —
// fresh canvas element each rung, cheaper attributes — before giving up.
function makeRenderer() {
  const base = { antialias: false, alpha: false, stencil: false, depth: true, preserveDrawingBuffer: params.has('shot') || params.has('step') };
  const ladder = [
    { ...base, powerPreference: 'high-performance' },
    { ...base, powerPreference: 'default' },
    { ...base, powerPreference: 'low-power' },
  ];
  let lastErr = null;
  for (const attrs of ladder) {
    try {
      const gl = canvas.getContext('webgl2', attrs);
      if (!gl || gl.isContextLost() || !gl.getShaderPrecisionFormat(gl.VERTEX_SHADER, gl.HIGH_FLOAT)) throw new Error('WebGL context unavailable');
      return new THREE.WebGLRenderer({ canvas, context: gl, ...attrs, logarithmicDepthBuffer: params.has('log') });
    } catch (e) {
      lastErr = e;
      const fresh = canvas.cloneNode(false);
      canvas.replaceWith(fresh);
      canvas = fresh;
    }
  }
  throw new Error('WebGL could not start on this device. Close other tabs and reload. (' + (lastErr?.message ?? lastErr) + ')');
}
const renderer = makeRenderer();
// A context lost mid-play (iPad GPU pressure) used to freeze on the last frame forever.
// Reload once to recover; if it dies again within a minute, say so instead of looping.
canvas.addEventListener('webglcontextlost', e => {
  e.preventDefault();
  const last = +(sessionStorage.getItem('pesec:gl-lost') || 0);
  if (Date.now() - last < 60000) { window.__fail?.('The graphics context was lost twice. Close other tabs, then reload.'); return; }
  sessionStorage.setItem('pesec:gl-lost', String(Date.now()));
  location.reload();
});
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.07;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 5000);
const QUALITY = {
  low: { dpr: 1, shadow: 0, shadowSize: 1024, range: 60 },
  medium: { dpr: 1.5, shadow: 1, shadowSize: 2048, range: 95 },
  high: { dpr: 1.5, shadow: 1, shadowSize: 2560, range: 120 },
};
let autoDpr = 1.5, autoTier = 'medium', sky = null, post = null, life = null, metro = null;
let groundMatRef = null, groundWorld = null, groundSizeCur = 0, qualityKey = '';
const machine = readMachine();
// Auto starts from the machine. A saved Low / Med / High still wins, and a weak machine never gets the big texture.
if (settings.quality === 'auto') {
  if (machine.frail) { autoDpr = 1; autoTier = 'low'; }
  else if (machine.tablet) { autoDpr = machine.weak ? 1.1 : 1.3; autoTier = 'medium'; } // adaptive res climbs if the GPU keeps up
  else if (machine.weak) { autoDpr = 1.2; autoTier = 'medium'; }
  else autoDpr = Math.min(1.5, Math.max(1.25, machine.dpr));
}
const adaptive = makeAdaptive(autoDpr);
/** Ground texture size for the current preset, capped by the machine (tablets never get 4096). */
function groundSizeFor() {
  const asked = settings.quality === 'low' ? 1024 : settings.quality === 'medium' ? 2048 : settings.quality === 'high' ? 4096 : machine.ground;
  return Math.min(asked, machine.ground);
}
function applyQuality() {
  const q = QUALITY[settings.quality] ?? QUALITY.medium;
  const dpr = settings.quality === 'auto' ? Math.min(devicePixelRatio, autoDpr) : Math.min(devicePixelRatio, q.dpr);
  // Window resize, visualViewport resize and orientationchange all land here, often for the
  // same size (Safari toolbars, split-view drags). Resizing the renderer + post chain
  // reallocates every render target, so a no-change call must be a no-op. post/sky presence
  // is in the key so the boot call still sizes the chain after a mid-boot resize.
  const key = [innerWidth, innerHeight, dpr, autoDpr, settings.quality, !!post, !!sky].join('|');
  if (key === qualityKey) return;
  qualityKey = key;
  renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  if (post) {
    // Low skips the grade and the bloom. FXAA stays, in place of MSAA, on every preset.
    post.rich = settings.quality === 'auto' ? autoDpr >= 0.95 : settings.quality !== 'low';
    post.ao = settings.quality === 'high'; // GTAO contact shading is a High-preset luxury; Auto/tablet stay smooth
    post.grade.enabled = post.rich;
    // Low skips bloom/grade but keeps the composer, so FXAA anti-aliasing survives on every preset.
    post.enabled = true;
    post.setSize(innerWidth, innerHeight, dpr);
  }
  if (!sky) return;
  // Switching to Low in settings must also drop the big ground texture (4096^2 + mips is
  // ~85 MB of GPU memory); it used to keep whatever size boot chose until reload.
  if (groundMatRef && groundSizeFor() !== groundSizeCur) {
    groundSizeCur = groundSizeFor();
    const tex = new THREE.CanvasTexture(paintGround(groundWorld, groundSizeCur));
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    groundMatRef.map?.dispose(); groundMatRef.map = tex; groundMatRef.needsUpdate = true;
  }
  // Auto keeps the medium shadow until the frame rate has already forced the resolution down, then turns it off.
  // The gap between 1.15 and 1.35 keeps the map from being rebuilt on every small step.
  if (settings.quality === 'auto') {
    if (autoDpr < 1.15) autoTier = 'low';
    else if (autoDpr > 1.42) autoTier = 'high';
    else if (autoDpr > 1.35) autoTier = 'medium';
  }
  sky.setEnvEnabled(settings.quality !== 'low' && !(settings.quality === 'auto' && autoTier === 'low'));
  life?.setQuality(settings.quality === 'auto' ? autoTier : settings.quality);
  const sq = settings.quality === 'auto' ? QUALITY[autoTier] : q;
  sky.sun.castShadow = !!sq.shadow;
  if (sky.sun.shadow.mapSize.x !== sq.shadowSize) { sky.sun.shadow.mapSize.set(sq.shadowSize, sq.shadowSize); sky.sun.shadow.map?.dispose(); sky.sun.shadow.map = null; }
  const c = sky.sun.shadow.camera; c.left = -sq.range; c.right = sq.range; c.top = sq.range; c.bottom = -sq.range; c.near = 50; c.far = 900; c.updateProjectionMatrix();
}
addEventListener('resize', applyQuality);
addEventListener('orientationchange', () => setTimeout(applyQuality, 60));
// Safari toolbars shrink the visual viewport without a window resize; follow it so HUD/renderer stay put.
window.visualViewport?.addEventListener('resize', applyQuality);

// ---------- load ----------
function fetchWorld() {
  const fresh = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]' || params.has('step') || params.has('shot');
  return loadPack(`${import.meta.env.BASE_URL}data/${CAMPUS.id}/world.json`, { fresh });
}
const tick = () => new Promise(r => requestAnimationFrame(() => r()));

async function boot() {
  const mark = label => { (window.__boot ??= []).push([label, Math.round(performance.now())]); };
  mark('boot');
  const modelsReady = preloadModels(['hatch', 'sedan', 'suv', 'duke', 'guerrilla', 'scooter', 'cycle']); // Blender cars and bikes, fetched alongside the world; students are shaped in code
  const world = await fetchWorld();
  mark('world');
  await tick();
  const heightAt = makeHeight(world.terrain);
  const noise = noiseTexture();

  // Ground: 4096 px is ~0.33 m per pixel. The machine caps it, and an explicit Low stays at 1024.
  groundWorld = world; groundSizeCur = groundSizeFor();
  const groundTex = new THREE.CanvasTexture(paintGround(world, groundSizeCur));
  groundTex.colorSpace = THREE.SRGBColorSpace; groundTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const groundMat = groundMatRef = new THREE.MeshLambertMaterial({ map: groundTex });
  groundMat.onBeforeCompile = sh => {
    sh.uniforms.uNoise = { value: noise };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vWXZ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWXZ = (modelMatrix * vec4(position, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vWXZ; uniform sampler2D uNoise;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float n1 = texture2D(uNoise, vWXZ * 0.031).r, n2 = texture2D(uNoise, vWXZ * 0.23).g;
        diffuseColor.rgb *= 0.88 + 0.16 * n1 + 0.10 * (n2 - 0.5);`);
  };
  detailMaterial(groundMat, { key: 'ground', mode: 'concrete', grain: 0.1, scale: 2.4, bump: 0.5, env: 0.05 });
  mark('paint');
  const ground = new THREE.Mesh(terrainGeometry(world.terrain, world.bounds), groundMat);
  ground.receiveShadow = true; ground.name = 'ground'; scene.add(ground);
  const outer = new THREE.Mesh(outerGround(world.bounds, Math.min(...world.terrain.h)), detailMaterial(new THREE.MeshLambertMaterial({ color: PAL.groundBase }), { key: 'outer', mode: 'concrete', grain: 0.22, scale: 7, bump: 0.3, env: 0.03 }));
  scene.add(outer);
  await tick();

  // Every builder registers the exact prisms it draws into `phys`; the collision world is built from that list.
  // Buildings, interiors and trees are chunked and only the chunks near the player are built before play.
  const phys = [];
  // Tag every collision prism with its builder so the placement audit can report
  // by category (the guard-booth hole was an untagged, unaudited baked prim).
  const physFor = tag => ({ push: (...items) => { for (const it of items) phys.push([it[0], it[1], it[2], it[3], tag]); } });
  const facade = facadeMaterial(noise);
  const buildings = buildBuildings(world, facade, physFor('buildings')); scene.add(buildings);
  const facadeIn = facadeMaterial(noise, 0.5);
  const interiors = buildInteriors(world, facadeIn, physFor('interiors')); scene.add(interiors);
  scene.add(buildCanopies(world, detailMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }), { key: 'canopy', mode: 'generic', grain: 0.12, scale: 1.1, bump: 0.4, env: 0.1 }), physFor('canopy'), heightAt));
  scene.add(buildSails(world));
  // Signboards are drawn into canvases: make sure the mono font is ready first (or give up after 3 s).
  await Promise.race([document.fonts?.load("800 40px 'JetBrains Mono'"), new Promise(r => setTimeout(r, 3000))]).catch(() => {});
  const props = buildProps(world, facade, heightAt, physFor('props')); scene.add(props);
  scene.add(buildRoads(world, heightAt, noise, physFor('roads')));
  const cover = buildCover(world, heightAt); scene.add(cover);
  scene.add(buildDecks(world, heightAt, physFor('decks')));
  metro = buildMetro(world, heightAt, physFor('metro')); scene.add(metro.group);
  await tick();
  const trees = buildTrees(world, heightAt, physFor('trees')); scene.add(trees);
  const scripted = params.has('step') || params.has('shot');
  // The boot check and screenshots need the whole campus. A player gets the disk around spawn
  // (it covers the title flyby); everything past that appears as the camera gets close.
  const bootRadius = scripted ? 1e9 : 260;
  // Rooms stream in as you approach a door. Building them for the whole neighbourhood dominated boot
  // and filled the frame with furniture that is behind a wall.
  const roomRadius = scripted ? bootRadius : 28;
  const [sx, sz] = [world.spawn.x, world.spawn.z];
  for (;;) {
    const n = buildings.userData.loadAround(sx, sz, bootRadius, 1)
      + interiors.userData.loadAround(sx, sz, roomRadius, 1)
      + trees.userData.loadAround(sx, sz, bootRadius, scripted ? 4 : 1);
    if (!n) break;
    await tick();
  }
  mark('geom');
  const spatial = new Spatial(world, heightAt, phys);
  buildings.userData.use(spatial); interiors.userData.use(spatial); trees.userData.use(spatial);
  const lifts = new Lifts(scene, spatial, world.interior?.lifts);
  await modelsReady; await tick();
  const garage = new Garage(scene, world, spatial);
  const traffic = world.traffic ? new Traffic(scene, world, heightAt) : null;
  const studentTraffic = new StudentTraffic(scene, world, heightAt);
  const crowd = settings.npcs ? new Crowd(scene, world, spatial) : null;
  garage.crowd = crowd;
  garage.traffic = traffic; garage.studentTraffic = studentTraffic; // crash bodies for the driven vehicle
  if (traffic) traffic.liveVehicles = garage.live; // and live vehicles are obstacles in their lanes
  studentTraffic.liveVehicles = garage.live;
  // Ragdolling a student is a security matter whoever was driving — ridden,
  // coasting after a shove, or creative (addAttention gates creative itself).
  garage.onStudentHit = () => gameplay.social?.addAttention(0.8, 'hit a student');
  await tick();

  sky = createSky(scene, renderer);
  scene.add(buildWater(world, heightAt, noise));
  life = createLife(world, heightAt); scene.add(life.group);
  metro.setHooks({ say: t => ui.say?.(t), chime: k => sound.blip?.(k === 'doors' ? 'metro-doors' : 'metro-arrive') });
  renderer.info.autoReset = false;
  post = createPost(renderer, scene, camera);
  applyQuality();
  // three.js shares one shadow depth material between all casters and re-resolves its shader whenever consecutive
  // casters differ in instancing or instance colours; each kind gets its own so none ever switches.
  const depth = [0, 1].map(() => new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
  const shade = o => { if (o.isInstancedMesh && o.castShadow) o.customDepthMaterial = depth[o.instanceColor ? 1 : 0]; };
  scene.traverse(shade);
  buildings.userData.arm(shade); interiors.userData.arm(shade); trees.userData.arm(shade);
  // A teleport (map click, drop, debug) builds the neighbourhood before the student is put down, so they don't fall through it.
  // Synchronous, so the radii are capped: interiors at machine.near (480 m) built every interior
  // cell on campus on the first teleport (~0.8 s freeze headless, all furniture resident forever),
  // and buildings/trees past 300 m stream in over the next frames via pull() instead.
  const warm = (x, z) => {
    const r = scripted ? 1e9 : Math.min(machine.near, 300);
    const roomR = scripted ? 1e9 : 150; // own 120 m cell (centre <=85 m away) plus neighbours
    for (let i = 0; i < 80; i++) {
      const n = buildings.userData.loadAround(x, z, r, 4) + interiors.userData.loadAround(x, z, roomR, 4) + trees.userData.loadAround(x, z, r, 4);
      if (!n) break;
    }
  };

  const look = Object.assign({}, DEFAULT_LOOK, store.get('look', {}));
  const player = new Player({ scene, camera, spatial, look, dom: canvas });
  const rag = new Ragdoll(scene, spatial);
  player.rag = rag; if (crowd) crowd.rag = rag;
  player.garage = garage; player.crowd = crowd;
  player.benches = [...(props.userData.benches ?? (world.features?.prims ?? []).filter(p => p[0] === 'bench').map(p => p.slice(1, 5)))]; // copy: interior seats push below must not pollute the props list the audit grounds against terrain (run 45 audit: 918/940 'benches' off-ground were classroom seats)
  // Baked interior seats (classroom, library, auditorium) are sittable too.
  // Spot y is the floor/tread level (bake writes y: floorY, raked rows
  // floorY + rise) and both the NPC sitter and the player seat root stand
  // on it — the sit pose raises the hips ~0.5 m. Subtracting 0.5 here
  // (run 39) sank the player half a metre into every interior seat.
  for (const s of world.spots ?? []) if (s.k === 'sit') player.benches.push([s.x, s.y, s.z, s.f ?? 0, 1]);
  // Headlights: one spot light that is always in the scene (intensity 0 when off), so switching them on
  // never recompiles a shader. On by themselves after dark; L switches them by hand.
  const headlight = new THREE.SpotLight('#fff1d8', 0, 110, 0.52, 0.45, 1.05);
  // Road pool + visible beam cone so the lit patch reads at speed, not just a spot.
  const beamTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,233,191,1)'); gr.addColorStop(1, 'rgba(255,233,191,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
  const beamPool = new THREE.Mesh(new THREE.PlaneGeometry(10, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#ffe9bf', transparent: true, opacity: 0, map: beamTex,
      blending: THREE.AdditiveBlending, depthWrite: false }));
  beamPool.renderOrder = 3; scene.add(beamPool);
  headlight.castShadow = false; scene.add(headlight, headlight.target);
  player.sens = settings.sens; player.invertY = settings.invertY;
  player.place(world.spawn.x, world.spawn.z, world.spawn.yaw ?? 0);
  // Soft contact shadow under the student: grounds them on Low (no shadow map) and at jump height.
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), contactShadowMaterial(0.4));
  blob.renderOrder = 2; scene.add(blob);
  player.beforePlace = warm;
  player.bindStick(document.getElementById('stick'));
  const spectator = new Spectator(camera, canvas); spectator.sens = settings.sens;
  spectator.stick = player.stick; // the same on-screen stick flies the spectator camera
  if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');

  // ---------- state ----------
  let mode = 'title', hour = settings.clock === 'real' ? localHour() : settings.hour, last = performance.now(), frameMs = 16, flyT = 0, saved = null;
  let timeScale = 1, fogMul = 1, radioStation = -1, camPreset = 0, pitchBeforeTop = null;
  let pauseRenderT = 0, renderedKey = '';
  const focus = new THREE.Vector3();
  const shadowSnap = { x: 1e9, z: 0, h: -1 };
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
  const pad = createGamepad(player, { onInput: unlockSound });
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
    player.teleport(hit[0], hit[1], hit[2]); // teleport(x, z, y); hit is [x, z, y] — passing y as z threw the student to (x, ground-height, z-metres-up)
  }
  const ui = createUI({ world, player, spectator, settings, store, applyQuality, paintGround, spatial, setMode, setCreative, drop: () => drop() });
  let touchRef = null;
  // Push settings into everything that caches them. Loading a save used to
  // Object.assign settings and applyQuality only, so sens/invert/minimap/touch
  // stayed at the pre-load values until the settings panel was touched.
  const syncSettings = () => {
    player.sens = settings.sens; player.invertY = settings.invertY; spectator.sens = settings.sens;
    const mini = document.getElementById('minimap'), clockEl = document.getElementById('clock');
    if (mini) mini.parentElement.style.display = settings.minimap ? '' : 'none';
    if (clockEl) clockEl.style.display = settings.minimap ? '' : 'none';
    touchRef?.applySettings();
    applyQuality(); store.set('settings', settings);
  };
  const gameplay = createGameplay({
    scene, world, player, crowd, garage, spatial, store, sound, ui, settings, applyQuality, cleanSettings, syncSettings, traffic,
    getMode: () => mode,
    getHour: () => settings.clock === 'real' ? localHour() : hour,
    setHour: h => { settings.clock = 'fixed'; hour = h; },
    setTimeScale: v => { timeScale = v; },
    setFog: v => { fogMul = v; },
    setFly: on => { if (on) { setCreative(true); if (!player.flying) player.toggleFly(); } else if (player.flying) player.toggleFly(); },
    spawnVehicle: key => spawnVehicle(key),
    tourTeleport: i => tourTeleport(i),
  });
  ui.setGameplay?.(gameplay);
  player.cheatGate = letter => gameplay.phone?.cheatKey(letter);
  player.jumpGate = () => !!(gameplay.cricket?.active || gameplay.hoops?.active || gameplay.badminton?.active || gameplay.tabletennis?.active || gameplay.carrom?.active || gameplay.kite?.active);
  player.moveGate = () => !!(gameplay.carrom?.active || gameplay.kite?.active); // kite A/D/W/S fly the string; feeding them to movement walked the legs in place and drained sprint stamina (run 95)
  const touch = createTouch({ player, settings });
  touchRef = touch;
  ui.setTouch?.(touch);
  player.onBail = why => { ui.say?.(why); gameplay.social?.addAttention(0.3, 'crash'); };
  player.onFly = on => { document.body.classList.toggle('flying', !!on); ui.syncCreative(); };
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
  const cheatKey = e => /^Key[A-Z]$/.test(e.code) && gameplay.phone?.cheatKey(e.code[3]);
  addEventListener('keydown', e => {
    if (e.repeat || ['INPUT', 'BUTTON'].includes(e.target?.tagName)) return;
    if (cheatKey(e)) return; // typing a cheat code, not driving the game with its letters
    // A gameplay panel (phone/shop/talk) parks world keys: V/G/C/E behind the
    // phone used to spectate/creative/mount with the panel stuck open. F closes.
    if (gameplay.panelOpen && e.code !== 'KeyF') return;
    if (e.code === 'KeyV' && (mode === 'play' || mode === 'spectate')) { const m = mode === 'play' ? 'spectate' : 'play'; setMode(m); ui.setMode?.(m); }
    else if ((e.code === 'KeyT' || e.code === 'Enter') && mode === 'spectate') drop();
    else if (e.code === 'KeyG' && mode === 'play') setCreative(!player.creative);
    else if (e.code === 'KeyT' && mode === 'play' && player.creative) lookTeleport();
    else if (mode === 'play') controls(e.code);
  });
  // Driving and on-foot extras: first person, horn, headlights, wave.
  function controls(code) {
    const v = player.vehicle, flying = player.flying || v?.fly;
    if (code === 'KeyC' && !flying) {
      if (v) {
        camPreset = (camPreset + 1) % 4;
        if (camPreset === 0) { if (player.view === 'first') player.toggleView(); player.dist = v.m.kind === 'car' ? (v.m.bus ? 14 : 8) : 6; if (pitchBeforeTop != null) { player.pitch = pitchBeforeTop; pitchBeforeTop = null; } ui.say?.('Chase camera'); }
        else if (camPreset === 1) { if (player.view !== 'first') player.toggleView(); ui.say?.(v.m.kind === 'car' ? 'Bonnet camera' : 'Rider camera'); }
        else if (camPreset === 2) { if (player.view === 'first') player.toggleView(); player.dist = 4.2; ui.say?.('Close camera'); }
        else { if (player.view === 'first') player.toggleView(); player.dist = 17; pitchBeforeTop = player.pitch; player.pitch = 0.85; ui.say?.('Top camera'); }
      } else ui.say?.(player.toggleView() === 'first' ? 'First person' : 'Third person');
    }
    else if (code === 'KeyH' && v) { sound.horn(v.m.kind); crowd?.honk(v.x, v.z, v.heading); crowd?.startle?.(v.x, v.z, 6); if (Math.abs(v.v) > 8) gameplay.social.addAttention(0.08, 'horn at speed'); }
    else if (code === 'KeyL' && v) { v.toggleLights?.(); ui.say?.(v.lightsOn ? 'Headlights on' : 'Headlights off'); }
    else if (code === 'KeyQ' && !v && !flying && player.wave()) crowd?.greet(player.pos.x, player.pos.z, player.seat ? player.facing : player.yaw + Math.PI, player.pos.y);
    else if (code === 'KeyF') interactGameplay();
    else if (code === 'Comma' && v) { v.setIndicator?.(-1); v.hazard = false; }
    else if (code === 'Period' && v) { v.setIndicator?.(1); v.hazard = false; }
    else if (code === 'KeyB' && v) { v.toggleHazard?.(); ui.say?.(v.hazard ? 'Hazard lights on' : 'Hazard lights off'); }
    else if (code === 'KeyN' && v) {
      radioStation = radioStation >= 2 ? -1 : radioStation + 1;
      sound.radio?.(radioStation);
      ui.say?.(radioStation < 0 ? 'Radio off' : `Radio: ${['Campus Lo-Fi', 'Hosur Synthwave', 'Fest FM'][radioStation]}`);
    }
  }
  function spawnVehicle(key) {
    const a = player.facing, x = player.pos.x + Math.sin(a) * 5, z = player.pos.z + Math.cos(a) * 5;
    if (garage.spawn) { const v = garage.spawn(key, x, z, a); if (v) { ui.say?.(`${v.m.name} spawned`); return v; } }
    const rec = garage.parked.find(r => r.key === key && !r.taken);
    if (!rec) { ui.say?.('No vehicle available to spawn'); return null; }
    const v = garage.take({ parked: rec });
    v.x = x; v.z = z; v.heading = a; v.y = spatial.groundAt(x, z, spatial.heightAt(x, z) + 1.2);
    v.vx = v.vz = v.vy = v.w = 0; v.sync();
    ui.say?.(`${v.m.name} spawned`);
    return v;
  }
  const TOUR = ['PES Main Block', 'Pixel Park', 'PES Cricket Ground', 'Beratena Agrahara Lake', 'MRD Student Center', 'PES Food Court', 'South Thindies', 'Golden Jubilee Block'];
  function tourTeleport(i) {
    const spots = TOUR.map(n => gameplay.place(n)).filter(Boolean);
    if (!spots.length) return;
    const at = spots[Math.abs(i) % spots.length];
    if (player.vehicle) player.dismount();
    player.place(at.x + 8, at.z + 8, Math.atan2(at.x - (at.x + 8), at.z - (at.z + 8)) + Math.PI);
    ui.say?.(at.name);
  }
  // F: the sandbox interact (shop / mission giver / student). E stays ride/sit/lift.
  function interactGameplay() {
    if (mode !== 'play' || player.flying) return;
    if (player.vehicle) {
      if (gameplay.race?.nearest()) { gameplay.race.startRace(); return; }
      const st = gameplay.fuel?.nearest();
      if (st && Math.abs(player.vehicle.v) >= 3) { ui.say?.(`Stop beside a dispenser at ${st.name}, then press F to refuel`); return; }
      if (st) gameplay.fuel.open();
      return;
    }
    if (gameplay.panelOpen) { gameplay.closePanel(); return; }
    if (gameplay.cricket?.active) { gameplay.cricket.swing(); return; }
    if (gameplay.hoops?.active) { gameplay.hoops.press(); return; }
    if (gameplay.badminton?.active) { gameplay.badminton.swing(); return; }
    if (gameplay.tabletennis?.active) { gameplay.tabletennis.swing(); return; }
    if (gameplay.carrom?.active) { gameplay.carrom.press(); return; }
    if (gameplay.seminar?.active) { gameplay.seminar.note(); return; }
    if (gameplay.adda?.active) { gameplay.adda.press(); return; }
    if (gameplay.kite?.active) { gameplay.kite.tug(); return; }
    if (gameplay.academics?.studying) { gameplay.academics.refocus(); return; }
    if (player.seat) { if (gameplay.seminar?.near()) gameplay.seminar.open(); else gameplay.academics?.open(); return; }
    if (gameplay.washroom?.active || gameplay.washroom?.nearest()) { gameplay.washroom.use(); return; }
    if (metro?.interact(player)) return;
    if (gameplay.ghost?.nearest() && gameplay.ghost.interact()) return; // fall through if she will not talk (run 81) // Nila: within 3.6 m at night, you came slowly for her — she outranks the library cat
    // A lost thing's owner waiting for the hand-back outranks a dog
    // at your feet (run 104: Biscuit claimed F at the Mini Canteen
    // owner spot and the return never opened).
    if (gameplay.lost?.nearest()?.kind === 'owner') { gameplay.lost.interact(); return; }
    if (gameplay.animals?.nearest()) { gameplay.animals.interact(); return; } // at your feet beats a 9-18 m shop/giver radius
    // Muse is a person, not a generic student menu — but standing on her
    // mat with her 3 m off, F means the corner; closer wins (run 74, else
    // the corner is unreachable while she follows you to it).
    const museHit = gameplay.muse?.nearest(), cornerHit = gameplay.muse?.cornerNearest();
    if (cornerHit && (!museHit || cornerHit.d <= museHit.d)) { gameplay.muse.openCorner(); return; }
    // Muse following you must not claim F at the postbox forever:
    // closer wins, like her corner (run 93).
    const postHit = gameplay.post?.nearest();
    if (postHit && (!museHit || postHit.d < museHit.d)) { gameplay.post.interact(); return; }
    const kiteHit = gameplay.kite?.nearest();
    if (kiteHit && (!museHit || kiteHit.d < museHit.d)) { gameplay.kite.interact(); return; }
    const ffHit = gameplay.fireflies?.nearest();
    if (ffHit && (!museHit || ffHit.d < museHit.d)) { gameplay.fireflies.interact(); return; }
    const pkHit = gameplay.parakeets?.nearest();
    if (pkHit && (!museHit || pkHit.d < museHit.d)) { gameplay.parakeets.interact(); return; }
    const rgHit = gameplay.rangoli?.nearest();
    if (rgHit && (!museHit || rgHit.d < museHit.d)) { gameplay.rangoli.interact(); return; }
    const shHit = gameplay.shelf?.nearest();
    if (shHit && (!museHit || shHit.d < museHit.d)) { gameplay.shelf.interact(); return; }
    const lfHit = gameplay.lost?.nearest();
    if (lfHit && (!museHit || lfHit.d < museHit.d)) { gameplay.lost.interact(); return; }
    const gdHit = gameplay.garden?.nearest();
    if (gdHit && (!museHit || gdHit.d < museHit.d)) { gameplay.garden.interact(); return; }
    const stHit = gameplay.stars?.nearest(), sbHit = gameplay.shaping?.nearest();
    if (stHit && (!sbHit || stHit.d <= sbHit.d) && (!museHit || stHit.d < museHit.d)) { gameplay.stars.interact(); return; }
    if (sbHit && (!museHit || sbHit.d < museHit.d)) { gameplay.shaping.interact(); return; }
    const bnHit = gameplay.bench?.nearest();
    if (bnHit && (!museHit || bnHit.d < museHit.d)) { gameplay.bench.interact(); return; }
    const pcHit = gameplay.peacock?.nearest();
    if (pcHit && (!museHit || pcHit.d < museHit.d)) { gameplay.peacock.interact(); return; }
    const tlHit = gameplay.tale?.nearest();
    if (tlHit && (!museHit || tlHit.d < museHit.d)) { gameplay.tale.interact(); return; }
    const mgHit = gameplay.maggi?.nearest();
    if (mgHit && (!museHit || mgHit.d < museHit.d)) { gameplay.maggi.interact(); return; }
    const xrHit = gameplay.xerox?.nearest();
    if (xrHit && (!museHit || xrHit.d < museHit.d)) { gameplay.xerox.interact(); return; }
    const bbHit = gameplay.barber?.nearest();
    if (bbHit && (!museHit || bbHit.d < museHit.d)) { gameplay.barber.interact(); return; }
    const tl2Hit = gameplay.tailor?.nearest();
    if (tl2Hit && (!museHit || tl2Hit.d < museHit.d)) { gameplay.tailor.interact(); return; }
    const cbHit = gameplay.cobbler?.nearest();
    if (cbHit && (!museHit || cbHit.d < museHit.d)) { gameplay.cobbler.interact(); return; }
    const ppHit = gameplay.puncture?.nearest();
    if (ppHit && (!museHit || ppHit.d < museHit.d)) { gameplay.puncture.interact(); return; }
    const wmHit = gameplay.watchman?.nearest();
    if (wmHit && (!museHit || wmHit.d < museHit.d)) { gameplay.watchman.interact(); return; }
    const paHit = gameplay.parrot?.nearest();
    if (paHit && (!museHit || paHit.d < museHit.d)) { gameplay.parrot.interact(); return; }
    const flHit = gameplay.flower?.nearest();
    if (flHit && (!museHit || flHit.d < museHit.d)) { gameplay.flower.interact(); return; }
    const puHit = gameplay.puri?.nearest();
    if (puHit && (!museHit || puHit.d < museHit.d)) { gameplay.puri.interact(); return; }
    const npHit = gameplay.paper?.nearest();
    if (npHit && (!museHit || npHit.d < museHit.d)) { gameplay.paper.interact(); return; }
    const chHit = gameplay.chess?.nearest();
    if (chHit && (!museHit || chHit.d < museHit.d)) { gameplay.chess.interact(); return; }
    const coHit = gameplay.coconut?.nearest();
    if (coHit && (!museHit || coHit.d < museHit.d)) { gameplay.coconut.interact(); return; }
    const ctHit = gameplay.cat?.nearest();
    if (ctHit && (!museHit || ctHit.d < museHit.d)) { gameplay.cat.interact(); return; }
    const blHit = gameplay.balloon?.nearest();
    if (blHit && (!museHit || blHit.d < museHit.d)) { gameplay.balloon.interact(); return; }
    const pgHit = gameplay.pigeons?.nearest();
    if (pgHit && (!museHit || pgHit.d < museHit.d)) { gameplay.pigeons.interact(); return; }
    const kfHit = gameplay.kulfi?.nearest();
    if (kfHit && (!museHit || kfHit.d < museHit.d)) { gameplay.kulfi.interact(); return; }
    const mhHit = gameplay.mehndi?.nearest();
    if (mhHit && (!museHit || mhHit.d < museHit.d)) { gameplay.mehndi.interact(); return; }
    const ptHit = gameplay.poet?.nearest();
    if (ptHit && (!museHit || ptHit.d < museHit.d)) { gameplay.poet.interact(); return; }
    const dsHit = gameplay.dosa?.nearest();
    if (dsHit && (!museHit || dsHit.d < museHit.d)) { gameplay.dosa.interact(); return; }
    const cnHit = gameplay.cane?.nearest();
    if (cnHit && (!museHit || cnHit.d < museHit.d)) { gameplay.cane.interact(); return; }
    const bhHit = gameplay.bhutta?.nearest();
    if (bhHit && (!museHit || bhHit.d < museHit.d)) { gameplay.bhutta.interact(); return; }
    const frHit = gameplay.fruit?.nearest();
    if (frHit && (!museHit || frHit.d < museHit.d)) { gameplay.fruit.interact(); return; }
    if (museHit) { gameplay.muse.open(); return; }
    if (gameplay.street?.nearest()) { gameplay.street.interact(); return; } // chai stall counter / the cow, at arm's length
    if (gameplay.lake?.nearest('watcher')) { gameplay.lake.interact(); return; } // birdwatcher, a person at arm's length
    if (gameplay.adda?.nearest()) { gameplay.adda.join(); return; } // the song circle, at arm's length
    if (gameplay.critters?.nearest()) { gameplay.critters.interact(); return; } // squirrel/crow at your feet beats a 9-18 m shop radius
    if (gameplay.grove?.nearest()) { gameplay.grove.interact(); return; } // a plot at arm's length beats a shop radius
    if (gameplay.wall?.nearest()) { gameplay.wall.interact(); return; } // the chalk wall, at arm's length
    if (gameplay.radio?.nearest()) { gameplay.radio.interact(); return; } // the radio booth, at arm's length
    if (gameplay.post?.nearest()) { gameplay.post.interact(); return; } // the postbox, at arm's length
    if (gameplay.kite?.nearest()) { gameplay.kite.interact(); return; } // the kite crate, at arm's length
    if (gameplay.fireflies?.nearest()) { gameplay.fireflies.interact(); return; } // the grove lights, after dusk
    if (gameplay.parakeets?.nearest()) { gameplay.parakeets.interact(); return; } // the green hours, dawn and dusk
    if (gameplay.rangoli?.nearest()) { gameplay.rangoli.interact(); return; } // the dawn threshold circle
    if (gameplay.shelf?.nearest()) { gameplay.shelf.interact(); return; } // the book-swap shelf
    if (gameplay.lost?.nearest()) { gameplay.lost.interact(); return; } // the lost & found box / its owner
    if (gameplay.garden?.nearest()) { gameplay.garden.interact(); return; } // the mess garden beds
    const stFb = gameplay.stars?.nearest(), sbFb = gameplay.shaping?.nearest();
    if (stFb && (!sbFb || stFb.d <= sbFb.d)) { gameplay.stars.interact(); return; } // the star club telescope
    if (sbFb) { gameplay.shaping.interact(); return; } // the shaping book lectern
    if (gameplay.bench?.nearest()) { gameplay.bench.interact(); return; } // the listening bench
    if (gameplay.peacock?.nearest()) { gameplay.peacock.interact(); return; } // Mayura, blue hours
    if (gameplay.tale?.nearest()) { gameplay.tale.interact(); return; } // the Story Hour, dusk
    if (gameplay.maggi?.nearest()) { gameplay.maggi.interact(); return; } // the Maggi Point, small hours
    if (gameplay.xerox?.nearest()) { gameplay.xerox.interact(); return; } // the Xerox Counter, office hours
    if (gameplay.barber?.nearest()) { gameplay.barber.interact(); return; } // the Barber under the Tree, nine till nine
    if (gameplay.tailor?.nearest()) { gameplay.tailor.interact(); return; } // Masterji's Tailoring Table, ten till eight
    if (gameplay.cobbler?.nearest()) { gameplay.cobbler.interact(); return; } // the Cobbler by the Gate, eight till seven
    if (gameplay.puncture?.nearest()) { gameplay.puncture.interact(); return; } // Puncture Point, seven till nine
    if (gameplay.watchman?.nearest()) { gameplay.watchman.interact(); return; } // The Night Watchman, six till six
    if (gameplay.parrot?.nearest()) { gameplay.parrot.interact(); return; } // The Parrot Astrologer, nine till seven
    if (gameplay.flower?.nearest()) { gameplay.flower.interact(); return; } // The Flower Akka, six till noon
    if (gameplay.puri?.nearest()) { gameplay.puri.interact(); return; } // The Pani Puri Cart, four till half nine
    if (gameplay.paper?.nearest()) { gameplay.paper.interact(); return; } // The Morning Paper, five till nine
    if (gameplay.chess?.nearest()) { gameplay.chess.interact(); return; } // The Chess Corner, three till seven
    if (gameplay.coconut?.nearest()) { gameplay.coconut.interact(); return; } // The Tender Coconut Cart, ten till six
    if (gameplay.cat?.nearest()) { gameplay.cat.interact(); return; } // Pattu, the Hostel-Wall Cat, four till nine
    if (gameplay.balloon?.nearest()) { gameplay.balloon.interact(); return; } // Rani and the Balloon Bunch, three till eight
    if (gameplay.pigeons?.nearest()) { gameplay.pigeons.interact(); return; } // Shankar and the Pigeons, six till ten
    if (gameplay.kulfi?.nearest()) { gameplay.kulfi.interact(); return; } // Irfan's Kulfi Cart, four till ten
    if (gameplay.mehndi?.nearest()) { gameplay.mehndi.interact(); return; } // Farida's Mehndi Corner, eleven till seven
    if (gameplay.poet?.nearest()) { gameplay.poet.interact(); return; } // Anthony's Typewriter Poems, four till nine
    if (gameplay.dosa?.nearest()) { gameplay.dosa.interact(); return; } // Manjula's Dosa Tawa, seven till eleven
    if (gameplay.cane?.nearest()) { gameplay.cane.interact(); return; } // Girish's Sugarcane Press, eight till four
    if (gameplay.bhutta?.nearest()) { gameplay.bhutta.interact(); return; } // Devappa's Bhutta, four till nine
    if (gameplay.fruit?.nearest()) { gameplay.fruit.interact(); return; } // Yusuf's Fruit Cart, nine till six
    const shop = gameplay.shops.nearest();
    if (shop) { gameplay.shops.open(shop.shop); return; }
    const giver = gameplay.missions.nearestGiver();
    if (giver) { gameplay.missions.start(giver.def.id); return; }
    if (gameplay.cricket?.nearest()) { gameplay.cricket.start(); return; }
    if (gameplay.hoops?.nearest()) { gameplay.hoops.start(); return; }
    if (gameplay.badminton?.nearest()) { gameplay.badminton.start(); return; }
    if (gameplay.tabletennis?.nearest()) { gameplay.tabletennis.start(); return; }
    if (gameplay.carrom?.nearest()) { gameplay.carrom.start(); return; }
    const student = gameplay.social.nearestStudent();
    if (student) { gameplay.social.openTalk(student.p); return; }
    if (gameplay.lake?.nearest('shore')) { gameplay.lake.interact(); return; } // ambient shore yields to people/shops/givers
    ui.say?.(touchMode() ? 'Nothing here — Interact near a canteen, student or mission marker; sit down to study' : 'Nothing here — F near a canteen, student or mission marker; sit down (E) to study');
  }
  function gameplayPrompt() {
    if (mode !== 'play' || player.flying) return '';
    if (player.vehicle) {
      if (gameplay.race?.nearest()) { gameplay.race.startRace(); return; }
      const st = gameplay.fuel?.nearest();
      if (!st) return '';
      if (gameplay.fuel.filling) return `Fuelling at ${st.name}…`;
      return Math.abs(player.vehicle.v) < 3 ? `<kbd>F</kbd>Refuel at ${st.name}` : `Stop at ${st.name} to refuel`;
    }
    if (gameplay.panelOpen) return '<kbd>Esc</kbd>Close';
    if (gameplay.cricket?.active) return gameplay.cricket.phase === 'delivery'
      ? (touchMode() ? 'Swing · stick side/loft/block' : '<kbd>Space</kbd>Swing · A/D side · W loft · S block')
      : '<kbd>E</kbd>Walk off';
    if (gameplay.hoops?.active) return gameplay.hoops.phase === 'charging'
      ? (touchMode() ? 'Tap again to shoot' : '<kbd>F</kbd>Shoot — release on the power')
      : gameplay.hoops.phase === 'ready' ? (gameplay.hoops.wait > 0 ? 'Settle at the spot…' : touchMode() ? 'Tap to charge the shot' : '<kbd>F</kbd>Charge the shot')
      : '<kbd>E</kbd>Walk off';
    if (gameplay.badminton?.active) return gameplay.badminton.phase === 'serve'
      ? (gameplay.badminton.wait > 0 ? 'Get ready…' : gameplay.badminton.score.server === 'player' ? (touchMode() ? 'Tap to serve' : '<kbd>F</kbd>Serve — A/D picks the corner') : 'Get ready…')
      : gameplay.badminton.phase === 'rally' ? (touchMode() ? 'Tap to hit · stick aims' : '<kbd>F</kbd>Hit · A/D aim · W clear · S drop · Shift smash')
      : gameplay.badminton.phase === 'done' ? 'Match over' : 'Point — resetting…';
    if (gameplay.tabletennis?.active) return gameplay.tabletennis.phase === 'serve'
      ? (gameplay.tabletennis.wait > 0 ? 'Get ready…' : gameplay.tabletennis.score.server === 'player' ? (touchMode() ? 'Tap to serve' : '<kbd>F</kbd>Serve — A/D picks the corner') : 'Get ready…')
      : gameplay.tabletennis.phase === 'rally' ? (touchMode() ? 'Tap to hit after the bounce · stick aims' : '<kbd>F</kbd>Hit after the bounce · A/D aim · W drive · S chop · Shift smash')
      : gameplay.tabletennis.phase === 'done' ? 'Match over' : 'Point — resetting…';
    if (gameplay.carrom?.active) return gameplay.carrom.score.turn !== 'player' ? 'Their shot…'
      : gameplay.carrom.phase === 'charging' ? (touchMode() ? 'Tap again to flick' : '<kbd>F</kbd>Flick — release on the power')
      : gameplay.carrom.phase === 'aim' ? (touchMode() ? 'Stick aims/slides · tap to charge' : '<kbd>A/D</kbd>Aim · <kbd>W/S</kbd>Slide striker · <kbd>F</kbd>Charge')
      : gameplay.carrom.phase === 'done' ? 'Board over' : 'Coins rolling…';
    if (gameplay.seminar?.active) return gameplay.seminar.state?.noteWindow ? '<kbd>F</kbd>Write that down!' : 'Guest talk — listen for the point';
    if (gameplay.adda?.active) return gameplay.adda.song
      ? (touchMode() ? `Clap on the beat · ${gameplay.adda.judgement || 'listen for the guitar'}` : `<kbd>F</kbd>Clap on the beat · ${gameplay.adda.judgement || 'listen for the guitar'} · <kbd>E</kbd>step out`)
      : 'Evening adda — next song soon';
    if (gameplay.kite?.active) return touchMode() ? 'Interact tugs · stick banks/reels' : '<kbd>F</kbd>Tug · <kbd>A/D</kbd>bank · <kbd>W/S</kbd>reel · <kbd>E</kbd>reel in';
    if (gameplay.academics?.studying) return '<kbd>F</kbd>Refocus when distracted';
    if (player.seat) return gameplay.seminar?.near() ? '<kbd>F</kbd>Guest talk in the sem hall' : '<kbd>F</kbd>Study / sit an exam';
    if (gameplay.washroom?.active) return 'Short break — freshening up…';
    if (gameplay.washroom?.nearest()) return '<kbd>F</kbd>Washroom — short break, freshen up';
    const mp = metro?.prompt(player); if (mp) return mp;
    if (gameplay.ghost?.nearest()) return `<kbd>F</kbd>Nila — the night librarian, speak softly`;
    if (gameplay.lost?.nearest()?.kind === 'owner') return `<kbd>F</kbd>${gameplay.lost.promptText()}`;
    const fetchHit = gameplay.animals?.fetchOffer();
    if (fetchHit) return `<kbd>F</kbd>Throw the stick for ${fetchHit.a.name}`;
    const animal = gameplay.animals?.nearest();
    if (animal) return `<kbd>F</kbd>${gameplay.animals.foodInBag() ? 'Feed' : 'Pet'} ${animal.a.name} — ${animal.a.kind === 'cat' ? 'campus cat' : 'campus dog'}, ${animal.a.placeName}`;
    const museHitP = gameplay.muse?.nearest(), cornerHitP = gameplay.muse?.cornerNearest();
    if (cornerHitP && (!museHitP || cornerHitP.d <= museHitP.d)) return `<kbd>F</kbd>Muse's corner — her notes, her things`;
    const postHitP = gameplay.post?.nearest();
    if (postHitP && (!museHitP || postHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.post.promptText()}`;
    const kiteHitP = gameplay.kite?.nearest();
    if (kiteHitP && (!museHitP || kiteHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.kite.promptText()}`;
    const ffHitP = gameplay.fireflies?.nearest();
    if (ffHitP && (!museHitP || ffHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.fireflies.promptText()}`;
    const pkHitP = gameplay.parakeets?.nearest();
    if (pkHitP && (!museHitP || pkHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.parakeets.promptText()}`;
    const rgHitP = gameplay.rangoli?.nearest();
    if (rgHitP && (!museHitP || rgHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.rangoli.promptText()}`;
    const shHitP = gameplay.shelf?.nearest();
    if (shHitP && (!museHitP || shHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.shelf.promptText()}`;
    const lfHitP = gameplay.lost?.nearest();
    if (lfHitP && (!museHitP || lfHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.lost.promptText()}`;
    const gdHitP = gameplay.garden?.nearest();
    if (gdHitP && (!museHitP || gdHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.garden.promptText()}`;
    const stHitP = gameplay.stars?.nearest(), sbHitP = gameplay.shaping?.nearest();
    if (stHitP && (!sbHitP || stHitP.d <= sbHitP.d) && (!museHitP || stHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.stars.promptText()}`;
    if (sbHitP && (!museHitP || sbHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.shaping.promptText()}`;
    const bnHitP = gameplay.bench?.nearest();
    if (bnHitP && (!museHitP || bnHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.bench.promptText()}`;
    const pcHitP = gameplay.peacock?.nearest();
    if (pcHitP && (!museHitP || pcHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.peacock.promptText()}`;
    const tlHitP = gameplay.tale?.nearest();
    if (tlHitP && (!museHitP || tlHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.tale.promptText()}`;
    const mgHitP = gameplay.maggi?.nearest();
    if (mgHitP && (!museHitP || mgHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.maggi.promptText()}`;
    const xrHitP = gameplay.xerox?.nearest();
    if (xrHitP && (!museHitP || xrHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.xerox.promptText()}`;
    const bbHitP = gameplay.barber?.nearest();
    if (bbHitP && (!museHitP || bbHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.barber.promptText()}`;
    const tl2HitP = gameplay.tailor?.nearest();
    if (tl2HitP && (!museHitP || tl2HitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.tailor.promptText()}`;
    const cbHitP = gameplay.cobbler?.nearest();
    if (cbHitP && (!museHitP || cbHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.cobbler.promptText()}`;
    const ppHitP = gameplay.puncture?.nearest();
    if (ppHitP && (!museHitP || ppHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.puncture.promptText()}`;
    const wmHitP = gameplay.watchman?.nearest();
    if (wmHitP && (!museHitP || wmHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.watchman.promptText()}`;
    const paHitP = gameplay.parrot?.nearest();
    if (paHitP && (!museHitP || paHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.parrot.promptText()}`;
    const flHitP = gameplay.flower?.nearest();
    if (flHitP && (!museHitP || flHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.flower.promptText()}`;
    const puHitP = gameplay.puri?.nearest();
    if (puHitP && (!museHitP || puHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.puri.promptText()}`;
    const npHitP = gameplay.paper?.nearest();
    if (npHitP && (!museHitP || npHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.paper.promptText()}`;
    const chHitP = gameplay.chess?.nearest();
    if (chHitP && (!museHitP || chHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.chess.promptText()}`;
    const coHitP = gameplay.coconut?.nearest();
    if (coHitP && (!museHitP || coHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.coconut.promptText()}`;
    const ctHitP = gameplay.cat?.nearest();
    if (ctHitP && (!museHitP || ctHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.cat.promptText()}`;
    const blHitP = gameplay.balloon?.nearest();
    if (blHitP && (!museHitP || blHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.balloon.promptText()}`;
    const pgHitP = gameplay.pigeons?.nearest();
    if (pgHitP && (!museHitP || pgHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.pigeons.promptText()}`;
    const kfHitP = gameplay.kulfi?.nearest();
    if (kfHitP && (!museHitP || kfHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.kulfi.promptText()}`;
    const mhHitP = gameplay.mehndi?.nearest();
    if (mhHitP && (!museHitP || mhHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.mehndi.promptText()}`;
    const ptHitP = gameplay.poet?.nearest();
    if (ptHitP && (!museHitP || ptHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.poet.promptText()}`;
    const dsHitP = gameplay.dosa?.nearest();
    if (dsHitP && (!museHitP || dsHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.dosa.promptText()}`;
    const cnHitP = gameplay.cane?.nearest();
    if (cnHitP && (!museHitP || cnHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.cane.promptText()}`;
    const bhHitP = gameplay.bhutta?.nearest();
    if (bhHitP && (!museHitP || bhHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.bhutta.promptText()}`;
    const frHitP = gameplay.fruit?.nearest();
    if (frHitP && (!museHitP || frHitP.d < museHitP.d)) return `<kbd>F</kbd>${gameplay.fruit.promptText()}`;
    if (museHitP) return `<kbd>F</kbd>Muse — ${gameplay.muse.whereabouts()}, ${gameplay.muse.mood()}`;
    const streetHit = gameplay.street?.nearest();
    if (streetHit) return streetHit.kind === 'cow'
      ? `<kbd>F</kbd>Greet ${gameplay.street.cow.name} — the road is hers`
      : `<kbd>F</kbd>${gameplay.street.stall.name} — kadak chai, bun nippat`;
    if (gameplay.lake?.nearest('watcher'))
      return `<kbd>F</kbd>${gameplay.lake.watcher.name} — the lake's birds`;
    const addaHit = gameplay.adda?.nearest();
    if (addaHit) return `<kbd>F</kbd>Join the evening adda${addaHit.title ? ` — “${addaHit.title}”` : ''}`;
    const critHit = gameplay.critters?.nearest();
    if (critHit) return `<kbd>F</kbd>${gameplay.critters.foodInBag() ? 'Feed' : 'Watch quietly —'} ${critHit.c.name} the ${critHit.c.kind}, ${critHit.c.placeName}`;
    const groveHit = gameplay.grove?.nearest();
    if (groveHit) return `<kbd>F</kbd>${gameplay.grove.promptFor(groveHit.t)}`;
    if (gameplay.wall?.nearest()) return '<kbd>F</kbd>The Chalk Wall — read, chalk your line';
    if (gameplay.radio?.nearest()) return '<kbd>F</kbd>Campus Radio — request a song, dedicate it';
    if (gameplay.post?.nearest()) return `<kbd>F</kbd>${gameplay.post.promptText()}`;
    if (gameplay.kite?.nearest()) return `<kbd>F</kbd>${gameplay.kite.promptText()}`;
    if (gameplay.fireflies?.nearest()) return `<kbd>F</kbd>${gameplay.fireflies.promptText()}`;
    if (gameplay.parakeets?.nearest()) return `<kbd>F</kbd>${gameplay.parakeets.promptText()}`;
    if (gameplay.rangoli?.nearest()) return `<kbd>F</kbd>${gameplay.rangoli.promptText()}`;
    if (gameplay.shelf?.nearest()) return `<kbd>F</kbd>${gameplay.shelf.promptText()}`;
    if (gameplay.lost?.nearest()) return `<kbd>F</kbd>${gameplay.lost.promptText()}`;
    if (gameplay.garden?.nearest()) return `<kbd>F</kbd>${gameplay.garden.promptText()}`;
    const stFbP = gameplay.stars?.nearest(), sbFbP = gameplay.shaping?.nearest();
    if (stFbP && (!sbFbP || stFbP.d <= sbFbP.d)) return `<kbd>F</kbd>${gameplay.stars.promptText()}`;
    if (sbFbP) return `<kbd>F</kbd>${gameplay.shaping.promptText()}`;
    if (gameplay.bench?.nearest()) return `<kbd>F</kbd>${gameplay.bench.promptText()}`;
    if (gameplay.peacock?.nearest()) return `<kbd>F</kbd>${gameplay.peacock.promptText()}`;
    if (gameplay.tale?.nearest()) return `<kbd>F</kbd>${gameplay.tale.promptText()}`;
    if (gameplay.maggi?.nearest()) return `<kbd>F</kbd>${gameplay.maggi.promptText()}`;
    if (gameplay.xerox?.nearest()) return `<kbd>F</kbd>${gameplay.xerox.promptText()}`;
    if (gameplay.barber?.nearest()) return `<kbd>F</kbd>${gameplay.barber.promptText()}`;
    if (gameplay.tailor?.nearest()) return `<kbd>F</kbd>${gameplay.tailor.promptText()}`;
    if (gameplay.cobbler?.nearest()) return `<kbd>F</kbd>${gameplay.cobbler.promptText()}`;
    if (gameplay.puncture?.nearest()) return `<kbd>F</kbd>${gameplay.puncture.promptText()}`;
    if (gameplay.watchman?.nearest()) return `<kbd>F</kbd>${gameplay.watchman.promptText()}`;
    if (gameplay.parrot?.nearest()) return `<kbd>F</kbd>${gameplay.parrot.promptText()}`;
    if (gameplay.flower?.nearest()) return `<kbd>F</kbd>${gameplay.flower.promptText()}`;
    if (gameplay.puri?.nearest()) return `<kbd>F</kbd>${gameplay.puri.promptText()}`;
    if (gameplay.paper?.nearest()) return `<kbd>F</kbd>${gameplay.paper.promptText()}`;
    if (gameplay.chess?.nearest()) return `<kbd>F</kbd>${gameplay.chess.promptText()}`;
    if (gameplay.coconut?.nearest()) return `<kbd>F</kbd>${gameplay.coconut.promptText()}`;
    if (gameplay.cat?.nearest()) return `<kbd>F</kbd>${gameplay.cat.promptText()}`;
    if (gameplay.balloon?.nearest()) return `<kbd>F</kbd>${gameplay.balloon.promptText()}`;
    if (gameplay.pigeons?.nearest()) return `<kbd>F</kbd>${gameplay.pigeons.promptText()}`;
    if (gameplay.kulfi?.nearest()) return `<kbd>F</kbd>${gameplay.kulfi.promptText()}`;
    if (gameplay.mehndi?.nearest()) return `<kbd>F</kbd>${gameplay.mehndi.promptText()}`;
    if (gameplay.poet?.nearest()) return `<kbd>F</kbd>${gameplay.poet.promptText()}`;
    if (gameplay.dosa?.nearest()) return `<kbd>F</kbd>${gameplay.dosa.promptText()}`;
    if (gameplay.cane?.nearest()) return `<kbd>F</kbd>${gameplay.cane.promptText()}`;
    if (gameplay.bhutta?.nearest()) return `<kbd>F</kbd>${gameplay.bhutta.promptText()}`;
    if (gameplay.fruit?.nearest()) return `<kbd>F</kbd>${gameplay.fruit.promptText()}`;
    const shop = gameplay.shops.nearest();
    if (shop) return `<kbd>F</kbd>${shop.shop.name} — food & drinks`;
    const giver = gameplay.missions.nearestGiver();
    if (giver) return `<kbd>F</kbd>Start mission: ${giver.def.title}`;
    if (gameplay.cricket?.nearest()) return '<kbd>F</kbd>Play cricket — chase 36 off 12';
    if (gameplay.hoops?.nearest()) return '<kbd>F</kbd>Play hoops — ten shots, free throw to half-court';
    if (gameplay.badminton?.nearest()) return '<kbd>F</kbd>Play badminton — singles, first to 11';
    if (gameplay.tabletennis?.nearest()) return '<kbd>F</kbd>Play table tennis — singles, first to 11';
    if (gameplay.carrom?.nearest()) return '<kbd>F</kbd>Play carrom — you are white, queen is 3 with a cover';
    if (gameplay.seminar?.atVenue()) return '<kbd>E</kbd>Sit — guest talk in the sem hall';
    const student = gameplay.social.nearestStudent();
    if (student) return `<kbd>F</kbd>Talk to ${student.p.name}`;
    if (gameplay.lake?.nearest('shore')) return `<kbd>F</kbd>Watch the shore birds — quietly, now`;
    return '';
  }
  function gameplayInteractLabel() {
    if (mode !== 'play' || player.flying || gameplay.panelOpen) return '';
    if (player.vehicle) return gameplay.fuel?.nearest() && Math.abs(player.vehicle.v) < 3 && !gameplay.fuel.filling ? 'Refuel' : '';
    if (gameplay.cricket?.active) return 'Swing';
    if (gameplay.hoops?.active) return gameplay.hoops.phase === 'charging' ? 'Shoot'
      : gameplay.hoops.phase === 'ready' && gameplay.hoops.wait <= 0 ? 'Charge' : '';
    if (gameplay.badminton?.active) return gameplay.badminton.phase === 'rally' ? 'Hit' : gameplay.badminton.phase === 'serve' && gameplay.badminton.wait <= 0 && gameplay.badminton.score.server === 'player' ? 'Serve' : '';
    if (gameplay.tabletennis?.active) return gameplay.tabletennis.phase === 'rally' ? 'Hit' : gameplay.tabletennis.phase === 'serve' && gameplay.tabletennis.wait <= 0 && gameplay.tabletennis.score.server === 'player' ? 'Serve' : '';
    if (gameplay.carrom?.active) return gameplay.carrom.score.turn !== 'player' ? ''
      : gameplay.carrom.phase === 'charging' ? 'Flick' : gameplay.carrom.phase === 'aim' ? 'Charge' : '';
    if (gameplay.seminar?.active) return 'Note';
    if (gameplay.adda?.active) return 'Clap';
    if (gameplay.kite?.active) return 'Tug';
    if (gameplay.academics?.studying) return 'Refocus';
    if (player.seat) return gameplay.seminar?.near() ? 'Seminar' : 'Study';
    if (gameplay.washroom?.active) return 'Cut break short';
    if (gameplay.washroom?.nearest()) return 'Washroom break';
    if (metro?.prompt(player)) return metro.riding ? 'Alight' : 'Board metro';
    if (gameplay.ghost?.nearest()) return 'Nila — speak softly';
    if (gameplay.lost?.nearest()?.kind === 'owner') return 'Return the lost thing';
    const fetchLabel = gameplay.animals?.fetchOffer();
    if (fetchLabel) return `Throw stick · ${fetchLabel.a.name}`;
    const animal = gameplay.animals?.nearest();
    if (animal) return `${gameplay.animals.foodInBag() ? 'Feed' : 'Pet'} ${animal.a.name}`;
    const museHitL = gameplay.muse?.nearest(), cornerHitL = gameplay.muse?.cornerNearest();
    if (cornerHitL && (!museHitL || cornerHitL.d <= museHitL.d)) return "Muse's corner";
    const postHitL = gameplay.post?.nearest();
    if (postHitL && (!museHitL || postHitL.d < museHitL.d))
      return gameplay.post.replyReady() ? 'Read her reply' : 'Postbox';
    const kiteHitL = gameplay.kite?.nearest();
    if (kiteHitL && (!museHitL || kiteHitL.d < museHitL.d)) return kiteHitL.night || kiteHitL.drizzle ? 'Kite crate' : 'Fly the kite';
    const ffHitL = gameplay.fireflies?.nearest();
    if (ffHitL && (!museHitL || ffHitL.d < museHitL.d)) return ffHitL.jar > 0 ? 'Let them go' : 'Catch a firefly';
    const pkHitL = gameplay.parakeets?.nearest();
    if (pkHitL && (!museHitL || pkHitL.d < museHitL.d)) return 'Parakeets · Mithu';
    const rgHitL = gameplay.rangoli?.nearest();
    if (rgHitL && (!museHitL || rgHitL.d < museHitL.d)) return 'Rangoli Circle';
    const shHitL = gameplay.shelf?.nearest();
    if (shHitL && (!museHitL || shHitL.d < museHitL.d)) return 'Book-Swap Shelf';
    const lfHitL = gameplay.lost?.nearest();
    if (lfHitL && (!museHitL || lfHitL.d < museHitL.d)) return lfHitL.kind === 'owner' ? 'Return the lost thing' : 'Lost & Found';
    const gdHitL = gameplay.garden?.nearest();
    if (gdHitL && (!museHitL || gdHitL.d < museHitL.d)) return 'Mess Garden';
    const stHitL = gameplay.stars?.nearest(), sbHitL = gameplay.shaping?.nearest();
    if (stHitL && (!sbHitL || stHitL.d <= sbHitL.d) && (!museHitL || stHitL.d < museHitL.d)) return 'Star Club';
    if (sbHitL && (!museHitL || sbHitL.d < museHitL.d)) return 'Shaping Book';
    const bnHitL = gameplay.bench?.nearest();
    if (bnHitL && (!museHitL || bnHitL.d < museHitL.d)) return 'Listening Bench';
    const pcHitL = gameplay.peacock?.nearest();
    if (pcHitL && (!museHitL || pcHitL.d < museHitL.d)) return 'Mayura';
    const tlHitL = gameplay.tale?.nearest();
    if (tlHitL && (!museHitL || tlHitL.d < museHitL.d)) return 'Story Hour';
    const mgHitL = gameplay.maggi?.nearest();
    if (mgHitL && (!museHitL || mgHitL.d < museHitL.d)) return 'Maggi Point';
    const xrHitL = gameplay.xerox?.nearest();
    const bbHitL = gameplay.barber?.nearest();
    if (bbHitL && (!museHitL || bbHitL.d < museHitL.d)) return 'Barber';
    const tl2HitL = gameplay.tailor?.nearest();
    if (tl2HitL && (!museHitL || tl2HitL.d < museHitL.d)) return 'Tailor';
    const cbHitL = gameplay.cobbler?.nearest();
    if (cbHitL && (!museHitL || cbHitL.d < museHitL.d)) return 'Cobbler';
    const ppHitL = gameplay.puncture?.nearest();
    if (ppHitL && (!museHitL || ppHitL.d < museHitL.d)) return 'Puncture Point';
    const wmHitL = gameplay.watchman?.nearest();
    if (wmHitL && (!museHitL || wmHitL.d < museHitL.d)) return 'Night Watchman';
    const paHitL = gameplay.parrot?.nearest();
    if (paHitL && (!museHitL || paHitL.d < museHitL.d)) return 'Parrot Astrologer';
    const flHitL = gameplay.flower?.nearest();
    if (flHitL && (!museHitL || flHitL.d < museHitL.d)) return 'Flower Akka';
    const puHitL = gameplay.puri?.nearest();
    if (puHitL && (!museHitL || puHitL.d < museHitL.d)) return 'Pani Puri Cart';
    const npHitL = gameplay.paper?.nearest();
    if (npHitL && (!museHitL || npHitL.d < museHitL.d)) return 'Morning Paper';
    const chHitL = gameplay.chess?.nearest();
    if (chHitL && (!museHitL || chHitL.d < museHitL.d)) return 'Chess Corner';
    const coHitL = gameplay.coconut?.nearest();
    if (coHitL && (!museHitL || coHitL.d < museHitL.d)) return 'Tender Coconut Cart';
    const ctHitL = gameplay.cat?.nearest();
    if (ctHitL && (!museHitL || ctHitL.d < museHitL.d)) return 'Pattu the Cat';
    const blHitL = gameplay.balloon?.nearest();
    if (blHitL && (!museHitL || blHitL.d < museHitL.d)) return 'Balloon Bunch';
    const pgHitL = gameplay.pigeons?.nearest();
    if (pgHitL && (!museHitL || pgHitL.d < museHitL.d)) return 'The Pigeons';
    const kfHitL = gameplay.kulfi?.nearest();
    if (kfHitL && (!museHitL || kfHitL.d < museHitL.d)) return 'Kulfi Cart';
    const mhHitL = gameplay.mehndi?.nearest();
    if (mhHitL && (!museHitL || mhHitL.d < museHitL.d)) return 'Mehndi Corner';
    const ptHitL = gameplay.poet?.nearest();
    if (ptHitL && (!museHitL || ptHitL.d < museHitL.d)) return 'Typewriter Poems';
    const dsHitL = gameplay.dosa?.nearest();
    if (dsHitL && (!museHitL || dsHitL.d < museHitL.d)) return 'Dosa Tawa';
    const cnHitL = gameplay.cane?.nearest();
    if (cnHitL && (!museHitL || cnHitL.d < museHitL.d)) return 'Sugarcane Press';
    const bhHitL = gameplay.bhutta?.nearest();
    if (bhHitL && (!museHitL || bhHitL.d < museHitL.d)) return 'Bhutta Brazier';
    const frHitL = gameplay.fruit?.nearest();
    if (frHitL && (!museHitL || frHitL.d < museHitL.d)) return 'Fruit Cart';
    if (xrHitL && (!museHitL || xrHitL.d < museHitL.d)) return 'Xerox Counter';
    if (museHitL) return 'Talk · Muse';
    const streetLabel = gameplay.street?.nearest();
    if (streetLabel) return streetLabel.kind === 'cow' ? `Greet ${gameplay.street.cow.name}` : 'Chai stall';
    if (gameplay.lake?.nearest('watcher')) return 'Birdwatcher';
    if (gameplay.adda?.nearest()) return 'Join adda';
    const critLabel = gameplay.critters?.nearest();
    if (critLabel) return `${gameplay.critters.foodInBag() ? 'Feed' : 'Watch'} ${critLabel.c.name}`;
    const groveLabel = gameplay.grove?.nearest();
    if (groveLabel) return groveLabel.t.planted ? `Water ${groveLabel.t.name}` : `Plant ${groveLabel.t.name}`;
    if (gameplay.wall?.nearest()) return 'Chalk Wall';
    if (gameplay.radio?.nearest()) return 'Campus Radio';
    if (gameplay.post?.nearest()) return gameplay.post.replyReady() ? 'Read her reply' : 'Postbox';
    if (gameplay.kite?.nearest()) { const kh = gameplay.kite.nearest(); return kh.night || kh.drizzle ? 'Kite crate' : 'Fly the kite'; }
    if (gameplay.fireflies?.nearest()) return gameplay.fireflies.jar > 0 ? 'Let them go' : 'Catch a firefly';
    if (gameplay.parakeets?.nearest()) return 'Parakeets · Mithu';
    if (gameplay.rangoli?.nearest()) return 'Rangoli Circle';
    if (gameplay.shelf?.nearest()) return 'Book-Swap Shelf';
    if (gameplay.lost?.nearest()) return gameplay.lost.nearest().kind === 'owner' ? 'Return the lost thing' : 'Lost & Found';
    if (gameplay.garden?.nearest()) return 'Mess Garden';
    const stFbL = gameplay.stars?.nearest(), sbFbL = gameplay.shaping?.nearest();
    if (stFbL && (!sbFbL || stFbL.d <= sbFbL.d)) return 'Star Club';
    if (sbFbL) return 'Shaping Book';
    if (gameplay.bench?.nearest()) return 'Listening Bench';
    if (gameplay.peacock?.nearest()) return 'Mayura';
    if (gameplay.tale?.nearest()) return 'Story Hour';
    if (gameplay.maggi?.nearest()) return 'Maggi Point';
    if (gameplay.xerox?.nearest()) return 'Xerox Counter';
    if (gameplay.barber?.nearest()) return 'Barber';
    if (gameplay.tailor?.nearest()) return 'Tailor';
    if (gameplay.cobbler?.nearest()) return 'Cobbler';
    if (gameplay.puncture?.nearest()) return 'Puncture Point';
    if (gameplay.watchman?.nearest()) return 'Night Watchman';
    if (gameplay.parrot?.nearest()) return 'Parrot Astrologer';
    if (gameplay.flower?.nearest()) return 'Flower Akka';
    if (gameplay.puri?.nearest()) return 'Pani Puri Cart';
    if (gameplay.paper?.nearest()) return 'Morning Paper';
    if (gameplay.chess?.nearest()) return 'Chess Corner';
    if (gameplay.coconut?.nearest()) return 'Tender Coconut Cart';
    if (gameplay.cat?.nearest()) return 'Pattu the Cat';
    if (gameplay.balloon?.nearest()) return 'Balloon Bunch';
    if (gameplay.pigeons?.nearest()) return 'The Pigeons';
    if (gameplay.kulfi?.nearest()) return 'Kulfi Cart';
    if (gameplay.mehndi?.nearest()) return 'Mehndi Corner';
    if (gameplay.poet?.nearest()) return 'Typewriter Poems';
    if (gameplay.dosa?.nearest()) return 'Dosa Tawa';
    if (gameplay.cane?.nearest()) return 'Sugarcane Press';
    if (gameplay.bhutta?.nearest()) return 'Bhutta Brazier';
    if (gameplay.fruit?.nearest()) return 'Fruit Cart';
    const shop = gameplay.shops.nearest(); if (shop) return shop.shop.name;
    const giver = gameplay.missions.nearestGiver(); if (giver) return 'Mission';
    if (gameplay.cricket?.nearest()) return 'Cricket';
    if (gameplay.hoops?.nearest()) return 'Hoops';
    if (gameplay.badminton?.nearest()) return 'Badminton';
    if (gameplay.tabletennis?.nearest()) return 'Table tennis';
    if (gameplay.carrom?.nearest()) return 'Carrom';
    const student = gameplay.social.nearestStudent(); if (student) return `Talk · ${student.p.name.split(' ')[0]}`;
    if (gameplay.lake?.nearest('shore')) return 'Watch birds';
    return '';
  }
  const seatTaken = (x, z, y) => crowd?.occupied(x, z, y) ?? false;

  // Ride / get off with E (or the on-screen button).
  const prompt = document.getElementById('prompt'), speedo = document.getElementById('speedo');
  const panelEl = document.getElementById('panel'), bigmapEl = document.getElementById('bigmap');
  let nearHit = null, rideLabel = '';
  function interact() {
    if (mode !== 'play') return;
    if (gameplay.cricket?.active) { gameplay.cricket.quit('You walked off. The dugout boos, gently.'); return; }
    if (gameplay.hoops?.active) { gameplay.hoops.quit('You walked off. The court regular keeps your spot warm.'); return; }
    if (gameplay.badminton?.active) { gameplay.badminton.quit('You walked off mid-match.'); return; }
    if (gameplay.tabletennis?.active) { gameplay.tabletennis.quit('You walked off mid-match.'); return; }
    if (gameplay.carrom?.active) { gameplay.carrom.quit('You walked off mid-board.'); return; }
    if (gameplay.adda?.active) { gameplay.adda.quit(); return; }
    if (gameplay.kite?.active) { gameplay.kite.quit(); return; }
    if (player.vehicle) { if (player.creative || Math.abs(player.vehicle.v) < 3) { player.dismount(); } return; }
    if (player.seat) { player.standUp(); return; }
    if (lifts.interact(player.pos, player.keys.has('ShiftLeft') || player.keys.has('ShiftRight'))) return;
    if (nearHit) { const v = garage.take(nearHit); player.mount(v); nearHit = null; return; }
    const seat = player.benchNear(seatTaken, true);
    if (seat?.single) crowd?.vacate?.(seat.x, seat.z, seat.y);
    player.sit(seat);
  }
  addEventListener('keydown', e => { if (e.code === 'KeyE' && !e.repeat && !cheatKey(e) && !gameplay.panelOpen) interact(); }); // E only: F is the gameplay interact (fuel/shop/talk) — binding F here too dismounted the rider the instant the fuel panel opened, so fuelling silently did nothing
  // Mouse click interacts like F, desktop-style: a short, still left click on
  // the canvas. The click that engages pointer lock (or fallback capture on
  // iPad, which has no lock) does not interact — it was aiming at the
  // capture, not the shop; a drag-look never does. Captured clicks after
  // that interact, as locked clicks do.
  {
    let down = null;
    canvas.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button === 0) {
        // ui's immerse() runs on this same press, so capture engaged <100 ms
        // ago was engaged BY this press, not before it.
        const was = !!document.pointerLockElement || (mouseCaptured() && performance.now() - captureEngagedAt() > 100);
        down = { x: e.clientX, y: e.clientY, t: performance.now(), locked: was };
      }
    });
    canvas.addEventListener('click', e => {
      if (!down) return;
      const click = Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6 && performance.now() - down.t < 400;
      const wasLocked = down.locked; down = null;
      if (!click || mode !== 'play' || gameplay.panelOpen) return;
      if (wasLocked || (!document.pointerLockElement && !mouseCaptured())) interactGameplay();
    });
  }
  const rideBtn = document.createElement('button'); rideBtn.className = 'ride-btn'; rideBtn.textContent = 'Ride';
  document.getElementById('hud').append(rideBtn); rideBtn.addEventListener('click', interact);
  // hudVehicle runs every frame; identical innerHTML/textContent/class writes still re-parse
  // nodes and invalidate layout, so every DOM write below is behind a change check.
  const hudCache = {};
  const setHud = (key, value, apply) => { if (hudCache[key] !== value) { hudCache[key] = value; apply(); } };
  const setPrompt = (html, on) => setHud('prompt', `${on ? 1 : 0}|${html}`, () => {
    prompt.innerHTML = html; prompt.classList.toggle('on', on);
  });
  const setRide = (text, on, label) => { rideLabel = label; setHud('ride', `${on ? 1 : 0}|${text}`, () => {
    rideBtn.textContent = text; rideBtn.classList.toggle('on', on);
  }); };
  const speedoNum = speedo.querySelector('b'), gearEl = speedo.querySelector('.gear');
  function hudVehicle() {
    if (player.vehicle) {
      const v = player.vehicle;
      const canOff = player.creative || Math.abs(v.v) < 3;
      const fuelPrompt = gameplayPrompt();
      setPrompt([canOff ? `<kbd>E</kbd>Get off the ${v.m.name}` : '', fuelPrompt].filter(Boolean).join(' &nbsp;·&nbsp; '),
        (canOff || !!fuelPrompt) && mode === 'play');
      setHud('speedoOn', true, () => speedo.classList.add('on'));
      const kmh = String(Math.round((v.fly ? Math.hypot(v.vx, v.vy, v.vz) : Math.abs(v.v)) * 3.6));
      setHud('kmh', kmh, () => { speedoNum.textContent = kmh; });
      // Gear and revs under the speed (the bicycle has neither).
      const sp = specFor(v.key, v.m);
      const g = sp.watts || v.fly ? '' : sp.cvt ? 'D' : v.gear < 0 ? 'R' : String(v.gear);
      const rf = sp.watts || v.fly ? 0 : Math.min(1, (v.rpm || 0) / sp.rev), key = `${g}|${Math.round(rf * 40)}`;
      if (gearEl.dataset.k !== key) {
        gearEl.dataset.k = key;
        gearEl.innerHTML = g ? `${g}<span class="bar"><u class="${rf > 0.92 ? 'red' : ''}" style="width:${(rf * 100).toFixed(0)}%"></u></span>` : '';
      }
      setRide('Off', true, 'Exit');
      return;
    }
    setHud('speedoOn', false, () => speedo.classList.remove('on'));
    if ((gameplay.cricket?.active || gameplay.hoops?.active || gameplay.badminton?.active || gameplay.tabletennis?.active || gameplay.carrom?.active || gameplay.kite?.active) && mode === 'play') { setPrompt(gameplayPrompt(), true); setRide('Walk off', true, 'Walk off'); nearHit = null; return; }
    if (player.seat && mode === 'play') { setPrompt(gameplay.seminar?.active ? `${gameplayPrompt()} · <kbd>E</kbd>Slip out` : gameplay.academics?.studying ? '<kbd>F</kbd>Refocus · <kbd>E</kbd>Stand up' : gameplay.seminar?.near() ? '<kbd>F</kbd>Guest talk · <kbd>E</kbd>Stand up' : '<kbd>F</kbd>Study / exam · <kbd>E</kbd>Stand up', true); setRide('Stand', true, 'Stand'); nearHit = null; return; }
    const lift = mode === 'play' && !player.vehicle ? lifts.label(player.pos) : '';
    if (lift) { setPrompt(lift.includes('walk in') ? lift : `<kbd>E</kbd>${lift}`, true); setRide('Lift', true, 'Lift'); nearHit = null; return; }
    nearHit = mode === 'play' ? garage.nearest(player.pos.x, player.pos.z, 2.6, player.pos.y) : null;
    const m = nearHit ? MODELS[nearHit.live ? nearHit.live.key : nearHit.parked.key] : null;
    const bench = !m && mode === 'play' && !player.flying && player.benchNear(seatTaken, true);
    const gp = gameplayPrompt();
    // Interior seats are not benches, and in the sem hall the guest-talk
    // prompt already says Sit — don't offer E twice.
    const ride = m ? `<kbd>E</kbd>${m.kind === 'car' ? 'Drive' : 'Ride'} the ${m.name}`
      : bench && !gp.includes('guest talk') ? (bench.single ? '<kbd>E</kbd>Sit' : '<kbd>E</kbd>Sit on the bench') : '';
    setPrompt(gp && ride ? `${gp} &nbsp;·&nbsp; ${ride}` : gp || ride, !!(m || bench || gp));
    setRide(bench ? 'Sit' : 'Ride', !!(m || bench), m ? (m.kind === 'car' ? 'Drive' : 'Ride') : bench ? 'Sit' : '');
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
  const simStep = () => { player.update(1 / 60); lifts.update(1 / 60, player); if (mode === 'spectate') spectator.update(1 / 60); crowd?.update(1 / 60, camera, player.pos); metro?.update(1 / 60, player); studentTraffic.update(1 / 60, player, crowd); gameplay.update(1 / 60, mode); };
  const api = window.pes = {
    ready: false, world, scene, camera, renderer, player, garage, crowd, spatial, lifts, headlight, beamPool, gameplay, metro, traffic, studentTraffic, props,
    settings, applyQuality, ui, post: () => post, groundSize: () => groundSizeCur,
    cheat: code => gameplay.phone.cheatByCode(code),
    touch,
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
    ride() { const hit = garage.nearest(player.pos.x, player.pos.z, 6, player.pos.y); if (hit) player.mount(garage.take(hit)); return !!hit; },
    frames(n = 1, withUI = false) { for (let i = 0; i < n; i++) frame(1 / 60, !withUI); },
    /** Advance the simulation by `seconds` in fixed 1/60 s steps without rendering (deterministic tests). */
    sim(seconds) { for (let i = 0, n = Math.round(seconds * 60); i < n; i++) simStep(); },
    /** Step until `done()` holds; false if it still doesn't after `max` seconds. */
    simUntil(done, max = 5) { for (let i = 0, n = Math.round(max * 60); i < n && !done(); i++) simStep(); return done(); },
    /** Mount `v` (default: the nearest ride) and step until the student is in the seat, in the riding pose. */
    seat(v) {
      if (v) player.mount(garage.take({ live: v })); else api.ride();
      const seated = api.simUntil(() => player.seated);
      simStep(); // the slide's last step returns before the riding pose is set
      return seated;
    },
    stats() { const i = renderer.info; return { ms: +frameMs.toFixed(2), calls: i.render.calls, tris: i.render.triangles, geos: i.memory.geometries, dpr: renderer.getPixelRatio() }; },
    bench(n = 60) {
      const gl = renderer.getContext(), pix = new Uint8Array(4);
      const t0 = performance.now();
      for (let i = 0; i < n; i++) {
        frame(1 / 60, true);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pix);
      }
      return { msPerFrame: +((performance.now() - t0) / n).toFixed(2), ...api.stats() };
    },
    boot: () => window.__boot ?? [],
    deckAudit() {
      const len = d => d.pts.reduce((a, q, i) => i ? a + Math.hypot(q[0] - d.pts[i - 1][0], q[1] - d.pts[i - 1][1]) : 0, 0);
      const orphans = [];
      world.decks.forEach((d, i) => {
        if (d.kind === 'rail' && len(d) < 90) { orphans.push(`rail fragment ${i}`); return; }
        for (const p of [d.pts[0], d.pts[d.pts.length - 1]]) {
          const edge = Math.min(p[0] - world.bounds[0], world.bounds[2] - p[0], p[1] - world.bounds[1], world.bounds[3] - p[1]);
          const nearOther = world.decks.some((o, j) => j !== i && o.pts.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 16));
          const rampLanding = d.kind === 'road' && len(d) < 220 && d.w <= 11;
          const stationSlab = d.w > 11;
          if (edge > 60 && !nearOther && !rampLanding && !stationSlab) orphans.push(`deck ${i} ${d.kind} end ${p}`);
        }
      });
      return { decks: world.decks.length, orphans };
    },
    placementAudit() {
      const list = [...(props.userData.placements ?? [])];
      for (const t of world.trees ?? []) list.push({ kind: 'tree', x: t[0], z: t[1], rot: 0, hw: 0.28, hd: 0.28 });
      for (const r of garage.parked) {
        const m = MODELS[r.key];
        const inParking = (world.areas ?? []).some(a => a.kind === 'parking' && inPoly(r.x, r.z, a.pts));
        list.push({ kind: `parked-${r.key}`, x: r.x, z: r.z, rot: r.h, hw: (m.width ?? 1.8) / 2, hd: (m.len ?? 4) / 2,
          allow: inParking ? 'mapped parking area' : undefined });
      }
      const placed = auditPlacements(world, list);
      const collision = auditCollision(world, phys, heightAt);
      // Spawns, NPC stand/sit spots and the guard-booth regression: the audit
      // must flag the booth's old in-road coordinates, or it has a hole again.
      const spawnClear = roadClearance(world, world.spawn.x, world.spawn.z).clearance;
      const spotsInRoad = (world.spots ?? []).filter(s => roadClearance(world, s.x ?? s[0], s.z ?? s[1]).clearance < 0.3).length;
      const isEC = (world.places ?? []).some(p => p.name === 'Plaza');
      const guardRegression = isEC
        ? auditPlacements(world, [{ kind: 'guard-booth-old', x: -208, z: 302, rot: 0, hw: 1.5, hd: 1.5 }]).violations
        : null;
      return { ...placed, collision, spawnClear: +spawnClear.toFixed(2), spotsInRoad,
        spots: (world.spots ?? []).length, guardRegression,
        violations: placed.violations + collision.violations + (spawnClear < 0.3 ? 1 : 0) };
    },
    /** Triangles actually queued, by mesh name, so a profile can see what the frame is made of. */
    triangles() {
      const groups = {};
      scene.traverse(o => {
        if (!o.visible || !(o.isMesh || o.isInstancedMesh) || !o.geometry) return;
        const geo = o.geometry;
        const base = geo.index ? geo.index.count / 3 : (geo.attributes.position ? geo.attributes.position.count / 3 : 0);
        const n = o.isInstancedMesh ? o.count : 1;
        if (!n || !base) return;
        let p = o, named = '';
        for (let k = 0; k < 4 && p; k++) { if (p.name) { named = p.name; break; } p = p.parent; }
        const key = named || `${o.type}/${o.parent?.type || ''}`;
        const g = groups[key] ?? (groups[key] = { tris: 0, calls: 0 });
        g.tris += base * n; g.calls += 1;
      });
      return Object.entries(groups).map(([k, v]) => [k, v.tris | 0, v.calls]).sort((a, b) => b[1] - a[1]).slice(0, 14);
    },
  };

  function pull() {
    const x = mode === 'play' ? player.pos.x : camera.position.x;
    const z = mode === 'play' ? player.pos.z : camera.position.z;
    const r = machine.near, b = machine.perFrame;
    buildings.userData.loadAround(x, z, r, b);
    // Interior cells are 120 m and loadAround tests the cell centre, which can be 85 m from a
    // player standing in the cell's corner: a 70 m radius left corner rooms unbuilt (no floor
    // solid, no furniture) until the player wandered toward the centre. 90 m covers the cell.
    interiors.userData.loadAround(x, z, Math.min(r, 90), b);
    trees.userData.loadAround(x, z, r, b);
    if (mode === 'title' && world.flyby?.length) {
      const i = Math.floor(flyT / 14) % world.flyby.length;
      const t = world.flyby[(i + 1) % world.flyby.length].target;
      buildings.userData.loadAround(t[0], t[1], r, 1);
      interiors.userData.loadAround(t[0], t[1], r, 1);
      trees.userData.loadAround(t[0], t[1], r, 1);
    }
  }
  const waterAreas = (world.areas ?? []).filter(a => (a.kind === 'water' || a.kind === 'pool') && a.pts?.length > 2)
    .map(a => {
      const hs = a.pts.map(([x, z]) => heightAt(x, z)).sort((x, y) => x - y);
      return { pts: a.pts, level: hs[Math.floor(hs.length * 0.75)] + 0.1 };
    });
  const inPoly = (x, z, pts) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const xi = pts[i][0], zi = pts[i][1], xj = pts[j][0], zj = pts[j][1]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
  function frame(dt, forced = false) {
    pull();
    pad.poll(dt);
    if (settings.clock === 'real') hour = localHour();
    ENV.uTime.value += dt;
    if (mode === 'title') flyby(dt);
    else if (mode === 'spectate') { player.update(dt); spectator.update(dt); focus.set(camera.position.x, heightAt(camera.position.x, camera.position.z), camera.position.z); }
    else { player.update(dt); focus.copy(player.pos); }
    if (api.freeCam) { const [x, y, z, tx, ty, tz] = api.freeCam; camera.position.set(x, y, z); camera.lookAt(tx, ty, tz); focus.set(tx, heightAt(tx, tz), tz); }
    crowd?.update(dt, camera, mode === 'title' ? null : player.pos);
    metro?.update(dt, mode === 'play' ? player : null);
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
      rpm: ridden && !ridden.fly && ridden.rpm ? ridden.rpm / specFor(ridden.key, ridden.m).rev : null,
      kind: ridden?.m.kind,
      hit: player.hit, land: player.land, impact: ridden?.impact ?? 0,
      murmur: murmur.level, pan: murmur.pan, screech: ridden?.screech ?? 0, throttle: ridden?._inp?.thr,
    });
    const st = sky.update(hour, focus);
    if (fogMul !== 1 && scene.fog) scene.fog.density *= fogMul;
    player.waterY = null;
    for (const w of waterAreas) if (inPoly(player.pos.x, player.pos.z, w.pts)) { player.waterY = w.level; break; }
    if (player.vehicle) player.vehicle.night = st.night; // lightsOn is the vehicle's (auto at night, L toggles)
    garage.night = st.night; studentTraffic.night = st.night; // abandoned + student vehicles follow the hour too
    gameplay.update(dt, mode);
    // The shadow map is snapped to a 1 m grid and redrawn when that cell or the sun moves,
    // and at least four times a second so moving students/vehicles do not leave frozen
    // shadows that jump. (The old 4 m snap made every shadow in view step ~11x a second
    // at riding speed, which read as flicker.)
    if (sky.sun.castShadow) {
      sky.sun.shadow.autoUpdate = false;
      const qx = Math.round(focus.x), qy = Math.round(focus.y), qz = Math.round(focus.z), hk = (hour * 4) | 0;
      sky.sun.target.position.set(qx, qy, qz);
      sky.sun.position.copy(sky.sun.target.position).addScaledVector(ENV.uSunDir.value, 400);
      shadowSnap.t = (shadowSnap.t ?? 0) + dt;
      if (qx !== shadowSnap.x || qy !== shadowSnap.y || qz !== shadowSnap.z || hk !== shadowSnap.h || shadowSnap.t > 0.25) {
        shadowSnap.x = qx; shadowSnap.y = qy; shadowSnap.z = qz; shadowSnap.h = hk; shadowSnap.t = 0;
        sky.sun.shadow.needsUpdate = true;
      }
    }
    facade.userData.uniforms.uNight.value = st.night; facadeIn.userData.uniforms.uNight.value = st.night;
    props.userData.setNight(st.night);
    props.userData.updateNightLights?.(camera.position, dt);
    {
      const v = mode === 'title' ? null : player.vehicle, on = !!v && !!v.lightsOn;
      const want = on ? (v.m.kind === 'car' ? (v.m.bus ? 160 : 130) : 95) : 0;
      headlight.intensity += (want - headlight.intensity) * Math.min(1, dt * 12);
      if (headlight.intensity < 0.05 && !on) headlight.intensity = 0;
      if (v) {
        const fx = Math.sin(v.heading), fz = Math.cos(v.heading), front = (v.m.len ?? 4) * 0.5;
        headlight.position.set(v.x + fx * front, v.y + (v.m.bus ? 1.0 : 0.8), v.z + fz * front);
        headlight.target.position.set(v.x + fx * (front + 36), v.y - 1.4, v.z + fz * (front + 36));
        headlight.target.updateMatrixWorld();
        // The pool lies on the ground the beam hits, not at vehicle height:
        // flying (or a deck edge) left a glowing ellipse floating in the air,
        // and it glowed at full strength in daylight with the lights on by hand.
        const px = v.x + fx * (front + 13), pz = v.z + fz * (front + 13);
        const gy = spatial.groundAt(px, pz, v.y + 0.5);
        beamPool.position.set(px, gy + 0.07, pz);
        beamPool.rotation.y = v.heading;
        const heightFade = Math.max(0, 1 - Math.max(0, v.y - gy - 2) / 18);
        beamPool.userData.want = on ? 0.34 * Math.max(0, Math.min(1, (st.night - 0.2) / 0.8)) * heightFade : 0;
      }
      beamPool.material.opacity += ((beamPool.userData.want ?? 0) - beamPool.material.opacity) * Math.min(1, dt * 10);
      if (!v) beamPool.material.opacity = 0;
    }
    trees.userData.updateLOD(camera.position);
    cover.userData.update(camera.position);
    garage.lod(camera.position, dt);
    traffic?.update(dt, camera.position, mode === 'play' ? [{ x: player.pos.x, z: player.pos.z, y: player.pos.y }, ...(gameplay.street?.obstacles() ?? [])] : (gameplay.street?.obstacles() ?? [])); // traffic brakes for the cow too
    studentTraffic.update(dt, mode === 'play' ? player : null, crowd);
    // On foot, traffic is solid from the side too (it already brakes head-on).
    if (mode === 'play' && !player.vehicle && !player.flying && !player.creative) {
      traffic?.pushOut(player.pos); studentTraffic.pushOut(player.pos); garage.pushOut(player.pos); gameplay.street?.pushOut(player.pos); gameplay.lake?.pushOut(player.pos); // cow, stall, commuters, lake walkers are solid too
    }
    interiors.userData.update(dt, camera.position);
    if (mode !== 'title') lifts.update(dt, mode === 'play' ? player : null);
    renderer.info.reset();
    const golden = Math.max(0, 1 - Math.abs(hour - 17.6) / 1.2) + Math.max(0, 1 - Math.abs(hour - 6.6) / 0.9);
    {
      const gy = heightAt(player.pos.x, player.pos.z), air = Math.max(0, player.pos.y - gy);
      blob.visible = mode !== 'title' && !player.vehicle;
      blob.position.set(player.pos.x, Math.max(gy, player.pos.y - air) + 0.04, player.pos.z);
      const bs = 0.95 + Math.min(air, 6) * 0.16;
      blob.scale.set(bs, 1, bs * 1.25);
      blob.material.opacity = 0.4 / (1 + air * 0.55) * (1 - st.night * 0.55);
    }
    life?.update(dt, camera, st.night);
    // Paused (pause panel, settings, big map) the full scene + post chain used
    // to render at display rate behind a static panel. The world still
    // simulates; only the draw throttles to twice a second, plus one draw
    // whenever quality/resize cleared the canvas. Forced frames (checks,
    // snapshots) always draw.
    pauseRenderT += dt;
    if (mode !== 'paused' || forced || pauseRenderT > 0.5 || qualityKey !== renderedKey) {
      pauseRenderT = 0; renderedKey = qualityKey;
      post.render(st.night, Math.min(1, golden), ENV.uTime.value);
    }
    if (!forced) {
      ui.frame(dt, hour, mode); hudVehicle();
      // The touch label re-runs every nearest() scan the prompt just ran;
      // on keyboard/mouse the buttons are hidden, so only pay for it while
      // touch is the live input (first touch flips touchMode, next frame
      // labels correctly). Panel elements are cached, not looked up (run 47).
      touch.frame({
        dt, mode, vehicle: !!player.vehicle, bike: !!player.vehicle && player.vehicle.m.kind !== 'car',
        creative: player.creative, flying: player.flying,
        panelOpen: gameplay.panelOpen || !panelEl.hidden || !bigmapEl.hidden,
        interactLabel: touchMode() ? gameplayInteractLabel() : '', rideLabel,
        impact: player.vehicle?.impact ?? player.hit ?? 0,
      });
    }
  }
  function loop(now) {
    const rawDt = Math.min(0.05, (now - last) / 1000); last = now;
    const dt = rawDt * timeScale;
    const t0 = performance.now();
    frame(dt);
    frameMs = frameMs * 0.95 + (performance.now() - t0) * 0.05;
    if (settings.quality === 'auto' && mode !== 'title' && mode !== 'paused') {
      // See adaptive.js: sustained smoothed frame time, cooldown between changes, and a climb
      // threshold a 60 Hz panel can actually beat so a hitch cannot ratchet resolution down.
      if (stepAdaptive(adaptive, rawDt, { tablet: machine.tablet, maxDpr: Math.min(1.5, devicePixelRatio) })) {
        autoDpr = adaptive.dpr; applyQuality();
      }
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
  mark('ready');
  frame(1 / 60, true);
  ui.ready();
  // Snapshot and step modes render only on demand (pes.frames), so a software-GL browser stays responsive.
  if (!params.has('shot') && !params.has('step')) requestAnimationFrame(t => { last = t; requestAnimationFrame(loop); });
  await tick(); await tick();
  api.ready = true;
}

boot().catch(e => { console.error(e); window.__fail?.(e.message); });
