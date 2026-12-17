// Headless boot check: start the game, fail on any console error, then walk, collide, enter a building, ride a bike
// and drive a car, asserting the basics hold. Frames are stepped on demand (?step) so slow software GL is fine.
//   node tools/check.mjs [--dist] [--gpu]     --dist checks the production build in dist/ instead of the dev server
import { createServer, preview } from 'vite';
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';

const useDist = process.argv.includes('--dist');
const gpu = process.argv.includes('--gpu');
const server = useDist ? await preview({ preview: { port: 5198 }, logLevel: 'error' }) : await createServer({ logLevel: 'error', server: { port: 5198 } });
if (!useDist) await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: gpu ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width: 960, height: 540 } });
const page = await context.newPage();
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

// The main block is laid out on a grid turned 8 degrees (campus.json frames.main). F(u, v) gives world x, z.
const FR = JSON.parse(readFileSync('data/ec/campus.json', 'utf8')).frames.main;
const F = (u, v) => { const a = (FR.rot * Math.PI) / 180; return [FR.origin[0] + u * Math.cos(a) - v * Math.sin(a), FR.origin[1] + u * Math.sin(a) + v * Math.cos(a)]; };

// Walls: run west into the east wing's outer face (u = 62), away from its doors.
const [wx, wz] = F(68, 32), wallX = F(62, 32)[0];
await page.evaluate(([x, z]) => window.pes.tp(x, z, Math.PI / 2), [wx, wz]);
await page.evaluate(() => { window.pes.player.yaw = Math.PI / 2; window.pes.player.lastLook = 1e9; });
await hold(['ShiftLeft', 'KeyW'], 3);
const p2 = await pos();
check(p2.x > wallX - 0.2, `walls stop the student (x=${p2.x.toFixed(1)}, wall at ${wallX.toFixed(1)})`);

// Interior: walk in through the library's west door (u = -38, v = 43, just south of the annex) and stand on its floor.
const [lx, lz] = F(-45, 43), [doorX] = F(-38, 43), [backX] = F(-23, 43);
await page.evaluate(([x, z]) => window.pes.tp(x, z, -Math.PI / 2), [lx, lz]);
await page.evaluate(() => { window.pes.player.yaw = -Math.PI / 2; window.pes.player.lastLook = 1e9; });
await hold(['KeyW'], 4);
const p3 = await pos();
check(p3.x > doorX + 0.5 && p3.x < backX, `walks in through the library door (x=${p3.x.toFixed(1)})`);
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

// Parking: thinned from the baked list, and no two parked vehicles share a spot.
const park = await page.evaluate(() => {
  const L = window.pes.garage.parked; let close = 0;
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) if (Math.hypot(L[i].x - L[j].x, L[i].z - L[j].z) < 0.6) close++;
  return { n: L.length, baked: window.pes.world.vehicles.length, close };
});
check(park.n < park.baked * 0.7 && park.close === 0, `parked vehicles are thinned and never stacked (${park.n} of ${park.baked}, ${park.close} stacked)`);

// Driving controls: headlights come on after dark and L switches them, H sounds the horn, C puts the camera on
// the bonnet and back.
const ctl = await page.evaluate(() => {
  const pes = window.pes, key = c => { window.dispatchEvent(new KeyboardEvent('keydown', { code: c })); window.dispatchEvent(new KeyboardEvent('keyup', { code: c })); };
  pes.time(21); pes.frames(12);
  const lamp = pes.headlight.intensity;
  key('KeyL'); pes.frames(12); const off = pes.headlight.intensity; key('KeyL');
  key('KeyH');
  key('KeyC'); pes.sim(0.05); pes.frames(1);
  const v = pes.player.vehicle, cam = pes.camera.position, up = cam.y - v.y;
  const seat = Math.hypot(cam.x - v.x, cam.z - v.z) < v.m.len / 2 && up > 0.9 && up < 1.6;
  key('KeyC'); pes.sim(0.05); pes.time(12);
  return { lamp: +lamp.toFixed(1), off: +off.toFixed(1), seat, view: pes.player.view };
});
check(ctl.lamp > 20 && ctl.off < ctl.lamp * 0.2 && ctl.seat && ctl.view === 'third', `headlights, horn and the first-person car view (lights ${ctl.lamp} then ${ctl.off}, view ${ctl.seat})`);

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

