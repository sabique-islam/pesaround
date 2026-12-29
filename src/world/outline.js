// Is a spot inside a building, a lake or any other outline ([x, z] corners in order)? No imports, so the bake uses it too.

/** Even-odd rule: a hole or a notch in the outline counts as outside. */
export function insideOutline(x, z, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i], [xj, zj] = pts[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** One question for a whole list of things with `pts`: insideAny(buildings)(x, z). Far ones cost only a box check. */
export function insideAny(shapes) {
  const boxed = (shapes ?? []).filter(s => s.pts?.length > 2).map(({ pts }) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of pts) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
    return { pts, x0, z0, x1, z1 };
  });
  return (x, z) => boxed.some(b => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && insideOutline(x, z, b.pts));
}
