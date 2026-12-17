import * as THREE from 'three';
import { modelPiece } from './models.js';
import { detailMaterial } from './surface.js';

// A student is a jointed body: hips, knees, ankles, shoulders, elbows. The walker is still one capsule.
// Clothes, build and gender change the silhouette; the crowd uses the same proportions and the same gait.

export const LOOKS = {
  skin: ['#f1c9a5', '#d9a47a', '#b97c55', '#8d5a3b', '#5f3b26'],
  hair: ['#1a1412', '#3a2a20', '#5a3d28', '#8a8a8a', '#c4a574'],
  shirt: ['#f2efe8', '#1f4e9c', '#7a2433', '#1d1d20', '#5d6b3a', '#d8a63a', '#c4673f', '#6b3f73'],
  pants: ['#2f3e5c', '#1c1c1f', '#a8946c', '#6b6b6e', '#e9e4da', '#3f3f46'],
};

export const DEFAULT_LOOK = {
  skin: 1, hair: 0, shirt: 1, pants: 0,
  gender: 'male', body: 'average', top: 'shirt', fit: 'straight',
  bag: 'pack', hairStyle: 'short', beard: false, glasses: false,
};

/** Old saves stored bag as a boolean. Missing fields take the defaults. */
export function normalizeLook(look) {
  const bag = look?.bag === false || look?.bag === 'none' ? 'none'
    : look?.bag === 'side' || look?.bag === 'purse' || look?.bag === 'pack' ? look.bag
      : 'pack';
  return {
    ...DEFAULT_LOOK, ...look, bag,
    gender: look?.gender === 'female' ? 'female' : 'male',
    body: ['slim', 'average', 'broad', 'heavy'].includes(look?.body) ? look.body : 'average',
    top: look?.top === 'hoodie' ? 'hoodie' : 'shirt',
    fit: ['cargo', 'baggy', 'straight'].includes(look?.fit) ? look.fit : 'straight',
    hairStyle: ['long', 'tied', 'short'].includes(look?.hairStyle) ? look.hairStyle : 'short',
    beard: !!look?.beard, glasses: !!look?.glasses,
  };
}

/** Proportions in metres. Bone lengths stay human; build and gender change width, hips and height. */
export function metricsOf(look) {
  const L = normalizeLook(look);
  const female = L.gender === 'female';
  const b = { slim: 0.88, average: 1, broad: 1.12, heavy: 1.26 }[L.body];
  const tall = (female ? 0.95 : 1) * (L.body === 'heavy' ? 0.97 : 1);
  const shoulder = (female ? 0.86 : 1) * b;
  const hip = (female ? 1.16 : 1) * (L.body === 'slim' ? 0.94 : b);
  return {
    tall, body: b, shoulder, hip,
    deep: (female ? 0.9 : 1.02) * (L.body === 'heavy' ? 1.12 : 1),
    hipY: 0.92 * tall,
    thigh: 0.44 * tall,
    shin: 0.42 * tall,
    arm: 0.28 * tall,
    fore: 0.28 * tall,
    head: 0.64 * tall,
    shoulderY: 0.52 * tall,
    shoulderX: 0.27 * shoulder,
    hipX: 0.11 * hip,
    female,
  };
}

/**
 * Gait in joint angles (radians, X). Foot angle cancels the chain so the sole stays level on the ground
 * while the leg is planted, and relaxes while it swings through.
 */
/**
 * opts (all optional, backward compatible): sneak, wade, aim (0..1), shoulder (+-1), strafe (-1..1, + = moving
 * to the student's right), back (0..1 backpedalling), act + actT (seconds into it) + actAmt (0..1 envelope),
 * held ('cup'|'plate'|'phone') + heldAmt, vaultP (0..1 through a vault/mantle), headYaw/headPitch (radians,
 * +pitch = look down). Extra returned fields: armZL/armZR, thighZL/thighZR, torsoY, headX, headZ, hipDrop.
 */
