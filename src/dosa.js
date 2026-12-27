import * as THREE from 'three';
import { clamp, dayKeyOf, hash, holdDays, savedCount, savedDay } from './util.js';
import { busyWorld, greetingLane, outbid, solidsClearOfPlayer, panelDigits, refuser, timelineSwap } from './interplay.js';
import { clearSpot, ring, stallsSoFar } from './world/spot.js';

// Manjula's Dosa Tawa (run 160, god mandate) — every campus
// night ends the same way: somebody is still hungry at ten
// and the mess is a memory. Manjula wheels her cart to the
// plaza at seven, one great iron tawa, batter fermented
// since dawn, and feeds the night till eleven. One dosa per
// person per night is the house rule — she has seen what a
// second does to a morning lecture. Crisp at the edges,
// soft in the middle, like the students she feeds.
export const DOSA_COST = 60;
const NIGHT_TALK = [
  'Manjula flicks water on the tawa and listens to it hiss. "The iron tells you when," she says. "People who rush the batter get pale dosas and pale lives."',
  '"My mother ground batter on a stone," Manjula says, spreading a perfect circle. "I have a grinder and still I apologise to her every morning."',
  'A student asks for extra spicy and immediately regrets his courage. Manjula slides him curd rice without a word. "I keep mercy ready," she says.',
  'She remembers every regular\'s order and most of their sorrows. "Set dosa, less onion, exam tomorrow," she recites. "The tawa hears everything. The tawa repeats nothing."',
  '"Crisp edges, soft middle," she says, folding yours. "That is not just a dosa. That is how a person should be. The city teaches the reverse."',
  'Fest week the queue bends round the plaza. "Everyone is hungry when they are happy," Manjula says. "The sad ones come alone at ten-thirty. Those I feed first, whatever the queue says."',
  'A boy orders for a friend who is not there and eats both, slowly, looking at his phone. Manjula packs a third, on the house. "For the friend," she says. "When he is ready."',
  '"Batter rises in the dark, alone, doing its work," she says. "Students also. Nobody claps for the rising. They only see the dosa."',
  'At eleven she scrapes the tawa clean in one long stroke and covers the batter. "Tomorrow it will be better," she says. "Fermentation is just patience you can eat."',
  '"People think I sell dosas," Manjula says, wiping the counter. "I sell the last warm thing before sleep. That is a bigger job than it sounds."',
];

export function sanitizeDosa(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return { dosas: savedCount(r.dosas), helps: savedCount(r.helps),
    talks: savedCount(r.talks), lastDosa: savedDay(r.lastDosa),
    lastHelp: savedDay(r.lastHelp), lastTalk: savedDay(r.lastTalk) };
}