// On foot: a gamepad stick walks, Q waves and the students around wave back, C gives eye-level first person,
// E sits on a free bench seat and walking off stands up again.
const foot = await page.evaluate(() => {
  const pes = window.pes, P = pes.player, key = c => { window.dispatchEvent(new KeyboardEvent('keydown', { code: c })); window.dispatchEvent(new KeyboardEvent('keyup', { code: c })); };
  const out = {};
  const gp = { index: 0, id: 'test pad', mapping: 'standard', connected: true, axes: [0, -1, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [gp] });
  const ev = new Event('gamepadconnected'); ev.gamepad = gp; window.dispatchEvent(ev);
  pes.tp(-20, 140, 0); pes.sim(0.2);
  const a = P.pos.clone(); pes.frames(1); pes.sim(1.2);
  out.pad = +Math.hypot(P.pos.x - a.x, P.pos.z - a.z).toFixed(1);
  gp.axes[1] = 0; pes.frames(1); pes.sim(0.3);
  const s = pes.world.spawn; pes.tp(s.x, s.z, s.yaw ?? 0); pes.sim(0.2);
  key('KeyQ'); pes.sim(0.2); out.wave = P.waveT > 0;
  out.back = pes.crowd.list.filter(n => n.waveT > 0).length;
  key('KeyC'); pes.frames(1);
  out.eye = +(pes.camera.position.y - P.pos.y).toFixed(2); out.hidden = !P.student.root.visible;
  key('KeyC'); pes.frames(1); out.third = P.student.root.visible;
  for (const [x, y, z, rot] of P.benches) {
    pes.tp(x + Math.sin(rot) * 0.9, z + Math.cos(rot) * 0.9, rot); pes.sim(0.1);
    if (Math.abs(P.pos.y - y) > 0.5 || !P.benchNear((bx, bz) => pes.crowd.occupied(bx, bz))) continue;
    key('KeyE'); pes.sim(0.3); out.sat = !!P.seat;
    P.keys.add('KeyS'); pes.sim(0.4); P.keys.delete('KeyS'); out.stood = !P.seat;
    break;
  }
  return out;
});
check(foot.pad > 2, `a gamepad stick walks the student (${foot.pad} m)`);
check(foot.wave && foot.back > 0, `Q waves and nearby students wave back (${foot.back})`);
check(foot.eye > 1.4 && foot.eye < 1.8 && foot.hidden && foot.third, `C switches to eye-level first person and back (eye ${foot.eye} m)`);
check(foot.sat && foot.stood, `E sits on a bench and walking stands up (sat ${foot.sat}, stood ${foot.stood})`);


