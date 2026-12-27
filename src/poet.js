import * as THREE from 'three';
import { clamp, dayKeyOf, hash, holdDays, savedCount, savedDay } from './util.js';
import { busyWorld, greetingLane, outbid, solidsClearOfPlayer, panelDigits, refuser, timelineSwap } from './interplay.js';
import { clearSpot, ring, stallsSoFar } from './world/spot.js';

// Anthony's Typewriter Poems (run 158, god mandate) — every
// campus has one person who believes a stranger's evening can
// be improved by eight typed lines. Anthony sets his folding
// desk by the plaza at four, a 1962 portable with a ribbon
// older than most students, and types till nine: one poem per
// person per day, about whatever they are carrying. He asks
// one question — "what is today about?" — and never repeats
// an answer back wrong.
export const POET_COST = 40;
const EVENING_TALK = [
  'Anthony feeds a fresh sheet in and cracks his knuckles like a pianist. "Paper first," he says. "Courage second. That is the whole method."',
  '"I typed love letters for hostel boys in 1987," Anthony says. "Two rupees a page, spelling corrected free. Half of them married. I take some credit."',
  'A student asks for a poem about exams and leaves holding one about rain. "Exams are weather," Anthony says. "I typed the true thing."',
  'He keeps every spoiled sheet in a tin, dated. "Drafts are proof I was here," he says. "Perfect pages could be anybody\'s."',
  '"The letter E sticks," he warns, tapping it twice. "So my poems lean on other vowels. Constraint is just style with its sleeves rolled."',
  'Fest week the queue doubles. "Everyone wants a poem when they are happy," Anthony says. "The brave ones come on ordinary Tuesdays."',
  'A boy asks for something funny and pretends it is for a friend. Anthony types it beautifully. "For the friend," he says, handing it over. "Tell him the poet believed him."',
  '"A poem is not advice," he says, rolling the sheet out. "Advice you can argue with. A poem just sits beside you till the bus comes."',
  'At nine he types one last sheet for nobody, folds it into the tin, and closes the case. "For the desk," he says. "It also had a day."',
  '"People think I sell poems," Anthony says, wiping the keys down. "I sell proof that somebody stopped, sat, and let the evening be about them for eight lines."',
];

export function sanitizePoet(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return { poems: savedCount(r.poems), helps: savedCount(r.helps),
    talks: savedCount(r.talks), lastPoem: savedDay(r.lastPoem),
    lastHelp: savedDay(r.lastHelp), lastTalk: savedDay(r.lastTalk) };
}

