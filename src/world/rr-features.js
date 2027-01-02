// Ring Road campus features (run 225 sweep of data/rr/raw/osm.json, the
// RR bake source): the fountains, PES Globe, mural walls, park gazebos
// and the big open shelter stood as nothing. Polygons/nodes projected
// with the RR origin. Motorcycle parking already bakes to parking
// areas and the pitches to field/court areas, so they are not here.
// Sizes OSM does not carry (rim height, globe diameter, mural wall,
// gazebo, shelter roof height) are typical. Reference only —
// procedural geometry in props.js.

// amenity=fountain ways: [osmId, [[x, z], ...]] basin outlines.
export const RR_FOUNTAINS = [
  [691142527, [[80.1, -48.5], [80, -51.4], [81.2, -53.9], [83.3, -54.5], [84, -54.9], [85.3, -55.8], [85.9, -57.5], [85.9, -60], [86, -62.2], [87.6, -62.6], [89.4, -62.8], [90.9, -61.5], [90.7, -59.9], [90.3, -58.7], [88.5, -57.2], [87.3, -56.3], [86, -54.2], [85.8, -51.7], [86.9, -51.1], [88.6, -51.6], [91, -51.3], [91, -48.8], [89.1, -47.8], [87.6, -46.9], [84.6, -45.1], [83.8, -44.7], [81.2, -46.4]]],
  [691144638, [[11.7, 111.5], [14.5, 111.4], [14.6, 114.3], [11.8, 114.4]]],
];
// amenity=fountain node 4243885680 "Pi R Cube".
export const RR_PI_R_CUBE = [4.6, 124.7];
// tourism=artwork sculpture node 4243928006 "PES Globe".
export const RR_GLOBE = [95.8, -48.9];
// tourism=artwork mural nodes: [osmId, x, z, rot] — freestanding mural
// walls beside east-west footways (8.7 m / 10.3 m from the nearest
// building), rot faces the footway: Wall Art 1 north of its footway
// faces south, Wall Art 2 south of its footway faces north.
export const RR_MURALS = [
  [6484979982, 108.8, 83.6, 0.09],
  [6484979983, 199.4, -36.2, Math.PI - 0.07],
];
// amenity=shelter shelter_type=gazebo nodes, Vidyanagara Park.
export const RR_GAZEBOS = [
  [11969539775, 555.4, -80.5],
  [11969539776, 538.8, -19.7],
];
// amenity=shelter building=yes way 691137802: 24.6 x 24.5 m open
// shelter the bake never emitted as a building.
export const RR_SHELTER = [[-55.4, 82.2], [-30.9, 81], [-30.8, 101], [-54.6, 105.5], [-54.7, 101.9]];
// Run 299 leftovers, same sweep: the only amenity=bench node in the
// RR bounds (4243886023, west of the small fountain basin, facing
// the Pi R Cube) and the only amenity=toilets node (11279447635,
// Vidyanagara Park south end, footway 6.2 m south so the entrance
// faces south). OSM carries no orientation or size for either; the
// bench facing and the toilet block's 4.8 x 2.6 m footprint are
// authored typicals, the positions are the nodes.
export const RR_BENCH = [4243886023, -2.4, 111.0, 0.47];
export const RR_TOILETS = [11279447635, 537.2, 95.0, 0];
