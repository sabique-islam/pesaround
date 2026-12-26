import * as THREE from 'three';
import { roadClearance } from './world/placement.js';

// The 2 a.m. Maggi Point (run 118, god mandate) — when the Story Hour
// lanterns go out, Muse wheels a little night stall to the hostel
// wall: a burner, a dented kettle, three plastic stools, and whoever
// is still awake pretending they are not. Order a bowl, take a kadak
// chai, or sit and hear what the night owls are saying tonight. The
// campus at 2 a.m. is a different country; this is its embassy.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dayKeyOf = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const BOWL_COST = 40;
export const CHAI_COST = 20;
const VIGNETTES = [
  'Two final-years are debugging a placement aptitude test like it owes them money. "The trick," one says, "is to look employable at 2 a.m." Nobody here does. The maggi does not judge.',
  'A first-year is on the phone with home, whispering so the corridor will not hear: "Yes, amma, I ate." She looks at her empty bowl. Technically true. The stall keeps her secret.',
  'Someone is teaching someone else the guitar chords to a song neither of them can sing. The kettle keeps time. It is, briefly, the best band on campus.',
  'The night guard does his round, slows at the steam, and accepts a chai with the gravity of a man signing a treaty. "Hostel quiet tonight," he says. "Keep it that way." He means the opposite and everyone knows.',
  'Three friends are planning a sunrise trek they will absolutely sleep through. The plan is beautiful. The alarm is set. The maggi is the only part of the plan that will happen.',
  'A girl is re-reading the same page of notes for the ninth time. Muse slides her the good stool without a word. Some kindnesses are furniture.',
  'Two roommates are having the great fan-speed war, round forty. The stall is neutral territory; the treaty is signed in steam and broken by dawn, as is tradition.',
  'Someone has brought a birthday cake at 2 a.m. because midnight was "too mainstream". The candles are lit off the burner. The whole stall sings, badly, on purpose.',
  'A senior is explaining the entire syllabus in maggi metaphors. "Masala is the marks distribution," he says. It makes a terrible amount of sense.',
  'Nobody is talking. Four people, four bowls, one kettle ticking as it cools. It is the most companionable silence on campus and it costs forty rupees.',
];
const OWL_COLOURS = ['#2e6fc9', '#c94f2e', '#3f9e57'];

export function sanitizeMaggi(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const n = v => clamp(Math.floor(+v || 0), 0, 99999);
  const day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
  return { bowls: n(r.bowls), chais: n(r.chais), listens: n(r.listens),
    lastBowl: day(r.lastBowl), lastChai: day(r.lastChai), lastListen: day(r.lastListen) };
}

