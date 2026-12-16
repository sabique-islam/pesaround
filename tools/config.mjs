// Shared constants for the data pipeline. Each campus keeps its own data under data/<campus>/:
// config.json (where it is), campus.json (hand knowledge), raw/ (fetched OSM + terrain), and bakes to
// public/data/<campus>/world.json. Pick the campus with --campus=<id> or PES_CAMPUS=<id>; the default is ec.
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const arg = process.argv.find(a => a.startsWith('--campus='));
export const CAMPUS = (arg ? arg.slice('--campus='.length) : process.env.PES_CAMPUS) || 'ec';

/** Every campus that has a data folder with a config.json. */
export const CAMPUSES = readdirSync('data', { withFileTypes: true })
  .filter(d => d.isDirectory() && existsSync(`data/${d.name}/config.json`)).map(d => d.name).sort();
if (!CAMPUSES.includes(CAMPUS)) throw new Error(`unknown campus "${CAMPUS}" (have: ${CAMPUSES.join(', ')})`);

const cfg = JSON.parse(readFileSync(`data/${CAMPUS}/config.json`, 'utf8'));

/** Folders and files of the selected campus. */
export const DATA = `data/${CAMPUS}`;
export const RAW = `${DATA}/raw`;
export const OUT_DIR = `public/data/${CAMPUS}`;
export const WORLD = `${OUT_DIR}/world.json`;

// Campus boundary in OSM (a closed way), the area we bake, and the local origin (0, 0, 0).
export const CAMPUS_WAY = cfg.campusWay;
export const BBOX = cfg.bbox;
export const ORIGIN = cfg.origin;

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
