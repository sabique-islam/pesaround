// Snapshot the game from given viewpoints in a headless browser, and report console errors and frame cost.
//   node tools/snap.mjs <name>:<query> [<name>:<query> ...] [--title] [--bench] [--size=1600x900] [--gpu]
//   query: x=..&z=..&yaw=..&pitch=..&dist=..&t=<hour>&q=<quality>   (all optional; default = spawn)
// Screenshots land in shots/<name>.png (git-ignored).
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';

const args = process.argv.slice(2);
const flag = k => args.find(a => a.startsWith(`--${k}`));
const [W, H] = (flag('size')?.split('=')[1] ?? '1600x900').split('x').map(Number);
const shots = args.filter(a => !a.startsWith('--')).map(a => { const i = a.indexOf(':'); return i < 0 ? [a, ''] : [a.slice(0, i), a.slice(i + 1)]; });
if (!shots.length) shots.push(['spawn', '']);

const server = await createServer({ logLevel: 'error', server: { port: 5199, strictPort: false } });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined,
  args: flag('gpu') ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
await mkdir('shots', { recursive: true });
let failed = false;
for (const [name, q] of shots) {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(180_000);
  const errors = [];
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
  const url = `${base}${process.env.SNAP_PAGE ?? ""}?${flag('title') ? '' : 'shot&'}${q}`;
  await page.goto(url);
  try { await page.waitForFunction(() => window.pes?.ready, null, { timeout: 180_000 }); }
  catch { console.log(`${name}: game never became ready`); failed = true; }
  // Let camera smoothing settle, then render a few fixed frames.
  await page.evaluate(() => window.pes?.frames(40));
  await page.waitForTimeout(200);
  // preserveDrawingBuffer is on in shot mode. Reading the canvas avoids a compositor
  // readback that times out under software GL.
  const png = await page.evaluate(() => document.querySelector('canvas').toDataURL('image/png'));
  await writeFile(`shots/${name}.png`, Buffer.from(png.slice(png.indexOf(',') + 1), 'base64'));
  const stats = await page.evaluate(b => (b ? window.pes?.bench(20) : window.pes?.stats()), !!flag('bench'));
  console.log(`${name}: shots/${name}.png ${JSON.stringify(stats)}`);
  const real = errors.filter(e => !/GPU stall|GL Driver Message|swiftshader|Automatic fallback|WebGL warning|toNonIndexed/i.test(e));
  if (real.length) { failed = true; console.log(real.map(e => `  ${e}`).join('\n')); }
  await page.close();
}
await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
