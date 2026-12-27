import * as THREE from 'three';
import { clamp, dayKeyOf, hash, holdDays, savedCount, savedDay } from './util.js';
import { busyWorld, movedOn, diaryNow, greetingLane, outbid, solidsClearOfPlayer, panelDigits, refuser, timelineSwap } from './interplay.js';
import { clearSpot, ring, stallsSoFar } from './world/spot.js';

// Girish's Sugarcane Press (run 162, god mandate) — by eight
// the plaza is already warm and the first lectures are
// losing people. Girish sets his press where the shade will
// be at noon, a bundle of cane leaning like green spears,
// and crushes sweetness out of stalks till four. One glass
// per person per day is the house rule — sugar is a loan,
// he says, and the afternoon collects. Ginger, lemon, a
// pinch of salt: the whole day, briefly, tastes possible.
export const CANE_COST = 40;
const PRESS_TALK = [
  'Girish feeds a stalk through twice and nods at the second pass. "First crush is for the juice," he says. "Second is for my pride. The stalk keeps nothing from me."',
  '"My father pressed cane outside a bus stand for thirty years," Girish says. "He could tell a bad stalk by its sound. I am still learning the language."',
  'A student asks for no ice, extra ginger, and gets both without being asked twice. "You had a morning," Girish says. "The glass knows."',
  'He remembers every regular\'s order and most of their deadlines. "Less sweet, more lemon, viva at two," he recites. "The press hears everything. The press repeats nothing."',
  '"Sweetness is not the opposite of hard work," he says, handing yours over. "It is what hard work is for. Students forget the second half."',
  'Exam week the queue bends round the plaza by nine. "Everyone is thirsty when they are scared," Girish says. "The quiet ones at the back — those I pour first, whatever the queue says."',
  'A girl buys two glasses and drinks one slowly, looking at the gate. Girish wraps the second in a leaf cup. "For whoever is coming," he says. "When they are ready."',
  '"Cane grows a year for one glass," he says. "A year of sun for thirty seconds of sweet. Students also. Nobody claps for the growing."',
  'At four he washes the rollers down and stacks the spent stalks for the cattle man. "Nothing wasted," he says. "Even the fibre feeds somebody. Remember that at placement time."',
  '"People think I sell juice," Girish says, wiping the counter. "I sell the part of the day where it tastes possible again. That is a bigger job than it sounds."',
];

export function sanitizeCane(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return { glasses: savedCount(r.glasses), helps: savedCount(r.helps),
    talks: savedCount(r.talks), lastGlass: savedDay(r.lastGlass),
    lastHelp: savedDay(r.lastHelp), lastTalk: savedDay(r.lastTalk) };
}

