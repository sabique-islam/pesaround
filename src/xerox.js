import * as THREE from 'three';
import { roadClearance } from './world/placement.js';

// The Xerox Counter (run 120, god mandate) — every campus runs on
// two currencies: chai and photocopies. By the library stands
// anna's counter: one copier that hums like it knows the syllabus,
// paper stacks, a spiral-binding machine, and a queue that is
// half the campus's news service. Print the notes for the subject
// you are weakest in, get a report bound like it matters, or just
// stand in the queue and hear what the campus is saying today.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dayKeyOf = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const NOTES_COST = 30;
export const BIND_COST = 50;
const FALLBACK_SUBJECTS = [
  { id: 'dsa', name: 'Data Structures' }, { id: 'dbms', name: 'Database Systems' },
  { id: 'os', name: 'Operating Systems' }, { id: 'cn', name: 'Computer Networks' },
  { id: 'maths', name: 'Mathematics' }];
const QUEUE_TALK = [
  'The queue is debating whether the internal marks are already decided. Anna, feeding the copier, says: "Marks are like copies. What you give is what you get. Give better." The queue goes quiet and studies its notes.',
  'Someone is printing the same page forty times for the whole class. "Group study," she says. The queue applauds with its eyebrows. Anna gives her the good paper without being asked.',
  'A first-year is binding a report he has not finished writing. "Binding first," he says, "confidence follows." Anna nods like a philosopher. The spiral goes in like a promise.',
  'Two seniors are comparing admit cards like trading cards. "Mine has the better photo." "Yours has the better future." The copier hums agreement with both.',
  'Nobody is talking. Five people, five pendrives, one humming machine. It is the most honest seminar on campus: everyone here is behind, and everyone is catching up.',
  'A girl is printing a single page, very carefully, twice. "One for the file, one for luck." Anna does not charge for luck. He never does. That is why the queue is loyal.',
  'The queue is planning a birthday surprise in whispers that carry exactly one person too far. The birthday boy is third in line, pretending to read a notice board. Anna prints the banner anyway.',
  'Someone asks anna which subject\'s notes sell most before exams. "The one nobody attended," he says. "I could run this campus on that answer."',
  'A senior is teaching a junior how to ask for an extension. "Subject line first. Respect always. Attach the proof." The queue takes notes. Somebody prints them.',
  'Anna fixes a paper jam with the tenderness of a man defusing something. "She is old," he says of the copier, "but she remembers every syllabus. Treat her well and she treats your marks well."',
];
const QUEUE_COLOURS = ['#2e6fc9', '#c94f2e', '#3f9e57'];

export function sanitizeXerox(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const n = v => clamp(Math.floor(+v || 0), 0, 99999);
  const day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
  return { notes: n(r.notes), binds: n(r.binds), queues: n(r.queues),
    lastNotes: day(r.lastNotes), lastBind: day(r.lastBind), lastQueue: day(r.lastQueue),
    lastSubject: FALLBACK_SUBJECTS.some(s => s.id === r.lastSubject) ? r.lastSubject : '' };
}

