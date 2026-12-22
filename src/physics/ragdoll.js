import { makeStudent } from '../character.js';

// One active ragdoll. Joints are particles with distance constraints; muscles are a pull back toward a
// standing pose, so a hit flops and then the student gets up. The crowd stays on capsules.

const G = 9.81;

function hangBind(x, y, z, yaw, M, vx, vy, vz) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const p = (lx, ly, lz, jx = 0, jy = 0, jz = 0) => ({
    x: x + lx * c + lz * s, y: y + ly, z: z - lx * s + lz * c,
    px: 0, py: 0, pz: 0, vx: vx + jx, vy: vy + jy, vz: vz + jz,
  });
  const hy = M.hipY, sx = M.shoulderX, sy = M.shoulderY, hx = M.hipX;
  return {
    pelvis: p(0, hy, 0),
    chest: p(0, hy + M.head * 0.48, 0.02),
    head: p(0, hy + M.head + 0.08, 0.03, 0, 0.4, 0),
    lsho: p(-sx, hy + sy, 0),
    lelbow: p(-sx, hy + sy - M.arm, 0.04, -0.4, 0.2, 0),
    lhand: p(-sx, hy + sy - M.arm - M.fore, 0.08),
    rsho: p(sx, hy + sy, 0),
    relbow: p(sx, hy + sy - M.arm, 0.04, 0.4, 0.2, 0),
    rhand: p(sx, hy + sy - M.arm - M.fore, 0.08),
    lhip: p(-hx, hy, 0),
    lknee: p(-hx, hy - M.thigh, 0.02),
    lfoot: p(-hx, hy - M.thigh - M.shin, 0.06),
    rhip: p(hx, hy, 0),
    rknee: p(hx, hy - M.thigh, 0.02),
    rfoot: p(hx, hy - M.thigh - M.shin, 0.06),
  };
}

function link(M) {
  const chest = M.head * 0.48, span = Math.hypot(M.shoulderX, M.shoulderY - chest, 0.02);
  return [
    ['pelvis', 'chest', chest],
    ['chest', 'head', M.head + 0.08 - chest],
    ['chest', 'lsho', span], ['lsho', 'lelbow', M.arm], ['lelbow', 'lhand', M.fore],
    ['chest', 'rsho', span], ['rsho', 'relbow', M.arm], ['relbow', 'rhand', M.fore],
    ['pelvis', 'lhip', M.hipX], ['lhip', 'lknee', M.thigh], ['lknee', 'lfoot', M.shin],
    ['pelvis', 'rhip', M.hipX], ['rhip', 'rknee', M.thigh], ['rknee', 'rfoot', M.shin],
  ];
}

export class Ragdoll {
  constructor(scene, spatial) {
    this.scene = scene; this.spatial = spatial;
    this.active = false; this.owner = null; this.npcMesh = null;
  }

  start({ owner, student, look, x, y, z, yaw, vx, vy, vz, onDone }) {
    if (this.active) this.#finish();
    this.owner = owner; this.onDone = onDone; this.yaw = yaw; this.t = 0; this.still = 0; this.rising = 0; this._acc = 0;
    this.strength = 0; this.active = true;
    if (owner === 'player') this.mesh = student;
    else {
      if (!this.npcMesh) { this.npcMesh = makeStudent(look); this.scene.add(this.npcMesh.root); }
      this.npcMesh.root.visible = true;
      if (!this.npcMesh.root.parent) this.scene.add(this.npcMesh.root);
      this.mesh = this.npcMesh;
    }
    this.mesh.apply(owner === 'player' ? student.look : look);
    this.M = this.mesh.metrics;
    this.P = hangBind(x, y, z, yaw, this.M, vx, vy || 0, vz);
    this.links = link(this.M);
    this.mesh.root.rotation.set(0, yaw, 0);
    this.#place();
  }