export function createCane(deps) {
  const { scene, world, spatial, player, api, state, save, say, spend,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const todayKey = () => today?.() ?? dayKeyOf();
  const hour = () => getHour?.() ?? 11;
  const openHours = () => { const h = hour(); return h >= 8 && h < 16; };
  const S = () => {
    const st = (state.cane ??= sanitizeCane(null));
    holdDays(st, todayKey(), 'lastGlass', 'lastHelp', 'lastTalk');
    return st;
  };
  const busy = () => api.panelOpen || busyWorld(api);
  // Spent in effect too: juice only energises, feeding the press
  // only comforts and energises — at full stats those acts
  // can only refuse, so they count spent and F yields. The talk
  // is the story act; it lands regardless, like every stall's.
  const fullEnergy = () => (+state.energy || 0) >= 100;
  const helpSpent = () => (+state.comfort || 0) >= 100 && (+state.energy || 0) >= 100;
  const spentAll = () => { const s = S(), t = todayKey();
    return (s.lastGlass === t || fullEnergy()) &&
      (s.lastHelp === t || helpSpent()) && s.lastTalk === t; };
  const talkToday = () => PRESS_TALK[hash(todayKey()) % PRESS_TALK.length];

  const home = place('Plaza') ?? place('PES Lawn');
  const apart = [...stallsSoFar(api), api.muse?.corner];
  const spot = home && clearSpot({ world, spatial }, home.x + 26, home.z - 18,
    { feet: [...ring(3.2), [1.7, -0.8], [2.21, -0.59], [1.19, -1.01], [0, 0], [-0.9, -0.7], [0.9, 0.7], [1.4, 0.9]], apart });
  const at = spot ? { ...spot, name: "Girish's Sugarcane Press" } : null;

  let group = null; const figures = [];
  const solidSpecs = []; let solidHandles = []; let fixtureHandles = null;
  if (at) {
    group = new THREE.Group(); group.name = 'cane-press';
    const mat = c => new THREE.MeshLambertMaterial({ color: c });
    const box = (w, h, d, c, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
      m.position.set(x, y, z); m.castShadow = true; group.add(m); return m;
    };
    // The press, sign and cane bundle are fixtures of the corner;
    // Girish and his thirsty customer keep eight-till-four hours.
    box(1.5, 0.1, 0.9, '#5a6e2e', 0, 0.72, 0); // press counter
    for (const [lx, lz] of [[-0.65, 0.35], [0.65, 0.35], [-0.65, -0.35], [0.65, -0.35]])
      box(0.07, 0.72, 0.07, '#3a2c1e', lx, 0.36, lz);
    box(0.62, 0.5, 0.62, '#3c4a3a', -0.15, 0.95, 0); // the press housing, rollers inside
    // The juice jug beside the press, frothing at the lip.
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.26, 0.05, 12), mat('#8a8f94'));
    tray.position.set(0.45, 0.8, 0.15); group.add(tray);
    for (let i = 0; i < 5; i++) {
      const spool = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 10), mat('#c9cdd1'));
      spool.position.set(0.36 + (i % 3) * 0.13, 0.84, 0.08 + Math.floor(i / 3) * 0.13);
      spool.rotation.x = 0.1; spool.castShadow = true; group.add(spool);
    }
    // A bundle of cane leaning green against the counter.
    const book = box(0.5, 0.02, 0.5, '#7a9a3a', -0.15, 1.22, 0); book.rotation.y = 0.4;
    solidSpecs.push([0, 0, 0.85, 0.62, true]);
    const signPole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.7, 8), mat('#4a3a28'));
    signPole.position.set(1.7, 0.85, -0.8); signPole.castShadow = true; group.add(signPole);
    solidSpecs.push([1.7, -0.8, 0.15, 1.7, true]);
    const sign = box(1.2, 0.42, 0.06, '#5a6e2e', 1.7, 1.5, -0.8); sign.rotation.y = -0.4;
    // Board ends hang at head height: solid from birth (run 154's lesson).
    solidSpecs.push([2.21, -0.59, 0.18, 1.71, true], [1.19, -1.01, 0.18, 1.71, true]);
    // A crate of lemons and ginger, washed and waiting.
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
    const girish = figure(-0.9, -0.7, '#2e6e5a', 0.9, '#6e4526');
    girish.userData.phase = 0.7; figures.push(girish);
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
  const syncTimeline = timelineSwap(state.cane, () => state.cane, () => {
    cd = 0; seenDay = ''; refuse.reset(); panelDay = '';
    S();
    if (api.panelKind === 'cane') closePanel();
  });
  const ct = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  function nearest() {
    if (!at || cd > 0 || !openHours() || busy() || spentAll() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.8 && Math.abs(at.y - player.pos.y) < 3)) return null;
    return outbid(api, 'cane', d) ? null : { d, kind: 'cane' };
  }

  function open() {
    syncTimeline();
    const s = S(), t = todayKey();
    panelDay = t;
    openPanel('cane', `
      <h3>Girish's Sugarcane Press</h3>
      <p class="gp-sub">eight till four · glasses poured ${s.glasses} · press helps ${s.helps} · press talks ${s.talks}</p>
      <p class="gp-note">One glass per person per day is the house rule — sugar is a loan, he says, and the afternoon collects. Ginger, lemon, a pinch of salt.</p>
      <button data-act="cn-eat"><span>A glass of cane juice (₹${CANE_COST})${s.lastGlass === t ? ' — drunk today' : fullEnergy() ? ' — full already' : ''}</span><small>1</small></button>
      <button data-act="cn-help"><span>Help feed the press and stack the stalks${s.lastHelp === t ? ' — helped today' : helpSpent() ? ' — full of energy and comfort' : ''}</span><small>2</small></button>
      <button data-act="cn-talk"><span>Hear the press talk${s.lastTalk === t ? ' — heard today' : ''}</span><small>3</small></button>
      <button data-act="cn-leave-panel"><span>Leave him to his press</span><small>Esc</small></button>`, act);
    return true;
  }

  const worldMovedOn = () => movedOn(api, at, player, { shut: !openHours() });

  function guard() {
    if (panelDay && panelDay !== todayKey()) {
      say('The press is washed down and the stalks stacked. Girish is back at eight tomorrow, when the day gets thirsty again.');
      cd = 6; closePanel(); return false;
    }
    if (worldMovedOn()) {
      say('Girish lifts a stalk as you drift off. "The press waits," he says. "Cane is patient. Come back thirsty."');
      cd = 6; closePanel(); return false;
    }
    if (api.rewardsOff?.()) {
      say('Girish would pour for you any day, but not this one. (Rewards paused — nothing marked; even the muse respects the house rules.)');
      cd = 6; closePanel(); return false;
    }
    return true;
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true;
    if (api.panelKind !== 'cane') return false;
    const s = S(), t = todayKey();
    if (a === 'cn-leave-panel') { cd = 6; closePanel(); return true; }
    const kind = a === 'cn-eat' ? 'eat' : a === 'cn-help' ? 'help'
      : a === 'cn-talk' ? 'talk' : null;
    if (!kind) return false;
    if (!guard()) return true;
    const stamp = kind === 'eat' ? 'lastGlass' : kind === 'help' ? 'lastHelp' : 'lastTalk';
    if (s[stamp] === t) {
      refuseSay(kind === 'eat' ? 'One glass a day is the house rule — tomorrow gets its own. Girish nods at the shade. Sit. Watch somebody else be sweetened.'
        : kind === 'help' ? 'The press is fed and the stalks are stacked. Girish runs a thumb over the rollers. "Tomorrow we crush again, and you may supervise."'
        : 'You have heard today\'s press talk. Girish saves the rest for tomorrow\'s eight o\'clock, which will be thirsty too.');
      return true;
    }
    if (kind === 'eat' && fullEnergy()) {
      refuseSay('Full of energy already — a glass would be wasted on you today. Girish keeps the cane for somebody whose day needs it more.');
      return true;
    }
    if (kind === 'help' && helpSpent()) {
      refuseSay('Full of energy, full of comfort — feeding the press would be wasted on you today. Hear the press talk instead; talk keeps longer.');
      return true;
    }
    const cost = kind === 'eat' ? CANE_COST : 0;
    if (cost && !(spend ?? api.spend)?.(cost)) {
      refuseSay(`A glass is ₹${cost} and your pockets are echoing. Girish shrugs kindly and turns to the next stalk — come back solvent, the cane keeps.`);
      return true;
    }
    if (kind === 'eat') {
      s.glasses++; s.lastGlass = t;
      state.energy = clamp((+state.energy || 0) + 16, 0, 100);
      state.hunger = clamp((+state.hunger || 0) + 8, 0, 100);
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say('Girish feeds the stalk through twice, ginger and lemon in the second pass, and pours it frothing over ice with a pinch of salt. Green-gold, cold enough to hurt pleasantly. "Drink while it argues with the heat," he says. "Sweetness waits for nobody."');
      sound?.blip?.('cash');
    } else if (kind === 'help') {
      s.helps++; s.lastHelp = t;
      state.energy = clamp((+state.energy || 0) + 6, 0, 100);
      state.comfort = clamp((+state.comfort || 0) + 6, 0, 100);
      say('You feed the press the way he shows you — stalk flat, fingers clear, spent fibre stacked for the cattle man. "Good hands," Girish says. "Careful ones. The rollers notice careful hands."');
      sound?.blip?.('ok');
    } else {
      s.talks++; s.lastTalk = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say(talkToday());
      sound?.blip?.('ok');
    }
    api.gainXp(kind === 'eat' ? 5 : 4, "Girish's Sugarcane Press");
    if (kind === 'eat' && state.muse?.met) api.muse?.hearCane?.();
    cd = 6; save(); closePanel(); return true;
  }

  panelDigits(api, 'cane', ['cn-eat', 'cn-help', 'cn-talk'], act);

  api.onPanelClose?.(kind => {
    if (kind === 'cane') cd = Math.max(cd, 6);
  });

  function diaryHtml() {
    syncTimeline();
    const s = S(), t = todayKey();
    const left = [s.lastGlass === t || fullEnergy() ? null : 'a glass of cane juice',
      s.lastHelp === t || helpSpent() ? null : 'help feed the press',
      s.lastTalk === t ? null : 'hear the press talk'].filter(Boolean);
    const done = [s.lastGlass === t ? 'juice drunk' : null,
      s.lastHelp === t ? 'press fed' : null,
      s.lastTalk === t ? 'talk heard' : null].filter(Boolean);
    const now = diaryNow({ at, zombie: api.zombie?.active, open: openHours(),
      spent: spentAll(), busy: busyWorld(api), lines: {
      noSpot: 'No corner of this campus would hold his press — the rollers are turning somewhere beyond the gates today.',
      zombie: 'The press stands still and silent while the outbreak lasts — Girish has taken his rollers somewhere safer.',
      closed: `He sets the press up at eight ${hour() < 8 ? 'this morning' : 'tomorrow morning'}, when the day gets thirsty.`,
      spent: `Nothing left at the press today${done.length ? ` — ${done.join(', ')}` : ''}. The rollers turn on without you.`,
      busy: 'Girish and his press are at the corner, but your day is spoken for — finish what you are in the middle of first.',
      open: `He is at the press now — ${left.join(', ')} still on offer.` } });
    return `<p class="gp-note"><b>Girish's Sugarcane Press</b> — sweet by the glass, crushed while you watch, eight till four. Glasses ${s.glasses}, press helps ${s.helps}, press talks ${s.talks}. ${now}</p>`;
  }

  return Object.assign(ct, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = todayKey();
      if (spentAll()) return 'Girish — nothing left at the press today; the rollers turn on without you';
      const left = [s.lastGlass === t || fullEnergy() ? null : 'a glass of cane juice',
        s.lastHelp === t || helpSpent() ? null : 'help feed the press',
        s.lastTalk === t ? null : 'the press talk'].filter(Boolean);
      return `Girish at his press — ${left.join(', ')} still on offer`;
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
      // At four the rollers are washed; the press and sign are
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
        // Girish leans into the press; the customer holds very still.
        for (const f of figures)
          f.rotation.y = (f === figures[0] ? 0.9 : -2.2) +
            Math.sin(swayT * 0.7 + f.userData.phase) * 0.08;
      }
      if (api.panelKind === 'cane' && worldMovedOn()) {
        say('Girish lifts a stalk as you drift off. The press waits, patient as ever.');
        cd = Math.max(cd, 6); closePanel();
      }
      if (mode !== 'play' || busy() || dialogueBusy?.() || !awake) return;
      const onFoot = !player.vehicle && !player.seat && !player.swimming && !player.flying;
      if (d <= 8 && onFoot && Math.abs(at.y - player.pos.y) < 4) seenDay = todayKey(); // already found it, same floor
      if (d < 20 && d > 8 && seenDay !== todayKey() && onFoot &&
          Math.abs(at.y - player.pos.y) < 4 && !spentAll() && greetingLane(api)) {
        seenDay = todayKey();
        say(S().lastGlass === todayKey() || fullEnergy()
          ? 'Across the plaza, the creak of rollers and a green bundle of cane — Girish sweetening somebody\'s morning, one frothing glass at a time, like he always does.'
          : 'Across the plaza, Girish is crushing cane at his press — ginger, lemon, a pinch of salt, the whole day briefly tasting possible.');
      }
    },
  });
}
