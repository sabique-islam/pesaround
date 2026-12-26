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
