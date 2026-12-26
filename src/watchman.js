import * as THREE from 'three';
import { clamp, dayKeyOf, eveningOf, hash, holdDays, savedCount, savedDay } from './util.js';
import { busyWorld, greetingLane, outbid, solidsClearOfPlayer } from './interplay.js';
import { clearSpot, ring, stallsSoFar } from './world/spot.js';

// The Night Watchman (run 130, god mandate) — Ravi uncle keeps the
// gate cabin from six till six: a lantern, a flask, a register with
// every name spelled almost right, and a torch he points at the
// ground, never at faces. Security attention used to be weather —
// you waited it out or got escorted. Now you can walk to the cabin,
// own up like a person, and settle it for honest money, priced by
// the stars. He writes it down. That is the whole punishment, and
// somehow it works better.

export const CHAI_COST = 20;
export const settleCost = attention =>
  120 * Math.max(1, Math.ceil(clamp(+attention || 0, 0, 3)));
const ROUNDS_TALK = [
  'Ravi uncle walks his round with the torch pointed at the ground. "Faces are for daytime," he says. "At night I check feet. Feet are honest."',
  'A student slips in past curfew, holding her breath. He writes the time down, then, after a pause, writes it ten minutes earlier. "Register is also human," he says.',
  'He knows every dog by name and every name by dog. "Biscuit is on duty near the library," he says. "I am only his assistant."',
  'Someone asks if he ever sleeps. "I sleep in the day, when the campus is loud enough to guard itself," he says. "You should try being awake when it whispers."',
  'The flask comes out at two, always at two. "Chai at two is not a drink," he says. "It is a shift change for the soul."',
  'A senior confesses he once raced the ring road at midnight. Ravi uncle nods. "I wrote it down. Page forty-one. You have improved. The page has not."',
  'Rain drums the cabin roof and the gate lights smear gold. "Best duty," he says. "Everyone arrives slower and leaves kinder."',
  'He taps the register. "Every name almost right," he says. "Perfect spelling is for certificates. This book is for people who came home."',
  'A first-year asks what he watches for. "Trouble, mostly. It walks fast and looks back. Kindness walks slow and does not." He pours the flask. "You walked slow."',
  'At dawn he hands the gate to the day shift like a relay baton. "Campus slept," he says, every morning, to nobody in particular. "I checked."',
];

export function sanitizeWatchman(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return { settles: savedCount(r.settles), chais: savedCount(r.chais),
    talks: savedCount(r.talks), lastChai: savedDay(r.lastChai),
    lastTalk: savedDay(r.lastTalk) };
}

