// The campus palette, read off Esri imagery and ground photos of PES EC: terracotta render, dry Deccan grass,
// red laterite earth, green algae on the lake, dusty asphalt. Every colour in the world comes from here.
export const PAL = {

  // Ground
  groundBase: '#8b8456',
  groundPatches: ['#a7774e', '#9c8a58', '#76804a', '#b48a5f', '#6f7845'],
  area: {
    urban: '#9e9585', farm: '#958657', bare: '#b4825a', scrub: '#79793f', wood: '#566a35', grass: '#7a8446',
    wetland: '#55803c', spoil: '#a3967a', parking: '#8f8a83', field: '#888650', court: '#9d9283', bball: '#ad5a43', water: '#466f52', pool: '#3f96ad',
    plaza: '#b4605a', pave: '#a59d8f', tennis: '#425d7a', clay: '#b06a3e', turf: '#55683c', asphalt: '#3f4440', cemetery: '#6d7a4a', religious: '#7d8148', garages: '#948b7c', channel: '#3d4a3a',
  },
  asphalt: '#4d4c4c', concreteRoad: '#8d8a84', campusRoad: '#6b6864', kerb: '#a19a8d', footway: '#b8a98e', dirt: '#b68660', dirtEdge: '#a07450',

  // Buildings
  pes: '#bd7757', pesShade: '#a2644a', pesTrim: '#d19877', pesLight: '#cfa184', pesCream: '#ecdfc2',
  glass: '#2b3742', glassSky: '#8ba3b2', litWindow: '#ffd59a',
  solar: '#2a3546',

  // Trees
  crowns: ['#5c7434', '#687f3a', '#526b2e', '#71853e', '#5f7838'],
  palm: '#5f8a2e', trunk: '#6b5643', palmTrunk: '#8d7a63',

  // Map: in colour (campus buildings terracotta); only the UI chrome around it is monochrome.
  mapLand: '#2a2520', mapRoad: '#6e655a', mapFoot: '#5a5249', mapBuilding: '#4a423a', mapCampusBuilding: '#c4673f', mapCanopy: '#8a5a44', mapEdge: '#c4673f',
  mapArea: { plaza: '#6a3a32', pave: '#3a342e', urban: '#2f2a25', farm: '#353222', bare: '#3d3024', spoil: '#3d3024', scrub: '#2f3522', wood: '#263420', grass: '#2f4424', wetland: '#294a32', parking: '#3a3530', field: '#33532a', court: '#4a3c32', bball: '#5a3428', water: '#244a5a', pool: '#2e6a7a', cemetery: '#2c3a26', religious: '#31402a', garages: '#38322b', channel: '#24382e', tennis: '#24344a', clay: '#5a3822', turf: '#2c4424', asphalt: '#2a2c2a' },
};
