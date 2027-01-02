// Handling checks without a browser: the game's own Garage and Vehicle stepping on flat ground with one wall at
// z = 120, driven by the same input the keyboard and gamepad produce (see src/physics/handling.js).
// Usage: node tools/handling-test.mjs   (exits 1 if any check fails)
import { Garage, Vehicle, MODELS, MODEL_KEYS, tidyParking, footprintsOverlap, modelGeometry, hullPrisms } from '../src/vehicles.js';
import { steerLockFor, indicatorStep, gearTops } from '../src/physics/handling.js';
import { enginePulseHz, hornTones } from '../src/audio.js';
import { mouseCaptured, setMouseCapture, captureDelta } from '../src/capture.js';
import { makeAdaptive, stepAdaptive } from '../src/adaptive.js';
import { loadAround } from '../src/world/stream.js';
import { sunDirection } from '../src/sky.js';
import { StudentTraffic, Traffic } from '../src/world/traffic.js';
import { Crowd } from '../src/npc.js';
import { createSocial } from '../src/social.js';
import { createMissions } from '../src/missions.js';
import { createMuse } from '../src/muse.js';
import { createAnimals } from '../src/animals.js';
import { createLife, calendarFor } from '../src/life.js';
import { createStreet } from '../src/street.js';
import { createGhost, CHAPTERS as GHOST_CHAPTERS } from '../src/ghost.js';
import * as ghostMod from '../src/ghost.js';
import { createStory } from '../src/story.js';
import { createLake } from '../src/lake.js';
import { roadClearance } from '../src/world/placement.js';
import { CLAIMS, HANGOUTS, OWNERS, blockedBy, busyWorld, outbid } from '../src/interplay.js';
import { fkey } from '../src/fkey.js';
import { CIRCUIT } from '../src/race-circuit.js';
import { placePoint, stallsSoFar } from '../src/world/spot.js';
import { insideOutline } from '../src/world/outline.js';
import fs from 'node:fs';
import * as THREE from 'three';
import * as modelsMod from '../src/models.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
const wall = { x0: -50, x1: 50, z0: 120, z1: 121 };
const spatial = {
  groundAt: () => 0, slopeAt: () => null, gripAt: () => 1,
  cw: { add: () => ({}), remove() {} },
  collide(pos, r, y0, y1, id, N) {
    const cz = Math.min(Math.max(pos.z, wall.z0), wall.z1), cx = Math.min(Math.max(pos.x, wall.x0), wall.x1);
    const dx = pos.x - cx, dz = pos.z - cz, d = Math.hypot(dx, dz);
    if (d >= r) return 0;
    const pen = r - d, nx = d ? dx / d : 0, nz = d ? dz / d : -1;
    pos.x += nx * pen; pos.z += nz * pen; return pen;
  },
};
const g = new Garage(new THREE.Scene(), { vehicles: [] }, spatial);
const make = (key, z = 0, h = 0) => { const v = new Vehicle(key, '#c33', 0, z, h, 0); v.id = key; v.ridden = true; v.grounded = true; g.live.push(v); return v; };
const go = (v, secs, inp, probe) => { for (let t = 0; t < secs; t += 1 / 60) { g.drive(v, 1 / 60, typeof inp === 'function' ? inp(t) : inp); probe?.(v, t); if (v.crash) return v.crashWhy; } return null; };
const out = [];
const ok = (name, pass, info) => { out.push(`${pass ? 'PASS' : 'FAIL'} ${name} ${info}`); };
/** Run `fn` with the clock stopped at `ms`, for new Date() and Date.now() alike. */
const clockAt = (ms, fn) => {
  const RealDate = Date;
  globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [ms])); } static now() { return ms; } };
  try { return fn(); } finally { globalThis.Date = RealDate; }
};
const keys = Object.keys(MODELS);
// 1 every model drives forward without NaN and reaches a sane speed
for (const k of keys) { const v = make(k, -400); const why = go(v, 6, { thr: 1 }); ok(`drive ${k}`, Number.isFinite(v.x + v.z) && v.v > 3 && !why, `${(v.v * 3.6).toFixed(0)} km/h ${why ?? ''}`); }
// 2 bike leans right on D
{ const v = make('duke', -400); go(v, 4, { thr: 1, boost: true }); go(v, 0.6, { thr: 0.5, steer: 1 }); ok('bike leans right', v.lean > 0.15, `lean ${v.lean.toFixed(2)}`); }
// 3 wheelie lifts and holds, stoppie lifts and drops
{ const v = make('duke', -400); go(v, 1.2, { thr: 0.35 }); let mx = 0; const why = go(v, 2, { thr: 1, lean: -1 }, v => (mx = Math.max(mx, v.wh))); ok('wheelie', mx > 0.2 && !why, `max ${mx.toFixed(2)} ${why ?? ''}`); }
{ const v = make('duke', -400); go(v, 4, { thr: 1 }); let mn = 0; const why = go(v, 8, { brk: 1, lean: 1 }, v => (mn = Math.min(mn, v.wh))); ok('stoppie', mn < -0.12 && !why && Math.abs(v.wh) < 0.05, `min ${mn.toFixed(2)} end ${v.wh.toFixed(2)} ${why ?? ''}`); }
{ const v = make('duke', -400); go(v, 4, { thr: 1 }); let mn = 0; go(v, 4, { brk: 1 }, v => (mn = Math.min(mn, v.wh))); ok('plain brake no stoppie', mn > -0.03 && v.v < 0.5, `min ${mn.toFixed(2)} v ${v.v.toFixed(2)}`); }
// 4 car into the wall at speed crashes / stops; car handbrake turn
{ const v = make('hatch', 0); let mi = 0; go(v, 9, { thr: 1 }, v => (mi = Math.max(mi, v.impact))); ok('car stops at wall', v.z < 121 && Math.abs(v.v) < 3, `z ${v.z.toFixed(1)} v ${v.v.toFixed(1)} impact ${mi.toFixed(2)}`); }
{ const v = make('hatch', -400); go(v, 4, { thr: 1 }); const h0 = v.heading; go(v, 1, { steer: 1, rear: 1 }); const dh = v.heading - h0; ok('handbrake turn', dh < -0.8, `dh ${dh.toFixed(2)}`); }
{ const v = make('hatch', -400); go(v, 2, { brk: 1 }); ok('reverse from stop', v.v < -1 && v.gear < 0, `v ${v.v.toFixed(1)} gear ${v.gear}`); }
{ const v = make('suv', -400); go(v, 8, { thr: 1 }); ok('gears shift', v.gear >= 3, `gear ${v.gear} rpm ${v.rpm | 0}`); }
// 5 bike crash into wall
{ const v = make('duke', 0); let mi = 0; const why = go(v, 9, { thr: 1 }, v => (mi = Math.max(mi, v.impact))); ok('bike crash at wall', !!why, `${why} z ${v.z.toFixed(1)} impact ${mi.toFixed(2)}`); }
// 6 speed-sensitive steering lock: full lock to park, a few degrees at speed
{ const m = MODELS.hatch, park = steerLockFor(m, 1), town = steerLockFor(m, 12), fast = steerLockFor(m, 32);
  ok('steer lock speed-sensitive', park > 0.6 && park > town && town > fast && fast < 0.16, `park ${park.toFixed(2)} town ${town.toFixed(2)} fast ${fast.toFixed(2)}`);
  ok('model keys exported', MODEL_KEYS.length === keys.length && MODEL_KEYS.includes('bus'), `${MODEL_KEYS.length} keys`);
  const bb = modelGeometry('bus').all; bb.computeBoundingBox();
  ok('bus mirrors folded in', bb.boundingBox.max.x < 1.5, `max x ${bb.boundingBox.max.x.toFixed(2)}`);
  ok('anchors present', MODELS.hatch.hood?.length === 3 && MODELS.bus.roofY > 3 && MODELS.duke.seat.length === 3, `hood ${MODELS.hatch.hood} roofY ${MODELS.bus.roofY}`);
}
// 7 handbrake drift: slide angle + screech, then a drift stunt event on recovery
{ const v = make('hatch', -400); go(v, 4, { thr: 1 });
  let mx = 0, scr = 0;
  go(v, 0.9, { steer: 1, rear: 1 }, v => { mx = Math.max(mx, Math.abs(v.driftAngle)); scr = Math.max(scr, v.screech); });
  go(v, 2, { thr: 0.4, steer: -0.5 });
  const ev = v.events.find(e => e.type === 'drift');
  ok('handbrake drift + event', mx > 0.25 && scr > 0.4 && !!ev, `angle ${mx.toFixed(2)} screech ${scr.toFixed(2)} event ${ev ? ev.value.toFixed(2) + 's' : 'none'}`);
}
// 8 damage accumulates past a threshold, repair resets; wall hit records lastImpact
{ const v = make('hatch', 60); go(v, 6, { thr: 1 });
  const hurt = v.damage;
  ok('damage from wall', hurt > 0.05 && v.lastImpact.speed > 3, `damage ${hurt.toFixed(2)} impact ${v.lastImpact.speed.toFixed(1)} m/s`);
  v.repair();
  ok('repair resets', v.damage === 0 && v.damagePull === 0, `damage ${v.damage}`);
  const slow = make('sedan', -400); slow.applyImpact(2);
  ok('gentle tap no damage', slow.damage === 0, `damage ${slow.damage}`);
}
// 9 indicator auto-cancel after turning the signalled way; hazard blinks both
{ const v = make('hatch', -400); v.setIndicator(1);
  for (let i = 0; i < 40; i++) indicatorStep(v, 1 / 60, -0.02); // heading falls turning right
  ok('indicator auto-cancels', v.indicator === 0, `indicator ${v.indicator}`);
  v.toggleHazard(); let lit = 0;
  for (let i = 0; i < 60; i++) if (indicatorStep(v, 1 / 60, 0)) lit++;
  ok('hazard blinks', v.hazard && lit > 10 && lit < 50, `lit ${lit}/60`);
}
// 10 parking audit: duplicates dropped, overlaps nudged clear, no two footprints intersect
{ const list = [
    { m: 'bus', x: 0, z: 0, h: 0 }, { m: 'bus', x: 2.2, z: 0, h: 0 }, // mirrors would clip
    { m: 'hatch', x: 20, z: 0, h: 0, c: '#fff' }, { m: 'hatch', x: 20, z: 0, h: 0, c: '#fff' },
    { m: 'hatch', x: 21, z: 0, h: 0, c: '#fff' },
  ];
  const kept = tidyParking(list);
  let clash = false;
  for (let i = 0; i < kept.length; i++) for (let j = i + 1; j < kept.length; j++) if (footprintsOverlap(kept[i], kept[j])) clash = true;
  ok('parking audit no overlaps', !clash && kept.length >= 3, `kept ${kept.length}/${list.length} clash ${clash}`);
  // Blocked spots (tree trunk through hull / inside building): tidy must nudge
  // clear of the obstacle, not just clear of other vehicles (run 15: EC buses
  // and the featured nascar parked dead-centre on trees, RR bike in a hostel).
  const tree = { x: 40, z: 0 };
  const blocked = v => { const M = MODELS[v.m], s = Math.sin(v.h ?? 0), c = Math.cos(v.h ?? 0);
    const dx = tree.x - v.x, dz = tree.z - v.z;
    return Math.abs(dx * c - dz * s) < M.width / 2 + 0.3 && Math.abs(dx * s + dz * c) < M.len / 2 + 0.3; };
  const kept2 = tidyParking([{ m: 'nascar', x: 40, z: 0, h: 1.2, c: '#fff' }, { m: 'bus', x: 40, z: 20, h: 0 }], blocked);
  ok('parking audit blocked spots nudged clear', kept2.length === 2 && !kept2.some(blocked),
    `kept ${kept2.length} at ${kept2.map(v => `${v.m}@${v.x.toFixed(1)},${v.z.toFixed(1)}`).join(' ')}`);
}
// 11 spawn finds a clear spot, repaint works, blob shadow survives park/take
{ const a = g.spawn('hatch', 0, -600, 0, '#123456');
  const b = g.spawn('hatch', 0, -600, 0);
  ok('spawn clear spot', !!a && !!b && !footprintsOverlap(a, b), `a ${a?.x},${a?.z} b ${b?.x.toFixed(1)},${b?.z.toFixed(1)}`);
  ok('spawn unknown model null', g.spawn('tank', 0, -600, 0) === null, '');
  g.setColor(a, '#ff0000');
  ok('repaint', a.color.getHexString() === 'ff0000', `#${a.color.getHexString()}`);
  ok('blob on parked spawn', a.blob.visible === true, `visible ${a.blob.visible}`);
  g.take({ live: a }); g.park(a);
  ok('blob restored on re-park', a.blob.visible === true, `visible ${a.blob.visible}`);
}
// 12 suspension settles; air time and wheelie stunt events
{ const v = make('hatch', -400); v.comp = 0.05; v.pitch = 0.09; v.roll = -0.07;
  go(v, 1.6, {});
  ok('suspension settles', Math.abs(v.comp) < 0.006 && Math.abs(v.pitch) < 0.02 && Math.abs(v.roll) < 0.02,
    `comp ${v.comp.toFixed(3)} pitch ${v.pitch.toFixed(3)} roll ${v.roll.toFixed(3)}`);
}
{ const v = make('hatch', -400); v.y = 3; v.grounded = false; v.vy = 0; v.vx = 8;
  go(v, 1.6, { thr: 0.3 });
  const ev = v.events.find(e => e.type === 'air');
  ok('air time event', !!ev && ev.value > 0.6, `air ${ev ? ev.value.toFixed(2) + 's' : 'none'} last ${v.lastAirTime.toFixed(2)}`);
}
{ const v = make('duke', -400); go(v, 1.2, { thr: 0.35 }); go(v, 2.4, { thr: 1, lean: -1 }); go(v, 1.5, { thr: 0.3 });
  const ev = v.events.find(e => e.type === 'wheelie');
  ok('wheelie event', !!ev, `wheelie ${ev ? ev.value.toFixed(2) + 's' : 'none'}`);
}
// 13 lights cone at night, door swings on doorT, front wheels steer per side
{ const v = make('hatch', -400);
  v.night = 1; v.setLights(true);
  ok('headlight cone at night', v.cone.visible && v.cone.material.opacity > 0.05, `opacity ${v.cone.material.opacity.toFixed(2)}`);
  v.doorT = 1; v.sync();
  ok('door opens', v.door.visible && v.door.rotation.y > 0.8, `rot ${v.door.rotation.y.toFixed(2)}`);
  v.steer = 0.4; v.sync();
  ok('front wheels steer', v.wheelL.pivot.rotation.y < -0.3 && v.wheelR.pivot.rotation.y < -0.3 &&
    Math.abs(v.wheelR.pivot.rotation.y) > Math.abs(v.wheelL.pivot.rotation.y),
    `L ${v.wheelL.pivot.rotation.y.toFixed(2)} R ${v.wheelR.pivot.rotation.y.toFixed(2)}`);
}
// 14 pitch epsilon band + creative clamp: a residual wh in (0, 0.002] after hard acceleration
// used to block the stoppie branch forever (superbikes normal, every bike in creative braked
// flat), and a Shift-held creative wheelie somersaulted past 4.6 rad with the crash suppressed.
{ const v = make('panigale', -400); go(v, 4, { thr: 1 }); let mn = 0;
  const why = go(v, 4, { brk: 1, lean: 1 }, x => (mn = Math.min(mn, x.wh)));
  ok('superbike stoppie lifts', mn < -0.12 && !why, `min ${mn.toFixed(2)} ${why ?? ''}`); }
{ const v = make('duke', -400); v.noclip = true; go(v, 4, { thr: 1 }); let mn = 0;
  go(v, 4, { brk: 1, lean: 1 }, x => (mn = Math.min(mn, x.wh)));
  ok('creative stoppie lifts', mn < -0.12, `min ${mn.toFixed(2)}`); }
{ const v = make('duke', -400); v.noclip = true; go(v, 2.5, { thr: 0.7 }); let mx = 0;
  go(v, 5, { thr: 1, lean: -1, boost: true }, x => (mx = Math.max(mx, x.wh)));
  ok('creative wheelie does not loop', mx < 1.2, `max ${mx.toFixed(2)}`); }
// 15 adaptive resolution: a 60 Hz panel (16.7 ms vsync) must be able to climb back after a
// drop — the old 12.5 ms climb threshold ratcheted resolution down for the whole session.
{ const run = (dpr, ms, secs, tablet = true) => { const st = makeAdaptive(dpr);
    for (let t = 0; t < secs; t += ms / 1000) stepAdaptive(st, ms / 1000, { tablet, maxDpr: 1.5 });
    return +st.dpr.toFixed(2); };
  ok('adaptive climbs back at 60 Hz', run(1.0, 16.7, 30) > 1.0, `dpr ${run(1.0, 16.7, 30)}`);
  ok('adaptive drops under sustained load', run(1.3, 33, 20) < 1.3, `dpr ${run(1.3, 33, 20)}`);
  ok('adaptive holds at the floor', run(0.8, 50, 10) === 0.8, `dpr ${run(0.8, 50, 10)}`);
  ok('adaptive single hitch does not drop', run(1.3, 16.7, 2) === 1.3, `dpr ${run(1.3, 16.7, 2)}`);
}
// 16 streaming radius vs cell size: interior cells are 120 m, loadAround tests the centre, so a
// radius under the 85 m half-diagonal leaves corner rooms unbuilt. 90 m must mount the cell
// from its own corner; 70 m (the old pull radius) must not.
{ const corner = () => new Map([['1,-1', {}]]);
  ok('stream 90 m mounts own cell from corner', loadAround(corner(), 120, 239, -1, 90, 1, () => {}) === 1, '');
  ok('stream 70 m dead zone reproduced', loadAround(corner(), 120, 239, -1, 70, 1, () => {}) === 0, '');
}
// 17 run-8 motion: full-lock pull-away (tyre scrub cancelled the engine at a crawl), bike
// feet-down slope hold, gamepad trigger deadzone.
{ const v = make('hatch', -400); go(v, 1, { steer: 1 }); go(v, 3, { thr: 0.3, steer: 1 });
  ok('car pulls away at full lock', v.v > 1.5, `v ${v.v.toFixed(2)}`); }
{ const v = make('bus', -400); go(v, 1, { steer: 1 }); go(v, 3, { thr: 0.3, steer: 1 });
  ok('bus pulls away at full lock', v.v > 1.2, `v ${v.v.toFixed(2)}`); }
{ const slopeSpatial = { ...spatial, slopeAt: () => [0, 0.18] };
  const sg = new Garage(new THREE.Scene(), { vehicles: [] }, slopeSpatial);
  const mkS = k => { const v = new Vehicle(k, '#c33', 0, 0, 0, 0); v.id = k; v.ridden = true; v.grounded = true; sg.live.push(v); return v; };
  const driveS = (v, secs, inp) => { for (let t = 0; t < secs; t += 1 / 60) sg.drive(v, 1 / 60, inp); };
  const bike = mkS('duke'); driveS(bike, 4, {});
  ok('bike holds on 18% grade, no input', Math.abs(bike.z) < 0.05 && Math.abs(bike.v) < 0.05, `z ${bike.z.toFixed(2)} v ${bike.v.toFixed(2)}`);
  const pad = mkS('duke'); driveS(pad, 3, { brk: 1 });
  ok('bike still paddles backwards on front brake', pad.v < -0.8, `v ${pad.v.toFixed(2)}`);
  const car = mkS('hatch'); driveS(car, 4, { rear: 1 });
  ok('car handbrake holds on grade', Math.abs(car.z) < 0.05, `z ${car.z.toFixed(2)}`);
}
{ const { padAxis, padTrigger } = await import('../src/gamepad.js');
  ok('gamepad trigger deadzone', padTrigger(0.04) === 0 && padTrigger(1) === 1 && padTrigger(0.53) > 0.45 && padTrigger(0.53) < 0.55,
    `0.04->${padTrigger(0.04)} 0.53->${padTrigger(0.53).toFixed(2)} 1->${padTrigger(1)}`);
  ok('gamepad stick deadzone', padAxis(0.15) === 0 && Math.abs(padAxis(0.58) - 0.5) < 0.01 && padAxis(-1) === -1, `0.58->${padAxis(0.58).toFixed(2)}`);
}
// 18 run-8 on-foot/camera: real Player with dispatched key events on a stub collision world.
// Slope idle creep was fps-dependent; camera eased through walls on a look-flip and the aim
// shoulder sat inside corridor walls; mantle never fired at run-up distance or standstill.
{
  const handlers = {};
  globalThis.addEventListener = (t, fn) => { (handlers[t] ??= []).push(fn); };
  globalThis.document = { addEventListener() {}, pointerLockElement: null,
    createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: (t, k) => k === 'measureText' ? () => ({ width: 10 }) : () => {}, set: () => true }) }) };
  globalThis.innerWidth = 1600; globalThis.innerHeight = 900;
  const { Player } = await import('../src/player.js');
  const { Spatial } = await import('../src/world/spatial.js');
  const { boxPts } = await import('../src/physics/collide.js');
  const dom = { addEventListener() {}, setPointerCapture() {} };
  const key = (code, down = true) => { for (const fn of handlers[down ? 'keydown' : 'keyup'] ?? []) fn({ code, repeat: false, preventDefault() {} }); };
  const mkSpatial = (heightAt = () => 0, phys = []) => new Spatial({ places: [], bounds: [-2000, -2000, 2000, 2000], areas: [], roads: [] }, heightAt, phys);
  const mkPlayer = sp => { const p = new Player({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 2000), spatial: sp, look: undefined, dom }); p.enabled = true; return p; };
  const runP = (p, secs, fps, probe) => { const dt = 1 / fps; for (let t = 0; t < secs; t += dt) { p.update(dt); probe?.(p, t); } };
  for (const fps of [30, 120]) {
    const p = mkPlayer(mkSpatial((x, z) => -z * 0.25)); p.place(0, 0, 0);
    runP(p, 3, fps);
    ok(`idle on 25% grade holds (${fps} fps)`, Math.abs(p.pos.z) < 0.01, `drift ${p.pos.z.toFixed(3)} m`);
  }
  { // look-flip into a wall 2 m behind: camera must never cross the face
    const phys = [[boxPts(0, 2.3, 10, 0.6), 0, 4, 'solid']];
    const p = mkPlayer(mkSpatial(() => 0, phys)); p.place(0, 0, Math.PI); runP(p, 1, 120);
    p.yaw = 0; let clip = 0;
    runP(p, 0.5, 120, p => { if (p.camera.position.z > 2.0) clip++; });
    ok('camera look-flip never crosses wall', clip === 0, `clip frames ${clip}/60`);
  }
  { // aim-strafe in a 1.8 m corridor: shoulder camera stays out of the side wall
    const phys = [[boxPts(1.2, 0, 0.6, 40), 0, 4, 'solid'], [boxPts(-1.2, 0, 0.6, 40), 0, 4, 'solid']];
    const p = mkPlayer(mkSpatial(() => 0, phys)); p.place(0, 0, 0);
    key('KeyR'); key('KeyD'); let clip = 0;
    runP(p, 2, 60, p => { const c = p.camera.position; if (p.spatial.camBlocked(c.x, c.y, c.z, 0)) clip++; });
    key('KeyR', false); key('KeyD', false);
    ok('aim camera stays out of corridor wall', clip === 0, `clip frames ${clip}/120 cam x ${p.camera.position.x.toFixed(2)}`);
  }
  { // back to a wall: camera in front of the face, not inside it
    const phys = [[boxPts(0, 0.65, 10, 0.6), 0, 4, 'solid']];
    const p = mkPlayer(mkSpatial(() => 0, phys)); p.place(0, 0, 0); runP(p, 1, 60);
    const c = p.camera.position;
    ok('back-to-wall camera clear of wall', !p.spatial.camBlocked(c.x, c.y, c.z, 0), `cam z ${c.z.toFixed(2)} face 0.35`);
  }
  for (const [name, mode] of [['run-up', 'run'], ['standstill touching', 'stand']]) {
    const phys = [[boxPts(0, -3, 4, 1.2), 0, 1.4, 'solid']];
    const p = mkPlayer(mkSpatial(() => 0, phys));
    let saw = false;
    if (mode === 'run') {
      p.place(0, 0, 0); key('KeyW'); key('ShiftLeft');
      let pressed = false;
      runP(p, 2.5, 60, p => { if (!pressed && p.pos.z < -1.2) { key('Space'); pressed = true; } if (p.vaulting) saw = true; });
    } else {
      p.place(0, -2.06, 0); key('KeyW'); key('Space');
      runP(p, 2, 60, p => { if (p.vaulting) saw = true; });
    }
    key('Space', false); key('KeyW', false); key('ShiftLeft', false);
    ok(`mantle 1.4 m ledge (${name})`, saw && p.pos.z < -3.6, `vaulting ${saw} end z ${p.pos.z.toFixed(2)}`);
  }
}
// Night (run 10): the sun/moon direction must not snap at dawn/dusk (it flipped ~140 degrees in
// one frame at 06:12/18:12 while intensity was still ~1.05), an abandoned vehicle's auto lights
// must follow the hour, and student traffic must run with head/tail lamps at night.
{ let prev = sunDirection(0), worst = 0, wh = 0;
  for (let h = 0.01; h < 24; h += 0.01) {
    const d = sunDirection(h), a = Math.acos(Math.min(1, prev.dot(d))) * 180 / Math.PI;
    if (a > worst) { worst = a; wh = h; } prev = d;
  }
  ok('sun direction continuous over 24 h', worst < 8, `max step ${worst.toFixed(2)} deg/0.01h at ${wh.toFixed(2)}`);
}
{ const v = make('hatch', -400); v.ridden = false;
  g.night = 1; g.lod({ x: 0, z: -400 }, 1 / 60);
  const nightOn = v.lightsOn && v.cone.visible;
  g.night = 0; g.lod({ x: 0, z: -400 }, 1 / 60);
  ok('abandoned auto lights follow the hour', nightOn && !v.lightsOn && !v.cone.visible,
    `night on=${nightOn} day lightsOn=${v.lightsOn} cone=${v.cone.visible}`);
}
{ const world = { roads: [
    { campus: true, kind: 'service', w: 7, pts: [[0, 0], [0, 300]] },
    { campus: false, kind: 'tertiary', w: 9, pts: [[100, 0], [100, 500]] }] };
  const st = new StudentTraffic(new THREE.Scene(), world, () => 0);
  const scales = () => { const m = st.lamps.instanceMatrix.array;
    return [0, 1, 2, 3].map(li => Math.hypot(m[li * 16], m[li * 16 + 1], m[li * 16 + 2])); };
  st.night = 1; st.update(1 / 60, null, null);
  const nightScales = scales();
  const c = st.lamps.instanceColor.array;
  const headWarm = c[0] > 0.9 && c[1] > 0.8, tailRed = c[6] > 0.3 && c[7] < 0.1;
  st.night = 0; st.update(1 / 60, null, null);
  const dayScales = scales();
  ok('student traffic lamps at night', nightScales.every(s => s > 0.5) && headWarm && tailRed && dayScales.every(s => s < 0.01),
    `night scales ${nightScales.map(s => s.toFixed(2))} day ${dayScales.map(s => s.toFixed(3))}`);
}

// Run 11 (economy/social depth): give-food and stunt rewards were farmable
// back-to-back, cigarettes were gifted first, creative still collected the
// security fine, and mission collect points seeded inside buildings.
{
  const state = { cash: 0, inventory: { cigarette: 5, puff: 5 }, friends: {}, talks: 0, attention: 3, stunts: 0, fines: 0 };
  let xp = 0;
  const player = { pos: { x: 0, z: 0, y: 0 }, vel: { x: 0, z: 0 }, creative: false, vehicle: null, facing: 0, act() {}, place(x, z) { this.pos.x = x; this.pos.z = z; } };
  const api = { esc: x => x, inr: n => 'Rs' + n, campus: 'ec', rewardsOff: () => false,
    earn(a) { state.cash += a; return a; }, gainXp(a) { xp += a; }, setMarker() {}, refreshHud() {},
    shops: { ITEMS: { cigarette: { name: 'Cigarette', kind: 'smoke' }, puff: { name: 'Veg puff', kind: 'food' } } } };
  const soc = createSocial({ api, state, save() {}, say() {}, dialogue() {}, banner() {}, openPanel() {}, closePanel() {},
    player, crowd: { list: [], react() {}, disengage() {} }, sound: { blip() {}, sting() {} },
    place: () => ({ x: 100, z: 100, name: 'Gate' }) });
  const stu = { name: 'Test A.', id: 1, x: 1, z: 0, y: 0 };
  for (let i = 0; i < 5; i++) soc.actOn(stu, 'give');
  ok('give-food reward cooled, puff before cigarette',
    soc.friendship(stu) === 9 && xp === 10 && state.inventory.cigarette === 5 && !state.inventory.puff,
    `friend ${soc.friendship(stu)} xp ${xp} inv ${JSON.stringify(state.inventory)}`);
  for (let i = 0; i < 5; i++) soc.stunt('wheelie', 1.2);
  ok('same-kind stunt pays once per cooldown', state.cash === 70 && state.stunts === 1,
    `cash ${state.cash} stunts ${state.stunts}`);
  player.creative = true; state.cash = 1000; state.attention = 3;
  for (let t = 0; t < 6; t += 1 / 60) soc.update(1 / 60, 'play');
  ok('creative collects no security fine/escort', state.cash === 1000 && player.pos.x === 0,
    `cash ${state.cash} pos ${player.pos.x},${player.pos.z}`);
}
{
  // Every collect/race point on both campuses stays out of building footprints
  // and water (Lost ID seeded 2/4 inside PES Main Block; RR race gate in MRD).
  let bad = 0, total = 0;
  for (const camp of ['ec', 'rr']) {
    const w = JSON.parse(fs.readFileSync(new URL(`../public/data/${camp}/world.json`, import.meta.url)));
    const place = n => { const q = w.places.find(q => q.name === n) ?? w.places.find(q => q.name.toLowerCase().includes(n.toLowerCase()));
      if (!q) return null; let x = 0, z = 0; for (const pt of q.pts) { x += pt[0]; z += pt[1]; }
      return { x: x / q.pts.length, z: z / q.pts.length, name: q.name }; };
    const mstate = { missionsDone: [], best: {}, talks: 0 };
    const mapi = { esc: x => x, inr: n => 'Rs' + n, campus: camp, rewardsOff: () => false,
      earn() {}, gainXp() {}, setMarker() {}, setObjective() {} };
    const player = { pos: { x: 0, z: 0, y: 0 }, vel: { x: 0, z: 0 } };
    const mis = createMissions({ api: mapi, state: mstate, save() {}, say() {}, dialogue() {}, banner() {},
      player, sound: { blip() {}, sting() {} }, place, world: w });
    for (const def of mis.all) {
      mstate.missionsDone = mis.STORY.filter(m => m.id !== def.id).map(m => m.id);
      if (!mis.start(def.id)) continue;
      for (let oi = 0; oi < def.objectives.length && mis.active; oi++) {
        for (const pt of mis.active.points) {
          total++;
          if (w.buildings.some(b => b.pts?.length > 2 && insideOutline(pt.x, pt.z, b.pts))) bad++;
          if ((w.areas ?? []).some(a => (a.kind === 'water' || a.kind === 'pool') && a.pts?.length > 2 && insideOutline(pt.x, pt.z, a.pts))) bad++;
        }
        mis.advance();
      }
      if (mis.active) mis.abandon();
    }
  }
  ok('mission collect/race points outside buildings/water', bad === 0 && total > 20, `${bad} bad of ${total} points`);
}

// Run 14 (motion/pose/camera, vehicle dynamics): handling's wheelspin boolean overwrote the
// wheel rotation angle v.spin every substep, so no wheel ever rotated (angle stuck under
// 1.3 rad after ~113 rad of travel); and hard landings were silent — the falling branch of
// #ground zeroed vy on crossing, so a 12 m drop registered no impact/damage/suspension dip
// at most frame rates.
{
  for (const key of ['hatch', 'duke', 'cycle']) {
    const v = make(key, -400);
    let turned = 0, prev = v.spin, travelled = 0;
    go(v, 4, { thr: 1 }, (x) => {
      let d = x.spin - prev; if (d < -Math.PI) d += Math.PI * 2; if (d > Math.PI) d -= Math.PI * 2;
      turned += d; prev = x.spin; travelled += x.v / 60;
    });
    ok(`wheels rotate with travel (${key})`, Math.abs(turned - travelled / v.m.r) < 0.5 && turned > 10,
      `turned ${turned.toFixed(1)} rad, travel/r ${(travelled / v.m.r).toFixed(1)}`);
  }
  const land = (fps, y) => {
    const lg = new Garage(new THREE.Scene(), { vehicles: [] }, spatial);
    const v = new Vehicle('hatch', '#c33', 0, -400, 0, y);
    v.id = 'land'; v.ridden = true; v.grounded = false; v.vz = 8; lg.live.push(v);
    let maxImpact = 0, maxComp = 0;
    for (let t = 0; t < 3; t += 1 / fps) { lg.drive(v, 1 / fps, {}); maxImpact = Math.max(maxImpact, v.impact); maxComp = Math.max(maxComp, v.comp); }
    return { damage: v.damage, maxImpact, maxComp };
  };
  const drops = [20, 60, 120].map(fps => land(fps, 5));
  ok('hard landing registers at every frame rate',
    drops.every(d => d.damage > 0.08 && d.maxImpact > 0.6 && d.maxComp > 0.02) &&
    Math.max(...drops.map(d => d.damage)) - Math.min(...drops.map(d => d.damage)) < 0.02,
    drops.map(d => `dmg ${d.damage.toFixed(3)} imp ${d.maxImpact.toFixed(2)} comp ${d.maxComp.toFixed(3)}`).join(' | '));
  const gentle = land(60, 0.4);
  ok('gentle drop stays harmless', gentle.damage === 0 && gentle.maxImpact === 0,
    `dmg ${gentle.damage} imp ${gentle.maxImpact.toFixed(2)}`);
}

// Run 17 (NPC/traffic in motion): student U-turn teleport + close step-in,
// ambient traffic through the player, walkers through standers, bumped
// vendors left in walls, talk target through the ceiling, follower grinding
// against a wall. Synthetic worlds, real Crowd/Traffic/StudentTraffic code.
{
  const world = { roads: [
    { campus: true, kind: 'service', w: 7, pts: [[0, 0], [0, 300]] },
    { campus: false, kind: 'tertiary', w: 9, pts: [[100, 0], [100, 500]] }] };
  const st = new StudentTraffic(new THREE.Scene(), world, () => 0);
  const a = st.agents[0];
  a.dir = 1; a.s = a.len - 6; a.v = a.cruise; a.state = 'run'; a.park = false;
  let px = null, pz = null, maxJump = 0;
  for (let t = 0; t < 25; t += 1 / 60) {
    st.update(1 / 60, null, null);
    if (px != null) maxJump = Math.max(maxJump, Math.hypot(a.x - px, a.z - pz));
    px = a.x; pz = a.z;
  }
  ok('student traffic U-turn does not teleport sideways', maxJump < 0.2,
    `max per-frame move ${maxJump.toFixed(3)} m (was 3.4)`);
  const b = st.agents.find(q => q.inside && !q.isCar) ?? st.agents[0];
  b.state = 'run'; b.dir = 1; b.s = 100; b.v = b.cruise; b.lateral = 0; b.park = false;
  const pos = st.at(b, b.s + 3);
  let minD = 1e9;
  for (let t = 0; t < 6; t += 1 / 60) {
    st.update(1 / 60, { pos: { x: pos.x, y: 0, z: pos.z } }, null);
    minD = Math.min(minD, Math.hypot(b.x - pos.x, b.z - pos.z));
  }
  ok('student traffic emergency-brakes for a close step-in', minD > 0.9 && b.v < 0.2,
    `min distance ${minD.toFixed(2)} m, end v ${b.v.toFixed(2)} (was 0.01 m through)`);
}
{
  const world = { traffic: { lanes: [{ pts: [[0, -200], [0, 200]], v: 16, every: 30, kind: 'trunk', y: 0 }] } };
  const tr = new Traffic(new THREE.Scene(), world, () => 0);
  let minD = 1e9, minGap = 1e9;
  for (let t = 0; t < 30; t += 1 / 60) {
    tr.update(1 / 60, { x: 0, z: 0 }, [{ x: 0, z: 0, y: 0 }]);
    for (const c of tr.cars) if (c.z < 2) minD = Math.min(minD, Math.hypot(c.x, c.z));
    const ss = tr.cars.map(c => c.s).sort((x, y) => x - y);
    for (let i = 1; i < ss.length; i++) minGap = Math.min(minGap, ss[i] - ss[i - 1]);
  }
  const stopped = tr.cars.filter(c => c.v < 0.5).length;
  for (let t = 0; t < 20; t += 1 / 60) tr.update(1 / 60, { x: 0, z: 0 }, [{ x: 50, z: 0, y: 0 }]);
  const recovered = tr.cars.filter(c => c.v > 14.4).length;
  ok('ambient traffic brakes for the player and queues without overlap',
    minD > 2.5 && minGap > 6 && stopped > 0 && recovered === tr.cars.length,
    `closest ${minD.toFixed(2)} m, min queue gap ${minGap.toFixed(1)} m, ${stopped} stopped, ${recovered}/${tr.cars.length} recovered (was through at 0.08 m)`);
}
{
  const wall = { x0: -15, x1: 15, z0: 4, z1: 5 };
  const collideWall = (w) => (pos, r) => {
    const cx = Math.min(Math.max(pos.x, w.x0), w.x1), cz = Math.min(Math.max(pos.z, w.z0), w.z1);
    const dx = pos.x - cx, dz = pos.z - cz, d = Math.hypot(dx, dz);
    if (d >= r) return 0;
    if (d < 1e-6) {
      const faces = [[pos.x - w.x0, -1, 0], [w.x1 - pos.x, 1, 0], [pos.z - w.z0, 0, -1], [w.z1 - pos.z, 0, 1]]
        .sort((f, g) => f[0] - g[0]);
      pos.x += faces[0][1] * (faces[0][0] + r); pos.z += faces[0][2] * (faces[0][0] + r);
      return faces[0][0] + r;
    }
    pos.x += dx / d * (r - d); pos.z += dz / d * (r - d); return r - d;
  };
  const mkCrowd = (nodes, edges, w) => new Crowd(new THREE.Scene(),
    { nav: { nodes, edges }, spots: [], places: [], canopies: [], spawn: { x: 0, z: 0 }, roads: [] },
    { groundAt: () => 0, collide: w ? collideWall(w) : () => 0 });
  const isolate = (crowd, keep) => {
    for (const q of crowd.list) if (!keep.includes(q)) { q.x = 5000; q.z = 5000; q.cast = false; q.vendor = false; q.queue = false; }
  };
  const line = Array.from({ length: 11 }, (_, i) => [0, i * 10 - 50]);
  const lineEdges = line.slice(1).map((_, i) => [i, i + 1, 3]);
  // Walker vs stander dead ahead on its lane.
  {
    const crowd = mkCrowd(line, lineEdges, null);
    const [w, s] = crowd.list.filter(q => q.mode === 'walk');
    Object.assign(w, { x: -0.9, z: -20, y: 0, node: 3, path: [3, 6], k: 1, side: 1, wait: 0, base: 1.3, speed: 0, cast: false, facing: 0 });
    Object.assign(s, { mode: 'stand', x: -0.9, z: 0, y: 0, facing: 0, home: { x: -0.9, z: 0, facing: 0 }, homeMode: 'stand', speed: 0, path: null });
    isolate(crowd, [w, s]);
    let minD = 1e9;
    for (let t = 0; t < 25; t += 1 / 60) {
      crowd.update(1 / 60, { x: 0, y: 2, z: 0 }, { x: 30, y: 0, z: 30 });
      minD = Math.min(minD, Math.hypot(w.x - s.x, w.z - s.z));
    }
    ok('walker slips around a stander instead of through them', minD > 0.5 && w.z > 3,
      `min distance ${minD.toFixed(2)} m, walker reached z ${w.z.toFixed(1)} (was 0.002 m through)`);
  }
  // Slow bump: vendor shoved toward a wall returns to post, never inside it.
  {
    const crowd = mkCrowd(line, lineEdges, { x0: 0.8, x1: 3, z0: -5, z1: 5 });
    const p = crowd.list.find(q => q.mode === 'walk');
    Object.assign(p, { mode: 'stand', x: 0, z: 0, y: 0, facing: 0, vendor: true,
      home: { x: 0, z: 0, facing: 0 }, homeMode: 'stand', speed: 0, path: null, goto: null, holdT: 0, wait: 0 });
    isolate(crowd, [p]);
    crowd.bump({ x: 0, z: 0, y: 0, heading: 0, vx: 0, vz: 2, mass: 1200, m: { hull: [[0, 0, 1.8, 4.2]] } });
    const inWallAfter = p.x > 0.8 && p.x < 3;
    for (let t = 0; t < 12; t += 1 / 60) crowd.update(1 / 60, { x: 0, y: 2, z: 0 }, { x: 20, y: 0, z: 20 });
    ok('bumped vendor is clamped out of walls and returns to post',
      !inWallAfter && Math.hypot(p.x, p.z) < 0.35,
      `in wall after shove ${inWallAfter}, home distance ${Math.hypot(p.x, p.z).toFixed(2)} m (was 1.2 m inside wall)`);
  }
  // Talk target: same-floor student beats one a floor above.
  {
    const crowd = mkCrowd(line, lineEdges, null);
    const [a, b] = crowd.list.filter(q => q.mode === 'walk');
    Object.assign(a, { mode: 'stand', x: 0.5, z: 0, y: 7, asleep: false });
    Object.assign(b, { mode: 'stand', x: 2.5, z: 0, y: 0, asleep: false });
    isolate(crowd, [a, b]);
    const hit = crowd.nearest(0, 0, 3.4, { y: 0 });
    ok('nearest student is height-gated', hit?.p === b,
      `picked y ${hit?.p.y} at ${hit?.dist.toFixed(2)} m (was y 7 through the ceiling)`);
  }
  // Follower routes around a wall via the nav graph.
  {
    const nodes = [[0, -10], [-20, -10], [-20, 15], [0, 15], [0, 0]];
    const crowd = mkCrowd(nodes, [[0, 1, 3], [1, 2, 3], [2, 3, 3], [4, 0, 3]], wall);
    const p = crowd.list.find(q => q.mode === 'walk');
    Object.assign(p, { x: 0, z: 0, y: 0, speed: 0, cast: false });
    isolate(crowd, [p]);
    crowd.follow(p);
    crowd.followTarget = { x: 0, y: 0, z: 12 };
    let arrived = null, inWall = 0;
    for (let t = 0; t < 60; t += 1 / 60) {
      crowd.update(1 / 60, { x: 0, y: 2, z: 0 }, { x: 0, y: 0, z: 12 });
      if (p.x > wall.x0 && p.x < wall.x1 && p.z > wall.z0 && p.z < wall.z1) inWall++;
      if (arrived == null && Math.hypot(p.x, p.z - 12) < 2.6) arrived = t;
    }
    ok('follower routes around a wall instead of grinding it',
      arrived != null && arrived < 40 && inWall === 0,
      `arrived ${arrived?.toFixed(1)} s, in-wall frames ${inWall} (was stuck 8.3 m away at 30 s)`);
  }
}


// Run 20 (motion/pose/camera): first-person eye was world-fixed (1.0 m from the head at
// 0.67 rad lean, 0.69 m in a wheelie, horizon never banked); gait/cadence laws disagreed
// between player and crowd so planted feet skated; cycle feet slid fore-aft on the pedals.
{
  const { limbPose, gaitFor, strideFor } = await import('../src/character.js');
  const foot = (phase, gait, kind = null) => {
    const P = limbPose(phase, gait, kind, 0, 0, 0, {});
    const bob = gait > 0.02 && !kind ? Math.abs(Math.cos(phase)) * 0.045 * (0.5 + gait) : 0;
    const hipY = kind ? 0.02 : 0.92 + bob - (P.hipDrop || 0);
    const a = P.thighL, b = P.thighL + P.kneeL;
    return { y: hipY - 0.44 * Math.cos(a) - 0.42 * Math.cos(b), z: -0.44 * Math.sin(a) - 0.42 * Math.sin(b) };
  };
  for (const hs of [1.3, 2.6, 4.5, 6.4]) {
    const gait = gaitFor(hs), rate = hs / strideFor(gait) * Math.PI, N = 1440;
    let ys = [], rows = [];
    for (let i = 0; i < N; i++) {
      const ph = i / N * Math.PI * 2, f = foot(ph, gait), f2 = foot(ph + 0.001, gait);
      ys.push(f.y); rows.push({ y: f.y, ground: hs + (f2.z - f.z) / 0.001 * rate });
    }
    const minY = Math.min(...ys);
    const pl = rows.filter(r => r.y < minY + 0.03 && r.ground < hs);
    const rms = Math.sqrt(pl.reduce((a, r) => a + r.ground ** 2, 0) / pl.length);
    ok(`planted foot does not skate at ${hs} m/s`, rms < (hs < 2 ? 0.45 : 0.36) * hs,
      `rms ${rms.toFixed(2)} m/s (${(rms / hs).toFixed(2)}x speed, gait ${gait.toFixed(2)}, stride ${strideFor(gait).toFixed(2)})`);
  }
  { // cycle feet trace the crank circle, opposite phases
    let ys = [], zs = [], opp = 0;
    for (let i = 0; i < 360; i++) {
      const ph = i / 360 * Math.PI * 2, f = foot(ph, 0, 'cycle');
      ys.push(f.y); zs.push(f.z);
      const P = limbPose(ph, 0, 'cycle', 0, 0, 0, {});
      const a = P.thighR, b = P.thighR + P.kneeR;
      const fy = 0.02 - 0.44 * Math.cos(a) - 0.42 * Math.cos(b), fz = -0.44 * Math.sin(a) - 0.42 * Math.sin(b);
      opp = Math.max(opp, Math.abs((f.y + fy) / 2 + 0.58), Math.abs((f.z + fz) / 2 - 0.26));
    }
    ok('cycle feet pedal in a circle', Math.max(...ys) - Math.min(...ys) > 0.25 && Math.max(...zs) - Math.min(...zs) > 0.25 && opp < 0.02,
      `y ${(Math.max(...ys) - Math.min(...ys)).toFixed(2)} m, z ${(Math.max(...zs) - Math.min(...zs)).toFixed(2)} m, centre err ${opp.toFixed(3)}`);
  }
  // FP eye tracks the head through lean and wheelie, horizon banks.
  const handlers20 = {};
  globalThis.addEventListener = (t, fn) => { (handlers20[t] ??= []).push(fn); };
  const { Player } = await import('../src/player.js');
  const { Spatial } = await import('../src/world/spatial.js');
  const dom = { addEventListener() {}, setPointerCapture() {} };
  const key20 = (code, down = true) => { for (const fn of handlers20[down ? 'keydown' : 'keyup'] ?? []) fn({ code, repeat: false, preventDefault() {} }); };
  const rig20 = () => {
    const scene = new THREE.Scene();
    const sp = new Spatial({ places: [], bounds: [-2000, -2000, 2000, 2000], areas: [], roads: [] }, () => 0, []);
    const p = new Player({ scene, camera: new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 2000), spatial: sp, look: undefined, dom });
    p.enabled = true;
    const gg = new Garage(scene, { vehicles: [] }, sp); p.garage = gg;
    const v = new Vehicle('duke', '#c33', 0, 0, 0, 0); v.id = 'duke'; v.grounded = true;
    gg.live.push(v); scene.add(v.root);
    p.place(2, 0, 0); p.mount(v);
    for (let t = 0; t < 1; t += 1 / 60) p.update(1 / 60);
    p.toggleView();
    return { p, v };
  };
  { const { p, v } = rig20(); key20('KeyW');
    let worst = 0, bank = 0;
    for (let t = 0; t < 6; t += 1 / 60) {
      if (t > 3) key20('KeyD');
      p.update(1 / 60);
      if (Math.abs(v.lean) > 0.4) {
        worst = Math.max(worst, p.camera.position.distanceTo(p.student.joint('head')));
        bank = Math.max(bank, Math.abs(new THREE.Vector3(0, 1, 0).applyQuaternion(p.camera.quaternion).x));
      }
    }
    key20('KeyW', false); key20('KeyD', false);
    ok('first-person eye stays with the head in a lean', worst > 0 && worst < 0.15 && bank > 0.15,
      `eye-head ${worst.toFixed(3)} m at lean ${v.lean.toFixed(2)}, horizon bank ${bank.toFixed(2)} (was 1.0 m, bank 0)`);
  }
  { const { p, v } = rig20(); key20('KeyW'); key20('ArrowDown');
    let worst = 0, saw = false;
    for (let t = 0; t < 6; t += 1 / 60) {
      p.update(1 / 60);
      if (v.wh > 0.35) { saw = true; worst = Math.max(worst, p.camera.position.distanceTo(p.student.joint('head'))); }
    }
    key20('KeyW', false); key20('ArrowDown', false);
    ok('first-person eye stays with the head in a wheelie', saw && worst < 0.15,
      `eye-head ${worst.toFixed(3)} m at wh ${v.wh.toFixed(2)} (was 0.69 m)`);
  }
}


// Run 27 (vehicle crashes): live-vs-live, traffic and student vehicles were not
// solid at all (centre distance 0.00 driving through a traffic sedan, no impact,
// no damage); a parked live car was an immovable, undentable wall. Now two-body
// OBB impulses: shove/spin/dent both, traffic stops then pulls away, a hard hit
// converts a baked parked car to live, noclip and deck lanes still pass.
{
  const { Spatial } = await import('../src/world/spatial.js');
  const mkG = () => {
    const world = { vehicles: [], areas: [], places: [], bounds: [-2000, -2000, 2000, 2000], roads: [] };
    return new Garage(new THREE.Scene(), world, new Spatial(world, () => 0, []));
  };
  const rider = (g, key, x, z, vz = 0) => {
    const v = new Vehicle(key, '#c33', x, z, 0, 0);
    v.id = 'rider'; v.ridden = true; v.grounded = true; v.vz = vz; g.live.push(v); return v;
  };
  const runC = (g, v, secs, inp = {}, fps = 60, probe) => {
    let mi = 0;
    for (let t = 0; t < secs; t += 1 / fps) {
      g.drive(v, 1 / fps, inp); g.lod({ x: v.x, z: v.z }, 1 / fps);
      mi = Math.max(mi, v.impact); probe?.(v, t);
    }
    return mi;
  };
  { // head-on into a parked live car: both dent, it shoves ahead and re-parks solid
    const g = mkG(), parked = g.spawn('hatch', 0, 30, 0), v = rider(g, 'hatch', 0, 0, 12);
    const mi = runC(g, v, 2.5);
    runC(g, v, 7, { brk: 1 }); // driver brakes; the shoved car rolls on and re-parks
    ok('crash into parked live car shoves and dents both, then re-parks',
      v.z < parked.z - 3.4 && parked.z > 34 && v.damage > 0.1 && parked.damage > 0.1 && mi > 0.4 &&
      !!parked.solids && !parked._coast && Math.abs(parked.heading) < 0.05,
      `player z ${v.z.toFixed(1)} dmg ${v.damage.toFixed(2)}, other z ${parked.z.toFixed(1)} dmg ${parked.damage.toFixed(2)} solids ${!!parked.solids} heading ${parked.heading.toFixed(2)}`);
  }
  { // glancing hit spins the other car and deflects the player past it
    const g = mkG(), parked = g.spawn('hatch', 0.9, 30, 0), v = rider(g, 'hatch', 0, 0, 14);
    runC(g, v, 4, { thr: 0.4 });
    ok('glancing crash spins the other car, player deflects past',
      Math.abs(parked.heading) > 0.5 && v.z > 34 && v.damage > 0.05 && parked.damage > 0.05,
      `other heading ${parked.heading.toFixed(2)}, player x ${v.x.toFixed(1)} z ${v.z.toFixed(1)} speed ${v.v.toFixed(1)}`);
  }
  { // mass decides: bus shrugs off a hatch, hatch into bus stops dead, bike rider thrown
    const g1 = mkG(), h1 = g1.spawn('hatch', 0, 30, 0), bus = rider(g1, 'bus', 0, 0, 12);
    runC(g1, bus, 5);
    const g2 = mkG(), b2 = g2.spawn('bus', 0, 30, 0), hatch = rider(g2, 'hatch', 0, 0, 12);
    runC(g2, hatch, 5);
    const g3 = mkG(); g3.spawn('hatch', 0, 30, 0);
    const duke = rider(g3, 'duke', 0, 0, 12);
    runC(g3, duke, 5);
    ok('crash outcome follows mass (bus/hatch/bike)',
      bus.damage === 0 && h1.damage > 0.3 && h1.z > 40 && hatch.v < 0.5 && hatch.damage > 0.3 &&
      Math.hypot(b2.x, b2.z - 30) < 1.5 && duke.crash,
      `bus dmg ${bus.damage} hatch moved to ${h1.z.toFixed(0)}; hatch v ${hatch.v.toFixed(2)} dmg ${hatch.damage.toFixed(2)} bus moved ${Math.hypot(b2.x, b2.z - 30).toFixed(2)}; duke crash ${duke.crash}`);
  }
  { // ambient traffic: rear-ending it registers, never interpenetrates, it stops then recovers
    const g = mkG();
    const tr = new Traffic(new THREE.Scene(),
      { traffic: { lanes: [{ pts: [[0, -200], [0, 400]], v: 12, every: 60, kind: 'trunk', y: 0 }] } }, () => 0);
    g.traffic = tr;
    const car = tr.cars[0]; car.s = 230; car.v = 12; tr.update(0, { x: 0, z: 0 }, []);
    const v = rider(g, 'hatch', 0, 0);
    let minD = 1e9, stopped = false;
    const mi = runC(g, v, 10, { thr: 1 }, 60, () => {
      tr.update(1 / 60, { x: v.x, z: v.z }, [{ x: v.x, z: v.z, y: v.y }]);
      minD = Math.min(minD, Math.hypot(v.x - car.x, v.z - car.z));
      if (car.hitT > 0) stopped = true;
    });
    ok('crash into ambient traffic registers without interpenetration',
      minD > 3.9 && mi > 0.4 && v.damage > 0.05 && stopped && v.z < car.z,
      `min centre dist ${minD.toFixed(2)} (was 0.00), impact ${mi.toFixed(2)}, dmg ${v.damage.toFixed(2)}, driver stopped ${stopped}, end gap ${(car.z - v.z).toFixed(1)}`);
  }
  { // student-traffic car: same solidity, the student stops and is shoved along
    const g = mkG();
    const st = new StudentTraffic(new THREE.Scene(),
      { roads: [{ campus: true, kind: 'service', w: 7, pts: [[0, -100], [0, 300]] }] }, () => 0);
    g.studentTraffic = st;
    const a = st.agents.find(q => q.isCar);
    a.dir = 1; a.s = 130; a.v = 0; a.state = 'parked'; a.stateT = 999; a.park = false; a.lateral = 0;
    st.update(0, null, null);
    const z0 = a.z, v = rider(g, 'hatch', a.x, a.z - 25);
    let minD = 1e9;
    const mi = runC(g, v, 8, { thr: 1 }, 60, () => {
      st.update(1 / 60, { pos: { x: v.x, y: v.y, z: v.z } }, null);
      minD = Math.min(minD, Math.hypot(v.x - a.x, v.z - a.z));
    });
    ok('crash into student-traffic car registers without interpenetration',
      minD > 3.1 && mi > 0.4 && v.damage > 0.05 && a.z > z0 + 2 && v.z < a.z,
      `min centre dist ${minD.toFixed(2)} (was 0.03), impact ${mi.toFixed(2)}, student car ${z0.toFixed(0)} -> ${a.z.toFixed(1)}`);
  }
  { // baked parked car: a hard hit converts it live and shoves it; a gentle brush stays a wall
    const baked = g => {
      const rec = { key: 'hatch', x: 0, z: 30, h: 0, y: 0, color: '#888', id: 'p1', taken: false,
        im: { setMatrixAt() {}, instanceMatrix: {} } };
      rec.solids = hullPrisms(MODELS.hatch, 0, 0, 30, 0)
        .map(([pts, y0, y1]) => g.spatial.cw.add(pts, y0, y1, 'vehicle', { id: 'p1' }));
      g.parked.push(rec); return rec;
    };
    const g1 = mkG(), rec1 = baked(g1), v1 = rider(g1, 'hatch', 0, 0, 12);
    runC(g1, v1, 5);
    const q = g1.live.find(q => q !== v1);
    const g2 = mkG(), rec2 = baked(g2), v2 = rider(g2, 'hatch', 0, 24, 1.2);
    runC(g2, v2, 4, { thr: 0.15 });
    ok('hard hit converts a baked parked car, gentle brush does not',
      rec1.taken && q.z > 34 && q.damage > 0.1 && !rec2.taken && v2.z < 27,
      `hard: taken ${rec1.taken} other z ${q.z.toFixed(1)} dmg ${q.damage.toFixed(2)}; gentle: taken ${rec2.taken} player z ${v2.z.toFixed(1)}`);
  }
  { // noclip and a deck lane overhead both pass clean through
    const g = mkG(), parked = g.spawn('hatch', 0, 30, 0), v = rider(g, 'hatch', 0, 0, 14);
    v.noclip = true;
    const mi = runC(g, v, 4, { thr: 0.5 });
    const g2 = mkG();
    const tr = new Traffic(new THREE.Scene(),
      { traffic: { lanes: [{ pts: [[0, -50], [0, 150]], v: 0.001, every: 500, kind: 'deck', y: 8 }] } }, () => 0);
    g2.traffic = tr;
    const car = tr.cars[0]; car.s = 80; car.v = 0; tr.update(0, { x: 0, z: 0 }, []);
    const v2 = rider(g2, 'hatch', 0, 0, 14);
    let mi2 = 0;
    for (let t = 0; t < 4; t += 1 / 60) {
      g2.drive(v2, 1 / 60, {}); tr.update(1 / 60, { x: v2.x, z: v2.z }, [{ x: v2.x, z: v2.z, y: v2.y }]);
      mi2 = Math.max(mi2, v2.impact);
    }
    ok('noclip and deck-lane traffic pass through crash solidity',
      v.z > 40 && mi === 0 && Math.hypot(parked.x, parked.z - 30) < 0.01 && v2.z > 40 && mi2 === 0,
      `noclip z ${v.z.toFixed(0)} impact ${mi}; deck car y ${car.y.toFixed(0)} player z ${v2.z.toFixed(0)} impact ${mi2}`);
  }
  { // frame-rate invariance of the same head-on crash
    const at = fps => {
      const g = mkG(), parked = g.spawn('hatch', 0, 30, 0), v = rider(g, 'hatch', 0, 0, 12);
      runC(g, v, 5, {}, fps);
      return { dmg: v.damage, moved: parked.z - 30 };
    };
    const a = at(30), b = at(120);
    ok('crash outcome is frame-rate invariant',
      Math.abs(a.dmg - b.dmg) < 0.01 && Math.abs(a.moved - b.moved) < 0.25,
      `30 fps dmg ${a.dmg.toFixed(3)} moved ${a.moved.toFixed(2)}; 120 fps dmg ${b.dmg.toFixed(3)} moved ${b.moved.toFixed(2)}`);
  }
  { // chain shove A into B, and a knocked-over bike settles and re-parks solid
    const g = mkG(), A = g.spawn('hatch', 0, 30, 0), B = g.spawn('hatch', 0, 36.5, 0);
    const v = rider(g, 'hatch', 0, 0, 16);
    runC(g, v, 6);
    const g2 = mkG(), bike = g2.spawn('duke', 0, 30, 0), car = rider(g2, 'hatch', 0, 0, 10);
    runC(g2, car, 14);
    ok('chain shove dents the second car; knocked bike re-parks',
      B.z > 38 && B.damage > 0.02 && A.z > 32 && !bike.down && !!bike.solids && !bike._coast &&
      Math.hypot(bike.x, bike.z - 30) > 3,
      `A z ${A.z.toFixed(1)} B z ${B.z.toFixed(1)} dmg ${B.damage.toFixed(2)}; bike down ${bike.down} solids ${!!bike.solids} moved ${Math.hypot(bike.x, bike.z - 30).toFixed(1)}`);
  }
  { // on foot: the side of a traffic car is solid, a deck car overhead is not
    const tr = new Traffic(new THREE.Scene(),
      { traffic: { lanes: [{ pts: [[0, -50], [0, 150]], v: 0.001, every: 500, kind: 'trunk', y: 0 }] } }, () => 0);
    const car = tr.cars[0]; car.s = 80; car.v = 0; tr.update(0, { x: 0, z: 0 }, []);
    const side = { x: car.x + 0.4, y: 0, z: car.z };
    tr.pushOut(side);
    const deck = new Traffic(new THREE.Scene(),
      { traffic: { lanes: [{ pts: [[0, -50], [0, 150]], v: 0.001, every: 500, kind: 'deck', y: 8 }] } }, () => 0);
    const dcar = deck.cars[0]; dcar.s = 80; dcar.v = 0; deck.update(0, { x: 0, z: 0 }, []);
    const under = { x: dcar.x + 0.4, y: 0, z: dcar.z };
    deck.pushOut(under);
    ok('on-foot push-out of a traffic car side, not under a deck',
      Math.abs(side.x - car.x) > 1.1 && Math.abs(under.x - dcar.x) < 0.41,
      `side x ${side.x.toFixed(2)} (car ${car.x.toFixed(2)}), under-deck x ${under.x.toFixed(2)}`);
  }
}

// Run 28 (crash interplay): the run-27 solver against everything around it.
// A shoved car coasted through the on-foot player (0.01 m), ambient traffic
// drove through a live car sitting in its lane (0.00 m), a bus demolishing a
// hatch drew no security attention (impact is mass-scaled dv), ragdolling a
// student drew none either, and a student hit while parked stopped again
// seconds after resuming for the stale hit.
{
  const { Spatial } = await import('../src/world/spatial.js');
  const mkG = () => {
    const world = { vehicles: [], areas: [], places: [], bounds: [-2000, -2000, 2000, 2000], roads: [] };
    return new Garage(new THREE.Scene(), world, new Spatial(world, () => 0, []));
  };
  const rider = (g, key, x, z, vz = 0) => {
    const v = new Vehicle(key, '#c33', x, z, 0, 0);
    v.id = 'rider'; v.ridden = true; v.grounded = true; v.vz = vz; g.live.push(v); return v;
  };
  { // shoved car vs the standing player: pushOut keeps the hull off them
    const g = mkG(), parked = g.spawn('hatch', 0, 30, 0), v = rider(g, 'hatch', 0, 0, 16);
    const player = { x: 0, y: 0, z: 44 };
    let minD = 1e9;
    for (let t = 0; t < 6; t += 1 / 60) {
      g.drive(v, 1 / 60, {}); g.lod({ x: v.x, z: v.z }, 1 / 60); g.pushOut(player);
      minD = Math.min(minD, Math.hypot(parked.x - player.x, parked.z - player.z));
    }
    ok('shoved car does not coast through the on-foot player',
      minD > 2 && parked.z > 44,
      `min centre dist ${minD.toFixed(2)} (was 0.01), car end z ${parked.z.toFixed(1)}`);
  }
  { // ambient traffic brakes for a live car in its lane instead of through it
    const g = mkG();
    const tr = new Traffic(new THREE.Scene(),
      { traffic: { lanes: [{ pts: [[0, -200], [0, 400]], v: 12, every: 600, kind: 'trunk', y: 0 }] } }, () => 0);
    tr.liveVehicles = g.live;
    const car = tr.cars[0]; car.s = 200; car.v = 12; tr.update(0, { x: 0, z: 0 }, []);
    const parked = g.spawn('hatch', car.x, car.z + 60, 0);
    let minD = 1e9;
    for (let t = 0; t < 12; t += 1 / 60) {
      tr.update(1 / 60, { x: 0, z: parked.z }, []);
      minD = Math.min(minD, Math.hypot(car.x - parked.x, car.z - parked.z));
    }
    ok('traffic brakes for a live car sitting in its lane',
      minD > 4.5 && car.v < 1 && car.z < parked.z,
      `min centre dist ${minD.toFixed(2)} (was 0.00), car v ${car.v.toFixed(2)}`);
  }
  { // student traffic likewise, and a parked student's hit-stop is not stale
    const st = new StudentTraffic(new THREE.Scene(),
      { roads: [{ campus: true, kind: 'service', w: 7, pts: [[0, -100], [0, 300]] }] }, () => 0);
    const a = st.agents.find(q => q.isCar);
    a.dir = 1; a.s = 100; a.v = a.cruise; a.state = 'run'; a.stateT = 999; a.park = false; a.lateral = 0;
    st.update(0, null, null);
    const ahead = st.at(a, a.s + 25);
    st.liveVehicles = [{ x: ahead.x, z: ahead.z, y: 0 }];
    let minD = 1e9;
    for (let t = 0; t < 12; t += 1 / 60) {
      st.update(1 / 60, null, null);
      minD = Math.min(minD, Math.hypot(a.x - ahead.x, a.z - ahead.z));
    }
    const b = st.agents.find(q => q !== a && q.isCar) ?? a;
    b.state = 'parked'; b.stateT = 3; b.hitT = 2.2; b.v = 0;
    for (let t = 0; t < 4; t += 1 / 60) st.update(1 / 60, null, null);
    ok('student brakes for a live car in lane; parked hit-stop decays',
      minD > 4 && a.v < 0.6 && b.hitT <= 0 && b.v > 0.5,
      `student min dist ${minD.toFixed(2)} v ${a.v.toFixed(2)}; parked-then-resumed hitT ${b.hitT.toFixed(2)} v ${b.v.toFixed(2)}`);
  }
  { // bus into hatch: impact (dv) is tiny, crashHit (closing speed) is not,
    // and security attention follows the closing speed
    const g = mkG(), other = g.spawn('hatch', 0, 30, 0), bus = rider(g, 'bus', 0, 0, 12);
    let mi = 0, mh = 0;
    for (let t = 0; t < 5; t += 1 / 60) {
      g.drive(bus, 1 / 60, {}); g.lod({ x: bus.x, z: bus.z }, 1 / 60);
      mi = Math.max(mi, bus.impact); mh = Math.max(mh, bus.crashHit);
    }
    const state = { cash: 0, inventory: {}, friends: {}, attention: 0, stunts: 0, fines: 0 };
    const player = { pos: { x: 0, z: 0, y: 0 }, vel: { x: 0, z: 0 }, creative: false,
      vehicle: { impact: mi, crashHit: mh, v: 0, x: 0, z: 0, y: 0, events: [] }, facing: 0 };
    const api = { esc: x => x, inr: n => 'Rs' + n, campus: 'ec', rewardsOff: () => false,
      earn(a) { return a; }, gainXp() {}, setMarker() {}, refreshHud() {}, shops: { ITEMS: {} } };
    const soc = createSocial({ api, state, save() {}, say() {}, dialogue() {}, banner() {},
      openPanel() {}, closePanel() {}, player,
      crowd: { list: [], react() {}, disengage() {}, startle() {}, nearest: () => null },
      sound: { blip() {}, sting() {} }, place: () => ({ x: 100, z: 100, name: 'Gate' }) });
    soc.update(1 / 60, 'play');
    ok('bus crash draws security attention by closing speed, not dv',
      mi < 0.2 && mh > 10 && other.damage > 0.4 && state.attention >= 0.4,
      `impact ${mi.toFixed(2)} crashHit ${mh.toFixed(1)} other dmg ${other.damage.toFixed(2)} attention ${state.attention.toFixed(2)}`);
  }
  { // ragdolling a student is reported to the coordinator (security), even
    // from a coasting unridden car; a slow shove is not
    const g = mkG();
    let hits = 0; g.onStudentHit = () => hits++;
    const ragged = new Set(); // real bump: one ragdoll at a time, student down after
    g.crowd = { bump: v => (Math.hypot(v.vx, v.vz) > 5.5 && !ragged.has(v) ? (ragged.add(v), 'ragdoll') : undefined) };
    const parked = g.spawn('hatch', 0, 30, 0), v = rider(g, 'hatch', 0, 0, 16);
    for (let t = 0; t < 5; t += 1 / 60) { g.drive(v, 1 / 60, {}); g.lod({ x: v.x, z: v.z }, 1 / 60); }
    ok('student ragdoll reported from ridden and coasting vehicles',
      hits >= 2 && parked.z > 34, `ragdoll reports ${hits}, shoved car z ${parked.z.toFixed(1)}`);
  }
}

// Run 29 (motion/pose/camera, crash + transitions): the bail ragdoll truncated
// dt at 0.033, so at 20 fps it ran in slow motion (3.55 s to get up vs 2.20 s
// at 60, wreck standing itself up before the rider), at 120/240 Hz it slid
// metres further, and shoulders/elbows/hips/knees had no ground test and sank
// 0.16 m under the floor. Mount/dismount blends were a fixed 0.35 s: mounting
// a bus from beside its middle slid the student 4.7 m through the hull at
// 20 m/s, legs statue-still.
{
  const { Ragdoll } = await import('../src/physics/ragdoll.js');
  const { makeStudent } = await import('../src/character.js');
  const flat = { groundAt: () => 0, collide: () => 0 };
  const runs = [];
  for (const fps of [20, 60, 120]) {
    const scene = new THREE.Scene(), rag = new Ragdoll(scene, flat), stu = makeStudent(undefined);
    scene.add(stu.root);
    let done = null, minY = 9, t = 0;
    rag.start({ owner: 'player', student: stu, x: 0, y: 0, z: 0, yaw: 0, vx: 0, vy: 2.4, vz: 12,
      onDone: (x, y, z) => { done = { x, z }; } });
    while (rag.active && t < 6) { rag.update(1 / fps); t += 1 / fps;
      if (rag.P) minY = Math.min(minY, ...Object.values(rag.P).map(p => p.y)); }
    runs.push({ fps, t, z: done?.z ?? -1, minY });
  }
  ok('bail ragdoll identical at 20/60/120 fps, no joint under floor',
    runs.every(r => Math.abs(r.t - runs[1].t) < 0.05 && Math.abs(r.z - runs[1].z) < 0.05 && r.minY >= 0),
    runs.map(r => `${r.fps}fps ${r.t.toFixed(2)}s z ${r.z.toFixed(2)} minY ${r.minY.toFixed(3)}`).join('; '));

  const { Player } = await import('../src/player.js');
  const sp = { groundAt: () => 0, heightAt: () => 0, slopeAt: () => null, gripAt: () => 1,
    cw: { add: () => ({}), remove() {} }, collide: () => 0, solidAt: () => -1,
    camBlocked: () => false, ceilingAt: () => 1e9 };
  const scene = new THREE.Scene();
  const p = new Player({ scene, camera: new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 2000),
    spatial: sp, look: undefined, dom: { addEventListener() {}, setPointerCapture() {} } });
  p.enabled = true;
  const gg = new Garage(scene, { vehicles: [] }, sp); p.garage = gg;
  const bus = new Vehicle('bus', '#c33', 0, 0, 0, 0); bus.id = 'bus'; gg.live.push(bus);
  p.place(1.4, 0, 0); p.update(1 / 60); p.mount(bus);
  let maxRoot = 0, prev = p.student.root.getWorldPosition(new THREE.Vector3());
  for (let i = 0; i < 120; i++) {
    p.keys.add('KeyW'); p.update(1 / 60);
    const r = p.student.root.getWorldPosition(new THREE.Vector3());
    if (i > 0 && p._trans) maxRoot = Math.max(maxRoot, r.distanceTo(prev) * 60);
    prev = r;
  }
  ok('bus mount slide capped near hurry speed, not 20 m/s through the hull',
    maxRoot < 9 && !p._trans && bus.v > 2,
    `peak root speed during blend ${maxRoot.toFixed(1)} m/s (was 21.5), bus v ${bus.v.toFixed(1)}`);
  let gripSpot = 0;
  for (const key of ['cycle', 'scooter', 'duke', 'guerrilla', 'hunter', 'mt15', 'rs457', 'panigale', 's1000rr']) { // no frame is drawn here, so nothing but the grip itself refreshes the bike
    const sx = 60 + (gripSpot++) * 40;
    const v = new Vehicle(key, '#c33', sx, 0, -58, 1); v.id = key; gg.live.push(v);
    p.vehicle = null; p._trans = null; p.keys.clear(); p.place(sx + 1, -58, 0); p.update(1 / 60); p.mount(v);
    for (let i = 0; i < 120 && !p.seated; i++) p.update(1 / 60);
    p.update(1 / 60);
    ok(`${key} hands reach the grips on the first seated step`, p.seated && p.gripError < 0.07, `err ${p.gripError?.toFixed(3)} m`);
    // Run 294: hands stay on the grips at speed, leaned both ways (ninja-hands stays dead).
    let maxErr = 0, maxSpd = 0;
    for (const steerKey of ['KeyD', 'KeyA']) {
      p.keys.clear(); p.keys.add('KeyW'); p.keys.add(steerKey);
      for (let i = 0; i < 100; i++) { p.update(1 / 60); maxErr = Math.max(maxErr, p.gripError ?? 9); maxSpd = Math.max(maxSpd, Math.abs(v.v)); }
    }
    p.keys.clear();
    ok(`${key} hands stay on grips at speed both turns (run 294)`, maxErr < 0.09 && maxSpd > 2.5,
      `max grip err ${maxErr.toFixed(3)} m, peak ${(maxSpd * 3.6).toFixed(0)} km/h, lean ${(v.lean * 57.3).toFixed(0)} deg`);
  }
}

// Run 35 (perf of the run 24-34 systems): crash candidates + crowd bump are
// once per drive() frame, not per physics substep; parked candidates come
// from a static grid; far live vehicles stop syncing; traffic obstacles are
// prefiltered to the camera; zombie replacements batch into one crowd scan.
// These probes pin the behaviour the optimisation must not change, and the
// scan counts it exists to cut.
{
  const { Spatial } = await import('../src/world/spatial.js');
  const { createZombie } = await import('../src/zombie.js');
  const mkG = () => {
    const world = { vehicles: [], areas: [], places: [], bounds: [-2000, -2000, 2000, 2000], roads: [] };
    return new Garage(new THREE.Scene(), world, new Spatial(world, () => 0, []));
  };
  { // candidate margin: at 30 m/s and 30 fps the car travels 1 m a frame;
    // a baked parked car ahead must still convert and shove, not be missed
    // by the once-a-frame candidate collection or the parked grid.
    const g = mkG();
    const rec = { key: 'hatch', x: 0, z: 60, h: 0, y: 0, color: '#888', id: 'p1', taken: false,
      im: { setMatrixAt() {}, instanceMatrix: {} } };
    rec.solids = hullPrisms(MODELS.hatch, 0, 0, 60, 0)
      .map(([pts, y0, y1]) => g.spatial.cw.add(pts, y0, y1, 'vehicle', { id: 'p1' }));
    // Filler parked records across the map so the grid is doing real work.
    for (let i = 0; i < 400; i++)
      g.parked.push({ key: 'sedan', x: -600 + (i % 40) * 30, z: -600 + Math.floor(i / 40) * 60, h: 0, y: 0, taken: false });
    g.parked.push(rec);
    const v = new Vehicle('hatch', '#c33', 0, 0, 0, 0);
    v.id = 'rider'; v.ridden = true; v.grounded = true; v.vz = 30; g.live.push(v);
    let bumps = 0;
    g.crowd = { bump: q => { if (q === v) bumps++; } }; // coasting cars bump too, on their own drive()
    let drives = 0;
    for (let t = 0; t < 4; t += 1 / 30) { g.drive(v, 1 / 30, {}); drives++; g.lod({ x: v.x, z: v.z }, 1 / 30); }
    const q = g.live.find(q => q !== v);
    ok('crash candidates at speed/low fps still convert; bump once per frame',
      rec.taken && q && q.z > 63 && bumps === drives,
      `taken ${rec.taken} other z ${q?.z.toFixed(1)} player z ${v.z.toFixed(1)} bumps ${bumps}/${drives} drives`);
  }
  { // far live vehicles skip sync in lod(); near ones sync the same frame
    const g = mkG();
    const far = g.spawn('hatch', 500, 500, 0);
    far.x += 3; // as if shoved while nobody was looking
    g.lod({ x: 0, z: 0 }, 1 / 60);
    const stale = Math.abs(far.root.position.x - 500) < 0.01;
    g.lod({ x: far.x, z: far.z }, 1 / 60);
    ok('far live vehicle skips lod sync, near syncs',
      stale && Math.abs(far.root.position.x - far.x) < 0.01,
      `root x stale ${stale} then ${far.root.position.x.toFixed(1)} vs x ${far.x.toFixed(1)}`);
  }
  { // traffic brakes for a live vehicle near the camera, ignores one far
    // from it (obstacle prefilter; the far one can only brake unseen cars)
    const mk = camZ => {
      const tr = new Traffic(new THREE.Scene(),
        { traffic: { lanes: [{ pts: [[0, -200], [0, 400]], v: 16, every: 30, kind: 'trunk', y: 0 }] } }, () => 0);
      tr.liveVehicles = [{ x: 0, z: 100, y: 0 }];
      let stoppedNear = false, passed = false;
      for (let t = 0; t < 20; t += 1 / 60) {
        tr.update(1 / 60, { x: 0, z: camZ }, []);
        for (const c of tr.cars) {
          if (c.z > 80 && c.z < 99 && c.v < 1) stoppedNear = true;
          if (c.z > 105 && c.v > 10) passed = true;
        }
      }
      return { stoppedNear, passed };
    };
    const near = mk(0), far = mk(-800);
    ok('traffic obstacle prefilter keeps near braking, drops far',
      near.stoppedNear && !far.stoppedNear && far.passed,
      `near stopped ${near.stoppedNear}, far stopped ${far.stoppedNear} passed ${far.passed}`);
  }
  { // zombie replacements batch: one crowd scan for the whole left-behind
    // horde (was one filter+sort per zombie, a 3 ms frame spike)
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const list = Array.from({ length: 1179 }, (_, i) => ({
      name: 'S' + i, x: (rnd() - 0.5) * 600, z: (rnd() - 0.5) * 600, y: 0, mode: 'walk',
      down: false, vendor: false, queue: false, smoke: false, engaged: false,
      poseKind: null, following: false, zombie: false,
    }));
    let reads = 0;
    const counted = new Proxy(list, {
      get(t, k, r) { if (typeof k === 'string' && /^\d+$/.test(k)) reads++; return Reflect.get(t, k, r); },
    });
    const player = { pos: { x: 0, y: 0, z: 0 }, vehicle: null, flying: false };
    const crowd = { follower: null, list: counted,
      cureZombie(p) { p.zombie = false; p.goto = null; p.mode = 'walk'; }, reactNear() {} };
    const sp = { groundAt: () => 0, heightAt: () => 0, solidAt: () => -1 };
    const z = createZombie({
      api: { cheats: new Set(['ZOMBIEPES']), panelOpen: false, missions: { active: false },
        cricket: { active: false }, setObjective() {}, setMarker() {}, refreshHud() {},
        place: () => ({ x: 100, z: 100 }) },
      state: { best: {} }, save() {}, say() {}, dialogue() {}, banner() {},
      player, crowd, spatial: sp, scene: new THREE.Scene(), sound: null,
      world: { places: [{ name: 'P', rank: 1 }] }, setFog() {},
    });
    z.start();
    const horde0 = z.score.horde;
    player.pos.x = 400; player.pos.z = 400; // drive across campus
    reads = 0;
    z.update(0.31, 'play');
    const scanReads = reads, horde1 = z.score.horde;
    z.stop();
    ok('zombie left-behind replacements batch into one crowd scan',
      horde0 === 11 && horde1 === 11 && scanReads < 3 * list.length &&
      list.every(p => !p.zombie),
      `horde ${horde0} -> ${horde1} in one tick, crowd reads ${scanReads} for ${list.length} students (was ~11 scans)`);
  }
}


// Run 38 (slice 2 motion/pose/camera, new systems): lunch formation chase,
// eat-circle settle + pose, zombie separation shove, bat/study pose timing.
// Real Crowd + real lunch/zombie modules, stepped in main-loop order
// (crowd.update, then gameplay system update).
{
  const { createLunch } = await import('../src/lunch.js');
  const { createZombie } = await import('../src/zombie.js');
  const { createAcademics } = await import('../src/academics.js');
  const { limbPose } = await import('../src/character.js');
  const sp = { groundAt: () => 0, heightAt: () => 0, solidAt: () => -1, collide: () => 0, camBlocked: () => false };
  const mkCrowd = (nStand = 30) => {
    const nodes = [], edges = [];
    for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) nodes.push([i * 10 - 100, j * 10 - 100]);
    const idx = (i, j) => i * 20 + j;
    for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) {
      if (i < 19) edges.push([idx(i, j), idx(i + 1, j), 3]);
      if (j < 19) edges.push([idx(i, j), idx(i, j + 1), 3]);
    }
    const spots = [];
    for (let i = 0; i < nStand; i++) spots.push({ k: 'stand', x: (i % 6) * 3 - 7, z: Math.floor(i / 6) * 3 - 6, y: 0, f: 0 });
    return new Crowd(new THREE.Scene(), { nav: { nodes, edges }, spots, places: [], spawn: { x: 0, z: 0 }, canopies: [] }, sp);
  };
  const camAt = p => ({ position: { x: p.x, y: 3, z: p.z - 8 }, getWorldDirection(v) { v.set(0, 0, 1); return v; } });
  const mkLunch = shop => {
    const crowd = mkCrowd();
    const acts = [];
    const player = { pos: { x: 0, y: 0, z: 0 }, facing: 0, vehicle: null, flying: false, creative: false,
      act: (k, s) => acts.push([k, s]), stopAct() {} };
    const api = { esc: s => s, inr: n => '' + n, panelOpen: false, setObjective() {}, setMarker() {},
      shops: { shops: [shop] },
      social: { friendship: () => 50, identity() {}, friendKey: p => p.name, follower: null, befriend() {} },
      rewardsOff: () => false, spend: () => true, gainXp() {}, refreshHud() {} };
    const lunch = createLunch({ api, state: { cash: 9999, hunger: 50, thirst: 50, energy: 50 },
      save() {}, say() {}, dialogue() {}, banner() {}, player, crowd, sound: null });
    const lead = crowd.list.find(p => p.mode === 'stand'); lead.x = 1; lead.z = 1;
    lunch.plan(lead);
    return { crowd, player, lunch, acts, members: crowd.list.filter(p => p.lunch) };
  };
  { // escort: formation holds at walk pace, closes on a sprint, settles on stop
    const { crowd, player, lunch, members } = mkLunch({ name: 'Far', x: 0, z: 400, r: 10 });
    const dt = 1 / 60;
    let walkLag = 0, sprintLag = 0;
    for (let t = 0; t < 22; t += dt) {
      player.pos.z += (t < 6 ? 2.6 : t < 18 ? 6.4 : 0) * dt;
      crowd.update(dt, camAt(player.pos), player.pos);
      lunch.update(dt, 'play');
      const lag = Math.max(...members.map(p => Math.hypot(p.x - player.pos.x, p.z - player.pos.z)));
      if (t > 5 && t < 6) walkLag = Math.max(walkLag, lag);
      if (t > 17 && t < 18) sprintLag = Math.max(sprintLag, lag);
    }
    ok('lunch escort holds formation at walk/sprint and settles',
      members.length === 3 && walkLag < 4.6 && sprintLag < 7 && members.every(p => p.speed === 0),
      `walkLag ${walkLag.toFixed(2)} m (was 5.0) sprintLag ${sprintLag.toFixed(2)} m (was 22.5) endSpeeds ${members.map(p => p.speed.toFixed(2))}`);
  }
  { // eat circle: everyone settles facing the centre, eating pose on, player act spans the meal
    const { crowd, player, lunch, acts, members } = mkLunch({ name: 'Here', x: 0, z: 2, r: 10 });
    const dt = 1 / 60;
    let settledAt = null;
    for (let t = 0; t < 12; t += dt) {
      crowd.update(dt, camAt(player.pos), player.pos);
      lunch.update(dt, 'play');
      if (settledAt == null && members.every(p => !p.goto && p.speed < 0.05)) settledAt = t;
    }
    const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
    const faceErr = Math.max(...members.map(p => Math.abs(wrap(Math.atan2(-p.x, -p.z) - p.facing))));
    ok('lunch eat circle settles facing centre with eat pose',
      settledAt != null && settledAt < 6 && faceErr < 0.1 && members.every(p => p.lunchEat) &&
        acts.some(([k, s]) => k === 'eat' && s >= 18),
      `settledAt ${settledAt?.toFixed(1)}s faceErr ${faceErr.toFixed(3)} lunchEat ${members.map(p => !!p.lunchEat)} playerActs ${JSON.stringify(acts)}`);
  }
  { // zombie converge: tags happen, but separation never slides anyone at sprint-plus speed
    const crowd = mkCrowd(60);
    crowd.list.forEach((p, i) => { if (p.mode === 'stand') { const a = i * 2.4, r = 15 + (i % 5) * 5; p.x = Math.cos(a) * r; p.z = Math.sin(a) * r; } });
    const player = { pos: { x: 0, y: 0, z: 0 }, vehicle: null, flying: false };
    const api = { cheats: new Set(['ZOMBIEPES']), panelOpen: false, missions: { active: false }, cricket: { active: false },
      lunch: { active: false }, academics: {}, setObjective() {}, setMarker() {}, refreshHud() {}, place: () => ({ x: 100, z: 100 }) };
    const z = createZombie({ api, state: { best: {} }, save() {}, say() {}, dialogue() {}, banner() {}, player, crowd,
      spatial: sp, scene: new THREE.Scene(), sound: null, world: { places: [{ name: 'P', rank: 1 }] }, setFog() {} });
    z.start();
    const dt = 1 / 60, prev = new Map();
    let maxStep = 0, tagAt = null;
    for (let t = 0; t < 20; t += dt) {
      crowd.update(dt, camAt(player.pos), player.pos);
      z.update(dt, 'play');
      if (tagAt == null && z.score.hearts < 3) tagAt = t;
      for (const p of crowd.list) {
        if (!p.zombie) continue;
        const pr = prev.get(p);
        if (pr) maxStep = Math.max(maxStep, Math.hypot(p.x - pr[0], p.z - pr[1]) / dt);
        prev.set(p, [p.x, p.z]);
      }
      if (tagAt != null && t > tagAt + 3) break;
    }
    ok('zombie shamble tags without separation slide',
      tagAt != null && maxStep < 5.5, `tagAt ${tagAt?.toFixed(1)}s maxStepSpeed ${maxStep.toFixed(2)} m/s (was 8.06)`);
    z.stop();
  }
  { // pose timing: bat crosses the contact zone on the press; study head-down spans the session
    let crossT = null;
    for (let t = 0; t < 0.55; t += 0.005) {
      const P = limbPose(0, 0, null, 0, 0, 0, { act: 'bat', actT: t, actAmt: 1 });
      if (crossT == null && P.torsoY < 0.34) crossT = t; // sweep > 0: bat through the zone
    }
    const acts = [];
    const acad = createAcademics({
      api: { esc: s => s, inr: n => '' + n, panelOpen: false, onPanelClose() {}, setObjective() {}, rewardsOff: () => false,
        missions: { active: false }, cricket: { active: false }, zombie: { active: false }, lunch: { active: false } },
      state: { cash: 0, energy: 90, hunger: 90, academics: { know: {}, exams: 0, bestGrade: null } },
      save() {}, say() {}, dialogue() {}, banner() {}, openPanel() {}, closePanel() {},
      player: { seat: {}, vehicle: null, creative: false, act: (k, s) => acts.push([k, s]), stopAct() {} },
      crowd: { reactNear() {} }, sound: null,
    });
    const started = acad.startStudy('dsa');
    ok('bat swing + study pose timing',
      crossT != null && crossT < 0.2 && started && acts.some(([k, s]) => k === 'phone' && s >= 24),
      `batZeroCross ${crossT?.toFixed(3)}s (was 0.31) studyActs ${JSON.stringify(acts)}`);
  }
}

// Run 40 (interior seats): no sitting through a partition, stand-up exits
// into clear space (not the desk in front), vacated occupant reseats.
{
  const { Player } = await import('../src/player.js');
  const dom = { addEventListener() {}, setPointerCapture() {} };
  const mk = sp => { const p = new Player({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 2000), spatial: sp, look: undefined, dom }); p.enabled = true; return p; };
  { // wall slab at x in [0.55, 0.71], seat beyond it at x=1.3: out of reach
    const sp = { groundAt: () => 0, heightAt: () => 0, slopeAt: () => null, gripAt: () => 1,
      cw: { add: () => ({}), remove() {} }, collide: () => 0, camBlocked: () => false, ceilingAt: () => 1e9,
      solidAt: (x, z, y) => (x > 0.55 && x < 0.71 && Math.abs(z) < 3 && y > 0 && y < 3 ? 1 : -1) };
    const p = mk(sp);
    p.benches = [[1.3, 0, 0, -Math.PI / 2, 1], [0, 0, -1.3, 0, 1]];
    p.place(0, 0, 0);
    const seat = p.benchNear(() => false, true);
    ok('seat through partition wall not offered, same-side seat is',
      !!seat && Math.abs(seat.z + 1.3) < 0.1, `seat ${JSON.stringify(seat)}`);
  }
  { // desk solid in front of the seat (z 0.1..0.6): exit must go backwards
    const desk = (x, z) => Math.abs(x) < 0.75 && z > 0.1 && z < 0.6;
    const sp = { groundAt: (x, z, maxY) => (desk(x, z) && maxY >= 0.78 ? 0.78 : 0), heightAt: () => 0,
      slopeAt: () => null, gripAt: () => 1, cw: { add: () => ({}), remove() {} },
      camBlocked: () => false, ceilingAt: () => 1e9, solidAt: () => -1,
      collide(pos, r) { if (!desk(pos.x, pos.z)) return 0; pos.z = 0.6 + r; return 0.5; } };
    const p = mk(sp);
    p.sit({ x: 0, y: 0, z: -0.3, yaw: 0, single: true });
    p.standUp();
    ok('stand up from desk seat exits backwards at floor level',
      !p.seat && p.pos.z < -0.8 && Math.abs(p.pos.y) < 0.01, `exit ${p.pos.x.toFixed(2)},${p.pos.y.toFixed(2)},${p.pos.z.toFixed(2)}`);
  }
  { // vacate: occupant steps out, then reseats once the player leaves
    const nodes = [[0, 6], [6, 6], [6, 0], [0, -6], [-6, 0]];
    const edges = nodes.map((_, i) => [i, (i + 1) % nodes.length]);
    const sp = { groundAt: () => 0, heightAt: () => 0, slopeAt: () => null, gripAt: () => 1,
      cw: { add: () => ({}), remove() {} }, collide: () => 0, solidAt: () => -1,
      camBlocked: () => false, ceilingAt: () => 1e9 };
    const crowd = new Crowd(new THREE.Scene(),
      { nav: { nodes, edges }, spots: [{ k: 'sit', x: 0, z: 0, y: 0, f: 0 }], places: [], spawn: { x: 0, z: 0 }, canopies: [] }, sp);
    const occ = crowd.list.find(q => q.mode === 'sit');
    const got = crowd.vacate(0, 0, 0);
    const cam = { position: new THREE.Vector3(0, 2, 8), getWorldDirection: v => v.set(0, 0, -1) };
    for (let t = 0; t < 3; t += 1 / 60) crowd.update(1 / 60, cam, { x: 0, y: 0, z: 0 }); // player in seat
    const steppedOut = Math.hypot(occ.x, occ.z) > 0.5 && occ.mode === 'walk';
    for (let t = 0; t < 12 && occ.mode !== 'sit'; t += 1 / 60) crowd.update(1 / 60, cam, { x: 5, y: 0, z: 5 }); // player gone
    ok('vacated occupant steps out and reseats after player leaves',
      got === occ && steppedOut && occ.mode === 'sit' && Math.hypot(occ.x, occ.z) < 0.2,
      `steppedOut ${steppedOut} final mode ${occ.mode} at ${occ.x.toFixed(2)},${occ.z.toFixed(2)}`);
  }
}

// Run 41 (seated camera in dense rows): own seat-back solid + march pad
// collapsed the camera to 0.16 m at default pitch, and low pitches clipped
// through seated neighbours (not collision solids). Rows at measured EC
// auditorium spacing (pitch 1.05, rise 0.12, seat solid top 1.0).
{
  const { Player } = await import('../src/player.js');
  const { Spatial } = await import('../src/world/spatial.js');
  const { boxPts } = await import('../src/physics/collide.js');
  const dom = { addEventListener() {}, setPointerCapture() {} };
  const mk = single => {
    const phys = [], npcs = [];
    for (const rz of single ? [-2.1, -1.05, 0, 1.05, 2.1, 3.15] : []) { // bench control: open air, no rows
      const y = rz / 1.05 * 0.12;
      for (let u = -2.28; u <= 2.29; u += 0.57) {
        phys.push([boxPts(u, rz, 0.59, 0.56), y, y + 1.0, 'solid']);
        if (Math.abs(rz) > 0.01 || Math.abs(u) > 0.01) npcs.push({ x: u, y, z: rz, mode: 'sit' });
      }
    }
    const sp = new Spatial({ places: [], bounds: [-2000, -2000, 2000, 2000], areas: [], roads: [] }, () => -0.01, phys);
    const p = new Player({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 2000), spatial: sp, dom });
    p.enabled = true; p.crowd = { list: npcs }; p.place(0, 3, 0);
    p.sit({ x: 0, y: 0, z: 0, yaw: Math.PI, single });
    return { p, npcs, sp };
  };
  let clipNpc = 0, clipSolid = 0, minHead = 1e9;
  for (const pitch of [-0.5, -0.2, 0, 0.24, 0.6]) for (let yi = 0; yi < 12; yi++) {
    const { p, npcs, sp } = mk(true);
    p.yaw = yi / 12 * Math.PI * 2; p.pitch = pitch;
    for (let i = 0; i < 180; i++) p.update(1 / 60);
    const c = p.camera.position;
    if (sp.camBlocked(c.x, c.y, c.z, 0)) clipSolid++;
    for (const n of npcs) {
      if (c.y > n.y && c.y < n.y + 1.3 && Math.hypot(c.x - n.x, c.z - n.z) < 0.3) clipNpc++;
      minHead = Math.min(minHead, Math.hypot(c.x - n.x, c.y - (n.y + 1.15), c.z - n.z));
    }
  }
  const { p: pd } = mk(true); pd.yaw = 0; pd.pitch = 0.24;
  for (let i = 0; i < 180; i++) pd.update(1 / 60);
  const { p: ps, npcs: ns } = mk(true);
  ns.push({ x: 0, y: 0.12, z: 0.95, mode: 'stand' }); // vacated occupant behind
  ps.yaw = 0; ps.pitch = 0.24;
  for (let i = 0; i < 180; i++) ps.update(1 / 60);
  const { p: pb } = mk(false); pb.yaw = 0; pb.pitch = 0.24;
  for (let i = 0; i < 180; i++) pb.update(1 / 60);
  ok('seated camera clears dense rows, bench stays wide',
    clipNpc === 0 && clipSolid === 0 && minHead > 0.35 && pd.distNow > 2 && ps.distNow < 0.8 && pb.distNow > 4,
    `clipNpc ${clipNpc} clipSolid ${clipSolid} minHead ${minHead.toFixed(2)} defaultDist ${pd.distNow.toFixed(2)} (was 0.16) standingBehind ${ps.distNow.toFixed(2)} benchDist ${pb.distNow.toFixed(2)}`);
}

// Run 300 (visual pass): EC spawn sits 0.3 m north of the Pixel Park wall,
// so turning to face the featured bikes marched the camera straight into
// the wall and collapsed it to 0.16 m inside the student's body (half the
// yaw circle at spawn measured 0.16-0.25 m). Near a wall the camera must
// slide sideways along it instead of collapsing; open air keeps the full
// distance and a corner still keeps the camera out of the body.
{
  const { Player } = await import('../src/player.js');
  const { Spatial } = await import('../src/world/spatial.js');
  const { boxPts } = await import('../src/physics/collide.js');
  const dom = { addEventListener() {}, setPointerCapture() {} };
  const mk = walls => {
    const phys = walls.map(([x, z, w, d]) => [boxPts(x, z, w, d), -1, 42, 'solid']);
    const sp = new Spatial({ places: [], bounds: [-2000, -2000, 2000, 2000], areas: [], roads: [] }, () => -0.01, phys);
    const p = new Player({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 2000), spatial: sp, dom });
    p.enabled = true; p.place(0, 0, Math.PI); p.yaw = Math.PI; p.pitch = 0.24; p.dist = 6.5; p.distNow = 6.5;
    for (let i = 0; i < 240; i++) p.update(1 / 60);
    return { p, sp };
  };
  const wall = mk([[0, -3.3, 60, 6]]); // wall face 0.3 m behind the student
  const corner = mk([[0, -3.3, 60, 6], [-3.3, 0, 6, 60]]);
  const open = mk([]);
  const blocked = [wall, corner, open].filter(({ p, sp }) => {
    const c = p.camera.position; return sp.camBlocked(c.x, c.y, c.z, 0);
  }).length;
  ok('camera slides along a wall instead of collapsing into the body',
    wall.p.distNow > 2.5 && corner.p.distNow > 1.2 && open.p.distNow > 6 && blocked === 0,
    `wall ${wall.p.distNow.toFixed(2)} (was 0.16) corner ${corner.p.distNow.toFixed(2)} open ${open.p.distNow.toFixed(2)} blocked ${blocked}`);
}

// Run 44 (date motion/interplay hunt): escort holds the beside slot at walk
// and sprint without gait sawtooth, chat pose flag + drink act span, arrival
// height gate, companions not barged by pushOut. Real Crowd + dating/lunch.
{
  const { createDating } = await import('../src/dating.js');
  const { createLunch } = await import('../src/lunch.js');
  globalThis.document = { querySelector: () => ({}) };
  const sp = { groundAt: () => 0, heightAt: () => 0, solidAt: () => -1, collide: () => 0, camBlocked: () => false };
  const mkCrowd = () => {
    const nodes = [], edges = [];
    for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) nodes.push([i * 10 - 100, j * 10 - 100]);
    const idx = (i, j) => i * 20 + j;
    for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) {
      if (i < 19) edges.push([idx(i, j), idx(i + 1, j), 3]);
      if (j < 19) edges.push([idx(i, j), idx(i, j + 1), 3]);
    }
    const spots = [];
    for (let i = 0; i < 30; i++) spots.push({ k: 'stand', x: (i % 6) * 3 - 7, z: Math.floor(i / 6) * 3 - 6, y: 0, f: 0 });
    return new Crowd(new THREE.Scene(), { nav: { nodes, edges }, spots, places: [], spawn: { x: 0, z: 0 }, canopies: [] }, sp);
  };
  const camAt = p => ({ position: { x: p.x, y: 3, z: p.z - 8 }, getWorldDirection(v) { v.set(0, 0, 1); return v; } });
  const mkDate = shop => {
    const crowd = mkCrowd(), acts = [];
    const player = { pos: { x: 0, y: 0, z: 0 }, facing: 0, vehicle: null, flying: false, creative: false, time: 0,
      act: (k, s) => acts.push([k, s]), stopAct: () => acts.push(['stop', 0]) };
    const api = { esc: s => s, inr: n => '' + n, panelOpen: false, panelKind: null, setObjective() {}, setMarker() {},
      shops: { shops: [shop] }, onPanelClose() {},
      social: { friendship: () => 50, identity() {}, friendKey: p => p.name, follower: null, setFollower() {}, befriend() {} },
      rewardsOff: () => false, spend: () => true, gainXp() {}, refreshHud() {} };
    const dating = createDating({ api, state: { cash: 9999, hunger: 50, thirst: 50, energy: 50 },
      save() {}, say() {}, dialogue() {}, banner() {},
      openPanel: k => { api.panelOpen = true; api.panelKind = k; },
      closePanel: () => { api.panelOpen = false; api.panelKind = null; },
      player, crowd, sound: null });
    const partner = crowd.list.find(p => p.mode === 'stand');
    partner.x = 1.3; partner.z = -0.2;
    dating.ask(partner);
    return { crowd, player, dating, partner, acts, api };
  };
  const dt = 1 / 60;
  { // escort: beside slot held at walk + sprint, steady gait, settles on stop
    const { crowd, player, dating, partner } = mkDate({ name: 'Far', x: 0, z: 400, r: 10 });
    let walkErr = 0, sprintErr = 0, walkMin = 9, sprintMin = 9;
    for (let t = 0; t < 24; t += dt) {
      player.pos.z += (t < 8 ? 2.6 : t < 20 ? 6.4 : 0) * dt;
      crowd.update(dt, camAt(player.pos), player.pos);
      dating.update(dt, 'play');
      const err = Math.hypot(partner.x - (player.pos.x + 1.3), partner.z - (player.pos.z - 0.2));
      if (t > 4 && t < 8) { walkErr = Math.max(walkErr, err); walkMin = Math.min(walkMin, partner.speed); }
      if (t > 16 && t < 20) { sprintErr = Math.max(sprintErr, err); sprintMin = Math.min(sprintMin, partner.speed); }
    }
    // Slot far off to the side (player teleports 25 m): partner must come,
    // not read longitudinal lag ~0 and stand still (economy probe catch).
    player.pos.x += 25;
    for (let t = 0; t < 5; t += dt) {
      crowd.update(dt, camAt(player.pos), player.pos);
      dating.update(dt, 'play');
    }
    const tpNear = Math.hypot(partner.x - player.pos.x, partner.z - player.pos.z);
    ok('date escort holds beside slot at walk/sprint, no gait sawtooth',
      walkErr < 0.35 && sprintErr < 0.35 && walkMin > 2 && sprintMin > 5.5 && tpNear < 2.5,
      `walkErr ${walkErr.toFixed(2)} sprintErr ${sprintErr.toFixed(2)} (was 0.54/1.63) minSpeed walk ${walkMin.toFixed(2)} sprint ${sprintMin.toFixed(2)} afterTp25 near ${tpNear.toFixed(2)}`);
  }
  { // chat: dateChat pose flag on, drink act spans, height gate blocks through-floor coffee
    const a = mkDate({ name: 'Here', x: 0, z: 2, r: 10 });
    for (let t = 0; t < 3; t += dt) { a.crowd.update(dt, camAt(a.player.pos), a.player.pos); a.dating.update(dt, 'play'); }
    const chatOk = a.dating.state?.phase === 'chat' && a.partner.dateChat === true &&
      a.acts.some(([k, s]) => k === 'drink' && s >= 30);
    const b = mkDate({ name: 'Here', x: 0, z: 2, r: 10 });
    b.player.pos.y = 8; // roof above the shop, partner below in 2D
    for (let t = 0; t < 2; t += dt) { b.crowd.update(dt, camAt(b.player.pos), b.player.pos); b.dating.update(dt, 'play'); }
    ok('date chat pose + drink span; no coffee through a floor',
      chatOk && b.dating.state?.phase === 'escort',
      `phase ${a.dating.state?.phase} dateChat ${!!a.partner.dateChat} acts ${JSON.stringify(a.acts)} heightPhase ${b.dating.state?.phase} (was chat)`);
  }
  { // pushOut: companions not barged, strangers still stumble
    const crowd = mkCrowd();
    crowd.playerSpeed = 6.4;
    const [a, b, c, d] = crowd.list.filter(p => p.mode === 'stand').slice(0, 4);
    a.date = true; b.lunch = true; crowd.follower = c;
    const shoved = {};
    for (const [p, label, x] of [[a, 'date', 200], [b, 'lunch', 250], [c, 'follower', 300], [d, 'stranger', 350]]) {
      p.x = x; p.z = 0; p.shoveCd = 0; p.stumbleT = 0;
      shoved[label] = crowd.pushOut({ x: x + 0.3, y: 0, z: 0 }, 0.32)?.shoved;
    }
    ok('pushOut spares date/lunch/follower, still barges strangers',
      !shoved.date && !shoved.lunch && !shoved.follower && shoved.stranger,
      JSON.stringify(shoved));
  }
  { // lunch escort with feed-forward: formation tighter than run 38, settles
    const crowd = mkCrowd();
    const player = { pos: { x: 0, y: 0, z: 0 }, facing: 0, vehicle: null, flying: false, creative: false,
      act() {}, stopAct() {} };
    const api = { esc: s => s, inr: n => '' + n, panelOpen: false, setObjective() {}, setMarker() {},
      shops: { shops: [{ name: 'Far', x: 0, z: 400, r: 10 }] },
      social: { friendship: () => 50, identity() {}, friendKey: p => p.name, follower: null, befriend() {} },
      rewardsOff: () => false, spend: () => true, gainXp() {}, refreshHud() {} };
    const lunch = createLunch({ api, state: { cash: 9999, hunger: 50, thirst: 50, energy: 50 },
      save() {}, say() {}, dialogue() {}, banner() {}, player, crowd, sound: null });
    const lead = crowd.list.find(p => p.mode === 'stand'); lead.x = 1; lead.z = 1;
    lunch.plan(lead);
    const members = crowd.list.filter(p => p.lunch);
    let walkLag = 0, sprintLag = 0;
    for (let t = 0; t < 22; t += dt) {
      player.pos.z += (t < 6 ? 2.6 : t < 18 ? 6.4 : 0) * dt;
      crowd.update(dt, camAt(player.pos), player.pos);
      lunch.update(dt, 'play');
      const lag = Math.max(...members.map(p => Math.hypot(p.x - player.pos.x, p.z - player.pos.z)));
      if (t > 5 && t < 6) walkLag = Math.max(walkLag, lag);
      if (t > 17 && t < 18) sprintLag = Math.max(sprintLag, lag);
    }
    ok('lunch escort feed-forward holds formation, settles',
      members.length === 3 && walkLag < 3.8 && sprintLag < 4.6 && members.every(p => p.speed === 0),
      `walkLag ${walkLag.toFixed(2)} (run 38: 4.14) sprintLag ${sprintLag.toFixed(2)} (run 38: 5.22)`);
  }
}

// Run 46: washroom interplay. Inside = baked room rect, not centre radius
// (corridor freshening through the wall, basin missed in deep rooms); a
// system starting mid-break cancels it; cancel never wipes a foreign
// objective; wandering in circles is not a break. Real EC baked data.
{
  const { createWashroom } = await import('../src/washroom.js');
  const world = JSON.parse(fs.readFileSync('public/data/ec/world.json', 'utf8'));
  const spots = world.spots.filter(sp => sp.k === 'wc');
  const signs = world.interior.signs.filter(sg => sg.text === 'WASHROOM');
  let door = null;
  for (const sp of spots) for (const sg of signs) {
    if (Math.abs(sg.y - 2.72 - sp.y) > 0.6) continue;
    const d = Math.hypot(sg.x - sp.x, sg.z - sp.z);
    if (!door || d < door.d) door = { sp, sg, d };
  }
  const rig = pos => {
    const state = { comfort: 30, energy: 50, breaks: 0 };
    const player = { pos: { ...pos }, vehicle: null, seat: null, act() {}, stopAct() {} };
    const api = { panelOpen: false, objective: null, setObjective(h) { this.objective = h; },
      gainXp() {}, refreshHud() {}, rewardsOff: () => false,
      missions: {}, cricket: {}, zombie: { active: false }, lunch: {}, academics: {}, seminar: {}, dating: {} };
    const wr = createWashroom({ api, state, save() {}, say() {}, player, world, sound: null });
    return { state, player, api, wr };
  };
  const ux = (door.sg.x - door.sp.x) / door.d, uz = (door.sg.z - door.sp.z) / door.d;
  const corr = rig({ x: door.sg.x + ux * 0.8, z: door.sg.z + uz * 0.8, y: door.sp.y });
  const corridorRefused = !corr.wr.nearest() && !corr.wr.use() && !corr.wr.active;
  // Deep room: at the basin wall, beyond the old 3.4 m radius, still inside.
  const deep = spots.reduce((a, b) => (b.hd > a.hd ? b : a));
  const basin = rig({ x: deep.x - Math.sin(deep.a) * (deep.hd - 0.4), z: deep.z + Math.cos(deep.a) * (deep.hd - 0.4), y: deep.y });
  const basinInside = !!basin.wr.nearest();
  const adj = rig({ x: deep.x + Math.cos(deep.a) * (deep.hw + 1), z: deep.z + Math.sin(deep.a) * (deep.hw + 1), y: deep.y });
  const adjacentRefused = !adj.wr.nearest();
  const zb = rig(door.sp); zb.wr.use(); zb.api.zombie.active = true; zb.api.setObjective('ZOMBIE WAVE 1');
  for (let t = 0; t < 5.2; t += 0.1) zb.wr.update(0.1, 'play');
  const zombieCancels = !zb.wr.active && zb.state.comfort === 30 && zb.api.objective === 'ZOMBIE WAVE 1';
  const circ = rig(door.sp); circ.wr.use();
  for (let t = 0; t < 5.2; t += 0.1) {
    circ.player.pos.x = door.sp.x + Math.cos(t * 2.2) * 1.5;
    circ.player.pos.z = door.sp.z + Math.sin(t * 2.2) * 1.5;
    circ.player.vel = { x: -Math.sin(t * 2.2) * 3.3, z: Math.cos(t * 2.2) * 3.3 }; // sprint laps
    circ.wr.update(0.1, 'play');
  }
  const circlesCancel = !circ.wr.active && circ.state.comfort === 30 && circ.state.breaks === 0;
  const okRig = rig(door.sp); okRig.wr.use();
  okRig.player.pos.x += 0.8; // shuffle to the basin, then stay
  for (let t = 0; t < 5.2; t += 0.1) okRig.wr.update(0.1, 'play');
  const completes = okRig.state.comfort === 100 && okRig.state.breaks === 1 && okRig.api.objective === null;
  ok('washroom rect/busy/objective/stay-put (run 46)',
    spots.every(sp => sp.hw > 0 && sp.hd > 0) && corridorRefused && basinInside && adjacentRefused &&
    zombieCancels && circlesCancel && completes,
    `door ${door.d.toFixed(2)} m from centre, deep hd ${deep.hd}, corridor ${corridorRefused}, basin ${basinInside}, adjacent ${adjacentRefused}, zombie ${zombieCancels}, circles ${circlesCancel}, completes ${completes}`);
}

// Run 47: nearestStudent fallback (seated/vendor-past search) ran a full
// hypot scan of the crowd twice a frame whenever nobody standing was in
// reach. Axis-reject + squared distance; semantics unchanged.
{
  const far = Array.from({ length: 1200 }, (_, i) => ({ name: `Far ${i}`, id: i + 10, x: 100 + i, z: 100, y: 0, mode: 'walk' }));
  const seated = { name: 'Seated S.', id: 2, x: 1.5, z: 0, y: 0, mode: 'sit' };
  const vendor = { name: 'Vendor V.', id: 3, x: 0.5, z: 0, y: 0, mode: 'stand', vendor: true };
  const upstairs = { name: 'Up U.', id: 4, x: 0.2, z: 0, y: 3.4, mode: 'sit' };
  const list = [...far, vendor, upstairs, seated];
  const player = { pos: { x: 0, z: 0, y: 0 }, vel: { x: 0, z: 0 }, creative: false, vehicle: null, facing: 0, act() {} };
  const api = { esc: x => x, inr: n => 'Rs' + n, campus: 'ec', rewardsOff: () => false,
    earn() {}, gainXp() {}, setMarker() {}, refreshHud() {}, shops: { ITEMS: {} } };
  // Fake crowd.nearest honouring the real contract (includeSit, height
  // gate, down/asleep/poseKind excluded): nearest overall here is the
  // vendor, so social must fall back to the seated student past them.
  const fakeNearest = (x, z, maxD, opts = {}) => {
    let best = null, bd = maxD * maxD;
    for (const p of list) {
      if (p.down || p.asleep || p.poseKind) continue;
      if (p.mode === 'sit' && !opts.includeSit) continue;
      if (opts.y != null && Math.abs(p.y - opts.y) > 2.2) continue;
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    return best ? { p: best, dist: Math.sqrt(bd) } : null;
  };
  const soc = createSocial({ api, state: { friends: {}, talks: 0, attention: 0 }, save() {}, say() {},
    dialogue() {}, banner() {}, openPanel() {}, closePanel() {}, player,
    crowd: { list, nearest: fakeNearest, react() {}, disengage() {} },
    sound: { blip() {}, sting() {} }, place: () => null });
  const hit = soc.nearestStudent();
  player.pos.x = -500; // nobody in reach: the common per-frame case
  const none = soc.nearestStudent();
  ok('nearestStudent seated past vendor, floor-gated, none fast-path (run 47)',
    hit?.p === seated && Math.abs(hit.dist - 1.5) < 1e-9 && none === null,
    `hit ${hit?.p.name} dist ${hit?.dist} none ${none} over ${list.length}`);
}

// Run 59: Muse interplay — lunch/coffee routing, friendship sync, seek
// gating/tracking, walk guards, RR whereabouts/show.
{
  const RR = new Set(['BE Block','MRD Block','Golden Jubilee Block','PES Lawn','Sutta Galli Road','G Block','F Block','PES Boys Hostel','PES Food Court','South Thindies','Admission Enquiry','PES University Cricket Ground','Hosakerahalli Lake']);
  const mk = (over = {}) => {
    const p = { name: 'Muse', x: 0, y: 0, z: 0, mode: 'stand', cast: true, ...over.p };
    const rec = { dialogue: [], befriend: [], follower: 'unset', lunch: null, date: null, marker: null };
    const state = { muse: { met: 1, talks: 0, walks: 0, gifts: 0, selfies: 0, bond: 20, days: 1, lastSeen: Date.now() }, inventory: {} };
    const player = { pos: { x: 18, y: 0, z: 0 }, facing: 0, time: 0, vehicle: null, flying: false, seat: null, act() {} };
    const api = { esc: s => s, rewardsOff: () => false, gainXp() {}, panelOpen: false,
      social: { follower: null, setFollower(q) { rec.follower = q; this.follower = q; }, befriend(q, d) { rec.befriend.push(d); } },
      lunch: { active: false, has: () => false, plan(q) { rec.lunch = q; return true; } },
      dating: { active: false, has: () => false, ask(q) { rec.date = q; return true; } },
      missions: { active: false }, zombie: { active: false },
      setMarker(x, z, name) { rec.marker = name; }, onPanelClose() {}, ...over.api };
    const mu = createMuse({ api, state, save() {}, say() {}, banner() {},
      dialogue: (who, line) => rec.dialogue.push(line), openPanel() {}, closePanel() {},
      player, crowd: { cast: [p], engage() {}, disengage() {}, react() {}, groundAt: () => 0 },
      sound: { blip() {} }, place: n => RR.has(n) ? { x: 1, z: 2, name: n } : null, getHour: () => 10 });
    return { mu, p, rec, state, player, api };
  };
  { const { mu, p, rec } = mk(); mu.actOn('lunch'); mu.actOn('date');
    ok('muse panel lunch/coffee route to systems (run 59)', rec.lunch === p && rec.date === p, `lunch ${rec.lunch?.name} date ${rec.date?.name}`); }
  { const { mu, rec } = mk(); mu.actOn('talk');
    ok('muse bond feeds generic friendship for dating gate (run 59)', rec.befriend.length === 1 && rec.befriend[0] === 2, `befriend ${rec.befriend}`); }
  for (const [label, over] of [['badminton active', { api: { badminton: { active: true } } }],
      ['lunch active', { api: { lunch: { active: true, has: () => false, plan() {} } } }],
      ['seminar active', { api: { seminar: { active: true } } }],
      ['she is queued', { p: { queue: {} } }], ['she is seated', { p: { mode: 'sit' } }],
      ['she is sport opponent', { p: { badminton: true } }]]) {
    const { mu, p, rec } = mk(over); mu.update(91, 'play');
    ok(`muse seek gated: ${label} (run 59)`, !p.goto && rec.dialogue.length === 0, `goto ${JSON.stringify(p.goto)} lines ${rec.dialogue.length}`);
  }
  { const { mu, p, rec, player } = mk(); mu.update(91, 'play');
    const sought = !!p.goto;
    player.pos.x = 24; player.pos.z = 6; mu.update(0.5, 'play');
    const tracked = p.goto && Math.hypot(p.goto.x - 24, p.goto.z - 6) < 0.01;
    p.x = 22; p.z = 5; const before = rec.dialogue.length; mu.update(0.5, 'play');
    const greeted = rec.dialogue.length === before + 1 && !p.goto;
    mu.update(0.5, 'play');
    ok('muse seek tracks moving player, greets on arrival once (run 59)',
      sought && tracked && greeted && rec.dialogue.length === before + 1,
      `sought ${sought} tracked ${tracked} greeted ${greeted} lines ${rec.dialogue.length}`); }
  for (const [label, over] of [['queued', { queue: {} }], ['sport opponent', { tt: true }], ['poseKind', { poseKind: 'pillion' }]]) {
    const { mu, rec } = mk({ p: over }); mu.actOn('walk');
    ok(`muse walk refused while ${label} (run 59)`, rec.follower === 'unset', `follower ${rec.follower?.name ?? rec.follower}`);
  }
  { const { mu, rec } = mk(); const where = mu.whereabouts(); mu.actOn('show');
    ok('muse RR whereabouts/show use RR places (run 59)',
      !/library|plaza/.test(where) && RR.has(rec.marker) && !rec.dialogue.some(l => /Mittu|Biscuit|Rani|Sheru/.test(l)),
      `where ${where} marker ${rec.marker} line ${rec.dialogue[0]}`); }
}


// Run 60: animals interplay — F yield on cooldown, rewards gate, cheapest
// food, follow drop conditions, cat scatter states, pigeon roost, greet
// gating, NPC traffic sense.
{
  const mk = (over = {}) => {
    let hour = over.hour ?? 10, n = 0;
    const state = { animals: { bonds: {}, pets: 0, feeds: 0 }, inventory: { ...(over.inv ?? {}) } };
    const player = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, z: 0 }, vehicle: null, flying: false, seat: null };
    const rec = { say: [] };
    const api = { campus: 'ec', gainXp() {}, rewardsOff: () => !!over.rewardsOff,
      zombie: { active: !!over.zombie }, missions: { active: !!over.missions }, panelOpen: false };
    const an = createAnimals({ scene: new THREE.Scene(), world: {}, player,
      crowd: { list: over.crowd ?? [] },
      spatial: { groundAt: () => 0, collide() {}, solidAt: () => -1 },
      api, state, save() {}, say: m => rec.say.push(m), dialogue() {},
      place: name => ({ x: (n += 60), z: 0, name }), sound: { blip() {} },
      getHour: () => hour, traffic: over.traffic ?? null });
    return { an, state, player, rec, api, setHour: h => { hour = h; } };
  };
  const at = (m, a, dx = 1.2) => { m.player.pos.x = a.x + dx; m.player.pos.z = a.z; m.player.pos.y = a.y; };
  { const m = mk(), dog = m.an.list[0]; at(m, dog); dog.petCd = 10;
    ok('animal on pet cooldown yields F to other systems (run 60)', m.an.nearest() === null, `near ${m.an.nearest()?.a.name}`);
    dog.petCd = 0;
    ok('animal claims F again off cooldown (run 60)', m.an.nearest()?.a === dog, `near ${m.an.nearest()?.a.name}`); }
  { const m = mk({ rewardsOff: true, inv: { bun: 1 } }), dog = m.an.list[0]; at(m, dog);
    m.an.interact();
    ok('creative/cheats: no bond farm, food not consumed (run 60)',
      m.an.bond(dog) === 0 && m.state.inventory.bun === 1 && m.state.animals.feeds === 0 && m.state.animals.pets === 0,
      `bond ${m.an.bond(dog)} bun ${m.state.inventory.bun} feeds ${m.state.animals.feeds}`); }
  { const m = mk({ inv: { biryani: 1, puff: 1, bun: 1 } });
    ok('feeding picks cheapest food in bag (run 60)', m.an.foodInBag() === 'puff', `food ${m.an.foodInBag()}`); }
  { const m = mk(), dog = m.an.list[0]; at(m, dog, 10);
    dog.state = 'follow'; dog.t = 30; dog.followT = 30; dog.followWho = null;
    m.player.vehicle = { x: m.player.pos.x, z: m.player.pos.z, y: 0, v: 0, yaw: 0, m: { name: 'car' } };
    m.an.update(0.1, 'play');
    ok('follow drops when player mounts vehicle (run 60)', dog.state !== 'follow', `state ${dog.state}`); }
  { const m = mk(), dog = m.an.list[0]; at(m, dog, 90);
    dog.state = 'follow'; dog.t = 30; dog.followT = 30; dog.followWho = null;
    m.an.update(0.1, 'play');
    ok('follow drops after player teleports away (run 60)', dog.state !== 'follow', `state ${dog.state}`); }
  { const stu = { x: 0, y: 0, z: 0, mode: 'sit', down: false };
    const m = mk({ crowd: [stu] }), dog = m.an.list.find(a => a.pers === 'shadow');
    stu.x = dog.x + 3; stu.z = dog.z; at(m, dog, 8);
    dog.state = 'follow'; dog.t = 30; dog.followWho = stu;
    m.an.update(0.1, 'play');
    ok('shadow dog drops a student who sat down (run 60)', dog.state !== 'follow' && !dog.followWho, `state ${dog.state}`); }
  for (const st of ['wander', 'sleep']) {
    const m = mk(), cat = m.an.list.find(a => a.kind === 'cat');
    cat.state = st; cat.t = 30; at(m, cat, 1.8); m.player.vel = { x: 4, z: 0 };
    m.an.update(0.1, 'play');
    ok(`charging scatters a ${st} cat (run 60)`, cat.state === 'flee', `state ${cat.state}`); }
  { const m = mk({ hour: 23.5 });
    m.player.pos.x = m.an.birds[0].home.x; m.player.pos.z = m.an.birds[0].home.z;
    for (let i = 0; i < 40; i++) m.an.update(0.25, 'play');
    const grounded = m.an.birds.filter(b => b.state === 'peck').length;
    const roosted = m.an.birds.filter(b => b.state === 'roost' || b.y > b.home.y + 3).length;
    m.setHour(7);
    for (let i = 0; i < 60; i++) m.an.update(0.25, 'play');
    const back = m.an.birds.filter(b => b.state === 'peck' || b.state === 'land').length;
    ok('pigeons roost at night, return at dawn (run 60)', grounded === 0 && roosted > 0 && back > 0,
      `pecking ${grounded} roosted ${roosted} back ${back}`); }
  { const m = mk({ zombie: true }), dog = m.an.list[0];
    m.state.animals.bonds[dog.id] = 60; dog.state = 'idle'; dog.t = 30; dog.greetCd = 0; dog.followT = 0;
    at(m, dog, 15); m.an.update(0.1, 'play');
    ok('bonded greet does not fire during zombie outbreak (run 60)', dog.followT === 0 && m.rec.say.length === 0,
      `followT ${dog.followT} say ${m.rec.say.length}`); }
  { const car = { x: 0, y: 0, z: 0, v: 8, heading: 0, m: 'hatch' };
    const m = mk({ traffic: { cars: [car] } }), dog = m.an.list[0];
    car.x = dog.x + 4; car.z = dog.z; at(m, dog, 30);
    dog.state = 'idle'; dog.t = 30;
    m.an.update(0.1, 'play');
    ok('animal darts from NPC traffic, not just player vehicle (run 60)', dog.state === 'flee', `state ${dog.state}`); }
}


// Run 61: living world — deterministic calendar, gathering join once/day,
// rewards gate, busy members handed back, nobody stolen.
{
  const fri = calendarFor(new Date(2026, 11, 25)); // a Friday
  const fri2 = calendarFor(new Date(2026, 11, 25));
  ok('calendar is deterministic for a date (run 61)', fri.event.id === fri2.event.id && fri.weather === fri2.weather, `${fri.event.id}/${fri.weather}`);
  const week = [0,1,2,3,4,5,6].map(d => calendarFor(new Date(2026, 11, 20 + d)).event);
  ok('every weekday has a campus day in its pool (run 61)', week.every((e, d) => e.days.includes(d)), week.map(e => e.id).join(','));
  const july = Array.from({length: 31}, (_, i) => calendarFor(new Date(2026, 6, i + 1)).weather);
  ok('monsoon month drizzles sometimes (run 61)', july.includes('drizzle'), [...new Set(july)].join(','));
  const mk = (over = {}) => {
    let hour = over.hour ?? 17;
    const cast = ['Aarav Mehta','Diya Nair','Kabir Singh','Ananya Rao','Rohan Shetty','Priya Menon']
      .map((name, i) => ({ name, x: 6 + i * 3, z: 4, y: 0, mode: 'walk', goto: null, path: null, wait: 0, holdT: 0 }));
    if (over.busyFirst) cast[0].engaged = true;
    const state = { life: { joins: 0, joined: {}, lastDay: '' }, energy: 50 };
    const player = { pos: { x: 0, y: 0, z: 0 }, vehicle: null, flying: false, seat: null };
    const rec = { xp: 0, befriended: [], released: [], dialogue: [] };
    const api = { esc: x => x, panelOpen: false, rewardsOff: () => !!over.rewardsOff,
      gainXp: n => { rec.xp += n; }, setMarker() {},
      social: { follower: null, befriend: (p, d) => rec.befriended.push([p.name, d]) },
      zombie: { active: !!over.zombie }, missions: { active: false } };
    const crowd = { cast, release: p => { rec.released.push(p.name); p.mode = 'walk'; }, react() {} };
    const life = createLife({ scene: new THREE.Scene(), player, crowd, api, state, save() {},
      say() {}, dialogue: (w, t) => rec.dialogue.push([w, t]), banner() {},
      place: name => ({ x: 0, z: 0, name }), sound: { blip() {} }, getHour: () => hour });
    life.debugForce('golden');
    return { life, cast, state, player, rec, api, setHour: h => { hour = h; } };
  };
  const step = (m, secs) => { for (let t = 0; t < secs; t += 0.25) {
    // mock goto arrival: walk members toward their slots
    for (const p of m.cast) if (p.goto) { const dx = p.goto.x - p.x, dz = p.goto.z - p.z, d = Math.hypot(dx, dz);
      if (d < 0.4) { p.x = p.goto.x; p.z = p.goto.z; p.goto = null; } else { p.x += dx / d * 0.45; p.z += dz / d * 0.45; } }
    m.life.update(0.25, 'play'); } };
  { const m = mk(); step(m, 16); // member pick is date-seeded; far members need the walk
    ok('gathering forms with cast in a circle (run 61)', (m.life.gathering?.members.length ?? 0) >= 3 && m.life.gathering.arrived >= 3,
      JSON.stringify(m.life.gathering)); }
  { const m = mk({ busyFirst: true }); step(m, 2);
    ok('engaged cast member is never recruited (run 61)', !m.life.gathering?.members.includes('Aarav Mehta'),
      JSON.stringify(m.life.gathering?.members)); }
  { const m = mk(); step(m, 14);
    ok('standing in the circle joins once, pays XP+friendship (run 61)',
      m.life.joinedToday() && m.state.life.joins === 1 && m.rec.xp === 12 && m.rec.befriended.length >= 3 && m.state.energy === 58,
      `joins ${m.state.life.joins} xp ${m.rec.xp} friends ${m.rec.befriended.length} energy ${m.state.energy}`);
    step(m, 14);
    ok('joining does not farm a second time same day (run 61)', m.state.life.joins === 1 && m.rec.xp === 12,
      `joins ${m.state.life.joins} xp ${m.rec.xp}`); }
  { const m = mk({ rewardsOff: true }); step(m, 14);
    ok('creative/cheats: moment happens, no rewards, not marked joined (run 61)',
      !m.life.joinedToday() && m.rec.xp === 0 && m.rec.befriended.length === 0,
      `joined ${m.life.joinedToday()} xp ${m.rec.xp}`); }
  { const m = mk(); step(m, 6);
    const member = m.cast.find(p => p.life); member.engaged = true; step(m, 1);
    ok('member who becomes busy is handed back, circle keeps the rest (run 61)',
      !member.life && !m.life.gathering?.members.includes(member.name) && (m.life.gathering?.members.length ?? 0) >= 2,
      JSON.stringify(m.life.gathering?.members)); }
  { const m = mk(); step(m, 4); m.setHour(20); step(m, 1);
    ok('circle dissolves after its window, members released (run 61)',
      m.life.gathering === null && m.cast.every(p => !p.life) && m.rec.released.length >= 3,
      `released ${m.rec.released.length}`); }
  { const m = mk({ zombie: true }); step(m, 4);
    ok('no gathering during a zombie outbreak (run 61)', m.life.gathering === null, JSON.stringify(m.life.gathering)); }
  { const m = mk(); m.player.pos.x = 30; step(m, 6);
    ok('no join progress from outside the circle (run 61)', !m.life.joinedToday() && m.life.joinProgress === 0,
      `progress ${m.life.joinProgress}`); }
}


// Run 62: life interplay — gathering members must not be stolen by other
// recruiters, no circle on the pitch during an innings, no rain indoors,
// rewards-off join does not repeat its dialogue.
{
  const { createLunch } = await import('../src/lunch.js');
  const { createDating } = await import('../src/dating.js');
  const { createBadminton } = await import('../src/badminton.js');
  const { createTableTennis } = await import('../src/tabletennis.js');
  const { createCarrom } = await import('../src/carrom.js');
  const person = (name, x, z, over = {}) => ({ name, x, z, y: 0, mode: 'stand', goto: null, path: null, wait: 0, holdT: 0, cast: true, ...over });
  const baseApi = () => ({ esc: s => s, inr: n => '' + n, panelOpen: false, setObjective() {}, setMarker() {},
    shops: { shops: [{ name: 'Canteen', x: 0, z: 30, r: 10 }] },
    social: { friendship: () => 50, identity() {}, friendKey: p => p.name, follower: null, setFollower() {}, befriend() {} },
    rewardsOff: () => false, spend: () => true, gainXp() {}, refreshHud() {} });
  const player = { pos: { x: 0, y: 0, z: 0 }, facing: 0, vehicle: null, flying: false, seat: null, creative: false,
    place(x, z) { this.pos.x = x; this.pos.z = z; }, act() {}, stopAct() {} };
  { // lunch extras: nearest students are gathering members — skip them
    const lead = person('Lead', 1, 1);
    const g1 = person('Gather One', 2, 0, { life: true }), g2 = person('Gather Two', -2, 0, { life: true });
    const f1 = person('Free One', 6, 0), f2 = person('Free Two', -6, 0);
    const crowd = { list: [lead, g1, g2, f1, f2], cast: [lead, g1, g2, f1, f2], react() {}, disengage() {} };
    const lunch = createLunch({ api: baseApi(), state: { cash: 9999 }, save() {}, say() {}, dialogue() {}, banner() {}, player, crowd, sound: null });
    lunch.plan(lead);
    ok('lunch extras never steal gathering members (run 62)',
      lunch.active && !g1.lunch && !g2.lunch && f1.lunch && f2.lunch,
      `gather lunch ${!!g1.lunch}/${!!g2.lunch} free ${!!f1.lunch}/${!!f2.lunch}`); }
  { // dating: a gathering member refuses coffee until the circle ends
    const partner = person('Gather Date', 1, 0, { life: true });
    const crowd = { list: [partner], cast: [partner], react() {}, disengage() {} };
    const dating = createDating({ api: baseApi(), state: { cash: 9999 }, save() {}, say() {}, dialogue() {}, banner() {},
      openPanel() {}, closePanel() {}, player, crowd, sound: null });
    const asked = dating.ask(partner);
    ok('coffee date never steals a gathering member (run 62)', !asked && !partner.date && !dating.active,
      `asked ${asked} date ${!!partner.date}`); }
  { // sports: nearest student is in a gathering — opponent is the free one
    const mkSport = (create, extra) => {
      const g = person('Gather Opp', 5.26, 0.21, { life: true });
      const f = person('Free Opp', 8, 4);
      const crowd = { list: [g, f], cast: [g, f], follower: null, react() {}, disengage() {} };
      const api = { ...baseApi(), place: () => ({ x: 5.26, z: 0.21, name: 'Open-Air Theatre' }) };
      const sport = create({ api, state: { cash: 9999 }, save() {}, say() {}, dialogue() {}, banner() {},
        player: { ...player, pos: { x: 0, y: 0, z: 0 }, place(x, z) { this.pos.x = x; this.pos.z = z; } },
        crowd, scene: new THREE.Scene(), sound: null, spatial: { heightAt: () => 0 }, ...extra });
      return { sport, g, f };
    };
    const b = mkSport(createBadminton, {});
    b.sport.start();
    ok('badminton opponent never steals a gathering member (run 62)',
      b.sport.score.opponent === 'Free Opp' && !b.g.badminton, `opp ${b.sport.score.opponent}`);
    const furn = kind => ({ world: { interior: { furn: [[kind, 0, 0, 0, 0]] } } });
    const t = mkSport(createTableTennis, furn('tt'));
    t.g.x = 0.5; t.g.z = 0.5; t.f.x = 6; t.f.z = 6;
    t.sport.start();
    ok('table-tennis opponent never steals a gathering member (run 62)',
      t.sport.score.opponent === 'Free Opp' && !t.g.tt, `opp ${t.sport.score.opponent}`);
    const c = mkSport(createCarrom, furn('carrom'));
    c.g.x = 0.5; c.g.z = 0.5; c.f.x = 6; c.f.z = 6;
    c.sport.start();
    ok('carrom opponent never steals a gathering member (run 62)',
      c.sport.score.opponent === 'Free Opp' && !c.g.carrom, `opp ${c.sport.score.opponent}`); }
  { // life vs cricket + rain indoors + rewards-off repeat
    const mkLife = over => {
      const cast = ['A One','B Two','C Three','D Four'].map((name, i) => person(name, 6 + i * 3, 4, { mode: 'walk' }));
      const state = { life: { joins: 0, joined: {}, lastDay: '' }, energy: 50 };
      const rec = { dialogue: [] };
      const api = { esc: x => x, panelOpen: false, rewardsOff: () => !!over.rewardsOff, gainXp() {}, setMarker() {},
        social: { follower: null, befriend() {} }, zombie: { active: false }, missions: { active: false },
        cricket: { active: !!over.cricket } };
      const scene = new THREE.Scene();
      const life = createLife({ scene, player: { pos: { x: 0, y: 0, z: 0 }, vehicle: null, flying: false, seat: null },
        crowd: { cast, release() {}, react() {} }, api, state, save() {}, say() {},
        dialogue: (w, t) => rec.dialogue.push([w, t]), banner() {}, place: name => ({ x: 0, z: 0, name }),
        sound: { blip() {} }, getHour: () => 17,
        spatial: { groundAt: () => 0, solidAt: () => -1, ceilingAt: () => over.ceiling ?? Infinity } });
      life.debugForce(over.event ?? 'golden', over.weather);
      return { life, cast, rec, scene, api };
    };
    const step = (m, secs) => { for (let t = 0; t < secs; t += 0.25) {
      for (const p of m.cast) if (p.goto) { const dx = p.goto.x - p.x, dz = p.goto.z - p.z, d = Math.hypot(dx, dz);
        if (d < 0.4) { p.x = p.goto.x; p.z = p.goto.z; p.goto = null; } else { p.x += dx / d * 0.45; p.z += dz / d * 0.45; } }
      m.life.update(0.25, 'play'); } };
    { const m = mkLife({ event: 'match', cricket: true }); step(m, 4);
      ok('no gathering on the pitch during an innings (run 62)', m.life.gathering === null,
        JSON.stringify(m.life.gathering)); }
    { const m = mkLife({ event: 'match' }); step(m, 4);
      const formed = !!m.life.gathering; m.api.cricket.active = true; step(m, 1);
      ok('innings starting dissolves the match-day circle (run 62)', formed && m.life.gathering === null && m.cast.every(p => !p.life),
        `formed ${formed} after ${JSON.stringify(m.life.gathering)}`); }
    { const m = mkLife({ rewardsOff: true }); step(m, 30);
      const joins = m.rec.dialogue.filter(d => d[0] === 'Golden-evening adda').length;
      ok('rewards-off join dialogue does not repeat every 6 s (run 62)', joins <= 1, `join dialogues ${joins}`); }
    { const m = mkLife({ weather: 'drizzle', ceiling: 3.2 }); step(m, 1);
      const rain = m.scene.getObjectByName('life-drizzle');
      ok('monsoon drizzle does not rain indoors (run 62)', rain && !rain.visible, `visible ${rain?.visible}`); }
    { const m = mkLife({ weather: 'drizzle' }); step(m, 1);
      const rain = m.scene.getObjectByName('life-drizzle');
      ok('monsoon drizzle still rains outdoors (run 62)', rain && rain.visible, `visible ${rain?.visible}`); }
  }
}



// Run 63: street life beyond the gate — districts at real places, chai
// stall + regulars, commuter rhythm, and a cow traffic brakes for.
{
  const mk = (over = {}) => {
    let hour = over.hour ?? 9;
    const places = { 'Beratena Agrahara Metro': { x: 0, z: 0, name: 'Beratena Agrahara Metro' },
      'Electronic City Metro': { x: 140, z: 0, name: 'Electronic City Metro' },
      'Campus Entrance': { x: 0, z: 42, name: 'Campus Entrance' } };
    const world = { roads: [{ kind: 'primary', w: 14, pts: [[-90, 20], [90, 20]] }] };
    const state = { cash: 200, hunger: 50, thirst: 50, energy: 50, inventory: {},
      street: { chais: 0, cowBond: 0, cowPets: 0 } };
    const player = { pos: { x: 0, y: 0, z: 0 }, vehicle: null, flying: false, seat: null, held: null, act() {} };
    const rec = { dialogue: [], say: [], vendors: [], xp: 0 };
    const api = { campus: 'ec', esc: x => x, panelOpen: false, panelKind: null,
      rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
      boost() {}, refreshHud() {}, zombie: { active: false }, missions: { active: false } };
    const crowd = { addVendor: o => { rec.vendors.push(o); return over.noVendor ? null : { p: { name: o.name }, ...o }; } };
    const spatial = { groundAt: () => 0, solidAt: () => -1, collide() {} };
    const street = createStreet({ scene: new THREE.Scene(), world, player, crowd, spatial, api, state,
      save() {}, spend: n => { if (state.cash < n) return false; state.cash -= n; return true; },
      say: t => rec.say.push(t), dialogue: (w, t) => rec.dialogue.push([w, t]),
      openPanel: (kind, html) => { api.panelKind = kind; api.panelOpen = true; rec.panelHtml = html; }, closePanel() {},
      place: name => places[name] ?? null, sound: { blip() {} }, getHour: () => hour, traffic: over.traffic ?? null });
    return { street, state, player, rec, api, world, setHour: h => { hour = h; } };
  };
  const step = (m, secs) => { for (let t = 0; t < secs; t += 0.1) m.street.update(0.1, 'play'); };
  { const m = mk();
    ok('street districts form at real places with commuters + vendor (run 63)',
      m.street.districts.length === 3 && m.street.commuters.length === 16 && !!m.street.stall &&
      m.rec.vendors.length === 1 && m.street.cow?.name === 'Lakshmi',
      `districts ${m.street.districts.length} commuters ${m.street.commuters.length} cow ${m.street.cow?.name}`);
    const pts = m.street.districts.flatMap(d => [d.centre, ...d.waypoints]);
    ok('stall + commuter waypoints stand clear of the carriageway (run 63)',
      pts.every(q => roadClearance(m.world, q.x, q.z).clearance > 0.5),
      `min clearance ${Math.min(...pts.map(q => roadClearance(m.world, q.x, q.z).clearance)).toFixed(2)}`); }
  { const m = mk({ noVendor: true });
    ok('stall far from campus crowd still gets a vendor body (run 63)',
      !!m.street.stall.vendorBody && m.street.stall.vendorName.includes('Raju'),
      `vendorBody ${!!m.street.stall.vendorBody} name ${m.street.stall.vendorName}`); }
  { const m = mk(); m.player.pos.x = m.street.stall.front.x; m.player.pos.z = m.street.stall.front.z;
    const before = m.street.commuters.map(c => [c.x, c.z]); step(m, 6);
    const moved = m.street.commuters.filter((c, i) => Math.hypot(c.x - before[i][0], c.z - before[i][1]) > 1).length;
    ok('peak-hour commuters stream past the stall (run 63)', m.street.peak() && moved >= 3, `moved ${moved}`);
    m.setHour(1); step(m, 0.2);
    const visible = m.street.commuters.filter(c => c.group.visible).length;
    ok('night thins the street out (run 63)', m.street.night() && visible <= 6, `visible ${visible}`); }
  { const m = mk(); m.player.pos.x = m.street.stall.front.x; m.player.pos.z = m.street.stall.front.z;
    ok('F at the stall counter opens the chai panel (run 63)',
      m.street.nearest()?.kind === 'stall' && m.street.interact() && m.api.panelKind === 'street',
      `panel ${m.api.panelKind}`);
    const cash0 = m.state.cash, thirst0 = m.state.thirst;
    ok('buying chai pays, restores thirst, counts the regular (run 63)',
      m.street.buy('tea') && m.state.cash === cash0 - 15 && m.state.thirst > thirst0 && m.state.street.chais === 1,
      `cash ${m.state.cash} thirst ${m.state.thirst} chais ${m.state.street.chais}`);
    m.state.street.chais = 9; const cash1 = m.state.cash;
    ok('tenth chai is on the house for a regular (run 63)',
      m.street.buy('tea') && m.state.cash === cash1 && m.state.street.chais === 10,
      `cash ${m.state.cash} chais ${m.state.street.chais}`);
    m.setHour(1);
    ok('stall shutter is down at night (run 63)', !m.street.buy('tea') && m.street.interact() &&
      m.rec.dialogue.some(d => /Shutter down/.test(d[1])), JSON.stringify(m.rec.dialogue.at(-1))); }
  { const m = mk(); const cow = m.street.cow;
    m.player.pos.x = cow.x + 60; m.player.pos.z = cow.z;
    m.street.debugCross(); step(m, 2);
    const crossing = cow.state === 'cross' && m.street.obstacles().length === 1;
    step(m, 90);
    ok('cow ambles across the road and grazes the far verge (run 63)',
      crossing && cow.state === 'graze' && Math.abs(cow.z - cow.b.z) < 2 && m.street.obstacles().length === 0,
      `state ${cow.state} z ${cow.z.toFixed(1)} target ${cow.b.z.toFixed(1)}`); }
  { const world = { traffic: { lanes: [{ pts: [[-90, 20], [90, 20]], v: 12, every: 200, kind: 'other' }] } };
    const traffic = new Traffic(new THREE.Scene(), world, () => 0);
    const car = traffic.cars[0]; car.s = 60; car.v = 12;
    let minV = 99, maxX = -99;
    for (let t = 0; t < 8; t += 1 / 30) {
      traffic.update(1 / 30, { x: 0, z: 20 }, [{ x: 0, z: 20, y: 0 }]);
      minV = Math.min(minV, car.v); maxX = Math.max(maxX, car.x);
    }
    ok('traffic brakes and waits for the cow (run 63)', minV < 2 && maxX < -3,
      `minV ${minV.toFixed(1)} closest x ${maxX.toFixed(1)}`); }
  { const m = mk(); const cow = m.street.cow;
    m.player.pos.x = cow.x + 1.5; m.player.pos.z = cow.z;
    m.state.inventory = { biryani: 1, puff: 1 };
    ok('feeding the cow takes the cheapest food and builds bond (run 63)',
      m.street.nearest()?.kind === 'cow' && m.street.interact() && m.state.street.cowBond === 8 &&
      !m.state.inventory.puff && m.state.inventory.biryani === 1,
      `bond ${m.state.street.cowBond} inv ${JSON.stringify(m.state.inventory)}`);
    ok('greeted cow yields F on cooldown (run 63)', m.street.nearest() === null, `near ${m.street.nearest()?.kind}`); }
  { const m = mk({ rewardsOff: true }); const cow = m.street.cow;
    m.player.pos.x = cow.x + 1.5; m.player.pos.z = cow.z; m.state.inventory = { puff: 1 };
    m.street.interact();
    ok('creative/cheats: cow affection only, no bond, food kept (run 63)',
      m.state.street.cowBond === 0 && m.state.inventory.puff === 1,
      `bond ${m.state.street.cowBond} inv ${JSON.stringify(m.state.inventory)}`); }
  { const m = mk(); m.player.pos.x = m.street.stall.front.x; m.player.pos.z = m.street.stall.front.z;
    step(m, 1);
    const c = m.street.commuters[0];
    m.player.vehicle = { x: c.x - 3, z: c.z, v: 9 };
    const before = Math.hypot(c.x - m.player.vehicle.x, c.z - m.player.vehicle.z);
    step(m, 0.5);
    const after = Math.hypot(c.x - m.player.vehicle.x, c.z - m.player.vehicle.z);
    ok('commuter steps out of a fast vehicle way (run 63)', after > before + 0.5,
      `dist ${before.toFixed(1)} -> ${after.toFixed(1)}`); }
}

// Run 64: street interplay — solidity, traffic sense, regulars' rules.
{
  const mk = (over = {}) => {
    let hour = over.hour ?? 9;
    const places = { 'Beratena Agrahara Metro': { x: 0, z: 0, name: 'Beratena Agrahara Metro' },
      'Electronic City Metro': { x: 140, z: 0, name: 'Electronic City Metro' },
      'Campus Entrance': { x: 0, z: 42, name: 'Campus Entrance' } };
    const world = { roads: [{ kind: 'primary', w: 14, pts: [[-90, 20], [90, 20]] }] };
    const state = { cash: 200, hunger: 50, thirst: 50, energy: 50, inventory: {},
      street: { chais: 0, cowBond: 0, cowPets: 0 } };
    const player = { pos: { x: 0, y: 0, z: 0 }, vehicle: null, flying: false, seat: null, held: null, act() {} };
    const rec = { dialogue: [], say: [], vendors: [], xp: 0, panelHtml: '' };
    const api = { campus: 'ec', esc: x => x, panelOpen: false, panelKind: null,
      rewardsOff: () => false, gainXp: n => { rec.xp += n; },
      boost() {}, refreshHud() {}, zombie: { active: false }, missions: { active: false } };
    const crowd = { addVendor: o => { rec.vendors.push(o); return over.noVendor ? null : { p: { name: o.name }, ...o }; } };
    const spatial = { groundAt: () => 0, solidAt: () => -1, collide() {} };
    const street = createStreet({ scene: new THREE.Scene(), world, player, crowd, spatial, api, state,
      save() {}, spend: n => { if (state.cash < n) return false; state.cash -= n; return true; },
      say: t => rec.say.push(t), dialogue: (w, t) => rec.dialogue.push([w, t]),
      openPanel: (kind, html) => { api.panelKind = kind; api.panelOpen = true; rec.panelHtml = html; }, closePanel() {},
      place: name => places[name] ?? null, sound: { blip() {} }, getHour: () => hour, traffic: over.traffic ?? null });
    return { street, state, player, rec, api, world, setHour: h => { hour = h; } };
  };
  const step = (m, secs) => { for (let t = 0; t < secs; t += 0.1) m.street.update(0.1, 'play'); };
  { const m = mk(); const cow = m.street.cow;
    const pos = { x: cow.x + 0.2, y: 0, z: cow.z };
    m.street.pushOut?.(pos);
    const dCow = Math.hypot(pos.x - cow.x, pos.z - cow.z);
    const pos2 = { x: m.street.stall.centre.x, y: 0, z: m.street.stall.centre.z };
    m.street.pushOut?.(pos2);
    const dStall = Math.hypot(pos2.x - m.street.stall.centre.x, pos2.z - m.street.stall.centre.z);
    ok('cow and chai stall are solid on foot (run 64)', dCow >= 0.9 && dStall >= 1.1,
      `cow ${dCow.toFixed(2)} stall ${dStall.toFixed(2)}`); }
  { const m = mk(); const cow = m.street.cow;
    m.player.pos.x = cow.x; m.player.pos.z = cow.z;
    // Real Vehicle, not a plain object: the mock masked the getter-only
    // `v.v = 0` crash Ivy hit on device (run 80).
    const veh = new Vehicle('duke', '#c33', cow.x - 0.5, cow.z, Math.PI / 2, 0);
    veh.ridden = true; veh.vx = 9; veh.vz = 0;
    m.player.vehicle = veh;
    step(m, 0.3);
    const d = Math.hypot(veh.x - cow.x, veh.z - cow.z);
    ok('your vehicle stops for the cow, not through her (run 64)',
      d >= 1.5 && Math.abs(veh.v) < 1, `dist ${d.toFixed(2)} v ${veh.v}`); }
  { const car = { x: 0, z: 0, v: 10 };
    const m = mk({ traffic: { cars: [car] } });
    m.player.pos.x = m.street.stall.front.x; m.player.pos.z = m.street.stall.front.z;
    step(m, 0.2);
    const c = m.street.commuters[0];
    car.x = c.x - 3; car.z = c.z;
    const before = Math.hypot(c.x - car.x, c.z - car.z);
    step(m, 0.5);
    const after = Math.hypot(c.x - car.x, c.z - car.z);
    ok('commuter steps out of ambient traffic too (run 64)', after > before + 0.5,
      `dist ${before.toFixed(1)} -> ${after.toFixed(1)}`); }
  { const m = mk(); m.state.street.chais = 9; const cash0 = m.state.cash;
    const bun = m.street.buy('bun');
    const afterBun = { cash: m.state.cash, chais: m.state.street.chais };
    const tea = m.street.buy('tea');
    ok('bun nippat is not a chai: paid, count kept, tenth chai still free (run 64)',
      bun && afterBun.cash === cash0 - 25 && afterBun.chais === 9 &&
      tea && m.state.cash === cash0 - 25 && m.state.street.chais === 10,
      `afterBun ${JSON.stringify(afterBun)} cash ${m.state.cash} chais ${m.state.street.chais}`); }
  { const m = mk(); m.state.street.chais = 9; m.state.cash = 0;
    m.player.pos.x = m.street.stall.front.x; m.player.pos.z = m.street.stall.front.z;
    m.street.openStall();
    ok('tenth free chai is clickable with an empty wallet (run 64)',
      /data-street-buy="tea"(?![^>]*disabled)/.test(m.rec.panelHtml) && /FREE|on the house/i.test(m.rec.panelHtml),
      m.rec.panelHtml.slice(0, 200)); }
  { const m = mk(); const cow = m.street.cow;
    m.player.pos.x = cow.x + 60; m.player.pos.z = cow.z;
    m.street.debugCross(); step(m, 0.2);
    cow.midPause = true; cow.paused = false; // she will stop mid-road to think — once
    step(m, 90);
    ok('cow mid-road pause happens once, she still crosses (run 64)',
      cow.state === 'graze' && Math.abs(cow.z - cow.b.z) < 2,
      `state ${cow.state} z ${cow.z.toFixed(1)} target ${cow.b.z.toFixed(1)} paused ${cow.paused}`); }
  { const m = mk({ noVendor: true });
    m.player.pos.x = m.street.stall.front.x; m.player.pos.z = m.street.stall.front.z;
    step(m, 0.2);
    const dayVis = m.street.stall.vendorBody.group.visible;
    m.setHour(1); step(m, 0.2);
    ok('fallback vendor goes home when the shutter drops (run 64)',
      dayVis && !m.street.stall.vendorBody.group.visible,
      `day ${dayVis} night ${m.street.stall.vendorBody.group.visible}`); }
}

// Run 65: student story arcs — chapters stage, choices warm, finales read
// differently, nobody is stolen, gossip travels.
{
  const person = (name, x, z) => ({ name, x, z, y: 0, mode: 'walk', facing: 0, speed: 0, holdT: 0, wait: 0, cast: true });
  const mk = (over = {}) => {
    const cast = ['Kabir Singh', 'Aditya Verma', 'Aarav Mehta', 'Diya Nair', 'Priya Menon', 'Arjun Patel',
      'Ananya Rao', 'Sneha Kulkarni', 'Rohan Shetty', 'Meera Joshi', 'Ishita Sharma', 'Vikram Reddy', 'Muse']
      .map((n, i) => person(n, 4 + i, 6));
    const rec = { dialogue: [], xp: 0, befriended: [], panel: null, banner: null, released: [] };
    let hour = over.hour ?? 17, panelKind = null; const closeHooks = [];
    const state = { story: { arcs: {}, witnessed: 0, finales: 0 } };
    const player = { pos: { x: 0, y: 0, z: 0 }, vehicle: null, flying: false, seat: null };
    const crowd = { cast, react() {}, release: p => rec.released.push(p.name),
      ...(over.route ? { route: () => [] } : {}) };
    const api = { esc: s => String(s), get panelOpen() { return !!panelKind; },
      get panelKind() { return panelKind; },
      zombie: { get active() { return !!over.zombie; } },
      missions: { get active() { return !!over.mission; } },
      life: { get gathering() { return over.gathering ?? null; } },
      rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; return !!over.levelUp; },
      social: { follower: null, befriend: (p, d) => rec.befriended.push([p.name, d]) },
      onPanelClose: fn => closeHooks.push(fn), setMarker() {} };
    const story = createStory({ world: null, spatial: { groundAt: () => 0, solidAt: () => -1 },
      player, crowd, api, state, save() {}, say() {},
      dialogue: (who, text) => rec.dialogue.push([who, text]),
      banner: (s, b, sub) => { rec.banner = [s, b, sub]; },
      place: name => ({ x: 0, z: 0, name }), sound: { blip() {} }, getHour: () => hour,
      openPanel: (kind, html) => { panelKind = kind; rec.panel = html; },
      closePanel: () => { const k = panelKind; panelKind = null; closeHooks.forEach(fn => fn(k)); } });
    const step = secs => { for (let t = 0; t < secs; t += 0.25) {
      // Model the real crowd (npc.js): sendGoal converts to goto{life:true}
      // for the final hop; a walker with no goto/sendGoal and no wait
      // resumes routine — holdT alone does not hold anyone (run 66).
      for (const p of cast) {
        if (p.wait > 0) p.wait -= 0.25;
        if (p.sendGoal && !p.stuckSim) { p.goto = { x: p.sendGoal.x, z: p.sendGoal.z, facing: p.sendGoal.facing, hold: 30, life: true }; p.sendGoal = null; }
        const g = p.goto;
        if (g && !p.stuckSim) { const d = Math.hypot(g.x - p.x, g.z - p.z);
          if (d < 0.3) { p.x = g.x; p.z = g.z; p.holdT = Math.max(p.holdT, g.hold ?? 0); p.goto = null; }
          else { p.x += (g.x - p.x) / d * 0.45; p.z += (g.z - p.z) / d * 0.45; } }
        else if (p.story && !p.sendGoal && !(p.wait > 0) && !p.stuckSim) p.x += 0.45; // routine walks off
      }
      story.update(0.25, 'play'); } };
    return { story, cast, state, player, rec, api, step, setHour: h => { hour = h; },
      closePanel: () => { const k = panelKind; panelKind = null; closeHooks.forEach(fn => fn(k)); },
      get panelKind() { return panelKind; } };
  };
  const playChapter = (m, choice) => { m.step(30); const ph = m.story.scene?.phase; m.story.choose(choice); return ph; };

  { const m = mk(); m.story.debugForce('rivalry'); m.step(1);
    ok('story chapter stages with the pair summoned (run 65)',
      m.story.scene?.arc === 'rivalry' && m.cast[0].story && m.cast[1].story, JSON.stringify(m.story.scene)); }
  { const m = mk(); m.cast[0].engaged = true; m.story.debugForce('rivalry'); m.step(6);
    ok('engaged cast member is never summoned into a scene (run 65)', m.story.scene === null, JSON.stringify(m.story.scene)); }
  { const m = mk(); m.story.debugForce('library');
    const ph = playChapter(m, 2);
    ok('witnessed chapter: lines, choice panel, bridge warms +2, XP + friendship (run 65)',
      ph === 'choice' && m.rec.dialogue.length >= 4 && m.state.story.arcs.library.chapter === 1 &&
      m.state.story.arcs.library.warmth === 2 && m.rec.xp === 10 && m.rec.befriended.length === 2 &&
      !m.cast[2].story && m.story.scene === null,
      `phase ${ph} lines ${m.rec.dialogue.length} prog ${JSON.stringify(m.state.story.arcs.library)} xp ${m.rec.xp}`); }
  { const m = mk(); m.story.debugForce('library'); m.step(30);
    m.story.choose(9); // invalid choice is ignored, scene waits
    const stillChoice = m.story.scene?.phase === 'choice';
    m.closePanel(); // Esc = let them sort it out: releases, no progress
    ok('Esc lets them sort it out: no progress, pair released (run 65)',
      stillChoice && m.story.scene === null && m.state.story.witnessed === 0 && !m.cast[2].story,
      `stillChoice ${stillChoice} witnessed ${m.state.story.witnessed}`); }
  { const m = mk(); // full arc: 4 chapters bridged -> warm finale, season 2
    for (let c = 0; c < 4; c++) { m.story.debugForce('senior'); playChapter(m, 2); }
    const pr = m.state.story.arcs.senior;
    ok('full arc finale: warm ending, season rolls, finales counted (run 65)',
      m.state.story.finales === 1 && pr.season === 2 && pr.chapter === 0 &&
      /legacy/.test(m.rec.banner?.[2] ?? ''), `prog ${JSON.stringify(pr)} banner ${JSON.stringify(m.rec.banner)}`); }
  { const m = mk(); // backing one side repeatedly -> cooler ending than bridging
    for (let c = 0; c < 4; c++) { m.story.debugForce('banner'); playChapter(m, 0); }
    ok('one-sided choices cool the ending (run 65)',
      m.state.story.finales === 1 && !/bigger, brighter/.test(m.rec.banner?.[2] ?? ''),
      `banner ${JSON.stringify(m.rec.banner)}`); }
  { const m = mk({ rewardsOff: true }); m.story.debugForce('recipe'); playChapter(m, 2);
    ok('rewards-off: story advances, no XP/friendship paid (run 65)',
      m.state.story.arcs.recipe.chapter === 1 && m.rec.xp === 0 && m.rec.befriended.length === 0,
      `xp ${m.rec.xp} friends ${m.rec.befriended.length}`); }
  { const m = mk(); m.story.debugForce('code'); playChapter(m, 2);
    m.cast[12].x = 3; m.cast[12].z = 3; // Muse near the player hears the gossip
    m.step(140);
    ok('gossip travels after a witnessed chapter (run 65)',
      m.rec.dialogue.some(([, text]) => /Did you hear/.test(text)) && !m.rec.dialogue.some(([, text]) => /let the moment pass/.test(text)),
      JSON.stringify(m.rec.dialogue.slice(-2))); }
  { const m = mk(); m.player.swimming = true; m.story.debugForce('rivalry'); m.step(6);
    const inWater = m.story.scene; m.player.swimming = false; m.step(6);
    ok('no chapter starts while the player swims; it waits for them on the shore', inWater === null && !!m.story.scene,
      `in water ${JSON.stringify(inWater)} ashore ${JSON.stringify(m.story.scene)}`); }
  { const m = mk({ hour: 23 }); m.step(6);
    ok('no chapters stage at night (run 65)', m.story.scene === null, JSON.stringify(m.story.scene)); }
  { const m = mk(); m.story.debugForce('rivalry'); m.step(2);
    m.player.pos.x = 80; m.step(2); // walk away unwitnessed
    ok('unwitnessed scene dissolves without progress (run 65)',
      m.story.scene === null && (m.state.story.arcs.rivalry?.chapter ?? 0) === 0 && !m.cast[0].story,
      `scene ${JSON.stringify(m.story.scene)}`); }
  { const m = mk(); const html = m.story.diaryHtml();
    ok('phone diary lists all six arcs with progress (run 65)',
      (html.match(/gp-row/g) ?? []).length === 6 && /Campus stories/.test(html) && /data-story-show/.test(html),
      html.slice(0, 120)); }

  // Run 66 interplay: routed pair held in scene, panel orphan, timeouts,
  // gathering overlap, finale/level-up banner.
  { const m = mk({ route: true }); m.story.debugForce('library'); m.step(30);
    const ph = m.story.scene?.phase;
    const dA = Math.hypot(m.cast[2].x, m.cast[2].z), dB = Math.hypot(m.cast[3].x, m.cast[3].z);
    m.step(30); // player reads the choice panel slowly; pair must stay put
    const dA2 = Math.hypot(m.cast[2].x, m.cast[2].z), dB2 = Math.hypot(m.cast[3].x, m.cast[3].z);
    ok('routed pair is held in the scene through lines and choice (run 66)',
      ph === 'choice' && dA < 2.6 && dB < 2.6 && dA2 < 2.6 && dB2 < 2.6 && m.story.scene?.phase === 'choice',
      `phase ${ph} d ${dA.toFixed(1)}/${dB.toFixed(1)} -> ${dA2.toFixed(1)}/${dB2.toFixed(1)}`); }
  { const over = {}; const m = mk(over); m.story.debugForce('library'); m.step(30);
    const wasChoice = m.story.scene?.phase === 'choice' && m.panelKind === 'story';
    over.zombie = true; m.step(1); // zombie mode starts over the choice panel
    ok('zombie start mid-choice closes the panel, no orphan (run 66)',
      wasChoice && m.story.scene === null && m.panelKind === null && m.state.story.witnessed === 0,
      `wasChoice ${wasChoice} panel ${m.panelKind} scene ${JSON.stringify(m.story.scene)}`); }
  { const m = mk(); m.cast[1].stuckSim = true; // Aditya never arrives
    m.story.debugForce('rivalry'); m.step(200);
    ok('stuck summon dissolves instead of locking the cast forever (run 66)',
      m.story.scene?.arc !== 'rivalry' && !m.cast[0].story && !m.cast[1].story,
      `scene ${JSON.stringify(m.story.scene)} story ${m.cast[0].story}/${m.cast[1].story}`); }
  { const over = {}; const m = mk(over); m.story.debugForce('library'); m.step(10);
    const inLines = m.story.scene?.phase === 'lines';
    over.mission = true; m.step(200); // player busy nearby for minutes
    ok('lines held by a busy player dissolve, no progress (run 66)',
      inLines && m.story.scene === null && (m.state.story.arcs.library?.chapter ?? 0) === 0 && !m.cast[2].story,
      `inLines ${inLines} scene ${JSON.stringify(m.story.scene)}`); }
  { const m = mk({ gathering: { x: 0, z: 0, members: [] } });
    m.story.debugForce('library'); m.step(6);
    ok('no scene stages on top of a gathering at the same place (run 66)',
      m.story.scene === null, JSON.stringify(m.story.scene)); }
  { const m = mk({ levelUp: true });
    for (let c = 0; c < 4; c++) { m.story.debugForce('senior'); playChapter(m, 2); }
    ok('finale banner still carries the level-up it overwrote (run 66)',
      /STORY COMPLETE/.test(m.rec.banner?.[0] ?? '') && /level/i.test(m.rec.banner?.[2] ?? ''),
      JSON.stringify(m.rec.banner)); }
}

// Run 67: Muse remembers your deeds — notebook, talk mentions, bond gifts.
{
  const mk = (over = {}) => {
    const p = { name: 'Muse', x: 0, y: 0, z: 0, mode: 'stand', cast: true };
    const rec = { dialogue: [], banner: [], say: [], panel: null, xp: 0 };
    const state = { muse: { met: 1, talks: 3, walks: 0, gifts: 0, selfies: 0, bond: 10, days: 2, lastSeen: Date.now() },
      inventory: {}, level: 2, fines: 0, lunches: 0, missionsDone: [],
      animals: { bonds: {}, pets: 0, feeds: 0 }, street: { chais: 0, cowBond: 0, cowPets: 0 },
      academics: { know: {}, exams: 0, bestGrade: null }, badminton: { matches: 0, wins: 0, bestRally: 0 },
      tabletennis: { matches: 0, wins: 0, bestRally: 0 }, carrom: { boards: 0, wins: 0, queens: 0 },
      story: { arcs: {}, witnessed: 0, finales: 0 }, life: { joins: 0, joined: {}, lastDay: '' },
      dating: { dates: 0, best: 0 }, seminars: { attended: 0, best: 0, nextAt: 0 }, ...over.state };
    const player = { pos: { x: 1.6, y: 0, z: 0 }, facing: 0, time: 0, vehicle: null, flying: false, seat: null, act() {} };
    const api = { esc: s => String(s).replace(/</g, '&lt;'), rewardsOff: () => !!over.rewardsOff,
      gainXp(x) { rec.xp += x; }, panelOpen: false,
      social: { follower: null, setFollower() {}, befriend() {} },
      lunch: { active: false, has: () => false, plan() {} }, dating: { active: false, has: () => false, ask() {} },
      missions: { active: false }, zombie: { active: false },
      setMarker() {}, onPanelClose() {} };
    const mu = createMuse({ api, state, save() {}, say: t => rec.say.push(t),
      banner: (...a) => rec.banner.push(a), dialogue: (who, line) => rec.dialogue.push(line),
      openPanel: (kind, html) => { rec.panel = { kind, html }; }, closePanel: () => { rec.panel = null; },
      player, crowd: { cast: [p], engage() {}, disengage() {}, react() {}, groundAt: () => 0 },
      sound: { blip() {} }, place: n => n === 'Plaza' ? { x: 1, z: 2, name: n } : null, getHour: () => 10 });
    return { mu, p, rec, state, player, api };
  };
  { const { mu, state } = mk(); state.animals.feeds = 5; state.academics.exams = 2; // pre-existing deeds
    mu.observe?.();
    ok('first observe baselines old deeds, no flood (run 67)',
      Array.isArray(state.muse.notes) && state.muse.notes.length === 0 && state.muse.seen && typeof state.muse.seen === 'object',
      `notes ${JSON.stringify(state.muse.notes)} pending ${JSON.stringify(state.muse.pending)}`); }
  { const { mu, state, rec } = mk(); mu.observe?.();
    state.animals.feeds = 1; state.badminton.wins = 1; mu.observe?.();
    const noted = (state.muse.notes ?? []).length;
    mu.actOn('talk');
    const spokeDeed = rec.dialogue.some(l => /dog|animal|fed|badminton|match/i.test(l));
    mu.actOn('talk');
    ok('new deeds are noted and she mentions one per talk, once each (run 67)',
      noted === 2 && spokeDeed && (state.muse.pending ?? []).length === 0,
      `notes ${noted} lines ${JSON.stringify(rec.dialogue)} pending ${JSON.stringify(state.muse.pending)}`); }
  { const { mu, state } = mk(); mu.observe?.();
    for (let i = 1; i <= 40; i++) { state.animals.feeds = i; mu.observe?.(); }
    ok('notebook is capped, pending queue is capped (run 67)',
      (state.muse.notes ?? []).length === 30 && (state.muse.pending ?? []).length === 6,
      `notes ${state.muse.notes?.length} pending ${state.muse.pending?.length}`); }
  { const { mu, state, rec } = mk(); mu.observe?.(); state.muse.bond = 14;
    mu.actOn('talk'); // +2 bond crosses 15
    const got = (state.inventory.chocolate ?? 0) === 1 && (state.muse.milestones ?? []).includes(15);
    mu.actOn('talk'); mu.actOn('talk');
    ok('bond 15 gift: chocolate once, never farmed (run 67)',
      got && state.inventory.chocolate === 1 && rec.banner.length >= 1,
      `inv ${JSON.stringify(state.inventory)} milestones ${JSON.stringify(state.muse.milestones)} banner ${JSON.stringify(rec.banner)}`); }
  { const over = { rewardsOff: true }; const { mu, state } = mk(over); mu.observe?.(); state.muse.bond = 14;
    mu.actOn('talk');
    ok('rewards-off talk crosses no milestone, gives no gift (run 67)',
      state.muse.bond === 14 && !state.inventory.chocolate,
      `bond ${state.muse.bond} inv ${JSON.stringify(state.inventory)}`); }
  { const { mu, state, rec } = mk(); mu.observe?.(); state.story.finales = 1; mu.observe?.();
    mu.actOn('notebook');
    const html = rec.panel?.html ?? '';
    ok('notebook panel lists her notes, back route exists (run 67)',
      rec.panel?.kind === 'muse-note' && /notebook/i.test(html) && /finale|story/i.test(html) && /data-act="back"/.test(html),
      `panel ${rec.panel?.kind} html ${html.slice(0, 160)}`);
    const diary = mu.diaryHtml?.() ?? '';
    ok('phone today diary teases the notebook (run 67)', /notebook/i.test(diary), diary.slice(0, 160)); }
  { const { mu, state } = mk({ state: { muse: { met: 0, talks: 0, walks: 0, gifts: 0, selfies: 0, bond: 0, days: 0, lastSeen: 0 } } });
    mu.observe?.(); mu.actOn('talk');
    ok('first meeting is written in the notebook (run 67)',
      (state.muse.notes ?? []).some(n => /met/i.test(n.t ?? n.text ?? '')),
      JSON.stringify(state.muse.notes)); }
}


// Run 68: interplay hunt on run 67's notebook — campus names, mention order,
// pre-meeting deeds, cheated deeds, gift cap/stacking.
{
  const mk = (over = {}) => {
    const p = { name: 'Muse', x: 0, y: 0, z: 0, mode: 'stand', cast: true };
    const rec = { dialogue: [], banner: [], say: [], panel: null };
    const flags = { rewardsOff: false };
    const state = { muse: { met: 1, talks: 3, walks: 0, gifts: 0, selfies: 0, bond: 10, days: 2, lastSeen: Date.now() },
      inventory: {}, level: 2, fines: 0, lunches: 0, missionsDone: [],
      animals: { bonds: {}, pets: 0, feeds: 0 }, street: { chais: 0, cowBond: 0, cowPets: 0 },
      academics: { know: {}, exams: 0, bestGrade: null }, badminton: { matches: 0, wins: 0, bestRally: 0 },
      tabletennis: { matches: 0, wins: 0, bestRally: 0 }, carrom: { boards: 0, wins: 0, queens: 0 },
      story: { arcs: {}, witnessed: 0, finales: 0 }, life: { joins: 0, joined: {}, lastDay: '' },
      dating: { dates: 0, best: 0 }, seminars: { attended: 0, best: 0, nextAt: 0 }, ...over.state };
    const player = { pos: { x: 1.6, y: 0, z: 0 }, facing: 0, time: 0, vehicle: null, flying: false, seat: null, act() {} };
    const api = { esc: s2 => String(s2).replace(/</g, '&lt;'), rewardsOff: () => flags.rewardsOff,
      gainXp() {}, panelOpen: false,
      social: { follower: null, setFollower() {}, befriend() {} },
      lunch: { active: false, has: () => false, plan() {} }, dating: { active: false, has: () => false, ask() {} },
      missions: { active: false }, zombie: { active: false }, setMarker() {}, onPanelClose() {} };
    const mu = createMuse({ api, state, save() {}, say: t => rec.say.push(t),
      banner: (...a) => rec.banner.push(a), dialogue: (who, line) => rec.dialogue.push(line),
      openPanel: (kind, html) => { rec.panel = { kind, html }; }, closePanel: () => { rec.panel = null; },
      player, crowd: { cast: [p], engage() {}, disengage() {}, react() {}, groundAt: () => 0 },
      sound: { blip() {} }, place: n => (over.ec === false ? null : (n === 'Plaza' ? { x: 1, z: 2, name: n } : null)), getHour: () => 10 });
    return { mu, p, rec, state, flags };
  };
  { const { mu, state } = mk({ ec: false }); mu.observe();
    state.street.chais = 1; state.animals.feeds = 1; state.street.cowBond = 25; mu.observe();
    const said = (state.muse.pending ?? []).join(' | ');
    ok('RR deed lines name RR people: Manju, Bunty, Gowri — not Raju/Biscuit (run 68)',
      /Manju/.test(said) && /Bunty/.test(said) && /Gowri/.test(said) && !/Raju|Biscuit/.test(said), said); }
  { const { mu, state, rec } = mk(); mu.observe();
    state.animals.feeds = 1; mu.observe(); state.academics.exams = 1; mu.observe();
    mu.actOn('talk');
    ok('talk mentions the newest deed first, per DESIGN (run 68)',
      /exam/i.test(rec.dialogue[0] ?? ''), JSON.stringify(rec.dialogue)); }
  { const { mu, state } = mk({ state: { muse: { met: 0, talks: 0, walks: 0, gifts: 0, selfies: 0, bond: 0, days: 0, lastSeen: 0 } } });
    mu.observe(); state.animals.feeds = 3; mu.observe();
    const before = (state.muse.notes ?? []).length + (state.muse.pending ?? []).length;
    mu.actOn('talk'); state.animals.feeds = 4; mu.observe();
    ok('no notebook entries before you have met her; deeds count after (run 68)',
      before === 0 && (state.muse.notes ?? []).some(n => /fed|animal/i.test(n.t)), `before ${before} notes ${JSON.stringify(state.muse.notes)}`); }
  { const { mu, state, flags } = mk(); mu.observe();
    flags.rewardsOff = true; state.level = 9; mu.observe();
    flags.rewardsOff = false; mu.observe();
    const cheated = (state.muse.notes ?? []).length;
    state.level = 10; mu.observe();
    ok('cheats/creative deeds are baselined, not notebooked as earned (run 68)',
      cheated === 0 && (state.muse.notes ?? []).some(n => /level 10/i.test(n.t)), `cheated ${cheated} notes ${JSON.stringify(state.muse.notes)}`); }
  { const { mu, state, rec } = mk(); mu.observe(); state.muse.bond = 14; state.inventory.chocolate = 99;
    mu.actOn('talk');
    const deferred = !(state.muse.milestones ?? []).includes(15) && rec.banner.length === 0;
    state.inventory.chocolate = 0; mu.actOn('selfie');
    ok('bond gift at bag cap is deferred honestly, given when there is room (run 68)',
      deferred && state.inventory.chocolate === 1 && (state.muse.milestones ?? []).includes(15),
      `deferred ${deferred} inv ${JSON.stringify(state.inventory)} milestones ${JSON.stringify(state.muse.milestones)} banner ${JSON.stringify(rec.banner)}`); }
  { const { mu, state, rec } = mk(); mu.observe(); state.muse.bond = 70;
    mu.actOn('talk');
    const b = rec.banner[0] ?? [];
    ok('owed bond gifts arrive as one banner naming all three (run 68)',
      rec.banner.length === 1 && /chocolate/i.test(b.join(' ')) && /coffee/i.test(b.join(' ')) && /biryani/i.test(b.join(' '))
        && state.inventory.chocolate === 1 && state.inventory.coffee === 1 && state.inventory.biryani === 1,
      `banners ${JSON.stringify(rec.banner)} inv ${JSON.stringify(state.inventory)}`); }
}


// Run 69: lake life — walkers on the real shoreline, wading egrets that
// flush when charged and settle again, species by hour, life list.
{
  const mk = (over = {}) => {
    let hour = over.hour ?? 7;
    const ring = (cx, cz, r, n = 24) => Array.from({ length: n }, (_, i) => {
      const a = i / n * Math.PI * 2; return [cx + Math.sin(a) * r, cz + Math.cos(a) * r]; });
    const world = { spawn: { x: 0, z: 0 }, places: [
      { name: 'Beratena Agrahara Lake', pts: ring(200, 0, 60) },
      { name: 'Doddathogur Lake', pts: ring(-300, 200, 50) },
      { name: 'Komapana Agrahara Lake', pts: ring(500, 400, 55) } ] };
    const state = { cash: 100, inventory: {}, lake: { seen: {}, watches: 0, dawns: 0, lastDawn: '' } };
    const player = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, z: 0 }, vehicle: null, flying: false, seat: null };
    const rec = { dialogue: [], banner: [], xp: 0 };
    const api = { campus: 'ec', esc: x => x, panelOpen: false, panelKind: null,
      rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; }, refreshHud() {},
      zombie: { active: false }, missions: { active: false } };
    const lake = createLake({ scene: new THREE.Scene(), world, player,
      spatial: { groundAt: () => 0 }, api, state, save() {},
      say() {}, dialogue: (w, x) => rec.dialogue.push([w, x]), banner: x => rec.banner.push(x),
      openPanel: (kind, html) => { api.panelKind = kind; api.panelOpen = true; rec.panelHtml = html; },
      closePanel() { api.panelOpen = false; api.panelKind = null; },
      sound: { blip() {} }, getHour: () => hour });
    return { lake, state, player, rec, api, setHour: h => { hour = h; } };
  };
  const step = (m, secs) => { for (let t = 0; t < secs; t += 0.1) m.lake.update(0.1, 'play'); };
  { const m = mk();
    ok('lakes form at real baked polygons with walkers, waders, watcher (run 69)',
      m.lake.lakes.length === 3 && m.lake.walkers.length === 14 && m.lake.waders.length === 18 &&
      m.lake.watcher?.name.startsWith('Kamala') &&
      Math.hypot(m.lake.watcher.x - 200, m.lake.watcher.z) > 60,
      `lakes ${m.lake.lakes.length} walkers ${m.lake.walkers.length} waders ${m.lake.waders.length} watcher ${m.lake.watcher?.name} at ${Math.round(m.lake.watcher?.x)},${Math.round(m.lake.watcher?.z)}`); }
  { const m = mk();
    const dawn = m.lake.speciesNow().map(s => s.id);
    m.setHour(13); const noon = m.lake.speciesNow().map(s => s.id);
    m.setHour(19); const dusk = m.lake.speciesNow().map(s => s.id);
    m.setHour(2); const night = m.lake.speciesNow().length;
    ok('species keep real hours: kingfisher dawn, kite noon, stork+bats dusk, none at night (run 69)',
      dawn.includes('kingfisher') && !dawn.includes('kite') && noon.includes('kite') &&
      !noon.includes('kingfisher') && dusk.includes('stork') && dusk.includes('bat') && night === 0,
      `dawn ${dawn} noon ${noon} dusk ${dusk} night ${night}`); }
  { const m = mk(); // walkers: full at dawn, none at night, they move along shore
    m.player.pos.x = 140; m.player.pos.z = 0;
    const w0 = { x: m.lake.walkers[0].x, z: m.lake.walkers[0].z };
    step(m, 10);
    const moved = Math.hypot(m.lake.walkers[0].x - w0.x, m.lake.walkers[0].z - w0.z);
    const dawnVisible = m.lake.walkers.filter(w => w.group.visible).length;
    m.setHour(2); step(m, 0.5);
    const nightVisible = m.lake.walkers.filter(w => w.group.visible).length;
    ok('walkers do dawn rounds along the shoreline, gone at night (run 69)',
      moved > 5 && dawnVisible >= 6 && nightVisible === 0,
      `moved ${moved.toFixed(1)} dawn ${dawnVisible} night ${nightVisible}`); }
  { const m = mk(); // charge the shore: flock flushes, circles, settles back
    m.player.pos.x = 200 - 63.5; m.player.pos.z = 0; m.player.vel.x = 7;
    step(m, 1);
    const flying = m.lake.waders.filter(b => b.lake.main && b.mode === 'fly').length;
    m.player.vel.x = 0; m.player.pos.x = 0;
    step(m, 60);
    const settled = m.lake.waders.filter(b => b.lake.main && b.mode === 'wade').length;
    ok('charging the shore flushes the flock; it circles and settles (run 69)',
      flying === 8 && settled === 8, `flying ${flying} settled ${settled}`); }
  { const m = mk(); // quiet shore watch logs a new species + XP, cooldown yields F
    const shore = m.lake.lakes[0].shore[0];
    m.player.pos.x = shore.x; m.player.pos.z = shore.z;
    const hit = m.lake.nearest();
    m.lake.interact();
    const seen = Object.keys(m.state.lake.seen).length;
    ok('quiet shore watch logs a life-list bird with XP and yields F on cooldown (run 69)',
      hit?.kind === 'shore' && seen === 1 && m.state.lake.watches === 1 && m.rec.xp === 8 &&
      m.lake.nearest() === null,
      `hit ${hit?.kind} seen ${seen} xp ${m.rec.xp}`); }
  { const m = mk({ rewardsOff: true });
    const shore = m.lake.lakes[0].shore[0];
    m.player.pos.x = shore.x; m.player.pos.z = shore.z;
    m.lake.interact();
    ok('rewards-off watch shows the bird but logs nothing (run 69)',
      Object.keys(m.state.lake.seen).length === 0 && m.rec.xp === 0 &&
      /Rewards paused/.test(m.rec.dialogue[0]?.[1] ?? ''),
      `seen ${JSON.stringify(m.state.lake.seen)} line ${m.rec.dialogue[0]?.[1]}`); }
  { const m = mk(); // watcher panel + dawn chorus once
    m.player.pos.x = m.lake.watcher.x + 1.5; m.player.pos.z = m.lake.watcher.z;
    const hit = m.lake.nearest();
    m.lake.interact();
    const panel = m.api.panelKind, html = m.rec.panelHtml ?? '';
    m.api.panelOpen = false;
    step(m, 2); // 7:00 at the main lake shore
    const dawns = m.state.lake.dawns;
    step(m, 2);
    ok('watcher panel lists the life list; dawn chorus fires once a day (run 69)',
      hit?.kind === 'watcher' && panel === 'lake' && /life list 0\/8/.test(html) &&
      dawns === 1 && m.state.lake.dawns === 1,
      `hit ${hit?.kind} panel ${panel} dawns ${m.state.lake.dawns}`); }
  { const m = mk(); // watcher asleep at night: no F, no body
    m.setHour(23);
    m.player.pos.x = m.lake.watcher.x + 1.5; m.player.pos.z = m.lake.watcher.z;
    step(m, 0.5);
    ok('birdwatcher goes home at night (run 69)',
      m.lake.nearest() === null && !m.lake.watcher.group.visible,
      `nearest ${JSON.stringify(m.lake.nearest())} visible ${m.lake.watcher.group.visible}`); }
}


// Run 70: lake interplay hunt — gaits vs flush, wader drift, concave-lake
// geometry, shore F priority/y, ambient dialogue gates.
{
  const mk = (over = {}) => {
    let hour = over.hour ?? 7;
    const ring = (cx, cz, r, n = 24) => Array.from({ length: n }, (_, i) => {
      const a = i / n * Math.PI * 2; return [cx + Math.sin(a) * r, cz + Math.cos(a) * r]; });
    // Concave lake: a C-shape whose centroid sits in the notch, so naive
    // radial shore points land in the water (Doddathogur in the real bake).
    const concave = [];
    for (let i = 0; i <= 20; i++) { const a = -2.4 + i / 20 * 4.8;
      concave.push([200 + Math.sin(a) * 60, Math.cos(a) * 60]); }
    for (let i = 20; i >= 0; i--) { const a = -2.4 + i / 20 * 4.8;
      concave.push([200 + Math.sin(a) * 34, Math.cos(a) * 34]); }
    const world = { spawn: { x: 0, z: 0 },
      buildings: [{ pts: [[118, -8], [132, -8], [132, 8], [118, 8]] }],
      roads: [],
      places: [
        { name: 'Beratena Agrahara Lake', pts: over.concave ? concave : ring(200, 0, 60) },
        { name: 'Doddathogur Lake', pts: ring(-300, 200, 50) },
        { name: 'Komapana Agrahara Lake', pts: ring(500, 400, 55) } ] };
    const state = { cash: 100, inventory: {}, lake: { seen: {}, watches: 0, dawns: 0, lastDawn: '' } };
    const player = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, z: 0 }, vehicle: null, flying: false, seat: null, swimming: false };
    const rec = { dialogue: [], banner: [], xp: 0 };
    const api = { campus: 'ec', esc: x => x, panelOpen: false, panelKind: null,
      rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; }, refreshHud() {},
      zombie: { active: !!over.zombie }, missions: { active: !!over.missions },
      story: { scene: over.storyScene ?? null }, lunch: { active: false }, dating: { active: false } };
    const lake = createLake({ scene: new THREE.Scene(), world, player,
      spatial: { groundAt: () => 0 }, api, state, save() {},
      say() {}, dialogue: (w, x) => rec.dialogue.push([w, x]), banner: x => rec.banner.push(x),
      openPanel: (kind, html) => { api.panelKind = kind; api.panelOpen = true; rec.panelHtml = html; },
      closePanel() { api.panelOpen = false; api.panelKind = null; },
      sound: { blip() {} }, getHour: () => hour });
    return { lake, state, player, rec, api, world, setHour: h => { hour = h; } };
  };
  const step = (m, secs) => { for (let t = 0; t < secs; t += 0.1) m.lake.update(0.1, 'play'); };
  { const m = mk({ concave: true });
    const lake = m.lake.lakes[0], pts = m.world.places[0].pts;
    const shoreWet = lake.shore.filter(p => insideOutline(p.x, p.z, pts)).length;
    const shoreBldg = lake.shore.filter(p => insideOutline(p.x, p.z, m.world.buildings[0].pts)).length;
    const shalDry = lake.shallows.filter(p => !insideOutline(p.x, p.z, pts)).length;
    let segWet = 0, segBldg = 0;
    lake.shore.forEach((p, i) => { const q = lake.shore[(i + 1) % lake.shore.length];
      for (let t = 0.2; t < 1; t += 0.2) { const x = p.x + (q.x - p.x) * t, z = p.z + (q.z - p.z) * t;
        if (insideOutline(x, z, pts)) segWet++;
        if (insideOutline(x, z, m.world.buildings[0].pts)) segBldg++; } });
    ok('concave lake: shore loop stays out of water/buildings, shallows in water (run 70)',
      shoreWet === 0 && shoreBldg === 0 && shalDry === 0 && segWet === 0 && segBldg === 0,
      `shoreWet ${shoreWet} shoreBldg ${shoreBldg} shalDry ${shalDry} segWet ${segWet} segBldg ${segBldg} shorePts ${lake.shore.length}`); }
  { const m = mk(); // normal walk (2.6) and sneak (1.4) must not flush; sprint (6.4) must
    const sp = m.lake.lakes[0].shore.reduce((a, b) => b.x < a.x ? b : a);
    m.player.pos.x = sp.x; m.player.pos.z = sp.z; m.player.vel.x = 2.6;
    step(m, 1);
    const walkFly = m.lake.waders.filter(b => b.lake.main && b.mode === 'fly').length;
    m.player.vel.x = 6.4; step(m, 1);
    const sprintFly = m.lake.waders.filter(b => b.lake.main && b.mode === 'fly').length;
    ok('walking the shore keeps the flock; sprinting flushes it (run 70)',
      walkFly === 0 && sprintFly === 8, `walkFly ${walkFly} sprintFly ${sprintFly}`); }
  { const m = mk({ hour: 23 }); // night: invisible waders must not flush
    const sp = m.lake.lakes[0].shore.reduce((a, b) => b.x < a.x ? b : a);
    m.player.pos.x = sp.x; m.player.pos.z = sp.z; m.player.vel.x = 7;
    step(m, 1);
    const fly = m.lake.waders.filter(b => b.mode === 'fly').length;
    ok('no flushing the sleeping flock at night (run 70)', fly === 0, `fly ${fly}`); }
  { const m = mk(); // waders drift but stay leashed to their shallows
    m.player.pos.x = 140; m.player.pos.z = 0;
    const homes = m.lake.waders.map(b => ({ x: b.x, z: b.z }));
    step(m, 600);
    const maxDrift = Math.max(...m.lake.waders.map((b, i) => Math.hypot(b.x - homes[i].x, b.z - homes[i].z)));
    ok('waders stay leashed to their shallows over 10 min (run 70)',
      maxDrift < 9, `maxDrift ${maxDrift.toFixed(1)}`); }
  { const m = mk(); // shore F: not from a rooftop, not while swimming; watcher/shore split
    const shore = m.lake.lakes[0].shore[0];
    m.player.pos.x = shore.x; m.player.pos.z = shore.z; m.player.pos.y = 30;
    const roof = m.lake.nearest();
    m.player.pos.y = 0; m.player.swimming = true;
    const swim = m.lake.nearest();
    m.player.swimming = false;
    const ground = m.lake.nearest();
    const shoreOnly = m.lake.nearest('shore'), watcherOnly = m.lake.nearest('watcher');
    ok('shore watch needs feet on the shore; watcher/shore F split (run 70)',
      roof === null && swim === null && ground?.kind === 'shore' &&
      shoreOnly?.kind === 'shore' && watcherOnly === null,
      `roof ${roof?.kind} swim ${swim?.kind} ground ${ground?.kind} shoreOnly ${shoreOnly?.kind} watcherOnly ${watcherOnly?.kind}`); }
  { const m = mk({ zombie: true }); // dawn chorus must not stomp an outbreak
    m.player.pos.x = m.lake.watcher.x + 2; m.player.pos.z = m.lake.watcher.z;
    step(m, 2);
    ok('dawn chorus yields to a zombie outbreak (run 70)',
      m.state.lake.dawns === 0 && m.rec.banner.length === 0,
      `dawns ${m.state.lake.dawns} banners ${m.rec.banner.length}`); }
  { const m = mk({ storyScene: { x: 140, z: 0 } }); // walker small-talk must not stomp a story scene
    const w = m.lake.walkers[0];
    for (let t = 0; t < 40; t++) { m.player.pos.x = w.x + 2; m.player.pos.z = w.z; step(m, 1); }
    const lines = m.rec.dialogue.filter(d => d[0] === 'Lake walker').length;
    ok('lake walker lines yield to a story scene (run 70)', lines === 0, `lines ${lines}`); }
  { const m = mk({ rewardsOff: true }); // cheats at dawn must not consume the day's chorus
    m.player.pos.x = m.lake.watcher.x + 2; m.player.pos.z = m.lake.watcher.z;
    step(m, 2);
    const consumed = m.state.lake.lastDawn !== '';
    ok('rewards-off dawn does not consume the chorus (run 70)',
      !consumed && m.state.lake.dawns === 0, `lastDawn ${JSON.stringify(m.state.lake.lastDawn)} dawns ${m.state.lake.dawns}`); }
}

// Run 71: embodiment deepening — teach her things she remembers and uses,
// invite her somewhere real and arrive together. Panel 4 becomes Together…
{
  const mk = (over = {}) => {
    const p = { name: 'Muse', x: 0, y: 0, z: 0, mode: 'stand', cast: true, ...over.p };
    const rec = { dialogue: [], banner: [], say: [], panel: null, marker: null, follower: 'unset' };
    const flags = { rewardsOff: !!over.rewardsOff };
    const state = { muse: { met: 1, talks: 3, walks: 0, gifts: 0, selfies: 0, bond: over.bond ?? 10, days: 2, lastSeen: Date.now() },
      inventory: {}, level: 2 };
    const player = { pos: { x: 1.6, y: 0, z: 0 }, facing: 0, time: 0, vehicle: null, flying: false, seat: null, act() {} };
    const PLACES = { Plaza: { x: 1, z: 2, name: 'Plaza' }, 'PESU Library': { x: 100, z: 0, name: 'PESU Library' },
      'Beratena Agrahara Lake': { x: 300, z: 300, name: 'Beratena Agrahara Lake' } };
    const api = { esc: s2 => String(s2).replace(/</g, '&lt;'), rewardsOff: () => flags.rewardsOff,
      gainXp() {}, panelOpen: false, zombie: { active: false }, missions: { active: false },
      social: { follower: null, setFollower(f) { this.follower = f; rec.follower = f; }, befriend() {} },
      lunch: { active: false, has: () => false, plan() {} }, dating: { active: false, has: () => false, ask() {} },
      setMarker(x, z, name) { rec.marker = { x, z, name }; }, onPanelClose() {} };
    const mu = createMuse({ api, state, save() {}, say: t => rec.say.push(t),
      banner: (...a) => rec.banner.push(a), dialogue: (who, line) => rec.dialogue.push(line),
      openPanel: (kind, html) => { rec.panel = { kind, html }; }, closePanel: () => { rec.panel = null; },
      player, crowd: { cast: [p], engage() {}, disengage() {}, react() {}, groundAt: () => 0 },
      sound: { blip() {} }, place: n => PLACES[n] ?? null, getHour: () => 10 });
    return { mu, p, rec, state, flags, player, api };
  };
  { const { mu, rec } = mk(); mu.open();
    const main = rec.panel?.html ?? '';
    mu.actOn('together');
    ok('together submenu: show/invite/teach reachable, main panel keeps 9 keys (run 71)',
      /data-act="together"/.test(main) && rec.panel?.kind === 'muse-together' &&
      /data-act="show"/.test(rec.panel.html) && /data-act="invite"/.test(rec.panel.html) &&
      /data-act="teach"/.test(rec.panel.html),
      `main together ${/data-act="together"/.test(main)} panel ${rec.panel?.kind}`); }
  { const { mu, rec, state } = mk(); const bond0 = state.muse.bond;
    mu.actOn('teach');
    const listOk = rec.panel?.kind === 'muse-teach' && /data-act="teach:machaa"/.test(rec.panel.html);
    mu.actOn('teach:machaa');
    const taught = (state.muse.taught ?? []).includes('machaa') && state.muse.bond > bond0 &&
      (state.muse.notes ?? []).some(n => /machaa/i.test(n.t));
    const bond1 = state.muse.bond;
    mu.actOn('teach:machaa');
    mu.actOn('teach:bogus');
    ok('teach: learned once, notebooked, bond once, unknown id safe (run 71)',
      listOk && taught && state.muse.bond === bond1 && state.muse.taught.length === 1,
      `list ${listOk} taught ${JSON.stringify(state.muse.taught)} bond ${bond0}->${state.muse.bond}`); }
  { const { mu, rec } = mk(); mu.actOn('teach:machaa'); rec.dialogue.length = 0;
    mu.actOn('talk');
    ok('she uses what you taught her in talk (run 71)',
      /machaa/i.test(rec.dialogue[0] ?? ''), JSON.stringify(rec.dialogue)); }
  { const { mu, rec, state } = mk({ rewardsOff: true }); const bond0 = state.muse.bond;
    mu.actOn('teach:whistle');
    ok('teach under cheats: she still learns, bond does not pay (run 71)',
      (state.muse.taught ?? []).includes('whistle') && state.muse.bond === bond0,
      `taught ${JSON.stringify(state.muse.taught)} bond ${state.muse.bond}`); }
  { const { mu, rec, state, p, player } = mk(); const bond0 = state.muse.bond;
    mu.actOn('invite');
    const listOk = rec.panel?.kind === 'muse-invite' && /PESU Library/.test(rec.panel.html) && !/Cricket Ground/.test(rec.panel.html);
    mu.actOn('invite:0');
    const going = rec.follower === p && !!mu.invite && !!rec.marker;
    const dest = { x: mu.invite?.x ?? 0, z: mu.invite?.z ?? 0 };
    player.pos.x = dest.x; player.pos.z = dest.z; p.x = dest.x + 2; p.z = dest.z;
    mu.update(0.1, 'play'); mu.update(0.1, 'play');
    ok('invite: follower + marker, arrival together pays once and notebooks (run 71)',
      listOk && going && !mu.invite && state.muse.bond > bond0 &&
      (state.muse.notes ?? []).some(n => /went|together|invited/i.test(n.t)) &&
      rec.dialogue.filter(l => /here|made it|together/i.test(l)).length >= 1,
      `list ${listOk} going ${going} invite ${JSON.stringify(mu.invite)} bond ${bond0}->${state.muse.bond}`); }
  { const { mu, rec } = mk({ bond: 2 }); mu.actOn('invite:0');
    ok('invite refused before she knows you (bond gate) (run 71)',
      !mu.invite && rec.follower === 'unset' && rec.dialogue.length === 1,
      `invite ${JSON.stringify(mu.invite)} follower ${rec.follower} lines ${rec.dialogue.length}`); }
  { const { mu, rec } = mk({ p: { queue: true } }); mu.actOn('invite:0');
    ok('invite refused while she is mid-plan (queued) (run 71)',
      !mu.invite && rec.follower === 'unset', `invite ${JSON.stringify(mu.invite)} follower ${rec.follower}`); }
  { const { mu, rec, p, player, api } = mk(); mu.actOn('invite:0');
    api.social.follower = null;
    mu.update(0.1, 'play');
    const cancelled = !mu.invite;
    mu.actOn('invite:0');
    player.vehicle = { id: 'duke' }; mu.update(0.1, 'play');
    ok('invite cancels when follower is taken or player mounts up (run 71)',
      cancelled && !mu.invite, `cancelled ${cancelled} invite ${JSON.stringify(mu.invite)}`); }
  { const { mu, rec, p, player, api } = mk(); mu.actOn('invite:0');
    const dest = { x: mu.invite?.x ?? 0, z: mu.invite?.z ?? 0 };
    player.pos.x = dest.x; player.pos.z = dest.z; p.x = dest.x + 2; p.z = dest.z;
    api.zombie.active = true; const lines = rec.dialogue.length;
    mu.update(0.1, 'play');
    const deferred = !!mu.invite && rec.dialogue.length === lines;
    api.zombie.active = false; mu.update(0.1, 'play');
    ok('arrival moment defers through an outbreak, then lands (run 71)',
      deferred && !mu.invite, `deferred ${deferred} invite ${JSON.stringify(mu.invite)}`); }
}

// Run 72: interplay hunt on teach/invite — lake centroid destination,
// arrival busy list, already-here farming, per-thing reward cooldowns,
// teach-before-met notebook order, recital/pending duplicate, silent cancel.
{
  const mk = (over = {}) => {
    const p = { name: 'Muse', x: 0, y: 0, z: 0, mode: 'stand', cast: true, ...over.p };
    const rec = { dialogue: [], banner: [], say: [], panel: null, marker: null, follower: 'unset' };
    const state = { muse: { met: over.met ?? 1, talks: 3, walks: 0, gifts: 0, selfies: 0, bond: over.bond ?? 10, days: 2, lastSeen: Date.now() },
      inventory: {}, level: 2 };
    const player = { pos: { x: 1.6, y: 0, z: 0 }, facing: 0, time: 0, vehicle: null, flying: false, seat: null, act() {} };
    const PLACES = { Plaza: { x: 1, z: 2, name: 'Plaza' }, 'PESU Library': { x: 100, z: 0, name: 'PESU Library' },
      'Beratena Agrahara Lake': { x: 300, z: 300, name: 'Beratena Agrahara Lake' } };
    const api = { esc: s2 => String(s2).replace(/</g, '&lt;'), rewardsOff: () => false,
      gainXp() {}, panelOpen: false, zombie: { active: false }, missions: { active: false },
      cricket: { active: false }, hoops: { active: false }, badminton: { active: false },
      tabletennis: { active: false }, carrom: { active: false }, seminar: { active: false },
      washroom: { active: false }, academics: { studying: false, exam: false },
      social: { follower: null, setFollower(f) { this.follower = f; rec.follower = f; }, befriend() {} },
      lunch: { active: false, has: () => false, plan() {} }, dating: { active: false, has: () => false, ask() {} },
      lake: { watcher: { x: 118, z: 99, lake: { place: 'Beratena Agrahara Lake' } } },
      setMarker(x, z, name) { rec.marker = x === null ? null : { x, z, name }; }, onPanelClose() {} };
    const mu = createMuse({ api, state, save() {}, say: t => rec.say.push(t),
      banner: (...a) => rec.banner.push(a), dialogue: (who, line) => rec.dialogue.push(line),
      openPanel: (kind, html) => { rec.panel = { kind, html }; }, closePanel: () => { rec.panel = null; },
      player, crowd: { cast: [p], engage() {}, disengage() {}, react() {}, groundAt: () => 0 },
      sound: { blip() {} }, place: n => PLACES[n] ?? null, getHour: () => 10 });
    return { mu, p, rec, state, player, api };
  };
  const arrive = (m) => { const d = m.mu.invite; m.player.pos.x = d.x; m.player.pos.z = d.z; m.p.x = d.x + 2; m.p.z = d.z; m.mu.update(0.1, 'play'); };
  { const m = mk(); m.mu.actOn('invite:2'); // Library, Plaza, Lake in SHOW order
    ok('lake invite goes to the watcher shore, not the mid-water centroid (run 72)',
      m.mu.invite?.x === 118 && m.mu.invite?.z === 99 && m.rec.marker?.x === 118,
      `invite ${JSON.stringify(m.mu.invite)} marker ${JSON.stringify(m.rec.marker)}`); }
  { const m = mk(); m.mu.actOn('invite:0'); m.api.cricket.active = true;
    const lines = m.rec.dialogue.length; arrive(m);
    const deferred = !!m.mu.invite && m.rec.dialogue.length === lines;
    m.api.cricket.active = false; m.mu.update(0.1, 'play');
    ok('arrival defers through a cricket innings, then lands (run 72)',
      deferred && !m.mu.invite, `deferred ${deferred} invite ${JSON.stringify(m.mu.invite)}`); }
  { const m = mk(); m.api.lunch.active = true; m.mu.actOn('invite:0');
    ok('invite refused while the player is mid-lunch with others (run 72)',
      !m.mu.invite && m.rec.follower === 'unset' && m.rec.dialogue.length === 1,
      `invite ${JSON.stringify(m.mu.invite)} follower ${m.rec.follower} lines ${m.rec.dialogue.length}`); }
  { const m = mk(); m.player.pos.x = 1; m.player.pos.z = 2; m.p.x = 2; m.p.z = 2; // both at Plaza
    m.mu.actOn('invite:1'); m.mu.update(0.1, 'play');
    ok('inviting her to where you both stand does not instant-arrive (run 72)',
      !m.mu.invite && !(m.state.muse.invites > 0) && m.rec.dialogue.length === 1,
      `invite ${JSON.stringify(m.mu.invite)} invites ${m.state.muse.invites} lines ${m.rec.dialogue.length}`); }
  { const m = mk(); m.mu.actOn('invite:0'); arrive(m);
    const notes1 = (m.state.muse.notes ?? []).length;
    m.player.pos.x = 0; m.player.pos.z = 0; m.p.x = 1; m.p.z = 0;
    m.mu.actOn('invite:0'); arrive(m);
    ok('repeat arrival at the same place does not re-count or re-notebook (run 72)',
      m.state.muse.invites === 1 && (m.state.muse.notes ?? []).length === notes1,
      `invites ${m.state.muse.invites} notes ${notes1}->${(m.state.muse.notes ?? []).length}`); }
  { const m = mk(); const b0 = m.state.muse.bond;
    m.mu.actOn('teach:machaa'); const b1 = m.state.muse.bond;
    m.mu.actOn('teach:whistle');
    ok('teaching a second thing right after still pays its bond (run 72)',
      b1 > b0 && m.state.muse.bond > b1, `bond ${b0}->${b1}->${m.state.muse.bond}`); }
  { const m = mk(); m.mu.actOn('invite:0'); arrive(m); const b1 = m.state.muse.bond;
    m.player.pos.x = 50; m.player.pos.z = 50; m.p.x = 51; m.p.z = 50; // clear of Plaza's already-here radius
    m.mu.actOn('invite:1'); arrive(m);
    ok('arriving at a different place right after still pays its bond (run 72)',
      m.state.muse.bond > b1 && m.state.muse.invites === 2,
      `bond ${b1}->${m.state.muse.bond} invites ${m.state.muse.invites}`); }
  { const m = mk({ met: 0, bond: 0 }); m.mu.actOn('teach:machaa');
    const notes = m.state.muse.notes ?? [];
    ok('teach before first talk: meeting is notebooked first (run 72)',
      m.state.muse.met === 1 && /Met them/.test(notes[0]?.t ?? '') && /machaa/i.test(notes[1]?.t ?? ''),
      `met ${m.state.muse.met} notes ${JSON.stringify(notes.map(n => n.t))}`); }
  { const m = mk(); m.mu.actOn('teach:machaa'); m.mu.actOn('teach:machaa'); // recital
    m.rec.dialogue.length = 0; m.mu.actOn('talk');
    ok('recital does not leave the use-line queued for talk to repeat (run 72)',
      !/practising|power word/i.test(m.rec.dialogue[0] ?? ''), JSON.stringify(m.rec.dialogue)); }
  { const m = mk(); m.mu.actOn('invite:0'); m.rec.dialogue.length = 0;
    m.player.vehicle = { id: 'duke' }; m.mu.update(0.1, 'play');
    ok('mounting up mid-invite: she says so and the marker hold is released (run 72)',
      !m.mu.invite && m.rec.dialogue.length === 1 && !(m.api._markerHoldUntil > performance.now() / 1000),
      `invite ${JSON.stringify(m.mu.invite)} lines ${m.rec.dialogue.length} hold ${m.api._markerHoldUntil}`); }
}

// Run 73: Muse's home corner — her claimed spot at the plaza (lawn at RR)
// with her things, a sticky note she leaves, notes/gifts you can leave her,
// and replies that remember. A resident has a home, not just a routine.
{
  const mk = (over = {}) => {
    const p = { name: 'Muse', x: 60, y: 0, z: 60, mode: 'stand', cast: true };
    const rec = { dialogue: [], banner: [], say: [], panel: null, marker: null, follower: 'unset' };
    const flags = { rewardsOff: !!over.rewardsOff };
    const state = { muse: { met: over.met ?? 1, talks: 3, walks: 0, gifts: 0, selfies: 0, bond: over.bond ?? 10, days: 2, lastSeen: Date.now() },
      inventory: { ...(over.inv ?? {}) }, level: 2 };
    const player = { pos: { x: 0, y: 0, z: 0 }, facing: 0, time: 0, vehicle: null, flying: false, seat: null, act() {} };
    const PLACES = { Plaza: { x: 1, z: 2, name: 'Plaza' }, 'PESU Library': { x: 100, z: 0, name: 'PESU Library' } };
    const api = { esc: s2 => String(s2).replace(/</g, '&lt;'), rewardsOff: () => flags.rewardsOff,
      gainXp() {}, panelOpen: false, zombie: { active: false }, missions: { active: false },
      social: { follower: null, setFollower(f) { this.follower = f; rec.follower = f; }, befriend() {} },
      lunch: { active: false, has: () => false, plan() {} }, dating: { active: false, has: () => false, ask() {} },
      shops: { ITEMS: { tea: { kind: 'drink', name: 'Masala chai' }, puff: { kind: 'food', name: 'Veg puff' } } },
      setMarker(x, z, name) { rec.marker = { x, z, name }; }, onPanelClose() {} };
    const mu = createMuse({ api, state, save() {}, say: t => rec.say.push(t),
      banner: (...a) => rec.banner.push(a), dialogue: (who, line) => rec.dialogue.push(line),
      openPanel: (kind, html) => { rec.panel = { kind, html }; }, closePanel: () => { rec.panel = null; },
      player, crowd: { cast: [p], engage() {}, disengage() {}, react() {}, groundAt: () => 0 },
      sound: { blip() {} }, place: n => PLACES[n] ?? null, getHour: () => 10 });
    const goCorner = () => { player.pos.x = mu.corner.x + 1; player.pos.z = mu.corner.z; };
    return { mu, p, rec, state, flags, player, api, goCorner };
  };
  { const m = mk(); const c = m.mu.corner;
    const far = m.mu.cornerNearest(); m.goCorner(); const near = m.mu.cornerNearest();
    m.player.vehicle = { id: 'duke' }; const riding = m.mu.cornerNearest(); m.player.vehicle = null;
    m.mu.openCorner();
    ok('corner: anchored by the plaza, F only on foot at arm\'s length, panel opens (run 73)',
      !!c && Math.hypot(c.x - 1, c.z - 2) < 20 && !far && !!near && !riding &&
      m.rec.panel?.kind === 'muse-corner' && /corner-read/.test(m.rec.panel.html) &&
      /corner-note/.test(m.rec.panel.html) && /corner-gift/.test(m.rec.panel.html),
      `corner ${JSON.stringify(c)} far ${!!far} near ${!!near} riding ${!!riding} panel ${m.rec.panel?.kind}`); }
  { const m = mk(); m.goCorner(); const b0 = m.state.muse.bond;
    m.mu.actOn('corner-read'); const b1 = m.state.muse.bond;
    const shown = /sticky|note/i.test(m.rec.panel?.html ?? '') || m.rec.dialogue.length > 0;
    m.mu.actOn('corner-read');
    ok('reading her sticky note: shown once, bond once a day, no farming (run 73)',
      shown && b1 > b0 && m.state.muse.bond === b1,
      `shown ${shown} bond ${b0}->${b1}->${m.state.muse.bond}`); }
  { const m = mk(); m.goCorner(); const b0 = m.state.muse.bond;
    m.mu.actOn('corner-note'); const listOk = m.rec.panel?.kind === 'muse-corner-note';
    m.mu.actOn('corner-note:chai'); const left = !!m.state.muse.cornerNote;
    m.mu.actOn('corner-note:chai'); const stillOne = (m.state.muse.cornerNotes ?? 0) === 1;
    m.rec.dialogue.length = 0; m.mu.actOn('talk');
    const mentioned = /note|corner/i.test(m.rec.dialogue[0] ?? '');
    m.goCorner(); m.mu.actOn('corner-read'); const b1 = m.state.muse.bond;
    m.mu.actOn('corner-read'); const b2 = m.state.muse.bond; // sticky daily, its own bond (run 74)
    m.mu.actOn('corner-read');
    ok('leave a note: once a day, she mentions it, her reply pays bond once (run 73)',
      listOk && left && stillOne && mentioned && b1 > b0 && b2 === b1 + 1 && m.state.muse.bond === b2 &&
      (m.state.muse.notes ?? []).some(n => /note|corner/i.test(n.t)),
      `list ${listOk} left ${left} one ${stillOne} mentioned ${mentioned} bond ${b0}->${b1}->${m.state.muse.bond}`); }
  { const m = mk({ inv: { tea: 1, puff: 2 } }); m.goCorner();
    m.mu.actOn('corner-gift');
    const drank = !m.state.inventory.tea && m.state.inventory.puff === 2;
    m.mu.actOn('corner-gift');
    ok('leave a gift: drink first, consumed once a day, reply queued (run 73)',
      drank && m.state.inventory.puff === 2 && (m.state.muse.cornerReplies?.length ?? 0) === 1,
      `inv ${JSON.stringify(m.state.inventory)} reply ${m.state.muse.cornerReplies?.length}`); }
  { const m = mk(); m.goCorner(); m.mu.actOn('corner-gift');
    ok('leave a gift with an empty bag: refused, nothing consumed or queued (run 73)',
      !(m.state.muse.cornerReplies?.length) && m.rec.say.length + m.rec.dialogue.length > 0,
      `reply ${m.state.muse.cornerReplies?.length} say ${JSON.stringify(m.rec.say)}`); }
  { const m = mk(); m.goCorner(); m.mu.actOn('corner-things');
    const before = m.rec.panel?.html ?? '';
    m.mu.actOn('teach:stones'); m.goCorner(); m.mu.actOn('corner-things');
    const after = m.rec.panel?.html ?? '';
    ok('her things reflect your shared life (skipping stone appears) (run 73)',
      !/skipping stone/i.test(before) && /skipping stone/i.test(after),
      `before stone ${/skipping stone/i.test(before)} after ${/skipping stone/i.test(after)}`); }
  { const m = mk(); m.mu.actOn('invite');
    const listed = /Muse&#39;s corner/.test(m.rec.panel?.html ?? '');
    const idx = ((m.rec.panel?.html ?? '').match(/data-act="invite:/g) ?? []).length - 1;
    m.mu.actOn(`invite:${idx}`);
    ok('you can invite her to her own corner, destination is the corner (run 73)',
      listed && m.mu.invite?.x === m.mu.corner.x && m.mu.invite?.z === m.mu.corner.z,
      `listed ${listed} invite ${JSON.stringify(m.mu.invite)} corner ${JSON.stringify(m.mu.corner)}`); }
  { const m = mk({ rewardsOff: true }); m.goCorner(); const b0 = m.state.muse.bond;
    m.mu.actOn('corner-read'); m.mu.actOn('corner-note:chai');
    ok('corner under cheats: notes still work, bond does not pay (run 73)',
      m.state.muse.bond === b0 && !!m.state.muse.cornerNote,
      `bond ${b0}->${m.state.muse.bond} note ${!!m.state.muse.cornerNote}`); }
  { const m = mk({ met: 0, bond: 0 }); m.goCorner();
    m.mu.actOn('corner-note:chai');
    ok('leaving a note before you have met her is gated, no phantom notebook (run 73)',
      !m.state.muse.cornerNote && !(m.state.muse.notes ?? []).length,
      `note ${JSON.stringify(m.state.muse.cornerNote)} notes ${JSON.stringify(m.state.muse.notes)}`); }
}

// Run 74: corner interplay — replies queue instead of overwriting, reply
// reads do not eat the sticky daily or die under cheats, digit keys past
// the panel do not crash, inviting her to her own corner from her adda
// works, and her sticky note keeps rotating after you teach her things.
{
  const mk = (over = {}) => {
    const p = { name: 'Muse', x: 60, y: 0, z: 60, mode: 'stand', cast: true };
    const rec = { dialogue: [], banner: [], say: [], panel: null, marker: null, follower: 'unset' };
    const flags = { rewardsOff: !!over.rewardsOff };
    const state = { muse: { met: 1, talks: 3, walks: 0, gifts: 0, selfies: 0, bond: over.bond ?? 10, days: 2, lastSeen: Date.now(), taught: over.taught ?? [] },
      inventory: { ...(over.inv ?? {}) }, level: 2 };
    const player = { pos: { x: 0, y: 0, z: 0 }, facing: 0, time: 0, vehicle: null, flying: false, seat: null, act() {} };
    const PLACES = { Plaza: { x: 1, z: 2, name: 'Plaza' }, 'PESU Library': { x: 100, z: 0, name: 'PESU Library' } };
    const api = { esc: s2 => String(s2).replace(/</g, '&lt;'), rewardsOff: () => flags.rewardsOff,
      gainXp() {}, panelOpen: false, zombie: { active: false }, missions: { active: false },
      social: { follower: null, setFollower(f) { this.follower = f; rec.follower = f; }, befriend() {} },
      lunch: { active: false, has: () => false, plan() {} }, dating: { active: false, has: () => false, ask() {} },
      shops: { ITEMS: { tea: { kind: 'drink', name: 'Masala chai' }, puff: { kind: 'food', name: 'Veg puff' } } },
      setMarker(x, z, name) { rec.marker = { x, z, name }; }, onPanelClose() {} };
    const mu = createMuse({ api, state, save() {}, say: t => rec.say.push(t),
      banner: (...a) => rec.banner.push(a), dialogue: (who, line) => rec.dialogue.push(line),
      openPanel: (kind, html) => { rec.panel = { kind, html }; }, closePanel: () => { rec.panel = null; },
      player, crowd: { cast: [p], engage() {}, disengage() {}, react() {}, groundAt: () => 0 },
      sound: { blip() {} }, place: n => PLACES[n] ?? null, getHour: () => 10 });
    const goCorner = () => { player.pos.x = mu.corner.x + 1; player.pos.z = mu.corner.z; };
    return { mu, p, rec, state, flags, player, api, goCorner };
  };
  { const m = mk(); let threw = '';
    try { for (const n of [4, 5, 8]) { m.mu.digit('muse-corner', n); m.mu.digit('muse-together', n); } }
    catch (e) { threw = e.message; }
    ok('digit keys past the corner/together panels do not crash (run 74)', !threw, `threw ${threw}`); }
  { const m = mk({ inv: { tea: 1 } }); m.goCorner(); const b0 = m.state.muse.bond;
    m.mu.actOn('corner-note:chai'); m.mu.actOn('corner-gift');
    m.mu.actOn('corner-read'); const t1 = m.rec.panel?.html ?? ''; const b1 = m.state.muse.bond;
    m.mu.actOn('corner-read'); const t2 = m.rec.panel?.html ?? ''; const b2 = m.state.muse.bond;
    ok('note + gift same day: both replies survive and pay (3+4), no overwrite/cooldown loss (run 74)',
      b1 === b0 + 3 && b2 === b0 + 7 && /chai/i.test(t1) && /mat/i.test(t2),
      `bond ${b0}->${b1}->${b2}`); }
  { const m = mk(); m.goCorner(); const b0 = m.state.muse.bond;
    m.mu.actOn('corner-note:thanks'); m.mu.actOn('corner-read'); const b1 = m.state.muse.bond;
    m.mu.actOn('corner-read'); const b2 = m.state.muse.bond;
    ok('reading her reply does not consume the sticky note daily bond (run 74)',
      b1 === b0 + 3 && b2 === b0 + 4, `bond ${b0}->${b1}->${b2}`); }
  { const m = mk(); m.goCorner();
    m.mu.actOn('corner-read'); // sticky daily spent first, isolate the reply
    m.mu.actOn('corner-note:proud');
    m.flags.rewardsOff = true; m.mu.actOn('corner-read');
    const shownCheat = /belong/i.test(m.rec.panel?.html ?? '');
    const bCheat = m.state.muse.bond;
    m.flags.rewardsOff = false; m.mu.actOn('corner-read');
    ok('reply read under cheats stays pinned and pays when cheats end (run 74)',
      shownCheat && m.state.muse.bond === bCheat + 3,
      `shown ${shownCheat} bond ${bCheat}->${m.state.muse.bond}`); }
  { const m = mk(); // her adda: both at the plaza, corner 7 m off in the fixture (5 m real)
    m.p.x = 1; m.p.z = 2; m.player.pos.x = 2; m.player.pos.z = 2;
    m.mu.actOn('invite');
    const idx = ((m.rec.panel?.html ?? '').match(/data-act="invite:/g) ?? []).length - 1;
    m.mu.actOn(`invite:${idx}`);
    const invited = !!m.mu.invite && m.api.social.follower === m.p;
    if (invited) { m.player.pos.x = m.mu.corner.x + 1; m.player.pos.z = m.mu.corner.z;
      m.p.x = m.mu.corner.x + 2; m.p.z = m.mu.corner.z; m.mu.update(0.1, 'play'); }
    ok('invite her to her corner from her own adda: not already-here, arrival lands (run 74)',
      invited && !m.mu.invite && (m.state.muse.invites ?? 0) === 1,
      `invited ${invited} invites ${m.state.muse.invites}`); }
  { const m = mk({ taught: ['machaa'] }); m.goCorner();
    const now = Date.now(), texts = [0, 86400000, 2 * 86400000].map(off =>
      clockAt(now + off, () => { m.mu.actOn('corner-read'); return m.rec.panel?.html ?? ''; }));
    ok('sticky note keeps rotating after you teach her (not one template forever) (run 74)',
      new Set(texts).size === 3, `distinct ${new Set(texts).size}`); }
}

// Run 75: animals at play — fetch offer/throw/return, daily bond cap,
// rewards gate, abandonment, dog-dog play pairing, cat grooming.
{
  const mk = (over = {}) => {
    let hour = over.hour ?? 10, n = 0;
    const state = { animals: { bonds: {}, pets: 0, feeds: 0 }, inventory: {} };
    const player = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, z: 0 }, vehicle: null, flying: false, seat: null, facing: 0, swimming: false };
    const rec = { say: [], xp: 0 };
    const api = { campus: 'ec', gainXp: v => { rec.xp += v; }, rewardsOff: () => !!over.rewardsOff,
      zombie: { active: !!over.zombie }, missions: { active: !!over.mission }, panelOpen: false };
    const spatial = { groundAt: () => 0, collide() {}, solidAt: () => -1 };
    const an = createAnimals({ scene: new THREE.Scene(), world: over.world ?? {}, player,
      crowd: { list: [] }, spatial,
      api, state, save() {}, say: m => rec.say.push(m), dialogue() {},
      place: name => ({ x: (n += 60), z: 0, name }), sound: { blip() {} },
      getHour: () => hour, traffic: null });
    return { an, state, player, rec, api, spatial, setHour: h => { hour = h; } };
  };
  const sim = (m, secs) => { for (let t = 0; t < secs; t += 0.1) m.an.update(0.1, 'play'); };
  const stageFetch = (m, bondV = 40) => {
    const dog = m.an.list.find(a => a.name === 'Brownie');
    m.state.animals.bonds[dog.id] = bondV;
    dog.state = 'follow'; dog.t = 30; dog.followT = 60; dog.petCd = 15; dog.fetchCd = 0;
    m.player.pos.x = dog.x + 3; m.player.pos.z = dog.z; m.player.pos.y = dog.y;
    return dog;
  };
  { const m = mk(), dog = stageFetch(m); sim(m, 6);
    ok('bonded following dog brings a stick and claims F despite pet cooldown (run 75)',
      m.an.fetchOffer()?.a === dog && m.an.nearest()?.a === dog,
      `offer ${m.an.fetchOffer()?.a.name} state ${dog.state} nearest ${m.an.nearest()?.a.name}`); }
  { const m = mk(), dog = stageFetch(m); sim(m, 6);
    const bond0 = m.an.bond(dog);
    m.an.interact(); // throw
    sim(m, 20);
    ok('fetch: throw, chase, return, drop at feet, bond+XP paid once (run 75)',
      m.state.animals.throws === 1 && m.an.bond(dog) === bond0 + 1.5 && m.rec.xp === 2 &&
      m.an.fetchOffer()?.a === dog,
      `throws ${m.state.animals.throws} bond ${bond0}->${m.an.bond(dog)} xp ${m.rec.xp} offer ${m.an.fetchOffer()?.a.name} state ${dog.state}`); }
  { const m = mk({ rewardsOff: true }), dog = stageFetch(m); sim(m, 6);
    m.an.interact(); sim(m, 20);
    ok('fetch under cheats: play happens, no bond/XP/throw counted (run 75)',
      m.an.bond(dog) === 40 && m.rec.xp === 0 && !m.state.animals.throws,
      `bond ${m.an.bond(dog)} xp ${m.rec.xp} throws ${m.state.animals.throws}`); }
  { const m = mk(), dog = stageFetch(m); sim(m, 6); m.an.interact(); sim(m, 1);
    m.player.vehicle = { x: m.player.pos.x, z: m.player.pos.z, y: 0, v: 0, yaw: 0, m: { name: 'car' } };
    sim(m, 1);
    ok('fetch abandoned when player mounts up mid-chase (run 75)',
      !m.an.fetchOffer() && dog.state !== 'fetch-chase' && dog.state !== 'fetch-return',
      `state ${dog.state} offer ${m.an.fetchOffer()?.a.name}`); }
  { const m = mk(), dog = stageFetch(m, 10); sim(m, 6);
    ok('unbonded dog does not offer fetch (run 75)', !m.an.fetchOffer(), `offer ${m.an.fetchOffer()?.a.name}`); }
  { const m = mk();
    const [d1, d2] = m.an.list.filter(a => a.kind === 'dog');
    d2.x = d1.x + 8; d2.z = d1.z; d2.home = { x: d2.x, z: d2.z, y: 0 };
    for (const d of [d1, d2]) { d.state = 'idle'; d.t = 0; d.followT = 0; d.playCd = 0; }
    m.player.pos.x = d1.x + 14; m.player.pos.z = d1.z;
    sim(m, 30);
    const played = [d1, d2].some(d => d.state === 'play') || (d1.playCd > 0 && d2.playCd > 0);
    ok('two awake dogs play-bow/chase each other unprompted (run 75)', played,
      `states ${d1.state}/${d2.state} cds ${d1.playCd}/${d2.playCd}`); }
  { const m = mk();
    const cat = m.an.list.find(a => a.kind === 'cat');
    cat.state = 'idle'; cat.t = 0; m.player.pos.x = cat.x + 9; m.player.pos.z = cat.z;
    let groomed = false;
    for (let t = 0; t < 60 && !groomed; t += 0.1) { m.an.update(0.1, 'play'); groomed = cat.state === 'groom'; }
    ok('cat grooms/stretches in idle time (run 75)', groomed, `state ${cat.state}`); }

  // Run 76: interplay hunt on animals-at-play.
  { const m = mk(), dog = stageFetch(m); sim(m, 6); m.an.interact(); // throw
    // Catch her on the return leg, inside pet range, petCd expired: F here
    // used to pet her idle and strand the stick in her mouth forever.
    let petted = false;
    for (let t = 0; t < 20 && !petted; t += 0.1) { m.an.update(0.1, 'play');
      if (dog.state === 'fetch-return' && Math.hypot(dog.x - m.player.pos.x, dog.z - m.player.pos.z) < 2.6) {
        dog.petCd = 0; petted = m.an.interact(); } }
    sim(m, 10);
    ok('F yields mid-return instead of petting her idle and stranding the stick (run 76)',
      !petted && m.state.animals.throws === 1 && m.an.fetchOffer()?.a === dog,
      `petted ${petted} throws ${m.state.animals.throws} state ${dog.state} offer ${m.an.fetchOffer()?.a.name}`); }
  { const m = mk(), dog = stageFetch(m); m.player.swimming = true; sim(m, 6);
    const offeredSwim = !!m.an.fetchOffer();
    m.player.swimming = false;
    dog.state = 'follow'; dog.t = 30; dog.followT = 60; dog.fetchCd = 0; // escort ended on the swim; re-stage dry
    dog.x = m.player.pos.x - 3; dog.z = m.player.pos.z; dog.y = m.player.pos.y;
    sim(m, 6);
    const offeredDry = !!m.an.fetchOffer();
    m.player.swimming = true; sim(m, 2); // dive in mid-offer
    ok('no fetch offer to a swimming player, offer ends on diving in (run 76)',
      !offeredSwim && offeredDry && !m.an.fetchOffer() && dog.state !== 'fetch-offer',
      `swim ${offeredSwim} dry ${offeredDry} after ${m.an.fetchOffer()?.a.name} state ${dog.state}`); }
  { const m = mk(), dog = stageFetch(m); m.player.pos.y = dog.y + 8; sim(m, 6);
    ok('no fetch offer to a player overhead on a roof/balcony (run 76)',
      !m.an.fetchOffer() && dog.state !== 'fetch-offer',
      `offer ${m.an.fetchOffer()?.a.name} state ${dog.state}`); }
  { const m = mk(), dog = stageFetch(m); sim(m, 6);
    m.spatial.solidAt = () => 1; // facing a wall: every landing is solid
    m.an.interact(); sim(m, 3);
    ok('throw with nowhere clear to land keeps the offer, stick not in the wall (run 76)',
      m.an.fetchOffer()?.a === dog && dog.state === 'fetch-offer' && !m.state.animals.throws,
      `offer ${m.an.fetchOffer()?.a.name} state ${dog.state} throws ${m.state.animals.throws}`); }
  { // Lake straight ahead (facing +z): landing must angle off, never in water.
    const m0 = mk(), dog0 = stageFetch(m0);
    const px = dog0.x + 3, pz = dog0.z;
    const world = { areas: [{ kind: 'water', pts: [[px - 4, pz + 4], [px + 4, pz + 4], [px + 4, pz + 20], [px - 4, pz + 20]] }] };
    const m = mk({ world }), dog = stageFetch(m); sim(m, 6);
    m.an.interact();
    let landedInWater = false;
    for (let t = 0; t < 25; t += 0.1) { m.an.update(0.1, 'play');
      if (dog.state === 'fetch-chase' && dog.x > px - 4 && dog.x < px + 4 && dog.z > pz + 4 && dog.z < pz + 20) landedInWater = true; }
    ok('throw toward the lake angles off — dog never chases into water (run 76)',
      !landedInWater && m.state.animals.throws === 1 && m.an.fetchOffer()?.a === dog,
      `inWater ${landedInWater} throws ${m.state.animals.throws} state ${dog.state}`); }
  { // Road edge at z=1, play midpoint z=2.2 clears it, orbit r=3.2 does not.
    const world = { roads: [{ kind: 'residential', w: 7, pts: [[-50, -2.5], [400, -2.5]] }] };
    const m = mk({ world });
    const [d1, d2] = m.an.list.filter(a => a.kind === 'dog');
    let played = false;
    for (let t = 0; t < 30 && !played; t += 0.1) {
      for (const [d, dx] of [[d1, 0], [d2, 8]]) { d.x = 100 + dx; d.z = 2.2; d.home = { x: d.x, z: d.z, y: 0 };
        if (d.state !== 'play') { d.state = 'idle'; d.t = 0; d.followT = 0; d.playCd = 0; } }
      m.player.pos.x = 114; m.player.pos.z = 2.2;
      m.an.update(0.1, 'play');
      played = d1.state === 'play' || d2.state === 'play'; }
    ok('dog-dog play never starts when its orbit crosses the carriageway (run 76)',
      !played, `states ${d1.state}/${d2.state}`); }
  { const m = mk({ zombie: true });
    const [d1, d2] = m.an.list.filter(a => a.kind === 'dog');
    d2.x = d1.x + 8; d2.z = d1.z; d2.home = { x: d2.x, z: d2.z, y: 0 };
    for (const d of [d1, d2]) { d.state = 'idle'; d.t = 0; d.followT = 0; d.playCd = 0; }
    m.player.pos.x = d1.x + 14; m.player.pos.z = d1.z;
    let played = false;
    for (let t = 0; t < 30; t += 0.1) { m.an.update(0.1, 'play');
      played ||= d1.state === 'play' || d2.state === 'play'; }
    ok('dogs do not start playing during a zombie outbreak (run 76)', !played,
      `states ${d1.state}/${d2.state}`); }
  { const m = mk({ hour: 23.5 });
    const cat = m.an.list.find(a => a.kind === 'cat');
    cat.state = 'idle'; cat.t = 0; cat.groomCd = 0;
    m.player.pos.x = cat.x + 9; m.player.pos.z = cat.z;
    let groomed = false;
    for (let t = 0; t < 30; t += 0.1) { m.an.update(0.1, 'play'); groomed ||= cat.state === 'groom'; }
    ok('deep night: cat sleeps instead of grooming first (run 76)',
      !groomed && cat.state === 'sleep', `groomed ${groomed} state ${cat.state}`); }
  { const m = mk();
    const cat = m.an.list.find(a => a.kind === 'cat');
    cat.state = 'idle'; cat.t = 0; cat.groomCd = 0;
    m.player.pos.x = cat.x + 9; m.player.pos.z = cat.z;
    for (let t = 0; t < 60 && cat.state !== 'groom'; t += 0.1) m.an.update(0.1, 'play');
    const wasGrooming = cat.state === 'groom';
    cat.state = 'flee'; cat.t = 0.1; cat.tx = cat.x + 3; cat.tz = cat.z; // traffic/charge interrupt
    let regroomed = false;
    for (let t = 0; t < 20; t += 0.1) { m.an.update(0.1, 'play'); regroomed ||= cat.state === 'groom'; }
    ok('interrupted groom sets its cooldown — no immediate re-groom (run 76)',
      wasGrooming && !regroomed, `was ${wasGrooming} again ${regroomed} cd ${cat.groomCd}`); }
  { const m = mk(), dog = stageFetch(m); sim(m, 6);
    m.api.panelOpen = true; sim(m, 45); // reading Muse's panel, stick at feet
    m.api.panelOpen = false; sim(m, 1);
    ok('fetch offer waits while a panel is open, does not expire behind it (run 76)',
      m.an.fetchOffer()?.a === dog, `offer ${m.an.fetchOffer()?.a.name} state ${dog.state}`); }
  { const m = mk(), dog = stageFetch(m, 60);
    dog.followWho = { x: dog.x + 1, z: dog.z, y: 0, mode: 'walk', down: false };
    dog.state = 'follow'; dog.greetCd = 0;
    sim(m, 6);
    ok('fetch/greet never steals a dog escorting a student (run 76)',
      !m.an.fetchOffer() && dog.followWho && !m.rec.say.some(s => /trotting over/.test(s)),
      `offer ${m.an.fetchOffer()?.a.name} escort ${!!dog.followWho} say ${m.rec.say.join('|')}`); }
}



// Run 77: evening music adda — dusk song circle, real beat-clap loop,
// once-a-day reward, nobody stolen, interrupts end participation.
{
  const { createAdda, SONGS } = await import('../src/adda.js');
  ok('adda has a songbook of originals (run 77)', SONGS.length >= 5 && SONGS.every(s => s.chords.length === 4 && s.bpm >= 60 && s.bpm <= 120),
    SONGS.map(s => s.title).join(', '));
  const mk = (over = {}) => {
    let hour = over.hour ?? 18.6;
    const cast = ['Aarav Mehta','Diya Nair','Kabir Singh','Ananya Rao','Rohan Shetty','Priya Menon','Muse']
      .map((name, i) => ({ name, x: 6 + i * 2.5, z: 4, y: 0, mode: 'walk', goto: null, path: null, wait: 0, holdT: 0 }));
    if (over.busyFirst) cast[0].engaged = true;
    if (over.lifeFirst) cast[0].life = true;
    const state = { adda: { songs: 0, evenings: 0, best: 0, lastDay: '' }, energy: 50 };
    const player = { pos: { x: 0, y: 0, z: 0 }, vehicle: null, flying: false, seat: null };
    const rec = { xp: 0, befriended: [], released: [], dialogue: [], say: [], strums: 0, claps: 0 };
    const api = { esc: x => x, panelOpen: false, rewardsOff: () => !!over.rewardsOff,
      gainXp: n => { rec.xp += n; }, setMarker() {}, setObjective() {},
      social: { follower: null, befriend: (p, d) => rec.befriended.push([p.name, d]) },
      zombie: { active: !!over.zombie }, missions: { active: !!over.mission },
      life: { gathering: over.lifeNear ? { x: 2, z: 2, members: [] } : null } };
    const crowd = { cast, release: p => { rec.released.push(p.name); p.mode = 'walk'; }, react() {} };
    const adda = createAdda({ scene: new THREE.Scene(), player, crowd, api, state, save() {},
      say: t => rec.say.push(t), dialogue: (w, t) => rec.dialogue.push([w, t]), banner() {},
      place: name => ({ x: 0, z: 0, name }),
      sound: { blip() {}, strum: () => rec.strums++, clap: () => rec.claps++ },
      getHour: () => hour });
    if (over.force) adda.debugForce();
    return { adda, cast, state, player, rec, api, setHour: h => { hour = h; } };
  };
  const step = (m, secs, dt = 0.1) => { for (let t = 0; t < secs; t += dt) {
    for (const p of m.cast) if (p.goto) { const dx = p.goto.x - p.x, dz = p.goto.z - p.z, d = Math.hypot(dx, dz);
      if (d < 0.4) { p.x = p.goto.x; p.z = p.goto.z; p.goto = null; } else { p.x += dx / d * dt * 1.9; p.z += dz / d * dt * 1.9; } }
    m.adda.update(dt, 'play'); } };
  // Play a whole song clapping exactly on each beat the engine reports.
  const playSong = m => {
    m.adda.join();
    let guard = 0;
    while (m.adda.active && guard++ < 4000) {
      const b = m.adda.beat; // {index, phase} phase 0..1 through current beat
      step(m, 0.02, 0.02);
      if (m.adda.active && m.adda.beat.index !== b.index) m.adda.press();
    }
    return guard;
  };
  { const m = mk(); step(m, 14);
    ok('song circle forms at dusk with a guitarist (run 77)',
      (m.adda.circle?.members.length ?? 0) >= 4 && m.adda.circle.arrived >= 3 && !!m.adda.circle.guitarist,
      JSON.stringify(m.adda.circle)); }
  { const m = mk({ hour: 12 }); step(m, 6);
    ok('no adda at midday (run 77)', m.adda.circle === null && m.cast.every(p => !p.adda), ''); }
  { const m = mk({ busyFirst: true, lifeFirst: false }); step(m, 4);
    ok('engaged cast member is never recruited (run 77)',
      !m.adda.circle?.members.includes('Aarav Mehta'), JSON.stringify(m.adda.circle?.members)); }
  { const m = mk(); m.cast[0].life = true; step(m, 4);
    ok('gathering member is never stolen by the adda (run 77)',
      !m.adda.circle?.members.includes('Aarav Mehta'), JSON.stringify(m.adda.circle?.members)); }
  { const m = mk({ lifeNear: true }); step(m, 6);
    ok('no song circle on top of a life gathering (run 77)', m.adda.circle === null, ''); }
  { const m = mk({ zombie: true }); step(m, 6);
    ok('no adda during a zombie outbreak (run 77)', m.adda.circle === null, ''); }
  { const m = mk(); step(m, 14);
    ok('the circle actually plays: strums sound while player is near (run 77)',
      m.rec.strums >= 2 && !!m.adda.song, `strums ${m.rec.strums} song ${m.adda.song?.title}`); }
  { const m = mk(); step(m, 14); playSong(m);
    ok('clapping on the beat finishes a song and pays once (run 77)',
      m.state.adda.songs === 1 && m.rec.xp >= 10 && m.rec.befriended.length >= 3 && m.state.energy > 50,
      `songs ${m.state.adda.songs} xp ${m.rec.xp} friends ${m.rec.befriended.length} energy ${m.state.energy} best ${m.state.adda.best}`);
    const xp1 = m.rec.xp; step(m, 4); playSong(m);
    ok('second song same evening does not farm the full reward (run 77)',
      m.state.adda.songs === 2 && m.rec.xp - xp1 <= 3, `xp2 ${m.rec.xp - xp1}`); }
  { const m = mk({ rewardsOff: true }); step(m, 14); playSong(m);
    ok('creative/cheats: song plays, no rewards, evening not marked (run 77)',
      m.rec.xp === 0 && m.rec.befriended.length === 0 && m.state.adda.evenings === 0,
      `xp ${m.rec.xp} evenings ${m.state.adda.evenings}`); }
  { const m = mk(); step(m, 14); m.adda.join(); step(m, 3);
    m.player.pos.x = 30; step(m, 1);
    ok('walking away ends participation, circle keeps playing (run 77)',
      !m.adda.active && !!m.adda.circle, `active ${m.adda.active}`); }
  { const m = mk(); step(m, 14); m.adda.join(); step(m, 3);
    m.api.zombie.active = true; step(m, 1);
    ok('zombie outbreak ends participation and dissolves the circle (run 77)',
      !m.adda.active && m.adda.circle === null && m.cast.every(p => !p.adda), ''); }
  { const m = mk(); step(m, 14);
    const member = m.cast.find(p => p.adda); member.engaged = true; step(m, 1);
    ok('member who becomes busy is handed back (run 77)',
      !member.adda && !m.adda.circle?.members.includes(member.name),
      JSON.stringify(m.adda.circle?.members)); }
  { const m = mk(); step(m, 14); m.setHour(21.2); step(m, 1);
    ok('circle dissolves after dusk window, members released (run 77)',
      m.adda.circle === null && m.cast.every(p => !p.adda) && m.rec.released.length >= 3,
      `released ${m.rec.released.length}`); }
  { const m = mk(); step(m, 14);
    // Off-beat mashing must not score: press mid-beat repeatedly.
    m.adda.join(); let guard = 0;
    while (m.adda.active && guard++ < 4000) { step(m, 0.02, 0.02);
      if (m.adda.active && m.adda.beat.phase > 0.45 && m.adda.beat.phase < 0.55) m.adda.press(); }
    ok('off-beat mashing scores nothing (run 77)',
      m.state.adda.best === 0 && m.rec.xp <= 3, `best ${m.state.adda.best} xp ${m.rec.xp}`); }
}


// Run 78: adda interplay hunt — member hold against routine-resume, stolen
// member goto, guitarist loss, anticipation clap, befriend-only-arrived.
// The walker below models npc.js #walk faithfully: goto moves you, wait
// holds you, and a walker with neither resumes routine (loiter goto far
// off). holdT alone holds nobody (story run 66).
{
  const { createAdda } = await import('../src/adda.js');
  const mk = () => {
    const cast = ['Aarav Mehta','Diya Nair','Kabir Singh','Ananya Rao','Rohan Shetty','Priya Menon']
      .map((name, i) => ({ name, x: 6 + i * 2.5, z: 4, y: 0, mode: 'walk', goto: null, sendGoal: null, path: null, wait: 0, holdT: 0, speed: 0 }));
    const state = { adda: { songs: 0, evenings: 0, best: 0, lastDay: '' }, energy: 50 };
    const player = { pos: { x: 0, y: 0, z: 0 }, vehicle: null, flying: false, seat: null };
    const rec = { xp: 0, befriended: [], released: [], dialogue: [] };
    const api = { esc: x => x, panelOpen: false, rewardsOff: () => false,
      gainXp: n => { rec.xp += n; }, setMarker() {}, setObjective() {},
      social: { follower: null, befriend: (p, d) => rec.befriended.push(p.name) },
      zombie: { active: false }, missions: { active: false }, life: { gathering: null } };
    const crowd = { cast, route: () => [], release: p => { rec.released.push(p.name); p.goto = null; p.sendGoal = null; }, react() {} };
    const adda = createAdda({ scene: new THREE.Scene(), player, crowd, api, state, save() {},
      say() {}, dialogue: (w, t) => rec.dialogue.push([w, t]), banner() {},
      place: name => ({ x: 0, z: 0, name }),
      sound: { blip() {}, strum() {}, clap() {} }, getHour: () => 18.6 });
    return { adda, cast, state, player, rec, api };
  };
  // npc-faithful step: crowd first (goto/wait/routine), then adda.
  const step = (m, secs, dt = 0.05) => { for (let t = 0; t < secs; t += dt) {
    for (const p of m.cast) {
      if (p.sendGoal && Math.hypot(p.sendGoal.x - p.x, p.sendGoal.z - p.z) < 14) {
        p.goto = { x: p.sendGoal.x, z: p.sendGoal.z, facing: p.sendGoal.facing, speed: 1.7, hold: 30, life: true };
        p.sendGoal = null;
      }
      if (p.sendGoal && !p.goto) { // npc routes the nav graph toward the goal
        const dx = p.sendGoal.x - p.x, dz = p.sendGoal.z - p.z, d = Math.hypot(dx, dz) || 1;
        p.x += dx / d * dt * 1.9; p.z += dz / d * dt * 1.9; p.speed = 1.9; }
      else if (p.goto) { const dx = p.goto.x - p.x, dz = p.goto.z - p.z, d = Math.hypot(dx, dz);
        if (d < 0.14) { p.x = p.goto.x; p.z = p.goto.z; p.holdT = Math.max(p.holdT, p.goto.hold ?? 0); p.goto = null; p.speed = 0; }
        else { p.x += dx / d * dt * 1.7; p.z += dz / d * dt * 1.7; p.speed = 1.7; } }
      else if (p.wait > 0) { p.wait -= dt; p.speed = 0; }
      else if (p.mode === 'walk' && !p.engaged) { // routine resumes: loiter anchor far from the circle
        p.goto = { x: 30, z: 30, speed: 1.3, hold: 0 }; }
      if (p.holdT > 0) p.holdT -= dt;
    }
    m.adda.update(dt, 'play');
  } };
  { const m = mk(); step(m, 14);
    const before = m.adda.circle;
    step(m, 25); // a whole song and more: members must stay in the ring
    const members = m.cast.filter(p => p.adda);
    const maxR = Math.max(...members.map(p => Math.hypot(p.x, p.z)));
    ok('adda members hold the ring against routine-resume (run 78)',
      !!before && members.length >= 4 && maxR < 4.6 && (m.adda.circle?.arrived ?? 0) >= 3,
      `members ${members.length} maxR ${maxR.toFixed(1)} arrived ${m.adda.circle?.arrived}`); }
  { const m = mk(); step(m, 14);
    const member = m.cast.find(p => p.adda);
    member.goto = { x: 0, z: 2.7, speed: 1.7, hold: 30, life: true }; // routed final hop, npc-style
    member.engaged = true; step(m, 0.2);
    ok('stolen adda member: routed goto cleared, talk not overridden (run 78)',
      !member.adda && !member.goto && !member.sendGoal,
      `adda ${member.adda} goto ${JSON.stringify(member.goto)}`); }
  { const m = mk(); step(m, 14);
    const gName = m.adda.circle.guitarist;
    const g = m.cast.find(p => p.name === gName); g.engaged = true; step(m, 12);
    ok('guitarist handed back: circle reassigns guitar to a present member (run 78)',
      !!m.adda.circle && m.adda.circle.guitarist !== gName &&
      m.adda.circle.members.includes(m.adda.circle.guitarist),
      `was ${gName} now ${m.adda.circle?.guitarist} members ${m.adda.circle?.members}`); }
  { const m = mk(); step(m, 14); m.adda.join();
    // Anticipation: press just past mid-beat (too early for the next beat),
    // then clap the next beat on time — it must still count.
    let guard = 0, pressedEarly = false, judged = '';
    while (guard++ < 2000) {
      step(m, 0.01, 0.01);
      const b = m.adda.beat;
      if (!pressedEarly && m.adda.song && b.index >= 2 && b.phase > 0.55 && b.phase < 0.65) {
        m.adda.press(); pressedEarly = true; }
      else if (pressedEarly && b.phase < 0.05) { m.adda.press(); judged = m.adda.judgement; break; }
    }
    ok('early anticipation clap does not consume the next beat (run 78)',
      pressedEarly && (judged === 'perfect' || judged === 'on it' || judged === 'close'),
      `judgement ${judged}`); }
  { const m = mk(); step(m, 14);
    const far = m.cast.find(p => p.adda && p.name !== m.adda.circle.guitarist);
    m.adda.join(); let guard = 0;
    while (m.adda.active && guard++ < 4000) {
      far.x = 25; far.z = 25; // still on their way, never arrives
      const b = m.adda.beat; step(m, 0.02, 0.02);
      if (m.adda.active && m.adda.beat.index !== b.index) m.adda.press();
    }
    ok('friendship only for members who actually sang in the ring (run 78)',
      m.rec.befriended.length >= 2 && !m.rec.befriended.includes(far.name),
      `befriended ${m.rec.befriended.join(',')} far ${far.name}`); }
}


// Run 79 (iPad fullscreen + cursor): fallback mouse capture delta logic.
{
  setMouseCapture(false);
  ok('capture: no delta while released (cursor free)', captureDelta({ clientX: 10, clientY: 10 }) === null, '');
  setMouseCapture(true);
  const seed = captureDelta({ clientX: 100, clientY: 100, movementX: 50, movementY: 50 });
  ok('capture: first move after engage only seeds, no camera jump', mouseCaptured() && seed[0] === 0 && seed[1] === 0, '');
  const mv = captureDelta({ clientX: 130, clientY: 90, movementX: 30, movementY: -10 });
  ok(`capture: movement deltas steer free look (${mv})`, mv[0] === 30 && mv[1] === -10, '');
  const edge = captureDelta({ clientX: 130, clientY: 90, movementX: 25, movementY: 0 });
  ok('capture: movementX past a screen edge still steers', edge[0] === 25, '');
  const noMv = captureDelta({ clientX: 110, clientY: 95 });
  ok(`capture: client deltas when movementX absent (iPad Safari) (${noMv})`, noMv[0] === -20 && noMv[1] === 5, '');
  const jump = captureDelta({ clientX: 900, clientY: 95, movementX: 790, movementY: 0 });
  ok(`capture: reappearing-cursor jump clamped (${jump[0]})`, jump[0] === 160, '');
  setMouseCapture(false);
  ok('capture: release stops free look', !mouseCaptured() && captureDelta({ clientX: 0, clientY: 0 }) === null, '');
  setMouseCapture(true);
  const reseed = captureDelta({ clientX: 500, clientY: 500, movementX: 400, movementY: 0 });
  ok('capture: re-engage reseeds, no jump from the panel position', reseed[0] === 0, '');
  setMouseCapture(false);
}


// Run 80: Ivy's cow crash — a REAL Vehicle (getter-only .v) driven into
// Lakshmi and the chai stall. Run 64's plain-object vehicle masked the
// `v.v = 0` TypeError that froze the game on device.
{
  const mk = () => {
    const places = { 'Beratena Agrahara Metro': { x: 0, z: 0 }, 'Electronic City Metro': { x: 140, z: 0 },
      'Campus Entrance': { x: 0, z: 42 } };
    const world = { roads: [{ kind: 'primary', w: 14, pts: [[-90, 20], [90, 20]] }] };
    const state = { cash: 200, hunger: 50, thirst: 50, energy: 50, inventory: {},
      street: { chais: 0, cowBond: 0, cowPets: 0 } };
    const player = { pos: { x: 0, y: 0, z: 0 }, vehicle: null, flying: false, seat: null, held: null, act() {} };
    const rec = { say: [] };
    const api = { campus: 'ec', esc: x => x, panelOpen: false, panelKind: null, rewardsOff: () => false,
      gainXp() {}, boost() {}, refreshHud() {}, zombie: { active: false }, missions: { active: false } };
    const street = createStreet({ scene: new THREE.Scene(), world, player,
      crowd: { addVendor: o => ({ p: { name: o.name }, ...o }) },
      spatial: { groundAt: () => 0, solidAt: () => -1, collide() {} }, api, state,
      save() {}, spend: () => true, say: t => rec.say.push(t), dialogue() {},
      openPanel() {}, closePanel() {}, place: n => places[n] ?? null, sound: { blip() {} },
      getHour: () => 9, traffic: null });
    return { street, player, rec };
  };
  // Drive like main does: integrate, then gameplay/street update.
  const drive = (m, v, secs) => {
    m.player.vehicle = v; m.player.pos.x = v.x; m.player.pos.z = v.z;
    for (let t = 0; t < secs; t += 1 / 60) {
      v.x += v.vx / 60; v.z += v.vz / 60;
      m.player.pos.x = v.x; m.player.pos.z = v.z;
      m.street.update(1 / 60, 'play');
    }
  };
  const attempt = (key, tx, tz, speed, offZ = 0) => {
    const m = mk(), cow = m.street.cow;
    cow.t = 9999; // grazing, stays put
    const gx = key === 'stall' ? m.street.stall.centre.x : cow.x;
    const gz = key === 'stall' ? m.street.stall.centre.z : cow.z;
    const v = new Vehicle(key === 'stall' ? 'sedan' : key, '#c33', gx - tx, gz + offZ, Math.PI / 2, 0);
    v.ridden = true; v.vx = speed; v.vz = 0;
    let err = null;
    try { drive(m, v, 3); } catch (e) { err = e.message; }
    return { m, v, cow, err, d: Math.hypot(v.x - gx, v.z - gz),
      spd: Math.hypot(v.vx, v.vz), cowMoved: Math.hypot(cow.x - gx, cow.z - gz) };
  };
  { const r = attempt('duke', 9, 0, 12);
    ok('bike into the cow: no crash, stops at her, she is unmoved (run 80)',
      !r.err && r.d >= 1.7 && r.d < 3 && r.spd < 0.5 && Number.isFinite(r.v.x + r.v.z + r.v.vx) &&
      r.cowMoved < 0.01 && r.v.impact > 0 && r.v.impact <= 0.65,
      `err ${r.err} dist ${r.d.toFixed(2)} spd ${r.spd.toFixed(2)} impact ${r.v.impact.toFixed(2)}`);
    // Reverse away from her: must actually leave, not stay glued.
    let err = null; const d0 = r.d;
    try { r.v.vx = -3.5; r.v.vz = 0; drive(r.m, r.v, 1.2); } catch (e) { err = e.message; }
    const d1 = Math.hypot(r.v.x - r.cow.x, r.v.z - r.cow.z);
    ok('reverse away from the cow works after the stop (run 80)', !err && d1 > d0 + 1.5,
      `err ${err} dist ${d0.toFixed(2)} -> ${d1.toFixed(2)}`); }
  { const r = attempt('sedan', 14, 0, 18);
    ok('car into the cow at speed: nose stops before her, no crash (run 80)',
      !r.err && r.d >= 2.9 && r.d < 4.2 && r.spd < 0.5 && r.cowMoved < 0.01,
      `err ${r.err} dist ${r.d.toFixed(2)} spd ${r.spd.toFixed(2)}`); }
  { const r = attempt('duke', 9, 0, 10, 1.35);
    ok('glancing bike slides around the cow instead of dead-stopping (run 80)',
      !r.err && (r.v.x > r.cow.x + 0.5 || r.spd > 1.5) && Number.isFinite(r.v.x + r.v.z),
      `err ${r.err} x-cow ${(r.v.x - r.cow.x).toFixed(2)} spd ${r.spd.toFixed(2)} dist ${r.d.toFixed(2)}`); }
  { const r = attempt('stall', 14, 0, 14);
    ok('car into the chai stall: no crash, stops at the counter (run 80)',
      !r.err && r.d >= 3.0 && r.spd < 0.5, `err ${r.err} dist ${r.d.toFixed(2)} spd ${r.spd.toFixed(2)}`); }
}


// Run 80: Nila, the campus ghost — night rounds, shy of speed, slow trust.
{
  const mk = (over = {}) => {
    let hour = over.hour ?? 23;
    const places = { 'PESU Library': { x: 0, z: 0 }, 'Beratena Agrahara Lake': { x: 160, z: 60 }, 'Plaza': { x: -80, z: 40 } };
    const world = { roads: [{ kind: 'primary', w: 14, pts: [[-90, 20], [90, 20]] }] };
    const state = { cash: 200, inventory: { tea: 1 },
      ghost: { trust: 0, nights: 0, talks: 0, gifts: 0, chapter: 0, met: 0, lastNight: '', bookmark: 0 },
      ...(over.state ?? {}) };
    const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, y: 0, z: 0 },
      vehicle: null, flying: false, seat: null };
    const rec = { say: [], dialogue: [], banners: [], xp: 0, panelHtml: '' };
    const api = { campus: 'ec', esc: x => x, panelOpen: false, panelKind: null,
      rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; }, refreshHud() {},
      zombie: { active: !!over.zombie }, missions: { active: !!over.missions },
      animals: { list: over.dogs ?? [] },
      openPanel: (kind, html) => { api.panelKind = kind; api.panelOpen = true; rec.panelHtml = html; },
      closePanel: () => { api.panelKind = null; api.panelOpen = false; } };
    const ghost = createGhost({ scene: new THREE.Scene(), world,
      spatial: over.spatial ?? { groundAt: () => 0, solidAt: () => -1, collide() {} },
      player, api, state, save() {}, say: t => rec.say.push(t),
      dialogue: (w, t) => rec.dialogue.push([w, t]),
      banner: (a, b, c) => rec.banners.push([a, b, c]),
      place: n => places[n] ?? null, sound: { blip() {} }, getHour: () => hour });
    return { ghost, state, player, rec, api, setHour: h => { hour = h; } };
  };
  const step = (m, secs) => { for (let t = 0; t < secs; t += 0.1) m.ghost.update(0.1, 'play'); };
  const beside = (m, d = 2.2) => { m.player.pos.x = m.ghost.her.x + d; m.player.pos.z = m.ghost.her.z; m.player.pos.y = 0; };
  { const m = mk(); m.ghost.debugManifest(); step(m, 2);
    ok('Nila manifests on her night rounds at a real haunt (run 80)',
      m.ghost.present && m.ghost.haunts.length === 3 && m.ghost.her.opacity > 0.1 &&
      m.state.ghost.nights === 1, `haunt ${m.ghost.her.haunt?.label} opacity ${m.ghost.her.opacity.toFixed(2)}`);
    m.setHour(12); step(m, 3);
    ok('she is gone by day (run 80)', !m.ghost.present, `state ${m.ghost.her.state}`); }
  { const m = mk(); m.ghost.debugManifest(); beside(m, 9); step(m, 2); // seen her first
    m.player.vel.x = -6; step(m, 0.5); // charging at her
    ok('charging at her: she is simply not there any more (run 80)',
      !m.ghost.present && m.rec.say.some(t => /shy of speed/.test(t)),
      `state ${m.ghost.her.state} say ${JSON.stringify(m.rec.say.at(-1))}`); }
  { const m = mk(); m.ghost.debugManifest(); beside(m, 2.2); m.player.vel.x = 0; step(m, 1);
    const near = m.ghost.nearest();
    const opened = m.ghost.interact();
    ok('slow approach: she stays, F opens her chapter (run 80)',
      !!near && opened && m.api.panelKind === 'ghost' && /night rounds/.test(m.rec.panelHtml),
      `panel ${m.api.panelKind}`);
    m.ghost.choose('listen');
    ok('listening tells chapter 1 and grows trust (run 80)',
      m.state.ghost.chapter === 1 && m.state.ghost.trust === 8 && m.rec.xp === 12,
      `chapter ${m.state.ghost.chapter} trust ${m.state.ghost.trust} xp ${m.rec.xp}`);
    m.ghost.her.talkCd = 0; m.ghost.interact(); m.ghost.choose('gift');
    const capped = m.state.ghost.trust;
    m.ghost.her.talkCd = 0; m.ghost.interact(); m.ghost.choose('listen');
    ok('gift accepted, nightly trust cap holds (no farming her) (run 80)',
      capped === 14 && m.state.ghost.trust === 14 && !m.state.inventory.tea && m.state.ghost.gifts === 1,
      `trust ${capped} -> ${m.state.ghost.trust}`); }
  { const m = mk({ rewardsOff: true }); m.ghost.debugManifest(); beside(m); step(m, 0.5);
    m.ghost.interact(); m.ghost.choose('listen');
    ok('cheats/creative: she still talks, trust does not pay (run 80)',
      m.state.ghost.trust === 0 && m.state.ghost.talks === 1, `trust ${m.state.ghost.trust}`); }
  { const m = mk({ zombie: true }); m.ghost.debugManifest(); step(m, 2);
    ok('she withdraws during a zombie outbreak (run 80)', !m.ghost.present, `state ${m.ghost.her.state}`); }
  { const dog = { kind: 'dog', name: 'Biscuit', x: 0, z: 0, y: 0, yaw: 0, state: 'idle' };
    const m = mk({ dogs: [dog] }); m.ghost.debugManifest();
    dog.x = m.ghost.her.x + 8; dog.z = m.ghost.her.z;
    beside(m, 14); step(m, 0.5);
    ok('dogs notice her first (run 80)',
      m.rec.say.some(t => /Biscuit is staring/.test(t)) && Math.abs(dog.yaw - Math.atan2(-8, 0)) < 0.01,
      `say ${JSON.stringify(m.rec.say.at(-1))} yaw ${dog.yaw.toFixed(2)}`); }
  { const m = mk({ state: { ghost: { trust: 90, nights: 9, talks: 20, gifts: 4, chapter: 4, met: 1, lastNight: '', bookmark: 0 } } });
    m.ghost.debugManifest(); beside(m); step(m, 0.5);
    m.ghost.interact(); m.ghost.choose('listen');
    const finale = m.state.ghost.bookmark === 1 && m.state.ghost.chapter === GHOST_CHAPTERS.length;
    beside(m, 8); m.player.vel.x = -7; step(m, 0.5);
    ok('final chapter: her bookmark, and she no longer vanishes from you (run 80)',
      finale && m.ghost.present, `bookmark ${m.state.ghost.bookmark} present ${m.ghost.present}`);
    ok('phone diary carries her (run 80)', /night librarian/.test(m.ghost.diaryHtml()), m.ghost.diaryHtml().slice(0, 80)); }
}


// Run 81: interplay hunt on Nila — F ownership, choose re-entry, the
// nightly cap across midnight/reload, panel vs dawn/drift, swimming,
// unseen vanish, dog-notice cooldown, drift through solids.
{
  const mk = (over = {}) => {
    let hour = over.hour ?? 23;
    const places = { 'PESU Library': { x: 0, z: 0 }, 'Beratena Agrahara Lake': { x: 160, z: 60 }, 'Plaza': { x: -80, z: 40 } };
    const world = { roads: [{ kind: 'primary', w: 14, pts: [[-90, 20], [90, 20]] }] };
    const state = over.state ?? { cash: 200, inventory: { tea: 1 },
      ghost: { trust: 0, nights: 0, talks: 0, gifts: 0, chapter: 0, met: 0, lastNight: '', bookmark: 0 } };
    const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, y: 0, z: 0 },
      vehicle: null, flying: false, seat: null, swimming: false };
    const rec = { say: [], dialogue: [], banners: [], xp: 0, panelHtml: '' };
    const api = { campus: 'ec', esc: x => x, panelOpen: false, panelKind: null,
      rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; }, refreshHud() {},
      zombie: { active: !!over.zombie }, missions: { active: !!over.missions },
      animals: { list: over.dogs ?? [] },
      openPanel: (kind, html) => { api.panelKind = kind; api.panelOpen = true; rec.panelHtml = html; },
      closePanel: () => { api.panelKind = null; api.panelOpen = false; } };
    const ghost = createGhost({ scene: new THREE.Scene(), world,
      spatial: over.spatial ?? { groundAt: () => 0, solidAt: () => -1, collide() {} },
      player, api, state, save() {}, say: t => rec.say.push(t),
      dialogue: (w, t) => rec.dialogue.push([w, t]),
      banner: (a, b, c) => rec.banners.push([a, b, c]),
      place: n => places[n] ?? null, sound: { blip() {} }, getHour: () => hour });
    return { ghost, state, player, rec, api, setHour: h => { hour = h; } };
  };
  const step = (m, secs) => { for (let t = 0; t < secs; t += 0.1) m.ghost.update(0.1, 'play'); };
  const beside = (m, d = 2.2) => { m.player.pos.x = m.ghost.her.x + d; m.player.pos.z = m.ghost.her.z; m.player.pos.y = 0; };
  { const m = mk(); m.ghost.debugManifest(); beside(m); step(m, 0.5);
    m.ghost.interact(); m.ghost.choose('listen'); // talkCd now 20 s
    ok('talk cooldown: she yields F and the prompt instead of eating them (run 81)',
      m.ghost.nearest() === null && m.ghost.interact() === false,
      `nearest ${JSON.stringify(m.ghost.nearest())}`); }
  { const m = mk(); m.ghost.debugManifest(); beside(m); step(m, 0.5);
    m.ghost.interact(); m.ghost.choose('listen'); m.ghost.choose('listen'); m.ghost.choose('gift');
    ok('choose cannot double-fire: one talk, one payment (run 81)',
      m.state.ghost.trust === 8 && m.state.ghost.chapter === 1 && m.state.inventory.tea === 1,
      `trust ${m.state.ghost.trust} chapter ${m.state.ghost.chapter} tea ${m.state.inventory.tea}`); }
  { const m = mk(); m.state.inventory = {}; m.ghost.debugManifest(); beside(m); step(m, 0.5);
    m.ghost.interact(); m.ghost.choose('gift'); // no gift held: must not advance the chapter
    ok('gift with empty hands advances nothing (run 81)',
      m.state.ghost.chapter === 0 && m.state.ghost.trust === 0 && m.state.ghost.gifts === 0,
      `chapter ${m.state.ghost.chapter} trust ${m.state.ghost.trust}`); }
  { const nk = ghostMod.nightKeyOf;
    ok('her night does not reset at midnight (run 81)',
      typeof nk === 'function' &&
      nk(new Date(2026, 11, 24, 23, 0)) === nk(new Date(2026, 11, 25, 2, 0)) &&
      nk(new Date(2026, 11, 24, 23, 0)) !== nk(new Date(2026, 11, 25, 23, 0)),
      `nightKeyOf ${typeof nk}`); }
  { const m = mk(); m.ghost.debugManifest(); beside(m); step(m, 0.5);
    m.ghost.interact(); m.ghost.choose('listen'); // +8 tonight
    const m2 = mk({ state: m.state }); // reload: same save, fresh instance
    m2.ghost.debugManifest(); beside(m2); step(m2, 0.5);
    m2.ghost.interact(); m2.ghost.choose('gift'); // +6 = 14 cap
    m2.ghost.her.talkCd = 0; m2.ghost.interact(); m2.ghost.choose('listen');
    ok('nightly cap survives a reload (no farm by reloading) (run 81)',
      m.state.ghost.trust === 14, `trust ${m.state.ghost.trust}`); }
  { const m = mk(); m.ghost.debugManifest(); beside(m); step(m, 0.5);
    m.ghost.interact(); m.setHour(12); step(m, 3); // dawn mid-conversation
    const panelAfterDawn = m.api.panelKind;
    m.ghost.choose('listen');
    ok('dawn closes her panel; no payment to an absent ghost (run 81)',
      panelAfterDawn === null && m.state.ghost.trust === 0 && m.state.ghost.chapter === 0,
      `panel ${panelAfterDawn} trust ${m.state.ghost.trust} chapter ${m.state.ghost.chapter}`); }
  { const m = mk(); m.ghost.debugManifest(); beside(m); step(m, 0.5);
    const x0 = m.ghost.her.x, z0 = m.ghost.her.z;
    m.ghost.interact(); m.ghost.her.t = 0.01; step(m, 6); // point rotation due mid-talk
    const moved = Math.hypot(m.ghost.her.x - x0, m.ghost.her.z - z0);
    ok('she does not drift away mid-conversation (run 81)',
      moved < 0.5 && m.api.panelKind === 'ghost', `moved ${moved.toFixed(2)} m`); }
  { const m = mk(); m.ghost.debugManifest(); beside(m); m.player.swimming = true; step(m, 0.5);
    ok('no speaking softly while swimming (run 81)', m.ghost.nearest() === null,
      `nearest ${JSON.stringify(m.ghost.nearest())}`); }
  { const m = mk(); m.ghost.debugManifest(); beside(m, 9); m.player.vel.x = -6; step(m, 0.3);
    ok('manifesting unseen beside a sprinter: she leaves silently (run 81)',
      !m.ghost.present && !m.rec.say.some(t => /shy of speed/.test(t)),
      `say ${JSON.stringify(m.rec.say)}`); }
  { const dog = { kind: 'dog', name: 'Biscuit', x: 0, z: 0, y: 0, yaw: 0, state: 'sleep' };
    const m = mk({ dogs: [dog], missions: true }); m.ghost.debugManifest();
    dog.x = m.ghost.her.x + 8; dog.z = m.ghost.her.z; beside(m, 14); step(m, 1);
    const suppressed = !m.rec.say.some(t => /staring/.test(t));
    m.api.missions.active = false; step(m, 6);
    ok('dog-notice: busy suppression does not burn the cooldown, sleepers keep their yaw (run 81)',
      suppressed && m.rec.say.some(t => /Biscuit is staring/.test(t)) && dog.yaw === 0,
      `say ${JSON.stringify(m.rec.say)} yaw ${dog.yaw}`); }
  { let wall = false; const spatial = { groundAt: () => 0, collide() {},
      solidAt: (x, z) => (wall && Math.hypot(x - hx, z - hz) > 1 ? 1 : -1) };
    let hx = 0, hz = 0;
    const m = mk({ spatial }); m.ghost.debugManifest();
    hx = m.ghost.her.x; hz = m.ghost.her.z; wall = true;
    m.ghost.her.t = 0.01; step(m, 5); // new drift point due, every path solid
    const moved = Math.hypot(m.ghost.her.x - hx, m.ghost.her.z - hz);
    ok('her drift never straight-lines through solids (run 81)', moved < 1.2,
      `moved ${moved.toFixed(2)} m into solid`); }
}

// Run 82: squirrels & crows — fellow residents. Feed/watch/trust, scatter
// and climb/flight, night roost, F yield, rewards gate, crow gift.
{
  let critMod = null;
  try { critMod = await import('../src/critters.js'); } catch { /* pre-fix */ }
  const mk = (over = {}) => {
    let hour = over.hour ?? 9;
    const places = { 'Plaza': { x: 0, z: 0 }, 'PESU Library': { x: 60, z: 0 },
      'Mini Canteen': { x: -60, z: 30 }, 'Pixel Park': { x: 120, z: -40 },
      'Boys Hostel': { x: -120, z: -60 }, 'Vakula Canteen': { x: -40, z: 90 },
      'Campus Entrance': { x: 40, z: 120 }, 'MRD Student Center': { x: 90, z: 80 },
      'Parking Lot': { x: 160, z: 40 }, 'PES Cricket Ground': { x: -160, z: 60 } };
    const state = over.state ?? { cash: 200, inventory: { puff: 2 },
      critters: { trust: {}, feeds: 0, watches: 0, gifts: 0, watched: {}, lastDay: '' } };
    const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, y: 0, z: 0 },
      vehicle: null, flying: false, seat: null, swimming: false };
    const rec = { say: [], dialogue: [], xp: 0, earned: 0 };
    const api = { campus: 'ec', esc: x => x, panelOpen: !!over.panel,
      rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
      earn: n => { rec.earned += n; state.cash += n; return n; }, refreshHud() {},
      zombie: { active: !!over.zombie }, missions: { active: !!over.missions } };
    const solids = [];
    const rrPlaces = { 'PES Lawn': { x: 0, z: 0 }, 'Golden Jubilee Block': { x: 60, z: 0 },
      'PES Food Court': { x: -60, z: 30 }, 'PES Boys Hostel': { x: -120, z: -60 },
      'Student Lounge': { x: 120, z: -40 }, 'MRD Block': { x: -40, z: 90 },
      'Admission Enquiry': { x: 40, z: 120 }, 'BE Block': { x: 90, z: 80 },
      'PES University Cricket Ground': { x: -160, z: 60 } };
    if (over.campus) api.campus = over.campus;
    const critters = critMod.createCritters({ scene: new THREE.Scene(),
      world: { roads: [], areas: [] },
      spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
        addSolid: (shape, y0, y1) => solids.push([shape, y0, y1]) },
      player, api, state, save() {}, say: t => rec.say.push(t),
      dialogue: (w, t) => rec.dialogue.push([w, t]), banner() {},
      place: n => (over.campus === 'rr' ? rrPlaces : places)[n] ?? null,
      sound: { blip() {} }, getHour: () => hour });
    return { critters, state, player, rec, api, over, solids, setHour: h => { hour = h; } };
  };
  const step = (m, secs) => { for (let t = 0; t < secs; t += 0.1) m.critters.update(0.1, 'play'); };
  const groundOne = (m, kind) => m.critters.list.find(c => c.kind === kind && c.y < 1.2);
  const beside = (m, c, d = 2) => { m.player.pos.x = c.x + d; m.player.pos.z = c.z; m.player.pos.y = 0; };
  if (!critMod?.createCritters) {
    ok('critters module exists (run 82)', false, 'src/critters.js missing');
  } else {
    { const m = mk(); const sq = m.critters.list.filter(c => c.kind === 'squirrel');
      const cr = m.critters.list.filter(c => c.kind === 'crow');
      const names = new Set(m.critters.list.map(c => c.name));
      ok('named squirrels and crows live here (run 82)',
        sq.length >= 5 && cr.length >= 6 && names.size === m.critters.list.length,
        `sq ${sq.length} cr ${cr.length}`); }
    { const m = mk(); step(m, 2); const c = groundOne(m, 'squirrel'); beside(m, c); step(m, 0.3);
      const hit = m.critters.nearest(); const fed = hit && m.critters.interact();
      ok('feed a squirrel: cheapest food, trust, F yields on cooldown (run 82)',
        !!fed && m.state.inventory.puff === 1 && (m.state.critters.trust[c.id] ?? 0) > 0 &&
        m.state.critters.feeds === 1 && m.rec.xp > 0 && m.critters.nearest() === null,
        `puff ${m.state.inventory.puff} trust ${m.state.critters.trust[c.id]} xp ${m.rec.xp}`); }
    { const m = mk(); m.state.inventory = {}; step(m, 2); const c = groundOne(m, 'crow'); beside(m, c); step(m, 0.3);
      m.critters.interact(); const xp1 = m.rec.xp, tr1 = m.state.critters.trust[c.id] ?? 0;
      c.cd = 0; beside(m, c); m.critters.interact();
      ok('watch quietly pays once per critter per day, no farming (run 82)',
        xp1 > 0 && tr1 > 0 && m.rec.xp === xp1 && (m.state.critters.trust[c.id] ?? 0) === tr1,
        `xp ${xp1}->${m.rec.xp} trust ${tr1}`); }
    { const m = mk(); step(m, 2); const c = groundOne(m, 'squirrel');
      m.player.pos.x = c.x + 5; m.player.pos.z = c.z; m.player.vel.x = -6.4; step(m, 2.5);
      ok('charge a squirrel: it flees home and climbs (run 82)', c.y > 1.8,
        `state ${c.state} y ${c.y.toFixed(2)}`); }
    { const m = mk(); step(m, 2); const c = groundOne(m, 'crow');
      m.player.pos.x = c.x + 5; m.player.pos.z = c.z; m.player.vel.x = -6.4; step(m, 1.2);
      const flew = c.y > 2.5; m.player.vel.x = 0; m.player.pos.x = 400; step(m, 14);
      ok('charge a crow: scatter flight, then resettle (run 82)',
        flew && c.y < 6 && c.state !== 'fly', `flew ${flew} state ${c.state} y ${c.y.toFixed(2)}`); }
    { const m = mk({ rewardsOff: true }); step(m, 2); const c = groundOne(m, 'squirrel'); beside(m, c); step(m, 0.3);
      m.critters.interact();
      ok('cheats/creative: nothing fed, no trust (run 82)',
        m.state.inventory.puff === 2 && !(m.state.critters.trust[c.id] > 0) && m.rec.xp === 0,
        `puff ${m.state.inventory.puff}`); }
    { const m = mk({ hour: 23 }); step(m, 6);
      const sq = m.critters.list.filter(c => c.kind === 'squirrel');
      const anyHit = sq.some(c => { beside(m, c); return m.critters.nearest(); });
      ok('night: squirrels roost up their trees, no F (run 82)',
        sq.every(c => c.y > 2) && !anyHit, `ys ${sq.map(c => c.y.toFixed(1)).join(',')}`); }
    { const m = mk({ zombie: true }); step(m, 2); const c = groundOne(m, 'crow') ?? m.critters.list[0];
      beside(m, c); step(m, 1);
      ok('outbreak: critters scatter and yield F (run 82)', m.critters.nearest() === null,
        `nearest ${JSON.stringify(m.critters.nearest())}`); }
    { const m = mk(); step(m, 2); const c = groundOne(m, 'crow');
      m.state.critters.trust[c.id] = 24; beside(m, c); step(m, 0.3); m.critters.interact(); step(m, 3);
      ok('a trusted crow brings a shiny gift (run 82)',
        m.state.critters.gifts >= 1 && m.rec.earned > 0,
        `gifts ${m.state.critters.gifts} earned ${m.rec.earned}`); }
    { const m = mk(); step(m, 2); const c = groundOne(m, 'squirrel'); beside(m, c);
      m.player.swimming = true;
      const swimNull = m.critters.nearest() === null; m.player.swimming = false; m.api.panelOpen = true;
      ok('no critter F while swimming or in a panel (run 82)',
        swimNull && m.critters.nearest() === null, ''); }
    { const m = mk(); const html = m.critters.diaryHtml();
      ok('phone diary carries the critters (run 82)', /squirrel/i.test(html) && /crow/i.test(html),
        html.slice(0, 80)); }
    // Run 83 interplay: gift seams, cross-campus ids, tree collision.
    { const m = mk(); m.state.inventory = {}; step(m, 2); const c = groundOne(m, 'crow');
      m.state.critters.trust[c.id] = 24; beside(m, c); step(m, 0.3); m.critters.interact(); step(m, 4);
      ok('watching across a trust milestone still earns the crow gift (run 83)',
        (m.state.critters.trust[c.id] ?? 0) >= 25 && m.state.critters.gifts >= 1 && m.rec.earned > 0,
        `trust ${m.state.critters.trust[c.id]} gifts ${m.state.critters.gifts} earned ${m.rec.earned}`); }
    { const m = mk(); step(m, 2); const c = groundOne(m, 'crow');
      m.state.critters.trust[c.id] = 24; beside(m, c); step(m, 0.3); m.critters.interact();
      m.api.panelOpen = true; step(m, 4);
      const duringPanel = m.rec.earned;
      m.api.panelOpen = false; step(m, 4);
      ok('crow gift waits out an open panel, then lands (run 83)',
        duringPanel === 0 && m.rec.earned > 0 && m.state.critters.gifts === 1,
        `during ${duringPanel} after ${m.rec.earned} gifts ${m.state.critters.gifts}`); }
    { const m = mk(); step(m, 2); const c = groundOne(m, 'crow');
      m.state.critters.trust[c.id] = 24; beside(m, c); step(m, 0.3); m.critters.interact();
      m.over.rewardsOff = true; step(m, 4);
      const duringOff = m.rec.earned;
      m.over.rewardsOff = false; step(m, 4);
      ok('crow gift is not swallowed by a rewards toggle mid-gift (run 83)',
        duringOff === 0 && m.rec.earned > 0 && m.state.critters.gifts === 1,
        `during ${duringOff} after ${m.rec.earned} gifts ${m.state.critters.gifts}`); }
    { const m = mk(); step(m, 2); const c = groundOne(m, 'crow');
      m.state.critters.trust[c.id] = 24; beside(m, c); step(m, 0.3); m.critters.interact();
      m.api.zombie.active = true; step(m, 4);
      const duringOutbreak = m.rec.earned;
      m.api.zombie.active = false; step(m, 4);
      ok('crow gift waits out an outbreak, then lands (run 83)',
        duringOutbreak === 0 && m.rec.earned > 0 && m.state.critters.gifts === 1,
        `during ${duringOutbreak} after ${m.rec.earned} gifts ${m.state.critters.gifts}`); }
    { const ec = mk(), rr = mk({ campus: 'rr' });
      const ecIds = new Set(ec.critters.list.map(c => c.id));
      const shared = rr.critters.list.filter(c => ecIds.has(c.id));
      ok('EC and RR critters are different residents (no shared trust ids) (run 83)',
        rr.critters.list.length >= 10 && shared.length === 0,
        `rr ${rr.critters.list.length} shared ${shared.map(c => c.id).join(',')}`); }
    { const m = mk();
      const trunkSolids = m.solids.filter(([s]) => Array.isArray(s) && s.length === 3 && s[2] > 0.1 && s[2] < 0.6);
      ok('every critter home tree trunk is solid (run 83)',
        trunkSolids.length >= m.critters.list.length,
        `solids ${trunkSolids.length} critters ${m.critters.list.length}`); }
  }
}


// ---- Run 84: campus buzz — the campus talks about you ----
{
  let buzzMod = null;
  try { buzzMod = await import('../src/buzz.js'); } catch { /* pre-feature */ }
  const mk = (over = {}) => {
    const state = { animals: { bonds: {}, pets: 0, feeds: 0 }, critters: { trust: {}, feeds: 0, watches: 0, gifts: 0 },
      missionsDone: [], academics: { know: {}, exams: 0, bestGrade: null }, lunches: 0, dating: { dates: 0, best: 0 },
      adda: { songs: 0, evenings: 0, best: 0 }, life: { joins: 0, joined: {} }, fines: 0, stunts: 0, talks: 0,
      lake: { seen: {}, watches: 0, dawns: 0 }, ghost: { talks: 0 }, badminton: { wins: 0 }, tabletennis: { wins: 0 },
      carrom: { wins: 0, queens: 0 }, street: { chais: 0, cowPets: 0 }, muse: { bond: 0, met: 0 }, ...over.state };
    const rec = { dialogue: [], banners: [], xp: 0, said: [] };
    const api = { esc: x => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;'),
      panelOpen: false, zombie: { active: false }, missions: { active: null },
      rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; } };
    const player = { pos: { x: 0, y: 0, z: 0 }, vehicle: null };
    const crowd = { cast: over.cast ?? [{ name: 'Asha Rao', x: 5, z: 0 }], react() {} };
    const buzz = buzzMod?.createBuzz({ api, state, player, crowd, save() {},
      say: t => rec.said.push(t), dialogue: (w, t) => rec.dialogue.push([w, t]),
      banner: (a, b, c) => rec.banners.push([a, b, c]), getHour: () => 12 });
    return { buzz, state, rec, api, player, crowd };
  };
  const step = (m, secs) => { for (let t = 0; t < secs; t += 0.5) m.buzz.update(0.5, 'play'); };
  if (!buzzMod) ok('buzz module exists (run 84)', false, 'src/buzz.js missing');
  else {
    ok('buzz deeds cover kindness and menace (run 84)',
      buzzMod.DEEDS.length >= 8 && buzzMod.DEEDS.some(d => d.id === 'feeds') && buzzMod.DEEDS.some(d => d.menace),
      `deeds ${buzzMod.DEEDS.map(d => d.id).join(',')}`);
    { const m = mk({ state: { animals: { bonds: {}, pets: 0, feeds: 50 } } }); step(m, 3);
      ok('old save adopts a baseline, no rumour eruption (run 84)',
        m.buzz.rumours.length === 0, `rumours ${m.buzz.rumours.length}`); }
    { const m = mk({ cast: [] }); step(m, 2); m.state.animals.feeds += 1; step(m, 3);
      const r = m.buzz.rumours.find(x => x.kind === 'feeds');
      ok('a deed becomes a whisper (run 84)', !!r && r.spread < 34 && !r.heard,
        `rumour ${JSON.stringify(r)}`); }
    { const m = mk({ cast: [] }); step(m, 2); m.state.animals.feeds += 1; step(m, 3);
      m.api.panelOpen = true; step(m, 600);
      const r = m.buzz.rumours.find(x => x.kind === 'feeds');
      const duringPanel = m.rec.banners.length;
      m.api.panelOpen = false; step(m, 3);
      ok('rumour spreads to legend, title banner waits out a panel (run 84)',
        r.spread >= 75 && duringPanel === 0 && m.rec.banners.length === 1 &&
        m.state.buzz.titles.length === 1,
        `spread ${r.spread.toFixed(0)} banners ${duringPanel}->${m.rec.banners.length} titles ${m.state.buzz.titles}`); }
    { const m = mk(); step(m, 2); m.state.animals.feeds += 1; step(m, 3);
      const first = m.rec.dialogue.length; step(m, 10);
      ok('you overhear your own whisper near students, once per stage (run 84)',
        first === 1 && m.rec.dialogue.length === 1 && m.buzz.rumours[0].heard >= 1,
        `dialogue ${first}->${m.rec.dialogue.length} heard ${m.buzz.rumours[0]?.heard}`); }
    { const m = mk(); m.api.zombie.active = true; step(m, 2); m.state.animals.feeds += 1; step(m, 5);
      const during = m.rec.dialogue.length;
      m.api.zombie.active = false; step(m, 3);
      ok('no overhearing mid-outbreak; it lands after (run 84)',
        during === 0 && m.rec.dialogue.length === 1, `during ${during} after ${m.rec.dialogue.length}`); }
    { const m = mk(); step(m, 2); m.state.fines += 150; step(m, 3); // one real fine
      const r = m.buzz.rumours.find(x => x.kind === 'fines');
      ok('fines breed a menace rumour (run 84)', !!r, `rumours ${JSON.stringify(m.buzz.rumours)}`); }
    { const m = mk({ cast: [] }); step(m, 2);
      for (let i = 0; i < 40; i++) { m.state.animals.feeds += 1; step(m, 2); }
      const feeds = m.buzz.rumours.filter(x => x.kind === 'feeds');
      ok('repeat deeds refresh one rumour, never flood (run 84)',
        feeds.length === 1 && m.buzz.rumours.length <= 8, `feeds ${feeds.length} total ${m.buzz.rumours.length}`); }
    { const m = mk(); step(m, 2); m.state.animals.feeds += 1; step(m, 400);
      const xp1 = m.rec.xp; step(m, 400);
      ok('hearing your legend pays XP once (run 84)', xp1 > 0 && m.rec.xp === xp1,
        `xp ${xp1}->${m.rec.xp}`); }
    { const m = mk({ rewardsOff: true }); step(m, 2); m.state.animals.feeds += 1; step(m, 400);
      ok('cheats: rumour still spreads, XP pauses (run 84)',
        m.rec.xp === 0 && m.buzz.rumours[0]?.spread >= 75, `xp ${m.rec.xp} spread ${m.buzz.rumours[0]?.spread}`); }
    { const m = mk(); step(m, 2); m.state.animals.feeds += 1; step(m, 400);
      const html = m.buzz.diaryHtml();
      ok('phone diary carries the buzz and titles (run 84)',
        /Campus buzz/.test(html) && m.state.buzz.titles.every(t => html.includes(t)),
        `titles ${m.state.buzz.titles}`); }
    { const bad = buzzMod.sanitizeBuzz({ rumours: [{ kind: 'nope', spread: 999 }, { kind: 'feeds', spread: 'x', tier: -3 }],
        titles: ['<script>', 42, 'Real Title'], base: { feeds: 'zz', hack: 5 }, noted: { feeds: 2 } });
      ok('corrupt buzz save is sanitised (run 84)',
        bad.rumours.length === 1 && bad.rumours[0].spread <= 100 && !bad.titles.includes('<script>') &&
        bad.base.feeds === 0 && !('hack' in bad.base), JSON.stringify(bad)); }
    { const m = mk({ cast: [] }); step(m, 2); m.buzz.note('nope'); m.buzz.note('feeds'); step(m, 3);
      ok('note() counts known deeds, ignores unknown (run 84)',
        m.buzz.rumours.some(x => x.kind === 'feeds') && m.buzz.rumours.length === 1,
        `rumours ${JSON.stringify(m.buzz.rumours)}`); }
  }
}


// ---- Run 85: buzz interplay hunt ----
{
  const buzzMod = await import('../src/buzz.js');
  const mk = (over = {}) => {
    const state = { animals: { pets: 0, feeds: 0 }, critters: { feeds: 0 }, missionsDone: [],
      academics: { exams: 0, bestGrade: null }, lunches: 0, dating: { dates: 0 }, adda: { songs: 0 },
      life: { joins: 0 }, fines: 0, stunts: 0, lake: { watches: 0, dawns: 0 }, ghost: { talks: 0 },
      badminton: { wins: 0 }, tabletennis: { wins: 0 }, carrom: { wins: 0 },
      street: { chais: 0, cowPets: 0 }, ...over.state };
    if (over.buzz) state.buzz = over.buzz;
    const rec = { dialogue: [], banners: [], xp: 0, saves: 0 };
    const api = { esc: x => String(x), panelOpen: false, zombie: { active: false },
      missions: { active: null }, rewardsOff: () => false, gainXp: n => { rec.xp += n; } };
    const player = { pos: { x: 0, y: 0, z: 0 }, vehicle: null };
    const crowd = { cast: over.cast ?? [{ name: 'Asha Rao', x: 5, y: 0, z: 0 }], react() {} };
    const buzz = buzzMod.createBuzz({ api, state, player, crowd, save: () => { rec.saves++; },
      dialogue: (w, t) => rec.dialogue.push([w, t]), banner: (a, b) => rec.banners.push([a, b]),
      getHour: () => 12, dialogueBusy: over.dialogueBusy });
    return { buzz, state, rec, api, player, crowd };
  };
  const step = (m, secs) => { for (let t = 0; t < secs; t += 0.5) m.buzz.update(0.5, 'play'); };
  const zeroBase = Object.fromEntries(buzzMod.DEEDS.map(d => [d.id, 0]));

  { const m = mk({ cast: [] }); step(m, 2); m.state.fines = 150; step(m, 3);
    const r = m.buzz.rumours.find(x => x.kind === 'fines');
    ok('buzz85: one ₹150 fine starts chapter one, not tier four', r?.tier === 1, `tier ${r?.tier}`); }

  { const kinds = ['feeds','kindhands','missions','exams','table','songs','joins','wins'];
    const m = mk({ cast: [], buzz: { base: zeroBase, noted: {}, titles: [], heard: 0,
      rumours: kinds.map(kind => ({ kind, tier: 4, spread: 100, heard: 3, paid: 1, day: '' })) } });
    m.state.lake.watches = 2; const saves0 = m.rec.saves; step(m, 10);
    const lake = m.buzz.rumours.filter(x => x.kind === 'lake');
    ok('buzz85: ninth rumour evicts a heard legend once, no save churn',
      lake.length === 1 && m.buzz.rumours.length === 8 && m.rec.saves - saves0 <= 2,
      `lake ${lake.length} total ${m.buzz.rumours.length} saves ${m.rec.saves - saves0}`); }

  { const m = mk({ buzz: { base: zeroBase, noted: {}, rumours: [], heard: 0,
      titles: ['Friend of Every Stray'] } });
    m.state.animals.feeds = 25; step(m, 500);
    ok('buzz85: reborn rumour for an earned title cannot refarm legend XP',
      m.rec.xp === 0 && m.buzz.rumours[0]?.spread >= 75, `xp ${m.rec.xp}`); }

  { const bad = buzzMod.sanitizeBuzz({ rumours: [
      { kind: 'feeds', tier: 2, spread: 80, heard: 1, paid: 0 },
      { kind: 'feeds', tier: 3, spread: 90, heard: 3, paid: 1 }],
      titles: ['Friend of Every Stray', 'Friend of Every Stray'] });
    ok('buzz85: duplicate rumours/titles merge, paid survives',
      bad.rumours.length === 1 && bad.rumours[0].paid === 1 && bad.rumours[0].heard === 3 &&
      bad.titles.length === 1, JSON.stringify(bad)); }

  { const m = mk({ cast: [], buzz: { base: { ...zeroBase, feeds: 99, songs: 99 }, noted: {},
      titles: [], heard: 0, rumours: [
        { kind: 'feeds', tier: 4, spread: 74.9, heard: 2, paid: 0, day: '' },
        { kind: 'songs', tier: 4, spread: 74.9, heard: 2, paid: 0, day: '' }] } });
    step(m, 2); const first = m.rec.banners.length; step(m, 8);
    ok('buzz85: two legends same tick queue banners, second does not stomp first',
      first === 1 && m.rec.banners.length === 2, `first ${first} total ${m.rec.banners.length}`); }

  { let busy = true; const m = mk({ dialogueBusy: () => busy });
    step(m, 2); m.state.animals.feeds = 1; step(m, 30);
    const during = m.rec.dialogue.length; busy = false; step(m, 30);
    ok('buzz85: overhear yields while another dialogue is showing',
      during === 0 && m.rec.dialogue.length > 0, `during ${during} after ${m.rec.dialogue.length}`); }

  { const m = mk({ cast: [], buzz: { base: zeroBase, noted: {}, titles: [], heard: 0,
      rumours: [{ kind: 'feeds', tier: 1, spread: 100, heard: 0, paid: 0, day: '' }] } });
    m.state.animals.feeds = 5; step(m, 3);
    const r = m.buzz.rumours.find(x => x.kind === 'feeds');
    ok('buzz85: new chapter does not steal an unheard legend',
      r.tier === 2 && r.spread >= 75, `tier ${r.tier} spread ${r.spread}`); }

  { const m = mk({ cast: [{ name: 'Roof Rao', x: 5, y: 30, z: 0 }] });
    step(m, 2); m.state.animals.feeds = 1; step(m, 30);
    ok('buzz85: no overhearing through floors/roofs (speaker height)',
      m.rec.dialogue.length === 0, `dialogue ${m.rec.dialogue.length}`); }
}

// Run 86: Muse's grove — plant named saplings, water daily, grow shade.
{
  let groveMod = null, buzzMod86 = null;
  try { groveMod = await import('../src/grove.js'); } catch { /* pre-feature */ }
  try { buzzMod86 = await import('../src/buzz.js'); } catch { /* ignore */ }
  if (!groveMod?.createGrove) {
    ok('grove module exists (run 86)', false, 'src/grove.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { 'Plaza': { x: 0, z: 0 }, 'PESU Library': { x: 80, z: 0 },
        'Pixel Park': { x: 160, z: -40 }, 'Boys Hostel': { x: -140, z: -60 },
        'Mini Canteen': { x: -80, z: 60 }, 'PES Cricket Ground': { x: -200, z: 120 },
        'PES Lawn': { x: 0, z: 0 }, 'Golden Jubilee Block': { x: 80, z: 0 },
        'PES Food Court': { x: -80, z: 60 }, 'PES Boys Hostel': { x: -140, z: -60 },
        'Student Lounge': { x: 160, z: -40 }, 'PES University Cricket Ground': { x: -200, z: 120 } };
      const state = over.state ?? { cash: 500, inventory: {},
        grove: { trees: {}, planted: 0, waters: 0, shade: 0 } };
      const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, y: 0, z: 0 },
        vehicle: null, flying: false, seat: null, swimming: !!over.swimming };
      const rec = { say: [], dialogue: [], xp: 0, banners: [] };
      const api = { campus: over.campus ?? 'ec', esc: x => x, panelOpen: !!over.panel,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; return true; },
        earn: n => { state.cash += n; return n; }, refreshHud() {},
        life: over.weather ? { today: () => ({ weather: over.weather }) } : undefined,
        zombie: { active: !!over.zombie }, missions: { active: !!over.missions } };
      const solids = [];
      const grove = groveMod.createGrove({ scene: new THREE.Scene(),
        world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: (shape, y0, y1) => solids.push([shape, y0, y1]) },
        player, api, state, save() {}, say: t => rec.say.push(t),
        dialogue: (w, t) => rec.dialogue.push([w, t]),
        banner: (a, b) => rec.banners.push([a, b]),
        place: n => places[n] ?? null, sound: { blip() {} }, getHour: () => 10 });
      return { grove, state, player, rec, api, solids };
    };
    const beside = (m, t) => { m.player.pos.x = t.x + 2; m.player.pos.z = t.z; m.player.pos.y = t.y; };

    { const m = mk(); const r = mk({ campus: 'rr' });
      const names = new Set(m.grove.list.map(t => t.name));
      ok('grove: named plots on both campuses (run 86)',
        m.grove.list.length >= 5 && r.grove.list.length >= 5 && names.size === m.grove.list.length &&
        m.grove.list.every(t => t.id.startsWith('ec:')) && r.grove.list.every(t => t.id.startsWith('rr:')),
        `ec ${m.grove.list.length} rr ${r.grove.list.length}`); }

    { const m = mk(); const t = m.grove.list[0]; beside(m, t);
      const hit = m.grove.nearest(); const done = hit && m.grove.interact();
      ok('grove: F plants a sapling for cash + XP, then yields (run 86)',
        !!done && t.planted && m.state.cash === 450 && m.state.grove.planted === 1 &&
        m.rec.xp > 0 && m.grove.nearest() === null,
        `cash ${m.state.cash} xp ${m.rec.xp} planted ${t.planted}`); }

    { const m = mk(); m.state.cash = 10; const t = m.grove.list[0]; beside(m, t);
      m.grove.interact();
      ok('grove: cannot plant what you cannot afford (run 86)',
        !t.planted && m.state.cash === 10 && m.rec.xp === 0, `cash ${m.state.cash}`); }

    { const m = mk(); const t = m.grove.list[0]; beside(m, t); m.grove.interact();
      t.cd = 0; beside(m, t); m.grove.interact(); // same-day water (planting day counts)
      const g1 = m.state.grove.trees[t.id].g, xp1 = m.rec.xp;
      t.cd = 0; beside(m, t); m.grove.interact(); t.cd = 0; m.grove.interact();
      ok('grove: watering pays once a day, no farm (run 86)',
        m.state.grove.trees[t.id].g === g1 && m.rec.xp === xp1 && m.state.grove.waters <= 1,
        `g ${m.state.grove.trees[t.id].g} xp ${m.rec.xp}/${xp1} waters ${m.state.grove.waters}`); }

    { const m = mk(); const t = m.grove.list[0];
      m.state.grove.trees[t.id] = { g: 15, planted: '2020-01-01', watered: '2020-01-01', tended: 15 };
      m.state.grove.planted = 1;
      const m2 = mk({ state: m.state }); const t2 = m2.grove.list[0]; beside(m2, t2);
      m2.grove.interact(); const shade1 = m2.state.grove.shade;
      t2.cd = 0; m2.state.grove.trees[t2.id].watered = '2020-01-02'; beside(m2, t2); m2.grove.interact();
      ok('grove: growth crosses into shade once, trunk solid, banner (run 86)',
        t2.stage >= 3 && shade1 === 1 && m2.state.grove.shade === 1 &&
        m2.solids.length >= 1 && m2.rec.banners.length >= 1,
        `stage ${t2.stage} shade ${m2.state.grove.shade} solids ${m2.solids.length}`); }

    { const m = mk({ rewardsOff: true }); const t = m.grove.list[0]; beside(m, t);
      m.grove.interact();
      ok('grove: rewards paused plants nothing, spends nothing (run 86)',
        !t.planted && m.state.cash === 500 && m.rec.xp === 0, `cash ${m.state.cash}`); }

    { const m = mk({ panel: true }); beside(m, m.grove.list[0]);
      const p = m.grove.nearest(); m.api.panelOpen = false; m.player.swimming = true;
      const s = m.grove.nearest(); m.player.swimming = false; m.api.zombie.active = true;
      ok('grove: yields F in panel / swim / outbreak (run 86)',
        p === null && s === null && m.grove.nearest() === null, ''); }

    { const bad = groveMod.sanitizeGrove({ trees: {
        'ec:plaza-gulmohar': { g: 999, planted: 'x', watered: 42, tended: -3 },
        'ec:nope': { g: 5 }, 'junk': 'yes' }, planted: -2, waters: 1e9, shade: 'x' });
      ok('grove: sanitize clamps growth, drops unknown plots (run 86)',
        bad.trees['ec:plaza-gulmohar']?.g <= 30 && !bad.trees['ec:nope'] && !bad.trees.junk &&
        bad.planted >= 0 && bad.waters <= 99999 && bad.shade === 0, JSON.stringify(bad)); }

    { const m = mk({ weather: 'drizzle' }); const t = m.grove.list[0];
      m.state.grove.trees[t.id] = { g: 1, planted: '2020-01-01', watered: '2020-01-01', tended: 1 };
      const m2 = mk({ state: m.state, weather: 'drizzle' }); const t2 = m2.grove.list[0];
      beside(m2, t2); m2.grove.interact();
      ok('grove: monsoon drizzle waters deeper (run 86)',
        m2.state.grove.trees[t2.id].g === 3, `g ${m2.state.grove.trees[t2.id].g}`); }

    { const m = mk(); const html = m.grove.diaryHtml();
      const deed = buzzMod86?.DEEDS?.find(d => d.id === 'grove');
      ok('grove: phone diary + buzz deed carry the grove (run 86)',
        /grove/i.test(html) && !!deed &&
        deed.count({ grove: { planted: 2, waters: 3, shade: 1 } }) >= 5,
        `deed ${!!deed}`); }
  }
}


// Run 87: grove interplay — no-op trees yield F, grand is not a farm, the
// trunk solid grows with the tree, load-slot refreshes visuals/solid,
// shade-adoption lines only in play on foot.
{
  let groveMod = null;
  try { groveMod = await import('../src/grove.js'); } catch { /* pre-feature */ }
  if (!groveMod?.createGrove) {
    ok('grove87 module exists', false, 'src/grove.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { 'Plaza': { x: 0, z: 0 }, 'PESU Library': { x: 80, z: 0 },
        'Pixel Park': { x: 160, z: -40 }, 'Boys Hostel': { x: -140, z: -60 },
        'Mini Canteen': { x: -80, z: 60 }, 'PES Cricket Ground': { x: -200, z: 120 } };
      const state = over.state ?? { cash: 500, inventory: {},
        grove: { trees: {}, planted: 0, waters: 0, shade: 0 } };
      const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, y: 0, z: 0 },
        vehicle: null, flying: false, seat: null, swimming: false };
      const rec = { say: [], xp: 0, banners: [] };
      const api = { campus: 'ec', esc: x => x, panelOpen: false,
        rewardsOff: () => false, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; return true; },
        zombie: { active: false }, missions: { active: null },
        adda: { active: false, stands: [] }, washroom: { active: false } };
      const solids = [];
      const grove = groveMod.createGrove({ scene: new THREE.Scene(),
        world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: (shape, y0, y1) => { const h = { shape, y0, y1, removed: false };
            solids.push(h); return h; },
          updateSolid: (h, shape, y0, y1) => { if (h) { h.shape = shape; h.y0 = y0; h.y1 = y1; } },
          removeSolid: h => { if (h) h.removed = true; } },
        player, api, state, save() {}, say: t => rec.say.push(t),
        dialogue() {}, banner: (a, b) => rec.banners.push([a, b]),
        place: n => places[n] ?? null, sound: { blip() {} } });
      return { grove, state, player, rec, api, solids };
    };
    const beside = (m, t) => { m.player.pos.x = t.x + 2; m.player.pos.z = t.z; m.player.pos.y = t.y; };
    const seed = (m, t, g, watered = '2020-01-01') => {
      m.state.grove.trees[t.id] = { g, planted: '2020-01-01', watered, tended: g };
      m.state.grove.planted = 1; };

    { const m = mk(); const t = m.grove.list[0]; beside(m, t); m.grove.interact();
      t.cd = 0; // watered on planting day: F must belong to shop/cricket now
      ok('grove87: watered-today tree yields F (no no-op claim)',
        t.planted && m.grove.nearest() === null, `near ${m.grove.nearest()?.t?.name}`); }

    { const m = mk(); const t = m.grove.list[0]; seed(m, t, 30);
      const m2 = mk({ state: m.state }); const t2 = m2.grove.list[0]; beside(m2, t2);
      const near = m2.grove.nearest(); const done = near && m2.grove.interact();
      ok('grove87: grand old resident is not a daily XP/buzz farm',
        !near && !done && m2.rec.xp === 0 && m2.state.grove.waters === 0,
        `near ${!!near} xp ${m2.rec.xp} waters ${m2.state.grove.waters}`); }

    { const m = mk(); const t = m.grove.list[0]; seed(m, t, 29);
      const m2 = mk({ state: m.state }); const t2 = m2.grove.list[0]; beside(m2, t2);
      m2.grove.interact(); // 29 -> 30, grand
      const live = m2.solids.filter(h => !h.removed);
      ok('grove87: trunk solid grows with the tree',
        t2.stage === 4 && live.length === 1 && live[0].y1 >= t2.y + 4 &&
        live[0].shape[2] >= 0.34,
        `stage ${t2.stage} solids ${JSON.stringify(live)}`); }

    { const m = mk(); const t = m.grove.list[0];
      seed(m, t, 30); // load-slot swaps state under a live grove
      beside(m, t); m.grove.update(0.1, 'play');
      const grown = t.tree.visible && t.tree.scale.x > 1 &&
        m.solids.some(h => !h.removed && h.y1 >= t.y + 4);
      delete m.state.grove.trees[t.id];
      m.grove.update(0.1, 'play');
      ok('grove87: load-slot refreshes tree visual + trunk solid both ways',
        grown && !t.tree.visible && m.solids.every(h => h.removed),
        `grown ${grown} visible ${t.tree.visible} solids ${JSON.stringify(m.solids)}`); }

    { const m = mk(); const t = m.grove.list[0]; seed(m, t, 20);
      const m2 = mk({ state: m.state }); const t2 = m2.grove.list[0]; beside(m2, t2);
      t2.shadeSaidCd = 0; m2.grove.update(0.1, 'title');
      const titleSay = m2.rec.say.length;
      t2.shadeSaidCd = 0; m2.player.seat = {}; m2.grove.update(0.1, 'play');
      const seatSay = m2.rec.say.length;
      t2.shadeSaidCd = 0; m2.player.seat = null; m2.player.swimming = true;
      m2.grove.update(0.1, 'play');
      const swimSay = m2.rec.say.length;
      t2.shadeSaidCd = 0; m2.player.swimming = false; m2.grove.update(0.1, 'play');
      ok('grove87: shade-adoption line only in play, on foot',
        titleSay === 0 && seatSay === 0 && swimSay === 0 && m2.rec.say.length === 1,
        `title ${titleSay} seat ${seatSay} swim ${swimSay} play ${m2.rec.say.length}`); }

    { const m = mk(); const t = m.grove.list[0]; beside(m, t);
      m.api.adda.active = true; const a = m.grove.nearest();
      m.api.adda.active = false; m.api.washroom.active = true;
      ok('grove87: yields F during adda / washroom break',
        a === null && m.grove.nearest() === null, ''); }
  }
}



// Run 88: the Chalk Wall — the campus writes itself.
{
  let wallMod = null;
  try { wallMod = await import('../src/wall.js'); } catch { /* pre-feature */ }
  if (!wallMod?.createWall) {
    ok('wall module exists (run 88)', false, 'src/wall.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { 'Plaza': { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 } };
      const state = over.state ?? { cash: 500, inventory: {},
        wall: { entries: [], writes: 0, hearts: 0, lastWrite: '', lastHeart: '', lastCampus: '', seenTitle: '', seenShade: 0 },
        buzz: { titles: over.titles ?? [] }, grove: { shade: over.shade ?? 0 },
        ghost: { trust: over.trust ?? 0 }, muse: { met: over.met ?? 0 } };
      const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false,
        seat: null, swimming: !!over.swimming };
      const rec = { say: [], xp: 0, panels: [] };
      const api = { campus: over.campus ?? 'ec', esc: x => x, panelOpen: !!over.panel,
        panelKind: null, rewardsOff: () => !!over.rewardsOff,
        gainXp: n => { rec.xp += n; }, refreshHud() {},
        life: { today: () => ({ event: { name: over.event ?? 'club day' }, weather: 'clear' }) },
        zombie: { active: !!over.zombie }, missions: { active: false } };
      const solids = [];
      const wall = wallMod.createWall({ scene: new THREE.Scene(),
        world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: (shape, y0, y1) => solids.push([shape, y0, y1]) },
        player, api, state, save() {}, say: t => rec.say.push(t),
        dialogue() {}, banner() {},
        openPanel: (kind, html) => { api.panelKind = kind; api.panelOpen = true; rec.panels.push([kind, html]); },
        closePanel: () => { api.panelKind = null; api.panelOpen = false; },
        place: n => places[n] ?? null, sound: { blip() {} }, getHour: () => over.hour ?? 10 });
      return { wall, state, player, rec, api, solids };
    };
    const beside = m => { m.player.pos.x = m.wall.at.x + 2; m.player.pos.z = m.wall.at.z; m.player.pos.y = m.wall.at.y; };

    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('wall: board on both campuses, seeded with campus voices (run 88)',
        !!m.wall.at && !!r.wall.at && m.state.wall.entries.length >= 4 &&
        m.state.wall.entries.some(e => e.who === 'Muse') && m.solids.length >= 1,
        `ec ${m.state.wall.entries.length} rr ${!!r.wall.at} solids ${m.solids.length}`); }

    { const m = mk(); beside(m);
      const opened = m.wall.interact();
      const panel = m.rec.panels.at(-1)?.[1] ?? '';
      m.wall.act('wall-write'); m.wall.act('wall-line:0');
      const mine = m.state.wall.entries.filter(e => e.kind === 'you');
      const xp1 = m.rec.xp;
      m.wall.cd = 0; beside(m); m.wall.interact(); m.wall.act('wall-write');
      ok('wall: F reads, your line chalks once a day for XP, no farm (run 88)',
        opened && /Chalk Wall/i.test(panel) && mine.length === 1 && xp1 > 0 &&
        m.state.wall.writes === 1 && m.rec.xp === xp1,
        `mine ${mine.length} xp ${m.rec.xp}/${xp1} writes ${m.state.wall.writes}`); }

    { const m = mk(); beside(m); m.wall.interact(); m.wall.act('wall-heart');
      const h1 = m.state.wall.entries.at(-1).hearts, xp1 = m.rec.xp;
      m.wall.cd = 0; beside(m); m.wall.interact(); m.wall.act('wall-heart');
      ok('wall: a chalk heart once a day, no farm (run 88)',
        h1 >= 1 && m.state.wall.hearts === 1 && m.rec.xp === xp1,
        `hearts ${m.state.wall.hearts} xp ${m.rec.xp}/${xp1}`); }

    { const m = mk({ rewardsOff: true }); beside(m); m.wall.interact();
      m.wall.act('wall-write'); m.wall.act('wall-line:1');
      ok('wall: rewards paused reads but chalks nothing, day unconsumed (run 88)',
        m.state.wall.writes === 0 && !m.state.wall.lastWrite && m.rec.xp === 0,
        `writes ${m.state.wall.writes} xp ${m.rec.xp}`); }

    { const m = mk({ titles: ['Planter of Shade'], shade: 1, trust: 3 });
      const n0 = m.state.wall.entries.length;
      m.wall.update(0.1, 'play'); const n1 = m.state.wall.entries.length;
      m.wall.update(0.1, 'play'); m.wall.update(0.1, 'play');
      const kinds = m.state.wall.entries.map(e => e.kind);
      ok('wall: buzz title + grove shade chalked once, daily line once (run 88)',
        n1 > n0 && m.state.wall.entries.length === n1 &&
        kinds.includes('buzz') && kinds.includes('grove'),
        `n ${n0}->${n1}->${m.state.wall.entries.length} kinds ${kinds.join(',')}`); }

    { const m = mk({ panel: true }); beside(m);
      const p = m.wall.nearest(); m.api.panelOpen = false; m.player.swimming = true;
      const s = m.wall.nearest(); m.player.swimming = false; m.api.zombie.active = true;
      ok('wall: yields F in panel / swim / outbreak (run 88)',
        p === null && s === null && m.wall.nearest() === null, ''); }

    { const bad = wallMod.sanitizeWall({ entries: [
        { day: '2026-01-01', who: 'x'.repeat(99), text: 'y'.repeat(999), kind: 'nope', hearts: 1e9 },
        'junk', null], writes: -5, hearts: 1e9, lastWrite: 42 });
      const many = wallMod.sanitizeWall({ entries: Array.from({ length: 99 },
        (_, i) => ({ day: '2026-01-01', who: 'a', text: `t${i}`, kind: 'you', hearts: 0 })) });
      ok('wall: sanitize caps entries, kinds, hearts, counters (run 88)',
        bad.entries.length === 1 && bad.entries[0].who.length <= 24 &&
        bad.entries[0].text.length <= 120 && bad.entries[0].kind === 'campus' &&
        bad.entries[0].hearts <= 999 && bad.writes === 0 && many.entries.length <= 24,
        `bad ${JSON.stringify(bad.entries[0])} many ${many.entries.length}`); }
  }
}


// Run 89: wall interplay — digit overflow, heart target, Esc reclaim,
// board-end solids, load-slot refresh, Nila writes at night.
{
  const wallMod = await import('../src/wall.js');
  const mk = (over = {}) => {
    const places = { 'Plaza': { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 } };
    const state = { wall: { entries: [], writes: 0, hearts: 0, lastWrite: '', lastHeart: '', lastCampus: '', seenTitle: '', seenShade: 0 },
      buzz: { titles: [] }, grove: { shade: 0 }, ghost: { trust: over.trust ?? 0 } };
    const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: false };
    const rec = { say: [], xp: 0, panels: [], closeHooks: [] };
    let hour = over.hour ?? 10;
    const api = { campus: 'ec', esc: x => x, panelOpen: false, panelKind: null,
      rewardsOff: () => false, gainXp: n => { rec.xp += n; },
      onPanelClose: fn => rec.closeHooks.push(fn),
      life: { today: () => ({ event: { name: 'club day' } }) }, zombie: { active: false }, missions: { active: false } };
    const solids = [];
    const wall = wallMod.createWall({ scene: new THREE.Scene(), world: { roads: [], areas: [] },
      spatial: { groundAt: () => 0, solidAt: () => -1, collide() {}, addSolid: (sh, y0, y1) => solids.push([sh, y0, y1]) },
      player, api, state, save() {}, say: t => rec.say.push(t),
      openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
      closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
      place: n => places[n] ?? null, sound: { blip() {} }, getHour: () => hour });
    return { wall, state, player, rec, api, solids, setHour: h => { hour = h; } };
  };
  const beside = m => { m.player.pos.x = m.wall.at.x + 2; m.player.pos.z = m.wall.at.z; m.player.pos.y = m.wall.at.y; };

  { const m = mk(); beside(m); m.wall.interact();
    let crashed = false;
    try { m.wall.act(undefined); m.wall.act(null); m.wall.act('wall-line:99'); m.wall.act('nope'); }
    catch { crashed = true; }
    ok('wall89: digit overflow / junk acts never crash the panel', !crashed && m.state.wall.writes === 0, `crashed ${crashed}`); }

  { const m = mk(); beside(m); m.wall.interact();
    m.wall.act('wall-write'); m.wall.act('wall-line:0');
    const mine = m.state.wall.entries.at(-1), before = m.state.wall.entries.at(-2);
    const b0 = before.hearts;
    m.wall.cd = 0; beside(m); m.wall.interact(); m.wall.act('wall-heart');
    ok('wall89: heart lands under their latest line, never your own',
      mine.hearts === 0 && before.hearts === b0 + 1 && m.state.wall.hearts === 1,
      `mine ${mine.hearts} before ${b0}->${before.hearts}`); }

  { const m = mk(); beside(m); m.wall.interact();
    m.api.panelKind = null; m.api.panelOpen = false; // Esc/x/F close path
    m.rec.closeHooks.forEach(f => f('wall'));
    const claimed = m.wall.nearest();
    m.wall.cd = 0;
    ok('wall89: Esc-close yields F like Leave-it-be, then returns',
      claimed === null && !!m.wall.nearest(), `claimed ${!!claimed}`); }

  { const m = mk();
    let spread = 0;
    for (const a of m.solids) for (const b of m.solids)
      spread = Math.max(spread, Math.hypot(a[0][0] - b[0][0], a[0][1] - b[0][1]));
    ok('wall89: solids span the whole 3.3 m board, not just its centre',
      m.solids.length >= 3 && spread > 2, `solids ${m.solids.length} spread ${spread.toFixed(2)}`); }

  { const m = mk();
    m.state.wall = wallMod.sanitizeWall({ entries: [] }); // load-slot, empty
    m.wall.update(0.1, 'play');
    const reseeded = m.state.wall.entries.length;
    m.state.wall = wallMod.sanitizeWall({ entries: [{ day: '2026-01-01', who: 'Zed', text: 'loaded line', kind: 'campus', hearts: 2 }] });
    m.wall.update(0.1, 'play');
    ok('wall89: load-slot empty entries reseed, loaded line survives + diary',
      reseeded >= 4 && /loaded line/.test(m.wall.diaryHtml()),
      `reseeded ${reseeded} diary ${/loaded line/.test(m.wall.diaryHtml())}`); }

  { const m = mk({ trust: 3, hour: 10 });
    m.wall.update(0.1, 'play'); // daytime first play consumes campus line
    const dayNila = m.state.wall.entries.some(e => e.kind === 'nila');
    m.setHour(23); m.wall.update(0.1, 'title');
    const titleNila = m.state.wall.entries.some(e => e.kind === 'nila');
    m.wall.update(0.1, 'play');
    const night = m.state.wall.entries.filter(e => e.kind === 'nila').length;
    m.wall.update(0.1, 'play');
    const night2 = m.state.wall.entries.filter(e => e.kind === 'nila').length;
    ok('wall89: Nila writes that night even after a daytime first play, once, in play only',
      !dayNila && !titleNila && night === 1 && night2 === 1,
      `day ${dayNila} title ${titleNila} night ${night}->${night2}`); }
}

// Run 90: Campus Radio — request a song, dedicate it, the campus hears.
{
  let radioMod = null;
  try { radioMod = await import('../src/radio.js'); } catch { /* pre-feature */ }
  if (!radioMod?.createRadio) {
    ok('radio module exists (run 90)', false, 'src/radio.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { 'MRD Student Center': { x: 0, z: 0 }, 'MRD Block': { x: 0, z: 0 } };
      const state = { cash: 500,
        radio: { requests: 0, dedications: 0, lastDay: '', lastSong: '', lastFor: '' },
        muse: { met: over.met ?? 1, bond: over.bond ?? 10 } };
      const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false,
        seat: null, swimming: !!over.swimming };
      const rec = { say: [], dlg: [], xp: 0, panels: [], strums: 0, closeHooks: [] };
      const api = { campus: over.campus ?? 'ec', esc: x => x, panelOpen: !!over.panel,
        panelKind: null, rewardsOff: () => !!over.rewardsOff,
        gainXp: n => { rec.xp += n; }, onPanelClose: fn => rec.closeHooks.push(fn),
        zombie: { active: !!over.zombie }, missions: { active: false } };
      const solids = [];
      const radio = radioMod.createRadio({ scene: new THREE.Scene(),
        world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: (sh, y0, y1) => solids.push([sh, y0, y1]) },
        player, api, state, save() {}, say: t => rec.say.push(t),
        dialogue: (w, t) => rec.dlg.push([w, t]),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null,
        sound: { blip() {}, strum() { rec.strums++; } },
        getHour: () => over.hour ?? 17 });
      return { radio, state, player, rec, api, solids };
    };
    const beside = m => { m.player.pos.x = m.radio.at.x + 2; m.player.pos.z = m.radio.at.z; m.player.pos.y = m.radio.at.y; };

    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('radio: booth on both campuses, solid, ON AIR (run 90)',
        !!m.radio.at && !!r.radio.at && m.solids.length >= 1 && /Campus Radio/i.test(m.radio.diaryHtml()),
        `ec ${!!m.radio.at} rr ${!!r.radio.at} solids ${m.solids.length}`); }

    { const m = mk(); beside(m);
      const opened = m.radio.interact();
      const panel = m.rec.panels.at(-1)?.[1] ?? '';
      m.radio.act('radio-song:0'); m.radio.act('radio-for:muse');
      const xp1 = m.rec.xp, bond1 = m.state.muse.bond;
      m.radio.cd = 0; beside(m); m.radio.interact();
      m.radio.act('radio-song:1'); m.radio.act('radio-for:dogs');
      ok('radio: F requests, dedication to Muse read on air once a day, no farm (run 90)',
        opened && /Campus Radio/i.test(panel) && m.state.radio.requests === 1 &&
        m.state.radio.dedications === 1 && xp1 > 0 && m.rec.xp === xp1 &&
        bond1 > 10 && m.state.muse.bond === bond1 && m.rec.strums >= 1 &&
        m.rec.dlg.some(d => /Muse/i.test(d[1])),
        `req ${m.state.radio.requests} xp ${m.rec.xp}/${xp1} bond ${m.state.muse.bond} strums ${m.rec.strums}`); }

    { const m = mk({ rewardsOff: true }); beside(m); m.radio.interact();
      m.radio.act('radio-song:2'); m.radio.act('radio-for:future');
      ok('radio: rewards paused plays nothing, day unconsumed (run 90)',
        m.state.radio.requests === 0 && !m.state.radio.lastDay && m.rec.xp === 0 && m.rec.strums === 0,
        `req ${m.state.radio.requests} xp ${m.rec.xp}`); }

    { const m = mk({ panel: true }); beside(m);
      const p = m.radio.nearest(); m.api.panelOpen = false; m.player.swimming = true;
      const s = m.radio.nearest(); m.player.swimming = false; m.api.zombie.active = true;
      ok('radio: yields F in panel / swim / outbreak (run 90)',
        p === null && s === null && m.radio.nearest() === null, ''); }

    { const m = mk(); beside(m); m.radio.interact();
      let crashed = false;
      try { m.radio.act(undefined); m.radio.act(null); m.radio.act('radio-song:99'); m.radio.act('radio-for:nope'); m.radio.act('junk'); }
      catch { crashed = true; }
      ok('radio: junk acts never crash or spend the day (run 90)',
        !crashed && m.state.radio.requests === 0, `crashed ${crashed}`); }

    { const bad = radioMod.sanitizeRadio({ requests: -3, dedications: 1e9, lastDay: 42, lastSong: 'x'.repeat(99), lastFor: 'nope' });
      ok('radio: sanitize caps counters and whitelists dedication (run 90)',
        bad.requests === 0 && bad.dedications <= 99999 && bad.lastDay === '' &&
        bad.lastSong.length <= 40 && bad.lastFor === '',
        JSON.stringify(bad)); }

  }
}

// Run 91: radio interplay hunt — repeat keys, world-behind-panel, load
// identity, tune overlap/falloff, booth facing, honest lines.
{
  const radioMod = await import('../src/radio.js');
  const mk = (over = {}) => {
    const places = { 'MRD Student Center': { x: 0, z: 0 }, 'MRD Block': { x: 0, z: 0 } };
    const state = { cash: 500,
      radio: { requests: 0, dedications: 0, lastDay: '', lastSong: '', lastFor: '' },
      muse: { met: over.met ?? 1, bond: over.bond ?? 10 },
      wall: { entries: [] } };
    const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false,
      seat: null, swimming: false };
    const rec = { say: [], dlg: [], xp: 0, panels: [], strums: [], closeHooks: [], befriend: 0, handlers: [] };
    globalThis.addEventListener = (t, fn) => { if (t === 'keydown') rec.handlers.push(fn); };
    const api = { campus: over.campus ?? 'ec', esc: x => x, panelOpen: false,
      panelKind: null, rewardsOff: () => !!over.rewardsOff,
      gainXp: n => { rec.xp += n; }, onPanelClose: fn => rec.closeHooks.push(fn),
      zombie: { active: false }, missions: { active: false }, adda: { active: false, stands: [] },
      social: { follower: over.follower ?? null, befriend: (p, d) => { rec.befriend += d; } },
      muse: { person: () => over.musePerson ?? null } };
    const scene = new THREE.Scene();
    const radio = radioMod.createRadio({ scene,
      world: { roads: [], areas: [] },
      spatial: { groundAt: () => 0, solidAt: () => -1, collide() {}, addSolid() {} },
      player, api, state, save() {}, say: t => rec.say.push(t),
      dialogue: (w, t) => rec.dlg.push([w, t]),
      dialogueBusy: () => !!over.dialogueBusy,
      openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
      closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
      place: n => places[n] ?? null,
      sound: { blip() {}, strum(c, v) { rec.strums.push(v); } },
      getHour: () => over.hour ?? 17 });
    return { radio, state, player, rec, api, scene };
  };
  const beside = m => { m.player.pos.x = m.radio.at.x + 2; m.player.pos.z = m.radio.at.z; m.player.pos.y = m.radio.at.y; };
  const key = (m, code, over = {}) => {
    const e = { code, repeat: false, ctrlKey: false, altKey: false, metaKey: false,
      target: { tagName: 'BODY' }, ...over };
    for (const fn of m.rec.handlers) fn(e);
  };

  { const m = mk(); beside(m); m.radio.interact();
    key(m, 'Digit1'); // -> songs
    key(m, 'Digit1', { repeat: true }); key(m, 'Digit1', { repeat: true }); // held key must not cascade
    const heldKind = m.api.panelKind;
    key(m, 'Digit1', { ctrlKey: true }); // browser shortcut must not pick a song
    ok('radio91: held/modifier Digit1 does not cascade through panels and spend the day',
      heldKind === 'radio-song' && m.api.panelKind === 'radio-song' && m.state.radio.requests === 0,
      `kind ${heldKind}->${m.api.panelKind} req ${m.state.radio.requests}`); }

  { const m = mk(); beside(m); m.radio.interact();
    m.radio.act('radio-request'); m.radio.act('radio-song:0');
    m.api.zombie.active = true; // outbreak starts behind the panel
    m.radio.act('radio-for:dogs');
    const zombiePaid = m.state.radio.requests;
    const n = mk(); beside(n); n.radio.interact();
    n.radio.act('radio-request'); n.radio.act('radio-song:0');
    n.player.pos.x += 200; // escorted/teleported away mid-choice
    n.radio.act('radio-for:dogs');
    ok('radio91: outbreak or leaving mid-choice plays nothing and spends no day',
      zombiePaid === 0 && n.state.radio.requests === 0 && m.rec.xp === 0 && n.rec.xp === 0,
      `zombie req ${zombiePaid} far req ${n.state.radio.requests}`); }

  { const m = mk(); beside(m); m.radio.interact();
    m.radio.act('radio-request'); m.radio.act('radio-song:0'); m.radio.act('radio-for:dogs');
    const before = m.rec.strums.length;
    // load-slot: state.radio replaced wholesale, tune must not follow
    m.state.radio = { requests: 0, dedications: 0, lastDay: '', lastSong: '', lastFor: '' };
    m.radio.cd = 0; beside(m);
    for (let i = 0; i < 4; i++) m.radio.update(1.3, 'play');
    ok('radio91: load-slot stops the old timeline tune (identity watch)',
      m.rec.strums.length === before, `strums ${before}->${m.rec.strums.length}`); }

  { const m = mk(); beside(m); m.radio.interact();
    m.radio.act('radio-request'); m.radio.act('radio-song:0'); m.radio.act('radio-for:none');
    const before = m.rec.strums.length;
    m.api.adda.active = true; // song circle starts: no double strumming
    for (let i = 0; i < 4; i++) m.radio.update(1.3, 'play');
    const duringAdda = m.rec.strums.length;
    m.api.adda.active = false;
    m.player.pos.x = m.radio.at.x + 40; // far edge of earshot: quiet, not full blast
    m.radio.update(1.3, 'play');
    const farVol = m.rec.strums.at(-1);
    ok('radio91: tune yields to the adda and fades with distance',
      duringAdda === before && farVol > 0 && farVol < 0.02,
      `adda strums ${before}->${duringAdda} farVol ${farVol}`); }

  { const m = mk(); const g = m.scene.children.find(c => c.name === 'campus-radio');
    // front (+z local: sign, speakers, counter face) must face away from MRD
    const fx = Math.sin(g.rotation.y), fz = Math.cos(g.rotation.y);
    const awayX = m.radio.at.x - 0, awayZ = m.radio.at.z - 0;
    const dot = fx * awayX + fz * awayZ;
    ok('radio91: booth front faces out to the plaza, not into MRD',
      dot > 0, `rot ${g.rotation.y.toFixed(2)} dot ${dot.toFixed(1)} at ${m.radio.at.x},${m.radio.at.z}`); }

  { const m = mk({ hour: 18 }); // golden hour pass-by, nothing requested today
    m.player.pos.x = m.radio.at.x + 6; m.player.pos.z = m.radio.at.z; m.player.pos.y = m.radio.at.y;
    m.radio.update(0.1, 'play');
    ok('radio91: pass-by line does not claim a dedication is playing when none is',
      !m.rec.say.some(t => /dedication is playing/i.test(t)), m.rec.say.join(' | ')); }

  { const person = { name: 'Muse' };
    const m = mk({ musePerson: person, follower: person }); beside(m); m.radio.interact();
    m.radio.act('radio-request'); m.radio.act('radio-song:0'); m.radio.act('radio-for:muse');
    const u = mk({ met: 0, bond: 0 }); beside(u); u.radio.interact();
    u.radio.act('radio-request'); u.radio.act('radio-song:0'); u.radio.act('radio-for:muse');
    ok('radio91: Muse beside you hears it live; unmet Muse gains no bond and is not announced as resident',
      m.rec.say.some(t => /beside|with you|right here/i.test(t)) &&
      u.state.muse.bond === 0 && u.rec.say.length > 0,
      `say ${m.rec.say.join('|')} unmet bond ${u.state.muse.bond} say ${u.rec.say.join('|')}`); }
}


// Run 92: the Postbox — write Muse a letter today, her reply waits tomorrow.
{
  let postMod = null;
  try { postMod = await import('../src/postbox.js'); } catch { /* pre-feature */ }
  if (!postMod?.createPostbox) {
    ok('postbox module exists (run 92)', false, 'src/postbox.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 } };
      const state = { post: over.post ?? { sent: 0, replies: 0, lastDay: '', pending: null, lastReply: null },
        muse: { met: over.met ?? 1, bond: over.bond ?? 10 } };
      const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false,
        seat: null, swimming: !!over.swimming };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], letters: 0 };
      const api = { campus: over.campus ?? 'ec', esc: x => x, panelOpen: !!over.panel,
        panelKind: null, rewardsOff: () => !!over.rewardsOff,
        gainXp: n => { rec.xp += n; }, onPanelClose: fn => rec.closeHooks.push(fn),
        zombie: { active: !!over.zombie }, missions: { active: false },
        muse: { hearLetter: () => { if (!state.muse.met) return false;
          state.muse.bond = Math.min(100, state.muse.bond + 3); rec.letters++; return true; } } };
      const solids = [];
      let day = over.day ?? '2026-12-25'; let hour = over.hour ?? 7;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t, fn) => { if (t === 'keydown') rec.handlers.push(fn); };
      const post = postMod.createPostbox({ scene: new THREE.Scene(),
        world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: (sh, y0, y1) => solids.push([sh, y0, y1]) },
        player, api, state, save() {}, say: t => rec.say.push(t),
        dialogue: () => {},
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} },
        getHour: () => over.hour ?? 10, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      return { post, state, player, rec, api, solids, setDay: d => { day = d; } };
    };
    const beside = m => { m.player.pos.x = m.post.at.x + 1.5; m.player.pos.z = m.post.at.z; m.player.pos.y = m.post.at.y; };
    const key = (m, code, over = {}) => { for (const fn of m.rec.handlers)
      fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false,
        target: { tagName: 'BODY' }, ...over }); };

    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('postbox: red box on both campuses, solid, diary (run 92)',
        !!m.post.at && !!r.post.at && m.solids.length >= 1 && /Postbox/i.test(m.post.diaryHtml()),
        `ec ${!!m.post.at} rr ${!!r.post.at} solids ${m.solids.length}`); }

    { const m = mk(); beside(m);
      const opened = m.post.interact();
      key(m, 'Digit1'); // write
      key(m, 'Digit1', { repeat: true }); // held key must not post
      const heldSent = m.state.post.sent;
      key(m, 'Digit2'); // a worry
      const sentToday = m.state.post.sent, pending = m.state.post.pending?.topic;
      // same day: no reply yet, no second letter
      m.post.cd = 0; beside(m); m.post.interact(); m.post.act('post-read'); m.post.act('post-write'); m.post.act('post-topic:dream');
      const sameDay = [m.state.post.sent, m.state.post.replies, m.rec.xp];
      // tomorrow: reply waits, reading pays once
      m.setDay('2026-12-26'); m.post.cd = 0; beside(m); m.post.interact();
      const replyPanel = m.rec.panels.at(-1)?.[1] ?? '';
      m.post.act('post-read');
      const after = [m.state.post.replies, m.rec.xp, m.state.muse.bond, m.state.post.pending];
      m.post.cd = 0; beside(m); m.post.interact(); m.post.act('post-read');
      ok('postbox: letter today, reply tomorrow, pays once, no farm (run 92)',
        opened && heldSent === 0 && sentToday === 1 && pending === 'worry' &&
        sameDay[0] === 1 && sameDay[1] === 0 && /reply|Muse/i.test(replyPanel) &&
        after[0] === 1 && after[1] > 0 && after[2] > 10 && after[3] === null &&
        m.state.post.replies === 1,
        `held ${heldSent} sent ${sentToday} pending ${pending} same ${sameDay} after ${after}`); }

    { const m = mk({ rewardsOff: true }); beside(m); m.post.interact();
      m.post.act('post-write'); m.post.act('post-topic:thanks');
      ok('postbox: rewards paused posts nothing, day unconsumed (run 92)',
        m.state.post.sent === 0 && !m.state.post.lastDay && !m.state.post.pending, ''); }

    { const m = mk(); beside(m); m.post.interact(); m.post.act('post-write');
      m.api.zombie.active = true; m.post.act('post-topic:dream');
      const n = mk(); beside(n); n.post.interact(); n.post.act('post-write');
      n.player.pos.x += 200; n.post.act('post-topic:dream');
      ok('postbox: outbreak or leaving mid-write posts nothing (run 92)',
        m.state.post.sent === 0 && n.state.post.sent === 0, ''); }

    { const m = mk({ panel: true }); beside(m);
      const p = m.post.nearest(); m.api.panelOpen = false; m.player.swimming = true;
      const s = m.post.nearest(); m.player.swimming = false; m.api.zombie.active = true;
      let crashed = false;
      try { m.post.act(undefined); m.post.act('post-topic:nope'); m.post.act('junk'); } catch { crashed = true; }
      ok('postbox: yields F in panel/swim/outbreak, junk acts safe (run 92)',
        p === null && s === null && m.post.nearest() === null && !crashed, ''); }


    // Run 93 interplay: clock-skew lock, honest prompt/digit, load-slot panel.
    { const m = mk({ post: { sent: 1, replies: 0, lastDay: '2999-01-01',
        pending: { topic: 'dream', day: '2999-01-01' }, lastReply: null } });
      beside(m); m.post.update(0.1, 'play');
      const clamped = m.state.post.pending?.day === '2026-12-25' && m.state.post.lastDay === '2026-12-25';
      m.setDay('2026-12-26');
      ok('postbox: future-dated letter cannot soft-lock the box (run 93)',
        clamped && m.post.replyReady(), JSON.stringify(m.state.post)); }
    { const m = mk(); beside(m); m.post.interact();
      m.post.act('post-write'); m.post.act('post-topic:thanks');
      m.post.cd = 0; beside(m);
      const prompt = m.post.promptText?.() ?? '';
      m.post.interact();
      const says = m.rec.say.length, panels = m.rec.panels.length;
      key(m, 'Digit1'); // no write button while waiting: 1 must do nothing
      ok('postbox: waiting prompt is honest, unlabelled Digit1 inert (run 93)',
        /on its way/i.test(prompt) && !/write to Muse/i.test(prompt) &&
        m.rec.say.length === says && m.rec.panels.length === panels &&
        m.state.post.sent === 1, `prompt "${prompt}"`); }
    { const m = mk(); beside(m); m.post.interact();
      m.state.post = { sent: 5, replies: 5, lastDay: '', pending: null, lastReply: null };
      m.post.update(0.1, 'play');
      ok('postbox: load-slot closes the stale panel, cooldowns reset (run 93)',
        m.api.panelKind === null && !m.api.panelOpen && m.post.cd === 0,
        `kind ${m.api.panelKind} cd ${m.post.cd}`); }

    { const bad = postMod.sanitizePost({ sent: -3, replies: 1e9, lastDay: 42,
        pending: { topic: 'nope', day: 'x'.repeat(99) }, lastReply: { topic: 'dream', text: 'y'.repeat(999), day: '2026-12-25' } });
      ok('postbox: sanitize caps and whitelists topics (run 92)',
        bad.sent === 0 && bad.replies <= 99999 && bad.lastDay === '' &&
        bad.pending === null && bad.lastReply.text.length <= 400, JSON.stringify(bad).slice(0, 160)); }
  }
}


// Run 94: the campus kite — wind, string, loops over the open ground.
{
  let kiteMod = null;
  try { kiteMod = await import('../src/kite.js'); } catch { /* pre-feature */ }
  if (!kiteMod?.createKite) {
    ok('kite module exists (run 94)', false, 'src/kite.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { 'PES Cricket Ground': { x: 0, z: 0 }, 'PES University Cricket Ground': { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 } };
      const state = { kite: over.kite ?? { flights: 0, bestAlt: 0, bestTime: 0, loops: 0, lastDay: '' },
        muse: { met: over.met ?? 1, bond: 10 }, energy: 90, thirst: 80 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, y: 0, z: 0 }, facing: 0, yaw: 0, pitch: 0, dist: 6,
        keys: new Set(), stick: { x: 0, y: 0 }, pad: { x: 0, y: 0 }, time: 0,
        vehicle: null, flying: false, seat: null, swimming: !!over.swimming, creative: !!over.creative };
      const rec = { say: [], xp: 0, banners: [], objectives: [], cheers: 0, kiteHeard: 0 };
      const api = { campus: over.campus ?? 'ec', esc: x => x, panelOpen: !!over.panel,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        earn: () => 0, setObjective: h => rec.objectives.push(h), setMarker() {},
        zombie: { active: !!over.zombie }, missions: { active: false },
        life: { today: () => ({ weather: over.weather ?? 'clear' }) },
        muse: { hearKite: () => { if (!state.muse.met) return false; rec.kiteHeard++; return true; },
          person: () => over.museAt ? { x: over.museAt[0], z: over.museAt[1] } : null } };
      const solids = [];
      const kite = kiteMod.createKite({ scene: new THREE.Scene(),
        world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, heightAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: (sh, y0, y1) => solids.push([sh, y0, y1]) },
        player, api, state, save() {}, say: t => rec.say.push(t),
        dialogue: (w, t) => rec.say.push(t), banner: (a, b) => rec.banners.push([a, b]),
        crowd: { reactNear: () => { rec.cheers++; } },
        place: n => places[n] ?? null, sound: { blip() {}, sting() {} },
        getHour: () => over.hour ?? 16, getMode: () => 'play' });
      return { kite, state, player, rec, api, solids };
    };
    const beside = m => { m.player.pos.x = m.kite.at.x + 1.5; m.player.pos.z = m.kite.at.z; m.player.pos.y = m.kite.at.y; };
    const fly = (m, secs, dt = 1 / 60) => { for (let t = 0; t < secs; t += dt) { m.player.time += dt; m.kite.update(dt, 'play'); } };

    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('kite: stand on both campuses, solid, diary (run 94)',
        !!m.kite.at && !!r.kite.at && m.solids.length >= 1 && /kite/i.test(m.kite.diaryHtml()),
        `ec ${!!m.kite.at} rr ${!!r.kite.at} solids ${m.solids.length}`); }

    { const m = mk(); beside(m);
      const started = m.kite.interact();
      fly(m, 3);
      const alt0 = m.kite.flight.alt, str0 = m.kite.flight.string;
      m.player.keys.add('KeyW'); fly(m, 4); m.player.keys.delete('KeyW');
      const str1 = m.kite.flight.string, alt1 = m.kite.flight.alt;
      m.player.keys.add('KeyD'); fly(m, 1.2); m.player.keys.delete('KeyD');
      const bankD = m.kite.flight.bank;
      m.player.keys.add('KeyA'); fly(m, 2.4); m.player.keys.delete('KeyA');
      const bankA = m.kite.flight.bank;
      const ten0 = m.kite.flight.tension; m.kite.tug(); fly(m, 0.3);
      ok('kite: launch, reel out climbs, A/D bank both ways, tug bites (run 94)',
        started && m.kite.active && alt0 > 4 && str1 > str0 + 8 && alt1 > alt0 &&
        bankD > 0.25 && bankA < -0.25 && m.kite.flight.tension > ten0,
        `alt ${alt0.toFixed(1)}->${alt1.toFixed(1)} str ${str0.toFixed(0)}->${str1.toFixed(0)} bank ${bankD.toFixed(2)}/${bankA.toFixed(2)} ten ${ten0.toFixed(2)}->${m.kite.flight.tension.toFixed(2)}`);
      m.kite.quit('done');
      ok('kite: landing records best alt/time, pays XP once (run 94)',
        !m.kite.active && m.state.kite.flights === 1 && m.state.kite.bestAlt >= alt1 - 1 &&
        m.state.kite.bestTime > 5 && m.rec.xp > 0,
        `flights ${m.state.kite.flights} bestAlt ${m.state.kite.bestAlt} xp ${m.rec.xp}`); }

    { const m = mk(); beside(m); m.kite.interact();
      m.player.keys.add('KeyW'); fly(m, 8); m.player.keys.delete('KeyW');
      // Sustained hard steer must loop the kite (the show-off move), not pin forever.
      m.player.keys.add('KeyD');
      for (let t = 0; t < 14 && m.kite.active && m.kite.flight.loops < 1; t += 1 / 60) fly(m, 1 / 60);
      m.player.keys.delete('KeyD');
      ok('kite: sustained steer loops it, crowd reacts (run 94)',
        m.kite.flight.loops >= 1 && m.rec.cheers > 0,
        `loops ${m.kite.flight.loops} cheers ${m.rec.cheers} active ${m.kite.active}`); }

    { const m = mk(); beside(m); m.kite.interact();
      m.player.keys.add('KeyW'); fly(m, 9); m.player.keys.delete('KeyW');
      // Tug-spam at full string in a gust: the string must snap, flight ends.
      for (let t = 0; t < 20 && m.kite.active; t += 0.85) { m.kite.tug(); fly(m, 0.85); }
      ok('kite: tug-spam at full string snaps it (run 94)',
        !m.kite.active && m.rec.say.some(t => /snap/i.test(t)),
        `active ${m.kite.active} say ${m.rec.say.join('|').slice(0, 160)}`); }

    { const m = mk({ hour: 9 }); beside(m); m.kite.interact();
      m.player.keys.add('KeyS'); fly(m, 6); m.player.keys.delete('KeyS');
      for (let t = 0; t < 25 && m.kite.active; t += 0.5) fly(m, 0.5);
      ok('kite: reeled right in with no tug, it settles and lands (run 94)',
        !m.kite.active && m.state.kite.flights === 1,
        `active ${m.kite.active} alt ${m.kite.flight.alt.toFixed(1)} flights ${m.state.kite.flights}`); }

    { const night = mk({ hour: 22 }); beside(night);
      const nStarted = night.kite.interact();
      const busyM = mk({ zombie: true }); beside(busyM);
      const panelM = mk({ panel: true }); beside(panelM);
      const swimM = mk({ swimming: true }); beside(swimM);
      ok('kite: night/busy/panel/swim yield F (run 94)',
        !nStarted && !night.kite.active && busyM.kite.nearest() === null &&
        panelM.kite.nearest() === null && swimM.kite.nearest() === null &&
        /dark|night/i.test(night.kite.promptText()),
        `night ${nStarted} prompt "${night.kite.promptText()}"`); }

    { const m = mk({ rewardsOff: true }); beside(m); m.kite.interact(); fly(m, 6); m.kite.quit();
      const heard = mk(); beside(heard);
      heard.player.pos.x = heard.kite.at.x; // Muse staged beside the stand via museAt below
      const m2 = mk({ museAt: null }); beside(m2);
      ok('kite: rewards paused pays no XP (run 94)',
        m.rec.xp === 0 && m.state.kite.flights === 1, `xp ${m.rec.xp}`); }

    { const run = dt => { const m = mk(); beside(m); m.kite.interact();
        m.player.keys.add('KeyW'); fly(m, 5, dt); m.player.keys.delete('KeyW');
        m.player.keys.add('KeyD'); fly(m, 1, dt); m.player.keys.delete('KeyD');
        return m.kite.flight; };
      const a = run(1 / 30), b = run(1 / 120);
      ok('kite: same hands, same flight at 30 and 120 fps (run 94)',
        Math.abs(a.alt - b.alt) < 1.2 && Math.abs(a.bank - b.bank) < 0.25,
        `alt ${a.alt.toFixed(1)}/${b.alt.toFixed(1)} bank ${a.bank.toFixed(2)}/${b.bank.toFixed(2)}`); }

    { const m = mk(); beside(m); m.kite.interact(); fly(m, 2);
      m.state.kite = { flights: 9, bestAlt: 30, bestTime: 40, loops: 2, lastDay: '' };
      m.kite.update(0.1, 'play');
      ok('kite: load-slot ends a flight from the old timeline (run 94)',
        !m.kite.active && m.state.kite.flights === 9, `active ${m.kite.active}`); }

    { const bad = kiteMod.sanitizeKite({ flights: -2, bestAlt: 1e9, bestTime: 'x', loops: 1e9, lastDay: 42 });
      ok('kite: sanitize caps the record (run 94)',
        bad.flights === 0 && bad.bestAlt <= 200 && bad.bestTime === 0 && bad.loops <= 99999 && bad.lastDay === '',
        JSON.stringify(bad)); }

    // Run 95 interplay: drizzle, refusal prompts, busy-list wiring.
    { const wet = mk({ weather: 'drizzle' }); beside(wet);
      const wetStarted = wet.kite.interact();
      const night = mk({ hour: 22 }); beside(night); night.kite.interact();
      ok('kite interplay: drizzle refuses launch, prompts stay honest (run 95)',
        !wetStarted && !wet.kite.active && /drizzle|rain|wet/i.test(wet.kite.promptText()) &&
        wet.kite.nearest() !== null && night.kite.nearest() !== null,
        `wet ${wetStarted} prompt "${wet.kite.promptText()}" wetNear ${!!wet.kite.nearest()} nightNear ${!!night.kite.nearest()}`); }

    { const src = f => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
      const keys = Object.keys(OWNERS), on = { active: true, studying: true };
      const ignored = keys.filter(k => !busyWorld({ [k]: on }) || busyWorld({ [k]: on }, k) || busyWorld({ [k]: {} }));
      ok('interplay: every activity owns the moment, and yields when named or idle', keys.length > 0 && !ignored.length && !busyWorld({}),
        `ignored ${ignored.join(',')}`);
      const doing = { active: { def: { title: 'Notes Run' } }, studying: true };
      const unsaid = keys.filter(k => !/^\w.* first — \w/.test(blockedBy({ [k]: doing }, 'this can wait') ?? '') || blockedBy({ [k]: doing }, '', k));
      ok('interplay: every activity can say what to finish first', !unsaid.length && blockedBy({}, 'this can wait') === null &&
        blockedBy({ missions: doing }, '') === 'Finish or abandon “Notes Run” first — phone, P', `silent ${unsaid.join(',')}`);
      const unlisted = fs.readdirSync(new URL('../src/', import.meta.url)).filter(f => f.endsWith('.js') &&
        /\bget active\(\)/.test(src(f)) && !(f.slice(0, -3) in OWNERS));
      ok('interplay: every module with an active state is in the OWNERS table', !unlisted.length,
        `add to OWNERS in src/interplay.js: ${unlisted.join(',')}`);
      const claimants = Object.values(CLAIMS).flatMap(g => Object.keys(g));
      const first = ['washroom', 'muse', 'race', 'fuel']; // fkey.js serves these before anyone else is asked
      const uncounted = [...new Set([...src('fkey.js').matchAll(/\b(\w+)\??\.nearest\w*\(/g)].map(m => m[1]))]
        .filter(k => !claimants.includes(k) && !first.includes(k));
      ok('interplay: everyone who can claim F is in the CLAIMS table', claimants.length > 20 && !uncounted.length,
        `add to CLAIMS in src/interplay.js: ${uncounted.join(',')}`);
      { let did = [];
        const act = name => () => { did.push(name); return true; }, none = () => null, spot = { d: 1, dist: 1 };
        const quiet = { shops: { nearest: none }, missions: { nearestGiver: none }, social: { nearestStudent: none } };
        const press = (api, player = {}) => { did = [];
          const it = fkey({ api: { ...quiet, ...api }, player, metro: null, say: act('say') }), asked = did.length;
          it?.act?.(); return { ...it, asked, did: did.join() }; };
        const f = '<kbd>F</kbd>', game = key => ({ [key]: { nearest: () => spot, start: act(key) } });
        const offers = [
          ['race', { race: { nearest: () => spot, startRace: act('race') } }, { vehicle: { v: 0 } }],
          ['pump', { fuel: { nearest: () => ({ name: 'HP' }), open: act('pump') } }, { vehicle: { v: 0 } }],
          ['shop', { shops: { nearest: () => ({ shop: { name: 'Canteen' } }), open: act('shop') } }],
          ['mission', { missions: { nearestGiver: () => ({ def: { id: 1, title: 'M' } }), start: act('mission') } }],
          ['student', { social: { nearestStudent: () => ({ p: { name: 'Asha' } }), openTalk: act('student') } }],
          ...['cricket', 'hoops', 'badminton', 'tabletennis', 'carrom'].map(k => [k, game(k)]),
          ['wall', { wall: { nearest: () => spot, interact: act('wall') } }],
          ['stall', { bhutta: { nearest: () => spot, promptText: () => 'Bhutta', interact: act('stall') } }],
          ['study', { academics: { open: act('study') } }, { seat: {} }],
        ].map(([name, api, player]) => ({ name, ...press(api, player) }));
        const wrong = offers.filter(o => o.asked || o.did !== o.name || !o.label || !o.prompt?.includes(f));
        ok('fkey: the prompt and the touch button only offer, and F does what they say', !wrong.length,
          wrong.map(o => `${o.name}: asking did ${o.asked}, F did ${o.did}, button ${o.label}`).join(' / '));
        const pump = { nearest: () => ({ name: 'HP' }), open: act('pump') }, shop = { nearest: () => ({ shop: { name: 'Canteen' } }), open: act('shop') };
        const rolling = press({ fuel: pump }, { vehicle: { v: 9 } }), filling = press({ fuel: { ...pump, filling: true } }, { vehicle: { v: 0 } });
        const playing = press({ shops: shop, kite: { active: true, tug: act('tug') } }), flying = press({ shops: shop }, { flying: true });
        const hall = press({ seminar: { atVenue: () => true } });
        ok('fkey: a running game keeps F, a moving car only hears to stop, and nothing answers in the air',
          playing.did === 'tug' && rolling.did === 'say' && !rolling.label && !filling.label && filling.prompt && !flying.prompt && !flying.did &&
          hall.prompt.includes('guest talk') && !hall.did, `F did ${[playing, rolling, flying, hall].map(o => o.did)}`); }
      { const { createRace } = await import('../src/race.js');
        const [x, z] = CIRCUIT.points[0], said = [], mission = { active: null };
        const api = { missions: mission, setObjective: t => said.push(t), setMarker() {} };
        const race = createRace({ api, state: {}, player: { vehicle: { x, z, v: 0 } }, garage: {}, banner() {}, say() {}, dialogue() {} });
        const free = !!race.nearest(); mission.active = { id: 'm' }; race.update(0.1, 'play');
        ok('race: the start line offers a race, but not over a mission or anything else that is running',
          free && race.nearest() === null && !said.length, `free ${free} said ${said.join(' / ')}`);
        { const said = [], { createMissions } = await import('../src/missions.js'), { createZombie } = await import('../src/zombie.js');
          const racing = { race: { active: true }, cheats: new Set(), refreshHud() {}, setMarker() {}, setObjective() {}, landmark: () => null };
          const deps = { api: racing, world: {}, state: { missionsDone: [] }, player: { pos: { x: 0, y: 0, z: 0 } }, say: t => said.push(t), scene: { add() {} } };
          const begun = [createMissions, createZombie].map(make => { try { return make(deps).start(); } catch (e) { return e.message; } });
          ok('race: no mission or outbreak starts in the middle of one', begun.every(b => b === false) && said.length === 2 &&
            said.every(t => t.startsWith('Finish the race first')), `started ${begun} said ${said.join(' / ')}`); }
        const world = id => JSON.parse(fs.readFileSync(new URL(`../public/data/${id}/world.json`, import.meta.url), 'utf8'));
        const offRoad = CIRCUIT.points.filter(([px, pz]) => roadClearance(world(CIRCUIT.campus), px, pz).clearance > 0);
        ok('race: every checkpoint is on a road of the campus the circuit names', !offRoad.length && CIRCUIT.campus !== undefined,
          `set campus in src/race-circuit.js: ${offRoad.map(p => p[2]).join(', ')}`); }
      const files = Object.fromEntries([...src('gameplay.js').matchAll(/import \{ (create\w+)[^}]*\} from '\.\/([\w-]+\.js)'/g)].map(m => [m[1], m[2]]));
      const unserved = [...src('gameplay.js').matchAll(/api\.register\('(\w+)', (create\w+)/g)].filter(([, key, make]) =>
        files[make] && /\bpromptText\b/.test(src(files[make])) && !(key in HANGOUTS)).map(m => m[1]);
      ok('interplay: every hangout with a prompt is in the HANGOUTS table', !unserved.length && Object.keys(files).length > 40,
        `F never reaches it, add to HANGOUTS in src/interplay.js: ${unserved.join(',')}`);
      const one = d => ({ nearest: () => ({ d, dist: d }), nearestStudent: () => ({ dist: d }), nearestGiver: () => ({ dist: d }) });
      const deaf = claimants.filter(k => !outbid({ [k]: one(1) }, 'me', 2) || outbid({ [k]: one(3) }, 'me', 2) || outbid({ [k]: one(1) }, k, 2));
      const pair = {}; for (const [k, d] of [['bench', 2], ['tale', 1]]) pair[k] = { nearest: () => outbid(pair, k, d) ? null : { d } };
      ok('interplay: the nearer claimant takes F, and two who ask each other both get an answer',
        !deaf.length && !pair.bench.nearest() && pair.tale.nearest()?.d === 1, `wrong for ${deaf.join(',')}`);
      const deafPanels = fs.readdirSync(new URL('../src/', import.meta.url)).filter(f => f.endsWith('.js') &&
        [...src(f).matchAll(/\bopenPanel\('[\w-]+', `/g)].length !== [...src(f).matchAll(/`, (?:act|actOn|act => .+|\(_, d(?:, b)?\) => .+)(?:\);|$)/gm)].length);
      ok('panels: every panel hands openPanel the function its buttons call', !deafPanels.length,
        `openPanel(kind, html, (act, dataset, button) => ...) is missing one in ${deafPanels.join(', ')}`);
      const { eveningOf } = await import('../src/util.js');
      // Days that are not held to today, and why.
      const freeDays = { bench: ['seenFollow'], garden: ['day'], kite: ['lastDay'] }; // cleared instead; a bed's age stops at 0; never read back
      const looseDays = fs.readdirSync(new URL('../src/', import.meta.url)).filter(f => f.endsWith('.js') && f !== 'util.js').flatMap(f => {
        const held = [...src(f).matchAll(/holdDays\(.*\);/g)].join();
        return [...src(f).matchAll(/(\w+): (?:\w+ \? )?savedDay\(/g)].map(m => m[1])
          .filter(k => !held.includes(`'${k}'`) && !freeDays[f.slice(0, -3)]?.includes(k)).map(k => `${f} ${k}`);
      });
      ok('saves: every saved day is held to today', !looseDays.length, `pass it to holdDays (src/util.js) where the state is read: ${looseDays.join(', ')}`);
      ok('util: an evening keeps its date past midnight', [['2027-01-01', 0], ['2027-01-01', 11.9], ['2027-01-01', 12], ['2028-03-01', 1]]
        .map(a => eveningOf(...a)).join() === '2026-12-31,2026-12-31,2027-01-01,2028-02-29');
      { // The featured story used to turn over at midnight UTC, which is 5:30 AM on both campuses.
        const zone = process.env.TZ;
        const { createStory } = await import('../src/story.js');
        const story = createStory({ api: { onPanelClose() {} }, state: {}, player: { pos: { x: 0, y: 0, z: 0 } }, crowd: { people: [] },
          place: name => ({ x: 0, z: 0, name }), save() {}, say() {} });
        let seen;
        try {
          process.env.TZ = 'Asia/Kolkata';
          seen = ['2026-12-26T23:59', '2026-12-27T00:01', '2026-12-27T23:59', '2026-12-28T00:01']
            .map(t => clockAt(Date.parse(`${t}+05:30`), () => story.featured().id));
        } finally { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; }
        ok('story: the story of the day changes at midnight on campus', seen[0] !== seen[1] && seen[1] === seen[2] && seen[2] !== seen[3], seen.join());
      }
      const homeless = [];
      for (const campus of ['ec', 'rr']) {
        const world = JSON.parse(fs.readFileSync(new URL(`../public/data/${campus}/world.json`, import.meta.url), 'utf8'));
        for (const f of fs.readdirSync(new URL('../src/', import.meta.url)).filter(f => f.endsWith('.js')))
          for (const [, home] of src(f).matchAll(/const home = ([^;]*\bplace\([^;]*);/g))
            if (!new Function('place', 'rr', `return ${home}`)(name => placePoint(world, name), campus === 'rr')) homeless.push(`${f} on ${campus}`);
      }
      const { clearSpot } = await import('../src/world/spot.js');
      const crowded = []; for (let x = -28; x <= 28; x += 8) for (let z = -28; z <= 28; z += 8) crowded.push({ x, z });
      ok('stalls: a stall still finds a place when everything within 24 m of its home is taken',
        !!clearSpot({ world: { roads: [], areas: [] }, spatial: { groundAt: () => 0 } }, 0, 0, { apart: crowded }), 'clearSpot (src/world/spot.js) gave up too near');
      ok('stalls: every stall and prop has a home on both campuses', !homeless.length,
        `end its list of homes with a place the campus has, such as ?? place('PES Lawn'): ${homeless.join(', ')}`);
      const said = [], keepErr = console.error; console.error = m => said.push(m);
      const spots = stallsSoFar({ grove: { stands: [{ x: 0, z: 0 }, { x: 20, z: 0 }] }, barber: { at: { x: 5, z: 5 } },
        kite: { at: { x: 9, z: 9 } }, lake: {} }, 'kite').filter(Boolean);
      console.error = keepErr;
      // Amended run 169: stallsSoFar derives from at/stands, so a
      // module giving neither simply is not a place — no list, no error.
      ok('stalls: a hangout with several places counts at each one, and one that gives none is not a place (amended run 169)',
        spots.length === 3 && spots.some(p => p.x === 20) && !spots.some(p => p.x === 9) && said.length === 0,
        `spots ${JSON.stringify(spots)} said ${said.join(' / ')}`);
      ok('kite interplay: flight holds campus news and the player (run 95)',
        src('buzz.js').includes('kite?.active') && /moveGate[^;]*kite/.test(src('main.js')),
        `buzz ${src('buzz.js').includes('kite?.active')} moveGate ${/moveGate[^;]*kite/.test(src('main.js'))}`); }
  }
}


// Run 96: fireflies — the grove lights, caught gently, released with a wish.
{
  let ffMod = null;
  try { ffMod = await import('../src/fireflies.js'); } catch { /* pre-feature */ }
  if (!ffMod?.createFireflies) {
    ok('fireflies module exists (run 96)', false, 'src/fireflies.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 }, 'Open-Air Theatre': { x: 30, z: 30 } };
      const state = { fireflies: over.fireflies ?? { caught: 0, released: 0, wishes: 0, bestJar: 0, lastWish: '' },
        muse: { met: over.met ?? 1, bond: over.bond ?? 10 } };
      const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, y: 0, z: 0 },
        vehicle: null, flying: false, seat: null, swimming: !!over.swimming, time: 100 };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0 };
      const api = { campus: over.campus ?? 'ec', esc: x => x, panelOpen: !!over.panel,
        panelKind: null, rewardsOff: () => !!over.rewardsOff,
        gainXp: n => { rec.xp += n; }, onPanelClose: fn => rec.closeHooks.push(fn),
        zombie: { active: !!over.zombie }, missions: { active: false },
        life: { today: () => ({ weather: over.weather ?? 'clear' }) },
        muse: { hearFireflies: () => { if (!state.muse.met) return false;
          state.muse.bond = Math.min(100, state.muse.bond + 2); rec.heard++; return true; },
          person: () => over.museNear ? { x: 32, z: 30, y: over.museY ?? 0 } : { x: 900, z: 900, y: 0 } } };
      const solids = [];
      let day = over.day ?? '2026-12-25'; let hour = over.hour ?? 7;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t, fn) => { if (t === 'keydown') rec.handlers.push(fn); };
      const scene = new THREE.Scene();
      const ff = ffMod.createFireflies({ scene,
        world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: (sh, y0, y1) => solids.push([sh, y0, y1]) },
        player, api, state, save() {}, say: t => rec.say.push(t),
        dialogue: () => {},
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} },
        dialogueBusy: () => !!over.dialogueBusy,
        getHour: () => over.hourRef?.v ?? over.hour ?? 20, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      return { ff, state, player, rec, api, solids, scene, setDay: d => { day = d; } };
    };
    const beside = m => { m.player.pos.x = m.ff.at.x + 1.5; m.player.pos.z = m.ff.at.z; m.player.pos.y = m.ff.at.y; };
    const key = (m, code, over = {}) => { for (const fn of m.rec.handlers)
      fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false,
        target: { tagName: 'BODY' }, ...over }); };

    { const wish = lastWish => ({ caught: 1, released: 1, wishes: 1, bestJar: 1, lastWish });
      const later = mk({ fireflies: wish('2026-12-27') }), small = mk({ fireflies: wish('2026-12-25'), hour: 1 }), last = mk({ fireflies: wish('2026-12-24'), hour: 1 });
      const got = [later, small, last].map(m => m.state.fireflies.lastWish).join();
      ok('fireflies: a wish dated on a later night counts as tonight, so tonight pays once', got === '2026-12-25,2026-12-24,2026-12-24', got); }

    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('fireflies: swarm on both campuses, diary (run 96)',
        !!m.ff.at && !!r.ff.at && /firefl/i.test(m.ff.diaryHtml()),
        `ec ${!!m.ff.at} rr ${!!r.ff.at}`); }

    { const m = mk({ museNear: true }); beside(m);
      const opened = m.ff.interact();
      key(m, 'Digit1', { repeat: true }); // held key must not catch
      const held = m.state.fireflies.caught;
      key(m, 'Digit1'); // gentle catch, standing still
      const jar1 = m.ff.jar;
      // charging scatters: no catch at speed
      m.ff.cd = 0; beside(m); m.player.vel.x = 6; m.ff.interact(); key(m, 'Digit1');
      const jarFast = m.ff.jar; m.player.vel.x = 0;
      // fill the jar, then release with a wish: pays once a night
      for (let i = 0; i < 6 && m.ff.jar < 5; i++) { m.ff.cd = 0; beside(m); m.ff.interact(); key(m, 'Digit1'); }
      const full = m.ff.jar;
      m.ff.cd = 0; beside(m); m.ff.interact(); key(m, 'Digit2'); // release + wish
      const after = [m.ff.jar, m.state.fireflies.wishes, m.rec.xp, m.rec.heard];
      // same night: catch again, wish again pays nothing
      m.ff.cd = 0; beside(m); m.ff.interact(); key(m, 'Digit1');
      m.ff.cd = 0; beside(m); m.ff.interact(); key(m, 'Digit2');
      ok('fireflies: gentle catch, jar of 5, wish pays once a night (run 96)',
        opened && held === 0 && jar1 === 1 && jarFast === 1 && full === 5 &&
        after[0] === 0 && after[1] === 1 && after[2] > 0 && after[3] === 1 &&
        m.state.fireflies.wishes === 1 && m.rec.heard === 1,
        `held ${held} jar ${jar1}/${jarFast}/${full} after ${after} wishes ${m.state.fireflies.wishes}`); }

    { const day = mk({ hour: 12 }); beside(day);
      const drizzle = mk({ weather: 'drizzle' }); beside(drizzle);
      const out = mk({ zombie: true }); beside(out);
      ok('fireflies: no swarm by day, in drizzle, or in an outbreak (run 96)',
        day.ff.nearest() === null && drizzle.ff.nearest() === null && out.ff.nearest() === null &&
        /dusk|dark/i.test(day.ff.promptText?.() ?? 'x') === false, ''); }

    { const m = mk({ rewardsOff: true, museNear: true }); beside(m);
      m.ff.interact(); key(m, 'Digit1');
      const caughtOff = m.ff.jar;
      m.api.rewardsOff = () => false;
      m.ff.cd = 0; beside(m); m.ff.interact(); key(m, 'Digit1');
      m.api.rewardsOff = () => true;
      m.ff.cd = 0; beside(m); m.ff.interact(); key(m, 'Digit2');
      ok('fireflies: rewards paused catches/releases nothing, night unspent (run 96)',
        caughtOff === 0 && m.ff.jar === 1 && m.state.fireflies.wishes === 0 && !m.state.fireflies.lastWish,
        `jar ${m.ff.jar} wishes ${m.state.fireflies.wishes}`); }

    { const m = mk({ panel: true }); beside(m);
      const p = m.ff.nearest(); m.api.panelOpen = false; m.player.swimming = true;
      const s = m.ff.nearest(); m.player.swimming = false;
      let crashed = false;
      try { m.ff.act(undefined); m.ff.act('ff-junk'); m.ff.act(42); } catch { crashed = true; }
      // load-slot: stale panel must not act on the new timeline
      beside(m); m.ff.interact();
      m.state.fireflies = { caught: 9, released: 9, wishes: 9, bestJar: 5, lastWish: '' };
      m.ff.update(0.1, 'play');
      ok('fireflies: yields F in panel/swim, junk safe, load-slot closes panel (run 96)',
        p === null && s === null && !crashed && m.api.panelKind === null && m.ff.jar === 0,
        `kind ${m.api.panelKind} jar ${m.ff.jar}`); }

    { const bad = ffMod.sanitizeFireflies({ caught: -3, released: 1e9, wishes: 'x',
        bestJar: 99, lastWish: 42 });
      ok('fireflies: sanitize caps counters and jar (run 96)',
        bad.caught === 0 && bad.released <= 99999 && bad.wishes === 0 &&
        bad.bestJar <= 5 && bad.lastWish === '', JSON.stringify(bad)); }

    // Run 97 interplay: seams the feature probe staged around.
    { const m = mk(); beside(m);
      // Charging in, then the panel parks movement and vel decays to 0
      // before Digit1 — the scatter must remember the approach.
      m.player.vel.x = 6; m.ff.interact(); m.player.vel.x = 0;
      key(m, 'Digit1');
      const scattered = m.ff.jar;
      key(m, 'Digit1'); // now truly still: gentle hands work
      ok('fireflies: charging in scatters even after the panel parks you (run 97)',
        scattered === 0 && m.ff.jar === 1, `scattered jar ${scattered} then ${m.ff.jar}`); }

    { const hourRef = { v: 20 }; const m = mk({ hourRef }); beside(m);
      m.ff.interact(); key(m, 'Digit1'); key(m, 'Digit1');
      const held = m.ff.jar;
      hourRef.v = 8; m.ff.update(0.1, 'play'); // dawn: the jar empties itself
      const dawnJar = m.ff.jar, dawnRel = m.state.fireflies.released;
      // jar glow must not float beside a bike / in the water / on a seat
      hourRef.v = 20; m.ff.cd = 0; beside(m); m.ff.interact(); key(m, 'Digit1');
      const glow = m.scene.getObjectByName('firefly-jar');
      m.player.vehicle = {}; m.ff.update(0.1, 'play'); const glowBike = glow?.visible;
      m.player.vehicle = null; m.player.swimming = true; m.ff.update(0.1, 'play');
      const glowSwim = glow?.visible;
      m.player.swimming = false; m.ff.update(0.1, 'play'); const glowFoot = glow?.visible;
      ok('fireflies: dawn empties the jar, glow hides on bike/swim (run 97)',
        held === 2 && dawnJar === 0 && dawnRel === 2 &&
        glowBike === false && glowSwim === false && glowFoot === true,
        `held ${held} dawn ${dawnJar}/${dawnRel} glow ${glowBike}/${glowSwim}/${glowFoot}`); }

    { const over = { dialogueBusy: true }; const m = mk(over);
      m.player.pos.x = m.ff.at.x + 10; m.player.pos.z = m.ff.at.z; m.player.pos.y = m.ff.at.y;
      m.ff.update(0.1, 'play');
      const stomped = m.rec.say.length;
      over.dialogueBusy = false; m.ff.update(0.1, 'play');
      ok('fireflies: first-sighting line yields the dialogue lane (run 97)',
        stomped === 0 && m.rec.say.length === 1, `stomped ${stomped} then ${m.rec.say.length}`); }

    { const m = mk();
      m.player.pos.x = m.ff.at.x + 6; m.player.pos.z = m.ff.at.z; m.player.pos.y = m.ff.at.y;
      const farClaim = m.ff.nearest();
      m.player.pos.x = m.ff.at.x + 3;
      const nearClaim = m.ff.nearest();
      ok('fireflies: F radius is arm\u2019s length, not the badminton court (run 97)',
        farClaim === null && !!nearClaim, `6m ${!!farClaim} 3m ${!!nearClaim}`); }

    { const m = mk({ museNear: true, museY: 30 }); beside(m);
      m.ff.interact(); key(m, 'Digit1'); key(m, 'Digit2');
      ok('fireflies: Muse a floor above does not watch the wish (run 97)',
        m.state.fireflies.wishes === 1 && m.rec.heard === 0,
        `wishes ${m.state.fireflies.wishes} heard ${m.rec.heard}`); }
  }
}


// Run 98: parakeets — Mithu's flock keeps the dawn and dusk hours.
{
  let pkMod = null;
  try { pkMod = await import('../src/parakeets.js'); } catch { /* pre-feature */ }
  if (!pkMod?.createParakeets) {
    ok('parakeets module exists (run 98)', false, 'src/parakeets.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 }, 'PESU Library': { x: 40, z: -40 } };
      const state = { cash: over.cash ?? 500,
        parakeets: over.parakeets ?? { feeds: 0, watches: 0, trust: 0, lastFeed: '', lastWatch: '' },
        muse: { met: over.met ?? 1, bond: 10 } };
      const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, y: 0, z: 0 },
        vehicle: null, flying: false, seat: null, swimming: !!over.swimming, time: 100 };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0 };
      const api = { campus: over.campus ?? 'ec', esc: x => x, panelOpen: !!over.panel,
        panelKind: null, rewardsOff: () => !!over.rewardsOff,
        gainXp: n => { rec.xp += n; }, spend: n => { if (state.cash < n) return false; state.cash -= n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn),
        zombie: { active: !!over.zombie }, missions: { active: false },
        life: { today: () => ({ weather: over.weather ?? 'clear' }) },
        muse: { hearParakeets: () => { if (!state.muse.met) return false;
          state.muse.bond = Math.min(100, state.muse.bond + 2); rec.heard++; return true; },
          person: () => over.museNear ? { x: 42, z: -40, y: over.museY ?? 0 } : { x: 900, z: 900, y: 0 } } };
      let day = over.day ?? '2026-12-25'; let hour = over.hour ?? 7;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t, fn) => { if (t === 'keydown') rec.handlers.push(fn); };
      const scene = new THREE.Scene();
      const pk = pkMod.createParakeets({ scene,
        world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {}, addSolid() {} },
        player, api, state, save() {}, say: t => rec.say.push(t),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} },
        dialogueBusy: () => !!over.dialogueBusy,
        getHour: () => over.hourRef?.v ?? over.hour ?? 7, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      return { pk, state, player, rec, api, scene, setDay: d => { day = d; } };
    };
    const beside = m => { m.player.pos.x = m.pk.at.x + 1.5; m.player.pos.z = m.pk.at.z; m.player.pos.y = m.pk.at.y; };
    const key = (m, code, over = {}) => { for (const fn of m.rec.handlers)
      fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false,
        target: { tagName: 'BODY' }, ...over }); };

    { const m = mk({ parakeets: { feeds: 1, watches: 1, trust: 9, lastFeed: '2026-12-27', lastWatch: '2026-12-27' } }); beside(m);
      ok('parakeets: future-dated days clamp, no refarm', m.pk.nearest() === null && m.state.parakeets.lastFeed === '2026-12-25',
        `near ${!!m.pk.nearest()} fed ${m.state.parakeets.lastFeed}`); }

    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('parakeets: roost on both campuses, diary (run 98)',
        !!m.pk.at && !!r.pk.at && /parakeet|Mithu/i.test(m.pk.diaryHtml()),
        `ec ${!!m.pk.at} rr ${!!r.pk.at}`); }

    { const m = mk({ museNear: true }); beside(m);
      // museNear fixture is by the library roost; player beside roost
      const opened = m.pk.interact();
      key(m, 'Digit1', { repeat: true }); // held key must not feed
      const held = m.state.parakeets.feeds;
      key(m, 'Digit1'); // scatter grain: cash, trust, XP, Muse hears
      const afterFeed = [m.state.parakeets.feeds, m.state.cash, m.state.parakeets.trust, m.rec.xp, m.rec.heard];
      // same day: feeding again is refused, no second charge
      m.pk.cd = 0; beside(m); m.pk.interact(); key(m, 'Digit1');
      const refed = [m.state.parakeets.feeds, m.state.cash];
      // watching quietly is its own once-a-day kindness
      m.pk.cd = 0; beside(m); m.pk.interact(); key(m, 'Digit2');
      const watched = [m.state.parakeets.watches, m.state.parakeets.trust];
      m.pk.cd = 0; beside(m); m.pk.interact(); key(m, 'Digit2');
      ok('parakeets: feed + watch once a day, trust and Muse bond (run 98)',
        opened && held === 0 && afterFeed[0] === 1 && afterFeed[1] === 480 &&
        afterFeed[2] >= 6 && afterFeed[3] > 0 && afterFeed[4] === 1 &&
        refed[0] === 1 && refed[1] === 480 && watched[0] === 1 &&
        watched[1] > afterFeed[2] && m.state.parakeets.watches === 1,
        `held ${held} feed ${afterFeed} refed ${refed} watch ${watched}`); }

    { const noon = mk({ hour: 12 }); beside(noon);
      const night = mk({ hour: 22 }); beside(night);
      const drizzle = mk({ weather: 'drizzle' }); beside(drizzle);
      const out = mk({ zombie: true }); beside(out);
      const dusk = mk({ hour: 17.5 }); beside(dusk);
      ok('parakeets: dawn/dusk only, shelter in drizzle and outbreak (run 98)',
        noon.pk.nearest() === null && night.pk.nearest() === null &&
        drizzle.pk.nearest() === null && out.pk.nearest() === null &&
        !!dusk.pk.nearest(), ''); }

    { const m = mk({ rewardsOff: true }); beside(m);
      m.pk.interact(); key(m, 'Digit1');
      const fedOff = [m.state.parakeets.feeds, m.state.cash];
      m.api.rewardsOff = () => false;
      m.pk.cd = 0; beside(m); m.pk.interact(); key(m, 'Digit1');
      ok('parakeets: rewards paused feeds nothing, day unspent (run 98)',
        fedOff[0] === 0 && fedOff[1] === 500 && m.state.parakeets.feeds === 1,
        `off ${fedOff} then feeds ${m.state.parakeets.feeds}`); }

    { const m = mk({ cash: 5 }); beside(m);
      m.pk.interact(); key(m, 'Digit1');
      ok('parakeets: grain costs cash, broke feeds nothing (run 98)',
        m.state.parakeets.feeds === 0 && m.state.cash === 5 && !m.state.parakeets.lastFeed,
        `feeds ${m.state.parakeets.feeds} cash ${m.state.cash}`); }

    { const m = mk({ panel: true }); beside(m);
      const p = m.pk.nearest(); m.api.panelOpen = false; m.player.swimming = true;
      const s = m.pk.nearest(); m.player.swimming = false;
      let crashed = false;
      try { m.pk.act(undefined); m.pk.act('pk-junk'); m.pk.act(42); } catch { crashed = true; }
      beside(m); m.pk.interact();
      m.state.parakeets = { feeds: 9, watches: 9, trust: 90, lastFeed: '', lastWatch: '' };
      m.pk.update(0.1, 'play');
      ok('parakeets: yields F in panel/swim, junk safe, load-slot closes panel (run 98)',
        p === null && s === null && !crashed && m.api.panelKind === null,
        `kind ${m.api.panelKind}`); }

    { const bad = pkMod.sanitizeParakeets({ feeds: -3, watches: 1e9, trust: 999,
        lastFeed: 42, lastWatch: 'junk' });
      ok('parakeets: sanitize caps counters and trust (run 98)',
        bad.feeds === 0 && bad.watches <= 99999 && bad.trust <= 100 &&
        bad.lastFeed === '' && bad.lastWatch === '', JSON.stringify(bad)); }
  }
}


// Run 99: parakeet interplay hunt + adda stale-goto recruitment (the
// run-78 "flake" — date-seeded slots exposed it, npc goto outranks
// sendGoal so a recruited member with a routine loiter goto walks
// there first and the ring forms minutes late or never).
{
  const { createParakeets } = await import('../src/parakeets.js');
  const mk = (over = {}) => {
    const places = { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 }, 'PESU Library': { x: 40, z: -40 } };
    const state = { cash: over.cash ?? 500,
      parakeets: over.parakeets ?? { feeds: 0, watches: 0, trust: 0, lastFeed: '', lastWatch: '' },
      muse: { met: 1, bond: 10 } };
    const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, y: 0, z: 0 },
      vehicle: null, flying: false, seat: null, swimming: false, time: over.time ?? 3600 };
    const rec = { say: [], xp: 0, handlers: [] };
    const api = { campus: 'ec', esc: x => x, panelOpen: false, panelKind: null,
      rewardsOff: () => !!over.rewardsOff,
      gainXp: n => { rec.xp += n; },
      spend: n => { if (state.cash < n) return false; state.cash -= n; return true; },
      onPanelClose: fn => { rec.closeHook = fn; },
      zombie: { active: false }, missions: { active: false },
      life: { today: () => ({ weather: 'clear' }) },
      muse: { hearParakeets: () => true, person: () => ({ x: 900, z: 900, y: 0 }) } };
    const realAdd = globalThis.addEventListener;
    globalThis.addEventListener = (t, fn) => { if (t === 'keydown') rec.handlers.push(fn); };
    const scene = new THREE.Scene();
    const hourRef = { v: over.hour ?? 7 };
    const pk = createParakeets({ scene, world: { roads: [], areas: [] },
      spatial: { groundAt: () => 0, solidAt: () => -1, collide() {}, addSolid() {} },
      player, api, state, save() {}, say: t => rec.say.push(t),
      openPanel: (k) => { api.panelKind = k; api.panelOpen = true; },
      closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false;
        rec.closeHook?.(k); },
      place: n => places[n] ?? null, sound: { blip() {} },
      dialogueBusy: () => false, getHour: () => hourRef.v, today: () => '2026-12-25' });
    if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
    return { pk, state, player, rec, api, scene, hourRef };
  };
  const beside = m => { m.player.pos.x = m.pk.at.x + 1.5; m.player.pos.z = m.pk.at.z;
    m.player.pos.y = m.pk.at.y; };
  const key = (m, code) => { for (const fn of m.rec.handlers)
    fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false,
      target: { tagName: 'BODY' } }); };

  { // Burst must swoop, not teleport: angle was t*(1+burst), so feeding
    // an hour into a session rotated the whole flock instantly.
    const m = mk({ time: 3600 }); beside(m);
    m.pk.update(0.016, 'play');
    const mithu = m.scene.getObjectByName('mithu');
    const before = mithu.position.clone();
    m.pk.interact(); key(m, 'Digit1'); // scatter grain -> burst
    m.player.time += 0.016; m.pk.update(0.016, 'play');
    const jump = mithu.position.distanceTo(before);
    ok('parakeets99: grain burst swoops, never teleports the flock', jump < 1.2,
      `jump ${jump.toFixed(2)} m in one frame`); }

  { // Both kindnesses spent today: the roost yields F entirely instead
    // of claiming it as a no-op over the cat/shop beside the library.
    const m = mk({ parakeets: { feeds: 3, watches: 3, trust: 40,
      lastFeed: '2026-12-25', lastWatch: '2026-12-25' } });
    beside(m);
    ok('parakeets99: spent day yields F (no no-op claim)', m.pk.nearest() === null,
      `nearest ${JSON.stringify(m.pk.nearest())}`); }

  { // Digit3 is unlabelled (the button says Esc): inert, like wall/post.
    const m = mk(); beside(m); m.pk.interact();
    key(m, 'Digit3');
    ok('parakeets99: unlabelled Digit3 is inert', m.api.panelKind === 'parakeets',
      `kind ${m.api.panelKind}`); }

  { // Refusals (rewards paused / broke / already done) must not spam
    // the say lane on every repeated press while the panel stays open.
    const m = mk({ rewardsOff: true }); beside(m); m.pk.interact();
    key(m, 'Digit1'); key(m, 'Digit1'); key(m, 'Digit2'); key(m, 'Digit2');
    ok('parakeets99: refusal lines do not spam', m.rec.say.length <= 1,
      `says ${m.rec.say.length}`); }

  { // Dawn announcement must not eat the dusk one: passCd was 900 s of
    // real time, so a time-skip to dusk stayed silent.
    const m = mk({ hour: 7 });
    m.player.pos.x = m.pk.at.x + 12; m.player.pos.z = m.pk.at.z; m.player.pos.y = m.pk.at.y;
    m.pk.update(0.1, 'play');
    const dawnSays = m.rec.say.length;
    m.api.__greetAt = 0; // run 135 greeting lane: 1.7 s of real time passes on the skip
    m.hourRef.v = 17.5; m.pk.update(0.1, 'play');
    ok('parakeets99: dusk homecoming announced after dawn was',
      dawnSays === 1 && m.rec.say.length === 2,
      `dawn ${dawnSays} total ${m.rec.say.length}`); }

  { // Adda/life/story recruitment clears a stale routine goto: npc
    // steps goto before sendGoal, so recruits walked to their loiter
    // first (run-78 ring/friendship fails, date-seeded exposure).
    const src = f => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
    const clears = f => /p\.goto = null[^\n]*\n[^\n]*sendGoal|c\.p\.goto = null/.test(src(f)) ||
      src(f).includes('.goto = null; c.p.wait') || src(f).includes('p.goto = null; p.wait');
    ok('adda99: recruiters clear stale goto before sendGoal (adda/life/story)',
      clears('adda.js') && clears('life.js') && clears('story.js'),
      `adda ${clears('adda.js')} life ${clears('life.js')} story ${clears('story.js')}`); }
}


// Run 100: the Rangoli Circle — a dawn threshold tradition.
{
  let rgMod = null;
  try { rgMod = await import('../src/rangoli.js'); } catch { /* pre-feature */ }
  if (!rgMod?.createRangoli) {
    ok('rangoli module exists (run 100)', false, 'src/rangoli.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 } };
      const state = { cash: over.cash ?? 500,
        rangoli: over.rangoli ?? { helped: 0, marigolds: 0, admired: 0, lastHelp: '', lastMarigold: '', lastAdmire: '' },
        muse: { met: over.met ?? 1, bond: 10 } };
      const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, y: 0, z: 0 },
        vehicle: null, flying: false, seat: null, swimming: !!over.swimming, time: 100 };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0 };
      const api = { campus: over.campus ?? 'ec', esc: x => x, panelOpen: !!over.panel,
        panelKind: null, rewardsOff: () => !!over.rewardsOff,
        gainXp: n => { rec.xp += n; }, spend: n => { if (state.cash < n) return false; state.cash -= n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn),
        zombie: { active: !!over.zombie }, missions: { active: false },
        life: { today: () => ({ weather: over.weather ?? 'clear' }) },
        muse: { hearRangoli: () => { if (!state.muse.met) return false;
          state.muse.bond = Math.min(100, state.muse.bond + 2); rec.heard++; return true; },
          person: () => over.museNear ? { x: 2, z: 0, y: over.museY ?? 0 } : { x: 900, z: 900, y: 0 } } };
      let day = over.day ?? '2026-12-25'; let hour = over.hour ?? 7;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t, fn) => { if (t === 'keydown') rec.handlers.push(fn); };
      const scene = new THREE.Scene();
      const rg = rgMod.createRangoli({ scene,
        world: over.world ?? { roads: [], areas: [] },
        spatial: { groundAt: over.groundAt ?? (() => 0), solidAt: over.solidAt ?? (() => -1), collide() {}, addSolid() {} },
        player, api, state, save() {}, say: t => rec.say.push(t),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} },
        dialogueBusy: () => !!over.dialogueBusy,
        getHour: () => over.hourRef?.v ?? over.hour ?? 7.5, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      return { rg, state, player, rec, api, scene, setDay: d => { day = d; } };
    };
    const beside = m => { m.player.pos.x = m.rg.at.x + 1.5; m.player.pos.z = m.rg.at.z; m.player.pos.y = m.rg.at.y; };
    const key = (m, code, over = {}) => { for (const fn of m.rec.handlers)
      fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false,
        target: { tagName: 'BODY' }, ...over }); };

    { const m = mk(); const r = mk({ campus: 'rr' });
      const patA = rgMod.patternFor('2026-12-25'), patB = rgMod.patternFor('2026-12-26');
      ok('rangoli: circle on both campuses, day-seeded pattern, diary (run 100)',
        !!m.rg.at && !!r.rg.at && patA.name !== patB.name &&
        rgMod.patternFor('2026-12-25').name === patA.name &&
        /rangoli/i.test(m.rg.diaryHtml()),
        `ec ${!!m.rg.at} rr ${!!r.rg.at} ${patA.name}/${patB.name}`); }

    { const m = mk({ museNear: true }); beside(m);
      const opened = m.rg.interact();
      key(m, 'Digit1', { repeat: true }); // held key must not help
      const held = m.state.rangoli.helped;
      key(m, 'Digit1'); // help finish: free, XP, Muse bond, your ring appears
      const ring = m.scene.getObjectByName('rangoli-your-ring');
      const afterHelp = [m.state.rangoli.helped, m.rec.xp, m.rec.heard, !!ring?.visible];
      m.rg.cd = 0; beside(m); m.rg.interact(); key(m, 'Digit1'); // refused, no double
      const rehelped = m.state.rangoli.helped;
      m.rg.cd = 0; beside(m); m.rg.interact(); key(m, 'Digit2'); // marigolds cost
      const afterMari = [m.state.rangoli.marigolds, m.state.cash];
      m.rg.cd = 0; beside(m); m.rg.interact(); key(m, 'Digit3'); // admire free
      const admired = m.state.rangoli.admired;
      m.rg.cd = 0; beside(m);
      ok('rangoli: help/marigold/admire once a day, ring + Muse bond, spent yields (run 100)',
        opened && held === 0 && afterHelp[0] === 1 && afterHelp[1] > 0 &&
        afterHelp[2] === 1 && afterHelp[3] && rehelped === 1 &&
        afterMari[0] === 1 && afterMari[1] === 470 && admired === 1 &&
        m.rg.nearest() === null,
        `held ${held} help ${afterHelp} mari ${afterMari} admired ${admired}`); }

    { const noon = mk({ hour: 12 }); beside(noon);
      const night = mk({ hour: 22 }); beside(night);
      const drizzle = mk({ weather: 'drizzle' }); beside(drizzle);
      const out = mk({ zombie: true }); beside(out);
      const late = mk({ hour: 9.8 }); beside(late);
      ok('rangoli: dawn threshold only, washed out in drizzle/outbreak (run 100)',
        noon.rg.nearest() === null && night.rg.nearest() === null &&
        drizzle.rg.nearest() === null && out.rg.nearest() === null &&
        !!late.rg.nearest(), ''); }

    { const m = mk({ rewardsOff: true }); beside(m);
      m.rg.interact(); key(m, 'Digit2');
      const off = [m.state.rangoli.marigolds, m.state.cash];
      m.api.rewardsOff = () => false;
      m.rg.cd = 0; beside(m); m.rg.interact(); key(m, 'Digit2');
      ok('rangoli: rewards paused spends nothing, day unspent (run 100)',
        off[0] === 0 && off[1] === 500 && m.state.rangoli.marigolds === 1,
        `off ${off} then ${m.state.rangoli.marigolds}`); }

    { const m = mk({ cash: 5 }); beside(m);
      m.rg.interact(); key(m, 'Digit2');
      const broke = [m.state.rangoli.marigolds, m.state.cash, m.api.panelKind];
      key(m, 'Digit1'); // helping is free even when broke, panel stayed open
      ok('rangoli: marigolds cost cash, broke can still help (run 100)',
        broke[0] === 0 && broke[1] === 5 && broke[2] === 'rangoli' &&
        m.state.rangoli.helped === 1,
        `broke ${broke} helped ${m.state.rangoli.helped}`); }

    { const m = mk({ panel: true }); beside(m);
      const p = m.rg.nearest(); m.api.panelOpen = false; m.player.swimming = true;
      const s = m.rg.nearest(); m.player.swimming = false;
      let crashed = false;
      try { m.rg.act(undefined); m.rg.act('rg-junk'); m.rg.act(42); } catch { crashed = true; }
      beside(m); m.rg.interact(); key(m, 'Digit9'); // unlabelled digit inert
      const stillOpen = m.api.panelKind === 'rangoli';
      m.state.rangoli = { helped: 9, marigolds: 9, admired: 9, lastHelp: '', lastMarigold: '', lastAdmire: '' };
      m.rg.update(0.1, 'play');
      ok('rangoli: yields F in panel/swim, junk safe, load-slot closes panel (run 100)',
        p === null && s === null && !crashed && stillOpen && m.api.panelKind === null,
        `kind ${m.api.panelKind}`); }

    { const bad = rgMod.sanitizeRangoli({ helped: -3, marigolds: 1e9, admired: 'x',
        lastHelp: 42, lastMarigold: 'junk', lastAdmire: '2026-12-25' });
      ok('rangoli: sanitize caps counters (run 100)',
        bad.helped === 0 && bad.marigolds <= 99999 && bad.admired === 0 &&
        bad.lastHelp === '' && bad.lastMarigold === '' && bad.lastAdmire === '2026-12-25',
        JSON.stringify(bad)); }

    // Run 101 interplay probes.
    { const m = mk(); beside(m); m.rg.interact(); key(m, 'Digit1'); // ring closed
      m.rg.cd = 0; beside(m);
      const p1 = m.rg.promptText();
      m.rg.interact(); key(m, 'Digit2'); m.rg.cd = 0; beside(m);
      const p2 = m.rg.promptText();
      ok('rangoli: prompt honest on a partial day (run 101)',
        !/unfinished/.test(p1) && /ring is in/.test(p1) && /marigolds/.test(p2),
        `p1 "${p1}" p2 "${p2}"`); }

    { const m = mk(); // on a roof/floor above the threshold: no announcement through it
      m.player.pos.x = m.rg.at.x + 12; m.player.pos.z = m.rg.at.z; m.player.pos.y = m.rg.at.y + 9;
      m.rg.update(0.1, 'play');
      const roofSays = m.rec.say.length;
      m.player.pos.y = m.rg.at.y; m.rg.update(0.1, 'play'); // down at ground level it announces
      ok('rangoli: first sighting respects height (run 101)',
        roofSays === 0 && m.rec.say.length === 1, `roof ${roofSays} ground ${m.rec.say.length}`); }

    { const m = mk(); beside(m); m.rg.interact(); key(m, 'Digit3'); // arrived inside, admired
      m.player.pos.x = m.rg.at.x + 12; m.player.pos.z = m.rg.at.z; m.player.pos.y = m.rg.at.y;
      const before = m.rec.say.length; m.rg.update(0.1, 'play');
      ok('rangoli: no first-sighting announcement after interacting (run 101)',
        m.rec.say.length === before, `before ${before} after ${m.rec.say.length}: ${m.rec.say.at(-1)}`); }

    { // carriageway edge 2.6 m from the first candidate centre: centre clears,
      // the marigold ring (r 2.93) would sit on the road. Spot must move.
      const road = { kind: 'residential', w: 6, pts: [[0.4, -100], [0.4, 100]] };
      const m = mk({ world: { roads: [road], areas: [] } });
      const edgeClear = m.rg.at ? (m.rg.at.x - 2.93 - 0.4) - 3 : -99;
      ok('rangoli: whole circle footprint clears the carriageway (run 101)',
        !!m.rg.at && edgeClear >= -0.01, `at ${m.rg.at?.x},${m.rg.at?.z} edgeClear ${edgeClear.toFixed(2)}`); }

    { const m = mk({ groundAt: x => x * 0.2 }); // steep slope: powder cannot lie flat
      ok('rangoli: no circle drawn across a steep slope (run 101)',
        m.rg.at === null, `at ${JSON.stringify(m.rg.at)}`); }

    { const m = mk({ rangoli: { helped: 3, marigolds: 2, admired: 1,
        lastHelp: '2026-12-26', lastMarigold: '2026-12-27', lastAdmire: '2026-12-26' } });
      beside(m); m.rg.update(0.1, 'play');
      const spentToday = m.rg.nearest() === null;
      m.setDay('2026-12-26'); m.rg.cd = 0; beside(m);
      ok('rangoli: future-dated days clamp, no refarm (run 101)',
        spentToday && m.state.rangoli.lastHelp === '2026-12-25' &&
        m.state.rangoli.lastMarigold === '2026-12-25',
        `spent ${spentToday} ${JSON.stringify(m.state.rangoli)}`); }
  }
}



// Run 102: the Book-Swap Shelf — a little free library at the library steps.
{
  let shMod = null;
  try { shMod = await import('../src/shelf.js'); } catch { /* pre-feature */ }
  if (!shMod?.createShelf) {
    ok('shelf module exists (run 102)', false, 'src/shelf.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { 'PESU Library': { x: 0, z: 0 }, 'Golden Jubilee Block': { x: 0, z: 0 },
        Plaza: { x: 50, z: 50 }, 'PES Lawn': { x: 50, z: 50 } };
      const state = { cash: over.cash ?? 500,
        shelf: over.shelf ?? { taken: 0, left: 0, read: 0, lastTake: '', lastLeave: '',
          lastRead: '', holding: '', holdingDay: '' },
        muse: { met: over.met ?? 1, bond: 10 } };
      const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, y: 0, z: 0 },
        vehicle: null, flying: false, seat: null, swimming: !!over.swimming, time: 100 };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0 };
      const api = { campus: over.campus ?? 'ec', esc: x => x, panelOpen: !!over.panel,
        panelKind: null, rewardsOff: () => !!over.rewardsOff,
        gainXp: n => { rec.xp += n; }, spend: n => { if (state.cash < n) return false; state.cash -= n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn),
        zombie: { active: !!over.zombie }, missions: { active: false },
        life: { today: () => ({ weather: over.weather ?? 'clear' }) },
        muse: { hearShelf: () => { if (!state.muse.met) return false;
          state.muse.bond = Math.min(100, state.muse.bond + 2); rec.heard++; return true; },
          person: () => over.museNear ? { x: 2, z: 0, y: over.museY ?? 0 } : { x: 900, z: 900, y: 0 } } };
      let day = over.day ?? '2026-12-25'; let hour = over.hour ?? 7;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t, fn) => { if (t === 'keydown') rec.handlers.push(fn); };
      const scene = new THREE.Scene();
      const sh = shMod.createShelf({ scene,
        world: over.world ?? { roads: [], areas: [] },
        spatial: { groundAt: over.groundAt ?? (() => 0), solidAt: over.solidAt ?? (() => -1), collide() {}, addSolid() {} },
        player, api, state, save() {}, say: t => rec.say.push(t),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} },
        dialogueBusy: () => !!over.dialogueBusy,
        getHour: () => over.hourRef?.v ?? over.hour ?? 11, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      return { sh, state, player, rec, api, scene, setDay: d => { day = d; } };
    };
    const beside = m => { m.player.pos.x = m.sh.at.x + 1.5; m.player.pos.z = m.sh.at.z; m.player.pos.y = m.sh.at.y; };
    const key = (m, code, over = {}) => { for (const fn of m.rec.handlers)
      fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false,
        target: { tagName: 'BODY' }, ...over }); };

    { const m = mk(); const r = mk({ campus: 'rr' });
      const a = shMod.bookFor('2026-12-25'), b = shMod.bookFor('2026-12-26');
      ok('shelf: shelf on both campuses, day-seeded featured book, diary (run 102)',
        !!m.sh.at && !!r.sh.at && a.title !== b.title &&
        shMod.bookFor('2026-12-25').title === a.title && /shelf/i.test(m.sh.diaryHtml()),
        `ec ${!!m.sh.at} rr ${!!r.sh.at} ${a.title}/${b.title}`); }

    { const m = mk({ museNear: true }); beside(m);
      const opened = m.sh.interact();
      key(m, 'Digit1', { repeat: true }); // held key must not take
      const held = m.state.shelf.taken;
      key(m, 'Digit2'); // nothing to leave yet: refused, panel stays, no count
      const noLeave = [m.state.shelf.left, m.api.panelKind];
      key(m, 'Digit1'); // take today's book home
      const took = [m.state.shelf.taken, m.state.shelf.holding, m.rec.xp];
      m.sh.cd = 0; beside(m); m.sh.interact(); key(m, 'Digit1'); // no double take
      const retook = m.state.shelf.taken;
      key(m, 'Digit2'); // same-day leave of the book just taken: refused (read it first)
      const sameDay = [m.state.shelf.left, m.state.shelf.holding];
      key(m, 'Digit3'); // read the first page standing there
      const read = m.state.shelf.read;
      m.setDay('2026-12-26'); m.sh.cd = 0; beside(m); m.sh.interact();
      key(m, 'Digit2'); // leave yesterday's book for the next reader, Muse beside
      const leftBook = m.scene.getObjectByName('shelf-your-book');
      const left = [m.state.shelf.left, m.state.shelf.holding, m.rec.heard, !!leftBook?.visible];
      ok('shelf: take/leave/read once a day, holding persists, Muse bond (run 102)',
        opened && held === 0 && noLeave[0] === 0 && noLeave[1] === 'shelf' &&
        took[0] === 1 && took[1] === shMod.bookFor('2026-12-25').title && took[2] > 0 &&
        retook === 1 && sameDay[0] === 0 && sameDay[1] === took[1] && read === 1 &&
        left[0] === 1 && left[1] === '' && left[2] === 1 && left[3],
        `held ${held} noLeave ${noLeave} took ${took} sameDay ${sameDay} read ${read} left ${left}`); }

    { const night = mk({ hour: 23 }); beside(night);
      const dawn = mk({ hour: 5 }); beside(dawn);
      const drizzle = mk({ weather: 'drizzle' }); beside(drizzle);
      const out = mk({ zombie: true }); beside(out);
      const eve = mk({ hour: 20.5 }); beside(eve);
      ok('shelf: daylight hours, roofed in drizzle, gone in outbreak (run 102)',
        night.sh.nearest() === null && dawn.sh.nearest() === null &&
        !!drizzle.sh.nearest() && out.sh.nearest() === null && !!eve.sh.nearest(), ''); }

    { const m = mk({ rewardsOff: true }); beside(m);
      m.sh.interact(); key(m, 'Digit1');
      const off = [m.state.shelf.taken, m.state.shelf.holding];
      m.api.rewardsOff = () => false;
      m.sh.cd = 0; beside(m); m.sh.interact(); key(m, 'Digit1');
      ok('shelf: rewards paused takes nothing, day unspent (run 102)',
        off[0] === 0 && off[1] === '' && m.state.shelf.taken === 1,
        `off ${off} then ${m.state.shelf.taken}`); }

    { const m = mk({ panel: true }); beside(m);
      const p = m.sh.nearest(); m.api.panelOpen = false; m.player.swimming = true;
      const s = m.sh.nearest(); m.player.swimming = false;
      let crashed = false;
      try { m.sh.act(undefined); m.sh.act('sh-junk'); m.sh.act(42); } catch { crashed = true; }
      beside(m); m.sh.interact(); key(m, 'Digit9'); // unlabelled digit inert
      const stillOpen = m.api.panelKind === 'shelf';
      m.state.shelf = { taken: 9, left: 9, read: 9, lastTake: '', lastLeave: '',
        lastRead: '', holding: '', holdingDay: '' };
      m.sh.update(0.1, 'play');
      ok('shelf: yields F in panel/swim, junk safe, load-slot closes panel (run 102)',
        p === null && s === null && !crashed && stillOpen && m.api.panelKind === null,
        `kind ${m.api.panelKind}`); }

    { const bad = shMod.sanitizeShelf({ taken: -3, left: 1e9, read: 'x',
        lastTake: 42, lastLeave: 'junk', lastRead: '2026-12-25',
        holding: 'Not A Real Shelf Book', holdingDay: 'junk' });
      const good = shMod.sanitizeShelf({ holding: shMod.BOOKS[0].title, holdingDay: '2026-12-24' });
      ok('shelf: sanitize caps counters, holding must be a shelf book (run 102)',
        bad.taken === 0 && bad.left <= 99999 && bad.read === 0 &&
        bad.lastTake === '' && bad.lastLeave === '' && bad.lastRead === '2026-12-25' &&
        bad.holding === '' && bad.holdingDay === '' &&
        good.holding === shMod.BOOKS[0].title && good.holdingDay === '2026-12-24',
        JSON.stringify(bad)); }

    { const m = mk(); beside(m); m.sh.interact(); key(m, 'Digit1'); // took it
      m.sh.cd = 0; beside(m);
      const p1 = m.sh.promptText();
      ok('shelf: prompt honest while holding today\'s book (run 102)',
        /holding/i.test(p1) && p1.includes(shMod.bookFor('2026-12-25').title),
        `p1 "${p1}"`); }

    { const m = mk(); // on a roof above the shelf: no announcement through it
      m.player.pos.x = m.sh.at.x + 12; m.player.pos.z = m.sh.at.z; m.player.pos.y = m.sh.at.y + 9;
      m.sh.update(0.1, 'play');
      const roofSays = m.rec.say.length;
      m.player.pos.y = m.sh.at.y; m.sh.update(0.1, 'play');
      ok('shelf: first sighting respects height (run 102)',
        roofSays === 0 && m.rec.say.length === 1, `roof ${roofSays} ground ${m.rec.say.length}`); }

    { const m = mk({ shelf: { taken: 3, left: 2, read: 1,
        lastTake: '2026-12-26', lastLeave: '2026-12-27', lastRead: '2026-12-26',
        holding: '', holdingDay: '' } });
      beside(m); m.sh.update(0.1, 'play');
      const spentToday = m.sh.nearest() === null;
      m.setDay('2026-12-26'); m.sh.cd = 0; beside(m);
      ok('shelf: future-dated days clamp, no refarm (run 102)',
        spentToday && m.state.shelf.lastTake === '2026-12-25' &&
        m.state.shelf.lastLeave === '2026-12-25',
        `spent ${spentToday} ${JSON.stringify(m.state.shelf)}`); }


    { const m = mk({ shelf: { taken: 1, left: 0, read: 0, lastTake: '2026-12-24',
        lastLeave: '', lastRead: '', holding: shMod.BOOKS[0].title, holdingDay: '2026-12-24' } });
      beside(m); m.sh.interact(); key(m, 'Digit1'); // holding yesterday's: take refused
      const refused = [m.state.shelf.taken, m.state.shelf.holding, m.api.panelKind];
      key(m, 'Digit2'); // leave it first
      m.sh.cd = 0; beside(m); m.sh.interact(); key(m, 'Digit1'); // now take today's
      ok('shelf: no take while holding an unreturned book (run 102)',
        refused[0] === 1 && refused[1] === shMod.BOOKS[0].title && refused[2] === 'shelf' &&
        m.state.shelf.left === 1 && m.state.shelf.taken === 2 &&
        m.state.shelf.holding === shMod.bookFor('2026-12-25').title,
        `refused ${refused} then left ${m.state.shelf.left} taken ${m.state.shelf.taken}`); }

    { const road = { kind: 'residential', w: 6, pts: [[0.4, -100], [0.4, 100]] };
      const m = mk({ world: { roads: [road], areas: [] } });
      const edgeClear = m.sh.at ? (m.sh.at.x - 1.0 - 0.4) - 3 : -99;
      ok('shelf: whole footprint clears the carriageway (run 102)',
        !!m.sh.at && edgeClear >= -0.01, `at ${m.sh.at?.x},${m.sh.at?.z} edgeClear ${edgeClear.toFixed(2)}`); }

    // Run 103 interplay hunt.
    { const todayBook = shMod.bookFor('2026-12-25');
      const other = shMod.BOOKS.find(b => b.spine !== todayBook.spine);
      const m = mk({ shelf: { taken: 1, left: 0, read: 0, lastTake: '2026-12-24',
        lastLeave: '', lastRead: '', holding: other.title, holdingDay: '2026-12-24' } });
      beside(m); m.sh.interact(); key(m, 'Digit2'); // leave yesterday's book
      const yb = m.scene.getObjectByName('shelf-your-book');
      ok('shelf: returned book stands in its own spine colour (run 103)',
        !!yb?.visible && yb.material.color.getHexString() === other.spine.slice(1) &&
        m.state.shelf.lastLeft === other.title,
        `colour #${yb?.material.color.getHexString()} want ${other.spine} lastLeft ${m.state.shelf.lastLeft}`); }

    { const m = mk(); beside(m); m.sh.interact(); // panel names the 25th's book
      m.setDay('2026-12-26'); key(m, 'Digit1'); // real midnight under an open panel
      ok('shelf: panel across midnight takes nothing it never named (run 103)',
        m.state.shelf.taken === 0 && m.state.shelf.holding === '' &&
        m.api.panelKind === null,
        `taken ${m.state.shelf.taken} holding ${m.state.shelf.holding} kind ${m.api.panelKind}`); }

    { const spentM = mk({ shelf: { taken: 1, left: 0, read: 1,
        lastTake: '2026-12-25', lastLeave: '', lastRead: '2026-12-25',
        holding: shMod.bookFor('2026-12-25').title, holdingDay: '2026-12-25' } });
      spentM.player.pos.x = spentM.sh.at.x + 12; spentM.player.pos.z = spentM.sh.at.z;
      spentM.player.pos.y = spentM.sh.at.y; spentM.sh.update(0.1, 'play');
      const held = shMod.BOOKS[0];
      const leaveM = mk({ shelf: { taken: 1, left: 0, read: 0,
        lastTake: '2026-12-24', lastLeave: '', lastRead: '',
        holding: held.title, holdingDay: '2026-12-24' } });
      leaveM.player.pos.x = leaveM.sh.at.x + 12; leaveM.player.pos.z = leaveM.sh.at.z;
      leaveM.player.pos.y = leaveM.sh.at.y; leaveM.sh.update(0.1, 'play');
      ok('shelf: first-sighting line honest when spent / holding (run 103)',
        spentM.rec.say.length === 0 && leaveM.rec.say.length === 1 &&
        leaveM.rec.say[0].includes(held.title) && !/take it home/i.test(leaveM.rec.say[0]),
        `spent ${JSON.stringify(spentM.rec.say)} holding ${JSON.stringify(leaveM.rec.say)}`); }

    { const todayBook = shMod.bookFor('2026-12-25');
      const m = mk({ shelf: { taken: 5, left: 4, read: 0, lastTake: '2026-12-11',
        lastLeave: '', lastRead: '', holding: todayBook.title, holdingDay: '2026-12-11' } });
      beside(m); m.sh.update(0.1, 'play');
      const featWhileHeld = m.scene.getObjectByName('shelf-featured')?.visible;
      m.sh.interact(); key(m, 'Digit2'); // return the very copy face-out today
      m.sh.cd = 0; beside(m); m.sh.interact(); key(m, 'Digit1'); // re-take it same day?
      const feat = m.scene.getObjectByName('shelf-featured');
      const yb = m.scene.getObjectByName('shelf-your-book');
      ok('shelf: 14-day cycle copy cannot be re-taken the day it returns (run 103)',
        featWhileHeld === false && m.state.shelf.left === 5 &&
        m.state.shelf.taken === 5 && m.state.shelf.holding === '' &&
        feat?.visible === false && !!yb?.visible,
        `featHeld ${featWhileHeld} taken ${m.state.shelf.taken} holding ${m.state.shelf.holding} feat ${feat?.visible} yb ${yb?.visible}`); }

    { const m = mk({ shelf: { taken: 2, left: 1, read: 0, lastTake: '2026-12-24',
        lastLeave: '2026-12-25', lastRead: '', holding: '', holdingDay: '',
        lastLeft: shMod.BOOKS[0].title } });
      beside(m);
      const p = m.sh.promptText();
      ok('shelf: prompt still offers today after a return (run 103)',
        !!m.sh.nearest() && p.includes(shMod.bookFor('2026-12-25').title),
        `prompt "${p}"`); }

    { const bad = shMod.sanitizeShelf({ lastLeft: 'Not A Real Shelf Book' });
      const good = shMod.sanitizeShelf({ lastLeft: shMod.BOOKS[1].title });
      ok('shelf: sanitize keeps only a real lastLeft title (run 103)',
        bad.lastLeft === '' && good.lastLeft === shMod.BOOKS[1].title,
        `${bad.lastLeft} / ${good.lastLeft}`); }
  }
}



// Run 104: the Lost & Found box — take today's lost thing to its owner.
{
  let lfMod = null;
  try { lfMod = await import('../src/lost.js'); } catch { /* pre-feature */ }
  if (!lfMod?.createLost) {
    ok('lost module exists (run 104)', false, 'src/lost.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { Security: { x: 0, z: 0 }, 'Campus Entrance': { x: 0, z: 0 },
        Plaza: { x: 60, z: 0 }, 'PES Lawn': { x: 60, z: 0 },
        'PESU Library': { x: 60, z: 40 }, 'Golden Jubilee Block': { x: 60, z: 40 },
        'Pixel Park': { x: -60, z: 40 }, 'Student Lounge': { x: -60, z: 40 },
        'Mini Canteen': { x: -60, z: -40 }, 'PES Food Court': { x: -60, z: -40 },
        'Open-Air Theatre': { x: 0, z: 80 }, 'Basketball Court': { x: 0, z: -80 } };
      const state = { cash: 500,
        lost: over.lost ?? { taken: 0, returned: 0, left: 0, read: 0,
          lastTake: '', lastReturn: '', lastLeave: '', lastRead: '',
          holding: '', holdingDay: '' },
        muse: { met: over.met ?? 1, bond: 10 } };
      const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, y: 0, z: 0 },
        vehicle: null, flying: false, seat: null, swimming: !!over.swimming, time: 100 };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0 };
      const api = { campus: over.campus ?? 'ec', esc: x => x, panelOpen: !!over.panel,
        panelKind: null, rewardsOff: () => !!over.rewardsOff,
        gainXp: n => { rec.xp += n; },
        onPanelClose: fn => rec.closeHooks.push(fn),
        zombie: { active: !!over.zombie }, missions: { active: false },
        muse: { hearLost: () => { if (!state.muse.met) return false;
          state.muse.bond = Math.min(100, state.muse.bond + 2); rec.heard++; return true; },
          person: () => over.museNear ? { x: player.pos.x + 2, z: player.pos.z, y: 0 }
            : { x: 900, z: 900, y: 0 } } };
      let day = over.day ?? '2026-12-25'; let hour = over.hour ?? 7;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t, fn) => { if (t === 'keydown') rec.handlers.push(fn); };
      const scene = new THREE.Scene();
      const lf = lfMod.createLost({ scene,
        world: over.world ?? { roads: [], areas: [] },
        spatial: { groundAt: over.groundAt ?? (() => 0), solidAt: over.solidAt ?? (() => -1), collide() {}, addSolid() {} },
        player, api, state, save() {}, say: t => rec.say.push(t),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} },
        dialogueBusy: () => !!over.dialogueBusy,
        getHour: () => over.hourRef?.v ?? over.hour ?? 11, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      return { lf, state, player, rec, api, scene, setDay: d => { day = d; } };
    };
    const beside = (m, at) => { m.player.pos.x = at.x + 1.5; m.player.pos.z = at.z; m.player.pos.y = at.y; };
    const key = (m, code, over = {}) => { for (const fn of m.rec.handlers)
      fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false,
        target: { tagName: 'BODY' }, ...over }); };

    { const m = mk(); const r = mk({ campus: 'rr' });
      const a = lfMod.itemFor('2026-12-25'), b = lfMod.itemFor('2026-12-26');
      ok('lost: box on both campuses, day-seeded thing+owner, diary (run 104)',
        !!m.lf.at && !!r.lf.at && a.thing !== b.thing && !!a.owner &&
        lfMod.itemFor('2026-12-25').thing === a.thing && /lost/i.test(m.lf.diaryHtml()),
        `ec ${!!m.lf.at} rr ${!!r.lf.at} ${a.thing}/${b.thing}`); }

    { const m = mk({ museNear: true }); beside(m, m.lf.at);
      const item = lfMod.itemFor('2026-12-25');
      const opened = m.lf.interact();
      key(m, 'Digit1', { repeat: true }); // held key must not take
      const held = m.state.lost.taken;
      key(m, 'Digit1'); // take today's lost thing
      const took = [m.state.lost.taken, m.state.lost.holding];
      const owner = m.lf.ownerAt();
      const figure = m.scene.getObjectByName('lost-owner');
      const figVis = !!figure?.visible; // capture while carrying; after return she is gone
      m.lf.cd = 0; beside(m, m.lf.at); m.lf.interact(); key(m, 'Digit1'); // no second take while holding
      const retook = m.state.lost.taken;
      key(m, 'Digit2'); // leave something found
      const left = m.state.lost.left;
      m.lf.cd = 0; beside(m, m.lf.at); m.lf.interact(); key(m, 'Digit3'); // read register
      const read = m.state.lost.read;
      m.lf.cd = 0; beside(m, owner); const promptOwner = m.lf.promptText();
      const openedOwner = m.lf.interact(); key(m, 'Digit1'); // hand it back
      const back = [m.state.lost.returned, m.state.lost.holding, m.rec.xp, m.rec.heard];
      m.lf.cd = 0; beside(m, m.lf.at);
      const spentYields = m.lf.nearest() === null;
      ok('lost: take/carry/return + leave/read once a day, spent yields, Muse bond (run 104)',
        opened && held === 0 && took[0] === 1 && took[1] === item.thing &&
        !!owner && figVis && retook === 1 && left === 1 && read === 1 &&
        /return|give|hand/i.test(promptOwner) && openedOwner &&
        back[0] === 1 && back[1] === '' && back[2] > 0 && back[3] === 1 && spentYields,
        `took ${took} owner ${!!owner} fig ${figVis} retook ${retook} left ${left} read ${read} back ${back} spent ${spentYields}`); }

    { const m = mk({ hour: 22 }); beside(m, m.lf.at);
      const night = m.lf.nearest() === null;
      const z = mk({ zombie: true }); beside(z, z.lf.at);
      const outbreak = z.lf.nearest() === null;
      ok('lost: box keeps daylight hours, gone in outbreak (run 104)',
        night && outbreak, `night ${night} outbreak ${outbreak}`); }

    { const m = mk({ rewardsOff: true }); beside(m, m.lf.at);
      m.lf.interact(); key(m, 'Digit1');
      const off = [m.state.lost.taken, m.state.lost.holding];
      m.api.rewardsOff = () => false; key(m, 'Digit1');
      ok('lost: rewards paused takes nothing, day unspent (run 104)',
        off[0] === 0 && off[1] === '' && m.state.lost.taken === 1,
        `off ${off} then ${m.state.lost.taken}`); }

    { const m = mk(); beside(m, m.lf.at); m.lf.interact();
      key(m, 'Digit4'); key(m, 'Digit9'); // unlabelled digits do nothing
      const stillOpen = m.api.panelKind === 'lost';
      m.state.lost = { taken: 9, returned: 9, left: 9, read: 9,
        lastTake: '', lastReturn: '', lastLeave: '', lastRead: '', holding: '', holdingDay: '' };
      m.lf.update(0.1, 'play'); // load-slot: old panel closes
      const swim = mk({ swimming: true }); beside(swim, swim.lf.at);
      ok('lost: yields F in swim, junk digits safe, load-slot closes panel (run 104)',
        stillOpen && m.api.panelKind === null && swim.lf.nearest() === null,
        `open ${stillOpen} kind ${m.api.panelKind}`); }

    { const s = lfMod.sanitizeLost({ taken: 1e9, returned: -3, left: 'x', read: 2.9,
        lastTake: 'junk', holding: 'not a lost thing', holdingDay: '2026-12-25' });
      ok('lost: sanitize caps counters, holding must be a lost thing (run 104)',
        s.taken === 99999 && s.returned === 0 && s.left === 0 && s.read === 2 &&
        s.lastTake === '' && s.holding === '' && s.holdingDay === '',
        JSON.stringify(s)); }

    { const m = mk({ lost: { taken: 3, returned: 2, left: 1, read: 1,
        lastTake: '2027-01-01', lastReturn: '2027-01-01', lastLeave: '2027-01-01',
        lastRead: '2027-01-01', holding: '', holdingDay: '' } });
      beside(m, m.lf.at);
      const spentToday = m.lf.nearest() === null;
      m.setDay('2026-12-26'); m.lf.cd = 0; beside(m, m.lf.at);
      ok('lost: future-dated days clamp, no refarm (run 104)',
        spentToday && m.state.lost.lastTake === '2026-12-25' &&
        m.state.lost.lastLeave === '2026-12-25' && !!m.lf.nearest(),
        `spent ${spentToday} ${JSON.stringify(m.state.lost)}`); }

    { const m = mk(); beside(m, m.lf.at); m.lf.interact();
      m.setDay('2026-12-26'); // midnight under open panel
      key(m, 'Digit1');
      ok('lost: panel open across midnight lands nothing (run 104)',
        m.state.lost.taken === 0 && m.api.panelKind === null,
        `taken ${m.state.lost.taken} kind ${m.api.panelKind}`); }

    { const m = mk(); beside(m, m.lf.at); m.lf.interact(); key(m, 'Digit1');
      const item = lfMod.itemFor('2026-12-25');
      m.setDay('2026-12-26'); m.lf.cd = 0; // owner still waits tomorrow
      const owner = m.lf.ownerAt();
      beside(m, owner); m.lf.interact(); key(m, 'Digit1');
      ok('lost: holding persists overnight, owner still waits (run 104)',
        m.state.lost.returned === 1 && m.state.lost.holding === '' &&
        !!owner && /./.test(item.owner),
        `returned ${m.state.lost.returned}`); }

    // Run 105 interplay: diary/night-owner/same-cycle re-take seams.
    { const item = lfMod.itemFor('2026-12-25');
      const m = mk({ lost: { taken: 1, returned: 0, left: 0, read: 0,
        lastTake: '2026-12-25', lastReturn: '', lastLeave: '', lastRead: '',
        holding: item.thing, holdingDay: '2026-12-25' } });
      const diary = m.lf.diaryHtml();
      ok('lost: diary names a first carry in progress (run 105)',
        diary.includes(item.thing) && diary.includes(item.owner) &&
        /carrying/i.test(diary), diary.slice(0, 160)); }

    { const item = lfMod.itemFor('2026-12-25');
      const hourRef = { v: 11 };
      const m = mk({ hourRef, lost: { taken: 1, returned: 0, left: 0, read: 0,
        lastTake: '2026-12-25', lastReturn: '', lastLeave: '', lastRead: '',
        holding: item.thing, holdingDay: '2026-12-25' } });
      const owner = m.lf.ownerAt();
      m.lf.update(0.1, 'play');
      const fig = m.scene.getObjectByName('lost-owner');
      const dayVis = !!fig?.visible;
      hourRef.v = 23; m.lf.update(0.1, 'play'); // owner goes home at night
      const nightVis = !!fig?.visible;
      beside(m, owner); m.player.pos.y = owner.y + 10; // prompt is height-honest
      const highPrompt = m.lf.promptText();
      ok('lost: owner figure keeps hours, prompt height-honest (run 105)',
        dayVis && !nightVis && !highPrompt.startsWith(item.owner),
        `day ${dayVis} night ${nightVis} prompt ${highPrompt}`); }

    { const item = lfMod.itemFor('2026-12-25');
      // Held since the same slot 14 days ago: today's box holds the
      // same-named thing. Returning it today must not let you take
      // and return it again today.
      const heldOld = () => ({ taken: 1, returned: 0, left: 0, read: 0,
        lastTake: '2026-12-11', lastReturn: '', lastLeave: '', lastRead: '',
        holding: item.thing, holdingDay: '2026-12-11' });
      const m = mk({ lost: heldOld() });
      beside(m, m.lf.ownerAt()); m.lf.interact(); key(m, 'Digit1'); // return
      const returned = m.state.lost.returned;
      m.lf.cd = 0; beside(m, m.lf.at); m.lf.interact(); key(m, 'Digit1'); // re-take?
      const retook = [m.state.lost.taken, m.state.lost.holding];
      const prompt = m.lf.promptText();
      const s = lfMod.sanitizeLost({ returnedThing: 'not a lost thing' });
      const s2 = lfMod.sanitizeLost({ returnedThing: item.thing });
      ok('lost: same-cycle return cannot be re-taken same day (run 105)',
        returned === 1 && retook[0] === 1 && retook[1] === '' &&
        /home/i.test(prompt) && s.returnedThing === '' &&
        s2.returnedThing === item.thing,
        `returned ${returned} retook ${retook} prompt ${prompt}`); }

    { const item = lfMod.itemFor('2026-12-25');
      const m = mk({ lost: { taken: 1, returned: 0, left: 0, read: 0,
        lastTake: '2026-12-11', lastReturn: '', lastLeave: '', lastRead: '',
        holding: item.thing, holdingDay: '2026-12-11' } });
      beside(m, m.lf.at); m.lf.interact(); key(m, 'Digit2'); // leave
      m.lf.cd = 0; beside(m, m.lf.at); m.lf.interact(); key(m, 'Digit3'); // read
      m.lf.cd = 0; beside(m, m.lf.ownerAt()); m.lf.interact(); key(m, 'Digit1'); // return
      m.lf.cd = 0; beside(m, m.lf.at);
      const spentYields = m.lf.nearest() === null; // take slot spent by the return
      ok('lost: spent day yields F after same-cycle return (run 105)',
        spentYields && m.state.lost.returned === 1,
        `spent ${spentYields} ${JSON.stringify(m.state.lost)}`); }
  }
}

// Run 106: the Mess Garden — seeds planted today are harvested days later.
{
  let gdMod = null;
  try { gdMod = await import('../src/garden.js'); } catch { /* pre-feature */ }
  if (!gdMod?.createGarden) {
    ok('garden module exists (run 106)', false, 'src/garden.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { 'Vakula Canteen': { x: 0, z: 0 }, 'PES Food Court': { x: 0, z: 0 },
        Plaza: { x: 60, z: 0 }, 'PES Lawn': { x: 60, z: 0 } };
      const state = { cash: 500,
        garden: over.garden ?? { planted: 0, waters: 0, harvests: 0,
          lastPlant: '', lastWater: '', lastHarvest: '', beds: [null, null, null, null] },
        muse: { met: over.met ?? 1, bond: 10 } };
      const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, y: 0, z: 0 },
        vehicle: null, flying: false, seat: null, swimming: !!over.swimming, time: 100 };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, solids: [] };
      const api = { campus: over.campus ?? 'ec', esc: x => x, panelOpen: !!over.panel,
        panelKind: null, rewardsOff: () => !!over.rewardsOff,
        gainXp: n => { rec.xp += n; },
        onPanelClose: fn => rec.closeHooks.push(fn),
        zombie: { active: !!over.zombie }, missions: { active: false },
        muse: { hearGarden: () => { if (!state.muse.met) return false;
          state.muse.bond = Math.min(100, state.muse.bond + 2); rec.heard++; return true; },
          person: () => over.museNear ? { x: player.pos.x + 2, z: player.pos.z, y: 0 }
            : { x: 900, z: 900, y: 0 } } };
      let day = over.day ?? '2026-12-25'; let hour = over.hour ?? 7;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t, fn) => { if (t === 'keydown') rec.handlers.push(fn); };
      const scene = new THREE.Scene();
      const gd = gdMod.createGarden({ scene,
        world: over.world ?? { roads: [], areas: [] },
        spatial: { groundAt: over.groundAt ?? (() => 0), solidAt: over.solidAt ?? (() => -1), collide() {}, addSolid: (...a) => rec.solids.push(a) },
        player, api, state, save() {}, say: t => rec.say.push(t),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} },
        dialogueBusy: () => !!over.dialogueBusy,
        getHour: () => over.hourRef?.v ?? over.hour ?? 11, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      return { gd, state, player, rec, api, scene, setDay: d => { day = d; } };
    };
    const beside = (m, at) => { m.player.pos.x = at.x + 1.5; m.player.pos.z = at.z; m.player.pos.y = at.y; };
    const key = (m, code, over = {}) => { for (const fn of m.rec.handlers)
      fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false,
        target: { tagName: 'BODY' }, ...over }); };

    { const m = mk(); const r = mk({ campus: 'rr' });
      const a = gdMod.seedFor('2026-12-25'), b = gdMod.seedFor('2026-12-26');
      ok('garden: beds on both campuses, day-seeded seed, diary (run 106)',
        !!m.gd.at && !!r.gd.at && a.crop !== b.crop &&
        gdMod.seedFor('2026-12-25').crop === a.crop && /garden/i.test(m.gd.diaryHtml()),
        `ec ${!!m.gd.at} rr ${!!r.gd.at} ${a.crop}/${b.crop}`); }

    { const m = mk({ museNear: true }); beside(m, m.gd.at);
      const seed = gdMod.seedFor('2026-12-25');
      const opened = m.gd.interact();
      key(m, 'Digit1', { repeat: true }); // held key must not plant
      const held = m.state.garden.planted;
      key(m, 'Digit1'); // plant today's seed
      const planted = [m.state.garden.planted, m.state.garden.beds[0]?.crop];
      m.gd.cd = 0; beside(m, m.gd.at); m.gd.interact(); key(m, 'Digit1'); // one planting a day
      const replanted = m.state.garden.planted;
      key(m, 'Digit2'); // water the beds
      const watered = [m.state.garden.waters, m.state.garden.beds[0]?.waters];
      m.gd.cd = 0; beside(m, m.gd.at); m.gd.interact(); key(m, 'Digit3'); // nothing ready yet
      const early = m.state.garden.harvests;
      const spentYields = (() => { m.gd.cd = 0; beside(m, m.gd.at);
        return m.gd.nearest() === null; })();
      m.setDay('2026-12-29'); m.gd.cd = 0; beside(m, m.gd.at);
      const prompt = m.gd.promptText();
      const sprout = m.scene.getObjectByName('garden-bed-0');
      const readyVis = !!sprout?.visible;
      m.gd.interact(); key(m, 'Digit3'); // harvest
      const back = [m.state.garden.harvests, m.state.garden.beds[0], m.rec.xp, m.rec.heard, m.state.cash];
      ok('garden: plant/water once a day, grows over days, harvest pays + Muse bond (run 106)',
        opened && held === 0 && planted[0] === 1 && planted[1] === seed.crop &&
        replanted === 1 && watered[0] === 1 && watered[1] === 1 && early === 0 &&
        spentYields && /harvest|ready/i.test(prompt) && readyVis &&
        back[0] === 1 && back[1] === null && back[2] > 0 && back[3] === 1 && back[4] > 500,
        `planted ${planted} watered ${watered} early ${early} spent ${spentYields} prompt ${prompt} back ${back}`); }

    { const m = mk({ hour: 23 }); beside(m, m.gd.at);
      const night = m.gd.nearest() === null;
      const z = mk({ zombie: true }); beside(z, z.gd.at);
      const outbreak = z.gd.nearest() === null;
      const swim = mk({ swimming: true }); beside(swim, swim.gd.at);
      ok('garden: keeps daylight hours, gone in outbreak/swim (run 106)',
        night && outbreak && swim.gd.nearest() === null,
        `night ${night} outbreak ${outbreak}`); }

    { const m = mk({ rewardsOff: true }); beside(m, m.gd.at);
      m.gd.interact(); key(m, 'Digit1');
      const off = m.state.garden.planted;
      m.api.rewardsOff = () => false; key(m, 'Digit1');
      ok('garden: rewards paused plants nothing, day unspent (run 106)',
        off === 0 && m.state.garden.planted === 1,
        `off ${off} then ${m.state.garden.planted}`); }

    { const m = mk(); beside(m, m.gd.at); m.gd.interact();
      key(m, 'Digit4'); key(m, 'Digit9'); // unlabelled digits do nothing
      const stillOpen = m.api.panelKind === 'garden';
      m.state.garden = { planted: 9, waters: 9, harvests: 9, lastPlant: '',
        lastWater: '', lastHarvest: '', beds: [null, null, null, null] };
      m.gd.update(0.1, 'play'); // load-slot: old panel closes
      ok('garden: junk digits safe, load-slot closes panel (run 106)',
        stillOpen && m.api.panelKind === null,
        `open ${stillOpen} kind ${m.api.panelKind}`); }

    { const s = gdMod.sanitizeGarden({ planted: 1e9, waters: -3, harvests: 2.9,
        lastPlant: 'junk', beds: [{ crop: 'not a crop', day: '2026-12-25', waters: 1 },
          { crop: gdMod.CROPS[0].crop, day: 'junk', waters: 99 }, 'x', null, null] });
      ok('garden: sanitize caps counters, beds must be real crops (run 106)',
        s.planted === 99999 && s.waters === 0 && s.harvests === 2 &&
        s.lastPlant === '' && s.beds.length === 4 && s.beds[0] === null &&
        s.beds[1] === null && s.beds[2] === null,
        JSON.stringify(s)); }

    { const m = mk({ garden: { planted: 3, waters: 3, harvests: 0,
        lastPlant: '2027-01-01', lastWater: '2027-01-01', lastHarvest: '',
        beds: [{ crop: gdMod.CROPS[0].crop, day: '2026-12-25', waters: 0 }, null, null, null] } });
      beside(m, m.gd.at);
      const spentToday = m.gd.nearest() === null;
      m.setDay('2026-12-26'); m.gd.cd = 0; beside(m, m.gd.at);
      ok('garden: future-dated days clamp, no refarm (run 106)',
        spentToday && m.state.garden.lastPlant === '2026-12-25' &&
        m.state.garden.lastWater === '2026-12-25' && !!m.gd.nearest(),
        `spent ${spentToday} ${JSON.stringify(m.state.garden)}`); }

    { const m = mk(); beside(m, m.gd.at); m.gd.interact();
      m.setDay('2026-12-26'); // midnight under open panel
      key(m, 'Digit1');
      ok('garden: panel open across midnight lands nothing (run 106)',
        m.state.garden.planted === 0 && m.api.panelKind === null,
        `planted ${m.state.garden.planted} kind ${m.api.panelKind}`); }

    { const crop = gdMod.CROPS[0].crop;
      const wet = mk({ garden: { planted: 1, waters: 2, harvests: 0, lastPlant: '',
        lastWater: '', lastHarvest: '',
        beds: [{ crop, day: '2026-12-22', waters: 2 }, null, null, null] } });
      const dry = mk({ garden: { planted: 1, waters: 0, harvests: 0, lastPlant: '',
        lastWater: '', lastHarvest: '',
        beds: [{ crop, day: '2026-12-22', waters: 0 }, null, null, null] } });
      const full = mk({ garden: { planted: 4, waters: 0, harvests: 0, lastPlant: '',
        lastWater: '2026-12-25', lastHarvest: '',
        beds: [0, 1, 2, 3].map(() => ({ crop, day: '2026-12-25', waters: 0 })) } });
      beside(full, full.gd.at); full.gd.interact(); key(full, 'Digit1');
      ok('garden: watering hurries growth, full beds refuse planting (run 106)',
        gdMod.stageOf(wet.state.garden.beds[0], '2026-12-25').ready &&
        !gdMod.stageOf(dry.state.garden.beds[0], '2026-12-25').ready &&
        full.state.garden.planted === 4,
        `wet ${JSON.stringify(gdMod.stageOf(wet.state.garden.beds[0], '2026-12-25'))} dry ${JSON.stringify(gdMod.stageOf(dry.state.garden.beds[0], '2026-12-25'))} full ${full.state.garden.planted}`); }

    // Run 107 interplay hunt probes.
    { const crop = gdMod.CROPS[0].crop;
      const capped = mk({ garden: { planted: 4, waters: 8, harvests: 0,
        lastPlant: '', lastWater: '', lastHarvest: '',
        beds: [0,1,2,3].map(() => ({ crop, day: '2026-12-24', waters: 2 })) } });
      beside(capped, capped.gd.at);
      const mixed = mk({ garden: { planted: 2, waters: 3, harvests: 0,
        lastPlant: '2026-12-25', lastWater: '', lastHarvest: '',
        beds: [{ crop, day: '2026-12-24', waters: 2 },
               { crop, day: '2026-12-24', waters: 1 }, null, null] } });
      beside(mixed, mixed.gd.at); mixed.gd.interact(); key(mixed, 'Digit2');
      ok('garden: capped beds are not thirsty, watering only helps beds it can hurry (run 107)',
        capped.gd.nearest() === null && !/thirsty/i.test(capped.gd.promptText()) &&
        mixed.state.garden.beds[0].waters === 2 && mixed.state.garden.beds[1].waters === 2,
        `capped nearest ${JSON.stringify(capped.gd.nearest())} prompt ${capped.gd.promptText()} mixed ${JSON.stringify(mixed.state.garden.beds.map(b => b?.waters))}`); }

    { const crop = gdMod.CROPS[0].crop;
      const m = mk({ garden: { planted: 1, waters: 0, harvests: 0,
        lastPlant: '', lastWater: '', lastHarvest: '',
        beds: [null, null, null, { crop, day: '2026-12-25', waters: 0 }] } });
      const bg = m.scene.getObjectByName('garden-bed-3');
      const xs = bg.children.map(c => bg.position.x + c.position.x * bg.scale.x);
      ok('garden: young crop mounds stay in their own bed (run 107)',
        xs.every(x => x > 1.7 && x < 3.4), `mound xs ${xs.map(x => x.toFixed(2))}`); }

    { const m = mk();
      const covered = (dx, dz) => m.rec.solids.some(([[x, z, r]]) =>
        Math.hypot(x - (m.gd.at.x + dx), z - (m.gd.at.z + dz)) < r);
      ok('garden: solids cover bed ends, sign and can — no walking through (run 107)',
        covered(-3.0, 0) && covered(3.0, 0) && covered(-3.1, 0.4) && covered(3.05, 0.45),
        `solids ${JSON.stringify(m.rec.solids)}`); }

    { const m = mk({ solidAt: x => x >= 9.0 ? 1 : -1 });
      ok('garden: placement clears the whole bed row, not just its centre (run 107)',
        !!m.gd.at && m.gd.at.x + 3.3 < 9.0 && m.gd.at.x - 3.3 > -30,
        `at ${JSON.stringify(m.gd.at)}`); }

    { const crop = gdMod.CROPS[0].crop;
      const m = mk({ garden: { planted: 0, waters: 0, harvests: 0,
        lastPlant: '', lastWater: '', lastHarvest: '',
        beds: [{ crop, day: '2026-12-24', waters: 0 }, null, null, null] } });
      ok('garden: diary names a growing bed even with zero counters (run 107)',
        m.gd.diaryHtml().includes(crop), m.gd.diaryHtml()); }

    { const m = mk(); beside(m, m.gd.at); m.gd.interact();
      m.player.pos.x += 40; // walked/teleported away under the open panel
      key(m, 'Digit1');
      const last = m.rec.say[m.rec.say.length - 1] ?? '';
      ok('garden: panel landing far away lands nothing, message stays honest (run 107)',
        m.state.garden.planted === 0 && m.api.panelKind === null &&
        !/daylight hours, and they just ended/i.test(last),
        `planted ${m.state.garden.planted} say ${last}`); }
  }
}

// Run 108: the Star Club — Muse's telescope, a constellation a month.
{
  let stMod = null;
  try { stMod = await import('../src/stars.js'); } catch { /* pre-feature */ }
  if (!stMod?.createStars) {
    ok('stars module exists (run 108)', false, 'src/stars.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 } };
      const state = { cash: 500, energy: 50,
        stars: over.stars ?? { identified: 0, sketches: 0, lastLook: '', lastSketch: '', log: [] },
        muse: { met: over.met ?? 1, bond: 10 } };
      const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, y: 0, z: 0 },
        vehicle: null, flying: false, seat: null, swimming: !!over.swimming, time: 100 };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, solids: [] };
      const api = { campus: over.campus ?? 'ec', esc: x => x, panelOpen: !!over.panel,
        panelKind: null, rewardsOff: () => !!over.rewardsOff,
        gainXp: n => { rec.xp += n; },
        onPanelClose: fn => rec.closeHooks.push(fn),
        zombie: { active: !!over.zombie }, missions: { active: false },
        life: { today: () => ({ weather: over.weather ?? 'clear' }) },
        muse: { hearStars: () => { if (!state.muse.met) return false;
          state.muse.bond = Math.min(100, state.muse.bond + 2); rec.heard++; return true; },
          person: () => over.museNear ? { x: player.pos.x + 2, z: player.pos.z, y: 0 }
            : { x: 900, z: 900, y: 0 } } };
      let day = over.day ?? '2026-12-25'; let hour = over.hour ?? 7;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t, fn) => { if (t === 'keydown') rec.handlers.push(fn); };
      const scene = new THREE.Scene();
      const st = stMod.createStars({ scene,
        world: over.world ?? { roads: [], areas: [] },
        spatial: { groundAt: over.groundAt ?? (() => 0), solidAt: over.solidAt ?? (() => -1), collide() {}, addSolid: (...a) => rec.solids.push(a) },
        player, api, state, save() {}, say: t => rec.say.push(t),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} },
        dialogueBusy: () => !!over.dialogueBusy,
        getHour: () => over.hourRef?.v ?? over.hour ?? 20.5, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      return { st, state, player, rec, api, scene, setDay: d => { day = d; } };
    };
    const beside = m => { m.player.pos.x = m.st.at.x + 1.5; m.player.pos.z = m.st.at.z; m.player.pos.y = m.st.at.y; };
    const key = (m, code, over = {}) => { for (const fn of m.rec.handlers)
      fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false,
        target: { tagName: 'BODY' }, ...over }); };
    { const m = mk({ hour: 20.5 }); beside(m);
      const wrong = ['barber', 'tailor', 'xerox', 'maggi', 'cobbler', 'puncture', 'tale'].filter(k => {
        m.api[k] = { nearest: () => ({ d: 0.4 }) }; const kept = m.st.nearest();
        m.api[k] = { nearest: () => ({ d: 3 }) }; const lost = !m.st.nearest();
        delete m.api[k]; return kept || lost; });
      ok('stars: a closer stall takes F from the telescope, a farther one does not', !wrong.length, `wrong for ${wrong.join(',')}`); }
    const rightDigit = day => 'Digit' + (stMod.skyFor(day).choices.indexOf(stMod.skyFor(day).name) + 1);
    const wrongDigit = day => 'Digit' + ((stMod.skyFor(day).choices.indexOf(stMod.skyFor(day).name) + 1) % 3 + 1);

    { const m = mk(); const r = mk({ campus: 'rr' });
      const dec = stMod.skyFor('2026-12-25'), jun = stMod.skyFor('2026-06-15');
      ok('stars: telescope on both campuses, monthly sky, diary (run 108)',
        !!m.st.at && !!r.st.at && dec.name !== jun.name && dec.choices.length === 3 &&
        dec.choices.includes(dec.name) && /star/i.test(m.st.diaryHtml()),
        `ec ${!!m.st.at} rr ${!!r.st.at} ${dec.name}/${jun.name} ${dec.choices}`); }

    { const m = mk({ museNear: true }); beside(m);
      const opened = m.st.interact();
      key(m, rightDigit('2026-12-25'), { repeat: true });
      const held = m.state.stars.identified;
      key(m, wrongDigit('2026-12-25'));
      const wrong = [m.state.stars.identified, m.api.panelKind];
      key(m, rightDigit('2026-12-25'));
      const named = [m.state.stars.identified, m.state.stars.log.length, m.rec.xp, m.rec.heard];
      m.st.cd = 0; beside(m); m.st.interact(); key(m, 'Digit4');
      const sketched = m.state.stars.sketches;
      m.st.cd = 0; beside(m);
      const spentYields = m.st.nearest() === null;
      ok('stars: wrong guess spends nothing, right one logs + Muse bond, sketch once, spent yields (run 108)',
        opened && held === 0 && wrong[0] === 0 && wrong[1] === 'stars' &&
        named[0] === 1 && named[1] === 1 && named[2] > 0 && named[3] === 1 &&
        sketched === 1 && spentYields,
        `held ${held} wrong ${wrong} named ${named} sketch ${sketched} spent ${spentYields}`); }

    { const day = mk({ hour: 11 }); beside(day);
      const z = mk({ zombie: true }); beside(z);
      const wet = mk({ weather: 'drizzle' }); beside(wet);
      const swim = mk({ swimming: true }); beside(swim);
      ok('stars: night hours only, clouded in drizzle, gone in outbreak/swim (run 108)',
        day.st.nearest() === null && z.st.nearest() === null &&
        wet.st.nearest() === null && swim.st.nearest() === null,
        `day ${!!day.st.nearest()} zombie ${!!z.st.nearest()} wet ${!!wet.st.nearest()}`); }

    { const m = mk({ rewardsOff: true }); beside(m); m.st.interact();
      key(m, rightDigit('2026-12-25'));
      const off = m.state.stars.identified;
      m.api.rewardsOff = () => false; key(m, rightDigit('2026-12-25'));
      ok('stars: rewards paused logs nothing, night unspent (run 108)',
        off === 0 && m.state.stars.identified === 1,
        `off ${off} then ${m.state.stars.identified}`); }

    { const m = mk(); beside(m); m.st.interact();
      key(m, 'Digit5'); key(m, 'Digit9');
      const stillOpen = m.api.panelKind === 'stars';
      m.state.stars = { identified: 9, sketches: 9, lastLook: '', lastSketch: '', log: [] };
      m.st.update(0.1, 'play');
      ok('stars: junk digits safe, load-slot closes panel (run 108)',
        stillOpen && m.api.panelKind === null,
        `open ${stillOpen} kind ${m.api.panelKind}`); }

    { const s = stMod.sanitizeStars({ identified: 1e9, sketches: -3,
        lastLook: 'junk', lastSketch: '2026-12-25',
        log: ['orion', 'not-a-sky', 'orion', 42, 'leo'] });
      ok('stars: sanitize caps counters, log holds real skies once (run 108)',
        s.identified === 99999 && s.sketches === 0 && s.lastLook === '' &&
        s.lastSketch === '2026-12-25' && s.log.length === 2,
        JSON.stringify(s)); }

    { const m = mk({ stars: { identified: 3, sketches: 3,
        lastLook: '2027-01-01', lastSketch: '2027-01-01', log: [] } });
      beside(m);
      const spentToday = m.st.nearest() === null;
      m.setDay('2026-12-26'); m.st.cd = 0; beside(m);
      ok('stars: future-dated nights clamp, no refarm (run 108)',
        spentToday && m.state.stars.lastLook === '2026-12-25' &&
        m.state.stars.lastSketch === '2026-12-25' && !!m.st.nearest(),
        `spent ${spentToday} ${JSON.stringify(m.state.stars)}`); }

    { const m = mk(); beside(m); m.st.interact();
      m.setDay('2026-12-26');
      key(m, rightDigit('2026-12-25'));
      ok('stars: panel open across midnight lands nothing (run 108)',
        m.state.stars.identified === 0 && m.api.panelKind === null,
        `identified ${m.state.stars.identified} kind ${m.api.panelKind}`); }

    // Run 109 interplay: diary spoiler, stale-panel act, silent
    // second wrong guess, board/lantern footprint + lantern solid.
    { const m = mk();
      const before = m.st.diaryHtml();
      m.state.stars.lastLook = '2026-12-25'; m.state.stars.log = ['orion'];
      const after = m.st.diaryHtml();
      ok('stars: diary does not name tonight\'s sky before it is logged (run 109)',
        !/Orion/.test(before) && /Orion/.test(after),
        `before names it ${/Orion/.test(before)} after ${/Orion/.test(after)}`); }

    { const m = mk(); beside(m);
      const right = 'st-' + stMod.skyFor('2026-12-25').choices
        .indexOf(stMod.skyFor('2026-12-25').name);
      m.st.act(right);
      const landed = m.state.stars.identified;
      m.api.panelKind = 'shop'; m.api.panelOpen = true;
      m.st.act('st-leave-panel');
      ok('stars: act with no stars panel open lands nothing, closes nothing (run 109)',
        landed === 0 && m.api.panelKind === 'shop',
        `landed ${landed} kind ${m.api.panelKind}`); }

    { const m = mk(); beside(m); m.st.interact();
      const sky = stMod.skyFor('2026-12-25');
      const wrongs = sky.choices.map((c, i) => i).filter(i => sky.choices[i] !== sky.name);
      key(m, 'Digit' + (wrongs[0] + 1));
      const said1 = m.rec.say.length;
      key(m, 'Digit' + (wrongs[1] + 1));
      ok('stars: every wrong guess answers, hint never throttled silent (run 109)',
        said1 > 0 && m.rec.say.length > said1 && m.api.panelKind === 'stars' &&
        m.state.stars.identified === 0,
        `say ${said1} -> ${m.rec.say.length} kind ${m.api.panelKind}`); }

    { const blocked = mk({ solidAt: (x, z) =>
        Math.hypot(x - 15.7, z - 10.5) < 0.4 ? 1 : -1 });
      const m = mk();
      const lanternSolid = m.rec.solids.some(([c]) =>
        Math.abs(c[0] - (m.st.at.x + 1.15)) < 0.01 &&
        Math.abs(c[1] - (m.st.at.z + 1.0)) < 0.01);
      ok('stars: board footprint clear-searched, lantern post solid (run 109)',
        !!blocked.st.at && !(blocked.st.at.x === 14 && blocked.st.at.z === 10) &&
        lanternSolid,
        `blocked spot ${blocked.st.at?.x},${blocked.st.at?.z} lanternSolid ${lanternSolid} solids ${m.rec.solids.length}`); }
  }
}



// Run 110: the Shaping Book — co-shape one small thing a day; tomorrow
// it is really there.
{
  let shMod = null;
  try { shMod = await import('../src/shaping.js'); } catch { /* pre-feature */ }
  if (!shMod?.createShaping) {
    ok('shaping module exists (run 110)', false, 'src/shaping.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 } };
      const state = { cash: 500, energy: 50,
        shaping: over.shaping ?? { shaped: 0, lastDay: '', pending: '', pendingDay: '', alive: '', aliveDay: '', seenAlive: '' },
        muse: { met: over.met ?? 1, bond: 10 } };
      const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, y: 0, z: 0 },
        vehicle: null, flying: false, seat: null, swimming: !!over.swimming, time: 100 };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, solids: [] };
      const api = { campus: over.campus ?? 'ec', esc: x => x, panelOpen: !!over.panel,
        panelKind: null, rewardsOff: () => !!over.rewardsOff,
        gainXp: n => { rec.xp += n; },
        onPanelClose: fn => rec.closeHooks.push(fn),
        zombie: { active: !!over.zombie }, missions: { active: false },
        life: { today: () => ({ weather: over.weather ?? 'clear' }) },
        muse: { hearShaping: () => { if (!state.muse.met) return false;
          state.muse.bond = Math.min(100, state.muse.bond + 2); rec.heard++; return true; },
          person: () => over.museNear ? { x: player.pos.x + 2, z: player.pos.z, y: 0 }
            : { x: 900, z: 900, y: 0 } } };
      let day = over.day ?? '2026-12-25'; let hour = over.hour ?? 7;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t, fn) => { if (t === 'keydown') rec.handlers.push(fn); };
      const scene = new THREE.Scene();
      const sh = shMod.createShaping({ scene,
        world: over.world ?? { roads: [], areas: [] },
        spatial: { groundAt: over.groundAt ?? (() => 0), solidAt: over.solidAt ?? (() => -1), collide() {}, addSolid: (...a) => rec.solids.push(a) },
        player, api, state, save() {}, say: t => rec.say.push(t),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} },
        dialogueBusy: () => !!over.dialogueBusy,
        getHour: () => over.hourRef?.v ?? over.hour ?? 11, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      return { sh, state, player, rec, api, scene, setDay: d => { day = d; } };
    };
    const beside = m => { m.player.pos.x = m.sh.at.x + 1.5; m.player.pos.z = m.sh.at.z; m.player.pos.y = m.sh.at.y; };
    const key = (m, code, over = {}) => { for (const fn of m.rec.handlers)
      fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false,
        target: { tagName: 'BODY' }, ...over }); };
    const vis = (m, id) => m.scene.getObjectByName('shaping-' + id)?.visible;

    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('shaping: book on both campuses, four shapings, diary (run 110)',
        !!m.sh.at && !!r.sh.at && shMod.SHAPINGS.length === 4 &&
        /shaping/i.test(m.sh.diaryHtml()),
        `ec ${!!m.sh.at} rr ${!!r.sh.at} n ${shMod.SHAPINGS.length}`); }

    { const m = mk({ museNear: true }); beside(m);
      const opened = m.sh.interact();
      key(m, 'Digit1', { repeat: true });
      const held = m.state.shaping.shaped;
      key(m, 'Digit1');
      const inked = { shaped: m.state.shaping.shaped, pending: m.state.shaping.pending,
        alive: m.state.shaping.alive, xp: m.rec.xp, heard: m.rec.heard,
        lanternsShown: vis(m, 'lanterns') };
      m.sh.cd = 0; beside(m);
      const spentYields = m.sh.nearest() === null;
      m.setDay('2026-12-26'); m.sh.cd = 0; beside(m); m.sh.update(0.1, 'play');
      const landed = { alive: m.state.shaping.alive, pending: m.state.shaping.pending,
        lanternsShown: vis(m, 'lanterns'), flowersShown: vis(m, 'flowers'),
        canShapeAgain: !!m.sh.nearest() };
      ok('shaping: ink today, real tomorrow, visible, spent yields, Muse bond (run 110)',
        opened && held === 0 && inked.shaped === 1 && inked.pending === 'lanterns' &&
        inked.alive === '' && inked.xp > 0 && inked.heard === 1 &&
        inked.lanternsShown === false && spentYields &&
        landed.alive === 'lanterns' && landed.pending === '' &&
        landed.lanternsShown === true && landed.flowersShown === false &&
        landed.canShapeAgain,
        `held ${held} inked ${JSON.stringify(inked)} spent ${spentYields} landed ${JSON.stringify(landed)}`); }

    { const m = mk(); beside(m); m.sh.interact(); key(m, 'Digit2');
      m.setDay('2026-12-26'); m.sh.cd = 0; beside(m); m.sh.update(0.1, 'play');
      m.sh.interact(); key(m, 'Digit3');
      const during = { alive: m.state.shaping.alive, pending: m.state.shaping.pending,
        flowersShown: vis(m, 'flowers'), birdsShown: vis(m, 'birds') };
      m.setDay('2026-12-27'); m.sh.cd = 0; beside(m); m.sh.update(0.1, 'play');
      ok('shaping: yesterday\'s shaping stays up while today\'s is ink (run 110)',
        during.alive === 'flowers' && during.pending === 'birds' &&
        during.flowersShown === true && during.birdsShown === false &&
        m.state.shaping.alive === 'birds' && vis(m, 'birds') === true &&
        vis(m, 'flowers') === false,
        `during ${JSON.stringify(during)} after ${m.state.shaping.alive}`); }

    { const night = mk({ hour: 2 }); beside(night);
      const z = mk({ zombie: true }); beside(z);
      const swim = mk({ swimming: true }); beside(swim);
      ok('shaping: book rests at night, gone in outbreak/swim (run 110)',
        night.sh.nearest() === null && z.sh.nearest() === null &&
        swim.sh.nearest() === null,
        `night ${!!night.sh.nearest()} zombie ${!!z.sh.nearest()}`); }

    { const m = mk({ rewardsOff: true }); beside(m); m.sh.interact();
      key(m, 'Digit1');
      const off = m.state.shaping.shaped;
      m.api.rewardsOff = () => false; key(m, 'Digit1');
      ok('shaping: rewards paused inks nothing, day unspent (run 110)',
        off === 0 && m.state.shaping.shaped === 1 && m.state.shaping.pending === 'lanterns',
        `off ${off} then ${m.state.shaping.shaped}`); }

    { const m = mk(); beside(m); m.sh.interact();
      key(m, 'Digit5'); key(m, 'Digit9');
      const stillOpen = m.api.panelKind === 'shaping';
      m.state.shaping = { shaped: 9, lastDay: '', pending: '', pendingDay: '', alive: '', aliveDay: '', seenAlive: '' };
      m.sh.update(0.1, 'play');
      ok('shaping: junk digits safe, load-slot closes panel (run 110)',
        stillOpen && m.api.panelKind === null,
        `open ${stillOpen} kind ${m.api.panelKind}`); }

    { const s = shMod.sanitizeShaping({ shaped: 1e9, lastDay: 'junk',
        pending: 'not-a-shaping', pendingDay: '2026-12-25',
        alive: 'birds', aliveDay: '2026-12-24', seenAlive: 'x' });
      ok('shaping: sanitize caps counters, only real shapings (run 110)',
        s.shaped === 99999 && s.lastDay === '' && s.pending === '' &&
        s.alive === 'birds' && s.seenAlive === '',
        JSON.stringify(s)); }

    { const m = mk({ shaping: { shaped: 3, lastDay: '2027-01-01',
        pending: 'lanterns', pendingDay: '2027-01-01', alive: '', aliveDay: '', seenAlive: '' } });
      beside(m);
      const spentToday = m.sh.nearest() === null;
      m.setDay('2026-12-26'); m.sh.cd = 0; beside(m); m.sh.update(0.1, 'play');
      ok('shaping: future-dated ink clamps, lands next day, no refarm (run 110)',
        spentToday && m.state.shaping.lastDay === '2026-12-25' &&
        m.state.shaping.alive === 'lanterns' && !!m.sh.nearest(),
        `spent ${spentToday} ${JSON.stringify(m.state.shaping)}`); }

    { const m = mk(); beside(m); m.sh.interact();
      m.setDay('2026-12-26');
      key(m, 'Digit1');
      ok('shaping: panel open across midnight lands nothing (run 110)',
        m.state.shaping.shaped === 0 && m.api.panelKind === null,
        `shaped ${m.state.shaping.shaped} kind ${m.api.panelKind}`); }

    { const m = mk(); beside(m);
      m.sh.act('sh-0');
      const landed = m.state.shaping.shaped;
      m.api.panelKind = 'shop'; m.api.panelOpen = true;
      m.sh.act('sh-leave-panel');
      ok('shaping: act with no shaping panel open lands nothing, closes nothing (run 110)',
        landed === 0 && m.api.panelKind === 'shop',
        `landed ${landed} kind ${m.api.panelKind}`); }
  }
}

// Run 111: Shaping Book interplay — prop solids follow the alive
// shaping, greeting survives a missed landing day, footprints are
// clear-searched, closer of Star Club / book wins F.
{
  const shMod = await import('../src/shaping.js');
  const mk = (over = {}) => {
    const places = { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 } };
    const state = { shaping: over.shaping ?? { shaped: 0, lastDay: '', pending: '', pendingDay: '', alive: '', aliveDay: '', seenAlive: '' },
      muse: { met: 1, bond: 10 } };
    const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: false };
    const rec = { say: [], solids: new Map(), nextSolid: 1 };
    const api = { campus: 'ec', panelOpen: false, panelKind: null, rewardsOff: () => false,
      gainXp() {}, onPanelClose() {}, zombie: { active: false },
      muse: { hearShaping: () => true, person: () => ({ x: 900, z: 900, y: 0 }) } };
    let day = over.day ?? '2026-12-25';
    const realAdd = globalThis.addEventListener;
    globalThis.addEventListener = () => {};
    const sh = shMod.createShaping({ scene: new THREE.Scene(),
      world: { roads: [], areas: [] },
      spatial: { groundAt: over.groundAt ?? (() => 0), solidAt: over.solidAt ?? (() => -1), collide() {},
        addSolid: shape => { const h = rec.nextSolid++; rec.solids.set(h, shape); return h; },
        removeSolid: h => rec.solids.delete(h) },
      player, api, state, save() {}, say: t => rec.say.push(t),
      openPanel: k => { api.panelKind = k; api.panelOpen = true; },
      closePanel: () => { api.panelKind = null; api.panelOpen = false; },
      place: n => places[n] ?? null, sound: { blip() {} },
      dialogueBusy: () => false, getHour: () => 11, today: () => day });
    if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
    return { sh, state, player, rec, setDay: d => { day = d; } };
  };
  const solidNear = (m, dx, dz) => [...m.rec.solids.values()]
    .some(([x, z]) => Math.hypot(x - (m.sh.at.x + dx), z - (m.sh.at.z + dz)) < 0.3);

  { const m = mk({ shaping: { shaped: 1, lastDay: '2026-12-24', pending: '', pendingDay: '',
        alive: 'lanterns', aliveDay: '2026-12-25', seenAlive: '2026-12-25' } });
    const posts = solidNear(m, -2.2, -1.2) && solidNear(m, 2.2, -1.2);
    const noFeeder = !solidNear(m, 1.5, -0.6);
    m.state.shaping.pending = 'birds'; m.state.shaping.pendingDay = '2026-12-25';
    m.setDay('2026-12-26'); m.sh.update(0.1, 'play');
    ok('shaping: prop solids follow the alive shaping, no invisible walls (run 111)',
      posts && noFeeder && m.state.shaping.alive === 'birds' &&
      solidNear(m, 1.5, -0.6) && !solidNear(m, -2.2, -1.2) && !solidNear(m, 2.2, -1.2),
      `posts ${posts} noFeeder ${noFeeder} alive ${m.state.shaping.alive} solids ${JSON.stringify([...m.rec.solids.values()])}`); }

  { const m = mk({ shaping: { shaped: 1, lastDay: '2026-12-22', pending: '', pendingDay: '',
        alive: 'birds', aliveDay: '2026-12-23', seenAlive: '' } });
    m.player.pos.x = m.sh.at.x + 10; m.player.pos.z = m.sh.at.z; m.player.pos.y = m.sh.at.y;
    m.sh.update(0.1, 'play'); m.sh.update(0.1, 'play'); m.sh.update(0.1, 'play');
    ok('shaping: made-real greeting survives a missed landing day, once, unclobbered (run 111)',
      m.rec.say.length === 1 && /feeder/i.test(m.rec.say[0]) &&
      m.state.shaping.seenAlive === '2026-12-25',
      `say ${JSON.stringify(m.rec.say)} seen ${m.state.shaping.seenAlive}`); }

  { const m = mk({ solidAt: (x, z) => Math.hypot(x - 17.8, z - 14.8) < 0.05 ? 1 : -1 });
    ok('shaping: placement clear-searches prop footprints inside the rim (run 111)',
      !!m.sh.at && Math.hypot(m.sh.at.x - 20, m.sh.at.z - 16) > 0.5,
      `at ${m.sh.at && `${m.sh.at.x},${m.sh.at.z}`}`); }

  { const { nearestHangout } = await import('../src/interplay.js');
    const stand = (stars, shaping, muse) => nearestHangout({ stars: { nearest: () => ({ d: stars }) }, shaping: { nearest: () => ({ d: shaping }) },
      muse: { nearest: () => muse && { d: muse } } })?.label;
    const got = [stand(1, 2), stand(2, 1), stand(1, 1), stand(3, 2, 2.5), stand(3, 2, 1)];
    ok('shaping: closer of Star Club and book wins F, prompt and label (run 111)',
      got.join() === 'Star Club,Shaping Book,Star Club,Shaping Book,', `got ${got.join()}`); }
}

// Run 112: the Listening Bench — one named student a day, a small
// real trouble, three honest answers, tomorrow's follow-up.
{
  let bnMod = null;
  try { bnMod = await import('../src/bench.js'); } catch { /* pre-feature */ }
  if (!bnMod?.createBench) {
    ok('bench module exists (run 112)', false, 'src/bench.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { 'PESU Library': { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 }, Plaza: { x: 0, z: 0 } };
      const state = { bench: over.bench ?? { listened: 0, lastDay: '', pending: '', pendingChoice: -1, pendingDay: '', follow: '', followChoice: -1, followDay: '', seenFollow: '' },
        muse: { met: over.met ?? 1, bond: 10 }, friends: {} };
      const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: !!over.swimming };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, befriended: [] };
      const cast = bnMod.CONFIDENCES.map(c => ({ name: c.who, cast: true, x: 900, z: 900, y: 0 }));
      const api = { campus: over.campus ?? 'ec', panelOpen: !!over.panel, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        onPanelClose: fn => rec.closeHooks.push(fn),
        zombie: { active: !!over.zombie }, missions: { active: false },
        critters: over.critterD != null ? { nearest: () => ({ c: {}, d: over.critterD }) } : undefined,
        adda: over.addaD != null ? { active: false, nearest: () => ({ d: over.addaD }) } : { active: false },
        street: over.streetD != null ? { nearest: () => ({ kind: 'cow', d: over.streetD }) } : undefined,
        animals: over.animalD != null ? { nearest: () => ({ a: {}, d: over.animalD }) } : undefined,
        social: { nearestStudent: () => over.studentD != null ? { p: { name: 'X' }, dist: over.studentD } : null,
          befriend: (p, d) => { rec.befriended.push([p.name, d]); state.friends[p.name] = (state.friends[p.name] ?? 0) + d; } },
        muse: { hearBench: () => { if (!state.muse.met) return false; rec.heard++; return true; },
          person: () => over.museNear ? { x: player.pos.x + 2, z: player.pos.z, y: 0 } : { x: 900, z: 900, y: 0 } } };
      let day = over.day ?? '2026-12-25'; let hour = over.hour ?? 7;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const bn = bnMod.createBench({ scene: new THREE.Scene(), crowd: { cast },
        world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {}, addSolid: () => 1, removeSolid() {} },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => !!over.dialogueBusy,
        getHour: () => over.hour ?? 11, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      return { bn, state, player, rec, api, setDay: d => { day = d; } };
    };
    const beside = m => { m.player.pos.x = m.bn.at.x + 1.5; m.player.pos.z = m.bn.at.z; m.player.pos.y = m.bn.at.y; };
    const key = (m, code, over = {}) => { for (const fn of m.rec.handlers)
      fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...over }); };

    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('bench: bench on both campuses, eight confidences, diary (run 112)',
        !!m.bn.at && !!r.bn.at && bnMod.CONFIDENCES.length === 8 &&
        bnMod.CONFIDENCES.every(c => c.choices.length === 3) &&
        /listening bench/i.test(m.bn.diaryHtml()),
        `ec ${!!m.bn.at} rr ${!!r.bn.at} n ${bnMod.CONFIDENCES.length}`); }

    { const m = mk({ museNear: true }); beside(m);
      const today = m.bn.todayConfidence();
      const opened = m.bn.interact();
      const panelNames = m.rec.panels.at(-1)?.[1].includes(today.who);
      key(m, 'Digit2', { repeat: true });
      const held = m.state.bench.listened;
      key(m, 'Digit2');
      const heard = { listened: m.state.bench.listened, pending: m.state.bench.pending,
        choice: m.state.bench.pendingChoice, xp: m.rec.xp, bond: m.rec.heard,
        friend: m.rec.befriended };
      m.bn.cd = 0; beside(m);
      const spentYields = m.bn.nearest() === null;
      m.setDay('2026-12-27'); m.bn.cd = 0; beside(m); m.bn.update(0.1, 'play');
      const follow = { follow: m.state.bench.follow, seen: m.state.bench.seenFollow,
        said: m.rec.say.at(-1), canAgain: !!m.bn.nearest() };
      m.bn.update(0.1, 'play');
      ok('bench: listen today, friendship+XP+bond, follow-up greets once however late (run 112)',
        opened && panelNames && held === 0 && heard.listened === 1 &&
        heard.pending === today.id && heard.choice === 1 && heard.xp > 0 &&
        heard.bond === 1 && heard.friend.length === 1 && heard.friend[0][0] === today.who &&
        heard.friend[0][1] > 0 && spentYields && follow.follow === today.id &&
        follow.seen === '2026-12-27' && follow.said.includes(today.who.split(' ')[0]) && follow.canAgain &&
        m.rec.say.filter(s => s === follow.said).length === 1,
        `held ${held} heard ${JSON.stringify(heard)} spent ${spentYields} follow ${JSON.stringify(follow)}`); }

    { const night = mk({ hour: 2 }); beside(night);
      const z = mk({ zombie: true }); beside(z);
      const swim = mk({ swimming: true }); beside(swim);
      ok('bench: bench rests at night, gone in outbreak/swim (run 112)',
        night.bn.nearest() === null && z.bn.nearest() === null && swim.bn.nearest() === null,
        `night ${!!night.bn.nearest()} zombie ${!!z.bn.nearest()}`); }

    { const m = mk({ rewardsOff: true }); beside(m); m.bn.interact(); key(m, 'Digit1');
      const off = m.state.bench.listened;
      m.api.rewardsOff = () => false; m.bn.cd = 0; m.bn.interact(); key(m, 'Digit1'); // run 113: kind answer closed the sitting; sit again
      ok('bench: rewards paused listens kindly, marks nothing, day unspent (run 112)',
        off === 0 && m.state.bench.listened === 1 && m.rec.befriended.length === 1,
        `off ${off} then ${m.state.bench.listened}`); }

    { const m = mk(); beside(m); m.bn.interact();
      key(m, 'Digit5'); key(m, 'Digit9');
      const stillOpen = m.api.panelKind === 'bench';
      m.state.bench = { listened: 9, lastDay: '', pending: '', pendingChoice: -1, pendingDay: '', follow: '', followChoice: -1, followDay: '', seenFollow: '' };
      m.bn.update(0.1, 'play');
      ok('bench: junk digits safe, load-slot closes panel (run 112)',
        stillOpen && m.api.panelKind === null, `open ${stillOpen} kind ${m.api.panelKind}`); }

    { const s = bnMod.sanitizeBench({ listened: 1e9, lastDay: 'junk', pending: 'not-a-person',
        pendingChoice: 7, pendingDay: '2026-12-25', follow: bnMod.CONFIDENCES[0].id,
        followChoice: 2, followDay: '2026-12-24', seenFollow: 'x' });
      ok('bench: sanitize caps counters, only real confidences/choices (run 112)',
        s.listened === 99999 && s.lastDay === '' && s.pending === '' &&
        s.pendingChoice === -1 && s.follow === bnMod.CONFIDENCES[0].id &&
        s.followChoice === 2 && s.seenFollow === '', JSON.stringify(s)); }

    { const m = mk(); beside(m); m.bn.interact(); m.setDay('2026-12-26'); key(m, 'Digit1');
      ok('bench: panel open across midnight lands nothing (run 112)',
        m.state.bench.listened === 0 && m.api.panelKind === null,
        `listened ${m.state.bench.listened} kind ${m.api.panelKind}`); }

    { const m = mk(); beside(m); m.bn.act('lb-0');
      const landed = m.state.bench.listened;
      m.api.panelKind = 'shop'; m.api.panelOpen = true; m.bn.act('lb-leave-panel');
      ok('bench: act with no bench panel open lands nothing, closes nothing (run 112)',
        landed === 0 && m.api.panelKind === 'shop', `landed ${landed} kind ${m.api.panelKind}`); }
  }
}

// Run 113: Listening Bench interplay — closer residents win F,
// diary tells the truth, greeting survives diary/clock, one kind
// answer per sitting while rewards are paused.
{
  let bnMod = null;
  try { bnMod = await import('../src/bench.js'); } catch { /* pre-feature */ }
  if (bnMod?.createBench) {
    const mk = (over = {}) => {
      const places = { 'PESU Library': { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 }, Plaza: { x: 0, z: 0 } };
      const state = { bench: over.bench ?? { listened: 0, lastDay: '', pending: '', pendingChoice: -1, pendingDay: '', follow: '', followChoice: -1, followDay: '', seenFollow: '' },
        muse: { met: 1, bond: 10 }, friends: {} };
      const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: false };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, befriended: [] };
      const cast = bnMod.CONFIDENCES.map(c => ({ name: c.who, cast: true, x: 900, z: 900, y: 0 }));
      const api = { campus: 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        onPanelClose: fn => rec.closeHooks.push(fn),
        zombie: { active: false }, missions: { active: false },
        critters: over.critterD != null ? { nearest: () => ({ c: {}, d: over.critterD }) } : undefined,
        adda: over.addaD != null ? { active: false, nearest: () => ({ d: over.addaD }) } : { active: false },
        street: over.streetD != null ? { nearest: () => ({ kind: 'cow', d: over.streetD }) } : undefined,
        animals: over.animalD != null ? { nearest: () => ({ a: {}, d: over.animalD }) } : undefined,
        social: { nearestStudent: () => over.studentD != null ? { p: { name: 'X' }, dist: over.studentD } : null,
          befriend: (p, d) => { rec.befriended.push([p.name, d]); } },
        muse: { hearBench: () => { rec.heard++; return true; },
          person: () => ({ x: 900, z: 900, y: 0 }) } };
      let day = over.day ?? '2026-12-25'; let hour = over.hour ?? 7;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const bn = bnMod.createBench({ scene: new THREE.Scene(), crowd: { cast },
        world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {}, addSolid: () => 1, removeSolid() {} },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => over.hour ?? 11, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      return { bn, state, player, rec, api, setDay: d => { day = d; } };
    };
    const beside = (m, d = 3.5) => { m.player.pos.x = m.bn.at.x + d; m.player.pos.z = m.bn.at.z; m.player.pos.y = m.bn.at.y; };
    const key = (m, code) => { for (const fn of m.rec.handlers)
      fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' } }); };

    { const closer = [mk({ critterD: 1 }), mk({ streetD: 1 }), mk({ animalD: 1 }), mk({ studentD: 1 })];
      closer.forEach(m => beside(m));
      const farther = mk({ critterD: 4 }); beside(farther, 2);
      ok('bench: arm-length resident closer than bench wins F, farther does not (run 113)',
        closer.every(m => m.bn.nearest() === null) && !!farther.bn.nearest(),
        `closer ${closer.map(m => !!m.bn.nearest())} farther ${!!farther.bn.nearest()}`); }

    { const m = mk(); beside(m, 1.5); m.bn.interact(); key(m, 'Digit1');
      const spentDiary = m.bn.diaryHtml();
      const night = mk({ hour: 2 }); const nightDiary = night.bn.diaryHtml();
      ok('bench: diary truthful after listening and at night (run 113)',
        !/is on the bench/.test(spentDiary) && /tomorrow/i.test(spentDiary) &&
        !/is on the bench/.test(nightDiary) && /morning|rest/i.test(nightDiary),
        `spent ${spentDiary.slice(-90)} night ${nightDiary.slice(-90)}`); }

    { const c = bnMod.CONFIDENCES[0];
      const m = mk({ bench: { listened: 1, lastDay: '2026-12-24', pending: c.id, pendingChoice: 0,
        pendingDay: '2026-12-24', follow: '', followChoice: -1, followDay: '', seenFollow: '' } });
      const before = m.bn.diaryHtml();
      beside(m, 10); m.bn.update(0.1, 'play');
      const after = m.bn.diaryHtml();
      ok('bench: diary does not spoil the waiting word before the greeting (run 113)',
        !before.includes(c.choices[0].tomorrow) && /word.*waiting|waiting.*bench/i.test(before) &&
        m.rec.say.some(s => s === c.choices[0].tomorrow) && after.includes(c.choices[0].tomorrow),
        `beforeHas ${before.includes(c.choices[0].tomorrow)} greeted ${m.rec.say.length}`); }

    { const c = bnMod.CONFIDENCES[1];
      const m = mk({ bench: { listened: 1, lastDay: '2026-12-24', pending: '', pendingChoice: -1,
        pendingDay: '', follow: c.id, followChoice: 1, followDay: '2026-12-25', seenFollow: '2026-12-30' } });
      beside(m, 10); m.bn.update(0.1, 'play');
      ok('bench: future seenFollow clamp does not eat the greeting (run 113)',
        m.rec.say.some(s => s === c.choices[1].tomorrow) && m.state.bench.seenFollow === '2026-12-25',
        `say ${m.rec.say.length} seen ${m.state.bench.seenFollow}`); }

    { const m = mk({ rewardsOff: true }); beside(m, 1.5); m.bn.interact(); key(m, 'Digit1');
      const closed = m.api.panelKind === null, said = m.rec.say.length;
      key(m, 'Digit2');
      ok('bench: rewards-paused kind answer ends the sitting, no cycling replies (run 113)',
        closed && m.state.bench.listened === 0 && m.rec.say.length === said,
        `closed ${closed} listened ${m.state.bench.listened} say ${said}->${m.rec.say.length}`); }
  }
}

// Run 114: Mayura the peacock — proud resident, dawn/dusk display,
// grain/watch/call, trust, shed feather, closer-wins from birth.
{
  let pcMod = null;
  try { pcMod = await import('../src/peacock.js'); } catch { /* pre-feature */ }
  if (!pcMod?.createPeacock) {
    ok('peacock module exists (run 114)', false, 'src/peacock.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { 'Open Air Theatre': { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 }, Plaza: { x: 0, z: 0 } };
      const state = { peacock: over.peacock ?? { trust: 0, grains: 0, watches: 0, calls: 0, displays: 0, feathers: 0, lastGrain: '', lastWatch: '', lastCall: '' },
        muse: { met: over.met ?? 1, bond: 10 }, cash: over.cash ?? 500 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, z: 0 }, vehicle: null, flying: false, seat: null, swimming: !!over.swimming };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, spent: 0 };
      const api = { campus: over.campus ?? 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn),
        zombie: { active: !!over.zombie }, missions: { active: false },
        critters: over.critterD != null ? { nearest: () => ({ c: {}, d: over.critterD }) } : undefined,
        adda: over.addaD != null ? { active: false, nearest: () => ({ d: over.addaD }) } : { active: false },
        animals: over.animalD != null ? { nearest: () => ({ a: {}, d: over.animalD }) } : undefined,
        social: { nearestStudent: () => over.studentD != null ? { p: { name: 'X' }, dist: over.studentD } : null },
        muse: { hearPeacock: () => { if (!state.muse.met) return false; rec.heard++; return true; },
          person: () => over.museNear ? { x: player.pos.x + 2, z: player.pos.z, y: 0 } : { x: 900, z: 900, y: 0 } } };
      let day = over.day ?? '2026-12-25'; let hour = over.hour ?? 7;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const pc = pcMod.createPeacock({ scene: new THREE.Scene(),
        world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {}, addSolid: () => 1, removeSolid() {} },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => !!over.dialogueBusy,
        getHour: () => hour, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      return { pc, state, player, rec, api, setDay: d => { day = d; }, setHour: h => { hour = h; } };
    };
    const beside = (m, d = 3) => { m.player.pos.x = m.pc.at.x + d; m.player.pos.z = m.pc.at.z; m.player.pos.y = m.pc.at.y; };
    const key = (m, code, over = {}) => { for (const fn of m.rec.handlers)
      fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...over }); };

    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('peacock: Mayura on both campuses, diary (run 114)',
        !!m.pc.at && !!r.pc.at && /mayura/i.test(m.pc.diaryHtml()),
        `ec ${!!m.pc.at} rr ${!!r.pc.at}`); }

    { const m = mk({ museNear: true }); beside(m);
      const opened = m.pc.interact();
      key(m, 'Digit1', { repeat: true });
      const held = m.state.peacock.grains;
      key(m, 'Digit1');
      const fed = { grains: m.state.peacock.grains, trust: m.state.peacock.trust,
        spent: m.rec.spent, xp: m.rec.xp, bond: m.rec.heard };
      m.pc.cd = 0; beside(m); m.pc.interact(); key(m, 'Digit1');
      const again = m.state.peacock.grains;
      key(m, 'Digit2');
      ok('peacock: grain once a day (held digit safe), watch same day, bond+XP (run 114)',
        opened && held === 0 && fed.grains === 1 && fed.trust > 0 && fed.spent > 0 &&
        fed.xp > 0 && fed.bond === 1 && again === 1 && m.state.peacock.watches === 1 &&
        m.state.peacock.displays >= 1,
        `held ${held} fed ${JSON.stringify(fed)} again ${again} watches ${m.state.peacock.watches} displays ${m.state.peacock.displays}`); }

    { const shy = mk(); beside(shy); shy.pc.interact(); key(shy, 'Digit3');
      const shyTrust = shy.state.peacock.trust, shyCalls = shy.state.peacock.calls;
      const bold = mk({ peacock: { trust: 30, grains: 5, watches: 5, calls: 0, displays: 5, feathers: 0, lastGrain: '', lastWatch: '', lastCall: '' } });
      beside(bold); bold.pc.interact(); key(bold, 'Digit3');
      ok('peacock: soft call startles a stranger, answers a friend (run 114)',
        shyCalls === 0 && shyTrust === 0 && bold.state.peacock.calls === 1 && bold.state.peacock.trust > 30,
        `shy ${shyCalls}/${shyTrust} bold ${bold.state.peacock.calls}/${bold.state.peacock.trust}`); }

    { const m = mk({ peacock: { trust: 24, grains: 4, watches: 4, calls: 0, displays: 4, feathers: 0, lastGrain: '', lastWatch: '', lastCall: '' } });
      beside(m); m.pc.interact(); key(m, 'Digit2');
      ok('peacock: trust crossing sheds a feather, kept (run 114)',
        m.state.peacock.trust >= 25 && m.state.peacock.feathers === 1 &&
        m.rec.say.some(s => /feather/i.test(s)),
        `trust ${m.state.peacock.trust} feathers ${m.state.peacock.feathers}`); }

    { const noon = mk({ hour: 13 }); beside(noon);
      const night = mk({ hour: 2 }); beside(night);
      const z = mk({ zombie: true }); beside(z);
      const swim = mk({ swimming: true }); beside(swim);
      const closer = mk({ critterD: 1 }); beside(closer, 3.5);
      ok('peacock: roosts midday/night, gone in outbreak/swim, closer resident wins F (run 114)',
        noon.pc.nearest() === null && night.pc.nearest() === null &&
        z.pc.nearest() === null && swim.pc.nearest() === null && closer.pc.nearest() === null,
        `noon ${!!noon.pc.nearest()} night ${!!night.pc.nearest()} closer ${!!closer.pc.nearest()}`); }

    { const broke = mk({ cash: 0 }); beside(broke); broke.pc.interact(); key(broke, 'Digit1');
      const off = mk({ rewardsOff: true }); beside(off); off.pc.interact(); key(off, 'Digit2');
      const offClosed = off.api.panelKind === null;
      ok('peacock: broke grain spends/marks nothing; rewards-paused watch marks nothing, ends sitting (run 114)',
        broke.state.peacock.grains === 0 && broke.state.peacock.trust === 0 &&
        off.state.peacock.watches === 0 && off.state.peacock.trust === 0 && offClosed,
        `broke ${broke.state.peacock.grains} off ${off.state.peacock.watches} closed ${offClosed}`); }

    { const m = mk(); beside(m); m.pc.interact(); m.setDay('2026-12-26'); key(m, 'Digit2');
      const s = pcMod.sanitizePeacock({ trust: 1e9, grains: -3, lastGrain: 'junk', feathers: 2.7 });
      ok('peacock: panel across midnight lands nothing; sanitize caps (run 114)',
        m.state.peacock.watches === 0 && m.api.panelKind === null &&
        s.trust === 100 && s.grains === 0 && s.lastGrain === '' && s.feathers === 2,
        `watches ${m.state.peacock.watches} s ${JSON.stringify(s)}`); }

    { const m = mk(); beside(m, 9);
      for (let i = 0; i < 40; i++) m.pc.update(0.25, 'play');
      const stillDisplay = m.pc.displaying;
      const fast = mk(); beside(fast, 6); fast.player.vel.x = -6;
      for (let i = 0; i < 8; i++) fast.pc.update(0.25, 'play');
      ok('peacock: stillness earns the fan, charging in startles her off (run 114)',
        stillDisplay === true && fast.pc.startled === true,
        `still ${stillDisplay} startled ${fast.pc.startled}`); }
    // Run 115 interplay: panel/world seams, startle truth, prompt truth.
    { const m = mk(); beside(m); m.pc.interact(); m.setHour(10);
      m.pc.update(0.25, 'play');
      const dawnClosed = m.api.panelKind === null;
      const z = mk(); beside(z); z.pc.interact(); z.api.zombie.active = true;
      z.pc.update(0.25, 'play');
      const far = mk(); beside(far); far.pc.interact(); far.player.pos.x += 40;
      far.pc.update(0.25, 'play');
      ok('peacock interplay: panel closes when blue hour ends, outbreak starts, player leaves (run 115)',
        dawnClosed && z.api.panelKind === null && far.api.panelKind === null,
        `dawn ${dawnClosed} zombie ${z.api.panelKind} far ${far.api.panelKind}`); }

    { const m = mk({ rewardsOff: true }); beside(m); m.pc.interact(); key(m, 'Digit3');
      const pausedStartle = m.pc.startled;
      const far = mk(); beside(far); far.pc.interact(); far.player.pos.x += 40; key(far, 'Digit3');
      ok('peacock interplay: stranger call startles nobody when rewards paused or she is gone (run 115)',
        pausedStartle === false && far.pc.startled === false && far.state.peacock.calls === 0,
        `paused ${pausedStartle} far ${far.pc.startled}`); }

    { const m = mk(); beside(m, 6);
      m.player.vel.x = -6; m.pc.update(0.25, 'play'); // charge in: startled
      const fled = m.pc.startled;
      m.player.vel.x = 0; beside(m, 9);
      for (let i = 0; i < 20; i++) m.pc.update(0.25, "play"); // stand still while she is fled
      ok('peacock interplay: no stillness fan or greeting while she is startled away (run 115)',
        fled === true && m.pc.displaying === false &&
        !m.rec.say.some(s2 => /still long enough|holding .* court/.test(s2)),
        `fled ${fled} displaying ${m.pc.displaying} say ${JSON.stringify(m.rec.say)}`); }

    { const away = mk(); beside(away, 6); away.player.vel.x = 6; // sprinting away
      for (let i = 0; i < 8; i++) away.pc.update(0.25, 'play');
      const past = mk(); beside(past, 6); past.player.vel.z = 6; // sprinting past, not at her
      for (let i = 0; i < 8; i++) past.pc.update(0.25, 'play');
      const atHer = mk(); beside(atHer, 6); atHer.player.vel.x = -6;
      atHer.pc.update(0.25, 'play');
      ok('peacock interplay: only charging at her startles her, not sprinting away/past (run 115)',
        away.pc.startled === false && past.pc.startled === false && atHer.pc.startled === true,
        `away ${away.pc.startled} past ${past.pc.startled} atHer ${atHer.pc.startled}`); }

    { const m = mk({ peacock: { trust: 30, grains: 5, watches: 5, calls: 0, displays: 5, feathers: 1, lastGrain: '2026-12-25', lastWatch: '2026-12-25', lastCall: '' } });
      beside(m);
      const prompt = m.pc.promptText();
      const shy = mk({ peacock: { trust: 5, grains: 1, watches: 1, calls: 0, displays: 1, feathers: 0, lastGrain: '2026-12-25', lastWatch: '2026-12-25', lastCall: '' } });
      const diary = shy.pc.diaryHtml();
      const closer = mk({ addaD: 1 }); beside(closer, 3.5);
      ok('peacock interplay: prompt/diary truthful while call remains or is unearned; closer adda wins F (run 115)',
        !/day is complete/.test(prompt) && !/her answer today/.test(diary) && closer.pc.nearest() === null,
        `prompt ${prompt} diaryAnswer ${/her answer today/.test(diary)} closer ${!!closer.pc.nearest()}`); }

  }
}


// Run 116: the Story Hour — Muse hosts a dusk story circle; listen,
// tell (she remembers your theme and echoes it tomorrow), chai round.
{
  let tlMod = null;
  try { tlMod = await import('../src/tale.js'); } catch { /* pre-feature */ }
  if (!tlMod?.createTale) {
    ok('tale module exists (run 116)', false, 'src/tale.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 }, 'Open Air Theatre': { x: 0, z: 0 } };
      const state = { tale: over.tale ?? { heard: 0, told: 0, chais: 0, lastListen: '', lastTell: '', lastChai: '', theme: '', themeDay: '', echoedDay: '' },
        muse: { met: over.met ?? 1, bond: 10 }, cash: over.cash ?? 500 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, z: 0 }, vehicle: null, flying: false, seat: null, swimming: !!over.swimming };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, spent: 0 };
      const api = { campus: over.campus ?? 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn),
        zombie: { active: !!over.zombie }, missions: { active: false },
        critters: over.critterD != null ? { nearest: () => ({ c: {}, d: over.critterD }) } : undefined,
        peacock: over.peacockD != null ? { nearest: () => ({ d: over.peacockD }) } : undefined,
        adda: { active: false, stands: [] },
        social: { nearestStudent: () => over.studentD != null ? { p: { name: 'X' }, dist: over.studentD } : null },
        muse: { hearTale: () => { if (!state.muse.met) return false; rec.heard++; return true; },
          person: () => over.museNear ? { x: player.pos.x + 2, z: player.pos.z, y: 0 } : { x: 900, z: 900, y: 0 } } };
      let day = over.day ?? '2026-12-26'; let hour = over.hour ?? 19.5;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const tl = tlMod.createTale({ scene: new THREE.Scene(),
        world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {}, addSolid: () => 1, removeSolid() {} },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => hour, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      return { tl, state, player, rec, api, setDay: d => { day = d; }, setHour: h => { hour = h; } };
    };
    const beside = (m, d = 3) => { m.player.pos.x = m.tl.at.x + d; m.player.pos.z = m.tl.at.z; m.player.pos.y = m.tl.at.y; };
    const key = (m, code, over = {}) => { for (const fn of m.rec.handlers)
      fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...over }); };

    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('tale: Story Hour circle on both campuses, diary (run 116)',
        !!m.tl.at && !!r.tl.at && /story hour/i.test(m.tl.diaryHtml()),
        `ec ${!!m.tl.at} rr ${!!r.tl.at}`); }

    { const m = mk(); beside(m);
      const opened = m.tl.interact();
      key(m, 'Digit1', { repeat: true });
      const held = m.state.tale.heard;
      key(m, 'Digit1');
      const heard = { n: m.state.tale.heard, xp: m.rec.xp, bond: m.rec.heard };
      m.tl.cd = 0; beside(m); m.tl.interact(); key(m, 'Digit1');
      const again = m.state.tale.heard;
      key(m, 'Digit2'); // tell: opens theme stage
      const stage = m.api.panelKind;
      key(m, 'Digit2'); // pick second theme
      ok('tale: listen once a night (held digit safe), tell a theme, bond+XP (run 116)',
        opened && held === 0 && heard.n === 1 && heard.xp > 0 && heard.bond >= 1 &&
        again === 1 && stage === 'tale-tell' && m.state.tale.told === 1 &&
        !!m.state.tale.theme && m.state.tale.themeDay === '2026-12-26',
        `held ${held} heard ${JSON.stringify(heard)} again ${again} stage ${stage} told ${m.state.tale.told} theme ${m.state.tale.theme}`); }

    { const m = mk({ tale: { heard: 3, told: 1, chais: 0, lastListen: '', lastTell: '2026-12-25', lastChai: '', theme: 'river', themeDay: '2026-12-25', echoedDay: '' } });
      beside(m); m.tl.interact(); key(m, 'Digit1');
      const echoed = m.rec.say.some(s2 => /river/i.test(s2));
      m.tl.cd = 0; m.setDay('2026-12-27'); beside(m); m.tl.interact(); key(m, 'Digit1');
      const echoes = m.rec.say.filter(s2 => /your river/i.test(s2)).length;
      ok('tale: Muse remembers your theme and echoes it once, next night (run 116)',
        echoed && echoes === 1 && m.state.tale.heard === 5,
        `echoed ${echoed} echoes ${echoes} heard ${m.state.tale.heard} say ${JSON.stringify(m.rec.say)}`); }

    { const m = mk(); beside(m); m.tl.interact(); key(m, 'Digit3');
      const chai = { n: m.state.tale.chais, spent: m.rec.spent };
      const broke = mk({ cash: 0 }); beside(broke); broke.tl.interact(); key(broke, 'Digit3');
      ok('tale: chai round for the circle; broke spends/marks nothing (run 116)',
        chai.n === 1 && chai.spent > 0 && broke.state.tale.chais === 0 && broke.rec.spent === 0,
        `chai ${JSON.stringify(chai)} broke ${broke.state.tale.chais}/${broke.rec.spent}`); }

    { const noon = mk({ hour: 13 }); beside(noon);
      const late = mk({ hour: 23 }); beside(late);
      const z = mk({ zombie: true }); beside(z);
      const swim = mk({ swimming: true }); beside(swim);
      const closer = mk({ peacockD: 1 }); beside(closer, 3.5);
      const spent = mk({ tale: { heard: 1, told: 1, chais: 1, lastListen: '2026-12-26', lastTell: '2026-12-26', lastChai: '2026-12-26', theme: '', themeDay: '', echoedDay: '' } });
      beside(spent);
      ok('tale: dusk only, gone in outbreak/swim, closer resident wins F, spent night yields (run 116)',
        noon.tl.nearest() === null && late.tl.nearest() === null && z.tl.nearest() === null &&
        swim.tl.nearest() === null && closer.tl.nearest() === null && spent.tl.nearest() === null,
        `noon ${!!noon.tl.nearest()} late ${!!late.tl.nearest()} closer ${!!closer.tl.nearest()} spent ${!!spent.tl.nearest()}`); }

    { const off = mk({ rewardsOff: true }); beside(off); off.tl.interact(); key(off, 'Digit1');
      const offClosed = off.api.panelKind === null;
      const m = mk(); beside(m); m.tl.interact(); m.setDay('2026-12-27'); key(m, 'Digit1');
      const s = tlMod.sanitizeTale({ heard: -2, told: 1e9, theme: 'junk', lastListen: 'x' });
      ok('tale: rewards-paused marks nothing ends sitting; midnight panel lands nothing; sanitize (run 116)',
        off.state.tale.heard === 0 && offClosed && m.state.tale.heard === 0 &&
        m.api.panelKind === null && s.heard === 0 && s.told === 99999 && s.theme === '' && s.lastListen === '',
        `off ${off.state.tale.heard}/${offClosed} midnight ${m.state.tale.heard} s ${JSON.stringify(s)}`); }

    { const m = mk(); beside(m); m.tl.interact(); m.setHour(22);
      m.tl.update(0.25, 'play');
      const closedLate = m.api.panelKind === null;
      const far = mk(); beside(far); far.tl.interact(); far.player.pos.x += 40;
      far.tl.update(0.25, 'play');
      const greet = mk(); beside(greet, 14);
      for (let i = 0; i < 4; i++) greet.tl.update(0.25, 'play');
      ok('tale: panel closes when hour ends/player leaves; circle greets passers-by once (run 116)',
        closedLate && far.api.panelKind === null &&
        greet.rec.say.filter(s2 => /story hour/i.test(s2)).length === 1,
        `late ${closedLate} far ${far.api.panelKind} greet ${JSON.stringify(greet.rec.say)}`); }
  }
}


// Run 117: Story Hour interplay — plaza cluster F priority (shaping
// lectern 2.2 m from the circle centre), peacock<->tale recursion,
// invisible daytime lantern solids, diary/echo/greeting honesty.
{
  const tlMod = await import('../src/tale.js');
  const mk = (over = {}) => {
    const places = { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 }, 'Open Air Theatre': { x: 0, z: 0 } };
    const state = { tale: over.tale ?? { heard: 0, told: 0, chais: 0, lastListen: '', lastTell: '', lastChai: '', theme: '', themeDay: '', echoedDay: '' },
      muse: { met: 1, bond: 10 }, cash: 500 };
    const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, z: 0 }, vehicle: null, flying: false, seat: null, swimming: false };
    const rec = { say: [], handlers: [], liveSolids: new Set() };
    let nextSolid = 1;
    const api = { campus: 'ec', panelOpen: false, panelKind: null,
      rewardsOff: () => false, gainXp() {},
      spend: n => { if (state.cash < n) return false; state.cash -= n; return true; },
      onPanelClose() {}, zombie: { active: !!over.zombie }, missions: { active: false },
      adda: { active: false, stands: [] }, social: { nearestStudent: () => null },
      muse: { hearTale: () => true } };
    for (const k of ['shaping', 'stars', 'fireflies', 'parakeets'])
      if (over[k + 'D'] != null) api[k] = { at: over[k + 'At'] ?? { x: 900, z: 900 }, nearest: () => ({ d: over[k + 'D'] }) };
    if (over.shapingAt && !api.shaping) api.shaping = { at: over.shapingAt, nearest: () => null };
    if (over.peacockRecurse != null) api.peacock = { nearest: () => {
      const td = api.tale?.nearest?.()?.d; // mirrors src/peacock.js closer list
      return td != null && td < over.peacockRecurse ? null : { d: over.peacockRecurse }; } };
    let day = over.day ?? '2026-12-26'; let hour = over.hour ?? 19.5;
    const realAdd = globalThis.addEventListener;
    globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
    const tl = tlMod.createTale({ scene: new THREE.Scene(),
      world: { roads: [], areas: [] },
      spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
        addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
        removeSolid: h => rec.liveSolids.delete(h) },
      player, api, state, save() {}, say: t2 => rec.say.push(t2),
      openPanel: k => { api.panelKind = k; api.panelOpen = true; },
      closePanel: () => { api.panelKind = null; api.panelOpen = false; },
      place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
      getHour: () => hour, today: () => day });
    if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
    api.tale = tl;
    return { tl, state, player, rec, api, setHour: h => { hour = h; } };
  };
  const beside = (m, d = 3) => { m.player.pos.x = m.tl.at.x + d; m.player.pos.z = m.tl.at.z; m.player.pos.y = m.tl.at.y; };
  const key = (m, code) => { for (const fn of m.rec.handlers)
    fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' } }); };

  { const m = mk({ shapingAt: { x: 20, z: 16 } }); // lectern on the old anchor
    const dist = Math.hypot(m.tl.at.x - 20, m.tl.at.z - 16);
    ok('tale117: circle clear-searched away from shaping/stars/bench/peacock spots',
      dist >= 9, `at ${m.tl.at.x},${m.tl.at.z} dist ${dist.toFixed(1)}`); }

  { const closer = ['shaping', 'stars', 'fireflies', 'parakeets'].map(k => {
      const m = mk({ [k + 'D']: 1 }); beside(m, 3.5); return m.tl.nearest() === null; });
    const farther = mk({ shapingD: 4.0 }); beside(farther, 2);
    ok('tale117: closer dusk neighbours win F, farther shaping yields to circle',
      closer.every(Boolean) && !!farther.tl.nearest(),
      `closer ${closer.join(',')} farther ${!!farther.tl.nearest()}`); }

  { let near = 'unset', far = 'unset';
    try { const m = mk({ peacockRecurse: 1 }); beside(m, 3.5); near = m.tl.nearest(); } catch (e) { near = 'threw ' + e.constructor.name; }
    try { const m = mk({ peacockRecurse: 4 }); beside(m, 2); far = m.tl.nearest(); } catch (e) { far = 'threw ' + e.constructor.name; }
    ok('tale117: peacock<->tale nearest does not recurse; closer wins both ways',
      near === null && !!far && far.d === 2, `near ${JSON.stringify(near)} far ${JSON.stringify(far)}`); }

  { const m = mk({ hour: 13 }); beside(m, 10);
    const daySolids = m.rec.liveSolids.size;
    m.setHour(19.5); m.tl.update(0.25, 'play');
    const duskSolids = m.rec.liveSolids.size;
    m.setHour(13); m.tl.update(0.25, 'play');
    ok('tale117: lantern+sitter solids exist only while circle is awake',
      daySolids === 0 && duskSolids >= 8 && m.rec.liveSolids.size === 0,
      `day ${daySolids} dusk ${duskSolids} after ${m.rec.liveSolids.size}`); }

  { const z = mk({ zombie: true });
    const old = mk({ tale: { heard: 1, told: 1, chais: 0, lastListen: '', lastTell: '2026-12-23', lastChai: '', theme: 'river', themeDay: '2026-12-23', echoedDay: '' } });
    beside(old); old.tl.interact(); key(old, 'Digit1');
    const echo = old.rec.say.filter(s2 => /your river/i.test(s2));
    const greet = mk(); beside(greet, 5); greet.tl.update(0.25, 'play');
    beside(greet, 14); greet.tl.update(0.25, 'play');
    ok('tale117: diary honest in outbreak; old theme echo not "last night"; no greeting after sitting close',
      !/story hour now/i.test(z.tl.diaryHtml()) && echo.length === 1 && !/last night/i.test(echo[0]) &&
      !greet.rec.say.some(s2 => /story hour/i.test(s2)),
      `diary ${JSON.stringify(z.tl.diaryHtml().slice(-90))} echo ${JSON.stringify(echo)} greet ${JSON.stringify(greet.rec.say)}`); }
}


// Run 118: the 2 a.m. Maggi Point — Muse's night stall by the hostel.
// Bowl / chai / listen, once each per night (23:00 and 01:00 same night).
{
  let mgMod = null;
  try { mgMod = await import('../src/maggi.js'); } catch { /* pre-feature */ }
  if (!mgMod?.createMaggi) {
    ok('maggi module exists (run 118)', false, 'src/maggi.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { 'Boys Hostel': { x: 0, z: 0 }, 'PES Boys Hostel': { x: 0, z: 0 }, Plaza: { x: 0, z: 0 } };
      const state = { maggi: over.maggi ?? { bowls: 0, chais: 0, listens: 0, lastBowl: '', lastChai: '', lastListen: '' },
        muse: { met: over.met ?? 1, bond: 10 }, cash: over.cash ?? 500,
        hunger: over.hunger ?? 40, thirst: 40, energy: 40, comfort: 40 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, z: 0 }, vehicle: null, flying: false, seat: null, swimming: !!over.swimming };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, spent: 0, liveSolids: new Set() };
      let nextSolid = 1;
      const api = { campus: over.campus ?? 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn),
        zombie: { active: !!over.zombie }, missions: { active: false },
        critters: over.critterD != null ? { nearest: () => ({ c: {}, d: over.critterD }) } : undefined,
        adda: { active: false, stands: [] },
        social: { nearestStudent: () => over.studentD != null ? { p: { name: 'X' }, dist: over.studentD } : null },
        muse: { hearMaggi: () => { if (!state.muse.met) return false; rec.heard++; return true; } } };
      let day = over.day ?? '2026-12-26'; let hour = over.hour ?? 23.5;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const mg = mgMod.createMaggi({ scene: new THREE.Scene(),
        world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
          removeSolid: h => rec.liveSolids.delete(h) },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => hour, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      api.maggi = mg;
      return { mg, state, player, rec, api, setDay: d => { day = d; }, setHour: h => { hour = h; } };
    };
    const beside = (m, d = 3) => { m.player.pos.x = m.mg.at.x + d; m.player.pos.z = m.mg.at.z; m.player.pos.y = m.mg.at.y; };
    const key = (m, code, over = {}) => { for (const fn of m.rec.handlers)
      fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...over }); };

    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('maggi: night stall on both campuses, diary (run 118)',
        !!m.mg.at && !!r.mg.at && /maggi/i.test(m.mg.diaryHtml()),
        `ec ${!!m.mg.at} rr ${!!r.mg.at}`); }

    { const m = mk(); beside(m);
      const opened = m.mg.interact();
      key(m, 'Digit1', { repeat: true });
      const held = m.state.maggi.bowls;
      key(m, 'Digit1');
      const bowl = { n: m.state.maggi.bowls, spent: m.rec.spent, hunger: m.state.hunger, bond: m.rec.heard };
      m.mg.cd = 0; beside(m); m.mg.interact(); key(m, 'Digit1');
      const again = m.state.maggi.bowls;
      key(m, 'Digit2'); const chai = { n: m.state.maggi.chais, thirst: m.state.thirst };
      m.mg.cd = 0; beside(m); m.mg.interact(); key(m, 'Digit3');
      ok('maggi: bowl feeds, chai, listen — once each, held digit safe, bond+XP (run 118)',
        opened && held === 0 && bowl.n === 1 && bowl.spent > 0 && bowl.hunger > 40 && bowl.bond === 0 &&
        again === 1 && chai.n === 1 && chai.thirst > 40 && m.state.maggi.listens === 1 && m.rec.heard >= 1 && m.rec.xp > 0,
        `held ${held} bowl ${JSON.stringify(bowl)} again ${again} chai ${JSON.stringify(chai)} listens ${m.state.maggi.listens}`); }

    { const m = mk({ hour: 23 }); beside(m); m.mg.interact(); key(m, 'Digit1');
      m.mg.cd = 0; m.setDay('2026-12-27'); m.setHour(1); beside(m); m.mg.interact(); key(m, 'Digit1');
      const sameNight = m.state.maggi.bowls;
      m.mg.act('mg-leave-panel'); m.mg.cd = 0; m.setHour(23); beside(m); m.mg.interact(); key(m, 'Digit1');
      ok('maggi: 23:00 and 01:00 are the same night; next evening refills (run 118)',
        sameNight === 1 && m.state.maggi.bowls === 2,
        `sameNight ${sameNight} bowls ${m.state.maggi.bowls} last ${m.state.maggi.lastBowl}`); }

    { const broke = mk({ cash: 0 }); beside(broke); broke.mg.interact(); key(broke, 'Digit1');
      const off = mk({ rewardsOff: true }); beside(off); off.mg.interact(); key(off, 'Digit3');
      const s = mgMod.sanitizeMaggi({ bowls: -2, chais: 1e9, lastBowl: 'x' });
      ok('maggi: broke spends/marks nothing; rewards-paused ends sitting; sanitize (run 118)',
        broke.state.maggi.bowls === 0 && broke.rec.spent === 0 &&
        off.state.maggi.listens === 0 && off.api.panelKind === null &&
        s.bowls === 0 && s.chais === 99999 && s.lastBowl === '',
        `broke ${broke.state.maggi.bowls}/${broke.rec.spent} off ${off.state.maggi.listens} s ${JSON.stringify(s)}`); }

    { const noon = mk({ hour: 13 }); beside(noon);
      const dawn = mk({ hour: 5 }); beside(dawn);
      const z = mk({ zombie: true }); beside(z);
      const swim = mk({ swimming: true }); beside(swim);
      const closer = mk({ critterD: 1 }); beside(closer, 3.5);
      const spent = mk({ maggi: { bowls: 1, chais: 1, listens: 1, lastBowl: '2026-12-26', lastChai: '2026-12-26', lastListen: '2026-12-26' } });
      beside(spent);
      const day = mk({ hour: 13 }); beside(day, 10); day.mg.update(0.25, 'play');
      const daySolids = day.rec.liveSolids.size;
      day.setHour(23.5); day.mg.update(0.25, 'play');
      ok('maggi: night only, gone in outbreak/swim, closer resident wins F, spent yields, solids follow awake (run 118)',
        noon.mg.nearest() === null && dawn.mg.nearest() === null && z.mg.nearest() === null &&
        swim.mg.nearest() === null && closer.mg.nearest() === null && spent.mg.nearest() === null &&
        daySolids === 0 && day.rec.liveSolids.size > 0,
        `noon ${!!noon.mg.nearest()} dawn ${!!dawn.mg.nearest()} closer ${!!closer.mg.nearest()} spent ${!!spent.mg.nearest()} solids ${daySolids}->${day.rec.liveSolids.size}`); }

    { const m = mk(); beside(m); m.mg.interact(); m.setHour(3);
      m.mg.update(0.25, 'play');
      const closedLate = m.api.panelKind === null;
      const far = mk(); beside(far); far.mg.interact(); far.player.pos.x += 40;
      far.mg.update(0.25, 'play');
      const greet = mk(); beside(greet, 14);
      for (let i = 0; i < 4; i++) greet.mg.update(0.25, 'play');
      const shy = mk(); beside(shy, 5); shy.mg.update(0.25, 'play');
      beside(shy, 14); shy.mg.update(0.25, 'play');
      ok('maggi: panel closes when night ends/player leaves; steam greets passers-by once (run 118)',
        closedLate && far.api.panelKind === null &&
        greet.rec.say.filter(s2 => /maggi/i.test(s2)).length === 1 &&
        !shy.rec.say.some(s2 => /maggi/i.test(s2)),
        `late ${closedLate} far ${far.api.panelKind} greet ${JSON.stringify(greet.rec.say)} shy ${JSON.stringify(shy.rec.say)}`); }
  }
}


// Run 119: Maggi Point interplay hunt — night-key clamp, closer
// shop/giver, guard order, full stomach, diary truth, placement.
{
  let mgMod = null;
  try { mgMod = await import('../src/maggi.js'); } catch { /* pre-feature */ }
  if (!mgMod?.createMaggi) {
    ok('maggi interplay module exists (run 119)', false, 'src/maggi.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { 'Boys Hostel': { x: 0, z: 0 }, 'PES Boys Hostel': { x: 0, z: 0 }, Plaza: { x: 0, z: 0 } };
      const state = { maggi: over.maggi ?? { bowls: 0, chais: 0, listens: 0, lastBowl: '', lastChai: '', lastListen: '' },
        muse: { met: 1, bond: 10 }, cash: over.cash ?? 500,
        hunger: over.hunger ?? 40, thirst: over.thirst ?? 40, energy: over.energy ?? 40, comfort: 40 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, z: 0 }, vehicle: null, flying: false, seat: null, swimming: false };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, spent: 0, liveSolids: new Set() };
      let nextSolid = 1;
      const api = { campus: 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn),
        zombie: { active: !!over.zombie }, missions: { active: !!over.mission,
          nearestGiver: () => over.giverD != null ? { def: {}, dist: over.giverD } : null },
        shops: over.shopD != null ? { nearest: () => ({ shop: {}, dist: over.shopD }) } : undefined,
        fireflies: over.fireflyAt ? { at: over.fireflyAt, nearest: () => null } : undefined,
        adda: { active: false, stands: [] },
        social: { nearestStudent: () => null },
        muse: { hearMaggi: () => { rec.heard++; return true; } } };
      let day = over.day ?? '2026-12-26'; let hour = over.hour ?? 23.5;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const mg = mgMod.createMaggi({ scene: new THREE.Scene(),
        world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
          removeSolid: h => rec.liveSolids.delete(h) },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => hour, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      api.maggi = mg;
      return { mg, state, player, rec, api, over, setDay: d => { day = d; }, setHour: h => { hour = h; } };
    };
    const beside = (m, d = 3) => { m.player.pos.x = m.mg.at.x + d; m.player.pos.z = m.mg.at.z; m.player.pos.y = m.mg.at.y; };
    const key = (m, code) => { for (const fn of m.rec.handlers)
      fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' } }); };

    { // A stamp from "tomorrow night" read at 01:00 must not grant a
      // second bowl tonight (nightKey is yesterday; clamp must use it).
      const m = mk({ day: '2026-12-27', hour: 1,
        maggi: { bowls: 1, chais: 1, listens: 1, lastBowl: '2026-12-27', lastChai: '2026-12-27', lastListen: '2026-12-27' } });
      beside(m);
      const near = m.mg.nearest();
      const opened = m.mg.interact();
      if (opened) key(m, 'Digit1');
      ok('maggi interplay: future-night stamp at 01:00 grants no second bowl (run 119)',
        near === null && m.state.maggi.bowls === 1 && m.rec.spent === 0,
        `near ${!!near} bowls ${m.state.maggi.bowls} spent ${m.rec.spent} last ${m.state.maggi.lastBowl}`); }

    { const shop = mk({ shopD: 1 }); beside(shop, 3.5);
      const giver = mk({ giverD: 1 }); beside(giver, 3.5);
      const farShop = mk({ shopD: 9 }); beside(farShop, 3.5);
      ok('maggi interplay: closer shop/mission-giver wins F, farther does not (run 119)',
        shop.mg.nearest() === null && giver.mg.nearest() === null && !!farShop.mg.nearest(),
        `shop ${!!shop.mg.nearest()} giver ${!!giver.mg.nearest()} far ${!!farShop.mg.nearest()}`); }

    { // Rewards paused / outbreak lands behind the open panel; even a
      // spent press must end the sitting, not refuse-and-stay.
      const m = mk(); beside(m); m.mg.interact(); key(m, 'Digit1');
      m.mg.cd = 0; beside(m); m.mg.interact();
      m.over.rewardsOff = true; key(m, 'Digit1');
      const closedRewards = m.api.panelKind === null;
      const z = mk(); beside(z); z.mg.interact(); key(z, 'Digit1');
      z.mg.cd = 0; beside(z); z.mg.interact();
      z.api.zombie.active = true; key(z, 'Digit1');
      ok('maggi interplay: guard runs before spent-refusal, panel ends (run 119)',
        closedRewards && z.api.panelKind === null && m.state.maggi.bowls === 1,
        `rewardsClosed ${closedRewards} zombiePanel ${z.api.panelKind} bowls ${m.state.maggi.bowls}`); }

    { const full = mk({ hunger: 100, thirst: 100, energy: 100 });
      beside(full); full.mg.interact(); key(full, 'Digit1');
      const bowlKept = full.state.maggi.bowls === 0 && full.rec.spent === 0 && full.api.panelKind === 'maggi';
      key(full, 'Digit2');
      const chaiKept = full.state.maggi.chais === 0 && full.rec.spent === 0;
      key(full, 'Digit3'); // sitting is still fine on a full stomach
      ok('maggi interplay: full stomach is not charged nor marked (run 119)',
        bowlKept && chaiKept && full.state.maggi.listens === 1,
        `bowlKept ${bowlKept} chaiKept ${chaiKept} listens ${full.state.maggi.listens} spent ${full.rec.spent}`); }

    { const m = mk({ mission: true }); beside(m);
      const diary = m.mg.diaryHtml();
      ok('maggi interplay: diary does not invite mid-mission (run 119)',
        !/open now/i.test(diary) && m.mg.nearest() === null,
        `diary ${diary.slice(-120)}`); }

    { // Candidate spot is hostel+(14,10); a firefly grove there must
      // push the stall at least 9 m away, like the other residents.
      const m = mk({ fireflyAt: { x: 14, z: 10 } });
      const d = m.mg.at ? Math.hypot(m.mg.at.x - 14, m.mg.at.z - 10) : -1;
      ok('maggi interplay: stall keeps 9 m from firefly grove spot (run 119)',
        !!m.mg.at && d >= 9, `at ${JSON.stringify(m.mg.at)} d ${d.toFixed(1)}`); }
  }
}


// Run 120: The Xerox Counter — print-shop anna by the library.
// Notes for weakest subject / spiral bind / queue gossip, once each a day.
{
  let xrMod = null;
  try { xrMod = await import('../src/xerox.js'); } catch { /* pre-feature */ }
  if (!xrMod?.createXerox) {
    ok('xerox module exists (run 120)', false, 'src/xerox.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { 'PESU Library': { x: 0, z: 0 }, 'Golden Jubilee Block': { x: 0, z: 0 }, Plaza: { x: 0, z: 0 } };
      const state = { xerox: over.xerox ?? { notes: 0, binds: 0, queues: 0, lastNotes: '', lastBind: '', lastQueue: '', lastSubject: '' },
        academics: { know: over.know ?? { dsa: 10, dbms: 30, os: 50, cn: 60, maths: 70 }, exams: 0, bestGrade: null },
        muse: { met: over.met ?? 1, bond: 10 }, cash: over.cash ?? 500,
        hunger: 40, thirst: 40, energy: 40, comfort: over.comfort ?? 40 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, z: 0 }, vehicle: null, flying: false, seat: null, swimming: !!over.swimming };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, spent: 0, liveSolids: new Set() };
      let nextSolid = 1;
      const api = { campus: over.campus ?? 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn),
        zombie: { active: !!over.zombie }, missions: { active: !!over.mission,
          nearestGiver: () => over.giverD != null ? { def: {}, dist: over.giverD } : null },
        shops: over.shopD != null ? { nearest: () => ({ shop: {}, dist: over.shopD }) } : undefined,
        maggi: over.maggiAt ? { at: over.maggiAt, nearest: () => null } : undefined,
        critters: over.critterD != null ? { nearest: () => ({ c: {}, d: over.critterD }) } : undefined,
        adda: { active: false, stands: [] },
        cricket: over.cricketD != null ? { nearest: () => ({ dist: over.cricketD }) } : undefined,
        hoops: over.hoopsD != null ? { nearest: () => ({ dist: over.hoopsD }) } : undefined,
        academics: { SUBJECTS: [{ id: 'dsa', name: 'Data Structures' }, { id: 'dbms', name: 'Database Systems' },
          { id: 'os', name: 'Operating Systems' }, { id: 'cn', name: 'Computer Networks' }, { id: 'maths', name: 'Mathematics' }],
          know: id => Math.max(0, Math.min(100, +state.academics.know[id] || 0)) },
        social: { nearestStudent: () => over.studentD != null ? { p: { name: 'X' }, dist: over.studentD } : null },
        muse: { hearXerox: () => { if (!state.muse.met) return false; rec.heard++; return true; } } };
      let day = over.day ?? '2026-12-26'; let hour = over.hour ?? 10;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const xr = xrMod.createXerox({ scene: new THREE.Scene(),
        world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
          removeSolid: h => rec.liveSolids.delete(h) },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => hour, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      api.xerox = xr;
      return { xr, state, player, rec, api, over, setDay: d => { day = d; }, setHour: h => { hour = h; } };
    };
    const beside = (m, d = 3) => { m.player.pos.x = m.xr.at.x + d; m.player.pos.z = m.xr.at.z; m.player.pos.y = m.xr.at.y; };
    const key = (m, code, over = {}) => { for (const fn of m.rec.handlers)
      fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...over }); };

    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('xerox: counter on both campuses, diary (run 120)',
        !!m.xr.at && !!r.xr.at && /xerox/i.test(m.xr.diaryHtml()),
        `ec ${!!m.xr.at} rr ${!!r.xr.at}`); }

    { const m = mk(); beside(m);
      const opened = m.xr.interact();
      key(m, 'Digit1', { repeat: true });
      const held = m.state.xerox.notes;
      key(m, 'Digit1');
      const notes = { n: m.state.xerox.notes, spent: m.rec.spent, dsa: m.state.academics.know.dsa, bond: m.rec.heard, subj: m.state.xerox.lastSubject };
      m.xr.cd = 0; beside(m); m.xr.interact(); key(m, 'Digit1');
      const again = m.state.xerox.notes;
      key(m, 'Digit2'); const bind = { n: m.state.xerox.binds, spent: m.rec.spent };
      m.xr.cd = 0; beside(m); m.xr.interact(); key(m, 'Digit3');
      ok('xerox: notes lift weakest subject, bind, queue — once each, held digit safe, bond+XP (run 120)',
        opened && held === 0 && notes.n === 1 && notes.spent === 30 && notes.dsa > 10 && notes.subj === 'dsa' && notes.bond >= 1 &&
        again === 1 && bind.n === 1 && bind.spent === 80 && m.state.xerox.queues === 1 && m.rec.xp > 0,
        `held ${held} notes ${JSON.stringify(notes)} again ${again} bind ${JSON.stringify(bind)} queues ${m.state.xerox.queues}`); }

    { const broke = mk({ cash: 0 }); beside(broke); broke.xr.interact(); key(broke, 'Digit1');
      const off = mk({ rewardsOff: true }); beside(off); off.xr.interact(); key(off, 'Digit3');
      const maxed = mk({ know: { dsa: 100, dbms: 100, os: 100, cn: 100, maths: 100 } });
      beside(maxed); maxed.xr.interact(); key(maxed, 'Digit1');
      const s = xrMod.sanitizeXerox({ notes: -2, binds: 1e9, lastNotes: 'x', lastSubject: 7 });
      ok('xerox: broke/maxed spend+mark nothing; rewards-paused ends sitting; sanitize (run 120)',
        broke.state.xerox.notes === 0 && broke.rec.spent === 0 &&
        off.state.xerox.queues === 0 && off.api.panelKind === null &&
        maxed.state.xerox.notes === 0 && maxed.rec.spent === 0 && maxed.api.panelKind === 'xerox' &&
        s.notes === 0 && s.binds === 99999 && s.lastNotes === '' && s.lastSubject === '',
        `broke ${broke.state.xerox.notes}/${broke.rec.spent} off ${off.state.xerox.queues} maxed ${maxed.state.xerox.notes}/${maxed.rec.spent} s ${JSON.stringify(s)}`); }

    { const night = mk({ hour: 23 }); beside(night);
      const dawn = mk({ hour: 6 }); beside(dawn);
      const z = mk({ zombie: true }); beside(z);
      const swim = mk({ swimming: true }); beside(swim);
      const closer = mk({ critterD: 1 }); beside(closer, 3.5);
      const shop = mk({ shopD: 1 }); beside(shop, 3.5);
      const spent = mk({ xerox: { notes: 1, binds: 1, queues: 1, lastNotes: '2026-12-26', lastBind: '2026-12-26', lastQueue: '2026-12-26', lastSubject: 'dsa' } });
      beside(spent);
      const day = mk({ hour: 23 }); beside(day, 10); day.xr.update(0.25, 'play');
      const nightSolids = day.rec.liveSolids.size;
      day.setHour(10); day.xr.update(0.25, 'play');
      ok('xerox: daytime only, gone in outbreak/swim, closer resident/shop wins F, spent yields, solids follow awake (run 120)',
        night.xr.nearest() === null && dawn.xr.nearest() === null && z.xr.nearest() === null &&
        swim.xr.nearest() === null && closer.xr.nearest() === null && shop.xr.nearest() === null &&
        spent.xr.nearest() === null && nightSolids === 0 && day.rec.liveSolids.size > 0,
        `night ${!!night.xr.nearest()} closer ${!!closer.xr.nearest()} shop ${!!shop.xr.nearest()} spent ${!!spent.xr.nearest()} solids ${nightSolids}->${day.rec.liveSolids.size}`); }

    { const m = mk(); beside(m); m.xr.interact(); m.setHour(21);
      m.xr.update(0.25, 'play');
      const closedLate = m.api.panelKind === null;
      const far = mk(); beside(far); far.xr.interact(); far.player.pos.x += 40;
      far.xr.update(0.25, 'play');
      const greet = mk(); beside(greet, 14);
      for (let i = 0; i < 4; i++) greet.xr.update(0.25, 'play');
      const shy = mk(); beside(shy, 5); shy.xr.update(0.25, 'play');
      beside(shy, 14); shy.xr.update(0.25, 'play');
      const future = mk({ xerox: { notes: 1, binds: 1, queues: 1, lastNotes: '2026-12-27', lastBind: '2026-12-27', lastQueue: '2026-12-27', lastSubject: 'dsa' } });
      beside(future);
      ok('xerox: panel closes at closing/player leaves; copier greets passers-by once; future stamps clamp (run 120)',
        closedLate && far.api.panelKind === null &&
        greet.rec.say.filter(s2 => /xerox/i.test(s2)).length === 1 &&
        !shy.rec.say.some(s2 => /xerox/i.test(s2)) &&
        future.xr.nearest() === null && future.state.xerox.notes === 1,
        `late ${closedLate} far ${far.api.panelKind} greet ${JSON.stringify(greet.rec.say)} future ${!!future.xr.nearest()}`); }
    // Run 121 interplay: paid bind into full comfort, diary honesty
    // before opening / when mastered, closer sports start wins F.
    { const full = mk({ comfort: 100 }); beside(full); full.xr.interact(); key(full, 'Digit2');
      ok('xerox interplay: bind at full comfort refused uncharged/unmarked (run 121)',
        full.state.xerox.binds === 0 && full.rec.spent === 0 && full.api.panelKind === 'xerox',
        `binds ${full.state.xerox.binds} spent ${full.rec.spent} panel ${full.api.panelKind}`); }
    { const early = mk({ hour: 6 }); const late = mk({ hour: 21 });
      const mastered = mk({ know: { dsa: 100, dbms: 100, os: 100, cn: 100, maths: 100 } });
      beside(mastered); mastered.xr.interact();
      const panel = mastered.rec.panels.at(-1)?.[1] ?? '';
      ok('xerox interplay: diary/panel honest before opening and when mastered (run 121)',
        /half seven today/.test(early.xr.diaryHtml()) && /half seven tomorrow/.test(late.xr.diaryHtml()) &&
        !/notes would do you good/.test(mastered.xr.diaryHtml()) && !/your weakest/.test(panel),
        `early ${early.xr.diaryHtml().slice(-90)} mastered ${mastered.xr.diaryHtml().slice(-90)}`); }
    { const cric = mk({ cricketD: 1 }); beside(cric, 3.5);
      const hoop = mk({ hoopsD: 1 }); beside(hoop, 3.5);
      const far = mk({ cricketD: 12 }); beside(far, 3.5);
      ok('xerox interplay: closer sports start wins F, farther does not block (run 121)',
        cric.xr.nearest() === null && hoop.xr.nearest() === null && !!far.xr.nearest(),
        `cric ${!!cric.xr.nearest()} hoop ${!!hoop.xr.nearest()} far ${!!far.xr.nearest()}`); }

  }
}

// Run 122: The Barber under the Tree — Raju's chair by the hostel.
// Haircut changes the real hair style / head massage / chair talk.
{
  let bbMod = null;
  try { bbMod = await import('../src/barber.js'); } catch { /* pre-feature */ }
  if (!bbMod?.createBarber) {
    ok('barber module exists (run 122)', false, 'src/barber.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { 'Boys Hostel': { x: 0, z: 0 }, 'PES Boys Hostel': { x: 0, z: 0 }, Plaza: { x: 0, z: 0 } };
      const state = { barber: over.barber ?? { cuts: 0, massages: 0, talks: 0, lastCut: '', lastMassage: '', lastTalk: '', lastStyle: '' },
        muse: { met: over.met ?? 1, bond: 10 }, cash: over.cash ?? 500,
        hunger: 40, thirst: 40, energy: over.energy ?? 40, comfort: over.comfort ?? 40 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, z: 0 }, vehicle: null, flying: false, seat: null,
        swimming: !!over.swimming,
        student: { look: { hairStyle: over.style ?? 'short', beard: false, gender: 'male' },
          apply(l) { this.look = { ...this.look, ...l }; } } };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, spent: 0, liveSolids: new Set(), stored: null, scene: new THREE.Scene() };
      let nextSolid = 1;
      const api = { campus: over.campus ?? 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn),
        zombie: { active: !!over.zombie }, missions: { active: !!over.mission,
          nearestGiver: () => over.giverD != null ? { def: {}, dist: over.giverD } : null },
        shops: over.shopD != null ? { nearest: () => ({ shop: {}, dist: over.shopD }) } : undefined,
        xerox: over.xeroxAt ? { at: over.xeroxAt, nearest: () => null } : undefined,
        post: over.nearAt ? { at: over.nearAt, nearest: () => null } : undefined,
        kite: over.nearAt ? { at: over.nearAt, nearest: () => null } : undefined,
        parakeets: over.nearAt ? { at: over.nearAt, nearest: () => null } : undefined,
        rangoli: over.nearAt ? { at: over.nearAt, nearest: () => null } : undefined,
        lost: over.nearAt ? { at: over.nearAt, nearest: () => null } : undefined,
        critters: over.critterD != null ? { nearest: () => ({ c: {}, d: over.critterD }) } : undefined,
        adda: { active: false, stands: [] },
        cricket: over.cricketD != null ? { nearest: () => ({ dist: over.cricketD }) } : undefined,
        social: { nearestStudent: () => over.studentD != null ? { p: { name: 'X' }, dist: over.studentD } : null },
        muse: { hearBarber: () => { if (!state.muse.met) return false; rec.heard++; return true; } } };
      let day = over.day ?? '2026-12-26'; let hour = over.hour ?? 11;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const bb = bbMod.createBarber({ scene: rec.scene,
        world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
          removeSolid: h => rec.liveSolids.delete(h) },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        store: { get: (k, d) => d, set: (k, v) => { if (k === 'look') rec.stored = v; } },
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => hour, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      api.barber = bb;
      return { bb, state, player, rec, api, over, setDay: d => { day = d; }, setHour: h => { hour = h; } };
    };
    const beside = (m, d = 3) => { m.player.pos.x = m.bb.at.x + d; m.player.pos.z = m.bb.at.z; m.player.pos.y = m.bb.at.y; };
    const key = (m, code, over = {}) => { for (const fn of m.rec.handlers)
      fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...over }); };

    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('barber: chair on both campuses, diary (run 122)',
        !!m.bb.at && !!r.bb.at && /barber/i.test(m.bb.diaryHtml()),
        `ec ${!!m.bb.at} rr ${!!r.bb.at}`); }

    { const m = mk(); beside(m);
      const opened = m.bb.interact();
      key(m, 'Digit1', { repeat: true });
      const held = m.state.barber.cuts;
      key(m, 'Digit1');
      const cut = { n: m.state.barber.cuts, spent: m.rec.spent, style: m.player.student.look.hairStyle,
        stored: m.rec.stored?.hairStyle, last: m.state.barber.lastStyle, bond: m.rec.heard };
      m.bb.cd = 0; beside(m); m.bb.interact(); key(m, 'Digit1');
      const again = m.state.barber.cuts;
      key(m, 'Digit2'); const massage = { n: m.state.barber.massages, spent: m.rec.spent, comfort: m.state.comfort, energy: m.state.energy };
      m.bb.cd = 0; beside(m); m.bb.interact(); key(m, 'Digit3');
      ok('barber: haircut restyles + persists, massage, talk — once each, held digit safe, bond+XP (run 122)',
        opened && held === 0 && cut.n === 1 && cut.spent === 80 && cut.style === 'long' &&
        cut.stored === 'long' && cut.last === 'long' && cut.bond >= 1 &&
        again === 1 && massage.n === 1 && massage.spent === 140 && massage.comfort > 40 && massage.energy > 40 &&
        m.state.barber.talks === 1 && m.rec.xp > 0,
        `held ${held} cut ${JSON.stringify(cut)} again ${again} massage ${JSON.stringify(massage)} talks ${m.state.barber.talks}`); }

    { const broke = mk({ cash: 0 }); beside(broke); broke.bb.interact(); key(broke, 'Digit1');
      const off = mk({ rewardsOff: true }); beside(off); off.bb.interact(); key(off, 'Digit3');
      const full = mk({ comfort: 100, energy: 100 }); beside(full); full.bb.interact(); key(full, 'Digit2');
      const s = bbMod.sanitizeBarber({ cuts: -2, massages: 1e9, lastCut: 'x', lastStyle: 7 });
      ok('barber: broke/full spend+mark nothing, style untouched; rewards-paused ends sitting; sanitize (run 122)',
        broke.state.barber.cuts === 0 && broke.rec.spent === 0 && broke.player.student.look.hairStyle === 'short' &&
        off.state.barber.talks === 0 && off.api.panelKind === null &&
        full.state.barber.massages === 0 && full.rec.spent === 0 && full.api.panelKind === 'barber' &&
        s.cuts === 0 && s.massages === 99999 && s.lastCut === '' && s.lastStyle === '',
        `broke ${broke.state.barber.cuts}/${broke.rec.spent} off ${off.state.barber.talks} full ${full.state.barber.massages}/${full.rec.spent} s ${JSON.stringify(s)}`); }

    { const night = mk({ hour: 23 }); beside(night);
      const dawn = mk({ hour: 7 }); beside(dawn);
      const z = mk({ zombie: true }); beside(z);
      const swim = mk({ swimming: true }); beside(swim);
      const closer = mk({ critterD: 1 }); beside(closer, 3.5);
      const shop = mk({ shopD: 1 }); beside(shop, 3.5);
      const cric = mk({ cricketD: 1 }); beside(cric, 3.5);
      const spent = mk({ barber: { cuts: 1, massages: 1, talks: 1, lastCut: '2026-12-26', lastMassage: '2026-12-26', lastTalk: '2026-12-26', lastStyle: 'long' } });
      beside(spent);
      const day = mk({ hour: 23 }); beside(day, 10); day.bb.update(0.25, 'play');
      const nightSolids = day.rec.liveSolids.size;
      day.setHour(11); day.bb.update(0.25, 'play');
      ok('barber: daytime only, gone in outbreak/swim, closer resident/shop/sport wins F, spent yields, solids follow awake (run 122)',
        night.bb.nearest() === null && dawn.bb.nearest() === null && z.bb.nearest() === null &&
        swim.bb.nearest() === null && closer.bb.nearest() === null && shop.bb.nearest() === null &&
        cric.bb.nearest() === null && spent.bb.nearest() === null &&
        nightSolids === 5 && day.rec.liveSolids.size > 5, // trunk, chair, bench, pole and toolbox stay at night (run 123)
        `night ${!!night.bb.nearest()} closer ${!!closer.bb.nearest()} spent ${!!spent.bb.nearest()} solids ${nightSolids}->${day.rec.liveSolids.size}`); }

    { const m = mk(); beside(m); m.bb.interact(); m.setHour(21.5);
      m.bb.update(0.25, 'play');
      const closedLate = m.api.panelKind === null;
      const far = mk(); beside(far); far.bb.interact(); far.player.pos.x += 40;
      far.bb.update(0.25, 'play');
      const greet = mk(); beside(greet, 14);
      for (let i = 0; i < 4; i++) greet.bb.update(0.25, 'play');
      const shy = mk(); beside(shy, 5); shy.bb.update(0.25, 'play');
      beside(shy, 14); shy.bb.update(0.25, 'play');
      const future = mk({ barber: { cuts: 1, massages: 1, talks: 1, lastCut: '2026-12-27', lastMassage: '2026-12-27', lastTalk: '2026-12-27', lastStyle: 'long' } });
      beside(future);
      const nearX = mk({ xeroxAt: { x: 14, z: 10 } });
      const dx = nearX.bb.at ? Math.hypot(nearX.bb.at.x - 14, nearX.bb.at.z - 10) : -1;
      ok('barber: panel closes at closing/player leaves; scissors greet passers-by once; future stamps clamp; 9 m from xerox (run 122)',
        closedLate && far.api.panelKind === null &&
        greet.rec.say.filter(s2 => /barber/i.test(s2)).length === 1 &&
        !shy.rec.say.some(s2 => /barber/i.test(s2)) &&
        future.bb.nearest() === null && future.state.barber.cuts === 1 && dx >= 9,
        `late ${closedLate} far ${far.api.panelKind} greet ${JSON.stringify(greet.rec.say)} dx ${dx.toFixed(1)}`); }

    // Run 123 interplay: placement vs post/kite/parakeets/rangoli/lost,
    // prompt/diary honesty in partial states, tree stays at night.
    { const near = mk({ nearAt: { x: 14, z: 10 } });
      const dn = near.bb.at ? Math.hypot(near.bb.at.x - 14, near.bb.at.z - 10) : -1;
      const part = mk({ barber: { cuts: 1, massages: 0, talks: 7, lastCut: '2026-12-26', lastMassage: '', lastTalk: '2026-12-26', lastStyle: 'long' } });
      const part2 = mk({ barber: { cuts: 0, massages: 1, talks: 1, lastCut: '', lastMassage: '2026-12-26', lastTalk: '2026-12-26', lastStyle: '' } });
      const night = mk({ hour: 23 }); beside(night, 10); night.bb.update(0.25, 'play');
      const tree = night.rec.scene.getObjectByName('barber-tree');
      ok('barber interplay: 9 m from post/kite/parakeets/rangoli/lost; prompt/diary honest partial; tree stays at night (run 123)',
        dn >= 9 && !/still talks/.test(part.bb.promptText()) && /massage/i.test(part.bb.promptText()) &&
        /restyle|cut/i.test(part2.bb.promptText()) && /talks 7/.test(part.bb.diaryHtml()) &&
        !!tree && tree.visible === true,
        `dn ${dn.toFixed(1)} p1 ${part.bb.promptText()} p2 ${part2.bb.promptText()} tree ${tree?.visible}`); }
  }
}

// Run 123 interplay: post/kite/parakeets/rangoli/lost are checked
// before the barber in main, so each must yield F to a closer chair
// (and survive the barber asking them back — no recursion).
{
  const mods = [];
  for (const [name, file, fn, hour] of [
    ['post', 'postbox', 'createPostbox', 11], ['kite', 'kite', 'createKite', 11],
    ['parakeets', 'parakeets', 'createParakeets', 17.5],
    ['rangoli', 'rangoli', 'createRangoli', 9.5], ['lost', 'lost', 'createLost', 11]]) {
    try { mods.push([name, (await import(`../src/${file}.js`))[fn], hour]); } catch { /* missing */ }
  }
  const mkSys = (create, hour, barberD, recurse = false) => {
    const state = {}; const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, z: 0 },
      vehicle: null, flying: false, seat: null, swimming: false, time: 0 };
    const api = { campus: 'ec', panelOpen: false, panelKind: null, esc: x => x,
      gainXp() {}, rewardsOff: () => false, onPanelClose() {}, setObjective() {},
      barber: { at: null, nearest: () => ({ d: barberD }) } };
    const sys = create({ scene: new THREE.Scene(), world: { roads: [], areas: [] },
      spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
        addSolid: () => 1, removeSolid() {} },
      player, api, state, save() {}, say() {}, openPanel() {}, closePanel() {},
      place: () => ({ x: 0, z: 0 }), sound: { blip() {} },
      store: { get: (k, d) => d, set() {} }, spend: () => true,
      dialogue: {}, banner() {}, crowd: { people: [] }, getMode: () => 'play',
      dialogueBusy: () => false, getHour: () => hour, today: () => '2026-12-26' });
    if (sys.at) { player.pos.x = sys.at.x + 3; player.pos.z = sys.at.z; player.pos.y = sys.at.y; }
    if (recurse) api.barber = { at: null, nearest: () => { sys.nearest(); return { d: 1 }; } };
    return sys;
  };
  const nearer = [], farther = []; let recurseOk = true;
  for (const [name, create, hour] of mods) {
    try { nearer.push([name, mkSys(create, hour, 1).nearest()]); } catch (e) { nearer.push([name, 'ERR ' + e.message]); }
    try { farther.push([name, mkSys(create, hour, 99).nearest()]); } catch (e) { farther.push([name, 'ERR ' + e.message]); }
    try { mkSys(create, hour, 1, true).nearest(); } catch { recurseOk = false; }
  }
  ok('barber interplay: post/kite/parakeets/rangoli/lost yield F to closer chair, recursion-safe (run 123)',
    mods.length === 5 && nearer.every(([, v]) => v === null) &&
    farther.every(([, v]) => v && typeof v === 'object') && recurseOk,
    `nearer ${JSON.stringify(nearer.map(([n, v]) => [n, !!v]))} farther ${JSON.stringify(farther.map(([n, v]) => [n, !!v]))} recurse ${recurseOk}`);
}


// Run 124: Masterji's Tailoring Table — real shirt colour + fit by the plaza.
{
  let tlMod = null;
  try { tlMod = await import('../src/tailor.js'); } catch { /* pre-feature */ }
  if (!tlMod?.createTailor) {
    ok('tailor module exists (run 124)', false, 'src/tailor.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { Plaza: { x: 0, z: 0 }, 'Campus Entrance': { x: 0, z: 0 } };
      const state = { tailor: over.tailor ?? { shirts: 0, fits: 0, talks: 0, lastShirt: '', lastFit: '', lastTalk: '', lastShirtIdx: -1 },
        muse: { met: over.met ?? 1, bond: 10 }, cash: over.cash ?? 500,
        hunger: 40, thirst: 40, energy: 40, comfort: over.comfort ?? 40 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, z: 0 }, vehicle: null, flying: false, seat: null,
        swimming: !!over.swimming,
        student: { look: { shirt: over.shirt ?? 1, fit: over.fit ?? 'straight', hairStyle: 'short', gender: 'male' },
          apply(l) { this.look = { ...this.look, ...l }; } } };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, spent: 0, liveSolids: new Set(), stored: null, scene: new THREE.Scene() };
      let nextSolid = 1;
      const api = { campus: over.campus ?? 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn),
        zombie: { active: !!over.zombie }, missions: { active: !!over.mission,
          nearestGiver: () => over.giverD != null ? { def: {}, dist: over.giverD } : null },
        shops: over.shopD != null ? { nearest: () => ({ shop: {}, dist: over.shopD }) } : undefined,
        barber: over.barberAt ? { at: over.barberAt, nearest: () => over.barberD != null ? { d: over.barberD } : null }
          : over.barberD != null ? { nearest: () => ({ d: over.barberD }) } : undefined,
        critters: over.critterD != null ? { nearest: () => ({ c: {}, d: over.critterD }) } : undefined,
        adda: { active: false, stands: [] },
        cricket: over.cricketD != null ? { nearest: () => ({ dist: over.cricketD }) } : undefined,
        social: { nearestStudent: () => over.studentD != null ? { p: { name: 'X' }, dist: over.studentD } : null },
        muse: { hearTailor: () => { if (!state.muse.met) return false; rec.heard++; return true; } } };
      let day = over.day ?? '2026-12-26'; let hour = over.hour ?? 11;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const tl = tlMod.createTailor({ scene: rec.scene,
        world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
          removeSolid: h => rec.liveSolids.delete(h) },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        store: { get: (k, d) => d, set: (k, v) => { if (k === 'look') rec.stored = v; } },
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => hour, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      api.tailor = tl;
      return { tl, state, player, rec, api, over, setDay: d => { day = d; }, setHour: h => { hour = h; } };
    };
    const beside = (m, d = 3) => { m.player.pos.x = m.tl.at.x + d; m.player.pos.z = m.tl.at.z; m.player.pos.y = m.tl.at.y; };
    const key = (m, code, over = {}) => { for (const fn of m.rec.handlers)
      fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...over }); };

    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('tailor: table on both campuses, diary (run 124)',
        !!m.tl.at && !!r.tl.at && /tailor|masterji/i.test(m.tl.diaryHtml()),
        `ec ${!!m.tl.at} rr ${!!r.tl.at}`); }

    { const m = mk(); beside(m);
      const opened = m.tl.interact();
      key(m, 'Digit1', { repeat: true });
      const held = m.state.tailor.shirts;
      key(m, 'Digit1');
      const shirt = { n: m.state.tailor.shirts, spent: m.rec.spent, idx: m.player.student.look.shirt,
        stored: m.rec.stored?.shirt, last: m.state.tailor.lastShirtIdx, bond: m.rec.heard };
      m.tl.cd = 0; beside(m); m.tl.interact(); key(m, 'Digit1');
      const again = m.state.tailor.shirts;
      key(m, 'Digit2'); const fit = { n: m.state.tailor.fits, spent: m.rec.spent, fit: m.player.student.look.fit, stored: m.rec.stored?.fit };
      m.tl.cd = 0; beside(m); m.tl.interact(); key(m, 'Digit3');
      ok('tailor: shirt colour + fit change for real + persist, talk — once each, held digit safe, bond+XP (run 124)',
        opened && held === 0 && shirt.n === 1 && shirt.spent === 150 && shirt.idx === 2 &&
        shirt.stored === 2 && shirt.last === 2 && shirt.bond >= 1 &&
        again === 1 && fit.n === 1 && fit.spent === 250 && fit.fit === 'cargo' && fit.stored === 'cargo' &&
        m.state.tailor.talks === 1 && m.state.comfort > 40 && m.rec.xp > 0,
        `held ${held} shirt ${JSON.stringify(shirt)} again ${again} fit ${JSON.stringify(fit)} talks ${m.state.tailor.talks}`); }

    { const broke = mk({ cash: 0 }); beside(broke); broke.tl.interact(); key(broke, 'Digit1');
      const off = mk({ rewardsOff: true }); beside(off); off.tl.interact(); key(off, 'Digit3');
      const s = tlMod.sanitizeTailor({ shirts: -2, fits: 1e9, lastShirt: 'x', lastShirtIdx: 99 });
      const s2 = tlMod.sanitizeTailor({ lastShirtIdx: 'x' });
      ok('tailor: broke spends+marks nothing, look untouched; rewards-paused ends sitting; sanitize (run 124)',
        broke.state.tailor.shirts === 0 && broke.rec.spent === 0 && broke.player.student.look.shirt === 1 &&
        off.state.tailor.talks === 0 && off.api.panelKind === null &&
        s.shirts === 0 && s.fits === 99999 && s.lastShirt === '' && s.lastShirtIdx === -1 && s2.lastShirtIdx === -1,
        `broke ${broke.state.tailor.shirts}/${broke.rec.spent} off ${off.state.tailor.talks} s ${JSON.stringify(s)}`); }

    { const early = mk({ hour: 9 }); beside(early);
      const late = mk({ hour: 21 }); beside(late);
      const z = mk({ zombie: true }); beside(z);
      const swim = mk({ swimming: true }); beside(swim);
      const closer = mk({ critterD: 1 }); beside(closer, 3.5);
      const shop = mk({ shopD: 1 }); beside(shop, 3.5);
      const cric = mk({ cricketD: 1 }); beside(cric, 3.5);
      const barb = mk({ barberD: 1 }); beside(barb, 3.5);
      const spent = mk({ tailor: { shirts: 1, fits: 1, talks: 1, lastShirt: '2026-12-26', lastFit: '2026-12-26', lastTalk: '2026-12-26', lastShirtIdx: 2 } });
      beside(spent);
      const day = mk({ hour: 23 }); beside(day, 10); day.tl.update(0.25, 'play');
      const nightSolids = day.rec.liveSolids.size;
      const table = day.rec.scene.getObjectByName('tailor-table');
      day.setHour(11); day.tl.update(0.25, 'play');
      ok('tailor: ten till eight only, gone in outbreak/swim, closer resident/shop/sport/barber wins F, spent yields, table stays solid at night (run 124)',
        early.tl.nearest() === null && late.tl.nearest() === null && z.tl.nearest() === null &&
        swim.tl.nearest() === null && closer.tl.nearest() === null && shop.tl.nearest() === null &&
        cric.tl.nearest() === null && barb.tl.nearest() === null && spent.tl.nearest() === null &&
        nightSolids === 4 && day.rec.liveSolids.size > 4 && !!table && table.visible === true,
        `early ${!!early.tl.nearest()} closer ${!!closer.tl.nearest()} spent ${!!spent.tl.nearest()} solids ${nightSolids}->${day.rec.liveSolids.size}`); }

    { const m = mk(); beside(m); m.tl.interact(); m.setHour(20.5);
      m.tl.update(0.25, 'play');
      const closedLate = m.api.panelKind === null;
      const far = mk(); beside(far); far.tl.interact(); far.player.pos.x += 40;
      far.tl.update(0.25, 'play');
      const greet = mk(); beside(greet, 14);
      for (let i = 0; i < 4; i++) greet.tl.update(0.25, 'play');
      const shy = mk(); beside(shy, 5); shy.tl.update(0.25, 'play');
      beside(shy, 14); shy.tl.update(0.25, 'play');
      const future = mk({ tailor: { shirts: 1, fits: 1, talks: 1, lastShirt: '2026-12-27', lastFit: '2026-12-27', lastTalk: '2026-12-27', lastShirtIdx: 2 } });
      beside(future);
      const nearB = mk({ barberAt: { x: 14, z: 10 } });
      const db = nearB.tl.at ? Math.hypot(nearB.tl.at.x - 14, nearB.tl.at.z - 10) : -1;
      const part = mk({ tailor: { shirts: 1, fits: 0, talks: 7, lastShirt: '2026-12-26', lastFit: '', lastTalk: '2026-12-26', lastShirtIdx: 2 } });
      ok('tailor: panel closes at closing/player leaves; machine greets passers-by once; future stamps clamp; 9 m from barber; prompt/diary honest partial (run 124)',
        closedLate && far.api.panelKind === null &&
        greet.rec.say.filter(s2 => /tailor|masterji/i.test(s2)).length === 1 &&
        !shy.rec.say.some(s2 => /tailor|masterji/i.test(s2)) &&
        future.tl.nearest() === null && future.state.tailor.shirts === 1 && db >= 9 &&
        /fit/i.test(part.tl.promptText()) && !/talk/i.test(part.tl.promptText()) && /talks 7/.test(part.tl.diaryHtml()),
        `late ${closedLate} far ${far.api.panelKind} greet ${JSON.stringify(greet.rec.say)} db ${db.toFixed(1)} p ${part.tl.promptText()}`); }
  }
}



// Run 125: Tailor interplay — peacock/tale/fireflies yield to a closer
// table (checked before it in main, radii overlap the 9 m clear ring),
// shirt-line poles + cloth bolts stay solid at night like the table,
// and the table keeps 9 m from Muse's corner by the plaza.
{
  const [pcMod, taleMod, ffMod, tlMod] = await Promise.all([
    import('../src/peacock.js'), import('../src/tale.js'),
    import('../src/fireflies.js'), import('../src/tailor.js')]);
  const mk = (create, over = {}) => {
    const places = { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 },
      'Open Air Theatre': { x: 0, z: 0 }, 'Open-Air Theatre': { x: 30, z: 30 },
      'Campus Entrance': { x: 0, z: 0 } };
    const state = { muse: { met: 1, bond: 10 }, cash: 500, comfort: 40,
      peacock: { trust: 0, grains: 0, watches: 0, calls: 0, displays: 0, feathers: 0, lastGrain: '', lastWatch: '', lastCall: '' },
      tale: { heard: 0, told: 0, chais: 0, lastListen: '', lastTell: '', lastChai: '', theme: '', themeDay: '', echoedDay: '' },
      fireflies: { caught: 0, released: 0, wishes: 0, bestJar: 0, lastWish: '' },
      tailor: { shirts: 0, fits: 0, talks: 0, lastShirt: '', lastFit: '', lastTalk: '', lastShirtIdx: -1 } };
    const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, y: 0, z: 0 },
      vehicle: null, flying: false, seat: null, swimming: false, time: 100,
      student: { look: { shirt: 1, fit: 'straight', hairStyle: 'short', gender: 'male' },
        apply(l) { this.look = { ...this.look, ...l }; } } };
    const rec = { say: [], liveSolids: new Set() };
    let nextSolid = 1;
    const api = { campus: 'ec', esc: x => x, panelOpen: false, panelKind: null,
      rewardsOff: () => false, gainXp() {}, onPanelClose() {},
      spend: n => { if (state.cash < n) return false; state.cash -= n; return true; },
      zombie: { active: false }, missions: { active: false },
      adda: { active: false, stands: [] }, life: { today: () => ({ weather: 'clear' }) },
      tailor: over.tailorD != null ? { at: null, nearest: () => ({ d: over.tailorD }) } : undefined,
      muse: { hearTailor() {}, hearPeacock() {}, hearTale() {}, hearFireflies() {},
        corner: over.corner ?? null,
        person: () => ({ x: 900, z: 900, y: 0 }) } };
    const realAdd = globalThis.addEventListener;
    globalThis.addEventListener = () => {};
    const sys = create({ scene: new THREE.Scene(), world: { roads: [], areas: [] },
      spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
        addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
        removeSolid: h => rec.liveSolids.delete(h) },
      player, api, state, save() {}, say: t => rec.say.push(t), dialogue() {},
      openPanel: k => { api.panelKind = k; api.panelOpen = true; },
      closePanel: () => { api.panelKind = null; api.panelOpen = false; },
      place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
      store: { get: (k, d) => d, set() {} },
      getHour: () => over.hour ?? 11, today: () => '2026-12-26' });
    if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
    const beside = (d = 3.5) => { player.pos.x = sys.at.x + d; player.pos.z = sys.at.z; player.pos.y = sys.at.y; };
    return { sys, state, player, rec, api, beside };
  };

  { const pcNear = mk(pcMod.createPeacock, { hour: 7, tailorD: 1 }); pcNear.beside();
    const pcFar = mk(pcMod.createPeacock, { hour: 7, tailorD: 4.4 }); pcFar.beside();
    const taleNear = mk(taleMod.createTale, { hour: 19.5, tailorD: 1 }); taleNear.beside();
    const taleFar = mk(taleMod.createTale, { hour: 19.5, tailorD: 4.4 }); taleFar.beside();
    const ffNear = mk(ffMod.createFireflies, { hour: 19, tailorD: 1 }); ffNear.beside(3);
    const ffFar = mk(ffMod.createFireflies, { hour: 19, tailorD: 4.4 }); ffFar.beside(3);
    ok('tailor interplay: peacock/tale/fireflies yield F to a closer table, keep it from a farther one (run 125)',
      pcNear.sys.nearest() === null && !!pcFar.sys.nearest() &&
      taleNear.sys.nearest() === null && !!taleFar.sys.nearest() &&
      ffNear.sys.nearest() === null && !!ffFar.sys.nearest(),
      `pc ${!!pcNear.sys.nearest()}/${!!pcFar.sys.nearest()} tale ${!!taleNear.sys.nearest()}/${!!taleFar.sys.nearest()} ff ${!!ffNear.sys.nearest()}/${!!ffFar.sys.nearest()}`); }

  { const night = mk(tlMod.createTailor, { hour: 23 }); night.beside(10);
    night.sys.update(0.25, 'play');
    const nightSolids = night.rec.liveSolids.size;
    const cornered = mk(tlMod.createTailor, { corner: { x: 14, z: 10, y: 0 } });
    const dc = cornered.sys.at
      ? Math.hypot(cornered.sys.at.x - 14, cornered.sys.at.z - 10) : -1;
    ok('tailor interplay: poles+bolts solid at night with the table; 9 m from Muse corner (run 125)',
      nightSolids === 4 && dc >= 9,
      `nightSolids ${nightSolids} cornerDist ${dc.toFixed(1)}`); }
}


// Run 126: the Cobbler by the Gate — Basanna repairs real stamina.
{
  let cbMod = null;
  try { cbMod = await import('../src/cobbler.js'); } catch { /* pre-feature */ }
  if (!cbMod?.createCobbler) {
    ok('cobbler module exists (run 126)', false, 'src/cobbler.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { Plaza: { x: 0, z: 0 }, 'Campus Entrance': { x: 0, z: 0 } };
      const state = { cobbler: over.cobbler ?? { repairs: 0, polishes: 0, talks: 0, lastRepair: '', lastPolish: '', lastTalk: '' },
        muse: { met: over.met ?? 1, bond: 10 }, cash: over.cash ?? 500,
        hunger: 40, thirst: 40, energy: over.energy ?? 40, comfort: over.comfort ?? 40 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, z: 0 }, vehicle: null, flying: false, seat: null,
        swimming: !!over.swimming, stamina: over.stamina ?? 30,
        student: { look: { shirt: 1, fit: 'straight', hairStyle: 'short', gender: 'male' },
          apply(l) { this.look = { ...this.look, ...l }; } } };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, spent: 0, liveSolids: new Set(), scene: new THREE.Scene() };
      let nextSolid = 1;
      const api = { campus: over.campus ?? 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn),
        zombie: { active: !!over.zombie }, missions: { active: !!over.mission,
          nearestGiver: () => over.giverD != null ? { def: {}, dist: over.giverD } : null },
        shops: over.shopD != null ? { nearest: () => ({ shop: {}, dist: over.shopD }) } : undefined,
        tailor: over.tailorAt ? { at: over.tailorAt, nearest: () => over.tailorD != null ? { d: over.tailorD } : null }
          : over.tailorD != null ? { nearest: () => ({ d: over.tailorD }) } : undefined,
        critters: over.critterD != null ? { nearest: () => ({ c: {}, d: over.critterD }) } : undefined,
        adda: { active: false, stands: [] },
        cricket: over.cricketD != null ? { nearest: () => ({ dist: over.cricketD }) } : undefined,
        social: { nearestStudent: () => over.studentD != null ? { p: { name: 'X' }, dist: over.studentD } : null },
        muse: { hearCobbler: () => { if (!state.muse.met) return false; rec.heard++; return true; } } };
      let day = over.day ?? '2026-12-26'; let hour = over.hour ?? 11;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const cb = cbMod.createCobbler({ scene: rec.scene,
        world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
          removeSolid: h => rec.liveSolids.delete(h) },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        store: { get: (k, d) => d, set() {} },
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => hour, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      api.cobbler = cb;
      return { cb, state, player, rec, api, over, setDay: d => { day = d; }, setHour: h => { hour = h; } };
    };
    const beside = (m, d = 3) => { m.player.pos.x = m.cb.at.x + d; m.player.pos.z = m.cb.at.z; m.player.pos.y = m.cb.at.y; };
    const key = (m, code, over = {}) => { for (const fn of m.rec.handlers)
      fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...over }); };

    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('cobbler: mat on both campuses, diary (run 126)',
        !!m.cb.at && !!r.cb.at && /cobbler|basanna/i.test(m.cb.diaryHtml()),
        `ec ${!!m.cb.at} rr ${!!r.cb.at}`); }

    { const m = mk(); beside(m);
      const opened = m.cb.interact();
      key(m, 'Digit1', { repeat: true });
      const held = m.state.cobbler.repairs;
      key(m, 'Digit1');
      const rep = { n: m.state.cobbler.repairs, spent: m.rec.spent, stamina: m.player.stamina,
        energy: m.state.energy, bond: m.rec.heard };
      m.cb.cd = 0; beside(m); m.cb.interact(); key(m, 'Digit1');
      const again = m.state.cobbler.repairs;
      key(m, 'Digit2'); const pol = { n: m.state.cobbler.polishes, spent: m.rec.spent, comfort: m.state.comfort };
      m.cb.cd = 0; beside(m); m.cb.interact(); key(m, 'Digit3');
      ok('cobbler: repair refills real stamina, polish, talk — once each, held digit safe, bond+XP (run 126)',
        opened && held === 0 && rep.n === 1 && rep.spent === 70 && rep.stamina === 100 &&
        rep.energy > 40 && rep.bond >= 1 && again === 1 &&
        pol.n === 1 && pol.spent === 110 && pol.comfort > 40 &&
        m.state.cobbler.talks === 1 && m.rec.xp > 0,
        `held ${held} rep ${JSON.stringify(rep)} again ${again} pol ${JSON.stringify(pol)} talks ${m.state.cobbler.talks}`); }

    { const fresh = mk({ stamina: 100, energy: 100 }); beside(fresh); fresh.cb.interact(); key(fresh, 'Digit1');
      const shiny = mk({ comfort: 100 }); beside(shiny); shiny.cb.interact(); key(shiny, 'Digit2');
      const broke = mk({ cash: 0 }); beside(broke); broke.cb.interact(); key(broke, 'Digit1');
      const off = mk({ rewardsOff: true }); beside(off); off.cb.interact(); key(off, 'Digit3');
      const s = cbMod.sanitizeCobbler({ repairs: -2, polishes: 1e9, lastRepair: 'x' });
      ok('cobbler: fresh legs/shiny shoes refused uncharged+unmarked; broke spends nothing; rewards-paused ends sitting; sanitize (run 126)',
        fresh.state.cobbler.repairs === 0 && fresh.rec.spent === 0 && fresh.api.panelKind === 'cobbler' &&
        shiny.state.cobbler.polishes === 0 && shiny.rec.spent === 0 &&
        broke.state.cobbler.repairs === 0 && broke.rec.spent === 0 && broke.player.stamina === 30 &&
        off.state.cobbler.talks === 0 && off.api.panelKind === null &&
        s.repairs === 0 && s.polishes === 99999 && s.lastRepair === '',
        `fresh ${fresh.state.cobbler.repairs}/${fresh.rec.spent} shiny ${shiny.state.cobbler.polishes}/${shiny.rec.spent} broke ${broke.rec.spent} off ${off.state.cobbler.talks}`); }

    { const early = mk({ hour: 7 }); beside(early);
      const late = mk({ hour: 20 }); beside(late);
      const z = mk({ zombie: true }); beside(z);
      const swim = mk({ swimming: true }); beside(swim);
      const closer = mk({ critterD: 1 }); beside(closer, 3.5);
      const shop = mk({ shopD: 1 }); beside(shop, 3.5);
      const cric = mk({ cricketD: 1 }); beside(cric, 3.5);
      const tail = mk({ tailorD: 1 }); beside(tail, 3.5);
      const spent = mk({ cobbler: { repairs: 1, polishes: 1, talks: 1, lastRepair: '2026-12-26', lastPolish: '2026-12-26', lastTalk: '2026-12-26' } });
      beside(spent);
      const night = mk({ hour: 23 }); beside(night, 10); night.cb.update(0.25, 'play');
      const nightSolids = night.rec.liveSolids.size;
      const mat = night.rec.scene.getObjectByName('cobbler-mat');
      night.setHour(11); night.cb.update(0.25, 'play');
      ok('cobbler: eight till seven only, gone in outbreak/swim, closer resident/shop/sport/tailor wins F, spent yields, mat stays solid at night (run 126)',
        early.cb.nearest() === null && late.cb.nearest() === null && z.cb.nearest() === null &&
        swim.cb.nearest() === null && closer.cb.nearest() === null && shop.cb.nearest() === null &&
        cric.cb.nearest() === null && tail.cb.nearest() === null && spent.cb.nearest() === null &&
        nightSolids >= 2 && night.rec.liveSolids.size > nightSolids && !!mat && mat.visible === true,
        `early ${!!early.cb.nearest()} closer ${!!closer.cb.nearest()} spent ${!!spent.cb.nearest()} solids ${nightSolids}->${night.rec.liveSolids.size}`); }

    { const m = mk(); beside(m); m.cb.interact(); m.setHour(19.5);
      m.cb.update(0.25, 'play');
      const closedLate = m.api.panelKind === null;
      const far = mk(); beside(far); far.cb.interact(); far.player.pos.x += 40;
      far.cb.update(0.25, 'play');
      const greet = mk(); beside(greet, 14);
      for (let i = 0; i < 4; i++) greet.cb.update(0.25, 'play');
      const shy = mk(); beside(shy, 5); shy.cb.update(0.25, 'play');
      beside(shy, 14); shy.cb.update(0.25, 'play');
      const future = mk({ cobbler: { repairs: 1, polishes: 1, talks: 1, lastRepair: '2026-12-27', lastPolish: '2026-12-27', lastTalk: '2026-12-27' } });
      beside(future);
      const nearT = mk({ tailorAt: { x: 10, z: 8 } });
      const dt2 = nearT.cb.at ? Math.hypot(nearT.cb.at.x - 10, nearT.cb.at.z - 8) : -1;
      const part = mk({ cobbler: { repairs: 1, polishes: 0, talks: 7, lastRepair: '2026-12-26', lastPolish: '', lastTalk: '2026-12-26' } });
      ok('cobbler: panel closes at closing/player leaves; mat greets passers-by once; future stamps clamp; 9 m from tailor; prompt/diary honest partial (run 126)',
        closedLate && far.api.panelKind === null &&
        greet.rec.say.filter(s2 => /cobbler|basanna/i.test(s2)).length === 1 &&
        !shy.rec.say.some(s2 => /cobbler|basanna/i.test(s2)) &&
        future.cb.nearest() === null && future.state.cobbler.repairs === 1 && dt2 >= 9 &&
        /polish/i.test(part.cb.promptText()) && !/talk/i.test(part.cb.promptText()) && /talks 7/.test(part.cb.diaryHtml()),
        `late ${closedLate} far ${far.api.panelKind} greet ${JSON.stringify(greet.rec.say)} dt ${dt2.toFixed(1)} p ${part.cb.promptText()}`); }
  }
}


// Run 127: Cobbler interplay seams — exhausted flag, fresh-legs
// refusal per DESIGN, polish tins on the bench.
{
  let cbMod = null;
  try { cbMod = await import('../src/cobbler.js'); } catch { /* pre-feature */ }
  if (!cbMod?.createCobbler) {
    ok('cobbler interplay module exists (run 127)', false, 'src/cobbler.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { Plaza: { x: 0, z: 0 }, 'Campus Entrance': { x: 0, z: 0 } };
      const state = { cobbler: { repairs: 0, polishes: 0, talks: 0, lastRepair: '', lastPolish: '', lastTalk: '' },
        muse: { met: 1, bond: 10 }, cash: 500, hunger: 40, thirst: 40,
        energy: over.energy ?? 40, comfort: 40 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null,
        swimming: false, stamina: over.stamina ?? 0, exhausted: !!over.exhausted };
      const rec = { say: [], handlers: [], spent: 0, scene: new THREE.Scene() };
      const api = { campus: 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => false, gainXp() {},
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose() {}, zombie: { active: false }, missions: { active: false },
        adda: { active: false, stands: [] }, muse: { hearCobbler: () => true } };
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const cb = cbMod.createCobbler({ scene: rec.scene, world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: () => 1, removeSolid() {} },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        openPanel: k => { api.panelKind = k; api.panelOpen = true; },
        closePanel: () => { api.panelKind = null; api.panelOpen = false; },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => 11, today: () => '2026-12-26' });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      api.cobbler = cb;
      return { cb, state, player, rec, api };
    };
    const beside = m => { m.player.pos.x = m.cb.at.x + 3; m.player.pos.z = m.cb.at.z; m.player.pos.y = m.cb.at.y; };
    const key = (m, code) => { for (const fn of m.rec.handlers)
      fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' } }); };

    { const m = mk({ stamina: 0, exhausted: true }); beside(m); m.cb.interact(); key(m, 'Digit1');
      ok('cobbler interplay: repair clears exhaustion, not just stamina (run 127)',
        m.state.cobbler.repairs === 1 && m.player.stamina === 100 && m.player.exhausted === false,
        `repairs ${m.state.cobbler.repairs} stamina ${m.player.stamina} exhausted ${m.player.exhausted}`); }

    { const m = mk({ stamina: 100, energy: 40 }); beside(m); m.cb.interact(); key(m, 'Digit1');
      const tins = [];
      m.rec.scene.getObjectByName('cobbler-mat')?.traverse(o => {
        if (o.geometry?.parameters?.radiusTop === 0.09) tins.push(o.position.x); });
      ok('cobbler interplay: fresh legs refused uncharged whatever the energy; tins sit on the bench (run 127)',
        m.state.cobbler.repairs === 0 && m.rec.spent === 0 && m.api.panelKind === 'cobbler' &&
        tins.length === 3 && tins.every(x => x >= -0.7 && x <= 1.1),
        `repairs ${m.state.cobbler.repairs} spent ${m.rec.spent} tins ${JSON.stringify(tins)}`); }
  }
}


// Run 128: Puncture Point — Salim repairs real vehicle damage.
{
  let ppMod = null;
  try { ppMod = await import('../src/puncture.js'); } catch { /* pre-feature */ }
  if (!ppMod?.createPuncture) {
    ok('puncture module exists (run 128)', false, 'src/puncture.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { Plaza: { x: 0, z: 0 }, 'Parking Lot': { x: 0, z: 0 } };
      const state = { puncture: over.puncture ?? { repairs: 0, airs: 0, talks: 0, lastAir: '', lastTalk: '' },
        muse: { met: over.met ?? 1, bond: 10 }, cash: over.cash ?? 500,
        hunger: 40, thirst: 40, energy: 40, comfort: over.comfort ?? 40 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null,
        swimming: !!over.swimming };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, spent: 0,
        liveSolids: new Set(), scene: new THREE.Scene() };
      let nextSolid = 1;
      const garage = { live: over.vehicles ?? [] };
      const api = { campus: over.campus ?? 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn),
        zombie: { active: !!over.zombie }, missions: { active: false,
          nearestGiver: () => over.giverD != null ? { def: {}, dist: over.giverD } : null },
        shops: over.shopD != null ? { nearest: () => ({ shop: {}, dist: over.shopD }) } : undefined,
        cobbler: over.cobblerD != null ? { at: null, nearest: () => ({ d: over.cobblerD }) } : undefined,
        critters: over.critterD != null ? { nearest: () => ({ c: {}, d: over.critterD }) } : undefined,
        adda: { active: false, stands: [] },
        social: { nearestStudent: () => over.studentD != null ? { p: { name: 'X' }, dist: over.studentD } : null },
        muse: { hearPuncture: () => { if (!state.muse.met) return false; rec.heard++; return true; } } };
      let day = over.day ?? '2026-12-26'; let hour = over.hour ?? 11;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const pp = ppMod.createPuncture({ scene: rec.scene, garage,
        world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
          removeSolid: h => rec.liveSolids.delete(h) },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => hour, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      api.puncture = pp;
      return { pp, state, player, rec, api, garage, setDay: d => { day = d; }, setHour: h => { hour = h; } };
    };
    const beside = (m, d = 3) => { m.player.pos.x = m.pp.at.x + d; m.player.pos.z = m.pp.at.z; m.player.pos.y = m.pp.at.y; };
    const key = (m, code, over = {}) => { for (const fn of m.rec.handlers)
      fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...over }); };
    // A real damaged Vehicle, parked by the stall once the stall exists.
    const wreckAt = (m, dmg = 0.5, pull = 0.4) => {
      const v = new Vehicle('duke', '#c33', m.pp.at.x + 6, m.pp.at.z, 0, 0);
      v.damage = dmg; v.damagePull = pull; v.dents = [{ panel: 'fl', x: 0, z: 0, amt: 0.5 }];
      m.garage.live.push(v); return v;
    };

    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('puncture: stall on both campuses, diary (run 128)',
        !!m.pp.at && !!r.pp.at && /puncture|salim/i.test(m.pp.diaryHtml()),
        `ec ${!!m.pp.at} rr ${!!r.pp.at}`); }

    { const m = mk(); beside(m); const v = wreckAt(m);
      const opened = m.pp.interact();
      key(m, 'Digit1', { repeat: true });
      const held = m.state.puncture.repairs;
      key(m, 'Digit1');
      const rep = { n: m.state.puncture.repairs, spent: m.rec.spent, dmg: v.damage,
        pull: v.damagePull, dents: v.dents.length, bond: m.rec.heard };
      // Repair is repeatable (it costs real money): wound it again, same day.
      v.damage = 0.2; v.damagePull = 0.1;
      m.pp.cd = 0; beside(m); m.pp.interact(); key(m, 'Digit1');
      const again = { n: m.state.puncture.repairs, dmg: v.damage, spent: m.rec.spent };
      v.damagePull = 0.3; // air & true-the-pull, once a day
      m.pp.cd = 0; beside(m); m.pp.interact(); key(m, 'Digit2');
      const air = { n: m.state.puncture.airs, pull: v.damagePull, spent: m.rec.spent };
      m.pp.cd = 0; beside(m); m.pp.interact(); key(m, 'Digit3');
      ok('puncture: repair heals real Vehicle damage+dents+pull for scaled cash, repeatable; air trues pull; talk; held digit safe; bond+XP (run 128)',
        opened && held === 0 && rep.n === 1 && rep.spent === 175 && rep.dmg === 0 &&
        rep.pull === 0 && rep.dents === 0 && rep.bond >= 1 &&
        again.n === 2 && again.dmg === 0 && again.spent === 275 &&
        air.n === 1 && air.pull === 0 && air.spent === 305 &&
        m.state.puncture.talks === 1 && m.rec.xp > 0,
        `held ${held} rep ${JSON.stringify(rep)} again ${JSON.stringify(again)} air ${JSON.stringify(air)} talks ${m.state.puncture.talks}`); }

    { const none = mk(); beside(none); none.pp.interact(); key(none, 'Digit1');
      const noneAir = mk(); beside(noneAir); noneAir.pp.interact(); key(noneAir, 'Digit2');
      const far = mk(); beside(far); const fv = wreckAt(far); fv.x = far.pp.at.x + 60;
      far.pp.interact(); key(far, 'Digit1');
      const broke = mk({ cash: 10 }); beside(broke); const bv = wreckAt(broke);
      broke.pp.interact(); key(broke, 'Digit1');
      const off = mk({ rewardsOff: true }); beside(off); off.pp.interact(); key(off, 'Digit3');
      const s = ppMod.sanitizePuncture({ repairs: -2, airs: 1e9, lastAir: 'x' });
      ok('puncture: no/far vehicle refused uncharged+unmarked panel stays; broke spends nothing damage stays; rewards-paused ends visit; sanitize (run 128)',
        none.state.puncture.repairs === 0 && none.rec.spent === 0 && none.api.panelKind === 'puncture' &&
        noneAir.state.puncture.airs === 0 && noneAir.rec.spent === 0 &&
        far.state.puncture.repairs === 0 && fv.damage === 0.5 &&
        broke.state.puncture.repairs === 0 && broke.rec.spent === 0 && bv.damage === 0.5 &&
        off.state.puncture.talks === 0 && off.api.panelKind === null &&
        s.repairs === 0 && s.airs === 99999 && s.lastAir === '',
        `none ${none.state.puncture.repairs}/${none.rec.spent} far ${fv.damage} broke ${broke.rec.spent}/${bv.damage} off ${off.state.puncture.talks}`); }

    { const early = mk({ hour: 6 }); beside(early);
      const late = mk({ hour: 22 }); beside(late);
      const z = mk({ zombie: true }); beside(z);
      const swim = mk({ swimming: true }); beside(swim);
      const closer = mk({ critterD: 1 }); beside(closer, 3.5);
      const shop = mk({ shopD: 1 }); beside(shop, 3.5);
      const cob = mk({ cobblerD: 1 }); beside(cob, 3.5);
      const spent = mk({ puncture: { repairs: 3, airs: 1, talks: 1, lastAir: '2026-12-26', lastTalk: '2026-12-26' } });
      beside(spent);
      const spentButWreck = mk({ puncture: { repairs: 3, airs: 1, talks: 1, lastAir: '2026-12-26', lastTalk: '2026-12-26' } });
      beside(spentButWreck); wreckAt(spentButWreck);
      const night = mk({ hour: 23 }); beside(night, 10); night.pp.update(0.25, 'play');
      const nightSolids = night.rec.liveSolids.size;
      const stall = night.rec.scene.getObjectByName('puncture-stall');
      night.setHour(11); night.pp.update(0.25, 'play');
      ok('puncture: seven till nine only, gone in outbreak/swim, closer resident/shop/cobbler wins F, spent yields unless a wreck waits, stall solid at night (run 128)',
        early.pp.nearest() === null && late.pp.nearest() === null && z.pp.nearest() === null &&
        swim.pp.nearest() === null && closer.pp.nearest() === null && shop.pp.nearest() === null &&
        cob.pp.nearest() === null && spent.pp.nearest() === null &&
        spentButWreck.pp.nearest() !== null &&
        nightSolids >= 2 && night.rec.liveSolids.size > nightSolids && !!stall && stall.visible === true,
        `early ${!!early.pp.nearest()} closer ${!!closer.pp.nearest()} spent ${!!spent.pp.nearest()} wreck ${!!spentButWreck.pp.nearest()} solids ${nightSolids}->${night.rec.liveSolids.size}`); }

    { const m = mk(); beside(m); m.pp.interact(); m.setHour(21.5);
      m.pp.update(0.25, 'play');
      const closedLate = m.api.panelKind === null;
      const far = mk(); beside(far); far.pp.interact(); far.player.pos.x += 40;
      far.pp.update(0.25, 'play');
      const greet = mk(); beside(greet, 14);
      for (let i = 0; i < 4; i++) greet.pp.update(0.25, 'play');
      const shy = mk(); beside(shy, 5); shy.pp.update(0.25, 'play');
      beside(shy, 14); shy.pp.update(0.25, 'play');
      const future = mk({ puncture: { repairs: 1, airs: 1, talks: 1, lastAir: '2026-12-27', lastTalk: '2026-12-27' } });
      beside(future);
      const part = mk({ puncture: { repairs: 2, airs: 0, talks: 7, lastAir: '', lastTalk: '2026-12-26' } });
      beside(part); wreckAt(part, 0.4);
      ok('puncture: panel closes at closing/player leaves; stall greets passers-by once; future stamps clamp; prompt names wreck+price, diary honest (run 128)',
        closedLate && far.api.panelKind === null &&
        greet.rec.say.filter(s2 => /puncture|salim/i.test(s2)).length === 1 &&
        !shy.rec.say.some(s2 => /puncture|salim/i.test(s2)) &&
        future.pp.nearest() === null && future.state.puncture.repairs === 1 &&
        /150/.test(part.pp.promptText()) && /talks 7/.test(part.pp.diaryHtml()),
        `late ${closedLate} far ${far.api.panelKind} greet ${JSON.stringify(greet.rec.say)} p ${part.pp.promptText()}`); }
  }
}

// Run 129: Puncture interplay — earlier-checked residents yield F to a
// closer bench; Salim heals the most bent machine, never a rolling one;
// a talk-spent day with nothing pulling yields F like a spent day.
{
  const mods = {};
  for (const [k, p] of Object.entries({ cobbler: 'cobbler', tailor: 'tailor', barber: 'barber',
    maggi: 'maggi', xerox: 'xerox', tale: 'tale', peacock: 'peacock',
    fireflies: 'fireflies', parakeets: 'parakeets', rangoli: 'rangoli', puncture: 'puncture' }))
    mods[k] = await import(`../src/${p}.js`);
  const mk = (create, over = {}) => {
    const places = {};
    for (const n of ['Plaza', 'Campus Entrance', 'Boys Hostel', 'PES Boys Hostel',
      'PESU Library', 'Golden Jubilee Block', 'PES Lawn', 'Open Air Theatre',
      'Open-Air Theatre', 'Parking Lot']) places[n] = { x: 0, z: 0 };
    const state = { muse: { met: 1, bond: 10 }, cash: 500, comfort: 40, energy: 40,
      cobbler: { repairs: 0, polishes: 0, talks: 0, lastRepair: '', lastPolish: '', lastTalk: '' },
      tailor: { shirts: 0, fits: 0, talks: 0, lastShirt: '', lastFit: '', lastTalk: '', lastShirtIdx: -1 },
      barber: { cuts: 0, massages: 0, talks: 0, lastCut: '', lastMassage: '', lastTalk: '', lastStyle: '' },
      maggi: { bowls: 0, chais: 0, listens: 0, lastBowl: '', lastChai: '', lastListen: '' },
      xerox: { notes: 0, binds: 0, queues: 0, lastNotes: '', lastBind: '', lastQueue: '', lastSubject: '' },
      tale: { heard: 0, told: 0, chais: 0, lastListen: '', lastTell: '', lastChai: '', theme: '', themeDay: '', echoedDay: '' },
      peacock: { trust: 0, grains: 0, watches: 0, calls: 0, displays: 0, feathers: 0, lastGrain: '', lastWatch: '', lastCall: '' },
      fireflies: { caught: 0, released: 0, wishes: 0, bestJar: 0, lastWish: '' },
      parakeets: { feeds: 0, watches: 0, trust: 0, lastFeed: '', lastWatch: '' },
      rangoli: { helped: 0, marigolds: 0, admired: 0, lastHelp: '', lastMarigold: '', lastAdmire: '' },
      puncture: over.puncture ?? { repairs: 0, airs: 0, talks: 0, lastAir: '', lastTalk: '' } };
    const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, y: 0, z: 0 },
      vehicle: null, flying: false, seat: null, swimming: false, time: 100,
      exhausted: false, stamina: 50,
      student: { look: { shirt: 1, fit: 'straight', hairStyle: 'short', gender: 'male' },
        apply(l) { this.look = { ...this.look, ...l }; } } };
    const rec = { say: [], spent: 0, handlers: [] };
    const garage = { live: over.vehicles ?? [] };
    const api = { campus: 'ec', esc: x => x, panelOpen: false, panelKind: null,
      rewardsOff: () => false, gainXp() {}, onPanelClose() {},
      spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
      zombie: { active: false }, missions: { active: false }, adda: { active: false, stands: [] },
      life: { today: () => ({ weather: 'clear' }) },
      puncture: over.punctureD != null ? { at: null, nearest: () => ({ d: over.punctureD }) } : undefined,
      muse: new Proxy({ corner: null, person: () => ({ x: 900, z: 900, y: 0 }) },
        { get: (t, k) => k in t ? t[k] : () => {} }) };
    const realAdd = globalThis.addEventListener;
    globalThis.addEventListener = (t, fn) => { if (t === 'keydown') rec.handlers.push(fn); };
    const sys = create({ scene: new THREE.Scene(), world: { roads: [], areas: [] }, garage,
      spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
        addSolid: () => ({}), removeSolid() {} },
      player, api, state, save() {}, say: t => rec.say.push(t), dialogue() {},
      openPanel: k => { api.panelKind = k; api.panelOpen = true; },
      closePanel: () => { api.panelKind = null; api.panelOpen = false; },
      place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
      store: { get: (k, d) => d, set() {} },
      getHour: () => over.hour ?? 11, today: () => '2026-12-26' });
    if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
    const beside = (d = 3.5) => { player.pos.x = sys.at.x + d; player.pos.z = sys.at.z; player.pos.y = sys.at.y; };
    const key = code => { for (const fn of rec.handlers)
      fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' } }); };
    return { sys, state, player, rec, api, garage, beside, key };
  };
  const siblings = [
    ['cobbler', mods.cobbler.createCobbler, 11], ['tailor', mods.tailor.createTailor, 11],
    ['barber', mods.barber.createBarber, 11], ['xerox', mods.xerox.createXerox, 11],
    ['maggi', mods.maggi.createMaggi, 23], ['tale', mods.tale.createTale, 19.5],
    ['peacock', mods.peacock.createPeacock, 7], ['fireflies', mods.fireflies.createFireflies, 19],
    ['parakeets', mods.parakeets.createParakeets, 7], ['rangoli', mods.rangoli.createRangoli, 7]];
  { const res = siblings.map(([name, create, hour]) => {
      const near = mk(create, { hour, punctureD: 1 }); near.beside(3);
      const far = mk(create, { hour, punctureD: 4.4 }); far.beside(3);
      return [name, near.sys.nearest() === null, !!far.sys.nearest()];
    });
    ok('puncture interplay: earlier-checked residents yield F to a closer bench, keep it from a farther one (run 129)',
      res.every(r => r[1] && r[2]), JSON.stringify(res)); }

  { const m = mk(mods.puncture.createPuncture); m.beside(3);
    const nearLight = new Vehicle('duke', '#c33', m.sys.at.x + 4, m.sys.at.z, 0, 0);
    nearLight.damage = 0.1;
    const farBent = new Vehicle('duke', '#33c', m.sys.at.x + 12, m.sys.at.z, 0, 0);
    farBent.damage = 0.8;
    m.garage.live.push(nearLight, farBent);
    const prompt = m.sys.promptText();
    m.sys.interact(); m.key('Digit1');
    ok('puncture interplay: Salim heals the most bent machine in reach, priced for it (run 129)',
      /80% bent/.test(prompt) && /₹250/.test(prompt) &&
      farBent.damage === 0 && nearLight.damage === 0.1 && m.rec.spent === 250,
      `prompt ${prompt} far ${farBent.damage} near ${nearLight.damage} spent ${m.rec.spent}`); }

  { const m = mk(mods.puncture.createPuncture); m.beside(3);
    const rolling = new Vehicle('duke', '#c33', m.sys.at.x + 5, m.sys.at.z, 0, 0);
    rolling.damage = 0.6; rolling.damagePull = 0.5; rolling.vx = 6;
    m.garage.live.push(rolling);
    const promptRolling = m.sys.promptText();
    m.sys.interact(); m.key('Digit1'); m.key('Digit2');
    const refused = { dmg: rolling.damage, pull: rolling.damagePull, spent: m.rec.spent,
      repairs: m.state.puncture.repairs, airs: m.state.puncture.airs };
    rolling.vx = 0; m.key('Digit1');
    ok('puncture interplay: a still-rolling wreck is not healed or trued until it stops (run 129)',
      !/60% bent/.test(promptRolling) && refused.dmg === 0.6 && refused.pull === 0.5 &&
      refused.spent === 0 && refused.repairs === 0 && refused.airs === 0 &&
      rolling.damage === 0 && m.state.puncture.repairs === 1,
      `prompt ${promptRolling} refused ${JSON.stringify(refused)} after ${rolling.damage}`); }

  { const spentTalk = mk(mods.puncture.createPuncture,
      { puncture: { repairs: 0, airs: 0, talks: 1, lastAir: '', lastTalk: '2026-12-26' } });
    spentTalk.beside(3);
    const pullerDay = mk(mods.puncture.createPuncture,
      { puncture: { repairs: 0, airs: 0, talks: 1, lastAir: '', lastTalk: '2026-12-26' } });
    pullerDay.beside(3);
    const puller = new Vehicle('duke', '#c33', pullerDay.sys.at.x + 5, pullerDay.sys.at.z, 0, 0);
    puller.damagePull = 0.4; pullerDay.garage.live.push(puller);
    ok('puncture interplay: talk heard and nothing pulling yields F; a real puller still claims it (run 129)',
      spentTalk.sys.nearest() === null && !!pullerDay.sys.nearest(),
      `spent ${!!spentTalk.sys.nearest()} puller ${!!pullerDay.sys.nearest()}`); }
}

// Run 130: The Night Watchman — Ravi uncle settles security attention.
{
  let wmMod = null;
  try { wmMod = await import('../src/watchman.js'); } catch { /* pre-feature */ }
  if (!wmMod?.createWatchman) {
    ok('watchman module exists (run 130)', false, 'src/watchman.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { 'Campus Entrance': { x: 0, z: 0 }, Security: { x: 0, z: 0 },
        'Admission Enquiry': { x: 0, z: 0 }, Plaza: { x: 0, z: 0 } };
      const state = { watchman: over.watchman ?? { settles: 0, chais: 0, talks: 0, lastChai: '', lastTalk: '' },
        muse: { met: over.met ?? 1, bond: 10 }, cash: over.cash ?? 500, fines: 0,
        attention: over.attention ?? 0, hunger: 40, thirst: 40,
        energy: over.energy ?? 40, comfort: over.comfort ?? 40 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false,
        seat: null, swimming: !!over.swimming };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0,
        spent: 0, cleared: 0, liveSolids: new Set(), scene: new THREE.Scene() };
      let nextSolid = 1;
      const api = { campus: over.campus ?? 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn),
        zombie: { active: !!over.zombie }, missions: { active: false,
          nearestGiver: () => over.giverD != null ? { def: {}, dist: over.giverD } : null },
        shops: over.shopD != null ? { nearest: () => ({ shop: {}, dist: over.shopD }) } : undefined,
        puncture: over.punctureD != null ? { nearest: () => ({ d: over.punctureD }) } : undefined,
        critters: over.critterD != null ? { nearest: () => ({ c: {}, d: over.critterD }) } : undefined,
        adda: { active: false },
        social: { nearestStudent: () => over.studentD != null ? { p: { name: 'X' }, dist: over.studentD } : null,
          clearAttention: () => { state.attention = 0; rec.cleared++; } },
        muse: { hearWatchman: () => { if (!state.muse.met) return false; rec.heard++; return true; } } };
      let day = over.day ?? '2026-12-26'; let hour = over.hour ?? 22;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const wm = wmMod.createWatchman({ scene: rec.scene,
        world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
          removeSolid: h => rec.liveSolids.delete(h) },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => hour, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      api.watchman = wm;
      const beside = (d = 3) => { player.pos.x = wm.at.x + d; player.pos.z = wm.at.z; player.pos.y = wm.at.y; };
      const key = (code, o2 = {}) => { for (const fn of rec.handlers)
        fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...o2 }); };
      return { wm, state, player, rec, api, beside, key,
        setDay: d => { day = d; }, setHour: h => { hour = h; } };
    };

    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('watchman: cabin on both campuses, diary (run 130)',
        !!m.wm.at && !!r.wm.at && /watchman|ravi/i.test(m.wm.diaryHtml()),
        `ec ${!!m.wm.at} rr ${!!r.wm.at}`); }

    { const m = mk({ attention: 2.4 }); m.beside();
      m.wm.interact(); m.key('Digit1', { repeat: true });
      const held = m.state.watchman.settles;
      m.key('Digit1');
      const settled = { n: m.state.watchman.settles, spent: m.rec.spent,
        att: m.state.attention, fines: m.state.fines, cleared: m.rec.cleared, bond: m.rec.heard };
      // Settling is repeatable priced work: earn stars again, same night.
      m.state.attention = 0.8; m.wm.cd = 0; m.beside(); m.wm.interact(); m.key('Digit1');
      const again = { n: m.state.watchman.settles, spent: m.rec.spent, att: m.state.attention };
      m.wm.cd = 0; m.beside(); m.wm.interact(); m.key('Digit2');
      const chai = { n: m.state.watchman.chais, energy: m.state.energy, spent: m.rec.spent };
      m.wm.cd = 0; m.beside(); m.wm.interact(); m.key('Digit3');
      ok('watchman: own up clears real attention for per-star cash+fines, repeatable; chai; talk; held digit safe; bond+XP (run 130)',
        held === 0 && settled.n === 1 && settled.spent === 360 && settled.att === 0 &&
        settled.fines === 360 && settled.cleared === 1 && settled.bond >= 1 &&
        again.n === 2 && again.spent === 480 && again.att === 0 &&
        chai.n === 1 && chai.energy > 40 && chai.spent === 500 &&
        m.state.watchman.talks === 1 && m.rec.xp > 0,
        `held ${held} settled ${JSON.stringify(settled)} again ${JSON.stringify(again)} chai ${JSON.stringify(chai)} talks ${m.state.watchman.talks}`); }

    { const none = mk(); none.beside(); none.wm.interact(); none.key('Digit1');
      const broke = mk({ attention: 1.2, cash: 50 }); broke.beside(); broke.wm.interact(); broke.key('Digit1');
      const off = mk({ rewardsOff: true, attention: 1 }); off.beside(); off.wm.interact(); off.key('Digit3');
      const s = wmMod.sanitizeWatchman({ settles: -2, chais: 1e9, lastChai: 'x' });
      ok('watchman: no stars refused uncharged+unmarked panel stays; broke spends nothing stars stay; rewards-paused ends visit; sanitize (run 130)',
        none.state.watchman.settles === 0 && none.rec.spent === 0 && none.api.panelKind === 'watchman' &&
        broke.state.watchman.settles === 0 && broke.rec.spent === 0 && broke.state.attention === 1.2 &&
        off.state.watchman.talks === 0 && off.api.panelKind === null &&
        s.settles === 0 && s.chais === 99999 && s.lastChai === '',
        `none ${none.state.watchman.settles}/${none.rec.spent} broke ${broke.rec.spent}/${broke.state.attention} off ${off.state.watchman.talks}`); }

    { const day = mk({ hour: 11, attention: 2 }); day.beside();
      const zed = mk({ zombie: true }); zed.beside();
      const swim = mk({ swimming: true }); swim.beside();
      const closer = mk({ punctureD: 1 }); closer.beside(3);
      const farther = mk({ punctureD: 4.4 }); farther.beside(3);
      const spent = mk({ watchman: { settles: 3, chais: 1, talks: 1, lastChai: '2026-12-26', lastTalk: '2026-12-26' } });
      spent.beside();
      const spentStars = mk({ attention: 1.5,
        watchman: { settles: 3, chais: 1, talks: 1, lastChai: '2026-12-26', lastTalk: '2026-12-26' } });
      spentStars.beside();
      const night = mk(); night.beside(); night.wm.update(0.1, 'play');
      const solidsNight = night.rec.liveSolids.size;
      night.setHour(11); night.wm.update(0.1, 'play');
      const cabin = night.rec.scene.getObjectByName('watchman-cabin');
      ok('watchman: six till six only, gone in outbreak/swim, closer bench wins F, spent yields unless stars wait, cabin solid by day (run 130)',
        day.wm.nearest() === null && zed.wm.nearest() === null && swim.wm.nearest() === null &&
        closer.wm.nearest() === null && !!farther.wm.nearest() &&
        spent.wm.nearest() === null && !!spentStars.wm.nearest() &&
        !!cabin && solidsNight > 0 && night.rec.liveSolids.size > 0 &&
        night.rec.liveSolids.size < solidsNight,
        `day ${!!day.wm.nearest()} closer ${!!closer.wm.nearest()} spent ${!!spent.wm.nearest()} stars ${!!spentStars.wm.nearest()} solids ${solidsNight}->${night.rec.liveSolids.size}`); }

    { const m = mk(); m.beside(); m.wm.interact(); m.setHour(7); m.wm.update(0.1, 'play');
      const closedAtDawn = m.api.panelKind === null && m.state.watchman.talks === 0;
      const greet = mk(); greet.player.pos.x = greet.wm.at.x + 14; greet.player.pos.z = greet.wm.at.z;
      greet.player.pos.y = greet.wm.at.y; greet.wm.update(0.1, 'play'); greet.wm.update(0.1, 'play');
      const shy = mk(); shy.player.pos.x = shy.wm.at.x + 5; shy.player.pos.z = shy.wm.at.z;
      shy.player.pos.y = shy.wm.at.y; shy.wm.update(0.1, 'play');
      const future = mk({ watchman: { settles: 1, chais: 1, talks: 1, lastChai: '2026-12-27', lastTalk: '2026-12-27' } });
      future.beside();
      const part = mk({ attention: 2.4, watchman: { settles: 2, chais: 0, talks: 7, lastChai: '', lastTalk: '2026-12-26' } });
      part.beside();
      ok('watchman: panel closes at dawn; cabin greets passers-by once; future stamps clamp; prompt names stars+price, diary honest (run 130)',
        closedAtDawn &&
        greet.rec.say.filter(s2 => /watchman|ravi/i.test(s2)).length === 1 &&
        !shy.rec.say.some(s2 => /watchman|ravi/i.test(s2)) &&
        future.wm.nearest() === null && future.state.watchman.settles === 1 &&
        /360/.test(part.wm.promptText()) && /watchman|ravi/i.test(part.wm.diaryHtml()),
        `dawn ${closedAtDawn} greet ${greet.rec.say.length} prompt ${part.wm.promptText()}`); }

    // Run 131 hunt: the cabin keeps NIGHTS, not calendar days.
    { const small = mk({ hour: 1, day: '2026-12-27' }); small.beside(); small.wm.interact(); small.key('Digit2');
      const afterSmall = small.state.watchman.chais;
      small.setHour(22); small.wm.cd = 0; small.beside(); small.wm.interact(); small.key('Digit2');
      const eve = mk({ hour: 23, day: '2026-12-26' }); eve.beside(); eve.wm.interact(); eve.key('Digit2');
      eve.setDay('2026-12-27'); eve.setHour(1); eve.wm.cd = 0; eve.beside(); eve.wm.interact(); eve.key('Digit2');
      const across = mk({ hour: 23.98, day: '2026-12-26' }); across.beside(); across.wm.interact();
      across.setDay('2026-12-27'); across.setHour(0.5); across.key('Digit3');
      ok('watchman: chai/talk once a NIGHT across midnight, panel survives midnight (run 131)',
        afterSmall === 1 && small.state.watchman.chais === 2 &&
        eve.state.watchman.chais === 1 && across.state.watchman.talks === 1,
        `small ${afterSmall}->${small.state.watchman.chais} eve ${eve.state.watchman.chais} across ${across.state.watchman.talks}`); }

    { const full = mk({ energy: 100, comfort: 100 }); full.beside(); full.wm.interact(); full.key('Digit2');
      const claimants = Object.values(CLAIMS).flatMap(g => Object.keys(g));
      const yields = outbid({ watchman: { nearest: () => ({ d: 1 }) } }, 'puncture', 3);
      const apart = stallsSoFar({ watchman: { at: { x: 5, z: 6 } } });
      ok('watchman: full flask refused uncharged+unmarked; cabin in CLAIMS+STALLS so siblings yield and audit sees it (run 131)',
        full.state.watchman.chais === 0 && full.rec.spent === 0 && full.api.panelKind === 'watchman' &&
        claimants.includes('watchman') && yields && apart.some(a => a.x === 5 && a.z === 6),
        `full ${full.state.watchman.chais}/${full.rec.spent} claims ${claimants.includes('watchman')} yields ${yields} apart ${JSON.stringify(apart)}`); }
  }
}

// Run 132: The Parrot Astrologer — Velu anna, Raja picks the card.
{
  let paMod = null;
  try { paMod = await import('../src/parrot.js'); } catch { /* pre-feature */ }
  if (!paMod?.createParrot) {
    ok('parrot module exists (run 132)', false, 'src/parrot.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { Plaza: { x: 0, z: 0 }, 'Campus Entrance': { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 } };
      const state = { parrot: over.parrot ?? { fortunes: 0, feeds: 0, talks: 0, lastFortune: '', lastFeed: '', lastTalk: '' },
        muse: { met: over.met ?? 1, bond: 10 }, cash: over.cash ?? 500,
        energy: over.energy ?? 40, comfort: over.comfort ?? 40 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false,
        seat: null, swimming: !!over.swimming };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0,
        spent: 0, liveSolids: new Set(), scene: new THREE.Scene() };
      let nextSolid = 1;
      const api = { campus: over.campus ?? 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn),
        zombie: { active: !!over.zombie }, adda: { active: false },
        watchman: over.watchmanD != null ? { nearest: () => ({ d: over.watchmanD }) } : undefined,
        muse: { hearParrot: () => { if (!state.muse.met) return false; rec.heard++; return true; } } };
      let day = over.day ?? '2026-12-26'; let hour = over.hour ?? 11;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const pa = paMod.createParrot({ scene: rec.scene,
        world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
          removeSolid: h => rec.liveSolids.delete(h) },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => hour, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      api.parrot = pa;
      const beside = (d = 3) => { player.pos.x = pa.at.x + d; player.pos.z = pa.at.z; player.pos.y = pa.at.y; };
      const key = (code, o2 = {}) => { for (const fn of rec.handlers)
        fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...o2 }); };
      return { pa, state, player, rec, api, beside, key,
        setDay: d => { day = d; }, setHour: h => { hour = h; } };
    };

    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('parrot: mat on both campuses, diary (run 132)',
        !!m.pa.at && !!r.pa.at && /parrot|raja|velu/i.test(m.pa.diaryHtml()),
        `ec ${!!m.pa.at} rr ${!!r.pa.at}`); }

    { const m = mk(); m.beside(); m.pa.interact(); m.key('Digit1', { repeat: true });
      const held = m.state.parrot.fortunes;
      m.key('Digit1');
      const fortune = { n: m.state.parrot.fortunes, spent: m.rec.spent, comfort: m.state.comfort, bond: m.rec.heard };
      m.pa.cd = 0; m.beside(); m.pa.interact(); m.key('Digit1');
      const again = { n: m.state.parrot.fortunes, spent: m.rec.spent, panel: m.api.panelKind };
      m.key('Digit2');
      const feed = { n: m.state.parrot.feeds, spent: m.rec.spent };
      m.pa.cd = 0; m.beside(); m.pa.interact(); m.key('Digit3');
      ok('parrot: fortune card once a day priced, feed Raja, talk, held digit safe, bond+XP (run 132)',
        held === 0 && fortune.n === 1 && fortune.spent === 50 && fortune.comfort > 40 && fortune.bond >= 1 &&
        again.n === 1 && again.spent === 50 && again.panel === 'parrot' &&
        feed.n === 1 && feed.spent === 60 && m.state.parrot.talks === 1 && m.rec.xp > 0,
        `held ${held} fortune ${JSON.stringify(fortune)} again ${JSON.stringify(again)} feed ${JSON.stringify(feed)} talks ${m.state.parrot.talks}`); }

    { const broke = mk({ cash: 30 }); broke.beside(); broke.pa.interact(); broke.key('Digit1');
      const off = mk({ rewardsOff: true }); off.beside(); off.pa.interact(); off.key('Digit3');
      const s = paMod.sanitizeParrot({ fortunes: -2, feeds: 1e9, lastFortune: 'x' });
      ok('parrot: broke refused uncharged+unmarked panel stays; rewards-paused ends visit; sanitize (run 132)',
        broke.state.parrot.fortunes === 0 && broke.rec.spent === 0 && broke.api.panelKind === 'parrot' &&
        off.state.parrot.talks === 0 && off.api.panelKind === null &&
        s.fortunes === 0 && s.feeds === 99999 && s.lastFortune === '',
        `broke ${broke.state.parrot.fortunes}/${broke.rec.spent} off ${off.state.parrot.talks}`); }

    { const night = mk({ hour: 21 }); night.beside();
      const zed = mk({ zombie: true }); zed.beside();
      const swim = mk({ swimming: true }); swim.beside();
      const closer = mk({ watchmanD: 1 }); closer.beside(3);
      const farther = mk({ watchmanD: 4.4 }); farther.beside(3);
      const spent = mk({ parrot: { fortunes: 3, feeds: 1, talks: 1, lastFortune: '2026-12-26', lastFeed: '2026-12-26', lastTalk: '2026-12-26' } });
      spent.beside();
      const day = mk(); day.beside(); day.pa.update(0.1, 'play');
      const solidsDay = day.rec.liveSolids.size;
      day.setHour(21); day.pa.update(0.1, 'play');
      const mat = day.rec.scene.getObjectByName('parrot-mat');
      ok('parrot: nine till seven only, gone in outbreak/swim, closer cabin wins F, spent yields, mat solid by day only (run 132)',
        night.pa.nearest() === null && zed.pa.nearest() === null && swim.pa.nearest() === null &&
        closer.pa.nearest() === null && !!farther.pa.nearest() &&
        spent.pa.nearest() === null && !!mat && solidsDay > 0 && day.rec.liveSolids.size === 0,
        `night ${!!night.pa.nearest()} closer ${!!closer.pa.nearest()} spent ${!!spent.pa.nearest()} solids ${solidsDay}->${day.rec.liveSolids.size}`); }

    { const m = mk({ hour: 18.9 }); m.beside(); m.pa.interact(); m.setHour(19.1); m.pa.update(0.1, 'play');
      const closedAtDusk = m.api.panelKind === null && m.state.parrot.talks === 0;
      const greet = mk(); greet.player.pos.x = greet.pa.at.x + 14; greet.player.pos.z = greet.pa.at.z;
      greet.player.pos.y = greet.pa.at.y; greet.pa.update(0.1, 'play'); greet.pa.update(0.1, 'play');
      const shy = mk(); shy.player.pos.x = shy.pa.at.x + 5; shy.player.pos.z = shy.pa.at.z;
      shy.player.pos.y = shy.pa.at.y; shy.pa.update(0.1, 'play');
      const future = mk({ parrot: { fortunes: 1, feeds: 1, talks: 1, lastFortune: '2026-12-27', lastFeed: '2026-12-27', lastTalk: '2026-12-27' } });
      future.beside();
      const claimants = Object.values(CLAIMS).flatMap(g => Object.keys(g));
      const yields = outbid({ parrot: { nearest: () => ({ d: 1 }) } }, 'watchman', 3);
      const apart = stallsSoFar({ parrot: { at: { x: 5, z: 6 } } });
      ok('parrot: panel closes at seven; greets passers-by once; future stamps clamp; in CLAIMS+STALLS (run 132)',
        closedAtDusk &&
        greet.rec.say.filter(s2 => /parrot|raja|velu/i.test(s2)).length === 1 &&
        !shy.rec.say.some(s2 => /parrot|raja|velu/i.test(s2)) &&
        future.pa.nearest() === null && future.state.parrot.fortunes === 1 &&
        claimants.includes('parrot') && yields && apart.some(a => a.x === 5 && a.z === 6),
        `dusk ${closedAtDusk} greet ${greet.rec.say.length} claims ${claimants.includes('parrot')} yields ${yields}`); }

    // Run 133 hunt: seams around the mat.
    { const roof = mk(); roof.player.pos.x = roof.pa.at.x + 5; roof.player.pos.z = roof.pa.at.z;
      roof.player.pos.y = roof.pa.at.y + 12; roof.pa.update(0.1, 'play');
      roof.player.pos.x = roof.pa.at.x + 14; roof.player.pos.y = roof.pa.at.y;
      roof.pa.update(0.1, 'play');
      const spentBusy = mk({ parrot: { fortunes: 1, feeds: 1, talks: 1,
        lastFortune: '2026-12-26', lastFeed: '2026-12-26', lastTalk: '2026-12-26' } });
      spentBusy.api.adda.active = true;
      const diary = spentBusy.pa.diaryHtml();
      ok('parrot hunt: roof pass does not eat the greeting; spent diary outranks busy (run 133)',
        roof.rec.say.filter(s2 => /parrot|raja|velu/i.test(s2)).length === 1 &&
        /complete consultation/i.test(diary) && !/spoken for/i.test(diary),
        `roof greet ${roof.rec.say.length} diary ${diary.slice(-160)}`); }

    { const mid = mk({ hour: 18.9 }); mid.beside(); mid.pa.interact();
      mid.setDay('2026-12-27'); mid.setHour(11); mid.key('Digit3');
      const zed = mk(); zed.beside(); zed.pa.interact(); zed.api.zombie.active = true;
      zed.pa.update(0.1, 'play'); zed.key('Digit1');
      const part = mk(); part.beside(); part.pa.interact(); part.key('Digit4'); part.key('Digit9');
      const straySafe = part.api.panelKind === 'parrot' && part.state.parrot.fortunes === 0;
      part.key('Digit1'); part.pa.cd = 0; part.beside();
      const prompt = part.pa.promptText();
      ok('parrot hunt: midnight/outbreak behind panel lands nothing; stray digits safe; partial prompt honest (run 133)',
        mid.state.parrot.talks === 0 && mid.api.panelKind === null &&
        zed.state.parrot.fortunes === 0 && zed.rec.spent === 0 && zed.api.panelKind === null &&
        straySafe && /groundnuts/.test(prompt) && /mat talk/.test(prompt) && !/picks your card/.test(prompt),
        `mid talks ${mid.state.parrot.talks} zed ${zed.state.parrot.fortunes}/${zed.rec.spent} stray ${straySafe} prompt ${prompt}`); }
  }
}


// Run 134: The Flower Akka — Selvi's dawn jasmine basket.
{
  let flMod = null;
  try { flMod = await import('../src/flower.js'); } catch { /* pre-feature */ }
  if (!flMod?.createFlower) {
    ok('flower module exists (run 134)', false, 'src/flower.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { 'Campus Entrance': { x: 0, z: 0 }, Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 } };
      const state = { flower: over.flower ?? { strands: 0, strings: 0, talks: 0, lastStrand: '', lastString: '', lastTalk: '' },
        muse: { met: over.met ?? 1, bond: 10 }, cash: over.cash ?? 500, comfort: over.comfort ?? 40 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: !!over.swimming };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, spent: 0, liveSolids: new Set(), scene: new THREE.Scene() };
      let nextSolid = 1;
      const api = { campus: over.campus ?? 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn), zombie: { active: !!over.zombie }, adda: { active: false },
        parrot: over.parrotD != null ? { nearest: () => ({ d: over.parrotD }) } : undefined,
        muse: { hearFlower: () => { if (!state.muse.met) return false; rec.heard++; return true; } } };
      let day = over.day ?? '2026-12-26'; let hour = over.hour ?? 8;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const fl = flMod.createFlower({ scene: rec.scene, world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
          removeSolid: h => rec.liveSolids.delete(h) },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => hour, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      api.flower = fl;
      const beside = (d = 3) => { player.pos.x = fl.at.x + d; player.pos.z = fl.at.z; player.pos.y = fl.at.y; };
      const key = (code, o2 = {}) => { for (const fn of rec.handlers)
        fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...o2 }); };
      return { fl, state, player, rec, api, beside, key, setDay: d => { day = d; }, setHour: h => { hour = h; } };
    };
    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('flower: basket on both campuses, diary (run 134)',
        !!m.fl.at && !!r.fl.at && /flower|jasmine|selvi/i.test(m.fl.diaryHtml()), `ec ${!!m.fl.at} rr ${!!r.fl.at}`); }
    { const m = mk(); m.beside(); m.fl.interact(); m.key('Digit1', { repeat: true });
      const held = m.state.flower.strands; m.key('Digit1');
      const strand = { n: m.state.flower.strands, spent: m.rec.spent, comfort: m.state.comfort, bond: m.rec.heard };
      m.fl.cd = 0; m.beside(); m.fl.interact(); m.key('Digit1');
      const again = { n: m.state.flower.strands, spent: m.rec.spent, panel: m.api.panelKind };
      m.key('Digit2'); const strung = { n: m.state.flower.strings, spent: m.rec.spent };
      m.fl.cd = 0; m.beside(); m.fl.interact(); m.key('Digit3');
      ok('flower: jasmine strand once a day priced, string marigolds, talk, held digit safe, bond+XP (run 134)',
        held === 0 && strand.n === 1 && strand.spent === 30 && strand.comfort > 40 && strand.bond >= 1 &&
        again.n === 1 && again.spent === 30 && again.panel === 'flower' &&
        strung.n === 1 && strung.spent === 30 && m.state.flower.talks === 1 && m.rec.xp > 0,
        `held ${held} strand ${JSON.stringify(strand)} again ${JSON.stringify(again)} strung ${JSON.stringify(strung)} talks ${m.state.flower.talks}`); }
    { const broke = mk({ cash: 10 }); broke.beside(); broke.fl.interact(); broke.key('Digit1');
      const off = mk({ rewardsOff: true }); off.beside(); off.fl.interact(); off.key('Digit3');
      const s = flMod.sanitizeFlower({ strands: -2, strings: 1e9, lastStrand: 'x' });
      ok('flower: broke refused uncharged+unmarked panel stays; rewards-paused ends visit; sanitize (run 134)',
        broke.state.flower.strands === 0 && broke.rec.spent === 0 && broke.api.panelKind === 'flower' &&
        off.state.flower.talks === 0 && off.api.panelKind === null &&
        s.strands === 0 && s.strings === 99999 && s.lastStrand === '',
        `broke ${broke.state.flower.strands}/${broke.rec.spent} off ${off.state.flower.talks}`); }
    { const noon = mk({ hour: 13 }); noon.beside();
      const zed = mk({ zombie: true }); zed.beside();
      const swim = mk({ swimming: true }); swim.beside();
      const closer = mk({ parrotD: 1 }); closer.beside(3);
      const farther = mk({ parrotD: 4.4 }); farther.beside(3);
      const spent = mk({ flower: { strands: 3, strings: 1, talks: 1, lastStrand: '2026-12-26', lastString: '2026-12-26', lastTalk: '2026-12-26' } });
      spent.beside();
      const day = mk(); day.beside(); day.fl.update(0.1, 'play');
      const solidsDay = day.rec.liveSolids.size;
      day.setHour(13); day.fl.update(0.1, 'play');
      const basket = day.rec.scene.getObjectByName('flower-basket');
      ok('flower: six till noon only, gone in outbreak/swim, closer mat wins F, spent yields, basket solid by morning only (run 134)',
        noon.fl.nearest() === null && zed.fl.nearest() === null && swim.fl.nearest() === null &&
        closer.fl.nearest() === null && !!farther.fl.nearest() &&
        spent.fl.nearest() === null && !!basket && solidsDay > 0 && day.rec.liveSolids.size === 0,
        `noon ${!!noon.fl.nearest()} closer ${!!closer.fl.nearest()} spent ${!!spent.fl.nearest()} solids ${solidsDay}->${day.rec.liveSolids.size}`); }
    { const m = mk({ hour: 11.9 }); m.beside(); m.fl.interact(); m.setHour(12.1); m.fl.update(0.1, 'play');
      const closedAtNoon = m.api.panelKind === null && m.state.flower.talks === 0;
      const greet = mk(); greet.player.pos.x = greet.fl.at.x + 14; greet.player.pos.z = greet.fl.at.z;
      greet.player.pos.y = greet.fl.at.y; greet.fl.update(0.1, 'play'); greet.fl.update(0.1, 'play');
      const roof = mk(); roof.player.pos.x = roof.fl.at.x + 5; roof.player.pos.z = roof.fl.at.z;
      roof.player.pos.y = roof.fl.at.y + 12; roof.fl.update(0.1, 'play');
      roof.player.pos.x = roof.fl.at.x + 14; roof.player.pos.y = roof.fl.at.y; roof.fl.update(0.1, 'play');
      const future = mk({ flower: { strands: 1, strings: 1, talks: 1, lastStrand: '2026-12-27', lastString: '2026-12-27', lastTalk: '2026-12-27' } });
      future.beside();
      const claimants = Object.values(CLAIMS).flatMap(g => Object.keys(g));
      const yields = outbid({ flower: { nearest: () => ({ d: 1 }) } }, 'parrot', 3);
      const apart = stallsSoFar({ flower: { at: { x: 5, z: 6 } } });
      const spentBusy = mk({ flower: { strands: 1, strings: 1, talks: 1, lastStrand: '2026-12-26', lastString: '2026-12-26', lastTalk: '2026-12-26' } });
      spentBusy.api.adda.active = true;
      const diary = spentBusy.fl.diaryHtml();
      ok('flower: panel closes at noon; greets once, roof pass safe; future clamp; CLAIMS+STALLS; spent diary outranks busy (run 134)',
        closedAtNoon &&
        greet.rec.say.filter(s2 => /flower|jasmine|selvi/i.test(s2)).length === 1 &&
        roof.rec.say.filter(s2 => /flower|jasmine|selvi/i.test(s2)).length === 1 &&
        future.fl.nearest() === null && future.state.flower.strands === 1 &&
        claimants.includes('flower') && yields && apart.some(a => a.x === 5 && a.z === 6) &&
        /complete morning/i.test(diary) && !/spoken for/i.test(diary),
        `noon ${closedAtNoon} greet ${greet.rec.say.length} roof ${roof.rec.say.length} claims ${claimants.includes('flower')} yields ${yields} diary ${diary.slice(-120)}`); }
    { const mid = mk({ hour: 11.9 }); mid.beside(); mid.fl.interact();
      mid.setDay('2026-12-27'); mid.setHour(8); mid.key('Digit3');
      const zed = mk(); zed.beside(); zed.fl.interact(); zed.api.zombie.active = true;
      zed.fl.update(0.1, 'play'); zed.key('Digit1');
      const part = mk(); part.beside(); part.fl.interact(); part.key('Digit4'); part.key('Digit9');
      const straySafe = part.api.panelKind === 'flower' && part.state.flower.strands === 0;
      part.key('Digit1'); part.fl.cd = 0; part.beside();
      const prompt = part.fl.promptText();
      ok('flower: midnight/outbreak behind panel lands nothing; stray digits safe; partial prompt honest (run 134)',
        mid.state.flower.talks === 0 && mid.api.panelKind === null &&
        zed.state.flower.strands === 0 && zed.rec.spent === 0 && zed.api.panelKind === null &&
        straySafe && /marigold/i.test(prompt) && /basket talk/i.test(prompt) && !/jasmine strand/i.test(prompt),
        `mid talks ${mid.state.flower.talks} zed ${zed.state.flower.strands}/${zed.rec.spent} stray ${straySafe} prompt ${prompt}`); }
  }
}


// Run 135: Flower interplay hunt — greeting lane, diary partials, frame
// solid, interior-prop feet, solids spawning around the player, parakeet
// dawn greeting height/found-it.
{
  const flMod = await import('../src/flower.js');
  const paMod = await import('../src/parrot.js');
  const wmMod = await import('../src/watchman.js');
  const pkMod = await import('../src/parakeets.js');
  const ipMod = await import('../src/interplay.js');
  const mk = (create, over = {}) => {
    const places = { 'Campus Entrance': { x: 0, z: 0 }, Plaza: { x: 0, z: 0 },
      'PES Lawn': { x: 0, z: 0 }, 'PESU Library': { x: 0, z: 0 } };
    const state = { muse: { met: 1, bond: 10 }, cash: 500, comfort: 40, attention: 0, ...over.state };
    const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: false };
    const rec = { say: [], solids: [], scene: new THREE.Scene() };
    const api = { campus: 'ec', panelOpen: false, panelKind: null,
      rewardsOff: () => false, gainXp() {}, spend: n => state.cash >= n,
      onPanelClose() {}, zombie: { active: false }, muse: {} };
    if (over.greetAt != null) api.__greetAt = over.greetAt;
    let hour = over.hour ?? 8;
    const sys = create({ scene: rec.scene, world: { roads: [], areas: [] },
      spatial: { groundAt: () => 0, solidAt: over.solidAt ?? (() => -1), collide() {},
        addSolid: (c, y0, y1) => { const h = { c, y0, y1 }; rec.solids.push(h); return h; },
        removeSolid: h => { rec.solids = rec.solids.filter(s2 => s2 !== h); } },
      player, api, state, save() {}, say: t2 => rec.say.push(t2),
      openPanel: k => { api.panelKind = k; api.panelOpen = true; },
      closePanel: () => { api.panelKind = null; api.panelOpen = false; },
      place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
      getHour: () => hour, today: () => '2026-12-26' });
    return { sys, state, player, rec, api, setHour: h => { hour = h; } };
  };
  { // Diary partials: an act done today is not offered again in the diary.
    const fl = mk(flMod.createFlower, { state: { flower: { strands: 1, strings: 0, talks: 0,
      lastStrand: '2026-12-26', lastString: '', lastTalk: '' } } });
    const pa = mk(paMod.createParrot, { hour: 11, state: { parrot: { fortunes: 1, feeds: 0, talks: 0,
      lastFortune: '2026-12-26', lastFeed: '', lastTalk: '' } } });
    const wm = mk(wmMod.createWatchman, { hour: 22, state: { watchman: { settles: 0, chais: 1, talks: 0,
      lastChai: '2026-12-26', lastTalk: '' } } });
    const fd = fl.sys.diaryHtml(), pd = pa.sys.diaryHtml(), wd = wm.sys.diaryHtml();
    ok('flower hunt: diary open-now line names only what is left today (run 135)',
      !/wear a jasmine strand/.test(fd) && /marigold/i.test(fd) && /basket talk/i.test(fd) &&
      !/pick your card/.test(pd) && /groundnut/i.test(pd) &&
      !/share the flask/.test(wd) && /walk a round|night talk/i.test(wd),
      `fl ${fd.slice(-140)} | pa ${pd.slice(-120)} | wm ${wd.slice(-120)}`); }
  { // Greeting lane: one toast at a time; a deferred greeting is not marked seen.
    const laneApi = {};
    const lane = ipMod.greetingLane;
    const first = lane?.(laneApi, 100000), second = lane?.(laneApi, 100500),
      later = lane?.(laneApi, 102000);
    const busyLane = mk(flMod.createFlower, { greetAt: Date.now() });
    busyLane.player.pos = { x: busyLane.sys.at.x + 14, y: busyLane.sys.at.y, z: busyLane.sys.at.z };
    busyLane.sys.update(0.1, 'play');
    const deferred = busyLane.rec.say.length;
    busyLane.api.__greetAt = Date.now() - 10000;
    busyLane.sys.update(0.1, 'play');
    ok('flower hunt: greetings queue on one lane instead of stomping the toast (run 135)',
      first === true && second === false && later === true &&
      deferred === 0 && busyLane.rec.say.length === 1,
      `lane ${first}/${second}/${later} deferred ${deferred} then ${busyLane.rec.say.length}`); }
  { // Frame solid + solids never spawn around the player.
    const m = mk(flMod.createFlower);
    m.player.pos = { x: m.sys.at.x - 0.5, y: m.sys.at.y, z: m.sys.at.z }; // in the basket spot
    m.sys.update(0.1, 'play');
    const spawnedOnPlayer = m.rec.solids.length;
    m.player.pos.x = m.sys.at.x + 6;
    m.sys.update(0.1, 'play');
    const frame = m.rec.solids.some(h => Math.abs(h.c[0] - (m.sys.at.x + 1.05)) < 0.01 &&
      Math.abs(h.c[1] - (m.sys.at.z + 0.75)) < 0.01 && h.c[2] >= 0.45);
    ok('flower hunt: jasmine frame is solid; basket solids wait till the player steps out (run 135)',
      spawnedOnPlayer === 0 && m.rec.solids.length >= 8 && frame,
      `onPlayer ${spawnedOnPlayer} solids ${m.rec.solids.length} frame ${frame}`); }
  { // Interior props are placement-sampled: a solid under the sign pole moves the basket.
    const pole = { x: 14 - 1.9, z: -8 - 0.8 };
    const m = mk(flMod.createFlower, { solidAt: (x, z) =>
      Math.hypot(x - pole.x, z - pole.z) < 0.3 ? 1 : -1 });
    const at = m.sys.at;
    const poleClear = at && Math.hypot(at.x - 1.9 - pole.x, at.z - 0.8 - pole.z) >= 0.3;
    ok('flower hunt: sign pole / student / frame feet are sampled, not just the rim (run 135)',
      !!at && poleClear, `at ${at?.x},${at?.z} poleClear ${poleClear}`); }
  { // Parakeets: roof pass and found-it must not eat / refire the dawn greeting.
    const roof = mk(pkMod.createParakeets, { hour: 7 });
    roof.player.pos = { x: roof.sys.at.x + 12, y: roof.sys.at.y + 12, z: roof.sys.at.z };
    roof.sys.update(0.1, 'play');
    const roofSaid = roof.rec.say.length;
    roof.player.pos.y = roof.sys.at.y;
    roof.sys.update(0.1, 'play');
    const found = mk(pkMod.createParakeets, { hour: 7 });
    found.player.pos = { x: found.sys.at.x + 4, y: found.sys.at.y, z: found.sys.at.z };
    found.sys.update(0.1, 'play');
    found.player.pos.x = found.sys.at.x + 12;
    found.sys.update(0.1, 'play');
    ok('flower hunt: parakeet dawn greeting is height-gated and found-it safe (run 135)',
      roofSaid === 0 && roof.rec.say.length === 1 && found.rec.say.length === 0,
      `roof ${roofSaid}->${roof.rec.say.length} found ${found.rec.say.length}`); }
}

// Run 136: The Pani Puri Cart — Bhaskar bhaiya's evening cart.
{
  let puMod = null;
  try { puMod = await import('../src/puri.js'); } catch { /* pre-feature */ }
  if (!puMod?.createPuri) {
    ok('puri module exists (run 136)', false, 'src/puri.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 }, 'Campus Entrance': { x: 0, z: 0 } };
      const state = { puri: over.puri ?? { plates: 0, crushes: 0, talks: 0, lastPlate: '', lastCrush: '', lastTalk: '' },
        muse: { met: over.met ?? 1, bond: 10 }, cash: over.cash ?? 500, comfort: over.comfort ?? 40, hunger: over.hunger ?? 40 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: !!over.swimming };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, spent: 0, liveSolids: new Set(), scene: new THREE.Scene() };
      let nextSolid = 1;
      const api = { campus: over.campus ?? 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn), zombie: { active: !!over.zombie }, adda: { active: false },
        flower: over.flowerD != null ? { nearest: () => ({ d: over.flowerD }) } : undefined,
        muse: { hearPuri: () => { if (!state.muse.met) return false; rec.heard++; return true; } } };
      let day = over.day ?? '2026-12-26'; let hour = over.hour ?? 18;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const pu = puMod.createPuri({ scene: rec.scene, world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
          removeSolid: h => rec.liveSolids.delete(h) },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => hour, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      api.puri = pu;
      const beside = (d = 3) => { player.pos.x = pu.at.x + d; player.pos.z = pu.at.z; player.pos.y = pu.at.y; };
      const key = (code, o2 = {}) => { for (const fn of rec.handlers)
        fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...o2 }); };
      return { pu, state, player, rec, api, beside, key, setDay: d => { day = d; }, setHour: h => { hour = h; } };
    };
    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('puri: cart on both campuses, diary (run 136)',
        !!m.pu.at && !!r.pu.at && /puri|bhaskar/i.test(m.pu.diaryHtml()), `ec ${!!m.pu.at} rr ${!!r.pu.at}`); }
    { const m = mk(); m.beside(); m.pu.interact(); m.key('Digit1', { repeat: true });
      const held = m.state.puri.plates; m.key('Digit1');
      const plate = { n: m.state.puri.plates, spent: m.rec.spent, hunger: m.state.hunger, bond: m.rec.heard };
      m.pu.cd = 0; m.beside(); m.pu.interact(); m.key('Digit1');
      const again = { n: m.state.puri.plates, spent: m.rec.spent, panel: m.api.panelKind };
      m.key('Digit2'); const crushed = { n: m.state.puri.crushes, spent: m.rec.spent };
      m.pu.cd = 0; m.beside(); m.pu.interact(); m.key('Digit3');
      ok('puri: plate once a day priced+feeds, crush puris, talk, held digit safe, bond+XP (run 136)',
        held === 0 && plate.n === 1 && plate.spent === 40 && plate.hunger > 40 && plate.bond >= 1 &&
        again.n === 1 && again.spent === 40 && again.panel === 'puri' &&
        crushed.n === 1 && crushed.spent === 40 && m.state.puri.talks === 1 && m.rec.xp > 0,
        `held ${held} plate ${JSON.stringify(plate)} again ${JSON.stringify(again)} talks ${m.state.puri.talks}`); }
    { const broke = mk({ cash: 10 }); broke.beside(); broke.pu.interact(); broke.key('Digit1');
      const full = mk({ hunger: 100 }); full.beside(); full.pu.interact(); full.key('Digit1');
      const off = mk({ rewardsOff: true }); off.beside(); off.pu.interact(); off.key('Digit3');
      const s = puMod.sanitizePuri({ plates: -2, crushes: 1e9, lastPlate: 'x' });
      ok('puri: broke/full refused uncharged+unmarked panel stays; rewards-paused ends visit; sanitize (run 136)',
        broke.state.puri.plates === 0 && broke.rec.spent === 0 && broke.api.panelKind === 'puri' &&
        full.state.puri.plates === 0 && full.rec.spent === 0 && full.api.panelKind === 'puri' &&
        off.state.puri.talks === 0 && off.api.panelKind === null &&
        s.plates === 0 && s.crushes === 99999 && s.lastPlate === '',
        `broke ${broke.state.puri.plates}/${broke.rec.spent} full ${full.state.puri.plates}/${full.rec.spent}`); }
    { const noon = mk({ hour: 12 }); noon.beside();
      const zed = mk({ zombie: true }); zed.beside();
      const swim = mk({ swimming: true }); swim.beside();
      const closer = mk({ flowerD: 1 }); closer.beside(3);
      const farther = mk({ flowerD: 4.4 }); farther.beside(3);
      const spent = mk({ puri: { plates: 3, crushes: 1, talks: 1, lastPlate: '2026-12-26', lastCrush: '2026-12-26', lastTalk: '2026-12-26' } });
      spent.beside();
      const eve = mk(); eve.beside(); eve.pu.update(0.1, 'play');
      const solidsEve = eve.rec.liveSolids.size;
      eve.setHour(22); eve.pu.update(0.1, 'play');
      const cart = eve.rec.scene.getObjectByName('puri-cart');
      ok('puri: four till half nine only, gone in outbreak/swim, closer basket wins F, spent yields, cart solid by evening only (run 136)',
        noon.pu.nearest() === null && zed.pu.nearest() === null && swim.pu.nearest() === null &&
        closer.pu.nearest() === null && !!farther.pu.nearest() &&
        spent.pu.nearest() === null && !!cart && solidsEve > 0 && eve.rec.liveSolids.size === 0,
        `noon ${!!noon.pu.nearest()} closer ${!!closer.pu.nearest()} solids ${solidsEve}->${eve.rec.liveSolids.size}`); }
    { const m = mk({ hour: 21.4 }); m.beside(); m.pu.interact(); m.setHour(21.6); m.pu.update(0.1, 'play');
      const closedLate = m.api.panelKind === null && m.state.puri.talks === 0;
      const greet = mk(); greet.player.pos.x = greet.pu.at.x + 14; greet.player.pos.z = greet.pu.at.z;
      greet.player.pos.y = greet.pu.at.y; greet.pu.update(0.1, 'play'); greet.pu.update(0.1, 'play');
      const roof = mk(); roof.player.pos.x = roof.pu.at.x + 5; roof.player.pos.z = roof.pu.at.z;
      roof.player.pos.y = roof.pu.at.y + 12; roof.pu.update(0.1, 'play');
      roof.player.pos.x = roof.pu.at.x + 14; roof.player.pos.y = roof.pu.at.y; roof.pu.update(0.1, 'play');
      const future = mk({ puri: { plates: 1, crushes: 1, talks: 1, lastPlate: '2026-12-27', lastCrush: '2026-12-27', lastTalk: '2026-12-27' } });
      future.beside();
      const claimants = Object.values(CLAIMS).flatMap(g => Object.keys(g));
      const yields = outbid({ puri: { nearest: () => ({ d: 1 }) } }, 'flower', 3);
      const apart = stallsSoFar({ puri: { at: { x: 5, z: 6 } } });
      const spentBusy = mk({ puri: { plates: 1, crushes: 1, talks: 1, lastPlate: '2026-12-26', lastCrush: '2026-12-26', lastTalk: '2026-12-26' } });
      spentBusy.api.adda.active = true;
      const diary = spentBusy.pu.diaryHtml();
      ok('puri: panel closes at half nine; greets once, roof pass safe; future clamp; CLAIMS+STALLS; spent diary outranks busy (run 136)',
        closedLate &&
        greet.rec.say.filter(s2 => /puri|bhaskar/i.test(s2)).length === 1 &&
        roof.rec.say.filter(s2 => /puri|bhaskar/i.test(s2)).length === 1 &&
        future.pu.nearest() === null && future.state.puri.plates === 1 &&
        claimants.includes('puri') && yields && apart.some(a => a.x === 5 && a.z === 6) &&
        /complete evening/i.test(diary) && !/spoken for/i.test(diary),
        `late ${closedLate} greet ${greet.rec.say.length} roof ${roof.rec.say.length} claims ${claimants.includes('puri')} yields ${yields} diary ${diary.slice(-120)}`); }
    { const mid = mk({ hour: 21.4 }); mid.beside(); mid.pu.interact();
      mid.setDay('2026-12-27'); mid.setHour(18); mid.key('Digit3');
      const zed = mk(); zed.beside(); zed.pu.interact(); zed.api.zombie.active = true;
      zed.pu.update(0.1, 'play'); zed.key('Digit1');
      const part = mk(); part.beside(); part.pu.interact(); part.key('Digit4'); part.key('Digit9');
      const straySafe = part.api.panelKind === 'puri' && part.state.puri.plates === 0;
      part.key('Digit1'); part.pu.cd = 0; part.beside();
      const prompt = part.pu.promptText();
      ok('puri: midnight/outbreak behind panel lands nothing; stray digits safe; partial prompt honest (run 136)',
        mid.state.puri.talks === 0 && mid.api.panelKind === null &&
        zed.state.puri.plates === 0 && zed.rec.spent === 0 && zed.api.panelKind === null &&
        straySafe && /crush/i.test(prompt) && /cart talk/i.test(prompt) && !/plate of puris/i.test(prompt),
        `mid talks ${mid.state.puri.talks} zed ${zed.state.puri.plates}/${zed.rec.spent} stray ${straySafe} prompt ${prompt}`); }
  }
}


// Run 137 (garden pass 1): the greeting lane reaches the residents run 135
// left off it — bench, garden, lost, peacock, shaping, shelf, stars,
// fireflies. A greeting deferred by a busy lane stays unmarked and lands
// once the lane frees; it never stomps the toast or marks itself seen unread.
{
  const mods = {};
  for (const n of ['bench', 'garden', 'lost', 'peacock', 'shaping', 'shelf', 'stars', 'fireflies'])
    mods[n] = await import(`../src/${n}.js`);
  const mk = (create, over = {}) => {
    const state = { muse: { met: 1, bond: 10 }, cash: 500, comfort: 40, ...over.state };
    const player = { pos: { x: 400, y: 0, z: 400 }, vel: { x: 0, z: 0 }, time: 0,
      vehicle: null, flying: false, seat: null, swimming: false };
    const rec = { say: [], scene: new THREE.Scene() };
    const api = { campus: 'ec', panelOpen: false, panelKind: null, __greetAt: Date.now(),
      rewardsOff: () => false, gainXp() {}, spend: n => state.cash >= n,
      onPanelClose() {}, zombie: { active: false }, muse: {} };
    const sys = create({ scene: rec.scene, world: { roads: [], areas: [] },
      spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
        addSolid: (c, y0, y1) => ({ c, y0, y1 }), removeSolid() {} },
      player, api, state, save() {}, say: t2 => rec.say.push(t2), crowd: null,
      openPanel: k => { api.panelKind = k; api.panelOpen = true; },
      closePanel: () => { api.panelKind = null; api.panelOpen = false; },
      place: () => ({ x: 0, z: 0 }), sound: { blip() {} }, dialogueBusy: () => false,
      getHour: () => over.hour ?? 11, today: () => '2026-12-26' });
    player.pos = { x: sys.at.x + 12, y: sys.at.y, z: sys.at.z };
    return { sys, state, player, rec, api };
  };
  const cases = [
    ['bench', mods.bench.createBench, {}],
    ['garden', mods.garden.createGarden, {}],
    ['lost', mods.lost.createLost, {}],
    ['peacock', mods.peacock.createPeacock, { hour: 7 }],
    ['shaping', mods.shaping.createShaping, {}],
    ['shelf', mods.shelf.createShelf, {}],
    ['stars', mods.stars.createStars, { hour: 21 }],
    ['fireflies', mods.fireflies.createFireflies, { hour: 20 }],
  ];
  const results = cases.map(([name, create, over]) => {
    const m = mk(create, over);
    m.sys.update(0.1, 'play');
    const deferred = m.rec.say.length;
    m.api.__greetAt = Date.now() - 10000;
    m.sys.update(0.1, 'play');
    return `${name}:${deferred}->${m.rec.say.length}`;
  });
  ok('garden: every resident greeting queues on the lane, none stomps or self-marks (run 137)',
    results.every(r => r.endsWith(':0->1')), results.join(' '));
  { // The two word-from-yesterday greetings keep their persistent stamp
    // unspent while deferred, so the word is not eaten unread.
    const bench = mk(mods.bench.createBench, { state: { bench: { listened: 1, lastDay: '',
      pending: '', pendingChoice: -1, pendingDay: '', follow: 'aarav-exam',
      followChoice: 0, followDay: '2026-12-26', seenFollow: '' } } });
    bench.sys.update(0.1, 'play');
    const benchDeferred = bench.rec.say.length === 0 && bench.state.bench.seenFollow === '';
    bench.api.__greetAt = Date.now() - 10000;
    bench.sys.update(0.1, 'play');
    const shaping = mk(mods.shaping.createShaping, { state: { shaping: { shaped: 1,
      lastDay: '', pending: '', pendingDay: '', alive: 'lanterns',
      aliveDay: '2026-12-26', seenAlive: '' } } });
    shaping.sys.update(0.1, 'play');
    const shapingDeferred = shaping.rec.say.length === 0 && shaping.state.shaping.seenAlive === '';
    shaping.api.__greetAt = Date.now() - 10000;
    shaping.sys.update(0.1, 'play');
    ok('garden: bench follow-word and shaping alive-word wait for the lane unmarked (run 137)',
      benchDeferred && bench.rec.say.length === 1 && bench.state.bench.seenFollow === '2026-12-26' &&
      shapingDeferred && shaping.rec.say.length === 1 && shaping.state.shaping.seenAlive === '2026-12-26',
      `bench ${benchDeferred}/${bench.rec.say.length}/${bench.state.bench.seenFollow} shaping ${shapingDeferred}/${shaping.rec.say.length}/${shaping.state.shaping.seenAlive}`); }
}


// Run 138 (garden pass 2): spent in effect — a stall whose remaining
// acts are all state-gated (full stomach, full tank, fresh legs,
// mastered notes) must yield F like a spent one (puncture, run 129),
// not claim it with a panel that can only refuse. Six copies: puri,
// maggi, barber, cobbler, watchman, xerox.
{
  const mods = {};
  for (const n of ['puri', 'maggi', 'barber', 'cobbler', 'watchman', 'xerox'])
    mods[n] = await import(`../src/${n}.js`);
  const T = '2026-12-26';
  const mk = (create, hour, stamps, over = {}) => {
    const state = { muse: { met: 1, bond: 10 }, cash: 500, attention: 0,
      hunger: 100, thirst: 100, energy: 100, comfort: 100, ...over.state };
    const player = { pos: { x: 400, y: 0, z: 400 }, stamina: 100, exhausted: false,
      vehicle: null, flying: false, seat: null, swimming: false };
    const api = { campus: 'ec', panelOpen: false, panelKind: null,
      rewardsOff: () => false, gainXp() {}, spend: n => state.cash >= n,
      onPanelClose() {}, zombie: { active: false }, muse: {},
      academics: { SUBJECTS: [{ id: 'x', name: 'X' }], know: () => 100 } };
    const sys = create({ scene: new THREE.Scene(), world: { roads: [], areas: [] },
      spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
        addSolid: (c, y0, y1) => ({ c, y0, y1 }), removeSolid() {} },
      player, api, state, save() {}, say() {},
      openPanel: k => { api.panelKind = k; api.panelOpen = true; },
      closePanel: () => { api.panelKind = null; api.panelOpen = false; },
      place: () => ({ x: 0, z: 0 }), sound: { blip() {} }, dialogueBusy: () => false,
      getHour: () => hour, today: () => T });
    Object.assign(state[over.key], stamps);
    player.pos = { x: sys.at.x + 3, y: sys.at.y, z: sys.at.z };
    return { sys, state, player, api };
  };
  const cases = [
    ['puri', mods.puri.createPuri, 18, { lastCrush: T, lastTalk: T }],
    ['maggi', mods.maggi.createMaggi, 23, { lastListen: T }],
    ['barber', mods.barber.createBarber, 11, { lastCut: T, lastTalk: T }],
    ['cobbler', mods.cobbler.createCobbler, 11, { lastTalk: T }],
    ['watchman', mods.watchman.createWatchman, 22, { lastTalk: T }],
    ['xerox', mods.xerox.createXerox, 11, { lastQueue: T }],
  ];
  const results = cases.map(([name, create, hour, stamps]) => {
    const m = mk(create, hour, stamps, { key: name });
    return `${name}:${m.sys.nearest() ? 'claims' : 'yields'}`;
  });
  ok('garden: stall with only state-gated acts left yields F (run 138)',
    results.every(r => r.endsWith(':yields')), results.join(' '));
  { // One actionable act left still claims F, and prompt/diary stop
    // advertising the gated act beside it.
    const pu = mk(mods.puri.createPuri, 18, { lastTalk: T }, { key: 'puri' });
    const puPrompt = pu.sys.promptText(), puDiary = pu.sys.diaryHtml();
    const wm = mk(mods.watchman.createWatchman, 22, {}, { key: 'watchman' });
    const wmPrompt = wm.sys.promptText(), wmDiary = wm.sys.diaryHtml();
    const hungry = mk(mods.puri.createPuri, 18, { lastCrush: T, lastTalk: T },
      { key: 'puri', state: { hunger: 40 } });
    ok('garden: actionable act still claims F; prompt/diary drop the gated act (run 138)',
      !!pu.sys.nearest() && /crush/i.test(puPrompt) && !/plate of puris/i.test(puPrompt) &&
      !/eat a plate/i.test(puDiary) &&
      !!wm.sys.nearest() && /night talk/i.test(wmPrompt) && !/flask chai/i.test(wmPrompt) &&
      !/share the flask/i.test(wmDiary) && !!hungry.sys.nearest(),
      `pu ${puPrompt} | wm ${wmPrompt} | hungry ${!!hungry.sys.nearest()}`); }
}


// Run 139: The Morning Paper — Devaraj anna's dawn newspaper bundle.
{
  let npMod = null;
  try { npMod = await import('../src/paper.js'); } catch { /* pre-feature */ }
  if (!npMod?.createPaper) {
    ok('paper module exists (run 139)', false, 'src/paper.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 }, 'Campus Entrance': { x: 0, z: 0 } };
      const state = { paper: over.paper ?? { papers: 0, folds: 0, talks: 0, lastPaper: '', lastFold: '', lastTalk: '' },
        muse: { met: over.met ?? 1, bond: 10 }, cash: over.cash ?? 500, comfort: over.comfort ?? 40, energy: over.energy ?? 40 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: !!over.swimming };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, spent: 0, liveSolids: new Set(), scene: new THREE.Scene() };
      let nextSolid = 1;
      const api = { campus: over.campus ?? 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn), zombie: { active: !!over.zombie }, adda: { active: false },
        flower: over.flowerD != null ? { nearest: () => ({ d: over.flowerD }) } : undefined,
        watchman: over.watchmanD != null ? { nearest: () => ({ d: over.watchmanD }) } : undefined,
        rangoli: over.rangoliD != null ? { nearest: () => ({ d: over.rangoliD }) } : undefined,
        parakeets: over.parakeetsD != null ? { nearest: () => ({ d: over.parakeetsD }) } : undefined,
        muse: { hearPaper: () => { if (!state.muse.met) return false; rec.heard++; return true; } } };
      let day = over.day ?? '2026-12-27'; let hour = over.hour ?? 6.5;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const np = npMod.createPaper({ scene: rec.scene, world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
          removeSolid: h => rec.liveSolids.delete(h) },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => hour, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      api.paper = np;
      const beside = (d = 3) => { player.pos.x = np.at.x + d; player.pos.z = np.at.z; player.pos.y = np.at.y; };
      const key = (code, o2 = {}) => { for (const fn of rec.handlers)
        fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...o2 }); };
      return { np, state, player, rec, api, beside, key, setDay: d => { day = d; }, setHour: h => { hour = h; } };
    };
    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('paper: bundle on both campuses, diary (run 139)',
        !!m.np.at && !!r.np.at && /paper|devaraj/i.test(m.np.diaryHtml()), `ec ${!!m.np.at} rr ${!!r.np.at}`); }
    { const m = mk(); m.beside(); m.np.interact(); m.key('Digit1', { repeat: true });
      const held = m.state.paper.papers; m.key('Digit1');
      const bought = { n: m.state.paper.papers, spent: m.rec.spent, comfort: m.state.comfort, bond: m.rec.heard };
      m.np.cd = 0; m.beside(); m.np.interact(); m.key('Digit1');
      const again = { n: m.state.paper.papers, spent: m.rec.spent, panel: m.api.panelKind };
      m.key('Digit2'); const folded = { n: m.state.paper.folds, spent: m.rec.spent };
      m.np.cd = 0; m.beside(); m.np.interact(); m.key('Digit3');
      ok('paper: paper once a day priced+read, fold inserts, dawn talk, held digit safe, bond+XP (run 139)',
        held === 0 && bought.n === 1 && bought.spent === 10 && bought.comfort > 40 && bought.bond >= 1 &&
        again.n === 1 && again.spent === 10 && again.panel === 'paper' &&
        folded.n === 1 && folded.spent === 10 && m.state.paper.talks === 1 && m.rec.xp > 0,
        `held ${held} bought ${JSON.stringify(bought)} again ${JSON.stringify(again)} talks ${m.state.paper.talks}`); }
    { const broke = mk({ cash: 5 }); broke.beside(); broke.np.interact(); broke.key('Digit1');
      const off = mk({ rewardsOff: true }); off.beside(); off.np.interact(); off.key('Digit3');
      const s = npMod.sanitizePaper({ papers: -2, folds: 1e9, lastPaper: 'x' });
      ok('paper: broke refused uncharged+unmarked panel stays; rewards-paused ends visit; sanitize (run 139)',
        broke.state.paper.papers === 0 && broke.rec.spent === 0 && broke.api.panelKind === 'paper' &&
        off.state.paper.talks === 0 && off.api.panelKind === null &&
        s.papers === 0 && s.folds === 99999 && s.lastPaper === '',
        `broke ${broke.state.paper.papers}/${broke.rec.spent}`); }
    { const noon = mk({ hour: 12 }); noon.beside();
      const zed = mk({ zombie: true }); zed.beside();
      const swim = mk({ swimming: true }); swim.beside();
      const closer = mk({ flowerD: 1 }); closer.beside(3);
      const farther = mk({ flowerD: 4.4 }); farther.beside(3);
      const spent = mk({ paper: { papers: 3, folds: 1, talks: 1, lastPaper: '2026-12-27', lastFold: '2026-12-27', lastTalk: '2026-12-27' } });
      spent.beside();
      const dawn = mk(); dawn.beside(); dawn.np.update(0.1, 'play');
      const solidsDawn = dawn.rec.liveSolids.size;
      dawn.setHour(10); dawn.np.update(0.1, 'play');
      const bundle = dawn.rec.scene.getObjectByName('morning-paper');
      ok('paper: five till nine only, gone in outbreak/swim, closer basket wins F, spent yields, bundle solid at dawn only (run 139)',
        noon.np.nearest() === null && zed.np.nearest() === null && swim.np.nearest() === null &&
        closer.np.nearest() === null && !!farther.np.nearest() &&
        spent.np.nearest() === null && !!bundle && solidsDawn > 0 && dawn.rec.liveSolids.size === 0,
        `noon ${!!noon.np.nearest()} closer ${!!closer.np.nearest()} solids ${solidsDawn}->${dawn.rec.liveSolids.size}`); }
    { const m = mk({ hour: 8.9 }); m.beside(); m.np.interact(); m.setHour(9.1); m.np.update(0.1, 'play');
      const closedLate = m.api.panelKind === null && m.state.paper.talks === 0;
      const greet = mk(); greet.player.pos.x = greet.np.at.x + 14; greet.player.pos.z = greet.np.at.z;
      greet.player.pos.y = greet.np.at.y; greet.np.update(0.1, 'play'); greet.np.update(0.1, 'play');
      const roof = mk(); roof.player.pos.x = roof.np.at.x + 5; roof.player.pos.z = roof.np.at.z;
      roof.player.pos.y = roof.np.at.y + 12; roof.np.update(0.1, 'play');
      roof.player.pos.x = roof.np.at.x + 14; roof.player.pos.y = roof.np.at.y; roof.np.update(0.1, 'play');
      const future = mk({ paper: { papers: 1, folds: 1, talks: 1, lastPaper: '2026-12-28', lastFold: '2026-12-28', lastTalk: '2026-12-28' } });
      future.beside();
      const claimants = Object.values(CLAIMS).flatMap(g => Object.keys(g));
      const yields = outbid({ paper: { nearest: () => ({ d: 1 }) } }, 'flower', 3);
      const apart = stallsSoFar({ paper: { at: { x: 5, z: 6 } } });
      const spentBusy = mk({ paper: { papers: 1, folds: 1, talks: 1, lastPaper: '2026-12-27', lastFold: '2026-12-27', lastTalk: '2026-12-27' } });
      spentBusy.api.adda.active = true;
      const diary = spentBusy.np.diaryHtml();
      ok('paper: panel closes at nine; greets once, roof pass safe; future clamp; CLAIMS+STALLS; spent diary outranks busy (run 139)',
        closedLate &&
        greet.rec.say.filter(s2 => /paper|devaraj/i.test(s2)).length === 1 &&
        roof.rec.say.filter(s2 => /paper|devaraj/i.test(s2)).length === 1 &&
        future.np.nearest() === null && future.state.paper.papers === 1 &&
        claimants.includes('paper') && yields && apart.some(a => a.x === 5 && a.z === 6) &&
        /complete morning/i.test(diary) && !/spoken for/i.test(diary),
        `late ${closedLate} greet ${greet.rec.say.length} roof ${roof.rec.say.length} claims ${claimants.includes('paper')} yields ${yields} diary ${diary.slice(-120)}`); }
    { const mid = mk({ hour: 8.9 }); mid.beside(); mid.np.interact();
      mid.setDay('2026-12-28'); mid.setHour(6.5); mid.key('Digit3');
      const zed = mk(); zed.beside(); zed.np.interact(); zed.api.zombie.active = true;
      zed.np.update(0.1, 'play'); zed.key('Digit1');
      const part = mk(); part.beside(); part.np.interact(); part.key('Digit4'); part.key('Digit9');
      const straySafe = part.api.panelKind === 'paper' && part.state.paper.papers === 0;
      part.key('Digit1'); part.np.cd = 0; part.beside();
      const prompt = part.np.promptText();
      ok('paper: midnight/outbreak behind panel lands nothing; stray digits safe; partial prompt honest (run 139)',
        mid.state.paper.talks === 0 && mid.api.panelKind === null &&
        zed.state.paper.papers === 0 && zed.rec.spent === 0 && zed.api.panelKind === null &&
        straySafe && /fold/i.test(prompt) && /dawn talk/i.test(prompt) && !/today's paper/i.test(prompt),
        `mid talks ${mid.state.paper.talks} zed ${zed.state.paper.papers}/${zed.rec.spent} stray ${straySafe} prompt ${prompt}`); }
  }
}


// Run 140: interplay hunt on the Morning Paper — dawn F-priority against
// the watchman (till six), rangoli and parakeets (dawn phases), greeting
// lane contention, diary before five, solids spawn-wait at five, panel
// walk-away, stat caps, load-slot panel close.
{
  let npMod = null;
  try { npMod = await import('../src/paper.js'); } catch { /* pre-feature */ }
  if (npMod?.createPaper) {
    const mk = (over = {}) => {
      const places = { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 }, 'Campus Entrance': { x: 0, z: 0 } };
      const state = { paper: over.paper ?? { papers: 0, folds: 0, talks: 0, lastPaper: '', lastFold: '', lastTalk: '' },
        muse: { met: 1, bond: 10 }, cash: over.cash ?? 500, comfort: over.comfort ?? 40, energy: over.energy ?? 40 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: false };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, spent: 0, liveSolids: new Set(), scene: new THREE.Scene() };
      let nextSolid = 1;
      const claimant = d => d != null ? { nearest: () => ({ d }) } : undefined;
      const api = { campus: 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => false, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn), zombie: { active: false }, adda: { active: false },
        watchman: claimant(over.watchmanD), rangoli: claimant(over.rangoliD),
        parakeets: claimant(over.parakeetsD), flower: claimant(over.flowerD),
        muse: { hearPaper: () => { rec.heard++; return true; } } };
      let day = '2026-12-27'; let hour = over.hour ?? 5.5;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const np = npMod.createPaper({ scene: rec.scene, world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
          removeSolid: h => rec.liveSolids.delete(h) },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => hour, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      api.paper = np;
      const beside = (d = 3) => { player.pos.x = np.at.x + d; player.pos.z = np.at.z; player.pos.y = np.at.y; };
      const key = code => { for (const fn of rec.handlers)
        fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' } }); };
      return { np, state, player, rec, api, beside, key, setHour: h => { hour = h; } };
    };
    { // 05:30: watchman still on, rangoli/parakeets in dawn phase — closer wins F, farther yields
      const wmNear = mk({ watchmanD: 1 }); wmNear.beside(3);
      const wmFar = mk({ watchmanD: 4.4 }); wmFar.beside(3);
      const rgNear = mk({ rangoliD: 1 }); rgNear.beside(3);
      const pkNear = mk({ parakeetsD: 1 }); pkNear.beside(3);
      const pkFar = mk({ parakeetsD: 4.4 }); pkFar.beside(3);
      ok('paper hunt: closer watchman/rangoli/parakeets win dawn F, farther yield (run 140)',
        wmNear.np.nearest() === null && !!wmFar.np.nearest() &&
        rgNear.np.nearest() === null && pkNear.np.nearest() === null && !!pkFar.np.nearest(),
        `wm ${!!wmNear.np.nearest()}/${!!wmFar.np.nearest()} rg ${!!rgNear.np.nearest()} pk ${!!pkNear.np.nearest()}/${!!pkFar.np.nearest()}`); }
    { // greeting lane busy at first sight: deferred unmarked, fires when lane frees, once
      const m = mk(); m.player.pos.x = m.np.at.x + 14; m.player.pos.z = m.np.at.z; m.player.pos.y = m.np.at.y;
      m.api.__greetAt = Date.now();
      m.np.update(0.1, 'play');
      const deferred = m.rec.say.length;
      m.api.__greetAt = Date.now() - 2000;
      m.np.update(0.1, 'play'); m.np.update(0.1, 'play');
      ok('paper hunt: dawn greeting defers on busy lane, lands once when free (run 140)',
        deferred === 0 && m.rec.say.filter(s2 => /devaraj/i.test(s2)).length === 1,
        `deferred ${deferred} say ${m.rec.say.length}`); }
    { // diary before five and after nine spent: names the return, never promises the bundle now
      const early = mk({ hour: 4 }); const dEarly = early.np.diaryHtml();
      const lateSpent = mk({ hour: 9.5, paper: { papers: 1, folds: 1, talks: 1, lastPaper: '2026-12-27', lastFold: '2026-12-27', lastTalk: '2026-12-27' } });
      const dLate = lateSpent.np.diaryHtml();
      ok('paper hunt: diary at four and spent after nine names return, no false promise (run 140)',
        /gone till five this morning/i.test(dEarly) && !/open now/i.test(dEarly) &&
        /gone till five tomorrow morning/i.test(dLate) && !/open now/i.test(dLate),
        `early ${dEarly.slice(-90)} late ${dLate.slice(-90)}`); }
    { // solids wait while the player stands in the footprint at five, land on step-out, go at nine
      const m = mk({ hour: 5.1 }); m.player.pos.x = m.np.at.x; m.player.pos.z = m.np.at.z; m.player.pos.y = m.np.at.y;
      m.np.update(0.1, 'play');
      const waiting = m.rec.liveSolids.size;
      m.beside(6); m.np.update(0.1, 'play');
      const landed = m.rec.liveSolids.size;
      m.player.pos.x = m.np.at.x; m.player.pos.z = m.np.at.z;
      m.setHour(9.1); m.np.update(0.1, 'play');
      ok('paper hunt: bundle solids wait for step-out at five, cycle home at nine (run 140)',
        waiting === 0 && landed > 0 && m.rec.liveSolids.size === 0,
        `solids ${waiting}->${landed}->${m.rec.liveSolids.size}`); }
    { // panel walk-away / vehicle mount closes it; digits after land nothing; caps hold
      const m = mk({ comfort: 99, energy: 99 }); m.beside(); m.np.interact();
      m.player.pos.x = m.np.at.x + 12; m.np.update(0.1, 'play');
      const walked = m.api.panelKind === null;
      m.key('Digit1');
      const nothingLanded = m.state.paper.papers === 0 && m.rec.spent === 0;
      m.np.cd = 0; m.beside(); m.np.interact(); m.key('Digit1'); m.key('Digit1');
      ok('paper hunt: walk-away closes panel, stray digit lands nothing, no double charge, caps hold (run 140)',
        walked && nothingLanded && m.state.paper.papers === 1 && m.rec.spent === 10 &&
        m.state.comfort <= 100 && m.state.energy <= 100,
        `walked ${walked} papers ${m.state.paper.papers} spent ${m.rec.spent} c/e ${m.state.comfort}/${m.state.energy}`); }
    { // load-slot: state object swapped under an open panel closes it, acts land on neither timeline
      const m = mk(); m.beside(); m.np.interact();
      m.state.paper = { papers: 7, folds: 0, talks: 0, lastPaper: '', lastFold: '', lastTalk: '' };
      m.np.update(0.1, 'play');
      const closed = m.api.panelKind === null;
      m.key('Digit3');
      ok('paper hunt: load-slot swap closes panel, digit lands on neither timeline (run 140)',
        closed && m.state.paper.talks === 0 && m.state.paper.papers === 7,
        `closed ${closed} talks ${m.state.paper.talks}`); }
  }
}


// Run 141: The Chess Corner — Murthy uncle's afternoon board by the plaza.
{
  let chMod = null;
  try { chMod = await import('../src/chess.js'); } catch { /* pre-feature */ }
  if (!chMod?.createChess) {
    ok('chess module exists (run 141)', false, 'src/chess.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 }, 'Campus Entrance': { x: 0, z: 0 } };
      const state = { chess: over.chess ?? { games: 0, kibits: 0, talks: 0, lastGame: '', lastKibit: '', lastTalk: '' },
        muse: { met: over.met ?? 1, bond: 10 }, cash: over.cash ?? 500, comfort: over.comfort ?? 40, energy: over.energy ?? 40 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: !!over.swimming };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, spent: 0, liveSolids: new Set(), scene: new THREE.Scene() };
      let nextSolid = 1;
      const claimant = d => d != null ? { nearest: () => ({ d }) } : undefined;
      const api = { campus: over.campus ?? 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn), zombie: { active: !!over.zombie }, adda: { active: false },
        puri: claimant(over.puriD), parrot: claimant(over.parrotD), tale: claimant(over.taleD),
        muse: { hearChess: () => { if (!state.muse.met) return false; rec.heard++; return true; } } };
      let day = over.day ?? '2026-12-27'; let hour = over.hour ?? 16.5;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const ch = chMod.createChess({ scene: rec.scene, world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
          removeSolid: h => rec.liveSolids.delete(h) },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => hour, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      api.chess = ch;
      const beside = (d = 3) => { player.pos.x = ch.at.x + d; player.pos.z = ch.at.z; player.pos.y = ch.at.y; };
      const key = (code, o2 = {}) => { for (const fn of rec.handlers)
        fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...o2 }); };
      return { ch, state, player, rec, api, beside, key, setDay: d => { day = d; }, setHour: h => { hour = h; } };
    };
    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('chess: corner on both campuses, diary (run 141)',
        !!m.ch.at && !!r.ch.at && /chess|murthy/i.test(m.ch.diaryHtml()), `ec ${!!m.ch.at} rr ${!!r.ch.at}`); }
    { const m = mk(); m.beside(); m.ch.interact(); m.key('Digit1', { repeat: true });
      const held = m.state.chess.games; m.key('Digit1');
      const played = { n: m.state.chess.games, spent: m.rec.spent, comfort: m.state.comfort, bond: m.rec.heard };
      m.ch.cd = 0; m.beside(); m.ch.interact(); m.key('Digit1');
      const again = { n: m.state.chess.games, spent: m.rec.spent, panel: m.api.panelKind };
      m.key('Digit2'); const kib = { n: m.state.chess.kibits, spent: m.rec.spent };
      m.ch.cd = 0; m.beside(); m.ch.interact(); m.key('Digit3');
      ok('chess: position once a day priced+played, kibitz, corner talk, held digit safe, bond+XP (run 141)',
        held === 0 && played.n === 1 && played.spent === 20 && played.comfort > 40 && played.bond >= 1 &&
        again.n === 1 && again.spent === 20 && again.panel === 'chess' &&
        kib.n === 1 && kib.spent === 20 && m.state.chess.talks === 1 && m.rec.xp > 0,
        `held ${held} played ${JSON.stringify(played)} again ${JSON.stringify(again)} talks ${m.state.chess.talks}`); }
    { const broke = mk({ cash: 5 }); broke.beside(); broke.ch.interact(); broke.key('Digit1');
      const off = mk({ rewardsOff: true }); off.beside(); off.ch.interact(); off.key('Digit3');
      const s = chMod.sanitizeChess({ games: -2, kibits: 1e9, lastGame: 'x' });
      ok('chess: broke refused uncharged+unmarked panel stays; rewards-paused ends visit; sanitize (run 141)',
        broke.state.chess.games === 0 && broke.rec.spent === 0 && broke.api.panelKind === 'chess' &&
        off.state.chess.talks === 0 && off.api.panelKind === null &&
        s.games === 0 && s.kibits === 99999 && s.lastGame === '',
        `broke ${broke.state.chess.games}/${broke.rec.spent}`); }
    { const morning = mk({ hour: 10 }); morning.beside();
      const zed = mk({ zombie: true }); zed.beside();
      const swim = mk({ swimming: true }); swim.beside();
      const closer = mk({ puriD: 1 }); closer.beside(3);
      const farther = mk({ puriD: 4.4 }); farther.beside(3);
      const spent = mk({ chess: { games: 3, kibits: 1, talks: 1, lastGame: '2026-12-27', lastKibit: '2026-12-27', lastTalk: '2026-12-27' } });
      spent.beside();
      const aft = mk(); aft.beside(); aft.ch.update(0.1, 'play');
      const solidsAft = aft.rec.liveSolids.size;
      aft.setHour(19.5); aft.ch.update(0.1, 'play');
      const corner = aft.rec.scene.getObjectByName('chess-corner');
      ok('chess: three till seven only, gone in outbreak/swim, closer cart wins F, spent yields, board solid in hours only (run 141)',
        morning.ch.nearest() === null && zed.ch.nearest() === null && swim.ch.nearest() === null &&
        closer.ch.nearest() === null && !!farther.ch.nearest() &&
        spent.ch.nearest() === null && !!corner && solidsAft > 0 && aft.rec.liveSolids.size === 0,
        `morning ${!!morning.ch.nearest()} closer ${!!closer.ch.nearest()} solids ${solidsAft}->${aft.rec.liveSolids.size}`); }
    { const m = mk({ hour: 18.9 }); m.beside(); m.ch.interact(); m.setHour(19.1); m.ch.update(0.1, 'play');
      const closedLate = m.api.panelKind === null && m.state.chess.talks === 0;
      const greet = mk(); greet.player.pos.x = greet.ch.at.x + 14; greet.player.pos.z = greet.ch.at.z;
      greet.player.pos.y = greet.ch.at.y; greet.ch.update(0.1, 'play'); greet.ch.update(0.1, 'play');
      const roof = mk(); roof.player.pos.x = roof.ch.at.x + 5; roof.player.pos.z = roof.ch.at.z;
      roof.player.pos.y = roof.ch.at.y + 12; roof.ch.update(0.1, 'play');
      roof.player.pos.x = roof.ch.at.x + 14; roof.player.pos.y = roof.ch.at.y; roof.ch.update(0.1, 'play');
      const future = mk({ chess: { games: 1, kibits: 1, talks: 1, lastGame: '2026-12-28', lastKibit: '2026-12-28', lastTalk: '2026-12-28' } });
      future.beside();
      const claimants = Object.values(CLAIMS).flatMap(g => Object.keys(g));
      const yields = outbid({ chess: { nearest: () => ({ d: 1 }) } }, 'puri', 3);
      const apart = stallsSoFar({ chess: { at: { x: 5, z: 6 } } });
      const spentBusy = mk({ chess: { games: 1, kibits: 1, talks: 1, lastGame: '2026-12-27', lastKibit: '2026-12-27', lastTalk: '2026-12-27' } });
      spentBusy.api.adda.active = true;
      const diary = spentBusy.ch.diaryHtml();
      ok('chess: panel closes at seven; greets once, roof pass safe; future clamp; CLAIMS+STALLS; spent diary outranks busy (run 141)',
        closedLate &&
        greet.rec.say.filter(s2 => /chess|murthy/i.test(s2)).length === 1 &&
        roof.rec.say.filter(s2 => /chess|murthy/i.test(s2)).length === 1 &&
        future.ch.nearest() === null && future.state.chess.games === 1 &&
        claimants.includes('chess') && yields && apart.some(a => a.x === 5 && a.z === 6) &&
        /complete afternoon/i.test(diary) && !/spoken for/i.test(diary),
        `late ${closedLate} greet ${greet.rec.say.length} roof ${roof.rec.say.length} claims ${claimants.includes('chess')} yields ${yields} diary ${diary.slice(-120)}`); }
    { const mid = mk({ hour: 18.9 }); mid.beside(); mid.ch.interact();
      mid.setDay('2026-12-28'); mid.setHour(16.5); mid.key('Digit3');
      const zed = mk(); zed.beside(); zed.ch.interact(); zed.api.zombie.active = true;
      zed.ch.update(0.1, 'play'); zed.key('Digit1');
      const part = mk(); part.beside(); part.ch.interact(); part.key('Digit4'); part.key('Digit9');
      const straySafe = part.api.panelKind === 'chess' && part.state.chess.games === 0;
      part.key('Digit1'); part.ch.cd = 0; part.beside();
      const prompt = part.ch.promptText();
      ok('chess: midnight/outbreak behind panel lands nothing; stray digits safe; partial prompt honest (run 141)',
        mid.state.chess.talks === 0 && mid.api.panelKind === null &&
        zed.state.chess.games === 0 && zed.rec.spent === 0 && zed.api.panelKind === null &&
        straySafe && /kibitz/i.test(prompt) && /corner talk/i.test(prompt) && !/today's position/i.test(prompt),
        `mid talks ${mid.state.chess.talks} zed ${zed.state.chess.games}/${zed.rec.spent} stray ${straySafe} prompt ${prompt}`); }
  }
}


// Run 142: interplay hunt on the Chess Corner — afternoon seams.
{
  const chMod = await import('../src/chess.js');
  const mk = (over = {}) => {
    const places = { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 }, 'Campus Entrance': { x: 0, z: 0 } };
    const state = { chess: over.chess ?? { games: 0, kibits: 0, talks: 0, lastGame: '', lastKibit: '', lastTalk: '' },
      muse: { met: 1, bond: 10 }, cash: 500, comfort: over.comfort ?? 40, energy: over.energy ?? 40 };
    const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: false };
    const rec = { say: [], xp: 0, handlers: [], heard: 0, spent: 0, liveSolids: new Set(), scene: new THREE.Scene(), closeHooks: [] };
    let nextSolid = 1;
    const claimant = d => d != null ? { nearest: () => ({ d }) } : undefined;
    const api = { campus: 'ec', panelOpen: false, panelKind: null, rewardsOff: () => false,
      gainXp: n => { rec.xp += n; },
      spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
      onPanelClose: fn => rec.closeHooks.push(fn), zombie: { active: false }, adda: { active: false },
      parrot: claimant(over.parrotD), tale: claimant(over.taleD), puri: claimant(over.puriD),
      muse: { hearChess: () => { rec.heard++; return true; } } };
    let day = '2026-12-27'; let hour = over.hour ?? 16.5;
    const realAdd = globalThis.addEventListener;
    globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
    const ch = chMod.createChess({ scene: rec.scene, world: { roads: [], areas: [] },
      spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
        addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
        removeSolid: h => rec.liveSolids.delete(h) },
      player, api, state, save() {}, say: t2 => rec.say.push(t2),
      openPanel: k => { api.panelKind = k; api.panelOpen = true; },
      closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
      place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
      getHour: () => hour, today: () => day });
    if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
    api.chess = ch;
    const beside = (d = 3) => { player.pos.x = ch.at.x + d; player.pos.z = ch.at.z; player.pos.y = ch.at.y; };
    const key = code => { for (const fn of rec.handlers)
      fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' } }); };
    return { ch, state, player, rec, api, beside, key, setHour: h => { hour = h; } };
  };
  { // parrot (9-19) and tale (dusk) overlap: closer wins F both ways, farther yields
    const pc = mk({ parrotD: 1 }); pc.beside(3);
    const pf = mk({ parrotD: 4.4 }); pf.beside(3);
    const tc = mk({ taleD: 1, hour: 18.6 }); tc.beside(3);
    const tf = mk({ taleD: 4.4, hour: 18.6 }); tf.beside(3);
    ok('chess hunt: parrot/tale afternoon overlap, closer wins F both ways (run 142)',
      pc.ch.nearest() === null && !!pf.ch.nearest() && tc.ch.nearest() === null && !!tf.ch.nearest(),
      `parrot ${!!pc.ch.nearest()}/${!!pf.ch.nearest()} tale ${!!tc.ch.nearest()}/${!!tf.ch.nearest()}`); }
  { // greeting at three sharp; busy lane defers unmarked, lands once when free
    const m = mk({ hour: 14.99 });
    m.player.pos.x = m.ch.at.x + 14; m.player.pos.z = m.ch.at.z; m.player.pos.y = m.ch.at.y;
    m.ch.update(0.1, 'play');
    const before = m.rec.say.length;
    m.setHour(15.0); m.api.__greetAt = Date.now(); m.ch.update(0.1, 'play');
    const deferred = m.rec.say.length === before;
    m.api.__greetAt = 0; m.ch.update(0.1, 'play'); m.ch.update(0.1, 'play');
    const landed = m.rec.say.filter(s2 => /chess|murthy/i.test(s2)).length;
    ok('chess hunt: no greeting before three, busy lane defers unmarked, lands once (run 142)',
      before === 0 && deferred && landed === 1, `before ${before} deferred ${deferred} landed ${landed}`); }
  { // diary honesty: before three, after seven, partial in hours
    const early = mk({ hour: 12 }); const late = mk({ hour: 20 });
    const part = mk({ chess: { games: 1, kibits: 0, talks: 0, lastGame: '2026-12-27', lastKibit: '', lastTalk: '' } });
    const dEarly = early.ch.diaryHtml(), dLate = late.ch.diaryHtml(), dPart = part.ch.diaryHtml();
    ok('chess hunt: diary before three/after seven/partial names only what is left (run 142)',
      /till three this afternoon/i.test(dEarly) && /till three tomorrow afternoon/i.test(dLate) &&
      /kibitz/i.test(dPart) && /corner talk/i.test(dPart) && !/play today's position/i.test(dPart),
      `early ${/till three this/i.test(dEarly)} late ${/tomorrow/i.test(dLate)} part ${dPart.slice(-100)}`); }
  { // solids spawn-wait: player in footprint at three, land on step-out, fold at seven
    const m = mk({ hour: 14.9 });
    m.player.pos.x = m.ch.at.x; m.player.pos.z = m.ch.at.z; m.player.pos.y = m.ch.at.y;
    m.setHour(15.0); m.ch.update(0.1, 'play');
    const waited = m.rec.liveSolids.size === 0;
    m.beside(6); m.ch.update(0.1, 'play');
    const landed = m.rec.liveSolids.size > 0;
    m.setHour(19.0); m.ch.update(0.1, 'play');
    ok('chess hunt: solids wait for player in footprint at three, land on step-out, fold at seven (run 142)',
      waited && landed && m.rec.liveSolids.size === 0, `waited ${waited} landed ${landed} after ${m.rec.liveSolids.size}`); }
  { // walk-away closes panel, stray digit lands nothing, no double charge, caps hold
    const m = mk({ comfort: 99, energy: 99 }); m.beside(); m.ch.interact();
    m.player.pos.x += 30; m.ch.update(0.1, 'play');
    const walked = m.api.panelKind === null;
    m.key('Digit1');
    const nothing = m.state.chess.games === 0 && m.rec.spent === 0;
    m.ch.cd = 0; m.beside(); m.ch.interact(); m.key('Digit1'); m.key('Digit1');
    ok('chess hunt: walk-away closes, stray digit nothing, no double charge, caps (run 142)',
      walked && nothing && m.state.chess.games === 1 && m.rec.spent === 20 &&
      m.state.comfort <= 100 && m.state.energy <= 100,
      `walked ${walked} games ${m.state.chess.games} spent ${m.rec.spent} c/e ${m.state.comfort}/${m.state.energy}`); }
  { // load-slot swap under open panel closes it, acts land on neither timeline
    const m = mk(); m.beside(); m.ch.interact();
    m.state.chess = { games: 7, kibits: 0, talks: 0, lastGame: '', lastKibit: '', lastTalk: '' };
    m.ch.update(0.1, 'play');
    const closed = m.api.panelKind === null;
    m.key('Digit3');
    ok('chess hunt: load-slot swap closes panel, digit lands on neither timeline (run 142)',
      closed && m.state.chess.talks === 0 && m.state.chess.games === 7,
      `closed ${closed} talks ${m.state.chess.talks}`); }
}


// Run 143: The Tender Coconut Cart — Kumar anna's midday shade.
{
  let coMod = null;
  try { coMod = await import('../src/coconut.js'); } catch { /* pre-feature */ }
  if (!coMod?.createCoconut) {
    ok('coconut module exists (run 143)', false, 'src/coconut.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 }, 'Campus Entrance': { x: 0, z: 0 } };
      const state = { coconut: over.coconut ?? { drinks: 0, splits: 0, talks: 0, lastDrink: '', lastSplit: '', lastTalk: '' },
        muse: { met: over.met ?? 1, bond: 10 }, cash: over.cash ?? 500, comfort: over.comfort ?? 40,
        energy: over.energy ?? 40, hunger: over.hunger ?? 40 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: !!over.swimming };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, spent: 0, liveSolids: new Set(), scene: new THREE.Scene() };
      let nextSolid = 1;
      const claimant = d => d != null ? { nearest: () => ({ d }) } : undefined;
      const api = { campus: over.campus ?? 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn), zombie: { active: !!over.zombie }, adda: { active: false },
        chess: claimant(over.chessD), parrot: claimant(over.parrotD),
        muse: { hearCoconut: () => { if (!state.muse.met) return false; rec.heard++; return true; } } };
      let day = over.day ?? '2026-12-27'; let hour = over.hour ?? 13;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const co = coMod.createCoconut({ scene: rec.scene, world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
          removeSolid: h => rec.liveSolids.delete(h) },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => hour, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      api.coconut = co;
      const beside = (d = 3) => { player.pos.x = co.at.x + d; player.pos.z = co.at.z; player.pos.y = co.at.y; };
      const key = (code, o2 = {}) => { for (const fn of rec.handlers)
        fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...o2 }); };
      return { co, state, player, rec, api, beside, key, setDay: d => { day = d; }, setHour: h => { hour = h; } };
    };
    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('coconut: cart on both campuses, diary (run 143)',
        !!m.co.at && !!r.co.at && /coconut|kumar/i.test(m.co.diaryHtml()), `ec ${!!m.co.at} rr ${!!r.co.at}`); }
    { const m = mk(); m.beside(); m.co.interact(); m.key('Digit1', { repeat: true });
      const held = m.state.coconut.drinks; m.key('Digit1');
      const drank = { n: m.state.coconut.drinks, spent: m.rec.spent, hunger: m.state.hunger, bond: m.rec.heard };
      m.co.cd = 0; m.beside(); m.co.interact(); m.key('Digit1');
      const again = { n: m.state.coconut.drinks, spent: m.rec.spent, panel: m.api.panelKind };
      m.key('Digit2'); const split = { n: m.state.coconut.splits, spent: m.rec.spent };
      m.co.cd = 0; m.beside(); m.co.interact(); m.key('Digit3');
      ok('coconut: drink once a day priced+real hunger, split husks, cart talk, held digit safe, bond+XP (run 143)',
        held === 0 && drank.n === 1 && drank.spent === 40 && drank.hunger > 40 && drank.bond >= 1 &&
        again.n === 1 && again.spent === 40 && again.panel === 'coconut' &&
        split.n === 1 && split.spent === 40 && m.state.coconut.talks === 1 && m.rec.xp > 0,
        `held ${held} drank ${JSON.stringify(drank)} again ${JSON.stringify(again)} talks ${m.state.coconut.talks}`); }
    { const broke = mk({ cash: 5 }); broke.beside(); broke.co.interact(); broke.key('Digit1');
      const full = mk({ hunger: 100, coconut: { drinks: 0, splits: 1, talks: 1, lastDrink: '', lastSplit: '2026-12-27', lastTalk: '2026-12-27' } });
      full.beside();
      const off = mk({ rewardsOff: true }); off.beside(); off.co.interact(); off.key('Digit3');
      const s = coMod.sanitizeCoconut({ drinks: -2, splits: 1e9, lastDrink: 'x' });
      ok('coconut: broke/full-stomach refused uncharged+unmarked, spent-in-effect yields F, rewards-paused ends visit; sanitize (run 143)',
        broke.state.coconut.drinks === 0 && broke.rec.spent === 0 && broke.api.panelKind === 'coconut' &&
        full.co.nearest() === null &&
        off.state.coconut.talks === 0 && off.api.panelKind === null &&
        s.drinks === 0 && s.splits === 99999 && s.lastDrink === '',
        `broke ${broke.state.coconut.drinks}/${broke.rec.spent} full ${!!full.co.nearest()}`); }
    { const morning = mk({ hour: 8 }); morning.beside();
      const zed = mk({ zombie: true }); zed.beside();
      const swim = mk({ swimming: true }); swim.beside();
      const closer = mk({ chessD: 1, hour: 16 }); closer.beside(3);
      const farther = mk({ chessD: 4.4, hour: 16 }); farther.beside(3);
      const spent = mk({ coconut: { drinks: 3, splits: 1, talks: 1, lastDrink: '2026-12-27', lastSplit: '2026-12-27', lastTalk: '2026-12-27' } });
      spent.beside();
      const noon = mk(); noon.beside(); noon.co.update(0.1, 'play');
      const solidsNoon = noon.rec.liveSolids.size;
      noon.setHour(18.5); noon.co.update(0.1, 'play');
      const cart = noon.rec.scene.getObjectByName('coconut-cart');
      ok('coconut: ten till six only, gone in outbreak/swim, closer board wins F, spent yields, cart solid in hours only (run 143)',
        morning.co.nearest() === null && zed.co.nearest() === null && swim.co.nearest() === null &&
        closer.co.nearest() === null && !!farther.co.nearest() &&
        spent.co.nearest() === null && !!cart && solidsNoon > 0 && noon.rec.liveSolids.size === 0,
        `morning ${!!morning.co.nearest()} closer ${!!closer.co.nearest()} solids ${solidsNoon}->${noon.rec.liveSolids.size}`); }
    { const m = mk({ hour: 17.9 }); m.beside(); m.co.interact(); m.setHour(18.1); m.co.update(0.1, 'play');
      const closedLate = m.api.panelKind === null && m.state.coconut.talks === 0;
      const greet = mk(); greet.player.pos.x = greet.co.at.x + 14; greet.player.pos.z = greet.co.at.z;
      greet.player.pos.y = greet.co.at.y; greet.co.update(0.1, 'play'); greet.co.update(0.1, 'play');
      const roof = mk(); roof.player.pos.x = roof.co.at.x + 5; roof.player.pos.z = roof.co.at.z;
      roof.player.pos.y = roof.co.at.y + 12; roof.co.update(0.1, 'play');
      roof.player.pos.x = roof.co.at.x + 14; roof.player.pos.y = roof.co.at.y; roof.co.update(0.1, 'play');
      const future = mk({ coconut: { drinks: 1, splits: 1, talks: 1, lastDrink: '2026-12-28', lastSplit: '2026-12-28', lastTalk: '2026-12-28' } });
      future.beside();
      const claimants = Object.values(CLAIMS).flatMap(g => Object.keys(g));
      const yields = outbid({ coconut: { nearest: () => ({ d: 1 }) } }, 'chess', 3);
      const apart = stallsSoFar({ coconut: { at: { x: 5, z: 6 } } });
      const spentBusy = mk({ coconut: { drinks: 1, splits: 1, talks: 1, lastDrink: '2026-12-27', lastSplit: '2026-12-27', lastTalk: '2026-12-27' } });
      spentBusy.api.adda.active = true;
      const diary = spentBusy.co.diaryHtml();
      ok('coconut: panel closes at six; greets once, roof pass safe; future clamp; CLAIMS+STALLS; spent diary outranks busy (run 143)',
        closedLate &&
        greet.rec.say.filter(s2 => /coconut|kumar/i.test(s2)).length === 1 &&
        roof.rec.say.filter(s2 => /coconut|kumar/i.test(s2)).length === 1 &&
        future.co.nearest() === null && future.state.coconut.drinks === 1 &&
        claimants.includes('coconut') && yields && apart.some(a => a.x === 5 && a.z === 6) &&
        /complete day/i.test(diary) && !/spoken for/i.test(diary),
        `late ${closedLate} greet ${greet.rec.say.length} roof ${roof.rec.say.length} claims ${claimants.includes('coconut')} yields ${yields} diary ${diary.slice(-120)}`); }
    { const mid = mk({ hour: 17.9 }); mid.beside(); mid.co.interact();
      mid.setDay('2026-12-28'); mid.setHour(13); mid.key('Digit3');
      const zed = mk(); zed.beside(); zed.co.interact(); zed.api.zombie.active = true;
      zed.co.update(0.1, 'play'); zed.key('Digit1');
      const part = mk(); part.beside(); part.co.interact(); part.key('Digit4'); part.key('Digit9');
      const straySafe = part.api.panelKind === 'coconut' && part.state.coconut.drinks === 0;
      part.key('Digit1'); part.co.cd = 0; part.beside();
      const prompt = part.co.promptText();
      const swap = mk(); swap.beside(); swap.co.interact();
      swap.state.coconut = { drinks: 7, splits: 0, talks: 0, lastDrink: '', lastSplit: '', lastTalk: '' };
      swap.co.update(0.1, 'play'); swap.key('Digit3');
      ok('coconut: midnight/outbreak behind panel lands nothing; stray digits safe; partial prompt honest; load-slot closes (run 143)',
        mid.state.coconut.talks === 0 && mid.api.panelKind === null &&
        zed.state.coconut.drinks === 0 && zed.rec.spent === 0 && zed.api.panelKind === null &&
        straySafe && /split/i.test(prompt) && /cart talk/i.test(prompt) && !/a tender coconut/i.test(prompt) &&
        swap.api.panelKind === null && swap.state.coconut.talks === 0 && swap.state.coconut.drinks === 7,
        `mid talks ${mid.state.coconut.talks} zed ${zed.state.coconut.drinks}/${zed.rec.spent} stray ${straySafe} prompt ${prompt}`); }
  }
}

// Run 144: interplay hunt on the Tender Coconut Cart — midday seams.
{
  const coMod = await import('../src/coconut.js');
  const mk = (over = {}) => {
    const places = { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 }, 'Campus Entrance': { x: 0, z: 0 } };
    const state = { coconut: over.coconut ?? { drinks: 0, splits: 0, talks: 0, lastDrink: '', lastSplit: '', lastTalk: '' },
      muse: { met: 1, bond: 10 }, cash: over.cash ?? 500, comfort: over.comfort ?? 40,
      energy: over.energy ?? 40, hunger: over.hunger ?? 40 };
    const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: false };
    const rec = { say: [], xp: 0, handlers: [], heard: 0, spent: 0, liveSolids: new Set(), scene: new THREE.Scene(), closeHooks: [] };
    let nextSolid = 1;
    const claimant = d => d != null ? { nearest: () => ({ d }) } : undefined;
    const api = { campus: 'ec', panelOpen: false, panelKind: null, rewardsOff: () => false,
      gainXp: n => { rec.xp += n; },
      spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
      onPanelClose: fn => rec.closeHooks.push(fn), zombie: { active: false }, adda: { active: false },
      parrot: claimant(over.parrotD), flower: claimant(over.flowerD),
      muse: { hearCoconut: () => { rec.heard++; return true; } } };
    let hour = over.hour ?? 13;
    const realAdd = globalThis.addEventListener;
    globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
    const co = coMod.createCoconut({ scene: rec.scene, world: { roads: [], areas: [] },
      spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
        addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
        removeSolid: h => rec.liveSolids.delete(h) },
      player, api, state, save() {}, say: t2 => rec.say.push(t2),
      openPanel: k => { api.panelKind = k; api.panelOpen = true; },
      closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
      place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
      getHour: () => hour, today: () => '2026-12-27' });
    if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
    api.coconut = co;
    const beside = (d = 3) => { player.pos.x = co.at.x + d; player.pos.z = co.at.z; player.pos.y = co.at.y; };
    const key = code => { for (const fn of rec.handlers)
      fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' } }); };
    return { co, state, player, rec, api, beside, key, setHour: h => { hour = h; } };
  };
  { // parrot (9-19) and flower (till noon) midday overlap: closer wins F both ways
    const pc = mk({ parrotD: 1 }); pc.beside(3);
    const pf = mk({ parrotD: 4.4 }); pf.beside(3);
    const fc = mk({ flowerD: 1, hour: 11 }); fc.beside(3);
    const ff = mk({ flowerD: 4.4, hour: 11 }); ff.beside(3);
    ok('coconut hunt: parrot/flower midday overlap, closer wins F both ways (run 144)',
      pc.co.nearest() === null && !!pf.co.nearest() && fc.co.nearest() === null && !!ff.co.nearest(),
      `parrot ${!!pc.co.nearest()}/${!!pf.co.nearest()} flower ${!!fc.co.nearest()}/${!!ff.co.nearest()}`); }
  { // greeting at ten sharp; busy lane defers unmarked, lands once when free
    const m = mk({ hour: 9.99 });
    m.player.pos.x = m.co.at.x + 14; m.player.pos.z = m.co.at.z; m.player.pos.y = m.co.at.y;
    m.co.update(0.1, 'play');
    const before = m.rec.say.length;
    m.setHour(10.0); m.api.__greetAt = Date.now(); m.co.update(0.1, 'play');
    const deferred = m.rec.say.length === before;
    m.api.__greetAt = 0; m.co.update(0.1, 'play'); m.co.update(0.1, 'play');
    const landed = m.rec.say.filter(s2 => /coconut|kumar/i.test(s2)).length;
    ok('coconut hunt: no greeting before ten, busy lane defers unmarked, lands once (run 144)',
      before === 0 && deferred && landed === 1, `before ${before} deferred ${deferred} landed ${landed}`); }
  { // diary honesty: before ten, after six, full-stomach partial never promises the drink
    const early = mk({ hour: 8 }); const late = mk({ hour: 20 });
    const full = mk({ hunger: 100 });
    const dEarly = early.co.diaryHtml(), dLate = late.co.diaryHtml(), dFull = full.co.diaryHtml();
    ok('coconut hunt: diary before ten/after six/full-stomach names only what is left (run 144)',
      /at ten this morning/i.test(dEarly) && /at ten tomorrow morning/i.test(dLate) &&
      /split/i.test(dFull) && /cart talk/i.test(dFull) && !/drink a tender coconut/i.test(dFull),
      `early ${/at ten this/i.test(dEarly)} late ${/tomorrow/i.test(dLate)} full ${dFull.slice(-110)}`); }
  { // solids spawn-wait: player in footprint at ten, land on step-out, roll home at six
    const m = mk({ hour: 9.9 });
    m.player.pos.x = m.co.at.x; m.player.pos.z = m.co.at.z; m.player.pos.y = m.co.at.y;
    m.setHour(10.0); m.co.update(0.1, 'play');
    const waited = m.rec.liveSolids.size === 0;
    m.beside(6); m.co.update(0.1, 'play');
    const landed = m.rec.liveSolids.size > 0;
    m.setHour(18.0); m.co.update(0.1, 'play');
    ok('coconut hunt: solids wait for player in footprint at ten, land on step-out, home at six (run 144)',
      waited && landed && m.rec.liveSolids.size === 0, `waited ${waited} landed ${landed} after ${m.rec.liveSolids.size}`); }
  { // walk-away closes panel, stray digit lands nothing, no double charge, caps hold
    const m = mk({ hunger: 99, comfort: 99, energy: 99 }); m.beside(); m.co.interact();
    m.player.pos.x += 30; m.co.update(0.1, 'play');
    const walked = m.api.panelKind === null;
    m.key('Digit1');
    const nothing = m.state.coconut.drinks === 0 && m.rec.spent === 0;
    m.co.cd = 0; m.beside(); m.co.interact(); m.key('Digit1'); m.key('Digit1');
    ok('coconut hunt: walk-away closes, stray digit nothing, no double charge, caps (run 144)',
      walked && nothing && m.state.coconut.drinks === 1 && m.rec.spent === 40 &&
      m.state.hunger <= 100 && m.state.comfort <= 100 && m.state.energy <= 100,
      `walked ${walked} drinks ${m.state.coconut.drinks} spent ${m.rec.spent} h/c/e ${m.state.hunger}/${m.state.comfort}/${m.state.energy}`); }
  { // stomach fills / cash drains behind the open panel: refusal uncharged+unmarked, panel stays
    const full = mk(); full.beside(); full.co.interact();
    full.state.hunger = 100; full.key('Digit1');
    const fullRefused = full.state.coconut.drinks === 0 && full.rec.spent === 0 && full.api.panelKind === 'coconut';
    full.key('Digit3');
    const broke = mk(); broke.beside(); broke.co.interact();
    broke.state.cash = 5; broke.key('Digit1');
    ok('coconut hunt: full stomach / drained cash behind panel refused uncharged, talk still lands (run 144)',
      fullRefused && full.state.coconut.talks === 1 &&
      broke.state.coconut.drinks === 0 && broke.rec.spent === 0 && broke.api.panelKind === 'coconut',
      `full ${fullRefused} talks ${full.state.coconut.talks} broke ${broke.state.coconut.drinks}/${broke.rec.spent}`); }
}

// Run 145: garden pass 3 probes — panel digit keys + refusal cooldown are
// copied per module (26 keydown guards, 23 identical refuseSay); ghost,
// lake, street and wall copies lost the repeat/modifier/typing guards, so
// a held Digit1 cascades their panel stages.
{
  const ip = await import('../src/interplay.js');
  const handlers = [];
  const realAdd = globalThis.addEventListener;
  globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') handlers.push(fn); };
  const api = { panelKind: 'barber' };
  const got = [];
  ip.panelDigits?.(api, 'barber', ['bb-cut', 'bb-massage', 'bb-talk'], a => got.push(a));
  const key = (code, over = {}) => { for (const fn of handlers)
    fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...over }); };
  key('Digit2'); key('Digit2', { repeat: true }); key('Digit1', { ctrlKey: true });
  key('Digit1', { target: { tagName: 'INPUT' } }); key('Digit9'); key('Digit4');
  api.panelKind = 'chess'; key('Digit1');
  if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
  ok('garden: panelDigits acts once per fresh labelled digit, guards repeat/modifier/typing/stray/other-panel (run 145)',
    JSON.stringify(got) === JSON.stringify(['bb-massage']), `got ${JSON.stringify(got)}`);
  const said = [];
  const refuse = ip.refuser?.(m => said.push(m));
  refuse?.say('no'); refuse?.say('again'); refuse?.tick(3.9); refuse?.say('still');
  refuse?.tick(0.2); refuse?.say('now'); refuse?.say('held'); refuse?.reset(); refuse?.say('fresh');
  ok('garden: refuser says once per 4 s, tick reopens, reset clears (run 145)',
    JSON.stringify(said) === JSON.stringify(['no', 'now', 'fresh']), `said ${JSON.stringify(said)}`);
}

// Run 146: Pattu, the Hostel-Wall Cat — evenings on the wall.
{
  let catMod = null;
  try { catMod = await import('../src/cat.js'); } catch { /* pre-feature */ }
  if (!catMod?.createCat) {
    ok('cat module exists (run 146)', false, 'src/cat.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { 'Boys Hostel': { x: 0, z: 0 }, 'PES Boys Hostel': { x: 0, z: 0 }, Plaza: { x: 0, z: 0 } };
      const state = { cat: over.cat ?? { feeds: 0, plays: 0, sits: 0, lastFeed: '', lastPlay: '', lastSit: '' },
        muse: { met: over.met ?? 1, bond: 10 }, cash: over.cash ?? 500, comfort: over.comfort ?? 40,
        energy: over.energy ?? 40, hunger: over.hunger ?? 40 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: !!over.swimming };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, spent: 0, liveSolids: new Set(), scene: new THREE.Scene() };
      let nextSolid = 1;
      const claimant = d => d != null ? { nearest: () => ({ d }) } : undefined;
      const api = { campus: over.campus ?? 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn), zombie: { active: !!over.zombie }, adda: { active: false },
        chess: claimant(over.chessD), puri: claimant(over.puriD), tale: claimant(over.taleD), cat: claimant(over.catD),
        muse: { hearCat: () => { if (!state.muse.met) return false; rec.heard++; return true; } } };
      let day = over.day ?? '2026-12-27'; let hour = over.hour ?? 18;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const ct = catMod.createCat({ scene: rec.scene, world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
          removeSolid: h => rec.liveSolids.delete(h) },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => hour, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      api.cat = ct;
      const beside = (d = 3) => { player.pos.x = ct.at.x + d; player.pos.z = ct.at.z; player.pos.y = ct.at.y; };
      const key = (code, o2 = {}) => { for (const fn of rec.handlers)
        fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...o2 }); };
      return { ct, state, player, rec, api, beside, key, setDay: d => { day = d; }, setHour: h => { hour = h; } };
    };
    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('cat: wall on both campuses, diary (run 146)',
        !!m.ct.at && !!r.ct.at && /pattu|cat/i.test(m.ct.diaryHtml()), `ec ${!!m.ct.at} rr ${!!r.ct.at}`); }
    { const m = mk(); m.beside(); m.ct.interact(); m.key('Digit1', { repeat: true });
      const held = m.state.cat.feeds; m.key('Digit1');
      const fed = { n: m.state.cat.feeds, spent: m.rec.spent, comfort: m.state.comfort, bond: m.rec.heard };
      m.ct.cd = 0; m.beside(); m.ct.interact(); m.key('Digit1');
      const again = { n: m.state.cat.feeds, spent: m.rec.spent, panel: m.api.panelKind };
      m.key('Digit2'); const played = { n: m.state.cat.plays, spent: m.rec.spent };
      m.ct.cd = 0; m.beside(); m.ct.interact(); m.key('Digit3');
      ok('cat: milk once a day priced, string play, wall sit, held digit safe, bond+XP (run 146)',
        held === 0 && fed.n === 1 && fed.spent === 20 && fed.comfort > 40 && fed.bond === 0 &&
        again.n === 1 && again.spent === 20 && again.panel === 'cat' &&
        played.n === 1 && played.spent === 20 && m.state.cat.sits === 1 && m.rec.heard >= 1 && m.rec.xp > 0,
        `held ${held} fed ${JSON.stringify(fed)} again ${JSON.stringify(again)} sits ${m.state.cat.sits}`); }
    { const broke = mk({ cash: 5 }); broke.beside(); broke.ct.interact(); broke.key('Digit1');
      const off = mk({ rewardsOff: true }); off.beside(); off.ct.interact(); off.key('Digit3');
      const s = catMod.sanitizeCat({ feeds: -2, plays: 1e9, lastFeed: 'x' });
      ok('cat: broke refused uncharged+unmarked, rewards-paused ends visit; sanitize (run 146)',
        broke.state.cat.feeds === 0 && broke.rec.spent === 0 && broke.api.panelKind === 'cat' &&
        off.state.cat.sits === 0 && off.api.panelKind === null &&
        s.feeds === 0 && s.plays === 99999 && s.lastFeed === '',
        `broke ${broke.state.cat.feeds}/${broke.rec.spent}`); }
    { const noon = mk({ hour: 13 }); noon.beside();
      const late = mk({ hour: 22 }); late.beside();
      const zed = mk({ zombie: true }); zed.beside();
      const swim = mk({ swimming: true }); swim.beside();
      const closer = mk({ chessD: 1 }); closer.beside(3);
      const farther = mk({ chessD: 4.4 }); farther.beside(3);
      const spent = mk({ cat: { feeds: 3, plays: 1, sits: 1, lastFeed: '2026-12-27', lastPlay: '2026-12-27', lastSit: '2026-12-27' } });
      spent.beside();
      const eve = mk(); eve.beside(); eve.ct.update(0.1, 'play');
      const solidsEve = eve.rec.liveSolids.size;
      eve.setHour(21.5); eve.ct.update(0.1, 'play');
      const wall = eve.rec.scene.getObjectByName('cat-wall');
      ok('cat: four till nine only, gone in outbreak/swim, closer board wins F, spent yields, fixtures solid after hours (run 146, amended run 147)',
        noon.ct.nearest() === null && late.ct.nearest() === null && zed.ct.nearest() === null && swim.ct.nearest() === null &&
        closer.ct.nearest() === null && !!farther.ct.nearest() &&
        spent.ct.nearest() === null && !!wall && solidsEve === 8 && eve.rec.liveSolids.size === 7,
        `noon ${!!noon.ct.nearest()} closer ${!!closer.ct.nearest()} solids ${solidsEve}->${eve.rec.liveSolids.size}`); }
    { const m = mk({ hour: 20.9 }); m.beside(); m.ct.interact(); m.setHour(21.1); m.ct.update(0.1, 'play');
      const closedLate = m.api.panelKind === null && m.state.cat.sits === 0;
      const greet = mk(); greet.player.pos.x = greet.ct.at.x + 14; greet.player.pos.z = greet.ct.at.z;
      greet.player.pos.y = greet.ct.at.y; greet.ct.update(0.1, 'play'); greet.ct.update(0.1, 'play');
      const roof = mk(); roof.player.pos.x = roof.ct.at.x + 5; roof.player.pos.z = roof.ct.at.z;
      roof.player.pos.y = roof.ct.at.y + 12; roof.ct.update(0.1, 'play');
      roof.player.pos.x = roof.ct.at.x + 14; roof.player.pos.y = roof.ct.at.y; roof.ct.update(0.1, 'play');
      const future = mk({ cat: { feeds: 1, plays: 1, sits: 1, lastFeed: '2026-12-28', lastPlay: '2026-12-28', lastSit: '2026-12-28' } });
      future.beside();
      const claimants = Object.values(CLAIMS).flatMap(g => Object.keys(g));
      const yields = outbid({ cat: { nearest: () => ({ d: 1 }) } }, 'chess', 3);
      const apart = stallsSoFar({ cat: { at: { x: 5, z: 6 } } });
      const spentBusy = mk({ cat: { feeds: 1, plays: 1, sits: 1, lastFeed: '2026-12-27', lastPlay: '2026-12-27', lastSit: '2026-12-27' } });
      spentBusy.api.adda.active = true;
      const diary = spentBusy.ct.diaryHtml();
      ok('cat: panel closes at nine; greets once, roof pass safe; future clamp; CLAIMS+STALLS; spent diary outranks busy (run 146)',
        closedLate &&
        greet.rec.say.filter(s2 => /pattu/i.test(s2)).length === 1 &&
        roof.rec.say.filter(s2 => /pattu/i.test(s2)).length === 1 &&
        future.ct.nearest() === null && future.state.cat.feeds === 1 &&
        claimants.includes('cat') && yields && apart.some(a => a.x === 5 && a.z === 6) &&
        /chosen/i.test(diary) && !/spoken for/i.test(diary),
        `late ${closedLate} greet ${greet.rec.say.length} roof ${roof.rec.say.length} claims ${claimants.includes('cat')} yields ${yields} diary ${diary.slice(-120)}`); }
    { const mid = mk({ hour: 20.9 }); mid.beside(); mid.ct.interact();
      mid.setDay('2026-12-28'); mid.setHour(18); mid.key('Digit3');
      const zed = mk(); zed.beside(); zed.ct.interact(); zed.api.zombie.active = true;
      zed.ct.update(0.1, 'play'); zed.key('Digit1');
      const part = mk(); part.beside(); part.ct.interact(); part.key('Digit4'); part.key('Digit9');
      const straySafe = part.api.panelKind === 'cat' && part.state.cat.feeds === 0;
      part.key('Digit1'); part.ct.cd = 0; part.beside();
      const prompt = part.ct.promptText();
      const swap = mk(); swap.beside(); swap.ct.interact();
      swap.state.cat = { feeds: 7, plays: 0, sits: 0, lastFeed: '', lastPlay: '', lastSit: '' };
      swap.ct.update(0.1, 'play'); swap.key('Digit3');
      ok('cat: midnight/outbreak behind panel lands nothing; stray digits safe; partial prompt honest; load-slot closes (run 146)',
        mid.state.cat.sits === 0 && mid.api.panelKind === null &&
        zed.state.cat.feeds === 0 && zed.rec.spent === 0 && zed.api.panelKind === null &&
        straySafe && /string/i.test(prompt) && /sit/i.test(prompt) && !/milk/i.test(prompt) &&
        swap.api.panelKind === null && swap.state.cat.sits === 0 && swap.state.cat.feeds === 7,
        `mid sits ${mid.state.cat.sits} zed ${zed.state.cat.feeds}/${zed.rec.spent} stray ${straySafe} prompt ${prompt}`); }
    // Run 147 interplay hunt: evening neighbours, four-sharp greeting,
    // fixtures after hours, full-comfort zero-gain acts.
    { const puri = mk({ puriD: 1 }); puri.beside(3);
      const tale = mk({ taleD: 4.4 }); tale.beside(3);
      const adda = mk(); adda.beside(); adda.api.adda.active = true;
      const before = mk({ hour: 15 }); const after = mk({ hour: 22 });
      ok('cat: closer puri wins F, farther tale yields, adda owns moment; diary hours truthful (run 147)',
        puri.ct.nearest() === null && !!tale.ct.nearest() && adda.ct.nearest() === null &&
        /resumes at four this afternoon/i.test(before.ct.diaryHtml()) &&
        /resumes at four tomorrow afternoon/i.test(after.ct.diaryHtml()),
        `puri ${!!puri.ct.nearest()} tale ${!!tale.ct.nearest()} adda ${!!adda.ct.nearest()}`); }
    { const m = mk({ hour: 15.9 });
      m.player.pos.x = m.ct.at.x + 14; m.player.pos.z = m.ct.at.z; m.player.pos.y = m.ct.at.y;
      m.ct.update(0.1, 'play');
      const early = m.rec.say.length;
      m.setHour(16); m.api.__greetAt = Date.now(); m.ct.update(0.1, 'play');
      const deferred = m.rec.say.length;
      m.api.__greetAt = Date.now() - 2000; m.ct.update(0.1, 'play'); m.ct.update(0.1, 'play');
      ok('cat: no greeting before four, busy lane defers unmarked at four sharp, lands once (run 147)',
        early === 0 && deferred === 0 &&
        m.rec.say.filter(s2 => /pattu/i.test(s2)).length === 1,
        `early ${early} deferred ${deferred} says ${m.rec.say.length}`); }
    { const m = mk({ hour: 13 }); m.beside(14); m.ct.update(0.1, 'play');
      const wallDay = m.rec.scene.getObjectByName('cat-wall');
      const dayVisible = wallDay?.visible, daySolids = m.rec.liveSolids.size;
      m.setHour(18); m.ct.update(0.1, 'play');
      const eveSolids = m.rec.liveSolids.size;
      m.setHour(21.5); m.ct.update(0.1, 'play');
      ok('cat: wall/bench/sign are fixtures — visible+solid outside court hours, only cat+student retire (run 147)',
        dayVisible === true && daySolids === 7 && eveSolids === 8 &&
        wallDay.visible === true && m.rec.liveSolids.size === 7,
        `day vis ${dayVisible} solids ${daySolids} eve ${eveSolids} night ${m.rec.liveSolids.size}`); }
    { const full = mk({ comfort: 100, energy: 100 }); full.beside();
      const prompt = full.ct.promptText();
      full.ct.interact(); full.key('Digit1');
      const milk = { feeds: full.state.cat.feeds, spent: full.rec.spent, panel: full.api.panelKind };
      full.key('Digit2');
      const play = { plays: full.state.cat.plays, panel: full.api.panelKind };
      full.key('Digit3');
      const gated = mk({ comfort: 100, cat: { feeds: 0, plays: 1, sits: 1, lastFeed: '', lastPlay: '2026-12-27', lastSit: '2026-12-27' } });
      gated.beside();
      ok('cat: full comfort refuses milk uncharged+unmarked, full energy+comfort refuses string, sit still lands, gated day yields F (run 147)',
        milk.feeds === 0 && milk.spent === 0 && milk.panel === 'cat' &&
        play.plays === 0 && play.panel === 'cat' && full.state.cat.sits === 1 &&
        !/milk|string/i.test(prompt) && /sit/i.test(prompt) &&
        gated.ct.nearest() === null,
        `milk ${JSON.stringify(milk)} play ${JSON.stringify(play)} prompt ${prompt} gated ${!!gated.ct.nearest()}`); }
    { const walk = mk(); walk.beside(); walk.ct.interact();
      walk.player.pos.x = walk.ct.at.x + 30; walk.ct.update(0.1, 'play'); walk.key('Digit3');
      const drain = mk(); drain.beside(); drain.ct.interact(); drain.state.cash = 5;
      drain.key('Digit1');
      const refused = drain.state.cat.feeds === 0 && drain.rec.spent === 0 && drain.api.panelKind === 'cat';
      drain.key('Digit3');
      ok('cat: walk-away closes panel and stray digit lands nothing; cash draining behind panel refused, sit lands (run 147)',
        walk.api.panelKind === null && walk.state.cat.sits === 0 &&
        refused && drain.state.cat.sits === 1,
        `walk panel ${walk.api.panelKind} sits ${walk.state.cat.sits} refused ${refused}`); }
  }
}

// Run 148: Rani and the Balloon Bunch — three till eight.
{
  let balMod = null;
  try { balMod = await import('../src/balloon.js'); } catch { /* pre-feature */ }
  if (!balMod?.createBalloon) {
    ok('balloon module exists (run 148)', false, 'src/balloon.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 } };
      const state = { balloon: over.balloon ?? { buys: 0, ties: 0, talks: 0, lastBuy: '', lastTie: '', lastTalk: '' },
        muse: { met: over.met ?? 1, bond: 10 }, cash: over.cash ?? 500, comfort: over.comfort ?? 40,
        energy: over.energy ?? 40, hunger: over.hunger ?? 40 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: !!over.swimming };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, spent: 0, liveSolids: new Set(), scene: new THREE.Scene() };
      let nextSolid = 1;
      const claimant = d => d != null ? { nearest: () => ({ d }) } : undefined;
      const api = { campus: over.campus ?? 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn), zombie: { active: !!over.zombie }, adda: { active: false },
        chess: claimant(over.chessD), puri: claimant(over.puriD), tale: claimant(over.taleD),
        muse: { hearBalloon: () => { if (!state.muse.met) return false; rec.heard++; return true; } } };
      let day = over.day ?? '2026-12-27'; let hour = over.hour ?? 18;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const ct = balMod.createBalloon({ scene: rec.scene, world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
          removeSolid: h => rec.liveSolids.delete(h) },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => hour, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      api.balloon = ct;
      const beside = (d = 3) => { player.pos.x = ct.at.x + d; player.pos.z = ct.at.z; player.pos.y = ct.at.y; };
      const key = (code, o2 = {}) => { for (const fn of rec.handlers)
        fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...o2 }); };
      return { ct, state, player, rec, api, beside, key, setDay: d => { day = d; }, setHour: h => { hour = h; } };
    };
    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('balloon: bunch on both campuses, diary (run 148)',
        !!m.ct.at && !!r.ct.at && /rani|balloon/i.test(m.ct.diaryHtml()), `ec ${!!m.ct.at} rr ${!!r.ct.at}`); }
    { const m = mk(); m.beside(); m.ct.interact(); m.key('Digit1', { repeat: true });
      const held = m.state.balloon.buys; m.key('Digit1');
      const fed = { n: m.state.balloon.buys, spent: m.rec.spent, comfort: m.state.comfort, bond: m.rec.heard };
      m.ct.cd = 0; m.beside(); m.ct.interact(); m.key('Digit1');
      const again = { n: m.state.balloon.buys, spent: m.rec.spent, panel: m.api.panelKind };
      m.key('Digit2'); const played = { n: m.state.balloon.ties, spent: m.rec.spent };
      m.ct.cd = 0; m.beside(); m.ct.interact(); m.key('Digit3');
      ok('balloon: balloon once a day priced, tie the bunch, gate talk, held digit safe, bond+XP (run 148)',
        held === 0 && fed.n === 1 && fed.spent === 30 && fed.comfort > 40 && fed.bond >= 1 &&
        again.n === 1 && again.spent === 30 && again.panel === 'balloon' &&
        played.n === 1 && played.spent === 30 && m.state.balloon.talks === 1 && m.rec.xp > 0,
        `held ${held} fed ${JSON.stringify(fed)} again ${JSON.stringify(again)} sits ${m.state.balloon.talks}`); }
    { const broke = mk({ cash: 5 }); broke.beside(); broke.ct.interact(); broke.key('Digit1');
      const off = mk({ rewardsOff: true }); off.beside(); off.ct.interact(); off.key('Digit3');
      const s = balMod.sanitizeBalloon({ buys: -2, ties: 1e9, lastBuy: 'x' });
      ok('balloon: broke refused uncharged+unmarked, rewards-paused ends visit; sanitize (run 148)',
        broke.state.balloon.buys === 0 && broke.rec.spent === 0 && broke.api.panelKind === 'balloon' &&
        off.state.balloon.talks === 0 && off.api.panelKind === null &&
        s.buys === 0 && s.ties === 99999 && s.lastBuy === '',
        `broke ${broke.state.balloon.buys}/${broke.rec.spent}`); }
    { const noon = mk({ hour: 13 }); noon.beside();
      const late = mk({ hour: 21 }); late.beside();
      const zed = mk({ zombie: true }); zed.beside();
      const swim = mk({ swimming: true }); swim.beside();
      const closer = mk({ chessD: 1 }); closer.beside(3);
      const farther = mk({ chessD: 4.4 }); farther.beside(3);
      const spent = mk({ balloon: { buys: 3, ties: 1, talks: 1, lastBuy: '2026-12-27', lastTie: '2026-12-27', lastTalk: '2026-12-27' } });
      spent.beside();
      const eve = mk(); eve.beside(); eve.ct.update(0.1, 'play');
      const solidsEve = eve.rec.liveSolids.size;
      eve.setHour(20.5); eve.ct.update(0.1, 'play');
      const wall = eve.rec.scene.getObjectByName('balloon-bunch');
      ok('balloon: three till eight only, gone in outbreak/swim, closer board wins F, spent yields, fixtures solid after hours (run 148, amended run 147)',
        noon.ct.nearest() === null && late.ct.nearest() === null && zed.ct.nearest() === null && swim.ct.nearest() === null &&
        closer.ct.nearest() === null && !!farther.ct.nearest() &&
        spent.ct.nearest() === null && !!wall && solidsEve === 5 && eve.rec.liveSolids.size === 4,
        `noon ${!!noon.ct.nearest()} closer ${!!closer.ct.nearest()} solids ${solidsEve}->${eve.rec.liveSolids.size}`); }
    { const m = mk({ hour: 19.9 }); m.beside(); m.ct.interact(); m.setHour(20.1); m.ct.update(0.1, 'play');
      const closedLate = m.api.panelKind === null && m.state.balloon.talks === 0;
      const greet = mk(); greet.player.pos.x = greet.ct.at.x + 14; greet.player.pos.z = greet.ct.at.z;
      greet.player.pos.y = greet.ct.at.y; greet.ct.update(0.1, 'play'); greet.ct.update(0.1, 'play');
      const roof = mk(); roof.player.pos.x = roof.ct.at.x + 5; roof.player.pos.z = roof.ct.at.z;
      roof.player.pos.y = roof.ct.at.y + 12; roof.ct.update(0.1, 'play');
      roof.player.pos.x = roof.ct.at.x + 14; roof.player.pos.y = roof.ct.at.y; roof.ct.update(0.1, 'play');
      const future = mk({ balloon: { buys: 1, ties: 1, talks: 1, lastBuy: '2026-12-28', lastTie: '2026-12-28', lastTalk: '2026-12-28' } });
      future.beside();
      const claimants = Object.values(CLAIMS).flatMap(g => Object.keys(g));
      const yields = outbid({ balloon: { nearest: () => ({ d: 1 }) } }, 'chess', 3);
      const apart = stallsSoFar({ balloon: { at: { x: 5, z: 6 } } });
      const spentBusy = mk({ balloon: { buys: 1, ties: 1, talks: 1, lastBuy: '2026-12-27', lastTie: '2026-12-27', lastTalk: '2026-12-27' } });
      spentBusy.api.adda.active = true;
      const diary = spentBusy.ct.diaryHtml();
      ok('balloon: panel closes at eight; greets once, roof pass safe; future clamp; CLAIMS+STALLS; spent diary outranks busy (run 148)',
        closedLate &&
        greet.rec.say.filter(s2 => /rani/i.test(s2)).length === 1 &&
        roof.rec.say.filter(s2 => /rani/i.test(s2)).length === 1 &&
        future.ct.nearest() === null && future.state.balloon.buys === 1 &&
        claimants.includes('balloon') && yields && apart.some(a => a.x === 5 && a.z === 6) &&
        /let go|bunch/i.test(diary) && !/spoken for/i.test(diary),
        `late ${closedLate} greet ${greet.rec.say.length} roof ${roof.rec.say.length} claims ${claimants.includes('balloon')} yields ${yields} diary ${diary.slice(-120)}`); }
    { const mid = mk({ hour: 19.9 }); mid.beside(); mid.ct.interact();
      mid.setDay('2026-12-28'); mid.setHour(18); mid.key('Digit3');
      const zed = mk(); zed.beside(); zed.ct.interact(); zed.api.zombie.active = true;
      zed.ct.update(0.1, 'play'); zed.key('Digit1');
      const part = mk(); part.beside(); part.ct.interact(); part.key('Digit4'); part.key('Digit9');
      const straySafe = part.api.panelKind === 'balloon' && part.state.balloon.buys === 0;
      part.key('Digit1'); part.ct.cd = 0; part.beside();
      const prompt = part.ct.promptText();
      const swap = mk(); swap.beside(); swap.ct.interact();
      swap.state.balloon = { buys: 7, ties: 0, talks: 0, lastBuy: '', lastTie: '', lastTalk: '' };
      swap.ct.update(0.1, 'play'); swap.key('Digit3');
      ok('balloon: midnight/outbreak behind panel lands nothing; stray digits safe; partial prompt honest; load-slot closes (run 148)',
        mid.state.balloon.talks === 0 && mid.api.panelKind === null &&
        zed.state.balloon.buys === 0 && zed.rec.spent === 0 && zed.api.panelKind === null &&
        straySafe && /tie/i.test(prompt) && /talk/i.test(prompt) && !/a balloon/i.test(prompt) &&
        swap.api.panelKind === null && swap.state.balloon.talks === 0 && swap.state.balloon.buys === 7,
        `mid sits ${mid.state.balloon.talks} zed ${zed.state.balloon.buys}/${zed.rec.spent} stray ${straySafe} prompt ${prompt}`); }
    // Run 149 interplay hunt: afternoon neighbours, three-sharp
    // greeting, diary hours, solids spawn-wait, full-stat gates.
    { const puri = mk({ puriD: 1 }); puri.beside(3);
      const cat = mk({ catD: 4.4 }); cat.beside(3);
      const tale = mk({ taleD: 1 }); tale.beside(3);
      const adda = mk(); adda.beside(); adda.api.adda.active = true;
      const before = mk({ hour: 13 }); const after = mk({ hour: 21 });
      const fullPart = mk({ comfort: 100, balloon: { buys: 0, ties: 1, talks: 0, lastBuy: '', lastTie: '2026-12-27', lastTalk: '' } });
      ok('balloon: closer puri/tale win F, farther cat yields, adda owns moment; diary hours + full-comfort partial truthful (run 149)',
        puri.ct.nearest() === null && !!cat.ct.nearest() && tale.ct.nearest() === null &&
        adda.ct.nearest() === null &&
        /back at three this afternoon/i.test(before.ct.diaryHtml()) &&
        /back at three tomorrow afternoon/i.test(after.ct.diaryHtml()) &&
        /gate talk/i.test(fullPart.ct.diaryHtml()) && !/buy a balloon/i.test(fullPart.ct.diaryHtml()),
        `puri ${!!puri.ct.nearest()} cat ${!!cat.ct.nearest()} tale ${!!tale.ct.nearest()}`); }
    { const m = mk({ hour: 14.9 });
      m.player.pos.x = m.ct.at.x + 14; m.player.pos.z = m.ct.at.z; m.player.pos.y = m.ct.at.y;
      m.ct.update(0.1, 'play');
      const early = m.rec.say.length;
      m.setHour(15); m.api.__greetAt = Date.now(); m.ct.update(0.1, 'play');
      const deferred = m.rec.say.length;
      m.api.__greetAt = Date.now() - 2000; m.ct.update(0.1, 'play'); m.ct.update(0.1, 'play');
      ok('balloon: no greeting before three, busy lane defers unmarked at three sharp, lands once (run 149)',
        early === 0 && deferred === 0 &&
        m.rec.say.filter(s2 => /rani/i.test(s2)).length === 1,
        `early ${early} deferred ${deferred} says ${m.rec.say.length}`); }
    { const m = mk({ hour: 14.9 }); m.beside(0.5); m.ct.update(0.1, 'play');
      const inFoot = m.rec.liveSolids.size;
      m.setHour(15.1); m.ct.update(0.1, 'play');
      const stillIn = m.rec.liveSolids.size;
      m.beside(14); m.ct.update(0.1, 'play');
      const landed = m.rec.liveSolids.size;
      m.setHour(20.5); m.ct.update(0.1, 'play');
      ok('balloon: solids wait while player stands in the footprint at three, land on step-out, Rani retires at eight (run 149)',
        inFoot === 0 && stillIn === 1 && landed === 5 && m.rec.liveSolids.size === 4,
        `in ${inFoot} still ${stillIn} landed ${landed} night ${m.rec.liveSolids.size}`); }
    { const full = mk({ comfort: 100, energy: 100 }); full.beside();
      const prompt = full.ct.promptText();
      full.ct.interact(); full.key('Digit1');
      const buy = { buys: full.state.balloon.buys, spent: full.rec.spent, panel: full.api.panelKind };
      full.key('Digit2');
      const tie = { ties: full.state.balloon.ties, panel: full.api.panelKind };
      full.key('Digit3');
      const gated = mk({ comfort: 100, balloon: { buys: 0, ties: 1, talks: 1, lastBuy: '', lastTie: '2026-12-27', lastTalk: '2026-12-27' } });
      gated.beside();
      const caps = mk({ comfort: 98, energy: 98 }); caps.beside(); caps.ct.interact(); caps.key('Digit2');
      ok('balloon: full comfort refuses balloon uncharged+unmarked, full energy+comfort refuses tie, talk still lands, gated day yields F, caps hold (run 149)',
        buy.buys === 0 && buy.spent === 0 && buy.panel === 'balloon' &&
        tie.ties === 0 && tie.panel === 'balloon' && full.state.balloon.talks === 1 &&
        !/a balloon|tie the bunch/i.test(prompt) && /gate talk/i.test(prompt) &&
        gated.ct.nearest() === null &&
        caps.state.comfort === 100 && caps.state.energy === 100,
        `buy ${JSON.stringify(buy)} tie ${JSON.stringify(tie)} prompt ${prompt} gated ${!!gated.ct.nearest()}`); }
    { const walk = mk(); walk.beside(); walk.ct.interact();
      walk.player.pos.x = walk.ct.at.x + 30; walk.ct.update(0.1, 'play'); walk.key('Digit3');
      const drain = mk(); drain.beside(); drain.ct.interact(); drain.state.cash = 5;
      drain.key('Digit1');
      const refused = drain.state.balloon.buys === 0 && drain.rec.spent === 0 && drain.api.panelKind === 'balloon';
      const fill = mk(); fill.beside(); fill.ct.interact(); fill.state.comfort = 100;
      fill.key('Digit1');
      const fillRefused = fill.state.balloon.buys === 0 && fill.rec.spent === 0 && fill.api.panelKind === 'balloon';
      fill.key('Digit3');
      ok('balloon: walk-away closes panel, stray digit lands nothing; cash draining / comfort filling behind panel refused, talk lands (run 149)',
        walk.api.panelKind === null && walk.state.balloon.talks === 0 &&
        refused && fillRefused && fill.state.balloon.talks === 1,
        `walk panel ${walk.api.panelKind} talks ${walk.state.balloon.talks} refused ${refused} fill ${fillRefused}`); }
  }
}


// Run 150: Shankar and the Pigeons — six till ten.
{
  let pgMod = null;
  try { pgMod = await import('../src/pigeons.js'); } catch { /* pre-feature */ }
  if (!pgMod?.createPigeons) {
    ok('pigeons module exists (run 150)', false, 'src/pigeons.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 } };
      const state = { pigeons: over.pigeons ?? { feeds: 0, bowls: 0, talks: 0, lastFeed: '', lastBowl: '', lastTalk: '' },
        muse: { met: over.met ?? 1, bond: 10 }, cash: over.cash ?? 500, comfort: over.comfort ?? 40,
        energy: over.energy ?? 40, hunger: over.hunger ?? 40 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: !!over.swimming };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, spent: 0, liveSolids: new Set(), scene: new THREE.Scene() };
      let nextSolid = 1;
      const claimant = d => d != null ? { nearest: () => ({ d }) } : undefined;
      const api = { campus: over.campus ?? 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn), zombie: { active: !!over.zombie }, adda: { active: false },
        paper: claimant(over.paperD), flower: claimant(over.flowerD), tale: claimant(over.taleD),
        muse: { hearPigeons: () => { if (!state.muse.met) return false; rec.heard++; return true; } } };
      let day = over.day ?? '2026-12-27'; let hour = over.hour ?? 8;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const ct = pgMod.createPigeons({ scene: rec.scene, world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
          removeSolid: h => rec.liveSolids.delete(h) },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => hour, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      api.pigeons = ct;
      const beside = (d = 3) => { player.pos.x = ct.at.x + d; player.pos.z = ct.at.z; player.pos.y = ct.at.y; };
      const key = (code, o2 = {}) => { for (const fn of rec.handlers)
        fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...o2 }); };
      return { ct, state, player, rec, api, beside, key, setDay: d => { day = d; }, setHour: h => { hour = h; } };
    };
    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('pigeons: flock corner on both campuses, diary (run 150)',
        !!m.ct.at && !!r.ct.at && /shankar|pigeon/i.test(m.ct.diaryHtml()), `ec ${!!m.ct.at} rr ${!!r.ct.at}`); }
    { const m = mk(); m.beside(); m.ct.interact(); m.key('Digit1', { repeat: true });
      const held = m.state.pigeons.feeds; m.key('Digit1');
      const fed = { n: m.state.pigeons.feeds, spent: m.rec.spent, comfort: m.state.comfort, bond: m.rec.heard };
      m.ct.cd = 0; m.beside(); m.ct.interact(); m.key('Digit1');
      const again = { n: m.state.pigeons.feeds, spent: m.rec.spent, panel: m.api.panelKind };
      m.key('Digit2'); const bowled = { n: m.state.pigeons.bowls, spent: m.rec.spent };
      m.ct.cd = 0; m.beside(); m.ct.interact(); m.key('Digit3');
      ok('pigeons: grain once a day priced, refill the bowl, dawn talk, held digit safe, bond+XP (run 150)',
        held === 0 && fed.n === 1 && fed.spent === 20 && fed.comfort > 40 && fed.bond >= 1 &&
        again.n === 1 && again.spent === 20 && again.panel === 'pigeons' &&
        bowled.n === 1 && bowled.spent === 20 && m.state.pigeons.talks === 1 && m.rec.xp > 0,
        `held ${held} fed ${JSON.stringify(fed)} again ${JSON.stringify(again)} talks ${m.state.pigeons.talks}`); }
    { const broke = mk({ cash: 5 }); broke.beside(); broke.ct.interact(); broke.key('Digit1');
      const off = mk({ rewardsOff: true }); off.beside(); off.ct.interact(); off.key('Digit3');
      const s = pgMod.sanitizePigeons({ feeds: -2, bowls: 1e9, lastFeed: 'x' });
      ok('pigeons: broke refused uncharged+unmarked, rewards-paused ends visit; sanitize (run 150)',
        broke.state.pigeons.feeds === 0 && broke.rec.spent === 0 && broke.api.panelKind === 'pigeons' &&
        off.state.pigeons.talks === 0 && off.api.panelKind === null &&
        s.feeds === 0 && s.bowls === 99999 && s.lastFeed === '',
        `broke ${broke.state.pigeons.feeds}/${broke.rec.spent}`); }
    { const early = mk({ hour: 5 }); early.beside();
      const late = mk({ hour: 11 }); late.beside();
      const zed = mk({ zombie: true }); zed.beside();
      const swim = mk({ swimming: true }); swim.beside();
      const closer = mk({ paperD: 1 }); closer.beside(3);
      const farther = mk({ paperD: 4.4 }); farther.beside(3);
      const spent = mk({ pigeons: { feeds: 3, bowls: 1, talks: 1, lastFeed: '2026-12-27', lastBowl: '2026-12-27', lastTalk: '2026-12-27' } });
      spent.beside();
      const morn = mk(); morn.beside(); morn.ct.update(0.1, 'play');
      const solidsMorn = morn.rec.liveSolids.size;
      morn.setHour(10.5); morn.ct.update(0.1, 'play');
      const corner = morn.rec.scene.getObjectByName('pigeon-corner');
      ok('pigeons: six till ten only, gone in outbreak/swim, closer paper wins F, spent yields, fixtures solid after hours (run 150)',
        early.ct.nearest() === null && late.ct.nearest() === null && zed.ct.nearest() === null && swim.ct.nearest() === null &&
        closer.ct.nearest() === null && !!farther.ct.nearest() &&
        spent.ct.nearest() === null && !!corner && solidsMorn === 6 && morn.rec.liveSolids.size === 5,
        `early ${!!early.ct.nearest()} closer ${!!closer.ct.nearest()} solids ${solidsMorn}->${morn.rec.liveSolids.size}`); }
    { const m = mk({ hour: 9.9 }); m.beside(); m.ct.interact(); m.setHour(10.1); m.ct.update(0.1, 'play');
      const closedLate = m.api.panelKind === null && m.state.pigeons.talks === 0;
      const greet = mk(); greet.player.pos.x = greet.ct.at.x + 14; greet.player.pos.z = greet.ct.at.z;
      greet.player.pos.y = greet.ct.at.y; greet.ct.update(0.1, 'play'); greet.ct.update(0.1, 'play');
      const roof = mk(); roof.player.pos.x = roof.ct.at.x + 5; roof.player.pos.z = roof.ct.at.z;
      roof.player.pos.y = roof.ct.at.y + 12; roof.ct.update(0.1, 'play');
      roof.player.pos.x = roof.ct.at.x + 14; roof.player.pos.y = roof.ct.at.y; roof.ct.update(0.1, 'play');
      const future = mk({ pigeons: { feeds: 1, bowls: 1, talks: 1, lastFeed: '2026-12-28', lastBowl: '2026-12-28', lastTalk: '2026-12-28' } });
      future.beside();
      const claimants = Object.values(CLAIMS).flatMap(g => Object.keys(g));
      const yields = outbid({ pigeons: { nearest: () => ({ d: 1 }) } }, 'paper', 3);
      const apart = stallsSoFar({ pigeons: { at: { x: 5, z: 6 } } });
      const spentBusy = mk({ pigeons: { feeds: 1, bowls: 1, talks: 1, lastFeed: '2026-12-27', lastBowl: '2026-12-27', lastTalk: '2026-12-27' } });
      spentBusy.api.adda.active = true;
      const diary = spentBusy.ct.diaryHtml();
      ok('pigeons: panel closes at ten; greets once, roof pass safe; future clamp; CLAIMS+STALLS; spent diary outranks busy (run 150)',
        closedLate &&
        greet.rec.say.filter(s2 => /shankar/i.test(s2)).length === 1 &&
        roof.rec.say.filter(s2 => /shankar/i.test(s2)).length === 1 &&
        future.ct.nearest() === null && future.state.pigeons.feeds === 1 &&
        claimants.includes('pigeons') && yields && apart.some(a => a.x === 5 && a.z === 6) &&
        /flock|grain/i.test(diary) && !/spoken for/i.test(diary),
        `late ${closedLate} greet ${greet.rec.say.length} roof ${roof.rec.say.length} claims ${claimants.includes('pigeons')} yields ${yields} diary ${diary.slice(-120)}`); }
    { const mid = mk({ hour: 9.9 }); mid.beside(); mid.ct.interact();
      mid.setDay('2026-12-28'); mid.setHour(8); mid.key('Digit3');
      const zed = mk(); zed.beside(); zed.ct.interact(); zed.api.zombie.active = true;
      zed.ct.update(0.1, 'play'); zed.key('Digit1');
      const part = mk(); part.beside(); part.ct.interact(); part.key('Digit4'); part.key('Digit9');
      const straySafe = part.api.panelKind === 'pigeons' && part.state.pigeons.feeds === 0;
      part.key('Digit1'); part.ct.cd = 0; part.beside();
      const prompt = part.ct.promptText();
      const swap = mk(); swap.beside(); swap.ct.interact();
      swap.state.pigeons = { feeds: 7, bowls: 0, talks: 0, lastFeed: '', lastBowl: '', lastTalk: '' };
      swap.ct.update(0.1, 'play'); swap.key('Digit3');
      const full = mk({ comfort: 100 }); full.beside(); full.ct.interact(); full.key('Digit1');
      const fullRefused = full.state.pigeons.feeds === 0 && full.rec.spent === 0 && full.api.panelKind === 'pigeons';
      ok('pigeons: midnight/outbreak behind panel lands nothing; stray digits safe; partial prompt honest; load-slot closes; full comfort refuses grain (run 150)',
        mid.state.pigeons.talks === 0 && mid.api.panelKind === null &&
        zed.state.pigeons.feeds === 0 && zed.rec.spent === 0 && zed.api.panelKind === null &&
        straySafe && /bowl/i.test(prompt) && /talk/i.test(prompt) && !/grain/i.test(prompt) &&
        swap.api.panelKind === null && swap.state.pigeons.talks === 0 && swap.state.pigeons.feeds === 7 &&
        fullRefused,
        `mid talks ${mid.state.pigeons.talks} zed ${zed.state.pigeons.feeds}/${zed.rec.spent} stray ${straySafe} prompt ${prompt}`); }
  }
}


// Run 151 garden pass 4: timeline swap + screenshot swallow.
{
  const ip = await import('../src/interplay.js');
  if (!ip.timelineSwap) {
    ok('garden: timelineSwap exists (run 151)', false, 'src/interplay.js has no timelineSwap; 30 syncTimeline copies stand');
  } else {
    const state = { rec: { n: 1 } }; let swaps = 0;
    const sync = ip.timelineSwap(state.rec, () => state.rec, () => { swaps++; });
    const quiet = sync() === false && swaps === 0;
    state.rec = { n: 2 };
    const landed = sync() === true && swaps === 1;
    const once = sync() === false && swaps === 1;
    // A swap whose reset creates the record (load-slot left it missing)
    // must not re-fire on the next call.
    const state2 = { rec: { n: 1 } }; let swaps2 = 0;
    const sync2 = ip.timelineSwap(state2.rec, () => state2.rec,
      () => { swaps2++; state2.rec ??= { n: 0 }; });
    state2.rec = undefined;
    const created = sync2() === true && sync2() === false && swaps2 === 1;
    ok('garden: timelineSwap fires once per record swap, quiet otherwise (run 151)',
      quiet && landed && once && created,
      `quiet ${quiet} landed ${landed} once ${once} created ${created}`);
    const checkSrc = fs.readFileSync(new URL('./check.mjs', import.meta.url), 'utf8');
    const swallowed = (checkSrc.match(/pg\.screenshot/g) || []).length;
    ok('garden: check screenshots go through one verifying snap helper (run 151)',
      swallowed === 0 && /const snap = async/.test(checkSrc) && /shot MISSING/.test(checkSrc),
      `raw pg.screenshot copies ${swallowed}`);
  }
}

// Run 152: interplay hunt on the Pigeon bench — dawn overlap,
// greeting at six sharp, partial prompt/diary, fixture solids.
{
  const pgMod = await import('../src/pigeons.js');
  const mk = (over = {}) => {
    const state = { pigeons: over.pigeons ?? { feeds: 0, bowls: 0, talks: 0, lastFeed: '', lastBowl: '', lastTalk: '' },
      muse: { met: 1, bond: 10 }, cash: 500, comfort: over.comfort ?? 40, energy: over.energy ?? 40 };
    const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: false };
    const rec = { say: [], solids: [], scene: new THREE.Scene() };
    const claimant = d => d != null ? { nearest: () => ({ d }) } : undefined;
    const api = { campus: 'ec', panelOpen: false, panelKind: null, rewardsOff: () => false,
      gainXp() {}, spend: () => true, onPanelClose() {}, zombie: { active: false }, adda: { active: false },
      paper: claimant(over.paperD), flower: claimant(over.flowerD),
      watchman: claimant(over.watchmanD), parakeets: claimant(over.parakeetsD),
      muse: { hearPigeons: () => true } };
    let hour = over.hour ?? 8;
    const ct = pgMod.createPigeons({ scene: rec.scene, world: { roads: [], areas: [] },
      spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
        addSolid: (c, lo, hi) => { const h = { c, lo, hi }; rec.solids.push(h); return h; },
        removeSolid: h => { rec.solids = rec.solids.filter(s => s !== h); } },
      player, api, state, save() {}, say: t2 => rec.say.push(t2),
      openPanel: k => { api.panelKind = k; api.panelOpen = true; },
      closePanel: () => { api.panelKind = null; api.panelOpen = false; },
      place: () => ({ x: 0, z: 0 }), sound: { blip() {} }, dialogueBusy: () => false,
      getHour: () => hour, today: () => '2026-12-27' });
    api.pigeons = ct;
    const beside = (d = 3) => { player.pos.x = ct.at.x + d; player.pos.z = ct.at.z; player.pos.y = ct.at.y; };
    return { ct, state, player, rec, api, beside, setHour: h => { hour = h; } };
  };
  { // Six sharp: closed 5.99, open 6.0, greeting only from six, once.
    const m = mk({ hour: 5.99 }); m.beside();
    const closedEarly = m.ct.nearest() === null;
    m.player.pos.x = m.ct.at.x + 14; m.ct.update(0.1, 'play');
    const noGreetEarly = m.rec.say.length === 0;
    m.setHour(6.0); m.ct.update(0.1, 'play'); m.ct.update(0.1, 'play');
    const greetSix = m.rec.say.filter(s => /shankar/i.test(s)).length === 1;
    m.beside(); const openSix = !!m.ct.nearest();
    m.setHour(9.99); const openLate = !!m.ct.nearest();
    m.setHour(10.0); const closedTen = m.ct.nearest() === null;
    ok('pigeons: six sharp — closed before, greeting lands at six once, ten closes (run 152)',
      closedEarly && noGreetEarly && greetSix && openSix && openLate && closedTen,
      `early ${closedEarly}/${noGreetEarly} greet ${greetSix} open ${openSix}/${openLate} ten ${closedTen}`); }
  { // Dawn neighbours both ways: closer paper/flower/watchman/parakeets win F, farther yield.
    const wins = ['paperD', 'flowerD', 'watchmanD', 'parakeetsD'].every(k => {
      const closer = mk({ [k]: 1 }); closer.beside(3);
      const farther = mk({ [k]: 4.4 }); farther.beside(3);
      return closer.ct.nearest() === null && !!farther.ct.nearest();
    });
    ok('pigeons: dawn neighbours (paper/flower/watchman/parakeets) closer win F, farther yield (run 152)',
      wins, `wins ${wins}`); }
  { // Fixtures solid incl. the water bowl; Shankar does not peck, birds do.
    const m = mk(); m.beside(6);
    let maxShankarRot = 0;
    for (let i = 0; i < 40; i++) { m.ct.update(0.1, 'play');
      const c2 = m.rec.scene.getObjectByName('pigeon-corner');
      const sh2 = c2.children.find(c => Math.abs(c.position.x + 0.9) < 0.01 &&
        Math.abs(c.position.z + 0.6) < 0.01);
      maxShankarRot = Math.max(maxShankarRot, Math.abs(sh2?.rotation.x ?? 0)); }
    const bowlSolid = m.rec.solids.some(s =>
      Math.abs(s.c[0] - (m.ct.at.x + 1.2)) < 0.01 && Math.abs(s.c[1] - (m.ct.at.z + 0.9)) < 0.01);
    const corner = m.rec.scene.getObjectByName('pigeon-corner');
    const shankar = corner.children.find(c => Math.abs(c.position.x + 0.9) < 0.01 &&
      Math.abs(c.position.z + 0.6) < 0.01);
    const flock = corner.children.find(c => c.children.length === 9);
    const birdsPeck = flock.children.some(b => b.rotation.x > 0.05);
    m.setHour(11); m.ct.update(0.1, 'play');
    const bowlStays = m.rec.solids.some(s =>
      Math.abs(s.c[0] - (m.ct.at.x + 1.2)) < 0.01 && Math.abs(s.c[1] - (m.ct.at.z + 0.9)) < 0.01);
    ok('pigeons: water bowl is a solid fixture at all hours; Shankar stands, flock pecks (run 152)',
      bowlSolid && bowlStays && !!shankar && maxShankarRot === 0 && birdsPeck,
      `bowl ${bowlSolid}/${bowlStays} shankarRot ${maxShankarRot} peck ${birdsPeck} solids ${m.rec.solids.length}`); }
  { // Partial states: prompt/diary name only what is left; spent-in-effect diary stays honest.
    const fed = mk({ pigeons: { feeds: 1, bowls: 0, talks: 0, lastFeed: '2026-12-27', lastBowl: '', lastTalk: '' } });
    const prompt = fed.ct.promptText(), diary = fed.ct.diaryHtml();
    const partial = /bowl/i.test(prompt) && /talk/i.test(prompt) && !/grain/i.test(prompt) &&
      /refill the water bowl/.test(diary) && /hear the dawn talk/.test(diary) && !/scatter grain/.test(diary);
    const full = mk({ comfort: 100, energy: 100,
      pigeons: { feeds: 0, bowls: 0, talks: 1, lastFeed: '', lastBowl: '', lastTalk: '2026-12-27' } });
    full.beside();
    const fullDiary = full.ct.diaryHtml();
    const honest = full.ct.nearest() === null &&
      !/grain scattered, bowl filled/.test(fullDiary);
    const src = fs.readFileSync(new URL('../src/pigeons.js', import.meta.url), 'utf8');
    const feet = /\[-0\.9, -0\.6\]/.test(src) && /\[1\.2, 0\.9\]/.test(src);
    ok('pigeons: partial prompt/diary name only what is left; spent-in-effect diary honest; feet match props (run 152)',
      partial && honest && feet,
      `partial ${partial} honest ${honest} feet ${feet} diary ${fullDiary.slice(-140)}`); }
  { // Greeting after today's grain must not claim he is scattering for you.
    const m = mk({ pigeons: { feeds: 1, bowls: 0, talks: 0, lastFeed: '2026-12-27', lastBowl: '', lastTalk: '' } });
    m.player.pos.x = m.ct.at.x + 14; m.player.pos.z = m.ct.at.z; m.player.pos.y = m.ct.at.y;
    m.ct.update(0.1, 'play');
    const greet = m.rec.say.find(s => /shankar/i.test(s)) ?? '';
    ok('pigeons: greeting after grain done does not claim scattering (run 152)',
      !!greet && !/scattering grain/.test(greet), `greet ${greet.slice(0, 90)}`); }
}

// Run 153: Irfan's Kulfi Cart — four till ten in the evening.
{
  let kfMod = null;
  try { kfMod = await import('../src/kulfi.js'); } catch { /* pre-feature */ }
  if (!kfMod?.createKulfi) {
    ok('kulfi module exists (run 153)', false, 'src/kulfi.js missing');
  } else {
    const mk = (over = {}) => {
      const places = { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 } };
      const state = { kulfi: over.kulfi ?? { kulfis: 0, churns: 0, talks: 0, lastKulfi: '', lastChurn: '', lastTalk: '' },
        muse: { met: over.met ?? 1, bond: 10 }, cash: over.cash ?? 500, comfort: over.comfort ?? 40,
        energy: over.energy ?? 40, hunger: over.hunger ?? 40 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: !!over.swimming };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, spent: 0, liveSolids: new Set(), scene: new THREE.Scene() };
      let nextSolid = 1;
      const claimant = d => d != null ? { nearest: () => ({ d }) } : undefined;
      const api = { campus: over.campus ?? 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn), zombie: { active: !!over.zombie }, adda: { active: false },
        puri: claimant(over.puriD), cat: claimant(over.catD), tale: claimant(over.taleD),
        muse: { hearKulfi: () => { if (!state.muse.met) return false; rec.heard++; return true; } } };
      let day = over.day ?? '2026-12-27'; let hour = over.hour ?? 18;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const ct = kfMod.createKulfi({ scene: rec.scene, world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
          removeSolid: h => rec.liveSolids.delete(h) },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => hour, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      api.kulfi = ct;
      const beside = (d = 3) => { player.pos.x = ct.at.x + d; player.pos.z = ct.at.z; player.pos.y = ct.at.y; };
      const key = (code, o2 = {}) => { for (const fn of rec.handlers)
        fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...o2 }); };
      return { ct, state, player, rec, api, beside, key, setDay: d => { day = d; }, setHour: h => { hour = h; } };
    };
    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('kulfi: cart on both campuses, diary (run 153)',
        !!m.ct.at && !!r.ct.at && /irfan|kulfi/i.test(m.ct.diaryHtml()), `ec ${!!m.ct.at} rr ${!!r.ct.at}`); }
    { const m = mk(); m.beside(); m.ct.interact(); m.key('Digit1', { repeat: true });
      const held = m.state.kulfi.kulfis; m.key('Digit1');
      const ate = { n: m.state.kulfi.kulfis, spent: m.rec.spent, hunger: m.state.hunger, bond: m.rec.heard };
      m.ct.cd = 0; m.beside(); m.ct.interact(); m.key('Digit1');
      const again = { n: m.state.kulfi.kulfis, spent: m.rec.spent, panel: m.api.panelKind };
      m.key('Digit2'); const churned = { n: m.state.kulfi.churns, spent: m.rec.spent };
      m.ct.cd = 0; m.beside(); m.ct.interact(); m.key('Digit3');
      ok('kulfi: kulfi once a day priced, help churn, evening talk, held digit safe, bond+XP (run 153)',
        held === 0 && ate.n === 1 && ate.spent === 50 && ate.hunger > 40 && ate.bond >= 1 &&
        again.n === 1 && again.spent === 50 && again.panel === 'kulfi' &&
        churned.n === 1 && churned.spent === 50 && m.state.kulfi.talks === 1 && m.rec.xp > 0,
        `held ${held} ate ${JSON.stringify(ate)} again ${JSON.stringify(again)} talks ${m.state.kulfi.talks}`); }
    { const broke = mk({ cash: 5 }); broke.beside(); broke.ct.interact(); broke.key('Digit1');
      const off = mk({ rewardsOff: true }); off.beside(); off.ct.interact(); off.key('Digit3');
      const s = kfMod.sanitizeKulfi({ kulfis: -2, churns: 1e9, lastKulfi: 'x' });
      ok('kulfi: broke refused uncharged+unmarked, rewards-paused ends visit; sanitize (run 153)',
        broke.state.kulfi.kulfis === 0 && broke.rec.spent === 0 && broke.api.panelKind === 'kulfi' &&
        off.state.kulfi.talks === 0 && off.api.panelKind === null &&
        s.kulfis === 0 && s.churns === 99999 && s.lastKulfi === '',
        `broke ${broke.state.kulfi.kulfis}/${broke.rec.spent}`); }
    { const early = mk({ hour: 15 }); early.beside();
      const late = mk({ hour: 22.5 }); late.beside();
      const zed = mk({ zombie: true }); zed.beside();
      const swim = mk({ swimming: true }); swim.beside();
      const closer = mk({ puriD: 1 }); closer.beside(3);
      const farther = mk({ puriD: 4.4 }); farther.beside(3);
      const spent = mk({ kulfi: { kulfis: 3, churns: 1, talks: 1, lastKulfi: '2026-12-27', lastChurn: '2026-12-27', lastTalk: '2026-12-27' } });
      spent.beside();
      const eve = mk(); eve.beside(); eve.ct.update(0.1, 'play');
      const solidsEve = eve.rec.liveSolids.size;
      eve.setHour(22.5); eve.ct.update(0.1, 'play');
      const corner = eve.rec.scene.getObjectByName('kulfi-cart');
      ok('kulfi: four till ten only, gone in outbreak/swim, closer puri wins F, spent yields, fixtures solid after hours (run 153, amended run 154)',
        early.ct.nearest() === null && late.ct.nearest() === null && zed.ct.nearest() === null && swim.ct.nearest() === null &&
        closer.ct.nearest() === null && !!farther.ct.nearest() &&
        spent.ct.nearest() === null && !!corner && solidsEve === 6 && eve.rec.liveSolids.size === 5,
        `early ${!!early.ct.nearest()} closer ${!!closer.ct.nearest()} solids ${solidsEve}->${eve.rec.liveSolids.size}`); }
    { const m = mk({ hour: 21.9 }); m.beside(); m.ct.interact(); m.setHour(22.1); m.ct.update(0.1, 'play');
      const closedLate = m.api.panelKind === null && m.state.kulfi.talks === 0;
      const greet = mk(); greet.player.pos.x = greet.ct.at.x + 14; greet.player.pos.z = greet.ct.at.z;
      greet.player.pos.y = greet.ct.at.y; greet.ct.update(0.1, 'play'); greet.ct.update(0.1, 'play');
      const roof = mk(); roof.player.pos.x = roof.ct.at.x + 5; roof.player.pos.z = roof.ct.at.z;
      roof.player.pos.y = roof.ct.at.y + 12; roof.ct.update(0.1, 'play');
      roof.player.pos.x = roof.ct.at.x + 14; roof.player.pos.y = roof.ct.at.y; roof.ct.update(0.1, 'play');
      const future = mk({ kulfi: { kulfis: 1, churns: 1, talks: 1, lastKulfi: '2026-12-28', lastChurn: '2026-12-28', lastTalk: '2026-12-28' } });
      future.beside();
      const claimants = Object.values(CLAIMS).flatMap(g => Object.keys(g));
      const yields = outbid({ kulfi: { nearest: () => ({ d: 1 }) } }, 'puri', 3);
      const apart = stallsSoFar({ kulfi: { at: { x: 5, z: 6 } } });
      const spentBusy = mk({ kulfi: { kulfis: 1, churns: 1, talks: 1, lastKulfi: '2026-12-27', lastChurn: '2026-12-27', lastTalk: '2026-12-27' } });
      spentBusy.api.adda.active = true;
      const diary = spentBusy.ct.diaryHtml();
      ok('kulfi: panel closes at ten; greets once, roof pass safe; future clamp; CLAIMS+STALLS; spent diary outranks busy (run 153)',
        closedLate &&
        greet.rec.say.filter(s2 => /irfan|kulfi/i.test(s2)).length === 1 &&
        roof.rec.say.filter(s2 => /irfan|kulfi/i.test(s2)).length === 1 &&
        future.ct.nearest() === null && future.state.kulfi.kulfis === 1 &&
        claimants.includes('kulfi') && yields && apart.some(a => a.x === 5 && a.z === 6) &&
        /kulfi/i.test(diary) && !/spoken for/i.test(diary),
        `late ${closedLate} greet ${greet.rec.say.length} roof ${roof.rec.say.length} claims ${claimants.includes('kulfi')} yields ${yields} diary ${diary.slice(-120)}`); }
    { const mid = mk({ hour: 21.9 }); mid.beside(); mid.ct.interact();
      mid.setDay('2026-12-28'); mid.setHour(18); mid.key('Digit3');
      const zed = mk(); zed.beside(); zed.ct.interact(); zed.api.zombie.active = true;
      zed.ct.update(0.1, 'play'); zed.key('Digit1');
      const part = mk(); part.beside(); part.ct.interact(); part.key('Digit4'); part.key('Digit9');
      const straySafe = part.api.panelKind === 'kulfi' && part.state.kulfi.kulfis === 0;
      part.key('Digit1'); part.ct.cd = 0; part.beside();
      const prompt = part.ct.promptText();
      const swap = mk(); swap.beside(); swap.ct.interact();
      swap.state.kulfi = { kulfis: 7, churns: 0, talks: 0, lastKulfi: '', lastChurn: '', lastTalk: '' };
      swap.ct.update(0.1, 'play'); swap.key('Digit3');
      const full = mk({ hunger: 100, comfort: 100 }); full.beside(); full.ct.interact(); full.key('Digit1');
      const fullRefused = full.state.kulfi.kulfis === 0 && full.rec.spent === 0 && full.api.panelKind === 'kulfi';
      ok('kulfi: midnight/outbreak behind panel lands nothing; stray digits safe; partial prompt honest; load-slot closes; full stomach refuses kulfi (run 153)',
        mid.state.kulfi.talks === 0 && mid.api.panelKind === null &&
        zed.state.kulfi.kulfis === 0 && zed.rec.spent === 0 && zed.api.panelKind === null &&
        straySafe && /churn/i.test(prompt) && /talk/i.test(prompt) && !/eat|kulfi on/i.test(prompt) &&
        swap.api.panelKind === null && swap.state.kulfi.talks === 0 && swap.state.kulfi.kulfis === 7 &&
        fullRefused,
        `mid talks ${mid.state.kulfi.talks} zed ${zed.state.kulfi.kulfis}/${zed.rec.spent} stray ${straySafe} prompt ${prompt}`); }
  }
}


// Run 154: interplay hunt on Irfan's Kulfi Cart — evening seams.
{
  const kfMod = await import('../src/kulfi.js');
  const mk = (over = {}) => {
    const places = over.noPlace ? {} : { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 } };
    const state = { kulfi: over.kulfi ?? { kulfis: 0, churns: 0, talks: 0, lastKulfi: '', lastChurn: '', lastTalk: '' },
      muse: { met: 1, bond: 10 }, cash: 500, comfort: over.comfort ?? 40,
      energy: over.energy ?? 40, hunger: over.hunger ?? 40 };
    const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: false };
    const rec = { say: [], panels: [], closeHooks: [], handlers: [], liveSolids: new Set(), scene: new THREE.Scene() };
    let nextSolid = 1;
    const claimant = d => d != null ? { nearest: () => ({ d }) } : undefined;
    const api = { campus: 'ec', panelOpen: false, panelKind: null, rewardsOff: () => false,
      gainXp() {}, spend: n => { if (state.cash < n) return false; state.cash -= n; return true; },
      onPanelClose: fn => rec.closeHooks.push(fn), zombie: { active: false },
      adda: { active: !!over.adda }, tale: claimant(over.taleD), cat: claimant(over.catD),
      balloon: claimant(over.balloonD), puri: claimant(over.puriD),
      muse: { hearKulfi: () => true } };
    let hour = over.hour ?? 18;
    const realAdd = globalThis.addEventListener;
    globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
    const ct = kfMod.createKulfi({ scene: rec.scene, world: { roads: [], areas: [] },
      spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
        addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
        removeSolid: h => rec.liveSolids.delete(h) },
      player, api, state, save() {}, say: t2 => rec.say.push(t2),
      openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
      closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
      place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
      getHour: () => hour, today: () => '2026-12-27' });
    if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
    api.kulfi = ct;
    const beside = (d = 3) => { player.pos.x = ct.at.x + d; player.pos.z = ct.at.z; player.pos.y = ct.at.y; };
    return { ct, state, player, rec, api, beside, setHour: h => { hour = h; } };
  };
  { // Full stomach+comfort: greeting must not pitch kulfi it will refuse;
    // panel buttons must label the full-stat refusals, not just done-today.
    const full = mk({ hunger: 100, comfort: 100, energy: 100 });
    full.player.pos.x = full.ct.at.x + 14; full.player.pos.z = full.ct.at.z; full.player.pos.y = full.ct.at.y;
    full.ct.update(0.1, 'play');
    const greet = full.rec.say.find(s2 => /irfan|kulfi|bell/i.test(s2)) ?? '';
    const panel = mk({ hunger: 100, comfort: 100, energy: 100 });
    panel.beside(); panel.ct.interact();
    const html = panel.rec.panels.at(-1)?.[1] ?? '';
    ok('kulfi: greeting/panel do not pitch full-stat acts (run 154)',
      !!greet && !/malai|kesar-pista/i.test(greet) &&
      /full/i.test(html) && !/Eat a kulfi on a stick \(₹50\)</.test(html),
      `greet ${greet.slice(0, 80)} panelFull ${/full/i.test(html)}`); }
  { // Sign board ends are visible at head height: fixture solids must
    // cover them, spawn waits while the player stands in the footprint,
    // and a campus with no spot gets an honest diary, not a phantom cart.
    const m = mk(); m.player.pos.x = m.ct.at.x; m.player.pos.z = m.ct.at.z; m.player.pos.y = m.ct.at.y;
    m.ct.update(0.1, 'play');
    const waited = m.rec.liveSolids.size;
    m.beside(6); m.ct.update(0.1, 'play');
    const landed = m.rec.liveSolids.size;
    m.setHour(22.5); m.ct.update(0.1, 'play');
    const fixtures = m.rec.liveSolids.size;
    const none = mk({ noPlace: true });
    ok('kulfi: sign ends solid, spawn waits, no-cart diary honest (run 154)',
      waited === 1 && landed === 6 && fixtures === 5 &&
      none.ct.at === null && !/rings the bell at four this|at the cart now/i.test(none.ct.diaryHtml()),
      `waited ${waited} landed ${landed} fixtures ${fixtures} diary ${none.ct.diaryHtml().slice(-90)}`); }
  { // Evening neighbours hunted clean: closer tale/cat/balloon win F,
    // farther yield; adda active yields and closes the panel; four sharp.
    const closer = mk({ taleD: 1 }); closer.beside(3);
    const farther = mk({ taleD: 4.4, catD: 4.5, balloonD: 4.6 }); farther.beside(3);
    const adda = mk(); adda.beside(); adda.ct.interact(); adda.api.adda.active = true;
    adda.ct.update(0.1, 'play');
    const sharp = mk({ hour: 16 }); sharp.beside();
    const before = mk({ hour: 15.99 }); before.beside();
    ok('kulfi: evening neighbours both ways, adda closes panel, four sharp (run 154)',
      closer.ct.nearest() === null && !!farther.ct.nearest() &&
      adda.api.panelKind === null && !!sharp.ct.nearest() && before.ct.nearest() === null &&
      /this afternoon/.test(before.ct.diaryHtml()),
      `closer ${!!closer.ct.nearest()} farther ${!!farther.ct.nearest()} addaPanel ${adda.api.panelKind}`); }
}


// Run 155: Farida's Mehndi Corner — eleven till seven, fest-season hands.
{
  let mhMod = null;
  try { mhMod = await import('../src/mehndi.js'); } catch { /* pre-feature */ }
  if (!mhMod?.createMehndi) {
    ok('mehndi module exists (run 155)', false, 'src/mehndi.js missing');
  } else {
    const mk = (over = {}) => {
      const places = over.noPlace ? {} : { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 } };
      const state = { mehndi: over.mehndi ?? { palms: 0, helps: 0, talks: 0, lastPalm: '', lastHelp: '', lastTalk: '' },
        muse: { met: over.met ?? 1, bond: 10 }, cash: over.cash ?? 500, comfort: over.comfort ?? 40,
        energy: over.energy ?? 40, hunger: over.hunger ?? 40 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: !!over.swimming };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, spent: 0, liveSolids: new Set(), scene: new THREE.Scene() };
      let nextSolid = 1;
      const claimant = d => d != null ? { nearest: () => ({ d }) } : undefined;
      const api = { campus: over.campus ?? 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn), zombie: { active: !!over.zombie }, adda: { active: false },
        chess: claimant(over.chessD), cat: claimant(over.catD), tale: claimant(over.taleD),
        coconut: claimant(over.coconutD), balloon: claimant(over.balloonD), parrot: claimant(over.parrotD),
        muse: { hearMehndi: () => { if (!state.muse.met) return false; rec.heard++; return true; } } };
      let day = over.day ?? '2026-12-27'; let hour = over.hour ?? 15;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const ct = mhMod.createMehndi({ scene: rec.scene, world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
          removeSolid: h => rec.liveSolids.delete(h) },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => hour, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      api.mehndi = ct;
      const beside = (d = 3) => { player.pos.x = ct.at.x + d; player.pos.z = ct.at.z; player.pos.y = ct.at.y; };
      const key = (code, o2 = {}) => { for (const fn of rec.handlers)
        fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...o2 }); };
      return { ct, state, player, rec, api, beside, key, setDay: d => { day = d; }, setHour: h => { hour = h; } };
    };
    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('mehndi: corner on both campuses, diary (run 155)',
        !!m.ct.at && !!r.ct.at && /farida|mehndi/i.test(m.ct.diaryHtml()), `ec ${!!m.ct.at} rr ${!!r.ct.at}`); }
    { const m = mk(); m.beside(); m.ct.interact(); m.key('Digit1', { repeat: true });
      const held = m.state.mehndi.palms; m.key('Digit1');
      const ate = { n: m.state.mehndi.palms, spent: m.rec.spent, comfort: m.state.comfort, bond: m.rec.heard };
      m.ct.cd = 0; m.beside(); m.ct.interact(); m.key('Digit1');
      const again = { n: m.state.mehndi.palms, spent: m.rec.spent, panel: m.api.panelKind };
      m.key('Digit2'); const helped = { n: m.state.mehndi.helps, spent: m.rec.spent };
      m.ct.cd = 0; m.beside(); m.ct.interact(); m.key('Digit3');
      ok('mehndi: palm once a day priced, help with cones, fest talk, held digit safe, bond+XP (run 155)',
        held === 0 && ate.n === 1 && ate.spent === 60 && ate.comfort > 40 && ate.bond >= 1 &&
        again.n === 1 && again.spent === 60 && again.panel === 'mehndi' &&
        helped.n === 1 && helped.spent === 60 && m.state.mehndi.talks === 1 && m.rec.xp > 0,
        `held ${held} ate ${JSON.stringify(ate)} again ${JSON.stringify(again)} talks ${m.state.mehndi.talks}`); }
    { const broke = mk({ cash: 5 }); broke.beside(); broke.ct.interact(); broke.key('Digit1');
      const off = mk({ rewardsOff: true }); off.beside(); off.ct.interact(); off.key('Digit3');
      const s = mhMod.sanitizeMehndi({ palms: -2, helps: 1e9, lastPalm: 'x' });
      ok('mehndi: broke refused uncharged+unmarked, rewards-paused ends visit; sanitize (run 155)',
        broke.state.mehndi.palms === 0 && broke.rec.spent === 0 && broke.api.panelKind === 'mehndi' &&
        off.state.mehndi.talks === 0 && off.api.panelKind === null &&
        s.palms === 0 && s.helps === 99999 && s.lastPalm === '',
        `broke ${broke.state.mehndi.palms}/${broke.rec.spent}`); }
    { const early = mk({ hour: 10 }); early.beside();
      const late = mk({ hour: 19.5 }); late.beside();
      const zed = mk({ zombie: true }); zed.beside();
      const swim = mk({ swimming: true }); swim.beside();
      const closer = mk({ chessD: 1 }); closer.beside(3);
      const farther = mk({ chessD: 4.4 }); farther.beside(3);
      const spent = mk({ mehndi: { palms: 3, helps: 1, talks: 1, lastPalm: '2026-12-27', lastHelp: '2026-12-27', lastTalk: '2026-12-27' } });
      spent.beside();
      const eve = mk(); eve.beside(); eve.ct.update(0.1, 'play');
      const solidsEve = eve.rec.liveSolids.size;
      eve.setHour(19.5); eve.ct.update(0.1, 'play');
      const corner = eve.rec.scene.getObjectByName('mehndi-corner');
      ok('mehndi: eleven till seven only, gone in outbreak/swim, closer chess wins F, spent yields, fixtures solid after hours (run 155)',
        early.ct.nearest() === null && late.ct.nearest() === null && zed.ct.nearest() === null && swim.ct.nearest() === null &&
        closer.ct.nearest() === null && !!farther.ct.nearest() &&
        spent.ct.nearest() === null && !!corner && solidsEve === 7 && eve.rec.liveSolids.size === 5,
        `early ${!!early.ct.nearest()} closer ${!!closer.ct.nearest()} solids ${solidsEve}->${eve.rec.liveSolids.size}`); }
    { const m = mk({ hour: 18.9 }); m.beside(); m.ct.interact(); m.setHour(19.1); m.ct.update(0.1, 'play');
      const closedLate = m.api.panelKind === null && m.state.mehndi.talks === 0;
      const greet = mk(); greet.player.pos.x = greet.ct.at.x + 14; greet.player.pos.z = greet.ct.at.z;
      greet.player.pos.y = greet.ct.at.y; greet.ct.update(0.1, 'play'); greet.ct.update(0.1, 'play');
      const roof = mk(); roof.player.pos.x = roof.ct.at.x + 5; roof.player.pos.z = roof.ct.at.z;
      roof.player.pos.y = roof.ct.at.y + 12; roof.ct.update(0.1, 'play');
      roof.player.pos.x = roof.ct.at.x + 14; roof.player.pos.y = roof.ct.at.y; roof.ct.update(0.1, 'play');
      const future = mk({ mehndi: { palms: 1, helps: 1, talks: 1, lastPalm: '2026-12-28', lastHelp: '2026-12-28', lastTalk: '2026-12-28' } });
      future.beside();
      const claimants = Object.values(CLAIMS).flatMap(g => Object.keys(g));
      const yields = outbid({ mehndi: { nearest: () => ({ d: 1 }) } }, 'chess', 3);
      const apart = stallsSoFar({ mehndi: { at: { x: 5, z: 6 } } });
      const spentBusy = mk({ mehndi: { palms: 1, helps: 1, talks: 1, lastPalm: '2026-12-27', lastHelp: '2026-12-27', lastTalk: '2026-12-27' } });
      spentBusy.api.adda.active = true;
      const diary = spentBusy.ct.diaryHtml();
      ok('mehndi: panel closes at seven; greets once, roof pass safe; future clamp; CLAIMS+STALLS; spent diary outranks busy (run 155)',
        closedLate &&
        greet.rec.say.filter(s2 => /farida|mehndi/i.test(s2)).length === 1 &&
        roof.rec.say.filter(s2 => /farida|mehndi/i.test(s2)).length === 1 &&
        future.ct.nearest() === null && future.state.mehndi.palms === 1 &&
        claimants.includes('mehndi') && yields && apart.some(a => a.x === 5 && a.z === 6) &&
        /mehndi/i.test(diary) && !/spoken for/i.test(diary),
        `late ${closedLate} greet ${greet.rec.say.length} roof ${roof.rec.say.length} claims ${claimants.includes('mehndi')} yields ${yields} diary ${diary.slice(-120)}`); }
    { const mid = mk({ hour: 18.9 }); mid.beside(); mid.ct.interact();
      mid.setDay('2026-12-28'); mid.setHour(15); mid.key('Digit3');
      const zed = mk(); zed.beside(); zed.ct.interact(); zed.api.zombie.active = true;
      zed.ct.update(0.1, 'play'); zed.key('Digit1');
      const part = mk(); part.beside(); part.ct.interact(); part.key('Digit4'); part.key('Digit9');
      const straySafe = part.api.panelKind === 'mehndi' && part.state.mehndi.palms === 0;
      part.key('Digit1'); part.ct.cd = 0; part.beside();
      const prompt = part.ct.promptText();
      const swap = mk(); swap.beside(); swap.ct.interact();
      swap.state.mehndi = { palms: 7, helps: 0, talks: 0, lastPalm: '', lastHelp: '', lastTalk: '' };
      swap.ct.update(0.1, 'play'); swap.key('Digit3');
      const full = mk({ comfort: 100 }); full.beside(); full.ct.interact(); full.key('Digit1');
      const fullRefused = full.state.mehndi.palms === 0 && full.rec.spent === 0 && full.api.panelKind === 'mehndi';
      ok('mehndi: midnight/outbreak behind panel lands nothing; stray digits safe; partial prompt honest; load-slot closes; full comfort refuses palm (run 155)',
        mid.state.mehndi.talks === 0 && mid.api.panelKind === null &&
        zed.state.mehndi.palms === 0 && zed.rec.spent === 0 && zed.api.panelKind === null &&
        straySafe && /cone|help/i.test(prompt) && /talk/i.test(prompt) && !/palm/i.test(prompt) &&
        swap.api.panelKind === null && swap.state.mehndi.talks === 0 && swap.state.mehndi.palms === 7 &&
        fullRefused,
        `mid talks ${mid.state.mehndi.talks} zed ${zed.state.mehndi.palms}/${zed.rec.spent} stray ${straySafe} prompt ${prompt}`); }
    { // Run 156 hunt: midday neighbours both ways; eleven/seven sharp.
      const closer = mk({ coconutD: 1 }); closer.beside(3);
      const farther = mk({ coconutD: 4.4, balloonD: 4.5, parrotD: 4.6 }); farther.beside(3);
      const before = mk({ hour: 10.99 }); before.beside();
      const sharp = mk({ hour: 11 }); sharp.beside();
      const seven = mk({ hour: 19 }); seven.beside();
      ok('mehndi: coconut/balloon/parrot neighbours both ways, eleven and seven sharp (run 156)',
        closer.ct.nearest() === null && !!farther.ct.nearest() &&
        before.ct.nearest() === null && /eleven this morning/.test(before.ct.diaryHtml()) &&
        !!sharp.ct.nearest() && seven.ct.nearest() === null &&
        /eleven tomorrow morning/.test(seven.ct.diaryHtml()),
        `closer ${!!closer.ct.nearest()} farther ${!!farther.ct.nearest()} sharp ${!!sharp.ct.nearest()}`); }
    { // Greeting: silent before eleven, busy lane at eleven defers
      // unmarked and lands once; full comfort gets no palm pitch.
      const g = mk({ hour: 10.5 });
      g.player.pos.x = g.ct.at.x + 14; g.player.pos.z = g.ct.at.z; g.player.pos.y = g.ct.at.y;
      g.ct.update(0.1, 'play');
      const earlySilent = g.rec.say.length === 0;
      g.setHour(11); g.api.__greetAt = Date.now(); g.ct.update(0.1, 'play');
      const deferred = g.rec.say.length === 0;
      g.api.__greetAt = 0; g.ct.update(0.1, 'play'); g.ct.update(0.1, 'play');
      const full = mk({ comfort: 100 });
      full.player.pos.x = full.ct.at.x + 14; full.player.pos.z = full.ct.at.z; full.player.pos.y = full.ct.at.y;
      full.ct.update(0.1, 'play');
      ok('mehndi: greeting silent before eleven, busy lane defers unmarked, full comfort unpitched (run 156)',
        earlySilent && deferred &&
        g.rec.say.filter(s2 => /farida|mehndi/i.test(s2)).length === 1 &&
        full.rec.say.length === 1 && !/hidden initial/i.test(full.rec.say[0]),
        `early ${earlySilent} deferred ${deferred} greet ${g.rec.say.length} full ${full.rec.say[0]}`); }
    { // Diary partials: full comfort never promises a palm;
      // spent-in-effect names only acts done; no-corner honest.
      const full = mk({ comfort: 100 });
      const spentFx = mk({ comfort: 100, energy: 100,
        mehndi: { palms: 0, helps: 0, talks: 1, lastPalm: '', lastHelp: '', lastTalk: '2026-12-27' } });
      spentFx.beside();
      const none = mk({ noPlace: true });
      none.ct.update(0.1, 'play');
      ok('mehndi: diary partials honest, spent-in-effect yields F, no-corner diary (run 156)',
        !/mehndi on one palm/.test(full.ct.diaryHtml()) && /help roll the cones/.test(full.ct.diaryHtml()) &&
        spentFx.ct.nearest() === null && /Nothing left/.test(spentFx.ct.diaryHtml()) &&
        /talk heard/.test(spentFx.ct.diaryHtml()) && !/palm drawn|cones rolled/.test(spentFx.ct.diaryHtml()) &&
        none.ct.at === null && none.ct.nearest() === null &&
        !/at the corner now|sets the table at eleven/.test(none.ct.diaryHtml()),
        `full ${full.ct.diaryHtml().slice(-110)} none ${none.ct.diaryHtml().slice(-90)}`); }
    { // Solids spawn-wait with the player in the table footprint.
      const m = mk(); m.player.pos.x = m.ct.at.x; m.player.pos.z = m.ct.at.z; m.player.pos.y = m.ct.at.y;
      m.ct.update(0.1, 'play');
      const waited = m.rec.liveSolids.size;
      m.beside(6); m.ct.update(0.1, 'play');
      const landed = m.rec.liveSolids.size;
      m.setHour(19.5); m.ct.update(0.1, 'play');
      ok('mehndi: solids spawn-wait in footprint, land on step-out, fixtures stay (run 156)',
        waited === 2 && landed === 7 && m.rec.liveSolids.size === 5,
        `waited ${waited} landed ${landed} fixtures ${m.rec.liveSolids.size}`); }
    { // Walk-away closes and lands nothing; stat caps hold.
      const m = mk(); m.beside(); m.ct.interact(); m.beside(10); m.ct.update(0.1, 'play');
      const closed = m.api.panelKind === null; m.key('Digit1');
      const cap = mk({ comfort: 95 }); cap.beside(); cap.ct.interact(); cap.key('Digit1');
      const cap2 = mk({ comfort: 98, energy: 98 }); cap2.beside(); cap2.ct.interact(); cap2.key('Digit2');
      ok('mehndi: walk-away closes panel, digit lands nothing, caps hold (run 156)',
        closed && m.state.mehndi.palms === 0 && m.rec.spent === 0 &&
        cap.state.comfort === 100 && cap.rec.spent === 60 &&
        cap2.state.comfort === 100 && cap2.state.energy === 100,
        `closed ${closed} cap ${cap.state.comfort} cap2 ${cap2.state.comfort}/${cap2.state.energy}`); }
    { // Cash drains / stats fill behind the open panel: refusals
      // uncharged+unmarked, panel stays, talk still lands.
      const m = mk(); m.beside(); m.ct.interact(); m.state.cash = 5; m.key('Digit1');
      const brokeBehind = m.state.mehndi.palms === 0 && m.rec.spent === 0 && m.api.panelKind === 'mehndi';
      m.key('Digit3');
      const f = mk(); f.beside(); f.ct.interact();
      f.state.comfort = 100; f.state.energy = 100; f.key('Digit1'); f.key('Digit2');
      const fullBehind = f.state.mehndi.palms === 0 && f.state.mehndi.helps === 0 &&
        f.rec.spent === 0 && f.api.panelKind === 'mehndi';
      f.key('Digit3');
      ok('mehndi: cash/stats move behind panel refused uncharged, talk lands (run 156)',
        brokeBehind && m.state.mehndi.talks === 1 && fullBehind && f.state.mehndi.talks === 1,
        `broke ${brokeBehind} talks ${m.state.mehndi.talks} full ${fullBehind} ftalks ${f.state.mehndi.talks}`); }
  }
}



// Run 157, garden pass 5 probes: bond memory names a specific act,
// low sign boards hang at head height, spent diary claims undone acts.
{
  const mkStall = async (file, create, hear, hour, over = {}) => {
    const mod = await import(file);
    const state = { muse: { met: 1, bond: 10 }, cash: 500, comfort: over.comfort ?? 40,
      energy: over.energy ?? 40, hunger: 40, ...over.state };
    const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: false };
    const rec = { say: [], handlers: [], heard: 0, spent: 0, liveSolids: new Set(), scene: new THREE.Scene() };
    let nextSolid = 1;
    const api = { campus: 'ec', panelOpen: false, panelKind: null, rewardsOff: () => false,
      gainXp() {}, spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
      onPanelClose() {}, zombie: { active: false }, adda: { active: false },
      muse: { [hear]: () => { rec.heard++; return true; } } };
    const realAdd = globalThis.addEventListener;
    globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
    const ct = mod[create]({ scene: rec.scene, world: { roads: [], areas: [] },
      spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
        addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
        removeSolid: h => rec.liveSolids.delete(h) },
      player, api, state, save() {}, say: t2 => rec.say.push(t2),
      openPanel: k => { api.panelKind = k; api.panelOpen = true; },
      closePanel: () => { api.panelKind = null; api.panelOpen = false; },
      place: () => ({ x: 0, z: 0 }), sound: { blip() {} }, dialogueBusy: () => false,
      getHour: () => hour, today: () => '2026-12-27' });
    if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
    const beside = (d = 3) => { player.pos.x = ct.at.x + d; player.pos.z = ct.at.z; player.pos.y = ct.at.y; };
    const key = code => { for (const fn of rec.handlers)
      fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' } }); };
    return { ct, state, player, rec, api, beside, key };
  };
  { // Talk alone must not write "carried a balloon" into Muse's
    // notebook; buying the balloon must.
    const m = await mkStall('../src/balloon.js', 'createBalloon', 'hearBalloon', 18);
    m.beside(); m.ct.interact(); m.key('Digit3');
    const talkHeard = m.rec.heard;
    m.ct.cd = 0; m.beside(); m.ct.interact(); m.key('Digit1');
    ok('garden: bond memory gated on the act it names — talk does not hear, buy does (run 157)',
      talkHeard === 0 && m.rec.heard === 1 && m.state.balloon.talks === 1 && m.state.balloon.buys === 1,
      `talkHeard ${talkHeard} heard ${m.rec.heard}`); }
  { // Low sign boards (balloon/cat/pigeons, centre y 1.5): board
    // ends are fixture solids, so open-hours solids include them
    // and they stay after hours.
    const bal = await mkStall('../src/balloon.js', 'createBalloon', 'hearBalloon', 18);
    bal.beside(); bal.ct.update(0.1, 'play');
    const cat = await mkStall('../src/cat.js', 'createCat', 'hearCat', 18);
    cat.beside(); cat.ct.update(0.1, 'play');
    const pig = await mkStall('../src/pigeons.js', 'createPigeons', 'hearPigeons', 8);
    pig.beside(); pig.ct.update(0.1, 'play');
    ok('garden: low sign board ends solid at balloon/cat/pigeons (run 157)',
      bal.rec.liveSolids.size === 5 && cat.rec.liveSolids.size === 8 && pig.rec.liveSolids.size === 6,
      `bal ${bal.rec.liveSolids.size} cat ${cat.rec.liveSolids.size} pig ${pig.rec.liveSolids.size}`); }
  { // Spent-in-effect diary names only acts done.
    const m = await mkStall('../src/balloon.js', 'createBalloon', 'hearBalloon', 18,
      { comfort: 100, energy: 100,
        state: { balloon: { buys: 0, ties: 0, talks: 1, lastBuy: '', lastTie: '', lastTalk: '2026-12-27' } } });
    const diary = m.ct.diaryHtml();
    ok('garden: balloon spent diary names only acts done (run 157)',
      /talk heard/.test(diary) && !/balloon carried|bunch tied/.test(diary),
      diary.slice(-140)); }
}

// Run 158: Anthony's Typewriter Poems — four till nine, a poem for whoever sits.
{
  let ptMod = null;
  try { ptMod = await import('../src/poet.js'); } catch { /* pre-feature */ }
  if (!ptMod?.createPoet) {
    ok('poet module exists (run 158)', false, 'src/poet.js missing');
  } else {
    const mk = (over = {}) => {
      const places = over.noPlace ? {} : { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 } };
      const state = { poet: over.poet ?? { poems: 0, helps: 0, talks: 0, lastPoem: '', lastHelp: '', lastTalk: '' },
        muse: { met: over.met ?? 1, bond: 10 }, cash: over.cash ?? 500, comfort: over.comfort ?? 40,
        energy: over.energy ?? 40, hunger: over.hunger ?? 40 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: !!over.swimming };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, spent: 0, liveSolids: new Set(), scene: new THREE.Scene() };
      let nextSolid = 1;
      const claimant = d => d != null ? { nearest: () => ({ d }) } : undefined;
      const api = { campus: over.campus ?? 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn), zombie: { active: !!over.zombie }, adda: { active: false },
        kulfi: claimant(over.kulfiD), mehndi: claimant(over.mehndiD), tale: claimant(over.taleD), cat: claimant(over.catD),
        muse: { hearPoet: () => { if (!state.muse.met) return false; rec.heard++; return true; } } };
      let day = over.day ?? '2026-12-27'; let hour = over.hour ?? 18;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const ct = ptMod.createPoet({ scene: rec.scene, world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
          removeSolid: h => rec.liveSolids.delete(h) },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => hour, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      api.poet = ct;
      const beside = (d = 3) => { player.pos.x = ct.at.x + d; player.pos.z = ct.at.z; player.pos.y = ct.at.y; };
      const key = (code, o2 = {}) => { for (const fn of rec.handlers)
        fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...o2 }); };
      return { ct, state, player, rec, api, beside, key, setDay: d => { day = d; }, setHour: h => { hour = h; } };
    };
    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('poet: desk on both campuses, diary (run 158)',
        !!m.ct.at && !!r.ct.at && /anthony|poem/i.test(m.ct.diaryHtml()), `ec ${!!m.ct.at} rr ${!!r.ct.at}`); }
    { const m = mk(); m.beside(); m.ct.interact(); m.key('Digit1', { repeat: true });
      const held = m.state.poet.poems; m.key('Digit1');
      const got = { n: m.state.poet.poems, spent: m.rec.spent, comfort: m.state.comfort, bond: m.rec.heard };
      m.ct.cd = 0; m.beside(); m.ct.interact(); m.key('Digit1');
      const again = { n: m.state.poet.poems, spent: m.rec.spent, panel: m.api.panelKind };
      m.key('Digit2'); const helped = { n: m.state.poet.helps, spent: m.rec.spent };
      m.ct.cd = 0; m.beside(); m.ct.interact(); m.key('Digit3');
      ok('poet: poem once a day priced, help with ribbons, evening talk, held digit safe, bond+XP (run 158)',
        held === 0 && got.n === 1 && got.spent === 40 && got.comfort > 40 && got.bond >= 1 &&
        again.n === 1 && again.spent === 40 && again.panel === 'poet' &&
        helped.n === 1 && helped.spent === 40 && m.state.poet.talks === 1 && m.rec.xp > 0,
        `held ${held} got ${JSON.stringify(got)} again ${JSON.stringify(again)} talks ${m.state.poet.talks}`); }
    { const broke = mk({ cash: 5 }); broke.beside(); broke.ct.interact(); broke.key('Digit1');
      const off = mk({ rewardsOff: true }); off.beside(); off.ct.interact(); off.key('Digit3');
      const s = ptMod.sanitizePoet({ poems: -2, helps: 1e9, lastPoem: 'x' });
      ok('poet: broke refused uncharged+unmarked, rewards-paused ends visit; sanitize (run 158)',
        broke.state.poet.poems === 0 && broke.rec.spent === 0 && broke.api.panelKind === 'poet' &&
        off.state.poet.talks === 0 && off.api.panelKind === null &&
        s.poems === 0 && s.helps === 99999 && s.lastPoem === '',
        `broke ${broke.state.poet.poems}/${broke.rec.spent}`); }
    { const early = mk({ hour: 15 }); early.beside();
      const late = mk({ hour: 21.5 }); late.beside();
      const zed = mk({ zombie: true }); zed.beside();
      const swim = mk({ swimming: true }); swim.beside();
      const closer = mk({ kulfiD: 1 }); closer.beside(3);
      const farther = mk({ kulfiD: 4.4 }); farther.beside(3);
      const spent = mk({ poet: { poems: 3, helps: 1, talks: 1, lastPoem: '2026-12-27', lastHelp: '2026-12-27', lastTalk: '2026-12-27' } });
      spent.beside();
      const eve = mk(); eve.beside(); eve.ct.update(0.1, 'play');
      const solidsEve = eve.rec.liveSolids.size;
      eve.setHour(21.5); eve.ct.update(0.1, 'play');
      const desk = eve.rec.scene.getObjectByName('poet-desk');
      ok('poet: four till nine only, gone in outbreak/swim, closer kulfi wins F, spent yields, fixtures solid after hours (run 158)',
        early.ct.nearest() === null && late.ct.nearest() === null && zed.ct.nearest() === null && swim.ct.nearest() === null &&
        closer.ct.nearest() === null && !!farther.ct.nearest() &&
        spent.ct.nearest() === null && !!desk && solidsEve === 7 && eve.rec.liveSolids.size === 5,
        `early ${!!early.ct.nearest()} closer ${!!closer.ct.nearest()} solids ${solidsEve}->${eve.rec.liveSolids.size}`); }
    { const m = mk({ hour: 20.9 }); m.beside(); m.ct.interact(); m.setHour(21.1); m.ct.update(0.1, 'play');
      const closedLate = m.api.panelKind === null && m.state.poet.talks === 0;
      const greet = mk(); greet.player.pos.x = greet.ct.at.x + 14; greet.player.pos.z = greet.ct.at.z;
      greet.player.pos.y = greet.ct.at.y; greet.ct.update(0.1, 'play'); greet.ct.update(0.1, 'play');
      const roof = mk(); roof.player.pos.x = roof.ct.at.x + 5; roof.player.pos.z = roof.ct.at.z;
      roof.player.pos.y = roof.ct.at.y + 12; roof.ct.update(0.1, 'play');
      roof.player.pos.x = roof.ct.at.x + 14; roof.player.pos.y = roof.ct.at.y; roof.ct.update(0.1, 'play');
      const future = mk({ poet: { poems: 1, helps: 1, talks: 1, lastPoem: '2026-12-28', lastHelp: '2026-12-28', lastTalk: '2026-12-28' } });
      future.beside();
      const claimants = Object.values(CLAIMS).flatMap(g => Object.keys(g));
      const yields = outbid({ poet: { nearest: () => ({ d: 1 }) } }, 'kulfi', 3);
      const apart = stallsSoFar({ poet: { at: { x: 5, z: 6 } } });
      const spentBusy = mk({ poet: { poems: 1, helps: 1, talks: 1, lastPoem: '2026-12-27', lastHelp: '2026-12-27', lastTalk: '2026-12-27' } });
      spentBusy.api.adda.active = true;
      const diary = spentBusy.ct.diaryHtml();
      ok('poet: panel closes at nine; greets once, roof pass safe; future clamp; CLAIMS+STALLS; spent diary outranks busy (run 158)',
        closedLate &&
        greet.rec.say.filter(s2 => /anthony|typewriter|poem/i.test(s2)).length === 1 &&
        roof.rec.say.filter(s2 => /anthony|typewriter|poem/i.test(s2)).length === 1 &&
        future.ct.nearest() === null && future.state.poet.poems === 1 &&
        claimants.includes('poet') && yields && apart.some(a => a.x === 5 && a.z === 6) &&
        /anthony|poem/i.test(diary) && !/spoken for/i.test(diary),
        `late ${closedLate} greet ${greet.rec.say.length} roof ${roof.rec.say.length} claims ${claimants.includes('poet')} yields ${yields} diary ${diary.slice(-120)}`); }
    { const mid = mk({ hour: 20.9 }); mid.beside(); mid.ct.interact();
      mid.setDay('2026-12-28'); mid.setHour(18); mid.key('Digit3');
      const zed = mk(); zed.beside(); zed.ct.interact(); zed.api.zombie.active = true;
      zed.ct.update(0.1, 'play'); zed.key('Digit1');
      const part = mk(); part.beside(); part.ct.interact(); part.key('Digit4'); part.key('Digit9');
      const straySafe = part.api.panelKind === 'poet' && part.state.poet.poems === 0;
      part.key('Digit1'); part.ct.cd = 0; part.beside();
      const prompt = part.ct.promptText();
      const swap = mk(); swap.beside(); swap.ct.interact();
      swap.state.poet = { poems: 7, helps: 0, talks: 0, lastPoem: '', lastHelp: '', lastTalk: '' };
      swap.ct.update(0.1, 'play'); swap.key('Digit3');
      const full = mk({ comfort: 100 }); full.beside(); full.ct.interact(); full.key('Digit1');
      const fullRefused = full.state.poet.poems === 0 && full.rec.spent === 0 && full.api.panelKind === 'poet';
      ok('poet: midnight/outbreak behind panel lands nothing; stray digits safe; partial prompt honest; load-slot closes; full comfort refuses poem (run 158)',
        mid.state.poet.talks === 0 && mid.api.panelKind === null &&
        zed.state.poet.poems === 0 && zed.rec.spent === 0 && zed.api.panelKind === null &&
        straySafe && /ribbon|help/i.test(prompt) && /talk/i.test(prompt) && !/poem/i.test(prompt) &&
        swap.api.panelKind === null && swap.state.poet.talks === 0 && fullRefused,
        `mid ${mid.state.poet.talks} zed ${zed.state.poet.poems} stray ${straySafe} prompt ${prompt} swap ${swap.api.panelKind} full ${fullRefused}`); }
    { // Run 159 hunt: evening neighbours both ways; four/nine sharp; adda owns the moment.
      const closer = mk({ catD: 1 }); closer.beside(3);
      const farther = mk({ catD: 4.4, mehndiD: 4.5, taleD: 4.6 }); farther.beside(3);
      const before = mk({ hour: 15.99 }); before.beside();
      const sharp = mk({ hour: 16 }); sharp.beside();
      const nine = mk({ hour: 21 }); nine.beside();
      const adda = mk(); adda.beside(); adda.ct.interact();
      adda.api.adda.active = true; adda.ct.update(0.1, 'play'); adda.key('Digit1');
      ok('poet: cat/mehndi/tale neighbours both ways, four and nine sharp, adda closes panel (run 159)',
        closer.ct.nearest() === null && !!farther.ct.nearest() &&
        before.ct.nearest() === null && /four this afternoon/.test(before.ct.diaryHtml()) &&
        !!sharp.ct.nearest() && nine.ct.nearest() === null &&
        /four tomorrow afternoon/.test(nine.ct.diaryHtml()) &&
        adda.api.panelKind === null && adda.state.poet.poems === 0 && adda.rec.spent === 0,
        `closer ${!!closer.ct.nearest()} farther ${!!farther.ct.nearest()} sharp ${!!sharp.ct.nearest()} adda ${adda.api.panelKind}`); }
    { // Greeting: silent before four, busy lane at four defers
      // unmarked and lands once; full comfort gets no poem pitch.
      const g = mk({ hour: 15.5 });
      g.player.pos.x = g.ct.at.x + 14; g.player.pos.z = g.ct.at.z; g.player.pos.y = g.ct.at.y;
      g.ct.update(0.1, 'play');
      const earlySilent = g.rec.say.length === 0;
      g.setHour(16); g.api.__greetAt = Date.now(); g.ct.update(0.1, 'play');
      const deferred = g.rec.say.length === 0;
      g.api.__greetAt = 0; g.ct.update(0.1, 'play'); g.ct.update(0.1, 'play');
      const full = mk({ comfort: 100 });
      full.player.pos.x = full.ct.at.x + 14; full.player.pos.z = full.ct.at.z; full.player.pos.y = full.ct.at.y;
      full.ct.update(0.1, 'play');
      ok('poet: greeting silent before four, busy lane defers unmarked, full comfort unpitched (run 159)',
        earlySilent && deferred &&
        g.rec.say.filter(s2 => /anthony|typewriter/i.test(s2)).length === 1 &&
        full.rec.say.length === 1 && !/your evening handed back/i.test(full.rec.say[0]),
        `early ${earlySilent} deferred ${deferred} greet ${g.rec.say.length} full ${full.rec.say[0]}`); }
    { // Diary partials: full comfort never promises a poem;
      // spent-in-effect names only acts done; no-corner honest.
      const full = mk({ comfort: 100 });
      const spentFx = mk({ comfort: 100, energy: 100,
        poet: { poems: 0, helps: 0, talks: 1, lastPoem: '', lastHelp: '', lastTalk: '2026-12-27' } });
      spentFx.beside();
      const none = mk({ noPlace: true });
      none.ct.update(0.1, 'play');
      ok('poet: diary partials honest, spent-in-effect yields F, no-corner diary (run 159)',
        !/a poem of your own/.test(full.ct.diaryHtml()) && /help sort the ribbons/.test(full.ct.diaryHtml()) &&
        spentFx.ct.nearest() === null && /Nothing left/.test(spentFx.ct.diaryHtml()) &&
        /talk heard/.test(spentFx.ct.diaryHtml()) && !/poem typed|ribbons sorted/.test(spentFx.ct.diaryHtml()) &&
        none.ct.at === null && none.ct.nearest() === null &&
        !/at the desk now|sets the desk at four/.test(none.ct.diaryHtml()),
        `full ${full.ct.diaryHtml().slice(-110)} none ${none.ct.diaryHtml().slice(-90)}`); }
    { // Solids spawn-wait with the player in the desk footprint.
      const m = mk(); m.player.pos.x = m.ct.at.x; m.player.pos.z = m.ct.at.z; m.player.pos.y = m.ct.at.y;
      m.ct.update(0.1, 'play');
      const waited = m.rec.liveSolids.size;
      m.beside(6); m.ct.update(0.1, 'play');
      const landed = m.rec.liveSolids.size;
      m.setHour(21.5); m.ct.update(0.1, 'play');
      ok('poet: solids spawn-wait in footprint, land on step-out, fixtures stay (run 159)',
        waited === 2 && landed === 7 && m.rec.liveSolids.size === 5,
        `waited ${waited} landed ${landed} fixtures ${m.rec.liveSolids.size}`); }
    { // Walk-away closes and lands nothing; stat caps hold.
      const m = mk(); m.beside(); m.ct.interact(); m.beside(10); m.ct.update(0.1, 'play');
      const closed = m.api.panelKind === null; m.key('Digit1');
      const cap = mk({ comfort: 95 }); cap.beside(); cap.ct.interact(); cap.key('Digit1');
      const cap2 = mk({ comfort: 98, energy: 98 }); cap2.beside(); cap2.ct.interact(); cap2.key('Digit2');
      const cap3 = mk({ comfort: 96 }); cap3.beside(); cap3.ct.interact(); cap3.key('Digit3');
      ok('poet: walk-away closes panel, digit lands nothing, caps hold (run 159)',
        closed && m.state.poet.poems === 0 && m.rec.spent === 0 &&
        cap.state.comfort === 100 && cap.rec.spent === 40 &&
        cap2.state.comfort === 100 && cap2.state.energy === 100 &&
        cap3.state.comfort === 100 && cap3.state.poet.talks === 1,
        `closed ${closed} cap ${cap.state.comfort} cap2 ${cap2.state.comfort}/${cap2.state.energy} cap3 ${cap3.state.comfort}`); }
    { // Cash drains / stats fill behind the open panel: refusals
      // uncharged+unmarked, panel stays, talk still lands.
      const m = mk(); m.beside(); m.ct.interact(); m.state.cash = 5; m.key('Digit1');
      const brokeBehind = m.state.poet.poems === 0 && m.rec.spent === 0 && m.api.panelKind === 'poet';
      m.key('Digit3');
      const f = mk(); f.beside(); f.ct.interact();
      f.state.comfort = 100; f.state.energy = 100; f.key('Digit1'); f.key('Digit2');
      const fullBehind = f.state.poet.poems === 0 && f.state.poet.helps === 0 &&
        f.rec.spent === 0 && f.api.panelKind === 'poet';
      f.key('Digit3');
      ok('poet: cash/stats move behind panel refused uncharged, talk lands (run 159)',
        brokeBehind && m.state.poet.talks === 1 && fullBehind && f.state.poet.talks === 1,
        `broke ${brokeBehind} talks ${m.state.poet.talks} full ${fullBehind} ftalks ${f.state.poet.talks}`); }

  }
}

// Run 160: Manjula's Dosa Tawa — seven till eleven, crisp at the edges.
{
  let dsMod = null;
  try { dsMod = await import('../src/dosa.js'); } catch { /* pre-feature */ }
  if (!dsMod?.createDosa) {
    ok('dosa module exists (run 160)', false, 'src/dosa.js missing');
  } else {
    const mk = (over = {}) => {
      const places = over.noPlace ? {} : { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 } };
      const state = { dosa: over.dosa ?? { dosas: 0, helps: 0, talks: 0, lastDosa: '', lastHelp: '', lastTalk: '' },
        muse: { met: over.met ?? 1, bond: 10 }, cash: over.cash ?? 500, comfort: over.comfort ?? 40,
        energy: over.energy ?? 40, hunger: over.hunger ?? 40 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: !!over.swimming };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, spent: 0, liveSolids: new Set(), scene: new THREE.Scene() };
      let nextSolid = 1;
      const claimant = d => d != null ? { nearest: () => ({ d }) } : undefined;
      const api = { campus: over.campus ?? 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn), zombie: { active: !!over.zombie }, adda: { active: false },
        kulfi: claimant(over.kulfiD), mehndi: claimant(over.mehndiD), tale: claimant(over.taleD), cat: claimant(over.catD),
        poet: claimant(over.poetD), watchman: claimant(over.watchmanD),
        muse: { hearDosa: () => { if (!state.muse.met) return false; rec.heard++; return true; } } };
      let day = over.day ?? '2026-12-27'; let hour = over.hour ?? 20;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const ct = dsMod.createDosa({ scene: rec.scene, world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
          removeSolid: h => rec.liveSolids.delete(h) },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => hour, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      api.dosa = ct;
      const beside = (d = 3) => { player.pos.x = ct.at.x + d; player.pos.z = ct.at.z; player.pos.y = ct.at.y; };
      const key = (code, o2 = {}) => { for (const fn of rec.handlers)
        fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...o2 }); };
      return { ct, state, player, rec, api, beside, key, setDay: d => { day = d; }, setHour: h => { hour = h; } };
    };
    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('dosa: cart on both campuses, diary (run 160)',
        !!m.ct.at && !!r.ct.at && /manjula|dosa/i.test(m.ct.diaryHtml()), `ec ${!!m.ct.at} rr ${!!r.ct.at}`); }
    { const m = mk(); m.beside(); m.ct.interact(); m.key('Digit1', { repeat: true });
      const held = m.state.dosa.dosas; m.key('Digit1');
      const got = { n: m.state.dosa.dosas, spent: m.rec.spent, hunger: m.state.hunger, bond: m.rec.heard };
      m.ct.cd = 0; m.beside(); m.ct.interact(); m.key('Digit1');
      const again = { n: m.state.dosa.dosas, spent: m.rec.spent, panel: m.api.panelKind };
      m.key('Digit2'); const helped = { n: m.state.dosa.helps, spent: m.rec.spent };
      m.ct.cd = 0; m.beside(); m.ct.interact(); m.key('Digit3');
      ok('dosa: dosa once a day priced, help wipe the tawa, night talk, held digit safe, bond+XP (run 160)',
        held === 0 && got.n === 1 && got.spent === 60 && got.hunger > 40 && got.bond >= 1 &&
        again.n === 1 && again.spent === 60 && again.panel === 'dosa' &&
        helped.n === 1 && helped.spent === 60 && m.state.dosa.talks === 1 && m.rec.xp > 0,
        `held ${held} got ${JSON.stringify(got)} again ${JSON.stringify(again)} talks ${m.state.dosa.talks}`); }
    { const broke = mk({ cash: 5 }); broke.beside(); broke.ct.interact(); broke.key('Digit1');
      const off = mk({ rewardsOff: true }); off.beside(); off.ct.interact(); off.key('Digit3');
      const s = dsMod.sanitizeDosa({ dosas: -2, helps: 1e9, lastDosa: 'x' });
      ok('dosa: broke refused uncharged+unmarked, rewards-paused ends visit; sanitize (run 160)',
        broke.state.dosa.dosas === 0 && broke.rec.spent === 0 && broke.api.panelKind === 'dosa' &&
        off.state.dosa.talks === 0 && off.api.panelKind === null &&
        s.dosas === 0 && s.helps === 99999 && s.lastDosa === '',
        `broke ${broke.state.dosa.dosas}/${broke.rec.spent}`); }
    { const early = mk({ hour: 18 }); early.beside();
      const late = mk({ hour: 23.5 }); late.beside();
      const zed = mk({ zombie: true }); zed.beside();
      const swim = mk({ swimming: true }); swim.beside();
      const closer = mk({ kulfiD: 1 }); closer.beside(3);
      const farther = mk({ kulfiD: 4.4 }); farther.beside(3);
      const spent = mk({ dosa: { dosas: 3, helps: 1, talks: 1, lastDosa: '2026-12-27', lastHelp: '2026-12-27', lastTalk: '2026-12-27' } });
      spent.beside();
      const eve = mk(); eve.beside(); eve.ct.update(0.1, 'play');
      const solidsEve = eve.rec.liveSolids.size;
      eve.setHour(23.5); eve.ct.update(0.1, 'play');
      const desk = eve.rec.scene.getObjectByName('dosa-cart');
      ok('dosa: seven till eleven only, gone in outbreak/swim, closer kulfi wins F, spent yields, fixtures solid after hours (run 160)',
        early.ct.nearest() === null && late.ct.nearest() === null && zed.ct.nearest() === null && swim.ct.nearest() === null &&
        closer.ct.nearest() === null && !!farther.ct.nearest() &&
        spent.ct.nearest() === null && !!desk && solidsEve === 7 && eve.rec.liveSolids.size === 5,
        `early ${!!early.ct.nearest()} closer ${!!closer.ct.nearest()} solids ${solidsEve}->${eve.rec.liveSolids.size}`); }
    { const m = mk({ hour: 22.9 }); m.beside(); m.ct.interact(); m.setHour(23.1); m.ct.update(0.1, 'play');
      const closedLate = m.api.panelKind === null && m.state.dosa.talks === 0;
      const greet = mk(); greet.player.pos.x = greet.ct.at.x + 14; greet.player.pos.z = greet.ct.at.z;
      greet.player.pos.y = greet.ct.at.y; greet.ct.update(0.1, 'play'); greet.ct.update(0.1, 'play');
      const roof = mk(); roof.player.pos.x = roof.ct.at.x + 5; roof.player.pos.z = roof.ct.at.z;
      roof.player.pos.y = roof.ct.at.y + 12; roof.ct.update(0.1, 'play');
      roof.player.pos.x = roof.ct.at.x + 14; roof.player.pos.y = roof.ct.at.y; roof.ct.update(0.1, 'play');
      const future = mk({ dosa: { dosas: 1, helps: 1, talks: 1, lastDosa: '2026-12-28', lastHelp: '2026-12-28', lastTalk: '2026-12-28' } });
      future.beside();
      const claimants = Object.values(CLAIMS).flatMap(g => Object.keys(g));
      const yields = outbid({ dosa: { nearest: () => ({ d: 1 }) } }, 'kulfi', 3);
      const apart = stallsSoFar({ dosa: { at: { x: 5, z: 6 } } });
      const spentBusy = mk({ dosa: { dosas: 1, helps: 1, talks: 1, lastDosa: '2026-12-27', lastHelp: '2026-12-27', lastTalk: '2026-12-27' } });
      spentBusy.api.adda.active = true;
      const diary = spentBusy.ct.diaryHtml();
      ok('dosa: panel closes at eleven; greets once, roof pass safe; future clamp; CLAIMS+STALLS; spent diary outranks busy (run 160)',
        closedLate &&
        greet.rec.say.filter(s2 => /manjula|tawa|dosa/i.test(s2)).length === 1 &&
        roof.rec.say.filter(s2 => /manjula|tawa|dosa/i.test(s2)).length === 1 &&
        future.ct.nearest() === null && future.state.dosa.dosas === 1 &&
        claimants.includes('dosa') && yields && apart.some(a => a.x === 5 && a.z === 6) &&
        /manjula|dosa/i.test(diary) && !/spoken for/i.test(diary),
        `late ${closedLate} greet ${greet.rec.say.length} roof ${roof.rec.say.length} claims ${claimants.includes('dosa')} yields ${yields} diary ${diary.slice(-120)}`); }
    { const mid = mk({ hour: 22.9 }); mid.beside(); mid.ct.interact();
      mid.setDay('2026-12-28'); mid.setHour(20); mid.key('Digit3');
      const zed = mk(); zed.beside(); zed.ct.interact(); zed.api.zombie.active = true;
      zed.ct.update(0.1, 'play'); zed.key('Digit1');
      const part = mk(); part.beside(); part.ct.interact(); part.key('Digit4'); part.key('Digit9');
      const straySafe = part.api.panelKind === 'dosa' && part.state.dosa.dosas === 0;
      part.key('Digit1'); part.ct.cd = 0; part.beside();
      const prompt = part.ct.promptText();
      const swap = mk(); swap.beside(); swap.ct.interact();
      swap.state.dosa = { dosas: 7, helps: 0, talks: 0, lastDosa: '', lastHelp: '', lastTalk: '' };
      swap.ct.update(0.1, 'play'); swap.key('Digit3');
      const full = mk({ hunger: 100 }); full.beside(); full.ct.interact(); full.key('Digit1');
      const fullRefused = full.state.dosa.dosas === 0 && full.rec.spent === 0 && full.api.panelKind === 'dosa';
      ok('dosa: midnight/outbreak behind panel lands nothing; stray digits safe; partial prompt honest; load-slot closes; full stomach refuses dosa (run 160)',
        mid.state.dosa.talks === 0 && mid.api.panelKind === null &&
        zed.state.dosa.dosas === 0 && zed.rec.spent === 0 && zed.api.panelKind === null &&
        straySafe && /tawa|help/i.test(prompt) && /talk/i.test(prompt) && !/a dosa off/i.test(prompt) &&
        swap.api.panelKind === null && swap.state.dosa.talks === 0 && fullRefused,
        `mid ${mid.state.dosa.talks} zed ${zed.state.dosa.dosas} stray ${straySafe} prompt ${prompt} swap ${swap.api.panelKind} full ${fullRefused}`); }
    { // Run 161 hunt: night neighbours both ways (poet till nine,
      // kulfi till ten, watchman from six); seven/eleven sharp;
      // adda owns the moment and closes the panel uncharged.
      const closer = mk({ poetD: 1 }); closer.beside(3);
      const farther = mk({ poetD: 4.4, kulfiD: 4.5, watchmanD: 4.6, taleD: 4.7 }); farther.beside(3);
      const before = mk({ hour: 18.99 }); before.beside();
      const sharp = mk({ hour: 19 }); sharp.beside();
      const eleven = mk({ hour: 23 }); eleven.beside();
      const small = mk({ hour: 0.5 });
      const adda = mk(); adda.beside(); adda.ct.interact();
      adda.api.adda.active = true; adda.ct.update(0.1, 'play'); adda.key('Digit1');
      ok('dosa: poet/kulfi/watchman/tale neighbours both ways, seven and eleven sharp, adda closes panel (run 161)',
        closer.ct.nearest() === null && !!farther.ct.nearest() &&
        before.ct.nearest() === null && /seven this evening/.test(before.ct.diaryHtml()) &&
        !!sharp.ct.nearest() && eleven.ct.nearest() === null &&
        /seven tomorrow evening/.test(eleven.ct.diaryHtml()) &&
        /seven this evening/.test(small.ct.diaryHtml()) &&
        adda.api.panelKind === null && adda.state.dosa.dosas === 0 && adda.rec.spent === 0,
        `closer ${!!closer.ct.nearest()} farther ${!!farther.ct.nearest()} sharp ${!!sharp.ct.nearest()} adda ${adda.api.panelKind}`); }
    { // Greeting: silent before seven, busy lane at seven defers
      // unmarked and lands once; full stomach gets no dosa pitch.
      const g = mk({ hour: 18.5 });
      g.player.pos.x = g.ct.at.x + 14; g.player.pos.z = g.ct.at.z; g.player.pos.y = g.ct.at.y;
      g.ct.update(0.1, 'play');
      const earlySilent = g.rec.say.length === 0;
      g.setHour(19); g.api.__greetAt = Date.now(); g.ct.update(0.1, 'play');
      const deferred = g.rec.say.length === 0;
      g.api.__greetAt = 0; g.ct.update(0.1, 'play'); g.ct.update(0.1, 'play');
      const full = mk({ hunger: 100 });
      full.player.pos.x = full.ct.at.x + 14; full.player.pos.z = full.ct.at.z; full.player.pos.y = full.ct.at.y;
      full.ct.update(0.1, 'play');
      ok('dosa: greeting silent before seven, busy lane defers unmarked, full stomach unpitched (run 161)',
        earlySilent && deferred &&
        g.rec.say.filter(s2 => /manjula|tawa/i.test(s2)).length === 1 &&
        full.rec.say.length === 1 && !/spreading dosas/i.test(full.rec.say[0]),
        `early ${earlySilent} deferred ${deferred} greet ${g.rec.say.length} full ${full.rec.say[0]}`); }
    { // Diary partials: full stomach never promises a dosa;
      // spent-in-effect names only acts done; no-corner honest.
      const full = mk({ hunger: 100 });
      const spentFx = mk({ hunger: 100, comfort: 100, energy: 100,
        dosa: { dosas: 0, helps: 0, talks: 1, lastDosa: '', lastHelp: '', lastTalk: '2026-12-27' } });
      spentFx.beside();
      const none = mk({ noPlace: true });
      none.ct.update(0.1, 'play');
      ok('dosa: diary partials honest, spent-in-effect yields F, no-corner diary (run 161)',
        !/a dosa off the tawa/.test(full.ct.diaryHtml()) && /help wipe the tawa/.test(full.ct.diaryHtml()) &&
        spentFx.ct.nearest() === null && /Nothing left/.test(spentFx.ct.diaryHtml()) &&
        /talk heard/.test(spentFx.ct.diaryHtml()) && !/dosa eaten|tawa wiped/.test(spentFx.ct.diaryHtml()) &&
        none.ct.at === null && none.ct.nearest() === null &&
        !/at the cart now|wheels the cart out/.test(none.ct.diaryHtml()),
        `full ${full.ct.diaryHtml().slice(-110)} none ${none.ct.diaryHtml().slice(-90)}`); }
    { // Solids spawn-wait with the player in the cart footprint.
      const m = mk(); m.player.pos.x = m.ct.at.x; m.player.pos.z = m.ct.at.z; m.player.pos.y = m.ct.at.y;
      m.ct.update(0.1, 'play');
      const waited = m.rec.liveSolids.size;
      m.beside(6); m.ct.update(0.1, 'play');
      const landed = m.rec.liveSolids.size;
      m.setHour(23.5); m.ct.update(0.1, 'play');
      ok('dosa: solids spawn-wait in footprint, land on step-out, fixtures stay (run 161)',
        waited === 2 && landed === 7 && m.rec.liveSolids.size === 5,
        `waited ${waited} landed ${landed} fixtures ${m.rec.liveSolids.size}`); }
    { // Walk-away closes and lands nothing; stat caps hold —
      // the dosa feeds hunger and comfort, help lifts both.
      const m = mk(); m.beside(); m.ct.interact(); m.beside(10); m.ct.update(0.1, 'play');
      const closed = m.api.panelKind === null; m.key('Digit1');
      const cap = mk({ hunger: 90, comfort: 96 }); cap.beside(); cap.ct.interact(); cap.key('Digit1');
      const cap2 = mk({ comfort: 98, energy: 98 }); cap2.beside(); cap2.ct.interact(); cap2.key('Digit2');
      const cap3 = mk({ comfort: 96 }); cap3.beside(); cap3.ct.interact(); cap3.key('Digit3');
      ok('dosa: walk-away closes panel, digit lands nothing, caps hold (run 161)',
        closed && m.state.dosa.dosas === 0 && m.rec.spent === 0 &&
        cap.state.hunger === 100 && cap.state.comfort === 100 && cap.rec.spent === 60 &&
        cap2.state.comfort === 100 && cap2.state.energy === 100 &&
        cap3.state.comfort === 100 && cap3.state.dosa.talks === 1,
        `closed ${closed} cap ${cap.state.hunger}/${cap.state.comfort} cap2 ${cap2.state.comfort}/${cap2.state.energy} cap3 ${cap3.state.comfort}`); }
    { // Cash drains / stats fill behind the open panel: refusals
      // uncharged+unmarked, panel stays, talk still lands.
      const m = mk(); m.beside(); m.ct.interact(); m.state.cash = 5; m.key('Digit1');
      const brokeBehind = m.state.dosa.dosas === 0 && m.rec.spent === 0 && m.api.panelKind === 'dosa';
      m.key('Digit3');
      const f = mk(); f.beside(); f.ct.interact();
      f.state.hunger = 100; f.state.comfort = 100; f.state.energy = 100;
      f.key('Digit1'); f.key('Digit2');
      const fullBehind = f.state.dosa.dosas === 0 && f.state.dosa.helps === 0 &&
        f.rec.spent === 0 && f.api.panelKind === 'dosa';
      f.key('Digit3');
      ok('dosa: cash/stats move behind panel refused uncharged, talk lands (run 161)',
        brokeBehind && m.state.dosa.talks === 1 && fullBehind && f.state.dosa.talks === 1,
        `broke ${brokeBehind} talks ${m.state.dosa.talks} full ${fullBehind} ftalks ${f.state.dosa.talks}`); }
  }
}

// Run 162: Girish's Sugarcane Press — eight till four, sweet by the glass.
{
  let cnMod = null;
  try { cnMod = await import('../src/cane.js'); } catch { /* pre-feature */ }
  if (!cnMod?.createCane) {
    ok('cane module exists (run 162)', false, 'src/cane.js missing');
  } else {
    const mk = (over = {}) => {
      const places = over.noPlace ? {} : { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 } };
      const state = { cane: over.cane ?? { glasses: 0, helps: 0, talks: 0, lastGlass: '', lastHelp: '', lastTalk: '' },
        muse: { met: over.met ?? 1, bond: 10 }, cash: over.cash ?? 500, comfort: over.comfort ?? 40,
        energy: over.energy ?? 40, hunger: over.hunger ?? 40 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: !!over.swimming };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, spent: 0, liveSolids: new Set(), scene: new THREE.Scene() };
      let nextSolid = 1;
      const claimant = d => d != null ? { nearest: () => ({ d }) } : undefined;
      const api = { campus: over.campus ?? 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn), zombie: { active: !!over.zombie }, adda: { active: false },
        coconut: claimant(over.coconutD), mehndi: claimant(over.mehndiD), tale: claimant(over.taleD), cat: claimant(over.catD),
        pigeons: claimant(over.pigeonsD), paper: claimant(over.paperD), flower: claimant(over.flowerD),
        poet: claimant(over.poetD), watchman: claimant(over.watchmanD),
        muse: { hearCane: () => { if (!state.muse.met) return false; rec.heard++; return true; } } };
      let day = over.day ?? '2026-12-27'; let hour = over.hour ?? 11;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const ct = cnMod.createCane({ scene: rec.scene, world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
          removeSolid: h => rec.liveSolids.delete(h) },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => hour, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      api.cane = ct;
      const beside = (d = 3) => { player.pos.x = ct.at.x + d; player.pos.z = ct.at.z; player.pos.y = ct.at.y; };
      const key = (code, o2 = {}) => { for (const fn of rec.handlers)
        fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...o2 }); };
      return { ct, state, player, rec, api, beside, key, setDay: d => { day = d; }, setHour: h => { hour = h; } };
    };
    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('cane: press on both campuses, diary (run 162)',
        !!m.ct.at && !!r.ct.at && /girish|cane/i.test(m.ct.diaryHtml()), `ec ${!!m.ct.at} rr ${!!r.ct.at}`); }
    { const m = mk(); m.beside(); m.ct.interact(); m.key('Digit1', { repeat: true });
      const held = m.state.cane.glasses; m.key('Digit1');
      const got = { n: m.state.cane.glasses, spent: m.rec.spent, energy: m.state.energy, bond: m.rec.heard };
      m.ct.cd = 0; m.beside(); m.ct.interact(); m.key('Digit1');
      const again = { n: m.state.cane.glasses, spent: m.rec.spent, panel: m.api.panelKind };
      m.key('Digit2'); const helped = { n: m.state.cane.helps, spent: m.rec.spent };
      m.ct.cd = 0; m.beside(); m.ct.interact(); m.key('Digit3');
      ok('cane: juice once a day priced, help feed the press, press talk, held digit safe, bond+XP (run 162)',
        held === 0 && got.n === 1 && got.spent === 40 && got.energy > 40 && got.bond >= 1 &&
        again.n === 1 && again.spent === 40 && again.panel === 'cane' &&
        helped.n === 1 && helped.spent === 40 && m.state.cane.talks === 1 && m.rec.xp > 0,
        `held ${held} got ${JSON.stringify(got)} again ${JSON.stringify(again)} talks ${m.state.cane.talks}`); }
    { const broke = mk({ cash: 5 }); broke.beside(); broke.ct.interact(); broke.key('Digit1');
      const off = mk({ rewardsOff: true }); off.beside(); off.ct.interact(); off.key('Digit3');
      const s = cnMod.sanitizeCane({ glasses: -2, helps: 1e9, lastGlass: 'x' });
      ok('cane: broke refused uncharged+unmarked, rewards-paused ends visit; sanitize (run 162)',
        broke.state.cane.glasses === 0 && broke.rec.spent === 0 && broke.api.panelKind === 'cane' &&
        off.state.cane.talks === 0 && off.api.panelKind === null &&
        s.glasses === 0 && s.helps === 99999 && s.lastGlass === '',
        `broke ${broke.state.cane.glasses}/${broke.rec.spent}`); }
    { const early = mk({ hour: 7 }); early.beside();
      const late = mk({ hour: 16.5 }); late.beside();
      const zed = mk({ zombie: true }); zed.beside();
      const swim = mk({ swimming: true }); swim.beside();
      const closer = mk({ coconutD: 1 }); closer.beside(3);
      const farther = mk({ coconutD: 4.4 }); farther.beside(3);
      const spent = mk({ cane: { glasses: 3, helps: 1, talks: 1, lastGlass: '2026-12-27', lastHelp: '2026-12-27', lastTalk: '2026-12-27' } });
      spent.beside();
      const eve = mk(); eve.beside(); eve.ct.update(0.1, 'play');
      const solidsEve = eve.rec.liveSolids.size;
      eve.setHour(16.5); eve.ct.update(0.1, 'play');
      const desk = eve.rec.scene.getObjectByName('cane-press');
      ok('cane: eight till four only, gone in outbreak/swim, closer coconut wins F, spent yields, fixtures solid after hours (run 162)',
        early.ct.nearest() === null && late.ct.nearest() === null && zed.ct.nearest() === null && swim.ct.nearest() === null &&
        closer.ct.nearest() === null && !!farther.ct.nearest() &&
        spent.ct.nearest() === null && !!desk && solidsEve === 7 && eve.rec.liveSolids.size === 5,
        `early ${!!early.ct.nearest()} closer ${!!closer.ct.nearest()} solids ${solidsEve}->${eve.rec.liveSolids.size}`); }
    { const m = mk({ hour: 15.9 }); m.beside(); m.ct.interact(); m.setHour(16.1); m.ct.update(0.1, 'play');
      const closedLate = m.api.panelKind === null && m.state.cane.talks === 0;
      const greet = mk(); greet.player.pos.x = greet.ct.at.x + 14; greet.player.pos.z = greet.ct.at.z;
      greet.player.pos.y = greet.ct.at.y; greet.ct.update(0.1, 'play'); greet.ct.update(0.1, 'play');
      const roof = mk(); roof.player.pos.x = roof.ct.at.x + 5; roof.player.pos.z = roof.ct.at.z;
      roof.player.pos.y = roof.ct.at.y + 12; roof.ct.update(0.1, 'play');
      roof.player.pos.x = roof.ct.at.x + 14; roof.player.pos.y = roof.ct.at.y; roof.ct.update(0.1, 'play');
      const future = mk({ cane: { glasses: 1, helps: 1, talks: 1, lastGlass: '2026-12-28', lastHelp: '2026-12-28', lastTalk: '2026-12-28' } });
      future.beside();
      const claimants = Object.values(CLAIMS).flatMap(g => Object.keys(g));
      const yields = outbid({ cane: { nearest: () => ({ d: 1 }) } }, 'coconut', 3);
      const apart = stallsSoFar({ cane: { at: { x: 5, z: 6 } } });
      const spentBusy = mk({ cane: { glasses: 1, helps: 1, talks: 1, lastGlass: '2026-12-27', lastHelp: '2026-12-27', lastTalk: '2026-12-27' } });
      spentBusy.api.adda.active = true;
      const diary = spentBusy.ct.diaryHtml();
      ok('cane: panel closes at four; greets once, roof pass safe; future clamp; CLAIMS+STALLS; spent diary outranks busy (run 162)',
        closedLate &&
        greet.rec.say.filter(s2 => /girish|press|cane/i.test(s2)).length === 1 &&
        roof.rec.say.filter(s2 => /girish|press|cane/i.test(s2)).length === 1 &&
        future.ct.nearest() === null && future.state.cane.glasses === 1 &&
        claimants.includes('cane') && yields && apart.some(a => a.x === 5 && a.z === 6) &&
        /girish|cane/i.test(diary) && !/spoken for/i.test(diary),
        `late ${closedLate} greet ${greet.rec.say.length} roof ${roof.rec.say.length} claims ${claimants.includes('cane')} yields ${yields} diary ${diary.slice(-120)}`); }
    { const mid = mk({ hour: 15.9 }); mid.beside(); mid.ct.interact();
      mid.setDay('2026-12-28'); mid.setHour(11); mid.key('Digit3');
      const zed = mk(); zed.beside(); zed.ct.interact(); zed.api.zombie.active = true;
      zed.ct.update(0.1, 'play'); zed.key('Digit1');
      const part = mk(); part.beside(); part.ct.interact(); part.key('Digit4'); part.key('Digit9');
      const straySafe = part.api.panelKind === 'cane' && part.state.cane.glasses === 0;
      part.key('Digit1'); part.ct.cd = 0; part.beside();
      const prompt = part.ct.promptText();
      const swap = mk(); swap.beside(); swap.ct.interact();
      swap.state.cane = { glasses: 7, helps: 0, talks: 0, lastGlass: '', lastHelp: '', lastTalk: '' };
      swap.ct.update(0.1, 'play'); swap.key('Digit3');
      const full = mk({ energy: 100 }); full.beside(); full.ct.interact(); full.key('Digit1');
      const fullRefused = full.state.cane.glasses === 0 && full.rec.spent === 0 && full.api.panelKind === 'cane';
      ok('cane: midnight/outbreak behind panel lands nothing; stray digits safe; partial prompt honest; load-slot closes; full energy refuses juice (run 162)',
        mid.state.cane.talks === 0 && mid.api.panelKind === null &&
        zed.state.cane.glasses === 0 && zed.rec.spent === 0 && zed.api.panelKind === null &&
        straySafe && /press|help/i.test(prompt) && /talk/i.test(prompt) && !/a glass/i.test(prompt) &&
        swap.api.panelKind === null && swap.state.cane.talks === 0 && fullRefused,
        `mid ${mid.state.cane.talks} zed ${zed.state.cane.glasses} stray ${straySafe} prompt ${prompt} swap ${swap.api.panelKind} full ${fullRefused}`); }
    { // Run 164 hunt: morning neighbours both ways (pigeons till
      // ten, paper till nine, flower from six, coconut from ten,
      // mehndi from eleven); eight/four sharp; adda closes panel.
      const closer = mk({ pigeonsD: 1 }); closer.beside(3);
      const farther = mk({ paperD: 4.4, flowerD: 4.5, coconutD: 4.6, mehndiD: 4.7 }); farther.beside(3);
      const before = mk({ hour: 7.99 }); before.beside();
      const sharp = mk({ hour: 8 }); sharp.beside();
      const four = mk({ hour: 16 }); four.beside();
      const small = mk({ hour: 0.5 });
      const adda = mk(); adda.beside(); adda.ct.interact();
      adda.api.adda.active = true; adda.ct.update(0.1, 'play'); adda.key('Digit1');
      ok('cane: pigeons/paper/flower/coconut/mehndi neighbours both ways, eight and four sharp, adda closes panel (run 164)',
        closer.ct.nearest() === null && !!farther.ct.nearest() &&
        before.ct.nearest() === null && /eight this morning/.test(before.ct.diaryHtml()) &&
        !!sharp.ct.nearest() && four.ct.nearest() === null &&
        /eight tomorrow morning/.test(four.ct.diaryHtml()) &&
        /eight this morning/.test(small.ct.diaryHtml()) &&
        adda.api.panelKind === null && adda.state.cane.glasses === 0 && adda.rec.spent === 0,
        `closer ${!!closer.ct.nearest()} farther ${!!farther.ct.nearest()} sharp ${!!sharp.ct.nearest()} adda ${adda.api.panelKind}`); }
    { // Greeting: silent before eight, busy lane at eight defers
      // unmarked and lands once; full energy gets no juice pitch.
      const g = mk({ hour: 7.5 });
      g.player.pos.x = g.ct.at.x + 14; g.player.pos.z = g.ct.at.z; g.player.pos.y = g.ct.at.y;
      g.ct.update(0.1, 'play');
      const earlySilent = g.rec.say.length === 0;
      g.setHour(8); g.api.__greetAt = Date.now(); g.ct.update(0.1, 'play');
      const deferred = g.rec.say.length === 0;
      g.api.__greetAt = 0; g.ct.update(0.1, 'play'); g.ct.update(0.1, 'play');
      const full = mk({ energy: 100 });
      full.player.pos.x = full.ct.at.x + 14; full.player.pos.z = full.ct.at.z; full.player.pos.y = full.ct.at.y;
      full.ct.update(0.1, 'play');
      ok('cane: greeting silent before eight, busy lane defers unmarked, full energy unpitched (run 164)',
        earlySilent && deferred &&
        g.rec.say.filter(s2 => /girish|press|cane/i.test(s2)).length === 1 &&
        full.rec.say.length === 1 && !/crushing cane at his press/.test(full.rec.say[0]),
        `early ${earlySilent} deferred ${deferred} greet ${g.rec.say.length} full ${full.rec.say[0]}`); }
    { // Diary partials: full energy never promises a glass;
      // spent-in-effect names only acts done; no-corner honest.
      const full = mk({ energy: 100 });
      const spentFx = mk({ energy: 100, comfort: 100,
        cane: { glasses: 0, helps: 0, talks: 1, lastGlass: '', lastHelp: '', lastTalk: '2026-12-27' } });
      spentFx.beside();
      const none = mk({ noPlace: true });
      none.ct.update(0.1, 'play');
      ok('cane: diary partials honest, spent-in-effect yields F, no-corner diary (run 164)',
        !/a glass of cane juice/.test(full.ct.diaryHtml()) && /help feed the press/.test(full.ct.diaryHtml()) &&
        spentFx.ct.nearest() === null && /Nothing left/.test(spentFx.ct.diaryHtml()) &&
        /talk heard/.test(spentFx.ct.diaryHtml()) && !/juice drunk|press fed/.test(spentFx.ct.diaryHtml()) &&
        none.ct.at === null && none.ct.nearest() === null &&
        !/at the press now|sets the press up at eight/.test(none.ct.diaryHtml()),
        `full ${full.ct.diaryHtml().slice(-110)} none ${none.ct.diaryHtml().slice(-90)}`); }
    { // Solids spawn-wait with the player in the press footprint.
      const m = mk(); m.player.pos.x = m.ct.at.x; m.player.pos.z = m.ct.at.z; m.player.pos.y = m.ct.at.y;
      m.ct.update(0.1, 'play');
      const waited = m.rec.liveSolids.size;
      m.beside(6); m.ct.update(0.1, 'play');
      const landed = m.rec.liveSolids.size;
      m.setHour(16.5); m.ct.update(0.1, 'play');
      ok('cane: solids spawn-wait in footprint, land on step-out, fixtures stay (run 164)',
        waited === 2 && landed === 7 && m.rec.liveSolids.size === 5,
        `waited ${waited} landed ${landed} fixtures ${m.rec.liveSolids.size}`); }
    { // Walk-away closes and lands nothing; stat caps hold —
      // the juice lifts energy/hunger/comfort, help lifts two.
      const m = mk(); m.beside(); m.ct.interact(); m.beside(10); m.ct.update(0.1, 'play');
      const closed = m.api.panelKind === null; m.key('Digit1');
      const cap = mk({ energy: 90, hunger: 96, comfort: 96 }); cap.beside(); cap.ct.interact(); cap.key('Digit1');
      const cap2 = mk({ comfort: 98, energy: 98 }); cap2.beside(); cap2.ct.interact(); cap2.key('Digit2');
      const cap3 = mk({ comfort: 96 }); cap3.beside(); cap3.ct.interact(); cap3.key('Digit3');
      ok('cane: walk-away closes panel, digit lands nothing, caps hold (run 164)',
        closed && m.state.cane.glasses === 0 && m.rec.spent === 0 &&
        cap.state.energy === 100 && cap.state.hunger === 100 && cap.state.comfort === 100 && cap.rec.spent === 40 &&
        cap2.state.comfort === 100 && cap2.state.energy === 100 &&
        cap3.state.comfort === 100 && cap3.state.cane.talks === 1,
        `closed ${closed} cap ${cap.state.energy}/${cap.state.hunger}/${cap.state.comfort} cap2 ${cap2.state.comfort}/${cap2.state.energy} cap3 ${cap3.state.comfort}`); }
    { // Cash drains / stats fill behind the open panel: refusals
      // uncharged+unmarked, panel stays, talk still lands.
      const m = mk(); m.beside(); m.ct.interact(); m.state.cash = 5; m.key('Digit1');
      const brokeBehind = m.state.cane.glasses === 0 && m.rec.spent === 0 && m.api.panelKind === 'cane';
      m.key('Digit3');
      const f = mk(); f.beside(); f.ct.interact();
      f.state.energy = 100; f.state.comfort = 100;
      f.key('Digit1'); f.key('Digit2');
      const fullBehind = f.state.cane.glasses === 0 && f.state.cane.helps === 0 &&
        f.rec.spent === 0 && f.api.panelKind === 'cane';
      f.key('Digit3');
      ok('cane: cash/stats move behind panel refused uncharged, talk lands (run 164)',
        brokeBehind && m.state.cane.talks === 1 && fullBehind && f.state.cane.talks === 1,
        `broke ${brokeBehind} talks ${m.state.cane.talks} full ${fullBehind} ftalks ${f.state.cane.talks}`); }
  }
}


// Run 163, garden pass 6 probes: diary chain copies (16 stalls
// missing the no-corner branch kulfi got in run 154), worldMovedOn
// copies, hand-kept apart lists duplicating stallsSoFar.
{
  const mkNone = async (file, create, hour) => {
    const mod = await import(file);
    const state = { muse: { met: 1, bond: 10 }, cash: 500, comfort: 40, energy: 40, hunger: 40 };
    const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: false };
    const api = { campus: 'ec', panelOpen: false, panelKind: null, rewardsOff: () => false,
      gainXp() {}, spend: () => true, onPanelClose() {}, zombie: { active: false },
      adda: { active: false }, muse: {} };
    const realAdd = globalThis.addEventListener;
    globalThis.addEventListener = () => {};
    const ct = mod[create]({ scene: new THREE.Scene(), world: { roads: [], areas: [] },
      spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
        addSolid: () => 1, removeSolid() {} },
      player, api, state, save() {}, say() {},
      openPanel: k => { api.panelKind = k; api.panelOpen = true; },
      closePanel: () => { api.panelKind = null; api.panelOpen = false; },
      place: () => null, sound: { blip() {} }, dialogueBusy: () => false,
      getHour: () => hour, today: () => '2026-12-27' });
    if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
    return ct;
  };
  { // No corner found: the diary must not claim a stand, a wall
    // court, or an opening hour on this campus.
    const bal = await mkNone('../src/balloon.js', 'createBalloon', 17);
    const cat = await mkNone('../src/cat.js', 'createCat', 18);
    const pig = await mkNone('../src/pigeons.js', 'createPigeons', 8);
    ok('garden: no-corner diary honest at balloon/cat/pigeons (run 163)',
      bal.at === null && cat.at === null && pig.at === null &&
      !/at the stand now|back at three|stand stands empty/.test(bal.diaryHtml()) &&
      !/on the wall now|Court resumes|wall stands empty/.test(cat.diaryHtml()) &&
      !/at the bench now|back at six|bench stands empty/.test(pig.diaryHtml()),
      `bal ${bal.diaryHtml().slice(-100)} cat ${cat.diaryHtml().slice(-100)}`); }
  { // One diary ordering for every stall: no-corner, outbreak,
    // closed, spent (outranks busy), busy, open.
    const ip = await import('../src/interplay.js');
    const lines = { noSpot: 'N', zombie: 'Z', closed: 'C', spent: 'S', busy: 'B', open: 'O' };
    const at = { x: 0, z: 0 };
    const pick = o => ip.diaryNow?.({ at, zombie: false, open: true, spent: false, busy: false, lines, ...o });
    ok('garden: diaryNow orders no-corner/outbreak/closed/spent/busy/open (run 163)',
      pick({ at: null, zombie: true }) === 'N' && pick({ zombie: true, open: false }) === 'Z' &&
      pick({ open: false, spent: true }) === 'C' && pick({ spent: true, busy: true }) === 'S' &&
      pick({ busy: true }) === 'B' && pick({}) === 'O',
      `diaryNow ${typeof ip.diaryNow}`); }
  { // One moved-on check: far, high, shut, busy world, vehicle,
    // swim all close the panel; beside and open does not.
    const ip = await import('../src/interplay.js');
    const at = { x: 0, y: 0, z: 0 };
    const player = { pos: { x: 3, y: 0, z: 0 }, vehicle: null, flying: false, seat: null, swimming: false };
    const api = { zombie: { active: false } };
    const mv = (p, o) => ip.movedOn?.(api, at, { ...player, ...p }, o);
    ok('garden: movedOn far/high/shut/busy/vehicle/swim, calm beside (run 163)',
      mv({}) === false && mv({ pos: { x: 8, y: 0, z: 0 } }) === true &&
      mv({ pos: { x: 3, y: 4, z: 0 } }) === true && mv({}, { shut: true }) === true &&
      mv({ vehicle: {} }) === true && mv({ swimming: true }) === true &&
      mv({ pos: { x: 6.5, y: 0, z: 0 } }, { r: 6 }) === true &&
      mv({ pos: { x: 6.5, y: 0, z: 0 } }) === false &&
      ip.movedOn?.(api, null, player) === true &&
      ip.movedOn?.({ zombie: { active: true } }, at, player) === true,
      `movedOn ${typeof ip.movedOn}`); }
  { // stallsSoFar already names every stall the hand-kept apart
    // lists repeated: a neighbour on the search centre pushes the
    // new stall at least 9 m away with no manual list.
    const cn = await import('../src/cane.js');
    const state = { muse: { met: 1, bond: 10 }, cash: 500, comfort: 40, energy: 40, hunger: 40 };
    const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: false };
    const api = { campus: 'ec', panelOpen: false, panelKind: null, rewardsOff: () => false,
      gainXp() {}, spend: () => true, onPanelClose() {}, zombie: { active: false },
      adda: { active: false }, balloon: { at: { x: 26, y: 0, z: -18 } },
      muse: { corner: { x: 26, y: 0, z: -18 } } };
    const realAdd = globalThis.addEventListener;
    globalThis.addEventListener = () => {};
    const ct = cn.createCane({ scene: new THREE.Scene(), world: { roads: [], areas: [] },
      spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
        addSolid: () => 1, removeSolid() {} },
      player, api, state, save() {}, say() {},
      openPanel: k => { api.panelKind = k; api.panelOpen = true; },
      closePanel: () => { api.panelKind = null; api.panelOpen = false; },
      place: () => ({ x: 0, z: 0 }), sound: { blip() {} }, dialogueBusy: () => false,
      getHour: () => 11, today: () => '2026-12-27' });
    if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
    ok('garden: apart from stallsSoFar alone keeps 9 m from neighbours (run 163)',
      !!ct.at && Math.hypot(ct.at.x - 26, ct.at.z + 18) >= 9,
      `at ${ct.at?.x},${ct.at?.z}`); }
}

// Run 165: Devappa's Bhutta — four till nine, corn over coals.
{
  let bhMod = null;
  try { bhMod = await import('../src/bhutta.js'); } catch { /* pre-feature */ }
  if (!bhMod?.createBhutta) {
    ok('bhutta module exists (run 165)', false, 'src/bhutta.js missing');
  } else {
    const mk = (over = {}) => {
      const places = over.noPlace ? {} : { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 } };
      const state = { bhutta: over.bhutta ?? { cobs: 0, helps: 0, talks: 0, lastCob: '', lastHelp: '', lastTalk: '' },
        muse: { met: over.met ?? 1, bond: 10 }, cash: over.cash ?? 500, comfort: over.comfort ?? 40,
        energy: over.energy ?? 40, hunger: over.hunger ?? 40 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: !!over.swimming };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, spent: 0, liveSolids: new Set(), scene: new THREE.Scene() };
      let nextSolid = 1;
      const claimant = d => d != null ? { nearest: () => ({ d }) } : undefined;
      const api = { campus: over.campus ?? 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn), zombie: { active: !!over.zombie }, adda: { active: false },
        puri: claimant(over.puriD), kulfi: claimant(over.kulfiD), poet: claimant(over.poetD),
        dosa: claimant(over.dosaD), cat: claimant(over.catD), balloon: claimant(over.balloonD),
        muse: { hearBhutta: () => { if (!state.muse.met) return false; rec.heard++; return true; } } };
      let day = over.day ?? '2026-12-28'; let hour = over.hour ?? 18;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const ct = bhMod.createBhutta({ scene: rec.scene, world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
          removeSolid: h => rec.liveSolids.delete(h) },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => hour, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      api.bhutta = ct;
      const beside = (d = 3) => { player.pos.x = ct.at.x + d; player.pos.z = ct.at.z; player.pos.y = ct.at.y; };
      const key = (code, o2 = {}) => { for (const fn of rec.handlers)
        fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...o2 }); };
      return { ct, state, player, rec, api, beside, key, setDay: d => { day = d; }, setHour: h => { hour = h; } };
    };
    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('bhutta: brazier on both campuses, diary (run 165)',
        !!m.ct.at && !!r.ct.at && /devappa|bhutta|corn/i.test(m.ct.diaryHtml()), `ec ${!!m.ct.at} rr ${!!r.ct.at}`); }
    { const m = mk(); m.beside(); m.ct.interact(); m.key('Digit1', { repeat: true });
      const held = m.state.bhutta.cobs; m.key('Digit1');
      const got = { n: m.state.bhutta.cobs, spent: m.rec.spent, hunger: m.state.hunger, bond: m.rec.heard };
      m.ct.cd = 0; m.beside(); m.ct.interact(); m.key('Digit1');
      const again = { n: m.state.bhutta.cobs, spent: m.rec.spent, panel: m.api.panelKind };
      m.key('Digit2'); const helped = { n: m.state.bhutta.helps, spent: m.rec.spent };
      m.ct.cd = 0; m.beside(); m.ct.interact(); m.key('Digit3');
      ok('bhutta: cob once a day priced, help fan the coals, coal talk, held digit safe, bond+XP (run 165)',
        held === 0 && got.n === 1 && got.spent === 30 && got.hunger > 40 && got.bond >= 1 &&
        again.n === 1 && again.spent === 30 && again.panel === 'bhutta' &&
        helped.n === 1 && helped.spent === 30 && m.state.bhutta.talks === 1 && m.rec.xp > 0,
        `held ${held} got ${JSON.stringify(got)} again ${JSON.stringify(again)} talks ${m.state.bhutta.talks}`); }
    { const broke = mk({ cash: 5 }); broke.beside(); broke.ct.interact(); broke.key('Digit1');
      const off = mk({ rewardsOff: true }); off.beside(); off.ct.interact(); off.key('Digit3');
      const s = bhMod.sanitizeBhutta({ cobs: -2, helps: 1e9, lastCob: 'x' });
      ok('bhutta: broke refused uncharged+unmarked, rewards-paused ends visit; sanitize (run 165)',
        broke.state.bhutta.cobs === 0 && broke.rec.spent === 0 && broke.api.panelKind === 'bhutta' &&
        off.state.bhutta.talks === 0 && off.api.panelKind === null &&
        s.cobs === 0 && s.helps === 99999 && s.lastCob === '',
        `broke ${broke.state.bhutta.cobs}/${broke.rec.spent}`); }
    { const early = mk({ hour: 15 }); early.beside();
      const late = mk({ hour: 21.5 }); late.beside();
      const zed = mk({ zombie: true }); zed.beside();
      const swim = mk({ swimming: true }); swim.beside();
      const closer = mk({ puriD: 1 }); closer.beside(3);
      const farther = mk({ puriD: 4.4 }); farther.beside(3);
      const spent = mk({ bhutta: { cobs: 3, helps: 1, talks: 1, lastCob: '2026-12-28', lastHelp: '2026-12-28', lastTalk: '2026-12-28' } });
      spent.beside();
      const eve = mk(); eve.beside(); eve.ct.update(0.1, 'play');
      const solidsEve = eve.rec.liveSolids.size;
      eve.setHour(21.5); eve.ct.update(0.1, 'play');
      const desk = eve.rec.scene.getObjectByName('bhutta-brazier');
      ok('bhutta: four till nine only, gone in outbreak/swim, closer puri wins F, spent yields, fixtures solid after hours (run 165)',
        early.ct.nearest() === null && late.ct.nearest() === null && zed.ct.nearest() === null && swim.ct.nearest() === null &&
        closer.ct.nearest() === null && !!farther.ct.nearest() &&
        spent.ct.nearest() === null && !!desk && solidsEve === 7 && eve.rec.liveSolids.size === 5,
        `early ${!!early.ct.nearest()} closer ${!!closer.ct.nearest()} solids ${solidsEve}->${eve.rec.liveSolids.size}`); }
    { const m = mk({ hour: 20.9 }); m.beside(); m.ct.interact(); m.setHour(21.1); m.ct.update(0.1, 'play');
      const closedLate = m.api.panelKind === null && m.state.bhutta.talks === 0;
      const greet = mk(); greet.player.pos.x = greet.ct.at.x + 14; greet.player.pos.z = greet.ct.at.z;
      greet.player.pos.y = greet.ct.at.y; greet.ct.update(0.1, 'play'); greet.ct.update(0.1, 'play');
      const roof = mk(); roof.player.pos.x = roof.ct.at.x + 5; roof.player.pos.z = roof.ct.at.z;
      roof.player.pos.y = roof.ct.at.y + 12; roof.ct.update(0.1, 'play');
      roof.player.pos.x = roof.ct.at.x + 14; roof.player.pos.y = roof.ct.at.y; roof.ct.update(0.1, 'play');
      const future = mk({ bhutta: { cobs: 1, helps: 1, talks: 1, lastCob: '2026-12-29', lastHelp: '2026-12-29', lastTalk: '2026-12-29' } });
      future.beside();
      const claimants = Object.values(CLAIMS).flatMap(g => Object.keys(g));
      const yields = outbid({ bhutta: { nearest: () => ({ d: 1 }) } }, 'puri', 3);
      const apart = stallsSoFar({ bhutta: { at: { x: 5, z: 6 } } });
      const spentBusy = mk({ bhutta: { cobs: 1, helps: 1, talks: 1, lastCob: '2026-12-28', lastHelp: '2026-12-28', lastTalk: '2026-12-28' } });
      spentBusy.api.adda.active = true;
      const diary = spentBusy.ct.diaryHtml();
      ok('bhutta: panel closes at nine; greets once, roof pass safe; future clamp; CLAIMS+STALLS; spent diary outranks busy (run 165)',
        closedLate &&
        greet.rec.say.filter(s2 => /devappa|bhutta|corn|coal/i.test(s2)).length === 1 &&
        roof.rec.say.filter(s2 => /devappa|bhutta|corn|coal/i.test(s2)).length === 1 &&
        future.ct.nearest() === null && future.state.bhutta.cobs === 1 &&
        claimants.includes('bhutta') && yields && apart.some(a => a.x === 5 && a.z === 6) &&
        /devappa|bhutta/i.test(diary) && !/spoken for/i.test(diary),
        `late ${closedLate} greet ${greet.rec.say.length} roof ${roof.rec.say.length} claims ${claimants.includes('bhutta')} yields ${yields} diary ${diary.slice(-120)}`); }
    { const mid = mk({ hour: 20.9 }); mid.beside(); mid.ct.interact();
      mid.setDay('2026-12-29'); mid.setHour(18); mid.key('Digit3');
      const zed = mk(); zed.beside(); zed.ct.interact(); zed.api.zombie.active = true;
      zed.ct.update(0.1, 'play'); zed.key('Digit1');
      const part = mk(); part.beside(); part.ct.interact(); part.key('Digit4'); part.key('Digit9');
      const straySafe = part.api.panelKind === 'bhutta' && part.state.bhutta.cobs === 0;
      part.key('Digit1'); part.ct.cd = 0; part.beside();
      const prompt = part.ct.promptText();
      const swap = mk(); swap.beside(); swap.ct.interact();
      swap.state.bhutta = { cobs: 7, helps: 0, talks: 0, lastCob: '', lastHelp: '', lastTalk: '' };
      swap.ct.update(0.1, 'play'); swap.key('Digit3');
      const full = mk({ hunger: 100 }); full.beside(); full.ct.interact(); full.key('Digit1');
      const fullRefused = full.state.bhutta.cobs === 0 && full.rec.spent === 0 && full.api.panelKind === 'bhutta';
      ok('bhutta: midnight/outbreak behind panel lands nothing; stray digits safe; partial prompt honest; load-slot closes; full hunger refuses cob (run 165)',
        mid.state.bhutta.talks === 0 && mid.api.panelKind === null &&
        zed.state.bhutta.cobs === 0 && zed.rec.spent === 0 && zed.api.panelKind === null &&
        straySafe && /coal|help|fan/i.test(prompt) && /talk/i.test(prompt) && !/a cob/i.test(prompt) &&
        swap.api.panelKind === null && swap.state.bhutta.talks === 0 && fullRefused,
        `mid ${mid.state.bhutta.talks} zed ${zed.state.bhutta.cobs} stray ${straySafe} prompt ${prompt} swap ${swap.api.panelKind} full ${fullRefused}`); }
    { // Run 166 hunt: dusk neighbours both ways (puri till half
      // nine, kulfi till ten, poet/cat till nine, dosa from seven,
      // balloon till eight); four/nine sharp; adda closes panel.
      const closerEach = ['puri', 'kulfi', 'poet', 'dosa', 'cat', 'balloon'].every(k => {
        const c = mk({ [k + 'D']: 1 }); c.beside(3); return c.ct.nearest() === null; });
      const farther = mk({ puriD: 4.4, kulfiD: 4.5, poetD: 4.6, dosaD: 4.7, catD: 4.8, balloonD: 4.9 });
      farther.beside(3);
      const before = mk({ hour: 15.99 }); before.beside();
      const sharp = mk({ hour: 16 }); sharp.beside();
      const nine = mk({ hour: 21 }); nine.beside();
      const small = mk({ hour: 0.5 });
      const adda = mk(); adda.beside(); adda.ct.interact();
      adda.api.adda.active = true; adda.ct.update(0.1, 'play'); adda.key('Digit1');
      ok('bhutta: puri/kulfi/poet/dosa/cat/balloon neighbours both ways, four and nine sharp, adda closes panel (run 166)',
        closerEach && !!farther.ct.nearest() &&
        before.ct.nearest() === null && /four this evening/.test(before.ct.diaryHtml()) &&
        !!sharp.ct.nearest() && nine.ct.nearest() === null &&
        /four tomorrow evening/.test(nine.ct.diaryHtml()) &&
        /four this evening/.test(small.ct.diaryHtml()) &&
        adda.api.panelKind === null && adda.state.bhutta.cobs === 0 && adda.rec.spent === 0,
        `closerEach ${closerEach} farther ${!!farther.ct.nearest()} sharp ${!!sharp.ct.nearest()} adda ${adda.api.panelKind}`); }
    { // Greeting: silent before four, busy lane at four defers
      // unmarked and lands once; full hunger gets no cob pitch.
      const g = mk({ hour: 15.5 });
      g.player.pos.x = g.ct.at.x + 14; g.player.pos.z = g.ct.at.z; g.player.pos.y = g.ct.at.y;
      g.ct.update(0.1, 'play');
      const earlySilent = g.rec.say.length === 0;
      g.setHour(16); g.api.__greetAt = Date.now(); g.ct.update(0.1, 'play');
      const deferred = g.rec.say.length === 0;
      g.api.__greetAt = 0; g.ct.update(0.1, 'play'); g.ct.update(0.1, 'play');
      const full = mk({ hunger: 100 });
      full.player.pos.x = full.ct.at.x + 14; full.player.pos.z = full.ct.at.z; full.player.pos.y = full.ct.at.y;
      full.ct.update(0.1, 'play');
      ok('bhutta: greeting silent before four, busy lane defers unmarked, full hunger unpitched (run 166)',
        earlySilent && deferred &&
        g.rec.say.filter(s2 => /devappa|bhutta|corn|coal/i.test(s2)).length === 1 &&
        full.rec.say.length === 1 && !/roasting corn over his coals/.test(full.rec.say[0]),
        `early ${earlySilent} deferred ${deferred} greet ${g.rec.say.length} full ${full.rec.say[0]}`); }
    { // Diary partials: full hunger never promises a cob;
      // spent-in-effect names only acts done; no-corner honest.
      const full = mk({ hunger: 100 });
      const spentFx = mk({ hunger: 100, comfort: 100, energy: 100,
        bhutta: { cobs: 0, helps: 0, talks: 1, lastCob: '', lastHelp: '', lastTalk: '2026-12-28' } });
      spentFx.beside();
      const none = mk({ noPlace: true });
      none.ct.update(0.1, 'play');
      ok('bhutta: diary partials honest, spent-in-effect yields F, no-corner diary (run 166)',
        !/a roasted cob/.test(full.ct.diaryHtml()) && /help fan the coals/.test(full.ct.diaryHtml()) &&
        spentFx.ct.nearest() === null && /Nothing left/.test(spentFx.ct.diaryHtml()) &&
        /talk heard/.test(spentFx.ct.diaryHtml()) && !/cob eaten|coals fanned/.test(spentFx.ct.diaryHtml()) &&
        none.ct.at === null && none.ct.nearest() === null &&
        !/at the brazier now|lights the coals at four/.test(none.ct.diaryHtml()),
        `full ${full.ct.diaryHtml().slice(-110)} none ${none.ct.diaryHtml().slice(-90)}`); }
    { // Solids spawn-wait with the player in the brazier footprint.
      const m = mk(); m.player.pos.x = m.ct.at.x; m.player.pos.z = m.ct.at.z; m.player.pos.y = m.ct.at.y;
      m.ct.update(0.1, 'play');
      const waited = m.rec.liveSolids.size;
      m.beside(6); m.ct.update(0.1, 'play');
      const landed = m.rec.liveSolids.size;
      m.setHour(21.5); m.ct.update(0.1, 'play');
      ok('bhutta: solids spawn-wait in footprint, land on step-out, fixtures stay (run 166)',
        waited === 2 && landed === 7 && m.rec.liveSolids.size === 5,
        `waited ${waited} landed ${landed} fixtures ${m.rec.liveSolids.size}`); }
    { // Walk-away closes and lands nothing; stat caps hold —
      // the cob lifts hunger/comfort/energy, help lifts two.
      const m = mk(); m.beside(); m.ct.interact(); m.beside(10); m.ct.update(0.1, 'play');
      const closed = m.api.panelKind === null; m.key('Digit1');
      const cap = mk({ hunger: 96, comfort: 96, energy: 98 }); cap.beside(); cap.ct.interact(); cap.key('Digit1');
      const cap2 = mk({ comfort: 98, energy: 98 }); cap2.beside(); cap2.ct.interact(); cap2.key('Digit2');
      const cap3 = mk({ comfort: 96 }); cap3.beside(); cap3.ct.interact(); cap3.key('Digit3');
      ok('bhutta: walk-away closes panel, digit lands nothing, caps hold (run 166)',
        closed && m.state.bhutta.cobs === 0 && m.rec.spent === 0 &&
        cap.state.hunger === 100 && cap.state.comfort === 100 && cap.state.energy === 100 && cap.rec.spent === 30 &&
        cap2.state.comfort === 100 && cap2.state.energy === 100 &&
        cap3.state.comfort === 100 && cap3.state.bhutta.talks === 1,
        `closed ${closed} cap ${cap.state.hunger}/${cap.state.comfort}/${cap.state.energy} cap2 ${cap2.state.comfort}/${cap2.state.energy} cap3 ${cap3.state.comfort}`); }
    { // Cash drains / stats fill behind the open panel: refusals
      // uncharged+unmarked, panel stays, talk still lands.
      const m = mk(); m.beside(); m.ct.interact(); m.state.cash = 5; m.key('Digit1');
      const brokeBehind = m.state.bhutta.cobs === 0 && m.rec.spent === 0 && m.api.panelKind === 'bhutta';
      m.key('Digit3');
      const f = mk(); f.beside(); f.ct.interact();
      f.state.hunger = 100; f.state.comfort = 100; f.state.energy = 100;
      f.key('Digit1'); f.key('Digit2');
      const fullBehind = f.state.bhutta.cobs === 0 && f.state.bhutta.helps === 0 &&
        f.rec.spent === 0 && f.api.panelKind === 'bhutta';
      f.key('Digit3');
      ok('bhutta: cash/stats move behind panel refused uncharged, talk lands (run 166)',
        brokeBehind && m.state.bhutta.talks === 1 && fullBehind && f.state.bhutta.talks === 1,
        `broke ${brokeBehind} talks ${m.state.bhutta.talks} full ${fullBehind} ftalks ${f.state.bhutta.talks}`); }
  }
}


// Run 167: Yusuf's Fruit Cart — nine till six, bananas in the shade.
{
  let frMod = null;
  try { frMod = await import('../src/fruit.js'); } catch { /* pre-feature */ }
  if (!frMod?.createFruit) {
    ok('fruit module exists (run 167)', false, 'src/fruit.js missing');
  } else {
    const mk = (over = {}) => {
      const places = over.noPlace ? {} : { Plaza: { x: 0, z: 0 }, 'PES Lawn': { x: 0, z: 0 } };
      const state = { fruit: over.fruit ?? { bunches: 0, helps: 0, talks: 0, lastBunch: '', lastHelp: '', lastTalk: '' },
        muse: { met: over.met ?? 1, bond: 10 }, cash: over.cash ?? 500, comfort: over.comfort ?? 40,
        energy: over.energy ?? 40, hunger: over.hunger ?? 40 };
      const player = { pos: { x: 400, y: 0, z: 400 }, vehicle: null, flying: false, seat: null, swimming: !!over.swimming };
      const rec = { say: [], xp: 0, panels: [], closeHooks: [], handlers: [], heard: 0, spent: 0, liveSolids: new Set(), scene: new THREE.Scene() };
      let nextSolid = 1;
      const claimant = d => d != null ? { nearest: () => ({ d }) } : undefined;
      const api = { campus: over.campus ?? 'ec', panelOpen: false, panelKind: null,
        rewardsOff: () => !!over.rewardsOff, gainXp: n => { rec.xp += n; },
        spend: n => { if (state.cash < n) return false; state.cash -= n; rec.spent += n; return true; },
        onPanelClose: fn => rec.closeHooks.push(fn), zombie: { active: !!over.zombie }, adda: { active: false },
        cane: claimant(over.caneD), kulfi: claimant(over.kulfiD), poet: claimant(over.poetD),
        dosa: claimant(over.dosaD), cat: claimant(over.catD), balloon: claimant(over.balloonD),
        coconut: claimant(over.coconutD), mehndi: claimant(over.mehndiD), pigeons: claimant(over.pigeonsD),
        flower: claimant(over.flowerD), chess: claimant(over.chessD),
        muse: { hearFruit: () => { if (!state.muse.met) return false; rec.heard++; return true; } } };
      let day = over.day ?? '2026-12-28'; let hour = over.hour ?? 12;
      const realAdd = globalThis.addEventListener;
      globalThis.addEventListener = (t2, fn) => { if (t2 === 'keydown') rec.handlers.push(fn); };
      const ct = frMod.createFruit({ scene: rec.scene, world: { roads: [], areas: [] },
        spatial: { groundAt: () => 0, solidAt: () => -1, collide() {},
          addSolid: () => { const h = nextSolid++; rec.liveSolids.add(h); return h; },
          removeSolid: h => rec.liveSolids.delete(h) },
        player, api, state, save() {}, say: t2 => rec.say.push(t2),
        openPanel: (k, h) => { api.panelKind = k; api.panelOpen = true; rec.panels.push([k, h]); },
        closePanel: () => { const k = api.panelKind; api.panelKind = null; api.panelOpen = false; rec.closeHooks.forEach(f => f(k)); },
        place: n => places[n] ?? null, sound: { blip() {} }, dialogueBusy: () => false,
        getHour: () => hour, today: () => day });
      if (realAdd) globalThis.addEventListener = realAdd; else delete globalThis.addEventListener;
      api.fruit = ct;
      const beside = (d = 3) => { player.pos.x = ct.at.x + d; player.pos.z = ct.at.z; player.pos.y = ct.at.y; };
      const key = (code, o2 = {}) => { for (const fn of rec.handlers)
        fn({ code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, target: { tagName: 'BODY' }, ...o2 }); };
      return { ct, state, player, rec, api, beside, key, setDay: d => { day = d; }, setHour: h => { hour = h; } };
    };
    { const m = mk(); const r = mk({ campus: 'rr' });
      ok('fruit: cart on both campuses, diary (run 167)',
        !!m.ct.at && !!r.ct.at && /yusuf|fruit|banana/i.test(m.ct.diaryHtml()), `ec ${!!m.ct.at} rr ${!!r.ct.at}`); }
    { const m = mk(); m.beside(); m.ct.interact(); m.key('Digit1', { repeat: true });
      const held = m.state.fruit.bunches; m.key('Digit1');
      const got = { n: m.state.fruit.bunches, spent: m.rec.spent, hunger: m.state.hunger, bond: m.rec.heard };
      m.ct.cd = 0; m.beside(); m.ct.interact(); m.key('Digit1');
      const again = { n: m.state.fruit.bunches, spent: m.rec.spent, panel: m.api.panelKind };
      m.key('Digit2'); const helped = { n: m.state.fruit.helps, spent: m.rec.spent };
      m.ct.cd = 0; m.beside(); m.ct.interact(); m.key('Digit3');
      ok('fruit: bunch once a day priced, help stack the fruit, cart talk, held digit safe, bond+XP (run 167)',
        held === 0 && got.n === 1 && got.spent === 50 && got.hunger > 40 && got.bond >= 1 &&
        again.n === 1 && again.spent === 50 && again.panel === 'fruit' &&
        helped.n === 1 && helped.spent === 50 && m.state.fruit.talks === 1 && m.rec.xp > 0,
        `held ${held} got ${JSON.stringify(got)} again ${JSON.stringify(again)} talks ${m.state.fruit.talks}`); }
    { const broke = mk({ cash: 5 }); broke.beside(); broke.ct.interact(); broke.key('Digit1');
      const off = mk({ rewardsOff: true }); off.beside(); off.ct.interact(); off.key('Digit3');
      const s = frMod.sanitizeFruit({ bunches: -2, helps: 1e9, lastBunch: 'x' });
      ok('fruit: broke refused uncharged+unmarked, rewards-paused ends visit; sanitize (run 167)',
        broke.state.fruit.bunches === 0 && broke.rec.spent === 0 && broke.api.panelKind === 'fruit' &&
        off.state.fruit.talks === 0 && off.api.panelKind === null &&
        s.bunches === 0 && s.helps === 99999 && s.lastBunch === '',
        `broke ${broke.state.fruit.bunches}/${broke.rec.spent}`); }
    { const early = mk({ hour: 8 }); early.beside();
      const late = mk({ hour: 18.5 }); late.beside();
      const zed = mk({ zombie: true }); zed.beside();
      const swim = mk({ swimming: true }); swim.beside();
      const closer = mk({ caneD: 1 }); closer.beside(3);
      const farther = mk({ caneD: 4.4 }); farther.beside(3);
      const spent = mk({ fruit: { bunches: 3, helps: 1, talks: 1, lastBunch: '2026-12-28', lastHelp: '2026-12-28', lastTalk: '2026-12-28' } });
      spent.beside();
      const eve = mk(); eve.beside(); eve.ct.update(0.1, 'play');
      const solidsEve = eve.rec.liveSolids.size;
      eve.setHour(18.5); eve.ct.update(0.1, 'play');
      const desk = eve.rec.scene.getObjectByName('fruit-cart');
      ok('fruit: nine till six only, gone in outbreak/swim, closer cane wins F, spent yields, fixtures solid after hours (run 167)',
        early.ct.nearest() === null && late.ct.nearest() === null && zed.ct.nearest() === null && swim.ct.nearest() === null &&
        closer.ct.nearest() === null && !!farther.ct.nearest() &&
        spent.ct.nearest() === null && !!desk && solidsEve === 7 && eve.rec.liveSolids.size === 5,
        `early ${!!early.ct.nearest()} closer ${!!closer.ct.nearest()} solids ${solidsEve}->${eve.rec.liveSolids.size}`); }
    { const m = mk({ hour: 17.9 }); m.beside(); m.ct.interact(); m.setHour(18.1); m.ct.update(0.1, 'play');
      const closedLate = m.api.panelKind === null && m.state.fruit.talks === 0;
      const greet = mk(); greet.player.pos.x = greet.ct.at.x + 14; greet.player.pos.z = greet.ct.at.z;
      greet.player.pos.y = greet.ct.at.y; greet.ct.update(0.1, 'play'); greet.ct.update(0.1, 'play');
      const roof = mk(); roof.player.pos.x = roof.ct.at.x + 5; roof.player.pos.z = roof.ct.at.z;
      roof.player.pos.y = roof.ct.at.y + 12; roof.ct.update(0.1, 'play');
      roof.player.pos.x = roof.ct.at.x + 14; roof.player.pos.y = roof.ct.at.y; roof.ct.update(0.1, 'play');
      const future = mk({ fruit: { bunches: 1, helps: 1, talks: 1, lastBunch: '2026-12-29', lastHelp: '2026-12-29', lastTalk: '2026-12-29' } });
      future.beside();
      const claimants = Object.values(CLAIMS).flatMap(g => Object.keys(g));
      const yields = outbid({ fruit: { nearest: () => ({ d: 1 }) } }, 'cane', 3);
      const apart = stallsSoFar({ fruit: { at: { x: 5, z: 6 } } });
      const spentBusy = mk({ fruit: { bunches: 1, helps: 1, talks: 1, lastBunch: '2026-12-28', lastHelp: '2026-12-28', lastTalk: '2026-12-28' } });
      spentBusy.api.adda.active = true;
      const diary = spentBusy.ct.diaryHtml();
      ok('fruit: panel closes at six; greets once, roof pass safe; future clamp; CLAIMS+STALLS; spent diary outranks busy (run 167)',
        closedLate &&
        greet.rec.say.filter(s2 => /yusuf|fruit|banana|cart/i.test(s2)).length === 1 &&
        roof.rec.say.filter(s2 => /yusuf|fruit|banana|cart/i.test(s2)).length === 1 &&
        future.ct.nearest() === null && future.state.fruit.bunches === 1 &&
        claimants.includes('fruit') && yields && apart.some(a => a.x === 5 && a.z === 6) &&
        /yusuf|fruit/i.test(diary) && !/spoken for/i.test(diary),
        `late ${closedLate} greet ${greet.rec.say.length} roof ${roof.rec.say.length} claims ${claimants.includes('fruit')} yields ${yields} diary ${diary.slice(-120)}`); }
    { const mid = mk({ hour: 17.9 }); mid.beside(); mid.ct.interact();
      mid.setDay('2026-12-29'); mid.setHour(12); mid.key('Digit3');
      const zed = mk(); zed.beside(); zed.ct.interact(); zed.api.zombie.active = true;
      zed.ct.update(0.1, 'play'); zed.key('Digit1');
      const part = mk(); part.beside(); part.ct.interact(); part.key('Digit4'); part.key('Digit9');
      const straySafe = part.api.panelKind === 'fruit' && part.state.fruit.bunches === 0;
      part.key('Digit1'); part.ct.cd = 0; part.beside();
      const prompt = part.ct.promptText();
      const swap = mk(); swap.beside(); swap.ct.interact();
      swap.state.fruit = { bunches: 7, helps: 0, talks: 0, lastBunch: '', lastHelp: '', lastTalk: '' };
      swap.ct.update(0.1, 'play'); swap.key('Digit3');
      const full = mk({ hunger: 100 }); full.beside(); full.ct.interact(); full.key('Digit1');
      const fullRefused = full.state.fruit.bunches === 0 && full.rec.spent === 0 && full.api.panelKind === 'fruit';
      ok('fruit: midnight/outbreak behind panel lands nothing; stray digits safe; partial prompt honest; load-slot closes; full hunger refuses bunch (run 167)',
        mid.state.fruit.talks === 0 && mid.api.panelKind === null &&
        zed.state.fruit.bunches === 0 && zed.rec.spent === 0 && zed.api.panelKind === null &&
        straySafe && /stack|help|polish/i.test(prompt) && /talk/i.test(prompt) && !/a bunch/i.test(prompt) &&
        swap.api.panelKind === null && swap.state.fruit.talks === 0 && fullRefused,
        `mid ${mid.state.fruit.talks} zed ${zed.state.fruit.bunches} stray ${straySafe} prompt ${prompt} swap ${swap.api.panelKind} full ${fullRefused}`); }
    { // Run 168 hunt: daytime neighbours both ways (cane till
      // four, coconut from ten, mehndi from eleven, pigeons till
      // ten, flower till noon, chess from three); nine/six sharp;
      // adda closes panel.
      const closerEach = ['cane', 'coconut', 'mehndi', 'pigeons', 'flower', 'chess'].every(k => {
        const c = mk({ [k + 'D']: 1 }); c.beside(3); return c.ct.nearest() === null; });
      const farther = mk({ caneD: 4.4, coconutD: 4.5, mehndiD: 4.6, pigeonsD: 4.7, flowerD: 4.8, chessD: 4.9 });
      farther.beside(3);
      const before = mk({ hour: 8.99 }); before.beside();
      const sharp = mk({ hour: 9 }); sharp.beside();
      const six = mk({ hour: 18 }); six.beside();
      const small = mk({ hour: 0.5 });
      const adda = mk(); adda.beside(); adda.ct.interact();
      adda.api.adda.active = true; adda.ct.update(0.1, 'play'); adda.key('Digit1');
      ok('fruit: cane/coconut/mehndi/pigeons/flower/chess neighbours both ways, nine and six sharp, adda closes panel (run 168)',
        closerEach && !!farther.ct.nearest() &&
        before.ct.nearest() === null && /nine this morning/.test(before.ct.diaryHtml()) &&
        !!sharp.ct.nearest() && six.ct.nearest() === null &&
        /nine tomorrow morning/.test(six.ct.diaryHtml()) &&
        /nine this morning/.test(small.ct.diaryHtml()) &&
        adda.api.panelKind === null && adda.state.fruit.bunches === 0 && adda.rec.spent === 0,
        `closerEach ${closerEach} farther ${!!farther.ct.nearest()} sharp ${!!sharp.ct.nearest()} adda ${adda.api.panelKind}`); }
    { // Greeting: silent before nine, busy lane at nine defers
      // unmarked and lands once; full hunger gets no bunch pitch.
      const g = mk({ hour: 8.5 });
      g.player.pos.x = g.ct.at.x + 14; g.player.pos.z = g.ct.at.z; g.player.pos.y = g.ct.at.y;
      g.ct.update(0.1, 'play');
      const earlySilent = g.rec.say.length === 0;
      g.setHour(9); g.api.__greetAt = Date.now(); g.ct.update(0.1, 'play');
      const deferred = g.rec.say.length === 0;
      g.api.__greetAt = 0; g.ct.update(0.1, 'play'); g.ct.update(0.1, 'play');
      const full = mk({ hunger: 100 });
      full.player.pos.x = full.ct.at.x + 14; full.player.pos.z = full.ct.at.z; full.player.pos.y = full.ct.at.y;
      full.ct.update(0.1, 'play');
      ok('fruit: greeting silent before nine, busy lane defers unmarked, full hunger unpitched (run 168)',
        earlySilent && deferred &&
        g.rec.say.filter(s2 => /yusuf|fruit|banana|cart/i.test(s2)).length === 1 &&
        full.rec.say.length === 1 && !/stacking bananas/.test(full.rec.say[0]),
        `early ${earlySilent} deferred ${deferred} greet ${g.rec.say.length} full ${full.rec.say[0]}`); }
    { // Diary partials: full hunger never promises a bunch;
      // spent-in-effect names only acts done; no-corner honest.
      const full = mk({ hunger: 100 });
      const spentFx = mk({ hunger: 100, comfort: 100, energy: 100,
        fruit: { bunches: 0, helps: 0, talks: 1, lastBunch: '', lastHelp: '', lastTalk: '2026-12-28' } });
      spentFx.beside();
      const none = mk({ noPlace: true });
      none.ct.update(0.1, 'play');
      ok('fruit: diary partials honest, spent-in-effect yields F, no-corner diary (run 168)',
        !/a bunch of bananas/.test(full.ct.diaryHtml()) && /help stack the fruit/.test(full.ct.diaryHtml()) &&
        spentFx.ct.nearest() === null && /Nothing left/.test(spentFx.ct.diaryHtml()) &&
        /talk heard/.test(spentFx.ct.diaryHtml()) && !/bunch taken|fruit stacked/.test(spentFx.ct.diaryHtml()) &&
        none.ct.at === null && none.ct.nearest() === null &&
        !/at the cart now|wheels the cart in at nine/.test(none.ct.diaryHtml()),
        `full ${full.ct.diaryHtml().slice(-110)} none ${none.ct.diaryHtml().slice(-90)}`); }
    { // Solids spawn-wait with the player in the cart footprint.
      const m = mk(); m.player.pos.x = m.ct.at.x; m.player.pos.z = m.ct.at.z; m.player.pos.y = m.ct.at.y;
      m.ct.update(0.1, 'play');
      const waited = m.rec.liveSolids.size;
      m.beside(6); m.ct.update(0.1, 'play');
      const landed = m.rec.liveSolids.size;
      m.setHour(18.5); m.ct.update(0.1, 'play');
      ok('fruit: solids spawn-wait in footprint, land on step-out, fixtures stay (run 168)',
        waited === 2 && landed === 7 && m.rec.liveSolids.size === 5,
        `waited ${waited} landed ${landed} fixtures ${m.rec.liveSolids.size}`); }
    { // Walk-away closes and lands nothing; stat caps hold —
      // the bunch lifts hunger/comfort/energy, help lifts two.
      const m = mk(); m.beside(); m.ct.interact(); m.beside(10); m.ct.update(0.1, 'play');
      const closed = m.api.panelKind === null; m.key('Digit1');
      const cap = mk({ hunger: 96, comfort: 96, energy: 98 }); cap.beside(); cap.ct.interact(); cap.key('Digit1');
      const cap2 = mk({ comfort: 98, energy: 98 }); cap2.beside(); cap2.ct.interact(); cap2.key('Digit2');
      const cap3 = mk({ comfort: 96 }); cap3.beside(); cap3.ct.interact(); cap3.key('Digit3');
      ok('fruit: walk-away closes panel, digit lands nothing, caps hold (run 168)',
        closed && m.state.fruit.bunches === 0 && m.rec.spent === 0 &&
        cap.state.hunger === 100 && cap.state.comfort === 100 && cap.state.energy === 100 && cap.rec.spent === 50 &&
        cap2.state.comfort === 100 && cap2.state.energy === 100 &&
        cap3.state.comfort === 100 && cap3.state.fruit.talks === 1,
        `closed ${closed} cap ${cap.state.hunger}/${cap.state.comfort}/${cap.state.energy} cap2 ${cap2.state.comfort}/${cap2.state.energy} cap3 ${cap3.state.comfort}`); }
    { // Cash drains / stats fill behind the open panel: refusals
      // uncharged+unmarked, panel stays, talk still lands.
      const m = mk(); m.beside(); m.ct.interact(); m.state.cash = 5; m.key('Digit1');
      const brokeBehind = m.state.fruit.bunches === 0 && m.rec.spent === 0 && m.api.panelKind === 'fruit';
      m.key('Digit3');
      const f = mk(); f.beside(); f.ct.interact();
      f.state.hunger = 100; f.state.comfort = 100; f.state.energy = 100;
      f.key('Digit1'); f.key('Digit2');
      const fullBehind = f.state.fruit.bunches === 0 && f.state.fruit.helps === 0 &&
        f.rec.spent === 0 && f.api.panelKind === 'fruit';
      f.key('Digit3');
      ok('fruit: cash/stats move behind panel refused uncharged, talk lands (run 168)',
        brokeBehind && m.state.fruit.talks === 1 && fullBehind && f.state.fruit.talks === 1,
        `broke ${brokeBehind} talks ${m.state.fruit.talks} full ${fullBehind} ftalks ${f.state.fruit.talks}`); }
  }
}

// Run 169, garden pass 7 probes: hand-kept registries that a new
// resident must remember to join — the phone today diary chain
// (45 entries), the STALLS apart list (43 names), and the stall
// solids lifecycle copied in 24 modules.
{
  { // A registered module's diary reaches the phone today tab
    // with no hand-kept chain entry; the calendar still leads.
    const ph = await import('../src/phone.js');
    let html = '';
    const api = { inr: n => 'Rs' + n, cheats: new Set(), missions: { STORY: [] },
      life: { todayHtml: () => '<p>CALENDAR</p>' },
      modules: [{ diaryHtml: () => '<p>NEWSTALL</p>' }, { addaHtml: () => '<p>ADDA</p>' },
        { update() {} }] };
    const phone = ph.createPhone({ api, state: { cash: 500, level: 1, missionsDone: [],
      inventory: {}, friends: {} }, save() {}, say() {}, banner() {},
      openPanel: (k, h) => { html = h; }, closePanel() {}, player: { mods: {} },
      sound: { blip() {} } });
    phone.open('today');
    ok('garden: phone today diary derives from registered modules (run 169)',
      html.includes('CALENDAR') && html.includes('NEWSTALL') && html.includes('ADDA') &&
      html.indexOf('CALENDAR') < html.indexOf('NEWSTALL'),
      `new ${html.includes('NEWSTALL')} adda ${html.includes('ADDA')}`); }
  { // Apart spacing derives from who says where they stand: a
    // stall nobody added to a list still keeps neighbours 9 m off.
    const apart = stallsSoFar({ newstall: { at: { x: 1, z: 2 } },
      other: { stands: [{ x: 3, z: 4 }] }, muse: { corner: { x: 9, z: 9 } },
      zombie: { active: false } });
    const excepted = stallsSoFar({ newstall: { at: { x: 1, z: 2 } },
      other: { stands: [{ x: 3, z: 4 }] } }, 'other');
    ok('garden: stallsSoFar derives from at/stands, except honoured (run 169)',
      apart.length === 2 && apart.some(p => p.x === 1 && p.z === 2) &&
      excepted.length === 1 && excepted[0].x === 1,
      `apart ${JSON.stringify(apart)} excepted ${JSON.stringify(excepted)}`); }
  { // One solids lifecycle: fixtures land once and stay, figure
    // solids wait for a clear footprint, land awake, retire shut.
    const ip = await import('../src/interplay.js');
    const live = new Set(); let next = 0;
    const spatial = { addSolid: () => { const h = ++next; live.add(h); return h; },
      removeSolid: h => live.delete(h) };
    const at = { x: 0, y: 0, z: 0 };
    const player = { pos: { x: 0, y: 0, z: 0 } };
    const solids = ip.stallSolids?.(at, [[0, 0, 1, 2, 1], [0.5, 0, 1, 2]], spatial, player);
    solids?.tick(true);
    const waited = live.size;
    player.pos.x = 30; solids?.tick(true);
    const landed = live.size;
    solids?.tick(false);
    ok('garden: stallSolids spawn-wait, fixtures stay, figures retire (run 169)',
      waited === 0 && landed === 2 && live.size === 1,
      `waited ${waited} landed ${landed} after ${live.size}`); }
}

// Run 286: student traffic ignored oneway. EC's campus pool held two
// oneway service drives (332 m + 235 m) and its outside pool the oneway
// Hosur trunk; agents start dir=-1 on odd indices and flip dir at each
// road end, so a student drove the wrong way down a oneway campus drive
// from spawn, and every oneway route turned into wrong-way driving at
// its first end. Student routes are roads they can turn around on.
{
  for (const map of ['ec', 'rr']) {
    const w = JSON.parse(fs.readFileSync(new URL(`../public/data/${map}/world.json`, import.meta.url)));
    const st = new StudentTraffic(new THREE.Scene(), w, () => 0);
    const oneway = st.agents.filter(a => a.road.oneway);
    ok(`student traffic ${map} routes are two-way (run 286)`,
      st.agents.length >= 5 && oneway.length === 0,
      `agents=${st.agents.length} oneway=${oneway.map(a => `${a.key}:${a.road.kind}:${Math.round(a.len)}m:dir${a.dir}`).join(',')}`);
  }
}

// Run 288: a panel, pause or spectate froze the race (mates + clock,
// run 195) but not the player's vehicle — player.enabled=false zeroed
// the controls, so the car coasted on with no driver: measured on real
// Garage vehicles, a hatch at 25 m/s coasted ~205 m in 9 s and a Duke
// ~182 m, into whatever was ahead, while the mates sat frozen and the
// progress anchor went stale (closing the panel read "off course").
// A disabled player holds the vehicle like a held mate (run 191):
// foot brake while rolling, handbrake at rest, never reverse/paddle.
// Control: an enabled player who just lifts off still coasts.
{
  const handlers288 = {};
  globalThis.addEventListener = (t, fn) => { (handlers288[t] ??= []).push(fn); };
  globalThis.document = { addEventListener() {}, pointerLockElement: null,
    createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: (t, k) => k === 'measureText' ? () => ({ width: 10 }) : () => {}, set: () => true }) }) };
  globalThis.innerWidth = 1600; globalThis.innerHeight = 900;
  const { Player } = await import('../src/player.js');
  const { Spatial } = await import('../src/world/spatial.js');
  const dom288 = { addEventListener() {}, setPointerCapture() {} };
  const key288 = (code, down = true) => {
    for (const fn of handlers288[down ? 'keydown' : 'keyup'] ?? []) fn({ code, repeat: false, preventDefault() {} });
  };
  const rig288 = key => {
    const scene = new THREE.Scene();
    const sp = new Spatial({ places: [], bounds: [-2000, -2000, 2000, 2000], areas: [], roads: [] }, () => 0, []);
    const p = new Player({ scene, camera: new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 2000), spatial: sp, look: undefined, dom: dom288 });
    p.enabled = true;
    const gg = new Garage(scene, { vehicles: [] }, sp); p.garage = gg;
    const v = new Vehicle(key, '#c33', 0, 0, 0, 0); v.id = key; v.grounded = true;
    gg.live.push(v); scene.add(v.root);
    p.place(2, 0, 0); p.mount(v);
    for (let t = 0; t < 1; t += 1 / 60) p.update(1 / 60);
    key288('KeyW');
    for (let t = 0; t < 20 && v.v < 25; t += 1 / 60) p.update(1 / 60);
    key288('KeyW', false);
    return { p, v };
  };
  for (const key of ['hatch', 'duke']) {
    const { p, v } = rig288(key);
    const v0 = v.v, x0 = v.x, z0 = v.z;
    p.enabled = false; // phone panel / pause / spectate mid-race
    for (let t = 0; t < 6; t += 1 / 60) p.update(1 / 60);
    const rolled = Math.hypot(v.x - x0, v.z - z0), x1 = v.x, z1 = v.z;
    for (let t = 0; t < 3; t += 1 / 60) p.update(1 / 60);
    const creep = Math.hypot(v.x - x1, v.z - z1);
    ok(`disabled player ${key} brakes to a hold, no reverse creep (run 288)`,
      v0 > 20 && Math.abs(v.v) < 0.5 && rolled < 70 && creep < 0.5,
      `from ${v0.toFixed(1)} m/s rolled ${rolled.toFixed(1)} m in 6 s, v=${v.v.toFixed(2)}, creep ${creep.toFixed(2)} m`);
    const c = rig288(key);
    const cv0 = c.v.v, cx0 = c.v.x, cz0 = c.v.z;
    for (let t = 0; t < 2; t += 1 / 60) c.p.update(1 / 60); // enabled, lifted off
    ok(`enabled player ${key} still coasts on lift-off (run 288 control)`,
      c.v.v > cv0 - 5 && Math.hypot(c.v.x - cx0, c.v.z - cz0) > 30,
      `v ${cv0.toFixed(1)} -> ${c.v.v.toFixed(1)} m/s`);
  }
}

// Run 294 (Ivy directed cook): bike turn revamp + real-world controls. Measured on the driven
// trajectory with the real Garage/Vehicle, speed held by throttle/brake modulation.
{
  const hold = (v, target, extra = {}) => {
    const e = target - v.v;
    return { thr: e > 0.2 ? Math.min(1, e * 0.4) : 0, brk: e < -0.5 ? Math.min(0.6, -e * 0.2) : 0, ...extra };
  };
  const step = (v, dt, inp) => g.drive(v, dt, inp);
  // U-turn diameter at full lock, walking pace, per class (real: scooter tightest, superbike widest).
  const uturn = { __i: 0 };
  for (const k of ['scooter', 'mt15', 'hunter', 'duke', 'guerrilla', 'rs457', 'panigale']) {
    const v = make(k, -400); v.x = 300 + uturn.__i * 60; const x0 = v.x; v.vz = 2.2; let t = 0;
    while (Math.abs(v.heading) < Math.PI && t < 20) { step(v, 1 / 60, hold(v, 2.2, { steer: 1 })); t += 1 / 60; if (v.crash) break; }
    uturn[k] = Math.abs(v.x - x0); uturn.__i++;
    ok(`U-turn ${k} full lock (run 294)`, !v.crash && t < (k === 'panigale' ? 5.2 : 3.9) && uturn[k] > 2.6 && uturn[k] < 6.4,
      `diameter ${uturn[k].toFixed(2)} m in ${t.toFixed(2)} s, lean ${(v.lean * 57.3).toFixed(1)} deg, bar ${(v.steer * 57.3).toFixed(1)} deg`);
  }
  ok('U-turn order scooter < duke < panigale (run 294)', uturn.scooter < uturn.duke && uturn.duke < uturn.panigale,
    `scooter ${uturn.scooter.toFixed(2)} duke ${uturn.duke.toFixed(2)} panigale ${uturn.panigale.toFixed(2)}`);
  // Constant-speed circles: driven radius must match R = v^2/(g tan lean) at 30/60/90 km/h.
  for (const kmh of [30, 60, 90]) for (const st of [0.3, 0.6, 1]) {
    const v = make('duke', -400); v.vz = kmh / 3.6; const pts = [];
    for (let t = 0; t < 6; t += 1 / 60) { step(v, 1 / 60, hold(v, kmh / 3.6, { steer: st })); if (t > 3) pts.push([v.x, v.z]); }
    const [a, b, c] = [pts[0], pts[pts.length >> 1], pts[pts.length - 1]];
    const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
    const ux = ((a[0] ** 2 + a[1] ** 2) * (b[1] - c[1]) + (b[0] ** 2 + b[1] ** 2) * (c[1] - a[1]) + (c[0] ** 2 + c[1] ** 2) * (a[1] - b[1])) / d;
    const uz = ((a[0] ** 2 + a[1] ** 2) * (c[0] - b[0]) + (b[0] ** 2 + b[1] ** 2) * (a[0] - c[0]) + (c[0] ** 2 + c[1] ** 2) * (b[0] - a[0])) / d;
    const R = Math.hypot(a[0] - ux, a[1] - uz), pred = v.v * v.v / (9.81 * Math.tan(v.effLean ?? v.lean)); // effective lean incl. hang-off (run 302)
    ok(`circle duke ${kmh} km/h steer ${st} (run 294)`, !v.crash && Math.abs(R / pred - 1) < 0.04,
      `R ${R.toFixed(1)} m vs v^2/(g tan lean) ${pred.toFixed(1)} m, lean ${(v.lean * 57.3).toFixed(1)} deg, bar ${(v.steer * 57.3).toFixed(2)} deg`);
  }
  // Countersteering initiation: bar goes opposite first, then steers into the turn.
  {
    const v = make('duke', -400); v.vz = 20; let minSteer = 0;
    for (let t = 0; t < 0.45; t += 1 / 60) { step(v, 1 / 60, hold(v, 20, { steer: 1 })); minSteer = Math.min(minSteer, v.steer); }
    for (let t = 0; t < 2; t += 1 / 60) step(v, 1 / 60, hold(v, 20, { steer: 1 }));
    ok('countersteer then steer in (run 294)', minSteer < -0.05 && v.steer > 0.005 && v.lean > 0.5,
      `bar min ${(minSteer * 57.3).toFixed(1)} deg, settled ${(v.steer * 57.3).toFixed(2)} deg, lean ${(v.lean * 57.3).toFixed(1)} deg`);
  }
  // Chicane flick: settled +lean to -lean at 50 km/h, roll inertia limited but not sluggish.
  {
    const v = make('duke', -400); v.vz = 50 / 3.6;
    for (let t = 0; t < 3; t += 1 / 60) step(v, 1 / 60, hold(v, 50 / 3.6, { steer: 0.6 }));
    const l0 = v.lean; let tZero = null, t80 = null;
    for (let t = 0; t < 3; t += 1 / 60) {
      step(v, 1 / 60, hold(v, 50 / 3.6, { steer: -0.6 }));
      if (tZero == null && v.lean < 0) tZero = t;
      if (t80 == null && v.lean < -0.8 * l0) t80 = t;
    }
    ok('chicane flick duke 50 km/h (run 294)', tZero != null && t80 != null && t80 < 0.75 && t80 > 0.3,
      `lean ${(l0 * 57.3).toFixed(1)} deg, to zero ${tZero?.toFixed(2)} s, to 80% opposite ${t80?.toFixed(2)} s`);
  }
  // Trail braking stands the bike up and tightens the line as speed falls; no lowside.
  for (const [name, extra] of [['front brake', { brk: 0.7 }], ['rear brake', { rear: 1 }]]) {
    const v = make('duke', -400); v.vz = 60 / 3.6;
    for (let t = 0; t < 3; t += 1 / 60) step(v, 1 / 60, hold(v, 60 / 3.6, { steer: 0.6 }));
    const R0 = Math.abs(v.v / v.w), l0 = v.lean;
    for (let t = 0; t < 1.2; t += 1 / 60) step(v, 1 / 60, { steer: 0.6, ...extra });
    ok(`trail ${name} in turn (run 294)`, !v.crash && v.lean < l0 - 0.03 && Math.abs(v.v / v.w) < R0,
      `R ${R0.toFixed(1)} -> ${Math.abs(v.v / v.w).toFixed(1)} m, lean ${(l0 * 57.3).toFixed(0)} -> ${(v.lean * 57.3).toFixed(0)} deg, v ${(v.v * 3.6).toFixed(0)} km/h ${v.crashWhy ?? ''}`);
  }
  // Full throttle at full lean: the rear steps out / lowsides, the front does not tuck first.
  {
    const v = make('duke', -400); v.vz = 18;
    let why = null;
    for (let t = 0; t < 4 && !why; t += 1 / 60) { step(v, 1 / 60, { thr: 1, steer: 1 }); why = v.crash ? v.crashWhy : null; }
    ok('throttle at full lean duke (run 294)', !why || /rear|Highside/.test(why), `${why ?? 'no crash'} lean ${(v.lean * 57.3).toFixed(0)} deg v ${(v.v * 3.6).toFixed(0)} km/h`);
  }
  // Real-world straight-line numbers: 0-60 and 60-0 / 100-0 braking per class.
  const perf = { scooter: [7.5, 10.5, 17, 23], mt15: [3.9, 5.2, 15.5, 20], hunter: [4.6, 6.2, 15.5, 20.5],
    duke: [3.2, 4.3, 14.5, 19], guerrilla: [3.0, 4.2, 14.5, 19], rs457: [2.7, 3.6, 13.5, 18],
    panigale: [2.4, 3.4, 12.5, 17], s1000rr: [2.4, 3.4, 12.5, 17] };
  for (const [k, [tLo, tHi, bLo, bHi]] of Object.entries(perf)) {
    const v = make(k, -400); let t60 = null;
    for (let t = 0; t < 15; t += 1 / 60) { step(v, 1 / 60, { thr: 1 }); if (t60 == null && v.v >= 60 / 3.6) t60 = t; }
    const b = make(k, -400); const bz0 = b.z; b.vz = 60 / 3.6; let dist = null;
    for (let t = 0; t < 15; t += 1 / 60) { step(b, 1 / 60, { brk: 1, rear: 1 }); if (dist == null && Math.abs(b.v) < 0.1) dist = b.z - bz0; }
    ok(`0-60 + 60-0 ${k} (run 294)`, t60 > tLo && t60 < tHi && dist > bLo && dist < bHi,
      `0-60 ${t60?.toFixed(2)} s (real band ${tLo}-${tHi}), 60-0 ${dist?.toFixed(1)} m (band ${bLo}-${bHi})`);
  }
  // Engine/horn frequencies are the real physics (run 294): firing rate rpm/60*cyl/2, dual-tone horn.
  ok('engine pulse rates (run 294)', enginePulseHz(1, 6000) === 50 && enginePulseHz(2, 9000) === 150 && Math.abs(enginePulseHz(4, 14000) - 466.7) < 0.1,
    `single@6k ${enginePulseHz(1, 6000)} Hz, twin@9k ${enginePulseHz(2, 9000)} Hz, four@14k ${enginePulseHz(4, 14000).toFixed(0)} Hz`);
  ok('horn tones (run 294)', hornTones('car', 'hatch').join('/') === '400/500' && hornTones('bike', 'scooter').join('/') === '420'
    && hornTones('bike', 'duke').join('/') === '400/500' && hornTones('car', 'bus').join('/') === '370/466',
    `car ${hornTones('car', 'hatch')} scooter ${hornTones('bike', 'scooter')} duke ${hornTones('bike', 'duke')}`);
  for (const k of ['mt15', 'duke', 'hunter', 'panigale']) {
    const tops = gearTops(k, MODELS[k]);
    ok(`per-gear tops ${k} (run 294)`, tops.length >= 5 && tops.every((t, i) => i === 0 || t > tops[i - 1]) && tops[0] > 35 && tops[0] < 145,
      `${tops.join('/')} km/h`);
  }
  // Frame-rate independence of a turning run at 30/60/120 fps.
  {
    const runs = [1 / 30, 1 / 60, 1 / 120].map(dt => {
      const v = make('duke', -400); v.vz = 15;
      for (let t = 0; t < 4; t += dt) step(v, dt, hold(v, 15, { steer: t < 2 ? 0.7 : -0.5 }));
      return [v.x, v.z, v.heading, v.lean];
    });
    const spread = Math.max(...runs.map(r => Math.hypot(r[0] - runs[1][0], r[1] - runs[1][1])));
    ok('turn frame-rate independence (run 294)', spread < 0.6 && Math.abs(runs[0][3] - runs[2][3]) < 0.03,
      `path spread ${spread.toFixed(2)} m, lean ${runs.map(r => r[3].toFixed(3)).join('/')}`);
  }
}


// Walker goals favour campus (run 296): uniform random goals over the
// adopted fresh nav thinned the EC campus crowd (walker time in campus
// 71.4% shipped -> 66.5% fresh, simulated); outside-campus nodes carry
// half weight, restoring 74.8%. Half the nodes inside the polygon here,
// so weighted goals land inside ~67%, uniform would be 50%.
{
  const nodes = Array.from({ length: 20 }, (_, i) => [i * 10, 0]);
  const edges = nodes.slice(1).map((_, i) => [i, i + 1, 3]);
  const crowd = new Crowd(new THREE.Scene(),
    { nav: { nodes, edges }, spots: [], places: [], canopies: [], spawn: { x: 0, z: 0 }, roads: [],
      campus: [[-5, -5], [95, -5], [95, 5], [-5, 5]] },
    { groundAt: () => 0, collide: () => 0 });
  let inside = 0, total = 0;
  for (let i = 0; i < 600; i++) {
    const path = crowd.route(0);
    if (!path) continue;
    total++; if (path.at(-1) < 10) inside++;
  }
  ok('walker goals favour campus nodes (run 296)', total > 500 && inside / total > 0.58,
    `in-campus goal share ${(100 * inside / total).toFixed(1)}% of ${total} (uniform 50%, weighted ~67%)`);
}

// Late GLB arrival (run 301): preloadModels' 8 s race started at boot, so a
// slow first load built the garage procedural and the geometry cache pinned
// it for the session even after the Blender model arrived. Build procedural,
// park a duke, then adopt the real duke.glb late: geometry and parked
// instancing must both upgrade.
{
  const before = modelGeometry('duke').all.attributes.position.count;
  const gg = new Garage(new THREE.Scene(), { vehicles: [{ m: 'duke', x: 0, z: 0, h: 0, c: 0xff0000 }] }, spatial);
  const instBefore = gg.inst.duke?.geometry.attributes.position.count ?? 0;
  let after = before, instAfter = instBefore, lo = null;
  if (typeof modelsMod.adoptModel === 'function') {
    const buf = fs.readFileSync(new URL('../public/models/duke.glb', import.meta.url));
    const gl = await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
    modelsMod.adoptModel('duke', gl.scene);
    after = modelGeometry('duke').all.attributes.position.count;
    gg.refreshModels?.();
    instAfter = gg.inst.duke?.geometry.attributes.position.count ?? 0;
    lo = gg.parked[0]?.lo ?? null;
  }
  ok('late GLB replaces procedural duke geometry (run 301)', after > before * 1.5,
    `verts ${before} -> ${after}`);
  ok('late GLB upgrades parked duke instancing (run 301)', instAfter === after && after > instBefore && !!lo,
    `inst verts ${instBefore} -> ${instAfter}, far LOD ${lo ? 'built' : 'missing'}`);
}

// Run 302 (Ivy on-device: "bike left right turning still doesn't feel accurate, it's like
// it's restrained after certain point and won't go further"). Measured pre-fix: steady input
// sweep has no plateau, but full hold saturates at the lean cap (Duke 43.7 deg, R 26 m at
// 60 km/h), roll-in to full lean takes ~0.6 s with the keyboard ramp, and W+D held together
// lowsides the rear inside ~1.5 s. GTA-style authority: full input must keep tightening,
// reach full usable lean fast, and never crash for merely holding throttle + steer.
{
  const hold = (v, target, extra = {}) => {
    const e = target - v.v;
    return { thr: e > 0.2 ? Math.min(1, e * 0.4) : 0, brk: e < -0.5 ? Math.min(0.6, -e * 0.2) : 0, ...extra };
  };
  const settle = (k, kmh, st) => {
    const v = make(k, -400); v.vz = kmh / 3.6;
    for (let t = 0; t < 5; t += 1 / 60) g.drive(v, 1 / 60, hold(v, kmh / 3.6, { steer: st }));
    return v;
  };
  for (const [kmh, rMax] of [[30, 4.8], [60, 19], [90, 42]]) {
    const v = settle('duke', kmh, 1);
    const R = Math.abs(v.v / v.w);
    ok(`full-hold duke radius ${kmh} km/h (run 302)`, !v.crash && R < rMax && v.lean > 0.82,
      `R ${R.toFixed(1)} m (want < ${rMax}), lean ${(v.lean * 57.3).toFixed(1)} deg, v ${(v.v * 3.6).toFixed(0)} km/h`);
  }
  for (const [k, leanMin] of [['scooter', 0.7], ['mt15', 0.84], ['panigale', 0.92]]) {
    const v = settle(k, 60, 1);
    ok(`full-hold ${k} lean 60 km/h (run 302)`, !v.crash && v.lean > leanMin,
      `lean ${(v.lean * 57.3).toFixed(1)} deg (want > ${(leanMin * 57.3).toFixed(0)}), R ${Math.abs(v.v / v.w).toFixed(1)} m`);
  }
  {
    const rows = [0.2, 0.4, 0.6, 0.8, 0.9, 1].map(st => { const v = settle('duke', 60, st); return [st, v.lean, Math.abs(v.v / v.w)]; });
    const mono = rows.every((r, i) => i === 0 || (r[1] > rows[i - 1][1] + 0.02 && r[2] < rows[i - 1][2] * 0.97));
    const left = settle('duke', 60, -1), right = settle('duke', 60, 1);
    ok('input sweep tightens to full, no plateau (run 302)', mono && rows[5][2] < rows[3][2] * 0.62,
      rows.map(r => `${r[0]}:${(r[1] * 57.3).toFixed(0)}deg/${r[2].toFixed(0)}m`).join(' '));
    ok('full hold symmetric left/right (run 302)',
      Math.abs(Math.abs(left.lean) - right.lean) < 0.02 && Math.abs(Math.abs(left.v / left.w) - Math.abs(right.v / right.w)) < 1,
      `left lean ${(left.lean * 57.3).toFixed(1)} R ${Math.abs(left.v / left.w).toFixed(1)}, right lean ${(right.lean * 57.3).toFixed(1)} R ${Math.abs(right.v / right.w).toFixed(1)}`);
  }
  {
    const v = make('duke', -400); v.vz = 60 / 3.6; let ks = 0, t90 = null;
    for (let t = 0; t < 2; t += 1 / 60) {
      ks += Math.max(-9 / 60, Math.min(9 / 60, 1 - ks));
      g.drive(v, 1 / 60, hold(v, 60 / 3.6, { steer: ks }));
      if (t90 == null && v.lean > 0.9 * 0.87) t90 = t;
    }
    ok('roll-in to full lean duke 60 km/h (run 302)', t90 != null && t90 < 0.5,
      `90% lean at ${t90?.toFixed(2)} s, settled ${(v.lean * 57.3).toFixed(1)} deg`);
  }
  for (const k of ['duke', 'mt15']) {
    const v = make(k, -400); v.vz = 30 / 3.6; let r1 = null;
    for (let t = 0; t < 4; t += 1 / 60) { g.drive(v, 1 / 60, { thr: 1, steer: 1 }); if (r1 == null && t > 1) r1 = Math.abs(v.v / v.w); }
    const rEnd = Math.abs(v.v / v.w);
    ok(`W+D held ${k} no lowside, turn holds (run 302)`, !v.crash && Math.abs(v.w) > 0.8 && rEnd < 16,
      `${v.crashWhy ?? 'no crash'} v ${(v.v * 3.6).toFixed(0)} km/h lean ${(v.lean * 57.3).toFixed(0)} deg R ${r1?.toFixed(1)} -> ${rEnd.toFixed(1)} m`);
  }
}

console.log(out.join('\\n'));
const failed = out.filter(l => l.startsWith('FAIL')).length;
console.log(failed ? `${failed} of ${out.length} handling checks failed` : `all ${out.length} handling checks passed`);
process.exit(failed ? 1 : 0);
