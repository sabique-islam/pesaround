import * as THREE from 'three';
import { clamp, dayKeyOf, hash, holdDays, savedCount, savedDay } from './util.js';
import { busyWorld, greetingLane, outbid, solidsClearOfPlayer, panelDigits, refuser, timelineSwap } from './interplay.js';
import { clearSpot, ring, stallsSoFar } from './world/spot.js';

// Irfan's Kulfi Cart (run 153, god mandate) — every campus evening
// deserves a bell. Irfan rings his at four, when the light goes
// amber and the day's lectures let go of people, and he churns
// till ten: malai, kesar-pista, mango when the season allows, in
// clay pots buried in salted ice, the way his father taught him
// and his grandfather taught his father. Slow ice cream for a
// fast campus. He knows who is celebrating, who is consoling,
// and who is pretending neither.

export const KULFI_COST = 50;
const EVENING_TALK = [
  'Irfan lifts a clay pot from the salted ice and listens to it, actually listens. "Not yet," he says. "Kulfi sets when it is ready. Like placements. Like rain."',
  '"My grandfather sold from a bicycle in Shivajinagar," Irfan says, churning. "Same pots. The bicycle retired. The pots refused."',
  'A final-year buys two and eats both standing up, eyes closed. Irfan nods like a doctor. "Results day," he explains. "The second one is medicine."',
  'He keeps a notebook of flavours people asked for and could not have. "Mango in December. Somebody asks every year. Hope is also a flavour."',
  '"Slow," he says, when a student asks why kulfi takes so long to set. "Everything good here is slow. Friendships. Degrees. This. Eat slow too, it lasts longer."',
  'The bell on his cart is older than the cart. "My father rang it, I ring it. When you hear it at four, the day is forgiven. That is the whole business model."',
  'Exam week he churns extra kesar. "Saffron for courage," he says. "It is not science. It is better than science. It is kesar."',
  'A couple shares one kulfi with two sticks, negotiating the last bite like a treaty. Irfan watches, delighted. "See? Diplomacy. I taught them nothing, the kulfi did."',
  'At ten he banks the ice, counts the pots, and rings the bell once, soft, for nobody. "For the campus," he says. "So it knows the day ended kindly."',
  '"People think I sell kulfi," Irfan says, wiping the cart down. "I sell four o\'clock. The kulfi is how you hold it in your hand."',
];

export function sanitizeKulfi(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return { kulfis: savedCount(r.kulfis), churns: savedCount(r.churns),
    talks: savedCount(r.talks), lastKulfi: savedDay(r.lastKulfi),
    lastChurn: savedDay(r.lastChurn), lastTalk: savedDay(r.lastTalk) };
}

