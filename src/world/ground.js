import { randomFrom } from '../util.js';
import * as THREE from 'three';
import { PAL } from '../palette.js';

/**
 * Paint the land cover, roads and contact shadows into one large canvas in the campus palette, with variation at
 * three scales (big patches here, mid noise here, fine grain in the shader). The same painter draws the minimap.
 */
export function paintGround(world, size, opts = {}) {
  const [bx0, bz0, bx1, bz1] = world.bounds;
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const g = cv.getContext('2d');
  const sx = size / (bx1 - bx0), sz = size / (bz1 - bz0);
  const P = ([x, z]) => [(x - bx0) * sx, (z - bz0) * sz];
  const poly = pts => { g.beginPath(); pts.forEach((p, i) => { const [a, b] = P(p); i ? g.lineTo(a, b) : g.moveTo(a, b); }); g.closePath(); };
  const path = pts => { g.beginPath(); pts.forEach((p, i) => { const [a, b] = P(p); i ? g.lineTo(a, b) : g.moveTo(a, b); }); };
  const rnd = randomFrom(11);
  const map = !!opts.map;

  // Base: dry Deccan grass over red earth, broken up in large soft patches.
  g.fillStyle = map ? PAL.mapLand : PAL.groundBase; g.fillRect(0, 0, size, size);
  if (!map) {
    const blot = (n, rMin, rMax, colors, alpha) => {
      for (let i = 0; i < n; i++) {
        const x = rnd() * size, y = rnd() * size, r = (rMin + rnd() * (rMax - rMin)) * sx;
        const grd = g.createRadialGradient(x, y, 0, x, y, r);
        const c = colors[(rnd() * colors.length) | 0];
        grd.addColorStop(0, c + alpha); grd.addColorStop(1, c + '00');
        g.fillStyle = grd; g.fillRect(x - r, y - r, r * 2, r * 2);
      }
    };
    blot(260, 30, 90, PAL.groundPatches, '55');
    blot(1600, 6, 20, PAL.groundPatches, '40');
  }

  // Land cover, back to front (bake sorted them).
  for (const a of world.areas) {
    const c = (map ? PAL.mapArea : PAL.area)[a.kind]; if (!c) continue;
    poly(a.pts); g.fillStyle = c; g.fill();
    if (!map && (a.kind === 'wetland' || a.kind === 'bare' || a.kind === 'spoil')) {
      // Reed beds and hyacinth mats (wetland), or dumped earth with weeds (bare): dense blotches of varied tone.
      g.save(); poly(a.pts); g.clip();
      const [x0, z0] = P([Math.min(...a.pts.map(p => p[0])), Math.min(...a.pts.map(p => p[1]))]);
      const [x1, z1] = P([Math.max(...a.pts.map(p => p[0])), Math.max(...a.pts.map(p => p[1]))]);
      const tones = a.kind === 'wetland'
        ? ['rgba(30,62,24,0.4)', 'rgba(96,140,58,0.32)', 'rgba(62,98,40,0.38)', 'rgba(126,156,82,0.28)', 'rgba(70,60,70,0.2)']
        : ['rgba(200,180,150,0.35)', 'rgba(150,120,90,0.32)', 'rgba(110,120,70,0.3)', 'rgba(220,210,190,0.3)', 'rgba(128,84,58,0.32)'];
      const n = Math.min(6000, ((x1 - x0) * (z1 - z0)) / (sx * sx * 8));
      for (let i = 0; i < n; i++) { const x = x0 + rnd() * (x1 - x0), y = z0 + rnd() * (z1 - z0), r = (0.8 + rnd() * 3) * sx; g.fillStyle = tones[(rnd() * tones.length) | 0]; g.beginPath(); g.ellipse(x, y, r, r * (0.5 + rnd() * 0.5), rnd() * 3, 0, 7); g.fill(); }
      if (a.kind === 'wetland') {
        // Dark open-water patches between the reed beds, and pale dry reed flecks on top.
        for (let i = 0, m = Math.min(240, n / 10); i < m; i++) { const x = x0 + rnd() * (x1 - x0), y = z0 + rnd() * (z1 - z0), r = (2 + rnd() * 5) * sx; g.fillStyle = rnd() > 0.4 ? 'rgba(22,42,38,0.5)' : 'rgba(34,58,48,0.45)'; g.beginPath(); g.ellipse(x, y, r, r * (0.45 + rnd() * 0.4), rnd() * 3, 0, 7); g.fill(); }
        g.fillStyle = 'rgba(196,184,120,0.35)';
        g.beginPath();
        for (let i = 0, m = Math.min(1000, n / 3); i < m; i++) g.rect(x0 + rnd() * (x1 - x0), z0 + rnd() * (z1 - z0), (0.4 + rnd() * 0.7) * sx, 0.14 * sx);
        g.fill();
      } else {
        // Laterite and spoil: damp dark patches and a speckle of pale and dark stones.
        for (let i = 0, m = Math.min(160, n / 16); i < m; i++) { const x = x0 + rnd() * (x1 - x0), y = z0 + rnd() * (z1 - z0), r = (2.5 + rnd() * 6) * sx; g.fillStyle = 'rgba(84,56,38,0.28)'; g.beginPath(); g.ellipse(x, y, r, r * 0.6, rnd() * 3, 0, 7); g.fill(); }
        for (const style of ['rgba(232,214,188,0.5)', 'rgba(96,66,44,0.5)']) {
          g.fillStyle = style; g.beginPath();
          for (let i = 0, m = Math.min(1800, n / 2); i < m; i++) { const r = (0.12 + rnd() * 0.3) * sx; g.rect(x0 + rnd() * (x1 - x0), z0 + rnd() * (z1 - z0), r, r); }
          g.fill();
        }
      }
      g.restore();
    }
    if (!map && (a.kind === 'field' || a.kind === 'grass' || a.kind === 'cemetery' || a.kind === 'religious')) {
      // Mowing stripes / tonal variation clipped to the area.
      g.save(); poly(a.pts); g.clip();
      const [x0, z0] = P([Math.min(...a.pts.map(p => p[0])), Math.min(...a.pts.map(p => p[1]))]);
      const [x1, z1] = P([Math.max(...a.pts.map(p => p[0])), Math.max(...a.pts.map(p => p[1]))]);
      if (a.kind === 'field') {
        // Dry-season Deccan outfield: faint mowing stripes under heavy straw/laterite wear,
        // not a watered Premier League green. Soft radial patches so the wear has no hard edge.
        g.fillStyle = 'rgba(255,255,230,0.035)';
        const w = 6 * sx; for (let x = x0; x < x1; x += w * 2) g.fillRect(x, z0, w, z1 - z0);
        const wear = ['196,178,110', '176,138,88', '206,190,128', '158,120,80', '110,118,62'];
        for (let i = 0; i < 150; i++) {
          const x = x0 + rnd() * (x1 - x0), y = z0 + rnd() * (z1 - z0), r = (2.5 + rnd() * 8) * sx;
          const c = wear[(rnd() * wear.length) | 0], grd = g.createRadialGradient(x, y, 0, x, y, r);
          grd.addColorStop(0, `rgba(${c},${0.18 + rnd() * 0.18})`); grd.addColorStop(1, `rgba(${c},0)`);
          g.fillStyle = grd; g.beginPath(); g.ellipse(x, y, r, r * 0.65, rnd() * 3, 0, 7); g.fill();
        }
        // Bare-earth speckle where the grass has given up entirely.
        for (const style of ['rgba(190,150,104,0.4)', 'rgba(150,112,76,0.38)']) {
          g.fillStyle = style; g.beginPath();
          for (let i = 0, m = ((x1 - x0) * (z1 - z0)) / (sx * sx * 6); i < m; i++) {
            const r = (0.15 + rnd() * 0.45) * sx;
            g.rect(x0 + rnd() * (x1 - x0), z0 + rnd() * (z1 - z0), r, r * 0.7);
          }
          g.fill();
        }
      } else {
        for (let i = 0; i < 80; i++) { const x = x0 + rnd() * (x1 - x0), y = z0 + rnd() * (z1 - z0), r = (3 + rnd() * 12) * sx; g.fillStyle = rnd() > 0.55 ? 'rgba(150,132,62,0.15)' : rnd() > 0.4 ? 'rgba(40,70,20,0.13)' : 'rgba(196,172,104,0.13)'; g.beginPath(); g.ellipse(x, y, r, r * (0.55 + rnd() * 0.4), rnd() * 3, 0, 7); g.fill(); }
      }
      g.restore();
    }
    if (!map && a.kind === 'field' && a.name && /cricket/i.test(a.name)) cricketPitch(g, a.pts, P, sx);
    if (!map && a.kind === 'plaza') {
      // Red stone paving: two-tone checker slabs (a few replaced darker), light grout, inset banding.
      g.save(); poly(a.pts); g.clip();
      const [x0, z0] = P([Math.min(...a.pts.map(p => p[0])), Math.min(...a.pts.map(p => p[1]))]), [x1, z1] = P([Math.max(...a.pts.map(p => p[0])), Math.max(...a.pts.map(p => p[1]))]);
      const cell = 1.2 * sx;
      for (let x = x0, i = 0; x < x1; x += cell, i++) for (let z = z0, j = 0; z < z1; z += cell, j++) {
        g.fillStyle = rnd() < 0.04 ? 'rgba(52,30,26,0.22)' : (i + j) % 2 ? 'rgba(255,238,215,0.09)' : 'rgba(70,26,20,0.08)';
        g.fillRect(x, z, cell, cell);
      }
      g.strokeStyle = 'rgba(240,220,200,0.35)'; g.lineWidth = 0.06 * sx; g.beginPath();
      for (let x = x0; x < x1; x += cell) { g.moveTo(x, z0); g.lineTo(x, z1); }
      for (let z = z0; z < z1; z += cell) { g.moveTo(x0, z); g.lineTo(x1, z); }
      g.stroke();
      const cx = a.pts.reduce((t, p) => t + p[0], 0) / a.pts.length, cz = a.pts.reduce((t, p) => t + p[1], 0) / a.pts.length;
      for (const [k, alpha] of [[0.88, 0.28], [0.72, 0.16]]) {
        poly(a.pts.map(([x, z]) => [cx + (x - cx) * k, cz + (z - cz) * k]));
        g.strokeStyle = `rgba(255,230,200,${alpha})`; g.lineWidth = 0.18 * sx; g.stroke();
      }
      g.restore();
    }
    if (!map && a.kind === 'parking') parkingPaint(g, a.pts, P, sx, rnd, a.name);
    if (!map && (a.kind === 'court' || a.kind === 'tennis' || a.kind === 'clay')) {
      // Worn court surface: tonal blotches, scuffs, and a faded boundary line inside the edge.
      g.save(); poly(a.pts); g.clip();
      const [x0, z0] = P([Math.min(...a.pts.map(p => p[0])), Math.min(...a.pts.map(p => p[1]))]), [x1, z1] = P([Math.max(...a.pts.map(p => p[0])), Math.max(...a.pts.map(p => p[1]))]);
      for (let i = 0; i < 34; i++) { const x = x0 + rnd() * (x1 - x0), y = z0 + rnd() * (z1 - z0), r = (1.5 + rnd() * 5) * sx; g.fillStyle = rnd() > 0.5 ? 'rgba(255,246,230,0.09)' : 'rgba(60,44,32,0.10)'; g.beginPath(); g.ellipse(x, y, r, r * 0.6, rnd() * 3, 0, 7); g.fill(); }
      g.strokeStyle = 'rgba(70,52,40,0.14)'; g.lineWidth = 0.09 * sx;
      for (let i = 0; i < 14; i++) { const x = x0 + rnd() * (x1 - x0), y = z0 + rnd() * (z1 - z0), r = (1 + rnd() * 3) * sx, a0 = rnd() * 7; g.beginPath(); g.arc(x, y, r, a0, a0 + 1 + rnd() * 2); g.stroke(); }
      const cx = a.pts.reduce((t, p) => t + p[0], 0) / a.pts.length, cz = a.pts.reduce((t, p) => t + p[1], 0) / a.pts.length;
      poly(a.pts.map(([x, z]) => [cx + (x - cx) * 0.93, cz + (z - cz) * 0.93]));
      g.strokeStyle = 'rgba(250,250,245,0.3)'; g.lineWidth = 0.1 * sx; g.stroke();
      g.restore();
    }
    if (!map && (a.kind === 'pave' || a.kind === 'garages' || a.kind === 'scrub' || a.kind === 'wood' || a.kind === 'farm')) {
      g.save(); poly(a.pts); g.clip();
      const [x0, z0] = P([Math.min(...a.pts.map(p => p[0])), Math.min(...a.pts.map(p => p[1]))]), [x1, z1] = P([Math.max(...a.pts.map(p => p[0])), Math.max(...a.pts.map(p => p[1]))]);
      const areaM = ((x1 - x0) * (z1 - z0)) / (sx * sx);
      if (a.kind === 'pave' || a.kind === 'garages') { // garages plots are hardstanding slabs (run 242)
        for (let i = 0, m = Math.min(60, areaM / 40); i < m; i++) { const x = x0 + rnd() * (x1 - x0), y = z0 + rnd() * (z1 - z0), r = (2 + rnd() * 6) * sx; g.fillStyle = rnd() > 0.5 ? 'rgba(255,244,226,0.08)' : 'rgba(72,58,44,0.09)'; g.beginPath(); g.ellipse(x, y, r, r * 0.65, rnd() * 3, 0, 7); g.fill(); }
        g.strokeStyle = 'rgba(84,70,56,0.22)'; g.lineWidth = 0.05 * sx; g.beginPath();
        for (let x = x0; x < x1; x += 1.5 * sx) { g.moveTo(x, z0); g.lineTo(x, z1); }
        for (let z = z0; z < z1; z += 1.5 * sx) { g.moveTo(x0, z); g.lineTo(x1, z); }
        g.stroke();
      } else if (a.kind === 'farm') {
        // Crop rows along the plot's long edge.
        const [cx, cz] = P([a.pts.reduce((t, p) => t + p[0], 0) / a.pts.length, a.pts.reduce((t, p) => t + p[1], 0) / a.pts.length]);
        g.translate(cx, cz); g.rotate(longEdgeAngle(a.pts));
        const diag = Math.hypot(x1 - x0, z1 - z0);
        g.strokeStyle = 'rgba(70,66,34,0.16)'; g.lineWidth = 0.5 * sx; g.beginPath();
        for (let y = -diag / 2; y < diag / 2; y += 2.2 * sx) { g.moveTo(-diag / 2, y); g.lineTo(diag / 2, y); }
        g.stroke();
      } else {
        // Scrub and woodland floor: dark canopy mottling with dry flecks.
        const tones = a.kind === 'wood' ? ['rgba(30,48,22,0.3)', 'rgba(52,74,34,0.28)', 'rgba(84,96,48,0.22)'] : ['rgba(74,80,40,0.3)', 'rgba(140,128,74,0.26)', 'rgba(96,84,48,0.28)'];
        const blobs = [[], [], []];
        for (let i = 0, m = Math.min(900, areaM / 14); i < m; i++) blobs[(rnd() * 3) | 0].push([x0 + rnd() * (x1 - x0), z0 + rnd() * (z1 - z0), (1 + rnd() * 3.4) * sx, rnd() * 3]);
        blobs.forEach((list, ti) => {
          g.fillStyle = tones[ti]; g.beginPath();
          for (const [x, y, r, rot] of list) { g.moveTo(x + r, y); g.ellipse(x, y, r, r * 0.7, rot, 0, 7); }
          g.fill();
        });
      }
      g.restore();
    }
    if (!map && a.kind === 'court' && a.pts.length > 12) badmintonLines(g, a.pts, P, sx);
  }

  // Contact shadow around every footprint. The polygons are drawn once, then blurred once: a filter on
  // each of hundreds of fills re-blurs the whole canvas every time and dominates boot.
  if (!map) {
    const off = document.createElement('canvas'); off.width = off.height = size;
    const og = off.getContext('2d');
    og.fillStyle = 'rgba(30,22,15,0.5)';
    for (const b of world.buildings) {
      og.beginPath(); b.pts.forEach((p, i) => { const [a, c] = P(p); i ? og.lineTo(a, c) : og.moveTo(a, c); }); og.closePath(); og.fill();
    }
    // Tree canopies ground themselves the same way: one soft ellipse per tree (radius capped),
    // all in a single path so ~17k trees cost one fill, plus a darker core under the big crowns.
    og.fillStyle = 'rgba(26,20,12,0.2)';
    og.beginPath();
    for (const t of world.trees ?? []) {
      const r = Math.min(t[2] * 0.55, 3.4) * sx; if (r < 0.8) continue;
      const [a, c] = P(t); og.moveTo(a + r, c); og.ellipse(a, c, r, r * 0.82, 0, 0, 7);
    }
    og.fill();
    og.fillStyle = 'rgba(26,20,12,0.15)';
    og.beginPath();
    for (const t of world.trees ?? []) {
      if (t[2] < 3.6) continue;
      const r = Math.min(t[2] * 0.28, 1.7) * sx, [a, c] = P(t);
      og.moveTo(a + r, c); og.ellipse(a, c, r, r * 0.82, 0, 0, 7);
    }
    og.fill();
    g.save(); g.filter = `blur(${Math.max(1, 2.2 * sx)}px)`; g.drawImage(off, 0, 0); g.restore();
  }

  // Roads: kerb, then surface, then markings. Small roads first so junctions with big roads stay clean.
  const RANK = { footway: 0, path: 0, steps: 0, cycleway: 0, track: 1, service: 2, living_street: 2, residential: 3, unclassified: 3, tertiary_link: 4, tertiary: 5, motorway_link: 6, trunk_link: 6, secondary: 6, primary: 7, trunk: 8, motorway: 9 };
  const roads = [...world.roads].sort((a, b) => (RANK[a.kind] ?? 0) - (RANK[b.kind] ?? 0));
  g.lineJoin = 'round'; g.lineCap = 'round';
  if (!map) {
    // Dry worn grass where feet and tyres stray off paths and campus drives; the road paint
    // drawn next covers the middle, leaving the halo.
    for (const [w, style] of [[3.2, 'rgba(178,158,96,0.13)'], [1.5, 'rgba(122,106,62,0.11)']]) {
      g.strokeStyle = style;
      for (const r of roads) {
        if (!(/footway|path|cycleway/.test(r.kind) || r.campus)) continue;
        g.lineWidth = (r.w + w) * sx; path(r.pts); g.stroke();
      }
    }
  }
  for (const pass of ['kerb', 'surface']) for (const r of roads) {
    const foot = /footway|path|steps|cycleway/.test(r.kind);
    path(r.pts);
    if (pass === 'kerb') {
      if (foot || map) continue;
      g.strokeStyle = r.unpaved ? PAL.dirtEdge : PAL.kerb; g.lineWidth = (r.w + 1.0) * sx;
    } else {
      if (map) g.strokeStyle = foot ? PAL.mapFoot : PAL.mapRoad;
      else g.strokeStyle = r.unpaved ? PAL.dirt : foot ? PAL.footway : r.surface === 'concrete' ? PAL.concreteRoad : r.campus ? PAL.campusRoad : PAL.asphalt;
      g.lineWidth = (map ? Math.max(r.w, 3) : r.w) * sx;
    }
    g.stroke();
  }
  if (!map) {
    // Unpaved tracks: a dark twin-rut band with the pale ridge left between the wheels.
    for (const [w, style] of [[1.9, 'rgba(90,64,42,0.2)'], [0.65, 'rgba(216,184,142,0.16)']]) {
      g.strokeStyle = style; g.lineWidth = w * sx;
      for (const r of roads) if (r.unpaved || r.kind === 'track') { path(r.pts); g.stroke(); }
    }
    g.setLineDash([3 * sx, 6 * sx]); g.strokeStyle = 'rgba(240,236,220,0.55)'; g.lineWidth = 0.15 * sx;
    for (const r of roads) if (/motorway|trunk|primary|secondary|tertiary/.test(r.kind) && !r.unpaved) { path(r.pts); g.stroke(); }
    g.setLineDash([]);
  }

  // Buildings on the map only (the 3D world has real ones).
  if (map) {
    for (const b of world.buildings) {
      poly(b.pts);
      for (const h of b.holes ?? []) { h.forEach((p, i) => { const [a, c] = P(p); i ? g.lineTo(a, c) : g.moveTo(a, c); }); g.closePath(); }
      g.fillStyle = b.campus ? PAL.mapCampusBuilding : PAL.mapBuilding; g.fill('evenodd');
    }
    for (const c of world.canopies) { poly(c.pts); g.fillStyle = PAL.mapCanopy; g.fill(); }
    // Campus edge.
    poly(world.campus); g.strokeStyle = PAL.mapEdge; g.lineWidth = 2; g.setLineDash([6, 5]); g.stroke(); g.setLineDash([]);
  } else {
    // Campus compound wall line.
    poly(world.campus); g.strokeStyle = 'rgba(70,52,40,0.55)'; g.lineWidth = 0.5 * sx; g.stroke();
  }
  return cv;
}

