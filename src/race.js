// College-mate circuit racing on the Hosur Road Loop (run 175): the
// circuit itself is real roads only (src/race-circuit.js, run 174 —
// HP Avenue break to the Beratena station-end turnaround and back, no
// invented median gaps). Three AI mates spawn on real live vehicles and
// drive them through Garage.drive with steering/throttle inputs, so
// they obey the same handling, collision and median barrier as the
// player. Progress for everyone is arc-length along the loop; the
// player's is projected from their real position in a window around
// their last progress, so the opposite carriageway (~19 m away across
// the barrier) can never steal the projection or fake a lap.
import { CIRCUIT, circuitLengths, circuitPointAt } from './race-circuit.js';
import { busyWorld } from './interplay.js';
import { hint } from './touch.js';
import { clamp, esc, savedRecord } from './util.js';
import { MODELS } from './vehicles.js';
import { alongPiece, toPiece } from './world/outline.js';

const { seg, total: LAP } = circuitLengths();
const CUM = [0];
for (const s of seg) CUM.push(CUM[CUM.length - 1] + s);

export const RACERS = [
  { name: 'Arjun', model: 'duke', top: 27.5, lane: -2.6, skill: 1.0 },
  { name: 'Meera', model: 'mt15', top: 26.0, lane: 2.6, skill: 0.97 },
  { name: 'Kiran', model: 'hatch', top: 24.5, lane: 0.4, skill: 0.94 },
];
const REWARDS = [1500, 900, 500, 300]; // by finishing position

/** Corner speed at each circuit point from its heading change (m/s). */
export const CORNER = CIRCUIT.points.map((p, i) => {
  const a = CIRCUIT.points[(i + CIRCUIT.points.length - 1) % CIRCUIT.points.length];
  const b = CIRCUIT.points[(i + 1) % CIRCUIT.points.length];
  const h1 = Math.atan2(p[0] - a[0], p[1] - a[1]);
  const h2 = Math.atan2(b[0] - p[0], b[1] - p[1]);
  const turn = Math.abs(Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1)));
  return clamp(30 - turn * 22, 6.5, 30); // turnaround ~6.5, sweepers ~30
});

/** Speed an AI mate may carry at arc-length s: its top speed, braked
 *  down for every corner within braking reach ahead. */
export function targetSpeed(s, top) {
  let v = top;
  for (let i = 0; i < CIRCUIT.points.length; i++) {
    let d = CUM[i] - (((s % LAP) + LAP) % LAP);
    if (d < -LAP / 2) d += LAP;
    if (d < -4 || d > 220) continue;
    const allow = Math.sqrt(CORNER[i] ** 2 + 2 * 2.2 * Math.max(0, d));
    if (allow < v) v = allow;
  }
  return v;
}

/** Project (x,z) onto the loop near arc-length nearS (unwrapped, so the
 *  result can cross lap boundaries). Returns { s, dist } or null when
 *  nothing on the loop is within reach of the window. */
export function projectS(x, z, nearS = null) {
  let best = null;
  for (let i = 0; i < CIRCUIT.points.length; i++) {
    const p = CIRCUIT.points[i], q = CIRCUIT.points[(i + 1) % CIRCUIT.points.length];
    const dist = toPiece(x, z, p, q);
    let s = CUM[i] + seg[i] * alongPiece(x, z, p, q);
    if (nearS != null) {
      while (s - nearS > LAP / 2) s -= LAP;
      while (s - nearS < -LAP / 2) s += LAP;
      if (Math.abs(s - nearS) > 160) continue; // window: no carriageway theft
    }
    if (!best || dist < best.dist) best = { s, dist };
  }
  return best;
}

/** Fastest pace progress may move at, derived from the roster so a
 *  faster model can never silently outrun the gate (run 240: the old
 *  flat 50 m/s was calibrated on the 175 km/h sedan, but the world
 *  parks a 299 km/h Panigale and a 350 km/h Formula car — racing one
 *  at full chat rejected every projection, froze progress at the
 *  anchor and read "off course" down the Hosur straight). The 12%
 *  margin covers nitro boost and downhill overspeed past the spec
 *  top speed. */
const PACE_CAP = Math.max(...Object.values(MODELS).map(m => m.top)) / 3.6 * 1.12;

/** Accept a progress projection only on the carriageway at driving
 *  pace (runs 206/209): within 14 m of the racing line (road plus
 *  verge; the carriageway is ~12 m wide) and moving no faster per
 *  frame than the fastest vehicle allows (PACE_CAP), plus a small
 *  projection-geometry epsilon. The epsilon is dt-scaled too (full
 *  0.35 m only at 30 fps and below): a flat per-frame epsilon is
 *  free distance that grows with frame rate — run 206's +3 m slack
 *  let 3 m hops at 60 fps (180 m/s) count as driving, and mates had
 *  no bound at all — any jump inside the projection window counted,
 *  a mate knocked onto a parallel road 40 m away kept gaining, and
 *  the old backward ratchet (max(m.s - 2, proj.s)) lost progress per
 *  FRAME, twice as fast at 60 fps as at 30. Returns the accepted s,
 *  or null to hold progress where it was until the racer rejoins
 *  near it. Shared by player and mates so the two cannot drift
 *  apart again. */
function advanceS(prevS, proj, dt) {
  if (!proj || proj.dist > 14) return null;
  return Math.abs(proj.s - prevS) <= PACE_CAP * dt + 0.35 * Math.min(1, dt * 30) ? proj.s : null;
}

export const formatTime = sec => {
  if (!Number.isFinite(sec) || sec <= 0) return '—';
  // Round to tenths before splitting (run 244): 59.97 split first gave
  // m=0, s=59.97, which toFixed(1) rounds to "60.0" — a 1:59.97 lap
  // read "1:60.0" in the HUD and banner.
  const t = Math.round(sec * 10) / 10;
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
};

/** Race position: a mate who already finished stays ahead even if they
 *  crash after the line and the player passes their arc-length. */
/** A mate who finished in this very tick crossed before the player
 *  (mates are driven first each update), so <= counts him ahead —
 *  strict < handed the player the win and P1 reward (run 193). */
export function racePosition(meS, mates, raceT) {
  return 1 + mates.filter(m => (m.finished && m.finished <= raceT) || (!m.finished && m.s > meS)).length;
}

/** Stuck-mate recovery state machine (run 182): mates drive real
 *  vehicles through real traffic and the concrete median, so one can
 *  wedge nose-first and sit at full throttle forever, never finishing.
 *  Wedged (wanting pace, barely moving) for 2.5 s -> reverse out for
 *  1.4 s (car reverse gear / bike paddle, both on the brk input);
 *  wedged again soon after -> reset onto the racing line. A fallen
 *  bike cannot reverse itself upright, so it resets directly. Brief
 *  stops decay twice as fast as they build, so traffic queues and
 *  repeated nudges never accumulate into a trigger. Mutates the mate's
 *  recovery fields; returns 'drive' | 'reverse' | 'reset'. */
export function mateRecovery(m, dt, speed, want, down = false) {
  m.stuckT = m.stuckT ?? 0; m.revT = m.revT ?? 0; m.revCool = m.revCool ?? 0;
  if (m.revCool > 0) m.revCool = Math.max(0, m.revCool - dt);
  if (m.revT > 0) { m.revT -= dt; return 'reverse'; }
  // A fallen bike resets even when traffic caps want under the gate
  // (run 215): it cannot reverse upright, and queueing mates behind
  // it kept the cap low forever once mates actually stayed on line.
  const wedged = (want >= 6 || down) && Math.abs(speed) < 0.8;
  m.stuckT = wedged ? m.stuckT + dt : Math.max(0, m.stuckT - dt * 2);
  if (m.stuckT < 2.5) return 'drive';
  m.stuckT = 0;
  if (down || m.revCool > 0) { m.revCool = 0; return 'reset'; }
  m.revT = 1.4; m.revCool = 14;
  return 'reverse';
}

