// Transmission lines over PESU EC, measured from OpenStreetMap (north
// tile fetched 2026-12-28, run 171; discrepancy sheet run 205).
// Reference only — procedural lattice geometry in props.js.
//
// A 220 kV double-circuit line (way 279368505, cables=6) crosses the
// campus diagonally with five towers inside the campus polygon; a
// 66 kV double-circuit line (way 383587957, cables=6) crosses the
// north of the baked area. Neither was built before run 205. Tower
// positions, spans (98-397 m), cable counts and voltages are measured;
// OSM carries no height tags, so heights are the standard Indian
// double-circuit lattice sizes for the voltage. `arm` is the unit
// crossarm axis, perpendicular to the span bisector at each tower.
// `exits` are the next real towers outside the baked bounds —
// conductors run to them and are clipped at the bounds rectangle.
export const POWER_LINES = [
  {
    kv: 220, way: 279368505, cables: 6, height: 48,
    exits: [[980.0, -607.0], [-1157.4, 789.4]],
    towers: [
      { id: 2836072460, at: [691.8, -460.6], arm: [-0.449, -0.894] },
      { id: 2836072457, at: [450.6, -341.0], arm: [-0.456, -0.890] },
      { id: 2836072453, at: [186.6, -201.9], arm: [-0.723, -0.691] },
      { id: 2836072442, at: [48.0, 80.5], arm: [-0.754, -0.657] },
      { id: 2836072443, at: [-49.3, 69.1], arm: [-0.387, -0.922] },
      { id: 2836072439, at: [-158.0, 167.0], arm: [-0.681, -0.733] },
      { id: 2836072436, at: [-244.9, 250.8], arm: [-0.660, -0.751] },
      { id: 2836072434, at: [-340.9, 327.8], arm: [-0.547, -0.837] },
      { id: 2836072429, at: [-627.1, 500.4], arm: [-0.525, -0.851] },
      { id: 2836072426, at: [-794.3, 607.2], arm: [-0.510, -0.860] },
      { id: 2836072423, at: [-1011.8, 728.6], arm: [-0.448, -0.894] },
    ],
  },
  {
    kv: 66, way: 383587957, cables: 6, height: 32,
    exits: [[-662.0, -976.0], [860.0, 403.0]],
    towers: [
      { id: 2836932306, at: [-436.6, -715.1], arm: [-0.774, 0.633] },
      { id: 2836930295, at: [-263.5, -488.8], arm: [-0.765, 0.644] },
      { id: 2836930286, at: [2.6, -193.9], arm: [-0.739, 0.674] },
      { id: 2836930280, at: [136.5, -50.0], arm: [-0.637, 0.771] },
      { id: 2836930276, at: [289.0, 42.9], arm: [-0.520, 0.854] },
      { id: 2836930272, at: [495.9, 168.9], arm: [-0.522, 0.853] },
      { id: 2836930260, at: [701.9, 295.4], arm: [-0.541, 0.841] },
    ],
  },
];
