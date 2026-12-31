// Where a spot stands against an outline or a line of [x, z] corners. No imports, so the bake uses it too.

/** Even-odd rule: a hole or a notch in the outline counts as outside. */
export function insideOutline(x, z, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i], [xj, zj] = pts[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** One question for a whole list of things with `pts`: insideAny(buildings)(x, z). Far ones cost only a box check.
 *  A shape with `holes` (a courtyard ring, run 245) does not hold points inside a hole. */
export function insideAny(shapes) {
  const boxed = (shapes ?? []).filter(s => s.pts?.length > 2).map(({ pts, holes }) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of pts) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
    return { pts, holes, x0, z0, x1, z1 };
  });
  return (x, z) => boxed.some(b => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && insideOutline(x, z, b.pts)
    && !(b.holes ?? []).some(h => insideOutline(x, z, h)));
}

/** How far along the straight piece from a to b the nearest point to (x, z) lies: 0 at a, 1 at b. */
export function alongPiece(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1);
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

/** Metres from (x, z) to the straight piece from a to b. */
export function toPiece(x, z, a, b) {
  const t = alongPiece(x, z, a, b);
  return Math.hypot(x - (a[0] + (b[0] - a[0]) * t), z - (a[1] + (b[1] - a[1]) * t));
}
