import * as THREE from 'three';
import { roadClearance } from './world/placement.js';

// The Mess Garden (run 106, god mandate) — four raised beds behind
// the canteen where the mess grows what it can and students grow
// what they hope. A seed planted today is not a minigame: it is a
// promise you keep across real days — sprout, leaves, buds, and
// one morning something red and ready that the mess cook takes
// with both hands. Watering hurries it a little. Neglect does not
// kill it; Bengaluru rain and the mess staff see to that. This
// world remembers what you planted, and feeds you back.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dayKeyOf = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayNum = day => {
  const t = Date.parse(`${day}T12:00:00Z`);
  return Number.isFinite(t) ? Math.floor(t / 86400000) : 0;
};

export const CROPS = [
  { crop: 'tomatoes', seed: 'tomato seeds', colour: '#c94f2e', leaf: '#3f7a3a',
    harvest: 'a basket of tomatoes, still warm from the sun' },
  { crop: 'mint', seed: 'mint cuttings', colour: '#3f9e4d', leaf: '#2e7f4f',
    harvest: 'an armful of mint that perfumes the whole walk to the mess' },
  { crop: 'green chillies', seed: 'chilli seeds', colour: '#7ac74f', leaf: '#35703a',
    harvest: 'a fistful of green chillies, brave little lanterns' },
  { crop: 'coriander', seed: 'coriander seeds', colour: '#8fce62', leaf: '#4a9e4d',
    harvest: 'a bunch of coriander, roots and all, smelling of rain' },
  { crop: 'brinjals', seed: 'brinjal seeds', colour: '#5a3a7a', leaf: '#3a6b3f',
    harvest: 'three glossy brinjals, purple as evening' },
  { crop: 'curry leaves', seed: 'a curry-leaf sapling', colour: '#2e6b3a', leaf: '#2e6b3a',
    harvest: 'a spray of curry leaves for the tempering pan' },
  { crop: 'marigolds', seed: 'marigold seeds', colour: '#e8871e', leaf: '#4a7a3a',
    harvest: 'a garland of marigolds for the canteen counter' },
];
export function seedFor(day) {
  const idx = dayNum(day);
  return CROPS[((idx % CROPS.length) + CROPS.length) % CROPS.length];
}
// Growth: a bed needs four days of sky; each watering (up to two
// counted) hurries it by half a day. Absence never withers it.
export function stageOf(bed, today) {
  if (!bed) return { stage: 'empty', ready: false, age: 0 };
  const age = Math.max(0, dayNum(today) - dayNum(bed.day));
  const eff = age + Math.min(bed.waters ?? 0, 2) * 0.5;
  const stage = eff >= 4 ? 'ready' : eff >= 3 ? 'budding' : eff >= 2 ? 'leafy'
    : eff >= 1 ? 'sprouting' : 'seeded';
  return { stage, ready: eff >= 4, age, eff };
}
const STAGE_WORD = { seeded: 'just seeded, dreaming underground',
  sprouting: 'sprouting, two brave leaves up', leafy: 'leafy and pleased with itself',
  budding: 'budding — nearly there', ready: 'ready to harvest' };

export function sanitizeGarden(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const n = v => clamp(Math.floor(+v || 0), 0, 99999);
  const day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
  const beds = [0, 1, 2, 3].map(i => {
    const b = Array.isArray(r.beds) ? r.beds[i] : null;
    if (!b || typeof b !== 'object') return null;
    if (!CROPS.some(c => c.crop === b.crop) || !day(b.day)) return null;
    return { crop: b.crop, day: b.day, waters: clamp(Math.floor(+b.waters || 0), 0, 99) };
  });
  return { planted: n(r.planted), waters: n(r.waters), harvests: n(r.harvests),
    lastPlant: day(r.lastPlant), lastWater: day(r.lastWater),
    lastHarvest: day(r.lastHarvest), beds };
}

