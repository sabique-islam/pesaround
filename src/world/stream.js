/** Index keys ("gx,gz" or "gx,gz,type") by their cell so a query looks at the disk around the
 *  player instead of every pending cell. Rebuilt if the map is replaced; deletes stay in sync. */
function cellIndex(pending) {
  let index = pending.__idx;
  if (index) return index;
  index = new Map();
  for (const key of pending.keys()) {
    const p = key.split(',');
    const gk = `${p[0]},${p[1]}`;
    let list = index.get(gk);
    if (!list) index.set(gk, (list = []));
    list.push(key);
  }
  pending.__idx = index;
  return index;
}

/** Mount the nearest pending cells whose centres lie inside `radius`. One cell is `cell` metres.
 *  Keys look like "gx,gz" or "gx,gz,type"; the centre comes from the first two numbers.
 *  Returns how many cells were mounted. */
export function loadAround(pending, cell, x, z, radius, budget, mount) {
  if (!pending.size || budget <= 0) return 0;
  const index = cellIndex(pending);
  const r2 = radius * radius;
  const gx0 = Math.floor((x - radius) / cell), gx1 = Math.floor((x + radius) / cell);
  const gz0 = Math.floor((z - radius) / cell), gz1 = Math.floor((z + radius) / cell);
  const hit = [];
  const wide = gx1 - gx0 > 48 || gz1 - gz0 > 48;
  if (wide) {
    // Screenshots and the boot check ask for the whole campus. Walking every integer cell out to
    // that radius never finishes; the index only holds cells that exist.
    for (const [gk, list] of index) {
      const p = gk.split(',');
      const cx = (+p[0] + 0.5) * cell, cz = (+p[1] + 0.5) * cell;
      const d = (cx - x) ** 2 + (cz - z) ** 2;
      if (d > r2) continue;
      for (let i = 0; i < list.length; i++) if (pending.has(list[i])) hit.push([d, list[i]]);
    }
  } else {
    for (let gz = gz0; gz <= gz1; gz++) for (let gx = gx0; gx <= gx1; gx++) {
      const list = index.get(`${gx},${gz}`);
      if (!list) continue;
      const cx = (gx + 0.5) * cell, cz = (gz + 0.5) * cell;
      const d = (cx - x) ** 2 + (cz - z) ** 2;
      if (d > r2) continue;
      for (let i = 0; i < list.length; i++) if (pending.has(list[i])) hit.push([d, list[i]]);
    }
  }
  if (!hit.length) return 0;
  hit.sort((a, b) => a[0] - b[0]);
  const n = Math.min(budget, hit.length);
  for (let i = 0; i < n; i++) {
    const key = hit[i][1];
    const bucket = pending.get(key);
    if (bucket === undefined) continue;
    mount(key, bucket);
    pending.delete(key);
    const p = key.split(',');
    const list = index.get(`${p[0]},${p[1]}`);
    if (list) {
      const at = list.indexOf(key);
      if (at >= 0) { list[at] = list[list.length - 1]; list.pop(); }
    }
  }
  return n;
}
