// Hosur Road Loop race logic probe (run 175): projection window cannot
// be stolen by the opposite carriageway, corner speeds brake for the
// real turnarounds, and a kinematic AI lap (same targetSpeed the mates
// drive with) lands in a sane band with the faster mate ahead.
import { CIRCUIT, circuitLengths, circuitPointAt } from '../src/race-circuit.js';
import { CORNER, RACERS, createRace, formatTime, mateRecovery, mateTraffic, projectS, racePosition, sanitizeRace, targetSpeed } from '../src/race.js';
import { Garage, Vehicle } from '../src/vehicles.js';
import { createSocial } from '../src/social.js';
import * as THREE from 'three';

let fails = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'ok' : 'FAIL'} ${name}${extra ? ` (${extra})` : ''}`);
  if (!ok) fails++;
};
const { total: LAP } = circuitLengths();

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
const bad = sanitizeRace({ races: -3, wins: 'x', bestLap: 1e9, bestTotal: null });
check('sanitizeRace clamps junk', bad.races === 0 && bad.wins === 0 && bad.bestLap === 3600 && bad.bestTotal === 0);

// Run 179 hardening: a mate who finished earlier stays ahead even if
// they crash after the line and the player passes their arc-length.
check('finished mate stays ahead after post-line crash',
  racePosition(7100, [{ s: 7050, finished: 290 }, { s: 6000, finished: 0 }], 300) === 2);
check('unfinished mate ahead on arc-length counts',
  racePosition(100, [{ s: 200, finished: 0 }, { s: 50, finished: 0 }], 60) === 2);

// Countdown false start: driving off during the countdown must hold it
// (pre-fix the player got a free head start while mates were braked).
{
  const start = CIRCUIT.points[0];
  const player = { vehicle: { x: start[0], z: start[1], v: 0, heading: 0 } };
  const race = createRace({
    api: { setMarker() {}, setObjective() {}, earn() {}, gainXp() {} },
    state: {}, player,
    garage: { spawn: (m, x, z, heading) => ({ x, z, heading, v: 0, fuel: 0 }), drive() {}, park() {} },
    sound: {}, banner() {}, say() {}, dialogue() {},
  });
  check('race starts at HP break', race.startRace() === true);
  player.vehicle.x += 25; player.vehicle.v = 8; // drive off during countdown
  for (let i = 0; i < 50; i++) race.update(0.1, 'play');
  check('countdown held on false start', race.phase === 'countdown', race.phase);
  player.vehicle.x = start[0]; player.vehicle.z = start[1]; player.vehicle.v = 0;
  for (let i = 0; i < 40; i++) race.update(0.1, 'play');
  check('countdown completes once stopped at line', race.phase === 'racing', race.phase);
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
  const start = CIRCUIT.points[0];
  const player = { vehicle: { x: start[0], z: start[1], v: 0, heading: 0 } };
  const spawned = [], inputs = [];
  const race = createRace({
    api: { setMarker() {}, setObjective() {}, earn() {}, gainXp() {} },
    state: {}, player,
    garage: {
      spawn: (m, x, z, heading) => { const v = { x, z, heading, v: 0, fuel: 0, sync() {} }; spawned.push(v); return v; },
      drive: (v, dt, inp) => inputs.push(inp), park() {},
    },
    sound: {}, banner() {}, say() {}, dialogue() {},
  });
  race.startRace();
  const gridX = spawned[0].x, gridZ = spawned[0].z;
  for (let i = 0; i < 40; i++) race.update(0.1, 'play'); // countdown
  inputs.length = 0;
  for (let i = 0; i < 80; i++) race.update(0.1, 'play'); // wedged mates
  check('wedged mate gets reverse inputs', inputs.some(i => i.brk >= 0.8 && !i.thr));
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
  check('mate caps pace behind slow traffic', t1.cap > 12 && t1.cap < 20, `cap=${t1.cap.toFixed(1)}`);
  check('mate shifts lane to pass', Math.abs(t1.shift) > 1, `shift=${t1.shift.toFixed(1)}`);
  const close = mateTraffic(mate, [{ ...slow, z: 7 }]);
  check('mate matches traffic speed at close gap', close.cap <= 12.5, `cap=${close.cap.toFixed(1)}`);
  const queue = mateTraffic(mate, [{ ...slow, z: 6, v: 0 }]);
  check('stopped queue drops want under recovery gate', queue.cap < 6, `cap=${queue.cap.toFixed(1)}`);
  check('flyover traffic above is ignored', mateTraffic(mate, [{ ...slow, y: 9 }]).cap === Infinity);
  check('opposite carriageway is ignored', mateTraffic(mate, [{ ...slow, x: 19, heading: Math.PI, v: 12 }]).cap === Infinity);
  check('traffic behind is ignored', mateTraffic(mate, [{ ...slow, z: -10 }]).cap === Infinity);
  check('clear road is uncapped', mateTraffic(mate, []).cap === Infinity && mateTraffic(mate, []).shift === 0);
  // Live-vehicle shape (vx/vz, e.g. the player or another mate ahead).
  const live = mateTraffic(mate, [{ x: 0.5, z: 15, y: 0, heading: 0, vx: 0, vz: 9 }]);
  check('live vehicle ahead caps pace', live.cap > 9 && live.cap < 17, `cap=${live.cap.toFixed(1)}`);
}

// Wiring: a mate closing on slow traffic through garage.traffic gets
// brake, not throttle, from driveMate.
{
  const start = CIRCUIT.points[0];
  const player = { vehicle: { x: start[0], z: start[1], v: 0, heading: 0 } };
  const spawned = [], inputs = [];
  const garage = {
    spawn: (m, x, z, heading) => { const v = { x, z, heading, v: 0, fuel: 0, sync() {} }; spawned.push(v); return v; },
    drive: (v, dt, inp) => inputs.push({ v, inp }), park() {},
    traffic: { cars: [] }, studentTraffic: { agents: [] }, live: [],
  };
  const race = createRace({
    api: { setMarker() {}, setObjective() {}, earn() {}, gainXp() {} },
    state: {}, player, garage,
    sound: {}, banner() {}, say() {}, dialogue() {},
  });
  race.startRace();
  for (let i = 0; i < 40; i++) race.update(0.1, 'play'); // countdown
  // Arjun at full pace, slow traffic 16 m dead ahead of him.
  const a = spawned[0];
  a.v = 25;
  garage.traffic.cars = [{ x: a.x + Math.sin(a.heading) * 16, z: a.z + Math.cos(a.heading) * 16, y: a.y ?? 0, heading: a.heading, v: 12 }];
  inputs.length = 0;
  race.update(0.1, 'play');
  const arjun = inputs.find(i => i.v === a)?.inp;
  check('mate brakes for slow traffic ahead', !!arjun && arjun.brk > 0 && !arjun.thr, JSON.stringify(arjun));
}

// Lap-line oscillation must not farm a tiny best lap: cross, reverse
// back, cross again — only the first crossing counts.
{
  const start = CIRCUIT.points[0];
  const player = { vehicle: { x: start[0], z: start[1], v: 0, heading: 0 } };
  const banners = [];
  const race = createRace({
    api: { setMarker() {}, setObjective() {}, earn() {}, gainXp() {} },
    state: {}, player,
    garage: {
      spawn: (m, x, z, heading) => ({ x, z, heading, v: 0, fuel: 0, sync() {} }),
      drive() {}, park() {}, traffic: { cars: [] }, studentTraffic: { agents: [] }, live: [],
    },
    sound: {}, banner: (t, s) => banners.push(s), say() {}, dialogue() {},
  });
  race.startRace();
  for (let i = 0; i < 40; i++) race.update(0.1, 'play'); // countdown -> racing
  const put = s => { const at = circuitPointAt(s); player.vehicle.x = at.x; player.vehicle.z = at.z; player.vehicle.v = 20; };
  // Walk progress up to just before the line in window-sized steps.
  for (let s = 0; s < LAP - 10; s += 100) { put(s); race.update(0.1, 'play'); }
  put(LAP - 5); race.update(0.1, 'play');
  put(LAP + 5); race.update(0.1, 'play'); // lap 2 begins
  put(LAP - 5); race.update(0.1, 'play'); // reverse back over the line
  put(LAP + 5); race.update(0.1, 'play'); // cross again seconds later
  const lapBanners = banners.filter(b => /Lap 2/.test(b));
  check('lap line counted once despite oscillation', lapBanners.length === 1, `${lapBanners.length} lap-2 banners`);
}

// Getting out during the countdown leaves the race (interplay OWNERS
// promises 'get out to leave it'); pre-fix the countdown held forever
// with mates braked on the grid in a live carriageway.
{
  const start = CIRCUIT.points[0];
  const player = { vehicle: { x: start[0], z: start[1], v: 0, heading: 0 } };
  const race = createRace({
    api: { setMarker() {}, setObjective() {}, earn() {}, gainXp() {} },
    state: {}, player,
    garage: {
      spawn: (m, x, z, heading) => ({ x, z, heading, v: 0, fuel: 0, sync() {} }),
      drive() {}, park() {}, traffic: { cars: [] }, studentTraffic: { agents: [] }, live: [],
    },
    sound: {}, banner() {}, say() {}, dialogue() {},
  });
  race.startRace();
  player.vehicle = null; // get out during countdown
  for (let i = 0; i < 80; i++) race.update(0.1, 'play');
  check('getting out during countdown leaves race', race.phase === 'idle', race.phase);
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
  const { Garage } = await import('../src/vehicles.js');
  const THREE = await import('three');
  const spatial = {
    groundAt: () => 0, slopeAt: () => null, gripAt: () => 1,
    cw: { add: () => ({}), remove() {} }, collide: () => 0,
  };
  const mkRace = () => {
    const garage = new Garage(new THREE.Scene(), { vehicles: [] }, spatial);
    const start = CIRCUIT.points[0];
    const player = { vehicle: { x: start[0], z: start[1], v: 0, heading: 0 } };
    const race = createRace({
      api: { setMarker() {}, setObjective() {}, earn() {}, gainXp() {} },
      state: {}, player, garage,
      sound: {}, banner() {}, say() {}, dialogue() {},
    });
    return { garage, player, race };
  };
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
  const mk = (x, z) => {
    const player = { vehicle: { x, z, v: 0, heading: 0 } };
    return createRace({
      api: { setMarker() {}, setObjective() {}, earn() {}, gainXp() {} },
      state: {}, player,
      garage: {
        spawn: (m, sx, sz, heading) => ({ x: sx, z: sz, heading, v: 0, fuel: 0, sync() {} }),
        drive() {}, park() {}, traffic: { cars: [] }, studentTraffic: { agents: [] }, live: [], parked: [],
      },
      sound: {}, banner() {}, say() {}, dialogue() {},
    });
  };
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
  const start = CIRCUIT.points[0];
  const player = { vehicle: { x: start[0], z: start[1], v: 0, heading: 0 } };
  const arjunAt = circuitPointAt(-14);
  const slot = {
    x: arjunAt.x + Math.cos(arjunAt.heading) * RACERS[0].lane,
    z: arjunAt.z - Math.sin(arjunAt.heading) * RACERS[0].lane,
  };
  const spawned = [];
  const race = createRace({
    api: { setMarker() {}, setObjective() {}, earn() {}, gainXp() {} },
    state: {}, player,
    garage: {
      spawn: (m, x, z, heading) => { const v = { x, z, heading, v: 0, fuel: 0, sync() {} }; spawned.push(v); return v; },
      drive() {}, park() {},
      traffic: { cars: [] }, studentTraffic: { agents: [{ ...slot, y: 0, heading: 0, v: 0 }] },
      live: [], parked: [],
    },
    sound: {}, banner() {}, say() {}, dialogue() {},
  });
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
    const start = CIRCUIT.points[0];
    const player = { vehicle: { x: start[0], z: start[1], v: 0, heading: 0 } };
    const spawned = [], inputs = [], earned = [], banners = [], objectives = [], parked = [];
    const state = {};
    const flags = { rewardsOff: false };
    const race = createRace({
      api: {
        setMarker() {}, setObjective: t => objectives.push(t),
        earn: a => earned.push(a), gainXp() {}, rewardsOff: () => flags.rewardsOff,
      },
      state, player,
      garage: {
        spawn: (m, x, z, heading) => { const v = { x, z, heading, v: 0, fuel: 0, sync() {} }; spawned.push(v); return v; },
        drive: (v, dt, inp) => inputs.push({ v, inp }), park: v => parked.push(v),
        traffic: { cars: [] }, studentTraffic: { agents: [] }, live: [], parked: [],
      },
      sound: {}, banner: (t, s, d) => banners.push(`${s} ${d ?? ''}`), say() {}, dialogue() {},
    });
    const put = (veh, s) => { const at = circuitPointAt(s); veh.x = at.x; veh.z = at.z; veh.heading = at.heading; veh.v = 20; };
    const go = () => { race.startRace(); for (let i = 0; i < 40; i++) race.update(0.1, 'play'); };
    const drivePlayerTo = toS => {
      for (let s = 100; s <= toS; s += 100) { put(player.vehicle, s); race.update(0.1, 'play'); }
      put(player.vehicle, toS); race.update(0.1, 'play');
    };
    return { race, player, spawned, inputs, earned, banners, objectives, parked, state, flags, put, go, drivePlayerTo };
  };
  { // Clean win: records, reward once, mates parked, no re-earn.
    const r = mkFinishRace(); r.go();
    r.drivePlayerTo(CIRCUIT.laps * LAP + 10);
    check('player finish ends race', r.race.phase === 'idle', r.race.phase);
    check('win recorded with P1 reward once',
      r.state.race.races === 1 && r.state.race.wins === 1 && r.earned.length === 1 && r.earned[0] === 1500,
      JSON.stringify({ race: r.state.race, earned: r.earned }));
    check('mates parked at finish', r.parked.length === 3, `${r.parked.length}`);
    for (let i = 0; i < 20; i++) r.race.update(0.1, 'play');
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
    for (let s = 100; s <= CIRCUIT.laps * LAP + 500; s += 100) { // past the line onto the straight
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
    check('dawdling player is DNFd, race ends', r.race.phase === 'idle', r.race.phase);
    check('DNF records race, no win, no best total, last-place reward',
      r.state.race.races === 1 && r.state.race.wins === 0 && r.state.race.bestTotal === 0
      && r.earned.length === 1 && r.earned[0] === 300 && r.banners.some(b => /DNF/.test(b)),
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
  const start = CIRCUIT.points[0];
  const player = { vehicle: { x: start[0], z: start[1], v: 0, heading: 0 } };
  const spawned = [], inputs = [], parked = [];
  const api = { panelOpen: false, setMarker() {}, setObjective() {}, earn() {}, gainXp() {} };
  const race = createRace({
    api, state: {}, player,
    garage: {
      spawn: (m, x, z, heading) => { const v = { x, z, heading, v: 0, fuel: 0, sync() {} }; spawned.push(v); return v; },
      drive: (v, dt, inp) => inputs.push({ v, inp }), park: v => parked.push(v),
      traffic: { cars: [] }, studentTraffic: { agents: [] }, live: [], parked: [],
    },
    sound: {}, banner() {}, say() {}, dialogue() {},
  });
  check('interplay race starts', race.startRace() === true);
  check('mate vehicles marked AI-driven', spawned.length === 3 && spawned.every(v => v.aiDriven),
    JSON.stringify(spawned.map(v => v.aiDriven ?? null)));
  api.panelOpen = true;
  for (let i = 0; i < 100; i++) race.update(0.1, 'play');
  check('panel open freezes countdown', race.phase === 'countdown', race.phase);
  api.panelOpen = false;
  for (let i = 0; i < 40; i++) race.update(0.1, 'play');
  check('countdown completes after panel closes', race.phase === 'racing', race.phase);
  inputs.length = 0;
  api.panelOpen = true;
  for (let i = 0; i < 100; i++) race.update(0.1, 'play');
  check('panel open freezes mates mid-race', inputs.length === 0, `${inputs.length} mate inputs`);
  api.panelOpen = false;
  race.cancel();
  check('cancel parks mates and clears AI mark',
    parked.length === 3 && spawned.every(v => !v.aiDriven),
    JSON.stringify({ parked: parked.length, marks: spawned.map(v => v.aiDriven ?? null) }));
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

console.log(fails ? `${fails} FAILURES` : 'all race checks passed');
process.exit(fails ? 1 : 0);
