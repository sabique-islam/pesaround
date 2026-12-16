// Ride / drive test: mount a vehicle, hold keys in the deterministic sim, screenshot, report speed and position.
//   node tools/drive-test.mjs <x> <z> <yaw> <name> [keys...]   e.g.  KeyW:3 KeyW+KeyD:2
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';
const [x, z, yaw, name, ...steps] = process.argv.slice(2);
const server = await createServer({ logLevel: 'error', server: { port: 5197 } }); await server.listen();
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.setDefaultTimeout(180_000);
const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
await page.goto(`${server.resolvedUrls.local[0]}?shot&t=10&x=${x}&z=${z}&yaw=${yaw}`);
await page.waitForFunction(() => window.pes?.ready, null, { timeout: 120000 });
const rode = await page.evaluate(() => window.pes.ride());
console.log('mounted:', rode, await page.evaluate(() => window.pes.player.vehicle?.m.name));
for (const s of steps) {
  const [keys, secs] = s.split(':');
  await page.evaluate(([k, t]) => { const P = window.pes.player; k.split('+').forEach(c => P.keys.add(c)); window.pes.sim(+t); P.keys.clear(); }, [keys, secs]);
  const st = await page.evaluate(() => { const v = window.pes.player.vehicle; return v ? { kmh: Math.round(v.v * 3.6), x: +v.x.toFixed(1), z: +v.z.toFixed(1), lean: +v.lean.toFixed(2) } : null; });
  console.log(s, JSON.stringify(st));
}
await page.evaluate(() => window.pes.frames(30));
const png = await page.evaluate(() => document.querySelector('canvas').toDataURL('image/png'));
await writeFile(`shots/${name}.png`, Buffer.from(png.slice(png.indexOf(',') + 1), 'base64'));
console.log(errors.length ? 'errors: ' + errors.join(' | ') : 'no errors');
await browser.close(); await server.close();
