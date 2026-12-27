import * as THREE from 'three';
import { clamp, dayKeyOf, hash, holdDays, savedCount, savedDay } from './util.js';
import { busyWorld, greetingLane, outbid, solidsClearOfPlayer, panelDigits, refuser, timelineSwap } from './interplay.js';
import { clearSpot, ring, stallsSoFar } from './world/spot.js';

// Pattu, the Hostel-Wall Cat (run 146, god mandate) — every hostel
// has one cat who owns it, and this one's name is Pattu, silk, for
// the coat she keeps like she pays rent on it. At four she takes
// her seat on the low wall where the evening light lands, and the
// whole hostel files past for inspection. She does not come to
// people. People are permitted to approach, if their manner is
// correct and their offering is warm. At nine she retires to
// wherever cats retire, which is none of anybody's business.

export const CAT_COST = 20;
const WALL_SITS = [
  'Pattu watches the hostel gate with the patience of a toll collector. Everybody who passes is assessed, most are found adequate, none are told.',
  'A first-year tries to pet her too fast and gets the slow blink of correction. Pattu is teaching manners. The syllabus is her.',
  'She has chosen the exact stone where the last of the sun lands. Four years of students have studied thermodynamics. Pattu just sits in it.',
  'Somebody left a saucer by the wall this morning, already washed. The hostel runs on small kindnesses and she audits every one.',
  'Pattu\'s tail ticks once at a passing dog — not fear, punctuation. The dog, who knows the rules, gives the wall a wide and respectful berth.',
  'Exam week, she sits longer. The warden swears the corridor is calmer for it. Pattu accepts this tribute as her due and stays another hour.',
  'She grooms one paw with enormous ceremony while a placement result is celebrated below. Joy, she suggests, should also be well-kept.',
  'A string, a bottle cap, a crumpled receipt — her treasury is under the wall where only she can audit it. Wealth, correctly understood.',
  'At dusk her eyes go gold and the wall becomes a throne room. Students lower their voices passing. Nobody decided this. She did.',
  'She permits exactly one scratch behind the ear, then stands, stretches like a closing shop, and is gone into the hostel dark. Audience over.',
];

export function sanitizeCat(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return { feeds: savedCount(r.feeds), plays: savedCount(r.plays),
    sits: savedCount(r.sits), lastFeed: savedDay(r.lastFeed),
    lastPlay: savedDay(r.lastPlay), lastSit: savedDay(r.lastSit) };
}

