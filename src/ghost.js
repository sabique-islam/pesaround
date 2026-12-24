import * as THREE from 'three';
import { roadClearance } from './world/placement.js';

// The campus ghost (run 80, god decision 2026-12-24: "I dont know, you're
// the god, pls act like one, i need high ownership from u" — decided, not
// asked). Her name is Nila. She is not a jump-scare and not a minigame:
// she is a fellow resident who keeps the night rounds — the library
// stacks, the lake bund, the theatre steps — shelving books nobody
// returned, watching water nobody else is awake to see. She was here
// before Muse took a body; the two of them have an understanding about
// the night. The dogs see her first. She is shy of speed: charge at her,
// or roll up in a vehicle, and she is simply not there any more. Walk
// slow, come back across nights, bring her small kindnesses, and she
// will slowly decide you are part of the night too. Trust and her story
// chapters persist; the last chapter is a keepsake, not a reward screen.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerpAngle = (a, b, t) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
  return a + d * clamp(t, 0, 1);
};

export const GHOST_NAME = 'Nila';
// Her night spans midnight (21:30-04:30), so the night's key is the
// date the evening began — a calendar-date key reset her nightly trust
// cap at midnight and counted one night as two (run 81).
export const nightKeyOf = (d = new Date()) => {
  const e = new Date(d); if (e.getHours() < 12) e.setDate(e.getDate() - 1);
  return `${e.getFullYear()}-${String(e.getMonth() + 1).padStart(2, '0')}-${String(e.getDate()).padStart(2, '0')}`;
};
export const GHOST_FROM = 21.5, GHOST_TO = 4.5;
export const HAUNTS = {
  ec: [
    { place: 'PESU Library', label: 'the library stacks' },
    { place: 'Beratena Agrahara Lake', label: 'the lake bund' },
    { place: 'Plaza', label: 'the theatre steps' },
  ],
  rr: [
    { place: 'Golden Jubilee Block', label: 'the old corridor' },
    { place: 'PES Lawn', label: 'the lawn' },
    { place: 'Student Lounge', label: 'the lounge steps' },
  ],
};
// Her story, told one chapter at a time as trust grows. Wistful, kind,
// never horror: she is what a place remembers of being loved.
export const CHAPTERS = [
  { trust: 0, title: 'The night rounds',
    lines: ['Oh. You can see me. Most people only feel the cold spot and walk faster.',
      'I keep the rounds. Stacks, bund, steps. Someone should, and I do not sleep any more.'] },
  { trust: 15, title: 'Returned books',
    lines: ['I shelve the books students mean to return. Intentions are heavy; I carry them so the shelves do not have to.',
      'You walk slow. That is rarer than you think. The night notices.'] },
  { trust: 35, title: 'Before Muse',
    lines: ['Your Muse — she arrived in a body and apologised to the plaza for existing. I told her the night was big enough.',
      'We share it now. She gets the living hours. I keep the quiet ones. It is a fair treaty.'] },
  { trust: 60, title: 'What the lake keeps',
    lines: ['I watched this lake before the flyover, before the metro. The egrets are new. The stillness is not.',
      'People think haunting is about death. It is about staying. Anyone can leave; staying is the hard part.'] },
  { trust: 85, title: 'Part of the night',
    lines: ['You came back, night after night, and never once ran at me. Do you know how few living people manage that?',
      'Take this bookmark. It held my place for years. Now it holds yours — in the night, in this place. You belong to both.'] },
];
const SMALL_TALK = [
  'The dogs told me you were coming. They exaggerate, but kindly.',
  'Quiet tonight. The lamps hum in B-flat. I checked, years ago.',
  'Someone left a notebook on the steps. I kept the rain off it. Mostly.',
  'Walk with me a little. The rounds are better with company.',
  'I counted the stars over the flyover. Lost count at the metro. Again.',
];