/** Direction of a polygon's longest edge, for aligning bays and crop rows to the plot. */
function longEdgeAngle(pts) {
  let best = 0, ang = 0;
  for (let i = 0; i < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length];
    const l = Math.hypot(bx - ax, bz - az);
    if (l > best) { best = l; ang = Math.atan2(bz - az, bx - ax); }
  }
  return ang;
}

function parkingPaint(g, pts, P, sx, rnd, name) {
  // Faded bay lines in rows along the plot's long edge (5 m bays, 6 m aisles), tonal wear, oil stains.
  g.save();
  g.beginPath(); pts.forEach((p, i) => { const [a, b] = P(p); i ? g.lineTo(a, b) : g.moveTo(a, b); }); g.closePath(); g.clip();
  const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]);
  const [x0, z0] = P([Math.min(...xs), Math.min(...zs)]), [x1, z1] = P([Math.max(...xs), Math.max(...zs)]);
  for (let i = 0; i < 46; i++) { const x = x0 + rnd() * (x1 - x0), y = z0 + rnd() * (z1 - z0), r = (3 + rnd() * 9) * sx; g.fillStyle = rnd() > 0.5 ? 'rgba(255,248,236,0.07)' : 'rgba(52,48,44,0.09)'; g.beginPath(); g.ellipse(x, y, r, r * 0.6, rnd() * 3, 0, 7); g.fill(); }
  const [cx, cz] = P([xs.reduce((t, v) => t + v, 0) / xs.length, zs.reduce((t, v) => t + v, 0) / zs.length]);
  g.translate(cx, cz); g.rotate(longEdgeAngle(pts));
  const diag = Math.hypot(x1 - x0, z1 - z0);
  // Motorcycle lots (BMRCL metro parking) paint 1 m two-wheeler slots in
  // 2.2 m-deep rows, not 2.6 m car bays.
  const moto = /Metro Parking/.test(name ?? '');
  const bay = (moto ? 1.0 : 2.6) * sx, depth = (moto ? 2.2 : 5) * sx, period = (moto ? 5.4 : 11) * sx;
  g.strokeStyle = `rgba(240,236,222,${moto ? 0.55 : 0.38})`; g.lineWidth = (moto ? 0.09 : 0.12) * sx; g.beginPath();
  for (let y = -diag / 2; y < diag / 2; y += period) {
    g.moveTo(-diag / 2, y); g.lineTo(diag / 2, y);
    g.moveTo(-diag / 2, y + depth); g.lineTo(diag / 2, y + depth);
    for (let x = -diag / 2; x < diag / 2; x += bay) { g.moveTo(x, y); g.lineTo(x, y + depth); }
  }
  g.stroke();
  const stains = Math.min(90, ((x1 - x0) * (z1 - z0)) / (sx * sx * 350));
  for (let i = 0; i < stains; i++) {
    const x = (rnd() - 0.5) * diag * 0.8, y = (rnd() - 0.5) * diag * 0.8, r = (0.5 + rnd() * 1.1) * sx;
    g.fillStyle = `rgba(28,26,26,${0.16 + rnd() * 0.16})`;
    g.beginPath(); g.ellipse(x, y, r, r * (0.5 + rnd() * 0.4), rnd() * 3, 0, 7); g.fill();
  }
  g.restore();
}

