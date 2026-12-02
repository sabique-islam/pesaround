import * as THREE from 'three';
import { LOOKS } from './player.js';

// Campus crowd. Every body part is one InstancedMesh shared by all NPCs (7 draw calls in total), posed each frame
// from a distance-driven step phase, like the player. Walkers follow the baked path graph, groups stand and chat,
// and seated students fill classrooms, the library, the food court and the amphitheatre steps.
// Anyone past FAR metres is hidden once and left frozen; they wake again inside NEAR, so the boundary does not flicker.

const PARTS = {
  torso: () => new THREE.BoxGeometry(0.42, 0.56, 0.24).translate(0, 0.3, 0),
  head: () => new THREE.IcosahedronGeometry(0.13, 1).scale(1, 1.12, 1.02),
  hair: () => new THREE.SphereGeometry(0.138, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(1, 1.05, 1.06).translate(0, 0.03, -0.01),
  sleeve: () => new THREE.BoxGeometry(0.11, 0.3, 0.12).translate(0, -0.13, 0),
  fore: () => new THREE.BoxGeometry(0.09, 0.3, 0.1).translate(0, -0.42, 0),
  leg: () => legGeo(),
  bag: () => new THREE.BoxGeometry(0.34, 0.42, 0.16).translate(0, 0.32, -0.2),
};
function legGeo() {
  // Pants (white -> tinted per NPC) with dark shoes baked in as vertex colour.
  const a = new THREE.BoxGeometry(0.16, 0.86, 0.17).translate(0, -0.43, 0).toNonIndexed();
  const b = new THREE.BoxGeometry(0.13, 0.08, 0.26).translate(0, -0.88, 0.04).toNonIndexed();
  const n = a.attributes.position.count + b.attributes.position.count;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  pos.set(a.attributes.position.array); pos.set(b.attributes.position.array, a.attributes.position.array.length);
  for (let i = 0; i < n; i++) { const shoe = i >= a.attributes.position.count; col.set(shoe ? [0.16, 0.15, 0.14] : [1, 1, 1], i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
  return g;
}
const KURTA = ['#c0392b', '#e8d9c0', '#7a3b69', '#2e6b5e', '#d98e2b', '#f2efe8', '#384a7a', '#a2b8a0'];
const PANTS = [...LOOKS.pants, '#e9e4da', '#3f3f46'];
const UP = new THREE.Vector3(0, 1, 0);
const FAR = 260, NEAR = 240;
const fill = m => { m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.16;'); }; m.customProgramCacheKey = () => 'npcfill'; return m; };

export class Crowd {
  constructor(scene, world, spatial) {
    this.spatial = spatial;
    // Feet at y can step onto anything up to 0.45 m higher; with no y, street level.
    this.groundAt = (x, z, y) => spatial.groundAt(x, z, y == null ? undefined : y + 0.45);
    const nav = world.nav ?? { nodes: [], edges: [] };
    this.nodes = nav.nodes; this.adj = nav.nodes.map(() => []);
    for (const [a, b, w] of nav.edges) { const d = Math.hypot(nav.nodes[a][0] - nav.nodes[b][0], nav.nodes[a][1] - nav.nodes[b][1]); this.adj[a].push([b, d, w ?? 3]); this.adj[b].push([a, d, w ?? 3]); }
    let seed = 1234; this.rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const rnd = this.rnd;
    this.list = [];
    const walkers = Math.min(110, Math.floor(nav.nodes.length / 3));
    for (let i = 0; i < walkers; i++) this.#spawnWalker();
    for (const s of world.spots ?? []) this.list.push(this.#npc({ mode: s.k === 'sit' ? 'sit' : 'stand', x: s.x, z: s.z, y: s.y, facing: s.f ?? rnd() * 6.28 }));

    const n = this.list.length, mat = fill(new THREE.MeshLambertMaterial({ color: '#ffffff' })), matV = fill(new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: true }));
    const mk = (geo, count, m = mat) => { const im = new THREE.InstancedMesh(geo, m, count); im.castShadow = true; im.receiveShadow = false; im.frustumCulled = false; scene.add(im); return im; };
    this.im = {
      torso: mk(PARTS.torso(), n), head: mk(PARTS.head(), n), hair: mk(PARTS.hair(), n), bag: mk(PARTS.bag(), n),
      sleeve: mk(PARTS.sleeve(), n * 2), fore: mk(PARTS.fore(), n * 2), leg: mk(PARTS.leg(), n * 2, matV),
    };
    const c = new THREE.Color();
    this.list.forEach((p, i) => {
      const shirt = rnd() < 0.3 ? KURTA[(rnd() * KURTA.length) | 0] : LOOKS.shirt[(rnd() * LOOKS.shirt.length) | 0];
      const skin = LOOKS.skin[(rnd() * LOOKS.skin.length) | 0], pants = PANTS[(rnd() * PANTS.length) | 0], hair = LOOKS.hair[(rnd() * 3) | 0];
      this.im.torso.setColorAt(i, c.set(shirt)); this.im.head.setColorAt(i, c.set(skin)); this.im.hair.setColorAt(i, c.set(hair)); this.im.bag.setColorAt(i, c.set(['#3b3f46', '#1f2a44', '#5a2e2e', '#2f3a2f'][i % 4]));
      for (const k of [0, 1]) { this.im.sleeve.setColorAt(i * 2 + k, c.set(shirt)); this.im.fore.setColorAt(i * 2 + k, c.set(skin)); this.im.leg.setColorAt(i * 2 + k, c.set(pants)); }
      p.bag = rnd() < 0.6 && p.mode === 'walk'; p.scale = 0.92 + rnd() * 0.14;
      p.hairLong = rnd() < 0.45; // longer hair reads at a distance
    });
    this._m = new THREE.Matrix4(); this._root = new THREE.Matrix4(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._r = new THREE.Matrix4(); this._t = new THREE.Matrix4(); this._hide = new THREE.Matrix4().makeScale(0, 0, 0);
    this.frame = 0;
  }
  #npc(o) { return { phase: this.rnd() * 6, vx: 0, vz: 0, speed: 0, path: null, wait: this.rnd() * 3, sway: this.rnd() * 6, side: this.rnd() < 0.5 ? -1 : 1, ...o, y: o.y ?? this.groundAt(o.x, o.z) }; }
  #spawnWalker() {
    if (!this.nodes.length) return;
    const a = (this.rnd() * this.nodes.length) | 0, [x, z] = this.nodes[a];
    this.list.push(this.#npc({ mode: 'walk', x, z, node: a, facing: 0, base: 1.05 + this.rnd() * 0.45 }));
  }
  #route(from) {
    // Dijkstra to a random reachable node a reasonable distance away.
    const goal = (this.rnd() * this.nodes.length) | 0;
    const dist = new Map([[from, 0]]), prev = new Map(), open = [[0, from]];
    while (open.length) {
      open.sort((a, b) => a[0] - b[0]); const [d, u] = open.shift();
      if (u === goal) break; if (d > (dist.get(u) ?? Infinity)) continue;
      for (const [v, w] of this.adj[u]) { const nd = d + w; if (nd < (dist.get(v) ?? Infinity)) { dist.set(v, nd); prev.set(v, u); open.push([nd, v]); } }
      if (open.length > 4000) break;
    }
    if (!prev.has(goal)) return null;
    const path = [goal]; let u = goal; while (prev.has(u)) { u = prev.get(u); path.unshift(u); }
    return path;
  }
  /** A vehicle pushing through: anyone inside its hull (plus a margin) is shoved out sideways and stops for a bit. */
  bump(v) {
    const m = v.m, c = Math.cos(v.heading), s = Math.sin(v.heading), [, , w, d] = m.hull[0], hw = w / 2 + 0.3, hd = d / 2 + 0.3;
    for (const p of this.list) {
      if (p.mode === 'sit' || Math.abs(p.x - v.x) > hd + 1 || Math.abs(p.z - v.z) > hd + 1 || Math.abs(p.y - v.y) > 2) continue;
      const dx = p.x - v.x, dz = p.z - v.z, lx = dx * c - dz * s, lz = dx * s + dz * c; // vehicle-local (lx across, lz along)
      if (Math.abs(lx) >= hw || Math.abs(lz) >= hd) continue;
      const nlx = (lx >= 0 ? hw : -hw), wx = v.x + nlx * c + lz * s, wz = v.z - nlx * s + lz * c;
      p.x = wx; p.z = wz; p.y = this.groundAt(p.x, p.z, p.y); p.wait = 1.5 + this.rnd(); p.speed = 0; p.flinch = 0.6;
      v.vx *= 0.97; v.vz *= 0.97;
    }
  }
  /** Keep a circle (the player) out of everyone: returns nothing, mutates pos. */
  pushOut(pos, r) {
    for (const p of this.list) {
      const dx = pos.x - p.x, dz = pos.z - p.z, d = Math.hypot(dx, dz), R = r + 0.28;
      if (d < R && d > 1e-4 && Math.abs(pos.y - p.y) < 1.5) { pos.x = p.x + (dx / d) * R; pos.z = p.z + (dz / d) * R; }
    }
  }
  update(dt, cam, player) {
    this.frame++;
    const cx = cam.x, cz = cam.z;
    let dirty = false;
    for (let i = 0; i < this.list.length; i++) {
      const p = this.list[i];
      const d2 = (p.x - cx) ** 2 + (p.z - cz) ** 2;
      const limit = p.asleep ? NEAR * NEAR : FAR * FAR;
      if (d2 > limit) {
        if (!p.asleep) { this.#hide(i); p.asleep = true; dirty = true; }
        continue;
      }
      p.asleep = false;
      if (p.mode === 'walk') this.#walk(p, dt, player);
      else if (p.mode === 'stand') p.sway += dt;
      this.#poseOne(p, i);
      dirty = true;
    }
    if (dirty) for (const m of Object.values(this.im)) m.instanceMatrix.needsUpdate = true;
  }
  #hide(i) {
    const im = this.im;
    for (const k of ['torso', 'head', 'hair', 'bag']) im[k].setMatrixAt(i, this._hide);
    for (const k of ['sleeve', 'fore', 'leg']) { im[k].setMatrixAt(i * 2, this._hide); im[k].setMatrixAt(i * 2 + 1, this._hide); }
  }
  #walk(p, dt, player) {
    if (p.wait > 0) { p.wait -= dt; p.speed = Math.max(0, p.speed - dt * 3); return; }
    if (!p.path || p.k >= p.path.length) {
      p.path = this.#route(p.node); p.k = 1;
      if (!p.path || p.path.length < 2) { p.wait = 1 + this.rnd() * 3; p.path = null; return; }
    }
    const [tx0, tz0] = this.nodes[p.path[p.k]];
    // Keep to one side of the path, like people do.
    const [fx, fz] = this.nodes[p.path[p.k - 1]];
    let dx = tx0 - fx, dz = tz0 - fz; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
    const off = 0.9 * p.side, tx = tx0 - dz * off, tz = tz0 + dx * off;
    const ex = tx - p.x, ez = tz - p.z, d = Math.hypot(ex, ez);
    if (d < 0.6) { p.node = p.path[p.k]; p.k++; if (p.k >= p.path.length && this.rnd() < 0.4) p.wait = 2 + this.rnd() * 6; return; }
    // Yield to the player standing in the way.
    const blocked = player && Math.hypot(player.x - p.x, player.z - p.z) < 1.1 && ((player.x - p.x) * ex + (player.z - p.z) * ez) > 0;
    const want = blocked ? 0 : p.base;
    p.speed += (want - p.speed) * Math.min(1, dt * 4);
    const want_f = Math.atan2(ex, ez); let df = want_f - p.facing; df = Math.atan2(Math.sin(df), Math.cos(df)); p.facing += df * Math.min(1, dt * 6);
    const ox = p.x, oz = p.z;
    p.x += Math.sin(p.facing) * p.speed * dt; p.z += Math.cos(p.facing) * p.speed * dt;
    // Solid world: slide along anything in the way (parked bikes, benches, a car left on the path); if stuck, re-route.
    const pushed = this.spatial.collide(p, 0.28, p.y + 0.45, p.y + 1.7);
    const moved = Math.hypot(p.x - ox, p.z - oz);
    p.stuck = pushed > 0.001 && moved < p.speed * dt * 0.3 ? (p.stuck ?? 0) + dt : 0;
    if (p.stuck > 1.5) { p.stuck = 0; p.side = -p.side; p.path = null; p.wait = 0.5 + this.rnd(); }
    const g = this.groundAt(p.x, p.z, p.y);
    if (g < p.y - 0.6) { p.x = ox; p.z = oz; p.path = null; } else p.y = g; // never walk off a ledge
    p.phase += (p.speed * dt / 1.4) * Math.PI;
  }
  #poseOne(p, i) {
    const M = this._m, R = this._r, T = this._t, im = this.im;
    const sit = p.mode === 'sit', walk = p.mode === 'walk' && p.speed > 0.15;
      const sw = Math.sin(p.phase), amp = walk ? 0.32 : 0;
      const bob = walk ? Math.abs(Math.cos(p.phase)) * 0.04 : Math.sin(p.sway * 1.3) * 0.006;
      const hipY = sit ? 0.47 : 0.92 + bob;
      // root
      const root = this._root.compose(this._v.set(p.x, p.y, p.z), this._q.setFromAxisAngle(UP, p.facing), this._s.setScalar(p.scale));
      const at = (mesh, idx, x, y, z, rx = 0, ry = 0) => {
        T.makeTranslation(x, y, z); R.makeRotationFromEuler(this._e.set(rx, ry, 0));
        M.multiplyMatrices(root, T).multiply(R); mesh.setMatrixAt(idx, M);
      };
      const lean = sit ? 0.05 : walk ? 0.1 : 0;
      const look = p.mode === 'stand' ? Math.sin(p.sway * 0.4) * 0.3 : 0;
      at(im.torso, i, 0, hipY, 0, lean);
      at(im.head, i, 0, hipY + 0.78, 0.02, 0, look);
      at(im.hair, i, 0, hipY + 0.78, 0.02, 0, look);
      if (p.bag) at(im.bag, i, 0, hipY, 0, lean); else im.bag.setMatrixAt(i, this._hide);
      for (const k of [0, 1]) {
        const s = k ? 1 : -1, ph = k ? -sw : sw;
        const armX = sit ? -0.9 : -ph * amp * 0.8 + (p.mode === 'stand' && k ? Math.sin(p.sway) * 0.15 - 0.2 : 0);
        at(im.sleeve, i * 2 + k, 0.27 * s, hipY + 0.56, 0, armX);
        at(im.fore, i * 2 + k, 0.27 * s, hipY + 0.56, 0, armX);
        const legX = sit ? -1.45 : ph * amp;
        at(im.leg, i * 2 + k, 0.11 * s, hipY, 0, legX);
      }
  }
}
