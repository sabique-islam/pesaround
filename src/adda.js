import * as THREE from 'three';
import { roadClearance } from './world/placement.js';
import { dayKeyOf } from './life.js';

// The evening adda (run 77, god mandate — living world): every dusk, as the
// lamps come on, a song circle forms at the plaza (the lawn at RR). One
// student brings a guitar, four more bring voices, a lantern and chai in
// paper cups, and they sing the campus's own songs — originals, written for
// this place: the lake at dawn, the metro home, first-bun Friday. It is not
// a concert and nobody is performing. It is what hostels do at dusk.
//
// You can stand and listen, or F to join the circle and clap/sing on the
// beat. Timing is the whole game: perfect/good claps build a combo, the
// song ends with a grade, and the first song of an evening pays XP,
// friendship and energy. Later songs pay a token — the point was never the
// points. Under cheats/creative the music still happens; rewards pause.
//
// Nobody is stolen: engaged/following/queued/seated/mid-anything cast are
// never recruited, members (p.adda) are refused by every other recruiter,
// and the circle never forms on top of a life gathering or a story scene.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0); };

// Chord voicings as frequencies (guitar-ish, root position). All songs are
// originals for this campus; four chords each, the way adda songs are.
const C = [130.8, 164.8, 196, 261.6], G = [98, 146.8, 196, 246.9],
  Am = [110, 164.8, 220, 261.6], F = [87.3, 130.8, 174.6, 220],
  D = [146.8, 185, 220, 293.7], Em = [82.4, 123.5, 164.8, 246.9],
  A = [110, 138.6, 164.8, 220], Bm = [123.5, 146.8, 185, 246.9];
export const SONGS = [
  { id: 'lamps', title: 'When the Lamps Come On', bpm: 76, chords: [C, G, Am, F],
    lines: ['When the lamps come on at the plaza, nobody is in a hurry home.',
      'Chai goes cold, the sky goes violet, and the day lets go of us slow.'] },
  { id: 'lake', title: 'Beratena at Dawn', bpm: 68, chords: [Am, F, C, G],
    lines: ['Egrets stitching silver through the shallows, heron holding still as stone.',
      'Walk the bund before the lectures, let the lake set the tone.'] },
  { id: 'metro', title: 'Yellow Line Home', bpm: 88, chords: [G, D, Em, C],
    lines: ['Beratena to the city, change your line and change your luck.',
      'Everybody on this train is carrying a hometown in their bag.'] },
  { id: 'bun', title: 'First Bun Friday', bpm: 96, chords: [D, A, Bm, G],
    lines: ['First bun of the weekend, split it fair and split it wide.',
      'Half for you and half for whoever is standing by your side.'] },
  { id: 'hostel', title: 'Hostel Corridor Blues', bpm: 72, chords: [Em, C, G, D],
    lines: ['Maggi at midnight, kettle on the sly, warden doing rounds outside.',
      'Four years of corridor echoes, and we would not trade a night.'] },
  { id: 'dogs', title: 'The Dogs Know Our Names', bpm: 82, chords: [C, Am, F, G],
    lines: ['Biscuit at the gate and Rani on the plaza stone,',
      'the dogs know all our names here, so this campus is a home.'] },
];
export const ADDA_FROM = 17.8, ADDA_TO = 20.6, SONG_BEATS = 32;

