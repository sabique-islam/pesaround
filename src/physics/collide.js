// Collision world: every solid is a vertical prism (a 2D polygon extruded from y0 to y1). Everything in the campus
// is built from extrusions, and each renderer registers exactly the prisms it draws, so collision matches what is on
// screen. Queries: ground height, ceiling, circle push-out with contact normals, point/sphere tests for the camera.

/** Corners of a w x d box centred at (x, z) and turned by rot, exactly as the renderers place boxes. */
export function boxPts(x, z, w, d, rot = 0) {
  const c = Math.cos(rot), s = Math.sin(rot), P = (u, v) => [x + u * c + v * s, z - u * s + v * c];
  return [P(-w / 2, -d / 2), P(w / 2, -d / 2), P(w / 2, d / 2), P(-w / 2, d / 2)];
}
/** A wall slab between a and b, thickness t centred on the line (or offset to one side with side = +-1). */
export function slabPts(a, b, t, side = 0) {
  const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1, nx = dz / L, nz = -dx / L;
  const o0 = side === 0 ? -t / 2 : side > 0 ? 0 : -t, o1 = o0 + t;
  return [[a[0] + nx * o0, a[1] + nz * o0], [b[0] + nx * o0, b[1] + nz * o0], [b[0] + nx * o1, b[1] + nz * o1], [a[0] + nx * o1, a[1] + nz * o1]];
}
export function circlePts(x, z, r, seg = 8) {
  const out = []; for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2; out.push([x + Math.cos(a) * r, z + Math.sin(a) * r]); }
  return out;
}

function makeSolid(pts, y0, y1, kind, data, holes) {
  // Counter-clockwise in the shoelace sense used everywhere else, so (dz, -dx) of each edge points outward.
  // Hole rings (a courtyard inside the outline, run 245) run the other way, so their edge normals point
  // into the courtyard — outward from the solid — and probe's even-odd count leaves the courtyard open.
  const orientRing = (ring, flip) => {
    let a = 0; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    return (a < 0) !== flip ? [...ring].reverse() : ring;
  };
  const rings = [orientRing(pts, false), ...(holes ?? []).filter(h => h.length > 2).map(h => orientRing(h, true))];
  const n = rings.reduce((s, r) => s + r.length, 0), e = new Float64Array(n * 6);
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, k = 0;
  for (const ring of rings) for (let i = 0; i < ring.length; i++, k++) {
    const p = ring[i], q = ring[(i + 1) % ring.length], dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz) || 1e-9;
    e.set([p[0], p[1], q[0], q[1], dz / L, -dx / L], k * 6);
    if (p[0] < x0) x0 = p[0]; if (p[1] < z0) z0 = p[1]; if (p[0] > x1) x1 = p[0]; if (p[1] > z1) z1 = p[1];
  }
  return { e, n, y0: Math.min(y0, y1), y1: Math.max(y0, y1), bb: [x0, z0, x1, z1], kind, data, keys: null };
}

// Probe result scratch (no allocation in hot loops).
const PR = { inside: false, d: 0, cx: 0, cz: 0, nx: 0, nz: 0 };
function probe(s, x, z) {
  const e = s.e; let inside = false, best = Infinity;
  for (let i = 0; i < s.n; i++) {
    const o = i * 6, ax = e[o], az = e[o + 1], bx = e[o + 2], bz = e[o + 3];
    if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
    const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz;
    let t = l ? ((x - ax) * dx + (z - az) * dz) / l : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const cx = ax + t * dx, cz = az + t * dz, d = (x - cx) * (x - cx) + (z - cz) * (z - cz);
    if (d < best) { best = d; PR.cx = cx; PR.cz = cz; PR.nx = e[o + 4]; PR.nz = e[o + 5]; }
  }
  PR.inside = inside; PR.d = Math.sqrt(best);
  return PR;
}
const EMPTY = [];