export function createXerox(deps) {
  const { scene, world, spatial, player, api, state, save, say, spend,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const rr = api.campus === 'rr';
  const todayKey = () => today?.() ?? dayKeyOf();
  const hour = () => getHour?.() ?? 10;
  const openHours = () => { const h = hour(); return h >= 7.5 && h < 20.5; };
  const S = () => {
    const st = (state.xerox ??= sanitizeXerox(null));
    const t = todayKey();
    for (const k of ['lastNotes', 'lastBind', 'lastQueue'])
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
    return s.lastNotes === t && s.lastBind === t && s.lastQueue === t; };
  const subjects = () => api.academics?.SUBJECTS?.length ? api.academics.SUBJECTS : FALLBACK_SUBJECTS;
  const knowOf = id => api.academics?.know
    ? clamp(+api.academics.know(id) || 0, 0, 100)
    : clamp(+state.academics?.know?.[id] || 0, 0, 100);
  const weakest = () => subjects().reduce((best, s) =>
    !best || knowOf(s.id) < knowOf(best.id) ? s : best, null);
  const talkToday = () => {
    const t = todayKey();
    let h = 0; for (const c of t) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return QUEUE_TALK[h % QUEUE_TALK.length];
  };

  function clearSpot(cx, cz, rim = 3.2) {
    for (let r = 0; r <= 24; r += 2.4) {
      const steps = r === 0 ? 1 : 10;
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2 + r * 0.7;
        const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
        let neighbour = false;
        for (const k2 of ['maggi', 'shaping', 'stars', 'bench', 'peacock', 'tale', 'shelf', 'garden',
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

  const home = (rr ? place('Golden Jubilee Block') : place('PESU Library')) ??
    place('PESU Library') ?? place('Plaza');
  const spot = home && clearSpot(home.x + 14, home.z + 10);
  const at = spot ? { ...spot, name: 'The Xerox Counter' } : null;

  let group = null; const queue = []; let lamp = null; let sheet = null;
  const solidSpecs = []; let solidHandles = [];
  if (at) {
    group = new THREE.Group(); group.name = 'xerox-counter';
    // The counter, a shade awning, the copier and paper stacks.
    const counter = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.0, 0.9),
      new THREE.MeshLambertMaterial({ color: '#5a6e7a' }));
    counter.position.y = 0.5; counter.castShadow = true; group.add(counter);
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.07, 1.05),
      new THREE.MeshLambertMaterial({ color: '#d8d2c2' }));
    top.position.y = 1.04; group.add(top);
    solidSpecs.push([0, 0, 1.35, 1.1]);
    const awning = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.05, 1.9),
      new THREE.MeshLambertMaterial({ color: '#2e6f6a' }));
    awning.position.y = 2.35; awning.rotation.z = 0.05; awning.castShadow = true; group.add(awning);
    for (const [px, pz] of [[-1.5, -0.85], [1.5, -0.85], [-1.5, 0.85], [1.5, 0.85]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.35, 6),
        new THREE.MeshLambertMaterial({ color: '#3a3f42' }));
      pole.position.set(px, 1.17, pz); group.add(pole);
      solidSpecs.push([px, pz, 0.14, 2.35]);
    }
    // The copier: body, glass lid, and a sheet forever emerging.
    const copier = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.55, 0.65),
      new THREE.MeshLambertMaterial({ color: '#c9ccd0' }));
    copier.position.set(-0.75, 1.35, 0); copier.castShadow = true; group.add(copier);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.06, 0.6),
      new THREE.MeshLambertMaterial({ color: '#8a9096' }));
    lid.position.set(-0.75, 1.66, 0); group.add(lid);
    sheet = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.012, 0.55),
      new THREE.MeshLambertMaterial({ color: '#fbf8ef', emissive: '#8a8474', emissiveIntensity: 0.25 }));
    sheet.position.set(-0.75, 1.16, 0.55); sheet.rotation.x = 0.35; group.add(sheet);
    lamp = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6),
      new THREE.MeshLambertMaterial({ color: '#b8ffb0', emissive: '#3fae4a', emissiveIntensity: 1.2 }));
    lamp.position.set(-0.42, 1.52, 0.34); group.add(lamp);
    // Paper stacks and bound reports waiting for their owners.
    for (let i = 0; i < 3; i++) {
      const stack = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16 + i * 0.05, 0.6),
        new THREE.MeshLambertMaterial({ color: ['#f2eee2', '#e8dfc8', '#dfe6ea'][i] }));
      stack.position.set(0.35 + i * 0.5, 1.16 + i * 0.025, -0.1 + (i % 2) * 0.18);
      stack.rotation.y = (i - 1) * 0.12; group.add(stack);
    }
    const binder = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.28, 0.4),
      new THREE.MeshLambertMaterial({ color: '#37474f' }));
    binder.position.set(1.05, 1.22, 0.25); group.add(binder);
    // Anna behind the counter, three students in the queue.
    const figure = (x, z, colour, face) => {
      const g = new THREE.Group();
      const cloth = new THREE.MeshLambertMaterial({ color: colour });
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.23, 0.72, 8), cloth);
      torso.position.y = 1.02; torso.castShadow = true; g.add(torso);
      const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.68, 8),
        new THREE.MeshLambertMaterial({ color: '#3a3f4a' }));
      legs.position.y = 0.34; g.add(legs);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8),
        new THREE.MeshLambertMaterial({ color: '#a06a44' }));
      head.position.y = 1.58; g.add(head);
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.155, 10, 6, 0, Math.PI * 2, 0, 1.5),
        new THREE.MeshLambertMaterial({ color: '#1c140e' }));
      hair.position.y = 1.61; g.add(hair);
      g.position.set(x, 0, z); g.rotation.y = face;
      group.add(g); return g;
    };
    const anna = figure(0, -0.85, '#e8e2d4', 0);
    anna.userData.phase = 0; queue.push(anna);
    solidSpecs.push([0, -0.85, 0.34, 1.75]);
    for (let i = 0; i < 3; i++) {
      const qx = -0.9 + i * 0.9, qz = 1.45;
      const stu = figure(qx, qz, QUEUE_COLOURS[i], Math.PI);
      stu.userData.phase = i * 2.1 + 1;
      queue.push(stu);
      solidSpecs.push([qx, qz, 0.34, 1.75]);
    }
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
  }
  S();

  let cd = 0, seenDay = '', refuseCd = 0, panelDay = '';
  let seenState = state.xerox, swayT = Math.random() * 10;
  function syncTimeline() {
    if (state.xerox === seenState) return false;
    seenState = state.xerox;
    cd = 0; seenDay = ''; refuseCd = 0; panelDay = '';
    S();
    if (api.panelKind === 'xerox') closePanel();
    return true;
  }
  const xr = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  let nearestBusy = false;
  function nearest() {
    if (!at || cd > 0 || !openHours() || busy() || spentAll() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.8 && Math.abs(at.y - player.pos.y) < 3)) return null;
    if (nearestBusy) return { d, kind: 'xerox' };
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
        api.maggi?.nearest?.()?.d,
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
      return { d, kind: 'xerox' };
    } finally { nearestBusy = false; }
  }

  const wirePanel = () => {
    const panel = globalThis.document?.querySelector?.('.gp-panel');
    if (panel) panel.onclick = e => { const a = e.target.closest('button')?.dataset.act; if (a) act(a); };
  };

  function open() {
    syncTimeline();
    const s = S(), t = todayKey(), weak = weakest();
    const mastered = !weak || knowOf(weak.id) >= 100;
    panelDay = t;
    openPanel('xerox', `
      <h3>The Xerox Counter</h3>
      <p class="gp-sub">Anna's counter by the ${rr ? 'old block' : 'library'} · notes printed ${s.notes} · reports bound ${s.binds} · queues heard ${s.queues}</p>
      <p class="gp-note">One copier, three paper stacks, and a queue that knows everything. Anna opens at half seven and shutters at half eight — "after that, even the syllabus sleeps."</p>
      <button data-act="xr-notes"><span>${mastered ? 'Notes — anna has nothing left to print you' : `Print ${weak.name} notes — your weakest (₹${NOTES_COST})`}${s.lastNotes === t ? ' — printed today' : ''}</span><small>1</small></button>
      <button data-act="xr-bind"><span>Spiral-bind a report (₹${BIND_COST})${s.lastBind === t ? ' — bound today' : ''}</span><small>2</small></button>
      <button data-act="xr-queue"><span>Stand in the queue, hear the campus${s.lastQueue === t ? ' — heard today' : ''}</span><small>3</small></button>
      <button data-act="xr-leave-panel"><span>Let the queue move</span><small>Esc</small></button>`);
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
      say('The shutter is down and the copier is cooling. Anna keeps office hours — come back tomorrow, after half seven.');
      cd = 6; closePanel(); return false;
    }
    if (worldMovedOn()) {
      say('The queue moved on without you — anna waves the next pendrive forward.');
      cd = 6; closePanel(); return false;
    }
    if (api.rewardsOff?.()) {
      say('Anna prints it anyway, off the books. (Rewards paused — nothing marked; the copier keeps its own ledger.)');
      cd = 6; closePanel(); return false;
    }
    return true;
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true;
    if (api.panelKind !== 'xerox') return false;
    const s = S(), t = todayKey();
    if (a === 'xr-leave-panel') { cd = 6; closePanel(); return true; }
    const kind = a === 'xr-notes' ? 'notes' : a === 'xr-bind' ? 'bind'
      : a === 'xr-queue' ? 'queue' : null;
    if (!kind) return false;
    if (!guard()) return true;
    const lastKey = kind === 'notes' ? 'lastNotes' : kind === 'bind' ? 'lastBind' : 'lastQueue';
    if (s[lastKey] === t) {
      refuseSay(kind === 'notes' ? 'One set of notes a day — anna taps the stack. "Read these first. The copier believes in you, but slowly."'
        : kind === 'bind' ? 'One binding a day. Your report is already dressed for the viva; do not overdress it.'
        : 'You have heard today\'s queue. It will have new news tomorrow; it always does.');
      return true;
    }
    const weak = kind === 'notes' ? weakest() : null;
    // Anna will not sell notes for a subject you have already
    // mastered end to end: nothing charged, nothing marked.
    if (kind === 'notes' && (!weak || knowOf(weak.id) >= 100)) {
      refuseSay('Anna looks at your marks and pushes the pendrive back. "Full knowledge, maga. Even my copier cannot print what you already know."');
      return true;
    }
    // Anna will not sell a binding into full comfort: nothing
    // charged, nothing marked (run 121, maggi full-stomach pattern).
    if (kind === 'bind' && (+state.comfort || 0) >= 100) {
      refuseSay('Your report already stands straight and so do you. Anna waves the spiral off — "Binding is for wobbly days, maga. Today you are bound enough."');
      return true;
    }
    const cost = kind === 'notes' ? NOTES_COST : kind === 'bind' ? BIND_COST : 0;
    if (cost && !(spend ?? api.spend)?.(cost)) {
      refuseSay(`That is ₹${cost} and your pockets are echoing. Anna pretends not to hear and feeds the copier for the next student. "Tomorrow," he says, "same queue."`);
      return true;
    }
    if (kind === 'notes') {
      s.notes++; s.lastNotes = t; s.lastSubject = weak.id;
      state.academics ??= { know: {}, exams: 0, bestGrade: null };
      state.academics.know ??= {};
      const before = knowOf(weak.id);
      state.academics.know[weak.id] = clamp(before + 4, 0, 100);
      say(`Anna prints the ${weak.name} notes double-sided, staples them like a treaty, and writes the unit numbers on the cover in pencil. ${weak.name} ${Math.round(before)}% → ${Math.round(state.academics.know[weak.id])}% — the pages are warm and so, briefly, is your future.`);
      sound?.blip?.('cash');
    } else if (kind === 'bind') {
      s.binds++; s.lastBind = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say('The spiral goes in tooth by tooth, the cover sheet lands square, and your report stands up on the counter like it has a spine now. Anna approves with one nod. That nod has carried a thousand vivas.');
      sound?.blip?.('cash');
    } else {
      s.queues++; s.lastQueue = t;
      state.comfort = clamp((+state.comfort || 0) + 10, 0, 100);
      say(talkToday());
      sound?.blip?.('ok');
    }
    api.gainXp(kind === 'queue' ? 6 : 4, 'The Xerox Counter');
    if (state.muse?.met) api.muse?.hearXerox?.();
    cd = 6; save(); closePanel(); return true;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (api.panelKind === 'xerox') {
      const a = ['xr-notes', 'xr-bind', 'xr-queue'][['Digit1', 'Digit2', 'Digit3'].indexOf(e.code)];
      if (a) act(a);
    }
  });

  api.onPanelClose?.(kind => {
    if (kind === 'xerox') cd = Math.max(cd, 6);
  });

  function diaryHtml() {
    syncTimeline();
    const s = S(), weak = weakest();
    const now = api.zombie?.active
      ? 'The shutter stays down while the outbreak lasts — even anna has limits.'
      : !openHours()
      ? `The counter is shuttered till half seven ${hour() < 7.5 ? 'today' : 'tomorrow'}.`
      : busyWorld()
      ? 'The copier is humming, but your day is spoken for — finish what you are in the middle of first.'
      : spentAll() ? 'Notes printed, report bound, queue heard. Anna would call that a complete education.'
      : `It is open now — ${weak && knowOf(weak.id) < 100 ? `${weak.name} notes would do you good` : 'the queue still talks, even for a topper'}, if you go and stand in it.`;
    return `<p class="gp-note"><b>The Xerox Counter</b> — anna's counter by the ${rr ? 'old block' : 'library'}: one copier, paper stacks, and the queue that knows everything, half seven till half eight. Print notes for your weakest subject, bind a report, or hear the queue. Notes ${s.notes}, bound ${s.binds}. ${now}</p>`;
  }

  return Object.assign(xr, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = todayKey();
      if (spentAll()) return 'The Xerox Counter — notes, binding and queue done; anna approves';
      if (s.lastNotes === t) return 'The Xerox Counter — your notes are printed; the queue still talks';
      return 'The Xerox Counter — notes, binding, queue gossip';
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
        for (const q of queue)
          q.rotation.x = Math.sin(swayT * 0.7 + q.userData.phase) * 0.03;
        if (lamp) lamp.material.emissiveIntensity = 1.1 + Math.sin(swayT * 3.1) * 0.35;
        if (sheet) sheet.position.z = 0.55 + Math.sin(swayT * 1.6) * 0.03;
      }
      if (api.panelKind === 'xerox' && worldMovedOn()) {
        say('The queue moved on without you — anna waves the next pendrive forward.');
        cd = Math.max(cd, 6); closePanel();
      }
      if (mode !== 'play' || busy() || dialogueBusy?.() || !awake) return;
      const onFoot = !player.vehicle && !player.seat && !player.swimming && !player.flying;
      if (d <= 8 && onFoot) seenDay = todayKey(); // already found it
      if (d < 20 && d > 8 && seenDay !== todayKey() && onFoot &&
          Math.abs(at.y - player.pos.y) < 4 && !spentAll()) {
        seenDay = todayKey();
        say(`A copier hums by the ${rr ? 'old block' : 'library'} and a small queue is trading the day's news — the Xerox Counter is open.${weakest() && knowOf(weakest().id) < 100 ? ' Anna has your weakest subject already guessed.' : ''}`);
      }
    },
  });
}
