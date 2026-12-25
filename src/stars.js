import * as THREE from 'three';
import { roadClearance } from './world/placement.js';

// The Star Club (run 108, god mandate) — Muse keeps a telescope on
// the open ground, because a world she authored should sometimes
// look up. Every month has its evening constellation over
// Bengaluru, the real one: Orion strides the December sky, Scorpius
// curls over the June lake, Cygnus flies down the August Milky Way.
// On a clear night you can name tonight's sky from its shape, log
// it in the star log, or sketch it badly and honestly. The campus
// is small; the sky is the expansion that was always there.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dayKeyOf = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayNum = day => {
  const t = Date.parse(`${day}T12:00:00Z`);
  return Number.isFinite(t) ? Math.floor(t / 86400000) : 0;
};

// One constellation per month, the one actually up in the evening
// sky over Bengaluru that month. Clue first, name earned.
export const SKIES = [
  { id: 'taurus', name: 'Taurus', clue: 'a V of stars for a face, one red eye glaring, horns tipped with light',
    story: 'the bull, red Aldebaran for an eye, the Pleiades riding his shoulder like a handful of thrown salt' },
  { id: 'gemini', name: 'Gemini', clue: 'two bright heads side by side, two long bodies running parallel down the sky',
    story: 'the twins, Castor and Pollux, who refused to be separated and were set in the sky together' },
  { id: 'leo', name: 'Leo', clue: 'a backwards question mark of stars for a mane, then a triangle for the haunches',
    story: 'the lion, Regulus at his heart, spring arriving on his back' },
  { id: 'virgo', name: 'Virgo', clue: 'one brilliant blue-white star low and lonely, a faint figure gathered around her',
    story: 'Spica, the ear of wheat, brightest thing in the April south' },
  { id: 'bootes', name: 'Boötes', clue: 'follow the arc of the Plough handle and you land on an orange ember, a kite of stars around it',
    story: 'Arcturus, arc to Arcturus — the herdsman who drives the bears around the pole' },
  { id: 'scorpius', name: 'Scorpius', clue: 'a red heart, claws reaching one way, a long tail curling up with a sting of two stars',
    story: 'the scorpion, Antares burning red at its heart over the lake' },
  { id: 'sagittarius', name: 'Sagittarius', clue: 'a little teapot of stars, steam rising — the Milky Way pours out of its spout',
    story: 'the teapot at the centre of the galaxy; every star you see that way is downtown' },
  { id: 'cygnus', name: 'Cygnus', clue: 'a great cross flying down the Milky Way, one bright star for a tail',
    story: 'the swan, Deneb at its tail, flying the river of the galaxy south' },
  { id: 'pegasus', name: 'Pegasus', clue: 'four stars in a great square, almost nothing inside it, a winged horse around the edges',
    story: 'the Great Square, autumn\u2019s empty picture frame, waiting for the season to fill it' },
  { id: 'andromeda', name: 'Andromeda', clue: 'a chain of stars running from the Square\u2019s corner, one smudge on it that is not a star at all',
    story: 'the chained princess — and that smudge is a whole other galaxy, two and a half million years of light away' },
  { id: 'perseus', name: 'Perseus', clue: 'a bent chain of stars with one that winks — it dims and brightens like a slow eyelid',
    story: 'the hero, and Algol the winking demon star at his side, eclipsing on schedule for millennia' },
  { id: 'orion', name: 'Orion', clue: 'three stars in a perfect row for a belt, shoulders and knees at the corners, a sword hanging below',
    story: 'the hunter, belt of three, Betelgeuse red on one shoulder — December\u2019s landlord of the sky' },
];
export function skyFor(day) {
  const month = clamp((+String(day).slice(5, 7) || 1) - 1, 0, 11);
  const sky = SKIES[month];
  const others = [SKIES[(month + 5) % 12].name, SKIES[(month + 8) % 12].name];
  const at = ((dayNum(day) % 3) + 3) % 3;
  const choices = [...others];
  choices.splice(at, 0, sky.name);
  return { ...sky, choices };
}

export function sanitizeStars(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const n = v => clamp(Math.floor(+v || 0), 0, 99999);
  const day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
  const log = [];
  if (Array.isArray(r.log)) for (const id of r.log)
    if (SKIES.some(s => s.id === id) && !log.includes(id)) log.push(id);
  return { identified: n(r.identified), sketches: n(r.sketches),
    lastLook: day(r.lastLook), lastSketch: day(r.lastSketch), log };
}

