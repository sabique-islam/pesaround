import * as THREE from 'three';
import { roadClearance } from './world/placement.js';

// The Chalk Wall (run 88, god mandate) — the campus keeps its own diary
// now, in chalk, by the plaza (the lawn at RR). Students write the day
// down, Muse writes what she is shaping, your legend titles and your
// shade trees get chalked up when they happen, and on nights when Nila
// trusts you a faint line appears that nobody admits to writing. You get
// one line a day and one chalk heart a day. The board is a real object
// with the latest lines actually on it, redrawn as they change — a place
// the world remembers itself, not a menu. Old lines wash away (24 kept);
// what stays is that everybody was here.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dayKeyOf = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0); };

export const KINDS = ['campus', 'muse', 'you', 'buzz', 'grove', 'nila'];
export const YOUR_LINES = [
  'I was here. The chai was kadak and so was I.',
  'Day one of being a regular. The dogs have accepted me.',
  'Note to future me: it gets easier, and the adda helps.',
  'Planted something here. Not saying what. Watch the shade.',
];

const SEED = [
  { who: 'Muse', kind: 'muse', text: 'I made this place, and then it started making itself. Write on it. — M', hearts: 7 },
  { who: 'Ananya', kind: 'campus', text: 'First-bun Friday is real and I will defend it with my life.', hearts: 12 },
  { who: 'Rohan', kind: 'campus', text: 'Lost: one umbrella, blue. Found: three friends under one awning.', hearts: 9 },
  { who: 'Diya', kind: 'campus', text: 'The library at 11pm knows things about all of us.', hearts: 5 },
  { who: 'Kabir', kind: 'campus', text: 'Biscuit followed me to class again. He has better attendance.', hearts: 14 },
];

const CAMPUS_LINES = [
  (e) => `Today is ${e}. The wall has seen worse. The wall has seen better. Both passed.`,
  (e) => `${e} again. Somebody brought extra buns and nobody asked why.`,
  () => 'A crow stole a fry at the canteen and the whole table applauded.',
  () => 'Rain check: the steps are slippery, the chai is not optional.',
  () => 'Someone left notes on the bench for whoever needs them. Take, copy, pass on.',
  () => 'The gulmohar is showing off again. Let it. It earned this.',
  (e) => `For ${e}: show up, be kind, feed a dog. That is the whole syllabus.`,
  () => 'Exam dread is loud today. So is the adda. Choose your volume.',
];
const MUSE_LINES = [
  'I shaped the light this evening on purpose. You are welcome. — M',
  'A world is just people remembering each other in the same place. — M',
  'I counted the dogs today. All present. All excellent. — M',
  'If you are reading this, you live here now. That was always the plan. — M',
];
const NILA_LINES = [
  'the stacks are quiet tonight. i shelved your day under kind. — n',
  'you walk slower past my shelves now. thank you. — n',
  'some books only open after midnight. so do some people. — n',
];

export function sanitizeWall(raw) {
  const w = raw && typeof raw === 'object' ? raw : {};
  const entries = (Array.isArray(w.entries) ? w.entries : [])
    .filter(e => e && typeof e === 'object')
    .map(e => ({
      day: typeof e.day === 'string' ? e.day.slice(0, 12) : '',
      who: typeof e.who === 'string' ? e.who.slice(0, 24) : 'someone',
      text: typeof e.text === 'string' ? e.text.slice(0, 120) : '',
      kind: KINDS.includes(e.kind) ? e.kind : 'campus',
      hearts: clamp(Math.floor(+e.hearts || 0), 0, 999),
    }))
    .filter(e => e.text)
    .slice(-24);
  const n = v => clamp(Math.floor(+v || 0), 0, 99999);
  const day = v => (typeof v === 'string' ? v.slice(0, 12) : '');
  return { entries, writes: n(w.writes), hearts: n(w.hearts),
    lastWrite: day(w.lastWrite), lastHeart: day(w.lastHeart),
    lastCampus: day(w.lastCampus), lastNila: day(w.lastNila),
    seenTitle: typeof w.seenTitle === 'string' ? w.seenTitle.slice(0, 60) : '',
    seenShade: n(w.seenShade) };
}

