import * as THREE from 'three';
import { clamp, dayKeyOf, hash, holdDays, savedCount, savedDay } from './util.js';
import { busyWorld, greetingLane, outbid, solidsClearOfPlayer, panelDigits, refuser, timelineSwap } from './interplay.js';
import { clearSpot, ring, stallsSoFar } from './world/spot.js';

// Farida's Mehndi Corner (run 155, god mandate) — fest season
// starts on people's hands before it starts anywhere else.
// Farida sets her low table in the plaza shade at eleven and
// draws till seven: peacocks, paisleys, one tiny hidden initial
// per palm for whoever is brave enough to ask. The cones are
// rolled fresh each morning, the henna is her grandmother's
// recipe, and she can tell from how still you sit whether the
// week has been kind to you.

export const MEHNDI_COST = 60;
const FEST_TALK = [
  'Farida tests a cone on her own wrist, one perfect dot. "Fresh," she says. "Yesterday\'s cone draws yesterday\'s lines. We are not doing that."',
  '"My grandmother drew brides in Mysuru," Farida says, not looking up. "Fifty years of palms. She said a hand tells the truth before the face learns how."',
  'A student asks for something simple and leaves with a peacock. "Simple is a starting point," Farida says. "The hand decides the rest."',
  'She keeps a notebook of designs people almost chose. "The brave version," she calls it. "Someday they come back for page two."',
  '"Sit still and think of something good," she tells a fidgeting first-year. "The colour comes darker when the heart is calm. That is not science. It works anyway."',
  'Fest week she draws till the light gives up. "Exams make hands shake," she says. "Fests make them hold still. I know which season I prefer."',
  'A boy asks for a tiny rocket on his wrist and pretends it is a joke. Farida draws it beautifully. "Jokes deserve good lines too," she says.',
  '"The stain fades in a week," she says, capping a cone. "That is the kindness of it. You get to choose again. Most things should work like that."',
  'At seven she rolls the last cones, counts the day in palms, and draws one small flower on her own hand. "For the artist," she says. "She also gets a fest."',
  '"People think I draw patterns," Farida says, wiping the table down. "I draw proof that somebody sat still and let the day be gentle for ten minutes."',
];

export function sanitizeMehndi(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return { palms: savedCount(r.palms), helps: savedCount(r.helps),
    talks: savedCount(r.talks), lastPalm: savedDay(r.lastPalm),
    lastHelp: savedDay(r.lastHelp), lastTalk: savedDay(r.lastTalk) };
}

