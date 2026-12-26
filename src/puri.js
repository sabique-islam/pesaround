import * as THREE from 'three';
import { clamp, dayKeyOf, hash, holdDays, savedCount, savedDay } from './util.js';
import { busyWorld, greetingLane, outbid, solidsClearOfPlayer } from './interplay.js';
import { clearSpot, ring, stallsSoFar } from './world/spot.js';

// The Pani Puri Cart (run 136, god mandate) — Bhaskar bhaiya wheels his
// cart out by the plaza at four, when lectures let go and the whole
// campus is suddenly, specifically hungry for something crisp, cold and
// dangerous. Six puris a plate, pani mixed to your courage, and a queue
// that is half the point: nobody eats pani puri alone, they eat it in a
// small standing parliament, nodding with their mouths full. By half
// nine the steel pots are empty, the last puri is always free, and the
// cart rolls home through the dark smelling of mint and tamarind.

export const PLATE_COST = 40;
const CART_TALK = [
  'Bhaskar bhaiya cracks puris one-handed, thumb, fill, dip, hand over, never breaking eye contact with the queue. "Speed is respect," he says. "A puri that waits is a puri that drowns."',
  'A final-year orders extra teekha before every placement interview. "If I can survive your pani, bhaiya, HR is nothing." He has been placed twice. The ritual continues anyway.',
  '"Sweet or spicy is not a taste," Bhaskar says, ladling. "It is a personality test the whole queue gets to watch. Choose like you mean it."',
  'Two friends split one plate and argue over the last puri with the gravity of a land dispute. Bhaskar settles it the way he always does: a seventh puri, free, cut in half. Diplomacy, crisped.',
  'Rain threatens and he covers the puris before himself. "I am waterproof," he says. "They are not. Priorities, beta."',
  'Someone asks for the pani recipe. He laughs into the steel pot. "Mint, tamarind, and twenty years of standing exactly here. The third one you cannot buy."',
  'A professor queues like everyone else, sleeves up, plate out. "At this cart," Bhaskar says, "there is no faculty. There is only next."',
  'The campus dog sits at a respectful distance, watching the queue. "He gets the broken ones," Bhaskar says. "Everybody at this cart eats. That is the whole business model."',
  '"People come for six puris," he says, wiping the counter. "They stay for the seventh minute, standing here, telling each other the day. I sell the excuse."',
  'At half nine he counts the last puris out loud and gives them away to whoever is still standing there. "Tomorrow fresh," he says. "Tonight, nobody goes home crisp-less."',
];

export function sanitizePuri(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return { plates: savedCount(r.plates), crushes: savedCount(r.crushes),
    talks: savedCount(r.talks), lastPlate: savedDay(r.lastPlate),
    lastCrush: savedDay(r.lastCrush), lastTalk: savedDay(r.lastTalk) };
}