export function createWatchman(deps) {
  const { scene, world, spatial, player, api, state, save, say, spend,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const todayKey = () => today?.() ?? dayKeyOf();
  const hour = () => getHour?.() ?? 22;
  const openHours = () => { const h = hour(); return h >= 18 || h < 6; };
  // A night is named by its evening: chai at 1 a.m. and chai at
  // 10 p.m. the same calendar day are two different nights.
  const nightKey = () => eveningOf(todayKey(), hour());
  const S = () => {
    const st = (state.watchman ??= sanitizeWatchman(null));
    holdDays(st, nightKey(), 'lastChai', 'lastTalk');
    return st;
  };
  const busy = () => api.panelOpen || busyWorld(api);
  const stars = () => clamp(+state.attention || 0, 0, 3);
  const fullAlready = () => (+state.energy || 0) >= 100 && (+state.comfort || 0) >= 100;
  // Spent in effect too (run 138): only the flask left and a full tank
  // means the panel can only refuse — yield F entirely.
  const spentAll = () => { const s = S(), t = nightKey();
    return (s.lastChai === t || fullAlready()) && s.lastTalk === t && stars() <= 0.05; };
  const talkToday = () => ROUNDS_TALK[hash(nightKey()) % ROUNDS_TALK.length];

  const home = place('Campus Entrance') ?? place('Security') ??
    place('Admission Enquiry') ?? place('Plaza');
  const apart = [...stallsSoFar(api),
    api.cobbler?.at, api.puncture?.at, api.ghost?.at, api.adda?.at,
    api.street?.at, api.lake?.at, api.muse?.corner];
  const spot = home && clearSpot({ world, spatial }, home.x + 10, home.z + 8,
    { feet: ring(3.2), apart });
  const at = spot ? { ...spot, name: 'The Night Watchman' } : null;

  let group = null; const figures = []; let lantern = null;
  const solidSpecs = []; let solidHandles = []; let fixtureHandles = null;
  if (at) {
    group = new THREE.Group(); group.name = 'watchman-cabin';
    const mat = c => new THREE.MeshLambertMaterial({ color: c });
    const box = (w, h, d, c, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
      m.position.set(x, y, z); m.castShadow = true; group.add(m); return m;
    };
    // The cabin: walls, a window that glows, a roof with opinions.
    box(2.4, 2.3, 0.12, '#d8cfc0', 0, 1.15, -1.1);
    box(0.12, 2.3, 2.2, '#d8cfc0', -1.2, 1.15, 0);
    box(0.12, 2.3, 2.2, '#cfc4b2', 1.2, 1.15, 0);
    box(2.4, 0.7, 0.12, '#d8cfc0', 0, 0.35, 1.1);
    box(2.4, 0.55, 0.12, '#d8cfc0', 0, 2.02, 1.1);
    const win = box(1.7, 1.05, 0.05, '#f2c96b', 0, 1.22, 1.1);
    win.material = new THREE.MeshBasicMaterial({ color: '#f2c96b' });
    const roof = box(2.9, 0.1, 2.7, '#7a3b2e', 0, 2.42, 0); roof.rotation.z = 0.06;
    solidSpecs.push([-1.0, 0, 0.55, 2.3, true], [1.0, 0, 0.55, 2.3, true],
      [0, -1.0, 0.55, 2.3, true], [0, 1.0, 0.55, 2.3, true]);
    // Register desk outside the window, flask and lantern on it.
    box(1.5, 0.08, 0.55, '#5a4632', 0, 0.82, 1.75);
    for (const lx of [-0.65, 0.65]) box(0.08, 0.82, 0.45, '#4a3a28', lx, 0.41, 1.75);
    solidSpecs.push([0, 1.75, 0.8, 0.95, true]);
    const book = box(0.45, 0.05, 0.32, '#e8e2d2', -0.3, 0.89, 1.75);
    book.rotation.y = 0.3;
    const flask = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.3, 10), mat('#31556e'));
    flask.position.set(0.45, 1.01, 1.7); group.add(flask);
    lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.26, 10),
      new THREE.MeshBasicMaterial({ color: '#ffd98a' }));
    lantern.position.set(0.68, 0.99, 1.85); group.add(lantern);
    // Sign on its pole.
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.6, 8), mat('#4a3a28'));
    pole.position.set(-1.9, 1.3, 1.4); pole.castShadow = true; group.add(pole);
    solidSpecs.push([-1.9, 1.4, 0.15, 2.6, true]);
    const sign = box(1.5, 0.55, 0.06, '#274156', -1.9, 2.35, 1.4); sign.rotation.y = -0.4;
    // A bench for whoever is owning up, and the cycle he never rides.
    box(1.6, 0.08, 0.4, '#5a4632', 1.9, 0.48, 1.6);
    for (const lx of [1.25, 2.55]) box(0.08, 0.48, 0.34, '#4a3a28', lx, 0.24, 1.6);
    solidSpecs.push([1.9, 1.6, 0.85, 0.6, true]);
    const figure = (x, z, colour, face) => {
      const g = new THREE.Group();
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.23, 0.72, 8), mat(colour));
      torso.position.y = 1.02; torso.castShadow = true; g.add(torso);
      const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.68, 8), mat('#33383f'));
      legs.position.y = 0.34; g.add(legs);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), mat('#6b4630'));
      head.position.y = 1.58; g.add(head);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.09, 10), mat('#274156'));
      cap.position.y = 1.7; g.add(cap);
      g.position.set(x, 0, z); g.rotation.y = face;
      group.add(g); return g;
    };
    const ravi = figure(0.2, 2.35, '#274156', 0.15);
    ravi.userData.phase = 0; figures.push(ravi);
    solidSpecs.push([0.2, 2.35, 0.36, 1.75]);
    const torch = box(0.05, 0.22, 0.05, '#c8ccd2', 0.48, 0.95, 2.5);
    torch.rotation.z = 0.5;
    const student = figure(-1.1, 2.6, '#7a5a24', 2.6);
    student.userData.phase = 2.1; figures.push(student);
    solidSpecs.push([-1.1, 2.6, 0.34, 1.75]);
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
  }
  S();

  let cd = 0, seenDay = '', refuseCd = 0, panelDay = '';
  let seenState = state.watchman, swayT = Math.random() * 10;
  function syncTimeline() {
    if (state.watchman === seenState) return false;
    seenState = state.watchman;
    cd = 0; seenDay = ''; refuseCd = 0; panelDay = '';
    S();
    if (api.panelKind === 'watchman') closePanel();
    return true;
  }
  const wm = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  function nearest() {
    if (!at || cd > 0 || !openHours() || busy() || spentAll() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.8 && Math.abs(at.y - player.pos.y) < 3)) return null;
    return outbid(api, 'watchman', d) ? null : { d, kind: 'watchman' };
  }

  function open() {
    syncTimeline();
    const s = S(), t = nightKey(), st = stars();
    panelDay = t;
    openPanel('watchman', `
      <h3>The Night Watchman</h3>
      <p class="gp-sub">Ravi uncle's cabin · nights settled ${s.settles} · flask chais ${s.chais} · rounds talks ${s.talks}</p>
      <p class="gp-note">A lantern, a flask, and a register with every name spelled almost right. Ravi uncle keeps the gate six till six — torch at the ground, never at faces. ${st > 0.05 ? `Security has ${st.toFixed(1)} stars against you; he has already turned to a fresh page.` : 'No stars against you tonight. He approves of your feet already.'}</p>
      <button data-act="wm-settle"><span>${st > 0.05 ? `Own up and settle the stars (₹${settleCost(st)})` : 'Own up — nothing to settle tonight'}</span><small>1</small></button>
      <button data-act="wm-chai"><span>Flask chai at the cabin (₹${CHAI_COST})${s.lastChai === t ? ' — done tonight' : ''}</span><small>2</small></button>
      <button data-act="wm-talk"><span>Walk a round, hear the night talk${s.lastTalk === t ? ' — heard tonight' : ''}</span><small>3</small></button>
      <button data-act="wm-leave-panel"><span>Leave the gate to its keeper</span><small>Esc</small></button>`, act);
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
    if (panelDay && panelDay !== nightKey()) {
      say('The lantern is out and the register shut. Ravi uncle keeps night hours — come back after six.');
      cd = 6; closePanel(); return false;
    }
    if (worldMovedOn()) {
      say('The torch moves on down its round — Ravi uncle waves you toward the light.');
      cd = 6; closePanel(); return false;
    }
    if (api.rewardsOff?.()) {
      say('Ravi uncle pours the air beside your cup, off the register. (Rewards paused — nothing marked; the gate keeps its own ledger.)');
      cd = 6; closePanel(); return false;
    }
    return true;
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true;
    if (api.panelKind !== 'watchman') return false;
    const s = S(), t = nightKey();
    if (a === 'wm-leave-panel') { cd = 6; closePanel(); return true; }
    const kind = a === 'wm-settle' ? 'settle' : a === 'wm-chai' ? 'chai'
      : a === 'wm-talk' ? 'talk' : null;
    if (!kind) return false;
    if (!guard()) return true;
    // Chai and talk are once a night; settling is priced honesty and
    // can be bought again the moment you earn fresh stars.
    if (kind !== 'settle' && s[kind === 'chai' ? 'lastChai' : 'lastTalk'] === t) {
      refuseSay(kind === 'chai' ? 'One flask a night — Ravi uncle caps it. "Two is a habit. Habits get written down."'
        : 'You have heard tonight\'s round talk. The gate will have new news tomorrow; it always does.');
      return true;
    }
    if (kind === 'settle' && stars() <= 0.05) {
      refuseSay('Ravi uncle turns the register toward you: a clean page. "Nothing to settle, beta. Keep it that way and I will keep the page."');
      return true;
    }
    if (kind === 'chai' && fullAlready()) {
      refuseSay('Ravi uncle looks at you properly, the way he checks feet. "Full already," he says, and caps the flask. "Save tonight\'s cup for a night that needs it."');
      return true;
    }
    const cost = kind === 'settle' ? settleCost(stars()) : kind === 'chai' ? CHAI_COST : 0;
    if (cost && !(spend ?? api.spend)?.(cost)) {
      refuseSay(`That is ₹${cost} and your pockets are echoing. Ravi uncle closes the register gently. "Tomorrow night," he says. "Same cabin. Walk slow till then."`);
      return true;
    }
    if (kind === 'settle') {
      s.settles++;
      state.fines = (+state.fines || 0) + cost;
      if (api.social?.clearAttention) api.social.clearAttention();
      else state.attention = 0;
      say('He writes it down — name almost right, stars crossed out one by one. "Settled," Ravi uncle says. "Owning up is the whole fine. The money is just so you remember." The gate lights look kinder already.');
      sound?.blip?.('cash');
    } else if (kind === 'chai') {
      s.chais++; s.lastChai = t;
      state.energy = clamp((+state.energy || 0) + 10, 0, 100);
      state.comfort = clamp((+state.comfort || 0) + 6, 0, 100);
      say('Flask chai on the cabin bench, gate lights smearing gold. "Shift change for the soul," Ravi uncle says, and for a minute the night is entirely manageable.');
      sound?.blip?.('cash');
    } else {
      s.talks++; s.lastTalk = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say(talkToday());
      sound?.blip?.('ok');
    }
    api.gainXp(kind === 'talk' ? 6 : 4, 'The Night Watchman');
    if (state.muse?.met) api.muse?.hearWatchman?.();
    cd = 6; save(); closePanel(); return true;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (api.panelKind === 'watchman') {
      const a = ['wm-settle', 'wm-chai', 'wm-talk'][['Digit1', 'Digit2', 'Digit3'].indexOf(e.code)];
      if (a) act(a);
    }
  });

  api.onPanelClose?.(kind => {
    if (kind === 'watchman') cd = Math.max(cd, 6);
  });

  function diaryHtml() {
    syncTimeline();
    const s = S(), st = stars(), t = nightKey();
    const left = [s.lastChai === t || fullAlready() ? null : 'share the flask',
      s.lastTalk === t ? null : 'hear the night talk'].filter(Boolean);
    const now = api.zombie?.active
      ? 'The cabin stays dark while the outbreak lasts — even Ravi uncle has limits.'
      : !openHours()
      ? `The cabin is shut till six ${hour() < 6 ? 'this evening' : 'tonight'}.`
      : spentAll() ? 'No stars and nothing left the cabin can do for you tonight. Ravi uncle would call that a complete night education.'
      : busyWorld(api)
      ? 'The lantern is lit, but your night is spoken for — finish what you are in the middle of first.'
      : st > 0.05 ? `Security has ${st.toFixed(1)} stars against you — ₹${settleCost(st)} at the cabin and the page is clean.`
      : `It is open now — ${left.join(', ')} still on offer.`;
    return `<p class="gp-note"><b>The Night Watchman</b> — Ravi uncle's cabin at the gate: a lantern, a flask, and the register, six till six. Settle security stars for honest money, take flask chai, or hear the night talk. Settled ${s.settles}, chais ${s.chais}, talks ${s.talks}. ${now}</p>`;
  }

  return Object.assign(wm, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = nightKey(), st = stars();
      if (st > 0.05) return `The Night Watchman — own up to ${st.toFixed(1)} stars for ₹${settleCost(st)}`;
      if (spentAll()) return 'The Night Watchman — no stars, nothing left tonight; Ravi uncle approves';
      const left = [s.lastChai === t || fullAlready() ? null : 'flask chai',
        s.lastTalk === t ? null : 'night talk'].filter(Boolean);
      return `The Night Watchman — ${left.join(', ')} still on offer`;
    },
    interact() { if (!nearest()) return false;
      seenDay = nightKey(); return open(); },
    update(dt, mode) {
      syncTimeline();
      cd = Math.max(0, cd - dt);
      refuseCd = Math.max(0, refuseCd - dt);
      if (!at || !group) return;
      const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
      const awake = openHours() && !api.zombie?.active;
      // Cabin, desk, sign and bench are fixtures — they stay by day;
      // only Ravi uncle, the student and the lantern keep night hours.
      group.visible = d < 180;
      for (const f of figures) f.visible = awake;
      if (lantern) lantern.visible = awake;
      if (!fixtureHandles) fixtureHandles = solidSpecs.filter(sp => sp[4])
        .map(([sx, sz, r, top]) =>
          spatial.addSolid?.([at.x + sx, at.z + sz, r], at.y - 0.2, at.y + top));
      if (awake && !solidHandles.length && solidsClearOfPlayer(at, solidSpecs.filter(sp => !sp[4]), player))
        solidHandles = solidSpecs.filter(sp => !sp[4]).map(([sx, sz, r, top]) =>
          spatial.addSolid?.([at.x + sx, at.z + sz, r], at.y - 0.2, at.y + top));
      else if (!awake && solidHandles.length) {
        solidHandles.forEach(h => spatial.removeSolid?.(h));
        solidHandles = [];
      }
      swayT += dt;
      if (group.visible) {
        for (const f of figures)
          f.rotation.x = Math.sin(swayT * 0.7 + f.userData.phase) * 0.03;
        if (lantern) lantern.scale.setScalar(1 + Math.sin(swayT * 2.3) * 0.05);
      }
      if (api.panelKind === 'watchman' && worldMovedOn()) {
        say('The torch moves on down its round — Ravi uncle waves you toward the light.');
        cd = Math.max(cd, 6); closePanel();
      }
      if (mode !== 'play' || busy() || dialogueBusy?.() || !awake) return;
      const onFoot = !player.vehicle && !player.seat && !player.swimming && !player.flying;
      if (d <= 8 && onFoot && Math.abs(at.y - player.pos.y) < 4) seenDay = nightKey(); // already found it, same floor
      if (d < 20 && d > 8 && seenDay !== nightKey() && onFoot &&
          Math.abs(at.y - player.pos.y) < 4 && !spentAll() && greetingLane(api)) {
        seenDay = nightKey();
        say('A lantern glows in the gate cabin — the Night Watchman is on duty. Ravi uncle has already checked your feet, kindly.');
      }
    },
  });
}
