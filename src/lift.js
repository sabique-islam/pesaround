import * as THREE from 'three';
import { slabPts, boxPts } from './physics/collide.js';

// One lift car per shaft baked into the interiors. E at the door calls it; E inside sends it
// up a floor (Shift+E sends it down). The car is the only floor in the shaft, so the doors
// stay shut on every storey the car is not at.
export class Lifts {
  constructor(scene, spatial, lifts = []) {
    this.spatial = spatial;
    this.list = [];
    const mat = new THREE.MeshLambertMaterial({ color: '#d5cfc4' });
    const steel = new THREE.MeshLambertMaterial({ color: '#6e7378' });
    for (const L of lifts) {
      const rot = L.rot ?? 0;
      const pts = boxPts(L.x, L.z, L.hw * 2, L.hd * 2, rot);
      const y = L.ys[0];
      const solid = spatial.cw.add(pts, y - 0.06, y);
      const opening = L.door;
      const doorPts = slabPts(opening[0], opening[1], 0.14);
      const door = L.ys.map((fy, i) => (i === 0 ? null : spatial.cw.add(doorPts, fy + 0.02, fy + 2.15)));
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(L.hw * 2, 0.08, L.hd * 2), mat);
      mesh.position.set(L.x, y - 0.04, L.z); mesh.rotation.y = rot;
      for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.05, 0.06), steel);
        post.position.set(dx * (L.hw - 0.06), 1.02, dz * (L.hd - 0.06));
        mesh.add(post);
      }
      mesh.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      scene.add(mesh);
      this.list.push({ ...L, rot, cos: Math.cos(rot), sin: Math.sin(rot), y, target: 0, solid, pts, door, doorPts, opening, mesh });
    }
  }
  #floor(L, y) {
    let i = 0, best = Infinity;
    L.ys.forEach((fy, k) => { const d = Math.abs(fy - y); if (d < best) { best = d; i = k; } });
    return best < 1.5 ? i : -1;
  }
  #inside(L, p) {
    const dx = p.x - L.x, dz = p.z - L.z, u = dx * L.cos - dz * L.sin, v = dx * L.sin + dz * L.cos;
    return Math.abs(u) < L.hw - 0.08 && Math.abs(v) < L.hd - 0.08;
  }
  #atDoor(L, p) {
    const [a, b] = L.opening;
    return Math.hypot(p.x - (a[0] + b[0]) / 2, p.z - (a[1] + b[1]) / 2) < 1.7;
  }
  near(p) {
    for (const L of this.list) {
      if (this.#floor(L, p.y) < 0) continue;
      if (this.#inside(L, p) || this.#atDoor(L, p)) return L;
    }
    return null;
  }
  /** @returns {boolean} true when the key was used on a lift. */
  interact(p, down) {
    const L = this.near(p); if (!L) return false;
    const here = this.#floor(L, p.y); if (here < 0) return false;
    // E at the door only calls the car; it used to send the empty car up a floor
    // when it was already here, leaving the student on the landing. Inside, E
    // goes up and Shift+E down, clamped: the top floor does not wrap to ground.
    if (this.#inside(L, p)) L.target = Math.max(0, Math.min(L.ys.length - 1, here + (down ? -1 : 1)));
    else L.target = here;
    return true;
  }
  label(p) {
    const L = this.near(p); if (!L) return '';
    const here = this.#floor(L, p.y);
    const names = ['G', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11'];
    const car = this.#floor(L, L.y);
    const moving = Math.abs(L.y - L.ys[L.target]) > 0.08;
    if (moving) return `Lift to ${names[L.target] ?? L.target}`;
    if (car !== here) return `Lift · ${names[here] ?? here} · call`;
    return this.#inside(L, p) ? `Lift · ${names[here] ?? here}` : `Lift here · walk in`;
  }
  update(dt, player) {
    for (const L of this.list) {
      const goal = L.ys[L.target], was = L.y;
      if (Math.abs(goal - was) > 0.008) L.y += Math.sign(goal - was) * Math.min(Math.abs(goal - was), 2.2 * dt);
      if (L.y !== was) {
        this.spatial.cw.update(L.solid, L.pts, L.y - 0.06, L.y);
        L.mesh.position.y = L.y - 0.04;
        if (player && this.#inside(L, player.pos) && Math.abs(player.pos.y - was) < 1.4) player.pos.y += L.y - was;
      }
      L.ys.forEach((fy, i) => {
        const open = Math.abs(L.y - fy) < 0.4;
        if (open && L.door[i]) { this.spatial.cw.remove(L.door[i]); L.door[i] = null; }
        else if (!open && !L.door[i]) L.door[i] = this.spatial.cw.add(L.doorPts, fy + 0.02, fy + 2.15);
      });
    }
  }
}
