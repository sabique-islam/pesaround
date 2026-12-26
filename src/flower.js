import * as THREE from 'three';
import { clamp, dayKeyOf, hash, savedCount, savedDay } from './util.js';
import { busyWorld, greetingLane, outbid, solidsClearOfPlayer } from './interplay.js';
import { clearSpot, ring, stallsSoFar } from './world/spot.js';

// The Flower Akka (run 134, god mandate) — Selvi akka sets her basket
// down by the entrance at six, when the light is still deciding, and
// the whole campus smells of jasmine before it smells of anything
// else. Strands for hair, marigolds for thresholds, loose roses for
// apologies nobody will explain. She has strung flowers at this gate
// through every exam season anyone can remember, and she can tell
// what kind of day you are having by which colour your hand reaches
// for first. By noon the basket is empty and so is the pavement:
// a morning that has been properly started does not need her.

export const STRAND_COST = 30;
const BASKET_TALK = [
  'Selvi akka strings without looking, needle flashing. "Jasmine for the hair, marigold for the door, rose for the sorry," she says. "Every flower has its department. Like your college."',
  'A professor buys marigolds every Friday and never says for whom. "Twenty years," Selvi akka says. "Some thresholds you just keep bright."',
  'She weighs a strand in her palm like a jeweller. "Too tight, it bruises. Too loose, it falls by the second lecture. Everything good is strung in between."',
  'Rain in the forecast and she moves the basket under the awning before the first drop. "Flowers first," she says. "My sari has survived worse semesters."',
  'A first-year buys jasmine, then stands there not knowing how to wear it. Selvi akka pins it for her, one-handed, still stringing with the other. "There. Now the day knows you are coming."',
  '"People think flowers are for occasions," she says. "Occasions are rare. Mornings are daily. I sell for the daily."',
  'Someone asks if business is good before exams. She laughs. "Before exams they buy marigolds for luck. After results, roses — either way. I am recession-proof, beta."',
  'A campus dog sleeps with its nose in the fallen petals. "He pays in company," Selvi akka says. "Best customer. Never haggles."',
  'She keeps one strand aside every morning, unpriced. For whom, she will not say. "Somebody\'s day will need it by ten. It always finds them."',
  'At noon she shakes the basket out over the pavement, petals for whoever walks next. "Tomorrow, fresh," she says. "Yesterday\'s flowers make today\'s path. That is the whole philosophy, free of charge."',
];

export function sanitizeFlower(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return { strands: savedCount(r.strands), strings: savedCount(r.strings),
    talks: savedCount(r.talks), lastStrand: savedDay(r.lastStrand),
    lastString: savedDay(r.lastString), lastTalk: savedDay(r.lastTalk) };
}

