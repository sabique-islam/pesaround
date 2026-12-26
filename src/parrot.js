import * as THREE from 'three';
import { clamp, dayKeyOf, hash, savedCount, savedDay } from './util.js';
import { busyWorld, greetingLane, outbid, solidsClearOfPlayer } from './interplay.js';
import { clearSpot, ring, stallsSoFar } from './world/spot.js';

// The Parrot Astrologer (run 132, god mandate) — Velu anna spreads a
// mat in the shade, nine till seven, and Raja the parrot does the
// actual astrology: twenty-seven cards fanned on the cloth, one beak,
// no hesitation. Students pretend they do not believe and queue
// anyway before placements. Velu anna has read fortunes at this gate
// longer than the gate has had a name for it, and Raja has never once
// picked the card anybody wanted. That, Velu anna says, is how you
// know it is working.

export const FORTUNE_COST = 50;
export const FEED_COST = 10;
const CARDS = [
  ['The Peacock', 'A proud creature is showing off somewhere near the theatre lawn at the blue hours. Go and be unimpressed, quietly. It works on peacocks and people.'],
  ['The Register', 'A man with a book knows your name almost right. Whatever you are carrying, own up to it before six in the morning.'],
  ['The Flask', 'Chai at two in the morning will fix what chai at two in the afternoon cannot. The night owls already know the address.'],
  ['The Bent Wheel', 'Something you ride is pulling to one side and you have been calling it character. It is not character. It is a spanner\'s worth of work.'],
  ['The Sole', 'You will run farther than you think, once what is under you is mended. Small repairs, beta. The semester is long.'],
  ['The Queue', 'Stand in a queue today and listen. The campus tells the truth only to people who are waiting for photocopies.'],
  ['The Chair', 'A new silhouette is waiting under a tree. Sit down. Let someone else decide who you are for twenty minutes.'],
  ['The Measuring Tape', 'You are not the size you were in first year. Get measured. Come out a new colour.'],
  ['The Lantern', 'Walk slow past the gate tonight. Kindness walks slow and does not look back. So does a clean conscience.'],
  ['The River Stone', 'By the lake, somebody is watching birds and pretending not to wait for company. Sit down at a respectful distance.'],
  ['The Chalk Line', 'Write one true line where the whole campus can read it. Anonymous is fine. True is the hard part.'],
  ['The Postbox', 'A letter you have not written is already owed. Write it badly. Bad letters arrive; perfect ones stay in drafts.'],
  ['The Kite String', 'The wind owes you one good afternoon. Take it before the exams take you.'],
  ['The Jar', 'Catch something glowing, wish properly, and let it go the same night. Wishes kept in jars turn into homework.'],
  ['The Green Hour', 'At dawn the parakeets hold parliament by the library. Scatter grain. Mithu remembers kindness longer than marks.'],
  ['The Marigold', 'Help finish a pattern somebody started before dawn. The outer ring is always the part that needs a second pair of hands.'],
  ['The Swapped Book', 'Leave a book, take a book. The one with the folded corner is the one meant for you; it always is.'],
  ['The Lost Umbrella', 'Something lost is waiting to be returned by the exact person who needs the returning more than the thing.'],
  ['The Garden Bed', 'Water something that is not yours today. The mess garden repays in a currency the mess cannot.'],
  ['The Telescope', 'On a clear night, look up on purpose. The Star Club has been saving you a turn at the eyepiece.'],
  ['The Lectern', 'There is a book that shapes the shaper. Read a page, then go and be slightly more deliberate.'],
  ['The Bench', 'Sit where the listening happens and do not fix anything for ten minutes. Somebody\'s whole week is in that silence.'],
  ['The Story', 'At dusk a circle is telling tales by the plaza. Tell yours badly and honestly; it will be woven into tomorrow\'s.'],
  ['The Song Circle', 'The evening adda is short one voice and it is yours. You do not have to be good. You have to be there.'],
  ['The Dog', 'A campus dog has chosen a person to follow and it might be you. Feed first, philosophise later.'],
  ['The Cow', 'The road belongs to Lakshmi and she is in no hurry. Neither, today, are you. Let traffic learn patience from you both.'],
  ['The Card Itself', 'Raja picked this one twice in his head before choosing it. Whatever you came to ask, you already know. Pay the parrot and go and do it.'],
];
const MAT_TALK = [
  'Velu anna fans the cards with two fingers, the way other men deal rummy. "Raja does not read palms," he says. "Palms lie. Beaks do not."',
  'A final-year asks about placements. Raja picks The Queue. Velu anna nods gravely. "Even the parrot says: wait your turn, it is coming."',
  'Someone asks if Raja ever gets it wrong. "Daily," Velu anna says. "That is the service. A fortune that is always right is just a timetable."',
  'Raja has a favourite card he is not allowed to pick for himself. Velu anna will not say which. "Professional ethics," he says.',
  'Rain threatens and Velu anna covers the cards before his own head. "Cards first," he says. "My future is already rained on, it can wait."',
  'A first-year pays, gets The Dog, and looks betrayed. By evening a campus dog is asleep on her bag. Velu anna accepts no credit. Raja accepts a groundnut.',
  '"Thirty years at this mat," Velu anna says. "Students come for the future and stay because somebody finally sat still with them."',
  'Raja screeches at a crow with the confidence of a landlord. "He owns the shade," Velu anna explains. "I only rent the mat."',
  'Someone asks what the cards say about love. Velu anna smiles. "Raja picks, I translate, and somehow it is always: talk to them like a person."',
  'At seven he rolls the mat like a scroll. "Tomorrow the future will be here again," he says. "It keeps office hours. So do we."',
];

