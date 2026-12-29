// Electronic City metro / Hewlett Packard Avenue junction street furniture
// measured from OpenStreetMap (mid tile fetched 2026-12-28, run 171;
// discrepancy sheet run 202). Reference only — procedural geometry in
// props.js, no imported assets.
//
// The junction is signalised in OSM; the game had no traffic signals at
// all. OSM signal nodes sit on carriageway centrelines (clearance
// -3.8..-4.2 m), so each pole is authored on the left verge of its
// approach, head facing oncoming traffic (front = (sin rot, cos rot)).
// Aspects are static dressing for now (Hosur green, HP Avenue red);
// ambient traffic does not obey them yet.
export const EC_SIGNALS = [
  // Southbound Hosur Road trunk (way 392213810, travel SE), node
  // 11941563822 at (-23.8, 602.0); pole on the east verge, +1.09 m clear.
  { id: 11941563822, node: [-23.8, 602.0], pole: [-19.5, 598.6], rot: -2.48, lit: 'green' },
  // Northbound Hosur Road trunk (way 103269873, travel NW), node
  // 11941563820 at (-20.7, 637.7); pole on the south-west verge, +1.22 m.
  { id: 11941563820, node: [-20.7, 637.7], pole: [-25.0, 641.1], rot: 0.66, lit: 'green' },
  // Eastbound Hewlett Packard Avenue (way 179129154, travel NE), node
  // 2407514798 at (-67.2, 656.1); pole on the north-west verge, +1.14 m.
  { id: 2407514798, node: [-67.2, 656.1], pole: [-71.0, 652.9], rot: -0.70, lit: 'red' },
];

// Other mapped furniture around Electronic City station that was missing:
// sheltered BMTC platform south on HP Avenue (node 7179096794,
// shelter=yes/bench=yes), the Yulu bicycle-rental dock (7179096793), and
// three stone benches (seats=2, backrest) plus a waste basket west toward
// Doddathogur. Bench rot is authored facing the road south; OSM carries no
// orientation for them.
export const EC_FURNITURE = {
  shelter: [-78.8, 707.7, -2.29],
  yulu: [-59.7, 671.9, 0.87],
  benches: [[-185.8, 673.0, 0], [-187.0, 677.1, 0], [-185.5, 684.9, 0]],
  basket: [-235.7, 685.0, 0],
};

// Pedestrian furniture around the station (run 214 sweep of the run-171
// tiles): two foot-only turnstiles on the park footways west toward
// Doddathogur, the outdoor fitness station beside the stone benches, a
// guidepost by the NICE Road link, the CCTV pole pair at the HP Avenue
// junction (dome 6539763552 + fixed 6548057248 facing NE, dir 30; nodes
// at the carriageway edge, pole clear()-nudged to the verge like the
// signals), and the zebra crossing on Service Road south-east of the
// station (its pair crossings sit beyond the baked bounds).
export const EC_PEDESTRIAN = {
  turnstiles: [
    { id: 13072783980, at: [-333.7, 638.6], rot: -0.32 },
    { id: 13072783981, at: [-307.5, 655.3], rot: -1.75 },
  ],
  fitness: [-175.4, 673.1, 0],
  guidepost: [-52.0, 522.2, 1.2],
  cctv: { pole: [-57.0, 658.1], rot: 2.62 },
  zebra: { id: 11941563826, at: [110.6, 754.3], rot: -0.91, width: 7.6 },
};
