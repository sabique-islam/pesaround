import * as THREE from 'three';
import { ENV } from '../env.js';

// Living detail that costs almost nothing: kites circling the thermals over the lake, the cricket ground and
// the main block; dust/pollen motes drifting in the sunlight around the camera; and a Yellow Line metro train
// (the Yellow Line trains live in metro.js). All procedural, all quality-gated (Low turns it off).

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
  }
  return {
    group, update,
    setQuality(q_) { quality = q_; },
  };
}
