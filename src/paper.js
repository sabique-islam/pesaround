import * as THREE from 'three';
import { clamp, dayKeyOf, hash, holdDays, savedCount, savedDay } from './util.js';
import { busyWorld, greetingLane, outbid, solidsClearOfPlayer } from './interplay.js';
import { clearSpot, ring, stallsSoFar } from './world/spot.js';

// The Morning Paper (run 139, god mandate) — before the campus is
// properly awake, Devaraj anna cycles in with the day's papers tied in
// a bundle taller than his handlebars and sorts them by the entrance,
// one for every hostel door he knows by heart. Five till nine he is
// the first edition of the campus: who won, what rained, which notice
// went up, all of it folded into ten rupees of ink that smells faintly
// of the press. By nine the bundle is string and memory, and he is
// gone before the first lecture can ask him anything.

export const PAPER_COST = 10;
const DAWN_TALK = [
  'Devaraj anna folds inserts without looking, thumb, crease, tuck. "Thirty years," he says. "The paper folds itself now. I just supervise."',
  '"Everyone reads the back page first," he says. "Scores before news. A campus is honest at six in the morning."',
  'A professor takes two papers, one for the staff room, one, he claims, for the crossword. "The crossword," Devaraj says, "has ended more lectures than the bell."',
  '"Rain days the bundle wears a plastic coat and I wear the rain," he says. "The news must arrive dry. I am replaceable. Tuesday is not."',
  'He knows every hostel door by the shoes outside it. "Third floor, blue slippers, reads the editorial. Ground floor, no slippers, reads nothing, asks me everything."',
  'Someone asks if the news is good today. "The news is the news," Devaraj says. "Good is what you do after reading it. That part is not printed."',
  '"My father delivered papers on this road," he says, tying the string. "The road was mud. The news was the same shape. People have always wanted to know."',
  'The campus dog gets the torn copy to sleep on. "He reads with his whole body," Devaraj says. "Most thorough reader on my round."',
  '"Exams week, nobody buys," he says. "Results week, everybody buys two. Hope and fear, same ten rupees."',
  'At nine he counts the string, pockets the coins and rings his cycle bell once, for nobody. "Tomorrow the world again," he says. "Fresh, and slightly damp."',
];

export function sanitizePaper(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return { papers: savedCount(r.papers), folds: savedCount(r.folds),
    talks: savedCount(r.talks), lastPaper: savedDay(r.lastPaper),
    lastFold: savedDay(r.lastFold), lastTalk: savedDay(r.lastTalk) };
}