/** Half-length/half-width of an obstacle's real footprint, or null
 *  for a person (no model). Obstacles carry their model three ways —
 *  traffic m=key, student/parked key, live m=model object — and the
 *  auto-rickshaw has no MODELS entry, so it keeps its crash box.
 *  A parked record's m is its instance Matrix4, not a model (run 278):
 *  reading any object m as a model gave NaN footprints, spotScore
 *  returned NaN, and every placement read that as clear — grid spawn,
 *  countdown restore and wedge reset never actually cleared anything
 *  with the real parked list present. Only an m with real dimensions
 *  is a model; anything else falls through to the key.
 *  Shared by mateTraffic (run 274) and every mate placement below
 *  (run 276) so the two cannot drift apart again. */
function footOf(o) {
  const m = typeof o?.m === 'object' && Number.isFinite(o.m.len) && Number.isFinite(o.m.width)
    ? o.m : MODELS[typeof o?.m === 'string' ? o.m : o?.key];
  if (m) return { hl: m.len / 2, hw: m.width / 2 };
  if (o?.m === 'auto' || o?.key === 'auto') return { hl: 1.33, hw: 0.66 };
  return null;
}

/** Placement clearance for a mate of `model` at (px, pz) facing
 *  `heading`, as the worst ratio over all obstacles: >= 1 is clear,
 *  below 1 the footprints overlap (run 276). Grid spawn and countdown
 *  restore used a 4.5 m centre circle and wedge reset fixed
 *  1.9/5.2 m axes, so a 10.4 m bus centred 5.5 m ahead of a slot —
 *  tail 0.3 m from the slot centre, inside the mate — was accepted
 *  by all three, while a bus 3 m to the side (beside the slot, not
 *  on it) pushed the mate off his slot. Vehicle obstacles now clear
 *  by projected footprint plus 0.3 m; people keep the old reset
 *  bubble (5.2 m fore-aft, 1.9 m side) so a mate never lands on a
 *  student. The ratio doubles as the reset search's least-bad score. */
function spotScore(px, pz, heading, model, obstacles, self = null, refY = null) {
  const M = MODELS[model];
  const mine = { hl: M.len / 2, hw: M.width / 2 };
  const sh = Math.sin(heading), ch = Math.cos(heading);
  let score = Infinity;
  for (const o of obstacles ?? []) {
    if (!o || o === self) continue;
    if (Number.isFinite(refY) && Number.isFinite(o.y) && Math.abs(o.y - refY) > 3.5) continue;
    const rx = o.x - px, rz = o.z - pz;
    const fwd = rx * sh + rz * ch, side = rx * ch - rz * sh;
    const theirs = footOf(o);
    if (!theirs) {
      // Bubble plus the old 4.5 m Euclidean floor: around the HP
      // turn a candidate 9 m of arc back is only ~3.5 m of chord
      // from the slot, and the rotated bubble alone read that clear.
      score = Math.min(score, Math.max(Math.abs(side) / 1.9, Math.abs(fwd) / 5.2),
        Math.hypot(rx, rz) / 4.5);
      continue;
    }
    const dh = (o.heading ?? o.h ?? heading) - heading;
    const c = Math.abs(Math.cos(dh)), s = Math.abs(Math.sin(dh));
    const ohl = c * theirs.hl + s * theirs.hw, ohw = s * theirs.hl + c * theirs.hw;
    score = Math.min(score, Math.max(
      Math.abs(fwd) / (mine.hl + ohl + 0.3),
      Math.abs(side) / (mine.hw + ohw + 0.3)));
  }
  return score;
}

/** Traffic awareness for a mate (run 189): trunk traffic runs 12 m/s
 *  every ~26 m while mates run 24-27.5 m/s, so without this a mate
 *  rear-ended traffic all race and recovery reversed it into the next
 *  car. Scan obstacles (traffic cars, student agents, live vehicles —
 *  all {x,z,y,heading,v} or {vx,vz}) in the mate's heading frame:
 *  cap pace behind anything slower in the path, closing in
 *  proportion to the gap (run 219: the old 0.55 slope made mates
 *  brake to queue speed long before reaching the car). Flyover traffic above and the opposite carriageway
 *  are ignored. Returns {cap, shift} with cap Infinity / shift 0 on
 *  a clear road.
 *
 *  Passing is a lane choice, not a nudge (run 219): the old shift
 *  maxed at 2.2 m — less than the 2.4 m cap threshold, and the
 *  +-3.4 lane clamp ate most of it for the outer-lane mates — so
 *  the cap never lifted and mates queued behind 12 m/s traffic all
 *  race (66-85% of the run-217 traffic race under 13 m/s, 778 s
 *  for 3 laps + DNF grace against 534 s with no traffic). Now, when something slower
 *  blocks the path, the mate picks the clearest carriageway lane
 *  (separation >= 1.95 m from every slow obstacle beside or ahead —
 *  the +-2 gaps between the -4/0/+4 traffic lanes qualify,
 *  so the cap really lifts once it gets there) nearest its own
 *  lane, and queues in lane only when no lane is clear. laneNow is
 *  the mate's measured lateral offset, baseLane its home lane;
 *  shift is relative to baseLane. */
export function mateTraffic(v, obstacles, laneNow = 0, baseLane = laneNow) {
  const sh = Math.sin(v.heading), ch = Math.cos(v.heading);
  // Footprints, not centres (run 274): every gap below used to be
  // centre-to-centre, so a 10.4 m bus capped a mate exactly like a
  // scooter at the same centre distance — its rear bumper sits 5.2 m
  // behind that centre, the cap bit ~3 m of road too late, a stopped
  // bus still read as "wanting pace" past the recovery gate, and
  // Kiran's hatch was offered a passing lane 2.0 m from a bus centre
  // his 1.73 m width overlaps (half-widths sum 2.12 m). Obstacles
  // carry their model three ways — traffic m=key, student key, live
  // m=model object, auto has no MODELS entry — and people carry
  // none, so unknown reads as the reference car the old constants
  // were calibrated on (half-length 2.25 m, half-width 0.9 m; the
  // mate defaults to the reference bike, 1.0 / 0.4 m). Signed extra
  // length keeps the bumper-gap calibration identical for that
  // reference pair and moves only real footprints.
  const mine = footOf(v) ?? { hl: 1.0, hw: 0.4 };
  let cap = Infinity, blocked = false, faceOff = false, blockFwd = Infinity;
  const near = [];
  for (const o of obstacles ?? []) {
    if (!o || o === v) continue;
    const rx = (o.x + (o.shoveX ?? 0)) - v.x, rz = (o.z + (o.shoveZ ?? 0)) - v.z;
    if (rx * rx + rz * rz > 45 * 45) continue;
    if (Number.isFinite(o.y) && Number.isFinite(v.y) && Math.abs(o.y - v.y) > 3.5) continue;
    const fwd = rx * sh + rz * ch;
    const side = rx * ch - rz * sh; // + toward +lane offset direction
    if (fwd < -6 || fwd > 38 || Math.abs(side) > 8) continue;
    const along = Number.isFinite(o.vx) && Number.isFinite(o.vz)
      ? o.vx * sh + o.vz * ch
      : (o.v ?? 0) * Math.cos((o.heading ?? v.heading) - v.heading);
    const theirs = footOf(o) ?? { hl: 2.25, hw: 0.9 };
    const extra = (theirs.hl - 2.25) + (mine.hl - 1.0); // vs reference pair
    const need = Math.max(1.95, mine.hw + theirs.hw + 0.3); // passing-lane clearance
    near.push({ fwd, tail: fwd - theirs.hl, side, along, lane: laneNow + side, need });
    const capSide = Math.max(1.9, mine.hw + theirs.hw + 0.15);
    if (fwd >= 1 && Math.abs(side) <= capSide) {
      // Lateral overlap sets the cap: dead ahead is a full queue,
      // threading past at 1.7 m separation (bike 0.8 m, car 1.73 m
      // wide) only eases off. The old flat 2.4 m threshold capped a
      // mate for cars in the next lane over (traffic lanes sit at
      // lateral -4/0/+4, mates at +-2.6 — 1.4 m from a lane).
      cap = Math.min(cap, Math.max(0, along) + Math.max(0, fwd - extra - 5.5) * 0.85
        + Math.max(0, Math.abs(side) - (capSide - 0.7)) * 8);
      if ((along < 20 || fwd - extra < 14) && cap < 23) blocked = true;
      // A blocker facing the mate is a face-off, not a queue (run
      // 221): only a face-off can deadlock, because a same-direction
      // queue moves when its leader does.
      if (Math.cos((o.heading ?? v.heading) - v.heading) < -0.5) faceOff = true;
      blockFwd = Math.min(blockFwd, fwd - extra);
    }
  }
  if (!blocked) return { cap, shift: 0, faceOff };
  // Two clearance tiers (run 221): prefer a lane clear for 24 m, but
  // trunk traffic runs every ~26 m per lane, so demanding 24 m made
  // a passing lane rare in a platoon and mates queued at traffic
  // pace (62% of the race under 13 m/s once queue teleports stopped
  // masking it). When no lane is 24 m clear, a lane clear for 12 m
  // is a merge the mate re-decides every frame as it closes.
  let best = null, bestScore = Infinity;
  // The short tier only engages with the blocker close; a wall 20 m
  // ahead is still a queue, not a merge.
  for (const horizon of blockFwd <= 12 ? [24, 12] : [24]) {
    for (const cand of [-3.4, -2, 0, 2, 3.4]) {
      const clear = near.every(o => o.tail > horizon || (o.along >= 20 && o.fwd >= 16)
        || Math.abs(cand - o.lane) >= o.need);
      if (!clear) continue;
      const score = Math.abs(cand - laneNow) + Math.abs(cand - baseLane) * 0.6;
      if (score < bestScore) { bestScore = score; best = cand; }
    }
    if (best != null) break;
  }
  return { cap, shift: best == null ? 0 : best - baseLane, faceOff };
}

