import * as THREE from 'three';
import { gaitFor, makeStudent, normalizeLook, strideFor } from './character.js';
import { barGrips } from './vehicles.js';
import { mouseCaptured, captureDelta } from './capture.js';

export { LOOKS, DEFAULT_LOOK, makeStudent, normalizeLook } from './character.js';

/**
 * Third-person controller with real movement physics. On foot: camera-relative WASD / arrows (or touch stick),
 * Shift to run, Space to jump (tap for a short hop, hold for full height). Gravity, falling off edges, stepping up
 * stairs and kerbs, landing (hard landings stagger), ceilings, and wall sliding all come from the collision world,
 * which is built from exactly what is drawn. Movement is substepped so nothing tunnels through thin walls.
 * In a vehicle: see #controls (throttle, brakes, lean for wheelies and stoppies, handbrake).
 * Creative mode skips walls, staggers and crashes. Double-tap Space flies the student or the vehicle they're on:
 * Space climbs, C / Ctrl descends, Shift is fast. Teleport lands on the ground, or at an absolute height.
 *
 * On-foot feel (phase 2): Shift sprints on a stamina bar (exhaustion locks sprint until it refills past 25);
 * Ctrl held or X toggled crouch-sneaks (Ctrl still descends while flying); hold right mouse or R for the
 * over-shoulder aim camera (Z swaps shoulder, facing locks to the camera, strafe/backpedal animate properly);
 * Space into a low obstacle vaults it, into a chest-high ledge mantles up; deep water (player.waterY, set by
 * gameplay) is waded then swum. Gameplay hooks: player.mods {speed, gravity, staminaInf, bigHead},
 * player.statMul {sprint, drain}, player.lookTarget {x, z, y?, t} (t = expiry in player.time seconds),
 * player.held ('cup'|'plate'|'phone'|null), player.act(kind, seconds), player.waterY (surface height or null).
 */
