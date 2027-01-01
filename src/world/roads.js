import * as THREE from 'three';
import { asset } from '../url.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { PAL } from '../palette.js';
import { detailMaterial } from '../surface.js';
import { readKit } from './town.js';
import { medianSegments, medianAprons } from './median.js';
import { insideOutline, toPiece } from './outline.js';

// Roads as real surfaces instead of paint on the ground texture: asphalt with grain, dust toward the edges and
// lane markings that stop short of junctions; the main roads get kerbs painted in Bangalore's black and yellow
// bands and paver footpaths behind them; footways are laid in pavers, campus drives in jointed concrete.
// Cast-iron manholes and painted speed breakers from the Blender street kit (tools/blender/street.py) sit on top.
// All of it is visual: cars and people still move on the terrain, which the surfaces follow within a few cm.

const STEP = 2;                       // metres between cross-sections along a road
const KIND = { minor: 0, major: 1, campus: 2, footway: 3, kerb: 4, footpath: 5, concrete: 6 };
const MAJOR = /^(trunk|primary|secondary|tertiary)(_link)?$/;
const SIDE = /^(residential|service|unclassified|living_street)$/;
const PAVER = new THREE.Color('#a8a198');
const KERB_W = 0.2, KERB_H = 0.12, PATH_W = 1.8;
/** Kerb + paver footpath both sides: main roads and campus drives (satellite: pavements line the EC entry pair, cricket ring and academic roads).
 *  Off campus, a road OSM tags sidewalk=no/separate gets none (run 263): Hosur Road's trunk carriageway and
 *  Outer Ring Road carry the explicit tag, and separate means the footway is mapped as its own way — generating
 *  one doubles it. Campus drives keep theirs despite the tag: the entry pair and cricket ring are tagged
 *  sidewalk=no in OSM yet satellite shows pavements lining both, so imagery wins inside the gate. */
export const hasPavements = r => !!r.campus || (!r.sidewalk && MAJOR.test(r.kind));
/** OSM shoulder tag as a shader code (run 269): 1 left, 2 right, 3 both,
 * 4 explicitly none, 0 untagged. Packed into the mark attribute as
 * mark + 2*code; the shader moves the edge lines to the lane/shoulder
 * boundary instead of painting symmetric shoulders. */
export const shoulderCode = r => ({ left: 1, right: 2, both: 3, no: 4 })[r.shoulder] ?? 0;
/** Lane paint on/off (run 271): OSM lane_markings=no carriageway (EC NICE
 * toll links) gets no dashes or edge lines; everything else paints. */
export const lanePaint = r => r.markings === 'no' ? 0 : 1;

function resample(pts) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / STEP));
    for (let k = 0; k < n; k++) out.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
  }
  out.push(pts[pts.length - 1]);
  let s = 0;
  return out.map((p, i) => {
    if (i) s += Math.hypot(p[0] - out[i - 1][0], p[1] - out[i - 1][1]);
    const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)];
    let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    return { x: p[0], z: p[1], s, tx, tz };
  });
}

/** Segments of every carriageway in 20 m cells: how far a point is from the nearest other road's edge. */
function roadGrid(roads) {
  const C = 20, cells = new Map();
  roads.forEach((r, ri) => {
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1], b = r.pts[i], pad = r.w / 2 + 4;
      const x0 = Math.floor((Math.min(a[0], b[0]) - pad) / C), x1 = Math.floor((Math.max(a[0], b[0]) + pad) / C);
      const z0 = Math.floor((Math.min(a[1], b[1]) - pad) / C), z1 = Math.floor((Math.max(a[1], b[1]) + pad) / C);
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { const k = x * 100003 + z; if (!cells.has(k)) cells.set(k, []); cells.get(k).push([ri, a, b, r.w / 2, r]); }
    }
  });
  /** Distance from (x, z) to the edge of the nearest road other than `skip` (negative: on it). */
  const near = (x, z, skip) => {
    let best = Infinity;
    for (const [ri, a, b, hw] of cells.get(Math.floor(x / C) * 100003 + Math.floor(z / C)) ?? []) {
      if (ri === skip) continue;
      best = Math.min(best, toPiece(x, z, a, b) - hw);
    }
    return best;
  };
  /** The nearest other road at (x, z): its width, whether it is a major road, and sin of the crossing angle. */
  near.info = (x, z, skip, tx, tz) => {
    let best = Infinity, out = null;
    for (const [ri, a, b, hw, r] of cells.get(Math.floor(x / C) * 100003 + Math.floor(z / C)) ?? []) {
      if (ri === skip) continue;
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, d = toPiece(x, z, a, b) - hw;
      if (d < best) { best = d; out = { w: r.w, major: MAJOR.test(r.kind), sin: Math.abs(tx * dz / l - tz * dx / l) }; }
    }
    return out;
  };
  return near;
}

