// RR pitch equipment (run 246 class sweep of data/rr/raw/osm.json
// leisure=pitch + local Esri z19 reference, viewed): the Pase Sports
// Arena soccer pitch (way 1449386785) baked as flat field paint with
// no goals — EC pitches got equipment in run 239, RR never did. The
// striped turf rectangle measures 58.8 x 36.1 m on its OSM polygon,
// long axis 6.8 degrees west of north. Rows follow ec-pitches.js:
// [way, sport, centre, rot, length, width, hoops] — centre/axis/
// length/width measured from the OSM polygon (rot puts frame v along
// the pitch). Goal size is typical small-sided — OSM and imagery do
// not resolve it. Reference only — procedural geometry in props.js.
export const RR_PITCHES = [
  [1449386785, 'football', [-466.5, -206.7], -0.118, 58.8, 36.1, 0],
];