export function createAdda(deps) {
  const { scene, world, spatial, player, crowd, api, state, save, say, dialogue, banner, place, sound, getHour } = deps;
  const esc = api.esc;
  const A = () => (state.adda ??= { songs: 0, evenings: 0, best: 0, lastDay: '' });
  let forced = false, formRetryT = 0;
  const hour = () => getHour?.() ?? 10;
  const inWindow = () => forced || (hour() >= ADDA_FROM && hour() < ADDA_TO);
  const at = () => place('Plaza') ?? place('PES Lawn');
  const dayKey = () => dayKeyOf();

  const playerBusy = () => api.panelOpen || player.vehicle || player.flying || player.seat ||
    api.missions?.active || api.zombie?.active || api.cricket?.active || api.hoops?.active ||
    api.badminton?.active || api.tabletennis?.active || api.carrom?.active ||
    api.seminar?.active || api.washroom?.active || api.lunch?.active || api.dating?.active ||
    api.academics?.studying || api.academics?.exam;
  const personBusy = p => !p || p.name === 'Muse' || p.down || p.zombie || p.engaged || p.queue ||
    p.poseKind || p.mode === 'sit' || p.asleep || p.following || p.lunch || p.date || p.life ||
    p.story || p.badminton || p.tt || p.carrom || p.vendor || api.social?.follower === p;

  // --- props: mat, lantern, guitar case, the guitar, chai cups -----------
  const props = new THREE.Group(); props.name = 'adda-props'; props.visible = false;
  if (scene?.add) {
    const mat = (c, e) => new THREE.MeshLambertMaterial({ color: c, ...(e ? { emissive: e } : {}) });
    const rug = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 0.04, 24), mat('#7a4a3a'));
    rug.position.y = 0.02; props.add(rug);
    const rugIn = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.05, 24), mat('#a06a4a'));
    rugIn.position.y = 0.025; props.add(rugIn);
    const lantern = new THREE.Group();
    const lampBody = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.3, 8), mat('#2c2c30'));
    lampBody.position.y = 0.15; lantern.add(lampBody);
    const lampGlow = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8),
      new THREE.MeshBasicMaterial({ color: '#ffc978' }));
    lampGlow.position.y = 0.16; lantern.add(lampGlow);
    lantern.position.set(0.9, 0.04, 0.5); props.add(lantern);
    props.userData.lampGlow = lampGlow;
    const guitarCase = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.14, 0.42), mat('#3a2e28'));
    guitarCase.position.set(-1.1, 0.09, 0.7); guitarCase.rotation.y = 0.6; props.add(guitarCase);
    // The guitar itself, resting on the mat between songs / in the
    // guitarist's hands' place at the ring's edge while playing.
    const guitar = new THREE.Group();
    const bodyG = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), mat('#b57a45'));
    bodyG.scale.set(1, 1.25, 0.42); guitar.add(bodyG);
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.03, 12), mat('#241a12'));
    hole.rotation.x = Math.PI / 2; hole.position.set(0, 0.05, 0.1); guitar.add(hole);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.62, 0.035), mat('#5a3d26'));
    neck.position.set(0.16, 0.42, 0.02); neck.rotation.z = -0.5; guitar.add(neck);
    guitar.position.set(0, 0.32, 0); guitar.rotation.x = -0.35;
    props.add(guitar); props.userData.guitar = guitar;
    for (let i = 0; i < 5; i++) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.028, 0.07, 8), mat('#e8e2d4'));
      const a = i / 5 * Math.PI * 2 + 0.4;
      cup.position.set(Math.sin(a) * 1.75, 0.07, Math.cos(a) * 1.75); props.add(cup);
    }
    scene.add(props);
  }

  // --- the circle ----------------------------------------------------------
  let circle = null; // {x,z,y, members:[{p,slotX,slotZ,arrived}], guitarist}
  let announced = '';
  let song = null, songT = 0, breakT = 0, songsTonight = 0, lastBeat = -1, lyricIdx = 0;
  // Player participation.
  let active = false, score = 0, combo = 0, bestCombo = 0, hits = 0, judged = 0,
    joinedAtBeat = 0, clappedBeat = -999, lastJudgement = '';

  function clearCentre(spot) {
    const clear = (x, z) => {
      const y = spatial?.groundAt ? spatial.groundAt(x, z) : 0;
      return (!spatial?.solidAt || spatial.solidAt(x, z, y + 0.6) < 0) &&
        (!world || roadClearance(world, x, z).clearance > 0.4);
    };
    for (let r = 0; r <= 9; r += 1.5) for (let i = 0; i < (r ? 8 : 1); i++) {
      const cx = spot.x + Math.sin(i / 8 * Math.PI * 2) * r, cz = spot.z + Math.cos(i / 8 * Math.PI * 2) * r;
      let okRing = clear(cx, cz);
      for (let k = 0; k < 4 && okRing; k++) {
        const a = k / 4 * Math.PI * 2;
        okRing = clear(cx + Math.sin(a) * 2.7, cz + Math.cos(a) * 2.7);
      }
      if (okRing) return { x: cx, z: cz };
    }
    return { x: spot.x, z: spot.z };
  }
  function formCircle() {
    const raw = at(); if (!raw || !crowd?.cast) return;
    const spot = { ...raw, ...clearCentre(raw) };
    const seed = hash(dayKey() + 'adda');
    const eligible = crowd.cast
      .filter(p => !personBusy(p) && !p.adda)
      .map(p => ({ p, d: Math.hypot(p.x - spot.x, p.z - spot.z), r: hash(p.name + seed) % 1000 }))
      .filter(c => c.d < 38)
      .sort((a, b) => (a.d + a.r * 0.02) - (b.d + b.r * 0.02))
      .slice(0, 5);
    if (eligible.length < 3) { formRetryT = 2.5; return; } // not every frame: clearCentre scans solids
    const y = spatial?.groundAt?.(spot.x, spot.z) ?? crowd?.groundAt?.(spot.x, spot.z, 0) ?? 0;
    circle = { x: spot.x, z: spot.z, y, members: [], guitarist: eligible[0].p.name };
    eligible.forEach((c, i) => {
      const a = (i / eligible.length) * Math.PI * 2 + (seed % 10) / 10;
      const slotX = spot.x + Math.sin(a) * 2.7, slotZ = spot.z + Math.cos(a) * 2.7;
      c.p.adda = true; c.p.path = null; c.p.goto = null; c.p.wait = 0; // stale routine goto outranks sendGoal in npc (run 99)
      const facing = Math.atan2(spot.x - slotX, spot.z - slotZ);
      if (crowd.route) c.p.sendGoal = { x: slotX, z: slotZ, facing };
      else c.p.goto = { x: slotX, z: slotZ, facing, speed: 1.9, hold: 30, adda: true };
      circle.members.push({ p: c.p, slotX, slotZ, arrived: false });
    });
    props.position.set(spot.x, y, spot.z);
    props.visible = true;
    songsTonight = 0; song = null; breakT = 2.5;
    const pd = Math.hypot(player.pos.x - spot.x, player.pos.z - spot.z);
    if (announced !== dayKey() && pd < 70) {
      announced = dayKey();
      banner('EVENING ADDA', 'The song circle is forming', `${raw.name} · dusk songs — F to join in`, 4.2);
    }
  }
  function endParticipation(why) {
    if (!active) return;
    active = false; lastJudgement = '';
    api.setObjective?.(null);
    if (why) say(why);
  }
  function releaseAll(why) {
    endParticipation();
    if (!circle) { props.visible = false; return; }
    for (const m of circle.members) {
      m.p.adda = false; m.p.sendGoal = null; m.p.wait = Math.min(m.p.wait ?? 0, 0.5);
      if (!personBusy(m.p)) { crowd?.release?.(m.p); m.p.castBlock = -1; }
      else if (m.p.goto?.adda || m.p.goto?.life) m.p.goto = null; // routed hop is life-flagged by npc
    }
    circle = null; song = null; props.visible = false;
    if (why) say(why);
  }

  // --- the song engine -----------------------------------------------------
  const beatDur = () => 60 / (song?.bpm ?? 80);
  function startSong() {
    // The guitar belongs to someone actually in the ring: if the named
    // guitarist is still walking in (or was handed back), an arrived
    // member takes it — no dialogue from an absent singer (run 78).
    const gMember = circle.members.find(m => m.p.name === circle.guitarist);
    if (!gMember?.arrived) {
      const present = circle.members.find(m => m.arrived);
      if (present) circle.guitarist = present.p.name;
    }
    const idx = (hash(dayKey() + 'song') + songsTonight) % SONGS.length;
    song = SONGS[idx]; songT = 0; lastBeat = -1; lyricIdx = 0;
    if (active) { score = 0; combo = 0; bestCombo = 0; hits = 0; judged = 0; joinedAtBeat = 0; clappedBeat = -999; }
    const pd = Math.hypot(player.pos.x - circle.x, player.pos.z - circle.z);
    if (pd < 22) dialogue(circle.guitarist, `“${song.title}” — join in on the chorus, clap on the beat.`, 4.5);
  }
  function finishSong() {
    const done = song; song = null; breakT = 7; songsTonight++;
    if (!active) return;
    active = false; api.setObjective?.(null);
    const beats = Math.max(1, SONG_BEATS - joinedAtBeat);
    const acc = clamp(score / (beats * 3), 0, 1);
    const grade = acc >= 0.85 ? 'S' : acc >= 0.65 ? 'A' : acc >= 0.45 ? 'B' : acc >= 0.2 ? 'C' : '—';
    const pct = Math.round(acc * 100);
    if (api.rewardsOff?.()) {
      dialogue(circle?.guitarist ?? 'Adda', `“${done.title}” — ${pct}% on the beat, best combo ${bestCombo}. (Rewards paused — the music was the point anyway.)`, 6);
      return;
    }
    A().songs++; A().best = Math.max(A().best, pct);
    const firstTonight = A().lastDay !== dayKey();
    if (firstTonight) {
      A().lastDay = dayKey(); A().evenings++;
      const xp = acc < 0.2 ? 2 : 10 + ({ S: 6, A: 4, B: 2, C: 0, '—': 0 })[grade];
      state.energy = clamp(state.energy + 6, 0, 100);
      if (acc >= 0.2) for (const m of circle?.members ?? []) if (m.arrived) api.social?.befriend?.(m.p, 2, 'evening adda');
      api.gainXp(xp, 'Evening adda');
      dialogue(circle?.guitarist ?? 'Adda',
        grade === '—' ? `“${done.title}” ends. You were mostly audience — the circle approves anyway. (${pct}% · +${xp} XP)`
          : `“${done.title}” — grade ${grade}, ${pct}% on the beat, combo ${bestCombo}. You belong to this circle now. (+${xp} XP)`, 6.5);
    } else {
      const xp = acc >= 0.3 ? 2 : 0;
      if (xp) api.gainXp(xp, 'Evening adda');
      dialogue(circle?.guitarist ?? 'Adda',
        `“${done.title}” — ${pct}% on the beat. Same time tomorrow; the lamps will wait.`, 5.5);
    }
    save();
  }
  function updateSong(dt) {
    const arrived = circle.members.filter(m => m.arrived).length;
    if (!song) {
      breakT -= dt;
      if (breakT <= 0 && arrived >= 2) startSong();
      return;
    }
    songT += dt;
    const beat = Math.floor(songT / beatDur());
    if (beat !== lastBeat && beat < SONG_BEATS) {
      lastBeat = beat;
      const pd = Math.hypot(player.pos.x - circle.x, player.pos.z - circle.z);
      const vol = clamp(1 - pd / 45, 0, 1);
      if (vol > 0.02) {
        const chord = song.chords[Math.floor(beat / 4) % 4];
        if (beat % 4 === 0) sound?.strum?.(chord, 0.05 * vol);
        else if (beat % 4 === 2) sound?.strum?.(chord, 0.028 * vol);
        if (beat % 2 === 1 && arrived >= 3) sound?.clap?.(0.012 * vol); // the circle claps the off-beat
      }
      if (beat > 0 && beat % 8 === 0 && pd < 15 && !api.panelOpen) {
        const singers = circle.members.filter(m => m.arrived);
        if (singers.length) {
          dialogue(singers[lyricIdx % singers.length].p.name, `♪ ${song.lines[lyricIdx % song.lines.length]}`, 5);
          lyricIdx++;
        }
      }
      if (active) { // a beat passed unclapped breaks the combo, gently
        const prev = beat - 1;
        if (prev >= joinedAtBeat && clappedBeat < prev && judged < beat - joinedAtBeat) {
          judged = beat - joinedAtBeat;
          if (combo > 2) lastJudgement = 'missed one — find it again';
          combo = 0;
        }
        api.setObjective?.(`<b>♪ ${esc(song.title)}</b> · clap on the beat · combo ${combo} · ${hits} hits`);
      }
    }
    if (songT >= SONG_BEATS * beatDur()) finishSong();
  }

  function addaHtml() {
    const spot = at(), h = hour();
    const when = inWindow() ? (circle ? 'singing now' : 'forming at dusk')
      : h < ADDA_FROM ? `forms ${Math.floor(ADDA_FROM)}:${String(Math.round((ADDA_FROM % 1) * 60)).padStart(2, '0')}` : 'done for tonight';
    return `<div class="gp-row"><span><b>Evening adda</b><br><small>The dusk song circle — a guitar, a lantern, the campus's own songs. F to join and clap on the beat.</small></span><span>${when}</span></div>
      <div class="gp-row"><span>Where</span><span>${esc(spot?.name ?? 'Plaza')}</span></div>
      <div class="gp-row"><span>Songs sung with them</span><span>${A().songs} · ${A().evenings} evenings${A().best ? ` · best ${A().best}% on the beat` : ''}</span></div>
      ${spot && h < ADDA_TO ? `<button data-adda-show><span>Show me where</span><small>marker</small></button>` : ''}`;
  }

  return {
    get circle() {
      return circle ? { x: circle.x, z: circle.z, members: circle.members.map(m => m.p.name),
        guitarist: circle.guitarist, arrived: circle.members.filter(m => m.arrived).length } : null;
    },
    get song() { return song ? { id: song.id, title: song.title, bpm: song.bpm } : null; },
    get active() { return active; },
    get beat() {
      if (!song) return { index: -1, phase: 0 };
      const t = songT / beatDur();
      return { index: Math.floor(t), phase: t - Math.floor(t) };
    },
    get judgement() { return lastJudgement; },
    nearest() {
      if (!circle || active || playerBusy()) return null;
      const d = Math.hypot(player.pos.x - circle.x, player.pos.z - circle.z);
      if (d > 5.2 || Math.abs(player.pos.y - circle.y) > 2.5) return null;
      return { d, guitarist: circle.guitarist, title: song?.title ?? null };
    },
    join() {
      if (!circle || active || playerBusy()) return false;
      active = true; score = 0; combo = 0; bestCombo = 0; hits = 0; judged = 0;
      clappedBeat = -999; lastJudgement = '';
      joinedAtBeat = song ? Math.min(SONG_BEATS - 4, Math.floor(songT / beatDur())) : 0;
      say(song ? `You slip into the circle — clap on the beat of “${song.title}”`
        : 'You slip into the circle. The next song is yours to clap along to');
      sound?.blip?.('talk');
      return true;
    },
    press() {
      if (!active || !song) return;
      const t = songT / beatDur();
      const nearestBeat = Math.round(t);
      if (nearestBeat === clappedBeat || nearestBeat < joinedAtBeat || nearestBeat >= SONG_BEATS) return;
      const off = Math.abs(t - nearestBeat) * beatDur();
      if (off > 0.28 && nearestBeat > Math.floor(t)) {
        // Anticipation, not a clap on that beat: it breaks the combo but
        // must not consume the coming beat — clapping it on time still
        // counts (run 78). Mid-beat mashing still scores nothing.
        combo = 0; lastJudgement = 'too soon — wait for the guitar'; return;
      }
      clappedBeat = nearestBeat;
      judged = Math.max(judged, nearestBeat - joinedAtBeat + 1);
      sound?.clap?.(0.05);
      if (off <= 0.09) { score += 3; combo++; hits++; lastJudgement = 'perfect'; }
      else if (off <= 0.18) { score += 2; combo++; hits++; lastJudgement = 'on it'; }
      else if (off <= 0.28) { score += 1; combo++; hits++; lastJudgement = 'close'; }
      else { combo = 0; lastJudgement = 'off the beat — listen for the guitar'; }
      bestCombo = Math.max(bestCombo, combo);
      if (combo > 0 && combo % 8 === 0) say(`${combo} in a row — the circle is grinning`);
    },
    quit(why) { endParticipation(why ?? 'You step out of the circle. The song carries on without you, kindly.'); },
    addaHtml,
    showMe() { const spot = at(); if (spot) { api.setMarker(spot.x, spot.z, spot.name); api._markerHoldUntil = performance.now() / 1000 + 60; } return !!spot; },
    debugForce() { forced = true; },
    update(dt, mode) {
      if (mode !== 'play') return;
      const spot = at();
      const nearSpot = spot && Math.hypot(player.pos.x - spot.x, player.pos.z - spot.z) < 95;
      const g = api.life?.gathering;
      const lifeNear = !!(g && spot && Math.hypot(g.x - spot.x, g.z - spot.z) < 14);
      const sc = api.story?.scene;
      const storyNear = !!(sc && spot && Math.hypot(sc.x - spot.x, sc.z - spot.z) < 14);
      formRetryT = Math.max(0, formRetryT - dt);
      if (inWindow() && nearSpot && !api.zombie?.active) {
        if (!circle && !lifeNear && !storyNear && formRetryT <= 0) formCircle();
      } else if (circle) releaseAll(api.zombie?.active ? 'The outbreak scatters the song circle — guitar grabbed, lantern left swinging.' : null);
      if (!circle) return;
      // Participation ends honestly: walk away, mount up, open a panel,
      // or a mission takes you — the circle keeps singing.
      if (active) {
        const pd = Math.hypot(player.pos.x - circle.x, player.pos.z - circle.z);
        if (pd > 7.5) endParticipation('You drift out of the circle; the chorus follows you a few steps.');
        else if (player.vehicle || player.flying || player.seat || api.panelOpen || api.missions?.active)
          endParticipation();
      }
      for (const m of [...circle.members]) {
        if (m.p.engaged || m.p.lunch || m.p.date || m.p.queue || m.p.life || m.p.story ||
            m.p.poseKind || m.p.mode === 'sit' ||
            m.p.badminton || m.p.tt || m.p.carrom || m.p.zombie || m.p.down || api.social?.follower === m.p) {
          m.p.adda = false; m.p.sendGoal = null; m.p.wait = Math.min(m.p.wait ?? 0, 0.5);
          if (m.p.goto?.adda || m.p.goto?.life) m.p.goto = null; // else goto outranks engaged in npc and the talk walks off
          circle.members = circle.members.filter(q => q !== m);
        }
      }
      if (!circle.members.some(m => m.p.name === circle.guitarist) && circle.members.length)
        circle.guitarist = (circle.members.find(m => m.arrived) ?? circle.members[0]).p.name;
      if (circle.members.length < 3) { releaseAll(); return; }
      for (const m of circle.members) {
        const d = Math.hypot(m.p.x - m.slotX, m.p.z - m.slotZ);
        m.arrived = d < 1.9;
        // Hold the ring (run 78): a walker with no goto/sendGoal/wait
        // resumes routine — holdT alone holds nobody (story, run 66), so
        // arrived members get wait refreshed, and a routine loiter goto
        // (target far from the slot) is cancelled instead of obeyed.
        // The routed final hop arrives as goto{life:true} from npc.
        if (m.arrived && m.p.sendGoal) m.p.sendGoal = null;
        if (m.arrived && m.p.goto &&
            (Math.hypot(m.p.goto.x - m.slotX, m.p.goto.z - m.slotZ) > 1.9 ||
             ((m.p.goto.adda || m.p.goto.life) && d > 0.5))) { m.p.goto = null; m.p.speed = 0; }
        if (m.arrived && !m.p.goto) {
          m.p.facing = Math.atan2(circle.x - m.p.x, circle.z - m.p.z);
          m.p.wait = Math.max(m.p.wait ?? 0, 2);
          m.p.holdT = Math.max(m.p.holdT ?? 0, 20);
          if (song && Math.random() < dt * 0.04) crowd?.react?.(m.p, Math.random() < 0.5 ? 'laugh' : 'wave');
        } else if (!m.p.goto && !m.p.sendGoal && d >= 1.9) {
          const facing = Math.atan2(circle.x - m.slotX, circle.z - m.slotZ);
          if (crowd.route) m.p.sendGoal = { x: m.slotX, z: m.slotZ, facing };
          else m.p.goto = { x: m.slotX, z: m.slotZ, facing, speed: 1.7, hold: 30, adda: true };
        }
      }
      // Lantern breathes; guitar rests on the mat (the guitarist's hands
      // are implied by the strumming — instanced cast has no held props).
      if (props.userData.lampGlow) {
        const s = 1 + Math.sin(performance.now() / 700) * 0.12;
        props.userData.lampGlow.scale.set(s, s, s);
      }
      updateSong(dt);
    },
  };
}
