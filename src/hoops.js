import * as THREE from 'three';
import { hint, touchMode } from './touch.js';

// Playable basketball at the EC court (Ivy's god-mode licence, run 48): the
// terracotta court and both hoops are already baked from the real place
// (data/ec/campus.json hoops/bball: centre 62.2,-159, rot -0.052, rim
// 12.05 m from centre at 3.05 m, board face 0.25 m behind it). F on the
// court starts a ten-shot round at the north hoop — free throw, elbows,
// wings, top of the arc, corners, a deep one and a half-court heave.
// Press F/Space (or tap Interact) to start the power meter, press again
// (or release a held Space / Jump button) to shoot: release power against
// the spot's ideal is the skill, and the ball is a real projectile —
// swish, rim-out, off the board and airball all come out of its flight,
// not a dice roll. Best score persists in state.best.hoops; cash/XP go
// through the usual rewards gate. RR has no baked court, so the module is
// inert there (cricket is RR's game), like cricket without a ground.

const COURT = { x: 62.2, z: -159, rot: -0.052 }; // shared with bake-campus hoops/bball
const RIM_V = -12.05, RIM_Y = 3.05, BOARD_V = -12.3; // north hoop, court frame (u across, v along)
const CHARGE_S = 1.15; // seconds of hold for a full meter
// Shooting spots in the court frame, in round order. Points come from the
// real distance: inside the arc 2, beyond it 3, the heave 5.
const SPOTS = [
  [0, -7.8, 'Free throw'], [-2.45, -7.8, 'Left elbow'], [2.45, -7.8, 'Right elbow'],
  [-4.6, -9.6, 'Left wing'], [4.6, -9.6, 'Right wing'], [0, -5.3, 'Top of the arc'],
  [-6.4, -10.8, 'Left corner'], [6.4, -10.8, 'Right corner'], [0, -3.2, 'Deep three'],
  [0, 0, 'Half-court heave'],
];

