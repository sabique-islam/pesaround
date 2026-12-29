import { metresTo } from './util.js';

// Which activity owns the player's moment. Everything that claims F, opens a panel or stages a scene yields to it.
// A new activity goes in this table and every feature respects it; a feature that means to run during one names it.
// Each says when it is running, what to finish before anything else can start, and the way out if there is a quick one.
const active = a => a.active;
export const OWNERS = {
  missions: [active, a => `Finish or abandon “${a.active.def.title}”`, 'phone, P'],
  zombie: [active, 'Survive the outbreak', 'ZOMBIEPES ends it'],
  lunch: [active, 'Finish lunch'],
  dating: [active, 'Finish the coffee date'],
  cricket: [active, 'Finish the innings', 'E walks off'],
  hoops: [active, 'Finish the hoops round', 'E walks off'],
  badminton: [active, 'Finish the badminton match', 'E walks off'],
  tabletennis: [active, 'Finish the table tennis match', 'E walks off'],
  carrom: [active, 'Finish the carrom board', 'E walks off'],
  seminar: [active, 'Finish the guest talk'],
  academics: [a => a.studying || a.exam, 'Finish studying'],
  adda: [active, 'Finish the evening adda', 'E steps out'],
  washroom: [active, 'Finish freshening up'],
  kite: [active, 'Reel the kite in', 'E walks off'],
  race: [active, 'Finish the race', 'get out to leave it'],
};
const ENTRIES = Object.entries(OWNERS);

/** True while any activity other than `except` is running. */
export const busyWorld = (api, ...except) => running(api, except) !== undefined;
const running = (api, except) => ENTRIES.find(([key, [on]]) => api[key] && !except.includes(key) && on(api[key]));

/** Why something can't start now: "Finish the innings first — E walks off", or null if nothing but `except` is running.
 * `wait` is said when there is no quick way out: "missions can wait". */
export function blockedBy(api, wait, ...except) {
  const [key, [, ask, out]] = running(api, except) ?? [null, []];
  return key && `${typeof ask === 'function' ? ask(api[key]) : ask} first — ${out ?? wait}`;
}

/** Today's weather on campus is the monsoon drizzle. */
export const isDrizzling = api => api.life?.today?.()?.weather === 'drizzle';

/** Walking or standing on their own two feet: not riding, flying, sitting or swimming. */
export const isOnFoot = player => !player.vehicle && !player.flying && !player.seat && !player.swimming;

// Every hangout the player can press F at: the group others yield to it by (see CLAIMS), and what the touch button says.
// A new one goes here once, and F, the prompt, the touch button and outbid all know it. When two tie, the upper one wins.
export const HANGOUTS = {
  post: ['other', (hit, it) => it.replyReady() ? 'Read her reply' : 'Postbox'],
  kite: ['other', hit => hit.night || hit.drizzle ? 'Kite crate' : 'Fly the kite'],
  fireflies: ['hobby', hit => hit.jar > 0 ? 'Let them go' : 'Catch a firefly'],
  parakeets: ['hobby', 'Parakeets · Mithu'],
  rangoli: ['other', 'Rangoli Circle'],
  shelf: ['other', 'Book-Swap Shelf'],
  lost: ['other', hit => hit.kind === 'owner' ? 'Return the lost thing' : 'Lost & Found'],
  garden: ['other', 'Mess Garden'],
  stars: ['hobby', 'Star Club'],
  shaping: ['hobby', 'Shaping Book'],
  bench: ['hobby', 'Listening Bench'],
  peacock: ['hobby', 'Mayura'],
  tale: ['stall', 'Story Hour'],
  maggi: ['stall', 'Maggi Point'],
  xerox: ['stall', 'Xerox Counter'],
  barber: ['stall', 'Barber'],
  tailor: ['stall', 'Tailor'],
  cobbler: ['stall', 'Cobbler'],
  puncture: ['stall', 'Puncture Point'],
  watchman: ['stall', 'Night Watchman'],
  parrot: ['stall', 'Parrot Astrologer'],
  flower: ['stall', 'Flower Akka'],
  puri: ['stall', 'Pani Puri Cart'],
  paper: ['stall', 'Morning Paper'],
  chess: ['stall', 'Chess Corner'],
  coconut: ['stall', 'Tender Coconut Cart'],
  cat: ['stall', 'Pattu the Cat'],
  balloon: ['stall', 'Balloon Bunch'],
  pigeons: ['stall', 'The Pigeons'],
  kulfi: ['stall', 'Kulfi Cart'],
  mehndi: ['stall', 'Mehndi Corner'],
  poet: ['stall', 'Typewriter Poems'],
  dosa: ['stall', 'Dosa Tawa'],
  cane: ['stall', 'Sugarcane Press'],
  bhutta: ['stall', 'Bhutta Brazier'],
  fruit: ['stall', 'Fruit Cart'],
};

