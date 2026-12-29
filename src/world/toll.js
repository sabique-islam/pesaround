// NICE Road toll booths south-west of Beratena Agrahara station, measured
// from OpenStreetMap (north tile fetched 2026-12-28, run 171; discrepancy
// sheet run 203). Reference only — procedural geometry in props.js.
//
// Both barrier=toll_booth nodes sit on the NICE Road carriageway
// centrelines (clearance -4.2 m) under baked canopy roofs
// (building=roof ways 723548056 "NICE Toll Booth - Hosur Road Exit" and
// 372785868), but the game built no booths under either canopy. Cabins
// stand on the north-east verge beside each node, clear of the
// carriageway, long axis along the road, window face to the lane.
export const NICE_TOLLS = [
  // Node 11942790889 at (-813.7, 290.1), canopy osm723548056; cabin
  // centre clearance +1.75 m, rot -0.47 (long axis SE along NICE Road).
  { id: 11942790889, node: [-813.7, 290.1], cabin: [-811.0, 284.7], rot: -0.47 },
  // Node 459504845 at (-947.4, 311.5), canopy osm372785868; cabin
  // centre clearance +1.69 m, rot -0.45.
  { id: 459504845, node: [-947.4, 311.5], cabin: [-944.8, 306.1], rot: -0.45 },
];
