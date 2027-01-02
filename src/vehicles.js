import * as THREE from 'three';
import { boxPts } from './physics/collide.js';
import { modelParts } from './models.js';
import { rideBike, airBike, driveCar, indicatorStep, setIndicator } from './physics/handling.js';
import { detailMaterial, contactShadowMaterial } from './surface.js';
import { pushOffRoad, roadClearance, footprintPoints } from './world/placement.js';
import { insideAny } from './world/outline.js';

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
const AMBER = C('#e8860c'), TRIM = C('#242528');
// Plates are brighter than paint white so they still read as a plate after the per-vehicle tint multiplies
// every vertex colour (on the yellow bus that lands as the yellow commercial plate it should be).
const PLATE = C('#ffffff').multiplyScalar(1.35), PLATEBAR = C('#17181a');
/** Number plate facing dir (+1 front, -1 rear): pale plate, dark character bars, no readable registration. */
function plate(p, x, y, z, w = 0.46, dir = 1) {
  const h = Math.max(0.07, w * 0.23);
  part(p, box(w, h, 0.018), PLATE, x, y, z);
  let bx = x - w * 0.41;
  for (const bw of [0.055, 0.036, 0.06, 0.034, 0.052, 0.058]) {
    const s = bw * (w / 0.46);
    part(p, box(s, h * 0.6, 0.008), PLATEBAR, bx + s / 2, y, z + dir * 0.013);
    bx += s + w * 0.028;
  }
}
/** Mirrors, indicators, tail light and rear plate shared by the two-wheeler fallbacks. Front parts steer. */
function bikeTrim(p, { barY, barZ, barW, tailY, tailZ, indY, indZ }) {
  for (const s of [-1, 1]) {
    part(p, box(0.018, 0.15, 0.018), BLACK, s * (barW / 2 - 0.07), barY + 0.07, barZ, 0, 0, -s * 0.28, 'steer'); // mirror stalk
    part(p, box(0.13, 0.08, 0.032), BLACK, s * (barW / 2 - 0.03), barY + 0.16, barZ - 0.01, 0, 0, 0, 'steer'); // mirror head
    part(p, box(0.11, 0.06, 0.01), GLASS, s * (barW / 2 - 0.03), barY + 0.16, barZ - 0.03, 0, 0, 0, 'steer'); // mirror glass
    part(p, box(0.075, 0.045, 0.045), AMBER, s * 0.2, indY, indZ, 0, 0, 0, 'steer'); // front indicator
    part(p, box(0.07, 0.04, 0.04), AMBER, s * 0.17, tailY, tailZ + 0.03); // rear indicator
  }
  part(p, box(0.14, 0.065, 0.045), RED, 0, tailY + 0.02, tailZ); // tail light
  plate(p, 0, tailY - 0.14, tailZ - 0.03, 0.25, -1);
}
/** Dark hub centre over the pale wheel disc, so wheels read as tyre / rim / hub instead of two flat discs. */
function hub(p, r, w, x, y, z, tag) {
  part(p, new THREE.CylinderGeometry(r * 0.24, r * 0.24, w + 0.018, 8).rotateZ(Math.PI / 2), DARK, x, y, z, 0, 0, 0, tag);
}

/** A motorcycle wheel that reads as one: rounded tyre profile, rim, spokes (5 alloy / many wire),
 *  drilled-look brake disc and hub. Tag wheelF/wheelR so it spins; the caliper does not. */
function bikeWheel(p, r, w, z, tag, { spokes = 5, disc = true, dualDisc = false } = {}) {
  part(p, new THREE.TorusGeometry(r - w / 2, w / 2, 7, 20).rotateY(Math.PI / 2), TYRE, 0, r, z, 0, 0, 0, tag);
  part(p, new THREE.TorusGeometry(r * 0.62, 0.016, 5, 18).rotateY(Math.PI / 2), spokes > 6 ? STEEL : DARK, 0, r, z, 0, 0, 0, tag);
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI;
    part(p, box(spokes > 6 ? 0.012 : w * 0.42, r * 1.22, spokes > 6 ? 0.012 : 0.035),
      spokes > 6 ? STEEL : DARK, 0, r, z, a, 0, 0, tag);
  }
  if (disc) for (const sx of dualDisc ? [-1, 1] : [1]) {
    part(p, cyl(r * 0.4, r * 0.4, 0.012, 16).rotateZ(Math.PI / 2), STEEL, sx * (w / 2 + 0.008), r, z, 0, 0, 0, tag);
    part(p, box(0.045, 0.09, 0.07), DARK, sx * (w / 2 + 0.012), r + r * 0.32, z - r * 0.3, 0, 0, 0, tag === 'wheelF' ? 'steer' : 'body'); // caliper
  }
  hub(p, r, w, 0, r, z, tag);
}
/** Running gear every real bike has and the old models lacked: swingarm, chain + sprocket, rear
 *  shock, foot pegs where the rider's feet land, and rubber grips on the bar ends. */
function bikeDetails(p, { wb, r, pegY = 0.34, pegZ = -0.05, singleArm = false, chain = true }) {
  for (const sx of singleArm ? [1] : [-1, 1])
    part(p, box(0.055, 0.09, wb * 0.52), DARK, sx * 0.11, r + 0.06, -wb * 0.26, -0.1);
  if (chain) {
    part(p, box(0.018, 0.03, wb * 0.5), BLACK, -0.13, r + 0.1, -wb * 0.27, -0.06); // chain run
    part(p, cyl(r * 0.34, r * 0.34, 0.014, 14).rotateZ(Math.PI / 2), STEEL, -0.125, r, -wb / 2, 0, 0, 0, 'wheelR'); // rear sprocket
  }
  part(p, cyl(0.028, 0.028, 0.42, 8), STEEL, 0, r + 0.28, -wb * 0.22, 0.5); // rear shock
  part(p, cyl(0.042, 0.042, 0.2, 8), RED, 0, r + 0.3, -wb * 0.24, 0.5); // spring
  for (const sx of [-1, 1]) part(p, cyl(0.02, 0.02, 0.13, 6).rotateZ(Math.PI / 2), BLACK, sx * 0.22, pegY, pegZ);
}
function gripBar(p, x, y, z) {
  for (const sx of [-1, 1]) part(p, cyl(0.021, 0.021, 0.13, 8).rotateZ(Math.PI / 2), BLACK, sx * x, y, z, 0, 0, 0, 'steer');
}
function bikeCommon(p, { wb, r, spokes = 5, dualDisc = false }) {
  bikeWheel(p, r, 0.13, wb / 2, 'wheelF', { spokes, dualDisc });
  bikeWheel(p, r, 0.16, -wb / 2, 'wheelR', { spokes });
  return p;
}
const MODELS = {
  duke: {
    name: 'KTM Duke 250', kind: 'bike', wb: 1.36, r: 0.3, len: 2.0, width: 0.8, top: 140, accel: 3.9, mass: 236, brake: 8.6, mu: 1.08, rake: 24.5, trail: 0.095, lock: 0.61, launch: 0.52, roll: 6.8, hcg: 0.58, lean: 0.95, slide: 0.82, posture: 'bike', hull: [[0, 0, 0.42, 2.0, 0, 0.95], [0, 0.45, 0.7, 0.14, 0.9, 1.05]], seat: [0, 0.83, -0.18],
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
      bikeDetails(p, { wb: 1.36, r: 0.3, pegY: 0.36, pegZ: -0.08 });
      part(p, box(0.3, 0.3, 0.06), DARK, 0, 0.55, 0.34, -0.2); // radiator
      gripBar(p, 0.29, 1.0, 0.45);
      bikeTrim(p, { barY: 1.0, barZ: 0.45, barW: 0.68, tailY: 0.92, tailZ: -0.8, indY: 0.88, indZ: 0.68 });
      return p;
    },
  },
  guerrilla: {
    name: 'Royal Enfield Guerrilla 450', kind: 'bike', wb: 1.44, r: 0.31, len: 2.09, width: 0.83, top: 160, accel: 4.2, mass: 255, brake: 8.6, mu: 1.06, rake: 25.5, trail: 0.1, lock: 0.6, launch: 0.54, roll: 6.2, hcg: 0.6, lean: 0.9, slide: 0.82, posture: 'classic', hull: [[0, 0, 0.5, 2.09, 0, 0.98], [0, 0.5, 0.76, 0.14, 0.95, 1.08]], seat: [0, 0.8, -0.2],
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
      part(p, cyl(0.062, 0.062, 0.42), STEEL, 0.21, 0.47, -0.55, Math.PI / 2 - 0.25); // exhaust heat shield
      bikeDetails(p, { wb: 1.44, r: 0.31, pegY: 0.34, pegZ: -0.1 });
      gripBar(p, 0.32, 1.03, 0.5);
      bikeTrim(p, { barY: 1.03, barZ: 0.5, barW: 0.74, tailY: 0.88, tailZ: -0.86, indY: 0.9, indZ: 0.7 });
      return p;
    },
  },
  scooter: {
    name: 'Scooter', kind: 'bike', wb: 1.26, r: 0.24, len: 1.8, width: 0.7, top: 85, accel: 2.4, mass: 186, brake: 6.3, mu: 0.95, rake: 26.5, trail: 0.085, lock: 0.7, launch: 0.4, roll: 6.4, hcg: 0.55, lean: 0.75, slide: 0.84, hull: [[0, 0, 0.5, 1.8, 0, 0.82], [0, 0.45, 0.62, 0.22, 0.82, 1.08]], seat: [0, 0.74, -0.25], scooter: true,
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
      part(p, cyl(0.055, 0.065, 0.44), STEEL, 0.2, 0.3, -0.42, Math.PI / 2 - 0.12); // exhaust with heat shield tone
      part(p, box(0.3, 0.03, 0.05), CHROME, 0, 0.82, -0.62); // rear grab rail
      gripBar(p, 0.25, 1.0, 0.45);
      bikeTrim(p, { barY: 1.02, barZ: 0.45, barW: 0.6, tailY: 0.64, tailZ: -0.69, indY: 0.84, indZ: 0.57 });
      return p;
    },
  },
  cycle: {
    name: 'Bicycle', kind: 'cycle', wb: 1.05, r: 0.34, len: 1.72, width: 0.6, top: 32, accel: 1.6, mass: 85, brake: 5, mu: 0.95, rake: 24, trail: 0.06, lock: 0.75, roll: 7, hcg: 0.9, lean: 0.6, slide: 0.86, hull: [[0, 0, 0.32, 1.72, 0, 1.0], [0, 0.42, 0.6, 0.08, 0.97, 1.03]], seat: [0, 0.95, -0.28],
    colors: ['#1d1d1f', '#b0262a', '#2457a6', '#e6e6e6', '#3d7a3a'],
    build() {
      const p = [];
      for (const [z, tag] of [[0.525, 'wheelF'], [-0.525, 'wheelR']]) {
        part(p, new THREE.TorusGeometry(0.32, 0.025, 5, 18).rotateY(Math.PI / 2), TYRE, 0, 0.34, z, 0, 0, 0, tag);
        part(p, cyl(0.02, 0.02, 0.06, 6).rotateZ(Math.PI / 2), STEEL, 0, 0.34, z, 0, 0, 0, tag);
        for (let i = 0; i < 6; i++) part(p, box(0.008, 0.62, 0.008), STEEL, 0, 0.34, z, (i / 6) * Math.PI, 0, 0, tag);
      }
      part(p, cyl(0.022, 0.022, 0.7, 6), PAINT, 0, 0.62, 0.05, -1.1); // down tube
      part(p, cyl(0.022, 0.022, 0.62, 6), PAINT, 0, 0.8, 0.12, Math.PI / 2 - 0.15); // top tube
      part(p, cyl(0.022, 0.022, 0.6, 6), PAINT, 0, 0.62, -0.2, 0.25); // seat tube
      part(p, cyl(0.018, 0.018, 0.55, 6), PAINT, 0, 0.36, -0.28, Math.PI / 2 - 0.1); // chain stay
      part(p, box(0.15, 0.05, 0.26), SEAT, 0, 0.93, -0.3);
      part(p, cyl(0.02, 0.02, 0.62, 6), CHROME, 0, 0.66, 0.5, -0.3, 0, 0, 'steer');
      part(p, box(0.58, 0.03, 0.03), BLACK, 0, 1.0, 0.42, 0, 0, 0, 'steer');
      part(p, cyl(0.09, 0.09, 0.03, 10).rotateZ(Math.PI / 2), DARK, 0, 0.34, -0.05);
      part(p, box(0.07, 0.05, 0.03), RED, 0, 0.88, -0.44); // rear reflector
      part(p, box(0.06, 0.06, 0.05), LAMP, 0, 0.92, 0.5, 0, 0, 0, 'steer'); // front lamp
      part(p, box(0.16, 0.03, 0.3), BLACK, 0, 0.7, 0.58, 0.25, 0, 0, 'steer'); // front mudguard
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
      part(p, box(2.52, 0.9, 9.0), GLASS, 0, 2.25, -0.3); // window band, divided below
      part(p, box(2.3, 1.1, 0.06), GLASS, 0, 2.2, 5.21); // windscreen
      part(p, box(0.07, 1.12, 0.05), PAINT, 0, 2.2, 5.23); // windscreen centre pillar
      for (const s of [-1, 1]) part(p, box(0.035, 0.72, 0.02), BLACK, s * 0.52, 2.02, 5.26, 0, 0, s * 0.55); // wipers
      part(p, box(2.54, 0.12, 10.42), C('#3b3b3b'), 0, 0.62, 0); // rub strip
      part(p, box(2.4, 0.1, 10.2), C('#e9e4d6'), 0, 2.98, 0); // roof
      // Window pillars and rails: the band becomes nine individual sliding windows a side.
      for (const s of [-1, 1]) {
        const x = s * 1.265;
        for (let i = 0; i <= 9; i++) part(p, box(0.03, 0.94, 0.1), PAINT, x, 2.25, -4.8 + i * 1.0);
        part(p, box(0.025, 0.05, 9.05), TRIM, x, 2.72, -0.3); // top frame rail
        part(p, box(0.025, 0.06, 9.05), TRIM, x, 1.78, -0.3); // sill rail
        part(p, box(0.02, 0.035, 9.0), TRIM, x, 2.28, -0.3); // sliding-window mid rail
        part(p, box(0.025, 0.09, 9.9), C('#31445c'), x, 1.58, -0.1); // side stripe / rub rail
        part(p, box(0.025, 0.07, 9.9), TRIM, x, 0.98, -0.1); // lower rub rail
        part(p, box(0.03, 0.09, 0.16), AMBER, x, 1.02, 4.92); // side indicator
        part(p, box(0.03, 0.09, 0.16), RED, x, 1.02, -4.95); // side reflector
      }
      // Destination board above the windscreen: dark LED panel, no fake text.
      part(p, box(1.56, 0.36, 0.06), BLACK, 0, 2.84, 5.22);
      part(p, box(1.4, 0.25, 0.02), C('#5c3d0e'), 0, 2.84, 5.26);
      part(p, box(0.03, 0.3, 0.72), BLACK, -1.27, 2.84, 4.55); // side destination board
      // Entry door ahead of the front wheel on the left: recess, glazed leaves, split line, steps.
      part(p, box(0.04, 1.95, 0.92), DARK, -1.26, 1.58, 4.55);
      part(p, box(0.03, 0.82, 0.8), GLASS, -1.28, 2.08, 4.55);
      part(p, box(0.035, 1.95, 0.045), PAINT, -1.285, 1.58, 4.55); // door split
      part(p, box(0.035, 0.05, 0.92), TRIM, -1.285, 1.62, 4.55); // door waist rail
      part(p, box(0.16, 0.05, 0.8), STEEL, -1.32, 0.52, 4.55); // steps
      part(p, box(0.22, 0.05, 0.8), STEEL, -1.35, 0.3, 4.55);
      part(p, box(0.03, 0.3, 0.04), CHROME, -1.29, 1.35, 4.18); // grab handle
      // Front face: grille with slats, lamp clusters, bumper.
      part(p, box(1.44, 0.44, 0.05), DARK, 0, 1.02, 5.21);
      for (let i = 0; i < 3; i++) part(p, box(1.36, 0.045, 0.02), CHROME, 0, 0.9 + i * 0.13, 5.24);
      for (const s of [-1, 1]) {
        part(p, box(0.46, 0.34, 0.05), BLACK, s * 0.92, 1.12, 5.21); // headlamp housing
        part(p, box(0.17, 0.2, 0.04), LAMP, s * 0.83, 1.12, 5.24);
        part(p, box(0.17, 0.2, 0.04), LAMP, s * 1.03, 1.12, 5.24);
        part(p, box(0.13, 0.13, 0.04), AMBER, s * 1.14, 0.86, 5.23); // indicator
        part(p, box(0.16, 0.11, 0.04), LAMP, s * 0.92, 0.78, 5.23); // fog lamp
        part(p, box(0.24, 0.04, 0.04), BLACK, s * 1.32, 2.52, 5.02); // mirror arm (folded in: housings at ±1.42, not ±1.58, so parked buses clear their neighbours)
        part(p, box(0.09, 0.44, 0.2), BLACK, s * 1.42, 2.36, 5.02); // mirror housing
        part(p, box(0.065, 0.38, 0.02), GLASS, s * 1.42, 2.36, 4.91); // mirror glass
      }
      part(p, box(2.56, 0.3, 0.14), TRIM, 0, 0.56, 5.24); // front bumper
      part(p, box(2.56, 0.3, 0.14), TRIM, 0, 0.56, -5.24); // rear bumper
      plate(p, 0, 0.56, 5.32, 0.54, 1);
      plate(p, 0, 0.56, -5.32, 0.54, -1);
      // Rear face: window with pillars, emergency-door outline, vertical lamp clusters.
      part(p, box(2.0, 0.82, 0.05), GLASS, 0, 2.32, -5.21);
      for (const x of [-0.66, 0, 0.66]) part(p, box(0.07, 0.84, 0.04), PAINT, x, 2.32, -5.23);
      part(p, box(0.95, 1.7, 0.03), TRIM, 0, 1.45, -5.215); // emergency door outline panel
      part(p, box(0.85, 1.6, 0.02), PAINT, 0, 1.45, -5.225);
      part(p, box(0.2, 0.04, 0.03), BLACK, 0.3, 1.45, -5.24); // its handle
      for (const s of [-1, 1]) {
        part(p, box(0.24, 0.78, 0.05), BLACK, s * 1.08, 1.28, -5.21); // rear lamp housing
        part(p, box(0.16, 0.3, 0.04), RED, s * 1.08, 1.44, -5.24);
        part(p, box(0.16, 0.16, 0.04), AMBER, s * 1.08, 1.18, -5.24);
        part(p, box(0.16, 0.13, 0.04), LAMP, s * 1.08, 1.0, -5.24); // reversing lamp
      }
      // Roof AC pod with vents, and a roof hatch.
      part(p, box(1.5, 0.18, 4.4), C('#d8d4c8'), 0, 3.1, -0.6);
      for (let i = 0; i < 5; i++) part(p, box(1.34, 0.03, 0.16), TRIM, 0, 3.2, -2.3 + i * 0.85);
      part(p, box(0.8, 0.07, 0.8), C('#cfcabd'), 0, 3.05, 3.4);
      // Fuel flap and exhaust.
      part(p, cyl(0.1, 0.1, 0.025, 12).rotateZ(Math.PI / 2), TRIM, 1.26, 1.22, -3.9);
      part(p, cyl(0.045, 0.045, 0.4), DARK, -0.95, 0.32, -5.3, Math.PI / 2);
      for (const [z, tag] of [[2.8, 'wheelF'], [-2.8, 'wheelR']]) for (const x of [-1.05, 1.05]) {
        part(p, wheelGeo(0.5, 0.32), TYRE, x, 0.5, z, 0, 0, 0, tag);
        part(p, wheelGeo(0.26, 0.34), STEEL, x, 0.5, z, 0, 0, 0, tag); // rim
        hub(p, 0.5, 0.34, x, 0.5, z, tag);
        const arch = new THREE.TorusGeometry(0.57, 0.04, 4, 10, Math.PI).rotateY(Math.PI / 2);
        part(p, arch, TRIM, Math.sign(x) * 1.24, 0.5, z); // wheel-arch trim
        part(p, box(0.38, 0.42, 0.04), BLACK, x, 0.27, z - 0.6); // mud flap
      }
      return p;
    },
  },
};

