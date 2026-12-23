import * as THREE from 'three';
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
/**
 * Gait (swing amplitude driver) for a ground speed, shared by player and crowd. The old laws
 * disagreed wildly (player speed/6.4, crowd speed/1.6): a walking student swung like a
 * sprinter while the player shuffled, and neither matched its cadence stride, so planted
 * feet skated 0.6-1.0 m/s over the ground.
 */
export function gaitFor(speed) { return Math.min(1.2, Math.max(0, speed || 0) / 4.6); }

/**
 * Step length (m per half cycle, phase += speed*dt/stride * PI) that minimises planted-foot
 * ground speed for a given gait. Quadratic fit to the FK optimum of limbPose (thigh 0.44 +
 * shin 0.42): strideFor(0.41)=1.17, (0.65)=1.55, (1)=2.21, (1.2)=2.64; residual RMS slide
 * is the sinusoid's own stance-speed variation (~0.25x speed, down from ~0.4-0.7x).
 */
export function strideFor(gait) { const g = Math.max(0, gait || 0); return 0.66 + 1.05 * g + 0.5 * g * g; }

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
  if (!moving && !kind) { // idle: breath, slow weight shift, arms hang with a whisper of sway
    const br = Math.sin(t * 1.7), shift = Math.sin(t * 0.32);
    torsoX += br * 0.012; torsoZ += shift * 0.022; headZ += shift * -0.014;
    armL += Math.sin(t * 1.7 + 0.6) * 0.02; armR += Math.sin(t * 1.7 + 1.1) * 0.02;
    elbowL += 0.03 + br * 0.015; elbowR += 0.03 - br * 0.015;
    hipDrop += 0.004 + Math.abs(shift) * 0.006;
  }
  if (moving) {
    // Backpedalling reverses the swing and knee timing instead of moonwalking; strafing spreads the legs
    // sideways and shortens the fore-aft swing.
    const dir = 1 - 2 * back, s = sw * dir;
    // Legs warp sine toward triangle at low gait: a pure sine dwells at the swing extremes,
    // so the planted foot surges and stalls through stance (RMS slide 0.49x speed at a slow
    // walk). The warp flattens stance foot speed; it fades out by gait 0.6, where the sine
    // already matches strideFor and warping would overshoot.
    const warp = 0.6 * Math.max(0, 1 - gait / 0.6);
    const sl = ((1 - warp) * sw + warp * (2 / Math.PI) * Math.asin(Math.max(-0.999, Math.min(0.999, sw)))) * dir;
    thighL = sl * amp; thighR = -sl * amp;
    kneeL = 0.14 + Math.max(0, sl) * amp * 1.2;
    kneeR = 0.14 + Math.max(0, -sl) * amp * 1.2;
    armL = -s * amp * 0.85; armR = s * amp * 0.85;
    elbowL = 0.2 + Math.max(0, -s) * 0.5;
    elbowR = 0.2 + Math.max(0, s) * 0.5;
    torsoX = (0.04 + gait * 0.12) * (1 - back * 0.7) - back * 0.03;
    torsoZ = -sw * 0.055 + strafe * 0.09;
    torsoY = strafe * 0.14 - sw * 0.08 * Math.min(1, gait * 1.5); // shoulders counter-rotate the hips
    hipDrop = Math.abs(Math.cos(phase)) * 0.014 * gait;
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
  if (kind === 'pillion') { // behind the rider: knees bent on the pegs, hands forward to the grab rail / waist
    thighL = thighR = -1.18; kneeL = kneeR = 1.32;
    armL = armR = -0.78; elbowL = elbowR = 0.62; torsoX = 0.24; thighZL = 0.1; thighZR = -0.1;
  }
  if (kind === 'passenger') { // car/bus seat: hands in lap, one arm resting toward the door
    thighL = thighR = -1.3; kneeL = kneeR = 1.42;
    armL = -0.42; elbowL = 0.85; armR = -0.3; elbowR = 0.55; armZR = -0.22; torsoX = 0.07;
  }
  if (kind === 'drive') { // hands at nine-and-three on the wheel
    thighL = thighR = -1.28; kneeL = kneeR = 1.4;
    armL = armR = -0.95; elbowL = elbowR = 0.55; armZL = 0.18; armZR = -0.18; torsoX = 0.1;
  }
  if (kind === 'cycle') {
    // Pedalling: two-bone IK puts each foot on the crank circle (centre 0.58 below and
    // 0.26 ahead of the seat root, 0.16 crank). Knee-only oscillation with fixed thighs
    // slid the feet 33 cm fore-aft and 4 cm vertically — skating on the pedals.
    const pedal = p => {
      const ty = -0.58 + 0.16 * Math.cos(p), tz = 0.26 + 0.16 * Math.sin(p);
      const dy = ty - 0.02, d = Math.min(0.85, Math.hypot(dy, tz));
      const phi = Math.atan2(tz, -dy);
      const beta = Math.acos(Math.min(1, (0.44 ** 2 + d ** 2 - 0.42 ** 2) / (2 * 0.44 * d)));
      const inner = Math.acos(Math.max(-1, Math.min(1, (0.44 ** 2 + 0.42 ** 2 - d ** 2) / (2 * 0.44 * 0.42))));
      return [-(phi + beta), Math.PI - inner];
    };
    [thighL, kneeL] = pedal(phase);
    [thighR, kneeR] = pedal(phase + Math.PI);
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
    armR = mix(armR, o.held === 'plate' ? -0.72 : o.held === 'bat' ? -0.34 : -0.55, k);
    elbowR = mix(elbowR, o.held === 'plate' ? -1.32 : o.held === 'bat' ? -0.42 : -1.22, k);
    if (o.held === 'plate') { armL = mix(armL, -0.62, k * 0.8); elbowL = mix(elbowL, -1.25, k * 0.8); }
    if (o.held === 'ball') { // hoops stance: both hands forward on the ball, knees soft
      armR = mix(armR, -0.85, k); elbowR = mix(elbowR, -0.55, k);
      armL = mix(armL, -0.85, k); elbowL = mix(elbowL, -0.55, k);
      armZL = mix(armZL, -0.18, k); armZR = mix(armZR, 0.18, k);
      torsoX += 0.08 * k; hipDrop += 0.05 * k;
      thighL = mix(thighL, -0.18, k); kneeL = mix(kneeL, 0.3, k);
      thighR = mix(thighR, -0.18, k); kneeR = mix(kneeR, 0.3, k);
    }
    if (o.held === 'racket') { // badminton ready stance: racket up in front, knees soft, weight forward
      armR = mix(armR, -0.95, k); elbowR = mix(elbowR, -0.55, k);
      armL = mix(armL, -0.45, k); elbowL = mix(elbowL, -0.85, k);
      armZL = mix(armZL, -0.22, k); armZR = mix(armZR, 0.14, k);
      torsoX += 0.1 * k; hipDrop += 0.06 * k;
      thighL = mix(thighL, -0.24, k); kneeL = mix(kneeL, 0.4, k);
      thighR = mix(thighR, 0.16, k); kneeR = mix(kneeR, 0.3, k);
    }
    if (o.held === 'paddle') { // table-tennis ready stance: paddle low in front of the table edge, knees soft
      armR = mix(armR, -0.62, k); elbowR = mix(elbowR, -0.72, k);
      armL = mix(armL, -0.38, k); elbowL = mix(elbowL, -0.95, k);
      armZL = mix(armZL, -0.2, k); armZR = mix(armZR, 0.16, k);
      torsoX += 0.12 * k; hipDrop += 0.07 * k;
      thighL = mix(thighL, -0.22, k); kneeL = mix(kneeL, 0.38, k);
      thighR = mix(thighR, 0.14, k); kneeR = mix(kneeR, 0.3, k);
    }
    if (o.held === 'carrom') { // carrom stance: leaned over the board, right hand down at the baseline, left braced
      armR = mix(armR, -0.78, k); elbowR = mix(elbowR, -0.35, k);
      armL = mix(armL, -0.55, k); elbowL = mix(elbowL, -0.5, k);
      armZL = mix(armZL, -0.25, k); armZR = mix(armZR, 0.1, k);
      torsoX += 0.34 * k; hipDrop += 0.04 * k;
      thighL = mix(thighL, -0.1, k); kneeL = mix(kneeL, 0.18, k);
      thighR = mix(thighR, 0.08, k); kneeR = mix(kneeR, 0.14, k);
    }
    if (o.held === 'bat') { // batting stance: both hands down on the handle, side-on crouch
      armL = mix(armL, -0.3, k); elbowL = mix(elbowL, -0.5, k);
      armZL = mix(armZL, -0.3, k); armZR = mix(armZR, 0.3, k);
      torsoY += 0.35 * k; torsoX += 0.16 * k; hipDrop += 0.07 * k;
      thighL = mix(thighL, -0.32, k); kneeL = mix(kneeL, 0.5, k);
      thighR = mix(thighR, 0.14, k); kneeR = mix(kneeR, 0.34, k);
    }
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
    } else if (o.act === 'smoke') {
      // Slow drag cycle: raise, hold at lips, lower, exhale head-back. 4 s period.
      const u = (at % 4) / 4;
      const env = (a, b, c, d) => { const t = Math.max(0, Math.min(1, (u - a) / (b - a), (d - u) / (d - c))); return t * t * (3 - 2 * t); };
      const drag = env(0.02, 0.22, 0.42, 0.62), exhale = env(0.62, 0.74, 0.86, 1.0);
      armR = mix(armR, mix(-0.38, -0.52, drag), k);
      elbowR = mix(elbowR, mix(-1.15, -2.42, drag), k);
      armZR = mix(armZR, -0.18 * drag, k);
      headX += (-0.17 * exhale + 0.1 * drag) * k;
      torsoX += (-0.03 * exhale + 0.02 * drag) * k;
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
    } else if (o.act === 'bat') {
      const u = Math.min(1, at / 0.55);
      // Contact resolves on the keypress (cricket swing()), so the bat has
      // to be through the zone fast: a short backlift, zero-crossing at
      // u~0.27 (~0.15 s), follow-through after. The old sweep crossed zero
      // 0.31 s after the ball had already left (run 38).
      const sweep = u < 0.12 ? -u / 0.12 * 0.55 : -0.55 + ((u - 0.12) / 0.88) * 2.15;
      armR = mix(armR, -0.34 + sweep * 0.85, k); elbowR = mix(elbowR, -0.42 - Math.max(0, sweep) * 0.5, k);
      armL = mix(armL, -0.3 + sweep * 0.8, k); elbowL = mix(elbowL, -0.5 - Math.max(0, sweep) * 0.45, k);
      torsoY += (0.35 - Math.max(0, sweep) * 0.75) * k; torsoX += 0.16 * k;
      hipDrop += 0.07 * k;
    } else if (o.act === 'shoot') {
      const u = Math.min(1, at / 0.8);
      const rise = u < 0.25 ? -u / 0.25 * 0.3 : Math.min(1, (u - 0.25) / 0.3); // dip, then up
      armR = mix(armR, -0.85 - rise * 1.85, k); elbowR = mix(elbowR, -0.55 + rise * 0.4, k);
      armL = mix(armL, -0.85 - rise * 1.2, k); elbowL = mix(elbowL, -0.55 + rise * 0.2, k);
      hipDrop += (u < 0.25 ? u / 0.25 * 0.09 : 0.09 - Math.min(1, (u - 0.25) / 0.3) * 0.16) * k;
      headX -= 0.18 * Math.max(0, rise) * k;
    } else if (o.act === 'racket') {
      // Overhead badminton swing: contact resolves on the keypress, so the
      // racket is through the hitting zone by u~0.3, then follows across.
      const u = Math.min(1, at / 0.5);
      const sweep = u < 0.18 ? -u / 0.18 * 0.7 : -0.7 + ((u - 0.18) / 0.82) * 3.4;
      armR = mix(armR, -0.95 + sweep * 0.8, k); elbowR = mix(elbowR, -0.55 - Math.max(0, sweep) * 0.35, k);
      armL = mix(armL, -0.45 - Math.max(0, sweep) * 0.5, k); elbowL = mix(elbowL, -0.85, k);
      torsoY += (0.3 - Math.max(0, sweep) * 0.55) * k; torsoX += 0.08 * k;
      hipDrop += 0.04 * k; headX -= 0.12 * Math.max(0, sweep) * k;
    } else if (o.act === 'paddle') {
      // Forehand drive: contact resolves on the keypress, so the paddle is
      // through the ball by u~0.3, then follows across the body.
      const u = Math.min(1, at / 0.42);
      const sweep = u < 0.16 ? -u / 0.16 * 0.6 : -0.6 + ((u - 0.16) / 0.84) * 2.2;
      armR = mix(armR, -0.62 + sweep * 0.55, k); elbowR = mix(elbowR, -0.72 - Math.max(0, sweep) * 0.3, k);
      armL = mix(armL, -0.38 - Math.max(0, sweep) * 0.35, k); elbowL = mix(elbowL, -0.95, k);
      torsoY += (0.28 - Math.max(0, sweep) * 0.5) * k; torsoX += 0.1 * k;
      hipDrop += 0.05 * k; headX -= 0.08 * Math.max(0, sweep) * k;
    } else if (o.act === 'flick') {
      // Carrom striker flick: finger drawn back, then snapped through.
      // Contact resolves on the keypress, so the snap crosses fast.
      const u = Math.min(1, at / 0.4);
      const snap = u < 0.25 ? -u / 0.25 * 0.5 : -0.5 + Math.min(1, (u - 0.25) / 0.3) * 1.1;
      armR = mix(armR, -0.78 + snap * 0.35, k); elbowR = mix(elbowR, -0.35 - Math.max(0, snap) * 0.45, k);
      armL = mix(armL, -0.55, k); elbowL = mix(elbowL, -0.5, k);
      torsoX += 0.34 * k + Math.max(0, snap) * 0.05 * k; headX += 0.22 * k;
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
  // Toe-off: the trailing foot plantarflexes as it leaves the ground, then dorsiflexes for heel strike.
  const toeOff = (swing) => kind ? 0 : Math.max(0, -swing) * 0.38 * Math.min(1, gait * 1.4);
  const footL = -(thighL + kneeL) * plant(sw * (1 - 2 * back)) + toeOff(sw * (1 - 2 * back));
  const footR = -(thighR + kneeR) * plant(-sw * (1 - 2 * back)) + toeOff(-sw * (1 - 2 * back));
  return {
    thighL, kneeL, footL, thighR, kneeR, footR, armL, elbowL, armR, elbowR,
    torsoX, torsoZ, torsoY, headY, headX, headZ, armZL, armZR, thighZL, thighZR, hipDrop,
  };
}

/** Where a bone of `len` ends after an X rotation, in the parent's frame. Local -Y is the rest axis. */
export function hang(rx, len) {
  return { y: -len * Math.cos(rx), z: -len * Math.sin(rx) };
}

// ---------- shaped body geometry (shared by the player and the instanced crowd) ----------
// GTA-standard silhouettes from procedural primitives: lathe-profile torso with waist/chest/shoulder
// taper, elliptical tapered limbs with joint spheres, a shaped head with jaw/nose/ears, hands with
// fingers, shoes with toe and sole. detail 1 = player / near crowd, 0 = far crowd (fewer segments).
const _partCache = new Map();
function mergeParts(parts) {
  let n = 0;
  const gs = parts.map(p => {
    const g = p.g.index ? p.g.toNonIndexed() : p.g;
    if (!g.attributes.normal) g.computeVertexNormals();
    n += g.attributes.position.count;
    return { g, c: p.c ?? [1, 1, 1] };
  });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const { g, c } of gs) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    for (let i = 0; i < g.attributes.position.count; i++) col.set(c, (o + i) * 3);
    o += g.attributes.position.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}
