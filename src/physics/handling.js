// Vehicle handling: engine, gearbox, brakes, tyres and, for two-wheelers, lean and pitch (wheelies and stoppies).
// Pure maths with no three.js and no meshes, so any model (procedural or Blender) rides the same way. The Garage in
// vehicles.js calls rideBike / driveCar once per substep while the vehicle is on the ground and airBike in the air.
//
// Input per step: { thr 0..1, brk 0..1 (front brake on a bike, foot brake / reverse in a car), rear 0..1 (rear brake
// on a bike, handbrake in a car), steer -1..1 (+ right), lean -1..1 (+ forward, rider's weight), boost }.
//
// Sign conventions match vehicles.js: u forward speed, w rightward slide, Om turn-right yaw rate, lean + = right,
// wh pitch about the contact patch (+ front wheel up = wheelie, - rear wheel up = stoppie).

const G = 9.81, RHO = 1.2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** Front-wheel steer lock (rad) at forward speed u: full lock for parking, winding off with speed so a held
 *  input stays near the front tyres' peak instead of ploughing. Pure, so tests and HUDs can read it. */
export function steerLockFor(m, u) {
  const cap = m.bus ? 0.58 : m.nitro ? 0.55 : 0.7;
  return Math.min(cap, (m.wb * m.mu * G) / Math.max(1, u * u) + 0.09);
}

/** Set / clear the indicator (-1 left, 0 off, +1 right; + matches steer). Resets the auto-cancel accumulator. */
export function setIndicator(v, dir) {
  v.indicator = dir < 0 ? -1 : dir > 0 ? 1 : 0;
  v._indTurn = 0; v._indT = 0; v._indSeen = v.indicator;
  return v.indicator;
}
/**
 * Advance indicator blink + auto-cancel for dt. dHeading is the heading change over the step (heading falls
 * turning right, rises turning left). The indicator cancels once the vehicle has actually turned about 35°
 * the way it was signalling, like a car's stalk cam; signalling the other way restarts the count. Hazard
 * (v.hazard) blinks both sides and never auto-cancels. Returns the blink phase (true = lamps lit), also
 * left on v.indBlink for the mesh / HUD. Pure: no three.js, no allocation.
 */
export function indicatorStep(v, dt, dHeading = 0) {
  if (v._indSeen !== (v.indicator ?? 0)) { v._indSeen = v.indicator ?? 0; v._indTurn = 0; v._indT = 0; }
  if (v.indicator) {
    v._indTurn = (v._indTurn ?? 0) - v.indicator * dHeading;
    if (v._indTurn > 0.6) setIndicator(v, 0);
  }
  const on = !!(v.hazard || v.indicator);
  v._indT = on ? (v._indT ?? 0) + dt : 0;
  v.indBlink = on && v._indT % 0.9 < 0.52;
  return v.indBlink;
}

// Torque curves, 1 at the torque peak; x = rpm / redline. Petrol singles and fours rise to their power near the
// limiter, a diesel pulls hardest low down.
const PETROL = x => Math.max(0.35, 1 - 1.6 * (x - 0.68) ** 2);
const DIESEL = x => Math.max(0.3, 1 - 2.2 * (x - 0.45) ** 2);

/**
 * Published figures for each model: peak power (kW), redline, gear ratios (final drive derived from the top speed
 * unless given), real top speed, driven wheels and rider aids. The scooter has a CVT; the bicycle is pedalled.
 *   abs: true (both wheels), 'front' (front only), false.  tc: traction control.  wc: wheelie control.
 *   rlm: rear-lift mitigation (superbike ABS keeps the rear down unless the rider asks for a stoppie).
 *   front: share of the weight on the front axle (cars).
 */
const SPECS = {
  duke: { kw: 23, rev: 10500, idle: 1500, cyl: 1, eb: 1, gears: [2.833, 1.875, 1.429, 1.143, 0.957, 0.84], abs: true },
  guerrilla: { kw: 29.4, rev: 8750, idle: 1300, cyl: 1, eb: 1.05, gears: [2.75, 1.85, 1.41, 1.14, 0.96, 0.84], abs: true },
  hunter: { kw: 14.9, rev: 6500, idle: 1000, cyl: 1, eb: 1.1, gears: [3.07, 2.0, 1.47, 1.14, 0.97], abs: true },
  mt15: { kw: 13.5, rev: 10500, idle: 1400, cyl: 1, eb: 0.95, gears: [2.833, 1.875, 1.429, 1.143, 0.957, 0.84], abs: 'front' },
  rs457: { kw: 35, rev: 10500, idle: 1500, cyl: 2, eb: 0.85, gears: [2.75, 1.94, 1.5, 1.24, 1.07, 0.96], abs: true, tc: true },
  panigale: { kw: 158, rev: 16000, idle: 1300, cyl: 4, eb: 0.7, gears: [2.714, 2.0, 1.65, 1.42, 1.27, 1.16], abs: true, tc: true, wc: true, rlm: true },
  s1000rr: { kw: 154, rev: 14600, idle: 1300, cyl: 4, eb: 0.7, gears: [2.647, 2.091, 1.727, 1.5, 1.36, 1.261], abs: true, tc: true, wc: true, rlm: true },
  scooter: { kw: 5.9, rev: 8000, idle: 1600, cyl: 1, eb: 0.45, cvt: 2.6, abs: false, cbs: true },
  cycle: { watts: 330, abs: false },
  hatch: { kw: 66, rev: 6200, idle: 800, gears: [3.545, 1.904, 1.233, 0.885, 0.725], fd: 4.1, rgear: 3.25, top: 165, drive: 'fwd', front: 0.61, abs: true },
  sedan: { kw: 89, rev: 6800, idle: 750, gears: [3.142, 1.869, 1.235, 0.948, 0.727, 0.617], fd: 4.3, rgear: 3.0, top: 185, drive: 'fwd', front: 0.6, abs: true },
  suv: { kw: 97, rev: 4200, idle: 750, diesel: true, gears: [4.53, 2.52, 1.55, 1.0, 0.78, 0.63], fd: 4.1, rgear: 4.2, top: 165, drive: 'rwd', front: 0.55, abs: true },
  bus: { kw: 110, rev: 2700, idle: 650, diesel: true, gears: [6.6, 3.8, 2.3, 1.4, 1.0], fd: 5.4, rgear: 6.0, top: 80, drive: 'rwd', front: 0.36, abs: true },
  f1: { kw: 750, rev: 15000, idle: 4000, gears: [3.2, 2.6, 2.15, 1.85, 1.62, 1.44, 1.3, 1.19], rgear: 3, drive: 'rwd', front: 0.45, abs: false, tc: false },
  nascar: { kw: 560, rev: 9200, idle: 1500, gears: [2.2, 1.6, 1.25, 1.0], rgear: 2.5, drive: 'rwd', front: 0.53, abs: false },
};
const DEFAULT_BIKE = { kw: 20, rev: 9500, idle: 1400, cyl: 1, eb: 1, gears: [2.8, 1.9, 1.45, 1.15, 0.97, 0.85], abs: true };
const DEFAULT_CAR = { kw: 70, rev: 6000, idle: 800, gears: [3.5, 1.9, 1.3, 0.95, 0.76], fd: 4.1, rgear: 3.2, drive: 'fwd', front: 0.6, abs: true };

