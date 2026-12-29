// Student interactions and campus security attention ("wanted"-lite, campus-appropriate:
// warning -> fine -> escorted to the gate; no weapons, no violence systems).
// F near a student opens the interaction menu; friendship is per named student and persisted.
import { esc } from './util.js';

const LINES = {
  greet: [
    'Bro, internals timetable dropped. We are finished.',
    'Canteen queue is shorter than the library queue today, miracle.',
    'Did you see the fest banner near Pixel Park?',
    'Attendance is at 74%. Living dangerously.',
    'The lake side at golden hour hits different.',
    'Bus bay crowd today is full Bangalore traffic energy.',
    'I have one lab record and three deadlines. Send help.',
    'Coffee first. Everything else is negotiable.',
  ],
  notes: [
    'Take my notes, but return them before the quiz. Photo also fine.',
    'Unit 3 is just diagrams. Draw big, label bigger.',
    'I highlighted the repeated questions. You owe me a dosa.',
    'The professor said "important" four times. All four are in here.',
  ],
  compliment: [
    'Ayy, thanks! You are not so bad yourself.',
    'Stop it, I will start believing you.',
    'That made my day. Internals cannot hurt me now.',
  ],
  annoyed: [
    'Watch where you are going, maga!',
    'Full speed in a corridor? This is not Hosur Road.',
    'My ID card almost flew to Electronic City metro.',
  ],
  food: [
    'You are a legend. This is going in my gratitude journal.',
    'Food is the only love language that matters here.',
    'Okay now we are officially friends.',
  ],
  follow: [
    'Say less. Where are we going?',
    'I have 20 minutes before class. Make it count.',
    'Lead the way, campus tour guide.',
  ],
};
const pick = (arr, seed = Math.random()) => arr[Math.floor(seed * arr.length) % arr.length];

