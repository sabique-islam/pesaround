import * as THREE from 'three';
import { roadClearance } from './world/placement.js';

// Muse's grove (run 86, god mandate: "shape how life is seen") — the campus
// already remembers you in rumours and in a notebook; now it remembers you
// in wood and shade. There are planting plots at real places on both
// campuses, each with a name and a Bengaluru species. Plant a sapling, come
// back and water it across days, and it grows — sapling, young tree, tree,
// shade tree, grand old resident. The trunk turns solid, the canopy widens,
// students start sitting under what you planted, and a gulmohar eventually
// does the red-flower thing it was always going to do. Nothing here is
// farmable: one watering a day, growth that stalls but never dies (this is
// a kind world), monsoon drizzle watering deeper. A tree you planted in
// first year shading your adda in final year is the whole point.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dayKeyOf = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const PLANT_COST = 50;
export const STAGES = [
  { at: 0, word: 'sapling', scale: 0.22 },
  { at: 3, word: 'young tree', scale: 0.45 },
  { at: 8, word: 'tree', scale: 0.72 },
  { at: 16, word: 'shade tree', scale: 1.0 },
  { at: 30, word: 'grand old resident', scale: 1.22 },
];
export const stageOf = g => STAGES.reduce((s, st, i) => (g >= st.at ? i : s), 0);

// place: real campus places only; dx/dz is a wish, clearSpot finds the truth.
export const PLOTS = {
  ec: [
    { id: 'plaza-gulmohar', name: 'Agni', species: 'gulmohar', place: 'Plaza', dx: -13, dz: -9, bloom: '#c94f2e' },
    { id: 'library-rain', name: 'Granth', species: 'rain tree', place: 'PESU Library', dx: 11, dz: 8, bloom: '#7fae5a' },
    { id: 'pixel-neem', name: 'Nimmi', species: 'neem', place: 'Pixel Park', dx: -11, dz: 9, bloom: '#5d8a4a' },
    { id: 'hostel-mango', name: 'Aam', species: 'mango', place: 'Boys Hostel', dx: 10, dz: -10, bloom: '#6d9448' },
    { id: 'canteen-jamun', name: 'Jamun', species: 'jamun', place: 'Mini Canteen', dx: 9, dz: 10, bloom: '#4a6b46' },
    { id: 'cricket-peepal', name: 'Boundary', species: 'peepal', place: 'PES Cricket Ground', dx: 14, dz: 11, bloom: '#86b06a' },
  ],
  rr: [
    { id: 'lawn-gulmohar', name: 'Agni', species: 'gulmohar', place: 'PES Lawn', dx: -13, dz: -9, bloom: '#c94f2e' },
    { id: 'gj-rain', name: 'Granth', species: 'rain tree', place: 'Golden Jubilee Block', dx: 11, dz: 8, bloom: '#7fae5a' },
    { id: 'foodcourt-neem', name: 'Nimmi', species: 'neem', place: 'PES Food Court', dx: -11, dz: 9, bloom: '#5d8a4a' },
    { id: 'hostel-mango', name: 'Aam', species: 'mango', place: 'PES Boys Hostel', dx: 10, dz: -10, bloom: '#6d9448' },
    { id: 'lounge-jamun', name: 'Jamun', species: 'jamun', place: 'Student Lounge', dx: 9, dz: 10, bloom: '#4a6b46' },
    { id: 'cricket-peepal', name: 'Boundary', species: 'peepal', place: 'PES University Cricket Ground', dx: 14, dz: 11, bloom: '#86b06a' },
  ],
};
const PLOT_IDS = new Set(['ec', 'rr'].flatMap(c => PLOTS[c].map(p => `${c}:${p.id}`)));

export function sanitizeGrove(raw) {
  const g = raw && typeof raw === 'object' ? raw : {};
  const trees = {};
  if (g.trees && typeof g.trees === 'object') {
    for (const [id, t] of Object.entries(g.trees)) {
      if (!PLOT_IDS.has(id) || !t || typeof t !== 'object') continue;
      trees[id] = {
        g: clamp(Number.isFinite(+t.g) ? +t.g : 0, 0, 30),
        planted: typeof t.planted === 'string' ? t.planted.slice(0, 12) : '',
        watered: typeof t.watered === 'string' ? t.watered.slice(0, 12) : '',
        tended: clamp(Math.floor(+t.tended || 0), 0, 99999),
      };
    }
  }
  const n = v => clamp(Math.floor(+v || 0), 0, 99999);
  return { trees, planted: n(g.planted), waters: n(g.waters), shade: n(g.shade) };
}

