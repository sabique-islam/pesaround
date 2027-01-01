import * as THREE from 'three';
import { detailMaterial } from '../surface.js';
import { insideOutline, toPiece } from './outline.js';

/**
 * Elevated decks on piers: the Electronic City Elevated Expressway and the Yellow Line metro viaduct.
 * One merged mesh, one material. A per-vertex attribute aDeck = (along, across, kind, aux) drives the
 * shader: kind 0 expressway top, 1 metro slab, 2 parapet/deck side, 3 soffit, 4 pier, 5 metal
 * (running rails, barrier rail, poles), 6 sign board, 7 plinth/trough/walkway, 8 third rail, 9 lamp
 * head. For the deck kinds `along` is metres from the start of the deck and `across` the signed offset
 * from its centreline (positive to the left of travel); aux is the lane width on the expressway top
 * and the height above deck level on the sides. Piers instead carry (height above ground, distance
 * below the cap). kind also packs the deck half-width in its fraction for the top surfaces.
 * Collision is exactly the old slab/parapet/pier boxes; rails, poles and gantries are visual only
 * and sit inside the parapet line.
 */
// Street-light poles on road decks (run 254): spacing/height/reach are
// typical values; which decks carry poles follows the OSM lit tag —
// lit=yes always, lit=no never, untagged narrow long decks keep their
// furniture poles but get no night glow (lit unknown, nothing invented).
const DECK_LAMP = { first: 24, step: 40, tail: 10, reach: 2.15, poleH: 9.5 };
function deckHasLamps(d, total) {
  return d.kind === 'road' && d.lit !== 'no' && (d.lit === 'yes' || (d.w / 2 <= 6 && total > 80));
}
const deckLen = d => d.pts.reduce((a, q, i) => i ? a + Math.hypot(q[0] - d.pts[i - 1][0], q[1] - d.pts[i - 1][1]) : 0, 0);

// The deck's drawn profile: subdivided centreline, ramp taper, smoothed
// level, stations. Shared by buildDecks and by props (lit deck lamp glow
// must sit exactly at the heads buildDecks draws).
function deckProfile(world, d, heightAt) {
  const longDecks = world.decks.filter(x => deckLen(x) > 200);
  // A ramp end stays at full height only where it actually joins a long deck of the same kind
  // (segment distance, not vertex distance). Counting the metro viaduct here held both ends of
  // the EC Hosur Road flyover ramps 9 m up in mid-air beside the tracks; they land on the
  // motorway_link carriageways at both ends and bridge Hosur Road in between.
  const nearLongDeck = (x, z, kind) => longDecks.some(x2 => {
    if (x2.kind !== kind) return false;
    for (let i = 1; i < x2.pts.length; i++) {
      if (toPiece(x, z, x2.pts[i - 1], x2.pts[i]) < 9) return true;
    }
    return false;
  });
  const rail = d.kind === 'rail', hw = d.w / 2, depth = rail ? 2.2 : 1.7, ph = rail ? 1.4 : 0.9;
  // Subdivide so gradients (ramps) and curves are smooth, not two-point slabs.
  const pts = [];
  for (let i = 1; i < d.pts.length; i++) {
    const a = d.pts[i - 1], b = d.pts[i], seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(seg / 7));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) pts.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
  }
  // Smooth deck level: terrain under the line plus the deck height, low-passed so the deck doesn't ripple.
  // Short road decks are ramps/bridges: they must land on the ground at their
  // ends (unless that end joins a long elevated deck), not float at full height.
  const totalLen = deckLen(d);
  // Short road decks are bridges/ramps and land at both ends (w <= 15 covers the RR NICE
  // Expressway bridge segment, w 14.2 x 39 m, which floated at full height); the w >= 16
  // metro station slabs keep their full height and abrupt station ends.
  const isRamp = !rail && totalLen < 220 && d.w <= 15;
  const startUp = isRamp && nearLongDeck(pts[0][0], pts[0][1], d.kind);
  const endUp = isRamp && nearLongDeck(pts[pts.length - 1][0], pts[pts.length - 1][1], d.kind);
  // Where a ramp bridges a drivable road crossing under it, the soffit must clear vehicles
  // (5.6 m) for the whole crossing, not just at mid-span: the plain end-taper put the RR
  // Outer Ring Road decks' parapets/slabs at ground level across the NICE Expressway
  // carriageways (the 4 audit violations at (-210..-221, -564..-582) -- low parapet prisms
  // over the motorway, not median piers; piers already slide/omit off carriageways below).
  // Parallel roads (the deck's own ground continuation, sin < 0.35) impose nothing.
  const crossReq = pts.map(([x, z], i) => {
    if (!isRamp) return 0;
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let tx = b[0] - a[0], tz = b[1] - a[1]; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    for (const r of world.roads) {
      if (/footway|path|steps|cycleway|pedestrian/.test(r.kind)) continue;
      for (let k = 1; k < r.pts.length; k++) {
        const p = r.pts[k - 1], q = r.pts[k], dx = q[0] - p[0], dz = q[1] - p[1];
        if (Math.abs(tx * dz - tz * dx) / (Math.hypot(dx, dz) || 1) < 0.35) continue;
        if (toPiece(x, z, p, q) < hw + r.w / 2) return depth + 5.6;
      }
    }
    return 0;
  });
  let sRun = 0;
  const sOf = pts.map(([x, z], i) => { if (i) sRun += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]); return sRun; });
  const ys = pts.map(([x, z], i) => {
    const s = sOf[i];
    let lift = d.y;
    if (isRamp) {
      const smooth = u => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
      const up = startUp ? 1 : smooth(s / Math.max(30, totalLen * 0.42));
      const down = endUp ? 1 : smooth((totalLen - s) / Math.max(30, totalLen * 0.42));
      lift = 0.25 + (d.y - 0.25) * Math.min(up, down);
      // Tent up to full crossing clearance with a 30 m runout either side of the crossing.
      let req = 0;
      for (let j = 0; j < pts.length; j++) if (crossReq[j]) req = Math.max(req, crossReq[j] * Math.max(0, 1 - Math.abs(s - sOf[j]) / 30));
      lift = Math.max(lift, Math.min(d.y, req));
    }
    return heightAt(x, z) + lift;
  });
  const sm = ys.map((_, i) => (ys[Math.max(0, i - 1)] + ys[i] * 2 + ys[Math.min(ys.length - 1, i + 1)]) / 4);
  // Stations along the deck: position, smoothed level, tangent, distance from the start.
  const st = []; let sAcc = 0;
  for (let i = 0; i < pts.length; i++) {
    if (i) sAcc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1;
    st.push({ x: pts[i][0], z: pts[i][1], y: sm[i], tx: tx / l, tz: tz / l, s: sAcc });
  }
  const total = sAcc;
  const at = s => {                       // interpolate a station at distance s
    let i = 0; while (i < st.length - 2 && st[i + 1].s < s) i++;
    const a = st[i], b = st[i + 1], f = Math.max(0, Math.min(1, (s - a.s) / Math.max(1e-6, b.s - a.s)));
    let tx = b.x - a.x, tz = b.z - a.z; const l = Math.hypot(tx, tz) || 1;
    return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, y: a.y + (b.y - a.y) * f, tx: tx / l, tz: tz / l };
  };
  return { rail, hw, depth, ph, pts, sm, st, total, at, isRamp };
}

