// Capture Google Earth 3D reference views of the campus (reference only; written to data/<campus>/raw/ref/earth/, git-ignored).
//   node tools/earth-refs.mjs [name ...]      default: every view below
// Views are given in local metres (target x, z), heading (deg, direction the camera looks), tilt (deg from straight
// down) and range (m from camera to target).
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { unproject, RAW } from './config.mjs';

export const VIEWS = {
  overview: [40, -60, 200, 55, 950],
  'main-ne': [0, -5, 225, 60, 230], 'main-se': [-10, 10, 315, 60, 230], 'main-sw': [-25, 10, 45, 60, 230], 'main-nw': [-25, -10, 135, 60, 230],
  'main-court': [-10, -8, 200, 35, 140],
  'main-south-ground': [-15, 45, 0, 80, 70], 'main-east-ground': [40, -15, 250, 80, 70], 'main-arc-ground': [35, -40, 215, 78, 60],
  'main-north-ground': [-20, -55, 180, 80, 70], 'main-west-ground': [-95, 0, 90, 80, 70],
  'pixel-park': [32, -100, 200, 60, 200], 'pixel-park-n': [32, -100, 20, 60, 200], 'pixel-ground': [45, -62, 300, 78, 70],
  'mrd': [180, -245, 200, 60, 220], 'mrd-n': [180, -245, 20, 60, 220],
  'hospital': [190, -135, 225, 55, 380], 'hospital-e': [190, -135, 300, 55, 380],
  'hostel': [95, -275, 160, 62, 170],
  'parking': [83, 0, 270, 60, 180], 'parking-ground': [75, 40, 340, 80, 70],
  'canteen': [75, 90, 0, 65, 120], 'cricket': [-20, 165, 30, 55, 320], 'cricket-ground': [-20, 95, 180, 82, 60],
  'entrance': [-110, 270, 45, 65, 200], 'entrance-ground': [-150, 300, 45, 82, 70],
  'buses': [20, -55, 90, 72, 120], 'east-lot': [300, -120, 200, 55, 300],
};

const want = process.argv.slice(2);
const list = Object.entries(VIEWS).filter(([n]) => !want.length || want.includes(n));
await mkdir(`${RAW}/ref/earth`, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
for (const [name, [x, z, hd, tilt, range]] of list) {
  const [lat, lon] = unproject(x, z);
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, locale: 'en-US' });
  try {
    await page.goto(`https://earth.google.com/web/@${lat.toFixed(6)},${lon.toFixed(6)},905a,${range}d,35y,${hd}h,${tilt}t,0r`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
    await page.waitForTimeout(22_000);
    await page.keyboard.press('Escape'); // dismiss the "new from Google Earth" card
    await page.mouse.click(1003, 259).catch(() => {});
    await page.waitForTimeout(10_000);
    await page.screenshot({ path: `${RAW}/ref/earth/${name}.png`, clip: { x: 0, y: 90, width: 1600, height: 870 } });
    console.log(`ok ${name}`);
  } catch (e) { console.log(`fail ${name}: ${e.message.split('\n')[0]}`); }
  await page.close();
}
await browser.close();
