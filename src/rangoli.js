import * as THREE from 'three';
import { roadClearance } from './world/placement.js';

// The Rangoli Circle (run 100, god mandate) — a dawn threshold
// tradition Muse authored for this world: every morning before the
// first lecture, somebody has already drawn a rangoli at the plaza
// threshold (the lawn at RR) — a different pattern each day, diyas
// still lit, powder bright before the feet arrive. Help finish the
// outer ring, lay marigolds round it, or just stand and admire it,
// once a day each. Drizzle washes it away; an outbreak empties the
// threshold. Beauty for its own sake, on a schedule, like the
// parakeets keep — the campus greeting its own morning.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dayKeyOf = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const MARIGOLD_COST = 30;

export const PATTERNS = [
  { name: 'the Sun Wheel', rings: ['#e8a13a', '#c94f2e', '#f2e3c9', '#7fae5a'], dots: '#f2e3c9' },
  { name: 'the Peacock Fan', rings: ['#2e7f86', '#3a5f9e', '#7fae5a', '#e8a13a'], dots: '#c94f2e' },
  { name: 'the Lotus Pond', rings: ['#d97ba6', '#f2e3c9', '#7fae5a', '#2e7f86'], dots: '#e8a13a' },
  { name: 'the Mango Grove', rings: ['#7fae5a', '#e8a13a', '#c94f2e', '#f2e3c9'], dots: '#3a5f9e' },
  { name: 'the River Bend', rings: ['#3a5f9e', '#2e7f86', '#f2e3c9', '#d97ba6'], dots: '#e8a13a' },
  { name: 'the First Bell', rings: ['#c94f2e', '#e8a13a', '#f2e3c9', '#3a5f9e'], dots: '#7fae5a' },
  { name: 'the Night Left Over', rings: ['#5a4a8a', '#d97ba6', '#e8a13a', '#f2e3c9'], dots: '#2e7f86' },
];
export function patternFor(day) {
  const t = Date.parse(`${day}T12:00:00Z`);
  const idx = Number.isFinite(t) ? Math.floor(t / 86400000) : 0;
  return PATTERNS[((idx % PATTERNS.length) + PATTERNS.length) % PATTERNS.length];
}

export function sanitizeRangoli(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const n = v => clamp(Math.floor(+v || 0), 0, 99999);
  const day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
  return { helped: n(r.helped), marigolds: n(r.marigolds), admired: n(r.admired),
    lastHelp: day(r.lastHelp), lastMarigold: day(r.lastMarigold),
    lastAdmire: day(r.lastAdmire) };
}