export function createPaper(deps) {
  const { scene, world, spatial, player, api, state, save, say, spend,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const todayKey = () => today?.() ?? dayKeyOf();
  const hour = () => getHour?.() ?? 6.5;
  const openHours = () => { const h = hour(); return h >= 5 && h < 9; };
  const S = () => {
    const st = (state.paper ??= sanitizePaper(null));
    holdDays(st, todayKey(), 'lastPaper', 'lastFold', 'lastTalk');
    return st;
  };
  const busy = () => api.panelOpen || busyWorld(api);
  const spentAll = () => { const s = S(), t = todayKey();
    return s.lastPaper === t && s.lastFold === t && s.lastTalk === t; };
  const talkToday = () => DAWN_TALK[hash(todayKey()) % DAWN_TALK.length];

  const home = place('Campus Entrance') ?? place('Plaza') ?? place('PES Lawn');
  const apart = [...stallsSoFar(api),
    api.watchman?.at, api.cobbler?.at, api.puncture?.at, api.parrot?.at, api.flower?.at, api.puri?.at,
    api.ghost?.at, api.adda?.at, api.street?.at, api.lake?.at, api.muse?.corner];
  const spot = home && clearSpot({ world, spatial }, home.x + 12, home.z - 8,
    { feet: [...ring(3.2), [-1.7, -0.8], [1.6, 1.3], [0, -1.1], [0, 0], [-1.0, 0.8], [1.1, -0.5]], apart });
  const at = spot ? { ...spot, name: 'The Morning Paper' } : null;

  let group = null; const figures = [];
  const solidSpecs = []; let solidHandles = [];
  if (at) {
    group = new THREE.Group(); group.name = 'morning-paper';
    const mat = c => new THREE.MeshLambertMaterial({ color: c });
    const box = (w, h, d, c, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
      m.position.set(x, y, z); m.castShadow = true; group.add(m); return m;
    };
    // The sorting mat: paper stacks in three piles, inserts to one side.
    box(2.0, 0.06, 1.4, '#7a5a3a', 0, 0.03, 0);
    solidSpecs.push([0, 0, 1.15, 0.5]);
    for (const [px, pz, h] of [[-0.6, -0.25, 0.42], [0.05, 0.15, 0.3], [0.65, -0.2, 0.2]]) {
      box(0.52, h, 0.38, '#e8e4da', px, 0.06 + h / 2, pz);
      box(0.54, 0.03, 0.4, '#c8c2b2', px, 0.08 + h, pz);
    }
    box(0.4, 0.12, 0.3, '#d8b25a', -0.55, 0.12, 0.45); // the insert pile, still unfolded
    // His cycle leaning by the mat, bundle rack over the back wheel.
    for (const wx of [-0.55, 0.55]) {
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.025, 6, 18), mat('#2e2a26'));
      wheel.position.set(1.6 + wx, 0.34, 1.3); wheel.castShadow = true; group.add(wheel);
    }
    const frame = box(1.1, 0.05, 0.05, '#3a6a8c', 1.6, 0.55, 1.3); frame.rotation.z = 0.12;
    box(0.7, 0.28, 0.45, '#ddd6c6', 1.05, 0.85, 1.3); // the last of the bundle, tied with string
    solidSpecs.push([1.6, 1.3, 0.75, 1.0]);
    // Sign on its post, a stool, the flask that starts his morning.
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.4, 8), mat('#4a3a28'));
    pole.position.set(-1.7, 1.2, -0.8); pole.castShadow = true; group.add(pole);
    solidSpecs.push([-1.7, -0.8, 0.15, 2.4]);
    const sign = box(1.5, 0.5, 0.06, '#2a4a7d', -1.7, 2.1, -0.8); sign.rotation.y = -0.4;
    const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.42, 10), mat('#8a6a48'));
    stool.position.set(-1.0, 0.21, 0.8); stool.castShadow = true; group.add(stool);
    solidSpecs.push([-1.0, 0.8, 0.3, 0.42]);
    const flask = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.3, 10), mat('#b84a2a'));
    flask.position.set(1.1, 0.15, -0.5); group.add(flask);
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
    const devaraj = figure(0, -1.1, '#d8cfb8', 0);
    devaraj.userData.phase = 0; figures.push(devaraj);
    solidSpecs.push([0, -1.1, 0.36, 1.75]);
    const student = figure(-1.6, 1.3, '#3a5a7a', 2.2);
    student.userData.phase = 1.7; figures.push(student);
    solidSpecs.push([-1.6, 1.3, 0.34, 1.75]);
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
  }
  S();

  let cd = 0, seenDay = '', refuseCd = 0, panelDay = '';
  let seenState = state.paper, swayT = Math.random() * 10;
  function syncTimeline() {
    if (state.paper === seenState) return false;
    seenState = state.paper;
    cd = 0; seenDay = ''; refuseCd = 0; panelDay = '';
    S();
    if (api.panelKind === 'paper') closePanel();
    return true;
  }
  const np = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  function nearest() {
    if (!at || cd > 0 || !openHours() || busy() || spentAll() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.8 && Math.abs(at.y - player.pos.y) < 3)) return null;
    return outbid(api, 'paper', d) ? null : { d, kind: 'paper' };
  }

  function open() {
    syncTimeline();
    const s = S(), t = todayKey();
    panelDay = t;
    openPanel('paper', `
      <h3>The Morning Paper</h3>
      <p class="gp-sub">Devaraj anna's bundle · papers read ${s.papers} · inserts folded ${s.folds} · dawn talks ${s.talks}</p>
      <p class="gp-note">The first edition of the campus, sorted by the entrance before it is properly awake: who won, what rained, which notice went up. Five till nine; by nine the bundle is string and memory.</p>
      <button data-act="np-paper"><span>Today's paper (₹${PAPER_COST})${s.lastPaper === t ? ' — read today' : ''}</span><small>1</small></button>
      <button data-act="np-fold"><span>Help fold the inserts${s.lastFold === t ? ' — folded today' : ''}</span><small>2</small></button>
      <button data-act="np-talk"><span>Hear the dawn talk${s.lastTalk === t ? ' — heard today' : ''}</span><small>3</small></button>
      <button data-act="np-leave-panel"><span>Leave the bundle to it</span><small>Esc</small></button>`, act);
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
      say('The bundle is string and memory and Devaraj anna has rung his bell once, for nobody. He returns at five with the world again, fresh and slightly damp.');
      cd = 6; closePanel(); return false;
    }
    if (worldMovedOn()) {
      say('Devaraj anna holds up a half-folded insert. "The news does not wait, beta. Come back when you can stand still for one edition."');
      cd = 6; closePanel(); return false;
    }
    if (api.rewardsOff?.()) {
      say('Devaraj anna keeps folding for the hostel doors. (Rewards paused — nothing marked; the bundle respects the house rules.)');
      cd = 6; closePanel(); return false;
    }
    return true;
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true;
    if (api.panelKind !== 'paper') return false;
    const s = S(), t = todayKey();
    if (a === 'np-leave-panel') { cd = 6; closePanel(); return true; }
    const kind = a === 'np-paper' ? 'paper' : a === 'np-fold' ? 'fold'
      : a === 'np-talk' ? 'talk' : null;
    if (!kind) return false;
    if (!guard()) return true;
    const stamp = kind === 'paper' ? 'lastPaper' : kind === 'fold' ? 'lastFold' : 'lastTalk';
    if (s[stamp] === t) {
      refuseSay(kind === 'paper' ? 'You have read today\'s edition. "Tomorrow the world again," Devaraj anna says. "It insists on happening daily."'
        : kind === 'fold' ? 'Your inserts are already folded, thumb, crease, tuck. "Supervision quality," Devaraj anna says.'
        : 'You have heard today\'s dawn talk. The bundle will have new news tomorrow; it always does.');
      return true;
    }
    const cost = kind === 'paper' ? PAPER_COST : 0;
    if (cost && !(spend ?? api.spend)?.(cost)) {
      refuseSay(`That is ₹${cost} and your pockets are echoing. Devaraj anna tears you the crossword corner anyway. "For the bus. Pay me in mornings."`);
      return true;
    }
    if (kind === 'paper') {
      s.papers++; s.lastPaper = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      state.energy = clamp((+state.energy || 0) + 6, 0, 100);
      say('Back page first, like everybody honest at six in the morning: scores, then rain, then the notice board of the whole city, folded into ten rupees of ink that smells faintly of the press. The day has officially begun; you were there for the first edition.');
      sound?.blip?.('cash');
    } else if (kind === 'fold') {
      s.folds++; s.lastFold = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say('Thumb, crease, tuck — you fold the inserts into the main sheets while Devaraj anna calls the hostel doors from memory, blue slippers, editorial, ground floor asks everything. Only one goes in upside down. He fixes it without looking.');
      sound?.blip?.('ok');
    } else {
      s.talks++; s.lastTalk = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say(talkToday());
      sound?.blip?.('ok');
    }
    api.gainXp(kind === 'paper' ? 5 : 4, 'The Morning Paper');
    if (state.muse?.met) api.muse?.hearPaper?.();
    cd = 6; save(); closePanel(); return true;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (api.panelKind === 'paper') {
      const a = ['np-paper', 'np-fold', 'np-talk'][['Digit1', 'Digit2', 'Digit3'].indexOf(e.code)];
      if (a) act(a);
    }
  });

  api.onPanelClose?.(kind => {
    if (kind === 'paper') cd = Math.max(cd, 6);
  });

  function diaryHtml() {
    syncTimeline();
    const s = S(), t = todayKey();
    const left = [s.lastPaper === t ? null : "read today's paper",
      s.lastFold === t ? null : 'help fold the inserts',
      s.lastTalk === t ? null : 'hear the dawn talk'].filter(Boolean);
    const now = api.zombie?.active
      ? 'The bundle stays home while the outbreak lasts — even the news has limits.'
      : !openHours()
      ? `The bundle is gone till five ${hour() < 5 ? 'this morning' : 'tomorrow morning'}.`
      : spentAll() ? 'Nothing left the bundle can do for you this morning. Devaraj anna would call that a complete morning.'
      : busyWorld(api)
      ? 'Devaraj anna is sorting by the entrance, but your morning is spoken for — finish what you are in the middle of first.'
      : `It is open now — ${left.join(', ')} still on offer.`;
    return `<p class="gp-note"><b>The Morning Paper</b> — Devaraj anna's bundle by the entrance: the first edition of the campus, five till nine. Papers ${s.papers}, inserts folded ${s.folds}, talks ${s.talks}. ${now}</p>`;
  }

  return Object.assign(np, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = todayKey();
      if (spentAll()) return 'The Morning Paper — nothing left this morning; the morning is complete';
      const left = [s.lastPaper === t ? null : "today's paper",
        s.lastFold === t ? null : 'help fold the inserts',
        s.lastTalk === t ? null : 'dawn talk'].filter(Boolean);
      return `The Morning Paper — ${left.join(', ')} still on offer`;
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
      // The whole bundle cycles home at nine — mat, sign and all.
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
      if (api.panelKind === 'paper' && worldMovedOn()) {
        say('Devaraj anna holds up a half-folded insert. "The news does not wait, beta."');
        cd = Math.max(cd, 6); closePanel();
      }
      if (mode !== 'play' || busy() || dialogueBusy?.() || !awake) return;
      const onFoot = !player.vehicle && !player.seat && !player.swimming && !player.flying;
      if (d <= 8 && onFoot && Math.abs(at.y - player.pos.y) < 4) seenDay = todayKey(); // already found it, same floor
      if (d < 20 && d > 8 && seenDay !== todayKey() && onFoot &&
          Math.abs(at.y - player.pos.y) < 4 && !spentAll() && greetingLane(api)) {
        seenDay = todayKey();
        say('Ink and newsprint on the dawn air by the entrance — Devaraj anna, the Morning Paper, is sorting the day into piles. Back page first, like everybody honest at this hour.');
      }
    },
  });
}
