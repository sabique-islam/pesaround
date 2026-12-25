import * as THREE from 'three';
import { roadClearance } from './world/placement.js';

// The living world (run 61, god mandate): a campus calendar, gatherings and
// weather with moods. Ivy: "author life as Muse wishes it seen — student
// story arcs, a campus calendar (fests, holidays, birthdays, matches),
// weather/seasons/moods of place, small kindnesses and ambient vignettes,
// traditions Muse invents for this world."
//
// Every real day the campus is having a particular day, deterministically:
// fest prep on a Friday, placements joy on a Tuesday, exam dread before
// internals, a birthday in the food-court crowd, First-Bun Friday (Muse's
// own invented tradition), Biscuit's court at Pixel Park. In its window a
// circle of the recurring cast actually gathers at a real place and talks
// about it; stand in the circle and you are part of it — once a day, XP and
// friendship, rewards-gated like everything else. Between gatherings, small
// kindnesses surface near you. The weather has a mood too: monsoon drizzle
// in season, golden evenings, overcast exam-week grey.
//
// Nobody is stolen: a cast member who is engaged, following you, queued,
// seated, mid-lunch/date/sport or turned is never recruited, and anyone who
// becomes busy mid-gathering is handed straight back to their routine.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0); };
export const dayKeyOf = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// place: [EC name, RR name] — real places only, outdoor so a circle can stand.
export const EVENTS = [
  { id: 'fest', name: 'Fest prep', days: [4, 5], from: 15.5, to: 19.5, place: ['Plaza', 'PES Lawn'],
    blurb: 'Banners half-painted, a speaker being argued with, somebody\'s playlist on trial. The fest is not here yet and already owns the week.',
    lines: ['If the main stage faces that way, the whole plaza becomes a pit. Trust.', 'I have seen the sponsor list. We are eating well this fest.', 'Practice at six, banners at seven, panic at eight. Schedule is schedule.', 'Whoever books the food stalls this year gets a statue. Small one.'],
    join: 'You get handed a brush and strong opinions about lettering. By the time the banner dries you are, officially, fest crew.' },
  { id: 'club', name: 'Club day', days: [1, 3], from: 15, to: 18, place: ['Plaza', 'PES Lawn'],
    blurb: 'Every club on campus is recruiting at once, which means free stickers and three new group chats you will mute by Friday.',
    lines: ['Robotics said "no experience needed" and then showed me a drone.', 'I joined the photography club for the walks. The walks are real.', 'Dance crew auditions are just confidence with music.', 'Sign up for one club, get adopted by four. Campus maths.'],
    join: 'Three clubs pitch you, one adopts you. You leave with a sticker, a meeting time, and people who now wave at you.' },
  { id: 'match', name: 'Match day', days: [0, 6], from: 15.5, to: 18.5, place: ['PES Cricket Ground', 'PES University Cricket Ground'],
    blurb: 'Department versus department, honour at stake, one umpire with absolute power and a borrowed cap.',
    lines: ['That was not out. I will die on this outfield.', 'Our opener only hits in the V. The V is enormous today.', 'Sheru has seen every match this season. He is the real selector.', 'Tea break strategy: whoever brings the buns wins the toss of hearts.'],
    join: 'You field at deep square for an over, stop one with your shin, and are applauded like a signing.' },
  { id: 'birthday', name: 'A birthday', days: [0, 1, 2, 3, 4, 5, 6], from: 12, to: 15, place: ['Plaza', 'PES Lawn'],
    blurb: 'Somebody\'s birthday, which on this campus means a cake from the food court, a circle, and singing at a volume the library can feel.',
    lines: ['Make a wish. No, not attendance. A real one.', 'The cake survived the walk here. That is the actual miracle.', 'One more year of you. Campus is better for it, genuinely.', 'Whoever cuts, the first piece goes to the dogs. Tradition.'],
    join: 'You sing, you clap off-beat with everyone else, and a slice of cake finds you the way good things do here — by being passed hand to hand.' },
  { id: 'placements', name: 'Placements joy', days: [2, 4], from: 11, to: 14, place: ['Plaza', 'PES Lawn'],
    blurb: 'Offers are landing. Somebody just got the call, and the plaza is doing that thing where joy is contagious and nobody minds.',
    lines: ['SHE GOT IT. The big one. I am not crying, the sun is.', 'Four rounds. Four. And she walked out smiling.', 'Treat is on her. That is the law. I did not make it, I enforce it.', 'Your turn next. I can feel it. Prepare your treat budget.'],
    join: 'You are pulled into the hug radius. Somebody\'s whole four years just paid off, and for a minute the future looks friendly.' },
  { id: 'exam', name: 'Exam dread', days: [1, 2, 3, 4], from: 9, to: 12, place: ['Plaza', 'PES Lawn'],
    blurb: 'Internals week. The campus goes quiet in a specific way — notes out, chai up, everyone teaching everyone else unit three.',
    lines: ['Unit three is just unit two wearing a fake moustache.', 'I will trade my DBMS notes for your OS notes and a bun.', 'Sleep is a rumour until Thursday.', 'Teach me that proof once more. Slowly. Like I am a golden retriever.'],
    join: 'You sit in the notes circle and teach the one topic you actually know. Teaching it, it finally becomes yours too.' },
  { id: 'notes', name: 'Notes-sharing hour', days: [0, 1, 2, 3, 4, 5, 6], from: 10, to: 13, place: ['Plaza', 'PES Lawn'],
    blurb: 'The topper\'s notes are doing the rounds again — photographed, forwarded, and annotated by six different hands.',
    lines: ['Page four saved my semester. Page four is a legend.', 'Whoever highlighted this understood the assignment and the subject.', 'Send the PDF. No, the good PDF. You know the one.', 'These notes have lore now. Three batches deep.'],
    join: 'A phone is passed to you with the good PDF open. You forward it to two people who needed it. The chain holds because of you today.' },
  { id: 'golden', name: 'Golden-evening adda', days: [0, 1, 2, 3, 4, 5, 6], from: 16.8, to: 18.8, place: ['Plaza', 'PES Lawn'],
    blurb: 'The light does its evening trick and nobody wants to be indoors for it. Adda forms wherever the sun lands.',
    lines: ['This light. Every day it does this and every day we act surprised.', 'Hostel can wait. The sky is doing a thing.', 'Golden hour is the campus showing off. Let it.', 'Stay till the lamps come on. That is the whole plan.'],
    join: 'You stay for the whole slow change of light, talking about nothing that needs solving. It is the best hour of the day and everyone here knows it.' },
  { id: 'quiet', name: 'Quiet Sunday', days: [0], from: 8, to: 11, place: ['Plaza', 'PES Lawn'],
    blurb: 'Sunday campus: half the world asleep, the other half in slippers, chai moving at exactly the right speed.',
    lines: ['Sunday rules: no alarms were harmed this morning.', 'The mess queue is short and the dosa is hot. Peak living.', 'Laundry, a long call home, then absolutely nothing. Perfect.', 'Campus on Sunday belongs to the dogs and the early risers.'],
    join: 'Slipper pace, slow chai, no agenda. You remember the campus is also a home, not just a timetable.' },
  { id: 'firstbun', name: 'First-Bun Friday', days: [5], from: 11, to: 13.5, place: ['Plaza', 'PES Lawn'],
    blurb: 'Muse\'s invented tradition, now load-bearing: on Fridays the first bun of the weekend is shared, never eaten alone. Nobody remembers starting it. It started anyway.',
    lines: ['First bun is shared. That is the rule. Muse made it up and now it is law.', 'Half for you, half for whoever looks hungriest. Friday maths.', 'Bunty knows what day it is. Look at him. He has a calendar.', 'A tradition is just a kindness that kept happening.'],
    join: 'You split your bun the way the circle splits theirs — half kept, half given. A small invented ritual, and it works on you immediately.' },
  { id: 'dogcourt', name: 'The dogs\' court', days: [0, 1, 2, 3, 4, 5, 6], from: 16, to: 19, place: ['Plaza', 'PES Lawn'],
    blurb: 'Evening court of the campus dogs: territories reviewed, ear scratches collected, students in attendance as staff.',
    lines: ['Rani has reviewed the plaza and found it acceptable.', 'He followed me from the gate. I am staff now. I accept.', 'Every dog here has a name and a fan club. As it should be.', 'Court is in session. Bring biscuits or bring apologies.'],
    join: 'You take your place in the court, distribute ear scratches fairly, and are judged — kindly — by the residents who were here first.' },
];

