import * as THREE from 'three';
import { clamp, dayKeyOf, hash, holdDays, savedCount, savedDay } from './util.js';
import { busyWorld, greetingLane, outbid, solidsClearOfPlayer, panelDigits, refuser, timelineSwap } from './interplay.js';
import { clearSpot, ring, stallsSoFar } from './world/spot.js';

// Rani and the Balloon Bunch (run 148, god mandate) — every
// campus gate has one person selling colour by the string, and
// here it is Rani, three till eight, where the afternoon crowd
// slows down. A balloon is the cheapest possible argument that
// the day is not only deadlines. She ties each knot like it
// matters, because to the person carrying it home, it does.

export const BALLOON_COST = 30;
const GATE_TALK = [
  'Rani can read a crowd by its balloons: red for birthdays, blue for apologies, the silver one for somebody who passed something hard.',
  'A first-year buys one for no reason and carries it into the library like a flag. Rani nods. That is the correct reason.',
  'She ties every knot twice. "One for the balloon," she says, "one for the person. Both should hold."',
  'The bunch bobs over the gate traffic, a small weather system of colour. Drivers slow without knowing why. She knows why.',
  'Exam week she brings extra yellow. "For courage," she says. "It works if you hold it like it works."',
  'Somebody lets one go on purpose every fest. Rani watches it shrink to a dot and never scolds. Some balloons are letters.',
  'A child of a professor chooses for ten full minutes. Rani waits like it is a placement interview. It is, for the balloon.',
  'Rain coming, she ties the bunch lower and sells umbrellas of colour anyway. "Wet balloons still float," she says. "So do we."',
  'At dusk the bunch glows against the gate lights and students photograph it instead of their food. Rani pretends not to pose it. She poses it.',
  'She counts the bunch at eight, ties the last knot, and walks home under her own small sky. Tomorrow, more colour.',
];

export function sanitizeBalloon(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return { buys: savedCount(r.buys), ties: savedCount(r.ties),
    talks: savedCount(r.talks), lastBuy: savedDay(r.lastBuy),
    lastTie: savedDay(r.lastTie), lastTalk: savedDay(r.lastTalk) };
}