// Lamp head positions on a lit road deck, in the exact sequence buildDecks
// draws the poles. Empty for unlit/untagged decks: no invented glow.
export function deckLampHeads(world, d, heightAt) {
  if (d.lit !== 'yes') return [];
  const { hw, ph, total, at } = deckProfile(world, d, heightAt);
  if (!deckHasLamps(d, total)) return [];
  const heads = [];
  let sideSign = 1;
  for (let s = DECK_LAMP.first; s < total - DECK_LAMP.tail; s += DECK_LAMP.step, sideSign = -sideSign) {
    const p = at(s), o = sideSign * (hw - 0.125) - sideSign * DECK_LAMP.reach;
    heads.push({ x: p.x + p.tz * o, y: p.y + ph + DECK_LAMP.poleH - 0.23, z: p.z - p.tx * o, deckY: p.y });
  }
  return heads;
}

export function buildDecks(world, heightAt, phys) {
  const pos = [], nor = [], colr = [], att = [];
  const c = new THREE.Color();
  const push = (p, n, hex, a) => { c.set(hex); pos.push(...p); nor.push(...n); colr.push(c.r, c.g, c.b); att.push(...a); };
  const quad = (a, b, cc, d, n, hex, aa, ab, ac, ad) => {
    push(a, n, hex, aa); push(b, n, hex, ab); push(cc, n, hex, ac);
    push(a, n, hex, aa); push(cc, n, hex, ac); push(d, n, hex, ad);
  };
  // A pier box: sides, cap and underside. The only boxes that collide.
  const box = (x, z, hw, hd, ya, yb, hex, ang, ground, tag = 'deck-pier') => {
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const P = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([u, v]) => [x + u * ca - v * sa, z + u * sa + v * ca]);
    phys?.push([P, ya, yb, tag, tag]);
    const A = y => [y - ground, yb - y, 4, 0];
    for (let i = 0; i < 4; i++) {
      const p = P[i], q = P[(i + 1) % 4], dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz);
      quad([p[0], ya, p[1]], [p[0], yb, p[1]], [q[0], yb, q[1]], [q[0], ya, q[1]], [dz / L, 0, -dx / L], hex, A(ya), A(yb), A(yb), A(ya));
    }
    quad([P[0][0], yb, P[0][1]], [P[1][0], yb, P[1][1]], [P[2][0], yb, P[2][1]], [P[3][0], yb, P[3][1]], [0, 1, 0], hex, A(yb), A(yb), A(yb), A(yb));
    quad([P[0][0], ya, P[0][1]], [P[3][0], ya, P[3][1]], [P[2][0], ya, P[2][1]], [P[1][0], ya, P[1][1]], [0, -1, 0], hex, A(ya), A(ya), A(ya), A(ya));
  };
  // A visual-only box (pole, gantry, bearing plinth, insulator...). `at(u, v, y)` gives the attribute.
  const vbox = (x, z, hu, hv, ya, yb, hex, ang, at, caps = true) => {
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const corner = (u, v, y) => [x + u * ca - v * sa, y, z + u * sa + v * ca];
    const face = (u0, v0, u1, v1) => {
      const dx = (u1 - u0) * ca - (v1 - v0) * sa, dz = (u1 - u0) * sa + (v1 - v0) * ca, L = Math.hypot(dx, dz) || 1;
      quad(corner(u0, v0, ya), corner(u0, v0, yb), corner(u1, v1, yb), corner(u1, v1, ya),
        [dz / L, 0, -dx / L], hex, at(u0, v0, ya), at(u0, v0, yb), at(u1, v1, yb), at(u1, v1, ya));
    };
    face(-hu, -hv, hu, -hv); face(hu, -hv, hu, hv); face(hu, hv, -hu, hv); face(-hu, hv, -hu, -hv);
    if (caps) {
      quad(corner(-hu, -hv, yb), corner(hu, -hv, yb), corner(hu, hv, yb), corner(-hu, hv, yb), [0, 1, 0], hex,
        at(-hu, -hv, yb), at(hu, -hv, yb), at(hu, hv, yb), at(-hu, hv, yb));
      quad(corner(-hu, -hv, ya), corner(-hu, hv, ya), corner(hu, hv, ya), corner(hu, -hv, ya), [0, -1, 0], hex,
        at(-hu, -hv, ya), at(-hu, hv, ya), at(hu, hv, ya), at(hu, -hv, ya));
    }
  };
  const kindAt = kind => () => [0, 0, kind, 0];

  // Orphan rail fragments (short OSM siding/crossover stubs that connect to
  // nothing) are not drawn: they floated as disconnected elevated slabs.
  for (const d of world.decks) {
    if (d.pts.length < 2) continue;
    if (d.kind === 'rail' && deckLen(d) < 90) continue;
    const { rail, hw, depth, ph, pts, sm, st, total, at, isRamp } = deckProfile(world, d, heightAt);
    const t = 0.25;
    const top = rail ? '#8e8b86' : d.surface === 'concrete' ? '#8d8a84' : '#575656', side = '#bdb6aa', under = '#8f897f';
    const lanes = Math.max(1, Math.round(d.w / 3.7)), laneW = d.w / lanes;
    const off = (p, o, dy = 0) => [p.x + p.tz * o, p.y + dy, p.z - p.tx * o];   // o > 0: left of travel

    for (let i = 0; i < st.length - 1; i++) {
      const a = st[i], b = st[i + 1];
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
      const lv = [dz / l, 0, -dx / l], rv = [-dz / l, 0, dx / l];               // left / right normals
      const seg = a, segB = b;   // station (point) tangents, so the slab/parapet footprints are unchanged
      const L0 = off(seg, hw), L1 = off(segB, hw), R0 = off(seg, -hw), R1 = off(segB, -hw);
      const lo = (v, y) => [v[0], y - depth, v[2]];
      const topKind = (rail ? 1 : 0) + hw / 100;
      quad(L0, R0, R1, L1, [0, 1, 0], top,
        [a.s, hw, topKind, laneW], [a.s, -hw, topKind, laneW], [b.s, -hw, topKind, laneW], [b.s, hw, topKind, laneW]);
      // Deck segment: slab under the running surface (top at the lower end so it never pokes through).
      phys?.push([[[L0[0], L0[2]], [R0[0], R0[2]], [R1[0], R1[2]], [L1[0], L1[2]]], Math.min(a.y, b.y) - depth, Math.min(a.y, b.y), 'deck-slab', 'deck-slab']);
      quad(R0, lo(R0, a.y), lo(R1, b.y), R1, rv, side,
        [a.s, -hw, 2, 0], [a.s, -hw, 2, -depth], [b.s, -hw, 2, -depth], [b.s, -hw, 2, 0]);
      quad(L0, L1, lo(L1, b.y), lo(L0, a.y), lv, side,
        [a.s, hw, 2, 0], [b.s, hw, 2, 0], [b.s, hw, 2, -depth], [a.s, hw, 2, -depth]);
      quad(lo(L0, a.y), lo(L1, b.y), lo(R1, b.y), lo(R0, a.y), [0, -1, 0], under,
        [a.s, hw, 3 + hw / 100, 0], [b.s, hw, 3 + hw / 100, 0], [b.s, -hw, 3 + hw / 100, 0], [a.s, -hw, 3 + hw / 100, 0]);
      // Parapets as real strips: outer face, coping top, inner face (the collision footprint).
      const inner = {};
      for (const sgn of [1, -1]) {
        const nOut = sgn > 0 ? rv.map(v => -v) : rv;                            // sgn +1 is the left (L) side
        const o0 = sgn > 0 ? L0 : R0, o1 = sgn > 0 ? L1 : R1;
        const i0 = [o0[0] - sgn * lv[0] * t, o0[1], o0[2] - sgn * lv[2] * t];
        const i1 = [o1[0] - sgn * lv[0] * t, o1[1], o1[2] - sgn * lv[2] * t];
        inner[sgn] = [i0, i1];
        const up = (v, p) => [v[0], p.y + ph, v[2]];
        quad(o0, up(o0, a), up(o1, b), o1, nOut, side,
          [a.s, sgn * hw, 2, 0], [a.s, sgn * hw, 2, ph], [b.s, sgn * hw, 2, ph], [b.s, sgn * hw, 2, 0]);
        quad(up(o0, a), up(i0, a), up(i1, b), up(o1, b), [0, 1, 0], side,
          [a.s, sgn * hw, 2, ph], [a.s, sgn * (hw - t), 2, ph], [b.s, sgn * (hw - t), 2, ph], [b.s, sgn * hw, 2, ph]);
        quad(up(i0, a), i0, i1, up(i1, b), nOut.map(v => -v), side,
          [a.s, sgn * (hw - t), 2, ph], [a.s, sgn * (hw - t), 2, 0], [b.s, sgn * (hw - t), 2, 0], [b.s, sgn * (hw - t), 2, ph]);
      }
      if (phys) {
        const ym = Math.min(a.y, b.y), yM = Math.max(a.y, b.y) + ph;
        phys.push(
          [[[R0[0], R0[2]], [R1[0], R1[2]], [inner[-1][1][0], inner[-1][1][2]], [inner[-1][0][0], inner[-1][0][2]]], ym, yM, 'deck-parapet', 'deck-parapet'],
          [[[L0[0], L0[2]], [L1[0], L1[2]], [inner[1][1][0], inner[1][1][2]], [inner[1][0][0], inner[1][0][2]]], ym, yM, 'deck-parapet', 'deck-parapet']);
      }
    }

    // A continuous strip along the deck (rail, plinth, barrier rail, trough): top and both sides.
    const strip = (o, width, dy0, dy1, hex, kind) => {
      for (let i = 0; i < st.length - 1; i++) {
        const a = st[i], b = st[i + 1];
        const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
        const seg = a, segB = b;
        const lv = [dz / l, 0, -dx / l], rv = [-dz / l, 0, dx / l];
        const A = sgn => [a.s, o + sgn * width / 2, kind, 0], B = sgn => [b.s, o + sgn * width / 2, kind, 0];
        quad(off(seg, o + width / 2, dy1), off(seg, o - width / 2, dy1), off(segB, o - width / 2, dy1), off(segB, o + width / 2, dy1),
          [0, 1, 0], hex, A(1), A(-1), B(-1), B(1));
        quad(off(seg, o + width / 2, dy0), off(seg, o + width / 2, dy1), off(segB, o + width / 2, dy1), off(segB, o + width / 2, dy0),
          lv, hex, A(1), A(1), B(1), B(1));
        quad(off(seg, o - width / 2, dy1), off(seg, o - width / 2, dy0), off(segB, o - width / 2, dy0), off(segB, o - width / 2, dy1),
          rv, hex, A(-1), A(-1), B(-1), B(-1));
      }
    };

    if (rail) {
      // Slab track: concrete plinths, bright running rails, a covered third rail on insulators on the
      // outer side (the two viaducts run side by side; outer is -across on both), walkway beside it,
      // cable trough along the inner parapet, and a steel rail along both parapet copings.
      for (const sgn of [1, -1]) {
        strip(sgn * 0.7175, 0.55, 0, 0.18, '#a49d92', 7);
        strip(sgn * 0.7175, 0.09, 0.18, 0.35, '#c9ced2', 5);
        strip(sgn * (hw - 0.125), 0.32, ph + 0.01, ph + 0.07, '#7d8388', 5);
      }
      strip(-1.55, 0.3, 0.3, 0.42, '#b3922e', 8);
      strip(-(hw - 1.05), 1.3, 0, 0.09, '#b0aa9e', 7);
      strip(hw - 0.6, 0.5, 0, 0.3, '#989184', 7);
      for (let s = 3; s < total; s += 6) {
        const p = at(s), [x, , z] = off(p, -1.55);
        vbox(x, z, 0.09, 0.11, p.y, p.y + 0.3, '#4a4238', Math.atan2(p.tz, p.tx), () => [s, -1.55, 8, 0], false);
      }
    } else {
      // Crash-barrier top rail along both parapet copings.
      for (const sgn of [1, -1]) strip(sgn * (hw - 0.125), 0.3, ph + 0.01, ph + 0.09, '#9aa0a3', 5);
      if (deckHasLamps(d, total)) {
        // Street-light poles on the parapet every 40 m, alternating sides, arms over the carriageway.
        let sideSign = 1;
        for (let s = DECK_LAMP.first; s < total - DECK_LAMP.tail; s += DECK_LAMP.step, sideSign = -sideSign) {
          const p = at(s), ang = Math.atan2(p.tz, p.tx), o = sideSign * (hw - 0.125);
          const [x, , z] = off(p, o), base = p.y + ph, topY = base + DECK_LAMP.poleH;
          vbox(x, z, 0.11, 0.11, base, base + 4.75, '#8b9094', ang, kindAt(5), false);
          vbox(x, z, 0.075, 0.075, base + 4.75, topY, '#8b9094', ang, kindAt(5), false);
          const [ax, , az] = off(p, o - sideSign * 1.1);
          vbox(ax, az, 0.07, 1.2, topY - 0.16, topY - 0.02, '#8b9094', ang, kindAt(5));
          const [hx, , hz] = off(p, o - sideSign * DECK_LAMP.reach);
          vbox(hx, hz, 0.38, 0.17, topY - 0.3, topY - 0.16, '#3a3d40', ang, kindAt(9));
        }
        // Green direction-sign gantries now and then (no invented text). Posts stand on the
        // parapet coping, the beam spans post to post, and the board hangs from the beam on
        // two hangers, centred over the carriageway: the old board sat off-centre with one
        // edge past its post and read as floating.
        if (total > 600) for (let s = 380; s < total - 60; s += 760) {
          const p = at(s), ang = Math.atan2(p.tz, p.tx);
          for (const sgn of [1, -1]) {
            const [x, , z] = off(p, sgn * (hw - 0.125));
            vbox(x, z, 0.16, 0.16, p.y + ph, p.y + 7.6, '#7e858a', ang, kindAt(5), false);
            vbox(x, z, 0.3, 0.3, p.y + ph, p.y + ph + 0.35, '#6d7377', ang, kindAt(5), false);   // base plate on the coping
          }
          vbox(p.x, p.z, 0.16, hw - 0.125, p.y + 7.15, p.y + 7.6, '#7e858a', ang, kindAt(5));
          const bw = Math.min(2.6, hw * 0.68);
          vbox(p.x, p.z, 0.06, bw, p.y + 5.15, p.y + 7.15, '#0e5c34', ang,
            (u, v, y) => [v / bw, ((y - p.y - 5.15) / 2.0) * 2 - 1, 6, 0]);
          for (const sgn of [1, -1]) {
            const [hx, , hz] = off(p, sgn * bw * 0.72);
            vbox(hx, hz, 0.05, 0.05, p.y + 7.15, p.y + 7.6, '#7e858a', ang, kindAt(5), false);
          }
        }
      }
    }

    // Abutment walls closing any ramp end the crossing-clearance profile holds above ground
    // (e.g. the RR Outer Ring Road decks, whose OSM bridge ends already overhang the NICE
    // Expressway): a concrete end wall from soffit to ground, so no slab edge floats mid-air.
    if (isRamp) for (const end of [0, 1]) {
      const p = end ? st[st.length - 1] : st[0];
      const g = heightAt(p.x, p.z);
      if (p.y - depth - g < 1.4) continue;
      const ang = Math.atan2(p.tz, p.tx);
      vbox(p.x, p.z, 0.45, hw, g - 0.5, p.y - depth + 0.02, '#b3aa9c', ang,
        (u, v, yy) => [yy - g, p.y - yy, 4, 0]);
    }

    // Piers every ~32 m along the line. A pier that would stand in a ground road or a building
    // slides along the deck, then sideways; if nowhere is clear, that pier is left out.
    const pierBlocked = (x, z, radius = 0.7) => {
      for (const r of world.roads) {
        if (/footway|path|steps|cycleway/.test(r.kind)) continue;
        for (let k = 1; k < r.pts.length; k++) {
          if (toPiece(x, z, r.pts[k - 1], r.pts[k]) < r.w / 2 + radius) return true;
        }
      }
      for (const b of world.buildings) {
        if (insideOutline(x, z, b.pts)) return true;
      }
      return false;
    };
    let acc = 16;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], seg = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const ux = (b[0] - a[0]) / (seg || 1), uz = (b[1] - a[1]) / (seg || 1);
      while (acc < seg) {
        let x = a[0] + (b[0] - a[0]) * (acc / seg), z = a[1] + (b[1] - a[1]) * (acc / seg);
        const pierR = Math.hypot((rail ? 0.9 : 0.8) + 0.35, (rail ? 0.9 : Math.min(hw * 0.45, 3)) + 0.35) + 0.1;
        if (pierBlocked(x, z, pierR)) {
          let found = null;
          along: for (const dir of [1, -1]) for (const s of [5, 10, 15]) {
            const xx = x + ux * dir * s, zz = z + uz * dir * s;
            if (!pierBlocked(xx, zz, pierR)) { found = [xx, zz]; break along; }
          }
          // Sideways only while the pier still stands under the deck (a 7 m slide put piers
          // beside the slab, supporting nothing); otherwise the pier is left out.
          if (!found) side: for (const side of [1, -1]) for (const s of [2.5, 4.5, 7].filter(v => v <= hw - 0.9)) {
            const xx = x + uz * side * s, zz = z - ux * side * s;
            if (!pierBlocked(xx, zz, pierR)) { found = [xx, zz]; break side; }
          }
          if (!found) { acc += 32; continue; }
          x = found[0]; z = found[1];
        }
        const g = heightAt(x, z) - 0.5, y = sm[i] + (sm[i + 1] - sm[i]) * (acc / seg) - depth;
        if (y - g < 2.4) { acc += 32; continue; }   // ramp still on its approach: no stub pier
        const shaft = rail ? [0.9, 0.9, y - 1.2] : [0.8, Math.min(hw * 0.45, 3), y];
        if (rail) { box(x, z, 0.9, 0.9, g, y - 1.2, '#c4bdb1', ang, g); box(x, z, 1.0, hw * 0.75, y - 1.2, y, '#b9b2a6', ang, g); }
        else { box(x, z, 0.8, Math.min(hw * 0.45, 3), g, y, '#c4bdb1', ang, g); box(x, z, 1.0, hw * 0.85, y - 1.0, y, '#b9b2a6', ang, g); }
        // Bearing plinths proud of the crosshead face, and a footing slab at the base (visual only).
        const pierAt = topY => (u, v, yy) => [yy - g, topY - yy, 4, 0];
        for (const sgn of [1, -1]) {
          const o = sgn * hw * 0.45;
          vbox(x - Math.sin(ang) * o, z + Math.cos(ang) * o, 1.12, 0.55, y - 0.38, y + 0.01, '#a89f92', ang, pierAt(y), false);
        }
        box(x, z, shaft[0] + 0.35, shaft[1] + 0.35, g, g + 0.95, '#b3aa9c', ang, g);
        acc += 32;
      }
      acc -= seg;
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.setAttribute('aDeck', new THREE.Float32BufferAttribute(att, 4));
  g.computeBoundingSphere();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.customProgramCacheKey = () => 'decks2';
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aDeck; varying vec4 vDeck; varying vec3 vDeckW; varying vec3 vDeckN;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vDeck = aDeck;
        vDeckW = (modelMatrix * vec4(position, 1.0)).xyz;
        vDeckN = normalize(mat3(modelMatrix) * objectNormal);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec4 vDeck; varying vec3 vDeckW; varying vec3 vDeckN;
        float dkHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float dkNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(dkHash(i), dkHash(i + vec2(1.0, 0.0)), f.x),
                     mix(dkHash(i + vec2(0.0, 1.0)), dkHash(i + vec2(1.0, 1.0)), f.x), f.y);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float dAlong = vDeck.x, dAcross = vDeck.y, dAux = vDeck.w;
  float dKind = floor(vDeck.z + 0.01), dHw = (vDeck.z - dKind) * 100.0, aAcross = abs(dAcross);
  vec3 c = diffuseColor.rgb;
  vec3 dN = normalize(vDeckN) * (gl_FrontFacing ? 1.0 : -1.0);
  float blotch = dkNoise(vDeckW.xz * 0.055 + vDeckW.y * 0.03);
  float joint32 = 1.0 - smoothstep(0.05, 0.16, abs(fract(dAlong / 32.0 + 0.5) - 0.5) * 32.0);
  if (dKind < 0.5) {
    // Expressway carriageway: asphalt tone, wheel polish, worn lane paint, expansion joints.
    c *= (0.9 + 0.16 * dkNoise(vDeckW.xz * 1.9)) * (0.88 + 0.22 * blotch);
    float lf = fract(dAcross / dAux);
    float polish = 1.0 - smoothstep(0.0, 0.16, abs(abs(lf - 0.5) - 0.25) * dAux);
    c *= 1.0 - 0.08 * polish * (0.5 + 0.5 * blotch);
    float oil = (1.0 - smoothstep(0.1, 0.55, abs(lf - 0.5) * dAux)) * smoothstep(0.55, 0.8, blotch);
    c = mix(c, vec3(0.05, 0.05, 0.055), oil * 0.4);
    float wear = 0.55 + 0.45 * smoothstep(0.25, 0.65, dkNoise(vDeckW.xz * 2.6));
    float lineD = min(lf, 1.0 - lf) * dAux;
    float dash = (1.0 - smoothstep(0.05, 0.1, lineD)) * step(fract(dAlong / 9.0), 0.4)
      * (1.0 - smoothstep(dHw - 0.85, dHw - 0.6, aAcross));
    float edge = 1.0 - smoothstep(0.05, 0.1, abs(aAcross - (dHw - 0.42)));
    c = mix(c, vec3(0.87, 0.86, 0.81), max(dash, edge) * wear * (1.0 - joint32));
    c = mix(c, vec3(0.32, 0.32, 0.33), joint32 * 0.75);          // expansion-joint plate
    c = mix(c, vec3(0.5, 0.44, 0.36), smoothstep(dHw - 0.5, dHw, aAcross) * 0.3);   // dust at the parapet
  } else if (dKind < 1.5) {
    // Metro slab: precast segment joints, drainage grooves, rust and grime under the track.
    c *= (0.92 + 0.13 * dkNoise(vDeckW.xz * 1.6)) * (0.9 + 0.18 * blotch);
    float segJ = 1.0 - smoothstep(0.02, 0.07, abs(fract(dAlong / 3.2 + 0.5) - 0.5) * 3.2);
    c *= 1.0 - 0.22 * segJ - 0.3 * joint32;
    float groove = 1.0 - smoothstep(0.03, 0.1, abs(aAcross - (dHw - 0.78)));
    c *= 1.0 - 0.3 * groove;
    c = mix(c, c * vec3(0.78, 0.76, 0.74), (1.0 - smoothstep(1.2, 1.9, aAcross)) * (0.4 + 0.4 * blotch));
    float rust = (1.0 - smoothstep(0.05, 0.3, abs(aAcross - 0.72))) * smoothstep(0.4, 0.75, blotch);
    c = mix(c, vec3(0.42, 0.27, 0.17), rust * 0.35);
  } else if (dKind < 2.5) {
    // Parapet and deck edge: segment joints, formwork lines, rain streaks washing down from the
    // coping, algae near the soffit, a grime band where road spray hits below the parapet.
    c *= 0.94 + 0.1 * dkNoise(vec2(dAlong * 1.8, dAux * 2.2));
    float segJ = 1.0 - smoothstep(0.02, 0.07, abs(fract(dAlong / 3.2 + 0.5) - 0.5) * 3.2);
    c *= 1.0 - 0.16 * segJ - 0.3 * joint32;
    float form = (1.0 - smoothstep(0.015, 0.05, abs(dAux + 0.85))) + (1.0 - smoothstep(0.015, 0.05, abs(dAux - 0.6)));
    c *= 1.0 - 0.1 * min(form, 1.0);
    float col = dkNoise(vec2(dAlong * 1.15, sign(dAcross) * 13.7));
    float streak = smoothstep(0.56, 0.82, col);
    float fade = dAux > 0.0 ? 0.45 + 0.55 * (1.0 - smoothstep(0.0, 1.5, dAux)) : exp(dAux * 0.7);
    c = mix(c, c * vec3(0.7, 0.68, 0.64), streak * fade * 0.55);
    c = mix(c, vec3(0.34, 0.42, 0.28), smoothstep(1.2, 2.0, -dAux) * smoothstep(0.5, 0.8, blotch) * 0.3);
    c *= 1.0 - 0.12 * (1.0 - smoothstep(0.0, 0.3, abs(dAux + 0.12)));
    c *= 1.0 + 0.07 * smoothstep(0.75, 1.35, dAux);               // sun-bleached coping
  } else if (dKind < 3.5) {
    // Soffit: segment joints, longitudinal beam lines, damp staining.
    c *= (0.9 + 0.14 * dkNoise(vDeckW.xz * 1.4)) * (0.82 + 0.3 * blotch);
    float segJ = 1.0 - smoothstep(0.02, 0.08, abs(fract(dAlong / 3.2 + 0.5) - 0.5) * 3.2);
    float beam = 1.0 - smoothstep(0.04, 0.14, abs(aAcross - dHw * 0.45));
    c *= 1.0 - 0.2 * segJ - 0.18 * beam;
    c = mix(c, vec3(0.36, 0.38, 0.3), smoothstep(0.6, 0.85, blotch) * 0.35);
  } else if (dKind < 4.5) {
    // Pier: formwork lifts, rain streaks, a dark splash zone at the base, shadow gap under the cap.
    c *= 0.94 + 0.1 * dkNoise(vDeckW.xz * 1.7 + vDeckW.y);
    float lift = 1.0 - smoothstep(0.015, 0.05, abs(fract(dAlong / 1.5 + 0.5) - 0.5) * 1.5);
    c *= 1.0 - 0.09 * lift;
    float streak = smoothstep(0.58, 0.85, dkNoise(vec2((vDeckW.x + vDeckW.z) * 1.25, 4.3)));
    c = mix(c, c * vec3(0.74, 0.72, 0.68), streak * 0.45);
    float splash = 1.0 - smoothstep(0.15, 1.45, dAlong);
    c = mix(c, vec3(0.3, 0.28, 0.22), splash * (0.4 + 0.3 * blotch));
    c = mix(c, vec3(0.3, 0.4, 0.24), splash * smoothstep(0.55, 0.85, blotch) * 0.4);
    c *= 1.0 - 0.3 * (1.0 - smoothstep(0.04, 0.42, dAcross));
  } else if (dKind < 5.5) {
    // Steel: bright running-rail crowns, duller sides, a fresnel sheen on poles and barrier rail.
    vec3 V = normalize(cameraPosition - vDeckW);
    float fres = pow(1.0 - max(dot(dN, V), 0.0), 3.0);
    c *= 0.8 + 0.32 * max(dN.y, 0.0);
    c += fres * 0.16;
    c = mix(c, vec3(0.45, 0.32, 0.22), smoothstep(0.68, 0.9, blotch) * 0.25);
  } else if (dKind < 6.5) {
    // Blank direction sign: pale border, rain streaks, slight sheen. No invented lettering.
    float border = max(step(0.9, abs(dAlong)), step(0.85, abs(dAcross)));
    c = mix(c, vec3(0.78, 0.8, 0.76), border * 0.6);
    c *= 0.92 + 0.12 * dkNoise(vec2(dAlong * 7.0, dAcross));
    vec3 V = normalize(cameraPosition - vDeckW);
    c += pow(1.0 - max(dot(dN, V), 0.0), 3.0) * 0.1;
  } else if (dKind < 7.5) {
    // Plinths, trough and walkway slabs: a groove and a tone change at every segment.
    float seg = floor(dAlong / 0.65);
    c *= 0.92 + 0.14 * dkHash(vec2(seg, dAcross * 7.0));
    float groove = 1.0 - smoothstep(0.015, 0.05, abs(fract(dAlong / 0.65 + 0.5) - 0.5) * 0.65);
    c *= (1.0 - 0.22 * groove) * (0.86 + 0.14 * max(dN.y, 0.0));
  } else if (dKind < 8.5) {
    // Third-rail cover board and its insulators: joints every 4 m, dusty top, dark sides.
    float segJ = 1.0 - smoothstep(0.02, 0.06, abs(fract(dAlong / 4.0 + 0.5) - 0.5) * 4.0);
    c *= (1.0 - 0.25 * segJ) * (0.68 + 0.4 * max(dN.y, 0.0)) * (0.92 + 0.14 * blotch);
  } else {
    // Lamp head: dark housing, pale lens underneath.
    c = mix(c, vec3(0.85, 0.82, 0.68), 1.0 - smoothstep(-0.75, -0.35, dN.y));
  }
  diffuseColor.rgb = c;
}`);
  };
  detailMaterial(mat, { key: 'decks', mode: 'concrete', grain: 0.13, scale: 2.2, bump: 0.45, env: 0.05 });
  const m = new THREE.Mesh(g, mat);
  m.castShadow = m.receiveShadow = true; m.name = 'decks';
  return m;
}
