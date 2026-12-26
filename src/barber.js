import * as THREE from 'three';
import { roadClearance } from './world/placement.js';

// The Barber under the Tree (run 122, god mandate) — every hostel
// has one: Raju, a chair, a mirror nailed to the trunk, a striped
// pole, and opinions about everybody's hair. Sit down and he will
// restyle you for real (short, long, tied — the campus sees it),
// work the exam-week knots out of your head, or just talk while
// the scissors keep time. The chair hears everything first.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dayKeyOf = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const CUT_COST = 80;
export const MASSAGE_COST = 60;
const STYLES = ['short', 'long', 'tied'];
const STYLE_SAY = {
  long: 'Raju combs it out, nods once, and lets it fall long — "Hostel winter look. Trust the process, maga." The mirror agrees. You walk out taller than the chair.',
  tied: 'Scissors, comb, one firm knot. Raju ties it up like he is signing a treaty. "Now the face does the talking." The waiting bench approves in chorus.',
  short: 'The clippers hum their old song and the crop lands clean and short. Raju brushes your shoulders like a tailor. "Placement season," he says. "You are ready before the companies are."',
};
const CHAIR_TALK = [
  'Raju is mid-story about a senior who asked for a "placement haircut" and got the job before the hair grew back. "It was not the hair," Raju says. "But it was not NOT the hair."',
  'The customer in the chair is asleep. Raju cuts around the dreams carefully. "He has an exam tomorrow. The hair will sit it with him, calm."',
  'Someone asks Raju who on campus has the best hair. He points the scissors at the tree. "Her. Never cut, never worried. Learn."',
  'A first-year wants the exact cut from a film poster. Raju studies the poster, studies the boy. "We will do the version of that cut that survives your attendance."',
  'Raju keeps a notebook of everybody\'s usual. Page forty is just one name and the words "same, but braver". He will not say whose.',
  'The queue is debating beards. Raju settles it: "A beard is a decision. Stubble is a delay. Choose, and I will respect it either way."',
  'Rain once moved the whole chair under the awning and nobody left. "Haircuts are weatherproof," Raju says. "Gossip even more."',
  'A senior pays for the junior behind him and leaves before thanks can land. Raju writes it in the notebook. "Some debts are hair. Some are not."',
  'Raju sharpens the scissors on a stone older than the hostel. "Tools remember hands," he says. "Mine remember every head here. Yours too, now."',
  'Nobody is talking; just clippers, birdsong, and the tree doing shade. It is the calmest room on campus and it has no walls.',
];

export function sanitizeBarber(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const n = v => clamp(Math.floor(+v || 0), 0, 99999);
  const day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
  return { cuts: n(r.cuts), massages: n(r.massages), talks: n(r.talks),
    lastCut: day(r.lastCut), lastMassage: day(r.lastMassage), lastTalk: day(r.lastTalk),
    lastStyle: STYLES.includes(r.lastStyle) ? r.lastStyle : '' };
}

