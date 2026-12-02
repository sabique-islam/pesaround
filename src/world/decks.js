import * as THREE from 'three';

/** Elevated decks on piers: the Electronic City Elevated Expressway and the Yellow Line metro viaduct. */
export function buildDecks(world, heightAt, phys) {
  const pos = [], nor = [], colr = [];
  const c = new THREE.Color();
  const push = (p, n, hex) => { c.set(hex); pos.push(...p); nor.push(...n); colr.push(c.r, c.g, c.b); };
  const quad = (a, b, cc, d, n, hex) => { for (const v of [a, b, cc, a, cc, d]) push(v, n, hex); };
  const box = (x, z, hw, hd, ya, yb, hex, ang = 0) => {
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const P = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([u, v]) => [x + u * ca - v * sa, z + u * sa + v * ca]);
    phys?.push([P, ya, yb]);
    for (let i = 0; i < 4; i++) { const p = P[i], q = P[(i + 1) % 4]; const dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz); quad([p[0], ya, p[1]], [p[0], yb, p[1]], [q[0], yb, q[1]], [q[0], ya, q[1]], [dz / L, 0, -dx / L], hex); }
  };
  for (const d of world.decks) {
    const pts = d.pts; if (pts.length < 2) continue;
    const hw = d.w / 2, depth = d.kind === 'rail' ? 2.2 : 1.7;
    const top = d.kind === 'rail' ? '#8e8b86' : '#575656', side = '#bdb6aa', under = '#8f897f';
    // Smooth deck level: terrain under the line plus the deck height, low-passed so the deck doesn't ripple.
    const ys = pts.map(([x, z]) => heightAt(x, z) + d.y);
    const sm = ys.map((_, i) => (ys[Math.max(0, i - 1)] + ys[i] * 2 + ys[Math.min(ys.length - 1, i + 1)]) / 4);
    const L = [], R = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      L.push([p[0] + dz * hw, p[1] - dx * hw]); R.push([p[0] - dz * hw, p[1] + dx * hw]);
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const y0 = sm[i], y1 = sm[i + 1];
      const l0 = [L[i][0], y0, L[i][1]], l1 = [L[i + 1][0], y1, L[i + 1][1]], r0 = [R[i][0], y0, R[i][1]], r1 = [R[i + 1][0], y1, R[i + 1][1]];
      const dx = pts[i + 1][0] - pts[i][0], dz = pts[i + 1][1] - pts[i][1], l = Math.hypot(dx, dz) || 1;
      const nl = [dz / l, 0, -dx / l], nr = [-dz / l, 0, dx / l];
      const lo = (v, y) => [v[0], y - depth, v[2]];
      quad(l0, r0, r1, l1, [0, 1, 0], top);
      // Deck segment: slab under the running surface (top at the lower end so it never pokes through) + parapets.
      phys?.push([[L[i], R[i], R[i + 1], L[i + 1]], Math.min(y0, y1) - depth, Math.min(y0, y1)]);
      quad(r0, lo(r0, y0), lo(r1, y1), r1, nr, side);
      quad(l0, l1, lo(l1, y1), lo(l0, y0), nl, side);
      quad(lo(l0, y0), lo(l1, y1), lo(r1, y1), lo(r0, y0), [0, -1, 0], under);
      // Crash barriers / parapets.
      const ph = d.kind === 'rail' ? 1.4 : 0.9, t = 0.25;
      quad(r0, [r0[0], y0 + ph, r0[2]], [r1[0], y1 + ph, r1[2]], r1, nl, side);
      quad(l1, [l1[0], y1 + ph, l1[2]], [l0[0], y0 + ph, l0[2]], l0, nr, side);
      quad([r0[0], y0 + ph, r0[2]], [r0[0] + (dz / l) * t, y0 + ph, r0[2] - (dx / l) * t], [r1[0] + (dz / l) * t, y1 + ph, r1[2] - (dx / l) * t], [r1[0], y1 + ph, r1[2]], [0, 1, 0], side);
      if (phys) { const ym = Math.min(y0, y1); phys.push([[R[i], R[i + 1], [R[i + 1][0] + (dz / l) * t, R[i + 1][1] - (dx / l) * t], [R[i][0] + (dz / l) * t, R[i][1] - (dx / l) * t]], ym, Math.max(y0, y1) + ph], [[L[i], L[i + 1], [L[i + 1][0] - (dz / l) * t, L[i + 1][1] + (dx / l) * t], [L[i][0] - (dz / l) * t, L[i][1] + (dx / l) * t]], ym, Math.max(y0, y1) + ph]); }
    }
    // Piers every ~32 m along the line. A pier that would stand in a ground road or a building
    // slides along the deck, then sideways; if nowhere is clear, that pier is left out.
    const pierBlocked = (x, z) => {
      for (const r of world.roads) {
        if (/footway|path|steps|cycleway/.test(r.kind)) continue;
        for (let k = 1; k < r.pts.length; k++) {
          const p = r.pts[k - 1], q = r.pts[k], dx = q[0] - p[0], dz = q[1] - p[1], l = dx * dx + dz * dz || 1;
          let u = ((x - p[0]) * dx + (z - p[1]) * dz) / l; u = u < 0 ? 0 : u > 1 ? 1 : u;
          if (Math.hypot(x - p[0] - dx * u, z - p[1] - dz * u) < r.w / 2 + 0.7) return true;
        }
      }
      for (const b of world.buildings) {
        let c = false;
        for (let i = 0, j = b.pts.length - 1; i < b.pts.length; j = i++) {
          const [xi, zi] = b.pts[i], [xj, zj] = b.pts[j];
          if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
        }
        if (c) return true;
      }
      return false;
    };
    let acc = 16;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], seg = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const ux = (b[0] - a[0]) / (seg || 1), uz = (b[1] - a[1]) / (seg || 1);
      while (acc < seg) {
        let x = a[0] + (b[0] - a[0]) * (acc / seg), z = a[1] + (b[1] - a[1]) * (acc / seg);
        if (pierBlocked(x, z)) {
          let found = null;
          along: for (const dir of [1, -1]) for (const s of [5, 10, 15]) {
            const xx = x + ux * dir * s, zz = z + uz * dir * s;
            if (!pierBlocked(xx, zz)) { found = [xx, zz]; break along; }
          }
          if (!found) side: for (const side of [1, -1]) for (const s of [2.5, 4.5, 7]) {
            const xx = x + uz * side * s, zz = z - ux * side * s;
            if (!pierBlocked(xx, zz)) { found = [xx, zz]; break side; }
          }
          if (!found) { acc += 32; continue; }
          x = found[0]; z = found[1];
        }
        const g = heightAt(x, z) - 0.5, y = sm[i] + (sm[i + 1] - sm[i]) * (acc / seg) - depth;
        if (d.kind === 'rail') { box(x, z, 0.9, 0.9, g, y - 1.2, '#c4bdb1', ang); box(x, z, 1.0, hw * 0.75, y - 1.2, y, '#b9b2a6', ang); }
        else { box(x, z, 0.8, Math.min(hw * 0.45, 3), g, y, '#c4bdb1', ang); box(x, z, 1.0, hw * 0.85, y - 1.0, y, '#b9b2a6', ang); }
        acc += 32;
      }
      acc -= seg;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  m.castShadow = m.receiveShadow = true; m.name = 'decks';
  return m;
}
