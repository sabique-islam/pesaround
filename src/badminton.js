import * as THREE from 'three';
import { hint, touchMode } from './touch.js';

// Playable badminton at the open-air theatre court (Ivy's god-mode licence,
// run 50): the court, lines and net are already props at frame
// (5.26, 0.21, -0.61) in src/world/props.js — a real 13.4 x 6.1 m doubles
// court with the net across the middle. F on the court recruits the nearest
// free student as your opponent and starts a singles match, first to 11,
// win by two, cap 15. You move freely in your half (the camera sits behind
// your baseline looking over the net); the shuttle's landing ring shows
// where it is coming down. F/Space (or tap Interact) swings when it is in
// reach — A/D aim the corners, W clears deep, S drops it over the tape,
// Shift smashes a high one. Shot quality comes from your distance to the
// shuttle, so a stretched return sprays wide or into the net; the opponent
// chases the landing spot and returns what they can reach, worse against
// corners, drops and smashes. Winner serves. Wins/matches/best rally
// persist in state.badminton; cash/XP go through the rewards gate. EC only:
// RR has no theatre court (cricket is RR's game).

const COURT = { x: 5.26, z: 0.21, rot: -0.61 }; // shared with props.js theatre court
const HALF_L = 6.7, SINGLES_W = 2.59, NET_H = 1.55;
const WIN_AT = 11, CAP = 15;