export class CollisionWorld {
  /** heightAt: terrain height; cell: grid size; margin: largest query radius served by a single cell lookup. */
  constructor(heightAt, cell = 8, margin = 1.3) { this.heightAt = heightAt; this.cell = cell; this.margin = margin; this.grid = new Map(); this.count = 0; }
  #key(gx, gz) { return gx * 100003 + gz; }
  add(pts, y0, y1, kind = 'solid', data, holes) { const s = makeSolid(pts, y0, y1, kind, data, holes); this.#insert(s); return s; }
  #insert(s) {
    const c = this.cell, m = this.margin, [x0, z0, x1, z1] = s.bb; s.keys = [];
    for (let gz = Math.floor((z0 - m) / c); gz <= Math.floor((z1 + m) / c); gz++) for (let gx = Math.floor((x0 - m) / c); gx <= Math.floor((x1 + m) / c); gx++) {
      const k = this.#key(gx, gz); let a = this.grid.get(k); if (!a) this.grid.set(k, (a = [])); a.push(s); s.keys.push(k);
    }
    this.count++;
  }
  remove(s) {
    if (!s?.keys) return;
    for (const k of s.keys) { const a = this.grid.get(k); if (!a) continue; const i = a.indexOf(s); if (i >= 0) { a[i] = a[a.length - 1]; a.pop(); } }
    s.keys = null; this.count--;
  }
  /** Re-shape a solid in place (dynamic things like a parked-again vehicle). */
  update(s, pts, y0, y1) { this.remove(s); const t = makeSolid(pts, y0, y1, s.kind, s.data); Object.assign(s, t); this.#insert(s); return s; }
  at(x, z) { return this.grid.get(this.#key(Math.floor(x / this.cell), Math.floor(z / this.cell))) ?? EMPTY; }

  /** Highest surface (terrain or a solid's top) under (x, z) whose height is <= maxY. r: support radius (feet). */
  groundAt(x, z, maxY, r = 0.18) {
    let g = this.heightAt(x, z);
    for (const s of this.at(x, z)) {
      if (s.y1 <= g || s.y1 > maxY + 1e-4 || s.kind === 'ghost') continue;
      const b = s.bb; if (x < b[0] - r || x > b[2] + r || z < b[1] - r || z > b[3] + r) continue;
      const p = probe(s, x, z); if (p.inside || p.d < r) g = s.y1;
    }
    return g;
  }
  /** Lowest underside above y over (x, z), or Infinity. */
  ceilingAt(x, z, y, r = 0.2) {
    let c = Infinity;
    for (const s of this.at(x, z)) {
      if (s.y0 < y || s.y0 >= c || s.kind === 'ghost' || s.kind === 'tread') continue;
      const b = s.bb; if (x < b[0] - r || x > b[2] + r || z < b[1] - r || z > b[3] + r) continue;
      const p = probe(s, x, z); if (p.inside || p.d < r) c = s.y0;
    }
    return c;
  }
  /**
   * Push a circle (centre pos.x/pos.z, radius r) out of every solid overlapping the vertical band [yLow, yHigh].
   * Mutates pos; appends unit contact normals to `normals` (if given). ignore: a solid tag (data.id) to skip.
   * Returns the total distance pushed.
   */
  collideCircle(pos, r, yLow, yHigh, ignore, normals) {
    let total = 0;
    for (let iter = 0; iter < 4; iter++) {
      let moved = false;
      for (const s of this.at(pos.x, pos.z)) {
        if (s.y1 <= yLow || s.y0 >= yHigh || s.kind === 'ghost' || (ignore && s.data?.id === ignore)) continue;
        const b = s.bb; if (pos.x < b[0] - r || pos.x > b[2] + r || pos.z < b[1] - r || pos.z > b[3] + r) continue;
        const p = probe(s, pos.x, pos.z);
        let nx, nz, push;
        if (p.inside) { nx = p.nx; nz = p.nz; push = p.d + r; }
        else if (p.d < r) { if (p.d > 1e-6) { nx = (pos.x - p.cx) / p.d; nz = (pos.z - p.cz) / p.d; } else { nx = p.nx; nz = p.nz; } push = r - p.d; }
        else continue;
        pos.x += nx * push; pos.z += nz * push; total += push; moved = true;
        if (normals) normals.push(nx, nz);
      }
      if (!moved) break;
    }
    return total;
  }
  /** Is the point inside a solid (grown by pad) or under the terrain? */
  pointBlocked(x, y, z, pad = 0) {
    if (y < this.heightAt(x, z) + pad) return true;
    for (const s of this.at(x, z)) {
      if (y <= s.y0 - pad || y >= s.y1 + pad || s.kind === 'ghost') continue;
      const b = s.bb; if (x < b[0] - pad || x > b[2] + pad || z < b[1] - pad || z > b[3] + pad) continue;
      const p = probe(s, x, z); if (p.inside || p.d < pad) return true;
    }
    return false;
  }
  /** The solid containing the point (no padding), or null. */
  solidAt(x, y, z) {
    for (const s of this.at(x, z)) {
      if (y <= s.y0 || y >= s.y1 || s.kind === 'ghost') continue;
      const b = s.bb; if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue;
      if (probe(s, x, z).inside) return s;
    }
    return null;
  }
}