// Campus life: wallet/needs HUD, shop purchase, student talk, a mission objective, a cheat code.
const life = await page.evaluate(() => {
  const pes = window.pes, G = pes.gameplay;
  return { cash: G.state.cash, shops: G.shops.shops.map(s => s.name), hud: !!document.querySelector('.gp-cash') };
});
check(life.hud && life.cash > 0 && life.shops.length >= 3, `wallet HUD and campus shops (${life.shops.join(', ')})`);
const bought = await page.evaluate(() => {
  const pes = window.pes, G = pes.gameplay, shop = G.shops.shops[0];
  pes.tp(shop.x, shop.z, 0); pes.sim(0.2);
  const before = { cash: G.state.cash, hunger: G.state.hunger };
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF', key: 'f' }));
  const panel = document.querySelector('.gp-panel');
  const open = panel && !panel.hidden && /dosa|coffee|thali/i.test(panel.textContent);
  panel?.querySelector('[data-buy]')?.click();
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' }));
  return { open, spent: before.cash - G.state.cash, hungerUp: G.state.hunger - before.hunger, closed: panel.hidden };
});
check(bought.open && bought.spent > 0 && bought.closed, `F opens the canteen menu and buying spends rupees (spent ${bought.spent})`);
const talked = await page.evaluate(() => {
  const pes = window.pes, G = pes.gameplay;
  const far = pes.crowd.list.find(n => !n.down && !n.asleep && G.shops.shops.every(s => Math.hypot(s.x - n.x, s.z - n.z) > 25));
  if (!far) return { ok: false, why: 'no student away from shops' };
  pes.tp(far.x + 1.2, far.z, 0); pes.sim(0.2);
  const before = G.state.talks || 0;
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF', key: 'f' }));
  const panel = document.querySelector('.gp-panel');
  const open = panel && !panel.hidden;
  panel?.querySelector('[data-act="talk"]')?.click();
  return { ok: open && (G.state.talks || 0) > before, name: far.name };
});
check(talked.ok, `F talks to a student (${talked.name ?? talked.why})`);
const mission = await page.evaluate(() => {
  const pes = window.pes, G = pes.gameplay;
  const cash0 = G.state.cash;
  const started = G.missions.start('late-class');
  const t = G.missions.target();
  if (t) pes.tp(t.x, t.z, 0);
  pes.sim(1.2);
  return { started, done: G.state.missionsDone.includes('late-class'), paid: G.state.cash - cash0, active: !!G.missions.active };
});
check(mission.started && mission.done && mission.paid > 0 && !mission.active, `mission objective completes and pays (₹${mission.paid})`);
const cheat = await page.evaluate(() => {
  const pes = window.pes, G = pes.gameplay, cash0 = G.state.cash;
  for (const ch of 'PESRICH') { window.dispatchEvent(new KeyboardEvent('keydown', { code: `Key${ch}`, key: ch.toLowerCase() })); window.dispatchEvent(new KeyboardEvent('keyup', { code: `Key${ch}`, key: ch.toLowerCase() })); }
  const rich = G.state.cash - cash0, active = G.cheats.has('PESRICH');
  G.phone.cheatByCode('PESRICH'); // toggle back off from the phone list
  return { rich, active, off: !G.cheats.has('PESRICH') };
});
check(cheat.rich === 10000 && cheat.active && cheat.off, `typed cheat code activates and toggles off (+₹${cheat.rich})`);
const body = await page.evaluate(() => {
  const pes = window.pes, P = pes.player;
  pes.tp(-20, 140, 0); P.keys.clear(); pes.sim(0.2);
  const sta0 = P.stamina ?? 100;
  P.keys.add('ShiftLeft'); P.keys.add('KeyW'); pes.sim(2.5); P.keys.clear(); pes.sim(0.3);
  const drained = sta0 - (P.stamina ?? 100);
  P.keys.add('ControlLeft'); pes.sim(0.6);
  const crouched = !!(P.crouching || P.sneak > 0.3 || P.crouch > 0.3);
  P.keys.clear(); pes.sim(0.3);
  return { drained: +drained.toFixed(1), crouched };
});
check(body.drained > 3 && body.crouched, `sprint drains stamina and Ctrl crouches (stamina -${body.drained})`);

// Bike hands: palms on the grips, elbows hanging below the shoulder line (not ninja-flared).
const grip = await page.evaluate(() => {
  const pes = window.pes, P = pes.player;
  pes.tp(47.5, -58.5, 2.4); pes.ride(); pes.sim(1.2);
  const st = P.student;
  const sh = st.joint('shoulderL'), el = st.joint('elbowL'), pa = st.joint('palmL');
  const out = { err: +(P.gripError ?? 9).toFixed(3), elbowBelow: +(sh.y - el.y).toFixed(2),
    palmFwd: pa && P.gripTargets ? +pa.distanceTo(P.gripTargets[0]).toFixed(3) : 9, bike: P.vehicle?.key };
  return out;
});
check(grip.err < 0.07 && grip.palmFwd < 0.07 && grip.elbowBelow > 0.05,
  `rider hands grip the bars, elbows down (${grip.bike}, err ${grip.err} m, elbow ${grip.elbowBelow} m below shoulder)`);

