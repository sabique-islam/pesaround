import * as THREE from 'three';
import { roadClearance } from './world/placement.js';

// The Cobbler by the Gate (run 126, god mandate) — Basanna sits on
// his mat where the campus meets the road, awl in hand, a rack of
// healed shoes beside him, an umbrella against both sun and rain.
// He reads soles the way others read palms: where you walk, how
// late you run, which hostel stairs you take two at a time. A
// repair puts the spring back in your sprint; a polish puts the
// shine back in your day; the mat talk is free and worth more.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dayKeyOf = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const REPAIR_COST = 70;
export const POLISH_COST = 40;
const MAT_TALK = [
  'Basanna turns a shoe over and reads it like a palm. "Left heel worn," he says. "You turn corners fast and forgive slow. Both can be mended."',
  'A first-year brings sandals held together by hope and one staple. Basanna sighs the sigh of a man who has seen hope before. "Sit. Hope needs stitching."',
  'Someone asks if he can make the shoes look new. "New is easy," Basanna says. "Honest is harder. I will do honest, and it will shine like new anyway."',
  'He keeps a tin of nails sorted by size and a smaller tin sorted by story. "This one," he says, "came out of a placement-day shoe. It was nervous too."',
  'Rain comes and the umbrella opens over the mat like a small roof with opinions. Students queue under it anyway. "Shoes first," Basanna says. "Then weather."',
  'A senior wants the sole patched before a trek. Basanna tests the bend, frowns, adds a second row of stitches. "Mountains check homework," he says. "We will pass."',
  'Nobody talks for a while; just the awl, the thread, and the gate breathing students in and out. It is the calmest workshop on campus and it has no walls.',
  'Basanna measures a foot, then the other, and laughs. "One foot is a student," he says. "The other is already employed. They will meet in the middle."',
  'A customer haggles out of habit. Basanna does not look up. "The price is the price, beta. The advice is free and worth more. You are winning."',
  'He polishes a pair nobody claimed in a month and sets them on the rack facing the road. "Somebody will remember," he says. "Shoes wait better than people."',
];

export function sanitizeCobbler(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const n = v => clamp(Math.floor(+v || 0), 0, 99999);
  const day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
  return { repairs: n(r.repairs), polishes: n(r.polishes), talks: n(r.talks),
    lastRepair: day(r.lastRepair), lastPolish: day(r.lastPolish), lastTalk: day(r.lastTalk) };
}

