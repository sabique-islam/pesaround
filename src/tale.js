import * as THREE from 'three';
import { roadClearance } from './world/placement.js';

// The Story Hour (run 116, god mandate) — every evening at dusk Muse
// keeps a story circle: lanterns, cushions, five students who drift
// in because somebody is telling something true sideways. She tells
// tonight's tale; you may listen, tell one of your own (she remembers
// the theme and weaves it into tomorrow night, once), or stand the
// circle a round of chai. A tradition, authored — life as she wishes
// it seen: people sitting in a ring, listening properly.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dayKeyOf = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const CHAI_COST = 40;
export const THEMES = ['river', 'hostel', 'star'];
const THEME_LINE = {
  river: 'a river that changed its mind',
  hostel: 'a hostel corridor at 2 a.m.',
  star: 'a star that was not in the book',
};
const TALES = [
  ['The Cartographer of Shortcuts', 'She mapped every shortcut on campus, then one evening the shortcuts started mapping her — each one shorter, each one asking a small price in memory. She paid gladly. She still arrives early, and cannot remember why she hurries.'],
  ['The Last Local to Majestic', 'The last train carried one passenger who was not on any list. The driver slowed at every station anyway, out of respect. Some people are only ever passing through, and the timetable knows it.'],
  ['A Hundred Borrowed Umbrellas', 'Every monsoon he lent his umbrella and never got it back, and every monsoon a different one waited by his door. The campus keeps its own accounts. It has never once been in debt.'],
  ['The Night the Library Hummed', 'On the quietest night of exam week the shelves hummed, very low, like a fridge full of other people\u2019s courage. Nobody mentioned it. Everybody studied a little braver.'],
  ['The Dog Who Knew the Timetable', 'He waited at the gate for the 8:10 bus for six years, though nobody he loved rode it any more. Habit is just love with nowhere to go, the circle agreed, and somebody scratched his ears.'],
  ['The Kite That Came Back', 'It snapped its string over the theatre and the whole lawn watched it go — and three days later it was folded on the crate, string mended, smelling of rain. Some things leave only to prove they can return.'],
  ['Two Cups, One Bench', 'They shared the bench every evening for a semester and never exchanged names, only news. On the last day there were three cups. Neither asked. Some friendships grow by not being counted.'],
  ['The Peacock\u2019s Feather', 'She shed it where only the still would find it, because royalty understands audiences. Whoever keeps it, the tale says, is being watched kindly by something proud.'],
  ['The Exam That Taught Itself', 'The paper was impossible and everyone knew it, so the hall did something rare: it laughed, together, and then wrote what it knew. The marks were ordinary. The laughing is what they remember.'],
  ['The Lantern Keeper', 'Every dusk she lit the path lamps one by one, though they were electric and needed nobody. Ritual is how a place says: you are expected, walk safely. The lamps, being lamps, said nothing back. They glowed.'],
];
const SITTER_COLOURS = ['#c94f2e', '#2e6fc9', '#3f9e57', '#c9a12e', '#7a4fc9'];

export function sanitizeTale(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const n = v => clamp(Math.floor(+v || 0), 0, 99999);
  const day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
  return { heard: n(r.heard), told: n(r.told), chais: n(r.chais),
    lastListen: day(r.lastListen), lastTell: day(r.lastTell), lastChai: day(r.lastChai),
    theme: THEMES.includes(r.theme) ? r.theme : '', themeDay: day(r.themeDay),
    echoedDay: day(r.echoedDay) };
}