/** The campus's day, deterministically: same date, same day, every save. */
export function calendarFor(date = new Date()) {
  const key = dayKeyOf(date), seed = hash(key), dow = date.getDay();
  const pool = EVENTS.filter(e => e.days.includes(dow));
  const event = pool[seed % pool.length];
  // Weather mood: Bengaluru seasons — monsoon months drizzle often, winter
  // mornings go grey, the rest leans golden/clear.
  const m = date.getMonth(), r = (seed >> 8) % 100;
  const weather = (m >= 5 && m <= 8) ? (r < 45 ? 'drizzle' : r < 70 ? 'overcast' : 'golden')
    : (m === 11 || m === 0) ? (r < 30 ? 'overcast' : r < 65 ? 'golden' : 'clear')
    : (r < 15 ? 'overcast' : r < 55 ? 'golden' : 'clear');
  return { key, dow, event, weather };
}

const KINDNESS = [
  'Someone just shared their notes with a stranger. Campus working as designed.',
  'A senior is teaching a junior to ride the hostel lane. Slowly. Kindly.',
  'Two students, one umbrella, zero complaints. Monsoon diplomacy.',
  'Somebody left a sticky note on the library desk: "you have got this."',
  'A cycle chain got fixed by three people who all claimed they knew how.',
  'The canteen uncle remembered someone\'s order before they spoke. Love language.',
  'A lost ID card is being walked to the office by its finder, like a small parade.',
  'Someone is feeding the gate dog from their own lunch. Half, without being asked.',
];

