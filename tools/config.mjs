// Shared constants for the data pipeline. Everything the game knows about where the campus is lives here.

// Campus boundary in OSM: way 359626598 "PESU Electronic City Campus".
export const CAMPUS_WAY = 359626598;

// Area we bake: the campus, Beratena Agrahara and Electronic City metro stations,
// the NEXA showroom and the lane behind it to the lake, plus a margin.
export const BBOX = { south: 12.8540, west: 77.6550, north: 12.8682, east: 77.6716 };

// Local origin (0, 0, 0): in front of the main block. +x east, +z south, y up, metres.
export const ORIGIN = { lat: 12.86161, lon: 77.66454 };

export const OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

export const UA = 'pes-ec-simulator-data/0.1';

// Equirectangular projection around ORIGIN is accurate to millimetres over a 1 km campus.
const R = 6378137;
const cosLat = Math.cos((ORIGIN.lat * Math.PI) / 180);
export function project(lat, lon) {
  const x = ((lon - ORIGIN.lon) * Math.PI / 180) * R * cosLat;
  const z = -((lat - ORIGIN.lat) * Math.PI / 180) * R;
  return [x, z];
}
export function unproject(x, z) {
  const lat = ORIGIN.lat - (z / R) * 180 / Math.PI;
  const lon = ORIGIN.lon + (x / (R * cosLat)) * 180 / Math.PI;
  return [lat, lon];
}
