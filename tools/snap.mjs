// Snapshot the game from given viewpoints in a headless browser, and report console errors and frame cost.
//   node tools/snap.mjs <name>:<query> [<name>:<query> ...] [--title] [--bench] [--size=1600x900] [--gpu]
//   query: x=..&z=..&yaw=..&pitch=..&dist=..&t=<hour>&q=<quality>   (all optional; default = spawn)
// Screenshots land in shots/<name>.png (git-ignored).
//
// Cost under SwiftShader, measured run 299: boot to pes.ready ~65-90 s
// per page load, frames are fast, and canvas PNG readback dominates
// (~34 s at 640x360, ~88 s at 960x540). So boot ONCE and teleport
// between viewpoints with pes.tp/cam/time instead of reloading per
// shot; a query carrying anything else (q, ride, cam, creative...)
// still gets its own page load. Budget ~100 s for the first shot at
// 640x360 plus readback per extra shot — multi-shot runs at the
// default size will eat an hour's verification budget.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';

const args = process.argv.slice(2);
const flag = k => args.find(a => a.startsWith(`--${k}`));
const [W, H] = (flag('size')?.split('=')[1] ?? '1600x900').split('x').map(Number);
const shots = args.filter(a => !a.startsWith('--')).map(a => { const i = a.indexOf(':'); return i < 0 ? [a, ''] : [a.slice(0, i), a.slice(i + 1)]; });
if (!shots.length) shots.push(['spawn', '']);

// Viewpoint-only queries can move the player in the booted page.
const viewOnly = q => [...new URLSearchParams(q).keys()]
  .every(k => ['x', 'z', 'yaw', 'pitch', 'dist', 't'].includes(k));

const server = await createServer({ logLevel: 'error', server: { port: 5199, strictPort: false } });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined,
  args: flag('gpu') ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
await mkdir('shots', { recursive: true });
let failed = false;
let page = null, errors = [];
const boot = async q => {
  if (page) await page.close();
  page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(180_000);
  errors = [];
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
  const url = `${base}${process.env.SNAP_PAGE ?? ""}?${flag('title') ? '' : 'shot&'}${q}`;
  await page.goto(url);
  try { await page.waitForFunction(() => window.pes?.ready, null, { timeout: 180_000 }); }
  catch { console.log('game never became ready'); failed = true; }
};
let prevQ = null;
for (const [name, q] of shots) {
  const t0 = Date.now();
  // An empty query means the spawn viewpoint, which a teleport cannot
  // restore after a positioned shot — reload for it.
  const reload = !page || flag('title') || !viewOnly(q) || (!q && prevQ);
  prevQ = q;
  if (reload) await boot(q);
  else {
    const p = new URLSearchParams(q);
    await page.evaluate(([x, z, yaw, pitch, dist, t]) => {
      if (x != null && z != null) window.pes.tp(x, z, yaw ?? undefined);
      window.pes.cam(yaw ?? undefined, pitch ?? undefined, dist ?? undefined);
      if (t != null) window.pes.time(t);
    }, ['x', 'z', 'yaw', 'pitch', 'dist', 't'].map(k => p.has(k) ? Number(p.get(k)) : null));
  }
  // Let camera smoothing settle, then render a few fixed frames.
  await page.evaluate(() => window.pes?.frames(10));
  await page.waitForTimeout(200);
  // preserveDrawingBuffer is on in shot mode. Reading the canvas avoids a compositor
  // readback that times out under software GL.
  const png = await page.evaluate(() => document.querySelector('canvas').toDataURL('image/png'));
  await writeFile(`shots/${name}.png`, Buffer.from(png.slice(png.indexOf(',') + 1), 'base64'));
  const stats = await page.evaluate(b => (b ? window.pes?.bench(20) : window.pes?.stats()), !!flag('bench'));
  console.log(`${name}: shots/${name}.png ${JSON.stringify(stats)} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  // ERR_TUNNEL: the analytics script cannot load from the sandbox —
  // a network artifact, not a game error (run 299).
  const real = errors.filter(e => !/GPU stall|GL Driver Message|swiftshader|Automatic fallback|WebGL warning|toNonIndexed|ERR_TUNNEL/i.test(e));
  if (real.length) { failed = true; console.log(real.map(e => `  ${e}`).join('\n')); }
  errors = [];
}
if (page) await page.close();
await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