export function createMehndi(deps) {
  const { scene, world, spatial, player, api, state, save, say, spend,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const todayKey = () => today?.() ?? dayKeyOf();
  const hour = () => getHour?.() ?? 15;
  const openHours = () => { const h = hour(); return h >= 11 && h < 19; };
  const S = () => {
    const st = (state.mehndi ??= sanitizeMehndi(null));
    holdDays(st, todayKey(), 'lastPalm', 'lastHelp', 'lastTalk');
    return st;
  };
  const busy = () => api.panelOpen || busyWorld(api);
  // Spent in effect too: a palm only comforts, helping with the
  // cones only comforts and energises — at full stats those acts
  // can only refuse, so they count spent and F yields. The talk
  // is the story act; it lands regardless, like every stall's.
  const fullHeart = () => (+state.comfort || 0) >= 100;
  const helpSpent = () => (+state.comfort || 0) >= 100 && (+state.energy || 0) >= 100;
  const spentAll = () => { const s = S(), t = todayKey();
    return (s.lastPalm === t || fullHeart()) &&
      (s.lastHelp === t || helpSpent()) && s.lastTalk === t; };
  const talkToday = () => FEST_TALK[hash(todayKey()) % FEST_TALK.length];

  const home = place('Plaza') ?? place('PES Lawn');
  const apart = [...stallsSoFar(api),
    api.kulfi?.at, api.pigeons?.at, api.balloon?.at, api.cat?.at, api.coconut?.at, api.chess?.at, api.paper?.at, api.puri?.at, api.flower?.at, api.parrot?.at,
    api.watchman?.at, api.ghost?.at, api.adda?.at, api.street?.at, api.lake?.at, api.muse?.corner];
  const spot = home && clearSpot({ world, spatial }, home.x - 14, home.z + 16,
    { feet: [...ring(3.2), [1.7, -0.8], [2.21, -0.59], [1.19, -1.01], [0, 0], [-0.9, -0.7], [0.9, 0.7], [1.4, 0.9]], apart });
  const at = spot ? { ...spot, name: "Farida's Mehndi Corner" } : null;

  let group = null; const figures = [];
  const solidSpecs = []; let solidHandles = []; let fixtureHandles = null;
  if (at) {
    group = new THREE.Group(); group.name = 'mehndi-corner';
    const mat = c => new THREE.MeshLambertMaterial({ color: c });
    const box = (w, h, d, c, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
      m.position.set(x, y, z); m.castShadow = true; group.add(m); return m;
    };
    // The low table, sign and cushion stack are fixtures of the
    // corner; Farida and her sitter keep eleven-till-seven hours.
    box(1.5, 0.12, 0.9, '#6e3b2e', 0, 0.42, 0); // low table top
    for (const [lx, lz] of [[-0.65, 0.35], [0.65, 0.35], [-0.65, -0.35], [0.65, -0.35]])
      box(0.09, 0.42, 0.09, '#4a2c20', lx, 0.21, lz);
    box(1.34, 0.03, 0.74, '#8a2f4b', 0, 0.5, 0); // fest cloth
    // Fresh cones in a brass tray, tips up like tiny rockets.
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.26, 0.05, 12), mat('#c9a227'));
    tray.position.set(-0.4, 0.55, 0.1); group.add(tray);
    for (let i = 0; i < 5; i++) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.24, 8), mat('#5a6e3a'));
      cone.position.set(-0.55 + (i % 3) * 0.16, 0.68, 0.02 + Math.floor(i / 3) * 0.16);
      cone.rotation.z = 0.25; cone.castShadow = true; group.add(cone);
    }
    // The design notebook, open at the brave version.
    const book = box(0.42, 0.04, 0.3, '#f2ead8', 0.35, 0.54, -0.1); book.rotation.y = -0.3;
    solidSpecs.push([0, 0, 0.85, 0.62, true]);
    const signPole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.7, 8), mat('#4a3a28'));
    signPole.position.set(1.7, 0.85, -0.8); signPole.castShadow = true; group.add(signPole);
    solidSpecs.push([1.7, -0.8, 0.15, 1.7, true]);
    const sign = box(1.2, 0.42, 0.06, '#8a2f4b', 1.7, 1.5, -0.8); sign.rotation.y = -0.4;
    // Board ends hang at head height: solid from birth (run 154's lesson).
    solidSpecs.push([2.21, -0.59, 0.18, 1.71, true], [1.19, -1.01, 0.18, 1.71, true]);
    // A stack of cushions for whoever is next, and whoever is brave.
    const cushion = box(0.55, 0.18, 0.55, '#c96a2e', 1.4, 0.09, 0.9); cushion.rotation.y = 0.2;
    const cushion2 = box(0.5, 0.16, 0.5, '#2e6a6e', 1.4, 0.26, 0.9); cushion2.rotation.y = -0.15;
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
    const farida = figure(-0.9, -0.7, '#8a2f4b', 0.9, '#7a4a2e');
    farida.userData.phase = 0.7; figures.push(farida);
    solidSpecs.push([-0.9, -0.7, 0.36, 1.5]);
    const sitter = figure(0.9, 0.7, '#2e5a8a', -2.2, '#8a5a3a');
    sitter.userData.phase = 2.6; figures.push(sitter);
    solidSpecs.push([0.9, 0.7, 0.36, 1.5]);
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
  }
  S();

  let cd = 0, seenDay = '', panelDay = '';
  const refuse = refuser(say), refuseSay = refuse.say;
  let swayT = Math.random() * 10;
  const syncTimeline = timelineSwap(state.mehndi, () => state.mehndi, () => {
    cd = 0; seenDay = ''; refuse.reset(); panelDay = '';
    S();
    if (api.panelKind === 'mehndi') closePanel();
  });
  const ct = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  function nearest() {
    if (!at || cd > 0 || !openHours() || busy() || spentAll() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.8 && Math.abs(at.y - player.pos.y) < 3)) return null;
    return outbid(api, 'mehndi', d) ? null : { d, kind: 'mehndi' };
  }

  function open() {
    syncTimeline();
    const s = S(), t = todayKey();
    panelDay = t;
    openPanel('mehndi', `
      <h3>Farida's Mehndi Corner</h3>
      <p class="gp-sub">eleven till seven · palms drawn ${s.palms} · cones helped with ${s.helps} · fest talks ${s.talks}</p>
      <p class="gp-note">Fest season starts on people's hands. Peacocks, paisleys, one tiny hidden initial if you are brave — sit still and think of something good.</p>
      <button data-act="mh-palm"><span>Mehndi on one palm (₹${MEHNDI_COST})${s.lastPalm === t ? ' — drawn today' : fullHeart() ? ' — full of comfort already' : ''}</span><small>1</small></button>
      <button data-act="mh-help"><span>Help roll the fresh cones${s.lastHelp === t ? ' — helped today' : helpSpent() ? ' — full of energy and comfort' : ''}</span><small>2</small></button>
      <button data-act="mh-talk"><span>Hear the fest talk${s.lastTalk === t ? ' — heard today' : ''}</span><small>3</small></button>
      <button data-act="mh-leave-panel"><span>Leave her to her peacocks</span><small>Esc</small></button>`, act);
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
      say('The table is folded and the cones are capped. Farida is back at eleven tomorrow, when the fest needs hands again.');
      cd = 6; closePanel(); return false;
    }
    if (worldMovedOn()) {
      say('Farida caps the cone mid-paisley as you drift off. "The peacock waits," she says. "Peacocks are patient. Come back still."');
      cd = 6; closePanel(); return false;
    }
    if (api.rewardsOff?.()) {
      say('Farida would draw for you any day, but not this one. (Rewards paused — nothing marked; even the peacock respects the house rules.)');
      cd = 6; closePanel(); return false;
    }
    return true;
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true;
    if (api.panelKind !== 'mehndi') return false;
    const s = S(), t = todayKey();
    if (a === 'mh-leave-panel') { cd = 6; closePanel(); return true; }
    const kind = a === 'mh-palm' ? 'palm' : a === 'mh-help' ? 'help'
      : a === 'mh-talk' ? 'talk' : null;
    if (!kind) return false;
    if (!guard()) return true;
    const stamp = kind === 'palm' ? 'lastPalm' : kind === 'help' ? 'lastHelp' : 'lastTalk';
    if (s[stamp] === t) {
      refuseSay(kind === 'palm' ? 'One palm a day is the house rule — the other hand keeps the mystery. Farida nods at the cushions. Sit. Watch somebody else be brave.'
        : kind === 'help' ? 'The cones are rolled and resting. Farida tests one on her wrist. "Fresh. Tomorrow we roll again, and you may supervise."'
        : 'You have heard today\'s fest talk. Farida saves the rest for tomorrow\'s eleven o\'clock, which will need hands too.');
      return true;
    }
    if (kind === 'palm' && fullHeart()) {
      refuseSay('Full of comfort already — a peacock would be wasted on you today. Farida keeps the cone for somebody whose week needs it more.');
      return true;
    }
    if (kind === 'help' && helpSpent()) {
      refuseSay('Full of energy, full of comfort — rolling cones would be wasted on you today. Hear the fest talk instead; talk stains darker.');
      return true;
    }
    const cost = kind === 'palm' ? MEHNDI_COST : 0;
    if (cost && !(spend ?? api.spend)?.(cost)) {
      refuseSay(`A palm is ₹${cost} and your pockets are echoing. Farida shrugs kindly and turns to the next hand — come back solvent, the peacock keeps.`);
      return true;
    }
    if (kind === 'palm') {
      s.palms++; s.lastPalm = t;
      state.comfort = clamp((+state.comfort || 0) + 12, 0, 100);
      say('You sit still and think of something good while Farida draws — a peacock uncurling across your palm, paisleys at the fingers, one tiny initial hidden where only you will find it. "Ten minutes gentle," she says. "The colour will tell on you kindly."');
      sound?.blip?.('cash');
    } else if (kind === 'help') {
      s.helps++; s.lastHelp = t;
      state.energy = clamp((+state.energy || 0) + 6, 0, 100);
      state.comfort = clamp((+state.comfort || 0) + 6, 0, 100);
      say('You roll the fresh cones the way she shows you — tight tip, no air, grandmother-approved. "Good hands," Farida says. "Steady ones. The fest notices steady hands."');
      sound?.blip?.('ok');
    } else {
      s.talks++; s.lastTalk = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say(talkToday());
      sound?.blip?.('ok');
    }
    api.gainXp(kind === 'palm' ? 5 : 4, "Farida's Mehndi Corner");
    if (kind === 'palm' && state.muse?.met) api.muse?.hearMehndi?.();
    cd = 6; save(); closePanel(); return true;
  }

  panelDigits(api, 'mehndi', ['mh-palm', 'mh-help', 'mh-talk'], act);

  api.onPanelClose?.(kind => {
    if (kind === 'mehndi') cd = Math.max(cd, 6);
  });

  function diaryHtml() {
    syncTimeline();
    const s = S(), t = todayKey();
    const left = [s.lastPalm === t || fullHeart() ? null : 'mehndi on one palm',
      s.lastHelp === t || helpSpent() ? null : 'help roll the cones',
      s.lastTalk === t ? null : 'hear the fest talk'].filter(Boolean);
    const done = [s.lastPalm === t ? 'palm drawn' : null,
      s.lastHelp === t ? 'cones rolled' : null,
      s.lastTalk === t ? 'talk heard' : null].filter(Boolean);
    const now = !at
      ? 'No corner of this campus would hold her table — the peacocks are drawn somewhere beyond the gates today.'
      : api.zombie?.active
      ? 'The table stands folded and silent while the outbreak lasts — Farida has taken her cones somewhere safer.'
      : !openHours()
      ? `She sets the table at eleven ${hour() < 11 ? 'this morning' : 'tomorrow morning'}, when the fest needs hands.`
      : spentAll() ? `Nothing left at the corner today${done.length ? ` — ${done.join(', ')}` : ''}. The peacocks dry on without you.`
      : busyWorld(api)
      ? 'Farida and her cones are at the corner, but your day is spoken for — finish what you are in the middle of first.'
      : `She is at the corner now — ${left.join(', ')} still on offer.`;
    return `<p class="gp-note"><b>Farida's Mehndi Corner</b> — fest-season hands, eleven till seven. Palms ${s.palms}, cone helps ${s.helps}, fest talks ${s.talks}. ${now}</p>`;
  }

  return Object.assign(ct, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = todayKey();
      if (spentAll()) return 'Farida — nothing left at the corner today; the peacocks dry on without you';
      const left = [s.lastPalm === t || fullHeart() ? null : 'a palm of mehndi',
        s.lastHelp === t || helpSpent() ? null : 'help roll cones',
        s.lastTalk === t ? null : 'the fest talk'].filter(Boolean);
      return `Farida's Mehndi Corner — ${left.join(', ')} still on offer`;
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
      // At seven the cones are capped; the table and sign are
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
        // Farida leans in over the palm; the sitter holds very still.
        for (const f of figures)
          f.rotation.y = (f === figures[0] ? 0.9 : -2.2) +
            Math.sin(swayT * 0.7 + f.userData.phase) * 0.08;
      }
      if (api.panelKind === 'mehndi' && worldMovedOn()) {
        say('Farida caps the cone as you drift off. The peacock waits, patient as ever.');
        cd = Math.max(cd, 6); closePanel();
      }
      if (mode !== 'play' || busy() || dialogueBusy?.() || !awake) return;
      const onFoot = !player.vehicle && !player.seat && !player.swimming && !player.flying;
      if (d <= 8 && onFoot && Math.abs(at.y - player.pos.y) < 4) seenDay = todayKey(); // already found it, same floor
      if (d < 20 && d > 8 && seenDay !== todayKey() && onFoot &&
          Math.abs(at.y - player.pos.y) < 4 && !spentAll() && greetingLane(api)) {
        seenDay = todayKey();
        say(S().lastPalm === todayKey() || fullHeart()
          ? 'Across the plaza shade, a low table and a brass tray of cones — Farida drawing peacocks on somebody\'s palm, the fest starting on hands first, like it always does.'
          : 'Across the plaza shade, Farida is drawing peacocks at her mehndi corner — fresh cones, fest-season hands, one tiny hidden initial for the brave.');
      }
    },
  });
}
