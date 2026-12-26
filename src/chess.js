import * as THREE from 'three';
import { clamp, dayKeyOf, hash, holdDays, savedCount, savedDay } from './util.js';
import { busyWorld, greetingLane, outbid, solidsClearOfPlayer } from './interplay.js';
import { clearSpot, ring, stallsSoFar } from './world/spot.js';

// The Chess Corner (run 141, god mandate) — every afternoon at three,
// Murthy uncle unfolds his board on the stone table by the plaza,
// sets the pieces with the care of a man laying a table for guests,
// and waits. Somebody always comes: a first-year who thinks speed is
// a strategy, a final-year playing like the placement interview, a
// professor who loses beautifully on purpose. The kibitzers lean in
// and are always, always wrong in the most helpful way. By seven the
// light goes, the king is laid down gently, and the corner is just a
// stone table again until tomorrow.

export const CHESS_COST = 20;
const CORNER_TALK = [
  'Murthy uncle sets the pieces without looking at the board. "Sixty-four squares," he says. "More honesty than most meetings. The knight never pretends to be a bishop."',
  '"Everyone wants to sacrifice the queen," he says. "Romance. First learn to sacrifice a pawn and mean it. Small losses, chosen well, are the whole of life."',
  'A first-year plays fast and loses faster. Murthy uncle resets the board for him, unhurried. "Speed is a strategy," he says, "for running. Sit. The board is patient. Borrow some."',
  '"My father taught me on a board drawn in chalk," he says. "Rain took the board twice a year. So we learned the positions by heart. What you love, you carry."',
  'The kibitzers groan at a move. Murthy uncle smiles into his tea. "The crowd sees the move you should have made. Only the player sees the clock. Be kind to players."',
  '"Exams week, the board fills," he says. "Nobody studies better than a student avoiding study with both hands. I provide the respectable avoidance."',
  'He keeps a notebook of every game, one line each. "Not the moves," he says. "The weather of the person. Nervous. Brave. Homesick. The moves I forget on purpose."',
  '"A draw is not nothing," he says, offering his hand. "Two people agreeing the day is bigger than both of them. There are worse endings. Most endings."',
  'Someone asks if he ever plays to win. "I play to be invited back tomorrow," Murthy uncle says. "Winning is a small country. The corner is bigger."',
  'At seven he lays the king down gently, like putting a child to sleep. "Tomorrow," he says, "the position will be new and the tea will be the same. That is the correct ratio."',
];

export function sanitizeChess(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return { games: savedCount(r.games), kibits: savedCount(r.kibits),
    talks: savedCount(r.talks), lastGame: savedDay(r.lastGame),
    lastKibit: savedDay(r.lastKibit), lastTalk: savedDay(r.lastTalk) };
}