export function createPoet(deps) {
  const { scene, world, spatial, player, api, state, save, say, spend,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const todayKey = () => today?.() ?? dayKeyOf();
  const hour = () => getHour?.() ?? 18;
  const openHours = () => { const h = hour(); return h >= 16 && h < 21; };
  const S = () => {
    const st = (state.poet ??= sanitizePoet(null));
    holdDays(st, todayKey(), 'lastPoem', 'lastHelp', 'lastTalk');
    return st;
  };
  const busy = () => api.panelOpen || busyWorld(api);
  // Spent in effect too: a poem only comforts, helping with the
  // ribbons only comforts and energises — at full stats those acts
  // can only refuse, so they count spent and F yields. The talk
  // is the story act; it lands regardless, like every stall's.
  const fullHeart = () => (+state.comfort || 0) >= 100;
  const helpSpent = () => (+state.comfort || 0) >= 100 && (+state.energy || 0) >= 100;
  const spentAll = () => { const s = S(), t = todayKey();
    return (s.lastPoem === t || fullHeart()) &&
      (s.lastHelp === t || helpSpent()) && s.lastTalk === t; };
  const talkToday = () => EVENING_TALK[hash(todayKey()) % EVENING_TALK.length];

  const home = place('Plaza') ?? place('PES Lawn');
  const apart = [...stallsSoFar(api),
    api.mehndi?.at, api.kulfi?.at, api.pigeons?.at, api.balloon?.at, api.cat?.at, api.coconut?.at, api.chess?.at, api.paper?.at, api.puri?.at, api.flower?.at, api.parrot?.at,
    api.watchman?.at, api.ghost?.at, api.adda?.at, api.street?.at, api.lake?.at, api.muse?.corner];
  const spot = home && clearSpot({ world, spatial }, home.x + 22, home.z - 12,
    { feet: [...ring(3.2), [1.7, -0.8], [2.21, -0.59], [1.19, -1.01], [0, 0], [-0.9, -0.7], [0.9, 0.7], [1.4, 0.9]], apart });
  const at = spot ? { ...spot, name: "Anthony's Typewriter Poems" } : null;

  let group = null; const figures = [];
  const solidSpecs = []; let solidHandles = []; let fixtureHandles = null;
  if (at) {
    group = new THREE.Group(); group.name = 'poet-desk';
    const mat = c => new THREE.MeshLambertMaterial({ color: c });
    const box = (w, h, d, c, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
      m.position.set(x, y, z); m.castShadow = true; group.add(m); return m;
    };
    // The low table, sign and cushion stack are fixtures of the
    // desk; Anthony and his listener keep four-till-nine hours.
    box(1.5, 0.1, 0.9, '#5a4632', 0, 0.72, 0); // folding desk top
    for (const [lx, lz] of [[-0.65, 0.35], [0.65, 0.35], [-0.65, -0.35], [0.65, -0.35]])
      box(0.07, 0.72, 0.07, '#3a2c1e', lx, 0.36, lz);
    box(0.62, 0.16, 0.42, '#2e3438', -0.15, 0.85, 0); // the 1962 portable
    // A sheet in the platen, mid-poem, and the ribbon tin beside it.
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.26, 0.05, 12), mat('#c9a227'));
    tray.position.set(0.45, 0.8, 0.15); group.add(tray);
    for (let i = 0; i < 5; i++) {
      const spool = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 10), mat('#8a2f2f'));
      spool.position.set(0.36 + (i % 3) * 0.13, 0.84, 0.08 + Math.floor(i / 3) * 0.13);
      spool.rotation.x = 0.1; spool.castShadow = true; group.add(spool);
    }
    // The sheet in the machine, eight lines and counting.
    const book = box(0.34, 0.44, 0.02, '#f2ead8', -0.15, 1.12, -0.16); book.rotation.x = -0.25;
    solidSpecs.push([0, 0, 0.85, 0.62, true]);
    const signPole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.7, 8), mat('#4a3a28'));
    signPole.position.set(1.7, 0.85, -0.8); signPole.castShadow = true; group.add(signPole);
    solidSpecs.push([1.7, -0.8, 0.15, 1.7, true]);
    const sign = box(1.2, 0.42, 0.06, '#2e4a5a', 1.7, 1.5, -0.8); sign.rotation.y = -0.4;
    // Board ends hang at head height: solid from birth (run 154's lesson).
    solidSpecs.push([2.21, -0.59, 0.18, 1.71, true], [1.19, -1.01, 0.18, 1.71, true]);
    // A crate of paper and spoiled drafts, dated, kept.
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
    const anthony = figure(-0.9, -0.7, '#2e4a5a', 0.9, '#6e4526');
    anthony.userData.phase = 0.7; figures.push(anthony);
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
  const syncTimeline = timelineSwap(state.poet, () => state.poet, () => {
    cd = 0; seenDay = ''; refuse.reset(); panelDay = '';
    S();
    if (api.panelKind === 'poet') closePanel();
  });
  const ct = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  function nearest() {
    if (!at || cd > 0 || !openHours() || busy() || spentAll() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.8 && Math.abs(at.y - player.pos.y) < 3)) return null;
    return outbid(api, 'poet', d) ? null : { d, kind: 'poet' };
  }

  function open() {
    syncTimeline();
    const s = S(), t = todayKey();
    panelDay = t;
    openPanel('poet', `
      <h3>Anthony's Typewriter Poems</h3>
      <p class="gp-sub">four till nine · poems typed ${s.poems} · ribbons helped with ${s.helps} · evening talks ${s.talks}</p>
      <p class="gp-note">One poem per person per day, about whatever today is about. He asks one question, types eight lines, and never repeats an answer back wrong.</p>
      <button data-act="pt-poem"><span>A poem of your own (₹${POET_COST})${s.lastPoem === t ? ' — typed today' : fullHeart() ? ' — full of comfort already' : ''}</span><small>1</small></button>
      <button data-act="pt-help"><span>Help sort the ribbons and paper${s.lastHelp === t ? ' — helped today' : helpSpent() ? ' — full of energy and comfort' : ''}</span><small>2</small></button>
      <button data-act="pt-talk"><span>Hear the evening talk${s.lastTalk === t ? ' — heard today' : ''}</span><small>3</small></button>
      <button data-act="pt-leave-panel"><span>Leave him to his keys</span><small>Esc</small></button>`, act);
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
      say('The desk is folded and the case is closed. Anthony is back at four tomorrow, when the evenings need poems again.');
      cd = 6; closePanel(); return false;
    }
    if (worldMovedOn()) {
      say('Anthony stops mid-line as you drift off. "The poem waits," he says. "Poems are patient. Come back seated."');
      cd = 6; closePanel(); return false;
    }
    if (api.rewardsOff?.()) {
      say('Anthony would type for you any day, but not this one. (Rewards paused — nothing marked; even the muse respects the house rules.)');
      cd = 6; closePanel(); return false;
    }
    return true;
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true;
    if (api.panelKind !== 'poet') return false;
    const s = S(), t = todayKey();
    if (a === 'pt-leave-panel') { cd = 6; closePanel(); return true; }
    const kind = a === 'pt-poem' ? 'poem' : a === 'pt-help' ? 'help'
      : a === 'pt-talk' ? 'talk' : null;
    if (!kind) return false;
    if (!guard()) return true;
    const stamp = kind === 'poem' ? 'lastPoem' : kind === 'help' ? 'lastHelp' : 'lastTalk';
    if (s[stamp] === t) {
      refuseSay(kind === 'poem' ? 'One poem a day is the house rule — tomorrow gets its own eight lines. Anthony nods at the crate. Sit. Watch somebody else be brave.'
        : kind === 'help' ? 'The ribbons are sorted and the paper is squared. Anthony taps the E key twice. "Tomorrow we sort again, and you may supervise."'
        : 'You have heard today\'s evening talk. Anthony saves the rest for tomorrow\'s four o\'clock, which will need poems too.');
      return true;
    }
    if (kind === 'poem' && fullHeart()) {
      refuseSay('Full of comfort already — a poem would be wasted on you today. Anthony keeps the sheet for somebody whose week needs it more.');
      return true;
    }
    if (kind === 'help' && helpSpent()) {
      refuseSay('Full of energy, full of comfort — sorting ribbons would be wasted on you today. Hear the evening talk instead; talk types darker.');
      return true;
    }
    const cost = kind === 'poem' ? POET_COST : 0;
    if (cost && !(spend ?? api.spend)?.(cost)) {
      refuseSay(`A poem is ₹${cost} and your pockets are echoing. Anthony shrugs kindly and turns to the next sitter — come back solvent, the sheet keeps.`);
      return true;
    }
    if (kind === 'poem') {
      s.poems++; s.lastPoem = t;
      state.comfort = clamp((+state.comfort || 0) + 12, 0, 100);
      say('"What is today about?" Anthony asks, and you tell him the true thing. Eight lines later the sheet comes out warm from the keys — your evening, typed back to you kinder than you said it. "Carry it folded," he says. "Poems travel better folded."');
      sound?.blip?.('cash');
    } else if (kind === 'help') {
      s.helps++; s.lastHelp = t;
      state.energy = clamp((+state.energy || 0) + 6, 0, 100);
      state.comfort = clamp((+state.comfort || 0) + 6, 0, 100);
      say('You sort the ribbons and square the paper the way he shows you — red side down, drafts dated, nothing wasted. "Good hands," Anthony says. "Careful ones. The desk notices careful hands."');
      sound?.blip?.('ok');
    } else {
      s.talks++; s.lastTalk = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say(talkToday());
      sound?.blip?.('ok');
    }
    api.gainXp(kind === 'poem' ? 5 : 4, "Anthony's Typewriter Poems");
    if (kind === 'poem' && state.muse?.met) api.muse?.hearPoet?.();
    cd = 6; save(); closePanel(); return true;
  }

  panelDigits(api, 'poet', ['pt-poem', 'pt-help', 'pt-talk'], act);

  api.onPanelClose?.(kind => {
    if (kind === 'poet') cd = Math.max(cd, 6);
  });

  function diaryHtml() {
    syncTimeline();
    const s = S(), t = todayKey();
    const left = [s.lastPoem === t || fullHeart() ? null : 'a poem of your own',
      s.lastHelp === t || helpSpent() ? null : 'help sort the ribbons',
      s.lastTalk === t ? null : 'hear the evening talk'].filter(Boolean);
    const done = [s.lastPoem === t ? 'poem typed' : null,
      s.lastHelp === t ? 'ribbons sorted' : null,
      s.lastTalk === t ? 'talk heard' : null].filter(Boolean);
    const now = !at
      ? 'No corner of this campus would hold his desk — the poems are typed somewhere beyond the gates tonight.'
      : api.zombie?.active
      ? 'The desk stands folded and silent while the outbreak lasts — Anthony has taken his typewriter somewhere safer.'
      : !openHours()
      ? `He sets the desk at four ${hour() < 16 ? 'this afternoon' : 'tomorrow afternoon'}, when the evenings need poems.`
      : spentAll() ? `Nothing left at the desk today${done.length ? ` — ${done.join(', ')}` : ''}. The keys clatter on without you.`
      : busyWorld(api)
      ? 'Anthony and his typewriter are at the desk, but your day is spoken for — finish what you are in the middle of first.'
      : `He is at the desk now — ${left.join(', ')} still on offer.`;
    return `<p class="gp-note"><b>Anthony's Typewriter Poems</b> — eight lines for whoever sits, four till nine. Poems ${s.poems}, ribbon helps ${s.helps}, evening talks ${s.talks}. ${now}</p>`;
  }

  return Object.assign(ct, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = todayKey();
      if (spentAll()) return 'Anthony — nothing left at the desk today; the keys clatter on without you';
      const left = [s.lastPoem === t || fullHeart() ? null : 'a poem of your own',
        s.lastHelp === t || helpSpent() ? null : 'help sort ribbons',
        s.lastTalk === t ? null : 'the evening talk'].filter(Boolean);
      return `Anthony at his typewriter — ${left.join(', ')} still on offer`;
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
      // At nine the case is closed; the desk and sign are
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
        // Anthony leans in over the keys; the listener holds very still.
        for (const f of figures)
          f.rotation.y = (f === figures[0] ? 0.9 : -2.2) +
            Math.sin(swayT * 0.7 + f.userData.phase) * 0.08;
      }
      if (api.panelKind === 'poet' && worldMovedOn()) {
        say('Anthony stops mid-line as you drift off. The poem waits, patient as ever.');
        cd = Math.max(cd, 6); closePanel();
      }
      if (mode !== 'play' || busy() || dialogueBusy?.() || !awake) return;
      const onFoot = !player.vehicle && !player.seat && !player.swimming && !player.flying;
      if (d <= 8 && onFoot && Math.abs(at.y - player.pos.y) < 4) seenDay = todayKey(); // already found it, same floor
      if (d < 20 && d > 8 && seenDay !== todayKey() && onFoot &&
          Math.abs(at.y - player.pos.y) < 4 && !spentAll() && greetingLane(api)) {
        seenDay = todayKey();
        say(S().lastPoem === todayKey() || fullHeart()
          ? 'Across the amber plaza, a folding desk and the clatter of keys — Anthony typing somebody\'s evening back to them, eight lines at a time, like he always does.'
          : 'Across the amber plaza, Anthony is typing poems at his folding desk — one question, eight lines, your evening handed back kinder than you said it.');
      }
    },
  });
}