/** Collision boxes [cx, cz, w, d, y0, y1] matching car(): the lower body and the narrower cabin above it. */
function carHull({ L, W, H, r, cabin: [cz, cl], tall }) {
  const bodyTop = r * 0.75 + (tall ? 0.78 : 0.62);
  return [[0, 0, W + 0.04, L + 0.02, 0, bodyTop], [0, cz, W * 0.92, cl + 0.1, bodyTop, H]];
}

function car({ L, W, H, wb, r, cabin, hood, boot, tall, trim = true }) {
  const p = [];
  const bodyH = tall ? 0.78 : 0.62, y0 = r * 0.75;
  part(p, box(W, bodyH, L), PAINT, 0, y0 + bodyH / 2, 0); // lower body
  part(p, box(W * 0.98, 0.08, L * 0.99), C('#2f3033'), 0, y0 + 0.06, 0); // sill
  const [cz, cl] = cabin, ch = H - y0 - bodyH;
  part(p, box(W * 0.9, ch, cl), PAINT, 0, y0 + bodyH + ch / 2, cz); // cabin
  part(p, box(W * 0.92, ch * 0.72, cl * 0.96), GLASS, 0, y0 + bodyH + ch * 0.45, cz); // glasshouse band
  part(p, box(W * 0.8, ch * 0.66, 0.04), GLASS, 0, y0 + bodyH + ch * 0.42, cz + cl / 2 + 0.03, -0.45); // windscreen
  part(p, box(W * 0.8, ch * 0.6, 0.04), GLASS, 0, y0 + bodyH + ch * 0.42, cz - cl / 2 - 0.03, 0.5); // rear glass
  // A/B/C pillars over the glass band, a waist rail under it, and a roof rail above.
  for (const s of [-1, 1]) {
    const x = s * (W * 0.46 + 0.006);
    for (const [pz, pw] of [[cz + cl * 0.46, 0.09], [cz + cl * 0.05, 0.07], [cz - cl * 0.34, 0.13]])
      part(p, box(0.022, ch * 0.74, pw), PAINT, x, y0 + bodyH + ch * 0.45, pz);
    part(p, box(0.02, 0.035, cl * 0.97), TRIM, x, y0 + bodyH + ch * 0.07, cz); // window sill trim
    // Door shut lines a few mm proud of the flank, with handles just ahead of each rear shut line.
    const fx = s * (W / 2 + 0.004);
    for (const dz of [cz + cl * 0.44, cz + cl * 0.03, cz - cl * 0.38])
      part(p, box(0.012, bodyH * 0.8, 0.018), TRIM, fx, y0 + bodyH * 0.52, dz);
    part(p, box(0.012, 0.018, cl * 0.86), TRIM, fx, y0 + bodyH * 0.14, cz + cl * 0.03); // door bottom line
    if (trim) for (const dz of [cz + cl * 0.16, cz - cl * 0.25])
      part(p, box(0.025, 0.035, 0.17), DARK, s * (W / 2 + 0.008), y0 + bodyH * 0.84, dz); // door handles
    if (trim) part(p, box(0.02, 0.05, 0.13), AMBER, fx, y0 + bodyH * 0.78, L / 2 - 0.62); // indicator repeater
  }
  for (const x of [-W * 0.34, W * 0.34]) {
    part(p, box(0.36, 0.16, 0.03), BLACK, x, y0 + bodyH * 0.72, L / 2 + 0.005); // headlamp housing
    part(p, box(0.32, 0.12, 0.04), LAMP, x, y0 + bodyH * 0.72, L / 2 + 0.01);
    part(p, box(0.34, 0.16, 0.03), BLACK, x, y0 + bodyH * 0.72, -L / 2 - 0.005); // tail-lamp housing
    part(p, box(0.3, 0.12, 0.04), RED, x, y0 + bodyH * 0.72, -L / 2 - 0.01);
    if (trim) {
      part(p, box(0.1, 0.1, 0.04), AMBER, Math.sign(x) * (W / 2 - 0.09), y0 + bodyH * 0.72, L / 2 + 0.01); // front indicator
      part(p, box(0.1, 0.1, 0.04), AMBER, Math.sign(x) * (W / 2 - 0.09), y0 + bodyH * 0.72, -L / 2 - 0.01); // rear indicator
    }
  }
  part(p, box(W * 0.5, 0.14, 0.04), C('#222'), 0, y0 + bodyH * 0.4, L / 2 + 0.01); // grille
  part(p, box(W * 0.46, 0.03, 0.02), CHROME, 0, y0 + bodyH * 0.4, L / 2 + 0.035); // grille bar
  part(p, box(W * 0.72, 0.1, 0.03), TRIM, 0, y0 + 0.1, L / 2 + 0.01); // front valance intake
  if (trim) {
    plate(p, 0, y0 + bodyH * 0.18, L / 2 + 0.02, 0.46, 1);
    plate(p, 0, y0 + bodyH * 0.62, -L / 2 - 0.02, 0.46, -1);
    part(p, cyl(0.038, 0.038, 0.12), STEEL, W * 0.32, 0.17, -L / 2 - 0.03, Math.PI / 2); // exhaust tip
    part(p, cyl(0.028, 0.028, 0.02), BLACK, W * 0.32, 0.17, -L / 2 - 0.09, Math.PI / 2); // exhaust bore
  }
  for (const s of [-1, 1]) { // mirrors on short arms, glass facing the driver
    part(p, box(0.1, 0.03, 0.03), PAINT, s * (W / 2 + 0.03), y0 + bodyH + 0.06, cz + cl / 2 - 0.3);
    part(p, box(0.15, 0.09, 0.11), PAINT, s * (W / 2 + 0.09), y0 + bodyH + 0.09, cz + cl / 2 - 0.3);
    part(p, box(0.12, 0.065, 0.015), GLASS, s * (W / 2 + 0.09), y0 + bodyH + 0.09, cz + cl / 2 - 0.36);
  }
  for (const [z, tag] of [[wb / 2, 'wheelF'], [-wb / 2, 'wheelR']]) for (const x of [-W / 2 + 0.12, W / 2 - 0.12]) {
    part(p, wheelGeo(r, 0.2), TYRE, x, r, z, 0, 0, 0, tag);
    part(p, wheelGeo(r * 0.6, 0.21), STEEL, x, r, z, 0, 0, 0, tag);
    hub(p, r, 0.21, x, r, z, tag);
    const arch = new THREE.TorusGeometry(r + 0.035, 0.026, 4, 9, Math.PI).rotateY(Math.PI / 2);
    part(p, arch, TRIM, Math.sign(x) * (W / 2 - 0.008), r, z); // arch lip
  }
  return p;
}

// Published road figures: top speed in km/h, accel is the low-speed m/s² that reaches 100 km/h on the (1-(u/top)²) curve
// with a rider in the mass. Superbikes and the formula car get a little extra on Shift (nitro).
function axle(p, wb, r, fw, rw, spokes = 5, dualDisc = false) {
  bikeWheel(p, r, fw, wb / 2, 'wheelF', { spokes, dualDisc });
  bikeWheel(p, r, rw, -wb / 2, 'wheelR', { spokes });
}
function bars(p, wb, y, wide) {
  part(p, cyl(0.028, 0.028, 0.6), CHROME, 0.1, y, wb / 2 - 0.02, -0.4, 0, 0, 'steer');
  part(p, cyl(0.028, 0.028, 0.6), CHROME, -0.1, y, wb / 2 - 0.02, -0.4, 0, 0, 'steer');
  part(p, box(wide, 0.032, 0.032), BLACK, 0, y + 0.32, wb / 2 - 0.14, 0, 0, 0, 'steer');
}
Object.assign(MODELS, {
  hunter: {
    name: 'Royal Enfield Hunter 350', kind: 'bike', posture: 'classic', wb: 1.37, r: 0.32, len: 2.05, width: 0.8, top: 114, accel: 2.8, mass: 251, brake: 7.4, mu: 1.0, rake: 26, trail: 0.1, lock: 0.59, launch: 0.45, roll: 5.8, hcg: 0.62, lean: 0.82, slide: 0.84, travel: 0.06,
    hull: [[0, 0, 0.46, 2.05, 0, 0.95], [0, 0.4, 0.72, 0.12, 0.9, 1.05]], seat: [0, 0.8, -0.22],
    colors: ['#2a2a2a', '#8d1d22', '#1d4e89', '#c5b9a4'],
    build() {
      const p = [], wb = 1.37, r = 0.32;
      axle(p, wb, r, 0.11, 0.14, 12); bars(p, wb, 0.7, 0.7);
      const tank = new THREE.SphereGeometry(0.2, 10, 7).scale(0.8, 0.65, 1.35);
      part(p, tank, PAINT, 0, 0.8, 0.12);
      part(p, box(0.28, 0.06, 0.55), SEAT, 0, 0.78, -0.32);
      part(p, box(0.3, 0.32, 0.36), DARK, 0, 0.42, 0);
      part(p, cyl(0.05, 0.06, 0.7), BLACK, 0.18, 0.38, -0.4, Math.PI / 2 - 0.2);
      part(p, cyl(0.09, 0.09, 0.1, 12), DARK, 0, 0.9, 0.62, Math.PI / 2, 0, 0, 'steer');
      part(p, cyl(0.065, 0.065, 0.02, 12), LAMP, 0, 0.9, 0.68, Math.PI / 2, 0, 0, 'steer');
      part(p, cyl(0.058, 0.058, 0.4), CHROME, 0.19, 0.43, -0.52, Math.PI / 2 - 0.2); // exhaust heat shield
      part(p, box(0.15, 0.03, 0.42), PAINT, 0, 0.68, 0.68, 0.25, 0, 0, 'steer'); // front mudguard
      part(p, box(0.17, 0.03, 0.4), PAINT, 0, 0.66, -0.72, -0.2); // rear mudguard
      part(p, box(0.3, 0.18, 0.3), PAINT, 0, 0.58, -0.3); // side panels
      bikeDetails(p, { wb, r, pegY: 0.32, pegZ: -0.08 });
      gripBar(p, 0.3, 1.02, 0.545);
      bikeTrim(p, { barY: 1.02, barZ: 0.55, barW: 0.7, tailY: 0.8, tailZ: -0.64, indY: 0.88, indZ: 0.64 });
      return p;
    },
  },
  mt15: {
    name: 'Yamaha MT-15', kind: 'bike', posture: 'bike', wb: 1.34, r: 0.28, len: 1.98, width: 0.76, top: 123, accel: 3.2, mass: 211, brake: 8.2, mu: 1.1, rake: 25, trail: 0.089, lock: 0.62, launch: 0.5, roll: 6.9, hcg: 0.54, lean: 0.98, slide: 0.8, travel: 0.045,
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
      part(p, cyl(0.045, 0.06, 0.5), STEEL, 0.17, 0.32, -0.42, Math.PI / 2 - 0.18); // upswept muffler
      part(p, box(0.28, 0.26, 0.05), DARK, 0, 0.52, 0.3, -0.2); // radiator
      part(p, box(0.3, 0.12, 0.4), PAINT, 0, 0.3, 0.05); // belly pan
      part(p, box(0.13, 0.03, 0.3), BLACK, 0, 0.6, 0.66, 0.2, 0, 0, 'steer'); // front mudguard
      bikeDetails(p, { wb, r, pegY: 0.36, pegZ: -0.1 });
      gripBar(p, 0.27, 0.98, 0.53);
      bikeTrim(p, { barY: 0.98, barZ: 0.53, barW: 0.64, tailY: 0.88, tailZ: -0.66, indY: 0.86, indZ: 0.6 });
      return p;
    },
  },
  rs457: {
    name: 'Aprilia RS 457', kind: 'bike', posture: 'sport', wb: 1.35, r: 0.29, len: 2.0, width: 0.74, top: 190, accel: 5.4, mass: 245, brake: 9.2, mu: 1.18, rake: 24, trail: 0.095, lock: 0.55, launch: 0.58, roll: 7.4, hcg: 0.5, lean: 1.05, slide: 0.78, down: 0.02, travel: 0.04,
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
      part(p, box(0.34, 0.3, 0.38), DARK, 0, 0.42, 0.02); // engine under the fairing
      part(p, cyl(0.04, 0.055, 0.45), STEEL, 0.19, 0.36, -0.4, Math.PI / 2 - 0.15); // side exhaust
      for (const sx of [-1, 1]) part(p, box(0.16, 0.02, 0.22), PAINT, sx * 0.3, 0.68, 0.45, 0, 0, sx * -0.25); // winglets
      bikeDetails(p, { wb, r, pegY: 0.4, pegZ: -0.16 });
      gripBar(p, 0.24, 0.94, 0.535);
      bikeTrim(p, { barY: 0.94, barZ: 0.54, barW: 0.58, tailY: 0.72, tailZ: -0.56, indY: 0.66, indZ: 0.68 });
      return p;
    },
  },
  panigale: {
    name: 'Ducati Panigale V4', kind: 'bike', posture: 'sport', wb: 1.47, r: 0.3, len: 2.1, width: 0.78, top: 299, accel: 7.5, mass: 268, brake: 10.2, mu: 1.26, rake: 24.5, trail: 0.1, lock: 0.47, launch: 0.68, roll: 7.6, hcg: 0.46, lean: 1.12, slide: 0.76, down: 0.045, nitro: true, travel: 0.035,
    hull: [[0, 0, 0.52, 2.1, 0, 0.82], [0, 0.3, 0.64, 0.16, 0.78, 1.02]], seat: [0, 0.72, -0.22],
    colors: ['#c8102e', '#1a1a1a', '#f2f2f2'],
    build() {
      const p = [], wb = 1.47, r = 0.3;
      axle(p, wb, r, 0.15, 0.2, 5, true); bars(p, wb, 0.58, 0.56);
      part(p, box(0.46, 0.32, 0.9), PAINT, 0, 0.55, 0.25, -0.2);
      part(p, box(0.5, 0.22, 0.7), PAINT, 0, 0.48, -0.25);
      part(p, box(0.34, 0.16, 0.36), GLASS, 0, 0.72, 0.2, -0.7);
      part(p, box(0.22, 0.05, 0.32), SEAT, 0, 0.7, -0.35, 0.2);
      part(p, box(0.2, 0.04, 0.28), DARK, 0, 0.78, -0.62); // tail
      part(p, box(0.14, 0.08, 0.1), LAMP, 0, 0.62, 0.72, 0, 0, 0, 'steer');
      part(p, box(0.36, 0.32, 0.42), DARK, 0, 0.44, 0.02); // V4 engine
      for (const sx of [-1, 1]) {
        part(p, box(0.2, 0.02, 0.26), PAINT, sx * 0.34, 0.66, 0.5, 0, 0, sx * -0.3); // winglets
        part(p, cyl(0.035, 0.045, 0.34), STEEL, sx * 0.1, 0.72, -0.66, Math.PI / 2 - 0.1); // undertail exhausts
      }
      bikeDetails(p, { wb, r, pegY: 0.42, pegZ: -0.18, singleArm: true });
      gripBar(p, 0.23, 0.9, 0.595);
      bikeTrim(p, { barY: 0.9, barZ: 0.6, barW: 0.56, tailY: 0.78, tailZ: -0.76, indY: 0.6, indZ: 0.7 });
      return p;
    },
  },
  s1000rr: {
    name: 'BMW S 1000 RR', kind: 'bike', posture: 'sport', wb: 1.46, r: 0.3, len: 2.08, width: 0.76, top: 303, accel: 7.4, mass: 267, brake: 10.2, mu: 1.24, rake: 23.9, trail: 0.094, lock: 0.48, launch: 0.68, roll: 7.6, hcg: 0.46, lean: 1.1, slide: 0.76, down: 0.04, nitro: true, travel: 0.035,
    hull: [[0, 0, 0.5, 2.08, 0, 0.82], [0, 0.32, 0.66, 0.16, 0.78, 1.04]], seat: [0, 0.73, -0.2],
    colors: ['#f2f2f2', '#1b6bd4', '#111111', '#c8102e'],
    build() {
      const p = [], wb = 1.46, r = 0.3;
      axle(p, wb, r, 0.15, 0.2, 5, true); bars(p, wb, 0.6, 0.58);
      part(p, box(0.44, 0.34, 0.85), PAINT, 0, 0.58, 0.22, -0.18);
      part(p, box(0.5, 0.24, 0.75), PAINT, 0, 0.5, -0.22);
      part(p, box(0.2, 0.1, 0.16), DARK, 0.16, 0.72, 0.35); // asymmetric intake
      part(p, box(0.32, 0.14, 0.34), GLASS, 0, 0.74, 0.18, -0.65);
      part(p, box(0.22, 0.05, 0.36), SEAT, 0, 0.72, -0.32);
      part(p, box(0.18, 0.08, 0.1), LAMP, 0, 0.64, 0.7, 0, 0, 0, 'steer');
      part(p, box(0.36, 0.32, 0.42), DARK, 0, 0.44, 0.02); // inline-four
      part(p, cyl(0.05, 0.065, 0.5), STEEL, 0.21, 0.4, -0.45, Math.PI / 2 - 0.12); // side muffler
      for (const sx of [-1, 1]) part(p, box(0.2, 0.02, 0.26), PAINT, sx * 0.33, 0.68, 0.48, 0, 0, sx * -0.3); // M winglets
      bikeDetails(p, { wb, r, pegY: 0.42, pegZ: -0.18 });
      gripBar(p, 0.24, 0.92, 0.59);
      bikeTrim(p, { barY: 0.92, barZ: 0.59, barW: 0.58, tailY: 0.72, tailZ: -0.56, indY: 0.62, indZ: 0.68 });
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
        part(p, wheelGeo(r * 0.55, w + 0.012), DARK, x, r, z, 0, 0, 0, tag); // wheel cover
        hub(p, r, w + 0.012, x, r, z, tag);
      }
      part(p, box(0.1, 0.05, 0.04), RED, 0, 0.62, -2.42); // rain light
      return p;
    },
  },
  nascar: {
    name: 'Stock car', kind: 'car', wb: 2.8, r: 0.36, len: 5.1, width: 1.95, top: 320, accel: 7.2, mass: 1540, brake: 12, mu: 1.42, hcg: 0.42, slide: 0.84, down: 0.1, travel: 0.06, track: 1.6,
    hull: carHull({ L: 5.1, W: 1.95, H: 1.3, r: 0.36, cabin: [-0.2, 1.7] }), seat: [-0.4, 0.5, 0.1],
    colors: ['#f0c000', '#c8102e', '#1d4e9c', '#f4f4f4', '#111111'],
    build() {
      const p = car({ L: 5.1, W: 1.95, H: 1.3, wb: 2.8, r: 0.36, cabin: [-0.2, 1.7], hood: 0.55, trim: false }); // stock car: no plates or road trim
      part(p, box(1.6, 0.34, 0.08), PAINT, 0, 1.15, -2.2);
      part(p, box(0.4, 0.32, 0.02), C('#111'), -0.99, 0.72, 0.15);
      part(p, box(1.9, 0.04, 0.5), PAINT, 0, 0.5, 2.2);
      return p;
    },
  },
});

