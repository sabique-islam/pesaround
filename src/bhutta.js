import * as THREE from 'three';
import { clamp, dayKeyOf, hash, holdDays, savedCount, savedDay } from './util.js';
import { busyWorld, movedOn, diaryNow, greetingLane, outbid, solidsClearOfPlayer, panelDigits, refuser, timelineSwap } from './interplay.js';
import { clearSpot, ring, stallsSoFar } from './world/spot.js';

// Devappa's Bhutta (run 165, god mandate) — at four the
// light goes amber and Devappa lights his coals where the
// evening walkers pass. Corn turns over the brazier till
// nine, lemon and chilli salt rubbed in with half a lime,
// husks curled back like a handle. One cob per person per
// day is the house rule — the second never tastes like the
// first, he says, and he refuses to sell you a lesser
// memory. Smoke, sweetness, a little burn: dusk, edible.
export const BHUTTA_COST = 30;
const COAL_TALK = [
  'Devappa turns the cob a quarter at a time, never hurrying the coals. "Corn tells you when," he says. "People who rush it are eating charcoal and calling it dinner."',
  '"My mother sold bhutta outside a cinema in Mandya," he says. "Interval crowds, forty cobs in fifteen minutes. I learned arithmetic from her queue."',
  'A student asks for extra chilli and immediately regrets it in the first bite. Devappa is already holding out water. "The cob warned you," he says. "I translated."',
  'He remembers who takes lemon, who takes only salt, who pretends not to want one and circles back. "The circling ones," he says, "are my best customers. Hunger with manners."',
  '"Evening is the only honest hour," he says, fanning the coals. "Morning lies about the day. Night lies about tomorrow. Dusk just smells of smoke and tells the truth."',
  'Exam week the queue is silent and he salts more gently. "Less chilli when the heart is already burning," he says. "That is not cooking. That is mercy with a lime."',
  'Two friends split one cob kernel by kernel, arguing happily. Devappa watches like a referee who loves both teams. "Shared corn," he says. "Nobody has ever fought properly over shared corn."',
  '"A cob grows in a field I will never see," he says, "and ends in a hand I see every day. My whole life is the middle of that journey. It is enough."',
  'At nine he banks the coals and wraps the last cob for the watchman. "He walks all night so you can sleep," Devappa says. "The least the evening can do is feed him."',
  '"People think I sell corn," he says, shaking ash from the brazier. "I sell the walk home tasting of something. That is a bigger job than it sounds."',
];

export function sanitizeBhutta(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return { cobs: savedCount(r.cobs), helps: savedCount(r.helps),
    talks: savedCount(r.talks), lastCob: savedDay(r.lastCob),
    lastHelp: savedDay(r.lastHelp), lastTalk: savedDay(r.lastTalk) };
}