/** The hangout F opens right now, as { it, hit, label }, or null. Muse at your side keeps F from anything further off than she is. */
export function nearestHangout(api) {
  const muse = api.muse?.nearest();
  const near = key => {
    const hit = api[key]?.nearest();
    return hit && (!muse || hit.d < muse.d) ? hit : null;
  };
  for (const [key, [, label]] of Object.entries(HANGOUTS)) {
    const hit = near(key);
    if (!hit || (key === 'stars' && near('shaping')?.d < hit.d)) continue; // the telescope and the book share a corner: closer wins
    return { it: api[key], hit, label: typeof label === 'string' ? label : label(hit, api[key]) };
  }
  return null;
}

// Who can claim F, and how far off they stand. The nearest one gets it.
// A new claimant that isn't a hangout goes in one of these groups, and everyone who yields to that group yields to it.
const at = (...a) => x => x.nearest?.(...a)?.d, shop = x => x.nearest?.()?.dist;
const hangouts = group => Object.fromEntries(Object.entries(HANGOUTS).filter(([, h]) => h[0] === group).map(([key]) => [key, at()]));
export const CLAIMS = {
  stall: hangouts('stall'),
  resident: { critters: at(), street: at(), animals: at(), social: x => x.nearestStudent?.()?.dist, adda: at(),
    grove: at(), wall: at(), radio: at(), lake: at('watcher') },
  hobby: hangouts('hobby'),
  other: { ...hangouts('other'), ghost: at(), shops: shop,
    cricket: shop, hoops: shop, badminton: shop, tabletennis: shop, carrom: shop, missions: x => x.nearestGiver?.()?.dist },
};
let asking = false;

/** A stall's solids, once for every stall: fixture specs (sp[4] —
 * cart, sign, table) land once the footprint is clear of the player
 * and stay at all hours; figure specs land while awake, wait for a
 * clear footprint instead of shoving, and retire when shut. 24
 * copies of this lifecycle drifted (barber/tailor fixtures landed
 * with no clear check at all) before garden pass 7, run 169. */
export function stallSolids(at, specs, spatial, player) {
  let fixtures = null, figures = [];
  const land = list => list.map(([sx, sz, r, top]) =>
    spatial.addSolid?.([at.x + sx, at.z + sz, r], at.y - 0.2, at.y + top));
  return { tick(awake) {
    if (!at) return;
    if (!fixtures && solidsClearOfPlayer(at, specs.filter(sp => sp[4]), player))
      fixtures = land(specs.filter(sp => sp[4]));
    if (awake && !figures.length && solidsClearOfPlayer(at, specs.filter(sp => !sp[4]), player))
      figures = land(specs.filter(sp => !sp[4]));
    else if (!awake && figures.length) {
      figures.forEach(h => spatial.removeSolid?.(h));
      figures = [];
    }
  } };
}

/** One first-sighting greeting at a time: the toast shows one line for
 * 1.4 s, so greetings that fire together (dawn, spawn, several stalls in
 * earshot) queue on this lane instead of stomping each other and being
 * marked seen unread. Claim it last in the greeting condition; a refused
 * claim leaves the greeting unmarked to retry next frame. */
export function greetingLane(api, now = Date.now()) {
  if (api.__greetAt && now - api.__greetAt < 1700) return false;
  api.__greetAt = now;
  return true;
}

/** A stall calling to someone who walks past, once a day: hail(d, spent) is asked every frame with the distance and answers
 * true when it is time to speak. Whoever has been within 8 m on the same floor, or has opened it, has found it already. */
export function passerBy(api, player, at, today) {
  let seen = '';
  return {
    found() { seen = today(); },
    reset() { seen = ''; },
    hail(d, spent) {
      if (d >= 20 || !isOnFoot(player) || Math.abs(at.y - player.pos.y) >= 4) return false;
      if (d <= 8) seen = today();
      if (seen === today() || spent() || !greetingLane(api)) return false;
      seen = today();
      return true;
    },
  };
}

/** True when no solid in `specs` ([dx, dz, r, top] around `at`) would
 * spawn overlapping the player — a stall opening around someone standing
 * in its spot waits till they step out instead of shoving them. */
const solidsClearOfPlayer = (at, specs, player) => !specs.some(([sx, sz, r, top]) =>
  Math.hypot(at.x + sx - player.pos.x, at.z + sz - player.pos.z) < r + 0.35 &&
  player.pos.y < at.y + top && player.pos.y > at.y - 1);