// Camera / interaction anchors every model carries (local space, +z forward, +x the vehicle's left):
// seat (driver, defined per model above), hood (bonnet camera), roofY (top camera / standing height),
// door (driver-side exit point), mirrorW (full width over the mirrors, for parking clearance).
export const MODEL_KEYS = Object.keys(MODELS);
for (const [key, m] of Object.entries(MODELS)) {
  m.roofY = m.hull.reduce((t, b) => Math.max(t, b[5]), 0);
  m.hood = m.bus ? [0, 1.55, 4.55] : m.kind === 'car' ? [0, (m.hcg ?? 0.55) + 0.62, m.len / 2 - 0.55] : [0, 1.02, m.wb / 2];
  m.door = [m.width / 2 + 0.55, 0, m.seat?.[2] ?? 0];
  m.mirrorW = m.bus ? 2.93 : m.kind === 'car' ? m.width + 0.24 : m.width;
  if (key === 'f1' || key === 'nascar') m.hood = [0, 0.72, m.len / 2 - 0.9];
}

// ---------- geometry cache ----------
const CACHE = {};
/** One side (sign of x) of a merged axle geometry, so each front wheel can steer about its own kingpin
 *  instead of the pair orbiting the axle centre. Triangles are kept whole by their centroid. */
function splitSide(geo, sign) {
  const pos = geo.attributes.position, nor = geo.attributes.normal, col = geo.attributes.color;
  const keep = [];
  for (let i = 0; i < pos.count; i += 3) {
    const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
    if (Math.sign(cx) === sign || Math.abs(cx) < 0.02) keep.push(i);
  }
  const n = keep.length * 3;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), Cc = new Float32Array(n * 3);
  let o = 0;
  for (const i of keep) for (let j = 0; j < 3; j++, o++) {
    P.set([pos.getX(i + j), pos.getY(i + j), pos.getZ(i + j)], o * 3);
    N.set([nor.getX(i + j), nor.getY(i + j), nor.getZ(i + j)], o * 3);
    if (col) Cc.set([col.getX(i + j), col.getY(i + j), col.getZ(i + j)], o * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.BufferAttribute(Cc, 3));
  g.computeBoundingSphere();
  return g;
}
export function modelGeometry(key) {
  // A procedural entry is only a stand-in: if the Blender model lands after
  // it was cached (slow first load, run 301), rebuild rather than pinning
  // the boxes for the session.
  if (!CACHE[key] || (!CACHE[key].glb && modelParts(key))) {
    const m = MODELS[key], glb = modelParts(key);
    // Blender bodies (tools/blender/vehicles.py) where they loaded; the procedural build otherwise.
    const parts = glb ? glb.map(p => ({ geo: p.geo.clone(), color: p.color, tag: /^wheel[FR]/.test(p.name) ? p.name.slice(0, 6) : p.name.startsWith('steer') ? 'steer' : 'body' })) : m.build();
    const wheelF = merge(parts, p => p.tag === 'wheelF');
    // Front wheel centre |x|, read off the geometry (procedural and Blender builds agree by construction).
    let lo = Infinity, hi = -Infinity;
    const fp = wheelF.attributes.position;
    for (let i = 0; i < fp.count; i++) { const x = fp.getX(i); if (x > 0.05) { lo = Math.min(lo, x); hi = Math.max(hi, x); } }
    CACHE[key] = {
      glb: !!glb,
      all: merge(parts, () => true),
      body: merge(parts, p => p.tag === 'body'),
      steer: merge(parts, p => p.tag === 'steer'),
      wheelF,
      wheelR: merge(parts, p => p.tag === 'wheelR'),
      wheelFL: m.kind === 'car' ? splitSide(wheelF, 1) : wheelF,
      wheelFR: m.kind === 'car' ? splitSide(wheelF, -1) : wheelF,
      wheelX: Number.isFinite(hi) ? (lo + hi) / 2 : 0,
    };
  }
  return CACHE[key];
}
export { MODELS };

// Handlebar grip centres in bike space (origin on the ground, +z forward), read off the steer mesh so a
// Blender bar and a procedural one both work. The grip is inset from the outer end of the widest high bar.
const GRIPS = {};
// Authored grip centres on the actual handlebar (not the mirror band the steer-mesh heuristic used to
// pick: mirrors sit ~13cm above the bar, which put the rider's hands up by the mirror heads with the
// elbows flared out horizontal — the "ninja run" arms). [half-width, height, z] in bike space.
const BAR_GRIPS = {
  duke: [0.29, 1.0, 0.45], guerrilla: [0.32, 1.03, 0.5], scooter: [0.25, 1.0, 0.45],
  cycle: [0.24, 1.0, 0.42], hunter: [0.3, 1.02, 0.545], mt15: [0.27, 0.98, 0.53],
  rs457: [0.24, 0.94, 0.535], panigale: [0.23, 0.9, 0.595], s1000rr: [0.24, 0.92, 0.59],
};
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
  if (!GRIPS[key]) {
    const g = BAR_GRIPS[key];
    GRIPS[key] = g ? [[-g[0], g[1], g[2]], [g[0], g[1], g[2]]] : gripsFrom(modelGeometry(key).steer);
  }
  return GRIPS[key];
}
/** Parking footprint of a baked / spawned vehicle {m, x, z, h}: hull plus a small clearance, mirrors included. */
function footprint(v) {
  const M = typeof v.m === 'string' ? MODELS[v.m] : v.m ?? MODELS[v.key];
  const hl = M.len / 2 + 0.15, hw = Math.max(M.width, M.mirrorW ?? 0) / 2 + 0.06;
  return { x: v.x, z: v.z, h: v.h ?? v.heading ?? 0, hl, hw, r: Math.hypot(hl, hw) };
}
/** Do two parking footprints ({m|key, x, z, h|heading}) intersect? Separating-axis test on the two boxes. */
export function footprintsOverlap(a, b) {
  const A = footprint(a), B = footprint(b);
  if (Math.hypot(A.x - B.x, A.z - B.z) > A.r + B.r) return false;
  const axes = [A.h, B.h].flatMap(h => [[Math.sin(h), Math.cos(h)], [Math.cos(h), -Math.sin(h)]]);
  const span = (o, [ax, az]) => {
    const f = Math.abs(Math.sin(o.h) * ax + Math.cos(o.h) * az) * o.hl + Math.abs(Math.cos(o.h) * ax - Math.sin(o.h) * az) * o.hw;
    const c = o.x * ax + o.z * az; return [c - f, c + f];
  };
  return axes.every(ax => { const [a0, a1] = span(A, ax), [b0, b1] = span(B, ax); return a0 < b1 && b0 < a1; });
}
/** Thin the baked parking to about 60% (the buses and the featured show vehicles all stay) and audit the rest:
 *  exact duplicates are dropped, anything whose footprint (mirrors included) intersects one already placed is
 *  nudged sideways / fore-aft by a deterministic small offset until it clears, and only dropped if no nudge
 *  works — so no two parked hulls ever intersect, buses included. Deterministic, so a vehicle keeps its id
 *  (`p<i>`) and spot between visits. */
export function tidyParking(list, blocked = () => false) {
  const keep = [], hash = i => { let h = Math.imul(i + 1, 2654435761) >>> 0; h ^= h >>> 15; return (Math.imul(h, 2246822519) >>> 0) / 4294967296; };
  const order = list.map((v, i) => ({ ...v, i })).filter(v => MODELS[v.m]);
  order.sort((a, b) => (b.c != null || b.m === 'bus') - (a.c != null || a.m === 'bus') || a.i - b.i);
  const seen = new Set();
  for (const v of order) {
    const fixed = v.c != null || v.m === 'bus';
    if (!fixed && hash(v.i) > 0.6) continue;
    const dup = `${v.m}|${Math.round(v.x * 20)}|${Math.round(v.z * 20)}|${Math.round((v.h ?? 0) * 20)}`;
    if (seen.has(dup)) continue;
    seen.add(dup);
    // Nudge candidates: sideways first (parking rows), then fore-aft, sign order from the hash so it is stable.
    const s = Math.sin(v.h ?? 0), c = Math.cos(v.h ?? 0), side = hash(v.i * 7 + 1) < 0.5 ? 1 : -1;
    const tries = [[0, 0]];
    for (const d of [0.35, 0.7, 1.05, 1.4, 1.75]) tries.push([side * d, 0], [-side * d, 0]);
    for (const d of [0.5, 1.0]) tries.push([0, side * d], [0, -side * d], [side * 0.7, side * d], [-side * 0.7, -side * d]);
    let placed = null;
    for (const [lat, lon] of tries) {
      const cand = { ...v, x: v.x + lat * c + lon * s, z: v.z - lat * s + lon * c };
      if (!blocked(cand) && !keep.some(k => footprintsOverlap(k, cand))) { placed = cand; break; }
    }
    if (placed) keep.push(placed);
  }
  return keep.sort((a, b) => a.i - b.i);
}
const _steerAxis = new THREE.Vector3();
const LOD_NEAR = 55, HIDE = new THREE.Matrix4().makeScale(0, 0, 0);
const LOW = {};
/** The procedural build of a model in one geometry: the far stand-in for its Blender version. */
export function lowGeometry(key) { return (LOW[key] ??= merge(MODELS[key].build(), () => true)); }

// Standard material so the procedural-sky PMREM lights the paint; detailMaterial's paint mask splits
// glossy paint/glass from matte tyres and satin chrome by vertex colour, so one material serves a whole vehicle.
const paintMat = () => detailMaterial(
  new THREE.MeshStandardMaterial({ vertexColors: true, envMapIntensity: 0.7 }),
  { key: 'veh-paint', mode: 'paint', grain: 0.06, scale: 0.9, bump: 0.25, env: 0.12 });
// Live vehicles clone this and tint it. The clone must NOT inherit detailMaterial (clone() drops
// onBeforeCompile but copies userData), so the base stays plain and each clone gets the detail applied.
const vmatTint = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xffffff, envMapIntensity: 0.7 });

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
/** OBB of a model's main hull box for vehicle-vs-vehicle crashes, cached on the model. */
function bodyDims(m) {
  if (!m._bd) {
    const [cx, cz, w, d] = m.hull[0];
    m._bd = { cx, cz, hw: w / 2, hl: d / 2, top: m.hull.reduce((t, b) => Math.max(t, b[5]), 0), rad: Math.hypot(w, d) / 2 };
  }
  return m._bd;
}
// Ambient traffic's auto-rickshaw has no MODELS entry; its box/mass for crashes.
const AUTO_BODY = { cx: 0, cz: 0, hw: 0.66, hl: 1.33, top: 1.8, rad: 1.49, mass: 450 };

/** Push a point (the on-foot player, radius r) out of a vehicle's OBB in plan view.
 *  Height-gated like the crash solver; deep-inside points are left alone (the
 *  spatial world owns those) so this can never eject anyone through a wall.
 *  Shared by ambient/student traffic and live vehicles: a shoved car coasting
 *  through where the player stands was solid to nobody on foot. */
export function pushOutOfBox(pos, r, x, z, y, heading, hw, hl, top) {
  if (pos.y > y + top - 0.25 || y > pos.y + 1.7) return false;
  const dx = pos.x - x, dz = pos.z - z;
  if (dx * dx + dz * dz > (hl + r + 0.5) ** 2) return false;
  const c = Math.cos(heading), s = Math.sin(heading);
  const px = dx * c - dz * s, pz = dx * s + dz * c;
  const qx = Math.max(-hw, Math.min(hw, px)), qz = Math.max(-hl, Math.min(hl, pz));
  const ex = px - qx, ez = pz - qz, d2 = ex * ex + ez * ez;
  let lnx, lnz, pen;
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    if (d >= r) return false;
    pen = r - d; lnx = ex / d; lnz = ez / d;
  } else {
    const fx = hw - Math.abs(px), fz = hl - Math.abs(pz);
    if (Math.min(fx, fz) > 0.5) return false;
    if (fx < fz) { pen = r + fx; lnx = Math.sign(px) || 1; lnz = 0; }
    else { pen = r + fz; lnx = 0; lnz = Math.sign(pz) || 1; }
  }
  pos.x += (lnx * c + lnz * s) * pen;
  pos.z += (-lnx * s + lnz * c) * pen;
  return true;
}