const _sph = (r, seg, sx, sy, sz, x, y, z) =>
  new THREE.SphereGeometry(r, seg, Math.max(3, seg * 0.75 | 0)).scale(sx, sy, sz).translate(x, y, z);
const _tube = (rTop, rBot, len, seg, depth = 1) =>
  new THREE.CylinderGeometry(rTop, rBot, len, seg).scale(1, 1, depth).translate(0, -len / 2, 0);
const _lathe = (profile, seg, sx, sz, x = 0, y = 0, z = 0) =>
  new THREE.LatheGeometry(profile.map(([r, py]) => new THREE.Vector2(Math.max(r, 0.001), py)), seg)
    .scale(sx, 1, sz).translate(x, y, z);

export function partGeometry(name, detail = 1) {
  const key = `${name}:${detail}`;
  if (_partCache.has(key)) return _partCache.get(key);
  const S = detail ? 13 : 4, T = detail ? 10 : 3; // sphere / tube segments (crowd LOD is lean)
  let g;
  switch (name) {
    case 'torso': // shirt: hem, waist, chest, traps, neck opening; elliptical section
      g = mergeParts([
        { g: _lathe([[0.02, 0.0], [0.148, 0.005], [0.158, 0.06], [0.155, 0.16], [0.172, 0.3], [0.19, 0.42], [0.186, 0.5], [0.135, 0.565], [0.068, 0.6]], S, 1.14, 0.66) },
        { g: new THREE.CylinderGeometry(0.162, 0.166, 0.055, S).scale(1.14, 1, 0.66).translate(0, 0.035, 0) }, // hem band
        ...(detail ? [{ g: _sph(0.085, T, 1.15, 0.72, 0.8, -0.155, 0.525, 0) }, { g: _sph(0.085, T, 1.15, 0.72, 0.8, 0.155, 0.525, 0) }] : []), // deltoid caps
      ]); break;
    case 'hoodie':
      g = mergeParts([
        { g: _lathe([[0.02, -0.02], [0.168, -0.01], [0.178, 0.08], [0.176, 0.2], [0.192, 0.34], [0.202, 0.45], [0.19, 0.52], [0.14, 0.575], [0.075, 0.605]], S, 1.16, 0.72) },
        { g: _sph(0.15, T, 1.05, 0.95, 1.0, 0, 0.6, -0.085) }, // resting hood
        { g: _sph(0.11, T, 1.0, 0.55, 0.32, 0, 0.14, 0.125) }, // kangaroo pocket
        { g: _sph(0.09, T, 1.15, 0.75, 0.85, -0.165, 0.525, 0) },
        { g: _sph(0.09, T, 1.15, 0.75, 0.85, 0.165, 0.525, 0) },
      ]); break;
    case 'pelvis':
      g = mergeParts([
        { g: _lathe([[0.02, -0.13], [0.13, -0.12], [0.158, -0.05], [0.162, 0.03], [0.15, 0.09], [0.02, 0.1]], S, 1.08, 0.74) },
      ]); break;
    case 'neck':
      g = mergeParts([{ g: new THREE.CylinderGeometry(0.052, 0.062, 0.14, T).translate(0, 0.6, 0.005) }]); break;
    case 'head': {
      const skin = [1, 1, 1], dark = [0.05, 0.04, 0.04], brow = [0.16, 0.11, 0.08], lip = [0.5, 0.24, 0.22];
      g = mergeParts([
        { g: _sph(0.126, S + 3, 0.9, 1.07, 0.97, 0, 0.01, 0), c: skin }, // skull
        { g: _sph(0.088, T, 0.84, 0.78, 0.92, 0, -0.078, 0.016), c: skin }, // jaw / chin mass
        { g: _sph(0.055, T, 0.9, 0.7, 0.8, 0, -0.045, 0.07), c: [0.97, 0.95, 0.94] }, // cheek / muzzle plane
        { g: new THREE.ConeGeometry(0.02, 0.055, T).rotateX(Math.PI / 2 + 0.35).translate(0, -0.018, 0.122), c: [0.94, 0.9, 0.88] }, // nose
        { g: _sph(0.032, T, 0.45, 0.85, 0.62, -0.112, -0.01, 0), c: skin }, // ears
        { g: _sph(0.032, T, 0.45, 0.85, 0.62, 0.112, -0.01, 0), c: skin },
        { g: _sph(0.016, T, 1.15, 0.62, 0.5, -0.043, 0.018, 0.108), c: dark }, // eyes
        { g: _sph(0.016, T, 1.15, 0.62, 0.5, 0.043, 0.018, 0.108), c: dark },
        { g: new THREE.BoxGeometry(0.042, 0.009, 0.012).rotateZ(0.1).translate(-0.044, 0.052, 0.112), c: brow },
        { g: new THREE.BoxGeometry(0.042, 0.009, 0.012).rotateZ(-0.1).translate(0.044, 0.052, 0.112), c: brow },
        { g: _sph(0.026, T, 1.05, 0.34, 0.5, 0, -0.082, 0.1), c: lip }, // lips
      ]); break;
    }
    case 'hair': // short crop: cap swept back, side/back volume, fringe line
      g = mergeParts([
        { g: new THREE.SphereGeometry(0.134, S, Math.max(3, S * 0.6 | 0), 0, Math.PI * 2, 0, Math.PI * 0.6).scale(0.94, 1.08, 1.0).translate(0, 0.026, -0.014) },
        { g: _sph(0.115, T, 0.96, 0.85, 0.92, 0, -0.015, -0.032) },
        { g: _sph(0.09, T, 1.18, 0.42, 0.62, 0, 0.082, 0.072) }, // fringe sweep
      ]); break;
    case 'hairL': // long: cap plus a tapered fall down the back and side strands
      g = mergeParts([
        { g: new THREE.SphereGeometry(0.136, S, Math.max(3, S * 0.6 | 0), 0, Math.PI * 2, 0, Math.PI * 0.62).scale(0.95, 1.08, 1.0).translate(0, 0.026, -0.014) },
        { g: _lathe([[0.02, -0.42], [0.085, -0.4], [0.108, -0.24], [0.112, -0.06], [0.1, 0.06]], T, 1.02, 0.62, 0, 0, -0.082) },
        { g: _sph(0.07, T, 0.42, 1.7, 0.62, -0.104, -0.14, -0.01) },
        { g: _sph(0.07, T, 0.42, 1.7, 0.62, 0.104, -0.14, -0.01) },
      ]); break;
    case 'beard':
      g = mergeParts([{ g: _sph(0.092, T, 0.88, 0.82, 0.82, 0, -0.088, 0.028) }]); break;
    case 'glasses': {
      const ring = x => new THREE.TorusGeometry(0.033, 0.0045, detail ? 6 : 3, detail ? 18 : 6).translate(x, 0.02, 0.118);
      g = mergeParts([
        { g: ring(-0.044) }, { g: ring(0.044) },
        { g: new THREE.CylinderGeometry(0.004, 0.004, 0.03, 6).rotateZ(Math.PI / 2).translate(0, 0.032, 0.118) },
        { g: new THREE.CylinderGeometry(0.0035, 0.0035, 0.13, 6).rotateX(Math.PI / 2).translate(-0.078, 0.034, 0.05) },
        { g: new THREE.CylinderGeometry(0.0035, 0.0035, 0.13, 6).rotateX(Math.PI / 2).translate(0.078, 0.034, 0.05) },
      ]); break;
    }
    case 'sleeve': // upper arm in the shirt, shoulder cap to elbow
      g = mergeParts([
        { g: _sph(0.072, T, 1, 1.12, 1, 0, -0.015, 0) },
        { g: _tube(0.064, 0.05, 0.27, T, 1.05) },
        { g: new THREE.CylinderGeometry(0.054, 0.056, 0.05, T).translate(0, -0.248, 0) }, // cuff
      ]); break;
    case 'fore': { // forearm, wrist, palm and fingers (skin)
      const parts = [
        { g: _sph(0.044, T, 1, 1, 1, 0, -0.01, 0) }, // elbow
        { g: _tube(0.046, 0.032, 0.24, T, 1.02) },
        { g: _sph(0.052, T, 0.78, 1.12, 0.42, 0, -0.285, 0.004) }, // palm
      ];
      for (let i = 0; i < (detail ? 4 : 0); i++) { // fingers, slight curl (near set only)
        const fx = -0.027 + i * 0.018, fl = 0.042 - Math.abs(i - 1.5) * 0.006;
        parts.push({ g: new THREE.CylinderGeometry(0.0075, 0.0065, fl, 6).rotateX(0.28).translate(fx, -0.345, 0.012) });
      }
      parts.push({ g: new THREE.CylinderGeometry(0.0085, 0.007, 0.04, 6).rotateZ(0.7).rotateX(0.3).translate(0.04, -0.3, 0.016) }); // thumb
      g = mergeParts(parts); break;
    }
    case 'thigh':
      g = mergeParts([
        { g: _sph(0.092, T, 1, 1.05, 1.12, 0, -0.02, 0) },
        { g: _tube(0.088, 0.06, 0.44, T, 1.14) },
        { g: _sph(0.058, T, 1, 0.95, 1.05, 0, -0.435, 0.008) }, // knee
      ]); break;
    case 'shin':
      g = mergeParts([
        { g: _tube(0.06, 0.037, 0.42, T, 1.1) },
        { g: _sph(0.058, T, 0.92, 1.5, 1.0, 0, -0.13, -0.022) }, // calf
        { g: _sph(0.04, T, 1, 0.9, 1, 0, -0.405, 0) }, // ankle
      ]); break;
    case 'foot': // trainer: heel, toe box, bright sole (vertex colour >1 lifts it over the instance tint)
      g = mergeParts([
        { g: _sph(0.075, T, 0.82, 0.58, 1.55, 0, -0.038, 0.038) },
        { g: _sph(0.06, T, 0.92, 0.52, 1.0, 0, -0.045, 0.128) },
        { g: new THREE.BoxGeometry(0.108, 0.026, 0.26).translate(0, -0.072, 0.045), c: [2.4, 2.35, 2.2] },
        { g: new THREE.BoxGeometry(0.07, 0.014, 0.1).rotateX(-0.35).translate(0, -0.012, 0.055), c: [1.9, 1.9, 1.9] }, // laces panel
      ]); break;
    case 'bag': // backpack body with front pocket and grab handle, worn at z=-0.2
      g = mergeParts([
        { g: _lathe([[0.02, 0.06], [0.13, 0.07], [0.158, 0.16], [0.16, 0.3], [0.14, 0.43], [0.08, 0.5], [0.02, 0.52]], S, 1.08, 0.52, 0, 0, -0.205) },
        { g: _sph(0.105, T, 1.0, 1.15, 0.42, 0, 0.2, -0.3) },
        { g: new THREE.TorusGeometry(0.05, 0.012, 6, detail ? 14 : 8, Math.PI).translate(0, 0.5, -0.205) },
      ]); break;
    case 'hipbag':
      g = mergeParts([
        { g: _sph(0.09, T, 0.72, 1.05, 0.5, 0, 0, 0) },
        { g: new THREE.BoxGeometry(0.02, 0.3, 0.012).rotateZ(0.5).translate(0.03, 0.2, 0.01) },
      ]); break;
    case 'lanyard': // strap V, ID card, photo block, blue stripe — colours baked in
      g = mergeParts([
        { g: new THREE.BoxGeometry(0.024, 0.3, 0.008).rotateZ(-0.24).translate(-0.068, 0.43, 0.128), c: [0.12, 0.3, 0.62] },
        { g: new THREE.BoxGeometry(0.024, 0.3, 0.008).rotateZ(0.24).translate(0.068, 0.43, 0.128), c: [0.12, 0.3, 0.62] },
        { g: new THREE.BoxGeometry(0.07, 0.1, 0.008).translate(0, 0.245, 0.132), c: [0.96, 0.95, 0.92] },
        { g: new THREE.BoxGeometry(0.028, 0.036, 0.004).translate(-0.016, 0.27, 0.138), c: [0.48, 0.61, 0.77] },
        { g: new THREE.BoxGeometry(0.07, 0.014, 0.004).translate(0, 0.208, 0.138), c: [0.12, 0.3, 0.62] },
      ]); break;
    default:
      g = mergeParts([{ g: new THREE.BoxGeometry(0.1, 0.1, 0.1) }]);
  }
  _partCache.set(key, g);
  return g;
}

