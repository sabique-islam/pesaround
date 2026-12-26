import * as THREE from 'three';
import { roadClearance } from './world/placement.js';

// Puncture Point (run 128, god mandate) — Salim the cycle doctor
// keeps his stall where the campus parks: a workbench, a stack of
// tyres, tubes hanging like sausages, and an ear for every squeak
// a wheel can make. Crashes used to be forever; now a bent machine
// rolled to his bench comes back straight — for honest money,
// scaled to how bent it is. Air and a true-up for the pull, and
// workshop talk while the spanner turns.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dayKeyOf = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const AIR_COST = 30;
export const repairCost = v => 50 + Math.round(250 * clamp(+v?.damage || 0, 0, 1));
const WORKSHOP_TALK = [
  'Salim spins the wheel and listens the way doctors listen to chests. "There," he says. "That squeak is not the cycle. That squeak is last week."',
  'A student asks if the puncture can wait till tomorrow. Salim holds the tube up to the light. "It already waited," he says. "That is how it got this honest."',
  'He keeps every removed nail in a jam jar by the bench. "Hosur Road sends me these," he says. "I send back students. Fair trade."',
  'Someone wants the cheapest tube. Salim shakes his head. "Cheap tube, expensive walk. I sell the other kind."',
  'The pump wheezes, the tyre firms, and a first-year rides off standing on the pedals like the road just got shorter. Salim does not look up. He heard it.',
  'A senior brings the same cycle for the third time this month. "We must stop meeting like this," Salim says, already reaching for the spanner. "Or start. Either is fine."',
  'Rain hammers the tin sheet and the whole stall smells of rubber and wet earth. "Best weather," Salim says. "Everyone slows down. Even the punctures."',
  'He trues a wheel spoke by spoke, plucking each one. "A wheel is a chord," he says. "Most people only hear it when it goes out of tune."',
  'A customer haggles over air. Salim points at the pump. "Air is free, beta. Knowing where it goes — that is the thirty rupees."',
  'At closing he lines the healed cycles facing the road, the way Basanna lines his shoes. "They wait better than people," he says, and locks the jam jar of nails like treasure.',
];

export function sanitizePuncture(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const n = v => clamp(Math.floor(+v || 0), 0, 99999);
  const day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
  return { repairs: n(r.repairs), airs: n(r.airs), talks: n(r.talks),
    lastAir: day(r.lastAir), lastTalk: day(r.lastTalk) };
}

