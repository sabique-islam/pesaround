import * as THREE from 'three';
import { makeStudent, normalizeLook } from './character.js';
import { barGrips } from './vehicles.js';

export { LOOKS, DEFAULT_LOOK, makeStudent, normalizeLook } from './character.js';

/**
 * Third-person controller with real movement physics. On foot: camera-relative WASD / arrows (or touch stick),
 * Shift to run, Space to jump (tap for a short hop, hold for full height). Gravity, falling off edges, stepping up
 * stairs and kerbs, landing (hard landings stagger), ceilings, and wall sliding all come from the collision world,
 * which is built from exactly what is drawn. Movement is substepped so nothing tunnels through thin walls.
 * In a vehicle: see #controls (throttle, brakes, lean for wheelies and stoppies, handbrake).
 * Creative mode skips walls, staggers and crashes. Double-tap Space flies the student or the vehicle they're on:
 * Space climbs, C / Ctrl descends, Shift is fast. Teleport lands on the ground, or at an absolute height.
 */
export const BODY = { r: 0.32, height: 1.78, step: 0.45, gravity: 22, jump: 6.6, walk: 2.6, run: 6.4, accel: 30, decel: 24, airAccel: 6, terminal: 48, coyote: 0.12, buffer: 0.14, hardLanding: 11 };

