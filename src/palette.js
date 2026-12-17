// The campus palette, read off Esri imagery and ground photos of PES EC: terracotta render, dry Deccan grass,
// red laterite earth, green algae on the lake, dusty asphalt. Every colour in the world comes from here.
export const PAL = {

  // Ground
  groundBase: '#8b8456',
  groundPatches: ['#a7774e', '#9c8a58', '#76804a', '#b48a5f', '#6f7845'],
  area: {
    urban: '#9e9585', farm: '#958657', bare: '#b4825a', scrub: '#79793f', wood: '#566a35', grass: '#6f8a3c',
    wetland: '#55803c', spoil: '#a3967a', parking: '#8f8a83', field: '#5f8d36', court: '#9d9283', bball: '#ad5a43', water: '#466f52', pool: '#5bb5c9',
    plaza: '#b4605a', pave: '#a59d8f',
  },
  asphalt: '#4d4c4c', campusRoad: '#6b6864', kerb: '#a19a8d', footway: '#b8a98e', dirt: '#b68660', dirtEdge: '#a07450',

  // Buildings
  pes: '#c27b5a', pesShade: '#a96a4e', pesTrim: '#d79c7c', pesLight: '#d3a68b', pesCream: '#ecdfc2',
  glass: '#26303a', glassSky: '#7d93a3', litWindow: '#ffd59a',
  solar: '#2a3546',

  // Trees
  crowns: ['#5f7a35', '#6e8a3c', '#56702f', '#7a8f40', '#64803a'],
  palm: '#5f8a2e', trunk: '#6b5643', palmTrunk: '#8d7a63',

  // Map: in colour (campus buildings terracotta); only the UI chrome around it is monochrome.
  mapLand: '#2a2520', mapRoad: '#6e655a', mapFoot: '#5a5249', mapBuilding: '#4a423a', mapCampusBuilding: '#c4673f', mapCanopy: '#8a5a44', mapEdge: '#c4673f',
  mapArea: { plaza: '#6a3a32', pave: '#3a342e', urban: '#2f2a25', farm: '#353222', bare: '#3d3024', spoil: '#3d3024', scrub: '#2f3522', wood: '#263420', grass: '#2f4424', wetland: '#294a32', parking: '#3a3530', field: '#33532a', court: '#4a3c32', bball: '#5a3428', water: '#244a5a', pool: '#2e6a7a' },
};
