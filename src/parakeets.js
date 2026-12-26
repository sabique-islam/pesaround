import * as THREE from 'three';
import { roadClearance } from './world/placement.js';

// Parakeets (run 98, god mandate) — the parakeet hour. Mithu and her
// seventeen rose-ringed cousins keep the campus's green hours: out at
// dawn in a shrieking ribbon, home at dusk the same way, invisible at
// noon and asleep by night. Scatter grain or just watch quietly, once
// a day each; trust grows across days and Mithu lands closer for it.
// They shelter in drizzle and vanish in an outbreak: fellow residents
// with hours of their own, the fireflies' daytime mirror.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dayKeyOf = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const GRAIN_COST = 20;

export function sanitizeParakeets(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const n = v => clamp(Math.floor(+v || 0), 0, 99999);
  const day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
  return { feeds: n(r.feeds), watches: n(r.watches),
    trust: clamp(Math.floor(+r.trust || 0), 0, 100),
    lastFeed: day(r.lastFeed), lastWatch: day(r.lastWatch) };
}

export function createParakeets(deps) {
  const { scene, world, spatial, player, api, state, save, say,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const rr = api.campus === 'rr';
  const S = () => (state.parakeets ??= sanitizeParakeets(null));
  S();
  const todayKey = () => today?.() ?? dayKeyOf();
  const hour = () => getHour?.() ?? 7;
  // The green hours: dawn ribbon and dusk homecoming, nothing between.
  const phase = () => hour() >= 5.4 && hour() < 8.6 ? 'dawn'
    : hour() >= 16.4 && hour() < 18.6 ? 'dusk' : '';
  const drizzle = () => api.life?.today?.().weather === 'drizzle';
  const busyWorld = () => api.zombie?.active || api.missions?.active ||
    api.lunch?.active || api.dating?.active || api.cricket?.active || api.hoops?.active ||
    api.badminton?.active || api.tabletennis?.active || api.carrom?.active ||
    api.seminar?.active || api.academics?.studying || api.academics?.exam ||
    api.adda?.active || api.washroom?.active || api.kite?.active;
  const busy = () => api.panelOpen || busyWorld();

  function clearSpot(cx, cz) {
    for (let r = 0; r <= 24; r += 2.4) {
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

  const home = place('PESU Library') ?? place(rr ? 'PES Lawn' : 'Plaza') ??
    place('Plaza') ?? place('PES Lawn');
  const spot = home && clearSpot(home.x + (rr ? -8 : 8), home.z + (rr ? 8 : -8));
  const at = spot ? { ...spot, name: 'The Parakeet Roost' } : null;

  // The roost: a feeding tray on a post under their tree, and the
  // flock itself — green bodies, long tails, wings that actually flap.
  let group = null;
  const birds = [];
  const FLOCK = 18;
  if (at) {
    group = new THREE.Group(); group.name = 'parakeet-roost';
    const wood = new THREE.MeshLambertMaterial({ color: '#5a4632' });
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.15, 0.1), wood);
    post.position.y = 0.57; post.castShadow = true; group.add(post);
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.09, 10),
      new THREE.MeshLambertMaterial({ color: '#8a6a44' }));
    tray.position.y = 1.18; tray.castShadow = true; group.add(tray);
    const grain = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.04, 10),
      new THREE.MeshLambertMaterial({ color: '#d9b96a' }));
    grain.position.y = 1.24; group.add(grain);
    const green = new THREE.MeshLambertMaterial({ color: '#58b368' });
    const pale = new THREE.MeshLambertMaterial({ color: '#a8d89a' });
    const beak = new THREE.MeshLambertMaterial({ color: '#d94f3d' });
    for (let i = 0; i < FLOCK; i++) {
      const b = new THREE.Group(); b.name = i === 0 ? 'mithu' : `parakeet-${i}`;
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), i === 0 ? pale : green);
      body.scale.set(1, 0.9, 1.7); b.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), green);
      head.position.set(0, 0.05, 0.17); b.add(head);
      const bk = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.09, 6), beak);
      bk.rotation.x = Math.PI / 2; bk.position.set(0, 0.04, 0.26); b.add(bk);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 0.34), green);
      tail.position.set(0, -0.02, -0.3); tail.rotation.x = 0.25; b.add(tail);
      const wings = [];
      for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.015, 0.16), green);
        wing.position.x = side * 0.19;
        const pivot = new THREE.Group(); pivot.add(wing); b.add(pivot);
        wings.push(pivot);
      }
      if (i === 0) b.scale.setScalar(1.25);
      b.userData = { wings, a: (i * 2.399963) % (Math.PI * 2),
        r: 3 + ((i * 37) % 60) / 10, h: 3.2 + ((i * 53) % 30) / 10,
        s: 0.55 + ((i * 29) % 10) / 14, p: (i * 0.618) % 1, ang: (i * 2.399963) % (Math.PI * 2) };
      birds.push(b); group.add(b);
    }
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
    spatial.addSolid?.([at.x, at.z, 0.3], at.y - 0.2, at.y + 1.4);
  }

  let cd = 0, seenKey = '', burst = 0, burstGoal = 0, refuseCd = 0;
  let seenState = S();
  function syncTimeline() {
    if (state.parakeets === seenState) return false;
    seenState = S();
    cd = 0; seenKey = ''; burst = 0; burstGoal = 0; refuseCd = 0;
    if (api.panelKind === 'parakeets') closePanel();
    return true;
  }
  const pk = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  let nearestBusy = false;
  function nearest() {
    const s = S(), t = todayKey();
    if (s.lastFeed === t && s.lastWatch === t) return null; // spent: yield F (run 99)
    if (!at || cd > 0 || !phase() || drizzle() || busy() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.5 && Math.abs(at.y - player.pos.y) < 3)) return null;
    if (nearestBusy) return { d, phase: phase() };
    nearestBusy = true;
    try {
      const td = api.tale?.nearest?.()?.d; // closer Story Hour wins F (run 117)
      const bd = api.barber?.nearest?.()?.d; // closer barber chair wins F (run 123)
      const td2 = api.tailor?.nearest?.()?.d; // closer tailor table wins F (run 124)
      const cb2 = api.cobbler?.nearest?.()?.d; // closer cobbler mat wins F (run 126)
      const pp2 = api.puncture?.nearest?.()?.d; // closer Puncture bench wins F (run 129)
      return (td != null && td < d) || (bd != null && bd < d) || (td2 != null && td2 < d) || (cb2 != null && cb2 < d) || (pp2 != null && pp2 < d) ? null : { d, phase: phase() };
    } finally { nearestBusy = false; }
  }

  const wirePanel = () => {
    const panel = globalThis.document?.querySelector?.('.gp-panel');
    if (panel) panel.onclick = e => { const a = e.target.closest('button')?.dataset.act; if (a) act(a); };
  };

  function open() {
    syncTimeline();
    const s = S(), t = todayKey();
    const fed = s.lastFeed === t, watched = s.lastWatch === t;
    openPanel('parakeets', `
      <h3>The Parakeet Roost</h3>
      <p class="gp-sub">Mithu and her seventeen cousins · trust ${s.trust}/100 · ${phase()} hour</p>
      <p class="gp-note">${s.trust >= 60
        ? 'Mithu lands on the tray edge and looks at you like staff. The flock has voted: you are furniture now, the good kind.'
        : s.trust >= 25
          ? 'They circle lower than they used to. Mithu has started checking whether it is you before she shrieks.'
          : 'A green ribbon of noise over the tree, all shriek and tail. They are deciding about you.'}${fed ? ' Today\u2019s grain is already scattered.' : ''}${watched ? ' You have already watched today\u2019s hour quietly.' : ''}</p>
      <button data-act="pk-feed"><span>Scatter grain · ₹${GRAIN_COST}${fed ? ' (done today)' : ''}</span><small>1</small></button>
      <button data-act="pk-watch"><span>Watch quietly${watched ? ' (done today)' : ''}</span><small>2</small></button>
      <button data-act="pk-leave"><span>Just passing</span><small>Esc</small></button>`);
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

  // Refusals keep the panel open (broke feeders may still watch), so
  // the line itself throttles instead of spamming per press (run 99).
  function refuseSay(msg) { if (refuseCd > 0) return; refuseCd = 4; say(msg); }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true; // stale panel click on a new timeline
    const s = S(), t = todayKey();
    if (a === 'pk-leave') { cd = 6; closePanel(); return true; }
    if (a === 'pk-feed' || a === 'pk-watch') {
      const feed = a === 'pk-feed';
      if (feed ? s.lastFeed === t : s.lastWatch === t) {
        refuseSay(feed
          ? 'The tray is already scattered for today — Mithu runs a strict kitchen.'
          : 'You have already watched this hour quietly today. They remember; come back tomorrow.');
        return true;
      }
      if (worldMovedOn()) {
        say('The moment moved on — the flock keeps its distance this hour.');
        cd = 6; closePanel(); return true;
      }
      if (api.rewardsOff?.()) {
        refuseSay(feed
          ? 'The grain stays in your pocket. (Rewards paused — nothing scattered, nothing spent.)'
          : 'You watch, and it is lovely, and uncounted. (Rewards paused.)');
        return true;
      }
      if (feed && !api.spend?.(GRAIN_COST)) {
        refuseSay(`Grain is ₹${GRAIN_COST} and your pocket says no. Watching is free, and they like that too.`);
        return true;
      }
      if (feed) { s.lastFeed = t; s.feeds++; s.trust = clamp(s.trust + 6, 0, 100); }
      else { s.lastWatch = t; s.watches++; s.trust = clamp(s.trust + 3, 0, 100); }
      burstGoal = 1; // swoop, smoothed in update (run 99)
      api.gainXp(feed ? 5 : 3, feed ? 'grain for the parakeets' : 'the parakeet hour');
      const beside = museBeside();
      if (feed && beside) api.muse?.hearParakeets?.();
      sound?.blip?.('cash');
      say(feed
        ? beside
          ? 'You scatter the grain and the sky comes down green. Beside you, Muse laughs out loud — Mithu has that effect on residents.'
          : 'You scatter the grain and the sky comes down green, shrieking approval. Mithu first, obviously.'
        : 'You stand still and the ribbon of them pours over the tree, twice, three times. Some hours are just for watching.');
      cd = 6; save(); closePanel(); return true;
    }
    return false;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (api.panelKind !== 'parakeets') return;
    // Only labelled digits act; leave is Esc (run 99).
    if (e.code === 'Digit1') act('pk-feed');
    else if (e.code === 'Digit2') act('pk-watch');
  });

  api.onPanelClose?.(kind => { if (kind === 'parakeets') cd = Math.max(cd, 6); });

  function diaryHtml() {
    syncTimeline();
    const s = S();
    return `<p class="gp-note"><b>The Parakeet Roost</b> — Mithu and her cousins keep the green hours by the ${rr ? 'lawn' : 'library'}: dawn and dusk, never noon, never drizzle. Grain once a day, quiet watching once a day, trust across days. ${s.feeds || s.watches
      ? `${s.feeds} grain scattered, ${s.watches} hours watched, trust ${s.trust}/100${s.trust >= 60 ? ' — you are furniture now, the good kind' : ''}.`
      : 'You have not kept their hour yet. They are loud about waiting.'}</p>`;
  }

  return Object.assign(pk, {
    nearest, act, diaryHtml, phase,
    promptText() {
      const s = S(), t = todayKey();
      return s.lastFeed === t && s.lastWatch === t
        ? 'Parakeets — Mithu has had her grain and her audience'
        : `Parakeets — ${phase()} hour, Mithu is deciding about you`;
    },
    interact() { if (!nearest()) return false; return open(); },
    update(dt, mode) {
      syncTimeline();
      cd = Math.max(0, cd - dt);
      refuseCd = Math.max(0, refuseCd - dt);
      burstGoal = Math.max(0, burstGoal - dt * 0.4);
      burst += (burstGoal - burst) * Math.min(1, dt * 3);
      if (!at || !group) return;
      const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
      group.visible = d < 180;
      const awake = !!phase() && !drizzle() && !api.zombie?.active;
      // Trust is altitude: a known person gets a lower, closer flock.
      const trustK = 1 - (S().trust / 100) * 0.45;
      const t = player.time ?? 0;
      for (const b of birds) {
        b.visible = awake && d < 160;
        if (!b.visible) continue;
        const u = b.userData;
        // Angle accumulates: t*(1+burst) teleported the flock the
        // moment grain was scattered an hour into a session (run 99).
        u.ang += Math.min(dt, 0.1) * 0.35 * u.s * (1 + burst);
        const a = u.ang;
        const r = (u.r + Math.sin(t * 0.4 * u.s + u.p * 9) * 1.2) * trustK * (1 - burst * 0.35);
        const y = u.h * trustK + Math.sin(t * 1.3 * u.s + u.p * 20) * 0.5 - burst * 1.6;
        b.position.set(Math.sin(a) * r, Math.max(1.5, y), Math.cos(a) * r);
        b.rotation.y = a + Math.PI / 2;
        const flap = Math.sin(t * 18 * u.s + u.p * 30) * 0.85;
        u.wings[0].rotation.z = flap;
        u.wings[1].rotation.z = -flap;
      }
      // First sighting of the hour: the flock announces itself once.
      const key = `${todayKey()}:${phase()}`;
      if (mode === 'play' && awake && d < 18 && d > 7.5 &&
          seenKey !== key && !player.vehicle && !player.seat &&
          !player.swimming && !player.flying && !busy() && !dialogueBusy?.()) {
        seenKey = key;
        say(phase() === 'dawn'
          ? 'Over the roost tree, the parakeets pour out shrieking — Mithu first, dawn officially open.'
          : 'The parakeets come home in a green ribbon, arguing about the day. Mithu settles last.');
      }
    },
  });
}