  update(dt) {
    if (!this.active || !this.P) return;
    // Fixed 60 Hz steps from an accumulator, instead of truncating dt at
    // 0.033: at 20 fps the clamp ran the whole bail in slow motion (3.55 s to
    // get up vs 2.20 s at 60 fps, controls locked throughout, and the wreck
    // stood itself up before the rider did), while at 120/240 Hz the smaller
    // steps slid the body metres further. One step size at every refresh rate
    // makes the flop identical everywhere; the 0.05 cap matches main's rawDt
    // clamp, so a tab-return hitch cannot burst either.
    this._acc = Math.min((this._acc || 0) + dt, 0.05 + 1 / 60);
    while (this._acc >= 1 / 60 && this.active) { this.#step(1 / 60); this._acc -= 1 / 60; }
  }

  #step(dt) {
    const P = this.P, S = this.spatial;
    for (const p of Object.values(P)) {
      p.px = p.x; p.py = p.y; p.pz = p.z;
      p.vy -= G * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    }
    const hit = (p, r) => {
      const g = S.groundAt(p.x, p.z, p.y + 0.5, r);
      if (p.y < g + r) { p.y = g + r; p.vx *= 0.55; p.vz *= 0.55; if (p.vy < 0) p.vy *= -0.04; }
      const q = { x: p.x, z: p.z };
      S.collide(q, r, p.y, p.y + r * 2);
      p.x = q.x; p.z = q.z;
    };
    for (let k = 0; k < 7; k++) {
      for (const [a, b, len] of this.links) {
        const A = P[a], B = P[b];
        let dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z;
        const d = Math.hypot(dx, dy, dz) || 1e-4, corr = (d - len) / d * 0.5;
        A.x += dx * corr; A.y += dy * corr; A.z += dz * corr;
        B.x -= dx * corr; B.y -= dy * corr; B.z -= dz * corr;
      }
      hit(P.pelvis, 0.12); hit(P.chest, 0.12); hit(P.head, 0.1);
      hit(P.lfoot, 0.05); hit(P.rfoot, 0.05); hit(P.lhand, 0.04); hit(P.rhand, 0.04);
      // Shoulders, elbows, hips and knees used to have no ground test at all and
      // sank up to 0.16 m under the floor mid-flop. They only need the last two
      // relaxation passes to stay on top of it.
      if (k >= 5) {
        hit(P.lsho, 0.07); hit(P.rsho, 0.07); hit(P.lelbow, 0.05); hit(P.relbow, 0.05);
        hit(P.lhip, 0.08); hit(P.rhip, 0.08); hit(P.lknee, 0.06); hit(P.rknee, 0.06);
      }
    }
    const grip = (p, r) => {
      const gnd = S.groundAt(p.x, p.z, p.y + 0.4, r);
      return p.y <= gnd + r + 0.02;
    };
    if (this.strength > 0) {
      const g = S.groundAt(P.pelvis.x, P.pelvis.z, P.pelvis.y + 0.4);
      const goal = hangBind(P.pelvis.x, g, P.pelvis.z, this.yaw, this.M, 0, 0, 0);
      const k = Math.min(0.35, this.strength * dt);
      for (const key of Object.keys(P)) {
        P[key].x += (goal[key].x - P[key].x) * k;
        P[key].y += (goal[key].y - P[key].y) * k;
        P[key].z += (goal[key].z - P[key].z) * k;
      }
    }
    for (const p of Object.values(P)) {
      p.vx = (p.x - p.px) / dt; p.vy = (p.y - p.py) / dt; p.vz = (p.z - p.pz) / dt;
      // Ground friction as a time constant (0.62 per 1/60 s), not per frame:
      // a flat per-frame factor stopped the slide almost dead at 120 Hz and
      // let it run long at 30.
      if (grip(p, 0.08)) { const f = 0.62 ** (dt * 60); p.vx *= f; p.vz *= f; if (p.vy < 0) p.vy = 0; }
      const sp = Math.hypot(p.vx, p.vy, p.vz);
      if (sp > 18) { const s = 18 / sp; p.vx *= s; p.vy *= s; p.vz *= s; }
    }
    this.#place();
    this.t += dt;
    const pel = P.pelvis, spd = Math.hypot(pel.vx, pel.vy, pel.vz);
    const g = S.groundAt(pel.x, pel.z, pel.y + 0.5);
    const low = pel.y < g + this.M.hipY + 0.25 && spd < 1.1;
    this.still = low ? this.still + dt : 0;
    if (this.t > 0.35 && (this.still > 0.28 || this.t > 1.7)) this.strength = Math.min(7, this.strength + dt * 10);
    if (this.strength > 2 && pel.y > g + this.M.hipY * 0.75) this.rising += dt; else this.rising = 0;
    if (this.rising > 0.35 || this.t > 3.6) this.#finish(false);
  }

  #place() {
    const P = this.P, m = this.mesh, M = this.M;
    m.root.position.set(P.pelvis.x, P.pelvis.y - M.hipY, P.pelvis.z);
    m.root.rotation.set(0, this.yaw, 0);
    m.root.updateMatrixWorld(true);
    m.aim(P);
    this.foot = { x: P.pelvis.x, y: P.pelvis.y - M.hipY, z: P.pelvis.z };
  }

  #finish() {
    if (!this.active) return;
    const pel = this.P?.pelvis, y = pel ? this.spatial.groundAt(pel.x, pel.z, pel.y + 1) : 0;
    const done = this.onDone, owner = this.owner;
    this.active = false; this.owner = null; this.onDone = null; this.strength = 0;
    if (owner === 'npc' && this.npcMesh) this.npcMesh.root.visible = false;
    if (done && pel) done(pel.x, y, pel.z, this.yaw);
  }
}
