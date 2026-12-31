// Station entrance-A stair flights, measured from OpenStreetMap
// highway=steps ways (fetched 2026-12-31, run 237) in station-local
// metres: x along the station axis (+ toward Electronic City), z across
// toward the west face. Each flight is [footX, topX]: twin flights climb
// from street feet at |x| 41-45 to concourse tops at |x| 7-11, leaving
// the entrance gap at the centre. Beratena Agrahara ways 1422247341
// (SE) + 1422247342 (NW) — the old "NW long steps" leftover; Electronic
// City ways 1422247348 (SE) + 1422247349 (NW). The extension stations
// (Hosa Road, Infosys Foundation Konappana Agrahara) have no mapped
// flights in reach, so they take the measured pair's typical pattern.
export const A_ENTRIES = {
  'Beratena Agrahara': { z: 9.8, flights: [[43.8, 11.4], [-41.0, -6.9]] },
  'Electronic City': { z: 9.1, flights: [[44.7, 9.5], [-45.1, -10.9]] },
};
export const A_ENTRY_DEFAULT = { z: 9.4, flights: [[45, 10], [-45, -10]] };
