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

  // Contact shadow (ambient occlusion) around every building and canopy footprint.
  if (!map) {
    g.save(); g.filter = `blur(${Math.max(1, 2.2 * sx)}px)`; g.fillStyle = 'rgba(30,22,15,0.5)';
    for (const b of world.buildings) { poly(b.pts); g.fill(); }
    g.restore();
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
  g.save(); g.translate(px, pz); g.rotate((18 * Math.PI) / 180);
  for (const dx of [-3.2, 3.2]) {
    g.fillStyle = '#c9b27d'; g.fillRect((dx - 1.5) * sx, -10.5 * sx, 3 * sx, 21 * sx);
    g.fillStyle = 'rgba(255,255,255,0.8)';
    for (const y of [-9, 9]) g.fillRect((dx - 1.5) * sx, y * sx, 3 * sx, 0.12 * sx);
  }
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