export const HEAD = partGeometry('head', 1);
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
  const part = (name, m) => { const mesh = new THREE.Mesh(partGeometry(name, 1), m); mesh.castShadow = true; return mesh; };
  const hips = new THREE.Group(); root.add(hips);
  const pelvis = part('pelvis', mats.pants); hips.add(pelvis);
  const torso = new THREE.Group(); hips.add(torso);
  const shirt = part('torso', mats.shirt); torso.add(shirt);
  const hoodie = new THREE.Group(); torso.add(hoodie);
  hoodie.add(part('hoodie', mats.hoodie));
  torso.add(part('neck', mats.skin));
  const head = new THREE.Group(); torso.add(head);
  const skullMat = detailMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, envMapIntensity: 0.4 }),
    { key: 'char-skin', mode: 'generic', grain: 0.05, scale: 0.2, bump: 0.15, env: 0.05 });
  const skull = new THREE.Mesh(HEAD, skullMat);
  skull.castShadow = true; head.add(skull);
  const hairS = part('hair', mats.hair); head.add(hairS);
  const hairL = part('hairL', mats.hair); head.add(hairL);
  const bun = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), mats.hair);
  bun.position.set(0, 0.08, -0.12); bun.name = 'bun'; head.add(bun);
  const beard = part('beard', mats.beard); head.add(beard);
  const glasses = part('glasses', mats.glass); head.add(glasses);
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
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.02, 8, 20).rotateX(Math.PI / 2), mats.shirt); collar.position.set(0, 0.585, 0.005); collar.scale.set(1.15, 0.85, 1); shirtTrim.add(collar);
  const placket = box(0.038, 0.36, 0.014, mats.shirt); placket.position.set(0, 0.37, 0.122); shirtTrim.add(placket);
  for (let i = 0; i < 3; i++) {
    const btn = box(0.012, 0.012, 0.008, mats.pocket); btn.position.set(0, 0.48 - i * 0.11, 0.136); shirtTrim.add(btn);
  }
  const pack = part('bag', mats.bag); torso.add(pack);
  const packTrim = new THREE.Group(); torso.add(packTrim);
  for (const sx of [-1, 1]) { // shoulder straps over the chest, over the shoulder, into the pack
    const chest = box(0.07, 0.44, 0.03, mats.bagTrim); chest.position.set(sx * 0.125, 0.34, 0.148); packTrim.add(chest);
    const over = box(0.07, 0.028, 0.34, mats.bagTrim); over.position.set(sx * 0.125, 0.578, -0.03); packTrim.add(over);
    const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.19, 10), mats.bagTrim); bottle.position.set(sx * 0.185, 0.18, -0.205); packTrim.add(bottle);
  }
  const sternum = box(0.19, 0.032, 0.016, mats.bagTrim); sternum.position.set(0, 0.4, 0.166); packTrim.add(sternum);
  const pocketZip = box(0.15, 0.014, 0.012, mats.pocket); pocketZip.position.set(0, 0.29, -0.345); packTrim.add(pocketZip);
  const mainZip = box(0.22, 0.016, 0.03, mats.pocket); mainZip.position.set(0, 0.45, -0.29); packTrim.add(mainZip);
  const sideBag = part('hipbag', mats.side); sideBag.position.set(-0.25, 0.14, 0.05); sideBag.name = 'sidebag'; torso.add(sideBag);

  const limb = (x, y) => { const g = new THREE.Group(); g.position.set(x, y, 0); return g; };
  const armL = limb(-0.245, 0.52), armR = limb(0.245, 0.52);
  const upL = part('sleeve', mats.shirt), upR = part('sleeve', mats.shirt);
  const foreL = limb(0, -0.28), foreR = limb(0, -0.28);
  foreL.add(part('fore', mats.skin));
  foreR.add(part('fore', mats.skin));
  armL.add(upL, foreL); armR.add(upR, foreR); torso.add(armL, armR);

  const thighL = limb(-0.11, 0), thighR = limb(0.11, 0);
  const thM_L = part('thigh', mats.pants), thM_R = part('thigh', mats.pants);
  const pocketL = box(0.08, 0.1, 0.04, mats.pocket); pocketL.position.set(-0.08, -0.16, 0.08); pocketL.name = 'cargo';
  const pocketR = box(0.08, 0.1, 0.04, mats.pocket); pocketR.position.set(0.08, -0.16, 0.08); pocketR.name = 'cargo';
  thighL.add(thM_L, pocketL); thighR.add(thM_R, pocketR);
  const shinL = limb(0, -0.44), shinR = limb(0, -0.44);
  shinL.add(part('shin', mats.pants));
  shinR.add(part('shin', mats.pants));
  const footL = limb(0, -0.42), footR = limb(0, -0.42);
  const shoeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, envMapIntensity: 0.55 });
  shoeMat.color.set('#2a2624');
  footL.add(part('foot', shoeMat)); footR.add(part('foot', shoeMat));
  shinL.add(footL); shinR.add(footR); thighL.add(shinL); thighR.add(shinR); hips.add(thighL, thighR);

  const palmY = -0.3; // palm centre of the shaped forearm; the bar should pass through it
  const palmL = new THREE.Object3D(), palmR = new THREE.Object3D();
  palmL.position.set(0, palmY, 0.02); palmR.position.set(0, palmY, 0.02);
  foreL.add(palmL); foreR.add(palmR);

  // Held-item props in the right palm: a takeaway cup, a plate of food, a phone. Procedural boxes/cylinders,
  // hidden until setHeld() / pose opts ask for one. They ride the forearm, so gestures carry them to the mouth.
  const propMats = {
    cup: M('#e8e2d4', 0.55), sleeve: M('#a9743f', 0.8), lid: M('#3a3a3c', 0.45),
    plate: M('#f0ece2', 0.4), food: M('#c98a3d', 0.85), food2: M('#7a9a3d', 0.85),
    phone: M('#17181a', 0.3, 0.8), screen: M('#9fc4d8', 0.12, 1.0),
    batWood: M('#d9b77c', 0.7), batGrip: M('#23262a', 0.9), batSticker: M('#1d3f7d', 0.5),
    racketFrame: M('#c23b2e', 0.35, 0.7), racketString: M('#e8e6da', 0.6),
    paddleWood: M('#c9a06a', 0.65), paddleRed: M('#b02a24', 0.85), paddleBlack: M('#1c1c1e', 0.85),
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
    const bat = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.3, 8), propMats.batGrip);
    handle.position.y = 0.05;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.6, 0.05), propMats.batWood);
    blade.position.y = -0.38;
    const sticker = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.3, 0.048), propMats.batSticker);
    sticker.position.y = -0.34;
    bat.add(handle, blade, sticker);
    bat.position.set(0.17, 0.02, 0.02); bat.rotation.set(0.3, 0, -0.22); // toe outboard of the leg, visible from behind
    props.bat = bat;
    const racket = new THREE.Group();
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.2, 8), propMats.batGrip);
    grip.position.y = 0.02;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.24, 6), propMats.racketFrame);
    shaft.position.y = -0.24;
    const head = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.006, 6, 24), propMats.racketFrame);
    head.position.y = -0.46; head.scale.y = 1.28;
    racket.add(grip, shaft, head);
    for (let i = -2; i <= 2; i++) { // string bed, sparse enough to read at distance
      const v = new THREE.Mesh(new THREE.BoxGeometry(0.0025, 0.25, 0.0025), propMats.racketString);
      v.position.set(i * 0.038, -0.46, 0); racket.add(v);
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.0025, 0.0025), propMats.racketString);
      h.position.set(0, -0.46 + i * 0.05, 0); racket.add(h);
    }
    racket.position.set(0.02, 0.02, 0.02); racket.rotation.set(0.5, 0, -0.15);
    props.racket = racket;
    const paddle = new THREE.Group();
    const pHandle = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.1, 0.018), propMats.paddleWood);
    pHandle.position.y = 0.01;
    const pBlade = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.008, 20), propMats.paddleWood);
    pBlade.rotation.x = Math.PI / 2; pBlade.position.y = -0.13; pBlade.scale.y = 1;
    const pRed = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.003, 20), propMats.paddleRed);
    pRed.rotation.x = Math.PI / 2; pRed.position.set(0, -0.13, 0.006);
    const pBlack = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.003, 20), propMats.paddleBlack);
    pBlack.rotation.x = Math.PI / 2; pBlack.position.set(0, -0.13, -0.006);
    paddle.add(pHandle, pBlade, pRed, pBlack);
    paddle.position.set(0.02, 0.02, 0.02); paddle.rotation.set(0.45, 0, -0.12);
    props.paddle = paddle;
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
    headBase = [(m.female ? 0.94 : 1) / m.shoulder, m.female ? 0.96 : 1.0, (m.female ? 1.02 : 0.98) / m.deep];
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
    if (helmetOn) { hairS.visible = hairL.visible = bun.visible = false; }
    else {
      const hs = api.look?.hairStyle ?? 'short';
      hairS.visible = hs === 'short'; hairL.visible = hs !== 'short'; bun.visible = hs === 'tied';
    }
    thighL.rotation.set(P.thighL, 0, P.thighZL ?? 0.04); thighR.rotation.set(P.thighR, 0, P.thighZR ?? -0.04);
    shinL.rotation.set(P.kneeL, 0, 0); shinR.rotation.set(P.kneeR, 0, 0);
    footL.rotation.set(P.footL, 0, 0); footR.rotation.set(P.footR, 0, 0);
    armL.rotation.set(P.armL, 0, 0.08 + (P.armZL || 0)); armR.rotation.set(P.armR, 0, -0.08 + (P.armZR || 0));
    foreL.rotation.set(P.elbowL, 0, 0); foreR.rotation.set(P.elbowR, 0, 0);
    const bob = gait > 0.02 && kind !== 'swim' ? Math.abs(Math.cos(phase)) * 0.045 * (0.5 + gait) : Math.sin((t || 0) * 1.8) * 0.006;
    const riding = kind === 'bike' || kind === 'sport' || kind === 'classic' || kind === 'scooter' || kind === 'cycle' || kind === 'pillion';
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
    // Elbow pole in CHARACTER space (down, a little out, a little back), rotated into the world by the
    // root. The old code added the offset in world axes, so the elbow solution depended on the bike's
    // heading: elbows flared horizontal on one heading, tucked across the chest on the opposite one.
    root.getWorldQuaternion(_gP);
    const want = _gS.clone().add(new THREE.Vector3(side * 0.5, -0.85, -0.4).applyQuaternion(_gP));
    const c = project(_gE.clone().sub(_gS)), d = project(want.sub(_gS));
    if (c.lengthSq() < 1e-6 || d.lengthSq() < 1e-6) return;
    c.normalize(); d.normalize(); if (c.dot(d) > 0.999) return;
    _gQ.setFromUnitVectors(c, d);
    arm.parent.updateWorldMatrix(true, false);
    arm.parent.getWorldQuaternion(_gP);
    arm.quaternion.premultiply(_gP.clone().invert().multiply(_gQ).multiply(_gP));
  }
  function solveArms(left, right) {
    // Analytic two-bone IK: elbow target is computed on the shoulder->grip axis
    // circle, in the direction of a WORLD-down pole (plus a little out/back).
    // The old CCD+pole alternation let the reach passes undo the pole, and the
    // pole was in leaned character space: steering at speed (bike banked) put
    // elbows 0.28 m behind and above the shoulder — the ninja-run hands.
    const pairs = [[armL, foreL, palmL, left, -1], [armR, foreR, palmR, right, 1]];
    root.updateMatrixWorld(true);
    root.getWorldQuaternion(_gP);
    const rightV = new THREE.Vector3(1, 0, 0).applyQuaternion(_gP);
    const fwdV = new THREE.Vector3(0, 0, 1).applyQuaternion(_gP);
    for (const [arm, fore, palm, target, side] of pairs) {
      arm.getWorldPosition(_gS); fore.getWorldPosition(_gE); palm.getWorldPosition(_gH);
      const L1 = _gS.distanceTo(_gE), L2 = _gE.distanceTo(_gH);
      const axis = target.clone().sub(_gS);
      let d = axis.length(); if (d < 1e-6) continue; axis.normalize();
      d = Math.min(d, (L1 + L2) * 0.999);
      const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
      const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
      const poleDir = new THREE.Vector3(0, -1, 0)
        .addScaledVector(rightV, side * 0.3).addScaledVector(fwdV, 0.08);
      poleDir.addScaledVector(axis, -poleDir.dot(axis));
      if (poleDir.lengthSq() < 1e-6) poleDir.set(0, -1, 0).addScaledVector(axis, axis.y);
      poleDir.normalize();
      const elbowT = _gS.clone().addScaledVector(axis, a).addScaledVector(poleDir, h);
      const aimBone = (bone, to) => {
        root.updateMatrixWorld(true);
        bone.getWorldPosition(_gO);
        _gA.copy(to).sub(_gO); if (_gA.lengthSq() < 1e-8) return; _gA.normalize();
        _gQ.setFromUnitVectors(new THREE.Vector3(0, -1, 0), _gA);
        bone.parent.getWorldQuaternion(_gP);
        bone.quaternion.copy(_gP.invert().multiply(_gQ));
      };
      aimBone(arm, elbowT);
      aimBone(fore, target);
      aimBone(arm, elbowT);
      aimBone(fore, target);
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

  const JOINTS = { palmL, palmR, elbowL: foreL, elbowR: foreR, shoulderL: armL, shoulderR: armR, head, hips };
  const joint = name => { root.updateMatrixWorld(true); return JOINTS[name]?.getWorldPosition(new THREE.Vector3()) ?? null; };
  const api = {
    root, apply, pose, aim, hold, joint, metrics, look: normalizeLook(look), setHeld, setBigHead,
    get held() { return heldKind; }, get bigHead() { return bigHead; },
  };
  apply(look);
  return api;
}
