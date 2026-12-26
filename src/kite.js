import * as THREE from 'three';
import { roadClearance } from './world/placement.js';
import { touchMode } from './touch.js';

// The campus kite (run 94, god mandate) — Muse keeps a kite crate at the
// open ground (cricket-ground edge at EC, the lawn at RR) because a world
// she authors should have something in its sky that is there for joy.
// F launches: A/D (or the stick) bank it, W/S reel string out and in,
// F/Shift tugs. Wind gusts push the bank around, tension is the string's
// opinion of your hands — tug-spam at full string snaps it, reel right in
// on a calm morning and it settles into the grass. Hold a hard bank and
// it loops, and the ground notices. Best altitude/time/loops persist.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dayKeyOf = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function sanitizeKite(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const n = (v, cap) => clamp(Math.floor(+v || 0), 0, cap);
  return {
    flights: n(r.flights, 99999),
    bestAlt: clamp(Math.round((+r.bestAlt || 0) * 10) / 10, 0, 200),
    bestTime: n(r.bestTime, 99999),
    loops: n(r.loops, 99999),
    lastDay: typeof r.lastDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.lastDay) ? r.lastDay : '',
  };
}

export function createKite(deps) {
  const { scene, world, spatial, player, api, state, save, say, dialogue, banner,
    crowd, place, sound, getHour, getMode } = deps;
  const esc = api.esc ?? (s => s);
  const rr = api.campus === 'rr';
  const S = () => (state.kite ??= sanitizeKite(null));
  S();
  const hour = () => getHour?.() ?? 16;
  const night = () => hour() < 6.5 || hour() > 19;
  const drizzle = () => api.life?.today?.().weather === 'drizzle';
  const busyWorld = () => api.zombie?.active || api.missions?.active ||
    api.lunch?.active || api.dating?.active || api.cricket?.active || api.hoops?.active ||
    api.badminton?.active || api.tabletennis?.active || api.carrom?.active ||
    api.seminar?.active || api.academics?.studying || api.academics?.exam ||
    api.adda?.active || api.washroom?.active;

  function clearSpot(cx, cz) {
    for (let r = 0; r <= 20; r += 2.4) {
      const steps = r === 0 ? 1 : 10;
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2 + r * 0.7;
        const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
        const y = spatial.groundAt(x, z);
        if (spatial.solidAt?.(x, z, y + 0.5) > 0) continue;
        if (roadClearance(world, x, z).clearance < 1.8) continue;
        const probe = { x, z };
        spatial.collide?.(probe, 0.7, y + 0.1, y + 1.8);
        if (Math.hypot(probe.x - x, probe.z - z) > 0.08) continue;
        return { x, z, y };
      }
    }
    return null;
  }

  // Edge of the open ground, clear of the pitch (cricket claims F within
  // 16 m of centre; the crate sits well outside that) and of the road.
  const home = rr
    ? place('PES Lawn') ?? place('PES University Cricket Ground')
    : place('PES Cricket Ground') ?? place('PES University Cricket Ground');
  const spot = home && clearSpot(home.x + (rr ? 16 : 30), home.z + (rr ? 12 : 22));
  const at = spot ? { ...spot, name: 'The Kite Crate' } : null;
  const az0 = at && home ? Math.atan2(home.x - at.x, home.z - at.z) : 0;

  // --- the crate, spare kites, windsock, and the kite itself ---
  let group = null, kiteMesh = null, tail = [], stringLine = null, sock = null;
  if (at) {
    group = new THREE.Group(); group.name = 'campus-kite-crate';
    const wood = new THREE.MeshLambertMaterial({ color: '#8a6a48' });
    const dark = new THREE.MeshLambertMaterial({ color: '#3a3230' });
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.62, 0.8), wood);
    crate.position.y = 0.31; crate.castShadow = true; group.add(crate);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.08, 0.9), dark);
    lid.position.y = 0.66; group.add(lid);
    // Spare kites leaning on the crate, waiting their turn at the sky.
    const spareCols = ['#c94f6d', '#2e8f86', '#e0a83c'];
    spareCols.forEach((col, i) => {
      const k = new THREE.Mesh(new THREE.CircleGeometry(0.42, 4),
        new THREE.MeshLambertMaterial({ color: col, side: THREE.DoubleSide }));
      k.scale.set(0.72, 1.25, 1);
      k.position.set(-0.75 + i * 0.34, 0.52, 0.52);
      k.rotation.set(-0.32, 0.15 * (i - 1), Math.PI / 4);
      group.add(k);
    });
    // Windsock: the crate teaches the wind before you ever launch.
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.6, 6), dark);
    pole.position.set(0.95, 1.3, -0.3); group.add(pole);
    sock = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.85, 8),
      new THREE.MeshLambertMaterial({ color: '#e07b39' }));
    sock.position.set(0.95, 2.5, -0.3); sock.name = 'kite-sock'; group.add(sock);
    group.position.set(at.x, at.y, at.z);
    group.rotation.y = az0 + Math.PI;
    scene.add(group);
    spatial.addSolid?.([at.x, at.z, 0.75], at.y - 0.2, at.y + 1.1);

    kiteMesh = new THREE.Group(); kiteMesh.name = 'campus-kite';
    const sail = new THREE.Mesh(new THREE.CircleGeometry(0.62, 4),
      new THREE.MeshLambertMaterial({ color: '#c94f6d', side: THREE.DoubleSide }));
    sail.scale.set(0.74, 1.3, 1); sail.rotation.z = Math.PI / 4; sail.castShadow = true;
    kiteMesh.add(sail);
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.035, 1.55, 0.02), dark);
    kiteMesh.add(spine);
    const cross = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.035, 0.02), dark);
    cross.position.y = 0.18; kiteMesh.add(cross);
    scene.add(kiteMesh);
    const bowCols = ['#e0a83c', '#2e8f86', '#e8ddc8'];
    for (let i = 0; i < 7; i++) {
      const bow = new THREE.Mesh(new THREE.CircleGeometry(0.11, 4),
        new THREE.MeshLambertMaterial({ color: bowCols[i % 3], side: THREE.DoubleSide }));
      bow.scale.set(1.4, 0.6, 1); bow.rotation.z = Math.PI / 4;
      scene.add(bow); tail.push(bow);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(18 * 3), 3));
    stringLine = new THREE.Line(sg, new THREE.LineBasicMaterial({ color: '#e8e2d4', transparent: true, opacity: 0.75 }));
    stringLine.frustumCulled = false;
    scene.add(stringLine);
  }

  // --- flight state ---
  let phase = 'idle'; // idle | flying
  let t = 0, az = az0, bank = 0, bankVel = 0, theta = 0.25, len = 18;
  let tension = 0, tugSpike = 0, tugCd = 0, loopT = 0, loops = 0;
  let snapT = 0, lowT = 0, peakAlt = 0, seed = 1, cd = 0, passCd = 0, hudT = 0, sayCd = 0;
  let pin = null;
  let seenKite = S();

  const windBase = () => clamp(0.34 + 0.3 * Math.sin((hour() - 7) / 12 * Math.PI), 0.3, 0.66);
  const windAt = tt => clamp(windBase() +
    0.16 * Math.sin(tt * 0.55 + seed) + 0.11 * Math.sin(tt * 1.37 + seed * 2.1) +
    0.06 * Math.sin(tt * 3.1 + seed * 4.7), 0.05, 1);
  const alt = () => len * Math.sin(theta);

  function syncTimeline() {
    if (state.kite === seenKite) return false;
    seenKite = S();
    // Load-slot swapped the record: a flight from the old timeline ends
    // silently and records nothing into the new one.
    if (phase === 'flying') endFlight(false);
    cd = 0;
    return true;
  }

  let nearestBusy = false;
  function nearest() {
    syncTimeline();
    if (!at || phase !== 'idle' || cd > 0 || player.vehicle || player.flying ||
        player.seat || player.swimming || api.panelOpen || busyWorld()) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 3.8 && Math.abs(at.y - player.pos.y) < 2.4)) return null;
    if (nearestBusy) return { d, night: night(), drizzle: drizzle() };
    nearestBusy = true;
    try { // a closer barber chair wins F (run 123)
      const bd = api.barber?.nearest?.()?.d; const td2 = api.tailor?.nearest?.()?.d; // closer tailor table wins F (run 124)
      const cb2 = api.cobbler?.nearest?.()?.d; // closer cobbler mat wins F (run 126)
      const pp2 = api.puncture?.nearest?.()?.d; // closer Puncture bench wins F (run 129)
      return (bd != null && bd < d) || (td2 != null && td2 < d) || (cb2 != null && cb2 < d) || (pp2 != null && pp2 < d) ? null : { d, night: night(), drizzle: drizzle() };
    } finally { nearestBusy = false; }
  }

  function objective() {
    if (phase !== 'flying') return;
    const bar = (v, n = 12) => '█'.repeat(Math.round(clamp(v, 0, 1) * n)).padEnd(n, '░');
    api.setObjective(`<b>THE KITE</b> ${Math.round(alt())} m up · string ${Math.round(len)} m` +
      (loops ? ` · ${loops} loop${loops > 1 ? 's' : ''}` : '') +
      `<br>wind ${bar(windAt(t))} tension ${bar(tension / 1.25)}${tension > 0.95 ? ' — easy, easy!' : ''}` +
      `<br><small>${touchMode() ? 'Stick banks + reels · Interact tugs · hold a bank to loop it'
        : 'A/D bank · W/S reel · F tug · hold a bank to loop it · E reel in'}</small>`);
  }

  function start() {
    syncTimeline();
    if (!at || phase !== 'idle' || player.vehicle || player.flying || player.seat ||
        player.swimming || api.panelOpen || busyWorld()) return false;
    // Refusals keep the prompt standing (no cd): the crate explains
    // itself every time you ask, throttled only so F-spam stays quiet.
    if (night() || drizzle()) {
      if (sayCd <= 0) { sayCd = 4;
        say(night() ? 'Too dark to fly — the kite sleeps in its crate. Come back with the light.'
          : 'Drizzle — paper and string would come home soggy. Muse keeps her kite dry today.'); }
      return false;
    }
    phase = 'flying'; t = 0; az = az0; bank = 0; bankVel = 0; theta = 0.3;
    len = 18; tension = 0.2; tugSpike = 0; tugCd = 0; loopT = 0; loops = 0;
    snapT = 0; lowT = 0; peakAlt = 0; seed = 1 + (S().flights % 17) * 1.37;
    pin = { x: at.x + Math.sin(az0) * 1.6, z: at.z + Math.cos(az0) * 1.6, y: at.y };
    player.pos.x = pin.x; player.pos.z = pin.z; player.pos.y = pin.y;
    api.setMarker?.(null);
    banner('THE KITE', 'Up she goes', touchMode() ? 'Stick banks and reels — Interact tugs' : 'A/D bank · W/S reel · F tug', 3.2);
    dialogue('Muse', 'That one is mine. I keep it here for exactly this weather. Mind the string — it has opinions.', 4.5);
    sound?.blip?.('ui');
    objective();
    return true;
  }

  function tug() {
    if (phase !== 'flying' || tugCd > 0 || api.panelOpen) return false;
    tugCd = 0.8; tugSpike = Math.min(0.95, tugSpike + 0.45);
    theta = Math.min(1.25, theta + 0.07);
    sound?.blip?.('talk');
    return true;
  }

  function endFlight(record, why = '') {
    if (phase !== 'flying') return false;
    phase = 'idle'; cd = 4;
    api.setObjective(null);
    const s = S();
    if (record && t >= 6) {
      s.flights++;
      s.bestAlt = Math.max(s.bestAlt, Math.round(peakAlt * 10) / 10);
      s.bestTime = Math.max(s.bestTime, Math.round(t));
      s.loops += loops;
      s.lastDay = dayKeyOf();
      if (!player.creative) {
        state.energy = Math.max(0, (state.energy ?? 90) - 4);
        state.thirst = Math.max(0, (state.thirst ?? 80) - 3);
      }
      if (!api.rewardsOff?.()) {
        api.gainXp(Math.min(24, Math.round(peakAlt / 4) + loops * 3), 'the kite');
        // Muse watching her kite fly well is a kindness she keeps.
        const p = api.muse?.person?.();
        if (state.muse?.met && p && peakAlt >= 20 &&
            Math.hypot(p.x - at.x, p.z - at.z) < 32) api.muse.hearKite?.();
      }
      save();
      crowd?.reactNear?.(at.x, at.z, 45, peakAlt >= 25 || loops ? 'cheer' : 'shrug', 6);
      banner(loops >= 2 ? 'SKY DANCER' : peakAlt >= 30 ? 'HIGH FLYER' : 'THE KITE',
        `${Math.round(peakAlt)} m · ${Math.round(t)} s${loops ? ` · ${loops} loop${loops > 1 ? 's' : ''}` : ''}`,
        `Best ${Math.round(s.bestAlt)} m`, 3.6);
    }
    if (why) say(why);
    return true;
  }

  function quit(why) {
    return endFlight(true, why ?? 'You reel her in hand over hand. The sky keeps the shape of it a moment.');
  }

  function step(dt) {
    t += dt;
    tugCd = Math.max(0, tugCd - dt);
    tugSpike *= Math.exp(-1.0 * dt);
    const wind = windAt(t);
    const k = player.keys ?? new Set();
    const steer = clamp(((k.has('KeyD') || k.has('ArrowRight')) ? 1 : 0) -
      ((k.has('KeyA') || k.has('ArrowLeft')) ? 1 : 0) +
      (player.stick?.x ?? 0) + (player.pad?.x ?? 0), -1, 1);
    const reel = clamp(((k.has('KeyW') || k.has('ArrowUp')) ? 1 : 0) -
      ((k.has('KeyS') || k.has('ArrowDown')) ? 1 : 0) -
      (player.stick?.y ?? 0) - (player.pad?.y ?? 0), -1, 1);
    len = clamp(len + reel * (reel > 0 ? 6.5 : 8) * dt, 10, 55);
    // Bank: your hands against the gusts; long string answers slower.
    const gustPush = 0.6 * wind * Math.sin(t * 0.9 + seed * 3.1);
    bankVel += (steer * 2.7 / (1 + len / 45) - bank * 1.1 - bankVel * 2.2 + gustPush) * dt;
    bank = clamp(bank + bankVel * dt, -1.15, 1.15);
    az = clamp(az + bank * 0.22 * dt, az0 - 0.95, az0 + 0.95);
    const thetaTarget = 0.18 + 0.55 * wind - 0.3 * Math.abs(bank) - (len < 14 ? 0.18 : 0);
    theta += clamp(thetaTarget - theta, -0.55 * dt, 0.55 * dt) * 1.6;
    theta = clamp(theta, 0.04, 1.25);
    tension = 0.18 + 0.55 * wind * (len / 55) + 0.3 * Math.abs(bank) + tugSpike;
    peakAlt = Math.max(peakAlt, alt());

    // Hold a hard bank and she loops — the show-off move, crowd included.
    if (Math.abs(bank) > 0.98) {
      loopT += dt;
      if (loopT > 0.3) {
        loopT = 0; loops++;
        bank *= -0.35; bankVel *= -0.3; tugSpike = Math.min(0.85, tugSpike + 0.22);
        crowd?.reactNear?.(at.x, at.z, 45, 'cheer', 5);
        sound?.sting?.('mission');
        say(loops === 1 ? 'She loops! Somebody by the ground actually gasps.' : `Loop number ${loops}. The string sings.`);
      }
    } else loopT = Math.max(0, loopT - dt * 2);

    // The string's opinion, enforced.
    if (tension > 1.12) {
      snapT += dt;
      if (snapT > 0.45) {
        endFlight(true, 'Snap. The string parts with a tiny sigh and she sails off over the trees, free and unbothered. Muse will make another.');
        sound?.sting?.('fail');
        return;
      }
    } else snapT = Math.max(0, snapT - dt * 2);

    // Reeled right in on a calm day, she settles into the grass.
    if (t > 5 && alt() < 2.6) {
      lowT += dt;
      if (lowT > 1.1) { endFlight(true, 'She settles into the grass, tail first, done with the sky for now.'); return; }
    } else lowT = Math.max(0, lowT - dt * 0.6);

    if (t >= 90) { endFlight(true, 'Ninety seconds aloft — you reel her in before your arms file a complaint.'); return; }

    // Pin the flyer, face the kite, tilt the camera up at her.
    player.pos.x = pin.x; player.pos.z = pin.z; player.pos.y = pin.y;
    if (player.vel) { player.vel.x = 0; player.vel.z = 0; if (player.vel.y > 0) player.vel.y = 0; }
    player.facing = az; player.yaw = az + Math.PI;
    player.pitch = clamp(theta * 0.55, 0.16, 0.72); player.dist = 9;
    player.lastLook = player.time;
  }

  function placeKite() {
    if (!kiteMesh) return;
    const hand = phase === 'flying' && pin
      ? { x: pin.x, y: pin.y + 1.35, z: pin.z }
      : { x: at.x, y: at.y + 0.85, z: at.z };
    let kx, ky, kz;
    if (phase === 'flying') {
      const horiz = len * Math.cos(theta);
      kx = hand.x + Math.sin(az) * horiz;
      kz = hand.z + Math.cos(az) * horiz;
      ky = hand.y + alt() + Math.sin(t * 2.3) * 0.35;
    } else {
      kx = at.x + Math.sin(az0) * 0.2; kz = at.z + Math.cos(az0) * 0.2; ky = at.y + 0.95;
    }
    kiteMesh.position.set(kx, ky, kz);
    kiteMesh.rotation.set(phase === 'flying' ? -0.5 : -0.25, az + Math.PI, bank * 0.9);
    // Tail bows trail below-behind, waving.
    tail.forEach((bow, i) => {
      const f = (i + 1) / tail.length;
      bow.position.set(
        kx - Math.sin(az) * f * 1.6 + Math.sin(t * 3 + i * 1.1) * 0.22 * f,
        ky - 0.75 - f * 2.1,
        kz - Math.cos(az) * f * 1.6 + Math.cos(t * 2.6 + i) * 0.22 * f);
      bow.rotation.y = az + Math.PI;
      bow.visible = phase === 'flying';
    });
    // String with a sag that straightens as tension rises.
    const pos = stringLine.geometry.attributes.position;
    const sag = phase === 'flying' ? clamp(2.2 - tension * 1.8, 0.15, 2) : 0;
    for (let i = 0; i < 18; i++) {
      const f = i / 17;
      pos.setXYZ(i,
        hand.x + (kx - hand.x) * f,
        hand.y + (ky - 0.4 - hand.y) * f - Math.sin(f * Math.PI) * sag,
        hand.z + (kz - hand.z) * f);
    }
    pos.needsUpdate = true;
    stringLine.visible = phase === 'flying';
  }

  return {
    at,
    get active() { return phase === 'flying'; },
    get phase() { return phase; },
    get flight() {
      return { t, alt: alt(), peakAlt, string: len, bank, tension, loops, wind: windAt(t) };
    },
    nearest, start, tug, quit,
    interact() { return nearest() ? start() : false; },
    promptText() {
      syncTimeline();
      if (night()) return 'The Kite Crate — too dark to fly tonight';
      if (drizzle()) return 'The Kite Crate — drizzle, she stays dry today';
      const s = S();
      return s.bestAlt > 0
        ? `The Kite Crate — fly Muse's kite (best ${Math.round(s.bestAlt)} m)`
        : "The Kite Crate — fly Muse's kite";
    },
    diaryHtml() {
      syncTimeline();
      const s = S();
      return `<p class="gp-note"><b>The Kite</b> — Muse keeps a kite crate by the ${rr ? 'lawn' : 'cricket ground'} for windy afternoons: bank, reel, tug, loop her if your hands are brave. ${s.flights
        ? `${s.flights} flight${s.flights > 1 ? 's' : ''}, best ${Math.round(s.bestAlt)} m for ${s.bestTime} s${s.loops ? `, ${s.loops} loop${s.loops > 1 ? 's' : ''}` : ''}.`
        : 'You have not flown her yet. The windsock is already showing off.'}</p>`;
    },
    update(dt, mode) {
      syncTimeline();
      cd = Math.max(0, cd - dt); sayCd = Math.max(0, sayCd - dt);
      passCd = Math.max(0, passCd - dt);
      if (!at || !group) return;
      const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
      group.visible = d < 190;
      kiteMesh.visible = phase === 'flying' || d < 60;
      // Windsock streams with the wind, idle or flying.
      if (sock) {
        const w = windAt(player.time ?? 0);
        sock.rotation.set(0, az0 + Math.PI / 2, -Math.PI / 2 + (1 - w) * 0.85);
        sock.position.x = 0.95 + Math.sin(az0) * 0; // anchored at the pole
      }
      if (phase !== 'flying') {
        placeKite();
        if (mode === 'play' && !night() && !drizzle() && windAt(player.time ?? 0) > 0.74 &&
            d > 5 && d < 17 && passCd <= 0 && !player.vehicle && !player.seat &&
            !player.swimming && !player.flying && !api.panelOpen && !busyWorld()) {
          passCd = 900;
          say('The windsock is standing straight out — kite weather, by the ground.');
        }
        return;
      }
      if (mode !== 'play' || api.panelOpen) return; // phone/pause freezes the sky
      if (player.vehicle || player.flying || player.seat || player.swimming) {
        endFlight(true, 'You leave the string — she drifts down over the grass.'); return;
      }
      if (busyWorld()) { endFlight(true, 'Something came up — you reel her in fast.'); return; }
      if (pin && Math.hypot(player.pos.x - pin.x, player.pos.z - pin.z) > 3) {
        endFlight(true, 'You walk off mid-flight; the string slips and she settles.'); return;
      }
      // Fixed substeps: the same hands fly the same kite at any frame rate.
      const n = Math.max(1, Math.ceil(dt / (1 / 120)));
      for (let i = 0; i < n && phase === 'flying'; i++) step(dt / n);
      placeKite();
      hudT -= dt;
      if (hudT <= 0) { hudT = 0.15; objective(); }
    },
  };
}
