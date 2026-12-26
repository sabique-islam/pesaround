import * as THREE from 'three';
import { roadClearance } from './world/placement.js';
import { LOOKS } from './character.js';

// Masterji's Tailoring Table (run 124, god mandate) — by the plaza,
// a treadle machine, bolts of cloth, shirts hanging on a line like
// flags of small nations, and Masterji, who has measured three
// generations of hostel shoulders. He will stitch you a new shirt
// colour for real, alter your fit, or talk while the needle keeps
// time. Nobody leaves his table quite the shape they arrived.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dayKeyOf = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const SHIRT_COST = 150;
export const FIT_COST = 100;
const SHIRT_NAMES = ['white', 'PES blue', 'maroon', 'black', 'olive', 'mustard', 'terracotta', 'purple'];
const FITS = ['straight', 'cargo', 'baggy'];
const FIT_SAY = {
  cargo: 'Masterji adds pockets like he is arming you for a small expedition. "Cargo," he says. "Now your hands have somewhere to be brave."',
  baggy: 'The tape measure sighs, the seams relax, and the fit goes baggy — hostel-evening generous. "Comfort is also a style," Masterji says. "The oldest one."',
  straight: 'Chalk, pins, one clean line down each leg. Straight fit, sharp as a timetable. Masterji nods at his own work like it passed an exam.',
};
const TABLE_TALK = [
  'Masterji is hemming a fest banner and a first-year\'s trousers with the same thread. "Both will be seen by hundreds," he says. "Both deserve the good stitch."',
  'A senior brings a shirt torn at the shoulder from a cricket dive. Masterji holds it up like evidence. "This tear has a story. I will mend it so the story stays."',
  'Someone asks if he can copy a brand logo. Masterji does not look up. "I copy fits, not names. Your name is enough for your shirt."',
  'The measuring tape around his neck is older than the plaza. "It has measured deans," he says. "All of them sucked in their stomachs. All of them."',
  'A customer wants it tighter, tighter. Masterji shakes his head. "Cloth must let you breathe, eat mess food, and run for the bus. Two of three is failure."',
  'He keeps a tin of buttons sorted by decade. "Every lost button on this campus ends up here," he says. "I am the last stop before giving up."',
  'Rain once came sideways and he stitched under a tarpaulin held by four students. "They held the sky," he says. "I held the seam. Fair division."',
  'A placement-day suit gets its final press. Masterji brushes the shoulders twice. "Go," he says. "The cloth believes in you. Do not make it a liar."',
  'Nobody is talking; just the treadle, the needle, and shirts breathing on the line. It is the calmest workshop on campus and it has no walls.',
  'Masterji measures a student, frowns, measures again. "You grew," he says, delighted. "Hostel food works. I will tell the mess."',
];

export function sanitizeTailor(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const n = v => clamp(Math.floor(+v || 0), 0, 99999);
  const day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
  const idx = Number.isInteger(r.lastShirtIdx) && r.lastShirtIdx >= 0 &&
    r.lastShirtIdx < LOOKS.shirt.length ? r.lastShirtIdx : -1;
  return { shirts: n(r.shirts), fits: n(r.fits), talks: n(r.talks),
    lastShirt: day(r.lastShirt), lastFit: day(r.lastFit), lastTalk: day(r.lastTalk),
    lastShirtIdx: idx };
}

