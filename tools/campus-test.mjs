// Builds both real campuses in Node, with their real ground and collisions but nothing drawn, and checks where
// things ended up. The handling checks place stalls on empty ground, so a stall that finds no room on the real
// Ring Road passed them all and was only missed by the boot check, after it was live.
// Usage: node tools/campus-test.mjs   (exits 1 if any check fails)
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const campus = process.argv[2];
if (!campus) {
  const failed = ['ec', 'rr'].filter(c => spawnSync(process.execPath, [fileURLToPath(import.meta.url), c], { stdio: 'inherit' }).status !== 0);
  process.exit(failed.length ? 1 : 0);
}

// The page this code expects. Every element answers any call with another element, and nothing is ever painted.
const noop = () => {};
const element = (width = 300, height = 150) => {
  const own = { width, height, style: {}, dataset: {}, children: [], hidden: false, textContent: '', innerHTML: '', value: '', checked: false,
    classList: { add: noop, remove: noop, toggle: noop, contains: () => false } };
  const make = {
    getContext: () => paint(self),
    querySelectorAll: q => q === '[data-bar]' ? ['hunger', 'thirst', 'energy', 'comfort', 'stamina', 'fuel'].map(bar => Object.assign(element(), { dataset: { bar } })) : [],
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
  };
  const self = new Proxy(own, {
    get(_, k) {
      if (k in own) return own[k];
      if (typeof k === 'symbol' || k === 'then') return undefined;
      if (/(?:Element|Node|Child|Sibling)$|^content$/.test(k)) return element();
      return make[k] ?? (() => element());
    },
  });
  return self;
};
const paint = canvas => new Proxy({ canvas }, {
  get(own, k) {
    if (k in own) return own[k];
    if (k === 'measureText') return s => ({ width: String(s).length * 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 });
    if (k === 'getImageData') return (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
    if (k === 'createImageData') return (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
    return /^create/.test(String(k)) ? () => ({ addColorStop: noop }) : noop;
  },
});
const page = {
  document: { createElement: () => element(), createElementNS: () => element(), getElementById: () => element(),
    querySelector: () => element(), querySelectorAll: () => [], addEventListener: noop, removeEventListener: noop,
    body: element(), head: element(), documentElement: Object.assign(element(), { dataset: { campus } }), pointerLockElement: null },
  window: globalThis, location: new URL(`http://localhost/${campus === 'rr' ? 'rr.html' : ''}?step`),
  localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
  addEventListener: noop, removeEventListener: noop, matchMedia: () => ({ matches: false, addEventListener: noop }),
  requestAnimationFrame: noop, Image: class {}, innerWidth: 1280, innerHeight: 720,
  OffscreenCanvas: class { constructor(w, h) { return element(w, h); } },
  Request: class { constructor(url) { this.url = url; } },
  fetch: () => new Promise(noop), // models only decorate; nothing here waits for one
};
for (const [k, value] of Object.entries(page)) Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
registerHooks({ load(url, context, next) { // Vite fills import.meta.env in; Node has none
  const r = next(url, context);
  if (url.includes('/src/') && r.source) r.source = String(r.source).replaceAll('import.meta.env', '({ BASE_URL: "/" })');
  return r;
} });

const src = path => import(`../src/${path}`);
const THREE = await import('three');
const [terrain, buildings, interiors, props, decks, metro, trees, { Spatial }, { createGameplay }, { stallsSoFar, APART }, { CLAIMS }] = await Promise.all(
  ['world/terrain.js', 'world/buildings.js', 'world/interiors.js', 'world/props.js', 'world/decks.js', 'world/metro.js',
    'world/trees.js', 'world/spatial.js', 'gameplay.js', 'world/spot.js', 'interplay.js'].map(src));

// The same steps as boot() in src/main.js, for everything that can stand in a stall's way.
const world = JSON.parse(fs.readFileSync(new URL(`../public/data/${campus}/world.json`, import.meta.url), 'utf8'));
const heightAt = terrain.makeHeight(world.terrain), noise = new THREE.Texture(), solids = [];
const solidsOf = tag => ({ push: (...list) => { for (const [a, b, c, d] of list) solids.push([a, b, c, d, tag]); } });
const facade = buildings.facadeMaterial(noise);
const streamed = [buildings.buildBuildings(world, facade, solidsOf('buildings')),
  interiors.buildInteriors(world, buildings.facadeMaterial(noise, 0.5), solidsOf('interiors'))];
buildings.buildCanopies(world, new THREE.MeshLambertMaterial(), solidsOf('canopy'), heightAt);
props.buildProps(world, facade, heightAt, solidsOf('props'));
decks.buildDecks(world, heightAt, solidsOf('decks'));
metro.buildMetro(world, heightAt, solidsOf('metro'));
streamed.push(trees.buildTrees(world, heightAt, solidsOf('trees')));
while (streamed.reduce((n, s) => n + s.userData.loadAround(0, 0, 1e9, 50), 0)); // load the whole campus, not what is near
const spatial = new Spatial(world, heightAt, solids);
for (const s of streamed) s.userData.use(spatial);

const player = { pos: { x: world.spawn.x, y: 0, z: world.spawn.z }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, state: {}, look: {}, vehicle: null, seat: null };
const api = createGameplay({ scene: new THREE.Scene(), world, player, spatial, sound: null, ui: null, traffic: null, crowd: null,
  garage: { live: [], vehicles: [], parked: [], nearest: () => null }, store: { get: (k, d) => d, set: () => true }, settings: {},
  getMode: () => 'play', getHour: () => 12, setHour: noop, setTimeScale: noop, setFog: noop, setFly: noop, spawnVehicle: noop,
  tourTeleport: noop, applyQuality: noop, cleanSettings: s => s, syncSettings: noop });

const failures = [], check = (pass, name) => { if (!pass) failures.push(name); };
const absent = Object.keys(api).filter(k => api[k] && typeof api[k] === 'object' && 'at' in api[k] && !api[k].at);
check(!absent.length, `every stall and prop finds a place to stand (missing: ${absent.join(', ')}; clearSpot in src/world/spot.js looks no further than its reach)`);
const close = Object.keys(CLAIMS.stall).flatMap(k => api[k]?.at ? stallsSoFar(api, k).filter(Boolean)
  .map(p => Math.hypot(p.x - api[k].at.x, p.z - api[k].at.z)).filter(d => d < APART).map(d => `${k} ${d.toFixed(1)} m`) : []);
check(!close.length, `every stall keeps ${APART} m from the others (too close: ${close.join(', ')})`);

for (const f of failures) console.log(`FAIL ${campus}: ${f}`);
if (!failures.length) console.log(`ok   ${campus}: every stall and prop has its place, ${solids.length} solids in the way`);
process.exit(failures.length ? 1 : 0);
