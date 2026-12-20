import * as THREE from 'three';
import { detailMaterial } from '../surface.js';
import { partGeometry } from '../character.js';

// Namma Metro Yellow Line, built properly: the two elevated stations the baked world already
// reserves slabs for (Beratena Agrahara and Electronic City, either side of PES EC on Hosur Road),
// side platforms under the signature yellow barrel canopy, concourse with fare gates, stairs /
// escalators / lifts down to street entrances, bilingual signage, and six-car trains that run a
// timetable, dwell with doors open, take passengers — including the player, who can ride between
// the stations. Ring Road has no operating station (the Orange Line is still years out), so it
// gets construction hoarding instead of a fake one. Everything procedural; no imported assets.

const YELLOW = '#f2c230', YELLOW_D = '#d9a91f', CONC = '#b8b2a6', CONC_D = '#8f897d',
  STEEL = '#5a6068', DARK = '#232a31', GLASS = '#46586a', FLOOR = '#a8a296', TACTILE = '#e8c832';

const STATION_INFO = {
  'Beratena Agrahara Metro': { name: 'Beratena Agrahara', kn: 'ಬೆರಟೇನ ಅಗ್ರಹಾರ', code: 'BEAG' },
  'Electronic City Metro': { name: 'Electronic City', kn: 'ಎಲೆಕ್ಟ್ರಾನಿಕ್ ಸಿಟಿ', code: 'ELCT' },
};
// Real neighbouring stations just outside the baked bounds, at their real coordinates
// (origin 12.86161, 77.66454; x = dlon*108530, z = -dlat*110700). Hosa Road is
// 12.87078, 77.65248; Infosys Foundation Konappana Agrahara is 12.84649, 77.67112.
// The viaduct and a low-detail Hosur Road corridor are extended procedurally to
// reach them; the remaining 12 stations stay destination-board/route-map real
// (Singasandra is 3 km away, Bommasandra 5.3 km — faking them nearby would break
// the pixel-perfect standard). Infosys Foundation uniquely has half-height
// platform screen doors and a skywalk into the Infosys campus.
const EXT_STATIONS = [
  { name: 'Hosa Road', kn: 'ಹೊಸ ರಸ್ತೆ', code: 'HSRD', x: -1309, z: -1015 },
  { name: 'Infosys Foundation Konappana Agrahara', kn: 'ಇನ್ಫೋಸಿಸ್ ಫೌಂಡೇಷನ್ ಕೋನಪ್ಪನ ಅಗ್ರಹಾರ', code: 'IFKA', x: 714, z: 1674, psd: true, skywalk: true },
];
const LINE = ['Rashtreeya Vidyalaya Road', 'Ragigudda', 'Jayadeva Hospital', 'BTM Layout',
  'Central Silk Board', 'Bommanahalli', 'Hongasandra', 'Kudlu Gate', 'Singasandra',
  'Hosa Road', 'Beratena Agrahara', 'Electronic City', 'Infosys Foundation Konappana Agrahara',
  'Huskur Road', 'Biocon Hebbagodi', 'Delta Electronics Bommasandra'];

// Merged vertex-coloured geometry batch: boxes and cylinders in a local frame, one draw call.
class Batch {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.c = new THREE.Color(); }
  add(geo, hex) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (!g.attributes.normal) g.computeVertexNormals();
    this.c.set(hex);
    this.pos.push(...g.attributes.position.array);
    this.nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) this.col.push(this.c.r, this.c.g, this.c.b);
    return this;
  }
  box(w, h, d, x, y, z, hex, ry = 0, rz = 0, rx = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz); if (ry) g.rotateY(ry);
    return this.add(g.translate(x, y, z), hex);
  }
  cyl(r0, r1, h, x, y, z, hex, seg = 10, rx = 0, rz = 0) {
    const g = new THREE.CylinderGeometry(r0, r1, h, seg);
    if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz);
    return this.add(g.translate(x, y, z), hex);
  }
  mesh(mat, shadow = true) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.castShadow = shadow; m.receiveShadow = shadow;
    return m;
  }
}

function signTexture(draw, w = 1024, h = 256) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return tex;
}
const KN_FONT = "'Noto Sans Kannada', 'Nirmala UI', sans-serif";
function stationBoard(info) {
  return signTexture((x, W, H) => {
    x.fillStyle = '#17283f'; x.fillRect(0, 0, W, H);
    x.fillStyle = YELLOW; x.fillRect(0, 0, W, 18); x.fillRect(0, H - 18, W, 18);
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = `700 ${H * 0.34}px 'JetBrains Mono', monospace`;
    x.fillText(info.name.toUpperCase(), W / 2, H * 0.36);
    x.font = `600 ${H * 0.3}px ${KN_FONT}`;
    x.fillText(info.kn, W / 2, H * 0.72);
  });
}
function platformBoard(n, dest, destKn) {
  return signTexture((x, W, H) => {
    x.fillStyle = '#17283f'; x.fillRect(0, 0, W, H);
    x.fillStyle = YELLOW; x.beginPath(); x.arc(H * 0.5, H * 0.5, H * 0.38, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#17283f'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = `800 ${H * 0.5}px 'JetBrains Mono', monospace`;
    x.fillText(String(n), H * 0.5, H * 0.52);
    x.fillStyle = '#fff'; x.textAlign = 'left';
    x.font = `700 ${H * 0.3}px 'JetBrains Mono', monospace`;
    x.fillText(`Platform ${n} · ${dest}`, H * 1.05, H * 0.34);
    x.font = `600 ${H * 0.28}px ${KN_FONT}`;
    x.fillText(destKn, H * 1.05, H * 0.72);
  }, 1400, 220);
}
function routeMapTex(here) {
  return signTexture((x, W, H) => {
    x.fillStyle = '#f4f1e8'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#17283f'; x.textAlign = 'left'; x.textBaseline = 'middle';
    x.font = `800 ${H * 0.09}px 'JetBrains Mono', monospace`;
    x.fillText('YELLOW LINE · ಹಳದಿ ಮಾರ್ಗ', 36, H * 0.1);
    const y = H * 0.42, x0 = 60, x1 = W - 60;
    x.strokeStyle = YELLOW_D; x.lineWidth = 14;
    x.beginPath(); x.moveTo(x0, y); x.lineTo(x1, y); x.stroke();
    LINE.forEach((s, i) => {
      const px = x0 + (x1 - x0) * i / (LINE.length - 1);
      x.fillStyle = s === here ? '#c0392b' : '#17283f';
      x.beginPath(); x.arc(px, y, s === here ? 17 : 11, 0, Math.PI * 2); x.fill();
      x.save(); x.translate(px, y + 26); x.rotate(Math.PI / 4);
      x.fillStyle = '#333'; x.font = `600 ${H * 0.052}px 'JetBrains Mono', monospace`;
      x.textAlign = 'left'; x.fillText(s, 0, 0); x.restore();
    });
    x.fillStyle = '#c0392b'; x.font = `800 ${H * 0.07}px 'JetBrains Mono', monospace`;
    x.fillText('YOU ARE HERE · ನೀವು ಇಲ್ಲಿದ್ದೀರಿ · ₹10 one stop · RV Road–Bommasandra ₹70', 36, H * 0.9);
  }, 1600, 520);
}
function smallBoard(lines, bg = '#17283f', fg = '#fff') {
  return signTexture((x, W, H) => {
    x.fillStyle = bg; x.fillRect(0, 0, W, H);
    x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
    lines.forEach((ln, i) => {
      x.font = `${i ? 600 : 800} ${H * (lines.length > 1 ? 0.3 : 0.42)}px ${/[\u0C80-\u0CFF]/.test(ln) ? KN_FONT : "'JetBrains Mono', monospace"}`;
      x.fillText(ln, W / 2, H * (lines.length > 1 ? 0.3 + i * 0.42 : 0.5));
    });
  }, 768, 256);
}
function plane(tex, w, h, x, y, z, ry = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
    new THREE.MeshLambertMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.32 }));
  m.position.set(x, y, z); m.rotation.y = ry;
  return m;
}