export function basketballLines(g, C, P, sx) {
  // FIBA court on the terracotta plot, as in the campus photo: white lines, a teal centre circle, darker keys
  // and orange free-throw circles.
  const [px, pz] = P(C.c), L = C.len / 2, W = C.w / 2, m = v => v * sx;
  g.save(); g.translate(px, pz); g.rotate(-C.rot);
  g.fillStyle = 'rgba(150,62,42,0.55)'; g.fillRect(m(-W), m(-L), m(2 * W), m(2 * L));
  for (const e of [-1, 1]) {
    g.fillStyle = 'rgba(120,48,36,0.55)'; g.fillRect(m(-2.45), e < 0 ? m(-L) : m(L - 5.8), m(4.9), m(5.8));
    g.fillStyle = 'rgba(232,140,52,0.8)'; g.beginPath(); g.arc(0, m(e * (L - 5.8)), m(1.8), 0, 7); g.fill();
  }
  g.fillStyle = 'rgba(40,150,170,0.9)'; g.beginPath(); g.arc(0, 0, m(1.8), 0, 7); g.fill();
  g.strokeStyle = 'rgba(250,248,240,0.9)'; g.lineWidth = m(0.08);
  g.strokeRect(m(-W), m(-L), m(2 * W), m(2 * L));
  g.beginPath(); g.moveTo(m(-W), 0); g.lineTo(m(W), 0); g.stroke();
  g.beginPath(); g.arc(0, 0, m(1.8), 0, 7); g.stroke();
  for (const e of [-1, 1]) {
    const yb = e * L, hoop = e * (L - 1.575);
    g.strokeRect(m(-2.45), e < 0 ? m(-L) : m(L - 5.8), m(4.9), m(5.8));
    g.beginPath(); g.arc(0, m(e * (L - 5.8)), m(1.8), 0, 7); g.stroke();
    // Three-point line: straight 0.9 m in from each side, then a 6.75 m arc round the hoop.
    const a = Math.acos(6.6 / 6.75), y1 = hoop - e * 6.75 * Math.sin(a);
    g.beginPath(); g.moveTo(m(-6.6), m(yb)); g.lineTo(m(-6.6), m(y1));
    if (e < 0) g.arc(0, m(hoop), m(6.75), Math.PI - a, a, true); else g.arc(0, m(hoop), m(6.75), Math.PI + a, -a);
    g.lineTo(m(6.6), m(yb)); g.stroke();
  }
  g.restore();
}

