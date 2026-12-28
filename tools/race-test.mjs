// Hosur Road Loop race logic probe (run 175): projection window cannot
// be stolen by the opposite carriageway, corner speeds brake for the
// real turnarounds, and a kinematic AI lap (same targetSpeed the mates
// drive with) lands in a sane band with the faster mate ahead.
import { CIRCUIT, circuitLengths, circuitPointAt } from '../src/race-circuit.js';
import { CORNER, RACERS, formatTime, projectS, sanitizeRace, targetSpeed } from '../src/race.js';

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
check('target speed brakes before turnaround', targetSpeed(1180, 27) < 20, `${targetSpeed(1180, 27).toFixed(1)} m/s at s=1180`);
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

console.log(fails ? `${fails} FAILURES` : 'all race checks passed');
process.exit(fails ? 1 : 0);