let _blobMat = null;
/** Shared contact-shadow material; a plain dark disc where there is no canvas (headless tests). */
function blobMaterial() {
  if (_blobMat) return _blobMat;
  try { _blobMat = contactShadowMaterial(0.28); }
  catch { _blobMat = new THREE.MeshBasicMaterial({ color: 0x0c0906, transparent: true, opacity: 0.28, depthWrite: false }); }
  return _blobMat;
}
const _blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
// Geometries/materials a live vehicle owns outright (clones, door, livery
// planes) vs shared caches (model geometry, lamp boxes, blob, livery paint).
// dispose() frees only the owned ones when a spawned vehicle is despawned.
const own = o => { o.userData.own = true; return o; };
const _boxGeoCache = new Map();
function lampGeo(w, h, d) {
  const k = `${w}|${h}|${d}`;
  if (!_boxGeoCache.has(k)) _boxGeoCache.set(k, new THREE.BoxGeometry(w, h, d));
  return _boxGeoCache.get(k);
}
/** A paint-coloured box geometry (white vertex colours, so the vehicle material tints it) for the door panel. */
function paintBox(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  const n = g.attributes.position.count, col = new Float32Array(n * 3).fill(1);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// Per-panel damage: eight perimeter panels plus the underside (hard landings). A dent is a spot on one
// panel {panel, x, z, amt} in vehicle space (+z forward, +x the vehicle's left); hits near an existing
// spot deepen it, hits elsewhere start a new one. Panel totals and the steering pull derive from the
// spots, so the bent side is always the side that was actually hit.
const PANELS = ['front', 'rear', 'left', 'right', 'frontLeft', 'frontRight', 'rearLeft', 'rearRight', 'under'];
const PANEL_IN = { // inward direction (x, z) a dent on each panel is pushed
  front: [0, -1], rear: [0, 1], left: [-1, 0], right: [1, 0],
  frontLeft: [-0.707, -0.707], frontRight: [0.707, -0.707], rearLeft: [-0.707, 0.707], rearRight: [0.707, 0.707],
  under: [0, 0],
};
const PANEL_PULL = { left: -1, right: 1, frontLeft: -0.7, frontRight: 0.7, rearLeft: -0.7, rearRight: 0.7, front: 0, rear: 0, under: 0 };
/** Deterministic 0..1 hash for crumple jitter / scuff variation (same dent, same folds, every rebuild). */
const dhash = (a, b, c) => { const h = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453; return h - Math.floor(h); };
let _dentMat = null;
/** Shared crumple-patch material: vertex-colour scuff with alpha fading at the patch edge. */
function dentMaterial() {
  return _dentMat ??= new THREE.MeshStandardMaterial({
    vertexColors: true, transparent: true, depthWrite: false, roughness: 1, metalness: 0.05, envMapIntensity: 0.12,
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
}

/** A drivable vehicle with its own mesh and rigid-body state. */
export class Vehicle {
  constructor(key, color, x, z, heading, y) {
    this.key = key; this.m = MODELS[key]; this.color = new THREE.Color(color);
    this.x = x; this.z = z; this.y = y; this.heading = heading;
    this.vx = 0; this.vz = 0; this.w = 0; this.vy = 0; // world velocity, yaw rate dψ/dt, vertical speed
    this.steer = 0; this.lean = 0; this.pitch = 0; this.roll = 0; this.spin = 0; // wheel rotation angle; handling's wheelspin flag is v.wheelspin
    this.grounded = true; this.impact = 0; this.crashHit = 0; // crashHit: hardest closing speed (m/s) this drive() frame, mass-blind
    this.comp = 0; this.compV = 0; this._gt = y; this.crash = false; this.down = false; this.downT = 0; this.slideT = 0; this.recover = false;
    this.fly = false; this.noclip = false;
    this.wh = 0; this.whV = 0; this.leanV = 0; this.wt = 0; this.gear = 1; this.rpm = 0; this.shiftT = 0; // see physics/handling.js
    this.ax = 0; this.ar = 0; // longitudinal / lateral acceleration (for body pitch and roll)
    // GTA layer: damage, lights, indicators, door, stunts. Coordinator drains `events`; see drive().
    // damage is the global 0..1 (engine/smoke/pull thresholds); dents/panels are the per-panel truth.
    this.damage = 0; this.damagePull = 0; this.lastImpact = { speed: 0, t: -99, panel: null };
    this.dents = []; this.panels = Object.fromEntries(PANELS.map(p => [p, 0]));
    this.indicator = 0; this.hazard = false; this.indBlink = false;
    this.lightsOn = false; this.lightsAuto = true; this.night = 0;
    this.doorT = 0; this.airTime = 0; this.lastAirTime = 0;
    this.driftAngle = 0; this.drifting = false; this.driftT = 0; this.slide = 0; this.screech = 0;
    this.events = []; this._clock = 0; this._inp = { thr: 0, brk: 0, rear: 0, steer: 0 };
    // Fuel: tank litres by class; parked vehicles sit at a deterministic 35-85% so the gauge
    // matters without stranding anyone. Bicycles have no tank. Refuel at the petrol pumps.
    this.tank = key === 'cycle' ? 0 : this.m.bus ? 120 : this.m.kind === 'car' ? 42 : this.m.scooter ? 6 : 12;
    const fh = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
    this.fuel = this.tank ? 0.35 + fh * 0.5 : 1;
    this._driftT = 0; this._driftMax = 0; this._wheelieT = 0; this._stoppieT = 0; this._nearT = 0; this._nearCool = 0;
    const m = this.m;
    this.mass = m.mass; this.inertia = (m.mass * (m.len * m.len + m.width * m.width)) / 12;
    this.circles = hullCircles(m);
    const g = modelGeometry(key);
    const mat = own(detailMaterial(vmatTint.clone(), { key: 'veh-paint', mode: 'paint', grain: 0.06, scale: 0.9, bump: 0.25, env: 0.12 }));
    mat.color = this.color.clone();
    this._mat = mat;
    this.root = new THREE.Group(); this.root.name = `vehicle:${key}`;
    this.tilt = new THREE.Group(); this.root.add(this.tilt);
    const mk = geo => { const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true; mesh.receiveShadow = true; return mesh; };
    this.body = mk(g.body); this.tilt.add(this.body);
    const wb = m.wb, r = m.r;
    this.front = new THREE.Group(); this.front.position.set(0, r, wb / 2); this.tilt.add(this.front);
    const steerMesh = mk(own(g.steer.clone().translate(0, -r, -wb / 2))); this.front.add(steerMesh);
    this.wf = mk(own(g.wheelF.clone().translate(0, -r, -wb / 2))); this.front.add(this.wf);
    this.rear = new THREE.Group(); this.rear.position.set(0, r, -wb / 2); this.tilt.add(this.rear);
    this.wr = mk(own(g.wheelR.clone().translate(0, -r, wb / 2))); this.rear.add(this.wr);
    if (m.kind === 'car') {
      this.front.remove(steerMesh); this.front.remove(this.wf); this.body.add(mk(g.steer));
      // Each front wheel steers about its own kingpin (the merged pair used to orbit the axle centre).
      this.wheelX = g.wheelX || (m.track ?? 1.5) / 2;
      const mkWheel = (geo, sx) => {
        const pivot = new THREE.Group(); pivot.position.set(sx * this.wheelX, 0, 0);
        const mesh = mk(own(geo.clone().translate(-sx * this.wheelX, -r, -wb / 2)));
        pivot.add(mesh); this.front.add(pivot);
        return { pivot, mesh };
      };
      this.wheelL = mkWheel(g.wheelFL, 1); this.wheelR = mkWheel(g.wheelFR, -1);
      this.wf = this.wheelL.mesh;
    }
    this.#buildLights();
    this.#buildDoor();
    if (m.bus) this.tilt.add(busLiveryPlanes());
    // Contact blob shadow, shown whenever the vehicle is parked / unridden (the instanced parked blob is
    // hidden on take() and never comes back, so a re-parked live vehicle used to lose its grounding).
    this.blob = new THREE.Mesh(_blobGeo, blobMaterial());
    this.blob.scale.set(m.width * 1.3 + 0.25, 1, m.len * 1.08 + 0.3);
    this.blob.position.y = 0.03; this.blob.renderOrder = 1; this.blob.frustumCulled = false;
    this.root.add(this.blob);
    this.sync();
  }
  get two() { return this.m.kind !== 'car'; }
  /** Forward speed (m/s, negative when reversing). */
  get v() { return this.vx * Math.sin(this.heading) + this.vz * Math.cos(this.heading); }

  /** Emissive lamp overlays (live vehicles only; parked instances keep their baked lenses). One basic
   *  material per lamp function, recoloured by intensity in sync() — no lights, no shader changes. */
  #buildLights() {
    const m = this.m, car = m.kind === 'car';
    const basic = hex => own(new THREE.MeshBasicMaterial({ color: hex }));
    this._lamp = {
      head: basic(0x8a8574), tail: basic(0x4a0f0c), rev: basic(0x555550),
      indL: basic(0x5c3405), indR: basic(0x5c3405),
    };
    this._lampMeshes = []; // remembered so front/rear dents can shove the lamp overlays in with the panel
    const add = (mat, w, h, d, x, y, z) => {
      const mesh = new THREE.Mesh(lampGeo(w, h, d), mat); mesh.position.set(x, y, z); this.tilt.add(mesh);
      this._lampMeshes.push({ mesh, x, y, z });
      return mesh;
    };
    const fz = car ? m.len / 2 + 0.02 : m.wb / 2 + 0.14;
    const rz = car ? -m.len / 2 - 0.02 : -m.wb / 2 - 0.14;
    const fy = m.bus ? 1.12 : car ? (m.hcg ?? 0.55) + 0.16 : 0.9;
    const ry = m.bus ? 1.44 : car ? (m.hcg ?? 0.55) + 0.16 : 0.86;
    const lx = m.bus ? 0.93 : car ? m.width * 0.34 : 0;
    if (this.key !== 'f1') {
      if (car) for (const s of [-1, 1]) add(this._lamp.head, 0.3, 0.12, 0.03, s * lx, fy, fz);
      else add(this._lamp.head, 0.14, 0.11, 0.03, 0, fy, fz);
    }
    if (car) for (const s of [-1, 1]) add(this._lamp.tail, 0.28, 0.12, 0.03, s * lx, ry, rz);
    else add(this._lamp.tail, 0.15, 0.07, 0.03, 0, ry, rz);
    if (car) add(this._lamp.rev, 0.16, 0.09, 0.03, m.bus ? 1.08 : lx, m.bus ? 1.0 : ry - 0.16, rz);
    const ix = car ? m.width / 2 - 0.09 : 0.2;
    for (const s of [-1, 1]) {
      const mat = s > 0 ? this._lamp.indL : this._lamp.indR; // +x is the vehicle's left
      add(mat, 0.1, 0.1, 0.03, s * ix, fy, fz);
      add(mat, 0.1, 0.1, 0.03, s * ix, ry, rz);
    }
    // Fake headlight cone: additive, night only (v.night set by the coordinator), the real spotlight is main's.
    const coneLen = car ? 10 : 7;
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(car ? 2.1 : 1.2, coneLen, 14, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffe9bb, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    cone.rotation.x = -Math.PI / 2 - 0.045; // apex at the lamp, opening forward and slightly down
    cone.position.set(0, fy, fz + coneLen / 2);
    cone.renderOrder = 3; cone.frustumCulled = false; cone.visible = false;
    this.cone = cone; this.tilt.add(cone);
  }
  /** Driver door panel on its front hinge, swung by v.doorT (0 shut, 1 open) during enter / exit. Cars and
   *  the bus only; the stock car door is welded and two-wheelers have none. Hidden while shut. */
  #buildDoor() {
    const m = this.m;
    this.door = null;
    if (m.kind !== 'car' || this.key === 'f1' || this.key === 'nascar') return;
    const bus = !!m.bus;
    const len = bus ? 0.92 : 0.98, hgt = bus ? 1.9 : 0.62, y = bus ? 1.58 : (m.hcg ?? 0.55) + 0.12;
    const pivot = new THREE.Group();
    pivot.position.set(-(m.width / 2 + 0.015), y, bus ? 5.01 : (m.seat?.[2] ?? 0) + len / 2);
    const panel = new THREE.Mesh(own(paintBox(0.035, hgt, len)), this._mat);
    panel.position.set(0, 0, -len / 2); panel.castShadow = true;
    pivot.add(panel);
    if (!bus) { // glazed upper half, so the open door reads as a door and not a slab
      const glass = new THREE.Mesh(lampGeo(0.02, 0.34, len * 0.88), own(new THREE.MeshBasicMaterial({ color: 0x2a3440 })));
      glass.position.set(0, hgt / 2 + 0.17, -len / 2); pivot.add(glass);
    }
    pivot.visible = false;
    this.door = pivot; this.tilt.add(pivot);
  }
  /** Indicator stalk: -1 left, 0 off, +1 right. Auto-cancels after the turn (see handling.indicatorStep). */
  setIndicator(dir) { return setIndicator(this, this.indicator === dir ? 0 : dir); }
  toggleHazard() { this.hazard = !this.hazard; return this.hazard; }
  /** Manual headlight switch (turns the night auto mode off until lightsAuto is re-enabled). */
  setLights(on) { this.lightsOn = !!on; this.lightsAuto = false; this.sync(); return this.lightsOn; }
  toggleLights() { return this.setLights(!this.lightsOn); }
  /** Hull footprint centre/extents in vehicle space: [cx, cz, halfWidth, halfLength]. */
  #hullBox() { const [cx, cz, w, d] = this.m.hull[0]; return [cx, cz, w / 2, d / 2]; }
  /** Which panel a contact point (vehicle space) struck: corner panels near the corners, else the
   *  dominant face. +x is the vehicle's left, +z forward. */
  panelAt(x, z) {
    const [cx, cz, hw, hl] = this.#hullBox();
    const rx = Math.abs(x - cx) / hw, rz = Math.abs(z - cz) / hl;
    if (rx > 0.72 && rz > 0.72) return (z >= cz ? 'front' : 'rear') + (x >= cx ? 'Left' : 'Right');
    return rz >= rx ? (z >= cz ? 'front' : 'rear') : (x >= cx ? 'left' : 'right');
  }
  /** Record an impact at `speed` m/s: lastImpact for gameplay, damage past a threshold (tougher when
   *  heavy). `hit` says where it struck, in vehicle space: {x, z} contact point (the collision solver
   *  passes the real one), or {panel} for a hard landing ('under'). Without a hit the struck panel is
   *  inferred from the velocity direction (driving into something nose-first dents the front). */
  applyImpact(speed, hit = null) {
    if (!(speed > 0)) return this.damage;
    this.lastImpact.speed = Math.max(speed, this._clock - this.lastImpact.t < 0.3 ? this.lastImpact.speed : 0);
    this.lastImpact.t = this._clock;
    if (this.noclip || this._clock - (this._dmgT ?? -99) < 0.25) return this.damage;
    const thr = this.two ? 1.8 : 2.5;
    if (speed <= thr) return this.damage;
    this._dmgT = this._clock;
    const tough = this.two ? 1.15 : THREE.MathUtils.clamp(1200 / this.mass, 0.22, 1.5);
    const delta = Math.min(0.45, ((speed - thr) / 16) ** 1.25) * tough;
    this.damage = Math.min(1, this.damage + delta);
    // Resolve the struck panel and contact point.
    const [cx, cz, hw, hl] = this.#hullBox();
    let panel, x, z;
    if (hit && PANELS.includes(hit.panel)) {
      panel = hit.panel;
      x = Number.isFinite(hit.x) ? hit.x : cx + (panel.includes('Left') || panel === 'left' ? hw : panel.includes('Right') || panel === 'right' ? -hw : 0);
      z = Number.isFinite(hit.z) ? hit.z : cz + (panel.startsWith('front') ? hl : panel.startsWith('rear') ? -hl : 0);
    } else if (hit && Number.isFinite(hit.x) && Number.isFinite(hit.z)) {
      x = THREE.MathUtils.clamp(hit.x, cx - hw, cx + hw);
      z = THREE.MathUtils.clamp(hit.z, cz - hl, cz + hl);
      panel = this.panelAt(x, z);
    } else {
      const s = Math.sin(this.heading), c = Math.cos(this.heading);
      const u = this.vx * s + this.vz * c, lat = this.vx * c - this.vz * s; // forward / toward-the-left speed
      if (Math.abs(u) >= Math.abs(lat)) { panel = u < 0 ? 'rear' : 'front'; x = cx + THREE.MathUtils.clamp(-lat * 0.06, -hw * 0.6, hw * 0.6); z = cz + (u < 0 ? -hl : hl); }
      else { panel = lat > 0 ? 'left' : 'right'; x = cx + (lat > 0 ? hw : -hw); z = cz + THREE.MathUtils.clamp(-u * 0.06, -hl * 0.6, hl * 0.6); }
    }
    this.lastImpact.panel = panel;
    // A nearby dent on the same panel deepens (and drifts a little toward the new hit); a hit
    // elsewhere starts its own dent. Capped, so the visual rebuild stays trivial.
    const amt = Math.min(1, ((speed - thr) / 14) ** 1.1 * (this.two ? 1.1 : THREE.MathUtils.clamp(1600 / this.mass, 0.35, 1.2))), merge = this.m.bus ? 1.3 : this.two ? 0.45 : 0.75;
    let dent = null, bd = merge;
    for (const d of this.dents) {
      if (d.panel !== panel) continue;
      const dist = panel === 'under' ? 0 : Math.hypot(d.x - x, d.z - z);
      if (dist < bd) { bd = dist; dent = d; }
    }
    if (dent) {
      const w = amt / (dent.amt + amt) * 0.5;
      dent.x += (x - dent.x) * w; dent.z += (z - dent.z) * w;
      dent.amt = Math.min(1, dent.amt + amt);
    } else {
      if (this.dents.length >= 14) this.dents.splice(this.dents.indexOf(this.dents.reduce((a, d) => d.amt < a.amt ? d : a)), 1);
      this.dents.push({ panel, x, z, amt });
    }
    this.#recomputePanels();
    this.#damageVisual();
    return this.damage;
  }
  /** Panel totals and steering pull from the dent spots. Pull sign matches steer (+ = right): a bent
   *  right side pulls right, a bent left side pulls left, a centred front/rear hit pulls neither way
   *  (an off-centre one pulls toward its side). No clock, no coin flip. */
  #recomputePanels() {
    for (const p of PANELS) this.panels[p] = 0;
    const [, , hw] = this.#hullBox();
    let pull = 0;
    for (const d of this.dents) {
      this.panels[d.panel] = 1 - (1 - this.panels[d.panel]) * (1 - d.amt);
      const bias = (d.panel === 'front' || d.panel === 'rear')
        ? THREE.MathUtils.clamp(-d.x / hw, -1, 1) * 0.6 : PANEL_PULL[d.panel];
      pull += d.amt * bias;
    }
    this.damagePull = THREE.MathUtils.clamp(pull * 1.3, -1, 1);
  }
  /** Compact dent list for saves: [[panel, x, z, amt], ...], or null when undamaged. */
  dentState() {
    return this.dents.length ? this.dents.map(d => [d.panel, +d.x.toFixed(2), +d.z.toFixed(2), +d.amt.toFixed(3)]) : null;
  }
  /** Restore saved damage. `dents` is dentState()'s list; an old save without it keeps its global
   *  damage (and the mild scorch) with no invented panel history. */
  restoreDamage(damage, dents) {
    this.damage = Number.isFinite(damage) ? THREE.MathUtils.clamp(damage, 0, 1) : 0;
    this.dents = [];
    if (Array.isArray(dents)) for (const d of dents.slice(0, 14)) {
      const [panel, x, z, amt] = Array.isArray(d) ? d : [d?.panel, d?.x, d?.z, d?.amt];
      if (PANELS.includes(panel) && Number.isFinite(x) && Number.isFinite(z) && Number.isFinite(amt) && amt > 0)
        this.dents.push({ panel, x, z, amt: Math.min(1, amt) });
    }
    this.#recomputePanels();
    this.#damageVisual(); this.sync();
    return this;
  }
  /** Panel shop / cheat repair: every panel, the pull and the dented look all reset. */
  repair() {
    this.damage = 0; this.damagePull = 0; this._dmgT = -99;
    this.dents = []; for (const p of PANELS) this.panels[p] = 0;
    this.#damageVisual(); this.sync();
    return this;
  }
  /** Dent centre height: mid lower-body on cars (below the glasshouse), flank on the bus, tank/engine
   *  height on two-wheelers. */
  #dentY() { return this.two ? 0.58 : this.m.bus ? 1.18 : THREE.MathUtils.clamp((this.m.roofY ?? 1.5) * 0.42, 0.42, 0.72); }
  /** Local damage look, rebuilt only on impact/repair/repaint (never per frame): the body geometry is
   *  cloned lazily on the first dent and its vertices near each dent are pushed in along the panel
   *  normal with crumple jitter, scuffed vertex colours and perturbed normals; one merged faceted
   *  crumple/scuff patch per dent (a single extra draw call, only while damaged) keeps the damage
   *  readable on the sparse procedural bodies (bus, superbikes) whose box faces have no vertices to
   *  displace. Undamaged vehicles share the cached geometry and pay nothing. */
  #damageVisual() {
    const d = this.damage;
    this._mat.color.copy(this.color).multiplyScalar(1 - 0.2 * d); // light overall scorch/dust
    this.body.scale.set(1, 1, 1); this.body.rotation.y = 0; // no generic bent-shell transform any more
    if (this._dentMesh) this._dentMesh.visible = this.dents.length > 0;
    // Lamp overlays ride in with a dented front/rear panel instead of floating where the nose was.
    for (const L of this._lampMeshes ?? []) {
      let shift = 0;
      for (const dent of this.dents) {
        if (L.z > 0 ? !dent.panel.startsWith('front') : !dent.panel.startsWith('rear')) continue;
        const dx = (L.x - dent.x) / 0.55;
        shift = Math.max(shift, dent.amt * 0.16 * Math.exp(-dx * dx));
      }
      L.mesh.position.z = L.z - Math.sign(L.z) * shift;
      L.mesh.rotation.z = shift * (L.x >= 0 ? 0.7 : -0.7); // knocked askew
    }
    if (!this.dents.length) {
      if (this._bodyBase) { // repair: put the cloned geometry back exactly as authored
        const g = this.body.geometry;
        g.attributes.position.array.set(this._bodyBase.pos);
        g.attributes.normal.array.set(this._bodyBase.nor);
        if (g.attributes.color) g.attributes.color.array.set(this._bodyBase.col);
        for (const k of ['position', 'normal', 'color']) if (g.attributes[k]) g.attributes[k].needsUpdate = true;
        g.computeBoundingSphere();
      }
      return;
    }
    if (!this._bodyBase) {
      const g = this.body.geometry.clone(); this.body.geometry = g;
      this._bodyBase = {
        pos: Float32Array.from(g.attributes.position.array),
        nor: Float32Array.from(g.attributes.normal.array),
        col: g.attributes.color ? Float32Array.from(g.attributes.color.array) : null,
      };
    }
    const g = this.body.geometry, base = this._bodyBase;
    const pos = g.attributes.position.array, nor = g.attributes.normal.array;
    const col = g.attributes.color?.array;
    pos.set(base.pos); nor.set(base.nor); if (col && base.col) col.set(base.col);
    const cy = this.#dentY();
    const R0 = this.m.bus ? 1.35 : this.two ? 0.42 : 0.7, depth0 = this.m.bus ? 0.2 : this.two ? 0.07 : 0.16;
    const n = g.attributes.position.count;
    for (let i = 0; i < n; i++) {
      const bx = base.pos[i * 3], by = base.pos[i * 3 + 1], bz = base.pos[i * 3 + 2];
      let dx = 0, dy = 0, dz = 0, scuff = 0;
      for (const dent of this.dents) {
        const R = R0 * (0.75 + 0.45 * dent.amt);
        const ex = bx - dent.x, ey = (by - cy) * 0.85, ez = bz - dent.z;
        const q2 = (ex * ex + ey * ey + ez * ez) / (R * R);
        if (q2 >= 1) continue;
        let w = 1 - q2; w = w * w * (3 - 2 * w);
        const [ix, iz] = PANEL_IN[dent.panel], depth = depth0 * dent.amt * w;
        const j = (dhash(Math.round(bx * 2.6), Math.round(by * 2.6), Math.round(bz * 2.6)) - 0.5) * 0.055 * dent.amt * w; // crumple folds, quantized so neighbours fold together
        if (dent.panel === 'under') { if (by < 0.55) { dy += depth * 0.7 + Math.abs(j); scuff = Math.max(scuff, w * dent.amt); } continue; }
        dx += ix * (depth + j) - iz * j * 0.6;
        dz += iz * (depth + j) + ix * j * 0.6;
        dy += (dhash(Math.round(bz * 2.6), Math.round(bx * 2.6), Math.round(by * 2.6)) - 0.5) * 0.04 * dent.amt * w;
        scuff = Math.max(scuff, w * dent.amt);
      }
      if (!scuff) continue;
      pos[i * 3] = bx + dx; pos[i * 3 + 1] = by + dy; pos[i * 3 + 2] = bz + dz;
      if (col) { // scuff toward dark primer, with occasional bright bare-metal scratches
        const scratch = dhash(bx * 23.7, by * 23.7, bz * 23.7) > 0.93 ? 0.12 * scuff : 0;
        for (let k = 0; k < 3; k++) {
          const b = base.col[i * 3 + k], primer = [0.08, 0.07, 0.06][k];
          col[i * 3 + k] = (b + (primer - b) * 0.75 * scuff) * (1 - 0.4 * scuff) + scratch;
        }
      }
      const nx = base.nor[i * 3] + (dhash(Math.round(bx * 2.6), Math.round(bz * 2.6), Math.round(by * 2.6)) - 0.5) * 0.35 * scuff;
      const ny = base.nor[i * 3 + 1] + (dhash(Math.round(by * 2.6), Math.round(bx * 2.6), Math.round(bz * 2.6)) - 0.5) * 0.35 * scuff;
      const nz = base.nor[i * 3 + 2] + (dhash(Math.round(bz * 2.6), Math.round(by * 2.6), Math.round(bx * 2.6)) - 0.5) * 0.35 * scuff;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nor[i * 3] = nx / nl; nor[i * 3 + 1] = ny / nl; nor[i * 3 + 2] = nz / nl;
    }
    for (const k of ['position', 'normal', 'color']) if (g.attributes[k]) g.attributes[k].needsUpdate = true;
    g.computeBoundingSphere();
    this.#dentPatches(cy);
  }
  /** Merged crumple/scuff patches, one per dent, in a single mesh. Each patch is an irregular faceted
   *  disc on the struck panel's plane: folded relief, primer/scratch vertex colours, alpha fading to
   *  nothing at the rim so it sits on the paint instead of looking pasted on. */
  #dentPatches(cy) {
    const [cx, cz, hw, hl] = this.#hullBox();
    const P = [], Cc = [];
    const SEG = 12, RINGS = [0.38, 0.68, 1];
    for (const dent of this.dents) {
      if (dent.panel === 'under') continue; // underside damage reads through the sill scuff above
      const [ix, iz] = PANEL_IN[dent.panel], ox = -ix, oz = -iz; // outward
      // Project the dent centre onto its panel plane, a hair proud of the surface. Two-wheeler hulls
      // are wider/longer than their bodywork (bars, wheels), so their planes pull in onto the tank /
      // fairing / tail instead of floating beside it.
      const planeX = hw * (this.two ? 0.88 : 1), planeZ = hl * (this.two ? 0.8 : 1);
      let px = dent.x, pz = dent.z;
      if (dent.panel.startsWith('front')) pz = cz + planeZ;
      if (dent.panel.startsWith('rear')) pz = cz - planeZ;
      if (dent.panel === 'left' || dent.panel.endsWith('Left')) px = cx + planeX;
      if (dent.panel === 'right' || dent.panel.endsWith('Right')) px = cx - planeX;
      px += ox * 0.014; pz += oz * 0.014;
      const tx = -oz, tz = ox; // horizontal tangent along the panel
      const rx = (this.m.bus ? 0.95 : this.two ? 0.26 : 0.52) * (0.65 + 0.55 * dent.amt);
      const ry = Math.min(rx * 0.58, Math.max(0.12, cy - 0.14));
      const seed = dent.x * 31.7 + dent.z * 17.3 + dent.panel.length * 7.1;
      const streak = dhash(seed, 3.3, 9.9) * Math.PI, sx = Math.cos(streak), sy = Math.sin(streak);
      const vert = (ring, seg) => {
        const a = (seg / SEG) * Math.PI * 2, f = ring === 0 ? 0 : RINGS[ring - 1];
        const irr = ring === 3 ? 0.8 + 0.4 * dhash(seed, seg, 5) : 1;
        const lx = Math.cos(a) * rx * f * irr, ly = Math.sin(a) * ry * f * irr;
        const relief = ring === 0 ? 0.008 * dent.amt
          : ring === 3 ? 0.003
          : 0.004 + dhash(seed, Math.floor(seg / 2) * 3.1, ring * 7.7) * 0.016 * dent.amt; // folded metal
        // Tone varies in broad groups, not per segment (per-segment hash read as a pinwheel).
        const h = dhash(seed, Math.floor(seg / 3), ring * 3.9);
        const along = lx * -sy + ly * sx; // distance across the scratch direction
        const scratch = Math.abs(((along * 5.5) % 1 + 1) % 1 - 0.5) < 0.07 && ring > 0;
        const base = scratch ? [0.17, 0.16, 0.15] : [0.025 + h * 0.055, 0.022 + h * 0.045, 0.02 + h * 0.035];
        const alpha = ring === 0 ? 0.97 : ring === 1 ? 0.95 : ring === 2 ? 0.72 : 0;
        return {
          p: [px + tx * lx + ox * relief, cy + ly, pz + tz * lx + oz * relief],
          c: [...base, alpha * Math.min(1, 0.55 + 0.45 * dent.amt)],
        };
      };
      const centre = vert(0, 0);
      const rings = RINGS.map((_, r) => Array.from({ length: SEG }, (_, s) => vert(r + 1, s)));
      const tri = (a, b, c) => { for (const v of [a, b, c]) { P.push(...v.p); Cc.push(...v.c); } };
      for (let s = 0; s < SEG; s++) {
        const s1 = (s + 1) % SEG;
        tri(centre, rings[0][s], rings[0][s1]);
        for (let r = 0; r < 2; r++) {
          tri(rings[r][s], rings[r + 1][s], rings[r + 1][s1]);
          tri(rings[r][s], rings[r + 1][s1], rings[r][s1]);
        }
      }
    }
    if (!this._dentMesh) {
      this._dentMesh = new THREE.Mesh(new THREE.BufferGeometry(), dentMaterial());
      this._dentMesh.name = 'vehicle:dents';
      this._dentMesh.frustumCulled = false; this._dentMesh.renderOrder = 1;
      this.tilt.add(this._dentMesh);
    }
    const old = this._dentMesh.geometry;
    const g = own(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Cc), 4));
    g.computeVertexNormals(); g.computeBoundingSphere();
    this._dentMesh.geometry = g;
    this._dentMesh.visible = P.length > 0;
    old.dispose();
  }
  /** Repaint (garage.setColor calls this); damage darkening is reapplied on top. */
  setColor(hex) { this.color.set(hex); this.#damageVisual(); return this; }

  /** Free the geometries/materials this vehicle owns (shared caches stay). */
  dispose() {
    this.root.traverse(o => {
      if (!o.isMesh) return;
      if (o.geometry?.userData.own) o.geometry.dispose();
      const m = o.material;
      if (m?.userData.own) m.dispose();
    });
  }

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
    // Steer + is right; local +x is the vehicle's left, so the visual yaw is negative. Cars get Ackermann:
    // the inner front wheel turns a little more than the outer.
    if (this.wheelL) {
      const ack = ((this.m.track ?? 1.5) / 2 / this.m.wb) * Math.tan(Math.min(0.7, Math.abs(this.steer)));
      this.wheelL.pivot.rotation.y = -this.steer * (this.steer < 0 ? 1 + ack : 1 - ack);
      this.wheelR.pivot.rotation.y = -this.steer * (this.steer > 0 ? 1 + ack : 1 - ack);
      this.wheelL.mesh.rotation.x = this.spin; this.wheelR.mesh.rotation.x = this.spin;
      this.front.rotation.y = 0;
    } else {
      // Steering about the raked axis (run 294): the front assembly turns around an axis tilted
      // back by the rake angle through the axle, so at lock the wheel flops and the front drops
      // a little, instead of yawing about a vertical pole through the contact patch.
      const rake = (this.m.rake ?? 25) * Math.PI / 180;
      _steerAxis.set(0, Math.cos(rake), -Math.sin(rake));
      this.front.quaternion.setFromAxisAngle(_steerAxis, -this.steer);
      this.wf.rotation.x = this.spin;
    }
    this.wr.rotation.x = this.spin;
    if (this.blob) this.blob.visible = !this.ridden;
    if (this.door) {
      const t = THREE.MathUtils.clamp(this.doorT ?? 0, 0, 1);
      this.door.visible = t > 0.01;
      this.door.rotation.y = t * 1.05; // driver side is -x; the panel swings out toward -x
    }
    this.#syncLights();
  }
  #syncLights() {
    const L = this._lamp; if (!L) return;
    const inp = this._inp ?? {};
    const braking = (inp.brk ?? 0) > 0.05 || (inp.rear ?? 0) > 0.05;
    const on = !!this.lightsOn;
    L.head.color.setHex(on ? 0xfff3cf : 0x8a8574);
    L.tail.color.setHex(braking ? 0xff2a1e : on ? 0xb01a12 : 0x4a0f0c);
    L.rev.color.setHex(this.gear < 0 ? 0xf4f6ff : 0x555550);
    const blink = !!this.indBlink;
    L.indL.color.setHex(blink && (this.hazard || this.indicator < 0) ? 0xffa018 : 0x5c3405);
    L.indR.color.setHex(blink && (this.hazard || this.indicator > 0) ? 0xffa018 : 0x5c3405);
    if (this.cone) {
      const night = THREE.MathUtils.clamp(this.night ?? 0, 0, 1);
      this.cone.visible = on && night > 0.2;
      this.cone.material.opacity = 0.11 * night;
    }
  }
}