/** Building footprints in 20 m cells, so footpaths can stop at a wall. */
function buildingGrid(buildings) {
  const C = 20, cells = new Map();
  for (const b of buildings) {
    const xs = b.pts.map(p => p[0]), zs = b.pts.map(p => p[1]);
    for (let x = Math.floor(Math.min(...xs) / C); x <= Math.floor(Math.max(...xs) / C); x++)
      for (let z = Math.floor(Math.min(...zs) / C); z <= Math.floor(Math.max(...zs) / C); z++) { const k = x * 100003 + z; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(b.pts); }
  }
  return (x, z) => (cells.get(Math.floor(x / C) * 100003 + Math.floor(z / C)) ?? []).some(p => insideOutline(x, z, p));
}

class Out {
  constructor() { this.p = []; this.c = []; this.r = []; this.j = []; this.i = []; }
  // junc: [distance along the road to the nearest zebra-worthy junction edge (negative inside it), side:
  // +1 approaching it in the +along direction, -1 approaching against it]. 99 = no junction near.
  vert(x, y, z, col, across, along, mark, kind, hw, junc = [99, 1]) {
    this.p.push(x, y, z); this.c.push(col.r, col.g, col.b); this.r.push(across, along, mark, kind * 100 + hw);
    this.j.push(junc[0], junc[1]);
    return this.p.length / 3 - 1;
  }
  /** Quad a-b-c-d (vertex indices), wound to face `up`-ward or along a given direction (checked on positions). */
  quad(a, b, c, d, facing) {
    const P = k => [this.p[k * 3], this.p[k * 3 + 1], this.p[k * 3 + 2]];
    const A = P(a), B = P(b), C = P(c);
    const n = [(B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]), (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]), (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])];
    if (n[0] * facing[0] + n[1] * facing[1] + n[2] * facing[2] < 0) this.i.push(a, c, b, a, d, c); else this.i.push(a, b, c, a, c, d);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aRoad', new THREE.Float32BufferAttribute(this.r, 4));
    g.setAttribute('aRoadJ', new THREE.Float32BufferAttribute(this.j, 2));
    g.setIndex(this.i);
    g.computeVertexNormals(); g.computeBoundingSphere();
    return g;
  }
}

