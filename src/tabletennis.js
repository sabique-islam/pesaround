import * as THREE from 'three';
import { hint, touchMode } from './touch.js';

// Playable table tennis at the baked TT tables (Ivy's god-mode licence,
// run 52): the games rooms already carry real 2.74 x 1.525 m tables with
// nets (furn kind 'tt' in both campus packs — MRD games room on EC, games
// rooms on RR), so this reads them straight from the world data instead of
// hardcoding a venue. F beside a table recruits the nearest free student
// and starts a singles match, first to 11, win by two, cap 15, service
// alternating every two points (every point at deuce). You move behind
// your end of the table; a landing ring marks where the ball will bounce.
// F/Space (or tap Interact) hits after the bounce — A/D aim the corners,
// W drives deep and fast, S chops it short over the tape, Shift smashes a
// high one. Shot quality comes from your distance to the ball, so a
// stretched return sprays wide or into the net; the opponent shuffles
// across their end and returns what they can reach, worse against corners,
// chops and smashes, and leaves out balls to land. Serves bounce on the
// server's side first, as they should. Wins/matches/best rally persist in
// state.tabletennis; cash/XP go through the rewards gate.

const HALF_L = 1.37, HALF_W = 0.7625, TOP = 0.76, NET_TOP = 0.92;
const WIN_AT = 11, CAP = 15;

