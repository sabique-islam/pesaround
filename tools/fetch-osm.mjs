// Fetch every map feature in BBOX from Overpass into data/<campus>/raw/osm.json.
// The browser never talks to Overpass; bake.mjs turns this into the game's world pack.
// The query must cover every class the accuracy sweeps read from raw/osm.json
// (power, traffic_calming, public_transport, highway/man_made/historic nodes,
// route relations...): run 256 found the old query never asked for them, so a
// routine re-fetch silently stripped those classes from the sweep source.
import { writeFile, mkdir, readFile } from 'node:fs/promises';
import { BBOX, OVERPASS, UA, RAW } from './config.mjs';

const b = `${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east}`;
const query = `[out:json][timeout:120];
(
  way["building"](${b});
  way["building:part"](${b});
  way["highway"](${b});
  way["landuse"](${b});
  way["leisure"](${b});
  way["natural"](${b});
  way["amenity"](${b});
  way["barrier"](${b});
  way["waterway"](${b});
  way["man_made"](${b});
  way["place"](${b});
  way["railway"](${b});
  way["power"](${b});
  way["traffic_calming"](${b});
  way["public_transport"](${b});
  way["historic"](${b});
  node["natural"="tree"](${b});
  node["amenity"](${b});
  node["entrance"](${b});
  node["barrier"](${b});
  node["leisure"](${b});
  node["shop"](${b});
  node["tourism"](${b});
  node["highway"](${b});
  node["power"](${b});
  node["traffic_calming"](${b});
  node["public_transport"](${b});
  node["man_made"](${b});
  node["historic"](${b});
  node["railway"](${b});
  node["place"](${b});
)->.a;
(
  relation["building"](${b});
  relation["natural"](${b});
  relation["route"](${b});
  relation["public_transport"](${b});
  relation["landuse"](${b});
  relation["leisure"](${b});
  relation["amenity"](${b});
)->.r;
.a out body geom;
.a >;
out skel qt;
.r out body geom;`;

async function tryOnce(url) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'data=' + encodeURIComponent(query),
    signal: AbortSignal.timeout(150_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${res.status} ${text.slice(0, 120)}`);
  return JSON.parse(text);
}

let data;
for (let round = 0; round < 4 && !data; round++) {
  for (const url of OVERPASS) {
    try {
      process.stdout.write(`overpass ${url} ... `);
      data = await tryOnce(url);
      console.log(`ok, ${data.elements.length} elements`);
      break;
    } catch (e) {
      console.log(`failed: ${e.message}`);
    }
  }
  if (!data) await new Promise(r => setTimeout(r, 5000 * 2 ** round));
}
if (!data) throw new Error('All Overpass endpoints failed');

// Guard: never overwrite raw data with a fetch that lost a whole feature
// class the old file had -- that means the query (or the endpoint) broke,
// not that the real place lost every power line overnight.
const CLASSES = ['building', 'highway', 'power', 'traffic_calming', 'public_transport',
  'barrier', 'amenity', 'leisure', 'natural', 'landuse', 'railway', 'man_made',
  'shop', 'tourism', 'entrance', 'place', 'waterway', 'historic', 'route'];
const classCounts = els => Object.fromEntries(CLASSES.map(k =>
  [k, els.filter(e => e.tags?.[k] !== undefined).length]));
try {
  const old = JSON.parse(await readFile(`${RAW}/osm.json`, 'utf8'));
  const before = classCounts(old.elements), after = classCounts(data.elements);
  const lostClasses = CLASSES.filter(k => before[k] >= 10 && after[k] < before[k] / 2);
  if (lostClasses.length) throw new Error(
    `refusing to overwrite ${RAW}/osm.json: fetch lost over half of ${lostClasses.join(', ')} ` +
    `(${lostClasses.map(k => `${k} ${before[k]}->${after[k]}`).join(' ')}); old file kept. ` +
    'The old raw may cover a wider area than BBOX -- widen BBOX or fetch by hand, do not shrink the sweep source.');
  console.log('class counts old->new:', CLASSES.map(k => `${k} ${before[k]}->${after[k]}`).join(', '));
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
}

await mkdir(RAW, { recursive: true });
await writeFile(`${RAW}/osm.json`, JSON.stringify(data));
console.log(`wrote ${RAW}/osm.json`);