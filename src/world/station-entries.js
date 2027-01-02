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
// lift is the OSM highway=elevator node in the same local frame (run 303:
// Beratena node 13070438108, Electronic City node 13070438138): inside
// the box at its centre on the west side, concourse to platform — not
// the street-to-platform shaft outside the west face the template used
// to build. Shaft width is a typical 2.2 m; OSM carries no footprint.
export const A_ENTRIES = {
  'Beratena Agrahara': { z: 9.8, flights: [[43.8, 11.4], [-41.0, -6.9]], lift: [0.0, 6.2] },
  'Electronic City': { z: 9.1, flights: [[44.7, 9.5], [-45.1, -10.9]], lift: [-1.9, 4.8] },
};
export const A_ENTRY_DEFAULT = { z: 9.4, flights: [[45, 10], [-45, -10]], lift: [-1.0, 5.5] };
