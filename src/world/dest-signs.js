// Destination direction signs (run 262): OSM destination / destination:ref /
// destination:street / destination:colour on the NICE interchange ways,
// baked as `dest` on roads and decks. Consecutive segments sharing one
// destination signature form a chain; one overhead gantry stands near the
// chain head (a ramp entrance or where the signed carriageway enters the
// map). OSM carries no sign coordinates, so the position along the chain is
// typical confirmatory placement, searched until both posts stand clear of
// every carriageway and building. Panel text is OSM's own wording only.
import { toPiece, insideOutline } from './outline.js';

const CLEARANCE = 5.5; // typical IRC overhead-sign clearance, not surveyed

/** Point and unit direction `s` metres along a polyline (clamped to its end). */
function atDistance(pts, s) {
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0], dz = pts[i][1] - pts[i - 1][1];
    const len = Math.hypot(dx, dz);
    if (s <= len || i === pts.length - 1) {
      const t = len ? Math.min(1, s / len) : 0;
      return { p: [pts[i - 1][0] + dx * t, pts[i - 1][1] + dz * t], dir: len ? [dx / len, dz / len] : [1, 0] };
    }
    s -= len;
  }
  return { p: pts.at(-1), dir: [1, 0] };
}

const lineLength = pts => pts.reduce((a, q, i) => (i ? a + Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) : 0), 0);

/**
 * One gantry per destination chain head in the baked world.
 * Returns [{ x, z, dir, span, clearance, lines, colour, posts, baseY }]:
 * dir is the signed direction of travel (the panel faces back along it),
 * posts are the two gantry feet, baseY lifts deck-borne signs.
 */
export function destSigns(world) {
  const rows = [
    ...(world.roads ?? []).map(r => ({ ...r, baseY: 0 })),
    ...(world.decks ?? []).filter(d => d.kind === 'road').map(d => ({ ...d, baseY: d.y ?? 0 })),
  ].filter(r => r.dest);
  const sig = r => JSON.stringify(r.dest);
  const heads = rows.filter(r => !rows.some(o => o !== r && sig(o) === sig(r)
    && Math.hypot(o.pts.at(-1)[0] - r.pts[0][0], o.pts.at(-1)[1] - r.pts[0][1]) < 3));
  const roads = world.roads ?? [], buildings = world.buildings ?? [];
  const [bx0, bz0, bx1, bz1] = world.bounds ?? [-1e9, -1e9, 1e9, 1e9];
  const postClearance = p => Math.min(
    ...roads.map(r => Math.min(...r.pts.slice(1).map((q, i) => toPiece(p[0], p[1], r.pts[i], q))) - r.w / 2),
    ...buildings.map(b => (insideOutline(p[0], p[1], b.pts) ? -1 : 9)));
  return heads.map(head => {
    const span = head.w + 1.6, half = head.w / 2 + 0.8;
    const len = lineLength(head.pts);
    let best = null;
    for (let s = 12; s <= Math.min(150, Math.max(12, len - 4)); s += 4) {
      const { p, dir } = atDistance(head.pts, s);
      if (p[0] < bx0 + 2 || p[0] > bx1 - 2 || p[1] < bz0 + 2 || p[1] > bz1 - 2) continue;
      const perp = [-dir[1], dir[0]];
      const posts = [-1, 1].map(k => [p[0] + perp[0] * half * k, p[1] + perp[1] * half * k]);
      const clear = Math.min(...posts.map(postClearance));
      if (!best || clear > best.clear) best = { p, dir, posts, clear };
      if (clear > 0.35) break;
    }
    // A short narrow connector (the 18 m Electronic City Phase 1 link) has
    // no room for two feet: fall back to a cantilever from the clear side,
    // the board still spanning the carriageway.
    if (best && best.clear <= 0.35) {
      for (let s = 8; s <= Math.min(150, Math.max(8, len - 2)); s += 2) {
        const { p, dir } = atDistance(head.pts, s);
        if (p[0] < bx0 + 2 || p[0] > bx1 - 2 || p[1] < bz0 + 2 || p[1] > bz1 - 2) continue;
        const perp = [-dir[1], dir[0]];
        const feet = [-1, 1].map(k => [p[0] + perp[0] * half * k, p[1] + perp[1] * half * k]);
        const clear = feet.map(postClearance);
        const side = clear[0] > clear[1] ? 0 : 1;
        if (clear[side] > 0.35) { best = { p, dir, posts: [feet[side]], clear: clear[side] }; break; }
      }
    }
    const { p, dir, posts } = best ?? { ...atDistance(head.pts, 0), posts: [] };
    const d = head.dest;
    return {
      x: p[0], z: p[1], dir, span, clearance: CLEARANCE,
      lines: [...(d.to ?? []), ...(d.street ? [d.street] : []), ...(d.ref ? [d.ref] : [])],
      colour: d.colour ?? 'green', posts, baseY: head.baseY,
    };
  });
}