export function createBhutta(deps) {
  const { scene, world, spatial, player, api, state, save, say, spend,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const todayKey = () => today?.() ?? dayKeyOf();
  const hour = () => getHour?.() ?? 18;
  const openHours = () => { const h = hour(); return h >= 16 && h < 21; };
  const S = () => {
    const st = (state.bhutta ??= sanitizeBhutta(null));
    holdDays(st, todayKey(), 'lastCob', 'lastHelp', 'lastTalk');
    return st;
  };
  const busy = () => api.panelOpen || busyWorld(api);
  // Spent in effect too: a cob only feeds, fanning the coals
  // only comforts and energises — at full stats those acts
  // can only refuse, so they count spent and F yields. The talk
  // is the story act; it lands regardless, like every stall's.
  const fullHunger = () => (+state.hunger || 0) >= 100;
  const helpSpent = () => (+state.comfort || 0) >= 100 && (+state.energy || 0) >= 100;
  const spentAll = () => { const s = S(), t = todayKey();
    return (s.lastCob === t || fullHunger()) &&
      (s.lastHelp === t || helpSpent()) && s.lastTalk === t; };
  const talkToday = () => COAL_TALK[hash(todayKey()) % COAL_TALK.length];

  const home = place('Plaza') ?? place('PES Lawn');
  const apart = [...stallsSoFar(api), api.muse?.corner];
  const spot = home && clearSpot({ world, spatial }, home.x - 24, home.z + 20,
    { feet: [...ring(3.2), [1.7, -0.8], [2.21, -0.59], [1.19, -1.01], [0, 0], [-0.9, -0.7], [0.9, 0.7], [1.4, 0.9]], apart });
  const at = spot ? { ...spot, name: "Devappa's Bhutta" } : null;

  let group = null; const figures = [];
  const solidSpecs = []; let solidHandles = []; let fixtureHandles = null;
  if (at) {
    group = new THREE.Group(); group.name = 'bhutta-brazier';
    const mat = c => new THREE.MeshLambertMaterial({ color: c });
    const box = (w, h, d, c, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
      m.position.set(x, y, z); m.castShadow = true; group.add(m); return m;
    };
    // The brazier, sign and corn crate are fixtures of the corner;
    // Devappa and his evening customer keep four-till-nine hours.
    box(1.5, 0.1, 0.9, '#6e3a1e', 0, 0.72, 0); // brazier counter
    for (const [lx, lz] of [[-0.65, 0.35], [0.65, 0.35], [-0.65, -0.35], [0.65, -0.35]])
      box(0.07, 0.72, 0.07, '#3a2c1e', lx, 0.36, lz);
    box(0.62, 0.5, 0.62, '#2e2a28', -0.15, 0.95, 0); // the brazier, coals inside
    // The coal tray beside the brazier, embers at the lip.
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.26, 0.05, 12), mat('#3a332e'));
    tray.position.set(0.45, 0.8, 0.15); group.add(tray);
    for (let i = 0; i < 5; i++) {
      const spool = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 10), mat('#d96a2e'));
      spool.position.set(0.36 + (i % 3) * 0.13, 0.84, 0.08 + Math.floor(i / 3) * 0.13);
      spool.rotation.x = 0.1; spool.castShadow = true; group.add(spool);
    }
    // A row of cobs waiting their turn over the coals.
    const book = box(0.5, 0.02, 0.5, '#e8c85a', -0.15, 1.22, 0); book.rotation.y = 0.4;
    solidSpecs.push([0, 0, 0.85, 0.62, true]);
    const signPole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.7, 8), mat('#4a3a28'));
    signPole.position.set(1.7, 0.85, -0.8); signPole.castShadow = true; group.add(signPole);
    solidSpecs.push([1.7, -0.8, 0.15, 1.7, true]);
    const sign = box(1.2, 0.42, 0.06, '#6e3a1e', 1.7, 1.5, -0.8); sign.rotation.y = -0.4;
    // Board ends hang at head height: solid from birth (run 154's lesson).
    solidSpecs.push([2.21, -0.59, 0.18, 1.71, true], [1.19, -1.01, 0.18, 1.71, true]);
    // A crate of lemons and green husks, waiting their hour.
    const cushion = box(0.55, 0.18, 0.55, '#7a5c38', 1.4, 0.09, 0.9); cushion.rotation.y = 0.2;
    const cushion2 = box(0.5, 0.16, 0.5, '#f2ead8', 1.4, 0.26, 0.9); cushion2.rotation.y = -0.15;
    solidSpecs.push([1.4, 0.9, 0.42, 0.4, true]);
    const figure = (x, z, colour, face, skin) => {
      const g = new THREE.Group();
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.26, 0.66, 8), mat(colour));
      torso.position.y = 0.78; torso.castShadow = true; g.add(torso);
      const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.38, 0.42, 10), mat(colour));
      skirt.position.y = 0.24; g.add(skirt);
      const head2 = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), mat(skin));
      head2.position.y = 1.3; g.add(head2);
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), mat('#241a14'));
      hair.scale.set(1, 1.15, 1); hair.position.set(0, 1.34, -0.04); g.add(hair);
      g.position.set(x, 0, z); g.rotation.y = face;
      group.add(g); return g;
    };
    const devappa = figure(-0.9, -0.7, '#8a4a1e', 0.9, '#6e4526');
    devappa.userData.phase = 0.7; figures.push(devappa);
    solidSpecs.push([-0.9, -0.7, 0.36, 1.5]);
    const sitter = figure(0.9, 0.7, '#a85a2e', -2.2, '#8a5a3a');
    sitter.userData.phase = 2.6; figures.push(sitter);
    solidSpecs.push([0.9, 0.7, 0.36, 1.5]);
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
  }
  S();

  let cd = 0, seenDay = '', panelDay = '';
  const refuse = refuser(say), refuseSay = refuse.say;
  let swayT = Math.random() * 10;
  const syncTimeline = timelineSwap(state.bhutta, () => state.bhutta, () => {
    cd = 0; seenDay = ''; refuse.reset(); panelDay = '';
    S();
    if (api.panelKind === 'bhutta') closePanel();
  });
  const ct = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  function nearest() {
    if (!at || cd > 0 || !openHours() || busy() || spentAll() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.8 && Math.abs(at.y - player.pos.y) < 3)) return null;
    return outbid(api, 'bhutta', d) ? null : { d, kind: 'bhutta' };
  }

  function open() {
    syncTimeline();
    const s = S(), t = todayKey();
    panelDay = t;
    openPanel('bhutta', `
      <h3>Devappa's Bhutta</h3>
      <p class="gp-sub">four till nine · cobs roasted ${s.cobs} · coal helps ${s.helps} · coal talks ${s.talks}</p>
      <p class="gp-note">One cob per person per day is the house rule — the second never tastes like the first, he says. Lemon, chilli salt, smoke.</p>
      <button data-act="bh-eat"><span>A roasted cob (₹${BHUTTA_COST})${s.lastCob === t ? ' — eaten today' : fullHunger() ? ' — full already' : ''}</span><small>1</small></button>
      <button data-act="bh-help"><span>Help fan the coals and husk the cobs${s.lastHelp === t ? ' — helped today' : helpSpent() ? ' — full of energy and comfort' : ''}</span><small>2</small></button>
      <button data-act="bh-talk"><span>Hear the coal talk${s.lastTalk === t ? ' — heard today' : ''}</span><small>3</small></button>
      <button data-act="bh-leave-panel"><span>Leave him to his coals</span><small>Esc</small></button>`, act);
    return true;
  }

  const worldMovedOn = () => movedOn(api, at, player, { shut: !openHours() });

  function guard() {
    if (panelDay && panelDay !== todayKey()) {
      say('The coals are banked and the husks swept. Devappa is back at four tomorrow, when the light goes amber again.');
      cd = 6; closePanel(); return false;
    }
    if (worldMovedOn()) {
      say('Devappa lifts a cob as you drift off. "The coals wait," he says. "Dusk is patient. Come back hungry."');
      cd = 6; closePanel(); return false;
    }
    if (api.rewardsOff?.()) {
      say('Devappa would roast for you any evening, but not this one. (Rewards paused — nothing marked; even the muse respects the house rules.)');
      cd = 6; closePanel(); return false;
    }
    return true;
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true;
    if (api.panelKind !== 'bhutta') return false;
    const s = S(), t = todayKey();
    if (a === 'bh-leave-panel') { cd = 6; closePanel(); return true; }
    const kind = a === 'bh-eat' ? 'eat' : a === 'bh-help' ? 'help'
      : a === 'bh-talk' ? 'talk' : null;
    if (!kind) return false;
    if (!guard()) return true;
    const stamp = kind === 'eat' ? 'lastCob' : kind === 'help' ? 'lastHelp' : 'lastTalk';
    if (s[stamp] === t) {
      refuseSay(kind === 'eat' ? 'One cob a day is the house rule — tomorrow gets its own. Devappa nods at the smoke. Sit. Watch somebody else\'s evening improve.'
        : kind === 'help' ? 'The coals are fanned and the cobs husked. Devappa shakes ash from the brazier. "Tomorrow we light again, and you may supervise."'
        : 'You have heard today\'s coal talk. Devappa saves the rest for tomorrow\'s dusk, which will smell of smoke too.');
      return true;
    }
    if (kind === 'eat' && fullHunger()) {
      refuseSay('Full already — a cob would be wasted on you today. Devappa keeps the corn for somebody whose evening needs it more.');
      return true;
    }
    if (kind === 'help' && helpSpent()) {
      refuseSay('Full of energy, full of comfort — fanning the coals would be wasted on you today. Hear the coal talk instead; talk keeps longer.');
      return true;
    }
    const cost = kind === 'eat' ? BHUTTA_COST : 0;
    if (cost && !(spend ?? api.spend)?.(cost)) {
      refuseSay(`A cob is ₹${cost} and your pockets are echoing. Devappa shrugs kindly and turns the next cob — come back solvent, the coals keep.`);
      return true;
    }
    if (kind === 'eat') {
      s.cobs++; s.lastCob = t;
      state.hunger = clamp((+state.hunger || 0) + 18, 0, 100);
      state.comfort = clamp((+state.comfort || 0) + 10, 0, 100);
      state.energy = clamp((+state.energy || 0) + 4, 0, 100);
      say('Devappa turns your cob over the coals a quarter at a time, then rubs it down with half a lime dipped in chilli salt, husk curled back for a handle. Smoke and sweetness and a little burn. "Eat walking," he says. "Bhutta tastes best going somewhere."');
      sound?.blip?.('cash');
    } else if (kind === 'help') {
      s.helps++; s.lastHelp = t;
      state.energy = clamp((+state.energy || 0) + 6, 0, 100);
      state.comfort = clamp((+state.comfort || 0) + 6, 0, 100);
      say('You fan the coals the way he shows you — slow, even, never blowing ash into the corn — and husk the next row. "Good hands," Devappa says. "Patient ones. The coals notice patient hands."');
      sound?.blip?.('ok');
    } else {
      s.talks++; s.lastTalk = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say(talkToday());
      sound?.blip?.('ok');
    }
    api.gainXp(kind === 'eat' ? 5 : 4, "Devappa's Bhutta");
    if (kind === 'eat' && state.muse?.met) api.muse?.hearBhutta?.();
    cd = 6; save(); closePanel(); return true;
  }

  panelDigits(api, 'bhutta', ['bh-eat', 'bh-help', 'bh-talk'], act);

  api.onPanelClose?.(kind => {
    if (kind === 'bhutta') cd = Math.max(cd, 6);
  });

  function diaryHtml() {
    syncTimeline();
    const s = S(), t = todayKey();
    const left = [s.lastCob === t || fullHunger() ? null : 'a roasted cob',
      s.lastHelp === t || helpSpent() ? null : 'help fan the coals',
      s.lastTalk === t ? null : 'hear the coal talk'].filter(Boolean);
    const done = [s.lastCob === t ? 'cob eaten' : null,
      s.lastHelp === t ? 'coals fanned' : null,
      s.lastTalk === t ? 'talk heard' : null].filter(Boolean);
    const now = diaryNow({ at, zombie: api.zombie?.active, open: openHours(),
      spent: spentAll(), busy: busyWorld(api), lines: {
      noSpot: 'No corner of this campus would hold his brazier — the coals are glowing somewhere beyond the gates today.',
      zombie: 'The brazier stands cold and silent while the outbreak lasts — Devappa has taken his coals somewhere safer.',
      closed: `He lights the coals at four ${hour() < 16 ? 'this evening' : 'tomorrow evening'}, when the light goes amber.`,
      spent: `Nothing left at the brazier today${done.length ? ` — ${done.join(', ')}` : ''}. The coals glow on without you.`,
      busy: 'Devappa and his brazier are at the corner, but your day is spoken for — finish what you are in the middle of first.',
      open: `He is at the brazier now — ${left.join(', ')} still on offer.` } });
    return `<p class="gp-note"><b>Devappa's Bhutta</b> — corn over coals, lemon and chilli salt, four till nine. Cobs ${s.cobs}, coal helps ${s.helps}, coal talks ${s.talks}. ${now}</p>`;
  }

  return Object.assign(ct, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = todayKey();
      if (spentAll()) return 'Devappa — nothing left at the brazier today; the coals glow on without you';
      const left = [s.lastCob === t || fullHunger() ? null : 'a roasted cob',
        s.lastHelp === t || helpSpent() ? null : 'help fan the coals',
        s.lastTalk === t ? null : 'the coal talk'].filter(Boolean);
      return `Devappa at his brazier — ${left.join(', ')} still on offer`;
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
      // At nine the coals are banked; the brazier and sign are
      // fixtures of the corner and stay.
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
      if (group.visible && awake) {
        // Devappa leans over the coals; the customer holds very still.
        for (const f of figures)
          f.rotation.y = (f === figures[0] ? 0.9 : -2.2) +
            Math.sin(swayT * 0.7 + f.userData.phase) * 0.08;
      }
      if (api.panelKind === 'bhutta' && worldMovedOn()) {
        say('Devappa lifts a cob as you drift off. The coals wait, patient as ever.');
        cd = Math.max(cd, 6); closePanel();
      }
      if (mode !== 'play' || busy() || dialogueBusy?.() || !awake) return;
      const onFoot = !player.vehicle && !player.seat && !player.swimming && !player.flying;
      if (d <= 8 && onFoot && Math.abs(at.y - player.pos.y) < 4) seenDay = todayKey(); // already found it, same floor
      if (d < 20 && d > 8 && seenDay !== todayKey() && onFoot &&
          Math.abs(at.y - player.pos.y) < 4 && !spentAll() && greetingLane(api)) {
        seenDay = todayKey();
        say(S().lastCob === todayKey() || fullHunger()
          ? 'Across the plaza, woodsmoke and a brazier\'s glow — Devappa roasting somebody\'s evening, one turning cob at a time, like he always does.'
          : 'Across the plaza, Devappa is roasting corn over his coals — lemon, chilli salt, the whole dusk briefly tasting of smoke.');
      }
    },
  });
}