export function createLife(deps) {
  const { scene, world, spatial, player, crowd, api, state, save, say, dialogue, banner, place, sound, getHour } = deps;
  const esc = api.esc;
  const L = () => (state.life ??= { joins: 0, joined: {}, lastDay: '' });
  let override = null; // probe staging: force today's event
  const today = () => override ?? calendarFor();
  const hour = () => getHour?.() ?? 10;
  const inWindow = () => { const e = today().event, h = hour(); return h >= e.from && h < e.to; };
  const at = () => { const e = today().event; return place(e.place[0]) ?? place(e.place[1]); };
  const joinedToday = () => L().joined[today().key] === today().event.id;

  const playerBusy = () => api.panelOpen || player.vehicle || player.flying || player.seat ||
    api.missions?.active || api.zombie?.active || api.cricket?.active || api.hoops?.active ||
    api.badminton?.active || api.tabletennis?.active || api.carrom?.active || api.kite?.active ||
    api.seminar?.active || api.washroom?.active || api.lunch?.active || api.dating?.active ||
    api.academics?.studying || api.academics?.exam;
  const personBusy = p => !p || p.down || p.zombie || p.engaged || p.queue || p.poseKind ||
    p.mode === 'sit' || p.lunch || p.date || p.life || p.story || p.adda || p.badminton || p.tt || p.carrom ||
    p.vendor || api.social?.follower === p;

  // --- the gathering -------------------------------------------------------
  let circle = null; // {x,z, members:[{p,slotX,slotZ,arrived}], formed}
  let announced = '', joinT = 0, joinSaid = false, vignetteT = 140, lineT = 0, lineIdx = 0, joinMomentSaid = '';

  function releaseAll(why) {
    if (!circle) return;
    for (const m of circle.members) {
      m.p.life = false; m.p.sendGoal = null; m.p.wait = Math.min(m.p.wait ?? 0, 0.5);
      if (!personBusy(m.p)) { crowd?.release?.(m.p); m.p.castBlock = -1; }
      else if (m.p.goto?.life) m.p.goto = null;
    }
    circle = null; joinT = 0; joinSaid = false;
    if (why) say(why);
  }
  // A place centroid can be a fountain, planter or pitch centre: find the
  // nearest centre whose whole ring stands clear of solids and carriageways.
  function clearCentre(spot) {
    const clear = (x, z) => {
      const y = spatial?.groundAt ? spatial.groundAt(x, z) : 0;
      return (!spatial?.solidAt || spatial.solidAt(x, z, y + 0.6) < 0) &&
        (!world || roadClearance(world, x, z).clearance > 0.4);
    };
    for (let r = 0; r <= 9; r += 1.5) for (let i = 0; i < (r ? 8 : 1); i++) {
      const cx = spot.x + Math.sin(i / 8 * Math.PI * 2) * r, cz = spot.z + Math.cos(i / 8 * Math.PI * 2) * r;
      let okRing = clear(cx, cz);
      for (let k = 0; k < 4 && okRing; k++) {
        const a = k / 4 * Math.PI * 2;
        okRing = clear(cx + Math.sin(a) * 2.4, cz + Math.cos(a) * 2.4);
      }
      if (okRing) return { x: cx, z: cz };
    }
    return { x: spot.x, z: spot.z };
  }
  function formCircle() {
    const raw = at(); if (!raw || !crowd?.cast) return;
    const spot = { ...raw, ...clearCentre(raw) };
    const seed = hash(today().key + today().event.id);
    const eligible = crowd.cast
      .filter(p => !personBusy(p) && !p.life)
      .map(p => ({ p, d: Math.hypot(p.x - spot.x, p.z - spot.z), r: hash(p.name + seed) % 1000 }))
      .filter(c => c.d < 38) // only recruit who can actually get here while it matters
      .sort((a, b) => (a.d + a.r * 0.02) - (b.d + b.r * 0.02))
      .slice(0, 4);
    if (eligible.length < 2) return;
    circle = { x: spot.x, z: spot.z, members: [] };
    eligible.forEach((c, i) => {
      const a = (i / eligible.length) * Math.PI * 2 + (seed % 10) / 10;
      const slotX = spot.x + Math.sin(a) * 2.4, slotZ = spot.z + Math.cos(a) * 2.4;
      c.p.life = true; c.p.path = null; c.p.goto = null; c.p.wait = 0; // stale routine goto outranks sendGoal in npc (run 99)
      const facing = Math.atan2(spot.x - slotX, spot.z - slotZ);
      if (crowd.route) c.p.sendGoal = { x: slotX, z: slotZ, facing };
      else c.p.goto = { x: slotX, z: slotZ, facing, speed: 1.9, hold: 30, life: true };
      circle.members.push({ p: c.p, slotX, slotZ, arrived: false });
    });
  }
  function join() {
    const e = today().event;
    // Under cheats/creative the moment still happens but pays nothing and
    // is not marked joined — say it once a day, not every 6 s you stand
    // in the circle (run 62). Turning cheats off still lets you join.
    if (api.rewardsOff?.() && joinMomentSaid === today().key + e.id) return;
    joinMomentSaid = today().key + e.id;
    dialogue(e.name, e.join, 7);
    sound?.blip?.('cash');
    if (api.rewardsOff?.()) { say('Creative/cheats — the moment is yours, the rewards pause'); return; }
    L().joined[today().key] = e.id; L().joins++; L().lastDay = today().key;
    // Keep the record bounded: only the last fortnight matters.
    for (const k of Object.keys(L().joined)) if (k < dayKeyOf(new Date(Date.now() - 14 * 86400000))) delete L().joined[k];
    state.energy = clamp(state.energy + 8, 0, 100);
    for (const m of circle?.members ?? []) api.social?.befriend?.(m.p, 2, e.name);
    api.gainXp(12, e.name);
    save();
    say(`${e.name} · joined today (${L().joins} campus days lived)`);
  }

  // --- weather mood: drizzle ----------------------------------------------
  let rain = null, rainPos = null, rainSaid = false;
  if (scene?.add) {
    const N = 450;
    rainPos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { rainPos[i * 3] = (Math.random() - 0.5) * 40; rainPos[i * 3 + 1] = Math.random() * 18; rainPos[i * 3 + 2] = (Math.random() - 0.5) * 40; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    rain = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xcfd8e6, size: 0.14, transparent: true, opacity: 0.55, depthWrite: false }));
    rain.frustumCulled = false; rain.visible = false; rain.name = 'life-drizzle';
    scene.add(rain);
  }
  function updateRain(dt) {
    if (!rain) return;
    // No rain indoors (or under a canopy): a ceiling within ~7 m overhead
    // means the drizzle stays outside where it belongs (run 62).
    const roofed = spatial?.ceilingAt && spatial.ceilingAt(player.pos.x, player.pos.z, player.pos.y + 0.3) < player.pos.y + 7;
    const on = today().weather === 'drizzle' && !player.vehicle?.fly && !roofed;
    rain.visible = !!on;
    if (!on) return;
    if (!rainSaid) { rainSaid = true; say('Monsoon drizzle — Bengaluru showing its soft side'); }
    const px = player.pos.x, py = player.pos.y, pz = player.pos.z;
    for (let i = 0; i < rainPos.length; i += 3) {
      rainPos[i + 1] -= dt * 9; rainPos[i] += dt * 1.2; // slight slant
      if (rainPos[i + 1] < 0) { rainPos[i + 1] = 16 + Math.random() * 3; rainPos[i] = (Math.random() - 0.5) * 40; rainPos[i + 2] = (Math.random() - 0.5) * 40; }
    }
    rain.position.set(px, py, pz);
    rain.geometry.attributes.position.needsUpdate = true;
  }

  function todayHtml() {
    const t = today(), e = t.event, spot = at();
    const h = hour(), when = h < e.from ? `gathers ${Math.floor(e.from)}:${String(Math.round((e.from % 1) * 60)).padStart(2, '0')}`
      : h < e.to ? 'gathering now' : 'done for today';
    const wx = { drizzle: 'monsoon drizzle', overcast: 'soft grey', golden: 'golden light', clear: 'clear Bengaluru blue' }[t.weather];
    return `<div class="gp-row"><span><b>${esc(e.name)}</b><br><small>${esc(e.blurb)}</small></span><span>${when}</span></div>
      <div class="gp-row"><span>Where</span><span>${esc(spot?.name ?? e.place[0])}</span></div>
      <div class="gp-row"><span>Weather mood</span><span>${wx}</span></div>
      <div class="gp-row"><span>Campus days lived</span><span>${L().joins}${joinedToday() ? ' · joined today ✓' : ''}</span></div>
      ${spot && h < e.to ? `<button data-life-show><span>Show me where</span><small>marker</small></button>` : ''}
      <p class="gp-note">Every day the campus is having a particular day. In its window, students gather there for real — stand in the circle a few seconds to be part of it. Once a day; friendship and XP, paused under cheats/creative like everything else.</p>`;
  }

  return {
    today, calendarFor, joinedToday, todayHtml,
    get gathering() { return circle ? { x: circle.x, z: circle.z, members: circle.members.map(m => m.p.name), arrived: circle.members.filter(m => m.arrived).length } : null; },
    get joinProgress() { return joinT; },
    museLine() {
      const e = today().event;
      return `Today is ${e.name.toLowerCase()} day, by the way. I authored the calendar and it still surprises me. ${inWindow() ? 'It is gathering now — go stand in the circle.' : 'Check the phone, today tab. I keep the campus diary there.'}`;
    },
    showMe() { const spot = at(); if (spot) { api.setMarker(spot.x, spot.z, spot.name); api._markerHoldUntil = performance.now() / 1000 + 60; } return !!spot; },
    debugForce(id, weather) { const e = EVENTS.find(v => v.id === id); if (e) { override = { ...calendarFor(), event: e, ...(weather ? { weather } : {}) }; releaseAll(); announced = ''; } return !!e; },
    update(dt, mode) {
      if (mode !== 'play') { if (rain) rain.visible = false; return; }
      updateRain(dt);
      const t = today(), e = t.event, spot = at();
      // Announce the day once per session, in or near its window.
      if (announced !== t.key + e.id && hour() >= e.from - 1 && hour() < e.to) {
        announced = t.key + e.id;
        banner('CAMPUS TODAY', e.name, `${spot?.name ?? e.place[0]} · ${inWindow() ? 'gathering now' : 'gathering soon'} — phone, today tab`, 4.2);
      }
      const nearSpot = spot && Math.hypot(player.pos.x - spot.x, player.pos.z - spot.z) < 95;
      // Match day gathers at the cricket ground — but not on the pitch
      // during an innings: the circle dissolves for the match and can
      // reform after it (run 62).
      const pitchBusy = e.id === 'match' && api.cricket?.active;
      // Reciprocal of story's guard (run 66): a gathering never forms on
      // top of a story scene already playing at the same place.
      const sc = api.story?.scene;
      const storyNear = !!(sc && spot && Math.hypot(sc.x - spot.x, sc.z - spot.z) < 14);
      const ac = api.adda?.circle; // reciprocal of adda's guard (run 77)
      const addaNear = !!(ac && spot && Math.hypot(ac.x - spot.x, ac.z - spot.z) < 14);
      if (inWindow() && nearSpot && !api.zombie?.active && !pitchBusy) {
        if (!circle && !storyNear && !addaNear) formCircle();
      } else if (circle) releaseAll();
      if (circle) {
        // Anyone who becomes busy is handed back at once; the circle keeps
        // the rest. If it thins below two, it dissolves honestly.
        for (const m of [...circle.members]) {
          if (personBusy(m.p) && !m.p.life) { /* unreachable guard */ }
          if ((m.p.engaged || m.p.lunch || m.p.date || m.p.poseKind || m.p.mode === 'sit' || m.p.queue ||
               m.p.badminton || m.p.tt || m.p.carrom || m.p.zombie || m.p.down || api.social?.follower === m.p)) {
            m.p.life = false; m.p.sendGoal = null; m.p.wait = Math.min(m.p.wait ?? 0, 0.5);
            if (m.p.goto?.life) m.p.goto = null;
            circle.members = circle.members.filter(q => q !== m);
          }
        }
        if (circle.members.length < 2) releaseAll();
        else {
          for (const m of circle.members) {
            const d = Math.hypot(m.p.x - m.slotX, m.p.z - m.slotZ);
            // Separation between members (and the player in the middle)
            // keeps bodies ~0.7 m off their exact slot; a member standing
            // in the ring is arrived, not orbiting for the perfect spot.
            m.arrived = d < 1.9;
            // Hold the ring (run 78, same seam as adda): wait is the
            // walker's real hold; holdT alone lets routine reclaim them.
            if (m.arrived && m.p.sendGoal) m.p.sendGoal = null;
            if (m.arrived && m.p.goto &&
                (Math.hypot(m.p.goto.x - m.slotX, m.p.goto.z - m.slotZ) > 1.9 ||
                 (m.p.goto.life && d > 0.5))) { m.p.goto = null; m.p.speed = 0; }
            if (m.arrived && !m.p.goto) { // hold the circle, face the middle, live a little
              m.p.facing = Math.atan2(circle.x - m.p.x, circle.z - m.p.z);
              m.p.wait = Math.max(m.p.wait ?? 0, 2);
              m.p.holdT = Math.max(m.p.holdT ?? 0, 20);
              if (Math.random() < dt * 0.05) crowd?.react?.(m.p, Math.random() < 0.5 ? 'laugh' : 'wave');
            } else if (!m.p.goto && !m.p.sendGoal && d >= 1.9) {
              const facing = Math.atan2(circle.x - m.slotX, circle.z - m.slotZ);
              if (crowd.route) m.p.sendGoal = { x: m.slotX, z: m.slotZ, facing };
              else m.p.goto = { x: m.slotX, z: m.slotZ, facing, speed: 1.7, hold: 30, life: true };
            }
          }
          // The circle talks about its day when you are close enough to hear.
          lineT -= dt;
          const pd = Math.hypot(player.pos.x - circle.x, player.pos.z - circle.z);
          if (lineT <= 0 && pd < 14 && !playerBusy()) {
            lineT = 16 + Math.random() * 10;
            const arrived = circle.members.filter(m => m.arrived);
            if (arrived.length) {
              const m = arrived[lineIdx % arrived.length];
              dialogue(m.p.name, e.lines[lineIdx % e.lines.length], 5);
              lineIdx++;
            }
          }
          // Joining: stand in the circle, on foot, a few seconds.
          if (!joinedToday() && pd < 3.4 && Math.abs(player.pos.y - (circle.members[0]?.p.y ?? player.pos.y)) < 2.5 && !playerBusy()) {
            if (!joinSaid) { joinSaid = true; say(`${e.name} — stay in the circle a moment…`); }
            joinT += dt;
            if (joinT >= 6) { joinT = 0; join(); }
          } else { joinT = Math.max(0, joinT - dt * 2); if (pd > 6) joinSaid = false; }
        }
      }
      // Small kindnesses, witnessed: ambient vignettes near the player,
      // never over a system that owns the moment.
      vignetteT -= dt;
      if (vignetteT <= 0) {
        vignetteT = 170 + Math.random() * 120;
        if (!playerBusy() && crowd?.cast) {
          const near = crowd.cast.filter(p => !personBusy(p) && Math.hypot(p.x - player.pos.x, p.z - player.pos.z) < 16);
          if (near.length) {
            const p = near[hash(today().key + vignetteT) % near.length];
            dialogue(p.name, KINDNESS[hash(today().key + p.name) % KINDNESS.length], 5.5);
            crowd?.react?.(p, 'wave');
          }
        }
      }
    },
  };
}