export function createDosa(deps) {
  const { scene, world, spatial, player, api, state, save, say, spend,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const todayKey = () => today?.() ?? dayKeyOf();
  const hour = () => getHour?.() ?? 20;
  const openHours = () => { const h = hour(); return h >= 19 && h < 23; };
  const S = () => {
    const st = (state.dosa ??= sanitizeDosa(null));
    holdDays(st, todayKey(), 'lastDosa', 'lastHelp', 'lastTalk');
    return st;
  };
  const busy = () => api.panelOpen || busyWorld(api);
  // Spent in effect too: a dosa only feeds, wiping the tawa
  // only comforts and energises — at full stats those acts
  // can only refuse, so they count spent and F yields. The talk
  // is the story act; it lands regardless, like every stall's.
  const fullStomach = () => (+state.hunger || 0) >= 100;
  const helpSpent = () => (+state.comfort || 0) >= 100 && (+state.energy || 0) >= 100;
  const spentAll = () => { const s = S(), t = todayKey();
    return (s.lastDosa === t || fullStomach()) &&
      (s.lastHelp === t || helpSpent()) && s.lastTalk === t; };
  const talkToday = () => NIGHT_TALK[hash(todayKey()) % NIGHT_TALK.length];

  const home = place('Plaza') ?? place('PES Lawn');
  const apart = [...stallsSoFar(api),
    api.poet?.at, api.mehndi?.at, api.kulfi?.at, api.pigeons?.at, api.balloon?.at, api.cat?.at, api.coconut?.at, api.chess?.at, api.paper?.at, api.puri?.at, api.flower?.at, api.parrot?.at,
    api.watchman?.at, api.ghost?.at, api.adda?.at, api.street?.at, api.lake?.at, api.muse?.corner];
  const spot = home && clearSpot({ world, spatial }, home.x - 22, home.z + 14,
    { feet: [...ring(3.2), [1.7, -0.8], [2.21, -0.59], [1.19, -1.01], [0, 0], [-0.9, -0.7], [0.9, 0.7], [1.4, 0.9]], apart });
  const at = spot ? { ...spot, name: "Manjula's Dosa Tawa" } : null;

  let group = null; const figures = [];
  const solidSpecs = []; let solidHandles = []; let fixtureHandles = null;
  if (at) {
    group = new THREE.Group(); group.name = 'dosa-cart';
    const mat = c => new THREE.MeshLambertMaterial({ color: c });
    const box = (w, h, d, c, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
      m.position.set(x, y, z); m.castShadow = true; group.add(m); return m;
    };
    // The cart, sign and plate stack are fixtures of the corner;
    // Manjula and her late customer keep seven-till-eleven hours.
    box(1.5, 0.1, 0.9, '#7a3b2e', 0, 0.72, 0); // cart counter
    for (const [lx, lz] of [[-0.65, 0.35], [0.65, 0.35], [-0.65, -0.35], [0.65, -0.35]])
      box(0.07, 0.72, 0.07, '#3a2c1e', lx, 0.36, lz);
    box(0.62, 0.06, 0.62, '#1c1c1e', -0.15, 0.8, 0); // the great iron tawa
    // The batter pot beside the tawa, fermented since dawn.
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.26, 0.05, 12), mat('#8a8f94'));
    tray.position.set(0.45, 0.8, 0.15); group.add(tray);
    for (let i = 0; i < 5; i++) {
      const spool = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 10), mat('#c9cdd1'));
      spool.position.set(0.36 + (i % 3) * 0.13, 0.84, 0.08 + Math.floor(i / 3) * 0.13);
      spool.rotation.x = 0.1; spool.castShadow = true; group.add(spool);
    }
    // A dosa on the iron, crisping at the edges.
    const book = box(0.5, 0.02, 0.5, '#e8b45a', -0.15, 0.85, 0); book.rotation.y = 0.4;
    solidSpecs.push([0, 0, 0.85, 0.62, true]);
    const signPole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.7, 8), mat('#4a3a28'));
    signPole.position.set(1.7, 0.85, -0.8); signPole.castShadow = true; group.add(signPole);
    solidSpecs.push([1.7, -0.8, 0.15, 1.7, true]);
    const sign = box(1.2, 0.42, 0.06, '#7a3b2e', 1.7, 1.5, -0.8); sign.rotation.y = -0.4;
    // Board ends hang at head height: solid from birth (run 154's lesson).
    solidSpecs.push([2.21, -0.59, 0.18, 1.71, true], [1.19, -1.01, 0.18, 1.71, true]);
    // A stack of steel plates, washed and waiting.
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
    const manjula = figure(-0.9, -0.7, '#8a2f4a', 0.9, '#6e4526');
    manjula.userData.phase = 0.7; figures.push(manjula);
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
  const syncTimeline = timelineSwap(state.dosa, () => state.dosa, () => {
    cd = 0; seenDay = ''; refuse.reset(); panelDay = '';
    S();
    if (api.panelKind === 'dosa') closePanel();
  });
  const ct = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  function nearest() {
    if (!at || cd > 0 || !openHours() || busy() || spentAll() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.8 && Math.abs(at.y - player.pos.y) < 3)) return null;
    return outbid(api, 'dosa', d) ? null : { d, kind: 'dosa' };
  }

  function open() {
    syncTimeline();
    const s = S(), t = todayKey();
    panelDay = t;
    openPanel('dosa', `
      <h3>Manjula's Dosa Tawa</h3>
      <p class="gp-sub">seven till eleven · dosas eaten ${s.dosas} · tawa helps ${s.helps} · night talks ${s.talks}</p>
      <p class="gp-note">One dosa per person per night is the house rule — she has seen what a second does to a morning lecture. Crisp at the edges, soft in the middle.</p>
      <button data-act="ds-eat"><span>A dosa off the tawa (₹${DOSA_COST})${s.lastDosa === t ? ' — eaten tonight' : fullStomach() ? ' — full already' : ''}</span><small>1</small></button>
      <button data-act="ds-help"><span>Help wipe the tawa and stack plates${s.lastHelp === t ? ' — helped today' : helpSpent() ? ' — full of energy and comfort' : ''}</span><small>2</small></button>
      <button data-act="ds-talk"><span>Hear the night talk${s.lastTalk === t ? ' — heard today' : ''}</span><small>3</small></button>
      <button data-act="ds-leave-panel"><span>Leave her to her tawa</span><small>Esc</small></button>`, act);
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
      say('The cart is wheeled away and the batter is covered. Manjula is back at seven tomorrow, when the night gets hungry again.');
      cd = 6; closePanel(); return false;
    }
    if (worldMovedOn()) {
      say('Manjula lifts the ladle as you drift off. "The tawa waits," she says. "Batter is patient. Come back hungry."');
      cd = 6; closePanel(); return false;
    }
    if (api.rewardsOff?.()) {
      say('Manjula would feed you any night, but not this one. (Rewards paused — nothing marked; even the muse respects the house rules.)');
      cd = 6; closePanel(); return false;
    }
    return true;
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true;
    if (api.panelKind !== 'dosa') return false;
    const s = S(), t = todayKey();
    if (a === 'ds-leave-panel') { cd = 6; closePanel(); return true; }
    const kind = a === 'ds-eat' ? 'eat' : a === 'ds-help' ? 'help'
      : a === 'ds-talk' ? 'talk' : null;
    if (!kind) return false;
    if (!guard()) return true;
    const stamp = kind === 'eat' ? 'lastDosa' : kind === 'help' ? 'lastHelp' : 'lastTalk';
    if (s[stamp] === t) {
      refuseSay(kind === 'eat' ? 'One dosa a night is the house rule — tomorrow gets its own. Manjula nods at the plates. Sit. Watch somebody else be fed.'
        : kind === 'help' ? 'The tawa is wiped and the plates are stacked. Manjula flicks water on the iron to hear it sing. "Tomorrow we wipe again, and you may supervise."'
        : 'You have heard tonight\'s night talk. Manjula saves the rest for tomorrow\'s seven o\'clock, which will be hungry too.');
      return true;
    }
    if (kind === 'eat' && fullStomach()) {
      refuseSay('Full already — a dosa would be wasted on you tonight. Manjula keeps the batter for somebody whose day needs it more.');
      return true;
    }
    if (kind === 'help' && helpSpent()) {
      refuseSay('Full of energy, full of comfort — wiping the tawa would be wasted on you tonight. Hear the night talk instead; talk keeps warmer.');
      return true;
    }
    const cost = kind === 'eat' ? DOSA_COST : 0;
    if (cost && !(spend ?? api.spend)?.(cost)) {
      refuseSay(`A dosa is ₹${cost} and your pockets are echoing. Manjula shrugs kindly and turns to the next plate — come back solvent, the batter keeps.`);
      return true;
    }
    if (kind === 'eat') {
      s.dosas++; s.lastDosa = t;
      state.hunger = clamp((+state.hunger || 0) + 28, 0, 100);
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say('Manjula spreads the batter in one spiral, oil at the edges, and folds it golden onto your plate with chutney and sambar. Crisp outside, soft inside, steam in your face. "Eat while it argues with the air," she says. "A dosa waits for nobody."');
      sound?.blip?.('cash');
    } else if (kind === 'help') {
      s.helps++; s.lastHelp = t;
      state.energy = clamp((+state.energy || 0) + 6, 0, 100);
      state.comfort = clamp((+state.comfort || 0) + 6, 0, 100);
      say('You wipe the tawa the way she shows you — onion first, then the cloth, plates stacked by size. "Good hands," Manjula says. "Careful ones. The iron notices careful hands."');
      sound?.blip?.('ok');
    } else {
      s.talks++; s.lastTalk = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say(talkToday());
      sound?.blip?.('ok');
    }
    api.gainXp(kind === 'eat' ? 5 : 4, "Manjula's Dosa Tawa");
    if (kind === 'eat' && state.muse?.met) api.muse?.hearDosa?.();
    cd = 6; save(); closePanel(); return true;
  }

  panelDigits(api, 'dosa', ['ds-eat', 'ds-help', 'ds-talk'], act);

  api.onPanelClose?.(kind => {
    if (kind === 'dosa') cd = Math.max(cd, 6);
  });

  function diaryHtml() {
    syncTimeline();
    const s = S(), t = todayKey();
    const left = [s.lastDosa === t || fullStomach() ? null : 'a dosa off the tawa',
      s.lastHelp === t || helpSpent() ? null : 'help wipe the tawa',
      s.lastTalk === t ? null : 'hear the night talk'].filter(Boolean);
    const done = [s.lastDosa === t ? 'dosa eaten' : null,
      s.lastHelp === t ? 'tawa wiped' : null,
      s.lastTalk === t ? 'talk heard' : null].filter(Boolean);
    const now = !at
      ? 'No corner of this campus would hold her cart — the tawa is hot somewhere beyond the gates tonight.'
      : api.zombie?.active
      ? 'The cart stands cold and silent while the outbreak lasts — Manjula has taken her tawa somewhere safer.'
      : !openHours()
      ? `She wheels the cart out at seven ${hour() < 19 ? 'this evening' : 'tomorrow evening'}, when the night gets hungry.`
      : spentAll() ? `Nothing left at the cart tonight${done.length ? ` — ${done.join(', ')}` : ''}. The tawa hisses on without you.`
      : busyWorld(api)
      ? 'Manjula and her tawa are at the cart, but your night is spoken for — finish what you are in the middle of first.'
      : `She is at the cart now — ${left.join(', ')} still on offer.`;
    return `<p class="gp-note"><b>Manjula's Dosa Tawa</b> — the last warm thing before sleep, seven till eleven. Dosas ${s.dosas}, tawa helps ${s.helps}, night talks ${s.talks}. ${now}</p>`;
  }

  return Object.assign(ct, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = todayKey();
      if (spentAll()) return 'Manjula — nothing left at the cart tonight; the tawa hisses on without you';
      const left = [s.lastDosa === t || fullStomach() ? null : 'a dosa off the tawa',
        s.lastHelp === t || helpSpent() ? null : 'help wipe the tawa',
        s.lastTalk === t ? null : 'the night talk'].filter(Boolean);
      return `Manjula at her tawa — ${left.join(', ')} still on offer`;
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
      // At eleven the batter is covered; the cart and sign are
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
        // Manjula leans over the tawa; the customer holds very still.
        for (const f of figures)
          f.rotation.y = (f === figures[0] ? 0.9 : -2.2) +
            Math.sin(swayT * 0.7 + f.userData.phase) * 0.08;
      }
      if (api.panelKind === 'dosa' && worldMovedOn()) {
        say('Manjula lifts the ladle as you drift off. The tawa waits, patient as ever.');
        cd = Math.max(cd, 6); closePanel();
      }
      if (mode !== 'play' || busy() || dialogueBusy?.() || !awake) return;
      const onFoot = !player.vehicle && !player.seat && !player.swimming && !player.flying;
      if (d <= 8 && onFoot && Math.abs(at.y - player.pos.y) < 4) seenDay = todayKey(); // already found it, same floor
      if (d < 20 && d > 8 && seenDay !== todayKey() && onFoot &&
          Math.abs(at.y - player.pos.y) < 4 && !spentAll() && greetingLane(api)) {
        seenDay = todayKey();
        say(S().lastDosa === todayKey() || fullStomach()
          ? 'Across the night plaza, a cart lamp and the hiss of batter on iron — Manjula feeding somebody\'s late evening, one golden fold at a time, like she always does.'
          : 'Across the night plaza, Manjula is spreading dosas on her great tawa — crisp at the edges, soft in the middle, the last warm thing before sleep.');
      }
    },
  });
}
