// Electronic City traffic calming (run 232 sweep of data/ec/raw/osm.json,
// the EC bake source): 18 of the 23 traffic_calming nodes sit inside
// the baked bounds and stood as nothing — 7 rumble strips and a speed
// table on the Hosur Road trunk, a bump on the tertiary link by
// Beratena Agrahara, 9 humps on the NICE motorway and its link. The
// other 5 nodes are outside the bounds; the 5 traffic_calming ways
// are road segments duplicating the hump nodes, so no separate
// geometry. [osmId, kind, x, z, tx, tz, carriageway width]: position
// projected with the EC origin, tangent and width from the nearest
// baked carriageway (every node 0.00-0.41 m from its centreline).
// Heights typical (OSM has none). Reference only — procedural
// geometry in props.js, drive-over like the roads.js breakers.
export const EC_CALMING = [
  [265508857, 'rumble_strip', -316.4, 422, -0.99, 0.15, 7.6],
  [265517131, 'rumble_strip', -306.7, 266.9, -0.61, -0.79, 8.5],
  [11665582365, 'table', -265.4, 290.2, 0.61, 0.79, 8.5],
  [11941563823, 'rumble_strip', -75.1, 535.7, 0.61, 0.79, 8.5],
  [11941563824, 'rumble_strip', -54.3, 562.6, 0.61, 0.79, 8.5],
  [11941563850, 'rumble_strip', 78.6, 765.6, -0.61, -0.79, 8.5],
  [11942768960, 'bump', -263.6, 276.4, 0.61, 0.79, 7.6],
  [11942768961, 'rumble_strip', -288.5, 290.4, -0.61, -0.79, 8.5],
  [11942790497, 'rumble_strip', -116.6, 482.1, 0.61, 0.79, 8.5],
  [11942790520, 'hump', -124.3, 365.9, 0.97, -0.26, 7.6],
  [11942790635, 'hump', -780.9, 355.4, -0.97, -0.23, 12],
  [11942790645, 'hump', -904.8, 325.1, -0.95, -0.31, 12],
  [11942790646, 'hump', -972.8, 298.5, -0.9, -0.44, 8.5],
  [11942790647, 'hump', -983.5, 293.3, -0.9, -0.44, 8.5],
  [11942790648, 'hump', -916.8, 321.2, -0.95, -0.31, 12],
  [11942790655, 'hump', -953.3, 245.9, 0.99, 0.17, 8.5],
  [11942790656, 'hump', -839.6, 277.2, 0.9, 0.45, 8.5],
  [11942790657, 'hump', -795.8, 299, 0.9, 0.45, 8.5],
];