export function createMaggi(deps) {
  const { scene, world, spatial, player, api, state, save, say, spend,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const rr = api.campus === 'rr';
  const todayKey = () => today?.() ?? dayKeyOf();
  const hour = () => getHour?.() ?? 23.5;
  const openHours = () => { const h = hour(); return h >= 21.5 || h < 2.5; };
  // A night belongs to its evening: 23:00 and 01:00 are one sitting.
  const nightKey = () => {
    const t = todayKey();
    if (hour() >= 12) return t;
    const d = new Date(`${t}T12:00:00`); d.setDate(d.getDate() - 1);
    return dayKeyOf(d);
  };
  const S = () => {
    const st = (state.maggi ??= sanitizeMaggi(null));
    // In the small hours tonight's stamp is yesterday's date, so a
    // stamp dated today is from a night that has not happened yet:
    // clamp to the night, not the calendar day, or it grants a
    // second bowl tonight and overwrites the stamp (run 119).
    const t = hour() < 2.5 ? nightKey() : todayKey();
    for (const k of ['lastBowl', 'lastChai', 'lastListen'])
      if (st[k] > t) st[k] = t;
    return st;
  };
  const busyWorld = () => api.zombie?.active || api.missions?.active ||
    api.lunch?.active || api.dating?.active || api.cricket?.active || api.hoops?.active ||
    api.badminton?.active || api.tabletennis?.active || api.carrom?.active ||
    api.seminar?.active || api.academics?.studying || api.academics?.exam ||
    api.adda?.active || api.washroom?.active || api.kite?.active;
  const busy = () => api.panelOpen || busyWorld();
  const spentAll = () => { const s = S(), t = nightKey();
    return s.lastBowl === t && s.lastChai === t && s.lastListen === t; };
  const vignetteTonight = () => {
    const t = nightKey();
    let h = 0; for (const c of t) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return VIGNETTES[h % VIGNETTES.length];
  };

  function clearSpot(cx, cz, rim = 3.2) {
    for (let r = 0; r <= 24; r += 2.4) {
      const steps = r === 0 ? 1 : 10;
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2 + r * 0.7;
        const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
        let neighbour = false;
        for (const k2 of ['shaping', 'stars', 'bench', 'peacock', 'tale', 'shelf', 'garden',
          'barber', 'tailor', 'cobbler', 'ghost', 'fireflies', 'lost', 'rangoli', 'post', 'wall', 'radio', 'grove', 'adda', 'street', 'lake']) {
          const o = api[k2]?.at;
          if (o && Math.hypot(o.x - x, o.z - z) < 9) { neighbour = true; break; }
        }
        if (neighbour) continue;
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

  const home = (rr ? place('PES Boys Hostel') : place('Boys Hostel')) ??
    place('Boys Hostel') ?? place('Plaza');
  const spot = home && clearSpot(home.x + (rr ? 16 : 14), home.z + (rr ? 12 : 10));
  const at = spot ? { ...spot, name: 'The 2 a.m. Maggi Point' } : null;

  let group = null; const owls = []; let bulb = null; let steam = null;
  const solidSpecs = []; let solidHandles = [];
  if (at) {
    group = new THREE.Group(); group.name = 'maggi-point';
    // The cart: counter, awning on four poles, burner and kettle.
    const cart = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.0, 0.9),
      new THREE.MeshLambertMaterial({ color: '#7a4a2e' }));
    cart.position.y = 0.5; cart.castShadow = true; group.add(cart);
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.07, 1.05),
      new THREE.MeshLambertMaterial({ color: '#c8b490' }));
    top.position.y = 1.04; group.add(top);
    solidSpecs.push([0, 0, 1.15, 1.1]);
    const awning = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.05, 1.7),
      new THREE.MeshLambertMaterial({ color: '#b83a2e' }));
    awning.position.y = 2.25; awning.rotation.z = 0.06; awning.castShadow = true; group.add(awning);
    for (const [px, pz] of [[-1.3, -0.75], [1.3, -0.75], [-1.3, 0.75], [1.3, 0.75]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.25, 6),
        new THREE.MeshLambertMaterial({ color: '#4a3626' }));
      pole.position.set(px, 1.12, pz); group.add(pole);
      solidSpecs.push([px, pz, 0.14, 2.25]);
    }
    const kettle = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.3, 10),
      new THREE.MeshLambertMaterial({ color: '#9aa0a4' }));
    kettle.position.set(-0.6, 1.23, 0); group.add(kettle);
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.2, 10),
      new THREE.MeshLambertMaterial({ color: '#6e7276' }));
    pot.position.set(0.35, 1.18, 0); group.add(pot);
    const noodles = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.03, 10),
      new THREE.MeshLambertMaterial({ color: '#e8c85c', emissive: '#7a5c14', emissiveIntensity: 0.35 }));
    noodles.position.set(0.35, 1.29, 0); group.add(noodles);
    // Steam over the pot — the sign that the point is open.
    steam = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6),
      new THREE.MeshLambertMaterial({ color: '#f2ede2', transparent: true, opacity: 0.35 }));
    steam.position.set(0.35, 1.65, 0); group.add(steam);
    // One warm bulb under the awning.
    bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8),
      new THREE.MeshLambertMaterial({ color: '#ffd9a0', emissive: '#ffb347', emissiveIntensity: 1.1 }));
    bulb.position.set(0, 2.05, 0); group.add(bulb);
    // Three stools, three night owls who were definitely going to sleep.
    for (let i = 0; i < 3; i++) {
      const sx = -0.9 + i * 0.9, sz = 1.35;
      const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.45, 9),
        new THREE.MeshLambertMaterial({ color: OWL_COLOURS[i] }));
      stool.position.set(sx, 0.22, sz); stool.castShadow = true; group.add(stool);
      const owl = new THREE.Group();
      const cloth = new THREE.MeshLambertMaterial({ color: OWL_COLOURS[i] });
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.55, 8), cloth);
      torso.position.y = 0.78; torso.castShadow = true; owl.add(torso);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8),
        new THREE.MeshLambertMaterial({ color: '#a06a44' }));
      head.position.y = 1.22; owl.add(head);
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.155, 10, 6, 0, Math.PI * 2, 0, 1.5),
        new THREE.MeshLambertMaterial({ color: '#1c140e' }));
      hair.position.y = 1.25; owl.add(hair);
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.09, 0.08, 9),
        new THREE.MeshLambertMaterial({ color: '#e8e2d4' }));
      bowl.position.set(0, 0.92, -0.3); owl.add(bowl);
      solidSpecs.push([sx, sz, 0.34, 1.35]);
      owl.position.set(sx, 0, sz);
      owl.rotation.y = Math.PI; // facing the counter
      owl.userData.phase = i * 2.3;
      group.add(owl); owls.push(owl);
    }
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
  }
  S();

  let cd = 0, seenNight = '', refuseCd = 0, panelNight = '';
  let seenState = state.maggi, swayT = Math.random() * 10;
  function syncTimeline() {
    if (state.maggi === seenState) return false;
    seenState = state.maggi;
    cd = 0; seenNight = ''; refuseCd = 0; panelNight = '';
    S();
    if (api.panelKind === 'maggi') closePanel();
    return true;
  }
  const mg = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  let nearestBusy = false;
  function nearest() {
    if (!at || cd > 0 || !openHours() || busy() || spentAll() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.8 && Math.abs(at.y - player.pos.y) < 3)) return null;
    if (nearestBusy) return { d, kind: 'maggi' };
    nearestBusy = true;
    try {
      const closer = [api.critters?.nearest?.()?.d, api.street?.nearest?.()?.d,
        api.animals?.nearest?.()?.d, api.social?.nearestStudent?.()?.dist,
        api.adda?.nearest?.()?.d, api.grove?.nearest?.()?.d,
        api.wall?.nearest?.()?.d, api.radio?.nearest?.()?.d,
        api.lake?.nearest?.('watcher')?.d, api.peacock?.nearest?.()?.d,
        api.bench?.nearest?.()?.d, api.shaping?.nearest?.()?.d,
        api.stars?.nearest?.()?.d, api.fireflies?.nearest?.()?.d,
        api.parakeets?.nearest?.()?.d, api.tale?.nearest?.()?.d, api.barber?.nearest?.()?.d, api.tailor?.nearest?.()?.d, api.cobbler?.nearest?.()?.d,
        api.ghost?.nearest?.()?.d, api.shelf?.nearest?.()?.d,
        api.lost?.nearest?.()?.d, api.garden?.nearest?.()?.d,
        api.rangoli?.nearest?.()?.d, api.kite?.nearest?.()?.d, api.xerox?.nearest?.()?.d,
        api.post?.nearest?.()?.d, api.shops?.nearest?.()?.dist,
        api.cricket?.nearest?.()?.dist, api.hoops?.nearest?.()?.dist,
        api.badminton?.nearest?.()?.dist, api.tabletennis?.nearest?.()?.dist,
        api.carrom?.nearest?.()?.dist,
        api.puncture?.nearest?.()?.d, // closer Puncture bench wins F (run 129)
        api.missions?.nearestGiver?.()?.dist];
      if (closer.some(c2 => c2 != null && c2 < d)) return null;
      return { d, kind: 'maggi' };
    } finally { nearestBusy = false; }
  }

  const wirePanel = () => {
    const panel = globalThis.document?.querySelector?.('.gp-panel');
    if (panel) panel.onclick = e => { const a = e.target.closest('button')?.dataset.act; if (a) act(a); };
  };

  function open() {
    syncTimeline();
    const s = S(), t = nightKey();
    panelNight = t;
    openPanel('maggi', `
      <h3>The 2 a.m. Maggi Point</h3>
      <p class="gp-sub">Muse's night stall by the hostel · bowls ${s.bowls} · chais ${s.chais} · nights sat ${s.listens}</p>
      <p class="gp-note">One bulb, one kettle, three owls who were definitely going to sleep. Muse keeps the point from half nine till half two — the awning shrugs at drizzle.</p>
      <button data-act="mg-bowl"><span>A bowl of maggi (₹${BOWL_COST})${s.lastBowl === t ? ' — had yours tonight' : ''}</span><small>1</small></button>
      <button data-act="mg-chai"><span>Kadak chai (₹${CHAI_COST})${s.lastChai === t ? ' — had yours tonight' : ''}</span><small>2</small></button>
      <button data-act="mg-listen"><span>Sit a while, hear the night${s.lastListen === t ? ' — sat tonight' : ''}</span><small>3</small></button>
      <button data-act="mg-leave-panel"><span>Leave them to the steam</span><small>Esc</small></button>`);
    wirePanel();
    return true;
  }

  function worldMovedOn() {
    const far = !at || Math.hypot(at.x - player.pos.x, at.z - player.pos.z) > 7 ||
      Math.abs(at.y - player.pos.y) > 3.5;
    return busyWorld() || far || !openHours() ||
      player.vehicle || player.flying || player.seat || player.swimming;
  }

  function refuseSay(msg) { if (refuseCd > 0) return; refuseCd = 4; say(msg); }

  function guard() {
    if (panelNight && panelNight !== nightKey()) {
      say('The bulb is off and the stools are stacked. The Maggi Point keeps the night — come back tomorrow, after half nine.');
      cd = 6; closePanel(); return false;
    }
    if (worldMovedOn()) {
      say('The moment moved on — the point keeps the small hours, and so must you.');
      cd = 6; closePanel(); return false;
    }
    if (api.rewardsOff?.()) {
      say('Muse feeds you anyway, off the books. (Rewards paused — nothing marked; the kettle keeps its own ledger.)');
      cd = 6; closePanel(); return false;
    }
    return true;
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true;
    if (api.panelKind !== 'maggi') return false;
    const s = S(), t = nightKey();
    if (a === 'mg-leave-panel') { cd = 6; closePanel(); return true; }
    const kind = a === 'mg-bowl' ? 'bowl' : a === 'mg-chai' ? 'chai'
      : a === 'mg-listen' ? 'listen' : null;
    if (!kind) return false;
    if (!guard()) return true;
    const lastKey = kind === 'bowl' ? 'lastBowl' : kind === 'chai' ? 'lastChai' : 'lastListen';
    if (s[lastKey] === t) {
      refuseSay(kind === 'bowl' ? 'One bowl a night — house rule, written by Muse in steam. Your stomach sends its regards.'
        : kind === 'chai' ? 'You have had your chai tonight. The kettle is resting its case.'
        : 'You have sat with the night already. It will keep; so will you.');
      return true;
    }
    // Muse will not sell you the night's one bowl into a full
    // stomach: nothing charged, nothing marked (run 119).
    if (kind === 'bowl' && (+state.hunger || 0) >= 100) {
      refuseSay('You are full to the brim, maga. Muse keeps your bowl for a hungrier night — sit, have the chai, hear the owls.');
      return true;
    }
    if (kind === 'chai' && (+state.thirst || 0) >= 100 && (+state.energy || 0) >= 100) {
      refuseSay('Kadak on a full tank is just weather. Muse waves the kettle off — your chai keeps till tomorrow night.');
      return true;
    }
    const cost = kind === 'bowl' ? BOWL_COST : kind === 'chai' ? CHAI_COST : 0;
    if (cost && !(spend ?? api.spend)?.(cost)) {
      refuseSay(`That is ₹${cost} and your pockets are echoing. Muse pretends not to notice and tops up the kettle. Next time, she says.`);
      return true;
    }
    if (kind === 'bowl') {
      s.bowls++; s.lastBowl = t;
      state.hunger = clamp((+state.hunger || 0) + 38, 0, 100);
      say('Two minutes, as promised by every packet ever. Steam, masala, plastic stool, hostel wall at your back — the bowl is exactly as good as it needs to be, which is to say: perfect.');
      sound?.blip?.('cash');
    } else if (kind === 'chai') {
      s.chais++; s.lastChai = t;
      state.thirst = clamp((+state.thirst || 0) + 30, 0, 100);
      state.energy = clamp((+state.energy || 0) + 8, 0, 100);
      say('Kadak, no questions asked about sugar. It goes down like a small, warm argument for staying up one more hour.');
      sound?.blip?.('cash');
    } else {
      s.listens++; s.lastListen = t;
      state.comfort = clamp((+state.comfort || 0) + 10, 0, 100);
      say(vignetteTonight());
      sound?.blip?.('ok');
    }
    api.gainXp(kind === 'listen' ? 6 : 4, 'The 2 a.m. Maggi Point');
    if (state.muse?.met) api.muse?.hearMaggi?.();
    cd = 6; save(); closePanel(); return true;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (api.panelKind === 'maggi') {
      const a = ['mg-bowl', 'mg-chai', 'mg-listen'][['Digit1', 'Digit2', 'Digit3'].indexOf(e.code)];
      if (a) act(a);
    }
  });

  api.onPanelClose?.(kind => {
    if (kind === 'maggi') cd = Math.max(cd, 6);
  });

  function diaryHtml() {
    syncTimeline();
    const s = S();
    const now = api.zombie?.active
      ? 'No stall while the outbreak lasts — the bulb stays dark.'
      : !openHours()
      ? 'The cart is shuttered till half nine tonight.'
      : busyWorld()
      ? 'The kettle is on, but your night is spoken for — finish what you are in the middle of first.'
      : spentAll() ? 'You have bowled, chai\u2019d and sat tonight. The owls approve.'
      : 'It is open now — steam over the hostel wall, if you go and sit.';
    return `<p class="gp-note"><b>The 2 a.m. Maggi Point</b> — Muse's night stall by the ${rr ? 'hostel' : 'boys\u2019 hostel'}: one bulb, one kettle, three night owls, half nine till half two. A bowl, a kadak chai, or just sit and hear the night. Bowls ${s.bowls}, nights sat ${s.listens}. ${now}</p>`;
  }

  return Object.assign(mg, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = nightKey();
      if (spentAll()) return 'The Maggi Point — bowled, chai\u2019d and sat; the owls approve';
      if (s.lastBowl === t) return 'The Maggi Point — your bowl is done tonight; the night is still serving';
      return 'The 2 a.m. Maggi Point — steam, masala, night owls';
    },
    interact() { if (!nearest()) return false;
      seenNight = nightKey(); return open(); },
    update(dt, mode) {
      syncTimeline();
      cd = Math.max(0, cd - dt);
      refuseCd = Math.max(0, refuseCd - dt);
      if (!at || !group) return;
      const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
      const awake = openHours() && !api.zombie?.active;
      group.visible = d < 180 && awake;
      if (awake && !solidHandles.length)
        solidHandles = solidSpecs.map(([sx, sz, r, top]) =>
          spatial.addSolid?.([at.x + sx, at.z + sz, r], at.y - 0.2, at.y + top));
      else if (!awake && solidHandles.length) {
        solidHandles.forEach(h => spatial.removeSolid?.(h));
        solidHandles = [];
      }
      swayT += dt;
      if (group.visible) {
        for (const owl of owls)
          owl.rotation.x = Math.sin(swayT * 0.8 + owl.userData.phase) * 0.045;
        if (bulb) bulb.material.emissiveIntensity = 1.05 + Math.sin(swayT * 2.7) * 0.12;
        if (steam) {
          steam.position.y = 1.6 + Math.sin(swayT * 1.4) * 0.08;
          steam.material.opacity = 0.28 + Math.sin(swayT * 1.9) * 0.08;
        }
      }
      if (api.panelKind === 'maggi' && worldMovedOn()) {
        say('The moment moved on — the point keeps the small hours, and so must you.');
        cd = Math.max(cd, 6); closePanel();
      }
      if (mode !== 'play' || busy() || dialogueBusy?.() || !awake) return;
      const onFoot = !player.vehicle && !player.seat && !player.swimming && !player.flying;
      if (d <= 8 && onFoot) seenNight = nightKey(); // already found it
      if (d < 20 && d > 8 && seenNight !== nightKey() && onFoot &&
          Math.abs(at.y - player.pos.y) < 4 && !spentAll()) {
        seenNight = nightKey();
        say(`Steam and one warm bulb by the hostel wall — the 2 a.m. Maggi Point is open. Muse is keeping the kettle on. Go and sit.`);
      }
    },
  });
}