export function createTale(deps) {
  const { scene, world, spatial, player, api, state, save, say, spend,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const rr = api.campus === 'rr';
  const todayKey = () => today?.() ?? dayKeyOf();
  const S = () => {
    const st = (state.tale ??= sanitizeTale(null));
    const t = todayKey();
    for (const k of ['lastListen', 'lastTell', 'lastChai', 'themeDay', 'echoedDay'])
      if (st[k] > t) st[k] = t;
    return st;
  };
  const hour = () => getHour?.() ?? 19.5;
  const openHours = () => { const h = hour(); return h >= 18.4 && h < 21.2; };
  const drizzle = () => api.life?.today?.().weather === 'drizzle';
  const busyWorld = () => api.zombie?.active || api.missions?.active ||
    api.lunch?.active || api.dating?.active || api.cricket?.active || api.hoops?.active ||
    api.badminton?.active || api.tabletennis?.active || api.carrom?.active ||
    api.seminar?.active || api.academics?.studying || api.academics?.exam ||
    api.adda?.active || api.washroom?.active || api.kite?.active;
  const busy = () => api.panelOpen || busyWorld();
  const spentAll = () => { const s = S(), t = todayKey();
    return s.lastListen === t && s.lastTell === t && s.lastChai === t; };
  const taleTonight = () => {
    const t = todayKey();
    let h = 0; for (const c of t) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return TALES[h % TALES.length];
  };

  function clearSpot(cx, cz, rim = 3.4) {
    for (let r = 0; r <= 24; r += 2.4) {
      const steps = r === 0 ? 1 : 10;
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2 + r * 0.7;
        const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
        // Keep the circle its own place: never on top of the shaping
        // lectern / telescope / bench / Mayura's lawn (run 117 — the
        // lectern stood 2.2 m from the centre and stole F all dusk).
        let neighbour = false;
        for (const k of ['shaping', 'stars', 'bench', 'peacock']) {
          const o = api[k]?.at;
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

  const home = (rr ? place('PES Lawn') : place('Plaza')) ??
    place('PES Lawn') ?? place('Open Air Theatre');
  const spot = home && clearSpot(home.x + (rr ? -18 : 20), home.z + (rr ? -14 : 16));
  const at = spot ? { ...spot, name: 'The Story Hour' } : null;

  let group = null; const sitters = []; const lanterns = [];
  const solidSpecs = []; let solidHandles = [];
  if (at) {
    group = new THREE.Group(); group.name = 'story-hour';
    const mat = new THREE.Mesh(new THREE.CircleGeometry(2.7, 24),
      new THREE.MeshLambertMaterial({ color: '#8a3b2e' }));
    mat.rotation.x = -Math.PI / 2; mat.position.y = 0.03; mat.receiveShadow = true; group.add(mat);
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.45, 2.7, 24),
      new THREE.MeshLambertMaterial({ color: '#d9b45c' }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04; group.add(ring);
    // Six cushions; Muse's own carries her book and waits for her.
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4;
      const cx = Math.sin(a) * 2.0, cz = Math.cos(a) * 2.0;
      const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.16, 10),
        new THREE.MeshLambertMaterial({ color: i === 0 ? '#1c4f9c' : SITTER_COLOURS[i - 1] }));
      cushion.position.set(cx, 0.08, cz); cushion.castShadow = true; group.add(cushion);
      if (i === 0) {
        const book = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.07, 0.46),
          new THREE.MeshLambertMaterial({ color: '#e8dcc0' }));
        book.position.set(cx, 0.2, cz); book.rotation.y = 0.5; group.add(book);
        continue;
      }
      // A seated listener: crossed base, torso, head that sways.
      const sitter = new THREE.Group();
      const cloth = new THREE.MeshLambertMaterial({ color: SITTER_COLOURS[i - 1] });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.3, 9), cloth);
      base.position.y = 0.28; base.castShadow = true; sitter.add(base);
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.24, 0.55, 8), cloth);
      torso.position.y = 0.68; torso.castShadow = true; sitter.add(torso);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8),
        new THREE.MeshLambertMaterial({ color: '#b07a52' }));
      head.position.y = 1.12; sitter.add(head);
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.155, 10, 6, 0, Math.PI * 2, 0, 1.5),
        new THREE.MeshLambertMaterial({ color: '#241a12' }));
      hair.position.y = 1.15; sitter.add(hair);
      solidSpecs.push([cx, cz, 0.36, 1.25]); // a seated student is solid
      sitter.position.set(cx, 0, cz);
      sitter.rotation.y = Math.atan2(-cx, -cz);
      sitter.userData.phase = i * 1.7;
      group.add(sitter); sitters.push(sitter);
    }
    // Three lanterns on short posts, warm against the dusk.
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 1.1;
      const lx = Math.sin(a) * 3.0, lz = Math.cos(a) * 3.0;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.05, 6),
        new THREE.MeshLambertMaterial({ color: '#4a3626' }));
      post.position.set(lx, 0.52, lz); post.castShadow = true; group.add(post);
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8),
        new THREE.MeshLambertMaterial({ color: '#ffb347', emissive: '#ff9a2e', emissiveIntensity: 0.9 }));
      glow.position.set(lx, 1.12, lz); group.add(glow); lanterns.push(glow);
      solidSpecs.push([lx, lz, 0.18, 1.2]);
    }
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
  }
  S();

  let cd = 0, seenDay = '', refuseCd = 0, panelDay = '';
  let seenState = state.tale, swayT = Math.random() * 10;
  function syncTimeline() {
    if (state.tale === seenState) return false;
    seenState = state.tale;
    cd = 0; seenDay = ''; refuseCd = 0; panelDay = '';
    S();
    if (api.panelKind === 'tale' || api.panelKind === 'tale-tell') closePanel();
    return true;
  }
  const tl = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  let nearestBusy = false;
  function nearest() {
    if (!at || cd > 0 || !openHours() || drizzle() || busy() || spentAll() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.8 && Math.abs(at.y - player.pos.y) < 3)) return null;
    // Neighbours yield to a closer circle by asking us (peacock since
    // run 116); answer raw while already computing, or the mutual
    // closer-check recurses until the stack gives out (run 117).
    if (nearestBusy) return { d, kind: 'tale' };
    nearestBusy = true;
    try {
      // Arm's-length residents closer than the circle win F (run 113).
      const closer = [api.critters?.nearest?.()?.d, api.street?.nearest?.()?.d,
        api.animals?.nearest?.()?.d, api.social?.nearestStudent?.()?.dist,
        api.adda?.nearest?.()?.d, api.grove?.nearest?.()?.d,
        api.wall?.nearest?.()?.d, api.radio?.nearest?.()?.d,
        api.lake?.nearest?.('watcher')?.d, api.peacock?.nearest?.()?.d,
        api.bench?.nearest?.()?.d, api.shaping?.nearest?.()?.d,
        api.stars?.nearest?.()?.d, api.fireflies?.nearest?.()?.d,
        api.parakeets?.nearest?.()?.d, api.tailor?.nearest?.()?.d, api.cobbler?.nearest?.()?.d,
        api.puncture?.nearest?.()?.d]; // closer tailor/cobbler/Puncture bench wins F (runs 125-129)
      if (closer.some(c2 => c2 != null && c2 < d)) return null;
      return { d, kind: 'tale' };
    } finally { nearestBusy = false; }
  }

  const wirePanel = () => {
    const panel = globalThis.document?.querySelector?.('.gp-panel');
    if (panel) panel.onclick = e => { const a = e.target.closest('button')?.dataset.act; if (a) act(a); };
  };

  function open() {
    syncTimeline();
    const s = S(), t = todayKey(), [title] = taleTonight();
    panelDay = t;
    openPanel('tale', `
      <h3>The Story Hour</h3>
      <p class="gp-sub">Muse's dusk circle · tonight: “${title}” · heard ${s.heard} · told ${s.told}</p>
      <p class="gp-note">Lanterns lit, cushions taken, five students pretending they were just passing. Muse keeps this hour every dusk — sit, and the day gets a story put on it.</p>
      <button data-act="tl-listen"><span>Listen to tonight's tale${s.lastListen === t ? ' — heard tonight' : ''}</span><small>1</small></button>
      <button data-act="tl-tell"><span>Tell one of your own${s.lastTell === t ? ' — told tonight' : ''}</span><small>2</small></button>
      <button data-act="tl-chai"><span>Stand the circle chai (₹${CHAI_COST})${s.lastChai === t ? ' — done tonight' : ''}</span><small>3</small></button>
      <button data-act="tl-leave-panel"><span>Leave them to the lanterns</span><small>Esc</small></button>`);
    wirePanel();
    return true;
  }

  function openTell() {
    panelDay = todayKey();
    openPanel('tale-tell', `
      <h3>Tell one of your own</h3>
      <p class="gp-sub">the circle goes quiet · Muse is listening properly</p>
      <p class="gp-note">Pick the shape of it. She will remember — and tomorrow night, listen for your thread in hers.</p>
      ${THEMES.map((th, i) => `<button data-act="tl-theme-${th}"><span>…about ${THEME_LINE[th]}</span><small>${i + 1}</small></button>`).join('')}
      <button data-act="tl-leave-panel"><span>Not tonight</span><small>Esc</small></button>`);
    wirePanel();
    return true;
  }

  function worldMovedOn() {
    const far = !at || Math.hypot(at.x - player.pos.x, at.z - player.pos.z) > 7 ||
      Math.abs(at.y - player.pos.y) > 3.5;
    return busyWorld() || far || !openHours() || drizzle() ||
      player.vehicle || player.flying || player.seat || player.swimming;
  }

  function refuseSay(msg) { if (refuseCd > 0) return; refuseCd = 4; say(msg); }

  // Shared guards for every act that lands something.
  function guard() {
    const t = todayKey();
    if (panelDay && panelDay !== t) {
      say('The lanterns have gone out on that sitting. The Story Hour keeps dusk — come back tomorrow evening.');
      cd = 6; closePanel(); return false;
    }
    if (worldMovedOn()) {
      say('The moment moved on — the circle keeps the dusk hour, and so must you.');
      cd = 6; closePanel(); return false;
    }
    if (api.rewardsOff?.()) {
      say('Muse tells it anyway, to the lanterns. (Rewards paused — nothing marked; the story keeps its own ledger.)');
      cd = 6; closePanel(); return false;
    }
    return true;
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true;
    if (api.panelKind !== 'tale' && api.panelKind !== 'tale-tell') return false;
    const s = S(), t = todayKey();
    if (a === 'tl-leave-panel') { cd = 6; closePanel(); return true; }
    if (a === 'tl-tell') {
      if (api.panelKind !== 'tale') return false;
      if (s.lastTell === t) {
        refuseSay('You have told yours tonight. The circle is still chewing on it — let it.');
        return true;
      }
      if (!guard()) return true;
      return openTell();
    }
    const theme = a.startsWith('tl-theme-') ? a.slice(9) : null;
    const kind = a === 'tl-listen' ? 'listen' : a === 'tl-chai' ? 'chai'
      : theme && THEMES.includes(theme) ? 'tell' : null;
    if (!kind) return false;
    if (kind === 'tell' && api.panelKind !== 'tale-tell') return false;
    if (kind !== 'tell' && api.panelKind !== 'tale') return false;
    const lastKey = kind === 'listen' ? 'lastListen' : kind === 'tell' ? 'lastTell' : 'lastChai';
    if (s[lastKey] === t) {
      refuseSay(kind === 'listen' ? 'You have heard tonight\u2019s tale. It is yours now; retell it badly, as is tradition.'
        : kind === 'tell' ? 'You have told yours tonight. The circle is still chewing on it — let it.'
        : 'The circle is chai\u2019d to the brim tonight. Generosity, noted and capped.');
      return true;
    }
    if (!guard()) return true;
    if (kind === 'chai' && !(spend ?? api.spend)?.(CHAI_COST)) {
      refuseSay(`A round for the circle is ₹${CHAI_COST} and your pockets are echoing. Muse covers you this once — no, she says, next time.`);
      return true;
    }
    if (kind === 'listen') {
      const [title, body] = taleTonight();
      s.heard++; s.lastListen = t;
      say(`Muse tells “${title}”. ${body}`);
      // Yesterday's theme, woven in once — she remembered.
      if (s.theme && s.themeDay && s.themeDay < t && s.echoedDay <= s.themeDay) {
        s.echoedDay = t;
        say(`And threaded through it, unmistakable: your ${s.theme} from the other night, carried into tonight's tale like she promised. The circle looks at you. You did that.`);
      }
      sound?.blip?.('ok');
    } else if (kind === 'tell') {
      s.told++; s.lastTell = t; s.theme = theme; s.themeDay = t; s.echoedDay = '';
      say(`You tell it — ${THEME_LINE[theme]} — halting at first, then not. Five students and one Muse listen the way people rarely do. "Tomorrow," Muse says, "listen for your ${theme} in mine."`);
      sound?.blip?.('ok');
    } else {
      s.chais++; s.lastChai = t;
      say('Chai all round, steam curling through the lantern light. The circle toasts you with paper cups. Stories go down better warm; everybody here knows it.');
      sound?.blip?.('cash');
    }
    api.gainXp(kind === 'chai' ? 4 : 6, 'The Story Hour');
    if (state.muse?.met) api.muse?.hearTale?.();
    cd = 6; save(); closePanel(); return true;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (api.panelKind === 'tale') {
      const a = ['tl-listen', 'tl-tell', 'tl-chai'][['Digit1', 'Digit2', 'Digit3'].indexOf(e.code)];
      if (a) act(a);
    } else if (api.panelKind === 'tale-tell') {
      const th = THEMES[['Digit1', 'Digit2', 'Digit3'].indexOf(e.code)];
      if (th) act(`tl-theme-${th}`);
    }
  });

  api.onPanelClose?.(kind => {
    if (kind === 'tale' || kind === 'tale-tell') cd = Math.max(cd, 6);
  });

  function diaryHtml() {
    syncTimeline();
    const s = S(), t = todayKey(), [title] = taleTonight();
    const now = api.zombie?.active
      ? 'No circle while the outbreak lasts — the lanterns stay dark.'
      : !openHours()
      ? 'The cushions wait for dusk — the hour is twenty-five past six to nineish.'
      : drizzle() ? 'Drizzle keeps the circle under cover tonight.'
      : spentAll() ? 'You have heard, told and chai\u2019d tonight. The lanterns approve.'
      : `It is story hour now — tonight she tells “${title}”, if you go and sit.`;
    const echo = s.theme && s.themeDay && s.themeDay < t && s.echoedDay <= s.themeDay
      ? ` Your ${s.theme} from the other night is still owed an echo — listen tonight.` : '';
    return `<p class="gp-note"><b>The Story Hour</b> — Muse's dusk circle by the ${rr ? 'lawn' : 'plaza'}: lanterns, cushions, five students, one tale a night. Listen, tell your own (she remembers the theme and weaves it into tomorrow), or stand the circle chai. Heard ${s.heard}, told ${s.told}. ${now}${echo}</p>`;
  }

  return Object.assign(tl, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = todayKey();
      if (spentAll()) return 'The Story Hour — heard, told and chai\u2019d; the lanterns approve';
      if (s.lastListen === t) return `The Story Hour — tonight's tale is yours already${s.lastTell === t ? '' : '; yours is still untold'}`;
      return `The Story Hour — Muse tells “${taleTonight()[0]}” tonight`;
    },
    interact() { if (!nearest()) return false;
      seenDay = todayKey(); return open(); },
    update(dt, mode) {
      syncTimeline();
      cd = Math.max(0, cd - dt);
      refuseCd = Math.max(0, refuseCd - dt);
      if (!at || !group) return;
      const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
      const awake = openHours() && !drizzle() && !api.zombie?.active;
      group.visible = d < 180 && awake;
      // Solids follow the visible circle (run 117): no invisible
      // lantern posts by day, no walking through seated students.
      if (awake && !solidHandles.length)
        solidHandles = solidSpecs.map(([sx, sz, r, top]) =>
          spatial.addSolid?.([at.x + sx, at.z + sz, r], at.y - 0.2, at.y + top));
      else if (!awake && solidHandles.length) {
        solidHandles.forEach(h => spatial.removeSolid?.(h));
        solidHandles = [];
      }
      swayT += dt;
      if (group.visible) {
        for (const sitter of sitters)
          sitter.rotation.x = Math.sin(swayT * 0.9 + sitter.userData.phase) * 0.05;
        lanterns.forEach((l, i) => {
          l.material.emissiveIntensity = 0.8 + Math.sin(swayT * 3.1 + i * 2.2) * 0.18;
        });
      }
      if ((api.panelKind === 'tale' || api.panelKind === 'tale-tell') && worldMovedOn()) {
        say('The moment moved on — the circle keeps the dusk hour, and so must you.');
        cd = Math.max(cd, 6); closePanel();
      }
      if (mode !== 'play' || busy() || dialogueBusy?.() || !awake) return;
      const onFoot = !player.vehicle && !player.seat && !player.swimming && !player.flying;
      if (d <= 8 && onFoot) seenDay = todayKey(); // already found it
      if (d < 20 && d > 8 && seenDay !== todayKey() && onFoot &&
          Math.abs(at.y - player.pos.y) < 4 && !spentAll()) {
        seenDay = todayKey();
        say(`By the ${rr ? 'lawn' : 'plaza'}, lanterns are lit and a circle has formed — the Story Hour. Muse is telling “${taleTonight()[0]}” tonight. Go and sit.`);
      }
    },
  });
}
