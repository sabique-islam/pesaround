// Ring Road campus steps (run 235 sweep of data/rr/raw/osm.json, the
// RR bake source): all 9 highway=steps ways in the baked bounds stood
// as flat paint — 6 baked as 2 m steps paths, the South Thindies pair
// and the G Block flight as footway/service. Entrance stairs to the
// MRD, F Block, hostel and food court read as paths, not stairs.
// The 5 waterway=drain ways in the same sweep are layer=-1 culverts
// (V300/V304 storm drains) or run out of bounds, so they stay absent:
// building them on the surface would be invented geometry.
// [osmId, a, b, rise, handrail, topAtA] projected with the RR origin
// (run 298: endpoints re-projected — the run-235 batch scaled z by
// ~0.9945, leaving flights 0.35-1.7 m off their way ends).
// The campus pad is flat in game, so pad flights rise a typical
// 0.6 m entrance plinth; the Thindies pair and the east flight follow
// their measured terrain rise. Width is the bake steps width, 2 m.
// Reference only — procedural treads in props.js.
export const RR_STEPS = [
  [691137805, [-42.3, 132.2], [-47.5, 132.4], 0.6, 0, 0], // G Block west
  [687921108, [134.2, 83.1], [141.4, 82.6], 0.91, 0, 0], // South Thindies east
  [687921110, [141.3, 81.3], [137.7, 81.5], 0.62, 0, 1], // South Thindies return
  [691141373, [98.2, 134.3], [107.1, 141.9], 0.6, 0, 0], // F Block entrance
  [691141374, [29.9, 129.5], [29.9, 137.8], 0.6, 0, 0], // boys hostel entrance
  [691141377, [-11.4, 118.7], [-3.5, 118.9], 0.6, 0, 0], // food court north
  [691141379, [-9.4, 128.3], [-3.0, 128.3], 0.6, 0, 0], // food court south
  [691141393, [77.4, -59.6], [66.6, -65.5], 0.6, 1, 0], // MRD entrance, handrail=yes
  [1182453235, [587.2, -304.7], [591.1, -303.3], 0.29, 0, 1], // east residential
];