const READY = new Map();
/** The spec for a model with its derived numbers: torque peak, final drive, drag area, shift time. */
export function specFor(key, m) {
  let s = READY.get(key);
  if (s) return s;
  s = { ...(SPECS[key] ?? (m.kind === 'car' ? DEFAULT_CAR : DEFAULT_BIKE)) };
  const two = m.kind !== 'car', vTop = (s.top ?? m.top) / 3.6, M = m.mass, r = m.r;
  s.two = two; s.vTop = vTop;
  s.crr = m.kind === 'cycle' ? 0.005 : two ? 0.015 : 0.012;
  s.eta = s.cvt ? 0.82 : two ? 0.9 : 0.88;
  s.shift = two ? 0.07 : m.bus ? 0.45 : s.kw > 300 ? 0.06 : 0.22;
  let pTop;
  if (s.watts) {
    pTop = s.watts;
  } else {
    s.shape = s.diesel ? DIESEL
      : s.cyl === 1 ? (x => Math.max(0.3, 1 - 2.1 * (x - 0.62) ** 2))
      : s.cyl === 2 ? (x => Math.max(0.32, 1 - 1.9 * (x - 0.66) ** 2))
      : s.cyl === 4 ? (x => Math.max(0.3, 1 - 1.7 * (x - 0.72) ** 2))
      : PETROL;
    let best = 0;
    for (let x = 0.2; x <= 1.0001; x += 0.005) { const p = x * s.shape(x); if (p > best) { best = p; s.pkRpm = x * s.rev; } }
    const wPk = (s.pkRpm * Math.PI) / 30;
    s.tpk = (s.kw * 1000) / (wPk * s.shape(s.pkRpm / s.rev));
    const rpmTop = Math.min(s.rev * 0.97, s.pkRpm * 1.08), wTop = (rpmTop * Math.PI) / 30;
    if (s.cvt) { s.rmin = (wTop * r) / vTop; s.rmax = s.rmin * s.cvt; }
    else if (!s.fd) s.fd = (wTop * r) / (vTop * s.gears[s.gears.length - 1]);
    // Engine speed at the top speed in top gear (power-limited where the gearing allows more).
    const rpmAtTop = s.cvt ? rpmTop : Math.min(s.rev, ((vTop / r) * s.gears[s.gears.length - 1] * s.fd * 30) / Math.PI);
    pTop = s.tpk * s.shape(rpmAtTop / s.rev) * ((rpmAtTop * Math.PI) / 30) * s.eta;
    s.launch = s.idle + (s.diesel ? 0.32 : two ? 0.3 : 0.3) * (s.rev - s.idle);
  }
  // Drag area chosen so the power left after rolling resistance balances drag at the top speed.
  s.cda = Math.max(m.kind === 'cycle' ? 0.3 : two ? 0.3 : 0.55, (2 * (pTop - s.crr * M * G * vTop)) / (RHO * vTop ** 3));
  READY.set(key, s);
  return s;
}

/** Per-gear top speeds in km/h at the redline (CVT/pedals: just the top speed). Pure. */
export function gearTops(key, m) {
  const s = specFor(key, m);
  if (!s.gears) return [Math.round(s.vTop * 3.6)];
  return s.gears.map(gr => Math.round(((s.rev * Math.PI) / 30) * m.r / (gr * s.fd) * 3.6));
}

