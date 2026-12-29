// VRR Nest Amphitheater, measured from OpenStreetMap (north tile fetched
// 2026-12-28, run 171; discrepancy sheet run 208). Reference only —
// procedural stepped tiers in props.js.
//
// OSM way 1558911793 (amenity=theatre, theatre:type=amphi, operator
// VRR Builders) is a fan 18.0 x 13.5 m in the VRR Nest grounds south-east
// of Beratena Agrahara station: stage apex east, seating arc west. It
// was the only leisure polygon in the baked bounds with no structure or
// place label in game. The south edge overlaps a corner of traced block
// tr-g22-4, so tier segments inside a building footprint are skipped.
export const AMPHITHEATRE = {
  way: 1558911793,
  name: 'VRR Nest Amphitheater',
  stage: [-229.3, -362.3],
  pts: [
    [-247.3, -362.9], [-246.0, -364.2], [-244.7, -366.9], [-242.4, -368.3],
    [-239.6, -369.4], [-237.5, -369.4], [-229.3, -362.3], [-239.1, -355.9],
  ],
  // Seating tiers: polygon scaled toward the stage apex, rising away
  // from it. Heights are typical open-air tier rises — OSM has no
  // height tags, so the footprint is measured, the rise is stated.
  tiers: [
    { scale: 0.34, h: 0.45 }, { scale: 0.5, h: 0.9 }, { scale: 0.66, h: 1.35 },
    { scale: 0.82, h: 1.8 }, { scale: 0.98, h: 2.25 },
  ],
};
