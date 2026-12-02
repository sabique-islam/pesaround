// 2D geometry helpers in local metres ([x, z] points). Shared by the bake steps.
export const r1 = v => Math.round(v * 10) / 10;
export const r2 = v => Math.round(v * 100) / 100;
export const hash = n => { let x = Number(n) | 0; x = ((x >>> 16) ^ x) * 0x45d9f3b; x = ((x >>> 16) ^ x) * 0x45d9f3b; return ((x >>> 16) ^ x) >>> 0; };
export const area = pts => { let a = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] - pts[i][0]) * (pts[j][1] + pts[i][1]); return a / 2; };
export const inside = ([x, z], pts) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, zi] = pts[i], [xj, zj] = pts[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
export const segDist = ([px, pz], [ax, az], [bx, bz]) => { const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz; let t = l ? ((px - ax) * dx + (pz - az) * dz) / l : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(px - ax - t * dx, pz - az - t * dz); };
export const polyDist = (p, pts) => { let d = Infinity; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) d = Math.min(d, segDist(p, pts[j], pts[i])); return d; };
export const bboxOf = pts => pts.reduce((b, [x, z]) => [Math.min(b[0], x), Math.min(b[1], z), Math.max(b[2], x), Math.max(b[3], z)], [Infinity, Infinity, -Infinity, -Infinity]);
export const centroid = pts => { const n = pts.length; return [pts.reduce((s, p) => s + p[0], 0) / n, pts.reduce((s, p) => s + p[1], 0) / n]; };
export function simplify(pts, eps) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let md = 0, mi = -1;
    for (let i = a + 1; i < b; i++) { const d = segDist(pts[i], pts[a], pts[b]); if (d > md) { md = d; mi = i; } }
    if (md > eps) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const deg = d => (d * Math.PI) / 180;
export function arcPoly({ c: [cx, cz], r0, r1, a0, a1, seg, inset }) {
  const out = [];
  for (let i = 0; i <= seg; i++) { const a = deg(a0 + ((a1 - a0) * i) / seg); out.push([cx + r1 * Math.cos(a), cz + r1 * Math.sin(a)]); }
  if (r0 > 0) for (let i = seg; i >= 0; i--) { const a = deg(a0 + ((a1 - a0) * i) / seg); out.push([cx + r0 * Math.cos(a), cz + r0 * Math.sin(a)]); }
  else out.push([cx + (inset?.[0] ?? 0), cz + (inset?.[1] ?? 0)]);
  const pts = out.map(([x, z]) => [r2(x), r2(z)]);
  return area(pts) < 0 ? pts.reverse() : pts;
}
export function starPoly({ c: [cx, cz], r0, r1, n, rot = 0 }) {
  const out = [];
  for (let i = 0; i < n * 2; i++) { const a = deg(rot) + (i * Math.PI) / n, r = i % 2 ? r0 : r1; out.push([r2(cx + r * Math.cos(a)), r2(cz + r * Math.sin(a))]); }
  return out;
}
export function ellipsePoly([cx, cz], rx, rz, rot = 0, seg = 28) {
  const out = [], c = Math.cos(deg(rot)), s = Math.sin(deg(rot));
  for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2, x = Math.cos(a) * rx, z = Math.sin(a) * rz; out.push([r2(cx + x * c - z * s), r2(cz + x * s + z * c)]); }
  return out;
}
/** Shoelace orientation so that (dz, -dx) of each edge points outward. */
export function orient(pts) {
  let a = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  return a > 0 ? pts : [...pts].reverse();
}
/** Move every vertex inward by d (mitred, capped). Expects orient()ed rings. */
export function insetRing(pts, d) {
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const p = pts[(i + n - 1) % n], c = pts[i], q = pts[(i + 1) % n];
    const e1 = nrm(c[0] - p[0], c[1] - p[1]), e2 = nrm(q[0] - c[0], q[1] - c[1]);
    const n1 = [e1[1], -e1[0]], n2 = [e2[1], -e2[0]];
    const k = 1 + n1[0] * n2[0] + n1[1] * n2[1];
    let mx = (n1[0] + n2[0]) / Math.max(k, 0.25), mz = (n1[1] + n2[1]) / Math.max(k, 0.25);
    const ml = Math.hypot(mx, mz); if (ml > 3) { mx *= 3 / ml; mz *= 3 / ml; }
    out.push([r2(c[0] - mx * d), r2(c[1] - mz * d)]);
  }
  return out;
}
const nrm = (x, z) => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
