import { touchMode } from './touch.js';

// Washrooms + short breaks (Ivy's god-mode licence, run 45): every corridor
// floor bakes one washroom (cubicles, basins, WASHROOM sign over the door,
// spot k:'wc'). Comfort is the fourth need: it drains slowly, faster after
// food and drink, and low comfort drags sprint like the other needs.
// F inside a washroom takes a five-second short break — freshen up, wash
// your face — restoring comfort and a little energy. Walking off, opening
// a panel, sitting or mounting cancels it with nothing restored. XP only
// when comfort was actually low, so it cannot be farmed at the basin.
// A break never overlaps a mission, innings, outbreak, lunch, study
// session, exam, guest talk or date — checked both ways (run 46): starting
// one of those mid-break (a typed zombie cheat needs no panel) cancels it.
//
// "Inside" is the baked room rect, not a radius around the centre (run 46):
// the 3.4 m radius leaked through the corridor wall in shallow rooms —
// freshening up in the corridor, and the washroom prompt stealing F from
// students standing there — while missing the basins in deep rooms.

const BREAK_S = 5;
const RADIUS = 3.4; // fallback for spots baked before the rect existed
const STAY_M = 2.2; // "stay put": wandering further than this cuts the break

export function createWashroom(deps) {
  const { api, state, save, say, player, world, sound } = deps;
  // Precompute each room's rotation once: nearest() runs twice a frame
  // (prompt + touch label) over every washroom on campus (run 47).
  const spots = (world.spots ?? []).filter(s => s.k === 'wc')
    .map(s => ({ ...s, _c: Math.cos(s.a ?? 0), _sn: Math.sin(s.a ?? 0),
      _r: s.hw == null ? RADIUS : Math.hypot(s.hw, s.hd) }));
  let brk = null; // {spot, t, from, x, z}
  let ownObjective = null; // last objective html we set, so we never wipe another system's

  const busy = () => api.missions?.active || api.cricket?.active || api.hoops?.active || api.badminton?.active || api.tabletennis?.active || api.carrom?.active || api.zombie?.active ||
    api.lunch?.active || api.academics?.studying || api.academics?.exam ||
    api.seminar?.active || api.dating?.active;

  /** Player inside this washroom's room rect (tol widens it past the walls). */
  function inside(s, tol = 0.1) {
    if (Math.abs(player.pos.y - s.y) > 1.6) return false; // same floor only — no freshening through a slab
    const dx = player.pos.x - s.x, dz = player.pos.z - s.z;
    if (s.hw == null) return Math.hypot(dx, dz) < RADIUS + tol;
    const reach = (s._r ?? Math.hypot(s.hw, s.hd)) + tol;
    if (dx * dx + dz * dz > reach * reach) return false; // bounding circle first
    const c = s._c ?? Math.cos(s.a), sn = s._sn ?? Math.sin(s.a);
    const lu = dx * c + dz * sn, lv = -dx * sn + dz * c;
    return Math.abs(lu) <= s.hw + tol && Math.abs(lv) <= s.hd + tol;
  }

  function nearest() {
    if (player.vehicle || player.seat) return null;
    let best = null;
    for (const s of spots) {
      if (!inside(s)) continue;
      const d = Math.hypot(player.pos.x - s.x, player.pos.z - s.z);
      if (!best || d < best.d) best = { ...s, d };
    }
    return best;
  }
  /** Nearest washroom on any floor, for the low-comfort hint. */
  function nearestAny() {
    let best = null;
    for (const s of spots) {
      const dist = Math.hypot(player.pos.x - s.x, player.pos.z - s.z);
      const d = dist + Math.abs(player.pos.y - s.y) * 2;
      if (!best || d < best.d) best = { ...s, d, dist };
    }
    return best;
  }

  function clearObjective() {
    // Only clear the HUD line if it is still ours: another system may have
    // taken the objective over mid-break (zombie wave, mission refresh).
    if (ownObjective != null && api.objective === ownObjective) api.setObjective(null);
    ownObjective = null;
  }

  function cancel(why) {
    if (!brk) return false;
    brk = null;
    player.stopAct?.();
    clearObjective();
    if (why) say(why);
    return true;
  }

  function use() {
    if (brk) return cancel('Break cut short — back to it.');
    const spot = nearest();
    if (!spot) return false;
    if (busy()) { say('Finish what you are doing first — the washroom can wait.'); return true; }
    if (state.comfort > 92) { say('Already fresh. The mirror approves.'); return true; }
    brk = { spot, t: 0, from: state.comfort, x: player.pos.x, z: player.pos.z };
    player.act?.('phone', BREAK_S); // head down at the basin, face-wash pantomime
    sound?.blip?.('cash');
    objective();
    return true;
  }

  function objective() {
    if (!brk) return;
    const left = Math.max(0, BREAK_S - brk.t);
    ownObjective = `<b>SHORT BREAK</b> freshening up… ${left.toFixed(0)} s<br><small>Stay put — walking off cancels it. ${touchMode() ? 'Tap Interact' : 'F'} to cut it short.</small>`;
    api.setObjective(ownObjective);
  }

  function complete() {
    const from = brk.from;
    brk = null;
    player.stopAct?.();
    clearObjective();
    state.comfort = 100;
    state.energy = Math.min(100, state.energy + 6);
    state.breaks = (state.breaks | 0) + 1;
    if (from < 70 && !api.rewardsOff?.()) api.gainXp(2, 'short break');
    save(true);
    api.refreshHud(true);
    say('Freshened up. Comfort restored — back to campus life.');
    sound?.sting?.('level');
  }

  function update(dt, mode) {
    if (!brk) return;
    if (mode !== 'play' || player.vehicle || player.seat || api.panelOpen) { cancel(); return; }
    if (busy()) { cancel('Break cut short — something came up.'); return; }
    const wandered = Math.hypot(player.pos.x - brk.x, player.pos.z - brk.z);
    const speed = Math.hypot(player.vel?.x ?? 0, player.vel?.z ?? 0);
    if (!inside(brk.spot, 0.5) || wandered > STAY_M || speed > 3.2) { // no sprinting laps at the basin
      cancel('Break cut short — comfort unchanged.');
      return;
    }
    brk.t += dt;
    objective();
    if (brk.t >= BREAK_S) complete();
  }

  return {
    spots, nearest, nearestAny, use, cancel, update,
    get active() { return !!brk; },
    get state() { return brk ? { t: brk.t, from: brk.from } : null; },
  };
}
