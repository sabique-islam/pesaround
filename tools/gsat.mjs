// Google Maps satellite reference with the local-metre grid drawn over it (reference only, git-ignored output).
//   node tools/gsat.mjs <x,z centre in local metres> <zoom> <name>
// The map centre is the requested point; metres per pixel = 156543.03 * cos(lat) / 2^zoom.
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { unproject } from './config.mjs';

const [c = '0,0', zArg = '19', name = 'gsat'] = process.argv.slice(2);
const [cx, cz] = c.split(',').map(Number), Z = Number(zArg);
const [lat, lon] = unproject(cx, cz);
const W = 1600, H = 1000, mpp = (156543.03 * Math.cos((lat * Math.PI) / 180)) / 2 ** Z;
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H }, locale: 'en-US' });
await page.goto(`https://www.google.com/maps/@${lat.toFixed(7)},${lon.toFixed(7)},${Z}z/data=!3m1!1e3?hl=en`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(14000);
await page.evaluate(({ W, H, mpp, cx, cz }) => {
  for (const sel of ['#omnibox-container', '.app-viewcard-strip', '.scene-footer-container', '#minimap', '.widget-scene-controls', '[role=navigation]', '#runway-expand-button', '.Hk4XGb', '.vasquette']) document.querySelectorAll(sel).forEach(e => (e.style.display = 'none'));
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', W); svg.setAttribute('height', H);
  Object.assign(svg.style, { position: 'fixed', left: 0, top: 0, zIndex: 99999, pointerEvents: 'none', fontFamily: 'sans-serif' });
  const x0 = cx - (W / 2) * mpp, z0 = cz - (H / 2) * mpp;
  const add = (tag, attrs, text) => { const e = document.createElementNS(ns, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text) e.textContent = text; svg.appendChild(e); };
  for (let x = Math.ceil(x0 / 10) * 10; x < x0 + W * mpp; x += 10) { const px = (x - x0) / mpp, major = x % 50 === 0; add('line', { x1: px, y1: 0, x2: px, y2: H, stroke: '#fff', 'stroke-opacity': major ? 0.6 : 0.2, 'stroke-width': major ? 1.2 : 0.6 }); if (major) add('text', { x: px + 2, y: 12, fill: '#0ff', 'font-size': 11 }, String(x)); }
  for (let z = Math.ceil(z0 / 10) * 10; z < z0 + H * mpp; z += 10) { const py = (z - z0) / mpp, major = z % 50 === 0; add('line', { x1: 0, y1: py, x2: W, y2: py, stroke: '#fff', 'stroke-opacity': major ? 0.6 : 0.2, 'stroke-width': major ? 1.2 : 0.6 }); if (major) add('text', { x: 2, y: py - 2, fill: '#0ff', 'font-size': 11 }, String(z)); }
  document.body.appendChild(svg);
}, { W, H, mpp, cx, cz });
await page.waitForTimeout(500);
await mkdir('data/raw/ref', { recursive: true });
await page.screenshot({ path: `data/raw/ref/${name}.png` });
console.log(`data/raw/ref/${name}.png  ${mpp.toFixed(3)} m/px  x ${(cx - (W / 2) * mpp).toFixed(0)}..${(cx + (W / 2) * mpp).toFixed(0)}  z ${(cz - (H / 2) * mpp).toFixed(0)}..${(cz + (H / 2) * mpp).toFixed(0)}`);
await browser.close();
