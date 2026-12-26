import * as THREE from 'three';
import { roadClearance } from './world/placement.js';

// Mayura the peacock (run 114, god mandate) — every Bengaluru
// campus worth its trees has one proud resident who owns a lawn
// at dawn. Ours is Mayura. She keeps the blue hours by the open
// air theatre (the lawn on RR): grain scattered, stillness
// rewarded with the full fan, a soft call she only answers for
// friends. Charge at her and she is simply elsewhere, loudly.
// Trust is earned across days; now and then she sheds a feather,
// and you keep it. Fellow resident, not decoration.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dayKeyOf = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const GRAIN_COST = 15;
export const CALL_TRUST = 20;
const FEATHER_AT = [25, 50, 75, 100];

export function sanitizePeacock(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const n = v => clamp(Math.floor(+v || 0), 0, 99999);
  const day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
  return { trust: clamp(Math.floor(+r.trust || 0), 0, 100),
    grains: n(r.grains), watches: n(r.watches), calls: n(r.calls),
    displays: n(r.displays), feathers: clamp(Math.floor(+r.feathers || 0), 0, FEATHER_AT.length),
    lastGrain: day(r.lastGrain), lastWatch: day(r.lastWatch), lastCall: day(r.lastCall) };
}

export function createPeacock(deps) {
  const { scene, world, spatial, player, api, state, save, say, spend,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const rr = api.campus === 'rr';
  const todayKey = () => today?.() ?? dayKeyOf();
  const S = () => {
    const st = (state.peacock ??= sanitizePeacock(null));
    const t = todayKey();
    for (const k of ['lastGrain', 'lastWatch', 'lastCall']) if (st[k] > t) st[k] = t;
    return st;
  };
  const hour = () => getHour?.() ?? 7;
  const phase = () => { const h = hour();
    return h >= 5.4 && h < 9 ? 'dawn' : h >= 16 && h < 18.8 ? 'dusk' : null; };
  const drizzle = () => api.life?.today?.().weather === 'drizzle';
  const busyWorld = () => api.zombie?.active || api.missions?.active ||
    api.lunch?.active || api.dating?.active || api.cricket?.active || api.hoops?.active ||
    api.badminton?.active || api.tabletennis?.active || api.carrom?.active ||
    api.seminar?.active || api.academics?.studying || api.academics?.exam ||
    api.adda?.active || api.washroom?.active || api.kite?.active;
  const busy = () => api.panelOpen || busyWorld();
  const spentAll = () => { const s = S(), t = todayKey();
    return s.lastGrain === t && s.lastWatch === t &&
      (s.lastCall === t || s.trust < CALL_TRUST); };

  function clearSpot(cx, cz, rim = 2.6) {
    for (let r = 0; r <= 24; r += 2.4) {
      const steps = r === 0 ? 1 : 10;
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2 + r * 0.7;
        const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
        const y = spatial.groundAt(x, z);
        if (spatial.solidAt?.(x, z, y + 0.5) > 0) continue;
        if (roadClearance(world, x, z).clearance < 1.6) continue;
        let rimClear = true;
        for (let k2 = 0; k2 < 12 && rimClear; k2++) {
          const a2 = (k2 / 12) * Math.PI * 2;
          const px = x + Math.sin(a2) * rim, pz = z + Math.cos(a2) * rim;
          const py = spatial.groundAt(px, pz);
          if (Math.abs(py - y) > 0.35) rimClear = false;
          else if (spatial.solidAt?.(px, pz, py + 0.5) > 0) rimClear = false;
          else if (roadClearance(world, px, pz).clearance < 0.05) rimClear = false;
        }
        if (!rimClear) continue;
        const probe = { x, z };
        spatial.collide?.(probe, 0.8, y + 0.1, y + 1.8);
        if (Math.hypot(probe.x - x, probe.z - z) > 0.08) continue;
        return { x, z, y };
      }
    }
    return null;
  }

  const home = (rr ? place('PES Lawn') : place('Open Air Theatre')) ??
    place('PES Lawn') ?? place('Plaza');
  const spot = home && clearSpot(home.x + (rr ? 16 : 14), home.z + (rr ? 12 : -12));
  const at = spot ? { ...spot, name: 'Mayura the peacock' } : null;

  let group = null, bird = null, fan = null, fanT = 0;
  if (at) {
    group = new THREE.Group(); group.name = 'mayura-peacock';
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 2.2, 7),
      new THREE.MeshLambertMaterial({ color: '#6b4a2f' }));
    log.rotation.z = Math.PI / 2; log.position.set(0, 0.18, 0.9);
    log.castShadow = true; log.receiveShadow = true; group.add(log);
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.22, 0.09, 10),
      new THREE.MeshLambertMaterial({ color: '#b5542c' }));
    dish.position.set(0.8, 0.05, -0.4); group.add(dish);
    const grain = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.03, 10),
      new THREE.MeshLambertMaterial({ color: '#d9b45c' }));
    grain.position.set(0.8, 0.1, -0.4); group.add(grain);

    bird = new THREE.Group(); bird.name = 'mayura';
    const blue = new THREE.MeshLambertMaterial({ color: '#1c4f9c' });
    const teal = new THREE.MeshLambertMaterial({ color: '#14707a' });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 9), teal);
    body.scale.set(0.85, 0.8, 1.25); body.position.y = 0.55; body.castShadow = true; bird.add(body);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.5, 8), blue);
    neck.position.set(0, 0.85, 0.32); neck.rotation.x = 0.25; bird.add(neck);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), blue);
    head.position.set(0, 1.12, 0.42); bird.add(head);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.16, 6),
      new THREE.MeshLambertMaterial({ color: '#3a3a3a' }));
    beak.rotation.x = Math.PI / 2; beak.position.set(0, 1.1, 0.58); bird.add(beak);
    for (let i = -1; i <= 1; i++) { // crest
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.14, 4), blue);
      stalk.position.set(i * 0.035, 1.27, 0.4); stalk.rotation.z = -i * 0.35; bird.add(stalk);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 5), teal);
      tip.position.set(i * 0.06, 1.35, 0.4); bird.add(tip);
    }
    for (const lx of [-0.11, 0.11]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.42, 5),
        new THREE.MeshLambertMaterial({ color: '#8a7a5c' }));
      leg.position.set(lx, 0.21, 0.05); bird.add(leg);
    }
    // The fan: thirteen eye-feathers that open like a held breath.
    fan = new THREE.Group(); fan.position.set(0, 0.5, -0.35); bird.add(fan);
    const shaftMat = new THREE.MeshLambertMaterial({ color: '#2e7d4f' });
    const eyeMat = new THREE.MeshLambertMaterial({ color: '#1c4f9c' });
    const goldMat = new THREE.MeshLambertMaterial({ color: '#c9973f' });
    for (let i = 0; i < 13; i++) {
      const f = new THREE.Group();
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 1.25, 4), shaftMat);
      shaft.position.y = 0.62; f.add(shaft);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), goldMat);
      eye.scale.set(1, 1.35, 0.3); eye.position.y = 1.28; f.add(eye);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), eyeMat);
      pupil.scale.set(1, 1.35, 0.35); pupil.position.set(0, 1.28, 0.02); f.add(pupil);
      f.userData.spread = (i / 12 - 0.5) * 1.9;
      fan.add(f);
    }
    bird.position.set(0, 0, 0);
    group.add(bird);
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
    spatial.addSolid?.([at.x, at.z + 0.9, 0.7], at.y - 0.2, at.y + 0.5);
  }
  S();

  let cd = 0, seenPhase = '', refuseCd = 0, panelDay = '';
  let stillT = 0, displayT = 0, startleT = 0, wanderT = Math.random() * 10;
  let seenState = state.peacock;
  function syncTimeline() {
    if (state.peacock === seenState) return false;
    seenState = state.peacock;
    cd = 0; seenPhase = ''; refuseCd = 0; panelDay = '';
    stillT = 0; displayT = 0; startleT = 0;
    S();
    if (api.panelKind === 'peacock') closePanel();
    return true;
  }
  const pc = { at, get cd() { return cd; }, set cd(v) { cd = v; },
    get displaying() { return displayT > 0; },
    get startled() { return startleT > 0; } };

  function nearest() {
    if (!at || cd > 0 || !phase() || drizzle() || busy() || spentAll() ||
        startleT > 0 || player.vehicle || player.flying || player.seat ||
        player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.5 && Math.abs(at.y - player.pos.y) < 3)) return null;
    // Arm's-length residents closer than Mayura win F (run 113 rule).
    const closer = [api.critters?.nearest?.()?.d, api.street?.nearest?.()?.d,
      api.animals?.nearest?.()?.d, api.social?.nearestStudent?.()?.dist,
      api.adda?.nearest?.()?.d, api.grove?.nearest?.()?.d,
      api.wall?.nearest?.()?.d, api.radio?.nearest?.()?.d,
      api.lake?.nearest?.('watcher')?.d, api.tale?.nearest?.()?.d,
      api.tailor?.nearest?.()?.d, api.cobbler?.nearest?.()?.d,
      api.puncture?.nearest?.()?.d]; // closer tailor/cobbler/Puncture bench wins F (runs 125-129)
    if (closer.some(c2 => c2 != null && c2 < d)) return null;
    return { d, kind: 'peacock' };
  }

  const wirePanel = () => {
    const panel = globalThis.document?.querySelector?.('.gp-panel');
    if (panel) panel.onclick = e => { const a = e.target.closest('button')?.dataset.act; if (a) act(a); };
  };

  function open() {
    syncTimeline();
    const s = S(), t = todayKey();
    panelDay = t;
    openPanel('peacock', `
      <h3>Mayura</h3>
      <p class="gp-sub">the peacock of the ${rr ? 'lawn' : 'theatre lawn'} · ${phase()} hours · trust ${s.trust}/100${s.feathers ? ` · ${s.feathers} feather${s.feathers === 1 ? '' : 's'} kept` : ''}</p>
      <p class="gp-note">She watches you the way royalty watches weather — as something that happens near her. Stillness impresses her. Charging does not.</p>
      <button data-act="pc-grain"><span>Scatter grain (₹${GRAIN_COST})${s.lastGrain === t ? ' — done today' : ''}</span><small>1</small></button>
      <button data-act="pc-watch"><span>Sit still and watch her${s.lastWatch === t ? ' — done today' : ''}</span><small>2</small></button>
      <button data-act="pc-call"><span>Call softly${s.trust < CALL_TRUST ? ' — she does not know you yet' : s.lastCall === t ? ' — done today' : ''}</span><small>3</small></button>
      <button data-act="pc-leave-panel"><span>Leave her to her lawn</span><small>Esc</small></button>`);
    wirePanel();
    return true;
  }

  function worldMovedOn() {
    const far = !at || Math.hypot(at.x - player.pos.x, at.z - player.pos.z) > 6.5 ||
      Math.abs(at.y - player.pos.y) > 3.5;
    return busyWorld() || far || !phase() || drizzle() ||
      player.vehicle || player.flying || player.seat || player.swimming;
  }

  function museBeside() {
    const mp = api.muse?.person?.();
    return !!(state.muse?.met && mp &&
      Math.hypot(mp.x - player.pos.x, mp.z - player.pos.z) < 14 &&
      Math.abs((mp.y ?? player.pos.y) - player.pos.y) < 4);
  }

  function refuseSay(msg) { if (refuseCd > 0) return; refuseCd = 4; say(msg); }

  function gainTrust(s, n) {
    const before = s.trust;
    s.trust = clamp(s.trust + n, 0, 100);
    const owed = FEATHER_AT.filter(f => before < f && s.trust >= f).length;
    if (owed > 0) {
      s.feathers = clamp(s.feathers + owed, 0, FEATHER_AT.length);
      return true;
    }
    return false;
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true;
    if (api.panelKind !== 'peacock') return false;
    const s = S(), t = todayKey();
    if (a === 'pc-leave-panel') { cd = 6; closePanel(); return true; }
    const kind = { 'pc-grain': 'grain', 'pc-watch': 'watch', 'pc-call': 'call' }[a];
    if (!kind) return false;
    if (panelDay && panelDay !== t) {
      say('The blue hour turned while you stood there. Mayura has roosted — come back at dawn or dusk.');
      cd = 6; closePanel(); return true;
    }
    const lastKey = kind === 'grain' ? 'lastGrain' : kind === 'watch' ? 'lastWatch' : 'lastCall';
    if (s[lastKey] === t) {
      refuseSay(kind === 'grain' ? 'She has had her grain today. Royalty does not do seconds on schedule.'
        : kind === 'watch' ? 'You have sat with her today. The fan keeps its own hours.'
        : 'She answered you today already. Once is the honour; twice is a habit.');
      return true;
    }
    if (worldMovedOn()) {
      say('The moment moved on — Mayura keeps the blue hours, and so must you.');
      cd = 6; closePanel(); return true;
    }
    if (api.rewardsOff?.()) {
      say('Mayura regards you, unhurried. (Rewards paused — nothing marked, she keeps her own ledger anyway.)');
      cd = 6; closePanel(); return true;
    }
    if (kind === 'call' && s.trust < CALL_TRUST) {
      startleT = 6; displayT = 0; stillT = 0;
      say('You call, and Mayura erupts off the lawn in a blue-green scandal of wings. Strangers do not get to call. Earn her first — grain, stillness, days.');
      sound?.blip?.('bad');
      cd = 6; closePanel(); return true;
    }
    if (kind === 'grain' && !(spend ?? api.spend)?.(GRAIN_COST)) {
      refuseSay(`Grain is ₹${GRAIN_COST} and your pockets are echoing. She pretends not to notice. She notices.`);
      return true;
    }
    const beside = museBeside();
    let feather = false;
    if (kind === 'grain') {
      s.grains++; s.lastGrain = t; feather = gainTrust(s, 5);
      say('Grain scattered, you step back like a courtier. Mayura descends on it with enormous dignity, one eye on you the whole time. Noted, apparently.');
      sound?.blip?.('cash');
    } else if (kind === 'watch') {
      s.watches++; s.lastWatch = t; s.displays++; displayT = 9; feather = gainTrust(s, 3);
      say('You sit. You do nothing, beautifully. And Mayura — for an audience of one who finally understands — opens the whole impossible fan.');
      sound?.blip?.('ok');
    } else {
      s.calls++; s.lastCall = t; s.displays++; displayT = 9; feather = gainTrust(s, 2);
      say('You call, soft as you can. From the lawn, an answering cry — ridiculous, gorgeous — and she turns the fan toward you like a sunrise with opinions.');
      sound?.blip?.('ok');
    }
    if (feather) say('As she settles, one long eye-feather drifts down and lands at your feet. A shed feather, freely given. You keep it somewhere safe.');
    api.gainXp(kind === 'grain' ? 4 : 6, 'Mayura the peacock');
    if (beside) api.muse?.hearPeacock?.();
    if (beside) say('Muse, beside you, whispers: "She likes you. I made her proud on purpose. It took."');
    cd = 6; save(); closePanel(); return true;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (api.panelKind !== 'peacock') return;
    const a = ['pc-grain', 'pc-watch', 'pc-call'][['Digit1', 'Digit2', 'Digit3'].indexOf(e.code)];
    if (a) act(a);
  });

  api.onPanelClose?.(kind => { if (kind === 'peacock') cd = Math.max(cd, 6); });

  function diaryHtml() {
    syncTimeline();
    const s = S();
    const now = !phase()
      ? 'She roosts through the loud hours — dawn and dusk are hers.'
      : drizzle() ? 'Drizzle keeps her under the trees today.'
      : spentAll() ? (s.trust < CALL_TRUST
          ? 'She has had her grain and her audience today; the call is not yours yet. Tomorrow, the blue hours again.'
          : 'She has had her grain, her audience, her answer today. Tomorrow, the blue hours again.')
      : `It is ${phase()} — she is on the ${rr ? 'lawn' : 'theatre lawn'} now, if you go quietly.`;
    return `<p class="gp-note"><b>Mayura the peacock</b> — proud resident of the ${rr ? 'lawn' : 'theatre lawn'}, blue hours only. Grain once a day, stillness for the fan, a soft call once she knows you; charge her and she is elsewhere, loudly. Trust ${s.trust}/100${s.feathers ? `, ${s.feathers} shed feather${s.feathers === 1 ? '' : 's'} kept` : ''}. ${now}</p>`;
  }

  return Object.assign(pc, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = todayKey();
      if (spentAll()) return 'Mayura — her day is complete; she allows your admiration';
      if (s.lastGrain === t && s.lastWatch === t) return 'Mayura — grain and audience done; the soft call remains';
      return `Mayura the peacock — ${phase()} on her lawn, trust ${s.trust}/100`;
    },
    interact() { if (!nearest()) return false;
      seenPhase = `${todayKey()}-${phase()}`; return open(); },
    update(dt, mode) {
      syncTimeline();
      cd = Math.max(0, cd - dt);
      refuseCd = Math.max(0, refuseCd - dt);
      startleT = Math.max(0, startleT - dt);
      displayT = Math.max(0, displayT - dt);
      if (!at || !group) return;
      const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
      const awake = !!phase() && !drizzle() && !api.zombie?.active;
      group.visible = d < 180 && awake;
      if (!awake) { stillT = 0; displayT = 0; fanT = Math.max(0, fanT - dt); }
      // The fan opens for display, folds otherwise; she faces her audience.
      fanT = clamp(fanT + (displayT > 0 ? dt * 0.7 : -dt * 0.5), 0, 1);
      if (fan) for (const f of fan.children) {
        f.rotation.z = f.userData.spread * fanT;
        f.rotation.x = -0.15 - (1 - fanT) * 1.15;
      }
      wanderT += dt;
      if (bird) {
        const env = startleT > 0 ? Math.sin(clamp((6 - startleT) / 6, 0, 1) * Math.PI) : 0;
        bird.position.set(Math.sin(wanderT * 0.11) * 1.1, env * 1.6,
          Math.cos(wanderT * 0.09) * 0.55 - 0.35 + env * 2.2);
        bird.rotation.y = displayT > 0
          ? Math.atan2(player.pos.x - at.x, player.pos.z - at.z)
          : Math.sin(wanderT * 0.11 + 1.2);
      }
      if (api.panelKind === 'peacock' && worldMovedOn()) {
        say('The moment moved on — Mayura keeps the blue hours, and so must you.');
        cd = Math.max(cd, 6); closePanel();
      }
      if (mode !== 'play' || busy() || dialogueBusy?.() || !awake) return;
      const speed = Math.hypot(player.vel?.x ?? 0, player.vel?.z ?? 0);
      const onFoot = !player.vehicle && !player.seat && !player.swimming && !player.flying;
      // Charging in startles her off the lawn (real speed, real feet).
      const toward = d > 0.01 && speed > 0.01
        ? ((at.x - player.pos.x) * (player.vel?.x ?? 0) +
           (at.z - player.pos.z) * (player.vel?.z ?? 0)) / (d * speed) : 0;
      if (onFoot && d < 8 && speed > 4 && toward > 0.5 && startleT <= 0 &&
          Math.abs(at.y - player.pos.y) < 3) {
        startleT = 6; displayT = 0; stillT = 0;
        say('Mayura erupts off the lawn in a blue-green scandal of wings. Walk, courtier. Walk.');
        sound?.blip?.('bad');
        return;
      }
      // Stillness earns the fan: stand quiet nearby and she performs.
      if (onFoot && startleT <= 0 && d > 4.5 && d < 15 && speed < 0.5 &&
          Math.abs(at.y - player.pos.y) < 3) {
        stillT += dt;
        if (stillT > 4 && displayT <= 0) {
          displayT = 9; stillT = 0;
          say('You have been still long enough. Mayura opens the whole impossible fan — thirteen eyes, all of them for you.');
        }
      } else stillT = 0;
      const key2 = `${todayKey()}-${phase()}`;
      if (d < 20 && d > 8 && seenPhase !== key2 && onFoot && startleT <= 0 &&
          Math.abs(at.y - player.pos.y) < 4 && !spentAll()) {
        seenPhase = key2;
        say(`On the ${rr ? 'lawn' : 'theatre lawn'}, Mayura is holding ${phase()} court. Go quietly — stillness impresses her, charging does not.`);
      }
    },
  });
}
