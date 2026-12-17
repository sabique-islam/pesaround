import * as THREE from 'three';
import { HEAD, LOOKS, hang, limbPose, metricsOf, normalizeLook } from './character.js';
import { modelPiece } from './models.js';
import { detailMaterial } from './surface.js';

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
  // Lanyard + ID card, vertex-coloured so one instanced part carries strap, card and photo block.
  lanyard: () => mergeCol([
    [new THREE.BoxGeometry(0.025, 0.28, 0.01).rotateZ(-0.25).translate(-0.07, 0.42, 0.135), '#1f4e9c'],
    [new THREE.BoxGeometry(0.025, 0.28, 0.01).rotateZ(0.25).translate(0.07, 0.42, 0.135), '#1f4e9c'],
    [box(0.07, 0.1, 0.012, 0, 0.24, 0.14), '#f4f1ea'],
    [box(0.028, 0.036, 0.006, -0.016, 0.266, 0.148), '#7a9cc4'],
    [box(0.07, 0.014, 0.006, 0, 0.202, 0.148), '#1f4e9c'],
  ]),
};
function mergeCol(parts) {
  let n = 0; const gs = parts.map(([g, hex]) => { const geo = g.index ? g.toNonIndexed() : g; n += geo.attributes.position.count; return [geo, new THREE.Color(hex)]; });
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const [geo, c] of gs) {
    pos.set(geo.attributes.position.array, o * 3);
    for (let i = 0; i < geo.attributes.position.count; i++) col.set([c.r, c.g, c.b], (o + i) * 3);
    o += geo.attributes.position.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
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
const HI = 45, CAP = 150;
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
    const mat = detailMaterial(fill(new THREE.MeshLambertMaterial({ color: '#ffffff' })),
      { key: 'npc-cloth', mode: 'cloth', grain: 0.16, scale: 0.4, bump: 0.4, env: 0.05 });
    const matV = detailMaterial(fill(new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: true })),
      { key: 'npc-head', mode: 'generic', grain: 0.06, scale: 0.25, bump: 0.2, env: 0.05 });
    const mk = (geo, count, m = mat, shadow = false) => {
      const im = new THREE.InstancedMesh(geo, m, count);
      im.castShadow = shadow; im.receiveShadow = false; im.frustumCulled = false; scene.add(im); return im;
    };
    // Two levels of detail. Every student has a slot in the box set (`im`, one per student). Students within HI
    // metres of the camera borrow one of CAP slots in the Blender set (`hi`, tools/blender/people.py) and are
    // drawn there instead, so the detailed meshes cost CAP students, not the whole crowd.
    const set = (count, hi) => {
      const out = {};
      for (const k of KEYS) {
        const shadow = k === 'torso' || k === 'hoodie' || k === 'head' || k === 'thigh' || k === 'shin';
        const geo = (hi && modelPiece('people', k, k === 'head')) || PARTS[k]();
        out[k] = mk(geo, DOUBLED.has(k) ? count * 2 : count, k === 'head' || k === 'lanyard' ? matV : mat, shadow);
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
    this.hi = modelPiece('people', 'torso') ? set(CAP, true) : null;
    this.free = this.hi ? Array.from({ length: CAP }, (_, k) => CAP - 1 - k) : [];
    this._hide = new THREE.Matrix4().makeScale(0, 0, 0);
    if (this.hi) for (let j = 0; j < CAP; j++) this.#hideIn(this.hi, j);
    for (const set of [this.im, this.hi]) if (set) for (const mesh of Object.values(set)) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this._m = new THREE.Matrix4(); this._root = new THREE.Matrix4(); this._v = new THREE.Vector3(); this._v2 = new THREE.Vector3();
    this._fwd = new THREE.Vector3(); this._fx = 0; this._fz = 1;
    this._s = new THREE.Vector3(); this._s2 = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._q2 = new THREE.Quaternion();
    this._e = new THREE.Euler(); this._r = new THREE.Matrix4(); this._t = new THREE.Matrix4();
    this.frame = 0; this.time = 0;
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
        p.down = true; if (p.slot >= 0) this.#release(p);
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
  /** Is a seated student already at (x, z)? */
  occupied(x, z) {
    for (const p of this.list) if (p.mode === 'sit' && !p.down && Math.abs(p.x - x) < 0.42 && Math.abs(p.z - z) < 0.42) return true;
    return false;
  }
  /** The player waved: students close by and in view turn to them and wave back, a few at a time. */
  greet(x, z, yaw) {
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    let n = 0;
    for (const p of this.list) {
      if (p.down || p.asleep || n >= 4) continue;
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
      if (ahead < 8) { p.x += fz * away * 0.35; p.z -= fx * away * 0.35; }
      p.side = away; p.path = null; n++;
    }
    return n;
  }
  update(dt, cam, player) {
    if (this.rag?.active && this.rag.owner === 'npc') this.rag.update(dt);
    this.frame++; this.time += dt;
    const pos = cam.position ?? cam;
    const cx = pos.x, cz = pos.z, cy = pos.y ?? 2;
    if (cam.position) { cam.getWorldDirection(this._fwd); this._fx = this._fwd.x; this._fz = this._fwd.z; }
    // Simulation range is unchanged. Drawing is a smaller bubble: upper floors stay unposed from the street,
    // and students behind the camera are only drawn when they are close enough that a turn would reveal them.
    const outdoors = cy < 2.6;
    let j = 0, top = -1, imColor = false, hiColor = false;
    for (let i = 0; i < this.list.length; i++) {
      const p = this.list[i];
      const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
      const sim = p.asleep ? 240 * 240 : 260 * 260;
      if (d2 > sim) { if (!p.asleep) { if (p.slot >= 0) this.#release(p); p.asleep = true; } continue; }
      p.asleep = false;
      if (p.down) { if (p.slot >= 0) this.#release(p); continue; }
      const ahead = dx * this._fx + dz * this._fz;
      const show = !(outdoors && p.y > 3.2) && d2 <= (ahead > 4 ? 96 : 52) ** 2;
      if (!show && p.slot >= 0) this.#release(p);
      if (p.waveT > 0) p.waveT -= dt;
      if (p.hurry > 0) p.hurry -= dt;
      if (p.mode === 'walk') this.#walk(p, dt, player);
      else if (p.mode === 'stand') p.sway += dt;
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
    const want = blocked ? 0 : p.base * (p.hurry > 0 ? 2.1 : 1);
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
    p.phase += (p.speed * dt / (p.hurry > 0 ? 1.9 : 1.4)) * Math.PI;
  }
  #poseOne(p, i, im) {
    const m = p.met, L = p.look;
    const sit = p.mode === 'sit', walk = p.mode === 'walk' && p.speed > 0.15;
    const P = limbPose(p.phase, walk ? Math.min(1, p.speed / 1.6) : 0, sit ? 'sit' : null, 0, p.waveT > 0 ? Math.min(1, p.waveT * 3, (p.waveMax - p.waveT) * 4) : 0, this.time);
    // Standing students cycle through idle gestures on their own phase: checking a phone, arms folded,
    // gesturing mid-chat. Smooth in/out envelopes blend the limb angles; walk/sit/wave are untouched.
    let armZL = 0, armZR = 0, headPitch = 0;
    if (p.mode === 'stand' && !(p.waveT > 0)) {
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
    const bob = walk ? Math.abs(Math.cos(p.phase)) * 0.04 : Math.sin(p.sway * 1.3) * 0.006;
    const hipY = (sit ? 0.5 : m.hipY) + bob;
    const root = this._root.compose(this._v.set(p.x, p.y, p.z), this._q.setFromAxisAngle(UP, p.facing), this._s.setScalar(p.jitter));
    const at = (mesh, idx, x, y, z, rx = 0, ry = 0, sx = 1, sy = 1, sz = 1, rz = 0) => {
      this._t.compose(this._v2.set(x, y, z), this._q2.setFromEuler(this._e.set(rx, ry, rz)), this._s2.set(sx, sy, sz));
      this._m.multiplyMatrices(root, this._t); mesh.setMatrixAt(idx, this._m);
    };
    const hood = L.top === 'hoodie', fit = L.fit === 'baggy' ? 1.26 : L.fit === 'cargo' ? 1.1 : 1, shinF = L.fit === 'baggy' ? 1.16 : 1;
    if (hood) { im.torso.setMatrixAt(i, this._hide); at(im.hoodie, i, 0, hipY, 0, P.torsoX, 0, m.shoulder, 1, m.deep); }
    else { im.hoodie.setMatrixAt(i, this._hide); at(im.torso, i, 0, hipY, 0, P.torsoX, 0, m.shoulder, 1, m.deep); }
    const hy = hipY + m.head * Math.cos(P.torsoX), hz = m.head * Math.sin(P.torsoX);
    const look = p.mode === 'stand' ? Math.sin(p.sway * 0.4) * 0.25 : 0;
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
      at(im.sleeve, i * 2 + k, m.shoulderX * s, hipY + m.shoulderY, 0, arm);
      at(im.fore, i * 2 + k, m.shoulderX * s, hipY + m.shoulderY + e.y, e.z, arm + elbow, 0, 1, 1, 1, armZ * 1.8);
      at(im.thigh, i * 2 + k, m.hipX * s, hipY, 0, thigh, 0, fit, 1, fit);
      at(im.shin, i * 2 + k, m.hipX * s, hipY + kn.y, kn.z, thigh + knee, 0, shinF, 1, shinF);
      at(im.foot, i * 2 + k, m.hipX * s, hipY + kn.y + an.y, kn.z + an.z, thigh + knee + foot);
    }
  }
}