export function createSocial(deps) {
  const { api, state, save, say, dialogue, banner, openPanel, closePanel, player, crowd, sound, place } = deps;
  const inr = api.inr;
  const cooldowns = new Map();
  let follower = null, chaosCd = 0, nearMissCd = 0, securityT = 0, markerClearT = 0, rideChatT = 25;

  function identity(p) {
    if (!p) return { name: 'Student', archetype: 'student' };
    if (!p.name) {
      const i = crowd?.list?.indexOf(p) ?? 0;
      const first = ['Aarav', 'Diya', 'Kabir', 'Meera', 'Rohan', 'Sana', 'Vikram', 'Ananya', 'Arjun', 'Priya', 'Nikhil', 'Kavya'];
      p.name = `${first[Math.abs(i) % first.length]} ${String.fromCharCode(65 + (Math.abs(i * 7) % 26))}.`;
      p.archetype = p.archetype || 'student';
    }
    return p;
  }
  function nearestStudent(maxD = 3.4) {
    if (!crowd || player.vehicle || player.flying) return null;
    // includeSit: seated students are talkable, and crowd.nearest is
    // frame-cached + axis-rejecting, so prompt + touch label share one
    // scan. Without it the fallback below ran a full crowd scan twice a
    // frame whenever nobody standing was in reach — 91 us/call measured
    // in the browser perf check (run 47).
    const hit = crowd.nearest?.(player.pos.x, player.pos.z, maxD, { y: player.pos.y, includeSit: true });
    if (hit) {
      const p = hit.p ?? hit;
      // Vendors belong to the shop menu (F opens that first); never offer them as a chat.
      if (p && !p.down && !p.vendor && !p.zombie) return { p: identity(p), dist: hit.dist ?? Math.hypot(p.x - player.pos.x, p.z - player.pos.z) };
    } else if (crowd.nearest) return null; // nobody talkable in reach (poseKind riders/eaters excluded by crowd.nearest)
    // Fallback: nearest hit was a vendor/zombie, so find the next student
    // past them (rare — only beside a stall or in the horde). Axis-reject
    // before any hypot; also covers crowds with no nearest() in tests.
    let best = null, bd = maxD * maxD;
    for (const p of crowd.list ?? []) {
      if (p.down || p.asleep || p.vendor || p.zombie) continue;
      const dx = p.x - player.pos.x; if (dx > maxD || dx < -maxD) continue;
      const dz = p.z - player.pos.z; if (dz > maxD || dz < -maxD) continue;
      const d = dx * dx + dz * dz;
      if (d < bd && Math.abs(p.y - player.pos.y) < 2.2) { bd = d; best = p; }
    }
    return best ? { p: identity(best), dist: Math.sqrt(bd) } : null;
  }
  const friendKey = p => p.cast || p.id == null ? p.name : `${p.name}|${api.campus}:${p.id}`;
  const friendship = p => state.friends[friendKey(p)] ?? state.friends[p.name] ?? 0; // legacy name keys still read
  function befriend(p, delta, why = '') {
    const k = friendKey(p);
    state.friends[k] = Math.max(-100, Math.min(100, friendship(p) + delta)); // seeds from any legacy name key
    if (why) say(`${p.name} ${delta >= 0 ? '+' : ''}${delta} friendship · ${why}`);
    save();
    return state.friends[k];
  }
  // Closing the talk panel any way but picking an action (Esc, x, F, a typed
  // cheat) is still ending the conversation: without this the student stayed
  // engaged for the rest of the session — standing facing the player, out of
  // queues, the horde and lunch recruitment (run 37 probe).
  api.onPanelClose?.(kind => {
    if (kind === 'talk') { crowd?.disengage?.(api._talkTarget); api._talkTarget = null; }
  });
  // Friendship is gated progression (invite/lunch unlock at 12), so it
  // pauses with every other reward while cheats/creative are on — the
  // conversation still happens, it just pays nothing and, crucially,
  // does not eat the cooldown a clean chat would have used (run 42:
  // six creative actions paid +24 friendship, XP alone was gated).
  const reward = (p, kind, secs, delta, why, xp = 0, xpWhy = '') => {
    if (api.rewardsOff?.() || cooled(p, kind, secs)) return false;
    befriend(p, delta, why);
    if (xp) api.gainXp(xp, xpWhy);
    return true;
  };
  const cooled = (p, kind, secs) => {
    const k = `${friendKey(p)}:${kind}`, now = performance.now() / 1000;
    if ((cooldowns.get(k) ?? 0) > now) return true;
    cooldowns.set(k, now + secs);
    return false;
  };

  function openTalk(p) {
    identity(p);
    crowd?.engage?.(p, player.pos.x, player.pos.z);
    player.lookTarget = { x: p.x, z: p.z, t: (player.time ?? 0) + 4 };
    const f = friendship(p);
    const bag = Object.keys(state.inventory).filter(id => state.inventory[id] > 0);
    openPanel('talk', `
      <h3>${esc(p.name)}</h3>
      <p class="gp-sub">${esc(p.archetype || 'student')} · friendship ${f}${follower === p ? ' · following you' : ''}</p>
      <button data-act="talk"><span>Talk</span><small>1</small></button>
      <button data-act="notes"><span>Ask for notes</span><small>2</small></button>
      <button data-act="directions"><span>Ask directions</span><small>3</small></button>
      <button data-act="compliment"><span>Compliment</span><small>4</small></button>
      <button data-act="give" ${bag.length ? '' : 'disabled'}><span>Give food / drink</span><small>${bag.length ? '5' : 'bag empty'}</small></button>
      <button data-act="invite"><span>${follower === p ? 'Ask to head back' : 'Invite to hang out'}</span><small>6</small></button>
      <button data-act="selfie"><span>Selfie</span><small>7</small></button>
      <button data-act="lunch"><span>${api.lunch?.has?.(p) ? 'Call off lunch' : 'Plan group lunch'}</span><small>8</small></button>
      <button data-act="date"><span>${api.dating?.has?.(p) ? 'Call off the date' : 'Ask out for coffee'}</span><small>9</small></button>
      <button data-act="close"><span>Bye</span><small>Esc</small></button>`, act => actOn(p, act));
    api._talkTarget = p;
  }
  function actOn(p, act) {
    identity(p);
    const done = () => { closePanel(); crowd?.disengage?.(p); };
    if (act === 'close') { done(); return; }
    if (act === 'talk') {
      dialogue(p.name, pick(LINES.greet), 4.6);
      player.act?.('talk', 2.2); crowd?.react?.(p, Math.random() < 0.5 ? 'laugh' : 'wave');
      state.talks = (state.talks || 0) + 1;
      reward(p, 'talk', 60, 2, 'good chat', 4, 'student chat');
    } else if (act === 'notes') {
      if (friendship(p) >= 8 || Math.random() < 0.45) {
        dialogue(p.name, pick(LINES.notes), 5);
        crowd?.react?.(p, 'give'); player.act?.('give', 1.6);
        reward(p, 'notes', 180, 3, 'notes shared', 18, 'borrowed notes');
      } else {
        dialogue(p.name, 'Notes? We just met. Buy me a coffee first, then we talk.', 4.4);
        crowd?.react?.(p, 'shrug');
      }
    } else if (act === 'directions') {
      const spots = ['PESU Library', 'Pixel Park Food Court', 'PES Cricket Ground', 'Beratena Agrahara Lake', 'MRD Student Center', 'PES Food Court', 'South Thindies'];
      let best = null;
      for (const name of spots) {
        const at = place(name);
        if (!at) continue;
        const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
        if (!best || d < best.d) best = { ...at, d };
      }
      if (best) {
        const dirs = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
        const ang = Math.atan2(best.x - player.pos.x, -(best.z - player.pos.z));
        const dir = dirs[Math.round(((ang + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8];
        dialogue(p.name, `${best.name} is about ${Math.round(best.d)} m ${dir}. I marked it for you.`, 5);
        api.setMarker(best.x, best.z, best.name);
        api._markerHoldUntil = performance.now() / 1000 + 25;
        markerClearT = 25;
      }
      crowd?.react?.(p, 'wave');
    } else if (act === 'compliment') {
      dialogue(p.name, pick(LINES.compliment), 4);
      crowd?.react?.(p, 'laugh'); player.act?.('talk', 1.8);
      if (!reward(p, 'compliment', 120, 4, 'compliment') && !api.rewardsOff?.())
        say(`${p.name} has heard that one already`);
    } else if (act === 'give') {
      const ids = Object.keys(state.inventory).filter(id => state.inventory[id] > 0);
      if (!ids.length) { say('Bag is empty'); return; }
      // Share food/drink first: ids[0] handed over a cigarette (+9 friendship
      // for a sutta) whenever one sat first in the bag.
      const id = ids.find(i => i !== 'cigarette' && api.shops?.ITEMS?.[i]?.kind !== 'smoke') ?? ids[0];
      state.inventory[id]--; if (!state.inventory[id]) delete state.inventory[id];
      save();
      dialogue(p.name, pick(LINES.food), 4.4);
      player.act?.('give', 1.8); crowd?.react?.(p, 'cheer');
      // Same rule as talk/notes/selfie: without a cooldown, 99 puffs bought
      // +9 friendship and +10 XP each, back to back, from one bag.
      reward(p, 'give', 180, 9, `shared ${api.shops?.ITEMS?.[id]?.name ?? id}`, 10, 'shared food');
    } else if (act === 'invite') {
      if (follower === p) {
        follower = null; crowd?.unfollow?.(p);
        dialogue(p.name, 'Okay, see you around campus!', 3.4);
      } else if (api.dating?.has?.(p)) {
        // Same rule as lunch below: a date partner who becomes the
        // follower would fight the beside-you formation, and mounting
        // a bike would put them pillion and cancel the date.
        dialogue(p.name, 'We are already heading for coffee together — coffee first, hang out after.', 4);
        crowd?.react?.(p, 'wave');
      } else if (api.lunch?.has?.(p)) {
        // A lunch member cannot also be the follower: the follow step
        // outranks the group formation, and mounting a bike would put the
        // lead pillion and cancel lunch outright (run 37 probe). Lunch
        // planning already converts a follower lead the other way.
        dialogue(p.name, 'We are already heading to lunch together — eat first, hang out after.', 4);
        crowd?.react?.(p, 'wave');
      } else if (p.life || p.story || p.adda) {
        // A gathering member is mid-circle; inviting them away collapses
        // the campus's day for everyone else in it (run 62). Same for a
        // story-scene member mid-chapter (run 65).
        dialogue(p.name, p.story ? 'I am mid-scene with someone — this chapter matters. After?' : 'I am in the circle right now — hang out after? Come stand with us.', 4);
        crowd?.react?.(p, 'wave');
      } else if (friendship(p) >= 12 || p.cast) {
        follower = p; crowd?.follow?.(p);
        dialogue(p.name, pick(LINES.follow), 4);
        reward(p, 'invite', 300, 3, 'hanging out'); // invite/leave toggling is not friendship
      } else {
        dialogue(p.name, 'Maybe after we know each other a bit? Talk to me more first.', 4.4);
        crowd?.react?.(p, 'shrug');
      }
    } else if (act === 'lunch') {
      api.lunch?.plan?.(p);
    } else if (act === 'date') {
      api.dating?.ask?.(p);
    } else if (act === 'selfie') {
      const a = player.facing;
      // Step beside the player only if they are free to move: a seated
      // student teleported out of their seat sat in mid-air beside you,
      // a queue member lost their place, a lunch member left the group
      // formation (run 42). Those take the selfie where they are.
      if (p.mode !== 'sit' && !p.queue && !p.lunch && !p.date && !p.poseKind) {
        p.x = player.pos.x + Math.sin(a) * 0.55 + Math.cos(a) * 0.55;
        p.z = player.pos.z + Math.cos(a) * 0.55 - Math.sin(a) * 0.55;
        p.y = crowd?.groundAt?.(p.x, p.z, player.pos.y + 1) ?? p.y;
        p.facing = a;
      }
      crowd?.react?.(p, 'selfie');
      player.act?.('selfie', 2.2);
      sound?.blip?.('camera');
      banner('SELFIE', p.name, 'saved to memories', 1.8);
      reward(p, 'selfie', 90, 3, 'selfie', 6, 'campus selfie');
      api.onSelfie?.(p);
    }
    done();
  }

  // ---------- security attention ----------
  function addAttention(amount, why = '') {
    if (player.creative) return;
    const before = state.attention;
    state.attention = Math.max(0, Math.min(3, state.attention + amount));
    if (state.attention >= 1 && before < 1) { say(`Security noticed you${why ? ` — ${why}` : ''}`); sound?.sting?.('warn'); }
    if (state.attention >= 2 && before < 2) dialogue('Security', 'Sir/Madam, slow down. This is a campus, not a racetrack.', 4.5);
    if (state.attention >= 3 && before < 3) dialogue('Security', 'That is enough. Park it and come with me.', 4.5);
    save(); api.refreshHud(true);
  }
  function clearAttention() { state.attention = 0; securityT = 0; save(); api.refreshHud(true); }
  function settleSecurity(dt) {
    // Creative is a sandbox (addAttention already refuses there): stars earned
    // before toggling it must not fine/escort you while it is on.
    if (player.creative || state.attention < 2) { securityT = 0; return; }
    // Never fine/escort-teleport behind an open panel (run 34): an exam paper
    // stayed open at the gate, phone/shop likewise. Defer until it closes;
    // attention decay is slow enough at 2+ stars that the settle still lands.
    // Same for a live race (run 195): stopped on the grid with 2-3 stars,
    // or stopped after a mid-race crash, the settle fined the player and
    // the 3-star escort dismounted and teleported them to the gate
    // mid-race. Attention still accrues/decays; the settle waits.
    if (api.panelOpen || api.race?.active) { securityT = 0; return; }
    const speed = player.vehicle ? Math.abs(player.vehicle.v ?? 0) : Math.hypot(player.vel.x, player.vel.z);
    if (speed < 2.2) securityT += dt; else securityT = Math.max(0, securityT - dt * 0.5);
    if (securityT < 4) return;
    securityT = 0;
    // Tier by rounded stars: attention decays while you sit still for the 4 s
    // settle, so a raw >= 3 test here could never fire (3.0 -> 2.97 by then)
    // and the escort/₹300 tier was dead code.
    const threeStar = state.attention >= 2.5;
    const fine = threeStar ? 300 : 150;
    const paid = Math.min(state.cash, fine);
    state.cash -= paid; state.fines = (state.fines || 0) + paid;
    banner('SECURITY', `Fine ${inr(paid)}`, threeStar ? 'escorted to the gate' : 'drive like a student, not a stunt double', 3.4);
    sound?.sting?.('fail');
    if (threeStar) {
      const gate = place('Campus Entrance') || place('Security') || place('Admission Enquiry');
      if (gate) { if (player.vehicle) player.dismount(); player.place(gate.x, gate.z, player.yaw); }
    }
    clearAttention();
  }

  // ---------- stunts / chaos ----------
  const stuntCd = new Map();
  function stunt(kind, value) {
    const table = { air: [60, 'Air time'], drift: [50, 'Drift'], wheelie: [70, 'Wheelie'], stoppie: [70, 'Stoppie'], nearMiss: [40, 'Near miss'], jump: [45, 'Campus jump'] };
    const [cash, label] = table[kind] ?? [25, kind];
    if (api.rewardsOff?.()) return; // cheats/creative: no pay, no XP, no counter
    // A 1.1 s wheelie, dropped and lifted again, paid ₹70 every ~2 s forever.
    // Same-kind stunts pay at most every 30 s; vary the trick or keep riding.
    const now = performance.now() / 1000;
    if ((stuntCd.get(kind) ?? 0) > now) return;
    stuntCd.set(kind, now + 30);
    state.stunts = (state.stunts || 0) + 1;
    api.earn(cash, `${label}${value ? ` ${(+value).toFixed(1)}s` : ''}`);
    api.gainXp(12, label);
    sound?.blip?.('stunt');
  }

  return {
    LINES, nearestStudent, openTalk, actOn, friendship, befriend, identity, friendKey, addAttention, clearAttention, stunt,
    get follower() { return follower; },
    setFollower(p) {
      if (follower && follower !== p) crowd?.unfollow?.(follower);
      follower = p ?? null;
      if (p) crowd?.follow?.(p);
      return follower;
    },
    update(dt, mode) {
      if (markerClearT > 0 && (markerClearT -= dt) <= 0 && !api.missions?.active && !api.lunch?.active && !api.dating?.active) api.setMarker(null);
      if (crowd) {
        crowd.hour = deps.getHour?.() ?? crowd.hour;
        crowd.playerSpeed = Math.hypot(player.vel?.x ?? 0, player.vel?.z ?? 0);
        // During a badminton match the companion watches from the
        // sideline instead of following the player around the court.
        const ttSide = api.tabletennis?.active ? api.tabletennis.sideline()
          : api.carrom?.active ? api.carrom.sideline() : null;
        const sideline = api.badminton?.active ? api.badminton.court.at(5.6, 0.8)
          : ttSide ? [ttSide.x, ttSide.z] : null;
        crowd.followTarget = follower
          ? sideline ? { x: sideline[0], z: sideline[1], y: ttSide?.y ?? player.pos.y }
            : { x: player.pos.x, z: player.pos.z, y: player.pos.y, inVehicle: !!player.vehicle, vehicle: player.vehicle ?? null, bench: player.seat ?? null }
          : null;
        crowd.avoid = player.vehicle && Math.abs(player.vehicle.v ?? 0) > 7
          ? { x: player.vehicle.x, z: player.vehicle.z, r: 7 } : null;
      }
      if (mode !== 'play') return;
      state.attention = Math.max(0, state.attention - dt * (state.attention >= 2 ? 0.008 : 0.03));
      settleSecurity(dt);
      chaosCd = Math.max(0, chaosCd - dt);
      nearMissCd = Math.max(0, nearMissCd - dt);
      const v = player.vehicle;
      if (v && follower?.poseKind && Math.abs(v.v ?? 0) > 6 && (rideChatT -= dt) <= 0) {
        rideChatT = 35 + Math.random() * 30;
        dialogue(follower.name, pick(['Okay, this is actually fun. Do not crash.', 'Wind in my face, internals forgotten.', 'Slow down near the speed breaker, maga!', 'Best hangout decision ever.']), 3.6);
      }
      if (v) {
        for (const ev of v.events?.splice(0) ?? []) if (ev.type !== 'nearMissReady') stunt(ev.type, ev.value);
        const speed = Math.abs(v.v ?? Math.hypot(v.vx, v.vz));
        // A sanctioned race on the Hosur Road highway is not campus
        // chaos (run 197): run 195 deferred the settle, but speeding,
        // near-miss and crash attention still accrued all race — a mate
        // ramming the player included — so a clean race ended at 2-3
        // stars and the fine/escort landed on stopping. Stunt pay and
        // startle stay; hitting a student still counts (onStudentHit).
        const racing = !!api.race?.active;
        if (speed > 11 && nearMissCd <= 0 && crowd) {
          const hit = crowd.nearest?.(v.x, v.z, 3.2, { y: v.y });
          const p = hit?.p ?? hit;
          if (p && !p.down) { nearMissCd = 6; stunt('nearMiss'); crowd.react?.(p, 'surprised'); if (!racing) addAttention(0.34, 'near miss'); }
        }
        // Severity is closing speed, not the dv the driver felt: a bus
        // demolishing a hatch at 12 m/s has impact 0.12 (mass) and used to
        // draw no attention at all, while the hatch into the bus drew 0.8.
        const hit = Math.max(v.impact ?? 0, (v.crashHit ?? 0) / 12);
        if (hit > 0.55 && chaosCd <= 0) {
          chaosCd = 3;
          crowd?.startle?.(v.x, v.z, 14);
          if (!racing) addAttention(hit > 1.1 ? 0.8 : 0.4, 'crash on campus');
        }
        if (speed > 16 && chaosCd <= 0 && !racing) {
          // Fast driving through pedestrian areas draws eyes even without a crash.
          const hit = crowd?.nearest?.(v.x, v.z, 10, { y: v.y });
          if (hit) { chaosCd = 8; addAttention(0.22, 'speeding past students'); }
        }
      } else if (player.sprinting && crowd?.playerSpeed > 5) {
        const hit = nearestStudent(0.85);
        if (hit && chaosCd <= 0) {
          chaosCd = 2.5;
          crowd?.react?.(hit.p, 'annoyed');
          dialogue(hit.p.name, pick(LINES.annoyed), 3);
          if (!api.rewardsOff?.()) befriend(hit.p, -3, 'barged past'); // sandbox/cheats: no friendship penalty either
          addAttention(0.12, 'barging through students');
        }
      }
    },
  };
}