const vmatParked = paintMat();

/** Cheap capped particle pool (one THREE.Points draw): tyre smoke and engine smoke share the mechanism.
 *  Preallocated ring buffer, no per-frame allocation, quality-agnostic cap. */
class Puffs {
  constructor(scene, cap, size, opacity) {
    this.cap = cap; this.cursor = 0;
    this.pos = new Float32Array(cap * 3).fill(-999);
    this.vel = new Float32Array(cap * 3);
    this.life = new Float32Array(cap);
    this.maxLife = new Float32Array(cap).fill(1);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xb8b4ac, size, transparent: true, opacity, depthWrite: false, sizeAttenuation: true,
    }));
    this.points.frustumCulled = false; this.points.renderOrder = 2; this.points.name = 'vehicle:puffs';
    scene?.add(this.points);
  }
  emit(x, y, z, vx, vy, vz, life) {
    const i = this.cursor; this.cursor = (this.cursor + 1) % this.cap;
    this.pos.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3);
    this.life[i] = this.maxLife[i] = life;
  }
  update(dt) {
    if (!(dt > 0)) return;
    let any = false;
    for (let i = 0; i < this.cap; i++) {
      if (this.life[i] <= 0) continue;
      any = true;
      this.life[i] -= dt;
      const o = i * 3;
      if (this.life[i] <= 0) { this.pos[o + 1] = -999; continue; }
      this.vel[o + 1] += dt * 0.55; // hot smoke rises; tyre smoke mostly drifts
      const drag = Math.max(0, 1 - dt * 1.4);
      this.vel[o] *= drag; this.vel[o + 2] *= drag;
      this.pos[o] += this.vel[o] * dt; this.pos[o + 1] += this.vel[o + 1] * dt; this.pos[o + 2] += this.vel[o + 2] * dt;
    }
    if (any) this.points.geometry.attributes.position.needsUpdate = true;
  }
}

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

// College-bus livery lettering: blue PES UNIVERSITY over Kannada on a transparent canvas, shared by
// the parked instanced planes and live buses. Real PES buses carry exactly this on the flank.
let _busLivery = null;
function busLivery() {
  if (_busLivery) return _busLivery;
  if (typeof document === 'undefined') return (_busLivery = new THREE.MeshLambertMaterial({ color: '#1d3f7d' }));
  const cv = document.createElement('canvas'); cv.width = 1400; cv.height = 180;
  const x = cv.getContext('2d');
  x.clearRect(0, 0, 1400, 180);
  x.fillStyle = '#1d3f7d'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = "800 84px 'JetBrains Mono', monospace";
  x.fillText('PES UNIVERSITY', 700, 58);
  x.fillStyle = '#a93226';
  x.font = "600 54px 'Noto Sans Kannada', 'Nirmala UI', sans-serif";
  x.fillText('ಪಿಇಎಸ್ ವಿಶ್ವವಿದ್ಯಾಲಯ', 700, 138);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  _busLivery = new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.08 });
  return _busLivery;
}
function busLiveryPlanes() {
  const g = new THREE.Group();
  for (const sgn of [-1, 1]) {
    const p = new THREE.Mesh(own(new THREE.PlaneGeometry(7.4, 0.95)), busLivery());
    p.position.set(sgn * 1.275, 1.32, -0.2);
    p.rotation.y = sgn > 0 ? Math.PI / 2 : -Math.PI / 2;
    g.add(p);
  }
  return g;
}