/** True when someone in `groups` (everyone if none are named) stands closer than `self`, who is `d` metres off. */
export function outbid(api, self, d, ...groups) {
  if (asking) return false; // they are asking us back: answer with the plain distance, or the two of us never stop
  asking = true;
  try {
    return (groups.length ? groups : Object.keys(CLAIMS)).some(g => Object.entries(CLAIMS[g])
      .some(([key, far]) => key !== self && api[key] && (far(api[key]) ?? Infinity) < d));
  } finally { asking = false; }
}

/** Within `r` metres of a spot, on the same floor. */
export const inReach = (player, spot, { r = 4.8, dy = 3 } = {}) =>
  metresTo(player, spot) < r && Math.abs(spot.y - player.pos.y) < dy;

/** What F would do at `spot`, for a hangout's nearest(): { d, kind } to someone on foot within reach, or null.
 * It is null too when a closer claim wins the key: one in the groups named in `yieldTo`, or anyone if none are named. */
export function offerAt(api, self, player, spot, { yieldTo = [], kind = self, ...reach } = {}) {
  if (!spot || !isOnFoot(player) || !inReach(player, spot, reach)) return null;
  const d = metresTo(player, spot);
  return outbid(api, self, d, ...yieldTo) ? null : { d, kind };
}

/** Muse, once you have met her, within 14 m on the same floor: near enough to join in. */
export function museBeside(api, state, player) {
  const m = api.muse?.person?.();
  return !!(state.muse?.met && m && metresTo(player, m) < 14 &&
    Math.abs((m.y ?? player.pos.y) - player.pos.y) < 4);
}

/** Panel digit keys, once for every panel: only a fresh, unmodified digit
 * press outside a text field acts, only while one of `kinds` is open, and
 * only where a button labels it — `acts[n]` for Digit(n+1), or pick(n, kind)
 * for panels whose digits mean different things per stage. A held key's
 * auto-repeat must never cascade stages (radio run 91; ghost/lake/street/
 * wall copies had lost the guard entirely). */
export function panelDigits(api, kinds, acts, act) {
  if (typeof addEventListener !== 'function') return;
  const open = Array.isArray(kinds) ? kinds : [kinds];
  addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (!open.includes(api.panelKind)) return;
    const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9'].indexOf(e.code);
    if (n < 0) return;
    if (Array.isArray(acts)) { const a = acts[n]; if (a) act(a); }
    else acts(n, api.panelKind);
  });
}


/** A refusal line at most once per 4 s, so mashing F at a spent stall does
 * not spam the toast. tick(dt) in update, reset() on a timeline swap. */
export function refuser(say) {
  let cd = 0;
  return {
    say(msg) { if (cd > 0) return; cd = 4; say(msg); },
    tick(dt) { cd = Math.max(0, cd - dt); },
    reset() { cd = 0; },
  };
}

/** Load-slot swaps a module's state record wholesale: the old timeline's
 * cooldowns, greetings and open panel must not act on the new one.
 * timelineSwap(seen, record, onSwap) returns the sync check — false while
 * `record()` is still the object `seen` started as, and on a swap it runs
 * onSwap (the module's own resets) once and returns true, so a stale panel
 * click can bail. `seen` is re-read after onSwap, so a reset that creates
 * the record (load-slot left it missing) does not re-fire next call. */
export function timelineSwap(seen, record, onSwap) {
  return () => {
    if (record() === seen) return false;
    onSwap();
    seen = record();
    return true;
  };
}

/** The diary's "now" line, one ordering for every stall: no corner
 * found on this campus first (the diary must never claim a stall
 * that clearSpot could not place — 16 stalls did, run 163), then
 * outbreak, closed hours, spent for the day (outranks busy: a spent
 * stall stays spent however busy the player is), busy world, open.
 * Each stall supplies its own six lines; the order is not theirs
 * to copy. */
export function diaryNow({ at, zombie, open, spent, busy, lines }) {
  if (!at) return lines.noSpot;
  if (zombie) return lines.zombie;
  if (!open) return lines.closed;
  if (spent) return lines.spent;
  if (busy) return lines.busy;
  return lines.open;
}

/** The world moved on from an open panel: the player walked off
 * (past `r` metres or `dy` up), the place shut (`shut`), another
 * activity owns the moment, or the player is riding, flying,
 * seated or swimming. 33 copies of this check each kept their own
 * radius and shut condition (garden pass 6, run 163); the radius
 * and shut stay the module's, the rest is not theirs to copy. */
export function movedOn(api, at, player, { r = 7, dy = 3.5, shut = false } = {}) {
  const far = !at || metresTo(player, at) > r ||
    Math.abs(at.y - player.pos.y) > dy;
  return !!(busyWorld(api) || far || shut || !isOnFoot(player));
}
