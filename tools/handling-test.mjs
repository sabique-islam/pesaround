// Handling checks without a browser: the game's own Garage and Vehicle stepping on flat ground with one wall at
// z = 120, driven by the same input the keyboard and gamepad produce (see src/physics/handling.js).
// Usage: node tools/handling-test.mjs   (exits 1 if any check fails)
import { Garage, Vehicle, MODELS, MODEL_KEYS, tidyParking, footprintsOverlap, modelGeometry } from '../src/vehicles.js';
import { steerLockFor, indicatorStep } from '../src/physics/handling.js';
import { makeAdaptive, stepAdaptive } from '../src/adaptive.js';
import { loadAround } from '../src/world/stream.js';
import * as THREE from 'three';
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
console.log(out.join('\n'));
const failed = out.filter(l => l.startsWith('FAIL')).length;
console.log(failed ? `${failed} of ${out.length} handling checks failed` : `all ${out.length} handling checks passed`);
process.exit(failed ? 1 : 0);