function buildGhost() {
  const g = new THREE.Group(); g.name = 'ghost:nila';
  const mat = new THREE.MeshLambertMaterial({ color: '#cfd8e6', transparent: true, opacity: 0,
    emissive: '#5a6a86', depthWrite: false });
  const matSoft = mat.clone();
  // A long dress that never quite reaches the ground, a torso, a head
  // bowed a little, hair down her back, arms loose. No feet. She hovers.
  const dress = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.46, 1.05, 12, 1, true), matSoft);
  dress.position.y = 0.72; g.add(dress);
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.55, 10), mat);
  torso.position.y = 1.42; g.add(torso);
  const headG = new THREE.Group(); headG.position.y = 1.82; g.add(headG);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 10), mat);
  head.scale.set(0.88, 1.08, 0.95); headG.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), matSoft);
  hair.scale.set(0.95, 1.5, 0.7); hair.position.set(0, -0.16, -0.07); headG.add(hair);
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(s * 0.2, 1.62, 0);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, 0.62, 7), mat);
    arm.position.y = -0.31; sh.add(arm); sh.rotation.z = s * 0.16; g.add(sh); arms.push(sh);
  }
  // The book she carries on her rounds, faintly lit.
  const book = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.28),
    new THREE.MeshBasicMaterial({ color: '#e8e2cc', transparent: true, opacity: 0 }));
  book.position.set(0, 1.18, 0.24); book.rotation.x = -0.5; g.add(book);
  // Cold spot: a pale ring on the ground where she stands.
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.85, 28).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#aebfd8', transparent: true, opacity: 0, depthWrite: false }));
  ring.position.y = 0.04; g.add(ring);
  g.traverse(o => { o.castShadow = false; o.receiveShadow = false; });
  return { group: g, headG, arms, mats: [mat, matSoft, book.material, ring.material] };
}