export function createPuri(deps) {
  const { scene, world, spatial, player, api, state, save, say, spend,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const todayKey = () => today?.() ?? dayKeyOf();
  const hour = () => getHour?.() ?? 18;
  const openHours = () => { const h = hour(); return h >= 16 && h < 21.5; };
  const S = () => {
    const st = (state.puri ??= sanitizePuri(null));
    holdDays(st, todayKey(), 'lastPlate', 'lastCrush', 'lastTalk');
    return st;
  };
  const busy = () => api.panelOpen || busyWorld(api);
  const fullStomach = () => (+state.hunger || 0) >= 100;
  // Spent in effect too (run 138): only the plate left and a full
  // stomach means the panel can only refuse — yield F entirely.
  const spentAll = () => { const s = S(), t = todayKey();
    return (s.lastPlate === t || fullStomach()) && s.lastCrush === t && s.lastTalk === t; };
  const talkToday = () => CART_TALK[hash(todayKey()) % CART_TALK.length];

  const home = place('Plaza') ?? place('PES Lawn') ?? place('Campus Entrance');
  const apart = [...stallsSoFar(api),
    api.watchman?.at, api.cobbler?.at, api.puncture?.at, api.parrot?.at, api.flower?.at,
    api.ghost?.at, api.adda?.at, api.street?.at, api.lake?.at, api.muse?.corner];
  const spot = home && clearSpot({ world, spatial }, home.x - 14, home.z + 10,
    { feet: [...ring(3.2), [-1.9, -0.9], [1.8, 1.5], [0, -1.2], [0, 0], [-1.1, 0.9], [1.2, -0.6]], apart });
  const at = spot ? { ...spot, name: 'The Pani Puri Cart' } : null;

  let group = null; const figures = [];
  const solidSpecs = []; let solidHandles = [];
  if (at) {
    group = new THREE.Group(); group.name = 'puri-cart';
    const mat = c => new THREE.MeshLambertMaterial({ color: c });
    const box = (w, h, d, c, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
      m.position.set(x, y, z); m.castShadow = true; group.add(m); return m;
    };
    const ball = (r, c, x, y, z) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), mat(c));
      m.position.set(x, y, z); group.add(m); return m;
    };
    // The cart: painted body, big spoked wheels, a counter worn smooth.
    box(2.2, 0.9, 1.1, '#2a7d8c', 0, 0.75, 0);
    box(2.4, 0.08, 1.3, '#c8ccd2', 0, 1.24, 0);
    solidSpecs.push([0, 0, 1.25, 1.3]);
    for (const wx of [-0.85, 0.85]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.07, 14), mat('#3a322a'));
      wheel.rotation.z = Math.PI / 2; wheel.position.set(wx, 0.42, 0.62);
      wheel.castShadow = true; group.add(wheel);
    }
    // Steel pots of pani — mint green, tamarind brown — and the puri heap.
    for (const [px, c] of [[-0.65, '#4a8c3a'], [0.05, '#7a4a22']]) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.26, 0.42, 12), mat('#b8bcc2'));
      pot.position.set(px, 1.49, -0.15); pot.castShadow = true; group.add(pot);
      const pani = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.03, 12), mat(c));
      pani.position.set(px, 1.7, -0.15); group.add(pani);
    }
    for (let i = 0; i < 22; i++) {
      const a = i * 2.4, r = 0.1 + (i % 4) * 0.11;
      ball(0.085, i % 3 ? '#e0b96a' : '#d4a854',
        0.78 + Math.sin(a) * r, 1.36 + (i % 3) * 0.09, 0.1 + Math.cos(a) * r).scale.y = 0.8;
    }
    // Umbrella over it all, sign on its pole, stools for the parliament.
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.6, 8), mat('#4a3a28'));
    pole.position.set(-1.9, 1.3, -0.9); pole.castShadow = true; group.add(pole);
    solidSpecs.push([-1.9, -0.9, 0.15, 2.6]);
    const sign = box(1.5, 0.55, 0.06, '#c2541e', -1.9, 2.3, -0.9); sign.rotation.y = 0.4;
    const umbPole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.5, 8), mat('#6a5a44'));
    umbPole.position.set(0, 1.95, -0.3); group.add(umbPole);
    const umb = new THREE.Mesh(new THREE.ConeGeometry(1.7, 0.5, 10), mat('#d46a2a'));
    umb.position.set(0, 2.75, -0.3); umb.castShadow = true; group.add(umb);
    for (const [sx, sz] of [[-1.1, 0.9], [1.2, -0.6]]) {
      const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.45, 10), mat('#8a6a48'));
      stool.position.set(sx, 0.23, sz); stool.castShadow = true; group.add(stool);
      solidSpecs.push([sx, sz, 0.3, 0.45]);
    }
    const figure = (x, z, colour, face) => {
      const g = new THREE.Group();
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.24, 0.72, 8), mat(colour));
      torso.position.y = 1.02; torso.castShadow = true; g.add(torso);
      const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.68, 8), mat(colour));
      legs.position.y = 0.34; g.add(legs);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), mat('#6b4630'));
      head.position.y = 1.58; g.add(head);
      g.position.set(x, 0, z); g.rotation.y = face;
      group.add(g); return g;
    };
    const bhaskar = figure(0, -1.2, '#e8e2d4', 0);
    bhaskar.userData.phase = 0; figures.push(bhaskar);
    solidSpecs.push([0, -1.2, 0.36, 1.75]);
    const student = figure(1.8, 1.5, '#7a3a5a', -2.4);
    student.userData.phase = 1.7; figures.push(student);
    solidSpecs.push([1.8, 1.5, 0.34, 1.75]);
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
  }
  S();

  let cd = 0, seenDay = '', refuseCd = 0, panelDay = '';
  let seenState = state.puri, swayT = Math.random() * 10;
  function syncTimeline() {
    if (state.puri === seenState) return false;
    seenState = state.puri;
    cd = 0; seenDay = ''; refuseCd = 0; panelDay = '';
    S();
    if (api.panelKind === 'puri') closePanel();
    return true;
  }
  const pu = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  function nearest() {
    if (!at || cd > 0 || !openHours() || busy() || spentAll() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.8 && Math.abs(at.y - player.pos.y) < 3)) return null;
    return outbid(api, 'puri', d) ? null : { d, kind: 'puri' };
  }

  function open() {
    syncTimeline();
    const s = S(), t = todayKey();
    panelDay = t;
    openPanel('puri', `
      <h3>The Pani Puri Cart</h3>
      <p class="gp-sub">Bhaskar bhaiya's cart · plates ${s.plates} · puris crushed ${s.crushes} · cart talks ${s.talks}</p>
      <p class="gp-note">Six puris a plate, pani mixed to your courage, and a standing parliament of a queue. Sweet or spicy is a personality test the whole queue gets to watch. Four till half nine; the last puri is always free.</p>
      <button data-act="pu-plate"><span>A plate of puris (₹${PLATE_COST})${s.lastPlate === t ? ' — plated today' : ''}</span><small>1</small></button>
      <button data-act="pu-crush"><span>Help crush the puris${s.lastCrush === t ? ' — crushed today' : ''}</span><small>2</small></button>
      <button data-act="pu-talk"><span>Hear the cart talk${s.lastTalk === t ? ' — heard today' : ''}</span><small>3</small></button>
      <button data-act="pu-leave-panel"><span>Leave the queue to it</span><small>Esc</small></button>`, act);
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
    if (panelDay && panelDay !== todayKey()) {
      say('The pots are empty and the cart has rolled home through the dark, smelling of mint and tamarind. Bhaskar bhaiya returns at four.');
      cd = 6; closePanel(); return false;
    }
    if (worldMovedOn()) {
      say('Bhaskar bhaiya holds up a dripping puri. "Beta, a puri that waits is a puri that drowns. Come back when you can stand still for six."');
      cd = 6; closePanel(); return false;
    }
    if (api.rewardsOff?.()) {
      say('Bhaskar bhaiya keeps cracking puris for the queue. (Rewards paused — nothing marked; the cart respects the house rules.)');
      cd = 6; closePanel(); return false;
    }
    return true;
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true;
    if (api.panelKind !== 'puri') return false;
    const s = S(), t = todayKey();
    if (a === 'pu-leave-panel') { cd = 6; closePanel(); return true; }
    const kind = a === 'pu-plate' ? 'plate' : a === 'pu-crush' ? 'crush'
      : a === 'pu-talk' ? 'talk' : null;
    if (!kind) return false;
    if (!guard()) return true;
    const stamp = kind === 'plate' ? 'lastPlate' : kind === 'crush' ? 'lastCrush' : 'lastTalk';
    if (s[stamp] === t) {
      refuseSay(kind === 'plate' ? 'One plate an evening — your courage has already been measured today. "Tomorrow we test it again," Bhaskar bhaiya says.'
        : kind === 'crush' ? 'Your puris are already crushed, even as anything. "Good thumb," Bhaskar bhaiya says. "Come back tomorrow."'
        : 'You have heard today\'s cart talk. The queue will have new news tomorrow; it always does.');
      return true;
    }
    if (kind === 'plate' && fullStomach()) {
      refuseSay('Bhaskar bhaiya looks at you and shakes his head, kind and final. "Full stomach, beta. Pani puri on a full stomach is just paperwork. Come back hungry."');
      return true;
    }
    const cost = kind === 'plate' ? PLATE_COST : 0;
    if (cost && !(spend ?? api.spend)?.(cost)) {
      refuseSay(`That is ₹${cost} and your pockets are echoing. Bhaskar bhaiya slips you one broken puri anyway. "For the road. Pay me in evenings."`);
      return true;
    }
    if (kind === 'plate') {
      s.plates++; s.lastPlate = t;
      state.hunger = clamp((+state.hunger || 0) + 26, 0, 100);
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say('Thumb, fill, dip, hand over — six puris at the speed of respect, pani exactly as teekha as your courage, eaten standing in the small parliament of the queue, nodding with your mouth full. The seventh, as always, is free.');
      sound?.blip?.('cash');
    } else if (kind === 'crush') {
      s.crushes++; s.lastCrush = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say('You stand behind the counter and crack puris with your thumb, fill, dip, hand over, while the queue tells the cart its whole day. Only two drown. Bhaskar bhaiya eats those himself. "Quality control," he says.');
      sound?.blip?.('ok');
    } else {
      s.talks++; s.lastTalk = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say(talkToday());
      sound?.blip?.('ok');
    }
    api.gainXp(kind === 'plate' ? 5 : 4, 'The Pani Puri Cart');
    if (state.muse?.met) api.muse?.hearPuri?.();
    cd = 6; save(); closePanel(); return true;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (api.panelKind === 'puri') {
      const a = ['pu-plate', 'pu-crush', 'pu-talk'][['Digit1', 'Digit2', 'Digit3'].indexOf(e.code)];
      if (a) act(a);
    }
  });

  api.onPanelClose?.(kind => {
    if (kind === 'puri') cd = Math.max(cd, 6);
  });

  function diaryHtml() {
    syncTimeline();
    const s = S(), t = todayKey();
    const left = [s.lastPlate === t || fullStomach() ? null : 'eat a plate of puris',
      s.lastCrush === t ? null : 'help crush the puris',
      s.lastTalk === t ? null : 'hear the cart talk'].filter(Boolean);
    const now = api.zombie?.active
      ? 'The cart stays home while the outbreak lasts — even pani has limits.'
      : !openHours()
      ? `The cart is home till four ${hour() < 16 ? 'this afternoon' : 'tomorrow afternoon'}.`
      : spentAll() ? 'Nothing left the cart can do for you tonight. Bhaskar bhaiya would call that a complete evening.'
      : busyWorld(api)
      ? 'Bhaskar bhaiya is cracking puris by the plaza, but your day is spoken for — finish what you are in the middle of first.'
      : `It is open now — ${left.join(', ')} still on offer.`;
    return `<p class="gp-note"><b>The Pani Puri Cart</b> — Bhaskar bhaiya's cart by the plaza: six puris a plate, pani to your courage, four till half nine. Plates ${s.plates}, puris crushed ${s.crushes}, talks ${s.talks}. ${now}</p>`;
  }

  return Object.assign(pu, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = todayKey();
      if (spentAll()) return 'The Pani Puri Cart — nothing left tonight; the evening is complete';
      const left = [s.lastPlate === t || fullStomach() ? null : 'a plate of puris',
        s.lastCrush === t ? null : 'help crush the puris',
        s.lastTalk === t ? null : 'cart talk'].filter(Boolean);
      return `The Pani Puri Cart — ${left.join(', ')} still on offer`;
    },
    interact() { if (!nearest()) return false;
      seenDay = todayKey(); return open(); },
    update(dt, mode) {
      syncTimeline();
      cd = Math.max(0, cd - dt);
      refuseCd = Math.max(0, refuseCd - dt);
      if (!at || !group) return;
      const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
      const awake = openHours() && !api.zombie?.active;
      // The whole cart rolls home at half nine — umbrella, sign and all.
      group.visible = awake && d < 180;
      if (awake && !solidHandles.length && solidsClearOfPlayer(at, solidSpecs, player))
        solidHandles = solidSpecs.map(([sx, sz, r, top]) =>
          spatial.addSolid?.([at.x + sx, at.z + sz, r], at.y - 0.2, at.y + top));
      else if (!awake && solidHandles.length) {
        solidHandles.forEach(h => spatial.removeSolid?.(h));
        solidHandles = [];
      }
      swayT += dt;
      if (group.visible)
        for (const f of figures)
          f.rotation.x = Math.sin(swayT * 0.7 + f.userData.phase) * 0.03;
      if (api.panelKind === 'puri' && worldMovedOn()) {
        say('Bhaskar bhaiya holds up a dripping puri. "Beta, a puri that waits is a puri that drowns."');
        cd = Math.max(cd, 6); closePanel();
      }
      if (mode !== 'play' || busy() || dialogueBusy?.() || !awake) return;
      const onFoot = !player.vehicle && !player.seat && !player.swimming && !player.flying;
      if (d <= 8 && onFoot && Math.abs(at.y - player.pos.y) < 4) seenDay = todayKey(); // already found it, same floor
      if (d < 20 && d > 8 && seenDay !== todayKey() && onFoot &&
          Math.abs(at.y - player.pos.y) < 4 && !spentAll() && greetingLane(api)) {
        seenDay = todayKey();
        say('Mint and tamarind on the evening air by the plaza — Bhaskar bhaiya, the Pani Puri Cart, has his pots open. Sweet or spicy, the queue is already watching you decide.');
      }
    },
  });
}
