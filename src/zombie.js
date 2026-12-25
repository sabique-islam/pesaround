import * as THREE from 'three';

// Zombie mode (Ivy's god-mode licence, run 30): type ZOMBIEPES (or tap it in
// the phone cheats) and the outbreak starts — the nearest students turn,
// arms out, and shamble after you. No weapons, per DESIGN: you outrun them
// and fetch three antidote coffees per wave from marked campus spots; each
// coffee cures a third of the horde, the third clears the wave. A zombie
// that reaches you tags you (three tags and you're caught). Waves grow and
// quicken; clearing one restores a tag. Best wave persists. Toggling the
// cheat off, loading a save, or getting caught ends the outbreak and cures
// everyone. A mission or innings and the outbreak are exclusive — all three
// own the objective HUD and the marker.

const ANTIDOTES = 3;

export function createZombie(deps) {
  const { api, state, save, say, dialogue, banner, player, crowd, spatial, scene, sound, world } = deps;

  // The antidote: a glowing green cross, bobbing over its spot.
  const cure = new THREE.Group(); cure.name = 'zombie-antidote'; cure.visible = false;
  const cureMat = new THREE.MeshStandardMaterial({ color: '#2e7d32', emissive: '#39d353', emissiveIntensity: 0.85, roughness: 0.4 });
  const barV = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.72, 0.22), cureMat);
  const barH = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.22, 0.22), cureMat);
  barV.castShadow = barH.castShadow = true;
  cure.add(barV, barH);
  scene.add(cure);

  let active = false, phase = 'idle'; // idle | hunt | rest
  let wave = 0, hearts = 3, antidotesLeft = 0, got = 0, survived = 0;
  let invulnT = 0, restT = 0, retargetT = 0, hudT = 0, topUpT = 0;
  let antidote = null; // {x, z, y, name}
  const horde = new Set();

  const targetCount = () => Math.min(8 + wave * 3, 26);
  const zombieSpeed = p => Math.min(1.55 + wave * 0.22, 3.3) * (p._zSpeed ?? 1);

  function objective() {
    if (!active) return;
    const tags = '♥'.repeat(hearts) + '♡'.repeat(Math.max(0, 3 - hearts));
    if (phase === 'rest') {
      api.setObjective(`<b>ZOMBIE WAVE ${wave} CLEARED</b> ${tags}<br>Next wave in ${Math.ceil(restT)}s — breathe.`);
      return;
    }
    const d = antidote ? Math.round(Math.hypot(antidote.x - player.pos.x, antidote.z - player.pos.z)) : 0;
    api.setObjective(`<b>ZOMBIE WAVE ${wave}</b> ${tags} · ${horde.size} shambling<br>` +
      `Antidote coffee ${ANTIDOTES - antidotesLeft + 1}/${ANTIDOTES} at ${antidote?.name ?? '…'} · ${d} m<br>` +
      `<small>Outrun them — a tag costs a heart. Driving works. ZOMBIEPES ends it.</small>`);
  }

  // Squared distance if p can turn where they stand, else -1. Recruit used
  // to filter + sort the whole crowd with Math.hypot inside the comparator,
  // once per left-behind zombie: driving across campus cured the horde and
  // re-recruited one by one in a single retarget tick — a 3 ms frame spike
  // (run 35 probe). Keys are computed once, and replacements batch.
  function eligibleD2(p) {
    if (p.down || p.vendor || p.queue || p.smoke || p.engaged || p.poseKind || p.following || p.lunch || p.date || p.zombie) return -1;
    if (p === crowd?.follower || (p.mode !== 'walk' && p.mode !== 'stand')) return -1;
    if (Math.abs(p.y - player.pos.y) > 4) return -1;
    const dx = p.x - player.pos.x, dz = p.z - player.pos.z, d2 = dx * dx + dz * dz;
    return d2 > 100 && d2 < 14400 ? d2 : -1;
  }

  function recruit(n) {
    const keyed = [];
    for (const p of crowd?.list ?? []) {
      const d2 = eligibleD2(p);
      if (d2 >= 0) keyed.push([d2, p]);
    }
    keyed.sort((a, b) => a[0] - b[0]);
    const cands = keyed.map(([, p]) => p);
    // Sparse spot (a quiet antidote corner recruited 6 of 14 for wave 2):
    // turn students in from a ring 48-72 m out, GTA-spawn style, so a wave
    // always arrives at full size instead of dribbling in via top-ups.
    if (cands.length < n) {
      const chosen = new Set(cands);
      for (const p of crowd?.list ?? []) {
        if (cands.length >= n) break;
        if (chosen.has(p) || p.down || p.vendor || p.queue || p.smoke || p.engaged || p.poseKind ||
          p.following || p.lunch || p.date || p.zombie || p === crowd?.follower ||
          (p.mode !== 'walk' && p.mode !== 'stand')) continue;
        const a = Math.random() * Math.PI * 2, r = 48 + Math.random() * 24;
        const spot = freeSpot(player.pos.x + Math.cos(a) * r, player.pos.z + Math.sin(a) * r);
        if (!spot) continue;
        p.x = spot.x; p.z = spot.z; p.y = spot.y;
        cands.push(p); chosen.add(p);
      }
    }
    let took = 0;
    for (const p of cands) {
      if (took >= n) break;
      p.zombie = true;
      p._zSpeed = 0.85 + Math.random() * 0.35;
      p._zOff = Math.random() * Math.PI * 2; // surround, don't stack on one point
      p.mode = 'stand'; p.path = null; p.wait = 0; p.holdT = 0;
      p.reactKind = null; p.reactT = 0; p.waveT = 0;
      horde.add(p); took++;
    }
    return took;
  }

  function cureOne(p) {
    horde.delete(p);
    if (crowd?.cureZombie) crowd.cureZombie(p);
    else { p.zombie = false; p.goto = null; p.mode = 'walk'; p.path = null; p.wait = 1; }
  }
  function cureAll() { for (const p of [...horde]) cureOne(p); }

  // A free-standing spot near (x, z): spiral out until the ground is open
  // (place centroids sit inside buildings; the coffee must be reachable).
  function freeSpot(x, z) {
    for (let r = 0; r <= 40; r += 4) {
      const steps = r ? 10 : 1;
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2 + r;
        const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        const g = spatial.groundAt(px, pz, spatial.heightAt(px, pz) + 2);
        if (Math.abs(g - spatial.heightAt(px, pz)) < 3 && spatial.solidAt(px, pz, g + 0.6) < 0)
          return { x: px, z: pz, y: g };
      }
    }
    return null;
  }

  function placeAntidote() {
    const places = (world?.places ?? [])
      .map(p => ({ ...api.place(p.name), rank: p.rank }))
      .filter(p => p.x != null && (p.rank ?? 9) <= 3)
      .map(p => ({ ...p, d: Math.hypot(p.x - player.pos.x, p.z - player.pos.z) }))
      .filter(p => p.d > 40 && p.d < 240)
      .sort(() => Math.random() - 0.5);
    for (const p of places.slice(0, 8)) {
      const spot = freeSpot(p.x, p.z);
      if (spot) { antidote = { ...spot, name: p.name }; break; }
    }
    if (!antidote) { // no named place in range (off-campus): ring around the player
      for (let i = 0; i < 8 && !antidote; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.random();
        const spot = freeSpot(player.pos.x + Math.cos(a) * 75, player.pos.z + Math.sin(a) * 75);
        if (spot) antidote = { ...spot, name: 'the marked spot' };
      }
    }
    if (antidote) {
      cure.position.set(antidote.x, antidote.y + 1.1, antidote.z);
      cure.visible = true;
      api.setMarker(antidote.x, antidote.z, 'Antidote coffee');
    }
    objective();
  }

  function beginWave() {
    phase = 'hunt';
    antidotesLeft = ANTIDOTES;
    recruit(targetCount());
    antidote = null;
    placeAntidote();
    banner('ZOMBIE OUTBREAK', `Wave ${wave}`, `${horde.size} students have turned. Fetch ${ANTIDOTES} antidote coffees.`, 4.2);
    sound?.sting?.('fail');
  }

  function start() {
    if (active) return true;
    if (api.missions?.active || api.cricket?.active || api.hoops?.active || api.badminton?.active || api.tabletennis?.active || api.carrom?.active || api.kite?.active || api.lunch?.active || api.academics?.studying || api.academics?.exam || api.seminar?.active || api.dating?.active) {
      say(api.kite?.active ? 'Reel the kite in first — the outbreak can wait' : api.cricket?.active ? 'Finish the innings first — the outbreak can wait' : api.hoops?.active ? 'Finish the hoops round first — the outbreak can wait' : api.badminton?.active ? 'Finish the badminton match first — the outbreak can wait' : api.tabletennis?.active ? 'Finish the table tennis match first — the outbreak can wait' : api.carrom?.active ? 'Finish the carrom board first — the outbreak can wait' : api.lunch?.active ? 'Finish lunch first — the outbreak can wait' : api.dating?.active ? 'Finish the coffee date first — the outbreak can wait' : api.seminar?.active ? 'Finish the guest talk first — the outbreak can wait' : api.academics?.studying || api.academics?.exam ? 'Finish studying first — the outbreak can wait' : 'Finish or abandon the mission first (phone, P)');
      api.cheats.delete('ZOMBIEPES'); api.refreshHud(true); // refused: don't leave the cheat lit with no outbreak
      return false;
    }
    active = true; wave = 1; hearts = 3; got = 0; survived = 0; invulnT = 2;
    deps.setFog?.(1.9);
    dialogue('Campus radio', '…students are shambling. Arms out. Fetch antidote coffee, do not get tagged…', 5);
    beginWave();
    return true;
  }

  function stop(why) {
    if (!active) return false;
    active = false; phase = 'idle';
    cureAll();
    cure.visible = false; antidote = null;
    api.setMarker(null);
    api.setObjective(null);
    if (!api.cheats.has('FOGGY')) deps.setFog?.(1);
    api.cheats.delete('ZOMBIEPES'); api.refreshHud(true);
    if (why) say(why);
    return true;
  }

  function caught() {
    const best = Math.max(state.best.zombieWave ?? 0, wave - 1);
    state.best.zombieWave = best; save();
    banner('CAUGHT', `The horde got you on wave ${wave}`,
      `${got} antidote coffees fetched · best wave cleared: ${best}`, 5);
    sound?.sting?.('fail');
    crowd?.reactNear?.(player.pos.x, player.pos.z, 30, 'cheer', 8);
    stop();
  }

  function collect() {
    got++; antidotesLeft--;
    sound?.blip?.('purchase');
    if (antidotesLeft <= 0) {
      cureAll();
      const best = Math.max(state.best.zombieWave ?? 0, wave);
      state.best.zombieWave = best; save();
      hearts = Math.min(3, hearts + 1);
      phase = 'rest'; restT = 7;
      cure.visible = false; antidote = null;
      api.setMarker(null);
      banner('WAVE CLEARED', `Wave ${wave} cured`, 'Everyone is themselves again. Briefly.', 3.6);
      sound?.sting?.('mission');
      objective();
      return;
    }
    // Each coffee cures the nearest third of the horde; the rest keep coming.
    const sorted = [...horde].sort((a, b) =>
      Math.hypot(a.x - player.pos.x, a.z - player.pos.z) - Math.hypot(b.x - player.pos.x, b.z - player.pos.z));
    const n = Math.min(sorted.length, Math.ceil(targetCount() / ANTIDOTES));
    for (let i = 0; i < n; i++) cureOne(sorted[i]);
    dialogue('Antidote coffee', `${n} cured. ${horde.size} still shambling — next coffee marked.`, 3.5);
    antidote = null;
    placeAntidote();
  }

  function update(dt, mode) {
    if (!active) return;
    // Frozen behind a panel / pause / spectate, like cricket: the horde
    // stands still instead of tagging you while you read the phone.
    if (mode !== 'play' || api.panelOpen) {
      for (const p of horde) { p.goto = null; p.speed = Math.max(0, p.speed - dt * 4); }
      return;
    }
    survived += dt;
    invulnT = Math.max(0, invulnT - dt);
    hudT -= dt;
    if (hudT <= 0) { hudT = 0.5; objective(); }

    if (phase === 'rest') {
      restT -= dt;
      if (restT <= 0) { wave++; beginWave(); }
      return;
    }

    if (cure.visible) {
      cure.rotation.y += dt * 2.2;
      cure.position.y = (antidote?.y ?? 0) + 1.1 + Math.sin(survived * 3) * 0.12;
    }

    // Retarget the shamble a few times a second (gotoStep collides and
    // separates for us); each zombie aims at its own point on a ring around
    // the player so the horde surrounds instead of queueing.
    retargetT -= dt;
    if (retargetT <= 0) {
      retargetT = 0.3;
      const tx = player.vehicle ? player.vehicle.x : player.pos.x;
      const tz = player.vehicle ? player.vehicle.z : player.pos.z;
      let replace = 0;
      for (const p of [...horde]) {
        const d = Math.hypot(p.x - tx, p.z - tz);
        if (d > 175 || p.down || p.engaged || p.poseKind) {
          // Left behind by a drive across campus (or knocked out of the
          // hunt): cure them and turn someone nearer instead. Batched —
          // recruiting one by one re-scanned the crowd per zombie.
          cureOne(p); replace++;
          continue;
        }
        if (p._zStumble > 0) continue; // still staggering back from a tag
        const ring = Math.min(0.9, d * 0.3);
        p.goto = {
          x: tx + Math.cos(p._zOff) * ring, z: tz + Math.sin(p._zOff) * ring,
          speed: zombieSpeed(p), hold: 0, chase: true, // the ring moves with the player
        };
      }
      if (replace) recruit(replace);
    }
    // Top the horde back up if recruitment fell short (indoors, sparse area).
    topUpT -= dt;
    if (topUpT <= 0) {
      topUpT = 4;
      const want = targetCount() - Math.ceil(targetCount() / ANTIDOTES) * (ANTIDOTES - antidotesLeft);
      if (horde.size < want) recruit(want - horde.size);
    }

    for (const p of horde) {
      if (p._zStumble > 0) p._zStumble -= dt;
      // The tag: on foot only (a vehicle is a valid escape), height-gated
      // so a zombie under the flyover cannot tag you on it. A bench is not
      // sanctuary (run 34): sitting used to make the horde harmless forever.
      if (invulnT > 0 || player.vehicle || player.flying) continue;
      const d = Math.hypot(p.x - player.pos.x, p.z - player.pos.z);
      if (d < 1.15 && Math.abs(p.y - player.pos.y) < 2) {
        hearts--; invulnT = 2.5;
        p._zStumble = 1.6;
        const a = Math.atan2(p.x - player.pos.x, p.z - player.pos.z);
        p.goto = { x: p.x + Math.sin(a) * 4.5, z: p.z + Math.cos(a) * 4.5, speed: 3, hold: 0.6 };
        sound?.sting?.('fail');
        if (hearts <= 0) { caught(); return; }
        dialogue(p.name, `Tagged you! ${hearts} heart${hearts === 1 ? '' : 's'} left — run!`, 3);
        objective();
        break;
      }
    }

    if (antidote) {
      const px = player.vehicle ? player.vehicle.x : player.pos.x;
      const pz = player.vehicle ? player.vehicle.z : player.pos.z;
      const py = player.vehicle ? player.vehicle.y : player.pos.y;
      if (Math.hypot(px - antidote.x, pz - antidote.z) < 2.4 && Math.abs(py - antidote.y) < 3.5) collect();
    }
  }

  return {
    get active() { return active; },
    get phase() { return phase; },
    get score() { return { wave, hearts, horde: horde.size, got, antidotesLeft, survived: Math.round(survived) }; },
    get antidote() { return antidote; },
    start, stop, quit: stop, update,
  };
}
