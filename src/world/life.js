import * as THREE from 'three';
import { ENV } from '../env.js';

// Living detail that costs almost nothing: kites circling the thermals over the lake, the cricket ground and
// the main block; dust/pollen motes drifting in the sunlight around the camera; and a Yellow Line metro train
// running the viaduct. All procedural, all quality-gated (Low turns it off).

function birdGeometry() {
  // A kite in silhouette: slim body, long swept wings, forked tail. Wing flap is in the shader (|x| bends up).
  const pos = [];
  const tri = (a, b, c) => pos.push(...a, ...b, ...c);
  // Body (diamond, +z forward) and head.
  tri([0, 0, 0.42], [-0.09, 0, -0.1], [0.09, 0, -0.1]);
  tri([0, 0.03, 0.1], [0, 0, -0.42], [-0.09, 0, -0.1]);
  tri([0, 0.03, 0.1], [0.09, 0, -0.1], [0, 0, -0.42]);
  // Wings: two swept panels a side, slight dihedral built in.
  for (const s of [-1, 1]) {
    tri([s * 0.06, 0, 0.16], [s * 0.62, 0.07, -0.02], [s * 0.1, 0, -0.22]);
    tri([s * 0.62, 0.07, -0.02], [s * 1.05, 0.12, -0.3], [s * 0.42, 0.03, -0.34]);
    tri([s * 0.62, 0.07, -0.02], [s * 0.42, 0.03, -0.34], [s * 0.1, 0, -0.22]);
  }
  // Forked tail.
  tri([-0.05, 0, -0.36], [-0.2, 0, -0.62], [0, 0, -0.5]);
  tri([0.05, 0, -0.36], [0, 0, -0.5], [0.2, 0, -0.62]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

const FLOCKS = [
  { c: [62, 38, 250], r: 70, n: 11, speed: 0.055 },   // over Beratena Agrahara lake
  { c: [-20, 44, 165], r: 85, n: 10, speed: -0.045 }, // over the cricket ground
  { c: [0, 52, -10], r: 95, n: 9, speed: 0.04 },      // over the main block
];

function trainGeometry() {
  // One Yellow Line car: stainless body, yellow band, dark window band, roof AC pods, bogies. +z forward.
  const parts = [], col = [];
  const add = (w, h, d, x, y, z, hex) => {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.translate(x, y, z);
    const c = new THREE.Color(hex);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
    parts.push(g);
  };
  add(2.9, 2.5, 20.8, 0, 2.05, 0, '#c9ccd0');            // body
  add(2.94, 0.85, 20.0, 0, 2.55, 0, '#232a31');          // window band
  add(2.94, 0.34, 20.84, 0, 1.62, 0, '#f2c230');         // Yellow Line band
  add(2.7, 0.22, 20.4, 0, 3.4, 0, '#9aa0a4');            // roof
  for (const z of [-6, 0, 6]) add(1.9, 0.34, 3.4, 0, 3.62, z, '#7e858b'); // AC pods
  add(2.6, 0.7, 0.3, 0, 2.2, 10.45, '#2b333b');          // cab front glass
  add(2.94, 0.3, 0.24, 0, 1.1, 10.42, '#f2c230');        // cab skirt band
  for (const x of [-0.95, 0.95]) add(0.28, 0.2, 0.1, x, 1.45, 10.55, '#fff3cf'); // headlights
  for (const z of [-7.2, 7.2]) { add(2.2, 0.75, 3.0, 0, 0.42, z, '#1d1f22'); }    // bogies
  for (const sx of [-1, 1]) for (const z of [-8.6, -3.4, 1.8, 7.0]) add(0.06, 1.85, 1.3, sx * 1.47, 1.95, z, '#aeb4ba'); // doors
  const pos = [], nor = [];
  for (const g of parts) { pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeBoundingSphere();
  return geo;
}

export function createLife(world, heightAt) {
  const group = new THREE.Group(); group.name = 'life';
  let quality = 'high';

  // --- Birds ---
  const birds = [];
  let seed = 31; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const f of FLOCKS) for (let i = 0; i < f.n; i++) {
    birds.push({ f, a: rnd() * Math.PI * 2, r: f.r * (0.55 + rnd() * 0.7), h: (rnd() - 0.5) * 16, ph: rnd() * 20, glide: rnd() });
  }
  const birdGeo = birdGeometry();
  const phases = new Float32Array(birds.length);
  birds.forEach((b, i) => { phases[i] = b.ph; });
  birdGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
  const birdMat = new THREE.MeshLambertMaterial({ color: '#2e2a26', side: THREE.DoubleSide });
  birdMat.customProgramCacheKey = () => 'birds';
  birdMat.onBeforeCompile = sh => {
    sh.uniforms.uTime = ENV.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aPhase; uniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        // Flap in bursts, then glide: the envelope is a slow square-ish wave per bird.
        float env = smoothstep(0.15, 0.45, sin(uTime * 0.23 + aPhase * 3.1) * 0.5 + 0.5);
        transformed.y += sin(uTime * 7.5 + aPhase * 17.0) * abs(position.x) * 0.55 * env;`);
  };
  const birdMesh = new THREE.InstancedMesh(birdGeo, birdMat, birds.length);
  birdMesh.frustumCulled = false; birdMesh.name = 'birds';
  group.add(birdMesh);

  // --- Dust / pollen motes around the camera ---
  const MOTES = 420, BOX = [56, 16, 56];
  const mpos = new Float32Array(MOTES * 3);
  for (let i = 0; i < MOTES; i++) { mpos[i * 3] = rnd() * BOX[0]; mpos[i * 3 + 1] = rnd() * BOX[1]; mpos[i * 3 + 2] = rnd() * BOX[2]; }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(mpos, 3));
  const moteMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: ENV.uTime, uNight: ENV.uNight, uCam: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(...BOX) } },
    vertexShader: `
      uniform float uTime; uniform vec3 uCam, uBox; varying float vA;
      void main() {
        vec3 drift = position + vec3(uTime * 0.55, sin(uTime * 0.4 + position.x) * 0.6, uTime * 0.22);
        vec3 p = mod(drift - uCam, uBox) - uBox * 0.5 + uCam;
        p.y = uCam.y - 2.0 + mod(drift.y, uBox.y);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float d = -mv.z;
        vA = smoothstep(1.5, 6.0, d) * (1.0 - smoothstep(18.0, 30.0, d));
        gl_PointSize = clamp(26.0 / max(d, 1.0), 1.0, 4.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float uNight; varying float vA;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float a = smoothstep(0.5, 0.05, length(q)) * vA * 0.10 * (1.0 - uNight);
        gl_FragColor = vec4(vec3(1.0, 0.93, 0.8), a);
      }`,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.frustumCulled = false; motes.name = 'dust';
  group.add(motes);

  // --- Metro train on the longest rail deck ---
  let train = null;
  const rail = (world.decks ?? []).filter(d => d.kind === 'rail' && d.pts.length > 3)
    .sort((a, b) => b.pts.length - a.pts.length)[0];
  if (rail) {
    const pts = rail.pts, cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const raw = pts.map(([x, z]) => heightAt(x, z) + rail.y);
    const ys = raw.map((_, i) => (raw[Math.max(0, i - 1)] + raw[i] * 2 + raw[Math.min(raw.length - 1, i + 1)]) / 4);
    const cars = new THREE.InstancedMesh(trainGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true }), 3);
    cars.castShadow = true; cars.frustumCulled = false; cars.name = 'metro-train';
    group.add(cars);
    train = { pts, cum, ys, len: cum[cum.length - 1], cars, s: cum[cum.length - 1] * 0.35, v: 16 };
  }
  const atS = (tr, s) => {
    const { pts, cum, ys } = tr;
    s = ((s % tr.len) + tr.len) % tr.len;
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= s) lo = mid; else hi = mid; }
    const seg = cum[hi] - cum[lo] || 1, t = (s - cum[lo]) / seg;
    return {
      x: pts[lo][0] + (pts[hi][0] - pts[lo][0]) * t,
      z: pts[lo][1] + (pts[hi][1] - pts[lo][1]) * t,
      y: ys[lo] + (ys[hi] - ys[lo]) * t,
      yaw: Math.atan2(pts[hi][0] - pts[lo][0], pts[hi][1] - pts[lo][1]),
    };
  };

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  let t = 0;
  function update(dt, camera, night = 0) {
    t += dt;
    const showBirds = quality !== 'low';
    birdMesh.visible = showBirds;
    if (showBirds) {
      const n = quality === 'medium' ? Math.ceil(birds.length * 0.6) : birds.length;
      birdMesh.count = n;
      for (let i = 0; i < n; i++) {
        const b = birds[i];
        b.a += b.f.speed * dt * (b.f.r / b.r);
        const x = b.f.c[0] + Math.cos(b.a) * b.r, z = b.f.c[2] + Math.sin(b.a) * b.r;
        const y = heightAt(x, z) + b.f.c[1] + b.h + Math.sin(t * 0.35 + b.ph) * 2.2;
        const dir = Math.sign(b.f.speed);
        const yaw = Math.atan2(-Math.sin(b.a) * dir, Math.cos(b.a) * dir);
        e.set(0.06, yaw, dir * 0.32, 'YXZ'); q.setFromEuler(e);
        m4.compose(v.set(x, y, z), q, one);
        birdMesh.setMatrixAt(i, m4);
      }
      birdMesh.instanceMatrix.needsUpdate = true;
    }
    motes.visible = quality === 'high' && night < 0.6;
    if (motes.visible) moteMat.uniforms.uCam.value.copy(camera.position);
    if (train) {
      train.s = (train.s + train.v * dt) % train.len;
      for (let k = 0; k < 3; k++) {
        const p = atS(train, train.s - k * 21.4);
        e.set(0, p.yaw, 0); q.setFromEuler(e);
        m4.compose(v.set(p.x, p.y + 0.25, p.z), q, one);
        train.cars.setMatrixAt(k, m4);
      }
      train.cars.instanceMatrix.needsUpdate = true;
    }
  }
  return {
    group, update,
    setQuality(q_) { quality = q_; },
  };
}
