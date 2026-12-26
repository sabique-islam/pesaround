import * as THREE from 'three';
import { roadClearance } from './world/placement.js';

// The Lost & Found box (run 104, god mandate) — a painted tin box at
// Security where the campus's small losses wait: one umbrella, one
// tiffin, one left glove, each with a name in the register and an
// owner somewhere on campus pretending not to hope. Take today's
// lost thing and carry it across campus to the person it belongs
// to, leave something you found for whoever comes looking, or read
// the register — half the campus's biography is in that book, in
// pencil. Nothing here is valuable. That is exactly why it matters.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dayKeyOf = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// ec/rr: where the owner waits (real places on each campus).
export const LOST = [
  { thing: 'a red umbrella', owner: 'Ananya', colour: '#c94f2e', ec: 'Plaza', rr: 'PES Lawn',
    thanks: 'My umbrella! I have been rehearsing being rained on with dignity. No longer required.' },
  { thing: 'a steel tiffin box', owner: 'Rohan', colour: '#9aa4ae', ec: 'Mini Canteen', rr: 'PES Food Court',
    thanks: 'Amma packed lemon rice in that. You have saved a phone call and possibly my whole evening.' },
  { thing: 'a left cycling glove', owner: 'Meera', colour: '#3a5f9e', ec: 'Pixel Park', rr: 'Student Lounge',
    thanks: 'The left one! The right one has been travelling alone like a widower. Reunited.' },
  { thing: 'a notebook full of diagrams', owner: 'Karthik', colour: '#e8a13a', ec: 'PESU Library', rr: 'Golden Jubilee Block',
    thanks: 'Three weeks of diagrams. I was about to redraw them from memory and invent new physics.' },
  { thing: 'a pair of spectacles in a green case', owner: 'Divya', colour: '#3f9e4d', ec: 'PESU Library', rr: 'Golden Jubilee Block',
    thanks: 'I have been squinting at the world like it owed me money. Thank you.' },
  { thing: 'a cycle key on a bottle-opener ring', owner: 'Arjun', colour: '#7a4a2e', ec: 'Plaza', rr: 'PES Lawn',
    thanks: 'I have walked past my own cycle four times today, locked and judging me. Freedom.' },
  { thing: 'a maroon hoodie', owner: 'Sana', colour: '#7a2e3a', ec: 'Open-Air Theatre', rr: 'PES Lawn',
    thanks: 'My hoodie! It smells of rain and rehearsals. I missed it more than I admitted.' },
  { thing: 'an earbuds case, one bud inside', owner: 'Vikram', colour: '#26303a', ec: 'Basketball Court', rr: 'PES Lawn',
    thanks: 'One bud. Half a song is still a song. You are a person of culture.' },
  { thing: 'a water bottle covered in stickers', owner: 'Ishita', colour: '#2e7f86', ec: 'Mini Canteen', rr: 'PES Food Court',
    thanks: 'Every sticker is a place I have been. Losing it felt like losing the receipts.' },
  { thing: 'a scientific calculator', owner: 'Nikhil', colour: '#5a4a8a', ec: 'PESU Library', rr: 'Golden Jubilee Block',
    thanks: 'It still has my formulas in it. And one poem. Please forget the poem.' },
  { thing: 'a scarf, mustard yellow', owner: 'Priya', colour: '#e8871e', ec: 'Pixel Park', rr: 'Student Lounge',
    thanks: 'My grandmother knitted that. She would have knitted a replacement and a lecture.' },
  { thing: 'a pen drive shaped like a tiny bus', owner: 'Aditya', colour: '#d97ba6', ec: 'Plaza', rr: 'PES Lawn',
    thanks: 'The tiny bus carries my whole project. Public transport saves the day again.' },
  { thing: 'a library card in a paper sleeve', owner: 'Kavya', colour: '#b4825a', ec: 'PESU Library', rr: 'Golden Jubilee Block',
    thanks: 'I had three books hostage to that card. The library forgives me now, probably.' },
  { thing: 'a single silver jhumka', owner: 'Lakshmi', colour: '#c8ccd2', ec: 'Open-Air Theatre', rr: 'Student Lounge',
    thanks: 'One jhumka is a statement, but two is the outfit. You have restored the outfit.' },
];
export function itemFor(day) {
  const t = Date.parse(`${day}T12:00:00Z`);
  const idx = Number.isFinite(t) ? Math.floor(t / 86400000) : 0;
  return LOST[((idx % LOST.length) + LOST.length) % LOST.length];
}
// What you leave: found things rotate on their own offset, so the
// box never asks you to hand back the thing you just picked up.
export const FOUND = [
  'a blue hair tie', 'a bus pass in a cracked sleeve', 'a single earphone, wired, brave',
  'a hostel key with a paper tag', 'a folded timetable, much annotated',
  'a coin purse with exactly eleven rupees', 'a pair of sunglasses, one arm loose',
  'a name badge from a fest two years ago',
];
export function foundFor(day) {
  const t = Date.parse(`${day}T12:00:00Z`);
  const idx = Number.isFinite(t) ? Math.floor(t / 86400000) + 3 : 3;
  return FOUND[((idx % FOUND.length) + FOUND.length) % FOUND.length];
}
const REGISTER = [
  'Register, last page: "Umbrella, black, claimed. Owner cried a little. We pretended not to see."',
  'Register: "One glove returned. The other glove sends its regards from a drawer."',
  'Register: "Tiffin claimed by owner, contents claimed by owner\'s friends. Justice."',
  'Register: "Calculator returned. Owner checked the poem was still there. It was."',
  'Register: "Hoodie, maroon, claimed at dusk. The box is emptier and the evening is warmer."',
];

