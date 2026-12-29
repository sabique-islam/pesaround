// The small pure helpers every feature needs. No imports, so anything can use them.
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** From angle a towards b the short way round; t 0..1. */
export const lerpAngle = (a, b, t) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
  return a + d * clamp(t, 0, 1);
};

/** A steady number for a string (FNV-1a, unsigned). */
export const hash = s => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
};

/** A repeatable stream of numbers in 0..1: the same seed always gives the same campus. */
export const randomFrom = seed => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** Local calendar day, YYYY-MM-DD. */
export const dayKeyOf = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Days since 1970 for a calendar day, YYYY-MM-DD; 0 when it is not one. */
export const dayNumber = day => Math.floor((Date.parse(`${day}T12:00:00Z`) || 0) / 86400000);

/** That day's turn from a list that goes round, one each day. Pass the player's own day: a new one comes at midnight. */
export const ofTheDay = (list, day, shift = 0) =>
  list[(((dayNumber(day) + shift) % list.length) + list.length) % list.length];

/** The day an evening began: before noon it is still last night, so 23:00 and 01:00 share one. */
export const eveningOf = (day, hour) => {
  if (hour >= 12) return day;
  const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate() - 1);
  return dayKeyOf(d);
};

/** Days in a save that lie after today (the clock moved back, or a damaged save) count as today,
 *  or today pays twice and that later day pays again. Changes the save it is given. */
export const holdDays = (saved, today, ...keys) => {
  for (const k of keys) if (saved[k] > today) saved[k] = today;
};

/** Values read back from a save, which may be missing, old or edited by hand. */
export const savedRecord = v => (v && typeof v === 'object' ? v : {});
export const savedCount = v => clamp(Math.floor(+v || 0), 0, 99999);
export const savedDay = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');

/** Metres over the ground from the player to a spot. */
export const metresTo = (player, spot) => Math.hypot(spot.x - player.pos.x, spot.z - player.pos.z);

/** Raise or lower the player's needs, each kept between 0 and 100: changeNeeds(state, { energy: 6, thirst: -3 }). */
export const changeNeeds = (state, by) => {
  for (const k in by) state[k] = clamp((+state[k] || 0) + by[k], 0, 100);
};

/** Text on its way into HTML. */
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