// Camera stability at speed: with a jittery frame rate the follow lag must stay put
// (frame-rate-dependent smoothing pumped the camera and read as screen shake).
const jitter = await page.evaluate(() => {
  const pes = window.pes, P = pes.player;
  const v = pes.garage.spawn('duke', -20, 220, Math.PI);
  P.enabled = true; P.view = 'third'; P.dist = 6; P.distNow = 6.72; P.shake = 0;
  P.mount(pes.garage.take({ live: v })); pes.sim(1); // finish the enter slide
  const out = {};
  for (const [name, dtOf] of Object.entries({
    const60: () => 1 / 60,
    jitter: i => (i % 20 === 19 ? 0.05 : 0.008 + 0.017 * Math.abs(Math.sin(i * 12.9898) * 43758.5453 % 1)),
  })) {
    P.creative = true;
    v.x = -20; v.z = 220; v.heading = Math.PI; v.vx = 0; v.vz = -30; v.vy = 0; v.w = 0; v.lean = 0; v.steer = 0; v.fuel = 1;
    P.pos.set(v.x, v.y, v.z); P.yaw = 0; P.pitch = 0.22; P.lastLook = -10; P.shake = 0;
    P.camTarget.set(v.x, v.y + 1.35, v.z);
    P.keys.clear(); P.keys.add('KeyW'); P.keys.add('ShiftLeft');
    const res = []; let t = 0;
    for (let i = 0; t < 4 && P.vehicle; i++) {
      const dt = dtOf(i); t += dt; P.update(dt);
      if (t > 1) {
        const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
        const behind = -((pes.camera.position.x - v.x) * fx + (pes.camera.position.z - v.z) * fz);
        res.push(behind - P.distNow * Math.cos(P.pitch) - Math.abs(v.v) / 22); // residual after designed distance + speed lag
      }
    }
    P.keys.clear();
    const m = res.reduce((a, x) => a + x, 0) / res.length;
    out[name] = { mean: +m.toFixed(3), sd: +Math.sqrt(res.reduce((a, x) => a + (x - m) ** 2, 0) / res.length).toFixed(3), speed: +Math.abs(v.v).toFixed(1), view: P.view };
  }
  P.creative = false; P.dismount();
  pes.tp(47.5, -58.5, 2.4); pes.ride(); pes.sim(0.5); // hand back mounted, as the pillion probe expects
  return out;
});
check(jitter.jitter.sd < 0.08 && Math.abs(jitter.jitter.mean - jitter.const60.mean) < 0.15,
  `camera lag steady under frame-rate jitter (residual sd ${jitter.jitter.sd} m, mean shift ${Math.abs(jitter.jitter.mean - jitter.const60.mean).toFixed(3)} m)`);

// Follower rides pillion, moves with the bike, gets off and resumes following.
const pillion = await page.evaluate(() => {
  const pes = window.pes, P = pes.player, G = pes.gameplay;
  const mate = pes.crowd.cast[0];
  mate.x = P.pos.x + 2; mate.z = P.pos.z + 1; mate.y = pes.crowd.groundAt(mate.x, mate.z, P.pos.y + 1);
  G.social.setFollower(mate);
  pes.sim(7);
  const seated = mate.poseKind === 'pillion';
  const d0 = Math.hypot(mate.x - P.vehicle.x, mate.z - P.vehicle.z);
  const start = { x: mate.x, z: mate.z };
  P.keys.add('KeyW'); pes.sim(2.2); P.keys.clear();
  const moved = Math.hypot(mate.x - start.x, mate.z - start.z);
  const stillSeated = mate.poseKind === 'pillion';
  P.keys.add('Space'); pes.sim(2.5); P.keys.clear();
  P.dismount(); pes.sim(2.5);
  const off = !mate.poseKind && !mate.rideState;
  G.social.setFollower(null);
  return { seated, d0: +d0.toFixed(2), moved: +moved.toFixed(1), stillSeated, off, name: mate.name };
});
check(pillion.seated && pillion.d0 < 1.4 && pillion.moved > 5 && pillion.stillSeated && pillion.off,
  `hangout follower rides pillion and gets off (${pillion.name}, seat ${pillion.d0} m from bike, moved ${pillion.moved} m)`);

