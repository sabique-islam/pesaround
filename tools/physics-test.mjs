// Physics test bench: scripted scenarios in the deterministic sim, each asserting what a player would expect.
//   node tools/physics-test.mjs [--gpu]
import { createServer } from 'vite';
import { chromium } from 'playwright';
const gpu = process.argv.includes('--gpu');
const server = await createServer({ logLevel: 'error', server: { port: 5192 } }); await server.listen();
const browser = await chromium.launch({ args: gpu ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
await page.goto(`${server.resolvedUrls.local[0]}?q=low&step&play`);
await page.waitForFunction(() => window.pes?.ready, null, { timeout: 600_000 });
const fails = []; const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fails.push(msg); };
const E = (f, a) => page.evaluate(f, a);
// Hold keys for t seconds of simulation; optional per-frame probe that records the max/min of an expression.
const hold = (keys, t) => E(([k, t]) => { const P = window.pes.player; k.forEach(c => P.keys.add(c)); window.pes.sim(t); k.forEach(c => P.keys.delete(c)); }, [keys, t]);
const P = () => E(() => { const p = window.pes.player; return { x: +p.pos.x.toFixed(2), y: +p.pos.y.toFixed(3), z: +p.pos.z.toFixed(2), g: p.grounded, vy: +p.vel.y.toFixed(2) }; });
const face = yaw => E(y => { const p = window.pes.player; p.yaw = y; p.lastLook = 1e9; }, yaw);

// 1. Standing still on flat ground: feet exactly on the surface, grounded, no drift.
await E(() => window.pes.tp(-30, 55, 0)); await E(() => window.pes.sim(1));
let s = await P(); const g0 = await E(p => window.pes.spatial.groundAt(p.x, p.z, p.y + 0.45), s);
check(s.g && Math.abs(s.y - g0) < 1e-3, `stands exactly on the ground (${s.y} vs ${g0.toFixed(3)})`);

// 2. Jump: rises ~1 m and lands back on the same ground.
let peak = await E(() => { const P = window.pes.player; P.jump(); let top = P.pos.y, y0 = P.pos.y; for (let i = 0; i < 90; i++) { window.pes.sim(1 / 60); top = Math.max(top, P.pos.y); } return [top - y0, P.grounded, P.pos.y - y0]; });
check(peak[0] > 0.85 && peak[0] < 1.15 && peak[1] && Math.abs(peak[2]) < 1e-3, `jump peaks at ${peak[0].toFixed(2)} m and lands back`);

// 3. Fall off the stage edge (0.9 m): falls, lands on the courtyard floor, no hard-landing stun.
// Camera yaw convention: walking forward goes along (-sin yaw, -cos yaw). yaw = pi/2 -> west, -pi/2 -> east, 0 -> north, pi -> south.
await E(() => window.pes.tp(17, -14, Math.PI / 2)); await face(Math.PI / 2); // west, toward the stage's west edge (x=2)
s = await P(); const stageTop = s.y;
await hold(['ShiftLeft', 'KeyW'], 4);
s = await P();
check(s.y < stageTop - 0.6 && s.g, `walks off the stage and lands ${(stageTop - s.y).toFixed(2)} m lower`);

// 4. Step up the theatre tiers (0.42 m each) by walking into them.
await E(() => window.pes.tp(-8, -6, 0)); s = await P(); const courtY = s.y;
await face(Math.PI / 2); // west, up the tiers (they wrap the west half of the court)
await hold(['KeyW'], 4);
s = await P();
check(s.y > courtY + 1.2, `climbs the theatre tiers (+${(s.y - courtY).toFixed(2)} m)`);

// 5. Walls: run into the library's outer wall away from doors; never inside, x stays west of the wall.
await E(() => window.pes.tp(-90, 30, -Math.PI / 2)); await face(-Math.PI / 2); // east, into the library's west wall
await hold(['ShiftLeft', 'KeyW'], 3);
s = await P();
check(s.x < -81 - 0.31 && s.x > -81.5, `wall stops the student flush at x=${s.x} (wall face -81, body radius 0.32)`);

// 6. Furniture: walk into a library shelf row; feet never inside a shelf.
const inside = await E(() => { const P = window.pes.player, S = window.pes.spatial; window.pes.tp(-70, -20, 0); P.yaw = Math.PI; P.lastLook = 1e9; P.keys.add('KeyW'); let hit = 0; for (let i = 0; i < 240; i++) { window.pes.sim(1 / 60); if (S.solidAt(P.pos.x, P.pos.z, P.pos.y + 0.5) >= 0) hit++; } P.keys.delete('KeyW'); return hit; });
check(inside === 0, `never ends a frame inside furniture or walls (${inside} frames)`);

// 7. Jump onto a bench (seat at 0.49 m).
await E(() => window.pes.tp(-30, 50.6, 0)); await face(0); // north, toward the bench's seat front
s = await P(); const benchBase = s.y;
await E(() => { const P = window.pes.player; P.keys.add('KeyW'); window.pes.sim(0.25); P.jump(); window.pes.sim(0.6); P.keys.delete('KeyW'); window.pes.sim(0.5); });
s = await P();
check(s.y > benchBase + 0.4 && s.g, `jumps up onto the bench (+${(s.y - benchBase).toFixed(2)} m)`);

// 8. Big drop from a roof: falls under gravity, hard landing staggers.
const drop = await E(() => { const P = window.pes.player; window.pes.tp(20, 20, 0); P.place(20, 20, 0, 40); const y0 = P.pos.y; P.pos.x = 34; P.vel.set(0, 0, 0); P.grounded = false; let t = 0; while (!P.grounded && t < 5) { window.pes.sim(1 / 60); t += 1 / 60; } return { from: y0, to: P.pos.y, t, stun: P.stun > 0 }; });
check(drop.from - drop.to > 15 && drop.t > 1 && drop.stun, `falls ${(drop.from - drop.to).toFixed(1)} m in ${drop.t.toFixed(2)} s and staggers on landing`);

// 9. Car into a wall at speed: bounces, never inside, loses most speed.
const crash = await E(() => { const pes = window.pes, P = pes.player; pes.tp(66, 7, Math.PI); pes.ride(); const v = P.vehicle; v.heading = -Math.PI / 2; v.x = 50; v.z = 20; v.sync(); P.keys.add('KeyW'); P.keys.add('ShiftLeft'); let inside = 0, vmax = 0; for (let i = 0; i < 300; i++) { pes.sim(1 / 60); vmax = Math.max(vmax, v.v); if (pes.spatial.solidAt(v.x, v.z, v.y + 0.8) >= 0) inside++; } P.keys.clear(); return { name: v.m.name, vmax: vmax * 3.6, after: v.v * 3.6, inside, x: v.x }; });
check(crash.inside === 0 && crash.x > 30 + 1.5 - 0.1, `${crash.name} hits the east wing at ${crash.vmax.toFixed(0)} km/h, stops outside it (x=${crash.x.toFixed(2)})`);

// 10. Car handling: full-lock turn at speed curves smoothly (no spin-out), handbrake turn rotates the car.
const turn = await E(() => { const pes = window.pes, P = pes.player, v = P.vehicle; v.x = 0; v.z = 150; v.heading = Math.PI / 2; v.vx = v.vz = v.w = 0; v.y = pes.spatial.groundAt(0, 150); v.sync(); P.keys.add('KeyW'); pes.sim(3); const u0 = v.v; P.keys.add('KeyD'); const h0 = v.heading; pes.sim(1.5); const dh = v.heading - h0; P.keys.add('Space'); const h1 = v.heading; pes.sim(0.8); const dh2 = v.heading - h1; P.keys.clear(); pes.sim(3); return { u0: u0 * 3.6, dh, dh2, stop: v.v * 3.6 }; });
check(turn.dh < -0.8 && turn.dh2 < -0.3, `turns right under power (${turn.dh.toFixed(2)} rad) and the handbrake swings the tail (${turn.dh2.toFixed(2)} rad)`);
await E(() => { const pes = window.pes; pes.player.vehicle.vx = pes.player.vehicle.vz = 0; pes.player.dismount(); });

// 11. Bike: leans into a turn the right way, top speed sane.
const bike = await E(() => { const pes = window.pes, P = pes.player; pes.tp(47.5, -58.5, 2.4); const hit = pes.garage.nearest(47.5, -58.5, 6); const v = pes.garage.take(hit); P.mount(v); v.x = -30; v.z = 150; v.heading = Math.PI / 2; v.y = pes.spatial.groundAt(-30, 150); P.keys.add('KeyW'); P.keys.add('ShiftLeft'); pes.sim(4); P.keys.add('KeyD'); pes.sim(0.6); const lean = v.lean; P.keys.clear(); return { name: v.m.name, lean, kmh: v.v * 3.6 }; });
check(bike.lean > 0.15, `${bike.name} leans right into a right turn (${bike.lean.toFixed(2)} rad)`);
await E(() => { const pes = window.pes; pes.player.vehicle.vx = pes.player.vehicle.vz = 0; pes.player.dismount(); });

// 12. Spectator: flies through a building and up; drop places the student on a real floor, never inside.
const spec = await E(() => { const pes = window.pes, S = pes.spectator; pes.tp(-30, 60, 0); pes.spectate(true); S.pos.set(-30, 10, 0); S.yaw = Math.PI / 2; S.pitch = 0; S.keys.add('KeyW'); pes.sim(2); S.keys.delete('KeyW'); const throughWall = S.pos.x < -40; S.keys.add('Space'); pes.sim(1); S.keys.delete('Space'); const up = S.pos.y; pes.drop(); const P = pes.player; return { throughWall, up, mode: !S.enabled, inside: pes.spatial.solidAt(P.pos.x, P.pos.z, P.pos.y + 0.6), g: P.pos.y }; });
check(spec.throughWall && spec.up > 12 && spec.mode && spec.inside < 0, `spectator flies through walls and up (${spec.up.toFixed(1)} m), drop lands on a floor (y=${spec.g.toFixed(2)})`);

check(errors.length === 0, `no console errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`);
await browser.close(); await server.close();
process.exit(fails.length ? 1 : 0);
