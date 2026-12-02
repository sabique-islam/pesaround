// Reference sheet: stitch the Esri imagery tiles and draw OSM footprints, paths, labels and a local-metre grid
// over them, then screenshot to data/raw/ref/<name>.png. Reference only (git-ignored), used to check OSM against
// what is really there and to trace what OSM is missing (data/campus.json).
//
//   node tools/mosaic.mjs <zoom> <x0,z0,x1,z1 in local metres> <name> [--plain] [--grid] [--world]
//   --plain  imagery only        --grid  10 m / 50 m grid with labels
//   --world  also draw the baked world (public/data/world.json) footprints in cyan
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { project, unproject } from './config.mjs';

const args = process.argv.slice(2);
const flags = new Set(args.filter(a => a.startsWith('--')));
const [zArg = '19', boxArg = '-400,-400,400,400', name = 'ref'] = args.filter(a => !a.startsWith('--'));
const Z = Number(zArg);
const [lx0, lz0, lx1, lz1] = boxArg.split(',').map(Number);
const idx = JSON.parse(await readFile(`data/raw/imagery/${Z}/index.json`, 'utf8'));
const osm = JSON.parse(await readFile('data/raw/osm.json', 'utf8'));

const N = 2 ** Z * 256;
const fx = lon => ((lon + 180) / 360) * N;
const fy = lat => { const r = (lat * Math.PI) / 180; return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * N; };
const [north, west] = unproject(lx0, lz0);
const [south, east] = unproject(lx1, lz1);
const ox = fx(west), oy = fy(north);
const W = Math.round(fx(east) - ox), H = Math.round(fy(south) - oy);
// Local metres -> sheet pixels (linear; exact enough over a campus).
const sx = W / (lx1 - lx0), sz = H / (lz1 - lz0);
const P = (x, z) => `${((x - lx0) * sx).toFixed(1)},${((z - lz0) * sz).toFixed(1)}`;
const LL = (lat, lon) => P(...project(lat, lon));

let imgs = '';
for (let y = idx.y0; y <= idx.y1; y++) for (let x = idx.x0; x <= idx.x1; x++) {
  const l = x * 256 - ox, t = y * 256 - oy;
  if (l > W || t > H || l < -256 || t < -256) continue;
  imgs += `<img src="${pathToFileURL(resolve(`data/raw/imagery/${Z}/${x}_${y}.jpg`))}" style="left:${l}px;top:${t}px">`;
}
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
let svg = '';
if (flags.has('--grid')) {
  for (let x = Math.ceil(lx0 / 10) * 10; x <= lx1; x += 10) {
    const major = x % 50 === 0;
    svg += `<line x1="${(x - lx0) * sx}" y1="0" x2="${(x - lx0) * sx}" y2="${H}" stroke="#fff" stroke-opacity="${major ? 0.55 : 0.18}" stroke-width="${major ? 1.2 : 0.6}"/>`;
    if (major) svg += `<text x="${(x - lx0) * sx + 2}" y="12" fill="#0ff" font-size="11">${x}</text>`;
  }
  for (let z = Math.ceil(lz0 / 10) * 10; z <= lz1; z += 10) {
    const major = z % 50 === 0;
    svg += `<line x1="0" y1="${(z - lz0) * sz}" x2="${W}" y2="${(z - lz0) * sz}" stroke="#fff" stroke-opacity="${major ? 0.55 : 0.18}" stroke-width="${major ? 1.2 : 0.6}"/>`;
    if (major) svg += `<text x="2" y="${(z - lz0) * sz - 2}" fill="#0ff" font-size="11">${z}</text>`;
  }
}
if (!flags.has('--plain')) for (const e of osm.elements) {
  if (e.type !== 'way' || !e.geometry || !e.tags) continue;
  const pts = e.geometry.map(p => LL(p.lat, p.lon)).join(' ');
  const t = e.tags;
  if (t.building) svg += `<polygon points="${pts}" fill="none" stroke="#ff3b30" stroke-width="1.5"/>`;
  else if (t.highway) svg += `<polyline points="${pts}" fill="none" stroke="#ffd60a" stroke-width="1.2"/>`;
  else if (t.leisure || t.landuse || t.natural || t.amenity) svg += `<polygon points="${pts}" fill="none" stroke="#30d158" stroke-width="1.2"/>`;
  if (t.building && t.name) {
    const [cx, cy] = LL(e.geometry.reduce((s, p) => s + p.lat, 0) / e.geometry.length, e.geometry.reduce((s, p) => s + p.lon, 0) / e.geometry.length).split(',');
    svg += `<text x="${cx}" y="${cy}" fill="#fff" font-size="11" text-anchor="middle" stroke="#000" stroke-width="3" paint-order="stroke">${esc(t.name)}</text>`;
  }
}
if (flags.has('--world') && existsSync('public/data/world.json')) {
  const world = JSON.parse(await readFile('public/data/world.json', 'utf8'));
  for (const b of world.buildings) svg += `<polygon points="${b.pts.map(([x, z]) => P(x, z)).join(' ')}" fill="none" stroke="#00e5ff" stroke-width="1.5"/>`;
  for (const c of world.canopies) svg += `<polygon points="${c.pts.map(([x, z]) => P(x, z)).join(' ')}" fill="none" stroke="#ff9f0a" stroke-width="1.5"/>`;
  for (const [x, z, r, k] of world.trees) if (x > lx0 && x < lx1 && z > lz0 && z < lz1) svg += `<circle cx="${(x - lx0) * sx}" cy="${(z - lz0) * sz}" r="${r * sx}" fill="none" stroke="${k === 9 ? '#ff2d55' : '#ffe600'}" stroke-width="1"/>`;
}
const html = `<html><body style="margin:0;background:#000"><div style="position:relative;width:${W}px;height:${H}px;overflow:hidden">
<style>img{position:absolute;width:256px;height:256px}</style>${imgs}
<svg width="${W}" height="${H}" style="position:absolute;left:0;top:0" font-family="sans-serif">${svg}</svg></div></body></html>`;

await mkdir('data/raw/ref', { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H } });
const tmp = resolve('data/raw/ref/_mosaic.html');
await writeFile(tmp, html);
await page.goto(pathToFileURL(tmp).href, { waitUntil: 'load' });
const out = `data/raw/ref/${name}.png`;
await page.screenshot({ path: out });
await browser.close();
console.log(`${out} ${W}x${H} (${((lx1 - lx0) / W).toFixed(2)} m/px)`);
