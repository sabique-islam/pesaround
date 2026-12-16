import * as THREE from 'three';
import { MODELS, lowGeometry } from '../vehicles.js';

// Moving traffic on the lanes the bake laid along the main roads (tools/traffic.mjs): cars, autos, buses and
// motorbikes loop along each lane at the lane's speed, evenly spaced so they never overlap. They are scenery: no
// physics, and only the simple low-poly builds are drawn. An auto-rickshaw is built here from boxes.

function boxesGeometry(spec, base) {
  const parts = [], col = [];
  const add = (w, h, d, x, y, z, hex) => {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.translate(x, y, z);
    const c = new THREE.Color(hex); for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
    parts.push(g);
  };
  if (base) { parts.push(base); const c = base.attributes.color.array; for (let i = 0; i < c.length; i++) col.push(c[i]); }
  spec(add);
  const pos = [], nor = [];
  for (const g of parts) { pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeBoundingSphere();
  return geo;
}

const autoGeometry = () => boxesGeometry(add => {
  add(1.3, 0.55, 2.6, 0, 0.55, 0, '#2c6e3f');     // green tub
  add(1.32, 0.08, 2.62, 0, 0.84, 0, '#1b1b1b');   // black belt line
  add(1.25, 0.08, 1.9, 0, 1.75, -0.25, '#f2c230'); // yellow canopy
  add(1.2, 0.85, 0.06, 0, 1.3, -1.2, '#f2c230');  // back of canopy
  add(1.1, 0.6, 0.05, 0, 1.3, 0.75, '#3a4650');   // windscreen
  for (const x of [-0.6, 0.6]) add(0.05, 0.9, 0.05, x, 1.3, 0.75, '#1b1b1b');
  for (const [x, z] of [[-0.62, -0.8], [0.62, -0.8], [0, 1.05]]) add(0.16, 0.42, 0.42, x, 0.21, z, '#151515');
});
// A rider in a helmet on the scooter: legs on the footboard, torso, arms to the bar.
const riderGeometry = () => boxesGeometry(add => {
  add(0.36, 0.5, 0.3, 0, 1.25, -0.2, '#3b4a6b');  // torso
  add(0.34, 0.22, 0.5, 0, 0.88, -0.05, '#2a2a33'); // thighs
  add(0.3, 0.42, 0.16, 0, 0.55, 0.2, '#2a2a33');  // shins
  add(0.26, 0.27, 0.28, 0, 1.64, -0.18, '#c8c8c8'); // helmet
  for (const x of [-0.2, 0.2]) add(0.08, 0.08, 0.45, x, 1.3, 0.12, '#3b4a6b');
}, lowGeometry('scooter').toNonIndexed());

// Share of each model by road; the rest of the mix is hatchbacks.
const MIX = {
  trunk: [['bus', 0.07], ['auto', 0.16], ['scooter', 0.18], ['sedan', 0.17], ['suv', 0.14]],
  deck: [['bus', 0.06], ['auto', 0.06], ['scooter', 0.14], ['sedan', 0.22], ['suv', 0.2]],
  other: [['bus', 0.03], ['auto', 0.24], ['scooter', 0.26], ['sedan', 0.12], ['suv', 0.1]],
};

export class Traffic {
  constructor(scene, world, heightAt) {
    this.lanes = []; this.cars = []; this.meshes = {};
    const lanes = world.traffic?.lanes ?? [];
    let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const l of lanes) {
      const pts = l.pts, n = pts.length, cum = new Float32Array(n), ys = new Float32Array(n);
      for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      const raw = pts.map(([x, z]) => heightAt(x, z) + (l.y ?? 0));
      for (let i = 0; i < n; i++) { let s = 0, k = 0; for (let j = Math.max(0, i - 3); j <= Math.min(n - 1, i + 3); j++) { s += raw[j]; k++; } ys[i] = s / k; }
      const lane = { pts, cum, ys, len: cum[n - 1], v: l.v };
      this.lanes.push(lane);
      const count = Math.max(1, Math.floor(lane.len / l.every)), mix = MIX[l.kind] ?? MIX.other, off = rnd() * l.every;
      for (let k = 0; k < count; k++) {
        let r = rnd(), m = 'hatch';
        for (const [key, p] of mix) { if (r < p) { m = key; break; } r -= p; }
        this.cars.push({ lane, s: (off + k * l.every + (rnd() - 0.5) * l.every * 0.3) % lane.len, m, i: 0 });
      }
    }
    const byModel = {};
    for (const c of this.cars) (byModel[c.m] ??= []).push(c);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    for (const [key, list] of Object.entries(byModel)) {
      const geo = key === 'auto' ? autoGeometry() : key === 'scooter' ? riderGeometry() : lowGeometry(key);
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      im.name = `traffic:${key}`; im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
      const colors = key === 'auto' ? ['#ffffff'] : MODELS[key].colors ?? ['#ffffff'];
      list.forEach((c, k) => { c.i = k; c.im = im; im.setColorAt(k, new THREE.Color(colors[(k * 7) % colors.length])); });
      this.meshes[key] = im; scene.add(im);
    }
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._p = new THREE.Vector3(); this._one = new THREE.Vector3(1, 1, 1);
    this.update(0);
  }
  update(dt) {
    const { _m: m, _q: q, _e: e, _p: p, _one: one } = this;
    for (const c of this.cars) {
      const L = c.lane; c.s = (c.s + L.v * dt) % L.len;
      // Binary search the segment holding s.
      let lo = 0, hi = L.cum.length - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (L.cum[mid] <= c.s) lo = mid; else hi = mid; }
      const a = L.pts[lo], b = L.pts[hi], seg = L.cum[hi] - L.cum[lo] || 1, t = (c.s - L.cum[lo]) / seg;
      const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, y = L.ys[lo] + (L.ys[hi] - L.ys[lo]) * t;
      e.set(Math.atan2(L.ys[lo] - L.ys[hi], seg) * 0.6, Math.atan2(b[0] - a[0], b[1] - a[1]), 0, 'YXZ'); q.setFromEuler(e);
      m.compose(p.set(x, y, z), q, one); c.im.setMatrixAt(c.i, m);
    }
    for (const im of Object.values(this.meshes)) im.instanceMatrix.needsUpdate = true;
  }
}
