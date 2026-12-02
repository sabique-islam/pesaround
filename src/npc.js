import * as THREE from 'three';
import { HEAD, LOOKS, hang, limbPose, metricsOf, normalizeLook } from './character.js';

// Campus crowd. Body parts are InstancedMeshes, posed with the same knees and elbows as the player.
// Walkers follow the baked path graph. A fast vehicle puts one student into the ragdoll; everyone else stays a capsule.

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const PARTS = {
  torso: () => box(0.42, 0.5, 0.22, 0, 0.32, 0),
  hoodie: () => {
    const a = box(0.48, 0.54, 0.28, 0, 0.3, 0).toNonIndexed();
    const b = new THREE.SphereGeometry(0.15, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.6).translate(0, 0.62, -0.04).toNonIndexed();
    return mergePos(a, b);
  },
  head: () => HEAD,
  hair: () => new THREE.SphereGeometry(0.138, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(1, 1.05, 1.06).translate(0, 0.03, -0.01),
  hairL: () => box(0.2, 0.32, 0.14, 0, -0.02, -0.08),
  beard: () => box(0.11, 0.05, 0.05, 0, -0.08, 0.09),
  glasses: () => box(0.13, 0.025, 0.015, 0, 0.02, 0.12),
  sleeve: () => box(0.11, 0.28, 0.12, 0, -0.14, 0),
  fore: () => box(0.09, 0.26, 0.1, 0, -0.13, 0),
  thigh: () => box(0.15, 0.44, 0.16, 0, -0.22, 0),
  shin: () => box(0.12, 0.42, 0.13, 0, -0.21, 0),
  foot: () => box(0.12, 0.07, 0.24, 0, -0.03, 0.05),
  bag: () => box(0.32, 0.4, 0.14, 0, 0.28, -0.2),
  hipbag: () => box(0.12, 0.18, 0.08, 0, 0, 0),
};
function mergePos(a, b) {
  const n = a.attributes.position.count + b.attributes.position.count;
  const pos = new Float32Array(n * 3);
  pos.set(a.attributes.position.array); pos.set(b.attributes.position.array, a.attributes.position.array.length);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}
const KEYS = Object.keys(PARTS);
const DOUBLED = new Set(['sleeve', 'fore', 'thigh', 'shin', 'foot']);
const UP = new THREE.Vector3(0, 1, 0);
const FAR = 260, NEAR = 240;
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

export class Crowd {
  constructor(scene, world, spatial) {
    this.spatial = spatial; this.rag = null;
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

    const n = this.list.length;
    const mat = fill(new THREE.MeshLambertMaterial({ color: '#ffffff' }));
    const matV = fill(new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: true }));
    const mk = (geo, count, m = mat, shadow = false) => {
      const im = new THREE.InstancedMesh(geo, m, count);
      im.castShadow = shadow; im.receiveShadow = false; im.frustumCulled = false; scene.add(im); return im;
    };
    this.im = {};
    for (const k of KEYS) {
      const count = DOUBLED.has(k) ? n * 2 : n;
      const shadow = k === 'torso' || k === 'hoodie' || k === 'head' || k === 'thigh' || k === 'shin';
      this.im[k] = mk(PARTS[k](), count, k === 'head' ? matV : mat, shadow);
    }
    const c = new THREE.Color();
    this.list.forEach((p, i) => {
      const L = p.look, shirt = LOOKS.shirt[L.shirt], skin = LOOKS.skin[L.skin], pants = LOOKS.pants[L.pants], hair = LOOKS.hair[L.hair];
      this.im.torso.setColorAt(i, c.set(shirt)); this.im.hoodie.setColorAt(i, c.set(shirt).multiplyScalar(0.92));
      this.im.head.setColorAt(i, c.set(skin)); this.im.hair.setColorAt(i, c.set(hair)); this.im.hairL.setColorAt(i, c.set(hair)); this.im.beard.setColorAt(i, c.set(hair));
      this.im.glasses.setColorAt(i, c.set('#1a1c1e'));
      this.im.bag.setColorAt(i, c.set(['#3b3f46', '#1f2a44', '#5a2e2e', '#2f3a2f'][i % 4]));
      this.im.hipbag.setColorAt(i, c.set(['#6a4a32', '#2c2a28', '#8a6a45', '#1f2a44'][i % 4]));
      for (const k of [0, 1]) {
        this.im.sleeve.setColorAt(i * 2 + k, c.set(shirt));
        this.im.fore.setColorAt(i * 2 + k, c.set(skin));
        this.im.thigh.setColorAt(i * 2 + k, c.set(pants));
        this.im.shin.setColorAt(i * 2 + k, c.set(pants));
        this.im.foot.setColorAt(i * 2 + k, c.set('#2a2624'));
      }
    });
    for (const mesh of Object.values(this.im)) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this._m = new THREE.Matrix4(); this._root = new THREE.Matrix4(); this._v = new THREE.Vector3(); this._v2 = new THREE.Vector3();
    this._s = new THREE.Vector3(); this._s2 = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._q2 = new THREE.Quaternion();
    this._e = new THREE.Euler(); this._r = new THREE.Matrix4(); this._t = new THREE.Matrix4(); this._hide = new THREE.Matrix4().makeScale(0, 0, 0);
    this.frame = 0;
  }
  #npc(o) {
    const look = rollLook(this.rnd);
    return { phase: this.rnd() * 6, speed: 0, path: null, wait: this.rnd() * 3, sway: this.rnd() * 6, side: this.rnd() < 0.5 ? -1 : 1, down: false, look, met: metricsOf(look), jitter: 0.97 + this.rnd() * 0.06, ...o, y: o.y ?? this.groundAt(o.x, o.z) };
  }
  #spawnWalker() {
    if (!this.nodes.length) return;
    const a = (this.rnd() * this.nodes.length) | 0, [x, z] = this.nodes[a];
    this.list.push(this.#npc({ mode: 'walk', x, z, node: a, facing: 0, base: 1.05 + this.rnd() * 0.45 }));
  }
  #route(from) {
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
  /** A fast hit flops one student. A slow one shoves them aside. */
  bump(v) {
    const m = v.m, c = Math.cos(v.heading), s = Math.sin(v.heading), [, , w, d] = m.hull[0], hw = w / 2 + 0.3, hd = d / 2 + 0.3;
    const sp = Math.hypot(v.vx, v.vz);
    for (let i = 0; i < this.list.length; i++) {
      const p = this.list[i];
      if (p.mode === 'sit' || p.down || Math.abs(p.x - v.x) > hd + 1 || Math.abs(p.z - v.z) > hd + 1 || Math.abs(p.y - v.y) > 2) continue;
      const dx = p.x - v.x, dz = p.z - v.z, lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) >= hw || Math.abs(lz) >= hd) continue;
      if (sp > 5.5 && this.rag && !this.rag.active) {
        p.down = true; this.#hide(i);
        const loss = 1 - Math.min(0.12, 36 / v.mass);
        this.rag.start({
          owner: 'npc', look: p.look, x: p.x, y: p.y, z: p.z, yaw: p.facing,
          vx: v.vx * 0.9, vy: 1.2 + sp * 0.12, vz: v.vz * 0.9,
          onDone: (x, y, z, yaw) => { p.x = x; p.z = z; p.y = this.groundAt(x, z, y + 1); p.facing = yaw; p.down = false; p.wait = 0.7; p.speed = 0; p.path = null; },
        });
        v.vx *= loss; v.vz *= loss;
        return;
      }
      const nlx = lx >= 0 ? hw : -hw, wx = v.x + nlx * c + lz * s, wz = v.z - nlx * s + lz * c;
      p.x = wx; p.z = wz; p.y = this.groundAt(p.x, p.z, p.y); p.wait = 1.5 + this.rnd(); p.speed = 0;
      v.vx *= 0.97; v.vz *= 0.97;
    }
  }
  pushOut(pos, r) {
    for (const p of this.list) {
      if (p.down) continue;
      const dx = pos.x - p.x, dz = pos.z - p.z, d = Math.hypot(dx, dz), R = r + 0.28;
      if (d < R && d > 1e-4 && Math.abs(pos.y - p.y) < 1.5) { pos.x = p.x + (dx / d) * R; pos.z = p.z + (dz / d) * R; }
    }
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
  update(dt, cam, player) {
    if (this.rag?.active && this.rag.owner === 'npc') this.rag.update(dt);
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
      if (p.down) { this.#hide(i); dirty = true; continue; }
      if (p.mode === 'walk') this.#walk(p, dt, player);
      else if (p.mode === 'stand') p.sway += dt;
      this.#poseOne(p, i);
      dirty = true;
    }
    if (dirty) for (const m of Object.values(this.im)) m.instanceMatrix.needsUpdate = true;
  }
  #hide(i) {
    for (const k of KEYS) {
      if (DOUBLED.has(k)) { this.im[k].setMatrixAt(i * 2, this._hide); this.im[k].setMatrixAt(i * 2 + 1, this._hide); }
      else this.im[k].setMatrixAt(i, this._hide);
    }
  }
  #walk(p, dt, player) {
    if (p.wait > 0) { p.wait -= dt; p.speed = Math.max(0, p.speed - dt * 3); return; }
    if (!p.path || p.k >= p.path.length) {
      p.path = this.#route(p.node); p.k = 1;
      if (!p.path || p.path.length < 2) { p.wait = 1 + this.rnd() * 3; p.path = null; return; }
    }
    const [tx0, tz0] = this.nodes[p.path[p.k]];
    const [fx, fz] = this.nodes[p.path[p.k - 1]];
    let dx = tx0 - fx, dz = tz0 - fz; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
    const off = 0.9 * p.side, tx = tx0 - dz * off, tz = tz0 + dx * off;
    const ex = tx - p.x, ez = tz - p.z, d = Math.hypot(ex, ez);
    if (d < 0.6) { p.node = p.path[p.k]; p.k++; if (p.k >= p.path.length && this.rnd() < 0.4) p.wait = 2 + this.rnd() * 6; return; }
    const blocked = player && Math.hypot(player.x - p.x, player.z - p.z) < 1.1 && ((player.x - p.x) * ex + (player.z - p.z) * ez) > 0;
    const want = blocked ? 0 : p.base;
    p.speed += (want - p.speed) * Math.min(1, dt * 4);
    const want_f = Math.atan2(ex, ez); let df = want_f - p.facing; df = Math.atan2(Math.sin(df), Math.cos(df)); p.facing += df * Math.min(1, dt * 6);
    const ox = p.x, oz = p.z;
    p.x += Math.sin(p.facing) * p.speed * dt; p.z += Math.cos(p.facing) * p.speed * dt;
    const pushed = this.spatial.collide(p, 0.28, p.y + 0.45, p.y + 1.7);
    const moved = Math.hypot(p.x - ox, p.z - oz);
    p.stuck = pushed > 0.001 && moved < p.speed * dt * 0.3 ? (p.stuck ?? 0) + dt : 0;
    if (p.stuck > 1.5) { p.stuck = 0; p.side = -p.side; p.path = null; p.wait = 0.5 + this.rnd(); }
    const g = this.groundAt(p.x, p.z, p.y);
    if (g < p.y - 0.6) { p.x = ox; p.z = oz; p.path = null; } else p.y = g;
    p.phase += (p.speed * dt / 1.4) * Math.PI;
  }
  #poseOne(p, i) {
    const im = this.im, m = p.met, L = p.look;
    const sit = p.mode === 'sit', walk = p.mode === 'walk' && p.speed > 0.15;
    const P = limbPose(p.phase, walk ? Math.min(1, p.speed / 1.6) : 0, sit ? 'sit' : null);
    const bob = walk ? Math.abs(Math.cos(p.phase)) * 0.04 : Math.sin(p.sway * 1.3) * 0.006;
    const hipY = (sit ? 0.5 : m.hipY) + bob;
    const root = this._root.compose(this._v.set(p.x, p.y, p.z), this._q.setFromAxisAngle(UP, p.facing), this._s.setScalar(p.jitter));
    const at = (mesh, idx, x, y, z, rx = 0, ry = 0, sx = 1, sy = 1, sz = 1) => {
      this._t.compose(this._v2.set(x, y, z), this._q2.setFromEuler(this._e.set(rx, ry, 0)), this._s2.set(sx, sy, sz));
      this._m.multiplyMatrices(root, this._t); mesh.setMatrixAt(idx, this._m);
    };
    const hood = L.top === 'hoodie', fit = L.fit === 'baggy' ? 1.26 : L.fit === 'cargo' ? 1.1 : 1, shinF = L.fit === 'baggy' ? 1.16 : 1;
    if (hood) { im.torso.setMatrixAt(i, this._hide); at(im.hoodie, i, 0, hipY, 0, P.torsoX, 0, m.shoulder, 1, m.deep); }
    else { im.hoodie.setMatrixAt(i, this._hide); at(im.torso, i, 0, hipY, 0, P.torsoX, 0, m.shoulder, 1, m.deep); }
    const hy = hipY + m.head * Math.cos(P.torsoX), hz = m.head * Math.sin(P.torsoX);
    const look = p.mode === 'stand' ? Math.sin(p.sway * 0.4) * 0.25 : 0;
    const hsx = m.female ? 0.94 : 1, hsy = m.female ? 1.02 : 1.1, hsz = m.female ? 1.05 : 1;
    at(im.head, i, 0, hy, hz, P.torsoX, look, hsx, hsy, hsz);
    if (L.hairStyle === 'short') { at(im.hair, i, 0, hy, hz, P.torsoX, look); im.hairL.setMatrixAt(i, this._hide); }
    else { im.hair.setMatrixAt(i, this._hide); at(im.hairL, i, 0, hy, hz, P.torsoX, look); }
    if (L.beard) at(im.beard, i, 0, hy, hz, P.torsoX, look); else im.beard.setMatrixAt(i, this._hide);
    if (L.glasses) at(im.glasses, i, 0, hy, hz, P.torsoX, look); else im.glasses.setMatrixAt(i, this._hide);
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
      at(im.sleeve, i * 2 + k, m.shoulderX * s, hipY + m.shoulderY, 0, arm);
      at(im.fore, i * 2 + k, m.shoulderX * s, hipY + m.shoulderY + e.y, e.z, arm + elbow);
      at(im.thigh, i * 2 + k, m.hipX * s, hipY, 0, thigh, 0, fit, 1, fit);
      at(im.shin, i * 2 + k, m.hipX * s, hipY + kn.y, kn.z, thigh + knee, 0, shinF, 1, shinF);
      at(im.foot, i * 2 + k, m.hipX * s, hipY + kn.y + an.y, kn.z + an.z, thigh + knee + foot);
    }
  }
}
