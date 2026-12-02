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

// Stairs in the west wing: up the first half-flight, across the half landing, up the second to the first floor.
const climbed = await page.evaluate(() => {
  const pes = window.pes, L = pes.world.interior.lifts.find(l => l.id === 'main-west');
  const y0 = L.ys[0], rise = 3.5 / 16;
  const treads = pes.world.interior.floors.filter(f => f.kind === 'tread' && Math.hypot(f.pts[0][0] - L.x, f.pts[0][1] - L.z) < 9);
  const at = k => { const t = treads.find(f => Math.abs(f.y - (y0 + k * rise)) < 0.02); const c = [0, 0]; t.pts.forEach(p => { c[0] += p[0] / t.pts.length; c[1] += p[1] / t.pts.length; }); return c; };
  const a0 = at(1), a6 = at(7), b0 = at(9), b6 = at(15);
  const dx = a6[0] - a0[0], dz = a6[1] - a0[1], l = Math.hypot(dx, dz);
  pes.tp(a0[0] - (dx / l) * 1.2, a0[1] - (dz / l) * 1.2);
  const P = pes.player; P.lastLook = 1e9;
  const walkTo = ([x, z], secs = 4) => {
    for (let t = 0; t < secs; t += 0.1) {
      const ex = x - P.pos.x, ez = z - P.pos.z; if (Math.hypot(ex, ez) < 0.25) break;
      P.yaw = Math.atan2(-ex, -ez); P.keys.add('KeyW'); pes.sim(0.1);
    }
    P.keys.delete('KeyW'); pes.sim(0.1);
  };
  const ex = b6[0] - b0[0], ez = b6[1] - b0[1], el = Math.hypot(ex, ez);
  walkTo(a6); walkTo(at(8)); walkTo(b0); walkTo(b6); walkTo([b6[0] + (ex / el) * 1.4, b6[1] + (ez / el) * 1.4]);
  return { y: P.pos.y, want: L.ys[1] };
});
check(Math.abs(climbed.y - climbed.want) < 0.05, `walks up the west-wing stair to the first floor (y=${climbed.y.toFixed(2)})`);

// Lift: call it to the first floor, step in, ride to the next storey.
const rode = await page.evaluate(async () => {
  const pes = window.pes;
  const L = pes.world.interior.lifts.find(l => l.id === 'main-west');
  const mx = (L.door[0][0] + L.door[1][0]) / 2, mz = (L.door[0][1] + L.door[1][1]) / 2;
  const dx = mx - L.x, dz = mz - L.z, len = Math.hypot(dx, dz) || 1;
  const x = mx + (dx / len) * 1.15, z = mz + (dz / len) * 1.15;
  pes.teleport(x, z, L.ys[1]);
  pes.player.yaw = Math.atan2(-(L.x - x), -(L.z - z)); pes.player.lastLook = 1e9;
  pes.sim(0.4);
  const before = pes.player.pos.y;
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' }));
  pes.sim(2.6);
  pes.player.keys.add('KeyW'); pes.sim(1.3); pes.player.keys.delete('KeyW'); pes.sim(0.25);
  const inside = Math.abs(pes.player.pos.x - L.x) < L.hw && Math.abs(pes.player.pos.z - L.z) < L.hd;
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' }));
  pes.sim(2.8);
  return { before, y: +pes.player.pos.y.toFixed(2), inside, x: +pes.player.pos.x.toFixed(2), z: +pes.player.pos.z.toFixed(2) };
});
check(rode.inside && rode.y > rode.before + 2, `the lift carries the student up (y=${rode.y}, inside=${rode.inside})`);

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
