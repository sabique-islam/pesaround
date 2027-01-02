// Hosur Road Loop race logic probe (run 175): projection window cannot
// be stolen by the opposite carriageway, corner speeds brake for the
// real turnarounds, and a kinematic AI lap (same targetSpeed the mates
// drive with) lands in a sane band with the faster mate ahead.
import { CIRCUIT, circuitLengths, circuitPointAt } from '../src/race-circuit.js';
import { CORNER, RACERS, createRace, formatTime, mateRecovery, mateTraffic, projectS, racePosition, sanitizeRace, targetSpeed } from '../src/race.js';
import { Garage, MODELS, Vehicle } from '../src/vehicles.js';
import { createSocial } from '../src/social.js';
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { Traffic } from '../src/world/traffic.js';
import { createMissions } from '../src/missions.js';

let fails = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'ok' : 'FAIL'} ${name}${extra ? ` (${extra})` : ''}`);
  if (!ok) fails++;
};
const { total: LAP } = circuitLengths();

// A race with the player stopped on the start line. What the race does comes back beside it; pass what a check needs different.
const newRace = ({ vehicle = {}, garage = {}, api = {}, state = {}, crowd = null } = {}) => {
  const [x, z] = CIRCUIT.points[0], player = { vehicle: { x, z, v: 0, heading: 0, ...vehicle } };
  const spawned = [], inputs = [], parked = [], despawned = [], earned = [], banners = [], objectives = [];
  if (!(garage instanceof Garage)) garage = { // a stand-in whose vehicles never move by themselves
    spawn: (m, x, z, heading) => { const v = { x, z, heading, v: 0, fuel: 0, sync() {} }; spawned.push(v); return v; },
    drive: (v, dt, inp) => inputs.push({ v, inp }), park: v => parked.push(v), despawn: v => despawned.push(v),
    traffic: { cars: [] }, studentTraffic: { agents: [] }, live: [], parked: [], ...garage };
  Object.assign(api, { setMarker() {}, setObjective: t => objectives.push(t), earn: a => earned.push(a), gainXp() {}, ...api });
  // Mirror the real api: objective reads back the last string written.
  let objectiveHtml = '';
  const writeObjective = api.setObjective;
  api.setObjective = t => { objectiveHtml = t ?? ''; writeObjective(t); };
  Object.defineProperty(api, 'objective', { get: () => objectiveHtml });
  const race = createRace({ api, state, player, garage, crowd, sound: {}, banner: (t, s, d) => banners.push(`${s} ${d ?? ''}`), say() {}, dialogue() {} });
  const run = (steps, dt = 0.1) => { for (let i = 0; i < steps; i++) race.update(dt, 'play'); };
  return { race, player, garage, api, state, run, spawned, inputs, parked, despawned, earned, banners, objectives };
};

// Projection: a point on the loop projects back to its own arc-length.
for (const s of [0, 300, 900, 1500, 2200]) {
  const at = circuitPointAt(s);
  const p = projectS(at.x, at.z, s);
  check(`project round-trip s=${s}`, p && Math.abs(p.s - s) < 1 && p.dist < 1, p && `s=${p.s.toFixed(1)} d=${p.dist.toFixed(2)}`);
}
// Anti-theft: standing on the SE carriageway by EC station (circuit
// point 12) while progress says NW-bound (point 3) must not teleport
// progress across the median — the window rejects the far candidate.
{
  const se = CIRCUIT.points[12];
  const p = projectS(se[0], se[1], 330);
  check('opposite carriageway cannot steal projection', !p || Math.abs(p.s - 330) <= 160, p && `s=${p.s.toFixed(0)}`);
  const p2 = projectS(se[0], se[1], null);
  check('unwindowed projection finds SE leg', p2 && p2.s > LAP * 0.8, p2 && `s=${p2.s.toFixed(0)}`);
}
// Lap unwrap: just past the line with progress near a full lap stays > LAP.
{
  const at = circuitPointAt(12);
  const p = projectS(at.x, at.z, LAP - 20);
  check('projection unwraps across start line', p && p.s > LAP, p && `s=${p.s.toFixed(1)}`);
}
// Corner speeds: both turnarounds slow, straights fast.
check('Beratena turnaround corner is slow', CORNER[7] <= 9, `${CORNER[7].toFixed(1)} m/s`);
check('HP break corner is slow', CORNER[0] <= 12, `${CORNER[0].toFixed(1)} m/s`);
check('target speed brakes before turnaround', targetSpeed(1090, 27) < 20, `${targetSpeed(1060, 27).toFixed(1)} m/s at s=1090`);
check('target speed opens on straight', targetSpeed(500, 27) >= 24, `${targetSpeed(500, 27).toFixed(1)} m/s at s=500`);

// Kinematic AI lap per mate: accelerate/brake toward targetSpeed.
function simLap(def) {
  let s = 0, v = 0, t = 0;
  const dt = 0.05;
  while (s < LAP && t < 600) {
    const want = targetSpeed(s, def.top * def.skill);
    v += Math.max(-5.5 * dt, Math.min(4.5 * dt, want - v));
    s += v * dt; t += dt;
  }
  return t;
}
const times = RACERS.map(simLap);
RACERS.forEach((d, i) => check(`${d.name} AI lap sane`, times[i] > 85 && times[i] < 190, formatTime(times[i])));
check('faster mate laps faster', times[0] < times[2], `${formatTime(times[0])} vs ${formatTime(times[2])}`);

check('formatTime', formatTime(125.34) === '2:05.3' && formatTime(0) === '—');
// Run 244: a time just under a minute boundary rounds its seconds up
// to 60.0 — the HUD/banner read "1:60.0" for a 1:59.97 lap.
check('formatTime rolls 59.97 up to the next minute',
  formatTime(59.97) === '1:00.0' && formatTime(119.96) === '2:00.0' && formatTime(59.94) === '0:59.9',
  `${formatTime(59.97)} ${formatTime(119.96)} ${formatTime(59.94)}`);
const bad = sanitizeRace({ races: -3, wins: 'x', bestLap: 1e9, bestTotal: null });
check('sanitizeRace clamps junk', bad.races === 0 && bad.wins === 0 && bad.bestLap === 3600 && bad.bestTotal === 0);
// Run 244: wins cannot exceed races, and a best lap/total faster than
// the fastest vehicle could drive the loop flat-out is junk that no
// real race could ever beat — it must not stick in the diary forever.
const impossible = sanitizeRace({ races: 2, wins: 9, bestLap: 5, bestTotal: 20 });
check('sanitizeRace drops impossible records',
  impossible.wins === 2 && impossible.bestLap === 0 && impossible.bestTotal === 0,
  JSON.stringify(impossible));
const legit = sanitizeRace({ races: 4, wins: 1, bestLap: 95.5, bestTotal: 301.2 });
check('sanitizeRace keeps legit records',
  legit.races === 4 && legit.wins === 1 && legit.bestLap === 95.5 && legit.bestTotal === 301.2);

// Run 179 hardening: a mate who finished earlier stays ahead even if
// they crash after the line and the player passes their arc-length.
check('finished mate stays ahead after post-line crash',
  racePosition(7100, [{ s: 7050, finished: 290 }, { s: 6000, finished: 0 }], 300) === 2);
check('unfinished mate ahead on arc-length counts',
  racePosition(100, [{ s: 200, finished: 0 }, { s: 50, finished: 0 }], 60) === 2);

// Countdown false start: driving off during the countdown must hold it
// (pre-fix the player got a free head start while mates were braked).
{
  const { race, player, run } = newRace(), start = CIRCUIT.points[0];
  check('race starts at HP break', race.startRace() === true);
  player.vehicle.x += 25; player.vehicle.v = 8; // drive off during countdown
  run(50);
  check('countdown held on false start', race.phase === 'countdown', race.phase);
  player.vehicle.x = start[0]; player.vehicle.z = start[1]; player.vehicle.v = 0;
  run(40);
  check('countdown completes once stopped at line', race.phase === 'racing', race.phase);
}

// Run 244 countdown display: countT started at 3.2 and the objective
// showed ceil(countT), so the grid read "4" for 0.2 s, then "GO!" for
// the last 0.2 s while the phase was still countdown — moving on that
// GO was punished as a false start and reset the count.
{
  const r = newRace();
  r.race.startRace();
  const seen = [];
  for (let i = 0; i < 60 * 6 && r.race.phase === 'countdown'; i++) {
    r.race.update(1 / 60, 'play');
    seen.push({ phase: r.race.phase, obj: r.objectives[r.objectives.length - 1] ?? '' });
  }
  check('countdown never shows 4', !seen.some(s => /· 4$/.test(s.obj)),
    seen.find(s => /· 4$/.test(s.obj))?.obj ?? '');
  check('countdown shows 3, 2, 1',
    [3, 2, 1].every(n => seen.some(s => s.obj.endsWith(`· ${n}`))));
  check('GO only once racing', !seen.some(s => s.phase === 'countdown' && s.obj.includes('GO!')),
    seen.find(s => s.phase === 'countdown' && s.obj.includes('GO!'))?.obj ?? '');
  check('countdown still reaches racing', r.race.phase === 'racing', r.race.phase);
}

// Run 182 stuck recovery: a mate wedged on traffic/barrier must not sit
// at full throttle forever. Reverse out first; reset to the line only if
// still wedged; a fallen bike resets directly; brief stops never trigger.
{
  const step = (m, secs, speed, want = 20, down = false) => {
    // Strongest act seen in the window: reset fires for one step only.
    let act = 'drive';
    for (let t = 0; t < secs; t += 0.1) {
      const a = mateRecovery(m, 0.1, speed, want, down);
      if (a === 'reset' || (a === 'reverse' && act === 'drive')) act = a;
    }
    return act;
  };
  const m = {};
  check('moving mate never recovers', step(m, 10, 18) === 'drive');
  check('brief stop does not trigger', step(m, 1, 0) === 'drive' && step(m, 1, 6) === 'drive');
  check('repeated brief stops do not accumulate', step(m, 1, 0) === 'drive' && step(m, 1, 6) === 'drive' && step(m, 1, 0) === 'drive');
  check('crawling in traffic is not stuck', step(m, 6, 3) === 'drive');
  step(m, 2, 6); // clear any residue
  check('wedged mate reverses out', step(m, 2.6, 0) === 'reverse');
  check('reverse holds its full duration', step(m, 1.0, -1) === 'reverse');
  step(m, 0.6, -1); // reverse expires
  check('still wedged after reverse resets', step(m, 2.6, 0) === 'reset');
  check('reset clears recovery state', step(m, 1, 0) === 'drive');
  const m2 = {};
  step(m2, 2.6, 0); step(m2, 1.6, -1); // reverse, expires
  check('mate who got moving reverses again next time', step(m2, 15, 15) === 'drive' && step(m2, 2.6, 0) === 'reverse');
  const m3 = {};
  check('fallen bike resets directly', step(m3, 2.6, 0, 20, true) === 'reset');
}

// Wiring: a mate whose vehicle never moves (wedged) gets reverse inputs
// through garage.drive, then is reset onto the line behind its progress.
{
  const { race, run, spawned, inputs } = newRace();
  race.startRace();
  const gridX = spawned[0].x, gridZ = spawned[0].z;
  run(40); // countdown
  inputs.length = 0;
  run(80); // wedged mates
  check('wedged mate gets reverse inputs', inputs.some(({ inp }) => inp.brk >= 0.8 && !inp.thr));
  check('wedged mate reset onto line', Math.hypot(spawned[0].x - gridX, spawned[0].z - gridZ) > 3,
    `moved ${Math.hypot(spawned[0].x - gridX, spawned[0].z - gridZ).toFixed(1)} m`);
}

// Run 189 interplay hunt: mates vs real traffic. Trunk traffic runs
// 12 m/s every ~26 m (tools/traffic.mjs) while mates run 24-27.5 m/s
// with no traffic braking at all — they rear-ended traffic all race,
// and recovery then reversed them into the next car. A mate must cap
// its pace behind a slower vehicle in its path and shift lane to pass,
// ignore traffic on the flyover above / opposite carriageway, and a
// stopped queue must drop want below the recovery gate.
{
  const mate = { x: 0, z: 0, y: 0, heading: 0, v: 25 }; // forward = +z
  const slow = { x: 0, z: 18, y: 0, heading: 0, v: 12 }; // traffic car shape
  const t1 = mateTraffic(mate, [slow]);
  check('mate caps pace behind slow traffic', t1.cap > 12 && t1.cap < 23.5, `cap=${t1.cap.toFixed(1)}`);
  check('mate shifts lane to pass', Math.abs(t1.shift) > 1, `shift=${t1.shift.toFixed(1)}`);
  const close = mateTraffic(mate, [{ ...slow, z: 7 }]);
  check('mate matches traffic speed at close gap', close.cap <= 13.5, `cap=${close.cap.toFixed(1)}`);
  const queue = mateTraffic(mate, [{ ...slow, z: 6, v: 0 }]);
  check('stopped queue drops want under recovery gate', queue.cap < 6, `cap=${queue.cap.toFixed(1)}`);
  check('flyover traffic above is ignored', mateTraffic(mate, [{ ...slow, y: 9 }]).cap === Infinity);
  check('opposite carriageway is ignored', mateTraffic(mate, [{ ...slow, x: 19, heading: Math.PI, v: 12 }]).cap === Infinity);
  check('traffic behind is ignored', mateTraffic(mate, [{ ...slow, z: -10 }]).cap === Infinity);
  check('clear road is uncapped', mateTraffic(mate, []).cap === Infinity && mateTraffic(mate, []).shift === 0);
  // Live-vehicle shape (vx/vz, e.g. the player or another mate ahead).
  const live = mateTraffic(mate, [{ x: 0.5, z: 15, y: 0, heading: 0, vx: 0, vz: 9 }]);
  check('live vehicle ahead caps pace', live.cap > 9 && live.cap < 18, `cap=${live.cap.toFixed(1)}`);
}

// Run 219 overtaking: the run-189 shift maxed at 2.2 m, less than its
// own 2.4 m cap threshold, and lane clamp +-3.4 ate most of it for the
// outer-lane mates — so the cap never lifted and mates queued behind
// 12 m/s traffic all race (measured run 217 traffic: 66-85% of the
// race under 13 m/s, 778 s for 3 laps vs ~360 s alone). A mate must
// pick a genuinely clear lane (separation past the cap threshold),
// take the other side when that lane is occupied, and queue only when
// both sides are blocked.
{
  const mate = { x: 0, z: 0, y: 0, heading: 0, v: 25 };
  const slow = { x: 0, z: 18, y: 0, heading: 0, v: 12 };
  // Arjun's base lane -2.6, slow car dead ahead in it (side 0).
  const pass = mateTraffic(mate, [slow], -2.6, -2.6);
  check('mate picks a lane clear of the cap threshold', Math.abs(-2.6 + pass.shift - -2.6) >= 2.4,
    `shift=${pass.shift.toFixed(1)} target=${(-2.6 + pass.shift).toFixed(1)}`);
  check('pass target stays on the carriageway', Math.abs(-2.6 + pass.shift) <= 3.4,
    `target=${(-2.6 + pass.shift).toFixed(1)}`);
  // A car alongside in the +lane candidate blocks that side; the mate
  // must still find the other clear lane rather than queue.
  const both = mateTraffic(mate, [slow, { x: 3.4, z: 10, y: 0, heading: 0, v: 12 }], -2.6, -2.6);
  check('occupied pass lane sends mate to the far clear lane', -2.6 + both.shift >= 3,
    `target=${(-2.6 + both.shift).toFixed(1)}`);
  // Cars ahead across the whole carriageway: no clear lane, queue.
  const wall = [-3.4, -1.2, 1.2, 3.4].map(x => ({ x: x + 2.6, z: 20, y: 0, heading: 0, v: 0 }));
  const queued = mateTraffic(mate, wall, -2.6, -2.6);
  check('full-width queue keeps mate in lane, capped', queued.shift === 0 && queued.cap < 14,
    `shift=${queued.shift} cap=${queued.cap.toFixed(1)}`);
}

// Wiring: a mate closing on slow traffic through garage.traffic gets
// brake, not throttle, from driveMate.
{
  const { race, run, garage, spawned, inputs } = newRace();
  race.startRace();
  run(40); // countdown
  // At a pace he would add to on a clear road (25 m/s braked for the first corner with no traffic at all).
  const a = spawned[0], ask = cars => {
    a.v = 8; garage.traffic.cars = cars; inputs.length = 0;
    race.update(0.1, 'play');
    return inputs.find(i => i.v === a)?.inp;
  };
  const clear = ask([]), behind = ask([{ x: a.x + Math.sin(a.heading) * 10, z: a.z + Math.cos(a.heading) * 10, y: a.y ?? 0, heading: a.heading, v: 0 }]);
  check('mate brakes for slow traffic ahead, and only for it', clear?.thr === 1 && !clear.brk && behind?.brk > 0 && !behind.thr, JSON.stringify({ clear, behind }));
}

// Lap-line oscillation must not farm a tiny best lap: cross, reverse
// back, cross again — only the first crossing counts.
{
  const { race, run, player, banners } = newRace();
  race.startRace();
  run(40); // countdown -> racing
  const put = s => { const at = circuitPointAt(s); player.vehicle.x = at.x; player.vehicle.z = at.z; player.vehicle.v = 20; };
  // Walk progress up to just before the line at driving pace (run 206:
  // progress only accepts plausible per-frame steps, so probes drive
  // instead of teleporting in window-sized hops).
  let cur = 0;
  const walk = to => { while (Math.abs(to - cur) > 4) { cur += Math.sign(to - cur) * 4; put(cur); race.update(0.1, 'play'); } cur = to; put(cur); race.update(0.1, 'play'); };
  walk(LAP - 5);
  walk(LAP + 5); // lap 2 begins
  walk(LAP - 5); // reverse back over the line
  walk(LAP + 5); // cross again seconds later
  const lapBanners = banners.filter(b => /Lap 2/.test(b));
  check('lap line counted once despite oscillation', lapBanners.length === 1, `${lapBanners.length} lap-2 banners`);
}

// Getting out during the countdown leaves the race (interplay OWNERS
// promises 'get out to leave it'); pre-fix the countdown held forever
// with mates braked on the grid in a live carriageway.
{
  const { race, run, player } = newRace();
  race.startRace();
  player.vehicle = null; // get out during countdown
  run(80);
  check('getting out during countdown leaves race', race.phase === 'cooling' && !race.active, race.phase);
}

// Run 191 start-grid hunt. The countdown held mates with { brk: 1 },
// but brk at a standstill is reverse: a car flips into reverse gear
// after 0.2 s and a bike paddles backwards after 0.25 s (handling.js).
// Measured on real vehicles: bikes reversed 2.2 m during the 3.2 s
// countdown, Kiran's hatch 13.7 m at -6 m/s, needing 3.6 s after GO
// just to return to his grid slot — and a false-start hold reversed
// the grid indefinitely. The fake garage above cannot see this, so
// this probe drives the real Garage/Vehicle through createRace.
{
  const spatial = {
    groundAt: () => 0, slopeAt: () => null, gripAt: () => 1,
    cw: { add: () => ({}), remove() {} }, collide: () => 0,
  };
  const mkRace = () => newRace({ garage: new Garage(new THREE.Scene(), { vehicles: [] }, spatial) });
  { // Countdown: mates stay on their grid slots until GO.
    const { garage, race } = mkRace();
    check('real-garage race starts', race.startRace() === true);
    const grid = garage.live.map(v => ({ x: v.x, z: v.z }));
    for (let i = 0; i < 60 * 6 && race.phase === 'countdown'; i++) race.update(1 / 60, 'play');
    check('countdown reaches racing', race.phase === 'racing', race.phase);
    garage.live.forEach((v, i) => {
      const moved = Math.hypot(v.x - grid[i].x, v.z - grid[i].z);
      check(`mate ${i} held on grid through countdown`, moved < 0.6, `moved ${moved.toFixed(2)} m, v=${v.v.toFixed(2)}, gear=${v.gear}`);
    });
  }
  { // False-start hold: player drives ahead of the line and stays there;
    // mates must wait on the grid, not reverse down the carriageway.
    const { garage, player, race } = mkRace();
    race.startRace();
    const grid = garage.live.map(v => ({ x: v.x, z: v.z }));
    const ahead = circuitPointAt(30);
    player.vehicle.x = ahead.x; player.vehicle.z = ahead.z; player.vehicle.v = 0;
    for (let i = 0; i < 60 * 6; i++) race.update(1 / 60, 'play');
    check('false start still holds countdown', race.phase === 'countdown', race.phase);
    garage.live.forEach((v, i) => {
      const moved = Math.hypot(v.x - grid[i].x, v.z - grid[i].z);
      check(`mate ${i} held on grid through false-start wait`, moved < 0.6, `moved ${moved.toFixed(2)} m, v=${v.v.toFixed(2)}, gear=${v.gear}`);
    });
  }
}

// Run 191 grid eligibility: nearest() used to accept any stopped
// vehicle within 55 m of the line — s=+54 up the road (me.s clamped
// to 0, a 54 m head start), s=-60 behind the whole grid, or 40 m off
// the circuit on a side road (projection distance unchecked). The
// grid is the carriageway at/behind the line.
{
  const start = CIRCUIT.points[0];
  const mk = (x, z) => newRace({ vehicle: { x, z } }).race;
  const at = s => { const p = circuitPointAt(s); return mk(p.x, p.z); };
  check('no start 30 m ahead of the line', at(30).startRace() === false);
  check('no start 60 m behind the grid', at(-60).startRace() === false);
  check('no start 40 m off the circuit', mk(start[0] + 40, start[1]).startRace() === false);
  check('start on the line', at(0).startRace() === true);
  check('start behind the line on the grid approach', at(-20).startRace() === true);
}

// Run 191 spawn clearance: garage.spawn's spiral clear() checks parked
// and live vehicles but not student-traffic agents, so a mate could
// spawn inside a student car sitting on his slot. The grid slot must
// shift back along the circuit to a clear spot instead.
{
  const arjunAt = circuitPointAt(-14);
  const slot = {
    x: arjunAt.x + Math.cos(arjunAt.heading) * RACERS[0].lane,
    z: arjunAt.z - Math.sin(arjunAt.heading) * RACERS[0].lane,
  };
  const { race, spawned } = newRace({ garage: { studentTraffic: { agents: [{ ...slot, y: 0, heading: 0, v: 0 }] } } });
  check('race starts with student car on Arjun slot', race.startRace() === true);
  const p = projectS(spawned[0].x, spawned[0].z, -14);
  check('Arjun grid slot shifts back clear of student car',
    !!p && p.s <= -20 && p.dist < 7 && Math.hypot(spawned[0].x - slot.x, spawned[0].z - slot.z) > 4.5,
    p && `s=${p.s.toFixed(1)} dist=${p.dist.toFixed(1)}`);
}

// Run 193 finish/results hunt. The finish path had no wiring probe at
// all, and three defects sat in it: (1) racePosition required
// finished < raceT, so a mate who crossed in the same tick as the
// player (mates are driven first, so he crossed first) was not counted
// ahead — player took the win and the P1 reward; (2) race.js never
// consulted api.rewardsOff, so a cheat/creative run recorded wins and
// unbeatable best lap/total permanently even though earn/gainXp
// self-block; (3) finished mates kept circulating at full race pace
// forever and there was no DNF — a player who never finished got no
// result and full-pace mates lapping into them indefinitely.
check('same-tick mate finish counts ahead',
  racePosition(7100, [{ s: 7110, finished: 300 }], 300) === 2);
{
  const mkFinishRace = () => {
    const flags = { rewardsOff: false };
    const made = newRace({ api: { rewardsOff: () => flags.rewardsOff } }), { race, player, run } = made;
    const put = (veh, s) => { const at = circuitPointAt(s); veh.x = at.x; veh.z = at.z; veh.heading = at.heading; veh.v = 20; };
    const go = () => { race.startRace(); run(40); };
    const drivePlayerTo = toS => { // at driving pace, not teleports (run 206)
      for (let s = 4; s <= toS; s += 4) { put(player.vehicle, s); race.update(0.1, 'play'); }
      put(player.vehicle, toS); race.update(0.1, 'play');
    };
    return { ...made, flags, put, go, drivePlayerTo };
  };
  { // Clean win: records, reward once, mates cool down (run 204), no re-earn.
    const r = mkFinishRace(); r.go();
    r.drivePlayerTo(CIRCUIT.laps * LAP + 10);
    // Cooling, or already idle: stand-in mates reset-ratchet forward
    // (run 259), so by the finish they sit >200 m from the line and
    // cooling despawns them before this reads the phase.
    check('player finish ends race', (r.race.phase === 'cooling' || r.race.phase === 'idle') && !r.race.active, r.race.phase);
    check('win recorded with P1 reward once',
      r.state.race.races === 1 && r.state.race.wins === 1 && r.earned.length === 1 && r.earned[0] === 1500,
      JSON.stringify({ race: r.state.race, earned: r.earned }));
    check('mates not parked dead at finish', r.parked.length === 0, `${r.parked.length} parked`);
    r.run(20);
    check('no double reward after finish', r.earned.length === 1 && r.state.race.races === 1);
  }
  { // Cheats on mid-race, off again before the line: records stay clean.
    const r = mkFinishRace(); r.go();
    r.flags.rewardsOff = true;
    r.drivePlayerTo(500);
    r.flags.rewardsOff = false;
    r.drivePlayerTo(CIRCUIT.laps * LAP + 10);
    check('cheat-tainted race records nothing',
      r.state.race.races === 0 && r.state.race.wins === 0 && r.state.race.bestLap === 0 && r.state.race.bestTotal === 0,
      JSON.stringify(r.state.race));
    check('cheat-tainted race pays nothing and says so',
      r.earned.length === 0 && r.banners.some(b => /rewards paused/i.test(b)), JSON.stringify(r.banners));
  }
  { // All mates finish, player dawdles: finished mates cool down, HUD
    // warns, and the race DNFs the player instead of running forever.
    const r = mkFinishRace(); r.go();
    r.put(r.player.vehicle, 100); r.race.update(0.1, 'play');
    for (let s = -40; s <= CIRCUIT.laps * LAP + 500; s += 4) { // mates drive it at pace (run 209: hops no longer count)
      for (const v of r.spawned) r.put(v, s);
      r.race.update(0.1, 'play');
    }
    check('race still running with player last', r.race.phase === 'racing', r.race.phase);
    r.spawned[0].v = 20; r.inputs.length = 0;
    r.race.update(0.1, 'play');
    const cool = r.inputs.find(i => i.v === r.spawned[0])?.inp;
    check('finished mate cools down, not full pace', !!cool && cool.brk > 0 && !cool.thr, JSON.stringify(cool));
    check('HUD warns of DNF deadline', r.objectives.some(t => /DNF/.test(t)),
      r.objectives[r.objectives.length - 1] ?? '');
    for (let i = 0; i < 240 && r.race.phase === 'racing'; i++) r.race.update(0.5, 'play');
    check('dawdling player is DNFd, race ends', r.race.phase === 'cooling' && !r.race.active, r.race.phase);
    // Amended run 249: this player never left the grid (the put(100)
    // hop is pace-rejected), so the DNF pays nothing — see the idle-DNF
    // farming probe at the end of this file. It used to expect the
    // last-place 300 here, encoding the farm as expected behaviour.
    check('DNF records race, no win, no best total, no reward off the grid',
      r.state.race.races === 1 && r.state.race.wins === 0 && r.state.race.bestTotal === 0
      && r.earned.length === 0 && r.banners.some(b => /DNF/.test(b)),
      JSON.stringify({ race: r.state.race, earned: r.earned, banners: r.banners }));
  }
}

// Run 195 race-vs-world interplay hunt. Missions/zombie correctly yield
// via OWNERS, but three older systems did not know a race was running:
// (1) a panel (phone/map) left mates racing and raceT/DNF running while
// the player was frozen out of input — cricket freezes on panelOpen,
// race did not; (2) security settle fined/escorted mid-race (stopped on
// the grid with 2-3 stars, or stopped after a crash) — the 3-star escort
// dismounted and teleported the player to the gate mid-race; (3) mate
// vehicles were ordinary live vehicles to the garage: the player could
// mount Arjun's bike (his progress froze, DNF could never trigger), a
// shoved mate coast-parked itself solid mid-race leaving an invisible
// wall when it drove off, and a mate ragdolling a student charged the
// player 0.8 security attention.
{
  const { race, run, api, spawned, inputs, parked, despawned } = newRace({ api: { panelOpen: false } });
  check('interplay race starts', race.startRace() === true);
  check('mate vehicles marked AI-driven', spawned.length === 3 && spawned.every(v => v.aiDriven),
    JSON.stringify(spawned.map(v => v.aiDriven ?? null)));
  api.panelOpen = true;
  run(100);
  check('panel open freezes countdown', race.phase === 'countdown', race.phase);
  api.panelOpen = false;
  run(40);
  check('countdown completes after panel closes', race.phase === 'racing', race.phase);
  inputs.length = 0;
  api.panelOpen = true;
  run(100);
  check('panel open freezes mates mid-race', inputs.length === 0, `${inputs.length} mate inputs`);
  api.panelOpen = false;
  race.cancel();
  check('cancel despawns mates and parks nothing (run 204)',
    despawned.length === 3 && parked.length === 0,
    JSON.stringify({ despawned: despawned.length, parked: parked.length }));
}
{
  const spatial = { groundAt: () => 0, slopeAt: () => null, gripAt: () => 1,
    cw: { add: () => ({}), remove() {} }, collide: () => 0 };
  const g = new Garage(new THREE.Scene(), { vehicles: [] }, spatial);
  const mate = new Vehicle('duke', '#c33', 0, 0, 0, 0);
  mate.id = 'mate'; mate.grounded = true; mate.aiDriven = 'Arjun'; g.live.push(mate);
  check('player cannot mount a mate vehicle', g.nearest(0, 0, 2.6, 0) === null,
    JSON.stringify(g.nearest(0, 0, 2.6, 0)?.live?.id ?? null));
  mate._coast = true; mate._coastT = 0; mate.vx = 0; mate.vz = 0;
  for (let i = 0; i < 30; i++) g.lod({ x: 0, z: 0 }, 0.1);
  check('shoved mate does not coast-park itself mid-race', !mate.solids && mate.aiDriven === 'Arjun',
    JSON.stringify({ solids: !!mate.solids, aiDriven: mate.aiDriven ?? null }));
  let hits = 0;
  g.crowd = { bump: () => 'ragdoll' };
  g.onStudentHit = () => hits++;
  g.drive(mate, 1 / 60, { thr: 0.5 });
  check('mate hitting a student does not blame the player', hits === 0, `${hits} reports`);
  const mine = new Vehicle('duke', '#33c', 0, -50, 0, 0);
  mine.id = 'mine'; mine.ridden = true; mine.grounded = true; g.live.push(mine);
  g.drive(mine, 1 / 60, { thr: 0.5 });
  check('player hitting a student still reports', hits === 1, `${hits} reports`);
  g.park(mate);
  check('parking a mate vehicle clears the AI mark', !mate.aiDriven, `${mate.aiDriven ?? null}`);
}
{
  const state = { attention: 3, cash: 1000, fines: 0 };
  let placed = null;
  const player = { vehicle: { v: 0, events: [] }, vel: { x: 0, z: 0 }, creative: false, yaw: 0,
    dismount() { this.vehicle = null; }, place(x, z) { placed = [x, z]; } };
  const api = { inr: n => `₹${n}`, panelOpen: false, race: { active: true },
    refreshHud() {}, setMarker() {} };
  const social = createSocial({ api, state, save() {}, say() {}, dialogue() {}, banner() {},
    openPanel() {}, closePanel() {}, player, crowd: null, sound: { sting() {} },
    place: () => ({ x: 1, z: 2 }) });
  for (let i = 0; i < 60; i++) social.update(0.1, 'play');
  check('security settle deferred while race runs', state.cash === 1000 && placed === null,
    JSON.stringify({ cash: state.cash, placed }));
  api.race.active = false;
  for (let i = 0; i < 60; i++) social.update(0.1, 'play');
  check('security settle lands after the race', state.cash === 700 && placed !== null,
    JSON.stringify({ cash: state.cash, placed }));
}

// Run 197 race-vs-world interplay, deeper. (1) The settle deferral
// (run 195) only delayed the fine: sanctioned racing on the Hosur Road
// highway still accrued campus-security attention all race — speeding
// past students at race pace, near misses at bus stops, and crashes
// including a mate ramming the player — so a clean race ended at 2-3
// stars and the fine/escort landed the moment the player stopped.
// (2) A finished mate skipped stuck recovery, so one wedged on the
// median after the line sat at full throttle on the circuit blocking
// the still-racing player until the DNF clock ran out. (3) Progress
// projection is horizontal-only, so a fly-cheat vehicle flown around
// the loop counted laps and finished (tainted, but still a "win").
{
  const state = { attention: 0, cash: 1000, fines: 0, stunts: 0 };
  const player = { vehicle: { x: 0, z: 0, y: 0, v: 20, impact: 2, crashHit: 0, events: [] },
    vel: { x: 0, z: 0 }, creative: false, yaw: 0 };
  const crowd = { nearest: () => ({ p: { down: false } }), react() {}, startle() {} };
  const api = { inr: n => `₹${n}`, panelOpen: false, race: { active: true },
    refreshHud() {}, setMarker() {}, earn() {}, gainXp() {}, rewardsOff: () => false };
  const social = createSocial({ api, state, save() {}, say() {}, dialogue() {}, banner() {},
    openPanel() {}, closePanel() {}, player, crowd, sound: { sting() {}, blip() {} },
    place: () => ({ x: 1, z: 2 }) });
  for (let i = 0; i < 30; i++) social.update(0.1, 'play');
  check('racing on the highway accrues no security attention', state.attention === 0,
    `attention=${state.attention.toFixed(2)}`);
  api.race.active = false;
  for (let i = 0; i < 30; i++) social.update(0.1, 'play');
  check('same driving off-race still draws attention', state.attention > 0.5,
    `attention=${state.attention.toFixed(2)}`);
}
{
  const { race, player, run, spawned, inputs } = newRace();
  const put = (veh, s) => { const at = circuitPointAt(s); veh.x = at.x; veh.z = at.z; veh.heading = at.heading; veh.v = 20; };
  race.startRace();
  run(40);
  put(player.vehicle, 100); race.update(0.1, 'play');
  for (let s = -40; s <= CIRCUIT.laps * LAP + 500; s += 4) { // at pace (run 209)
    for (const v of spawned) put(v, s);
    race.update(0.1, 'play');
  }
  // Arjun finished, then wedges nose-first on the median at a standstill.
  spawned[0].v = 0; inputs.length = 0;
  run(40);
  const rev = inputs.filter(i => i.v === spawned[0] && i.inp.brk >= 0.8 && !i.inp.thr);
  check('finished wedged mate reverses out instead of blocking the circuit', rev.length > 0,
    `${inputs.filter(i => i.v === spawned[0]).length} inputs, ${rev.length} reverse`);
  race.cancel();
}
{
  const made = newRace({ api: { rewardsOff: () => !!made.player.vehicle.fly } }), { race, player, run, earned } = made;
  const put = s => { const at = circuitPointAt(s); player.vehicle.x = at.x; player.vehicle.z = at.z; player.vehicle.v = 25; };
  race.startRace();
  run(40);
  player.vehicle.fly = true; // cheat vehicle flown around the whole loop
  for (let s = 100; s <= CIRCUIT.laps * LAP + 10; s += 100) { put(s); race.update(0.1, 'play'); }
  put(CIRCUIT.laps * LAP + 10); race.update(0.1, 'play');
  check('flying the loop does not count laps or finish', race.phase === 'racing' && earned.length === 0,
    `${race.phase}, earned=${JSON.stringify(earned)}`);
  race.cancel();
}

// Run 199 race-vs-saves interplay: saves.js quits every active system
// on load/new-game (a mission or innings must not pay into the restored
// timeline) but the list predates racing (run 175), so loading a save
// or starting a new game mid-race left mates driving and the race able
// to finish and pay/record into the fresh state. And snapshot() picks
// the last live vehicle when the player is on foot — mid-race that is
// a mate's AI-driven ride, saved as the player's own vehicle.
{
  // saves.js/campus.js read browser globals at import/construct time.
  globalThis.addEventListener ??= () => {};
  globalThis.document ??= { documentElement: { dataset: {} } };
  const { createSaves } = await import('../src/saves.js');
  const { CAMPUS } = await import('../src/campus.js');
  const start = CIRCUIT.points[0];
  const state = { cash: 1000, xp: 0, level: 1 };
  const own = { key: 'ownbike', x: start[0], z: start[1], heading: 0, v: 0, fuel: 0.5, damage: 0,
    color: { getHexString: () => '112233' } };
  const player = { vehicle: own, pos: { x: start[0], z: start[1], y: 0 }, yaw: 0, facing: 0,
    student: null, dismount() { this.vehicle = null; },
    place(x, z) { this.pos.x = x; this.pos.z = z; } };
  const live = [], parked = [], despawned = [], earned = [];
  const garage = {
    live, parked, traffic: { cars: [] }, studentTraffic: { agents: [] },
    spawn: (key, x, z, heading) => {
      const v = { key, x, z, heading, v: 0, fuel: 0, damage: 0, sync() {},
        color: { getHexString: () => 'ff0000' } };
      live.push(v); return v;
    },
    drive() {}, park(v) { parked.push(v); },
    despawn(v) { despawned.push(v); v.aiDriven = null; live.splice(live.indexOf(v), 1); },
  };
  const api = { inr: n => `₹${n}`, panelOpen: false, setMarker() {}, setObjective() {},
    earn: a => earned.push(a), gainXp() {}, rewardsOff: () => false,
    refreshHud() {}, social: { setFollower() {}, follower: null } };
  const race = createRace({ api, state, player, garage,
    sound: {}, banner() {}, say() {}, dialogue() {} });
  api.race = race;
  const storeData = new Map();
  const saves = createSaves({ api, state, player, garage, crowd: null,
    store: { get: (k, d) => storeData.get(k) ?? d, set: (k, v) => { storeData.set(k, v); return true; } },
    say() {}, banner() {}, openPanel() {}, closePanel() {}, save() {},
    world: { spawn: { x: 0, z: 0, yaw: 0 } },
    freshState: () => ({ cash: 500, xp: 0, level: 1 }) });
  const beginRace = () => {
    own.x = start[0]; own.z = start[1]; own.v = 0; player.vehicle = own;
    race.startRace();
    for (let i = 0; i < 40; i++) race.update(0.1, 'play');
  };
  beginRace();
  check('race running before save interplay', race.phase === 'racing', race.phase);
  // On foot mid-race (grace period): the snapshot must not claim a
  // mate's AI-driven vehicle as the player's.
  player.vehicle = null;
  const snap = saves.snapshot();
  check('snapshot on foot mid-race does not save a mate vehicle',
    !snap.vehicle || snap.vehicle.key === 'ownbike', JSON.stringify(snap.vehicle));
  player.vehicle = own;
  // Loading a save mid-race ends the race: mates despawned (run 204),
  // nothing left to finish into the restored state.
  parked.length = 0; despawned.length = 0;
  const matesBefore = live.filter(v => v.aiDriven);
  saves.apply({ v: 1, at: Date.now(), campus: CAMPUS.id, pos: [10, 20], yaw: 0,
    state: { cash: 700, xp: 0, level: 1, race: { races: 0, wins: 0, bestLap: 0, bestTotal: 0 } },
    vehicle: null, follower: null });
  check('loading a save mid-race cancels the race', !race.active, race.phase);
  check('load despawns mates, parks nothing on the circuit',
    despawned.length === matesBefore.length && parked.length === 0 && matesBefore.every(v => !v.aiDriven),
    `despawned=${despawned.length}/${matesBefore.length} parked=${parked.length}`);
  // New game mid-race likewise.
  beginRace();
  check('race running again before new game', race.phase === 'racing', race.phase);
  saves.newGame();
  check('new game mid-race cancels the race', !race.active, race.phase);
  check('cancelled races paid nothing', earned.length === 0, JSON.stringify(earned));
}

// Run 201: the wedged-mate reset path assigned `v.v = 0`, but
// Vehicle.v is a getter-only property (vx/vz are the real velocity) —
// the same TypeError that froze the game on Ivy's cow crash (run 80,
// street.js). Every earlier reset probe used fake mate vehicles with a
// writable v, so the throw never showed. Drive a real Garage mate
// into the fallen-bike reset and require it to land upright, stopped.
{
  const spatial = {
    groundAt: () => 0, slopeAt: () => null, gripAt: () => 1,
    cw: { add: () => ({}), remove() {} }, collide: () => 0,
  };
  const garage = new Garage(new THREE.Scene(), { vehicles: [] }, spatial);
  const { race } = newRace({ garage });
  check('reset probe race starts', race.startRace() === true);
  for (let i = 0; i < 60 * 6 && race.phase === 'countdown'; i++) race.update(1 / 60, 'play');
  check('reset probe reaches racing', race.phase === 'racing', race.phase);
  const mate = garage.live[0]; // Arjun's Duke, a real Vehicle
  check('mate is a real Vehicle with getter-only v',
    mate instanceof Vehicle && !Object.getOwnPropertyDescriptor(Object.getPrototypeOf(mate), 'v')?.set);
  mate.down = true; mate.roll = 1.15;
  let threw = null;
  try {
    for (let i = 0; i < 60 * 6 && mate.down; i++) {
      mate.vx = 0; mate.vz = 0; // wedged fallen: wanting pace, not moving
      race.update(1 / 60, 'play');
    }
  } catch (e) { threw = e; }
  check('fallen mate reset does not throw', !threw, threw && `${threw.name}: ${threw.message}`);
  check('fallen mate reset lands upright and stopped',
    !mate.down && mate.roll === 0 && Math.abs(mate.v) < 0.01,
    `down=${mate.down} roll=${mate.roll} v=${mate.v?.toFixed?.(2)}`);
  check('race survives the mate reset', race.phase === 'racing', race.phase);
}

// Run 204 mate-cleanup hunt: cleanup() parked every mate where it stood
// — garage.park zeroes velocity instantly and solidifies, so finishing
// (or abandoning, or loading a save) froze mates doing up to 27 m/s
// dead on the Hosur Road carriageway as permanent parked obstacles on
// the circuit, accumulating race after race. Mates must instead drive
// off at cooldown pace and despawn out of sight; cancel (save load /
// new game) despawns at once; a rematch during cooldown clears them.
{
  const mk = () => {
    const made = newRace({ api: { rewardsOff: () => false } }), { race, player, run } = made;
    const put = (veh, s, v = 20) => { const at = circuitPointAt(s); veh.x = at.x; veh.z = at.z; veh.heading = at.heading; veh.v = v; };
    const go = () => { race.startRace(); run(40); };
    const finishPlayer = () => { for (let s = 4; s <= CIRCUIT.laps * LAP; s += 4) { put(player.vehicle, s); race.update(0.1, 'play'); } put(player.vehicle, CIRCUIT.laps * LAP + 2); race.update(0.1, 'play'); };
    return { ...made, put, go, finishPlayer };
  };
  { // Finish with mates still at race pace behind: no instant park.
    const r = mk(); r.go();
    for (const v of r.spawned) r.put(v, CIRCUIT.laps * LAP - 30); // just behind the player, still at pace
    r.finishPlayer();
    check('finish does not park mates dead on carriageway', r.parked.length === 0, `${r.parked.length} parked`);
    check('mates cool down after finish, race no longer active',
      r.race.phase === 'cooling' && r.race.active === false, `${r.race.phase} active=${r.race.active}`);
    r.inputs.length = 0;
    r.race.update(0.1, 'play');
    check('cooling mates keep driving, braking to cooldown pace',
      r.inputs.length === 3 && r.inputs.every(i => i.inp.brk > 0 && !i.inp.thr),
      JSON.stringify(r.inputs.map(i => i.inp)));
    for (const v of r.spawned) r.put(v, 900); // far from the player at the line
    r.race.update(0.1, 'play');
    check('cooling mates despawn out of sight, back to idle',
      r.despawned.length === 3 && r.race.phase === 'idle',
      `${r.despawned.length} despawned phase=${r.race.phase}`);
  }
  { // Cooling mates that never get far still leave on the clock.
    const r = mk(); r.go(); r.finishPlayer();
    for (let i = 0; i < 200 && r.race.phase !== 'idle'; i++) r.race.update(0.5, 'play');
    check('cooling mates leave on timeout, never parked',
      r.despawned.length === 3 && r.parked.length === 0 && r.race.phase === 'idle',
      `${r.despawned.length} despawned ${r.parked.length} parked phase=${r.race.phase}`);
  }
  { // Rematch during cooldown: old mates clear, new grid spawns.
    const r = mk(); r.go(); r.finishPlayer();
    const start = CIRCUIT.points[0];
    r.player.vehicle.x = start[0]; r.player.vehicle.z = start[1]; r.player.vehicle.v = 0;
    check('rematch offered during cooldown', !!r.race.nearest());
    check('rematch starts during cooldown', r.race.startRace() === true && r.race.phase === 'countdown', r.race.phase);
    check('rematch despawns old mates, spawns fresh grid',
      r.despawned.length === 3 && r.spawned.length === 6 && r.parked.length === 0,
      `${r.despawned.length} despawned ${r.spawned.length} spawned ${r.parked.length} parked`);
  }
  { // Cancel (save load / new game) despawns at once, parks nothing.
    const r = mk(); r.go();
    r.race.cancel();
    check('cancel despawns mates, parks nothing on circuit',
      r.despawned.length === 3 && r.parked.length === 0 && r.race.phase === 'idle',
      `${r.despawned.length} despawned ${r.parked.length} parked phase=${r.race.phase}`);
  }
  { // Abandoning the countdown: mates drive off, not parked on the grid.
    const r = mk(); r.race.startRace();
    r.player.vehicle = null;
    r.run(60);
    check('countdown abandon sends mates off, none parked on grid',
      r.parked.length === 0 && r.race.phase === 'cooling',
      `${r.parked.length} parked phase=${r.race.phase}`);
    r.inputs.length = 0;
    r.race.update(0.1, 'play');
    check('abandoned mates drive away under power',
      r.inputs.length === 3 && r.inputs.every(i => i.inp.thr > 0),
      JSON.stringify(r.inputs.map(i => i.inp)));
  }
  { // Real Garage.despawn: live list, solids and scene all cleared.
    const spatial = { groundAt: () => 0, slopeAt: () => null, gripAt: () => 1,
      cw: { add: () => ({}), remove() {} }, collide: () => 0 };
    const scene = new THREE.Scene();
    const g = new Garage(scene, { vehicles: [] }, spatial);
    const mate = new Vehicle('duke', '#c33', 0, 0, 0, 0);
    mate.id = 's99'; mate.aiDriven = 'Arjun'; g.live.push(mate); scene.add(mate.root);
    g.park(mate); // solidified, as a parked mate would be
    check('real despawn removes mate from live, solids and scene',
      g.despawn(mate) === true && !g.live.includes(mate) && !mate.solids
      && !scene.children.includes(mate.root) && !mate.aiDriven);
    const ridden = new Vehicle('duke', '#33c', 5, 0, 0, 0);
    ridden.ridden = true; g.live.push(ridden);
    check('despawn never removes the ridden vehicle',
      g.despawn(ridden) === false && g.live.includes(ridden));
  }
}

// Run 280: garage.spawn parks what it spawns — solidified at the spot
// (spawn's contract: mount it with take(), which unsolidifies). Race
// mates are never taken; the race drives them straight off the grid,
// so each mate's parked solid stayed behind at his grid slot as an
// invisible wall on the circuit for the whole race (and cooldown):
// the player crossing the line on lap 2, and every mate crossing the
// other two slots, hit a vehicle that was no longer there. A vehicle
// being driven is live, not parked — drive() must drop its solid.
{
  const removed = [];
  const spatial = { groundAt: () => 0, heightAt: () => 0, slopeAt: () => null, gripAt: () => 1,
    cw: { add: () => ({}), remove: s => removed.push(s) }, collide: () => 0 };
  const g = new Garage(new THREE.Scene(), { vehicles: [] }, spatial);
  const r = newRace({ garage: g, api: { rewardsOff: () => false } });
  check('real-garage race starts', r.race.startRace() === true, r.race.phase);
  const mates = g.live.filter(v => v.aiDriven);
  check('grid mates spawned solid at their slots',
    mates.length === 3 && mates.every(v => v.solids?.length),
    JSON.stringify(mates.map(v => v.solids?.length ?? 0)));
  r.run(5); // countdown frames: mates held under drive()
  check('driven mates carry no parked solid',
    mates.every(v => !v.solids) && removed.length >= 3,
    JSON.stringify({ solids: mates.map(v => v.solids?.length ?? 0), removed: removed.length }));
  // Control: parking a driven vehicle solidifies it again.
  g.park(mates[0]);
  check('parking re-solidifies a driven vehicle', !!mates[0].solids?.length);
  r.race.cancel();
}

// Run 206 race progress integrity: player progress accepted any
// projection within 60 m of the racing line and any jump inside the
// +-160 m window, so driving a parallel road (campus/service roads run
// within 60 m of Hosur Road) counted laps without driving the loop,
// and 150 m hops every frame finished in seconds with a fake best lap.
// Progress must stay on the carriageway and move at driving pace;
// off course holds progress and the HUD says to return to the marker.
{
  const mk = () => {
    const made = newRace({ api: { rewardsOff: () => false } }), { race, player, run } = made;
    const put = (s, lane = 0) => {
      const at = circuitPointAt(s);
      player.vehicle.x = at.x + Math.cos(at.heading) * lane;
      player.vehicle.z = at.z - Math.sin(at.heading) * lane;
      player.vehicle.heading = at.heading; player.vehicle.v = 20;
    };
    const go = () => { race.startRace(); run(40); };
    return { ...made, put, go };
  };
  { // Parallel road 40 m off the line: no laps, no finish, no pay.
    const r = mk(); r.go();
    for (let s = 4; s <= CIRCUIT.laps * LAP + 40; s += 4) { r.put(s, 40); r.race.update(0.1, 'play'); }
    check('driving 40 m off the circuit counts no laps or finish',
      r.race.phase === 'racing' && r.earned.length === 0,
      `${r.race.phase} earned=${JSON.stringify(r.earned)}`);
    check('HUD tells the off-course player to return to the marker',
      r.objectives.some(t => /off course/i.test(t)), r.objectives[r.objectives.length - 1] ?? '');
    r.race.cancel();
  }
  { // 150 m hops along the line: progress holds, no fake finish.
    const r = mk(); r.go();
    for (let s = 150; s <= CIRCUIT.laps * LAP + 150; s += 150) { r.put(s); r.race.update(0.1, 'play'); }
    check('150 m hops along the line do not finish the race',
      r.race.phase === 'racing' && r.earned.length === 0,
      `${r.race.phase} earned=${JSON.stringify(r.earned)}`);
    r.race.cancel();
  }
  { // Control: driving the line at pace still finishes and pays.
    const r = mk(); r.go();
    for (let s = 4; s <= CIRCUIT.laps * LAP + 4; s += 4) { r.put(s); r.race.update(0.1, 'play'); }
    check('driving the circuit at pace still finishes and pays',
      r.race.phase === 'cooling' && r.earned.length === 1,
      `${r.race.phase} earned=${JSON.stringify(r.earned)}`);
  }
  { // Off course then back to the marker: progress resumes.
    const r = mk(); r.go();
    for (let s = 4; s <= 200; s += 4) { r.put(s); r.race.update(0.1, 'play'); }
    for (let s = 204; s <= 600; s += 4) { r.put(s, 40); r.race.update(0.1, 'play'); } // shortcut attempt
    for (let s = 204; s <= CIRCUIT.laps * LAP + 4; s += 4) { r.put(s); r.race.update(0.1, 'play'); }
    check('returning to the circuit resumes progress and finishes',
      r.race.phase === 'cooling' && r.earned.length === 1,
      `${r.race.phase} earned=${JSON.stringify(r.earned)}`);
  }
}

// Run 209 race progress integrity, mate side + wrong way: run 206 held
// PLAYER progress to the carriageway at driving pace, but mate progress
// still accepted any projection within 45 m of the line and any jump
// inside the +-160 m window (m.s = max(m.s - 2, proj.s) — the -2 is per
// FRAME, so a mate shoved backwards lost progress at 120 m/s at 60 fps
// and 60 m/s at 30 fps, and a mate knocked 100 m forward or onto a
// parallel road 40 m away kept the gain and could "finish", starting
// the player's DNF clock). The player's per-frame slack (+3 m) was also
// frame-rate dependent: 3 m hops at 60 fps counted as driving. And
// driving the loop backwards at pace showed no wrong-way warning.
{
  const mk = () => {
    const made = newRace({ api: { rewardsOff: () => false } });
    const put = (veh, s, lane = 0) => {
      const at = circuitPointAt(s);
      veh.x = at.x + Math.cos(at.heading) * lane;
      veh.z = at.z - Math.sin(at.heading) * lane;
      veh.heading = at.heading; veh.v = 20;
    };
    const go = () => { made.race.startRace(); made.run(40); };
    return { ...made, put, go };
  };
  { // Mates hopped 100 m at a time past the line: no finish, no DNF clock.
    const r = mk(); r.go();
    for (let s = 100; s <= CIRCUIT.laps * LAP + 500; s += 100) {
      for (const v of r.spawned) r.put(v, s);
      r.race.update(0.1, 'play');
    }
    check('mate 100 m hops do not finish mates or start the DNF clock',
      r.race.phase === 'racing' && !r.objectives.some(t => /DNF/.test(t)),
      `${r.race.phase} last=${r.objectives[r.objectives.length - 1] ?? ''}`);
    r.race.cancel();
  }
  { // Mates driving a parallel line 40 m off the circuit at pace: held.
    const r = mk(); r.go();
    for (let s = 4; s <= CIRCUIT.laps * LAP + 40; s += 4) {
      for (const v of r.spawned) r.put(v, s, 40);
      r.race.update(0.1, 'play');
    }
    check('mates 40 m off the circuit count no laps or finish',
      r.race.phase === 'racing' && !r.objectives.some(t => /DNF/.test(t)),
      `${r.race.phase} last=${r.objectives[r.objectives.length - 1] ?? ''}`);
    r.race.cancel();
  }
  { // Control: mates driving the line at pace still finish (DNF warns).
    const r = mk(); r.go();
    for (let s = -40; s <= CIRCUIT.laps * LAP + 40; s += 4) { // from behind the grid slots
      for (const v of r.spawned) r.put(v, s);
      r.race.update(0.1, 'play');
    }
    check('mates driving the circuit at pace still finish',
      r.objectives.some(t => /DNF/.test(t)),
      `last=${r.objectives[r.objectives.length - 1] ?? ''}`);
    r.race.cancel();
  }
  { // Player 3 m hops at 60 fps are teleports, not driving (180 m/s).
    const r = mk(); r.go();
    for (let s = 3; s <= CIRCUIT.laps * LAP + 3; s += 3) { r.put(r.player.vehicle, s); r.race.update(1 / 60, 'play'); }
    check('player 3 m hops at 60 fps do not finish the race',
      r.race.phase === 'racing' && r.earned.length === 0,
      `${r.race.phase} earned=${JSON.stringify(r.earned)}`);
    r.race.cancel();
  }
  { // Driving backwards around the loop at pace warns wrong way.
    const r = mk(); r.go();
    for (let s = 4; s <= 400; s += 4) { r.put(r.player.vehicle, s); r.race.update(0.1, 'play'); }
    for (let s = 396; s >= 200; s -= 4) {
      r.put(r.player.vehicle, s);
      r.player.vehicle.heading += Math.PI; // nose pointing back down the loop
      r.race.update(0.1, 'play');
    }
    check('driving the loop backwards warns wrong way',
      r.objectives.some(t => /wrong way/i.test(t)),
      `last=${r.objectives[r.objectives.length - 1] ?? ''}`);
    r.race.cancel();
  }
}

// Run 211 countdown creep: creeping up to the line during the countdown
// is allowed (run 191, false start is leaving the grid), but me.s was
// anchored where the player stopped to press F. Creep 8 m forward and
// the pace gate (run 206) rejects every projection after GO until the
// player laps back to within a frame's travel of the anchor — progress
// then runs a creep's length behind all race and the finish needs
// that much extra road past the line.
{
  const { x, z, heading } = circuitPointAt(-20); // back on the grid
  const { race, player, earned, objectives } = newRace({ vehicle: { x, z, heading }, api: { rewardsOff: () => false } });
  const put = s => {
    const at = circuitPointAt(s);
    player.vehicle.x = at.x; player.vehicle.z = at.z;
    player.vehicle.heading = at.heading;
  };
  check('creep probe race starts back on grid', race.startRace() === true);
  let s = -20;
  player.vehicle.v = 2.4; // creeping up to reposition (holds the count, run 238)
  for (let i = 0; i < 33; i++) { s += 0.24; put(s); race.update(0.1, 'play'); }
  player.vehicle.v = 0; // stop on the grid: the count runs from here
  for (let i = 0; i < 40 && race.phase === 'countdown'; i++) race.update(0.1, 'play');
  check('creep then stop during countdown reaches GO', race.phase === 'racing', `${race.phase} s=${s.toFixed(1)}`);
  player.vehicle.v = 20;
  for (s += 4; s <= CIRCUIT.laps * LAP + 4; s += 4) { put(s); race.update(0.1, 'play'); }
  check('creep start still counts progress and finishes',
    race.phase === 'cooling' && earned.length === 1 && !objectives.some(t => /off course/i.test(t)),
    `${race.phase} earned=${JSON.stringify(earned)} last=${objectives[objectives.length - 1] ?? ''}`);
}

// Run 213 countdown shove: mates are held on the handbrake through the
// countdown but their progress anchor m.s is never updated while they
// sit there. A false-start ram (or traffic) that shoves a mate metres
// along the road leaves m.s stale at the grid slot: after GO the pace
// gate (run 206/209) rejects every projection from the mate's real
// position, steering targets a point behind the mate, and progress
// stays frozen — the mate can never finish and the DNF clock never
// starts. Same stale-anchor class as the player's creep (run 211).
{
  const { x, z, heading } = circuitPointAt(-20); // back on the grid
  const { race, player, run, spawned, objectives } = newRace({ vehicle: { x, z, heading }, api: { rewardsOff: () => false } });
  const put = (v, s) => {
    const at = circuitPointAt(s);
    v.x = at.x; v.z = at.z; v.heading = at.heading;
  };
  check('shove probe race starts', race.startRace() === true);
  // Player false-starts and rams the grid: mates end up shoved 30 m
  // ahead of their slots while the countdown is held, then the player
  // stops back on the line and the countdown runs to GO.
  player.vehicle.v = 8;
  run(5);
  const slots = spawned.map(v => projectS(v.x, v.z, 0).s);
  spawned.forEach((v, i) => put(v, slots[i] + 30));
  player.vehicle.v = 0;
  for (let i = 0; i < 40 && race.phase === 'countdown'; i++) race.update(0.1, 'play');
  check('countdown reaches GO after grid shove', race.phase === 'racing', race.phase);
  // Run 255 supersedes the shove anchor: a mate displaced 30 m is
  // restored to his slot before GO (the anchor is the slot again), so
  // mates drive the loop at pace from their slots, not from where
  // they were shoved to — and progress still counts and finishes.
  const mateS = slots.slice();
  for (let step = 0; step < (CIRCUIT.laps * LAP + 80) / 4; step++) {
    spawned.forEach((v, i) => { mateS[i] += 4; put(v, mateS[i]); });
    race.update(0.1, 'play');
  }
  check('mates shoved on the grid are restored and still finish',
    objectives.some(t => /DNF/.test(t)),
    `${race.phase} last=${objectives[objectives.length - 1] ?? ''}`);
  race.cancel();
}

// Run 215 real-vehicle mate lap: every earlier mate probe was fake or
// kinematic, so nobody had ever watched a mate drive the loop through
// real Garage physics. Steer +1 (right) DECREASES heading in this
// codebase (forward = sin/cos heading), but driveMate steered +dh —
// mates steered away from the racing line from the first corner, drove
// off across Electronic City, never lapped, and the DNF clock could
// never start. Player parked on the line; mates must finish 3 laps
// through real handling and DNF the player inside a sane time.
{
  const spatial = {
    groundAt: () => 0, slopeAt: () => null, gripAt: () => 1,
    cw: { add: () => ({}), remove() {} }, collide: () => 0,
  };
  const garage = new Garage(new THREE.Scene(), { vehicles: [] }, spatial);
  const { race, objectives } = newRace({ garage, api: { rewardsOff: () => false } });
  check('real-lap probe race starts', race.startRace() === true);
  let t = 0;
  while (t < 800 && race.phase !== 'cooling' && race.phase !== 'idle') {
    race.update(1 / 30, 'play'); t += 1 / 30;
  }
  check('mates drive the loop on real physics and finish',
    objectives.some(o => /DNF/.test(o)) && race.phase === 'cooling',
    `t=${t.toFixed(0)}s phase=${race.phase}`);
  check('mate race time sane (3 laps + DNF grace)',
    t > 200 && t < 800, `t=${t.toFixed(0)}s`);
  race.cancel();
}

// Run 217 mates vs real traffic: EC had no ambient traffic lanes at all,
// so run 189's mate-traffic code never met a car and Hosur Road was
// empty. With lanes baked, mates must still finish 3 laps through real
// Traffic + Garage collision (player pulls off after GO so the DNF
// clock is what ends it), not gridlock nose-to-nose with a stopped
// scooter whose driver is braking for the mate (traffic cap suppresses
// wedged recovery, so that deadlock never cleared).
{
  const world = JSON.parse(readFileSync(new URL('../public/data/ec/world.json', import.meta.url)));
  const spatial = {
    groundAt: () => 0, slopeAt: () => null, gripAt: () => 1,
    cw: { add: () => ({}), remove() {} }, collide: () => 0,
  };
  const scene = new THREE.Scene();
  const garage = new Garage(scene, { vehicles: [] }, spatial);
  const traffic = world.traffic ? new Traffic(scene, world, () => 0) : null;
  garage.traffic = traffic;
  if (traffic) traffic.liveVehicles = garage.live;
  check('EC traffic cars on the road', (traffic?.cars.length ?? 0) >= 200, `${traffic?.cars.length ?? 0} cars`);
  const { race, player, objectives } = newRace({ garage, api: { rewardsOff: () => false } });
  check('traffic race starts', race.startRace() === true);
  const [sx, sz] = CIRCUIT.points[0];
  let t = 0;
  while (t < 1000 && race.phase !== 'cooling' && race.phase !== 'idle') {
    const lead = garage.live[0] ?? { x: sx, z: sz };
    traffic?.update(1 / 20, { x: lead.x, z: lead.z },
      [{ x: player.vehicle.x, z: player.vehicle.z, y: 0 }]);
    race.update(1 / 20, 'play');
    t += 1 / 20;
    if (t > 10) { player.vehicle.x = sx + 18; player.vehicle.z = sz + 18; } // pulled off the carriageway
  }
  check('mates finish 3 laps through real traffic', race.phase === 'cooling'
    && objectives.some(o => /DNF/.test(o)), `t=${t.toFixed(0)}s phase=${race.phase}`);
  // Run 219: finishing is not racing — mates queued behind 12 m/s
  // traffic took 778 s. Overtaking mates must hold something like
  // race pace through the same traffic (alone: ~552 s incl. DNF).
  // Run 221 recalibrated 640 -> 680: the old pace was partly
  // queue teleports (orbit watchdog counting queue time, jam
  // deadlock resets) escaping platoons; without them mates measure
  // ~649 s at ~50% slow time, still far from the 778 s queue.
  check('mates hold race pace through traffic, not queue', t < 680, `t=${t.toFixed(0)}s`);
  race.cancel();
}

// Run 221 stuck-cascade: the recovery mechanisms fed each other.
// (1) The orbit watchdog counted queueing time (paceWant capped under
// its own gate) toward its 14 s, so a mate crawling in a queue was
// teleported the frame the cap lifted. (2) A genuine same-direction
// jam tripped the face-off deadlock reset every 10 s. (3) The reset
// spot search ignored parked cars, stopped at 36 m, and landed inside
// a vehicle when every candidate was blocked. (4) A wedged mate
// reversed straight into a follower queued behind it.
{
  const aheadOf = (v, d, extra = {}) => ({
    x: v.x + Math.sin(v.heading) * d, z: v.z + Math.cos(v.heading) * d,
    y: 0, heading: v.heading, v: 0, ...extra,
  });
  // (1) Crawling queue, then the cap lifts: no teleport.
  {
    const { race, run, garage, spawned } = newRace();
    race.startRace(); run(40);
    const a = spawned[0];
    a.v = 1.0;
    garage.traffic.cars = [aheadOf(a, 6)];
    const x0 = a.x, z0 = a.z;
    run(150);
    garage.traffic.cars = [];
    run(3);
    check('queueing time does not trip the orbit watchdog',
      Math.hypot(a.x - x0, a.z - z0) < 1,
      `moved ${Math.hypot(a.x - x0, a.z - z0).toFixed(1)} m`);
    race.cancel();
  }
  // (2) Same-direction jam queues; a face-off still resets.
  {
    const { race, run, garage, spawned } = newRace();
    race.startRace(); run(40);
    const a = spawned[0];
    a.v = 0;
    garage.traffic.cars = [aheadOf(a, 6)];
    const x0 = a.x, z0 = a.z;
    run(250);
    check('same-direction jam does not deadlock-reset',
      Math.hypot(a.x - x0, a.z - z0) < 1,
      `moved ${Math.hypot(a.x - x0, a.z - z0).toFixed(1)} m`);
    race.cancel();
  }
  {
    const { race, run, garage, spawned } = newRace();
    race.startRace(); run(40);
    const a = spawned[0];
    a.v = 0;
    garage.traffic.cars = [aheadOf(a, 6, { heading: a.heading + Math.PI })];
    const x0 = a.x, z0 = a.z;
    run(150);
    check('face-off deadlock still resets the mate',
      Math.hypot(a.x - x0, a.z - z0) > 3,
      `moved ${Math.hypot(a.x - x0, a.z - z0).toFixed(1)} m`);
    race.cancel();
  }
  check('mateTraffic names a face-off blocker',
    mateTraffic({ x: 0, z: 0, y: 0, heading: 0, v: 0 },
      [{ x: 0, z: 6, y: 0, heading: Math.PI, v: 0 }]).faceOff === true
    && mateTraffic({ x: 0, z: 0, y: 0, heading: 0, v: 0 },
      [{ x: 0, z: 6, y: 0, heading: 0, v: 0 }]).faceOff === false);
  // (3) Reset clearance sees parked cars and searches past 36 m;
  // with every candidate blocked it takes the least-bad spot.
  {
    const { race, run, garage, spawned } = newRace();
    race.startRace(); run(40);
    const a = spawned[0];
    const s0 = projectS(a.x, a.z, 0).s;
    garage.parked = [6, 12, 18, 24, 30, 36].map(back => {
      const at = circuitPointAt(s0 - back);
      return {
        x: at.x + Math.cos(at.heading) * -2.6,
        z: at.z - Math.sin(at.heading) * -2.6, y: 0, taken: false,
      };
    });
    a.down = true; a.v = 0;
    run(40);
    const nearest = Math.min(...garage.parked.map(p => Math.hypot(p.x - a.x, p.z - a.z)));
    check('reset spot clears parked cars', nearest >= 4.5, `nearest ${nearest.toFixed(1)} m`);
    race.cancel();
  }
  {
    const { race, run, garage, spawned } = newRace();
    race.startRace(); run(40);
    const a = spawned[0];
    const s0 = projectS(a.x, a.z, 0).s;
    garage.traffic.cars = Array.from({ length: 12 }, (_, i) => {
      const at = circuitPointAt(s0 - 6 - i * 6);
      const off = 4.4 - i * 0.36; // clearance shrinks toward the far spots
      return {
        x: at.x + Math.cos(at.heading) * (-2.6 + off),
        z: at.z - Math.sin(at.heading) * (-2.6 + off),
        y: 0, heading: at.heading, v: 0,
      };
    });
    a.down = true; a.v = 0;
    run(40);
    const nearest = Math.min(...garage.traffic.cars.map(p => Math.hypot(p.x - a.x, p.z - a.z)));
    check('all-blocked reset takes the least-bad spot', nearest > 4,
      `nearest ${nearest.toFixed(1)} m`);
    race.cancel();
  }
  // (4) A follower behind turns the reverse into a reset.
  {
    const { race, run, garage, spawned, inputs } = newRace();
    race.startRace(); run(40);
    const a = spawned[0];
    a.v = 0;
    garage.traffic.cars = [aheadOf(a, -4)];
    inputs.length = 0;
    run(40);
    const rev = inputs.filter(i => i.v === a && i.inp.brk >= 0.8 && !i.inp.thr).length;
    check('wedged mate does not reverse into a follower', rev === 0, `${rev} reverse inputs`);
    race.cancel();
  }
}

// Run 223: cheat-spawn cap eviction must never despawn a mate. Mates
// are garage.spawn vehicles (ids s1..s3, the oldest spawned), so the
// keep-newest-dozen cap in spawn() evicted Arjun first once the player
// spawned enough cars mid-race — the race kept driving his disposed
// ghost, which could still finish and start the DNF clock.
{
  const spatial = {
    groundAt: () => 0, slopeAt: () => null, gripAt: () => 1,
    cw: { add: () => ({}), remove() {} }, collide: () => 0,
  };
  const garage = new Garage(new THREE.Scene(), { vehicles: [] }, spatial);
  const { race } = newRace({ garage });
  check('spawn-cap race starts', race.startRace() === true);
  const mates = garage.live.filter(v => v.aiDriven);
  check('three mates spawned', mates.length === 3, `${mates.length}`);
  let firstCheat = null;
  for (let i = 0; i < 12; i++) {
    const v = garage.spawn('hatch', 1000 + i * 20, 1000, 0);
    if (i === 0) firstCheat = v;
  }
  check('mates survive cheat-spawn cap eviction',
    mates.every(v => garage.live.includes(v) && v.aiDriven),
    `live=${garage.live.length} matesIn=${mates.filter(v => garage.live.includes(v)).length}`);
  check('spawn cap still evicts old cheat cars',
    firstCheat && !garage.live.includes(firstCheat)
      && garage.live.filter(v => typeof v.id === 'string' && v.id[0] === 's').length <= 12,
    `spawned=${garage.live.filter(v => typeof v.id === 'string' && v.id[0] === 's').length}`);
  race.cancel();
}

// Run 230: the grid invitation owned the objective text but never the
// marker — missions' 1 s next-mission refresher kept the diamond on the
// mission giver while the player sat on the start line reading the race
// invitation, and the off-grid "stop on the start line" hint pointed at
// the giver too. The invitation now marks the line and missions yield.
{
  const [sx, sz] = CIRCUIT.points[0];
  const markers = [];
  const onGrid = newRace({ api: { setMarker: (x, z, l) => markers.push([x, z, l]) } });
  onGrid.run(2);
  check('grid invitation marks the start line',
    markers.some(([x, z]) => x === sx && z === sz), JSON.stringify(markers));
  check('race reports inviting on the grid', onGrid.race.inviting === true);
  markers.length = 0;
  const offGrid = newRace({ vehicle: { x: sx + 30, z: sz },
    api: { setMarker: (x, z, l) => markers.push([x, z, l]) } });
  offGrid.run(2);
  check('off-grid hint marks the start line',
    markers.some(([x, z]) => x === sx && z === sz), JSON.stringify(markers));
  check('race reports inviting near the line', offGrid.race.inviting === true);
  const far = newRace({ vehicle: { x: sx + 400, z: sz } });
  far.run(2);
  check('race not inviting far from the line', far.race.inviting === false);
  // Missions yield the objective/marker while the invitation is up,
  // and take them back once it ends.
  const writes = [];
  const mapi = { campus: 'ec', rewardsOff: () => false, earn() {}, gainXp() {},
    race: { inviting: true },
    setMarker: (x, z, l) => writes.push(['marker', x, z, l]),
    setObjective: t => writes.push(['objective', t]) };
  const mis = createMissions({ api: mapi, state: { missionsDone: [], best: {}, talks: 0 },
    save() {}, say() {}, dialogue() {}, banner() {},
    player: { pos: { x: 0, z: 0, y: 0 }, vel: { x: 0, z: 0 } },
    sound: { blip() {}, sting() {} },
    place: n => ({ x: 10, z: 10, name: n }), world: { places: [] } });
  writes.length = 0; // construction refresh is not the refresher under test
  mis.update(0.1, 'play');
  check('missions yield HUD while race invites', writes.length === 0, JSON.stringify(writes));
  mapi.race.inviting = false;
  mis.update(1.1, 'play');
  check('missions reclaim HUD after invitation', writes.length > 0, JSON.stringify(writes));
}

// Run 238 rolling start: mates are held stopped on the handbrake
// through the countdown, but the player's countdown ticked at any
// speed under the 2.5 m/s false-start gate and anywhere up to s=+5 —
// creep at 2.4 m/s and GO arrives rolling, past the line, against a
// stopped grid 14 m back. The countdown must only tick while the
// player is stopped on the grid (creeping to reposition still works,
// it just holds the count), and the grid's s<=+3 bound applies
// through the countdown too.
{
  const put = (player, s) => {
    const at = circuitPointAt(s);
    player.vehicle.x = at.x; player.vehicle.z = at.z; player.vehicle.heading = at.heading;
  };
  const roll = newRace({ api: { rewardsOff: () => false } });
  put(roll.player, -8);
  check('rolling-start probe race starts', roll.race.startRace() === true);
  roll.player.vehicle.v = 2.4; // under the old 2.5 false-start gate
  let s = -8;
  for (let i = 0; i < 40; i++) { s += 0.24; put(roll.player, s); roll.race.update(0.1, 'play'); }
  check('countdown holds while creeping (no rolling start)',
    roll.race.phase === 'countdown', `${roll.race.phase} s=${s.toFixed(1)} v=2.4`);
  roll.player.vehicle.v = 0; // stop on the line: the count runs
  roll.run(40);
  check('countdown completes once stopped on the line', roll.race.phase === 'racing', roll.race.phase);
  const past = newRace({ api: { rewardsOff: () => false } });
  put(past.player, 0);
  check('past-line probe race starts', past.race.startRace() === true);
  put(past.player, 4.5); past.player.vehicle.v = 0; // stopped past the grid bound
  past.run(40);
  check('countdown holds stopped past the line (s>+3)',
    past.race.phase === 'countdown', past.race.phase);
  put(past.player, 2); // back on the grid
  past.run(40);
  check('countdown completes back on the grid', past.race.phase === 'racing', past.race.phase);
}

// Run 240 pace gate vs the real roster: advanceS capped progress at
// 50 m/s + 0.35 m/frame, calibrated when the sedan (175 km/h) was the
// fastest thing in the game. The roster now parks a Panigale (299),
// S 1000 RR (303), stock car (320) and Formula car (350) in the world,
// so a player racing one at full chat down the Hosur straight moved
// ~1.4 m/frame at 60 fps against a 1.18 m gate — every projection
// rejected, progress frozen at the anchor, HUD "off course", and once
// the gap passed the 160 m projection window it never resumed. The
// gate must clear the fastest model's real top speed at any frame
// rate, while hops well past that speed still read as teleports.
{
  const topMs = Math.max(...Object.values(MODELS).map(m => m.top)) / 3.6;
  for (const fps of [30, 60, 120]) {
    const r = newRace({ api: { rewardsOff: () => false } });
    const put = s => {
      const at = circuitPointAt(s);
      r.player.vehicle.x = at.x; r.player.vehicle.z = at.z;
      r.player.vehicle.heading = at.heading; r.player.vehicle.v = topMs;
    };
    r.race.startRace(); r.run(40);
    for (let s = topMs / fps; s <= CIRCUIT.laps * LAP + topMs / fps; s += topMs / fps) {
      put(s); r.race.update(1 / fps, 'play');
    }
    check(`fastest model at full speed counts progress at ${fps} fps`,
      r.race.phase === 'cooling' && r.earned.length === 1
        && !r.objectives.some(t => /off course/i.test(t)),
      `${r.race.phase} earned=${JSON.stringify(r.earned)} top=${topMs.toFixed(1)} m/s`);
  }
  { // Hops at 1.6x the fastest top speed are still teleports.
    const r = newRace({ api: { rewardsOff: () => false } });
    const put = s => {
      const at = circuitPointAt(s);
      r.player.vehicle.x = at.x; r.player.vehicle.z = at.z;
      r.player.vehicle.heading = at.heading; r.player.vehicle.v = topMs;
    };
    r.race.startRace(); r.run(40);
    const hop = topMs * 1.6 / 60;
    for (let s = hop; s <= CIRCUIT.laps * LAP + hop; s += hop) { put(s); r.race.update(1 / 60, 'play'); }
    check('hops past the fastest top speed do not finish the race',
      r.race.phase === 'racing' && r.earned.length === 0,
      `${r.race.phase} earned=${JSON.stringify(r.earned)}`);
    r.race.cancel();
  }
}

// Run 247: the DNF deadline was enforced before the player's progress
// was projected that update, so crossing the finish line in the very
// update the 90 s grace expired read as a DNF — no best total, DNF
// banner — even though the car was over the line. The deadline must
// lose to a crossing in the same update; a player who has not crossed
// still DNFs (run 193 check above).
{
  const r = newRace({ api: { rewardsOff: () => false } });
  const put = (veh, s) => { const at = circuitPointAt(s); veh.x = at.x; veh.z = at.z; veh.heading = at.heading; veh.v = 20; };
  r.race.startRace(); r.run(40); // countdown
  // Mates drive home first; the DNF clock starts (HUD names it).
  for (let s = -40; s <= CIRCUIT.laps * LAP + 40; s += 4) {
    for (const v of r.spawned) put(v, s);
    r.race.update(0.1, 'play');
  }
  check('DNF clock running once mates are home', r.race.phase === 'racing'
    && r.objectives.some(t => /DNF/.test(t)), r.race.phase);
  // Player drives to 2 m short of the line inside the grace
  // (10 m steps at 0.1 s is 100 m/s, inside the pace gate).
  for (let s = 10; s <= CIRCUIT.laps * LAP - 10; s += 10) { put(r.player.vehicle, s); r.race.update(0.1, 'play'); }
  put(r.player.vehicle, CIRCUIT.laps * LAP - 2); r.race.update(0.1, 'play');
  // Wait out the rest of the grace, then cross in an update that also
  // carries raceT past the deadline.
  for (let i = 0; i < 34; i++) r.race.update(0.5, 'play');
  put(r.player.vehicle, CIRCUIT.laps * LAP + 2);
  r.race.update(2.5, 'play');
  check('crossing in the deadline update finishes, not DNFs',
    r.race.phase === 'cooling' && !r.banners.some(b => /DNF/.test(b))
      && r.state.race.races === 1 && r.state.race.bestTotal > 0
      && r.earned.length === 1 && r.earned[0] === 300,
    JSON.stringify({ phase: r.race.phase, race: r.state.race, earned: r.earned, banners: r.banners }));
}

// Run 249: idle-DNF reward farming. finish(dnf) paid the last-place
// reward and XP to any DNF, including a player who never left the
// grid — start the race, sit in the vehicle while the mates lap,
// collect 300 + XP when the 90 s grace expires, repeat. A DNF only
// pays once the player has actually raced to the final lap; a
// genuine final-lap DNF still gets the last-place reward.
{
  const mk = () => {
    const r = newRace({ api: { rewardsOff: () => false } });
    const put = (veh, s) => { const at = circuitPointAt(s); veh.x = at.x; veh.z = at.z; veh.heading = at.heading; veh.v = 20; };
    r.race.startRace(); r.run(40); // countdown
    return { r, put };
  };
  const matesHome = ({ r, put }, fromS = -40) => {
    for (let s = fromS; s <= CIRCUIT.laps * LAP + 40; s += 4) {
      for (const v of r.spawned) put(v, s);
      r.race.update(0.1, 'play');
    }
    for (let i = 0; i < 240 && r.race.phase === 'racing'; i++) r.race.update(0.5, 'play');
  };
  { // Idle on the grid: DNF, recorded, but no pay.
    const m = mk();
    matesHome(m);
    check('idle grid DNF pays nothing',
      m.r.race.phase === 'cooling' && m.r.earned.length === 0 && m.r.state.race.races === 1
        && m.r.banners.some(b => /DNF/.test(b) && /no reward/i.test(b)),
      JSON.stringify({ phase: m.r.race.phase, earned: m.r.earned, banners: m.r.banners }));
  }
  { // Raced to the final lap, then DNF: last-place reward still pays.
    // Mates drive at half pace alongside — leaving the stand-in mates
    // stationary for two simulated minutes wedges and reset-ratchets
    // them backwards, which is a staging artefact, not the race.
    const m = mk();
    let mateS = -40;
    for (let s = 4; s <= (CIRCUIT.laps - 1) * LAP + 100; s += 4) {
      m.put(m.r.player.vehicle, s);
      mateS += 2;
      for (const v of m.r.spawned) m.put(v, mateS);
      m.r.race.update(0.1, 'play');
    }
    matesHome(m, mateS);
    check('final-lap DNF still pays last-place reward',
      m.r.race.phase === 'cooling' && m.r.earned.length === 1 && m.r.earned[0] === 300
        && m.r.state.race.races === 1 && m.r.state.race.bestTotal === 0,
      JSON.stringify({ phase: m.r.race.phase, earned: m.r.earned, race: m.r.state.race }));
  }
}

// Run 251: off-course marker pointed at the next checkpoint, up to a
// whole segment (~330 m) ahead of the held progress anchor. A player
// who cut across and rejoined ahead, or drifted off the line, was told
// "return to the marker" — but arriving there still read off course,
// because the pace gate only resumes progress near the anchor. The
// marker must sit on the anchor (the rejoin point) while off course.
{
  const markers = [];
  const r = newRace({ api: { rewardsOff: () => false, setMarker: (x, z, label) => markers.push({ x, z, label }) } });
  const put = s => { const at = circuitPointAt(s); r.player.vehicle.x = at.x; r.player.vehicle.z = at.z; r.player.vehicle.heading = at.heading; r.player.vehicle.v = 20; };
  r.race.startRace(); r.run(40); // countdown
  for (let s = 4; s <= 200; s += 4) { put(s); r.race.update(0.1, 'play'); }
  const anchor = circuitPointAt(200);
  markers.length = 0;
  put(600); // shortcut rejoin far ahead of held progress
  for (let i = 0; i < 5; i++) r.race.update(0.1, 'play');
  const m = markers[markers.length - 1];
  check('off-course marker sits on the rejoin anchor, not the next checkpoint',
    !!m && Math.hypot(m.x - anchor.x, m.z - anchor.z) < 5 && /rejoin/i.test(m.label ?? ''),
    JSON.stringify(m));
  check('off-course HUD names the rejoin point',
    /rejoin/i.test(r.objectives[r.objectives.length - 1] ?? ''),
    r.objectives[r.objectives.length - 1] ?? '');
  // Control: back at the anchor, progress resumes and the marker
  // returns to the next checkpoint ahead.
  markers.length = 0;
  for (let s = 204; s <= 320; s += 4) { put(s); r.race.update(0.1, 'play'); }
  const m2 = markers[markers.length - 1];
  const ahead = circuitPointAt(320);
  check('on-course marker is the next checkpoint ahead again',
    !!m2 && Math.hypot(m2.x - ahead.x, m2.z - ahead.z) > 20 && !/rejoin/i.test(m2.label ?? ''),
    JSON.stringify(m2));
  r.race.cancel();
}


// Run 253 partial field: the invitation and DESIGN promise three mates,
// but startRace only refused an empty grid. When garage.spawn could not
// place Arjun and Meera (no clear spot in its spiral — a real Garage
// return), the race still started against Kiran alone: a win paid the
// full P1 1500 against the slowest mate, and finishing behind him paid
// P2's 900 for last place instead of 300. A short grid must refuse and
// send the spawned mate back, not strand an AI-driven vehicle on the
// carriageway that nobody drives and the player cannot mount.
{
  const r = newRace({ garage: {
    spawn: (m, x, z, heading) => {
      if (m !== 'hatch') return null; // duke/mt15 find no clear spot
      const v = { x, z, heading, v: 0, fuel: 0, sync() {} };
      r.spawned.push(v); return v;
    },
  } });
  check('partial field refuses to start', r.race.startRace() === false && r.race.phase === 'idle',
    `phase=${r.race.phase} spawned=${r.spawned.length}`);
  check('partial field despawns the spawned mate, strands nothing',
    r.spawned.length === 1 && r.despawned.length === 1 && r.despawned[0] === r.spawned[0],
    `spawned=${r.spawned.length} despawned=${r.despawned.length}`);
  // Control: a full grid still starts.
  const full = newRace();
  check('full field still starts', full.race.startRace() === true && full.spawned.length === 3,
    `spawned=${full.spawned.length}`);
  full.race.cancel();
}


// Run 255 countdown grid integrity: moving during the countdown only
// resets the count, and mate progress anchors to wherever a held mate
// was shoved (run 213) — so the player could ram Arjun 30 m back down
// the road (or spin him / knock his bike over), stop back on the line,
// and take GO against a grid he had rearranged. A mate displaced from
// his slot during the countdown must be restored to it before GO, and
// the count must hold while his slot is blocked (e.g. the player
// sitting on it) instead of starting without him in place.
{
  const r = newRace();
  r.race.startRace();
  const mate = r.spawned[0], slot = { x: mate.x, z: mate.z, heading: mate.heading };
  const back = circuitPointAt(-44); // rammed 30 m back off his slot
  mate.x = back.x; mate.z = back.z; mate.heading = slot.heading + 2.2; mate.down = true;
  r.run(40); // player stopped on the line the whole time
  check('countdown restores a rammed mate to his grid slot',
    Math.hypot(mate.x - slot.x, mate.z - slot.z) < 0.5 && !mate.down,
    `mate at ${Math.hypot(mate.x - slot.x, mate.z - slot.z).toFixed(1)} m from slot, down=${!!mate.down}`);
  check('restored mate faces down the circuit again',
    Math.abs(Math.atan2(Math.sin(mate.heading - slot.heading), Math.cos(mate.heading - slot.heading))) < 0.1,
    `heading off by ${(mate.heading - slot.heading).toFixed(2)} rad`);
  check('race still starts once the grid is restored', r.race.phase === 'racing', r.race.phase);
  r.race.cancel();
  // Slot blocked: the player stops on the displaced mate's slot, so he
  // cannot be restored — the count holds rather than starting short.
  const r2 = newRace();
  r2.race.startRace();
  const mate2 = r2.spawned[0], slot2 = { x: mate2.x, z: mate2.z };
  const back2 = circuitPointAt(-44);
  mate2.x = back2.x; mate2.z = back2.z;
  r2.player.vehicle.x = slot2.x; r2.player.vehicle.z = slot2.z; r2.player.vehicle.v = 0;
  r2.run(50);
  check('countdown holds while a mate slot is blocked', r2.race.phase === 'countdown', r2.race.phase);
  const line = CIRCUIT.points[0];
  r2.player.vehicle.x = line[0]; r2.player.vehicle.z = line[1];
  r2.run(40);
  check('mate restored and race starts once the slot clears',
    r2.race.phase === 'racing' && Math.hypot(mate2.x - slot2.x, mate2.z - slot2.z) < 0.5,
    `phase=${r2.race.phase} mate ${Math.hypot(mate2.x - slot2.x, mate2.z - slot2.z).toFixed(1)} m from slot`);
  r2.race.cancel();
}

// Run 257 countdown hold budget: getting out abandons after 5 s, but
// driving off the grid in the vehicle (false start) or sitting on a
// displaced mate's slot held the countdown forever — mates braked on
// Hosur Road indefinitely, race still active, other activities locked
// out until the player came back. Held time is cumulative across the
// countdown (ticking time does not count, a frame back on the grid
// does not refill it); past the budget the mates head off like any
// other abandon. Returning inside the budget still races.
{
  const r = newRace();
  r.race.startRace();
  r.player.vehicle.x += 200; r.player.vehicle.v = 8; // drove off and never came back
  r.run(210); // 21 s held
  check('countdown abandoned after long false-start hold',
    r.race.phase === 'cooling' && !r.race.active, r.race.phase);
  r.race.cancel();
  const r2 = newRace();
  r2.race.startRace();
  const mate = r2.spawned[0], slot = { x: mate.x, z: mate.z };
  const back = circuitPointAt(-44);
  mate.x = back.x; mate.z = back.z;
  r2.player.vehicle.x = slot.x; r2.player.vehicle.z = slot.z; r2.player.vehicle.v = 0;
  r2.run(210); // slot blocked the whole time
  check('countdown abandoned after long slot-blocked hold',
    r2.race.phase === 'cooling' && !r2.race.active, r2.race.phase);
  r2.race.cancel();
  const r3 = newRace(), line = CIRCUIT.points[0];
  r3.race.startRace();
  r3.player.vehicle.x += 25; r3.player.vehicle.v = 8;
  r3.run(100); // 10 s held, inside the budget
  r3.player.vehicle.x = line[0]; r3.player.vehicle.z = line[1]; r3.player.vehicle.v = 0;
  r3.run(40);
  check('returning inside the hold budget still races', r3.race.phase === 'racing', r3.race.phase);
  r3.race.cancel();
}

// Run 259 full blockage: a bus parked across the carriageway (or two
// cars nose-to-tail across it) wedged every mate forever — recovery
// always reset behind the wedge point, so mates drove back into the
// same blockage, reversed, reset, and never finished; the DNF clock
// never armed and a player who parked the bus won unopposed.
// Measured pre-fix on real Garage vehicles: bus across s=400, no mate
// crossed s=460 in 240 s (clear road: ~33 s); two cars across cost
// Meera/Kiran ~145 s of shoving. A second consecutive reset without
// progress must land the mate past the blockage instead.
{
  const spatial = {
    groundAt: () => 0, slopeAt: () => null, gripAt: () => 1,
    cw: { add: () => ({}), remove() {} }, collide: () => 0,
  };
  const garage = new Garage(new THREE.Scene(), { vehicles: [] }, spatial);
  const at = circuitPointAt(400);
  for (const lane of [-2.6, 2.6]) {
    garage.park(garage.spawn('hatch',
      at.x + Math.cos(at.heading) * lane, at.z - Math.sin(at.heading) * lane,
      at.heading + Math.PI / 2));
  }
  const { race, player } = newRace({ garage, api: { rewardsOff: () => false } });
  check('blockage race starts', race.startRace() === true);
  const mates = garage.live.filter(v => v.aiDriven);
  const crossed = mates.map(() => null);
  let t = 0;
  const prev = mates.map(() => -50);
  const [sx, sz] = CIRCUIT.points[0];
  while (t < 170 && crossed.some(c => c == null)) {
    race.update(1 / 20, 'play'); t += 1 / 20;
    if (t > 10) { player.vehicle.x = sx + 18; player.vehicle.z = sz + 18; } // pulled off
    mates.forEach((v, i) => {
      const p = projectS(v.x, v.z, prev[i]);
      if (p) { prev[i] = p.s; if (crossed[i] == null && p.s > 460) crossed[i] = Math.round(t); }
    });
  }
  check('mates get past a full carriageway blockage',
    crossed.every(c => c != null && c < 150), `crossed s=460 at ${crossed}`);
  race.cancel();
}

// Run 261 countdown get-out cycling: run 257 bounded held time in the
// vehicle, but out-of-vehicle time never counted toward the budget and
// climbing back in reset the 5 s grace — so out 4.9 s / in moving for
// a frame (count resets) repeated held the countdown ~forever, mates
// braked on Hosur Road, race active, other activities locked out.
// Out time must count toward the same cumulative hold budget.
{
  const r = newRace(), veh = r.player.vehicle;
  r.race.startRace();
  for (let cycle = 0; cycle < 12 && r.race.phase === 'countdown'; cycle++) {
    r.player.vehicle = null;
    r.run(49); // 4.9 s out, inside the grace
    r.player.vehicle = veh; veh.v = 8; // back in moving: count resets
    r.run(1);
    veh.v = 0;
  }
  check('countdown get-out cycling abandons on the hold budget',
    r.race.phase === 'cooling' && !r.race.active, r.race.phase);
  r.race.cancel();
  const r2 = newRace(), veh2 = r2.player.vehicle;
  r2.race.startRace();
  r2.player.vehicle = null;
  r2.run(20); // 2 s out, a brief accidental dismount
  r2.player.vehicle = veh2; veh2.v = 0;
  r2.run(40);
  check('brief get-out inside the budget still races', r2.race.phase === 'racing', r2.race.phase);
  r2.race.cancel();
}

// Run 264 racing-phase get-out cycling: run 261 bounded countdown
// out time, but in racing the 15 s grace reset on every re-entry and
// DNF enforcement sits after the vehicle check — out 14.9 s / in for
// a frame repeated kept the race active forever, even with all mates
// home and the DNF deadline long past. Out time must accumulate.
{
  const r = newRace(), veh = r.player.vehicle;
  r.race.startRace();
  r.run(40); // GO
  for (let cycle = 0; cycle < 8 && r.race.phase === 'racing'; cycle++) {
    r.player.vehicle = null;
    r.run(149); // 14.9 s out, inside the grace
    r.player.vehicle = veh;
    r.run(1);
  }
  check('racing get-out cycling abandons on cumulative out time',
    r.race.phase !== 'racing' && !r.race.active, r.race.phase);
  r.race.cancel();
  const r2 = newRace(), veh2 = r2.player.vehicle;
  r2.race.startRace();
  r2.run(40);
  for (let cycle = 0; cycle < 2; cycle++) { // two honest 10 s dismounts
    r2.player.vehicle = null;
    r2.run(100);
    r2.player.vehicle = veh2;
    r2.run(10);
  }
  check('two brief racing dismounts still race', r2.race.phase === 'racing', r2.race.phase);
  r2.race.cancel();
}

// Run 266 panel-taint hunt: the panel freeze returned before the
// rewardsOff check, so a cheat switched on and off inside the phone
// panel (SPAWNBIKE for a fresh ride, TOURPES teleport, CALMCAMPUS)
// never tainted the race — instant effects kept, records and reward
// paid clean. Same for a cheat seen only while mode !== 'play'.
// Taint must be sampled before every freeze return.
{
  const mkPanelRace = () => {
    const flags = { rewardsOff: false };
    const made = newRace({ api: { panelOpen: false, rewardsOff: () => flags.rewardsOff } });
    const put = s => { const at = circuitPointAt(s); made.player.vehicle.x = at.x; made.player.vehicle.z = at.z; made.player.vehicle.heading = at.heading; made.player.vehicle.v = 20; };
    const driveToFinish = () => {
      for (let s = 4; s <= CIRCUIT.laps * LAP + 10; s += 4) { put(s); made.race.update(0.1, 'play'); }
    };
    return { ...made, flags, driveToFinish };
  };
  { // Cheat on/off entirely behind the phone panel.
    const r = mkPanelRace();
    r.race.startRace(); r.run(40); // GO
    r.api.panelOpen = true; r.flags.rewardsOff = true;
    r.run(10); // panel frozen, cheat active
    r.flags.rewardsOff = false; r.api.panelOpen = false;
    r.driveToFinish();
    check('cheat toggled inside panel still taints race',
      r.earned.length === 0 && r.state.race.races === 0
        && r.banners.some(b => /rewards paused/i.test(b)),
      JSON.stringify({ earned: r.earned, race: r.state.race, banners: r.banners }));
  }
  { // Cheat seen only while out of play mode (pause/spectate).
    const r = mkPanelRace();
    r.race.startRace(); r.run(40); // GO
    r.flags.rewardsOff = true;
    for (let i = 0; i < 10; i++) r.race.update(0.1, 'paused');
    r.flags.rewardsOff = false;
    r.driveToFinish();
    check('cheat seen only out of play mode still taints race',
      r.earned.length === 0 && r.state.race.races === 0,
      JSON.stringify({ earned: r.earned, race: r.state.race }));
  }
  { // Clean panel use (checking the phone, no cheat) still pays.
    const r = mkPanelRace();
    r.race.startRace(); r.run(40); // GO
    r.api.panelOpen = true; r.run(10); r.api.panelOpen = false;
    r.driveToFinish();
    check('clean panel pause still records and pays',
      r.earned.length === 1 && r.state.race.races === 1,
      JSON.stringify({ earned: r.earned, race: r.state.race }));
  }
}

// Run 268 minimap hunt: the race owned the objective and the 3D
// marker (run 230) but not the map — minimap and big map drew only
// missions.blips(), so mid-race the map showed the next-mission !
// and shop $ blips and neither the mates nor the checkpoint. The
// race must publish its own blips (mates by name, checkpoint/rejoin
// objective, start line while inviting) and the map must prefer
// them while they exist.
{
  const r = newRace();
  const idle = r.race.blips?.() ?? [];
  check('invitation blips the start line', idle.length === 1 && idle[0].kind === 'objective'
    && Math.hypot(idle[0].x - CIRCUIT.points[0][0], idle[0].z - CIRCUIT.points[0][1]) < 1,
    JSON.stringify(idle));
  r.race.startRace();
  const grid = r.race.blips?.() ?? [];
  check('countdown blips all three mates by name',
    ['Arjun', 'Meera', 'Kiran'].every(n => grid.some(b => b.kind === 'mate' && b.label === n)),
    JSON.stringify(grid));
  r.run(40); // GO
  r.spawned[0].x += 120; r.spawned[0].z -= 80; // Arjun far up the road
  r.run(3);
  const live = r.race.blips?.() ?? [];
  const arjun = live.find(b => b.kind === 'mate' && b.label === 'Arjun');
  check('mate blip tracks the live vehicle', !!arjun
    && Math.hypot(arjun.x - r.spawned[0].x, arjun.z - r.spawned[0].z) < 1,
    JSON.stringify(arjun));
  check('racing blips the checkpoint objective', live.some(b => b.kind === 'objective'),
    JSON.stringify(live));
  r.race.cancel();
  // Back on the grid the invitation blip returns; the mates must not.
  check('cancel clears mate blips', !(r.race.blips?.() ?? []).some(b => b.kind === 'mate'));
  r.player.vehicle.x += 400; // drive away: no invitation, no blips
  check('idle far from the line blips nothing', (r.race.blips?.() ?? [1]).length === 0);
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  check('map prefers race blips over mission blips', /race\?\.blips/.test(ui));
}

// Run 270: mates treated the player on foot as empty road. Ambient
// traffic brakes for player.pos, but mateTraffic only ever saw
// vehicles, so a player who came off his bike on the carriageway was
// driven at full pace; and the countdown grid restore / wedge reset
// teleported a mate onto a player standing on the landing spot,
// since their blocked checks listed vehicles only.
{
  const r = newRace();
  r.race.startRace(); r.run(40); // GO
  const arjun = r.spawned[0];
  arjun.v = 8.5; // under the corner pace here, over a pedestrian cap
  r.player.pos = { x: arjun.x + Math.sin(arjun.heading) * 12, z: arjun.z + Math.cos(arjun.heading) * 12, y: 0 };
  r.player.vehicle = null;
  r.inputs.length = 0; r.run(1);
  const inp = r.inputs.find(i => i.v === arjun)?.inp;
  check('mate brakes for the player on foot ahead', !!inp && inp.thr === 0 && inp.brk > 0,
    JSON.stringify(inp));
  r.player.pos = { x: arjun.x + 500, z: arjun.z + 500, y: 0 };
  r.inputs.length = 0; r.run(1);
  const clear = r.inputs.find(i => i.v === arjun)?.inp;
  check('mate still drives with the player clear', !!clear && clear.thr === 1, JSON.stringify(clear));
}
{
  const r = newRace();
  r.race.startRace();
  const arjun = r.spawned[0], slot = { x: arjun.x, z: arjun.z };
  arjun.x += 10; // displaced from his slot during the countdown
  const pv = r.player.vehicle;
  r.player.pos = { x: slot.x, z: slot.z, y: 0 };
  r.player.vehicle = null;
  r.run(3);
  check('countdown restore waits while the player stands on the slot',
    Math.hypot(arjun.x - slot.x, arjun.z - slot.z) > 5, `${arjun.x.toFixed(1)},${arjun.z.toFixed(1)}`);
  r.player.pos = { x: slot.x + 60, z: slot.z + 60, y: 0 };
  r.player.vehicle = pv;
  r.run(40);
  check('mate restored and race starts once the player steps clear',
    Math.hypot(arjun.x - slot.x, arjun.z - slot.z) < 1 && r.race.phase === 'racing', r.race.phase);
}
{
  const r = newRace();
  r.race.startRace(); r.run(40); // GO
  const arjun = r.spawned[0];
  arjun.down = true; arjun.v = 0; // fallen bike resets onto the line
  const cand = circuitPointAt(-20); // first reset candidate, Arjun's lane
  const cx = cand.x + Math.cos(cand.heading) * RACERS[0].lane;
  const cz = cand.z - Math.sin(cand.heading) * RACERS[0].lane;
  r.player.pos = { x: cx, z: cz, y: 0 };
  r.player.vehicle = null;
  r.run(35);
  check('mate reset does not land on the player on foot',
    Math.hypot(arjun.x - cx, arjun.z - cz) > 3, `${arjun.x.toFixed(1)},${arjun.z.toFixed(1)} vs ${cx.toFixed(1)},${cz.toFixed(1)}`);
}
{
  const r = newRace();
  r.race.startRace(); r.run(40); // GO
  const arjun = r.spawned[0], slot = { x: arjun.x, z: arjun.z };
  arjun.v = 0; // wedged: recovery reverses out after 2.5 s
  r.player.pos = { x: arjun.x - Math.sin(arjun.heading) * 4, z: arjun.z - Math.cos(arjun.heading) * 4, y: 0 };
  r.player.vehicle = null;
  r.run(30);
  check('mate resets instead of reversing into the player on foot',
    Math.hypot(arjun.x - slot.x, arjun.z - slot.z) > 3, `${arjun.x.toFixed(1)},${arjun.z.toFixed(1)}`);
}

// Run 272: run 270 taught mates about the player on foot, but the
// crowd was still empty road — ambient/student traffic brakes for
// students ahead (world/traffic.js threats), while mateTraffic, the
// grid spawn/restore, the wedge reset and the reverse tail check
// listed vehicles and the player only. A student crossing at the HP
// break was driven at full pace, and a mate could spawn, restore or
// reset onto one, or reverse into one.
{
  const student = { x: 0, z: 0, y: 0, mode: 'walk' };
  const r = newRace({ crowd: { list: [student] } });
  r.race.startRace(); r.run(40); // GO
  const arjun = r.spawned[0];
  arjun.v = 8.5;
  student.x = arjun.x + Math.sin(arjun.heading) * 12;
  student.z = arjun.z + Math.cos(arjun.heading) * 12;
  r.inputs.length = 0; r.run(1);
  const inp = r.inputs.find(i => i.v === arjun)?.inp;
  check('mate brakes for a student on foot ahead', !!inp && inp.thr === 0 && inp.brk > 0,
    JSON.stringify(inp));
  student.x = arjun.x + 500; student.z = arjun.z + 500;
  r.inputs.length = 0; r.run(1);
  const clear = r.inputs.find(i => i.v === arjun)?.inp;
  check('mate still drives with the student clear', !!clear && clear.thr === 1, JSON.stringify(clear));
}
{
  // Spawn clearance: a student standing on Arjun's grid slot shifts
  // the slot back along the circuit, like a vehicle there does.
  const at = circuitPointAt(-14);
  const sx = at.x + Math.cos(at.heading) * RACERS[0].lane;
  const sz = at.z - Math.sin(at.heading) * RACERS[0].lane;
  const r = newRace({ crowd: { list: [{ x: sx, z: sz, y: 0, mode: 'stand' }] } });
  r.race.startRace();
  check('mate does not spawn on a student on his slot',
    r.spawned.length === 3 && Math.hypot(r.spawned[0].x - sx, r.spawned[0].z - sz) > 4.5,
    r.spawned[0] && `${r.spawned[0].x.toFixed(1)},${r.spawned[0].z.toFixed(1)} vs ${sx.toFixed(1)},${sz.toFixed(1)}`);
}
{
  const student = { x: 0, z: 0, y: 0, mode: 'stand' };
  const r = newRace({ crowd: { list: [student] } });
  r.race.startRace();
  const arjun = r.spawned[0], slot = { x: arjun.x, z: arjun.z };
  arjun.x += 10; // displaced during the countdown
  student.x = slot.x; student.z = slot.z;
  r.run(3);
  check('countdown restore waits while a student stands on the slot',
    Math.hypot(arjun.x - slot.x, arjun.z - slot.z) > 5, `${arjun.x.toFixed(1)},${arjun.z.toFixed(1)}`);
  student.x = slot.x + 60; student.z = slot.z + 60;
  r.run(40);
  check('mate restored and race starts once the student steps clear',
    Math.hypot(arjun.x - slot.x, arjun.z - slot.z) < 1 && r.race.phase === 'racing', r.race.phase);
}
{
  const student = { x: 0, z: 0, y: 0, mode: 'walk' };
  const r = newRace({ crowd: { list: [student] } });
  r.race.startRace(); r.run(40); // GO
  const arjun = r.spawned[0];
  arjun.down = true; arjun.v = 0; // fallen bike resets onto the line
  const cand = circuitPointAt(-20); // first reset candidate, Arjun's lane
  const cx = cand.x + Math.cos(cand.heading) * RACERS[0].lane;
  const cz = cand.z - Math.sin(cand.heading) * RACERS[0].lane;
  student.x = cx; student.z = cz;
  r.run(35);
  check('mate reset does not land on a student on foot',
    Math.hypot(arjun.x - cx, arjun.z - cz) > 3, `${arjun.x.toFixed(1)},${arjun.z.toFixed(1)} vs ${cx.toFixed(1)},${cz.toFixed(1)}`);
}
{
  const student = { x: 0, z: 0, y: 0, mode: 'walk' };
  const r = newRace({ crowd: { list: [student] } });
  r.race.startRace(); r.run(40); // GO
  const arjun = r.spawned[0], slot = { x: arjun.x, z: arjun.z };
  arjun.v = 0; // wedged: recovery reverses out after 2.5 s
  student.x = arjun.x - Math.sin(arjun.heading) * 4;
  student.z = arjun.z - Math.cos(arjun.heading) * 4;
  r.run(30);
  check('mate resets instead of reversing into a student on foot',
    Math.hypot(arjun.x - slot.x, arjun.z - slot.z) > 3, `${arjun.x.toFixed(1)},${arjun.z.toFixed(1)}`);
}

// Run 274: mateTraffic measured every obstacle centre-to-centre, so a
// 10.4 m bus (7% of trunk traffic) capped a mate exactly like a scooter
// at the same centre distance — its rear bumper is 5.2 m behind that
// centre, so the cap bit ~3 m of road too late, a stopped bus read as
// "wanting pace" past the recovery gate, and Kiran's hatch was offered
// a passing lane 2.0 m from a bus centre his 1.73 m width overlaps.
// Obstacles carry their model three ways (traffic m=key, student key,
// live m=model object; auto has no MODELS entry) — all must resolve.
{
  const bike = { x: 0, z: 0, y: 0, heading: 0, v: 25, m: MODELS.duke };
  const hatch = { ...bike, m: MODELS.hatch };
  const at = (m, z, v = 12, x = 0) => ({ x, z, y: 0, heading: 0, m, v });
  const busCap = mateTraffic(bike, [at('bus', 18)]).cap;
  const sedanCap = mateTraffic(bike, [at('sedan', 18)]).cap;
  check('mate caps earlier behind a bus than a sedan at the same centre gap',
    busCap < sedanCap - 2, `bus=${busCap.toFixed(1)} sedan=${sedanCap.toFixed(1)}`);
  const autoCap = mateTraffic(bike, [at('auto', 18)]).cap;
  check('auto-rickshaw footprint resolves (shorter than a sedan)',
    autoCap > sedanCap, `auto=${autoCap.toFixed(1)} sedan=${sedanCap.toFixed(1)}`);
  const liveBus = mateTraffic(bike, [{ x: 0, z: 18, y: 0, heading: 0, m: MODELS.bus, vx: 0, vz: 12 }]).cap;
  check('live bus ahead caps like traffic bus', Math.abs(liveBus - busCap) < 0.6,
    `live=${liveBus.toFixed(1)} traffic=${busCap.toFixed(1)}`);
  const stoppedBus = mateTraffic(bike, [at('bus', 14, 0)]).cap;
  check('stopped bus queue drops want under recovery gate', stoppedBus < 6,
    `cap=${stoppedBus.toFixed(1)}`);
  // Passing lane beside a bus: sedan blocks Arjun's lane, bus rides the
  // 0 lane. Lane 2 is 2.0 m from the bus centre — clear for a bike
  // (half-widths sum 1.65 m), overlapping for the hatch (2.12 m).
  const field = [at('sedan', 18), at('bus', 10, 12, 2.6)];
  const bikePass = mateTraffic(bike, field, -2.6, -2.6);
  check('bike may pass a bus in the 2 m lane', Math.abs(-2.6 + bikePass.shift - 2) < 0.1,
    `target=${(-2.6 + bikePass.shift).toFixed(1)}`);
  const hatchPass = mateTraffic(hatch, field, -2.6, -2.6);
  check('hatch is not offered a lane overlapping the bus',
    -2.6 + hatchPass.shift >= 3.4, `target=${(-2.6 + hatchPass.shift).toFixed(1)}`);
  // Lane-clear horizon measures to the rear bumper: a bus centred 27 m
  // ahead in the 0 lane has its tail at 21.8 m, inside the 24 m tier.
  const horizon = mateTraffic(bike, [at('sedan', 14), at('bus', 27, 12, 2.6)], -2.6, -2.6);
  check('bus tail inside the horizon blocks its lane',
    Math.abs(-2.6 + horizon.shift - 2) < 0.1, `target=${(-2.6 + horizon.shift).toFixed(1)}`);
}


// Run 276: run 274 made mateTraffic footprint-aware, but every place a
// mate is PLACED still measured centres: grid spawn and countdown
// restore used a 4.5 m circle, wedge reset fixed 1.9/5.2 m axes, and
// the reverse tail check a centre box (fwd -8..-1). A 10.4 m bus
// centred 5.5 m ahead of a slot has its tail 0.3 m from the slot
// centre — inside the mate — yet all three placements accepted it,
// and a bus centred 9 m behind a wedged mate (tail 3.8 m behind his
// centre, inside reverse reach) was reversed into.
{
  const slotAt = s => {
    const at = circuitPointAt(s);
    return { at, x: at.x + Math.cos(at.heading) * RACERS[0].lane, z: at.z - Math.sin(at.heading) * RACERS[0].lane };
  };
  const busAhead = (slot, d) => ({ x: slot.x + Math.sin(slot.at.heading) * d, z: slot.z + Math.cos(slot.at.heading) * d, y: 0, heading: slot.at.heading, m: 'bus', v: 0 });
  // Grid spawn: bus tail overlapping Arjun's slot shifts him back.
  {
    const slot = slotAt(-14);
    const r = newRace({ garage: { traffic: { cars: [busAhead(slot, 5.5)] } } });
    r.race.startRace();
    const p = r.spawned[0] && projectS(r.spawned[0].x, r.spawned[0].z, -14);
    check('mate does not spawn inside a bus tail on his slot',
      r.spawned.length === 3 && !!p && p.s <= -20,
      r.spawned[0] && `${r.spawned[0].x.toFixed(1)},${r.spawned[0].z.toFixed(1)} vs ${slot.x.toFixed(1)},${slot.z.toFixed(1)}`);
  }
  // Control: a sedan centred the same 5.5 m ahead leaves a real gap,
  // and a bus 3 m to the side is beside the slot, not on it — neither
  // may push the mate off his slot.
  {
    const slot = slotAt(-14);
    const sedan = { ...busAhead(slot, 5.5), m: 'sedan' };
    const r = newRace({ garage: { traffic: { cars: [sedan] } } });
    r.race.startRace();
    check('mate spawns on his slot behind a sedan with a real gap',
      r.spawned.length === 3 && Math.hypot(r.spawned[0].x - slot.x, r.spawned[0].z - slot.z) < 1,
      r.spawned[0] && `${r.spawned[0].x.toFixed(1)},${r.spawned[0].z.toFixed(1)}`);
    const sideBus = { x: slot.x + Math.cos(slot.at.heading) * 3, z: slot.z - Math.sin(slot.at.heading) * 3, y: 0, heading: slot.at.heading, m: 'bus', v: 0 };
    const r2 = newRace({ garage: { traffic: { cars: [sideBus] } } });
    r2.race.startRace();
    check('mate spawns on his slot beside a bus in the next lane',
      r2.spawned.length === 3 && Math.hypot(r2.spawned[0].x - slot.x, r2.spawned[0].z - slot.z) < 1,
      r2.spawned[0] && `${r2.spawned[0].x.toFixed(1)},${r2.spawned[0].z.toFixed(1)}`);
  }
  // Countdown restore waits while a bus tail overlaps the slot.
  {
    const r = newRace();
    r.race.startRace();
    const arjun = r.spawned[0], slot = { x: arjun.x, z: arjun.z, at: circuitPointAt(-14) };
    arjun.x += 10; // displaced during the countdown
    const bus = busAhead(slot, 5.5);
    r.garage.traffic.cars.push(bus);
    r.run(3);
    check('countdown restore waits while a bus tail overlaps the slot',
      Math.hypot(arjun.x - slot.x, arjun.z - slot.z) > 5, `${arjun.x.toFixed(1)},${arjun.z.toFixed(1)}`);
    bus.x += 60; bus.z += 60;
    r.run(40);
    check('mate restored once the bus clears the slot',
      Math.hypot(arjun.x - slot.x, arjun.z - slot.z) < 1 && r.race.phase === 'racing', r.race.phase);
  }
  // Wedge reset does not land inside a bus tail at the first candidate.
  {
    const r = newRace();
    r.race.startRace(); r.run(40); // GO
    const arjun = r.spawned[0];
    arjun.down = true; arjun.v = 0;
    const cand = slotAt(-20);
    r.garage.traffic.cars.push(busAhead(cand, 5.5));
    r.run(35);
    check('mate reset does not land inside a bus tail',
      Math.hypot(arjun.x - cand.x, arjun.z - cand.z) > 3, `${arjun.x.toFixed(1)},${arjun.z.toFixed(1)} vs ${cand.x.toFixed(1)},${cand.z.toFixed(1)}`);
  }
  // Reverse-out: a bus centred 9 m behind is inside reverse reach.
  {
    const r = newRace();
    r.race.startRace(); r.run(40); // GO
    const arjun = r.spawned[0], slot = { x: arjun.x, z: arjun.z };
    arjun.v = 0; // wedged
    r.garage.traffic.cars.push({ x: arjun.x - Math.sin(arjun.heading) * 9, z: arjun.z - Math.cos(arjun.heading) * 9, y: 0, heading: arjun.heading, m: 'bus', v: 0 });
    r.run(30);
    check('mate resets instead of reversing into a bus tail behind',
      Math.hypot(arjun.x - slot.x, arjun.z - slot.z) > 3, `${arjun.x.toFixed(1)},${arjun.z.toFixed(1)}`);
  }
  // Control: a bus centred 13 m behind leaves reverse room — the mate
  // reverses out in place instead of resetting.
  {
    const r = newRace();
    r.race.startRace(); r.run(40); // GO
    const arjun = r.spawned[0], slot = { x: arjun.x, z: arjun.z };
    arjun.v = 0;
    r.garage.traffic.cars.push({ x: arjun.x - Math.sin(arjun.heading) * 13, z: arjun.z - Math.cos(arjun.heading) * 13, y: 0, heading: arjun.heading, m: 'bus', v: 0 });
    r.inputs.length = 0;
    r.run(30);
    const rev = r.inputs.some(i => i.v === arjun && i.inp.brk === 0.85);
    check('mate still reverses out with a bus clear behind',
      rev && Math.hypot(arjun.x - slot.x, arjun.z - slot.z) < 1, `rev=${rev}`);
  }
}

// Run 278: a parked record's `m` is its instance Matrix4, not a model
// (vehicles.js: { key, x, z, y, h, m: m4.clone() }) — but footOf read
// any object `m` as a live vehicle's model object, so every parked car
// in the obstacle list gave hl/hw = NaN and spotScore returned NaN.
// Grid spawn and countdown restore read NaN < 1 as "clear", and the
// wedge-reset search never accepted or ranked any candidate, so with
// the real parked list present (always) run 276's footprint clearance
// never engaged at all. Probes above used traffic-shaped buses and an
// empty parked list, so they could not see it.
{
  const slotAt = s => {
    const at = circuitPointAt(s);
    return { at, x: at.x + Math.cos(at.heading) * RACERS[0].lane, z: at.z - Math.sin(at.heading) * RACERS[0].lane };
  };
  // Real parked-record shape, far from the circuit.
  const farParked = { key: 'sedan', x: 4000, z: 4000, y: 0, h: 0, m: new THREE.Matrix4(), taken: false };
  const parkedBus = (slot, d) => ({
    key: 'bus', x: slot.x + Math.sin(slot.at.heading) * d, z: slot.z + Math.cos(slot.at.heading) * d,
    y: 0, h: slot.at.heading, m: new THREE.Matrix4(), taken: false,
  });
  // Grid spawn: a parked bus tail on the slot shifts Arjun back, and a
  // far parked car must not blind the check to a traffic bus either.
  {
    const slot = slotAt(-14);
    const r = newRace({ garage: { parked: [farParked, parkedBus(slot, 5.5)] } });
    r.race.startRace();
    const p = r.spawned[0] && projectS(r.spawned[0].x, r.spawned[0].z, -14);
    check('mate does not spawn inside a parked bus tail on his slot',
      r.spawned.length === 3 && !!p && p.s <= -20,
      r.spawned[0] && `${r.spawned[0].x.toFixed(1)},${r.spawned[0].z.toFixed(1)} vs ${slot.x.toFixed(1)},${slot.z.toFixed(1)}`);
    const bus = { x: slot.x + Math.sin(slot.at.heading) * 5.5, z: slot.z + Math.cos(slot.at.heading) * 5.5, y: 0, heading: slot.at.heading, m: 'bus', v: 0 };
    const r2 = newRace({ garage: { parked: [farParked], traffic: { cars: [bus] } } });
    r2.race.startRace();
    const p2 = r2.spawned[0] && projectS(r2.spawned[0].x, r2.spawned[0].z, -14);
    check('a far parked car does not blind grid clearance to a bus on the slot',
      r2.spawned.length === 3 && !!p2 && p2.s <= -20,
      r2.spawned[0] && `${r2.spawned[0].x.toFixed(1)},${r2.spawned[0].z.toFixed(1)}`);
  }
  // Control: only the far parked car — Arjun spawns on his slot.
  {
    const slot = slotAt(-14);
    const r = newRace({ garage: { parked: [farParked] } });
    r.race.startRace();
    check('mate spawns on his slot with only a far parked car around',
      r.spawned.length === 3 && Math.hypot(r.spawned[0].x - slot.x, r.spawned[0].z - slot.z) < 1,
      r.spawned[0] && `${r.spawned[0].x.toFixed(1)},${r.spawned[0].z.toFixed(1)}`);
  }
  // Countdown restore waits while a parked bus tail overlaps the slot.
  {
    const r = newRace({ garage: { parked: [farParked] } });
    r.race.startRace();
    const arjun = r.spawned[0], slot = { x: arjun.x, z: arjun.z, at: circuitPointAt(-14) };
    arjun.x += 10; // displaced during the countdown
    const bus = parkedBus(slot, 5.5);
    r.garage.parked.push(bus);
    r.run(3);
    check('countdown restore waits while a parked bus tail overlaps the slot',
      Math.hypot(arjun.x - slot.x, arjun.z - slot.z) > 5, `${arjun.x.toFixed(1)},${arjun.z.toFixed(1)}`);
    bus.x += 60; bus.z += 60;
    r.run(40);
    check('mate restored once the parked bus clears the slot',
      Math.hypot(arjun.x - slot.x, arjun.z - slot.z) < 1 && r.race.phase === 'racing', r.race.phase);
  }
  // Wedge reset does not land inside a parked bus tail.
  {
    const r = newRace({ garage: { parked: [farParked] } });
    r.race.startRace(); r.run(40); // GO
    const arjun = r.spawned[0];
    arjun.down = true; arjun.v = 0;
    const cand = slotAt(-20);
    r.garage.parked.push(parkedBus(cand, 5.5));
    r.run(35);
    check('mate reset does not land inside a parked bus tail',
      Math.hypot(arjun.x - cand.x, arjun.z - cand.z) > 3, `${arjun.x.toFixed(1)},${arjun.z.toFixed(1)} vs ${cand.x.toFixed(1)},${cand.z.toFixed(1)}`);
  }
}

// Run 283: street life was empty road to a mate. Runs 270/272 taught
// mates about the player and the crowd, but the commuters streaming
// at Beratena/EC metro and the campus gate — and Lakshmi the cow,
// whom ambient traffic brakes for via street.obstacles() — were in
// no mate list: mateTraffic, grid spawn/restore, wedge reset and the
// reverse tail check all listed vehicles, player and crowd only, so
// a mate drove at full pace through a commuter on the Beratena
// turnaround mouth and could spawn, restore, reset or reverse onto
// one. (The cow crosses a campus service road today, but she is the
// same obstacle source traffic already honours.)
{
  const commuter = { x: 0, z: 0, y: 0 };
  const cow = { x: 0, z: 0, y: 0 };
  const street = { commuters: [commuter], obstacles: () => [cow] };
  const r = newRace({ api: { street } });
  r.race.startRace(); r.run(40); // GO
  const arjun = r.spawned[0];
  arjun.v = 8.5;
  commuter.x = arjun.x + Math.sin(arjun.heading) * 12;
  commuter.z = arjun.z + Math.cos(arjun.heading) * 12;
  cow.x = arjun.x + 500; cow.z = arjun.z + 500;
  r.inputs.length = 0; r.run(1);
  const inp = r.inputs.find(i => i.v === arjun)?.inp;
  check('mate brakes for a commuter on foot ahead', !!inp && inp.thr === 0 && inp.brk > 0,
    JSON.stringify(inp));
  commuter.x = arjun.x + 500; commuter.z = arjun.z + 500;
  cow.x = arjun.x + Math.sin(arjun.heading) * 12;
  cow.z = arjun.z + Math.cos(arjun.heading) * 12;
  r.inputs.length = 0; r.run(1);
  const cowInp = r.inputs.find(i => i.v === arjun)?.inp;
  check('mate brakes for the cow crossing ahead', !!cowInp && cowInp.thr === 0 && cowInp.brk > 0,
    JSON.stringify(cowInp));
  cow.x = arjun.x + 500; cow.z = arjun.z + 500;
  r.inputs.length = 0; r.run(1);
  const clear = r.inputs.find(i => i.v === arjun)?.inp;
  check('mate still drives with street life clear', !!clear && clear.thr === 1, JSON.stringify(clear));
}
{
  const at = circuitPointAt(-14);
  const sx = at.x + Math.cos(at.heading) * RACERS[0].lane;
  const sz = at.z - Math.sin(at.heading) * RACERS[0].lane;
  const street = { commuters: [{ x: sx, z: sz, y: 0 }], obstacles: () => [] };
  const r = newRace({ api: { street } });
  r.race.startRace();
  check('mate does not spawn on a commuter on his slot',
    r.spawned.length === 3 && Math.hypot(r.spawned[0].x - sx, r.spawned[0].z - sz) > 4.5,
    r.spawned[0] && `${r.spawned[0].x.toFixed(1)},${r.spawned[0].z.toFixed(1)} vs ${sx.toFixed(1)},${sz.toFixed(1)}`);
}
{
  const commuter = { x: 0, z: 0, y: 0 };
  const street = { commuters: [commuter], obstacles: () => [] };
  const r = newRace({ api: { street } });
  r.race.startRace(); r.run(40); // GO
  const arjun = r.spawned[0], slot = { x: arjun.x, z: arjun.z };
  arjun.v = 0; // wedged: recovery reverses out after 2.5 s
  commuter.x = arjun.x - Math.sin(arjun.heading) * 4;
  commuter.z = arjun.z - Math.cos(arjun.heading) * 4;
  r.run(30);
  check('mate resets instead of reversing into a commuter on foot',
    Math.hypot(arjun.x - slot.x, arjun.z - slot.z) > 3, `${arjun.x.toFixed(1)},${arjun.z.toFixed(1)}`);
}

// Run 291: the Elevated Expressway decks (lift 14 m) and metro viaduct
// (lift 15 m) run 4.2 m from the racing line horizontally, inside the
// 14 m progress band, and the Beratena concourse slab (lift 8 m) sits
// 13.8 m away. Projection is horizontal-only and the fly check only
// catches cheat flight, so a grounded vehicle on a deck — fly cheat
// before the race, cheat off, land on the deck — could start on the
// grid above the line and count a whole race up there, clean records
// included (taint is only sampled during countdown/racing). Height
// above terrain is the separator: ground vehicles sit at terrain.
{
  const spatial = { heightAt: () => 0, groundAt: () => 0 };
  const deckRace = y => newRace({ vehicle: { y }, garage: { spatial } });
  check('no race start on the deck above the line', deckRace(14).race.startRace() === false);
  check('race start on the ground at the line (control)', deckRace(0).race.startRace() === true);
  { // Lifted onto the deck during the countdown: count holds.
    const r = deckRace(0);
    r.race.startRace();
    r.player.vehicle.y = 14;
    r.run(60);
    check('countdown held while player on deck', r.race.phase === 'countdown', r.race.phase);
    r.player.vehicle.y = 0;
    r.run(40);
    check('countdown completes back on the ground', r.race.phase === 'racing', r.race.phase);
  }
  const driveLaps = y => {
    const r = deckRace(0);
    r.race.startRace(); r.run(40); // GO
    r.player.vehicle.y = y;
    for (let s = 0; s <= CIRCUIT.laps * LAP + 4 && r.race.phase === 'racing'; s += 2) {
      const at = circuitPointAt(s);
      r.player.vehicle.x = at.x; r.player.vehicle.z = at.z; r.player.vehicle.v = 20;
      r.player.vehicle.heading = at.heading;
      r.race.update(0.1, 'play');
    }
    return r;
  };
  const deck = driveLaps(14);
  check('deck driving counts no laps', deck.race.phase === 'racing' && deck.earned.length === 0,
    `${deck.race.phase} earned=${deck.earned.length}`);
  const ground = driveLaps(0);
  check('ground driving finishes and pays (control)',
    ground.race.phase === 'cooling' && ground.earned.length === 1,
    `${ground.race.phase} earned=${ground.earned.length}`);
  { // A mate lifted onto the deck above his slot is restored to it.
    const r = deckRace(0);
    r.race.startRace();
    r.spawned[0].y = 14;
    r.run(1);
    check('mate on deck above slot restored to ground', (r.spawned[0].y ?? 0) < 4.5,
      `y=${r.spawned[0].y}`);
  }
  { // A mate driving the deck gains no progress (HUD still leading).
    const r = deckRace(0);
    r.race.startRace(); r.run(40); // GO
    const arjun = r.spawned[0];
    arjun.y = 14;
    for (let s = -14; s <= 200; s += 2) {
      const at = circuitPointAt(s);
      arjun.x = at.x; arjun.z = at.z; arjun.v = 20; arjun.heading = at.heading;
      r.race.update(0.1, 'play');
    }
    const obj = r.objectives[r.objectives.length - 1] ?? '';
    check('mate on deck gains no progress', /leading/.test(obj), obj);
  }
}

console.log(fails ? `${fails} FAILURES` : 'all race checks passed');
process.exit(fails ? 1 : 0);