export function createChess(deps) {
  const { scene, world, spatial, player, api, state, save, say, spend,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const todayKey = () => today?.() ?? dayKeyOf();
  const hour = () => getHour?.() ?? 16.5;
  const openHours = () => { const h = hour(); return h >= 15 && h < 19; };
  const S = () => {
    const st = (state.chess ??= sanitizeChess(null));
    holdDays(st, todayKey(), 'lastGame', 'lastKibit', 'lastTalk');
    return st;
  };
  const busy = () => api.panelOpen || busyWorld(api);
  const spentAll = () => { const s = S(), t = todayKey();
    return s.lastGame === t && s.lastKibit === t && s.lastTalk === t; };
  const talkToday = () => CORNER_TALK[hash(todayKey()) % CORNER_TALK.length];

  const home = place('Plaza') ?? place('PES Lawn') ?? place('Campus Entrance');
  const apart = [...stallsSoFar(api),
    api.paper?.at, api.puri?.at, api.flower?.at, api.parrot?.at, api.watchman?.at,
    api.ghost?.at, api.adda?.at, api.street?.at, api.lake?.at, api.muse?.corner];
  const spot = home && clearSpot({ world, spatial }, home.x - 14, home.z + 10,
    { feet: [...ring(3.2), [-1.7, -0.8], [1.5, 1.2], [0, -1.1], [0, 0], [-1.1, 0.9], [1.2, -0.6]], apart });
  const at = spot ? { ...spot, name: 'The Chess Corner' } : null;

  let group = null; const figures = [];
  const solidSpecs = []; let solidHandles = [];
  if (at) {
    group = new THREE.Group(); group.name = 'chess-corner';
    const mat = c => new THREE.MeshLambertMaterial({ color: c });
    const box = (w, h, d, c, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
      m.position.set(x, y, z); m.castShadow = true; group.add(m); return m;
    };
    // The stone table, board chequered in two tones, pieces mid-game.
    box(1.5, 0.1, 1.5, '#8d8578', 0, 0.72, 0);
    box(0.5, 0.68, 0.5, '#7a7264', 0, 0.34, 0);
    solidSpecs.push([0, 0, 0.95, 0.8]);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++)
      box(0.11, 0.02, 0.11, (i + j) % 2 ? '#5a4030' : '#e6dcc4',
        -0.385 + i * 0.11, 0.78, -0.385 + j * 0.11);
    for (const [px, pz, c, h] of [[-0.3, -0.3, '#efe6d0', 0.16], [0.05, -0.18, '#efe6d0', 0.12],
      [0.28, 0.1, '#2e2620', 0.16], [-0.08, 0.3, '#2e2620', 0.11], [0.18, -0.35, '#efe6d0', 0.1],
      [-0.35, 0.15, '#2e2620', 0.1]]) {
      const piece = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.042, h, 8), mat(c));
      piece.position.set(px, 0.79 + h / 2, pz); piece.castShadow = true; group.add(piece);
    }
    // Two stools for the players, a bench for the kibitzers.
    for (const [sx, sz] of [[0, -1.1], [0, 1.1]]) {
      const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.46, 10), mat('#8a6a48'));
      stool.position.set(sx, 0.23, sz); stool.castShadow = true; group.add(stool);
      solidSpecs.push([sx, sz, 0.32, 0.46]);
    }
    box(1.8, 0.09, 0.42, '#9a7a54', 1.5, 0.45, 1.2);
    box(0.12, 0.42, 0.36, '#7a5c3e', 0.85, 0.21, 1.2);
    box(0.12, 0.42, 0.36, '#7a5c3e', 2.15, 0.21, 1.2);
    solidSpecs.push([1.5, 1.2, 0.95, 0.5]);
    // Sign on its post, the notebook, a flask of tea going round.
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.4, 8), mat('#4a3a28'));
    pole.position.set(-1.7, 1.2, -0.8); pole.castShadow = true; group.add(pole);
    solidSpecs.push([-1.7, -0.8, 0.15, 2.4]);
    const sign = box(1.5, 0.5, 0.06, '#3a5a3a', -1.7, 2.1, -0.8); sign.rotation.y = 0.4;
    box(0.34, 0.05, 0.26, '#b84a2a', -1.1, 0.03, 0.9); // the notebook, one line a game
    const flask = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.3, 10), mat('#3a6a8c'));
    flask.position.set(1.2, 0.15, -0.6); group.add(flask);
    const figure = (x, z, colour, face) => {
      const g = new THREE.Group();
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.24, 0.72, 8), mat(colour));
      torso.position.y = 1.02; torso.castShadow = true; g.add(torso);
      const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.68, 8), mat(colour));
      legs.position.y = 0.34; g.add(legs);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), mat('#6b4630'));
      head.position.y = 1.58; g.add(head);
      g.position.set(x, 0, z); g.rotation.y = face;
      group.add(g); return g;
    };
    const murthy = figure(0, -1.55, '#e8e0cc', 0);
    murthy.userData.phase = 0; figures.push(murthy);
    solidSpecs.push([0, -1.55, 0.36, 1.75]);
    const student = figure(-1.6, 1.3, '#7a3a4a', 2.4);
    student.userData.phase = 1.7; figures.push(student);
    solidSpecs.push([-1.6, 1.3, 0.34, 1.75]);
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
  }
  S();

  let cd = 0, seenDay = '', refuseCd = 0, panelDay = '';
  let seenState = state.chess, swayT = Math.random() * 10;
  function syncTimeline() {
    if (state.chess === seenState) return false;
    seenState = state.chess;
    cd = 0; seenDay = ''; refuseCd = 0; panelDay = '';
    S();
    if (api.panelKind === 'chess') closePanel();
    return true;
  }
  const ch = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  function nearest() {
    if (!at || cd > 0 || !openHours() || busy() || spentAll() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.8 && Math.abs(at.y - player.pos.y) < 3)) return null;
    return outbid(api, 'chess', d) ? null : { d, kind: 'chess' };
  }

  function open() {
    syncTimeline();
    const s = S(), t = todayKey();
    panelDay = t;
    openPanel('chess', `
      <h3>The Chess Corner</h3>
      <p class="gp-sub">Murthy uncle's board · positions played ${s.games} · kibitzed ${s.kibits} · corner talks ${s.talks}</p>
      <p class="gp-note">A stone table by the plaza, three till seven: a first-year who thinks speed is a strategy, a professor losing beautifully on purpose, kibitzers wrong in the most helpful way. By seven the king is laid down gently.</p>
      <button data-act="ch-game"><span>Play today's position (₹${CHESS_COST})${s.lastGame === t ? ' — played today' : ''}</span><small>1</small></button>
      <button data-act="ch-kibit"><span>Kibitz and set the pieces${s.lastKibit === t ? ' — kibitzed today' : ''}</span><small>2</small></button>
      <button data-act="ch-talk"><span>Hear the corner talk${s.lastTalk === t ? ' — heard today' : ''}</span><small>3</small></button>
      <button data-act="ch-leave-panel"><span>Leave the corner to it</span><small>Esc</small></button>`, act);
    return true;
  }

  function worldMovedOn() {
    const far = !at || Math.hypot(at.x - player.pos.x, at.z - player.pos.z) > 7 ||
      Math.abs(at.y - player.pos.y) > 3.5;
    return busyWorld(api) || far || !openHours() ||
      player.vehicle || player.flying || player.seat || player.swimming;
  }

  function refuseSay(msg) { if (refuseCd > 0) return; refuseCd = 4; say(msg); }

  function guard() {
    if (panelDay && panelDay !== todayKey()) {
      say('The king has been laid down gently and the corner is just a stone table again. Murthy uncle returns at three; the position will be new and the tea the same.');
      cd = 6; closePanel(); return false;
    }
    if (worldMovedOn()) {
      say('Murthy uncle holds a knight mid-air, waiting. "The board is patient, beta. Come back when you can sit still for one position."');
      cd = 6; closePanel(); return false;
    }
    if (api.rewardsOff?.()) {
      say('Murthy uncle sets the pieces for whoever comes next. (Rewards paused — nothing marked; the corner respects the house rules.)');
      cd = 6; closePanel(); return false;
    }
    return true;
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true;
    if (api.panelKind !== 'chess') return false;
    const s = S(), t = todayKey();
    if (a === 'ch-leave-panel') { cd = 6; closePanel(); return true; }
    const kind = a === 'ch-game' ? 'game' : a === 'ch-kibit' ? 'kibit'
      : a === 'ch-talk' ? 'talk' : null;
    if (!kind) return false;
    if (!guard()) return true;
    const stamp = kind === 'game' ? 'lastGame' : kind === 'kibit' ? 'lastKibit' : 'lastTalk';
    if (s[stamp] === t) {
      refuseSay(kind === 'game' ? 'You have played today\'s position. "Tomorrow the position will be new," Murthy uncle says. "The tea will be the same. Correct ratio."'
        : kind === 'kibit' ? 'You have kibitzed today, wrong in the most helpful way. The bench is proud of you.'
        : 'You have heard today\'s corner talk. The notebook has your weather in it already.');
      return true;
    }
    const cost = kind === 'game' ? CHESS_COST : 0;
    if (cost && !(spend ?? api.spend)?.(cost)) {
      refuseSay(`That is ₹${cost} for the tea fund and your pockets are echoing. Murthy uncle pours you a cup anyway. "Sit. Watching is also a move."`);
      return true;
    }
    if (kind === 'game') {
      s.games++; s.lastGame = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      state.energy = clamp((+state.energy || 0) + 6, 0, 100);
      say('You sit across from Murthy uncle and the plaza goes quiet in the particular way of a held breath. You sacrifice a pawn and mean it; he nods like a man whose student has finally read the question. Whatever the result, the notebook gets one line: your weather today, brave.');
      sound?.blip?.('cash');
    } else if (kind === 'kibit') {
      s.kibits++; s.lastKibit = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say('From the kibitzers\' bench you see the move three seconds too late, like everybody honest. Between games you set the pieces, kings on their colours, knights facing in, while Murthy uncle writes one line in the notebook and refuses, smiling, to say whose weather it is.');
      sound?.blip?.('ok');
    } else {
      s.talks++; s.lastTalk = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say(talkToday());
      sound?.blip?.('ok');
    }
    api.gainXp(kind === 'game' ? 5 : 4, 'The Chess Corner');
    if (state.muse?.met) api.muse?.hearChess?.();
    cd = 6; save(); closePanel(); return true;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (api.panelKind === 'chess') {
      const a = ['ch-game', 'ch-kibit', 'ch-talk'][['Digit1', 'Digit2', 'Digit3'].indexOf(e.code)];
      if (a) act(a);
    }
  });

  api.onPanelClose?.(kind => {
    if (kind === 'chess') cd = Math.max(cd, 6);
  });

  function diaryHtml() {
    syncTimeline();
    const s = S(), t = todayKey();
    const left = [s.lastGame === t ? null : "play today's position",
      s.lastKibit === t ? null : 'kibitz and set the pieces',
      s.lastTalk === t ? null : 'hear the corner talk'].filter(Boolean);
    const now = api.zombie?.active
      ? 'The board stays folded while the outbreak lasts — even the corner has limits.'
      : !openHours()
      ? `The corner is just a stone table till three ${hour() < 15 ? 'this afternoon' : 'tomorrow afternoon'}.`
      : spentAll() ? 'Nothing left the corner can do for you this afternoon. Murthy uncle would call that a complete afternoon.'
      : busyWorld(api)
      ? 'Murthy uncle is setting the pieces by the plaza, but your afternoon is spoken for — finish what you are in the middle of first.'
      : `It is open now — ${left.join(', ')} still on offer.`;
    return `<p class="gp-note"><b>The Chess Corner</b> — Murthy uncle's board by the plaza: sixty-four squares of honesty, three till seven. Positions ${s.games}, kibitzed ${s.kibits}, talks ${s.talks}. ${now}</p>`;
  }

  return Object.assign(ch, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = todayKey();
      if (spentAll()) return 'The Chess Corner — nothing left this afternoon; the afternoon is complete';
      const left = [s.lastGame === t ? null : "today's position",
        s.lastKibit === t ? null : 'kibitz and set the pieces',
        s.lastTalk === t ? null : 'corner talk'].filter(Boolean);
      return `The Chess Corner — ${left.join(', ')} still on offer`;
    },
    interact() { if (!nearest()) return false;
      seenDay = todayKey(); return open(); },
    update(dt, mode) {
      syncTimeline();
      cd = Math.max(0, cd - dt);
      refuseCd = Math.max(0, refuseCd - dt);
      if (!at || !group) return;
      const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
      const awake = openHours() && !api.zombie?.active;
      // The board folds away at seven — table, sign and all.
      group.visible = awake && d < 180;
      if (awake && !solidHandles.length && solidsClearOfPlayer(at, solidSpecs, player))
        solidHandles = solidSpecs.map(([sx, sz, r, top]) =>
          spatial.addSolid?.([at.x + sx, at.z + sz, r], at.y - 0.2, at.y + top));
      else if (!awake && solidHandles.length) {
        solidHandles.forEach(h => spatial.removeSolid?.(h));
        solidHandles = [];
      }
      swayT += dt;
      if (group.visible)
        for (const f of figures)
          f.rotation.x = Math.sin(swayT * 0.7 + f.userData.phase) * 0.03;
      if (api.panelKind === 'chess' && worldMovedOn()) {
        say('Murthy uncle holds a knight mid-air, waiting. "The board is patient, beta."');
        cd = Math.max(cd, 6); closePanel();
      }
      if (mode !== 'play' || busy() || dialogueBusy?.() || !awake) return;
      const onFoot = !player.vehicle && !player.seat && !player.swimming && !player.flying;
      if (d <= 8 && onFoot && Math.abs(at.y - player.pos.y) < 4) seenDay = todayKey(); // already found it, same floor
      if (d < 20 && d > 8 && seenDay !== todayKey() && onFoot &&
          Math.abs(at.y - player.pos.y) < 4 && !spentAll() && greetingLane(api)) {
        seenDay = todayKey();
        say('Wood on stone, one thoughtful click at a time by the plaza — Murthy uncle, the Chess Corner, is setting the pieces. The kibitzers are already wrong in the most helpful way.');
      }
    },
  });
}