export function createCobbler(deps) {
  const { scene, world, spatial, player, api, state, save, say, spend,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const todayKey = () => today?.() ?? dayKeyOf();
  const hour = () => getHour?.() ?? 11;
  const openHours = () => { const h = hour(); return h >= 8 && h < 19; };
  const S = () => {
    const st = (state.cobbler ??= sanitizeCobbler(null));
    const t = todayKey();
    for (const k of ['lastRepair', 'lastPolish', 'lastTalk'])
      if (st[k] > t) st[k] = t;
    return st;
  };
  const busyWorld = () => api.zombie?.active || api.missions?.active ||
    api.lunch?.active || api.dating?.active || api.cricket?.active || api.hoops?.active ||
    api.badminton?.active || api.tabletennis?.active || api.carrom?.active ||
    api.seminar?.active || api.academics?.studying || api.academics?.exam ||
    api.adda?.active || api.washroom?.active || api.kite?.active;
  const busy = () => api.panelOpen || busyWorld();
  const spentAll = () => { const s = S(), t = todayKey();
    return s.lastRepair === t && s.lastPolish === t && s.lastTalk === t; };
  const talkToday = () => {
    const t = todayKey();
    let h = 0; for (const c of t) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return MAT_TALK[h % MAT_TALK.length];
  };

  function clearSpot(cx, cz, rim = 3.2) {
    for (let r = 0; r <= 24; r += 2.4) {
      const steps = r === 0 ? 1 : 10;
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2 + r * 0.7;
        const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
        let neighbour = false;
        for (const k2 of ['tailor', 'barber', 'xerox', 'maggi', 'shaping', 'stars', 'bench', 'peacock', 'tale', 'shelf', 'garden',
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

  const home = place('Campus Entrance') ?? place('Plaza');
  const spot = home && clearSpot(home.x + 10, home.z + 8);
  const at = spot ? { ...spot, name: 'The Cobbler by the Gate' } : null;

  let group = null; const figures = []; let awl = null;
  const solidSpecs = []; let solidHandles = []; let fixtureHandles = null;
  if (at) {
    group = new THREE.Group(); group.name = 'cobbler-mat';
    // The mat, low bench, shoe rack, umbrella — fixtures of the gate.
    const mat = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.04, 2.4),
      new THREE.MeshLambertMaterial({ color: '#8a6a42' }));
    mat.position.set(0, 0.02, 0); group.add(mat);
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.12, 0.5),
      new THREE.MeshLambertMaterial({ color: '#6e5136' }));
    bench.position.set(0.2, 0.32, -0.75); bench.castShadow = true; group.add(bench);
    for (const lx of [-0.6, 1.0]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.32, 0.44),
        new THREE.MeshLambertMaterial({ color: '#5a4632' }));
      leg.position.set(lx, 0.16, -0.75); group.add(leg);
    }
    solidSpecs.push([0.2, -0.75, 0.95, 0.45, true]);
    // Rack of healed shoes, two shelves of pairs.
    const rack = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.06, 0.4),
      new THREE.MeshLambertMaterial({ color: '#5a4632' }));
    rack.position.set(-1.15, 0.55, 0.75); group.add(rack);
    const rackLow = rack.clone(); rackLow.position.y = 0.22; group.add(rackLow);
    for (const lx of [-1.85, -0.45]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.62, 0.36),
        new THREE.MeshLambertMaterial({ color: '#5a4632' }));
      post.position.set(lx, 0.31, 0.75); group.add(post);
    }
    solidSpecs.push([-1.15, 0.75, 0.85, 0.7, true]);
    const shoeCols = ['#3a2a20', '#1c1c1f', '#7a2433', '#2f3e5c', '#6b4a2a', '#e9e4da'];
    shoeCols.forEach((c, i) => {
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.11, 0.12),
        new THREE.MeshLambertMaterial({ color: c }));
      shoe.position.set(-1.7 + (i % 3) * 0.55, i < 3 ? 0.64 : 0.31, 0.75);
      shoe.rotation.y = (i % 2 ? 0.15 : -0.1); group.add(shoe);
    });
    // Umbrella against sun and rain alike.
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.5, 8),
      new THREE.MeshLambertMaterial({ color: '#4a3a28' }));
    pole.position.set(1.35, 1.25, 0.55); pole.rotation.z = 0.1; pole.castShadow = true; group.add(pole);
    solidSpecs.push([1.35, 0.55, 0.16, 2.5, true]);
    const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.7, 0.5, 10),
      new THREE.MeshLambertMaterial({ color: '#31556e' }));
    canopy.position.set(1.22, 2.45, 0.55); canopy.castShadow = true; group.add(canopy);
    // Polish tins, last, thread spools on the bench.
    ['#1c1c1f', '#6b4a2a', '#8a9096'].forEach((c, i) => {
      const tin = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.06, 10),
        new THREE.MeshLambertMaterial({ color: c }));
      // On the bench, inside its solid (run 127: third tin floated past the edge).
      tin.position.set(0.45 + i * 0.24, 0.41, -0.75); group.add(tin);
    });
    const last = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.13),
      new THREE.MeshLambertMaterial({ color: '#4a3a28' }));
    last.position.set(-0.35, 0.46, -0.75); group.add(last);
    const figure = (x, z, colour, face, seated = false) => {
      const g = new THREE.Group();
      const clothM = new THREE.MeshLambertMaterial({ color: colour });
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.23, 0.72, 8), clothM);
      torso.position.y = seated ? 0.95 : 1.02; torso.castShadow = true; g.add(torso);
      if (!seated) {
        const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.68, 8),
          new THREE.MeshLambertMaterial({ color: '#3a3f4a' }));
        legs.position.y = 0.34; g.add(legs);
      }
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8),
        new THREE.MeshLambertMaterial({ color: '#5f3b26' }));
      head.position.y = seated ? 1.5 : 1.58; g.add(head);
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.155, 10, 6, 0, Math.PI * 2, 0, 1.5),
        new THREE.MeshLambertMaterial({ color: '#c9c9c9' }));
      hair.position.y = (seated ? 1.5 : 1.58) + 0.03; g.add(hair);
      g.position.set(x, 0, z); g.rotation.y = face;
      group.add(g); return g;
    };
    const basanna = figure(0.15, -0.05, '#d8cfc0', 0.1, true);
    basanna.position.y = -0.55; basanna.userData.phase = 0; figures.push(basanna);
    solidSpecs.push([0.15, -0.05, 0.36, 1.1]);
    awl = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.03, 0.22, 6),
      new THREE.MeshLambertMaterial({ color: '#8a6a42' }));
    awl.position.set(0.42, 0.62, -0.35); awl.rotation.z = 0.7; group.add(awl);
    const customer = figure(1.05, 0.15, '#5d6b3a', -2.4);
    customer.userData.phase = 1.9; figures.push(customer);
    solidSpecs.push([1.05, 0.15, 0.34, 1.75]);
    const waiter = figure(-0.95, 0.1, '#6b3f73', 2.5);
    waiter.userData.phase = 3.4; figures.push(waiter);
    solidSpecs.push([-0.95, 0.1, 0.34, 1.75]);
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
  }
  S();

  let cd = 0, seenDay = '', refuseCd = 0, panelDay = '';
  let seenState = state.cobbler, swayT = Math.random() * 10;
  function syncTimeline() {
    if (state.cobbler === seenState) return false;
    seenState = state.cobbler;
    cd = 0; seenDay = ''; refuseCd = 0; panelDay = '';
    S();
    if (api.panelKind === 'cobbler') closePanel();
    return true;
  }
  const cb = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  let nearestBusy = false;
  function nearest() {
    if (!at || cd > 0 || !openHours() || busy() || spentAll() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.8 && Math.abs(at.y - player.pos.y) < 3)) return null;
    if (nearestBusy) return { d, kind: 'cobbler' };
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
        api.ghost?.nearest?.()?.d, api.shelf?.nearest?.()?.d,
        api.lost?.nearest?.()?.d, api.garden?.nearest?.()?.d,
        api.rangoli?.nearest?.()?.d, api.kite?.nearest?.()?.d,
        api.post?.nearest?.()?.d, api.shops?.nearest?.()?.dist,
        api.cricket?.nearest?.()?.dist, api.hoops?.nearest?.()?.dist,
        api.badminton?.nearest?.()?.dist, api.tabletennis?.nearest?.()?.dist,
        api.carrom?.nearest?.()?.dist,
        api.puncture?.nearest?.()?.d, // closer Puncture bench wins F (run 129)
        api.missions?.nearestGiver?.()?.dist];
      if (closer.some(c2 => c2 != null && c2 < d)) return null;
      return { d, kind: 'cobbler' };
    } finally { nearestBusy = false; }
  }

  const wirePanel = () => {
    const panel = globalThis.document?.querySelector?.('.gp-panel');
    if (panel) panel.onclick = e => { const a = e.target.closest('button')?.dataset.act; if (a) act(a); };
  };

  function open() {
    syncTimeline();
    const s = S(), t = todayKey();
    panelDay = t;
    openPanel('cobbler', `
      <h3>The Cobbler by the Gate</h3>
      <p class="gp-sub">Basanna's mat · soles healed ${s.repairs} · polishes ${s.polishes} · mat talks ${s.talks}</p>
      <p class="gp-note">An umbrella, a rack of healed shoes, and Basanna reading your soles like palms. He opens at eight and folds the mat at seven — "even leather rests, beta." Your legs feel ${Math.round(player.stamina ?? 100)}% fresh.</p>
      <button data-act="cb-repair"><span>Heal the soles (₹${REPAIR_COST})${s.lastRepair === t ? ' — healed today' : ''}</span><small>1</small></button>
      <button data-act="cb-polish"><span>A proper polish (₹${POLISH_COST})${s.lastPolish === t ? ' — polished today' : ''}</span><small>2</small></button>
      <button data-act="cb-talk"><span>Sit a while, hear the mat talk${s.lastTalk === t ? ' — heard today' : ''}</span><small>3</small></button>
      <button data-act="cb-leave-panel"><span>Leave the awl to its queue</span><small>Esc</small></button>`);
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
      say('The mat is rolled and the umbrella folded. Basanna keeps cobbler hours — come back tomorrow, after eight.');
      cd = 6; closePanel(); return false;
    }
    if (worldMovedOn()) {
      say('The awl went to the next sole — Basanna waves the thread at the queue.');
      cd = 6; closePanel(); return false;
    }
    if (api.rewardsOff?.()) {
      say('Basanna stitches the air beside your shoe, off the books. (Rewards paused — nothing marked; the mat keeps its own ledger.)');
      cd = 6; closePanel(); return false;
    }
    return true;
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true;
    if (api.panelKind !== 'cobbler') return false;
    const s = S(), t = todayKey();
    if (a === 'cb-leave-panel') { cd = 6; closePanel(); return true; }
    const kind = a === 'cb-repair' ? 'repair' : a === 'cb-polish' ? 'polish'
      : a === 'cb-talk' ? 'talk' : null;
    if (!kind) return false;
    if (!guard()) return true;
    const lastKey = kind === 'repair' ? 'lastRepair' : kind === 'polish' ? 'lastPolish' : 'lastTalk';
    if (s[lastKey] === t) {
      refuseSay(kind === 'repair' ? 'One healing a day — Basanna pats the sole. "Let these stitches meet the road first. Tomorrow we argue again."'
        : kind === 'polish' ? 'One polish a day. More shine than that and the shoes start showing off.'
        : 'You have heard today\'s mat talk. The awl will have new news tomorrow; it always does.');
      return true;
    }
    // Nothing to heal / nothing to shine: refused uncharged, unmarked,
    // panel stays (the full-stomach pattern from the Maggi Point).
    if (kind === 'repair' && (player.stamina ?? 100) >= 99 && !player.exhausted) { // fresh legs refused whatever the energy (run 127)
      refuseSay('Basanna bends the sole, tests the spring, and hands it back. "These legs are already new, beta. Come when the road has argued with them."');
      return true;
    }
    if (kind === 'polish' && (+state.comfort || 0) >= 100) {
      refuseSay('Basanna looks at the shine, then at you. "Already glowing. Polish would be jealousy, not work."');
      return true;
    }
    const cost = kind === 'repair' ? REPAIR_COST : kind === 'polish' ? POLISH_COST : 0;
    if (cost && !(spend ?? api.spend)?.(cost)) {
      refuseSay(`That is ₹${cost} and your pockets are echoing. Basanna pretends not to hear and oils the awl. "Tomorrow," he says, "same mat."`);
      return true;
    }
    if (kind === 'repair') {
      s.repairs++; s.lastRepair = t;
      player.stamina = 100;
      player.exhausted = false; // the spring is back now, not after the regen delay (run 127)
      state.energy = clamp((+state.energy || 0) + 10, 0, 100);
      say('Awl, thread, wax, and a sole that believes in itself again. You stand and the spring is back in your sprint. Basanna nods like a doctor discharging a patient. "Run well. Land soft."');
      sound?.blip?.('cash');
    } else if (kind === 'polish') {
      s.polishes++; s.lastPolish = t;
      state.comfort = clamp((+state.comfort || 0) + 12, 0, 100);
      say('Brush, cloth, patience. The shoes come up shining like they remember being new, and some of the shine gets on you. Basanna buffs one last corner. "Now walk like it."');
      sound?.blip?.('cash');
    } else {
      s.talks++; s.lastTalk = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say(talkToday());
      sound?.blip?.('ok');
    }
    api.gainXp(kind === 'talk' ? 6 : 4, 'The Cobbler by the Gate');
    if (state.muse?.met) api.muse?.hearCobbler?.();
    cd = 6; save(); closePanel(); return true;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (api.panelKind === 'cobbler') {
      const a = ['cb-repair', 'cb-polish', 'cb-talk'][['Digit1', 'Digit2', 'Digit3'].indexOf(e.code)];
      if (a) act(a);
    }
  });

  api.onPanelClose?.(kind => {
    if (kind === 'cobbler') cd = Math.max(cd, 6);
  });

  function diaryHtml() {
    syncTimeline();
    const s = S();
    const now = api.zombie?.active
      ? 'The mat stays rolled while the outbreak lasts — even Basanna has limits.'
      : !openHours()
      ? `The mat is rolled till eight ${hour() < 8 ? 'today' : 'tomorrow'}.`
      : busyWorld()
      ? 'The awl is working, but your day is spoken for — finish what you are in the middle of first.'
      : spentAll() ? 'Soles, shine and mat talk done. Basanna would call that a complete gate education.'
      : 'It is open now — Basanna has already read your soles from across the path, kindly, if you go and sit.';
    return `<p class="gp-note"><b>The Cobbler by the Gate</b> — Basanna's mat where the campus meets the road: an umbrella, a rack of healed shoes, and the queue that hears everything second, eight till seven. Heal your soles for real sprint, take a polish, or hear the mat talk. Repairs ${s.repairs}, polishes ${s.polishes}, talks ${s.talks}. ${now}</p>`;
  }

  return Object.assign(cb, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = todayKey();
      if (spentAll()) return 'The Cobbler by the Gate — soles, shine and talk done; Basanna approves';
      const left = [s.lastRepair === t ? null : 'sole healing',
        s.lastPolish === t ? null : 'polish',
        s.lastTalk === t ? null : 'mat talk'].filter(Boolean);
      return `The Cobbler by the Gate — legs ${Math.round(player.stamina ?? 100)}% fresh; ${left.join(', ')} still on offer`;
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
      // Mat, bench, rack and umbrella are fixtures — they stay at
      // night; only Basanna, the queue and the awl keep hours.
      group.visible = d < 180;
      for (const f of figures) f.visible = awake;
      if (awl) awl.visible = awake;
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
        if (awl) awl.position.y = 0.62 + Math.abs(Math.sin(swayT * 3.2)) * 0.05;
      }
      if (api.panelKind === 'cobbler' && worldMovedOn()) {
        say('The awl went to the next sole — Basanna waves the thread at the queue.');
        cd = Math.max(cd, 6); closePanel();
      }
      if (mode !== 'play' || busy() || dialogueBusy?.() || !awake) return;
      const onFoot = !player.vehicle && !player.seat && !player.swimming && !player.flying;
      if (d <= 8 && onFoot) seenDay = todayKey(); // already found it
      if (d < 20 && d > 8 && seenDay !== todayKey() && onFoot &&
          Math.abs(at.y - player.pos.y) < 4 && !spentAll()) {
        seenDay = todayKey();
        say('An umbrella by the gate and a rack of healed shoes — the Cobbler by the Gate is open. Basanna has already read your soles, kindly.');
      }
    },
  });
}