export function createCat(deps) {
  const { scene, world, spatial, player, api, state, save, say, spend,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const todayKey = () => today?.() ?? dayKeyOf();
  const hour = () => getHour?.() ?? 18;
  const openHours = () => { const h = hour(); return h >= 16 && h < 21; };
  const S = () => {
    const st = (state.cat ??= sanitizeCat(null));
    holdDays(st, todayKey(), 'lastFeed', 'lastPlay', 'lastSit');
    return st;
  };
  const busy = () => api.panelOpen || busyWorld(api);
  // Spent in effect too: milk only comforts, the string only
  // comforts and energises — at full stats those acts can only
  // refuse, so they count spent and F yields. The sit is the
  // story act; it lands regardless, like every stall's talk.
  const fullComfort = () => (+state.comfort || 0) >= 100;
  const stringSpent = () => fullComfort() && (+state.energy || 0) >= 100;
  const spentAll = () => { const s = S(), t = todayKey();
    return (s.lastFeed === t || fullComfort()) &&
      (s.lastPlay === t || stringSpent()) && s.lastSit === t; };
  const sitToday = () => WALL_SITS[hash(todayKey()) % WALL_SITS.length];

  const home = place('Boys Hostel') ?? place('PES Boys Hostel') ?? place('Plaza') ?? place('PES Lawn');
  const apart = [...stallsSoFar(api),
    api.coconut?.at, api.chess?.at, api.paper?.at, api.puri?.at, api.flower?.at, api.parrot?.at,
    api.watchman?.at, api.ghost?.at, api.adda?.at, api.street?.at, api.lake?.at, api.muse?.corner];
  const spot = home && clearSpot({ world, spatial }, home.x + 14, home.z + 8,
    { feet: [...ring(3.2), [-1.7, -0.8], [-1.19, -1.01], [-2.21, -0.59], [1.7, 0.8], [0, -1.1], [0, 0], [-0.9, 0.9], [1.2, -0.6]], apart });
  const at = spot ? { ...spot, name: 'Pattu, the Hostel-Wall Cat' } : null;

  let group = null; const figures = [];
  const solidSpecs = []; let solidHandles = []; let fixtureHandles = null;
  let tail = null;
  if (at) {
    group = new THREE.Group(); group.name = 'cat-wall';
    const mat = c => new THREE.MeshLambertMaterial({ color: c });
    const box = (w, h, d, c, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
      m.position.set(x, y, z); m.castShadow = true; group.add(m); return m;
    };
    // The low wall, its cap stones, and the saucer that is always washed.
    box(3.4, 0.55, 0.45, '#9a8a76', 0, 0.28, 0);
    box(3.6, 0.1, 0.6, '#b3a28a', 0, 0.6, 0);
    solidSpecs.push([-1.2, 0, 0.55, 0.65, true], [0, 0, 0.55, 0.65, true], [1.2, 0, 0.55, 0.65, true]);
    const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.11, 0.05, 12), mat('#d8d2c4'));
    saucer.position.set(0.9, 0.68, 0.1); group.add(saucer);
    // Pattu herself: silk-grey, seated, tail curled round her paws.
    const cat = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 8), mat('#8d8578'));
    body.scale.set(1, 1.25, 0.9); body.position.y = 0.24; body.castShadow = true; cat.add(body);
    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.13, 9, 7), mat('#ddd5c4'));
    chest.position.set(0, 0.2, 0.13); cat.add(chest);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), mat('#8d8578'));
    head.position.y = 0.56; head.castShadow = true; cat.add(head);
    for (const ex of [-0.08, 0.08]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.11, 6), mat('#7a7264'));
      ear.position.set(ex, 0.7, 0); cat.add(ear);
    }
    tail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.55, 7), mat('#7a7264'));
    tail.position.set(0.24, 0.1, 0.12); tail.rotation.z = 1.25; tail.castShadow = true; cat.add(tail);
    cat.position.set(-0.4, 0.65, 0); cat.rotation.y = 0.5;
    group.add(cat); figures.push(cat); cat.userData.phase = 0;
    // A string with a bottle cap, her treasury, and a bench for the audience.
    box(0.09, 0.03, 0.09, '#c9552e', 0.35, 0.67, -0.15);
    box(1.6, 0.09, 0.45, '#8a6a48', 0, 0.45, -1.1);
    box(0.12, 0.45, 0.4, '#6a4a2e', -0.65, 0.22, -1.1);
    box(0.12, 0.45, 0.4, '#6a4a2e', 0.65, 0.22, -1.1);
    solidSpecs.push([0, -1.1, 0.6, 0.5, true]);
    // A sign somebody chalked, and a student paying respects.
    const signPole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.7, 8), mat('#4a3a28'));
    signPole.position.set(-1.7, 0.85, -0.8); signPole.castShadow = true; group.add(signPole);
    solidSpecs.push([-1.7, -0.8, 0.15, 1.7, true]);
    const sign = box(1.2, 0.42, 0.06, '#5a4a3a', -1.7, 1.5, -0.8); sign.rotation.y = 0.4;
    // Board ends hang at head height: solid, not walk-through (run 157).
    solidSpecs.push([-1.19, -1.01, 0.18, 1.71, true], [-2.21, -0.59, 0.18, 1.71, true]);
    const figure = (x, z, colour, face) => {
      const g = new THREE.Group();
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.24, 0.72, 8), mat(colour));
      torso.position.y = 1.02; torso.castShadow = true; g.add(torso);
      const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.68, 8), mat(colour));
      legs.position.y = 0.34; g.add(legs);
      const head2 = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), mat('#6b4630'));
      head2.position.y = 1.58; g.add(head2);
      g.position.set(x, 0, z); g.rotation.y = face;
      group.add(g); return g;
    };
    const student = figure(1.2, -0.9, '#7a4a6a', -2.4);
    student.userData.phase = 1.9; figures.push(student);
    solidSpecs.push([1.2, -0.9, 0.34, 1.75]);
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
  }
  S();

  let cd = 0, seenDay = '', panelDay = '';
  const refuse = refuser(say), refuseSay = refuse.say;
  let swayT = Math.random() * 10;
  const syncTimeline = timelineSwap(state.cat, () => state.cat, () => {
    cd = 0; seenDay = ''; refuse.reset(); panelDay = '';
    S();
    if (api.panelKind === 'cat') closePanel();
  });
  const ct = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  function nearest() {
    if (!at || cd > 0 || !openHours() || busy() || spentAll() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.8 && Math.abs(at.y - player.pos.y) < 3)) return null;
    return outbid(api, 'cat', d) ? null : { d, kind: 'cat' };
  }

  function open() {
    syncTimeline();
    const s = S(), t = todayKey();
    panelDay = t;
    openPanel('cat', `
      <h3>Pattu, the Hostel-Wall Cat</h3>
      <p class="gp-sub">her wall, her hours · saucers of milk ${s.feeds} · string games ${s.plays} · evenings sat ${s.sits}</p>
      <p class="gp-note">Four till nine she holds court on the low wall where the evening light lands. She does not come to people; people are permitted to approach, if their manner is correct.</p>
      <button data-act="ct-feed"><span>Bring her a saucer of milk (₹${CAT_COST})${s.lastFeed === t ? ' — brought today' : ''}</span><small>1</small></button>
      <button data-act="ct-play"><span>Trail the string for her${s.lastPlay === t ? ' — played today' : ''}</span><small>2</small></button>
      <button data-act="ct-sit"><span>Sit on the wall with her${s.lastSit === t ? ' — sat today' : ''}</span><small>3</small></button>
      <button data-act="ct-leave-panel"><span>Leave her to her court</span><small>Esc</small></button>`, act);
    return true;
  }

  function worldMovedOn() {
    const far = !at || Math.hypot(at.x - player.pos.x, at.z - player.pos.z) > 7 ||
      Math.abs(at.y - player.pos.y) > 3.5;
    return busyWorld(api) || far || !openHours() ||
      player.vehicle || player.flying || player.seat || player.swimming;
  }

  function guard() {
    if (panelDay && panelDay !== todayKey()) {
      say('The wall is empty and the saucer is washed. Pattu has retired to wherever cats retire, which is none of anybody\'s business. Court resumes at four.');
      cd = 6; closePanel(); return false;
    }
    if (worldMovedOn()) {
      say('Pattu watches you go with the slow blink of a toll collector whose toll was not paid. The wall will keep. She invented keeping.');
      cd = 6; closePanel(); return false;
    }
    if (api.rewardsOff?.()) {
      say('Pattu permits your presence and nothing else. (Rewards paused — nothing marked; even the cat respects the house rules.)');
      cd = 6; closePanel(); return false;
    }
    return true;
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true;
    if (api.panelKind !== 'cat') return false;
    const s = S(), t = todayKey();
    if (a === 'ct-leave-panel') { cd = 6; closePanel(); return true; }
    const kind = a === 'ct-feed' ? 'feed' : a === 'ct-play' ? 'play'
      : a === 'ct-sit' ? 'sit' : null;
    if (!kind) return false;
    if (!guard()) return true;
    const stamp = kind === 'feed' ? 'lastFeed' : kind === 'play' ? 'lastPlay' : 'lastSit';
    if (s[stamp] === t) {
      refuseSay(kind === 'feed' ? 'She has had today\'s saucer. Pattu looks at the empty dish, then at you, then away — a review in three acts.'
        : kind === 'play' ? 'The string has been hunted to death today. She is conserving her ferocity for tomorrow, and for bottle caps.'
        : 'You have sat your evening. The wall remembers; so does she, which is rarer and worth more.');
      return true;
    }
    if (kind === 'feed' && fullComfort()) {
      refuseSay('You are already as comforted as a person gets, and Pattu does not take offerings nobody needs. The saucer stays washed. Come back when the day has worn you down a little.');
      return true;
    }
    if (kind === 'play' && stringSpent()) {
      refuseSay('Full of energy, full of comfort — the string would be wasted on you and Pattu knows it. She conserves her ferocity. Sit instead; sitting is never wasted.');
      return true;
    }
    const cost = kind === 'feed' ? CAT_COST : 0;
    if (cost && !(spend ?? api.spend)?.(cost)) {
      refuseSay(`Warm milk is ₹${cost} and your pockets are echoing. Pattu slow-blinks — not unkindly. The hostel will cover her; it always does. Come back solvent and she will pretend not to remember.`);
      return true;
    }
    if (kind === 'feed') {
      s.feeds++; s.lastFeed = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say('You set the saucer down at the correct distance and withdraw your hand like a diplomat. Pattu inspects it, inspects you, and drinks — unhurried, silk coat shining in the last light. Somewhere a warden is calmer and does not know why.');
      sound?.blip?.('cash');
    } else if (kind === 'play') {
      s.plays++; s.lastPlay = t;
      state.energy = clamp((+state.energy || 0) + 6, 0, 100);
      state.comfort = clamp((+state.comfort || 0) + 6, 0, 100);
      say('The string twitches along the wall and Pattu becomes, for ninety seconds, a small grey storm — pounce, pin, the triumphant shake. Then she sits and grooms one paw as if none of it happened. Dignity restored. String deceased.');
      sound?.blip?.('ok');
    } else {
      s.sits++; s.lastSit = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say(sitToday());
      sound?.blip?.('ok');
    }
    api.gainXp(kind === 'feed' ? 5 : 4, 'Pattu, the Hostel-Wall Cat');
    if (kind === 'sit' && state.muse?.met) api.muse?.hearCat?.();
    cd = 6; save(); closePanel(); return true;
  }

  panelDigits(api, 'cat', ['ct-feed', 'ct-play', 'ct-sit'], act);

  api.onPanelClose?.(kind => {
    if (kind === 'cat') cd = Math.max(cd, 6);
  });

  function diaryHtml() {
    syncTimeline();
    const s = S(), t = todayKey();
    const left = [s.lastFeed === t || fullComfort() ? null : 'bring her a saucer of milk',
      s.lastPlay === t || stringSpent() ? null : 'trail the string for her',
      s.lastSit === t ? null : 'sit on the wall with her'].filter(Boolean);
    const now = api.zombie?.active
      ? 'The wall stands empty while the outbreak lasts — Pattu has retired somewhere safer and will not say where.'
      : !openHours()
      ? `Court resumes at four ${hour() < 16 ? 'this afternoon' : 'tomorrow afternoon'}, when the light lands on her stone.`
      : spentAll() ? 'Nothing left she will permit today. You have been chosen, in the small way she allows, and that is the whole of it.'
      : busyWorld(api)
      ? 'Pattu is holding court on the wall, but your day is spoken for — finish what you are in the middle of first.'
      : `She is on the wall now — ${left.join(', ')} still permitted.`;
    return `<p class="gp-note"><b>Pattu, the Hostel-Wall Cat</b> — silk coat, low wall, four till nine. Saucers ${s.feeds}, string games ${s.plays}, evenings sat ${s.sits}. ${now}</p>`;
  }

  return Object.assign(ct, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = todayKey();
      if (spentAll()) return 'Pattu — court is over for you today; you have been chosen enough';
      const left = [s.lastFeed === t || fullComfort() ? null : 'a saucer of milk',
        s.lastPlay === t || stringSpent() ? null : 'the string',
        s.lastSit === t ? null : 'sit on the wall'].filter(Boolean);
      return `Pattu, the Hostel-Wall Cat — ${left.join(', ')} still permitted`;
    },
    interact() { if (!nearest()) return false;
      seenDay = todayKey(); return open(); },
    update(dt, mode) {
      syncTimeline();
      cd = Math.max(0, cd - dt);
      refuse.tick(dt);
      if (!at || !group) return;
      const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
      const awake = openHours() && !api.zombie?.active;
      // At nine she retires; the wall, bench and sign are fixtures
      // of the hostel and stay — only Pattu and her audience keep
      // court hours.
      group.visible = d < 180;
      for (const f of figures) f.visible = awake;
      if (!fixtureHandles && solidsClearOfPlayer(at, solidSpecs.filter(sp => sp[4]), player))
        fixtureHandles = solidSpecs.filter(sp => sp[4])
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
        if (tail) tail.rotation.x = Math.sin(swayT * 1.6) * 0.18; // punctuation
      }
      if (api.panelKind === 'cat' && worldMovedOn()) {
        say('Pattu watches you go with the slow blink of a toll collector whose toll was not paid.');
        cd = Math.max(cd, 6); closePanel();
      }
      if (mode !== 'play' || busy() || dialogueBusy?.() || !awake) return;
      const onFoot = !player.vehicle && !player.seat && !player.swimming && !player.flying;
      if (d <= 8 && onFoot && Math.abs(at.y - player.pos.y) < 4) seenDay = todayKey(); // already found it, same floor
      if (d < 20 && d > 8 && seenDay !== todayKey() && onFoot &&
          Math.abs(at.y - player.pos.y) < 4 && !spentAll() && greetingLane(api)) {
        seenDay = todayKey();
        say('On the low hostel wall, in the exact stone where the evening light lands, Pattu the cat is holding court. Students lower their voices passing. Nobody decided this. She did.');
      }
    },
  });
}