export function sanitizeParrot(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return { fortunes: savedCount(r.fortunes), feeds: savedCount(r.feeds),
    talks: savedCount(r.talks), lastFortune: savedDay(r.lastFortune),
    lastFeed: savedDay(r.lastFeed), lastTalk: savedDay(r.lastTalk) };
}

export function createParrot(deps) {
  const { scene, world, spatial, player, api, state, save, say, spend,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const todayKey = () => today?.() ?? dayKeyOf();
  const hour = () => getHour?.() ?? 11;
  const openHours = () => { const h = hour(); return h >= 9 && h < 19; };
  const S = () => {
    const st = (state.parrot ??= sanitizeParrot(null));
    const t = todayKey();
    for (const k of ['lastFortune', 'lastFeed', 'lastTalk'])
      if (st[k] > t) st[k] = t;
    return st;
  };
  const busy = () => api.panelOpen || busyWorld(api);
  const spentAll = () => { const s = S(), t = todayKey();
    return s.lastFortune === t && s.lastFeed === t && s.lastTalk === t; };
  const cardToday = () => CARDS[hash(todayKey()) % CARDS.length];
  const talkToday = () => MAT_TALK[hash(todayKey()) % MAT_TALK.length];

  const home = place('Plaza') ?? place('Campus Entrance') ?? place('PES Lawn');
  const apart = [...stallsSoFar(api),
    api.watchman?.at, api.cobbler?.at, api.puncture?.at, api.ghost?.at,
    api.adda?.at, api.street?.at, api.lake?.at, api.muse?.corner];
  const spot = home && clearSpot({ world, spatial }, home.x - 12, home.z + 10,
    { feet: ring(3.2), apart });
  const at = spot ? { ...spot, name: 'The Parrot Astrologer' } : null;

  let group = null; const figures = []; let raja = null;
  const solidSpecs = []; let solidHandles = [];
  if (at) {
    group = new THREE.Group(); group.name = 'parrot-mat';
    const mat = c => new THREE.MeshLambertMaterial({ color: c });
    const box = (w, h, d, c, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
      m.position.set(x, y, z); m.castShadow = true; group.add(m); return m;
    };
    // The mat, the card fan, the little cage with its door open.
    box(2.6, 0.05, 1.8, '#8a3b4a', 0, 0.03, 0);
    box(2.6, 0.06, 0.18, '#d8a24a', 0, 0.035, 0.82);
    box(2.6, 0.06, 0.18, '#d8a24a', 0, 0.035, -0.82);
    for (let i = 0; i < 9; i++) {
      const a = -0.9 + i * 0.225;
      const card = box(0.16, 0.02, 0.26, i % 2 ? '#e8e2d2' : '#c96f4a',
        Math.sin(a) * 0.85, 0.08, 0.35 + Math.cos(a) * 0.3);
      card.rotation.y = a;
    }
    solidSpecs.push([0, 0, 1.15, 0.5]);
    // Cage on a stool, door open — Raja works free-range.
    box(0.55, 0.06, 0.55, '#5a4632', -1.7, 0.55, -0.4);
    for (const [lx, lz] of [[-1.9, -0.6], [-1.5, -0.6], [-1.9, -0.2], [-1.5, -0.2]])
      box(0.06, 0.55, 0.06, '#4a3a28', lx, 0.27, lz);
    const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.55, 10, 1, true),
      new THREE.MeshLambertMaterial({ color: '#8a8f96', wireframe: true }));
    cage.position.set(-1.7, 0.86, -0.4); group.add(cage);
    solidSpecs.push([-1.7, -0.4, 0.42, 1.2]);
    // Sign on its pole.
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.4, 8), mat('#4a3a28'));
    pole.position.set(1.9, 1.2, -0.9); pole.castShadow = true; group.add(pole);
    solidSpecs.push([1.9, -0.9, 0.15, 2.4]);
    const sign = box(1.5, 0.55, 0.06, '#274156', 1.9, 2.15, -0.9); sign.rotation.y = 0.4;
    // A low stool for the customer, a brass bowl for groundnuts.
    box(0.5, 0.08, 0.5, '#5a4632', 0, 0.32, 1.7);
    for (const [lx, lz] of [[-0.2, 1.5], [0.2, 1.5], [-0.2, 1.9], [0.2, 1.9]])
      box(0.06, 0.32, 0.06, '#4a3a28', lx, 0.16, lz);
    solidSpecs.push([0, 1.7, 0.38, 0.45]);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.1, 0.09, 10), mat('#c9a24a'));
    bowl.position.set(0.95, 0.1, 0.55); group.add(bowl);
    const figure = (x, z, colour, face, seated) => {
      const g = new THREE.Group();
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.23, 0.72, 8), mat(colour));
      torso.position.y = seated ? 0.72 : 1.02; torso.castShadow = true; g.add(torso);
      const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.68, 8), mat('#e8e2d2'));
      legs.position.y = seated ? 0.2 : 0.34;
      if (seated) legs.scale.set(1.25, 0.55, 1.25);
      g.add(legs);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), mat('#6b4630'));
      head.position.y = seated ? 1.28 : 1.58; g.add(head);
      g.position.set(x, 0, z); g.rotation.y = face;
      group.add(g); return g;
    };
    const velu = figure(0, -0.55, '#d8a24a', 0, true);
    velu.userData.phase = 0; figures.push(velu);
    solidSpecs.push([0, -0.55, 0.4, 1.45]);
    const student = figure(1.5, 1.5, '#31556e', -2.4, false);
    student.userData.phase = 2.1; figures.push(student);
    solidSpecs.push([1.5, 1.5, 0.34, 1.75]);
    // Raja himself: green body, red beak, long tail, total authority.
    raja = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), mat('#3f9e4d'));
    body.scale.set(1, 1.25, 1.15); body.position.y = 0.16; raja.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), mat('#57b865'));
    head.position.set(0, 0.32, 0.05); raja.add(head);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.09, 8), mat('#c93b2e'));
    beak.rotation.x = Math.PI / 2 + 0.5; beak.position.set(0, 0.3, 0.14); raja.add(beak);
    const tail = box(0.05, 0.02, 0.34, '#2e7d3c', 0, 0.1, -0.24);
    tail.rotation.x = 0.5; group.remove(tail); raja.add(tail);
    raja.position.set(0.55, 0.06, 0.75); raja.rotation.y = -0.6;
    group.add(raja);
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
  }
  S();

  let cd = 0, seenDay = '', refuseCd = 0, panelDay = '';
  let seenState = state.parrot, swayT = Math.random() * 10;
  function syncTimeline() {
    if (state.parrot === seenState) return false;
    seenState = state.parrot;
    cd = 0; seenDay = ''; refuseCd = 0; panelDay = '';
    S();
    if (api.panelKind === 'parrot') closePanel();
    return true;
  }
  const pa = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  function nearest() {
    if (!at || cd > 0 || !openHours() || busy() || spentAll() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.8 && Math.abs(at.y - player.pos.y) < 3)) return null;
    return outbid(api, 'parrot', d) ? null : { d, kind: 'parrot' };
  }

  function open() {
    syncTimeline();
    const s = S(), t = todayKey();
    panelDay = t;
    openPanel('parrot', `
      <h3>The Parrot Astrologer</h3>
      <p class="gp-sub">Velu anna's mat · fortunes ${s.fortunes} · groundnuts for Raja ${s.feeds} · mat talks ${s.talks}</p>
      <p class="gp-note">Twenty-seven cards fanned on a cloth, one green parrot, no hesitation. Raja picks, Velu anna translates, and somehow it is always about your actual week. Nine till seven; the future keeps office hours.</p>
      <button data-act="pa-fortune"><span>Let Raja pick your card (₹${FORTUNE_COST})${s.lastFortune === t ? ' — picked today' : ''}</span><small>1</small></button>
      <button data-act="pa-feed"><span>Groundnuts for Raja (₹${FEED_COST})${s.lastFeed === t ? ' — fed today' : ''}</span><small>2</small></button>
      <button data-act="pa-talk"><span>Sit on the mat, hear the talk${s.lastTalk === t ? ' — heard today' : ''}</span><small>3</small></button>
      <button data-act="pa-leave-panel"><span>Leave the future to its parrot</span><small>Esc</small></button>`, act);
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
      say('The mat is rolled and Raja is asleep with his head under one wing. The future returns at nine.');
      cd = 6; closePanel(); return false;
    }
    if (worldMovedOn()) {
      say('Raja screeches once, at nobody, with total authority. Velu anna waves you back to the shade.');
      cd = 6; closePanel(); return false;
    }
    if (api.rewardsOff?.()) {
      say('Raja picks a card, looks at it, and puts it back. (Rewards paused — nothing marked; even the parrot respects the house rules.)');
      cd = 6; closePanel(); return false;
    }
    return true;
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true;
    if (api.panelKind !== 'parrot') return false;
    const s = S(), t = todayKey();
    if (a === 'pa-leave-panel') { cd = 6; closePanel(); return true; }
    const kind = a === 'pa-fortune' ? 'fortune' : a === 'pa-feed' ? 'feed'
      : a === 'pa-talk' ? 'talk' : null;
    if (!kind) return false;
    if (!guard()) return true;
    const stamp = kind === 'fortune' ? 'lastFortune' : kind === 'feed' ? 'lastFeed' : 'lastTalk';
    if (s[stamp] === t) {
      refuseSay(kind === 'fortune' ? 'One card a day — Raja has spoken and Velu anna will not let him unspeak. "Tomorrow the future is fresh again."'
        : kind === 'feed' ? 'Raja is full and professionally unbribable till tomorrow. He accepts your respect instead.'
        : 'You have heard today\'s mat talk. The shade will have new news tomorrow; it always does.');
      return true;
    }
    const cost = kind === 'fortune' ? FORTUNE_COST : kind === 'feed' ? FEED_COST : 0;
    if (cost && !(spend ?? api.spend)?.(cost)) {
      refuseSay(`That is ₹${cost} and your pockets are echoing. Velu anna shrugs kindly. "The future is patient, beta. Come back with groundnut money."`);
      return true;
    }
    if (kind === 'fortune') {
      s.fortunes++; s.lastFortune = t;
      const [name, reading] = cardToday();
      state.comfort = clamp((+state.comfort || 0) + 10, 0, 100);
      say(`Raja struts the fan, stops, and pulls a card out with his whole chest. "${name}," Velu anna reads. ${reading}`);
      sound?.blip?.('cash');
    } else if (kind === 'feed') {
      s.feeds++; s.lastFeed = t;
      state.comfort = clamp((+state.comfort || 0) + 5, 0, 100);
      say('Raja takes the groundnut like a landlord accepting rent, cracks it, and screeches approval at the crow on the sign. Velu anna: "He likes you. Do not let it go to your head; it went to his."');
      sound?.blip?.('cash');
    } else {
      s.talks++; s.lastTalk = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say(talkToday());
      sound?.blip?.('ok');
    }
    api.gainXp(kind === 'fortune' ? 6 : 4, 'The Parrot Astrologer');
    if (state.muse?.met) api.muse?.hearParrot?.();
    cd = 6; save(); closePanel(); return true;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (api.panelKind === 'parrot') {
      const a = ['pa-fortune', 'pa-feed', 'pa-talk'][['Digit1', 'Digit2', 'Digit3'].indexOf(e.code)];
      if (a) act(a);
    }
  });

  api.onPanelClose?.(kind => {
    if (kind === 'parrot') cd = Math.max(cd, 6);
  });

  function diaryHtml() {
    syncTimeline();
    const s = S(), t = todayKey();
    const left = [s.lastFortune === t ? null : 'let Raja pick your card',
      s.lastFeed === t ? null : 'feed him groundnuts',
      s.lastTalk === t ? null : 'sit for the mat talk'].filter(Boolean);
    const now = api.zombie?.active
      ? 'The mat stays rolled while the outbreak lasts — even Raja has limits.'
      : !openHours()
      ? `The mat is rolled till nine ${hour() < 9 ? 'this morning' : 'tomorrow morning'}.`
      : spentAll() ? 'Card picked, parrot fed, talk heard. Velu anna would call that a complete consultation.'
      : busyWorld(api)
      ? 'Raja is on the mat, but your day is spoken for — finish what you are in the middle of first.'
      : `It is open now — ${left.join(', ')} still on offer.`;
    return `<p class="gp-note"><b>The Parrot Astrologer</b> — Velu anna's mat in the shade: twenty-seven cards, one parrot, nine till seven. Raja picks, Velu anna translates. Fortunes ${s.fortunes}, groundnuts ${s.feeds}, talks ${s.talks}. ${now}</p>`;
  }

  return Object.assign(pa, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = todayKey();
      if (spentAll()) return 'The Parrot Astrologer — card picked, Raja fed, talk heard; the future is satisfied';
      const left = [s.lastFortune === t ? null : 'Raja picks your card',
        s.lastFeed === t ? null : 'groundnuts for Raja',
        s.lastTalk === t ? null : 'mat talk'].filter(Boolean);
      return `The Parrot Astrologer — ${left.join(', ')} still on offer`;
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
      // The whole pitch rolls up at seven — mat, cage, sign and all.
      group.visible = awake && d < 180;
      if (awake && !solidHandles.length && solidsClearOfPlayer(at, solidSpecs, player))
        solidHandles = solidSpecs.map(([sx, sz, r, top]) =>
          spatial.addSolid?.([at.x + sx, at.z + sz, r], at.y - 0.2, at.y + top));
      else if (!awake && solidHandles.length) {
        solidHandles.forEach(h => spatial.removeSolid?.(h));
        solidHandles = [];
      }
      swayT += dt;
      if (group.visible) {
        for (const f of figures)
          f.rotation.x = Math.sin(swayT * 0.7 + f.userData.phase) * 0.03;
        if (raja) {
          raja.rotation.y = -0.6 + Math.sin(swayT * 0.9) * 0.45;
          raja.position.y = 0.06 + Math.abs(Math.sin(swayT * 2.2)) * 0.02;
        }
      }
      if (api.panelKind === 'parrot' && worldMovedOn()) {
        say('Raja screeches once, at nobody, with total authority. Velu anna waves you back to the shade.');
        cd = Math.max(cd, 6); closePanel();
      }
      if (mode !== 'play' || busy() || dialogueBusy?.() || !awake) return;
      const onFoot = !player.vehicle && !player.seat && !player.swimming && !player.flying;
      if (d <= 8 && onFoot && Math.abs(at.y - player.pos.y) < 4) seenDay = todayKey(); // already found it, same floor
      if (d < 20 && d > 8 && seenDay !== todayKey() && onFoot &&
          Math.abs(at.y - player.pos.y) < 4 && !spentAll() && greetingLane(api)) {
        seenDay = todayKey();
        say('A green parrot is strutting a fan of cards in the shade — the Parrot Astrologer is open. Raja has already judged your week, kindly.');
      }
    },
  });
}
