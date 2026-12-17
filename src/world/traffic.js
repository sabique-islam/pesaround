import * as THREE from 'three';
import { MODELS, lowGeometry } from '../vehicles.js';
import { detailMaterial } from '../surface.js';

// Moving traffic on the lanes the bake laid along the main roads (tools/traffic.mjs): cars, autos, buses and
// motorbikes loop along each lane at the lane's speed, evenly spaced so they never overlap. They are scenery: no
// physics, and only the simple low-poly builds are drawn. An auto-rickshaw is built here from boxes.

function boxesGeometry(spec, base) {
  const parts = [], col = [];
  const add = (w, h, d, x, y, z, hex, rx = 0, ry = 0, rz = 0) => {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); g.translate(x, y, z);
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

// Bengaluru auto-rickshaw: green tub, yellow canopy, driver up front, bench behind.
const autoGeometry = () => boxesGeometry(add => {
  add(1.3, 0.55, 2.6, 0, 0.55, 0, '#2c6e3f');     // green tub
  add(1.32, 0.08, 2.62, 0, 0.84, 0, '#1b1b1b');   // black belt line
  add(1.1, 0.34, 0.5, 0, 0.62, 1.12, '#2c6e3f', -0.35); // front apron / cowl
  add(0.5, 0.1, 0.06, 0, 0.42, 1.32, '#1b1b1b');  // front bumper strip
  add(1.25, 0.08, 1.9, 0, 1.75, -0.25, '#f2c230'); // yellow canopy
  add(1.2, 0.85, 0.06, 0, 1.3, -1.2, '#f2c230');  // back of canopy
  for (const z of [-1.05, -0.45, 0.15]) add(1.27, 0.03, 0.045, 0, 1.8, z, '#c79a1d'); // canopy seams
  for (const x of [-0.63, 0.63]) add(0.035, 0.1, 1.92, x, 1.72, -0.25, '#1b1b1b'); // canopy edge trim
  add(1.1, 0.6, 0.05, 0, 1.3, 0.75, '#3a4650');   // windscreen
  for (const x of [-0.6, 0.6]) add(0.05, 0.9, 0.05, x, 1.3, 0.75, '#1b1b1b');
  add(1.24, 0.06, 0.06, 0, 1.63, 0.75, '#1b1b1b'); // windscreen top rail
  add(0.03, 0.42, 0.02, -0.22, 1.22, 0.79, '#1b1b1b', 0, 0, 0.5); // wiper
  // Driver silhouette: torso, head, arms to the handlebar, legs either side of the cowl.
  add(0.4, 0.52, 0.28, 0, 1.18, 0.28, '#4a4238');
  add(0.21, 0.24, 0.22, 0, 1.56, 0.3, '#8d5a3b');
  add(0.23, 0.07, 0.24, 0, 1.7, 0.29, '#1a1412'); // hair
  add(0.52, 0.045, 0.045, 0, 1.08, 0.72, '#1b1b1b'); // handlebar
  for (const x of [-0.24, 0.24]) {
    add(0.09, 0.09, 0.48, x, 1.12, 0.5, '#4a4238'); // arm
    add(0.13, 0.4, 0.16, x * 1.15, 0.72, 0.52, '#2a2a33', 0.5); // leg
    add(0.05, 0.16, 0.03, x * 2.35, 1.42, 0.78, '#1b1b1b', 0, 0, x > 0 ? -0.35 : 0.35); // mirror stalk
    add(0.14, 0.1, 0.03, x * 2.6, 1.52, 0.78, '#1b1b1b'); // mirror head
    add(0.11, 0.075, 0.012, x * 2.6, 1.52, 0.76, '#3a4650'); // mirror glass
  }
  add(0.44, 0.12, 0.4, 0, 0.9, 0.22, '#232020'); // driver saddle
  // Passenger bench and a hint of one passenger.
  add(1.05, 0.13, 0.45, 0, 0.92, -0.78, '#5a2e2e');
  add(1.05, 0.5, 0.13, 0, 1.2, -1.02, '#5a2e2e');
  add(0.36, 0.46, 0.26, -0.26, 1.28, -0.82, '#7a2433');
  add(0.2, 0.23, 0.21, -0.26, 1.62, -0.82, '#b97c55');
  add(0.22, 0.3, 0.1, -0.26, 1.58, -0.94, '#1a1412'); // long hair
  // Lamps, plate, mudguards, wheels with hubs.
  add(0.2, 0.2, 0.07, 0, 0.82, 1.3, '#f4f1e4'); // headlamp
  add(0.24, 0.24, 0.04, 0, 0.82, 1.27, '#1b1b1b');
  for (const x of [-0.5, 0.5]) {
    add(0.12, 0.09, 0.05, x, 0.78, 1.24, '#e8860c'); // front indicator
    add(0.13, 0.11, 0.05, x, 0.72, -1.32, '#a8201a'); // tail light
    add(0.13, 0.07, 0.05, x, 0.86, -1.32, '#e8860c'); // rear indicator
  }
  add(0.42, 0.11, 0.02, 0, 0.5, -1.32, '#f2c230'); // rear plate, commercial yellow
  for (let i = 0; i < 6; i++) add(0.035, 0.065, 0.01, -0.15 + i * 0.06, 0.5, -1.335, '#17181a');
  add(0.34, 0.05, 0.55, 0, 0.47, 1.05, '#2c6e3f'); // front mudguard crown
  add(0.34, 0.05, 0.3, 0, 0.4, 1.3, '#2c6e3f', 0.7);
  add(0.34, 0.05, 0.3, 0, 0.4, 0.8, '#2c6e3f', -0.7);
  for (const x of [-0.62, 0.62]) add(0.2, 0.06, 0.62, x, 0.46, -0.8, '#1b1b1b'); // rear mudguards
  add(0.1, 0.1, 0.5, 0.45, 0.24, -1.05, '#a7abb0'); // exhaust
  for (const [x, z] of [[-0.62, -0.8], [0.62, -0.8], [0, 1.05]]) {
    add(0.16, 0.42, 0.42, x, 0.21, z, '#151515');
    add(0.18, 0.2, 0.2, x, 0.21, z, '#a7abb0'); // hub
  }
});
// A rider in a helmet on the scooter: legs on the footboard, torso, arms to the bar.
const riderGeometry = () => boxesGeometry(add => {
  add(0.36, 0.5, 0.3, 0, 1.25, -0.2, '#3b4a6b');  // torso
  add(0.34, 0.22, 0.5, 0, 0.88, -0.05, '#2a2a33'); // thighs
  add(0.3, 0.42, 0.16, 0, 0.55, 0.2, '#2a2a33');  // shins
  add(0.26, 0.27, 0.28, 0, 1.64, -0.18, '#c8c8c8'); // helmet
  add(0.27, 0.09, 0.3, 0, 1.66, -0.17, '#1c2733'); // visor band
  add(0.1, 0.05, 0.29, 0, 1.79, -0.18, '#a8201a'); // helmet stripe
  add(0.3, 0.36, 0.13, 0, 1.28, -0.4, '#23262b'); // backpack
  for (const x of [-0.2, 0.2]) {
    add(0.08, 0.08, 0.45, x, 1.3, 0.12, '#3b4a6b'); // arm
    add(0.09, 0.07, 0.12, x, 1.28, 0.38, '#1b1b1b'); // glove on the grip
    add(0.11, 0.06, 0.24, x * 0.7, 0.3, 0.3, '#2a2624'); // shoe on the floorboard
  }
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
    // Same paint material as parked vehicles, plus lamp glow read off the pre-tint vertex colour: red parts
    // are tail/brake lights, amber parts indicators, near-white low parts headlamps. Paint is white in the
    // vertex colours, so a red car does not glow. uTime/uNight come from detailMaterial's sky injection
    // (applied after this wrapper, which must not redeclare them); aLampPhase is per instance, so the blink
    // phase stays with the vehicle instead of hashing its moving position.
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, envMapIntensity: 0.65 });
    mat.customProgramCacheKey = () => 'traffic-lamps';
    mat.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aLampPhase; varying vec3 vLampC; varying vec3 vLampP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLampC = color; vLampP = vec3(aLampPhase, position.y, position.x);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vLampC; varying vec3 vLampP;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          float ph = vLampP.x, ly = vLampP.y;
          float redM = step(0.25, vLampC.r) * step(vLampC.g * 2.2, vLampC.r) * step(vLampC.b * 2.2, vLampC.r) * step(ly, 1.6);
          float brake = smoothstep(0.72, 0.96, sin(uTime * 0.32 + ph * 39.0) * 0.5 + 0.5);
          totalEmissiveRadiance += vec3(1.0, 0.07, 0.04) * redM * (0.16 + 0.75 * brake) * (0.45 + 0.55 * uNight);
          float ambM = step(0.3, vLampC.r) * step(0.07, vLampC.g) * step(vLampC.g, vLampC.r * 0.55)
            * step(vLampC.b, vLampC.g * 0.35) * step(ly, 1.35);
          float indicating = step(fract(uTime / 15.0 + ph), 0.16);
          ambM *= step(0.02, vLampP.z * (step(0.5, fract(ph * 3.7)) * 2.0 - 1.0)); // one side at a time
          float blink = step(fract(uTime * 1.35 + ph * 7.0), 0.52);
          totalEmissiveRadiance += vec3(1.0, 0.45, 0.05) * ambM * indicating * blink * (0.35 + 0.65 * uNight);
          float headM = step(0.8, vLampC.r) * step(vLampC.r, 0.97) * step(vLampC.b, vLampC.r * 0.92) * step(ly, 1.35);
          totalEmissiveRadiance += vec3(1.0, 0.95, 0.82) * headM * (0.04 + 0.5 * uNight);
        }`);
    };
    detailMaterial(mat, { key: 'traffic-paint', mode: 'paint', grain: 0.06, scale: 0.9, bump: 0.25, env: 0.1 });
    for (const [key, list] of Object.entries(byModel)) {
      // Clone so the per-instance phase attribute never lands on the shared parked-vehicle geometry.
      const geo = (key === 'auto' ? autoGeometry() : key === 'scooter' ? riderGeometry() : lowGeometry(key)).clone();
      const phases = new Float32Array(list.length);
      for (let k = 0; k < list.length; k++) phases[k] = rnd();
      geo.setAttribute('aLampPhase', new THREE.InstancedBufferAttribute(phases, 1));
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
