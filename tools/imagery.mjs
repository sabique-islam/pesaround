// Pixel access to the local Esri World Imagery reference tiles (data/<campus>/raw/imagery/<z>/), in local metres.
// Used at bake time only, to derive roof colours and tree positions. No imagery is written into the game.
import { readFileSync, existsSync } from 'node:fs';
import jpeg from 'jpeg-js';
import { unproject, RAW } from './config.mjs';

export function openImagery(z = 19) {
  const dir = `${RAW}/imagery/${z}`;
  if (!existsSync(`${dir}/index.json`)) return null;
  const idx = JSON.parse(readFileSync(`${dir}/index.json`, 'utf8'));
  const cache = new Map();
  const tile = (x, y) => {
    const k = x * 1e7 + y;
    if (!cache.has(k)) {
      const f = `${dir}/${x}_${y}.jpg`;
      cache.set(k, existsSync(f) ? jpeg.decode(readFileSync(f), { useTArray: true }) : null);
    }
    return cache.get(k);
  };
  const n = 2 ** z * 256;
  // Ground resolution in metres per pixel at this latitude.
  const [lat0] = unproject(0, 0);
  const mpp = (40075016.686 * Math.cos((lat0 * Math.PI) / 180)) / n;
  /** RGB at local metres (x, z), or null outside the downloaded tiles. */
  function rgb(x, zz) {
    const [lat, lon] = unproject(x, zz);
    const px = ((lon + 180) / 360) * n;
    const r = (lat * Math.PI) / 180;
    const py = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n;
    const tx = Math.floor(px / 256), ty = Math.floor(py / 256);
    const t = tile(tx, ty);
    if (!t) return null;
    const i = (Math.floor(py - ty * 256) * t.width + Math.floor(px - tx * 256)) * 4;
    return [t.data[i], t.data[i + 1], t.data[i + 2]];
  }
  return { rgb, mpp, idx };
}
