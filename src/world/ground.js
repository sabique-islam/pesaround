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
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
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
        ? ['rgba(30,62,24,0.35)', 'rgba(96,140,58,0.30)', 'rgba(62,98,40,0.35)', 'rgba(120,150,80,0.25)', 'rgba(70,60,70,0.18)']
        : ['rgba(200,180,150,0.35)', 'rgba(150,120,90,0.30)', 'rgba(110,120,70,0.30)', 'rgba(220,210,190,0.30)'];
      const n = Math.min(6000, ((x1 - x0) * (z1 - z0)) / (sx * sx * 8));
      for (let i = 0; i < n; i++) { const x = x0 + rnd() * (x1 - x0), y = z0 + rnd() * (z1 - z0), r = (0.8 + rnd() * 3) * sx; g.fillStyle = tones[(rnd() * tones.length) | 0]; g.beginPath(); g.ellipse(x, y, r, r * (0.5 + rnd() * 0.5), rnd() * 3, 0, 7); g.fill(); }
      g.restore();
    }
    if (!map && (a.kind === 'field' || a.kind === 'grass')) {
      // Mowing stripes / tonal variation clipped to the area.
      g.save(); poly(a.pts); g.clip();
      const [x0, z0] = P([Math.min(...a.pts.map(p => p[0])), Math.min(...a.pts.map(p => p[1]))]);
      const [x1, z1] = P([Math.max(...a.pts.map(p => p[0])), Math.max(...a.pts.map(p => p[1]))]);
      if (a.kind === 'field') {
        g.fillStyle = 'rgba(255,255,230,0.06)';
        const w = 6 * sx; for (let x = x0; x < x1; x += w * 2) g.fillRect(x, z0, w, z1 - z0);
      } else {
        for (let i = 0; i < 40; i++) { const x = x0 + rnd() * (x1 - x0), y = z0 + rnd() * (z1 - z0), r = (4 + rnd() * 12) * sx; g.fillStyle = rnd() > 0.5 ? 'rgba(120,110,50,0.12)' : 'rgba(40,70,20,0.10)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
      }
      g.restore();
    }
    if (!map && a.kind === 'field' && a.name && /cricket/i.test(a.name)) cricketPitch(g, a.pts, P, sx);
    if (!map && a.kind === 'plaza') {
      // Red stone paving with a light grout grid.
      g.save(); poly(a.pts); g.clip(); g.strokeStyle = 'rgba(240,220,200,0.35)'; g.lineWidth = 0.06 * sx;
      const [x0, z0] = P([Math.min(...a.pts.map(p => p[0])), Math.min(...a.pts.map(p => p[1]))]), [x1, z1] = P([Math.max(...a.pts.map(p => p[0])), Math.max(...a.pts.map(p => p[1]))]);
      for (let x = x0; x < x1; x += 1.2 * sx) { g.beginPath(); g.moveTo(x, z0); g.lineTo(x, z1); g.stroke(); }
      for (let z = z0; z < z1; z += 1.2 * sx) { g.beginPath(); g.moveTo(x0, z); g.lineTo(x1, z); g.stroke(); }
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
    g.save(); g.filter = `blur(${Math.max(1, 2.2 * sx)}px)`; g.drawImage(off, 0, 0); g.restore();
  }

  // Roads: kerb, then surface, then markings. Small roads first so junctions with big roads stay clean.
  const RANK = { footway: 0, path: 0, steps: 0, cycleway: 0, track: 1, service: 2, living_street: 2, residential: 3, unclassified: 3, tertiary_link: 4, tertiary: 5, motorway_link: 6, trunk_link: 6, secondary: 6, primary: 7, trunk: 8, motorway: 9 };
  const roads = [...world.roads].sort((a, b) => (RANK[a.kind] ?? 0) - (RANK[b.kind] ?? 0));
  g.lineJoin = 'round'; g.lineCap = 'round';
  for (const pass of ['kerb', 'surface']) for (const r of roads) {
    const foot = /footway|path|steps|cycleway/.test(r.kind);
    path(r.pts);
    if (pass === 'kerb') {
      if (foot || map) continue;
      g.strokeStyle = r.unpaved ? PAL.dirtEdge : PAL.kerb; g.lineWidth = (r.w + 1.0) * sx;
    } else {
      if (map) g.strokeStyle = foot ? PAL.mapFoot : PAL.mapRoad;
      else g.strokeStyle = r.unpaved ? PAL.dirt : foot ? PAL.footway : r.campus ? PAL.campusRoad : PAL.asphalt;
      g.lineWidth = (map ? Math.max(r.w, 3) : r.w) * sx;
    }
    g.stroke();
  }
  if (!map) {
    g.setLineDash([3 * sx, 6 * sx]); g.strokeStyle = 'rgba(240,236,220,0.55)'; g.lineWidth = 0.15 * sx;
    for (const r of roads) if (/motorway|trunk|primary|secondary|tertiary/.test(r.kind) && !r.unpaved) { path(r.pts); g.stroke(); }
    g.setLineDash([]);
  }

  // Buildings on the map only (the 3D world has real ones).
  if (map) {
    for (const b of world.buildings) { poly(b.pts); g.fillStyle = b.campus ? PAL.mapCampusBuilding : PAL.mapBuilding; g.fill(); }
    for (const c of world.canopies) { poly(c.pts); g.fillStyle = PAL.mapCanopy; g.fill(); }
    // Campus edge.
    poly(world.campus); g.strokeStyle = PAL.mapEdge; g.lineWidth = 2; g.setLineDash([6, 5]); g.stroke(); g.setLineDash([]);
  } else {
    // Campus compound wall line.
    poly(world.campus); g.strokeStyle = 'rgba(70,52,40,0.55)'; g.lineWidth = 0.5 * sx; g.stroke();
  }
  return cv;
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
  g.fillStyle = '#b98a62'; g.fillRect(-8 * sx, -16 * sx, 16 * sx, 32 * sx);
  for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? 'rgba(150,104,72,0.55)' : 'rgba(214,170,128,0.45)'; g.fillRect((-7 + i * 2.4) * sx, -15 * sx, 2.2 * sx, 30 * sx); }
  g.fillStyle = 'rgba(255,255,255,0.85)';
  for (const y of [-10.06, 10.06]) g.fillRect(-1.5 * sx, y * sx, 3 * sx, 0.12 * sx);
  g.restore();
  g.save(); g.translate(px + 21 * sx, pz - 15 * sx);
  const grd = g.createRadialGradient(0, 0, 0, 0, 0, 9 * sx); grd.addColorStop(0, 'rgba(168,98,66,0.9)'); grd.addColorStop(0.7, 'rgba(168,98,66,0.55)'); grd.addColorStop(1, 'rgba(168,98,66,0)');
  g.fillStyle = grd; g.scale(1, 0.6); g.beginPath(); g.arc(0, 0, 9 * sx, 0, 7); g.fill();
  g.restore();
  g.save(); g.translate(px, pz);
  // Boundary rope and the 30-yard circle.
  g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 0.25 * sx; g.beginPath(); g.ellipse(0, 0, 60 * sx, 60 * sx, 0, 0, 7); g.stroke();
  // 30-yard circle, faint.
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 0.15 * sx; g.beginPath(); g.ellipse(0, 0, 27 * sx, 30 * sx, 0, 0, 7); g.stroke();
  g.restore();
}

/** Small tiling value-noise texture for fine ground grain and grass breakup (read in shaders). */
export function noiseTexture(n = 256) {
  const data = new Uint8Array(n * n * 4);
  let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n * n; i++) { const v = (rnd() * 255) | 0; data[i * 4] = v; data[i * 4 + 1] = (rnd() * 255) | 0; data[i * 4 + 2] = (rnd() * 255) | 0; data[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
