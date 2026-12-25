import { hint, touchMode } from './touch.js';

// Mission framework + story chain. Markers in the world and on the minimap, objective HUD,
// timers, pass/fail/retry, rewards, persisted progress, repeatable side activities with
// best times. Missions use real campus geography (named places from the baked world);
// on a campus where a named place does not exist the objective falls back to a landmark
// that does, so the chain is playable on both EC and Ring Road.

const STORY = [
  { id: 'late-class', title: 'Late for Class', giver: 'Plaza', reward: 120, xp: 30,
    brief: 'First period started four minutes ago. Sprint to the Main Block.',
    objectives: [{ type: 'goto', place: 'PES Main Block', r: 16, label: 'Reach the Main Block', timer: 100 }] },
  { id: 'notes-run', title: 'Notes Run', giver: 'PES Main Block', reward: 150, xp: 35,
    brief: 'Borrow notes from a student, then get them to the library desk.',
    objectives: [
      { type: 'talk', label: 'Talk to any student {F}' },
      { type: 'goto', place: 'PESU Library', r: 14, label: 'Deliver the notes to PESU Library', timer: 150 },
    ] },
  { id: 'canteen-rush', title: 'Canteen Rush', giver: 'Pixel Park', reward: 180, xp: 40,
    brief: 'A senior wants a masala dosa and filter coffee at the Main Lobby. Hot, ideally.',
    objectives: [
      { type: 'buy', item: 'dosa', label: 'Buy a masala dosa (any canteen)' },
      { type: 'buy', item: 'coffee', label: 'Buy a filter coffee' },
      { type: 'goto', place: 'Main Lobby', r: 13, label: 'Deliver to the Main Lobby', timer: 170 },
    ] },
  { id: 'lost-id', title: 'Lost ID Card', giver: 'Security', reward: 200, xp: 45,
    brief: 'Someone dropped their ID card between the plaza and Pixel Park. Search the spots.',
    objectives: [{ type: 'collect', place: 'Plaza', n: 4, spread: 55, label: 'Search for the lost ID card' },
                 { type: 'goto', place: 'Security', r: 12, label: 'Hand the ID card to Security' }] },
  { id: 'cricket-ring', title: 'Cricket Ring GP', giver: 'PES Cricket Ground', reward: 350, xp: 70,
    brief: 'One lap of the cricket ground ring road. Bike, car or legs — your call.',
    objectives: [{ type: 'race', place: 'PES Cricket Ground', gates: 8, radius: 58, label: 'Hit every gate around the ground', timer: 150 }] },
  { id: 'bus-pickup', title: 'Bus Bay Pickup', giver: 'Parking Lot', reward: 220, xp: 50,
    brief: 'Your friend just got off at the parking lot and needs the hostel. Escort run.',
    objectives: [
      { type: 'goto', place: 'Parking Lot', r: 16, label: 'Meet your friend at the Parking Lot' },
      { type: 'talk', label: 'Talk to a student there {F} — invite them along' },
      { type: 'goto', place: 'Boys Hostel', r: 18, label: 'Get them to the Boys Hostel', timer: 240 },
    ] },
  { id: 'photo-tour', title: 'Golden Hour Tour', giver: 'Plaza', reward: 260, xp: 60,
    brief: 'Four campus postcards for the fest page. Stand in the marker, take the shot.',
    objectives: [
      { type: 'photo', place: 'Open-Air Theatre', label: 'Photo: Open-Air Theatre' },
      { type: 'photo', place: 'Pixel Park', label: 'Photo: Pixel Park' },
      { type: 'photo', place: 'PES Cricket Ground', label: 'Photo: Cricket Ground' },
      { type: 'photo', place: 'Beratena Agrahara Lake', label: 'Photo: the Lake' },
    ] },
  { id: 'fest-banners', title: 'Fest Banner Crew', giver: 'Pixel Park', reward: 300, xp: 65,
    brief: 'Hang the fest banners from the plaza to MRD before the crowd arrives.',
    objectives: [{ type: 'collect', place: 'Pixel Park', n: 5, spread: 85, label: 'Hang banners at the marked poles' },
                 { type: 'goto', place: 'MRD Student Center', r: 18, label: 'Report to the MRD Student Center', timer: 200 }] },
  { id: 'library-return', title: 'Overdue', giver: 'Mini Canteen', reward: 240, xp: 55,
    brief: 'The book is three days overdue and the library is about to close. Run.',
    objectives: [
      { type: 'goto', place: 'Mini Canteen', r: 13, label: 'Pick up the book at Mini Canteen' },
      { type: 'goto', place: 'PESU Library', r: 14, label: 'Return it to PESU Library', timer: 130 },
    ] },
  { id: 'lake-cleanup', title: 'Lake Cleanup', giver: 'PES FOOD POINT', reward: 400, xp: 90,
    brief: 'NSS drive: clear the litter around Beratena Agrahara Lake, then report back.',
    objectives: [{ type: 'collect', place: 'Beratena Agrahara Lake', n: 6, spread: 70, label: 'Collect litter around the lake' },
                 { type: 'goto', place: 'PES FOOD POINT', r: 11, label: 'Report back to PES FOOD POINT' }] },
];

