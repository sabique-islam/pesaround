// NICE Road high-mast lamps measured from OpenStreetMap (tiles fetched
// 2026-12-28, run 171; discrepancy sheet run 216). Reference only —
// procedural geometry in props.js, no imported assets.
//
// The only four highway=street_lamp nodes in the baked bounds, all
// lamp_mount=high_mast / support=high_mast on the NICE Road corridor
// south-west of Beratena Agrahara. All four stand clear of the baked
// carriageways (+5.3..+26.2 m), so the poles stand at their nodes.
// OSM carries no height tag: the 25 m crown is the standard high-mast
// size, typical not measured (same convention as run 205's towers).
export const HIGH_MASTS = [
  { id: 11942790479, at: [-425.8, 397.9] }, // by the motorway link, +7.70 m
  { id: 11942790622, at: [-699.7, 391.5] }, // NICE Road verge, +10.94 m
  { id: 11942790636, at: [-877.3, 365.7] }, // NICE Road verge, +26.24 m
  { id: 11944017981, at: [-786.2, 314.4] }, // NICE Road verge, +5.25 m
];
export const HIGH_MAST_HEIGHT = 25;