export class Garage {
  constructor(scene, world, spatial) {
    this.scene = scene; this.spatial = spatial; this.live = []; this.inst = {}; this.parked = []; this.crowd = null;
    this.traffic = null; this.studentTraffic = null; // wired by main; crash bodies (see #collideVehicles)
    this._spawnN = 0;
    this.tyreSmoke = new Puffs(scene, 160, 0.55, 0.3);
    this.engineSmoke = new Puffs(scene, 140, 1.05, 0.26);
    const byModel = {};
    // Parked vehicles stand in bays, not in the carriageway: anything baked onto a road
    // (outside a mapped parking area) is nudged to the verge before tidying.
    const inParking = insideAny((world.areas ?? []).filter(a => a.kind === 'parking'));
    // Baked rows that sat in the carriageway or on grass, re-parked properly:
    // college buses into the painted bays between pool and north drive (angled
    // with the drive), the featured show bikes in a kerb row facing the drive
    // (the white scooter sat mid-carriageway, the rest on the Pixel lawn), the
    // east parking-lane cars following the shed angle instead of a constant x
    // that drifted onto grass, and the orange hatch onto the west parking lane.
    let busBay = 0, showRow = 0;
    const SHOW = new Set(['duke', 'guerrilla', 'cycle', 'scooter', 'hunter', 'mt15', 'rs457', 'panigale', 's1000rr']);
    const reparked = (world.vehicles ?? []).map(v => {
      if (v.m === 'bus' && v.z === -57 && v.x >= -12 && v.x <= 27)
        return { ...v, x: -14 + busBay++ * 13, z: -55.8, h: 1.41 };
      if (v.c && SHOW.has(v.m) && v.x > 40 && v.x < 62 && v.z < -50 && v.z > -80) {
        const x = 43.5 + showRow++ * 1.7;
        return { ...v, x, z: -63.5 + 0.16 * (x - 15.6) - 3.7, h: 2.98 };
      }
      if (v.x === 107 && v.z >= -60 && v.z <= 65 && MODELS[v.m]?.kind === 'car')
        return { ...v, x: 110.1 - 0.151 * (v.z + 49.16) + 2.6, h: v.h > 0 ? 1.42 : -1.72 };
      if (v.c && v.m === 'hatch' && v.x === 64 && v.z === 10)
        return { ...v, x: 73.6, z: 10, h: -0.11 };
      return v;
    });
    const placedVehicles = reparked.map(v => {
      const M = MODELS[v.m];
      if (!M || inParking(v.x, v.z)) return v;
      const [x, z] = pushOffRoad(world, v.x, v.z, v.h ?? 0, (M.width ?? 1.8) / 2, (M.len ?? 4) / 2, 0.12);
      return { ...v, x, z };
    });
    // Spots the overlap test cannot see: a tree trunk through the hull, the
    // centre inside a building/water/court, or a tidy nudge back onto the
    // carriageway (pushOffRoad ran before tidying).
    const inObstacle = insideAny([...(world.buildings ?? []),
      ...(world.areas ?? []).filter(a => ['water', 'pool', 'court', 'bball', 'tennis', 'clay'].includes(a.kind))]);
    const treeGrid = new Map();
    for (const t of world.trees ?? []) {
      const k = `${Math.floor(t[0] / 10)},${Math.floor(t[1] / 10)}`;
      if (!treeGrid.has(k)) treeGrid.set(k, []); treeGrid.get(k).push(t);
    }
    const blockedSpot = v => {
      const M = MODELS[v.m]; if (!M) return true;
      if (inObstacle(v.x, v.z)) return true;
      const s = Math.sin(v.h ?? 0), c = Math.cos(v.h ?? 0);
      for (let gx = -1; gx <= 1; gx++) for (let gz = -1; gz <= 1; gz++)
        for (const t of treeGrid.get(`${Math.floor(v.x / 10) + gx},${Math.floor(v.z / 10) + gz}`) ?? []) {
          const dx = t[0] - v.x, dz = t[1] - v.z;
          if (Math.abs(dx * c - dz * s) < M.width / 2 + 0.3 && Math.abs(dx * s + dz * c) < M.len / 2 + 0.3) return true;
        }
      if (!inParking(v.x, v.z)) {
        const pts = footprintPoints({ x: v.x, z: v.z, rot: v.h ?? 0, hw: M.width / 2, hd: M.len / 2 });
        if (Math.min(...pts.map(p => roadClearance(world, p[0], p[1]).clearance)) < -0.3) return true;
      }
      return false;
    };
    tidyParking(placedVehicles, blockedSpot).forEach(v => { (byModel[v.m] ??= []).push(v); });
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
        const rec = { key, x: v.x, z: v.z, y, h: v.h, color: col, im, lo, k, id: `p${v.i}`, m: m4.clone(), near: true, blobK: this.parked.length };
        rec.solids = this.#solidify(rec.id, M, v.x, y, v.z, v.h);
        this.parked.push(rec);
      });
      im.computeBoundingSphere();
      this.inst[key] = im; scene.add(im);
      if (lo) { lo.computeBoundingSphere(); scene.add(lo); lo.count = 0; }
    }
    // One instanced blob shadow under every parked vehicle: grounds them on Low (no shadow map) and
    // tightens the contact patch on Medium/High. Index-stable (unlike the LOD-packed meshes), hidden on take().
    if (this.parked.length) {
      const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
      this.blobs = new THREE.InstancedMesh(blobGeo, contactShadowMaterial(0.28), this.parked.length);
      this.blobs.name = 'parked:blob-shadows'; this.blobs.renderOrder = 1; this.blobs.frustumCulled = false;
      const sc = new THREE.Vector3();
      for (const r of this.parked) {
        const M = MODELS[r.key];
        e.set(0, r.h, 0); q.setFromEuler(e);
        m4.compose(p.set(r.x, r.y + 0.03, r.z), q, sc.set(M.width * 1.3 + 0.25, 1, M.len * 1.08 + 0.3));
        this.blobs.setMatrixAt(r.blobK, m4);
      }
      scene.add(this.blobs);
    }
    // Bus livery planes, instanced with the parked buses and hidden when one is taken.
    const busRecs = this.parked.filter(r => r.key === 'bus');
    if (busRecs.length) {
      this.busLetters = new THREE.InstancedMesh(new THREE.PlaneGeometry(7.4, 0.95), busLivery(), busRecs.length * 2);
      this.busLetters.name = 'parked:bus-livery'; this.busLetters.frustumCulled = false;
      busRecs.forEach((r, i) => {
        r.letterK = i * 2;
        for (const sgn of [-1, 1]) {
          const local = new THREE.Matrix4().makeRotationY(sgn > 0 ? Math.PI / 2 : -Math.PI / 2)
            .setPosition(sgn * 1.275, 1.32, -0.2);
          e.set(0, r.h, 0); q.setFromEuler(e);
          m4.compose(p.set(r.x, r.y, r.z), q, one).multiply(local);
          this.busLetters.setMatrixAt(i * 2 + (sgn > 0 ? 0 : 1), m4);
        }
      });
      scene.add(this.busLetters);
    }
    // Parked life, without un-instancing anything: a deterministic few parked cars are alarmed
    // (hazards flash for a 7 s episode every minute or so, as if knocked / just locked) and a
    // handful run hot (faint bonnet smoke in episodes). Blinkers are one extra InstancedMesh of
    // amber lamp overlays at the live cars' indicator positions, scaled to zero while off so the
    // baked lenses show; smoke reuses the engine-smoke pool. Both are distance-gated in lod()
    // and capped here, so the cost is a few matrix writes on blink edges, never per-frame churn.
    // garage.parkedFx = false turns the whole layer off (quality hook).
    this.parkedFx = true; this._fxT = 0; this.alarmed = []; this.smokers = [];
    const hash = (x, z, a, b) => Math.abs(Math.sin(x * a + z * b) * 43758.5453) % 1;
    const plain = this.parked.filter(r => { const M = MODELS[r.key]; return M.kind === 'car' && !M.bus && r.key !== 'f1' && r.key !== 'nascar'; });
    const byAlarm = [...plain].sort((a, b) => hash(a.x, a.z, 12.9898, 78.233) - hash(b.x, b.z, 12.9898, 78.233));
    const nAlarm = Math.min(24, Math.max(Math.min(6, byAlarm.length), Math.round(byAlarm.length * 0.1)));
    this.alarmed = byAlarm.slice(0, nAlarm);
    const rest = byAlarm.slice(nAlarm).sort((a, b) => hash(a.x, a.z, 26.651, 41.317) - hash(b.x, b.z, 26.651, 41.317));
    this.smokers = rest.slice(0, Math.min(4, rest.length));
    this.alarmed.forEach((r, k) => {
      const M = MODELS[r.key], h = hash(r.x, r.z, 39.346, 11.135);
      r.alarm = { k, period: 55 + h * 65, phase: h * 97, active: false, blink: false, mats: [] };
      const ix = M.width / 2 - 0.09, fy = (M.hcg ?? 0.55) + 0.16, fz = M.len / 2 + 0.035, rz = -M.len / 2 - 0.035;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r.h, 0));
      for (const [lx, lz] of [[-ix, fz], [ix, fz], [-ix, rz], [ix, rz]]) {
        const c = Math.cos(r.h), s = Math.sin(r.h);
        r.alarm.mats.push(new THREE.Matrix4().compose(
          new THREE.Vector3(r.x + lx * c + lz * s, r.y + fy, r.z - lx * s + lz * c), q, one));
      }
    });
    if (this.alarmed.length) {
      this.alarmLamps = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.13, 0.11, 0.045),
        new THREE.MeshBasicMaterial({ color: 0xffa018 }), this.alarmed.length * 4);
      this.alarmLamps.name = 'parked:alarm-lamps'; this.alarmLamps.frustumCulled = false;
      for (let i = 0; i < this.alarmed.length * 4; i++) this.alarmLamps.setMatrixAt(i, HIDE);
      scene.add(this.alarmLamps);
    }
    this.smokers.forEach(r => {
      const h = hash(r.x, r.z, 17.771, 53.913);
      r.smoke = { period: 150 + h * 90, phase: h * 211, active: false, acc: 0 };
    });
    this._lodT = 0; this._lodDirty = true;
  }
  /** Upgrade parked instancing for any Blender model that arrived after this garage was built
   *  (run 301): swap the detailed geometry in and build the far-LOD mesh the constructor could
   *  not. No-op for models already detailed. Live vehicles pick the model up on their next spawn
   *  via modelGeometry's rebuild. */
  refreshModels() {
    for (const [key, im] of Object.entries(this.inst)) {
      if (!modelParts(key)) continue;
      const geo = modelGeometry(key).all;
      if (im.geometry === geo) continue;
      im.geometry = geo;
      const recs = this.parked.filter(r => r.key === key);
      if (recs.length && !recs[0].lo) {
        const lo = new THREE.InstancedMesh(lowGeometry(key), vmatParked, recs.length);
        lo.castShadow = lo.receiveShadow = true; lo.name = `parked-far:${key}`; lo.count = 0;
        this.scene.add(lo);
        for (const r of recs) r.lo = lo;
      }
      this._lodDirty = true; this._lodT = 0;
    }
  }
  /** Parked vehicles: the detailed model within LOD_NEAR metres of the camera, the simple one beyond. Each
   *  model's two instanced meshes are packed (near ones in the detailed mesh, far ones in the simple one) and draw
   *  only their own count, so a far car costs its few hundred box triangles, not the Blender body. */
  lod(cam, dt) {
    // Every frame (the LOD repack below is throttled): smoke particles, alarmed / hot parked cars.
    this.tyreSmoke.update(dt); this.engineSmoke.update(dt);
    for (const v of this.live) {
      if (!v.ridden) {
        // An abandoned vehicle keeps the current night too: only the ridden
        // one got v.night from main, so a car left at night with auto lights
        // kept its headlight cone and lit lamps through the next day.
        if (this.night != null) { v.night = this.night; if (v.lightsAuto) v.lightsOn = v.night > 0.35; }
        // A shoved vehicle (crash) slides on its handbrake, then re-parks solid
        // where it stops; a knocked-over two-wheeler falls, settles, stands up.
        // Its clock also runs while parked, so applyImpact's damage cooldown
        // is real time, not frozen until someone drives it again.
        // An AI-driven mate never coast-parks itself (run 195): a shove
        // set _coast, lod parked it solid where it stopped, and the race
        // then drove it away leaving an invisible wall behind. The race
        // owns its recovery; the shove impulse stays in vx/vz.
        if (v.aiDriven) v._coast = false;
        if (v._coast && dt > 0) {
          v._coastT = (v._coastT ?? 0) + dt;
          this.drive(v, dt, { rear: 1 });
          v.events.length = 0; // unridden stunts pay nobody
          const sp = Math.hypot(v.vx, v.vz);
          if (v.down) {
            const drag = Math.exp(-dt * 1.1); v.vx *= drag; v.vz *= drag; // a fallen bike grinds to a stop
            const fall = Math.sign(v.roll || 1) * 1.15;
            v.roll += (sp < 0.6 && v._coastT > 0.7 ? -v.roll : fall - v.roll) * Math.min(1, dt * (sp < 0.6 && v._coastT > 0.7 ? 2.2 : 4));
            if (sp < 0.6 && v._coastT > 0.7 && Math.abs(v.roll) < 0.08) { v.down = false; v.roll = 0; v.lean = 0; this.park(v); }
          } else if ((sp < 0.12 && Math.abs(v.w) < 0.05 && v._coastT > 0.4) || (sp < 0.3 && v._coastT > 1.5) || (v._coastT > 8 && sp < 0.5)) this.park(v);
        } else v._clock += dt;
        // A converted parked car stays live for the session (run 27), so a
        // long crashy drive accumulates them: 100 live cost 0.21 ms/frame
        // of sync() alone, 300 cost 0.58 (run 35 probe). Beyond 220 m the
        // sync/indicator/smoke are invisible; they resume the frame the
        // camera comes back. Coasting vehicles still drive() above.
        const far = !v._coast && (v.x - cam.x) ** 2 + (v.z - cam.z) ** 2 > 220 * 220;
        if (!far) {
          indicatorStep(v, dt, 0); v.sync();
          if (v.damage > 0.55) this.#smoke(v, dt);
        }
      }
    }
    this.#parkedFxStep(cam, dt);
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
  /** Alarmed parked cars flash their hazards in short episodes; hot ones wisp bonnet smoke.
   *  Distance-gated (blink 70 m, smoke LOD_NEAR), matrix writes only on blink edges. */
  #parkedFxStep(cam, dt) {
    if (!(dt > 0)) return;
    this._fxT += dt;
    for (const r of this.alarmed) {
      const a = r.alarm; if (!a) continue;
      const near = !r.taken && (r.x - cam.x) ** 2 + (r.z - cam.z) ** 2 < 70 * 70;
      const t = (this._fxT + a.phase) % a.period;
      a.active = near && this.parkedFx && t < 7;
      const blink = a.active && (t * 1.5) % 1 < 0.5; // hazard rate ~90/min
      if (blink !== a.blink) {
        a.blink = blink;
        for (let i = 0; i < 4; i++) this.alarmLamps.setMatrixAt(a.k * 4 + i, blink ? a.mats[i] : HIDE);
        this.alarmLamps.instanceMatrix.needsUpdate = true;
      }
    }
    for (const r of this.smokers) {
      const sm = r.smoke; if (!sm) continue;
      const near = !r.taken && (r.x - cam.x) ** 2 + (r.z - cam.z) ** 2 < LOD_NEAR * LOD_NEAR;
      const t = (this._fxT + sm.phase) % sm.period;
      sm.active = near && this.parkedFx && t < 25;
      if (!sm.active) continue;
      sm.acc += dt * 2.5;
      const M = MODELS[r.key], s = Math.sin(r.h), c = Math.cos(r.h), lz = M.len * 0.3;
      while (sm.acc >= 1) {
        sm.acc -= 1;
        const j = (Math.random() - 0.5) * 0.35;
        this.engineSmoke.emit(
          r.x + lz * s + j * c, r.y + (M.hcg ?? 0.55) + 0.32, r.z + lz * c - j * s,
          j * 0.4, 0.65 + Math.random() * 0.5, j * 0.4,
          1.1 + Math.random() * 0.9);
      }
    }
  }
  #solidify(id, M, x, y, z, h) { return hullPrisms(M, x, y, z, h).map(([pts, y0, y1]) => this.spatial.cw.add(pts, y0, y1, 'vehicle', { id })); }
  #unsolidify(list) { for (const s of list ?? []) this.spatial.cw.remove(s); }
  nearest(x, z, reach = 2.6, y = null) {
    // Runs every frame for the ride prompt over ~400 parked + live vehicles.
    // Centre-distance reject first: the trig below only runs for the handful
    // whose centre is within reach + half length (was ~150 us/call headless).
    // Height-gated when y is given: XZ alone offered "Drive the Sedan" to a
    // student hovering 12 m over it (E then teleported the car up to them),
    // and likewise through a floor above a parked vehicle.
    let best = null, bd = reach;
    const dist = (M, px, pz, s, c) => {
      const t = THREE.MathUtils.clamp((x - px) * s + (z - pz) * c, -M.len / 2, M.len / 2);
      return Math.hypot(px + s * t - x, pz + c * t - z) - M.hull[0][2] / 2;
    };
    for (const v of this.live) {
      // An AI-driven race mate's vehicle is not the player's to mount
      // (run 195): stealing it froze that mate's progress for good.
      if (v.ridden || v.aiDriven || (y != null && Math.abs(v.y - y) > 2.6)) continue;
      const M = MODELS[v.key], lim = bd + M.len / 2 + M.hull[0][2] / 2, dx = x - v.x, dz = z - v.z;
      if (dx * dx + dz * dz > lim * lim) continue;
      const d = dist(M, v.x, v.z, Math.sin(v.heading), Math.cos(v.heading));
      if (d < bd) { bd = d; best = { live: v }; }
    }
    for (const p of this.parked) {
      if (p.taken || (y != null && Math.abs(p.y - y) > 2.6)) continue;
      const M = MODELS[p.key], lim = bd + M.len / 2 + M.hull[0][2] / 2, dx = x - p.x, dz = z - p.z;
      if (dx * dx + dz * dz > lim * lim) continue;
      p._s ??= Math.sin(p.h); p._c ??= Math.cos(p.h); // parked heading never changes
      const d = dist(M, p.x, p.z, p._s, p._c);
      if (d < bd) { bd = d; best = { parked: p }; }
    }
    return best;
  }
  /** On-foot solidity against live vehicles. Parked ones are spatial solids
   *  already, but a shoved/coasting one is unsolidified until it re-parks —
   *  it rolled straight through the standing player (centre distance 0.01 m). */
  pushOut(pos, r = 0.35) {
    for (const v of this.live) {
      if (v.ridden) continue;
      // Centre reject first: `live` only grows over a session (crash
      // conversions), and this runs every frame on foot.
      const dx = pos.x - v.x, dz = pos.z - v.z;
      if (dx * dx + dz * dz > 100) continue;
      const d = bodyDims(v.m);
      pushOutOfBox(pos, r, v.x, v.z, v.y, v.heading, d.hw, d.hl, d.top);
    }
  }
  take(hit) {
    if (hit.live) {
      this.#unsolidify(hit.live.solids); hit.live.solids = null;
      if (hit.live.blob) hit.live.blob.visible = false;
      return hit.live;
    }
    const p = hit.parked; p.taken = true;
    if (p.alarm && this.alarmLamps) { // the live vehicle brings its own lamps
      for (let i = 0; i < 4; i++) this.alarmLamps.setMatrixAt(p.alarm.k * 4 + i, HIDE);
      this.alarmLamps.instanceMatrix.needsUpdate = true;
      p.alarm.blink = false; p.alarm.active = false;
    }
    if (p.smoke) p.smoke.active = false;
    if (this.blobs) { this.blobs.setMatrixAt(p.blobK, HIDE); this.blobs.instanceMatrix.needsUpdate = true; }
    if (this.busLetters && p.letterK != null) {
      this.busLetters.setMatrixAt(p.letterK, HIDE); this.busLetters.setMatrixAt(p.letterK + 1, HIDE);
      this.busLetters.instanceMatrix.needsUpdate = true;
    }
    if (p.lo) { this._lodDirty = true; this._lodT = 0; } // repacked on the next lod()
    else { p.im.setMatrixAt(p.k, HIDE); p.im.instanceMatrix.needsUpdate = true; }
    this.#unsolidify(p.solids); p.solids = null;
    const v = new Vehicle(p.key, p.color, p.x, p.z, p.h, p.y);
    v.id = p.id; this.live.push(v); this.scene.add(v.root);
    return v;
  }
  park(v) {
    v.ridden = false; v.fly = false; v.noclip = false; v._coast = false; v._coastT = 0;
    v.aiDriven = null; // parked = ordinary vehicle again (run 195)
    v.vx = v.vz = v.w = 0; v.lean = v.leanV = 0; v.wh = v.whV = 0; v.wt = 0; v.gear = 1; v.steer *= 0.3;
    v.screech = 0; v.drifting = false; v._inp = { thr: 0, brk: 0, rear: 0, steer: 0 };
    v.sync(); // blob contact shadow back on (sync shows it while unridden)
    if (v.blob) v.blob.visible = true;
    v.solids = this.#solidify(v.id, v.m, v.x, v.y, v.z, v.heading);
  }
  /** Engine-bay smoke for a damaged vehicle (damage > 0.55), rate rising with damage. */
  #smoke(v, dt) {
    v._smokeAcc = (v._smokeAcc ?? 0) + dt * (4 + 26 * (v.damage - 0.55));
    const s = Math.sin(v.heading), c = Math.cos(v.heading);
    const lz = v.two ? 0 : v.m.len * 0.3, ly = v.two ? 0.62 : (v.m.hood?.[1] ?? 0.8);
    while (v._smokeAcc >= 1) {
      v._smokeAcc -= 1;
      const j = (Math.random() - 0.5) * 0.3;
      this.engineSmoke.emit(
        v.x + lz * s + j * c, v.y + ly, v.z + lz * c - j * s,
        v.vx * 0.25 + j, 0.9 + Math.random() * 0.7, v.vz * 0.25 + j,
        0.9 + Math.random() * 0.9);
    }
  }
  /** Cheat / mission spawn: a fresh live vehicle at (x, z) facing heading, spiralling out to the first spot
   *  whose footprint clears parked and live vehicles and every solid. Parked (solid, blob shadow on) and
   *  returned, or null for an unknown model key. Mount it with take({ live: v }) or nearest(). */
  spawn(key, x, z, heading = 0, color) {
    const M = MODELS[key];
    if (!M) return null;
    const top = M.roofY ?? 1.5;
    const clear = (px, pz) => {
      const cand = { m: key, x: px, z: pz, h: heading };
      for (const p of this.parked) if (!p.taken && footprintsOverlap(cand, { m: p.key, x: p.x, z: p.z, h: p.h })) return false;
      for (const v of this.live) if (footprintsOverlap(cand, { m: v.key, x: v.x, z: v.z, h: v.heading })) return false;
      const base = this.spatial.heightAt ? this.spatial.heightAt(px, pz) : this.spatial.groundAt(px, pz);
      const y = this.spatial.groundAt(px, pz, base + 1.2);
      const s = Math.sin(heading), c = Math.cos(heading);
      for (const [lx, lz] of [[0, 0], [0, M.len / 2 - 0.3], [0, -M.len / 2 + 0.3], [M.width / 2 - 0.2, 0], [-M.width / 2 + 0.2, 0]]) {
        const pos = { x: px + lx * c + lz * s, z: pz - lx * s + lz * c };
        const ox = pos.x, oz = pos.z;
        if (this.spatial.collide(pos, 0.28, y + 0.22, y + top, null, []) > 0.01 && Math.hypot(pos.x - ox, pos.z - oz) > 0.01) return false;
      }
      return true;
    };
    let spot = null;
    const step = Math.max(1.4, M.len * 0.4);
    for (let ring = 0; ring <= 10 && !spot; ring++) {
      const n = ring === 0 ? 1 : 12;
      for (let i = 0; i < n; i++) {
        const a = heading + (i / n) * Math.PI * 2 + ring * 0.37;
        const px = x + Math.sin(a) * ring * step, pz = z + Math.cos(a) * ring * step;
        if (clear(px, pz)) { spot = [px, pz]; break; }
      }
    }
    if (!spot) return null;
    // Cheat spawns are unbounded otherwise: 40 SPAWNCARs left 20 live cars
    // (+360 meshes, each synced and scanned every frame) and moving on
    // repeated it forever. Keep the newest dozen; the oldest unridden
    // spawned vehicle despawns (solids out, owned geometry/materials freed).
    // AI-driven vehicles are never evicted (run 223): race mates are
    // spawned vehicles too and the oldest on the grid, so the cap used
    // to despawn Arjun, Meera and Kiran mid-race once enough cheat cars
    // spawned — the race kept driving their disposed ghosts, which
    // could still finish and start the DNF clock.
    const spawned = this.live.filter(v => typeof v.id === 'string' && v.id[0] === 's');
    if (spawned.length >= 12) {
      const old = spawned.find(v => !v.ridden && !v.aiDriven);
      if (old) this.despawn(old);
    }
    const col = color ?? M.colors[this._spawnN % M.colors.length];
    const base = this.spatial.heightAt ? this.spatial.heightAt(spot[0], spot[1]) : this.spatial.groundAt(spot[0], spot[1]);
    const v = new Vehicle(key, col, spot[0], spot[1], heading, this.spatial.groundAt(spot[0], spot[1], base + 1.2));
    v.id = `s${++this._spawnN}`;
    this.live.push(v); this.scene.add(v.root);
    this.park(v);
    return v;
  }
  /** Remove a live vehicle from the world entirely (solids out, scene
   *  out, owned geometry/materials freed). For spawned vehicles whose
   *  job is done — race mates driving off after the finish (run 204) —
   *  never for baked parked stock. A ridden vehicle is left alone. */
  despawn(v) {
    if (!v || v.ridden) return false;
    this.#unsolidify(v.solids); v.solids = null;
    v.aiDriven = null; v._coast = false;
    const i = this.live.indexOf(v);
    if (i >= 0) this.live.splice(i, 1);
    this.scene.remove(v.root); v.dispose();
    return true;
  }
  /** Repaint a live vehicle (or a parked record). Cheap enough to call every frame for a rainbow cheat. */
  setColor(v, hex) {
    if (!v) return v;
    if (v instanceof Vehicle) { v.setColor(hex); return v; }
    v.color = hex; this._lodDirty = true; this._lodT = 0;
    if (v.im && !v.lo) { v.im.setColorAt(v.k, new THREE.Color(hex)); if (v.im.instanceColor) v.im.instanceColor.needsUpdate = true; }
    return v;
  }
  /** Repair a live vehicle (damage, pull, dent). */
  repair(v) { return v?.repair?.() ?? v; }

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
    v.spin = (v.spin + (u / m.r) * dt) % (Math.PI * 2);
    v._clock += dt; v.screech = 0; v.drifting = false;
    v._inp = { thr: Math.max(0, throttle), brk: Math.max(0, -throttle), rear: 0, steer: steerIn };
    indicatorStep(v, dt, steerIn * turn * dt);
    if (v.lightsAuto && v.night != null) v.lightsOn = v.night > 0.35;
    if (v.damage > 0.55) this.#smoke(v, dt);
    v.sync();
  }
  /** Drive v for dt. input: { thr, brk, rear, steer, lean, boost } as described in physics/handling.js.
   *  Also advances the GTA layer: indicator auto-cancel, stunt events on v.events (drained by the
   *  coordinator: {type:'air'|'drift'|'wheelie'|'stoppie'|'nearMissReady', value, angle?}), tyre and
   *  engine smoke, and night auto-headlights when v.night is set externally. */
  drive(v, dt, input) {
    // A vehicle being driven is live, not parked (run 280): spawn()
    // parks what it spawns, solidified at the spot, and take() is what
    // unsolidifies it for the player — but race mates are never taken,
    // the race drives them straight off the grid, so each mate's parked
    // solid stayed at his grid slot as an invisible wall on the circuit
    // for the whole race. Drop the solid here so no driver can leave
    // one behind; park() re-solidifies where the vehicle stops.
    if (v.solids) { this.#unsolidify(v.solids); v.solids = null; }
    const inp = { thr: 0, brk: 0, rear: 0, steer: 0, lean: 0, boost: false, ...input };
    // Empty tank: limp-home power only, never a dead stop far from a pump.
    if (v.tank && v.fuel <= 0) inp.thr *= 0.16;
    else if (v.tank && v.fuel < 0.06) inp.thr *= 0.55 + v.fuel * 7;
    v._inp = inp;
    if (v.tank && !v.fly) {
      const burn = (0.12 + inp.thr * 1.05) * (v.m.bus ? 2.1 : v.m.kind === 'car' ? 1.45 : 1);
      v.fuel = Math.max(0, v.fuel - (burn * dt) / 2100); // a full tank is ~25 min of hard riding
    }
    const speed = Math.hypot(v.vx, v.vz, v.vy);
    const n = Math.min(24, Math.max(2, Math.ceil((speed * dt) / 0.15))), h = dt / n;
    v.impact = 0; v.crashHit = 0;
    const h0 = v.heading, wasAir = !v.grounded && !v.fly;
    // Crash candidates once per frame, not once per substep: #collideVehicles
    // scanned ~630 parked + ~277 traffic + student agents on every substep
    // (4 at 30 m/s, up to 24), which was most of drive()'s 0.28 ms at speed
    // (run 35 probe; bare drive is 0.017 ms). The margin covers this frame's
    // travel plus a closing traffic/coasting body, so no contact is missed.
    this._cand = (!v.fly && !v.noclip) ? this.#crashCandidates(v, speed, dt) : null;
    for (let i = 0; i < n; i++) this.#step(v, h, inp);
    this._cand = null;
    // Students in the way, once at the frame-end position (was a full crowd
    // scan per substep). A frame's travel cannot tunnel the bump box, and a
    // wall stop mid-frame no longer bumps a student past the wall. A
    // ragdoll is reported: security cares who was hit, not only panel
    // damage (a coasting shoved car counts too — the player set it rolling).
    // An AI race mate's hit is the mate's fault, not the player's (run
    // 195): the student still goes down, the player is not charged.
    if (!v.fly && this.crowd?.bump(v) === 'ragdoll' && !v.aiDriven) this.onStudentHit?.(v);
    v.spin = (v.spin + (v.v / v.m.r) * dt) % (Math.PI * 2);
    v._clock += dt;
    indicatorStep(v, dt, Math.atan2(Math.sin(v.heading - h0), Math.cos(v.heading - h0)));
    if (v.lightsAuto && v.night != null) v.lightsOn = v.night > 0.35;
    this.#stunts(v, dt, wasAir);
    // Tyre smoke from the driven / sliding end, engine smoke when hurt.
    if (v.grounded && v.screech > 0.45 && Math.abs(v.v) > 5) {
      v._tyreAcc = (v._tyreAcc ?? 0) + dt * 34 * v.screech;
      const s = Math.sin(v.heading), c = Math.cos(v.heading), wx = v.wheelX ?? 0;
      while (v._tyreAcc >= 1) {
        v._tyreAcc -= 1;
        const side = Math.random() < 0.5 ? -1 : 1, lx = side * wx, lz = -v.m.wb / 2;
        this.tyreSmoke.emit(
          v.x + lx * c + lz * s, v.y + 0.16, v.z - lx * s + lz * c,
          v.vx * 0.3 + (Math.random() - 0.5) * 0.6, 0.35 + Math.random() * 0.4, v.vz * 0.3 + (Math.random() - 0.5) * 0.6,
          0.55 + Math.random() * 0.6);
      }
    }
    if (v.damage > 0.55) this.#smoke(v, dt);
    v.sync();
  }
  /** Stunt bookkeeping: air time, held drift / wheelie / stoppie, and a near-miss arm signal at speed.
   *  Events are capped so an undrained queue cannot grow without bound. */
  #stunts(v, dt, wasAir) {
    const push = e => { v.events.push(e); if (v.events.length > 32) v.events.splice(0, v.events.length - 32); };
    if (!v.grounded && !v.fly) v.airTime += dt;
    else if (wasAir || v.airTime > 0) {
      if (v.airTime > 0.6) push({ type: 'air', value: v.airTime });
      v.lastAirTime = v.airTime; v.airTime = 0;
    }
    if (v.drifting && v.grounded) {
      v._driftT += dt; v._driftMax = Math.max(v._driftMax, Math.abs(v.driftAngle));
    } else {
      if (v._driftT > 0.8) push({ type: 'drift', value: v._driftT, angle: v._driftMax });
      v._driftT = 0; v._driftMax = 0;
    }
    v.driftT = v._driftT;
    if (v.two && v.wh > 0.15 && v.grounded) v._wheelieT += dt;
    else { if (v._wheelieT > 1) push({ type: 'wheelie', value: v._wheelieT }); v._wheelieT = 0; }
    if (v.two && v.wh < -0.1 && v.grounded) v._stoppieT += dt;
    else { if (v._stoppieT > 1) push({ type: 'stoppie', value: v._stoppieT }); v._stoppieT = 0; }
    // Near-miss detection is gameplay's job; this arms it after 2 s above ~65 km/h, at most every 10 s.
    v._nearCool = Math.max(0, v._nearCool - dt);
    if (Math.abs(v.v) > 18 && v.grounded) {
      v._nearT += dt;
      if (v._nearT > 2 && v._nearCool <= 0) { push({ type: 'nearMissReady', value: Math.abs(v.v) }); v._nearCool = 10; v._nearT = 0; }
    } else v._nearT = 0;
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
    if (!v.noclip) this.#collide(v, h); // crowd bump is once per drive(), not per substep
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
    // Vehicle-vs-vehicle first: a live vehicle it touches is unsolidified and
    // shoved (below), so the spatial pass after must not also treat it as a wall.
    this.#collideVehicles(v, r, v.two ? (v._samples ??= [...pts, [0, m.wb / 2], [0, -m.wb / 2]]) : pts);
    const clear = v.two ? 0.25 : 0.22, top = m.hull.reduce((t, b) => Math.max(t, b[5]), 0);
    const e = v.two ? 0.12 : 0.22, mu = 0.35;
    let px = 0, pz = 0, pd = 0;
    const N = this._n ??= [];
    const samples = v.two ? (v._samples ??= [...pts, [0, m.wb / 2], [0, -m.wb / 2]]) : pts;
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
        v.crashHit = Math.max(v.crashHit, -vn);
        // Damage + lastImpact for wanted / stunt systems, with the real contact point (the hull
        // sample pushed out to the surface along the wall normal) in vehicle space, so the dent
        // lands on the panel that actually struck.
        const lnx = nx * c - nz * s, lnz = nx * s + nz * c;
        v.applyImpact(-vn, { x: lx - lnx * r, z: lz - lnz * r, nx: lnx, nz: lnz });
      }
    }
    if (pd > 0) { v.x += px; v.z += pz; }
  }
  /** Bodies that could touch v this frame, collected once per drive() (see
   *  there). Parked conversion candidates only above the conversion speed,
   *  judged at frame start: crossing it mid-frame converts next frame, and
   *  the spatial wall collides in the meantime. */
  #crashCandidates(v, speed, dt) {
    const vd = bodyDims(v.m), reach = vd.rad + v.circles.r;
    const margin = (speed + 22) * dt + 0.6;
    const near = (x, z, rad) => {
      const dx = x - v.x, dz = z - v.z, lim = reach + rad + margin;
      return dx * dx + dz * dz <= lim * lim;
    };
    const cand = { v, live: [], traffic: [], student: [], parked: [] };
    for (const o of this.live) if (o !== v && !o.ridden && near(o.x, o.z, bodyDims(o.m).rad)) cand.live.push(o);
    if (this.traffic) for (const car of this.traffic.cars) {
      const M = MODELS[car.m];
      if (near(car.x, car.z, M ? bodyDims(M).rad : AUTO_BODY.rad)) cand.traffic.push(car);
    }
    if (this.studentTraffic) for (const a of this.studentTraffic.agents)
      if (near(a.x, a.z, bodyDims(MODELS[a.key]).rad)) cand.student.push(a);
    if (speed > 2 || v.vy < -2) {
      // Parked positions never move (take() only flags the record), so a
      // static grid turns the ~630-record scan into the handful of cells
      // this frame could reach — that scan alone was ~0.12 ms/frame.
      if (!this._parkedGrid) {
        this._parkedGrid = new Map();
        for (const rec of this.parked) {
          const k = `${Math.floor(rec.x / 20)},${Math.floor(rec.z / 20)}`;
          if (!this._parkedGrid.has(k)) this._parkedGrid.set(k, []);
          this._parkedGrid.get(k).push(rec);
        }
      }
      const limMax = reach + 6 + margin; // 6 > any model radius (bus ~5.7)
      const x0 = Math.floor((v.x - limMax) / 20), x1 = Math.floor((v.x + limMax) / 20);
      const z0 = Math.floor((v.z - limMax) / 20), z1 = Math.floor((v.z + limMax) / 20);
      for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++)
        for (const rec of this._parkedGrid.get(`${gx},${gz}`) ?? [])
          if (!rec.taken && near(rec.x, rec.z, bodyDims(MODELS[rec.key]).rad)) cand.parked.push(rec);
    }
    return cand;
  }
  /** Vehicle crashes: the driven vehicle's hull circles against the OBB of every other live
   *  vehicle, nearby ambient traffic car and student-traffic agent. Two-body impulse at the
   *  deepest contact (mass and yaw inertia both sides, so a bus barely notices a hatchback,
   *  a clipped corner spins both, and a bike into a car throws its rider through the usual
   *  impact path), positional split by inverse mass, dents on both live vehicles. A parked
   *  live vehicle is unsolidified on contact and coasts to a stop where it was shoved (lod
   *  steps it, then re-parks it solid) — chain shoves included. Traffic/student drivers are
   *  lane-bound: their share arrives as a speed change, a shudder offset and a stopped
   *  moment after the hit instead of a sideways slide. Height-gated (deck lanes, jumping a
   *  bonnet, flying over); noclip never reaches here (#step skips #collide). Distance-gated
   *  before any trig, so ~277 traffic cars cost a squared-distance check each. */
  #collideVehicles(v, r, samples) {
    if (v.fly) return;
    const vd = bodyDims(v.m), reach = vd.rad + r;
    // Per-frame candidates from drive(); the full lists are the fallback if
    // this is ever reached outside a drive() (distance gate still applies).
    const cand = this._cand?.v === v ? this._cand : null;
    for (const o of cand ? cand.live : this.live) {
      if (o === v || o.ridden) continue; // exactly one vehicle is ridden; the rest are bodies
      const od = bodyDims(o.m), dx = o.x - v.x, dz = o.z - v.z, lim = reach + od.rad;
      if (dx * dx + dz * dz > lim * lim) continue;
      this.#crashBody(v, r, samples, vd, {
        x: o.x, z: o.z, y: o.y, heading: o.heading, dims: od, mass: o.mass,
        vx: o.vx, vz: o.vz, w: o.w, inertia: o.inertia, live: o,
      });
    }
    for (const car of cand ? cand.traffic : this.traffic?.cars ?? []) {
      const M = MODELS[car.m], od = M ? bodyDims(M) : AUTO_BODY;
      const dx = car.x - v.x, dz = car.z - v.z, lim = reach + od.rad;
      if (dx * dx + dz * dz > lim * lim) continue;
      const sh = Math.sin(car.heading), ch = Math.cos(car.heading);
      this.#crashBody(v, r, samples, vd, {
        x: car.x + (car.shoveX ?? 0), z: car.z + (car.shoveZ ?? 0), y: car.y, heading: car.heading,
        dims: od, mass: M ? M.mass : AUTO_BODY.mass, vx: sh * car.v, vz: ch * car.v, w: 0, inertia: Infinity, traffic: car,
      });
    }
    for (const a of cand ? cand.student : this.studentTraffic?.agents ?? []) {
      const M = MODELS[a.key], od = bodyDims(M);
      const dx = a.x - v.x, dz = a.z - v.z, lim = reach + od.rad;
      if (dx * dx + dz * dz > lim * lim) continue;
      const sh = Math.sin(a.heading), ch = Math.cos(a.heading);
      this.#crashBody(v, r, samples, vd, {
        x: a.x + (a.shoveX ?? 0), z: a.z + (a.shoveZ ?? 0), y: a.y, heading: a.heading,
        dims: od, mass: M.mass, vx: sh * a.v, vz: ch * a.v, w: 0, inertia: Infinity, student: a,
      });
    }
    // Baked parked vehicles are spatial walls until a real crash: hit one hard
    // and it becomes a live vehicle that shoves, spins and dents like any other
    // (take() unsolidifies it, so the spatial pass does not double-collide).
    // A gentle brush stays a wall, so tight parking does not convert the lot.
    if (Math.hypot(v.vx, v.vz) > 2 || v.vy < -2) for (const rec of cand ? cand.parked : this.parked) {
      if (rec.taken) continue;
      const od = bodyDims(MODELS[rec.key]);
      const dx = rec.x - v.x, dz = rec.z - v.z, lim = reach + od.rad;
      if (dx * dx + dz * dz > lim * lim) continue;
      const body = { x: rec.x, z: rec.z, y: rec.y, heading: rec.h, dims: od };
      const hit = this.#penProbe(v, r, samples, vd, body);
      if (!hit) continue;
      const vn = v.vx * hit.nx + v.vz * hit.nz;
      if (vn > -2.2 && hit.pen < 0.18) continue;
      const q = this.take({ parked: rec });
      if (cand) cand.live.push(q); // solid for the rest of this frame's substeps too
      this.#crashBody(v, r, samples, vd, {
        x: q.x, z: q.z, y: q.y, heading: q.heading, dims: od, mass: q.mass,
        vx: q.vx, vz: q.vz, w: q.w, inertia: q.inertia, live: q,
      });
    }
  }
  /** Penetration of v's hull circles into body o's OBB, or null: max depth, the
   *  penetration-weighted contact centroid and its normal (o -> v). Height-gated
   *  with a little grace for kerbs/ramps: a deck lane overhead, a jump clearing
   *  the roof, or the flyover above never touches. */
  #penProbe(v, r, samples, vd, o) {
    if (v.y > o.y + o.dims.top - 0.25 || o.y > v.y + vd.top - 0.25) return null;
    const oc = Math.cos(o.heading), os = Math.sin(o.heading);
    const ox = o.x + o.dims.cx * oc + o.dims.cz * os, oz = o.z - o.dims.cx * os + o.dims.cz * oc;
    const vc = Math.cos(v.heading), vs = Math.sin(v.heading);
    // Hull-circle penetrations into the other OBB. The contact is the
    // penetration-weighted centroid of every penetrating sample, not the
    // single deepest: flat-on-flat, the deepest sample is a corner by tie
    // and a centred hit spun the other car 55 degrees.
    let pen = 0, nx = 0, nz = 0, cxp = 0, czp = 0, wsum = 0;
    for (const [lx, lz] of samples) {
      const wx = v.x + lx * vc + lz * vs, wz = v.z - lx * vs + lz * vc;
      const dx = wx - ox, dz = wz - oz;
      const px = dx * oc - dz * os, pz = dx * os + dz * oc; // into the other frame
      const qx = Math.max(-o.dims.hw, Math.min(o.dims.hw, px));
      const qz = Math.max(-o.dims.hl, Math.min(o.dims.hl, pz));
      const ex = px - qx, ez = pz - qz, d2 = ex * ex + ez * ez;
      let p, lnx, lnz;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        if (d >= r) continue;
        p = r - d; lnx = ex / d; lnz = ez / d;
      } else { // sample centre inside the box: out through the nearest face
        const fx = o.dims.hw - Math.abs(px), fz = o.dims.hl - Math.abs(pz);
        if (fx < fz) { p = r + fx; lnx = Math.sign(px) || 1; lnz = 0; }
        else { p = r + fz; lnx = 0; lnz = Math.sign(pz) || 1; }
      }
      pen = Math.max(pen, p);
      const wnx = lnx * oc + lnz * os, wnz = -lnx * os + lnz * oc; // normal, other -> v
      nx += wnx * p; nz += wnz * p;
      cxp += (wx - wnx * r) * p; czp += (wz - wnz * r) * p;
      wsum += p;
    }
    if (pen <= 0) return null;
    const nl = Math.hypot(nx, nz) || 1;
    return { pen, nx: nx / nl, nz: nz / nl, cxp: cxp / wsum, czp: czp / wsum, oc, os };
  }
  #crashBody(v, r, samples, vd, o) {
    const hit = this.#penProbe(v, r, samples, vd, o);
    if (!hit) return;
    const { pen, nx, nz, cxp, czp, oc, os } = hit;
    const vc = Math.cos(v.heading), vs = Math.sin(v.heading);
    const r1x = cxp - v.x, r1z = czp - v.z, r2x = cxp - o.x, r2z = czp - o.z;
    const relVx = (v.vx + v.w * r1z) - (o.vx + o.w * r2z);
    const relVz = (v.vz - v.w * r1x) - (o.vz - o.w * r2x);
    const vn = relVx * nx + relVz * nz; // < 0: closing
    const inv1 = 1 / v.mass, inv2 = 1 / o.mass;
    // Lane-bound bodies take only part of the positional split (the rest is a
    // shudder); a live vehicle takes its full share and rolls with it.
    const inv2Pos = o.live ? inv2 : inv2 * 0.35;
    // The driven vehicle takes most of the positional correction: the other
    // body moves by impulse and coasting, and a body that cannot move (wedged
    // against a wall, lane-bound traffic) must not let the player creep
    // through it a half-penetration per substep while holding the throttle.
    const share1 = Math.max(0.82, inv1 / (inv1 + inv2Pos), Math.min(1, pen / 0.12)), share2 = 1 - share1;
    v.x += nx * pen * share1; v.z += nz * pen * share1;
    const pushX = -nx * pen * share2, pushZ = -nz * pen * share2;
    if (vn >= 0 && pen < 0.02) { this.#shoveOther(o, pushX, pushZ, 0, 0, 0, 0, 0); return; }
    let dv1 = 0, dv2 = 0, jx = 0, jz = 0, jtx = 0, jtz = 0, angJ = 0;
    if (vn < 0) {
      const e = v.two ? 0.08 : 0.1, mu = 0.45; // crumple absorbs; walls bounce more
      const k1 = r1z * nx - r1x * nz, k2 = r2z * nx - r2x * nz;
      const denom = inv1 + (k1 * k1) / v.inertia + inv2 + (k2 * k2) / o.inertia;
      const j = (-(1 + e) * vn) / denom;
      jx = j * nx; jz = j * nz;
      v.vx += jx * inv1; v.vz += jz * inv1; v.w += (j * k1) / v.inertia;
      // Friction along the panel: scraping past slows and twists both.
      const tx = -nz, tz = nx;
      const vt = ((v.vx + v.w * r1z) - (o.vx + o.w * r2z)) * tx + ((v.vz - v.w * r1x) - (o.vz - o.w * r2x)) * tz;
      const kt1 = r1z * tx - r1x * tz, kt2 = r2z * tx - r2x * tz;
      const jt = THREE.MathUtils.clamp(-vt / (inv1 + (kt1 * kt1) / v.inertia + inv2 + (kt2 * kt2) / o.inertia), -mu * j, mu * j);
      jtx = jt * tx; jtz = jt * tz;
      v.vx += jtx * inv1; v.vz += jtz * inv1; v.w += (jt * kt1) / v.inertia;
      dv1 = j * inv1; dv2 = j * inv2; angJ = j * k2 + jt * kt2;
      v.crashHit = Math.max(v.crashHit, -vn); // closing speed: a bus barely feels dv, security still saw the crash
      v.impact = Math.max(v.impact, (dv1 / 10) * (v.two ? 1.35 : 1)); // a rider feels the same dv harder; throw threshold is impact > 1.3
      // Dents where it actually struck, scaled by each body's own velocity change
      // (equal cars share the hit; a wall would have taken it all on one panel).
      // Sustained shoving (throttle held against a rolling car) re-contacts at
      // low closing speed; that grinds paint, it does not keep denting panels.
      if (vn < -2.2) {
        const l1x = r1x * vc - r1z * vs, l1z = r1x * vs + r1z * vc;
        v.applyImpact(dv1 * 1.15, { x: l1x, z: l1z });
      }
      if (o.live && vn < -2.2) {
        const l2x = r2x * oc - r2z * os, l2z = r2x * os + r2z * oc;
        o.live.applyImpact(dv2 * 1.15, { x: l2x, z: l2z });
      }
    }
    this.#shoveOther(o, pushX, pushZ, -(jx + jtx), -(jz + jtz), dv2, vn, -angJ);
  }
  /** Deliver the other body's share: a live vehicle unsolidifies and coasts (a hard hit
   *  knocks a two-wheeler over); traffic/student drivers change speed along their lane,
   *  shudder sideways and stop for a moment after a real hit. */
  #shoveOther(o, pushX, pushZ, jx, jz, dv2, vn, angJ) {
    if (o.live) {
      const q = o.live;
      if (q.solids) { this.#unsolidify(q.solids); q.solids = null; }
      q.x += pushX; q.z += pushZ;
      q.vx += jx / q.mass; q.vz += jz / q.mass; q.w += angJ / q.inertia;
      q._coast = true; if (dv2 > 0.5) q._coastT = 0; // gentle nudges must not keep it rolling forever
      if (q.two && !q.down && dv2 > 3.2) {
        q.down = true; q.downT = 0;
        const oc = Math.cos(q.heading), os = Math.sin(q.heading);
        q.roll = Math.sign((jx * oc - jz * os) || 1) * 0.35;
      }
      q.sync();
      return;
    }
    const car = o.traffic ?? o.student;
    const sh = Math.sin(o.heading), ch = Math.cos(o.heading);
    const dvAlong = (jx * sh + jz * ch) / o.mass;
    car.v = Math.max(0, car.v + dvAlong); // never shoved backwards into its own lane wrap
    const ds = pushX * sh + pushZ * ch;
    if (o.traffic) car.s = ((car.s + ds) % car.lane.len + car.lane.len) % car.lane.len;
    else car.s = Math.max(0, Math.min(car.len, car.s + car.dir * ds));
    car.shoveX = THREE.MathUtils.clamp((car.shoveX ?? 0) + pushX - ds * sh + (jx / o.mass) * 0.12, -0.7, 0.7);
    car.shoveZ = THREE.MathUtils.clamp((car.shoveZ ?? 0) + pushZ - ds * ch + (jz / o.mass) * 0.12, -0.7, 0.7);
    if (vn < -3) car.hitT = Math.max(car.hitT ?? 0, vn < -7 ? 2.2 : 1.2);
  }
  #ground(v, h) {
    const m = v.m, S = this.spatial, c = Math.cos(v.heading), s = Math.sin(v.heading);
    const climb = v.two ? 0.25 : 0.22, hw = (m.track ?? 0) / 2, hl = m.wb / 2;
    const W = (lx, lz) => S.groundAt(v.x + lx * c + lz * s, v.z - lx * s + lz * c, v.y + climb, 0.12);
    let yf, yr, yl = 0, yri = 0;
    if (v.two) { yf = W(0, hl); yr = W(0, -hl); }
    else { const fl = W(hw, hl), fr = W(-hw, hl), rl = W(hw, -hl), rr = W(-hw, -hl); yf = (fl + fr) / 2; yr = (rl + rr) / 2; yl = (fl + rl) / 2; yri = (fr + rr) / 2; }
    const target = (yf + yr) / 2;
    // Touchdown, whichever branch catches it. The falling branch used to zero vy silently when
    // the step crossed the ground — which, at the substep sizes drive() picks, was nearly
    // always — so a 12 m drop landed with no impact, no damage and no suspension dip at most
    // frame rates, while the same drop occasionally registered. _gt tracks the ground below
    // even in the air, so the shell spring's bump term never sees the fall either; feed it here.
    const touchdown = () => {
      if (v.vy < -2) v.compV = (v.compV || 0) + -v.vy * 0.45;
      if (v.vy < -5) { v.impact = Math.max(v.impact, -v.vy / 12); v.applyImpact(-v.vy * 0.55, { panel: 'under', x: 0, z: 0 }); }
    };
    if (target >= v.y - 0.02 || (v.grounded && v.vy <= 1.2 && v.y - target < 0.3)) {
      if (!v.grounded) touchdown();
      const rise = target - v.y;
      v.vy = v.grounded ? THREE.MathUtils.clamp(rise / h, -6, 6) : 0;
      v.y = target; v.grounded = true;
    } else {
      v.grounded = false; v.vy -= G * h; v.y += v.vy * h;
      if (v.y <= target) { touchdown(); v.y = target; v.vy = 0; v.grounded = true; }
    }
    // Body attitude from the ground under the wheels, plus squat/dive under power and braking and body roll
    // in corners, all on a damped spring so kerbs and landings bounce once and settle instead of snapping.
    // Weight transfer pitch: cars squat/dive a little, bikes more — fork dive under braking and
    // rear squat under power are half of how a motorcycle telegraphs load (run 294).
    const pitchWant = -Math.atan2(yf - yr, m.wb) - THREE.MathUtils.clamp(v.ax * (v.two ? 0.009 : 0.008), v.two ? -0.07 : -0.06, v.two ? 0.07 : 0.06);
    const rollWant = v.two ? 0 : Math.atan2(yl - yri, (m.track ?? 1.5)) - THREE.MathUtils.clamp(v.ar * 0.009, -0.08, 0.08);
    if (v.two) {
      const k = v.grounded ? Math.min(1, h * 14) : Math.min(1, h * 2);
      v.pitch += (pitchWant - v.pitch) * k;
      if (!v.down) v.roll += (rollWant - v.roll) * k;
    } else {
      const wn = v.grounded ? 11 : 3, zeta = 0.42;
      v._pitchV = (v._pitchV ?? 0) + (wn * wn * (pitchWant - v.pitch) - 2 * zeta * wn * (v._pitchV ?? 0)) * h;
      v.pitch += v._pitchV * h;
      if (!v.down) {
        v._rollV = (v._rollV ?? 0) + (wn * wn * (rollWant - v.roll) - 2 * zeta * wn * (v._rollV ?? 0)) * h;
        v.roll += v._rollV * h;
      }
    }
    // Shell spring on top of the contact patch. The patch stays on the ground sample; the body dips and returns.
    const travel = m.travel ?? 0.05, bump = target - (v._gt ?? target);
    v._gt = target;
    v.compV = (v.compV || 0) + bump * 5 + (-220 * (v.comp || 0) - 34 * (v.compV || 0)) * h;
    v.comp = THREE.MathUtils.clamp((v.comp || 0) + v.compV * h, -0.01, travel);
  }
}
