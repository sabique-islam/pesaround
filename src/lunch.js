import { touchMode } from './touch.js';

// Group lunch hangout (Ivy's god-mode licence, run 36): plan lunch with a
// friend from the talk menu (friendship 12+ or cast, same gate as invite),
// recruit up to two more students nearby, walk together to the nearest real
// food spot, and eat in a circle while the group chats. You treat — the bill
// scales with group size and is paid when the food arrives — and finishing
// restores needs and friendship. Walking away mid-lunch forfeits the treat.
// One objective owner at a time: lunch never overlaps a mission, innings,
// outbreak or study session, and those refuse to start over it.

const PER_HEAD = 60;    // ₹ per person, you included — a dosa-and-coffee treat
const EAT_S = 18;       // seconds at the table
const RECRUIT_R = 18;   // m around the player when planning
const COOLDOWN_S = 600; // everyone who ate, after a completed lunch (anti-farm)
const ESCORT_MAX_S = 300;
const LINES = [
  'Internals can wait. Dosa cannot.',
  'Whoever finishes first pays for coffee. Kidding. Mostly.',
  'Attendance is a social construct. Lunch is real.',
  'The fest committee still owes me a T-shirt.',
  'Hostel food made me appreciate this place.',
  'One more bite and I can face the lab record.',
  'Golden hour at the lake after this?',
  'Group project meeting, but make it lunch.',
];

