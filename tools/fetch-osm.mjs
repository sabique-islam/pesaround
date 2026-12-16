// Fetch every map feature in BBOX from Overpass into data/<campus>/raw/osm.json.
// The browser never talks to Overpass; bake.mjs turns this into the game's world pack.
import { writeFile, mkdir } from 'node:fs/promises';
import { BBOX, OVERPASS, UA, RAW } from './config.mjs';

const b = `${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east}`;
const query = `[out:json][timeout:120];
(
  way["building"](${b});
  relation["building"](${b});
  way["building:part"](${b});
  way["highway"](${b});
  way["landuse"](${b});
  way["leisure"](${b});
  way["natural"](${b});
  relation["natural"](${b});
  way["amenity"](${b});
  way["barrier"](${b});
  way["waterway"](${b});
  way["man_made"](${b});
  way["place"](${b});
  way["railway"](${b});
  node["natural"="tree"](${b});
  node["amenity"](${b});
  node["entrance"](${b});
  node["barrier"](${b});
  node["leisure"](${b});
  node["shop"](${b});
  node["tourism"](${b});
);
out body geom;
>;
out skel qt;`;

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

await mkdir(RAW, { recursive: true });
await writeFile(`${RAW}/osm.json`, JSON.stringify(data));
console.log(`wrote ${RAW}/osm.json`);