/** Engine and gearbox. Returns the drive force at the driven wheels (+ forward) and updates v.gear and v.rpm. */
function powertrain(v, s, u, thr, h, boost) {
  const m = v.m, r = m.r, au = Math.abs(u);
  let gain = v.noclip ? (boost ? 8 : 3) : boost && m.nitro ? 1.2 : 1;
  // Battle damage: past 0.75 the engine loses up to half its push and, near 1, misfires in a rough rhythm.
  const dmg = v.damage ?? 0;
  if (dmg > 0.75 && !v.noclip) {
    gain *= 1 - 0.5 * ((dmg - 0.75) / 0.25);
    if (dmg > 0.85) { v._engT = (v._engT ?? 0) + h; gain *= 0.78 + 0.22 * Math.sin(v._engT * 37); }
  }
  if (s.watts) { // pedals: a rider holds about s.watts, with a stronger push to get going
    v.gear = 0; v.rpm = Math.min(110, (au / (2 * Math.PI * r)) * 60 * 2.2);
    return thr * gain * Math.min(190, s.watts / Math.max(au, 1.2));
  }
  if (v.shiftT > 0) v.shiftT -= h;
  let g = v.gear ?? 1;
  if (g === 0) g = 1;
  const wheel = (au / r) * (30 / Math.PI); // wheel rpm
  let ratio, rpm;
  if (s.cvt) {
    // Belt CVT: the pulleys hold the engine near the speed the throttle asks for, inside the belt's range.
    const want = s.idle + thr * (s.pkRpm * 1.02 - s.idle);
    ratio = au > 0.1 ? clamp(((want * Math.PI) / 30) * (r / au), s.rmin, s.rmax) : s.rmax;
    rpm = wheel * ratio; g = 1;
  } else if (g < 0) {
    ratio = (s.rgear ?? s.gears[0]) * s.fd; rpm = wheel * ratio;
  } else {
    ratio = s.gears[g - 1] * s.fd; rpm = wheel * ratio;
    if (v.shiftT <= 0) {
      const hard = thr > 0.6, top = s.gears.length;
      const up = hard ? 0.95 * s.rev : Math.max(s.pkRpm * 0.5, s.idle * 2.4);
      if (rpm > up && g < top) { g++; v.shiftT = s.shift; }
      else if (g > 1) {
        const lower = (rpm * s.gears[g - 2]) / s.gears[g - 1];
        const down = hard ? 0.62 * s.rev : Math.max(s.idle * 1.4, 0.25 * s.rev);
        if (rpm < down && lower < 0.9 * s.rev) { g--; v.shiftT = s.shift * 0.6; }
      }
      ratio = s.gears[g - 1] * s.fd; rpm = wheel * ratio;
    }
  }
  v.gear = g;
  // The clutch slips below the launch speed: the engine holds its revs and still pushes.
  let eng = rpm, slip = false;
  if (rpm < s.launch) { eng = Math.max(rpm, s.idle + thr * (s.launch - s.idle)); slip = true; }
  v.rpm = (v.rpm ?? s.idle) + (Math.min(eng, s.rev * 1.01) - (v.rpm ?? s.idle)) * Math.min(1, h * 14);
  const dir = g < 0 ? -1 : 1;
  // Throttle response: the twistgrip is not instant (ride-by-wire / cable + intake lag, ~60 ms
  // opening, faster closing), so a snapped throttle rolls on instead of stepping.
  const thrS = v.thrS ?? thr;
  v.thrS = s.two ? thrS + clamp(thr - thrS, -h * 30, h * 16) : thr;
  if (v.thrS > 0.02) {
    if (v.shiftT > 0 || (eng >= s.rev && !v.noclip)) return 0;
    // A slipping clutch only passes part of the torque until it locks up.
    const bite = slip && s.two ? 0.5 + 0.5 * clamp(rpm / Math.max(1, s.launch), 0, 1) : 1;
    return dir * ((v.thrS * bite * gain * s.tpk * s.shape(Math.min(1, eng / s.rev)) * ratio * s.eta) / r);
  }
  // Closed throttle: engine braking through the gears once the clutch is in. A big single
  // thumps hard, a four barely drags, a scooter's CVT freewheels.
  if (slip || au < 0.3) return 0;
  return -Math.sign(u) * ((s.tpk * (s.diesel ? 0.3 : 0.22 * (s.eb ?? 1)) * Math.min(1.2, eng / s.rev) * ratio) / r);
}

const drag = (s, M, u) => -Math.sign(u) * (0.5 * RHO * s.cda * u * u + s.crr * M * G * Math.min(1, Math.abs(u) * 4));

// ---------------------------------------------------------------------------------------------------------------
// Two-wheelers
// ---------------------------------------------------------------------------------------------------------------
/**
 * One grounded step of a motorcycle, scooter or bicycle. Steering is by lean: the rider's input sets a lean target,
 * the bike rolls toward it at a rate that slows with speed (the wheels' gyroscopic effect), and the turn follows
 * from the lean (tan(lean) = lateral g). At walking pace it blends to handlebar steering. Each tyre has a friction
 * circle shared by braking, drive and cornering; asking more of the front than it has tucks it (lowside), a rear
 * that slides and suddenly grips throws the rider (highside). Pitch is a rigid body about the rear contact patch
 * (wheelie) or the front one (stoppie): power and leaning back lift the front, the rear brake drops it, hard front
 * braking with the weight forward lifts the rear, and going past the balance point flips the bike.
 * Returns a crash reason when the rider comes off.
 */
