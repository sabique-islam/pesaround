import * as THREE from 'three';
import { hint, touchMode } from './touch.js';

// Playable carrom at the baked games-room boards (Ivy's god-mode licence,
// run 54): DESIGN names carrom in the MRD indoor games, and both campus
// packs already carry boards with stools (furn kind 'carrom' — 53 on EC,
// 14 on RR), so this reads them straight from the world data instead of
// hardcoding a venue. F beside a board recruits the nearest free student
// for a singles board: you are white, they are black, nine coins each
// plus the red queen in the middle. A/D aims (guide line + ghost ring),
// W/S slides the striker along your baseline, F starts the power meter
// and F again flicks. Discs are real 2D physics — friction, cushions,
// coin collisions, corner pockets — stepped at a fixed rate so a slow
// tablet plays the same board. Pocketing your own coin keeps your turn;
// the queen is worth 3 but must be covered by pocketing your own coin on
// the next shot or she goes back to the centre; pocketing the striker is
// a foul (-1, turn over); pocketing their coin scores for them. The
// board ends when a colour is cleared or after 40 shots. Boards/wins/
// queens persist in state.carrom; cash/XP go through the rewards gate.

const HALF = 0.40;            // playing surface half-extent (pockets at corners)
const POCKET_R = 0.058;       // pocket capture radius
const COIN_R = 0.02, STRIKER_R = 0.026;
const BASE_V = 0.30;          // striker baseline distance from centre
const BASE_U = 0.26;          // striker slide range along the baseline
const TOP = 0.73;             // baked board surface above the floor (top box y 0.68 + h 0.05; merged() y is the box base)
const FRICTION = 0.55;        // m/s^2 rolling deceleration
const MAX_SHOTS = 40;