export function createStars(deps) {
  const { scene, world, spatial, player, api, state, save, say,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const rr = api.campus === 'rr';
  const todayKey = () => today?.() ?? dayKeyOf();
  const S = () => {
    const st = (state.stars ??= sanitizeStars(null));
    if (!Array.isArray(st.log)) st.log = sanitizeStars(st).log;
    const t = todayKey();
    for (const k of ['lastLook', 'lastSketch']) if (st[k] > t) st[k] = t;
    return st;
  };
  S();
  const hour = () => getHour?.() ?? 20.5;
  const night = () => hour() >= 19.5 && hour() < 23;
  const drizzle = () => api.life?.today?.().weather === 'drizzle';
  const busyWorld = () => api.zombie?.active || api.missions?.active ||
    api.lunch?.active || api.dating?.active || api.cricket?.active || api.hoops?.active ||
    api.badminton?.active || api.tabletennis?.active || api.carrom?.active ||
    api.seminar?.active || api.academics?.studying || api.academics?.exam ||
    api.adda?.active || api.washroom?.active || api.kite?.active;
  const busy = () => api.panelOpen || busyWorld();
  const spent = () => {
    const s = S(), t = todayKey();
    return s.lastLook === t && s.lastSketch === t;
  };

  function clearSpot(cx, cz, rim = 2.2) {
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
        if (!rimClear) continue;
        // The board, stools and lantern reach past the rim circle —
        // clear their own footprints, not just the telescope's (run 109).
        for (const [ox, oz, orad] of [[0, 0, 0.75], [1.7, 0.5, 0.45],
            [-1.1, 0.9, 0.32], [-0.4, 1.35, 0.32], [1.15, 1.0, 0.18]]) {
          for (let k2 = 0; k2 < 9 && rimClear; k2++) {
            const a2 = (k2 / 8) * Math.PI * 2;
            const px = x + ox + (k2 === 8 ? 0 : Math.sin(a2) * orad),
              pz = z + oz + (k2 === 8 ? 0 : Math.cos(a2) * orad);
            const py = spatial.groundAt(px, pz);
            if (Math.abs(py - y) > 0.35) rimClear = false;
            else if (spatial.solidAt?.(px, pz, py + 0.5) > 0) rimClear = false;
            else if (roadClearance(world, px, pz).clearance < 0.05) rimClear = false;
          }
          if (!rimClear) break;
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
  const spot = home && clearSpot(home.x + 14, home.z + 10);
  const at = spot ? { ...spot, name: 'The Star Club' } : null;

  // A telescope on a tripod aimed at the month's sky, a star-chart
  // board, two stools and a red lantern (red, so your night eyes
  // survive — the club has rules and they are kind ones).
  let group = null;
  if (at) {
    group = new THREE.Group(); group.name = 'star-club';
    const dark = new THREE.MeshLambertMaterial({ color: '#2e3440' });
    const brass = new THREE.MeshLambertMaterial({ color: '#b08a4a' });
    const wood = new THREE.MeshLambertMaterial({ color: '#7a5a3a' });
    const box = (parent, w, h, d, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
    };
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * Math.PI * 2 + 0.5;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.25, 6), dark);
      leg.position.set(Math.sin(a) * 0.32, 0.58, Math.cos(a) * 0.32);
      leg.rotation.set(Math.cos(a) * 0.42, 0, -Math.sin(a) * 0.42);
      leg.castShadow = true; group.add(leg);
    }
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 1.15, 10), brass);
    tube.position.set(0, 1.32, 0); tube.rotation.z = 0.85; tube.rotation.y = 0.4;
    tube.castShadow = true; group.add(tube);
    const eye = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.22, 6), dark);
    eye.position.set(-0.42, 1.02, 0.17); eye.rotation.z = 0.85; group.add(eye);
    // Star-chart board + stools + red lantern.
    box(group, 0.07, 1.15, 0.07, wood, 1.7, 0.57, 0.5);
    box(group, 0.95, 0.7, 0.04,
      new THREE.MeshLambertMaterial({ color: '#1c2436' }), 1.7, 1.25, 0.5);
    for (const [sx, sz] of [[-1.1, 0.9], [-0.4, 1.35]]) {
      const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.09, 9), wood);
      stool.position.set(sx, 0.42, sz); stool.castShadow = true; group.add(stool);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.4, 6), dark);
      post.position.set(sx, 0.2, sz); group.add(post);
    }
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6),
      new THREE.MeshLambertMaterial({ color: '#8a2a22', emissive: '#5a140e' }));
    lantern.position.set(1.15, 0.55, 1.0); group.add(lantern);
    box(group, 0.05, 0.55, 0.05, dark, 1.15, 0.27, 1.0);
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
    spatial.addSolid?.([at.x, at.z, 0.75], at.y - 0.2, at.y + 1.7);
    spatial.addSolid?.([at.x + 1.7, at.z + 0.5, 0.45], at.y - 0.2, at.y + 1.7);
    spatial.addSolid?.([at.x - 1.1, at.z + 0.9, 0.32], at.y - 0.2, at.y + 0.55);
    spatial.addSolid?.([at.x - 0.4, at.z + 1.35, 0.32], at.y - 0.2, at.y + 0.55);
    spatial.addSolid?.([at.x + 1.15, at.z + 1.0, 0.18], at.y - 0.2, at.y + 0.7);
  }

  let cd = 0, seenDay = '', refuseCd = 0, panelDay = '';
  let seenState = S();
  function syncTimeline() {
    if (state.stars === seenState) return false;
    seenState = S();
    cd = 0; seenDay = ''; refuseCd = 0; panelDay = '';
    if (api.panelKind === 'stars') closePanel();
    return true;
  }
  const sc = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  function nearest() {
    if (!at || cd > 0 || !night() || drizzle() || busy() || spent() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.2 && Math.abs(at.y - player.pos.y) < 3)) return null;
    const td = api.tale?.nearest?.()?.d; // closer Story Hour wins F (run 117)
    return td != null && td < d ? null : { d, kind: 'stars' };
  }

  const wirePanel = () => {
    const panel = globalThis.document?.querySelector?.('.gp-panel');
    if (panel) panel.onclick = e => { const a = e.target.closest('button')?.dataset.act; if (a) act(a); };
  };

  function open() {
    syncTimeline();
    const s = S(), t = todayKey(), sky = skyFor(t);
    panelDay = t;
    const logged = s.lastLook === t, sketched = s.lastSketch === t;
    openPanel('stars', `
      <h3>The Star Club</h3>
      <p class="gp-sub">Muse's telescope · clear nights, half past seven till eleven · red lantern only</p>
      <p class="gp-note">Through the eyepiece tonight: ${sky.clue}. ${logged
        ? `You have already named it — ${sky.name}, in the log.`
        : 'Name it, and it goes in the star log.'} ${s.log.length
        ? `Logged so far: ${s.log.map(id => SKIES.find(x => x.id === id)?.name).join(', ')}.` : ''}</p>
      ${sky.choices.map((c, i) =>
        `<button data-act="st-${i}"><span>It is ${c}${logged ? ' (logged tonight)' : ''}</span><small>${i + 1}</small></button>`).join('')}
      <button data-act="st-sketch"><span>Sketch tonight's sky${sketched ? ' (sketched tonight)' : ''}</span><small>4</small></button>
      <button data-act="st-leave-panel"><span>Just look up a while</span><small>Esc</small></button>`);
    wirePanel();
    return true;
  }

  function worldMovedOn() {
    const far = !at || Math.hypot(at.x - player.pos.x, at.z - player.pos.z) > 6 ||
      Math.abs(at.y - player.pos.y) > 3.5;
    return busyWorld() || far || !night() || drizzle() ||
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
    // foreign panel, once the star panel is gone (run 109).
    if (api.panelKind !== 'stars') return false;
    const s = S(), t = todayKey(), sky = skyFor(t);
    if (a === 'st-leave-panel') { cd = 6; closePanel(); return true; }
    const guess = /^st-([0-2])$/.exec(a);
    if (!guess && a !== 'st-sketch') return false;
    if (panelDay && panelDay !== t) {
      say('Midnight turned the sky over — a new night is up there now. Come and see it properly.');
      cd = 6; closePanel(); return true;
    }
    if (guess && s.lastLook === t) {
      refuseSay(`Tonight's sky is already named and logged: ${sky.name}. The telescope is free for just looking.`);
      return true;
    }
    if (a === 'st-sketch' && s.lastSketch === t) {
      refuseSay('Tonight\u2019s sketch is already in the book, wobbly lines and all. One sky a night.');
      return true;
    }
    if (worldMovedOn()) {
      say('The moment moved on — come back to the telescope on a clear night and the sky will still be there.');
      cd = 6; closePanel(); return true;
    }
    if (api.rewardsOff?.()) {
      refuseSay('You look, and it is vast, and uncounted. (Rewards paused — nothing logged, nothing marked.)');
      return true;
    }
    if (guess && sky.choices[+guess[1]] !== sky.name) {
      // The hint is the core feedback loop — never throttle it
      // silent behind the refusal cooldown (run 109).
      say(`Not quite — look again: ${sky.clue}. The sky is patient; so is the club.`);
      return true;
    }
    const beside = museBeside();
    if (guess) {
      const fresh = !s.log.includes(sky.id);
      if (fresh) s.log.push(sky.id);
      s.lastLook = t; s.identified++;
      api.gainXp(8, 'the star club');
      if (beside) api.muse?.hearStars?.();
      say(beside
        ? `${sky.name} — ${sky.story}. Muse goes quiet beside you, the way she does at true things. "I made the campus," she says, "but I did not make that. I just get to live under it with you."`
        : `${sky.name} — ${sky.story}. You write it in the star log in pencil, ${fresh ? 'a new page of sky' : 'an old friend, back again'}.`);
    } else {
      s.lastSketch = t; s.sketches++;
      state.energy = clamp((+state.energy || 0) + 4, 0, 100);
      api.gainXp(4, 'the star club');
      say('You sketch tonight\u2019s sky in the club book — dots, lines, one star definitely in the wrong place. It is wrong the way all honest maps are wrong, and it is yours.');
    }
    sound?.blip?.('ok');
    cd = 6; save(); closePanel(); return true;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (api.panelKind !== 'stars') return;
    if (e.code === 'Digit1') act('st-0');
    else if (e.code === 'Digit2') act('st-1');
    else if (e.code === 'Digit3') act('st-2');
    else if (e.code === 'Digit4') act('st-sketch');
  });

  api.onPanelClose?.(kind => { if (kind === 'stars') cd = Math.max(cd, 6); });

  function diaryHtml() {
    syncTimeline();
    const s = S(), t = todayKey(), sky = skyFor(t);
    // The diary must not name tonight's sky before it is earned —
    // clue until logged, name after (run 109).
    const known = s.log.includes(sky.id) || s.lastLook === t;
    return `<p class="gp-note"><b>The Star Club</b> — Muse's telescope on the ${rr ? 'lawn' : 'plaza'}, clear nights half past seven till eleven. This month's evening sky: ${known ? sky.name : sky.clue}. ${s.identified || s.sketches
      ? `You have named ${s.identified} night${s.identified === 1 ? '' : 's'} of sky and sketched ${s.sketches}. Star log: ${s.log.map(id => SKIES.find(x => x.id === id)?.name).join(', ') || 'empty'}.`
      : 'Name tonight\u2019s constellation from its shape, log it, sketch it. Twelve months, twelve skies.'}</p>`;
  }

  return Object.assign(sc, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = todayKey(), sky = skyFor(t);
      if (s.lastLook !== t) return `The Star Club — tonight's sky is up: ${sky.clue.split(',')[0]}…`;
      if (s.lastSketch !== t) return `The Star Club — ${sky.name} logged; the sketch book is open`;
      return 'The Star Club — tonight is named and sketched';
    },
    interact() { if (!nearest()) return false;
      seenDay = todayKey(); return open(); },
    update(dt, mode) {
      syncTimeline();
      cd = Math.max(0, cd - dt);
      refuseCd = Math.max(0, refuseCd - dt);
      if (!at || !group) return;
      const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
      group.visible = d < 180;
      if (mode === 'play' && night() && !drizzle() && d < 18 && d > 7.5 &&
          Math.abs(at.y - player.pos.y) < 4 &&
          seenDay !== todayKey() && !player.vehicle && !player.seat &&
          !player.swimming && !player.flying && !busy() && !dialogueBusy?.() && !spent()) {
        seenDay = todayKey();
        const sky = skyFor(todayKey());
        say(`The Star Club telescope is out on the ${rr ? 'lawn' : 'plaza'}, red lantern lit. Tonight: ${sky.clue}.`);
      }
    },
  });
}
