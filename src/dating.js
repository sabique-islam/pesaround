import { touchMode } from './touch.js';

// Coffee date (Ivy's god-mode licence, run 43): ask a friend (friendship
// 20+) out from the talk menu (key 9), walk together to the nearest real
// food spot, you pay for coffee for two, and three conversation rounds
// decide the chemistry — listening beats bragging. Finishing grows
// friendship and XP scaled by chemistry and restores thirst/hunger; the
// partner will not date again for ten minutes (persisted, like lunch).
// One objective owner at a time: a date never overlaps a mission,
// innings, outbreak, lunch, study session, exam or guest talk, and none
// of those start over it. No date while cheats/creative pause rewards.

const COST = 120;       // ₹ coffee + a snack for two, you pay
const GATE = 20;        // friendship needed to ask
const COOLDOWN_S = 600; // partner, after a completed or cut-short date
const ESCORT_MAX_S = 300;

// Three rounds; each choice scores 2 (listen/warm), 1 (fine) or 0 (brag /
// phone). Choice order rotates per round so the warm answer is not always
// first. Responses are the partner's, keyed by score.
const ROUNDS = [
  {
    topic: 'So… what is the one thing on this campus you would actually miss?',
    choices: [
      ['Brag about your internals rank', 0, 'Oh. Cool. Anyway…'],
      ['Ask what they would miss, and actually listen', 2, 'Nobody asks that. The lake at golden hour, honestly.'],
      ['Say the canteen dosa, obviously', 1, 'Valid. The dosa has carried this whole degree.'],
    ],
  },
  {
    topic: 'Fest season is coming. Are you a committee person or a crowd person?',
    choices: [
      ['Crowd — but I will save you a spot up front', 2, 'Saving me a spot? Smooth. Okay, deal.'],
      ['Check your phone mid-sentence', 0, '…is that more interesting than me?'],
      ['Committee. Free T-shirt, no regrets', 1, 'The T-shirt economy is real, I respect it.'],
    ],
  },
  {
    topic: 'If we had one free evening and no deadlines, what are we doing?',
    choices: [
      ['Talk about your bike the whole evening', 0, 'The bike sounds lovely. Does it also get coffee?'],
      ['Metro to the city, street food, no plan', 1, 'No plan is a plan. I am in.'],
      ['Lake side, filter coffee, watch the sky change', 2, 'That is… actually perfect. When?'],
    ],
  },
];
const MAX_CHEM = ROUNDS.length * 2;

