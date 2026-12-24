import * as THREE from 'three';
import { mouseCaptured, captureDelta } from './capture.js';

/**
 * Spectator: a free camera with no collision that can go anywhere (through walls, into rooms, up over the roofs).
 * WASD / arrows fly where you look, Space / E up, C / Q / Ctrl down, Shift for speed, the wheel scales the base
 * speed, and the mouse looks around (drag on touch). On touch: the stick flies, the up/down buttons climb and sink.
 */
export class Spectator {
  constructor(camera, dom) {
    this.camera = camera; this.enabled = false;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0; this.base = 12; this.keys = new Set(); this.stick = { x: 0, y: 0 }; this.lift = 0; this.sens = 1;
    addEventListener('keydown', e => { if (this.enabled && !['INPUT', 'BUTTON'].includes(e.target?.tagName)) { this.keys.add(e.code); if (e.code === 'Space') e.preventDefault(); } });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    const look = (dx, dy, touch) => {
      const k = (touch ? 0.005 : 0.004) * this.sens;
      this.yaw -= dx * k; this.pitch = THREE.MathUtils.clamp(this.pitch - dy * k, -1.5, 1.5);
    };
    let drag = null;
    const pointerDown = e => {
      const overlay = e.pointerType === 'mouse' && e.target?.closest?.('.tc') && !e.target.closest('button');
      if (!this.enabled || drag || (e.target !== dom && !overlay) || document.pointerLockElement) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch' };
      try { dom.setPointerCapture(e.pointerId); } catch { /* overlay target */ }
    };
    dom.addEventListener('pointerdown', pointerDown);
    document.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.target !== dom) pointerDown(e); });
    const pointerMove = e => {
      if (!this.enabled || !drag || e.pointerId !== drag.id || document.pointerLockElement) return;
      if (mouseCaptured() && !drag.touch) { drag.x = e.clientX; drag.y = e.clientY; return; } // free look owns it
      look(e.clientX - drag.x, e.clientY - drag.y, drag.touch); drag.x = e.clientX; drag.y = e.clientY;
    };
    dom.addEventListener('pointermove', pointerMove);
    addEventListener('pointermove', pointerMove);
    document.addEventListener('mousemove', e => {
      if (!this.enabled) return;
      if (document.pointerLockElement === dom) {
        if (e.movementX || e.movementY) look(e.movementX, e.movementY, false);
        return;
      }
      const d = captureDelta(e); // iPad fallback capture, as in player.js
      if (d && (d[0] || d[1])) look(d[0], d[1], false);
    });
    const end = e => { if (drag && e.pointerId === drag.id) drag = null; };
    dom.addEventListener('pointerup', end); dom.addEventListener('pointercancel', end);
    addEventListener('pointerup', end); addEventListener('pointercancel', end);
    dom.addEventListener('wheel', e => { if (this.enabled) this.base = THREE.MathUtils.clamp(this.base * (e.deltaY > 0 ? 0.85 : 1.18), 1, 150); }, { passive: true });
  }
  /** Start from wherever the camera is now, looking the same way. */
  enter() {
    this.enabled = true; this.pos.copy(this.camera.position); this.vel.set(0, 0, 0); this.keys.clear();
    const d = new THREE.Vector3(); this.camera.getWorldDirection(d);
    this.yaw = Math.atan2(-d.x, -d.z); this.pitch = Math.asin(THREE.MathUtils.clamp(d.y, -1, 1));
  }
  exit() { this.enabled = false; this.keys.clear(); this.vel.set(0, 0, 0); }
  forward(out = new THREE.Vector3()) { return out.set(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch)); }
  update(dt) {
    const k = this.keys;
    let f = 0, s = 0, u = this.lift;
    if (k.has('KeyW') || k.has('ArrowUp')) f += 1; if (k.has('KeyS') || k.has('ArrowDown')) f -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) s += 1; if (k.has('KeyA') || k.has('ArrowLeft')) s -= 1;
    if (k.has('Space') || k.has('KeyE')) u += 1; if (k.has('KeyC') || k.has('KeyQ') || k.has('ControlLeft') || k.has('ControlRight')) u -= 1;
    f -= this.stick.y; s += this.stick.x;
    const speed = this.base * (k.has('ShiftLeft') || k.has('ShiftRight') ? 4 : 1);
    const fw = this.forward(), right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const want = new THREE.Vector3().addScaledVector(fw, f).addScaledVector(right, s).addScaledVector(new THREE.Vector3(0, 1, 0), u);
    if (want.lengthSq() > 1) want.normalize();
    want.multiplyScalar(speed);
    // Smooth, weighty glide: ease toward the wanted velocity. Exponential damping, not dt*k:
    // the lerp factor's time constant drifted with frame rate (2 s of W ended 0.2 m apart
    // at 30 vs 120 fps).
    this.vel.lerp(want, 1 - Math.exp(-6 * dt));
    this.pos.addScaledVector(this.vel, dt);
    this.pos.y = THREE.MathUtils.clamp(this.pos.y, -20, 1500);
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.pos.clone().add(fw));
    const fovWant = innerHeight > innerWidth ? 72 : 60;
    if (Math.abs(this.camera.fov - fovWant) > 0.05) { this.camera.fov += (fovWant - this.camera.fov) * (1 - Math.exp(-4 * dt)); this.camera.updateProjectionMatrix(); }
  }
  get speed() { return this.vel.length(); }
}