const SIDE = [
  { id: 'side-delivery', title: 'Canteen Delivery', repeatable: true, reward: 140, xp: 25,
    brief: 'Grab a coffee and deliver it across campus.',
    objectives: [{ type: 'buy', item: 'coffee', label: 'Buy a filter coffee' },
                 { type: 'goto', place: 'MRD Student Center', r: 18, label: 'Deliver it to MRD', timer: 180 }] },
  { id: 'side-race', title: 'Ring Road Sprint', repeatable: true, reward: 250, xp: 45,
    brief: 'Beat your best lap around the cricket ground.',
    objectives: [{ type: 'race', place: 'PES Cricket Ground', gates: 8, radius: 58, label: 'Hit every gate', timer: 150 }] },
  { id: 'side-photo', title: 'Photo Challenge', repeatable: true, reward: 160, xp: 30,
    brief: 'Three postcards, any order of light.',
    objectives: [{ type: 'photo', place: 'PES Main Block', label: 'Photo: Main Block' },
                 { type: 'photo', place: 'Pixel Park', label: 'Photo: Pixel Park' },
                 { type: 'photo', place: 'Beratena Agrahara Lake', label: 'Photo: the Lake' }] },
];

export function createMissions(deps) {
  const { api, state, save, say, dialogue, banner, player, sound, place, world } = deps;
  const esc = api.esc, inr = api.inr;
  const all = [...STORY, ...SIDE];
  let active = null; // { def, oi, timer, elapsed, points, pi, talks0 }
  let giverCd = 0;

  const fallbackPoint = () => {
    const places = (world.places ?? []).filter(p => p.rank <= 2);
    const p = places[0];
    return p ? place(p.name) : { x: world.spawn.x, z: world.spawn.z, name: 'Campus' };
  };
  const pointFor = name => place(name) ?? fallbackPoint();
  const nextStory = () => STORY.find(m => !state.missionsDone.includes(m.id)) ?? null;

  function objectivePoint(obj) {
    if (!obj) return null;
    if (obj.type === 'collect' || obj.type === 'race') return active.points[active.pi] ?? null;
    if (obj.place) return pointFor(obj.place);
    return null;
  }
  // A marker inside a building footprint (or the lake) is not a search spot:
  // Lost ID seeded 2 of 4 points inside PES Main Block, and on Ring Road the
  // fallback-centred race put a gate inside MRD Block. Collision solids stream
  // in late, so test the baked footprints directly.
  const inPoly = (x, z, pts) => {
    let c = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, zi] = pts[i], [xj, zj] = pts[j];
      if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
    }
    return c;
  };
  const blocked = (x, z) =>
    (world.buildings ?? []).some(b => b.pts?.length > 2 && inPoly(x, z, b.pts)) ||
    (world.areas ?? []).some(a => (a.kind === 'water' || a.kind === 'pool') && a.pts?.length > 2 && inPoly(x, z, a.pts));
  function makePoints(obj) {
    const c = pointFor(obj.place);
    const pts = [];
    if (obj.type === 'race') {
      for (let i = 0; i < obj.gates; i++) {
        const a = (i / obj.gates) * Math.PI * 2;
        // Pull a gate that lands in a building back toward the centre until clear.
        let r = obj.radius, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
        while (blocked(x, z) && r > 10) { r -= 6; x = c.x + Math.cos(a) * r; z = c.z + Math.sin(a) * r; }
        pts.push({ x, z });
      }
    } else {
      let seed = obj.place.length * 7919 + obj.n * 104729;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < obj.n; i++) {
        let x = c.x, z = c.z;
        for (let tries = 0; tries < 40; tries++) {
          const a = rnd() * Math.PI * 2, d = 12 + rnd() * obj.spread;
          x = c.x + Math.cos(a) * d; z = c.z + Math.sin(a) * d;
          if (!blocked(x, z)) break;
        }
        pts.push({ x, z });
      }
    }
    return pts;
  }
  function refreshObjective() {
    if (api.cricket?.active || api.hoops?.active || api.badminton?.active || api.tabletennis?.active || api.carrom?.active || api.kite?.active || api.zombie?.active || api.lunch?.active || api.academics?.studying || api.academics?.exam || api.seminar?.active || api.dating?.active) return; // the innings / outbreak / lunch / books / talk own the objective HUD
    if (!active) {
      api.setMarker(null);
      const next = nextStory();
      if (next) {
        const g = pointFor(next.giver);
        if (!(api._markerHoldUntil > performance.now() / 1000)) api.setMarker(g.x, g.z, next.title);
        api.setObjective(`<b>Next mission</b>${esc(next.title)} — start at ${esc(next.giver)} ${hint('F', '· Interact')} or from your phone ${hint('P', '· Phone')}`);
      } else api.setObjective(null);
      return;
    }
    const obj = active.def.objectives[active.oi];
    const pt = objectivePoint(obj);
    if (pt) api.setMarker(pt.x, pt.z, obj.label); else api.setMarker(null);
    const dist = pt ? Math.round(Math.hypot(pt.x - player.pos.x, pt.z - player.pos.z)) : null;
    const timer = active.timer != null ? ` · ${Math.max(0, Math.ceil(active.timer))}s` : '';
    const prog = (obj.type === 'collect' || obj.type === 'race') ? ` (${active.pi}/${active.points.length})` : '';
    api.setObjective(`<b>${esc(active.def.title)}${timer}</b>${esc(obj.label.replace('{F}', hint('F', '· Interact')))}${prog}${dist != null ? ` <span class="gp-dist">· ${dist} m</span>` : ''}`);
  }
  function start(id) {
    const def = all.find(m => m.id === id) ?? nextStory();
    if (!def) { say(`Story complete — side activities in your phone ${hint('P', '· Phone')}`); return false; }
    if (active) { say(`Finish or abandon “${active.def.title}” first (phone, P)`); return false; }
    if (api.cricket?.active) { say('Finish the innings first — E walks off'); return false; }
    if (api.hoops?.active) { say('Finish the hoops round first — E walks off'); return false; }
    if (api.badminton?.active) { say('Finish the badminton match first — E walks off'); return false; }
    if (api.tabletennis?.active) { say('Finish the table tennis match first — E walks off'); return false; }
    if (api.carrom?.active) { say('Finish the carrom board first — E walks off'); return false; }
    if (api.kite?.active) { say('Reel the kite in first — E walks off'); return false; }
    if (api.zombie?.active) { say('Survive the outbreak first — ZOMBIEPES ends it'); return false; }
    if (api.lunch?.active) { say('Finish lunch first — missions can wait'); return false; }
    if (api.academics?.studying || api.academics?.exam) { say('Finish studying first — missions can wait'); return false; }
    if (api.seminar?.active) { say('Finish the guest talk first — missions can wait'); return false; }
    if (api.dating?.active) { say('Finish the coffee date first — missions can wait'); return false; }
    // Story chain is in order and pays once: the phone lists every mission, so
    // without this gate a finished (or locked) story mission could be re-run
    // from the phone for its reward again and again.
    if (!def.repeatable && state.missionsDone.includes(def.id)) { say(`“${def.title}” is already done — side activities repeat`); return false; }
    if (!def.repeatable && nextStory()?.id !== def.id) { say(`Locked — finish “${nextStory()?.title}” first`); return false; }
    active = { def, oi: 0, timer: null, elapsed: 0, points: [], pi: 0, talks0: state.talks || 0 };
    beginObjective();
    banner('MISSION', def.title, def.brief, 4.2);
    sound?.sting?.('mission');
    dialogue('Mission', def.brief, 5);
    return true;
  }
  function beginObjective() {
    const obj = active.def.objectives[active.oi];
    active.timer = obj.timer ?? null;
    active.points = (obj.type === 'collect' || obj.type === 'race') ? makePoints(obj) : [];
    active.pi = 0;
    active.talks0 = state.talks || 0;
    refreshObjective();
  }
  function advance() {
    if (!active) return;
    sound?.blip?.('objective');
    active.oi++;
    if (active.oi >= active.def.objectives.length) return pass();
    say('Objective complete');
    beginObjective();
  }
  function pass() {
    const def = active.def;
    const secs = Math.round(active.elapsed ?? 0); // play time only: wall clock counted pause/title
    active = null;
    if (!def.repeatable && !state.missionsDone.includes(def.id)) state.missionsDone.push(def.id);
    const best = state.best[def.id];
    const isBest = def.repeatable && (!best || secs < best);
    if (isBest) state.best[def.id] = secs;
    banner('MISSION PASSED', def.title, `+${inr(def.reward)} · ${secs}s${isBest ? ' · new best!' : ''}${api.rewardsOff() ? ' · no reward (cheats/creative)' : ''}`, 4.4);
    sound?.sting?.('pass');
    api.earn(def.reward, def.title);
    api.gainXp(def.xp, def.title);
    save();
    refreshObjective();
  }
  function fail(why = 'Out of time') {
    if (!active) return;
    const def = active.def;
    active = null;
    banner('MISSION FAILED', def.title, `${why} — retry from your phone ${hint('P', '· Phone')}`, 4);
    sound?.sting?.('fail');
    refreshObjective();
  }
  function abandon(silent = false) {
    if (!active) return false;
    if (!silent) say(`Abandoned “${active.def.title}”`);
    active = null;
    refreshObjective();
    return true;
  }
  function nearestGiver(maxD = 9) {
    if (active || player.vehicle) return null;
    const next = nextStory();
    if (!next) return null;
    const g = pointFor(next.giver);
    const d = Math.hypot(g.x - player.pos.x, g.z - player.pos.z);
    return d < maxD ? { def: next, dist: d, at: g } : null;
  }

  api.onShopBuy = (shop, item) => {
    const obj = active?.def.objectives[active.oi];
    if (obj?.type === 'buy' && obj.item === item) advance();
  };
  api.onSelfie = () => {
    const obj = active?.def.objectives[active.oi];
    if (obj?.type === 'photo') {
      const pt = objectivePoint(obj);
      if (pt && Math.hypot(pt.x - player.pos.x, pt.z - player.pos.z) < 26) advance();
    }
  };

  refreshObjective();
  return {
    STORY, SIDE, all, start, abandon, fail, advance, nearestGiver, nextStory,
    get active() { return active; },
    target() { return active ? objectivePoint(active.def.objectives[active.oi]) : null; },
    blips() {
      const out = [];
      if (active) {
        const pt = objectivePoint(active.def.objectives[active.oi]);
        if (pt) out.push({ x: pt.x, z: pt.z, kind: 'objective', label: active.def.title });
      } else {
        const next = nextStory();
        if (next) { const g = pointFor(next.giver); out.push({ x: g.x, z: g.z, kind: 'mission', label: next.title }); }
      }
      for (const s of api.shops?.shops ?? []) out.push({ x: s.x, z: s.z, kind: 'shop', label: s.name });
      return out;
    },
    update(dt, mode) {
      giverCd = Math.max(0, giverCd - dt);
      if (mode !== 'play') return;
      if (!active) {
        // Keep the next-mission marker/HUD distance fresh, cheaply.
        if (giverCd <= 0) { giverCd = 1; refreshObjective(); }
        return;
      }
      const obj = active.def.objectives[active.oi];
      active.elapsed = (active.elapsed ?? 0) + dt;
      if (active.timer != null) {
        active.timer -= dt;
        if (active.timer <= 0) { fail(); return; }
      }
      const pt = objectivePoint(obj);
      const dist = pt ? Math.hypot(pt.x - player.pos.x, pt.z - player.pos.z) : Infinity;
      if (obj.type === 'goto' && dist < (obj.r ?? 12)) advance();
      else if (obj.type === 'photo' && dist < 14) {
        // Standing in the marker frames the shot; F/selfie also works via onSelfie.
        active.photoT = (active.photoT ?? 0) + dt;
        if (active.photoT > 1.2) { active.photoT = 0; sound?.blip?.('camera'); banner('PHOTO', obj.label.replace('Photo: ', ''), 'saved to memories', 1.8); advance(); }
      } else if (obj.type === 'photo') active.photoT = 0;
      else if (obj.type === 'talk' && (state.talks || 0) > active.talks0) advance();
      else if ((obj.type === 'collect' || obj.type === 'race') && dist < (obj.type === 'race' ? 8 : 3.4)) {
        active.pi++;
        sound?.blip?.('objective');
        if (active.pi >= active.points.length) advance(); else refreshObjective();
      }
      if (active && (giverCd -= dt) <= 0) { giverCd = 0.25; refreshObjective(); }
    },
  };
}
