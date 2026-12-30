// Ring Road boundary leftovers (run 226 sweep of data/rr/raw/osm.json,
// the RR bake source): the last unbuilt barrier classes from the
// run-222 sweep. Polylines/nodes projected with the RR origin.
// Heights OSM does not carry (wall 2.2 m, chain-link 2.0 m) are
// typical. Reference only — procedural geometry in props.js.

// barrier=wall way 1287589787: 86.7 m north-south boundary wall east
// of the NICE carriageway. [osmId, [[x, z], ...]]
export const RR_WALL = [1287589787, [[-273.1, -376], [-278.8, -330], [-282.1, -289.7]]];
// barrier=fence fence_type=chain_link way 1287589788: 114 m.
export const RR_CHAIN_LINK = [1287589788, [[-319.5, -64.5], [-304.5, -117.9], [-288.3, -164.9], [-285.3, -173.2]]];
// barrier=toll_booth nodes on the two NICE carriageway centrelines
// under baked canopy osm172851181 (113 m), which stood empty. Cabins
// beside each node toward the median, clear of the lanes (clearance
// +1.50 m / +1.78 m), long axis along the road — same treatment as
// the EC NICE tolls (toll.js).
export const RR_TOLLS = [
  { id: 841805687, node: [-364.7, -210.3], cabin: [-355.3, -208.9], rot: 1.42 },
  { id: 1836983127, node: [-307, -200.6], cabin: [-316.4, -202.1], rot: -1.73 },
];
