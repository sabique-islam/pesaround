import { metresTo, randomFrom } from '../util.js';
import * as THREE from 'three';
import { MODELS, lowGeometry, pushOutOfBox } from '../vehicles.js';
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
// Vehicle-class bans (run 275): auto_rickshaw=no carriageway (the NICE
// expressway) spawns no autos; its motorcycle night ban hides scooters
// between the tagged hours instead of removing them by day.
export const vehicleMix = lane => (MIX[lane.kind] ?? MIX.other)
  .filter(([key]) => !(lane.noAuto && key === 'auto'));
// Motorcycle speed limit (run 277): lanes majority-on maxspeed:motorcycle
// carriageway (RR ORR 50 vs 60) carry mcV; scooters cruise at it, every
// other model at lane speed.
export const cruiseOf = (lane, model) =>
  model === 'scooter' && lane.mcV ? Math.min(lane.v, lane.mcV) : lane.v;
export const mcBanned = (lane, hour) => {
  if (!lane.mcNight || hour == null) return false;
  const [from, to] = lane.mcNight;
  return from <= to ? hour >= from && hour < to : hour >= from || hour < to;
};

export class Traffic {
  constructor(scene, world, heightAt) {
    this.lanes = []; this.cars = []; this.meshes = {};
    const lanes = world.traffic?.lanes ?? [];
    const rnd = randomFrom(11);
    for (const l of lanes) {
      const pts = l.pts, n = pts.length, cum = new Float32Array(n), ys = new Float32Array(n);
      for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      const raw = pts.map(([x, z]) => heightAt(x, z) + (l.y ?? 0));
      for (let i = 0; i < n; i++) { let s = 0, k = 0; for (let j = Math.max(0, i - 3); j <= Math.min(n - 1, i + 3); j++) { s += raw[j]; k++; } ys[i] = s / k; }
      let cx = 0, cz = 0;
      for (const [px, pz] of pts) { cx += px; cz += pz; }
      cx /= n; cz /= n;
      let reach = 0;
      for (const [px, pz] of pts) reach = Math.max(reach, Math.hypot(px - cx, pz - cz));
      const lane = { pts, cum, ys, len: cum[n - 1], v: l.v, cx, cz, reach, cars: [], noAuto: l.noAuto, mcNight: l.mcNight, mcV: l.mcV };
      this.lanes.push(lane);
      const count = Math.max(1, Math.floor(lane.len / l.every)), mix = vehicleMix(l), off = rnd() * l.every;
      for (let k = 0; k < count; k++) {
        let r = rnd(), m = 'hatch';
        for (const [key, p] of mix) { if (r < p) { m = key; break; } r -= p; }
        const car = { lane, s: (off + k * l.every + (rnd() - 0.5) * l.every * 0.3) % lane.len, m, i: 0, v: cruiseOf(l, m), x: 0, y: 0, z: 0, heading: 0 };
        this.cars.push(car); lane.cars.push(car);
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
  /** On-foot solidity: nobody walks through the side of a traffic car. */
  pushOut(pos, r = 0.35) {
    for (const car of this.cars) {
      if (car.hidden) continue; // night-banned scooter: not there, not solid
      // Centre reject first (run 35): ~277 cars every frame on foot, and
      // the hull reduce below ran for every one of them.
      const dx = pos.x - car.x, dz = pos.z - car.z;
      if (dx * dx + dz * dz > 100) continue;
      const M = MODELS[car.m];
      const hw = M ? M.hull[0][2] / 2 : 0.66, hl = M ? M.hull[0][3] / 2 : 1.33;
      const top = M ? M.hull.reduce((t, b) => Math.max(t, b[5]), 0) : 1.8;
      pushOutOfBox(pos, r, car.x + (car.shoveX ?? 0), car.z + (car.shoveZ ?? 0), car.y, car.heading, hw, hl, top);
    }
  }
  // obstacles: [{x, z, y}] the player (on foot or in a vehicle). Cars brake
  // for someone in their lane and queue behind a braking leader instead of
  // driving through both; far lanes just advance and recover to lane speed.
  update(dt, cam, obstacles = [], hour = null) {
    const { _m: m, _q: q, _e: e, _p: p, _one: one } = this;
    // A live vehicle sitting in the lane (parked there, shoved there, the
    // player's own) is an obstacle too: traffic used to drive through a
    // shoved car at full lane speed, centre distance 0.00. Prefiltered to
    // the camera's neighbourhood (run 35): `live` only grows over a session
    // (crash conversions), every near car scanned every obstacle, and an
    // obstacle only matters within 42 m ahead of a car — one 560 m from
    // the camera can only brake traffic nobody can see.
    if (this.liveVehicles?.length) {
      obstacles = obstacles.concat(cam
        ? this.liveVehicles.filter(v => (v.x - cam.x) ** 2 + (v.z - cam.z) ** 2 < 560 * 560)
        : this.liveVehicles);
    }
    // RR runs ~277 traffic cars on lanes spanning kilometres; every one got a
    // matrix write and a full buffer upload every frame, wherever the camera
    // was. Cars on lanes wholly beyond 700 m only advance their arc length.
    const dirty = new Set();
    for (const c of this.cars) {
      const L = c.lane;
      const near = !cam || Math.hypot(L.cx - cam.x, L.cz - cam.z) <= 700 + L.reach;
      let want = cruiseOf(L, c.m), emergency = false;
      if (near && dt > 0) {
        // Position/direction at current arc length, for obstacle + following.
        let lo = 0, hi = L.cum.length - 1;
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (L.cum[mid] <= c.s) lo = mid; else hi = mid; }
        const a = L.pts[lo], b = L.pts[hi], seg = L.cum[hi] - L.cum[lo] || 1, t = (c.s - L.cum[lo]) / seg;
        const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
        const y = L.ys[lo] + (L.ys[hi] - L.ys[lo]) * t;
        const dx = (b[0] - a[0]) / seg, dz = (b[1] - a[1]) / seg;
        c.x = x; c.y = y; c.z = z; c.heading = Math.atan2(dx, dz);
        for (const o of obstacles) {
          if (o.y != null && Math.abs(o.y - y) > 3.5) continue; // under/over the deck
          const rx = o.x - x, rz = o.z - z;
          const fwd = rx * dx + rz * dz, side = Math.abs(rx * dz - rz * dx);
          if (fwd > 0.5 && fwd < 42 && side < 1.7) {
            want = Math.min(want, Math.max(0, (fwd - 5.5) * 0.45));
            if (fwd < c.v * 1.15 + 3) emergency = true;
          }
        }
        // Queue behind the leader on the same lane (no wrap: lanes are open
        // polylines, the car at the start is not ahead of the car at the end).
        let gap = Infinity, leaderV = L.v;
        for (const o of L.cars) { if (o.hidden) continue; const g = o.s - c.s; if (g > 0.01 && g < gap) { gap = g; leaderV = o.v; } }
        // Only when the leader is actually slowing: at lane speed the baked
        // spacing is the flow, and following-braking it would slow every lane.
        if (gap < 44 && leaderV < L.v - 0.5) {
          want = Math.min(want, leaderV + Math.max(0, (gap - 9) * 0.42));
          if (gap < c.v * 1.15 + 6) emergency = true;
        }
      }
      // A crash (Garage #collideVehicles): the driver stops for a moment, then
      // pulls away; the shudder offset from the shove decays back to the lane.
      if (c.hitT > 0) { c.hitT -= dt; want = 0; emergency = true; }
      if (c.shoveX || c.shoveZ) {
        const k = Math.exp(-dt * 2.2);
        c.shoveX *= k; c.shoveZ *= k;
        if (Math.abs(c.shoveX) < 0.005) c.shoveX = 0;
        if (Math.abs(c.shoveZ) < 0.005) c.shoveZ = 0;
      }
      const accel = want > c.v ? 2.0 : emergency ? 8 : 4.5;
      c.v += Math.max(-accel * dt, Math.min(accel * dt, want - c.v));
      c.s = (c.s + c.v * dt) % L.len;
      if (!near) continue;
      // Binary search the segment holding s.
      let lo = 0, hi = L.cum.length - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (L.cum[mid] <= c.s) lo = mid; else hi = mid; }
      const a = L.pts[lo], b = L.pts[hi], seg = L.cum[hi] - L.cum[lo] || 1, t = (c.s - L.cum[lo]) / seg;
      const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, y = L.ys[lo] + (L.ys[hi] - L.ys[lo]) * t;
      c.x = x; c.y = y; c.z = z; c.heading = Math.atan2(b[0] - a[0], b[1] - a[1]);
      e.set(Math.atan2(L.ys[lo] - L.ys[hi], seg) * 0.6, c.heading, 0, 'YXZ'); q.setFromEuler(e);
      c.hidden = c.m === 'scooter' && mcBanned(L, hour);
      m.compose(p.set(x + (c.shoveX ?? 0), y, z + (c.shoveZ ?? 0)), q,
        c.hidden ? this._zero ??= new THREE.Vector3(0, 0, 0) : one);
      c.im.setMatrixAt(c.i, m); dirty.add(c.im);
    }
    for (const im of dirty) im.instanceMatrix.needsUpdate = true;
  }
}

// ---------- student traffic: a handful of students riding/driving, minimal ----------
// Ivy asked for other students on bikes and in cars, inside and outside college,
// "not much tho, minimal": seven pooled agents on real road centrelines, left-hand
// lane offset, campus-slow inside, a bit quicker on Hosur Road / HP Avenue outside.
// Riders wear helmets with hands on the grips (pillion sometimes), indicators blink
// for U-turns and pulling over, and everyone brakes gently for the player and for
// students crossing ahead. Distance-gated: far agents cost a matrix write at most.
function studentRiderGeometry(bikeKey, pillion) {
  return boxesGeometry(add => {
    const shirt = pillion ? '#7a2433' : '#2e5f8a';
    // Rider: hips on the seat, torso leaning to the bars, arms down to the grips.
    add(0.36, 0.52, 0.3, 0, 1.28, -0.18, shirt, 0.18);
    add(0.34, 0.22, 0.52, 0, 0.9, -0.02, '#2a2a33');
    add(0.3, 0.44, 0.16, 0, 0.56, 0.22, '#2a2a33');
    add(0.27, 0.28, 0.29, 0, 1.68, -0.1, '#e8e8e8'); // helmet
    add(0.28, 0.09, 0.3, 0, 1.7, -0.09, '#1c2733'); // visor
    add(0.3, 0.38, 0.14, 0, 1.3, -0.42, '#23262b'); // backpack
    for (const x of [-0.21, 0.21]) {
      add(0.08, 0.08, 0.5, x, 1.32, 0.16, shirt, -0.25); // arm to the grip
      add(0.09, 0.07, 0.13, x * 1.25, 1.24, 0.42, '#1b1b1b'); // glove on the grip
      add(0.11, 0.06, 0.25, x * 0.75, 0.32, 0.3, '#2a2624'); // shoe on the peg
    }
    if (pillion) {
      add(0.34, 0.5, 0.28, 0, 1.36, -0.78, '#c4673f', 0.1);
      add(0.32, 0.2, 0.44, 0, 0.98, -0.62, '#3a3f4a');
      add(0.28, 0.42, 0.15, 0, 0.62, -0.42, '#3a3f4a');
      add(0.26, 0.27, 0.28, 0, 1.74, -0.72, '#c23a2e'); // pillion helmet
      add(0.27, 0.09, 0.29, 0, 1.76, -0.71, '#1c2733');
      for (const x of [-0.2, 0.2]) add(0.07, 0.07, 0.42, x, 1.34, -0.52, '#c4673f', -0.4); // arms to grab rail
    }
  }, lowGeometry(bikeKey).toNonIndexed());
}
function studentCarGeometry(key) {
  return boxesGeometry(add => {
    // Driver silhouette behind the wheel (right-hand drive).
    add(0.38, 0.5, 0.26, 0.36, 1.02, 0.05, '#3b4a6b');
    add(0.21, 0.24, 0.22, 0.36, 1.42, 0.05, '#8d5a3b');
    add(0.23, 0.08, 0.24, 0.36, 1.56, 0.04, '#1a1412');
  }, lowGeometry(key).toNonIndexed());
}

export class StudentTraffic {
  constructor(scene, world, heightAt) {
    this.world = world; this.heightAt = heightAt; this.agents = []; this.time = 0;
    const roads = (world.roads ?? []).map(r => {
      let len = 0;
      for (let i = 1; i < r.pts.length; i++) len += Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]);
      return { ...r, len };
    });
    // Student routes are two-way roads they can turn around on (run
    // 286): agents start dir=-1 on odd indices and flip at each road
    // end, so a oneway route meant wrong-way driving from spawn (EC
    // guerrilla on the 332 m oneway campus drive) and at every turn.
    // EC's pools held two oneway campus drives and the oneway Hosur
    // trunk; ambient lanes already honour oneway, students now skip it.
    const campus = roads.filter(r => r.campus && !r.oneway && r.kind === 'service' && r.len > 150)
      .sort((a, b) => b.len - a.len).slice(0, 4);
    // Outside routes stay public (run 260): RR's pool included a 511 m
    // access=private residential street. Campus roads are private too, but
    // students belong there, so the inside pool keeps them.
    const outside = roads.filter(r => !r.campus && !r.access && !r.mv && !r.oneway && /^(trunk|tertiary|residential|secondary)$/.test(r.kind) && r.len > 320
      && r.pts.some(p => Math.hypot(p[0], p[1]) < 750))
      .sort((a, b) => b.len - a.len).slice(0, 4);
    const routes = [...campus.map(r => ({ r, inside: true })), ...outside.map(r => ({ r, inside: false }))];
    const bikes = ['duke', 'guerrilla', 'scooter', 'mt15'];
    const cars = ['hatch', 'sedan', 'suv'];
    const rnd = randomFrom(4242);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    detailMaterial(mat, { key: 'student-traffic', mode: 'paint', grain: 0.06, scale: 0.9, bump: 0.25, env: 0.15 });
    const plan = [
      { key: bikes[0], inside: true, pillion: true }, { key: bikes[1], inside: true },
      { key: cars[0], inside: true, park: true }, { key: bikes[2], inside: false, pillion: true },
      { key: cars[1], inside: false }, { key: bikes[3], inside: false }, { key: cars[2], inside: true },
    ];
    plan.forEach((p, ai) => {
      const pool = routes.filter(q => q.inside === p.inside);
      if (!pool.length) return;
      const { r } = pool[ai % pool.length];
      const isCar = cars.includes(p.key);
      const geo = isCar ? studentCarGeometry(p.key) : studentRiderGeometry(p.key, !!p.pillion);
      const im = new THREE.InstancedMesh(geo, mat, 1);
      im.name = `student:${p.key}`; im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
      const colors = MODELS[p.key].colors ?? ['#ffffff'];
      im.setColorAt(0, new THREE.Color(colors[(ai * 3) % colors.length]));
      scene.add(im);
      const cum = [0];
      for (let i = 1; i < r.pts.length; i++) cum.push(cum[i - 1] + Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]));
      this.agents.push({
        key: p.key, isCar, inside: p.inside, pillion: !!p.pillion, im,
        road: r, cum, len: r.len, dir: ai % 2 ? -1 : 1,
        s: r.len * (0.15 + 0.7 * rnd()), v: 0,
        // Posted limit caps cruise at 80% (run 258): a student car held
        // 38 km/h on 40-limit tertiary and would hold it on a 20-limit
        // residential street too.
        cruise: Math.min(p.inside ? (isCar ? 4.2 : 5.0) : (isCar ? 10.5 : 9.5),
          r.maxspeed ? r.maxspeed * 0.8 / 3.6 : Infinity),
        lane: Math.min(1.7, r.w / 4), laneCur: Math.min(1.7, r.w / 4), lateral: 0, state: 'run', stateT: 0,
        park: !!p.park, parkS: r.len * 0.55, parkedOnce: false,
        x: 0, z: 0, y: 0, heading: 0, indicator: 0, braking: false, lean: 0,
      });
    });
    // Indicator / brake lamps: one instanced box per corner per agent.
    this.lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.1, 0.06),
      new THREE.MeshBasicMaterial({ color: '#ffffff' }), Math.max(1, this.agents.length * 4));
    this.lamps.name = 'student:lamps'; this.lamps.frustumCulled = false;
    scene.add(this.lamps);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler();
    this._p = new THREE.Vector3(); this._one = new THREE.Vector3(1, 1, 1); this._zero = new THREE.Vector3(0, 0, 0);
    this._s = new THREE.Vector3(); this._c = new THREE.Color(); this.night = 0;
    this.update(0, null, null);
  }
  /** On-foot solidity, same as ambient traffic. */
  pushOut(pos, r = 0.35) {
    for (const a of this.agents) {
      const dx = pos.x - a.x, dz = pos.z - a.z;
      if (dx * dx + dz * dz > 100) continue;
      const M = MODELS[a.key];
      pushOutOfBox(pos, r, a.x + (a.shoveX ?? 0), a.z + (a.shoveZ ?? 0), a.y, a.heading,
        M.hull[0][2] / 2, M.hull[0][3] / 2, M.hull.reduce((t, b) => Math.max(t, b[5]), 0));
    }
  }
  at(a, s) {
    const ss = Math.max(0, Math.min(a.len, s));
    let lo = 0, hi = a.cum.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (a.cum[mid] <= ss) lo = mid; else hi = mid; }
    const p = a.road.pts[lo], q = a.road.pts[hi], seg = a.cum[hi] - a.cum[lo] || 1, t = (ss - a.cum[lo]) / seg;
    let dx = (q[0] - p[0]) / seg, dz = (q[1] - p[1]) / seg;
    if (a.dir < 0) { dx = -dx; dz = -dz; }
    // Left-hand traffic: lane centre is left of the direction of travel.
    const lx = dz, lz = -dx, off = (a.laneCur ?? a.lane) + a.lateral;
    return { x: p[0] + (q[0] - p[0]) * t + lx * off, z: p[1] + (q[1] - p[1]) * t + lz * off, dx, dz };
  }
  update(dt, player, crowd) {
    this.time += dt;
    const blink = (this.time * 1.6) % 1 < 0.55;
    this.agents.forEach((a, ai) => {
      // --- behaviour ---
      let want = a.cruise;
      a.indicator = 0; a.braking = false; a.emergency = false;
      if (a.state === 'turn') {
        a.stateT -= dt; want = 0; a.indicator = 1;
        // Swing across to the other lane during the turn: flipping dir alone
        // teleported the vehicle 2*lane (3.4 m) sideways in one frame, since
        // the left-hand offset mirrors with the direction of travel.
        a.laneCur = Math.max(-a.lane, (a.laneCur ?? a.lane) - dt * (2 * a.lane / 2.2));
        if (a.stateT <= 0) { a.dir *= -1; a.laneCur = a.lane; a.state = 'run'; }
      } else if (a.state === 'parked') {
        a.stateT -= dt; want = 0;
        if (a.stateT <= 0) { a.state = 'run'; a.parkedOnce = true; }
      } else {
        // Slow for curvature ahead.
        const here = this.at(a, a.s), ahead = this.at(a, a.s + a.dir * 18);
        const bend = Math.abs(Math.atan2(here.dx * ahead.dz - here.dz * ahead.dx, here.dx * ahead.dx + here.dz * ahead.dz));
        want = Math.min(want, Math.max(2.2, a.cruise * (1 - bend * 1.1)));
        // Pull over and park for a while, once, on the campus car.
        if (a.park && !a.parkedOnce && Math.abs(a.s - a.parkS) < 14) {
          a.indicator = -1; want = Math.min(want, 2.0);
          a.lateral = Math.min(2.1, a.lateral + dt * 0.9);
          if (Math.abs(a.s - a.parkS) < 2.5 && a.lateral > 1.9) { a.state = 'parked'; a.stateT = 18; }
        } else if (a.lateral > 0) {
          a.indicator = 1;
          a.lateral = Math.max(0, a.lateral - dt * 0.9);
        }
        // Braking for the player / a student ahead in the lane. Seated or
        // downed students and anyone a floor above/below are not in the road.
        const pos = this.at(a, a.s);
        const ay = this.heightAt(pos.x, pos.z);
        const threats = [];
        if (player?.pos) threats.push([player.pos.x, player.pos.z, player.pos.y ?? ay]);
        if (this.liveVehicles) for (const lv of this.liveVehicles) {
          if (Math.abs(lv.x - pos.x) < 16 && Math.abs(lv.z - pos.z) < 16) threats.push([lv.x, lv.z, lv.y ?? ay]);
        }
        if (crowd?.list) for (const n of crowd.list) {
          if (n.down || n.mode === 'sit') continue;
          if (Math.abs(n.x - pos.x) < 16 && Math.abs(n.z - pos.z) < 16) threats.push([n.x, n.z, n.y ?? ay]);
        }
        for (const [tx, tz, ty] of threats) {
          if (Math.abs(ty - ay) > 3) continue;
          const rx = tx - pos.x, rz = tz - pos.z;
          const fwd = rx * pos.dx + rz * pos.dz, side = Math.abs(rx * pos.dz - rz * pos.dx);
          if (fwd > 0.4 && fwd < 15 && side < 1.7) {
            want = Math.min(want, Math.max(0, (fwd - 5.5) * 0.55));
            if (want < a.v - 0.4) a.braking = true;
            // Someone stepping in close: brake hard, not at the gentle rate
            // (at campus cruise a 3 m step-in was driven straight through).
            if (fwd < a.v * 1.1 + 2) a.emergency = true;
          }
        }
        const endDist = a.dir > 0 ? a.len - a.s : a.s;
        if (endDist < 16) { want = Math.min(want, Math.max(0, endDist * 0.35)); a.indicator = 1; }
        if (endDist < 1.2 && a.v < 0.6) { a.state = 'turn'; a.stateT = 2.2; }
      }
      // A crash (Garage #collideVehicles): stop, brake lamps on, then carry on;
      // the shudder offset decays back to the lane line.
      if (a.hitT > 0) { a.hitT -= dt; if (a.state === 'run') { want = 0; a.braking = true; a.emergency = true; } }
      if (a.shoveX || a.shoveZ) {
        const k = Math.exp(-dt * 2.2);
        a.shoveX *= k; a.shoveZ *= k;
        if (Math.abs(a.shoveX) < 0.005) a.shoveX = 0;
        if (Math.abs(a.shoveZ) < 0.005) a.shoveZ = 0;
      }
      const accel = want > a.v ? 1.6 : a.emergency ? 7.5 : 3.2;
      a.v += Math.max(-accel * dt, Math.min(accel * dt, want - a.v));
      if (a.state === 'run') a.s = Math.max(0, Math.min(a.len, a.s + a.dir * a.v * dt));
      const pos = this.at(a, a.s);
      a.x = pos.x; a.z = pos.z;
      a.y = this.heightAt(pos.x, pos.z);
      const targetHeading = Math.atan2(pos.dx, pos.dz) + (a.state === 'turn' ? Math.PI * Math.max(0, 1 - a.stateT / 2.2) : 0);
      let dh = targetHeading - a.heading;
      dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      a.heading += dh * Math.min(1, dt * 3.5 + (dt === 0 ? 1 : 0));
      a.lean = a.isCar ? 0 : Math.max(-0.32, Math.min(0.32, dh * Math.min(1, a.v / 6) * 0.8));
      // --- draw (distance-gated) ---
      const far = player?.pos && metresTo(player, a) > 340;
      this._e.set(0, a.heading, a.lean, 'YXZ'); this._q.setFromEuler(this._e);
      this._m.compose(this._p.set(a.x + (a.shoveX ?? 0), a.y, a.z + (a.shoveZ ?? 0)), this._q, far ? this._zero : this._one);
      a.im.setMatrixAt(0, this._m); a.im.instanceMatrix.needsUpdate = true;
      const M = MODELS[a.key], hl = (M.len ?? 4) / 2, hw = (M.width ?? 1.8) / 2;
      const fx = Math.sin(a.heading), fz = Math.cos(a.heading), rx = fz, rz = -fx;
      // Night lamps: the corner boxes are the head/tail lights as well as the
      // indicators. They only ever lit for indicating/braking, so student
      // vehicles drove the campus pitch dark at night (this.night is set by
      // main each frame). Parked = lights off.
      const nightLights = (this.night ?? 0) > 0.35 && a.state !== 'parked';
      [[-hw, hl], [hw, hl], [-hw, -hl], [hw, -hl]].forEach(([ox, oz], li) => {
        const side = ox < 0 ? -1 : 1, front = li < 2;
        const indicating = a.indicator === side && blink;
        const on = !far && (indicating || (li >= 2 && a.braking) || nightLights);
        const scale = on ? 1 : 0.001;
        this._m.compose(
          this._p.set(a.x + (a.shoveX ?? 0) + rx * ox + fx * oz, a.y + (a.isCar ? 0.72 : 0.95), a.z + (a.shoveZ ?? 0) + rz * ox + fz * oz),
          this._q, this._s.set(scale, scale, scale));
        this.lamps.setMatrixAt(ai * 4 + li, this._m);
        this.lamps.setColorAt(ai * 4 + li, this._c.set(
          indicating ? '#ff9a1f' : li >= 2 && a.braking ? '#ff2a1a' : front ? '#fff3cf' : '#b01a12'));
      });
    });
    this.lamps.instanceMatrix.needsUpdate = true;
    if (this.lamps.instanceColor) this.lamps.instanceColor.needsUpdate = true;
  }
}