export function limbPose(phase, gait, kind, crouch = 0, wave = 0, t = 0, opts = null) {
  const o = opts || {};
  const clamp01 = v => Math.max(0, Math.min(1, v || 0));
  const mix = (a, b, k) => a + (b - a) * k;
  const sw = Math.sin(phase);
  const back = clamp01(o.back), strafe = Math.max(-1, Math.min(1, o.strafe || 0));
  const amp = (0.22 + 0.5 * (gait || 0)) * (1 - Math.abs(strafe) * 0.45);
  const moving = (gait || 0) > 0.02 && !kind;
  let thighL = 0.04, kneeL = 0.16, thighR = 0.04, kneeR = 0.16;
  let armL = 0.06, elbowL = 0.22, armR = 0.06, elbowR = 0.22;
  let torsoX = 0.04, torsoZ = 0, torsoY = 0, headY = 0, headX = 0, headZ = 0;
  let armZL = 0, armZR = 0, thighZL = 0.04, thighZR = -0.04, hipDrop = 0;
  if (moving) {
    // Backpedalling reverses the swing and knee timing instead of moonwalking; strafing spreads the legs
    // sideways and shortens the fore-aft swing.
    const dir = 1 - 2 * back, s = sw * dir;
    thighL = s * amp; thighR = -s * amp;
    kneeL = 0.14 + Math.max(0, s) * amp * 1.2;
    kneeR = 0.14 + Math.max(0, -s) * amp * 1.2;
    armL = -s * amp * 0.85; armR = s * amp * 0.85;
    elbowL = 0.2 + Math.max(0, -s) * 0.5;
    elbowR = 0.2 + Math.max(0, s) * 0.5;
    torsoX = (0.04 + gait * 0.12) * (1 - back * 0.7) - back * 0.03;
    torsoZ = -sw * 0.07 + strafe * 0.09;
    torsoY = strafe * 0.14;
    thighZL = 0.04 + strafe * (0.16 + 0.22 * Math.max(0, sw));
    thighZR = -0.04 + strafe * (0.16 + 0.22 * Math.max(0, -sw));
  }
  if (kind === 'air') {
    thighL = -0.5; kneeL = 0.9; thighR = 0.28; kneeR = 0.4;
    armL = armR = -0.75; elbowL = elbowR = 0.5; torsoX = 0.12;
  }
  if (kind === 'sit') {
    thighL = thighR = -1.32; kneeL = kneeR = 1.48;
    armL = armR = -0.4; elbowL = elbowR = 0.75; torsoX = 0.1;
  }
  if (kind === 'sport') {
    thighL = thighR = -1.2; kneeL = kneeR = 1.25;
    armL = armR = -1.25; elbowL = elbowR = 0.42; torsoX = 0.5;
  }
  if (kind === 'bike') {
    thighL = thighR = -1.12; kneeL = kneeR = 1.18;
    armL = armR = -1.15; elbowL = elbowR = 0.38; torsoX = 0.34;
  }
  if (kind === 'classic') {
    thighL = thighR = -1.02; kneeL = kneeR = 1.12;
    armL = armR = -0.72; elbowL = elbowR = 0.55; torsoX = 0.14;
  }
  if (kind === 'scooter') {
    thighL = thighR = -1.32; kneeL = kneeR = 1.55;
    armL = armR = -0.82; elbowL = elbowR = 0.32; torsoX = 0.08;
  }
  if (kind === 'cycle') {
    thighL = thighR = -1.08;
    kneeL = 1.12 + Math.sin(phase) * 0.4;
    kneeR = 1.12 - Math.sin(phase) * 0.4;
    armL = armR = -1.02; elbowL = elbowR = 0.28; torsoX = 0.26;
  }
  if (kind === 'swim') { // prone freestyle: alternating reach-and-pull, flutter kick, head up out of the water
    const a = phase;
    torsoX = 1.18; headX = -0.85; hipDrop = 0.1;
    armL = -1.7 + Math.sin(a) * 1.45; elbowL = -0.35 - Math.max(0, Math.cos(a)) * 0.8;
    armR = -1.7 + Math.sin(a + Math.PI) * 1.45; elbowR = -0.35 - Math.max(0, Math.cos(a + Math.PI)) * 0.8;
    armZL = 0.25 + Math.max(0, Math.sin(a)) * 0.3; armZR = -0.25 - Math.max(0, Math.sin(a + Math.PI)) * 0.3;
    thighL = 0.12 + Math.sin(a * 2) * 0.34; thighR = 0.12 - Math.sin(a * 2) * 0.34;
    kneeL = 0.35 + Math.max(0, -Math.sin(a * 2)) * 0.4; kneeR = 0.35 + Math.max(0, Math.sin(a * 2)) * 0.4;
    torsoZ = Math.sin(a) * 0.16;
  }
  if (kind === 'vault' || kind === 'mantle') { // hand(s) planted on the obstacle, legs tucked through / knees driving up
    const p = clamp01(o.vaultP ?? 0.5), tuck = Math.sin(p * Math.PI);
    torsoX = kind === 'vault' ? 0.55 + tuck * 0.25 : 0.72 - p * 0.3;
    headX = -0.3;
    armR = -1.05; elbowR = -0.18; armZR = -0.12;
    if (kind === 'mantle') { armL = -1.05; elbowL = -0.22; armZL = 0.12; }
    else { armL = 0.55 - tuck * 0.3; elbowL = -0.5; armZL = 0.5; }
    thighL = -0.35 - tuck * 0.85; kneeL = 0.5 + tuck * 1.15;
    thighR = kind === 'vault' ? 0.45 - p * 0.9 : -0.9 + p * 0.75;
    kneeR = kind === 'vault' ? 0.35 + tuck * 0.5 : 1.5 - p * 0.9;
    thighZL = 0.22 * tuck; thighZR = -0.22 * tuck;
    hipDrop = tuck * 0.12;
  }
  const sneak = clamp01(o.sneak);
  if (sneak > 0.01 && !kind) { // deep, quiet crouch: hips down, chest forward, head up, arms back for balance
    thighL -= sneak * 0.62; thighR -= sneak * 0.62;
    kneeL += sneak * 1.05; kneeR += sneak * 1.05;
    torsoX += sneak * 0.46; headX -= sneak * 0.34;
    armL += sneak * 0.28; armR += sneak * 0.28;
    armZL += sneak * 0.22; armZR -= sneak * 0.22;
    hipDrop += sneak * 0.36;
  }
  if (crouch > 0.01 && !kind) {
    thighL -= crouch * 0.55; thighR -= crouch * 0.55;
    kneeL += crouch * 0.95; kneeR += crouch * 0.95;
    torsoX += crouch * 0.4;
    armL -= crouch * 0.35; armR -= crouch * 0.35;
  }
  const wade = clamp01(o.wade);
  if (wade > 0.01 && !kind) { // arms out for balance, knees lifted against the drag
    armZL += wade * 0.55; armZR -= wade * 0.55;
    armL = mix(armL, -0.35, wade * 0.6); armR = mix(armR, -0.35, wade * 0.6);
    kneeL += wade * 0.3; kneeR += wade * 0.3; torsoX += wade * 0.08;
  }
  const aim = clamp01(o.aim);
  if (aim > 0.01 && !kind) { // shoulder-camera stance: lead arm pointing, support hand under it, chest bladed
    const sh = (o.shoulder ?? 1) < 0 ? -1 : 1;
    armR = mix(armR, -1.38, aim); elbowR = mix(elbowR, -0.22, aim); armZR = mix(armZR, -0.1 * sh, aim);
    armL = mix(armL, -0.98, aim); elbowL = mix(elbowL, -0.88, aim); armZL = mix(armZL, 0.28 * sh, aim);
    torsoY += aim * 0.22 * sh; torsoX += aim * 0.07; hipDrop += aim * 0.05;
  }
  // Carrying something in the right hand (cup / plate / phone) while walking or standing.
  const heldAmt = o.held ? clamp01(o.heldAmt ?? 1) : 0;
  if (heldAmt > 0.01 && !kind && aim < 0.5) {
    const k = heldAmt * (1 - aim * 2);
    armR = mix(armR, o.held === 'plate' ? -0.72 : -0.55, k);
    elbowR = mix(elbowR, o.held === 'plate' ? -1.32 : -1.22, k);
    if (o.held === 'plate') { armL = mix(armL, -0.62, k * 0.8); elbowL = mix(elbowL, -1.25, k * 0.8); }
  }
  // One-shot gestures, blended over idle/walk/sit by their envelope.
  const actAmt = o.act ? clamp01(o.actAmt ?? 1) : 0;
  if (actAmt > 0.01 && (!kind || kind === 'sit')) {
    const at = o.actT || 0, k = actAmt;
    const cyc = period => 0.5 - 0.5 * Math.cos((at / period) * Math.PI * 2);
    if (o.act === 'eat') {
      const c = cyc(1.15);
      armR = mix(armR, mix(-0.6, -1.02, c), k); elbowR = mix(elbowR, mix(-0.95, -2.3, c), k);
      armL = mix(armL, -0.68, k); elbowL = mix(elbowL, -1.28, k);
      headX += 0.2 * c * k;
    } else if (o.act === 'drink') {
      const c = cyc(1.7);
      armR = mix(armR, mix(-0.62, -1.28, c), k); elbowR = mix(elbowR, mix(-1.05, -2.38, c), k);
      headX -= 0.26 * c * k;
    } else if (o.act === 'talk') {
      const w1 = Math.sin(at * 5.1), w2 = Math.sin(at * 3.7 + 1.3);
      armR = mix(armR, -0.78 + w1 * 0.26, k); elbowR = mix(elbowR, -1.0 + w2 * 0.34, k);
      armL = mix(armL, -0.55 + w2 * 0.18, k); elbowL = mix(elbowL, -0.85 + w1 * 0.22, k);
      headY += Math.sin(at * 2.3) * 0.14 * k; headX += Math.sin(at * 4.3) * 0.05 * k;
      torsoY += Math.sin(at * 1.9) * 0.06 * k;
    } else if (o.act === 'phone') {
      armR = mix(armR, -0.44, k); elbowR = mix(elbowR, -1.52, k);
      armL = mix(armL, -0.16, k); elbowL = mix(elbowL, -0.68, k);
      headX += 0.44 * k;
    } else if (o.act === 'selfie') {
      armR = mix(armR, -1.52, k); elbowR = mix(elbowR, -0.14, k); armZR = mix(armZR, -0.34, k);
      headZ += 0.13 * k; headX -= 0.06 * k; torsoY += 0.1 * k;
    } else if (o.act === 'give') {
      const c = Math.min(1, at * 2.4);
      armR = mix(armR, -1.18, k * c); elbowR = mix(elbowR, -0.12, k * c);
      torsoX += 0.13 * k * c; headX += 0.08 * k;
    } else if (o.act === 'cheer') {
      const bounce = Math.abs(Math.sin(at * 6.4));
      armL = mix(armL, -2.72 + Math.sin(at * 6.4) * 0.2, k);
      armR = mix(armR, -2.72 - Math.sin(at * 6.4) * 0.2, k);
      elbowL = mix(elbowL, -0.28, k); elbowR = mix(elbowR, -0.28, k);
      armZL += 0.3 * k; armZR -= 0.3 * k;
      hipDrop -= bounce * 0.07 * k; headX -= 0.16 * k;
    }
  }
  if (wave > 0.01) { // right hand up, forearm swinging side to side in a hello
    armR += (-2.7 - armR) * wave; elbowR += (0.32 + 0.38 * Math.sin(t * 11) - elbowR) * wave; torsoX -= 0.04 * wave;
  }
  headY += o.headYaw || 0;
  headX += o.headPitch || 0;
  const plant = (swing) => kind ? 1 : 1 - Math.max(0, swing) * 0.8;
  const footL = -(thighL + kneeL) * plant(sw * (1 - 2 * back));
  const footR = -(thighR + kneeR) * plant(-sw * (1 - 2 * back));
  return {
    thighL, kneeL, footL, thighR, kneeR, footR, armL, elbowL, armR, elbowR,
    torsoX, torsoZ, torsoY, headY, headX, headZ, armZL, armZR, thighZL, thighZR, hipDrop,
  };
}

