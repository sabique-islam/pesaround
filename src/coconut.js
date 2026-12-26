import * as THREE from 'three';
import { clamp, dayKeyOf, hash, holdDays, savedCount, savedDay } from './util.js';
import { busyWorld, greetingLane, outbid, solidsClearOfPlayer } from './interplay.js';
import { clearSpot, ring, stallsSoFar } from './world/spot.js';

// The Tender Coconut Cart (run 143, god mandate) — at ten, when the
// Bengaluru sun stops being polite, Kumar anna wheels his cart into
// the shade and stacks the green coconuts in a pyramid that has
// never once fallen. One strike of the machete, a straw, and the
// whole afternoon becomes survivable. He knows who takes it sweet,
// who wants the malai scooped, who is pretending not to be broke.
// By six the husks are stacked, the pyramid is a memory, and the
// cart rolls home through the cooling light.

export const COCONUT_COST = 40;
const CART_TALK = [
  'Kumar anna taps a coconut and listens like a doctor. "This one," he says. "Sweet. The tree was happy that week. You can hear happiness if you tap gently."',
  '"People think shade is free," he says, splitting a husk in one stroke. "Shade is rented. From the tree, from the hour, from whoever planted before you were born. Pay with thanks."',
  'A student drinks in three gulps and runs. Kumar anna shakes his head fondly. "Fast drink, slow life. Sit two minutes. The coconut travelled further than you have. Respect the journey."',
  '"My father sold at this corner," he says. "Same cart, more rust. He said a campus is just a village that studies. Villages need one man who knows everybody\'s thirst."',
  'He scoops the malai out in one clean curl. "The soft part is the reward for finishing," he says. "Exams, friendships, coconuts. Most people throw away the best bit because it needs a spoon."',
  '"Noon is honest," Kumar anna says. "Morning promises, evening forgives, but noon just stands there and asks what you have actually done. Drink. Answer slower."',
  'The husk pile grows behind the cart, neat as a wall. "Nothing wasted," he says. "Husk for the garden, shell for the fire, water for you. Only people waste things. Learn from the coconut."',
  'Someone asks if he gets bored. "Bored? Every day the whole campus walks past thirsty and tells me its news. I am the noon newspaper. Devaraj anna has the morning. We compare editions."',
  '"Sweet or less sweet, I remember," he says. "A man who remembers your coconut remembers you. That is the whole business. The rest is just fruit."',
  'At six he stacks the last husks and wipes the machete. "Tomorrow the sun will try again," Kumar anna says. "So will the pyramid. We have an understanding, the sun and I."',
];

export function sanitizeCoconut(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return { drinks: savedCount(r.drinks), splits: savedCount(r.splits),
    talks: savedCount(r.talks), lastDrink: savedDay(r.lastDrink),
    lastSplit: savedDay(r.lastSplit), lastTalk: savedDay(r.lastTalk) };
}

