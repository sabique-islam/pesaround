// Which activity owns the player's moment. Everything that claims F, opens a panel or stages a scene yields to it.
// A new activity goes in this table and every feature respects it; a feature that means to run during one names it.
const active = a => a.active;
export const OWNERS = {
  missions: active, zombie: active, lunch: active, dating: active, cricket: active, hoops: active, badminton: active,
  tabletennis: active, carrom: active, seminar: active, academics: a => a.studying || a.exam, adda: active,
  washroom: active, kite: active,
};
const ENTRIES = Object.entries(OWNERS);

/** True while any activity other than `except` is running. */
export const busyWorld = (api, ...except) =>
  ENTRIES.some(([key, on]) => api[key] && !except.includes(key) && on(api[key]));

// Who can claim F, and how far off they stand. The nearest one gets it.
// A new claimant goes in one of these groups, and everyone who yields to that group yields to it.
const at = (...a) => x => x.nearest?.(...a)?.d, shop = x => x.nearest?.()?.dist;
export const CLAIMS = {
  stall: { barber: at(), tailor: at(), xerox: at(), maggi: at(), cobbler: at(), puncture: at(), watchman: at(), parrot: at(), flower: at(), puri: at(), paper: at(), chess: at(), coconut: at(), tale: at() },
  resident: { critters: at(), street: at(), animals: at(), social: x => x.nearestStudent?.()?.dist, adda: at(),
    grove: at(), wall: at(), radio: at(), lake: at('watcher') },
  hobby: { peacock: at(), bench: at(), shaping: at(), stars: at(), fireflies: at(), parakeets: at() },
  other: { ghost: at(), shelf: at(), lost: at(), garden: at(), rangoli: at(), kite: at(), post: at(), shops: shop,
    cricket: shop, hoops: shop, badminton: shop, tabletennis: shop, carrom: shop, missions: x => x.nearestGiver?.()?.dist },
};
let asking = false;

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

/** True when no solid in `specs` ([dx, dz, r, top] around `at`) would
 * spawn overlapping the player — a stall opening around someone standing
 * in its spot waits till they step out instead of shoving them. */
export const solidsClearOfPlayer = (at, specs, player) => !specs.some(([sx, sz, r, top]) =>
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

/** Muse, once you have met her, within 14 m on the same floor: near enough to join in. */
export function museBeside(api, state, player) {
  const m = api.muse?.person?.();
  return !!(state.muse?.met && m && Math.hypot(m.x - player.pos.x, m.z - player.pos.z) < 14 &&
    Math.abs((m.y ?? player.pos.y) - player.pos.y) < 4);
}