/** Hold a mate on the grid (run 191): brk at a standstill is reverse —
 *  a car flips into reverse gear after 0.2 s of it and a bike paddles
 *  backwards after 0.25 s (physics/handling.js), so the old countdown
 *  { brk: 1 } reversed the bikes 2.2 m and Kiran's hatch 13.7 m before
 *  GO, and a false-start wait reversed the grid indefinitely. Hold on
 *  the handbrake instead: foot brake only while rolling forward fast
 *  enough that neither reverse nor paddle can engage, throttle only
 *  to catch a backward roll (a shove, a slope). */
function holdInput(v) {
  const speed = v?.v ?? 0;
  return {
    thr: speed < -0.25 ? 0.5 : 0,
    brk: speed > 0.7 ? 1 : 0,
    rear: 1, steer: 0,
  };
}

export function sanitizeRace(raw) {
  const r = savedRecord(raw);
  const num = (v, max) => (Number.isFinite(+v) ? clamp(+v, 0, max) : 0);
  const races = Math.floor(num(r.races, 9999));
  // Impossible records are junk, not records (run 244): wins cannot
  // exceed races, and a best lap/total faster than the fastest roster
  // vehicle could drive the loop flat-out (LAP / PACE_CAP) could never
  // be beaten, so it would stick in the diary forever.
  const bestLap = num(r.bestLap, 3600), bestTotal = num(r.bestTotal, 7200);
  return {
    races, wins: Math.min(Math.floor(num(r.wins, 9999)), races),
    bestLap: bestLap >= LAP / PACE_CAP ? bestLap : 0,
    bestTotal: bestTotal >= CIRCUIT.laps * LAP / PACE_CAP ? bestTotal : 0,
  };
}

