// EC pitch equipment (run 239 sweep of data/ec/raw/osm.json
// leisure=pitch + local Esri z19 reference tiles, viewed as crops):
// of 11 pitches, campus cricket/basketball were already built, the
// badminton polygon is car parking in imagery (OSM/imagery disagree,
// nothing built on a guess), the Sobha volleyball net axis is not
// settleable, and the Sobha basketball court sits mostly south of
// the baked bound. These five baked as flat court colour with no
// equipment: two tennis courts (net line visible in imagery on
// both), two single-hoop basketball courts (Keerthi tagged hoops=1;
// Salarpuria is half-court size 13.4 x 11.9 m) and the FootLife
// football turf. Rows: [way, sport, centre, rot, length, width,
// hoops] — centre/axis/length/width measured from the OSM polygon
// (axis = longest edge, rot puts frame v along the court).
// Equipment sizes and the hoop end are typical — OSM and imagery do
// not resolve them. Reference only — procedural geometry in props.js.
export const EC_PITCHES = [
  [236976151, 'tennis', [-803.0, -186.4], -2.450, 24.4, 10.7, 0],
  [1327760574, 'tennis', [-388.4, -283.3], 0.057, 32.0, 20.7, 0],
  [1101688820, 'basketball', [-830.5, -184.7], -0.176, 13.4, 11.9, 1],
  [1434903999, 'basketball', [-390.1, -256.0], 1.611, 19.8, 18.3, 1],
  [1559139787, 'football', [-272.4, -145.7], -0.156, 31.3, 16.6, 0],
];
