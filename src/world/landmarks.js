// Landmark leftovers measured from OpenStreetMap (run-171 tiles,
// discrepancy sheet run 220): the only in-bounds water tower, the five
// playgrounds that baked as bare grass, the metal fence along the
// trunk verge south-east of Electronic City station, and the two
// campus parking entrances. Reference only — procedural geometry in
// props.js, no imported assets. Equipment layout inside each
// playground polygon is authored, except the fifth playground where
// OSM carries playground=slide/seesaw nodes (run 305: slide anchor on
// node 13072783976, seesaw on 13072783975, swings moved off the real
// slide spot); anchors are probed inside the measured polygon.

// man_made=water_tower way 344999434: 20-gon footprint 7.5x7.5 m at
// (-829.2, 739.9), road clearance +40.5 m. No height tag in OSM:
// tank on columns at ~18 m is standard size, typical not measured.
export const EC_WATER_TOWER = { id: 344999434, at: [-829.2, 739.9], r: 3.75, h: 18 };

// leisure=playground ways in bounds (a sixth at x -1215 is outside).
// at = polygon centroid, rot aligns the kit with the longest edge,
// kit = [u, v] anchors in frame() space for slide, swings, seesaw,
// roundabout, climber — every anchor inside the measured polygon.
export const EC_PLAYGROUNDS = [
  { id: 1150351162, at: [208.3, -541.2], rot: -0.387,
    pts: [[200.4, -554.3], [223.0, -545.1], [214.2, -527.4], [194.6, -537.8]],
    kit: [[-5.6, -3.5], [4.9, -4.2], [0, 4.2], [-4.9, 4.2], [5.6, 3.5]] },
  { id: 1327760568, at: [-474.4, -693.3], rot: 2.412,
    pts: [[-471.8, -662.4], [-508.0, -694.8], [-483.9, -724.5], [-478.1, -720.5],
      [-475.0, -717.8], [-468.8, -713.8], [-464.0, -711.3], [-458.0, -709.7],
      [-454.0, -708.6], [-444.8, -708.9], [-446.8, -697.5], [-448.5, -688.6],
      [-450.4, -683.1], [-453.2, -678.0], [-458.0, -671.4], [-462.6, -666.1], [-465.9, -661.0]],
    kit: [[-5.6, -3.5], [4.9, -4.2], [0, 4.2], [-4.9, 4.2], [5.6, 3.5]] },
  { id: 1433506084, at: [-866.4, -198.4], rot: 3.121,
    pts: [[-874.3, -199.6], [-872.9, -201.6], [-870.8, -202.6], [-869.1, -204.8],
      [-866.7, -205.4], [-863.5, -204.7], [-861.5, -201.6], [-860.0, -198.6],
      [-859.3, -196.6], [-859.8, -193.8], [-862.5, -192.1], [-867.3, -192.2],
      [-870.8, -194.6], [-874.0, -198.0]],
    kit: [[-4.8, -3.0], [4.2, -3.6], [0, 3.6], [-4.2, 3.6], [4.8, 3.0]] },
  { id: 1433506088, at: [-914.3, -268.5], rot: -1.299,
    pts: [[-919.5, -273.8], [-912.8, -275.6], [-909.2, -262.7], [-914.7, -261.2],
      [-915.4, -263.8], [-916.6, -263.4]],
    kit: [[-4.0, -2.5], [3.5, -3.0], [0, 3.0], [-3.5, 3.0], [4.0, 2.5]] },
  { id: 1422502690, at: [-267.9, 686.6], rot: -3.113,
    pts: [[-277.5, 694.9], [-278.6, 668.1], [-268.5, 680.3], [-246.0, 694.0]],
    // Slide/seesaw anchors are the OSM equipment nodes (run 305);
    // swings take the old generic slide anchor, clear of the seesaw.
    kit: [[3.92, -2.18], [-4.6, -2.5], [-0.81, -2.0], [-3.5, 3.0], [4.0, 2.5]] },
];

// barrier=fence/material=metal way 1287599708: ~140 m along the trunk
// verge (vertex road clearance -1.2..+0.6 m, posts clear()-nudged).
// The last vertex sits past the baked south bound; built whole.
export const EC_FENCE = {
  id: 1287599708,
  pts: [[114.0, 771.5], [133.1, 795.8], [139.0, 802.0], [168.0, 828.6], [177.3, 841.3], [196.2, 876.2]],
};

// amenity=parking_entrance nodes 5071611839 / 12153126731: vertices of
// the private oneway parking_aisle (way 520321688) south-east of PES
// Main Block, already baked as a service road. The entrance is the
// aisle mouth — recorded here so the class is closed, no geometry.
export const EC_PARKING_ENTRANCES = [[69.4, 68.4], [72.9, 75.4]];