export function createBalloon(deps) {
  const { scene, world, spatial, player, api, state, save, say, spend,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const todayKey = () => today?.() ?? dayKeyOf();
  const hour = () => getHour?.() ?? 18;
  const openHours = () => { const h = hour(); return h >= 15 && h < 20; };
  const S = () => {
    const st = (state.balloon ??= sanitizeBalloon(null));
    holdDays(st, todayKey(), 'lastBuy', 'lastTie', 'lastTalk');
    return st;
  };
  const busy = () => api.panelOpen || busyWorld(api);
  // Spent in effect too: a balloon only comforts, tying only
  // comforts and energises — at full stats those acts can only
  // refuse, so they count spent and F yields. The talk is the
  // story act; it lands regardless, like every stall's talk.
  const fullComfort = () => (+state.comfort || 0) >= 100;
  const tieSpent = () => fullComfort() && (+state.energy || 0) >= 100;
  const spentAll = () => { const s = S(), t = todayKey();
    return (s.lastBuy === t || fullComfort()) &&
      (s.lastTie === t || tieSpent()) && s.lastTalk === t; };
  const talkToday = () => GATE_TALK[hash(todayKey()) % GATE_TALK.length];

  const home = place('Plaza') ?? place('PES Lawn');
  const apart = [...stallsSoFar(api),
    api.cat?.at, api.coconut?.at, api.chess?.at, api.paper?.at, api.puri?.at, api.flower?.at, api.parrot?.at,
    api.watchman?.at, api.ghost?.at, api.adda?.at, api.street?.at, api.lake?.at, api.muse?.corner];
  const spot = home && clearSpot({ world, spatial }, home.x + 16, home.z + 10,
    { feet: [...ring(3.2), [-1.7, -0.8], [-1.19, -1.01], [-2.21, -0.59], [1.7, 0.8], [0, -1.1], [0, 0], [-0.9, 0.9], [1.2, -0.6]], apart });
  const at = spot ? { ...spot, name: 'Rani and the Balloon Bunch' } : null;

  let group = null; const figures = [];
  const solidSpecs = []; let solidHandles = []; let fixtureHandles = null;
  let bunch = null;
  if (at) {
    group = new THREE.Group(); group.name = 'balloon-bunch';
    const mat = c => new THREE.MeshLambertMaterial({ color: c });
    const box = (w, h, d, c, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
      m.position.set(x, y, z); m.castShadow = true; group.add(m); return m;
    };
    // Her stand and sign are fixtures of the corner; Rani and the
    // bunch keep three-till-eight hours.
    box(1.4, 0.08, 0.7, '#8a6a48', 0, 0.72, 0);
    box(0.1, 0.72, 0.6, '#6a4a2e', -0.6, 0.36, 0);
    box(0.1, 0.72, 0.6, '#6a4a2e', 0.6, 0.36, 0);
    solidSpecs.push([0, 0, 0.65, 0.8, true]);
    const signPole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.7, 8), mat('#4a3a28'));
    signPole.position.set(-1.7, 0.85, -0.8); signPole.castShadow = true; group.add(signPole);
    solidSpecs.push([-1.7, -0.8, 0.15, 1.7, true]);
    const sign = box(1.2, 0.42, 0.06, '#c9552e', -1.7, 1.5, -0.8); sign.rotation.y = 0.4;
    // Board ends hang at head height: solid, not walk-through (run 157).
    solidSpecs.push([-1.19, -1.01, 0.18, 1.71, true], [-2.21, -0.59, 0.18, 1.71, true]);
    // The bunch: colour on strings, bobbing over the stand.
    bunch = new THREE.Group();
    const colours = ['#c93a3a', '#e8b13a', '#3a7ac9', '#4aa35a', '#c95a9a', '#e87a3a', '#7a5ac9', '#d8d2c4'];
    colours.forEach((c, i) => {
      const a = (i / colours.length) * Math.PI * 2;
      const bx = Math.sin(a) * 0.55, bz = Math.cos(a) * 0.4, by = 2.1 + (i % 3) * 0.28;
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), mat(c));
      b.scale.y = 1.2; b.position.set(bx, by, bz); b.castShadow = true; bunch.add(b);
      const str = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, by - 0.8, 4), mat('#e8e2d4'));
      str.position.set(bx / 2, (by + 0.8) / 2, bz / 2); str.rotation.z = bx * 0.35; bunch.add(str);
    });
    bunch.position.set(0.3, 0, -0.2); bunch.userData.phase = 0;
    group.add(bunch); figures.push(bunch);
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
    const rani = figure(-0.9, -0.6, '#b03a5a', 0.8);
    rani.userData.phase = 1.9; figures.push(rani);
    solidSpecs.push([-0.9, -0.6, 0.34, 1.75]);
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
  }
  S();

  let cd = 0, seenDay = '', panelDay = '';
  const refuse = refuser(say), refuseSay = refuse.say;
  let swayT = Math.random() * 10;
  const syncTimeline = timelineSwap(state.balloon, () => state.balloon, () => {
    cd = 0; seenDay = ''; refuse.reset(); panelDay = '';
    S();
    if (api.panelKind === 'balloon') closePanel();
  });
  const ct = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  function nearest() {
    if (!at || cd > 0 || !openHours() || busy() || spentAll() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.8 && Math.abs(at.y - player.pos.y) < 3)) return null;
    return outbid(api, 'balloon', d) ? null : { d, kind: 'balloon' };
  }

  function open() {
    syncTimeline();
    const s = S(), t = todayKey();
    panelDay = t;
    openPanel('balloon', `
      <h3>Rani and the Balloon Bunch</h3>
      <p class="gp-sub">three till eight · balloons ${s.buys} · bunches tied ${s.ties} · gate talks ${s.talks}</p>
      <p class="gp-note">Three till eight she sells colour by the string where the afternoon crowd slows. Red for birthdays, blue for apologies, yellow for courage.</p>
      <button data-act="bl-buy"><span>Buy a balloon (₹${BALLOON_COST})${s.lastBuy === t ? ' — bought today' : ''}</span><small>1</small></button>
      <button data-act="bl-tie"><span>Help her tie the bunch${s.lastTie === t ? ' — tied today' : ''}</span><small>2</small></button>
      <button data-act="bl-talk"><span>Hear the gate talk${s.lastTalk === t ? ' — heard today' : ''}</span><small>3</small></button>
      <button data-act="bl-leave-panel"><span>Leave her to her colours</span><small>Esc</small></button>`, act);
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
      say('The stand is empty and the bunch has gone home under its own small sky. Rani is back at three tomorrow, with more colour.');
      cd = 6; closePanel(); return false;
    }
    if (worldMovedOn()) {
      say('Rani waves you off with a knot half-tied. The bunch bobs on without you, patient as weather.');
      cd = 6; closePanel(); return false;
    }
    if (api.rewardsOff?.()) {
      say('Rani will sell you a balloon any day, but not today. (Rewards paused — nothing marked; even colour respects the house rules.)');
      cd = 6; closePanel(); return false;
    }
    return true;
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true;
    if (api.panelKind !== 'balloon') return false;
    const s = S(), t = todayKey();
    if (a === 'bl-leave-panel') { cd = 6; closePanel(); return true; }
    const kind = a === 'bl-buy' ? 'buy' : a === 'bl-tie' ? 'tie'
      : a === 'bl-talk' ? 'talk' : null;
    if (!kind) return false;
    if (!guard()) return true;
    const stamp = kind === 'buy' ? 'lastBuy' : kind === 'tie' ? 'lastTie' : 'lastTalk';
    if (s[stamp] === t) {
      refuseSay(kind === 'buy' ? 'One balloon a day is the house rule — carry today\'s properly first. Rani ties the knot on the next one anyway, for whoever needs it.'
        : kind === 'tie' ? 'The bunch is tied and counted for today. Rani checks your knots once more, approving, and sends you off.'
        : 'You have heard today\'s gate talk. Rani saves the rest for tomorrow\'s crowd, which will need it just as much.');
      return true;
    }
    if (kind === 'buy' && fullComfort()) {
      refuseSay('You are already as comforted as a person gets — a balloon would be gilding it. Rani keeps the yellow one for somebody whose day needs courage.');
      return true;
    }
    if (kind === 'tie' && tieSpent()) {
      refuseSay('Full of energy, full of comfort — tying knots would be wasted on you today. Hear the gate talk instead; talk is never wasted.');
      return true;
    }
    const cost = kind === 'buy' ? BALLOON_COST : 0;
    if (cost && !(spend ?? api.spend)?.(cost)) {
      refuseSay(`A balloon is ₹${cost} and your pockets are echoing. Rani shrugs kindly and ties the next knot — come back solvent and the yellow one is yours.`);
      return true;
    }
    if (kind === 'buy') {
      s.buys++; s.lastBuy = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say('Rani asks what it is for, hears the answer, and chooses the colour herself — she is always right. She ties the knot twice: one for the balloon, one for you. You carry it through the gate traffic like a small flag of a better afternoon.');
      sound?.blip?.('cash');
    } else if (kind === 'tie') {
      s.ties++; s.lastTie = t;
      state.energy = clamp((+state.energy || 0) + 6, 0, 100);
      state.comfort = clamp((+state.comfort || 0) + 6, 0, 100);
      say('You hold strings while Rani ties, and the bunch grows colour by colour over the stand. Your knots are inspected, one is redone without comment, and the rest pass. The bunch bobs approvingly. So does she, once.');
      sound?.blip?.('ok');
    } else {
      s.talks++; s.lastTalk = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say(talkToday());
      sound?.blip?.('ok');
    }
    api.gainXp(kind === 'buy' ? 5 : 4, 'Rani and the Balloon Bunch');
    if (kind === 'buy' && state.muse?.met) api.muse?.hearBalloon?.();
    cd = 6; save(); closePanel(); return true;
  }

  panelDigits(api, 'balloon', ['bl-buy', 'bl-tie', 'bl-talk'], act);

  api.onPanelClose?.(kind => {
    if (kind === 'balloon') cd = Math.max(cd, 6);
  });

  function diaryHtml() {
    syncTimeline();
    const s = S(), t = todayKey();
    const left = [s.lastBuy === t || fullComfort() ? null : 'buy a balloon',
      s.lastTie === t || tieSpent() ? null : 'help tie the bunch',
      s.lastTalk === t ? null : 'hear the gate talk'].filter(Boolean);
    const done = [s.lastBuy === t ? 'balloon carried' : null,
      s.lastTie === t ? 'bunch tied' : null,
      s.lastTalk === t ? 'talk heard' : null].filter(Boolean);
    const now = api.zombie?.active
      ? 'The stand stands empty while the outbreak lasts — Rani has taken her colours somewhere safer.'
      : !openHours()
      ? `She is back at three ${hour() < 15 ? 'this afternoon' : 'tomorrow afternoon'}, when the crowd slows and colour sells.`
      : spentAll() ? `Nothing left to let go of today${done.length ? ` — ${done.join(', ')}` : ''}. The bunch bobs on without you.`
      : busyWorld(api)
      ? 'Rani and her bunch are at the stand, but your day is spoken for — finish what you are in the middle of first.'
      : `She is at the stand now — ${left.join(', ')} still on offer.`;
    return `<p class="gp-note"><b>Rani and the Balloon Bunch</b> — colour by the string, three till eight. Balloons ${s.buys}, bunches tied ${s.ties}, gate talks ${s.talks}. ${now}</p>`;
  }

  return Object.assign(ct, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = todayKey();
      if (spentAll()) return 'Rani — nothing left to let go of today; carry your balloon properly';
      const left = [s.lastBuy === t || fullComfort() ? null : 'a balloon',
        s.lastTie === t || tieSpent() ? null : 'tie the bunch',
        s.lastTalk === t ? null : 'the gate talk'].filter(Boolean);
      return `Rani and the Balloon Bunch — ${left.join(', ')} still on offer`;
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
      // At eight she walks home under her own small sky; the
      // stand and sign are fixtures of the corner and stay.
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
        if (bunch) bunch.rotation.z = Math.sin(swayT * 1.1) * 0.05; // bobbing
      }
      if (api.panelKind === 'balloon' && worldMovedOn()) {
        say('Rani waves you off with a knot half-tied. The bunch bobs on without you.');
        cd = Math.max(cd, 6); closePanel();
      }
      if (mode !== 'play' || busy() || dialogueBusy?.() || !awake) return;
      const onFoot = !player.vehicle && !player.seat && !player.swimming && !player.flying;
      if (d <= 8 && onFoot && Math.abs(at.y - player.pos.y) < 4) seenDay = todayKey(); // already found it, same floor
      if (d < 20 && d > 8 && seenDay !== todayKey() && onFoot &&
          Math.abs(at.y - player.pos.y) < 4 && !spentAll() && greetingLane(api)) {
        seenDay = todayKey();
        say('Over the afternoon crowd, a bunch of balloons bobs like a small weather system of colour — Rani is at her stand, tying knots twice. Red for birthdays. Yellow for courage.');
      }
    },
  });
}