export function createHoops(deps) {
  const { api, state, save, say, dialogue, banner, player, crowd, spatial, scene, sound, getMode } = deps;
  const court = api.place('Basketball Court');
  if (!court) return { active: false, phase: 'idle', wait: 0, nearest: () => null, start: () => false, press: () => false, release: () => false, quit: () => false, update() {} };

  const c = Math.cos(COURT.rot), s = Math.sin(COURT.rot);
  // Court frame: axis (sin rot, cos rot) runs along the court (bake hoops
  // use the same vector); u is across it.
  const at = (u, v) => [COURT.x + u * c + v * s, COURT.z - u * s + v * c];
  const toUV = (x, z) => {
    const dx = x - COURT.x, dz = z - COURT.z;
    return [dx * c - dz * s, dx * s + dz * c];
  };
  const groundY = spatial.heightAt(COURT.x, COURT.z);
  const [rimX, rimZ] = at(0, RIM_V);
  const spots = SPOTS.map(([u, v, name]) => {
    const dist = Math.hypot(u, v - RIM_V);
    const [x, z] = at(u, v);
    return { u, v, name, x, z, dist, pts: dist >= 11 ? 5 : dist >= 6.6 ? 3 : 2,
      ideal: 0.30 + dist * 0.042 }; // release power that drops it through
  });

  // The ball: orange sphere with seam rings, hidden between rounds.
  const ball = new THREE.Group(); ball.name = 'hoops-ball'; ball.visible = false;
  const leather = new THREE.Mesh(new THREE.SphereGeometry(0.12, 18, 14),
    new THREE.MeshStandardMaterial({ color: '#c85a1e', roughness: 0.72 }));
  leather.castShadow = true;
  const seamMat = new THREE.MeshStandardMaterial({ color: '#2a1c12', roughness: 0.8 });
  for (const rx of [0, Math.PI / 2]) {
    const seam = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.006, 6, 28), seamMat);
    seam.rotation.x = rx;
    ball.add(seam);
  }
  ball.add(leather);
  scene.add(ball);

  let phase = 'idle'; // idle | ready | charging | flight | dead
  let t = 0, shot = 0, spotIdx = 0, points = 0, made = 0, streak = 0, bestStreak = 0, last = '';
  let power = 0, chargeHeld = false, scored = false, rimTouched = false, boardTouched = false;
  let hudT = 0;
  const vel = new THREE.Vector3();
  // The spot the student is standing at. shot counts completed shots and
  // advances the instant one ends; spotIdx only moves when the next shot
  // is set up, so the dead-ball linger pins the student where they shot
  // from instead of popping them to the next spot mid-bounce (run 49:
  // 2.45 m pop to the left elbow while the ball was still rolling).
  const spot = () => spots[Math.min(spotIdx, spots.length - 1)];

  const busy = () => api.missions?.active || api.cricket?.active || api.badminton?.active || api.tabletennis?.active || api.carrom?.active || api.zombie?.active ||
    api.lunch?.active || api.academics?.studying || api.academics?.exam ||
    api.seminar?.active || api.dating?.active || api.washroom?.active;

  function objective() {
    if (phase === 'idle') return;
    const sp = spot();
    // Meter with the spot's ideal marked: release as the fill reaches the
    // marker (the window narrows with distance, the marker does not move).
    const cells = Array.from({ length: 20 }, (_, i) => i < Math.round(power * 20) ? '█' : '░');
    cells[Math.min(19, Math.round(sp.ideal * 20))] = '▮';
    const meter = phase === 'charging' ? `<br>Power ${cells.join('')} ${Math.round(power * 100)}%` : '';
    api.setObjective(`<b>HOOPS</b> shot ${Math.min(phase === 'dead' ? shot : shot + 1, spots.length)}/${spots.length} · ${points} pts · made ${made}` +
      (streak > 1 ? ` · streak ${streak}` : '') +
      `<br>${sp.name} — ${sp.pts} pts, ${sp.dist.toFixed(1)} m` +
      (last ? `<br>${last}` : '') + meter +
      `<br><small>${touchMode() ? 'Tap Interact to start the meter, tap again to shoot · Walk off ends it'
        : `${hint('F', 'Shoot')} / Space: press to charge, press again (or release) to shoot · E walk off`}</small>`);
  }

  function nearest() {
    if (phase !== 'idle' || player.vehicle || player.flying || player.seat || busy()) return null;
    const [u, v] = toUV(player.pos.x, player.pos.z);
    if (Math.abs(u) > 8.5 || Math.abs(v) > 15) return null; // on the court plot, not the road beside it
    if (Math.abs(player.pos.y - groundY) > 2.5) return null; // not from a roof/flyover above it
    return { dist: Math.hypot(u, v) };
  }

  function start() {
    if (phase !== 'idle' || player.vehicle || player.flying || player.seat) return false;
    if (busy()) { say('Finish what you are doing first — the court can wait.'); return false; }
    api.setMarker(null);
    shot = 0; spotIdx = 0; points = 0; made = 0; streak = 0; bestStreak = 0; last = '';
    ball.visible = true;
    player.held = 'ball';
    banner('HOOPS', 'Ten shots', 'Free throw to half-court — release on the power');
    dialogue('Court regular', touchMode() ? 'Ten spots, ten shots. Tap to start the meter, tap again to let it fly.'
      : 'Ten spots, ten shots. Press to charge, release on the power — swish pays the streak.', 4.5);
    nextShot(1.2);
    return true;
  }

  function nextShot(wait = 0.9) {
    spotIdx = shot;
    phase = 'ready'; t = wait; power = 0; scored = false; rimTouched = false; boardTouched = false;
    const sp = spot();
    player.place(sp.x, sp.z, Math.atan2(rimX - sp.x, rimZ - sp.z) + Math.PI);
    objective();
  }

  /** F / Space press: start the meter, or release the shot if it is running. */
  function press() {
    if (api.panelOpen || (getMode && getMode() !== 'play')) return false;
    if (phase === 'ready' && t <= 0) {
      phase = 'charging'; power = 0; chargeHeld = true;
      objective();
      return true;
    }
    if (phase === 'charging') { shoot(); return true; }
    return false;
  }
  /** Space / Jump release: a held charge shoots on release; a quick tap
   *  leaves the meter running for the tap-tap style (touch Interact). */
  function release() {
    // The round freezes behind a panel / in pause; the release must too,
    // or letting go of Space behind the phone shot blind (press() already
    // guards). The meter stays up for a tap-tap F once the panel closes.
    if (phase === 'charging' && chargeHeld && power > 0.22 &&
        !api.panelOpen && (!getMode || getMode() === 'play')) shoot();
    chargeHeld = false;
  }

  function shoot() {
    const sp = spot();
    phase = 'flight'; t = 0; chargeHeld = false;
    player.act?.('shoot', 0.8);
    const err = power - sp.ideal;
    // Release in front of the chest, arcing to the rim: flight time grows
    // with distance, horizontal speed scales with the power error, so a
    // perfect release drops through the middle and a hot/cold one carries
    // long/short by an amount the rim (0.23 m) can judge.
    const fx = Math.sin(player.facing), fz = Math.cos(player.facing);
    const x0 = player.pos.x + fx * 0.45, z0 = player.pos.z + fz * 0.45, y0 = groundY + 2.0;
    const dx = rimX - x0, dz = rimZ - z0, dist = Math.hypot(dx, dz);
    const T = 0.85 + dist * 0.03, rf = 1 + err * 0.55;
    ball.position.set(x0, y0, z0);
    vel.set(dx / T * rf, (groundY + RIM_Y - y0 + 4.905 * T * T) / T, dz / T * rf);
    sound?.blip?.(Math.abs(err) < 0.03 ? 'stunt' : 'ui');
    objective();
  }

  function endShot() {
    const sp = spot();
    if (scored) {
      made++; streak++; bestStreak = Math.max(bestStreak, streak);
      const bonus = streak >= 3 ? 1 : 0; // on fire: +1 from the third straight make
      points += sp.pts + bonus;
      last = `${sp.pts + bonus} points${rimTouched ? ' — off the rim and in' : boardTouched ? ' — off the board' : ' — swish!'}${bonus ? ' On fire +1.' : ''}`;
      crowd?.reactNear?.(COURT.x, COURT.z, 45, 'cheer', 6);
      sound?.sting?.('mission');
    } else {
      streak = 0;
      last = rimTouched ? 'Rimmed out.' : boardTouched ? 'Off the board, no good.' : 'Airball — the steps go quiet.';
      sound?.sting?.('fail');
    }
    shot++;
    if (shot >= spots.length) return finish();
    phase = 'dead'; t = 1.4;
    objective();
  }

  function finish() {
    const best = Math.max(state.best.hoops ?? 0, points);
    state.best.hoops = best;
    if (!player.creative) {
      state.energy = Math.max(0, state.energy - 5);
      state.thirst = Math.max(0, state.thirst - 5);
    }
    save();
    banner(made >= 7 ? 'SHOOTER' : 'ROUND OVER', `${points} pts · ${made}/${spots.length} made`,
      `Best streak ${bestStreak} · best round ${best}`, 4.5);
    crowd?.reactNear?.(COURT.x, COURT.z, 50, made >= 5 ? 'cheer' : 'shrug', 8);
    sound?.sting?.(made >= 5 ? 'mission' : 'fail');
    api.earn(points * 4, 'Hoops round');
    api.gainXp(points * 2, 'hoops');
    last = 'Round over.';
    objective();
    phase = 'dead'; t = 3.0;
  }

  function quit(why) {
    if (phase === 'idle') return false;
    phase = 'idle'; chargeHeld = false;
    ball.visible = false;
    if (player.held === 'ball') player.held = null;
    api.setObjective(null);
    if (why) say(why);
    return true;
  }

  // Ball physics substeps at a fixed 240 Hz whatever the frame rate: one
  // step per frame made the same release rim out at 20 fps and swish at
  // 120 (semi-implicit gravity + rim-crossing sampled a frame apart), so
  // the meter's ideal marker lied on a struggling tablet (run 49 probe:
  // release 0.493 made 0 at 20 fps, 1 at 30/120). Substepped, the flight
  // is the analytic arc shoot() aimed, at every rate.
  function stepBall(dt) {
    const n = Math.max(1, Math.ceil(dt / (1 / 240)));
    for (let i = 0; i < n; i++) stepBallOnce(dt / n);
  }
  function stepBallOnce(dt) {
    const prevY = ball.position.y;
    const [prevU, prevV] = toUV(ball.position.x, ball.position.z);
    vel.y -= 9.81 * dt;
    ball.position.addScaledVector(vel, dt);
    ball.rotation.x += dt * 6; ball.rotation.z += dt * 2;
    const p = ball.position;
    const [u, v] = toUV(p.x, p.z);
    const rimY = groundY + RIM_Y;
    // Through the hoop: crossing rim height downwards near the centre.
    if (!scored && vel.y < 0 && prevY >= rimY && p.y < rimY) {
      const off = Math.hypot(u, v - RIM_V);
      // Rim radius 0.23 minus ball radius 0.12 leaves ~0.11 of clean drop;
      // 0.14 lets a soft rim-kiss fall. After board contact the ball is
      // dropping along the face (centre 0.13 behind the rim centre), which
      // a real ball clips on the back rim — so a bank must fall cleaner.
      if (off < (boardTouched ? 0.10 : 0.14)) {
        scored = true;
        p.x = rimX; p.z = rimZ; // net guides it down the middle
        vel.x *= 0.15; vel.z *= 0.15; vel.y = Math.min(vel.y, -1.2);
      } else if (off < 0.42 && !rimTouched) {
        // Rim-out: clank away from the centre, energy gone.
        rimTouched = true;
        const away = Math.atan2(p.x - rimX, p.z - rimZ);
        vel.x = Math.sin(away) * 1.6; vel.z = Math.cos(away) * 1.6; vel.y = 0.8;
        sound?.blip?.('talk');
      }
    }
    // Backboard: the face 0.25 m behind the rim, 1.8 m wide, 2.90–3.95 m up.
    if (!scored && vel.y !== 0 && prevV > BOARD_V + 0.12 && v <= BOARD_V + 0.12 &&
        Math.abs(u) < 0.9 && p.y - groundY > 2.85 && p.y - groundY < 4.0) {
      boardTouched = true;
      p.x += (BOARD_V + 0.12 - v) * s; p.z += (BOARD_V + 0.12 - v) * c;
      // Reflect the along-court component, well damped: a soft bank can
      // drop, a hot one clanks off the board and away (probe: +0.12 power
      // banked 6/10 in before this).
      const vv = vel.x * s + vel.z * c;
      vel.x -= 1.3 * vv * s; vel.z -= 1.3 * vv * c;
      vel.y *= 0.55;
      sound?.blip?.('talk');
    }
    const gy = spatial.heightAt(p.x, p.z) + 0.12;
    if (p.y < gy) {
      p.y = gy;
      if (vel.y < -1.4) { vel.y = -vel.y * 0.62; vel.x *= 0.82; vel.z *= 0.82; }
      else {
        vel.y = 0;
        const damp = Math.max(0, 1 - dt * 2.2);
        vel.x *= damp; vel.z *= damp;
      }
    }
  }

  function update(dt, mode) {
    if (phase === 'idle') return;
    if (mode !== 'play' || api.panelOpen) return; // phone/pause freezes the round
    if (player.vehicle || player.flying || player.seat) { quit('You left the court mid-round.'); return; }
    if (busy()) { quit('Round cut short — something came up.'); return; }
    const sp = spot();
    // Teleport/escort/spectate away from the spot ends the round instead of
    // being undone by the pin below (same rule as the crease) — including
    // during the dead-ball linger, where the pin used to drag a map
    // teleport or a security escort straight back to the court (run 49).
    if (Math.hypot(player.pos.x - sp.x, player.pos.z - sp.z) > 2.5) {
      quit('You left the court — round over.'); return;
    }
    // Pinned to the spot, facing the hoop, camera behind.
    player.pos.x = sp.x; player.pos.z = sp.z;
    player.vel.x = 0; player.vel.z = 0; if (player.vel.y > 0) player.vel.y = 0;
    player.facing = Math.atan2(rimX - sp.x, rimZ - sp.z);
    player.yaw = player.facing + Math.PI; player.pitch = 0.14; player.dist = 6.5;
    player.lastLook = player.time;
    hudT -= dt;
    if (hudT <= 0) { hudT = 0.2; objective(); }

    if (phase === 'ready') {
      t = Math.max(0, t - dt);
      // Dribble in front while you settle.
      const fx = Math.sin(player.facing), fz = Math.cos(player.facing);
      const bounce = Math.abs(Math.sin(player.time * 5.2));
      ball.position.set(sp.x + fx * 0.5, groundY + 0.12 + bounce * 0.75, sp.z + fz * 0.5);
      return;
    }
    if (phase === 'charging') {
      power = Math.min(1, power + dt / CHARGE_S);
      const fx = Math.sin(player.facing), fz = Math.cos(player.facing);
      ball.position.set(sp.x + fx * 0.45, groundY + 1.55 + power * 0.45, sp.z + fz * 0.45);
      objective(); // meter moves every frame; setObjective guards identical writes
      if (power >= 1) shoot(); // held too long: it goes up hot
      return;
    }
    if (phase === 'flight') {
      t += dt;
      stepBall(dt);
      const speed = Math.hypot(vel.x, vel.z);
      const settled = ball.position.y - groundY < 0.35 && speed < 1.2 && Math.abs(vel.y) < 0.5;
      if ((scored && ball.position.y - groundY < 1.6) || settled || t > 4) endShot();
      return;
    }
    if (phase === 'dead') {
      stepBall(dt); // let it bounce out while the score lingers
      if ((t -= dt) <= 0) {
        if (shot >= spots.length) quit();
        else { last = ''; nextShot(); }
      }
    }
  }

  // Space charges/shoots like F; it is jump everywhere else, and the pin
  // eats the jump while a round runs. F itself is routed by main.
  addEventListener('keydown', e => {
    if (phase !== 'idle' && e.code === 'Space' && !e.repeat) { e.preventDefault(); press(); }
  });
  addEventListener('keyup', e => {
    if (phase !== 'idle' && e.code === 'Space') release();
  });

  return {
    get active() { return phase !== 'idle'; },
    get phase() { return phase; },
    get wait() { return phase === 'ready' ? t : 0; }, // settle seconds before the meter can start
    get score() { return { shot, points, made, streak, last, spots: spots.length }; },
    // Probe hooks: the meter and the spot's ideal, so a check can time a
    // real press/release instead of calling shoot() internally.
    get meter() { return { power, ideal: spot().ideal, spot: spot().name, pts: spot().pts }; },
    court, spots, nearest, start, press, release, quit, update,
    ballPos: () => ball.position,
  };
}
