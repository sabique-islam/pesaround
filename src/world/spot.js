// Where something can stand: the one search that every stall, prop and resident places itself with.
import { roadClearance } from './placement.js';

/** `n` points on a circle, as [dx, dz] offsets. */
export const ring = (r, n = 12, x = 0, z = 0) => Array.from({ length: n }, (_, k) => {
  const a = (k / n) * Math.PI * 2;
  return [x + Math.sin(a) * r, z + Math.cos(a) * r];
});

const APART = 9; // metres; any closer and two stalls compete for the same F prompt
const STALLS = ['fruit', 'bhutta', 'cane', 'dosa', 'poet', 'mehndi', 'kulfi', 'pigeons', 'balloon', 'cat', 'coconut', 'chess', 'paper', 'puri', 'flower', 'parrot', 'watchman', 'puncture', 'cobbler', 'tailor', 'barber', 'xerox', 'maggi', 'shaping', 'stars', 'bench', 'peacock', 'tale', 'shelf', 'garden',
  'fireflies', 'lost', 'rangoli', 'post', 'kite', 'parakeets', 'wall', 'radio', 'ghost', 'grove', 'adda', 'street', 'lake'];
/** Where the stalls, props and hangouts built so far stand, for `apart`. Each says so with `at` (one place) or `stands` (several). */
export const stallsSoFar = (api, ...except) => STALLS.filter(k => api[k] && !except.includes(k)).flatMap(k => {
  if (!('at' in api[k]) && !('stands' in api[k])) console.error(`${k} does not say where it stands: give it an at or a stands`);
  return api[k].stands ?? [api[k].at];
});

/** Centroid of a named place in the baked world, or null. Names come from world data only.
 *  Cached per world+name: missions.blips() asks every frame for the minimap
 *  key, and the uncached scan + centroid ran each time (run 47). A fresh
 *  object is returned so callers can never mutate the cache. */
const placeCache = new WeakMap();
export function placePoint(world, name) {
  let byName = placeCache.get(world);
  if (!byName) placeCache.set(world, byName = new Map());
  if (!byName.has(name)) {
    const p = (world.places ?? []).find(q => q.name === name)
      ?? (world.places ?? []).find(q => q.name.toLowerCase().includes(name.toLowerCase()));
    if (!p?.pts?.length) byName.set(name, null);
    else {
      let x = 0, z = 0;
      for (const q of p.pts) { x += q[0]; z += q[1]; }
      byName.set(name, { x: x / p.pts.length, z: z / p.pts.length, name: p.name, rank: p.rank });
    }
  }
  const hit = byName.get(name);
  return hit ? { ...hit } : null;
}

/**
 * First clear spot around (cx, cz), searched outwards in rings, or null when nothing within `reach` is clear.
 * @param {{ world: object, spatial: object }} ground
 * @param {object} [o]
 * @param {number} [o.road] how far the centre keeps from a carriageway
 * @param {number} [o.body] radius around the centre that touches nothing solid, up to `tall`
 * @param {number[][]} [o.feet] [dx, dz] points the thing itself covers: each one level, open and off the road
 * @param {({ x: number, z: number } | undefined)[]} [o.apart] places to keep APART metres from
 * @param {number} [o.reach] how far to look; wide enough to get past a full lawn (24 m left two stalls off Ring Road)
 * @returns {{ x: number, z: number, y: number } | null}
 */
export function clearSpot({ world, spatial }, cx, cz, {
  road = 1.6, body = 0.8, feet = [], apart = [], from = 0, reach = 48, step = 2.4, points = 10, spin = 0.7, tall = 1.8,
} = {}) {
  const near = apart.filter(Boolean);
  for (let r = from; r <= reach; r += step) {
    const steps = r === 0 ? 1 : points;
    for (let k = 0; k < steps; k++) {
      const a = (k / steps) * Math.PI * 2 + r * spin;
      const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
      if (near.some(p => Math.hypot(p.x - x, p.z - z) < APART)) continue;
      const y = spatial.groundAt(x, z);
      if (spatial.solidAt?.(x, z, y + 0.5) > 0) continue;
      if (roadClearance(world, x, z).clearance < road) continue;
      const stands = feet.every(([dx, dz]) => {
        const px = x + dx, pz = z + dz, py = spatial.groundAt(px, pz);
        return Math.abs(py - y) <= 0.35 && !(spatial.solidAt?.(px, pz, py + 0.5) > 0) &&
          roadClearance(world, px, pz).clearance >= 0.05;
      });
      if (!stands) continue;
      const probe = { x, z };
      spatial.collide?.(probe, body, y + 0.1, y + tall);
      if (Math.hypot(probe.x - x, probe.z - z) > 0.08) continue;
      return { x, z, y };
    }
  }
  return null;
}
