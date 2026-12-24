// World queries for gameplay: the collision world (built from exactly what the renderers drew) plus "where am I"
// for the place banner and the map.
import { CollisionWorld, circlePts } from '../physics/collide.js';

const pointInPoly = (x, z, pts) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const xi = pts[i][0], zi = pts[i][1], xj = pts[j][0], zj = pts[j][1]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
const polyArea = pts => { let a = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1]; return Math.abs(a / 2); };
const bbox = pts => { let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; for (const [x, z] of pts) { if (x < x0) x0 = x; if (z < z0) z0 = z; if (x > x1) x1 = x; if (z > z1) z1 = z; } return [x0, z0, x1, z1]; };

export class Spatial {
  /** phys: [[pts | [x, z, r], y0, y1], ...] collected from the renderers. */
  constructor(world, heightAt, phys) {
    this.world = world; this.heightAt = heightAt;
    this.cw = new CollisionWorld(heightAt);
    for (const [shape, y0, y1, kind] of phys) this.addSolid(shape, y0, y1, kind);
    this.#grip(world);
    this.places = new Map();
    this.placeArea = world.places.map(p => polyArea(p.pts));
    world.places.forEach((p, pi) => {
      const [x0, z0, x1, z1] = bbox(p.pts);
      for (let gz = Math.floor(z0 / 32); gz <= Math.floor(z1 / 32); gz++) for (let gx = Math.floor(x0 / 32); gx <= Math.floor(x1 / 32); gx++) {
        const k = gx * 100003 + gz; if (!this.places.has(k)) this.places.set(k, []); this.places.get(k).push(pi);
      }
    });
  }
  /** A solid that arrived after construction (a building, tree or room streamed in as the player approaches). */
  addSolid(shape, y0, y1, kind) {
    const pts = typeof shape[0] === 'number' ? circlePts(shape[0], shape[1], shape[2], 8) : shape;
    return pts.length >= 3 && y1 > y0 ? this.cw.add(pts, y0, y1, kind ?? 'solid') : null;
  }
  /** Re-shape / drop a solid handed out by addSolid (a growing tree trunk). */
  updateSolid(handle, shape, y0, y1) {
    if (!handle) return null;
    const pts = typeof shape[0] === 'number' ? circlePts(shape[0], shape[1], shape[2], 8) : shape;
    return this.cw.update(handle, pts, y0, y1);
  }
  removeSolid(handle) { if (handle) this.cw.remove(handle); }
  /** Highest walkable surface under (x, z) at or below maxY (default: just above the terrain, i.e. ground level). */
  groundAt(x, z, maxY = this.heightAt(x, z) + 1.2, r) { return this.cw.groundAt(x, z, maxY, r); }
  ceilingAt(x, z, y, r) { return this.cw.ceilingAt(x, z, y, r); }
  collide(pos, r, yLow, yHigh, ignore, normals) { return this.cw.collideCircle(pos, r, yLow, yHigh, ignore, normals); }
  /** Compatibility: a non-negative number when (x, y, z) is inside something solid. */
  solidAt(x, z, y) { return this.cw.solidAt(x, y, z) ? 1 : -1; }
  /** Is a camera at (x, y, z) too close to anything? */
  camBlocked(x, y, z, pad = 0.22) { return this.cw.pointBlocked(x, y, z, pad); }
  /** 1 on asphalt, lower on grass, dirt and water. */
  gripAt(x, z) {
    const G = this.grip; if (!G) return 1;
    const i = (x - G.x0) / G.cell | 0, j = (z - G.z0) / G.cell | 0;
    if (i < 0 || j < 0 || i >= G.nx || j >= G.nz) return 0.82;
    return G.g[j * G.nx + i];
  }
  /**
   * Slope as (dh/dx, dh/dz) when the ground around the foot is one surface.
   * A step or a ledge returns null so kerbs stay a step-up, not a slide.
   */
  slopeAt(x, z, y) {
    const s = 0.45, maxY = y + 0.2;
    const h = (dx, dz) => this.cw.groundAt(x + dx, z + dz, maxY, 0.15);
    const h0 = h(0, 0), xp = h(s, 0), xn = h(-s, 0), zp = h(0, s), zn = h(0, -s);
    if (Math.abs(xp - h0) > 0.34 || Math.abs(xn - h0) > 0.34 || Math.abs(zp - h0) > 0.34 || Math.abs(zn - h0) > 0.34) return null;
    const gx = (xp - xn) / (2 * s), gz = (zp - zn) / (2 * s);
    if (gx * gx + gz * gz < 0.0016) return null;
    return [gx, gz];
  }
  #grip(world) {
    const [x0, z0, x1, z1] = world.bounds, cell = 6;
    const nx = Math.max(1, Math.ceil((x1 - x0) / cell)), nz = Math.max(1, Math.ceil((z1 - z0) / cell));
    const g = new Float32Array(nx * nz).fill(0.82);
    const set = (x, z, mu) => {
      const i = (x - x0) / cell | 0, j = (z - z0) / cell | 0;
      if (i < 0 || j < 0 || i >= nx || j >= nz) return;
      g[j * nx + i] = mu;
    };
    const AREA = { grass: 0.84, scrub: 0.8, wood: 0.78, wetland: 0.7, field: 0.8, farm: 0.78, bare: 0.68, spoil: 0.68, water: 0.4, pool: 0.35, parking: 0.98, pave: 0.96, court: 0.97, bball: 0.97, urban: 0.9, plaza: 0.95 };
    for (const a of world.areas ?? []) {
      const mu = AREA[a.kind]; if (mu == null || !a.pts) continue;
      let ax0 = Infinity, az0 = Infinity, ax1 = -Infinity, az1 = -Infinity;
      for (const [x, z] of a.pts) { if (x < ax0) ax0 = x; if (z < az0) az0 = z; if (x > ax1) ax1 = x; if (z > az1) az1 = z; }
      for (let z = az0; z <= az1; z += cell) for (let x = ax0; x <= ax1; x += cell) if (pointInPoly(x, z, a.pts)) set(x, z, mu);
    }
    for (const r of world.roads ?? []) {
      const foot = /footway|path|steps|cycleway/.test(r.kind ?? '');
      const mu = r.unpaved || r.kind === 'track' ? 0.66 : foot ? 0.9 : 1;
      const pts = r.pts ?? [];
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
        const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1, px = -dz / L, pz = dx / L;
        const n = Math.max(1, Math.ceil(L / (cell * 0.5))), hw = (r.w || 3) / 2 + 0.4;
        for (let k = 0; k <= n; k++) {
          const x = ax + dx * k / n, z = az + dz * k / n;
          for (let o = -hw; o <= hw; o += cell * 0.5) set(x + px * o, z + pz * o, mu);
        }
      }
    }
    this.grip = { x0, z0, cell, nx, nz, g };
  }
  placeAt(x, z) {
    const list = this.places.get(Math.floor(x / 32) * 100003 + Math.floor(z / 32));
    let best = -1, bestA = Infinity;
    if (list) for (const pi of list) { const a = this.placeArea[pi]; if (a < bestA && pointInPoly(x, z, this.world.places[pi].pts)) { best = pi; bestA = a; } }
    return best;
  }
  inPlace(pi, x, z) { return pointInPoly(x, z, this.world.places[pi].pts); }
}