export function rideBike(v, h, inp, surf, slope) {
  const m = v.m, s = specFor(v.key, m), M = v.mass, L = m.wb;
  const sh = Math.sin(v.heading), ch = Math.cos(v.heading);
  let u = v.vx * sh + v.vz * ch, w = -v.vx * ch + v.vz * sh;
  const au = Math.abs(u), sgn = u >= 0 ? 1 : -1;
  const cycle = m.kind === 'cycle';

  // A fallen bike just slides on its side.
  if (v.down) {
    const k = Math.max(0, 1 - (0.5 * G * h) / Math.max(0.01, Math.hypot(u, w)));
    u *= k; w *= k; v.w *= Math.max(0, 1 - h * 3); v.wh = 0; v.whV = 0; v.ax = 0; v.ar = 0;
    v.vx = u * sh - w * ch; v.vz = u * ch + w * sh;
    return null;
  }

  // Landing after a jump: the bike has to come down near level and near upright.
  let crash = null;
  if (v.air) {
    v.air = false;
    if (v.ridden && !v.noclip && (v.wh > 0.6 || v.wh < -0.42 || Math.abs(v.lean) > 0.75)) crash = 'Bad landing';
  }

  // Rider's weight: forward moves the centre of mass toward the front axle, back moves it rearward.
  v.wt = (v.wt ?? 0) + (inp.lean - (v.wt ?? 0)) * Math.min(1, h * 7);
  const hc = m.hcg + (cycle ? 0.15 : 0.13) - 0.03 * Math.max(0, -v.wt);
  const ar = L * 0.47 + (cycle ? 0.16 : 0.11) * v.wt, af = L - ar;
  const mu = m.mu * surf;

  // Normal loads from the last step's acceleration (rigid pitch: all on one wheel while the other is in the air).
  const ax0 = v.ax || 0, df = (m.down ?? 0) * u * u;
  let Nf = (M * (G * ar - ax0 * hc)) / L, Nr = M * G - Nf;
  if (v.wh > 0.002) { Nf = 0; Nr = M * G; } else if (v.wh < -0.002) { Nr = 0; Nf = M * G; }
  Nf = Math.max(0, Math.min(M * G, Nf)) + df * 0.5; Nr = Math.max(0, Math.min(M * G, Nr)) + df * 0.5;
  const capF = mu * Nf, capR = mu * Nr;

  // Paddling backwards with the feet: brake held while stopped.
  const paddle = !cycle && inp.brk > 0.2 && inp.thr < 0.05 && u < 0.4 && (u < -0.05 || v._still > 0.25);
  v._still = au < 0.15 && inp.brk > 0.2 ? (v._still ?? 0) + h : 0;

  // Brake levers take a moment to squeeze (about a sixth of a second to full), even from a key.
  v.fbIn = (v.fbIn ?? 0) + clamp((paddle ? 0 : inp.brk) - (v.fbIn ?? 0), -h * 10, h * 6);
  v.rbIn = (v.rbIn ?? 0) + clamp(inp.rear - (v.rbIn ?? 0), -h * 10, h * 7);
  // Stoppie: with the weight forward the rider grabs the front brake fully, and holds the rear up at the angle they
  // want by easing the lever (as a rider does); without it they brake hard but keep the rear down.
  const stT = Math.min(0.12 + 0.14 * Math.max(0, inp.lean), Math.max(0.08, Math.atan2(af, hc) * 0.5));
  const ease = v.wh < -0.002 ? clamp(0.3 + (stT + v.wh) * 5 + 1.6 * (v.whV || 0), 0, 1) : 1;
  // Front brake: a firm squeeze on S, a full grab with the weight forward (that's how a stoppie starts).
  let Ff = 0, Fr = 0;
  v.lockF = false; v.lockR = false; v.wheelspin = false; // not the wheel angle: that is v.spin, owned by vehicles.js sync
  if (v.fbIn > 0.01 && au > 0.05 && !paddle && v.wh <= 0.002) {
    // m.brake: the front brake's decel budget (real 60-0 bands, run 294). Weight thrown forward
    // and a full grab can exceed it toward the stoppie threshold; the tyre still caps the force.
    const capB = m.brake * M * (inp.lean > 0.3 ? 1.3 : 1);
    let want = v.fbIn * ease * capB * (inp.lean > 0.3 ? 1 : 0.85);
    if (s.rlm && inp.lean < 0.3) want = Math.min(want, (M * G * af) / hc * 0.95);
    const abs = s.abs === true || s.abs === 'front';
    // Without ABS a rider squeezing the lever stops short of a lock; a panic grab (weight forward) can lock it.
    if (!abs && inp.lean <= 0.3) want = Math.min(want, 0.97 * capF);
    if (abs) Ff = -sgn * Math.min(want, 0.96 * capF);
    else if (want > capF) { v.lockF = true; Ff = -sgn * 0.75 * capF; }
    else Ff = -sgn * want;
  }
  // Rear brake (and the linked brake on a scooter, which also squeezes the front a little).
  if (v.rbIn > 0.01 && au > 0.05 && v.wh >= -0.002) {
    // Rear brake alone is weak (weight has left it) and shares the tyre's grip circle with
    // cornering: leaned over, a stamped rear brake is trimmed to the grip left over instead of
    // instantly sliding the rear away (ABS / a rider's foot, GTA-forgiving).
    const latUse = clamp(Math.abs(Math.tan(v.lean)) / Math.max(0.2, mu), 0, 1);
    const want = v.rbIn * m.brake * 0.5 * M * Math.sqrt(Math.max(0.12, 1 - latUse * latUse));
    if (s.abs === true) Fr = -sgn * Math.min(want, 0.95 * capR);
    else if (want > capR) { v.lockR = true; Fr = -sgn * 0.75 * capR; }
    else Fr = -sgn * want;
    if (s.cbs && v.wh <= 0.002) Ff += -sgn * Math.min(v.rbIn * m.brake * 0.35 * M, 0.9 * capF);
  }
  // Drive through the rear tyre, limited by its grip (traction control trims it instead of spinning).
  // Wheelie: with the weight back the rider holds the front up near the angle they want by working the throttle
  // (and goes past the balance point if they overdo it with the rear brake off); without it they let it down.
  const balance = Math.atan2(ar, hc), thT = inp.lean < -0.3 ? balance - Math.min(0.3, balance * 0.35) : 0.05;
  // With boost held the rider stops feathering, so a wheelie held that way goes over the top.
  const feather = v.wh > 0.002 && !inp.boost ? clamp(0.3 + (thT - v.wh) * 5 - 1.6 * (v.whV || 0), 0, 1) : 1;
  let Fd = paddle ? -M * 1.4 * Math.max(0, 1 - Math.max(0, -u) / 1.1) : powertrain(v, s, u, inp.thr * feather, h, inp.boost);
  if (s.wc && v.wh > 0.1 && inp.lean > -0.3 && Fd > 0) Fd *= clamp(1 - (v.wh - 0.1) * 6, 0.15, 1);
  // Launch: without the weight back, acceleration is capped just under the front-lift threshold
  // (a real rider feeds the clutch/throttle against the rising front, they do not get 1 g).
  if (!cycle && Fd > 0 && v.wh < 0.02 && inp.lean > -0.3 && !inp.boost)
    Fd = Math.min(Fd, M * Math.min((G * ar / hc) * 0.82, (m.launch ?? 0.55) * G));
  // Leaned over, the rider rolls the throttle on rather than pinning it (run 302): full
  // throttle at full lean used to lowside the rear in ~1.5 s of ordinary W+D riding.
  if (Fd > 0 && Math.abs(v.lean) > 0.25) Fd *= clamp(1.05 - Math.abs(Math.tan(v.lean)) * 0.55, 0.3, 1);
  if (v.wh < -0.002) Fd = 0;
  if (!v.lockR) {
    const room = Math.sqrt(Math.max(0, capR * capR - Fr * Fr));
    if (Math.abs(Fd) > room) {
      if (s.tc || Fd < 0) Fd = Math.sign(Fd) * room * 0.97;
      else { v.wheelspin = true; Fd = Math.sign(Fd) * room * 0.85; }
    }
    Fr += Fd;
  }
  // Braking while leaned shares the rear tyre's grip circle with cornering: the total rear
  // longitudinal force is trimmed to the grip the lean leaves over, so a stamped rear brake
  // tightens the line instead of sliding the rear away (cornering-ABS / a rider's foot).
  if (inp.rear > 0.01 && Math.abs(v.lean) > 0.08 && au > 2.5) {
    const latUse = clamp(Math.abs(Math.tan(v.lean)) / Math.max(0.2, mu), 0, 1);
    const room = capR * Math.sqrt(Math.max(0.05, 1 - latUse * latUse));
    Fr = clamp(Fr, -room, room);
  }

  // Slope and drag.
  let gu = 0, gw = 0;
  if (slope) { const gx = -slope[0] * G, gz = -slope[1] * G; gu = gx * sh + gz * ch; gw = -gx * ch + gz * sh; }
  // Corner scrub (run 302): a hard-leaned tyre drags, so holding full lock scrubs speed and
  // the radius keeps tightening instead of saturating at the lean cap and running wide.
  const scrub = 0.45 * Math.max(0, Math.abs(Math.tan(v.lean)) - 0.55) * smooth(au, 1.5, 5.5);
  const axn = (Ff + Fr + drag(s, M, u)) / M + gu - sgn * scrub;

  // ---- pitch: wheelie (about the rear contact) or stoppie (about the front contact) ----
  const k2 = 0.12;
  // Popping the front: weight back and the throttle snapped open together (a clutch dump on a motorbike, a hard
  // pedal stroke and a pull on the bars on a bicycle) lifts it even on a small engine, in the low gears.
  const back = inp.lean < -0.5, open = inp.thr > 0.5;
  if (back && open && !(v._back && v._open) && au < 22 && (v.gear ?? 1) <= 2 && v.wh < 0.05) v.popT = 0.3;
  v._back = back; v._open = open;
  v.popT = Math.max(0, (v.popT ?? 0) - h);
  // On a bicycle the rider is most of the weight, so leaning back keeps the front up on its own.
  const pull = (v.popT > 0 && open && u > -0.1 && v.whV < 1.2 ? (cycle ? 1.3 : 0.85) : (cycle && v.wh > 0.02 ? clamp(0.75 + (thT - v.wh) * 4 - 1.5 * (v.whV || 0), 0, 1.05) : 0.1) * Math.max(0, -v.wt)) * M * G * ar * (v.wh < balance - Math.min(0.3, balance * 0.35) ? 1 : 0);
  // The epsilon band matters: a residual wh in (0, 0.002] left by hard acceleration used to fall
  // between the two branches (wheelie needs wh > 0.002 or lift, stoppie needed wh <= 0), so the
  // decay branch shrank it toward zero without ever crossing and a stoppie could never start —
  // every bike in creative (gain 3) and the superbikes in normal mode braked flat instead.
  if (u > (v.popT > 0 ? 0.05 : 0.3) && v.wh > -0.002 && (v.wh > 0.002 || M * axn * hc + pull > M * G * ar)) {
    const th = v.wh, I = M * (k2 + ar * ar + hc * hc);
    const xg = ar * Math.cos(th) - hc * Math.sin(th), yg = ar * Math.sin(th) + hc * Math.cos(th);
    const tau = M * axn * yg - M * G * xg + pull - 0.6 * I * (v.whV || 0);
    v.whV = (v.whV || 0) + (tau / I) * h; v.wh = th + v.whV * h;
    if (v.wh <= 0) { v.wh = 0; v.whV = 0; }
  } else if (u > 0.5 && v.wh < 0.002 && (v.wh < -0.002 || -M * axn * hc > M * G * af)) {
    const ph = -v.wh, I = M * (k2 + af * af + hc * hc);
    const xg = af * Math.cos(ph) - hc * Math.sin(ph), yg = af * Math.sin(ph) + hc * Math.cos(ph);
    const tau = -M * axn * yg - M * G * xg + 0.06 * Math.max(0, v.wt) * M * G * af - 0.6 * I * -(v.whV || 0);
    const phV = -(v.whV || 0) + (tau / I) * h;
    v.whV = -phV; v.wh = -(ph + phV * h);
    if (v.wh >= 0) { v.wh = 0; v.whV = 0; }
  } else {
    // Rolling to a stop in a wheelie or stoppie: the wheel drops back.
    v.wh = (v.wh || 0) * Math.max(0, 1 - h * 6); v.whV = 0;
  }
  if (!v.noclip && v.ridden) {
    if (v.wh > Math.atan2(ar, hc) + 0.32) crash = crash ?? 'Looped the wheelie';
    if (v.wh < -0.95) crash = crash ?? 'Went over the bars';
  }
  if (v.noclip) {
    // Creative suppresses the crash, so without a clamp a Shift-held wheelie (feathering off)
    // somersaulted forever — wh past 4.6 rad, palms 0.4-0.85 m off the grips. Hold it at the
    // angle that would have looped it instead.
    const whMax = Math.atan2(ar, hc) + 0.32;
    if (v.wh > whMax) { v.wh = whMax; v.whV = Math.min(v.whV || 0, 0); }
    if (v.wh < -0.95) { v.wh = -0.95; v.whV = Math.max(v.whV || 0, 0); }
  }

  // ---- lean and turn (run 294 revamp) ----
  // Two regimes, blended: at walking pace the bars steer directly (full lock per class: a scooter
  // turns inside a superbike, whose clip-ons barely move), and the lean is whatever the kinematic
  // turn needs. At speed the rider countersteers: input is lean demand, the bike rolls toward it
  // with roll inertia (a chicane flick is fast, never instant), and the turn follows from the lean
  // actually achieved, tan(lean) = v^2/(gR) — so radius is a consequence, not a setting.
  const stand = au < 1.0 && inp.thr < 0.05;
  v.feetDown = au < 1.4 && inp.thr < 0.05 && !cycle;
  const tanMax = Math.min(m.lean ?? 1.1, 1.12 * mu); // lateral peak sits above longitudinal mu
  const leanMax = Math.atan(tanMax);
  const t = smooth(au, 1.5, 5.5);
  const lock = m.lock ?? (cycle ? 0.75 : 0.6);
  const deltaK = inp.steer * lock * (1 - 0.45 * smooth(au, 1, 6));
  const OmK = (u * Math.tan(deltaK)) / L;
  const phiK = Math.atan((u * OmK) / G);
  // Lean demand curve: fine around centre for analogue sticks, full travel is full lean.
  const demand = Math.sign(inp.steer) * Math.pow(Math.abs(inp.steer), 0.92);
  let phiT = stand ? 0 : clamp(t * demand * leanMax + (1 - t) * phiK, -leanMax, leanMax);
  // Braking stands the bike up (the front tyre's braking force acts below the steering axis and
  // the rider must add bar pressure to hold lean); throttle settles it a touch deeper. Holding
  // the same input through a trail-brake therefore widens the lean while the falling speed
  // tightens the radius — the real trade, not a scripted radius.
  if (t > 0.05 && Math.abs(v.lean) > 0.03)
    phiT *= 1 - 0.38 * clamp(-axn / 9, 0, 1) * t + 0.04 * clamp(axn / 6, 0, 1) * t;
  // Camber: a side slope tips the effective vertical; the bike leans into the hill to compensate.
  if (slope && t > 0.05) phiT = clamp(phiT - clamp(gw / G, -0.35, 0.35) * 0.35 * t, -leanMax, leanMax);
  if (v.wh > 0.05) phiT *= 0.6; // on one wheel you steer with small weight shifts
  // Roll dynamics: class roll rate (sport flicks, classic ambles), slowing a little with speed
  // (gyroscopic stability) and with mass. Damping under 1 so a flick overshoots a degree, not ten.
  const wn = ((m.roll ?? 6.4) * 1.45) / (1 + au / 70) * Math.sqrt(240 / Math.max(140, M));
  v.leanV = (v.leanV || 0) + (wn * wn * (phiT - v.lean) - 2 * 0.88 * wn * (v.leanV || 0)) * h;
  v.leanV = clamp(v.leanV, -3.4, 3.4);
  v.lean = clamp(v.lean + v.leanV * h, -1.15, 1.15);
  // Hang-off (run 302): past ~70% input the rider hangs further inside, so effective lean
  // keeps growing through the last quarter of travel instead of flattening at the bike's
  // lean cap — the restraint Ivy felt. Full hold is full turn, progressively.
  const hang = 0.10 * clamp(surf, 0.4, 1) * smooth(Math.abs(inp.steer), 0.7, 1) * t * Math.min(1, Math.abs(v.lean) / Math.max(0.1, leanMax));
  v.effLean = v.lean + Math.sign(v.lean) * hang;
  let Om = t * ((G * Math.tan(v.effLean)) / Math.max(au, 1)) * sgn + (1 - t) * OmK;

  // ---- grip: friction circles at both tyres ----
  const aLat = u * Om;
  // Lateral force follows the load each tyre actually carries: braking loads the front, so the
  // front does the cornering too (the fixed geometric split made the unloaded rear "slide" and
  // lowside under any trail-brake, and the unloaded front tuck under throttle — run 294).
  const loadShareF = Nf > 1 ? Nf / Math.max(1, Nf + Nr) : 0;
  const Fyf = M * aLat * loadShareF, Fyr = M * aLat * (1 - loadShareF);
  const useF = Nf > 1 ? Math.hypot(Fyf, Ff) / (capF * 1.55 * (v.lockF ? 0.35 : 1)) : 0;
  const useR = Math.hypot(Fyr, Fr) / Math.max(1, capR * 1.55 * (v.lockR ? 0.45 : v.wheelspin ? 0.8 : 1));
  const prevR = v.useR ?? 0; v.useR = useR;
  if (useF > 1.02 && au > 3) v.slideF = (v.slideF || 0) + h; else v.slideF = Math.max(0, (v.slideF || 0) - h * 2);
  if (useR > 1 && au > 2.5) v.slideR = (v.slideR || 0) + h; else v.slideR = Math.max(0, (v.slideR || 0) - h * 1.5);
  if (useF > 1.02) Om *= 1 / useF; // the front washes wide before it goes
  let wWant = 0;
  if (useR > 1 && au > 2.5) {
    const ex = Math.min(1.5, useR - 1);
    Om += Math.sign(aLat || inp.steer) * ex * 0.8; // the tail steps out
    wWant = -Math.sign(aLat || inp.steer) * Math.min(4, ex * au * 0.35);
  }
  w += (wWant - w) * Math.min(1, h * (useR > 1 ? 4 : 12));
  if (v.ridden && !v.noclip && !cycle) {
    if (v.slideF > (Math.abs(v.lean) > 0.12 ? 0.12 : 0.5) && (Math.abs(v.lean) > 0.12 || v.lockF)) crash = crash ?? 'Lowside: the front tyre tucked';
    if (v.slideR > 0.7 && Math.abs(v.lean) > 0.35) crash = crash ?? 'Lowside: the rear slid away';
    if (prevR > 1.2 && useR < 0.85 && v.slideR > 0.12 && Math.abs(v.lean) > 0.4 && inp.thr < 0.1) crash = crash ?? 'Highside';
  }
  if (cycle && v.ridden && v.slideF > 0.25 && Math.abs(v.lean) > 0.2) crash = crash ?? 'Lowside';
  // Slide state for smoke / screech / stunt events: drift angle is the velocity's angle to the heading.
  v.slide = w;
  v.driftAngle = Math.atan2(w, Math.max(0.5, Math.abs(u)));
  v.drifting = au > 6 && Math.abs(v.driftAngle) > 0.18;
  v.screech = clamp(Math.max(useF, useR) - 0.82, 0, 1) * smooth(au, 3, 8) * (v.lockF || v.lockR || v.wheelspin ? 1 : 0.7);

  // ---- integrate ----
  let u2 = u + axn * h;
  if (!paddle && inp.thr < 0.05 && Math.sign(u2) !== Math.sign(u) && au > 0) u2 = 0;
  // Feet down at a crawl: with no throttle a stopped (or stopping) bike holds on a grade instead
  // of rolling away backwards — it reached -6.2 m/s in 4 s on an 18% slope, -2.6 on 8%, and a
  // coast to a stop uphill rolled back through the junction. Cars already hold via rolling
  // resistance; a rider's feet do the same job. Steeper than ~25% still rolls, and paddling
  // backwards on the front brake is unaffected.
  if (!paddle && inp.thr < 0.05 && Math.abs(u2) < 0.5 && Math.abs(gu) < 2.45)
    u2 = Math.abs(u2) < 0.06 ? 0 : u2 * Math.max(0, 1 - h * 6);
  if (paddle) u2 = Math.max(u2, -1.1);
  w += gw * h * 0.2;
  v.ax = axn; v.ar = u2 * Om;
  // Handlebar angle for the mesh and the rider's hands: at speed the steady angle is the turn's
  // own geometry (atan(wheelbase/R), a degree or two), but initiating or changing lean shows the
  // countersteer first — the bar pushes the wrong way, the bike rolls, then the wheel steers in.
  // At walking pace it is the direct bar angle, with trail flop pulling it toward full lock.
  const flop = (1 - t) * clamp(v.lean, -0.5, 0.5) * 0.35 * smooth(au, 0.2, 1.2) * (1 - smooth(au, 1.2, 3));
  const barWant = t * Math.atan((L * Om) / Math.max(au, 1)) * sgn + (1 - t) * deltaK
    - 0.17 * t * (phiT - v.lean) - 0.035 * t * (v.leanV || 0) + flop;
  v.steer += (barWant - v.steer) * Math.min(1, h * 14);
  // Velocity rotates with the heading (run 302): expressing u2/w in the pre-turn frame
  // lost |w|*Om of forward speed every step to projection — the harder the turn, the
  // more speed bled away, so full lock collapsed to a crawl. Tyres rotate the velocity
  // vector with the bike; w remains the drift component in the new frame.
  const sh2 = Math.sin(v.heading - Om * h), ch2 = Math.cos(v.heading - Om * h);
  v.vx = u2 * sh2 - w * ch2; v.vz = u2 * ch2 + w * sh2; v.w = -Om;
  return crash;
}

