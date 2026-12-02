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
    for (const [shape, y0, y1] of phys) this.addSolid(shape, y0, y1);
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
  addSolid(shape, y0, y1) {
    const pts = typeof shape[0] === 'number' ? circlePts(shape[0], shape[1], shape[2], 8) : shape;
    if (pts.length >= 3 && y1 > y0) this.cw.add(pts, y0, y1);
  }
  /** Highest walkable surface under (x, z) at or below maxY (default: just above the terrain, i.e. ground level). */
  groundAt(x, z, maxY = this.heightAt(x, z) + 1.2, r) { return this.cw.groundAt(x, z, maxY, r); }
  ceilingAt(x, z, y, r) { return this.cw.ceilingAt(x, z, y, r); }
  collide(pos, r, yLow, yHigh, ignore, normals) { return this.cw.collideCircle(pos, r, yLow, yHigh, ignore, normals); }
  /** Compatibility: a non-negative number when (x, y, z) is inside something solid. */
  solidAt(x, z, y) { return this.cw.solidAt(x, y, z) ? 1 : -1; }
  /** Is a camera at (x, y, z) too close to anything? */
  camBlocked(x, y, z, pad = 0.22) { return this.cw.pointBlocked(x, y, z, pad); }
  placeAt(x, z) {
    const list = this.places.get(Math.floor(x / 32) * 100003 + Math.floor(z / 32));
    let best = -1, bestA = Infinity;
    if (list) for (const pi of list) { const a = this.placeArea[pi]; if (a < bestA && pointInPoly(x, z, this.world.places[pi].pts)) { best = pi; bestA = a; } }
    return best;
  }
  inPlace(pi, x, z) { return pointInPoly(x, z, this.world.places[pi].pts); }
}
