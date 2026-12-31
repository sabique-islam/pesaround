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

// Electronic City station east footbridge (run 234): OSM footway bridge
// way 1240101176 (bridge=yes, layer=1) runs 73.7 m from the station B
// bridge's west node (-63.7,630.8) north-east across the Hosur Road /
// Hewlett Packard Avenue junction to (-7.7,582.9), where steps way
// 1240101173 descends to the east footway at (-23.0,565.0). The deck
// sits at concourse level like the B bridge it joins: station baseY
// (terrain at slab centre (-112,570.5) = 7.96) + 8.05 = 16.0.
export const EC_EAST_FOB = {
  deck: [[-7.69, 582.93], [-63.74, 630.77]],
  steps: [[-22.98, 565.03], [-7.69, 582.93]],
  deckY: 16.0,
};

// Covered footbridge over the Hosur Road motorway link by the Electronic
// City PESIT College bus stop (run 241): OSM bridge way 1287929296
// (covered=yes, layer=1) runs 11.6 m east-west at z 270 across the 7 m
// link at x -357; mapped covered stair flights descend south both ends
// (east way 1287929295, 11.2 m to (-351.6,258.9); west way 1287929297,
// 17.1 m to (-362.9,253.2)), handrails tagged. Run 243 imagery: the
// west flight roof band sits x~-364.5..-362 (centre ~-363.2, ~2.3 m
// wide), 0.7-1.4 m west of the OSM steps line, which lies on the
// nominal w7 link edge — so the built west foot shifts to the roof
// centre line (-363.8,253.2) and treads take the measured 2.0 m.
// Deck roof measures ~2.7 m. It baked as flat
// footway/steps paint — the last unbuilt footway bridge in the EC bounds.
// Deck height is the typical 5.6 m over the link (OSM has no height tag;
// satellite reference fetch failed this run, so no second source).
export const LINK_FOB = {
  deck: [[-350.08, 269.99], [-361.66, 270.22]],
  eastFoot: [-351.55, 258.86],
  westFoot: [-363.8, 253.19],
  stairW: 2.0,
  covered: true,
};