// One Yellow Line car. +z forward, origin at rail head. Cab cars carry the black mask, destination
// box and headlights; intermediates are plain. Doors are separate sliding panels (see below), the
// doorway itself is a dark, lit interior slot with seats and poles behind it.
function carGeometry(cab) {
  const b = new Batch();
  b.box(2.88, 1.15, 20.8, 0, 1.55, 0, '#c9ccd0');                 // lower bodyside
  b.box(2.92, 0.34, 20.84, 0, 1.18, 0, YELLOW);                   // Yellow Line band
  b.box(2.88, 0.32, 20.8, 0, 0.82, 0, '#8f959b');                 // skirt
  b.box(2.8, 0.95, 20.8, 0, 2.62, 0, '#d4d7da');                  // upper bodyside
  for (const sx of [-1, 1]) {                                     // window band, pillared
    for (let i = 0; i < 9; i++) b.box(0.06, 0.82, 1.72, sx * 1.42, 2.66, -8.8 + i * 2.2, DARK);
    for (const z of [-8.6, -3.4, 1.8, 7.0]) {                    // doorways: lit interior slot
      b.box(0.1, 1.92, 1.34, sx * 1.4, 1.98, z, '#3a4148');
      b.box(0.06, 1.7, 1.2, sx * 1.33, 1.98, z, '#cfd6da');
      b.cyl(0.025, 0.025, 1.9, sx * 1.28, 1.98, z, '#aeb4ba', 6);
    }
    b.box(0.05, 0.1, 20.6, sx * 1.45, 3.12, 0, YELLOW_D);         // cantrail stripe
  }
  b.cyl(1.42, 1.42, 20.6, 0, 3.06, 0, '#a9aeb3', 14, Math.PI / 2); // rounded roof
  for (const z of [-6, 0, 6]) b.box(1.9, 0.3, 3.4, 0, 3.72, z, '#7e858b'); // AC pods
  for (const z of [-7.2, 7.2]) { b.box(2.2, 0.7, 3.0, 0, 0.42, z, '#1d1f22'); b.box(2.5, 0.28, 3.4, 0, 0.16, z, '#26292e'); }
  if (cab) {
    b.box(2.7, 2.5, 0.5, 0, 2.1, 10.35, '#1d2126');               // black cab mask
    b.box(2.3, 1.05, 0.12, 0, 2.72, 10.62, '#10161c');            // windshield
    b.box(1.7, 0.3, 0.1, 0, 3.42, 10.6, '#0d0d0d');               // destination box
    b.box(2.72, 0.3, 0.3, 0, 1.18, 10.5, YELLOW);                 // stripe across the nose
    for (const x of [-0.95, 0.95]) {
      b.box(0.34, 0.22, 0.1, x, 1.62, 10.64, '#fff3cf');          // LED headlights
      b.box(0.2, 0.12, 0.1, x, 1.34, 10.64, '#c0392b');           // tail markers
    }
  } else {
    b.box(2.6, 2.4, 0.24, 0, 2.05, 10.42, '#9aa0a4');             // gangway bellows
    b.box(2.6, 2.4, 0.24, 0, 2.05, -10.42, '#9aa0a4');
  }
  return b;
}
const DOOR_Z = [-8.6, -3.4, 1.8, 7.0];
function doorGeometry() {
  const b = new Batch();
  b.box(0.07, 1.92, 0.66, 0, 0, 0, '#b9bec4');
  b.box(0.08, 0.78, 0.44, 0, 0.42, 0, DARK);
  b.box(0.08, 0.3, 0.66, 0, -0.78, 0, YELLOW);
  return b;
}

