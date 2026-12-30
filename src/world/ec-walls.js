// Electronic City boundary and retaining walls (run 233 sweep of
// data/ec/raw/osm.json, the EC bake source): 5 barrier=wall ways
// (452 m) and 4 concrete barrier=retaining_wall ways (36 m) around
// the NICE/Hosur interchange south-west of Beratena Agrahara stood as
// nothing — the EC mirror of Ring Road's run-226 wall, and the last
// unbuilt barrier class in the EC bounds. All inside the baked
// bounds; every point clear of carriageway edges (min 0.67 m from a
// track edge, the rest 5 m+). [osmId, [[x, z], ...]] projected with
// the EC origin. Heights OSM does not carry (wall 2.2 m, retaining
// 1.2 m) are typical. Reference only — procedural geometry in
// props.js through the shared boundary-wall builder.
export const EC_WALLS = [
  [1287763866, [[-903.9,362.2],[-890.2,365.3]]],
  [1287763867, [[-885.7,365.6],[-874,366.2],[-850.5,369.7],[-817.1,379.1],[-764.3,392.6],[-716.2,403.2]]],
  [1287763868, [[-855.6,247.2],[-813.7,254.8],[-813.1,240.9],[-813.5,229.2],[-812.9,217.3]]],
  [1287763869, [[-813.1,240.9],[-719.3,238.8]]],
  [1287763870, [[-663.2,353.9],[-703.8,347.3],[-721.6,335.4],[-741.4,316.5]]],
];
export const EC_RETAINING = [
  [1287763862, [[-656,404.9],[-660.9,396.1]]],
  [1287763863, [[-668.6,393.7],[-678.6,399.4]]],
  [1287763864, [[-651.2,362],[-645,359.2]]],
  [1287763865, [[-663.2,353.9],[-658.9,359.8]]],
];