export function createRace(deps) {
  const { api, state, player, garage, crowd, sound, banner, say, dialogue } = deps;
  state.race = sanitizeRace(state.race);
  const start = CIRCUIT.points[0];
  let phase = 'idle'; // idle | countdown | racing | cooling (mates driving off)
  let countT = 0, raceT = 0, lapStart = 0, offT = 0, offTotal = 0, hudT = 0, coolT = 0, holdT = 0;
  let tainted = false, dnfAt = 0; // cheats/creative seen; DNF deadline
  let mates = []; // { def, v, s, finished }
  let me = null; // { s, lap, bestLap }
  let hudTarget = null; // checkpoint/rejoin point the HUD marker sits on

  /** Everything that moves on the road beside the player, asked afresh each time: the lists change as cars stream in. */
  const onTheRoad = () => [...(garage.traffic?.cars ?? []), ...(garage.studentTraffic?.agents ?? []), ...(garage.live ?? [])];
  // The player on foot is a person on the carriageway, not empty road
  // (run 270): ambient traffic brakes for player.pos, but mates only
  // ever saw vehicles, so a player who came off his bike was driven
  // at full pace and the grid restore / wedge reset teleported a
  // mate onto a player standing on the landing spot. In a vehicle
  // the vehicle itself is already an obstacle and player.pos carries
  // no speed, so it must not double-count there.
  const onFoot = () => (!player.vehicle && player.pos ? [player.pos] : []);
  // Students on foot are people on the carriageway too (run 272):
  // run 270 covered the player, but the crowd was still empty road
  // to a mate — ambient/student traffic brakes for students ahead,
  // while mates drove at full pace and could spawn, restore, reset
  // or reverse onto one at the HP break. Same filter as traffic's
  // threats and crowd.bump: downed, seated and pillion-pose students
  // are not standing in the road. Radius-bounded so the per-frame
  // mate scan stays small; spawn/reset pass a wider radius because
  // their candidates reach further than the traffic scan.
  const people = (x, z, r = 50) => {
    const out = onFoot();
    for (const p of crowd?.list ?? []) {
      if (p.down || p.mode === 'sit' || p.poseKind) continue;
      const dx = p.x - x, dz = p.z - z;
      if (dx * dx + dz * dz <= r * r) out.push(p);
    }
    // Street life is people on the carriageway too (run 283): the
    // commuters streaming at the Beratena/EC metro districts and the
    // campus gate are not crowd students, and Lakshmi the cow is the
    // obstacle ambient traffic already brakes for
    // (street.obstacles()) — but neither was in any mate list, so a
    // mate drove at full pace through a commuter on the Beratena
    // turnaround mouth and could spawn, restore, reset or reverse
    // onto one. Hidden commuters (night fraction, far district) are
    // not standing in the road.
    for (const c of api.street?.commuters ?? []) {
      if (c.group && !c.group.visible) continue;
      const dx = c.x - x, dz = c.z - z;
      if (dx * dx + dz * dz <= r * r) out.push(c);
    }
    for (const o of api.street?.obstacles?.() ?? []) {
      const dx = o.x - x, dz = o.z - z;
      if (dx * dx + dz * dz <= r * r) out.push(o);
    }
    return out;
  };

  // Height above terrain separates the circuit from the decks over it
  // (run 291): the Elevated Expressway (lift 14 m) and metro viaduct
  // (lift 15 m) run 4.2 m from the racing line horizontally — inside
  // the 14 m progress band — and the Beratena concourse slab (lift
  // 8 m) sits 13.8 m away, so the horizontal projection counted a
  // grounded vehicle driving a deck exactly like one on Hosur Road.
  // The fly check only catches cheat flight: fly before the race,
  // cheat off, land on the deck, and the grid, countdown and laps
  // all counted up there with clean records (taint is sampled only
  // during countdown/racing). Ground vehicles sit at terrain height;
  // 4.5 m clears jumps and a bus roof and stays under every deck
  // lift near the circuit (lowest is the 8 m concourse).
  const aboveGround = v => Number.isFinite(v?.y)
    && typeof garage.spatial?.heightAt === 'function'
    && v.y - garage.spatial.heightAt(v.x, v.z) > 4.5;

  const distToStart = () => {
    const v = player.vehicle;
    return v ? Math.hypot(v.x - start[0], v.z - start[1]) : Infinity;
  };
  /** Player's grid projection, or null off the grid (run 191): the old
   *  55 m radius accepted s=+54 up the road (me.s clamped to 0, a free
   *  head start), s=-60 behind the whole grid, and spots 40 m off the
   *  circuit. The grid is the carriageway at/behind the line: within
   *  7 m of the racing line, s in [-45, +3]. */
  function gridProj() {
    const v = player.vehicle;
    if (!v || aboveGround(v)) return null;
    const proj = projectS(v.x, v.z, 0);
    return proj && proj.dist <= 7 && proj.s >= -45 && proj.s <= 3 ? proj : null;
  }
  /** Stopped in a vehicle on the grid at the HP Avenue break: F starts. */
  function nearest() {
    if ((phase !== 'idle' && phase !== 'cooling') || !player.vehicle || player.vehicle.fly || busyWorld(api, 'race')) return null;
    return gridProj() && Math.abs(player.vehicle.v ?? 0) < 3 ? { d: distToStart() } : null;
  }

  /** The grid invitation (or the stop-on-the-line hint beside it) is
   *  showing: the race owns the objective and the marker while it is
   *  up, so missions' next-mission refresher yields instead of
   *  pointing the diamond at the mission giver (run 230). */
  function inviting() {
    if (phase !== 'idle' && phase !== 'cooling') return false;
    if (nearest()) return true;
    return !!player.vehicle && !player.vehicle.fly && !aboveGround(player.vehicle) && !busyWorld(api, 'race')
      && distToStart() < 55 && Math.abs(player.vehicle.v ?? 0) < 3;
  }
  let inviteHtml = '';
  function showInvite(html) {
    if (html !== inviteHtml) {
      inviteHtml = html;
      api.setMarker(start[0], start[1], CIRCUIT.name);
    }
    api.setObjective(html);
    hudT = 0.5;
  }

  /** End the race without freezing mates dead on the carriageway
   *  (run 204): garage.park zeroes velocity instantly and solidifies,
   *  so the old cleanup stopped mates doing up to 27 m/s dead on Hosur
   *  Road as permanent parked obstacles on the circuit, accumulating
   *  race after race. Instead mates cool down: still AI-driven (not
   *  mountable, no coast-park, no blame) at the finished-mate 8 m/s
   *  cap, driving the loop until out of sight or the clock runs out,
   *  then despawn. 'despawn' (save load / new game / rematch) removes
   *  them at once — the timeline or the grid is being replaced anyway. */
  function cleanup(how = 'cool') {
    api.setMarker(null);
    api.setObjective('');
    inviteHtml = '';
    me = null; hudTarget = null;
    if (how === 'despawn' || !mates.length) {
      for (const m of mates) {
        if (!m.v) continue;
        if (m.v.ridden) m.v.aiDriven = null; // somehow the player's now
        else garage.despawn(m.v);
      }
      mates = []; phase = 'idle';
      return;
    }
    for (const m of mates) if (!m.finished) m.finished = raceT || 1; // 8 m/s cap in driveMate
    coolT = 0; phase = 'cooling';
  }

  /** Cooling mates drive the loop at cooldown pace and leave the world
   *  once far from the player (or after 75 s if the player shadows
   *  them) — never parked on the circuit. */
  function updateCooling(dt) {
    coolT += dt;
    const anchor = player.vehicle ?? player.pos ?? { x: start[0], z: start[1] };
    mates = mates.filter(m => {
      if (!m.v) return false;
      const far = Math.hypot(m.v.x - anchor.x, m.v.z - anchor.z) > 200;
      if (far || coolT > 75) { garage.despawn(m.v); return false; }
      driveMate(m, dt);
      return true;
    });
    if (!mates.length) phase = 'idle';
  }

  function startRace() {
    if (!nearest()) return false;
    if (phase === 'cooling') cleanup('despawn'); // rematch: old mates clear the grid
    mates = [];
    // Grid clearance (run 191): garage.spawn's spiral checks parked
    // and live vehicles but not student-traffic agents, so a mate
    // could spawn inside a student car on his slot, and a blocked
    // slot spiralled up to ~17 m in any direction while m.s still
    // claimed the slot. Shift the slot back along the circuit to the
    // first clear spot instead; a mate with no clear slot refuses the
    // whole grid below rather than sitting out.
    const obstacles = [
      ...onTheRoad(),
      ...(garage.parked ?? []).filter(p => !p.taken),
      player.vehicle,
      ...people(start[0], start[1], 90),
    ];
    RACERS.forEach((def, i) => {
      // Staggered grid behind the line, each in their lane offset.
      const s0 = -14 - i * 9;
      for (let back = 0; back <= 27; back += 9) {
        const s = s0 - back;
        const at = circuitPointAt(s);
        const px = at.x + Math.cos(at.heading) * def.lane;
        const pz = at.z - Math.sin(at.heading) * def.lane;
        const gy = garage.spatial?.groundAt?.(px, pz);
        const blocked = spotScore(px, pz, at.heading, def.model, obstacles, null, gy) < 1;
        if (blocked) continue;
        const v = garage.spawn(def.model, px, pz, at.heading);
        if (v) {
          v.fuel = 1;
          // Marked AI-driven for the race's life (run 195): the garage
          // must not offer it to the player to mount (a stolen mate's
          // progress froze and the DNF clock could never start), must
          // not coast-park it solid mid-race after a shove, and must
          // not charge the player security attention for its crashes.
          v.aiDriven = def.name;
          mates.push({ def, v, s, finished: 0, slot: { x: px, z: pz, heading: at.heading, s } });
          obstacles.push({ x: px, z: pz, y: gy, m: def.model, heading: at.heading });
        }
        break;
      }
    });
    // A partial field is not the race the invitation promises (run
    // 253): with Arjun and Meera unspawned the old check still started
    // against Kiran alone, paying full P1 money for beating the
    // slowest mate and P2 money for finishing last. Refuse a short
    // grid and send whoever did spawn back — an AI-driven vehicle left
    // behind would sit on the carriageway undriven and unmountable.
    if (mates.length < RACERS.length) {
      for (const m of mates) garage.despawn(m.v);
      mates = [];
      say('Your mates could not all get their rides out — clear the grid and try again');
      return false;
    }
    const proj = projectS(player.vehicle.x, player.vehicle.z, 0);
    me = { s: proj ? Math.min(proj.s, 0) : 0, lap: 1, bestLap: 0, counted: 0 };
    phase = 'countdown'; countT = 3; raceT = 0; offT = 0; offTotal = 0; holdT = 0; hudTarget = null;
    tainted = !!api.rewardsOff?.(); dnfAt = 0;
    dialogue('Arjun', `${CIRCUIT.laps} laps of the Hosur Road Loop — HP break to Beratena and back. No cutting the median, it is concrete.`, 4);
    sound?.blip?.('cheatOn');
    return true;
  }

  function driveMate(m, dt) {
    const v = m.v;
    if (!v || v.ridden) return;
    const proj = projectS(v.x, v.z, m.s);
    const adv = aboveGround(v) ? null : advanceS(m.s, proj, dt);
    if (adv != null) m.s = adv;
    // Finish the moment progress crosses, even if this frame's act is
    // reverse/reset — the old end-of-drive check skipped those returns.
    if (!m.finished && m.s >= CIRCUIT.laps * LAP) m.finished = raceT || 1;
    // Mild rubber-banding keeps the pack honest without teleporting:
    // a mate far behind the player finds a little more pace, and vice versa.
    const gap = me ? me.s - m.s : 0;
    const top = m.def.top * m.def.skill * clamp(1 + gap / 4000, 0.93, 1.08);
    // Real traffic shares the carriageway: cap pace behind it and
    // shift lane to pass (run 189). The capped want also feeds the
    // recovery gate, so queueing behind stopped traffic never reads
    // as wedged. Effective lane stays on the carriageway.
    const atS = circuitPointAt(m.s);
    const laneNow = clamp((v.x - atS.x) * Math.cos(atS.heading)
      - (v.z - atS.z) * Math.sin(atS.heading), -6, 6);
    const traffic = mateTraffic(v, [...onTheRoad(), ...people(v.x, v.z)], laneNow, m.def.lane);
    const lane = clamp(m.def.lane + traffic.shift, -3.4, 3.4);
    // Short lookahead (run 215): the old 9 + 0.85|v| target sat past
    // both HP-break turns at once, so mates cut the junction, their
    // progress froze, and they orbited the fixed target point at
    // corner speed forever — moving, so stuck recovery never fired.
    // 3 + 0.5|v| keeps the target on the segment the mate is actually
    // driving; measured on real Garage vehicles, all three mates lap
    // in 1:54-2:03 with it and none lap without it.
    const look = 3 + Math.abs(v.v ?? 0) * 0.5;
    const at = circuitPointAt(m.s + look);
    const tx = at.x + Math.cos(at.heading) * lane;
    const tz = at.z - Math.sin(at.heading) * lane;
    const wantH = Math.atan2(tx - v.x, tz - v.z);
    const dh = Math.atan2(Math.sin(wantH - v.heading), Math.cos(wantH - v.heading));
    // A finished mate cools down instead of lapping at race pace
    // into the still-racing player forever (run 193). Pace also caps
    // by heading error: pointing across the road at full corner
    // speed is what fed the orbit; nose off the line means slow
    // until it swings back (run 215).
    const paceWant = Math.min(targetSpeed(m.s, top), traffic.cap, m.finished ? 8 : Infinity);
    const want = Math.min(paceWant, 3 + 40 * Math.max(0, Math.cos(dh)) ** 4);
    const speed = v.v ?? 0;
    // Progress watchdog (run 215): a mate can be moving yet going
    // nowhere — orbiting a target, circling a junction — which the
    // wedged recovery below cannot see. Wanting pace for 14 s with
    // under 4 m of progress resets it onto the line like a wedge.
    // Only wanting-pace time counts (run 221): the old clock ran
    // through queues too and only gated the trigger, so a mate
    // crawling in traffic for 15 s was teleported the frame the cap
    // lifted. Queueing re-anchors the window instead.
    if (paceWant >= 6) {
      m.progT = (m.progT ?? 0) + dt;
      if (m.s - (m.progS ?? m.s) > 4) { m.progS = m.s; m.progT = 0; }
    } else { m.progS = m.s; m.progT = 0; }
    const orbiting = m.progT > 14;
    if (orbiting) { m.progS = m.s; m.progT = 0; }
    // Traffic deadlock (run 217): a mate stopped nose-to-nose with a
    // traffic car whose driver is braking for the mate never clears —
    // the traffic cap holds paceWant under the wedged gate, so recovery
    // and the orbit watchdog both stay silent forever (measured on the
    // grid once EC actually had traffic). A sustained full stop in a
    // face-off resets onto the line behind progress, like a wedge.
    // A same-direction jam is a queue, not a deadlock (run 221): it
    // moves when its leader does, and resetting into it every 10 s
    // only teleported the mate around the queue.
    m.stopT = Math.abs(speed) < 0.8 && paceWant < 6 && traffic.faceOff
      ? (m.stopT ?? 0) + dt : Math.max(0, (m.stopT ?? 0) - dt * 2);
    const deadlocked = m.stopT > 10;
    if (deadlocked) m.stopT = 0;
    // Finished mates recover too (run 197): skipping recovery left a
    // mate wedged on the median after the line at full throttle on the
    // circuit, blocking the still-racing player until the DNF clock.
    // The capped want (8, or less behind traffic) keeps queues safe.
    let act = orbiting || deadlocked ? 'reset' : mateRecovery(m, dt, speed, paceWant, !!v.down);
    // Never reverse into a follower (run 221): a mate wedged on the
    // median with traffic queued behind it reversed straight into
    // the queue, wedging the next vehicle in turn. A blocked tail
    // turns the reverse into a reset.
    if (act === 'reverse') {
      const sh = Math.sin(v.heading), ch = Math.cos(v.heading);
      // Footprint gap, not the old centre box (fwd -8..-1, run 276):
      // a bus centred 9 m behind has its tail 3.8 m behind the mate's
      // centre — inside the 1.4 s reverse — and a student 0.9 m
      // behind the centre stands at the rear bumper; both were
      // reversed into. Block when the bumper-to-bumper gap behind
      // is under reverse reach and the footprints overlap sideways.
      const mineM = MODELS[m.def.model];
      const tailBlocked = [...onTheRoad(), ...people(v.x, v.z)].some(o => {
        if (!o || o === v) return false;
        if (Number.isFinite(o.y) && Number.isFinite(v.y) && Math.abs(o.y - v.y) > 3.5) return false;
        const rx = o.x - v.x, rz = o.z - v.z;
        const fwd = rx * sh + rz * ch, side = rx * ch - rz * sh;
        if (fwd >= 0) return false;
        const theirs = footOf(o) ?? { hl: 0.35, hw: 0.35 };
        const dh = (o.heading ?? o.h ?? v.heading) - v.heading;
        const c = Math.abs(Math.cos(dh)), s = Math.abs(Math.sin(dh));
        const ohl = c * theirs.hl + s * theirs.hw, ohw = s * theirs.hl + c * theirs.hw;
        const gap = (-fwd - ohl) - mineM.len / 2;
        return gap < 4 && Math.abs(side) < mineM.width / 2 + ohw + 0.3;
      });
      if (tailBlocked) { act = 'reset'; m.revT = 0; m.revCool = 0; }
    }
    if (act === 'reset') {
      // Last resort: back on the racing line a few metres behind the
      // wedge point, upright and stopped — ahead of progress only on
      // a repeat reset (run 259 below), and never inside another
      // vehicle (run 219: the fixed 6 m
      // spot could land in a mate or traffic car, whose collision
      // shoved the reset mate straight back into motion). Shift
      // further back to the first clear spot, like the grid does.
      // Parked cars count too, the search runs past the old 36 m,
      // and if every candidate is blocked the least-bad spot wins
      // instead of the last one (run 221: the old search landed
      // inside a parked car, and inside traffic at the 36 m spot).
      // A second consecutive reset without progress goes PAST the
      // wedge instead (run 259): a bus parked across the carriageway
      // (or two cars across it) is a wall no lane choice passes, so
      // resetting behind it looped wedge-reverse-reset forever —
      // mates never finished, the DNF clock never armed, and whoever
      // parked the blockage won unopposed. The first reset still
      // lands behind progress; only a repeat at the same spot earns
      // the jump, after the mate has already lost the time two
      // recoveries cost, and progress re-anchors to the landing spot
      // so the pace gate does not freeze it there.
      const past = m.s - (m.resetS ?? -Infinity) < 20;
      m.resetS = m.s;
      const obstacles = [...onTheRoad(), ...(garage.parked ?? []).filter(p => !p.taken), ...people(v.x, v.z, 90)];
      let at2 = circuitPointAt(m.s + (past ? 12 : -6)), at2S = m.s + (past ? 12 : -6), bestClear = -1;
      for (let off = past ? 12 : 6; off <= 72; off += 6) {
        const candS = m.s + (past ? off : -off);
        const cand = circuitPointAt(candS);
        const px = cand.x + Math.cos(cand.heading) * m.def.lane;
        const pz = cand.z - Math.sin(cand.heading) * m.def.lane;
        // Footprint clearance (spotScore, run 276): a spot beside a
        // queued car in the next lane is usable, and demanding a
        // circle sent resets up to 72 m back through traffic, costing
        // more race than the wedge did; but the fixed 1.9/5.2 m axes
        // this replaced let a reset land inside a bus tail. Blocked
        // is overlapping footprints; the score is the worse axis.
        const clear = spotScore(px, pz, cand.heading, m.def.model, obstacles, v, v.y);
        if (clear >= 1) { at2 = cand; at2S = candS; break; }
        if (clear > bestClear) { bestClear = clear; at2 = cand; at2S = candS; }
      }
      if (past) m.s = at2S;
      // A reset re-anchors every recovery clock (run 221): stale
      // timers from before the teleport re-fired recovery on the
      // drive back to progress, cascading one reset into the next.
      m.progS = m.s; m.progT = 0; m.stopT = 0;
      m.stuckT = 0; m.revT = 0; m.revCool = 0;
      v.x = at2.x + Math.cos(at2.heading) * m.def.lane;
      v.z = at2.z - Math.sin(at2.heading) * m.def.lane;
      v.heading = at2.heading;
      const gy = garage.spatial?.groundAt?.(v.x, v.z);
      if (Number.isFinite(gy)) v.y = gy;
      // Never assign v.v — Vehicle.v is getter-only and the throw
      // froze the game on the cow crash (run 80) and again here
      // (run 201); vx/vz are the real velocity, v reads back from them.
      v.vx = 0; v.vz = 0; v.vy = 0; v.w = 0;
      v.down = false; v.roll = 0; v.lean = 0; v.gear = 1;
      v.sync?.();
      m.prevH = v.heading; m.yaw = 0;
      return;
    }
    // Steer +1 is right, and right DECREASES heading here (forward =
    // sin/cos heading; verified on real Garage vehicles run 215), so
    // closing a positive heading error takes negative steer. The old
    // +dh steered mates away from the racing line from the first
    // corner — no mate ever completed a lap on real physics, the DNF
    // clock could never start, and every fake/kinematic probe passed.
    if (act === 'reverse') {
      // brk is reverse gear in a car and the paddle-reverse on a bike;
      // yaw flips in reverse, so the sign flips back to swing the
      // nose toward the line while backing out.
      garage.drive(v, dt, { brk: 0.85, steer: clamp(dh * 1.9, -1, 1) });
      m.prevH = v.heading;
      return;
    }
    // A fallen bike never throttles (run 219): with the traffic cap
    // no longer holding its want down, full throttle righted the
    // bike by driving it on its side before the stuck timer reset
    // it. Hold still; recovery resets it upright.
    if (v.down) { garage.drive(v, dt, { thr: 0, brk: 0, rear: 1, steer: 0 }); return; }
    // PD steering (run 215): proportional-only saturated steer plus
    // bike lean lag limit-cycled around the target point. Steer for
    // the yaw rate that closes dh in ~0.6 s, damped by measured yaw.
    const yaw = m.yaw ?? 0;
    garage.drive(v, dt, {
      thr: speed < want - 0.4 ? 1 : 0,
      brk: speed > want + 1.2 ? clamp((speed - want) / 8, 0.25, 1) : 0,
      steer: clamp(-(dh / 0.6 - yaw) * 0.7, -1, 1),
    });
    m.yaw = yaw * 0.7 + ((v.heading - (m.prevH ?? v.heading)) / Math.max(dt, 1e-4)) * 0.3;
    m.prevH = v.heading;
  }

  function position() {
    if (!me) return 1;
    return racePosition(me.s, mates, raceT);
  }

  function finish(dnf = false) {
    const pos = dnf ? mates.length + 1 : position();
    const reward = REWARDS[pos - 1] ?? 300;
    // Cheats/creative at any point in the race pause the records as
    // well as the pay (run 193): earn/gainXp self-block, but wins and
    // best lap/total used to record a cheat-assisted time forever.
    // A DNF records the race and any clean best lap, never a total.
    if (!tainted) {
      state.race.races++;
      if (pos === 1) state.race.wins++;
      if (me.bestLap && (!state.race.bestLap || me.bestLap < state.race.bestLap)) state.race.bestLap = me.bestLap;
      if (!dnf && (!state.race.bestTotal || raceT < state.race.bestTotal)) state.race.bestTotal = raceT;
    }
    deps.save?.(true);
    // A DNF pays only once the player has raced to the final lap
    // (run 249): the last-place reward + XP used to land on any DNF,
    // including sitting on the grid while the mates lapped — start,
    // idle in the vehicle, collect 300 when the grace expired,
    // repeat. A genuine final-lap DNF still pays last place; an
    // earlier one records the race and pays nothing, so finishing
    // last is always at least as good and quicker than farming it.
    const pays = !dnf || me.s >= (CIRCUIT.laps - 1) * LAP;
    banner('HOSUR ROAD LOOP',
      dnf ? `DNF — P${pos} of ${mates.length + 1}` : pos === 1 ? 'You win!' : `Finished P${pos} of ${mates.length + 1}`,
      `${dnf ? 'mates all finished' : formatTime(raceT)} · best lap ${formatTime(me.bestLap)}${tainted ? ' · rewards paused (cheats/creative)' : pays ? '' : ' · no reward — DNF before the final lap'}`);
    if (!tainted && pays) {
      api.earn(reward, 'Hosur Road Loop');
      api.gainXp(pos === 1 ? 60 : 30, 'Hosur Road Loop');
    }
    sound?.sting?.('level');
    cleanup();
  }

  function update(dt, mode) {
    // Taint is sampled before every freeze return (run 266): the panel
    // freeze below used to return first, so a cheat switched on and off
    // inside the phone panel — SPAWNBIKE for a fresh ride, TOURPES
    // teleport, CALMCAMPUS — kept its instant effect and never tainted
    // the race, which then paid and recorded clean. Same for a cheat
    // seen only while mode !== 'play'. The race clock freezes behind a
    // panel; the cheat ledger does not.
    if ((phase === 'countdown' || phase === 'racing') && api.rewardsOff?.()) tainted = true;
    if (phase === 'idle' || phase === 'cooling') {
      // Standing invitation at the start line, only while stopped there;
      // stopped near the break but off the grid gets pointed at the line
      // instead of silence (run 191 grid eligibility).
      if (mode === 'play' && nearest()) {
        showInvite(`<b>${CIRCUIT.name}</b> · ${CIRCUIT.laps} laps vs Arjun, Meera &amp; Kiran — ${hint('F', '· Start race')}`);
      } else if (mode === 'play' && inviting()) {
        showInvite(`<b>${CIRCUIT.name}</b> · stop on the start line at the Hewlett Packard Avenue break to race Arjun, Meera &amp; Kiran`);
      } else if (hudT > 0 && (hudT -= dt) <= 0) {
        // Only clear our own invitation: missions may already have
        // reclaimed the objective in the half-second since it ended.
        if (api.objective === inviteHtml) api.setObjective('');
        inviteHtml = '';
      }
      // Cooling mates keep driving off (frozen behind a panel / out of
      // play mode like the race itself); the invitation above is how a
      // rematch starts before they have left.
      if (phase === 'cooling' && mode === 'play' && !api.panelOpen) updateCooling(dt);
      return;
    }
    if (mode !== 'play') return;
    // A panel (phone/map) freezes the race like it freezes cricket
    // (run 195): the player has no input behind a panel, so mates,
    // raceT and the DNF clock must not run on without them.
    if (api.panelOpen) return;
    if (phase === 'countdown') {
      // Grid integrity (run 255): moving during the countdown only
      // resets the count, and the anchor below accepts wherever a held
      // mate was shoved — so the player could ram a mate metres back
      // down the road, spin him or knock his bike over, stop back on
      // the line and take GO against a grid he had rearranged. A mate
      // displaced from his slot is restored to it (upright, stopped,
      // facing down the circuit) as soon as the slot is clear; while
      // the slot is blocked the count holds below instead of starting
      // with the mate out of place.
      let gridBlocked = false;
      for (const m of mates) {
        if (!m.v || m.v.ridden || !m.slot) continue;
        const dh = Math.atan2(Math.sin(m.v.heading - m.slot.heading), Math.cos(m.v.heading - m.slot.heading));
        if (Math.hypot(m.v.x - m.slot.x, m.v.z - m.slot.z) <= 2.5 && Math.abs(dh) <= 0.6 && !m.v.down && !aboveGround(m.v)) continue;
        const gy = garage.spatial?.groundAt?.(m.slot.x, m.slot.z);
        const blocked = spotScore(m.slot.x, m.slot.z, m.slot.heading, m.def.model,
          [...onTheRoad(), ...(garage.parked ?? []).filter(p => !p.taken), player.vehicle, ...people(m.slot.x, m.slot.z)],
          m.v, gy) < 1;
        if (blocked) { gridBlocked = true; continue; }
        m.v.x = m.slot.x; m.v.z = m.slot.z; m.v.heading = m.slot.heading;
        if (Number.isFinite(gy)) m.v.y = gy;
        m.v.vx = 0; m.v.vz = 0; m.v.vy = 0; m.v.w = 0; // never v.v — getter-only (run 201)
        m.v.down = false; m.v.roll = 0; m.v.lean = 0; m.v.gear = 1;
        m.v.sync?.();
        m.s = m.slot.s; m.prevH = m.v.heading; m.yaw = 0;
        m.progS = m.s; m.progT = 0; m.stopT = 0; m.stuckT = 0; m.revT = 0; m.revCool = 0;
      }
      for (const m of mates) {
        garage.drive(m.v, dt, holdInput(m.v));
        // Anchor mate progress to where the mate actually is, like the
        // player's creep anchor below (run 211): mates sit held through
        // the countdown, but a false-start ram or traffic can shove one
        // metres along the road, and a stale m.s made the pace gate
        // reject every projection after GO — progress frozen, steering
        // targeting a point behind the mate, no finish, no DNF clock
        // (run 213). The windowed projection keeps the opposite
        // carriageway from stealing the anchor.
        const mp = m.v && !m.v.ridden && !aboveGround(m.v) ? projectS(m.v.x, m.v.z, m.s) : null;
        if (mp) m.s = mp.s;
      }
      // False start: mates are held on the grid, so driving off during
      // the countdown would be a free head start. Hold the countdown
      // until the player is stopped back on the grid.
      const pv = player.vehicle;
      // Getting out leaves the race (interplay OWNERS promises it):
      // a short grace to climb back in, then mates are released
      // instead of sitting braked on the grid forever.
      if (!pv) {
        offT += dt;
        // Out time counts toward the held budget too (run 261): it
        // used to be free and climbing back in reset the grace, so
        // out 4.9 s / in moving for a frame (count resets) repeated
        // held the countdown ~forever with mates braked on the grid.
        holdT += dt;
        api.setObjective(`<b>${CIRCUIT.name}</b> · get back in a vehicle — race abandoned in ${Math.max(0, Math.ceil(Math.min(5 - offT, 20 - holdT)))}s`);
        if (offT > 5 || holdT > 20) { say('Race abandoned — your mates head off without you'); cleanup(); }
        return;
      }
      offT = 0;
      // False start is leaving the grid (run 191): creeping up to the
      // line to reposition is fine, but the count only ticks while
      // stopped on the grid (run 238): mates are held stopped on the
      // handbrake, and the old 2.5 m/s gate let the player creep at
      // 2.4 m/s through the whole countdown and take GO rolling past
      // the line (s up to +5, past the grid's own +3 bound) against a
      // stopped grid. Moving or past the line holds the count until
      // stopped back on the grid.
      const proj = projectS(pv.x, pv.z, 0);
      const offGrid = pv.fly || aboveGround(pv) || !proj || proj.dist > 10 || proj.s > 3 || proj.s < -55;
      // Held-countdown budget (run 257): getting out abandons after
      // 5 s, but driving off in the vehicle or sitting on a mate's
      // slot held the count forever — mates braked on Hosur Road
      // indefinitely with the race still active and other activities
      // locked out. Held time accumulates across the whole countdown
      // (ticking time does not count and a frame back on the grid
      // does not refill it); past 20 s the mates head off like any
      // other abandon. The panel freeze above pauses the budget too.
      if (offGrid || Math.abs(pv.v ?? 0) > 0.5 || gridBlocked) {
        countT = 3;
        holdT += dt;
        if (holdT > 20) { say('Race abandoned — your mates head off without you'); cleanup(); return; }
        api.setObjective(gridBlocked && !offGrid && Math.abs(pv.v ?? 0) <= 0.5
          ? `<b>${CIRCUIT.name}</b> · your mates are resetting to the grid — clear their slots (abandoned in ${Math.max(0, Math.ceil(20 - holdT))}s)`
          : `<b>${CIRCUIT.name}</b> · false start — stop on the line (abandoned in ${Math.max(0, Math.ceil(20 - holdT))}s)`);
        return;
      }
      // Anchor progress to where the player actually is on the grid
      // (run 211): creeping up to the line is allowed, but me.s was
      // frozen where F was pressed, so the pace gate rejected every
      // projection after GO until the player lapped back to within a
      // frame's travel of the anchor — progress then ran a creep's
      // length behind all race and the finish needed that much extra
      // road past the line.
      if (proj) me.s = proj.s;
      countT -= dt;
      // The display is the count (run 244): countT started at 3.2 and
      // showed ceil(countT), so the grid read "4" for 0.2 s, then
      // "GO!" for the last 0.2 s while the phase was still countdown
      // — moving on that GO was punished as a false start. 3-2-1,
      // and GO only in the frame the race actually starts.
      if (countT <= 0) {
        phase = 'racing'; raceT = 0; lapStart = 0; hudT = 0.2;
        api.setObjective(`<b>${CIRCUIT.name}</b> · GO!`);
        sound?.blip?.('cash');
      } else {
        api.setObjective(`<b>${CIRCUIT.name}</b> · ${Math.ceil(countT)}`);
      }
      return;
    }
    raceT += dt;
    for (const m of mates) driveMate(m, dt);
    // Once every mate is home the player gets 90 s to finish, then a
    // DNF result — pre-fix the race ran forever with no result and
    // finished mates lapping at full pace (run 193). The deadline is
    // only armed here; it is enforced after the player's progress
    // below, so crossing the line in the update the grace expires
    // finishes instead of DNFing (run 247).
    if (mates.length && mates.every(m => m.finished) && !dnfAt) {
      dnfAt = raceT + 90; say('All your mates are home — 90 seconds to finish or it is a DNF');
    }
    // Leaving the vehicle abandons the race after a grace period.
    // Out time also accumulates across the race (run 264, the racing
    // twin of run 261): the grace reset on every re-entry and DNF
    // enforcement below sits after this check, so out 14.9 s / in for
    // a frame repeated kept the race active forever — even with all
    // mates home and the DNF deadline long past. 45 s total out is
    // several honest dismounts; past it the race is abandoned.
    if (!player.vehicle) {
      offT += dt;
      offTotal += dt;
      api.setObjective(`<b>${CIRCUIT.name}</b> · get back in a vehicle — race abandoned in ${Math.max(0, Math.ceil(Math.min(15 - offT, 45 - offTotal)))}s`);
      if (offT > 15 || offTotal > 45) { say('Race abandoned — your mates finish without you'); cleanup(); }
      return;
    }
    offT = 0;
    // Projection is horizontal-only, so a fly-cheat vehicle flown
    // around the loop counted laps and finished (run 197). Flying is
    // not racing: progress holds until the wheels are back on road.
    // Progress also only counts on the carriageway at driving pace
    // (run 206): any projection within 60 m of the line used to count,
    // so a parallel campus/service road ran the whole race off-circuit,
    // and any jump inside the +-160 m window counted, so 150 m hops
    // finished in seconds. The carriageway is ~12 m wide (run 188), so
    // 14 m from the racing line is road plus verge; PACE_CAP is the
    // fastest roster model's top speed plus margin (run 240), so a
    // bigger per-frame step is a teleport/shortcut rejoin, not
    // driving. Off course holds progress
    // where it was — return to the marker and it resumes.
    const proj = player.vehicle.fly || aboveGround(player.vehicle) ? null : projectS(player.vehicle.x, player.vehicle.z, me.s);
    const adv = advanceS(me.s, proj, dt);
    const onCourse = adv != null;
    if (onCourse) {
      me.s = adv;
      const lap = Math.floor(Math.max(0, me.s) / LAP);
      // High-water mark: reversing back over the line and crossing
      // again must not count the lap twice or farm a tiny best lap.
      if (lap > me.counted && lap < CIRCUIT.laps) {
        me.counted = lap;
        const lapTime = raceT - lapStart;
        lapStart = raceT;
        if (!me.bestLap || lapTime < me.bestLap) me.bestLap = lapTime;
        banner(CIRCUIT.name.toUpperCase(), `Lap ${lap + 1} of ${CIRCUIT.laps}`, `last ${formatTime(lapTime)} · P${position()}`);
        sound?.blip?.('cash');
      }
    }
    if (me.s >= CIRCUIT.laps * LAP) {
      const lapTime = raceT - lapStart;
      if (!me.bestLap || lapTime < me.bestLap) me.bestLap = lapTime;
      finish();
      return;
    }
    // DNF deadline, enforced only once this update's crossing has had
    // its chance (run 247). Out of the vehicle the abandon grace
    // above returns first, so the deadline waits for re-entry as
    // before.
    if (dnfAt && raceT >= dnfAt) { finish(true); return; }
    // Next checkpoint marker + HUD, refreshed a few times a second.
    hudT -= dt;
    if (hudT <= 0) {
      hudT = 0.2;
      const lap = clamp(Math.floor(Math.max(0, me.s) / LAP) + 1, 1, CIRCUIT.laps);
      const within = ((me.s % LAP) + LAP) % LAP;
      const nextIdx = CUM.findIndex(c => c > within + 1);
      // CUM has one more entry than points (the lap total): in the
      // final segment the next checkpoint is the start line, index 0.
      // Without the wrap cp was undefined and update threw ~20 m
      // before the line on every lap (run 189 probe).
      const idx = nextIdx === -1 || nextIdx >= CIRCUIT.points.length ? 0 : nextIdx;
      const cp = CIRCUIT.points[idx];
      // Off course, the marker is the rejoin anchor, not the next
      // checkpoint (run 251): segments run ~330 m, so the checkpoint
      // could sit far ahead of the held progress, and arriving there
      // still read off course — the pace gate only resumes near the
      // anchor. Point at the anchor until progress moves again.
      const target = onCourse
        ? { x: cp[0], z: cp[1], label: cp[2] }
        : { ...circuitPointAt(me.s), label: 'Rejoin the circuit here' };
      hudTarget = target;
      api.setMarker(target.x, target.z, target.label);
      const cpDist = Math.round(Math.hypot(target.x - player.vehicle.x, target.z - player.vehicle.z));
      const leader = mates.reduce((a, m) => (m.s > (a?.s ?? -Infinity) ? m : a), null);
      // Wrong way (run 209): nose pointing back down the loop at pace
      // on the carriageway — reversing out of a crash is slow and
      // short, so gate on speed; the turnarounds swing heading through
      // every angle but the circuit heading there swings with it.
      const loopH = circuitPointAt(me.s).heading;
      const wrongWay = onCourse && Math.abs(player.vehicle.v ?? 0) > 4
        && Math.cos((player.vehicle.heading ?? loopH) - loopH) < -0.5;
      const gapTxt = wrongWay ? `WRONG WAY — turn around${dnfAt ? ` · DNF in ${Math.max(0, Math.ceil(dnfAt - raceT))}s` : ''}`
        : dnfAt ? `all mates finished · DNF in ${Math.max(0, Math.ceil(dnfAt - raceT))}s${onCourse ? '' : ' · off course — return to the marker'}`
        : !onCourse ? 'off course — return to the marker, progress held'
        : position() === 1 ? 'leading'
        // A finished mate who crashed behind the player still counts
        // ahead (run 179) — "0 m behind" named the wrong gap.
        : (leader?.s ?? 0) <= me.s ? 'a mate is already home'
        : `${Math.round(leader.s - me.s)} m behind ${esc(leader.def.name)}`;
      api.setObjective(`<b>${CIRCUIT.name}</b> · P${position()}/${mates.length + 1} · lap ${lap}/${CIRCUIT.laps} · ${formatTime(raceT)} · best ${formatTime(me.bestLap)}<br>next: ${esc(target.label)} · ${cpDist} m · ${gapTxt}`);
    }
  }

  function diaryHtml() {
    const r = state.race;
    const line = r.races
      ? `${r.races} race${r.races === 1 ? '' : 's'}, ${r.wins} win${r.wins === 1 ? '' : 's'} · best lap ${formatTime(r.bestLap)} · best total ${formatTime(r.bestTotal)}`
      : 'Not raced yet — Arjun, Meera and Kiran are waiting at the HP Avenue break';
    return `<div class="gp-row"><span><b>Hosur Road Loop</b><br><small>${CIRCUIT.laps} laps · HP Avenue break ↔ Beratena turnaround, real roads only</small></span><span>${line}<br><small>Stop in a vehicle at the HP Avenue break, ${hint('F', '· Start race')}</small></span></div>`;
  }

  /** Map blips (run 268): the race owned the objective and the 3D
   *  marker but not the map, so mid-race the minimap showed the
   *  next-mission ! and shop $ blips and neither the mates nor the
   *  checkpoint. While inviting or racing the race publishes its
   *  own — mates by name at their live vehicles, plus the same
   *  checkpoint/rejoin objective the HUD marker sits on (start
   *  line on the grid) — and the map prefers them over missions'. */
  function blips() {
    if (phase === 'countdown' || phase === 'racing') {
      const out = mates.filter(m => m.v)
        .map(m => ({ x: m.v.x, z: m.v.z, kind: 'mate', label: m.def.name }));
      const t = phase === 'racing' && hudTarget
        ? hudTarget : { x: start[0], z: start[1], label: CIRCUIT.name };
      out.push({ x: t.x, z: t.z, kind: 'objective', label: t.label });
      return out;
    }
    return inviting()
      ? [{ x: start[0], z: start[1], kind: 'objective', label: CIRCUIT.name }] : [];
  }

  return {
    nearest, startRace, update, diaryHtml, blips,
    // Cooling is not racing: security settle and attention accrual
    // resume, and other activities may start while mates drive off.
    get active() { return phase === 'countdown' || phase === 'racing'; },
    get inviting() { return inviting(); },
    get phase() { return phase; },
    cancel: () => cleanup('despawn'),
  };
}