/** A two-wheeler in the air: throttle spins the rear wheel up and lifts the nose, the rear brake drops it, and the
 *  rider's weight shifts it too. */
export function airBike(v, h, inp) {
  v.air = true;
  const acc = 2.2 * inp.thr - 3.0 * inp.rear - 2.4 * inp.lean;
  v.whV = clamp((v.whV || 0) + acc * h - (v.whV || 0) * h * 0.4, -2.5, 2.5);
  v.wh = clamp((v.wh || 0) + v.whV * h, -1.2, 1.2);
  v.leanV = (v.leanV || 0) * Math.max(0, 1 - h * 2);
  v.lean += (inp.steer * 0.25 - v.lean) * Math.min(1, h * 1.5);
  const s = specFor(v.key, v.m);
  if (!s.watts) powertrain(v, s, v.v, inp.thr, h, inp.boost); // revs and gear keep up with the wheel
}

// ---------------------------------------------------------------------------------------------------------------
// Cars
// ---------------------------------------------------------------------------------------------------------------
/**
 * One grounded step of a car: engine and gearbox to the driven axle, brakes with front bias and ABS (or locking
 * wheels without it), handbrake that locks the rear, load transfer front-to-back and side-to-side with tyre load
 * sensitivity (a tall heavy car understeers), and a tyre curve that peaks at about 6 degrees of slip and falls
 * off when sliding. Each axle shares its grip between braking or drive and cornering. S brakes, then engages
 * reverse once the car has stopped; W brakes when reversing.
 */
