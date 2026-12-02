import * as THREE from 'three';

export const LOOKS = {
  skin: ['#f1c9a5', '#d9a47a', '#b97c55', '#8d5a3b', '#5f3b26'],
  hair: ['#1a1412', '#3a2a20', '#5a3d28', '#8a8a8a'],
  shirt: ['#f2efe8', '#1f4e9c', '#7a2433', '#1d1d20', '#5d6b3a', '#d8a63a', '#c4673f'],
  pants: ['#2f3e5c', '#1c1c1f', '#a8946c', '#6b6b6e'],
};
export const DEFAULT_LOOK = { skin: 1, hair: 0, shirt: 1, pants: 0, bag: true };

/** A low-poly student: lanyard with an ID card, optional backpack. Limbs swing from a distance-driven step phase. */
export function makeStudent(look) {
  const root = new THREE.Group(); root.name = 'student';
  const M = hex => new THREE.MeshLambertMaterial({ color: hex });
  const mats = { skin: M('#ccc'), hair: M('#222'), shirt: M('#fff'), pants: M('#333'), shoe: M('#2a2624'), bag: M('#3b3f46'), strap: M('#1f4e9c'), card: M('#f4f1ea'), helmet: M('#1b1b1d') };
  const box = (w, h, d, m, y = 0) => { const g = new THREE.BoxGeometry(w, h, d).translate(0, y, 0); const mesh = new THREE.Mesh(g, m); mesh.castShadow = true; return mesh; };

  const hips = new THREE.Group(); hips.position.y = 0.92; root.add(hips);
  const torso = new THREE.Group(); hips.add(torso);
  torso.add(box(0.42, 0.56, 0.24, mats.shirt, 0.3));
  torso.add(box(0.1, 0.08, 0.1, mats.skin, 0.62));
  const head = new THREE.Group(); head.position.y = 0.78; torso.add(head);
  const skull = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 1), mats.skin); skull.scale.set(1, 1.12, 1.02); skull.castShadow = true; head.add(skull);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.138, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), mats.hair); hair.position.set(0, 0.03, -0.01); hair.scale.set(1, 1.05, 1.06); hair.castShadow = true; head.add(hair);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), mats.helmet); helmet.position.set(0, 0.03, 0); helmet.scale.set(1, 1.08, 1.12); helmet.visible = false; head.add(helmet);
  const strapL = box(0.025, 0.3, 0.01, mats.strap); strapL.position.set(-0.07, 0.45, 0.125); strapL.rotation.z = -0.25; torso.add(strapL);
  const strapR = box(0.025, 0.3, 0.01, mats.strap); strapR.position.set(0.07, 0.45, 0.125); strapR.rotation.z = 0.25; torso.add(strapR);
  const card = box(0.07, 0.1, 0.01, mats.card); card.position.set(0, 0.26, 0.128); torso.add(card);
  const bag = box(0.34, 0.42, 0.16, mats.bag); bag.position.set(0, 0.32, -0.2); torso.add(bag);

  const limb = (x, y, parts) => { const g = new THREE.Group(); g.position.set(x, y, 0); for (const p of parts) g.add(p); return g; };
  const armL = limb(-0.27, 0.56, [box(0.11, 0.3, 0.12, mats.shirt, -0.13), box(0.09, 0.3, 0.1, mats.skin, -0.42)]);
  const armR = limb(0.27, 0.56, [box(0.11, 0.3, 0.12, mats.shirt, -0.13), box(0.09, 0.3, 0.1, mats.skin, -0.42)]);
  torso.add(armL, armR);
  const shoe = () => { const s = box(0.13, 0.08, 0.26, mats.shoe, -0.88); s.position.z = 0.04; return s; };
  const legL = limb(-0.11, 0, [box(0.16, 0.86, 0.17, mats.pants, -0.43), shoe()]);
  const legR = limb(0.11, 0, [box(0.16, 0.86, 0.17, mats.pants, -0.43), shoe()]);
  hips.add(legL, legR);

  function apply(l) {
    mats.skin.color.set(LOOKS.skin[l.skin] ?? LOOKS.skin[0]); mats.hair.color.set(LOOKS.hair[l.hair] ?? LOOKS.hair[0]);
    mats.shirt.color.set(LOOKS.shirt[l.shirt] ?? LOOKS.shirt[0]); mats.pants.color.set(LOOKS.pants[l.pants] ?? LOOKS.pants[0]);
    bag.visible = !!l.bag;
  }
  apply(look);

  /** Pose from step phase (radians), gait amount 0..1 (0 idle, 1 run), airborne flag, or a riding pose. */
  function pose(phase, gait, air, t, ride, crouch = 0) {
    helmet.visible = !!ride && ride !== 'cycle' && ride !== 'car'; hair.visible = !helmet.visible;
    if (ride) {
      const pedal = ride === 'cycle' ? phase : 0;
      hips.position.y = 0; torso.rotation.set(ride === 'scooter' ? 0.05 : 0.32, 0, 0);
      legL.rotation.set(-1.25 + Math.sin(pedal) * 0.35, 0, 0.12); legR.rotation.set(-1.25 - Math.sin(pedal) * 0.35, 0, -0.12);
      armL.rotation.set(-1.2 + (ride === 'scooter' ? 0.25 : 0), 0, 0.2); armR.rotation.set(-1.2 + (ride === 'scooter' ? 0.25 : 0), 0, -0.2);
      return;
    }
    const sw = Math.sin(phase), amp = 0.25 + 0.45 * gait;
    const moving = gait > 0.02 ? 1 : 0;
    legL.rotation.set(air ? -0.5 : sw * amp * moving, 0, 0); legR.rotation.set(air ? 0.3 : -sw * amp * moving, 0, 0);
    armL.rotation.set(-sw * amp * 0.8 * moving + (air ? -0.6 : 0), 0, 0.06 + (air ? 0.3 : 0)); armR.rotation.set(sw * amp * 0.8 * moving + (air ? -0.6 : 0), 0, -0.06 - (air ? 0.3 : 0));
    hips.position.y = 0.92 + (moving ? Math.abs(Math.cos(phase)) * 0.05 * (0.5 + gait) : Math.sin(t * 1.8) * 0.006) - crouch * 0.32;
    torso.rotation.set(0.04 + gait * 0.12 + crouch * 0.5, -sw * 0.08 * moving, 0);
    if (crouch > 0.01) { legL.rotation.x = -crouch * 0.9; legR.rotation.x = -crouch * 0.9; armL.rotation.x = -crouch * 0.6; armR.rotation.x = -crouch * 0.6; }
  }
  return { root, apply, pose };
}

