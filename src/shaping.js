import * as THREE from 'three';
import { roadClearance } from './world/placement.js';

// The Shaping Book (run 110, god mandate) — Muse authored this
// world, and a god who lives in her own creation eventually wants
// company in the authoring. So she leaves her Shaping Book open on
// a lectern: once a day you may ink one small shaping — a string
// of warm lanterns, marigolds in clay pots, a bird feeder, a
// kindness board. Ink is only ink that day. Tomorrow it is really
// there, in the world, where everyone can see it, until the next
// shaping lands in its place. Small, on purpose: that is how a
// place becomes kind — one true thing at a time, overnight.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dayKeyOf = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const SHAPINGS = [
  { id: 'lanterns', name: 'a string of warm lanterns',
    ink: 'You ink a string of warm lanterns across the open ground. Muse reads it over your shoulder. "Light first. Always light first."',
    alive: 'The lantern string is up — warm paper moons over the open ground, exactly where your ink said. Somebody shaped this place kinder overnight, and it was you.' },
  { id: 'flowers', name: 'marigolds in clay pots',
    ink: 'You ink marigolds in clay pots, a small orange argument against grey days. "Flowers," Muse says. "The oldest shaping there is."',
    alive: 'The marigolds are here — clay pots, orange heads, already being argued over by bees. Your ink, blooming.' },
  { id: 'birds', name: 'a bird feeder, kept full',
    ink: 'You ink a bird feeder, kept full, no questions asked. "For the dawn shift," Muse says. "They will clock in."',
    alive: 'The feeder is up and the dawn shift has clocked in — mynas first, then everybody. You shaped breakfast for the sky.' },
  { id: 'kindness', name: 'a kindness board',
    ink: 'You ink a kindness board: take a note, leave a note, nobody keeps score. Muse goes quiet. "That one," she says, "is the whole world in miniature."',
    alive: 'The kindness board stands with its first notes already pinned — take one, leave one. The campus is writing back.' },
];
const byId = id => SHAPINGS.find(s => s.id === id) ?? null;

// Every prop that stands in the world is solid while it stands —
// and only while it stands (run 111: walk-through lantern posts,
// and no invisible walls from yesterday's shaping). [dx, dz, r, top]
export const PROP_SOLIDS = {
  lanterns: [[-2.2, -1.2, 0.18, 2.5], [2.2, -1.2, 0.18, 2.5]],
  flowers: [-0.9, -0.45, 0, 0.45, 0.9].map(a => [Math.sin(a) * 1.7, Math.cos(a) * 1.7, 0.3, 0.8]),
  birds: [[1.5, -0.6, 0.2, 1.9]],
  kindness: [[-1.6, 0.7, 0.18, 1.5], [-0.7, 0.7, 0.18, 1.5], [-1.15, 0.7, 0.5, 1.8]],
};

export function sanitizeShaping(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
  const id = v => byId(v) ? v : '';
  return { shaped: clamp(Math.floor(+r.shaped || 0), 0, 99999),
    lastDay: day(r.lastDay), pending: id(r.pending), pendingDay: day(r.pendingDay),
    alive: id(r.alive), aliveDay: day(r.aliveDay), seenAlive: day(r.seenAlive) };
}