export function createCarrom(deps) {
  const { api, state, save, say, dialogue, banner, player, crowd, scene, sound, getMode, world } = deps;
  const boards = (world?.interior?.furn ?? [])
    .filter(r => r[0] === 'carrom')
    .map(r => ({ x: r[1], z: r[2], rot: r[3], y: r[4] }));
  if (!boards.length) return { active: false, phase: 'idle', nearest: () => null, start: () => false, press: () => false, quit: () => false, update() {} };

  // Discs: 9 white, 9 black, the queen, the striker. One mesh each,
  // created once and hidden between boards.
  const mats = {
    white: new THREE.MeshStandardMaterial({ color: '#e8dcc0', roughness: 0.5 }),
    black: new THREE.MeshStandardMaterial({ color: '#2a2320', roughness: 0.5 }),
    queen: new THREE.MeshStandardMaterial({ color: '#c23b2e', roughness: 0.45 }),
    striker: new THREE.MeshStandardMaterial({ color: '#f2e3b3', roughness: 0.35 }),
  };
  const coinGeo = new THREE.CylinderGeometry(COIN_R, COIN_R, 0.008, 20);
  const strikerGeo = new THREE.CylinderGeometry(STRIKER_R, STRIKER_R, 0.01, 24);
  const discs = [];
  for (let i = 0; i < 19; i++) {
    const kind = i === 0 ? 'queen' : i % 2 ? 'white' : 'black';
    const mesh = new THREE.Mesh(coinGeo, mats[kind]);
    mesh.name = `carrom-${kind}`; mesh.visible = false; scene.add(mesh);
    discs.push({ kind, u: 0, v: 0, vu: 0, vv: 0, r: COIN_R, m: 1, on: false, mesh });
  }
  const strikerMesh = new THREE.Mesh(strikerGeo, mats.striker);
  strikerMesh.name = 'carrom-striker'; strikerMesh.visible = false; scene.add(strikerMesh);
  const striker = { kind: 'striker', u: 0, v: BASE_V, vu: 0, vv: 0, r: STRIKER_R, m: 1.6, on: false, mesh: strikerMesh };
  // Aim guide: a line from the striker to first contact, ghost ring there.
  const guideGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const guide = new THREE.Line(guideGeo, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.75 }));
  guide.visible = false; guide.frustumCulled = false; scene.add(guide);
  const ghost = new THREE.Mesh(new THREE.RingGeometry(STRIKER_R - 0.004, STRIKER_R, 24),
    new THREE.MeshBasicMaterial({ color: '#ffd24a', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
  ghost.rotation.x = -Math.PI / 2; ghost.visible = false; scene.add(ghost);
  // Board markings, shown only during a board: the baked top is plain, so
  // without these the pockets, baselines and centre are invisible. Built
  // in board-local coords (x = u, z = v); the group takes the board's
  // position/rotation on start.
  const markings = new THREE.Group();
  markings.visible = false; scene.add(markings);
  {
    const ink = new THREE.MeshBasicMaterial({ color: '#7a2e22' });
    const hole = new THREE.MeshBasicMaterial({ color: '#1c1410' });
    const disc = (r, mat, u, v) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.002, 24), mat);
      m.name = 'carrom-marking'; m.position.set(u, 0.001, v); markings.add(m);
    };
    for (const pu of [-HALF, HALF]) for (const pv of [-HALF, HALF]) disc(0.046, hole, pu, pv);
    const centre = new THREE.Mesh(new THREE.RingGeometry(0.085, 0.092, 40),
      new THREE.MeshBasicMaterial({ color: '#7a2e22', side: THREE.DoubleSide }));
    centre.name = 'carrom-marking'; centre.rotation.x = -Math.PI / 2; centre.position.y = 0.002;
    markings.add(centre);
    disc(0.012, ink, 0, 0);
    for (const bv of [-BASE_V, BASE_V]) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(BASE_U * 2, 0.002, 0.008), ink);
      line.name = 'carrom-marking'; line.position.set(0, 0.001, bv); markings.add(line);
      disc(0.03, ink, -BASE_U, bv); disc(0.03, ink, BASE_U, bv);
    }
  }

  let phase = 'idle'; // idle | aim | charging | rolling | oppWait | done
  let turn = 'player', t = 0, hudT = 0, rollT = 0, physAcc = 0;
  let scoreP = 0, scoreO = 0, shots = 0, last = '';
  let aim = 0, power = 0, powerDir = 1; // aim: radians from straight across, + toward +u
  let queenBy = null;   // who pocketed the queen and still owes a cover
  let queenBanked = false, queenBankedBy = null;
  let pocketed = [];    // kinds pocketed by the shot in flight
  let strikerFouled = false;
  let opp = null, oppPrev = null, board = null;
  let prevPX = 0, prevPZ = 0;

  const busy = () => api.missions?.active || api.cricket?.active || api.hoops?.active ||
    api.badminton?.active || api.tabletennis?.active || api.zombie?.active ||
    api.lunch?.active || api.academics?.studying || api.academics?.exam ||
    api.seminar?.active || api.dating?.active || api.washroom?.active;

  // Board frame: u across, v along (player at v>0, opponent at v<0).
  // The baked board's stools sit on its local z sides, so v runs along
  // local z (sin rot, cos rot) and u along local x — copying the TT table
  // frame (length on local x) put the players on the stool-less sides
  // with the stools flanking them. Screen right runs along +u here.
  function frame(bd) {
    const c = Math.cos(bd.rot), s = Math.sin(bd.rot);
    return {
      ...bd,
      at: (u, v) => [bd.x + u * c + v * s, bd.z - u * s + v * c],
      toUV: (x, z) => {
        const dx = x - bd.x, dz = z - bd.z;
        return [dx * c - dz * s, dx * s + dz * c];
      },
      facing: Math.atan2(-s, -c),
    };
  }

  const onBoard = kind => discs.filter(d => d.on && d.kind === kind).length;
  const queenOn = () => discs[0].on;

  function objective() {
    if (phase === 'idle') return;
    const queenNote = queenBanked ? ' · queen banked'
      : queenBy ? ` · queen awaiting cover (${queenBy === 'player' ? 'you' : opp?.name?.split(' ')[0] ?? 'them'})`
      : queenOn() ? ' · queen on' : '';
    const meter = phase === 'charging'
      ? `<br>Power ${'▓'.repeat(Math.round(power * 14))}${'░'.repeat(14 - Math.round(power * 14))}` : '';
    api.setObjective(`<b>CARROM</b> you ${scoreP} — ${scoreO} ${opp?.name?.split(' ')[0] ?? ''}` +
      ` · white ${onBoard('white')} · black ${onBoard('black')}${queenNote}` +
      (last ? `<br>${last}` : '') + meter +
      `<br><small>${turn === 'player'
        ? (touchMode() ? 'Stick side aims · stick up/down slides striker · tap Interact to charge, tap again to flick'
          : 'A/D aim · W/S slide striker · F charge, F flick · E walk off')
        : `${opp?.name?.split(' ')[0] ?? 'Opponent'} to play…`}</small>`);
  }

  function nearest() {
    if (phase !== 'idle' || player.vehicle || player.flying || player.seat || busy()) return null;
    let best = null, bd = 2.4 * 2.4;
    for (const b of boards) {
      if (Math.abs(player.pos.y - b.y) > 1.8) continue; // same floor only
      const d = (player.pos.x - b.x) ** 2 + (player.pos.z - b.z) ** 2;
      if (d < bd) { bd = d; best = b; }
    }
    return best ? { dist: Math.sqrt(bd), board: best } : null;
  }

  function pickOpponent(bd) {
    for (const [radius, sameFloor] of [[40, true], [60, false]]) {
      let best = null, bd2 = radius * radius;
      for (const p of crowd?.list ?? []) {
        if (p === crowd.follower || p.down || p.vendor || p.queue || p.engaged || p.poseKind ||
          p.following || p.lunch || p.date || p.zombie || p.life || p.story || p.adda || p.badminton || p.tt || p.carrom ||
          p.mode === 'sit' || p.asleep) continue;
        if (sameFloor && Math.abs(p.y - bd.y) > 2.5) continue;
        const d = (p.x - bd.x) ** 2 + (p.z - bd.z) ** 2;
        if (d < bd2) { bd2 = d; best = p; }
      }
      if (best) return best;
    }
    return null;
  }

  function placeOpp(u, v) {
    if (!opp || !board) return;
    const [x, z] = board.at(u, v);
    opp.x = x; opp.z = z; opp.y = board.y;
    opp.facing = Math.atan2(player.pos.x - x, player.pos.z - z);
  }

  function rack() {
    // Queen centre, inner ring of 6, outer ring of 12, colours alternating.
    const spots = [{ u: 0, v: 0 }];
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      spots.push({ u: Math.cos(a) * 0.042, v: Math.sin(a) * 0.042 });
    }
    for (let i = 0; i < 12; i++) {
      const a = (i + 0.5) / 12 * Math.PI * 2;
      spots.push({ u: Math.cos(a) * 0.084, v: Math.sin(a) * 0.084 });
    }
    discs.forEach((d, i) => {
      d.u = spots[i].u; d.v = spots[i].v; d.vu = 0; d.vv = 0; d.on = true; d.mesh.visible = true;
    });
  }

  function syncDiscs() {
    if (!board) return;
    for (const d of [...discs, striker]) {
      if (!d.on) { d.mesh.visible = false; continue; }
      const [x, z] = board.at(d.u, d.v);
      d.mesh.position.set(x, board.y + TOP + 0.005, z);
      d.mesh.visible = true;
    }
  }

  function start() {
    if (phase !== 'idle' || player.vehicle || player.flying || player.seat) return false;
    if (busy()) { say('Finish what you are doing first — the board can wait.'); return false; }
    const near = nearest();
    if (!near) return false;
    board = frame(near.board);
    opp = pickOpponent(board);
    if (!opp) { say('Nobody around for a game — carrom needs an opponent.'); board = null; return false; }
    markings.position.set(board.x, board.y + TOP, board.z);
    markings.rotation.y = board.rot;
    markings.visible = true;
    oppPrev = { mode: opp.mode, homeMode: opp.homeMode };
    opp.engaged = true; opp.carrom = true; opp.carromFlickT = 0;
    opp.goto = null; opp.path = null; opp.mode = 'stand'; opp.speed = 0; opp.wait = 0;
    api.setMarker(null);
    scoreP = 0; scoreO = 0; shots = 0; last = '';
    queenBy = null; queenBanked = false; queenBankedBy = null; turn = 'player';
    player.held = 'carrom';
    rack();
    striker.u = 0; striker.v = BASE_V; striker.vu = 0; striker.vv = 0; striker.on = true;
    aim = 0; power = 0;
    const [px, pz] = board.at(0, 1.3);
    player.place(px, pz, board.facing + Math.PI, board.y + 1.2);
    player.facing = board.facing;
    placeOpp(0, -1.3);
    prevPX = player.pos.x; prevPZ = player.pos.z;
    syncDiscs();
    phase = 'aim';
    banner('CARROM', `You are white vs ${opp.name}`, 'Queen is 3 — cover her with your next coin');
    dialogue(opp.name, touchMode() ? 'You break. Stick aims, tap to charge, tap again to flick. Queen needs a cover, remember.'
      : 'You break. A and D aim, W and S slide the striker, F charges and flicks. Queen needs a cover, remember.', 4.5);
    objective();
    return true;
  }

  // Aim direction in board space for whoever is shooting.
  function aimDir(who) {
    const across = who === 'player' ? -1 : 1; // toward the far side
    return [Math.sin(aim), across * Math.cos(aim)];
  }

  function updateGuide() {
    if (!board || turn !== 'player' || (phase !== 'aim' && phase !== 'charging')) {
      guide.visible = false; ghost.visible = false; return;
    }
    const [du, dv] = aimDir('player');
    let dist = 1.2;
    // First disc contact along the ray.
    for (const d of discs) {
      if (!d.on) continue;
      const ru = d.u - striker.u, rv = d.v - striker.v;
      const along = ru * du + rv * dv;
      if (along <= 0) continue;
      const perp = Math.abs(ru * dv - rv * du);
      const rr = STRIKER_R + COIN_R;
      if (perp < rr) dist = Math.min(dist, along - Math.sqrt(rr * rr - perp * perp));
    }
    // Cushion distance.
    for (const [o, d] of [[striker.u, du], [striker.v, dv]]) {
      if (Math.abs(d) < 1e-6) continue;
      const tHit = ((d > 0 ? HALF - STRIKER_R : -HALF + STRIKER_R) - o) / d;
      if (tHit > 0) dist = Math.min(dist, tHit);
    }
    const [x0, z0] = board.at(striker.u, striker.v);
    const [x1, z1] = board.at(striker.u + du * dist, striker.v + dv * dist);
    const pos = guideGeo.attributes.position;
    pos.setXYZ(0, x0, board.y + TOP + 0.012, z0);
    pos.setXYZ(1, x1, board.y + TOP + 0.012, z1);
    pos.needsUpdate = true;
    guide.visible = true;
    ghost.position.set(x1, board.y + TOP + 0.012, z1);
    ghost.visible = true;
  }

  /** F / Space / tap: start the power meter, then flick. */
  function press() {
    if (api.panelOpen || (getMode && getMode() !== 'play') || !board) return false;
    if (turn !== 'player') return false;
    if (phase === 'aim') { phase = 'charging'; power = 0; powerDir = 1; objective(); return true; }
    if (phase === 'charging') { flick('player', power); return true; }
    return false;
  }

  function flick(who, p) {
    const [du, dv] = aimDir(who);
    const speed = 0.55 + p * 2.35;
    striker.vu = du * speed; striker.vv = dv * speed;
    pocketed = []; strikerFouled = false;
    shots++;
    phase = 'rolling'; rollT = 0; physAcc = 0;
    guide.visible = false; ghost.visible = false;
    if (who === 'player') player.act?.('flick', 0.4);
    else if (opp) opp.carromFlickT = 0.4;
    sound?.blip?.('ui');
    objective();
  }

  // Fixed-step disc physics: friction, cushions, elastic coin collisions,
  // corner pockets. 240 Hz so a huge frame step cannot tunnel a coin
  // through a cushion or past a pocket.
  function stepPhysics(dt) {
    const all = [striker, ...discs].filter(d => d.on);
    for (const d of all) {
      const sp = Math.hypot(d.vu, d.vv);
      if (sp > 0) {
        const ns = Math.max(0, sp - FRICTION * dt);
        d.vu *= ns / sp; d.vv *= ns / sp;
        if (ns < 0.015) { d.vu = 0; d.vv = 0; }
      }
      d.u += d.vu * dt; d.v += d.vv * dt;
      // Pockets first: a disc centre inside the capture radius drops.
      let dropped = false;
      for (const pu of [-HALF, HALF]) for (const pv of [-HALF, HALF]) {
        if (Math.hypot(d.u - pu, d.v - pv) < POCKET_R) { dropped = true; break; }
      }
      if (dropped) {
        d.on = false; d.vu = 0; d.vv = 0; d.mesh.visible = false;
        if (d.kind === 'striker') strikerFouled = true;
        else pocketed.push(d.kind);
        sound?.blip?.('cash');
        continue;
      }
      // Cushions.
      const lim = HALF - d.r + 0.012;
      if (d.u < -lim) { d.u = -lim; d.vu = Math.abs(d.vu) * 0.55; }
      if (d.u > lim) { d.u = lim; d.vu = -Math.abs(d.vu) * 0.55; }
      if (d.v < -lim) { d.v = -lim; d.vv = Math.abs(d.vv) * 0.55; }
      if (d.v > lim) { d.v = lim; d.vv = -Math.abs(d.vv) * 0.55; }
    }
    // Coin collisions (impulse along the contact normal, restitution .92).
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j];
      if (!a.on || !b.on) continue;
      const du = b.u - a.u, dv = b.v - a.v;
      const rr = a.r + b.r, d2 = du * du + dv * dv;
      if (d2 >= rr * rr || d2 === 0) continue;
      const d = Math.sqrt(d2), nu = du / d, nv = dv / d;
      const overlap = (rr - d) / 2;
      a.u -= nu * overlap; a.v -= nv * overlap;
      b.u += nu * overlap; b.v += nv * overlap;
      const rel = (b.vu - a.vu) * nu + (b.vv - a.vv) * nv;
      if (rel >= 0) continue;
      const impulse = -(1 + 0.92) * rel / (1 / a.m + 1 / b.m);
      a.vu -= impulse / a.m * nu; a.vv -= impulse / a.m * nv;
      b.vu += impulse / b.m * nu; b.vv += impulse / b.m * nv;
      sound?.blip?.('ui');
    }
  }

  function queenReturn() {
    const q = discs[0];
    // Centre, or the nearest free spot on a small spiral if occupied.
    for (let ring = 0; ring < 6; ring++) {
      const spots = ring === 0 ? [[0, 0]]
        : Array.from({ length: 8 }, (_, i) => {
          const a = i / 8 * Math.PI * 2;
          return [Math.cos(a) * ring * 0.045, Math.sin(a) * ring * 0.045];
        });
      for (const [u, v] of spots) {
        if (discs.every(d => d === q || !d.on || Math.hypot(d.u - u, d.v - v) > COIN_R * 2.1) &&
            Math.hypot(striker.u - u, striker.v - v) > STRIKER_R + COIN_R) {
          q.u = u; q.v = v; q.vu = 0; q.vv = 0; q.on = true; q.mesh.visible = true;
          return;
        }
      }
    }
    q.u = 0; q.v = 0; q.on = true; q.mesh.visible = true;
  }

  function resolveShot() {
    const who = turn, own = who === 'player' ? 'white' : 'black';
    const theirs = who === 'player' ? 'black' : 'white';
    const ownIn = pocketed.filter(k => k === own).length;
    const theirIn = pocketed.filter(k => k === theirs).length;
    const queenIn = pocketed.includes('queen');
    if (who === 'player') { scoreP += ownIn; scoreO += theirIn; }
    else { scoreO += ownIn; scoreP += theirIn; }
    const notes = [];
    let keepTurn = ownIn > 0;
    if (queenIn && strikerFouled) {
      // A foul shot banks nothing: the queen returns instead of counting
      // as covered, and she does not stay pending across the next shot.
      queenBy = null; queenReturn(); keepTurn = false;
      notes.push('Queen down on a foul — she goes back to the centre.');
    } else if (queenIn) {
      if (ownIn > 0) { // covered on the same shot
        queenBanked = true; queenBankedBy = who;
        if (who === 'player') scoreP += 3; else scoreO += 3;
        notes.push('Queen pocketed and covered — +3!');
      } else {
        queenBy = who; keepTurn = true;
        notes.push('Queen down! Cover her with your next coin.');
      }
    } else if (queenBy === who) {
      if (ownIn > 0 && !strikerFouled) {
        queenBanked = true; queenBankedBy = who; queenBy = null;
        if (who === 'player') scoreP += 3; else scoreO += 3;
        notes.push('Queen covered — +3 banked.');
      } else {
        queenBy = null; queenReturn(); keepTurn = false;
        notes.push('No cover — the queen goes back to the centre.');
      }
    }
    if (ownIn) notes.push(who === 'player' ? `White down ×${ownIn} — shoot again.` : `Black down ×${ownIn} — they shoot again.`);
    if (theirIn) notes.push(who === 'player' ? `That was their black ×${theirIn} — point to them.` : `They pocketed your white ×${theirIn} — point to you.`);
    if (strikerFouled) {
      if (who === 'player') scoreP = Math.max(0, scoreP - 1);
      else scoreO = Math.max(0, scoreO - 1);
      keepTurn = false;
      notes.push(who === 'player' ? 'Striker pocketed — foul, -1.' : 'They pocketed the striker — foul, -1 to them.');
    }
    if (!notes.length) notes.push(who === 'player' ? 'No coin — their turn.' : 'No coin — your turn.');
    last = notes.join(' ');
    crowd?.reactNear?.(board.x, board.z, 20, ownIn || queenIn ? 'cheer' : 'shrug', 4);

    const cleared = onBoard('white') === 0 || onBoard('black') === 0;
    if (cleared || shots >= MAX_SHOTS) return finish(cleared ? 'A colour is cleared — board over.' : 'Forty shots — board over.');
    if (!keepTurn) turn = who === 'player' ? 'opp' : 'player';
    setupTurn();
  }

  function setupTurn() {
    aim = 0; power = 0;
    striker.u = Math.max(-BASE_U, Math.min(BASE_U, striker.u));
    striker.v = turn === 'player' ? BASE_V : -BASE_V;
    striker.vu = 0; striker.vv = 0; striker.on = true;
    // A coin resting on the baseline spot gets nudged off it.
    for (const d of discs) {
      if (d.on && Math.hypot(d.u - striker.u, d.v - striker.v) < STRIKER_R + COIN_R + 0.004) {
        d.v += turn === 'player' ? -0.055 : 0.055;
      }
    }
    syncDiscs();
    if (turn === 'player') { phase = 'aim'; }
    else { phase = 'oppWait'; t = 1.1; }
    objective();
  }

  // Opponent shot choice: best ghost-ball line to a pocket for a black
  // coin (or the queen when she can still be covered), with human error.
  function oppShot() {
    const targets = discs.filter(d => d.on && (d.kind === 'black' ||
      (d.kind === 'queen' && !queenBy && onBoard('black') >= 2)));
    let best = null;
    for (const coin of targets) {
      for (const pu of [-HALF, HALF]) for (const pv of [-HALF, HALF]) {
        const du = pu - coin.u, dv = pv - coin.v, dl = Math.hypot(du, dv);
        const gu = coin.u - du / dl * (STRIKER_R + COIN_R);
        const gv = coin.v - dv / dl * (STRIKER_R + COIN_R);
        if (gv < -BASE_V + 0.08) continue; // ghost behind the baseline: no legal line
        // Striker spot where the pocket->ghost line meets the baseline.
        const su = gu + (gu - pu) / (gv - pv) * (-BASE_V - gv);
        if (Math.abs(su) > BASE_U + 0.04) continue;
        const dist = Math.hypot(gu - su, gv + BASE_V) + dl;
        const cut = Math.abs(Math.atan2(gu - su, -(gv + BASE_V)));
        // A coin sitting on either leg of the shot blocks it.
        let blocked = 0;
        for (const o of discs) {
          if (!o.on || o === coin) continue;
          for (const [ax, ay, bx, by] of [[su, -BASE_V, gu, gv], [coin.u, coin.v, pu, pv]]) {
            const abx = bx - ax, aby = by - ay, len2 = abx * abx + aby * aby;
            const tt = Math.max(0, Math.min(1, ((o.u - ax) * abx + (o.v - ay) * aby) / len2));
            if (Math.hypot(o.u - (ax + abx * tt), o.v - (ay + aby * tt)) < 0.042) blocked += 0.45;
          }
        }
        const score = dist + cut * 0.35 + blocked + (coin.kind === 'queen' ? -0.12 : 0);
        if (!best || score < best.score) best = { score, su, gu, gv, dist };
      }
    }
    if (!best) { // nothing on: roll into the pack and hope
      striker.u = 0;
      aim = (Math.random() - 0.5) * 0.2;
      flick('opp', 0.75);
      return;
    }
    striker.u = Math.max(-BASE_U, Math.min(BASE_U, best.su));
    // Aim from the baseline spot at the ghost point (+ error). Opponent
    // shoots toward +v, so aim is measured from that axis.
    aim = Math.atan2(best.gu - striker.u, best.gv + BASE_V) + (Math.random() - 0.5) * 0.035;
    const speed = Math.min(2.75, Math.max(0.95, Math.sqrt(2 * FRICTION * (best.dist + 0.35)) * 1.12));
    flick('opp', (speed - 0.55) / 2.35);
  }

  function finish(why) {
    last = why;
    const won = scoreP > scoreO, drew = scoreP === scoreO;
    const rec = state.carrom ?? (state.carrom = { boards: 0, wins: 0, queens: 0 });
    rec.boards++; if (won) rec.wins++;
    if (queenBankedBy === 'player') rec.queens = (rec.queens ?? 0) + 1;
    if (!player.creative) {
      state.energy = Math.max(0, state.energy - 3);
      state.thirst = Math.max(0, state.thirst - 3);
    }
    save();
    banner(won ? 'BOARD WON' : drew ? 'BOARD DRAWN' : 'BOARD LOST',
      `${scoreP} — ${scoreO} vs ${opp?.name ?? ''}`,
      `Wins ${rec.wins}/${rec.boards}${queenBanked ? ' · queen banked' : ''}`, 4.5);
    dialogue(opp?.name ?? 'Opponent', won ? 'Clean board. The queen cover killed me.' : drew ? 'Dead level. One more board?' : 'Good board — watch that striker foul.', 4);
    api.earn(won ? 70 + (scoreP - scoreO) * 6 : drew ? 30 : 15, 'Carrom board');
    api.gainXp(won ? 36 + scoreP * 2 : 14 + scoreP * 2, 'carrom');
    phase = 'done'; t = 3.0;
    objective();
  }

  function quit(why) {
    if (phase === 'idle') return false;
    phase = 'idle';
    for (const d of [...discs, striker]) { d.on = false; d.mesh.visible = false; }
    guide.visible = false; ghost.visible = false; markings.visible = false;
    if (player.held === 'carrom') player.held = null;
    if (opp) {
      opp.engaged = false; opp.carrom = false; opp.carromFlickT = 0; opp.speed = 0;
      if (opp.home && Math.hypot(opp.home.x - opp.x, opp.home.z - opp.z) < 32) {
        opp.goto = { x: opp.home.x, z: opp.home.z, facing: opp.home.facing, speed: 2.0, hold: 0 };
        opp.restoreMode = oppPrev?.homeMode ?? 'stand';
      } else { opp.mode = 'walk'; opp.path = null; opp.wait = 0.5; }
      opp = null; oppPrev = null;
    }
    board = null;
    api.setObjective(null);
    if (why) say(why);
    return true;
  }

  function update(dt, mode) {
    if (phase === 'idle') return;
    if (mode !== 'play' || api.panelOpen) return; // phone/pause freezes the board
    if (player.vehicle || player.flying || player.seat) { quit('You left the board mid-game.'); return; }
    if (busy()) { quit('Board cut short — something came up.'); return; }
    if (Math.hypot(player.pos.x - prevPX, player.pos.z - prevPZ) > 3.2) {
      quit('You left the board — game over.'); return;
    }
    // Camera over the player's shoulder, looking down the board; the
    // player leans along with the striker, opponent mirrors across.
    player.yaw = board.facing + Math.PI; player.pitch = 1.0; player.dist = 3.2;
    player.lastLook = player.time;
    const leanU = (turn === 'player' ? striker.u : 0) * 0.7;
    const [px, pz] = board.at(leanU, 1.3);
    player.pos.x = px; player.pos.z = pz;
    player.facing = board.facing;
    placeOpp((turn === 'opp' ? striker.u : 0) * 0.7, -1.3);
    prevPX = player.pos.x; prevPZ = player.pos.z;
    hudT -= dt;
    if (hudT <= 0) { hudT = 0.25; objective(); }

    if (phase === 'aim' || phase === 'charging') {
      const k = player.keys;
      const st = player.stick ?? { x: 0, y: 0 };
      // Screen right is +u: D swings the aim right (aim increases).
      const aimIn = ((k.has('KeyD') || k.has('ArrowRight')) ? 1 : 0) - ((k.has('KeyA') || k.has('ArrowLeft')) ? 1 : 0)
        + (Math.abs(st.x) > 0.25 ? st.x : 0);
      aim = Math.max(-1.15, Math.min(1.15, aim + aimIn * 0.55 * dt));
      // W slides the striker toward screen right (+u), S toward screen left;
      // stick up is W, stick down is S.
      const slideIn = ((k.has('KeyW') || k.has('ArrowUp')) ? 1 : 0) - ((k.has('KeyS') || k.has('ArrowDown')) ? 1 : 0)
        - (Math.abs(st.y) > 0.25 ? st.y : 0);
      striker.u = Math.max(-BASE_U, Math.min(BASE_U, striker.u + slideIn * 0.32 * dt));
      if (phase === 'charging') {
        power += powerDir * dt / 1.15;
        if (power >= 1) { power = 1; powerDir = -1; }
        if (power <= 0) { power = 0; powerDir = 1; }
        objective();
      }
      syncDiscs(); updateGuide();
      return;
    }
    if (phase === 'oppWait') {
      syncDiscs();
      if ((t -= dt) <= 0) oppShot();
      return;
    }
    if (phase === 'rolling') {
      rollT += dt;
      physAcc += Math.min(dt, 0.1);
      const step = 1 / 240;
      while (physAcc >= step) { stepPhysics(step); physAcc -= step; }
      syncDiscs();
      const moving = [striker, ...discs].some(d => d.on && (d.vu !== 0 || d.vv !== 0));
      if (!moving || rollT > 7) {
        for (const d of [striker, ...discs]) { d.vu = 0; d.vv = 0; }
        resolveShot();
      }
      return;
    }
    if (phase === 'done' && (t -= dt) <= 0) quit();
  }

  // Space flicks like F; it is jump everywhere else. F is routed by main.
  addEventListener('keydown', e => {
    if (phase !== 'idle' && e.code === 'Space' && !e.repeat) { e.preventDefault(); press(); }
  });

  return {
    get active() { return phase !== 'idle'; },
    get phase() { return phase; },
    get score() {
      return { player: scoreP, opp: scoreO, turn, shots, last,
        white: onBoard('white'), black: onBoard('black'),
        queen: queenBanked ? 'banked' : queenBy ? `pending-${queenBy}` : queenOn() ? 'on' : 'gone',
        opponent: opp?.name ?? null };
    },
    // Probe hooks: striker/aim/power and every coin, so a check can line
    // up a real shot through A/D/W/S/F input only.
    get aimState() { return { aim, power, strikerU: striker.u, strikerV: striker.v, turn, phase }; },
    get coins() {
      return discs.filter(d => d.on).map(d => ({ kind: d.kind, u: d.u, v: d.v }));
    },
    // Live discs, so a check can stage a board position (queen/cover/foul
    // geometry) and then play the shot through real input only.
    get discs() { return discs; },
    get board() { return board ? { x: board.x, z: board.z, rot: board.rot, y: board.y, at: board.at, toUV: board.toUV } : null; },
    boards,
    // Where a companion watches from: beside the board, not behind the player.
    sideline() {
      if (!board) return null;
      const [x, z] = board.at(1.15, 0);
      return { x, z, y: board.y };
    },
    nearest, start, press, quit, update,
  };
}