// Fuel: gauge drains, refuelling at HP Beratena Agrahara fills for rupees.
const fuel = await page.evaluate(() => {
  const pes = window.pes, P = pes.player, G = pes.gameplay;
  const st = G.fuel.stations[0];
  const v = pes.garage.spawn('duke', st.x + 6, st.z + 4, 0);
  P.mount(pes.garage.take({ live: v }));
  v.fuel = 0.2; G.state.cash = 2000;
  const cash0 = G.state.cash;
  const litres = G.fuel.refuel(300);
  const after = { litres: +litres.toFixed(2), fuel: +v.fuel.toFixed(2), spent: cash0 - G.state.cash, station: st.name };
  P.dismount();
  return after;
});
check(fuel.litres > 2 && fuel.fuel > 0.35 && fuel.spent > 250, `refuel at ${fuel.station} (+${fuel.litres} L, tank ${fuel.fuel}, spent ₹${fuel.spent})`);

// Saves: slot captures position/cash/missions, load restores, and it survives a page reload.
const saved = await page.evaluate(() => {
  const pes = window.pes, G = pes.gameplay;
  pes.tp(12, 34, 1.1); pes.sim(0.3);
  G.state.cash = 4321;
  if (!G.state.missionsDone.includes('probe-save')) G.state.missionsDone.push('probe-save');
  G.saves.save('1', true);
  pes.tp(-60, -60, 0); G.state.cash = 1;
  G.saves.loadSlot('1');
  return { x: +pes.player.pos.x.toFixed(1), z: +pes.player.pos.z.toFixed(1), cash: G.state.cash,
    mission: G.state.missionsDone.includes('probe-save') };
});
check(Math.abs(saved.x - 12) < 1.5 && Math.abs(saved.z - 34) < 1.5 && saved.cash === 4321 && saved.mission,
  `save slot restores position, cash and missions (${saved.x}, ${saved.z}, ₹${saved.cash})`);
// Fresh page in the same browser context (shared localStorage): a full reload under software GL
// can stall on navigation, a new page boots the same way a returning player would.
const page2 = await context.newPage();
page2.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page2.on('pageerror', e => errors.push(e.message));
await page2.goto(`${base}?q=low&step`, { waitUntil: 'commit', timeout: 180000 });
await page2.waitForFunction(() => window.pes?.ready, null, { timeout: 600_000 });
await page2.click('[data-act=play]');
const reloaded = await page2.evaluate(() => {
  const pes = window.pes, G = pes.gameplay;
  G.saves.loadSlot('1'); pes.sim(0.3);
  return { x: +pes.player.pos.x.toFixed(1), z: +pes.player.pos.z.toFixed(1), cash: G.state.cash,
    mission: G.state.missionsDone.includes('probe-save'), cont: !!document.querySelector('[data-act=continue]') };
});
check(Math.abs(reloaded.x - 12) < 1.5 && reloaded.cash === 4321 && reloaded.mission && reloaded.cont,
  `save survives reload and Continue is offered (${reloaded.x}, ${reloaded.z}, ₹${reloaded.cash})`);


await page2.keyboard.press('Escape');
await page2.evaluate(() => window.pes.frames(1, true));
const gl = await page2.evaluate(() => window.pes.renderer.getContext().getError());
check(gl === 0, `no WebGL error (${gl})`);
check(errors.length === 0, `no console errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`);
console.log(JSON.stringify(await page2.evaluate(() => window.pes.stats())));

await browser.close();
await (useDist ? server.httpServer.close() : server.close());
process.exit(fails.length ? 1 : 0);