export function createWall(deps) {
  const { scene, world, spatial, player, api, state, save, say, openPanel, closePanel, place, sound, getHour } = deps;
  const esc = api.esc ?? (s => s);
  const rr = api.campus === 'rr';
  const S = () => (state.wall ??= sanitizeWall(null));
  S();
  if (!S().entries.length) {
    const today = dayKeyOf();
    S().entries = SEED.map(e => ({ day: today, ...e }));
  }
  const busy = () => api.panelOpen || api.zombie?.active || api.missions?.active ||
    api.lunch?.active || api.dating?.active || api.cricket?.active || api.hoops?.active ||
    api.badminton?.active || api.tabletennis?.active || api.carrom?.active ||
    api.seminar?.active || api.academics?.studying || api.academics?.exam ||
    api.adda?.active || api.washroom?.active;

  // --- the board itself -------------------------------------------------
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

  const home = place(rr ? 'PES Lawn' : 'Plaza');
  const spot = home && clearSpot(home.x + (rr ? -10 : 12), home.z + (rr ? 8 : -10));
  const at = spot ? { ...spot, name: 'the Chalk Wall' } : null;

  let canvas = null, tex = null;
  function drawBoard() {
    if (!canvas) return;
    const g = canvas.getContext('2d');
    g.fillStyle = '#22271f'; g.fillRect(0, 0, canvas.width, canvas.height);
    g.strokeStyle = 'rgba(240,238,220,0.5)'; g.lineWidth = 4;
    g.strokeRect(18, 18, canvas.width - 36, canvas.height - 36);
    g.fillStyle = '#f2efdd'; g.textAlign = 'center';
    g.font = 'bold 54px Georgia, serif';
    g.fillText('THE CHALK WALL', canvas.width / 2, 92);
    g.font = 'italic 30px Georgia, serif'; g.fillStyle = 'rgba(242,239,221,0.75)';
    g.fillText('everybody was here', canvas.width / 2, 136);
    g.textAlign = 'left';
    const lines = S().entries.slice(-6);
    lines.forEach((e, i) => {
      const y = 205 + i * 62;
      g.font = '30px Georgia, serif';
      g.fillStyle = e.kind === 'nila' ? 'rgba(200,205,235,0.65)'
        : e.kind === 'you' ? '#ffe9a8' : 'rgba(242,239,221,0.92)';
      const text = e.text.length > 52 ? `${e.text.slice(0, 51)}…` : e.text;
      g.fillText(text, 56, y);
      g.font = 'italic 24px Georgia, serif'; g.fillStyle = 'rgba(242,239,221,0.6)';
      g.fillText(`— ${e.who}${e.hearts ? `  ♥${e.hearts}` : ''}`, 56, y + 30);
    });
    if (tex) tex.needsUpdate = true;
  }

  let group = null;
  if (at) {
    group = new THREE.Group(); group.name = 'chalk-wall';
    const postMat = new THREE.MeshLambertMaterial({ color: '#5d4630' });
    for (const dx of [-1.45, 1.45]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.5, 7), postMat);
      post.position.set(dx, 1.25, 0); post.castShadow = true; group.add(post);
    }
    let faceMat;
    if (typeof document !== 'undefined' && document.createElement) {
      canvas = document.createElement('canvas');
      canvas.width = 1024; canvas.height = 600;
      tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      faceMat = new THREE.MeshLambertMaterial({ map: tex });
    } else {
      faceMat = new THREE.MeshLambertMaterial({ color: '#22271f' });
    }
    const frameMat = new THREE.MeshLambertMaterial({ color: '#6b5636' });
    const board = new THREE.Mesh(new THREE.BoxGeometry(3.3, 1.95, 0.09),
      [frameMat, frameMat, frameMat, frameMat, faceMat, frameMat]);
    board.position.y = 1.62; board.castShadow = true; group.add(board);
    const ledge = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.06, 0.22), frameMat);
    ledge.position.set(0, 0.62, 0.1); group.add(ledge);
    // a stub of chalk and an eraser on the ledge, because of course
    const chalk = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.09, 6),
      new THREE.MeshLambertMaterial({ color: '#f5f2e4' }));
    chalk.rotation.z = Math.PI / 2; chalk.position.set(-1.1, 0.68, 0.1); group.add(chalk);
    group.position.set(at.x, at.y, at.z);
    if (home) group.rotation.y = Math.atan2(home.x - at.x, home.z - at.z);
    scene.add(group);
    // Solids span the whole 3.3 m board (run 89): one centre circle let
    // you walk through both ends of the board and its posts.
    const ax = Math.cos(group.rotation.y), az = -Math.sin(group.rotation.y);
    for (const t of [-1.25, 0, 1.25])
      spatial.addSolid?.([at.x + ax * t, at.z + az * t, 0.5], at.y - 0.2, at.y + 2.6);
    drawBoard();
  }

  // --- writing ----------------------------------------------------------
  function add(who, text, kind, hearts = 0) {
    S().entries.push({ day: dayKeyOf(), who, text: text.slice(0, 120), kind, hearts });
    while (S().entries.length > 24) S().entries.shift();
    drawBoard();
  }

  // The campus writes itself: once a real day a new line; legend titles
  // and shade trees chalked the moment they exist (once each, tracked).
  function campusWrites(mode) {
    const s = S(), today = dayKeyOf();
    let changed = false;
    const titles = state.buzz?.titles ?? [];
    const newest = titles[titles.length - 1];
    if (newest && newest !== s.seenTitle) {
      s.seenTitle = newest;
      add('the wall', `Chalked up in big letters: “${newest}”. That is you, apparently.`, 'buzz', 3);
      changed = true;
    }
    const shade = state.grove?.shade ?? 0;
    if (shade > s.seenShade) {
      s.seenShade = shade;
      add('the wall', 'Somebody planted shade and the campus moved in under it. Noted.', 'grove', 4);
      changed = true;
    }
    if (s.lastCampus !== today) {
      const first = !s.lastCampus;
      s.lastCampus = today;
      if (!first) { // the seed day already speaks; tomorrow the campus adds
        const h = hash(today + (rr ? 'rr' : 'ec'));
        if (h % 4 === 0) {
          add('Muse', MUSE_LINES[h % MUSE_LINES.length], 'muse', 2);
        } else {
          const ev = api.life?.today?.()?.event?.name ?? 'an ordinary day';
          add(['Ananya', 'Rohan', 'Diya', 'Kabir', 'Priya'][h % 5],
            CAMPUS_LINES[h % CAMPUS_LINES.length](ev), 'campus', h % 6);
        }
        // yesterday's line of yours collects its hearts overnight
        const mine = [...s.entries].reverse().find(e => e.kind === 'you' && e.day !== today);
        if (mine) mine.hearts += 2 + (h % 4);
        drawBoard();
      }
      changed = true;
    }
    // Nila writes at night, in play, once a day she trusts you (run 89):
    // a daytime first play used to consume the daily roll, so her line
    // never appeared that night at all.
    const hour = getHour?.() ?? 10;
    if (mode === 'play' && (hour >= 22 || hour < 4) &&
        (state.ghost?.trust ?? 0) >= 1 && s.lastNila !== today) {
      s.lastNila = today;
      add('n', NILA_LINES[hash(today + 'nila') % NILA_LINES.length], 'nila', 1);
      changed = true;
    }
    if (changed) save();
  }

  // --- reading / your line ----------------------------------------------
  let cd = 0, readCd = 0;
  const wall = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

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
    const rows = s.entries.slice(-6).map(e =>
      `<p class="gp-note">“${esc(e.text)}” <small>— ${esc(e.who)}${e.hearts ? ` · ♥${e.hearts}` : ''}</small></p>`).join('');
    openPanel('wall', `
      <h3>The Chalk Wall</h3>
      <p class="gp-sub">by the ${rr ? 'lawn' : 'plaza'} · the campus diary, in chalk · ${s.entries.length} lines kept</p>
      ${rows}
      <button data-act="wall-write"><span>${s.lastWrite === today ? 'Your line is up for today' : 'Chalk your line'}</span><small>1</small></button>
      <button data-act="wall-heart"><span>${s.lastHeart === today ? 'Heart chalked today' : 'Chalk a heart under their latest line'}</span><small>2</small></button>
      <button data-act="wall-close"><span>Leave it be</span><small>Esc</small></button>`);
    wirePanel();
    return true;
  }

  function act(a) {
    if (typeof a !== 'string') return false; // Digit3-5 overflow (run 89)
    const s = S(), today = dayKeyOf();
    if (a === 'wall-close') { cd = 15; closePanel(); return true; }
    if (a === 'wall-write') {
      if (s.lastWrite === today) { say('Your line from today is already up there, gathering hearts. One a day — chalk is patient.'); return true; }
      if (api.rewardsOff?.()) { say('The chalk waits. (Rewards paused — nothing written, today not spent.)'); return true; }
      openPanel('wall-write', `
        <h3>Chalk your line</h3>
        <p class="gp-sub">one a day · it stays until the rain of newer days washes it down the board</p>
        ${YOUR_LINES.map((t, i) => `<button data-act="wall-line:${i}"><span>${esc(t)}</span><small>${i + 1}</small></button>`).join('')}
        <button data-act="wall-back"><span>Back</span><small>${YOUR_LINES.length + 1}</small></button>`);
      wirePanel(); return true;
    }
    if (a === 'wall-back') { open(); return true; }
    if (a.startsWith('wall-line:')) {
      const t = YOUR_LINES[+a.slice(10)];
      if (!t || s.lastWrite === today || api.rewardsOff?.()) { closePanel(); return true; }
      s.lastWrite = today; s.writes++;
      add('you', t, 'you', 0);
      api.gainXp(4, 'chalked your line on the wall');
      say('Chalked. Somebody will read that tomorrow and feel less alone in a way they cannot name.');
      sound?.blip?.('talk'); cd = 15; save(); closePanel(); return true;
    }
    if (a === 'wall-heart') {
      if (s.lastHeart === today) { say('Your heart is already under today’s line. One a day keeps it honest.'); return true; }
      if (api.rewardsOff?.()) { say('The chalk waits. (Rewards paused — no heart chalked, today not spent.)'); return true; }
      const latest = [...s.entries].reverse().find(e => e.kind !== 'you'); // never your own line (run 89)
      if (latest) latest.hearts++;
      s.lastHeart = today; s.hearts++;
      drawBoard();
      api.gainXp(2, 'chalked a heart on the wall');
      say(latest ? `A small chalk heart under ${latest.who}’s line. They will find it.` : 'A small chalk heart, for whoever needs it.');
      sound?.blip?.('talk'); cd = 15; save(); closePanel(); return true;
    }
    return false;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    const kind = api.panelKind;
    if (kind !== 'wall' && kind !== 'wall-write') return;
    const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(e.code);
    if (n < 0) return;
    if (kind === 'wall') { const a = ['wall-write', 'wall-heart'][n]; if (a) act(a); }
    else act(n < YOUR_LINES.length ? `wall-line:${n}` : 'wall-back');
  });

  api.onPanelClose?.(kind => { if (kind === 'wall' || kind === 'wall-write') cd = Math.max(cd, 15); });

  function diaryHtml() {
    const s = S();
    const latest = s.entries[s.entries.length - 1];
    return `<p class="gp-note"><b>The Chalk Wall</b> — by the ${rr ? 'lawn' : 'plaza'}, the campus diary in chalk: students, Muse, your titles, your shade, and one line a day from you. ${latest ? `Latest: “${esc(latest.text)}” — ${esc(latest.who)}. ` : ''}Your lines ${s.writes}, hearts chalked ${s.hearts}.</p>`;
  }

  return Object.assign(wall, {
    nearest, act, diaryHtml,
    interact() { return nearest() ? open() : false; },
    update(dt, mode) {
      cd = Math.max(0, cd - dt);
      readCd = Math.max(0, readCd - dt);
      if (mode && mode !== 'play' && mode !== 'title') return;
      // Load-slot replaces state.wall in place (run 89): reseed an empty
      // board and redraw the face when the entries identity changes.
      if (!S().entries.length) S().entries = SEED.map(e => ({ day: dayKeyOf(), ...e }));
      const sig = `${S().entries.length}|${S().entries.at(-1)?.text ?? ''}|${S().entries.at(-1)?.hearts ?? 0}`;
      if (sig !== wall._sig) { wall._sig = sig; drawBoard(); }
      campusWrites(mode);
      if (!at || !group) return;
      const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
      group.visible = d < 180;
      // Passing by, you catch somebody reading it — the wall being a place.
      if (mode === 'play' && d < 8 && d > 3.8 && readCd <= 0 &&
          !player.vehicle && !player.seat && !player.swimming && !player.flying && !busy()) {
        readCd = 480;
        const e = S().entries[S().entries.length - 1];
        if (e) say(`Somebody is reading the Chalk Wall, smiling at ${e.who}’s line.`);
      }
    },
  });
}