// Exponential damping factor: the same time constant at 30, 60 or 120 Hz. The old
// alpha = dt * k lerp changed its steady-state lag with frame rate (camera sat ~1 m
// further back at 120 Hz than at 30), so every fps wobble pumped the camera at speed.
const dampK = (rate, dt) => 1 - Math.exp(-rate * dt);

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
    this.touch = { x: 0, y: 0, gas: 0, brake: 0, aim: false, sprint: false }; this.touchSens = 1; // tablet controls (touch.js)
    this.view = 'third'; this.waveT = 0; this.seat = null; this.benches = [];
    this.camTarget = new THREE.Vector3(); this.camPos = new THREE.Vector3();
    this._tgt = new THREE.Vector3(); this._dir = new THREE.Vector3(); this._side = new THREE.Vector3(); this._look = new THREE.Vector3(); this._eye = new THREE.Vector3();
    this.lastLook = -10; this.vehicle = null; this.wreck = null; this.garage = null; this.crowd = null; this.rag = null;
    this.creative = false; this.flying = false; this.lift = 0; this.hit = 0; this.land = 0; this._flyTap = -1e9;
    this._n = []; this._prev = new THREE.Vector3();
    // Phase-2 feel state + gameplay hooks (see header). mods/statMul are mutated by gameplay (food, cheats).
    this.stamina = 100; this.exhausted = false; this.sprinting = false; this._stamDelay = 0;
    this.mods = { speed: 1, gravity: 1, staminaInf: false, bigHead: 1 };
    this.statMul = { sprint: 1, drain: 1 };
    this.sneak = 0; this.sneakToggle = false; this.crouching = false;
    this.aiming = false; this.aimAmt = 0; this.shoulder = 1; this.rmb = false;
    this.waterY = null; this.wading = false; this.swimming = false; this.waterDepth = 0;
    this.vaulting = false; this._vault = null;
    this.held = null; this._heldAmt = 0; this._act = null; // {kind, t, dur}
    this.lookTarget = null; this._headYaw = 0; this._headPitch = 0;
    this._leanRoll = 0; this._leanPitch = 0; this._prevVel = new THREE.Vector3(); this._turnRate = 0;
    this._trans = null; // vehicle enter/exit visual blend {t, dur, dir, v, from:Vector3}
    this.#bind(dom);
  }
  get vy() { return this.vel.y; }
  get onGround() { return this.grounded; }
  heightAt(x, z) { return this.spatial.groundAt(x, z, this.pos.y + BODY.step); }
  /** Put the student on the ground at (x, z). y: search from this height down (default: street level). */
  #cancelMotion() {
    // Seat too: place()/teleport() (map click, save load, new game) used to leave
    // it set, and #sitting then snapped the student straight back to the bench.
    this.seat = null;
    this._vault = null; this.vaulting = false; this.swimming = false; this.wading = false;
    if (this._trans?.v) this._trans.v.doorT = 0;
    this._trans = null; this.sprinting = false;
  }
  place(x, z, yaw = this.yaw, y) {
    this.#cancelMotion();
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
      if (block(e)) return;
      // A letter continuing a typed cheat code is not movement/aim/crouch input.
      if (/^Key[A-Z]$/.test(e.code) && this.cheatGate?.(e.code[3])) return;
      this.keys.add(e.code);
      if (e.code === 'Space' && this.enabled) { e.preventDefault(); if (!e.repeat) this.#noteJump(); }
      if (!e.repeat && this.enabled && !this.vehicle && !this.flying && !this.seat) {
        if (e.code === 'KeyX') this.sneakToggle = !this.sneakToggle; // crouch toggle (Ctrl is hold-to-crouch)
        if (e.code === 'KeyZ') this.shoulder = -this.shoulder; // swap aim shoulder
      }
    });
    addEventListener('keyup', e => { this.keys.delete(e.code); if (e.code === 'Space' && this.enabled && this.vel.y > 0 && !this.vehicle && !this.flying && !this.swimming && !this.vaulting) this.vel.y *= 0.5; });
    addEventListener('blur', () => { this.keys.clear(); this.rmb = false; });
    const look = (dx, dy, touch) => {
      const k = (touch ? 0.006 * this.touchSens : 0.0045) * this.sens * (this.aiming ? 0.62 : 1);
      this.yaw -= dx * k; this.pitch = THREE.MathUtils.clamp(this.pitch + dy * k * (this.invertY ? -1 : 1), this.#pitchMin(), 1.25);
      this.lastLook = this.time;
    };
    let drag = null;
    const touches = new Map(); let pinchD = 0;
    dom.addEventListener('contextmenu', e => e.preventDefault()); // right mouse is aim, never a menu
    const onCanvasOrOverlay = e => e.target === dom
      || (e.pointerType === 'mouse' && e.target?.closest?.('.tc') && !e.target.closest('button'));
    const pointerDown = e => {
      if (e.button === 2) { if (this.enabled && onCanvasOrOverlay(e)) this.rmb = true; return; }
      if (!this.enabled || !onCanvasOrOverlay(e) || document.pointerLockElement) return;
      if (e.pointerId === this.touchStickId) return; // reclaim finger driving the stick (touch.js), not look
      if (e.pointerType === 'touch') {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        try { dom.setPointerCapture(e.pointerId); } catch { /* synthetic pointers */ }
        if (touches.size === 2) { const [a, b] = [...touches.values()]; pinchD = Math.hypot(a.x - b.x, a.y - b.y); drag = null; return; }
        if (touches.size > 2) return;
      }
      if (drag) return; // a second mouse/pen pointer does not steal the look drag
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch' };
      try { dom.setPointerCapture(e.pointerId); } catch { /* synthetic pointers */ }
    };
    dom.addEventListener('pointerdown', pointerDown);
    // A mouse press that lands on the (about to hide) touch overlay still
    // starts mouse-look / aim instead of being swallowed by the overlay.
    document.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.target !== dom) pointerDown(e); });
    addEventListener('pointerup', e => { if (e.button === 2) this.rmb = false; });
    addEventListener('pointercancel', () => { this.rmb = false; });
    const pointerMove = e => {
      // A panel opening mid-drag disables the player, but the drag lived on:
      // the camera kept rotating/zooming behind the phone. Park the input,
      // syncing positions so closing the panel does not jump the camera.
      if (!this.enabled) {
        if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
          touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (touches.size >= 2) { const [a, b] = [...touches.values()]; pinchD = Math.hypot(a.x - b.x, a.y - b.y); }
        }
        if (drag && e.pointerId === drag.id) { drag.x = e.clientX; drag.y = e.clientY; }
        return;
      }
      if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (touches.size >= 2) { // pinch to zoom, GTA-mobile style
          const [a, b] = [...touches.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
          if (pinchD > 0 && d > 0) this.dist = THREE.MathUtils.clamp(this.dist * (pinchD / d), 2.2, 22);
          pinchD = d; this.lastLook = this.time; return;
        }
      }
      if (!drag || e.pointerId !== drag.id || document.pointerLockElement) return;
      if (mouseCaptured() && !drag.touch) { drag.x = e.clientX; drag.y = e.clientY; return; } // free look below owns the mouse; drag would double it
      look(e.clientX - drag.x, e.clientY - drag.y, drag.touch); drag.x = e.clientX; drag.y = e.clientY;
    };
    dom.addEventListener('pointermove', pointerMove);
    addEventListener('pointermove', pointerMove); // idempotent second call: drag already synced
    // Pointer lock (fullscreen play): the camera follows the mouse itself, not a held drag.
    // No lock on iPadOS Safari: fallback capture (capture.js) feeds the same
    // free look from relative deltas while the cursor is hidden.
    document.addEventListener('mousemove', e => {
      if (!this.enabled) return;
      if (document.pointerLockElement === dom) {
        if (e.movementX || e.movementY) look(e.movementX, e.movementY, false);
        return;
      }
      const d = captureDelta(e);
      if (d && (d[0] || d[1])) look(d[0], d[1], false);
    });
    const end = e => {
      if (!touches.has(e.pointerId) && drag?.id !== e.pointerId) return; // dom + window both fire
      touches.delete(e.pointerId);
      if (drag && e.pointerId === drag.id) drag = null;
      if (touches.size === 1) {
        // Pinch released one finger: the finger still down resumes look-drag from where it
        // is. It used to stay dead (drag was nulled when the pinch started), so zooming
        // then dragging did nothing until the thumb lifted and touched again.
        pinchD = 0;
        const [[id, p]] = [...touches.entries()];
        drag = { id, x: p.x, y: p.y, touch: true };
      } else if (touches.size === 2) {
        const [a, b] = [...touches.values()]; pinchD = Math.hypot(a.x - b.x, a.y - b.y); // no zoom jump
      } else pinchD = 0;
    };
    dom.addEventListener('pointerup', end); dom.addEventListener('pointercancel', end);
    addEventListener('pointerup', end); addEventListener('pointercancel', end);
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
    // Space is the swing/shot key in cricket, hoops and badminton; it
    // must not also jump (or double-tap into creative flight mid-match).
    if (this.jumpGate?.()) return;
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
    this.#cancelMotion();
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
    const k = this.aiming ? 0.62 : 1;
    this.yaw -= x * dt * 2.8 * this.sens * k;
    this.pitch = THREE.MathUtils.clamp(this.pitch + y * dt * 1.9 * this.sens * k * (this.invertY ? -1 : 1), this.#pitchMin(), 1.25);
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
  /** Gesture over idle/walk/sit: 'eat'|'drink'|'talk'|'phone'|'selfie'|'give'|'cheer'. Implied prop shows if hand empty. */
  act(kind, seconds = 2.4) {
    if (!['eat', 'drink', 'talk', 'phone', 'selfie', 'give', 'cheer', 'smoke', 'bat', 'shoot'].includes(kind)) return false;
    this._act = { kind, t: 0, dur: Math.max(0.4, seconds || 2.4) };
    return true;
  }
  /** Stop the current gesture (e.g. interrupted by a vehicle / ragdoll). */
  stopAct() { this._act = null; }
  #mod(key, def = 1) { const v = this.mods?.[key]; return Number.isFinite(v) && v > 0 ? v : def; }
  #stat(key) { const v = this.statMul?.[key]; return Number.isFinite(v) && v > 0 ? v : 1; }
  /** Effective held prop: explicit player.held wins, else the gesture's implied prop. */
  #heldKind() {
    if (this.held) return this.held;
    const k = this._act?.kind;
    return k === 'drink' ? 'cup' : k === 'eat' ? 'plate' : k === 'phone' || k === 'selfie' ? 'phone' : k === 'smoke' ? 'cig' : null;
  }
  /** Pose opts shared by every state: gestures, held prop, big head, head look. */
  #poseOpts(extra = {}) {
    const a = this._act;
    const actAmt = a ? Math.min(1, a.t * 5, Math.max(0, (a.dur - a.t) * 4)) : 0;
    return {
      act: a?.kind ?? null, actT: a?.t ?? 0, actAmt,
      held: this.#heldKind(), heldAmt: this._heldAmt,
      bigHead: this.#mod('bigHead'), headYaw: this._headYaw, headPitch: this._headPitch,
      shoulder: this.shoulder, ...extra,
    };
  }
  /** Tick gesture + held-prop blend + head look. Runs in every state so sitting/driving still animate. */
  #tickFeel(dt) {
    if (this._act) { this._act.t += dt; if (this._act.t >= this._act.dur) this._act = null; }
    const wantHeld = this.#heldKind() && !this.vehicle ? 1 : 0;
    this._heldAmt += (wantHeld - this._heldAmt) * Math.min(1, dt * 8);
    if (!this.#heldKind()) this._heldAmt = Math.max(0, this._heldAmt - dt * 4);
    // Head look toward an external target (NPC conversation, shopkeeper), eased and clamped.
    let wantYaw = 0, wantPitch = 0;
    const lt = this.lookTarget;
    if (lt && Number.isFinite(lt.x) && Number.isFinite(lt.z) && (lt.t == null || this.time < lt.t) && !this.vehicle) {
      const dx = lt.x - this.pos.x, dz = lt.z - this.pos.z, d = Math.hypot(dx, dz);
      if (d > 0.05) {
        let rel = Math.atan2(dx, dz) - this.facing;
        rel = Math.atan2(Math.sin(rel), Math.cos(rel));
        wantYaw = THREE.MathUtils.clamp(rel, -0.95, 0.95) * (this.aiming ? 0.25 : 1);
        const ty = Number.isFinite(lt.y) ? lt.y : this.visY + 1.55;
        wantPitch = THREE.MathUtils.clamp(Math.atan2((this.visY + 1.55) - ty, d), -0.45, 0.55);
      }
    }
    const k = Math.min(1, dt * 7);
    this._headYaw += (wantYaw - this._headYaw) * k;
    this._headPitch += (wantPitch - this._headPitch) * k;
    // Stamina regen outside the on-foot sprint drain (sitting, riding, flying all recover).
    if (this.vehicle || this.seat || this.flying) this.#regenStamina(dt, 12);
  }
  #regenStamina(dt, rate) {
    if (this.mods?.staminaInf || this.creative) { this.stamina = 100; this.exhausted = false; return; }
    if (this._stamDelay > 0) { this._stamDelay -= dt; return; }
    this.stamina = Math.min(100, this.stamina + rate * dt);
    if (this.exhausted && this.stamina > 25) this.exhausted = false;
  }
  /** The free seat nearest the player on a bench within reach, or null. */
  benchNear(occupied, allowTakenSingle = false) {
    if (this.vehicle || this.flying || this.seat) return null;
    let best = null, bd = 1.7 * 1.7, taken = null, td = 1.7 * 1.7;
    for (const [x, y, z, rot, single] of this.benches) {
      if (Math.abs(x - this.pos.x) > 3 || Math.abs(z - this.pos.z) > 3 || Math.abs(y - this.pos.y) > (single ? 1.7 : 1.2)) continue; // raked auditorium rows sit well above the floor in front
      const c = Math.cos(rot), sn = Math.sin(rot);
      // Baked interior seats are one student wide: the bench u-offsets would
      // sit the player between two auditorium seats, half in a neighbour.
      for (const u of single ? [0] : [-0.5, 0, 0.5]) {
        const sx = x + u * c + 0.04 * sn, sz = z - u * sn + 0.04 * c;
        const d = (sx - this.pos.x) ** 2 + (sz - this.pos.z) ** 2;
        if (d >= bd && !(single && d < td)) continue;
        // No sitting through a partition: a seat 1.3 m away on the other
        // side of a classroom wall was in reach and E teleported through.
        // Sample the line at head height (walls/shelves block, desks and
        // tables under ~1 m do not), stopping short of the seat's own
        // furniture solid.
        if (this.spatial?.solidAt) {
          const dist = Math.sqrt(d), hy = Math.max(y, this.pos.y) + 1.25;
          let blocked = false;
          for (let t = 0.3; t < dist - 0.35; t += 0.15) {
            const k = t / dist;
            if (this.spatial.solidAt(this.pos.x + (sx - this.pos.x) * k, this.pos.z + (sz - this.pos.z) * k, hy) > 0) { blocked = true; break; }
          }
          if (blocked) continue;
        }
        if (d < bd && !occupied?.(sx, sz, y)) { bd = d; best = { x: sx, y, z: sz, yaw: rot, single: !!single }; }
        else if (single && d < td) { td = d; taken = { x: sx, y, z: sz, yaw: rot, single: true }; }
      }
    }
    // Every baked seat has a student in it; a taken interior seat is still
    // sittable — its occupant gets up (crowd.vacate) when the player sits.
    return best ?? (allowTakenSingle ? taken : null);
  }
  sit(seat) {
    if (!seat) return false;
    this.#cancelMotion(); this.sneakToggle = false; this.aiming = false;
    this.seat = seat; this.vel.set(0, 0, 0); this.facing = seat.yaw;
    this.pos.set(seat.x, seat.y, seat.z); this.visY = seat.y; this.grounded = true;
    return true;
  }
  standUp() {
    const s = this.seat; if (!s) return;
    this.seat = null;
    // Exit where there is actually room. Forward is right for an outdoor
    // bench, but an interior seat faces its desk/table or the auditorium
    // row in front: stepping forward put the player inside that solid,
    // and place()'s ground hint then stood them on the desk or the
    // collision push-out ejected them metres away (back row: 4 m and a
    // 1.8 m drop to the hall floor). Interior seats exit backwards/side.
    const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), rx = Math.cos(s.yaw), rz = -Math.sin(s.yaw);
    const cand = s.single
      ? [[-0.75, 0], [-0.75, 0.55], [-0.75, -0.55], [0, 0.8], [0, -0.8], [0.6, 0.6], [0.6, -0.6], [-1.15, 0], [0.75, 0]]
      : [[0.55, 0], [0.55, 0.7], [0.55, -0.7], [-0.75, 0]];
    for (const [f, r] of cand) {
      const x = s.x + fx * f + rx * r, z = s.z + fz * f + rz * r;
      const g = this.spatial.groundAt(x, z, s.y + 0.45);
      if (g < s.y - 0.65 || g > s.y + 0.45) continue; // not on the desk, not off the rake
      const test = { x, z };
      if (this.spatial.collide(test, BODY.r, g + BODY.step, g + BODY.height) > 0.01) continue;
      this.place(x, z, this.yaw, s.y + 0.45);
      this.facing = s.yaw;
      return;
    }
    this.place(s.x + fx * 0.55, s.z + fz * 0.55, this.yaw, s.y + 1);
    this.facing = s.yaw;
  }
  #input() {
    const k = this.keys; let ix = 0, iz = 0;
    // Carrom's A/D/W/S aim and slide the striker while the body is pinned
    // at the board; feeding them to movement too walked the legs in place
    // and turned the body off the board (run 55).
    if (this.moveGate?.()) return [0, 0];
    if (this.enabled) {
      if (k.has('KeyW') || k.has('ArrowUp')) iz -= 1; if (k.has('KeyS') || k.has('ArrowDown')) iz += 1;
      if (k.has('KeyA') || k.has('ArrowLeft')) ix -= 1; if (k.has('KeyD') || k.has('ArrowRight')) ix += 1;
      ix += this.stick.x + this.pad.x + this.touch.x; iz += this.stick.y + this.pad.y + this.touch.y;
    }
    return [ix, iz];
  }
  /** World position of a vehicle's seat (where the student's root sits while riding). */
  #seatWorld(v, out) {
    const m = v.m, [sx, sy, sz] = m.seat ?? [0, 0.6, 0];
    const c = Math.cos(v.heading), s = Math.sin(v.heading);
    const drop = m.kind === 'car' ? 0.42 : 0; // car seat height is the cushion; the root is at the feet
    return out.set(v.x + sx * c + sz * s, v.y + sy - drop, v.z - sx * s + sz * c);
  }
  /** On a vehicle with the enter slide finished; the riding pose and grip start on the next update. */
  get seated() { return !!this.vehicle && this._trans?.dir !== 'in'; }
  mount(v) {
    if (this.rag?.active && this.rag.owner === 'player') return;
    this.gripError = this.gripTargets = null;
    this.#cancelMotion(); this.stopAct(); this.seat = null; this.sneakToggle = false; this.aiming = false; this.aimAmt = 0;
    const from = this.pos.clone();
    this.vehicle = v; v.ridden = true; v.down = false; v.crash = false;
    if (this.flying) {
      v.fly = true; v.heading = this.facing;
      v.x = this.pos.x; v.y = this.pos.y; v.z = this.pos.z;
      v.vx = this.vel.x; v.vz = this.vel.z; v.vy = this.vel.y;
    } else {
      // Visual only: vehicle/controls are live immediately, the student hurries in from
      // wherever they stand. Duration scales with the distance to the seat: a fixed
      // 0.35 s slid the student 4.7 m through a bus hull at 20 m/s when mounting from
      // beside its middle. fromOff is vehicle-relative so throttling during the blend
      // carries the start point along instead of stretching the slide.
      const seat = this.#seatWorld(v, new THREE.Vector3());
      const dist = from.distanceTo(seat);
      const c = Math.cos(v.heading), s = Math.sin(v.heading);
      const dx = from.x - v.x, dz = from.z - v.z;
      this._trans = { t: 0, dur: THREE.MathUtils.clamp(dist / 3.4, 0.35, 1.4), dir: 'in', v, from, dist,
        fromOff: [dx * c - dz * s, from.y - v.y, dx * s + dz * c], fromFacing: this.facing };
      if ('doorT' in v || v.m.kind === 'car') v.doorT = 0;
    }
    this.vel.set(0, 0, 0);
    this.student.root.visible = true; // car hides the student once the slide-in completes (#drive)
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
    const from = this.#seatWorld(v, new THREE.Vector3());
    this.garage.park(v); this.vehicle = null; this.scene.add(this.student.root); this.student.root.visible = true;
    this.vel.set(0, 0, 0); this.grounded = false; this.visY = this.pos.y; this.dist = 6.5; this.facing = v.heading; this.yaw = v.heading + Math.PI;
    // Slide out of the seat to the (already safely placed) exit spot; movement input stays live.
    // Duration scales with distance like mount (bus seat to kerb is ~2 m).
    const dist = from.distanceTo(this.pos);
    this._trans = { t: 0, dur: THREE.MathUtils.clamp(dist / 3.4, 0.35, 1.0), dir: 'out', v, from, dist };
    if ('doorT' in v || v.m.kind === 'car') v.doorT = 0;
  }
  update(dt) {
    this.time += dt;
    this.hit = 0; this.land = 0;
    if (!this.enabled) { this.keys.clear(); this.rmb = false; this.touch.gas = this.touch.brake = 0; this.touch.aim = this.touch.sprint = false; } // never carry stale keys across menus/spectate
    this.#coast(dt);
    if (this.rag?.active && this.rag.owner === 'player') {
      this.stopAct(); this.aiming = false; this.sprinting = false;
      if (this._vault) { this._vault = null; this.vaulting = false; }
      this.rag.update(dt);
      const f = this.rag.foot;
      if (f) { this.pos.set(f.x, f.y, f.z); this.visY = f.y; }
      this.#placeCamera(dt);
      return;
    }
    this.waveT = Math.max(0, this.waveT - dt);
    this.#tickFeel(dt);
    if (this.vehicle) return this.#drive(dt);
    if (this.seat) return this.#sitting(dt);
    if (this.creative && this.flying) return this.#fly(dt);
    const B = BODY, k = this.keys, S = this.spatial;
    if (this.creative) this.stun = 0;
    this.stun = Math.max(0, this.stun - dt);
    let [ix, iz] = this.stun > 0 ? [0, 0] : this.#input();
    const ilRaw = Math.hypot(ix, iz);
    const il = Math.min(1, ilRaw); if (ilRaw > 1) { ix /= ilRaw; iz /= ilRaw; }
    const hs0 = Math.hypot(this.vel.x, this.vel.z);

    // Water: gameplay sets waterY (lake/pool surface) or null. Depth is measured from the bed under the
    // surface, and only counts when the feet are actually near/below it (not on a bridge above).
    let depth = 0;
    if (this.waterY != null && Number.isFinite(this.waterY) && !this.creative && this.pos.y < this.waterY + 0.45) {
      depth = Math.max(0, this.waterY - S.groundAt(this.pos.x, this.pos.z, this.waterY));
    }
    this.waterDepth = depth;
    this._hopT = Math.max(0, (this._hopT || 0) - dt);
    this.swimming = depth > 1.05 && this._hopT <= 0;
    this.wading = depth > 0.35 && !this.swimming;

    // Crouch-sneak (Ctrl held / X toggled, grounded on foot only; Ctrl still descends while flying) and
    // aim (right mouse / R / gamepad LT on foot). Both ease so camera and pose glide.
    const sneakWant = this.enabled && this.grounded && !this.swimming && this.stun === 0 &&
      (k.has('ControlLeft') || k.has('ControlRight') || this.sneakToggle);
    this.sneak += ((sneakWant ? 1 : 0) - this.sneak) * Math.min(1, dt * 9);
    if (Math.abs(this.sneak - (sneakWant ? 1 : 0)) < 0.01) this.sneak = sneakWant ? 1 : 0;
    this.crouching = this.sneak > 0.5;
    const aimWant = this.enabled && this.stun === 0 && !this.swimming && !this.vaulting && !this.moveGate?.() &&
      (this.rmb || k.has('KeyR') || this.trig.brake > 0.35 || this.touch.aim);
    this.aiming = aimWant;
    this.aimAmt += ((aimWant ? 1 : 0) - this.aimAmt) * Math.min(1, dt * 11);
    if (this.aimAmt < 0.01 && !aimWant) this.aimAmt = 0;

    if (this._vault) return this.#updateVault(dt, ix, iz);

    // Sprint + stamina: ~9 s of full sprint, regen walking/idle, exhaustion locks sprint until > 25.
    const wantRun = this.enabled && (k.has('ShiftLeft') || k.has('ShiftRight') || this.touch.sprint || Math.hypot(this.stick.x + this.touch.x, this.stick.y + this.touch.y) > 0.92);
    const canSprint = wantRun && il > 0.1 && this.grounded && this.sneak < 0.4 && !this.aiming &&
      !this.swimming && depth < 0.7 && !this.exhausted && this.stamina > 0;
    this.sprinting = canSprint && !this.creative;
    if (this.sprinting && hs0 > 1.5) {
      if (!this.mods?.staminaInf) {
        this.stamina -= (100 / 9) * this.#stat('drain') * dt;
        this._stamDelay = 0.7;
        if (this.stamina <= 0) { this.stamina = 0; this.exhausted = true; this.sprinting = false; }
      }
    } else if (this.swimming && il > 0.1) {
      if (!this.mods?.staminaInf && !this.creative) {
        this.stamina = Math.max(0, this.stamina - 2.4 * this.#stat('drain') * dt);
        this._stamDelay = 0.7;
        if (this.stamina <= 0) this.exhausted = true;
      }
    } else {
      const rate = !this.grounded ? 4 : il < 0.1 ? 14 : this.sneak > 0.4 ? 11 : this.wading ? 6 : 8;
      this.#regenStamina(dt, rate);
    }
    if (this.mods?.staminaInf || this.creative) { this.stamina = 100; this.exhausted = false; }

    let speed;
    if (this.creative) speed = wantRun && il > 0.1 ? 13 : 5.2;
    else if (this.swimming) speed = (wantRun ? 2.5 : 1.75) * (this.exhausted ? 0.68 : 1);
    else if (this.aiming) speed = 1.95;
    else if (this.sneak > 0.4) speed = 1.4;
    else if (canSprint) speed = B.walk + (B.run - B.walk) * this.#stat('sprint');
    else if (wantRun && this.exhausted && il > 0.1) speed = B.walk * 0.82; // winded shuffle
    else speed = B.walk;
    if (this.wading) speed *= THREE.MathUtils.lerp(0.85, 0.45, THREE.MathUtils.clamp((depth - 0.35) / 0.7, 0, 1));
    // Backpedalling / strafing are slower than running forward, aimed or not.
    if (iz > 0.3 && Math.abs(ix) < 0.55) speed *= this.aiming ? 0.8 : 0.74;
    else if (Math.abs(ix) > 0.3 && Math.abs(iz) < 0.35) speed *= this.aiming ? 0.85 : 0.9;
    if (!this.creative) speed *= this.#mod('speed');
    // Desired velocity, camera-relative.
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const wx = (ix * cy + iz * sy) * speed, wz = (-ix * sy + iz * cy) * speed;
    // Slope gravity first, then the accel clamp toward the desired velocity: standing on a slope
    // holds (static friction, the decel clamp swallows the slope term), and uphill only costs
    // acceleration. Applied after the clamp instead, idle equilibrium drift was slopeAccel*dt —
    // 0.25 m of creep in 3 s on a 25% grade at 30 fps, 0.06 m at 120.
    if (this.grounded && !this.swimming) {
      const sl = S.slopeAt(this.pos.x, this.pos.z, this.pos.y);
      if (sl) { this.vel.x += -sl[0] * 9.81 * dt; this.vel.z += -sl[1] * 9.81 * dt; }
    }
    // Accelerate toward it: strong on the ground (faster to stop than to start), weak in the air / water.
    let dx = wx - this.vel.x, dz = wz - this.vel.z; const dl = Math.hypot(dx, dz);
    const a = this.creative ? (this.grounded ? 60 : 24)
      : this.swimming ? 7 : this.wading ? 16
      : (this.grounded ? (Math.hypot(wx, wz) > 0.1 ? B.accel : B.decel) : B.airAccel);
    if (dl > a * dt) { dx *= (a * dt) / dl; dz *= (a * dt) / dl; }
    this.vel.x += dx; this.vel.z += dz;
    const grav = B.gravity * this.#mod('gravity');
    // Jump / vault / swim-hop: buffered press + coyote time after leaving a ledge.
    if (this.enabled && this.stun === 0 && this.time - this.jumpAt < B.buffer) {
      if (this.swimming) {
        this.jumpAt = -1e9;
        const fx = Math.sin(this.facing), fz = Math.cos(this.facing);
        const shoreY = S.groundAt(this.pos.x + fx * 1.0, this.pos.z + fz * 1.0, this.waterY + 0.85);
        if (shoreY > this.waterY - 0.35) { // climb out onto the bank
          this.vel.y = 4.7; this.vel.x += fx * 2.3; this.vel.z += fz * 2.3;
          this._hopT = 0.5; this.swimming = false; this.grounded = false;
        } else this.vel.y = 2.5; // porpoise bob
      } else if (this.grounded || this.time - this.lastGround < B.coyote) {
        const hs = Math.hypot(this.vel.x, this.vel.z);
        // Vault/mantle direction: momentum when moving, the held input direction from a standstill
        // (touching a chest-high ledge, W+Space used to just jump in place — collision zeroed the
        // velocity every frame, so hs never passed the old > 1.1 gate).
        const want = Math.hypot(wx, wz);
        const vdir = hs > 1.1 ? [this.vel.x / hs, this.vel.z / hs]
          : want > 1.1 ? [wx / want, wz / want] : null;
        const vaulted = !this.creative && !this.aiming && vdir &&
          this.#tryVault(vdir[0], vdir[1], Math.max(hs, 1.8));
        if (!vaulted) {
          // Moon-gravity cheat: jump velocity scales gently so low gravity floats higher and longer.
          const crouchBoost = this.sneak > 0.5 ? 1.13 : 1;
          this.vel.y = (this.creative ? 10.5 : B.jump * Math.pow(this.#mod('gravity'), 0.25) * crouchBoost);
          this.grounded = false;
        }
        this.jumpAt = -1e9; this.lastGround = -1e9;
        if (this._vault) return this.#updateVault(dt, ix, iz);
      }
    }
    if (this.swimming) {
      // Buoyancy: feet float ~1.28 m under the surface (head/shoulders out), bobbing with the stroke.
      const floatY = this.waterY - 1.28;
      this.vel.y += ((floatY - this.pos.y) * 5.5 - this.vel.y) * Math.min(1, dt * 3.2);
      this.pos.addScaledVector(this.vel, dt);
      if (!this.creative) {
        const N = this._n; N.length = 0;
        S.collide(this.pos, B.r, this.pos.y + 0.25, this.pos.y + 1.45, null, N);
        for (let j = 0; j < N.length; j += 2) {
          const vn = this.vel.x * N[j] + this.vel.z * N[j + 1];
          if (vn < 0) { this.vel.x -= vn * N[j]; this.vel.z -= vn * N[j + 1]; }
        }
      }
      const bed = S.groundAt(this.pos.x, this.pos.z, this.waterY);
      if (this.pos.y < bed) this.pos.y = bed;
      this.grounded = false; this.lastGround = this.time; // no fall damage out of a swim
      this.visY += ((this.waterY - 0.62 + Math.sin(this.time * 2.3) * 0.045) - this.visY) * Math.min(1, dt * 8);
    } else {
      // Substeps: never move more than 0.15 m per step (less than the body radius, so walls can't be skipped).
      const bodyH = B.height - this.sneak * 0.5;
      const travel = Math.hypot(this.vel.x, this.vel.z, this.vel.y) * dt;
      const n = Math.min(16, Math.max(1, Math.ceil(travel / 0.15))), h = dt / n;
      const prevXZ = this._prev;
      for (let i = 0; i < n; i++) {
        prevXZ.copy(this.pos);
        this.pos.x += this.vel.x * h; this.pos.z += this.vel.z * h;
        // Creative walks through walls. The floor check below still holds the student up.
        if (!this.creative) {
          const N = this._n; N.length = 0;
          S.collide(this.pos, B.r, this.pos.y + (this.grounded ? B.step : 0.05), this.pos.y + bodyH, null, N);
          for (let j = 0; j < N.length; j += 2) {
            const vn = this.vel.x * N[j] + this.vel.z * N[j + 1];
            if (vn < 0) { this.vel.x -= vn * N[j]; this.vel.z -= vn * N[j + 1]; if (-vn > 1.2) this.hit = Math.max(this.hit, -vn); }
          }
          if (S.solidAt(this.pos.x, this.pos.z, this.pos.y + 0.6) >= 0) { this.pos.x = prevXZ.x; this.pos.z = prevXZ.z; }
        }
        // Vertical.
        const y0 = this.pos.y;
        this.vel.y = Math.max(this.vel.y - grav * h, -B.terminal);
        this.pos.y += this.vel.y * h;
        const g = S.groundAt(this.pos.x, this.pos.z, this.grounded ? y0 + B.step : y0 + 0.02);
        if (this.pos.y <= g) {
          const drop = -this.vel.y;
          const intoWater = this.waterY != null && g < this.waterY - 0.35;
          if (!this.grounded && drop > 2.4 && !intoWater) this.land = Math.max(this.land, drop);
          if (!this.grounded && drop > B.hardLanding && !this.creative && !intoWater) { this.stun = 0.45; this.shake = Math.min(1, drop / 25); }
          if (!this.grounded && !intoWater) this.crouch = Math.min(1, Math.max(this.crouch, drop / 14));
          this.pos.y = g; this.vel.y = 0; this.grounded = true; this.lastGround = this.time;
        } else if (this.grounded && this.vel.y <= 0 && y0 - g <= B.step + 0.05) {
          this.pos.y = g; this.vel.y = 0; this.lastGround = this.time; // walking down steps
        } else this.grounded = false;
        // Head against a ceiling or the underside of something.
        if (!this.creative) {
          const c = S.ceilingAt(this.pos.x, this.pos.z, this.pos.y + 0.3, B.r * 0.7);
          if (this.pos.y + bodyH > c) { this.pos.y = Math.max(g, c - bodyH); if (this.vel.y > 0) this.vel.y = 0; }
        }
      }
      if (!this.creative) this.crowd?.pushOut(this.pos, 0.3);
      // Safety net: never end up under the world.
      const floor = S.heightAt(this.pos.x, this.pos.z);
      if (this.pos.y < floor - 3) this.place(this.pos.x, this.pos.z, this.yaw);
      // Visual height eases over steps so the body and camera glide instead of popping.
      const jumpY = this.pos.y - this.visY;
      this.visY = Math.abs(jumpY) < 0.6 && this.grounded ? this.visY + jumpY * Math.min(1, dt * 18) : this.pos.y;
    }
    this.crouch = Math.max(0, this.crouch - dt * (this.stun > 0 ? 1.2 : 4));
    this.shake = Math.max(0, this.shake - dt * 3);

    // Facing: locked to the camera while aiming; otherwise turn-rate limited (fast when slow, slower at a
    // sprint, slowest for a 180 reversal) so S backpedals briefly instead of instantly spinning round.
    const hs = Math.hypot(this.vel.x, this.vel.z);
    const prevFacing = this.facing;
    if (this.aiming) {
      let d = (this.yaw + Math.PI) - this.facing; d = Math.atan2(Math.sin(d), Math.cos(d));
      const step = d * Math.min(1, dt * 16);
      this.facing += THREE.MathUtils.clamp(step, -13 * dt, 13 * dt);
    } else if (hs > 0.2) {
      const want = Math.atan2(this.vel.x, this.vel.z);
      let d = want - this.facing; d = Math.atan2(Math.sin(d), Math.cos(d));
      let rate = THREE.MathUtils.lerp(10.5, 3.4, THREE.MathUtils.clamp(hs / B.run, 0, 1));
      if (Math.abs(d) > 2.2) rate *= 0.55;
      if (this.swimming) rate = 4.5;
      const step = d * Math.min(1, dt * 9);
      this.facing += THREE.MathUtils.clamp(step, -rate * dt, rate * dt);
    }
    let dFace = this.facing - prevFacing; dFace = Math.atan2(Math.sin(dFace), Math.cos(dFace));
    this._turnRate = dt > 0 ? dFace / dt : 0;
    // Lean into turns and acceleration (root roll/pitch, eased).
    const fx = Math.sin(this.facing), fz = Math.cos(this.facing);
    const rx = Math.cos(this.facing), rz = -Math.sin(this.facing);
    const ax = dt > 0 ? (this.vel.x - this._prevVel.x) / dt : 0;
    const az = dt > 0 ? (this.vel.z - this._prevVel.z) / dt : 0;
    const latA = ax * rx + az * rz, lonA = ax * fx + az * fz;
    const rollWant = this.grounded || this.swimming
      ? THREE.MathUtils.clamp(latA * 0.011 - this._turnRate * hs * 0.016, -0.3, 0.3) : 0;
    const pitchWant = THREE.MathUtils.clamp(lonA * 0.007 + (this.sprinting ? 0.07 : 0), -0.16, 0.22);
    this._leanRoll += (rollWant - this._leanRoll) * Math.min(1, dt * 7);
    this._leanPitch += (pitchWant - this._leanPitch) * Math.min(1, dt * 6);
    this._prevVel.copy(this.vel);
    // Camera follow: when moving forward and not looking around by hand, swing back behind the student.
    if (!this.aiming && hs > 0.5 && this.time - this.lastLook > 0.8 && -iz > 0.2) this.#follow(this.facing + Math.PI, (1.6 + hs * 0.3) * -iz, dt);
    const gaitWant = this.swimming ? 0 : gaitFor(hs) * (this.sneak > 0.4 ? 0.45 : 1);
    this.gait += (gaitWant - this.gait) * Math.min(1, 10 * dt);
    if (this.swimming) this.phase += dt * (2.4 + hs * 1.5);
    else this.phase += (hs * dt / strideFor(this.gait)) * Math.PI; // cadence matched to swing: no foot skate
    const fwdC = hs > 0.15 ? (this.vel.x * fx + this.vel.z * fz) / hs : 0;
    const sideC = hs > 0.15 ? (this.vel.x * rx + this.vel.z * rz) / hs : 0;
    const r = this.student.root;
    if (r.parent !== this.scene) this.scene.add(r);
    r.position.set(this.pos.x, this.visY, this.pos.z);
    r.rotation.order = 'YXZ';
    r.rotation.set(this._leanPitch, this.facing, this._leanRoll);
    // Vehicle exit slide: the body blends from the seat to the exit spot while control is already live.
    let transP = null;
    if (this._trans?.dir === 'out') {
      transP = this.#tickTrans(dt);
      const e = transP * transP * (3 - 2 * transP);
      r.position.lerpVectors(this._trans.from, r.position, e);
      if (transP >= 1) this._trans = null;
    }
    const sitBlend = transP != null && transP < 0.55;
    // Once upright in the exit slide the legs step at slide speed even if the
    // player gives no movement input, rather than gliding statue-still.
    let poseGait = hs > 0.15 ? this.gait : 0;
    if (transP != null && !sitBlend && hs <= 0.15) {
      const slide = (this._trans?.dist ?? 1) / (this._trans?.dur ?? 0.35) * 6 * transP * (1 - transP);
      poseGait = gaitFor(slide);
      this.phase += (slide * dt / strideFor(poseGait)) * Math.PI;
    }
    this.student.pose(this.phase, poseGait, !this.grounded && !this.swimming, this.time,
      this.swimming ? 'swim' : sitBlend ? 'sit' : null,
      sitBlend ? 0 : this.crouch,
      this.#waveAmt(),
      this.#poseOpts({
        sneak: this.sneak, wade: this.wading ? THREE.MathUtils.clamp((depth - 0.35) / 0.7, 0, 1) : 0,
        aim: this.aimAmt, strafe: sideC * Math.min(1, hs), back: THREE.MathUtils.clamp(-fwdC, 0, 1) * Math.min(1, hs),
      }));
    this.#placeCamera(dt, this.swimming ? 0.95 : 1.55 - this.sneak * 0.45);
  }
  /** Advance a vehicle enter/exit blend; drives the v.doorT hook (0 closed .. 1 open) as a bump. Returns 0..1. */
  #tickTrans(dt) {
    const tr = this._trans; if (!tr) return 1;
    tr.t += dt;
    const p = Math.min(1, tr.t / tr.dur);
    if (tr.v && 'doorT' in tr.v) tr.v.doorT = Math.sin(p * Math.PI);
    if (p >= 1) { if (tr.v && 'doorT' in tr.v) tr.v.doorT = 0; }
    return p;
  }
  /**
   * Space while moving at a low solid obstacle: vault (top 0.45-1.15 m, clear landing beyond) or mantle
   * (1.15-1.7 m, clear on top). Rejects tall walls, thick solids, low ceilings and blocked landings.
   */
  #tryVault(dirx, dirz, hs) {
    const S = this.spatial, B = BODY;
    const clearAt = (x, z, y) => {
      const test = { x, z };
      return S.collide(test, B.r, y + B.step, y + B.height) < 0.01 &&
        S.solidAt(x, z, y + 0.6) < 0 && S.ceilingAt(x, z, y + 0.3) > y + 1.7;
    };
    // Reach past 1.05 m for mantles: the jump buffer fires the first grounded frame, so pressing
    // Space at a natural run-up distance (face 1.1-1.4 m away) used to probe only air/terrain,
    // jump instead, and run into the ledge. Vaults keep the shorter reach (a jump clears those).
    for (const d of [0.45, 0.6, 0.75, 0.9, 1.05, 1.2, 1.35]) {
      const px = this.pos.x + dirx * d, pz = this.pos.z + dirz * d;
      const top = S.groundAt(px, pz, this.pos.y + 1.75);
      const rel = top - this.pos.y;
      if (rel < 0.45 || rel > 1.7) continue;
      if (rel <= 1.15 && d > 1.05) continue;
      // The probe point can sit just outside the footprint (groundAt's support radius still finds
      // the top); test for the solid a step further along the direction, not only at the point.
      const qx = px + dirx * 0.25, qz = pz + dirz * 0.25;
      if (S.solidAt(px, pz, this.pos.y + 0.5) < 0 && S.solidAt(qx, qz, this.pos.y + 0.5) < 0 &&
        S.solidAt(px, pz, top - 0.1) < 0 && S.solidAt(qx, qz, top - 0.1) < 0) continue; // terrain, not an obstacle
      if (S.ceilingAt(px, pz, top + 0.05) < top + 1.55) continue; // low clearance / indoors ceiling
      if (rel <= 1.15) {
        let done = false;
        for (const off of [0.7, 0.85, 1.0]) {
          const lx = this.pos.x + dirx * (d + off), lz = this.pos.z + dirz * (d + off);
          const landY = S.groundAt(lx, lz, this.pos.y + 1.15);
          if (landY > this.pos.y + 0.65 || !clearAt(lx, lz, landY)) continue;
          this._vault = {
            kind: 'vault', t: 0, dur: 0.45 * (this.exhausted ? 1.25 : 1),
            from: this.pos.clone(), to: new THREE.Vector3(lx, landY, lz), topY: top, dirx, dirz, speed: hs,
          };
          done = true; break;
        }
        if (!done) continue;
      } else {
        let done = false;
        for (const off of [0.3, 0.45, 0.6]) {
          const lx = this.pos.x + dirx * (d + off), lz = this.pos.z + dirz * (d + off);
          const topY = S.groundAt(lx, lz, this.pos.y + 1.75);
          if (Math.abs(topY - top) > 0.25 || !clearAt(lx, lz, topY)) continue;
          this._vault = {
            kind: 'mantle', t: 0, dur: 0.68 * (this.exhausted ? 1.25 : 1),
            from: this.pos.clone(), to: new THREE.Vector3(lx, topY, lz), topY, dirx, dirz, speed: hs,
          };
          done = true; break;
        }
        if (!done) continue;
      }
      this.vaulting = true; this.grounded = false; this.aiming = false; this.sprinting = false;
      this.facing = Math.atan2(dirx, dirz);
      return true;
    }
    return false;
  }
  #updateVault(dt, ix = 0, iz = 0) {
    const v = this._vault;
    this.#regenStamina(dt, 8);
    this.sneak += (0 - this.sneak) * Math.min(1, dt * 9);
    v.t += dt;
    const p = Math.min(1, v.t / v.dur);
    const e = p * p * (3 - 2 * p) * 0.35 + p * 0.65; // mostly linear: momentum carries through
    this.pos.lerpVectors(v.from, v.to, e);
    const arc = Math.sin(p * Math.PI) * Math.max(0.06, v.topY + 0.1 - Math.min(v.from.y, v.to.y));
    this.pos.y = v.from.y + (v.to.y - v.from.y) * e + arc * (v.kind === 'vault' ? 1 : 0.35);
    this.visY = this.pos.y;
    this.vel.set(v.dirx * v.speed, 0, v.dirz * v.speed);
    this.facing = Math.atan2(v.dirx, v.dirz);
    this.phase += dt * 3;
    const r = this.student.root;
    if (r.parent !== this.scene) this.scene.add(r);
    r.position.copy(this.pos);
    r.rotation.order = 'YXZ';
    r.rotation.set(0, this.facing, 0);
    this.student.pose(this.phase, 0, false, this.time, v.kind, 0, 0, this.#poseOpts({ vaultP: p, sneak: 0, aim: 0 }));
    this.#placeCamera(dt, 1.55);
    if (p >= 1) {
      this.pos.copy(v.to); this.visY = v.to.y;
      const keep = v.kind === 'vault' ? 1 : 0.35;
      this.vel.set(v.dirx * v.speed * keep, 0, v.dirz * v.speed * keep);
      this._prevVel.copy(this.vel);
      this.grounded = true; this.lastGround = this.time;
      this._vault = null; this.vaulting = false;
      this.crouch = Math.max(this.crouch, v.kind === 'vault' ? 0.25 : 0.4);
    }
  }
  #waveAmt() { return this.waveT > 0 ? Math.min(1, this.waveT * 3, (1.6 - this.waveT) * 5) : 0; }
  #sitting(dt) {
    const [ix, iz] = this.#input();
    if (Math.hypot(ix, iz) > 0.3 || this.keys.has('Space')) { this.standUp(); return; }
    const s = this.seat, r = this.student.root;
    this.sprinting = false; this.aiming = false; this.aimAmt = 0; this.sneak = 0; this.wading = false; this.swimming = false; this._prevVel.set(0, 0, 0);
    this.pos.set(s.x, s.y, s.z); this.visY = s.y; this.facing = s.yaw;
    if (r.parent !== this.scene) this.scene.add(r);
    r.position.set(s.x, s.y, s.z); r.rotation.order = 'YXZ'; r.rotation.set(0, s.yaw, 0);
    this.student.pose(0, 0, false, this.time, 'sit', 0, this.#waveAmt(), this.#poseOpts({ sneak: 0, aim: 0 }));
    this.#placeCamera(dt, 1.15);
  }
  #follow(yawWant, rate, dt) {
    let d = yawWant - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * dampK(rate, dt);
    this.pitch += ((this.view === 'first' ? 0.04 : 0.22) - this.pitch) * dampK(rate * 0.5, dt);
  }
  /** Creative flight. No gravity and no collision: Space climbs, C / Ctrl descends, Shift is fast. */
  #fly(dt) {
    const k = this.keys;
    let [ix, iz] = this.enabled ? this.#input() : [0, 0];
    const il = Math.hypot(ix, iz); if (il > 1) { ix /= il; iz /= il; }
    const fast = this.enabled && (k.has('ShiftLeft') || k.has('ShiftRight') || this.touch.sprint || Math.hypot(this.stick.x + this.touch.x, this.stick.y + this.touch.y) > 0.92);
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
    if (hs > 0.5 && this.time - this.lastLook > 0.8 && -iz > 0.2) this.#follow(this.facing + Math.PI, (1.4 + hs * 0.08) * -iz, dt);
    this.phase += dt * 2.2; this.gait = 0;
    this.sprinting = false; this.aiming = false; this.aimAmt = 0; this.sneak = 0; this.swimming = false; this.wading = false; this._prevVel.copy(this.vel);
    const r = this.student.root;
    if (r.parent !== this.scene) this.scene.add(r);
    r.position.set(this.pos.x, this.pos.y, this.pos.z); r.rotation.order = 'YXZ'; r.rotation.set(0, this.facing, 0);
    this.student.pose(this.phase, 0, true, this.time, null, 0, 0, this.#poseOpts({ sneak: 0, aim: 0 }));
    this.#placeCamera(dt);
  }
  #drive(dt) {
    const v = this.vehicle, k = this.keys;
    v.noclip = !!this.creative;
    if (this.creative) { v.crash = false; v.slideT = 0; }
    const [ix, iz] = this.#input();
    const boost = k.has('ShiftLeft') || k.has('ShiftRight') || this.touch.sprint;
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
    this.sprinting = false; this.aiming = false; this.aimAmt = 0; this.sneak = 0; this.swimming = false; this.wading = false;
    const r = this.student.root, m = v.m;
    // Enter slide: body blends from the door side into the seat (controls already live). Cars keep the
    // student visible only for this blend; bikes then hand over to the tilt-parented riding pose.
    if (this._trans?.dir === 'in' && this._trans.v === v) {
      const p = this.#tickTrans(dt);
      const e = p * p * (3 - 2 * p);
      if (r.parent !== this.scene) this.scene.add(r);
      r.visible = true;
      const seat = this.#seatWorld(v, this._tgt);
      const tr = this._trans;
      if (tr.fromOff) { // start point rides with the vehicle (see mount)
        const c = Math.cos(v.heading), s = Math.sin(v.heading), [ox, oy, oz] = tr.fromOff;
        tr.from.set(v.x + ox * c + oz * s, v.y + oy, v.z - ox * s + oz * c);
      }
      r.position.lerpVectors(tr.from, seat, e);
      r.position.y += Math.sin(p * Math.PI) * 0.12;
      const fromFacing = tr.fromFacing ?? v.heading;
      let df = v.heading - fromFacing; df = Math.atan2(Math.sin(df), Math.cos(df));
      r.rotation.order = 'YXZ';
      r.rotation.set(0, fromFacing + df * e, 0);
      const posture = m.kind === 'car' ? 'sit' : (m.posture || (m.kind === 'cycle' ? 'cycle' : m.scooter ? 'scooter' : 'bike'));
      // Legs hurry while the body is still travelling to the seat, instead of
      // sliding statue-still: slide speed from the smoothstep derivative.
      const slide = (tr.dist ?? 1) / tr.dur * 6 * p * (1 - p);
      if (p <= 0.45) this.phase += (slide * dt / strideFor(gaitFor(slide))) * Math.PI;
      this.student.pose(this.phase, p <= 0.45 ? gaitFor(slide) : 0, false, this.time, p > 0.45 ? posture : null,
        Math.sin(p * Math.PI) * 0.45, 0, this.#poseOpts({ held: null, heldAmt: 0, sneak: 0, aim: 0 }));
      if (p >= 1) this._trans = null;
      if (this.time - this.lastLook > 1.2) this.#follow(v.heading + Math.PI, 1.5, dt);
      this.#placeCamera(dt, m.kind === 'car' ? (m.bus ? 2.6 : 1.3) : 1.35);
      return;
    }
    if (m.kind !== 'car') {
      if (r.parent !== v.tilt) v.tilt.add(r);
      r.position.set(m.seat[0], m.seat[1] + 0.02, m.seat[2]); r.rotation.set(0, 0, 0);
      this.phase += (v.v * dt / 1.9) * Math.PI;
      const posture = m.posture || (m.kind === 'cycle' ? 'cycle' : m.scooter ? 'scooter' : 'bike');
      // Head looks into the turn (run 294): eyes to the exit, more at speed. Sign: lean + is
      // right, headYaw + turns the head left in character space, so it goes negative.
      const spd = Math.abs(v.v), lookIn = THREE.MathUtils.clamp(v.lean, -1, 1) * (0.25 + 0.45 * Math.min(1, spd / 18));
      this.student.pose(this.phase, 0, false, this.time, posture, 0, 0,
        this.#poseOpts({ held: null, heldAmt: 0, sneak: 0, aim: 0, headYaw: -lookIn, headPitch: 0 }));
      // The rider's weight: tucked over the tank when leaning forward, sitting back for a wheelie.
      // In a turn the body hangs in with the bike at speed, but counter-leans at walking pace
      // (bike tipped in under an upright rider is how a real U-turn is ridden).
      const b = v.wt || 0;
      const counter = 1 - THREE.MathUtils.clamp((spd - 2) / 5, 0, 1); // 1 at a crawl, 0 by ~25 km/h
      const bodyRoll = THREE.MathUtils.clamp(v.lean, -1, 1) * (counter * 0.55 - (1 - counter) * 0.18);
      r.position.set(m.seat[0], m.seat[1] + 0.02 - Math.abs(b) * 0.04, m.seat[2] + b * 0.1);
      r.rotation.set(b * 0.3, 0, bodyRoll);
      this.#grip(v);
    }
    // Camera swings behind and a little into the turn (look-ahead by lean), so the exit of a
    // corner is in frame instead of the hedge you are about to meet.
    if (this.time - this.lastLook > 1.2) this.#follow(v.heading + Math.PI + (v.v < -0.5 ? Math.PI : 0) - (v.two ? THREE.MathUtils.clamp(v.lean, -1, 1) * 0.22 : 0), (v.two ? 2.2 : 1.5) + Math.abs(v.v) * (v.two ? 0.16 : 0.12), dt);
    if (v.impact > 0.3) this.shake = Math.min(1, this.shake + v.impact * 0.15);
    this.shake = Math.max(0, this.shake - dt * 3);
    this.#placeCamera(dt, m.kind === 'car' ? (m.bus ? 2.6 : 1.3) : 1.35);
  }
  /** Palms on the handlebar grips. The bars live on the steered front, so the hands follow a turn,
   *  and both the rider and the bars are under the pitched frame, so a wheelie or stoppie keeps the grip. */
  #grip(v) {
    const m = v.m, grips = barGrips(v.key);
    const comp = v.comp || 0;
    // Bars turn about the raked steering axis through the front axle (run 294); hands follow the
    // same rotation the front mesh gets, or they drift off the grips at lock.
    const rake = (m.rake ?? 25) * Math.PI / 180;
    const axis = new THREE.Vector3(0, Math.cos(rake), -Math.sin(rake));
    const pivot = new THREE.Vector3(0, m.r, m.wb / 2);
    const targets = grips.map(([px, py, pz]) => {
      const t = new THREE.Vector3(px, py + comp, pz).sub(pivot)
        .applyAxisAngle(axis, -v.steer).add(pivot);
      return t;
    });
    v.tilt.updateWorldMatrix(true, true); // parents too: v.root moved this step
    for (const t of targets) t.applyMatrix4(v.tilt.matrixWorld);
    this.gripError = this.student.hold(targets[0], targets[1]);
    this.gripTargets = targets;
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
    // A disabled player holds the vehicle (run 288): a panel, pause or
    // spectate zeroes the controls, but zero input is a coast, not a
    // stop — at 25 m/s the car rolled ~140 m in 6 s with no driver
    // while the race froze its mates and clock (run 195), then read
    // "off course" on close. Hold like a grid mate (race.js holdInput,
    // run 191): foot brake only while rolling forward too fast for
    // reverse/paddle to engage, handbrake at rest, throttle only to
    // catch a backward roll. An enabled lift-off still coasts.
    if (!on) {
      const speed = v.v ?? 0;
      this._ks = 0;
      return {
        thr: speed < -0.25 ? 0.5 : 0,
        brk: speed > 0.7 ? 1 : 0,
        rear: 1, steer: 0, lean: 0, boost: false,
      };
    }
    let thr = (k('KeyW') ? 1 : 0) + (on ? this.trig.gas + this.touch.gas : 0), brk = (k('KeyS') ? 1 : 0) + (on ? this.trig.brake + this.touch.brake : 0);
    let lean = 0;
    if (two) {
      lean = (k('ArrowUp') || k('Numpad8') ? 1 : 0) - (k('ArrowDown') || k('Numpad2') ? 1 : 0) - (on ? this.pad.y + this.touch.y : 0);
    } else {
      if (k('ArrowUp')) thr += 1; if (k('ArrowDown')) brk += 1;
      if (on) { thr += Math.max(0, -this.pad.y) + Math.max(0, -this.touch.y); brk += Math.max(0, this.pad.y) + Math.max(0, this.touch.y); }
    }
    const keyS = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0);
    const ks = this._ks ?? 0, rate = keyS === 0 || Math.sign(keyS) !== Math.sign(ks) ? (two ? 11 : 7) : (two ? 9 : 5);
    this._ks = ks + THREE.MathUtils.clamp(keyS - ks, -rate * dt, rate * dt);
    const steer = THREE.MathUtils.clamp(this._ks + (on ? this.pad.x + this.stick.x + this.touch.x : 0), -1, 1);
    const c01 = x => THREE.MathUtils.clamp(x, 0, 1);
    return { thr: c01(thr), brk: c01(brk), rear: k('Space') ? 1 : 0, steer, lean: THREE.MathUtils.clamp(lean, -1, 1), boost };
  }
  #placeCamera(dt, lift = 1.55) {
    const fp = this.view === 'first' && !(this.rag?.active && this.rag.owner === 'player');
    const slidingIn = this._trans?.dir === 'in';
    this.student.root.visible = !fp && (!(this.vehicle && this.vehicle.m.kind === 'car') || slidingIn);
    if (fp) return this.#placeEye(dt);
    const tgt = this._tgt.set(this.pos.x, this.visY + lift - this.crouch * 0.25, this.pos.z);
    // Horizontal follow is tight; height follows slower so kerbs and ground steps at
    // speed do not bounce the whole screen. The velocity feed-forward term is the exact
    // solution for a target moving linearly through the frame, so the steady-state lag
    // is speed/rate at ANY frame rate (sampling the target after the move otherwise
    // reintroduces a dt-sized lag difference between 120 Hz and 30 fps).
    const rh = this.vehicle ? 22 : 16, ry = this.vehicle ? 12 : 16;
    const kh = dampK(rh, dt), ky = dampK(ry, dt);
    const vx = this.vehicle ? this.vehicle.vx : this.vel.x;
    const vz = this.vehicle ? this.vehicle.vz : this.vel.z;
    const vy = this.vehicle ? this.vehicle.vy : this.vel.y;
    const fh = dt * (1 - kh) - kh / rh, fy = dt * (1 - ky) - ky / ry;
    this.camTarget.x += (tgt.x - this.camTarget.x) * kh + vx * fh;
    this.camTarget.z += (tgt.z - this.camTarget.z) * kh + vz * fh;
    this.camTarget.y += (tgt.y - this.camTarget.y) * ky + vy * fy;
    // Speed feel ramps in smoothly instead of toggling at a threshold.
    const spd = this.vehicle ? Math.abs(this.vehicle.v) : Math.hypot(this.vel.x, this.vel.z);
    const fast = THREE.MathUtils.clamp((spd - (this.vehicle ? 7 : 3.5)) / (this.vehicle ? 16 : 3), 0, 1);
    // Aim camera: closer, offset over the chosen shoulder (Z swaps), eased by aimAmt.
    const aimK = this.vehicle ? 0 : this.aimAmt;
    // Dense interior rows (auditorium/classroom/library single seats): the
    // wide on-foot distance put the camera rows behind, through seated
    // neighbours (students are not collision solids), and at the default
    // pitch the march's first step already touched the player's own
    // seat-back solid (top ~1.0 m + 0.22 pad vs target at 1.15), collapsing
    // the camera to 0.16 m inside the player's own body. Seated indoors the
    // camera stays close and raised — pitch floor 0.42 lifts it over the row
    // behind (1.05 m pitch, 0.12 rise: clears heads by ~0.16 m) — and the
    // march also stops for nearby students, so a standing vacated occupant
    // behind the seat pulls it in instead of being clipped through.
    // Outdoor benches keep the wide camera.
    const denseSeat = !!this.seat?.single;
    let want = THREE.MathUtils.lerp(this.dist * (1 + 0.12 * fast), 2.7, aimK);
    if (denseSeat) want = Math.min(want, 2.6);
    const shoulderOff = this.shoulder * 0.85 * aimK;
    const pitch = denseSeat ? Math.max(this.pitch, 0.42) : this.pitch;
    const dir = this._dir.set(Math.sin(this.yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(this.yaw) * Math.cos(pitch));
    const right = this._side.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    // Nearby students as camera blockers while seated indoors (prefiltered
    // once; the march then tests a handful of cylinders).
    let blockers = null;
    if (denseSeat && !this.creative && this.crowd?.list) {
      blockers = [];
      for (const q of this.crowd.list) {
        if (q.down || q.asleep) continue;
        const dx = q.x - this.pos.x, dz = q.z - this.pos.z;
        if (dx * dx + dz * dz > 9 || Math.abs(q.y - this.pos.y) > 2.2) continue;
        blockers.push(q);
      }
    }
    // March out from the target (including the shoulder offset); stop short of the first wall/ceiling/floor.
    // Creative keeps the full distance so the camera can follow you through a building.
    // Seated indoors the first 0.4 m is the player's own seat/desk solid, not
    // an obstacle to squeeze against (a wall that close still blocks from
    // 0.4 m out, pad included, so the camera never crosses it).
    const march = (dx, dz, rx, rz) => {
      if (this.creative) return want;
      for (let d = 0.15; d <= want; d += 0.05) {
        const off = shoulderOff * Math.min(1, d / Math.max(0.4, want));
        const px = this.camTarget.x + dx * d + rx * off, py = this.camTarget.y + dir.y * d, pz = this.camTarget.z + dz * d + rz * off;
        let blocked = d >= (denseSeat ? 0.4 : 0) && this.spatial.camBlocked(px, py, pz);
        if (!blocked && blockers) for (const q of blockers) {
          const top = q.y + (q.mode === 'sit' ? 1.32 : 1.8);
          if (py < top && py > q.y && (px - q.x) ** 2 + (pz - q.z) ** 2 < 0.32 ** 2) { blocked = true; break; }
        }
        if (blocked) return Math.max(0.16, d - 0.25);
      }
      return want;
    };
    let free = march(dir.x, dir.z, right.x, right.z);
    // Back-to-wall (run 300: EC spawn is 0.3 m from the Pixel Park wall, so
    // facing the featured bikes collapsed the camera to 0.16 m inside the
    // body): slide sideways along the wall instead. Candidate offsets are
    // scored by marched room minus an angle penalty, with a bonus for the
    // side already chosen so it does not flip-flop; the slide angle eases
    // and the distance is re-marched along the eased angle every frame, so
    // the camera never crosses the wall while swinging. Dense seats and
    // aiming keep their exact framing.
    let slideWant = 0;
    if (!this.creative && !denseSeat && aimK < 0.5 && (free < 1.2 || Math.abs(this._camSlideA ?? 0) > 0.02)) {
      if (free < 1.2) {
        let best = free;
        // Angles run to near-sideways: with a wall 0.3 m behind, the march
        // pad blocks every step with any toward-wall component, so only a
        // near-parallel slide along the face finds room.
        for (const a of [0.45, -0.45, 0.9, -0.9, 1.25, -1.25, 1.6, -1.6]) {
          const c = Math.cos(a), s = Math.sin(a);
          const f = march(dir.x * c + dir.z * s, -dir.x * s + dir.z * c, right.x * c + right.z * s, -right.x * s + right.z * c);
          const score = f - 1.2 * Math.abs(a) + (Math.sign(a) === Math.sign(this._camSlideA ?? 0) ? 0.3 : 0);
          if (score > best) { best = score; slideWant = a; }
        }
      }
    }
    this._camSlideA = (this._camSlideA ?? 0) + (slideWant - (this._camSlideA ?? 0)) * dampK(6, dt);
    if (Math.abs(this._camSlideA) > 0.001) {
      const c = Math.cos(this._camSlideA), s = Math.sin(this._camSlideA);
      const dx = dir.x * c + dir.z * s, dz = -dir.x * s + dir.z * c;
      const rx = right.x * c + right.z * s, rz = -right.x * s + right.z * c;
      dir.x = dx; dir.z = dz; right.x = rx; right.z = rz;
      // A near-sideways camera at full distance frames the student tiny and
      // far off-axis; pull it in as the slide angle grows.
      free = Math.min(march(dx, dz, rx, rz), Math.max(2.8, want - 2 * Math.abs(this._camSlideA)));
    }
    // Pull in instantly, ease back out. Easing in (rate 25) let a fast look-flip put the camera
    // metres through the wall behind for ~0.1 s (3.4 m penetration at 120 fps), and the 0.5 m
    // floor left it inside the wall when standing back-to-wall. The march is fine enough (0.05)
    // that following `free` down as you walk toward a wall stays smooth.
    this.distNow = free < this.distNow ? free : this.distNow + (free - this.distNow) * dampK(4, dt);
    // The shoulder offset scales with the squeezed distance, matching the marched points: applying
    // it in full put the aim camera inside the side wall of a corridor (0.85 m offset, 0.9 m wall).
    const shoulderNow = shoulderOff * Math.min(1, this.distNow / Math.max(0.4, want));
    this.camPos.copy(this.camTarget).addScaledVector(dir, this.distNow).addScaledVector(right, shoulderNow);
    if (this.shake > 0) this.#shakeOffset(0.09); // smooth noise, never per-frame random (that reads as flicker)
    this.camera.position.copy(this.camPos);
    // Look slightly past the shoulder so the student sits off-centre and the crosshair line stays clear.
    const lookSide = this.vehicle ? 0 : THREE.MathUtils.lerp(0.35, shoulderNow * 0.92, aimK);
    this.camera.lookAt(this._look.copy(this.camTarget).addScaledVector(right, lookSide));
    const fovWant = (innerHeight > innerWidth ? 72 : 55) + 6 * fast - aimK * 7;
    if (Math.abs(this.camera.fov - fovWant) > 0.01) { this.camera.fov += (fovWant - this.camera.fov) * dampK(4, dt); this.camera.updateProjectionMatrix(); }
  }
  #shakeOffset(amp) {
    const t = this.time, s = this.shake * amp;
    this.camPos.x += s * 0.5 * (Math.sin(t * 43.7) + Math.sin(t * 29.3 + 1.7));
    this.camPos.y += s * 0.5 * (Math.sin(t * 37.1 + 0.6) + Math.sin(t * 23.9 + 2.9));
    this.camPos.z += s * 0.5 * (Math.sin(t * 31.3 + 4.1) + Math.sin(t * 19.7 + 0.3));
  }
  /** First person: the camera is the student's eyes, or the driver's seat; it looks the way the mouse points. */
  #placeEye(dt) {
    const v = this.vehicle, cam = this.camera;
    // In a vehicle the head pitches and rolls part-way with the machine (a rider counter-rolls,
    // but not fully): tilt.rotation.x is pitch-wh, so a wheelie lifts the gaze, and the horizon
    // banks into a lean. The eye anchor itself rides the tilt frame below, so the bars/bonnet
    // stay put in frame instead of swinging around a world-fixed camera (eye was 1.0 m from
    // the head at 0.67 rad lean, 0.69 m in a 0.43 rad wheelie).
    const effPitch = v ? this.pitch + (v.pitch - (v.wh || 0)) * (v.two ? 0.45 : 0.6) : this.pitch;
    const look = this._look.set(-Math.sin(this.yaw) * Math.cos(effPitch), -Math.sin(effPitch), -Math.cos(this.yaw) * Math.cos(effPitch));
    if (v) {
      // The bus: the driver's seat behind the big windscreen. Cars: a hood camera just ahead of the windscreen,
      // with the bonnet in view (the cars have no modelled cabin yet). Two wheels: the rider's eyes over the bars
      // (head sits ~0.62 above and 0.18 ahead of the seat root in tilt space, measured per posture).
      const m = v.m, [sx, sy, sz] = m.seat ?? [0, 0.6, 0];
      // Head in tilt space, measured per posture (sport/cycle tuck further forward), plus the
      // rider weight shift: sitting back for a wheelie moves the head ~0.15 m back, tucking
      // forward ~0.17 m forward and 0.08 down.
      const wt = v.wt || 0;
      let lx = sx, up = sy + (m.posture === 'sport' ? 0.54 : m.kind === 'cycle' ? 0.56 : 0.62) + (wt > 0 ? -0.08 * wt : 0.02 * wt);
      let lz = sz + (m.posture === 'sport' ? 0.34 : m.kind === 'cycle' ? 0.32 : 0.2) + wt * 0.16;
      if (m.bus) { up = sy + 0.7; lz = sz; }
      else if (m.kind === 'car') { lx = 0; up = (m.hcg ?? 0.55) + 0.62; lz = m.len / 2 - 0.55; }
      v.tilt.updateMatrixWorld(true);
      this.camPos.copy(v.tilt.localToWorld(this._eye.set(lx, up, lz)));
    } else {
      const bob = Math.hypot(this.vel.x, this.vel.z) > 0.3 && this.grounded ? Math.abs(Math.sin(this.phase)) * 0.035 * (0.6 + this.gait) : 0;
      const eye = this.seat ? 1.15 : this.swimming ? 0.98 : 1.62 - this.crouch * 0.45 - this.sneak * 0.52;
      this.camPos.set(this.pos.x, this.visY + eye + bob, this.pos.z).addScaledVector(this._dir.copy(look).setY(0).normalize(), 0.12);
      if (this.aimAmt > 0.01) { // slight shoulder shift even in first person
        this.camPos.x += Math.cos(this.yaw) * this.shoulder * 0.18 * this.aimAmt;
        this.camPos.z += -Math.sin(this.yaw) * this.shoulder * 0.18 * this.aimAmt;
      }
    }
    this.camTarget.copy(this.camPos);
    if (this.shake > 0) this.#shakeOffset(0.045);
    cam.position.copy(this.camPos);
    cam.lookAt(this._tgt.copy(this.camPos).add(look));
    if (v) cam.rotateZ(-(v.two ? v.lean : v.roll) * (v.two ? 0.55 : 0.6)); // horizon banks with the machine
    const spd = v ? Math.abs(v.v) : Math.hypot(this.vel.x, this.vel.z);
    const fast = THREE.MathUtils.clamp((spd - (v ? 7 : 3.5)) / (v ? 16 : 3), 0, 1);
    const fovWant = (innerHeight > innerWidth ? 80 : 70) + 5 * fast;
    if (Math.abs(cam.fov - fovWant) > 0.01) { cam.fov += (fovWant - cam.fov) * dampK(4, dt); cam.updateProjectionMatrix(); }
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
    this.#cancelMotion(); this.stopAct();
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