export function createKulfi(deps) {
  const { scene, world, spatial, player, api, state, save, say, spend,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const todayKey = () => today?.() ?? dayKeyOf();
  const hour = () => getHour?.() ?? 18;
  const openHours = () => { const h = hour(); return h >= 16 && h < 22; };
  const S = () => {
    const st = (state.kulfi ??= sanitizeKulfi(null));
    holdDays(st, todayKey(), 'lastKulfi', 'lastChurn', 'lastTalk');
    return st;
  };
  const busy = () => api.panelOpen || busyWorld(api);
  // Spent in effect too: a kulfi only feeds and comforts, churning
  // only comforts and energises — at full stats those acts can
  // only refuse, so they count spent and F yields. The talk is
  // the story act; it lands regardless, like every stall's talk.
  const fullStomach = () => (+state.hunger || 0) >= 100 && (+state.comfort || 0) >= 100;
  const churnSpent = () => (+state.comfort || 0) >= 100 && (+state.energy || 0) >= 100;
  const spentAll = () => { const s = S(), t = todayKey();
    return (s.lastKulfi === t || fullStomach()) &&
      (s.lastChurn === t || churnSpent()) && s.lastTalk === t; };
  const talkToday = () => EVENING_TALK[hash(todayKey()) % EVENING_TALK.length];

  const home = place('Plaza') ?? place('PES Lawn');
  const apart = [...stallsSoFar(api),
    api.pigeons?.at, api.balloon?.at, api.cat?.at, api.coconut?.at, api.chess?.at, api.paper?.at, api.puri?.at, api.flower?.at, api.parrot?.at,
    api.watchman?.at, api.ghost?.at, api.adda?.at, api.street?.at, api.lake?.at, api.muse?.corner];
  const spot = home && clearSpot({ world, spatial }, home.x + 18, home.z - 10,
    { feet: [...ring(3.2), [-1.7, -0.8], [-1.19, -1.01], [-2.21, -0.59], [0, 0], [-0.9, -0.7], [1.3, 0.8]], apart });
  const at = spot ? { ...spot, name: "Irfan's Kulfi Cart" } : null;

  let group = null; const figures = [];
  const solidSpecs = []; let solidHandles = []; let fixtureHandles = null;
  if (at) {
    group = new THREE.Group(); group.name = 'kulfi-cart';
    const mat = c => new THREE.MeshLambertMaterial({ color: c });
    const box = (w, h, d, c, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
      m.position.set(x, y, z); m.castShadow = true; group.add(m); return m;
    };
    // The cart, sign and stool are fixtures of the corner; Irfan
    // keeps four-till-ten hours and rings the bell at both ends.
    box(1.7, 0.85, 0.9, '#2e6a6e', 0, 0.72, 0); // painted cart body
    box(1.8, 0.07, 1.0, '#d8c9a3', 0, 1.18, 0); // lid
    for (const [wx, wz] of [[-0.65, 0.42], [0.65, 0.42], [-0.65, -0.42], [0.65, -0.42]]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.07, 12), mat('#3a2e22'));
      wheel.rotation.x = Math.PI / 2; wheel.position.set(wx, 0.24, wz); wheel.castShadow = true; group.add(wheel);
    }
    // Clay pots in salted ice, three flavours standing proud.
    const potCols = ['#f2e6c9', '#e8a13c', '#a8c686'];
    potCols.forEach((c, i) => {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.22, 10), mat('#9a5a3c'));
      pot.position.set(-0.45 + i * 0.45, 1.32, 0); pot.castShadow = true; group.add(pot);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 10), mat(c));
      top.position.set(-0.45 + i * 0.45, 1.45, 0); group.add(top);
      const stick = box(0.03, 0.22, 0.03, '#d8c9a3', -0.45 + i * 0.45, 1.56, 0);
      stick.rotation.z = 0.18;
    });
    // The bell, older than the cart.
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), mat('#c9a227'));
    bell.scale.y = 0.85; bell.position.set(0.78, 1.32, 0.3); group.add(bell);
    solidSpecs.push([0, 0, 0.95, 1.5, true]);
    const signPole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.7, 8), mat('#4a3a28'));
    signPole.position.set(-1.7, 0.85, -0.8); signPole.castShadow = true; group.add(signPole);
    solidSpecs.push([-1.7, -0.8, 0.15, 1.7, true]);
    const sign = box(1.2, 0.42, 0.06, '#2e6a6e', -1.7, 1.5, -0.8); sign.rotation.y = 0.4;
    // Board ends hang at head height: solid, not walk-through (run 154).
    solidSpecs.push([-1.19, -1.01, 0.18, 1.71, true], [-2.21, -0.59, 0.18, 1.71, true]);
    // A stool for whoever is consoling, or celebrating, slowly.
    const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.45, 10), mat('#7a5c3e'));
    stool.position.set(1.3, 0.22, 0.8); stool.castShadow = true; group.add(stool);
    solidSpecs.push([1.3, 0.8, 0.3, 0.5, true]);
    const figure = (x, z, colour, face) => {
      const g = new THREE.Group();
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.24, 0.72, 8), mat(colour));
      torso.position.y = 1.02; torso.castShadow = true; g.add(torso);
      const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.68, 8), mat('#4a4238'));
      legs.position.y = 0.34; g.add(legs);
      const head2 = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), mat('#7a4a2e'));
      head2.position.y = 1.58; g.add(head2);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.07, 10), mat('#f2ead8'));
      cap.position.y = 1.7; g.add(cap);
      g.position.set(x, 0, z); g.rotation.y = face;
      group.add(g); return g;
    };
    const irfan = figure(-0.9, -0.7, '#e8e2d4', 0.9);
    irfan.userData.phase = 1.4; figures.push(irfan);
    solidSpecs.push([-0.9, -0.7, 0.34, 1.75]);
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
  }
  S();

  let cd = 0, seenDay = '', panelDay = '';
  const refuse = refuser(say), refuseSay = refuse.say;
  let swayT = Math.random() * 10;
  const syncTimeline = timelineSwap(state.kulfi, () => state.kulfi, () => {
    cd = 0; seenDay = ''; refuse.reset(); panelDay = '';
    S();
    if (api.panelKind === 'kulfi') closePanel();
  });
  const ct = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  function nearest() {
    if (!at || cd > 0 || !openHours() || busy() || spentAll() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.8 && Math.abs(at.y - player.pos.y) < 3)) return null;
    return outbid(api, 'kulfi', d) ? null : { d, kind: 'kulfi' };
  }

  function open() {
    syncTimeline();
    const s = S(), t = todayKey();
    panelDay = t;
    openPanel('kulfi', `
      <h3>Irfan's Kulfi Cart</h3>
      <p class="gp-sub">four till ten · kulfis eaten ${s.kulfis} · pots churned ${s.churns} · evening talks ${s.talks}</p>
      <p class="gp-note">The bell rings at four and the day is forgiven. Malai, kesar-pista, mango in season — slow ice cream for a fast campus.</p>
      <button data-act="kf-eat"><span>Eat a kulfi on a stick (₹${KULFI_COST})${s.lastKulfi === t ? ' — eaten today' : fullStomach() ? ' — full stomach, full heart tonight' : ''}</span><small>1</small></button>
      <button data-act="kf-churn"><span>Help churn the clay pots${s.lastChurn === t ? ' — churned today' : churnSpent() ? ' — full of energy and comfort' : ''}</span><small>2</small></button>
      <button data-act="kf-talk"><span>Hear the evening talk${s.lastTalk === t ? ' — heard today' : ''}</span><small>3</small></button>
      <button data-act="kf-leave-panel"><span>Leave him to his bell</span><small>Esc</small></button>`, act);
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
      say('The cart is banked in ice and the bell is quiet. Irfan is back at four tomorrow, when the day needs forgiving again.');
      cd = 6; closePanel(); return false;
    }
    if (worldMovedOn()) {
      say('Irfan rings the bell once, soft, as you drift off. The kulfi sets on without you, slow as ever.');
      cd = 6; closePanel(); return false;
    }
    if (api.rewardsOff?.()) {
      say('Irfan would feed you any evening, but not this one. (Rewards paused — nothing marked; even the bell respects the house rules.)');
      cd = 6; closePanel(); return false;
    }
    return true;
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true;
    if (api.panelKind !== 'kulfi') return false;
    const s = S(), t = todayKey();
    if (a === 'kf-leave-panel') { cd = 6; closePanel(); return true; }
    const kind = a === 'kf-eat' ? 'eat' : a === 'kf-churn' ? 'churn'
      : a === 'kf-talk' ? 'talk' : null;
    if (!kind) return false;
    if (!guard()) return true;
    const stamp = kind === 'eat' ? 'lastKulfi' : kind === 'churn' ? 'lastChurn' : 'lastTalk';
    if (s[stamp] === t) {
      refuseSay(kind === 'eat' ? 'One kulfi a day is the house rule — slow things stay special by staying rare. Irfan points at the stool. Sit. The evening is also on the menu.'
        : kind === 'churn' ? 'The pots are churned and setting. Irfan listens to one and nods. "Ready when it is ready. Like everything."'
        : 'You have heard today\'s evening talk. Irfan saves the rest for tomorrow\'s four o\'clock, which will need forgiving too.');
      return true;
    }
    if (kind === 'eat' && fullStomach()) {
      refuseSay('Full stomach, full heart — a kulfi would be wasted on you tonight. Irfan keeps the pot for somebody whose day needs it more.');
      return true;
    }
    if (kind === 'churn' && churnSpent()) {
      refuseSay('Full of energy, full of comfort — churning would be wasted on you today. Hear the evening talk instead; talk sets faster.');
      return true;
    }
    const cost = kind === 'eat' ? KULFI_COST : 0;
    if (cost && !(spend ?? api.spend)?.(cost)) {
      refuseSay(`A kulfi is ₹${cost} and your pockets are echoing. Irfan shrugs kindly and rings the bell for the next customer — come back solvent, the kesar keeps.`);
      return true;
    }
    if (kind === 'eat') {
      s.kulfis++; s.lastKulfi = t;
      state.hunger = clamp((+state.hunger || 0) + 14, 0, 100);
      state.comfort = clamp((+state.comfort || 0) + 10, 0, 100);
      say('Irfan works the kulfi out of its clay pot with a practised twist and hands it over like a small ceremony. Dense, cold, kesar first then malai, slow on the tongue the way evenings should be. The day, forgiven.');
      sound?.blip?.('cash');
    } else if (kind === 'churn') {
      s.churns++; s.lastChurn = t;
      state.energy = clamp((+state.energy || 0) + 6, 0, 100);
      state.comfort = clamp((+state.comfort || 0) + 6, 0, 100);
      say('You churn the pots in their salted ice the way he shows you — steady, unhurried, no showing off. "Slow hands, good kulfi," Irfan says. "Fast hands, soup." The pots set a little prouder for it.');
      sound?.blip?.('ok');
    } else {
      s.talks++; s.lastTalk = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say(talkToday());
      sound?.blip?.('ok');
    }
    api.gainXp(kind === 'eat' ? 5 : 4, "Irfan's Kulfi Cart");
    if (kind === 'eat' && state.muse?.met) api.muse?.hearKulfi?.();
    cd = 6; save(); closePanel(); return true;
  }

  panelDigits(api, 'kulfi', ['kf-eat', 'kf-churn', 'kf-talk'], act);

  api.onPanelClose?.(kind => {
    if (kind === 'kulfi') cd = Math.max(cd, 6);
  });

  function diaryHtml() {
    syncTimeline();
    const s = S(), t = todayKey();
    const left = [s.lastKulfi === t || fullStomach() ? null : 'eat a kulfi',
      s.lastChurn === t || churnSpent() ? null : 'help churn the pots',
      s.lastTalk === t ? null : 'hear the evening talk'].filter(Boolean);
    const done = [s.lastKulfi === t ? 'kulfi eaten' : null,
      s.lastChurn === t ? 'pots churned' : null,
      s.lastTalk === t ? 'talk heard' : null].filter(Boolean);
    const now = !at
      ? 'No corner of this campus would hold his cart — the bell rings somewhere beyond the gates tonight.'
      : api.zombie?.active
      ? 'The cart stands banked and silent while the outbreak lasts — Irfan has taken his bell somewhere safer.'
      : !openHours()
      ? `He rings the bell at four ${hour() < 16 ? 'this afternoon' : 'tomorrow afternoon'}, when the day needs forgiving.`
      : spentAll() ? `Nothing left at the cart today${done.length ? ` — ${done.join(', ')}` : ''}. The pots set on without you.`
      : busyWorld(api)
      ? 'Irfan and his bell are at the cart, but your day is spoken for — finish what you are in the middle of first.'
      : `He is at the cart now — ${left.join(', ')} still on offer.`;
    return `<p class="gp-note"><b>Irfan's Kulfi Cart</b> — the bell rings at four, till ten. Kulfis ${s.kulfis}, churns ${s.churns}, evening talks ${s.talks}. ${now}</p>`;
  }

  return Object.assign(ct, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = todayKey();
      if (spentAll()) return 'Irfan — nothing left at the cart today; the pots set on without you';
      const left = [s.lastKulfi === t || fullStomach() ? null : 'a kulfi',
        s.lastChurn === t || churnSpent() ? null : 'help churn',
        s.lastTalk === t ? null : 'the evening talk'].filter(Boolean);
      return `Irfan's Kulfi Cart — ${left.join(', ')} still on offer`;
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
      // At ten the bell goes quiet; the cart and sign are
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
        // Irfan churns in slow circles, unhurried as his kulfi.
        for (const f of figures)
          f.rotation.y = 0.9 + Math.sin(swayT * 0.9 + f.userData.phase) * 0.22;
      }
      if (api.panelKind === 'kulfi' && worldMovedOn()) {
        say('Irfan rings the bell once, soft, as you drift off. The kulfi sets on without you.');
        cd = Math.max(cd, 6); closePanel();
      }
      if (mode !== 'play' || busy() || dialogueBusy?.() || !awake) return;
      const onFoot = !player.vehicle && !player.seat && !player.swimming && !player.flying;
      if (d <= 8 && onFoot && Math.abs(at.y - player.pos.y) < 4) seenDay = todayKey(); // already found it, same floor
      if (d < 20 && d > 8 && seenDay !== todayKey() && onFoot &&
          Math.abs(at.y - player.pos.y) < 4 && !spentAll() && greetingLane(api)) {
        seenDay = todayKey();
        say(S().lastKulfi === todayKey() || fullStomach()
          ? 'Across the amber plaza, a small bell rings once — Irfan at his cart, pots in salted ice, the evening settling around him like it always does.'
          : 'Across the amber plaza, a small bell rings — Irfan is at his kulfi cart, and four o\'clock has forgiven the day again. Malai, kesar-pista, slow as evenings should be.');
      }
    },
  });
}