const MAT = {
  trunk: new THREE.MeshLambertMaterial({ color: '#5d4630' }),
  soil: new THREE.MeshLambertMaterial({ color: '#4a3826' }),
  ring: new THREE.MeshLambertMaterial({ color: '#8a7a5c' }),
  post: new THREE.MeshLambertMaterial({ color: '#6b5636' }),
  board: new THREE.MeshLambertMaterial({ color: '#e8dfc8' }),
};

function buildTree(def, rnd) {
  const g = new THREE.Group(); g.name = `grove:${def.name}`;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.3, 3.6, 7), MAT.trunk);
  trunk.position.y = 1.8; trunk.castShadow = true; g.add(trunk);
  const leaf = new THREE.MeshLambertMaterial({ color: def.bloom });
  const leaf2 = new THREE.MeshLambertMaterial({ color: '#3f6034' });
  for (let i = 0; i < 4; i++) {
    const blob = new THREE.Mesh(new THREE.SphereGeometry(1.35 - i * 0.16, 9, 7),
      i % 2 ? leaf2 : leaf);
    blob.position.set((rnd() - 0.5) * 1.5, 3.9 + i * 0.6, (rnd() - 0.5) * 1.5);
    blob.scale.y = 0.8; blob.castShadow = true; g.add(blob);
  }
  return g;
}

const PLANT_LINES = [
  t => `${t.name} the ${t.species} goes into the ground at ${t.placeName}. Small, green, and entirely your responsibility now.`,
  t => `You plant ${t.name}. The soil is Bengaluru red and full of opinions. Water it tomorrow, and the day after.`,
  t => `${t.name} is planted. Somewhere in the future, somebody sits in this shade and does not know your name. That is the deal.`,
];
const WATER_LINES = [
  t => `You water ${t.name}. The ${t.species} does not say thank you. It does something better, slowly.`,
  t => `${t.name} drinks. A crow supervises from a respectful distance.`,
  t => `Water for ${t.name}. Rituals are just kindness with a schedule.`,
];
const SHADE_LINES = [
  t => `Somebody has started eating lunch under ${t.name}. Your tree has been adopted by the campus.`,
  t => `${t.name}'s shade has regulars now. You planted a place, not just a tree.`,
];

