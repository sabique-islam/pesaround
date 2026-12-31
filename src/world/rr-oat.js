// Ring Road Open Air Theatre (run 236 sweep of data/rr/raw/osm.json):
// OSM way 687910157 (amenity=theatre) carried its rank-2 place label
// since run 228 but no structure stood on the polygon. Its 7 points
// sit 13-15 m from centre (17.5,-50) — a circular arena 27.8 x 29.9 m
// between the BE deck, MRD Block and Golden Jubilee Block, not a
// D-shaped fan. No source names a stage side (OSM has no stage node),
// so none is invented: concentric stepped tiers ring a flat centre
// floor, following the measured polygon scaled toward its centre.
// Tier rise is typical — OSM carries no height. Reference only —
// procedural tiers in props.js.
export const RR_OAT = {
  way: 687910157,
  centre: [17.5, -50],
  pts: [
    [3.88, -35.28], [3.62, -64.64], [12.46, -65.17], [21.3, -61.27],
    [27.54, -53.47], [31.43, -38.39], [10.3, -36],
  ],
  tiers: [
    { scale: 0.52, h: 0.4 }, { scale: 0.61, h: 0.8 },
    { scale: 0.7, h: 1.2 }, { scale: 0.79, h: 1.6 },
    { scale: 0.88, h: 2.0 }, { scale: 0.97, h: 2.4 },
  ],
};
