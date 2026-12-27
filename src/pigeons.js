import * as THREE from 'three';
import { clamp, dayKeyOf, hash, holdDays, savedCount, savedDay } from './util.js';
import { busyWorld, greetingLane, outbid, solidsClearOfPlayer, panelDigits, refuser, timelineSwap } from './interplay.js';
import { clearSpot, ring, stallsSoFar } from './world/spot.js';

// Shankar and the Pigeons (run 150, god mandate) — every campus
// has one old man the pigeons know by name, and here he is
// Shankar, six till ten, where the plaza wakes up. He has fed
// this flock longer than most students have been alive, and the
// flock, in return, tells him the weather before the sky does.

export const GRAIN_COST = 20;
const DAWN_TALK = [
  'Shankar counts the flock the way other people count money. "Forty-one," he says. "One is visiting relatives. She will be back Thursday."',
  'A pigeon with one white wing lands on his knee like it owns the deed. "Raja," he says. "He was a squab in the drain the year of the big rain."',
  'He scatters grain in a wide arc, never a pile. "A pile is an argument. An arc is a conversation. Everybody eats, nobody fights."',
  'Exam week the flock is quieter. Shankar swears they can smell dread. "So I bring extra. Courage is mostly breakfast."',
  'A first-year asks if they have names. Shankar looks offended on their behalf. "Of course. You do not feed strangers for thirty years."',
  'Rain coming, the flock feeds fast and low. "They know," he says, tying his grain bag tighter. "Carry an umbrella. They insist."',
  'The water bowl is washed every morning before the grain. "Guests get clean water first," he says. "That is the whole religion."',
  'A crow tries to join and is negotiated with, firmly, in pigeon. The crow leaves with one grain and its dignity. Diplomacy.',
  'At ten the flock lifts as one grey sheet and settles on the roof edge. Shankar watches like a man seeing family off at a station.',
  'He keeps a notebook of arrivals and losses, thirty years of small grey handwriting. "Somebody should remember them properly," he says.',
];

export function sanitizePigeons(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return { feeds: savedCount(r.feeds), bowls: savedCount(r.bowls),
    talks: savedCount(r.talks), lastFeed: savedDay(r.lastFeed),
    lastBowl: savedDay(r.lastBowl), lastTalk: savedDay(r.lastTalk) };
}