export function createGrove(deps) {
  const { scene, world, spatial, player, api, state, save, say, dialogue, banner, place, sound } = deps;
  const esc = api.esc ?? (s => s);
  const campusId = api.campus === 'rr' ? 'rr' : 'ec';
  const S = () => (state.grove ??= { trees: {}, planted: 0, waters: 0, shade: 0 });
  S();
  let seed = campusId === 'rr' ? 424243 : 171717;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const busy = () => api.panelOpen || api.zombie?.active || api.missions?.active ||
    api.lunch?.active || api.dating?.active || api.cricket?.active || api.hoops?.active ||
    api.badminton?.active || api.tabletennis?.active || api.carrom?.active ||
    api.seminar?.active || api.academics?.studying || api.academics?.exam ||
    api.adda?.active || api.washroom?.active;

  // A plot in a road would be Ivy's guard post all over again — search clear.
  function clearSpot(cx, cz) {
    for (let r = 0; r <= 24; r += 2.4) {
      const steps = r === 0 ? 1 : 10;
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2 + r * 0.7;
        const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
        const y = spatial.groundAt(x, z);
        if (spatial.solidAt?.(x, z, y + 0.5) > 0) continue;
        if (roadClearance(world, x, z).clearance < 1.6) continue;
        const probe = { x, z };
        spatial.collide?.(probe, 0.6, y + 0.1, y + 1.8);
        if (Math.hypot(probe.x - x, probe.z - z) > 0.08) continue;
        return { x, z, y };
      }
    }
    return null;
  }

  const list = [];
  for (const def of PLOTS[campusId]) {
    const at = place(def.place);
    if (!at) continue;
    const spot = clearSpot(at.x + def.dx, at.z + def.dz);
    if (!spot) continue;
    const id = `${campusId}:${def.id}`;
    // The plot itself: a soil ring and a little name board, planted or not,
    // so the promise is visible before the tree is.
    const plot = new THREE.Group(); plot.name = `grove-plot:${def.name}`;
    const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.95, 0.14, 12), MAT.soil);
    soil.position.y = 0.07; soil.receiveShadow = true; plot.add(soil);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.07, 6, 16), MAT.ring);
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.1; plot.add(ring);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.85, 6), MAT.post);
    post.position.set(0.95, 0.42, 0.35); post.castShadow = true; plot.add(post);
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.34, 0.04), MAT.board);
    board.position.set(0.95, 0.95, 0.35); board.rotation.y = -0.5; board.castShadow = true; plot.add(board);
    plot.position.set(spot.x, spot.y, spot.z);
    scene.add(plot);
    const tree = buildTree(def, rnd);
    tree.position.set(spot.x, spot.y, spot.z);
    scene.add(tree);
    const t = { id, name: def.name, species: def.species, placeName: def.place,
      x: spot.x, z: spot.z, y: spot.y, tree, plot, cd: 0, solidHandle: null,
      shownPlanted: null, shownStage: -1, shadeSaidCd: 0,
      get planted() { return !!S().trees[id]; },
      get growth() { return S().trees[id]?.g ?? 0; },
      get stage() { return stageOf(this.growth); },
    };
    refresh(t, true);
    list.push(t);
  }

  function refresh(t, initial = false) {
    const st = STAGES[t.stage];
    t.tree.visible = t.planted;
    const s = st.scale;
    t.tree.scale.set(s, s, s);
    // The trunk solid grows with the tree (and leaves if a loaded save has
    // no tree here) — a grand trunk you can walk into is a ghost prop.
    if (t.planted && t.stage >= 2) {
      const shape = [t.x, t.z, Math.max(0.26, 0.3 * s + 0.03)];
      if (t.solidHandle) spatial.updateSolid?.(t.solidHandle, shape, t.y - 0.2, t.y + 3.6 * s);
      else t.solidHandle = spatial.addSolid?.(shape, t.y - 0.2, t.y + 3.6 * s) ?? null;
    } else if (t.solidHandle) {
      spatial.removeSolid?.(t.solidHandle);
      t.solidHandle = null;
    }
    t.shownPlanted = t.planted;
    t.shownStage = t.stage;
    if (!initial) t.plot.visible = true;
  }

  function nearest() {
    if (player.vehicle || player.flying || player.seat || player.swimming || busy()) return null;
    let best = null;
    for (const t of list) {
      if (t.cd > 0) continue; // just tended: F belongs to whoever is near
      // A tree that needs nothing today must not claim F as a no-op over
      // the canteen/cricket start beside it; a grand resident needs
      // nothing ever (watering it daily was an XP/buzz farm).
      if (t.planted && (t.stage >= STAGES.length - 1 ||
          S().trees[t.id]?.watered === dayKeyOf())) continue;
      const d = Math.hypot(t.x - player.pos.x, t.z - player.pos.z);
      if (d < 3.4 && Math.abs(t.y - player.pos.y) < 2.4 && (!best || d < best.d)) best = { t, d };
    }
    return best;
  }

  function promptFor(t) {
    if (!t.planted) return `Plant ${t.name} the ${t.species} · ₹${PLANT_COST}`;
    const rec = S().trees[t.id];
    if (rec.watered === dayKeyOf()) return `${t.name} the ${t.species} — watered today, growing`;
    return `Water ${t.name} the ${t.species} (${STAGES[t.stage].word})`;
  }

  function interact() {
    const hit = nearest();
    if (!hit) return false;
    const t = hit.t, today = dayKeyOf();
    if (api.rewardsOff?.()) {
      t.cd = 20;
      say(`The plot for ${t.name} waits. (Rewards paused — nothing planted or watered.)`);
      sound?.blip?.('talk'); return true;
    }
    if (!t.planted) {
      if (!api.spend?.(PLANT_COST)) {
        t.cd = 8;
        say(`A ${t.species} sapling for ${t.name}'s plot is ₹${PLANT_COST} — come back with it, the soil is patient.`);
        sound?.blip?.('talk'); return true;
      }
      S().trees[t.id] = { g: 0, planted: today, watered: today, tended: 1 };
      S().planted++;
      t.cd = 25;
      refresh(t);
      api.gainXp(6, `planted ${t.name} the ${t.species}`);
      dialogue(`${t.name} · ${t.species}`, PLANT_LINES[Math.floor(rnd() * PLANT_LINES.length)](t), 4.5);
      say(`${t.name} planted at ${t.placeName} — water it tomorrow, and it will remember.`);
      sound?.blip?.('eat');
      save();
      return true;
    }
    const rec = S().trees[t.id];
    if (rec.watered === today) {
      t.cd = 25;
      say(`${t.name} has had today's water. Growth is slow on purpose — come back tomorrow.`);
      sound?.blip?.('talk'); return true;
    }
    const before = t.stage;
    const drizzle = api.life?.today?.()?.weather === 'drizzle';
    rec.g = clamp(rec.g + (drizzle ? 2 : 1), 0, 30);
    rec.watered = today;
    rec.tended++;
    S().waters++;
    t.cd = 25;
    refresh(t);
    api.gainXp(2, `watered ${t.name}`);
    if (t.stage > before) {
      api.gainXp(8, `${t.name} grew into a ${STAGES[t.stage].word}`);
      if (t.stage === 3) { // shade: counted once, because stage only rises
        S().shade++;
        banner?.('SHADE, PLANTED BY YOU', `${t.name} the ${t.species}`,
          `at ${t.placeName} — the campus will sit here now`);
      } else {
        say(`${t.name} is a ${STAGES[t.stage].word} now. Look at that. You did that, one day at a time.`);
      }
    } else {
      say(drizzle
        ? `Monsoon drizzle and your watering together — ${t.name} grows deeper today.`
        : WATER_LINES[Math.floor(rnd() * WATER_LINES.length)](t));
    }
    sound?.blip?.('eat');
    save();
    return true;
  }

  function diaryHtml() {
    const s = S();
    const mine = list.filter(t => t.planted);
    const rows = mine.map(t => {
      const rec = s.trees[t.id];
      const thirsty = rec.watered !== dayKeyOf() && t.stage < STAGES.length - 1;
      return `${esc(t.name)} the ${esc(t.species)} at ${esc(t.placeName)} (${STAGES[t.stage].word}${thirsty ? ', thirsty today' : ''})`;
    }).join(' · ');
    const empty = list.filter(t => !t.planted).length;
    return `<p class="gp-note"><b>Muse's grove</b> — planting plots at real places, each with a name waiting. Plant a sapling (₹${PLANT_COST}), water it once a day, and it grows into shade the campus adopts. ${rows ? `Yours: ${rows}. ` : ''}${empty ? `${empty} plot${empty === 1 ? '' : 's'} still waiting here. ` : ''}Planted ${s.planted ?? 0}, waterings ${s.waters ?? 0}, shade trees ${s.shade ?? 0}.</p>`;
  }

  return {
    list, nearest, interact, diaryHtml, promptFor,
    update(dt, mode) {
      if (mode && mode !== 'play' && mode !== 'title') return;
      for (const t of list) {
        // Load-slot swaps state under a live grove: visuals and the trunk
        // solid follow the save, both ways.
        if (t.shownPlanted !== t.planted || t.shownStage !== t.stage) refresh(t);
        t.cd = Math.max(0, t.cd - dt);
        t.shadeSaidCd = Math.max(0, t.shadeSaidCd - dt);
        const d = Math.hypot(t.x - player.pos.x, t.z - player.pos.z);
        t.plot.visible = d < 160;
        t.tree.visible = t.planted && d < 220;
        // A shade tree gets adopted: now and then, passing by, you hear it.
        if (mode === 'play' && t.planted && t.stage >= 3 && d < 9 && t.shadeSaidCd <= 0 &&
            !player.vehicle && !player.seat && !player.swimming && !player.flying && !busy()) {
          t.shadeSaidCd = 420;
          say(SHADE_LINES[Math.floor(rnd() * SHADE_LINES.length)](t));
        }
      }
    },
  };
}
