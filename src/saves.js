// Local browser game saves: autosave + three manual slots in localStorage, versioned schema,
// export/import as JSON. A slot captures position/campus, look, settings, wallet/XP/needs/bag/
// friends/missions, time of day, the vehicle you were with, and your hangout follower.
import { CAMPUS, CAMPUSES } from './campus.js';

const KEY = 'saves-v1';
const SLOTS = ['auto', '1', '2', '3'];

export function createSaves(deps) {
  const { api, state, store, say, banner, openPanel, closePanel, player, crowd, garage, world } = deps;
  const inr = api.inr;
  let data = load();
  let autoT = 45, played = false;

  function load() {
    try {
      const raw = store.get(KEY, null);
      if (!raw || typeof raw !== 'object' || raw.v !== 1 || typeof raw.slots !== 'object') return { v: 1, slots: {} };
      const slots = {};
      for (const k of SLOTS) if (valid(raw.slots[k])) slots[k] = raw.slots[k];
      return { v: 1, slots };
    } catch { return { v: 1, slots: {} }; } // corrupt save: start clean, never crash boot
  }
  function valid(s) {
    // pos: [] used to pass (every() on empty) and place(undefined, undefined)
    // NaN'd the student; an unknown campus or a missing timestamp broke the
    // slot list the same way. Damaged saves are refused, never applied.
    return s && typeof s === 'object' && s.v === 1 && Array.isArray(s.pos) && s.pos.length >= 2
      && s.pos.slice(0, 2).every(Number.isFinite) && Number.isFinite(s.at)
      && CAMPUSES.some(c => c.id === s.campus) && s.state && typeof s.state === 'object';
  }
  function persist() {
    const ok = store.set(KEY, data) !== false;
    if (!ok) say('Save failed — browser storage is full or blocked');
    return ok;
  }
  function snapshot() {
    // On foot the last live vehicle stands in for the player's — but
    // never a mate's AI-driven ride mid-race (run 199: it saved
    // Kiran's hatch as the player's vehicle).
    const v = player.vehicle ?? garage?.live?.filter(q => !q.ridden && !q.aiDriven).at(-1) ?? null;
    return {
      v: 1, at: Date.now(), campus: CAMPUS.id,
      pos: [Math.round(player.pos.x * 10) / 10, Math.round(player.pos.z * 10) / 10],
      // Height too: without it a save made on the library's 3rd floor (or a
      // roof, or the metro deck) loaded on the ground floor underneath.
      y: Math.round(player.pos.y * 10) / 10,
      yaw: player.yaw, facing: player.facing,
      hour: deps.getHour?.() ?? null,
      look: player.student?.look ?? null,
      settings: deps.settings ? { ...deps.settings } : null,
      state: JSON.parse(JSON.stringify(state)),
      vehicle: v ? {
        key: v.key, color: `#${v.color.getHexString()}`, x: v.x, z: v.z,
        heading: v.heading, fuel: v.fuel, damage: v.damage,
        panels: v.dentState?.() ?? null, // per-panel dents [[panel, x, z, amt], ...]
        riding: player.vehicle === v,
      } : null,
      follower: api.social?.follower?.name ?? null, followerId: api.social?.follower?.id ?? null,
    };
  }
  function save(slot = 'auto', quiet = false) {
    if (!SLOTS.includes(String(slot))) slot = 'auto';
    data.slots[slot] = snapshot();
    const ok = persist();
    if (ok && !quiet) say(slot === 'auto' ? 'Game autosaved' : `Game saved · slot ${slot}`);
    return ok;
  }
  function latest() {
    let best = null;
    for (const k of SLOTS) {
      const s = data.slots[k];
      if (s && (!best || s.at > best.snap.at)) best = { slot: k, snap: s };
    }
    return best;
  }
  // Every system with an active session that could pay/record into a
  // restored timeline quits here — ONE list for load and new game, so
  // a system added later cannot be added to one and missed in the
  // other (racing, run 175, was in neither: loading mid-race left
  // mates driving and the race able to finish into the fresh state).
  function quitActiveSystems() {
    api.cricket?.quit?.();
    api.hoops?.quit?.();
    api.badminton?.quit?.();
    api.tabletennis?.quit?.();
    api.carrom?.quit?.();
    api.zombie?.quit?.();
    api.academics?.quit?.();
    api.lunch?.quit?.();
    api.seminar?.quit?.();
    api.dating?.quit?.();
    api.race?.cancel?.();
    api.missions?.abandon?.(true);
  }
  function apply(snap) {
    if (!valid(snap)) { say('That save is damaged — starting fresh instead'); return false; }
    if (snap.campus !== CAMPUS.id) {
      store.set('save-pending', snap);
      const target = CAMPUSES.find(c => c.id === snap.campus);
      if (target) { location.href = target.path; return true; }
      say('Save is for another campus'); return false;
    }
    // An active mission belongs to the timeline it was started in: loading
    // (or a new game) used to keep it running over the restored state, so a
    // fresh game could finish mission 5 and collect its reward. An innings
    // is the same: it kept the crease pin and could pay into the new state.
    quitActiveSystems();
    const clean = deps.cleanState ? deps.cleanState(snap.state) : snap.state;
    for (const k of Object.keys(state)) delete state[k];
    Object.assign(state, clean);
    deps.save?.(true);
    if (snap.look && player.student?.apply) { player.student.apply(snap.look); store.set('look', snap.look); }
    if (snap.settings && deps.settings) {
      Object.assign(deps.settings, deps.cleanSettings ? deps.cleanSettings(snap.settings) : snap.settings);
      // The saved hour only pins the clock when the save itself used a fixed
      // clock; a real-clock save used to flip the game to fixed at save time.
      if (deps.settings.clock === 'fixed' && Number.isFinite(snap.hour))
        deps.settings.hour = Math.min(23.99, Math.max(0, snap.hour));
      if (deps.syncSettings) deps.syncSettings();
      else { store.set('settings', deps.settings); deps.applyQuality?.(); }
      if (deps.settings.clock === 'fixed') deps.setHour?.(deps.settings.hour);
    }
    if (player.vehicle) player.dismount();
    player.place(snap.pos[0], snap.pos[1], Number.isFinite(snap.yaw) ? snap.yaw : 0,
      Number.isFinite(snap.y) ? snap.y + 0.5 : undefined);
    if (Number.isFinite(snap.facing)) player.facing = snap.facing;
    if (snap.vehicle && garage?.spawn && typeof snap.vehicle.key === 'string'
      && Number.isFinite(snap.vehicle.x) && Number.isFinite(snap.vehicle.z)) {
      const sv = snap.vehicle;
      const v = garage.spawn(sv.key, sv.x, sv.z, sv.heading, sv.color);
      if (v) {
        if (v.tank && Number.isFinite(sv.fuel)) v.fuel = Math.max(0, Math.min(1, sv.fuel));
        // Per-panel dents when the save has them; older saves carry only global damage and load
        // with that (restoreDamage invents no panel history for them).
        if (v.restoreDamage) v.restoreDamage(sv.damage, sv.panels);
        else if (Number.isFinite(sv.damage)) v.damage = Math.max(0, Math.min(1, sv.damage));
        if (sv.riding) player.mount(garage.take({ live: v }));
      }
    }
    if (!snap.follower) api.social?.setFollower?.(null);
    if (snap.follower && crowd?.list && api.social?.setFollower) {
      const p = crowd.list.find(q => snap.followerId != null && q.id === snap.followerId && !q.vendor && !q.down)
        ?? crowd.list.find(q => q.name === snap.follower && !q.vendor && !q.down);
      if (p) { p.x = snap.pos[0] + 1.6; p.z = snap.pos[1] + 1.6; p.y = crowd.groundAt(p.x, p.z, player.pos.y + 1); api.social.setFollower(p); }
    }
    api.refreshHud?.(true);
    banner('SAVE LOADED', `${inr(state.cash)} · level ${state.level}`, new Date(snap.at).toLocaleString('en-IN'), 2.8);
    return true;
  }
  function loadSlot(slot) {
    const snap = data.slots[slot];
    if (!snap) { say('That slot is empty'); return false; }
    return apply(snap);
  }
  function newGame() {
    const fresh = deps.freshState ? deps.freshState() : { cash: 500, xp: 0, level: 1 };
    for (const k of Object.keys(state)) delete state[k];
    Object.assign(state, fresh);
    deps.save?.(true);
    delete data.slots.auto; persist();
    quitActiveSystems();
    if (player.vehicle) player.dismount();
    api.social?.setFollower?.(null);
    player.place(world.spawn.x, world.spawn.z, world.spawn.yaw ?? 0);
    api.refreshHud?.(true);
    banner('NEW GAME', 'Fresh student, fresh semester', `${inr(state.cash)} in your pocket`, 3);
    return true;
  }
  const fmt = s => s ? `${new Date(s.at).toLocaleDateString('en-IN')} ${new Date(s.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} · ${inr(s.state.cash ?? 0)} · LV ${s.state.level ?? 1} · ${s.campus.toUpperCase()}` : 'empty';
  function open() {
    const rows = SLOTS.map(k => {
      const s = data.slots[k];
      return `<div class="gp-row"><span><b>${k === 'auto' ? 'Autosave' : `Slot ${k}`}</b><br><small>${fmt(s)}</small></span>
        <span>${k !== 'auto' ? `<button data-save="${k}">Save</button> ` : ''}<button data-load="${k}" ${s ? '' : 'disabled'}>Load</button></span></div>`;
    }).join('');
    openPanel('saves', `
      <h3>Game saves</h3>
      <p class="gp-sub">Stored locally in this browser · autosaves while you play</p>
      ${rows}
      <button data-export><span>Export save file</span><small>JSON</small></button>
      <button data-import><span>Import save file</span><small>JSON</small></button>
      <button data-new><span>New game</span><small>reset progress</small></button>
      <button data-close><span>Close</span><small>Esc</small></button>`, (_, d, b) => {
      if (d.save) { save(d.save); open(); }
      else if (d.load) { if (loadSlot(d.load)) closePanel(); }
      else if (d.export != null) exportSave();
      else if (d.import != null) importSave();
      else if (d.new != null) {
        if (d.armed) { newGame(); closePanel(); }
        else { d.armed = '1'; b.querySelector('span').textContent = 'Tap again to confirm new game'; }
      }
    });
  }
  function exportSave() {
    // The game as it stands now, not the newest slot: exporting after an hour
    // of play used to hand back the stale autosave from before it.
    const snap = snapshot();
    const blob = new Blob([JSON.stringify({ pesaroundSave: 1, snap }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'pesaround-save.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    say('Save exported');
  }
  function importSave() {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'application/json,.json';
    input.onchange = async () => {
      try {
        const parsed = JSON.parse(await input.files[0].text());
        const snap = parsed.snap ?? parsed;
        if (!valid(snap)) throw new Error('bad save');
        data.slots['1'] = snap; persist();
        if (apply(snap)) closePanel();
      } catch { say('Could not import that file — not a Pesaround save'); }
    };
    input.click();
  }
  // A save handed over from the other campus page applies once here.
  const pending = store.get('save-pending', null);
  if (pending && valid(pending) && pending.campus === CAMPUS.id) {
    store.set('save-pending', null);
    setTimeout(() => apply(pending), 50);
  }
  addEventListener('visibilitychange', () => { if (document.hidden && played) save('auto', true); });
  addEventListener('beforeunload', () => { if (played) save('auto', true); });

  return {
    save, loadSlot, latest, open, newGame, snapshot, apply,
    get slots() { return data.slots; },
    update(dt, mode) {
      if (mode !== 'play') return;
      played = true;
      autoT -= dt;
      if (autoT <= 0) { autoT = 45; save('auto', true); }
    },
  };
}