export function createDating(deps) {
  const { api, state, save, say, dialogue, banner, openPanel, closePanel, player, crowd, sound } = deps;
  const esc = api.esc, inr = api.inr;
  let date = null; // {partner, shop, phase:'escort'|'chat', t, waitT, round, chem, answered, lastScore, hudT, centre}
  let finishing = false; // closePanel inside complete() is not a walk-out

  // Cooldowns persist in state (friend key -> epoch ms), like lunch:
  // an in-memory map reset on reload and the date could be farmed.
  const cooldowns = () => {
    if (!state.dateCd || typeof state.dateCd !== 'object') state.dateCd = {};
    const now = Date.now();
    for (const k of Object.keys(state.dateCd))
      if (!(+state.dateCd[k] > now)) delete state.dateCd[k];
    return state.dateCd;
  };
  const stats = () => {
    if (!state.dating || typeof state.dating !== 'object') state.dating = { dates: 0, best: 0 };
    return state.dating;
  };
  const busy = () => api.missions?.active || api.cricket?.active || api.hoops?.active || api.badminton?.active || api.tabletennis?.active || api.carrom?.active || api.kite?.active || api.zombie?.active ||
    api.lunch?.active || api.academics?.studying || api.academics?.exam || api.seminar?.active;
  const keyOf = p => api.social?.friendKey?.(p) ?? p.name;
  const dist = (p, x, z) => Math.hypot(p.x - x, p.z - z);
  const first = p => p.name.split(' ')[0];

  function objective() {
    if (!date) return;
    if (date.phase === 'escort') {
      const d = Math.round(dist(player.pos, date.shop.x, date.shop.z));
      const waiting = date.waitT > 0 && dist(date.partner, player.pos.x, player.pos.z) > 5;
      api.setObjective(`<b>COFFEE DATE</b> ${esc(date.shop.name)} with ${esc(first(date.partner))} · ${d} m · you pay ${inr(COST)}` +
        `<br><small>${player.vehicle ? `They wait while you ride — come back on foot.` :
          waiting ? `Waiting for ${esc(first(date.partner))} to catch up…` :
          `Walk there together. ${touchMode() ? 'Talk to' : 'F on'} ${esc(first(date.partner))} to call it off.`}</small>`);
    } else {
      api.setObjective(`<b>COFFEE DATE</b> ${esc(date.shop.name)} with ${esc(first(date.partner))} · chemistry ${'♥'.repeat(date.chem)}${'♡'.repeat(MAX_CHEM - date.chem)}` +
        `<br><small>Round ${Math.min(date.round + 1, ROUNDS.length)} of ${ROUNDS.length} — listen more than you brag.</small>`);
    }
  }

  function release(p) {
    p.date = false;
    p.dateChat = false;
    crowd?.release?.(p);
  }
  function end(why, line) {
    if (!date) return false;
    if (date.phase === 'chat') player.stopAct?.(); // coffee cup down
    const partner = date.partner;
    release(partner);
    date = null;
    api.setObjective(null);
    api.setMarker(null);
    if (line) dialogue(partner.name, line, 4);
    else if (why) say(why);
    return true;
  }
  const cancel = (why, line) => end(why, line);

  function ask(partner) {
    if (date) {
      if (date.partner === partner && date.phase === 'escort')
        return cancel(null, 'Calling it off? Okay… rain check, then.');
      dialogue(partner.name, `You already have a date with ${first(date.partner)}. One at a time.`, 4);
      return false;
    }
    if (api.rewardsOff?.()) {
      say(player.creative ? 'Creative mode — no coffee date; turn it off (G) first' : 'Cheats active — no coffee date while they are on');
      return false;
    }
    if (busy()) { dialogue(partner.name, 'Finish what you are doing first — coffee can wait.', 4); return false; }
    if (partner.mode === 'sit' || partner.queue || partner.poseKind || partner.down || partner.asleep || partner.life || partner.story || partner.adda) {
      dialogue(partner.name, 'Right now? I am kind of in the middle of something. Catch me standing around.', 4.4);
      crowd?.react?.(partner, 'shrug');
      return false;
    }
    if ((api.social?.friendship?.(partner) ?? 0) < GATE) {
      dialogue(partner.name, `Coffee? We are at friendship ${api.social?.friendship?.(partner) ?? 0}. Get to know me first — ${GATE} and I am yours for coffee.`, 4.6);
      crowd?.react?.(partner, 'shrug');
      return false;
    }
    const cd = ((cooldowns()[keyOf(partner)] ?? 0) - Date.now()) / 1000;
    if (cd > 0) {
      dialogue(partner.name, `That coffee is still warm in my memory. Give it ${Math.ceil(cd / 60)} more minute${cd > 60 ? 's' : ''}.`, 4.4);
      return false;
    }
    const shops = api.shops?.shops ?? [];
    let shop = null, bd = Infinity;
    for (const s of shops) {
      const d = dist(player.pos, s.x, s.z);
      if (d < bd) { bd = d; shop = s; }
    }
    if (!shop) { say('No food spot on this campus for coffee'); return false; }
    if (state.cash < COST) {
      dialogue(partner.name, `Coffee for two is ${inr(COST)} — you have ${inr(state.cash)}. Earn a bit first, then ask me again.`, 4.6);
      sound?.blip?.('deny');
      return false;
    }
    // The partner may be your hangout follower: the date replaces
    // following, or the follower machinery (pillion, bench) would fight
    // the beside-you formation (lunch precedent, run 36/37).
    if (api.social?.follower === partner) api.social.setFollower(null);
    api.social?.identity?.(partner);
    partner.date = true;
    partner.goto = null; partner.path = null; partner.wait = 0; partner.benchSit = false;
    if (partner.mode !== 'stand') { partner.homeMode = partner.mode; partner.mode = 'stand'; }
    if (partner.engaged) crowd?.disengage?.(partner);
    date = { partner, shop, phase: 'escort', t: 0, waitT: 0, round: 0, chem: 0,
      answered: false, lastScore: 0, hudT: 0, centre: null,
      pSpeed: 0, lastX: player.pos.x, lastZ: player.pos.z };
    api.setMarker(shop.x, shop.z, shop.name);
    objective();
    dialogue(partner.name, `Coffee at ${shop.name}? Okay, yes. You are paying, obviously. Lead the way.`, 5);
    crowd?.react?.(partner, 'cheer');
    sound?.blip?.('objective');
    return true;
  }

  function startChat() {
    if (state.cash < COST) {
      cancel(null, `Wait — coffee for two is ${inr(COST)} and you are short. Rain check.`);
      sound?.blip?.('deny');
      return;
    }
    if (!api.spend(COST)) return; // wallet never goes negative
    date.phase = 'chat'; date.t = 0;
    date.centre = { x: player.pos.x, z: player.pos.z };
    api.setMarker(null);
    // Face each other over the coffee; the panel freezes the world tick
    // for the date, so the partner holds this pose through the rounds.
    date.partner.goto = null; date.partner.speed = 0;
    date.partner.dateChat = true; // npc pose: cup + sip, not the idle phone/fold cycle
    date.partner.facing = Math.atan2(player.pos.x - date.partner.x, player.pos.z - date.partner.z);
    player.lookTarget = { x: date.partner.x, z: date.partner.z, t: (player.time ?? 0) + 30 };
    player.act?.('drink', 60); // spans the chat, however long the rounds take (was 6 s)
    crowd?.react?.(date.partner, 'laugh');
    sound?.blip?.('buy');
    objective();
    chatPanel();
  }

  function chatPanel() {
    if (!date || date.phase !== 'chat') return;
    const r = ROUNDS[date.round];
    const hearts = '♥'.repeat(date.chem) + '♡'.repeat(MAX_CHEM - date.chem);
    openPanel('date', `
      <h3>Coffee with ${esc(date.partner.name)}</h3>
      <p class="gp-sub">${esc(date.shop.name)} · round ${date.round + 1} of ${ROUNDS.length} · chemistry ${hearts}</p>
      <p class="gp-note" style="opacity:.9">“${esc(r.topic)}”</p>
      ${date.answered
        ? `<p class="gp-note">${date.lastScore === 2 ? '♥' : date.lastScore === 1 ? '·' : '✗'} “${esc(r.choices[date.lastPick][2])}”</p>
           <button data-next><span>${date.round + 1 >= ROUNDS.length ? 'Finish the coffee' : 'Next round'}</span><small>${touchMode() ? '' : '1'}</small></button>`
        : r.choices.map((c, i) => `<button data-pick="${i}"><span>${esc(c[0])}</span><small>${touchMode() ? '' : i + 1}</small></button>`).join('')}
      <button data-walkout><span>Cut it short</span><small>${touchMode() ? '' : 'Esc'}</small></button>`);
    document.querySelector('.gp-panel').onclick = e => {
      const b = e.target.closest('button'); if (!b || !date) return;
      if (b.dataset.walkout != null) closePanel(); // onPanelClose cuts it short
      else if (b.dataset.pick != null && !date.answered) pick(+b.dataset.pick);
      else if (b.dataset.next != null && date.answered) next();
    };
  }

  function pick(i) {
    if (!date || date.phase !== 'chat' || date.answered) return false;
    const choice = ROUNDS[date.round].choices[i];
    if (!choice) return false;
    date.answered = true;
    date.lastPick = i;
    date.lastScore = choice[1];
    date.chem += choice[1];
    player.act?.('talk', 2.2);
    crowd?.react?.(date.partner, choice[1] === 2 ? 'laugh' : choice[1] === 1 ? 'wave' : 'shrug');
    sound?.blip?.(choice[1] === 2 ? 'talk' : choice[1] === 1 ? 'ui' : 'deny');
    objective();
    chatPanel();
    return true;
  }

  function next() {
    if (!date || date.phase !== 'chat' || !date.answered) return false;
    date.round++;
    date.answered = false;
    if (date.round >= ROUNDS.length) complete();
    else { player.act?.('drink', 60); chatPanel(); } // back to the coffee between rounds
    return true;
  }

  function complete() {
    const d = date, chem = d.chem;
    const [friendGain, xp, verdict] = chem >= 5 ? [10, 40, 'Sparks. The coffee went cold because neither of you noticed.']
      : chem >= 3 ? [7, 30, 'Easy conversation, empty cups, no rush to leave.']
      : chem >= 1 ? [4, 20, 'Pleasant enough. The dosa did some of the talking.']
      : [1, 10, 'The coffee was good. The conversation… also happened.'];
    state.thirst = Math.min(100, state.thirst + 25);
    state.hunger = Math.min(100, state.hunger + 15);
    state.energy = Math.min(100, state.energy + 8);
    state.comfort = Math.max(0, (state.comfort ?? 85) - 6); // coffee, run 45
    const st = stats();
    st.dates = (+st.dates || 0) + 1;
    st.best = Math.max(+st.best || 0, chem);
    cooldowns()[keyOf(d.partner)] = Date.now() + COOLDOWN_S * 1000;
    // Cheats/creative toggled mid-date: the coffee was paid for, so needs
    // restore, but friendship/XP farming stays gated (lunch precedent).
    if (!api.rewardsOff?.()) {
      api.social?.befriend?.(d.partner, friendGain, 'coffee date');
      api.gainXp(xp, 'coffee date');
    }
    finishing = true;
    closePanel();
    finishing = false;
    banner('COFFEE DATE', `${d.shop.name} · chemistry ${chem}/${MAX_CHEM}`,
      `${verdict}${api.rewardsOff?.() ? ' · no friendship/XP (rewards paused)' : ` · ${first(d.partner)} +${friendGain} friendship`}`, 4.5);
    sound?.sting?.('mission');
    crowd?.react?.(d.partner, chem >= 3 ? 'cheer' : 'wave');
    save(true);
    api.refreshHud(true);
    end(null, chem >= 5 ? 'Same time next week? I am not really asking.' : 'Thanks for the coffee. See you around campus.');
  }

  // Closing the chat panel any way but finishing (Esc, x, F, a typed
  // cheat) cuts the date short: the coffee is paid for, so a warm round
  // or two still counts a little, and the cooldown still applies —
  // otherwise Esc-and-retry would farm chemistry for free.
  api.onPanelClose?.(kind => {
    if (kind !== 'date' || finishing || !date || date.phase !== 'chat') return;
    const d = date;
    cooldowns()[keyOf(d.partner)] = Date.now() + COOLDOWN_S * 1000;
    if (d.chem >= 2 && !api.rewardsOff?.()) api.social?.befriend?.(d.partner, 2, 'coffee, cut short');
    save(true);
    end(null, 'Leaving already? …Okay. Thanks for the coffee, I guess.');
  });

  // Number keys pick a reply (and 1 advances), like the talk menu.
  addEventListener('keydown', e => {
    if (!date || date.phase !== 'chat' || api.panelKind !== 'date' || e.repeat) return;
    const n = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
    if (n < 0) return;
    if (date.answered) { if (n === 0) next(); }
    else pick(n);
  });

  // Beside the player, not behind: a date walks with you. The goto carries
  // chaseSpeed (your own pace) so the partner matches it in the slot instead
  // of equilibrating metres behind at a sprint (run 44 probe: slotErr 1.63,
  // 2.24 m away at 6.4 m/s with the fixed chase floor).
  function escortStep(dt) {
    const p = date.partner, a = player.facing ?? 0;
    const fx = Math.sin(a), fz = Math.cos(a), rx = Math.cos(a), rz = -Math.sin(a);
    const tx = player.pos.x + rx * 1.3 + fx * -0.2;
    const tz = player.pos.z + rz * 1.3 + fz * -0.2;
    const d = dist(p, player.pos.x, player.pos.z);
    if (d > 45) {
      p.x = tx; p.z = tz;
      p.y = crowd?.groundAt?.(tx, tz, player.pos.y + 1) ?? p.y;
      p.goto = null; p.speed = 0;
      return;
    }
    const slotD = dist(p, tx, tz);
    if (slotD < 0.5 && date.pSpeed < 0.3) {
      // Settled beside a stopped player: stand with them, facing their way,
      // not frozen mid-stride facing the slot.
      p.goto = null; p.speed = Math.max(0, p.speed - dt * 4); p.sway += dt;
      const diff = a - p.facing;
      p.facing += Math.atan2(Math.sin(diff), Math.cos(diff)) * Math.min(1, dt * 5);
      return;
    }
    p.goto = { x: tx, z: tz, speed: slotD > 6 ? 7.4 : Math.min(7.4, Math.max(3.8, date.pSpeed + 1.2)),
      hold: 0, chase: true, chaseSpeed: date.pSpeed, chaseDir: a };
  }

  return {
    ask, cancel, pick, next,
    has: p => !!date && date.partner === p,
    get active() { return !!date; },
    get state() {
      return date && { phase: date.phase, shop: date.shop.name, cost: COST, t: date.t,
        partner: date.partner.name, round: date.round, chem: date.chem, answered: date.answered,
        // Probe hook: the warm pick per round, so a check can drive real
        // keys/clicks and still land a known chemistry.
        bestPick: ROUNDS[date.round]?.choices.findIndex(c => c[1] === 2) ?? null };
    },
    quit() { if (date) { finishing = true; if (api.panelKind === 'date') closePanel(); finishing = false; end(null); } },
    update(dt, mode) {
      if (!date) return;
      // Frozen behind panels/pause like lunch: timer and partner hold.
      // (The chat phase lives in its panel, so it returns here too.)
      if (mode !== 'play' || api.panelOpen) {
        date.partner.goto = null;
        date.partner.speed = Math.max(0, date.partner.speed - dt * 4);
        return;
      }
      const p = date.partner;
      if (p.down || p.zombie || p.poseKind) { cancel(null, 'I need a minute — coffee is off.'); return; }
      date.hudT -= dt;
      if (date.hudT <= 0) {
        date.hudT = 0.25;
        objective();
        if (date.phase === 'escort') api.setMarker(date.shop.x, date.shop.z, date.shop.name);
      }
      if (date.phase !== 'escort') return;
      // Your pace, for the partner's chase feed-forward. Clamped so a
      // teleport/escort jump does not read as a 100 m/s sprint.
      const rawSpeed = dt > 0 ? Math.min(15, Math.hypot(player.pos.x - date.lastX, player.pos.z - date.lastZ) / dt) : 0;
      date.pSpeed += (rawSpeed - date.pSpeed) * Math.min(1, dt * 8);
      date.lastX = player.pos.x; date.lastZ = player.pos.z;
      date.t += dt;
      if (date.t > ESCORT_MAX_S) { cancel(null, 'We have been walking forever. Coffee is off — ask me again when you mean it.'); return; }
      if (dist(p, player.pos.x, player.pos.z) > 80) { cancel(null, 'You ditched me?! Coffee is off.'); return; }
      if (player.vehicle || player.flying) {
        p.goto = null; p.speed = Math.max(0, p.speed - dt * 4); p.sway += dt;
        return;
      }
      escortStep(dt);
      const arriveR = Math.max(7, Math.min(date.shop.r ?? 10, 12));
      // Height gate: standing on the roof/flyover above the shop with the
      // partner below in 2D paid for coffee through a floor (run 44 probe).
      const sameLevel = Math.abs(p.y - player.pos.y) < 2.5;
      if (sameLevel && dist(player.pos, date.shop.x, date.shop.z) <= arriveR) {
        if (dist(p, player.pos.x, player.pos.z) <= 5) { startChat(); return; }
        // Near-enough rule: a partner stuck on a wall must not soft-lock
        // the coffee — after a wait, start if they are at least nearby.
        date.waitT += dt;
        if (date.waitT > 15 && dist(p, player.pos.x, player.pos.z) <= 25) { startChat(); return; }
      } else date.waitT = 0;
    },
  };
}