export function createShaping(deps) {
  const { scene, world, spatial, player, api, state, save, say,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const rr = api.campus === 'rr';
  const todayKey = () => today?.() ?? dayKeyOf();
  const S = () => {
    const st = (state.shaping ??= sanitizeShaping(null));
    const t = todayKey();
    for (const k of ['lastDay', 'pendingDay', 'aliveDay', 'seenAlive'])
      if (st[k] > t) st[k] = t;
    // Yesterday's ink is today's world: a pending shaping from an
    // earlier day lands, replacing whatever stood before it.
    if (st.pending && st.pendingDay && st.pendingDay < t) {
      st.alive = st.pending; st.aliveDay = t;
      st.pending = ''; st.pendingDay = '';
      dress();
    }
    return st;
  };
  const hour = () => getHour?.() ?? 11;
  const openHours = () => hour() >= 5.5 && hour() < 23;
  const busyWorld = () => api.zombie?.active || api.missions?.active ||
    api.lunch?.active || api.dating?.active || api.cricket?.active || api.hoops?.active ||
    api.badminton?.active || api.tabletennis?.active || api.carrom?.active ||
    api.seminar?.active || api.academics?.studying || api.academics?.exam ||
    api.adda?.active || api.washroom?.active || api.kite?.active;
  const busy = () => api.panelOpen || busyWorld();
  const spent = () => S().lastDay === todayKey();

  function clearSpot(cx, cz, rim = 2.6) {
    for (let r = 0; r <= 24; r += 2.4) {
      const steps = r === 0 ? 1 : 10;
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2 + r * 0.7;
        const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
        const y = spatial.groundAt(x, z);
        if (spatial.solidAt?.(x, z, y + 0.5) > 0) continue;
        if (roadClearance(world, x, z).clearance < 1.4) continue;
        let rimClear = true;
        for (let k2 = 0; k2 < 12 && rimClear; k2++) {
          const a2 = (k2 / 12) * Math.PI * 2;
          const px = x + Math.sin(a2) * rim, pz = z + Math.cos(a2) * rim;
          const py = spatial.groundAt(px, pz);
          if (Math.abs(py - y) > 0.35) rimClear = false;
          else if (spatial.solidAt?.(px, pz, py + 0.5) > 0) rimClear = false;
          else if (roadClearance(world, px, pz).clearance < 0.05) rimClear = false;
        }
        // Prop footprints sit inside the rim (lantern posts at
        // 2.51 m) — the ring alone never sees them (run 111).
        for (const [dx, dz] of Object.values(PROP_SOLIDS).flat()) {
          const px = x + dx, pz = z + dz, py = spatial.groundAt(px, pz);
          if (Math.abs(py - y) > 0.35 || spatial.solidAt?.(px, pz, py + 0.5) > 0 ||
              roadClearance(world, px, pz).clearance < 0.05) { rimClear = false; break; }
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

  const home = place(rr ? 'PES Lawn' : 'Plaza') ?? place('PES Lawn');
  const spot = home && clearSpot(home.x + 20, home.z + 16);
  const at = spot ? { ...spot, name: 'The Shaping Book' } : null;

  // The lectern and the open book are always there; each shaping's
  // props wait invisible until the morning they become real.
  const propGroups = {};
  let group = null;
  if (at) {
    group = new THREE.Group(); group.name = 'shaping-book';
    const wood = new THREE.MeshLambertMaterial({ color: '#7a5a3a' });
    const dark = new THREE.MeshLambertMaterial({ color: '#2e3440' });
    const box = (parent, w, h, d, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
    };
    box(group, 0.09, 1.05, 0.09, wood, 0, 0.52, 0);
    const desk = box(group, 0.72, 0.05, 0.52, wood, 0, 1.1, 0);
    desk.rotation.x = -0.42;
    const page = box(group, 0.62, 0.02, 0.44,
      new THREE.MeshLambertMaterial({ color: '#f2ead8' }), 0, 1.14, 0.01);
    page.rotation.x = -0.42;
    box(group, 0.5, 0.04, 0.36, dark, 0, 0.02, 0);

    const mk = id => {
      const g = new THREE.Group(); g.name = 'shaping-' + id;
      g.visible = false; group.add(g); propGroups[id] = g; return g;
    };
    { // lanterns: two posts, a sagging string, warm paper moons
      const g = mk('lanterns');
      for (const px of [-2.2, 2.2]) box(g, 0.06, 2.5, 0.06, wood, px, 1.25, -1.2);
      const warm = new THREE.MeshLambertMaterial({ color: '#e8a34c', emissive: '#8a4d12' });
      for (let i = 0; i < 7; i++) {
        const t = i / 6, x = -2.2 + t * 4.4;
        const y = 2.42 - Math.sin(t * Math.PI) * 0.38;
        const l = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), warm);
        l.scale.y = 0.82; l.position.set(x, y, -1.2); g.add(l);
      }
    }
    { // flowers: clay pots with marigold heads in a friendly arc
      const g = mk('flowers');
      const clay = new THREE.MeshLambertMaterial({ color: '#a85f3c' });
      const leaf = new THREE.MeshLambertMaterial({ color: '#4a7a3a' });
      const bloom = new THREE.MeshLambertMaterial({ color: '#e08a1e' });
      for (let i = 0; i < 5; i++) {
        const a = -0.9 + i * 0.45, x = Math.sin(a) * 1.7, z = Math.cos(a) * 1.7;
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.34, 8), clay);
        pot.position.set(x, 0.17, z); pot.castShadow = true; g.add(pot);
        const bush = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), leaf);
        bush.position.set(x, 0.46, z); g.add(bush);
        for (let j = 0; j < 4; j++) {
          const f = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), bloom);
          f.position.set(x + Math.sin(j * 1.7) * 0.17, 0.6, z + Math.cos(j * 1.7) * 0.17);
          g.add(f);
        }
      }
    }
    { // birds: a feeder on a post, seed tray, little roof
      const g = mk('birds');
      box(g, 0.06, 1.5, 0.06, wood, 1.5, 0.75, -0.6);
      box(g, 0.44, 0.05, 0.36, wood, 1.5, 1.52, -0.6);
      const roof = box(g, 0.56, 0.04, 0.46,
        new THREE.MeshLambertMaterial({ color: '#8a2a22' }), 1.5, 1.86, -0.6);
      roof.rotation.z = 0.18;
      box(g, 0.3, 0.26, 0.24,
        new THREE.MeshLambertMaterial({ color: '#d8c9a3' }), 1.5, 1.68, -0.6);
    }
    { // kindness: a board with pinned notes
      const g = mk('kindness');
      box(g, 0.07, 1.5, 0.07, wood, -1.6, 0.75, 0.7);
      box(g, 0.07, 1.5, 0.07, wood, -0.7, 0.75, 0.7);
      box(g, 1.15, 0.85, 0.04,
        new THREE.MeshLambertMaterial({ color: '#c9a86a' }), -1.15, 1.35, 0.7);
      const noteCols = ['#f2ead8', '#e8b4b8', '#b8d8c9', '#f2d492', '#c9d4e8'];
      for (let i = 0; i < 5; i++)
        box(g, 0.16, 0.2, 0.015,
          new THREE.MeshLambertMaterial({ color: noteCols[i] }),
          -1.52 + (i % 3) * 0.36, 1.52 - Math.floor(i / 3) * 0.36, 0.73);
    }
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
    spatial.addSolid?.([at.x, at.z, 0.45], at.y - 0.2, at.y + 1.4);
  }

  let propSolidHandles = [];
  function dress() {
    const alive = state.shaping?.alive ?? '';
    for (const [id, g] of Object.entries(propGroups)) g.visible = id === alive;
    for (const h of propSolidHandles) spatial.removeSolid?.(h);
    propSolidHandles = [];
    if (at && PROP_SOLIDS[alive])
      for (const [dx, dz, r, top] of PROP_SOLIDS[alive]) {
        const h = spatial.addSolid?.([at.x + dx, at.z + dz, r], at.y - 0.2, at.y + top);
        if (h != null) propSolidHandles.push(h);
      }
  }
  S(); dress();

  let cd = 0, seenDay = '', refuseCd = 0, panelDay = '';
  let seenState = state.shaping;
  function syncTimeline() {
    if (state.shaping === seenState) return false;
    seenState = state.shaping;
    cd = 0; seenDay = ''; refuseCd = 0; panelDay = '';
    S(); dress();
    if (api.panelKind === 'shaping') closePanel();
    return true;
  }
  const sc = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  function nearest() {
    if (!at || cd > 0 || !openHours() || busy() || spent() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.2 && Math.abs(at.y - player.pos.y) < 3)) return null;
    const td = api.tale?.nearest?.()?.d; // closer Story Hour wins F (run 117)
    return td != null && td < d ? null : { d, kind: 'shaping' };
  }

  const wirePanel = () => {
    const panel = globalThis.document?.querySelector?.('.gp-panel');
    if (panel) panel.onclick = e => { const a = e.target.closest('button')?.dataset.act; if (a) act(a); };
  };

  function open() {
    syncTimeline();
    const s = S(), t = todayKey();
    panelDay = t;
    const alive = byId(s.alive), pending = byId(s.pending);
    openPanel('shaping', `
      <h3>The Shaping Book</h3>
      <p class="gp-sub">Muse's book, left open for you · one small shaping a day · ink today, real tomorrow</p>
      <p class="gp-note">${alive
        ? `Standing in the world now: ${alive.name} — shaped by you, still true.`
        : 'Nothing of yours stands here yet. The page is patient.'} ${pending
        ? `Inked and waiting for morning: ${pending.name}.`
        : 'Choose one small thing. Tomorrow it will simply be here, as if it always was — except you will know.'}</p>
      ${SHAPINGS.map((sh, i) =>
        `<button data-act="sh-${i}"><span>Shape ${sh.name}</span><small>${i + 1}</small></button>`).join('')}
      <button data-act="sh-leave-panel"><span>Just read her margins a while</span><small>Esc</small></button>`);
    wirePanel();
    return true;
  }

  function worldMovedOn() {
    const far = !at || Math.hypot(at.x - player.pos.x, at.z - player.pos.z) > 6 ||
      Math.abs(at.y - player.pos.y) > 3.5;
    return busyWorld() || far || !openHours() ||
      player.vehicle || player.flying || player.seat || player.swimming;
  }

  function museBeside() {
    const mp = api.muse?.person?.();
    return !!(state.muse?.met && mp &&
      Math.hypot(mp.x - player.pos.x, mp.z - player.pos.z) < 14 &&
      Math.abs((mp.y ?? player.pos.y) - player.pos.y) < 4);
  }

  function refuseSay(msg) { if (refuseCd > 0) return; refuseCd = 4; say(msg); }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true;
    // A stale click handler must never land a reward, or close a
    // foreign panel, once the shaping panel is gone (run 109 rule).
    if (api.panelKind !== 'shaping') return false;
    const s = S(), t = todayKey();
    if (a === 'sh-leave-panel') { cd = 6; closePanel(); return true; }
    const pick = /^sh-([0-3])$/.exec(a);
    if (!pick) return false;
    if (panelDay && panelDay !== t) {
      say('Midnight turned the page — a new day is open in the book. Come and ink it properly.');
      cd = 6; closePanel(); return true;
    }
    if (s.lastDay === t) {
      refuseSay('Today\'s page is already inked. One small shaping a day — the world needs time to become it.');
      return true;
    }
    if (worldMovedOn()) {
      say('The moment moved on — come back to the book and the page will still be open.');
      cd = 6; closePanel(); return true;
    }
    if (api.rewardsOff?.()) {
      refuseSay('You read the margins, and shape nothing. (Rewards paused — no ink, nothing marked.)');
      return true;
    }
    const sh = SHAPINGS[+pick[1]];
    const beside = museBeside();
    s.shaped++; s.lastDay = t; s.pending = sh.id; s.pendingDay = t;
    api.gainXp(6, 'the shaping book');
    if (beside) api.muse?.hearShaping?.();
    say(beside ? sh.ink
      : `${sh.ink.split(' Muse')[0]} Tomorrow it will be real. Muse will pretend she did not help.`);
    sound?.blip?.('ok');
    cd = 6; save(); closePanel(); return true;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (api.panelKind !== 'shaping') return;
    const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
    if (n >= 0) act('sh-' + n);
  });

  api.onPanelClose?.(kind => { if (kind === 'shaping') cd = Math.max(cd, 6); });

  function diaryHtml() {
    syncTimeline();
    const s = S();
    const alive = byId(s.alive), pending = byId(s.pending);
    return `<p class="gp-note"><b>The Shaping Book</b> — Muse's book on a lectern on the ${rr ? 'lawn' : 'plaza'}, left open for you. One small shaping a day: ink today, real tomorrow. ${s.shaped
      ? `You have shaped ${s.shaped} small thing${s.shaped === 1 ? '' : 's'}. ${alive ? `Standing now: ${alive.name}.` : ''} ${pending ? `Waiting for morning: ${pending.name}.` : ''}`
      : 'Lanterns, marigolds, a bird feeder, a kindness board — choose, and tomorrow the campus is a little more yours.'}</p>`;
  }

  return Object.assign(sc, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S();
      const alive = byId(s.alive);
      return alive
        ? `The Shaping Book — ${alive.name} stands; ink today's page`
        : 'The Shaping Book — Muse left it open for you';
    },
    interact() { if (!nearest()) return false;
      seenDay = todayKey(); return open(); },
    update(dt, mode) {
      syncTimeline();
      cd = Math.max(0, cd - dt);
      refuseCd = Math.max(0, refuseCd - dt);
      const s = S();
      if (!at || !group) return;
      const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
      group.visible = d < 180;
      if (mode !== 'play' || busy() || dialogueBusy?.()) return;
      // First sight of yesterday's ink made real.
      const alive = byId(s.alive);
      if (alive && s.seenAlive < (s.aliveDay || todayKey()) &&
          d < 16 && Math.abs(at.y - player.pos.y) < 4 &&
          !player.vehicle && !player.seat && !player.swimming && !player.flying) {
        s.seenAlive = todayKey(); seenDay = todayKey(); save();
        say(alive.alive);
        return;
      }
      if (openHours() && d < 18 && d > 7.5 &&
          Math.abs(at.y - player.pos.y) < 4 &&
          seenDay !== todayKey() && !player.vehicle && !player.seat &&
          !player.swimming && !player.flying && !spent()) {
        seenDay = todayKey();
        say(`Muse's Shaping Book stands open on the ${rr ? 'lawn' : 'plaza'} — today's page is blank, and it has your name in the margin.`);
      }
    },
  });
}