export function createGarden(deps) {
  const { scene, world, spatial, player, api, state, save, say,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const rr = api.campus === 'rr';
  const todayKey = () => today?.() ?? dayKeyOf();
  const S = () => {
    const st = (state.garden ??= sanitizeGarden(null));
    if (!Array.isArray(st.beds) || st.beds.length !== 4)
      st.beds = sanitizeGarden(st).beds;
    const t = todayKey();
    for (const k of ['lastPlant', 'lastWater', 'lastHarvest'])
      if (st[k] > t) st[k] = t;
    for (const b of st.beds) if (b && b.day > t) b.day = t;
    return st;
  };
  S();
  const hour = () => getHour?.() ?? 11;
  const awake = () => hour() >= 6 && hour() < 20;
  const busyWorld = () => api.zombie?.active || api.missions?.active ||
    api.lunch?.active || api.dating?.active || api.cricket?.active || api.hoops?.active ||
    api.badminton?.active || api.tabletennis?.active || api.carrom?.active ||
    api.seminar?.active || api.academics?.studying || api.academics?.exam ||
    api.adda?.active || api.washroom?.active || api.kite?.active;
  const busy = () => api.panelOpen || busyWorld();
  const emptyBed = s => s.beds.findIndex(b => !b);
  const readyBed = (s, t) => s.beds.findIndex(b => b && stageOf(b, t).ready);
  // Only beds watering can still hurry (two counted) are thirsty —
  // a capped bed must not claim F / farm daily XP (run 107).
  const thirsty = (s, t) => s.beds.some(b => b && !stageOf(b, t).ready && (b.waters ?? 0) < 2);
  const canPlant = (s, t) => emptyBed(s) >= 0 && s.lastPlant !== t;
  const canWater = (s, t) => thirsty(s, t) && s.lastWater !== t;
  const spent = () => {
    const s = S(), t = todayKey();
    return !canPlant(s, t) && !canWater(s, t) && readyBed(s, t) < 0;
  };

  function clearSpot(cx, cz, rim = 1.6) {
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
        // The bed row spans ±3.3 m along x (sign/can included): the
        // whole row must clear solids/roads/slopes, not just the
        // centre rim (run 107).
        let rowClear = true;
        for (let dx = -3.3; dx <= 3.31 && rowClear; dx += 1.1)
          for (const dz of [-0.55, 0, 0.55]) {
            const px = x + dx, pz = z + dz, py = spatial.groundAt(px, pz);
            if (Math.abs(py - y) > 0.35 || spatial.solidAt?.(px, pz, py + 0.5) > 0 ||
                roadClearance(world, px, pz).clearance < 0.05) rowClear = false;
          }
        if (!rowClear) continue;
        const probe = { x, z };
        spatial.collide?.(probe, 0.8, y + 0.1, y + 1.8);
        if (Math.hypot(probe.x - x, probe.z - z) > 0.08) continue;
        return { x, z, y };
      }
    }
    return null;
  }

  const home = place(rr ? 'PES Food Court' : 'Vakula Canteen') ??
    place('Plaza') ?? place('PES Lawn');
  const spot = home && clearSpot(home.x + 6, home.z + 6);
  const at = spot ? { ...spot, name: 'The Mess Garden' } : null;

  // Four raised beds in a row, a painted sign, a watering can.
  // Each bed's crop is a little green mound that grows with its
  // stage and takes its crop's colour when ready.
  let group = null;
  const bedGroups = [], bedMats = [], fruitMats = [];
  if (at) {
    group = new THREE.Group(); group.name = 'mess-garden';
    const wood = new THREE.MeshLambertMaterial({ color: '#7a5a3a' });
    const soil = new THREE.MeshLambertMaterial({ color: '#4a3524' });
    const box = (parent, w, h, d, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
    };
    for (let i = 0; i < 4; i++) {
      const bx = (i - 1.5) * 1.7;
      box(group, 1.5, 0.32, 0.9, wood, bx, 0.16, 0);
      box(group, 1.36, 0.1, 0.76, soil, bx, 0.34, 0);
      const bg = new THREE.Group(); bg.name = `garden-bed-${i}`;
      bg.position.x = bx; // scale about the bed, not the row centre (run 107)
      const leafMat = new THREE.MeshLambertMaterial({ color: '#3f7a3a' });
      const fruitMat = new THREE.MeshLambertMaterial({ color: '#c94f2e' });
      bedMats.push(leafMat); fruitMats.push(fruitMat);
      for (let k = 0; k < 5; k++) {
        const px = (k % 3 - 1) * 0.42, pz = (Math.floor(k / 3) - 0.5) * 0.4;
        const mound = new THREE.Mesh(new THREE.SphereGeometry(0.17, 7, 5), leafMat);
        mound.position.set(px, 0.46, pz); mound.scale.y = 0.75;
        mound.castShadow = true; bg.add(mound);
        const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), fruitMat);
        fruit.position.set(px + 0.12, 0.56, pz + 0.08);
        fruit.name = `garden-fruit-${i}`;
        bg.add(fruit);
      }
      bg.visible = false;
      group.add(bg); bedGroups.push(bg);
    }
    // Sign post + watering can beside the beds.
    box(group, 0.07, 1.1, 0.07, wood, -3.1, 0.55, 0.4);
    box(group, 0.85, 0.34, 0.04,
      new THREE.MeshLambertMaterial({ color: '#e8e0cc' }), -3.1, 1.05, 0.4);
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.3, 9),
      new THREE.MeshLambertMaterial({ color: '#2e7f86' }));
    can.position.set(3.05, 0.15, 0.45); can.castShadow = true; group.add(can);
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
    for (let i = 0; i < 4; i++)
      spatial.addSolid?.([at.x + (i - 1.5) * 1.7, at.z, 0.85], at.y - 0.2, at.y + 0.9);
    spatial.addSolid?.([at.x - 3.1, at.z + 0.4, 0.3], at.y - 0.2, at.y + 1.2);
    spatial.addSolid?.([at.x + 3.05, at.z + 0.45, 0.3], at.y - 0.2, at.y + 0.5);
  }

  let shownKey = '';
  function dress() {
    const s = S(), t = todayKey();
    const key = t + JSON.stringify(s.beds);
    if (key === shownKey) return;
    shownKey = key;
    s.beds.forEach((b, i) => {
      const bg = bedGroups[i];
      if (!bg) return;
      bg.visible = !!b;
      if (!b) return;
      const crop = CROPS.find(c => c.crop === b.crop);
      const st = stageOf(b, t);
      bedMats[i]?.color.set(crop?.leaf ?? '#3f7a3a');
      fruitMats[i]?.color.set(crop?.colour ?? '#c94f2e');
      const grow = 0.35 + Math.min(st.eff, 4) / 4 * 0.85;
      bg.scale.set(grow, grow, grow);
      bg.traverse(o => { if (o.name === `garden-fruit-${i}`) o.visible = st.ready; });
    });
  }
  dress();

  let cd = 0, seenDay = '', refuseCd = 0, panelDay = '';
  let seenState = S();
  function syncTimeline() {
    if (state.garden === seenState) return false;
    seenState = S();
    cd = 0; seenDay = ''; refuseCd = 0; shownKey = ''; panelDay = '';
    dress();
    if (api.panelKind === 'garden') closePanel();
    return true;
  }
  const gd = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  function nearest() {
    if (!at || cd > 0 || !awake() || busy() || spent() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    return d < 4.2 && Math.abs(at.y - player.pos.y) < 3 ? { d, kind: 'garden' } : null;
  }

  const bedLines = (s, t) => s.beds.map((b, i) => b
    ? `Bed ${i + 1}: ${b.crop}, ${STAGE_WORD[stageOf(b, t).stage]}`
    : `Bed ${i + 1}: empty, waiting`).join(' · ');

  const wirePanel = () => {
    const panel = globalThis.document?.querySelector?.('.gp-panel');
    if (panel) panel.onclick = e => { const a = e.target.closest('button')?.dataset.act; if (a) act(a); };
  };

  function open() {
    syncTimeline();
    const s = S(), t = todayKey(), seed = seedFor(t);
    panelDay = t;
    const ready = readyBed(s, t);
    openPanel('garden', `
      <h3>The Mess Garden</h3>
      <p class="gp-sub">four beds behind the ${rr ? 'food court' : 'mess'} · today's seed: ${seed.seed}</p>
      <p class="gp-note">${bedLines(s, t)}. A bed needs four days of sky; watering hurries it a little, and nothing you plant here is ever wasted.</p>
      <button data-act="gd-plant"><span>Plant ${seed.seed}${canPlant(s, t) ? '' : ' (not today)'}</span><small>1</small></button>
      <button data-act="gd-water"><span>Water the beds${canWater(s, t) ? '' : ' (done / nothing thirsty)'}</span><small>2</small></button>
      <button data-act="gd-harvest"><span>Harvest${ready >= 0 ? ` the ${s.beds[ready].crop}` : ' (nothing ready yet)'}</span><small>3</small></button>
      <button data-act="gd-leave-panel"><span>Just looking at the green</span><small>Esc</small></button>`);
    wirePanel();
    return true;
  }

  function worldMovedOn() {
    const far = !at || Math.hypot(at.x - player.pos.x, at.z - player.pos.z) > 6 ||
      Math.abs(at.y - player.pos.y) > 3.5;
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
    const s = S(), t = todayKey(), seed = seedFor(t);
    if (a === 'gd-leave-panel') { cd = 6; closePanel(); return true; }
    if (!['gd-plant', 'gd-water', 'gd-harvest'].includes(a)) return false;
    if (panelDay && panelDay !== t) {
      say('Midnight turned the garden over — a new seed is in the tin now. Come and see it properly.');
      cd = 6; closePanel(); return true;
    }
    if (a === 'gd-plant' && emptyBed(s) < 0) {
      refuseSay('All four beds are growing something. The garden asks for patience, not more seeds.'); return true;
    }
    if (a === 'gd-plant' && s.lastPlant === t) {
      refuseSay('You planted today already. One promise a day is how gardens work.'); return true;
    }
    if (a === 'gd-water' && !thirsty(s, t)) {
      refuseSay('Nothing here is thirsty — the beds are empty, or ready and waiting for hands.'); return true;
    }
    if (a === 'gd-water' && s.lastWater === t) {
      refuseSay('The soil is still dark from your watering. Come back tomorrow.'); return true;
    }
    if (a === 'gd-harvest' && readyBed(s, t) < 0) {
      refuseSay('Nothing is ready yet. The beds are working on it, quietly, the way everything here does.'); return true;
    }
    if (worldMovedOn()) {
      say('The moment moved on — come back to the beds, in daylight, and they will still be here.');
      cd = 6; closePanel(); return true;
    }
    if (api.rewardsOff?.()) {
      refuseSay('You look at the green, and it is lovely, and uncounted. (Rewards paused — nothing planted, nothing marked.)');
      return true;
    }
    const beside = museBeside();
    if (a === 'gd-plant') {
      const i = emptyBed(s);
      s.beds[i] = { crop: seed.crop, day: t, waters: 0 };
      s.lastPlant = t; s.planted++;
      api.gainXp(3, 'the mess garden');
      say(`You press ${seed.seed} into bed ${i + 1} and pat the soil flat. Four days of sky from now, this bed feeds somebody. Possibly you.`);
    } else if (a === 'gd-water') {
      for (const b of s.beds) if (b && !stageOf(b, t).ready && (b.waters ?? 0) < 2) b.waters++;
      s.lastWater = t; s.waters++;
      api.gainXp(2, 'the mess garden');
      say('You water bed by bed, slow arcs in the light. The soil darkens, the leaves lift, and the whole garden smells like rain that kept its word.');
    } else {
      const i = readyBed(s, t);
      const crop = CROPS.find(c => c.crop === s.beds[i].crop);
      s.beds[i] = null;
      s.lastHarvest = t; s.harvests++;
      state.cash = clamp((+state.cash || 0) + 40, 0, 999999);
      api.gainXp(10, 'the mess garden');
      if (beside) api.muse?.hearGarden?.();
      say(beside
        ? `You harvest ${crop.harvest}. The mess cook takes half with both hands and pays ₹40 for the rest. Muse eats one straight off the plant, eyes closed, like a review.`
        : `You harvest ${crop.harvest}. The mess cook takes half with both hands and pays ₹40 for the rest. Tonight's sambar has your name in it.`);
    }
    shownKey = ''; dress();
    sound?.blip?.('ok');
    cd = 6; save(); closePanel(); return true;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (api.panelKind !== 'garden') return;
    if (e.code === 'Digit1') act('gd-plant');
    else if (e.code === 'Digit2') act('gd-water');
    else if (e.code === 'Digit3') act('gd-harvest');
  });

  api.onPanelClose?.(kind => { if (kind === 'garden') cd = Math.max(cd, 6); });

  function diaryHtml() {
    syncTimeline();
    const s = S(), t = todayKey(), seed = seedFor(t);
    const growing = s.beds.filter(Boolean).length;
    return `<p class="gp-note"><b>The Mess Garden</b> — four beds behind the ${rr ? 'food court' : 'mess'}, daylight hours. Today's seed: ${seed.seed}. ${s.planted || s.harvests || s.waters || growing
      ? `You have planted ${s.planted} bed${s.planted === 1 ? '' : 's'}, watered ${s.waters} time${s.waters === 1 ? '' : 's'} and harvested ${s.harvests}. ${growing ? `Growing now: ${bedLines(s, t)}.` : 'Every bed is empty and waiting.'}`
      : 'Plant a seed, water it when you pass, and harvest it days later. The mess cook pays, and the sambar remembers.'}</p>`;
  }

  return Object.assign(gd, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = todayKey();
      const ready = readyBed(s, t);
      if (ready >= 0) return `The Mess Garden — the ${s.beds[ready].crop} are ready to harvest`;
      if (canPlant(s, t)) return `The Mess Garden — today's seed: ${seedFor(t).seed}`;
      if (canWater(s, t)) return 'The Mess Garden — the beds are thirsty';
      return 'The Mess Garden — growing quietly';
    },
    interact() { if (!nearest()) return false;
      seenDay = todayKey(); return open(); },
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
        const s = S(), t = todayKey();
        const ready = readyBed(s, t);
        if (ready >= 0)
          say(`Behind the ${rr ? 'food court' : 'mess'}, the ${s.beds[ready].crop} you planted are ready. The garden kept its side of the promise.`);
        else if (canPlant(s, t))
          say(`The Mess Garden has an empty bed and ${seedFor(t).seed} in the tin today. Four days of sky, and it feeds somebody.`);
        else if (canWater(s, t))
          say('The Mess Garden beds look thirsty in this light. The watering can is where you left it.');
      }
    },
  });
}
