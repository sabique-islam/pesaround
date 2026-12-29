// EC main entrance layout in the gate frame (centre (-218, 305), rot 0.65:
// u along the drive NE, v across it SE). Real carriageways (OSM one-way pair,
// gate nodes (-224.2, 302.9) entry / (-218.9, 310) exit, baked w 6.5):
// entry centre v -5.4, exit centre v +3.4, median strip v -2.15..+0.15.
export const ENTRANCE = {
  gx: -218, gz: 305, rot: 0.65,
  entryV: -5.4, exitV: 3.4, medianV: -1,
  arrowEntryV: -5.4, arrowExitV: 3.4,
  zebraHalf: 6.6, breakerW: 13.2, breakerV: -1,
  cabinU: 13.3, cabinV: -1, cabinDepth: 2.0,
  medianStrip: true, visitorBays: false, medianDashes: false,
};