/** Where a bone of `len` ends after an X rotation, in the parent's frame. Local -Y is the rest axis. */
export function hang(rx, len) {
  return { y: -len * Math.cos(rx), z: -len * Math.sin(rx) };
}

function paintMerge(parts) {
  let n = 0;
  for (const p of parts) n += p.geo.attributes.position.count;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const p of parts) {
    const a = p.geo.attributes.position;
    pos.set(a.array, o * 3);
    for (let i = 0; i < a.count; i++) col.set(p.color, (o + i) * 3);
    o += a.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

function headGeo() {
  const skull = new THREE.IcosahedronGeometry(0.13, 1).scale(1, 1.12, 1.02).toNonIndexed();
  const eye = new THREE.BoxGeometry(0.035, 0.02, 0.02);
  const brow = new THREE.BoxGeometry(0.09, 0.012, 0.02);
  const nose = new THREE.BoxGeometry(0.022, 0.04, 0.028);
  const lip = new THREE.BoxGeometry(0.05, 0.012, 0.016);
  const put = (geo, x, y, z) => geo.translate(x, y, z);
  return paintMerge([
    { geo: skull, color: [1, 1, 1] },
    { geo: put(eye.clone(), -0.04, 0.02, 0.1), color: [0.04, 0.04, 0.045] },
    { geo: put(eye.clone(), 0.04, 0.02, 0.1), color: [0.04, 0.04, 0.045] },
    { geo: put(brow, 0, 0.055, 0.1), color: [0.22, 0.16, 0.12] },
    { geo: put(nose, 0, -0.01, 0.125), color: [0.82, 0.7, 0.62] },
    { geo: put(lip, 0, -0.055, 0.105), color: [0.55, 0.28, 0.26] },
  ]);
}

export const HEAD = headGeo();
const _up = new THREE.Vector3(0, 1, 0);
const _down = new THREE.Vector3(0, -1, 0);
const _o = new THREE.Vector3();
const _d = new THREE.Vector3();
const _q = new THREE.Quaternion();

/** The player mesh. `pose` is the gait; `aim` points the same joints at a ragdoll. */
export function makeStudent(look) {
  const root = new THREE.Group(); root.name = 'student';
  // Standard materials for the sky PMREM. Cloth parts get procedural grain; the glossy small parts
  // (helmet, glasses, shoes) keep a plain low roughness instead, since detailMaterial would override it.
  const M = (hex, rough = 0.85, env = 0.4) => new THREE.MeshStandardMaterial({ color: hex, roughness: rough, envMapIntensity: env });
  const cloth = m => detailMaterial(m, { key: 'char-cloth', mode: 'cloth', grain: 0.18, scale: 0.35, bump: 0.45, env: 0.04 });
  const mats = {
    skin: detailMaterial(M('#ccc', 0.6), { key: 'char-skin', mode: 'generic', grain: 0.05, scale: 0.2, bump: 0.15, env: 0.05 }),
    hair: detailMaterial(M('#222', 0.55), { key: 'char-hair', mode: 'generic', grain: 0.3, scale: 0.1, bump: 0.7, env: 0.06 }),
    shirt: cloth(M('#fff')), hoodie: cloth(M('#fff')), pants: cloth(M('#333')),
    shoe: M('#2a2624', 0.42, 0.55), sole: M('#948b7a', 0.7, 0.3),
    bag: cloth(M('#3b3f46')), bagTrim: cloth(M('#26292f')), side: cloth(M('#6a4a32')),
    strap: cloth(M('#1f4e9c')), card: M('#f4f1ea', 0.35, 0.5), cardPhoto: M('#7a9cc4', 0.4, 0.5),
    helmet: M('#1b1b1d', 0.18, 0.85), beard: M('#222', 0.8), glass: M('#1a1c1e', 0.15, 0.9),
    lens: M('#2c3844', 0.06, 1.1), pocket: cloth(M('#2a2c30')),
  };
  const box = (w, h, d, m, y = 0) => {
    const g = new THREE.BoxGeometry(w, h, d).translate(0, y, 0);
    const mesh = new THREE.Mesh(g, m); mesh.castShadow = true; return mesh;
  };
  const hips = new THREE.Group(); root.add(hips);
  const pelvis = box(0.28, 0.16, 0.18, mats.pants, 0.02); hips.add(pelvis);
  const torso = new THREE.Group(); hips.add(torso);
  const shirt = box(0.42, 0.5, 0.22, mats.shirt, 0.32); torso.add(shirt);
  const hoodie = new THREE.Group(); torso.add(hoodie);
  hoodie.add(box(0.48, 0.54, 0.28, mats.hoodie, 0.3));
  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), mats.hoodie);
  hood.position.set(0, 0.62, -0.04); hood.scale.set(1.05, 1.05, 1.15); hoodie.add(hood);
  const pocket = box(0.22, 0.1, 0.04, mats.hoodie, 0); pocket.position.set(0, 0.16, 0.15); hoodie.add(pocket);
  torso.add(box(0.08, 0.08, 0.08, mats.skin, 0.6));
  const head = new THREE.Group(); torso.add(head);
  const skullMat = detailMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, envMapIntensity: 0.4 }),
    { key: 'char-skin', mode: 'generic', grain: 0.05, scale: 0.2, bump: 0.15, env: 0.05 });
  const skull = new THREE.Mesh(HEAD, skullMat);
  skull.castShadow = true; head.add(skull);
  const hairS = new THREE.Mesh(new THREE.SphereGeometry(0.138, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), mats.hair);
  hairS.position.set(0, 0.03, -0.01); hairS.scale.set(1, 1.05, 1.06); hairS.castShadow = true; head.add(hairS);
  const hairL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.28, 0.12), mats.hair);
  hairL.position.set(0, -0.08, -0.08); hairL.castShadow = true; head.add(hairL);
  const bun = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), mats.hair);
  bun.position.set(0, 0.08, -0.12); bun.name = 'bun'; head.add(bun);
  const beard = box(0.12, 0.06, 0.06, mats.beard); beard.position.set(0, -0.07, 0.08); head.add(beard);
  // Side volume over the ears, so hair reads as a mass from the side and back, not a cap shell.
  const hairSide = new THREE.Group(); head.add(hairSide);
  for (const sx of [-1, 1]) {
    const side = box(0.032, 0.15, 0.17, mats.hair); side.position.set(sx * 0.122, -0.015, -0.012); hairSide.add(side);
  }
  const nape = box(0.17, 0.13, 0.035, mats.hair); nape.position.set(0, -0.03, -0.118); hairSide.add(nape);
  const glasses = new THREE.Group(); head.add(glasses);
  const frame = box(0.15, 0.032, 0.018, mats.glass); frame.position.set(0, 0.028, 0.115); glasses.add(frame);
  for (const sx of [-1, 1]) {
    const lens = box(0.056, 0.042, 0.008, mats.lens); lens.position.set(sx * 0.037, 0.024, 0.117); glasses.add(lens);
    const temple = box(0.014, 0.014, 0.14, mats.glass); temple.position.set(sx * 0.076, 0.036, 0.045); glasses.add(temple);
  }
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), mats.helmet);
  helmet.position.set(0, 0.03, 0); helmet.scale.set(1, 1.08, 1.12); helmet.visible = false; helmet.name = 'helmet'; head.add(helmet);
  const strapL = box(0.025, 0.28, 0.01, mats.strap); strapL.position.set(-0.07, 0.42, 0.12); strapL.rotation.z = -0.25; strapL.name = 'lanyard'; torso.add(strapL);
  const strapR = box(0.025, 0.28, 0.01, mats.strap); strapR.position.set(0.07, 0.42, 0.12); strapR.rotation.z = 0.25; strapR.name = 'lanyard'; torso.add(strapR);
  const card = box(0.07, 0.1, 0.01, mats.card); card.position.set(0, 0.24, 0.125); card.name = 'idcard'; torso.add(card);
  const idTrim = new THREE.Group(); torso.add(idTrim);
  const photo = box(0.028, 0.036, 0.006, mats.cardPhoto); photo.position.set(-0.016, 0.266, 0.133); idTrim.add(photo);
  for (let i = 0; i < 3; i++) {
    const line = box(0.026, 0.005, 0.005, mats.pocket); line.position.set(0.014, 0.278 - i * 0.014, 0.133); idTrim.add(line);
  }
  const stripe = box(0.07, 0.014, 0.005, mats.strap); stripe.position.set(0, 0.202, 0.133); idTrim.add(stripe);
  const shirtTrim = new THREE.Group(); torso.add(shirtTrim);
  const collar = box(0.21, 0.05, 0.17, mats.shirt); collar.position.set(0, 0.575, 0.005); shirtTrim.add(collar);
  const placket = box(0.038, 0.36, 0.016, mats.shirt); placket.position.set(0, 0.37, 0.126); shirtTrim.add(placket);
  for (let i = 0; i < 3; i++) {
    const btn = box(0.012, 0.012, 0.008, mats.pocket); btn.position.set(0, 0.48 - i * 0.11, 0.136); shirtTrim.add(btn);
  }
  const pack = box(0.32, 0.4, 0.14, mats.bag); pack.position.set(0, 0.28, -0.2); torso.add(pack);
  const packTrim = new THREE.Group(); torso.add(packTrim);
  for (const sx of [-1, 1]) { // shoulder straps over the chest, over the shoulder, into the pack
    const chest = box(0.07, 0.44, 0.03, mats.bagTrim); chest.position.set(sx * 0.125, 0.34, 0.148); packTrim.add(chest);
    const over = box(0.07, 0.028, 0.34, mats.bagTrim); over.position.set(sx * 0.125, 0.578, -0.03); packTrim.add(over);
    const bottle = box(0.045, 0.17, 0.11, mats.bagTrim); bottle.position.set(sx * 0.178, 0.17, -0.21); packTrim.add(bottle);
  }
  const sternum = box(0.19, 0.032, 0.016, mats.bagTrim); sternum.position.set(0, 0.4, 0.166); packTrim.add(sternum);
  const frontPocket = box(0.2, 0.23, 0.05, mats.bagTrim); frontPocket.position.set(0, 0.2, -0.3); packTrim.add(frontPocket);
  const pocketZip = box(0.17, 0.014, 0.012, mats.pocket); pocketZip.position.set(0, 0.3, -0.328); packTrim.add(pocketZip);
  const mainZip = box(0.26, 0.016, 0.04, mats.pocket); mainZip.position.set(0, 0.43, -0.295); packTrim.add(mainZip);
  const grab = box(0.13, 0.03, 0.025, mats.bagTrim); grab.position.set(0, 0.492, -0.22); packTrim.add(grab);
  const sideBag = box(0.12, 0.2, 0.08, mats.side); sideBag.position.set(-0.26, 0.16, 0.04); sideBag.name = 'sidebag'; torso.add(sideBag);

  const limb = (x, y) => { const g = new THREE.Group(); g.position.set(x, y, 0); return g; };
  const armL = limb(-0.27, 0.52), armR = limb(0.27, 0.52);
  const upL = box(0.11, 0.28, 0.12, mats.shirt, -0.14), upR = box(0.11, 0.28, 0.12, mats.shirt, -0.14);
  const foreL = limb(0, -0.28), foreR = limb(0, -0.28);
  foreL.add(box(0.09, 0.26, 0.1, mats.skin, -0.13));
  foreR.add(box(0.09, 0.26, 0.1, mats.skin, -0.13));
  foreL.add(box(0.08, 0.08, 0.06, mats.skin, -0.28));
  foreR.add(box(0.08, 0.08, 0.06, mats.skin, -0.28));
  armL.add(upL, foreL); armR.add(upR, foreR); torso.add(armL, armR);

  const thighL = limb(-0.11, 0), thighR = limb(0.11, 0);
  const thM_L = box(0.15, 0.44, 0.16, mats.pants, -0.22), thM_R = box(0.15, 0.44, 0.16, mats.pants, -0.22);
  const pocketL = box(0.08, 0.1, 0.04, mats.pocket); pocketL.position.set(-0.08, -0.16, 0.08); pocketL.name = 'cargo';
  const pocketR = box(0.08, 0.1, 0.04, mats.pocket); pocketR.position.set(0.08, -0.16, 0.08); pocketR.name = 'cargo';
  thighL.add(thM_L, pocketL); thighR.add(thM_R, pocketR);
  const shinL = limb(0, -0.44), shinR = limb(0, -0.44);
  shinL.add(box(0.12, 0.4, 0.13, mats.pants, -0.2));
  shinR.add(box(0.12, 0.4, 0.13, mats.pants, -0.2));
  const footL = limb(0, -0.42), footR = limb(0, -0.42);
  const shoe = () => { const s = box(0.12, 0.07, 0.26, mats.shoe, -0.02); s.position.z = 0.05; return s; };
  footL.add(shoe()); footR.add(shoe());
  for (const foot of [footL, footR]) {
    const sole = box(0.112, 0.024, 0.242, mats.sole, -0.058); sole.position.z = 0.04; foot.add(sole);
    const toe = box(0.11, 0.042, 0.06, mats.sole, -0.037); toe.position.z = 0.122; foot.add(toe);
  }
  shinL.add(footL); shinR.add(footR); thighL.add(shinL); thighR.add(shinR); hips.add(thighL, thighR);

  // Blender-made parts (tools/blender/people.py) replace the boxes where they loaded. Each piece carries its own
  // offset from the joint, so the meshes it replaces go back to the joint.
  if (modelPiece('people', 'torso')) {
    const put = (mesh, key, colors = false) => { mesh.geometry = modelPiece('people', key, colors); mesh.position.set(0, 0, 0); mesh.scale.set(1, 1, 1); };
    put(shirt, 'torso'); put(hoodie.children[0], 'hoodie'); hoodie.remove(hood, pocket);
    put(skull, 'head', true); put(hairS, 'hair'); put(hairL, 'hairL'); put(pack, 'bag');
    for (const up of [upL, upR]) put(up, 'sleeve');
    for (const f of [foreL, foreR]) { put(f.children[0], 'fore'); f.remove(f.children[1]); }
    for (const t of [thM_L, thM_R]) put(t, 'thigh');
    for (const sh of [shinL, shinR]) put(sh.children[0], 'shin');
    for (const ft of [footL, footR]) put(ft.children[0], 'foot');
  }
  // Palm centre: the fist of the Blender forearm, or the procedural hand box. The bar should pass through it.
  const palmY = modelPiece('people', 'fore') ? -0.33 : -0.28;
  const palmL = new THREE.Object3D(), palmR = new THREE.Object3D();
  palmL.position.set(0, palmY, 0.02); palmR.position.set(0, palmY, 0.02);
  foreL.add(palmL); foreR.add(palmR);

  // Held-item props in the right palm: a takeaway cup, a plate of food, a phone. Procedural boxes/cylinders,
  // hidden until setHeld() / pose opts ask for one. They ride the forearm, so gestures carry them to the mouth.
  const propMats = {
    cup: M('#e8e2d4', 0.55), sleeve: M('#a9743f', 0.8), lid: M('#3a3a3c', 0.45),
    plate: M('#f0ece2', 0.4), food: M('#c98a3d', 0.85), food2: M('#7a9a3d', 0.85),
    phone: M('#17181a', 0.3, 0.8), screen: M('#9fc4d8', 0.12, 1.0),
  };
  const props = {};
  {
    const cup = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.03, 0.13, 12), propMats.cup);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.036, 0.055, 12), propMats.sleeve);
    sleeve.position.y = -0.012;
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.041, 0.016, 12), propMats.lid);
    lid.position.y = 0.072;
    cup.add(body, sleeve, lid); cup.position.set(0, 0.045, 0.035); cup.rotation.x = 0.15;
    props.cup = cup;
    const plate = new THREE.Group();
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.09, 0.022, 18), propMats.plate);
    plate.add(dish);
    for (let i = 0; i < 5; i++) {
      const blob = new THREE.Mesh(new THREE.SphereGeometry(0.032 + (i % 3) * 0.008, 8, 6), i % 2 ? propMats.food2 : propMats.food);
      const a = i * 2.4;
      blob.position.set(Math.cos(a) * 0.055, 0.026, Math.sin(a) * 0.055); blob.scale.y = 0.62;
      plate.add(blob);
    }
    plate.position.set(0, 0.02, 0.07);
    props.plate = plate;
    const phone = new THREE.Group();
    const slab = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.15, 0.01), propMats.phone);
    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.14, 0.004), propMats.screen);
    screen.position.z = -0.006; // screen faces the student
    phone.add(slab, screen); phone.position.set(0, 0.055, 0.03); phone.rotation.x = -0.25;
    props.phone = phone;
    for (const g of Object.values(props)) {
      g.visible = false;
      g.traverse(m => { if (m.isMesh) m.castShadow = true; });
      palmR.add(g);
    }
  }
  let heldKind = null;
  function setHeld(kind) {
    heldKind = kind && props[kind] ? kind : null;
    for (const [k, g] of Object.entries(props)) g.visible = k === heldKind;
    return heldKind;
  }

  let metrics = metricsOf(look);
  let headBase = [1, 1, 1], bigHead = 1; // big-head cheat: scales the whole head group (hair, glasses, helmet)
  function applyHeadScale() { head.scale.set(headBase[0] * bigHead, headBase[1] * bigHead, headBase[2] * bigHead); }
  function setBigHead(f) {
    const v = Number.isFinite(f) && f > 0 ? Math.min(3.5, f) : 1;
    if (Math.abs(v - bigHead) > 0.001) { bigHead = v; applyHeadScale(); }
    return bigHead;
  }
  function layout(m) {
    metrics = m;
    hips.position.y = m.hipY;
    thighL.position.x = -m.hipX; thighR.position.x = m.hipX;
    shinL.position.y = shinR.position.y = -m.thigh;
    footL.position.y = footR.position.y = -m.shin;
    // Arms and the head sit on the torso, which is scaled for build. Local offsets stay unscaled;
    // the counter-scale keeps the head and the limb thickness from stretching with the shirt.
    torso.scale.set(m.shoulder, 1, m.deep);
    armL.position.set(-0.27, m.shoulderY, 0);
    armR.position.set(0.27, m.shoulderY, 0);
    armL.scale.set(1 / m.shoulder, 1, 1 / m.deep);
    armR.scale.set(1 / m.shoulder, 1, 1 / m.deep);
    foreL.position.y = foreR.position.y = -m.arm;
    head.position.y = m.head;
    headBase = [(m.female ? 0.94 : 1) / m.shoulder, m.female ? 1.02 : 1.12, (m.female ? 1.06 : 0.98) / m.deep];
    applyHeadScale();
    skull.scale.set(1, 1, 1);
  }

  function apply(l) {
    const L = normalizeLook(l);
    const m = metricsOf(L);
    mats.skin.color.set(LOOKS.skin[L.skin] ?? LOOKS.skin[0]);
    skullMat.color.copy(mats.skin.color);
    mats.hair.color.set(LOOKS.hair[L.hair] ?? LOOKS.hair[0]);
    mats.beard.color.copy(mats.hair.color);
    mats.shirt.color.set(LOOKS.shirt[L.shirt] ?? LOOKS.shirt[0]);
    mats.hoodie.color.copy(mats.shirt.color).multiplyScalar(0.92);
    mats.pants.color.set(LOOKS.pants[L.pants] ?? LOOKS.pants[0]);
    layout(m);
    const hooded = L.top === 'hoodie';
    shirt.visible = !hooded; hoodie.visible = hooded;
    strapL.visible = strapR.visible = card.visible = idTrim.visible = shirtTrim.visible = !hooded;
    pack.visible = packTrim.visible = L.bag === 'pack';
    sideBag.visible = L.bag === 'side' || L.bag === 'purse';
    sideBag.scale.setScalar(L.bag === 'purse' ? 0.62 : 1);
    sideBag.position.z = L.bag === 'purse' ? 0.1 : 0.04;
    const baggy = L.fit === 'baggy' ? 1.28 : L.fit === 'cargo' ? 1.1 : 1;
    thM_L.scale.set(baggy, 1, baggy); thM_R.scale.set(baggy, 1, baggy);
    shinL.children[0].scale.set(L.fit === 'baggy' ? 1.18 : 1, 1, L.fit === 'baggy' ? 1.18 : 1);
    shinR.children[0].scale.set(L.fit === 'baggy' ? 1.18 : 1, 1, L.fit === 'baggy' ? 1.18 : 1);
    pocketL.visible = pocketR.visible = L.fit === 'cargo';
    hairSide.visible = true;
    hairS.visible = L.hairStyle === 'short';
    hairL.visible = L.hairStyle !== 'short';
    bun.visible = L.hairStyle === 'tied';
    beard.visible = !!L.beard && !m.female;
    glasses.visible = !!L.glasses;
    helmet.visible = false;
    api.metrics = m;
    api.look = L;
  }

  /** opts: see limbPose, plus held (prop kind or null) and bigHead (head scale, default 1). */
  function pose(phase, gait, air, t, ride, crouch = 0, wave = 0, opts = null) {
    const kind = air ? 'air' : ride || null;
    if (opts && 'held' in opts) setHeld(opts.held);
    if (opts && 'bigHead' in opts) setBigHead(opts.bigHead);
    const P = limbPose(phase, gait, kind, crouch, kind && kind !== 'sit' ? 0 : wave, t, opts);
    const helmetOn = kind === 'bike' || kind === 'sport' || kind === 'scooter' || kind === 'classic';
    helmet.visible = helmetOn;
    if (helmetOn) { hairS.visible = hairL.visible = bun.visible = hairSide.visible = false; }
    else {
      const hs = api.look?.hairStyle ?? 'short';
      hairS.visible = hs === 'short'; hairL.visible = hs !== 'short'; bun.visible = hs === 'tied'; hairSide.visible = true;
    }
    thighL.rotation.set(P.thighL, 0, P.thighZL ?? 0.04); thighR.rotation.set(P.thighR, 0, P.thighZR ?? -0.04);
    shinL.rotation.set(P.kneeL, 0, 0); shinR.rotation.set(P.kneeR, 0, 0);
    footL.rotation.set(P.footL, 0, 0); footR.rotation.set(P.footR, 0, 0);
    armL.rotation.set(P.armL, 0, 0.08 + (P.armZL || 0)); armR.rotation.set(P.armR, 0, -0.08 + (P.armZR || 0));
    foreL.rotation.set(P.elbowL, 0, 0); foreR.rotation.set(P.elbowR, 0, 0);
    const bob = gait > 0.02 && kind !== 'swim' ? Math.abs(Math.cos(phase)) * 0.045 * (0.5 + gait) : Math.sin((t || 0) * 1.8) * 0.006;
    const riding = kind === 'bike' || kind === 'sport' || kind === 'classic' || kind === 'scooter' || kind === 'cycle';
    hips.position.y = riding ? 0.02 : metrics.hipY + (kind === 'sit' ? -0.42 : bob) - (crouch || 0) * 0.28 - (P.hipDrop || 0);
    torso.rotation.set(P.torsoX, P.torsoY || 0, P.torsoZ);
    head.rotation.set((kind === 'sport' ? 0.35 : 0) + (P.headX || 0), P.headY, P.headZ || 0);
  }

  // Two-bone reach so the palms sit on a pair of world-space points (the handlebar grips).
  // Elbows are kept out and slightly back, so the arms don't cross the chest or the tank.
  const _gO = new THREE.Vector3(), _gA = new THREE.Vector3(), _gB = new THREE.Vector3();
  const _gQ = new THREE.Quaternion(), _gP = new THREE.Quaternion();
  const _gS = new THREE.Vector3(), _gE = new THREE.Vector3(), _gH = new THREE.Vector3();
  const _gEff = new THREE.Vector3();
  function ccd(bone, effector, target) {
    bone.parent.updateWorldMatrix(true, false);
    bone.getWorldPosition(_gO);
    _gA.copy(effector).sub(_gO); _gB.copy(target).sub(_gO);
    if (_gA.lengthSq() < 1e-6 || _gB.lengthSq() < 1e-6) return;
    _gA.normalize(); _gB.normalize();
    if (_gA.dot(_gB) > 0.9995) return;
    _gQ.setFromUnitVectors(_gA, _gB);
    bone.parent.getWorldQuaternion(_gP);
    bone.quaternion.premultiply(_gP.clone().invert().multiply(_gQ).multiply(_gP));
  }
  function pole(arm, fore, palm, side) {
    root.updateMatrixWorld(true);
    arm.getWorldPosition(_gS); fore.getWorldPosition(_gE); palm.getWorldPosition(_gH);
    const axis = _gH.clone().sub(_gS); if (axis.lengthSq() < 1e-6) return; axis.normalize();
    const project = v => v.clone().sub(axis.clone().multiplyScalar(v.dot(axis)));
    const want = _gS.clone(); want.x += side * 0.9; want.y -= 0.5; want.z -= 0.15;
    const c = project(_gE.clone().sub(_gS)), d = project(want.sub(_gS));
    if (c.lengthSq() < 1e-6 || d.lengthSq() < 1e-6) return;
    c.normalize(); d.normalize(); if (c.dot(d) > 0.999) return;
    _gQ.setFromUnitVectors(c, d);
    arm.parent.updateWorldMatrix(true, false);
    arm.parent.getWorldQuaternion(_gP);
    arm.quaternion.premultiply(_gP.clone().invert().multiply(_gQ).multiply(_gP));
  }
  function solveArms(left, right) {
    const pairs = [[armL, foreL, palmL, left, -1], [armR, foreR, palmR, right, 1]];
    for (let i = 0; i < 8; i++) for (const [arm, fore, palm, target] of pairs) {
      root.updateMatrixWorld(true); palm.getWorldPosition(_gEff); ccd(fore, _gEff, target);
      root.updateMatrixWorld(true); palm.getWorldPosition(_gEff); ccd(arm, _gEff, target);
    }
    for (const [arm, fore, palm, , side] of pairs) pole(arm, fore, palm, side);
    for (let i = 0; i < 5; i++) for (const [arm, fore, palm, target] of pairs) {
      root.updateMatrixWorld(true); palm.getWorldPosition(_gEff); ccd(fore, _gEff, target);
      root.updateMatrixWorld(true); palm.getWorldPosition(_gEff); ccd(arm, _gEff, target);
    }
    root.updateMatrixWorld(true);
    let err = 0;
    for (const [, , palm, target] of pairs) { palm.getWorldPosition(_gEff); err = Math.max(err, _gEff.distanceTo(target)); }
    return err;
  }
  /** Put both palms on world-space grip points. Leans the chest toward the bars when the arms can't reach. */
  function hold(left, right) {
    let err = solveArms(left, right);
    if (err > 0.03) {
      torso.rotation.x = Math.min(1.05, torso.rotation.x + Math.min(0.4, err * 2));
      err = solveArms(left, right);
    }
    return err;
  }

  /** Point joints at world-space ragdoll particles. +Y bones (spine, head) and -Y bones (limbs). */
  function aim(W) {
    const aimAt = (group, target, up) => {
      group.parent.updateWorldMatrix(true, false);
      group.getWorldPosition(_o);
      _d.set(target.x - _o.x, target.y - _o.y, target.z - _o.z);
      if (_d.lengthSq() < 1e-8) return;
      _d.normalize();
      group.parent.getWorldQuaternion(_q);
      _d.applyQuaternion(_q.invert());
      group.quaternion.setFromUnitVectors(up ? _up : _down, _d);
    };
    root.updateMatrixWorld(true);
    aimAt(torso, W.chest, true);
    root.updateMatrixWorld(true);
    aimAt(head, W.head, true);
    aimAt(armL, W.lelbow, false); aimAt(armR, W.relbow, false);
    root.updateMatrixWorld(true);
    aimAt(foreL, W.lhand, false); aimAt(foreR, W.rhand, false);
    aimAt(thighL, W.lknee, false); aimAt(thighR, W.rknee, false);
    root.updateMatrixWorld(true);
    aimAt(shinL, W.lfoot, false); aimAt(shinR, W.rfoot, false);
    footL.quaternion.identity(); footR.quaternion.identity();
  }

  const api = {
    root, apply, pose, aim, hold, metrics, look: normalizeLook(look), setHeld, setBigHead,
    get held() { return heldKind; }, get bigHead() { return bigHead; },
  };
  apply(look);
  return api;
}