export function createRangoli(deps) {
  const { scene, world, spatial, player, api, state, save, say,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const rr = api.campus === 'rr';
  const todayKey = () => today?.() ?? dayKeyOf();
  const S = () => {
    const st = (state.rangoli ??= sanitizeRangoli(null));
    // Future-dated days (clock skew / damaged save) clamp to today, or
    // today refarms and tomorrow pays again (postbox run-93 class).
    const t = todayKey();
    for (const k of ['lastHelp', 'lastMarigold', 'lastAdmire'])
      if (st[k] > t) st[k] = t;
    return st;
  };
  S();
  const hour = () => getHour?.() ?? 7.5;
  // The threshold hours: drawn before dawn, bright till the morning
  // crowd's feet have had their say.
  const awake = () => hour() >= 5.8 && hour() < 10.2;
  const drizzle = () => api.life?.today?.().weather === 'drizzle';
  const busyWorld = () => api.zombie?.active || api.missions?.active ||
    api.lunch?.active || api.dating?.active || api.cricket?.active || api.hoops?.active ||
    api.badminton?.active || api.tabletennis?.active || api.carrom?.active ||
    api.seminar?.active || api.academics?.studying || api.academics?.exam ||
    api.adda?.active || api.washroom?.active || api.kite?.active;
  const busy = () => api.panelOpen || busyWorld();
  const spent = () => {
    const s = S(), t = todayKey();
    return s.lastHelp === t && s.lastMarigold === t && s.lastAdmire === t;
  };

  function clearSpot(cx, cz) {
    for (let r = 0; r <= 24; r += 2.4) {
      const steps = r === 0 ? 1 : 10;
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2 + r * 0.7;
        const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
        const y = spatial.groundAt(x, z);
        if (spatial.solidAt?.(x, z, y + 0.5) > 0) continue;
        if (roadClearance(world, x, z).clearance < 2.6) continue;
        // The whole circle must lie clear, not just its centre: marigolds
        // reach r 2.93, so sample the rim for carriageway, solids and
        // slope — powder cannot lie flat across a bank (run 101).
        let rimClear = true;
        for (let k = 0; k < 12 && rimClear; k++) {
          const a = (k / 12) * Math.PI * 2;
          const px = x + Math.sin(a) * 2.95, pz = z + Math.cos(a) * 2.95;
          const py = spatial.groundAt(px, pz);
          if (Math.abs(py - y) > 0.35) rimClear = false;
          else if (spatial.solidAt?.(px, pz, py + 0.5) > 0) rimClear = false;
          else if (roadClearance(world, px, pz).clearance < 0.05) rimClear = false;
        }
        if (!rimClear) continue;
        const probe = { x, z };
        spatial.collide?.(probe, 1.6, y + 0.1, y + 1.8);
        if (Math.hypot(probe.x - x, probe.z - z) > 0.08) continue;
        return { x, z, y };
      }
    }
    return null;
  }

  const home = place(rr ? 'PES Lawn' : 'Plaza') ?? place('Plaza') ?? place('PES Lawn');
  const spot = home && clearSpot(home.x + 6, home.z + 6);
  const at = spot ? { ...spot, name: 'The Rangoli Circle' } : null;

  // The circle itself: powder rings and dots flat on the ground,
  // petals, and eight diyas whose flames lean in the morning air.
  // Your ring and the marigolds only exist on days you added them.
  let group = null, yourRing = null, marigoldRing = null;
  const ringMats = [], flames = [];
  let dotMat = null, shownDay = '';
  if (at) {
    group = new THREE.Group(); group.name = 'rangoli-circle';
    const flat = (geo, mat, y) => {
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true;
      group.add(m); return m;
    };
    const radii = [0.55, 1.0, 1.45, 1.9];
    radii.forEach((r, i) => {
      const mat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
      ringMats.push(mat);
      flat(new THREE.RingGeometry(r - 0.16, r, 40), mat, 0.02 + i * 0.004);
    });
    dotMat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const d = flat(new THREE.CircleGeometry(0.09, 10), dotMat, 0.045);
      d.position.x = Math.sin(a) * 1.68; d.position.z = Math.cos(a) * 1.68;
    }
    for (let i = 0; i < 8; i++) { // petals between the inner rings
      const a = (i / 8) * Math.PI * 2 + 0.39;
      const p = flat(new THREE.CircleGeometry(0.17, 10), ringMats[i % 2], 0.04);
      p.scale.set(0.6, 1.5, 1);
      p.position.x = Math.sin(a) * 1.22; p.position.z = Math.cos(a) * 1.22;
      p.rotation.z = -a;
    }
    const clay = new THREE.MeshLambertMaterial({ color: '#9a5a38' });
    const flameMat = new THREE.MeshBasicMaterial({ color: '#ffb84d' });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.06, 0.07, 10), clay);
      bowl.position.set(Math.sin(a) * 2.25, 0.04, Math.cos(a) * 2.25);
      group.add(bowl);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.13, 8), flameMat);
      flame.position.set(bowl.position.x, 0.14, bowl.position.z);
      flames.push(flame); group.add(flame);
    }
    yourRing = new THREE.Group(); yourRing.name = 'rangoli-your-ring';
    const yourMat = new THREE.MeshLambertMaterial({ color: '#f2e3c9' });
    const yr = new THREE.Mesh(new THREE.RingGeometry(2.42, 2.56, 44), yourMat);
    yr.rotation.x = -Math.PI / 2; yr.position.y = 0.03; yourRing.add(yr);
    yourRing.visible = false; group.add(yourRing);
    marigoldRing = new THREE.Group(); marigoldRing.name = 'rangoli-marigolds';
    const mari = new THREE.MeshLambertMaterial({ color: '#e8871e' });
    const mari2 = new THREE.MeshLambertMaterial({ color: '#f2c14e' });
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), i % 2 ? mari : mari2);
      f.scale.y = 0.6;
      f.position.set(Math.sin(a) * 2.85, 0.05, Math.cos(a) * 2.85);
      marigoldRing.add(f);
    }
    marigoldRing.visible = false; group.add(marigoldRing);
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
  }

  function dressCircle() {
    const t = todayKey();
    if (!group || shownDay === t) return;
    shownDay = t;
    const pat = patternFor(t);
    ringMats.forEach((m, i) => m.color.set(pat.rings[i % pat.rings.length]));
    dotMat?.color.set(pat.dots);
    const s = S();
    if (yourRing) yourRing.visible = s.lastHelp === t;
    if (marigoldRing) marigoldRing.visible = s.lastMarigold === t;
  }
  dressCircle();

  let cd = 0, seenDay = '', refuseCd = 0;
  let seenState = S();
  function syncTimeline() {
    if (state.rangoli === seenState) return false;
    seenState = S();
    cd = 0; seenDay = ''; refuseCd = 0; shownDay = '';
    dressCircle();
    if (api.panelKind === 'rangoli') closePanel();
    return true;
  }
  const rg = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  let nearestBusy = false;
  function nearest() {
    if (spent()) return null; // spent day yields F entirely (run 99 rule)
    if (!at || cd > 0 || !awake() || drizzle() || busy() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.5 && Math.abs(at.y - player.pos.y) < 3)) return null;
    if (nearestBusy) return { d };
    nearestBusy = true;
    try { // a closer barber chair wins F (run 123)
      const bd = api.barber?.nearest?.()?.d; const td2 = api.tailor?.nearest?.()?.d; // closer tailor table wins F (run 124)
      const cb2 = api.cobbler?.nearest?.()?.d; // closer cobbler mat wins F (run 126)
      const pp2 = api.puncture?.nearest?.()?.d; // closer Puncture bench wins F (run 129)
      return (bd != null && bd < d) || (td2 != null && td2 < d) || (cb2 != null && cb2 < d) || (pp2 != null && pp2 < d) ? null : { d };
    } finally { nearestBusy = false; }
  }

  const wirePanel = () => {
    const panel = globalThis.document?.querySelector?.('.gp-panel');
    if (panel) panel.onclick = e => { const a = e.target.closest('button')?.dataset.act; if (a) act(a); };
  };

  function open() {
    syncTimeline();
    const s = S(), t = todayKey(), pat = patternFor(t);
    const helped = s.lastHelp === t, mari = s.lastMarigold === t, admired = s.lastAdmire === t;
    openPanel('rangoli', `
      <h3>The Rangoli Circle</h3>
      <p class="gp-sub">today: ${pat.name} · drawn before dawn at the ${rr ? 'lawn' : 'plaza'} threshold</p>
      <p class="gp-note">Somebody is always here before the campus wakes — powder, patience, eight diyas. The outer ring is left unfinished on purpose. That part is for whoever comes first.${helped ? ' Your ring is already in it today.' : ''}${mari ? ' Your marigolds are round it.' : ''}${admired ? ' You have already stood and looked properly today.' : ''}</p>
      <button data-act="rg-help"><span>Help finish the outer ring${helped ? ' (done today)' : ''}</span><small>1</small></button>
      <button data-act="rg-marigold"><span>Lay marigolds · ₹${MARIGOLD_COST}${mari ? ' (done today)' : ''}</span><small>2</small></button>
      <button data-act="rg-admire"><span>Stand and admire it${admired ? ' (done today)' : ''}</span><small>3</small></button>
      <button data-act="rg-leave"><span>Just passing</span><small>Esc</small></button>`);
    wirePanel();
    return true;
  }

  function worldMovedOn() {
    const far = !at || Math.hypot(at.x - player.pos.x, at.z - player.pos.z) > 6.5 ||
      Math.abs(at.y - player.pos.y) > 3.5;
    return busyWorld() || far || !awake() || drizzle() ||
      player.vehicle || player.flying || player.seat || player.swimming;
  }

  function museBeside() {
    const mp = api.muse?.person?.();
    return !!(state.muse?.met && mp &&
      Math.hypot(mp.x - player.pos.x, mp.z - player.pos.z) < 14 &&
      Math.abs((mp.y ?? player.pos.y) - player.pos.y) < 4);
  }

  function refuseSay(msg) { if (refuseCd > 0) return; refuseCd = 4; say(msg); }

  const KINDS = {
    'rg-help': { key: 'lastHelp', count: 'helped', xp: 6, cost: 0,
      done: 'Your ring is already in today\u2019s circle — the threshold keeps its accounts.',
      line: beside => beside
        ? 'You kneel and pinch the last ring closed, powder under your nails. Muse crouches opposite, finishing her half without being asked. The circle holds.'
        : 'You kneel and pinch the outer ring closed, powder under your nails. Somewhere behind you, a first-year takes a photo. The circle holds.' },
    'rg-marigold': { key: 'lastMarigold', count: 'marigolds', xp: 4, cost: MARIGOLD_COST,
      done: 'Marigolds already ring it today — more would be showing off. (A little showing off is fine. Tomorrow.)',
      line: () => 'Marigolds all the way round, orange on powder. The diyas look pleased with themselves, and honestly, so do you.' },
    'rg-admire': { key: 'lastAdmire', count: 'admired', xp: 2, cost: 0,
      done: 'You have already looked properly today. It will be a different one tomorrow — that is the whole arrangement.',
      line: () => 'You stand at the edge and look properly, the way you would at a painting. It rewards it. Most mornings do, if somebody drew them first.' },
  };

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true; // stale panel click on a new timeline
    const s = S(), t = todayKey();
    if (a === 'rg-leave') { cd = 6; closePanel(); return true; }
    const kind = KINDS[a];
    if (!kind) return false;
    if (s[kind.key] === t) { refuseSay(kind.done); return true; }
    if (worldMovedOn()) {
      say('The morning moved on — the circle belongs to the early feet now.');
      cd = 6; closePanel(); return true;
    }
    if (api.rewardsOff?.()) {
      refuseSay('You look, and it is lovely, and uncounted. (Rewards paused — nothing spent, nothing marked.)');
      return true;
    }
    if (kind.cost && !api.spend?.(kind.cost)) {
      refuseSay(`Marigolds are ₹${kind.cost} and your pocket says no. Helping is free, and the ring still needs closing.`);
      return true;
    }
    s[kind.key] = t; s[kind.count]++;
    shownDay = ''; dressCircle();
    api.gainXp(kind.xp, 'the rangoli circle');
    const beside = museBeside();
    if (a === 'rg-help' && beside) api.muse?.hearRangoli?.();
    sound?.blip?.(kind.cost ? 'cash' : 'ok');
    say(kind.line(beside));
    cd = 6; save(); closePanel(); return true;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (api.panelKind !== 'rangoli') return;
    // Only labelled digits act; leave is Esc (run 99 rule).
    if (e.code === 'Digit1') act('rg-help');
    else if (e.code === 'Digit2') act('rg-marigold');
    else if (e.code === 'Digit3') act('rg-admire');
  });

  api.onPanelClose?.(kind => { if (kind === 'rangoli') cd = Math.max(cd, 6); });

  function diaryHtml() {
    syncTimeline();
    const s = S(), pat = patternFor(todayKey());
    return `<p class="gp-note"><b>The Rangoli Circle</b> — a different pattern drawn before dawn at the ${rr ? 'lawn' : 'plaza'} threshold, bright till mid-morning, washed away by drizzle. Today: ${pat.name}. ${s.helped || s.marigolds || s.admired
      ? `You have helped finish ${s.helped}, laid marigolds ${s.marigolds} time${s.marigolds === 1 ? '' : 's'} and admired ${s.admired} properly.`
      : 'The outer ring is left unfinished for whoever comes first. It could be you.'}</p>`;
  }

  return Object.assign(rg, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = todayKey(), pat = patternFor(t).name;
      if (s.lastHelp === t && s.lastMarigold === t)
        return `The Rangoli Circle — ${pat}, your ring and marigolds are in it`;
      if (s.lastHelp === t)
        return `The Rangoli Circle — ${pat}, your ring is in it today`;
      if (s.lastMarigold === t)
        return `The Rangoli Circle — ${pat}, marigolds laid, outer ring unfinished`;
      return `The Rangoli Circle — ${pat}, outer ring unfinished`;
    },
    interact() { if (!nearest()) return false; seenDay = todayKey(); return open(); },
    update(dt, mode) {
      syncTimeline();
      cd = Math.max(0, cd - dt);
      refuseCd = Math.max(0, refuseCd - dt);
      dressCircle();
      if (!at || !group) return;
      const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
      const live = awake() && !drizzle() && !api.zombie?.active;
      group.visible = live && d < 180;
      const t = player.time ?? 0;
      if (group.visible) flames.forEach((f, i) => {
        f.scale.set(1, 1 + Math.sin(t * 9 + i * 1.7) * 0.18, 1);
        f.rotation.z = Math.sin(t * 5 + i * 2.3) * 0.12;
      });
      // First sighting of the morning: the threshold announces itself.
      if (mode === 'play' && live && d < 18 && d > 7.5 &&
          Math.abs(at.y - player.pos.y) < 4 &&
          seenDay !== todayKey() && !player.vehicle && !player.seat &&
          !player.swimming && !player.flying && !busy() && !dialogueBusy?.()) {
        seenDay = todayKey();
        say(`At the ${rr ? 'lawn' : 'plaza'} threshold, today's rangoli is already drawn — ${patternFor(todayKey()).name}, diyas lit, outer ring waiting for whoever comes first.`);
      }
    },
  });
}
