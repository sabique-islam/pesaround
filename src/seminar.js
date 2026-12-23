import { touchMode } from './touch.js';
import { SUBJECTS } from './academics.js';

// Student life: the sem-hall guest talk (Ivy's god-mode licence, run 39).
// Sit in the auditorium (MRD ground floor on EC, MRD Auditorium on RR) and
// F opens the talk board: a rotating guest talk tied to one subject. The
// talk runs in segments while you stay seated; three times the speaker
// lands a point worth writing down — F (or tap Note) inside the window or
// attention slips. It ends with a two-question Q&A from the subject bank.
// Finishing pays subject knowledge + XP scaled by attention and Q&A, at an
// energy cost, then the hall rests for ten minutes (anti-farm). Knowledge
// is gated progression, so no talks while cheats/creative pause rewards,
// and a talk owns the objective HUD like every other objective owner.

const TALK_S = 36;
const NOTE_AT = [8, 18, 28]; // seconds into the talk a note-worthy point lands
const NOTE_WINDOW = 4;
const COOLDOWN_MS = 600_000;

const TALKS = [
  { subject: 'dsa', title: 'Data structures that survive production', speaker: 'a staff engineer from a Bengaluru product company',
    lines: ['“The interview answer is O(log n). The production answer is: measure.”',
      '“Your hash table is only as good as its worst bucket on a bad day.”',
      '“Cache locality beats cleverness. The CPU is begging you to notice.”',
      '“Pick the boring structure, then spend your cleverness on the invariants.”'] },
  { subject: 'os', title: 'What your OS is doing while you sleep', speaker: 'a kernel engineer visiting from Hyderabad',
    lines: ['“Every abstraction you love is a scheduler decision someone regretted.”',
      '“Page faults are not errors. They are the memory system asking for help.”',
      '“Context switches are cheap. Cache misses after them are not.”',
      '“Read the man page. Then read it again in a year. It changes.”'] },
  { subject: 'dbms', title: 'Databases: the unglamorous superpower', speaker: 'a database architect from a fintech in Whitefield',
    lines: ['“Your app will be rewritten. Your schema will be migrated, forever.”',
      '“An index is a promise you pay for on every single write.”',
      '“Normalise until it hurts, denormalise until it works.”',
      '“Backups you have not restored are just hopes with timestamps.”'] },
  { subject: 'cn', title: 'The internet is held together by retries', speaker: 'a network engineer from a cloud provider',
    lines: ['“Latency is physics. Bandwidth is marketing. Design for physics.”',
      '“TCP did not make the network reliable. It made unreliability survivable.”',
      '“Every timeout you pick is a bet about someone else’s worst day.”',
      '“DNS: it is always DNS. Even when it is not, check DNS.”'] },
  { subject: 'maths', title: 'Maths for people who build things', speaker: 'a PESU alumnus now doing ML research',
    lines: ['“Linear algebra is just bookkeeping for transformations. Beautiful bookkeeping.”',
      '“Probability is how you stay honest about what you do not know.”',
      '“An eigenvalue is a direction the system refuses to argue with.”',
      '“The proof is the product. The answer is just the receipt.”'] },
];