export function createLunch(deps) {
  const { api, state, save, say, dialogue, banner, player, crowd, sound } = deps;
  const esc = api.esc, inr = api.inr;
  let group = null; // {lead, members[], shop, phase:'escort'|'eat', t, waitT, chatT, chatI, centre, cost, hudT}
  // Cooldowns live in state (friend key -> epoch ms), like the seminar
  // hall's nextAt: an in-memory map reset on reload, and cooling only
  // the lead let the same group farm +6 friendship each by rotating
  // who plans (run 42). Saves replace state wholesale; re-attach each use.
  const cooldowns = () => {
    if (!state.lunchCd || typeof state.lunchCd !== 'object') state.lunchCd = {};
    const now = Date.now();
    for (const k of Object.keys(state.lunchCd))
      if (!(+state.lunchCd[k] > now)) delete state.lunchCd[k];
    return state.lunchCd;
  };
  const busy = () => api.missions?.active || api.cricket?.active || api.hoops?.active || api.badminton?.active || api.tabletennis?.active || api.carrom?.active || api.kite?.active || api.zombie?.active || api.academics?.studying || api.academics?.exam || api.seminar?.active || api.dating?.active;
  const keyOf = p => api.social?.friendKey?.(p) ?? p.name;
  const dist = (p, x, z) => Math.hypot(p.x - x, p.z - z);

  function objective() {
    if (!group) return;
    const names = group.members.map(p => p.name.split(' ')[0]).join(', ');
    if (group.phase === 'escort') {
      const d = Math.round(dist(player.pos, group.shop.x, group.shop.z));
      const waiting = group.waitT > 0 && dist(group.lead, player.pos.x, player.pos.z) > 7;
      api.setObjective(`<b>GROUP LUNCH</b> ${esc(group.shop.name)} with ${esc(names)} · ${d} m · you treat ${inr(group.cost)}` +
        `<br><small>${player.vehicle ? 'They wait while you ride — come back on foot.' :
          waiting ? `Waiting for ${esc(group.lead.name.split(' ')[0])} to catch up…` :
          `Walk there together. ${touchMode() ? 'Talk to' : 'F on'} ${esc(group.lead.name.split(' ')[0])} to call it off.`}</small>`);
    } else {
      const pct = Math.min(100, Math.round(group.t / EAT_S * 100));
      api.setObjective(`<b>LUNCH AT ${esc(group.shop.name.toUpperCase())}</b> ${pct}% · with ${esc(names)}` +
        `<br><small>Paid ${inr(group.cost)} — stay with the group to finish. Walking away forfeits it.</small>`);
    }
  }

  function release(p) {
    p.lunch = false; p.lunchEat = false; p._eatSettled = false;
    crowd?.release?.(p);
  }
  function end(why, line) {
    if (!group) return false;
    if (group.phase === 'eat') player.stopAct?.();
    const lead = group.lead;
    for (const p of group.members) release(p);
    group = null;
    api.setObjective(null);
    api.setMarker(null);
    if (line) dialogue(lead.name, line, 4);
    else if (why) say(why);
    return true;
  }
  const cancel = (why, line) => end(why, line);

  function eligible(p, lead) {
    return p !== lead && !p.down && !p.asleep && !p.vendor && !p.zombie && !p.engaged &&
      !p.queue && !p.poseKind && !p.following && !p.lunch && !p.date && !p.life && !p.story && !p.adda && p.mode !== 'sit' &&
      Math.abs(p.y - player.pos.y) < 2.2 && dist(p, player.pos.x, player.pos.z) <= RECRUIT_R;
  }

  function plan(lead) {
    if (group) {
      if (group.members.includes(lead)) return cancel(null, 'Lunch is off? Okay — rain check, then.');
      dialogue(lead.name, `You already have lunch planned with ${group.lead.name.split(' ')[0]}. Finish that first.`, 4);
      return false;
    }
    if (api.rewardsOff?.()) {
      say(player.creative ? 'Creative mode — no group lunch; turn it off (G) first' : 'Cheats active — no group lunch while they are on');
      return false;
    }
    if (busy()) { dialogue(lead.name, 'Finish what you are doing first — lunch can wait.', 4); return false; }
    if (lead.life) { dialogue(lead.name, 'I am in the circle right now — lunch after? The campus is having a day.', 4.4); crowd?.react?.(lead, 'wave'); return false; }
    if (!((api.social?.friendship?.(lead) ?? 0) >= 12 || lead.cast)) {
      dialogue(lead.name, 'Group lunch? We barely know each other. Talk to me more first.', 4.4);
      crowd?.react?.(lead, 'shrug');
      return false;
    }
    const cd = ((cooldowns()[keyOf(lead)] ?? 0) - Date.now()) / 1000;
    if (cd > 0) {
      dialogue(lead.name, `We just had lunch! Give it ${Math.ceil(cd / 60)} more minute${cd > 60 ? 's' : ''} — my stomach needs a break.`, 4.4);
      return false;
    }
    const shops = api.shops?.shops ?? [];
    let shop = null, bd = Infinity;
    for (const s of shops) {
      const d = dist(player.pos, s.x, s.z);
      if (d < bd) { bd = d; shop = s; }
    }
    if (!shop) { say('No food spot on this campus to lunch at'); return false; }
    // The lead may be your hangout follower: lunch replaces following, or the
    // follower machinery (pillion, bench) would fight the group formation.
    if (api.social?.follower === lead) api.social.setFollower(null);
    const extras = (crowd?.list ?? []).filter(p => eligible(p, lead))
      .sort((a, b) => dist(a, player.pos.x, player.pos.z) - dist(b, player.pos.x, player.pos.z))
      .slice(0, 2);
    const members = [lead, ...extras];
    const cost = PER_HEAD * (members.length + 1);
    if (state.cash < cost) {
      dialogue(lead.name, `Lunch for ${members.length + 1} is ${inr(cost)} — you have ${inr(state.cash)}. Earn a bit first, then treat us.`, 4.6);
      sound?.blip?.('deny');
      return false;
    }
    for (const p of members) {
      api.social?.identity?.(p);
      p.lunch = true; p.lunchEat = false; p._eatT = 0; p._eatSettled = false; p.goto = null; p.path = null; p.wait = 0; p.benchSit = false;
      if (p.mode !== 'stand') { p.homeMode = p.mode; p.mode = 'stand'; }
      if (p.engaged) crowd?.disengage?.(p);
    }
    group = { lead, members, shop, phase: 'escort', t: 0, waitT: 0, chatT: 2, chatI: 0, centre: null, cost, hudT: 0,
      pSpeed: 0, lastX: player.pos.x, lastZ: player.pos.z };
    api.setMarker(shop.x, shop.z, shop.name);
    objective();
    dialogue(lead.name, extras.length
      ? `Group lunch! ${extras.map(p => p.name.split(' ')[0]).join(' and ')} are in. ${shop.name}, your treat — lead the way.`
      : `Just us, then — nobody else around. ${shop.name}, your treat. Lead the way.`, 5);
    for (const p of extras) crowd?.react?.(p, 'cheer');
    sound?.blip?.('objective');
    return true;
  }

  function startEating() {
    // Recount at the table: a member who dropped out on the way is not billed.
    group.cost = PER_HEAD * (group.members.length + 1);
    if (state.cash < group.cost) {
      cancel(null, `Wait — lunch for ${group.members.length + 1} is ${inr(group.cost)} and you are short. Rain check.`);
      sound?.blip?.('deny');
      return;
    }
    if (!api.spend(group.cost)) return; // wallet never goes negative
    group.phase = 'eat'; group.t = 0; group.chatT = 1.2;
    group.centre = { x: player.pos.x, z: player.pos.z };
    api.setMarker(null);
    player.act?.('eat', EAT_S); // the whole meal, not the first bite
    dialogue(group.lead.name, 'Food is here. Nobody touch my dosa.', 4);
    sound?.blip?.('buy');
    objective();
  }

  function complete() {
    const g = group;
    const present = g.members.filter(p => dist(p, g.centre.x, g.centre.z) < 9);
    state.hunger = Math.min(100, state.hunger + 45);
    state.thirst = Math.min(100, state.thirst + 30);
    state.energy = Math.min(100, state.energy + 12);
    state.comfort = Math.max(0, (state.comfort ?? 85) - 10); // full stomach, run 45
    state.lunches = (state.lunches || 0) + 1;
    const cdUntil = Date.now() + COOLDOWN_S * 1000;
    for (const p of present) cooldowns()[keyOf(p)] = cdUntil; // everyone who ate, not just the lead
    // Cheats/creative toggled mid-lunch: the food was paid for, so needs
    // restore, but friendship/XP farming stays gated (run-34 precedent).
    if (!api.rewardsOff?.()) {
      for (const p of present) api.social?.befriend?.(p, 6, 'group lunch');
      api.gainXp(20 + 5 * present.length, 'group lunch');
    }
    banner('GROUP LUNCH', `${g.shop.name} · ${present.length + 1} fed`,
      `Hunger, thirst and energy restored${api.rewardsOff?.() ? ' · no friendship/XP (rewards paused)' : ` · ${present.map(p => p.name.split(' ')[0]).join(', ')} +6 friendship`}`, 4);
    sound?.sting?.('mission');
    for (const p of present) crowd?.react?.(p, 'cheer');
    save(true);
    api.refreshHud(true);
    end(null, 'That hit the spot. Same time next week?');
  }

  // Loose formation behind the player: slots, not one stacked point, and
  // separation in gotoStep keeps members off each other. Far behind (a wall,
  // a sprint) they jog; past 45 m they catch up GTA-style like the follower.
  const SLOTS = [[-1.7, -2.3], [1.7, -2.3], [0, -3.6]];
  function escortStep(dt) {
    const a = player.facing ?? 0;
    const fx = Math.sin(a), fz = Math.cos(a), rx = Math.cos(a), rz = -Math.sin(a);
    group.members.forEach((p, i) => {
      const [side, back] = SLOTS[i % SLOTS.length];
      const tx = player.pos.x + rx * side + fx * back;
      const tz = player.pos.z + rz * side + fz * back;
      const d = dist(p, player.pos.x, player.pos.z);
      if (d > 45) {
        p.x = tx; p.z = tz;
        p.y = crowd?.groundAt?.(tx, tz, player.pos.y + 1) ?? p.y;
        p.goto = null; p.speed = 0;
        return;
      }
      const slotD = dist(p, tx, tz);
      if (slotD < 0.5 && group.pSpeed < 0.3) { p.goto = null; p.speed = Math.max(0, p.speed - dt * 4); p.sway += dt; return; }
      // Chase feed-forward (run 44): the goto carries your pace, so members
      // hold their slots at walk and sprint alike instead of equilibrating
      // behind them (fixed chase floor: 1.6 m of slot error at a sprint).
      p.goto = { x: tx, z: tz, speed: slotD > 6 ? 7.4 : Math.min(7.4, Math.max(3.8, group.pSpeed + 1.2)),
        hold: 0, chase: true, chaseSpeed: group.pSpeed, chaseDir: a };
    });
  }
  function eatStep(dt) {
    const c = group.centre, n = group.members.length;
    group.members.forEach((p, i) => {
      p.lunchEat = true; // npc pose: eating, not the idle phone/fold cycle
      const ang = (i / Math.max(1, n)) * Math.PI * 2 + 0.6;
      const tx = c.x + Math.sin(ang) * 1.15, tz = c.z + Math.cos(ang) * 1.15;
      // Settle latch: an ambient student standing on the slot (separation
      // keeps the member out) made her orbit it for the whole meal (run 38
      // probe). Near the slot for a while without settling = eat there.
      const slotD = dist(p, tx, tz);
      p._eatT = slotD < 1.0 ? (p._eatT || 0) + dt : 0;
      if (p._eatT > 2.5) p._eatSettled = true;
      if (slotD > 1.6) p._eatSettled = false;
      if (slotD < 0.45 || p._eatSettled) { // capture radius: a tangential approach passes ~0.43 m out
        p.goto = null; p.speed = Math.max(0, p.speed - dt * 4); p.sway += dt;
        const diff = Math.atan2(c.x - p.x, c.z - p.z) - p.facing;
        p.facing += Math.atan2(Math.sin(diff), Math.cos(diff)) * Math.min(1, dt * 5);
      } else p.goto = { x: tx, z: tz, facing: Math.atan2(c.x - tx, c.z - tz), speed: 1.7, hold: 0 };
    });
  }

  return {
    plan, cancel,
    has: p => !!group?.members.includes(p),
    get active() { return !!group; },
    get state() {
      return group && { phase: group.phase, shop: group.shop.name, cost: group.cost, t: group.t,
        lead: group.lead.name, members: group.members.map(p => p.name) };
    },
    quit() { if (group) end(null); }, // save load / new game: release everyone silently
    update(dt, mode) {
      if (!group) return;
      // Frozen behind panels/pause like academics/zombie: timer and group hold.
      if (mode !== 'play' || api.panelOpen) {
        for (const p of group.members) { p.goto = null; p.speed = Math.max(0, p.speed - dt * 4); }
        return;
      }
      // A member knocked down / turned / seated on a vehicle drops out; if
      // it is the lead, lunch is off rather than soft-locked on a corpse.
      for (const p of [...group.members]) {
        if (p.down || p.zombie || p.poseKind) {
          if (p === group.lead) { cancel(null, 'Lunch is off — I need a minute.'); return; }
          release(p);
          group.members = group.members.filter(q => q !== p);
          say(`${p.name.split(' ')[0]} dropped out of lunch`);
          objective();
        }
      }
      group.hudT -= dt;
      if (group.hudT <= 0) {
        group.hudT = 0.25;
        objective();
        if (group.phase === 'escort') api.setMarker(group.shop.x, group.shop.z, group.shop.name);
      }
      if (group.phase === 'escort') {
        const rawSpeed = dt > 0 ? Math.min(15, Math.hypot(player.pos.x - group.lastX, player.pos.z - group.lastZ) / dt) : 0;
        group.pSpeed += (rawSpeed - group.pSpeed) * Math.min(1, dt * 8);
        group.lastX = player.pos.x; group.lastZ = player.pos.z;
        group.t += dt;
        if (group.t > ESCORT_MAX_S) { cancel(null, 'We have been walking forever. Lunch is off — plan it again when you mean it.'); return; }
        if (dist(group.lead, player.pos.x, player.pos.z) > 80) {
          cancel(null, 'You ditched us?! Lunch is off.');
          return;
        }
        if (player.vehicle || player.flying) {
          // A group of three cannot ride pillion: they wait where they are.
          for (const p of group.members) { p.goto = null; p.speed = Math.max(0, p.speed - dt * 4); p.sway += dt; }
          return;
        }
        escortStep(dt);
        const arriveR = Math.max(7, Math.min(group.shop.r ?? 10, 12));
        // Height gate, same as dating (run 44): no lunch through a floor.
        if (Math.abs(group.lead.y - player.pos.y) < 2.5 && dist(player.pos, group.shop.x, group.shop.z) <= arriveR) {
          if (dist(group.lead, player.pos.x, player.pos.z) <= 7) { startEating(); return; }
          // Near-enough rule: a lead stuck on a wall must not soft-lock the
          // table — after a wait, start if they are at least in the area.
          group.waitT += dt;
          if (group.waitT > 15 && dist(group.lead, player.pos.x, player.pos.z) <= 25) { startEating(); return; }
        } else group.waitT = 0;
      } else {
        if (player.vehicle || player.flying) { cancel(null, 'You are leaving mid-lunch? The treat is wasted.'); return; }
        if (dist(player.pos, group.centre.x, group.centre.z) > 7) {
          cancel(null, 'You walked away mid-lunch. The treat is wasted — no friendship earned.');
          return;
        }
        group.t += dt;
        eatStep(dt);
        group.chatT -= dt;
        if (group.chatT <= 0) {
          group.chatT = 4.5;
          const present = group.members.filter(p => dist(p, group.centre.x, group.centre.z) < 9);
          const speaker = present[group.chatI % Math.max(1, present.length)];
          if (speaker) {
            dialogue(speaker.name, LINES[group.chatI % LINES.length], 4);
            crowd?.react?.(speaker, group.chatI % 2 ? 'laugh' : 'wave');
          }
          group.chatI++;
        }
        if (group.t >= EAT_S) complete();
      }
    },
  };
}