export class Player {
  constructor({ scene, camera, spatial, look, dom }) {
    this.scene = scene; this.camera = camera; this.spatial = spatial;
    this.student = makeStudent(normalizeLook(look)); scene.add(this.student.root);
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.grounded = true; this.lastGround = 0;
    this.jumpAt = -1e9; this.stun = 0; this.crouch = 0; this.shake = 0; this.visY = 0;
    this.facing = 0; this.phase = 0; this.gait = 0; this.time = 0;
    this.yaw = 0; this.pitch = 0.24; this.dist = 6.5; this.distNow = 6.5;
    this.keys = new Set(); this.stick = { x: 0, y: 0 }; this.enabled = false; this.sens = 1; this.invertY = false;
    this.pad = { x: 0, y: 0 }; this.trig = { gas: 0, brake: 0 }; // gamepad left stick and triggers (gamepad.js)
    this.view = 'third'; this.waveT = 0; this.seat = null; this.benches = [];
    this.camTarget = new THREE.Vector3(); this.camPos = new THREE.Vector3();
    this._tgt = new THREE.Vector3(); this._dir = new THREE.Vector3(); this._side = new THREE.Vector3(); this._look = new THREE.Vector3();
    this.lastLook = -10; this.vehicle = null; this.wreck = null; this.garage = null; this.crowd = null; this.rag = null;
    this.creative = false; this.flying = false; this.lift = 0; this.hit = 0; this.land = 0; this._flyTap = -1e9;
    this._n = []; this._prev = new THREE.Vector3();
    this.#bind(dom);
  }
  get vy() { return this.vel.y; }
  get onGround() { return this.grounded; }
  heightAt(x, z) { return this.spatial.groundAt(x, z, this.pos.y + BODY.step); }
  /** Put the student on the ground at (x, z). y: search from this height down (default: street level). */
  place(x, z, yaw = this.yaw, y) {
    if (this.flying) { this.flying = false; if (this.vehicle) this.vehicle.fly = false; this.onFly?.(false); }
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
      if (e.code === 'Space' && this.enabled) { e.preventDefault(); if (!e.repeat) this.#noteJump(); }
    });
    addEventListener('keyup', e => { this.keys.delete(e.code); if (e.code === 'Space' && this.vel.y > 0 && !this.vehicle && !this.flying) this.vel.y *= 0.5; });
    addEventListener('blur', () => this.keys.clear());
    const look = (dx, dy, touch) => {
      const k = (touch ? 0.006 : 0.0045) * this.sens;
      this.yaw -= dx * k; this.pitch = THREE.MathUtils.clamp(this.pitch + dy * k * (this.invertY ? -1 : 1), this.#pitchMin(), 1.25);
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
  /** Touch "jump" button. A second tap within a third of a second toggles creative flight. */
  jump() { this.#noteJump(); }
  #noteJump() {
    this.jumpAt = this.time;
    if (!this.creative || !this.enabled) return;
    if (this.time - this._flyTap < 0.32) { this.toggleFly(); this._flyTap = -1e9; this.jumpAt = -1e9; }
    else this._flyTap = this.time;
  }
  /** Creative flight on or off, for the student and the vehicle they're riding. */
  toggleFly() {
    if (!this.creative) return;
    this.flying = !this.flying;
    if (this.vehicle) { this.vehicle.fly = this.flying; this.vehicle.crash = false; this.vehicle.slideT = 0; }
    if (this.flying) { this.grounded = false; if (this.vel.y < 0) this.vel.y = 0; }
    this.onFly?.(this.flying);
  }
  /**
   * Move to (x, z). Without y, stand on the ground there and stop flying.
   * With y, that height is absolute (a look-teleport), and flight stays on if already flying
   * or if the point is well above the ground.
   */
  teleport(x, z, y) {
    if (y == null && !this.vehicle) { this.place(x, z, this.yaw); return; }
    this.beforePlace?.(x, z);
    const ny = y ?? this.spatial.groundAt(x, z, this.spatial.heightAt(x, z) + 1.2);
    if (y == null && this.flying) { this.flying = false; if (this.vehicle) this.vehicle.fly = false; this.onFly?.(false); }
    else if (this.creative && y != null && !this.flying && ny > this.spatial.heightAt(x, z) + 2) this.toggleFly();
    if (this.vehicle) {
      const v = this.vehicle;
      v.x = x; v.z = z; v.y = ny; v.vx = v.vz = v.vy = v.w = 0; v.impact = 0; v.fly = !!this.flying;
      v.sync();
      this.pos.set(x, ny, z); this.visY = ny; this.vel.set(0, 0, 0); this.grounded = !this.flying; this.stun = 0;
      this.#placeCamera(1);
      return;
    }
    this.pos.set(x, ny, z); this.vel.set(0, 0, 0); this.visY = ny; this.grounded = !this.flying; this.stun = 0;
    this.camTarget.set(x, ny + 1.55, z);
    this.#placeCamera(1);
  }
  #pitchMin() { return this.view === 'first' ? -1.25 : -0.5; }
  /** Right stick: radians per second at full tilt. */
  padLook(x, y, dt) {
    this.yaw -= x * dt * 2.8 * this.sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch + y * dt * 1.9 * this.sens * (this.invertY ? -1 : 1), this.#pitchMin(), 1.25);
    this.lastLook = this.time;
  }
  /** C / R3: first person (eye height on foot, driver's seat or bars when riding) or third person. */
  toggleView() {
    this.view = this.view === 'first' ? 'third' : 'first';
    if (this.view === 'third') this.pitch = Math.max(this.pitch, -0.5);
    else if (!this.vehicle) { this.yaw = this.facing + Math.PI; this.pitch = 0.05; }
    return this.view;
  }
  /** Q on foot: wave. Returns false if busy (riding, flying, falling). */
  wave() {
    if (this.vehicle || this.flying || this.rag?.active || !this.grounded) return false;
    this.waveT = 1.6; return true;
  }
  /** The free seat nearest the player on a bench within reach, or null. */
  benchNear(occupied) {
    if (this.vehicle || this.flying || this.seat) return null;
    let best = null, bd = 1.7 * 1.7;
    for (const [x, y, z, rot] of this.benches) {
      if (Math.abs(x - this.pos.x) > 3 || Math.abs(z - this.pos.z) > 3 || Math.abs(y - this.pos.y) > 1.2) continue;
      const c = Math.cos(rot), sn = Math.sin(rot);
      for (const u of [-0.5, 0, 0.5]) {
        const sx = x + u * c + 0.04 * sn, sz = z - u * sn + 0.04 * c;
        const d = (sx - this.pos.x) ** 2 + (sz - this.pos.z) ** 2;
        if (d < bd && !occupied?.(sx, sz)) { bd = d; best = { x: sx, y, z: sz, yaw: rot }; }
      }
    }
    return best;
  }
  sit(seat) {
    if (!seat) return false;
    this.seat = seat; this.vel.set(0, 0, 0); this.facing = seat.yaw;
    this.pos.set(seat.x, seat.y, seat.z); this.visY = seat.y; this.grounded = true;
    return true;
  }
  standUp() {
    const s = this.seat; if (!s) return;
    this.seat = null;
    this.place(s.x + Math.sin(s.yaw) * 0.55, s.z + Math.cos(s.yaw) * 0.55, this.yaw, s.y + 1);
    this.facing = s.yaw;
  }
  #input() {
    const k = this.keys; let ix = 0, iz = 0;
    if (this.enabled) {
      if (k.has('KeyW') || k.has('ArrowUp')) iz -= 1; if (k.has('KeyS') || k.has('ArrowDown')) iz += 1;
      if (k.has('KeyA') || k.has('ArrowLeft')) ix -= 1; if (k.has('KeyD') || k.has('ArrowRight')) ix += 1;
      ix += this.stick.x + this.pad.x; iz += this.stick.y + this.pad.y;
    }
    return [ix, iz];
  }
  mount(v) {
    if (this.rag?.active && this.rag.owner === 'player') return;
    this.vehicle = v; v.ridden = true; v.down = false; v.crash = false;
    if (this.flying) {
      v.fly = true; v.heading = this.facing;
      v.x = this.pos.x; v.y = this.pos.y; v.z = this.pos.z;
      v.vx = this.vel.x; v.vz = this.vel.z; v.vy = this.vel.y;
    }
    this.vel.set(0, 0, 0);
    this.student.root.visible = v.m.kind !== 'car';
    this.dist = v.m.kind === 'car' ? (v.m.bus ? 14 : 8) : 6;
    this.yaw = v.heading + Math.PI; this.lastLook = -10;
  }
  /** Get off on the left (then right) side, wherever there is room; never inside anything. */
  dismount() {
    const v = this.vehicle; if (!v) return;
    // Leave a flown vehicle where it is. The student stays in the air beside it.
    if (v.fly || this.flying) {
      v.fly = false; v.noclip = false; v.crash = false; v.vx = v.vz = v.vy = v.w = 0;
      this.garage.park(v);
      const side = 1.1;
      this.pos.set(v.x + Math.cos(v.heading) * side, v.y, v.z - Math.sin(v.heading) * side);
      this.vehicle = null; this.scene.add(this.student.root); this.student.root.visible = true;
      this.vel.set(0, 0, 0); this.grounded = false; this.visY = this.pos.y; this.dist = 6.5;
      this.facing = v.heading; this.yaw = v.heading + Math.PI;
      return;
    }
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
    this.hit = 0; this.land = 0;
    this.#coast(dt);
    if (this.rag?.active && this.rag.owner === 'player') {
      this.rag.update(dt);
      const f = this.rag.foot;
      if (f) { this.pos.set(f.x, f.y, f.z); this.visY = f.y; }
      this.#placeCamera(dt);
      return;
    }
    this.waveT = Math.max(0, this.waveT - dt);
    if (this.vehicle) return this.#drive(dt);
    if (this.seat) return this.#sitting(dt);
    if (this.creative && this.flying) return this.#fly(dt);
    const B = BODY, k = this.keys, S = this.spatial;
    if (this.creative) this.stun = 0;
    this.stun = Math.max(0, this.stun - dt);
    let [ix, iz] = this.stun > 0 ? [0, 0] : this.#input();
    const il = Math.hypot(ix, iz); if (il > 1) { ix /= il; iz /= il; }
    const run = (k.has('ShiftLeft') || k.has('ShiftRight') || Math.hypot(this.stick.x, this.stick.y) > 0.92) && il > 0.1;
    const speed = this.creative ? (run ? 13 : 5.2) : (run ? B.run : B.walk);
    // Desired velocity, camera-relative.
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const wx = (ix * cy + iz * sy) * speed, wz = (-ix * sy + iz * cy) * speed;
    // Accelerate toward it: strong on the ground (faster to stop than to start), weak in the air.
    let dx = wx - this.vel.x, dz = wz - this.vel.z; const dl = Math.hypot(dx, dz);
    const a = this.creative ? (this.grounded ? 60 : 24) : (this.grounded ? (Math.hypot(wx, wz) > 0.1 ? B.accel : B.decel) : B.airAccel);
    if (dl > a * dt) { dx *= (a * dt) / dl; dz *= (a * dt) / dl; }
    this.vel.x += dx; this.vel.z += dz;
    if (this.grounded) {
      const sl = S.slopeAt(this.pos.x, this.pos.z, this.pos.y);
      if (sl) { this.vel.x += -sl[0] * 9.81 * dt; this.vel.z += -sl[1] * 9.81 * dt; }
    }
    // Jump: buffered press + coyote time after leaving a ledge.
    if (this.enabled && this.stun === 0 && this.time - this.jumpAt < B.buffer && (this.grounded || this.time - this.lastGround < B.coyote)) {
      this.vel.y = this.creative ? 10.5 : B.jump; this.grounded = false; this.jumpAt = -1e9; this.lastGround = -1e9;
    }
    // Substeps: never move more than 0.15 m per step (less than the body radius, so walls can't be skipped).
    const travel = Math.hypot(this.vel.x, this.vel.z, this.vel.y) * dt;
    const n = Math.min(16, Math.max(1, Math.ceil(travel / 0.15))), h = dt / n;
    const prevXZ = this._prev;
    for (let i = 0; i < n; i++) {
      prevXZ.copy(this.pos);
      this.pos.x += this.vel.x * h; this.pos.z += this.vel.z * h;
      // Creative walks through walls. The floor check below still holds the student up.
      if (!this.creative) {
        const N = this._n; N.length = 0;
        S.collide(this.pos, B.r, this.pos.y + (this.grounded ? B.step : 0.05), this.pos.y + B.height, null, N);
        for (let j = 0; j < N.length; j += 2) {
          const vn = this.vel.x * N[j] + this.vel.z * N[j + 1];
          if (vn < 0) { this.vel.x -= vn * N[j]; this.vel.z -= vn * N[j + 1]; if (-vn > 1.2) this.hit = Math.max(this.hit, -vn); }
        }
        if (S.solidAt(this.pos.x, this.pos.z, this.pos.y + 0.6) >= 0) { this.pos.x = prevXZ.x; this.pos.z = prevXZ.z; }
      }
      // Vertical.
      const y0 = this.pos.y;
      this.vel.y = Math.max(this.vel.y - B.gravity * h, -B.terminal);
      this.pos.y += this.vel.y * h;
      const g = S.groundAt(this.pos.x, this.pos.z, this.grounded ? y0 + B.step : y0 + 0.02);
      if (this.pos.y <= g) {
        const drop = -this.vel.y;
        if (!this.grounded && drop > 2.4) this.land = Math.max(this.land, drop);
        if (!this.grounded && drop > B.hardLanding && !this.creative) { this.stun = 0.45; this.shake = Math.min(1, drop / 25); }
        if (!this.grounded) this.crouch = Math.min(1, Math.max(this.crouch, drop / 14));
        this.pos.y = g; this.vel.y = 0; this.grounded = true; this.lastGround = this.time;
      } else if (this.grounded && this.vel.y <= 0 && y0 - g <= B.step + 0.05) {
        this.pos.y = g; this.vel.y = 0; this.lastGround = this.time; // walking down steps
      } else this.grounded = false;
      // Head against a ceiling or the underside of something.
      if (!this.creative) {
        const c = S.ceilingAt(this.pos.x, this.pos.z, this.pos.y + 0.3, B.r * 0.7);
        if (this.pos.y + B.height > c) { this.pos.y = Math.max(g, c - B.height); if (this.vel.y > 0) this.vel.y = 0; }
      }
    }
    if (!this.creative) this.crowd?.pushOut(this.pos, 0.3);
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
    this.student.pose(this.phase, hs > 0.15 ? this.gait : 0, !this.grounded, this.time, null, this.crouch, this.#waveAmt());
    this.#placeCamera(dt);
  }
  #waveAmt() { return this.waveT > 0 ? Math.min(1, this.waveT * 3, (1.6 - this.waveT) * 5) : 0; }
  #sitting(dt) {
    const [ix, iz] = this.#input();
    if (Math.hypot(ix, iz) > 0.3 || this.keys.has('Space')) { this.standUp(); return; }
    const s = this.seat, r = this.student.root;
    this.pos.set(s.x, s.y, s.z); this.visY = s.y; this.facing = s.yaw;
    r.position.set(s.x, s.y, s.z); r.rotation.set(0, s.yaw, 0);
    this.student.pose(0, 0, false, this.time, 'sit', 0, this.#waveAmt());
    this.#placeCamera(dt, 1.15);
  }
  #follow(yawWant, rate) {
    let d = yawWant - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * Math.min(1, rate);
    this.pitch += ((this.view === 'first' ? 0.04 : 0.22) - this.pitch) * Math.min(1, rate * 0.5);
  }
  /** Creative flight. No gravity and no collision: Space climbs, C / Ctrl descends, Shift is fast. */
  #fly(dt) {
    const k = this.keys;
    let [ix, iz] = this.enabled ? this.#input() : [0, 0];
    const il = Math.hypot(ix, iz); if (il > 1) { ix /= il; iz /= il; }
    const fast = this.enabled && (k.has('ShiftLeft') || k.has('ShiftRight') || Math.hypot(this.stick.x, this.stick.y) > 0.92);
    const speed = fast ? 42 : 12;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    let up = 0;
    if (this.enabled) {
      if (k.has('Space')) up += 1;
      if (k.has('KeyC') || k.has('KeyQ') || k.has('ControlLeft') || k.has('ControlRight')) up -= 1;
      if (this.time - this.jumpAt < 0.18) up = Math.max(up, 0.85);
      up += this.lift;
    }
    const blend = Math.min(1, dt * 4.5);
    this.vel.x += ((ix * cy + iz * sy) * speed - this.vel.x) * blend;
    this.vel.z += ((-ix * sy + iz * cy) * speed - this.vel.z) * blend;
    this.vel.y += (THREE.MathUtils.clamp(up, -1, 1) * (fast ? 28 : 10) - this.vel.y) * blend;
    this.pos.addScaledVector(this.vel, dt);
    this.pos.y = THREE.MathUtils.clamp(this.pos.y, -30, 900);
    this.grounded = false; this.visY = this.pos.y; this.stun = 0;
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (hs > 0.4) {
      const want = Math.atan2(this.vel.x, this.vel.z);
      let d = want - this.facing; d = Math.atan2(Math.sin(d), Math.cos(d));
      this.facing += d * Math.min(1, 10 * dt);
    }
    if (hs > 0.5 && this.time - this.lastLook > 0.8 && -iz > 0.2) this.#follow(this.facing + Math.PI, dt * (1.4 + hs * 0.08) * -iz);
    this.phase += dt * 2.2; this.gait = 0;
    const r = this.student.root;
    r.position.set(this.pos.x, this.pos.y, this.pos.z); r.rotation.set(0, this.facing, 0);
    this.student.pose(this.phase, 0, true, this.time, null, 0);
    this.#placeCamera(dt);
  }
  #drive(dt) {
    const v = this.vehicle, k = this.keys;
    v.noclip = !!this.creative;
    if (this.creative) { v.crash = false; v.slideT = 0; }
    const [ix, iz] = this.#input();
    const boost = k.has('ShiftLeft') || k.has('ShiftRight');
    if (v.fly || (this.creative && this.flying)) {
      v.fly = true;
      let up = 0;
      if (this.enabled) {
        if (k.has('Space') || this.time - this.jumpAt < 0.18) up += 1;
        if (k.has('KeyC') || k.has('KeyQ') || k.has('ControlLeft') || k.has('ControlRight')) up -= 1;
        up += this.lift;
      }
      this.garage.fly(v, dt, this.enabled ? -iz : 0, this.enabled ? ix : 0, up, boost);
    } else this.garage.drive(v, dt, this.#controls(v, dt, boost));
    if (v.crash && v.two && !this.creative) { this.#bail(); return; }
    this.pos.set(v.x, v.y, v.z); this.visY = v.y; this.facing = v.heading;
    const r = this.student.root, m = v.m;
    if (m.kind !== 'car') {
      if (r.parent !== v.tilt) v.tilt.add(r);
      r.position.set(m.seat[0], m.seat[1] + 0.02, m.seat[2]); r.rotation.set(0, 0, 0);
      this.phase += (v.v * dt / 1.9) * Math.PI;
      const posture = m.posture || (m.kind === 'cycle' ? 'cycle' : m.scooter ? 'scooter' : 'bike');
      this.student.pose(this.phase, 0, false, this.time, posture);
      // The rider's weight: tucked over the tank when leaning forward, sitting back for a wheelie, and hanging a
      // little into the corner.
      const b = v.wt || 0;
      r.position.set(m.seat[0], m.seat[1] + 0.02 - Math.abs(b) * 0.04, m.seat[2] + b * 0.1);
      r.rotation.set(b * 0.3, 0, -THREE.MathUtils.clamp(v.lean, -1, 1) * 0.12);
      this.#grip(v);
    }
    if (this.time - this.lastLook > 1.2) this.#follow(v.heading + Math.PI + (v.v < -0.5 ? Math.PI : 0), dt * (1.5 + Math.abs(v.v) * 0.12));
    if (v.impact > 0.3) this.shake = Math.min(1, this.shake + v.impact * 0.15);
    this.shake = Math.max(0, this.shake - dt * 3);
    this.#placeCamera(dt, m.kind === 'car' ? (m.bus ? 2.6 : 1.3) : 1.35);
  }
  /** Palms on the handlebar grips. The bars live on the steered front, so the hands follow a turn,
   *  and both the rider and the bars are under the pitched frame, so a wheelie or stoppie keeps the grip. */
  #grip(v) {
    const m = v.m, grips = barGrips(v.key);
    const th = v.steer, c = Math.cos(th), s = Math.sin(th), comp = v.comp || 0;
    const targets = grips.map(([px, py, pz]) => {
      const lz = pz - m.wb / 2;
      const x = px * c + lz * s, z = -px * s + lz * c;
      return new THREE.Vector3(x, py + comp, z + m.wb / 2);
    });
    v.tilt.updateMatrixWorld(true);
    for (const t of targets) t.applyMatrix4(v.tilt.matrixWorld);
    this.student.hold(targets[0], targets[1]);
  }
  /**
   * Riding and driving controls (GTA San Andreas layout), keyboard and gamepad together.
   *  Two-wheelers: W throttle, S front brake (pushes back when stopped), Space rear brake, A/D lean and steer,
   *    Up / Numpad 8 weight forward (with the front brake: stoppie), Down / Numpad 2 weight back (with throttle:
   *    wheelie). Pad: RT throttle, LT front brake, A rear brake, left stick steers and shifts your weight.
   *  Cars: W accelerate, S brake then reverse, Space handbrake, A/D steer (arrows work too). Pad: RT, LT, A, stick.
   *  Shift: nitro on the superbikes and race cars.
   * Keyboard steering ramps in over a fifth of a second and centres faster, like a hand on the bars or wheel.
   */
  #controls(v, dt, boost) {
    const on = this.enabled, k = c => on && this.keys.has(c), two = v.two;
    let thr = (k('KeyW') ? 1 : 0) + (on ? this.trig.gas : 0), brk = (k('KeyS') ? 1 : 0) + (on ? this.trig.brake : 0);
    let lean = 0;
    if (two) {
      lean = (k('ArrowUp') || k('Numpad8') ? 1 : 0) - (k('ArrowDown') || k('Numpad2') ? 1 : 0) - (on ? this.pad.y : 0);
    } else {
      if (k('ArrowUp')) thr += 1; if (k('ArrowDown')) brk += 1;
      if (on) { thr += Math.max(0, -this.pad.y); brk += Math.max(0, this.pad.y); }
    }
    const keyS = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0);
    const ks = this._ks ?? 0, rate = keyS === 0 || Math.sign(keyS) !== Math.sign(ks) ? 7 : 5;
    this._ks = ks + THREE.MathUtils.clamp(keyS - ks, -rate * dt, rate * dt);
    const steer = THREE.MathUtils.clamp(this._ks + (on ? this.pad.x + this.stick.x : 0), -1, 1);
    const c01 = x => THREE.MathUtils.clamp(x, 0, 1);
    return { thr: c01(thr), brk: c01(brk), rear: k('Space') ? 1 : 0, steer, lean: THREE.MathUtils.clamp(lean, -1, 1), boost };
  }
  #placeCamera(dt, lift = 1.55) {
    const fp = this.view === 'first' && !(this.rag?.active && this.rag.owner === 'player');
    this.student.root.visible = !fp && !(this.vehicle && this.vehicle.m.kind === 'car');
    if (fp) return this.#placeEye(dt);
    const tgt = this._tgt.set(this.pos.x, this.visY + lift - this.crouch * 0.25, this.pos.z);
    this.camTarget.lerp(tgt, Math.min(1, dt * (this.vehicle ? 20 : 14)));
    const fast = this.vehicle ? Math.abs(this.vehicle.v) > 8 : Math.hypot(this.vel.x, this.vel.z) > 4;
    const want = this.dist * (fast ? 1.12 : 1);
    const dir = this._dir.set(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
    // March out from the target; stop short of the first wall, ceiling, floor or the ground.
    // Creative keeps the full distance so the camera can follow you through a building.
    let free = want;
    if (!this.creative) for (let d = 0.4; d <= want; d += 0.2) {
      if (this.spatial.camBlocked(this.camTarget.x + dir.x * d, this.camTarget.y + dir.y * d, this.camTarget.z + dir.z * d)) { free = Math.max(0.5, d - 0.25); break; }
    }
    this.distNow += (free - this.distNow) * Math.min(1, dt * (free < this.distNow ? 25 : 4));
    this.camPos.copy(this.camTarget).addScaledVector(dir, this.distNow);
    if (this.shake > 0) { const s = this.shake * 0.12; this.camPos.x += (Math.random() - 0.5) * s; this.camPos.y += (Math.random() - 0.5) * s; this.camPos.z += (Math.random() - 0.5) * s; }
    this.camera.position.copy(this.camPos);
    const side = this._side.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).multiplyScalar(this.vehicle ? 0 : 0.35);
    this.camera.lookAt(this._look.copy(this.camTarget).add(side));
    const fovWant = (innerHeight > innerWidth ? 72 : 55) + (fast ? 6 : 0);
    if (Math.abs(this.camera.fov - fovWant) > 0.05) { this.camera.fov += (fovWant - this.camera.fov) * Math.min(1, dt * 4); this.camera.updateProjectionMatrix(); }
  }
  /** First person: the camera is the student's eyes, or the driver's seat; it looks the way the mouse points. */
  #placeEye(dt) {
    const v = this.vehicle, cam = this.camera;
    const look = this._look.set(-Math.sin(this.yaw) * Math.cos(this.pitch), -Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
    if (v) {
      // The bus: the driver's seat behind the big windscreen. Cars: a hood camera just ahead of the windscreen,
      // with the bonnet in view (the cars have no modelled cabin yet). Two wheels: the rider's eyes over the bars.
      const h = v.heading, c = Math.cos(h), sn = Math.sin(h), m = v.m, [sx, sy, sz] = m.seat ?? [0, 0.6, 0];
      let lx = sx, up = sy + 0.82, lz = sz + 0.12;
      if (m.bus) { up = sy + 0.7; lz = sz; }
      else if (m.kind === 'car') { lx = 0; up = (m.hcg ?? 0.55) + 0.62; lz = m.len / 2 - 0.55; }
      this.camPos.set(v.x + lx * c + lz * sn, v.y + up, v.z - lx * sn + lz * c);
    } else {
      const bob = Math.hypot(this.vel.x, this.vel.z) > 0.3 && this.grounded ? Math.abs(Math.sin(this.phase)) * 0.035 * (0.6 + this.gait) : 0;
      const eye = this.seat ? 1.15 : 1.62 - this.crouch * 0.45;
      this.camPos.set(this.pos.x, this.visY + eye + bob, this.pos.z).addScaledVector(this._dir.copy(look).setY(0).normalize(), 0.12);
    }
    this.camTarget.copy(this.camPos);
    if (this.shake > 0) { const s = this.shake * 0.06; this.camPos.x += (Math.random() - 0.5) * s; this.camPos.y += (Math.random() - 0.5) * s; }
    cam.position.copy(this.camPos);
    cam.lookAt(this._tgt.copy(this.camPos).add(look));
    const fast = v ? Math.abs(v.v) > 8 : Math.hypot(this.vel.x, this.vel.z) > 4;
    const fovWant = (innerHeight > innerWidth ? 80 : 70) + (fast ? 5 : 0);
    if (Math.abs(cam.fov - fovWant) > 0.05) { cam.fov += (fovWant - cam.fov) * Math.min(1, dt * 4); cam.updateProjectionMatrix(); }
  }
  /** A fallen bike keeps sliding, then stands back up and becomes solid again. */
  #coast(dt) {
    const w = this.wreck; if (!w) return;
    w.downT = (w.downT || 0) + dt;
    this.garage.drive(w, dt, { rear: 1 });
    w.roll += ((Math.sign(w.roll || 1) * 1.15) - w.roll) * Math.min(1, dt * 4);
    if (Math.hypot(w.vx, w.vz) < 0.6 && w.downT > 0.7) w.recover = true;
    if (w.recover) w.roll *= Math.max(0, 1 - dt * 2.2);
    if ((w.recover && Math.abs(w.roll) < 0.08) || w.downT > 3.5) {
      w.down = false; w.recover = false; w.roll = 0; w.lean = 0;
      this.garage.park(w); this.wreck = null;
    }
  }
  /** Leave the bike with its speed and let the body take the fall. */
  #bail() {
    const v = this.vehicle; if (!v || !this.rag) { this.dismount(); return; }
    const vx = v.vx, vz = v.vz;
    v.ridden = false; v.crash = false; v.down = true; v.downT = 0; v.recover = false;
    v.roll = v.lean || 0.4; v.wh = v.whV = 0;
    this.onBail?.(v.crashWhy ?? 'Crashed'); v.crashWhy = null;
    this.wreck = v; this.vehicle = null;
    if (this.student.root.parent) this.student.root.parent.remove(this.student.root);
    this.scene.add(this.student.root); this.student.root.visible = true;
    this.pos.set(v.x, v.y, v.z); this.vel.set(vx, 2.4, vz);
    this.rag.start({
      owner: 'player', student: this.student,
      x: v.x, y: v.y, z: v.z, yaw: v.heading, vx, vy: 2.4, vz,
      onDone: (x, y, z, yaw) => { this.place(x, z, yaw + Math.PI, y + 2); this.facing = yaw; this.stun = 0.5; },
    });
  }
}
