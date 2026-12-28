import * as THREE from 'three';
import { clamp, dayKeyOf, hash, holdDays, savedCount, savedDay } from './util.js';
import { busyWorld, movedOn, diaryNow, greetingLane, outbid, solidsClearOfPlayer, panelDigits, refuser, timelineSwap } from './interplay.js';
import { clearSpot, ring, stallsSoFar } from './world/spot.js';

// Yusuf's Fruit Cart (run 167, god mandate) — at nine he
// wheels the cart into the shade and stacks the day in
// pyramids: bananas first, then oranges, guavas when the
// season is kind. One bunch per person per day is the house
// rule — fruit is for sharing, he says, and a second bunch
// means somebody near you went without. He polishes every
// apple on his sleeve like it is going somewhere important.
export const FRUIT_COST = 50;
const CART_TALK = [
  'Yusuf weighs a bunch in his palm without looking at the scale. "Two hundred grams of honesty," he says. "The scale agrees with me. It has learned."',
  '"My father sold fruit outside a school in Mysuru," he says. "Children with one rupee and big plans. I learned change-making and mercy in the same queue."',
  'A student asks which banana is ripest and Yusuf hands over the whole bunch. "They ripen together," he says. "Like a hostel. One goes soft, the rest follow by Friday."',
  'He remembers who likes guava with salt, who takes oranges for a roommate, who pretends to browse and buys for the whole bench. "Fruit for other people," he says. "That is the best kind of regular."',
  '"Morning fruit is a promise," he says, polishing an apple on his sleeve. "Evening fruit is an apology. Both work. The promise is cheaper."',
  'Exam week he keeps a crate of the small sweet bananas by the till, free for anyone who looks like the syllabus won. "Brain food," he says. "The brain knows. It sends them to me."',
  'Two friends split a bunch banana by banana, keeping count like accountants. Yusuf watches, delighted. "Shared fruit," he says. "Nobody has ever failed an exam on shared fruit. Probably."',
  '"A banana grows in a grove I will never see," he says, "and ends in a hand I see every day. My whole life is the middle of that journey. It is enough."',
  'At six he packs the cart and leaves the bruised oranges by the wall for the crows. "They wait all day politely," Yusuf says. "Politeness should be fed."',
  '"People think I sell fruit," he says, stacking the last pyramid. "I sell the day starting properly. That is a bigger job than it sounds."',
];

export function sanitizeFruit(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return { bunches: savedCount(r.bunches), helps: savedCount(r.helps),
    talks: savedCount(r.talks), lastBunch: savedDay(r.lastBunch),
    lastHelp: savedDay(r.lastHelp), lastTalk: savedDay(r.lastTalk) };
}