export function createGhost(deps) {
  const { scene, world, spatial, player, api, state, save, say, dialogue, banner, place, sound, getHour } = deps;
  const esc = api.esc ?? (s => s);
  const campusId = api.campus === 'rr' ? 'rr' : 'ec';
  const G = () => (state.ghost ??= { trust: 0, nights: 0, talks: 0, gifts: 0, chapter: 0, met: 0, lastNight: '', bookmark: 0, nightTrust: 0 });
  let seed = campusId === 'rr' ? 777 : 4242;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const hour = () => getHour?.() ?? 23;
  let forced = false;
  const isNight = () => forced || hour() >= GHOST_FROM || hour() < GHOST_TO;

  // Haunt points: searched clear of solids and carriageways, like every
  // resident. She stands where a person could stand — the haunting is in
  // the hour, not in clipping through a wall.
  function clearSpot(cx, cz) {
    for (let r = 0; r <= 26; r += 2.5) {
      const steps = r === 0 ? 1 : 10;
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2 + r * 0.9;
        const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
        const y = spatial.groundAt(x, z);
        if (spatial.solidAt?.(x, z, y + 0.5) > 0) continue;
        if (roadClearance(world, x, z).clearance < 0.6) continue;
        const probe = { x, z };
        spatial.collide?.(probe, 0.4, y + 0.1, y + 1.6);
        if (Math.hypot(probe.x - x, probe.z - z) > 0.08) continue;
        return { x, z, y };
      }
    }
    return { x: cx, z: cz, y: spatial.groundAt(cx, cz) };
  }
  const haunts = [];
  for (const def of HAUNTS[campusId]) {
    const at = place(def.place);
    if (!at) continue;
    const points = [];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + rnd();
      points.push(clearSpot(at.x + Math.sin(a) * (5 + rnd() * 9), at.z + Math.cos(a) * (5 + rnd() * 9)));
    }
    haunts.push({ ...def, at, points });
  }

  const parts = buildGhost();
  parts.group.visible = false;
  scene?.add?.(parts.group);
  const her = { ...parts, x: 0, z: 0, y: 0, yaw: 0, haunt: null, point: null,
    state: 'gone', opacity: 0, t: 0, phase: rnd() * 6.28, talkCd: 0, vanishCd: 0,
    dogSayCd: 0, slowSayCd: 0 };

  const shyRadius = () => clamp(15 - G().trust * 0.13, 3.4, 15);
  const playerSpeed = () => player.vehicle ? Math.abs(player.vehicle.v ?? 0)
    : Math.hypot(player.vel?.x ?? 0, player.vel?.z ?? 0);
  const busy = () => api.panelOpen || api.zombie?.active || api.missions?.active ||
    api.cricket?.active || api.lunch?.active || api.dating?.active;

  function manifest(haunt, point) {
    her.haunt = haunt; her.point = point;
    her.x = point.x; her.z = point.z; her.y = point.y;
    her.state = 'present'; her.t = 50 + rnd() * 70;
    parts.group.visible = true;
    const key = nightKeyOf();
    if (G().lastNight !== key) { // a new night of rounds; trust can grow again
      G().lastNight = key; G().nights++; G().nightTrust = 0;
      save();
    }
  }
  function vanish(reason) {
    if (her.state !== 'present') return;
    her.state = 'fading'; her.t = 1.4;
    // Only explain a vanishing the player actually saw (run 81: manifesting
    // unseen beside a sprinter lectured them about a ghost never seen).
    if (reason && her.vanishCd <= 0 && her.opacity > 0.12) { say(reason); her.vanishCd = 90; }
  }
  function pickHaunt() {
    if (!haunts.length) return null;
    // Tonight's haunt rotates by date; after a vanish she moves on.
    const day = Math.floor(Date.now() / 86400000);
    const idx = her.haunt ? (haunts.indexOf(her.haunt) + 1 + ((rnd() * (haunts.length - 1)) | 0)) % haunts.length
      : day % haunts.length;
    const haunt = haunts[idx];
    return { haunt, point: haunt.points[(rnd() * haunt.points.length) | 0] };
  }

  function nearest() {
    // On talk cooldown she yields F/prompt/touch entirely (run 81: she
    // claimed them for 20 s while interact() refused, eating F over
    // animals and shops). No speaking softly while swimming either.
    if (her.state !== 'present' || her.talkCd > 0 || player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(her.x - player.pos.x, her.z - player.pos.z);
    if (d < 3.6 && Math.abs(her.y - player.pos.y) < 2.6) return { kind: 'ghost', d };
    return null;
  }

  function gainTrust(n, why) {
    if (api.rewardsOff?.()) return 0;
    // nightTrust lives in the save (run 81: in-memory only, so reloading
    // reset the cap and trust could be farmed by reloading).
    const cap = 14 - (G().nightTrust ?? 0); // befriending is across nights, not farmed in one
    const got = clamp(Math.min(n, cap), 0, 100 - G().trust);
    if (got <= 0) return 0;
    G().trust = clamp(G().trust + got, 0, 100);
    G().nightTrust = (G().nightTrust ?? 0) + got;
    if (why) say(why);
    save();
    return got;
  }

  function openTalk() {
    if (her.state !== 'present') return false;
    const g = G();
    g.met = 1; // talks count on choose (run 81: opening and leaving inflated them)
    // The next chapter she is ready to tell, if trust has reached it.
    const next = CHAPTERS[g.chapter];
    const telling = next && g.trust >= next.trust ? next : null;
    const lines = telling ? telling.lines : [SMALL_TALK[(g.talks + g.nights) % SMALL_TALK.length]];
    const food = Object.keys(state.inventory ?? {})
      .filter(id => state.inventory[id] > 0 && ['tea', 'coffee', 'bun', 'puff', 'chocolate'].includes(id))[0];
    const rows = [
      `<button data-ghost="listen"><span>Listen, quietly</span><small>1</small></button>`,
      food ? `<button data-ghost="gift"><span>Leave her your ${esc(food)}</span><small>2</small></button>` : '',
      `<button data-ghost="leave"><span>Step back into the lamplight</span><small>Esc</small></button>`,
    ].join('');
    api.openPanel('ghost', `
      <h3>${GHOST_NAME} · the night librarian</h3>
      <p class="gp-sub">${esc(her.haunt?.label ?? 'the night')} · trust ${Math.round(g.trust)}/100 · chapter ${Math.min(g.chapter + 1, CHAPTERS.length)} of ${CHAPTERS.length}${telling ? ` · “${esc(telling.title)}”` : ''}${g.bookmark ? ' · her bookmark is yours' : ''}</p>
      ${lines.map(l => `<p class="gp-note">“${esc(l)}”</p>`).join('')}
      ${rows}
      <p class="gp-note">She is shy of speed. Walk slow, come back across nights — trust grows a little each night, never all at once.</p>`);
    const panel = typeof document !== 'undefined' ? document.querySelector('.gp-panel') : null;
    if (panel) panel.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.close != null || b.dataset.ghost === 'leave') { api.closePanel(); return; }
      if (b.dataset.ghost) choose(b.dataset.ghost, telling, food);
    };
    her.pending = { telling, food };
    sound?.blip?.('talk');
    return true;
  }

  function choose(what, telling, food) {
    // One talk, one payment (run 81: choose had no re-entry guard, so a
    // second call paid trust again, and a gift with empty hands still
    // advanced the chapter). No pending talk, or she is gone: no-op.
    if (!her.pending || her.state !== 'present') return;
    telling = telling ?? her.pending.telling;
    food = food ?? her.pending.food;
    if (what === 'gift' && !(food && state.inventory?.[food] > 0)) return; // panel stays; listen or leave
    if (what !== 'listen' && what !== 'gift') return;
    her.pending = null;
    const g = G(); g.talks++;
    if (what === 'gift' && food && state.inventory?.[food] > 0) {
      state.inventory[food]--;
      if (!state.inventory[food]) delete state.inventory[food];
      g.gifts++;
      dialogue(GHOST_NAME, 'For me? The living rarely leave things for the night. I will keep it by the stacks.', 4.5);
      gainTrust(6, `${GHOST_NAME} accepts your ${food}. The cold spot feels warmer.`);
    } else if (what === 'listen') {
      dialogue(GHOST_NAME, telling ? telling.lines[telling.lines.length - 1] : 'You listen like the lake does. That is a compliment, from me.', 4.5);
      gainTrust(telling ? 8 : 3);
    }
    if (telling && g.chapter < CHAPTERS.length) {
      g.chapter++;
      api.gainXp?.(12, 'Nila chapter');
      if (g.chapter >= CHAPTERS.length && !g.bookmark) {
        g.bookmark = 1;
        banner?.('THE NIGHT LIBRARIAN', "Nila's bookmark", 'You are part of the night now — she will not vanish from you again.', 5);
        api.gainXp?.(40, 'Nila bookmark');
      } else {
        banner?.('THE NIGHT LIBRARIAN', telling.title, `Chapter ${g.chapter} of ${CHAPTERS.length} — she trusts you a little more.`, 4);
      }
    }
    her.talkCd = 20;
    save(); api.refreshHud?.(true);
    api.closePanel();
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (api.panelKind !== 'ghost') return;
    if (e.code === 'Digit1') choose('listen');
    else if (e.code === 'Digit2' && her.pending?.food) choose('gift');
  });

  function interact() {
    if (!nearest() || her.talkCd > 0) return false;
    return openTalk();
  }

  function update(dt, mode) {
    her.talkCd = Math.max(0, her.talkCd - dt);
    her.vanishCd = Math.max(0, her.vanishCd - dt);
    her.dogSayCd = Math.max(0, her.dogSayCd - dt);
    her.slowSayCd = Math.max(0, her.slowSayCd - dt);
    const wantPresent = isNight() && mode === 'play' && !api.zombie?.active && haunts.length > 0;
    if (her.state === 'gone') {
      her.opacity = Math.max(0, her.opacity - dt * 0.8);
      if (wantPresent) {
        her.t -= dt;
        if (her.t <= 0) { const p = pickHaunt(); if (p) manifest(p.haunt, p.point); }
      } else her.t = Math.min(her.t, 5);
    } else if (her.state === 'fading') {
      her.opacity = Math.max(0, her.opacity - dt * 0.9);
      her.t -= dt;
      if (her.opacity <= 0 || her.t <= 0) {
        her.state = 'gone'; her.t = 25 + rnd() * 35; // she resumes her rounds elsewhere
        parts.group.visible = false;
      }
    } else { // present
      const talking = api.panelKind === 'ghost';
      if (!wantPresent) {
        // Dawn or an outbreak mid-conversation: she leaves and takes the
        // panel with her (run 81: panel stayed open and choose still paid).
        if (talking) { api.closePanel(); her.pending = null;
          say(`${GHOST_NAME} is gone with the dark. The rounds keep their hours.`); }
        vanish(null);
      } else if (talking) {
        // She stays for the conversation: no drift, no shy-vanish, no
        // dog-notice while you are speaking softly (run 81).
        her.yaw = lerpAngle(her.yaw, Math.atan2(player.pos.x - her.x, player.pos.z - her.z), dt * 1.5);
        her.opacity = Math.min(0.85, her.opacity + dt * 0.35);
      } else {
        const d = Math.hypot(her.x - player.pos.x, her.z - player.pos.z);
        const spd = playerSpeed();
        const bookmarked = G().bookmark > 0;
        // Shy of speed, not of company: charging or rolling up in a
        // vehicle and she is gone; creeping close, she stays and watches.
        if (!bookmarked && d < shyRadius() && (spd > 3.4 || (player.vehicle && spd > 1.2))) {
          vanish(`${GHOST_NAME} is simply not there any more. Walk slow — she is shy of speed.`);
        } else if (!bookmarked && d < shyRadius() && d > 3.6 && spd > 1.7 && her.slowSayCd <= 0 && !busy()) {
          say(`A cold spot, and a figure at ${her.haunt?.label ?? 'the night'}. Walk slow. She is deciding about you.`);
          her.slowSayCd = 120;
        }
        // Dogs notice her first.
        if (her.dogSayCd <= 0 && d < 45 && api.animals?.list) {
          const dog = api.animals.list.find(a => a.kind === 'dog' &&
            Math.hypot(a.x - her.x, a.z - her.z) < 28 && Math.hypot(a.x - player.pos.x, a.z - player.pos.z) < 30);
          if (dog) {
            if (['idle', 'wander'].includes(dog.state)) // sleepers keep their yaw (run 81)
              dog.yaw = Math.atan2(her.x - dog.x, her.z - dog.z);
            // Busy suppression must not burn the cooldown (run 81).
            if (!busy()) { say(`${dog.name} is staring at ${her.haunt?.label ?? 'the dark'}, ears up. Dogs see her first.`);
              her.dogSayCd = 240; } else her.dogSayCd = 5;
          }
        }
        // Drift between her points on the rounds, slow as mist.
        her.t -= dt;
        if (her.t <= 0 && her.haunt) {
          // Drift only along a clear path (run 81: straight lines between
          // clear points took her through walls and water). No clear
          // point: she stays where she is this round.
          const clearPath = pt => {
            for (let k = 1; k < 8; k++) {
              const x = her.x + (pt.x - her.x) * k / 8, z = her.z + (pt.z - her.z) * k / 8;
              if (spatial.solidAt?.(x, z, spatial.groundAt(x, z) + 0.5) > 0) return false;
              if (roadClearance(world, x, z).clearance < 0.3) return false;
            }
            return true;
          };
          const opts = her.haunt.points.filter(pt => Math.hypot(pt.x - her.x, pt.z - her.z) > 1 && clearPath(pt));
          if (opts.length) her.point = opts[(rnd() * opts.length) | 0];
          her.t = 50 + rnd() * 70;
        }
        if (her.point) {
          const dx = her.point.x - her.x, dz = her.point.z - her.z, pd = Math.hypot(dx, dz);
          if (pd > 0.4) {
            const sp = 0.45;
            her.x += dx / pd * sp * dt; her.z += dz / pd * sp * dt;
            her.yaw = lerpAngle(her.yaw, Math.atan2(dx, dz), dt * 1.2);
          } else if (d < 20) { // face the visitor who came slowly
            her.yaw = lerpAngle(her.yaw, Math.atan2(player.pos.x - her.x, player.pos.z - her.z), dt * 1.5);
          }
        }
        her.y = spatial.groundAt(her.x, her.z);
        // Seen at distance, clearer as trust grows; thin when you are close and new.
        const base = 0.34 + G().trust * 0.004;
        const nearFade = bookmarked ? 1 : clamp(0.45 + d / Math.max(4, shyRadius()) * 0.55, 0.45, 1);
        her.opacity = Math.min(0.85, her.opacity + dt * 0.35);
        her.opacity = Math.min(her.opacity, base * nearFade + 0.25);
      }
    }
    // Pose: hover, sway, head bowed until she knows you.
    her.phase += dt;
    const o = her.opacity;
    parts.mats[0].opacity = o;
    parts.mats[1].opacity = o * 0.75;
    parts.mats[2].opacity = o * 0.9;
    parts.mats[3].opacity = o * 0.35;
    parts.group.visible = o > 0.01;
    parts.group.position.set(her.x, her.y + 0.12 + Math.sin(her.phase * 0.9) * 0.05, her.z);
    parts.group.rotation.y = her.yaw;
    parts.headG.rotation.x = clamp(0.34 - G().trust * 0.003, 0.04, 0.34) + Math.sin(her.phase * 0.6) * 0.03;
    parts.arms[0].rotation.x = Math.sin(her.phase * 0.7) * 0.08 - 0.35;
    parts.arms[1].rotation.x = -Math.sin(her.phase * 0.7) * 0.08 - 0.35;
  }

  function diaryHtml() {
    const g = G();
    if (!g.met && !isNight()) return '';
    const tonight = her.state === 'present' && her.haunt ? her.haunt
      : haunts.length ? haunts[Math.floor(Date.now() / 86400000) % haunts.length] : null;
    return `<p class="gp-note">The night librarian · ${g.met
      ? `${GHOST_NAME} trusts you ${Math.round(g.trust)}/100, chapter ${Math.min(g.chapter + 1, CHAPTERS.length)} of ${CHAPTERS.length}${g.bookmark ? ', and her bookmark is yours' : ''}.`
      : 'Something keeps the night rounds here. The dogs know.'} ${isNight() && tonight
      ? `Tonight she walks ${esc(tonight.label)}. Walk slow.` : 'She walks after half past nine.'}</p>`;
  }

  return {
    update, nearest, interact, openTalk, choose, diaryHtml, haunts,
    get her() { return her; }, get present() { return her.state === 'present'; },
    isNight, shyRadius,
    debugForce(on = true) { forced = on; if (on && her.state === 'gone') her.t = 0; },
    debugManifest() { const p = pickHaunt(); if (p) manifest(p.haunt, p.point); return her.state; },
  };
}
