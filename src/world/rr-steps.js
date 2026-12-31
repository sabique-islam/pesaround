// Ring Road campus steps (run 235 sweep of data/rr/raw/osm.json, the
// RR bake source): all 9 highway=steps ways in the baked bounds stood
// as flat paint — 6 baked as 2 m steps paths, the South Thindies pair
// and the G Block flight as footway/service. Entrance stairs to the
// MRD, F Block, hostel and food court read as paths, not stairs.
// The 5 waterway=drain ways in the same sweep are layer=-1 culverts
// (V300/V304 storm drains) or run out of bounds, so they stay absent:
// building them on the surface would be invented geometry.
// [osmId, a, b, rise, handrail, topAtA] projected with the RR origin.
// The campus pad is flat in game, so pad flights rise a typical
// 0.6 m entrance plinth; the Thindies pair and the east flight follow
// their measured terrain rise. Width is the bake steps width, 2 m.
// Reference only — procedural treads in props.js.
export const RR_STEPS = [
  [691137805, [-42.3, 131.5], [-47.5, 131.7], 0.6, 0, 0], // G Block west
  [687921108, [134.2, 82.6], [141.4, 82.2], 0.91, 0, 0], // South Thindies east
  [687921110, [141.3, 80.9], [137.7, 81.0], 0.62, 0, 1], // South Thindies return
  [691141373, [98.3, 133.5], [107.1, 141.1], 0.6, 0, 0], // F Block entrance
  [691141374, [29.9, 128.8], [29.9, 137.0], 0.6, 0, 0], // boys hostel entrance
  [691141377, [-11.4, 118.0], [-3.5, 118.2], 0.6, 0, 0], // food court north
  [691141379, [-9.5, 127.6], [-3.0, 127.6], 0.6, 0, 0], // food court south
  [691141393, [77.4, -59.3], [66.6, -65.1], 0.6, 1, 0], // MRD entrance, handrail=yes
  [1182453235, [587.4, -303.0], [591.3, -301.6], 0.29, 0, 1], // east residential
];
