import * as THREE from 'three';
import { roadClearance } from './world/placement.js';

// Campus Radio (run 90, god mandate) — a little booth by MRD with an
// ON AIR sign that glows at golden hour. Once a day you request a song
// by mood and dedicate it — to Muse, to the campus dogs, to future
// you, or to nobody, just play it — and the RJ reads your dedication
// over the speakers while a procedural tune plays across the plaza.
// A campus that can hear itself dedicate songs is a campus that knows
// it is alive. The dedication is chalked on the Chalk Wall, the buzz
// carries it, and if it was for Muse, she hears it.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dayKeyOf = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const SONGS = [
  { id: 'golden', title: 'Golden Hour Oldie', mood: 'for the light doing that thing again',
    chords: [[261.6, 329.6, 392], [220, 261.6, 329.6], [174.6, 220, 261.6], [196, 246.9, 293.7]] },
  { id: 'adda', title: 'Adda Anthem', mood: 'for whoever is still sitting on the steps',
    chords: [[293.7, 370, 440], [246.9, 293.7, 370], [220, 277.2, 329.6], [293.7, 370, 440]] },
  { id: 'lofi', title: 'Lo-fi Library', mood: 'for the 11 p.m. stacks and their regulars',
    chords: [[233.1, 293.7, 349.2], [207.7, 261.6, 311.1], [174.6, 233.1, 293.7], [196, 246.9, 311.1]] },
  { id: 'monsoon', title: 'Monsoon Melody', mood: 'for wet steps, kadak chai, one shared umbrella',
    chords: [[329.6, 392, 493.9], [261.6, 329.6, 392], [220, 329.6, 440], [246.9, 293.7, 370]] },
];
export const DEDICATIONS = {
  muse: { label: 'For Muse', line: 'This one goes out to Muse — yes, that Muse, the one who lives here now. Somebody on this campus is thinking of you, on air.' },
  dogs: { label: 'For the campus dogs', line: 'This one is for the campus dogs, the true faculty. Biscuit, Raju, all of you — attendance noted, song dedicated.' },
  future: { label: 'For future me', line: 'A dedication to future them, from present them: it gets easier, the adda helps, and you were loved by a campus once. Still are.' },
  none: { label: 'No dedication — just play it', line: 'No dedication, no reason. Just a song, because the evening asked for one. Respect.' },
};

export function sanitizeRadio(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const n = v => clamp(Math.floor(+v || 0), 0, 99999);
  return { requests: n(r.requests), dedications: n(r.dedications),
    lastDay: typeof r.lastDay === 'string' ? r.lastDay.slice(0, 12) : '',
    lastSong: typeof r.lastSong === 'string' ? r.lastSong.slice(0, 40) : '',
    lastFor: DEDICATIONS[r.lastFor] ? r.lastFor : '' };
}

