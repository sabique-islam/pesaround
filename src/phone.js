import { hint, touchMode } from './touch.js';
import { esc } from './util.js';

// The student phone (P / Tab): missions, bag, friends, cheats, help — GTA phone energy,
// Pesaround monochrome styling. Cheat codes can also be typed anywhere in play; while any
// cheat is active, mission/stunt rewards are disabled (the GTA rule), and the HUD says so.

export function createPhone(deps) {
  const { api, state, save, say, banner, openPanel, closePanel, player, sound } = deps;
  const inr = api.inr;
  let tab = 'missions';
  let tourIdx = 0, rainbowT = 0, typed = '', typedT = 0;

  const CHEATS = [
    { code: 'PESRICH', name: 'Rich student', desc: '+₹10,000', instant: () => { state.cash = Math.min(999999, state.cash + 10000); save(); api.refreshHud(true); } },
    { code: 'SUPERSPRINT', name: 'Super sprint', desc: 'Fast legs, endless stamina',
      on: () => { player.mods.speed = 1.85; player.mods.staminaInf = true; },
      off: () => { player.mods.speed = 1; player.mods.staminaInf = false; } },
    { code: 'MOONPES', name: 'Moon gravity', desc: 'Floaty jumps',
      on: () => { player.mods.gravity = 0.32; }, off: () => { player.mods.gravity = 1; } },
    { code: 'BIGHEAD', name: 'Big head mode', desc: 'Exactly what it says',
      on: () => { player.mods.bigHead = 2.3; }, off: () => { player.mods.bigHead = 1; } },
    { code: 'SLOWMO', name: 'Slow motion', desc: 'Campus in bullet time',
      on: () => deps.setTimeScale?.(0.35), off: () => deps.setTimeScale?.(1) },
    { code: 'FLYPES', name: 'Fly', desc: 'Creative flight, double-tap Space',
      on: () => deps.setFly?.(true), off: () => deps.setFly?.(false) },
    { code: 'SPAWNBIKE', name: 'Spawn bike', desc: 'A Duke appears nearby', instant: () => deps.spawnVehicle?.('duke') },
    { code: 'SPAWNCAR', name: 'Spawn car', desc: 'A hatchback appears nearby', instant: () => deps.spawnVehicle?.('hatch') },
    { code: 'SPAWNBUS', name: 'Spawn bus', desc: 'College bus, obviously', instant: () => deps.spawnVehicle?.('bus') },
    { code: 'RAINBOW', name: 'Rainbow ride', desc: 'Your vehicle cycles colours', on: () => {}, off: () => {} },
    { code: 'CALMCAMPUS', name: 'Calm campus', desc: 'Security forgets everything',
      on: () => api.social?.clearAttention(), off: () => {} },
    { code: 'TIMEWARP', name: 'Time warp', desc: 'Jump 3 hours ahead',
      instant: () => deps.setHour?.(((deps.getHour?.() ?? 9) + 3) % 24) },
    { code: 'FOGGY', name: 'Bengaluru fog', desc: 'Thick morning haze',
      on: () => deps.setFog?.(3.2), off: () => deps.setFog?.(1) },
    { code: 'FULLBELLY', name: 'Full belly', desc: 'Hunger, thirst, energy, comfort maxed',
      instant: () => { state.hunger = state.thirst = state.energy = state.comfort = 100; save(); api.refreshHud(true); } },
    { code: 'ZOMBIEPES', name: 'Zombie outbreak', desc: 'The horde shambles. Fetch antidote coffee, do not get tagged',
      on: () => api.zombie?.start(), off: () => api.zombie?.stop('The outbreak ends. Everyone is themselves again.') },
    { code: 'TOURPES', name: 'Campus tour', desc: 'Teleport to the next landmark',
      instant: () => deps.tourTeleport?.(tourIdx++) },
  ];
  player.mods = player.mods ?? { speed: 1, gravity: 1, staminaInf: false, bigHead: 1 };

  function activate(cheat, repeat = false) {
    const code = cheat.code;
    if (api.cheats.has(code) && (!cheat.instant || !repeat)) {
      api.cheats.delete(code);
      cheat.off?.();
      say(`Cheat off: ${cheat.name}`);
      sound?.blip?.('cheatOff');
    } else {
      const first = api.cheats.size === 0;
      api.cheats.add(code);
      cheat.instant?.();
      if (cheat.on?.() === false) {
        // Refused (the outbreak over a mission/innings/lunch/study/exam):
        // un-light the cheat and leave whatever panel is open alone — typed
        // activation closing panels used to turn an exam paper into a
        // walk-out even though the outbreak never started (run 37 probe).
        api.cheats.delete(code);
        sound?.blip?.('deny');
        api.refreshHud(true);
        if (api.panelKind === 'phone') open(tab);
        return false;
      }
      banner('CHEAT ACTIVATED', cheat.name, first ? 'rewards disabled while cheats are active' : cheat.desc, 2.6);
      sound?.sting?.('cheat');
    }
    api.refreshHud(true);
    // Typed activation closes whatever the code's first letter opened (P phone,
    // F shop/talk, M map); tapping in the phone tab just refreshes the tab.
    if (repeat) { if (api.panelOpen) closePanel(); deps.ui?.closeMap?.(); }
    else if (api.panelKind === 'phone') open(tab);
    return true;
  }
  function cheatByCode(raw) {
    const code = String(raw || '').toUpperCase().replace(/[^A-Z]/g, '');
    const cheat = CHEATS.find(c => c.code === code);
    return cheat ? activate(cheat) : false;
  }

  function missionsHtml() {
    const active = api.missions?.active;
    const nextId = api.missions?.nextStory?.()?.id;
    const rows = (api.missions?.all ?? []).map(m => {
      const done = state.missionsDone.includes(m.id);
      const locked = !m.repeatable && !done && m.id !== nextId;
      const isActive = active?.def.id === m.id;
      const best = state.best[m.id] ? ` · best ${state.best[m.id]}s` : '';
      return `<button data-mission="${m.id}" ${(active && !isActive) || done || locked ? 'disabled' : ''}>
        <span>${done ? '✓ ' : ''}${esc(m.title)}<br><small>${esc(m.brief)}</small></span>
        <small>${isActive ? 'ACTIVE' : done ? 'DONE' : locked ? 'LOCKED' : `${inr(m.reward)}${best}`}</small></button>`;
    }).join('');
    return `${active ? `<button data-abandon><span>Abandon “${esc(active.def.title)}”</span><small>retry later</small></button>` : ''}${rows}
      <p class="gp-note">Story missions unlock in order at their markers; side activities repeat. Cheats disable rewards.</p>`;
  }
  function bagHtml() {
    const ids = Object.keys(state.inventory).filter(id => state.inventory[id] > 0);
    if (!ids.length) return `<p class="gp-note">Bag is empty. Buy takeaway at a canteen ${hint('F', '· Interact')}, consume with ${touchMode() ? 'the Eat button' : 'I'}.</p>`;
    return ids.map(id => {
      const it = api.shops?.ITEMS?.[id];
      return `<button data-eat="${id}"><span>${esc(it?.name ?? id)} ×${state.inventory[id]}</span><small>consume</small></button>`;
    }).join('') + `<p class="gp-note">${touchMode() ? 'The Eat button consumes' : 'I consumes'} the item you need most.</p>`;
  }
  function friendsHtml() {
    const rows = Object.entries(state.friends).sort((a, b) => b[1] - a[1]).slice(0, 14);
    if (!rows.length) return `<p class="gp-note">No friends yet. ${touchMode() ? 'Tap Interact' : 'Press F'} near a student and talk.</p>`;
    return rows.map(([name, f]) => `<div class="gp-row"><span>${esc(name.replace(/\|.*$/, ''))}</span><span>${'●'.repeat(Math.max(0, Math.round(f / 20)))}${'○'.repeat(Math.max(0, 5 - Math.round(f / 20)))} ${f}</span></div>`).join('')
      + `<p class="gp-note">Friends at 12+ will hang out, follow you, and join a group lunch (talk menu, 8); at 20+ they will say yes to coffee (9) — you treat, friendship grows. Sharing food helps a lot.</p>`;
  }
  function cheatsHtml() {
    return CHEATS.map(c => `<button data-cheat="${c.code}">
      <span><b>${c.code}</b> · ${esc(c.name)}<br><small>${esc(c.desc)}</small></span>
      <small>${api.cheats.has(c.code) ? 'ON' : ''}</small></button>`).join('')
      + `<p class="gp-note">Type a code anywhere in play, or tap here. While any cheat is active, mission and stunt rewards are disabled.</p>`;
  }
  function helpHtml() {
    const row = (k, d) => `<div class="gp-row"><span><b>${k}</b></span><span>${d}</span></div>`;
    return [
      row('WASD + mouse', 'Move / look · Shift sprint · Space jump/vault'),
      row('Ctrl / X', 'Crouch / sneak'),
      row('Hold RMB / R', 'Aim shoulder camera · Z swap shoulder'),
      row('F', 'Interact: shop, student, mission, cricket at the ground, hoops at the basketball court, badminton at the theatre court, table tennis at a games-room table, carrom at a games-room board, pet/feed a campus dog or cat'),
      touchMode() ? row('Sit, then Study', 'Study a subject / sit its exam at 40% knowledge')
        : row('E then F', 'Sit, then study a subject / sit its exam at 40% knowledge'),
      row('Space', 'Swing the bat (cricket) · A/D side · W loft · S block'),
      row('F / Space', 'Hoops: press to charge the shot, press again or release to shoot'),
      row('F / Space', 'Badminton (theatre court): move to the ring, hit · A/D aim · W clear · S drop · Shift smash'),
      row('F / Space', 'Table tennis (games room): hit after the bounce · A/D aim · W drive · S chop · Shift smash'),
      row('A/D + W/S + F', 'Carrom (games room): aim, slide the striker, charge and flick · cover the queen'),
      row('F near an animal', 'Pet a campus dog or cat — carry food in your bag to feed them; bonded dogs follow you'),
      row('Phone · today', 'The campus calendar: today\'s gathering, where it forms, the weather mood — stand in the circle to join'),
      row('Muse\'s notebook', 'Muse notices what you do — feeds, wins, exams, finales — writes it in her notebook (9 in her panel) and mentions it when you talk; bond 15/35/60 she gives you a gift'),
      row('Lake life', 'The neighbourhood lakes have walkers, egrets and a birdwatcher — watch quietly from the shore to grow your life list; dawn is the chorus'),
      row('Campus buzz', 'Your deeds become rumours that spread whisper to legend — overhear your own story and earn the titles the campus knows you by'),
      row('Muse\'s grove', 'Plant named saplings at real places, water them across days, grow shade the campus adopts'),
      row('The Chalk Wall', 'By the plaza (lawn at RR): the campus diary in chalk — read it, chalk your line, heart a stranger'),
      row('The Xerox Counter', 'Anna\'s counter by the library (old block at RR), half seven till half eight: print notes for your weakest subject, spiral-bind a report, or stand in the queue and hear the campus — once each a day'),
      row('The Barber under the Tree', 'Raju\'s chair by the hostel, nine till nine: restyle your hair for real (short, long, tied), a head massage, or sit and hear the chair talk — once each a day'),
      row("Masterji's Tailoring Table", 'By the plaza, ten till eight: stitch a new shirt colour for real, alter your fit (straight, cargo, baggy), or hear the table talk — once each a day'),
      row('The Cobbler by the Gate', "Basanna's mat, eight till seven: heal your soles for real sprint, take a polish, or hear the mat talk — once each a day"),
      row('Puncture Point', "Salim's bench by the parking, seven till nine: roll a bent machine up and he heals the damage priced by the bend, air & true the pull, or hear the workshop talk"),
      row('The Night Watchman', "Ravi uncle's cabin at the gate, six till six: own up and settle security stars for honest money, flask chai, or walk a round and hear the night talk"),
      row('The Parrot Astrologer', "Velu anna's mat in the shade, nine till seven: Raja the parrot picks your fortune card, feed him groundnuts, or sit for the mat talk — once each a day"),
      row('The Flower Akka', "Selvi akka's basket by the entrance, six till noon: wear a jasmine strand, help string marigolds, or hear the basket talk — once each a day"),
      row('The Pani Puri Cart', "Bhaskar bhaiya's cart by the plaza, four till half nine: a plate of puris, help crush the puris, or hear the cart talk — once each a day"),
      row('The Morning Paper', "Devaraj anna's bundle by the entrance, five till nine: today's paper, help fold the inserts, or hear the dawn talk — once each a day"),
      row('The Chess Corner', "Murthy uncle's board by the plaza, three till seven: play today's position, kibitz and set the pieces, or hear the corner talk — once each a day"),
      row('The Tender Coconut Cart', "Kumar anna's pyramid in the midday shade, ten till six: drink a tender coconut, help split and stack the husks, or hear the cart talk — once each a day"),
      row('Pattu, the Hostel-Wall Cat', "Silk coat, low wall, four till nine: bring her a saucer of milk, trail the string, or sit on the wall with her — once each a day, if your manner is correct"),
      row('Rani and the Balloon Bunch', "Colour by the string, three till eight: buy a balloon, help tie the bunch, or hear the gate talk — once each a day, knot tied twice"),
      row('Shankar and the Pigeons', "An arc, never a pile, six till ten: scatter grain, wash and refill the water bowl, or hear the dawn talk — once each a day, Raja permitting"),
      row("Irfan's Kulfi Cart", "The bell rings at four, till ten: eat a kulfi, help churn the clay pots, or hear the evening talk — once each a day, slow as evenings should be"),
      row("Farida's Mehndi Corner", "Fest-season hands, eleven till seven: mehndi on one palm, help roll the fresh cones, or hear the fest talk — once each a day, sit still and think of something good"),
      row("Anthony's Typewriter Poems", "Eight lines for whoever sits, four till nine: a poem of your own, help sort the ribbons and paper, or hear the evening talk — once each a day, carry it folded"),
      row("Girish's Sugarcane Press", "Sweet by the glass, eight till four: a glass of cane juice, help feed the press, or hear the press talk — once each a day, sugar is a loan"),
      row("Devappa's Bhutta", "Corn over coals, four till nine: a roasted cob, help fan the coals and husk the cobs, or hear the coal talk — once each a day, the second never tastes like the first"),
      row("Yusuf's Fruit Cart", "Pyramids in the shade, nine till six: a bunch of bananas, help stack and polish the fruit, or hear the cart talk — once each a day, fruit is for sharing"),
      row("Manjula's Dosa Tawa", "The last warm thing before sleep, seven till eleven: a dosa off the tawa, help wipe the iron and stack plates, or hear the night talk — once each a night, crisp at the edges"),
      row('The 2 a.m. Maggi Point', 'Muse\'s night stall by the hostel, half nine till half two: a bowl of maggi, kadak chai, or sit with the night owls — once each a night'),
      row('The Story Hour', 'Muse\'s dusk circle by the plaza (lawn at RR): listen to tonight\'s tale, tell your own — she remembers the theme and weaves it into tomorrow — or stand the circle chai'),
      row('Mayura', 'The peacock of the theatre lawn (lawn at RR), dawn and dusk only: grain, stillness for the fan, a soft call once she knows you — charge her and she is elsewhere'),
      row('Parakeets', 'Dawn and dusk by the library roost (lawn at RR): scatter grain or watch quietly, once a day each — Mithu remembers'),
      row('Rangoli Circle', 'A new pattern drawn before dawn at the plaza threshold (lawn at RR), bright till mid-morning: help finish the outer ring, lay marigolds, or admire it — once a day each'),
      row('Fireflies', 'After dusk at the theatre stones (lawn at RR): still feet, cupped hands, a jar of five is a lantern — let them go with a wish, once a night'),
      row('Campus Radio', 'The booth by MRD: one song a day, dedicated on air to Muse, the dogs, future you, or nobody'),
      row('Campus stories', 'Cast story arcs stage at real places in the day — listen, then back one of them or say the kind true thing; the phone today tab is the diary'),
      row('Beyond the gate', 'Street life at the metro stations and the entrance: kadak chai at the stall (every tenth free for regulars), commuters at peak hour, and a cow who crosses when she crosses — traffic waits'),
      row('F near Muse', 'Muse lives here now — purple hoodie, library mornings, plaza evenings. Talk, walk together, share chai; she remembers you'),
      touchMode() ? row('Sit in the auditorium, then Seminar', 'Guest talk: tap Note when a point lands, then Q&A for knowledge + XP')
        : row('Sit in MRD Auditorium, then F', 'Guest talk: F takes notes when a point lands, then Q&A for knowledge + XP'),
      touchMode() ? row('Talk, then Ask out for coffee', 'Coffee date with a friend (20+): walk together, three conversation rounds, chemistry pays friendship')
        : row('F, then 9', 'Coffee date with a friend (20+): walk together, three conversation rounds, chemistry pays friendship'),
      touchMode() ? row('Talk, then Plan group lunch', 'Treat a friend (12+) and nearby students at the nearest food spot')
        : row('F, then 8', 'Plan group lunch: treat a friend (12+) and nearby students at the nearest food spot'),
      row('ZOMBIEPES', 'Zombie outbreak cheat: fetch antidote coffee, do not get tagged'),
      row('E', 'Ride / drive / sit / lift'),
      row('P / Tab', 'Phone · I consume from bag · M map'),
      row('Q', 'Wave · C camera view · V spectate'),
      row('H / L / N', 'Horn / headlights / radio'),
      row(', . / B', 'Indicators / hazard lights'),
      row('G', 'Creative mode · double-tap Space flies'),
      row('Esc', 'Menu'),
    ].join('') + `<p class="gp-note">Eat, drink, befriend students, run missions, do stunts. Watch hunger, thirst, energy, comfort (WC) and stamina — and security attention ★. Every corridor floor has a washroom: F inside for a short break.</p>`;
  }
  function studyHtml() {
    const A = api.academics;
    if (!A) return `<p class="gp-note">No academics here.</p>`;
    const rows = A.SUBJECTS.map(s => {
      const k = Math.round(A.know(s.id));
      return `<div class="gp-row"><span>${esc(s.name)}<br><small>${s.code}</small></span><span>${'●'.repeat(Math.round(k / 10))}${'○'.repeat(10 - Math.round(k / 10))} ${k}%${k >= A.EXAM_AT ? ' · exam-ready' : ''}</span></div>`;
    }).join('');
    return rows + `<p class="gp-note">${touchMode() ? `Sit anywhere (Sit on a bench, library table or classroom desk), then tap Study to study or sit the exam at ${A.EXAM_AT}% knowledge.` : `Sit anywhere (E on a bench, library table or classroom desk), then F to study or sit the exam at ${A.EXAM_AT}% knowledge.`} Passing pays a scholarship; the semester then moves on. Guest talks in the MRD Auditorium also feed knowledge — sit in the hall and ${touchMode() ? 'tap Seminar' : 'press F'}.</p>`;
  }
  function open(which = tab) {
    tab = which;
    const saveHtml = () => {
      const latest = api.saves?.latest();
      return `<p class="gp-note">${latest ? `Latest save: ${new Date(latest.snap.at).toLocaleString('en-IN')} (${latest.slot})` : 'No saves yet.'} Autosave runs while you play; manual slots, export and import live in the save menu.</p>
        <button data-saves><span>Open save menu</span><small>slots</small></button>`;
    };
    const body = { today: () => (api.life?.todayHtml?.() ?? '<p class="gp-note">No calendar today.</p>') + (api.story?.diaryHtml?.() ?? '') + (api.muse?.diaryHtml?.() ?? '') + (api.lake?.diaryHtml?.() ?? '') + (api.adda?.addaHtml?.() ?? '') + (api.ghost?.diaryHtml?.() ?? '') + (api.critters?.diaryHtml?.() ?? '') + (api.buzz?.diaryHtml?.() ?? '') + (api.grove?.diaryHtml?.() ?? '') + (api.wall?.diaryHtml?.() ?? '') + (api.radio?.diaryHtml?.() ?? '') + (api.post?.diaryHtml?.() ?? '') + (api.kite?.diaryHtml?.() ?? '') + (api.fireflies?.diaryHtml?.() ?? '') + (api.parakeets?.diaryHtml?.() ?? '') + (api.rangoli?.diaryHtml?.() ?? '') + (api.shelf?.diaryHtml?.() ?? '') + (api.lost?.diaryHtml?.() ?? '') + (api.garden?.diaryHtml?.() ?? '') + (api.stars?.diaryHtml?.() ?? '') + (api.shaping?.diaryHtml?.() ?? '') + (api.bench?.diaryHtml?.() ?? '') + (api.peacock?.diaryHtml?.() ?? '') + (api.tale?.diaryHtml?.() ?? '') + (api.maggi?.diaryHtml?.() ?? '') + (api.xerox?.diaryHtml?.() ?? '') + (api.barber?.diaryHtml?.() ?? '') + (api.tailor?.diaryHtml?.() ?? '') + (api.cobbler?.diaryHtml?.() ?? '') + (api.puncture?.diaryHtml?.() ?? '') + (api.watchman?.diaryHtml?.() ?? '') + (api.parrot?.diaryHtml?.() ?? '') + (api.flower?.diaryHtml?.() ?? '') + (api.puri?.diaryHtml?.() ?? '') + (api.paper?.diaryHtml?.() ?? '') + (api.chess?.diaryHtml?.() ?? '') + (api.coconut?.diaryHtml?.() ?? '') + (api.cat?.diaryHtml?.() ?? '') + (api.balloon?.diaryHtml?.() ?? '') + (api.pigeons?.diaryHtml?.() ?? '') + (api.kulfi?.diaryHtml?.() ?? '') + (api.mehndi?.diaryHtml?.() ?? '') + (api.poet?.diaryHtml?.() ?? '') + (api.dosa?.diaryHtml?.() ?? '') + (api.cane?.diaryHtml?.() ?? '') + (api.bhutta?.diaryHtml?.() ?? '') + (api.fruit?.diaryHtml?.() ?? ''), missions: missionsHtml, bag: bagHtml, friends: friendsHtml, study: studyHtml, save: saveHtml, cheats: cheatsHtml, help: helpHtml }[tab]();
    openPanel('phone', `
      <h3>Phone</h3>
      <p class="gp-sub">${inr(state.cash)} · level ${state.level} · ${state.missionsDone.length}/${api.missions?.STORY.length ?? 10} story missions</p>
      <div class="gp-tabs">${['today', 'missions', 'bag', 'friends', 'study', 'save', 'cheats', 'help'].map(t =>
        `<button data-tab="${t}" class="${t === tab ? 'on' : ''}">${t}</button>`).join('')}</div>
      ${body}
      <button data-close><span>Close</span><small>P</small></button>`, (_, d) => {
      if (d.tab) open(d.tab);
      else if (d.mission) { if (api.missions?.start(d.mission)) closePanel(); }
      else if (d.abandon != null) { api.missions?.abandon(); open('missions'); }
      else if (d.eat) {
        const id = d.eat;
        state.inventory[id]--; if (!state.inventory[id]) delete state.inventory[id];
        save(); closePanel(); api.shops?.consume(id);
      } else if (d.cheat) cheatByCode(d.cheat);
      else if (d.saves != null) api.saves?.open();
      else if (d.lifeShow != null) { if (api.life?.showMe?.()) closePanel(); }
      else if (d.storyShow != null) { if (api.story?.showMe?.()) closePanel(); }
      else if (d.addaShow != null) { if (api.adda?.showMe?.()) closePanel(); }
    });
    player.act?.('phone', 2);
  }
  function toggle() {
    if (api.panelKind === 'phone') closePanel();
    else if (!api.panelOpen) open();
  }

  // Type-anywhere cheat codes. P (phone) and I (consume) are also letters inside codes
  // (PESRICH, RAINBOW...), so a letter that continues a code prefix is cheat typing first:
  // P still opens the phone when pressed cold, but seeds the buffer, and the rest of the
  // code can be typed over the phone; activation closes it again.
  const feedCheat = key => {
    typed = (typed + key.toUpperCase()).slice(-14);
    typedT = 2.5;
    const cheat = CHEATS.find(c => typed.endsWith(c.code));
    if (cheat) { typed = ''; activate(cheat, true); return true; }
    return false;
  };
  // A letter that continues a cheat candidate must not also fire its game action:
  // BIGHEAD's G toggled creative, FLYPES/PESRICH's E mounted/dismounted, the M in
  // CALMCAMPUS/SLOWMO opened the map and the rest of the code was ignored outside
  // play, so those codes could never activate by typing. Other key handlers ask
  // cheatKey() first. It answers both before this handler feeds the letter (ui /
  // player listeners run earlier) and after (main's listeners run later): pre-feed
  // the candidate suffix plus the letter is a code prefix; post-feed a suffix of
  // length >= 2 ending in the letter is. The first letter still acts (M opens the
  // map, P the phone) -- activation closes what it opened.
  const candidate = () => {
    if (!typed || typedT <= 0) return '';
    for (let n = Math.min(typed.length, 13); n >= 1; n--) {
      const s = typed.slice(-n);
      if (CHEATS.some(c => c.code.length > n && c.code.startsWith(s))) return s;
    }
    return '';
  };
  const cheatKey = letter => {
    if (!typed || typedT <= 0) return false;
    const s = candidate();
    if (s && CHEATS.some(c => c.code.startsWith(s + letter))) return true;
    for (let n = Math.min(typed.length, 14); n >= 2; n--) {
      const t = typed.slice(-n);
      if (t.endsWith(letter) && CHEATS.some(c => c.code.startsWith(t))) return true;
    }
    return false;
  };

  addEventListener('keydown', e => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (e.code === 'Escape' && api.panelOpen) { closePanel(); return; } // any mode: never trap a panel
    if (deps.getMode?.() !== 'play') {
      // MOONPES opens the map with its first M (mode paused); keep feeding the
      // code while the map is up or a candidate is alive, activation closes it.
      if (deps.getMode?.() === 'paused' && /^[a-zA-Z]$/.test(e.key)) {
        const L = e.key.toUpperCase();
        if (cheatKey(L) || (deps.ui?.mapOpen?.() && CHEATS.some(c => c.code.startsWith(L)))) feedCheat(e.key);
      }
      return;
    }
    if (e.code === 'Tab') { e.preventDefault(); toggle(); return; }
    if (e.code === 'KeyP') {
      e.preventDefault();
      const continuing = cheatKey('P');
      feedCheat('P');
      if (!continuing) toggle();
      return;
    }
    if (api.panelOpen) {
      // Number keys drive the talk menu; letters keep feeding cheat codes over panels.
      const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9'].indexOf(e.code);
      if (n >= 0 && api.panelKind === 'talk' && api._talkTarget) {
        api.social?.actOn(api._talkTarget, ['talk', 'notes', 'directions', 'compliment', 'give', 'invite', 'selfie', 'lunch', 'date'][n]);
      } else if (n >= 0 && n < 3 && api.panelKind === 'story') {
        api.story?.choose(n);
      } else if (n >= 0 && api.panelKind?.startsWith('muse')) {
        api.muse?.digit?.(api.panelKind, n);
      } else if (/^[a-zA-Z]$/.test(e.key)) feedCheat(e.key);
      return;
    }
    if (e.code === 'KeyI' && !cheatKey('I')) { api.shops?.quickConsume(); typed = 'I'; typedT = 2.5; return; }
    if (/^[a-zA-Z]$/.test(e.key)) feedCheat(e.key);
  });

  return {
    CHEATS, open, toggle, cheatByCode, cheatKey,
    update(dt, mode) {
      typedT = Math.max(0, typedT - dt);
      if (!typedT) typed = '';
      if (api.cheats.has('CALMCAMPUS') && state.attention) api.social?.clearAttention();
      if (api.cheats.has('RAINBOW') && player.vehicle) {
        rainbowT += dt;
        const hue = (rainbowT * 0.25) % 1;
        const c = `hsl(${Math.round(hue * 360)}, 85%, 55%)`;
        deps.garage?.setColor?.(player.vehicle, c);
      }
    },
  };
}