export function buildMetro(world, heightAt, phys) {
  const group = new THREE.Group(); group.name = 'metro';
  const mat = detailMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }),
    { key: 'metro', mode: 'generic', grain: 0.1, scale: 1.4, bump: 0.3, env: 0.12 });
  // The canopy puts the whole platform in shadow, where hemisphere light alone renders cream as
  // mustard (down-facing normals take the brown ground colour) and concrete near-black. Real
  // stations are filled by bounce off the platform floor and their own lighting, so the ceiling
  // sheet and LED strips carry a warm emissive, and the shadow-side walls a weaker one.
  const ceilMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#fff6e8', emissiveIntensity: 0.3 });
  const bounceMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#f2e8d5', emissiveIntensity: 0.13 });
  // Glazing in canopy shadow has no sky to reflect in a Lambert world; a cool emissive stands in.
  const glassMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#7d99ad', emissiveIntensity: 0.22 });
  const railDecks = (world.decks ?? []).filter(d => d.kind === 'rail' && d.pts.length > 3);
  const stationPlaces = (world.places ?? []).filter(p => STATION_INFO[p.name]);

  if (!stationPlaces.length || railDecks.length < 2) {
    // Ring Road: no operating station yet. Orange Line construction hoarding by the gate road,
    // so the map stays honest about what is actually there.
    const spawn = world.spawn ?? { x: 0, z: 0 };
    const b = new Batch();
    const hx = spawn.x - 26, hz = spawn.z + 34, hy = heightAt(hx, hz);
    for (let i = 0; i < 7; i++) {
      b.box(4.4, 2.6, 0.12, hx + i * 4.5, hy + 1.3, hz, i % 2 ? '#e8e2d4' : '#f0b429');
      b.box(0.14, 2.8, 0.14, hx + i * 4.5 - 2.2, hy + 1.4, hz - 0.2, STEEL);
    }
    const hoard = b.mesh(mat); group.add(hoard);
    const board = plane(smallBoard(['NAMMA METRO · ORANGE LINE', 'ನಮ್ಮ ಮೆಟ್ರೋ · ಕಿತ್ತಳೆ ಮಾರ್ಗ']), 9, 2.2, hx + 13.5, hy + 1.45, hz + 0.09);
    group.add(board);
    phys?.push([[[hx - 2.4, hz - 0.3], [hx + 29.4, hz - 0.3], [hx + 29.4, hz + 0.3], [hx - 2.4, hz + 0.3]], hy, hy + 2.6]);
    return { group, stations: [], update() {}, prompt: () => '', interact: () => false, riding: null };
  }

  // Extend both tracks beyond the baked decks to the real neighbouring stations
  // (Hosa Road NW, Infosys Foundation SE) and on into the distance toward
  // Singasandra / Huskur Road, so trains arrive from and depart to somewhere real
  // instead of stopping dead at the world edge.
  const extDecks = railDecks.slice(0, 2).map((d, ti) => {
    const pts = d.pts.map(q => [...q]);
    const seBound = pts[pts.length - 1][1] > pts[0][1]; // track 0 runs NW -> SE
    const off = ti === 0 ? 2.8 : -2.8;
    const bez = (a, c, b, n) => {
      const out = [];
      for (let i = 1; i <= n; i++) {
        const t = i / n, u = 1 - t;
        out.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0],
                  u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]);
      }
      return out;
    };
    // Centreline targets with this track's lateral offset.
    const target = (st, beyond) => {
      const dx = beyond[0] - st.x, dz = beyond[1] - st.z, l = Math.hypot(dx, dz) || 1;
      const px = dz / l, pz = -dx / l;
      return {
        station: [st.x + px * off, st.z + pz * off],
        beyond: [st.x + dx * 0.42 + px * off, st.z + dz * 0.42 + pz * off],
      };
    };
    const nw = target(EXT_STATIONS[0], [-2123, -2112]); // toward Singasandra
    const se = target(EXT_STATIONS[1], [1411, 2502]);   // toward Huskur Road
    const nwEnd = seBound ? pts[0] : pts[pts.length - 1];
    const seEnd = seBound ? pts[pts.length - 1] : pts[0];
    const nwExt = [...bez(nwEnd, nw.station, nw.station, 6), ...bez(nw.station, nw.beyond, nw.beyond, 5).slice(1)];
    const seExt = [...bez(seEnd, se.station, se.station, 10), ...bez(se.station, se.beyond, se.beyond, 5).slice(1)];
    const full = seBound
      ? [...nwExt.reverse(), ...pts, ...seExt]
      : [...seExt.reverse(), ...pts, ...nwExt];
    return { ...d, pts: full, extFrom: seBound ? nwExt.length : seExt.length,
      extTo: full.length - (seBound ? seExt.length : nwExt.length) };
  });

  // Track paths: cumulative length + smoothed deck level, as the decks builder draws them.
  const tracks = extDecks.map(d => {
    const pts = d.pts, cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const raw = pts.map(([x, z]) => heightAt(x, z) + d.y);
    const ys = raw.map((_, i) => (raw[Math.max(0, i - 1)] + raw[i] * 2 + raw[Math.min(raw.length - 1, i + 1)]) / 4);
    return { pts, cum, ys, len: cum[cum.length - 1] };
  });
  const atS = (tr, s) => {
    // Extrapolate past the ends along the end segment, so a train leaving the
    // modelled line stretches into the distance instead of stacking at a point.
    if (s < 0 || s > tr.len) {
      const a = s < 0 ? tr.pts[1] : tr.pts[tr.pts.length - 2];
      const b = s < 0 ? tr.pts[0] : tr.pts[tr.pts.length - 1];
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
      const over = s < 0 ? -s : s - tr.len;
      return { x: b[0] + dx / l * over, z: b[1] + dz / l * over,
        y: s < 0 ? tr.ys[0] : tr.ys[tr.ys.length - 1], yaw: Math.atan2(dx, dz) };
    }
    let lo = 0, hi = tr.cum.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (tr.cum[mid] <= s) lo = mid; else hi = mid; }
    const seg = tr.cum[hi] - tr.cum[lo] || 1, t = (s - tr.cum[lo]) / seg;
    return {
      x: tr.pts[lo][0] + (tr.pts[hi][0] - tr.pts[lo][0]) * t,
      z: tr.pts[lo][1] + (tr.pts[hi][1] - tr.pts[lo][1]) * t,
      y: tr.ys[lo] + (tr.ys[hi] - tr.ys[lo]) * t,
      yaw: Math.atan2(tr.pts[hi][0] - tr.pts[lo][0], tr.pts[hi][1] - tr.pts[lo][1]),
    };
  };
  const projectS = (tr, x, z) => {
    let best = 0, bd = 1e18;
    for (let i = 1; i < tr.pts.length; i++) {
      const [ax, az] = tr.pts[i - 1], [bx, bz] = tr.pts[i];
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
      const px = ax + dx * t, pz = az + dz * t, d2 = (x - px) ** 2 + (z - pz) ** 2;
      if (d2 < bd) { bd = d2; best = tr.cum[i - 1] + Math.sqrt(L2) * t; }
    }
    return best;
  };

  const stations = stationPlaces.map(p => {
    const info = STATION_INFO[p.name];
    let cx = 0, cz = 0;
    for (const q of p.pts) { cx += q[0]; cz += q[1]; }
    cx /= p.pts.length; cz /= p.pts.length;
    // Station axis from the wide slab decks the world reserves for it.
    const slab = (world.decks ?? []).filter(d => d.kind === 'road' && d.w >= 16)
      .sort((a, b) => {
        const mid = d => [(d.pts[0][0] + d.pts[1][0]) / 2, (d.pts[0][1] + d.pts[1][1]) / 2];
        const [ax, az] = mid(a), [bx, bz] = mid(b);
        return Math.hypot(ax - cx, az - cz) - Math.hypot(bx - cx, bz - cz);
      })[0];
    let ax = slab.pts[1][0] - slab.pts[0][0], az = slab.pts[1][1] - slab.pts[0][1];
    const al = Math.hypot(ax, az) || 1; ax /= al; az /= al;
    cx = (slab.pts[0][0] + slab.pts[1][0]) / 2; cz = (slab.pts[0][1] + slab.pts[1][1]) / 2;
    const baseY = heightAt(cx, cz);
    const st = { info, cx, cz, ax, az, baseY, rotY: Math.atan2(-az, ax),
      platY: baseY + 16.05, concY: baseY + 8.05, stops: tracks.map(tr => projectS(tr, cx, cz)) };
    // Local (x along, z across) -> world.
    st.toWorld = (x, z) => [cx + x * ax - z * az, cz + x * az + z * ax];
    st.toLocal = (x, z) => [(x - cx) * ax + (z - cz) * az, -(x - cx) * az + (z - cz) * ax];
    return st;
  }).sort((a, b) => a.stops[0] - b.stops[0]);

  // Synthetic extension stations at their real coordinates, axis along the line.
  for (const info of EXT_STATIONS) {
    const near = stations.reduce((best, st) =>
      Math.hypot(st.cx - info.x, st.cz - info.z) < Math.hypot(best.cx - info.x, best.cz - info.z) ? st : best, stations[0]);
    let ax = info.x - near.cx, az = info.z - near.cz;
    const al = Math.hypot(ax, az) || 1; ax /= al; az /= al;
    const baseY = heightAt(info.x, info.z);
    const st = { info, cx: info.x, cz: info.z, ax, az, baseY, rotY: Math.atan2(-az, ax),
      platY: baseY + 16.05, concY: baseY + 8.05, stops: tracks.map(tr => projectS(tr, info.x, info.z)),
      psd: !!info.psd, skywalk: !!info.skywalk, extension: true };
    st.toWorld = (x, z) => [info.x + x * ax - z * az, info.z + x * az + z * ax];
    st.toLocal = (x, z) => [(x - info.x) * ax + (z - info.z) * az, -(x - info.x) * az + (z - info.z) * ax];
    stations.push(st);
    // Map/phone/minimap read world.places: register the real station there too.
    if (!(world.places ?? []).some(q => q.name === `${info.name} Metro`)) {
      world.places?.push({ name: `${info.name} Metro`, rank: 1,
        pts: [[info.x - 40, info.z - 40], [info.x + 40, info.z - 40], [info.x + 40, info.z + 40], [info.x - 40, info.z + 40]] });
    }
  }
  stations.sort((a, b) => a.stops[0] - b.stops[0]);

  // Extension viaduct + Hosur Road corridor beyond the baked decks: slab, parapets,
  // running rails, covered third rail (750 V DC, no overhead wires), piers, the
  // road and service road alongside, and low-detail blocks/trees so the new
  // stations sit in a real corridor rather than floating over the outer plane.
  {
    const b = new Batch();
    let seed = 991; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    extDecks.forEach((d, ti) => {
      const tr = tracks[ti];
      for (let i = 1; i < d.pts.length; i++) {
        if (i > d.extFrom && i < d.extTo) continue; // baked deck already drawn there
        const a = d.pts[i - 1], c = d.pts[i];
        const dx = c[0] - a[0], dz = c[1] - a[1], len = Math.hypot(dx, dz) || 1;
        const yaw = Math.atan2(dx, dz), mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2;
        const y = (tr.ys[i - 1] + tr.ys[i]) / 2;
        b.box(9, 2.2, len + 0.3, mx, y - 1.1, mz, CONC, yaw); // viaduct slab
        for (const sgn of [-1, 1]) {
          const px = dz / len * sgn * 4.35, pz = -dx / len * sgn * 4.35;
          b.box(0.3, 1.4, len + 0.3, mx + px, y + 0.7, mz + pz, CONC_D, yaw); // parapet
          const rx = dz / len * sgn * 0.72, rz = -dx / len * sgn * 0.72;
          b.box(0.09, 0.17, len + 0.3, mx + rx, y + 0.26, mz + rz, '#c9ced2', yaw); // running rail
          b.box(0.55, 0.18, len + 0.3, mx + rx, y + 0.09, mz + rz, '#a49d92', yaw); // plinth
        }
        const tx = dz / len * -1.55, tz = -dx / len * -1.55;
        b.box(0.3, 0.12, len + 0.3, mx + tx, y + 0.36, mz + tz, '#b3922e', yaw); // covered third rail
        // Pier every ~32 m down to the corridor ground.
        const steps = Math.max(1, Math.round(len / 32));
        for (let k = 0; k < steps; k++) {
          const t = (k + 0.5) / steps, px = a[0] + dx * t, pz = a[1] + dz * t;
          const gy = heightAt(px, pz) - 0.4, top = y - 2.2;
          if (top - gy < 2) continue;
          b.box(1.8, top - gy, 1.8, px, (top + gy) / 2, pz, CONC, yaw);
          b.box(7.5, 1.2, 2.2, px, top + 0.4, pz, CONC_D, yaw); // crosshead
          phys?.push([[[px - 1, pz - 1], [px + 1, pz - 1], [px + 1, pz + 1], [px - 1, pz + 1]], gy, top]);
        }
      }
    });
    // Corridor ground, Hosur Road and blocks along both extension centrelines.
    const corridors = [
      { from: [-1075, -711], via: [EXT_STATIONS[0].x, EXT_STATIONS[0].z], to: [-1690, -1510] },
      { from: [158, 887], via: [EXT_STATIONS[1].x, EXT_STATIONS[1].z], to: [1010, 2030] },
    ];
    for (const cor of corridors) {
      const pts = [];
      for (let i = 0; i <= 24; i++) {
        const t = i / 24, u = 1 - t;
        pts.push([u * u * cor.from[0] + 2 * u * t * cor.via[0] + t * t * cor.to[0],
                  u * u * cor.from[1] + 2 * u * t * cor.via[1] + t * t * cor.to[1]]);
      }
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], c = pts[i], dx = c[0] - a[0], dz = c[1] - a[1], len = Math.hypot(dx, dz) || 1;
        const yaw = Math.atan2(dx, dz), mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2;
        const gy = heightAt(mx, mz);
        b.box(64, 0.24, len + 1, mx, gy - 0.1, mz, '#8a7a5c', yaw); // red-earth corridor
        const ox = dz / len, oz = -dx / len;
        b.box(14, 0.3, len + 1, mx + ox * 15, gy - 0.02, mz + oz * 15, '#4c4c4e', yaw); // Hosur Road
        b.box(6, 0.3, len + 1, mx - ox * 11, gy - 0.02, mz - oz * 11, '#5a5a5c', yaw); // service road
        for (const lane of [-3.5, 3.5])
          b.box(0.16, 0.34, len * 0.55, mx + ox * (15 + lane), gy + 0.02, mz + oz * (15 + lane), '#e8e4d8', yaw);
        // Low-detail blocks and trees back from the corridor.
        if (i % 2 === 0) for (const sgn of [-1, 1]) {
          const bx = mx + ox * sgn * (42 + rnd() * 36), bz = mz + oz * sgn * (42 + rnd() * 36);
          const bh = 8 + rnd() * 20;
          b.box(16 + rnd() * 14, bh, 14 + rnd() * 12, bx, heightAt(bx, bz) + bh / 2 - 0.4, bz,
            ['#cbb79a', '#b8a88e', '#d4c4a8', '#a89a84'][(rnd() * 4) | 0], yaw + (rnd() - 0.5) * 0.4);
        }
        for (let k = 0; k < 3; k++) {
          const sgn = rnd() < 0.5 ? -1 : 1, t = rnd();
          const tx = a[0] + dx * t + ox * sgn * (24 + rnd() * 14), tz = a[1] + dz * t + oz * sgn * (24 + rnd() * 14);
          const gy2 = heightAt(tx, tz);
          b.cyl(0.16, 0.22, 3.2, tx, gy2 + 1.6, tz, '#5a4632', 6);
          b.add(new THREE.SphereGeometry(2.2 + rnd() * 1.4, 7, 5).translate(tx, gy2 + 4.6, tz),
            ['#4f7a33', '#5f8a3a', '#3f6b2e'][(rnd() * 3) | 0]);
        }
      }
    }
    const mesh = b.mesh(mat); mesh.name = 'metro-extension'; group.add(mesh);
  }

  const solid = (st, x0, x1, z0, z1, y0, y1) => {
    if (!phys) return;
    phys.push([[st.toWorld(x0, z0), st.toWorld(x1, z0), st.toWorld(x1, z1), st.toWorld(x0, z1)], y0, y1]);
  };

  for (const st of stations) buildStation(st);
  function buildStation(st) {
    const g = new THREE.Group();
    g.position.set(st.cx, st.baseY, st.cz); g.rotation.y = st.rotY;
    const b = new Batch(), lit = new Batch(), bounce = new Batch(), glaze = new Batch();
    const PLAT = 16.05, CONC = 8.05, LEN = 140;
    // Side platforms: structure, floor, yellow safety line, tactile strip, edge coping.
    for (const sgn of [-1, 1]) {
      const zc = sgn * 5.95;
      b.box(LEN, 1.9, 4.5, 0, PLAT - 0.95, zc, CONC);
      bounce.box(LEN, 1.9, 0.08, 0, PLAT - 0.95, sgn * 3.66, '#cfc8b8'); // track-side face, bounce-lit
      bounce.box(LEN, 0.14, 4.5, 0, PLAT + 0.02, zc, FLOOR);
      b.box(LEN, 0.16, 0.32, 0, PLAT + 0.03, sgn * 3.95, '#4a4a48');
      b.box(LEN, 0.17, 0.14, 0, PLAT + 0.035, sgn * 4.35, YELLOW);
      b.box(LEN, 0.17, 0.4, 0, PLAT + 0.035, sgn * 4.75, TACTILE);
      b.box(26, 0.18, 1.1, -52, PLAT + 0.04, sgn * 5.1, '#d98aa6'); // women's coach waiting zone
      // Outer wall with glazing band and yellow accent fins.
      bounce.box(LEN, 2.6, 0.3, 0, PLAT + 1.3, sgn * 8.25, '#e8e2d4');
      glaze.box(LEN, 1.5, 0.24, 0, PLAT + 3.3, sgn * 8.25, GLASS);
      for (let x = -66; x <= 66; x += 12) b.box(0.5, 5.4, 0.5, x, PLAT + 2.7, sgn * 8.25, YELLOW_D);
      solid(st, -LEN / 2, LEN / 2, Math.min(sgn * 3.7, sgn * 8.2), Math.max(sgn * 3.7, sgn * 8.2), st.baseY + PLAT - 1.9, st.baseY + PLAT + 0.09);
      solid(st, -LEN / 2, LEN / 2, sgn * 8.05, sgn * 8.45, st.baseY + PLAT, st.baseY + PLAT + 4.2);
      // Benches, bins, lamps, CCTV along the platform.
      for (let x = -54; x <= 54; x += 18) {
        b.box(2.6, 0.09, 0.55, x, PLAT + 0.48, sgn * 7.5, '#aeb4ba');
        b.box(2.6, 0.5, 0.08, x, PLAT + 0.82, sgn * 7.78, '#9aa0a4');
        for (const dx of [-1.1, 1.1]) b.box(0.09, 0.48, 0.5, x + dx, PLAT + 0.24, sgn * 7.5, STEEL);
        b.cyl(0.26, 0.22, 0.72, x + 4, PLAT + 0.36, sgn * 7.6, '#3f6b4f', 9);
        b.box(0.22, 0.16, 0.34, x + 7, PLAT + 4.35, sgn * 7.9, '#e8e8e8'); // CCTV
      }
      // Linear LEDs flush under the canopy arc over each platform.
      for (let x = -60; x <= 60; x += 15) lit.box(7, 0.09, 0.42, x, PLAT + 6.45, sgn * 6.2, '#fff8e6');
    }
    if (st.psd) {
      // Infosys Foundation only: half-height platform screen doors, gaps at the
      // six-car door positions, plus the skywalk toward the Infosys campus.
      for (const sgn of [-1, 1]) {
        for (let x = -66; x < 66; x += 3) {
          const doorGap = [-52, -39, -26, -13, 0, 13, 26, 39, 52].some(dx => Math.abs(x + 1.5 - dx) < 2.2);
          if (doorGap) continue;
          glaze.box(2.9, 1.25, 0.08, x + 1.5, PLAT + 0.72, sgn * 3.95, GLASS);
          b.box(2.9, 0.12, 0.14, x + 1.5, PLAT + 1.4, sgn * 3.95, STEEL);
          b.box(0.12, 1.45, 0.14, x, PLAT + 0.72, sgn * 3.95, STEEL);
        }
      }
      // Skywalk: enclosed bridge leaving the concourse east side on piers.
      for (let i = 0; i < 11; i++) {
        const z = 12 + i * 20;
        b.box(4.2, 3.0, 20.4, 0, CONC + 1.6, z, '#ddd8cc');
        glaze.box(4.3, 1.2, 20.4, 0, CONC + 2.0, z, GLASS);
        b.box(4.6, 0.3, 20.4, 0, CONC + 3.25, z, YELLOW_D);
        b.cyl(0.5, 0.6, CONC, 0, CONC / 2, z, CONC, 8);
      }
    }
    // Concourse: floor over the road, fare gates, ticket machines, agent cabin, security arch.
    b.box(96, 0.5, 17.5, 0, CONC - 0.25, 0, CONC);
    bounce.box(96, 0.12, 17.5, 0, CONC + 0.03, 0, FLOOR);
    solid(st, -48, 48, -8.75, 8.75, st.baseY + CONC - 0.5, st.baseY + CONC + 0.09);
    for (const sgn of [-1, 1]) {
      bounce.box(96, 3.4, 0.3, 0, CONC + 1.7, sgn * 8.7, '#ddd8cc');
      glaze.box(96, 1.6, 0.24, 0, CONC + 4.2, sgn * 8.7, GLASS);
      solid(st, -48, 48, sgn * 8.5, sgn * 8.9, st.baseY + CONC, st.baseY + CONC + 3.4);
    }
    for (let i = 0; i < 7; i++) { // AFC flap gates
      const z = -4.5 + i * 1.5;
      b.box(1.7, 0.95, 0.32, 0, CONC + 0.48, z, '#c8ccd0');
      b.box(1.7, 0.1, 0.34, 0, CONC + 1.0, z, YELLOW_D);
      b.box(0.5, 0.62, 0.05, 0, CONC + 0.55, z + 0.55, '#7fc4a8');
      solid(st, -0.85, 0.85, z - 0.16, z + 0.16, st.baseY + CONC, st.baseY + CONC + 1.05);
    }
    for (let i = 0; i < 4; i++) { // ticket / card machines
      b.box(0.7, 1.5, 0.5, -14 + i * 1.6, CONC + 0.75, -7.9, '#39424c');
      b.box(0.5, 0.42, 0.06, -14 + i * 1.6, CONC + 1.08, -7.62, '#9fc4d8');
    }
    b.box(4.2, 2.7, 2.6, 10, CONC + 1.35, 7.0, '#e4ded0');        // station agent cabin
    b.box(4.24, 0.9, 2.64, 10, CONC + 1.95, 7.0, GLASS);
    solid(st, 7.9, 12.1, 5.7, 8.3, st.baseY + CONC, st.baseY + CONC + 2.7);
    b.box(0.5, 2.3, 0.5, -6, CONC + 1.15, -1.1, STEEL);           // security arch + X-ray belt
    b.box(0.5, 2.3, 0.5, -6, CONC + 1.15, 1.1, STEEL);
    b.box(0.5, 0.4, 2.7, -6, CONC + 2.45, 0, STEEL);
    b.box(2.6, 0.85, 0.9, -6, CONC + 0.43, 2.6, '#39424c');
    // Columns: concourse to platform, platform to canopy.
    for (let x = -63; x <= 63; x += 14) for (const sgn of [-1, 1]) {
      b.cyl(0.42, 0.48, CONC, x, CONC / 2, sgn * 7.6, CONC, 10);
      b.cyl(0.3, 0.34, 5.6, x, PLAT + 2.8, sgn * 7.9, '#79828c', 8);
      solid(st, x - 0.45, x + 0.45, sgn * 7.6 - 0.45, sgn * 7.6 + 0.45, st.baseY, st.baseY + CONC);
    }
    // Stairs + escalators concourse <-> each platform (two banks), lift shafts at centre.
    const stairs = (x0, zc, y0, y1, dir) => {
      const steps = 26, run = 13, rise = (y1 - y0) / steps;
      for (let i = 0; i < steps; i++) {
        const x = x0 + dir * (i / steps) * run, y = y0 + rise * (i + 0.5);
        b.box(run / steps + 0.06, 0.32, 2.2, x, y, zc, '#a8a29a');
        solid(st, Math.min(x - 0.3, x + 0.3), Math.max(x - 0.3, x + 0.3), zc - 1.1, zc + 1.1, st.baseY + y - 0.5, st.baseY + y + 0.16);
      }
      for (const dz of [-1.15, 1.15]) b.box(run, 0.09, 0.09, x0 + dir * run / 2, (y0 + y1) / 2 + 1.0, zc + dz, '#c8ccd0', 0, dir * Math.atan2(y1 - y0, run));
    };
    for (const sgn of [-1, 1]) {
      stairs(-30, sgn * 6.4, CONC, PLAT, 1);
      stairs(30, sgn * 6.4, CONC, PLAT, -1);
      // Escalator beside the west bank: inclined band with balustrades.
      b.box(14.5, 0.5, 1.1, -23.5, (CONC + PLAT) / 2, sgn * 4.6, '#6a7078', 0, Math.atan2(PLAT - CONC, 13));
      for (const dz of [-0.62, 0.62]) b.box(14.5, 0.95, 0.08, -23.5, (CONC + PLAT) / 2 + 0.55, sgn * 4.6 + dz, GLASS, 0, Math.atan2(PLAT - CONC, 13));
      // Lift shaft, glazed, street to platform.
      b.box(2.6, PLAT + 2.6, 2.6, 0, (PLAT + 2.6) / 2, sgn * 10.6, GLASS);
      b.box(2.9, 0.5, 2.9, 0, PLAT + 2.85, sgn * 10.6, YELLOW_D);
      b.box(2.2, 2.4, 2.2, 0, CONC + 1.2, sgn * 10.6, '#39424c');
      solid(st, -1.4, 1.4, sgn * 10.6 - 1.4, sgn * 10.6 + 1.4, st.baseY, st.baseY + PLAT + 2.6);
    }
    // Street entrances: stair towers at both ends, both sides, with entry totems.
    for (const ex of [-42, 42]) for (const sgn of [-1, 1]) {
      const zc = sgn * 11.5;
      b.box(16, 0.4, 3.4, ex, CONC - 0.2, zc, CONC);
      const steps = 24, run = 15;
      for (let i = 0; i < steps; i++) {
        const x = ex - 7 + (i / steps) * run, y = (CONC / steps) * (i + 0.5);
        b.box(run / steps + 0.06, 0.34, 2.6, x, y, zc, '#a8a29a');
        solid(st, x - 0.32, x + 0.32, zc - 1.3, zc + 1.3, st.baseY + y - 0.55, st.baseY + y + 0.17);
      }
      b.box(3.2, 3.4, 3.6, ex + 8.6, CONC + 1.7, zc, '#ddd8cc');
      b.box(3.6, 0.35, 4.0, ex + 8.6, CONC + 3.55, zc, YELLOW);
      b.cyl(0.16, 0.16, 5.2, ex - 9.5, 2.6, zc + sgn * 2.2, STEEL, 8);
      b.box(1.5, 1.5, 0.18, ex - 9.5, 5.6, zc + sgn * 2.2, YELLOW);
    }
    // Yellow barrel canopy: a shallow arc sheet across the station, solar strips on top.
    const arcY = z => PLAT + 4.9 + 2.7 * Math.pow(Math.max(0, 1 - (z / 9.6) ** 2), 0.65);
    for (const [dy, hex] of [[0, YELLOW], [-0.14, '#f4eedd']]) {
      const pos = [], nor = [], SEG = 18;
      for (let i = 0; i < SEG; i++) {
        const z0 = -9.6 + (19.2 * i) / SEG, z1 = -9.6 + (19.2 * (i + 1)) / SEG;
        const y0 = arcY(z0) + dy, y1 = arcY(z1) + dy, L = (LEN + 6) / 2;
        const quad = [[-L, y0, z0], [L, y0, z0], [L, y1, z1], [-L, y0, z0], [L, y1, z1], [-L, y1, z1]];
        if (dy === 0) quad.reverse(); // outer sheet faces up, cream underside faces the platform
        // Underside normals tilt toward the platform centre so the arc edges pick up sky-side
        // hemisphere light instead of flat ground-colour brown.
        const zm = (z0 + z1) / 2, tilt = dy < 0 ? -Math.sign(zm) * 0.4 * Math.abs(zm) / 9.6 : 0;
        const nl = Math.hypot(1, tilt);
        for (const p of quad) { pos.push(...p); nor.push(0, (dy < 0 ? -1 : 1) / nl, tilt / nl); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      (dy < 0 ? lit : b).add(g, hex);
    }
    for (let x = -60; x <= 60; x += 15) b.box(11, 0.1, 4.6, x, PLAT + 7.82, 0, '#26344a'); // rooftop solar
    for (const sgn of [-1, 1]) b.box(LEN + 6, 0.85, 0.24, 0, PLAT + 4.95, sgn * 9.15, YELLOW_D); // fascia
    for (const ex of [-1, 1]) { // end gables, glazed
      glaze.box(0.3, 6.4, 16.5, ex * (LEN / 2 - 0.5), PLAT + 3.2, 0, GLASS);
      b.box(0.36, 0.7, 17.5, ex * (LEN / 2 - 0.5), PLAT + 5.9, 0, YELLOW_D);
    }
    g.add(b.mesh(mat));
    g.add(lit.mesh(ceilMat, false)); // ceiling sheet + LEDs: emissive, casts nothing
    g.add(bounce.mesh(bounceMat));
    g.add(glaze.mesh(glassMat));

    // Signage: name boards on both faces, platform boards, route maps, exits, PID shells.
    const nameTex = stationBoard(st.info);
    for (const sgn of [-1, 1]) {
      g.add(plane(nameTex, 26, 3.4, 0, PLAT + 3.1, sgn * 9.32, sgn > 0 ? 0 : Math.PI));
      g.add(plane(nameTex, 18, 2.4, 0, CONC + 3.2, sgn * 8.92, sgn > 0 ? 0 : Math.PI));
    }
    const dests = [
      { n: 1, dest: 'towards Rashtreeya Vidyalaya Road', kn: 'ರಾಷ್ಟ್ರೀಯ ವಿದ್ಯಾಲಯ ರಸ್ತೆ ಕಡೆಗೆ' },
      { n: 2, dest: 'towards Delta Electronics Bommasandra', kn: 'ಡೆಲ್ಟಾ ಎಲೆಕ್ಟ್ರಾನಿಕ್ಸ್ ಬೊಮ್ಮಸಂದ್ರ ಕಡೆಗೆ' },
    ];
    st.platformSigns = [];
    for (const sgn of [-1, 1]) {
      const d = dests[sgn > 0 ? 0 : 1];
      const tex = platformBoard(d.n, d.dest, d.kn);
      for (const x of [-36, 0, 36]) {
        g.add(plane(tex, 9.5, 1.5, x, PLAT + 3.6, sgn * 6.0, Math.PI / 2));
        g.add(plane(tex, 9.5, 1.5, x, PLAT + 3.6, sgn * 6.0, -Math.PI / 2));
      }
      const map = plane(routeMapTex(st.info.name), 7.5, 2.45, -18, PLAT + 2.1, sgn * 8.02, sgn > 0 ? Math.PI : 0);
      g.add(map);
      const exit = plane(smallBoard(['EXIT · ನಿರ್ಗಮನ'], '#1d6b3c'), 3.4, 1.05, 30, PLAT + 3.4, sgn * 6.0, Math.PI / 2);
      g.add(exit);
      const pid = plane(smallBoard([`Next train · ${d.n === 1 ? 'RV Road' : 'Bommasandra'}`, 'ಮುಂದಿನ ರೈಲು · every ~7 min peak'], '#10161c', '#ffd94d'),
        5.6, 1.5, 12, PLAT + 3.7, sgn * 5.2, Math.PI / 2);
      g.add(pid);
      const entry = plane(smallBoard(['ENTRY · ಪ್ರವೇಶ', st.info.name], '#17283f'), 4.6, 1.6, -42, CONC + 2.2, sgn * 13.4, sgn > 0 ? 0 : Math.PI);
      g.add(entry);
    }
    group.add(g);
    st.group = g;
  }

  // --- Trains: two six-car sets, one per track, running a simple timetable ---
  const carMat = detailMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }),
    { key: 'metro-car', mode: 'paint', grain: 0.06, scale: 1.2, bump: 0.2, env: 0.35 });
  const cabGeo = carGeometry(true).mesh(carMat).geometry;
  const midGeo = carGeometry(false).mesh(carMat).geometry;
  const doorGeo = doorGeometry().mesh(carMat).geometry;
  const CAR_PITCH = 21.35, CARS = 6, TRAIN_LEN = CAR_PITCH * CARS;
  const trains = tracks.map((tr, ti) => {
    const cabs = new THREE.InstancedMesh(cabGeo, carMat, 2);
    const mids = new THREE.InstancedMesh(midGeo, carMat, CARS - 2);
    const doors = new THREE.InstancedMesh(doorGeo, carMat, CARS * DOOR_Z.length * 2 * 2);
    for (const m of [cabs, mids, doors]) { m.castShadow = true; m.frustumCulled = false; group.add(m); }
    cabs.name = `metro-train-${ti}`;
    // Stops along this track, in travel order.
    const stops = stations.map(st => ({ st, s: st.stops[ti] })).sort((a, b) => a.s - b.s);
    return {
      tr, ti, cabs, mids, doors, stops,
      s: ti === 0 ? stops[0].s - 420 : stops[0].s - 150, // front of train, metres along track
      v: 0, state: 'run', dwell: 0, doorOpen: 0, nextStop: 0, announced: false,
    };
  });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(),
    v3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), off = new THREE.Vector3();
  function placeTrain(t) {
    let ci = 0, mi = 0, di = 0;
    for (let k = 0; k < CARS; k++) {
      const s = t.s - k * CAR_PITCH - CAR_PITCH / 2;
      const p = atS(t.tr, s);
      const flip = k === CARS - 1; // rear cab faces backwards
      e.set(0, p.yaw + (flip ? Math.PI : 0), 0); q.setFromEuler(e);
      m4.compose(v3.set(p.x, p.y + 0.28, p.z), q, one);
      if (k === 0 || k === CARS - 1) t.cabs.setMatrixAt(ci++, m4); else t.mids.setMatrixAt(mi++, m4);
      // Doors on both sides; panels slide apart with doorOpen.
      const side = Math.sign(Math.sin(p.yaw)) || 1;
      for (const sx of [-1, 1]) for (const dz of DOOR_Z) for (const panel of [-1, 1]) {
        off.set(sx * 1.47, 1.98, dz + panel * (0.335 + t.doorOpen * 0.58));
        off.applyQuaternion(q);
        m4.compose(v3.set(p.x + off.x, p.y + 0.28 + off.y, p.z + off.z), q, one);
        t.doors.setMatrixAt(di++, m4);
      }
      void side;
    }
    t.cabs.instanceMatrix.needsUpdate = true;
    t.mids.instanceMatrix.needsUpdate = true;
    t.doors.instanceMatrix.needsUpdate = true;
    const board = typeof destBoards !== 'undefined' ? destBoards[t.ti] : null;
    if (board) {
      const p = atS(t.tr, t.s - CAR_PITCH / 2);
      const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
      board.position.set(p.x + fx * 10.72, p.y + 0.28 + 3.42, p.z + fz * 10.72);
      board.rotation.y = p.yaw;
    }
  }
  const destBoards = trains.map((t, ti) => {
    const tex = smallBoard([ti === 0 ? 'Delta Electronics Bommasandra' : 'Rashtreeya Vidyalaya Road',
      ti === 0 ? 'ಡೆಲ್ಟಾ ಎಲೆಕ್ಟ್ರಾನಿಕ್ಸ್ ಬೊಮ್ಮಸಂದ್ರ' : 'ರಾಷ್ಟ್ರೀಯ ವಿದ್ಯಾಲಯ ರಸ್ತೆ'], '#0d0d0d', '#ffd94d');
    const m = plane(tex, 1.7, 0.34, 0, 0, 0);
    m.name = `metro-destination-${ti}`;
    group.add(m);
    return m;
  });
  trains.forEach(placeTrain);

  // --- Passengers: waiting, boarding, alighting figures on each platform ---
  const figureGeo = (() => {
    const b = new Batch();
    const add = (name, y, hex) => {
      const g = partGeometry(name, 0).clone(); g.translate(0, y, 0); b.add(g, hex);
    };
    add('thigh', 0.92, '#3a3f4a'); // legs merged below via shin offsets is overkill; torso+head carry it
    add('torso', 0.92, '#ffffff');
    add('head', 1.56, '#b98a68');
    add('hair', 1.56, '#1c1a18');
    add('bag', 0.92, '#3b3f46');
    return b.mesh(mat).geometry;
  })();
  const PAX_PER = 30;
  const pax = new THREE.InstancedMesh(figureGeo,
    new THREE.MeshLambertMaterial({ vertexColors: true }), stations.length * PAX_PER);
  pax.frustumCulled = false; pax.castShadow = true; group.add(pax);
  const paxState = [];
  {
    let seed = 777; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const cols = ['#c0392b', '#2471a3', '#229954', '#b7950b', '#7d3c98', '#ca6f1e', '#2e6b6b', '#884ea0', '#a93226', '#1a5276'];
    const c = new THREE.Color();
    stations.forEach((st, si) => {
      for (let i = 0; i < PAX_PER; i++) {
        const sgn = i % 2 ? 1 : -1;
        paxState.push({
          st, sgn, x: -58 + rnd() * 116, z: sgn * (5.2 + rnd() * 1.6),
          tx: 0, tz: 0, mode: 'wait', t: rnd() * 8, ph: rnd() * 6.28, speed: 1.1 + rnd() * 0.5,
        });
        pax.setColorAt(si * PAX_PER + i, c.set(cols[(rnd() * cols.length) | 0]));
      }
    });
    if (pax.instanceColor) pax.instanceColor.needsUpdate = true;
  }

  let riding = null; // { train, along } — player standing in a car
  let time = 0;
  const hooks = { say: null, chime: null };

  function trainStep(t, dt) {
    const stop = t.stops[t.nextStop];
    if (t.state === 'dwell') {
      t.dwell -= dt;
      t.doorOpen = Math.min(1, t.doorOpen + dt * 1.4);
      if (t.dwell < 2.2 && t.doorOpen > 0) {
        if (!t.warned) { t.warned = true; hooks.chime?.('doors'); }
        t.doorOpen = Math.max(0, t.doorOpen - dt * 1.1);
      }
      if (t.dwell <= 0) {
        t.state = 'run'; t.warned = false; t.announced = false;
        t.nextStop++;
        if (riding?.train === t) hooks.say?.(`Next station ${t.stops[t.nextStop]?.st.info.name ?? 'Delta Electronics Bommasandra'}`);
      }
      return;
    }
    // Run toward the next stop (or off the end of the modelled line, then re-enter far away).
    const target = stop ? stop.s + TRAIN_LEN / 2 : t.tr.len + 400;
    const dist = target - t.s;
    const brake = Math.sqrt(Math.max(0, 2 * 0.85 * Math.max(0, dist - 2)));
    const want = Math.min(22.2, Math.max(dist < 4 ? Math.max(0, dist) * 0.45 : 0, brake)); // 80 km/h; creep the last metres onto the mark
    t.v += Math.max(-1.1 * dt, Math.min(0.95 * dt, want - t.v));
    t.s += t.v * dt;
    if (stop && dist < 260 && !t.announced) {
      t.announced = true;
      hooks.chime?.('arrive');
      if (riding?.train === t) hooks.say?.(`Arriving at ${stop.st.info.name} · ${stop.st.info.kn}`);
    }
    if (stop && dist <= 0.4 && t.v < 0.6) {
      t.s = target; t.v = 0; t.state = 'dwell'; t.dwell = 20;
      hooks.chime?.('doors');
      boardPassengers(stop.st, t);
    }
    if (!stop && t.s > t.tr.len + 380) { // off-map: re-enter from the far end on a fresh headway
      t.s = -380; t.nextStop = 0; t.v = 14;
      if (riding?.train === t) { riding = null; }
    }
  }
  function boardPassengers(st, t) {
    // Which platform side faces this track?
    const p = atS(t.tr, t.s - TRAIN_LEN / 2);
    const [, lz] = st.toLocal(p.x, p.z);
    const sgn = Math.sign(lz) || 1;
    for (const px of paxState) {
      if (px.st !== st || px.sgn !== sgn) continue;
      if (px.mode === 'wait' && Math.random() < 0.75) {
        px.mode = 'board';
        px.tx = Math.max(-60, Math.min(60, px.x + (Math.random() - 0.5) * 14));
        px.tz = sgn * 3.95;
      } else if (px.mode === 'gone' && Math.random() < 0.8) {
        px.mode = 'alight';
        px.x = -55 + Math.random() * 110; px.z = sgn * 3.95;
        px.tx = px.x + (Math.random() - 0.5) * 30; px.tz = sgn * 7.4;
      }
    }
  }
  function paxStep(dt) {
    let i = 0;
    for (const px of paxState) {
      const st = px.st;
      if (px.mode === 'board' || px.mode === 'alight') {
        const dx = px.tx - px.x, dz = px.tz - px.z, d = Math.hypot(dx, dz);
        if (d < 0.25) {
          px.mode = px.mode === 'board' ? 'gone' : 'wait';
          px.t = 4 + Math.random() * 10;
        } else {
          px.x += dx / d * px.speed * dt; px.z += dz / d * px.speed * dt;
          px.ph += dt * 7;
        }
      } else if (px.mode === 'wait') {
        px.t -= dt;
        if (px.t <= 0) { // drift along the platform, check the phone, shuffle to a door mark
          px.tx = Math.max(-60, Math.min(60, px.x + (Math.random() - 0.5) * 36));
          px.tz = px.sgn * (5.0 + Math.random() * 1.9);
          px.mode = 'stroll'; px.t = 6 + Math.random() * 12;
        }
      } else if (px.mode === 'stroll') {
        const dx = px.tx - px.x, dz = px.tz - px.z, d = Math.hypot(dx, dz);
        if (d < 0.3) { px.mode = 'wait'; } else {
          px.x += dx / d * px.speed * 0.75 * dt; px.z += dz / d * px.speed * 0.75 * dt;
          px.ph += dt * 6;
        }
      }
      const [wx, wz] = st.toWorld(px.x, px.z);
      const bob = (px.mode === 'board' || px.mode === 'alight' || px.mode === 'stroll')
        ? Math.abs(Math.sin(px.ph)) * 0.045 : Math.sin(time * 1.7 + px.ph) * 0.008;
      const yaw = st.rotY + Math.PI / 2 + (px.mode === 'wait' ? -px.sgn * Math.PI / 2 : Math.atan2(px.tx - px.x, px.tz - px.z) + Math.PI / 2);
      e.set(0, yaw, 0); q.setFromEuler(e);
      const hide = px.mode === 'gone' ? 0 : 1;
      m4.compose(v3.set(wx, st.platY + 0.09 + bob, wz), q, one.clone().multiplyScalar(hide));
      pax.setMatrixAt(i++, m4);
    }
    pax.instanceMatrix.needsUpdate = true;
  }

  function nearTrain(player) {
    if (!player || player.vehicle) return null;
    for (const t of trains) {
      if (t.state !== 'dwell' || t.doorOpen < 0.6) continue;
      const stop = t.stops[t.nextStop];
      if (!stop) continue;
      const st = stop.st;
      const [lx, lz] = st.toLocal(player.pos.x, player.pos.z);
      if (Math.abs(lx) > 66 || Math.abs(Math.abs(lz) - 5.9) > 2.6) continue;
      if (Math.abs(player.pos.y - st.platY) > 2.2) continue;
      const p = atS(t.tr, t.s - TRAIN_LEN / 2);
      const [, tz] = st.toLocal(p.x, p.z);
      if (Math.sign(lz) !== Math.sign(tz)) continue; // wrong platform for this train
      return { train: t, st };
    }
    return null;
  }

  return {
    group, stations, trains,
    get riding() { return riding; },
    setHooks(h) { Object.assign(hooks, h); },
    prompt(player) {
      if (riding) {
        const t = riding.train;
        return t.state === 'dwell' && t.doorOpen > 0.6
          ? `<kbd>F</kbd>Alight at ${t.stops[t.nextStop]?.st.info.name ?? ''}`
          : 'Yellow Line · riding';
      }
      const near = nearTrain(player);
      if (near) return `<kbd>F</kbd>Board the metro at ${near.st.info.name}`;
      return '';
    },
    interact(player) {
      if (riding) {
        const t = riding.train;
        if (t.state !== 'dwell' || t.doorOpen < 0.6) return false;
        const stop = t.stops[t.nextStop];
        if (!stop) return false;
        const st = stop.st;
        const p = atS(t.tr, t.s - TRAIN_LEN / 2);
        const [, tz] = st.toLocal(p.x, p.z);
        const [wx, wz] = st.toWorld(0, Math.sign(tz) * 5.6);
        riding = null;
        player.place(wx, wz, player.yaw, st.platY + 0.6);
        hooks.say?.(`${st.info.name} · ${st.info.kn}`);
        return true;
      }
      const near = nearTrain(player);
      if (!near) return false;
      riding = { train: near.train, along: 0.5 };
      hooks.say?.(`Boarded at ${near.st.info.name} — doors closing`);
      hooks.chime?.('doors');
      return true;
    },
    update(dt, player) {
      time += dt;
      for (const t of trains) { trainStep(t, dt); placeTrain(t); }
      paxStep(dt);
      if (riding && player) {
        const t = riding.train;
        const s = t.s - TRAIN_LEN * riding.along;
        const p = atS(t.tr, s);
        player.pos.set(p.x, p.y + 1.32, p.z);
        player.vel.set(0, 0, 0);
        player.grounded = true;
        player.visY = player.pos.y;
      }
    },
  };
}
