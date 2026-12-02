/** Mount the nearest pending cells whose centres lie inside `radius`. One cell is `cell` metres.
 *  Keys look like "gx,gz" or "gx,gz,type"; the centre comes from the first two numbers.
 *  Returns how many cells were mounted. */
export function loadAround(pending, cell, x, z, radius, budget, mount) {
  if (!pending.size || budget <= 0) return 0;
  const r2 = radius * radius;
  const hit = [];
  for (const key of pending.keys()) {
    const p = key.split(',');
    const cx = (+p[0] + 0.5) * cell, cz = (+p[1] + 0.5) * cell;
    const d = (cx - x) ** 2 + (cz - z) ** 2;
    if (d <= r2) hit.push([d, key]);
  }
  if (!hit.length) return 0;
  hit.sort((a, b) => a[0] - b[0]);
  const n = Math.min(budget, hit.length);
  for (let i = 0; i < n; i++) {
    const key = hit[i][1];
    mount(key, pending.get(key));
    pending.delete(key);
  }
  return n;
}