export function driveCar(v, h, inp, surf, slope) {
  const m = v.m, s = specFor(v.key, m), M = v.mass, L = m.wb, I = v.inertia;
  const b = L * s.front, a = L - b; // CoG to the front axle (a) and to the rear axle (b)
  const sh = Math.sin(v.heading), ch = Math.cos(v.heading);
  let u = v.vx * sh + v.vz * ch, w = -v.vx * ch + v.vz * sh, Om = -v.w;
  const au = Math.abs(u), sgn = u >= 0 ? 1 : -1;
  v.air = false;

  // Gear selection: S at a standstill engages reverse, W puts it back in first.
  if ((v.gear ?? 1) >= 0 && inp.brk > 0.2 && inp.thr < 0.05 && au < 0.6) { v._still = (v._still ?? 0) + h; if (v._still > 0.2) { v.gear = -1; v._still = 0; } }
  else if (v.gear < 0 && inp.thr > 0.2 && u > -0.6) v.gear = 1;
  else v._still = 0;
  const rev = v.gear < 0;
  const thr = rev ? inp.brk : inp.thr, brk = rev ? (u < -0.3 ? inp.thr : 0) : inp.brk;

  // Steering: speed-sensitive lock (full lock to park, a few degrees at speed) with self-centring return —
  // the wheel winds on at a hand's pace and unwinds faster, damped so it never snaps or oscillates. A badly
  // damaged car pulls gently to its bent side (v.damagePull, set on impact) and must be held straight.
  const lock = steerLockFor(m, u);
  let want = inp.steer * lock;
  if ((v.damage ?? 0) > 0.75 && !v.noclip) want += (v.damagePull ?? 0) * 0.04 * smooth(v.damage, 0.75, 1) * smooth(au, 1, 4);
  const returning = Math.abs(want) < Math.abs(v.steer) && Math.sign(want || v.steer) === Math.sign(v.steer);
  const rate = returning ? 5.2 : 3.4;
  v.steer += clamp((want - v.steer) * Math.min(1, h * (returning ? 16 : 11)), -rate * h, rate * h);
  const delta = v.steer;
  v.steerLock = lock;

  // Loads.
  const hcg = m.hcg, track = m.track ?? 1.5, mu = m.mu * surf, df = (m.down ?? 0) * u * u;
  const ax0 = v.ax || 0, ay0 = v.ar || 0;
  const Nf = Math.max(0.1 * M * G, (M * (G * b - ax0 * hcg)) / L + df * 0.4);
  const Nr = Math.max(0.1 * M * G, (M * (G * a + ax0 * hcg)) / L + df * 0.6);
  // Side-to-side transfer per axle (front takes a little more with its anti-roll bar); tyres grip less per kg as
  // load rises, so the axle's total grip drops as it loads one side.
  const axleCap = (N, share, N0) => {
    const d = Math.min(N / 2, (M * Math.abs(ay0) * hcg * share) / track), o = N / 2 + d, i = N / 2 - d;
    const k = n => mu * (1 - 0.12 * (n / N0 - 1));
    return k(o) * o + k(i) * i;
  };
  // Road cars are set up to understeer at the limit (stiffer front anti-roll bar, rear tyres with a little more
  // grip in hand) so a held corner washes wide instead of spinning; a lift, a locked rear or the handbrake breaks it.
  let capF = axleCap(Nf, 0.64, (M * G * b) / L / 2), capR = axleCap(Nr, 0.36, (M * G * a) / L / 2) * (s.drive === 'rwd' && m.nitro ? 1.04 : 1.12);

  // Brakes and handbrake.
  let Fxf = 0, Fxr = 0, lockF = false, lockR = false;
  if (brk > 0 && au > 0.05) {
    const want = brk * m.brake * M, bias = 0.68;
    const wf = want * bias, wr = want * (1 - bias);
    if (s.abs) { Fxf = -sgn * Math.min(wf, 0.95 * capF); Fxr = -sgn * Math.min(wr, 0.95 * capR); }
    else {
      if (wf > capF) { lockF = true; Fxf = -sgn * 0.8 * capF; } else Fxf = -sgn * wf;
      if (wr > capR) { lockR = true; Fxr = -sgn * 0.8 * capR; } else Fxr = -sgn * wr;
    }
  }
  if (inp.rear > 0 && au > 0.3) { lockR = true; Fxr = -sgn * 0.8 * capR; }

  // Drive to the driven axle(s), traction-limited (wheelspin keeps less of the grip than a rolling tyre).
  let spin = false;
  const Fd = powertrain(v, s, u, thr, h, inp.boost);
  const push = (F, cap, have) => {
    const room = Math.sqrt(Math.max(0, cap * cap - have * have));
    if (Math.abs(F) > room) { if (F > 0) spin = true; return Math.sign(F) * room * (F > 0 ? 0.85 : 0.97); }
    return F;
  };
  if (s.drive === 'fwd') { if (!lockF) Fxf += push(Fd, capF, Fxf); }
  else if (s.drive === 'awd') { if (!lockF) Fxf += push(Fd * 0.4, capF, Fxf); if (!lockR) Fxr += push(Fd * 0.6, capR, Fxr); }
  else if (!lockR) Fxr += push(Fd, capR, Fxr);
  v.wheelspin = spin;

  // Lateral tyre forces from slip angles. A locked or spinning tyre keeps only a little side grip.
  const latCap = (cap, Fx, locked, spun) => (locked ? 0.3 * cap : Math.sqrt(Math.max(0, cap * cap - Fx * Fx)) * (spun ? 0.75 : 1));
  const Df = latCap(capF, Fxf, lockF, spin && s.drive !== 'rwd');
  let Dr = latCap(capR, Fxr, lockR, spin && s.drive !== 'fwd');
  // Drift manners: the handbrake breaks the rear loose (less side grip again), but counter-steering into the
  // slide feeds grip back so the driver can catch and hold it instead of spinning — GTA rules, not sim rules.
  const beta = Math.atan2(w, Math.max(0.5, au));
  if (inp.rear > 0 && au > 4) Dr *= inp.steer * beta < -0.05 ? 1.5 : 0.72;
  else if (Math.abs(beta) > 0.18 && inp.steer * beta < -0.05) Dr *= 1.3;
  const ue = Math.max(au, 0.5);
  const aF = Math.atan2(w + Om * a, ue) - (lockF ? 0 : delta) * sgn, aR = Math.atan2(w - Om * b, ue);
  const tyre = (al, D, c = 1.35) => -Math.sign(al) * D * Math.sin(c * Math.atan(22 * Math.abs(al)));
  const Fyf = tyre(aF, Df), Fyr = tyre(aR, Dr, lockR ? 1.35 : 1.2);

  let gu = 0, gw = 0;
  if (slope) { const gx = -slope[0] * G, gz = -slope[1] * G; gu = gx * sh + gz * ch; gw = -gx * ch + gz * sh; }
  const cd = Math.cos(delta), sd = Math.sin(delta);
  // Low-speed blend factor, shared with the kinematic yaw below. The front tyre's lateral force
  // must not scrub against the drive force at a crawl: with the slip-angle floor (ue >= 0.5) it
  // saturates at parking speeds, and -Fyf*sd cancelled the engine — a hatch at full lock would
  // not pull away below ~0.75 throttle (v ~ 0.00 after 3 s), bus below ~0.35.
  const tLow = smooth(au, 2.5, 5.5);
  const du = (Fxf * cd - Fyf * sd * tLow + Fxr + drag(s, M, u)) / M + gu;
  const dw = (Fyf * cd + Fxf * sd + Fyr) / M + gw;
  const dOm = (a * (Fyf * cd + Fxf * sd) - b * Fyr) / I;
  let u2 = u + du * h, w2 = w + dw * h, Om2 = Om + dOm * h;
  // Low speed: exact rolling geometry (the tyres can't be read reliably at a crawl), blended in below ~5 m/s.
  const t = tLow;
  if (t < 1) {
    const OmK = (u2 * Math.tan(lockF ? 0 : delta)) / L, wK = OmK * b;
    Om2 = Om2 * t + OmK * (1 - t); w2 = w2 * t + wK * (1 - t);
  }
  if (thr < 0.05 && Math.abs(u2) < 0.08 && Math.sign(u2) !== Math.sign(u)) u2 = 0;
  if (brk > 0 && Math.sign(u2) !== Math.sign(u)) u2 = 0;
  if (rev) u2 = Math.max(u2, -(m.bus ? 4 : 6));
  // Deep-drift yaw damping: past ~30° of slide the spin bleeds off, so a held handbrake turn stays a slide.
  const beta2 = Math.atan2(w2, Math.max(0.5, Math.abs(u2)));
  if (Math.abs(beta2) > 0.52) Om2 *= Math.max(0, 1 - h * Math.min(1, Math.abs(beta2) - 0.52) * 1.6);
  v.slide = w2; v.driftAngle = beta2;
  v.drifting = Math.abs(u2) > 6 && Math.abs(beta2) > 0.18;
  const slip = Math.max(Math.abs(Math.atan2(w + Om * a, ue) - delta * sgn), Math.abs(Math.atan2(w - Om * b, ue)));
  v.screech = clamp((slip - 0.09) / 0.22, 0, 1) * smooth(au, 3, 8);
  if (lockR && au > 5) v.screech = Math.max(v.screech, 0.55);
  if (spin && au > 2) v.screech = Math.max(v.screech, 0.4);
  v.ax = (u2 - u) / h; v.ar = u2 * Om2;
  v.vx = u2 * sh - w2 * ch; v.vz = u2 * ch + w2 * sh; v.w = -Om2;
  return null;
}