export function createFlower(deps) {
  const { scene, world, spatial, player, api, state, save, say, spend,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const todayKey = () => today?.() ?? dayKeyOf();
  const hour = () => getHour?.() ?? 8;
  const openHours = () => { const h = hour(); return h >= 6 && h < 12; };
  const S = () => {
    const st = (state.flower ??= sanitizeFlower(null));
    const t = todayKey();
    for (const k of ['lastStrand', 'lastString', 'lastTalk'])
      if (st[k] > t) st[k] = t;
    return st;
  };
  const busy = () => api.panelOpen || busyWorld(api);
  const spentAll = () => { const s = S(), t = todayKey();
    return s.lastStrand === t && s.lastString === t && s.lastTalk === t; };
  const talkToday = () => BASKET_TALK[hash(todayKey()) % BASKET_TALK.length];

  const home = place('Campus Entrance') ?? place('Plaza') ?? place('PES Lawn');
  const apart = [...stallsSoFar(api),
    api.watchman?.at, api.cobbler?.at, api.puncture?.at, api.parrot?.at,
    api.ghost?.at, api.adda?.at, api.street?.at, api.lake?.at, api.muse?.corner];
  const spot = home && clearSpot({ world, spatial }, home.x + 14, home.z - 8,
    { feet: [...ring(3.2), [-1.9, -0.8], [1.7, 1.6], [0.55, 0.75], [1.55, 0.75],
        [-0.5, -1.15], [-0.5, 0], [0.9, -0.4]], apart });
  const at = spot ? { ...spot, name: 'The Flower Akka' } : null;

  let group = null; const figures = [];
  const solidSpecs = []; let solidHandles = [];
  if (at) {
    group = new THREE.Group(); group.name = 'flower-basket';
    const mat = c => new THREE.MeshLambertMaterial({ color: c });
    const box = (w, h, d, c, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
      m.position.set(x, y, z); m.castShadow = true; group.add(m); return m;
    };
    const ball = (r, c, x, y, z) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), mat(c));
      m.position.set(x, y, z); group.add(m); return m;
    };
    // Banana-leaf mat, the big basket, piles sorted by department.
    box(2.8, 0.04, 2.0, '#3e7d3a', 0, 0.02, 0);
    const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.62, 0.5, 12, 1, true),
      new THREE.MeshLambertMaterial({ color: '#a97c50', side: THREE.DoubleSide }));
    basket.position.set(-0.5, 0.27, 0); basket.castShadow = true; group.add(basket);
    solidSpecs.push([-0.5, 0, 0.95, 0.6]);
    // Marigolds heaped orange and yellow, roses to one side.
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4, r = 0.15 + (i % 5) * 0.13;
      ball(0.075, i % 3 ? '#e8862a' : '#f2c230',
        -0.5 + Math.sin(a) * r, 0.52 + (i % 4) * 0.05, Math.cos(a) * r);
    }
    for (let i = 0; i < 9; i++)
      ball(0.07, i % 2 ? '#c93b4a' : '#e87a8a', 0.75 + (i % 3) * 0.16, 0.12, -0.55 + Math.floor(i / 3) * 0.16);
    solidSpecs.push([0.9, -0.4, 0.42, 0.3]);
    // Jasmine strands hanging from a bamboo frame, white on green.
    for (const fx of [0.55, 1.55]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.9, 8), mat('#8a9a5b'));
      post.position.set(fx, 0.95, 0.75); post.castShadow = true; group.add(post);
      solidSpecs.push([fx, 0.75, 0.14, 1.9]);
    }
    solidSpecs.push([1.05, 0.75, 0.5, 1.9]); // the hanging strands themselves
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.15, 8), mat('#8a9a5b'));
    rail.rotation.z = Math.PI / 2; rail.position.set(1.05, 1.88, 0.75); group.add(rail);
    for (let sIdx = 0; sIdx < 6; sIdx++)
      for (let b = 0; b < 7; b++)
        ball(0.04, b % 2 ? '#f5f2e4' : '#e8e4cc',
          0.68 + sIdx * 0.15, 1.78 - b * 0.11, 0.75 + Math.sin(b + sIdx) * 0.02);
    // Sign on its pole, a steel tumbler of filter coffee going cold.
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.3, 8), mat('#4a3a28'));
    pole.position.set(-1.9, 1.15, -0.8); pole.castShadow = true; group.add(pole);
    solidSpecs.push([-1.9, -0.8, 0.15, 2.3]);
    const sign = box(1.5, 0.55, 0.06, '#7d2a4a', -1.9, 2.05, -0.8); sign.rotation.y = -0.4;
    const tumbler = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.045, 0.12, 10), mat('#c8ccd2'));
    tumbler.position.set(-1.35, 0.1, 0.65); group.add(tumbler);
    // Fallen petals on the pavement — yesterday's flowers, today's path.
    for (let i = 0; i < 14; i++) {
      const a = i * 1.7;
      ball(0.045, i % 2 ? '#e8862a' : '#f5f2e4',
        Math.sin(a) * (1.6 + (i % 3) * 0.4), 0.03, 1.2 + Math.cos(a) * 0.7).scale.y = 0.35;
    }
    const figure = (x, z, colour, face, seated) => {
      const g = new THREE.Group();
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.24, 0.72, 8), mat(colour));
      torso.position.y = seated ? 0.7 : 1.02; torso.castShadow = true; g.add(torso);
      const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.68, 8), mat(colour));
      legs.position.y = seated ? 0.18 : 0.34;
      if (seated) legs.scale.set(1.3, 0.5, 1.3);
      g.add(legs);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), mat('#6b4630'));
      head.position.y = seated ? 1.26 : 1.58; g.add(head);
      g.position.set(x, 0, z); g.rotation.y = face;
      group.add(g); return g;
    };
    const selvi = figure(-0.5, -1.15, '#b03060', 0, true);
    selvi.userData.phase = 0; figures.push(selvi);
    solidSpecs.push([-0.5, -1.15, 0.42, 1.45]);
    // Jasmine in her own hair, of course.
    for (let b = 0; b < 5; b++)
      ball(0.035, '#f5f2e4', -0.5 + Math.sin(b * 1.3) * 0.13, 1.36, -1.15 - Math.cos(b * 1.3) * 0.13);
    const student = figure(1.7, 1.6, '#3a6e5a', -2.5, false);
    student.userData.phase = 1.7; figures.push(student);
    solidSpecs.push([1.7, 1.6, 0.34, 1.75]);
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
  }
  S();

  let cd = 0, seenDay = '', refuseCd = 0, panelDay = '';
  let seenState = state.flower, swayT = Math.random() * 10;
  function syncTimeline() {
    if (state.flower === seenState) return false;
    seenState = state.flower;
    cd = 0; seenDay = ''; refuseCd = 0; panelDay = '';
    S();
    if (api.panelKind === 'flower') closePanel();
    return true;
  }
  const fl = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  function nearest() {
    if (!at || cd > 0 || !openHours() || busy() || spentAll() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.8 && Math.abs(at.y - player.pos.y) < 3)) return null;
    return outbid(api, 'flower', d) ? null : { d, kind: 'flower' };
  }

  function open() {
    syncTimeline();
    const s = S(), t = todayKey();
    panelDay = t;
    openPanel('flower', `
      <h3>The Flower Akka</h3>
      <p class="gp-sub">Selvi akka's basket · jasmine strands ${s.strands} · marigolds strung ${s.strings} · basket talks ${s.talks}</p>
      <p class="gp-note">Jasmine for the hair, marigold for the door, rose for the sorry — every flower has its department. Selvi akka strings without looking and reads your whole day off the colour your hand reaches for. Six till noon; mornings are daily.</p>
      <button data-act="fl-strand"><span>A strand of jasmine to wear (₹${STRAND_COST})${s.lastStrand === t ? ' — wearing today' : ''}</span><small>1</small></button>
      <button data-act="fl-string"><span>Sit and help string marigolds${s.lastString === t ? ' — strung today' : ''}</span><small>2</small></button>
      <button data-act="fl-talk"><span>Hear the basket talk${s.lastTalk === t ? ' — heard today' : ''}</span><small>3</small></button>
      <button data-act="fl-leave-panel"><span>Leave her to the morning</span><small>Esc</small></button>`, act);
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
      say('The basket is packed and the pavement is petalled. Selvi akka returns at six, with the light.');
      cd = 6; closePanel(); return false;
    }
    if (worldMovedOn()) {
      say('Selvi akka waves a half-strung garland at you. "Morning does not wait, beta. Neither does jasmine."');
      cd = 6; closePanel(); return false;
    }
    if (api.rewardsOff?.()) {
      say('Selvi akka keeps stringing, unbothered. (Rewards paused — nothing marked; the flowers respect the house rules.)');
      cd = 6; closePanel(); return false;
    }
    return true;
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true;
    if (api.panelKind !== 'flower') return false;
    const s = S(), t = todayKey();
    if (a === 'fl-leave-panel') { cd = 6; closePanel(); return true; }
    const kind = a === 'fl-strand' ? 'strand' : a === 'fl-string' ? 'string'
      : a === 'fl-talk' ? 'talk' : null;
    if (!kind) return false;
    if (!guard()) return true;
    const stamp = kind === 'strand' ? 'lastStrand' : kind === 'string' ? 'lastString' : 'lastTalk';
    if (s[stamp] === t) {
      refuseSay(kind === 'strand' ? 'One strand a morning — you are already wearing today\'s. "More than that and the bees will follow you to lectures."'
        : kind === 'string' ? 'Your marigolds are already on the string, orange and yellow, even as anything. "Good hands," Selvi akka says. "Come back tomorrow."'
        : 'You have heard today\'s basket talk. The pavement will have new news tomorrow; it always does.');
      return true;
    }
    const cost = kind === 'strand' ? STRAND_COST : 0;
    if (cost && !(spend ?? api.spend)?.(cost)) {
      refuseSay(`That is ₹${cost} and your pockets are echoing. Selvi akka tucks a loose marigold behind your ear anyway. "For the threshold, beta. Pay me in mornings."`);
      return true;
    }
    if (kind === 'strand') {
      s.strands++; s.lastStrand = t;
      state.comfort = clamp((+state.comfort || 0) + 10, 0, 100);
      say('Selvi akka lifts a strand off the frame, still cool from the morning, and settles it in your hair with one practised hand. The whole gate smells of jasmine now, or possibly that is just you. "There. Now the day knows you are coming."');
      sound?.blip?.('cash');
    } else if (kind === 'string') {
      s.strings++; s.lastString = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say('You sit on the banana leaf and string marigolds, orange, yellow, orange, yellow, while the campus wakes up around the basket. Your garland is only slightly crooked. Selvi akka hangs it with the straight ones anyway. "Crooked ones sell first. They look handmade, because they are."');
      sound?.blip?.('ok');
    } else {
      s.talks++; s.lastTalk = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say(talkToday());
      sound?.blip?.('ok');
    }
    api.gainXp(kind === 'strand' ? 5 : 4, 'The Flower Akka');
    if (state.muse?.met) api.muse?.hearFlower?.();
    cd = 6; save(); closePanel(); return true;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (api.panelKind === 'flower') {
      const a = ['fl-strand', 'fl-string', 'fl-talk'][['Digit1', 'Digit2', 'Digit3'].indexOf(e.code)];
      if (a) act(a);
    }
  });

  api.onPanelClose?.(kind => {
    if (kind === 'flower') cd = Math.max(cd, 6);
  });

  function diaryHtml() {
    syncTimeline();
    const s = S(), t = todayKey();
    const left = [s.lastStrand === t ? null : 'wear a jasmine strand',
      s.lastString === t ? null : 'help string marigolds',
      s.lastTalk === t ? null : 'hear the basket talk'].filter(Boolean);
    const now = api.zombie?.active
      ? 'The basket stays packed while the outbreak lasts — even jasmine has limits.'
      : !openHours()
      ? `The basket is packed till six ${hour() < 6 ? 'this morning' : 'tomorrow morning'}.`
      : spentAll() ? 'Strand worn, marigolds strung, talk heard. Selvi akka would call that a complete morning.'
      : busyWorld(api)
      ? 'Selvi akka is stringing by the gate, but your day is spoken for — finish what you are in the middle of first.'
      : `It is open now — ${left.join(', ')} still on offer.`;
    return `<p class="gp-note"><b>The Flower Akka</b> — Selvi akka's basket by the entrance: jasmine for the hair, marigold for the door, six till noon. Strands ${s.strands}, marigolds strung ${s.strings}, talks ${s.talks}. ${now}</p>`;
  }

  return Object.assign(fl, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = todayKey();
      if (spentAll()) return 'The Flower Akka — strand worn, marigolds strung, talk heard; the morning is complete';
      const left = [s.lastStrand === t ? null : 'a jasmine strand to wear',
        s.lastString === t ? null : 'help string marigolds',
        s.lastTalk === t ? null : 'basket talk'].filter(Boolean);
      return `The Flower Akka — ${left.join(', ')} still on offer`;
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
      // The whole basket packs up at noon — frame, sign and all.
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
      if (api.panelKind === 'flower' && worldMovedOn()) {
        say('Selvi akka waves a half-strung garland at you. "Morning does not wait, beta. Neither does jasmine."');
        cd = Math.max(cd, 6); closePanel();
      }
      if (mode !== 'play' || busy() || dialogueBusy?.() || !awake) return;
      const onFoot = !player.vehicle && !player.seat && !player.swimming && !player.flying;
      if (d <= 8 && onFoot && Math.abs(at.y - player.pos.y) < 4) seenDay = todayKey(); // already found it, same floor
      if (d < 20 && d > 8 && seenDay !== todayKey() && onFoot &&
          Math.abs(at.y - player.pos.y) < 4 && !spentAll() && greetingLane(api)) {
        seenDay = todayKey();
        say('Jasmine on the morning air by the entrance — Selvi akka, the Flower Akka, has her basket out. She has already read your day off the colour you are reaching for.');
      }
    },
  });
}
