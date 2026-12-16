// Fetch open elevation (AWS Terrain Tiles, Terrarium encoding; SRTM/Copernicus-derived) over BBOX and resample
// it onto a regular grid in local metres -> data/<campus>/raw/terrain.json { x0, z0, step, nx, nz, h[] }.
import { writeFile, mkdir } from 'node:fs/promises';
import { PNG } from 'pngjs';
import { BBOX, UA, project, unproject, RAW } from './config.mjs';

const Z = 15;
const n = 2 ** Z;
const fx = lon => ((lon + 180) / 360) * n;
const fy = lat => {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n;
};

const tiles = new Map();
async function tile(x, y) {
  const k = `${x}/${y}`;
  if (!tiles.has(k)) {
    const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${x}/${y}.png`;
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    tiles.set(k, PNG.sync.read(Buffer.from(await res.arrayBuffer())));
  }
  return tiles.get(k);
}
const elev = (png, px, py) => {
  const i = (py * 256 + px) * 4, d = png.data;
  return d[i] * 256 + d[i + 1] + d[i + 2] / 256 - 32768;
};

// Prefetch every tile we touch.
for (let y = Math.floor(fy(BBOX.north)); y <= Math.floor(fy(BBOX.south)); y++)
  for (let x = Math.floor(fx(BBOX.west)); x <= Math.floor(fx(BBOX.east)); x++) await tile(x, y);

async function sample(lat, lon) {
  // Bilinear in tile pixel space (pixel centres at +0.5).
  const gx = fx(lon) * 256 - 0.5, gy = fy(lat) * 256 - 0.5;
  const ix = Math.floor(gx), iy = Math.floor(gy), u = gx - ix, v = gy - iy;
  const at = async (px, py) => elev(await tile(Math.floor(px / 256), Math.floor(py / 256)), ((px % 256) + 256) % 256, ((py % 256) + 256) % 256);
  const a = await at(ix, iy), b = await at(ix + 1, iy), c = await at(ix, iy + 1), d = await at(ix + 1, iy + 1);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

const [xa, za] = project(BBOX.north, BBOX.west);
const [xb, zb] = project(BBOX.south, BBOX.east);
const step = 8;
const x0 = Math.floor(xa / step) * step, z0 = Math.floor(za / step) * step;
const nx = Math.ceil((xb - x0) / step) + 1, nz = Math.ceil((zb - z0) / step) + 1;
const h = [];
for (let j = 0; j < nz; j++)
  for (let i = 0; i < nx; i++) {
    const [lat, lon] = unproject(x0 + i * step, z0 + j * step);
    h.push(await sample(lat, lon));
  }
const min = Math.min(...h), max = Math.max(...h);
await mkdir(RAW, { recursive: true });
await writeFile(`${RAW}/terrain.json`, JSON.stringify({ x0, z0, step, nx, nz, h: h.map(v => Math.round(v * 100) / 100) }));
console.log(`terrain ${nx}x${nz} @${step} m, elevation ${min.toFixed(1)}..${max.toFixed(1)} m, ${tiles.size} tiles`);