export function createBadminton(deps) {
  const { api, state, save, say, dialogue, banner, player, crowd, spatial, scene, sound, getMode } = deps;
  const venue = api.place('Open-Air Theatre');
  if (!venue) return { active: false, phase: 'idle', nearest: () => null, start: () => false, swing: () => false, quit: () => false, update() {} };

  const c = Math.cos(COURT.rot), s = Math.sin(COURT.rot);
  // Court frame: u across (singles sidelines at ±2.59), v along (net at 0,
  // player defends v>0, opponent v<0) — same at() as the props frame.
  const at = (u, v) => [COURT.x + u * c + v * s, COURT.z - u * s + v * c];
  const toUV = (x, z) => {
    const dx = x - COURT.x, dz = z - COURT.z;
    return [dx * c - dz * s, dx * s + dz * c];
  };
  const groundY = spatial.heightAt(COURT.x, COURT.z);
  const netFacing = Math.atan2(-s, -c); // heading of -v, toward the net

  // The shuttle: cork + feather skirt, plus a landing ring so the incoming
  // shot is readable at a glance (GTA marker language, not a dice roll).
  const shuttle = new THREE.Group(); shuttle.name = 'badminton-shuttle'; shuttle.visible = false;
  const cork = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8),
    new THREE.MeshStandardMaterial({ color: '#e8e2d2', roughness: 0.6 }));
  const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.085, 12, 1, true),
    new THREE.MeshStandardMaterial({ color: '#f4f2ea', roughness: 0.8, side: THREE.DoubleSide }));
  skirt.position.y = -0.055; skirt.rotation.x = Math.PI;
  shuttle.add(cork, skirt);
  scene.add(shuttle);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.26, 0.34, 28),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.visible = false;
  scene.add(ring);

  let phase = 'idle'; // idle | serve | rally | dead | done
  let t = 0, hudT = 0, swingCd = 0, rally = 0, bestRallyMatch = 0;
  let scoreP = 0, scoreO = 0, server = 'player', last = '';
  let opp = null, oppPrev = null, oppReact = 0;
  let shot = null; // {fromU,fromV,fromH,toU,toV,T,k,peak,by,kind,quality,netFault}
  let prevPX = 0, prevPZ = 0;

  const busy = () => api.missions?.active || api.cricket?.active || api.hoops?.active || api.tabletennis?.active || api.carrom?.active ||
    api.zombie?.active || api.lunch?.active || api.academics?.studying || api.academics?.exam ||
    api.seminar?.active || api.dating?.active || api.washroom?.active;

  function objective() {
    if (phase === 'idle') return;
    const serveNote = phase === 'serve'
      ? (server === 'player' ? `<br>Your serve — ${touchMode() ? 'tap Interact' : hint('F', 'Serve')}, stick/A·D picks the corner`
        : `<br>${opp?.name?.split(' ')[0] ?? 'Opponent'} to serve — get ready`)
      : '';
    api.setObjective(`<b>BADMINTON</b> you ${scoreP} — ${scoreO} ${opp?.name?.split(' ')[0] ?? ''} · first to ${WIN_AT}` +
      (rally > 2 ? ` · rally ${rally}` : '') +
      (last ? `<br>${last}` : '') + serveNote +
      `<br><small>${touchMode() ? 'Stick moves · tap Interact to hit · stick side aims, up clears, down drops'
        : 'WASD move · F/Space hit · A/D aim · W clear · S drop · Shift smash · E walk off'}</small>`);
  }

  function nearest() {
    if (phase !== 'idle' || player.vehicle || player.flying || player.seat || busy()) return null;
    const [u, v] = toUV(player.pos.x, player.pos.z);
    if (Math.abs(u) > 5.5 || Math.abs(v) > 9.5) return null; // on the theatre court plot
    if (Math.abs(player.pos.y - groundY) > 2.5) return null; // not from the steps/roof above
    return { dist: Math.hypot(u, v) };
  }

  function pickOpponent() {
    let best = null, bd = 48 * 48;
    for (const p of crowd?.list ?? []) {
      if (p === crowd.follower || p.down || p.vendor || p.queue || p.engaged || p.poseKind ||
        p.following || p.lunch || p.date || p.zombie || p.life || p.story || p.adda || p.mode === 'sit' || p.asleep) continue;
      if (Math.abs(p.y - groundY) > 2.5) continue;
      const d = (p.x - COURT.x) ** 2 + (p.z - COURT.z) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  function placeOpp(u, v) {
    if (!opp) return;
    const [x, z] = at(u, v);
    opp.x = x; opp.z = z; opp.y = groundY;
    opp.facing = Math.atan2(player.pos.x - x, player.pos.z - z);
  }

  function start() {
    if (phase !== 'idle' || player.vehicle || player.flying || player.seat) return false;
    if (busy()) { say('Finish what you are doing first — the court can wait.'); return false; }
    opp = pickOpponent();
    if (!opp) { say('Nobody around for a game — the theatre court needs an opponent.'); return false; }
    oppPrev = { mode: opp.mode, homeMode: opp.homeMode };
    opp.engaged = true; opp.badminton = true; opp.badmintonSwingT = 0;
    opp.goto = null; opp.path = null; opp.mode = 'stand'; opp.speed = 0; opp.wait = 0;
    api.setMarker(null);
    scoreP = 0; scoreO = 0; server = 'player'; rally = 0; bestRallyMatch = 0; last = '';
    player.held = 'racket';
    shuttle.visible = true;
    banner('BADMINTON', `First to ${WIN_AT} vs ${opp.name}`, 'Move to the ring, hit it where they are not');
    dialogue(opp.name, touchMode() ? 'Singles, first to eleven. Stick to move, tap to hit — corners win games.'
      : 'Singles, first to eleven. A and D for the corners, W clears, S drops. Your serve.', 4.5);
    setupServe(1.6);
    return true;
  }

  function setupServe(wait = 1.2) {
    phase = 'serve'; t = wait; rally = 0; shot = null; swingCd = 0;
    const [px, pz] = at(server === 'player' ? 0.7 : -0.7, 3.6);
    player.place(px, pz, netFacing + Math.PI);
    player.facing = netFacing;
    placeOpp(server === 'player' ? -0.7 : 0.7, -3.6);
    if (opp) opp.speed = 0;
    prevPX = player.pos.x; prevPZ = player.pos.z;
    shuttleAt(server === 'player' ? 0.7 : -0.7, server === 'player' ? 3.2 : -3.2, 1.05);
    ring.visible = false;
    objective();
  }

  function shuttleAt(u, v, h) {
    const [x, z] = at(u, v);
    shuttle.position.set(x, groundY + h, z);
  }

  // Launch a shot toward a landing spot. Height is a parabola over the
  // flight; if it crosses the net below the tape it is a net fault and
  // drops there instead of landing.
  function launch(by, fromU, fromV, fromH, toU, toV, kind, quality) {
    const dist = Math.hypot(toU - fromU, toV - fromV);
    const T = kind === 'smash' ? 0.42 + dist * 0.03
      : kind === 'clear' ? 1.25 + dist * 0.045
      : kind === 'drop' ? 1.05 + dist * 0.04
      : kind === 'serve' ? 1.05
      : 0.85 + dist * 0.04; // drive
    let peak = kind === 'clear' ? 2.6 : kind === 'serve' ? 1.1
      : kind === 'drop' ? 0.55 : kind === 'smash' ? 0.08 : 0.7;
    // Net clearance (run 51): the fixed peaks netted every plain drive and
    // drop hit at a normal contact height (h~1 m crosses the tape at
    // 1.0-1.3 m), so the default F-hit was a trap and only early high
    // contacts or clears survived. A competent shot now arcs enough to
    // clear the tape by a quality-scaled margin; a stretched one
    // (quality <~0.63) still nets, a drop from deep still nets (it is a
    // net shot), and a smash stays flat. The crossing is judged on the
    // eased flight stepShot actually flies, not the linear fraction —
    // the old check flagged opponent drives that visually cleared.
    let netFault = false, crossU = toU;
    if (Math.sign(fromV) !== Math.sign(toV)) {
      const kn = Math.abs(fromV) / (Math.abs(fromV) + Math.abs(toV));
      const kCross = 1 - Math.pow(1 - kn, 1 / 1.45); // eased flight reaches v=0 here
      crossU = fromU + (toU - fromU) * kn;
      const margin = kind === 'serve' ? 0.18 : kind === 'clear' ? 0.5
        : kind === 'smash' ? 0.06
        : kind === 'drop' ? (Math.abs(fromV) <= 3.2 ? 0.12 * quality : -1)
        : 0.35 * quality - 0.18; // drive
      if (margin > -1) {
        const req = (NET_H + margin - fromH * (1 - kCross)) / (4 * kCross * (1 - kCross));
        peak = Math.max(peak, Math.min(req, kind === 'smash' ? 0.45 : 3.0));
      }
      const hNet = fromH * (1 - kCross) + 4 * peak * kCross * (1 - kCross);
      netFault = hNet < NET_H + 0.04;
    }
    shot = { by, fromU, fromV, fromH, toU, toV, T, k: 0, peak, kind, quality, netFault, oppDecided: false };
    phase = 'rally'; rally++;
    bestRallyMatch = Math.max(bestRallyMatch, rally);
    // The ring shows where the shuttle will actually come down: a net
    // fault drops at the tape (red), not at the far landing spot.
    const [rx, rz] = netFault ? at(crossU, Math.sign(fromV) * 0.12) : at(toU, toV);
    ring.position.set(rx, groundY + 0.03, rz);
    ring.material.color.set(netFault ? '#ff5a4a' : by === 'opp' ? '#ffd24a' : '#ffffff');
    ring.visible = true;
    oppReact = 0.16;
    sound?.blip?.(kind === 'smash' ? 'stunt' : 'ui');
    objective();
  }

  function aimInput() {
    const k = player.keys;
    const st = player.stick ?? { x: 0, y: 0 };
    const side = ((k.has('KeyD') || k.has('ArrowRight')) ? 1 : 0) - ((k.has('KeyA') || k.has('ArrowLeft')) ? 1 : 0)
      || (Math.abs(st.x) > 0.45 ? Math.sign(st.x) : 0);
    const clear = k.has('KeyW') || k.has('ArrowUp') || st.y < -0.6;
    const drop = k.has('KeyS') || k.has('ArrowDown') || st.y > 0.6;
    const smash = k.has('ShiftLeft') || k.has('ShiftRight');
    return { side, clear, drop, smash };
  }

  /** F / Space / tap: serve, or swing at the incoming shuttle. */
  function swing() {
    if (api.panelOpen || (getMode && getMode() !== 'play')) return false;
    if (phase === 'serve' && server === 'player' && t <= 0) {
      const { side, clear } = aimInput();
      player.act?.('racket', 0.5);
      const [pu, pv] = toUV(player.pos.x, player.pos.z);
      launch('player', pu, pv - 0.4, 1.1,
        side * 1.9 + (Math.random() - 0.5) * 0.3, clear ? -5.4 : -3.9, 'serve', 0.9);
      return true;
    }
    if (phase !== 'rally' || !shot || shot.by !== 'opp' || swingCd > 0) return false;
    swingCd = 0.45;
    player.act?.('racket', 0.5);
    player.facing = netFacing;
    const [pu, pv] = toUV(player.pos.x, player.pos.z);
    const [su, sv] = toUV(shuttle.position.x, shuttle.position.z);
    const h = shuttle.position.y - groundY;
    const d = Math.hypot(su - pu, sv - pv);
    if (sv < -0.2 || d > 1.45 || h < 0.25 || h > 2.75) {
      last = 'Whiff — get to the ring first.';
      objective();
      return true;
    }
    // Quality: dead on the shuttle at a comfortable height is a clean hit;
    // stretched or scraping it up sprays the return.
    const quality = Math.max(0.08, Math.min(1,
      1.05 - Math.abs(d - 0.65) * 0.75 - Math.max(0, 0.75 - h) * 0.55));
    const { side, clear, drop, smash } = aimInput();
    const kind = smash && h > 1.7 ? 'smash' : clear ? 'clear' : drop ? 'drop' : 'drive';
    const err = (1 - quality) * 1.9;
    const toU = side * (kind === 'drop' ? 1.7 : 2.25) + (Math.random() - 0.5) * 2 * err;
    const toV = (kind === 'clear' ? -5.7 : kind === 'drop' ? -1.25 : kind === 'smash' ? -3.1 : -4.1)
      + (Math.random() - 0.5) * err * 1.4;
    last = kind === 'smash' ? 'Smash!' : quality > 0.85 ? 'Clean hit.' : quality < 0.4 ? 'Stretched return…' : '';
    launch('player', su, sv, Math.max(h, 0.7), toU, toV, kind, quality);
    return true;
  }

  function oppReturn() {
    // Leave out shots (and net faults) to land — returning a wide spray
    // stole the point the error had already conceded (run 51).
    if (shot.netFault || Math.abs(shot.toU) > SINGLES_W || shot.toV < -HALF_L) return false;
    const [ou, ov] = toUV(opp.x, opp.z);
    const d = Math.hypot(shot.toU - ou, shot.toV - ov);
    const stretch = Math.max(0, d - 0.7);
    // Reachable and comfortable: usually back. Corners, drops and smashes
    // against a stretched opponent are how points are won.
    let pReturn = 0.94 - stretch * 0.38 - shot.quality * 0.16
      - (shot.kind === 'smash' ? 0.34 : shot.kind === 'drop' ? 0.14 : 0)
      - Math.min(0.12, rally * 0.008);
    if (d > 1.65) pReturn = 0;
    if (Math.random() > pReturn) return false; // let it land
    opp.badmintonSwingT = 0.5;
    const quality = Math.max(0.15, 0.92 - stretch * 0.45);
    const roll = Math.random();
    // No drops from deep: a drop is a net shot and nets from the back
    // court (the opponent used to donate those points, run 51).
    const kind = roll < 0.34 ? 'clear' : roll < 0.52 && ov > -3.2 ? 'drop' : 'drive';
    const err = (1 - quality) * 1.7;
    // Aim away from the player, more so the cleaner the contact.
    const [pu] = toUV(player.pos.x, player.pos.z);
    const side = pu > 0.4 ? -1 : pu < -0.4 ? 1 : (Math.random() < 0.5 ? -1 : 1);
    const toU = side * (1.1 + Math.random() * 1.25) * (0.55 + quality * 0.45)
      + (Math.random() - 0.5) * 2 * err;
    const toV = (kind === 'clear' ? 5.6 : kind === 'drop' ? 1.3 : 4.0)
      + (Math.random() - 0.5) * err * 1.5;
    last = '';
    launch('opp', ou, ov + 0.35, 1.65, toU, toV, kind, quality);
    return true;
  }

  function point(winner, why) {
    if (winner === 'player') scoreP++; else scoreO++;
    server = winner;
    last = why;
    ring.visible = false;
    const done = (scoreP >= WIN_AT || scoreO >= WIN_AT) &&
      (Math.abs(scoreP - scoreO) >= 2 || Math.max(scoreP, scoreO) >= CAP);
    crowd?.reactNear?.(COURT.x, COURT.z, 40, winner === 'player' ? 'cheer' : 'shrug', 6);
    sound?.sting?.(winner === 'player' ? 'mission' : 'fail');
    if (done) return finish();
    phase = 'dead'; t = 1.5;
    objective();
  }

  function finish() {
    const won = scoreP > scoreO;
    const rec = state.badminton ?? (state.badminton = { matches: 0, wins: 0, bestRally: 0 });
    rec.matches++; if (won) rec.wins++;
    rec.bestRally = Math.max(rec.bestRally ?? 0, bestRallyMatch);
    if (!player.creative) {
      state.energy = Math.max(0, state.energy - 6);
      state.thirst = Math.max(0, state.thirst - 6);
    }
    save();
    banner(won ? 'MATCH WON' : 'MATCH LOST', `${scoreP} — ${scoreO} vs ${opp?.name ?? ''}`,
      `Best rally ${bestRallyMatch} · wins ${rec.wins}/${rec.matches}`, 4.5);
    dialogue(opp?.name ?? 'Opponent', won ? 'Too good. Rematch after class?' : 'Good game — corners, remember. Corners.', 4);
    api.earn(won ? 120 + (scoreP - scoreO) * 10 : 25, 'Badminton match');
    api.gainXp(won ? 45 + scoreP * 2 : 18 + scoreP * 2, 'badminton');
    phase = 'done'; t = 3.0;
    objective();
  }

  function quit(why) {
    if (phase === 'idle') return false;
    phase = 'idle'; shot = null;
    shuttle.visible = false; ring.visible = false;
    if (player.held === 'racket') player.held = null;
    if (opp) {
      opp.engaged = false; opp.badminton = false; opp.badmintonSwingT = 0; opp.speed = 0;
      if (opp.home && Math.hypot(opp.home.x - opp.x, opp.home.z - opp.z) < 32) {
        opp.goto = { x: opp.home.x, z: opp.home.z, facing: opp.home.facing, speed: 2.0, hold: 0 };
        opp.restoreMode = oppPrev?.homeMode ?? 'stand';
      } else { opp.mode = 'walk'; opp.path = null; opp.wait = 0.5; }
      opp = null; oppPrev = null;
    }
    api.setObjective(null);
    if (why) say(why);
    return true;
  }

  function stepShot(dt) {
    shot.k += dt / shot.T;
    const k = Math.min(1, shot.k);
    // Shuttle drag: fast off the racket, floating at the end.
    const e = 1 - Math.pow(1 - k, 1.45);
    let u = shot.fromU + (shot.toU - shot.fromU) * e;
    let v = shot.fromV + (shot.toV - shot.fromV) * e;
    let h = shot.fromH * (1 - k) + 4 * shot.peak * k * (1 - k);
    if (shot.netFault && Math.sign(v) !== Math.sign(shot.fromV)) {
      // Into the tape: drop at the net, point to the other side.
      v = Math.sign(shot.fromV) * 0.12; h = Math.min(h, NET_H - 0.15);
      shuttleAt(u, v, Math.max(h, 0.05));
      const winner = shot.by === 'player' ? 'opp' : 'player';
      point(winner, shot.by === 'player' ? 'Into the net — their point.' : 'They net it — your point!');
      return;
    }
    shuttleAt(u, v, Math.max(h, 0.03));
    shuttle.rotation.z = Math.atan2(shot.toU - shot.fromU, shot.toV - shot.fromV);
    // Opponent intercepts before the shuttle lands, if they can.
    if (shot.by === 'player' && !shot.oppDecided && shot.k >= 0.84) {
      shot.oppDecided = true;
      if (oppReturn()) return;
    }
    if (shot.k >= 1) {
      const inCourt = Math.abs(shot.toU) <= SINGLES_W && Math.abs(shot.toV) <= HALF_L &&
        Math.sign(shot.toV) !== Math.sign(shot.fromV);
      if (!inCourt) {
        point(shot.by === 'player' ? 'opp' : 'player',
          shot.by === 'player' ? 'Wide — their point.' : 'They spray it wide — your point!');
      } else {
        point(shot.by, shot.by === 'player' ? 'In! They cannot reach it.' : 'Lands in — their point.');
      }
    }
  }

  function moveOpponent(dt) {
    if (!opp) return;
    let tu = 0, tv = -3.4; // base position, centre of their half
    if (shot && shot.by === 'player' && phase === 'rally' && !shot.netFault &&
        Math.abs(shot.toU) <= SINGLES_W && shot.toV >= -HALF_L) {
      tu = Math.max(-3.1, Math.min(3.1, shot.toU));
      tv = Math.max(-6.9, Math.min(-0.5, shot.toV));
    }
    if (oppReact > 0) { oppReact -= dt; opp.speed = 0; return; }
    const [ou, ov] = toUV(opp.x, opp.z);
    const du = tu - ou, dv = tv - ov, d = Math.hypot(du, dv);
    const speed = Math.min(4.7, 3.55 + rally * 0.06);
    if (d > 0.08) {
      const step = Math.min(d, speed * dt);
      placeOpp(ou + du / d * step, ov + dv / d * step);
      opp.speed = step / Math.max(dt, 0.001);
    } else opp.speed = 0;
    opp.facing = Math.atan2(player.pos.x - opp.x, player.pos.z - opp.z);
  }

  function update(dt, mode) {
    if (phase === 'idle') return;
    if (mode !== 'play' || api.panelOpen) return; // phone/pause freezes the match
    if (player.vehicle || player.flying || player.seat) { quit('You left the court mid-match.'); return; }
    if (busy()) { quit('Match cut short — something came up.'); return; }
    // A teleport / security escort ends the match instead of being clamped
    // back onto the court.
    if (Math.hypot(player.pos.x - prevPX, player.pos.z - prevPZ) > 3.2) {
      quit('You left the court — match over.'); return;
    }
    swingCd = Math.max(0, swingCd - dt);
    // Camera behind the player's baseline, looking over the net; the player
    // moves freely inside their half.
    player.yaw = netFacing + Math.PI; player.pitch = 0.34; player.dist = 10.5;
    player.lastLook = player.time;
    const [pu, pv] = toUV(player.pos.x, player.pos.z);
    let cu = Math.max(-3.6, Math.min(3.6, pu)), cv = Math.max(0.45, Math.min(7.3, pv));
    // Service box (run 51): the serve is taken from behind the service
    // line, not walked up to the tape (which also guaranteed a net
    // fault), and the receiver waits behind their line instead of
    // camping the net to kill the serve. Free movement resumes in rally.
    if (phase === 'serve') {
      if (server === 'player') {
        cu = Math.max(-1.6, Math.min(1.6, cu));
        cv = Math.max(2.2, Math.min(4.6, cv));
      } else cv = Math.max(cv, 1.9);
    }
    if (cu !== pu || cv !== pv) {
      const [x, z] = at(cu, cv);
      player.pos.x = x; player.pos.z = z;
    }
    prevPX = player.pos.x; prevPZ = player.pos.z;
    hudT -= dt;
    if (hudT <= 0) { hudT = 0.25; objective(); }

    moveOpponent(dt);
    if (phase === 'serve') {
      t = Math.max(0, t - dt);
      const [su, sv] = server === 'player' ? toUV(player.pos.x, player.pos.z) : toUV(opp.x, opp.z);
      shuttleAt(su, sv + (server === 'player' ? -0.4 : 0.4), 1.05 + Math.sin(player.time * 4) * 0.04);
      if (server === 'opp' && t <= 0) {
        const [ou, ov] = toUV(opp.x, opp.z);
        const [pU] = toUV(player.pos.x, player.pos.z);
        opp.badmintonSwingT = 0.5;
        launch('opp', ou, ov + 0.4, 1.1, (pU > 0 ? -1 : 1) * (0.8 + Math.random() * 1.2),
          3.6 + Math.random() * 1.8, 'serve', 0.85);
      }
      return;
    }
    if (phase === 'rally' && shot) { stepShot(dt); return; }
    if (phase === 'dead') {
      if ((t -= dt) <= 0) setupServe(1.1);
      return;
    }
    if (phase === 'done' && (t -= dt) <= 0) quit();
  }

  // Space swings like F; it is jump everywhere else. F is routed by main.
  addEventListener('keydown', e => {
    if (phase !== 'idle' && e.code === 'Space' && !e.repeat) { e.preventDefault(); swing(); }
  });

  return {
    get active() { return phase !== 'idle'; },
    get phase() { return phase; },
    get wait() { return phase === 'serve' ? t : 0; }, // settle seconds before the serve can go
    get score() { return { player: scoreP, opp: scoreO, server, rally, bestRally: bestRallyMatch, opponent: opp?.name ?? null, last }; },
    // Probe hooks: where the shuttle is and where it will land, so a check
    // can run to the ring and time a real F swing.
    get shuttle() {
      const [u, v] = toUV(shuttle.position.x, shuttle.position.z);
      return { u, v, h: shuttle.position.y - groundY, by: shot?.by ?? null,
        netFault: !!shot?.netFault,
        landing: shot ? { u: shot.toU, v: shot.toV, kind: shot.kind } : null };
    },
    court: { x: COURT.x, z: COURT.z, rot: COURT.rot, at, toUV },
    nearest, start, swing, quit, update,
  };
}
