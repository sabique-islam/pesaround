// Beratena Agrahara foot overbridge geometry, measured from OpenStreetMap
// (north tile fetched 2026-12-28 run 171, applied run 176). The real bridge
// is not a straight span: bridge ways 1240101172 + 1240101170 run from the
// west side of Hosur Road north-east, then turn south-east across the
// carriageways to the Hindustan Petroleum side, ~151 m of deck in all.
// Mapped stair flights: east way 1240101169, north way 1240101168.
// Coordinates are local metres (+x east, +z south, origin at PES main block).
export const FOB_PATH = [
  [-676.35, -196.94],
  [-676.27, -173.25],
  [-665.78, -154.49],
  [-645.29, -127.04],
  [-588.13, -171.58],
];
// Electronic City B footway bridge (run 177): station-local coords
// (x along station axis, z across). Deck polyline from OSM bridge ways
// 1422247351 + 1419994036; east landing world (-40,653), B lift/entrance
// node 13048471371 (-40.2,652.7), steps way 1419994035 down to foot
// world (-36,659). Run 172 had lift/foot ~3.4 m SE of real, foot on the
// tertiary_link centreline.
export const EC_FOB = {
  deck: [[68.5, 2], [76.7, 2.2], [96.9, -6.4], [108.9, -2.1]],
  lift: [108.9, -2.4],
  foot: [116.1, -1.3],
};

// [label, deck end, ground foot] for each mapped stair flight.
export const FOB_STAIRS = [
  ['east', [-588.13, -171.58], [-576.48, -180.68]],
  ['north', [-645.29, -127.04], [-639.12, -118.43]],
];