export function createCoconut(deps) {
  const { scene, world, spatial, player, api, state, save, say, spend,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const todayKey = () => today?.() ?? dayKeyOf();
  const hour = () => getHour?.() ?? 13;
  const openHours = () => { const h = hour(); return h >= 10 && h < 18; };
  const S = () => {
    const st = (state.coconut ??= sanitizeCoconut(null));
    holdDays(st, todayKey(), 'lastDrink', 'lastSplit', 'lastTalk');
    return st;
  };
  const busy = () => api.panelOpen || busyWorld(api);
  const fullStomach = () => (+state.hunger || 0) >= 100;
  const spentAll = () => { const s = S(), t = todayKey();
    return (s.lastDrink === t || fullStomach()) && s.lastSplit === t && s.lastTalk === t; };
  const talkToday = () => CART_TALK[hash(todayKey()) % CART_TALK.length];

  const home = place('Plaza') ?? place('PES Lawn') ?? place('Campus Entrance');
  const apart = [...stallsSoFar(api),
    api.chess?.at, api.paper?.at, api.puri?.at, api.flower?.at, api.parrot?.at,
    api.watchman?.at, api.ghost?.at, api.adda?.at, api.street?.at, api.lake?.at, api.muse?.corner];
  const spot = home && clearSpot({ world, spatial }, home.x + 16, home.z - 6,
    { feet: [...ring(3.2), [-1.8, -0.9], [1.6, 1.1], [0, -1.2], [0, 0], [-1.2, 0.9], [1.3, -0.7]], apart });
  const at = spot ? { ...spot, name: 'The Tender Coconut Cart' } : null;

  let group = null; const figures = [];
  const solidSpecs = []; let solidHandles = [];
  if (at) {
    group = new THREE.Group(); group.name = 'coconut-cart';
    const mat = c => new THREE.MeshLambertMaterial({ color: c });
    const box = (w, h, d, c, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
      m.position.set(x, y, z); m.castShadow = true; group.add(m); return m;
    };
    // The cart: painted bed, two big wheels, handles, a pyramid of green.
    box(2.0, 0.12, 1.2, '#2a7a5a', 0, 0.85, 0);
    box(2.0, 0.35, 0.08, '#1f5c44', 0, 1.05, -0.56);
    box(2.0, 0.35, 0.08, '#1f5c44', 0, 1.05, 0.56);
    solidSpecs.push([0, 0, 1.15, 1.25]);
    for (const wz of [-0.68, 0.68]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.07, 14), mat('#3a2e22'));
      wheel.rotation.x = Math.PI / 2; wheel.position.set(-0.5, 0.42, wz);
      wheel.castShadow = true; group.add(wheel);
    }
    box(0.9, 0.06, 0.06, '#6a4a2e', 1.35, 0.7, -0.45);
    box(0.9, 0.06, 0.06, '#6a4a2e', 1.35, 0.7, 0.45);
    const nut = (x, y, z, c = '#4a8c3a') => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.14, 9, 7), mat(c));
      m.position.set(x, y, z); m.scale.y = 1.15; m.castShadow = true; group.add(m); return m;
    };
    for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++)
      nut(-0.75 + i * 0.3, 1.05, -0.3 + j * 0.3, (i + j) % 3 ? '#4a8c3a' : '#5da347');
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++)
      nut(-0.6 + i * 0.3, 1.3, -0.15 + j * 0.3);
    nut(-0.45, 1.54, 0); nut(-0.15, 1.54, 0); nut(-0.3, 1.76, 0);
    // Umbrella over the shade, sign on its post, husk pile behind.
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.6, 8), mat('#4a3a28'));
    pole.position.set(0.7, 1.3, 0.3); pole.castShadow = true; group.add(pole);
    const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.5, 0.45, 10), mat('#c9552e'));
    canopy.position.set(0.7, 2.65, 0.3); canopy.castShadow = true; group.add(canopy);
    solidSpecs.push([0.7, 0.3, 0.18, 2.6]);
    const signPole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.2, 8), mat('#4a3a28'));
    signPole.position.set(-1.8, 1.1, -0.9); signPole.castShadow = true; group.add(signPole);
    solidSpecs.push([-1.8, -0.9, 0.15, 2.2]);
    const sign = box(1.5, 0.5, 0.06, '#1f5c44', -1.8, 1.95, -0.9); sign.rotation.y = -0.35;
    for (let i = 0; i < 7; i++)
      nut(1.6 + (i % 3) * 0.28, 0.14 + Math.floor(i / 3) * 0.22, 1.1, '#7a6a4a');
    solidSpecs.push([1.85, 1.1, 0.55, 0.7]);
    // A stool in the shade for whoever sits two minutes.
    const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.46, 10), mat('#8a6a48'));
    stool.position.set(0, 0.23, -1.2); stool.castShadow = true; group.add(stool);
    solidSpecs.push([0, -1.2, 0.32, 0.46]);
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
    const kumar = figure(0.2, 1.15, '#e8e0cc', Math.PI);
    kumar.userData.phase = 0; figures.push(kumar);
    solidSpecs.push([0.2, 1.15, 0.36, 1.75]);
    const student = figure(-1.5, -1.5, '#3a5a8c', 0.8);
    student.userData.phase = 1.9; figures.push(student);
    solidSpecs.push([-1.5, -1.5, 0.34, 1.75]);
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
  }
  S();

  let cd = 0, seenDay = '', refuseCd = 0, panelDay = '';
  let seenState = state.coconut, swayT = Math.random() * 10;
  function syncTimeline() {
    if (state.coconut === seenState) return false;
    seenState = state.coconut;
    cd = 0; seenDay = ''; refuseCd = 0; panelDay = '';
    S();
    if (api.panelKind === 'coconut') closePanel();
    return true;
  }
  const co = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  function nearest() {
    if (!at || cd > 0 || !openHours() || busy() || spentAll() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.8 && Math.abs(at.y - player.pos.y) < 3)) return null;
    return outbid(api, 'coconut', d) ? null : { d, kind: 'coconut' };
  }

  function open() {
    syncTimeline();
    const s = S(), t = todayKey();
    panelDay = t;
    openPanel('coconut', `
      <h3>The Tender Coconut Cart</h3>
      <p class="gp-sub">Kumar anna's pyramid · coconuts drunk ${s.drinks} · husks split ${s.splits} · cart talks ${s.talks}</p>
      <p class="gp-note">In the midday shade, ten till six: one strike of the machete, a straw, and the afternoon becomes survivable. He remembers who takes it sweet.</p>
      <button data-act="co-drink"><span>Drink a tender coconut (₹${COCONUT_COST})${s.lastDrink === t ? ' — drunk today' : ''}</span><small>1</small></button>
      <button data-act="co-split"><span>Help split and stack the husks${s.lastSplit === t ? ' — split today' : ''}</span><small>2</small></button>
      <button data-act="co-talk"><span>Hear the cart talk${s.lastTalk === t ? ' — heard today' : ''}</span><small>3</small></button>
      <button data-act="co-leave-panel"><span>Leave the shade to it</span><small>Esc</small></button>`, act);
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
      say('The pyramid is a memory and the cart has rolled home through the cooling light. Kumar anna returns at ten, when the sun stops being polite.');
      cd = 6; closePanel(); return false;
    }
    if (worldMovedOn()) {
      say('Kumar anna holds a coconut half-open, waiting. "Sit two minutes when you come back. The coconut travelled further than you have."');
      cd = 6; closePanel(); return false;
    }
    if (api.rewardsOff?.()) {
      say('Kumar anna taps a coconut for whoever comes next. (Rewards paused — nothing marked; the cart respects the house rules.)');
      cd = 6; closePanel(); return false;
    }
    return true;
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true;
    if (api.panelKind !== 'coconut') return false;
    const s = S(), t = todayKey();
    if (a === 'co-leave-panel') { cd = 6; closePanel(); return true; }
    const kind = a === 'co-drink' ? 'drink' : a === 'co-split' ? 'split'
      : a === 'co-talk' ? 'talk' : null;
    if (!kind) return false;
    if (!guard()) return true;
    const stamp = kind === 'drink' ? 'lastDrink' : kind === 'split' ? 'lastSplit' : 'lastTalk';
    if (s[stamp] === t) {
      refuseSay(kind === 'drink' ? 'You have had today\'s coconut. "One a day keeps the noon honest," Kumar anna says. "Tomorrow I tap you a sweeter one."'
        : kind === 'split' ? 'You have split husks today; the pile stands neat as a wall. Nothing wasted, including you.'
        : 'You have heard today\'s cart talk. The noon newspaper has your thirst in it already.');
      return true;
    }
    if (kind === 'drink' && fullStomach()) {
      refuseSay('Kumar anna looks at you and puts the machete down. "Full stomach, full heart. Come back thirsty — a coconut forced is a coconut wasted."');
      return true;
    }
    const cost = kind === 'drink' ? COCONUT_COST : 0;
    if (cost && !(spend ?? api.spend)?.(cost)) {
      refuseSay(`That is ₹${cost} and your pockets are echoing. Kumar anna pours the last of his own into a steel glass. "Half now. The other half when the sun forgives you."`);
      return true;
    }
    if (kind === 'drink') {
      s.drinks++; s.lastDrink = t;
      state.hunger = clamp((+state.hunger || 0) + 18, 0, 100);
      state.energy = clamp((+state.energy || 0) + 8, 0, 100);
      state.comfort = clamp((+state.comfort || 0) + 6, 0, 100);
      say('One strike, a straw, and the first cold sweet pull of it resets the whole afternoon. Kumar anna scoops the malai out in one clean curl and hands it over like a prize. "The soft part," he says, "is the reward for finishing."');
      sound?.blip?.('cash');
    } else if (kind === 'split') {
      s.splits++; s.lastSplit = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say('You split husks beside the cart while the campus walks past thirsty and tells its news. Husk for the garden, shell for the fire, water for whoever comes next. Kumar anna inspects your pile and nods once, which from him is a certificate.');
      sound?.blip?.('ok');
    } else {
      s.talks++; s.lastTalk = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say(talkToday());
      sound?.blip?.('ok');
    }
    api.gainXp(kind === 'drink' ? 5 : 4, 'The Tender Coconut Cart');
    if (state.muse?.met) api.muse?.hearCoconut?.();
    cd = 6; save(); closePanel(); return true;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (api.panelKind === 'coconut') {
      const a = ['co-drink', 'co-split', 'co-talk'][['Digit1', 'Digit2', 'Digit3'].indexOf(e.code)];
      if (a) act(a);
    }
  });

  api.onPanelClose?.(kind => {
    if (kind === 'coconut') cd = Math.max(cd, 6);
  });

  function diaryHtml() {
    syncTimeline();
    const s = S(), t = todayKey();
    const left = [s.lastDrink === t || fullStomach() ? null : 'drink a tender coconut',
      s.lastSplit === t ? null : 'help split and stack the husks',
      s.lastTalk === t ? null : 'hear the cart talk'].filter(Boolean);
    const now = api.zombie?.active
      ? 'The cart stays home while the outbreak lasts — even noon has limits.'
      : !openHours()
      ? `The cart rolls into the shade at ten ${hour() < 10 ? 'this morning' : 'tomorrow morning'}.`
      : spentAll() ? 'Nothing left the cart can do for you today. Kumar anna would call that a complete day.'
      : busyWorld(api)
      ? 'Kumar anna is tapping coconuts in the shade, but your day is spoken for — finish what you are in the middle of first.'
      : `It is open now — ${left.join(', ')} still on offer.`;
    return `<p class="gp-note"><b>The Tender Coconut Cart</b> — Kumar anna's pyramid in the midday shade, ten till six. Drunk ${s.drinks}, husks split ${s.splits}, talks ${s.talks}. ${now}</p>`;
  }

  return Object.assign(co, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = todayKey();
      if (spentAll()) return 'The Tender Coconut Cart — nothing left today; the day is complete';
      const left = [s.lastDrink === t || fullStomach() ? null : 'a tender coconut',
        s.lastSplit === t ? null : 'split and stack the husks',
        s.lastTalk === t ? null : 'cart talk'].filter(Boolean);
      return `The Tender Coconut Cart — ${left.join(', ')} still on offer`;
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
      // The cart rolls home at six — pyramid, umbrella and all.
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
      if (api.panelKind === 'coconut' && worldMovedOn()) {
        say('Kumar anna holds a coconut half-open, waiting. "Sit two minutes when you come back."');
        cd = Math.max(cd, 6); closePanel();
      }
      if (mode !== 'play' || busy() || dialogueBusy?.() || !awake) return;
      const onFoot = !player.vehicle && !player.seat && !player.swimming && !player.flying;
      if (d <= 8 && onFoot && Math.abs(at.y - player.pos.y) < 4) seenDay = todayKey(); // already found it, same floor
      if (d < 20 && d > 8 && seenDay !== todayKey() && onFoot &&
          Math.abs(at.y - player.pos.y) < 4 && !spentAll() && greetingLane(api)) {
        seenDay = todayKey();
        say('One strike of a machete in the midday shade — Kumar anna, the Tender Coconut Cart, is tapping coconuts and listening for the happy ones. The pyramid has never once fallen.');
      }
    },
  });
}