export function createBarber(deps) {
  const { scene, world, spatial, player, api, state, save, say, spend, store,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const rr = api.campus === 'rr';
  const todayKey = () => today?.() ?? dayKeyOf();
  const hour = () => getHour?.() ?? 11;
  const openHours = () => { const h = hour(); return h >= 9 && h < 21; };
  const S = () => {
    const st = (state.barber ??= sanitizeBarber(null));
    const t = todayKey();
    for (const k of ['lastCut', 'lastMassage', 'lastTalk'])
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
    return s.lastCut === t && s.lastMassage === t && s.lastTalk === t; };
  const curStyle = () => STYLES.includes(player.student?.look?.hairStyle)
    ? player.student.look.hairStyle : 'short';
  const nextStyle = () => STYLES[(STYLES.indexOf(curStyle()) + 1) % STYLES.length];
  const talkToday = () => {
    const t = todayKey();
    let h = 0; for (const c of t) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return CHAIR_TALK[h % CHAIR_TALK.length];
  };

  function clearSpot(cx, cz, rim = 3.2) {
    for (let r = 0; r <= 24; r += 2.4) {
      const steps = r === 0 ? 1 : 10;
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2 + r * 0.7;
        const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
        let neighbour = false;
        for (const k2 of ['tailor', 'cobbler', 'xerox', 'maggi', 'shaping', 'stars', 'bench', 'peacock', 'tale', 'shelf', 'garden',
          'ghost', 'fireflies', 'lost', 'rangoli', 'post', 'kite', 'parakeets',
          'wall', 'radio', 'grove', 'adda', 'street', 'lake']) {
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
  const spot = home && clearSpot(home.x + 16, home.z + 12);
  const at = spot ? { ...spot, name: 'The Barber under the Tree' } : null;

  let group = null; const figures = []; let pole = null; let scissors = null;
  const solidSpecs = []; let solidHandles = []; let trunkHandle = null;
  if (at) {
    group = new THREE.Group(); group.name = 'barber-tree';
    // The tree itself: trunk, canopy, mirror nailed to the bark.
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.46, 3.4, 9),
      new THREE.MeshLambertMaterial({ color: '#5a4632' }));
    trunk.position.set(0, 1.7, -1.6); trunk.castShadow = true; group.add(trunk);
    solidSpecs.push([0, -1.6, 0.55, 3.4]);
    for (const [cx, cy, cz, r] of [[0, 4.1, -1.6, 2.2], [-1.5, 3.6, -1.2, 1.5], [1.5, 3.7, -1.9, 1.6]]) {
      const canopy = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8),
        new THREE.MeshLambertMaterial({ color: '#3f6e35' }));
      canopy.position.set(cx, cy, cz); canopy.castShadow = true; group.add(canopy);
    }
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.8, 0.04),
      new THREE.MeshLambertMaterial({ color: '#b8ccd4', emissive: '#5a707c', emissiveIntensity: 0.35 }));
    mirror.position.set(0, 1.75, -1.22); group.add(mirror);
    // The chair, cape-draped customer, Raju behind with scissors.
    const chair = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.12, 0.6),
      new THREE.MeshLambertMaterial({ color: '#7a2e2e' }));
    chair.position.set(0, 0.55, -0.55); chair.castShadow = true; group.add(chair);
    const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.75, 0.1),
      new THREE.MeshLambertMaterial({ color: '#7a2e2e' }));
    chairBack.position.set(0, 0.95, -0.28); group.add(chairBack);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.55, 8),
      new THREE.MeshLambertMaterial({ color: '#8a9096' }));
    post.position.set(0, 0.27, -0.55); group.add(post);
    solidSpecs.push([0, -0.55, 0.45, 1.3]);
    const figure = (x, z, colour, face, seated = false) => {
      const g = new THREE.Group();
      const cloth = new THREE.MeshLambertMaterial({ color: colour });
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.23, 0.72, 8), cloth);
      torso.position.y = seated ? 0.95 : 1.02; torso.castShadow = true; g.add(torso);
      if (!seated) {
        const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.68, 8),
          new THREE.MeshLambertMaterial({ color: '#3a3f4a' }));
        legs.position.y = 0.34; g.add(legs);
      }
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8),
        new THREE.MeshLambertMaterial({ color: '#a06a44' }));
      head.position.y = seated ? 1.5 : 1.58; g.add(head);
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.155, 10, 6, 0, Math.PI * 2, 0, 1.5),
        new THREE.MeshLambertMaterial({ color: '#1c140e' }));
      hair.position.y = (seated ? 1.5 : 1.58) + 0.03; g.add(hair);
      g.position.set(x, 0, z); g.rotation.y = face;
      group.add(g); return g;
    };
    const customer = figure(0, -0.55, '#d8d2c2', Math.PI, true); // cape
    customer.userData.phase = 0; figures.push(customer);
    const raju = figure(0.55, -0.35, '#2e6f6a', -0.7);
    raju.userData.phase = 1.4; figures.push(raju);
    solidSpecs.push([0.55, -0.35, 0.34, 1.75]);
    scissors = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.05),
      new THREE.MeshLambertMaterial({ color: '#c9ccd0', emissive: '#6a7076', emissiveIntensity: 0.4 }));
    scissors.position.set(0.32, 1.52, -0.5); group.add(scissors);
    // Striped barber pole, spinning slowly.
    pole = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.16, 10),
        new THREE.MeshLambertMaterial({ color: i % 2 ? '#f2eee2' : '#b03a3a' }));
      seg.position.y = 0.85 + i * 0.16; pole.add(seg);
    }
    pole.position.set(1.5, 0, 0.6); group.add(pole);
    solidSpecs.push([1.5, 0.6, 0.18, 1.9]);
    // Waiting bench with one hopeful, tool box, mat.
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.09, 0.42),
      new THREE.MeshLambertMaterial({ color: '#6e5136' }));
    bench.position.set(-1.5, 0.45, 0.7); bench.castShadow = true; group.add(bench);
    solidSpecs.push([-1.5, 0.7, 0.95, 0.55]);
    const waiter = figure(-1.8, 0.7, '#c94f2e', 0.4, true);
    waiter.position.y = -0.35; waiter.userData.phase = 2.8; figures.push(waiter);
    const toolbox = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.28, 0.34),
      new THREE.MeshLambertMaterial({ color: '#37474f' }));
    toolbox.position.set(0.95, 0.14, -0.9); group.add(toolbox);
    solidSpecs.push([0.95, -0.9, 0.32, 0.3]);
    const mat = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.03, 2.2),
      new THREE.MeshLambertMaterial({ color: '#8a6a48' }));
    mat.position.set(0, 0.015, 0.1); group.add(mat);
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
  }
  S();

  let cd = 0, seenDay = '', refuseCd = 0, panelDay = '';
  let seenState = state.barber, swayT = Math.random() * 10;
  function syncTimeline() {
    if (state.barber === seenState) return false;
    seenState = state.barber;
    cd = 0; seenDay = ''; refuseCd = 0; panelDay = '';
    S();
    if (api.panelKind === 'barber') closePanel();
    return true;
  }
  const bb = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  let nearestBusy = false;
  function nearest() {
    if (!at || cd > 0 || !openHours() || busy() || spentAll() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.8 && Math.abs(at.y - player.pos.y) < 3)) return null;
    if (nearestBusy) return { d, kind: 'barber' };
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
        api.maggi?.nearest?.()?.d, api.xerox?.nearest?.()?.d, api.tailor?.nearest?.()?.d, api.cobbler?.nearest?.()?.d,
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
      return { d, kind: 'barber' };
    } finally { nearestBusy = false; }
  }

  const wirePanel = () => {
    const panel = globalThis.document?.querySelector?.('.gp-panel');
    if (panel) panel.onclick = e => { const a = e.target.closest('button')?.dataset.act; if (a) act(a); };
  };

  function open() {
    syncTimeline();
    const s = S(), t = todayKey(), nxt = nextStyle();
    panelDay = t;
    openPanel('barber', `
      <h3>The Barber under the Tree</h3>
      <p class="gp-sub">Raju's chair by the hostel · cuts ${s.cuts} · head massages ${s.massages} · chair talks ${s.talks}</p>
      <p class="gp-note">One chair, one mirror on the trunk, one striped pole. Raju opens at nine and folds the chair at nine — "hair sleeps too, maga." Your hair is ${curStyle()} today.</p>
      <button data-act="bb-cut"><span>Restyle — go ${nxt} (₹${CUT_COST})${s.lastCut === t ? ' — cut today' : ''}</span><small>1</small></button>
      <button data-act="bb-massage"><span>Head massage, exam-week knots out (₹${MASSAGE_COST})${s.lastMassage === t ? ' — done today' : ''}</span><small>2</small></button>
      <button data-act="bb-talk"><span>Sit a while, hear the chair talk${s.lastTalk === t ? ' — heard today' : ''}</span><small>3</small></button>
      <button data-act="bb-leave-panel"><span>Leave the chair to the queue</span><small>Esc</small></button>`);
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
      say('The chair is folded and the mirror is dark. Raju keeps barber hours — come back tomorrow, after nine.');
      cd = 6; closePanel(); return false;
    }
    if (worldMovedOn()) {
      say('The chair went to the next head — Raju waves the scissors at the queue.');
      cd = 6; closePanel(); return false;
    }
    if (api.rewardsOff?.()) {
      say('Raju trims the air beside your head, off the books. (Rewards paused — nothing marked; the chair keeps its own ledger.)');
      cd = 6; closePanel(); return false;
    }
    return true;
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true;
    if (api.panelKind !== 'barber') return false;
    const s = S(), t = todayKey();
    if (a === 'bb-leave-panel') { cd = 6; closePanel(); return true; }
    const kind = a === 'bb-cut' ? 'cut' : a === 'bb-massage' ? 'massage'
      : a === 'bb-talk' ? 'talk' : null;
    if (!kind) return false;
    if (!guard()) return true;
    const lastKey = kind === 'cut' ? 'lastCut' : kind === 'massage' ? 'lastMassage' : 'lastTalk';
    if (s[lastKey] === t) {
      refuseSay(kind === 'cut' ? 'One restyle a day — Raju pats the chair. "Let this one meet the campus first. Tomorrow we argue again."'
        : kind === 'massage' ? 'One head massage a day. Your knots have filed for leave; let them enjoy it.'
        : 'You have heard today\'s chair talk. The scissors will have new news tomorrow; they always do.');
      return true;
    }
    // No massage into a full head: nothing charged, nothing marked.
    if (kind === 'massage' && (+state.comfort || 0) >= 100 && (+state.energy || 0) >= 100) {
      refuseSay('Raju presses two fingers to your temple and laughs. "No knots, full battery. Massage is for wobbly days, maga — today you are the poster."');
      return true;
    }
    const cost = kind === 'cut' ? CUT_COST : kind === 'massage' ? MASSAGE_COST : 0;
    if (cost && !(spend ?? api.spend)?.(cost)) {
      refuseSay(`That is ₹${cost} and your pockets are echoing. Raju pretends not to hear and sharpens the scissors. "Tomorrow," he says, "same chair."`);
      return true;
    }
    if (kind === 'cut') {
      const nxt = nextStyle();
      s.cuts++; s.lastCut = t; s.lastStyle = nxt;
      const look = { ...(player.student?.look ?? {}), hairStyle: nxt };
      player.student?.apply?.(look);
      store?.set?.('look', player.student?.look ?? look);
      say(STYLE_SAY[nxt]);
      sound?.blip?.('cash');
    } else if (kind === 'massage') {
      s.massages++; s.lastMassage = t;
      state.comfort = clamp((+state.comfort || 0) + 10, 0, 100);
      state.energy = clamp((+state.energy || 0) + 6, 0, 100);
      say('Raju\'s thumbs find the exam-week knots like they owe him money. Ten minutes of clippers, birdsong and somebody else carrying your head. You stand up lighter than your bag.');
      sound?.blip?.('cash');
    } else {
      s.talks++; s.lastTalk = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say(talkToday());
      sound?.blip?.('ok');
    }
    api.gainXp(kind === 'talk' ? 6 : 4, 'The Barber under the Tree');
    if (state.muse?.met) api.muse?.hearBarber?.();
    cd = 6; save(); closePanel(); return true;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (api.panelKind === 'barber') {
      const a = ['bb-cut', 'bb-massage', 'bb-talk'][['Digit1', 'Digit2', 'Digit3'].indexOf(e.code)];
      if (a) act(a);
    }
  });

  api.onPanelClose?.(kind => {
    if (kind === 'barber') cd = Math.max(cd, 6);
  });

  function diaryHtml() {
    syncTimeline();
    const s = S();
    const now = api.zombie?.active
      ? 'The chair stays folded while the outbreak lasts — even Raju has limits.'
      : !openHours()
      ? `The chair is folded till nine ${hour() < 9 ? 'today' : 'tomorrow'}.`
      : busyWorld()
      ? 'The scissors are snipping, but your day is spoken for — finish what you are in the middle of first.'
      : spentAll() ? 'Cut, massage and chair talk done. Raju would call that a complete hostel education.'
      : `It is open now — your hair is ${curStyle()}, and Raju has opinions, if you go and sit.`;
    return `<p class="gp-note"><b>The Barber under the Tree</b> — Raju's chair by the hostel: one mirror on the trunk, a striped pole, and the queue that hears everything first, nine till nine. Restyle for real, head massage, or chair talk. Cuts ${s.cuts}, massages ${s.massages}, chair talks ${s.talks}. ${now}</p>`;
  }

  return Object.assign(bb, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = todayKey();
      if (spentAll()) return 'The Barber under the Tree — cut, massage and talk done; Raju approves';
      const left = [s.lastCut === t ? null : 'restyle',
        s.lastMassage === t ? null : 'head massage',
        s.lastTalk === t ? null : 'chair talk'].filter(Boolean);
      return `The Barber under the Tree — ${curStyle()} today; ${left.join(', ')} still on offer`;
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
      // The tree, chair and bench are fixtures — they stay at night
      // (run 123); only Raju, the queue and the scissors keep hours.
      group.visible = d < 180;
      for (const f of figures) f.visible = awake;
      if (scissors) scissors.visible = awake;
      if (!trunkHandle) { const [sx, sz, r, top] = solidSpecs[0];
        trunkHandle = spatial.addSolid?.([at.x + sx, at.z + sz, r], at.y - 0.2, at.y + top); }
      if (awake && !solidHandles.length)
        solidHandles = solidSpecs.slice(1).map(([sx, sz, r, top]) =>
          spatial.addSolid?.([at.x + sx, at.z + sz, r], at.y - 0.2, at.y + top));
      else if (!awake && solidHandles.length) {
        solidHandles.forEach(h => spatial.removeSolid?.(h));
        solidHandles = [];
      }
      swayT += dt;
      if (group.visible) {
        for (const f of figures)
          f.rotation.x = Math.sin(swayT * 0.7 + f.userData.phase) * 0.03;
        if (pole) pole.rotation.y = swayT * 0.8;
        if (scissors) scissors.rotation.z = Math.sin(swayT * 5.2) * 0.35;
      }
      if (api.panelKind === 'barber' && worldMovedOn()) {
        say('The chair went to the next head — Raju waves the scissors at the queue.');
        cd = Math.max(cd, 6); closePanel();
      }
      if (mode !== 'play' || busy() || dialogueBusy?.() || !awake) return;
      const onFoot = !player.vehicle && !player.seat && !player.swimming && !player.flying;
      if (d <= 8 && onFoot) seenDay = todayKey(); // already found it
      if (d < 20 && d > 8 && seenDay !== todayKey() && onFoot &&
          Math.abs(at.y - player.pos.y) < 4 && !spentAll()) {
        seenDay = todayKey();
        say('Scissors snip in the shade by the hostel and a striped pole turns slowly — the Barber under the Tree is open. Raju has already judged your hair, kindly.');
      }
    },
  });
}