export function createFruit(deps) {
  const { scene, world, spatial, player, api, state, save, say, spend,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const todayKey = () => today?.() ?? dayKeyOf();
  const hour = () => getHour?.() ?? 12;
  const openHours = () => { const h = hour(); return h >= 9 && h < 18; };
  const S = () => {
    const st = (state.fruit ??= sanitizeFruit(null));
    holdDays(st, todayKey(), 'lastBunch', 'lastHelp', 'lastTalk');
    return st;
  };
  const busy = () => api.panelOpen || busyWorld(api);
  // Spent in effect too: a bunch only feeds, stacking the fruit
  // only comforts and energises — at full stats those acts
  // can only refuse, so they count spent and F yields. The talk
  // is the story act; it lands regardless, like every stall's.
  const fullHunger = () => (+state.hunger || 0) >= 100;
  const helpSpent = () => (+state.comfort || 0) >= 100 && (+state.energy || 0) >= 100;
  const spentAll = () => { const s = S(), t = todayKey();
    return (s.lastBunch === t || fullHunger()) &&
      (s.lastHelp === t || helpSpent()) && s.lastTalk === t; };
  const talkToday = () => CART_TALK[hash(todayKey()) % CART_TALK.length];

  const home = place('Plaza') ?? place('PES Lawn');
  const apart = [...stallsSoFar(api), api.muse?.corner];
  const spot = home && clearSpot({ world, spatial }, home.x + 28, home.z - 18,
    { feet: [...ring(3.2), [1.7, -0.8], [2.21, -0.59], [1.19, -1.01], [0, 0], [-0.9, -0.7], [0.9, 0.7], [1.4, 0.9]], apart });
  const at = spot ? { ...spot, name: "Yusuf's Fruit Cart" } : null;

  let group = null; const figures = [];
  const solidSpecs = []; let solidHandles = []; let fixtureHandles = null;
  if (at) {
    group = new THREE.Group(); group.name = 'fruit-cart';
    const mat = c => new THREE.MeshLambertMaterial({ color: c });
    const box = (w, h, d, c, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
      m.position.set(x, y, z); m.castShadow = true; group.add(m); return m;
    };
    // The cart, sign and fruit crate are fixtures of the corner;
    // Yusuf and his midday customer keep nine-till-six hours.
    box(1.5, 0.1, 0.9, '#2e5e3a', 0, 0.72, 0); // cart counter, painted green
    for (const [lx, lz] of [[-0.65, 0.35], [0.65, 0.35], [-0.65, -0.35], [0.65, -0.35]])
      box(0.07, 0.72, 0.07, '#3a2c1e', lx, 0.36, lz);
    box(0.62, 0.5, 0.62, '#7a5c38', -0.15, 0.95, 0); // the banana crate, stacked high
    // The orange tray beside the crate, fruit at the lip.
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.26, 0.05, 12), mat('#3a332e'));
    tray.position.set(0.45, 0.8, 0.15); group.add(tray);
    for (let i = 0; i < 5; i++) {
      const spool = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 10), mat('#e8862e'));
      spool.position.set(0.36 + (i % 3) * 0.13, 0.84, 0.08 + Math.floor(i / 3) * 0.13);
      spool.rotation.x = 0.1; spool.castShadow = true; group.add(spool);
    }
    // A bunch laid out on top, ripening in the shade.
    const book = box(0.5, 0.02, 0.5, '#e8c85a', -0.15, 1.22, 0); book.rotation.y = 0.4;
    solidSpecs.push([0, 0, 0.85, 0.62, true]);
    const signPole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.7, 8), mat('#4a3a28'));
    signPole.position.set(1.7, 0.85, -0.8); signPole.castShadow = true; group.add(signPole);
    solidSpecs.push([1.7, -0.8, 0.15, 1.7, true]);
    const sign = box(1.2, 0.42, 0.06, '#2e5e3a', 1.7, 1.5, -0.8); sign.rotation.y = -0.4;
    // Board ends hang at head height: solid from birth (run 154's lesson).
    solidSpecs.push([2.21, -0.59, 0.18, 1.71, true], [1.19, -1.01, 0.18, 1.71, true]);
    // A crate of guavas under a cloth, waiting their hour.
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
    const yusuf = figure(-0.9, -0.7, '#2e5e3a', 0.9, '#6e4526');
    yusuf.userData.phase = 0.7; figures.push(yusuf);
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
  const syncTimeline = timelineSwap(state.fruit, () => state.fruit, () => {
    cd = 0; seenDay = ''; refuse.reset(); panelDay = '';
    S();
    if (api.panelKind === 'fruit') closePanel();
  });
  const ct = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  function nearest() {
    if (!at || cd > 0 || !openHours() || busy() || spentAll() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.8 && Math.abs(at.y - player.pos.y) < 3)) return null;
    return outbid(api, 'fruit', d) ? null : { d, kind: 'fruit' };
  }

  function open() {
    syncTimeline();
    const s = S(), t = todayKey();
    panelDay = t;
    openPanel('fruit', `
      <h3>Yusuf's Fruit Cart</h3>
      <p class="gp-sub">nine till six · bunches taken ${s.bunches} · cart helps ${s.helps} · cart talks ${s.talks}</p>
      <p class="gp-note">One bunch per person per day is the house rule — fruit is for sharing, he says, and a second bunch means somebody near you went without.</p>
      <button data-act="fr-eat"><span>A bunch of bananas (₹${FRUIT_COST})${s.lastBunch === t ? ' — eaten today' : fullHunger() ? ' — full already' : ''}</span><small>1</small></button>
      <button data-act="fr-help"><span>Help stack and polish the fruit${s.lastHelp === t ? ' — helped today' : helpSpent() ? ' — full of energy and comfort' : ''}</span><small>2</small></button>
      <button data-act="fr-talk"><span>Hear the cart talk${s.lastTalk === t ? ' — heard today' : ''}</span><small>3</small></button>
      <button data-act="fr-leave-panel"><span>Leave him to his pyramids</span><small>Esc</small></button>`, act);
    return true;
  }

  const worldMovedOn = () => movedOn(api, at, player, { shut: !openHours() });

  function guard() {
    if (panelDay && panelDay !== todayKey()) {
      say('The cart is packed and the cloth folded. Yusuf is back at nine tomorrow, when the shade reaches the corner again.');
      cd = 6; closePanel(); return false;
    }
    if (worldMovedOn()) {
      say('Yusuf lifts a bunch as you drift off. "The fruit waits," he says. "Shade is patient. Come back hungry."');
      cd = 6; closePanel(); return false;
    }
    if (api.rewardsOff?.()) {
      say('Yusuf would pick a bunch for you any day, but not this one. (Rewards paused — nothing marked; even the muse respects the house rules.)');
      cd = 6; closePanel(); return false;
    }
    return true;
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true;
    if (api.panelKind !== 'fruit') return false;
    const s = S(), t = todayKey();
    if (a === 'fr-leave-panel') { cd = 6; closePanel(); return true; }
    const kind = a === 'fr-eat' ? 'eat' : a === 'fr-help' ? 'help'
      : a === 'fr-talk' ? 'talk' : null;
    if (!kind) return false;
    if (!guard()) return true;
    const stamp = kind === 'eat' ? 'lastBunch' : kind === 'help' ? 'lastHelp' : 'lastTalk';
    if (s[stamp] === t) {
      refuseSay(kind === 'eat' ? 'One bunch a day is the house rule — tomorrow gets its own. Yusuf nods at the pyramids. Sit. Watch somebody else\'s day start properly.'
        : kind === 'help' ? 'The fruit is stacked and polished. Yusuf folds the cloth over the guavas. "Tomorrow we stack again, and you may supervise."'
        : 'You have heard today\'s cart talk. Yusuf saves the rest for tomorrow\'s shade, which will smell of oranges too.');
      return true;
    }
    if (kind === 'eat' && fullHunger()) {
      refuseSay('Full already — a bunch would be wasted on you today. Yusuf keeps the bananas for somebody whose day needs them more.');
      return true;
    }
    if (kind === 'help' && helpSpent()) {
      refuseSay('Full of energy, full of comfort — stacking fruit would be wasted on you today. Hear the cart talk instead; talk keeps longer.');
      return true;
    }
    const cost = kind === 'eat' ? FRUIT_COST : 0;
    if (cost && !(spend ?? api.spend)?.(cost)) {
      refuseSay(`A bunch is ₹${cost} and your pockets are echoing. Yusuf shrugs kindly and polishes the next apple — come back solvent, the fruit keeps.`);
      return true;
    }
    if (kind === 'eat') {
      s.bunches++; s.lastBunch = t;
      state.hunger = clamp((+state.hunger || 0) + 16, 0, 100);
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      state.energy = clamp((+state.energy || 0) + 6, 0, 100);
      say('Yusuf picks the bunch that will be perfect by evening, wraps the stem in newspaper, and refuses the bruised one you pointed at. "That one is for the crows," he says. "You get the good day. Share it."');
      sound?.blip?.('cash');
    } else if (kind === 'help') {
      s.helps++; s.lastHelp = t;
      state.energy = clamp((+state.energy || 0) + 6, 0, 100);
      state.comfort = clamp((+state.comfort || 0) + 6, 0, 100);
      say('You stack oranges the way he shows you — heavy ones low, bruised ones out, every apple polished on a sleeve — and the pyramid stands. "Good hands," Yusuf says. "Patient ones. Fruit notices patient hands."');
      sound?.blip?.('ok');
    } else {
      s.talks++; s.lastTalk = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say(talkToday());
      sound?.blip?.('ok');
    }
    api.gainXp(kind === 'eat' ? 5 : 4, "Yusuf's Fruit Cart");
    if (kind === 'eat' && state.muse?.met) api.muse?.hearFruit?.();
    cd = 6; save(); closePanel(); return true;
  }

  panelDigits(api, 'fruit', ['fr-eat', 'fr-help', 'fr-talk'], act);

  api.onPanelClose?.(kind => {
    if (kind === 'fruit') cd = Math.max(cd, 6);
  });

  function diaryHtml() {
    syncTimeline();
    const s = S(), t = todayKey();
    const left = [s.lastBunch === t || fullHunger() ? null : 'a bunch of bananas',
      s.lastHelp === t || helpSpent() ? null : 'help stack the fruit',
      s.lastTalk === t ? null : 'hear the cart talk'].filter(Boolean);
    const done = [s.lastBunch === t ? 'bunch taken' : null,
      s.lastHelp === t ? 'fruit stacked' : null,
      s.lastTalk === t ? 'talk heard' : null].filter(Boolean);
    const now = diaryNow({ at, zombie: api.zombie?.active, open: openHours(),
      spent: spentAll(), busy: busyWorld(api), lines: {
      noSpot: 'No corner of this campus would hold his cart — the pyramids are stacked somewhere beyond the gates today.',
      zombie: 'The cart stands covered and silent while the outbreak lasts — Yusuf has wheeled his fruit somewhere safer.',
      closed: `He wheels the cart in at nine ${hour() < 9 ? 'this morning' : 'tomorrow morning'}, when the shade reaches the corner.`,
      spent: `Nothing left at the cart today${done.length ? ` — ${done.join(', ')}` : ''}. The pyramids stand on without you.`,
      busy: 'Yusuf and his cart are at the corner, but your day is spoken for — finish what you are in the middle of first.',
      open: `He is at the cart now — ${left.join(', ')} still on offer.` } });
    return `<p class="gp-note"><b>Yusuf's Fruit Cart</b> — bananas, oranges and guavas in the shade, nine till six. Bunches ${s.bunches}, cart helps ${s.helps}, cart talks ${s.talks}. ${now}</p>`;
  }

  return Object.assign(ct, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = todayKey();
      if (spentAll()) return 'Yusuf — nothing left at the cart today; the pyramids stand on without you';
      const left = [s.lastBunch === t || fullHunger() ? null : 'a bunch of bananas',
        s.lastHelp === t || helpSpent() ? null : 'help stack the fruit',
        s.lastTalk === t ? null : 'the cart talk'].filter(Boolean);
      return `Yusuf at his cart — ${left.join(', ')} still on offer`;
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
      // At six the cart is packed; the cart and sign are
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
        // Yusuf leans over the pyramids; the customer holds very still.
        for (const f of figures)
          f.rotation.y = (f === figures[0] ? 0.9 : -2.2) +
            Math.sin(swayT * 0.7 + f.userData.phase) * 0.08;
      }
      if (api.panelKind === 'fruit' && worldMovedOn()) {
        say('Yusuf lifts a bunch as you drift off. The fruit waits, patient as ever.');
        cd = Math.max(cd, 6); closePanel();
      }
      if (mode !== 'play' || busy() || dialogueBusy?.() || !awake) return;
      const onFoot = !player.vehicle && !player.seat && !player.swimming && !player.flying;
      if (d <= 8 && onFoot && Math.abs(at.y - player.pos.y) < 4) seenDay = todayKey(); // already found it, same floor
      if (d < 20 && d > 8 && seenDay !== todayKey() && onFoot &&
          Math.abs(at.y - player.pos.y) < 4 && !spentAll() && greetingLane(api)) {
        seenDay = todayKey();
        say(S().lastBunch === todayKey() || fullHunger()
          ? 'Across the plaza, pyramids of oranges in the shade — Yusuf stacking somebody\'s day properly, one polished apple at a time, like he always does.'
          : 'Across the plaza, Yusuf is stacking bananas at his cart — oranges, guavas, the whole morning briefly smelling of fruit.');
      }
    },
  });
}
