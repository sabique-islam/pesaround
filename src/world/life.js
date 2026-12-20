import * as THREE from 'three';
import { ENV } from '../env.js';
import { pushOffRoad } from './placement.js';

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

// Merged vertex-coloured boxes/cylinders for the static dressing below (one draw call).
class DressBatch {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.c = new THREE.Color(); }
  add(geo, hex) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (!g.attributes.normal) g.computeVertexNormals();
    this.c.set(hex);
    this.pos.push(...g.attributes.position.array);
    this.nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) this.col.push(this.c.r, this.c.g, this.c.b);
    return this;
  }
  box(w, h, d, x, y, z, hex, ry = 0, rz = 0, rx = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz); if (ry) g.rotateY(ry);
    return this.add(g.translate(x, y, z), hex);
  }
  cyl(r0, r1, h, x, y, z, hex, seg = 9) {
    return this.add(new THREE.CylinderGeometry(r0, r1, h, seg).translate(x, y, z), hex);
  }
  mesh() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }
}
function dressSign(lines, bg, fg = '#ffffff') {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 224;
  const x = cv.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, 1024, 224);
  x.strokeStyle = fg; x.lineWidth = 6; x.strokeRect(10, 10, 1004, 204);
  x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = "800 84px 'JetBrains Mono', monospace"; x.fillText(lines[0], 512, lines[1] ? 78 : 114);
  if (lines[1]) { x.font = "600 44px 'JetBrains Mono', monospace"; x.globalAlpha = 0.9; x.fillText(lines[1], 512, 162); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return tex;
}
function dressPlane(tex, w, h, x, y, z, ry = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
    new THREE.MeshLambertMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.3 }));
  m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = true;
  return m;
}

