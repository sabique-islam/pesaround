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
// [label, deck end, ground foot] for each mapped stair flight.
export const FOB_STAIRS = [
  ['east', [-588.13, -171.58], [-576.48, -180.68]],
  ['north', [-645.29, -127.04], [-639.12, -118.43]],
];
