import * as THREE from 'three';
import { boxPts } from './physics/collide.js';
import { modelParts } from './models.js';
import { rideBike, airBike, driveCar, specFor } from './physics/handling.js';

// Low-poly vehicles built from parts. Paint parts are white in the vertex colours so one per-instance colour tints
// them; every other part is coloured and only slightly tinted by it. Parked vehicles are instanced per model;
// riding one swaps it for a live mesh with spinning wheels and steering.

const C = h => new THREE.Color(h);
const PAINT = C('#ffffff');
function part(list, geo, color, x, y, z, rx = 0, ry = 0, rz = 0, tag = 'body') {
  geo.rotateX(rx); geo.rotateY(ry); geo.rotateZ(rz); geo.translate(x, y, z);
  list.push({ geo: geo.index ? geo.toNonIndexed() : geo, color, tag });
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (r0, r1, h, s = 10) => new THREE.CylinderGeometry(r0, r1, h, s);
const wheelGeo = (r, w) => new THREE.CylinderGeometry(r, r, w, 14).rotateZ(Math.PI / 2);

function merge(parts, filter) {
  const sel = parts.filter(filter);
  let n = 0; for (const p of sel) n += p.geo.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const p of sel) {
    if (!p.geo.attributes.normal) p.geo.computeVertexNormals();
    const a = p.geo.attributes.position, m = p.geo.attributes.normal;
    pos.set(a.array, o * 3); nor.set(m.array, o * 3);
    for (let i = 0; i < a.count; i++) { col[(o + i) * 3] = p.color.r; col[(o + i) * 3 + 1] = p.color.g; col[(o + i) * 3 + 2] = p.color.b; }
    o += a.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

// ---------- models (metres; +z forward, y up, origin on the ground between the wheels) ----------
const BLACK = C('#1c1c1e'), DARK = C('#2d2e31'), STEEL = C('#a7abb0'), CHROME = C('#d5d8dc'), TYRE = C('#151515'), GLASS = C('#2a3440'), LAMP = C('#f4f1e4'), RED = C('#a8201a'), SEAT = C('#232020');

function bikeCommon(p, { wb, r, tank, seatY, tankColor }) {
  // wheels + fork + handlebar are separate tags for animation
  part(p, wheelGeo(r, 0.14), TYRE, 0, r, wb / 2, 0, 0, 0, 'wheelF');
  part(p, wheelGeo(r * 0.62, 0.15), STEEL, 0, r, wb / 2, 0, 0, 0, 'wheelF');
  part(p, wheelGeo(r, 0.17), TYRE, 0, r, -wb / 2, 0, 0, 0, 'wheelR');
  part(p, wheelGeo(r * 0.62, 0.18), STEEL, 0, r, -wb / 2, 0, 0, 0, 'wheelR');
  return p;
}
const MODELS = {
  duke: {
    name: 'KTM Duke 250', kind: 'bike', wb: 1.36, r: 0.3, len: 2.0, width: 0.8, top: 140, accel: 3.9, mass: 236, brake: 9, mu: 1.15, hcg: 0.58, lean: 0.95, slide: 0.82, posture: 'bike', hull: [[0, 0, 0.42, 2.0, 0, 0.95], [0, 0.45, 0.7, 0.14, 0.9, 1.05]], seat: [0, 0.83, -0.18],
    colors: ['#f26b1d', '#f26b1d', '#e9e9e9', '#f26b1d'],
    build() {
      const p = bikeCommon([], { wb: 1.36, r: 0.3 });
      part(p, box(0.08, 0.08, 1.0), PAINT, 0, 0.62, 0.05, -0.35); // trellis frame (orange)
      part(p, box(0.32, 0.3, 0.55), PAINT, 0, 0.82, 0.18, -0.15); // tank
      part(p, box(0.36, 0.16, 0.3), BLACK, 0, 0.78, 0.38, -0.3); // tank shrouds
      part(p, box(0.3, 0.07, 0.6), SEAT, 0, 0.86, -0.25, 0.12); // split seat
      part(p, box(0.18, 0.08, 0.45), PAINT, 0, 0.9, -0.58, 0.25); // tail
      part(p, box(0.36, 0.34, 0.42), DARK, 0, 0.45, 0.05); // engine
      part(p, cyl(0.06, 0.06, 0.5), STEEL, 0.05, 0.22, -0.05, Math.PI / 2 - 0.1); // underbelly exhaust
      part(p, box(0.06, 0.06, 0.8), BLACK, 0.12, 0.42, -0.4, -0.12); // swingarm
      part(p, box(0.06, 0.06, 0.8), BLACK, -0.12, 0.42, -0.4, -0.12);
      part(p, cyl(0.03, 0.03, 0.62), CHROME, 0.1, 0.62, 0.58, -0.45, 0, 0, 'steer'); // USD forks
      part(p, cyl(0.03, 0.03, 0.62), CHROME, -0.1, 0.62, 0.58, -0.45, 0, 0, 'steer');
      part(p, box(0.68, 0.035, 0.035), BLACK, 0, 1.0, 0.45, 0, 0, 0, 'steer'); // handlebar
      part(p, box(0.2, 0.2, 0.14), DARK, 0, 0.92, 0.66, -0.3, 0, 0, 'steer'); // angular headlamp
      part(p, box(0.12, 0.1, 0.04), LAMP, 0, 0.92, 0.74, -0.3, 0, 0, 'steer');
      part(p, box(0.14, 0.04, 0.32), PAINT, 0, 0.64, 0.66, 0.2, 0, 0, 'steer'); // front mudguard
      return p;
    },
  },
  guerrilla: {
    name: 'Royal Enfield Guerrilla 450', kind: 'bike', wb: 1.44, r: 0.31, len: 2.09, width: 0.83, top: 160, accel: 4.2, mass: 255, brake: 9, mu: 1.12, hcg: 0.6, lean: 0.9, slide: 0.82, posture: 'classic', hull: [[0, 0, 0.5, 2.09, 0, 0.98], [0, 0.5, 0.76, 0.14, 0.95, 1.08]], seat: [0, 0.8, -0.2],
    colors: ['#2f6db5', '#e2b12a', '#252525', '#9ea4a8', '#b88a3e'],
    build() {
      const p = bikeCommon([], { wb: 1.44, r: 0.31 });
      part(p, box(0.08, 0.08, 1.1), BLACK, 0, 0.6, 0.05, -0.3);
      const tank = new THREE.SphereGeometry(0.22, 10, 7).scale(0.85, 0.7, 1.45);
      part(p, tank, PAINT, 0, 0.84, 0.18); // teardrop tank
      part(p, box(0.32, 0.08, 0.66), SEAT, 0, 0.82, -0.28, 0.05); // flat single seat
      part(p, box(0.16, 0.06, 0.4), BLACK, 0, 0.86, -0.66, 0.1);
      part(p, box(0.34, 0.36, 0.42), DARK, 0, 0.45, 0.05); // engine
      part(p, cyl(0.055, 0.07, 0.75), BLACK, 0.2, 0.42, -0.45, Math.PI / 2 - 0.25); // side exhaust
      part(p, box(0.06, 0.06, 0.8), BLACK, 0.12, 0.42, -0.42, -0.1);
      part(p, box(0.06, 0.06, 0.8), BLACK, -0.12, 0.42, -0.42, -0.1);
      part(p, cyl(0.03, 0.03, 0.66), CHROME, 0.1, 0.62, 0.62, -0.42, 0, 0, 'steer');
      part(p, cyl(0.03, 0.03, 0.66), CHROME, -0.1, 0.62, 0.62, -0.42, 0, 0, 'steer');
      part(p, box(0.74, 0.035, 0.035), BLACK, 0, 1.03, 0.5, 0, 0, 0, 'steer');
      part(p, cyl(0.1, 0.1, 0.12, 12), DARK, 0, 0.93, 0.72, Math.PI / 2, 0, 0, 'steer'); // round headlamp
      part(p, cyl(0.075, 0.075, 0.02, 12), LAMP, 0, 0.93, 0.785, Math.PI / 2, 0, 0, 'steer');
      part(p, box(0.15, 0.04, 0.34), PAINT, 0, 0.66, 0.7, 0.2, 0, 0, 'steer');
      return p;
    },
  },
  scooter: {
    name: 'Scooter', kind: 'bike', wb: 1.26, r: 0.24, len: 1.8, width: 0.7, top: 85, accel: 2.4, mass: 186, brake: 7, mu: 1.0, hcg: 0.55, lean: 0.75, slide: 0.84, hull: [[0, 0, 0.5, 1.8, 0, 0.82], [0, 0.45, 0.62, 0.22, 0.82, 1.08]], seat: [0, 0.74, -0.25], scooter: true,
    colors: ['#c9ccd0', '#1f1f22', '#8a1c1c', '#2b4c7e', '#e8e4da', '#6d6f63', '#a9a9a9'],
    build() {
      const p = bikeCommon([], { wb: 1.26, r: 0.24 });
      part(p, box(0.42, 0.42, 0.75), PAINT, 0, 0.5, -0.3); // rear body
      part(p, box(0.34, 0.1, 0.62), SEAT, 0, 0.76, -0.28);
      part(p, box(0.36, 0.08, 0.5), DARK, 0, 0.26, 0.15); // floorboard
      part(p, box(0.4, 0.75, 0.16), PAINT, 0, 0.62, 0.48, -0.2, 0, 0, 'steer'); // leg shield
      part(p, box(0.6, 0.12, 0.14), PAINT, 0, 1.0, 0.45, 0, 0, 0, 'steer'); // handlebar cowl
      part(p, box(0.14, 0.08, 0.05), LAMP, 0, 1.0, 0.53, 0, 0, 0, 'steer');
      part(p, box(0.16, 0.05, 0.3), PAINT, 0, 0.5, 0.63, 0.2, 0, 0, 'steer');
      return p;
    },
  },
  cycle: {
    name: 'Bicycle', kind: 'cycle', wb: 1.05, r: 0.34, len: 1.72, width: 0.6, top: 32, accel: 1.6, mass: 85, brake: 5, mu: 0.95, hcg: 0.9, lean: 0.6, slide: 0.86, hull: [[0, 0, 0.32, 1.72, 0, 1.0], [0, 0.42, 0.6, 0.08, 0.97, 1.03]], seat: [0, 0.95, -0.28],
    colors: ['#1d1d1f', '#b0262a', '#2457a6', '#e6e6e6', '#3d7a3a'],
    build() {
      const p = [];
      for (const [z, tag] of [[0.525, 'wheelF'], [-0.525, 'wheelR']]) {
        part(p, new THREE.TorusGeometry(0.32, 0.025, 5, 18).rotateY(Math.PI / 2), TYRE, 0, 0.34, z, 0, 0, 0, tag);
        part(p, cyl(0.02, 0.02, 0.06, 6).rotateZ(Math.PI / 2), STEEL, 0, 0.34, z, 0, 0, 0, tag);
      }
      part(p, cyl(0.022, 0.022, 0.7, 6), PAINT, 0, 0.62, 0.05, -1.1); // down tube
      part(p, cyl(0.022, 0.022, 0.62, 6), PAINT, 0, 0.8, 0.12, Math.PI / 2 - 0.15); // top tube
      part(p, cyl(0.022, 0.022, 0.6, 6), PAINT, 0, 0.62, -0.2, 0.25); // seat tube
      part(p, cyl(0.018, 0.018, 0.55, 6), PAINT, 0, 0.36, -0.28, Math.PI / 2 - 0.1); // chain stay
      part(p, box(0.15, 0.05, 0.26), SEAT, 0, 0.93, -0.3);
      part(p, cyl(0.02, 0.02, 0.62, 6), CHROME, 0, 0.66, 0.5, -0.3, 0, 0, 'steer');
      part(p, box(0.58, 0.03, 0.03), BLACK, 0, 1.0, 0.42, 0, 0, 0, 'steer');
      part(p, cyl(0.09, 0.09, 0.03, 10).rotateZ(Math.PI / 2), DARK, 0, 0.34, -0.05);
      return p;
    },
  },
  hatch: {
    name: 'Hatchback', kind: 'car', wb: 2.45, r: 0.3, len: 3.85, width: 1.73, top: 155, accel: 3.4, mass: 980, brake: 8.5, mu: 1.0, hcg: 0.55, hull: carHull({ L: 3.85, W: 1.7, H: 1.5, r: 0.3, cabin: [0.25, 2.1] }), seat: [-0.36, 0.55, 0.05], track: 1.5,
    colors: ['#e7e7e4', '#b8bcc0', '#7d1a1d', '#21324f', '#2b2b2b', '#d3d0c4', '#5a5f66', '#c45a1d'],
    build() { return car({ L: 3.85, W: 1.7, H: 1.5, wb: 2.45, r: 0.3, cabin: [0.25, 2.1], hood: 0.62 }); },
  },
  sedan: {
    name: 'Sedan', kind: 'car', wb: 2.6, r: 0.31, len: 4.5, width: 1.75, top: 175, accel: 3.8, mass: 1250, brake: 9, mu: 1.02, hcg: 0.52, hull: carHull({ L: 4.5, W: 1.74, H: 1.47, r: 0.31, cabin: [0.0, 2.25] }), seat: [-0.38, 0.55, -0.05], track: 1.52,
    colors: ['#f0efeb', '#9fa4a9', '#1d2a44', '#2a2a2a', '#7b1f24', '#c8c3b4'],
    build() { return car({ L: 4.5, W: 1.74, H: 1.47, wb: 2.6, r: 0.31, cabin: [0.0, 2.25], hood: 0.6, boot: true }); },
  },
  suv: {
    name: 'SUV', kind: 'car', wb: 2.6, r: 0.36, len: 4.3, width: 1.79, top: 165, accel: 3.6, mass: 1650, brake: 8.5, mu: 0.95, hcg: 0.72, hull: carHull({ L: 4.3, W: 1.79, H: 1.68, r: 0.36, cabin: [-0.1, 2.5], tall: true }), seat: [-0.4, 0.7, 0.0], track: 1.56,
    colors: ['#f2f1ee', '#2a2a2c', '#6f7378', '#1f3a5c', '#8c1d22', '#4a4f3c'],
    build() { return car({ L: 4.3, W: 1.79, H: 1.68, wb: 2.6, r: 0.36, cabin: [-0.1, 2.5], hood: 0.82, tall: true }); },
  },
  bus: {
    name: 'College bus', kind: 'car', wb: 5.6, r: 0.5, len: 10.4, width: 2.5, top: 80, accel: 1.4, mass: 9000, brake: 6, mu: 0.8, hcg: 1.2, hull: [[0, 0, 2.54, 10.42, 0, 3.03]], seat: [-0.8, 1.6, 4.2], track: 2.1, bus: true,
    colors: ['#f0b616'],
    build() {
      const p = [];
      part(p, box(2.5, 2.4, 10.4), PAINT, 0, 1.75, 0);
      part(p, box(2.52, 0.9, 9.0), GLASS, 0, 2.25, -0.3); // window band
      part(p, box(2.3, 1.1, 0.06), GLASS, 0, 2.2, 5.21); // windscreen
      part(p, box(2.54, 0.12, 10.42), C('#3b3b3b'), 0, 0.62, 0); // rub strip
      part(p, box(2.4, 0.1, 10.2), C('#e9e4d6'), 0, 2.98, 0); // roof
      for (const x of [-0.85, 0.85]) part(p, box(0.25, 0.12, 0.05), LAMP, x, 1.1, 5.21);
      for (const [z, tag] of [[2.8, 'wheelF'], [-2.8, 'wheelR']]) for (const x of [-1.05, 1.05]) part(p, wheelGeo(0.5, 0.32), TYRE, x, 0.5, z, 0, 0, 0, tag);
      return p;
    },
  },
};

/** Collision boxes [cx, cz, w, d, y0, y1] matching car(): the lower body and the narrower cabin above it. */
function carHull({ L, W, H, r, cabin: [cz, cl], tall }) {
  const bodyTop = r * 0.75 + (tall ? 0.78 : 0.62);
  return [[0, 0, W + 0.04, L + 0.02, 0, bodyTop], [0, cz, W * 0.92, cl + 0.1, bodyTop, H]];
}

function car({ L, W, H, wb, r, cabin, hood, boot, tall }) {
  const p = [];
  const bodyH = tall ? 0.78 : 0.62, y0 = r * 0.75;
  part(p, box(W, bodyH, L), PAINT, 0, y0 + bodyH / 2, 0); // lower body
  part(p, box(W * 0.98, 0.08, L * 0.99), C('#2f3033'), 0, y0 + 0.06, 0); // sill
  const [cz, cl] = cabin, ch = H - y0 - bodyH;
  part(p, box(W * 0.9, ch, cl), PAINT, 0, y0 + bodyH + ch / 2, cz); // cabin
  part(p, box(W * 0.92, ch * 0.72, cl * 0.96), GLASS, 0, y0 + bodyH + ch * 0.45, cz); // glasshouse band
  part(p, box(W * 0.8, ch * 0.66, 0.04), GLASS, 0, y0 + bodyH + ch * 0.42, cz + cl / 2 + 0.03, -0.45); // windscreen
  part(p, box(W * 0.8, ch * 0.6, 0.04), GLASS, 0, y0 + bodyH + ch * 0.42, cz - cl / 2 - 0.03, 0.5); // rear glass
  for (const x of [-W * 0.34, W * 0.34]) {
    part(p, box(0.32, 0.12, 0.04), LAMP, x, y0 + bodyH * 0.72, L / 2 + 0.01);
    part(p, box(0.3, 0.12, 0.04), RED, x, y0 + bodyH * 0.72, -L / 2 - 0.01);
  }
  part(p, box(W * 0.5, 0.14, 0.04), C('#222'), 0, y0 + bodyH * 0.4, L / 2 + 0.01); // grille
  for (const x of [-W / 2 - 0.06, W / 2 + 0.06]) part(p, box(0.14, 0.08, 0.1), PAINT, x, y0 + bodyH + 0.08, cz + cl / 2 - 0.3); // mirrors
  for (const [z, tag] of [[wb / 2, 'wheelF'], [-wb / 2, 'wheelR']]) for (const x of [-W / 2 + 0.12, W / 2 - 0.12]) {
    part(p, wheelGeo(r, 0.2), TYRE, x, r, z, 0, 0, 0, tag);
    part(p, wheelGeo(r * 0.6, 0.21), STEEL, x, r, z, 0, 0, 0, tag);
  }
  return p;
}

// Published road figures: top speed in km/h, accel is the low-speed m/s² that reaches 100 km/h on the (1-(u/top)²) curve
// with a rider in the mass. Superbikes and the formula car get a little extra on Shift (nitro).
function axle(p, wb, r, fw, rw) {
  part(p, wheelGeo(r, fw), TYRE, 0, r, wb / 2, 0, 0, 0, 'wheelF');
  part(p, wheelGeo(r * 0.62, fw + 0.012), STEEL, 0, r, wb / 2, 0, 0, 0, 'wheelF');
  part(p, wheelGeo(r, rw), TYRE, 0, r, -wb / 2, 0, 0, 0, 'wheelR');
  part(p, wheelGeo(r * 0.62, rw + 0.012), STEEL, 0, r, -wb / 2, 0, 0, 0, 'wheelR');
}
function bars(p, wb, y, wide) {
  part(p, cyl(0.028, 0.028, 0.6), CHROME, 0.1, y, wb / 2 - 0.02, -0.4, 0, 0, 'steer');
  part(p, cyl(0.028, 0.028, 0.6), CHROME, -0.1, y, wb / 2 - 0.02, -0.4, 0, 0, 'steer');
  part(p, box(wide, 0.032, 0.032), BLACK, 0, y + 0.32, wb / 2 - 0.14, 0, 0, 0, 'steer');
}
Object.assign(MODELS, {
  hunter: {
    name: 'Royal Enfield Hunter 350', kind: 'bike', posture: 'classic', wb: 1.37, r: 0.32, len: 2.05, width: 0.8, top: 114, accel: 2.8, mass: 251, brake: 7, mu: 1.05, hcg: 0.62, lean: 0.82, slide: 0.84, travel: 0.06,
    hull: [[0, 0, 0.46, 2.05, 0, 0.95], [0, 0.4, 0.72, 0.12, 0.9, 1.05]], seat: [0, 0.8, -0.22],
    colors: ['#2a2a2a', '#8d1d22', '#1d4e89', '#c5b9a4'],
    build() {
      const p = [], wb = 1.37, r = 0.32;
      axle(p, wb, r, 0.12, 0.15); bars(p, wb, 0.7, 0.7);
      const tank = new THREE.SphereGeometry(0.2, 10, 7).scale(0.8, 0.65, 1.35);
      part(p, tank, PAINT, 0, 0.8, 0.12);
      part(p, box(0.28, 0.06, 0.55), SEAT, 0, 0.78, -0.32);
      part(p, box(0.3, 0.32, 0.36), DARK, 0, 0.42, 0);
      part(p, cyl(0.05, 0.06, 0.7), BLACK, 0.18, 0.38, -0.4, Math.PI / 2 - 0.2);
      part(p, cyl(0.09, 0.09, 0.1, 12), DARK, 0, 0.9, 0.62, Math.PI / 2, 0, 0, 'steer');
      part(p, cyl(0.065, 0.065, 0.02, 12), LAMP, 0, 0.9, 0.68, Math.PI / 2, 0, 0, 'steer');
      return p;
    },
  },
  mt15: {
    name: 'Yamaha MT-15', kind: 'bike', posture: 'bike', wb: 1.34, r: 0.28, len: 1.98, width: 0.76, top: 123, accel: 3.2, mass: 211, brake: 8, mu: 1.16, hcg: 0.54, lean: 0.98, slide: 0.8, travel: 0.045,
    hull: [[0, 0, 0.42, 1.98, 0, 0.9], [0, 0.42, 0.66, 0.12, 0.88, 1.02]], seat: [0, 0.78, -0.16],
    colors: ['#1c1c1e', '#0e3a8a', '#c5c8cc', '#b42318'],
    build() {
      const p = [], wb = 1.34, r = 0.28;
      axle(p, wb, r, 0.13, 0.18); bars(p, wb, 0.66, 0.64);
      part(p, box(0.28, 0.26, 0.5), PAINT, 0, 0.78, 0.16, -0.18);
      part(p, box(0.26, 0.06, 0.48), SEAT, 0, 0.8, -0.22, 0.12);
      part(p, box(0.16, 0.08, 0.32), PAINT, 0, 0.86, -0.5, 0.35);
      part(p, box(0.32, 0.3, 0.36), DARK, 0, 0.4, 0.02);
      part(p, box(0.18, 0.16, 0.12), DARK, 0, 0.88, 0.58, -0.4, 0, 0, 'steer');
      part(p, box(0.1, 0.08, 0.03), LAMP, 0, 0.88, 0.65, -0.4, 0, 0, 'steer');
      return p;
    },
  },
  rs457: {
    name: 'Aprilia RS 457', kind: 'bike', posture: 'sport', wb: 1.35, r: 0.29, len: 2.0, width: 0.74, top: 190, accel: 5.4, mass: 245, brake: 11, mu: 1.28, hcg: 0.5, lean: 1.05, slide: 0.78, down: 0.02, travel: 0.04,
    hull: [[0, 0, 0.5, 2.0, 0, 0.85], [0, 0.35, 0.62, 0.2, 0.8, 1.05]], seat: [0, 0.74, -0.2],
    colors: ['#d0122d', '#111111', '#e8e8ea'],
    build() {
      const p = [], wb = 1.35, r = 0.29;
      axle(p, wb, r, 0.14, 0.18); bars(p, wb, 0.62, 0.58);
      part(p, box(0.42, 0.38, 0.7), PAINT, 0, 0.62, 0.28, -0.15); // nose
      part(p, box(0.48, 0.28, 0.85), PAINT, 0, 0.55, -0.15);
      part(p, box(0.36, 0.22, 0.4), GLASS, 0, 0.78, 0.15, -0.6);
      part(p, box(0.24, 0.06, 0.4), SEAT, 0, 0.74, -0.28);
      part(p, box(0.16, 0.1, 0.2), PAINT, 0, 0.7, 0.62, 0, 0, 0, 'steer');
      part(p, box(0.12, 0.06, 0.03), LAMP, 0, 0.68, 0.7, 0, 0, 0, 'steer');
      return p;
    },
  },
  panigale: {
    name: 'Ducati Panigale V4', kind: 'bike', posture: 'sport', wb: 1.47, r: 0.3, len: 2.1, width: 0.78, top: 299, accel: 7.5, mass: 268, brake: 14, mu: 1.38, hcg: 0.46, lean: 1.12, slide: 0.76, down: 0.045, nitro: true, travel: 0.035,
    hull: [[0, 0, 0.52, 2.1, 0, 0.82], [0, 0.3, 0.64, 0.16, 0.78, 1.02]], seat: [0, 0.72, -0.22],
    colors: ['#c8102e', '#1a1a1a', '#f2f2f2'],
    build() {
      const p = [], wb = 1.47, r = 0.3;
      axle(p, wb, r, 0.15, 0.2); bars(p, wb, 0.58, 0.56);
      part(p, box(0.46, 0.32, 0.9), PAINT, 0, 0.55, 0.25, -0.2);
      part(p, box(0.5, 0.22, 0.7), PAINT, 0, 0.48, -0.25);
      part(p, box(0.34, 0.16, 0.36), GLASS, 0, 0.72, 0.2, -0.7);
      part(p, box(0.22, 0.05, 0.32), SEAT, 0, 0.7, -0.35, 0.2);
      part(p, box(0.2, 0.04, 0.28), DARK, 0, 0.78, -0.62); // tail
      part(p, box(0.14, 0.08, 0.1), LAMP, 0, 0.62, 0.72, 0, 0, 0, 'steer');
      return p;
    },
  },
  s1000rr: {
    name: 'BMW S 1000 RR', kind: 'bike', posture: 'sport', wb: 1.46, r: 0.3, len: 2.08, width: 0.76, top: 303, accel: 7.4, mass: 267, brake: 14, mu: 1.36, hcg: 0.46, lean: 1.1, slide: 0.76, down: 0.04, nitro: true, travel: 0.035,
    hull: [[0, 0, 0.5, 2.08, 0, 0.82], [0, 0.32, 0.66, 0.16, 0.78, 1.04]], seat: [0, 0.73, -0.2],
    colors: ['#f2f2f2', '#1b6bd4', '#111111', '#c8102e'],
    build() {
      const p = [], wb = 1.46, r = 0.3;
      axle(p, wb, r, 0.15, 0.2); bars(p, wb, 0.6, 0.58);
      part(p, box(0.44, 0.34, 0.85), PAINT, 0, 0.58, 0.22, -0.18);
      part(p, box(0.5, 0.24, 0.75), PAINT, 0, 0.5, -0.22);
      part(p, box(0.2, 0.1, 0.16), DARK, 0.16, 0.72, 0.35); // asymmetric intake
      part(p, box(0.32, 0.14, 0.34), GLASS, 0, 0.74, 0.18, -0.65);
      part(p, box(0.22, 0.05, 0.36), SEAT, 0, 0.72, -0.32);
      part(p, box(0.18, 0.08, 0.1), LAMP, 0, 0.64, 0.7, 0, 0, 0, 'steer');
      return p;
    },
  },
  f1: {
    name: 'Formula car', kind: 'car', wb: 3.6, r: 0.33, len: 5.6, width: 2.0, top: 350, accel: 10.5, mass: 798, brake: 16, mu: 1.7, hcg: 0.28, slide: 0.86, down: 0.38, nitro: true, travel: 0.03, track: 1.65,
    hull: [[0, 0.1, 1.2, 5.2, 0.05, 0.7], [0, 0.4, 2.0, 0.9, 0.15, 0.55]], seat: [-0.0, 0.35, 0.1],
    colors: ['#e10600', '#ff8700', '#1a3d8f', '#111111'],
    build() {
      const p = [], r = 0.33;
      part(p, box(0.7, 0.28, 2.4), PAINT, 0, 0.32, 1.5); // nose
      part(p, box(1.15, 0.38, 2.2), PAINT, 0, 0.36, -0.3); // sidepods
      part(p, box(0.55, 0.32, 0.7), DARK, 0, 0.48, 0.15); // cockpit
      part(p, box(0.5, 0.28, 0.04), GLASS, 0, 0.55, 0.5, -0.4);
      part(p, box(0.08, 0.18, 0.7), DARK, 0, 0.62, 0.1); // halo
      part(p, box(1.8, 0.06, 0.35), PAINT, 0, 0.22, 2.55); // front wing
      part(p, box(1.15, 0.28, 0.08), PAINT, 0, 0.7, -2.35); // rear wing
      part(p, box(1.15, 0.04, 0.4), PAINT, 0, 0.88, -2.3);
      for (const [z, tag, w] of [[1.8, 'wheelF', 0.28], [-1.8, 'wheelR', 0.4]]) for (const x of [-0.82, 0.82]) {
        part(p, wheelGeo(r, w), TYRE, x, r, z, 0, 0, 0, tag);
      }
      return p;
    },
  },
  nascar: {
    name: 'Stock car', kind: 'car', wb: 2.8, r: 0.36, len: 5.1, width: 1.95, top: 320, accel: 7.2, mass: 1540, brake: 12, mu: 1.42, hcg: 0.42, slide: 0.84, down: 0.1, travel: 0.06, track: 1.6,
    hull: carHull({ L: 5.1, W: 1.95, H: 1.3, r: 0.36, cabin: [-0.2, 1.7] }), seat: [-0.4, 0.5, 0.1],
    colors: ['#f0c000', '#c8102e', '#1d4e9c', '#f4f4f4', '#111111'],
    build() {
      const p = car({ L: 5.1, W: 1.95, H: 1.3, wb: 2.8, r: 0.36, cabin: [-0.2, 1.7], hood: 0.55 });
      part(p, box(1.6, 0.34, 0.08), PAINT, 0, 1.15, -2.2);
      part(p, box(0.4, 0.32, 0.02), C('#111'), -0.99, 0.72, 0.15);
      part(p, box(1.9, 0.04, 0.5), PAINT, 0, 0.5, 2.2);
      return p;
    },
  },
});

// ---------- geometry cache ----------
const CACHE = {};
export function modelGeometry(key) {
  if (!CACHE[key]) {
    const m = MODELS[key], glb = modelParts(key);
    // Blender bodies (tools/blender/vehicles.py) where they loaded; the procedural build otherwise.
    const parts = glb ? glb.map(p => ({ geo: p.geo.clone(), color: p.color, tag: /^wheel[FR]/.test(p.name) ? p.name.slice(0, 6) : p.name.startsWith('steer') ? 'steer' : 'body' })) : m.build();
    CACHE[key] = {
      all: merge(parts, () => true),
      body: merge(parts, p => p.tag === 'body'),
      steer: merge(parts, p => p.tag === 'steer'),
      wheelF: merge(parts, p => p.tag === 'wheelF'),
      wheelR: merge(parts, p => p.tag === 'wheelR'),
    };
  }
  return CACHE[key];
}
export { MODELS };

// Handlebar grip centres in bike space (origin on the ground, +z forward), read off the steer mesh so a
// Blender bar and a procedural one both work. The grip is inset from the outer end of the widest high bar.
const GRIPS = {};
function gripsFrom(geo) {
  const pos = geo.attributes.position, pts = [];
  for (let i = 0; i < pos.count; i++) pts.push([pos.getX(i), pos.getY(i), pos.getZ(i)]);
  const bins = new Map();
  for (const p of pts) {
    if (Math.abs(p[0]) < 0.15) continue;
    const k = Math.round(p[1] / 0.02);
    let b = bins.get(k); if (!b) bins.set(k, b = { n: 0, ax: 0, y: 0 });
    b.n++; b.ax = Math.max(b.ax, Math.abs(p[0])); b.y += p[1];
  }
  let best = null;
  for (const b of bins.values()) {
    if (b.ax < 0.22) continue;
    const by = b.y / b.n, bestY = best ? best.y / best.n : 0;
    if (!best || b.n > best.n + 8 || (Math.abs(b.n - best.n) <= 8 && by < bestY)) best = b;
  }
  if (!best) return [[-0.28, 1, 0.4], [0.28, 1, 0.4]];
  const y0 = best.y / best.n;
  const band = pts.filter(p => Math.abs(p[1] - y0) < 0.04 && Math.abs(p[0]) > 0.12);
  const ax = Math.max(...band.map(p => Math.abs(p[0])));
  const grip = s => {
    // Outer stretch of the bar, then sit the hand just in from the end cap so it wraps the grip.
    const near = band.filter(p => (s < 0 ? p[0] < -0.05 : p[0] > 0.05) && Math.abs(p[0]) > ax - 0.12);
    if (!near.length) return [s * (ax - 0.05), y0, 0.35];
    const c = near.reduce((a, p) => [a[0] + p[1], a[1] + p[2]], [0, 0]);
    return [s * (ax - 0.05), c[0] / near.length, c[1] / near.length];
  };
  return [grip(-1), grip(1)];
}
/** [left, right] grip positions in bike space for a two-wheeler model key. */
export function barGrips(key) {
  if (!GRIPS[key]) GRIPS[key] = gripsFrom(modelGeometry(key).steer);
  return GRIPS[key];
}
/** Thin the baked parking to about 60% (the buses and the featured show vehicles all stay) and drop any vehicle
 *  whose footprint overlaps one already placed, so no two are ever parked inside each other. Deterministic, so a
 *  vehicle keeps its id (`p<i>`) and spot between visits. */
function tidyParking(list) {
  const keep = [], hash = i => { let h = Math.imul(i + 1, 2654435761) >>> 0; h ^= h >>> 15; return (Math.imul(h, 2246822519) >>> 0) / 4294967296; };
  const box = v => { const M = MODELS[v.m]; return { x: v.x, z: v.z, h: v.h, hl: M.len / 2 + 0.15, hw: M.width / 2 + 0.12, r: Math.hypot(M.len / 2 + 0.15, M.width / 2 + 0.12) }; };
  const overlap = (a, b) => {
    if (Math.hypot(a.x - b.x, a.z - b.z) > a.r + b.r) return false;
    const axes = [a.h, b.h].flatMap(h => [[Math.sin(h), Math.cos(h)], [Math.cos(h), -Math.sin(h)]]);
    const span = (o, [ax, az]) => {
      const f = Math.abs(Math.sin(o.h) * ax + Math.cos(o.h) * az) * o.hl + Math.abs(Math.cos(o.h) * ax - Math.sin(o.h) * az) * o.hw;
      const c = o.x * ax + o.z * az; return [c - f, c + f];
    };
    return axes.every(ax => { const [a0, a1] = span(a, ax), [b0, b1] = span(b, ax); return a0 < b1 && b0 < a1; });
  };
  const order = list.map((v, i) => ({ ...v, i })).filter(v => MODELS[v.m]);
  order.sort((a, b) => (b.c != null || b.m === 'bus') - (a.c != null || a.m === 'bus'));
  for (const v of order) {
    const fixed = v.c != null || v.m === 'bus';
    if (!fixed && hash(v.i) > 0.6) continue;
    const b = box(v);
    if (keep.some(k => overlap(k.b, b))) continue;
    keep.push({ v, b });
  }
  return keep.map(k => k.v).sort((a, b) => a.i - b.i);
}
const LOD_NEAR = 55, HIDE = new THREE.Matrix4().makeScale(0, 0, 0);
const LOW = {};
/** The procedural build of a model in one geometry: the far stand-in for its Blender version. */
export function lowGeometry(key) { return (LOW[key] ??= merge(MODELS[key].build(), () => true)); }

const vmat = new THREE.MeshLambertMaterial({ vertexColors: true });
const vmatTint = new THREE.MeshLambertMaterial({ vertexColors: true, color: 0xffffff });

// ---------------------------------------------------------------------------------------------------------------
// Physics
// ---------------------------------------------------------------------------------------------------------------
const G = 9.81;
/** Hull boxes of a vehicle at a pose, as [pts, y0, y1] world prisms (what other things collide with). */
export function hullPrisms(m, x, y, z, h) {
  const c = Math.cos(h), s = Math.sin(h);
  return m.hull.map(([cx, cz, w, d, y0, y1]) => [boxPts(x + cx * c + cz * s, z - cx * s + cz * c, w, d, h), y + y0, y + y1]);
}
/** Circles (local x, z) tracing the inside of the footprint, so the hull's flat sides are exact and only the
 *  corners round off by r. */
function hullCircles(m) {
  const [, , w, d] = m.hull[0], r = Math.min(0.25, w / 2 - 0.001), hw = w / 2 - r, hd = d / 2 - r, out = [];
  const nz = Math.max(1, Math.ceil((2 * hd) / (r * 1.2))), nx = Math.max(0, Math.ceil((2 * hw) / (r * 1.2)));
  for (let i = 0; i <= nz; i++) { const z = -hd + (2 * hd * i) / nz; out.push([-hw, z]); if (hw > 0.01) out.push([hw, z]); }
  for (let i = 1; i < nx; i++) { const x = -hw + (2 * hw * i) / nx; out.push([x, -hd], [x, hd]); }
  return { r, pts: out };
}

/** A drivable vehicle with its own mesh and rigid-body state. */
export class Vehicle {
  constructor(key, color, x, z, heading, y) {
    this.key = key; this.m = MODELS[key]; this.color = new THREE.Color(color);
    this.x = x; this.z = z; this.y = y; this.heading = heading;
    this.vx = 0; this.vz = 0; this.w = 0; this.vy = 0; // world velocity, yaw rate dψ/dt, vertical speed
    this.steer = 0; this.lean = 0; this.pitch = 0; this.roll = 0; this.spin = 0; this.grounded = true; this.impact = 0;
    this.comp = 0; this.compV = 0; this._gt = y; this.crash = false; this.down = false; this.downT = 0; this.slideT = 0; this.recover = false;
    this.fly = false; this.noclip = false;
    this.wh = 0; this.whV = 0; this.leanV = 0; this.wt = 0; this.gear = 1; this.rpm = 0; this.shiftT = 0; // see physics/handling.js
    this.ax = 0; this.ar = 0; // longitudinal / lateral acceleration (for body pitch and roll)
    const m = this.m;
    this.mass = m.mass; this.inertia = (m.mass * (m.len * m.len + m.width * m.width)) / 12;
    this.circles = hullCircles(m);
    const g = modelGeometry(key);
    const mat = vmatTint.clone(); mat.color = this.color;
    this.root = new THREE.Group(); this.root.name = `vehicle:${key}`;
    this.tilt = new THREE.Group(); this.root.add(this.tilt);
    const mk = geo => { const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true; mesh.receiveShadow = true; return mesh; };
    this.body = mk(g.body); this.tilt.add(this.body);
    const wb = m.wb, r = m.r;
    this.front = new THREE.Group(); this.front.position.set(0, r, wb / 2); this.tilt.add(this.front);
    const steerMesh = mk(g.steer.clone().translate(0, -r, -wb / 2)); this.front.add(steerMesh);
    this.wf = mk(g.wheelF.clone().translate(0, -r, -wb / 2)); this.front.add(this.wf);
    this.rear = new THREE.Group(); this.rear.position.set(0, r, -wb / 2); this.tilt.add(this.rear);
    this.wr = mk(g.wheelR.clone().translate(0, -r, wb / 2)); this.rear.add(this.wr);
    if (m.kind === 'car') { this.front.remove(steerMesh); this.body.add(mk(g.steer)); }
    this.sync();
  }
  get two() { return this.m.kind !== 'car'; }
  /** Forward speed (m/s, negative when reversing). */
  get v() { return this.vx * Math.sin(this.heading) + this.vz * Math.cos(this.heading); }
  sync() {
    this.root.position.set(this.x, this.y, this.z);
    this.root.rotation.set(0, this.heading, 0);
    // Lean: positive z-rotation tips the top toward -x, the rider's right.
    const slow = Math.hypot(this.vx, this.vz) < 0.2;
    const bank = this.down ? this.roll : this.two ? (this.ridden || !slow ? this.lean : (this.m.kind === 'cycle' ? 0 : -0.13)) : this.roll;
    // Wheelie / stoppie: pitch about the rear (or front) contact patch, not the middle of the bike.
    const wh = this.two && !this.down ? this.wh || 0 : 0, pz = wh > 0 ? -this.m.wb / 2 : this.m.wb / 2;
    this.tilt.position.set(0, -(this.comp || 0) - pz * Math.sin(wh), pz * (1 - Math.cos(wh)));
    this.tilt.rotation.set(this.pitch - wh, 0, bank, 'YXZ');
    this.front.position.y = this.m.r + (this.comp || 0);
    this.rear.position.y = this.m.r + (this.comp || 0);
    this.front.rotation.y = this.steer;
    this.wf.rotation.x = this.spin; this.wr.rotation.x = this.spin;
    if (!this.two) { /* car front wheels are merged into the body; nothing to steer visually */ }
  }
}

const vmatParked = new THREE.MeshLambertMaterial({ vertexColors: true });

/**
 * All vehicles. Parked ones are instanced per model and registered as solids (you can stand on a car roof); riding
 * one swaps it for a live Vehicle. Driving model, per substep:
 *  - tyres: slip angles at each axle with a linear tyre that saturates at mu * load (weight shifts with braking and
 *    acceleration), handbrake drops rear grip so the car slides; below ~4 m/s it blends to the exact low-speed
 *    (kinematic) model so parking and reversing are stable;
 *  - engine force falling to zero at top speed, brakes, rolling resistance and air drag;
 *  - per-wheel ground contact: climbs kerbs and steps up to its clearance, pitches and rolls over uneven ground,
 *    leaves the ground over crests and falls under gravity, lands with a bump;
 *  - hull circles push out of every solid; impacts apply an impulse at the contact point, so glancing hits spin the
 *    vehicle and head-on hits bounce it back.
 */
export class Garage {
  constructor(scene, world, spatial) {
    this.scene = scene; this.spatial = spatial; this.live = []; this.inst = {}; this.parked = []; this.crowd = null;
    const byModel = {};
    tidyParking(world.vehicles ?? []).forEach(v => { (byModel[v.m] ??= []).push(v); });
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    for (const [key, list] of Object.entries(byModel)) {
      const M = MODELS[key]; if (!M) continue;
      const im = new THREE.InstancedMesh(modelGeometry(key).all, vmatParked, list.length);
      im.castShadow = im.receiveShadow = true; im.name = `parked:${key}`;
      // Far away the Blender model (thousands of triangles) swaps for the simple box build; see lod().
      const lo = modelParts(key) ? new THREE.InstancedMesh(lowGeometry(key), vmatParked, list.length) : null;
      if (lo) { lo.castShadow = lo.receiveShadow = true; lo.name = `parked-far:${key}`; }
      list.forEach((v, k) => {
        const y = spatial.groundAt(v.x, v.z);
        e.set(0, v.h, M.kind === 'bike' ? -0.13 : 0, 'YXZ'); q.setFromEuler(e);
        m4.compose(p.set(v.x, y, v.z), q, one);
        im.setMatrixAt(k, m4);
        const col = v.c ?? M.colors[k % M.colors.length];
        im.setColorAt(k, new THREE.Color(col));
        if (lo) { lo.setMatrixAt(k, m4); lo.setColorAt(k, new THREE.Color(col)); }
        const rec = { key, x: v.x, z: v.z, y, h: v.h, color: col, im, lo, k, id: `p${v.i}`, m: m4.clone(), near: true };
        rec.solids = this.#solidify(rec.id, M, v.x, y, v.z, v.h);
        this.parked.push(rec);
      });
      im.computeBoundingSphere();
      this.inst[key] = im; scene.add(im);
      if (lo) { lo.computeBoundingSphere(); scene.add(lo); lo.count = 0; }
    }
    this._lodT = 0; this._lodDirty = true;
  }
  /** Parked vehicles: the detailed model within LOD_NEAR metres of the camera, the simple one beyond. Each
   *  model's two instanced meshes are packed (near ones in the detailed mesh, far ones in the simple one) and draw
   *  only their own count, so a far car costs its few hundred box triangles, not the Blender body. */
  lod(cam, dt) {
    if ((this._lodT -= dt) > 0) return; this._lodT = 0.3;
    let change = this._lodDirty; this._lodDirty = false;
    for (const r of this.parked) {
      if (!r.lo || r.taken) continue;
      const near = (r.x - cam.x) ** 2 + (r.z - cam.z) ** 2 < (r.near ? LOD_NEAR + 6 : LOD_NEAR) ** 2;
      if (near !== r.near) { r.near = near; change = true; }
    }
    if (!change) return;
    const fill = new Map(), c = new THREE.Color();
    for (const r of this.parked) {
      if (!r.lo) continue;
      const f = fill.get(r.key) ?? { hi: 0, lo: 0 }; fill.set(r.key, f);
      if (r.taken) continue;
      const mesh = r.near ? r.im : r.lo, j = r.near ? f.hi++ : f.lo++;
      mesh.setMatrixAt(j, r.m); mesh.setColorAt(j, c.set(r.color));
    }
    for (const [key, f] of fill) {
      const hi = this.inst[key], lo = this.parked.find(r => r.key === key).lo;
      hi.count = f.hi; lo.count = f.lo;
      for (const m of [hi, lo]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    }
  }
  #solidify(id, M, x, y, z, h) { return hullPrisms(M, x, y, z, h).map(([pts, y0, y1]) => this.spatial.cw.add(pts, y0, y1, 'vehicle', { id })); }
  #unsolidify(list) { for (const s of list ?? []) this.spatial.cw.remove(s); }
  nearest(x, z, reach = 2.6) {
    let best = null, bd = reach;
    const dist = (key, px, pz, h) => {
      const M = MODELS[key], s = Math.sin(h), c = Math.cos(h);
      const t = THREE.MathUtils.clamp((x - px) * s + (z - pz) * c, -M.len / 2, M.len / 2);
      return Math.hypot(px + s * t - x, pz + c * t - z) - M.hull[0][2] / 2;
    };
    for (const v of this.live) if (!v.ridden) { const d = dist(v.key, v.x, v.z, v.heading); if (d < bd) { bd = d; best = { live: v }; } }
    for (const p of this.parked) if (!p.taken) { const d = dist(p.key, p.x, p.z, p.h); if (d < bd) { bd = d; best = { parked: p }; } }
    return best;
  }
  take(hit) {
    if (hit.live) { this.#unsolidify(hit.live.solids); hit.live.solids = null; return hit.live; }
    const p = hit.parked; p.taken = true;
    if (p.lo) { this._lodDirty = true; this._lodT = 0; } // repacked on the next lod()
    else { p.im.setMatrixAt(p.k, HIDE); p.im.instanceMatrix.needsUpdate = true; }
    this.#unsolidify(p.solids); p.solids = null;
    const v = new Vehicle(p.key, p.color, p.x, p.z, p.h, p.y);
    v.id = p.id; this.live.push(v); this.scene.add(v.root);
    return v;
  }
  park(v) {
    v.ridden = false; v.fly = false; v.noclip = false; v.vx = v.vz = v.w = 0; v.lean = v.leanV = 0; v.wh = v.whV = 0; v.wt = 0; v.gear = 1; v.steer *= 0.3; v.sync();
    v.solids = this.#solidify(v.id, v.m, v.x, v.y, v.z, v.heading);
  }

  /** Creative flight: the vehicle ignores gravity and walls and goes where it's pointed. */
  fly(v, dt, throttle, steerIn, lift, fast) {
    const m = v.m;
    v.fly = true; v.grounded = false; v.impact = 0; v.crash = false; v.slideT = 0; v.wh = v.whV = 0;
    const turn = (m.kind === 'car' ? 1.15 : 1.7) * (fast ? 0.75 : 1);
    v.heading += steerIn * turn * dt;
    v.steer += (steerIn * 0.4 - v.steer) * Math.min(1, dt * 8);
    const top = fast ? 78 : 26;
    const sh = Math.sin(v.heading), ch = Math.cos(v.heading);
    let u = v.vx * sh + v.vz * ch;
    const w = (-v.vx * ch + v.vz * sh) * Math.max(0, 1 - dt * 4);
    u += (throttle * top - u) * Math.min(1, dt * 2.2);
    v.vx = u * sh - w * ch; v.vz = u * ch + w * sh; v.w = 0;
    const climb = THREE.MathUtils.clamp(lift, -1, 1) * (fast ? 32 : 14);
    v.vy += (climb - v.vy) * Math.min(1, dt * 3);
    v.x += v.vx * dt; v.z += v.vz * dt; v.y += v.vy * dt;
    v.y = THREE.MathUtils.clamp(v.y, -30, 900);
    const pitchWant = THREE.MathUtils.clamp(-v.vy * 0.018, -0.4, 0.45);
    v.pitch += (pitchWant - v.pitch) * Math.min(1, dt * 4);
    if (v.two) v.lean += (THREE.MathUtils.clamp(-steerIn * 0.55, -0.7, 0.7) - v.lean) * Math.min(1, dt * 5);
    else v.roll += (THREE.MathUtils.clamp(-steerIn * 0.22, -0.35, 0.35) - v.roll) * Math.min(1, dt * 4);
    v.comp *= Math.max(0, 1 - dt * 4);
    v.spin += (u / m.r) * dt;
    v.sync();
  }
  /** Drive v for dt. input: { thr, brk, rear, steer, lean, boost } as described in physics/handling.js. */
  drive(v, dt, input) {
    const inp = { thr: 0, brk: 0, rear: 0, steer: 0, lean: 0, boost: false, ...input };
    const speed = Math.hypot(v.vx, v.vz, v.vy);
    const n = Math.min(24, Math.max(2, Math.ceil((speed * dt) / 0.15))), h = dt / n;
    v.impact = 0;
    for (let i = 0; i < n; i++) this.#step(v, h, inp);
    v.spin += (v.v / v.m.r) * dt;
    v.sync();
  }
  #step(v, h, inp) {
    if (v.grounded) {
      const surf = this.#surf(v), sl = this.spatial.slopeAt(v.x, v.z, v.y);
      const why = v.two ? rideBike(v, h, inp, surf, sl) : driveCar(v, h, inp, surf, sl);
      if (why && v.ridden && !v.noclip) { v.crash = true; v.crashWhy = why; }
    } else {
      if (v.two && !v.down) airBike(v, h, inp);
      v.w *= 1 - 0.2 * h; v.ax = 0; v.ar = 0;
    }
    v.heading += v.w * h;
    v.x += v.vx * h; v.z += v.vz * h;
    const sp = Math.hypot(v.vx, v.vz);
    if (v.noclip) this.crowd?.bump(v);
    else this.#collide(v, h);
    this.#ground(v, h);
    if (!v.noclip && v.two && v.ridden && v.impact > 1.3 && sp > 5) { v.crash = true; v.crashWhy ??= 'Crashed'; }
  }
  /** Asphalt and sports turf are 1. Dirt loses grip; water is slick. */
  #surf(v) {
    const g = this.spatial.gripAt?.(v.x, v.z) ?? 1;
    if (g < 0.5) return g;
    if (g >= 0.78) return 1;
    return 0.55 + 0.45 * g;
  }
  #collide(v, h) {
    const m = v.m, S = this.spatial, { r, pts } = v.circles;
    const c = Math.cos(v.heading), s = Math.sin(v.heading);
    const clear = v.two ? 0.25 : 0.22, top = m.hull.reduce((t, b) => Math.max(t, b[5]), 0);
    const e = v.two ? 0.12 : 0.22, mu = 0.35;
    let px = 0, pz = 0, pd = 0;
    const N = this._n ??= [];
    const samples = v.two ? [...pts, [0, m.wb / 2], [0, -m.wb / 2]] : pts;
    for (const [lx, lz] of samples) {
      const cx = v.x + lx * c + lz * s, cz = v.z - lx * s + lz * c, pos = { x: cx, z: cz };
      N.length = 0;
      const d = S.collide(pos, r, v.y + clear, v.y + top, v.id, N);
      if (d <= 0) continue;
      const dx = pos.x - cx, dz = pos.z - cz, dl = Math.hypot(dx, dz) || 1, nx = dx / dl, nz = dz / dl;
      if (dl > pd) { pd = dl; px = dx; pz = dz; }
      // Impulse at the contact point (rx, rz from the centre of mass).
      const rx = cx - v.x, rz = cz - v.z;
      const vcx = v.vx + v.w * rz, vcz = v.vz - v.w * rx, vn = vcx * nx + vcz * nz;
      if (vn < 0) {
        const k = rz * nx - rx * nz, j = (-(1 + e) * vn) / (1 / v.mass + (k * k) / v.inertia);
        v.vx += (j * nx) / v.mass; v.vz += (j * nz) / v.mass; v.w += (j * k) / v.inertia;
        // Friction along the wall (scraping).
        const tx = -nz, tz = nx, vt = (v.vx + v.w * rz) * tx + (v.vz - v.w * rx) * tz, kt = rz * tx - rx * tz;
        const jt = THREE.MathUtils.clamp(-vt / (1 / v.mass + (kt * kt) / v.inertia), -mu * j, mu * j);
        v.vx += (jt * tx) / v.mass; v.vz += (jt * tz) / v.mass; v.w += (jt * kt) / v.inertia;
        v.impact = Math.max(v.impact, -vn / 10);
      }
    }
    if (pd > 0) { v.x += px; v.z += pz; }
    // Students in the way get bumped aside; the vehicle feels it a little.
    this.crowd?.bump(v);
  }
  #ground(v, h) {
    const m = v.m, S = this.spatial, c = Math.cos(v.heading), s = Math.sin(v.heading);
    const climb = v.two ? 0.25 : 0.22, hw = (m.track ?? 0) / 2, hl = m.wb / 2;
    const W = (lx, lz) => S.groundAt(v.x + lx * c + lz * s, v.z - lx * s + lz * c, v.y + climb, 0.12);
    let yf, yr, yl = 0, yri = 0;
    if (v.two) { yf = W(0, hl); yr = W(0, -hl); }
    else { const fl = W(hw, hl), fr = W(-hw, hl), rl = W(hw, -hl), rr = W(-hw, -hl); yf = (fl + fr) / 2; yr = (rl + rr) / 2; yl = (fl + rl) / 2; yri = (fr + rr) / 2; }
    const target = (yf + yr) / 2;
    if (target >= v.y - 0.02 || (v.grounded && v.vy <= 1.2 && v.y - target < 0.3)) {
      if (!v.grounded && v.vy < -5) v.impact = Math.max(v.impact, -v.vy / 12);
      const rise = target - v.y;
      v.vy = v.grounded ? THREE.MathUtils.clamp(rise / h, -6, 6) : 0;
      v.y = target; v.grounded = true;
    } else {
      v.grounded = false; v.vy -= G * h; v.y += v.vy * h;
      if (v.y <= target) { v.y = target; v.vy = 0; v.grounded = true; }
    }
    // Body attitude from the ground under the wheels, plus squat/dive and body roll from the accelerations.
    const pitchWant = -Math.atan2(yf - yr, m.wb) - (v.two ? 0 : THREE.MathUtils.clamp(v.ax * 0.006, -0.05, 0.05));
    const rollWant = v.two ? 0 : Math.atan2(yl - yri, (m.track ?? 1.5)) - THREE.MathUtils.clamp(v.ar * 0.008, -0.07, 0.07);
    const k = v.grounded ? Math.min(1, h * 14) : Math.min(1, h * 2);
    v.pitch += (pitchWant - v.pitch) * k;
    if (!v.down) v.roll += (rollWant - v.roll) * k;
    // Shell spring on top of the contact patch. The patch stays on the ground sample; the body dips and returns.
    const travel = m.travel ?? 0.05, bump = target - (v._gt ?? target);
    v._gt = target;
    v.compV = (v.compV || 0) + bump * 5 + (-220 * (v.comp || 0) - 34 * (v.compV || 0)) * h;
    v.comp = THREE.MathUtils.clamp((v.comp || 0) + v.compV * h, -0.01, travel);
  }
}