export function createLife(world, heightAt) {
  const group = new THREE.Group(); group.name = 'life';
  let quality = 'high';
  let stallLight = null;

  // --- Static dressing that must read at eye level (not quality-gated) ---
  {
    const has = name => (world.places ?? []).some(q => q.name === name);
    const b = new DressBatch();
    if (has('Plaza')) {
      // Roshni Pan & Tea stall, Konappana Agrahara signal (-22, 672): the baked
      // box + mid-wall awning slab read as a blank grey block from the road.
      // Dress the same cleared footprint as a working stall: striped canopy on
      // poles, signboards on three faces, counter with display case, kettle and
      // jars, crates, stools, gas cylinder and a warm bulb string for the night.
      const [sx, sz] = pushOffRoad(world, -22, 672, 0.65, 2.2, 1.6);
      const stall = new THREE.Group();
      stall.position.set(sx, heightAt(sx, sz), sz); stall.rotation.y = 0.65;
      stall.name = 'roshni-stall-dressing';
      const sb = new DressBatch();
      sb.box(6.0, 0.14, 4.9, 0, 0.04, 0.35, '#9d968a');                    // paved apron
      sb.box(4.34, 0.62, 2.74, 0, 0.31, 0, '#2e6b6b');                     // painted lower band
      sb.box(4.34, 0.34, 2.74, 0, 2.18, 0, '#b3312c');                     // painted upper band
      for (const px of [-2.05, 2.05]) sb.box(0.16, 2.5, 0.16, px, 1.25, 1.32, '#7a4a2a'); // corner posts
      sb.box(4.9, 0.14, 3.3, 0, 2.62, 0, '#8a4a34');                       // roof sheet
      sb.box(4.9, 0.3, 0.1, 0, 2.5, 1.66, '#7a1f1f');                      // roof fascia
      // Striped canopy sloping down over the counter, on two front poles.
      for (let i = 0; i < 8; i++)
        sb.box(0.68, 0.07, 2.15, -2.38 + i * 0.68, 2.62, 2.05, i % 2 ? '#f0e6d2' : '#b3312c', 0, 0, 0.34);
      for (const px of [-2.55, 2.55]) sb.cyl(0.045, 0.045, 2.28, px, 1.14, 2.95, '#4a4440', 7);
      sb.box(5.3, 0.09, 0.09, 0, 2.3, 2.95, '#4a4440');
      // Counter, top slab, glass display case with packets, kettle, jars, cups.
      sb.box(3.9, 1.02, 0.62, 0, 0.51, 1.62, '#7a5a3a');
      sb.box(4.1, 0.09, 0.82, 0, 1.06, 1.62, '#e9e2d4');
      sb.box(1.7, 0.62, 0.5, -0.95, 1.42, 1.58, '#9fc4d4');                // display case
      sb.box(1.78, 0.07, 0.56, -0.95, 1.76, 1.58, '#4a4440');
      const pkt = ['#d8521e', '#2b7a4a', '#e8c33a', '#2b5f8a', '#c23a6e', '#e8e4d8'];
      for (let k = 0; k < 6; k++) sb.box(0.2, 0.34, 0.06, -1.62 + k * 0.27, 1.36, 1.86, pkt[k]);
      sb.cyl(0.17, 0.2, 0.34, 0.75, 1.28, 1.55, '#b9bec4', 10);            // kettle
      sb.cyl(0.05, 0.05, 0.16, 0.75, 1.52, 1.55, '#3c4043', 7);
      sb.box(0.42, 0.3, 0.42, 0.75, 0.95, 1.95, '#3a3d40');                // stove
      for (let k = 0; k < 3; k++) {
        sb.cyl(0.13, 0.13, 0.36, 1.35 + k * 0.34, 1.29, 1.5, pkt[k + 1], 9); // jars
        sb.cyl(0.14, 0.14, 0.05, 1.35 + k * 0.34, 1.49, 1.5, '#c8ccd0', 9);
      }
      for (let k = 0; k < 4; k++) sb.cyl(0.045, 0.035, 0.1, 0.15 + k * 0.16, 1.16, 1.88, '#f4f2ee', 7); // chai cups
      // Menu / poster boards on the side and back walls.
      sb.box(0.06, 1.15, 1.5, 2.2, 1.45, 0, '#26282a');
      for (let k = 0; k < 4; k++) sb.box(0.03, 0.09, 1.2 - k * 0.18, 2.24, 1.78 - k * 0.24, 0, '#e8c33a');
      sb.box(1.5, 1.05, 0.06, -1.1, 1.5, -1.34, '#e7dfc9');
      sb.box(0.62, 0.8, 0.03, -1.45, 1.52, -1.38, '#d8521e');
      sb.box(0.62, 0.8, 0.03, -0.72, 1.52, -1.38, '#2b5f8a');
      // Crates, bottle crate, gas cylinder, stools, bin, bench.
      const crate = (x, y, z, hex, ry = 0) => {
        sb.box(0.62, 0.42, 0.48, x, y, z, hex, ry);
        sb.box(0.66, 0.07, 0.52, x, y + 0.22, z, '#5a4632', ry);
      };
      crate(-2.85, 0.24, 1.5, '#2b5f8a'); crate(-2.8, 0.68, 1.45, '#b3312c', 0.16); crate(-2.9, 0.24, 0.85, '#2e6b4f', -0.1);
      crate(2.85, 0.24, 1.35, '#c4673f');
      for (let k = 0; k < 6; k++) sb.cyl(0.05, 0.05, 0.3, 2.68 + (k % 3) * 0.18, 0.62, 1.24 + Math.floor(k / 3) * 0.2, pkt[k], 7);
      sb.cyl(0.19, 0.19, 0.78, 2.75, 0.42, 0.35, '#b3312c', 10);           // LPG cylinder
      sb.cyl(0.07, 0.07, 0.14, 2.75, 0.88, 0.35, '#3c4043', 7);
      for (const [px, pz] of [[-1.6, 2.75], [0.1, 2.9], [1.7, 2.75], [3.1, 2.2]]) {
        sb.cyl(0.19, 0.16, 0.09, px, 0.5, pz, '#c4673f', 9);
        sb.cyl(0.05, 0.07, 0.46, px, 0.24, pz, '#4a4440', 7);
      }
      sb.cyl(0.26, 0.22, 0.72, -3.15, 0.36, 2.4, '#3f6b4f', 9);            // bin
      sb.box(1.9, 0.09, 0.5, -3.3, 0.5, -0.5, '#9a6b45', Math.PI / 2);     // bench
      // Bulb string under the canopy front edge.
      for (let k = 0; k < 9; k++) {
        const bx = -2.4 + k * 0.6, by = 2.22 - Math.sin((k / 8) * Math.PI) * 0.14;
        sb.box(0.09, 0.13, 0.09, bx, by, 2.92, '#ffd9a0');
      }
      stall.add(sb.mesh());
      const signTex = dressSign(['ROSHNI PAN & TEA', 'CHAI · PAN · SUTTA BREAK'], '#7a1f1f');
      stall.add(dressPlane(signTex, 4.7, 1.03, 0, 3.28, 1.55, 0));         // front, to the signal
      stall.add(dressPlane(signTex, 4.7, 1.03, 0, 3.28, -1.55, Math.PI));  // back, to campus approach
      stall.add(dressPlane(signTex, 3.1, 0.68, 2.42, 3.12, 0, Math.PI / 2)); // side
      for (const px of [-2.1, 2.1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.15, 0.09),
          new THREE.MeshLambertMaterial({ color: '#4a4440' }));
        post.position.set(px, 2.75, 1.5); stall.add(post);
        const post2 = post.clone(); post2.position.z = -1.5; stall.add(post2);
      }
      stallLight = new THREE.PointLight('#ffc98a', 0, 17, 1.7);
      stallLight.position.set(0, 2.15, 2.4);
      stall.add(stallLight);
      group.add(stall);

      // Cricket boundary: the rope ring sits at ground level but its long
      // straight chords read as a floating bar with nothing holding it. Posts
      // every ~3.4 m (ground to chord height, red caps, base discs) and short
      // alternating rope caps break the bar up and ground it.
      const cricket = (world.places ?? []).find(q => q.name === 'PES Cricket Ground');
      if (cricket) {
        const cx = cricket.pts.reduce((a, q) => a + q[0], 0) / cricket.pts.length;
        const cz = cricket.pts.reduce((a, q) => a + q[1], 0) / cricket.pts.length;
        const ring = cricket.pts.map(q => [cx + (q[0] - cx) * 0.94, cz + (q[1] - cz) * 0.94]);
        let cap = 0;
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i], c = ring[(i + 1) % ring.length];
          const dx = c[0] - a[0], dz = c[1] - a[1], L = Math.hypot(dx, dz);
          if (L < 0.5) continue;
          const chordY = heightAt((a[0] + c[0]) / 2, (a[1] + c[1]) / 2) + 0.04; // as drawn by props
          const n = Math.max(2, Math.round(L / 3.4));
          for (let k = 0; k < n; k++) {
            const t = k / n, px = a[0] + dx * t, pz = a[1] + dz * t;
            const gy = heightAt(px, pz), top = Math.max(chordY + 0.08, gy + 0.22);
            b.cyl(0.035, 0.045, top - gy + 0.08, px, (top + gy) / 2 - 0.02, pz, '#e8e4d8', 7);
            b.box(0.13, 0.09, 0.13, px, top, pz, '#c23a2e');
            b.cyl(0.17, 0.19, 0.05, px, gy + 0.025, pz, '#8a7f6e', 9);
            const mx = a[0] + dx * (t + 0.5 / n), mz = a[1] + dz * (t + 0.5 / n);
            b.box(L / n * 0.62, 0.13, 0.13, mx, chordY + 0.045, mz,
              cap++ % 2 ? '#e8e4d8' : '#c23a2e', Math.atan2(-dz, dx));
          }
        }
        // Sightscreen rear frames: outriggers, braces and wheel bogies behind
        // the baked screens so they read as movable screens, not walls.
        for (const [scx, scz, rear] of [[-23.6, 72.3, -1], [-18.2, 202.3, 1]]) {
          const rot = 0.09, cu = Math.cos(rot), su = Math.sin(rot);
          const at = (u, v) => [scx + u * cu + v * su, scz - u * su + v * cu];
          const gy = heightAt(scx, scz);
          for (const u of [-4.6, 0, 4.6]) {
            const [px, pz] = at(u, rear * 1.7);
            b.box(0.16, 4.9, 0.16, px, gy + 2.45, pz, '#6a7078', rot);
            const [wx, wz] = at(u, rear * 2.15);
            b.cyl(0.34, 0.34, 0.18, wx, gy + 0.34, wz, '#2c2c2c', 10);
            const [bx2, bz2] = at(u, rear * 0.85);
            b.box(0.1, 0.1, 2.6, bx2, gy + 1.35, bz2, '#6a7078', rot, 0, rear * 0.62);
          }
          const [tx, tz] = at(0, rear * 1.7);
          b.box(11.8, 0.16, 0.16, tx, gy + 4.85, tz, '#6a7078', rot);
          b.box(11.8, 0.12, 0.12, tx, gy + 0.55, tz, '#6a7078', rot);
        }
      }
    }
    if (b.pos.length) group.add(b.mesh());
  }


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
    if (stallLight) stallLight.intensity = 26 * night;
    if (motes.visible) moteMat.uniforms.uCam.value.copy(camera.position);
  }
  return {
    group, update,
    setQuality(q_) { quality = q_; },
  };
}