function badmintonLines(g, pts, P, sx) {
  // A doubles badminton court (13.4 x 6.1 m) painted on the theatre floor.
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const [px, pz] = P([cx, cz]);
  g.save(); g.translate(px, pz); g.strokeStyle = 'rgba(250,250,245,0.85)'; g.lineWidth = 0.05 * sx;
  g.strokeRect(-3.05 * sx, -6.7 * sx, 6.1 * sx, 13.4 * sx); g.strokeRect(-2.59 * sx, -6.7 * sx, 5.18 * sx, 13.4 * sx);
  for (const z of [-1.98, 1.98, -5.94, 5.94]) { g.beginPath(); g.moveTo(-3.05 * sx, z * sx); g.lineTo(3.05 * sx, z * sx); g.stroke(); }
  g.beginPath(); g.moveTo(0, -6.7 * sx); g.lineTo(0, -1.98 * sx); g.moveTo(0, 1.98 * sx); g.lineTo(0, 6.7 * sx); g.stroke();
  g.restore();
}

function cricketPitch(g, pts, P, sx) {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const [px, pz] = P([cx, cz]);
  // Traced from Google satellite (z19, Dec 2026): a worn, paler square about 26 x 35 m around one wide clay
  // block of strips (16 x 32 m, near north-south), and a bare patch of red earth east of it at mid-on.
  g.save(); g.translate(px, pz - 3 * sx); g.rotate((-5 * Math.PI) / 180);
  g.fillStyle = 'rgba(196,190,128,0.45)'; g.fillRect(-13 * sx, -17.5 * sx, 26 * sx, 35 * sx);
  for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,235,0.05)' : 'rgba(70,90,40,0.05)'; g.fillRect((-13 + i * 3.25) * sx, -17.5 * sx, 3.25 * sx, 35 * sx); }
  g.fillStyle = '#b98a62'; g.fillRect(-8 * sx, -16 * sx, 16 * sx, 32 * sx);
  for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? 'rgba(150,104,72,0.55)' : 'rgba(214,170,128,0.45)'; g.fillRect((-7 + i * 2.4) * sx, -15 * sx, 2.2 * sx, 30 * sx); }
  // The match strip down the middle, paler and cracked from play.
  g.fillStyle = 'rgba(228,198,152,0.4)'; g.fillRect(-1.5 * sx, -13 * sx, 3 * sx, 26 * sx);
  const rnd = randomFrom(23);
  g.strokeStyle = 'rgba(120,84,56,0.35)'; g.lineWidth = 0.045 * sx;
  for (let i = 0; i < 26; i++) {
    const x = (rnd() - 0.5) * 2.6 * sx, y = (rnd() - 0.5) * 24 * sx;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 0.8 * sx, y + (0.4 + rnd()) * sx); g.stroke();
  }
  // Bowler's footmarks: scuffed pale patches at the delivery stride and follow-through, both ends.
  for (const e of [-1, 1]) for (let i = 0; i < 42; i++) {
    const x = (rnd() - 0.5) * 1.7 * sx, y = e * (8.2 + rnd() * 2.6) * sx, r = (0.14 + rnd() * 0.3) * sx;
    g.fillStyle = `rgba(238,222,188,${0.25 + rnd() * 0.35})`;
    g.beginPath(); g.ellipse(x, y, r * 0.55, r, rnd() * 0.6 - 0.3, 0, 7); g.fill();
  }
  // Creases at both ends: bowling crease through the stumps, popping crease 1.22 m in front,
  // return creases joining them.
  g.fillStyle = 'rgba(255,255,255,0.85)';
  for (const e of [-1, 1]) {
    g.fillRect(-1.32 * sx, (e * 10.06 - 0.035) * sx, 2.64 * sx, 0.07 * sx);
    g.fillRect(-1.83 * sx, (e * 8.84 - 0.035) * sx, 3.66 * sx, 0.07 * sx);
    for (const x of [-1.32, 1.32]) g.fillRect((x - 0.035) * sx, (e < 0 ? -11.4 : 8.84) * sx, 0.07 * sx, 2.56 * sx);
  }
  g.restore();
  g.save(); g.translate(px + 21 * sx, pz - 15 * sx);
  const grd = g.createRadialGradient(0, 0, 0, 0, 0, 9 * sx); grd.addColorStop(0, 'rgba(168,98,66,0.9)'); grd.addColorStop(0.7, 'rgba(168,98,66,0.55)'); grd.addColorStop(1, 'rgba(168,98,66,0)');
  g.fillStyle = grd; g.scale(1, 0.6); g.beginPath(); g.arc(0, 0, 9 * sx, 0, 7); g.fill();
  g.restore();
  // Outfield wear: straw and laterite showing through, heaviest near the rope where fielders
  // patrol and around the 30-yard circle, clear of the square.
  {
    const rnd = randomFrom(41);
    const tones = ['198,180,112', '178,140,90', '164,124,84', '210,194,132'];
    g.save(); g.translate(px, pz);
    for (let i = 0; i < 170; i++) {
      const ang = rnd() * Math.PI * 2, rad = (16 + Math.pow(rnd(), 0.7) * 42) * sx;
      const x = Math.cos(ang) * rad, y = Math.sin(ang) * rad;
      if (Math.abs(x) < 15 * sx && Math.abs(y) < 21 * sx) continue; // keep off the square
      const r = (2 + rnd() * 6) * sx, c = tones[(rnd() * tones.length) | 0];
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, `rgba(${c},${0.2 + rnd() * 0.22})`); grd.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = grd; g.beginPath(); g.ellipse(x, y, r, r * 0.6, rnd() * 3, 0, 7); g.fill();
    }
    g.restore();
  }
  g.save(); g.translate(px, pz);
  // Boundary rope shadow + worn line painted exactly under the 3D rope ring
  // (the ground polygon scaled 0.94, as props/life draw it) — the old r=60 m
  // circle sat metres inside the real rope and put the sightscreens on it.
  const ring = pts.map(([x, z]) => [(x - cx) * 0.94 * sx, (z - cz) * 0.94 * sx]);
  const ringPath = (ox, oz) => { g.beginPath(); ring.forEach(([x, y], i) => i ? g.lineTo(x + ox, y + oz) : g.moveTo(x + ox, y + oz)); g.closePath(); };
  g.strokeStyle = 'rgba(30,40,20,0.3)'; g.lineWidth = 0.42 * sx; ringPath(0.32 * sx, 0.32 * sx); g.stroke();
  g.strokeStyle = 'rgba(226,214,178,0.5)'; g.lineWidth = 0.55 * sx; ringPath(0, 0); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 0.22 * sx; g.setLineDash([2.2 * sx, 0.35 * sx]);
  ringPath(0, 0); g.stroke(); g.setLineDash([]);
  // 30-yard circle, faint.
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 0.15 * sx; g.beginPath(); g.ellipse(0, 0, 27 * sx, 30 * sx, 0, 0, 7); g.stroke();
  g.restore();
}

/** Small tiling value-noise texture for fine ground grain and grass breakup (read in shaders). */
export function noiseTexture(n = 256) {
  const data = new Uint8Array(n * n * 4);
  const rnd = randomFrom(3);
  for (let i = 0; i < n * n; i++) { const v = (rnd() * 255) | 0; data[i * 4] = v; data[i * 4 + 1] = (rnd() * 255) | 0; data[i * 4 + 2] = (rnd() * 255) | 0; data[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
