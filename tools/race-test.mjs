// Hosur Road Loop race logic probe (run 175): projection window cannot
// be stolen by the opposite carriageway, corner speeds brake for the
// real turnarounds, and a kinematic AI lap (same targetSpeed the mates
// drive with) lands in a sane band with the faster mate ahead.
import { CIRCUIT, circuitLengths, circuitPointAt } from '../src/race-circuit.js';
import { CORNER, RACERS, createRace, formatTime, mateRecovery, projectS, racePosition, sanitizeRace, targetSpeed } from '../src/race.js';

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

console.log(fails ? `${fails} FAILURES` : 'all race checks passed');
process.exit(fails ? 1 : 0);
