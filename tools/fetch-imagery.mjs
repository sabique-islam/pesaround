// Download Esri World Imagery tiles over BBOX into data/<campus>/raw/imagery/ for reference while modelling:
// checking footprints, finding what OSM is missing, sampling roof and ground colours.
// These tiles are reference only. They are git-ignored and never shipped in the game.
import { mkdir, writeFile, access } from 'node:fs/promises';
import { BBOX, UA, RAW } from './config.mjs';

const Z = Number(process.argv[2] ?? 18);
const tx = lon => Math.floor(((lon + 180) / 360) * 2 ** Z);
const ty = lat => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** Z);
};
const x0 = tx(BBOX.west), x1 = tx(BBOX.east), y0 = ty(BBOX.north), y1 = ty(BBOX.south);
const dir = `${RAW}/imagery/${Z}`;
await mkdir(dir, { recursive: true });

const jobs = [];
for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) jobs.push([x, y]);
console.log(`z${Z}: ${x1 - x0 + 1} x ${y1 - y0 + 1} = ${jobs.length} tiles`);

async function get([x, y]) {
  const out = `${dir}/${x}_${y}.jpg`;
  try { await access(out); return; } catch {}
  const url = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${Z}/${y}/${x}`;
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  await writeFile(out, Buffer.from(await res.arrayBuffer()));
}
for (let i = 0; i < jobs.length; i += 6) await Promise.all(jobs.slice(i, i + 6).map(get));
await writeFile(`${dir}/index.json`, JSON.stringify({ z: Z, x0, x1, y0, y1 }));
console.log(`done -> ${dir}`);