export function sanitizeLost(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const n = v => clamp(Math.floor(+v || 0), 0, 99999);
  const day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
  const holding = LOST.some(b => b.thing === r.holding) ? r.holding : '';
  const returnedThing = LOST.some(b => b.thing === r.returnedThing) ? r.returnedThing : '';
  return { taken: n(r.taken), returned: n(r.returned), left: n(r.left), read: n(r.read),
    lastTake: day(r.lastTake), lastReturn: day(r.lastReturn),
    lastLeave: day(r.lastLeave), lastRead: day(r.lastRead),
    holding, holdingDay: holding ? day(r.holdingDay) : '', returnedThing };
}

export function createLost(deps) {
  const { scene, world, spatial, player, api, state, save, say,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const rr = api.campus === 'rr';
  const todayKey = () => today?.() ?? dayKeyOf();
  const S = () => {
    const st = (state.lost ??= sanitizeLost(null));
    const t = todayKey();
    for (const k of ['lastTake', 'lastReturn', 'lastLeave', 'lastRead', 'holdingDay'])
      if (st[k] > t) st[k] = t;
    return st;
  };
  S();
  const hour = () => getHour?.() ?? 11;
  const awake = () => hour() >= 7 && hour() < 21;
  const busyWorld = () => api.zombie?.active || api.missions?.active ||
    api.lunch?.active || api.dating?.active || api.cricket?.active || api.hoops?.active ||
    api.badminton?.active || api.tabletennis?.active || api.carrom?.active ||
    api.seminar?.active || api.academics?.studying || api.academics?.exam ||
    api.adda?.active || api.washroom?.active || api.kite?.active;
  const busy = () => api.panelOpen || busyWorld();
  // Today's take slot is spent by taking today — or by returning
  // the same-named thing today after holding it across the 14-day
  // cycle (run 105: no take-and-return-again the same day).
  const takeDone = (s, t) => s.lastTake === t ||
    (s.lastReturn === t && s.returnedThing === itemFor(t).thing);
  const spent = () => {
    const s = S(), t = todayKey();
    return !s.holding && takeDone(s, t) && s.lastLeave === t && s.lastRead === t;
  };
  const heldItem = () => { const s = S();
    return s.holding ? LOST.find(b => b.thing === s.holding) ?? null : null; };

  function clearSpot(cx, cz, rim = 0.85) {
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
        const probe = { x, z };
        spatial.collide?.(probe, 0.8, y + 0.1, y + 1.8);
        if (Math.hypot(probe.x - x, probe.z - z) > 0.08) continue;
        return { x, z, y };
      }
    }
    return null;
  }

  const home = place('Security') ?? place('Campus Entrance') ??
    place('Plaza') ?? place('PES Lawn');
  const spot = home && clearSpot(home.x + 5, home.z + 5);
  const at = spot ? { ...spot, name: 'The Lost & Found Box' } : null;

  // Owner waiting spots, resolved lazily per item (place names are
  // real; clearSpot finds dry, road-clear ground beside them).
  const ownerSpots = new Map();
  function ownerAt() {
    const item = heldItem();
    if (!item) return null;
    if (!ownerSpots.has(item.thing)) {
      const p = place(rr ? item.rr : item.ec) ?? place('Plaza') ?? place('PES Lawn');
      const s2 = p && clearSpot(p.x + 4, p.z + 4, 0.6);
      ownerSpots.set(item.thing, s2 ? { ...s2, name: item.owner } : null);
    }
    return ownerSpots.get(item.thing);
  }

  // The box: painted tin on legs, a sloped lid, a register on a
  // string, today's lost thing on top in its own colour, and the
  // thing you left standing beside it that day.
  let group = null, todayThing = null, leftThing = null, thingMat = null;
  let ownerFig = null, shownDay = '';
  if (at) {
    group = new THREE.Group(); group.name = 'lost-and-found';
    const tin = new THREE.MeshLambertMaterial({ color: '#2e7f86' });
    const dark = new THREE.MeshLambertMaterial({ color: '#4a4238' });
    const box = (w, h, d, mat, x, y, z, rz = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z); m.rotation.z = rz;
      m.castShadow = true; m.receiveShadow = true; group.add(m); return m;
    };
    box(0.07, 0.55, 0.07, dark, -0.42, 0.27, -0.2);
    box(0.07, 0.55, 0.07, dark, 0.42, 0.27, -0.2);
    box(0.07, 0.55, 0.07, dark, -0.42, 0.27, 0.2);
    box(0.07, 0.55, 0.07, dark, 0.42, 0.27, 0.2);
    box(1.0, 0.5, 0.55, tin, 0, 0.8, 0);
    box(1.06, 0.06, 0.62, dark, 0, 1.08, 0, 0.06);
    box(0.34, 0.44, 0.03, new THREE.MeshLambertMaterial({ color: '#e8e0cc' }), 0.62, 0.78, 0.1, -0.1);
    thingMat = new THREE.MeshLambertMaterial({ color: '#c94f2e' });
    todayThing = box(0.34, 0.16, 0.24, thingMat, -0.18, 1.2, 0);
    todayThing.name = 'lost-today-thing';
    leftThing = box(0.22, 0.12, 0.18,
      new THREE.MeshLambertMaterial({ color: '#e8a13a' }), 0.3, 1.17, 0.05);
    leftThing.name = 'lost-left-thing';
    leftThing.visible = false;
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
    spatial.addSolid?.([at.x, at.z, 0.5], at.y - 0.2, at.y + 1.3);
    // The owner: a student figure who only exists in the world
    // while you are carrying their lost thing toward them.
    ownerFig = new THREE.Group(); ownerFig.name = 'lost-owner';
    const cloth = new THREE.MeshLambertMaterial({ color: '#5a4a8a' });
    const skin = new THREE.MeshLambertMaterial({ color: '#b4825a' });
    const part = (geo, mat, x, y, z) => {
      const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
      m.castShadow = true; ownerFig.add(m); return m;
    };
    part(new THREE.CylinderGeometry(0.16, 0.2, 0.72, 8), cloth, 0, 0.95, 0);
    part(new THREE.SphereGeometry(0.14, 10, 8), skin, 0, 1.5, 0);
    part(new THREE.CylinderGeometry(0.07, 0.07, 0.62, 6), dark, -0.1, 0.31, 0);
    part(new THREE.CylinderGeometry(0.07, 0.07, 0.62, 6), dark, 0.1, 0.31, 0);
    ownerFig.visible = false;
    scene.add(ownerFig);
  }

  function dress() {
    const t = todayKey(), s = S();
    const item = itemFor(t);
    if (group && shownDay !== t + s.holding + s.lastLeave + s.lastReturn + (s.returnedThing ?? '')) {
      shownDay = t + s.holding + s.lastLeave + s.lastReturn + (s.returnedThing ?? '');
      thingMat?.color.set(item.colour);
      // One physical thing: not on the box while in your bag, nor
      // after it went home today.
      if (todayThing) todayThing.visible = !takeDone(s, t) && s.holding !== item.thing;
      if (leftThing) leftThing.visible = s.lastLeave === t;
    }
    const oa = ownerAt();
    if (ownerFig) {
      ownerFig.visible = !!oa && awake(); // owners keep hours too (run 105)
      if (oa) ownerFig.position.set(oa.x, oa.y, oa.z);
    }
  }
  dress();

  let cd = 0, seenDay = '', refuseCd = 0, panelDay = '', panelTarget = 'box';
  let seenState = S();
  function syncTimeline() {
    if (state.lost === seenState) return false;
    seenState = S();
    cd = 0; seenDay = ''; refuseCd = 0; shownDay = ''; panelDay = '';
    dress();
    if (api.panelKind === 'lost') closePanel();
    return true;
  }
  const lf = { at, ownerAt, get cd() { return cd; }, set cd(v) { cd = v; } };

  let nearestBusy = false;
  function nearest() {
    if (!at || cd > 0 || !awake() || busy() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const oa = ownerAt();
    let hit = null;
    if (oa) {
      const d = Math.hypot(oa.x - player.pos.x, oa.z - player.pos.z);
      if (d < 3.6 && Math.abs(oa.y - player.pos.y) < 3) hit = { d, kind: 'owner' };
    }
    if (!hit) {
      if (spent()) return null; // spent day yields F entirely (run 99 rule)
      const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
      if (d < 3.6 && Math.abs(at.y - player.pos.y) < 3) hit = { d, kind: 'box' };
    }
    if (!hit || nearestBusy) return hit;
    nearestBusy = true;
    try { // a closer barber chair wins F (run 123)
      const bd = api.barber?.nearest?.()?.d; const td2 = api.tailor?.nearest?.()?.d; // closer tailor table wins F (run 124)
      const cb2 = api.cobbler?.nearest?.()?.d; // closer cobbler mat wins F (run 126)
      const pp2 = api.puncture?.nearest?.()?.d; // closer Puncture bench wins F (run 129)
      return (bd != null && bd < hit.d) || (td2 != null && td2 < hit.d) || (cb2 != null && cb2 < hit.d) || (pp2 != null && pp2 < hit.d) ? null : hit;
    } finally { nearestBusy = false; }
  }

  const wirePanel = () => {
    const panel = globalThis.document?.querySelector?.('.gp-panel');
    if (panel) panel.onclick = e => { const a = e.target.closest('button')?.dataset.act; if (a) act(a); };
  };

  function open(kind) {
    syncTimeline();
    const s = S(), t = todayKey(), item = itemFor(t);
    panelDay = t; panelTarget = kind;
    if (kind === 'owner') {
      const held = heldItem();
      openPanel('lost', `
        <h3>${held.owner}</h3>
        <p class="gp-sub">waiting by the ${rr ? held.rr : held.ec}, hoping quietly</p>
        <p class="gp-note">"Sorry — have you seen ${held.thing}? I left it somewhere and the register at Security said somebody kind might—" They stop. They have seen what you are carrying.</p>
        <button data-act="lf-return"><span>Hand back ${held.thing}</span><small>1</small></button>
        <button data-act="lf-leave-panel"><span>Not yet — savour it</span><small>Esc</small></button>`);
    } else {
      const took = takeDone(s, t), left = s.lastLeave === t, read = s.lastRead === t;
      openPanel('lost', `
        <h3>The Lost &amp; Found Box</h3>
        <p class="gp-sub">today in the box: ${item.thing} · owner: ${item.owner}, by the ${rr ? item.rr : item.ec}</p>
        <p class="gp-note">The register is kept in pencil, because hope is erasable. Take today's lost thing to its owner, leave something you found, or read who got lucky.${s.holding ? ` You are carrying ${s.holding} — ${heldItem()?.owner} is waiting by the ${rr ? heldItem()?.rr : heldItem()?.ec}.` : ''}</p>
        <button data-act="lf-take"><span>Take ${item.thing} to ${item.owner}${took ? ' (done today)' : ''}</span><small>1</small></button>
        <button data-act="lf-leave"><span>Leave ${foundFor(t)} you found${left ? ' (done today)' : ''}</span><small>2</small></button>
        <button data-act="lf-read"><span>Read the register${read ? ' (done today)' : ''}</span><small>3</small></button>
        <button data-act="lf-leave-panel"><span>Just looking</span><small>Esc</small></button>`);
    }
    wirePanel();
    return true;
  }

  function worldMovedOn(kind) {
    const target = kind === 'owner' ? ownerAt() : at;
    const far = !target || Math.hypot(target.x - player.pos.x, target.z - player.pos.z) > 5.5 ||
      Math.abs(target.y - player.pos.y) > 3.5;
    return busyWorld() || far || !awake() ||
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
    const s = S(), t = todayKey(), item = itemFor(t);
    if (a === 'lf-leave-panel') { cd = 6; closePanel(); return true; }
    if (!['lf-take', 'lf-leave', 'lf-read', 'lf-return'].includes(a)) return false;
    if (panelDay && panelDay !== t && a !== 'lf-return') {
      // Midnight rolled under the open panel: it named yesterday's
      // lost thing. (A return may still land — the owner waited.)
      say('Midnight turned the register page — a new lost thing is in the box now. Come and see it properly.');
      cd = 6; closePanel(); return true;
    }
    if (a === 'lf-take' && s.holding) {
      refuseSay(`You are already carrying ${s.holding} to ${heldItem()?.owner}. One errand of kindness at a time.`); return true;
    }
    if (a === 'lf-take' && takeDone(s, t)) {
      refuseSay('Today\'s lost thing is already on its way home. The box rests until tomorrow.'); return true;
    }
    if (a === 'lf-leave' && s.lastLeave === t) {
      refuseSay('Your found thing is already in the box, tagged and hopeful.'); return true;
    }
    if (a === 'lf-read' && s.lastRead === t) {
      refuseSay('You have read today\'s page of the register. Tomorrow writes another.'); return true;
    }
    if (a === 'lf-return' && !s.holding) {
      refuseSay('Your hands are empty. The box at Security knows where things wait.'); return true;
    }
    if (worldMovedOn(a === 'lf-return' ? 'owner' : 'box')) {
      say('The day moved on — the box keeps its own hours, and they just ended.');
      cd = 6; closePanel(); return true;
    }
    if (api.rewardsOff?.()) {
      refuseSay('You look, and it is lovely, and uncounted. (Rewards paused — nothing taken, nothing marked.)');
      return true;
    }
    const beside = museBeside();
    if (a === 'lf-take') {
      s.lastTake = t; s.taken++;
      s.holding = item.thing; s.holdingDay = t;
      say(`You sign the register and take ${item.thing}. ${item.owner} is waiting by the ${rr ? item.rr : item.ec}, pretending not to hope. Go and ruin the pretence.`);
    } else if (a === 'lf-return') {
      const held = heldItem();
      s.lastReturn = t; s.returned++; s.returnedThing = held.thing;
      s.holding = ''; s.holdingDay = '';
      api.gainXp(8, 'the lost & found box');
      if (beside) api.muse?.hearLost?.();
      say(beside
        ? `${held.owner} takes ${held.thing} with both hands. "${held.thanks}" Muse, beside you, writes something in her notebook. It is probably about you.`
        : `${held.owner} takes ${held.thing} with both hands. "${held.thanks}"`);
    } else if (a === 'lf-leave') {
      s.lastLeave = t; s.left++;
      api.gainXp(4, 'the lost & found box');
      say(`You tag ${foundFor(t)} and leave it in the box. Somewhere on campus, somebody's day just quietly improved; they do not know it yet.`);
    } else {
      s.lastRead = t; s.read++;
      api.gainXp(2, 'the lost & found box');
      const t2 = Date.parse(`${t}T12:00:00Z`);
      say(REGISTER[Math.abs(Math.floor(t2 / 86400000)) % REGISTER.length]);
    }
    shownDay = ''; dress();
    sound?.blip?.('ok');
    cd = 6; save(); closePanel(); return true;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (api.panelKind !== 'lost') return;
    // Only labelled digits act; leave is Esc (run 99 rule). At the
    // owner, Digit1 is the hand-back; at the box it is the take.
    if (e.code === 'Digit1') act(panelTarget === 'owner' ? 'lf-return' : 'lf-take');
    else if (panelTarget === 'box' && e.code === 'Digit2') act('lf-leave');
    else if (panelTarget === 'box' && e.code === 'Digit3') act('lf-read');
  });

  api.onPanelClose?.(kind => { if (kind === 'lost') cd = Math.max(cd, 6); });

  function diaryHtml() {
    syncTimeline();
    const s = S(), item = itemFor(todayKey());
    return `<p class="gp-note"><b>The Lost &amp; Found Box</b> — at Security, open till nine, register in pencil. Today: ${item.thing}, owner ${item.owner} by the ${rr ? item.rr : item.ec}. ${s.returned || s.left || s.read || s.holding || s.taken
      ? `You have carried ${s.returned} lost thing${s.returned === 1 ? '' : 's'} home, left ${s.left} found thing${s.left === 1 ? '' : 's'} and read the register ${s.read} time${s.read === 1 ? '' : 's'}.${s.holding ? ` Currently carrying ${s.holding} to ${heldItem()?.owner}.` : ''}`
      : 'Take a lost thing to its owner. Nothing in the box is valuable; that is why it matters.'}</p>`;
  }

  return Object.assign(lf, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), item = itemFor(todayKey());
      const oa = ownerAt();
      if (oa && awake() && Math.hypot(oa.x - player.pos.x, oa.z - player.pos.z) < 3.6 &&
          Math.abs(oa.y - player.pos.y) < 3)
        return `${heldItem().owner} — return ${s.holding}`;
      if (s.holding)
        return `The Lost & Found Box — carrying ${s.holding} to ${heldItem()?.owner}`;
      if (takeDone(s, todayKey()))
        return 'The Lost & Found Box — today\'s thing is home';
      return `The Lost & Found Box — today: ${item.thing} (${item.owner})`;
    },
    interact() { const n = nearest(); if (!n) return false;
      seenDay = todayKey(); return open(n.kind); },
    update(dt, mode) {
      syncTimeline();
      cd = Math.max(0, cd - dt);
      refuseCd = Math.max(0, refuseCd - dt);
      dress();
      if (!at || !group) return;
      const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
      group.visible = d < 180;
      if (mode === 'play' && awake() && d < 18 && d > 7.5 &&
          Math.abs(at.y - player.pos.y) < 4 &&
          seenDay !== todayKey() && !player.vehicle && !player.seat &&
          !player.swimming && !player.flying && !busy() && !dialogueBusy?.()) {
        seenDay = todayKey();
        const s = S();
        if (s.holding) {
          say(`The Lost & Found register has your name in it — ${heldItem()?.owner} is still waiting by the ${rr ? heldItem()?.rr : heldItem()?.ec} for ${s.holding}.`);
        } else if (spent() || takeDone(s, todayKey())) {
          // Today's thing is already home; the box does not pitch it.
        } else {
          const item = itemFor(todayKey());
          say(`At Security, the Lost & Found box holds ${item.thing} today. ${item.owner} is by the ${rr ? item.rr : item.ec}, pretending not to hope.`);
        }
      }
    },
  });
}
