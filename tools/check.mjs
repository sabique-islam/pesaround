// Headless boot check: start the game, fail on any console error, then walk, collide, enter a building, ride a bike
// and drive a car, asserting the basics hold. Frames are stepped on demand (?step) so slow software GL is fine.
//   node tools/check.mjs [--dist] [--gpu]     --dist checks the production build in dist/ instead of the dev server
import { createServer, preview } from 'vite';
import { chromium } from 'playwright';

const useDist = process.argv.includes('--dist');
const gpu = process.argv.includes('--gpu');
const server = useDist ? await preview({ preview: { port: 5198 }, logLevel: 'error' }) : await createServer({ logLevel: 'error', server: { port: 5198 } });
if (!useDist) await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ args: gpu ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push(e.message));

const fails = [];
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fails.push(msg); };
const t0 = Date.now();
await page.goto(`${base}?q=low&step`);
await page.waitForFunction(() => window.pes?.ready, null, { timeout: 600_000 });
check(true, `game boots (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
await page.waitForFunction(() => !document.getElementById('loader'), null, { timeout: 10_000 }).catch(() => {});
check(await page.locator('#menu').isVisible(), 'title menu is visible after the loader');
check((await page.evaluate(() => window.pes.world.v)) >= 2, 'world pack is v2 (interiors, vehicles, crowd)');
const clockOk = await page.evaluate(() => { const d = new Date(); return Math.abs(window.pes.hourNow() - (d.getHours() + d.getMinutes() / 60)) < 0.05; });
check(clockOk, 'time of day follows the local clock');
await page.click('[data-act=play]');
await page.evaluate(() => window.pes.frames(2, true));
check(await page.locator('#hud').isVisible(), 'HUD shows after "Walk the campus"');

const pos = () => page.evaluate(() => { const p = window.pes.player.pos; return { x: p.x, y: p.y, z: p.z }; });
const hold = async (keys, secs) => page.evaluate(([k, t]) => { const P = window.pes.player; k.forEach(c => P.keys.add(c)); window.pes.sim(t); P.keys.clear(); window.pes.sim(0.3); }, [keys, secs]);

const p0 = await pos();
await hold(['KeyW'], 1.5);
const p1 = await pos();
check(Math.hypot(p1.x - p0.x, p1.z - p0.z) > 1, `W moves the student (${Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(1)} m)`);

// Camera follow: strafe right for a while; the camera should swing round behind the new heading.
await page.evaluate(() => window.pes.tp(-20, 140, 0)); // open outfield, nothing to bump into
const yaw0 = await page.evaluate(() => window.pes.player.yaw);
await page.evaluate(() => { window.pes.player.lastLook = -10; });
await hold(['KeyW', 'KeyD'], 1.5);
await hold(['KeyW'], 3);
const follow = await page.evaluate(() => { const P = window.pes.player; let d = (P.facing + Math.PI) - P.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); return { turned: P.yaw, behind: Math.abs(d) }; });
check(Math.abs(follow.turned - yaw0) > 0.5 && follow.behind < 0.25, `camera swings behind while walking (off by ${follow.behind.toFixed(2)} rad)`);

// Walls: run east into the main block's east wing from outside, away from any door.
await page.evaluate(() => window.pes.tp(42, 10, Math.PI / 2));
await page.evaluate(() => { window.pes.player.yaw = Math.PI / 2; window.pes.player.lastLook = 1e9; });
await hold(['ShiftLeft', 'KeyW'], 3);
const p2 = await pos();
check(p2.x > 29.6, `walls stop the student (x=${p2.x.toFixed(1)})`);

// Interior: walk in through the library's west door and stand on its floor.
await page.evaluate(() => window.pes.tp(-86, 0, -Math.PI / 2));
await page.evaluate(() => { window.pes.player.yaw = -Math.PI / 2; window.pes.player.lastLook = 1e9; });
await hold(['KeyW'], 4);
const p3 = await pos();
check(p3.x > -80 && p3.x < -57, `walks in through the library door (x=${p3.x.toFixed(1)})`);
const floorY = await page.evaluate(p => window.pes.spatial.groundAt(p.x, p.z, p.y), p3);
check(Math.abs(p3.y - floorY) < 0.05 && floorY > -0.5, `stands on the library floor (y=${p3.y.toFixed(2)})`);
await page.evaluate(() => window.pes.frames(30, true));
const place = await page.locator('#banner b').textContent();
check(/Library/.test(place ?? ''), `place banner resolves ("${place}")`);

// Ride the Duke and drive the hatchback.
await page.evaluate(() => window.pes.tp(47.5, -58.5, 2.4));
const bike = await page.evaluate(() => { window.pes.ride(); return window.pes.player.vehicle?.m.name; });
check(/Duke|Guerrilla|Scooter|Bicycle|Hunter|MT-15|Aprilia|Panigale|BMW/.test(bike ?? ''), `E mounts a two-wheeler (${bike})`);
await hold(['KeyW'], 2.5);
const kmh = await page.evaluate(() => Math.round(window.pes.player.vehicle.v * 3.6));
check(kmh > 20, `the bike accelerates (${kmh} km/h)`);
await hold(['Space'], 2);
await page.evaluate(() => window.pes.player.dismount());
check(await page.evaluate(() => !window.pes.player.vehicle), 'gets off the bike');
await page.evaluate(() => window.pes.tp(66, 7, 3.14));
const car = await page.evaluate(() => { window.pes.ride(); return window.pes.player.vehicle?.m.name; });
check(car === 'Hatchback', `drives the hatchback (${car})`);
await hold(['KeyW'], 3);
const cv = await page.evaluate(() => { const v = window.pes.player.vehicle; return { kmh: Math.round(v.v * 3.6), inside: window.pes.spatial.solidAt(v.x, v.z, v.y + 0.5) }; });
check(cv.kmh > 15 && cv.inside < 0, `the car moves and stays out of buildings (${cv.kmh} km/h)`);

// Crowd. Distant students stay frozen, so only the ones near the camera are expected to walk.
const crowd = await page.evaluate(() => {
  const pes = window.pes; pes.player.dismount();
  const s = pes.world.spawn; pes.tp(s.x, s.z, s.yaw ?? 0); pes.frames(5);
  const c = pes.crowd, cam = pes.camera.position;
  const near = c.list.filter(n => n.mode === 'walk' && Math.hypot(n.x - cam.x, n.z - cam.z) < 200);
  const a = near.map(n => [n.x, n.z]); pes.sim(10);
  return { n: c.list.length, moved: near.filter((n, i) => Math.hypot(n.x - a[i][0], n.z - a[i][1]) > 2).length, walkers: near.length };
});
check(crowd.n > 100 && crowd.walkers > 8 && crowd.moved > crowd.walkers * 0.8, `nearby students walk (${crowd.moved}/${crowd.walkers}, ${crowd.n} total)`);

await page.keyboard.press('Escape');
await page.evaluate(() => window.pes.frames(1, true));
const gl = await page.evaluate(() => window.pes.renderer.getContext().getError());
check(gl === 0, `no WebGL error (${gl})`);
check(errors.length === 0, `no console errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`);
console.log(JSON.stringify(await page.evaluate(() => window.pes.stats())));

await browser.close();
await (useDist ? server.httpServer.close() : server.close());
process.exit(fails.length ? 1 : 0);
