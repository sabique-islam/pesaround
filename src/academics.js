import { touchMode } from './touch.js';

// Student life: study sessions and exams (Ivy's god-mode licence, run 32).
// Sit anywhere — a bench, a library table, a classroom desk — and F opens
// the books: pick a subject and study a timed session while distractions
// (a friend texting, canteen plans) try to break your focus; F refocuses.
// Knowledge builds per subject and persists. At 40% you may sit the exam:
// five real questions, graded S/A/B/C/F, a scholarship for passing, and the
// semester moves on (knowledge is spent, so the loop repeats). Studying
// costs energy and hunger, so the canteen economy feeds it. A session owns
// the objective HUD, so it never overlaps a mission, innings or outbreak.

const EXAM_AT = 40;      // knowledge % needed to sit the exam
const SESSION_S = 24;    // one study session, seconds of focus
const SESSION_GAIN = 17; // knowledge points at full focus, before diminishing returns

export const SUBJECTS = [
  { id: 'dsa', code: 'UE22CS201', name: 'Data Structures', qs: [
    ['Binary search on a sorted array of n elements runs in…', ['O(n)', 'O(log n)', 'O(n log n)', 'O(1)'], 1, 'Each comparison halves the search space.'],
    ['Which structure gives last-in, first-out order?', ['Queue', 'Stack', 'Heap', 'Graph'], 1, 'A stack pushes and pops at the same end.'],
    ['Average-case lookup in a good hash table is…', ['O(n)', 'O(log n)', 'O(1)', 'O(n²)'], 2, 'The hash lands you on the bucket directly.'],
    ['Breadth-first search explores using a…', ['Stack', 'Priority queue', 'Queue', 'Set'], 2, 'FIFO order visits level by level.'],
    ['Quicksort’s worst case, with a bad pivot every time, is…', ['O(n log n)', 'O(n)', 'O(n²)', 'O(log n)'], 2, 'Unbalanced partitions degrade it to quadratic.'],
    ['Inserting at the head of a singly linked list is…', ['O(1)', 'O(n)', 'O(log n)', 'O(n log n)'], 0, 'One pointer swing, no traversal.'],
  ] },
  { id: 'dbms', code: 'UE22CS202', name: 'Database Systems', qs: [
    ['A primary key must be…', ['Unique and not null', 'Unique, nulls allowed', 'Sorted', 'Numeric'], 0, 'It identifies every row, so no duplicates and no nulls.'],
    ['Second normal form removes…', ['Transitive dependencies', 'Partial dependencies', 'Multivalued dependencies', 'All redundancy'], 1, '2NF: every non-key attribute depends on the whole key.'],
    ['In ACID, the A stands for…', ['Availability', 'Atomicity', 'Accuracy', 'Aggregation'], 1, 'All of a transaction happens, or none of it.'],
    ['A foreign key in one table references…', ['An index', 'A primary key in another table', 'A view', 'A trigger'], 1, 'It enforces referential integrity between tables.'],
    ['Adding an index generally…', ['Speeds reads, slows writes', 'Speeds everything', 'Slows reads', 'Shrinks the table'], 0, 'Lookups get faster; every write maintains the index too.'],
    ['In SQL, HAVING filters…', ['Rows before grouping', 'Groups after GROUP BY', 'Columns', 'Joins'], 1, 'WHERE filters rows, HAVING filters the groups.'],
  ] },
  { id: 'os', code: 'UE22CS203', name: 'Operating Systems', qs: [
    ['A page fault means the page is…', ['Corrupted', 'Not in main memory', 'Read-only', 'Shared'], 1, 'The OS loads it from disk and restarts the instruction.'],
    ['Round-robin scheduling gives each process…', ['The whole CPU until it blocks', 'A fixed time quantum in turn', 'Priority by size', 'One core each'], 1, 'Equal slices, cycling through the ready queue.'],
    ['Thrashing is when the system spends its time…', ['Compiling', 'Paging instead of executing', 'Idling', 'Context switching only'], 1, 'Too little memory, constant page faults, no progress.'],
    ['A semaphore is used to…', ['Speed up I/O', 'Synchronise access to shared resources', 'Compress memory', 'Schedule disks'], 1, 'Wait/signal guard critical sections.'],
    ['Virtual memory lets a process…', ['Use an address space larger than RAM', 'Skip the CPU', 'Avoid page tables', 'Run without files'], 0, 'Pages live on disk until touched.'],
    ['Deadlock needs mutual exclusion, hold-and-wait, no preemption and…', ['Starvation', 'Circular wait', 'Aging', 'Fragmentation'], 1, 'The fourth Coffman condition.'],
  ] },
  { id: 'cn', code: 'UE22CS204', name: 'Computer Networks', qs: [
    ['TCP guarantees…', ['Fastest delivery', 'Reliable, ordered delivery', 'No congestion', 'Broadcast'], 1, 'ACKs, retransmission and sequencing.'],
    ['DNS normally uses port…', ['80', '443', '53', '25'], 2, 'Port 53, mostly over UDP.'],
    ['Routing between networks happens at the OSI…', ['Data link layer', 'Network layer', 'Transport layer', 'Session layer'], 1, 'IP lives at layer 3.'],
    ['HTTP is best described as…', ['Stateful', 'Stateless', 'Connectionless', 'Encrypted by default'], 1, 'Each request stands alone; cookies add state back.'],
    ['A /24 subnet has how many usable host addresses?', ['256', '255', '254', '128'], 2, '256 minus network and broadcast.'],
    ['ARP resolves…', ['Names to IP addresses', 'IP addresses to MAC addresses', 'Ports to processes', 'Routes to hops'], 1, 'It asks the LAN who owns an IP.'],
  ] },
  { id: 'maths', code: 'UE22MA201', name: 'Engineering Maths', qs: [
    ['The derivative of x³ is…', ['3x²', 'x²', '3x', 'x⁴/4'], 0, 'Power rule: bring the 3 down, drop the power.'],
    ['∫(1/x) dx equals…', ['1/x²', 'ln|x| + C', 'eˣ + C', '−1/x + C'], 1, 'The one power the power rule cannot do.'],
    ['Two fair coins: probability of two heads is…', ['1/2', '1/3', '1/4', '3/4'], 2, 'Half times half.'],
    ['lim (x→0) sin x / x equals…', ['0', '1', '∞', 'Undefined'], 1, 'The classic squeeze-theorem limit.'],
    ['Eigenvalues λ of A satisfy det(A − λI) = …', ['1', '0', 'λ', 'det A'], 1, 'A − λI must be singular.'],
    ['A 3×3 matrix with rank 2 has nullity…', ['0', '1', '2', '3'], 1, 'Rank + nullity = number of columns.'],
  ] },
];