export function createTableTennis(deps) {
  const { api, state, save, say, dialogue, banner, player, crowd, scene, sound, getMode, world } = deps;
  const tables = (world?.interior?.furn ?? [])
    .filter(r => r[0] === 'tt')
    .map(r => ({ x: r[1], z: r[2], rot: r[3], y: r[4] }));
  if (!tables.length) return { active: false, phase: 'idle', nearest: () => null, start: () => false, swing: () => false, quit: () => false, update() {} };

  // The ball: a small white sphere, plus a landing ring on the table top so
  // the incoming bounce is readable (GTA marker language, not a dice roll).
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8),
    new THREE.MeshStandardMaterial({ color: '#f4f2ea', roughness: 0.45 }));
  ball.name = 'tt-ball'; ball.visible = false;
  scene.add(ball);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.07, 0.1, 24),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.visible = false;
  scene.add(ring);

  let phase = 'idle'; // idle | serve | rally | dead | done
  let t = 0, hudT = 0, swingCd = 0, rally = 0, bestRallyMatch = 0;
  let scoreP = 0, scoreO = 0, last = '';
  let opp = null, oppPrev = null, oppReact = 0;
  let table = null; // active table + frame helpers
  let shot = null; // {by, kind, quality, netFault, bounce:{u,v}, pts:[{u,v,h,t,arc}], T, k, oppDecided}
  let prevPX = 0, prevPZ = 0;

  const busy = () => api.missions?.active || api.cricket?.active || api.hoops?.active ||
    api.badminton?.active || api.carrom?.active || api.zombie?.active || api.lunch?.active ||
    api.academics?.studying || api.academics?.exam || api.seminar?.active ||
    api.dating?.active || api.washroom?.active;

  // Table frame: u across the width (sidelines ±0.7625), v along the length
  // (net at 0, player defends v>0, opponent v<0). The baked table's length
  // runs along its local x, rotated by furn rot around Y.
  function frame(tb) {
    const c = Math.cos(tb.rot), s = Math.sin(tb.rot);
    return {
      ...tb,
      at: (u, v) => [tb.x + v * c + u * s, tb.z - v * s + u * c],
      toUV: (x, z) => {
        const dx = x - tb.x, dz = z - tb.z;
        return [dx * s + dz * c, dx * c - dz * s];
      },
      // Heading from the player's end toward the net, and which way screen
      // right runs along +u (aim keys are screen-relative, not frame).
      facing: Math.atan2(-c, s),
      rightSign: -1, // screen right runs along -u in this frame
    };
  }

  const server = () => {
    const total = scoreP + scoreO;
    const idx = scoreP >= 10 && scoreO >= 10 ? total : Math.floor(total / 2);
    return idx % 2 === 0 ? 'player' : 'opp';
  };

  function objective() {
    if (phase === 'idle') return;
    const serveNote = phase === 'serve'
      ? (server() === 'player' ? `<br>Your serve — ${touchMode() ? 'tap Interact' : hint('F', 'Serve')}, A·D picks the corner`
        : `<br>${opp?.name?.split(' ')[0] ?? 'Opponent'} to serve — watch the bounce`)
      : '';
    api.setObjective(`<b>TABLE TENNIS</b> you ${scoreP} — ${scoreO} ${opp?.name?.split(' ')[0] ?? ''} · first to ${WIN_AT}` +
      (rally > 2 ? ` · rally ${rally}` : '') +
      (last ? `<br>${last}` : '') + serveNote +
      `<br><small>${touchMode() ? 'Stick moves · tap Interact to hit after the bounce · stick side aims, up drives, down chops · hold Sprint to smash a high one'
        : 'WASD move · F/Space hit after the bounce · A/D aim · W drive · S chop · Shift smash · E walk off'}</small>`);
  }

  function nearest() {
    if (phase !== 'idle' || player.vehicle || player.flying || player.seat || busy()) return null;
    let best = null, bd = 2.9 * 2.9;
    for (const tb of tables) {
      if (Math.abs(player.pos.y - tb.y) > 1.8) continue; // same floor only
      const d = (player.pos.x - tb.x) ** 2 + (player.pos.z - tb.z) ** 2;
      if (d < bd) { bd = d; best = tb; }
    }
    return best ? { dist: Math.sqrt(bd), table: best } : null;
  }

  function pickOpponent(tb) {
    // Prefer someone on the same floor (the games room crowd); widen to the
    // building before giving up — the recruit walks to the far end either way.
    for (const [radius, sameFloor] of [[40, true], [60, false]]) {
      let best = null, bd = radius * radius;
      for (const p of crowd?.list ?? []) {
        if (p === crowd.follower || p.down || p.vendor || p.queue || p.engaged || p.poseKind ||
          p.following || p.lunch || p.date || p.zombie || p.life || p.story || p.adda || p.badminton || p.tt || p.carrom || p.mode === 'sit' || p.asleep) continue;
        if (sameFloor && Math.abs(p.y - tb.y) > 2.5) continue;
        const d = (p.x - tb.x) ** 2 + (p.z - tb.z) ** 2;
        if (d < bd) { bd = d; best = p; }
      }
      if (best) return best;
    }
    return null;
  }

  function placeOpp(u, v) {
    if (!opp || !table) return;
    const [x, z] = table.at(u, v);
    opp.x = x; opp.z = z; opp.y = table.y;
    opp.facing = Math.atan2(player.pos.x - x, player.pos.z - z);
  }

  function start() {
    if (phase !== 'idle' || player.vehicle || player.flying || player.seat) return false;
    if (busy()) { say('Finish what you are doing first — the table can wait.'); return false; }
    const near = nearest();
    if (!near) return false;
    table = frame(near.table);
    opp = pickOpponent(table);
    if (!opp) { say('Nobody around for a game — the table needs an opponent.'); table = null; return false; }
    oppPrev = { mode: opp.mode, homeMode: opp.homeMode };
    opp.engaged = true; opp.tt = true; opp.ttSwingT = 0;
    opp.goto = null; opp.path = null; opp.mode = 'stand'; opp.speed = 0; opp.wait = 0;
    api.setMarker(null);
    scoreP = 0; scoreO = 0; rally = 0; bestRallyMatch = 0; last = '';
    player.held = 'paddle';
    ball.visible = true;
    banner('TABLE TENNIS', `First to ${WIN_AT} vs ${opp.name}`, 'Hit after the bounce — corners win games');
    dialogue(opp.name, touchMode() ? 'First to eleven, serve changes every two. Tap to hit after the bounce.'
      : 'First to eleven, serve changes every two. A and D for the corners, S chops it short. Your serve.', 4.5);
    setupServe(1.6);
    return true;
  }

  function setupServe(wait = 1.1) {
    phase = 'serve'; t = wait; rally = 0; shot = null; swingCd = 0;
    const [px, pz] = table.at(0, 2.0);
    player.place(px, pz, table.facing + Math.PI, table.y + 1.2);
    player.facing = table.facing;
    placeOpp(0, -2.0);
    if (opp) opp.speed = 0;
    prevPX = player.pos.x; prevPZ = player.pos.z;
    ballAt(0, server() === 'player' ? 1.7 : -1.7, 1.0);
    ring.visible = false;
    objective();
  }

  function ballAt(u, v, h) {
    const [x, z] = table.at(u, v);
    ball.position.set(x, table.y + h, z);
  }

  // Launch a shot as waypoints: contact -> bounce on the far half -> past
  // the receiver. A serve bounces on the server's half first. Heights arc
  // between waypoints; if the arc crosses the net below the tape it is a
  // net fault and the ball drops there.
  function launch(by, fromU, fromV, fromH, bounceU, bounceV, kind, quality) {
    const dir = by === 'player' ? -1 : 1; // toward the receiver
    const endU = bounceU * 1.3, endV = dir * 2.45;
    const T = kind === 'smash' ? 0.52 : kind === 'chop' ? 0.95
      : kind === 'serve' ? 0.95 : kind === 'drive' ? 0.68 : 0.8;
    const arc = kind === 'smash' ? 0.02 : kind === 'chop' ? 0.16
      : kind === 'serve' ? 0.07 : 0.09;
    const pts = [{ u: fromU, v: fromV, h: fromH, t: 0, arc }];
    if (kind === 'serve') pts.push({ u: fromU * 0.5 + bounceU * 0.2, v: -dir * 0.85, h: TOP, t: 0.34, arc: 0.05 });
    // After the bounce the ball sits up: a loose return (low quality)
    // pops higher, which is what makes it smashable — a flat 0.14 arc
    // peaked at 0.84 m, under any sane smash gate, so Shift never fired.
    pts.push({ u: bounceU, v: bounceV, h: TOP, t: kind === 'serve' ? 0.72 : 0.58,
      arc: kind === 'serve' ? 0.14 : 0.2 + Math.max(0, 0.9 - quality) * 0.45 });
    pts.push({ u: endU, v: endV, h: 0.62, t: 1, arc: 0 });
    // Net clearance: a competent shot arcs over the tape by a
    // quality-scaled margin; a stretched one (quality <~0.55) or a chop
    // dragged from deep nets, and a smash stays flat off a high ball.
    let netFault = false, kNet = 1;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1];
      if (Math.sign(a.v) === Math.sign(b.v) || a.v === 0) continue;
      const kn = Math.abs(a.v) / (Math.abs(a.v) + Math.abs(b.v));
      kNet = a.t + (b.t - a.t) * kn; // analytic tape crossing, frame-rate proof
      const margin = kind === 'serve' ? 0.05 : kind === 'smash' ? 0.03
        : kind === 'chop' ? (Math.abs(fromV) <= 2.3 ? 0.1 * quality : -1)
        : 0.22 * quality - 0.1;
      if (margin > -1) {
        const base = a.h * (1 - kn) + b.h * kn;
        const need = (NET_TOP + margin - base) / Math.sin(Math.PI * kn);
        a.arc = Math.max(a.arc, Math.min(need, kind === 'smash' ? 0.2 : 0.5));
      }
      const hNet = a.h * (1 - kn) + b.h * kn + a.arc * Math.sin(Math.PI * kn);
      netFault = hNet < NET_TOP;
    }
    shot = { by, kind, quality, netFault, kNet, bounceK: kind === 'serve' ? 0.72 : 0.58,
      bounce: { u: bounceU, v: bounceV }, pts, T, k: 0, oppDecided: false };
    phase = 'rally'; rally++;
    bestRallyMatch = Math.max(bestRallyMatch, rally);
    // The ring shows the bounce spot — red at the tape for a net fault.
    const [rx, rz] = netFault ? table.at(bounceU * 0.4, -dir * 0.1) : table.at(bounceU, bounceV);
    ring.position.set(rx, table.y + TOP + 0.012, rz);
    ring.material.color.set(netFault ? '#ff5a4a' : by === 'opp' ? '#ffd24a' : '#ffffff');
    ring.visible = true;
    oppReact = 0.1;
    sound?.blip?.(kind === 'smash' ? 'stunt' : 'ui');
    objective();
  }

  function aimInput() {
    const k = player.keys;
    const st = player.stick ?? { x: 0, y: 0 };
    const side = ((k.has('KeyD') || k.has('ArrowRight')) ? 1 : 0) - ((k.has('KeyA') || k.has('ArrowLeft')) ? 1 : 0)
      || (Math.abs(st.x) > 0.45 ? Math.sign(st.x) : 0);
    const drive = k.has('KeyW') || k.has('ArrowUp') || st.y < -0.6;
    const chop = k.has('KeyS') || k.has('ArrowDown') || st.y > 0.6;
    const smash = k.has('ShiftLeft') || k.has('ShiftRight') || player.touch?.sprint;
    return { side: side * table.rightSign, drive, chop, smash };
  }

  /** F / Space / tap: serve, or hit the incoming ball after its bounce. */
  function swing() {
    if (api.panelOpen || (getMode && getMode() !== 'play') || !table) return false;
    if (phase === 'serve' && server() === 'player' && t <= 0) {
      const { side } = aimInput();
      player.act?.('paddle', 0.42);
      const [pu] = table.toUV(player.pos.x, player.pos.z);
      launch('player', pu, 1.72, 1.02,
        side * 0.55 + (Math.random() - 0.5) * 0.25, -(0.75 + Math.random() * 0.45), 'serve', 0.9);
      return true;
    }
    if (phase !== 'rally' || !shot || shot.by !== 'opp' || swingCd > 0) return false;
    // 0.18 s: the post-bounce window is ~0.3 s, so a longer whiff
    // cooldown made one early swing an unrecoverable lost point.
    swingCd = 0.18;
    player.act?.('paddle', 0.42);
    player.facing = table.facing;
    const [pu, pv] = table.toUV(player.pos.x, player.pos.z);
    const [bu, bv] = table.toUV(ball.position.x, ball.position.z);
    const h = ball.position.y - table.y;
    const d = Math.hypot(bu - pu, bv - pv);
    // A serve bounces on the receiver's side at k=0.72, a rally shot at
    // 0.58 — gating both at 0.58 let serves be volleyed at h~0.95.
    if (bv < 0.05 || shot.k < shot.bounceK || d > 1.05 || h < 0.45 || h > 1.65) {
      last = shot.k < shot.bounceK && bv > 0 ? 'Volley — let it bounce first.' : 'Whiff — get to the ring first.';
      objective();
      return true;
    }
    // Quality: dead on the ball at a comfortable height is a clean hit;
    // stretched or scraping it up sprays the return.
    const quality = Math.max(0.08, Math.min(1,
      1.05 - Math.abs(d - 0.5) * 0.9 - Math.max(0, 0.85 - h) * 0.5));
    const { side, drive, chop, smash } = aimInput();
    const kind = smash && h > 0.86 ? 'smash' : chop ? 'chop' : drive ? 'drive' : 'push';
    const err = (1 - quality) * 0.85;
    const bounceU = side * (kind === 'chop' ? 0.5 : 0.62) + (Math.random() - 0.5) * 2 * err;
    const bounceV = -(kind === 'chop' ? 0.32 : kind === 'smash' ? 1.05 : kind === 'drive' ? 1.18 : 0.95)
      + (Math.random() - 0.5) * err;
    last = kind === 'smash' ? 'Smash!' : quality > 0.85 ? 'Clean hit.' : quality < 0.4 ? 'Stretched return…' : '';
    launch('player', bu, bv, Math.max(h, 0.82), bounceU, bounceV, kind, quality);
    return true;
  }

  function oppReturn() {
    // Leave out balls (and net faults) to land — returning a wide spray
    // would steal the point the error already conceded.
    if (shot.netFault || Math.abs(shot.bounce.u) > HALF_W || shot.bounce.v < -HALF_L) return false;
    const [ou] = table.toUV(opp.x, opp.z);
    const d = Math.abs(shot.bounce.u * 1.25 - ou);
    const stretch = Math.max(0, d - 0.45);
    let pReturn = 0.93 - stretch * 0.55 - shot.quality * 0.14
      - (shot.kind === 'smash' ? 0.36 : shot.kind === 'chop' ? 0.16 : 0)
      - Math.min(0.12, rally * 0.01);
    if (d > 1.15) pReturn = 0;
    if (Math.random() > pReturn) return false; // let it go past
    opp.ttSwingT = 0.42;
    const quality = Math.max(0.15, 0.92 - stretch * 0.55);
    const roll = Math.random();
    // A loose player return sits up (see launch) — punish it with a smash
    // instead of pushing it back like any other ball.
    const kind = shot.quality < 0.6 && stretch < 0.3 ? 'smash'
      : roll < 0.3 ? 'drive' : roll < 0.48 ? 'chop' : 'push';
    const err = (1 - quality) * 0.8;
    const [pu] = table.toUV(player.pos.x, player.pos.z);
    const side = pu > 0.25 ? -1 : pu < -0.25 ? 1 : (Math.random() < 0.5 ? -1 : 1);
    const bounceU = side * (0.35 + Math.random() * 0.35) * (0.55 + quality * 0.45)
      + (Math.random() - 0.5) * 2 * err;
    const bounceV = (kind === 'chop' ? 0.35 : kind === 'smash' || kind === 'drive' ? 1.15 : 0.92)
      + (Math.random() - 0.5) * err;
    last = kind === 'smash' ? 'They smash the loose one!' : '';
    // Launch from where the ball actually is, not a fixed point behind
    // the end — a chop intercept used to teleport the ball 0.3 m back.
    const [bu, bv] = table.toUV(ball.position.x, ball.position.z);
    launch('opp', bu, bv, Math.max(ball.position.y - table.y, 0.82), bounceU, bounceV, kind, quality);
    return true;
  }

  function point(winner, why) {
    if (winner === 'player') scoreP++; else scoreO++;
    last = why;
    ring.visible = false;
    const done = (scoreP >= WIN_AT || scoreO >= WIN_AT) &&
      (Math.abs(scoreP - scoreO) >= 2 || Math.max(scoreP, scoreO) >= CAP);
    crowd?.reactNear?.(table.x, table.z, 25, winner === 'player' ? 'cheer' : 'shrug', 5);
    sound?.sting?.(winner === 'player' ? 'mission' : 'fail');
    if (done) return finish();
    phase = 'dead'; t = 1.2;
    objective();
  }

  function finish() {
    const won = scoreP > scoreO;
    const rec = state.tabletennis ?? (state.tabletennis = { matches: 0, wins: 0, bestRally: 0 });
    rec.matches++; if (won) rec.wins++;
    rec.bestRally = Math.max(rec.bestRally ?? 0, bestRallyMatch);
    if (!player.creative) {
      state.energy = Math.max(0, state.energy - 4);
      state.thirst = Math.max(0, state.thirst - 4);
    }
    save();
    banner(won ? 'MATCH WON' : 'MATCH LOST', `${scoreP} — ${scoreO} vs ${opp?.name ?? ''}`,
      `Best rally ${bestRallyMatch} · wins ${rec.wins}/${rec.matches}`, 4.5);
    dialogue(opp?.name ?? 'Opponent', won ? 'Too good. Rematch after class?' : 'Good game — corners, remember. Corners.', 4);
    api.earn(won ? 90 + (scoreP - scoreO) * 8 : 20, 'Table tennis match');
    api.gainXp(won ? 40 + scoreP * 2 : 16 + scoreP * 2, 'table tennis');
    phase = 'done'; t = 3.0;
    objective();
  }

  function quit(why) {
    if (phase === 'idle') return false;
    phase = 'idle'; shot = null;
    ball.visible = false; ring.visible = false;
    if (player.held === 'paddle') player.held = null;
    if (opp) {
      opp.engaged = false; opp.tt = false; opp.ttSwingT = 0; opp.speed = 0;
      if (opp.home && Math.hypot(opp.home.x - opp.x, opp.home.z - opp.z) < 32) {
        opp.goto = { x: opp.home.x, z: opp.home.z, facing: opp.home.facing, speed: 2.0, hold: 0 };
        opp.restoreMode = oppPrev?.homeMode ?? 'stand';
      } else { opp.mode = 'walk'; opp.path = null; opp.wait = 0.5; }
      opp = null; oppPrev = null;
    }
    table = null;
    api.setObjective(null);
    if (why) say(why);
    return true;
  }

  function stepShot(dt) {
    shot.k += dt / shot.T;
    const k = Math.min(1, shot.k);
    const pts = shot.pts;
    let i = 0;
    while (i + 2 < pts.length && k > pts[i + 1].t) i++;
    const a = pts[i], b = pts[i + 1];
    const sk = Math.min(1, Math.max(0, (k - a.t) / (b.t - a.t)));
    const u = a.u + (b.u - a.u) * sk;
    const v = a.v + (b.v - a.v) * sk;
    const h = a.h * (1 - sk) + b.h * sk + a.arc * Math.sin(Math.PI * sk);
    // Analytic tape crossing: a huge frame step (struggling tablet) must
    // not jump the ball past the fault window and through the net.
    if (shot.netFault && shot.k >= shot.kNet) {
      ballAt(u, Math.sign(shot.by === 'player' ? 1 : -1) * 0.08, Math.min(h, NET_TOP - 0.12));
      const winner = shot.by === 'player' ? 'opp' : 'player';
      point(winner, shot.by === 'player' ? 'Into the net — their point.' : 'They net it — your point!');
      return;
    }
    ballAt(u, v, Math.max(h, 0.05));
    // Opponent intercepts after the bounce, if they can reach it.
    if (shot.by === 'player' && !shot.oppDecided && shot.k >= 0.82) {
      shot.oppDecided = true;
      if (oppReturn()) return;
    }
    if (shot.k >= 1) {
      const inTable = Math.abs(shot.bounce.u) <= HALF_W && Math.abs(shot.bounce.v) <= HALF_L &&
        Math.sign(shot.bounce.v) !== Math.sign(shot.by === 'player' ? 1 : -1);
      if (!inTable) {
        point(shot.by === 'player' ? 'opp' : 'player',
          shot.by === 'player' ? 'Wide — their point.' : 'They spray it wide — your point!');
      } else {
        point(shot.by, shot.by === 'player' ? 'Past them — your point!' : 'Past you — their point.');
      }
    }
  }

  function moveOpponent(dt) {
    if (!opp) return;
    let tu = 0, tv = -2.0; // base position behind their end
    if (shot && shot.by === 'player' && phase === 'rally' && !shot.netFault &&
        Math.abs(shot.bounce.u) <= HALF_W && shot.bounce.v >= -HALF_L) {
      tu = Math.max(-1.25, Math.min(1.25, shot.bounce.u * 1.25));
      tv = shot.kind === 'chop' ? -1.72 : -2.0;
    }
    if (oppReact > 0) { oppReact -= dt; opp.speed = 0; return; }
    const [ou, ov] = table.toUV(opp.x, opp.z);
    const du = tu - ou, dv = tv - ov, d = Math.hypot(du, dv);
    const speed = Math.min(3.1, 2.45 + rally * 0.05);
    if (d > 0.04) {
      const step = Math.min(d, speed * dt);
      placeOpp(ou + du / d * step, ov + dv / d * step);
      opp.speed = step / Math.max(dt, 0.001);
    } else opp.speed = 0;
    opp.facing = Math.atan2(player.pos.x - opp.x, player.pos.z - opp.z);
  }

  function update(dt, mode) {
    if (phase === 'idle') return;
    if (mode !== 'play' || api.panelOpen) return; // phone/pause freezes the match
    if (player.vehicle || player.flying || player.seat) { quit('You left the table mid-match.'); return; }
    if (busy()) { quit('Match cut short — something came up.'); return; }
    // A teleport / security escort ends the match instead of being clamped
    // back to the table.
    if (Math.hypot(player.pos.x - prevPX, player.pos.z - prevPZ) > 3.2) {
      quit('You left the table — match over.'); return;
    }
    swingCd = Math.max(0, swingCd - dt);
    // Camera behind the player's end, looking over the net; the player
    // shuffles freely behind their end line.
    player.yaw = table.facing + Math.PI; player.pitch = 0.42; player.dist = 4.6;
    player.lastLook = player.time;
    const [pu, pv] = table.toUV(player.pos.x, player.pos.z);
    const cu = Math.max(-1.45, Math.min(1.45, pu)), cv = Math.max(1.52, Math.min(2.85, pv));
    if (cu !== pu || cv !== pv) {
      const [x, z] = table.at(cu, cv);
      player.pos.x = x; player.pos.z = z;
    }
    prevPX = player.pos.x; prevPZ = player.pos.z;
    hudT -= dt;
    if (hudT <= 0) { hudT = 0.25; objective(); }

    moveOpponent(dt);
    if (phase === 'serve') {
      t = Math.max(0, t - dt);
      const [su, sv] = server() === 'player' ? table.toUV(player.pos.x, player.pos.z) : table.toUV(opp.x, opp.z);
      ballAt(su, server() === 'player' ? 1.72 : -1.72, 1.0 + Math.sin(player.time * 5) * 0.03);
      if (server() === 'opp' && t <= 0) {
        const [ou] = table.toUV(opp.x, opp.z);
        const [pU] = table.toUV(player.pos.x, player.pos.z);
        opp.ttSwingT = 0.42;
        launch('opp', ou, -1.72, 1.02, (pU > 0 ? -1 : 1) * (0.25 + Math.random() * 0.4),
          0.75 + Math.random() * 0.45, 'serve', 0.85);
      }
      return;
    }
    if (phase === 'rally' && shot) { stepShot(dt); return; }
    if (phase === 'dead') {
      if ((t -= dt) <= 0) setupServe(0.9);
      return;
    }
    if (phase === 'done' && (t -= dt) <= 0) quit();
  }

  // Space hits like F; it is jump everywhere else. F is routed by main.
  addEventListener('keydown', e => {
    if (phase !== 'idle' && e.code === 'Space' && !e.repeat) { e.preventDefault(); swing(); }
  });

  return {
    get active() { return phase !== 'idle'; },
    get phase() { return phase; },
    get wait() { return phase === 'serve' ? t : 0; },
    get score() { return { player: scoreP, opp: scoreO, server: server(), rally, bestRally: bestRallyMatch, opponent: opp?.name ?? null, last }; },
    // Probe hooks: where the ball is and where it will bounce, so a check
    // can shuffle to the ring and time a real F hit.
    get ball() {
      if (!table) return { u: 0, v: 0, h: 0, by: null, netFault: false, bounce: null };
      const [u, v] = table.toUV(ball.position.x, ball.position.z);
      return { u, v, h: ball.position.y - table.y, by: shot?.by ?? null,
        netFault: !!shot?.netFault, k: shot?.k ?? 0, kNet: shot?.kNet ?? 1,
        bounce: shot ? { u: shot.bounce.u, v: shot.bounce.v, kind: shot.kind } : null };
    },
    get table() { return table ? { x: table.x, z: table.z, rot: table.rot, y: table.y, at: table.at, toUV: table.toUV } : null; },
    tables,
    // Where a companion watches from: beside the table, not behind the player.
    sideline() {
      if (!table) return null;
      const [x, z] = table.at(1.95, 0);
      return { x, z, y: table.y };
    },
    nearest, start, swing, quit, update,
  };
}