export function createTailor(deps) {
  const { scene, world, spatial, player, api, state, save, say, spend, store,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const todayKey = () => today?.() ?? dayKeyOf();
  const hour = () => getHour?.() ?? 11;
  const openHours = () => { const h = hour(); return h >= 10 && h < 20; };
  const S = () => {
    const st = (state.tailor ??= sanitizeTailor(null));
    const t = todayKey();
    for (const k of ['lastShirt', 'lastFit', 'lastTalk'])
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
    return s.lastShirt === t && s.lastFit === t && s.lastTalk === t; };
  const curShirt = () => {
    const i = Math.floor(+player.student?.look?.shirt);
    return Number.isInteger(i) && i >= 0 && i < LOOKS.shirt.length ? i : 1;
  };
  const nextShirt = () => (curShirt() + 1) % LOOKS.shirt.length;
  const curFit = () => FITS.includes(player.student?.look?.fit)
    ? player.student.look.fit : 'straight';
  const nextFit = () => FITS[(FITS.indexOf(curFit()) + 1) % FITS.length];
  const talkToday = () => {
    const t = todayKey();
    let h = 0; for (const c of t) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return TABLE_TALK[h % TABLE_TALK.length];
  };

  function clearSpot(cx, cz, rim = 3.2) {
    for (let r = 0; r <= 24; r += 2.4) {
      const steps = r === 0 ? 1 : 10;
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2 + r * 0.7;
        const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
        let neighbour = false;
        for (const k2 of ['cobbler', 'barber', 'xerox', 'maggi', 'shaping', 'stars', 'bench', 'peacock', 'tale', 'shelf', 'garden',
          'ghost', 'fireflies', 'lost', 'rangoli', 'post', 'kite', 'parakeets',
          'wall', 'radio', 'grove', 'adda', 'street', 'lake']) {
          const o = api[k2]?.at;
          if (o && Math.hypot(o.x - x, o.z - z) < 9) { neighbour = true; break; }
        }
        const corner = api.muse?.corner; // her corner is by the plaza too (run 125)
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

  const home = place('Plaza') ?? place('Campus Entrance');
  const spot = home && clearSpot(home.x + 14, home.z + 10);
  const at = spot ? { ...spot, name: "Masterji's Tailoring Table" } : null;

  let group = null; const figures = []; let needle = null; const hanging = [];
  const solidSpecs = []; let solidHandles = []; let tableHandle = null; // fixture handles, always live
  if (at) {
    group = new THREE.Group(); group.name = 'tailor-table';
    // The table itself: top, legs, treadle machine, cloth bolts.
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.09, 1.0),
      new THREE.MeshLambertMaterial({ color: '#7a5a3a' }));
    top.position.set(0, 0.82, -0.4); top.castShadow = true; group.add(top);
    for (const [lx, lz] of [[-1.0, -0.8], [1.0, -0.8], [-1.0, 0], [1.0, 0]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.82, 0.09),
        new THREE.MeshLambertMaterial({ color: '#5a4632' }));
      leg.position.set(lx, 0.41, lz); group.add(leg);
    }
    solidSpecs.push([0, -0.4, 1.05, 1.0, true]);
    const machineBase = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.1, 0.34),
      new THREE.MeshLambertMaterial({ color: '#2b2f36' }));
    machineBase.position.set(-0.45, 0.92, -0.45); group.add(machineBase);
    const machineArm = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.16, 0.14),
      new THREE.MeshLambertMaterial({ color: '#2b2f36' }));
    machineArm.position.set(-0.45, 1.16, -0.52); group.add(machineArm);
    const machinePost = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.3, 0.14),
      new THREE.MeshLambertMaterial({ color: '#2b2f36' }));
    machinePost.position.set(-0.66, 1.05, -0.52); group.add(machinePost);
    needle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.2, 0.03),
      new THREE.MeshLambertMaterial({ color: '#c9ccd0', emissive: '#6a7076', emissiveIntensity: 0.4 }));
    needle.position.set(-0.22, 1.02, -0.52); group.add(needle);
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.03, 0.55),
      new THREE.MeshLambertMaterial({ color: '#d8a63a' }));
    cloth.position.set(0.35, 0.88, -0.4); group.add(cloth);
    // Bolts of cloth standing by the table, one per shirt colour.
    LOOKS.shirt.forEach((c, i) => {
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.1, 8),
        new THREE.MeshLambertMaterial({ color: c }));
      bolt.position.set(-1.45 + i * 0.22, 0.55, -1.15);
      bolt.rotation.z = 0.12; bolt.castShadow = true; group.add(bolt);
    });
    solidSpecs.push([-0.7, -1.15, 0.85, 1.1, true]);
    // A line of finished shirts between two poles, breathing.
    for (const px of [-1.9, 1.9]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.3, 8),
        new THREE.MeshLambertMaterial({ color: '#6e5136' }));
      pole.position.set(px, 1.15, 0.9); pole.castShadow = true; group.add(pole);
      solidSpecs.push([px, 0.9, 0.16, 2.3, true]);
    }
    const line = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.02, 0.02),
      new THREE.MeshLambertMaterial({ color: '#3a3f4a' }));
    line.position.set(0, 2.2, 0.9); group.add(line);
    LOOKS.shirt.slice(0, 5).forEach((c, i) => {
      const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.68, 0.04),
        new THREE.MeshLambertMaterial({ color: c }));
      shirt.position.set(-1.4 + i * 0.7, 1.82, 0.9);
      shirt.userData.phase = i * 1.1; group.add(shirt); hanging.push(shirt);
    });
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
        new THREE.MeshLambertMaterial({ color: '#8d5a3b' }));
      head.position.y = seated ? 1.5 : 1.58; g.add(head);
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.155, 10, 6, 0, Math.PI * 2, 0, 1.5),
        new THREE.MeshLambertMaterial({ color: '#8a8a8a' }));
      hair.position.y = (seated ? 1.5 : 1.58) + 0.03; g.add(hair);
      g.position.set(x, 0, z); g.rotation.y = face;
      group.add(g); return g;
    };
    const masterji = figure(-0.45, -1.05, '#e9e4da', 0.15, true);
    masterji.position.y = -0.42; masterji.userData.phase = 0; figures.push(masterji);
    solidSpecs.push([-0.45, -1.05, 0.34, 1.4]);
    const customer = figure(0.85, 0.35, '#1f4e9c', -2.6);
    customer.userData.phase = 1.7; figures.push(customer);
    solidSpecs.push([0.85, 0.35, 0.34, 1.75]);
    const waiter = figure(-1.35, 0.35, '#7a2433', 2.8);
    waiter.userData.phase = 3.1; figures.push(waiter);
    solidSpecs.push([-1.35, 0.35, 0.34, 1.75]);
    // Measuring tape over the table edge, button tin, stool, mat.
    const tape = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 0.8),
      new THREE.MeshLambertMaterial({ color: '#e8d44d' }));
    tape.position.set(0.95, 0.88, -0.35); tape.rotation.y = 0.4; group.add(tape);
    const tin = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.09, 10),
      new THREE.MeshLambertMaterial({ color: '#8a9096' }));
    tin.position.set(0.05, 0.91, -0.72); group.add(tin);
    const mat = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.03, 2.4),
      new THREE.MeshLambertMaterial({ color: '#6b4a5a' }));
    mat.position.set(0, 0.015, -0.1); group.add(mat);
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
  }
  S();

  let cd = 0, seenDay = '', refuseCd = 0, panelDay = '';
  let seenState = state.tailor, swayT = Math.random() * 10;
  function syncTimeline() {
    if (state.tailor === seenState) return false;
    seenState = state.tailor;
    cd = 0; seenDay = ''; refuseCd = 0; panelDay = '';
    S();
    if (api.panelKind === 'tailor') closePanel();
    return true;
  }
  const tl = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  let nearestBusy = false;
  function nearest() {
    if (!at || cd > 0 || !openHours() || busy() || spentAll() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.8 && Math.abs(at.y - player.pos.y) < 3)) return null;
    if (nearestBusy) return { d, kind: 'tailor' };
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
        api.barber?.nearest?.()?.d, api.cobbler?.nearest?.()?.d,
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
      return { d, kind: 'tailor' };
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
    openPanel('tailor', `
      <h3>Masterji's Tailoring Table</h3>
      <p class="gp-sub">By the plaza · shirts stitched ${s.shirts} · fits altered ${s.fits} · table talks ${s.talks}</p>
      <p class="gp-note">A treadle machine, bolts of cloth, finished shirts breathing on the line. Masterji opens at ten and folds the cloth at eight — "even thread rests, beta." You are wearing ${SHIRT_NAMES[curShirt()]}, ${curFit()} fit.</p>
      <button data-act="tl-shirt"><span>Stitch a ${SHIRT_NAMES[nextShirt()]} shirt (₹${SHIRT_COST})${s.lastShirt === t ? ' — stitched today' : ''}</span><small>1</small></button>
      <button data-act="tl-fit"><span>Alter the fit — go ${nextFit()} (₹${FIT_COST})${s.lastFit === t ? ' — altered today' : ''}</span><small>2</small></button>
      <button data-act="tl-talk"><span>Stand a while, hear the table talk${s.lastTalk === t ? ' — heard today' : ''}</span><small>3</small></button>
      <button data-act="tl-leave-panel"><span>Leave the needle to its queue</span><small>Esc</small></button>`);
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
      say('The cloth is folded and the machine is covered. Masterji keeps tailor hours — come back tomorrow, after ten.');
      cd = 6; closePanel(); return false;
    }
    if (worldMovedOn()) {
      say('The needle went to the next shoulder — Masterji waves the tape measure at the queue.');
      cd = 6; closePanel(); return false;
    }
    if (api.rewardsOff?.()) {
      say('Masterji stitches the air beside your sleeve, off the books. (Rewards paused — nothing marked; the table keeps its own ledger.)');
      cd = 6; closePanel(); return false;
    }
    return true;
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true;
    if (api.panelKind !== 'tailor') return false;
    const s = S(), t = todayKey();
    if (a === 'tl-leave-panel') { cd = 6; closePanel(); return true; }
    const kind = a === 'tl-shirt' ? 'shirt' : a === 'tl-fit' ? 'fit'
      : a === 'tl-talk' ? 'talk' : null;
    if (!kind) return false;
    if (!guard()) return true;
    const lastKey = kind === 'shirt' ? 'lastShirt' : kind === 'fit' ? 'lastFit' : 'lastTalk';
    if (s[lastKey] === t) {
      refuseSay(kind === 'shirt' ? 'One new shirt a day — Masterji pats the bolt. "Let this colour meet the campus first. Tomorrow we argue again."'
        : kind === 'fit' ? 'One alteration a day. The seams need a night to believe in themselves.'
        : 'You have heard today\'s table talk. The needle will have new news tomorrow; it always does.');
      return true;
    }
    const cost = kind === 'shirt' ? SHIRT_COST : kind === 'fit' ? FIT_COST : 0;
    if (cost && !(spend ?? api.spend)?.(cost)) {
      refuseSay(`That is ₹${cost} and your pockets are echoing. Masterji pretends not to hear and oils the treadle. "Tomorrow," he says, "same table."`);
      return true;
    }
    if (kind === 'shirt') {
      const nxt = nextShirt();
      s.shirts++; s.lastShirt = t; s.lastShirtIdx = nxt;
      const look = { ...(player.student?.look ?? {}), shirt: nxt };
      player.student?.apply?.(look);
      store?.set?.('look', player.student?.look ?? look);
      say(`The treadle hums, the needle runs its little railway, and you step back in ${SHIRT_NAMES[nxt]}. Masterji brushes your shoulders like a tailor in a film. "Now the plaza will notice. Walk accordingly."`);
      sound?.blip?.('cash');
    } else if (kind === 'fit') {
      const nxt = nextFit();
      s.fits++; s.lastFit = t;
      const look = { ...(player.student?.look ?? {}), fit: nxt };
      player.student?.apply?.(look);
      store?.set?.('look', player.student?.look ?? look);
      say(FIT_SAY[nxt]);
      sound?.blip?.('cash');
    } else {
      s.talks++; s.lastTalk = t;
      state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);
      say(talkToday());
      sound?.blip?.('ok');
    }
    api.gainXp(kind === 'talk' ? 6 : 4, "Masterji's Tailoring Table");
    if (state.muse?.met) api.muse?.hearTailor?.();
    cd = 6; save(); closePanel(); return true;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (api.panelKind === 'tailor') {
      const a = ['tl-shirt', 'tl-fit', 'tl-talk'][['Digit1', 'Digit2', 'Digit3'].indexOf(e.code)];
      if (a) act(a);
    }
  });

  api.onPanelClose?.(kind => {
    if (kind === 'tailor') cd = Math.max(cd, 6);
  });

  function diaryHtml() {
    syncTimeline();
    const s = S();
    const now = api.zombie?.active
      ? 'The table stays covered while the outbreak lasts — even Masterji has limits.'
      : !openHours()
      ? `The cloth is folded till ten ${hour() < 10 ? 'today' : 'tomorrow'}.`
      : busyWorld()
      ? 'The needle is running, but your day is spoken for — finish what you are in the middle of first.'
      : spentAll() ? 'Shirt, fit and table talk done. Masterji would call that a complete plaza education.'
      : `It is open now — you are wearing ${SHIRT_NAMES[curShirt()]}, ${curFit()} fit, and Masterji has opinions, if you go and stand.`;
    return `<p class="gp-note"><b>Masterji's Tailoring Table</b> — by the plaza: a treadle machine, bolts of cloth, shirts breathing on a line, and the queue that hears everything second, ten till eight. Stitch a new shirt colour for real, alter your fit, or hear the table talk. Shirts ${s.shirts}, fits ${s.fits}, table talks ${s.talks}. ${now}</p>`;
  }

  return Object.assign(tl, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = todayKey();
      if (spentAll()) return "Masterji's Tailoring Table — shirt, fit and talk done; Masterji approves";
      const left = [s.lastShirt === t ? null : 'new shirt',
        s.lastFit === t ? null : 'fit alteration',
        s.lastTalk === t ? null : 'table talk'].filter(Boolean);
      return `Masterji's Tailoring Table — ${SHIRT_NAMES[curShirt()]}, ${curFit()} fit; ${left.join(', ')} still on offer`;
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
      // The table, machine and shirt line are fixtures — they stay at
      // night; only Masterji, the queue and the needle keep hours.
      group.visible = d < 180;
      for (const f of figures) f.visible = awake;
      if (needle) needle.visible = awake;
      // Fixtures (table, cloth bolts, shirt-line poles) stay solid at
      // night; only the people's solids keep hours (run 125).
      if (!tableHandle) tableHandle = solidSpecs.filter(sp => sp[4])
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
        for (const sh of hanging)
          sh.rotation.x = Math.sin(swayT * 0.9 + sh.userData.phase) * 0.08;
        if (needle) needle.position.y = 1.02 + Math.abs(Math.sin(swayT * 6.5)) * 0.05;
      }
      if (api.panelKind === 'tailor' && worldMovedOn()) {
        say('The needle went to the next shoulder — Masterji waves the tape measure at the queue.');
        cd = Math.max(cd, 6); closePanel();
      }
      if (mode !== 'play' || busy() || dialogueBusy?.() || !awake) return;
      const onFoot = !player.vehicle && !player.seat && !player.swimming && !player.flying;
      if (d <= 8 && onFoot) seenDay = todayKey(); // already found it
      if (d < 20 && d > 8 && seenDay !== todayKey() && onFoot &&
          Math.abs(at.y - player.pos.y) < 4 && !spentAll()) {
        seenDay = todayKey();
        say('A treadle machine rattles by the plaza and shirts breathe on a line — Masterji\'s Tailoring Table is open. He has already measured your shoulders, kindly.');
      }
    },
  });
}