export function createSeminar(deps) {
  const { api, state, save, say, dialogue, banner, openPanel, closePanel, player, crowd, sound, world } = deps;
  const esc = api.esc;
  // Venue from baked data: RR signs its MRD Auditorium; EC's auditorium is
  // the MRD ground floor, so the MRD place centroid + a ground-height gate.
  const sign = (world?.interior?.signs ?? []).find(s => /AUDITORIUM/.test(s.text));
  const place = api.place?.(api.campus === 'rr' ? 'MRD Block' : 'MRD Student Center');
  const venue = sign
    // RR hall seats rake y 3.2-5.0 within 56 m of the sign; y1 9 also
    // caught 16 classroom/library seats on the floor above (y 6.7),
    // where the talk prompt replaced studying.
    ? { x: sign.x, z: sign.z, name: 'MRD Auditorium', r: 58, y0: 1.5, y1: 5.6 }
    : place ? { x: place.x, z: place.z, name: 'MRD Auditorium', r: 58, y0: -2, y1: 4.5 } : null;
  const busy = () => api.missions?.active || api.cricket?.active || api.hoops?.active || api.badminton?.active || api.tabletennis?.active || api.carrom?.active || api.zombie?.active
    || api.lunch?.active || api.academics?.studying || api.academics?.exam || api.dating?.active;
  const rewardsOff = () => api.rewardsOff?.();
  const stats = () => { // saves replace state wholesale; re-attach each use
    if (!state.seminars || typeof state.seminars !== 'object') state.seminars = { attended: 0, best: 0, nextAt: 0 };
    return state.seminars;
  };
  const talkFor = () => TALKS[(+stats().attended || 0) % TALKS.length];
  const subjectOf = talk => SUBJECTS.find(s => s.id === talk.subject);

  let session = null; // {talk, phase:'talk'|'qa', t, attention, notes, noteT, seg, qs, i, score, answered, hudT}

  function atVenue() {
    if (!venue || player.vehicle || player.flying) return false;
    const p = player.pos;
    return Math.hypot(p.x - venue.x, p.z - venue.z) < venue.r && p.y > venue.y0 && p.y < venue.y1;
  }
  /** Seated in the hall: the F prompt becomes the talk board. */
  const near = () => !!player.seat && atVenue();

  function objective() {
    if (!session) return;
    if (session.phase === 'qa') {
      api.setObjective(`<b>SEMINAR Q&amp;A</b> ${esc(session.talk.title)}<br><small>Answer from your notes — attention ${Math.round(session.attention)}%.</small>`);
      return;
    }
    const pct = Math.min(100, Math.round(session.t / TALK_S * 100));
    const warn = session.noteT > 0
      ? `<br><b>Write that down!</b> ${touchMode() ? 'Tap Note' : 'Press F'} — ${session.noteT.toFixed(1)}s`
      : '';
    api.setObjective(`<b>GUEST TALK</b> ${esc(session.talk.title)} ${pct}% · attention ${Math.round(session.attention)}% · notes ${session.notes}/${NOTE_AT.length}${warn}` +
      `<br><small>${touchMode() ? 'Tap Stand' : 'Stand up (E)'} to slip out early — no credit.</small>`);
  }

  function endSession(why, partial = false) {
    if (!session) return;
    const s = session;
    session = null;
    player.stopAct?.();
    api.setObjective(null);
    if (partial && !rewardsOff()) {
      // Sat through the talk but skipped the Q&A: some knowledge stuck.
      const sub = subjectOf(s.talk);
      state.academics ??= { know: {}, exams: 0, bestGrade: null };
      state.academics.know ??= {};
      state.academics.know[sub.id] = Math.min(100, (+state.academics.know[sub.id] || 0) + 4);
      stats().attended = (+stats().attended || 0) + 1;
      stats().nextAt = Date.now() + COOLDOWN_MS;
      save(true);
    }
    if (why) say(why);
  }

  function finish() {
    const s = session;
    const sub = subjectOf(s.talk);
    const knowGain = 6 + Math.round(s.attention / 25); // 6-10
    const xp = 20 + s.score * 10 + s.notes * 5;
    session = null;
    player.stopAct?.();
    api.setObjective(null);
    state.academics ??= { know: {}, exams: 0, bestGrade: null };
    state.academics.know ??= {};
    state.academics.know[sub.id] = Math.min(100, (+state.academics.know[sub.id] || 0) + knowGain);
    const st = stats();
    st.attended = (+st.attended || 0) + 1;
    st.best = Math.max(+st.best || 0, Math.round(s.attention));
    st.nextAt = Date.now() + COOLDOWN_MS;
    save(true);
    api.gainXp(xp, 'guest talk');
    banner('SEMINAR DONE', `${s.talk.title}`,
      `+${knowGain} ${sub.name} knowledge (${Math.round(state.academics.know[sub.id])}%) · Q&A ${s.score}/2 · attention ${Math.round(s.attention)}%`, 4.2);
    sound?.sting?.('mission');
    if (s.score === 2) crowd?.reactNear?.(player.pos.x, player.pos.z, 24, 'cheer', 8);
    api.refreshHud(true);
  }

  function qaPanel() {
    const q = session.qs[session.i];
    openPanel('seminar-qa', `
      <h3>Seminar Q&amp;A</h3>
      <p class="gp-sub">${esc(session.talk.title)} · question ${session.i + 1} of ${session.qs.length} · attention ${Math.round(session.attention)}%</p>
      <p class="gp-note" style="opacity:.9">${esc(q.text)}</p>
      ${q.opts.map((o, i) => `<button data-answer="${i}" ${session.answered ? 'disabled' : ''}><span>${'ABCD'[i]}. ${esc(o)}</span></button>`).join('')}
      ${session.answered ? `<p class="gp-note">${session.lastRight ? '✓ Correct — the speaker nods at you.' : `✗ It was ${'ABCD'[q.a]}.`} ${esc(q.why)}</p>
      <button data-next><span>${session.i + 1 >= session.qs.length ? 'Collect your credit' : 'Next question'}</span></button>` : ''}
      <button data-walkout><span>Slip out</span><small>partial credit</small></button>`);
    document.querySelector('.gp-panel').onclick = e => {
      const b = e.target.closest('button'); if (!b || !session) return;
      if (b.dataset.walkout != null) {
        closePanel(); // onPanelClose grants the partial credit
      } else if (b.dataset.answer != null && !session.answered) {
        session.answered = true;
        session.lastRight = +b.dataset.answer === q.a;
        if (session.lastRight) session.score++;
        sound?.blip?.(session.lastRight ? 'purchase' : 'deny');
        qaPanel();
      } else if (b.dataset.next != null) {
        session.i++; session.answered = false;
        if (session.i >= session.qs.length) { const done = session; session = null; closePanel(); session = done; finish(); }
        else qaPanel();
      }
    };
  }

  // Closing the Q&A panel any way but finishing is slipping out: partial
  // credit, hall rests — never a session object outliving its panel.
  api.onPanelClose?.(kind => {
    if (kind === 'seminar-qa' && session?.phase === 'qa') {
      endSession('You slipped out before the Q&A ended — some of it stuck anyway.', true);
    }
  });

  function start() {
    if (session) return false;
    if (!near()) { say(`Sit in the ${venue?.name ?? 'auditorium'} first — the talk needs an audience`); return false; }
    if (rewardsOff()) { say(player.creative ? 'Creative mode — no seminar credit; turn it off (G) first' : 'Cheats active — no seminar credit while they are on'); return false; }
    if (busy()) { say('Finish what you are doing first — the talk can wait'); return false; }
    const waitMs = (+stats().nextAt || 0) - Date.now();
    if (waitMs > 0) { say(`The hall is resetting — next guest talk in ${Math.ceil(waitMs / 60000)} min`); return false; }
    const talk = talkFor();
    session = { talk, phase: 'talk', t: 0, attention: 100, notes: 0, noteT: 0, noteIdx: 0, seg: -1, qs: [], i: 0, score: 0, answered: false, lastRight: false, hudT: 0 };
    closePanel();
    player.act?.('phone', TALK_S); // head down over the notebook
    dialogue('Guest speaker', talk.lines[0], 5);
    session.seg = 0;
    objective();
    return true;
  }

  function note() {
    if (!session || session.phase !== 'talk') return false;
    if (session.noteT <= 0) { say('Listening… the speaker is building to a point.'); return true; }
    session.noteT = 0;
    session.notes++;
    session.attention = Math.min(100, session.attention + 5);
    player.act?.('phone', Math.max(1, TALK_S - session.t));
    say(`Noted. (${session.notes}/${NOTE_AT.length})`);
    sound?.blip?.('purchase');
    objective();
    return true;
  }

  function open() {
    if (session?.phase === 'qa') { qaPanel(); return true; } // resume, never dead rows
    if (session) { say(touchMode() ? 'The talk is on — tap Note when a point lands' : 'The talk is on — F takes notes when a point lands'); return false; }
    if (!near()) return false;
    if (busy()) { say('Finish what you are doing first — the talk can wait'); return false; }
    const talk = talkFor(), sub = subjectOf(talk), st = stats();
    const waitMs = (+st.nextAt || 0) - Date.now();
    openPanel('seminar', `
      <h3>${esc(venue.name)} — guest talk</h3>
      <p class="gp-sub">talks attended ${+st.attended || 0}${st.best ? ` · best attention ${st.best}%` : ''} · energy ${Math.round(state.energy)}%</p>
      <button data-attend ${waitMs > 0 ? 'disabled' : ''}>
        <span>${esc(talk.title)}<br><small>by ${esc(talk.speaker)} · feeds ${esc(sub.name)} knowledge</small></span>
        <small>${waitMs > 0 ? `in ${Math.ceil(waitMs / 60000)} min` : `${TALK_S}s + Q&A`}</small></button>
      <p class="gp-note">Stay seated for the talk. Three times the speaker lands a point worth writing down — ${touchMode() ? 'tap Note' : 'press F'} inside the window or your attention slips. A two-question Q&amp;A ends it; knowledge and XP scale with how well you listened. Sitting through costs energy — eat first.</p>
      <button data-close><span>Close</span><small>${touchMode() ? '' : 'Esc'}</small></button>`);
    document.querySelector('.gp-panel').onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.close != null) closePanel();
      else if (b.dataset.attend != null) start();
    };
    return true;
  }

  return {
    venue, near, atVenue, open, start, note,
    get active() { return !!session; },
    get state() {
      return session && { phase: session.phase, t: session.t, attention: session.attention,
        notes: session.notes, noteWindow: session.noteT > 0, subject: session.talk.subject,
        i: session.i, score: session.score, answer: session.qs[session.i]?.a ?? null };
    },
    quit() { if (session) endSession(null); },
    update(dt, mode) {
      if (!session || session.phase !== 'talk') return;
      if (mode !== 'play' || api.panelOpen) return; // frozen behind panels, like study/cricket
      if (!player.seat || player.vehicle) { endSession('You slipped out mid-talk — no credit. The speaker pretends not to notice.'); return; }
      if (busy()) { endSession('Something came up — you slipped out of the talk.'); return; }
      if (rewardsOff()) { endSession('Rewards paused — talk credit cancelled.'); return; }
      session.t += dt;
      const seg = Math.min(session.talk.lines.length - 1, Math.floor(session.t / (TALK_S / session.talk.lines.length)));
      if (seg !== session.seg) { session.seg = seg; dialogue('Guest speaker', session.talk.lines[seg], 5); }
      if (session.noteIdx < NOTE_AT.length && session.t >= NOTE_AT[session.noteIdx]) {
        session.noteIdx++;
        session.noteT = NOTE_WINDOW;
        sound?.blip?.('deny');
        objective();
      } else if (session.noteT > 0) {
        session.noteT -= dt;
        if (session.noteT <= 0) {
          session.attention = Math.max(20, session.attention - 25);
          dialogue('Your neighbour', 'You missed that bit. It was the good bit.', 3);
          objective();
        }
      }
      if (!player.creative) {
        state.energy = Math.max(0, state.energy - dt * 0.75); // beat the +0.55/s sitting recovery
        state.hunger = Math.max(0, state.hunger - dt * 0.1);
      }
      session.hudT -= dt;
      if (session.hudT <= 0) { session.hudT = 0.25; objective(); }
      if (state.energy <= 1 && !player.creative) { endSession('Too tired to keep your eyes open — you slipped out. Eat, rest, return.'); return; }
      if (session.t >= TALK_S) {
        const sub = subjectOf(session.talk);
        session.phase = 'qa';
        session.qs = [...sub.qs].sort(() => Math.random() - 0.5).slice(0, 2).map(([text, opts, a, why]) => {
          const order = opts.map((o, i) => [o, i]).sort(() => Math.random() - 0.5);
          return { text, opts: order.map(([o]) => o), a: order.findIndex(([, i]) => i === a), why };
        });
        player.stopAct?.();
        dialogue('Guest speaker', 'Questions? Yes — you, with the notebook.', 3.5);
        objective();
        qaPanel();
      }
    },
  };
}