function roadMaterial(noise) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.customProgramCacheKey = () => 'roads2';
  m.onBeforeCompile = sh => {
    sh.uniforms.uNoise = { value: noise };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aRoad; attribute vec2 aRoadJ; varying vec4 vRoad; varying vec2 vRoadJ; varying vec2 vXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad = aRoad; vRoadJ = aRoadJ; vXZ = (modelMatrix * vec4(position, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vRoad; varying vec2 vRoadJ; varying vec2 vXZ; uniform sampler2D uNoise;')
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float across = vRoad.x, along = vRoad.y;
  // mark packs paint on/off plus 2*shoulderCode (run 269): 1 left, 2 right,
  // 3 both, 4 none. laneHalf is the lane area half-width inside the paved
  // shoulders; ac measures across from the lane-area centre, which shifts
  // toward the non-shoulder side on a one-shoulder carriageway.
  float shCode = floor(vRoad.z / 2.0 + 0.01), mark = vRoad.z - shCode * 2.0;
  float kind = floor(vRoad.w / 100.0 + 0.01), hw = vRoad.w - kind * 100.0, aa = abs(across);
  float shL = (shCode == 1.0 || shCode == 3.0) ? 1.5 : 0.0;
  float shR = (shCode == 2.0 || shCode == 3.0) ? 1.5 : 0.0;
  float laneHalf = hw - (shL + shR) * 0.5;
  float ac = across - (shL - shR) * 0.5, aac = abs(ac);
  float jd = vRoadJ.x, jside = vRoadJ.y;   // metres to the nearest zebra junction edge; side of approach
  float n1 = texture2D(uNoise, vXZ * 0.37).r, n2 = texture2D(uNoise, vXZ * 2.3).g, n3 = texture2D(uNoise, vXZ * 0.045).b;
  vec3 c = diffuseColor.rgb;
  if (kind < 1.5) {
    // Asphalt: aggregate grain, broad tonal patching, darker wheel tracks.
    c *= 0.9 + 0.16 * n2;
    c *= mix(1.0, 0.82 + 0.3 * n3, 0.6);
    float lane = hw > 4.5 ? hw * 0.5 : hw;
    float laneOff = mod(across + hw, lane) - lane * 0.5;      // 0 at a lane centre
    float track = 1.0 - smoothstep(0.0, 0.5, abs(abs(laneOff) - 0.9));
    c *= 1.0 - 0.08 * track * (0.6 + 0.4 * n3);
    // Rectangular patch repairs aligned to the road, with tar seams round the fresh ones.
    vec2 cell = vec2(along / 6.0, across / 3.5), cf = fract(cell);
    float ph = texelFetch(uNoise, ivec2(mod(floor(cell) * vec2(37.0, 91.0), 256.0)), 0).g;
    float patchM = step(0.8, ph), oldPatch = step(0.68, ph) * (1.0 - patchM);
    float edgeD = min(min(cf.x, 1.0 - cf.x) * 6.0, min(cf.y, 1.0 - cf.y) * 3.5);
    c *= 1.0 - 0.16 * patchM + 0.07 * oldPatch;
    c *= 1.0 - 0.35 * patchM * (1.0 - smoothstep(0.02, 0.1, edgeD));
    // Cracks: thin dark ridges along an iso-line of the mid noise, plus a fainter sealed set.
    float cr = texture2D(uNoise, vXZ * 0.13).r;
    float crack = (1.0 - smoothstep(0.0, 0.03, abs(cr - 0.5))) * smoothstep(0.35, 0.6, n1);
    c *= 1.0 - 0.28 * crack;
    // Oil and coolant stains pooled in the lane centres, blotchy along the road.
    float oil = (1.0 - smoothstep(0.15, 0.8, abs(laneOff))) * smoothstep(0.52, 0.78, n1 * 0.6 + n3 * 0.4);
    c = mix(c, vec3(0.045, 0.045, 0.055), oil * 0.45);
    // Dust and mud washed in from the edges, heaviest where tyres track it out of a junction.
    float jDust = jd < 20.0 ? exp(-max(jd, 0.0) * 0.16) : 0.0;
    float dust = smoothstep(hw - 1.3, hw, aa) * (0.22 + 0.3 * n1) * (1.0 + 0.9 * jDust);
    c = mix(c, mix(vec3(0.55, 0.47, 0.38), vec3(0.42, 0.33, 0.24), jDust), min(dust, 0.75));
    // Paint, eroded by noise at its edges so markings look worn rather than printed.
    float wear = 0.5 + 0.5 * smoothstep(0.2, 0.65, n2 * 0.7 + n1 * 0.3);
    float rag = (n2 - 0.5) * 0.07;
    if (kind > 0.5) {
      float paint = (1.0 - smoothstep(0.045, 0.1, aac + rag)) * step(fract(along / 9.0), 0.33);
      if (hw > 4.0 || shCode > 0.5) paint += 1.0 - smoothstep(0.045, 0.1, abs(aac - (laneHalf - (shCode > 0.5 ? 0.15 : 0.4))) + rag);
      // Lane paint gives way to the crossing and stop line at a zebra junction.
      paint *= smoothstep(5.3, 6.4, jd);
      c = mix(c, vec3(0.86, 0.85, 0.8), min(paint, 1.0) * mark * wear);
    }
    // Zebra crossing 1.5-4.5 m before the junction edge and a stop line on the approach half
    // (traffic keeps left: the approach half flips with the side the junction is approached from).
    if (jd < 6.0) {
      float band = smoothstep(1.35, 1.6, jd) * (1.0 - smoothstep(4.35, 4.6, jd));
      float stripe = 1.0 - smoothstep(0.5, 0.62, fract(across / 0.95 + 0.5) + rag * 2.0);
      float zebra = band * stripe * (1.0 - smoothstep(hw - 0.55, hw - 0.3, aa));
      float stop = smoothstep(4.8, 4.92, jd) * (1.0 - smoothstep(5.18, 5.3, jd))
        * step(0.0, across * jside) * (1.0 - smoothstep(hw - 0.55, hw - 0.3, aa));
      c = mix(c, vec3(0.88, 0.87, 0.82), max(zebra, stop) * wear * 0.92);
    }
  } else if (kind > 5.5) {
    // Concrete carriageway (OSM surface=concrete, run 250): pale slabs with
    // sawn joints across every 4.5 m, tyre polish, worn lane paint on the
    // wide ones. Not asphalt patches/cracks/oil.
    vec2 bay = vec2(floor(along / 4.5), floor(across / 3.5));
    float bt = texelFetch(uNoise, ivec2(mod(bay * vec2(53.0, 149.0), 256.0)), 0).r;
    c *= (0.92 + 0.12 * bt) * (0.96 + 0.07 * n2);
    float lane = hw > 4.5 ? hw * 0.5 : hw;
    float laneOff = mod(across + hw, lane) - lane * 0.5;
    float track = 1.0 - smoothstep(0.0, 0.5, abs(abs(laneOff) - 0.9));
    c *= 1.0 - 0.07 * track * (0.6 + 0.4 * n3);
    float joint = min(step(fract(along / 4.5), 0.01) + step(fract(across / 3.5), 0.012), 1.0);
    c *= 1.0 - 0.28 * joint;
    c = mix(c, vec3(0.55, 0.47, 0.38), smoothstep(hw - 1.0, hw, aa) * (0.15 + 0.25 * n1));
    float wear = 0.5 + 0.5 * smoothstep(0.2, 0.65, n2 * 0.7 + n1 * 0.3);
    float rag = (n2 - 0.5) * 0.07;
    if (hw >= 3.4) {
      float paint = (1.0 - smoothstep(0.045, 0.1, aac + rag)) * step(fract(along / 9.0), 0.33);
      if (hw > 4.0 || shCode > 0.5) paint += 1.0 - smoothstep(0.045, 0.1, abs(aac - (laneHalf - (shCode > 0.5 ? 0.15 : 0.4))) + rag);
      c = mix(c, vec3(0.86, 0.85, 0.8), min(paint, 1.0) * mark * wear);
    }
  } else if (kind < 2.5) {
    // Campus drive: concrete bays, each poured a slightly different tone, sawn joints every 4.5 m
    // and down the middle, tyre-polished wheel lines and dirt creeping in from the edges.
    vec2 bay = vec2(floor(along / 4.5), step(0.0, across));
    float bt = texelFetch(uNoise, ivec2(mod(bay * vec2(53.0, 149.0), 256.0)), 0).r;
    c *= (0.9 + 0.14 * bt) * (0.95 + 0.08 * n2);
    float polish = 1.0 - smoothstep(0.0, 0.5, abs(aa - 0.85));
    c *= 1.0 - 0.11 * polish * (0.55 + 0.45 * n3);
    float drip = (1.0 - smoothstep(0.05, 0.35, aa)) * smoothstep(0.55, 0.8, n1);
    c = mix(c, vec3(0.08, 0.08, 0.085), drip * 0.35);
    float j = step(fract(along / 4.5), 0.008) + step(aa, 0.012);
    float joint = min(j, 1.0) * mark;
    c *= 1.0 - 0.3 * joint;
    c = mix(c, vec3(0.2, 0.3, 0.14), joint * smoothstep(0.6, 0.85, n1) * 0.5);   // weeds in the joints
    c = mix(c, vec3(0.5, 0.43, 0.34), smoothstep(hw - 0.8, hw, aa) * (0.18 + 0.3 * n1));
  } else if (kind < 3.5 || kind > 4.5) {
    // Interlocking pavers: 20 x 10 cm in a running bond (footways), 30 cm squares (footpaths), dark joints.
    // A few pavers are darker replacements or pale new ones; moss greens the joints in the damp patches.
    vec2 g = kind < 3.5 ? vec2(along / 0.2 + 0.5 * mod(floor(across / 0.1), 2.0), across / 0.1) : vec2(along, across) / 0.3;
    vec2 f = fract(g);
    float joint = min(step(f.x, 0.06) + step(f.y, 0.08), 1.0);
    vec4 tone = texelFetch(uNoise, ivec2(mod(floor(g), 256.0)), 0);
    float rep = step(0.94, tone.r) * -0.3 + step(tone.r, 0.05) * 0.16;
    c *= (0.88 + 0.18 * tone.r + rep) * (1.0 - 0.25 * joint);
    float moss = joint * smoothstep(0.5, 0.8, n3 * 0.6 + tone.g * 0.4);
    c = mix(c, vec3(0.16, 0.27, 0.12), moss * 0.55);
    c = mix(c, vec3(0.52, 0.45, 0.36), smoothstep(0.62, 0.85, n1) * 0.18);       // dust settled on top
    if (kind > 4.5) c = mix(c, vec3(0.45, 0.39, 0.3), smoothstep(1.1, 1.9, aa - hw) * (0.15 + 0.25 * n1));
  } else {
    // Kerb stones in alternating black and yellow 1 m bands, paint chipped back to concrete
    // and splashed with road dirt.
    float band = step(0.5, fract(along + (n2 - 0.5) * 0.09));
    c = mix(vec3(0.07, 0.07, 0.07), vec3(0.78, 0.6, 0.1), band) * (0.85 + 0.2 * n2);
    float chip = smoothstep(0.66, 0.8, n1 * 0.55 + n2 * 0.45);
    c = mix(c, vec3(0.56, 0.54, 0.5), chip * 0.8);
    c = mix(c, vec3(0.4, 0.33, 0.26), smoothstep(0.55, 0.85, n3) * 0.25);
  }
  diffuseColor.rgb = c;
}`);
  };
  return m;
}

/**
 * Hosur Road median concrete barrier (run 174): continuous between the
 * trunk carriageways, gaps only at the real Hewlett Packard Avenue break
 * and the Beratena station-end turnaround (see median.js for the
 * satellite/OSM evidence). Merged boxes, one collision prism per ~12 m,
 * so neither the player nor a racing mate can cut across the median
 * anywhere else.
 */
function buildMedian(world, heightAt, phys) {
  const { runs } = medianSegments(world);
  if (!runs.length) return null;
  const p = [], n = [], c = [];
  const concrete = new THREE.Color('#9a968e'), top = new THREE.Color('#b0aca2');
  const quad = (a, b, cc, d, nx, ny, nz, col) => {
    for (const v of [a, b, cc, a, cc, d]) { p.push(...v); n.push(nx, ny, nz); c.push(col.r, col.g, col.b); }
  };
  for (const run of runs) {
    for (let i = 1; i < run.length; i++) {
      const a = run[i - 1], b = run[i];
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
      const px = -dz / l * 0.35, pz = dx / l * 0.35;   // half-width 0.35 m
      const ya = heightAt(a.x, a.z), yb = heightAt(b.x, b.z);
      const A = [a.x + px, ya - 0.15, a.z + pz], B = [b.x + px, yb - 0.15, b.z + pz];
      const C = [b.x - px, yb - 0.15, b.z - pz], D = [a.x - px, ya - 0.15, a.z - pz];
      const A2 = [A[0], ya + 0.95, A[2]], B2 = [B[0], yb + 0.95, B[2]];
      const C2 = [C[0], yb + 0.95, C[2]], D2 = [D[0], ya + 0.95, D[2]];
      quad(A, B, B2, A2, px / 0.35, 0, pz / 0.35, concrete);
      quad(C, D, D2, C2, -px / 0.35, 0, -pz / 0.35, concrete);
      quad(A2, B2, C2, D2, 0, 1, 0, top);
      if (phys && i % 2 === 1) {
        const q = run[Math.min(i + 1, run.length - 1)];
        const gy = Math.min(ya, yb, heightAt(q.x, q.z));
        phys.push([[[a.x + px, a.z + pz], [q.x + px, q.z + pz], [q.x - px, q.z - pz], [a.x - px, a.z - pz]], gy - 0.2, gy + 0.95]);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, detailMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }),
    { key: 'median', mode: 'concrete', grain: 0.15, scale: 0.7, bump: 0.5, env: 0.06 }));
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = 'hosurMedian';
  return mesh;
}

/** Road surfaces, kerbs and footpaths as one group; street parts are added when their kit arrives. */
export function buildRoads(world, heightAt, noise, phys) {
  const group = new THREE.Group(); group.name = 'roads';
  const all = world.roads.filter(r => r.pts.length > 1 && !/motorway/.test(r.kind));
  const cars = all.filter(r => !/footway|path|steps|cycleway/.test(r.kind) && !r.unpaved && r.kind !== 'track');
  const near = roadGrid(cars), wall = buildingGrid(world.buildings);
  // Orphan fragments: short (<16 m) roads whose both ends stop >4 m short of every other
  // carriageway/footway edge are OSM leftovers (EC: 8 m residential bits at (204,-678) and
  // (197,-648) inside buildings, service stubs at (101,-289)/(64,-429); RR: 4 m residential
  // at (-201,-403)) -- drawn, they are road stubs to nowhere. Cul-de-sacs and driveways have
  // one connected end and are kept.
  const nearAll = roadGrid(all);
  const roadLen = r => r.pts.reduce((a, q, i) => i ? a + Math.hypot(q[0] - r.pts[i - 1][0], q[1] - r.pts[i - 1][1]) : 0, 0);
  const orphan = new Set(all.filter((r, i) => roadLen(r) < 16
    && nearAll(r.pts[0][0], r.pts[0][1], i) > 4
    && nearAll(r.pts[r.pts.length - 1][0], r.pts[r.pts.length - 1][1], i) > 4));
  const surf = new Out(), raised = new Out();
  const RANK = { footway: 0, path: 0, cycleway: 0, service: 2, living_street: 2, residential: 3, unclassified: 3 };
  const parts = [];                     // [name, x, y, z, rx, rz, tx, tz, scaleX]
  all.forEach(r => {
    if (r.unpaved || r.kind === 'track' || r.kind === 'steps' || orphan.has(r)) return;
    const ri = cars.indexOf(r), foot = ri < 0;
    // Motorway paints as major (run 269): MAJOR excludes it so hasPavements
    // never invents footpaths along NICE Road, but that also left the
    // asphalt EC motorway with no lane paint at all.
    const kind = foot ? KIND.footway : r.surface === 'concrete' ? KIND.concrete : r.campus ? KIND.campus : (MAJOR.test(r.kind) || /^motorway/.test(r.kind)) ? KIND.major : KIND.minor;
    const col = new THREE.Color(foot ? PAL.footway : r.surface === 'concrete' ? PAL.concreteRoad : r.campus ? PAL.campusRoad : PAL.asphalt);
    const hw = r.w / 2, S = resample(r.pts), lift = 0.035 + (RANK[r.kind] ?? 5) * 0.004 + (ri >= 0 ? (ri % 5) * 0.0015 : 0);
    const cols = Math.max(1, Math.ceil(r.w / 3.5));
    const total = S[S.length - 1].s;
    // Junctions worth a zebra crossing: where this carriageway crosses a major road (from a side
    // street) or a comparably big road crosses it. Each is an interval of `s` inside the junction;
    // the shader paints the crossing and stop line at fixed distances before either edge, using the
    // per-vertex distance to the nearest edge (affine in s, so 2 m sections still place it exactly).
    const juncs = [];
    const dn = ri >= 0 ? S.map(p => near(p.x, p.z, ri)) : null;
    // Zebra-worthy junctions only where the crossing will read straight: the shader paints the
    // band at a fixed distance-to-junction-edge along this road, so on a curve the band and
    // stripes fan/warp with the ribbon, on a wide dual carriageway they stretch across the
    // median, at a shallow merge they skew, and near a road end they hang off the stub. Those
    // were the warped zebras. Require a near-square crossing of a comparably big road, a
    // straight approach (tangent turn < ~23 degrees across the junction), room for the full
    // crossing + stop line before either road end, and a single-carriageway width.
    if (dn && kind <= KIND.major && !/^motorway/.test(r.kind) && total > 30 && hw >= 2.6 && hw <= 6.2) {
      for (let i = 0; i < S.length;) {
        if (dn[i] >= 0.6) { i++; continue; }
        let j = i; while (j + 1 < S.length && dn[j + 1] < 0.6) j++;
        const s0 = i === 0 ? -2 : S[i - 1].s + (dn[i - 1] - 0.6) / Math.max(1e-6, dn[i - 1] - dn[i]) * (S[i].s - S[i - 1].s);
        const s1 = j === S.length - 1 ? total + 2 : S[j].s + (0.6 - dn[j]) / Math.max(1e-6, dn[j + 1] - dn[j]) * (S[j + 1].s - S[j].s);
        const mid = S[(i + j) >> 1], info = near.info(mid.x, mid.z, ri, mid.tx, mid.tz);
        const len = s1 - s0;
        const straight = S[i].tx * S[j].tx + S[i].tz * S[j].tz > 0.92;
        if (info && len >= 3.5 && len <= 19 && info.sin > 0.5 && straight
          && s0 > 9 && s1 < total - 9
          && (kind === KIND.major ? info.major || info.w >= 6 : info.major)) juncs.push([s0, s1]);
        i = j + 1;
      }
    }
    const juncAt = s => {
      let best = 99, side = 1;
      for (const [s0, s1] of juncs) {
        const d = s < s0 ? s0 - s : s > s1 ? s - s1 : -Math.min(s - s0, s1 - s);
        if (Math.abs(d) < Math.abs(best)) { best = d; side = s <= (s0 + s1) / 2 ? 1 : -1; }
      }
      return [best, side];
    };
    // Surface: a ribbon `cols` quads wide, every vertex on the terrain.
    let prev = null;
    for (let pi = 0; pi < S.length; pi++) {
      const p = S[pi];
      const rx = p.tz, rz = -p.tx;      // to the right of the direction of travel
      const mark = ((dn && dn[pi] < 0.6) || p.s < 4 || total - p.s < 4 ? 0 : lanePaint(r)) + 2 * shoulderCode(r);
      const junc = juncs.length ? juncAt(p.s) : undefined;
      const row = [];
      for (let k = 0; k <= cols; k++) {
        const a = -hw + (2 * hw * k) / cols, x = p.x + rx * a, z = p.z + rz * a;
        row.push(surf.vert(x, heightAt(x, z) + lift, z, col, a, p.s, mark, kind, hw, junc));
      }
      if (prev) for (let k = 0; k < cols; k++) surf.quad(prev[k], prev[k + 1], row[k + 1], row[k], [0, 1, 0]);
      prev = row;
    }
    if (foot) return;
    // Kerbs and footpaths along the main roads, broken where another road joins and where a building stands.
    if (hasPavements(r)) for (const side of [-1, 1]) {
      let last = null;
      for (const p of S) {
        const rx = p.tz * side, rz = -p.tx * side;
        const at = d => [p.x + rx * d, p.z + rz * d];
        const [kx, kz] = at(hw + KERB_W / 2), [fx, fz] = at(hw + KERB_W + PATH_W * 0.6);
        const ok = near(kx, kz, ri) > 0.3 && near(fx, fz, ri) > 0.3 && !wall(fx, fz);
        if (!ok) { last = null; continue; }
        const y = d => { const [x, z] = at(d); return heightAt(x, z) + lift; };
        const v = (d, h, k) => { const [x, z] = at(d); return raised.vert(x, y(d) + h, z, k === KIND.footpath ? PAVER : col, side * d, p.s, 1, k, hw); };
        const row = {
          k0: v(hw, 0, KIND.kerb), k1: v(hw, KERB_H, KIND.kerb), k2: v(hw + KERB_W, KERB_H, KIND.kerb),
          f0: v(hw + KERB_W, KERB_H, KIND.footpath), f1: v(hw + KERB_W + PATH_W, KERB_H, KIND.footpath), f2: v(hw + KERB_W + PATH_W, -0.05, KIND.footpath),
        };
        if (last) {
          raised.quad(last.k0, row.k0, row.k1, last.k1, [-rx, 0, -rz]);   // kerb face toward the road
          raised.quad(last.k1, row.k1, row.k2, last.k2, [0, 1, 0]);       // kerb top
          raised.quad(last.f0, row.f0, row.f1, last.f1, [0, 1, 0]);       // footpath
          raised.quad(last.f1, row.f1, row.f2, last.f2, [rx, 0, rz]);     // footpath's outer edge
        }
        last = row;
      }
    }
    // Manholes down the bigger roads, speed breakers near the ends of side streets where they meet another road.
    if ((kind === KIND.major && !/^motorway/.test(r.kind)) || r.kind === 'residential') {
      for (let s = 25; s < S[S.length - 1].s - 10; s += 55) {
        const p = S[Math.round(s / STEP)] ?? S[S.length - 1];
        if (!p || near(p.x, p.z, ri) < 2) continue;
        const off = (((s * 7) % 3) - 1) * hw * 0.35, x = p.x + p.tz * off, z = p.z - p.tx * off;
        parts.push(['manholeFrame', x, heightAt(x, z) + lift, z, p.tz, -p.tx, p.tx, p.tz, 1], ['manholeLid', x, heightAt(x, z) + lift, z, p.tz, -p.tx, p.tx, p.tz, 1]);
      }
    }
    if (!r.campus && SIDE.test(r.kind) && r.w >= 3.5 && S[S.length - 1].s > 40) {
      for (const end of [0, 1]) {
        const tip = end ? S[S.length - 1] : S[0];
        if (near(tip.x, tip.z, ri) > 1.5) continue;        // a dead end: nobody puts a breaker there
        const p = S[end ? Math.max(0, S.length - 1 - Math.round(14 / STEP)) : Math.round(14 / STEP)];
        for (const name of ['humpYellow', 'humpBlack']) parts.push([name, p.x, heightAt(p.x, p.z) + lift, p.z, p.tz, -p.tx, p.tx, p.tz, r.w]);
      }
    }
  });
  // Paved aprons at the two real median gaps (run 180): asphalt across the
  // strip between carriageway edges, subdivided to follow the terrain and
  // lifted just under the carriageway/connector ribbons it overlaps.
  for (const a of medianAprons(world)) {
    const col = new THREE.Color(PAL.asphalt), hw = a.across / 2;
    const na = Math.max(1, Math.ceil(a.along / 2)), nc = Math.max(1, Math.ceil(a.across / 2));
    const rows = [];
    for (let i = 0; i <= na; i++) {
      const u = -a.along / 2 + a.along * i / na, row = [];
      for (let j = 0; j <= nc; j++) {
        const v = -hw + a.across * j / nc;
        const x = a.x + a.tx * u - a.tz * v, z = a.z + a.tz * u + a.tx * v;
        row.push(surf.vert(x, heightAt(x, z) + 0.045, z, col, v, u, 0, KIND.minor, hw));
      }
      rows.push(row);
    }
    for (let i = 1; i < rows.length; i++)
      for (let j = 0; j < nc; j++)
        surf.quad(rows[i - 1][j], rows[i - 1][j + 1], rows[i][j + 1], rows[i][j], [0, 1, 0]);
  }
  const median = buildMedian(world, heightAt, phys);
  if (median) group.add(median);
  const mat = roadMaterial(noise);
  for (const [o, name] of [[surf, 'roadSurface'], [raised, 'kerbs']]) {
    if (!o.p.length) continue;
    const mesh = new THREE.Mesh(o.geometry(), mat); mesh.receiveShadow = true; mesh.name = name;
    group.add(mesh);
  }
  new GLTFLoader().loadAsync(asset('models/street.glb')).then(g => {
    const kit = readKit(g.scene), p = [], n = [], c = [];
    for (const [name, x, y, z, rx, rz, tx, tz, sx] of parts) {
      const part = kit[name]; if (!part) continue;
      for (let i = 0; i < part.pos.length; i += 3) {
        const lx = part.pos[i] * sx, ly = part.pos[i + 1], lz = part.pos[i + 2];
        p.push(x + rx * lx + tx * lz, y + ly, z + rz * lx + tz * lz);
        const nx = part.nrm[i] / sx, ny = part.nrm[i + 1], nz = part.nrm[i + 2], l = Math.hypot(nx, ny, nz) || 1;
        n.push((rx * nx + tx * nz) / l, ny / l, (rz * nx + tz * nz) / l);
        c.push(part.col[i], part.col[i + 1], part.col[i + 2]);
      }
    }
    if (!p.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, detailMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }),
      { key: 'street', mode: 'concrete', grain: 0.15, scale: 0.7, bump: 0.5, env: 0.06 }));
    mesh.receiveShadow = true; mesh.name = 'streetParts';
    group.add(mesh);
  }, err => console.warn('street kit:', err?.message ?? err));
  return group;
}