export function createPuncture(deps) {
  const { scene, world, spatial, player, api, state, save, say, spend,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy, garage } = deps;
  const todayKey = () => today?.() ?? dayKeyOf();
  const hour = () => getHour?.() ?? 11;
  const openHours = () => { const h = hour(); return h >= 7 && h < 21; };
  const S = () => {
    const st = (state.puncture ??= sanitizePuncture(null));
    const t = todayKey();
    for (const k of ['lastAir', 'lastTalk'])
      if (st[k] > t) st[k] = t;
    return st;
  };
  const busyWorld = () => api.zombie?.active || api.missions?.active ||
    api.lunch?.active || api.dating?.active || api.cricket?.active || api.hoops?.active ||
    api.badminton?.active || api.tabletennis?.active || api.carrom?.active ||
    api.seminar?.active || api.academics?.studying || api.academics?.exam ||
    api.adda?.active || api.washroom?.active || api.kite?.active;
  const busy = () => api.panelOpen || busyWorld();
  // The machine Salim would work on: the most bent live vehicle
  // stopped within reach of the bench, never one being ridden or
  // still rolling past (run 129: a coasting wreck used to heal
  // mid-roll, and the nearest scratch beat the far write-off).
  const stopped = v => Math.hypot(v.vx || 0, v.vz || 0) < 0.6;
  const wreck = () => {
    if (!at) return null;
    let best = null;
    for (const v of garage?.live ?? []) {
      if (!v || v === player.vehicle || !(v.damage > 0.02) || !stopped(v)) continue;
      const d = Math.hypot(v.x - at.x, v.z - at.z);
      if (d < 16 && Math.abs((v.y ?? at.y) - at.y) < 4 &&
          (!best || v.damage > best.v.damage ||
           (v.damage === best.v.damage && d < best.d))) best = { v, d };
    }
    return best?.v ?? null;
  };
  const puller = () => {
    if (!at) return null;
    let best = null;
    for (const v of garage?.live ?? []) {
      if (!v || v === player.vehicle || !(Math.abs(v.damagePull || 0) > 0.01) || !stopped(v)) continue;
      const d = Math.hypot(v.x - at.x, v.z - at.z);
      if (d < 16 && Math.abs((v.y ?? at.y) - at.y) < 4 && (!best || d < best.d)) best = { v, d };
    }
    return best?.v ?? null;
  };
  // A bent/pulling machine still rolling through his hearing: the
  // refusal should say stop it, not pretend nothing is there.
  const rollingNear = bent => !!at && (garage?.live ?? []).some(v =>
    v && v !== player.vehicle && !stopped(v) &&
    (bent ? v.damage > 0.02 : Math.abs(v.damagePull || 0) > 0.01) &&
    Math.hypot(v.x - at.x, v.z - at.z) < 16 &&
    Math.abs((v.y ?? at.y) - at.y) < 4);
  // Spent in effect too (run 129): talk heard and nothing stopped
  // pulling means the panel can only refuse — yield F entirely.
  const spentAll = () => { const s = S(), t = todayKey();
    return s.lastTalk === t && (s.lastAir === t || !puller()) && !wreck(); };
  const talkToday = () => {
    const t = todayKey();
    let h = 0; for (const c of t) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return WORKSHOP_TALK[h % WORKSHOP_TALK.length];
  };

  function clearSpot(cx, cz, rim = 3.2) {
    for (let r = 0; r <= 24; r += 2.4) {
      const steps = r === 0 ? 1 : 10;
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2 + r * 0.7;
        const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
        let neighbour = false;
        for (const k2 of ['cobbler', 'tailor', 'barber', 'xerox', 'maggi', 'shaping', 'stars', 'bench', 'peacock', 'tale', 'shelf', 'garden',
          'ghost', 'fireflies', 'lost', 'rangoli', 'post', 'kite', 'parakeets',
          'wall', 'radio', 'grove', 'adda', 'street', 'lake']) {
          const o = api[k2]?.at;
          if (o && Math.hypot(o.x - x, o.z - z) < 9) { neighbour = true; break; }
        }
        const corner = api.muse?.corner;
        if (corner && Math.hypot(corner.x - x, corner.z - z) < 9) continue;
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

  const home = place('Parking Lot') ?? place('Plaza');
  const spot = home && clearSpot(home.x + 12, home.z + 10);
  const at = spot ? { ...spot, name: 'Puncture Point' } : null;

  let group = null; const figures = []; let spanner = null;
  const solidSpecs = []; let solidHandles = []; let fixtureHandles = null;
  if (at) {
    group = new THREE.Group(); group.name = 'puncture-stall';
    // The bench, tyre stack, pump and sign — fixtures of the parking edge.
    const bench = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.1, 0.7),
      new THREE.MeshLambertMaterial({ color: '#5a4632' }));
    bench.position.set(0, 0.85, -0.8); bench.castShadow = true; group.add(bench);
    for (const lx of [-1.0, 1.0]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.85, 0.6),
        new THREE.MeshLambertMaterial({ color: '#4a3a28' }));
      leg.position.set(lx, 0.42, -0.8); group.add(leg);
    }
    solidSpecs.push([0, -0.8, 1.15, 0.95, true]);
    // A healed cycle leans on the bench, wheel up on the stand.
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.035, 8, 20),
      new THREE.MeshLambertMaterial({ color: '#1c1c1f' }));
    wheel.position.set(-0.6, 1.25, -0.8); group.add(wheel);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.012, 6, 20),
      new THREE.MeshLambertMaterial({ color: '#c8ccd2' }));
    rim.position.copy(wheel.position); group.add(rim);
    // Tyre stack.
    for (let i = 0; i < 3; i++) {
      const tyre = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.11, 8, 18),
        new THREE.MeshLambertMaterial({ color: '#242428' }));
      tyre.rotation.x = Math.PI / 2;
      tyre.position.set(-1.5, 0.14 + i * 0.23, 0.55); tyre.castShadow = true; group.add(tyre);
    }
    solidSpecs.push([-1.5, 0.55, 0.5, 0.75, true]);
    // Tubes hanging from a rail, pump beside them.
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.6, 8),
      new THREE.MeshLambertMaterial({ color: '#4a3a28' }));
    rail.rotation.z = Math.PI / 2; rail.position.set(1.35, 1.9, 0.5); group.add(rail);
    for (const px of [0.65, 2.05]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.9, 8),
        new THREE.MeshLambertMaterial({ color: '#4a3a28' }));
      post.position.set(px, 0.95, 0.5); post.castShadow = true; group.add(post);
      solidSpecs.push([px, 0.5, 0.14, 1.9, true]);
    }
    for (let i = 0; i < 3; i++) {
      const tube = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.035, 8, 18),
        new THREE.MeshLambertMaterial({ color: '#2c2c30' }));
      tube.position.set(0.95 + i * 0.42, 1.58, 0.5); group.add(tube);
    }
    const pump = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.85, 8),
      new THREE.MeshLambertMaterial({ color: '#a83232' }));
    pump.position.set(1.35, 0.43, -0.15); pump.castShadow = true; group.add(pump);
    solidSpecs.push([1.35, -0.15, 0.16, 0.9, true]);
    // Sign board on its pole.
    const signPole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.6, 8),
      new THREE.MeshLambertMaterial({ color: '#4a3a28' }));
    signPole.position.set(-1.9, 1.3, -0.9); signPole.castShadow = true; group.add(signPole);
    solidSpecs.push([-1.9, -0.9, 0.15, 2.6, true]);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.55, 0.06),
      new THREE.MeshLambertMaterial({ color: '#e8b13a' }));
    sign.position.set(-1.9, 2.35, -0.9); sign.rotation.y = 0.4; group.add(sign);
    // Jam jar of nails on the bench.
    const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.16, 10),
      new THREE.MeshLambertMaterial({ color: '#b8c4c8' }));
    jar.position.set(0.75, 0.98, -0.8); group.add(jar);
    const figure = (x, z, colour, face) => {
      const g = new THREE.Group();
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.23, 0.72, 8),
        new THREE.MeshLambertMaterial({ color: colour }));
      torso.position.y = 1.02; torso.castShadow = true; g.add(torso);
      const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.68, 8),
        new THREE.MeshLambertMaterial({ color: '#33383f' }));
      legs.position.y = 0.34; g.add(legs);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8),
        new THREE.MeshLambertMaterial({ color: '#6b4630' }));
      head.position.y = 1.58; g.add(head);
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.155, 10, 6, 0, Math.PI * 2, 0, 1.5),
        new THREE.MeshLambertMaterial({ color: '#1c1c1f' }));
      hair.position.y = 1.61; g.add(hair);
      g.position.set(x, 0, z); g.rotation.y = face;
      group.add(g); return g;
    };
    const salim = figure(0.1, -0.05, '#31556e', 0.2);
    salim.userData.phase = 0; figures.push(salim);
    solidSpecs.push([0.1, -0.05, 0.36, 1.75]);
    spanner = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.3, 0.03),
      new THREE.MeshLambertMaterial({ color: '#c8ccd2' }));
    spanner.position.set(0.38, 1.05, -0.3); spanner.rotation.z = 0.8; group.add(spanner);
    const customer = figure(1.0, 0.35, '#7a2433', -2.2);
    customer.userData.phase = 2.1; figures.push(customer);
    solidSpecs.push([1.0, 0.35, 0.34, 1.75]);
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
  }
  S();

  let cd = 0, seenDay = '', refuseCd = 0, panelDay = '';
  let seenState = state.puncture, swayT = Math.random() * 10;
  function syncTimeline() {
    if (state.puncture === seenState) return false;
    seenState = state.puncture;
    cd = 0; seenDay = ''; refuseCd = 0; panelDay = '';
    S();
    if (api.panelKind === 'puncture') closePanel();
    return true;
  }
  const pp = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  let nearestBusy = false;
  function nearest() {
    if (!at || cd > 0 || !openHours() || busy() || spentAll() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.8 && Math.abs(at.y - player.pos.y) < 3)) return null;
    if (nearestBusy) return { d, kind: 'puncture' };
    nearestBusy = true;
    try {
      const closer = [api.critters?.nearest?.()?.d, api.street?.nearest?.()?.d,
        api.animals?.nearest?.()?.d, api.social?.nearestStudent?.()?.dist,
        api.adda?.nearest?.()?.d, api.grove?.nearest?.()?.d,
        api.wall?.nearest?.()?.d, api.radio?.nearest?.()?.d,
        api.lake?.nearest?.('watcher')?.d, api.peacock?.nearest?.()?.d,
        api.bench?.nearest?.()?.d, api.shaping?.nearest?.()?.d,
        api.stars?.nearest?.()?.d, api.fireflies?.nearest?.()?.d,
        api.parakeets?.nearest?.()?.d, api.tale?.nearest?.()?.d,
        api.maggi?.nearest?.()?.d, api.xerox?.nearest?.()?.d,
        api.barber?.nearest?.()?.d, api.tailor?.nearest?.()?.d,
        api.cobbler?.nearest?.()?.d,
        api.ghost?.nearest?.()?.d, api.shelf?.nearest?.()?.d,
        api.lost?.nearest?.()?.d, api.garden?.nearest?.()?.d,
        api.rangoli?.nearest?.()?.d, api.kite?.nearest?.()?.d,
        api.post?.nearest?.()?.d, api.shops?.nearest?.()?.dist,
        api.cricket?.nearest?.()?.dist, api.hoops?.nearest?.()?.dist,
        api.badminton?.nearest?.()?.dist, api.tabletennis?.nearest?.()?.dist,
        api.carrom?.nearest?.()?.dist,
        api.missions?.nearestGiver?.()?.dist];
      if (closer.some(c2 => c2 != null && c2 < d)) return null;
      return { d, kind: 'puncture' };
    } finally { nearestBusy = false; }
  }

  const wirePanel = () => {
    const panel = globalThis.document?.querySelector?.('.gp-panel');
    if (panel) panel.onclick = e => { const a = e.target.closest('button')?.dataset.act; if (a) act(a); };
  };

  function open() {
    syncTimeline();
    const s = S(), t = todayKey(), w = wreck();
    panelDay = t;
    openPanel('puncture', `
      <h3>Puncture Point</h3>
      <p class="gp-sub">Salim's bench · machines healed ${s.repairs} · air &amp; true-ups ${s.airs} · workshop talks ${s.talks}</p>
      <p class="gp-note">A stack of tyres, tubes on a rail, and a jam jar of nails Hosur Road sent him. Salim opens at seven and locks the jar at nine — "even rubber rests, beta." ${w ? `Your ${w.m?.name ?? 'machine'} is ${Math.round(w.damage * 100)}% bent; he has already heard it squeak.` : 'Roll a bent machine to the bench and he will straighten it, priced by how bent it is.'}</p>
      <button data-act="pp-repair"><span>${w ? `Heal the ${w.m?.name ?? 'machine'} (₹${repairCost(w)})` : 'Heal a bent machine — none rolled up yet'}</span><small>1</small></button>
      <button data-act="pp-air"><span>Air &amp; true the pull (₹${AIR_COST})${s.lastAir === t ? ' — done today' : ''}</span><small>2</small></button>
      <button data-act="pp-talk"><span>Lean on the bench, hear the workshop talk${s.lastTalk === t ? ' — heard today' : ''}</span><small>3</small></button>
      <button data-act="pp-leave-panel"><span>Leave the spanner to its queue</span><small>Esc</small></button>`);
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
    if (panelDay && panelDay !== todayKey()) {
      say('The bench is covered and the nail jar locked. Salim keeps workshop hours — come back tomorrow, after seven.');
      cd = 6; closePanel(); return false;
    }
    if (worldMovedOn()) {
      say('The spanner went to the next wheel — Salim waves the pump at the queue.');
      cd = 6; closePanel(); return false;
    }
    if (api.rewardsOff?.()) {
      say('Salim trues the air beside your wheel, off the books. (Rewards paused — nothing marked; the bench keeps its own ledger.)');
      cd = 6; closePanel(); return false;
    }
    return true;
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true;
    if (api.panelKind !== 'puncture') return false;
    const s = S(), t = todayKey();
    if (a === 'pp-leave-panel') { cd = 6; closePanel(); return true; }
    const kind = a === 'pp-repair' ? 'repair' : a === 'pp-air' ? 'air'
      : a === 'pp-talk' ? 'talk' : null;
    if (!kind) return false;
    if (!guard()) return true;
    // Air and talk are once a day; a repair is priced work and can
    // be bought again the moment you bend something else.
    if (kind !== 'repair' && s[kind === 'air' ? 'lastAir' : 'lastTalk'] === t) {
      refuseSay(kind === 'air' ? 'One true-up a day — Salim plucks a spoke. "It is in tune. Ride it, then we argue again tomorrow."'
        : 'You have heard today\'s workshop talk. The spanner will have new news tomorrow; it always does.');
      return true;
    }
    const w = kind === 'repair' ? wreck() : kind === 'air' ? puller() : null;
    if (kind === 'repair' && !w) {
      refuseSay(rollingNear(true)
        ? 'Salim lifts the spanner and waits. "Stop her first, beta. I heal machines, not weather."'
        : 'Salim looks at the empty bench space, then at you. "Bring me the bent one, beta — roll it right here where I can hear it."');
      return true;
    }
    if (kind === 'air' && !w) {
      refuseSay(rollingNear(false)
        ? 'Salim holds the pump up like a flag. "Stop her first, beta — air will not chase a rolling wheel."'
        : 'Salim spins an imaginary wheel. "Nothing here pulls, beta. Air is free; knowing where it goes is thirty rupees — and today it goes nowhere."');
      return true;
    }
    const cost = kind === 'repair' ? repairCost(w) : kind === 'air' ? AIR_COST : 0;
    if (cost && !(spend ?? api.spend)?.(cost)) {
      refuseSay(`That is ₹${cost} and your pockets are echoing. Salim pretends not to hear and oils the chain. "Tomorrow," he says, "same bench."`);
      return true;
    }
    if (kind === 'repair') {
      s.repairs++;
      const name = w.m?.name ?? 'machine';
      w.repair();
      say(`Spanner, spokes, patience, and a ${name} that believes in straight lines again. Salim spins the wheel once, listening. "Healed. Ride well. Land soft — Basanna says that too, we compare notes."`);
      sound?.blip?.('cash');
    } else if (kind === 'air') {
      s.airs++; s.lastAir = t;
      w.damagePull = 0;
      state.comfort = clamp((+state.comfort || 0) + 6, 0, 100);
      say('Pump, gauge, a quarter-turn here and there. The pull is gone and the road stops arguing with the handlebar. Salim plucks a spoke like a string. "In tune."');
      sound?.blip?.('cash');
    } else {
      s.talks++; s.lastTalk = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say(talkToday());
      sound?.blip?.('ok');
    }
    api.gainXp(kind === 'talk' ? 6 : 4, 'Puncture Point');
    if (state.muse?.met) api.muse?.hearPuncture?.();
    cd = 6; save(); closePanel(); return true;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (api.panelKind === 'puncture') {
      const a = ['pp-repair', 'pp-air', 'pp-talk'][['Digit1', 'Digit2', 'Digit3'].indexOf(e.code)];
      if (a) act(a);
    }
  });

  api.onPanelClose?.(kind => {
    if (kind === 'puncture') cd = Math.max(cd, 6);
  });

  function diaryHtml() {
    syncTimeline();
    const s = S(), w = wreck();
    const now = api.zombie?.active
      ? 'The bench stays covered while the outbreak lasts — even Salim has limits.'
      : !openHours()
      ? `The bench is covered till seven ${hour() < 7 ? 'today' : 'tomorrow'}.`
      : busyWorld()
      ? 'The spanner is turning, but your day is spoken for — finish what you are in the middle of first.'
      : w ? `Your ${w.m?.name ?? 'machine'} sits ${Math.round(w.damage * 100)}% bent within his hearing — ₹${repairCost(w)} and it rolls straight.`
      : spentAll() ? 'Nothing bent, nothing pulling, and today\'s talk already heard. Salim would call that a complete parking education.'
      : 'It is open now — roll anything bent to the bench and he will price it by the squeak.';
    return `<p class="gp-note"><b>Puncture Point</b> — Salim's bench where the campus parks: a tyre stack, tubes on a rail, and the jam jar of nails, seven till nine. Heal a bent machine for honest money, true the pull, or hear the workshop talk. Repairs ${s.repairs}, air &amp; true-ups ${s.airs}, talks ${s.talks}. ${now}</p>`;
  }

  return Object.assign(pp, {
    nearest, act, diaryHtml, wreck,
    promptText() {
      const s = S(), t = todayKey(), w = wreck();
      if (w) return `Puncture Point — Salim can heal the ${w.m?.name ?? 'machine'} (${Math.round(w.damage * 100)}% bent) for ₹${repairCost(w)}`;
      if (spentAll()) return 'Puncture Point — nothing bent, nothing pulling, talk heard; Salim approves';
      const left = [s.lastAir === t ? null : 'air & true-up',
        s.lastTalk === t ? null : 'workshop talk'].filter(Boolean);
      return `Puncture Point — roll a bent machine up; ${left.join(', ')} still on offer`;
    },
    interact() { if (!nearest()) return false;
      seenDay = todayKey(); return open(); },
    update(dt, mode) {
      syncTimeline();
      cd = Math.max(0, cd - dt);
      refuseCd = Math.max(0, refuseCd - dt);
      if (!at || !group) return;
      const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
      const awake = openHours() && !api.zombie?.active;
      // Bench, tyres, rail, pump and sign are fixtures — they stay
      // at night; only Salim, the customer and the spanner keep hours.
      group.visible = d < 180;
      for (const f of figures) f.visible = awake;
      if (spanner) spanner.visible = awake;
      if (!fixtureHandles) fixtureHandles = solidSpecs.filter(sp => sp[4])
        .map(([sx, sz, r, top]) =>
          spatial.addSolid?.([at.x + sx, at.z + sz, r], at.y - 0.2, at.y + top));
      if (awake && !solidHandles.length)
        solidHandles = solidSpecs.filter(sp => !sp[4]).map(([sx, sz, r, top]) =>
          spatial.addSolid?.([at.x + sx, at.z + sz, r], at.y - 0.2, at.y + top));
      else if (!awake && solidHandles.length) {
        solidHandles.forEach(h => spatial.removeSolid?.(h));
        solidHandles = [];
      }
      swayT += dt;
      if (group.visible) {
        for (const f of figures)
          f.rotation.x = Math.sin(swayT * 0.7 + f.userData.phase) * 0.03;
        if (spanner) spanner.rotation.z = 0.8 + Math.sin(swayT * 3.4) * 0.25;
      }
      if (api.panelKind === 'puncture' && worldMovedOn()) {
        say('The spanner went to the next wheel — Salim waves the pump at the queue.');
        cd = Math.max(cd, 6); closePanel();
      }
      if (mode !== 'play' || busy() || dialogueBusy?.() || !awake) return;
      const onFoot = !player.vehicle && !player.seat && !player.swimming && !player.flying;
      if (d <= 8 && onFoot) seenDay = todayKey(); // already found it
      if (d < 20 && d > 8 && seenDay !== todayKey() && onFoot &&
          Math.abs(at.y - player.pos.y) < 4 && !spentAll()) {
        seenDay = todayKey();
        say('A tyre stack and tubes on a rail by the parking — Puncture Point is open. Salim has already heard your wheels, kindly.');
      }
    },
  });
}