export function createPigeons(deps) {
  const { scene, world, spatial, player, api, state, save, say, spend,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const todayKey = () => today?.() ?? dayKeyOf();
  const hour = () => getHour?.() ?? 8;
  const openHours = () => { const h = hour(); return h >= 6 && h < 10; };
  const S = () => {
    const st = (state.pigeons ??= sanitizePigeons(null));
    holdDays(st, todayKey(), 'lastFeed', 'lastBowl', 'lastTalk');
    return st;
  };
  const busy = () => api.panelOpen || busyWorld(api);
  // Spent in effect too: grain only comforts, the bowl only
  // comforts and energises — at full stats those acts can only
  // refuse, so they count spent and F yields. The talk is the
  // story act; it lands regardless, like every stall's talk.
  const fullComfort = () => (+state.comfort || 0) >= 100;
  const bowlSpent = () => fullComfort() && (+state.energy || 0) >= 100;
  const spentAll = () => { const s = S(), t = todayKey();
    return (s.lastFeed === t || fullComfort()) &&
      (s.lastBowl === t || bowlSpent()) && s.lastTalk === t; };
  const talkToday = () => DAWN_TALK[hash(todayKey()) % DAWN_TALK.length];

  const home = place('Plaza') ?? place('PES Lawn');
  const apart = [...stallsSoFar(api),
    api.balloon?.at, api.cat?.at, api.coconut?.at, api.chess?.at, api.paper?.at, api.puri?.at, api.flower?.at, api.parrot?.at,
    api.watchman?.at, api.ghost?.at, api.adda?.at, api.street?.at, api.lake?.at, api.muse?.corner];
  const spot = home && clearSpot({ world, spatial }, home.x - 14, home.z + 14,
    { feet: [...ring(3.2), [-1.7, -0.8], [-1.19, -1.01], [-2.21, -0.59], [0, 0], [-0.9, -0.6], [1.2, 0.9]], apart });
  const at = spot ? { ...spot, name: 'Shankar and the Pigeons' } : null;

  let group = null; const figures = []; const birds = [];
  const solidSpecs = []; let solidHandles = []; let fixtureHandles = null;
  let flock = null;
  if (at) {
    group = new THREE.Group(); group.name = 'pigeon-corner';
    const mat = c => new THREE.MeshLambertMaterial({ color: c });
    const box = (w, h, d, c, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
      m.position.set(x, y, z); m.castShadow = true; group.add(m); return m;
    };
    // His bench and sign are fixtures of the corner; Shankar and
    // the flock keep six-till-ten hours.
    box(1.6, 0.09, 0.5, '#7a5c3e', 0, 0.46, 0);
    box(0.1, 0.46, 0.44, '#5c422a', -0.7, 0.23, 0);
    box(0.1, 0.46, 0.44, '#5c422a', 0.7, 0.23, 0);
    box(1.6, 0.4, 0.07, '#7a5c3e', 0, 0.78, -0.26);
    solidSpecs.push([0, 0, 0.75, 0.95, true]);
    const signPole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.7, 8), mat('#4a3a28'));
    signPole.position.set(-1.7, 0.85, -0.8); signPole.castShadow = true; group.add(signPole);
    solidSpecs.push([-1.7, -0.8, 0.15, 1.7, true]);
    const sign = box(1.2, 0.42, 0.06, '#5a6a72', -1.7, 1.5, -0.8); sign.rotation.y = 0.4;
    // Board ends hang at head height: solid, not walk-through (run 157).
    solidSpecs.push([-1.19, -1.01, 0.18, 1.71, true], [-2.21, -0.59, 0.18, 1.71, true]);
    // The water bowl, washed before the grain, always.
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.24, 0.14, 12), mat('#8a4a3a'));
    bowl.position.set(1.2, 0.07, 0.9); bowl.castShadow = true; group.add(bowl);
    const water = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.03, 12), mat('#7ab0c9'));
    water.position.set(1.2, 0.13, 0.9); group.add(water);
    solidSpecs.push([1.2, 0.9, 0.36, 0.3, true]);
    // The flock: grey bodies pecking in a wide arc, never a pile.
    flock = new THREE.Group();
    const greys = ['#8a8f96', '#6f747c', '#9aa0a6', '#7d838c', '#5f646c', '#a8adb2', '#878d94', '#767c84', '#959ba1'];
    greys.forEach((c, i) => {
      const a = (i / greys.length) * Math.PI * 1.5 - 0.4;
      const px = Math.sin(a) * (1.1 + (i % 3) * 0.45), pz = 1.15 + Math.cos(a) * 0.55;
      const bird = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), mat(c));
      body.scale.set(1, 0.85, 1.35); body.position.y = 0.13; body.castShadow = true; bird.add(body);
      const head2 = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), mat('#4a5560'));
      head2.position.set(0, 0.24, 0.13); bird.add(head2);
      const tail = box(0.09, 0.02, 0.16, c, 0, 0.14, -0.18);
      group.remove(tail); bird.add(tail); tail.position.set(0, 0.14, -0.18);
      bird.position.set(px, 0, pz); bird.rotation.y = a + 2.6;
      bird.userData.phase = i * 0.9;
      flock.add(bird); figures.push(bird); birds.push(bird);
    });
    group.add(flock);
    const figure = (x, z, colour, face) => {
      const g = new THREE.Group();
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.24, 0.72, 8), mat(colour));
      torso.position.y = 1.02; torso.castShadow = true; g.add(torso);
      const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.68, 8), mat(colour));
      legs.position.y = 0.34; g.add(legs);
      const head2 = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), mat('#6b4630'));
      head2.position.y = 1.58; g.add(head2);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.07, 10), mat('#d8d2c4'));
      cap.position.y = 1.7; g.add(cap);
      g.position.set(x, 0, z); g.rotation.y = face;
      group.add(g); return g;
    };
    const shankar = figure(-0.9, -0.6, '#e8e2d4', 0.8);
    shankar.userData.phase = 1.9; figures.push(shankar);
    solidSpecs.push([-0.9, -0.6, 0.34, 1.75]);
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
  }
  S();

  let cd = 0, seenDay = '', panelDay = '';
  const refuse = refuser(say), refuseSay = refuse.say;
  let swayT = Math.random() * 10;
  const syncTimeline = timelineSwap(state.pigeons, () => state.pigeons, () => {
    cd = 0; seenDay = ''; refuse.reset(); panelDay = '';
    S();
    if (api.panelKind === 'pigeons') closePanel();
  });
  const ct = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  function nearest() {
    if (!at || cd > 0 || !openHours() || busy() || spentAll() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.8 && Math.abs(at.y - player.pos.y) < 3)) return null;
    return outbid(api, 'pigeons', d) ? null : { d, kind: 'pigeons' };
  }

  function open() {
    syncTimeline();
    const s = S(), t = todayKey();
    panelDay = t;
    openPanel('pigeons', `
      <h3>Shankar and the Pigeons</h3>
      <p class="gp-sub">six till ten · grain scattered ${s.feeds} · bowls filled ${s.bowls} · dawn talks ${s.talks}</p>
      <p class="gp-note">Six till ten he feeds the flock where the plaza wakes up. An arc, never a pile: everybody eats, nobody fights.</p>
      <button data-act="pg-feed"><span>Scatter a handful of grain (₹${GRAIN_COST})${s.lastFeed === t ? ' — scattered today' : ''}</span><small>1</small></button>
      <button data-act="pg-bowl"><span>Wash and refill the water bowl${s.lastBowl === t ? ' — filled today' : ''}</span><small>2</small></button>
      <button data-act="pg-talk"><span>Hear the dawn talk${s.lastTalk === t ? ' — heard today' : ''}</span><small>3</small></button>
      <button data-act="pg-leave-panel"><span>Leave him to his flock</span><small>Esc</small></button>`, act);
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
      say('The bench is empty and the flock has lifted to the roof edge. Shankar is back at six tomorrow, with grain and the notebook.');
      cd = 6; closePanel(); return false;
    }
    if (worldMovedOn()) {
      say('Shankar waves you off with a handful half-scattered. The flock pecks on without you, patient as weather.');
      cd = 6; closePanel(); return false;
    }
    if (api.rewardsOff?.()) {
      say('Shankar will share his grain any day, but not today. (Rewards paused — nothing marked; even pigeons respect the house rules.)');
      cd = 6; closePanel(); return false;
    }
    return true;
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true;
    if (api.panelKind !== 'pigeons') return false;
    const s = S(), t = todayKey();
    if (a === 'pg-leave-panel') { cd = 6; closePanel(); return true; }
    const kind = a === 'pg-feed' ? 'feed' : a === 'pg-bowl' ? 'bowl'
      : a === 'pg-talk' ? 'talk' : null;
    if (!kind) return false;
    if (!guard()) return true;
    const stamp = kind === 'feed' ? 'lastFeed' : kind === 'bowl' ? 'lastBowl' : 'lastTalk';
    if (s[stamp] === t) {
      refuseSay(kind === 'feed' ? 'One handful a day is the house rule — the flock eats in arcs, not arguments. Shankar scatters the next one himself, for whoever is visiting relatives.'
        : kind === 'bowl' ? 'The bowl is washed and full for today. Shankar checks the water once more, approving, and sends you off.'
        : 'You have heard today\'s dawn talk. Shankar saves the rest for tomorrow\'s flock, which will need it just as much.');
      return true;
    }
    if (kind === 'feed' && fullComfort()) {
      refuseSay('You are already as comforted as a person gets — grain would be gilding it. Shankar keeps the handful for somebody whose morning needs it.');
      return true;
    }
    if (kind === 'bowl' && bowlSpent()) {
      refuseSay('Full of energy, full of comfort — washing bowls would be wasted on you today. Hear the dawn talk instead; talk is never wasted.');
      return true;
    }
    const cost = kind === 'feed' ? GRAIN_COST : 0;
    if (cost && !(spend ?? api.spend)?.(cost)) {
      refuseSay(`A handful is ₹${cost} and your pockets are echoing. Shankar shrugs kindly and scatters his own — come back solvent and Raja gets your grain.`);
      return true;
    }
    if (kind === 'feed') {
      s.feeds++; s.lastFeed = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say('Shankar pours the grain into your palm and shows you the arc — wide, low, never a pile. The flock arrives like grey weather and eats around your shoes, unhurried. Raja, one white wing, takes the grain nearest you. Chosen, probably.');
      sound?.blip?.('cash');
    } else if (kind === 'bowl') {
      s.bowls++; s.lastBowl = t;
      state.energy = clamp((+state.energy || 0) + 6, 0, 100);
      state.comfort = clamp((+state.comfort || 0) + 6, 0, 100);
      say('You wash the bowl the way he shows you — sand first, then water, then fresh water to the brim. Guests get clean water first; that is the whole religion. The flock drinks in turns, which Shankar says is manners, not thirst.');
      sound?.blip?.('ok');
    } else {
      s.talks++; s.lastTalk = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say(talkToday());
      sound?.blip?.('ok');
    }
    api.gainXp(kind === 'feed' ? 5 : 4, 'Shankar and the Pigeons');
    if (kind === 'feed' && state.muse?.met) api.muse?.hearPigeons?.();
    cd = 6; save(); closePanel(); return true;
  }

  panelDigits(api, 'pigeons', ['pg-feed', 'pg-bowl', 'pg-talk'], act);

  api.onPanelClose?.(kind => {
    if (kind === 'pigeons') cd = Math.max(cd, 6);
  });

  function diaryHtml() {
    syncTimeline();
    const s = S(), t = todayKey();
    const left = [s.lastFeed === t || fullComfort() ? null : 'scatter grain',
      s.lastBowl === t || bowlSpent() ? null : 'refill the water bowl',
      s.lastTalk === t ? null : 'hear the dawn talk'].filter(Boolean);
    const done = [s.lastFeed === t ? 'grain scattered' : null,
      s.lastBowl === t ? 'bowl filled' : null,
      s.lastTalk === t ? 'talk heard' : null].filter(Boolean);
    const now = api.zombie?.active
      ? 'The bench stands empty while the outbreak lasts — Shankar has taken his grain somewhere safer.'
      : !openHours()
      ? `He is back at six ${hour() < 6 ? 'this morning' : 'tomorrow morning'}, when the plaza wakes and the flock comes down.`
      : spentAll() ? `Nothing left for the flock today${done.length ? ` — ${done.join(', ')}` : ''}. The pigeons peck on without you.`
      : busyWorld(api)
      ? 'Shankar and his flock are at the bench, but your day is spoken for — finish what you are in the middle of first.'
      : `He is at the bench now — ${left.join(', ')} still on offer.`;
    return `<p class="gp-note"><b>Shankar and the Pigeons</b> — an arc, never a pile, six till ten. Grain ${s.feeds}, bowls ${s.bowls}, dawn talks ${s.talks}. ${now}</p>`;
  }

  return Object.assign(ct, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = todayKey();
      if (spentAll()) return 'Shankar — nothing left for the flock today; they peck on without you';
      const left = [s.lastFeed === t || fullComfort() ? null : 'scatter grain',
        s.lastBowl === t || bowlSpent() ? null : 'the water bowl',
        s.lastTalk === t ? null : 'the dawn talk'].filter(Boolean);
      return `Shankar and the Pigeons — ${left.join(', ')} still on offer`;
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
      // At ten the flock lifts to the roof edge; the bench and
      // sign are fixtures of the corner and stay.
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
        // Pecking: each bird dips on its own phase. Shankar
        // stands; he is not one of the flock, whatever Raja thinks.
        for (const f of birds)
          f.rotation.x = Math.max(0, Math.sin(swayT * 2.2 + f.userData.phase)) * 0.35;
      }
      if (api.panelKind === 'pigeons' && worldMovedOn()) {
        say('Shankar waves you off with a handful half-scattered. The flock pecks on without you.');
        cd = Math.max(cd, 6); closePanel();
      }
      if (mode !== 'play' || busy() || dialogueBusy?.() || !awake) return;
      const onFoot = !player.vehicle && !player.seat && !player.swimming && !player.flying;
      if (d <= 8 && onFoot && Math.abs(at.y - player.pos.y) < 4) seenDay = todayKey(); // already found it, same floor
      if (d < 20 && d > 8 && seenDay !== todayKey() && onFoot &&
          Math.abs(at.y - player.pos.y) < 4 && !spentAll() && greetingLane(api)) {
        seenDay = todayKey();
        say(S().lastFeed === todayKey()
          ? 'Across the waking plaza, a grey flock settles around one bench — Shankar counting heads, the notebook open. Forty-one, give or take one visiting relatives.'
          : 'Across the waking plaza, a grey flock rises and settles around one bench — Shankar is scattering grain in a wide arc, the way he has for thirty years. An arc, never a pile.');
      }
    },
  });
}