/**
 * Third-person controller with real movement physics. On foot: camera-relative WASD / arrows (or touch stick),
 * Shift to run, Space to jump (tap for a short hop, hold for full height). Gravity, falling off edges, stepping up
 * stairs and kerbs, landing (hard landings stagger), ceilings, and wall sliding all come from the collision world,
 * which is built from exactly what is drawn. Movement is substepped so nothing tunnels through thin walls.
 * In a vehicle: W/S throttle and brake/reverse, A/D steer, Space handbrake, Shift boost.
 */
export const BODY = { r: 0.32, height: 1.78, step: 0.45, gravity: 22, jump: 6.6, walk: 2.6, run: 6.4, accel: 30, decel: 24, airAccel: 6, terminal: 48, coyote: 0.12, buffer: 0.14, hardLanding: 11 };

export class Player {
  constructor({ scene, camera, spatial, look, dom }) {
    this.scene = scene; this.camera = camera; this.spatial = spatial;
    this.student = makeStudent(look); scene.add(this.student.root);
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.grounded = true; this.lastGround = 0;
    this.jumpAt = -1e9; this.stun = 0; this.crouch = 0; this.shake = 0; this.visY = 0;
    this.facing = 0; this.phase = 0; this.gait = 0; this.time = 0;
    this.yaw = 0; this.pitch = 0.24; this.dist = 6.5; this.distNow = 6.5;
    this.keys = new Set(); this.stick = { x: 0, y: 0 }; this.enabled = false; this.sens = 1; this.invertY = false;
    this.camTarget = new THREE.Vector3(); this.camPos = new THREE.Vector3();
    this.lastLook = -10; this.vehicle = null; this.garage = null; this.crowd = null;
    this._n = []; this._prev = new THREE.Vector3();
    this.#bind(dom);
  }
  get vy() { return this.vel.y; }
  get onGround() { return this.grounded; }
  heightAt(x, z) { return this.spatial.groundAt(x, z, this.pos.y + BODY.step); }
  /** Put the student on the ground at (x, z). y: search from this height down (default: street level). */
  place(x, z, yaw = this.yaw, y) {
    this.beforePlace?.(x, z);
    const g = this.spatial.groundAt(x, z, y ?? this.spatial.heightAt(x, z) + 1.2);
    this.pos.set(x, g, z); this.vel.set(0, 0, 0); this.grounded = true; this.visY = g; this.stun = 0;
    this.yaw = yaw; this.facing = yaw + Math.PI; // the camera sits behind the student
    this.camTarget.set(x, g + 1.55, z); this.#placeCamera(1);
  }
  #bind(dom) {
    const block = e => ['INPUT', 'BUTTON', 'SELECT'].includes(e.target?.tagName);
    addEventListener('keydown', e => {
      if (block(e)) return; this.keys.add(e.code);
      if (e.code === 'Space' && this.enabled) { e.preventDefault(); if (!e.repeat) this.jumpAt = this.time; }
    });
    addEventListener('keyup', e => { this.keys.delete(e.code); if (e.code === 'Space' && this.vel.y > 0 && !this.vehicle) this.vel.y *= 0.5; });
    addEventListener('blur', () => this.keys.clear());
    const look = (dx, dy, touch) => {
      const k = (touch ? 0.006 : 0.0045) * this.sens;
      this.yaw -= dx * k; this.pitch = THREE.MathUtils.clamp(this.pitch + dy * k * (this.invertY ? -1 : 1), -0.5, 1.25);
      this.lastLook = this.time;
    };
    let drag = null;
    dom.addEventListener('pointerdown', e => { if (!this.enabled || e.target !== dom || document.pointerLockElement) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch' }; dom.setPointerCapture(e.pointerId); });
    dom.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id || document.pointerLockElement) return;
      look(e.clientX - drag.x, e.clientY - drag.y, drag.touch); drag.x = e.clientX; drag.y = e.clientY;
    });
    // Pointer lock (fullscreen play): the camera follows the mouse itself, not a held drag.
    document.addEventListener('mousemove', e => {
      if (!this.enabled || document.pointerLockElement !== dom || (!e.movementX && !e.movementY)) return;
      look(e.movementX, e.movementY, false);
    });
    const end = e => { if (drag && e.pointerId === drag.id) drag = null; };
    dom.addEventListener('pointerup', end); dom.addEventListener('pointercancel', end);
    dom.addEventListener('wheel', e => { if (!this.enabled) return; this.dist = THREE.MathUtils.clamp(this.dist * (1 + Math.sign(e.deltaY) * 0.12), 2.2, 22); }, { passive: true });
  }
  bindStick(el) {
    const knob = el.querySelector('i'); let id = null, cx = 0, cy = 0;
    el.addEventListener('pointerdown', e => { id = e.pointerId; const r = el.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; el.setPointerCapture(id); move(e); });
    const move = e => {
      if (e.pointerId !== id) return;
      let dx = e.clientX - cx, dy = e.clientY - cy; const l = Math.hypot(dx, dy), max = 46;
      if (l > max) { dx *= max / l; dy *= max / l; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`; this.stick.x = dx / max; this.stick.y = dy / max;
    };
    const up = e => { if (e.pointerId !== id) return; id = null; knob.style.transform = ''; this.stick.x = this.stick.y = 0; };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  }
  /** Touch "jump" button. */
  jump() { this.jumpAt = this.time; }
  #input() {
    const k = this.keys; let ix = 0, iz = 0;
    if (this.enabled) {
      if (k.has('KeyW') || k.has('ArrowUp')) iz -= 1; if (k.has('KeyS') || k.has('ArrowDown')) iz += 1;
      if (k.has('KeyA') || k.has('ArrowLeft')) ix -= 1; if (k.has('KeyD') || k.has('ArrowRight')) ix += 1;
      ix += this.stick.x; iz += this.stick.y;
    }
    return [ix, iz];
  }
  mount(v) {
    this.vehicle = v; v.ridden = true; this.vel.set(0, 0, 0);
    this.student.root.visible = v.m.kind !== 'car';
    this.dist = v.m.kind === 'car' ? (v.m.bus ? 14 : 8) : 6;
    this.yaw = v.heading + Math.PI; this.lastLook = -10;
  }
  /** Get off on the left (then right) side, wherever there is room; never inside anything. */
  dismount() {
    const v = this.vehicle; if (!v) return;
    const side = v.m.kind === 'car' ? v.m.width / 2 + BODY.r + 0.15 : 0.75;
    let placed = false;
    for (const [s, f] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0]]) {
      const x = v.x + Math.cos(v.heading) * side * s + Math.sin(v.heading) * (v.m.len / 2 + 0.6) * f;
      const z = v.z - Math.sin(v.heading) * side * s + Math.cos(v.heading) * (v.m.len / 2 + 0.6) * f;
      const y = this.spatial.groundAt(x, z, v.y + BODY.step);
      const test = { x, z };
      if (this.spatial.collide(test, BODY.r, y + BODY.step, y + BODY.height, v.id) < 0.01) { this.pos.set(x, y, z); placed = true; break; }
    }
    if (!placed) this.pos.set(v.x, v.y + 1.6, v.z);
    this.garage.park(v); this.vehicle = null; this.scene.add(this.student.root); this.student.root.visible = true;
    this.vel.set(0, 0, 0); this.grounded = false; this.visY = this.pos.y; this.dist = 6.5; this.facing = v.heading; this.yaw = v.heading + Math.PI;
  }
  update(dt) {
    this.time += dt;
    if (this.vehicle) return this.#drive(dt);
    const B = BODY, k = this.keys, S = this.spatial;
    this.stun = Math.max(0, this.stun - dt);
    let [ix, iz] = this.stun > 0 ? [0, 0] : this.#input();
    const il = Math.hypot(ix, iz); if (il > 1) { ix /= il; iz /= il; }
    const run = (k.has('ShiftLeft') || k.has('ShiftRight') || Math.hypot(this.stick.x, this.stick.y) > 0.92) && il > 0.1;
    const speed = run ? B.run : B.walk;
    // Desired velocity, camera-relative.
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const wx = (ix * cy + iz * sy) * speed, wz = (-ix * sy + iz * cy) * speed;
    // Accelerate toward it: strong on the ground (faster to stop than to start), weak in the air.
    let dx = wx - this.vel.x, dz = wz - this.vel.z; const dl = Math.hypot(dx, dz);
    const a = this.grounded ? (Math.hypot(wx, wz) > 0.1 ? B.accel : B.decel) : B.airAccel;
    if (dl > a * dt) { dx *= (a * dt) / dl; dz *= (a * dt) / dl; }
    this.vel.x += dx; this.vel.z += dz;
    // Jump: buffered press + coyote time after leaving a ledge.
    if (this.enabled && this.stun === 0 && this.time - this.jumpAt < B.buffer && (this.grounded || this.time - this.lastGround < B.coyote)) {
      this.vel.y = B.jump; this.grounded = false; this.jumpAt = -1e9; this.lastGround = -1e9;
    }
    // Substeps: never move more than 0.15 m per step (less than the body radius, so walls can't be skipped).
    const travel = Math.hypot(this.vel.x, this.vel.z, this.vel.y) * dt;
    const n = Math.min(16, Math.max(1, Math.ceil(travel / 0.15))), h = dt / n;
    const prevXZ = this._prev;
    for (let i = 0; i < n; i++) {
      prevXZ.copy(this.pos);
      this.pos.x += this.vel.x * h; this.pos.z += this.vel.z * h;
      const N = this._n; N.length = 0;
      S.collide(this.pos, B.r, this.pos.y + (this.grounded ? B.step : 0.05), this.pos.y + B.height, null, N);
      for (let j = 0; j < N.length; j += 2) { const vn = this.vel.x * N[j] + this.vel.z * N[j + 1]; if (vn < 0) { this.vel.x -= vn * N[j]; this.vel.z -= vn * N[j + 1]; } }
      if (S.solidAt(this.pos.x, this.pos.z, this.pos.y + 0.6) >= 0) { this.pos.x = prevXZ.x; this.pos.z = prevXZ.z; }
      // Vertical.
      const y0 = this.pos.y;
      this.vel.y = Math.max(this.vel.y - B.gravity * h, -B.terminal);
      this.pos.y += this.vel.y * h;
      const g = S.groundAt(this.pos.x, this.pos.z, this.grounded ? y0 + B.step : y0 + 0.02);
      if (this.pos.y <= g) {
        if (!this.grounded && -this.vel.y > B.hardLanding) { this.stun = 0.45; this.shake = Math.min(1, -this.vel.y / 25); }
        if (!this.grounded) this.crouch = Math.min(1, Math.max(this.crouch, -this.vel.y / 14));
        this.pos.y = g; this.vel.y = 0; this.grounded = true; this.lastGround = this.time;
      } else if (this.grounded && this.vel.y <= 0 && y0 - g <= B.step + 0.05) {
        this.pos.y = g; this.vel.y = 0; this.lastGround = this.time; // walking down steps
      } else this.grounded = false;
      // Head against a ceiling or the underside of something.
      const c = S.ceilingAt(this.pos.x, this.pos.z, this.pos.y + 0.3, B.r * 0.7);
      if (this.pos.y + B.height > c) { this.pos.y = Math.max(g, c - B.height); if (this.vel.y > 0) this.vel.y = 0; }
    }
    this.crowd?.pushOut(this.pos, 0.3);
    // Safety net: never end up under the world.
    const floor = S.heightAt(this.pos.x, this.pos.z);
    if (this.pos.y < floor - 3) this.place(this.pos.x, this.pos.z, this.yaw);
    // Visual height eases over steps so the body and camera glide instead of popping.
    const jumpY = this.pos.y - this.visY;
    this.visY = Math.abs(jumpY) < 0.6 && this.grounded ? this.visY + jumpY * Math.min(1, dt * 18) : this.pos.y;
    this.crouch = Math.max(0, this.crouch - dt * (this.stun > 0 ? 1.2 : 4));
    this.shake = Math.max(0, this.shake - dt * 3);

    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (hs > 0.2) {
      const want = Math.atan2(this.vel.x, this.vel.z);
      let d = want - this.facing; d = Math.atan2(Math.sin(d), Math.cos(d));
      this.facing += d * Math.min(1, 12 * dt);
    }
    // Camera follow: when moving forward and not looking around by hand, swing back behind the student.
    if (hs > 0.5 && this.time - this.lastLook > 0.8 && -iz > 0.2) this.#follow(this.facing + Math.PI, dt * (1.6 + hs * 0.3) * -iz);
    const stride = THREE.MathUtils.lerp(1.4, 2.3, THREE.MathUtils.clamp((hs - 2.6) / 3.8, 0, 1));
    this.phase += (hs * dt / stride) * Math.PI;
    this.gait += (THREE.MathUtils.clamp(hs / B.run, 0, 1) - this.gait) * Math.min(1, 10 * dt);
    const r = this.student.root;
    r.position.set(this.pos.x, this.visY, this.pos.z); r.rotation.set(0, this.facing, 0);
    this.student.pose(this.phase, hs > 0.15 ? this.gait : 0, !this.grounded, this.time, null, this.crouch);
    this.#placeCamera(dt);
  }
  #follow(yawWant, rate) {
    let d = yawWant - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * Math.min(1, rate);
    this.pitch += (0.22 - this.pitch) * Math.min(1, rate * 0.5);
  }
  #drive(dt) {
    const v = this.vehicle, k = this.keys;
    const [ix, iz] = this.#input();
    const brake = this.enabled && k.has('Space'), boost = k.has('ShiftLeft') || k.has('ShiftRight');
    this.garage.drive(v, dt, this.enabled ? -iz : 0, this.enabled ? ix : 0, brake, boost);
    this.pos.set(v.x, v.y, v.z); this.visY = v.y; this.facing = v.heading;
    const r = this.student.root, m = v.m;
    if (m.kind !== 'car') {
      if (r.parent !== v.tilt) v.tilt.add(r);
      r.position.set(m.seat[0], m.seat[1] + 0.02, m.seat[2]); r.rotation.set(0, 0, 0);
      this.phase += (v.v * dt / 1.9) * Math.PI;
      this.student.pose(this.phase, 0, false, this.time, m.kind === 'cycle' ? 'cycle' : m.scooter ? 'scooter' : 'bike');
    }
    if (this.time - this.lastLook > 1.2) this.#follow(v.heading + Math.PI + (v.v < -0.5 ? Math.PI : 0), dt * (1.5 + Math.abs(v.v) * 0.12));
    if (v.impact > 0.3) this.shake = Math.min(1, this.shake + v.impact * 0.15);
    this.shake = Math.max(0, this.shake - dt * 3);
    this.#placeCamera(dt, m.kind === 'car' ? (m.bus ? 2.6 : 1.3) : 1.35);
  }
  #placeCamera(dt, lift = 1.55) {
    const tgt = new THREE.Vector3(this.pos.x, this.visY + lift - this.crouch * 0.25, this.pos.z);
    this.camTarget.lerp(tgt, Math.min(1, dt * (this.vehicle ? 20 : 14)));
    const fast = this.vehicle ? Math.abs(this.vehicle.v) > 8 : Math.hypot(this.vel.x, this.vel.z) > 4;
    const want = this.dist * (fast ? 1.12 : 1);
    const dir = new THREE.Vector3(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
    // March out from the target; stop short of the first wall, ceiling, floor or the ground.
    let free = want;
    for (let d = 0.4; d <= want; d += 0.2) {
      if (this.spatial.camBlocked(this.camTarget.x + dir.x * d, this.camTarget.y + dir.y * d, this.camTarget.z + dir.z * d)) { free = Math.max(0.5, d - 0.25); break; }
    }
    this.distNow += (free - this.distNow) * Math.min(1, dt * (free < this.distNow ? 25 : 4));
    this.camPos.copy(this.camTarget).addScaledVector(dir, this.distNow);
    if (this.shake > 0) { const s = this.shake * 0.12; this.camPos.x += (Math.random() - 0.5) * s; this.camPos.y += (Math.random() - 0.5) * s; this.camPos.z += (Math.random() - 0.5) * s; }
    this.camera.position.copy(this.camPos);
    const side = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).multiplyScalar(this.vehicle ? 0 : 0.35);
    this.camera.lookAt(this.camTarget.clone().add(side));
    const fovWant = (innerHeight > innerWidth ? 72 : 55) + (fast ? 6 : 0);
    if (Math.abs(this.camera.fov - fovWant) > 0.05) { this.camera.fov += (fovWant - this.camera.fov) * Math.min(1, dt * 4); this.camera.updateProjectionMatrix(); }
  }
}
