// Headless boot check: start the game, fail on any console error, then walk, collide, enter a building, ride a bike
// and drive a car, asserting the basics hold. Frames are stepped on demand (?step) so slow software GL is fine.
//   node tools/check.mjs [--dist] [--gpu]     --dist checks the production build in dist/ instead of the dev server
//   CHECK_ONLY=sutta node tools/check.mjs    boot + sutta-galli probe only (the full tail --
//                                            second-page reload etc. -- can hang under SwiftShader)
//   CHECK_ONLY=rr|pillion|qwave|tail|audit|phone|vehicles|economy|perf|systems|muse|animals|life|street|story|lake|adda|ghost|critters|buzz|grove|wall|radio|post|kite|fireflies|parakeets|rangoli|shelf|lost|garden|stars|shaping|bench|peacock|tale|maggi|xerox|barber|tailor|cobbler|puncture|watchman|parrot|flower|puri|paper|chess|coconut|cat|balloon|pigeons|kulfi|mehndi|poet|dosa|cane|bhutta|fruit
//                                            boot + that one probe only (tail = save slot +
//                                            second-page reload + GL/console + sutta). The full
//                                            suite can exceed sandbox time under SwiftShader;
//                                            these subsets prove each piece without it.
//   CHECK_PORT=5312 node tools/check.mjs     dev/preview port (default 5198)
import { createServer, preview } from 'vite';
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';

const useDist = process.argv.includes('--dist');
const gpu = process.argv.includes('--gpu');
const port = Number(process.env.CHECK_PORT || 5198);
const only = process.env.CHECK_ONLY || '';
const server = useDist ? await preview({ preview: { port, strictPort: true }, logLevel: 'error' }) : await createServer({ logLevel: 'error', server: { port, strictPort: true } });
if (!useDist) await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: gpu ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width: 960, height: 540 } });
const errors = [];
const newPage = async () => {
  const pg = await context.newPage();
  pg.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  pg.on('pageerror', e => errors.push(e.message));
  return pg;
};
const page = await newPage();

const fails = [];
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fails.push(msg); };

const shotsMissing = [];
// One screenshot route for every probe section. The old per-section copy
// raced page.screenshot against a timeout and swallowed the result, so a
// capture that hung under SwiftShader left no file and nobody noticed —
// looks shipped uninspected for weeks. snap deletes any stale file first,
// tries a canvas snapshot in the same task as a forced frame (the WebGL
// buffer is still there before compositing), falls back to the compositor
// screenshot, then verifies a fresh PNG actually landed and says so either
// way. A missing shot is loud, never silent; it does not fail the section,
// whose assertions already ran.
const snap = async (page, path) => {
  try { unlinkSync(path); } catch { /* no stale shot to clear */ }
  const landed = () => { try { const b = readFileSync(path);
    return b.length > 1000 && b[0] === 0x89 && b[1] === 0x50 ? b.length : 0; } catch { return 0; } };
  let why = '';
  try {
    const shot = await Promise.race([page.evaluate(() => {
      window.pes?.frames?.(1, true);
      const c = document.querySelector('#gl');
      return { w: c?.width ?? -1, h: c?.height ?? -1,
        url: c?.toDataURL('image/png') ?? '' };
    }), new Promise(res => setTimeout(() => res(null), 45000))]);
    const url = shot?.url ?? '';
    if (url.startsWith('data:image/png;base64,'))
      writeFileSync(path, Buffer.from(url.slice(22), 'base64'));
    else why = `canvas gave ${url.length} chars`;
    if (!landed()) why = shot ? `canvas ${shot.w}x${shot.h} PNG ${url.length} chars did not land` : 'canvas evaluate timed out';
  } catch (e) { why = `canvas threw ${String(e).slice(0, 120)}`; }
  if (!landed()) {
    try { unlinkSync(path); } catch { /* nothing partial to clear */ }
    await Promise.race([page.screenshot({ path }).catch(() => {}),
      new Promise(res => setTimeout(res, 10000))]);
  }
  const bytes = landed();
  if (bytes) console.log(`shot ${path} ${bytes} bytes — open it before claiming the look`);
  else { shotsMissing.push(path);
    console.log(`shot MISSING ${path} — capture produced no file (${why}), look NOT inspected`); }
  return !!bytes;
};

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
// Spawn view: the camera must have room behind the student. EC spawn used to sit
// 0.3 m from Pixel Park's wall facing away from it, so the march collapsed the
// camera to 0.5 m and the first view was a wall and the back of a giant head.
const spawnCam = await page.evaluate(() => { window.pes.sim(1); return +window.pes.player.distNow.toFixed(2); });
check(spawnCam > 4, `spawn camera has room behind the student (dist ${spawnCam} m)`);

// Sutta galli (EC: Roshni Pan & Tea Stall): smokers present, phase advances, smoke alive.
const suttaProbe = pg => pg.evaluate(() => {
  const pes = window.pes;
  pes.tp(-16, 664, 0); pes.sim(6);
  const smokers = pes.crowd.smokers ?? [];
  const t0 = smokers[0]?.smokeT ?? -1;
  pes.sim(3);
  return { n: smokers.length, phaseMoved: Math.abs((smokers[0]?.smokeT ?? -1) - t0) > 0.5,
    alive: pes.crowd.smokeAlive ?? 0,
    nearStall: smokers.every(p => Math.hypot(p.x + 22, p.z - 672) < 16) };
});
const checkSutta = async pg => {
  const sutta = await suttaProbe(pg);
  check(sutta.n >= 6 && sutta.phaseMoved && sutta.nearStall,
    `sutta galli smokers at the stall (${sutta.n} smokers, phase advances, smoke particles alive ${sutta.alive})`);
};
// Hangout follower rides pillion, moves with the bike, gets off and resumes following.
// Full suite hands over already mounted (jitter probe); the subset mounts first, same spot.
const pillionProbe = (pg, mountFirst) => pg.evaluate(mountFirst => {
  const pes = window.pes, P = pes.player, G = pes.gameplay;
  if (mountFirst) { pes.tp(47.5, -58.5, 2.4); pes.seat(); }
  const mate = pes.crowd.cast[0];
  const bike0 = P.vehicle ? { key: P.vehicle.key, x: +P.vehicle.x.toFixed(1), z: +P.vehicle.z.toFixed(1), heading: +P.vehicle.heading.toFixed(2) } : null;
  const parkedNear = pes.garage.parked.filter(r => !r.taken && P.vehicle && Math.hypot(r.x - P.vehicle.x, r.z - P.vehicle.z) < 3)
    .map(r => `${r.key}@${Math.hypot(r.x - P.vehicle.x, r.z - P.vehicle.z).toFixed(1)}`);
  const trafficNear = Math.min(...pes.studentTraffic.agents.map(a => Math.hypot(a.x - P.pos.x, a.z - P.pos.z)));
  mate.x = P.pos.x + 2; mate.z = P.pos.z + 1; mate.y = pes.crowd.groundAt(mate.x, mate.z, P.pos.y + 1);
  const mate0 = { mode: mate.mode, down: !!mate.down, x: +mate.x.toFixed(1), z: +mate.z.toFixed(1) };
  G.social.setFollower(mate);
  const trace = [];
  // Wait for the seated state, not a fixed sleep: a legitimate walk around parked
  // vehicles takes longer than the old fixed 7 s, a jam never arrives at all.
  for (let t = 0; t < 10 && mate.rideState !== 'on'; t += 0.5) {
    pes.sim(0.5);
    trace.push(`${(t + 0.5).toFixed(1)}s:${mate.rideState ?? '-'} d=${P.vehicle ? Math.hypot(mate.x - P.vehicle.x, mate.z - P.vehicle.z).toFixed(2) : '?'}`);
  }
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
  return { seated, d0: +d0.toFixed(2), moved: +moved.toFixed(1), stillSeated, off, name: mate.name,
    bike: bike0, parkedNear, trafficNear: +trafficNear.toFixed(1), mate0, trace,
    rideState: mate.rideState ?? null, hour: +pes.hourNow().toFixed(2) };
}, mountFirst);
const checkPillion = async (pg, mountFirst) => {
  const pillion = await pillionProbe(pg, mountFirst);
  if (only) console.log('pillion diag', JSON.stringify(pillion));
  check(pillion.seated && pillion.d0 < 1.4 && pillion.moved > 5 && pillion.stillSeated && pillion.off,
    `hangout follower rides pillion and gets off (${pillion.name} on ${pillion.bike?.key}, seat ${pillion.d0} m from bike, moved ${pillion.moved} m, rideState ${pillion.rideState})`);
};

// Q wave: students in front wave back. Staged deterministically: who happens to stand
// within greet()'s 12 m front cone at spawn depends on the hour's routines (at some
// hours nobody does and the unstaged probe fails with the game behaving correctly).
// Eight staged students also swamp greet()'s 25% per-student skip.
const qwaveProbe = pg => pg.evaluate(() => {
  const pes = window.pes, P = pes.player;
  const s = pes.world.spawn; pes.tp(s.x, s.z, s.yaw ?? 0); pes.sim(0.2);
  const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw); // greet() faces yaw + PI
  const staged = pes.crowd.list.filter(n => !n.down && !n.vendor && !n.queue).slice(0, 8);
  staged.forEach((n, i) => {
    const ahead = 3 + (i % 4) * 1.6, side = (i < 4 ? -1 : 1) * (0.8 + (i % 4) * 0.5);
    n.x = P.pos.x + fx * ahead - fz * side; n.z = P.pos.z + fz * ahead + fx * side;
    n.y = pes.crowd.groundAt(n.x, n.z, P.pos.y + 1);
    n.asleep = false; n.wait = Math.max(n.wait || 0, 2); n.waveT = 0;
    n.facing = Math.atan2(P.pos.x - n.x, P.pos.z - n.z);
  });
  pes.sim(0.3);
  const key = c => { window.dispatchEvent(new KeyboardEvent('keydown', { code: c })); window.dispatchEvent(new KeyboardEvent('keyup', { code: c })); };
  key('KeyQ'); pes.sim(0.2);
  return { wave: P.waveT > 0, back: staged.filter(n => n.waveT > 0).length, staged: staged.length, hour: +pes.hourNow().toFixed(2) };
});
const checkQwave = async pg => {
  const q = await qwaveProbe(pg);
  if (only) console.log('qwave diag', JSON.stringify(q));
  check(q.wave && q.back > 0, `Q waves and nearby students wave back (${q.back}, hour ${q.hour})`);
};

// The stalls were written to keep 9 m from the ghost, grove, adda, street and lake, but those never said where they
// stand, so the list was silently empty and the Xerox counter landed 6 m from the rain tree on both campuses.
const checkStallsApart = async (pg, campus) => {
  const r = await pg.evaluate(() => {
    const G = window.pes.gameplay, near = [], silent = [], stood = [];
    const absent = Object.keys(G).filter(k => G[k] && typeof G[k] === 'object' && 'at' in G[k] && !G[k].at);
    const hangouts = ['ghost', 'grove', 'adda', 'street', 'lake'];
    for (const h of hangouts) if (!Array.isArray(G[h]?.stands)) silent.push(h);
    for (const s of ['barber', 'tailor', 'xerox', 'maggi', 'cobbler', 'puncture']) {
      const at = G[s]?.at;
      if (!at) continue;
      stood.push(s);
      for (const h of hangouts) for (const p of G[h]?.stands ?? []) {
        const d = Math.hypot(p.x - at.x, p.z - at.z);
        if (d < 9) near.push(`${s} ${d.toFixed(1)} m from ${h}`);
      }
    }
    return { near, silent, stood, absent };
  });
  check(!r.absent.length, `${campus}: every stall and prop found a place to stand (missing: ${r.absent.join(', ') || 'none'})`);
  check(!r.near.length && !r.silent.length && r.stood.length > 0,
    `${campus}: stalls keep 9 m from the ghost, grove, adda, street and lake (standing: ${r.stood.join(', ')}; too close: ${r.near.join(', ') || 'none'}; no place given: ${r.silent.join(', ') || 'none'})`);
};

// Ring Road is the same code on another world: everything above runs on Electronic City only, so anything that
// assumes its places or its spawn breaks /rr without a word. Boots the page, walks, rides and draws.
const checkRingRoad = async () => {
  const pg = await newPage();
  await pg.goto(`${base}rr.html?q=low&step`, { waitUntil: 'commit', timeout: 180_000 });
  await pg.waitForFunction(() => window.pes?.ready, null, { timeout: 600_000 });
  await pg.click('[data-act=play]');
  const rr = await pg.evaluate(() => {
    const pes = window.pes, P = pes.player, s = pes.world.spawn;
    pes.sim(1);
    const cam = P.distNow;
    let walked = 0;
    for (const turn of [0, 1, 2, 3]) {
      pes.tp(s.x, s.z, s.yaw + turn * Math.PI / 2);
      P.keys.add('KeyW'); pes.sim(2); P.keys.clear();
      walked = Math.max(walked, Math.hypot(P.pos.x - s.x, P.pos.z - s.z));
    }
    pes.tp(s.x, s.z, s.yaw);
    const seated = pes.seat(pes.garage.spawn('duke', s.x + 2, s.z, 0));
    P.dismount(); pes.sim(1.5);
    pes.frames(3, true);
    return { title: document.title, spawn: [s.x, s.z], walked: +walked.toFixed(1), seated, cam: +cam.toFixed(2),
      hud: getComputedStyle(document.getElementById('hud')).display !== 'none', gl: pes.renderer.getContext().getError(), ...pes.stats() };
  });
  const own = JSON.parse(readFileSync('public/data/rr/world.json', 'utf8')).spawn;
  check(/Ring Road/.test(rr.title) && rr.spawn[0] === own.x && rr.spawn[1] === own.z && rr.hud,
    `Ring Road boots its own world (${rr.title}, spawn ${rr.spawn})`);
  check(rr.walked > 3 && rr.seated, `Ring Road: the student walks and rides (${rr.walked} m, seated ${rr.seated}, camera ${rr.cam} m)`);
  await checkStallsApart(pg, 'Ring Road');
  check(rr.gl === 0 && rr.tris > 10_000, `Ring Road draws (${rr.calls} calls, ${rr.tris} triangles, GL error ${rr.gl})`);
  await pg.close();
};

// Placement, exhaustive: registered placements AND every ground-band collision
// prism from every builder (baked prims, metro, decks, canopy, props) vs drivable
// roads, plus spawn clearance. The guard booth (-208,302) regression must flag:
// if the audit ever loses a category again, this probe fails on the self-test.
const checkPlacement = async pg => {
  const placement = await pg.evaluate(() => window.pes.placementAudit());
  // Duplicate interiors: two specs furnishing the same hall (KIMS tower inside
  // the hospital podium) baked perpendicular chair grids over each other, and
  // lobby chairs carpeted whole plates (6,498 in the podium). Furniture pairs
  // sharing a spot, same-kind duplicate placements (twin lamp poles), and a
  // ground-floor seat census catch both classes.
  const dup = await pg.evaluate(() => {
    const pes = window.pes, F = pes.world.interior.furn ?? [], grid = new Map();
    let furnPairs = 0; const ex = [];
    F.forEach((f, i) => {
      for (let gx = -1; gx <= 1; gx++) for (let gz = -1; gz <= 1; gz++)
        for (const j of grid.get(`${Math.floor(f[1]) + gx},${Math.floor(f[2]) + gz},${f[4]}`) ?? []) {
          const g = F[j];
          if (f[0] !== 'mirror' && g[0] !== 'mirror' && Math.hypot(f[1] - g[1], f[2] - g[2]) < 0.35) { furnPairs++; if (ex.length < 3) /* mirror hangs over its basin on purpose */ ex.push(`${g[0]}/${f[0]}@${f[1]},${f[2]}`); }
        }
      const k = `${Math.floor(f[1])},${Math.floor(f[2])},${f[4]}`;
      if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i);
    });
    const byY = {};
    for (const f of F) if (f[0] === 'seat') byY[f[4]] = (byY[f[4]] ?? 0) + 1;
    const maxSeats = Math.max(0, ...Object.values(byY));
    const P = pes.props.userData.placements ?? [], pg2 = new Map(); let dupProps = 0; const dupEx = [];
    P.forEach((p, i) => {
      for (let gx = -1; gx <= 1; gx++) for (let gz = -1; gz <= 1; gz++)
        for (const j of pg2.get(`${Math.floor(p.x / 2) + gx},${Math.floor(p.z / 2) + gz}`) ?? []) {
          const q = P[j];
          if (q.kind === p.kind && Math.hypot(p.x - q.x, p.z - q.z) < 0.4) { dupProps++; dupEx.push(`${p.kind}@${p.x.toFixed(1)},${p.z.toFixed(1)}`); }
        }
      const k = `${Math.floor(p.x / 2)},${Math.floor(p.z / 2)}`;
      if (!pg2.has(k)) pg2.set(k, []); pg2.get(k).push(i);
    });
    // Ceiling fittings: furnishRoom placed a tube pair, then games/gym/ward
    // added a second pair 0.27 m away, dorms a third tube over the fan, and
    // lab fans sat exactly under the tubes (932 twin pairs + 323 fan-under-
    // tube on EC alone, run 9). Twin tubes and exact fan/tube coincidence
    // must stay zero.
    const lights = pes.world.interior.lights ?? [], fans = pes.world.interior.fans ?? [], lg = new Map();
    let twinTubes = 0;
    lights.forEach((L, i) => {
      for (let gx = -1; gx <= 1; gx++) for (let gz = -1; gz <= 1; gz++)
        for (const j of lg.get(`${Math.floor(L[0] / 2) + gx},${Math.floor(L[1] / 2) + gz}`) ?? []) {
          const q = lights[j];
          if (Math.abs(L[2] - q[2]) < 0.6 && Math.hypot(L[0] - q[0], L[1] - q[1]) < 0.8) twinTubes++;
        }
      const k = `${Math.floor(L[0] / 2)},${Math.floor(L[1] / 2)}`;
      if (!lg.has(k)) lg.set(k, []); lg.get(k).push(i);
    });
    let fanUnderTube = 0;
    for (const f of fans) for (const L of lights)
      if (Math.abs(f[2] - L[2]) < 0.6 && Math.hypot(f[0] - L[0], f[1] - L[1]) < 0.05) fanUnderTube++;
    return { furnPairs, ex, maxSeats, dupProps, dupEx, furn: F.length, twinTubes, fanUnderTube, lights: lights.length, fans: fans.length };
  });
  check(dup.furnPairs === 0 && dup.maxSeats < 900 && dup.dupProps === 0 && dup.twinTubes === 0 && dup.fanUnderTube === 0,
    `no duplicate interiors or twin props (${dup.furn} furniture, ${dup.furnPairs} overlapping pairs ${dup.ex.join(' ')}, max seats on one floor ${dup.maxSeats}, same-kind duplicate placements ${dup.dupProps} ${dup.dupEx.join(' ')}, twin tube lights ${dup.twinTubes}/${dup.lights}, fans under tubes ${dup.fanUnderTube}/${dup.fans})`);
  // Lamp poles: clear() nudges x/z off the carriageway, so base height must be
  // re-read there (60 EC poles floated/sank >0.25 m, worst 1.15 m) and no pole
  // may stand inside a building or in water (RR 134/620 in buildings, 6 in
  // water, run 15). Benches likewise sit on the terrain at their final x/z.
  const lamps = await pg.evaluate(() => {
    const pes = window.pes, W = pes.world, heightAt = pes.spatial.heightAt;
    const inPoly = (x, z, pts) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, zi] = pts[i], [xj, zj] = pts[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
    const obstacles = [...W.buildings, ...W.areas.filter(a => ['water', 'pool', 'court', 'bball', 'tennis', 'clay'].includes(a.kind))];
    const L = pes.props.userData.lamps ?? [];
    const yBad = L.filter(e => Math.abs(e[1] - heightAt(e[0], e[2])) > 0.05).length;
    const inside = L.filter(e => obstacles.some(o => inPoly(e[0], e[2], o.pts))).length;
    const B = pes.props.userData.benches ?? [];
    const benchBad = B.filter(b => Math.abs(b[1] - heightAt(b[0], b[2])) > 0.05).length;
    return { n: L.length, yBad, inside, benches: B.length, benchBad };
  });
  check(lamps.yBad === 0 && lamps.inside === 0 && lamps.benchBad === 0,
    `lamp poles grounded and outside buildings/water (${lamps.n} lamps, ${lamps.yBad} off-ground, ${lamps.inside} inside building/water/court, benches ${lamps.benchBad}/${lamps.benches} off-ground)`);
  // Interior placement depth (run 21): lab bench columns interpenetrated in
  // shallow labs (158 pairs EC), deep-plate classrooms baked curtains on
  // internal partitions (658/884 RR >1.2 m from the outline), furniture
  // poked through angled outline/core walls (centre-only put() check), and
  // the auditorium rake plate roofed the MRD stairwell at 0.37 m headroom.
  const interior = await pg.evaluate(() => {
    const W = window.pes.world, F = W.interior.furn ?? [], walls = W.interior.walls ?? [];
    const SIZE = { bench: [1.5, 1.0, 0.8], labdesk: [2.4, 1.55, 1.2], desk: [1.4, 1.65, 1.1], almirah: [1, 0.5, 1.95], sofa: [2, 0.85, 0.92], shelf: [2, 0.5, 2.1], rtable: [2.4, 2.1, 0.8], table: [1.9, 1.9, 0.85], ctable: [1.1, 1.1, 0.85], seat: [0.6, 0.55, 1.0], bed: [2.1, 0.95, 0.6], tt: [2.74, 1.53, 0.8], treadmill: [0.8, 1.9, 1.55], stall: [4.8, 1.4, 3.18], counter: [3.3, 0.85, 1.65], plant: [0.7, 0.7, 1.4], cooler: [0.6, 0.55, 1.82], bin: [0.4, 0.4, 0.6], carrom: [0.98, 2.1, 0.75], weights: [1.6, 0.5, 1.0], bench2: [1.4, 1.25, 1.3], net: [6.2, 0.05, 1.55], tdesk: [1.4, 1.35, 0.8] };
    // Lab bench pairs: same floor, centres closer than the 2.4 m bench width
    // across the room (along-row neighbours sit 1.9 m apart the other way, so
    // require the separation to run across the bench's width axis).
    let labOver = 0;
    const labs = F.filter(f => f[0] === 'labdesk');
    for (let i = 0; i < labs.length; i++) for (let j = i + 1; j < labs.length; j++) {
      const a = labs[i], b = labs[j];
      if (Math.abs(a[4] - b[4]) > 0.1) continue;
      const dx = b[1] - a[1], dz = b[2] - a[2], d = Math.hypot(dx, dz);
      if (d < 0.5 || d >= 2.35) continue;
      const across = Math.abs(dx * Math.cos(a[3]) - dz * Math.sin(a[3]));
      if (across > d * 0.8) labOver++;
    }
    // Curtains hang on the window wall, within ~1 m of a campus outline.
    const dseg = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz; let t = L ? ((x - a[0]) * dx + (z - a[1]) * dz) / L : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz); };
    const campus = W.buildings.filter(b => b.campus);
    let curtainFar = 0, curtains = 0;
    for (const [k, x, z] of F) {
      if (k !== 'curtain') continue;
      curtains++;
      let best = 1e9;
      for (const b of campus) for (let i = 0; i < b.pts.length; i++) best = Math.min(best, dseg(x, z, b.pts[i], b.pts[(i + 1) % b.pts.length]));
      if (best > 1.2) curtainFar++;
    }
    // Furniture footprint crossed by a wall segment, penetration >0.3 m.
    const grid = new Map();
    walls.forEach((wl, i) => {
      const L = Math.hypot(wl.b[0] - wl.a[0], wl.b[1] - wl.a[1]), steps = Math.max(1, Math.ceil(L / 5));
      const seen = new Set();
      for (let s = 0; s <= steps; s++) {
        const cx = Math.floor((wl.a[0] + (wl.b[0] - wl.a[0]) * s / steps) / 10), cz = Math.floor((wl.a[1] + (wl.b[1] - wl.a[1]) * s / steps) / 10);
        for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gz = cz - 1; gz <= cz + 1; gz++) {
          const k = gx + ',' + gz; if (seen.has(k)) continue; seen.add(k);
          if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i);
        }
      }
    });
    let wallDeep = 0; const wallEx = [];
    for (const [kind, x, z, rot, y] of F) {
      const s = SIZE[kind]; if (!s) continue;
      const hw = s[0] / 2, hd = s[1] / 2, cs = Math.cos(rot), sn = Math.sin(rot);
      let depth = 0;
      for (const wi of grid.get(Math.floor(x / 10) + ',' + Math.floor(z / 10)) ?? []) {
        const wl = walls[wi];
        if (wl.y1 < y + 0.15 || wl.y0 > y + s[2] - 0.1) continue;
        const loc = ([px, pz]) => { const dx = px - x, dz = pz - z; return [dx * cs - dz * sn, dx * sn + dz * cs]; };
        const A = loc(wl.a), B = loc(wl.b);
        for (let t = 0; t <= 1.001; t += 0.02) {
          const px = A[0] + (B[0] - A[0]) * t, pz = A[1] + (B[1] - A[1]) * t;
          if (Math.abs(px) < hw && Math.abs(pz) < hd) depth = Math.max(depth, Math.min(hw - Math.abs(px), hd - Math.abs(pz)));
        }
      }
      if (depth > 0.3) { wallDeep++; if (wallEx.length < 4) wallEx.push(`${kind}@${x},${z} ${depth.toFixed(2)}`); }
    }
    // Stair treads keep 2 m headroom to any plate above.
    const floors = W.interior.floors ?? [];
    const pip = (x, z, pts) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, zi] = pts[i], [xj, zj] = pts[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
    let lowHead = 0, treads = 0;
    for (const f of floors) {
      if (f.kind !== 'tread') continue;
      treads++;
      const cx = f.pts.reduce((s, p) => s + p[0], 0) / f.pts.length, cz = f.pts.reduce((s, p) => s + p[1], 0) / f.pts.length;
      let above = 1e9;
      for (const g of floors) {
        if (g.kind === 'tread' || g.kind === 'step' || g.y <= f.y + 0.3 || g.y >= above) continue;
        if (pip(cx, cz, g.pts)) above = g.y;
      }
      if (above < 1e8 && above - f.y < 2.0) lowHead++;
    }
    return { labOver, labs: labs.length, curtainFar, curtains, wallDeep, wallEx, lowHead, treads };
  });
  check(interior.labOver === 0 && interior.curtainFar === 0 && interior.wallDeep === 0 && interior.lowHead === 0,
    `interior placement depth (lab bench overlaps ${interior.labOver}/${interior.labs}, curtains off window wall ${interior.curtainFar}/${interior.curtains}, furniture >0.3 m through a wall ${interior.wallDeep} ${interior.wallEx.join(' ')}, stair treads under 2 m headroom ${interior.lowHead}/${interior.treads})`);
  // Nav graph (run 31): door links chose the nearest road node blind, so
  // walkers routed 82 m through the hospital block and 44 m through MRD;
  // OSM road stubs through buildings were walker routes too. An edge may
  // pass through a building only when both ends are inside it (interior
  // corridor/hall links); samples within 2.5 m of an end are door thresholds.
  const navBad = await pg.evaluate(() => {
    const W = window.pes.world, nodes = W.nav?.nodes ?? [], edges = W.nav?.edges ?? [];
    const pip = (x, z, pts) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, zi] = pts[i], [xj, zj] = pts[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
    const obstacles = [...W.buildings, ...W.areas.filter(a => a.kind === 'water' || a.kind === 'pool')]
      .map(o => { const xs = o.pts.map(p => p[0]), zs = o.pts.map(p => p[1]); return { pts: o.pts, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) }; })
      .filter(o => o.x1 - o.x0 < 300 && o.z1 - o.z0 < 300);
    let bad = 0, worst = 0; const ex = [];
    for (const [ai, bi] of edges) {
      const a = nodes[ai], b = nodes[bi], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 5.5) continue;
      const cand = obstacles.filter(o => Math.max(a[0], b[0]) >= o.x0 && Math.min(a[0], b[0]) <= o.x1 && Math.max(a[1], b[1]) >= o.z0 && Math.min(a[1], b[1]) <= o.z1
        && !(pip(a[0], a[1], o.pts) && pip(b[0], b[1], o.pts)));
      let hit = false;
      for (let s = 2.5; s <= L - 2.5 && !hit; s += 2) {
        const x = a[0] + (b[0] - a[0]) * s / L, z = a[1] + (b[1] - a[1]) * s / L;
        hit = cand.some(o => x >= o.x0 && x <= o.x1 && z >= o.z0 && z <= o.z1 && pip(x, z, o.pts));
      }
      if (hit) { bad++; worst = Math.max(worst, L); if (ex.length < 4) ex.push(`${a}->${b}`); }
    }
    return { bad, worst: Math.round(worst), ex, edges: edges.length, nodes: nodes.length };
  });
  // A few bad edges survive as connectivity bridges (courtyard doors whose
  // every road link crosses a wing); the bound catches a return to blind
  // door links / single-hub halls (EC was 21 bad, worst 82 m, run 31).
  check(navBad.bad <= 15 && navBad.worst <= 35,
    `nav edges rarely cut through buildings/water (${navBad.bad}/${navBad.edges} edges over ${navBad.nodes} nodes, worst ${navBad.worst} m ${navBad.ex.join(' ')})`);
  check(placement.violations === 0 && placement.guardRegression === 1,
    `no object intersects a drivable road (${placement.total} placed + ${placement.collision.total} collision prisms audited by ${JSON.stringify(placement.collision.byTag)}, ${placement.violations} violations, ${placement.allowed} parking-allowed, frontage ${placement.collision.frontage} nominal + ${placement.collision.frontageIntrusions} intrusions (worst ${JSON.stringify(placement.collision.frontageWorst?.slice(0, 3))}), spawn clearance ${placement.spawnClear} m, NPC spots in road ${placement.spotsInRoad}/${placement.spots} filtered, guard-booth regression flags ${placement.guardRegression}${placement.collision.worst.length ? `, worst ${JSON.stringify(placement.collision.worst.slice(0, 6))}` : ''}${placement.worst.length ? `, placed worst ${JSON.stringify(placement.worst.slice(0, 4))}` : ''})`);
};

// Panel buttons: the open panel's own handler hears them, never the one before it.
const checkPanelButtons = async pg => {
  const r = await pg.evaluate(() => {
    const G = window.pes.gameplay, panel = document.querySelector('.gp-panel'), heard = [];
    const press = sel => panel.querySelector(sel)?.click();
    G.openPanel('probe', '<button data-act="hi" data-extra="7"><span>x</span></button>', (act, d, b) => heard.push(`${act}${d.extra}${b.tagName}`));
    press('[data-act] span');
    G.openPanel('probe', '<button data-act="old">x</button><button data-close id="bye">x</button>');
    press('[data-act]');
    const kind = G.panelKind; press('#bye');
    return { heard, kind, left: G.panelKind };
  });
  check(r.heard.join() === 'hi7BUTTON' && r.kind === 'probe' && r.left === null,
    `panel buttons reach their own panel's handler and Close closes (heard ${r.heard.join()}, open ${r.kind}, then ${r.left})`);
};

// Phone: P opens it, every tab renders, a cheat toggles from its tab, and the
// save tab's "Open save menu" actually opens the slots (it was a dead button:
// data-saves had no click handler, found by the 2026-12-21 real-input hunt).
const checkPhone = async pg => {
  const phone = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay;
    pes.time(10); pes.tp(-20, 140, 0); pes.sim(0.2);
    const key = c => { window.dispatchEvent(new KeyboardEvent('keydown', { code: c, key: c.slice(3).toLowerCase() })); window.dispatchEvent(new KeyboardEvent('keyup', { code: c })); };
    key('KeyP'); pes.sim(0.2);
    const panel = document.querySelector('.gp-panel');
    const tabs = [...panel.querySelectorAll('[data-tab]')].map(b => b.dataset.tab);
    const seen = {};
    for (const t of tabs) {
      panel.querySelector(`[data-tab="${t}"]`)?.click(); pes.sim(0.1);
      seen[t] = panel.querySelector('[data-tab].on')?.dataset.tab === t && panel.textContent.length > 40;
    }
    panel.querySelector('[data-tab="cheats"]')?.click(); pes.sim(0.1);
    panel.querySelector('[data-cheat="BIGHEAD"]')?.click(); pes.sim(0.1);
    const cheatOn = G.cheats.has('BIGHEAD') && pes.player.mods.bigHead > 1;
    panel.querySelector('[data-cheat="BIGHEAD"]')?.click(); pes.sim(0.1);
    const cheatOff = !G.cheats.has('BIGHEAD') && pes.player.mods.bigHead === 1;
    panel.querySelector('[data-tab="save"]')?.click(); pes.sim(0.1);
    panel.querySelector('[data-saves]')?.click(); pes.sim(0.2);
    const savesKind = G.panelKind, slotBtns = panel.querySelectorAll('[data-save]').length;
    panel.querySelector('[data-save="2"]')?.click(); pes.sim(0.2);
    const slot2 = !!G.saves.slots['2'];
    key('Escape'); pes.sim(0.2);
    return { tabs, seen, cheatOn, cheatOff, savesKind, slotBtns, slot2, closed: panel.hidden };
  });
  check(phone.tabs.length === 6 && Object.values(phone.seen).every(Boolean) && phone.cheatOn && phone.cheatOff &&
    phone.savesKind === 'saves' && phone.slotBtns >= 3 && phone.slot2 && phone.closed,
    `phone tabs, cheat toggle and save menu (${phone.tabs.join(',')}, saves panel ${phone.savesKind} with ${phone.slotBtns} slots, slot 2 written ${phone.slot2})`);
};

// Every vehicle class through the real E/W/S path: fixture spawned free beside
// the player (prompt asserted lit), E mounts, W drives, S+Space stops, E gets
// off. Fixtures are fully removed (solids included) between classes -- merely
// teleporting one away leaves its collision prism behind and blocks the next.
const checkVehicles = async pg => {
  const classes = ['cycle', 'scooter', 'duke', 'hunter', 'mt15', 'guerrilla', 'rs457', 'panigale',
    's1000rr', 'hatch', 'sedan', 'suv', 'bus', 'f1', 'nascar'];
  for (const key of classes) {
    const r = await pg.evaluate(key => {
      const pes = window.pes, P = pes.player;
      if (P.vehicle) P.dismount();
      pes.time(10); pes.tp(-60, 220, 0);
      const v = pes.garage.spawn(key, -57.6, 220, 0);
      if (!v) return { key, err: 'spawn null' };
      v.fuel = 1; pes.sim(0.3); pes.frames(3, true);
      const prompt = document.getElementById('prompt')?.textContent ?? '';
      const press = c => window.dispatchEvent(new KeyboardEvent('keydown', { code: c }));
      press('KeyE'); pes.sim(1);
      const mounted = P.vehicle?.key ?? null;
      P.keys.add('KeyW'); pes.sim(2); P.keys.delete('KeyW');
      const kmh = P.vehicle ? Math.round(Math.abs(P.vehicle.v) * 3.6) : 0;
      P.keys.add('KeyS'); P.keys.add('Space'); pes.sim(3); P.keys.clear(); pes.sim(0.3);
      const stopped = Math.abs(P.vehicle?.v ?? 99);
      press('KeyE'); pes.sim(0.6);
      const exited = !P.vehicle;
      v.solids?.forEach(s => pes.spatial.cw.remove(s)); v.solids = null;
      pes.scene.remove(v.root);
      const i = pes.garage.live.indexOf(v); if (i >= 0) pes.garage.live.splice(i, 1);
      return { key, name: v.m.name, prompt, mounted, kmh, stopped: +stopped.toFixed(2), exited };
    }, key);
    check(r.mounted === key && r.kmh > 3 && r.stopped < 3 && r.exited,
      `vehicle ${key} enter/drive/stop/exit (${r.name ?? r.err}, prompt "${r.prompt}", ${r.kmh} km/h, stopped ${r.stopped} m/s)`);
  }
};

// Economy/missions/social depth (run 5): story missions pay once and unlock in
// order, social XP/friendship cannot be farmed by reopening the talk menu,
// bag cap does not eat cash, creative pauses rewards, 3-star escort works
// from a vehicle, needs/wallet clamps, cheat typing, mission timeout.
const checkEconomy = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, P = pes.player, G = pes.gameplay, S = G.state, R = {};
    const key = (code, k) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: k ?? code.slice(3).toLowerCase() })); window.dispatchEvent(new KeyboardEvent('keyup', { code })); };
    const panel = document.querySelector('.gp-panel');
    pes.time(10); pes.tp(-20, 140, 0); pes.sim(0.3);
    S.missionsDone = ['late-class']; S.cash = 1000; S.xp = 0;
    key('KeyP'); pes.sim(0.2);
    R.lockedDisabled = panel.querySelector('[data-mission="lake-cleanup"]')?.disabled;
    R.doneDisabled = panel.querySelector('[data-mission="late-class"]')?.disabled;
    panel.querySelector('[data-mission="lake-cleanup"]')?.click(); pes.sim(0.2);
    R.lockedStarted = G.missions.active?.def.id ?? null;
    key('Escape'); pes.sim(0.2);
    // Talk/notes XP + invite friendship farming (cast student staged, real F + number keys)
    pes.tp(-60, 220, 0); pes.sim(0.2);
    const mate = pes.crowd.cast[0];
    const stage = () => { mate.x = P.pos.x + 1.2; mate.z = P.pos.z + 0.5; mate.y = pes.crowd.groundAt(mate.x, mate.z, P.pos.y + 1); mate.down = false; mate.asleep = false; mate.wait = Math.max(mate.wait || 0, 3); };
    S.xp = 0; delete S.friends[mate.name];
    for (let i = 0; i < 5; i++) { stage(); key('KeyF'); pes.sim(0.15); key('Digit1', '1'); pes.sim(0.15); }
    R.talkXp5 = S.xp; R.talkFriend = S.friends[mate.name];
    S.friends[mate.name] = 12;
    for (let i = 0; i < 3; i++) { stage(); key('KeyF'); pes.sim(0.15); key('Digit6', '6'); pes.sim(0.15); stage(); key('KeyF'); pes.sim(0.15); key('Digit6', '6'); pes.sim(0.15); }
    R.inviteToggleFriend = S.friends[mate.name];
    S.xp = 0;
    for (let i = 0; i < 4; i++) { stage(); key('KeyF'); pes.sim(0.15); key('Digit2', '2'); pes.sim(0.15); }
    R.notesXp4 = S.xp;
    // Shop: bag cap + insufficient funds + eat from bag with I
    const shop = G.shops.shops[0];
    pes.tp(shop.x + 2, shop.z + 2, 0); pes.sim(0.3);
    S.cash = 500; S.inventory = { coffee: 99 };
    key('KeyF'); pes.sim(0.2);
    panel.querySelector('[data-pack="coffee"]')?.click(); pes.sim(0.2);
    R.capCash = S.cash; R.capInv = S.inventory.coffee;
    key('Escape'); pes.sim(0.2);
    S.cash = 5; S.inventory = { water: 1 }; S.thirst = 10; S.hunger = 90;
    key('KeyF'); pes.sim(0.2);
    R.insufficientDisabled = panel.querySelector('[data-buy="dosa"]')?.disabled;
    key('Escape'); pes.sim(0.2);
    key('KeyI', 'i'); pes.sim(0.2);
    R.ateFromBag = !S.inventory.water && S.thirst > 60;
    // Creative pauses rewards; side activity still records best time
    S.cash = 1000; S.xp = 0; P.creative = true;
    key('KeyP'); pes.sim(0.2);
    panel.querySelector('[data-mission="side-photo"]')?.click(); pes.sim(0.2);
    for (let i = 0; i < 3 && G.missions.active; i++) { const pt = G.missions.target(); pes.tp(pt.x, pt.z, 0); pes.sim(1.6); }
    R.creativePaid = S.cash - 1000; R.creativeXp = S.xp; R.sideBest = S.best['side-photo'] ?? null;
    P.creative = false;
    // 3-star settle from a vehicle: fine floored at wallet, escorted to gate
    const v = pes.garage.spawn('duke', P.pos.x + 2.4, P.pos.z, 0); v.fuel = 1; pes.sim(0.3);
    key('KeyE'); pes.sim(0.8);
    R.mounted = P.vehicle?.key ?? null;
    const pos0 = { x: P.pos.x, z: P.pos.z };
    S.cash = 1000; S.attention = 3; pes.sim(6);
    R.escortMoved = Math.round(Math.hypot(P.pos.x - pos0.x, P.pos.z - pos0.z));
    R.fineFloor = S.cash; // 1000 - 300 three-star fine
    R.starsReset = S.attention < 0.1; R.dismounted = !P.vehicle; R.vehicleAfter = P.vehicle?.key ?? null;
    // Corrupt needs in a save cannot NaN; needs clamp at 0
    const snap = G.saves.snapshot(); snap.state = { ...snap.state, hunger: 'x', thirst: undefined };
    G.saves.apply(snap); pes.sim(0.3);
    R.corruptFinite = Number.isFinite(S.hunger) && Number.isFinite(S.thirst);
    S.hunger = 0.01; pes.sim(3); R.needClamp = S.hunger >= 0 && S.hunger < 0.01;
    // Typed cheat toggles and pauses rewards; mission timeout fails cleanly
    const type = word => { for (const ch of word) key('Key' + ch, ch.toLowerCase()); };
    S.cash = 1000; type('BIGHEAD'); pes.sim(0.2);
    R.cheatOn = G.cheats.has('BIGHEAD'); G.earn(100, 'probe'); R.cheatEarnBlocked = S.cash === 1000;
    type('BIGHEAD'); pes.sim(0.2); R.cheatOff = !G.cheats.has('BIGHEAD');
    S.missionsDone = []; key('KeyP'); pes.sim(0.2);
    panel.querySelector('[data-mission="late-class"]')?.click(); pes.sim(0.2);
    R.nextStarted = G.missions.active?.def.id ?? null;
    if (G.missions.active) G.missions.active.timer = 0.4; // staged precondition; expiry is the system under test
    pes.tp(-300, -300, 0); pes.sim(1.2);
    R.timeoutFailed = !G.missions.active && !S.missionsDone.includes('late-class');
    // Driving off mid-fill cancels it with a refund (it used to fill remotely)
    const st = G.fuel.stations[0];
    const fv = pes.garage.spawn('duke', st.x + 5, st.z + 3, 0);
    pes.seat(fv);
    fv.vx = 0; fv.vz = 0; fv.fuel = 0.1; S.cash = 2000;
    key('KeyF'); pes.sim(0.2);
    panel.querySelector('[data-fuel="300"]')?.click(); pes.sim(0.4);
    R.fillStarted = !!G.fuel.filling; R.cashAfterPay = S.cash;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w' }));
    pes.sim(3);
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }));
    R.fillCancelled = !G.fuel.filling;
    R.fillRefund = S.cash - R.cashAfterPay;
    R.fuelAfterDriveOff = +fv.fuel.toFixed(2);
    if (P.vehicle) P.dismount(); pes.sim(0.3);
    // Academics (run 32): sit, F opens study, a full session with a refocused
    // distraction builds knowledge; the exam is locked below 40%, then five
    // correct answers grade S, pay the scholarship and spend the knowledge;
    // standing mid-session cancels and keeps partial gains.
    {
      const A = G.academics;
      S.cash = 1000; S.xp = 0; S.energy = 90; S.hunger = 90; S.thirst = 90;
      S.academics = { know: {}, exams: 0, bestGrade: null };
      let seated32 = false;
      for (const [x, y, z, rot] of P.benches) {
        pes.tp(x + Math.sin(rot) * 0.9, z + Math.cos(rot) * 0.9, 0); pes.sim(0.2); pes.frames(2, true);
        if (!P.benchNear((sx, sz) => pes.crowd?.occupied(sx, sz))) continue;
        key('KeyE'); pes.sim(0.4);
        if (P.seat) { seated32 = true; break; }
        if (P.vehicle) P.dismount();
      }
      key('KeyF'); pes.sim(0.2);
      const examLocked = panel.querySelector('[data-exam="dsa"]')?.disabled;
      panel.querySelector('[data-study="dsa"]')?.click(); pes.sim(0.2);
      const studying = A.studying;
      let refocused = false;
      for (let i = 0; i < 60 && A.studying; i++) {
        pes.sim(0.5);
        if (A.session?.distracted) { key('KeyF'); pes.sim(0.1); refocused = !A.session?.distracted; }
      }
      const knowAfterStudy = A.know('dsa'), xpAfterStudy = S.xp, energyAfterStudy = S.energy;
      S.academics.know.dsa = 80; // staged precondition; the exam loop is under test
      key('KeyF'); pes.sim(0.2);
      panel.querySelector('[data-exam="dsa"]')?.click(); pes.sim(0.2);
      let answered = 0;
      for (let i = 0; i < 5 && A.exam; i++) {
        panel.querySelector(`[data-answer="${A.exam.answer}"]`)?.click(); pes.sim(0.15); answered++;
        panel.querySelector('[data-next]')?.click(); pes.sim(0.15);
      }
      const examDone = { answered, cash: S.cash, know: A.know('dsa'), exams: S.academics.exams, grade: S.academics.bestGrade };
      key('KeyF'); pes.sim(0.2);
      panel.querySelector('[data-study="os"]')?.click(); pes.sim(2);
      const osBefore = A.know('os');
      key('KeyE'); pes.sim(0.4); // stand mid-session
      // Run 33: closing the exam panel (x) is walking out, not a soft-lock:
      // the exam object used to outlive its panel and every study/exam row
      // silently did nothing afterwards.
      S.academics.know.dsa = 80; S.energy = 90;
      key('KeyE'); pes.sim(0.4); // sit again
      key('KeyF'); pes.sim(0.2);
      panel.querySelector('[data-exam="dsa"]')?.click(); pes.sim(0.2);
      panel.querySelector(`[data-answer="${A.exam.answer}"]`)?.click(); pes.sim(0.15);
      panel.querySelector('.gp-close')?.click(); pes.sim(0.2);
      const walkoutExamGone = !A.exam && !G.panelOpen;
      key('KeyF'); pes.sim(0.2);
      panel.querySelector('[data-study="os"]')?.click(); pes.sim(0.4);
      const walkoutStudyAgain = A.studying;
      key('KeyE'); pes.sim(0.4); // stand, leave clean
      R.acad32 = { seated: seated32, examLocked, studying, refocused, walkoutExamGone, walkoutStudyAgain,
        knowAfterStudy: +knowAfterStudy.toFixed(1), xpAfterStudy, energyAfterStudy: +energyAfterStudy.toFixed(1),
        ...examDone, standCancels: !A.studying, osKept: +osBefore.toFixed(2), osAfter: +A.know('os').toFixed(2) };
    }
    // Run 34 (slice 5, new-systems interplay): academics under creative/cheats,
    // security escort vs an open exam, cricket/zombie/seat exclusivity.
    {
      const A = G.academics;
      const type = word => { for (const ch of word) key('Key' + ch, ch.toLowerCase()); };
      // Creative study used to bank persistent knowledge with no energy cost,
      // convertible to a scholarship later; a creative/cheat exam spent the
      // knowledge and paid nothing while the banner promised a scholarship.
      let seated34 = !!P.seat;
      for (const [x, y, z, rot] of seated34 ? [] : P.benches) {
        pes.tp(x + Math.sin(rot) * 0.9, z + Math.cos(rot) * 0.9, 0); pes.sim(0.2); pes.frames(2, true);
        if (!P.benchNear((sx, sz) => pes.crowd?.occupied(sx, sz))) continue;
        key('KeyE'); pes.sim(0.4);
        if (P.seat) { seated34 = true; break; }
        if (P.vehicle) P.dismount();
      }
      S.academics = { know: { dsa: 80 }, exams: 0, bestGrade: null };
      S.cash = 1000; S.energy = 90; S.attention = 0;
      P.creative = true;
      key('KeyF'); pes.sim(0.2);
      panel.querySelector('[data-study="os"]')?.click(); pes.sim(2);
      const creativeStudying = A.studying, creativeKnow = A.know('os');
      if (A.studying) { key('KeyE'); pes.sim(0.4); key('KeyE'); pes.sim(0.4); } // stand, sit again
      if (!G.panelOpen) { key('KeyF'); pes.sim(0.2); }
      panel.querySelector('[data-exam="dsa"]')?.click(); pes.sim(0.2);
      const creativeExam = !!A.exam;
      if (A.exam) panel.querySelector('[data-walkout]')?.click(), pes.sim(0.2);
      if (G.panelOpen) { key('Escape'); pes.sim(0.2); }
      P.creative = false;
      type('BIGHEAD'); pes.sim(0.2);
      key('KeyF'); pes.sim(0.2);
      panel.querySelector('[data-study="os"]')?.click(); pes.sim(0.5);
      const cheatStudying = A.studying;
      if (A.studying) { key('KeyE'); pes.sim(0.4); key('KeyE'); pes.sim(0.4); }
      if (G.panelOpen) { key('Escape'); pes.sim(0.2); }
      type('BIGHEAD'); pes.sim(0.2); // cheat off
      // Security settle used to fine + escort-teleport behind the exam panel:
      // the paper stayed open at the gate. It must defer while a panel is up,
      // then settle once the player walks out.
      if (!P.seat) { key('KeyE'); pes.sim(0.4); }
      key('KeyF'); pes.sim(0.2);
      panel.querySelector('[data-exam="dsa"]')?.click(); pes.sim(0.2);
      const examPos = { x: P.pos.x, z: P.pos.z };
      S.cash = 1000; S.attention = 3; pes.sim(6);
      const escortBehindExam = { moved: Math.round(Math.hypot(P.pos.x - examPos.x, P.pos.z - examPos.z)),
        cash: S.cash, examAlive: !!A.exam, panel: G.panelKind };
      panel.querySelector('[data-walkout]')?.click(); pes.sim(0.2);
      pes.sim(6);
      const escortAfterWalkout = { cash: S.cash, stars: +S.attention.toFixed(2) };
      // Cricket must not start during an outbreak, and sitting on a bench must
      // not make the horde unable to tag you (vehicle escape is the design).
      const g = G.cricket.ground;
      pes.tp(g.x, g.z, 0); pes.sim(0.3);
      type('ZOMBIEPES'); pes.sim(0.5);
      const zombieOn = G.zombie.active;
      key('KeyF'); pes.sim(0.3);
      const cricketDuringZombie = G.cricket.active;
      if (G.panelOpen) { key('Escape'); pes.sim(0.2); }
      let seatTagged = null;
      for (const [x, y, z, rot] of P.benches) {
        pes.tp(x + Math.sin(rot) * 0.9, z + Math.cos(rot) * 0.9, 0); pes.sim(0.2); pes.frames(2, true);
        if (!P.benchNear((sx, sz) => pes.crowd?.occupied(sx, sz))) continue;
        key('KeyE'); pes.sim(0.4);
        if (P.seat) break;
        if (P.vehicle) P.dismount();
      }
      if (P.seat && G.zombie.active) {
        pes.sim(2.5); // outlast the spawn invulnerability
        const z = pes.crowd.list.find(p => p.zombie);
        if (z) { // staged precondition: a zombie at the bench; the tag is under test
          z.x = P.pos.x + 0.8; z.z = P.pos.z; z.y = P.pos.y; z._zStumble = 0;
          pes.sim(3);
          seatTagged = G.zombie.score.hearts;
        }
      }
      type('ZOMBIEPES'); pes.sim(0.3); // outbreak off, cure everyone
      if (P.seat) { key('KeyE'); pes.sim(0.3); }
      R.run34 = { seated34, creativeStudying, creativeKnow: +creativeKnow.toFixed(2), creativeExam,
        knowAfterCreativeExam: A.know('dsa'), cheatStudying, cheatOff: !G.cheats.has('BIGHEAD'),
        escortBehindExam, escortAfterWalkout, zombieOn, cricketDuringZombie, seatTagged,
        zombieOff: !G.zombie.active };
    }
    // Run 36 (god-mode feature): group lunch end to end through real input —
    // F talk, 8 plans, group follows in formation to the nearest food spot,
    // treat paid on arrival, eating completes for needs/friendship/XP,
    // cooldown blocks re-plan farming, cancel/walk-away release everyone.
    {
      const L = G.lunch;
      const type36 = word => { for (const ch of word) key('Key' + ch, ch.toLowerCase()); };
      if (P.seat) { key('KeyE'); pes.sim(0.3); }
      if (P.vehicle) P.dismount();
      P.creative = false; S.attention = 0; S.missionsDone = G.missions.STORY.map(m => m.id);
      const lead = pes.crowd.cast[0], lead2 = pes.crowd.cast[1];
      const stageAt = p => { p.x = P.pos.x + 1.2; p.z = P.pos.z + 0.5; p.y = pes.crowd.groundAt(p.x, p.z, P.pos.y + 1);
        p.down = false; p.asleep = false; p.zombie = false; p.lunch = false; p.wait = Math.max(p.wait || 0, 3); };
      const planWith = p => { stageAt(p); key('KeyF'); pes.sim(0.15); key('Digit8', '8'); pes.sim(0.2); };
      // Stage two recruitable students nearby (the spot is quiet; ambient
      // eligibility is not what is under test, recruitment is).
      const stageExtras = () => {
        const cands = pes.crowd.list.filter(p => !p.cast && !p.vendor && !p.queue && !p.smoke && !p.lunch).slice(0, 2);
        cands.forEach((p, i) => { p.x = P.pos.x + 3 + i * 1.5; p.z = P.pos.z - 2; p.y = pes.crowd.groundAt(p.x, p.z, P.pos.y + 1);
          p.down = false; p.asleep = false; p.zombie = false; p.engaged = false; p.poseKind = null;
          p.following = false; p.mode = 'walk'; p.wait = 3; });
      };
      pes.tp(-60, 220, 0); pes.sim(0.3);
      S.cash = 1000; S.xp = 0; S.hunger = 40; S.thirst = 40; S.energy = 50;
      S.friends[lead.name] = 20; S.friends[lead2.name] = 20;
      // Cancel path first (no cooldown): plan, then talk to the lead and call it off.
      planWith(lead);
      const planned = L.active && L.state.phase === 'escort';
      const objectiveShown = document.querySelector('.gp-objective').textContent.includes('GROUP LUNCH');
      planWith(lead);
      const cancelled = !L.active && !lead.lunch && S.cash === 1000;
      // Plan again for real; mission/zombie must refuse over lunch.
      stageExtras(); planWith(lead);
      const members = pes.crowd.list.filter(p => p.lunch);
      const recruited = L.active && members.length >= 2 && members.includes(lead);
      const cost = L.state?.cost ?? 0;
      const missionRefused = G.missions.start('side-photo') === false && !G.missions.active;
      type36('ZOMBIEPES'); pes.sim(0.3);
      const zombieRefused = !G.zombie.active && !G.cheats.has('ZOMBIEPES');
      // Formation follow: teleport the player 25 m off; the group must come
      // to them (visibly move, not stack on one point).
      const leadFrom = { x: lead.x, z: lead.z };
      pes.tp(P.pos.x + 25, P.pos.z, 0); pes.sim(4);
      const leadMoved = Math.hypot(lead.x - leadFrom.x, lead.z - leadFrom.z);
      const leadNear = Math.hypot(lead.x - P.pos.x, lead.z - P.pos.z);
      let minPair = Infinity;
      const grp = pes.crowd.list.filter(p => p.lunch);
      for (let i = 0; i < grp.length; i++) for (let j = i + 1; j < grp.length; j++)
        minPair = Math.min(minPair, Math.hypot(grp[i].x - grp[j].x, grp[i].z - grp[j].z));
      // Arrive at the food spot with the group pinned near (staged
      // precondition); lunch starts and the treat is paid.
      const shop = G.shops.shops.find(sh => sh.name === L.state?.shop) ?? G.shops.shops[0];
      // Pin the group at the shop BEFORE teleporting: teleporting away from
      // the lead first is ditching them, and lunch rightly cancels.
      grp.forEach((p, i) => { p.x = shop.x + 3 + i; p.z = shop.z + 3; p.y = pes.crowd.groundAt(p.x, p.z, P.pos.y + 1); p.asleep = false; });
      pes.tp(shop.x + 2, shop.z + 2, 0); pes.sim(1);
      const eating = L.active && L.state.phase === 'eat';
      const cashAfterTreat = S.cash;
      // Panel open freezes the lunch timer.
      const t0 = L.state?.t ?? -1;
      key('KeyP'); pes.sim(3);
      const frozenT = L.state?.t ?? -1;
      key('Escape'); pes.sim(0.2);
      for (let i = 0; i < 60 && L.active; i++) pes.sim(0.5);
      const completed = !L.active && !lead.lunch;
      const after = { hunger: S.hunger, thirst: S.thirst, energy: S.energy, xp: S.xp,
        friend: S.friends[lead.name], lunches: S.lunches ?? 0 };
      // Cooldown: same lead cannot be farmed straight back to lunch.
      pes.tp(-60, 220, 0); pes.sim(0.3);
      planWith(lead);
      const cooldownBlocks = !L.active;
      lead.x += 40; lead.wait = 30; // park the first lead: F must talk to lead2, not re-hit the cooldown
      // Creative refusal (fresh lead, so it is the rewards gate, not cooldown).
      P.creative = true; planWith(lead2);
      const creativeRefused = !L.active;
      P.creative = false;
      // Unaffordable treat refused up front, wallet untouched.
      S.cash = 10; planWith(lead2);
      const brokeRefused = !L.active && S.cash === 10;
      // Walk away mid-lunch: treat forfeited, no friendship, group released.
      S.cash = 1000; stageExtras(); planWith(lead2);
      const shop2 = G.shops.shops.find(sh => sh.name === L.state?.shop) ?? G.shops.shops[0];
      pes.crowd.list.filter(p => p.lunch).forEach((p, i) => { p.x = shop2.x + 3 + i; p.z = shop2.z + 3;
        p.y = pes.crowd.groundAt(p.x, p.z, P.pos.y + 1); p.asleep = false; });
      pes.tp(shop2.x + 2, shop2.z + 2, 0); pes.sim(1);
      const eating2 = L.active && L.state.phase === 'eat';
      const cashEating2 = S.cash;
      pes.tp(P.pos.x + 30, P.pos.z, 0); pes.sim(0.6);
      const walkedAway = !L.active && !lead2.lunch && S.friends[lead2.name] === 20;
      R.lunch36 = { planned, objectiveShown, cancelled, recruited, members: members.length, cost,
        missionRefused, zombieRefused, leadMoved: +leadMoved.toFixed(1), leadNear: +leadNear.toFixed(1),
        minPair: +minPair.toFixed(2), eating, cashAfterTreat, frozen: Math.abs(frozenT - t0) < 0.1,
        completed, ...after, cooldownBlocks, creativeRefused, brokeRefused, eating2, cashEating2, walkedAway };
    }
    // Run 37 (slice 1, real-input interplay): panel-close state leaks and
    // objective-owner exclusivity the earlier slices did not drive — Esc/x
    // out of a talk, inviting a lunch member to follow, and starting a
    // mission / outbreak over a study session or exam paper.
    {
      const A = G.academics, L = G.lunch;
      const type37 = word => { for (const ch of word) key('Key' + ch, ch.toLowerCase()); };
      if (P.seat) { key('KeyE'); pes.sim(0.3); }
      if (P.vehicle) P.dismount();
      P.creative = false; S.attention = 0; S.cash = 1000; S.energy = 90;
      const mate = pes.crowd.cast[2];
      S.friends[mate.name] = 20;
      const stageMate = () => { mate.x = P.pos.x + 1.2; mate.z = P.pos.z + 0.5;
        mate.y = pes.crowd.groundAt(mate.x, mate.z, P.pos.y + 1);
        mate.down = false; mate.asleep = false; mate.zombie = false; mate.lunch = false;
        mate.poseKind = null; mate.following = false; mate.wait = Math.max(mate.wait || 0, 3); };
      pes.tp(-60, 220, 0); pes.sim(0.3);
      // Esc out of the talk panel: the student must go back to their routine,
      // not stand engaged (facing the player, excluded from queues/horde/
      // lunch) for the rest of the session. Same for the x button.
      stageMate(); key('KeyF'); pes.sim(0.15);
      const talkOpened = G.panelKind === 'talk' && mate.engaged;
      key('Escape'); pes.sim(0.3);
      const escDisengaged = !G.panelOpen && !mate.engaged && !pes.crowd.engagedP;
      stageMate(); key('KeyF'); pes.sim(0.15);
      panel.querySelector('.gp-close')?.click(); pes.sim(0.3);
      const xDisengaged = !G.panelOpen && !mate.engaged && !pes.crowd.engagedP;
      // Inviting a lunch member to hang out made them the follower: the
      // follow step outranks the lunch formation goto, and mounting a bike
      // then put the lead pillion (poseKind) and cancelled lunch outright.
      stageMate(); key('KeyF'); pes.sim(0.15); key('Digit8', '8'); pes.sim(0.2);
      const lunchPlanned = L.active && mate.lunch;
      pes.crowd.list.filter(p => p.lunch && p !== mate).forEach((p, i) => { p.x = P.pos.x + 6 + i; p.z = P.pos.z + 6; });
      stageMate(); mate.lunch = true; // stageMate clears it; the plan is the state under test
      key('KeyF'); pes.sim(0.15); key('Digit6', '6'); pes.sim(0.3);
      const inviteRefused = L.active && mate.lunch && G.social.follower !== mate && !mate.following;
      stageMate(); mate.lunch = true;
      key('KeyF'); pes.sim(0.15); key('Digit8', '8'); pes.sim(0.2); // call lunch off, leave clean
      const lunchCalledOff = !L.active && !mate.lunch;
      // A mission or outbreak started from the phone over a study session
      // used to kill the session on the next tick ("something came up") and
      // blank the new objective; typed ZOMBIEPES over an exam paper closed
      // it as a walk-out. The objective owner refuses instead.
      let seated37 = false;
      for (const [x, y, z, rot] of P.benches) {
        pes.tp(x + Math.sin(rot) * 0.9, z + Math.cos(rot) * 0.9, 0); pes.sim(0.2); pes.frames(2, true);
        if (!P.benchNear((sx, sz) => pes.crowd?.occupied(sx, sz))) continue;
        key('KeyE'); pes.sim(0.4);
        if (P.seat) { seated37 = true; break; }
        if (P.vehicle) P.dismount();
      }
      S.academics = { know: { dsa: 80 }, exams: 0, bestGrade: null };
      key('KeyF'); pes.sim(0.2);
      panel.querySelector('[data-study="cn"]')?.click(); pes.sim(0.2);
      const studying37 = A.studying;
      key('KeyP'); pes.sim(0.2);
      panel.querySelector('[data-mission="side-photo"]')?.click(); pes.sim(0.3);
      const missionOverStudy = { active: !!G.missions.active, studying: A.studying };
      if (G.missions.active) G.missions.abandon(true);
      if (G.panelOpen) { key('Escape'); pes.sim(0.2); }
      if (!A.studying && P.seat) { key('KeyF'); pes.sim(0.2); panel.querySelector('[data-study="cn"]')?.click(); pes.sim(0.2); }
      key('KeyP'); pes.sim(0.2);
      panel.querySelector('[data-tab="cheats"]')?.click(); pes.sim(0.2);
      panel.querySelector('[data-cheat="ZOMBIEPES"]')?.click(); pes.sim(0.3);
      const zombieOverStudy = { active: G.zombie.active, cheat: G.cheats.has('ZOMBIEPES'), studying: A.studying };
      if (G.zombie.active) type37('ZOMBIEPES'), pes.sim(0.3);
      if (G.panelOpen) { key('Escape'); pes.sim(0.2); }
      if (A.studying) { key('KeyE'); pes.sim(0.4); key('KeyE'); pes.sim(0.4); } // stand, sit again
      if (!P.seat) { key('KeyE'); pes.sim(0.4); }
      key('KeyF'); pes.sim(0.2);
      panel.querySelector('[data-exam="dsa"]')?.click(); pes.sim(0.2);
      const examOpen = !!A.exam && G.panelKind === 'exam';
      type37('ZOMBIEPES'); pes.sim(0.3);
      const zombieOverExam = { active: G.zombie.active, cheat: G.cheats.has('ZOMBIEPES'),
        examAlive: !!A.exam, panel: G.panelKind };
      if (G.zombie.active) type37('ZOMBIEPES'), pes.sim(0.3);
      if (A.exam) panel.querySelector('[data-walkout]')?.click(), pes.sim(0.2);
      if (G.panelOpen) { key('Escape'); pes.sim(0.2); }
      if (P.seat) { key('KeyE'); pes.sim(0.3); }
      R.run37 = { talkOpened, escDisengaged, xDisengaged, lunchPlanned, inviteRefused, lunchCalledOff,
        seated37, studying37, missionOverStudy, zombieOverStudy, examOpen, zombieOverExam,
        clean: !G.zombie.active && !G.missions.active && !L.active && !A.studying && !A.exam };
    }

    // Run 39 (god-mode feature): sem-hall guest talk end to end — sit in a
    // taken auditorium seat (occupant gets up), F opens the talk board,
    // attend, note all three points with F, mission refuses over the talk,
    // Q&A pays knowledge + XP, cooldown + creative refuse, slip-out cancels.
    {
      const SEM = G.seminar;
      if (P.seat) { key('KeyE'); pes.sim(0.3); }
      if (P.vehicle) P.dismount();
      P.creative = false; S.attention = 0; S.energy = 90; S.hunger = 90;
      S.academics = { know: {}, exams: 0, bestGrade: null };
      S.seminars = { attended: 0, best: 0, nextAt: 0 }; S.xp = 0;
      const v = SEM.venue;
      const spots39 = pes.world.spots.filter(q => q.k === 'sit' && q.y > v.y0 + 0.5 && q.y < v.y1
        && Math.hypot(q.x - v.x, q.z - v.z) < v.r)
        .sort((a, b) => a.y - b.y || Math.hypot(a.x - v.x, a.z - v.z) - Math.hypot(b.x - v.x, b.z - v.z));
      const sitInHall = () => {
        // Front rows first (floor in front at seat height); the very first
        // seat's staging point is inside the stage solid and ejects the
        // player, so try seats until one takes, like the academics loop.
        for (const spot of spots39.slice(0, 12)) {
          P.place(spot.x + Math.sin(spot.f) * 0.9, spot.z + Math.cos(spot.f) * 0.9, 0, spot.y);
          pes.sim(0.2); key('KeyE'); pes.sim(0.4);
          if (P.seat && SEM.near()) return true;
          if (P.seat) { key('KeyE'); pes.sim(0.3); }
        }
        return false;
      };
      const seated39 = sitInHall();
      const occupantUp = !pes.crowd.list.some(q => q.mode === 'sit'
        && Math.abs(q.x - P.pos.x) < 0.42 && Math.abs(q.z - P.pos.z) < 0.42);
      key('KeyF'); pes.sim(0.2);
      const boardOpen = G.panelKind === 'seminar' && !!panel.querySelector('[data-attend]');
      // Slip out mid-talk first: no credit, no attendance.
      panel.querySelector('[data-attend]')?.click(); pes.sim(2);
      const talking = SEM.active && SEM.state.phase === 'talk';
      key('KeyE'); pes.sim(0.4); // stand = slip out
      const slipOut = !SEM.active && S.seminars.attended === 0;
      // Full talk: note every point, mission must refuse, Q&A pays out.
      const reseated = sitInHall();
      key('KeyF'); pes.sim(0.2);
      panel.querySelector('[data-attend]')?.click(); pes.sim(0.2);
      const missionRefused39 = G.missions.start('side-photo') === false && !G.missions.active && SEM.active;
      let noted = 0;
      for (let i = 0; i < 120 && SEM.active && SEM.state.phase === 'talk'; i++) {
        pes.sim(0.5);
        if (SEM.state?.noteWindow) { key('KeyF'); pes.sim(0.1); noted = SEM.state.notes; }
      }
      const qaOpen = SEM.active && SEM.state.phase === 'qa' && G.panelKind === 'seminar-qa';
      const attention = SEM.state?.attention ?? 0, subject = SEM.state?.subject;
      let answered39 = 0;
      for (let i = 0; i < 2 && SEM.active; i++) {
        panel.querySelector(`[data-answer="${SEM.state.answer}"]`)?.click(); pes.sim(0.15); answered39++;
        panel.querySelector('[data-next]')?.click(); pes.sim(0.15);
      }
      const done39 = { active: SEM.active, attended: S.seminars.attended, best: S.seminars.best,
        know: G.academics.know(subject), xp: S.xp, energy: +S.energy.toFixed(1),
        cooldown: S.seminars.nextAt > Date.now() };
      // Cooldown: the board shows the wait and attend is disabled.
      key('KeyF'); pes.sim(0.2);
      const cooldownBlocks39 = panel.querySelector('[data-attend]')?.disabled === true && !SEM.active;
      key('Escape'); pes.sim(0.2);
      // Creative refusal (cooldown cleared, so it is the rewards gate).
      S.seminars.nextAt = 0; P.creative = true;
      key('KeyF'); pes.sim(0.2);
      panel.querySelector('[data-attend]')?.click(); pes.sim(0.3);
      const creativeRefused39 = !SEM.active && S.seminars.attended === 1;
      if (G.panelOpen) { key('Escape'); pes.sim(0.2); }
      P.creative = false;
      if (P.seat) { key('KeyE'); pes.sim(0.3); }
      R.seminar39 = { seated39, occupantUp, boardOpen, talking, slipOut, reseated,
        missionRefused39, noted, qaOpen, attention, answered39, ...done39,
        cooldownBlocks39, creativeRefused39 };
    }
    // Run 40 (interior seats): seated root at floor level (was sunk
    // 0.5 m), stand-up exits beside the seat at floor level (was into
    // the desk / ejected), vacated occupant reseats after player leaves.
    {
      if (P.seat) { key('KeyE'); pes.sim(0.3); }
      const hall = pes.world.spots.filter(q => q.k === 'sit' && q.y > 1.5 && q.y < 2.4
        && Math.hypot(q.x - 183, q.z + 245) < 58).sort((a, b) => b.y - a.y);
      let seat40 = null;
      for (const spot of hall.slice(0, 10)) {
        const occ = pes.crowd.list.find(q => q.mode === 'sit' && Math.abs(q.x - spot.x) < 0.42
          && Math.abs(q.z - spot.z) < 0.42 && Math.abs(q.y - spot.y) < 1.2);
        P.place(spot.x - Math.sin(spot.f) * 0.9, spot.z - Math.cos(spot.f) * 0.9, 0, spot.y + 0.6);
        pes.sim(0.25); key('KeyE'); pes.sim(0.3);
        if (!P.seat) continue;
        // Root vs the baked spot actually sat in (nearest seat may be a
        // neighbouring row, not the staging target).
        const baked = pes.world.spots.find(q => q.k === 'sit'
          && Math.hypot(q.x - P.seat.x, q.z - P.seat.z) < 0.15);
        const dy = baked ? +(P.pos.y - baked.y).toFixed(2) : 99;
        const sx = P.pos.x, sz = P.pos.z, sy = P.seat.y;
        key('KeyE'); pes.sim(0.5);
        const exitD = +Math.hypot(P.pos.x - sx, P.pos.z - sz).toFixed(2);
        const exitDy = +(P.pos.y - sy).toFixed(2);
        P.place(spot.x + 14, spot.z + 14, 0, spot.y + 0.6); pes.sim(0.2);
        const occ2 = baked && pes.crowd.list.find(q => q.home
          && Math.hypot(q.home.x - baked.x, q.home.z - baked.z) < 0.15);
        for (let t = 0; t < 20 && occ2 && occ2.mode !== 'sit'; t += 0.5) pes.sim(0.5);
        seat40 = { dy, exitD, exitDy, occReseated: !!occ2 && occ2.mode === 'sit'
          && Math.hypot(occ2.x - baked.x, occ2.z - baked.z) < 0.3 };
        break;
      }
      R.seat40 = seat40;
    }
    // Run 42 (slice 5, economy/social depth): friendship is gated
    // progression (invite/lunch at 12), so social actions must not pay it
    // while cheats/creative pause rewards; a completed lunch must cool
    // down everyone who ate, not only the lead (rotating the lead among
    // the same group farmed +6 each), and that cooldown must persist in
    // state like the seminar one; a selfie must not teleport a seated
    // student out of their seat into mid-air beside the player.
    {
      if (P.seat) { key('KeyE'); pes.sim(0.3); }
      if (P.vehicle) P.dismount();
      pes.tp(-60, 220, 0); pes.sim(0.3);
      const stage42 = p => { p.x = P.pos.x + 1.2; p.z = P.pos.z + 0.5;
        p.y = pes.crowd.groundAt(p.x, p.z, P.pos.y + 1);
        p.down = false; p.asleep = false; p.zombie = false; p.lunch = false;
        p.mode = 'walk'; p.poseKind = null; p.wait = Math.max(p.wait || 0, 3); };
      const clearNear42 = keep => { for (const q of pes.crowd.list) {
        if (q !== keep && Math.hypot(q.x - P.pos.x, q.z - P.pos.z) < 8) { q.x += 40; q.z += 40; } } };
      const act42 = (p, digit, clear = true) => { stage42(p); if (clear) clearNear42(p); key('KeyF'); pes.sim(0.15);
        const opened = panel.textContent.includes(p.name);
        key('Digit' + digit, String(digit)); pes.sim(0.2); return opened; };
      // Creative: talk/notes/compliment/give/invite/selfie pay no friendship.
      const pal = pes.crowd.cast[6];
      S.friends[pal.name] = 12; S.xp = 0; S.inventory = { water: 1 }; S.attention = 0;
      P.creative = true;
      const opened42 = [1, 2, 4, 5, 6, 7].map(d => act42(pal, d));
      const creativeFriend = S.friends[pal.name], creativeSocialXp = S.xp;
      G.social.setFollower(null); P.creative = false;
      // Cheat on: talk pays no friendship either; cheat off: it pays again
      // (the creative attempts must not have eaten the cooldowns).
      const pal2 = pes.crowd.cast[7];
      S.friends[pal2.name] = 12;
      for (const ch of 'BIGHEAD') key('Key' + ch, ch.toLowerCase());
      pes.sim(0.2);
      act42(pal2, 1);
      const cheatFriend = S.friends[pal2.name];
      for (const ch of 'BIGHEAD') key('Key' + ch, ch.toLowerCase());
      pes.sim(0.2);
      act42(pal, 1);
      const cleanFriendAfter = S.friends[pal.name];
      // Lunch rotation: complete a lunch, then immediately plan with a
      // non-lead member who ate — must be cooled down too, in state.
      const L = G.lunch, lead42 = pes.crowd.cast[3];
      S.cash = 2000; S.friends[lead42.name] = 20;
      [pes.crowd.cast[4], pes.crowd.cast[5]].forEach((p, i) => {
        p.x = P.pos.x + 2.5 + i; p.z = P.pos.z - 2;
        p.y = pes.crowd.groundAt(p.x, p.z, P.pos.y + 1);
        p.down = false; p.asleep = false; p.zombie = false; p.engaged = false;
        p.poseKind = null; p.following = false; p.mode = 'walk'; p.wait = 3; });
      act42(lead42, 8, false); // extras staged near must stay recruitable
      const grp42 = pes.crowd.list.filter(p => p.lunch);
      const mate42 = grp42.find(p => p !== lead42) ?? null;
      const shop42 = G.shops.shops.find(sh => sh.name === L.state?.shop) ?? G.shops.shops[0];
      grp42.forEach((p, i) => { p.x = shop42.x + 3 + i; p.z = shop42.z + 3;
        p.y = pes.crowd.groundAt(p.x, p.z, P.pos.y + 1); p.asleep = false; });
      pes.tp(shop42.x + 2, shop42.z + 2, 0); pes.sim(1);
      for (let i = 0; i < 60 && L.active; i++) pes.sim(0.5);
      const lunchDone42 = !L.active && !!mate42;
      const cdPersisted = !!mate42 && Object.values(S.lunchCd ?? {}).some(v => v > Date.now());
      let rotationBlocked = false;
      if (mate42) {
        S.friends[mate42.name] = 20;
        pes.tp(-60, 220, 0); pes.sim(0.3);
        act42(mate42, 8);
        rotationBlocked = !L.active;
        if (L.active) L.cancel(null, null);
      }
      // Selfie with a seated student: they stay in their seat.
      pes.tp(-60, 220, 0); pes.sim(0.3);
      const sitter = pes.crowd.cast[8];
      sitter.x = P.pos.x + 1.2; sitter.z = P.pos.z + 0.5;
      sitter.y = pes.crowd.groundAt(sitter.x, sitter.z, P.pos.y + 1);
      sitter.mode = 'sit'; sitter.homeMode = 'sit';
      sitter.home = { x: sitter.x, z: sitter.z, facing: sitter.facing };
      sitter.down = false; sitter.asleep = false; sitter.zombie = false; sitter.lunch = false;
      sitter.wait = 30; clearNear42(sitter);
      const sitFrom = { x: sitter.x, z: sitter.z };
      key('KeyF'); pes.sim(0.15);
      const sitterTalk = panel.textContent.includes(sitter.name);
      key('Digit7', '7'); pes.sim(0.3);
      const sitterMoved = +Math.hypot(sitter.x - sitFrom.x, sitter.z - sitFrom.z).toFixed(2);
      sitter.mode = 'walk'; sitter.homeMode = 'walk';
      R.run42 = { opened42, creativeFriend, creativeSocialXp, cheatFriend,
        cleanFriendAfter, lunchDone42, mate: mate42?.name ?? null,
        cdPersisted, rotationBlocked, sitterTalk, sitterMoved,
        sitterMode: sitter.mode };
    }
    // Run 43 (god-mode feature): coffee date end to end through real
    // input — F talk, 9 asks (friendship 20+ gate, creative/broke
    // refused), partner walks beside you, mission/zombie refuse over
    // it, arrival pays Rs120 and opens three conversation rounds,
    // warm picks land chemistry 6/6 for friendship/XP, cooldown
    // blocks the re-ask, and Esc mid-chat cuts it short for partial
    // credit with the cooldown still set.
    {
      const D = G.dating;
      const type43 = word => { for (const ch of word) key('Key' + ch, ch.toLowerCase()); };
      if (P.seat) { key('KeyE'); pes.sim(0.3); }
      if (P.vehicle) P.dismount();
      P.creative = false; S.attention = 0; S.cash = 1000; S.xp = 0;
      S.hunger = 40; S.thirst = 40; S.energy = 50;
      const partner = pes.crowd.cast[9], partner2 = pes.crowd.cast[10], partner3 = pes.crowd.cast[11];
      const stage43 = p => { p.x = P.pos.x + 1.2; p.z = P.pos.z + 0.5;
        p.y = pes.crowd.groundAt(p.x, p.z, P.pos.y + 1);
        p.down = false; p.asleep = false; p.zombie = false; p.lunch = false; p.date = false;
        p.mode = 'walk'; p.poseKind = null; p.queue = false; p.wait = Math.max(p.wait || 0, 3);
        for (const q of pes.crowd.list)
          if (q !== p && Math.hypot(q.x - P.pos.x, q.z - P.pos.z) < 8) { q.x += 40; q.z += 40; } };
      const ask43 = p => { stage43(p); key('KeyF'); pes.sim(0.15);
        const opened = panel.textContent.includes(p.name) && panel.textContent.includes('coffee');
        key('Digit9', '9'); pes.sim(0.2); return opened; };
      pes.tp(-60, 220, 0); pes.sim(0.3);
      // Gate: friendship 12 (lunch level) is not enough for a date.
      S.friends[partner.name] = 12;
      const menu43 = ask43(partner);
      const gateRefused = !D.active && !partner.date;
      // Cancel path first (no cooldown): ask at 20, then call it off.
      S.friends[partner.name] = 20;
      ask43(partner);
      const planned = D.active && D.state.phase === 'escort' && partner.date;
      const objectiveShown = document.querySelector('.gp-objective').textContent.includes('COFFEE DATE');
      ask43(partner);
      const cancelled = !D.active && !partner.date && S.cash === 1000;
      // Plan again for real; mission/zombie/invite must refuse over it.
      ask43(partner);
      const missionRefused = G.missions.start('side-photo') === false && !G.missions.active;
      type43('ZOMBIEPES'); pes.sim(0.3);
      const zombieRefused = !G.zombie.active && !G.cheats.has('ZOMBIEPES');
      stage43(partner); partner.date = true; // stage43 clears it; the date is the state under test
      key('KeyF'); pes.sim(0.15); key('Digit6', '6'); pes.sim(0.2);
      const inviteRefused = D.active && partner.date && G.social.follower !== partner && !partner.following;
      // Beside-you formation: teleport the player 25 m off; the partner
      // must come to them and settle near, not stack on the player.
      const partnerFrom = { x: partner.x, z: partner.z };
      pes.tp(P.pos.x + 25, P.pos.z, 0); pes.sim(5);
      const partnerMoved = Math.hypot(partner.x - partnerFrom.x, partner.z - partnerFrom.z);
      const partnerNear = Math.hypot(partner.x - P.pos.x, partner.z - P.pos.z);
      // Arrive at the food spot with the partner pinned near (staged
      // precondition); coffee is paid and the chat panel opens.
      const shop43 = G.shops.shops.find(sh => sh.name === D.state?.shop) ?? G.shops.shops[0];
      partner.x = shop43.x + 3; partner.z = shop43.z + 3;
      partner.y = pes.crowd.groundAt(partner.x, partner.z, P.pos.y + 1); partner.asleep = false;
      pes.tp(shop43.x + 2, shop43.z + 2, 0); pes.sim(1);
      const chatting = D.active && D.state.phase === 'chat' && G.panelKind === 'date';
      const cashAfterCoffee = S.cash;
      // Three warm rounds through real number keys (bestPick is the
      // staged knowledge; the keys and panel are the real path).
      for (let round = 0; round < 3 && D.active; round++) {
        key('Digit' + (D.state.bestPick + 1), String(D.state.bestPick + 1)); pes.sim(0.2);
        key('Digit1', '1'); pes.sim(0.2); // next round / finish
      }
      const completed = !D.active && !partner.date && !G.panelOpen;
      const after = { hunger: S.hunger, thirst: S.thirst, energy: S.energy, xp: S.xp,
        friend: S.friends[partner.name], dates: S.dating?.dates ?? 0, best: S.dating?.best ?? 0 };
      // Cooldown: same partner cannot be farmed straight back to coffee.
      pes.tp(-60, 220, 0); pes.sim(0.3);
      ask43(partner);
      const cooldownBlocks = !D.active;
      const cdPersisted = Object.values(S.dateCd ?? {}).some(v => v > Date.now());
      partner.x += 40; partner.wait = 30; // park: F must talk to partner2 next
      // Creative refusal (fresh partner, so it is the rewards gate).
      S.friends[partner2.name] = 25;
      P.creative = true; ask43(partner2);
      const creativeRefused = !D.active;
      P.creative = false;
      // Unaffordable coffee refused up front, wallet untouched.
      S.cash = 50; ask43(partner2);
      const brokeRefused = !D.active && S.cash === 50;
      // Cut short: one warm round, then Esc — partial friendship, the
      // coffee money is gone, cooldown still set.
      S.cash = 1000; S.friends[partner3.name] = 25;
      partner2.x += 40; partner2.wait = 30;
      ask43(partner3);
      const shop43b = G.shops.shops.find(sh => sh.name === D.state?.shop) ?? G.shops.shops[0];
      partner3.x = shop43b.x + 3; partner3.z = shop43b.z + 3;
      partner3.y = pes.crowd.groundAt(partner3.x, partner3.z, P.pos.y + 1); partner3.asleep = false;
      pes.tp(shop43b.x + 2, shop43b.z + 2, 0); pes.sim(1);
      const chatting2 = D.active && D.state.phase === 'chat';
      key('Digit' + (D.state.bestPick + 1), String(D.state.bestPick + 1)); pes.sim(0.2);
      key('Escape'); pes.sim(0.3);
      const cutShort = !D.active && !partner3.date && !G.panelOpen;
      R.date43 = { menu43, gateRefused, planned, objectiveShown, cancelled,
        missionRefused, zombieRefused, inviteRefused,
        partnerMoved: +partnerMoved.toFixed(1), partnerNear: +partnerNear.toFixed(2),
        chatting, cashAfterCoffee, completed, ...after,
        cooldownBlocks, cdPersisted, creativeRefused, brokeRefused,
        chatting2, cutShort, cutFriend: S.friends[partner3.name], cashEnd: S.cash };
    }
    // Run 45 (god-mode feature: washrooms + short breaks). Real F key at a
    // baked washroom spot; walk-away cancels; no freshening through a slab;
    // a drink knocks comfort down; already-fresh refuses (anti-farm).
    {
      const W = G.washroom;
      if (P.seat) { key('KeyE'); pes.sim(0.3); }
      if (P.vehicle) P.dismount();
      P.creative = false; S.attention = 0;
      const spot = W.spots.find(sp => Math.abs(sp.y) < 1) ?? W.spots[0];
      const spots45 = W.spots.length;
      pes.teleport(spot.x, spot.z, spot.y + 0.1); pes.sim(0.3);
      const near45 = !!W.nearest();
      S.comfort = 30; S.energy = 50;
      const breaks0 = S.breaks | 0, xp0 = S.xp;
      key('KeyF'); pes.sim(0.2);
      const started45 = W.active && document.querySelector('.gp-objective').textContent.includes('SHORT BREAK');
      pes.sim(5.5);
      const done45 = !W.active && S.comfort > 98 && S.energy > 54 && (S.breaks | 0) === breaks0 + 1 && S.xp >= xp0 + 2;
      // Already fresh: F refuses, no break starts.
      key('KeyF'); pes.sim(0.2);
      const freshRefused = !W.active;
      // Walk away mid-break: cancelled, comfort not restored.
      S.comfort = 30;
      key('KeyF'); pes.sim(0.2);
      const restarted = W.active;
      pes.tp(spot.x + 25, spot.z, 0); pes.sim(0.5);
      const walkAway = restarted && !W.active && S.comfort < 40;
      // Through the slab: mid-slab height (washrooms stack floor over
      // floor, so +3.5 is the next floor's washroom, legitimately near).
      pes.teleport(spot.x, spot.z, spot.y + 1.75);
      const throughFloor = !W.nearest();
      pes.teleport(spot.x, spot.z, spot.y + 0.1); pes.sim(0.3);
      // Run 46: inside is the room rect — a point beyond the wall (corridor
      // side) within the old 3.4 m centre radius must not offer a break,
      // and wandering in circles mid-break cancels it.
      const c46 = Math.cos(spot.a), s46 = Math.sin(spot.a);
      pes.teleport(spot.x - s46 * (spot.hd + 0.9), spot.z + c46 * (spot.hd + 0.9), spot.y + 0.1); pes.sim(0.3);
      const throughWall = !W.nearest();
      pes.teleport(spot.x, spot.z, spot.y + 0.1); pes.sim(0.3);
      S.comfort = 30;
      key('KeyF'); pes.sim(0.2);
      const started46 = W.active;
      pes.teleport(spot.x + 2.8, spot.z, spot.y + 0.1); pes.sim(0.5);
      const wanderCancels = started46 && !W.active && S.comfort < 40;
      // A litre of water has consequences.
      S.comfort = 80; G.shops.consume('water', { quiet: true });
      const drinkDrops = S.comfort < 72;
      R.wc45 = { spots45, near45, started45, done45, freshRefused, walkAway, throughFloor, drinkDrops, throughWall, wanderCancels,
        comfortEnd: +S.comfort.toFixed(1), breaks: S.breaks | 0 };
    }
    return R;
  });
  console.log('economy diag', JSON.stringify(r));
  check(r.lockedDisabled && r.doneDisabled && !r.lockedStarted, `story missions locked/done in phone, cannot re-run for pay (locked started ${r.lockedStarted})`);
  check(r.talkXp5 === 4 && r.talkFriend === 2 && r.inviteToggleFriend === 15 && r.notesXp4 <= 18,
    `social rewards behind cooldowns (5 talks +${r.talkXp5} XP/+${r.talkFriend} friend, invite toggle -> ${r.inviteToggleFriend}, 4 notes +${r.notesXp4} XP)`);
  check(r.capCash === 500 && r.capInv === 99 && r.insufficientDisabled && r.ateFromBag,
    `shop bag cap/insufficient/eat-from-bag (cash ₹${r.capCash} at cap, I consumed water)`);
  check(r.creativePaid === 0 && r.creativeXp === 0 && r.sideBest != null,
    `creative pauses rewards, side best recorded (paid ₹${r.creativePaid}, best ${r.sideBest}s)`);
  check(r.mounted === 'duke' && r.escortMoved > 20 && r.fineFloor === 700 && r.starsReset && r.dismounted,
    `3-star escort from vehicle (moved ${r.escortMoved} m to gate, ₹300 fine, stars reset)`);
  check(r.corruptFinite && r.needClamp, 'needs survive corrupt save and clamp at 0');
  check(r.cheatOn && r.cheatEarnBlocked && r.cheatOff && r.nextStarted === 'late-class' && r.timeoutFailed,
    'typed cheat toggles + pauses rewards; next story mission starts; timeout fails');
  check(r.fillStarted && r.fillCancelled && r.fillRefund > 0,
    `driving off mid-fill cancels with refund (refund Rs${r.fillRefund}, fuel ${r.fuelAfterDriveOff})`);
  const a32 = r.acad32 ?? {};
  check(a32.seated && a32.examLocked && a32.studying && a32.refocused && a32.knowAfterStudy > 10 &&
    a32.xpAfterStudy >= 18 && a32.energyAfterStudy < 90 && a32.answered === 5 && a32.cash === 2200 &&
    a32.know === 25 && a32.exams === 1 && a32.grade === 'S' && a32.standCancels && a32.osAfter >= a32.osKept &&
    a32.walkoutExamGone && a32.walkoutStudyAgain,
    `academics playable: sit+F study session (know ${a32.knowAfterStudy}%, refocused ${a32.refocused}), exam locked <40% then S grade +scholarship, knowledge spent, stand cancels (${JSON.stringify(a32)})`);
  const r34 = r.run34 ?? {};
  check(r34.seated34 && !r34.creativeStudying && r34.creativeKnow === 0 && !r34.creativeExam &&
    r34.knowAfterCreativeExam === 80 && !r34.cheatStudying && r34.cheatOff,
    `run34 academics refuse creative/cheat study+exam, knowledge unspent (${JSON.stringify(r34)})`);
  check(r34.escortBehindExam?.moved < 2 && r34.escortBehindExam?.cash === 1000 &&
    r34.escortBehindExam?.examAlive && r34.escortAfterWalkout?.cash === 700 && r34.escortAfterWalkout?.stars < 0.1,
    `run34 security settle defers behind exam panel, settles after walk-out (${JSON.stringify(r34.escortBehindExam)} -> ${JSON.stringify(r34.escortAfterWalkout)})`);
  check(r34.zombieOn && !r34.cricketDuringZombie && r34.seatTagged != null && r34.seatTagged < 3 && r34.zombieOff,
    `run34 no cricket during outbreak; seated player can be tagged (hearts ${r34.seatTagged})`);
  const l36 = r.lunch36 ?? {};
  check(l36.planned && l36.objectiveShown && l36.cancelled && l36.recruited && l36.cost === 60 * (l36.members + 1) &&
    l36.missionRefused && l36.zombieRefused && l36.leadMoved > 5 && l36.leadNear < 8 && l36.minPair > 0.4 &&
    l36.eating && l36.cashAfterTreat === 1000 - l36.cost && l36.frozen && l36.completed &&
    l36.hunger >= 80 && l36.thirst >= 65 && l36.energy >= 58 && l36.friend === 26 && l36.xp >= 25 && l36.lunches >= 1 &&
    l36.cooldownBlocks && l36.creativeRefused && l36.brokeRefused && l36.eating2 && l36.walkedAway,
    `run36 group lunch playable: plan/recruit ${l36.members} + objective, formation follow (moved ${l36.leadMoved} m, min pair ${l36.minPair} m), treat Rs${l36.cost}, complete needs/friendship/XP, cooldown+creative+broke refused, walk-away forfeits (${JSON.stringify(l36)})`);
  const r37 = r.run37 ?? {};
  check(r37.talkOpened && r37.escDisengaged && r37.xDisengaged &&
    r37.lunchPlanned && r37.inviteRefused && r37.lunchCalledOff &&
    r37.seated37 && r37.studying37 && !r37.missionOverStudy?.active && r37.missionOverStudy?.studying &&
    !r37.zombieOverStudy?.active && !r37.zombieOverStudy?.cheat && r37.zombieOverStudy?.studying &&
    r37.examOpen && !r37.zombieOverExam?.active && !r37.zombieOverExam?.cheat &&
    r37.zombieOverExam?.examAlive && r37.zombieOverExam?.panel === 'exam' && r37.clean,
    `run37 talk Esc/x disengages, lunch member cannot become follower, mission/zombie refuse over study+exam (${JSON.stringify(r37)})`);
  const sem39 = r.seminar39 ?? {};
  check(sem39.seated39 && sem39.occupantUp && sem39.boardOpen && sem39.talking && sem39.slipOut &&
    sem39.reseated && sem39.missionRefused39 && sem39.noted === 3 && sem39.qaOpen &&
    sem39.attention >= 95 && sem39.answered39 === 2 && !sem39.active && sem39.attended === 1 &&
    sem39.know >= 9 && sem39.xp >= 55 && sem39.energy < 90 && sem39.cooldown &&
    sem39.cooldownBlocks39 && sem39.creativeRefused39,
    `run39 sem-hall guest talk playable: sit in taken auditorium seat, board, slip-out no credit, full talk notes ${sem39.noted}/3 attention ${sem39.attention}%, Q&A pays know ${sem39.know}% XP ${sem39.xp}, cooldown+creative refused (${JSON.stringify(sem39)})`);
  const s40 = r.seat40 ?? {};
  check(Math.abs(s40.dy) < 0.05 && s40.exitD < 1.8 && Math.abs(s40.exitDy) < 0.7 && s40.occReseated,
    `run40 interior seat: root at floor (dy ${s40.dy}, was -0.5), stand-up exit ${s40.exitD} m at dy ${s40.exitDy} (was ejected 4 m/drop 1.8), occupant reseats (${JSON.stringify(s40)})`);
  const r42 = r.run42 ?? {};
  check(r42.opened42?.every(Boolean) && r42.creativeFriend === 12 && r42.creativeSocialXp === 0 &&
    r42.cheatFriend === 12 && r42.cleanFriendAfter === 14 && r42.lunchDone42 &&
    r42.cdPersisted && r42.rotationBlocked && r42.sitterTalk && r42.sitterMoved < 0.3,
    `run42 social rewards pause with cheats/creative (creative friend ${r42.creativeFriend}, cheat ${r42.cheatFriend}, clean talk -> ${r42.cleanFriendAfter}), lunch cooldown covers everyone who ate and persists (mate ${r42.mate}, rotation blocked ${r42.rotationBlocked}), seated selfie stays seated (moved ${r42.sitterMoved} m) (${JSON.stringify(r42)})`);
  const d43 = r.date43 ?? {};
  check(d43.menu43 && d43.gateRefused && d43.planned && d43.objectiveShown && d43.cancelled &&
    d43.missionRefused && d43.zombieRefused && d43.inviteRefused &&
    d43.partnerMoved > 5 && d43.partnerNear < 4 && d43.partnerNear > 0.4 &&
    d43.chatting && d43.cashAfterCoffee === 880 && d43.completed &&
    d43.friend === 30 && d43.xp >= 40 && d43.dates === 1 && d43.best === 6 &&
    d43.hunger >= 53 && d43.thirst >= 63 && d43.energy >= 56 &&
    d43.cooldownBlocks && d43.cdPersisted && d43.creativeRefused && d43.brokeRefused &&
    d43.chatting2 && d43.cutShort && d43.cutFriend === 27 && d43.cashEnd === 880,
    `run43 coffee date playable: gate/cancel/objective, mission+zombie+invite refuse, partner walks beside (moved ${d43.partnerMoved} m, settled ${d43.partnerNear} m), Rs120 coffee, 3 warm rounds chemistry 6/6 -> friend ${d43.friend} XP ${d43.xp}, cooldown persists, creative/broke refused, Esc cut-short partial (${JSON.stringify(d43)})`);
  const w45 = r.wc45 ?? {};
  check(w45.spots45 > 20 && w45.near45 && w45.started45 && w45.done45 && w45.freshRefused &&
    w45.walkAway && w45.throughFloor && w45.drinkDrops && w45.throughWall && w45.wanderCancels,
    `run45/46 washrooms/short breaks: ${w45.spots45} baked washrooms, F starts break + objective, 5 s restores comfort/energy +XP, fresh refused, walk-away/wander cancels, no through-slab/wall, drink drops comfort (${JSON.stringify(w45)})`);
};

// Performance/load: per-frame HUD DOM churn, same-size resize churn, quality-switch ground
// texture, lazy GTAO. Standing still for 60 frames used to rewrite prompt/clock innerHTML and
// reallocate the minimap canvas every frame; 10 same-size resize events reset the GL canvas
// 20 times; switching to Low kept the boot-size ground texture; GTAO targets existed on Low.
const checkPerf = async pg => {
  const r = await pg.evaluate(async () => {
    const pes = window.pes, R = {};
    pes.frames(3, true);
    // Run 26: objective HUD timer churn + cricket per-frame/long-session cost.
    // setObjective rewrote identical innerHTML on every refresh (next-mission
    // 1/s idle, cricket 4/s: 6 rewrites/6 idle s, 33/8 s of innings measured).
    // Guarded now: idle must be 0, cricket only real score changes. Repeated
    // innings start/walk-off must not grow scene/DOM (ball/bat/listeners once).
    {
      const G = pes.gameplay, C = G.cricket, obj = document.querySelector('.gp-objective');
      const key = (code, k) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: k })); window.dispatchEvent(new KeyboardEvent('keyup', { code })); };
      const countObj = async fn => {
        let n = 0;
        const obs = new MutationObserver(ms => { for (const m of ms) if (m.type === 'childList') n++; });
        obs.observe(obj, { childList: true, subtree: true });
        fn();
        await new Promise(res => setTimeout(res, 60));
        obs.disconnect();
        return n;
      };
      pes.sim(1.2); // settle: next-mission text written once
      R.idleObj6s = await countObj(() => pes.sim(6));
      const census = () => {
        let objs = 0, balls = 0;
        pes.scene.traverse(o => { objs++; if (o.name === 'cricket-ball') balls++; });
        return { objs, balls, dom: document.querySelectorAll('*').length };
      };
      const g = C.ground;
      pes.tp(g.x, g.z, 0); pes.sim(0.3);
      R.cricketObj8s = await countObj(() => { key('KeyF', 'f'); pes.sim(8); });
      R.cricketStarted = C.active; R.cricketBalls = C.score.balls + C.score.wkts;
      if (C.active) { key('KeyE', 'e'); pes.sim(0.3); }
      R.inningsBefore = census();
      for (let i = 0; i < 10; i++) {
        pes.tp(g.x, g.z, 0); pes.sim(0.2); key('KeyF', 'f'); pes.sim(0.2);
        if (C.active) { key('KeyE', 'e'); pes.sim(0.2); }
      }
      R.inningsAfter = census();
      R.inningsActiveAfter = C.active;
      const s = pes.world.spawn; pes.tp(s.x, s.z, s.yaw ?? 0); pes.sim(0.3); pes.frames(3, true);
    }
    const counts = {};
    const obs = new MutationObserver(ms => { for (const m of ms) {
      const k = (m.target.id || m.target.className || m.target.tagName) + ':' + m.type + (m.attributeName ? ':' + m.attributeName : '');
      counts[k] = (counts[k] || 0) + 1; } });
    obs.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    pes.frames(60, true);
    await new Promise(res => setTimeout(res, 50));
    obs.disconnect();
    R.churn = counts;
    R.hot = ['minimap:attributes:width', 'minimap:attributes:height', 'clock:childList', 'prompt:childList']
      .reduce((a, k) => a + (counts[k] || 0), 0);
    const gl = document.getElementById('gl'); let glSets = 0;
    const obs2 = new MutationObserver(ms => { glSets += ms.length; });
    obs2.observe(gl, { attributes: true });
    for (let i = 0; i < 5; i++) { dispatchEvent(new Event('resize')); window.visualViewport?.dispatchEvent(new Event('resize')); }
    await new Promise(res => setTimeout(res, 50));
    obs2.disconnect();
    R.glSets = glSets;
    R.gtaoAtLow = !!pes.post().gtao;
    R.groundAtLow = pes.groundSize();
    pes.settings.quality = 'high'; pes.applyQuality();
    R.groundAtHigh = pes.groundSize();
    pes.frames(1, true);
    R.gtaoAtHigh = !!pes.post().gtao;
    pes.settings.quality = 'low'; pes.applyQuality();
    R.groundBackAtLow = pes.groundSize();
    R.stats = pes.stats();
    // Run 12: per-frame scans + cheat-spawn bound. nearest() must agree with a
    // brute-force segment-distance scan (centre-reject must not drop the true
    // nearest, incl. beside a long bus flank), and spawned vehicles cap at 12.
    const P = pes.player;
    const us = fn => { const t = performance.now(); for (let i = 0; i < 2000; i++) fn(); return +(((performance.now() - t) / 2000) * 1000).toFixed(1); };
    R.nearestUs = us(() => pes.garage.nearest(P.pos.x, P.pos.z));
    R.crowdNearestUs = pes.crowd ? us(() => pes.crowd.nearest(P.pos.x, P.pos.z, 3.4)) : -1;
    // Run 47: social fallback scan (nobody in reach = the per-frame common
    // case) axis-rejects; placePoint cache cannot be mutated by callers.
    { const sx = P.pos.x, sz = P.pos.z; P.pos.x = -2000; P.pos.z = -2000;
      R.socialNearestUs = us(() => pes.gameplay.social.nearestStudent());
      R.socialNone = pes.gameplay.social.nearestStudent() === null;
      P.pos.x = sx; P.pos.z = sz;
      const a = pes.gameplay.place('Pixel Park'); if (a) a.x = 99999;
      const b = pes.gameplay.place('Pixel Park');
      R.placeCacheSafe = !a || (b && b.x !== 99999); }
    for (let i = 0; i < 20; i++) { pes.tp(P.pos.x + 25, P.pos.z); pes.cheat('SPAWNCAR'); }
    R.spawnedLive = pes.garage.live.filter(v => typeof v.id === 'string' && v.id[0] === 's').length;
    const bus = pes.garage.spawn('bus', P.pos.x + 40, P.pos.z, 0);
    let agree = 0, tries = 0;
    if (bus) for (const [ox, oz] of [[2.2, 0], [-2.2, 3], [0, 7.5], [1.8, -5], [-3, -7]]) {
      const x = bus.x + ox, z = bus.z + oz;
      const hit = pes.garage.nearest(x, z, 6);
      tries++;
      if (hit?.live === bus) agree++;
    }
    R.nearestBus = { agree, tries };
    // Run 18: minimap redraw skip, cover ranged uploads + bounded cell cache,
    // tree LOD band skip, paused render throttle.
    const mini = document.getElementById('minimap');
    let draws = 0;
    const origDraw = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (...a) { if (this.canvas === mini) draws++; return origDraw.apply(this, a); };
    pes.frames(3, true); draws = 0;
    pes.frames(60, true);
    R.miniDrawsStill = draws; draws = 0;
    const yaw0 = P.yaw; P.yaw += 0.5; pes.frames(1, true);
    R.miniDrawsYaw = draws; P.yaw = yaw0;
    CanvasRenderingContext2D.prototype.drawImage = origDraw;
    const cover = pes.scene.getObjectByName('cover');
    const cam = pes.camera.position;
    let t = performance.now();
    cover.userData.update({ x: cam.x + 30, z: cam.z }); // cell crossing: full refill
    R.coverRefillMs = +(performance.now() - t).toFixed(2);
    R.coverUpload = 0; R.coverPlaced = 0; R.coverCap = 0;
    cover.traverse(o => { if (o.isInstancedMesh) {
      R.coverPlaced += o.count; R.coverCap += o.instanceMatrix.array.length / 16;
      R.coverUpload += (o.instanceMatrix.updateRanges ?? []).reduce((a, u) => a + u.count / 16, 0);
    } });
    cover.userData.update({ x: cam.x, z: cam.z });
    R.coverCache = cover.userData.cacheSize();
    const trees = pes.scene.getObjectByName('trees');
    const versions = () => { const v = []; trees.traverse(o => { if (o.isInstancedMesh) v.push(o.instanceMatrix.version); }); return v; };
    for (let i = 0; i < 12; i++) trees.userData.updateLOD(cam); // drain any queued repack
    const v0 = versions();
    t = performance.now();
    for (let i = 1; i <= 20; i++) trees.userData.updateLOD({ x: cam.x + i * 7, z: cam.z }); // riding: 7 m a frame
    R.treeRepackMs = +((performance.now() - t) / 20).toFixed(2);
    const v1 = versions();
    R.treeBumps = v1.reduce((a, v, i) => a + (v - v0[i]), 0);
    for (let i = 0; i < 12; i++) trees.userData.updateLOD(cam);
    let renders = 0;
    const post = pes.post(), origRender = post.render.bind(post);
    post.render = (...a) => { renders++; return origRender(...a); };
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' }));
    pes.frames(60, true);
    R.pausedRenders = renders; renders = 0;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' }));
    pes.frames(10, true);
    R.playRenders = renders;
    post.render = origRender;
    return R;
  });
  console.log('perf diag', JSON.stringify(r));
  check(r.idleObj6s === 0 && r.cricketStarted && r.cricketObj8s <= 10,
    `objective HUD writes only on change (idle ${r.idleObj6s} rewrites/6 s, cricket ${r.cricketObj8s}/8 s incl. score changes)`);
  check(!r.inningsActiveAfter && r.inningsAfter.objs === r.inningsBefore.objs &&
    r.inningsAfter.dom === r.inningsBefore.dom && r.inningsAfter.balls === 1,
    `repeated innings do not grow scene/DOM (objs ${r.inningsBefore.objs}->${r.inningsAfter.objs}, dom ${r.inningsBefore.dom}->${r.inningsAfter.dom} over 10 start/walk-off)`);
  check(r.hot === 0, `no per-frame HUD DOM churn standing still (hot mutations ${r.hot} in 60 frames)`);
  check(r.glSets === 0, `same-size resize burst does not reset the GL canvas (${r.glSets} attribute sets)`);
  check(!r.gtaoAtLow && r.gtaoAtHigh, `GTAO built lazily on High only (low ${r.gtaoAtLow}, high ${r.gtaoAtHigh})`);
  check(r.groundAtLow === 1024 && r.groundAtHigh > 1024 && r.groundBackAtLow === 1024,
    `ground texture follows quality switches (${r.groundAtLow} -> ${r.groundAtHigh} -> ${r.groundBackAtLow})`);
  check(r.spawnedLive <= 12, `cheat spawns capped (spawned live ${r.spawnedLive} after 20 SPAWNCARs)`);
  check(r.nearestBus.tries > 0 && r.nearestBus.agree === r.nearestBus.tries,
    `garage.nearest finds the bus from flank/end probes (${r.nearestBus.agree}/${r.nearestBus.tries}, scan ${r.nearestUs} us, crowd ${r.crowdNearestUs} us)`);
  check(r.socialNone && r.socialNearestUs < 15 && r.placeCacheSafe,
    `social nearest fallback cheap + place cache isolated (scan ${r.socialNearestUs} us, none ${r.socialNone}, cacheSafe ${r.placeCacheSafe})`);
  check(r.miniDrawsStill <= 1 && r.miniDrawsYaw >= 1,
    `minimap skips redraws standing still (${r.miniDrawsStill} draws/60 frames, ${r.miniDrawsYaw} after yaw)`);
  check(r.coverUpload <= r.coverPlaced && r.coverPlaced > 0 && r.coverCache <= 760,
    `cover refill uploads placed instances only (${r.coverUpload} of ${r.coverCap} capacity, placed ${r.coverPlaced}, refill ${r.coverRefillMs} ms, cache ${r.coverCache} cells)`);
  check(r.treeBumps < 4000 && r.treeRepackMs < 2,
    `tree LOD repack spread over frames (${r.treeBumps} mesh uploads/20 moves, ${r.treeRepackMs} ms a frame)`);
  check(r.pausedRenders <= 5 && r.playRenders >= 8,
    `paused renders throttled (${r.pausedRenders}/60 paused frames, ${r.playRenders}/10 playing)`);
};

// Systems depth (run 7): typed cheat codes must not fire their letters' game
// actions (BIGHEAD's G toggled creative, FLYPES/PESRICH's E mounted/dismounted,
// MOONPES/CALMCAMPUS/SLOWMO's M opened the map and the code never completed),
// world keys park behind a gameplay panel, lift E at the door calls (not sends
// the empty car up) and floors clamp instead of wrapping, top camera restores
// pitch on the way back to chase.
const checkSystems = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, P = pes.player, G = pes.gameplay, R = {};
    const key = (code, k) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: k ?? code.replace('Key', '').toLowerCase() })); window.dispatchEvent(new KeyboardEvent('keyup', { code })); };
    const type = w => { for (const ch of w) key('Key' + ch, ch.toLowerCase()); };
    const reset = () => {
      for (const c of [...G.cheats]) G.phone.cheatByCode(c);
      G.cheats.clear(); P.mods = { speed: 1, gravity: 1, staminaInf: false, bigHead: 1 };
      if (G.panelOpen) key('Escape', 'Escape');
      if (!document.getElementById('bigmap').hidden) key('KeyM', 'm');
      if (P.vehicle) P.dismount();
      if (P.creative) key('KeyG', 'g');
      G.state.attention = 0; pes.sim(2.6); // expire any typed-cheat candidate
    };
    pes.time(10); pes.tp(-60, 220, 0); pes.sim(0.3); reset();
    type('BIGHEAD'); pes.sim(0.3);
    R.big = { creative: P.creative, bigHead: P.mods.bigHead, cheat: G.cheats.has('BIGHEAD') }; reset();
    type('MOONPES'); pes.sim(0.3);
    R.moon = { gravity: P.mods.gravity, cheat: G.cheats.has('MOONPES'), mapOpen: !document.getElementById('bigmap').hidden }; reset();
    G.state.attention = 2; type('CALMCAMPUS'); pes.sim(0.3);
    R.calm = { cheat: G.cheats.has('CALMCAMPUS'), attention: +G.state.attention.toFixed(2), mapOpen: !document.getElementById('bigmap').hidden }; reset();
    type('SLOWMO'); pes.sim(0.3);
    R.slow = { cheat: G.cheats.has('SLOWMO'), mapOpen: !document.getElementById('bigmap').hidden }; reset();
    // FLYPES mounted: E letter must not dismount
    pes.tp(-60, 220, 0);
    const duke = pes.garage.spawn('duke', -57.6, 220, 0); duke.fuel = 1; pes.sim(0.3); pes.frames(3, true);
    key('KeyE', 'e'); pes.sim(0.8); R.mounted = P.vehicle?.key ?? null;
    type('FLYPES'); pes.sim(0.3);
    R.fly = { vehicle: P.vehicle?.key ?? null, flying: P.flying, cheat: G.cheats.has('FLYPES') }; reset();
    // PESRICH beside the duke: E letter must not mount, phone opened by P closes
    pes.tp(-60, 220, 0); pes.sim(0.3); pes.frames(3, true);
    G.state.cash = 1000; type('PESRICH'); pes.sim(0.3);
    R.rich = { cash: G.state.cash, vehicle: P.vehicle?.key ?? null, panelOpen: G.panelOpen }; reset();
    // World keys park behind the phone; Escape always closes it
    key('KeyP', 'p'); pes.sim(0.2);
    key('KeyG', 'g'); key('KeyV', 'v'); pes.sim(0.2);
    R.behindPhone = { creative: P.creative, spectating: document.body.classList.contains('spectating'), panelOpen: G.panelOpen };
    key('Escape', 'Escape'); pes.sim(0.2); R.phoneEscClosed = !G.panelOpen;
    // Lift: E at the door with the car here does not send it away; inside E rises;
    // top floor E and ground Shift+E clamp instead of wrapping
    const L = pes.lifts.list[0], top = L.ys.length - 1;
    L.target = 0; for (let t = 0; t < 30 && Math.abs(L.y - L.ys[0]) > 0.05; t += 0.5) pes.sim(0.5);
    const [a, b] = L.opening, mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    let dx = mx - L.x, dz = mz - L.z; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    P.place(mx + dx, mz + dz, 0, L.ys[0] + 0.01); pes.sim(0.3);
    key('KeyE', 'e'); pes.sim(0.2); R.liftDoorTarget = L.target;
    P.place(L.x, L.z, 0, L.ys[0] + 0.01); pes.sim(0.3);
    key('KeyE', 'e'); pes.sim(0.2); R.liftInsideTarget = L.target;
    pes.sim(3); R.liftRodeUp = +(P.pos.y - L.ys[0]).toFixed(1);
    L.target = top; for (let t = 0; t < 30 && Math.abs(L.y - L.ys[top]) > 0.05; t += 0.5) pes.sim(0.5);
    P.place(L.x, L.z, 0, L.ys[top] + 0.01); pes.sim(0.3);
    key('KeyE', 'e'); pes.sim(0.2); R.liftTopTarget = L.target;
    L.target = 0; for (let t = 0; t < 30 && Math.abs(L.y - L.ys[0]) > 0.05; t += 0.5) pes.sim(0.5);
    P.place(L.x, L.z, 0, L.ys[0] + 0.01); pes.sim(0.3);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ShiftLeft', key: 'Shift' }));
    key('KeyE', 'e');
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ShiftLeft', key: 'Shift' }));
    pes.sim(0.2); R.liftGroundTarget = L.target;
    // Vehicle camera: top preset pitch is restored returning to chase
    pes.tp(-20, 140, 0);
    const car = pes.garage.spawn('sedan', -17.4, 140, 0); car.fuel = 1; pes.sim(0.3); pes.frames(3, true);
    key('KeyE', 'e'); pes.sim(0.8); R.carMounted = P.vehicle?.key ?? null;
    P.pitch = 0.25; R.camToasts = [];
    for (let i = 0; i < 4 && !R.camToasts.includes('Top camera'); i++) { key('KeyC', 'c'); pes.sim(0.2); R.camToasts.push(document.querySelector('.toast')?.textContent); }
    R.topPitch = +P.pitch.toFixed(2);
    key('KeyC', 'c'); pes.sim(0.2);
    R.chasePitch = +P.pitch.toFixed(2); R.chaseToast = document.querySelector('.toast')?.textContent;
    reset();
    // Menus/saves/map (run 13): seated map-teleport snapped back to the bench;
    // upper-floor saves loaded on the ground floor; an active mission survived
    // new game over the reset state; saved settings did not sync sens/invert/
    // minimap and flipped a real clock to fixed; pos: [] NaN'd the student;
    // bogus settings persisted; quota failure reported success; export handed
    // back the stale slot; the map crop was a hardcoded EC rectangle.
    let seated = false;
    for (const [x, y, z, rot] of P.benches) {
      pes.tp(x + Math.sin(rot) * 0.9, z + Math.cos(rot) * 0.9, 0); pes.sim(0.2); pes.frames(2, true);
      if (!P.benchNear((sx, sz) => pes.crowd?.occupied(sx, sz))) continue;
      key('KeyE', 'e'); pes.sim(0.4);
      if (P.seat) { seated = true; break; }
      if (P.vehicle) P.dismount();
    }
    R.seated = seated;
    if (seated) {
      const seatPos = [P.pos.x, P.pos.z], crop = pes.ui.mapCrop();
      R.mapCrop = crop;
      key('KeyM', 'm'); pes.sim(0.2);
      const big = document.getElementById('bigmap-c'), rect = big.getBoundingClientRect();
      const fx = (-20 - crop.x0) / (crop.x1 - crop.x0), fz = (140 - crop.z0) / (crop.z1 - crop.z0); // open outfield: a solid target would reject the click
      big.dispatchEvent(new MouseEvent('click', { clientX: rect.left + rect.width * fx, clientY: rect.top + rect.height * fz, bubbles: true }));
      pes.sim(0.5);
      R.seatMap = { seat: !!P.seat, backAtBench: Math.hypot(P.pos.x - seatPos[0], P.pos.z - seatPos[1]) < 1.5 };
    }
    const lift13 = pes.lifts.list[0], fy = lift13.ys[3];
    let spot = null;
    for (let dx = -14; dx <= 14 && !spot; dx += 1) for (let dz = -14; dz <= 14; dz += 1) {
      const x = lift13.x + dx, z = lift13.z + dz, g = pes.spatial.groundAt(x, z, fy + 0.5);
      if (Math.abs(g - fy) < 0.3 && pes.spatial.solidAt(x, z, g + 0.6) < 0) { spot = [x, z]; break; }
    }
    if (spot) {
      P.place(spot[0], spot[1], 0, fy + 0.5); pes.sim(0.4);
      G.saves.save('2', true); pes.tp(-60, 220, 0); pes.sim(0.3);
      G.saves.loadSlot('2'); pes.sim(0.5);
      R.upperFloor = { savedY: fy, loadedY: +P.pos.y.toFixed(2) };
    }
    G.state.missionsDone = G.missions.STORY.slice(0, 4).map(m => m.id);
    G.missions.start(G.missions.STORY[4].id);
    G.saves.newGame(); pes.sim(0.3);
    R.missionNewGame = { active: G.missions.active?.def.id ?? null, done: G.state.missionsDone.length };
    const snap = JSON.parse(JSON.stringify(G.saves.snapshot()));
    snap.settings = { ...pes.settings, sens: 2.2, invertY: true, minimap: false, clock: 'real', hour: 3 };
    snap.hour = 3; pes.settings.sens = 1; P.sens = 1; P.invertY = false;
    G.saves.apply(snap); pes.sim(0.3);
    R.settingsLoad = { playerSens: P.sens, invertY: P.invertY, clock: pes.settings.clock,
      minimapDisplay: document.getElementById('minimap').parentElement.style.display };
    pes.settings.sens = 1; pes.settings.invertY = false; pes.settings.minimap = true;
    P.sens = 1; P.invertY = false; document.getElementById('minimap').parentElement.style.display = '';
    document.getElementById('clock').style.display = ''; pes.time(10);
    R.badPosApplied = G.saves.apply({ v: 1, at: Date.now(), campus: 'ec', pos: [], state: {} });
    R.posFinite = [P.pos.x, P.pos.y, P.pos.z].every(Number.isFinite);
    const badSettings = JSON.parse(JSON.stringify(G.saves.snapshot()));
    badSettings.settings = { quality: 'bogus', sens: 'x', vol: -5, hour: 99, clock: 'fixed' };
    badSettings.hour = 99;
    G.saves.apply(badSettings); pes.sim(0.3);
    R.badSettings = { quality: pes.settings.quality, sens: pes.settings.sens, hourNow: +pes.hourNow().toFixed(2) };
    pes.settings.quality = 'low'; pes.settings.sens = 1; P.sens = 1; pes.time(10); pes.applyQuality();
    const origSet = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new Error('QuotaExceeded'); };
    R.saveUnderQuota = G.saves.save('3', true);
    Storage.prototype.setItem = origSet;
    G.state.cash = 111; G.saves.save('3', true); G.state.cash = 999;
    let exported = null;
    const origCreate = URL.createObjectURL;
    URL.createObjectURL = blob => { exported = blob; return origCreate.call(URL, blob); };
    G.saves.open();
    document.querySelector('[data-export]').click();
    URL.createObjectURL = origCreate;
    window.__exportedRun13 = exported;
    if (G.panelOpen) key('Escape', 'Escape');
    pes.tp(-60, 220, 0); pes.sim(0.3);
    // Run 19: creative T swapped z/y (student ended up z=ground-height,
    // y=old-z metres in the air); ride prompt/mount, bench-occupied and wave
    // greet were XZ-only (mount from a 12 m hover, sitter a floor above
    // blocked the bench, greet waved through floors); refuelling was
    // offered to a flying vehicle.
    reset(); pes.tp(-20, 140, 0); pes.sim(0.5);
    key('KeyG', 'g'); pes.sim(0.2);
    P.yaw = Math.PI; P.pitch = 0.35; pes.frames(3, true); pes.sim(0.2);
    const beforeT = [P.pos.x, P.pos.y, P.pos.z];
    key('KeyT', 't'); pes.sim(0.5);
    R.lookTp = { moved: +Math.hypot(P.pos.x - beforeT[0], P.pos.z - beforeT[2]).toFixed(1),
      dy: +(P.pos.y - beforeT[1]).toFixed(1), z: +P.pos.z.toFixed(1) };
    const sedan19 = pes.garage.spawn('sedan', -17.4, 140, 0); pes.sim(0.3);
    P.teleport(sedan19.x + 1.5, sedan19.z, sedan19.y + 12); pes.sim(0.5); pes.frames(3, true);
    R.hoverPrompt = document.getElementById('prompt').textContent;
    key('KeyE', 'e'); pes.sim(0.5);
    R.hoverMount = P.vehicle?.key ?? null;
    P.teleport(sedan19.x + 1.5, sedan19.z, sedan19.y + 0.2); pes.sim(0.5); pes.frames(3, true);
    key('KeyE', 'e'); pes.sim(0.5);
    R.groundMount = P.vehicle?.key ?? null;
    reset(); pes.tp(-20, 140, 0); pes.sim(0.5);
    const sitter19 = pes.crowd.list.find(p => p.mode === 'sit' && !p.down);
    if (sitter19) {
      const sv = { x: sitter19.x, y: sitter19.y, z: sitter19.z };
      sitter19.x = 5000; sitter19.z = 5000;
      R.occupied = { same: pes.crowd.occupied(5000, 5000, sitter19.y), above: pes.crowd.occupied(5000, 5000, sitter19.y + 10) };
      Object.assign(sitter19, sv);
    }
    const stander19 = pes.crowd.list.find(p => p.mode === 'stand' && !p.down && !p.asleep);
    if (stander19) {
      const sv = { x: stander19.x, y: stander19.y, z: stander19.z, waveT: stander19.waveT };
      stander19.x = P.pos.x + Math.sin(P.yaw + Math.PI) * 5;
      stander19.z = P.pos.z + Math.cos(P.yaw + Math.PI) * 5;
      stander19.y = P.pos.y + 10; stander19.waveT = 0;
      for (let i = 0; i < 6; i++) { key('KeyQ', 'q'); pes.sim(0.1); }
      R.greetAbove = stander19.waveT > 0;
      Object.assign(stander19, sv);
    }
    const st19 = G.fuel.stations[0];
    if (st19) {
      const car19 = pes.garage.spawn('sedan', st19.x + 3, st19.z, 0); car19.fuel = 0.5;
      pes.tp(car19.x + 2, car19.z, 0); pes.sim(0.3); pes.frames(3, true);
      key('KeyE', 'e'); pes.sim(0.5);
      R.fuelGround = { vehicle: P.vehicle?.key ?? null, nearest: !!G.fuel.nearest() };
      key('KeyG', 'g'); pes.sim(0.2);
      key('Space', ' '); pes.sim(0.1); key('Space', ' '); pes.sim(0.3);
      R.fuelFly = { flying: P.flying, nearest: !!G.fuel.nearest() };
      reset();
    }
    // Run 22 (night/tablet/touch): touch steering froze at lock on exit, so
    // the student strafed on foot; a second finger on the stick stole it
    // and the first finger stayed dead; look-drag kept rotating behind a
    // panel; the headlight road pool glowed in daylight and floated at
    // vehicle height while flying.
    reset(); document.body.classList.add('touch-active');
    const ptr = (el, type, id, x, y) => el.dispatchEvent(new PointerEvent(type,
      { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true }));
    const tcBtn = a => document.querySelector(`[data-tc="${a}"]`);
    const tctx = dt => ({ mode: 'play', vehicle: !!P.vehicle, bike: false, creative: false,
      flying: false, panelOpen: false, interactLabel: '', rideLabel: '', impact: 0, dt });
    pes.tp(-20, 140, 0); pes.sim(0.3); pes.frames(3, true);
    const car22 = pes.garage.spawn('sedan', -17.4, 140, 0); car22.fuel = 1; pes.sim(0.3); pes.frames(3, true);
    key('KeyE', 'e'); pes.sim(0.8);
    ptr(tcBtn('steer-right'), 'pointerdown', 42, 150, 500);
    for (let i = 0; i < 30; i++) pes.touch.frame(tctx(1 / 60));
    ptr(tcBtn('exit'), 'pointerdown', 43, 900, 500); pes.sim(0.8); pes.frames(30, true);
    R.steerExit = { vehicle: P.vehicle?.key ?? null, touchX: +P.touch.x.toFixed(3) };
    ptr(tcBtn('steer-right'), 'pointerup', 42, 150, 500);
    pes.touch.releaseAll(); pes.frames(3, true);
    const zone22 = document.querySelector('[data-tc="stick-zone"]'), zr = zone22.getBoundingClientRect();
    const zx = zr.left + 120, zy = zr.top + 160;
    ptr(zone22, 'pointerdown', 51, zx, zy); ptr(zone22, 'pointermove', 51, zx + 40, zy);
    R.stickFirst = +P.stick.x.toFixed(2);
    ptr(zone22, 'pointerdown', 52, zx + 90, zy + 60); ptr(zone22, 'pointerup', 52, zx + 90, zy + 60);
    ptr(zone22, 'pointermove', 51, zx + 44, zy);
    R.stickResume = +P.stick.x.toFixed(2);
    ptr(zone22, 'pointerup', 51, zx + 44, zy); pes.frames(2, true);
    const gl22 = document.getElementById('gl');
    ptr(gl22, 'pointerdown', 61, 700, 300); ptr(gl22, 'pointermove', 61, 760, 300);
    const yawDrag = P.yaw;
    key('KeyP', 'p'); pes.sim(0.2);
    ptr(gl22, 'pointermove', 61, 900, 300);
    R.lookBehindPanel = { panelOpen: G.panelOpen, yawDelta: +Math.abs(P.yaw - yawDrag).toFixed(3) };
    ptr(gl22, 'pointerup', 61, 900, 300);
    key('Escape', 'Escape'); pes.sim(0.2);
    reset(); pes.tp(-20, 140, 0); pes.sim(0.3); pes.frames(3, true);
    const car22b = pes.garage.spawn('sedan', -17.4, 140, 0); car22b.fuel = 1; pes.sim(0.3); pes.frames(3, true);
    key('KeyE', 'e'); pes.sim(0.8);
    if (!P.vehicle) pes.seat();
    R.beamMount = P.vehicle?.key ?? null;
    const beamCar = P.vehicle ?? car22b; // nearest() may pick the sedan abandoned here earlier
    pes.time(10); if (!beamCar.lightsOn) key('KeyL', 'l'); pes.frames(30, true);
    R.beamDay = { lightsOn: beamCar.lightsOn, opacity: +pes.beamPool.material.opacity.toFixed(3) };
    pes.time(21); pes.frames(30, true);
    R.beamNight = { opacity: +pes.beamPool.material.opacity.toFixed(3),
      poolY: +pes.beamPool.position.y.toFixed(2), carY: +beamCar.y.toFixed(2) };
    key('KeyG', 'g'); pes.sim(0.2);
    key('Space', ' '); pes.sim(0.1); key('Space', ' '); pes.sim(0.3);
    P.teleport(beamCar.x, beamCar.z, beamCar.y + 20); pes.frames(30, true);
    R.beamFly = { flying: P.flying, poolY: +pes.beamPool.position.y.toFixed(2),
      carY: +beamCar.y.toFixed(2),
      groundY: +pes.spatial.groundAt(pes.beamPool.position.x, pes.beamPool.position.z, beamCar.y).toFixed(2) };
    // Run 23 (EC main block entrance): the invented circular stepped garden
    // in front of the lobby is gone, the lobby floor is elevated 1.5 m, and a
    // broad flight climbs to the front door. The arc facade's ~2 m segments
    // used to clip that 4.2 m door to 1.5 m (courtyard door 0.32 m). Walk it
    // with real key input from the forecourt into the lobby.
    reset();
    const arc23 = pes.world.buildings.find(b => b.id === 'main-arc');
    if (arc23) {
      const prim23 = arc23.doors.filter(d => d[4] === 1);
      const sunken23 = (pes.world.features?.prims ?? []).filter(pr => pr[0] === 'p' &&
        Math.hypot(pr[1].reduce((a, q) => a + q[0], 0) / pr[1].length - 51,
          pr[1].reduce((a, q) => a + q[1], 0) / pr[1].length + 36) < 12).length;
      // Door centre (38,-21.3), outward normal (0.81,-0.59): start 9.5 m out
      // on the forecourt, face the door, hold W up the flight and inside.
      pes.tp(38 + 0.81 * 9.5, -21.3 - 0.59 * 9.5, Math.atan2(0.81, -0.59)); // camera yaw: facing = yaw + PI
      pes.sim(0.4); pes.frames(3, true);
      const y0 = P.pos.y;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w' }));
      let maxY = y0;
      for (let t = 0; t < 11; t++) { pes.sim(0.5); maxY = Math.max(maxY, P.pos.y); }
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }));
      pes.sim(0.3);
      R.entrance23 = { plinth: arc23.plinth ?? null, widths: prim23.map(d => d[5]),
        sunkenPrims: sunken23, startY: +y0.toFixed(2), maxY: +maxY.toFixed(2),
        endY: +P.pos.y.toFixed(2), endDist: +Math.hypot(P.pos.x - 38, P.pos.z + 21.3).toFixed(1),
        inside: P.pos.x < 38 && P.pos.z > -21.3 };
    }
    // Run 24 (playable cricket): F at the pitch takes guard, then lofted
    // Space swings timed off the ball's real position chase the target.
    // Real key input throughout; W held for the loft.
    reset();
    {
      const C = G.cricket, g24 = C.ground;
      const cash0 = G.state.cash;
      pes.tp(g24.x, g24.z, 0); pes.sim(0.3);
      key('KeyF', 'f'); pes.sim(0.3);
      const started = C.active && P.held === 'bat';
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w' }));
      let swings = 0;
      for (let ball = 0; ball < 24 && C.active; ball++) {
        for (let i = 0; i < 600 && C.phase !== 'delivery' && C.active; i++) pes.sim(1 / 60);
        if (!C.active) break;
        // Swing as the ball reaches the crease (v ~ 8.2 in pitch frame).
        for (let i = 0; i < 300 && C.phase === 'delivery'; i++) {
          const bp = C.ballPos();
          const v = (bp.x - g24.x) * Math.sin(0.041) + (bp.z - g24.z) * Math.cos(0.041);
          if (v >= 7.9) { key('Space', ' '); swings++; break; }
          pes.sim(1 / 60);
        }
        for (let i = 0; i < 900 && (C.phase === 'shot' || C.phase === 'delivery') && C.active; i++) pes.sim(1 / 60);
        if (C.score.runs >= C.score.target) break;
      }
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }));
      for (let i = 0; i < 900 && C.active; i++) pes.sim(1 / 60); // innings-over linger, then control returns
      R.cricket24 = { started, swings, ...C.score, activeAfter: C.active, held: P.held,
        best: G.state.best.cricket ?? null, cashDelta: G.state.cash - cash0 };
    }
    // Run 48 (playable hoops): F on the EC basketball court starts the
    // ten-shot round; each shot is charged with a real F press and released
    // with a second F press as the meter reaches the spot's ideal. A mission
    // must not start over the round, and E walks off a fresh one.
    reset();
    {
      const H = G.hoops, panel48 = document.querySelector('.gp-panel');
      const cash0 = G.state.cash;
      pes.tp(62.2, -159, 0); pes.sim(0.3);
      key('KeyF', 'f'); pes.sim(0.3);
      const started = H.active && P.held === 'ball';
      // Mission from the phone refuses over the round.
      key('KeyP', 'p'); pes.sim(0.2);
      panel48.querySelector('[data-mission="side-race"]')?.click(); pes.sim(0.2);
      const missionDuringHoops = G.missions.active?.def.id ?? null;
      if (G.panelOpen) { key('Escape', 'Escape'); pes.sim(0.2); }
      if (G.missions.active) G.missions.abandon(true);
      let presses = 0;
      for (let shot = 0; shot < 10 && H.active; shot++) {
        for (let i = 0; i < 600 && H.phase !== 'charging' && H.active; i++) {
          if (H.phase === 'ready') { key('KeyF', 'f'); presses++; }
          pes.sim(1 / 60);
        }
        for (let i = 0; i < 600 && H.phase === 'charging'; i++) {
          if (H.meter.power >= H.meter.ideal) { key('KeyF', 'f'); presses++; break; }
          pes.sim(1 / 60);
        }
        for (let i = 0; i < 900 && (H.phase === 'flight' || H.phase === 'dead') && H.active; i++) pes.sim(1 / 60);
      }
      for (let i = 0; i < 600 && H.active; i++) pes.sim(1 / 60); // round-over linger
      const round = { started, missionDuringHoops, presses, ...H.score,
        activeAfter: H.active, held: P.held, best: G.state.best.hoops ?? null,
        cashDelta: G.state.cash - cash0 };
      // Fresh round, E walks off.
      pes.tp(62.2, -159, 0); pes.sim(0.3);
      key('KeyF', 'f'); pes.sim(0.3);
      const restarted = H.active;
      key('KeyE', 'e'); pes.sim(0.3);
      R.hoops48 = { ...round, restarted, activeAfterWalkOff: H.active, heldAfterWalkOff: P.held };
    }
    // Run 49 (hoops interplay/motion hunt): the same meter-perfect release
    // must score at any frame rate (ball stepped once per frame made the
    // ideal marker lie at 20-30 fps); between shots the student must stay
    // at the spot just shot from (not pop to the next spot during the
    // dead-ball linger, and a teleport/escort then must end the round, not
    // be pinned back); releasing Space behind the phone must not shoot;
    // the prompt must not say "charge" during the settle wait; a follower
    // watches from beside the spot, not on it.
    reset();
    {
      const H = G.hoops;
      const startRound = () => { pes.tp(62.2, -159, 0); pes.sim(0.3); key('KeyF', 'f'); pes.sim(0.1); return H.active; };
      const chargeToIdeal = () => {
        for (let i = 0; i < 600 && H.phase !== 'charging' && H.active; i++) {
          if (H.phase === 'ready') key('KeyF', 'f');
          pes.sim(1 / 60);
        }
        for (let i = 0; i < 600 && H.phase === 'charging'; i++) {
          if (H.meter.power >= H.meter.ideal) { key('KeyF', 'f'); break; }
          pes.sim(1 / 60);
        }
      };
      const fpsShots = [];
      for (const fps of [20, 30, 120]) {
        const started = startRound();
        const promptWait = (() => { pes.frames(2, true); return document.getElementById('prompt').textContent; })();
        chargeToIdeal();
        const releasePower = +H.meter.power.toFixed(3), ideal = +H.meter.ideal.toFixed(3);
        for (let i = 0; i < fps * 6 && H.phase === 'flight'; i++) H.update(1 / fps, 'play');
        H.update(1 / 60, 'play'); // one dead-ball frame: where is the student pinned?
        const deadDistSpot0 = +Math.hypot(P.pos.x - H.spots[0].x, P.pos.z - H.spots[0].z).toFixed(2);
        const made = H.score.made;
        pes.tp(0, 0, 0); pes.sim(0.3); // map teleport during the linger
        const activeAfterDeadTp = H.active;
        if (H.active) { key('KeyE', 'e'); pes.sim(0.3); }
        fpsShots.push({ fps, started, promptWait, releasePower, ideal, made, deadDistSpot0, activeAfterDeadTp });
      }
      // Space charge, phone opens, Space released behind it: no shot.
      startRound();
      for (let i = 0; i < 600 && H.phase !== 'charging' && H.active; i++) {
        if (H.phase === 'ready') window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' })); // held, not tapped
        pes.sim(1 / 60);
      }
      pes.sim(0.4); // meter past the tap threshold, Space still held
      key('KeyP', 'p'); pes.sim(0.2);
      const panelDuringCharge = G.panelOpen;
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', key: ' ' }));
      pes.sim(0.2);
      const phaseAfterPanelRelease = H.phase;
      if (G.panelOpen) { key('Escape', 'Escape'); pes.sim(0.2); }
      key('KeyF', 'f'); pes.sim(0.1);
      const phaseAfterCloseF = H.phase;
      if (H.active) { key('KeyE', 'e'); pes.sim(0.3); }
      // Follower at the court.
      const mate = pes.crowd.cast[0];
      pes.tp(62.2, -159, 0); pes.sim(0.3);
      mate.x = P.pos.x + 3; mate.z = P.pos.z + 1;
      mate.y = pes.crowd.groundAt(mate.x, mate.z, P.pos.y + 1);
      G.social.setFollower(mate);
      key('KeyF', 'f'); pes.sim(0.3);
      let followerMin = 99;
      for (let i = 0; i < 16; i++) {
        pes.sim(0.5);
        if (i >= 6) followerMin = Math.min(followerMin, Math.hypot(mate.x - P.pos.x, mate.z - P.pos.z));
      }
      const follower = { active: H.active, min: +followerMin.toFixed(2),
        dist: +Math.hypot(mate.x - P.pos.x, mate.z - P.pos.z).toFixed(2) };
      G.social.setFollower(null);
      if (H.active) { key('KeyE', 'e'); pes.sim(0.3); }
      R.hoops49 = { fpsShots, panelDuringCharge, phaseAfterPanelRelease, phaseAfterCloseF, follower };
    }
    // Run 50 (playable badminton): F on the theatre court recruits an
    // opponent and starts a singles match; a mission must not start over
    // it. The bot plays it out through real input only — WASD to the
    // landing ring, F to serve/hit, A/D aim — until the match finishes,
    // then a fresh match is walked off with E and the opponent released.
    reset();
    {
      const B = G.badminton, panel50 = document.querySelector('.gp-panel');
      const cash0 = G.state.cash, matches0 = G.state.badminton?.matches ?? 0;
      const mate50 = pes.crowd.cast[1];
      mate50.x = B.court.x + 3; mate50.z = B.court.z + 2;
      mate50.y = pes.crowd.groundAt(mate50.x, mate50.z, 2);
      mate50.mode = 'stand'; mate50.goto = null; mate50.engaged = false;
      pes.tp(B.court.x, B.court.z, 0); pes.sim(0.3);
      key('KeyF', 'f'); pes.sim(0.3);
      const started = B.active && P.held === 'racket';
      const opponent = B.score.opponent;
      key('KeyP', 'p'); pes.sim(0.2);
      panel50.querySelector('[data-mission="side-race"]')?.click(); pes.sim(0.2);
      const missionDuringBadminton = G.missions.active?.def.id ?? null;
      if (G.panelOpen) { key('Escape', 'Escape'); pes.sim(0.2); }
      if (G.missions.active) G.missions.abandon(true);
      const held50 = new Set();
      const setKeys = codes => {
        for (const code of [...held50]) if (!codes.includes(code)) {
          window.dispatchEvent(new KeyboardEvent('keyup', { code })); held50.delete(code);
        }
        for (const code of codes) if (!held50.has(code)) {
          window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code.replace('Key', '').toLowerCase() }));
          held50.add(code);
        }
      };
      let swings = 0, frames = 0;
      while (B.active && frames < 14000) {
        frames++;
        const sh = B.shuttle, [pu, pv] = B.court.toUV(P.pos.x, P.pos.z);
        if (B.phase === 'serve' && B.score.server === 'player') {
          setKeys([(B.score.player + B.score.opp) % 2 ? 'KeyA' : 'KeyD']);
          key('KeyF', 'f'); swings++;
        } else if (B.phase === 'rally' && sh.by === 'opp' && sh.landing) {
          const L = sh.landing, inCourt = Math.abs(L.u) <= 2.59 && L.v <= 6.7 && L.v > 0;
          const tu = inCourt ? L.u : 0, tv = inCourt ? L.v : 3.6;
          const du = tu - pu, dv = tv - pv, dist = Math.hypot(du, dv);
          const codes = [];
          if (du > 0.22) codes.push('KeyD'); else if (du < -0.22) codes.push('KeyA');
          if (dv > 0.22) codes.push('KeyS'); else if (dv < -0.22) codes.push('KeyW');
          if (dist > 2.4) codes.push('ShiftLeft');
          const sd = Math.hypot(sh.u - pu, sh.v - pv);
          if (inCourt && sh.v > 0.1 && sd < 1.05 && sh.h > 0.45 && sh.h < 2.35) {
            // Aim the corner away from the opponent, clear when deep.
            setKeys([sh.u > 0 ? 'KeyA' : 'KeyD', ...(pv > 5 ? ['KeyW'] : [])]);
            key('KeyF', 'f'); swings++;
          } else setKeys(codes);
        } else setKeys([]);
        pes.sim(1 / 30);
      }
      setKeys([]);
      const finished = !B.active;
      const match = { started, missionDuringBadminton, swings, frames,
        ...B.score, opponent, finished, held: P.held,
        matchesDelta: (G.state.badminton?.matches ?? 0) - matches0,
        cashDelta: G.state.cash - cash0,
        oppFlagged: pes.crowd.list.some(p => p.badminton) };
      if (B.active) { key('KeyE', 'e'); pes.sim(0.3); }
      pes.tp(B.court.x, B.court.z, 0); pes.sim(0.3);
      key('KeyF', 'f'); pes.sim(0.3);
      const restarted = B.active;
      key('KeyE', 'e'); pes.sim(0.3);
      R.badminton50 = { ...match, restarted, activeAfterWalkOff: B.active,
        heldAfterWalkOff: P.held, oppFlaggedAfterWalkOff: pes.crowd.list.some(p => p.badminton) };
    }
    // Run 51 (badminton interplay/motion): Space must swing without also
    // jumping, the serve must be taken from the service box (not the net),
    // a default drive hit at a normal contact height must clear the tape
    // (run 50's trajectory netted every drive/drop below h~1.5), the
    // opponent must leave out shots to land, and a follower must watch
    // from the sideline instead of standing on the court. The bot waits
    // at the ring and hits late (h<1.25) with no aim keys — the plain
    // F-hit a first-time player makes.
    reset();
    {
      const B = G.badminton;
      const mate51 = pes.crowd.cast[1], fan51 = pes.crowd.cast[2];
      mate51.x = B.court.x + 3; mate51.z = B.court.z + 2;
      mate51.y = pes.crowd.groundAt(mate51.x, mate51.z, 2);
      mate51.mode = 'stand'; mate51.goto = null; mate51.engaged = false;
      const [fx, fz] = B.court.at(-4, 8);
      fan51.x = fx; fan51.z = fz; fan51.y = pes.crowd.groundAt(fx, fz, 2);
      fan51.mode = 'stand'; fan51.goto = null; fan51.engaged = false;
      G.social.setFollower(fan51);
      pes.tp(B.court.x, B.court.z, 0); pes.sim(0.3);
      key('KeyF', 'f'); pes.sim(0.3);
      const started51 = B.active;
      // Walk at the net during the serve wait: the service box must hold.
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w' }));
      pes.sim(1.4);
      const [, pvServe] = B.court.toUV(P.pos.x, P.pos.z);
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }));
      pes.sim(0.15);
      // Space serves — and must not also jump.
      const y0 = P.pos.y;
      key('Space', ' ');
      let jumpRise = 0;
      for (let i = 0; i < 16; i++) { pes.sim(0.05); jumpRise = Math.max(jumpRise, P.pos.y - y0); }
      const servedBySpace = B.phase === 'rally' || B.phase === 'dead' || B.score.player + B.score.opp > 0;
      const held51 = new Set();
      const setKeys51 = codes => {
        for (const code of [...held51]) if (!codes.includes(code)) {
          window.dispatchEvent(new KeyboardEvent('keyup', { code })); held51.delete(code);
        }
        for (const code of codes) if (!held51.has(code)) {
          window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code.replace('Key', '').toLowerCase() }));
          held51.add(code);
        }
      };
      let driveAttempts = 0, driveNetFaults = 0, outReturned = 0, frames51 = 0;
      let prevBy = null, prevLanding = null, fanUV = [0, 0];
      while (B.active && frames51 < 14000) {
        frames51++;
        const sh = B.shuttle, [pu, pv] = B.court.toUV(P.pos.x, P.pos.z);
        fanUV = B.court.toUV(fan51.x, fan51.z);
        if (prevBy === 'player' && sh.by === 'opp' && prevLanding &&
            (Math.abs(prevLanding.u) > 2.59 || prevLanding.v < -6.7)) outReturned++;
        prevBy = sh.by; prevLanding = sh.landing;
        if (B.phase === 'serve' && B.score.server === 'player' && B.wait <= 0) {
          setKeys51([]); key('KeyF', 'f'); // centre serve invites the return
        } else if (B.phase === 'rally' && sh.by === 'opp' && sh.landing) {
          const L = sh.landing, inCourt = Math.abs(L.u) <= 2.59 && L.v <= 6.7 && L.v > 0;
          const tu = inCourt ? L.u : 0, tv = inCourt ? L.v : 3.6;
          const du = tu - pu, dv = tv - pv, dist = Math.hypot(du, dv);
          const codes = [];
          if (du > 0.22) codes.push('KeyD'); else if (du < -0.22) codes.push('KeyA');
          if (dv > 0.22) codes.push('KeyS'); else if (dv < -0.22) codes.push('KeyW');
          if (dist > 2.4) codes.push('ShiftLeft');
          const sd = Math.hypot(sh.u - pu, sh.v - pv);
          if (inCourt && sh.v > 0.1 && sd < 1.05 && sh.h > 0.45 && sh.h < 1.25) {
            setKeys51([sh.u > 0 ? 'KeyA' : 'KeyD']); // aim only: a plain drive
            key('KeyF', 'f');
            const after = B.shuttle;
            if (after.by === 'player' && after.landing?.kind === 'drive') {
              driveAttempts++; if (after.netFault) driveNetFaults++;
            }
          } else setKeys51(codes);
        } else setKeys51([]);
        pes.sim(1 / 30);
      }
      setKeys51([]);
      if (B.active) { key('KeyE', 'e'); pes.sim(0.3); }
      G.social.setFollower(null);
      R.badminton51 = { started: started51, pvServe: +pvServe.toFixed(2),
        jumpRise: +jumpRise.toFixed(2), servedBySpace, driveAttempts, driveNetFaults,
        outReturned, fanU: +fanUV[0].toFixed(2), fanV: +fanUV[1].toFixed(2),
        score: `${B.score.player}-${B.score.opp}`, frames: frames51 };
    }
    // Run 52 (playable table tennis): F beside a baked games-room table
    // recruits an opponent and starts a singles match; a mission must not
    // start over it. The bot plays it out through real input only — WASD
    // to the bounce ring, F to serve/hit after the bounce, A/D aim —
    // checking Space serves without jumping, service alternates every two
    // points, and a follower watches from beside the table. Then a fresh
    // match is walked off with E and the opponent released.
    reset();
    {
      const TT = G.tabletennis, panel52 = document.querySelector('.gp-panel');
      const cash0 = G.state.cash, matches0 = G.state.tabletennis?.matches ?? 0;
      const tb = TT.tables[0];
      const mate52 = pes.crowd.cast[1], fan52 = pes.crowd.cast[2];
      mate52.x = tb.x + 2; mate52.z = tb.z + 2; mate52.y = tb.y;
      mate52.mode = 'stand'; mate52.goto = null; mate52.engaged = false;
      fan52.x = tb.x - 3; fan52.z = tb.z - 3; fan52.y = tb.y;
      fan52.mode = 'stand'; fan52.goto = null; fan52.engaged = false;
      G.social.setFollower(fan52);
      P.place(tb.x + 1.8, tb.z, 0, tb.y + 1.2); pes.sim(0.3);
      key('KeyF', 'f'); pes.sim(0.3);
      const started = TT.active && P.held === 'paddle';
      const opponent = TT.score.opponent;
      key('KeyP', 'p'); pes.sim(0.2);
      panel52.querySelector('[data-mission="side-race"]')?.click(); pes.sim(0.2);
      const missionDuringTT = G.missions.active?.def.id ?? null;
      if (G.panelOpen) { key('Escape', 'Escape'); pes.sim(0.2); }
      if (G.missions.active) G.missions.abandon(true);
      // Space serves — and must not also jump.
      while (TT.active && TT.phase === 'serve' && TT.wait > 0) pes.sim(0.1);
      const y0 = P.pos.y;
      key('Space', ' ');
      let jumpRise = 0;
      for (let i = 0; i < 16; i++) { pes.sim(0.05); jumpRise = Math.max(jumpRise, P.pos.y - y0); }
      const servedBySpace = TT.phase === 'rally' || TT.phase === 'dead' || TT.score.player + TT.score.opp > 0;
      const held52 = new Set();
      const setKeys52 = codes => {
        for (const code of [...held52]) if (!codes.includes(code)) {
          window.dispatchEvent(new KeyboardEvent('keyup', { code })); held52.delete(code);
        }
        for (const code of codes) if (!held52.has(code)) {
          window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code.replace('Key', '').toLowerCase() }));
          held52.add(code);
        }
      };
      let swings = 0, frames = 0, fanUV = [0, 0];
      const servers = [TT.score.server[0]]; // first serve went by Space, before the loop
      let lastServeTotal = 0;
      while (TT.active && frames < 16000) {
        frames++;
        const b = TT.ball, T = TT.table;
        if (!T) break;
        const [pu, pv] = T.toUV(P.pos.x, P.pos.z);
        fanUV = T.toUV(fan52.x, fan52.z);
        if (TT.phase === 'serve') {
          const total = TT.score.player + TT.score.opp;
          if (total !== lastServeTotal) { lastServeTotal = total; servers.push(TT.score.server[0]); }
        }
        if (TT.phase === 'serve' && TT.score.server === 'player' && TT.wait <= 0) {
          setKeys52([(TT.score.player + TT.score.opp) % 2 ? 'KeyA' : 'KeyD']);
          key('KeyF', 'f'); swings++;
        } else if (TT.phase === 'rally' && b.by === 'opp' && b.bounce) {
          const inTable = Math.abs(b.bounce.u) <= 0.7625 && b.bounce.v <= 1.37 && b.bounce.v > 0;
          const tu = inTable ? Math.max(-1.3, Math.min(1.3, b.bounce.u * 1.25)) : 0, tv = 2.0;
          const [tx, tz] = T.at(tu, tv);
          const dx = tx - P.pos.x, dz = tz - P.pos.z;
          const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw);
          const rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
          const codes = [];
          if (dx * fx + dz * fz > 0.07) codes.push('KeyW');
          else if (dx * fx + dz * fz < -0.07) codes.push('KeyS');
          if (dx * rx + dz * rz > 0.07) codes.push('KeyD');
          else if (dx * rx + dz * rz < -0.07) codes.push('KeyA');
          if (Math.hypot(dx, dz) > 0.9) codes.push('ShiftLeft');
          const sd = Math.hypot(b.u - pu, b.v - pv);
          if (inTable && b.k > 0.6 && b.v > 0.1 && sd < 0.8 && b.h > 0.5 && b.h < 1.5) {
            setKeys52([b.u > 0 ? 'KeyA' : 'KeyD']);
            key('KeyF', 'f'); swings++;
          } else setKeys52(codes);
        } else setKeys52([]);
        pes.sim(1 / 30);
      }
      setKeys52([]);
      const finished = !TT.active;
      const match = { started, missionDuringTT, swings, frames, servedBySpace,
        jumpRise: +jumpRise.toFixed(2), servers: servers.join(''),
        fanU: +fanUV[0].toFixed(2), fanV: +fanUV[1].toFixed(2),
        ...TT.score, opponent, finished, held: P.held,
        matchesDelta: (G.state.tabletennis?.matches ?? 0) - matches0,
        cashDelta: G.state.cash - cash0,
        oppFlagged: pes.crowd.list.some(p => p.tt) };
      if (TT.active) { key('KeyE', 'e'); pes.sim(0.3); }
      P.place(tb.x + 1.8, tb.z, 0, tb.y + 1.2); pes.sim(0.3);
      key('KeyF', 'f'); pes.sim(0.3);
      const restarted = TT.active;
      key('KeyE', 'e'); pes.sim(0.3);
      G.social.setFollower(null);
      R.tabletennis52 = { ...match, restarted, activeAfterWalkOff: TT.active,
        heldAfterWalkOff: P.held, oppFlaggedAfterWalkOff: pes.crowd.list.some(p => p.tt) };
    }
    // Run 53 (table tennis interplay/motion hunt): the advertised Shift
    // smash must actually be reachable (post-bounce ball peaked at 0.84 m
    // against a h>1.15 gate), a serve must not be volleyed before its
    // bounce on the receiver's side (serve bounce k=0.72 vs swing gate
    // k>=0.58), and a net fault must still be called when a huge frame
    // step jumps the ball past the tape window. Bot plays through real
    // WASD/F/Shift input; only the net-fault frame steps call update()
    // directly, like the run-49 hoops fps probe.
    reset();
    {
      const TT = G.tabletennis;
      const tb = TT.tables[0];
      const mate53 = pes.crowd.cast[1];
      mate53.x = tb.x + 2; mate53.z = tb.z + 2; mate53.y = tb.y;
      mate53.mode = 'stand'; mate53.goto = null; mate53.engaged = false;
      P.place(tb.x + 1.8, tb.z, 0, tb.y + 1.2); pes.sim(0.3);
      key('KeyF', 'f'); pes.sim(0.3);
      const started53 = TT.active;
      const held53 = new Set();
      const setKeys53 = codes => {
        for (const code of [...held53]) if (!codes.includes(code)) {
          window.dispatchEvent(new KeyboardEvent('keyup', { code })); held53.delete(code);
        }
        for (const code of codes) if (!held53.has(code)) {
          window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code.replace('Key', '').toLowerCase() }));
          held53.add(code);
        }
      };
      const moveCodes53 = (tu, tv) => {
        const T = TT.table; if (!T) return [];
        const [tx, tz] = T.at(tu, tv);
        const dx = tx - P.pos.x, dz = tz - P.pos.z;
        const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw);
        const rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
        const codes = [];
        if (dx * fx + dz * fz > 0.07) codes.push('KeyW');
        else if (dx * fx + dz * fz < -0.07) codes.push('KeyS');
        if (dx * rx + dz * rz > 0.07) codes.push('KeyD');
        else if (dx * rx + dz * rz < -0.07) codes.push('KeyA');
        if (Math.hypot(dx, dz) > 0.9) codes.push('ShiftLeft');
        return codes;
      };
      // Phase A: concede the first two points (stand still) so the
      // opponent serves, then try to volley that serve before its bounce.
      let volleyBy = null, returnBy = null, volleyTried = false;
      for (let frames = 0; TT.active && frames < 6000 && returnBy === null; frames++) {
        const b = TT.ball, T = TT.table;
        if (!T) break;
        if (volleyTried && TT.phase === 'dead') { returnBy = 'opp'; break; }
        const [pu, pv] = T.toUV(P.pos.x, P.pos.z);
        if (TT.phase === 'serve' && TT.score.server === 'player' && TT.wait <= 0) {
          setKeys53([]); key('KeyF', 'f');
        } else if (TT.phase === 'rally' && b.by === 'opp' && b.bounce?.kind === 'serve') {
          const sd = Math.hypot(b.u - pu, b.v - pv);
          if (!volleyTried && b.k >= 0.62 && b.k < 0.7 && b.v > 0.05 && sd < 1.0) {
            setKeys53([]); key('KeyF', 'f'); volleyTried = true;
            pes.sim(1 / 30); volleyBy = TT.ball.by; continue;
          }
          if (volleyTried && b.k > 0.8 && sd < 0.95 && b.h > 0.45) {
            setKeys53([b.u > 0 ? 'KeyA' : 'KeyD']); key('KeyF', 'f');
            pes.sim(1 / 30);
            if (TT.ball.by === 'player' || TT.phase !== 'rally') returnBy = TT.ball.by ?? 'opp';
            continue;
          }
          setKeys53(moveCodes53(Math.max(-1.3, Math.min(1.3, b.bounce.u)), 1.55));
        } else setKeys53([]);
        pes.sim(1 / 30);
      }
      // Phase B: play the match out, smashing high balls with Shift+F,
      // and once chop from deep (a certain net fault) then step the ball
      // in two huge frames across the tape.
      let smashCount = 0, oppSmashCount = 0, maxIncomingH = 0, netStep = null;
      const kinds53 = {};
      for (let frames = 0; TT.active && frames < 20000; frames++) {
        const b = TT.ball, T = TT.table;
        if (!T) break;
        const [pu, pv] = T.toUV(P.pos.x, P.pos.z);
        if (b.by === 'opp' && b.v > 0.1 && b.k > (b.bounce?.kind === 'serve' ? 0.72 : 0.58)) maxIncomingH = Math.max(maxIncomingH, b.h);
        if (b.by === 'player' && b.bounce) kinds53[b.bounce.kind] = (kinds53[b.bounce.kind] ?? 0) + 1;
        if (TT.phase === 'serve' && TT.score.server === 'player' && TT.wait <= 0) {
          setKeys53([(TT.score.player + TT.score.opp) % 2 ? 'KeyA' : 'KeyD']);
          key('KeyF', 'f');
        } else if (TT.phase === 'rally' && b.by === 'opp' && b.bounce) {
          const inTable = Math.abs(b.bounce.u) <= 0.7625 && b.bounce.v <= 1.37 && b.bounce.v > 0;
          const sd = Math.hypot(b.u - pu, b.v - pv);
          const bounceK = b.bounce.kind === 'serve' ? 0.72 : 0.58;
          if (!netStep && inTable && b.bounce.kind !== 'serve' && b.bounce.v > 0.8 && b.v > 2.3 && sd < 0.9) {
            const oppBefore = TT.score.opp;
            setKeys53(['KeyS']); key('KeyF', 'f'); pes.sim(1 / 30);
            if (TT.ball.by === 'player' && TT.ball.netFault) {
              const kNet = TT.ball.kNet ?? 0.51, k0 = TT.ball.k;
              TT.update(Math.max(0.01, (kNet - 0.02 - k0) * 0.95), 'play');
              TT.update(0.3 * 0.95, 'play');
              netStep = { oppBefore, oppAfter: TT.score.opp, phase: TT.phase, kNet: +kNet.toFixed(3) };
            } else netStep = { oppBefore, oppAfter: TT.score.opp, phase: TT.phase, missed: TT.ball.by };
          } else if (!netStep && inTable && b.bounce.kind !== 'serve' && b.bounce.v > 0.8) {
            setKeys53(moveCodes53(Math.max(-1.3, Math.min(1.3, b.bounce.u)), 2.85));
          } else if (inTable && b.k > bounceK && sd < 0.85 && b.h > 0.86) {
            setKeys53(['ShiftLeft', b.u > 0 ? 'KeyA' : 'KeyD']); key('KeyF', 'f'); smashCount++;
          } else if (inTable && b.k > 0.88 && sd < 0.95 && b.h > 0.45) {
            setKeys53([b.u > 0 ? 'KeyA' : 'KeyD']); key('KeyF', 'f');
          } else {
            const tu = inTable ? Math.max(-1.3, Math.min(1.3, b.bounce.u * 1.25)) : 0;
            setKeys53(moveCodes53(tu, 2.0));
          }
        } else setKeys53([]);
        pes.sim(1 / 30);
      }
      setKeys53([]);
      if (TT.ball.by === 'opp' && TT.ball.bounce?.kind === 'smash') oppSmashCount++;
      R.tabletennis53 = { started: started53, volleyTried, volleyBy, returnBy,
        smashAttempts: smashCount, kinds: kinds53, maxIncomingH: +maxIncomingH.toFixed(3),
        netStep, finished: !TT.active, score: `${TT.score.player}-${TT.score.opp}` };
      if (TT.active) { key('KeyE', 'e'); pes.sim(0.3); }
    }
    // Run 54 (playable carrom): F beside a baked games-room board recruits
    // an opponent and racks white/black/queen; a mission must not start
    // over it. The bot plays the whole board through real input only —
    // W/S slides the striker, A/D aims at the ghost-ball line, Space
    // charges (without jumping) and F flicks on the power — while the
    // opponent answers with its own shots. Then a fresh board is walked
    // off with E and the opponent released.
    reset();
    {
      const CR = G.carrom, panel54 = document.querySelector('.gp-panel');
      const cash0 = G.state.cash, boards0 = G.state.carrom?.boards ?? 0;
      const bd = CR.boards[0];
      const mate54 = pes.crowd.cast[1], fan54 = pes.crowd.cast[2];
      mate54.x = bd.x + 2; mate54.z = bd.z + 2; mate54.y = bd.y;
      mate54.mode = 'stand'; mate54.goto = null; mate54.engaged = false;
      fan54.x = bd.x - 3; fan54.z = bd.z - 3; fan54.y = bd.y;
      fan54.mode = 'stand'; fan54.goto = null; fan54.engaged = false;
      G.social.setFollower(fan54);
      P.place(bd.x + 1.6, bd.z, 0, bd.y + 1.2); pes.sim(0.3);
      key('KeyF', 'f'); pes.sim(0.3);
      const started54 = CR.active && P.held === 'carrom' &&
        CR.score.white === 9 && CR.score.black === 9 && CR.score.queen === 'on';
      const opponent54 = CR.score.opponent;
      key('KeyP', 'p'); pes.sim(0.2);
      panel54.querySelector('[data-mission="side-race"]')?.click(); pes.sim(0.2);
      const missionDuringCarrom = G.missions.active?.def.id ?? null;
      if (G.panelOpen) { key('Escape', 'Escape'); pes.sim(0.2); }
      if (G.missions.active) G.missions.abandon(true);
      const held54 = new Set();
      const setKeys54 = codes => {
        for (const code of [...held54]) if (!codes.includes(code)) {
          window.dispatchEvent(new KeyboardEvent('keyup', { code })); held54.delete(code);
        }
        for (const code of codes) if (!held54.has(code)) {
          window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code.replace('Key', '').toLowerCase() }));
          held54.add(code);
        }
      };
      // Best ghost-ball line for a white coin (or the queen while a cover
      // is still possible), mirroring what a player reads off the guide.
      const plan54 = () => {
        const sc = CR.score;
        const targets = CR.coins.filter(c => c.kind === 'white' ||
          (c.kind === 'queen' && sc.queen === 'on' && sc.white >= 2));
        let best = null;
        for (const coin of targets) {
          for (const pu of [-0.4, 0.4]) for (const pv of [-0.4, 0.4]) {
            const du = pu - coin.u, dv = pv - coin.v, dl = Math.hypot(du, dv);
            const gu = coin.u - du / dl * 0.046, gv = coin.v - dv / dl * 0.046;
            if (gv > 0.22) continue; // ghost behind the baseline: aim would clamp and never converge
            const su = gu + (gu - pu) / (gv - pv) * (0.3 - gv);
            if (Math.abs(su) > 0.26) continue; // striker slide range; beyond it the bot slides forever
            const dist = Math.hypot(gu - su, gv - 0.3) + dl;
            let blocked = 0;
            for (const o of CR.coins) {
              if (o === coin) continue;
              for (const [ax, ay, bx, by] of [[su, 0.3, gu, gv], [coin.u, coin.v, pu, pv]]) {
                const abx = bx - ax, aby = by - ay, len2 = abx * abx + aby * aby;
                const tt = Math.max(0, Math.min(1, ((o.u - ax) * abx + (o.v - ay) * aby) / len2));
                if (Math.hypot(o.u - (ax + abx * tt), o.v - (ay + aby * tt)) < 0.042) blocked += 0.45;
              }
            }
            const score = dist + Math.abs(Math.atan2(gu - su, 0.3 - gv)) * 0.35 + blocked;
            if (!best || score < best.score) best = { score, su, gu, gv, dist };
          }
        }
        return best;
      };
      let flicks = 0, jumpRise54 = 0, fanUV54 = [0, 0];
      const phaseFrames54 = {};
      const y54 = P.pos.y;
      for (let frames = 0; CR.active && frames < 24000; frames++) {
        const B = CR.board;
        phaseFrames54[CR.phase + ':' + CR.score.turn] = (phaseFrames54[CR.phase + ':' + CR.score.turn] ?? 0) + 1;
        if (B) fanUV54 = B.toUV(fan54.x, fan54.z);
        jumpRise54 = Math.max(jumpRise54, P.pos.y - y54);
        if (CR.score.turn === 'player' && CR.phase === 'aim') {
          const plan = plan54();
          const a = CR.aimState;
          if (!plan) { setKeys54([]); key('KeyF', 'f'); }
          else if (Math.abs(a.strikerU - plan.su) > 0.012) { // > the 0.0107/frame slide step, else it oscillates forever (run 55)
            setKeys54([plan.su > a.strikerU ? 'KeyW' : 'KeyS']); // W slides +u, S slides -u
          } else {
            const wantAim = Math.atan2(plan.gu - a.strikerU, 0.3 - plan.gv);
            if (Math.abs(a.aim - wantAim) > 0.02) { // > the 0.0183/frame aim step, else it oscillates
              setKeys54([wantAim > a.aim ? 'KeyD' : 'KeyA']); // D aims +u, A aims -u
            } else {
              setKeys54([]);
              key('Space', ' '); // charge — must not jump
              const speed = Math.min(2.75, Math.max(0.95, Math.sqrt(2 * 0.55 * (plan.dist + 0.35)) * 1.12));
              const wantPower = Math.max(0.15, Math.min(0.95, (speed - 0.55) / 2.35));
              let guard = 0;
              while (CR.active && CR.phase === 'charging' && CR.aimState.power < wantPower && guard++ < 200) {
                pes.sim(1 / 60);
                jumpRise54 = Math.max(jumpRise54, P.pos.y - y54);
              }
              key('KeyF', 'f'); flicks++;
            }
          }
        } else if (CR.score.turn === 'player' && CR.phase === 'charging') {
          setKeys54([]); key('KeyF', 'f'); flicks++; // plan-null charge: flick anyway
        } else setKeys54([]);
        pes.sim(1 / 30);
      }
      setKeys54([]);
      const finished54 = !CR.active;
      const board54 = { ...CR.score, started: started54, opponent: opponent54, missionDuringCarrom,
        flicks, phaseFrames: phaseFrames54, jumpRise: +jumpRise54.toFixed(2),
        fanU: +fanUV54[0].toFixed(2), fanV: +fanUV54[1].toFixed(2),
        finished: finished54, held: P.held,
        boardsDelta: (G.state.carrom?.boards ?? 0) - boards0,
        cashDelta: G.state.cash - cash0,
        oppFlagged: pes.crowd.list.some(p => p.carrom) };
      if (CR.active) { key('KeyE', 'e'); pes.sim(0.3); }
      P.place(bd.x + 1.6, bd.z, 0, bd.y + 1.2); pes.sim(0.3);
      key('KeyF', 'f'); pes.sim(0.3);
      const restarted54 = CR.active;
      key('KeyE', 'e'); pes.sim(0.3);
      G.social.setFollower(null);
      R.carrom54 = { ...board54, restarted: restarted54, activeAfterWalkOff: CR.active,
        heldAfterWalkOff: P.held, oppFlaggedAfterWalkOff: pes.crowd.list.some(p => p.carrom) };
    }
    // Run 55 (carrom interplay/motion/visual hunt): the coins must sit ON
    // the baked board top (not buried under it), the players must stand on
    // the stool sides of the baked board, aim keys must not walk the body,
    // I-key eating must not swap the stance prop away, and a queen+cover
    // shot that also pockets the striker is a foul — queen returns, no +3.
    reset();
    {
      const CR = G.carrom;
      const bd = CR.boards[0];
      const mate55 = pes.crowd.cast[1];
      mate55.x = bd.x + 2; mate55.z = bd.z + 2; mate55.y = bd.y;
      mate55.mode = 'stand'; mate55.goto = null; mate55.engaged = false;
      P.place(bd.x + 1.6, bd.z, 0, bd.y + 1.2); pes.sim(0.3);
      key('KeyF', 'f'); pes.sim(0.3);
      const started55 = CR.active && CR.phase === 'aim';
      const B55 = CR.board;
      // Baked board: top surface 0.73 above the floor, stools on local z.
      let queenY = null, markings55 = 0;
      pes.scene.traverse(o => {
        if (o.name === 'carrom-queen') queenY = o.position.y;
        if (o.name === 'carrom-marking' && o.visible && o.parent?.visible) markings55++;
      });
      const coinLift = queenY == null ? null : +(queenY - B55.y).toFixed(3);
      const [pvx, pvz] = B55.at(0, 1);
      const stoolSideDot = +(((pvx - B55.x) * Math.sin(B55.rot) + (pvz - B55.z) * Math.cos(B55.rot))).toFixed(3);
      const playerUV55 = B55.toUV(P.pos.x, P.pos.z).map(n => +n.toFixed(2));
      const playerLift55 = +(P.pos.y - B55.y).toFixed(2);
      // Aim keys are board input, not walking: hold A for a second.
      const facing0 = P.facing;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', key: 'a' }));
      let maxVel55 = 0, maxGait55 = 0;
      for (let i = 0; i < 60; i++) {
        pes.sim(1 / 60);
        maxVel55 = Math.max(maxVel55, Math.hypot(P.vel.x, P.vel.z));
        maxGait55 = Math.max(maxGait55, P.gait ?? 0);
      }
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyA', key: 'a' }));
      const aimAfterA = +CR.aimState.aim.toFixed(3);
      let dFace55 = Math.abs(P.facing - facing0) % (Math.PI * 2);
      if (dFace55 > Math.PI) dFace55 = Math.PI * 2 - dFace55;
      // Eating from the bag must not take the stance away.
      G.state.inventory.coffee = 1; G.state.thirst = 40;
      key('KeyI', 'i'); pes.sim(0.2);
      const heldAfterEat55 = P.held;
      pes.sim(7);
      const heldAfterTimer55 = P.held;
      // Stage queen+white by the far pocket, park the rest clear, then play
      // the shot through real input on the exact key-step grid (slide 15
      // steps, aim 46 steps, charge 40 steps): queen, white AND striker
      // all drop. Foul: queen returns to the centre, no +3, turn passes.
      const discs55 = CR.discs;
      let park55 = 0;
      for (const d of discs55) {
        d.vu = 0; d.vv = 0; d.on = true;
        if (d.kind === 'queen') { d.u = 0.339; d.v = -0.292; }
        else if (park55 === 0 && d.kind === 'white') { d.u = 0.364; d.v = -0.366; park55++; }
        else { d.u = -0.34 + (park55 % 5) * 0.055; d.v = -0.28 + Math.floor(park55 / 5) * 0.06; park55++; }
      }
      const hold55 = (code, frames) => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code.replace('Key', '').toLowerCase() }));
        for (let i = 0; i < frames; i++) pes.sim(1 / 60);
        window.dispatchEvent(new KeyboardEvent('keyup', { code, key: code.replace('Key', '').toLowerCase() }));
      };
      // Drive slide/aim onto the grid targets by feedback (one frame at a
      // time), discovering each key's sign first so the staging lands
      // whichever way the mapping runs.
      const drive55 = (get, target, keyA, keyB, step) => {
        const before = get(); hold55(keyA, 1);
        const plusKey = get() >= before ? keyA : keyB;
        const minusKey = plusKey === keyA ? keyB : keyA;
        for (let i = 0; i < 300 && Math.abs(target - get()) > step * 0.51; i++) {
          hold55(target > get() ? plusKey : minusKey, 1);
        }
      };
      drive55(() => CR.aimState.strikerU, 0.08, 'KeyW', 'KeyS', 0.32 / 60);
      drive55(() => CR.aimState.aim, 0.4216667, 'KeyD', 'KeyA', 0.55 / 60);
      const staged55 = { strikerU: +CR.aimState.strikerU.toFixed(3), aim: +CR.aimState.aim.toFixed(3) };
      key('KeyF', 'f');
      for (let i = 0; i < 40; i++) pes.sim(1 / 60);
      key('KeyF', 'f');
      for (let i = 0; i < 60 * 12 && CR.phase === 'rolling'; i++) pes.sim(1 / 60);
      const foul55 = { ...CR.score, phase: CR.phase };
      if (CR.active) { key('KeyE', 'e'); pes.sim(0.3); }
      let markingsAfterQuit = 0;
      pes.scene.traverse(o => { if (o.name === 'carrom-marking' && o.visible && o.parent?.visible) markingsAfterQuit++; });
      R.carrom55 = { started: started55, coinLift, stoolSideDot, playerUV: playerUV55, playerLift: playerLift55, markings55,
        maxVel: +maxVel55.toFixed(2), maxGait: +maxGait55.toFixed(2), dFace: +dFace55.toFixed(3), aimAfterA,
        heldAfterEat: heldAfterEat55, heldAfterTimer: heldAfterTimer55,
        staged: staged55, foul: foul55, markingsAfterQuit };
    }
    // Run 25 (economy/missions/social depth, cricket interplay): a mission and
    // an innings must not overlap (objective HUD fight, timer running while
    // pinned, photo objective auto-completing at the crease); Space/F must not
    // swing behind the phone; food must not eat the bat; a 3-star escort, a
    // save load and creative mode must all treat the innings sanely.
    reset();
    {
      const C = G.cricket, g25 = C.ground, panel25 = document.querySelector('.gp-panel');
      const obj25 = document.querySelector('.gp-objective');
      const startCricket = () => { pes.tp(g25.x, g25.z, 0); pes.sim(0.3); key('KeyF', 'f'); pes.sim(0.3); return C.active; };
      const walkOff = () => { if (C.active) { key('KeyE', 'e'); pes.sim(0.3); } };
      // Mission active -> F at the pitch must not start an innings.
      key('KeyP', 'p'); pes.sim(0.2);
      panel25.querySelector('[data-mission="side-photo"]')?.click(); pes.sim(0.2);
      const missionFirst = G.missions.active?.def.id ?? null;
      const cricketDuringMission = startCricket();
      walkOff();
      if (G.missions.active) G.missions.abandon(true);
      pes.sim(0.3);
      // Innings active -> starting a mission from the phone must refuse, and
      // the next-mission HUD must not clobber the cricket objective.
      const innings = startCricket();
      key('KeyP', 'p'); pes.sim(0.2);
      panel25.querySelector('[data-mission="side-race"]')?.click(); pes.sim(0.2);
      const missionDuringCricket = G.missions.active?.def.id ?? null;
      if (G.panelOpen) { key('Escape', 'Escape'); pes.sim(0.2); }
      if (G.missions.active) G.missions.abandon(true);
      let objClobber = false;
      for (let i = 0; i < 25; i++) { pes.sim(0.1); if (/Next mission/.test(obj25.textContent)) objClobber = true; }
      // Phone open mid-delivery: Space must not swing, F closes the panel.
      for (let i = 0; i < 1800 && C.active; i++) {
        if (C.phase === 'delivery') {
          const bp = C.ballPos();
          const v = (bp.x - g25.x) * Math.sin(0.041) + (bp.z - g25.z) * Math.cos(0.041);
          const u = (bp.x - g25.x) * Math.cos(0.041) - (bp.z - g25.z) * Math.sin(0.041);
          if (v >= 7.6 && Math.abs(u - 0.45) < 0.9) break; // a wide is unreachable: wait for a hittable ball
        }
        pes.sim(1 / 60);
      }
      key('KeyP', 'p'); pes.sim(0.2);
      key('Space', ' '); pes.sim(0.2);
      const phaseAfterPanelSpace = C.phase;
      key('KeyF', 'f'); pes.sim(0.2);
      const panelAfterF = G.panelOpen, phaseAfterPanelF = C.phase;
      if (G.panelOpen) { key('Escape', 'Escape'); pes.sim(0.2); }
      walkOff();
      // Eating from the bag must not replace (or later clear) the bat.
      startCricket();
      G.state.inventory.water = 1; G.state.thirst = 40;
      key('KeyI', 'i'); pes.sim(0.2);
      const heldAfterEat = P.held, thirstAfterEat = G.state.thirst;
      pes.sim(6.5); // past the food held-prop timer
      const heldAfterTimer = P.held, activeAfterTimer = C.active;
      walkOff();
      // 3 stars mid-innings: fine + escort to the gate ends the innings
      // (the crease pin used to teleport the student straight back).
      startCricket();
      G.state.cash = 1000; G.state.attention = 3;
      pes.sim(6);
      const escort = { active: C.active, cash: G.state.cash,
        distGround: Math.round(Math.hypot(P.pos.x - g25.x, P.pos.z - g25.z)), held: P.held };
      walkOff(); G.state.attention = 0;
      // Loading a save mid-innings ends it (missions already abandon; the
      // innings used to run on over the restored state, pin and all).
      pes.tp(-60, 220, 0); pes.sim(0.3); G.saves.save('3', true);
      startCricket();
      key('KeyP', 'p'); pes.sim(0.2);
      panel25.querySelector('[data-tab="save"]')?.click(); pes.sim(0.2);
      panel25.querySelector('[data-saves]')?.click(); pes.sim(0.2);
      panel25.querySelector('[data-load="3"]')?.click(); pes.sim(0.5);
      const loadMid = { active: C.active, held: P.held,
        distSave: Math.round(Math.hypot(P.pos.x + 60, P.pos.z - 220)) };
      walkOff();
      // Creative: rewards already pause; the needs cost must too.
      pes.tp(g25.x, g25.z, 0); pes.sim(0.3);
      if (!P.creative) { key('KeyG', 'g'); pes.sim(0.2); }
      key('KeyF', 'f'); pes.sim(0.3);
      const creativeInnings = C.active;
      G.state.energy = 50; G.state.thirst = 50; G.state.cash = 1000;
      for (let i = 0; i < 180 && C.active; i++) pes.sim(1); // leave every ball
      const creative = { started: creativeInnings, activeAfter: C.active,
        energy: Math.round(G.state.energy), thirst: Math.round(G.state.thirst), cash: G.state.cash };
      if (P.creative) { key('KeyG', 'g'); pes.sim(0.2); }
      walkOff();
      R.cricket25 = { missionFirst, cricketDuringMission, innings, missionDuringCricket,
        objClobber, phaseAfterPanelSpace, panelAfterF, phaseAfterPanelF,
        heldAfterEat, thirstAfterEat: Math.round(thirstAfterEat), heldAfterTimer, activeAfterTimer,
        escort, loadMid, creative };
    }
    // Run 30 (zombie mode): typed ZOMBIEPES turns the nearest students,
    // who shamble in and tag a standing player; antidote coffees cure the
    // horde a third at a time, wave 1 clears into wave 2, toggling the
    // cheat off cures everyone. Missions refuse during the outbreak.
    reset();
    {
      const Z = G.zombie, panel30 = document.querySelector('.gp-panel');
      pes.tp(38, -14, 0); pes.sim(0.5); // main-block forecourt: students about
      type('ZOMBIEPES'); pes.sim(0.5);
      const started = Z.active && G.cheats.has('ZOMBIEPES') && Z.score.horde >= 4;
      const horde0 = Z.score.horde, antidote0 = Z.antidote && { ...Z.antidote };
      key('KeyP', 'p'); pes.sim(0.2);
      panel30.querySelector('[data-mission="side-race"]')?.click(); pes.sim(0.2);
      const missionDuringZombie = G.missions.active?.def.id ?? null;
      if (G.panelOpen) { key('Escape', 'Escape'); pes.sim(0.2); }
      // Stand still: the horde must close in and land a tag.
      let tagT = 0;
      while (Z.active && Z.score.hearts === 3 && tagT < 40) { pes.sim(0.5); tagT += 0.5; }
      const heartsAfterTag = Z.score.hearts;
      // Fetch the three antidote coffees (teleport = the run, compressed).
      const hordeTrail = [Z.score.horde];
      for (let i = 0; i < 3 && Z.active && Z.antidote; i++) {
        pes.tp(Z.antidote.x, Z.antidote.z, 0); pes.sim(0.6);
        hordeTrail.push(Z.score.horde);
      }
      const cleared = Z.phase === 'rest' && Z.score.horde === 0 && Z.score.got === 3;
      pes.sim(8); // rest, then wave 2 turns a fresh, bigger horde
      const wave2 = { wave: Z.score.wave, horde: Z.score.horde, active: Z.active };
      type('ZOMBIEPES'); pes.sim(0.5); // toggle off: everyone cured
      const anyZombie = pes.crowd.list.some(p => p.zombie);
      R.zombie30 = { started, horde0, antidote: antidote0?.name ?? null, missionDuringZombie,
        tagT, heartsAfterTag, hordeTrail, cleared, wave2,
        offActive: Z.active, anyZombie, cheatOff: !G.cheats.has('ZOMBIEPES'),
        best: G.state.best.zombieWave ?? null };
    }

    // Run 56 (god-mode: campus animals). Named dogs/cats at real places:
    // F pets (bond + XP, cooldown blocks farming), carrying food turns F
    // into feeding (item consumed, bigger bond, dog follows), charging a
    // cat scatters it, pigeons scatter/circle, night puts them to sleep.
    reset();
    {
      const AN = G.animals;
      const dogs = AN.list.filter(a => a.kind === 'dog'), cats = AN.list.filter(a => a.kind === 'cat');
      const roster = { dogs: dogs.length, cats: cats.length, birds: AN.birds.length,
        names: new Set(AN.list.map(a => a.name)).size,
        homesOk: AN.list.every(a => Number.isFinite(a.home.x) && Number.isFinite(a.home.y)) };
      const brownie = dogs.find(a => a.name === 'Brownie') ?? dogs[0];
      G.state.animals = { bonds: {}, pets: 0, feeds: 0 };
      for (const id of Object.keys(G.state.inventory)) delete G.state.inventory[id];
      brownie.state = 'idle'; brownie.t = 30; brownie.petCd = 0; brownie.followT = 0;
      pes.tp(brownie.x + 1.3, brownie.z, 0); pes.sim(0.4);
      const nearName = AN.nearest()?.a.name ?? null;
      const xp0 = G.state.xp;
      key('KeyF', 'f'); pes.sim(0.3);
      const bondAfterPet = AN.bond(brownie), petsAfter = G.state.animals.pets, xpAfterPet = G.state.xp - xp0;
      key('KeyF', 'f'); pes.sim(0.3); // cooldown: F yields to the plaza giver instead of re-petting
      const bondAfterFarm = AN.bond(brownie);
      if (G.missions.active) G.missions.abandon(true);
      G.state.inventory.bun = 1; brownie.petCd = 0; // staged: cooldown expired, food in bag
      pes.tp(brownie.x + 1.3, brownie.z, 0); pes.sim(0.3);
      key('KeyF', 'f'); pes.sim(0.3);
      const fed = { bunLeft: G.state.inventory.bun ?? 0, bond: AN.bond(brownie),
        feeds: G.state.animals.feeds, followT: +brownie.followT.toFixed(0) };
      // Walk away: the fed dog trots after you instead of staying put.
      const dogStart = { x: brownie.x, z: brownie.z };
      pes.tp(brownie.x + 16, brownie.z + 6, 0);
      let followState = null;
      for (let i = 0; i < 24; i++) { pes.sim(0.5); if (brownie.state === 'follow') followState = 'follow'; }
      const dogMoved = Math.hypot(brownie.x - dogStart.x, brownie.z - dogStart.z);
      const dogDist = Math.hypot(brownie.x - P.pos.x, brownie.z - P.pos.z);
      // Charging a cat scatters it (walk, don't charge).
      const mittu = cats[0];
      mittu.state = 'idle'; mittu.t = 30;
      P.place(mittu.x, mittu.z + 4.5, 0, mittu.y + 0.1); // place yaw is camera yaw: facing = yaw+pi, toward the cat pes.sim(0.3);
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ShiftLeft', key: 'Shift' }));
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w' }));
      let catFled = false;
      for (let i = 0; i < 30; i++) { pes.sim(0.1); if (mittu.state === 'flee') { catFled = true; break; } }
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ShiftLeft' }));
      pes.sim(0.3);
      // Pigeons: step into the flock and they burst up and circle.
      const bird0 = AN.birds[0];
      pes.tp(bird0.home.x, bird0.home.z, 0); pes.sim(1);
      pes.tp(bird0.x, bird0.z, 0); pes.sim(0.4);
      let maxBirdLift = 0, flying = 0;
      for (let i = 0; i < 10; i++) {
        pes.sim(0.4);
        flying = Math.max(flying, AN.birds.filter(b => b.state === 'fly').length);
        maxBirdLift = Math.max(maxBirdLift, ...AN.birds.map(b => b.y - b.home.y));
      }
      // Night rhythm: 23:30 puts a dog to sleep at its spot.
      const kaalu = dogs.find(a => a.pers === 'sleeper') ?? dogs[1];
      kaalu.state = 'idle'; kaalu.t = 0.1; kaalu.followT = 0;
      pes.time(23.5);
      pes.tp(kaalu.x + 6, kaalu.z + 6, 0); pes.sim(2);
      const nightState = kaalu.state;
      pes.time(10);
      R.animals56 = { roster, nearName, bondAfterPet, petsAfter, xpAfterPet, bondAfterFarm,
        fed, followState, dogMoved: +dogMoved.toFixed(1), dogDist: +dogDist.toFixed(1),
        catFled, flying, maxBirdLift: +maxBirdLift.toFixed(1), nightState };
    }
    // Run 58 (god-mode: embodiment). Muse is a cast resident with a body,
    // routine and pinned look; F opens her panel (not the generic student
    // menu), talk/share/walk build a persisted bond+memory, and bonded she
    // seeks the player out instead of waiting in her routine.
    reset();
    {
      const MU = G.muse, muse = MU.person();
      const roster58 = { cast: pes.crowd.cast.length, found: !!muse, routine: muse?.routine?.length ?? 0,
        shirt: muse?.look?.shirt, glasses: !!muse?.look?.glasses, hoodie: muse?.look?.top };
      G.state.muse = { met: 0, talks: 0, walks: 0, gifts: 0, selfies: 0, bond: 0, days: 0, lastSeen: 0 };
      for (const id of Object.keys(G.state.inventory)) delete G.state.inventory[id];
      G.state.inventory.tea = 1;
      for (const a of G.animals.list) { a.x += 300; a.z += 300; } // no dog at her feet stealing F
      pes.tp(muse.x + 1.6, muse.z, 0); pes.sim(0.4);
      const near58 = !!MU.nearest();
      key('KeyF', 'f'); pes.sim(0.3);
      const panel58 = { open: G.panelOpen, kind: G.panelKind,
        title: document.querySelector('.gp-panel h3')?.textContent ?? null };
      key('Digit1', '1'); pes.sim(0.3); // Talk: first meeting
      const afterTalk = { met: G.state.muse.met, talks: G.state.muse.talks, bond: G.state.muse.bond,
        panelOpen: G.panelOpen, engaged: !!muse.engaged };
      pes.tp(muse.x + 1.6, muse.z, 0); pes.sim(0.3);
      key('KeyF', 'f'); pes.sim(0.3);
      key('Digit3', '3'); pes.sim(0.3); // Share the tea
      const afterShare = { teaLeft: G.state.inventory.tea ?? 0, gifts: G.state.muse.gifts, bond: G.state.muse.bond };
      pes.tp(muse.x + 1.6, muse.z, 0); pes.sim(0.3);
      key('KeyF', 'f'); pes.sim(0.3);
      key('Digit2', '2'); pes.sim(0.3); // Walk with me
      const follower58 = G.social.follower?.name ?? null;
      const plaza58 = G.place('Plaza') ?? { x: muse.x, z: muse.z };
      muse.x = plaza58.x; muse.z = plaza58.z; muse.y = pes.crowd.groundAt(muse.x, muse.z);
      const museStart = { x: muse.x, z: muse.z };
      pes.tp(muse.x + 14, muse.z + 5, 0);
      for (let i = 0; i < 28; i++) pes.sim(0.5);
      const walk58 = { moved: +Math.hypot(muse.x - museStart.x, muse.z - museStart.z).toFixed(1),
        dist: +Math.hypot(muse.x - P.pos.x, muse.z - P.pos.z).toFixed(1) };
      // Bonded, she seeks you: stage 18 m away, she waves/calls/walks over.
      if (G.social.follower) G.social.setFollower(null);
      pes.tp(muse.x + 40, muse.z, 0); pes.sim(95); // seek cooldown elapses, bond still low
      G.state.muse.bond = 20;
      muse.goto = null; muse.path = null; muse.wait = 30;
      pes.tp(muse.x + 18, muse.z, 0); pes.sim(0.3);
      const seekStart = { x: muse.x, z: muse.z };
      for (let i = 0; i < 24; i++) pes.sim(0.5);
      const seek58 = { moved: +Math.hypot(muse.x - seekStart.x, muse.z - seekStart.z).toFixed(1),
        dist: +Math.hypot(muse.x - P.pos.x, muse.z - P.pos.z).toFixed(1),
        dialogue: document.querySelector('.gp-dialogue')?.textContent ?? '' };
      R.muse58 = { roster58, near58, panel58, afterTalk, afterShare, follower58, walk58, seek58,
        memory: { talks: G.state.muse.talks, walks: G.state.muse.walks, days: G.state.muse.days } };
    }
    reset(); pes.time(10); document.body.classList.remove('touch-active');
    pes.tp(-60, 220, 0); pes.sim(0.3);
    return R;
  });
  r.exportCash = await pg.evaluate(async () => JSON.parse(await window.__exportedRun13.text()).snap.state.cash);
  console.log('systems diag', JSON.stringify(r));
  check(r.big.cheat && r.big.bigHead > 1 && !r.big.creative, `BIGHEAD typed without toggling creative (creative ${r.big.creative})`);
  check(r.moon.cheat && r.moon.gravity < 1 && !r.moon.mapOpen, 'MOONPES typed activates and closes the map its M opened');
  check(r.calm.cheat && r.calm.attention === 0 && !r.calm.mapOpen, 'CALMCAMPUS typed activates (mid-code M does not open the map)');
  check(r.slow.cheat && !r.slow.mapOpen, 'SLOWMO typed activates');
  check(r.mounted === 'duke' && r.fly.vehicle === 'duke' && r.fly.flying && r.fly.cheat,
    `FLYPES typed mounted stays mounted and flies (vehicle ${r.fly.vehicle})`);
  check(r.rich.cash === 11000 && !r.rich.vehicle && !r.rich.panelOpen,
    `PESRICH typed beside a vehicle pays without mounting (cash ${r.rich.cash}, vehicle ${r.rich.vehicle})`);
  check(!r.behindPhone.creative && !r.behindPhone.spectating && r.behindPhone.panelOpen && r.phoneEscClosed,
    'G/V park behind the phone panel, Escape closes it');
  check(r.liftDoorTarget === 0 && r.liftInsideTarget === 1 && r.liftRodeUp > 2,
    `lift E at door calls, inside rises (door target ${r.liftDoorTarget}, rode up ${r.liftRodeUp} m)`);
  check(r.liftTopTarget > 0 && r.liftGroundTarget === 0,
    `lift floors clamp, no wrap (top E -> ${r.liftTopTarget}, ground Shift+E -> ${r.liftGroundTarget})`);
  check(r.carMounted === 'sedan' && r.topPitch > 0.7 && r.chaseToast === 'Chase camera' && Math.abs(r.chasePitch - 0.25) < 0.05,
    `top camera pitch restored on chase (top ${r.topPitch}, chase ${r.chasePitch})`);
  check(r.seated && r.seatMap && !r.seatMap.seat && !r.seatMap.backAtBench,
    `map teleport while seated stays teleported (seat ${r.seatMap?.seat}, back at bench ${r.seatMap?.backAtBench})`);
  check(r.upperFloor && Math.abs(r.upperFloor.loadedY - r.upperFloor.savedY) < 0.6,
    `upper-floor save loads on that floor (saved y ${r.upperFloor?.savedY}, loaded y ${r.upperFloor?.loadedY})`);
  check(r.missionNewGame.active === null && r.missionNewGame.done === 0,
    `new game abandons the active mission (active ${r.missionNewGame.active})`);
  check(r.settingsLoad.playerSens === 2.2 && r.settingsLoad.invertY && r.settingsLoad.clock === 'real' && r.settingsLoad.minimapDisplay === 'none',
    `saved settings sync sens/invert/minimap and keep a real clock (${JSON.stringify(r.settingsLoad)})`);
  check(r.badPosApplied === false && r.posFinite, 'damaged save (pos: []) refused, student not NaN');
  check(r.badSettings.quality === 'auto' && Number.isFinite(r.badSettings.sens) && r.badSettings.hourNow <= 23.99,
    `bogus saved settings cleaned (${JSON.stringify(r.badSettings)})`);
  check(r.saveUnderQuota === false, 'save under storage quota reports failure');
  check(r.exportCash === 999, `export writes the current game, not the stale slot (cash ${r.exportCash})`);
  check(r.mapCrop && r.mapCrop.x0 < 44 && r.mapCrop.x1 > 44 && (r.mapCrop.x1 - r.mapCrop.x0) < 1150,
    `big map crop derived from campus (${JSON.stringify(r.mapCrop)})`);
  check(r.lookTp.moved > 3 && Math.abs(r.lookTp.dy) < 3 && r.lookTp.z > 100,
    `creative T teleports to the look point, not swapped z/y (moved ${r.lookTp.moved} m, dy ${r.lookTp.dy}, z ${r.lookTp.z})`);
  check(!/Drive/.test(r.hoverPrompt) && r.hoverMount === null && r.groundMount === 'sedan',
    `no ride prompt/mount from a 12 m hover, ground mount still works (prompt "${r.hoverPrompt}", hover ${r.hoverMount}, ground ${r.groundMount})`);
  check(r.occupied?.same && !r.occupied?.above && r.greetAbove === false,
    `bench-occupied and wave greet are height-gated (${JSON.stringify(r.occupied)}, greetAbove ${r.greetAbove})`);
  check(r.fuelGround?.nearest && r.fuelFly?.flying && !r.fuelFly?.nearest,
    `refuelling offered on the forecourt, not while flying (${JSON.stringify(r.fuelGround)} -> ${JSON.stringify(r.fuelFly)})`);
  check(r.steerExit.vehicle === null && Math.abs(r.steerExit.touchX) < 0.05,
    `exiting mid-steer leaves no stuck touch.x strafing on foot (${JSON.stringify(r.steerExit)})`);
  check(r.stickFirst > 0.3 && r.stickResume > 0.3,
    `stick first finger resumes after a second finger taps the zone (${r.stickFirst} -> ${r.stickResume})`);
  check(r.lookBehindPanel.panelOpen && r.lookBehindPanel.yawDelta < 0.01,
    `look-drag does not rotate behind the phone panel (yaw delta ${r.lookBehindPanel.yawDelta})`);
  check(r.beamDay.lightsOn && r.beamDay.opacity < 0.03 && r.beamNight.opacity > 0.15,
    `headlight road pool is night-only (day ${r.beamDay.opacity}, night ${r.beamNight.opacity})`);
  check(r.beamFly.flying && Math.abs(r.beamFly.poolY - r.beamFly.groundY) < 1.5,
    `headlight pool stays on the ground while flying (pool y ${r.beamFly.poolY}, ground ${r.beamFly.groundY}, car y ${r.beamFly.carY})`);
  check(!r.entrance23 || (r.entrance23.plinth === 1.5 && r.entrance23.widths[0] >= 4 &&
    Math.min(...r.entrance23.widths) >= 2.4 && r.entrance23.sunkenPrims === 0 &&
    r.entrance23.maxY - r.entrance23.startY > 1.3 && r.entrance23.endY - r.entrance23.startY > 1.3 &&
    r.entrance23.inside),
    `main block entrance elevated with stairs, no circular garden, doors full width (${JSON.stringify(r.entrance23)})`);
  check(r.cricket24?.started && r.cricket24.runs >= r.cricket24.target && !r.cricket24.activeAfter &&
    r.cricket24.held === null && r.cricket24.best >= r.cricket24.target && r.cricket24.cashDelta > 0,
    `cricket chase playable end to end: F takes guard, timed lofted swings chase ${r.cricket24?.target}, best + cash banked, control returned (${JSON.stringify(r.cricket24)})`);
  check(r.hoops48?.started && r.hoops48.made >= 8 && r.hoops48.points >= 20 && !r.hoops48.activeAfter &&
    r.hoops48.held === null && r.hoops48.best >= r.hoops48.points && r.hoops48.cashDelta > 0 &&
    !r.hoops48.missionDuringHoops && r.hoops48.restarted && !r.hoops48.activeAfterWalkOff &&
    r.hoops48.heldAfterWalkOff === null,
    `hoops playable end to end: F starts, meter-timed F releases make the shots, mission refused over the round, best + cash banked, E walks off (${JSON.stringify(r.hoops48)})`);
  const h49 = r.hoops49 ?? {};
  check(h49.fpsShots?.length === 3 && h49.fpsShots.every(s => s.started && s.made === 1 &&
    s.deadDistSpot0 < 0.1 && !s.activeAfterDeadTp && /[Ss]ettle/.test(s.promptWait)) &&
    h49.panelDuringCharge && h49.phaseAfterPanelRelease === 'charging' && h49.phaseAfterCloseF === 'flight' &&
    h49.follower?.active && h49.follower.min > 0.55 && h49.follower.dist > 0.8 && h49.follower.dist < 4,
    `hoops interplay: perfect release scores at 20/30/120 fps, dead-ball linger stays at the shot spot and a teleport ends it, Space release behind phone does not shoot, settle prompt honest, follower watches beside the spot (${JSON.stringify(h49)})`);
  const b50 = r.badminton50 ?? {};
  check(b50.started && b50.opponent && !b50.missionDuringBadminton && b50.finished &&
    Math.max(b50.player ?? 0, b50.opp ?? 0) >= 11 && b50.swings >= 10 &&
    b50.matchesDelta === 1 && b50.cashDelta > 0 && b50.held === null && !b50.oppFlagged &&
    b50.restarted && !b50.activeAfterWalkOff && b50.heldAfterWalkOff === null && !b50.oppFlaggedAfterWalkOff,
    `badminton playable end to end: F recruits an opponent, WASD-to-the-ring + F swings play a full match to 11, mission refused over it, record + cash banked, E walks off and releases the opponent (${JSON.stringify(b50)})`);
  const b51 = r.badminton51 ?? {};
  check(b51.started && b51.pvServe >= 2.1 && b51.jumpRise < 0.08 && b51.servedBySpace &&
    b51.driveAttempts >= 3 && b51.driveNetFaults === 0 && b51.outReturned === 0 &&
    Math.abs(b51.fanU ?? 0) > 3.6,
    `badminton interplay: serve held in the service box, Space swings without jumping, plain drives at normal contact height clear the tape, opponent leaves out shots, follower watches from the sideline (${JSON.stringify(b51)})`);
  const tt52 = r.tabletennis52 ?? {};
  check(tt52.started && !tt52.missionDuringTT && tt52.servedBySpace && tt52.jumpRise < 0.08 &&
    tt52.servers.startsWith('ppoo') && Math.abs(tt52.fanU) > 1.4 &&
    tt52.finished && tt52.matchesDelta === 1 && tt52.cashDelta > 0 && tt52.held === null &&
    !tt52.oppFlagged && tt52.restarted && !tt52.activeAfterWalkOff &&
    tt52.heldAfterWalkOff === null && !tt52.oppFlaggedAfterWalkOff,
    `table tennis playable end to end: F at a games-room table recruits an opponent, WASD-to-the-ring + F hits after the bounce play a full match to 11, service alternates every two, Space serves without jumping, mission refused over it, follower watches beside the table, record + cash banked, E walks off (${JSON.stringify(tt52)})`);
  const tt53 = r.tabletennis53 ?? {};
  check(tt53.started && tt53.volleyTried && tt53.volleyBy === 'opp' && tt53.returnBy === 'player' &&
    (tt53.kinds?.smash ?? 0) >= 1 && tt53.maxIncomingH > 0.86 &&
    tt53.netStep && tt53.netStep.oppAfter === tt53.netStep.oppBefore + 1 && tt53.finished,
    `table tennis interplay: serve cannot be volleyed before its bounce, Shift smash is reachable on a high ball, a deep chop net fault is still called across huge frame steps (${JSON.stringify(tt53)})`);
  const cr54 = r.carrom54 ?? {};
  check(cr54.started && cr54.opponent && !cr54.missionDuringCarrom && cr54.finished &&
    cr54.flicks >= 3 && cr54.jumpRise < 0.08 && Math.abs(cr54.fanU) > 0.7 &&
    (cr54.white === 0 || cr54.black === 0 || cr54.shots >= 40) &&
    cr54.boardsDelta === 1 && cr54.cashDelta > 0 && cr54.held === null &&
    !cr54.oppFlagged && cr54.restarted && !cr54.activeAfterWalkOff &&
    cr54.heldAfterWalkOff === null && !cr54.oppFlaggedAfterWalkOff,
    `carrom playable end to end: F at a games-room board recruits an opponent, W/S+A/D+Space/F play a full board to a cleared colour, Space charges without jumping, mission refused over it, follower watches beside the board, record + cash banked, E walks off (${JSON.stringify(cr54)})`);
  const cr55 = r.carrom55 ?? {};
  check(cr55.started && cr55.coinLift > 0.73 && cr55.stoolSideDot > 0.99 &&
    cr55.playerUV?.[1] > 1.23 && cr55.playerLift < 0.1 && cr55.markings55 >= 7 && cr55.markingsAfterQuit === 0 &&
    cr55.maxVel < 0.35 && cr55.maxGait < 0.15 && cr55.dFace < 0.05 && cr55.aimAfterA < -0.3 &&
    cr55.heldAfterEat === 'carrom' && cr55.heldAfterTimer === 'carrom' &&
    Math.abs((cr55.staged?.strikerU ?? 9) - 0.08) < 0.006 && Math.abs((cr55.staged?.aim ?? 9) - 0.4217) < 0.01 &&
    cr55.foul?.queen === 'on' && cr55.foul?.player === 0 && cr55.foul?.turn === 'opp',
    `carrom interplay: coins sit on the board top with pocket/baseline markings, players stand clear of the stools on the stool sides, aim keys do not walk the body, eating keeps the stance, queen+cover+striker foul returns the queen with no +3 (${JSON.stringify(cr55)})`);
  const c25 = r.cricket25 ?? {};
  check(c25.missionFirst === 'side-photo' && !c25.cricketDuringMission && c25.innings && !c25.missionDuringCricket && !c25.objClobber,
    `mission and innings never overlap, objective HUD stays cricket's (${JSON.stringify({ m: c25.missionFirst, cdm: c25.cricketDuringMission, mdc: c25.missionDuringCricket, clobber: c25.objClobber })})`);
  check(c25.phaseAfterPanelSpace === 'delivery' && !c25.panelAfterF && c25.phaseAfterPanelF !== 'shot',
    `Space/F behind the phone do not swing; F closes the panel (space ${c25.phaseAfterPanelSpace}, panel ${c25.panelAfterF}, F ${c25.phaseAfterPanelF})`);
  check(c25.heldAfterEat === 'bat' && c25.thirstAfterEat > 90 && (!c25.activeAfterTimer || c25.heldAfterTimer === 'bat'),
    `eating mid-innings keeps the bat in hand (held ${c25.heldAfterEat} -> ${c25.heldAfterTimer}, thirst ${c25.thirstAfterEat})`);
  check(c25.escort && !c25.escort.active && c25.escort.cash === 700 && c25.escort.distGround > 50 && c25.escort.held === null,
    `3-star escort ends the innings at the gate (${JSON.stringify(c25.escort)})`);
  check(c25.loadMid && !c25.loadMid.active && c25.loadMid.held === null && c25.loadMid.distSave < 3,
    `save load mid-innings ends it at the saved spot (${JSON.stringify(c25.loadMid)})`);
  check(c25.creative?.started && !c25.creative.activeAfter && c25.creative.energy === 50 && c25.creative.thirst === 50 && c25.creative.cash === 1000,
    `creative innings costs no needs and pays nothing (${JSON.stringify(c25.creative)})`);
  const z30 = r.zombie30 ?? {};
  check(z30.started && !z30.missionDuringZombie && z30.heartsAfterTag === 2 && z30.cleared &&
    z30.wave2?.wave === 2 && z30.wave2?.horde > z30.horde0 && !z30.offActive && !z30.anyZombie && z30.cheatOff && z30.best >= 1,
    `zombie outbreak playable: typed cheat turns horde, tag lands, 3 antidotes clear wave 1 into a bigger wave 2, toggle off cures all (${JSON.stringify(z30)})`);

  const an56 = r.animals56 ?? {};
  check(an56.roster?.dogs === 8 && an56.roster?.cats === 4 && an56.roster?.birds === 24 &&
    an56.roster?.names === 12 && an56.roster?.homesOk && an56.nearName &&
    an56.bondAfterPet === 2.5 && an56.petsAfter === 1 && an56.xpAfterPet === 2 &&
    an56.bondAfterFarm === 2.5 &&
    an56.fed?.bunLeft === 0 && an56.fed?.bond === 11.5 && an56.fed?.feeds === 1 && an56.fed?.followT > 60 &&
    an56.followState === 'follow' && an56.dogMoved > 6 && an56.dogDist < 6 &&
    an56.catFled && an56.flying >= 4 && an56.maxBirdLift > 2 && an56.nightState === 'sleep',
    `campus animals: 8 named dogs + 4 cats + 24 pigeons at real places, F pets with anti-farm cooldown, feeding consumes the bun and the dog follows, charging scatters the cat, pigeons burst and circle, night sleeps (${JSON.stringify(an56)})`);
  const mu58 = r.muse58 ?? {};
  check(mu58.roster58?.found && mu58.roster58?.cast >= 13 && mu58.roster58?.routine === 6 &&
    mu58.roster58?.shirt === 7 && mu58.roster58?.glasses && mu58.roster58?.hoodie === 'hoodie' &&
    mu58.near58 && mu58.panel58?.open && mu58.panel58?.kind === 'muse' && mu58.panel58?.title === 'Muse' &&
    mu58.afterTalk?.met === 1 && mu58.afterTalk?.talks === 1 && mu58.afterTalk?.bond === 2 &&
    !mu58.afterTalk?.panelOpen && !mu58.afterTalk?.engaged &&
    mu58.afterShare?.teaLeft === 0 && mu58.afterShare?.gifts === 1 && mu58.afterShare?.bond === 8 &&
    mu58.follower58 === 'Muse' && mu58.walk58?.moved > 6 && mu58.walk58?.dist < 6 &&
    mu58.seek58?.moved > 3 && mu58.seek58?.dist < 18 && /Muse/.test(mu58.seek58?.dialogue ?? '') &&
    mu58.memory?.walks === 1 && mu58.memory?.days >= 1,
    `Muse embodied: cast resident with routine+pinned look, F opens her panel, talk/share build persisted bond+memory, walk-with-me follows, bonded she seeks the player (${JSON.stringify(mu58)})`);
};

// Muse embodiment (run 58), standalone subset: the systems suite's muse58
// probe without the other ~9 minutes of SwiftShader evaluate around it.
const checkMuse = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, P = pes.player, G = pes.gameplay;
    const key = (code, k) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: k })); window.dispatchEvent(new KeyboardEvent('keyup', { code, key: k })); };
    pes.time(10);
    const MU = G.muse, muse = MU.person();
    const roster58 = { cast: pes.crowd.cast.length, found: !!muse, routine: muse?.routine?.length ?? 0,
      shirt: muse?.look?.shirt, glasses: !!muse?.look?.glasses, hoodie: muse?.look?.top };
    G.state.muse = { met: 0, talks: 0, walks: 0, gifts: 0, selfies: 0, bond: 0, days: 0, lastSeen: 0 };
    for (const id of Object.keys(G.state.inventory)) delete G.state.inventory[id];
    G.state.inventory.tea = 1;
    for (const a of G.animals.list) { a.x += 300; a.z += 300; }
    pes.tp(muse.x + 1.6, muse.z, 0); pes.sim(0.4);
    const near58 = !!MU.nearest();
    key('KeyF', 'f'); pes.sim(0.3);
    const panel58 = { open: G.panelOpen, kind: G.panelKind, title: document.querySelector('.gp-panel h3')?.textContent ?? null };
    key('Digit1', '1'); pes.sim(0.3);
    const afterTalk = { met: G.state.muse.met, talks: G.state.muse.talks, bond: G.state.muse.bond, panelOpen: G.panelOpen, engaged: !!muse.engaged };
    pes.tp(muse.x + 1.6, muse.z, 0); pes.sim(0.3);
    key('KeyF', 'f'); pes.sim(0.3);
    key('Digit3', '3'); pes.sim(0.3);
    const afterShare = { teaLeft: G.state.inventory.tea ?? 0, gifts: G.state.muse.gifts, bond: G.state.muse.bond };
    pes.tp(muse.x + 1.6, muse.z, 0); pes.sim(0.3);
    key('KeyF', 'f'); pes.sim(0.3);
    key('Digit2', '2'); pes.sim(0.3);
    const follower58 = G.social.follower?.name ?? null;
    const plaza58 = G.place('Plaza') ?? { x: muse.x, z: muse.z };
    muse.x = plaza58.x; muse.z = plaza58.z; muse.y = pes.crowd.groundAt(muse.x, muse.z);
    const museStart = { x: muse.x, z: muse.z };
    pes.tp(muse.x + 14, muse.z + 5, 0);
    for (let i = 0; i < 28; i++) pes.sim(0.5);
    const walk58 = { moved: +Math.hypot(muse.x - museStart.x, muse.z - museStart.z).toFixed(1),
      dist: +Math.hypot(muse.x - P.pos.x, muse.z - P.pos.z).toFixed(1) };
    if (G.social.follower) G.social.setFollower(null);
    pes.tp(muse.x + 40, muse.z, 0); pes.sim(95);
    G.state.muse.bond = 20;
    muse.goto = null; muse.path = null; muse.wait = 30;
    pes.tp(muse.x + 18, muse.z, 0); pes.sim(0.3);
    const seekStart = { x: muse.x, z: muse.z };
    for (let i = 0; i < 24; i++) pes.sim(0.5);
    const seek58 = { moved: +Math.hypot(muse.x - seekStart.x, muse.z - seekStart.z).toFixed(1),
      dist: +Math.hypot(muse.x - P.pos.x, muse.z - P.pos.z).toFixed(1),
      dialogue: document.querySelector('.gp-dialogue')?.textContent ?? '' };
    // Run 59 interplay: her panel plans/calls off group lunch through the
    // real F + digit path (the objective says F on the lead calls it off).
    G.state.cash = 5000;
    pes.tp(muse.x + 1.6, muse.z, 0); pes.sim(0.3);
    key('KeyF', 'f'); pes.sim(0.3);
    const buttons59 = [...document.querySelectorAll('.gp-panel button')].map(b => b.textContent);
    key('Digit7', '7'); pes.sim(0.4);
    const lunch59 = { buttons: buttons59, active: G.lunch.active, members: G.lunch.state?.members ?? [],
      friendship: G.social.friendship(muse) };
    pes.tp(muse.x + 1.6, muse.z, 0); pes.sim(0.3);
    key('KeyF', 'f'); pes.sim(0.3);
    const callOffLabel59 = [...document.querySelectorAll('.gp-panel button')].some(b => /Call off lunch/.test(b.textContent));
    key('Digit7', '7'); pes.sim(0.4);
    lunch59.callOffLabel = callOffLabel59;
    lunch59.activeAfterCallOff = G.lunch.active;
    // Run 67: she notices deeds, notebooks them, mentions one in talk,
    // and bond 15 pays a real gift — all through F + digit keys.
    G.state.muse.bond = 14; G.state.muse.milestones = [];
    delete G.state.inventory.chocolate;
    G.state.animals.feeds = (G.state.animals.feeds || 0) + 1;
    MU.observe();
    const pendingBefore = (G.state.muse.pending ?? []).length;
    pes.tp(muse.x + 1.6, muse.z, 0); pes.sim(0.3);
    key('KeyF', 'f'); pes.sim(0.3);
    const noteBtn = [...document.querySelectorAll('.gp-panel button')].some(b => /notebook/i.test(b.textContent));
    key('Digit9', '9'); pes.sim(0.3);
    const notePanel = { kind: G.panelKind, text: document.querySelector('.gp-panel')?.textContent ?? '' };
    key('Digit1', '1'); pes.sim(0.3);
    const backKind = G.panelKind;
    key('Digit1', '1'); pes.sim(0.3);
    const deedTalk = { pendingBefore, pendingAfter: (G.state.muse.pending ?? []).length,
      dialogue: document.querySelector('.gp-dialogue')?.textContent ?? '' };
    pes.tp(muse.x + 1.6, muse.z, 0); pes.sim(0.3);
    key('KeyF', 'f'); pes.sim(0.3);
    key('Digit5', '5'); pes.sim(0.3); // selfie +3 bond crosses 15
    const gift67 = { chocolate: G.state.inventory.chocolate ?? 0, milestones: G.state.muse.milestones ?? [],
      notes: (G.state.muse.notes ?? []).map(n => n.t) };
    const notebook67 = { noteBtn, notePanel, backKind, deedTalk, gift67 };
    // Run 71: Together submenu — teach her machaa, invite her somewhere,
    // arrive together — all through real F + digit keys.
    pes.tp(muse.x + 1.6, muse.z, 0); pes.sim(0.3);
    key('KeyF', 'f'); pes.sim(0.3);
    key('Digit4', '4'); pes.sim(0.3);
    const togetherKind = G.panelKind;
    key('Digit3', '3'); pes.sim(0.3);
    const teachKind = G.panelKind;
    key('Digit1', '1'); pes.sim(0.3);
    const taught71 = [...(G.state.muse.taught ?? [])];
    pes.tp(muse.x + 1.6, muse.z, 0); pes.sim(0.3);
    key('KeyF', 'f'); pes.sim(0.3);
    key('Digit4', '4'); pes.sim(0.3);
    key('Digit2', '2'); pes.sim(0.3);
    const inviteKind = G.panelKind;
    key('Digit1', '1'); pes.sim(0.3);
    const invite71 = MU.invite ? { name: MU.invite.name, follower: G.social.follower?.name ?? null } : null;
    if (MU.invite) {
      muse.x = MU.invite.x + 2; muse.z = MU.invite.z; muse.y = pes.crowd.groundAt(muse.x, muse.z);
      pes.tp(MU.invite.x, MU.invite.z, 0); pes.sim(1);
    }
    const arrived71 = { invite: !!MU.invite, invites: G.state.muse.invites ?? 0,
      dialogue: document.querySelector('.gp-dialogue')?.textContent ?? '' };
    const together71 = { togetherKind, teachKind, taught71, inviteKind, invite71, arrived71 };
    // Run 72: a second teach right after pays its own bond; a lake invite
    // destinations the birdwatcher's shore, not the mid-water centroid.
    const bond72a = G.state.muse.bond;
    pes.tp(muse.x + 1.6, muse.z, 0); pes.sim(0.3);
    key('KeyF', 'f'); pes.sim(0.3); key('Digit4', '4'); pes.sim(0.3);
    key('Digit3', '3'); pes.sim(0.3); key('Digit2', '2'); pes.sim(0.3); // teach whistle
    const bond72b = G.state.muse.bond;
    pes.tp(muse.x + 1.6, muse.z, 0); pes.sim(0.3);
    key('KeyF', 'f'); pes.sim(0.3); key('Digit4', '4'); pes.sim(0.3);
    key('Digit2', '2'); pes.sim(0.3); key('Digit4', '4'); pes.sim(0.3); // invite: Beratena lake
    const lake72 = { invite: MU.invite ? { name: MU.invite.name, x: MU.invite.x, z: MU.invite.z } : null,
      watcher: G.lake?.watcher ? { x: G.lake.watcher.x, z: G.lake.watcher.z } : null, bond72a, bond72b };

    // Run 73: her home corner — F at the corner (she is elsewhere), read
    // her sticky note, leave a note, reply pinned — real F + digit keys.
    if (G.social.follower) G.social.setFollower(null);
    muse.x += 80; muse.z += 80; muse.goto = null; muse.path = null;
    const corner73at = MU.corner ? { x: MU.corner.x, z: MU.corner.z } : null;
    pes.tp(MU.corner.x + 1.2, MU.corner.z, 0); pes.sim(0.4);
    const cornerNear73 = !!MU.cornerNearest();
    key('KeyF', 'f'); pes.sim(0.3);
    const cornerKind73 = G.panelKind;
    const bond73a = G.state.muse.bond;
    key('Digit1', '1'); pes.sim(0.3);
    const read73 = { kind: G.panelKind, bond: G.state.muse.bond,
      text: document.querySelector('.gp-panel')?.textContent ?? '' };
    key('Digit1', '1'); pes.sim(0.3); // back to corner panel
    key('Digit2', '2'); pes.sim(0.3);
    const noteKind73 = G.panelKind;
    key('Digit1', '1'); pes.sim(0.3); // leave the chai note
    const corner73 = { at: corner73at, near: cornerNear73, kind: cornerKind73, bond73a,
      read: read73, noteKind: noteKind73, cornerNote: G.state.muse.cornerNote ?? null,
      reply: (G.state.muse.cornerReplies?.length ?? 0) > 0, pending: (G.state.muse.pending ?? []).length };
    // Run 74: digit keys past the corner panel do not crash it; F goes to
    // the closer of Muse / her corner, both ways.
    pes.tp(MU.corner.x + 1.2, MU.corner.z, 0); pes.sim(0.3);
    key('KeyF', 'f'); pes.sim(0.3);
    key('Digit9', '9'); pes.sim(0.2); key('Digit5', '5'); pes.sim(0.2);
    const digit74 = G.panelKind;
    key('Escape', 'Escape'); pes.sim(0.2);
    muse.x = MU.corner.x + 4.2; muse.z = MU.corner.z; muse.y = pes.crowd.groundAt(muse.x, muse.z);
    muse.goto = null; muse.path = null;
    pes.tp(MU.corner.x + 1.2, MU.corner.z, 0); pes.sim(0.3);
    key('KeyF', 'f'); pes.sim(0.3);
    const cornerWins74 = G.panelKind;
    key('Escape', 'Escape'); pes.sim(0.2);
    pes.tp(MU.corner.x + 3.2, MU.corner.z, 0); pes.sim(0.3);
    key('KeyF', 'f'); pes.sim(0.3);
    const museWins74 = G.panelKind;
    key('Escape', 'Escape'); pes.sim(0.2);
    const corner74 = { digit74, cornerWins74, museWins74 };
    return { roster58, near58, panel58, afterTalk, afterShare, follower58, walk58, seek58, lunch59, notebook67, together71, lake72, corner73, corner74,
      memory: { talks: G.state.muse.talks, walks: G.state.muse.walks, days: G.state.muse.days } };
  });
  console.log('muse diag', JSON.stringify(r));
  check(r.roster58?.found && r.roster58?.cast >= 13 && r.roster58?.routine === 6 &&
    r.roster58?.shirt === 7 && r.roster58?.glasses && r.roster58?.hoodie === 'hoodie' &&
    r.near58 && r.panel58?.open && r.panel58?.kind === 'muse' && r.panel58?.title === 'Muse' &&
    r.afterTalk?.met === 1 && r.afterTalk?.talks === 1 && r.afterTalk?.bond === 2 &&
    !r.afterTalk?.panelOpen && !r.afterTalk?.engaged &&
    r.afterShare?.teaLeft === 0 && r.afterShare?.gifts === 1 && r.afterShare?.bond === 8 &&
    r.follower58 === 'Muse' && r.walk58?.moved > 6 && r.walk58?.dist < 6 &&
    r.seek58?.moved > 3 && r.seek58?.dist < 18 && /Muse/.test(r.seek58?.dialogue ?? '') &&
    r.memory?.walks === 1 && r.memory?.days >= 1 &&
    r.lunch59?.buttons?.some(t => /Plan group lunch/.test(t)) &&
    r.lunch59?.buttons?.some(t => /Ask out for coffee/.test(t)) &&
    r.lunch59?.active && r.lunch59?.members?.includes('Muse') && r.lunch59?.friendship > 0 &&
    r.lunch59?.callOffLabel && !r.lunch59?.activeAfterCallOff &&
    r.notebook67?.noteBtn && r.notebook67?.notePanel?.kind === 'muse-note' &&
    /notebook/i.test(r.notebook67?.notePanel?.text ?? '') &&
    r.notebook67?.backKind === 'muse' &&
    r.notebook67?.deedTalk?.pendingBefore > 0 &&
    r.notebook67?.deedTalk?.pendingAfter === r.notebook67.deedTalk.pendingBefore - 1 &&
    r.notebook67?.gift67?.chocolate === 1 && r.notebook67?.gift67?.milestones?.includes(15) &&
    r.notebook67?.gift67?.notes?.some(t => /fed one of my animals/.test(t)) &&
    r.together71?.togetherKind === 'muse-together' && r.together71?.teachKind === 'muse-teach' &&
    r.together71?.taught71?.includes('machaa') && r.together71?.inviteKind === 'muse-invite' &&
    r.together71?.invite71?.follower === 'Muse' && !r.together71?.arrived71?.invite &&
    r.together71?.arrived71?.invites === 1 && /together|Here we are|Made it/.test(r.together71?.arrived71?.dialogue ?? '') &&
    r.lake72?.bond72b > r.lake72?.bond72a && /Lake/.test(r.lake72?.invite?.name ?? '') &&
    Math.abs((r.lake72?.invite?.x ?? 1e9) - (r.lake72?.watcher?.x ?? -1e9)) < 0.01 &&
    Math.abs((r.lake72?.invite?.z ?? 1e9) - (r.lake72?.watcher?.z ?? -1e9)) < 0.01 &&
    r.corner73?.near && r.corner73?.kind === 'muse-corner' &&
    r.corner73?.read?.kind === 'muse-corner-read' && /sticky note/i.test(r.corner73?.read?.text ?? '') &&
    r.corner73?.read?.bond > r.corner73?.bond73a && r.corner73?.noteKind === 'muse-corner-note' &&
    r.corner73?.cornerNote === 'chai' && r.corner73?.reply && r.corner73?.pending > 0 &&
    r.corner74?.digit74 === 'muse-corner' && r.corner74?.cornerWins74 === 'muse-corner' &&
    r.corner74?.museWins74 === 'muse',
    `Muse embodied: cast resident, F panel, talk/share bond+memory, walk follows, bonded she seeks you (${JSON.stringify(r)})`);
};

// Animals interplay (run 60), standalone subset: real-F pet, F yields on
// cooldown to the next system, cheapest food fed, pigeons roost at night.
const checkAnimals = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, P = pes.player, G = pes.gameplay, AN = G.animals;
    const key = (code, k) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: k })); window.dispatchEvent(new KeyboardEvent('keyup', { code, key: k })); };
    pes.time(10);
    const brownie = AN.list.find(a => a.name === 'Brownie') ?? AN.list[0];
    G.state.animals = { bonds: {}, pets: 0, feeds: 0 };
    for (const id of Object.keys(G.state.inventory)) delete G.state.inventory[id];
    brownie.state = 'idle'; brownie.t = 30; brownie.petCd = 0; brownie.followT = 0;
    pes.tp(brownie.x + 1.3, brownie.z, 0); pes.sim(0.4);
    key('KeyF', 'f'); pes.sim(0.3);
    const afterPet = { bond: AN.bond(brownie), nearestOnCd: AN.nearest()?.a.name ?? null };
    key('KeyF', 'f'); pes.sim(0.3); // must NOT re-pet: yields to giver/shop/student
    const afterYield = { bond: AN.bond(brownie), mission: !!G.missions.active, panel: G.panelKind };
    if (G.missions.active) G.missions.abandon(true);
    if (G.panelOpen) G.closePanel();
    G.state.inventory.biryani = 1; G.state.inventory.puff = 1;
    brownie.petCd = 0; brownie.state = 'idle'; brownie.t = 30;
    pes.tp(brownie.x + 1.3, brownie.z, 0); pes.sim(0.3);
    key('KeyF', 'f'); pes.sim(0.3);
    const fed = { puff: G.state.inventory.puff ?? 0, biryani: G.state.inventory.biryani ?? 0, bond: AN.bond(brownie) };
    // Run 75: fetch — bonded Brownie brings a stick, real F throws it,
    // she chases, returns and drops it at your feet; bond paid once.
    G.state.animals.bonds[brownie.id] = 40; G.state.animals.throws = 0;
    G.state.animals.fetchToday = 0; G.state.animals.fetchDay = '';
    for (const id of Object.keys(G.state.inventory)) delete G.state.inventory[id];
    brownie.state = 'follow'; brownie.t = 30; brownie.followT = 90; brownie.petCd = 15; brownie.fetchCd = 0;
    pes.tp(brownie.x + 3, brownie.z, 0); pes.sim(0.3);
    for (let i = 0; i < 40 && !AN.fetchOffer(); i++) pes.sim(0.25);
    const offered = AN.fetchOffer()?.a.name ?? null;
    key('KeyF', 'f'); pes.sim(0.3);
    // Run 76: F mid-return must yield, not pet her idle and strand the stick.
    let midReturnF = false;
    for (let i = 0; i < 80 && !midReturnF; i++) { pes.sim(0.1);
      if (brownie.state === 'fetch-return' &&
          Math.hypot(brownie.x - P.pos.x, brownie.z - P.pos.z) < 2.6) {
        brownie.petCd = 0; key('KeyF', 'f'); pes.sim(0.1); midReturnF = true; } }
    for (let i = 0; i < 80 && !(G.state.animals.throws >= 1 && AN.fetchOffer()); i++) pes.sim(0.25);
    var fetch = { offered, midReturnF, throws: G.state.animals.throws, bond: AN.bond(brownie),
      reoffered: AN.fetchOffer()?.a.name ?? null, state: brownie.state };
    pes.time(23.5); pes.tp(AN.birds[0].home.x, AN.birds[0].home.z, 0);
    for (let i = 0; i < 20; i++) pes.sim(0.5);
    const night = { pecking: AN.birds.filter(b => b.state === 'peck').length,
      roosted: AN.birds.filter(b => b.state === 'roost').length };
    pes.time(10);
    return { afterPet, afterYield, fed, fetch, night, roster: AN.list.length, birds: AN.birds.length };
  });
  console.log('animals diag', JSON.stringify(r));
  check(r.afterPet?.bond === 2.5 && r.afterPet?.nearestOnCd === null &&
    r.afterYield?.bond === 2.5 && r.fed?.puff === 0 && r.fed?.biryani === 1 && r.fed?.bond === 11.5 &&
    r.fetch?.offered === 'Brownie' && r.fetch?.midReturnF === true && r.fetch?.throws === 1 && r.fetch?.bond === 41.5 &&
    r.fetch?.reoffered === 'Brownie' &&
    r.night?.pecking === 0 && r.night?.roosted > 0,
    `animals interplay: F pets, yields on cooldown, cheapest food fed, fetch loop, pigeons roost (${JSON.stringify(r)})`);
};

// Living world (run 61), standalone subset: today's gathering forms at a
// real place, standing in the circle joins it once, phone today tab reads.
const checkLife = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, P = pes.player, G = pes.gameplay, LF = G.life;
    const key = (code, k) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: k })); window.dispatchEvent(new KeyboardEvent('keyup', { code, key: k })); };
    G.state.life = { joins: 0, joined: {}, lastDay: '' };
    G.state.muse.bond = 0;
    if (G.social.follower) G.social.setFollower(null);
    LF.debugForce('golden');
    pes.time(17.2);
    const spot = G.place('Plaza');
    // Stage cast within honest walking distance of the circle (goto is
    // straight-line; recruitment only takes cast within 70 m).
    pes.crowd.cast.slice(0, 6).forEach((p, i) => {
      p.x = spot.x + 5 + i * 1.2; p.z = spot.z + 4; p.y = pes.crowd.groundAt(p.x, p.z);
      p.goto = null; p.path = null; p.engaged = false; p.mode = 'walk'; p.wait = 0; p.life = false;
    });
    const xp0 = G.state.xp;
    pes.tp(spot.x, spot.z, 0);
    for (let i = 0; i < 100; i++) pes.sim(0.5);
    const gathered = { ...LF.gathering, pos: pes.crowd.cast.filter(p => p.life).map(p => [p.name, +p.x.toFixed(1), +p.z.toFixed(1), !!p.goto]) };
    const joined = { today: LF.joinedToday(), joins: G.state.life.joins, xp: G.state.xp - xp0,
      dialogue: document.querySelector('.gp-dialogue')?.textContent ?? '' };
    key('KeyP', 'p'); pes.sim(0.3);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    if (G.panelOpen) G.closePanel();
    return { today: LF.today().event.id, weather: LF.today().weather, gathered, joined,
      phoneHasToday: /Golden-evening adda/.test(phone) && /Campus days lived/.test(phone) };
  });
  console.log('life diag', JSON.stringify(r));
  check(r.today === 'golden' && (r.gathered?.members.length ?? 0) >= 3 && (r.gathered?.arrived ?? 0) >= 2 &&
    r.joined?.today && r.joined?.joins === 1 && r.joined?.xp === 12 && r.phoneHasToday,
    `living world: gathering forms at the Plaza, standing in circle joins once (+12 XP), phone today tab (${JSON.stringify(r)})`);
};


// Street life beyond the gate (run 63), standalone subset: districts form
// at real places, real F at the chai stall buys a chai, the cow crosses
// with traffic obstacles up.
const checkStreet = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, P = pes.player, G = pes.gameplay, ST = G.street;
    const key = (code, k) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: k })); window.dispatchEvent(new KeyboardEvent('keyup', { code, key: k })); };
    G.state.street = { chais: 0, cowBond: 0, cowPets: 0 };
    G.state.cash = 500;
    pes.time(9.2); // peak hour
    const roster = { districts: ST.districts.map(d => d.place), commuters: ST.commuters.length,
      stall: ST.stall?.name, vendor: ST.stall?.vendor?.p?.name, cow: ST.cow?.name,
      cowA: ST.cow && [Math.round(ST.cow.a.x), Math.round(ST.cow.a.z)],
      cowB: ST.cow && [Math.round(ST.cow.b.x), Math.round(ST.cow.b.z)] };
    // Real F at the stall counter, then Digit1 buys the chai.
    pes.tp(ST.stall.front.x, ST.stall.front.z, 0); pes.sim(0.5);
    const nearKind = ST.nearest()?.kind;
    key('KeyF', 'f'); pes.sim(0.3);
    const panel = G.panelKind;
    const cash0 = G.state.cash;
    key('Digit1', '1'); pes.sim(0.3);
    const bought = { cash: cash0 - G.state.cash, chais: G.state.street.chais, panel: G.panelKind };
    if (G.panelOpen) G.closePanel();
    // Cow crosses: obstacles up while she is on the road, she reaches far verge.
    const cow = ST.cow, start = { x: cow.x, z: cow.z };
    ST.debugCross();
    pes.tp(cow.x + 25, cow.z, 0);
    let sawObstacle = false;
    for (let i = 0; i < 160; i++) { pes.sim(0.5); if (ST.obstacles().length) sawObstacle = true; if (cow.state === 'graze' && i > 4) break; }
    const crossed = { state: cow.state, moved: +Math.hypot(cow.x - start.x, cow.z - start.z).toFixed(1), sawObstacle };
    // Greet her with real F.
    cow.petCd = 0;
    pes.tp(cow.x + 1.6, cow.z, 0); pes.sim(0.3);
    key('KeyF', 'f'); pes.sim(0.3);
    const greeted = { bond: G.state.street.cowBond, pets: G.state.street.cowPets, yields: ST.nearest() === null };
    // Run 80 (Ivy: "gave crashes when i crash into a cow"): drive a real
    // bike, then a real car, into Lakshmi with held W; both must stop at
    // her with no throw, finite state, and reverse away under held S.
    cow.state = 'graze'; cow.t = 9999; cow.petCd = 9999;
    const cowAt = { x: cow.x, z: cow.z };
    const driveInto = (model, back, dir = 1) => {
      pes.tp(cowAt.x - dir * (back + 2), cowAt.z, dir * Math.PI / 2); pes.sim(0.2);
      const v = pes.garage.spawn(model, cowAt.x - dir * back, cowAt.z, dir * Math.PI / 2);
      v.fuel = 1; pes.seat(v);
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w' }));
      let minD = 1e9;
      for (let i = 0; i < 14; i++) { pes.sim(0.4); minD = Math.min(minD, Math.hypot(v.x - cow.x, v.z - cow.z)); }
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }));
      const hit = { d: +Math.hypot(v.x - cow.x, v.z - cow.z).toFixed(2), minD: +minD.toFixed(2),
        spd: +Math.hypot(v.vx, v.vz).toFixed(2), finite: Number.isFinite(v.x + v.z + v.vx + v.vz),
        cowMoved: +Math.hypot(cow.x - cowAt.x, cow.z - cowAt.z).toFixed(2) };
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyS', key: 's' }));
      pes.sim(2.6);
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyS' }));
      hit.reversed = +Math.hypot(v.x - cow.x, v.z - cow.z).toFixed(2);
      if (P.vehicle) P.dismount(); pes.sim(0.3);
      return hit;
    };
    const cowCrash = { bike: driveInto('duke', 11), car: driveInto('sedan', 16, -1) }; // car from the far side: the stopped bike is parked on the near side
    return { roster, nearKind, panel, bought, crossed, greeted, cowCrash, peak: ST.peak() };
  });
  console.log('street diag', JSON.stringify(r));
  check(r.roster.districts.length === 3 && r.roster.commuters === 16 && !!r.roster.stall &&
    r.roster.cow === 'Lakshmi' && r.peak && r.nearKind === 'stall' && r.panel === 'street' &&
    r.bought.cash === 15 && r.bought.chais === 1 && r.crossed.sawObstacle && r.crossed.moved > 8 &&
    r.greeted.bond === 2 && r.greeted.yields &&
    r.cowCrash.bike.finite && r.cowCrash.bike.d >= 1.6 && r.cowCrash.bike.spd < 1 &&
    r.cowCrash.bike.cowMoved < 0.1 && r.cowCrash.bike.reversed > r.cowCrash.bike.d + 1 &&
    r.cowCrash.car.finite && r.cowCrash.car.d >= 2.8 && r.cowCrash.car.spd < 1 &&
    r.cowCrash.car.cowMoved < 0.1 && r.cowCrash.car.reversed > r.cowCrash.car.d + 1,
    `street life: districts, peak commuters, F buys chai, cow crosses, greet bonds, bike+car stop at the cow and reverse away (run 80) (${JSON.stringify(r)})`);
};

// Student story arcs (run 65), standalone subset: a chapter stages at a
// real place, lines play, Digit3 bridges, progress + diary persist.
const checkStory = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, ST = G.story;
    const key = (code, k) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: k })); window.dispatchEvent(new KeyboardEvent('keyup', { code, key: k })); };
    G.state.story = { arcs: {}, witnessed: 0, finales: 0 };
    if (G.social.follower) G.social.setFollower(null);
    pes.time(16.5);
    const spot = G.place('PES Cricket Ground');
    // Stage the pair within honest walking distance of the scene spot.
    for (const name of ['Kabir Singh', 'Aditya Verma']) {
      const p = pes.crowd.cast.find(q => q.name === name);
      p.x = spot.x + 6; p.z = spot.z + 5; p.y = pes.crowd.groundAt(p.x, p.z);
      p.goto = null; p.path = null; p.engaged = false; p.mode = 'walk'; p.wait = 0;
      p.life = false; p.story = false; p.queue = null; p.poseKind = null;
    }
    const xp0 = G.state.xp;
    pes.tp(spot.x + 3, spot.z + 3, 0);
    ST.debugForce('rivalry');
    let phase = null;
    for (let i = 0; i < 160; i++) { pes.sim(0.5); phase = ST.scene?.phase ?? phase;
      if (ST.scene?.phase === 'choice') break; }
    const atChoice = { phase: ST.scene?.phase, panel: G.panelKind,
      dialogue: document.querySelector('.gp-dialogue')?.textContent ?? '' };
    // Run 66: a slow reader leaves the choice panel open 20 s; the routed
    // pair must still be standing in their scene, not resumed routine.
    for (let i = 0; i < 40; i++) pes.sim(0.5);
    const sc = ST.scene;
    const held = sc ? ['Kabir Singh', 'Aditya Verma'].map(name => {
      const p = pes.crowd.cast.find(q => q.name === name);
      return Math.round(Math.hypot(p.x - sc.x, p.z - sc.z) * 10) / 10;
    }) : null;
    key('Digit3', '3'); pes.sim(0.3); // say the kind true thing
    const after = { scene: ST.scene, prog: ST.progress('rivalry'), witnessed: G.state.story.witnessed,
      xp: G.state.xp - xp0, panel: G.panelKind };
    key('KeyP', 'p'); pes.sim(0.3);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    if (G.panelOpen) G.closePanel();
    return { atChoice, held, after, diary: /Campus stories/.test(phone) && /The Rivalry/.test(phone) };
  });
  console.log('story diag', JSON.stringify(r));
  check(r.atChoice?.phase === 'choice' && r.atChoice?.panel === 'story' &&
    r.held?.every(d => d < 3) &&
    r.after?.scene === null && r.after?.prog?.chapter === 1 && r.after?.prog?.warmth === 2 &&
    r.after?.witnessed === 1 && r.after?.xp === 10 && r.diary,
    `story arcs: chapter stages, lines play, Digit3 bridges, diary reads (${JSON.stringify(r)})`);
};

// Lake life (run 69), standalone subset: lakes form at real polygons,
// real F at the watcher opens the life list, Digit1 logs a bird, charging
// the shore flushes the flock.
const checkLake = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, LK = G.lake;
    const key = (code, k) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: k })); window.dispatchEvent(new KeyboardEvent('keyup', { code, key: k })); };
    G.state.lake = { seen: {}, watches: 0, dawns: 0, lastDawn: 'probe' };
    pes.time(7.5); // dawn rounds, kingfisher hours
    const roster = { lakes: LK.lakes.map(l => l.place), walkers: LK.walkers.length,
      waders: LK.waders.length, watcher: LK.watcher?.name,
      watcherAt: LK.watcher && [Math.round(LK.watcher.x), Math.round(LK.watcher.z)],
      species: LK.speciesNow().map(s => s.id) };
    pes.tp(LK.watcher.x + 1.6, LK.watcher.z, 0); pes.sim(0.5);
    const nearKind = LK.nearest()?.kind;
    key('KeyF', 'f'); pes.sim(0.3);
    const panel = G.panelKind;
    const xp0 = G.state.xp;
    key('Digit1', '1'); pes.sim(0.3); // watch through her binoculars
    const watched = { seen: Object.keys(G.state.lake.seen), watches: G.state.lake.watches,
      xp: G.state.xp - xp0, panel: G.panelKind };
    // Charge the shore on foot: the flock lifts.
    const main = LK.lakes.find(l => l.main);
    const shore = main.shore[0];
    pes.tp(shore.x, shore.z, 0);
    pes.player.vel.x = 7; pes.sim(0.4);
    const flying = LK.waders.filter(b => b.lake.main && b.mode === 'fly').length;
    key('KeyP', 'p'); pes.sim(0.3);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    if (G.panelOpen) G.closePanel();
    return { roster, nearKind, panel, watched, flying, diary: /Lake life/.test(phone) && /life list 1\/8/.test(phone) };
  });
  console.log('lake diag', JSON.stringify(r));
  check(r.roster.lakes.length === 3 && r.roster.walkers === 14 && r.roster.waders === 18 &&
    /Kamala/.test(r.roster.watcher) && r.roster.species.includes('kingfisher') &&
    r.nearKind === 'watcher' && r.panel === 'lake' && r.watched.seen.length === 1 &&
    r.watched.watches === 1 && r.watched.xp === 8 && r.flying === 8 && r.diary,
    `lake life: real lakes, watcher F + Digit1 logs a bird, shore charge flushes flock, phone diary (${JSON.stringify(r)})`);
};



// Evening adda (run 77), standalone subset: dusk circle forms at the Plaza,
// real F joins, real F claps on the beat through a whole song, pays once,
// phone today tab lists it.
const checkAdda = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, P = pes.player, G = pes.gameplay, AD = G.adda;
    const key = (code, k) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: k })); window.dispatchEvent(new KeyboardEvent('keyup', { code, key: k })); };
    G.state.adda = { songs: 0, evenings: 0, best: 0, lastDay: '' };
    if (G.social.follower) G.social.setFollower(null);
    for (const a of G.animals.list) { a.x += 300; a.z += 300; } // no dog at her feet stealing F
    const spot = G.place('Plaza');
    const muse = pes.crowd.cast.find(p => p.name === 'Muse');
    if (muse) { muse.x = spot.x + 60; muse.z = spot.z + 60; muse.goto = null; }
    pes.crowd.cast.filter(p => p.name !== 'Muse').slice(0, 6).forEach((p, i) => {
      p.x = spot.x + 5 + i * 1.2; p.z = spot.z + 4; p.y = pes.crowd.groundAt(p.x, p.z);
      p.goto = null; p.path = null; p.engaged = false; p.mode = 'walk'; p.wait = 0;
      p.life = false; p.story = false; p.adda = false;
    });
    G.life.debugForce('quiet'); // calendar gathering would (rightly) block the circle at the same plaza
    pes.time(18.6);
    pes.tp(spot.x + 4, spot.z, 0);
    for (let i = 0; i < 240 && !(AD.circle?.arrived >= 2 && AD.song); i++) pes.sim(0.5);
    const formed = { ...AD.circle, song: AD.song?.title ?? null };
    const xp0 = G.state.xp;
    // Stand at the ring's edge, clear of Muse's corner radius.
    if (AD.circle) { pes.tp(AD.circle.x + 4, AD.circle.z, 0); pes.sim(0.2); }
    key('KeyF', 'f'); pes.sim(0.1);
    const joined = AD.active;
    let guard = 0, lastBeat = -1;
    while (AD.active && guard++ < 6000) {
      pes.sim(0.02);
      const b = AD.beat.index;
      if (AD.active && b !== lastBeat && b >= 0) { lastBeat = b; key('KeyF', 'f'); }
    }
    const after = { songs: G.state.adda.songs, evenings: G.state.adda.evenings,
      best: G.state.adda.best, xp: G.state.xp - xp0,
      dialogue: document.querySelector('.gp-dialogue')?.textContent ?? '' };
    key('KeyP', 'p'); pes.sim(0.3);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    if (G.panelOpen) G.closePanel();
    return { formed, joined, after, phoneHasAdda: /Evening adda/.test(phone) && /Songs sung with them/.test(phone) };
  });
  console.log('adda diag', JSON.stringify(r));
  check((r.formed?.members.length ?? 0) >= 4 && r.formed.arrived >= 2 && !!r.formed.song &&
    r.joined && r.after.songs === 1 && r.after.evenings === 1 && r.after.best >= 50 &&
    r.after.xp >= 10 && r.phoneHasAdda,
    `evening adda: circle forms at dusk, real F joins and claps a whole song on the beat, pays once, phone today tab (${JSON.stringify(r)})`);
};


// Nila the campus ghost (run 80), standalone subset: night manifest,
// slow F talk + Digit1 chapter, charge and she vanishes.
const checkGhost = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, P = pes.player, G = pes.gameplay, GH = G.ghost;
    const key = (code, k) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: k })); window.dispatchEvent(new KeyboardEvent('keyup', { code, key: k })); };
    G.state.ghost = { trust: 0, nights: 0, talks: 0, gifts: 0, chapter: 0, met: 0, lastNight: '', bookmark: 0 };
    pes.time(23.2);
    GH.debugManifest();
    const haunt = GH.her.haunt?.label, haunts = GH.haunts.map(h => h.label);
    pes.tp(GH.her.x + 2.2, GH.her.z, 0); pes.sim(1.2);
    const present = GH.present, opacity = +GH.her.opacity.toFixed(2);
    key('KeyF', 'f'); pes.sim(0.3);
    const panel = G.panelKind;
    key('Digit1', '1'); pes.sim(0.3);
    const after = { chapter: G.state.ghost.chapter, trust: G.state.ghost.trust, panel: G.panelKind,
      yieldsF: GH.nearest() === null }; // run 81: talk cooldown yields F/prompt
    // Charge at her from inside the shy radius: gone.
    GH.her.talkCd = 0;
    pes.tp(GH.her.x + 9, GH.her.z, 0);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ShiftLeft', key: 'Shift' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', key: 'a' }));
    pes.sim(1.6);
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyA' }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ShiftLeft' }));
    const vanished = !GH.present;
    pes.time(12); pes.sim(0.5);
    // Frame her for the visual owed since run 80: slow, 5 m off, camera on her.
    pes.time(23.2); GH.debugManifest(); pes.tp(GH.her.x + 5, GH.her.z, -Math.PI / 2);
    pes.cam(-Math.PI / 2, 0.02, 4); pes.sim(2.5); pes.frames(3, true);
    return { haunt, haunts, present, opacity, panel, after, vanished, diary: /night librarian/.test(GH.diaryHtml()),
      shotOpacity: +GH.her.opacity.toFixed(2) };
  });
  console.log('ghost diag', JSON.stringify(r));
  await snap(pg, '/tmp/nila.png');
  check(r.haunts.length === 3 && r.present && r.opacity > 0.1 && r.panel === 'ghost' &&
    r.after.chapter === 1 && r.after.trust === 8 && r.after.yieldsF && r.vanished && r.diary,
    `ghost: Nila manifests at night, slow F + Digit1 tells chapter 1, charging vanishes her (${JSON.stringify(r)})`);
};


// Squirrels & crows (run 82), standalone subset: roster at real places,
// slow approach, real F feeds, trust persists in state, F yields on cd.
const checkCritters = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, CR = G.critters;
    const key = (code, k) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: k })); window.dispatchEvent(new KeyboardEvent('keyup', { code, key: k })); };
    G.state.critters = { trust: {}, feeds: 0, watches: 0, gifts: 0, watched: {}, lastDay: '' };
    G.state.inventory = { puff: 2 };
    pes.time(9);
    const sq = CR.list.filter(c => c.kind === 'squirrel'), cr = CR.list.filter(c => c.kind === 'crow');
    // Stage: bring a squirrel down to its territory and stand slow beside it.
    const c = sq[0];
    c.state = 'nibble'; c.t = 30; c.cd = 0;
    c.x = c.home.x + 2; c.z = c.home.z + 1; c.y = c.home.y;
    pes.tp(c.x + 2, c.z, Math.PI / 2); pes.sim(0.6);
    const hit = CR.nearest()?.c?.name ?? null;
    key('KeyF', 'f'); pes.sim(0.4);
    const after = { feeds: G.state.critters.feeds, trust: G.state.critters.trust[c.id] ?? 0,
      puff: G.state.inventory.puff ?? 0, yieldsF: CR.nearest() === null };
    pes.tp(c.x + 4.5, c.z + 2, Math.PI / 2 + 0.4); pes.cam(Math.PI / 2 + 0.4, 0.05, 4); pes.sim(1); pes.frames(3, true);
    // Run 83: campus-scoped ids, solid home-tree trunk in the real spatial.
    const trunkSolid = pes.spatial.solidAt(c.home.x, c.home.z, c.home.y + 1) > 0;
    return { squirrels: sq.length, crows: cr.length, name: c.name, place: c.placeName, hit, after,
      id: c.id, trunkSolid, diary: /Squirrels/.test(CR.diaryHtml()) };
  });
  console.log('critters diag', JSON.stringify(r));
  await snap(pg, '/tmp/critters.png');
  check(r.squirrels >= 5 && r.crows >= 6 && r.hit === r.name && r.after.feeds === 1 &&
    r.after.trust > 0 && r.after.puff === 1 && r.after.yieldsF && r.diary &&
    /^(ec|rr):squirrel:/.test(r.id) && r.trunkSolid,
    `critters: named squirrels/crows, slow F feeds and yields on cooldown (${JSON.stringify(r)})`);
};


// Campus buzz (run 84), standalone subset: baseline adopted quietly, a deed
// becomes a rumour, you overhear it beside a student, phone diary carries it.
const checkBuzz = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, BZ = G.buzz;
    const key = (code, k) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: k })); window.dispatchEvent(new KeyboardEvent('keyup', { code, key: k })); };
    G.state.buzz = { base: null, noted: {}, rumours: [], titles: [], heard: 0 };
    G.state.animals.feeds = 40; // old history: baseline must swallow it
    pes.time(12); pes.sim(2);
    const erupted = BZ.rumours.length;
    G.state.animals.feeds += 1; // the deed
    const cast = pes.crowd.cast.find(p => !p.down && !p.zombie);
    cast.x = pes.player.pos.x + 4; cast.z = pes.player.pos.z; cast.wait = 30; cast.goto = null; cast.sendGoal = null;
    pes.sim(3);
    const rumour = BZ.rumours.find(x => x.kind === 'feeds') ?? null;
    const dialogue = document.querySelector('.gp-dialogue')?.textContent ?? '';
    key('KeyP', 'p'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape', 'Escape'); pes.sim(0.3);
    return { erupted, rumour, heard: rumour?.heard ?? 0, dialogue: dialogue.slice(0, 120),
      diary: /Campus buzz/.test(BZ.diaryHtml()), phone: /Campus buzz/.test(panel) };
  });
  console.log('buzz diag', JSON.stringify(r));
  check(r.erupted === 0 && r.rumour && r.heard >= 1 && r.diary && r.phone,
    `buzz: baseline quiet, deed becomes rumour, overheard beside a student, phone carries it (${JSON.stringify(r)})`);
};


// Muse's grove (run 86), standalone subset: named plots at real places, real
// F plants a sapling for cash, F yields after, phone diary carries it.
const checkGrove = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, GR = G.grove;
    const key = (code, k) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: k })); window.dispatchEvent(new KeyboardEvent('keyup', { code, key: k })); };
    G.state.grove = { trees: {}, planted: 0, waters: 0, shade: 0 };
    G.state.cash = 500;
    pes.time(10);
    for (const c of G.critters?.list ?? []) c.cd = 999; // staging: no squirrel steals this F
    let planted = null, prompt = '';
    const diag = [];
    for (const t of GR.list) {
      t.cd = 0;
      pes.tp(t.x + 2, t.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
      prompt = document.getElementById('prompt')?.textContent ?? '';
      diag.push({ name: t.name, place: t.placeName, x: Math.round(t.x), z: Math.round(t.z),
        ty: +t.y.toFixed(1), py: +pes.player.pos.y.toFixed(1),
        near: GR.nearest()?.t?.name ?? null, prompt: prompt.slice(0, 60) });
      if (!/Plant/.test(prompt)) continue; // somebody else owns F here; next plot
      key('KeyF', 'f'); pes.sim(0.4);
      if (t.planted) { planted = { name: t.name, species: t.species, place: t.placeName }; break; }
    }
    for (const t of GR.list) t.cd = 0; // watered on planting day: still yields (run 87)
    const yieldsF = GR.nearest() === null;
    key('KeyP', 'p'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape', 'Escape'); pes.sim(0.3);
    return { plots: GR.list.length, planted, prompt, yieldsF, diag,
      cash: G.state.cash, count: G.state.grove.planted,
      diary: /grove/i.test(GR.diaryHtml()), phone: /grove/i.test(panel) };
  });
  console.log('grove diag', JSON.stringify(r));
  check(r.plots >= 5 && !!r.planted && r.cash === 450 && r.count === 1 &&
    r.yieldsF && r.diary && r.phone,
    `grove: named plots, real F plants a sapling, diary carries it (${JSON.stringify(r)})`);
};



// The Chalk Wall (run 88), standalone subset: real F opens the board,
// real digits chalk your line once, phone diary carries it.
const checkWall = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, W = G.wall;
    const key = (code, k) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: k })); window.dispatchEvent(new KeyboardEvent('keyup', { code, key: k })); };
    G.state.wall = { entries: [], writes: 0, hearts: 0, lastWrite: '', lastHeart: '', lastCampus: '', seenTitle: '', seenShade: 0 };
    pes.time(10);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const t of G.grove?.list ?? []) t.cd = 999;
    W.cd = 0;
    pes.tp(W.at.x + 2, W.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF', 'f'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1', '1'); pes.sim(0.3);
    const sub = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1', '1'); pes.sim(0.4);
    const mine = G.state.wall.entries.filter(e => e.kind === 'you').length;
    key('KeyP', 'p'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape', 'Escape'); pes.sim(0.3);
    return { at: { x: Math.round(W.at.x), z: Math.round(W.at.z) }, prompt: prompt.slice(0, 60),
      panel: /Chalk Wall/i.test(panel), sub: /Chalk your line/i.test(sub), mine,
      writes: G.state.wall.writes, diary: /Chalk Wall/i.test(W.diaryHtml()),
      phone: /Chalk Wall/i.test(phone) };
  });
  console.log('wall diag', JSON.stringify(r));
  check(r.panel && r.sub && r.mine === 1 && r.writes === 1 && r.diary && r.phone,
    `wall: real F reads, digits chalk your line, diary carries it (${JSON.stringify(r)})`);
};


// Campus Radio (run 90), standalone subset: real F opens the booth,
// real digits request + dedicate once, phone diary carries it.
const checkRadio = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, R = G.radio;
    const key = (code, k) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: k })); window.dispatchEvent(new KeyboardEvent('keyup', { code, key: k })); };
    G.state.radio = { requests: 0, dedications: 0, lastDay: '', lastSong: '', lastFor: '' };
    pes.time(17);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const t of G.grove?.list ?? []) t.cd = 999;
    if (G.wall) G.wall.cd = 999;
    R.cd = 0;
    pes.tp(R.at.x + 2, R.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF', 'f'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1', '1'); pes.sim(0.3);
    const songs = document.querySelector('.gp-panel')?.textContent ?? '';
    // Held-key auto-repeat must not cascade songs->dedicate (run 91).
    for (let i = 0; i < 3; i++)
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit1', key: '1', repeat: true }));
    pes.sim(0.3);
    const heldSongs = /Golden Hour Oldie/.test(document.querySelector('.gp-panel')?.textContent ?? '');
    key('Digit1', '1'); pes.sim(0.3);
    const ded = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit2', '2'); pes.sim(0.4);
    key('KeyP', 'p'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape', 'Escape'); pes.sim(0.3);
    return { at: { x: Math.round(R.at.x), z: Math.round(R.at.z) }, prompt: prompt.slice(0, 60),
      panel: /Campus Radio/i.test(panel), songs: /Golden Hour Oldie/i.test(songs),
      ded: /Dedicate/i.test(ded), heldSongs, requests: G.state.radio.requests,
      dedications: G.state.radio.dedications, lastFor: G.state.radio.lastFor,
      wall: (G.state.wall?.entries ?? []).some(e => e.who === 'Campus Radio'),
      diary: /Campus Radio/i.test(R.diaryHtml()), phone: /Campus Radio/i.test(phone) };
  });
  console.log('radio diag', JSON.stringify(r));
  await snap(pg, '/tmp/radio.png');
  check(r.panel && r.songs && r.heldSongs && r.ded && r.requests === 1 && r.dedications === 1 &&
    r.lastFor === 'dogs' && r.wall && r.diary && r.phone,
    `radio: real F requests, digits dedicate to the dogs, wall + diary carry it (${JSON.stringify(r)})`);
};

// The Postbox (run 92), standalone subset: real F writes, held digit
// does not post, yesterday's letter's reply reads once, diary carries it.
const checkPost = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, B = G.post;
    const key = (code, k) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: k })); window.dispatchEvent(new KeyboardEvent('keyup', { code, key: k })); };
    G.state.post = { sent: 0, replies: 0, lastDay: '', pending: null, lastReply: null };
    G.state.muse.met = 1;
    pes.time(10);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const t of G.grove?.list ?? []) t.cd = 999;
    if (G.wall) G.wall.cd = 999;
    if (G.radio) G.radio.cd = 999;
    B.cd = 0;
    pes.tp(B.at.x + 1.5, B.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF', 'f'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1', '1'); pes.sim(0.3);
    const write = document.querySelector('.gp-panel')?.textContent ?? '';
    for (let i = 0; i < 3; i++)
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit1', key: '1', repeat: true }));
    pes.sim(0.3);
    const heldSent = G.state.post.sent;
    key('Digit2', '2'); pes.sim(0.4);
    const sent = G.state.post.sent, topic = G.state.post.pending?.topic;
    // Run 93: while the letter is on its way the prompt must not
    // invite writing, and Muse standing farther than the box must
    // not claim F (closer wins).
    B.cd = 0; pes.sim(0.3); pes.frames(3, true);
    const waitPrompt = document.getElementById('prompt')?.textContent ?? '';
    const mp = G.muse.person();
    if (mp) { mp.x = B.at.x + 4.6; mp.z = B.at.z; }
    pes.frames(3, true);
    const musePrompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF', 'f'); pes.sim(0.4);
    const musePanel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape', 'Escape'); pes.sim(0.3);
    // Stage yesterday: her reply now waits in the box.
    G.state.post.pending.day = '2000-01-01'; G.state.post.lastDay = '2000-01-01';
    B.cd = 0; pes.sim(0.3); pes.frames(3, true);
    key('KeyF', 'f'); pes.sim(0.4);
    const readyPanel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1', '1'); pes.sim(0.4);
    const reply = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape', 'Escape'); pes.sim(0.3);
    key('KeyP', 'p'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape', 'Escape'); pes.sim(0.3);
    return { at: { x: Math.round(B.at.x), z: Math.round(B.at.z) }, prompt: prompt.slice(0, 60),
      panel: /Postbox/i.test(panel), write: /Write to Muse/i.test(write), heldSent, sent, topic,
      ready: /reply/i.test(readyPanel), reply: /Her reply/i.test(reply),
      replies: G.state.post.replies, pending: G.state.post.pending,
      diary: /Postbox/i.test(B.diaryHtml()), phone: /Postbox/i.test(phone),
      waitPrompt: waitPrompt.slice(0, 60), musePrompt: musePrompt.slice(0, 60),
      musePanelPost: /Postbox/i.test(musePanel) };
  });
  console.log('post diag', JSON.stringify(r));
  await snap(pg, '/tmp/postbox.png');
  check(r.panel && r.write && r.heldSent === 0 && r.sent === 1 && r.topic === 'worry' &&
    r.ready && r.reply && r.replies === 1 && r.pending === null && r.diary && r.phone &&
    /on its way/i.test(r.waitPrompt) && /Postbox/i.test(r.musePrompt) && r.musePanelPost,
    `post: real F writes, digits post, reply reads once, diary carries it (${JSON.stringify(r)})`);
};


// The Kite (run 94), standalone subset: real F launches at the crate,
// held W reels out and climbs, D banks, E reels in and records.
const checkKite = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, K = G.kite;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.kite = { flights: 0, bestAlt: 0, bestTime: 0, loops: 0, lastDay: '' };
    G.state.muse.met = 1;
    pes.time(16);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; }
    if (G.post) G.post.cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = K.at.x + 60; mp.z = K.at.z + 60; }
    pes.tp(K.at.x + 1.8, K.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.5);
    const launched = K.active, alt0 = K.flight.alt;
    down('KeyW'); pes.sim(4); up('KeyW');
    const alt1 = K.flight.alt, str1 = K.flight.string;
    down('KeyD'); pes.sim(1.2); up('KeyD');
    const bank = K.flight.bank;
    key('KeyF'); pes.sim(0.3); // tug
    const objective = document.querySelector('.gp-objective')?.textContent ?? '';
    key('KeyE'); pes.sim(0.5);
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(K.at.x), z: Math.round(K.at.z) }, prompt: prompt.slice(0, 60),
      launched, alt0: +alt0.toFixed(1), alt1: +alt1.toFixed(1), str1: Math.round(str1),
      bank: +bank.toFixed(2), objective: objective.slice(0, 80),
      active: K.active, flights: G.state.kite.flights,
      bestAlt: G.state.kite.bestAlt, diary: /Kite/i.test(K.diaryHtml()),
      phone: /Kite/i.test(phone) };
  });
  console.log('kite diag', JSON.stringify(r));
  await snap(pg, '/tmp/kite.png');
  check(r.launched && r.alt1 > r.alt0 + 3 && r.str1 > 30 && r.bank > 0.2 &&
    /KITE/i.test(r.objective) && !r.active && r.flights === 1 && r.bestAlt > 10 &&
    r.diary && r.phone,
    `kite: real F launches, W climbs, D banks, E records, diary carries it (${JSON.stringify(r)})`);
};


// Fireflies (run 96), standalone subset: real F at the grove after dusk,
// Digit1 catches gently into the jar, Digit2 lets them go with a wish.
const checkFireflies = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, FF = G.fireflies;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.fireflies = { caught: 0, released: 0, wishes: 0, bestJar: 0, lastWish: '' };
    G.state.muse.met = 1;
    if (G.life) G.life.today = () => ({ weather: 'clear' });
    pes.time(20.5);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; }
    if (G.post) G.post.cd = 999;
    if (G.kite) G.kite.cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = FF.at.x + 60; mp.z = FF.at.z + 60; }
    pes.tp(FF.at.x + 1.8, FF.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.3);
    const jar1 = FF.jar;
    key('Digit1'); pes.sim(0.3);
    const jar2 = FF.jar;
    key('Digit2'); pes.sim(0.4);
    const after = { jar: FF.jar, wishes: G.state.fireflies.wishes,
      caught: G.state.fireflies.caught, released: G.state.fireflies.released };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(FF.at.x), z: Math.round(FF.at.z) },
      prompt: prompt.slice(0, 60), panel: /Firefly/i.test(panel),
      jar1, jar2, after, diary: /Firefly/i.test(FF.diaryHtml()),
      phone: /Firefly/i.test(phone) };
  });
  console.log('fireflies diag', JSON.stringify(r));
  await snap(pg, '/tmp/fireflies.png');
  check(r.panel && r.jar1 === 1 && r.jar2 === 2 && r.after.jar === 0 &&
    r.after.wishes === 1 && r.after.caught === 2 && r.after.released === 2 &&
    r.diary && r.phone,
    `fireflies: real F opens grove, Digit1 catches gently, Digit2 wish release, diary carries it (${JSON.stringify(r)})`);
};

// Parakeets (run 98), standalone subset: real F at the roost in the dawn
// hour, Digit1 scatters grain, Digit2 watches quietly.
const checkParakeets = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, PK = G.parakeets;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.parakeets = { feeds: 0, watches: 0, trust: 0, lastFeed: '', lastWatch: '' };
    G.state.cash = 500; G.state.muse.met = 1;
    if (G.life) G.life.today = () => ({ weather: 'clear' });
    pes.time(7);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; }
    if (G.post) G.post.cd = 999;
    if (G.kite) G.kite.cd = 999;
    if (G.fireflies) G.fireflies.cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = PK.at.x + 60; mp.z = PK.at.z + 60; }
    pes.tp(PK.at.x + 1.8, PK.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    const fed = { feeds: G.state.parakeets.feeds, cash: G.state.cash, trust: G.state.parakeets.trust };
    PK.cd = 0; pes.frames(3, true);
    key('KeyF'); pes.sim(0.4);
    key('Digit2'); pes.sim(0.4);
    const after = { watches: G.state.parakeets.watches, trust: G.state.parakeets.trust };
    // Run 99: spent day yields F — prompt must not claim the roost.
    PK.cd = 0; pes.frames(3, true);
    const spentPrompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(PK.at.x), z: Math.round(PK.at.z) },
      prompt: prompt.slice(0, 60), panel: /Parakeet|Mithu/i.test(panel),
      fed, after, spentYields: !/Parakeets/.test(spentPrompt), diary: /Parakeet|Mithu/i.test(PK.diaryHtml()),
      phone: /Parakeet|Mithu/i.test(phone) };
  });
  console.log('parakeets diag', JSON.stringify(r));
  await snap(pg, '/tmp/parakeets.png');
  check(r.panel && r.fed.feeds === 1 && r.fed.cash === 480 && r.fed.trust >= 6 &&
    r.after.watches === 1 && r.after.trust > r.fed.trust && r.spentYields && r.diary && r.phone,
    `parakeets: real F opens roost, Digit1 grain, Digit2 watch, diary carries it (${JSON.stringify(r)})`);
};

// Rangoli Circle (run 100), standalone subset: real F at the dawn
// threshold, Digit1 closes the ring, Digit2 lays marigolds, Digit3
// admires, spent day yields F.
const checkRangoli = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, RG = G.rangoli;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.rangoli = { helped: 0, marigolds: 0, admired: 0, lastHelp: '', lastMarigold: '', lastAdmire: '' };
    G.state.cash = 500; G.state.muse.met = 1;
    if (G.life) G.life.today = () => ({ weather: 'clear' });
    pes.time(7.5);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; }
    if (G.post) G.post.cd = 999;
    if (G.kite) G.kite.cd = 999;
    if (G.fireflies) G.fireflies.cd = 999;
    if (G.parakeets) G.parakeets.cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = RG.at.x + 60; mp.z = RG.at.z + 60; }
    pes.tp(RG.at.x + 1.8, RG.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    const helped = { helped: G.state.rangoli.helped, cash: G.state.cash };
    RG.cd = 0; pes.frames(3, true);
    key('KeyF'); pes.sim(0.4);
    key('Digit2'); pes.sim(0.4);
    const mari = { marigolds: G.state.rangoli.marigolds, cash: G.state.cash };
    RG.cd = 0; pes.frames(3, true);
    key('KeyF'); pes.sim(0.4);
    key('Digit3'); pes.sim(0.4);
    const admired = G.state.rangoli.admired;
    RG.cd = 0; pes.frames(3, true);
    const spentPrompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(RG.at.x), z: Math.round(RG.at.z) },
      prompt: prompt.slice(0, 70), panel: /Rangoli/i.test(panel),
      helped, mari, admired, spentYields: !/Rangoli/.test(spentPrompt),
      diary: /Rangoli/i.test(RG.diaryHtml()), phone: /Rangoli/i.test(phone) };
  });
  console.log('rangoli diag', JSON.stringify(r));
  await snap(pg, '/tmp/rangoli.png');
  check(r.panel && r.helped.helped === 1 && r.helped.cash === 500 &&
    r.mari.marigolds === 1 && r.mari.cash === 470 && r.admired === 1 &&
    r.spentYields && r.diary && r.phone,
    `rangoli: real F opens circle, Digit1 ring, Digit2 marigolds, Digit3 admire, diary carries it (${JSON.stringify(r)})`);
};



// Book-Swap Shelf (run 102), standalone subset: real F at the shelf,
// Digit1 takes today's book, Digit3 reads the first page, diary+phone.
const checkShelf = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, SH = G.shelf;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.shelf = { taken: 0, left: 0, read: 0, lastTake: '', lastLeave: '',
      lastRead: '', holding: '', holdingDay: '' };
    G.state.muse.met = 1;
    if (G.life) G.life.today = () => ({ weather: 'clear' });
    pes.time(11);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = SH.at.x + 60; mp.z = SH.at.z + 60; }
    pes.tp(SH.at.x + 1.8, SH.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    const took = { taken: G.state.shelf.taken, holding: G.state.shelf.holding };
    SH.cd = 0; pes.frames(3, true);
    key('KeyF'); pes.sim(0.4);
    key('Digit3'); pes.sim(0.4);
    const read = G.state.shelf.read;
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(SH.at.x), z: Math.round(SH.at.z) },
      prompt: prompt.slice(0, 80), panel: /Book-Swap/i.test(panel),
      took, read, diary: /Book-Swap/i.test(SH.diaryHtml()),
      phone: /Book-Swap/i.test(phone) };
  });
  console.log('shelf diag', JSON.stringify(r));
  await snap(pg, '/tmp/shelf.png');
  check(r.panel && r.took.taken === 1 && !!r.took.holding && r.read === 1 &&
    r.diary && r.phone,
    `shelf: real F opens shelf, Digit1 takes book, Digit3 reads page, diary carries it (${JSON.stringify(r)})`);
};



// Lost & Found box (run 104), standalone subset: real F at the box,
// Digit1 takes today's lost thing, real F at the owner hands it back.
const checkLost = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, LF = G.lost;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.lost = { taken: 0, returned: 0, left: 0, read: 0, lastTake: '',
      lastReturn: '', lastLeave: '', lastRead: '', holding: '', holdingDay: '' };
    G.state.muse.met = 1;
    if (G.life) G.life.today = () => ({ weather: 'clear' });
    pes.time(11);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = LF.at.x + 60; mp.z = LF.at.z + 60; }
    pes.tp(LF.at.x + 1.8, LF.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    const took = { taken: G.state.lost.taken, holding: G.state.lost.holding };
    const oa = LF.ownerAt();
    LF.cd = 0;
    pes.tp(oa.x + 1.8, oa.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const ownerPrompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    key('Digit1'); pes.sim(0.4);
    const back = { returned: G.state.lost.returned, holding: G.state.lost.holding };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(LF.at.x), z: Math.round(LF.at.z) },
      ownerAt: { x: Math.round(oa.x), z: Math.round(oa.z) },
      prompt: prompt.slice(0, 80), ownerPrompt: ownerPrompt.slice(0, 80),
      panel: /Lost/i.test(panel), took, back,
      diary: /Lost/i.test(LF.diaryHtml()), phone: /Lost/i.test(phone) };
  });
  console.log('lost diag', JSON.stringify(r));
  await snap(pg, '/tmp/lost.png');
  check(r.panel && r.took.taken === 1 && !!r.took.holding &&
    r.back.returned === 1 && r.back.holding === '' && r.diary && r.phone,
    `lost: real F opens box, Digit1 takes thing, real F at owner returns it, diary carries it (${JSON.stringify(r)})`);
};




// Mess Garden (run 106), standalone subset: real F at the beds,
// Digit1 plants today's seed, Digit2 waters, diary + phone carry it.
const checkGarden = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, GD = G.garden;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.garden = { planted: 0, waters: 0, harvests: 0, lastPlant: '',
      lastWater: '', lastHarvest: '', beds: [null, null, null, null] };
    G.state.muse.met = 1;
    if (G.life) G.life.today = () => ({ weather: 'clear' });
    pes.time(11);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = GD.at.x + 60; mp.z = GD.at.z + 60; }
    pes.tp(GD.at.x + 1.8, GD.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    const planted = { planted: G.state.garden.planted, bed: G.state.garden.beds[0]?.crop };
    GD.cd = 0;
    key('KeyF'); pes.sim(0.4);
    key('Digit2'); pes.sim(0.4);
    const watered = { waters: G.state.garden.waters, bedWaters: G.state.garden.beds[0]?.waters };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(GD.at.x), z: Math.round(GD.at.z) },
      prompt: prompt.slice(0, 80),
      panel: /Mess Garden/i.test(panel), planted, watered,
      diary: /Mess Garden/i.test(GD.diaryHtml()), phone: /Mess Garden/i.test(phone) };
  });
  console.log('garden diag', JSON.stringify(r));
  await snap(pg, '/tmp/garden.png');
  check(r.panel && r.planted.planted === 1 && !!r.planted.bed &&
    r.watered.waters === 1 && r.watered.bedWaters === 1 && r.diary && r.phone,
    `garden: real F opens beds, Digit1 plants, Digit2 waters, diary carries it (${JSON.stringify(r)})`);
};


// Star Club (run 108), standalone subset: real F at the telescope
// on a clear night, Digit names tonight's constellation, Digit4
// sketches, diary + phone carry it.
const checkStars = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, ST = G.stars;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.stars = { identified: 0, sketches: 0, lastLook: '', lastSketch: '', log: [] };
    G.state.muse.met = 1;
    if (G.life) G.life.today = () => ({ weather: 'clear' });
    pes.time(21);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = ST.at.x + 60; mp.z = ST.at.z + 60; }
    pes.tp(ST.at.x + 1.8, ST.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    const names = ['Taurus','Gemini','Leo','Virgo','Boötes','Scorpius','Sagittarius','Cygnus','Pegasus','Andromeda','Perseus','Orion'];
    const want = names[new Date().getMonth()];
    const btns = [...document.querySelectorAll('.gp-panel button[data-act^="st-"]')];
    const idx = btns.findIndex(b => b.textContent.includes('It is ' + want));
    key('Digit' + (idx + 1)); pes.sim(0.4);
    const afterDigit = { kind: G.panelKind, toast: document.querySelector('.toast')?.textContent ?? '',
      rewardsOff: G.rewardsOff?.(), adda: !!G.adda?.active, kite: !!G.kite?.active,
      zombie: !!G.zombie?.active, missions: !!G.missions?.active };
    const named = { identified: G.state.stars.identified, log: G.state.stars.log };
    ST.cd = 0;
    key('KeyF'); pes.sim(0.4);
    key('Digit4'); pes.sim(0.4);
    const sketched = G.state.stars.sketches;
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(ST.at.x), z: Math.round(ST.at.z) },
      prompt: prompt.slice(0, 80), want, idx,
      panel: /Star Club/i.test(panel), afterDigit, named, sketched,
      diary: /Star Club/i.test(ST.diaryHtml()), phone: /Star Club/i.test(phone) };
  });
  console.log('stars diag', JSON.stringify(r));
  await snap(pg, '/tmp/stars.png');
  check(r.panel && r.named.identified === 1 && r.named.log.length === 1 &&
    r.sketched === 1 && r.diary && r.phone,
    `stars: real F opens telescope, Digit names tonight's sky, Digit4 sketches, diary carries it (${JSON.stringify(r)})`);
};



// Shaping Book (run 110), standalone subset: real F at the lectern,
// Digit1 inks the lanterns, diary + phone carry it.
const checkShaping = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, SB = G.shaping;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.shaping = { shaped: 0, lastDay: '', pending: '', pendingDay: '', alive: '', aliveDay: '', seenAlive: '' };
    G.state.muse.met = 1;
    pes.time(11);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden', 'stars'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = SB.at.x + 60; mp.z = SB.at.z + 60; }
    pes.tp(SB.at.x + 1.8, SB.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    const inked = { shaped: G.state.shaping.shaped, pending: G.state.shaping.pending,
      alive: G.state.shaping.alive, kind: G.panelKind };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(SB.at.x), z: Math.round(SB.at.z) },
      prompt: prompt.slice(0, 80),
      panel: /Shaping Book/i.test(panel), inked,
      diary: /Shaping Book/i.test(SB.diaryHtml()), phone: /Shaping Book/i.test(phone) };
  });
  console.log('shaping diag', JSON.stringify(r));
  await snap(pg, '/tmp/shaping.png');
  check(r.panel && r.inked.shaped === 1 && r.inked.pending === 'lanterns' &&
    r.inked.alive === '' && r.diary && r.phone,
    `shaping: real F opens the book, Digit1 inks lanterns for tomorrow, diary carries it (${JSON.stringify(r)})`);
};

// Listening Bench (run 112), standalone subset: real F at the bench,
// Digit2 listens, diary + phone carry it.
const checkBench = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, BN = G.bench;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.bench = { listened: 0, lastDay: '', pending: '', pendingChoice: -1, pendingDay: '', follow: '', followChoice: -1, followDay: '', seenFollow: '' };
    G.state.muse.met = 1;
    pes.time(11);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden', 'stars', 'shaping'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = BN.at.x + 60; mp.z = BN.at.z + 60; }
    const today = BN.todayConfidence();
    pes.tp(BN.at.x + 1.8, BN.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit2'); pes.sim(0.4);
    const heard = { listened: G.state.bench.listened, pending: G.state.bench.pending,
      choice: G.state.bench.pendingChoice, kind: G.panelKind,
      friend: G.state.friends[today.who] ?? null };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(BN.at.x), z: Math.round(BN.at.z) }, who: today.who,
      prompt: prompt.slice(0, 80),
      panel: /Listening Bench/i.test(panel) && panel.includes(today.who), heard,
      diary: /Listening Bench/i.test(BN.diaryHtml()), phone: /Listening Bench/i.test(phone) };
  });
  console.log('bench diag', JSON.stringify(r));
  await snap(pg, '/tmp/bench.png');
  check(r.panel && r.heard.listened === 1 && r.heard.choice === 1 &&
    r.heard.pending && r.diary && r.phone,
    `bench: real F opens the bench, Digit2 listens, diary carries it (${JSON.stringify(r)})`);
};

// Mayura the peacock (run 114), standalone subset: real F at dawn,
// Digit1 grain, Digit2 watch, diary + phone carry her.
const checkPeacock = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, PC = G.peacock;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.peacock = { trust: 0, grains: 0, watches: 0, calls: 0, displays: 0, feathers: 0, lastGrain: '', lastWatch: '', lastCall: '' };
    G.state.cash = 500; G.state.muse.met = 1;
    pes.time(7);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden', 'stars', 'shaping', 'bench'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = PC.at.x + 60; mp.z = PC.at.z + 60; }
    pes.tp(PC.at.x + 3, PC.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    PC.cd = 0; pes.sim(0.2);
    key('KeyF'); pes.sim(0.4);
    key('Digit2'); pes.sim(0.4);
    const done = { grains: G.state.peacock.grains, watches: G.state.peacock.watches,
      trust: G.state.peacock.trust, displays: G.state.peacock.displays,
      cash: G.state.cash, kind: G.panelKind, displaying: PC.displaying };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(PC.at.x), z: Math.round(PC.at.z) },
      prompt: prompt.slice(0, 80), panel: /Mayura/i.test(panel), done,
      diary: /Mayura/i.test(PC.diaryHtml()), phone: /Mayura/i.test(phone) };
  });
  console.log('peacock diag', JSON.stringify(r));
  await snap(pg, '/tmp/peacock.png');
  check(r.panel && r.done.grains === 1 && r.done.watches === 1 &&
    r.done.trust === 8 && r.done.displaying && r.diary && r.phone,
    `peacock: real F at dawn, Digit1 grain, Digit2 watch, fan up, diary carries her (${JSON.stringify(r)})`);
};

// The Story Hour (run 116), standalone subset: real F at dusk,
// Digit1 listen, Digit2 tell + theme, diary + phone carry it.
const checkTale = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, TL = G.tale;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.tale = { heard: 0, told: 0, chais: 0, lastListen: '', lastTell: '', lastChai: '', theme: '', themeDay: '', echoedDay: '' };
    G.state.cash = 500; G.state.muse.met = 1;
    pes.time(19.5);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden', 'stars', 'shaping', 'bench', 'peacock'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = TL.at.x + 60; mp.z = TL.at.z + 60; }
    pes.tp(TL.at.x + 3.4, TL.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    TL.cd = 0; pes.sim(0.2);
    key('KeyF'); pes.sim(0.4);
    key('Digit2'); pes.sim(0.4);
    const stage = G.panelKind;
    key('Digit1'); pes.sim(0.4);
    const done = { heard: G.state.tale.heard, told: G.state.tale.told,
      theme: G.state.tale.theme, kind: G.panelKind };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(TL.at.x), z: Math.round(TL.at.z) },
      prompt: prompt.slice(0, 80), panel: /Story Hour/i.test(panel), stage, done,
      diary: /Story Hour/i.test(TL.diaryHtml()), phone: /Story Hour/i.test(phone) };
  });
  console.log('tale diag', JSON.stringify(r));
  await snap(pg, '/tmp/tale.png');
  check(r.panel && r.stage === 'tale-tell' && r.done.heard === 1 && r.done.told === 1 &&
    r.done.theme === 'river' && r.diary && r.phone,
    `tale: real F at dusk, Digit1 listen, Digit2 tell+theme, diary carries it (${JSON.stringify(r)})`);
};

// The 2 a.m. Maggi Point (run 118), standalone subset: real F at
// night, Digit1 bowl, Digit3 listen, diary + phone carry it.
const checkMaggi = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, MG = G.maggi;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.maggi = { bowls: 0, chais: 0, listens: 0, lastBowl: '', lastChai: '', lastListen: '' };
    G.state.cash = 500; G.state.hunger = 40; G.state.muse.met = 1;
    pes.time(23.5);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; a.petCd = 999; a.x += 80; a.z += 80; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden', 'stars', 'shaping', 'bench', 'peacock', 'tale', 'ghost'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = MG.at.x + 60; mp.z = MG.at.z + 60; }
    for (const n of pes.crowd?.list ?? [])
      if (Math.hypot(n.x - MG.at.x, n.z - MG.at.z) < 30) { n.x += 90; n.z += 90; }
    pes.tp(MG.at.x + 3.4, MG.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    MG.cd = 0; pes.sim(0.2);
    key('KeyF'); pes.sim(0.4);
    key('Digit3'); pes.sim(0.4);
    const done = { bowls: G.state.maggi.bowls, listens: G.state.maggi.listens,
      hunger: Math.round(G.state.hunger), cash: G.state.cash, kind: G.panelKind };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(MG.at.x), z: Math.round(MG.at.z) },
      prompt: prompt.slice(0, 80), panel: /Maggi Point/i.test(panel), done,
      diary: /Maggi Point/i.test(MG.diaryHtml()), phone: /Maggi Point/i.test(phone) };
  });
  console.log('maggi diag', JSON.stringify(r));
  await snap(pg, '/tmp/maggi.png');
  check(r.panel && r.done.bowls === 1 && r.done.listens === 1 &&
    r.done.hunger > 40 && r.done.cash === 460 && r.diary && r.phone,
    `maggi: real F at night, Digit1 bowl, Digit3 listen, diary carries it (${JSON.stringify(r)})`);
};

// The Xerox Counter (run 120), standalone subset: real F in office
// hours, Digit1 notes for weakest subject, Digit3 queue, diary + phone.
const checkXerox = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, XR = G.xerox;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.xerox = { notes: 0, binds: 0, queues: 0, lastNotes: '', lastBind: '', lastQueue: '', lastSubject: '' };
    G.state.academics.know = { dsa: 10, dbms: 30, os: 50, cn: 60, maths: 70 };
    G.state.cash = 500; G.state.muse.met = 1;
    pes.time(10);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; a.petCd = 999; a.x += 80; a.z += 80; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden', 'stars', 'shaping', 'bench', 'peacock', 'tale', 'maggi', 'ghost'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = XR.at.x + 60; mp.z = XR.at.z + 60; }
    for (const n of pes.crowd?.list ?? [])
      if (Math.hypot(n.x - XR.at.x, n.z - XR.at.z) < 30) { n.x += 90; n.z += 90; }
    pes.tp(XR.at.x + 3.4, XR.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    XR.cd = 0; pes.sim(0.2);
    key('KeyF'); pes.sim(0.4);
    key('Digit3'); pes.sim(0.4);
    const done = { notes: G.state.xerox.notes, queues: G.state.xerox.queues,
      subj: G.state.xerox.lastSubject, dsa: Math.round(G.state.academics.know.dsa),
      cash: G.state.cash, kind: G.panelKind };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(XR.at.x), z: Math.round(XR.at.z) },
      prompt: prompt.slice(0, 80), panel: /Xerox Counter/i.test(panel), done,
      diary: /Xerox Counter/i.test(XR.diaryHtml()), phone: /Xerox Counter/i.test(phone) };
  });
  console.log('xerox diag', JSON.stringify(r));
  await snap(pg, '/tmp/xerox.png');
  check(r.panel && r.done.notes === 1 && r.done.queues === 1 &&
    r.done.subj === 'dsa' && r.done.dsa === 14 && r.done.cash === 470 && r.diary && r.phone,
    `xerox: real F in office hours, Digit1 notes lift weakest, Digit3 queue, diary carries it (${JSON.stringify(r)})`);
};

// The Barber under the Tree (run 122), standalone subset: real F in
// barber hours, Digit1 restyles the real hair, Digit3 chair talk.
const checkBarber = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, BB = G.barber;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.barber = { cuts: 0, massages: 0, talks: 0, lastCut: '', lastMassage: '', lastTalk: '', lastStyle: '' };
    G.state.cash = 500; G.state.muse.met = 1;
    pes.time(11);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; a.petCd = 999; a.x += 80; a.z += 80; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden', 'stars', 'shaping', 'bench', 'peacock', 'tale', 'maggi', 'xerox', 'ghost'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = BB.at.x + 60; mp.z = BB.at.z + 60; }
    for (const n of pes.crowd?.list ?? [])
      if (Math.hypot(n.x - BB.at.x, n.z - BB.at.z) < 30) { n.x += 90; n.z += 90; }
    const styleBefore = pes.player.student.look.hairStyle;
    pes.tp(BB.at.x + 3.4, BB.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    const styleAfter = pes.player.student.look.hairStyle;
    BB.cd = 0; pes.sim(0.2);
    key('KeyF'); pes.sim(0.4);
    key('Digit3'); pes.sim(0.4);
    const done = { cuts: G.state.barber.cuts, talks: G.state.barber.talks,
      cash: G.state.cash, kind: G.panelKind };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(BB.at.x), z: Math.round(BB.at.z) },
      prompt: prompt.slice(0, 80), panel: /Barber under the Tree/i.test(panel),
      styleBefore, styleAfter, done,
      diary: /Barber under the Tree/i.test(BB.diaryHtml()), phone: /Barber under the Tree/i.test(phone) };
  });
  console.log('barber diag', JSON.stringify(r));
  await snap(pg, '/tmp/barber.png');
  check(r.panel && r.done.cuts === 1 && r.done.talks === 1 &&
    r.styleAfter !== r.styleBefore && r.done.cash === 420 && r.diary && r.phone,
    `barber: real F in barber hours, Digit1 restyles hair, Digit3 talk, diary carries it (${JSON.stringify(r)})`);
};



// Masterji's Tailoring Table (run 124), standalone subset: real F in
// tailor hours, Digit1 stitches a new shirt colour, Digit3 table talk.
const checkTailor = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, TL = G.tailor;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.tailor = { shirts: 0, fits: 0, talks: 0, lastShirt: '', lastFit: '', lastTalk: '', lastShirtIdx: -1 };
    G.state.cash = 500; G.state.muse.met = 1;
    pes.time(11);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; a.petCd = 999; a.x += 80; a.z += 80; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden', 'stars', 'shaping', 'bench', 'peacock', 'tale', 'maggi', 'xerox', 'barber', 'ghost'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = TL.at.x + 60; mp.z = TL.at.z + 60; }
    for (const n of pes.crowd?.list ?? [])
      if (Math.hypot(n.x - TL.at.x, n.z - TL.at.z) < 30) { n.x += 90; n.z += 90; }
    const shirtBefore = pes.player.student.look.shirt;
    pes.tp(TL.at.x + 3.4, TL.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    const shirtAfter = pes.player.student.look.shirt;
    TL.cd = 0; pes.sim(0.2);
    key('KeyF'); pes.sim(0.4);
    key('Digit3'); pes.sim(0.4);
    const done = { shirts: G.state.tailor.shirts, talks: G.state.tailor.talks,
      cash: G.state.cash, kind: G.panelKind };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(TL.at.x), z: Math.round(TL.at.z) },
      prompt: prompt.slice(0, 80), panel: /Tailoring Table/i.test(panel),
      shirtBefore, shirtAfter, done,
      diary: /Tailoring Table/i.test(TL.diaryHtml()), phone: /Tailoring Table/i.test(phone) };
  });
  console.log('tailor diag', JSON.stringify(r));
  await snap(pg, '/tmp/tailor.png');
  check(r.panel && r.done.shirts === 1 && r.done.talks === 1 &&
    r.shirtAfter !== r.shirtBefore && r.done.cash === 350 && r.diary && r.phone,
    `tailor: real F in tailor hours, Digit1 stitches new shirt colour, Digit3 talk, diary carries it (${JSON.stringify(r)})`);
};

// The Cobbler by the Gate (run 126), standalone subset: real F in
// cobbler hours, Digit1 heals stamina, Digit3 mat talk.
const checkCobbler = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, CB = G.cobbler;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.cobbler = { repairs: 0, polishes: 0, talks: 0, lastRepair: '', lastPolish: '', lastTalk: '' };
    G.state.cash = 500; G.state.muse.met = 1;
    pes.player.stamina = 25;
    pes.time(11);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; a.petCd = 999; a.x += 80; a.z += 80; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden', 'stars', 'shaping', 'bench', 'peacock', 'tale', 'maggi', 'xerox', 'barber', 'tailor', 'ghost'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = CB.at.x + 60; mp.z = CB.at.z + 60; }
    for (const n of pes.crowd?.list ?? [])
      if (Math.hypot(n.x - CB.at.x, n.z - CB.at.z) < 30) { n.x += 90; n.z += 90; }
    pes.tp(CB.at.x + 3.4, CB.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    const staminaAfter = pes.player.stamina;
    CB.cd = 0; pes.sim(0.2);
    key('KeyF'); pes.sim(0.4);
    key('Digit3'); pes.sim(0.4);
    const done = { repairs: G.state.cobbler.repairs, talks: G.state.cobbler.talks,
      cash: G.state.cash, kind: G.panelKind };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(CB.at.x), z: Math.round(CB.at.z) },
      prompt: prompt.slice(0, 80), panel: /Cobbler by the Gate/i.test(panel),
      staminaAfter, done,
      diary: /Cobbler by the Gate/i.test(CB.diaryHtml()), phone: /Cobbler by the Gate/i.test(phone) };
  });
  console.log('cobbler diag', JSON.stringify(r));
  await snap(pg, '/tmp/cobbler.png');
  check(r.panel && r.done.repairs === 1 && r.done.talks === 1 &&
    r.staminaAfter >= 99 && r.done.cash === 430 && r.diary && r.phone,
    `cobbler: real F in cobbler hours, Digit1 heals stamina, Digit3 talk, diary carries it (${JSON.stringify(r)})`);
};

// Puncture Point (run 128), standalone subset: real F in workshop
// hours, Digit1 heals a real spawned Vehicle's damage, Digit3 talk.
const checkPuncture = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, PP = G.puncture;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.puncture = { repairs: 0, airs: 0, talks: 0, lastAir: '', lastTalk: '' };
    G.state.cash = 500; G.state.muse.met = 1;
    pes.time(11);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; a.petCd = 999; a.x += 80; a.z += 80; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden', 'stars', 'shaping', 'bench', 'peacock', 'tale', 'maggi', 'xerox', 'barber', 'tailor', 'cobbler', 'ghost'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = PP.at.x + 60; mp.z = PP.at.z + 60; }
    for (const n of pes.crowd?.list ?? [])
      if (Math.hypot(n.x - PP.at.x, n.z - PP.at.z) < 30) { n.x += 90; n.z += 90; }
    const v = pes.garage.spawn('duke', PP.at.x + 6, PP.at.z, 0);
    v.damage = 0.5; v.damagePull = 0.4;
    pes.tp(PP.at.x + 3.4, PP.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    const dmgAfter = v.damage;
    PP.cd = 0; pes.sim(0.2);
    key('KeyF'); pes.sim(0.4);
    key('Digit3'); pes.sim(0.4);
    const done = { repairs: G.state.puncture.repairs, talks: G.state.puncture.talks,
      cash: G.state.cash, kind: G.panelKind };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(PP.at.x), z: Math.round(PP.at.z) },
      prompt: prompt.slice(0, 90), panel: /Puncture Point/i.test(panel),
      dmgAfter, done,
      diary: /Puncture Point/i.test(PP.diaryHtml()), phone: /Puncture Point/i.test(phone) };
  });
  console.log('puncture diag', JSON.stringify(r));
  await snap(pg, '/tmp/puncture.png');
  check(r.panel && r.done.repairs === 1 && r.done.talks === 1 &&
    r.dmgAfter === 0 && r.done.cash === 325 && r.diary && r.phone,
    `puncture: real F in workshop hours, Digit1 heals vehicle damage, Digit3 talk, diary carries it (${JSON.stringify(r)})`);
};

// The Night Watchman (run 130), standalone subset: real F at the gate
// cabin at night, Digit1 settles real security stars, Digit3 talk.
const checkWatchman = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, WM = G.watchman;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.watchman = { settles: 0, chais: 0, talks: 0, lastChai: '', lastTalk: '' };
    G.state.cash = 500; G.state.muse.met = 1; G.state.attention = 2.4; G.state.fines = 0;
    pes.time(22);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; a.petCd = 999; a.x += 80; a.z += 80; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden', 'stars', 'shaping', 'bench', 'peacock', 'tale', 'maggi', 'xerox', 'barber', 'tailor', 'cobbler', 'puncture', 'ghost'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = WM.at.x + 60; mp.z = WM.at.z + 60; }
    for (const n of pes.crowd?.list ?? [])
      if (Math.hypot(n.x - WM.at.x, n.z - WM.at.z) < 30) { n.x += 90; n.z += 90; }
    pes.tp(WM.at.x + 3.4, WM.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    const attAfter = G.state.attention;
    WM.cd = 0; pes.sim(0.2);
    key('KeyF'); pes.sim(0.4);
    key('Digit3'); pes.sim(0.4);
    const done = { settles: G.state.watchman.settles, talks: G.state.watchman.talks,
      cash: G.state.cash, fines: G.state.fines, kind: G.panelKind };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(WM.at.x), z: Math.round(WM.at.z) },
      prompt: prompt.slice(0, 90), panel: /Night Watchman/i.test(panel),
      attAfter, done,
      diary: /Night Watchman/i.test(WM.diaryHtml()), phone: /Night Watchman/i.test(phone) };
  });
  console.log('watchman diag', JSON.stringify(r));
  await snap(pg, '/tmp/watchman.png');
  check(r.panel && r.done.settles === 1 && r.done.talks === 1 &&
    r.attAfter === 0 && r.done.cash === 140 && r.done.fines === 360 && r.diary && r.phone,
    `watchman: real F at night, Digit1 settles security stars, Digit3 talk, diary carries it (${JSON.stringify(r)})`);
};

// The Parrot Astrologer (run 132), standalone subset: real F at the
// mat in office hours, Digit1 fortune card, Digit3 talk.
const checkParrot = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, PA = G.parrot;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.parrot = { fortunes: 0, feeds: 0, talks: 0, lastFortune: '', lastTalk: '', lastFeed: '' };
    G.state.cash = 500; G.state.muse.met = 1;
    pes.time(11);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; a.petCd = 999; a.x += 80; a.z += 80; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden', 'stars', 'shaping', 'bench', 'peacock', 'tale', 'maggi', 'xerox', 'barber', 'tailor', 'cobbler', 'puncture', 'watchman', 'ghost'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = PA.at.x + 60; mp.z = PA.at.z + 60; }
    for (const n of pes.crowd?.list ?? [])
      if (Math.hypot(n.x - PA.at.x, n.z - PA.at.z) < 30) { n.x += 90; n.z += 90; }
    pes.tp(PA.at.x + 3.4, PA.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    PA.cd = 0; pes.sim(0.2);
    key('KeyF'); pes.sim(0.4);
    key('Digit3'); pes.sim(0.4);
    const done = { fortunes: G.state.parrot.fortunes, talks: G.state.parrot.talks,
      cash: G.state.cash, kind: G.panelKind };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(PA.at.x), z: Math.round(PA.at.z) },
      prompt: prompt.slice(0, 90), panel: /Parrot Astrologer/i.test(panel), done,
      diary: /Parrot Astrologer/i.test(PA.diaryHtml()), phone: /Parrot Astrologer/i.test(phone) };
  });
  console.log('parrot diag', JSON.stringify(r));
  await snap(pg, '/tmp/parrot.png');
  check(r.panel && r.done.fortunes === 1 && r.done.talks === 1 &&
    r.done.cash === 450 && r.diary && r.phone,
    `parrot: real F in office hours, Digit1 fortune card, Digit3 talk, diary carries it (${JSON.stringify(r)})`);
};

// The Flower Akka (run 134), standalone subset: real F at the basket
// in the morning, Digit1 jasmine strand, Digit3 basket talk.
const checkFlower = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, FL = G.flower;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.flower = { strands: 0, strings: 0, talks: 0, lastStrand: '', lastString: '', lastTalk: '' };
    G.state.cash = 500; G.state.muse.met = 1;
    pes.time(8);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; a.petCd = 999; a.x += 80; a.z += 80; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden', 'stars', 'shaping', 'bench', 'peacock', 'tale', 'maggi', 'xerox', 'barber', 'tailor', 'cobbler', 'puncture', 'watchman', 'parrot', 'ghost'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = FL.at.x + 60; mp.z = FL.at.z + 60; }
    for (const n of pes.crowd?.list ?? [])
      if (Math.hypot(n.x - FL.at.x, n.z - FL.at.z) < 30) { n.x += 90; n.z += 90; }
    pes.tp(FL.at.x + 3.4, FL.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    FL.cd = 0; pes.sim(0.2);
    key('KeyF'); pes.sim(0.4);
    key('Digit3'); pes.sim(0.4);
    const done = { strands: G.state.flower.strands, talks: G.state.flower.talks,
      cash: G.state.cash, kind: G.panelKind };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(FL.at.x), z: Math.round(FL.at.z) },
      prompt: prompt.slice(0, 90), panel: /Flower Akka/i.test(panel), done,
      diary: /Flower Akka/i.test(FL.diaryHtml()), phone: /Flower Akka/i.test(phone) };
  });
  console.log('flower diag', JSON.stringify(r));
  await snap(pg, '/tmp/flower.png');
  check(r.panel && r.done.strands === 1 && r.done.talks === 1 &&
    r.done.cash === 470 && r.diary && r.phone,
    `flower: real F in the morning, Digit1 jasmine strand, Digit3 talk, diary carries it (${JSON.stringify(r)})`);
};

// The Pani Puri Cart (run 136), standalone subset: real F at the cart
// in the evening, Digit1 plate, Digit3 cart talk.
const checkPuri = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, PU = G.puri;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.puri = { plates: 0, crushes: 0, talks: 0, lastPlate: '', lastCrush: '', lastTalk: '' };
    G.state.cash = 500; G.state.hunger = 40; G.state.muse.met = 1;
    pes.time(18);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; a.petCd = 999; a.x += 80; a.z += 80; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden', 'stars', 'shaping', 'bench', 'peacock', 'tale', 'maggi', 'xerox', 'barber', 'tailor', 'cobbler', 'puncture', 'watchman', 'parrot', 'flower', 'ghost'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = PU.at.x + 60; mp.z = PU.at.z + 60; }
    for (const n of pes.crowd?.list ?? [])
      if (Math.hypot(n.x - PU.at.x, n.z - PU.at.z) < 30) { n.x += 90; n.z += 90; }
    pes.tp(PU.at.x + 3.4, PU.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    PU.cd = 0; pes.sim(0.2);
    key('KeyF'); pes.sim(0.4);
    key('Digit3'); pes.sim(0.4);
    const done = { plates: G.state.puri.plates, talks: G.state.puri.talks,
      cash: G.state.cash, hunger: G.state.hunger, kind: G.panelKind };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(PU.at.x), z: Math.round(PU.at.z) },
      prompt: prompt.slice(0, 90), panel: /Pani Puri Cart/i.test(panel), done,
      diary: /Pani Puri Cart/i.test(PU.diaryHtml()), phone: /Pani Puri Cart/i.test(phone) };
  });
  console.log('puri diag', JSON.stringify(r));
  await snap(pg, '/tmp/puri.png');
  check(r.panel && r.done.plates === 1 && r.done.talks === 1 &&
    r.done.cash === 460 && r.done.hunger > 40 && r.diary && r.phone,
    `puri: real F in the evening, Digit1 plate, Digit3 talk, diary carries it (${JSON.stringify(r)})`);
};

// The Morning Paper (run 139), standalone subset: real F at the bundle
// at dawn, Digit1 paper, Digit3 dawn talk.
const checkPaper = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, NP = G.paper;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.paper = { papers: 0, folds: 0, talks: 0, lastPaper: '', lastFold: '', lastTalk: '' };
    G.state.cash = 500; G.state.comfort = 40; G.state.muse.met = 1;
    pes.time(6.5);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; a.petCd = 999; a.x += 80; a.z += 80; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden', 'stars', 'shaping', 'bench', 'peacock', 'tale', 'maggi', 'xerox', 'barber', 'tailor', 'cobbler', 'puncture', 'watchman', 'parrot', 'flower', 'puri', 'ghost'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = NP.at.x + 60; mp.z = NP.at.z + 60; }
    for (const n of pes.crowd?.list ?? [])
      if (Math.hypot(n.x - NP.at.x, n.z - NP.at.z) < 30) { n.x += 90; n.z += 90; }
    pes.tp(NP.at.x + 3.4, NP.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    NP.cd = 0; pes.sim(0.2);
    key('KeyF'); pes.sim(0.4);
    key('Digit3'); pes.sim(0.4);
    const done = { papers: G.state.paper.papers, talks: G.state.paper.talks,
      cash: G.state.cash, comfort: G.state.comfort, kind: G.panelKind };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(NP.at.x), z: Math.round(NP.at.z) },
      prompt: prompt.slice(0, 90), panel: /Morning Paper/i.test(panel), done,
      diary: /Morning Paper/i.test(NP.diaryHtml()), phone: /Morning Paper/i.test(phone) };
  });
  console.log('paper diag', JSON.stringify(r));
  await snap(pg, '/tmp/paper.png');
  check(r.panel && r.done.papers === 1 && r.done.talks === 1 &&
    r.done.cash === 490 && r.done.comfort > 40 && r.diary && r.phone,
    `paper: real F at dawn, Digit1 paper, Digit3 talk, diary carries it (${JSON.stringify(r)})`);
};

// The Chess Corner (run 141), standalone subset: real F at the board
// in the afternoon, Digit1 position, Digit3 corner talk.
const checkChess = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, CH = G.chess;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.chess = { games: 0, kibits: 0, talks: 0, lastGame: '', lastKibit: '', lastTalk: '' };
    G.state.cash = 500; G.state.comfort = 40; G.state.muse.met = 1;
    pes.time(16.5);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; a.petCd = 999; a.x += 80; a.z += 80; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden', 'stars', 'shaping', 'bench', 'peacock', 'tale', 'maggi', 'xerox', 'barber', 'tailor', 'cobbler', 'puncture', 'watchman', 'parrot', 'flower', 'puri', 'paper', 'ghost'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = CH.at.x + 60; mp.z = CH.at.z + 60; }
    for (const n of pes.crowd?.list ?? [])
      if (Math.hypot(n.x - CH.at.x, n.z - CH.at.z) < 30) { n.x += 90; n.z += 90; }
    pes.tp(CH.at.x + 3.4, CH.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    CH.cd = 0; pes.sim(0.2);
    key('KeyF'); pes.sim(0.4);
    key('Digit3'); pes.sim(0.4);
    const done = { games: G.state.chess.games, talks: G.state.chess.talks,
      cash: G.state.cash, comfort: G.state.comfort, kind: G.panelKind };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(CH.at.x), z: Math.round(CH.at.z) },
      prompt: prompt.slice(0, 90), panel: /Chess Corner/i.test(panel), done,
      diary: /Chess Corner/i.test(CH.diaryHtml()), phone: /Chess Corner/i.test(phone) };
  });
  console.log('chess diag', JSON.stringify(r));
  await snap(pg, '/tmp/chess.png');
  check(r.panel && r.done.games === 1 && r.done.talks === 1 &&
    r.done.cash === 480 && r.done.comfort > 40 && r.diary && r.phone,
    `chess: real F in the afternoon, Digit1 position, Digit3 talk, diary carries it (${JSON.stringify(r)})`);
};

// The Tender Coconut Cart (run 143), standalone subset: real F at the
// cart at noon, Digit1 drink, Digit3 cart talk.
const checkCoconut = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, CO = G.coconut;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.coconut = { drinks: 0, splits: 0, talks: 0, lastDrink: '', lastSplit: '', lastTalk: '' };
    G.state.cash = 500; G.state.comfort = 40; G.state.hunger = 40; G.state.muse.met = 1;
    pes.time(13);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; a.petCd = 999; a.x += 80; a.z += 80; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden', 'stars', 'shaping', 'bench', 'peacock', 'tale', 'maggi', 'xerox', 'barber', 'tailor', 'cobbler', 'puncture', 'watchman', 'parrot', 'flower', 'puri', 'paper', 'chess', 'ghost'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = CO.at.x + 60; mp.z = CO.at.z + 60; }
    for (const n of pes.crowd?.list ?? [])
      if (Math.hypot(n.x - CO.at.x, n.z - CO.at.z) < 30) { n.x += 90; n.z += 90; }
    pes.tp(CO.at.x + 3.4, CO.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    CO.cd = 0; pes.sim(0.2);
    key('KeyF'); pes.sim(0.4);
    key('Digit3'); pes.sim(0.4);
    const done = { drinks: G.state.coconut.drinks, talks: G.state.coconut.talks,
      cash: G.state.cash, hunger: G.state.hunger, kind: G.panelKind };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(CO.at.x), z: Math.round(CO.at.z) },
      prompt: prompt.slice(0, 90), panel: /Tender Coconut/i.test(panel), done,
      diary: /Tender Coconut/i.test(CO.diaryHtml()), phone: /Tender Coconut/i.test(phone) };
  });
  console.log('coconut diag', JSON.stringify(r));
  await snap(pg, '/tmp/coconut.png');
  check(r.panel && r.done.drinks === 1 && r.done.talks === 1 &&
    r.done.cash === 460 && r.done.hunger > 40 && r.diary && r.phone,
    `coconut: real F at noon, Digit1 drink, Digit3 talk, diary carries it (${JSON.stringify(r)})`);
};

// Pattu, the Hostel-Wall Cat (run 146), standalone subset: real F at
// the wall in the evening, Digit1 milk, Digit3 wall sit.
const checkCat = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, CT = G.cat;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.cat = { feeds: 0, plays: 0, sits: 0, lastFeed: '', lastPlay: '', lastSit: '' };
    G.state.cash = 500; G.state.comfort = 40; G.state.muse.met = 1;
    pes.time(18);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; a.petCd = 999; a.x += 80; a.z += 80; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden', 'stars', 'shaping', 'bench', 'peacock', 'tale', 'maggi', 'xerox', 'barber', 'tailor', 'cobbler', 'puncture', 'watchman', 'parrot', 'flower', 'puri', 'paper', 'chess', 'coconut', 'ghost'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = CT.at.x + 60; mp.z = CT.at.z + 60; }
    for (const n of pes.crowd?.list ?? [])
      if (Math.hypot(n.x - CT.at.x, n.z - CT.at.z) < 30) { n.x += 90; n.z += 90; }
    pes.tp(CT.at.x + 3.4, CT.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    CT.cd = 0; pes.sim(0.2);
    key('KeyF'); pes.sim(0.4);
    key('Digit3'); pes.sim(0.4);
    const done = { feeds: G.state.cat.feeds, sits: G.state.cat.sits,
      cash: G.state.cash, comfort: G.state.comfort, kind: G.panelKind };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(CT.at.x), z: Math.round(CT.at.z) },
      prompt: prompt.slice(0, 90), panel: /Pattu/i.test(panel), done,
      diary: /Pattu/i.test(CT.diaryHtml()), phone: /Pattu/i.test(phone) };
  });
  console.log('cat diag', JSON.stringify(r));
  await snap(pg, '/tmp/cat.png');
  check(r.panel && r.done.feeds === 1 && r.done.sits === 1 &&
    r.done.cash === 480 && r.done.comfort > 40 && r.diary && r.phone,
    `cat: real F in the evening, Digit1 milk, Digit3 wall sit, diary carries it (${JSON.stringify(r)})`);
};

// Rani and the Balloon Bunch (run 148), standalone subset: real F at
// the stand in the afternoon, Digit1 balloon, Digit3 gate talk.
const checkBalloon = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, CT = G.balloon;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.cat = { buys: 0, ties: 0, talks: 0, lastBuy: '', lastTie: '', lastTalk: '' };
    G.state.cash = 500; G.state.comfort = 40; G.state.muse.met = 1;
    pes.time(17);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; a.petCd = 999; a.x += 80; a.z += 80; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden', 'stars', 'shaping', 'bench', 'peacock', 'tale', 'maggi', 'xerox', 'barber', 'tailor', 'cobbler', 'puncture', 'watchman', 'parrot', 'flower', 'puri', 'paper', 'chess', 'coconut', 'cat', 'ghost'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = CT.at.x + 60; mp.z = CT.at.z + 60; }
    for (const n of pes.crowd?.list ?? [])
      if (Math.hypot(n.x - CT.at.x, n.z - CT.at.z) < 30) { n.x += 90; n.z += 90; }
    pes.tp(CT.at.x + 3.4, CT.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    CT.cd = 0; pes.sim(0.2);
    key('KeyF'); pes.sim(0.4);
    key('Digit3'); pes.sim(0.4);
    const done = { buys: G.state.balloon.buys, talks: G.state.balloon.talks,
      cash: G.state.cash, comfort: G.state.comfort, kind: G.panelKind };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(CT.at.x), z: Math.round(CT.at.z) },
      prompt: prompt.slice(0, 90), panel: /Rani/i.test(panel), done,
      diary: /Rani/i.test(CT.diaryHtml()), phone: /Rani/i.test(phone) };
  });
  console.log('balloon diag', JSON.stringify(r));
  await snap(pg, '/tmp/balloon.png');
  check(r.panel && r.done.buys === 1 && r.done.talks === 1 &&
    r.done.cash === 470 && r.done.comfort > 40 && r.diary && r.phone,
    `balloon: real F in the afternoon, Digit1 balloon, Digit3 gate talk, diary carries it (${JSON.stringify(r)})`);
};

// Shankar and the Pigeons (run 150), standalone subset: real F at
// the bench in the morning, Digit1 grain, Digit3 dawn talk.
const checkPigeons = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, CT = G.pigeons;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.pigeons = { feeds: 0, bowls: 0, talks: 0, lastFeed: '', lastBowl: '', lastTalk: '' };
    G.state.cash = 500; G.state.comfort = 40; G.state.muse.met = 1;
    pes.time(8);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; a.petCd = 999; a.x += 80; a.z += 80; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden', 'stars', 'shaping', 'bench', 'peacock', 'tale', 'maggi', 'xerox', 'barber', 'tailor', 'cobbler', 'puncture', 'watchman', 'parrot', 'flower', 'puri', 'paper', 'chess', 'coconut', 'cat', 'balloon', 'ghost'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = CT.at.x + 60; mp.z = CT.at.z + 60; }
    for (const n of pes.crowd?.list ?? [])
      if (Math.hypot(n.x - CT.at.x, n.z - CT.at.z) < 30) { n.x += 90; n.z += 90; }
    pes.tp(CT.at.x + 3.4, CT.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    CT.cd = 0; pes.sim(0.2);
    key('KeyF'); pes.sim(0.4);
    key('Digit3'); pes.sim(0.4);
    const done = { feeds: G.state.pigeons.feeds, talks: G.state.pigeons.talks,
      cash: G.state.cash, comfort: G.state.comfort, kind: G.panelKind };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(CT.at.x), z: Math.round(CT.at.z) },
      prompt: prompt.slice(0, 90), panel: /Shankar/i.test(panel), done,
      diary: /Shankar/i.test(CT.diaryHtml()), phone: /Shankar/i.test(phone) };
  });
  console.log('pigeons diag', JSON.stringify(r));
  await snap(pg, '/tmp/pigeons.png');
  check(r.panel && r.done.feeds === 1 && r.done.talks === 1 &&
    r.done.cash === 480 && r.done.comfort > 40 && r.diary && r.phone,
    `pigeons: real F in the morning, Digit1 grain, Digit3 dawn talk, diary carries it (${JSON.stringify(r)})`);
};

// Irfan's Kulfi Cart (run 153), standalone subset: real F at
// the cart in the evening, Digit1 kulfi, Digit3 evening talk.
const checkKulfi = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, CT = G.kulfi;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.kulfi = { kulfis: 0, churns: 0, talks: 0, lastKulfi: '', lastChurn: '', lastTalk: '' };
    G.state.cash = 500; G.state.comfort = 40; G.state.hunger = 40; G.state.muse.met = 1;
    pes.time(18);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; a.petCd = 999; a.x += 80; a.z += 80; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden', 'stars', 'shaping', 'bench', 'peacock', 'tale', 'maggi', 'xerox', 'barber', 'tailor', 'cobbler', 'puncture', 'watchman', 'parrot', 'flower', 'puri', 'paper', 'chess', 'coconut', 'cat', 'balloon', 'pigeons', 'ghost'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = CT.at.x + 60; mp.z = CT.at.z + 60; }
    for (const n of pes.crowd?.list ?? [])
      if (Math.hypot(n.x - CT.at.x, n.z - CT.at.z) < 30) { n.x += 90; n.z += 90; }
    pes.tp(CT.at.x + 3.4, CT.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    CT.cd = 0; pes.sim(0.2);
    key('KeyF'); pes.sim(0.4);
    key('Digit3'); pes.sim(0.4);
    const done = { kulfis: G.state.kulfi.kulfis, talks: G.state.kulfi.talks,
      cash: G.state.cash, comfort: G.state.comfort, kind: G.panelKind };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(CT.at.x), z: Math.round(CT.at.z) },
      prompt: prompt.slice(0, 90), panel: /Irfan/i.test(panel), done,
      diary: /Irfan/i.test(CT.diaryHtml()), phone: /Irfan/i.test(phone) };
  });
  console.log('kulfi diag', JSON.stringify(r));
  await snap(pg, '/tmp/kulfi.png');
  check(r.panel && r.done.kulfis === 1 && r.done.talks === 1 &&
    r.done.cash === 450 && r.done.comfort > 40 && r.diary && r.phone,
    `kulfi: real F in the evening, Digit1 kulfi, Digit3 evening talk, diary carries it (${JSON.stringify(r)})`);
};

// Farida's Mehndi Corner (run 155), standalone subset: real F at
// the corner in the afternoon, Digit1 palm, Digit3 fest talk.
const checkMehndi = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, CT = G.mehndi;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.mehndi = { palms: 0, helps: 0, talks: 0, lastPalm: '', lastHelp: '', lastTalk: '' };
    G.state.cash = 500; G.state.comfort = 40; G.state.hunger = 40; G.state.muse.met = 1;
    pes.time(15);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; a.petCd = 999; a.x += 80; a.z += 80; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden', 'stars', 'shaping', 'bench', 'peacock', 'tale', 'maggi', 'xerox', 'barber', 'tailor', 'cobbler', 'puncture', 'watchman', 'parrot', 'flower', 'puri', 'paper', 'chess', 'coconut', 'cat', 'balloon', 'pigeons', 'kulfi', 'ghost'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = CT.at.x + 60; mp.z = CT.at.z + 60; }
    for (const n of pes.crowd?.list ?? [])
      if (Math.hypot(n.x - CT.at.x, n.z - CT.at.z) < 30) { n.x += 90; n.z += 90; }
    pes.tp(CT.at.x + 3.4, CT.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    CT.cd = 0; pes.sim(0.2);
    key('KeyF'); pes.sim(0.4);
    key('Digit3'); pes.sim(0.4);
    const done = { palms: G.state.mehndi.palms, talks: G.state.mehndi.talks,
      cash: G.state.cash, comfort: G.state.comfort, kind: G.panelKind };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(CT.at.x), z: Math.round(CT.at.z) },
      prompt: prompt.slice(0, 90), panel: /Farida/i.test(panel), done,
      diary: /Farida/i.test(CT.diaryHtml()), phone: /Farida/i.test(phone) };
  });
  console.log('mehndi diag', JSON.stringify(r));
  await snap(pg, '/tmp/mehndi.png');
  check(r.panel && r.done.palms === 1 && r.done.talks === 1 &&
    r.done.cash === 440 && r.done.comfort > 40 && r.diary && r.phone,
    `mehndi: real F in the afternoon, Digit1 palm, Digit3 fest talk, diary carries it (${JSON.stringify(r)})`);
};


// Anthony's Typewriter Poems (run 158), standalone subset: real F at
// the desk in the evening, Digit1 poem, Digit3 evening talk.
const checkPoet = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, CT = G.poet;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.poet = { poems: 0, helps: 0, talks: 0, lastPoem: '', lastHelp: '', lastTalk: '' };
    G.state.cash = 500; G.state.comfort = 40; G.state.hunger = 40; G.state.muse.met = 1;
    pes.time(18);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; a.petCd = 999; a.x += 80; a.z += 80; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden', 'stars', 'shaping', 'bench', 'peacock', 'tale', 'maggi', 'xerox', 'barber', 'tailor', 'cobbler', 'puncture', 'watchman', 'parrot', 'flower', 'puri', 'paper', 'chess', 'coconut', 'cat', 'balloon', 'pigeons', 'kulfi', 'mehndi', 'ghost'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = CT.at.x + 60; mp.z = CT.at.z + 60; }
    for (const n of pes.crowd?.list ?? [])
      if (Math.hypot(n.x - CT.at.x, n.z - CT.at.z) < 30) { n.x += 90; n.z += 90; }
    pes.tp(CT.at.x + 3.4, CT.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    CT.cd = 0; pes.sim(0.2);
    key('KeyF'); pes.sim(0.4);
    key('Digit3'); pes.sim(0.4);
    const done = { poems: G.state.poet.poems, talks: G.state.poet.talks,
      cash: G.state.cash, comfort: G.state.comfort, kind: G.panelKind };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(CT.at.x), z: Math.round(CT.at.z) },
      prompt: prompt.slice(0, 90), panel: /Anthony/i.test(panel), done,
      diary: /Anthony/i.test(CT.diaryHtml()), phone: /Anthony/i.test(phone) };
  });
  console.log('poet diag', JSON.stringify(r));
  await snap(pg, '/tmp/poet.png');
  check(r.panel && r.done.poems === 1 && r.done.talks === 1 &&
    r.done.cash === 460 && r.done.comfort > 40 && r.diary && r.phone,
    `poet: real F in the evening, Digit1 poem, Digit3 evening talk, diary carries it (${JSON.stringify(r)})`);
};

// Manjula's Dosa Tawa (run 160), standalone subset: real F at
// the cart at night, Digit1 dosa, Digit3 night talk.
const checkDosa = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, CT = G.dosa;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.dosa = { dosas: 0, helps: 0, talks: 0, lastDosa: '', lastHelp: '', lastTalk: '' };
    G.state.cash = 500; G.state.comfort = 40; G.state.hunger = 40; G.state.muse.met = 1;
    pes.time(20);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; a.petCd = 999; a.x += 80; a.z += 80; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden', 'stars', 'shaping', 'bench', 'peacock', 'tale', 'maggi', 'xerox', 'barber', 'tailor', 'cobbler', 'puncture', 'watchman', 'parrot', 'flower', 'puri', 'paper', 'chess', 'coconut', 'cat', 'balloon', 'pigeons', 'kulfi', 'mehndi', 'poet', 'ghost'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = CT.at.x + 60; mp.z = CT.at.z + 60; }
    for (const n of pes.crowd?.list ?? [])
      if (Math.hypot(n.x - CT.at.x, n.z - CT.at.z) < 30) { n.x += 90; n.z += 90; }
    pes.tp(CT.at.x + 3.4, CT.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    CT.cd = 0; pes.sim(0.2);
    key('KeyF'); pes.sim(0.4);
    key('Digit3'); pes.sim(0.4);
    const done = { dosas: G.state.dosa.dosas, talks: G.state.dosa.talks,
      cash: G.state.cash, hunger: G.state.hunger, kind: G.panelKind };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(CT.at.x), z: Math.round(CT.at.z) },
      prompt: prompt.slice(0, 90), panel: /Manjula/i.test(panel), done,
      diary: /Manjula/i.test(CT.diaryHtml()), phone: /Manjula/i.test(phone) };
  });
  console.log('dosa diag', JSON.stringify(r));
  await snap(pg, '/tmp/dosa.png');
  check(r.panel && r.done.dosas === 1 && r.done.talks === 1 &&
    r.done.cash === 440 && r.done.hunger > 40 && r.diary && r.phone,
    `dosa: real F at night, Digit1 dosa, Digit3 night talk, diary carries it (${JSON.stringify(r)})`);
};


// Girish's Sugarcane Press (run 162), standalone subset: real F at
// the press in the morning, Digit1 juice, Digit3 press talk.
const checkCane = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, CT = G.cane;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.cane = { glasses: 0, helps: 0, talks: 0, lastGlass: '', lastHelp: '', lastTalk: '' };
    G.state.cash = 500; G.state.comfort = 40; G.state.energy = 40; G.state.muse.met = 1;
    pes.time(11);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; a.petCd = 999; a.x += 80; a.z += 80; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden', 'stars', 'shaping', 'bench', 'peacock', 'tale', 'maggi', 'xerox', 'barber', 'tailor', 'cobbler', 'puncture', 'watchman', 'parrot', 'flower', 'puri', 'paper', 'chess', 'coconut', 'cat', 'balloon', 'pigeons', 'kulfi', 'mehndi', 'poet', 'dosa', 'ghost'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = CT.at.x + 60; mp.z = CT.at.z + 60; }
    for (const n of pes.crowd?.list ?? [])
      if (Math.hypot(n.x - CT.at.x, n.z - CT.at.z) < 30) { n.x += 90; n.z += 90; }
    pes.tp(CT.at.x + 3.4, CT.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    CT.cd = 0; pes.sim(0.2);
    key('KeyF'); pes.sim(0.4);
    key('Digit3'); pes.sim(0.4);
    const done = { glasses: G.state.cane.glasses, talks: G.state.cane.talks,
      cash: G.state.cash, energy: G.state.energy, kind: G.panelKind };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(CT.at.x), z: Math.round(CT.at.z) },
      prompt: prompt.slice(0, 90), panel: /Girish/i.test(panel), done,
      diary: /Girish/i.test(CT.diaryHtml()), phone: /Girish/i.test(phone) };
  });
  console.log('cane diag', JSON.stringify(r));
  await snap(pg, '/tmp/cane.png');
  check(r.panel && r.done.glasses === 1 && r.done.talks === 1 &&
    r.done.cash === 460 && r.done.energy > 40 && r.diary && r.phone,
    `cane: real F in the morning, Digit1 juice, Digit3 press talk, diary carries it (${JSON.stringify(r)})`);
};

// Devappa's Bhutta (run 165), standalone subset: real F at
// the brazier at dusk, Digit1 cob, Digit3 coal talk.
const checkBhutta = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, CT = G.bhutta;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.bhutta = { cobs: 0, helps: 0, talks: 0, lastCob: '', lastHelp: '', lastTalk: '' };
    G.state.cash = 500; G.state.comfort = 40; G.state.energy = 40; G.state.hunger = 40; G.state.muse.met = 1;
    pes.time(18);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; a.petCd = 999; a.x += 80; a.z += 80; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden', 'stars', 'shaping', 'bench', 'peacock', 'tale', 'maggi', 'xerox', 'barber', 'tailor', 'cobbler', 'puncture', 'watchman', 'parrot', 'flower', 'puri', 'paper', 'chess', 'coconut', 'cat', 'balloon', 'pigeons', 'kulfi', 'mehndi', 'poet', 'dosa', 'cane', 'ghost'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = CT.at.x + 60; mp.z = CT.at.z + 60; }
    for (const n of pes.crowd?.list ?? [])
      if (Math.hypot(n.x - CT.at.x, n.z - CT.at.z) < 30) { n.x += 90; n.z += 90; }
    pes.tp(CT.at.x + 3.4, CT.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    CT.cd = 0; pes.sim(0.2);
    key('KeyF'); pes.sim(0.4);
    key('Digit3'); pes.sim(0.4);
    const done = { cobs: G.state.bhutta.cobs, talks: G.state.bhutta.talks,
      cash: G.state.cash, hunger: G.state.hunger, kind: G.panelKind };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(CT.at.x), z: Math.round(CT.at.z) },
      prompt: prompt.slice(0, 90), panel: /Devappa/i.test(panel), done,
      diary: /Devappa/i.test(CT.diaryHtml()), phone: /Devappa/i.test(phone) };
  });
  console.log('bhutta diag', JSON.stringify(r));
  await snap(pg, '/tmp/bhutta.png');
  check(r.panel && r.done.cobs === 1 && r.done.talks === 1 &&
    r.done.cash === 470 && r.done.hunger > 40 && r.diary && r.phone,
    `bhutta: real F at dusk, Digit1 cob, Digit3 coal talk, diary carries it (${JSON.stringify(r)})`);
};

// Yusuf's Fruit Cart (run 167), standalone subset: real F at
// the cart at midday, Digit1 bunch, Digit3 cart talk.
const checkFruit = async pg => {
  const r = await pg.evaluate(() => {
    const pes = window.pes, G = pes.gameplay, CT = G.fruit;
    const down = code => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    const key = code => { down(code); up(code); };
    G.state.fruit = { bunches: 0, helps: 0, talks: 0, lastBunch: '', lastHelp: '', lastTalk: '' };
    G.state.cash = 500; G.state.comfort = 40; G.state.energy = 40; G.state.hunger = 40; G.state.muse.met = 1;
    pes.time(12);
    for (const c of G.critters?.list ?? []) c.cd = 999;
    for (const a of G.animals?.list ?? []) { a.cd = 999; a.fetchCd = 999; a.petCd = 999; a.x += 80; a.z += 80; }
    for (const k of ['post', 'kite', 'fireflies', 'parakeets', 'rangoli', 'shelf', 'lost', 'garden', 'stars', 'shaping', 'bench', 'peacock', 'tale', 'maggi', 'xerox', 'barber', 'tailor', 'cobbler', 'puncture', 'watchman', 'parrot', 'flower', 'puri', 'paper', 'chess', 'coconut', 'cat', 'balloon', 'pigeons', 'kulfi', 'mehndi', 'poet', 'dosa', 'cane', 'bhutta', 'ghost'])
      if (G[k]) G[k].cd = 999;
    const mp = G.muse.person(); if (mp) { mp.x = CT.at.x + 60; mp.z = CT.at.z + 60; }
    for (const n of pes.crowd?.list ?? [])
      if (Math.hypot(n.x - CT.at.x, n.z - CT.at.z) < 30) { n.x += 90; n.z += 90; }
    pes.tp(CT.at.x + 3.4, CT.at.z, Math.PI / 2); pes.sim(0.6); pes.frames(3, true);
    const prompt = document.getElementById('prompt')?.textContent ?? '';
    key('KeyF'); pes.sim(0.4);
    const panel = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Digit1'); pes.sim(0.4);
    CT.cd = 0; pes.sim(0.2);
    key('KeyF'); pes.sim(0.4);
    key('Digit3'); pes.sim(0.4);
    const done = { bunches: G.state.fruit.bunches, talks: G.state.fruit.talks,
      cash: G.state.cash, hunger: G.state.hunger, kind: G.panelKind };
    key('KeyP'); pes.sim(0.4);
    document.querySelector('[data-tab="today"]')?.click(); pes.sim(0.3);
    const phone = document.querySelector('.gp-panel')?.textContent ?? '';
    key('Escape'); pes.sim(0.3);
    return { at: { x: Math.round(CT.at.x), z: Math.round(CT.at.z) },
      prompt: prompt.slice(0, 90), panel: /Yusuf/i.test(panel), done,
      diary: /Yusuf/i.test(CT.diaryHtml()), phone: /Yusuf/i.test(phone) };
  });
  console.log('fruit diag', JSON.stringify(r));
  await snap(pg, '/tmp/fruit.png');
  check(r.panel && r.done.bunches === 1 && r.done.talks === 1 &&
    r.done.cash === 450 && r.done.hunger > 40 && r.diary && r.phone,
    `fruit: real F at midday, Digit1 bunch, Digit3 cart talk, diary carries it (${JSON.stringify(r)})`);
};


if (only) {
  if (only === 'sutta') await checkSutta(page);
  else if (only === 'phone') { await checkPanelButtons(page); await checkPhone(page); }
  else if (only === 'vehicles') await checkVehicles(page);
  else if (only === 'economy') await checkEconomy(page);
  else if (only === 'perf') await checkPerf(page);
  else if (only === 'systems') await checkSystems(page);
  else if (only === 'muse') await checkMuse(page);
  else if (only === 'animals') await checkAnimals(page);
  else if (only === 'life') await checkLife(page);
  else if (only === 'street') await checkStreet(page);
  else if (only === 'story') await checkStory(page);
  else if (only === 'lake') await checkLake(page);
  else if (only === 'adda') await checkAdda(page);
  else if (only === 'ghost') await checkGhost(page);
  else if (only === 'critters') await checkCritters(page);
  else if (only === 'buzz') await checkBuzz(page);
  else if (only === 'grove') await checkGrove(page);
  else if (only === 'wall') await checkWall(page);
  else if (only === 'radio') await checkRadio(page);
  else if (only === 'post') await checkPost(page);
  else if (only === 'kite') await checkKite(page);
  else if (only === 'fireflies') await checkFireflies(page);
  else if (only === 'parakeets') await checkParakeets(page);
  else if (only === 'rangoli') await checkRangoli(page);
  else if (only === 'shelf') await checkShelf(page);
  else if (only === 'lost') await checkLost(page);
  else if (only === 'garden') await checkGarden(page);
  else if (only === 'stars') await checkStars(page);
  else if (only === 'shaping') await checkShaping(page);
  else if (only === 'bench') await checkBench(page);
  else if (only === 'peacock') await checkPeacock(page);
  else if (only === 'tale') await checkTale(page);
  else if (only === 'maggi') await checkMaggi(page);
  else if (only === 'xerox') await checkXerox(page);
  else if (only === 'barber') await checkBarber(page);
  else if (only === 'tailor') await checkTailor(page);
  else if (only === 'cobbler') await checkCobbler(page);
  else if (only === 'puncture') await checkPuncture(page);
  else if (only === 'watchman') await checkWatchman(page);
  else if (only === 'parrot') await checkParrot(page);
  else if (only === 'flower') await checkFlower(page);
  else if (only === 'puri') await checkPuri(page);
  else if (only === 'paper') await checkPaper(page);
  else if (only === 'chess') await checkChess(page);
  else if (only === 'coconut') await checkCoconut(page);
  else if (only === 'cat') await checkCat(page);
  else if (only === 'balloon') await checkBalloon(page);
  else if (only === 'pigeons') await checkPigeons(page);
  else if (only === 'kulfi') await checkKulfi(page);
  else if (only === 'mehndi') await checkMehndi(page);
  else if (only === 'poet') await checkPoet(page);
  else if (only === 'dosa') await checkDosa(page);
  else if (only === 'cane') await checkCane(page);
  else if (only === 'bhutta') await checkBhutta(page);
  else if (only === 'fruit') await checkFruit(page);
  else if (only === 'audit') { await checkPlacement(page); await checkStallsApart(page, 'Electronic City'); }
  else if (only === 'pillion') await checkPillion(page, true);
  else if (only === 'qwave') await checkQwave(page);
  else if (only === 'rr') { await page.close(); await checkRingRoad(); }
  else if (only === 'tail') {
    // Save slot + second-page reload + GL/console + sutta: the suite tail, standalone.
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
    await page.close(); // see the full-suite tail: free page 1 before page 2 boots
    const page2 = await newPage();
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
    console.log(JSON.stringify(await page2.evaluate(() => window.pes.stats())));
    await checkSutta(page2);
  }
  else check(false, `unknown CHECK_ONLY=${only} (supported: rr, sutta, pillion, qwave, tail, audit, phone, vehicles, economy, perf, systems)`);
  const realErrors = errors.filter(e => !e.includes('ERR_TUNNEL_CONNECTION_FAILED'));
  check(realErrors.length === 0, `no console errors${realErrors.length ? ': ' + realErrors.slice(0, 3).join(' | ') : ''}`);
  await browser.close();
  await (useDist ? server.httpServer.close() : server.close());
  if (shotsMissing.length) console.log(`shots missing (${shotsMissing.length}): ${shotsMissing.join(', ')} — those looks are NOT inspected`);
process.exit(fails.length ? 1 : 0);
}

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
await page.evaluate(() => window.pes.tp(71, 10, 3.14)); // beside west-lane hatchback (73.6,10)
const car = await page.evaluate(() => { window.pes.ride(); return window.pes.player.vehicle?.m.name; });
check(car === 'Hatchback', `drives the hatchback (${car})`);
await hold(['KeyW'], 3);
const cv = await page.evaluate(() => { const v = window.pes.player.vehicle; return v ? { kmh: Math.round(v.v * 3.6), inside: window.pes.spatial.solidAt(v.x, v.z, v.y + 0.5) } : { kmh: 0, inside: 0 }; });
check(cv.kmh > 15 && cv.inside < 0, `the car moves and stays out of buildings (${cv.kmh} km/h)`);

// Parking: thinned from the baked list, and no two parked vehicles share a spot.
const park = await page.evaluate(() => {
  const L = window.pes.garage.parked; let close = 0;
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) if (Math.hypot(L[i].x - L[j].x, L[i].z - L[j].z) < 0.6) close++;
  return { n: L.length, baked: window.pes.world.vehicles.length, close };
});
check(park.n < park.baked * 0.7 && park.close === 0, `parked vehicles are thinned and never stacked (${park.n} of ${park.baked}, ${park.close} stacked)`);

await checkPlacement(page);
await checkStallsApart(page, 'Electronic City');
// Corridor clearance: sample solidAt along entrance entry AND exit lanes (the
// booth blocked exit; entry-only probing missed it), campus loop and Hosur Rd.
const corridor = await page.evaluate(() => {
  const pes = window.pes, routes = {
    entry: [[-224, 303], [-190, 278], [-150, 248], [-110, 222]],
    exit: [[-110, 222], [-150, 248], [-190, 278], [-219, 310]],
    exitLane: [[-79, 205], [-140, 255], [-208, 302], [-219, 310]],
    hosur: [[-608, -170], [-400, 60], [-236, 312], [-178, 388]],
  };
  const out = {};
  for (const [name, route] of Object.entries(routes)) {
    let blocked = 0, n = 0; const at = [];
    for (let i = 1; i < route.length; i++) {
      const [ax, az] = route[i - 1], [bx, bz] = route[i];
      const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 2);
      for (let k = 0; k <= steps; k++) {
        const x = ax + (bx - ax) * k / steps, z = az + (bz - az) * k / steps;
        n++;
        if (pes.spatial.solidAt(x, z, pes.spatial.heightAt(x, z) + 0.6) >= 0) { blocked++; if (at.length < 4) at.push([Math.round(x), Math.round(z)]); }
      }
    }
    out[name] = { blocked, n, at };
  }
  return out;
});
check(Object.values(corridor).every(r => r.blocked === 0),
  `driving corridors clear of solids ${JSON.stringify(corridor)}`);

const deckAudit = await page.evaluate(() => window.pes.deckAudit());
check(deckAudit.orphans.length === 0, `elevated decks connected, no orphan ends (${deckAudit.decks} decks, orphans ${JSON.stringify(deckAudit.orphans)})`);

const entrance = await page.evaluate(() => {
  const pes = window.pes, P = pes.player;
  // Drive the entrance route: Hosur Road -> gate -> entrance drive -> south road.
  const v = pes.garage.spawn('hatch', -238, 322, 2.5);
  pes.seat(v);
  const route = [[-224, 303], [-190, 278], [-150, 248], [-110, 222], [-88, 202], [-87, 190], [-92, 172], [-97, 158], [-99, 132], [-93, 104], [-74, 76], [-56, 44], [-5, 50], [30, 60]];
  let maxStep = 0, prevY = v.y;
  let stuckT = 0, reverseT = 0;
  for (const [tx, tz] of route.slice(0, 4)) { // drive Hosur Road -> gate -> entrance drive
    for (let t = 0; t < 16 && Math.hypot(v.x - tx, v.z - tz) > 8; t += 0.1) {
      const want = Math.atan2(tx - v.x, tz - v.z);
      let dh = want - v.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      P.keys.clear();
      if (reverseT > 0) { reverseT -= 0.1; P.keys.add('KeyS'); if (dh > 0) P.keys.add('KeyD'); else P.keys.add('KeyA'); }
      else {
        if (Math.abs(v.v) < 5.5) P.keys.add('KeyW'); else if (v.v > 7) P.keys.add('KeyS');
        if (dh > 0.1) P.keys.add('KeyA'); else if (dh < -0.1) P.keys.add('KeyD');
        stuckT = Math.abs(v.v) < 0.4 ? stuckT + 0.1 : 0;
        if (stuckT > 1.2) { reverseT = 0.9; stuckT = 0; }
      }
      pes.sim(0.1);
      maxStep = Math.max(maxStep, Math.abs(v.y - prevY)); prevY = v.y;
    }
  }
  P.keys.clear(); pes.sim(0.5);
  const endDist = Math.hypot(v.x + 110, v.z - 222);
  // Rest of the route to Pixel Park: sample ground height along the road
  // centrelines and assert continuity (no falls, no blocked level jumps).
  let routeStep = 0, prevG = null, routeStepAt = null;
  for (let i = 1; i < route.length; i++) {
    const [ax, az] = route[i - 1], [bx, bz] = route[i];
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 3);
    for (let k = 0; k <= n; k++) {
      const gx = ax + (bx - ax) * k / n, gz = az + (bz - az) * k / n;
      const g = pes.spatial.groundAt(gx, gz, pes.spatial.heightAt(gx, gz) + 1.0);
      if (prevG != null && Math.abs(g - prevG) > routeStep) { routeStep = Math.abs(g - prevG); routeStepAt = [Math.round(gx), Math.round(gz)]; }
      prevG = g;
    }
  }
  const lift = pes.props.userData.barrierLift ? 1 : 0; // no purposeless boom barrier at the gate
  const hv = pes.garage.spawn('hatch', 66, 7, 3.14);
  pes.seat(hv); // hand back seated in a hatchback
  const fobY = pes.spatial.groundAt(-598, -163, 999);
  const gateY = pes.spatial.groundAt(-221, 306, 999);
  return { endDist: Math.round(endDist), maxStep: +Math.max(maxStep, routeStep).toFixed(2), lift: +lift.toFixed(2),
    fobY: +fobY.toFixed(1), gateY: +gateY.toFixed(1), routeStepAt };
});
check(entrance.endDist < 25 && entrance.maxStep < 1.2 && entrance.lift === 0 && entrance.fobY > entrance.gateY + 3,
  `entrance drive continuous to campus (end ${entrance.endDist} m from target, max ground step ${entrance.maxStep} m, barrier present ${entrance.lift}, FOB deck y ${entrance.fobY}, step at ${entrance.routeStepAt})`);

// Parked life: a capped few instanced cars are alarmed (hazard overlay lamps flash in episodes)
// and a handful run hot (bonnet smoke). Force both episodes near a fake camera and assert the
// blink toggles both ways, the lamp instances actually scale up, smoke particles spawn, and the
// distance gate kills the blink from far away.
const parkedFx = await page.evaluate(() => {
  const pes = window.pes, G = pes.garage;
  const out = { alarmed: G.alarmed.length, smokers: G.smokers.length, lampCount: G.alarmLamps?.count ?? 0 };
  const r = G.alarmed.find(a => !a.taken), sm = G.smokers.find(a => !a.taken);
  if (!r || !sm) return { ...out, ok: false };
  const cam = { x: r.x + 9, z: r.z + 9 };
  const P = r.alarm.period;
  r.alarm.phase = ((0.05 - (G._fxT % P)) + P) % P; // episode starts now
  let sawOn = false, sawOff = false, lampScale = 0;
  for (let i = 0; i < 180; i++) {
    G.lod(cam, 1 / 60);
    if (r.alarm.blink) { sawOn = true; lampScale = Math.max(lampScale, G.alarmLamps.instanceMatrix.array[r.alarm.k * 4 * 16]); }
    else if (r.alarm.active) sawOff = true;
  }
  out.blink = sawOn && sawOff; out.lampScale = +lampScale.toFixed(2); out.active = r.alarm.active;
  G.lod({ x: r.x + 500, z: r.z + 500 }, 1 / 60);
  out.farOff = !r.alarm.blink && !r.alarm.active;
  const SP = sm.smoke.period;
  sm.smoke.phase = ((0.05 - (G._fxT % SP)) + SP) % SP;
  const camSm = { x: sm.x + 9, z: sm.z + 9 };
  let alive = 0;
  for (let i = 0; i < 180; i++) {
    G.lod(camSm, 1 / 60);
    alive = Math.max(alive, [...G.engineSmoke.life].filter(l => l > 0).length);
  }
  out.smokeAlive = alive; out.smokeActive = sm.smoke.active; out.smokeKey = sm.key; out.alarmKey = r.key;
  return out;
});
check(parkedFx.alarmed > 0 && parkedFx.alarmed <= 24 && parkedFx.smokers > 0 && parkedFx.smokers <= 4 &&
  parkedFx.lampCount === parkedFx.alarmed * 4 && parkedFx.blink && parkedFx.lampScale > 0.5 && parkedFx.farOff &&
  parkedFx.smokeActive && parkedFx.smokeAlive > 0,
  `parked cars blink and smoke in episodes (${parkedFx.alarmed} alarmed ${parkedFx.alarmKey}, ${parkedFx.smokers} hot ${parkedFx.smokeKey}, lamp scale ${parkedFx.lampScale}, ${parkedFx.smokeAlive} smoke puffs alive, far gate off=${parkedFx.farOff})`);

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

// Student traffic: a minimal handful riding/driving inside and outside, staying on
// their roads, moving, and braking for the player standing in the lane.
const studentTraffic = await page.evaluate(() => {
  const pes = window.pes, ST = pes.studentTraffic;
  const before = ST.agents.map(a => [a.x, a.z]);
  pes.sim(12);
  const moved = ST.agents.filter((a, i) => Math.hypot(a.x - before[i][0], a.z - before[i][1]) > 8).length;
  // On-road: centre within the carriageway of its own route road.
  const offRoad = ST.agents.filter(a => {
    let best = 1e9;
    for (let i = 1; i < a.road.pts.length; i++) {
      const p = a.road.pts[i - 1], q = a.road.pts[i], dx = q[0] - p[0], dz = q[1] - p[1];
      const t = Math.max(0, Math.min(1, ((a.x - p[0]) * dx + (a.z - p[1]) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, Math.hypot(a.x - p[0] - dx * t, a.z - p[1] - dz * t));
    }
    return best > a.road.w / 2 + 0.4;
  }).length;
  // Brake test: stand in a campus rider's lane ahead of them.
  const a = ST.agents.find(q => q.inside && !q.isCar) ?? ST.agents[0];
  a.state = 'run'; a.v = a.cruise;
  const pos = ST.at(a, a.s + a.dir * 11);
  pes.tp(pos.x, pos.z, 0);
  // It rolls up to 5.5 m, slower and slower: how long that takes depends on who else is in the lane.
  pes.simUntil(() => a.v < 0.6, 10);
  return { n: ST.agents.length, inside: ST.agents.filter(q => q.inside).length,
    bikes: ST.agents.filter(q => !q.isCar).length, cars: ST.agents.filter(q => q.isCar).length,
    pillion: ST.agents.filter(q => q.pillion).length, moved, offRoad,
    brakeV: +a.v.toFixed(2), gap: +Math.hypot(a.x - pes.player.pos.x, a.z - pes.player.pos.z).toFixed(1) };
});
check(studentTraffic.n >= 5 && studentTraffic.n <= 8 && studentTraffic.inside >= 2 && studentTraffic.bikes >= 3 &&
  studentTraffic.cars >= 2 && studentTraffic.moved >= 3 && studentTraffic.offRoad === 0 &&
  studentTraffic.brakeV < 1.2 && studentTraffic.gap > 3.5,
  `student traffic minimal and on-road (${studentTraffic.n} agents, ${studentTraffic.inside} inside, ${studentTraffic.bikes} bikes/${studentTraffic.cars} cars, ${studentTraffic.pillion} pillion, ${studentTraffic.moved} moved, ${studentTraffic.offRoad} off-road, brakes to ${studentTraffic.brakeV} m/s at ${studentTraffic.gap} m)`);

// Vendor queues shuffle forward: force one queue to advance, step it through, and assert the front
// student rotated to the back, everyone landed on their new slot, and nobody clipped each other
// or the vendor/counter on the way.
const queue = await page.evaluate(() => {
  const pes = window.pes, q = pes.crowd.queues.find(g => g.members.length >= 3) ?? pes.crowd.queues[0];
  if (!q) return { ok: false, why: 'no vendor queue' };
  pes.tp(q.vendor.x + q.dir.x * 6, q.vendor.z + q.dir.z * 6, Math.atan2(-q.dir.x, -q.dir.z));
  pes.frames(3, true);
  // Let any in-flight advance / reaction finish so the forced cycle starts from the slots.
  for (let t = 0; t < 25; t += 0.25) {
    const settled = !q.advancing && q.members.every((p, i) => !p.queueMove && !p.goto && !p.engaged && !p.down &&
      Math.hypot(p.x - q.slots[i].x, p.z - q.slots[i].z) < 0.3);
    if (settled) break;
    pes.sim(0.25);
  }
  const front0 = q.members[0], second0 = q.members[1];
  const start = new Map(q.members.map(p => [p, { x: p.x, z: p.z }]));
  q.timer = 0;
  let minPair = 9, minVendor = 9, shuffled = 0;
  for (let t = 0; t < 12; t += 0.1) {
    pes.sim(0.1);
    for (let i = 0; i < q.members.length; i++) {
      const p = q.members[i];
      minVendor = Math.min(minVendor, Math.hypot(p.x - q.vendor.x, p.z - q.vendor.z));
      for (let j = i + 1; j < q.members.length; j++)
        minPair = Math.min(minPair, Math.hypot(p.x - q.members[j].x, p.z - q.members[j].z));
    }
    if (!q.advancing && t > 1) break;
  }
  q.members.forEach(p => { const s = start.get(p); if (Math.hypot(p.x - s.x, p.z - s.z) > 0.3) shuffled++; });
  const slotErr = Math.max(...q.members.map((p, i) => Math.hypot(p.x - q.slots[i].x, p.z - q.slots[i].z)));
  return { place: q.place, n: q.members.length, rotated: q.members[0] === second0 && q.members[q.members.length - 1] === front0,
    shuffled, slotErr: +slotErr.toFixed(2), minPair: +minPair.toFixed(2), minVendor: +minVendor.toFixed(2), advancing: q.advancing };
});
check(queue.rotated && queue.shuffled === queue.n && queue.slotErr < 0.25 && queue.minPair > 0.45 && queue.minVendor > 1.2 && !queue.advancing,
  `vendor queue shuffles forward (${queue.place}, ${queue.shuffled}/${queue.n} moved, slot err ${queue.slotErr} m, closest pair ${queue.minPair} m, counter clearance ${queue.minVendor} m)`);

// NPC routing: the heap Dijkstra must match the old sort-and-shift algorithm exactly — same
// path (insertion-order tie-break), same nulls — over random pairs, same-node goals and a
// temporarily severed node (unreachable), restored exactly afterwards.
const routing = await page.evaluate(() => {
  const c = window.pes.crowd, adj = c.adj, N = c.nodes.length;
  const oldRoute = (from, goal) => {
    const dist = new Map([[from, 0]]), prev = new Map(), open = [[0, from]];
    while (open.length) {
      open.sort((a, b) => a[0] - b[0]); const [d, u] = open.shift();
      if (u === goal) break; if (d > (dist.get(u) ?? Infinity)) continue;
      for (const [v, w] of adj[u]) { const nd = d + w; if (nd < (dist.get(v) ?? Infinity)) { dist.set(v, nd); prev.set(v, u); open.push([nd, v]); } }
      if (open.length > 4000) break;
    }
    if (!prev.has(goal)) return null;
    const path = [goal]; let u = goal; while (prev.has(u)) { u = prev.get(u); path.unshift(u); }
    return path;
  };
  const cost = p => { let s = 0; for (let i = 1; i < p.length; i++) s += adj[p[i - 1]].find(e => e[0] === p[i])[1]; return s; };
  let seed = 987654321; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let pairs = 0, nulls = 0, mismatch = 0, maxCost = 0;
  const trial = (from, goal) => {
    pairs++;
    const a = oldRoute(from, goal), b = c.route(from, goal);
    if ((a === null) !== (b === null)) { mismatch++; return; }
    if (!a) { nulls++; return; }
    if (a.length !== b.length || a.some((n, i) => n !== b[i]) || Math.abs(cost(a) - cost(b)) > 1e-9) mismatch++;
    maxCost = Math.max(maxCost, cost(b));
  };
  for (let i = 0; i < 400; i++) trial((rnd() * N) | 0, (rnd() * N) | 0);
  for (let i = 0; i < 20; i++) { const n = (rnd() * N) | 0; trial(n, n); } // goal === from: null
  const iso = (rnd() * N) | 0, own = adj[iso], saved = [];
  for (const [v] of own) { const i = adj[v].findIndex(e => e[0] === iso); saved.push([v, i, adj[v][i]]); }
  adj[iso] = [];
  for (const [v, i] of saved) adj[v].splice(i, 1);
  trial((iso + 1) % N, iso); trial(iso, (iso + 1) % N); // unreachable both ways: null
  adj[iso] = own;
  for (const [v, i, e] of saved) adj[v].splice(i, 0, e);
  trial((iso + 1) % N, iso); // restored graph routes again
  return { pairs, nulls, mismatch, nodes: N, maxCost: Math.round(maxCost) };
});
check(routing.mismatch === 0 && routing.nulls >= 22,
  `heap routing matches old Dijkstra (${routing.pairs} pairs on ${routing.nodes} nodes, ${routing.nulls} nulls, longest ${routing.maxCost} m, ${routing.mismatch} mismatches)`);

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
  // Stage the wave-back audience (see qwaveProbe): spawn occupancy is hour-dependent.
  const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw);
  const staged = pes.crowd.list.filter(n => !n.down && !n.vendor && !n.queue).slice(0, 8);
  staged.forEach((n, i) => {
    const ahead = 3 + (i % 4) * 1.6, side = (i < 4 ? -1 : 1) * (0.8 + (i % 4) * 0.5);
    n.x = P.pos.x + fx * ahead - fz * side; n.z = P.pos.z + fz * ahead + fx * side;
    n.y = pes.crowd.groundAt(n.x, n.z, P.pos.y + 1);
    n.asleep = false; n.wait = Math.max(n.wait || 0, 2); n.waveT = 0;
    n.facing = Math.atan2(P.pos.x - n.x, P.pos.z - n.z);
  });
  pes.sim(0.3);
  key('KeyQ'); pes.sim(0.2); out.wave = P.waveT > 0;
  out.back = staged.filter(n => n.waveT > 0).length;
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
await checkPanelButtons(page);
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
  pes.tp(47.5, -58.5, 2.4); pes.seat();
  const st = P.student;
  const sh = st.joint('shoulderL'), el = st.joint('elbowL'), pa = st.joint('palmL');
  const out = { err: +(P.gripError ?? 9).toFixed(3), elbowBelow: +(sh.y - el.y).toFixed(2),
    palmOff: pa && P.gripTargets ? +pa.distanceTo(P.gripTargets[0]).toFixed(3) : 9, bike: P.vehicle?.key };
  return out;
});
check(grip.err < 0.07 && grip.palmOff < 0.07 && grip.elbowBelow > 0.05,
  `rider hands grip the bars, elbows down (${grip.bike}, err ${grip.err} m, palm ${grip.palmOff} m off the grip, elbow ${grip.elbowBelow} m below shoulder)`);

// Camera stability at speed: with a jittery frame rate the follow lag must stay put
// (frame-rate-dependent smoothing pumped the camera and read as screen shake).
const jitter = await page.evaluate(() => {
  const pes = window.pes, P = pes.player;
  const v = pes.garage.spawn('duke', -20, 220, Math.PI);
  P.enabled = true; P.view = 'third'; P.dist = 6; P.distNow = 6.72; P.shake = 0;
  pes.seat(v);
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
  pes.tp(47.5, -58.5, 2.4); pes.seat(); // hand back mounted, as the pillion probe expects
  return out;
});
check(jitter.jitter.sd < 0.08 && Math.abs(jitter.jitter.mean - jitter.const60.mean) < 0.15,
  `camera lag steady under frame-rate jitter (residual sd ${jitter.jitter.sd} m, mean shift ${Math.abs(jitter.jitter.mean - jitter.const60.mean).toFixed(3)} m)`);

// Follower rides pillion, moves with the bike, gets off and resumes following.
await checkPillion(page, false);

// Fuel, end to end as a player does it: ride/drive in, stop, press F (the real key
// path — F used to also dismount, so the panel opened on a riderless bike and
// fuelling silently did nothing), pick ₹300 in the panel, gauge climbs, cash drops.
const fuel = await page.evaluate(() => {
  const pes = window.pes, P = pes.player, G = pes.gameplay;
  const out = {};
  for (const [key, st] of [['duke', G.fuel.stations[0]], ['sedan', G.fuel.stations[1] ?? G.fuel.stations[0]]]) {
    const v = pes.garage.spawn(key, st.x + 5, st.z + 3, 0);
    pes.seat(v);
    v.vx = 0; v.vz = 0; v.fuel = 0.2; G.state.cash = 2000;
    const cash0 = G.state.cash, fuel0 = v.fuel;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' }));
    const stillMounted = !!P.vehicle;
    const btn = document.querySelector('.gp-panel [data-fuel="300"]');
    const panelOpen = !!btn && !document.querySelector('.gp-panel').hidden;
    btn?.click();
    pes.sim(4); // timed fill
    out[key] = { station: st.name, stillMounted, panelOpen,
      fuel: +v.fuel.toFixed(2), gained: +(v.fuel - fuel0).toFixed(2), spent: cash0 - G.state.cash };
    P.dismount(); pes.sim(0.3);
  }
  return out;
});

// Ninja-hands regression: palms stay on grips AND elbows stay down/forward
// through a speed sweep with steering pulses both ways (the old CCD+pole
// alternation flared elbows back/above shoulder when banked at speed).
const gripSpeed = await page.evaluate(() => {
  const pes = window.pes, P = pes.player;
  const v = pes.garage.spawn('duke', -288, 290, -0.65);
  pes.seat(v);
  let maxErr = 0, maxBack = -9, minBelow = 9, maxKmh = 0;
  const phases = [[['KeyW', 'ShiftLeft'], 6], [['KeyW', 'KeyA'], 0.5], [['KeyW'], 1.5],
    [['KeyW', 'KeyD'], 0.5], [['KeyW', 'ShiftLeft'], 3]];
  for (const [keys, secs] of phases) {
    for (let i = 0; i < secs * 20; i++) {
      P.keys.clear(); keys.forEach(k => P.keys.add(k));
      pes.sim(0.05);
      if (!P.vehicle) break;
      maxErr = Math.max(maxErr, P.gripError ?? 9);
      maxKmh = Math.max(maxKmh, Math.abs(v.v) * 3.6);
      const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
      for (const side of ['L', 'R']) {
        const sh = P.student.joint('shoulder' + side), el = P.student.joint('elbow' + side);
        maxBack = Math.max(maxBack, -((el.x - sh.x) * fx + (el.z - sh.z) * fz));
        minBelow = Math.min(minBelow, sh.y - el.y);
      }
    }
  }
  P.keys.clear();
  const mounted = !!P.vehicle;
  if (mounted) P.dismount();
  pes.sim(0.3);
  return { maxErr: +maxErr.toFixed(3), maxBack: +maxBack.toFixed(2), minBelow: +minBelow.toFixed(2),
    kmh: Math.round(maxKmh), mounted };
});
check(gripSpeed.mounted && gripSpeed.kmh > 45 && gripSpeed.maxErr < 0.05 && gripSpeed.maxBack < 0.18 && gripSpeed.minBelow > 0.03,
  `ninja hands stay fixed at speed (${gripSpeed.kmh} km/h, palm-grip err ${gripSpeed.maxErr} m, elbow back ${gripSpeed.maxBack} m, elbow below shoulder ${gripSpeed.minBelow} m)`);

// Night: streetlight coverage along the entrance route + headlight strength.
const nightLight = await page.evaluate(() => {
  const pes = window.pes;
  const lamps = pes.props.userData.lamps ?? [];
  const route = [[-238, 322], [-190, 278], [-110, 222], [-88, 202], [-97, 158], [-56, 44], [30, 60]];
  let maxGap = 0, run = 0;
  for (let i = 1; i < route.length; i++) {
    const [ax, az] = route[i - 1], [bx, bz] = route[i];
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 4);
    for (let k = 0; k <= n; k++) {
      const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n;
      const lit = lamps.some(e => Math.hypot(e[0] - x, e[2] - z) < 24);
      run = lit ? 0 : run + 4;
      maxGap = Math.max(maxGap, run);
    }
  }
  // Halos/pool lights read userData.lamps; those coords must be the cleared
  // pole positions (placements), not the baked entries clear() nudged away
  // from (all 619 EC lamps moved, mean 2.15 m, when this was wrong).
  const placed = (pes.props.userData.placements ?? []).filter(p => p.kind === 'lamp');
  let lampOff = 0;
  for (let i = 0; i < Math.min(lamps.length, placed.length); i++)
    lampOff = Math.max(lampOff, Math.hypot(lamps[i][0] - placed[i].x, lamps[i][2] - placed[i].z));
  pes.time(21.5);
  const v = pes.garage.spawn('duke', -200, 270, 2.4);
  pes.player.mount(pes.garage.take({ live: v }));
  v.lightsOn = true;
  pes.frames(30);
  const beam = pes.headlight.intensity, dist = pes.headlight.distance;
  pes.player.dismount(); pes.time(12); pes.frames(5);
  return { lamps: lamps.length, maxGap, beam: Math.round(beam), dist, lampOff: +lampOff.toFixed(3) };
});
check(nightLight.lamps > 300 && nightLight.maxGap <= 24 && nightLight.beam > 60 && nightLight.dist >= 90 && nightLight.lampOff < 0.01,
  `night lighting navigable (${nightLight.lamps} street lights, max unlit gap ${nightLight.maxGap} m on entrance route, bike beam ${nightLight.beam} over ${nightLight.dist} m, halo-pole offset ${nightLight.lampOff} m)`);

check(fuel.duke.stillMounted && fuel.duke.panelOpen && fuel.duke.gained > 0.15 && fuel.duke.spent > 250 &&
  fuel.sedan.stillMounted && fuel.sedan.panelOpen && fuel.sedan.gained > 0.04 && fuel.sedan.spent > 250,
  `F refuels bike at ${fuel.duke.station} (tank ${fuel.duke.fuel}, spent ₹${fuel.duke.spent}) and car at ${fuel.sedan.station} (tank ${fuel.sedan.fuel}, spent ₹${fuel.sedan.spent}), rider stays mounted`);

// Metro expansion: four real stations built (Hosa Road -> Infosys Foundation),
// trains stop at all of them in order, and the player can ride the full built
// stretch and alight at the far end. The other 12 Yellow Line stations are
// destination-board/route-map real only (too far to fake honestly).
const metro = await page.evaluate(() => {
  const pes = window.pes, M = pes.metro, P = pes.player;
  const names = M.stations.map(st => st.info.name);
  const stops0 = M.trains[0].stops.map(q => q.st.info.name);
  const stops1 = M.trains[1].stops.map(q => q.st.info.name);
  // Board at Hosa Road: put a dwelling train there and stand on its platform.
  const hosa = M.stations[0], infosys = M.stations[M.stations.length - 1];
  const t = M.trains[0];
  t.s = t.stops[0].s + 64; t.v = 0; t.state = 'dwell'; t.dwell = 30; t.doorOpen = 1; t.nextStop = 0;
  const [wx, wz] = hosa.toWorld(0, -5.6);
  // Platform side must match the train's track side; try both.
  pes.teleport(wx, wz, hosa.platY + 0.6); pes.sim(0.2);
  const press = () => { M.action(P)?.act(); return !!M.riding; }; // F, then: is the player on the train?
  let boarded = press();
  if (!boarded) {
    const [ax, az] = hosa.toWorld(0, 5.6);
    pes.teleport(ax, az, hosa.platY + 0.6); pes.sim(0.2);
    boarded = press();
  }
  // Fast-forward the same train to the Infosys approach, then ride in for real.
  t.state = 'run'; t.dwell = 0; t.doorOpen = 0; t.nextStop = t.stops.length - 1;
  t.s = t.stops[t.nextStop].s - 130; t.v = 14;
  const early = press() && M.action(P).label; // between stations F keeps you on board, and the touch button is off
  for (let i = 0; i < 45 && !(t.state === 'dwell' && t.doorOpen > 0.6); i++) pes.sim(1);
  const arrived = t.state === 'dwell';
  const alighted = !press();
  return { names, stops0, stops1, boarded, early, arrived, alighted,
    psd: !!infosys.psd, skywalk: !!infosys.skywalk,
    distToInfosys: Math.round(Math.hypot(P.pos.x - infosys.cx, P.pos.z - infosys.cz)),
    trackKm: +(M.trains[0].tr.len / 1000).toFixed(2), door: +t.doorOpen.toFixed(2), state: t.state, riding: !!M.riding, ts: Math.round(t.s), tv: +t.v.toFixed(2), stopS: Math.round(t.stops[t.nextStop]?.s ?? -1), nextStop: t.nextStop };
});
check(metro.names.join('|') === 'Hosa Road|Beratena Agrahara|Electronic City|Infosys Foundation Konappana Agrahara' &&
  metro.stops0.length === 4 && metro.stops1.length === 4 && metro.boarded && metro.early === '' && metro.arrived && metro.alighted &&
  metro.psd && metro.skywalk && metro.distToInfosys < 80 && !metro.riding,
  `Yellow Line built Hosa Road -> Infosys Foundation (${metro.names.length} of 16 stations, ${metro.trackKm} km track, PSD+skywalk at Infosys, boarded ${metro.boarded} arrived ${metro.arrived} alighted ${metro.alighted} door ${metro.door} state ${metro.state} riding ${metro.riding} s ${metro.ts}/${metro.stopS} v ${metro.tv} next ${metro.nextStop}, ${metro.distToInfosys} m from station centre)`);

// Per-panel damage: scripted impacts into each face dent only that panel, the steering pull follows
// the bent side, repeat hits deepen, repair clears every panel, and saves round-trip the dents while
// an old save without panel data still loads with its global damage.
const dent = await page.evaluate(() => {
  const pes = window.pes, G = pes.gameplay;
  const v = pes.garage.spawn('sedan', 30, 220, 0, '#7b1f24');
  const hl = v.m.len / 2, hw = v.m.width / 2;
  const hit = (panel, x, z) => {
    v.repair(); v._clock += 1;
    v.applyImpact(11, { x, z });
    const others = Object.entries(v.panels).filter(([p, a]) => p !== panel && a > 0).length;
    return { amt: +v.panels[panel].toFixed(2), others, pull: +v.damagePull.toFixed(2),
      patch: !!(v._dentMesh?.visible && v._dentMesh.geometry.attributes.position.count > 0),
      displaced: (() => { // body vertices near the dent actually moved inward from authored
        const pos = v.body.geometry.attributes.position.array, base = v._bodyBase.pos;
        let mx = 0; for (let i = 0; i < pos.length; i++) mx = Math.max(mx, Math.abs(pos[i] - base[i]));
        return +mx.toFixed(3);
      })() };
  };
  const sides = {
    front: hit('front', 0, hl), rear: hit('rear', 0, -hl),
    left: hit('left', hw, 0), right: hit('right', -hw, 0),
  };
  // Repeat hits on the same panel deepen it; a hit elsewhere starts its own dent.
  v.repair(); v._clock += 1; v.applyImpact(9, { x: hw, z: 0 });
  const first = v.panels.left;
  v._clock += 1; v.applyImpact(9, { x: hw, z: 0.2 });
  const deepened = v.panels.left, dentsAfterRepeat = v.dents.length;
  v._clock += 1; v.applyImpact(9, { x: 0, z: hl });
  const twoPanels = v.dents.length === 2 && v.panels.front > 0 && v.panels.left === deepened;
  v.repair();
  const repaired = v.damage === 0 && v.damagePull === 0 && v.dents.length === 0 &&
    Object.values(v.panels).every(a => a === 0) && !v._dentMesh.visible;
  // Bus flank and bike side dent too (procedural / two-wheeler geometry).
  const bus = pes.garage.spawn('bus', 44, 220, 0);
  bus.applyImpact(16, { x: 1.27, z: 1.5 });
  const duke = pes.garage.spawn('duke', 22, 220, 0);
  duke.applyImpact(9, { x: 0.21, z: 0 });
  // Old save (no panels field): loads, keeps global damage, invents no dents.
  const snap = G.saves.snapshot();
  snap.vehicle = { key: 'sedan', color: '#7b1f24', x: 30, z: 214, heading: 0, fuel: 0.8, damage: 0.6, riding: false };
  const oldOk = G.saves.apply(snap);
  const oldCar = pes.garage.live.at(-1);
  const legacy = { ok: oldOk, damage: oldCar.damage, dents: oldCar.dents.length };
  // New save: dent the loaded car, snapshot, reload, dents survive.
  oldCar._clock += 1; oldCar.applyImpact(10, { x: hw, z: 0 });
  const snap2 = G.saves.snapshot();
  const savedPanels = snap2.vehicle?.panels;
  G.saves.apply(snap2);
  const reloaded = pes.garage.live.at(-1);
  return { sides, first: +first.toFixed(2), deepened: +deepened.toFixed(2), dentsAfterRepeat, twoPanels, repaired,
    bus: +bus.panels.left.toFixed(2), duke: +duke.panels.left.toFixed(2), legacy,
    savedPanels, reloadedLeft: +reloaded.panels.left.toFixed(2), reloadedPull: +reloaded.damagePull.toFixed(2) };
});
check(Object.values(dent.sides).every(s => s.amt > 0.4 && s.others === 0 && s.patch && s.displaced > 0.03) &&
  Math.abs(dent.sides.front.pull) < 0.05 && dent.sides.left.pull < -0.5 && dent.sides.right.pull > 0.5 &&
  dent.deepened > dent.first && dent.dentsAfterRepeat === 1 && dent.twoPanels && dent.repaired &&
  dent.bus > 0.2 && dent.duke > 0.3 &&
  dent.legacy.ok && dent.legacy.damage === 0.6 && dent.legacy.dents === 0 &&
  dent.savedPanels?.length === 1 && dent.reloadedLeft > 0.4 && dent.reloadedPull < -0.5,
  `per-panel dents (front ${dent.sides.front.amt}/rear ${dent.sides.rear.amt}/left ${dent.sides.left.amt}/right ${dent.sides.right.amt}, pull L ${dent.sides.left.pull} R ${dent.sides.right.pull}, repeat ${dent.first}->${dent.deepened}, bus ${dent.bus}, duke ${dent.duke}, legacy save dmg ${dent.legacy.damage}, reloaded left ${dent.reloadedLeft})`);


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
// Close page 1 first: its idle WebGL context + scene starve page 2's boot under
// SwiftShader (ready timed out at 600 s in the full suite; the tail subset, with a
// light page 1, booted fine). localStorage lives on the context, so the save survives.
await page.close();
const page2 = await newPage();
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
console.log(JSON.stringify(await page2.evaluate(() => window.pes.stats())));

await checkSutta(page2);
await page2.close();
await checkRingRoad();

const realErrors = errors.filter(e => !e.includes('ERR_TUNNEL_CONNECTION_FAILED'));
check(realErrors.length === 0, `no console errors${realErrors.length ? ': ' + realErrors.slice(0, 3).join(' | ') : ''}`);

await browser.close();
await (useDist ? server.httpServer.close() : server.close());
process.exit(fails.length ? 1 : 0);