const GRADES = [
  { min: 5, grade: 'S', cash: 1200, xp: 90 },
  { min: 4, grade: 'A', cash: 800, xp: 65 },
  { min: 3, grade: 'B', cash: 450, xp: 40 },
  { min: 2, grade: 'C', cash: 200, xp: 20 },
  { min: 0, grade: 'F', cash: 0, xp: 8 },
];
const GRADE_ORDER = ['F', 'C', 'B', 'A', 'S'];
const DISTRACTIONS = [
  'Your phone buzzes: “canteen? NOW”',
  'A friend waves from the plaza: “one game of cricket?”',
  'Group chat: 47 unread messages about the fest',
  'Someone is frying dosas nearby. The smell…',
  'Your phone buzzes: “bro check this reel”',
];

export function createAcademics(deps) {
  const { api, state, save, say, dialogue, banner, openPanel, closePanel, player, crowd, sound } = deps;
  const esc = api.esc, inr = api.inr;
  if (!state.academics || typeof state.academics !== 'object') state.academics = { know: {}, exams: 0, bestGrade: null };
  const acad = () => { // saves replace state wholesale; re-attach each use
    if (!state.academics || typeof state.academics !== 'object') state.academics = { know: {}, exams: 0, bestGrade: null };
    if (!state.academics.know || typeof state.academics.know !== 'object') state.academics.know = {};
    return state.academics;
  };
  const know = id => Math.max(0, Math.min(100, +acad().know[id] || 0));
  const busy = () => api.missions?.active || api.cricket?.active || api.hoops?.active || api.badminton?.active || api.tabletennis?.active || api.carrom?.active || api.zombie?.active || api.lunch?.active || api.seminar?.active || api.dating?.active;
  // Knowledge is persistent progression convertible to a scholarship, so the
  // rewards gate covers it too (run 34): creative study banked it with no
  // energy cost, and a creative/cheat exam spent it and paid nothing while
  // the banner promised a scholarship.
  const rewardsOff = () => api.rewardsOff?.();
  const refuseRewards = what => { say(player.creative ? `Creative mode — no ${what}; turn it off (G) first` : `Cheats active — no ${what} while they are on`); return false; };

  let session = null; // {sub, t, focus, gained, distractIn, distractT, hudT}
  let exam = null;    // {sub, qs, i, score, answered}
  // Closing the exam panel any way but finishing (x, Esc, F) is walking out:
  // without this the exam object outlived its panel and every study/exam row
  // silently did nothing for the rest of the session (run 33, touch probe).
  api.onPanelClose?.(kind => {
    if (kind === 'exam' && exam) {
      exam = null;
      say('You walked out of the exam — no grade, knowledge kept. Sit it again when ready.');
    }
  });

  function objective() {
    if (!session) return;
    const k = Math.round(know(session.sub.id));
    const pct = Math.min(100, Math.round(session.t / SESSION_S * 100));
    const warn = session.distractT > 0
      ? `<br><b>Distracted!</b> ${esc(session.distractWhat)} — ${touchMode() ? 'tap Refocus' : 'press F to refocus'}`
      : '';
    api.setObjective(`<b>STUDYING ${esc(session.sub.name.toUpperCase())}</b> ${pct}% · knowledge ${k}% · focus ${Math.round(session.focus)}%${warn}` +
      `<br><small>${touchMode() ? 'Tap Stand' : 'Stand up (E)'} to stop early — you keep what you learned.</small>`);
  }

  function endSession(why) {
    if (!session) return;
    const gained = Math.round(session.gained);
    const sub = session.sub;
    session = null;
    player.stopAct?.();
    api.setObjective(null);
    save(true);
    if (why === 'done') {
      api.gainXp(18, 'study session');
      banner('STUDY SESSION DONE', `${sub.name} ${Math.round(know(sub.id))}%`,
        know(sub.id) >= EXAM_AT ? `Exam-ready. Sit it from the study panel (${touchMode() ? 'Study' : 'F'} while seated).` : `+${gained} knowledge. ${EXAM_AT}% unlocks the exam.`, 3.8);
      sound?.sting?.('mission');
    } else if (gained >= 2) {
      say(`${why} — kept +${gained} ${sub.name} knowledge (${Math.round(know(sub.id))}%)`);
    } else say(why);
  }

  function startStudy(id) {
    const sub = SUBJECTS.find(s => s.id === id);
    if (!sub || session || exam) return false;
    if (!player.seat) { say('Sit down first — bench, library table, classroom desk — then study'); return false; }
    if (rewardsOff()) return refuseRewards('studying');
    if (busy()) { say('Finish what you are doing first — the books can wait'); return false; }
    if (know(id) >= 100) { say(`${sub.name} is maxed — sit the exam`); return false; }
    session = { sub, t: 0, focus: 100, gained: 0, distractIn: 5 + Math.random() * 4, distractT: 0, distractWhat: '', hudT: 0 };
    closePanel();
    player.act?.('phone', SESSION_S); // head down over the book for the whole session, not 2 s of it
    dialogue(sub.name, 'Right. One focused session. Phone face-down.', 3);
    objective();
    return true;
  }

  function refocus() {
    if (!session || session.distractT <= 0) return false;
    session.distractT = 0;
    player.act?.('phone', Math.max(1, SESSION_S - session.t)); // head back down
    session.distractIn = 6 + Math.random() * 4;
    session.focus = Math.min(100, session.focus + 6);
    say('Refocused. Back to the book.');
    objective();
    return true;
  }

  function examPanel() {
    const q = exam.qs[exam.i];
    openPanel('exam', `
      <h3>${esc(exam.sub.name)} exam</h3>
      <p class="gp-sub">${esc(exam.sub.code)} · question ${exam.i + 1} of ${exam.qs.length} · score ${exam.score}</p>
      <p class="gp-note" style="opacity:.9">${esc(q.text)}</p>
      ${q.opts.map((o, i) => `<button data-answer="${i}" ${exam.answered ? 'disabled' : ''}><span>${'ABCD'[i]}. ${esc(o)}</span></button>`).join('')}
      ${exam.answered ? `<p class="gp-note">${exam.lastRight ? '✓ Correct.' : `✗ It was ${'ABCD'[q.a]}.`} ${esc(q.why)}</p>
      <button data-next><span>${exam.i + 1 >= exam.qs.length ? 'See result' : 'Next question'}</span></button>` : ''}
      <button data-walkout><span>Walk out of the exam</span><small>no grade</small></button>`);
    document.querySelector('.gp-panel').onclick = e => {
      const b = e.target.closest('button'); if (!b || !exam) return;
      if (b.dataset.walkout != null) {
        exam = null; closePanel();
        say('You walked out of the exam — no grade, knowledge kept. Sit it again when ready.');
      } else if (b.dataset.answer != null && !exam.answered) {
        exam.answered = true;
        exam.lastRight = +b.dataset.answer === q.a;
        if (exam.lastRight) exam.score++;
        sound?.blip?.(exam.lastRight ? 'purchase' : 'deny');
        examPanel();
      } else if (b.dataset.next != null) {
        exam.i++; exam.answered = false;
        if (exam.i >= exam.qs.length) finishExam();
        else examPanel();
      }
    };
  }

  function startExam(id) {
    const sub = SUBJECTS.find(s => s.id === id);
    if (!sub || session || exam) return false;
    if (!player.seat) { say('Sit down to write the exam — a desk, ideally'); return false; }
    if (rewardsOff()) return refuseRewards('exams');
    if (busy()) { say('Finish what you are doing first — the exam hall can wait'); return false; }
    if (know(id) < EXAM_AT) { say(`${sub.name} knowledge ${Math.round(know(id))}% — study to ${EXAM_AT}% before the exam`); return false; }
    const qs = [...sub.qs].sort(() => Math.random() - 0.5).slice(0, 5).map(([text, opts, a, why]) => {
      const order = opts.map((o, i) => [o, i]).sort(() => Math.random() - 0.5);
      return { text, opts: order.map(([o]) => o), a: order.findIndex(([, i]) => i === a), why };
    });
    exam = { sub, qs, i: 0, score: 0, answered: false, lastRight: false };
    dialogue('Invigilator', `${sub.name}. Five questions. No phones. Begin.`, 3.5);
    examPanel();
    return true;
  }

  function finishExam() {
    const { sub, score } = exam;
    exam = null;
    closePanel();
    const g = GRADES.find(x => score >= x.min);
    const a = acad();
    a.exams = (+a.exams || 0) + 1;
    if (!a.bestGrade || GRADE_ORDER.indexOf(g.grade) > GRADE_ORDER.indexOf(a.bestGrade)) a.bestGrade = g.grade;
    // The semester moves on: a pass spends the knowledge, a fail still
    // teaches you what the paper wanted.
    if (!rewardsOff()) a.know[sub.id] = g.grade === 'F' ? Math.max(10, know(sub.id) - 20) : Math.max(15, know(sub.id) - 55);
    save(true);
    if (g.cash) api.earn(g.cash, `${sub.name} scholarship`);
    api.gainXp(g.xp, `${sub.name} exam`);
    banner(g.grade === 'F' ? 'EXAM FAILED' : 'EXAM PASSED', `${sub.name} · grade ${g.grade} (${score}/5)`,
      rewardsOff() ? 'Rewards were paused — no scholarship, knowledge kept. Sit it clean for the payout.' :
      g.grade === 'F' ? 'The paper taught you something. Study and retake.' :
      `${g.cash ? `Scholarship ${inr(g.cash)}. ` : ''}New unit, fresh pages — knowledge reset for the next round.`, 4.5);
    sound?.sting?.(g.grade === 'F' ? 'fail' : 'mission');
    if (g.grade === 'S' || g.grade === 'A') crowd?.reactNear?.(player.pos.x, player.pos.z, 26, 'cheer', 8);
    api.refreshHud(true);
  }

  function rowsHtml() {
    return SUBJECTS.map(s => {
      const k = Math.round(know(s.id));
      const bar = '●'.repeat(Math.round(k / 10)) + '○'.repeat(10 - Math.round(k / 10));
      return `<button data-study="${s.id}" ${player.seat && k < 100 ? '' : 'disabled'}>
          <span>${esc(s.name)}<br><small>${s.code} · ${bar} ${k}%</small></span><small>${player.seat ? 'study' : 'sit to study'}</small></button>
        <button data-exam="${s.id}" ${player.seat && k >= EXAM_AT ? '' : 'disabled'}>
          <span>Sit the ${esc(s.name)} exam</span><small>${k >= EXAM_AT ? '5 questions · scholarship' : `needs ${EXAM_AT}%`}</small></button>`;
    }).join('');
  }

  function open() {
    if (session) { say(touchMode() ? 'Already studying — Refocus when distracted, Stand to stop' : 'Already studying — F refocuses, E stands up'); return false; }
    if (exam) { examPanel(); return true; } // resume, never a panel of dead rows
    if (busy()) { say('Finish what you are doing first — the books can wait'); return false; }
    const a = acad();
    openPanel('study', `
      <h3>Study</h3>
      <p class="gp-sub">exams taken ${+a.exams || 0}${a.bestGrade ? ` · best grade ${a.bestGrade}` : ''} · energy ${Math.round(state.energy)}%</p>
      ${rowsHtml()}
      <p class="gp-note">A session is ${SESSION_S} seconds of focus; distractions will test you (${touchMode() ? 'tap Refocus' : 'F refocuses'}). Studying drains energy and hunger — eat first, topper. At ${EXAM_AT}% knowledge the exam unlocks: pass for a scholarship, and the semester moves on.</p>
      <button data-close><span>Close</span><small>${touchMode() ? '' : 'Esc'}</small></button>`);
    document.querySelector('.gp-panel').onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.close != null) closePanel();
      else if (b.dataset.study) startStudy(b.dataset.study);
      else if (b.dataset.exam) startExam(b.dataset.exam);
    };
    return true;
  }

  return {
    SUBJECTS, EXAM_AT,
    get studying() { return !!session; },
    get session() { return session && { subject: session.sub.id, t: session.t, focus: session.focus, gained: session.gained, distracted: session.distractT > 0 }; },
    get exam() { return exam && { subject: exam.sub.id, i: exam.i, score: exam.score, answer: exam.qs[exam.i]?.a ?? null, answered: exam.answered }; },
    know, open, startStudy, startExam, refocus,
    quit() { if (session) endSession('Session over'); exam = null; },
    update(dt, mode) {
      if (!session) return;
      if (mode !== 'play' || api.panelOpen) return; // frozen behind panels, like cricket
      if (!player.seat || player.vehicle) { endSession('You stood up mid-session'); return; }
      if (busy()) { endSession('Something came up — session cut short'); return; }
      if (rewardsOff()) { endSession('Rewards paused — session cut short'); return; }
      session.t += dt;
      // Distractions: a window to refocus, or focus (and gain rate) drops.
      if (session.distractT > 0) {
        session.distractT -= dt;
        if (session.distractT <= 0) {
          session.focus = Math.max(25, session.focus - 28);
          session.distractIn = 6 + Math.random() * 4;
          dialogue('Distraction wins', 'Ten minutes gone. Focus, come on.', 3);
          objective();
        }
      } else {
        session.distractIn -= dt;
        if (session.distractIn <= 0) {
          session.distractT = 3.2;
          session.distractWhat = DISTRACTIONS[Math.floor(Math.random() * DISTRACTIONS.length)];
          sound?.blip?.('deny');
          objective();
        }
      }
      const id = session.sub.id;
      const gain = dt * (SESSION_GAIN / SESSION_S) * (session.focus / 100) * (1 - know(id) / 135);
      acad().know[id] = Math.min(100, know(id) + gain);
      session.gained += gain;
      if (!player.creative) {
        state.energy = Math.max(0, state.energy - dt * 0.8); // must beat the +0.55/s sitting recovery, or studying gains energy
        state.hunger = Math.max(0, state.hunger - dt * 0.14);
      }
      session.hudT -= dt;
      if (session.hudT <= 0) { session.hudT = 0.25; objective(); }
      if (state.energy <= 1 && !player.creative) { endSession('Too tired to read another line — eat, rest, return'); return; }
      if (session.t >= SESSION_S) endSession('done');
    },
  };
}