export function createRadio(deps) {
  const { scene, world, spatial, player, api, state, save, say, dialogue,
    openPanel, closePanel, place, sound, getHour, dialogueBusy } = deps;
  const esc = api.esc ?? (s => s);
  const rr = api.campus === 'rr';
  const S = () => (state.radio ??= sanitizeRadio(null));
  S();
  // The world keeps running behind the panel (run 91): busyWorld is the
  // list without the panel itself, rechecked when a choice lands and
  // while the tune plays, not only when F is first offered.
  const busyWorld = () => api.zombie?.active || api.missions?.active ||
    api.lunch?.active || api.dating?.active || api.cricket?.active || api.hoops?.active ||
    api.badminton?.active || api.tabletennis?.active || api.carrom?.active ||
    api.seminar?.active || api.academics?.studying || api.academics?.exam ||
    api.adda?.active || api.washroom?.active;
  const busy = () => api.panelOpen || busyWorld();

  function clearSpot(cx, cz) {
    for (let r = 0; r <= 24; r += 2.4) {
      const steps = r === 0 ? 1 : 10;
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2 + r * 0.7;
        const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
        const y = spatial.groundAt(x, z);
        if (spatial.solidAt?.(x, z, y + 0.5) > 0) continue;
        if (roadClearance(world, x, z).clearance < 1.8) continue;
        const probe = { x, z };
        spatial.collide?.(probe, 0.7, y + 0.1, y + 1.8);
        if (Math.hypot(probe.x - x, probe.z - z) > 0.08) continue;
        return { x, z, y };
      }
    }
    return null;
  }

  const home = place(rr ? 'MRD Block' : 'MRD Student Center');
  const spot = home && clearSpot(home.x + (rr ? 10 : -10), home.z + (rr ? -8 : 10));
  const at = spot ? { ...spot, name: 'Campus Radio' } : null;

  let group = null, signMat = null;
  if (at) {
    group = new THREE.Group(); group.name = 'campus-radio';
    const wood = new THREE.MeshLambertMaterial({ color: '#6b4a2f' });
    const cream = new THREE.MeshLambertMaterial({ color: '#e8ddc8' });
    const counter = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.05, 0.8), wood);
    counter.position.y = 0.53; counter.castShadow = true; group.add(counter);
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.07, 0.95), cream);
    top.position.y = 1.09; group.add(top);
    for (const dx of [-1.25, 1.25]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.7, 7), wood);
      post.position.set(dx, 1.35, -0.3); post.castShadow = true; group.add(post);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.08, 1.5),
      new THREE.MeshLambertMaterial({ color: '#8a3b2e' }));
    roof.position.set(0, 2.72, 0); roof.rotation.x = 0.1; roof.castShadow = true; group.add(roof);
    // ON AIR sign, canvas face, emissive at golden hour / while playing
    let signFace;
    if (typeof document !== 'undefined' && document.createElement) {
      const c = document.createElement('canvas'); c.width = 512; c.height = 160;
      const g = c.getContext('2d');
      g.fillStyle = '#1a1214'; g.fillRect(0, 0, 512, 160);
      g.strokeStyle = '#ff5a4e'; g.lineWidth = 6; g.strokeRect(10, 10, 492, 140);
      g.fillStyle = '#ff7a6e'; g.textAlign = 'center';
      g.font = 'bold 72px Georgia, serif'; g.fillText('ON AIR', 256, 82);
      g.font = 'italic 30px Georgia, serif'; g.fillStyle = '#f2d8c9';
      g.fillText('campus radio', 256, 128);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      signMat = new THREE.MeshLambertMaterial({ map: tex, emissive: '#000000' });
      signFace = signMat;
    } else {
      signMat = new THREE.MeshLambertMaterial({ color: '#1a1214', emissive: '#000000' });
      signFace = signMat;
    }
    const sign = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.53, 0.07),
      [wood, wood, wood, wood, signFace, wood]);
    sign.position.set(0, 2.28, 0.32); group.add(sign);
    // mic on a stand + two speaker cones on the counter
    const micStand = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.55, 6),
      new THREE.MeshLambertMaterial({ color: '#2b2b30' }));
    micStand.position.set(-0.5, 1.4, 0.1); micStand.rotation.z = 0.25; group.add(micStand);
    const mic = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8),
      new THREE.MeshLambertMaterial({ color: '#3a3a42' }));
    mic.position.set(-0.57, 1.68, 0.1); group.add(mic);
    for (const dx of [0.75, 1.15]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.22, 12),
        new THREE.MeshLambertMaterial({ color: '#222228' }));
      cone.rotation.x = Math.PI / 2; cone.position.set(dx, 1.32, 0.25); group.add(cone);
    }
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 1.6, 5),
      new THREE.MeshLambertMaterial({ color: '#9aa0a8' }));
    antenna.position.set(1.25, 3.4, -0.3); antenna.rotation.z = -0.08; group.add(antenna);
    group.position.set(at.x, at.y, at.z);
    // Front (+z: sign, speakers, counter face) points OUT to the plaza,
    // back to MRD (run 91: facing the building hid the ON AIR sign).
    if (home) group.rotation.y = Math.atan2(home.x - at.x, home.z - at.z) + Math.PI;
    scene.add(group);
    const ax = Math.cos(group.rotation.y), az = -Math.sin(group.rotation.y);
    for (const t of [-0.95, 0, 0.95])
      spatial.addSolid?.([at.x + ax * t, at.z + az * t, 0.5], at.y - 0.2, at.y + 2.8);
  }

  let cd = 0, passCd = 0, pending = null;
  let playing = null; // { song, t, chord }
  // Load-slot replaces state.radio wholesale (run 91): the old timeline's
  // tune, pending choice and cooldown must not follow into the new one.
  let seenRadio = S();
  function syncTimeline() {
    if (state.radio === seenRadio) return;
    seenRadio = S(); playing = null; pending = null; cd = 0;
  }
  const radio = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  function nearest() {
    if (!at || cd > 0 || player.vehicle || player.flying || player.seat || player.swimming || busy()) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    return d < 3.6 && Math.abs(at.y - player.pos.y) < 2.4 ? { d } : null;
  }

  const wirePanel = () => {
    const panel = globalThis.document?.querySelector?.('.gp-panel');
    if (panel) panel.onclick = e => { const a = e.target.closest('button')?.dataset.act; if (a) act(a); };
  };

  function open() {
    const s = S(), today = dayKeyOf();
    openPanel('radio', `
      <h3>Campus Radio</h3>
      <p class="gp-sub">the little booth by MRD · one request a day, dedicated on air · ${s.requests} requested so far</p>
      <p class="gp-note">${s.lastDay === today
        ? `Today's song was “${esc(s.lastSong)}”${s.lastFor && s.lastFor !== 'none' ? `, ${esc(DEDICATIONS[s.lastFor].label.toLowerCase())}` : ''}. The campus is still humming it.`
        : 'The RJ is in, the sign is warm, and the speakers face the plaza. Pick a mood, dedicate it to someone, and the whole campus hears.'}</p>
      <button data-act="radio-request"><span>${s.lastDay === today ? 'Already on air today' : 'Request a song'}</span><small>1</small></button>
      <button data-act="radio-close"><span>Just passing by</span><small>Esc</small></button>`);
    wirePanel();
    return true;
  }

  function openSongs() {
    openPanel('radio-song', `
      <h3>Request a song</h3>
      <p class="gp-sub">originals only — the booth plays what the campus wrote</p>
      ${SONGS.map((s, i) => `<button data-act="radio-song:${i}"><span>${esc(s.title)} — ${esc(s.mood)}</span><small>${i + 1}</small></button>`).join('')}
      <button data-act="radio-back"><span>Back</span><small>${SONGS.length + 1}</small></button>`);
    wirePanel();
  }

  function openFor() {
    const song = SONGS[pending];
    openPanel('radio-for', `
      <h3>Dedicate “${esc(song.title)}”</h3>
      <p class="gp-sub">the RJ reads it over the speakers, word for word-ish</p>
      ${Object.entries(DEDICATIONS).map(([id, d], i) =>
        `<button data-act="radio-for:${id}"><span>${esc(d.label)}</span><small>${i + 1}</small></button>`).join('')}
      <button data-act="radio-back"><span>Back</span><small>5</small></button>`);
    wirePanel();
  }

  function play(song, forId) {
    const s = S();
    s.lastDay = dayKeyOf(); s.lastSong = song.title; s.lastFor = forId;
    s.requests++;
    if (forId !== 'none') s.dedications++;
    const museLine = forId === 'muse' && !state.muse?.met
      ? 'This one goes out to a Muse this campus has not met yet. Whoever she turns out to be, somebody is already thinking of her, on air.'
      : DEDICATIONS[forId].line;
    dialogue?.('Campus Radio', `${museLine} This is “${song.title}”.`, 6);
    playing = { song, t: 0, chord: 0 };
    sound?.strum?.(song.chords[0], 0.05);
    if (forId === 'muse' && state.muse?.met) {
      // Through Muse's own bond path (befriend + milestones), not a silo.
      if (!api.muse?.hearDedication?.())
        state.muse.bond = clamp((state.muse.bond ?? 0) + 2, 0, 100);
      const beside = api.muse?.person?.() && api.social?.follower === api.muse.person();
      say(beside
        ? 'Muse, right here beside you, hears her name over the speakers and goes very quiet, smiling.'
        : 'Somewhere across the plaza, Muse stops walking and listens, smiling at nobody.');
    } else if (forId === 'muse') {
      say('The RJ reads it to a campus that has not met her yet. Somewhere, a name is being kept warm.');
    } else if (forId === 'dogs') {
      say('A campus dog lifts its head at the speakers, ears up, deeply honoured.');
    } else if (forId === 'future') {
      say('Future you just felt something and does not know why. It was this.');
    }
    // The dedication is chalked on the Chalk Wall, if the wall is keeping it.
    const wall = state.wall;
    if (wall && Array.isArray(wall.entries)) {
      wall.entries.push({ day: dayKeyOf(), who: 'Campus Radio', kind: 'campus', hearts: 1,
        text: `On air today: “${song.title}”${forId !== 'none' ? ` — ${DEDICATIONS[forId].label.toLowerCase()}` : ''}.` });
      while (wall.entries.length > 24) wall.entries.shift();
    }
    api.gainXp(5, 'your song, on air');
    cd = 15; pending = null; save(); closePanel();
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    syncTimeline();
    const s = S(), today = dayKeyOf();
    if (a === 'radio-close') { cd = 15; pending = null; closePanel(); return true; }
    if (a === 'radio-back') { pending = null; open(); return true; }
    if (a === 'radio-request') {
      if (s.lastDay === today) { say('Your song already played today — the campus is still humming it. Tomorrow, another.'); return true; }
      openSongs(); return true;
    }
    if (a.startsWith('radio-song:')) {
      const i = +a.slice(11);
      if (!SONGS[i]) return false;
      if (s.lastDay === today) { say('Already on air today. Tomorrow, another song.'); return true; }
      pending = i; openFor(); return true;
    }
    if (a.startsWith('radio-for:')) {
      const forId = a.slice(10);
      if (!DEDICATIONS[forId] || pending === null || !SONGS[pending]) return false;
      if (s.lastDay === today) { pending = null; closePanel(); return true; }
      // Recheck the world at the moment the choice lands (run 91): an
      // outbreak/adda/mission that started behind the panel, or being
      // escorted/teleported away from the booth, cancels cleanly.
      const far = !at || Math.hypot(at.x - player.pos.x, at.z - player.pos.z) > 6 ||
        Math.abs(at.y - player.pos.y) > 3;
      if (busyWorld() || far || player.vehicle || player.flying || player.seat || player.swimming) {
        say('The RJ holds the request — the moment has moved on. Come back to the booth when it settles; today is not spent.');
        pending = null; cd = 15; closePanel(); return true;
      }
      if (api.rewardsOff?.()) {
        say('The RJ mouths “after the break”. (Rewards paused — nothing played, today not spent.)');
        pending = null; cd = 15; closePanel(); return true;
      }
      play(SONGS[pending], forId);
      return true;
    }
    return false;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    // Held-key auto-repeat cascaded radio->songs->dedicate and spent the
    // day (run 91); modifier shortcuts and typing are not choices either.
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    const kind = api.panelKind;
    if (kind !== 'radio' && kind !== 'radio-song' && kind !== 'radio-for') return;
    const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(e.code);
    if (n < 0) return;
    if (kind === 'radio') { if (n === 0) act('radio-request'); }
    else if (kind === 'radio-song') act(n < SONGS.length ? `radio-song:${n}` : 'radio-back');
    else {
      const ids = Object.keys(DEDICATIONS);
      act(n < ids.length ? `radio-for:${ids[n]}` : 'radio-back');
    }
  });

  api.onPanelClose?.(kind => {
    if (kind === 'radio' || kind === 'radio-song' || kind === 'radio-for') {
      cd = Math.max(cd, 15); pending = null;
    }
  });

  function diaryHtml() {
    const s = S();
    return `<p class="gp-note"><b>Campus Radio</b> — the little booth by MRD, ON AIR at golden hour: one song a day, dedicated over the speakers to Muse, the dogs, future you, or nobody. ${s.requests
      ? `Requested ${s.requests}, dedicated ${s.dedications}${s.lastSong ? `; latest “${esc(s.lastSong)}”` : ''}.`
      : 'You have not been on air yet. The RJ is waiting.'}</p>`;
  }

  return Object.assign(radio, {
    nearest, act, diaryHtml,
    interact() { return nearest() ? open() : false; },
    update(dt, mode) {
      syncTimeline();
      cd = Math.max(0, cd - dt);
      passCd = Math.max(0, passCd - dt);
      if (mode && mode !== 'play' && mode !== 'title') return;
      if (!at || !group) return;
      const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
      group.visible = d < 180;
      const hour = getHour?.() ?? 10;
      const golden = (hour >= 16.5 && hour < 20) || hour >= 20 || hour < 5;
      if (signMat) signMat.emissive.set(playing || golden ? '#7a1f18' : '#000000');
      // The tune plays out over the plaza, chord by chord, while you are
      // close enough to hear it; walk away and it belongs to the campus.
      // The tune yields the air to the adda/outbreak/mission (run 91:
      // double strumming) and fades with distance instead of blasting
      // at full volume to a 45 m cliff.
      if (playing && !busyWorld()) {
        playing.t += dt;
        if (playing.t >= 1.25) {
          playing.t = 0; playing.chord++;
          if (playing.chord >= playing.song.chords.length * 2) playing = null;
          else if (d < 45) sound?.strum?.(playing.song.chords[playing.chord % playing.song.chords.length],
            0.05 * clamp(1 - d / 55, 0.08, 1));
        }
      }
      if (mode === 'play' && golden && d < 10 && d > 3.8 && passCd <= 0 &&
          !player.vehicle && !player.seat && !player.swimming && !player.flying && !busy() &&
          !dialogueBusy?.()) {
        passCd = 900;
        say(playing || S().lastDay === dayKeyOf()
          ? 'The Campus Radio booth glows ON AIR. Somebody’s dedication is playing over the plaza.'
          : 'The Campus Radio booth glows ON AIR, waiting for somebody’s request.');
      }
    },
  });
}
