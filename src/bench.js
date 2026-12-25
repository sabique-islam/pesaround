import * as THREE from 'three';
import { roadClearance } from './world/placement.js';

// The Listening Bench (run 112, god mandate) — a campus is not
// its buildings; it is who is quietly having a hard day in it.
// So there is a bench under the library trees, and every day one
// named student is sitting on it with a small real trouble: exam
// dread, homesickness, a crush, a placement, money, belonging.
// You sit. You listen. There are three honest ways to answer —
// kind, practical, funny — and none of them is wrong, because
// being heard is most of the medicine. Tomorrow, word of how it
// went is waiting at the bench. Life, authored at bench height.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dayKeyOf = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const CONFIDENCES = [
  { id: 'aarav-exam', who: 'Aarav Mehta',
    trouble: 'Internals in nine days and my brain keeps buffering at Unit 3. Everyone else looks like they have a system. I have a highlighted PDF and dread.',
    choices: [
      { label: 'Kind — "Dread is not a syllabus. You are allowed to be scared and still pass."',
        reply: 'Aarav exhales like he has been holding that breath since Monday. "Scared and still pass. Okay. Okay, that I can do."',
        tomorrow: 'Aarav left word at the bench: Unit 3 is done, badly and completely, which turns out to be how done works. He is scared and passing.' },
      { label: 'Practical — "One unit a day, past papers on Sunday. I will quiz you at the canteen."',
        reply: 'Aarav writes it on his hand like a contract. "One unit. Past papers. You quizzing me. That is a system. I have a system now."',
        tomorrow: 'Aarav left word at the bench: two units down, hand still inked. The canteen quiz is on. He brought flashcards and unreasonable confidence.' },
      { label: 'Funny — "Unit 3 has seen things. It fears you more than you fear it."',
        reply: 'Aarav laughs loud enough to startle a myna. "Unit 3 fears ME. Putting that on the PDF cover. In pen."',
        tomorrow: 'Aarav left word at the bench: the PDF now says UNIT 3 FEARS ME in pen, and somehow the studying got easier after that.' } ] },
  { id: 'diya-homesick', who: 'Diya Nair',
    trouble: 'Amma sent a parcel and I cried at a packet of mixture. I am fine, I am just... far. Hostel food is not the problem. It is that nobody here knows how I take my coffee.',
    choices: [
      { label: 'Kind — "Far is allowed to hurt. Tell me how you take your coffee."',
        reply: 'Diya tells you — filter, less sugar, steel tumbler if possible — like handing over a small important key. "There. Now somebody here knows."',
        tomorrow: 'Diya left word at the bench: she called home, ate the mixture slowly, and somebody on this campus knows her coffee order now. Far, but less alone in it.' },
      { label: 'Practical — "Sunday call home, parcel shelf in your room, and we find the good filter coffee near the gate."',
        reply: 'Diya nods, already planning. "A ritual. Parcels get a shelf, Sundays get a call, and the gate coffee gets judged properly."',
        tomorrow: 'Diya left word at the bench: parcel shelf built, Sunday call booked, gate coffee judged acceptable. Homesick, with infrastructure.' },
      { label: 'Funny — "Crying at mixture is a recognised hostel sport. You are medalling."',
        reply: 'Diya snorts through the tears. "Gold in mixture-crying. Amma would frame it. She would also send more mixture."',
        tomorrow: 'Diya left word at the bench: Amma sent more mixture, obviously, and the medal ceremony was held over filter coffee, less sugar.' } ] },
  { id: 'kabir-placement', who: 'Kabir Singh',
    trouble: 'Everyone has an internship story except me. I train, I study, and the offers go to people who say "synergy" without flinching. Maybe I am just the sports guy.',
    choices: [
      { label: 'Kind — "You are not just anything. The offers are late, not absent."',
        reply: 'Kabir looks at his hands, athlete hands, steady ones. "Late, not absent. I can train for late."',
        tomorrow: 'Kabir left word at the bench: applied to three more, flinched at zero synergies. Late, not absent — it is on his training notebook now.' },
      { label: 'Practical — "Your discipline is the story. Put the 5 a.m. training on the resume, first line."',
        reply: 'Kabir grins slowly. "Five a.m., four years, no excuses — as a bullet point. That is better than synergy."',
        tomorrow: 'Kabir left word at the bench: resume rewritten, 5 a.m. on the first line. A recruiter asked about it. He did not flinch.' },
      { label: 'Funny — "Say synergy once, loudly, to get it out of your system. Bench rules."',
        reply: 'Kabir stands and bellows "SYNERGY" at the library trees. A crow leaves. He sits down cleansed. "Okay. Now I am employable."',
        tomorrow: 'Kabir left word at the bench: synergy has been said, the crow has forgiven him, and two applications went out with a straight face.' } ] },
  { id: 'ananya-crush', who: 'Ananya Rao',
    trouble: 'There is a person. In the art club. They remember my sketches and I forget how sentences work. I have rehearsed saying hello so many times it has choreography now.',
    choices: [
      { label: 'Kind — "Forgetting sentences near someone kind is not a flaw. It is a tell."',
        reply: 'Ananya covers her face, smiling through her fingers. "A tell. Great. My whole face is a confession booth."',
        tomorrow: 'Ananya left word at the bench: she said hello, sentences mostly intact, and they asked about the new sketch. The tell told, and it was fine.' },
      { label: 'Practical — "Ask about their work first. Artists can always answer that one."',
        reply: 'Ananya nods like it is a heist plan. "Their work. One question. I can carry one question across a room."',
        tomorrow: 'Ananya left word at the bench: one question carried across the room, twenty minutes of talking came back. Choreography retired.' },
      { label: 'Funny — "Perform the hello choreography. If they stay, it is meant to be."',
        reply: 'Ananya does a small seated bow-spin. "If they stay after THAT, we are basically married. Bench logic."',
        tomorrow: 'Ananya left word at the bench: no choreography was needed, which she calls a tragedy, and they stayed anyway.' } ] },
  { id: 'rohan-money', who: 'Rohan Shetty',
    trouble: 'End of the month and my wallet is doing that echo thing. I keep saying yes to every food plan because saying no feels like leaving the group. I am financing friendship in biryani.',
    choices: [
      { label: 'Kind — "Your friends like you, not your wallet. The group survives a no."',
        reply: 'Rohan is quiet a moment. "Financing friendship in biryani. Yeah. That is exactly the stupid, true sentence."',
        tomorrow: 'Rohan left word at the bench: he said no to one plan, yes to a walk instead, and the group survived beautifully. Wallet echoing less.' },
      { label: 'Practical — "Two food plans a week, one you host cheap at the stall. Budget with a social life in it."',
        reply: 'Rohan counts on his fingers. "Two plans, one cheap host. That is not exile, that is scheduling. I can schedule."',
        tomorrow: 'Rohan left word at the bench: hosted bun nippat at the stall like a king, spent a third, laughed the same amount.' },
      { label: 'Funny — "Biryani-based friendship has terrible interest rates. Diversify into walks."',
        reply: 'Rohan laughs. "Diversify into walks. My portfolio is now 40% strolling. The returns are excellent."',
        tomorrow: 'Rohan left word at the bench: portfolio update — walks up, biryani debt down, friends unchanged. Diversification works.' } ] },
  { id: 'priya-club', who: 'Priya Menon',
    trouble: 'I run the club, the fest stall, the juniors\' doubts at midnight — and nobody asks if I am okay, because I am the person who asks. Senior year is just being load-bearing.',
    choices: [
      { label: 'Kind — "Then let me ask properly: Priya, are you okay?"',
        reply: 'Priya blinks, and the load-bearing smile wobbles. "Nobody... okay. Not entirely. Thank you for asking like you meant it."',
        tomorrow: 'Priya left word at the bench: she told the club she needs one evening a week that is hers. They said obviously. Load shared, slightly.' },
      { label: 'Practical — "Delegate the stall, office hours for doubts, one evening off. Load-bearing walls get supports."',
        reply: 'Priya is already drafting the message. "Office hours. Supports. You speak fluent senior, apparently."',
        tomorrow: 'Priya left word at the bench: stall delegated, doubts have office hours, and her evening off involved doing gloriously nothing.' },
      { label: 'Funny — "Load-bearing senior seeks one (1) nap and a junior who reads the group chat."',
        reply: 'Priya laughs for real this time. "One nap, one literate junior. Modest dreams. I will put it in the club bio."',
        tomorrow: 'Priya left word at the bench: nap achieved, a junior read the group chat, civilisation held.' } ] },
  { id: 'arjun-belonging', who: 'Arjun Patel',
    trouble: 'First year, and everyone seems to have found their people already. I eat fast and leave. Maybe I am just... background. A guy in other people\'s campus photos.',
    choices: [
      { label: 'Kind — "Background people are just foreground people nobody has sat with yet. Sit."',
        reply: 'Arjun sits back down slowly. "Foreground. Huh. Nobody has called me that. I will take it."',
        tomorrow: 'Arjun left word at the bench: he ate slowly today, and a classmate sat down uninvited, which is how people happen.' },
      { label: 'Practical — "One club, one regular stall, same faces weekly. Belonging is mostly repetition."',
        reply: 'Arjun nods. "Repetition. Same stall, same faces, until I am a regular instead of a rumour."',
        tomorrow: 'Arjun left word at the bench: the stall uncle knows his order now. Regular status: achieved. Belonging loading.' },
      { label: 'Funny — "Background guy in photos is a genre. We are promoting you to recurring character."',
        reply: 'Arjun grins. "Recurring character. Lines and everything? I want a catchphrase by second year."',
        tomorrow: 'Arjun left word at the bench: recurring character update — he has a lunch table now, and the catchphrase is in development.' } ] },
  { id: 'sneha-friendship', who: 'Sneha Kulkarni',
    trouble: 'My best friend and I had a stupid fight about a borrowed charger, which means it is not about the charger. Three days of silence. I keep typing and deleting.',
    choices: [
      { label: 'Kind — "Three days of typing and deleting means you both miss each other. Send the honest one."',
        reply: 'Sneha looks at her phone like it might bite. "The honest one. Not the clever one. Okay. Okay, sending."',
        tomorrow: 'Sneha left word at the bench: the honest message got an honest reply in four minutes. The charger was returned with a chocolate taped to it.' },
      { label: 'Practical — "Short message, no score-keeping, chai invitation attached. Fights end better with a place to go."',
        reply: 'Sneha types, deletes once, types again. "Chai. Tomorrow. No score. Sent. Oh no. Sent."',
        tomorrow: 'Sneha left word at the bench: chai happened, the real thing got said between sips, silence officially over.' },
      { label: 'Funny — "Return the charger gift-wrapped. Absurdity is a recognised peace treaty."',
        reply: 'Sneha is already smiling. "Gift-wrapped charger, ribbon and all. If she laughs, we are fine. She will laugh."',
        tomorrow: 'Sneha left word at the bench: she laughed. Treaty ratified, ribbon kept as evidence.' } ] },
];
const byId = id => CONFIDENCES.find(c => c.id === id) ?? null;
const choiceOf = v => Number.isInteger(v) && v >= 0 && v <= 2 ? v : -1;

export function sanitizeBench(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
  const id = v => byId(v) ? v : '';
  return { listened: clamp(Math.floor(+r.listened || 0), 0, 99999),
    lastDay: day(r.lastDay), pending: id(r.pending),
    pendingChoice: id(r.pending) ? choiceOf(r.pendingChoice) : -1,
    pendingDay: day(r.pendingDay), follow: id(r.follow),
    followChoice: id(r.follow) ? choiceOf(r.followChoice) : -1,
    followDay: day(r.followDay), seenFollow: day(r.seenFollow) };
}

export function createBench(deps) {
  const { scene, world, spatial, player, api, state, save, say, crowd,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const rr = api.campus === 'rr';
  const todayKey = () => today?.() ?? dayKeyOf();
  const S = () => {
    const st = (state.bench ??= sanitizeBench(null));
    const t = todayKey();
    for (const k of ['lastDay', 'pendingDay', 'followDay'])
      if (st[k] > t) st[k] = t;
    // A seenFollow from the future (clock moved back) must not eat
    // the greeting: un-see it, the word waits to be heard (run 113).
    if (st.seenFollow > t) st.seenFollow = '';
    // Yesterday's listening becomes today's word at the bench.
    if (st.pending && st.pendingDay && st.pendingDay < t) {
      st.follow = st.pending; st.followChoice = st.pendingChoice;
      st.followDay = t; st.pending = ''; st.pendingChoice = -1; st.pendingDay = '';
    }
    return st;
  };
  const hour = () => getHour?.() ?? 11;
  const openHours = () => hour() >= 7 && hour() < 22;
  const busyWorld = () => api.zombie?.active || api.missions?.active ||
    api.lunch?.active || api.dating?.active || api.cricket?.active || api.hoops?.active ||
    api.badminton?.active || api.tabletennis?.active || api.carrom?.active ||
    api.seminar?.active || api.academics?.studying || api.academics?.exam ||
    api.adda?.active || api.washroom?.active || api.kite?.active;
  const busy = () => api.panelOpen || busyWorld();
  const spent = () => S().lastDay === todayKey();
  const todayConfidence = () => {
    const [y, m, d] = todayKey().split('-').map(Number);
    const n = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
    return CONFIDENCES[((n % CONFIDENCES.length) + CONFIDENCES.length) % CONFIDENCES.length];
  };
  const followText = () => {
    const s = S(), c = byId(s.follow);
    return c && s.followChoice >= 0 ? c.choices[s.followChoice].tomorrow : '';
  };
  const followUnseen = () => {
    const s = S();
    return !!followText() && s.seenFollow < (s.followDay || todayKey());
  };

  function clearSpot(cx, cz, rim = 2.2) {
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

  const home = (rr ? place('PES Lawn') : place('PESU Library')) ??
    place('PES Lawn') ?? place('Plaza');
  const spot = home && clearSpot(home.x + (rr ? -18 : -14), home.z + (rr ? -10 : 12));
  const at = spot ? { ...spot, name: 'The Listening Bench' } : null;

  let group = null;
  if (at) {
    group = new THREE.Group(); group.name = 'listening-bench';
    const wood = new THREE.MeshLambertMaterial({ color: '#8a6a44' });
    const iron = new THREE.MeshLambertMaterial({ color: '#33404d' });
    const box = (w, h, d, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true; m.receiveShadow = true; group.add(m); return m;
    };
    for (let i = 0; i < 3; i++) box(1.9, 0.05, 0.13, wood, 0, 0.46, -0.16 + i * 0.16);
    for (let i = 0; i < 2; i++) {
      const b = box(1.9, 0.13, 0.04, wood, 0, 0.72 + i * 0.24, -0.3 - i * 0.05);
      b.rotation.x = -0.18;
    }
    for (const lx of [-0.85, 0.85]) {
      box(0.07, 0.46, 0.5, iron, lx, 0.23, 0);
      box(0.07, 0.55, 0.07, iron, lx, 0.72, -0.32);
    }
    // A cushion kept for whoever sits, a book left mid-chapter, and
    // two chai cups: somebody is expected here. Somebody always is.
    box(0.55, 0.09, 0.42, new THREE.MeshLambertMaterial({ color: '#7a4a6e' }), -0.55, 0.53, 0);
    const book = box(0.3, 0.04, 0.22, new THREE.MeshLambertMaterial({ color: '#c94f2e' }), 0.62, 0.51, 0.02);
    book.rotation.y = 0.4;
    for (const cx of [0.25, 0.42]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, 0.09, 8),
        new THREE.MeshLambertMaterial({ color: '#e8ddc9' }));
      cup.position.set(cx, 0.53, -0.08); group.add(cup);
    }
    // The little sign on its post: SIT. LISTEN. (words in the panel)
    box(0.06, 1.15, 0.06, wood, 1.35, 0.57, 0.35);
    box(0.62, 0.3, 0.04, new THREE.MeshLambertMaterial({ color: '#f2ead8' }), 1.35, 1.2, 0.35);
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
    spatial.addSolid?.([at.x - 0.6, at.z, 0.55], at.y - 0.2, at.y + 1.0);
    spatial.addSolid?.([at.x + 0.6, at.z, 0.55], at.y - 0.2, at.y + 1.0);
    spatial.addSolid?.([at.x + 1.35, at.z + 0.35, 0.22], at.y - 0.2, at.y + 1.4);
  }
  S();

  let cd = 0, seenDay = '', refuseCd = 0, panelDay = '';
  let seenState = state.bench;
  function syncTimeline() {
    if (state.bench === seenState) return false;
    seenState = state.bench;
    cd = 0; seenDay = ''; refuseCd = 0; panelDay = '';
    S();
    if (api.panelKind === 'bench') closePanel();
    return true;
  }
  const bn = { at, todayConfidence, get cd() { return cd; }, set cd(v) { cd = v; } };

  function nearest() {
    if (!at || cd > 0 || !openHours() || busy() || spent() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.2 && Math.abs(at.y - player.pos.y) < 3)) return null;
    // Arm's-length residents closer than the bench win F (run 113):
    // a squirrel at your feet, the cow, a dog, a student beside you
    // must not lose the key to a bench 4 m off. Prompt/label call
    // nearest() too, so they inherit the yield.
    const closer = [api.critters?.nearest?.()?.d, api.street?.nearest?.()?.d,
      api.animals?.nearest?.()?.d, api.social?.nearestStudent?.()?.dist,
      api.tale?.nearest?.()?.d]; // closer Story Hour wins F (run 117)
    if (closer.some(cd2 => cd2 != null && cd2 < d)) return null;
    return { d, kind: 'bench' };
  }

  const wirePanel = () => {
    const panel = globalThis.document?.querySelector?.('.gp-panel');
    if (panel) panel.onclick = e => { const a = e.target.closest('button')?.dataset.act; if (a) act(a); };
  };

  function open() {
    syncTimeline();
    const c = todayConfidence();
    panelDay = todayKey();
    const follow = followUnseen() ? followText() : '';
    if (follow) { S().seenFollow = todayKey(); save(); }
    openPanel('bench', `
      <h3>The Listening Bench</h3>
      <p class="gp-sub">SIT. LISTEN. · one person a day · being heard is most of the medicine</p>
      ${follow ? `<p class="gp-note">${follow}</p>` : ''}
      <p class="gp-note"><b>${c.who}</b> is sitting with something today. "${c.trouble}"</p>
      ${c.choices.map((ch, i) =>
        `<button data-act="lb-${i}"><span>${ch.label}</span><small>${i + 1}</small></button>`).join('')}
      <button data-act="lb-leave-panel"><span>Sit a while, say nothing yet</span><small>Esc</small></button>`);
    wirePanel();
    return true;
  }

  function worldMovedOn() {
    const far = !at || Math.hypot(at.x - player.pos.x, at.z - player.pos.z) > 6 ||
      Math.abs(at.y - player.pos.y) > 3.5;
    return busyWorld() || far || !openHours() ||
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
    if (api.panelKind !== 'bench') return false;
    const s = S(), t = todayKey();
    if (a === 'lb-leave-panel') { cd = 6; closePanel(); return true; }
    const pick = /^lb-([0-2])$/.exec(a);
    if (!pick) return false;
    if (panelDay && panelDay !== t) {
      say('Midnight emptied the bench — a new person, a new day. Come and sit properly.');
      cd = 6; closePanel(); return true;
    }
    if (s.lastDay === t) {
      refuseSay('You have listened today. One person a day — tomorrow the bench will hold somebody new.');
      return true;
    }
    if (worldMovedOn()) {
      say('The moment moved on — the bench will still be here, and so will they.');
      cd = 6; closePanel(); return true;
    }
    const c = todayConfidence(), ch = c.choices[+pick[1]];
    if (api.rewardsOff?.()) {
      // One kind answer per sitting: the reply lands and the panel
      // closes, so the other answers cannot be cycled (run 113).
      say(`${ch.reply} (Rewards paused — listened kindly, nothing marked.)`);
      cd = 6; closePanel(); return true;
    }
    const beside = museBeside();
    s.listened++; s.lastDay = t;
    s.pending = c.id; s.pendingChoice = +pick[1]; s.pendingDay = t;
    const person = crowd?.cast?.find(p => p.name === c.who);
    if (person) api.social?.befriend?.(person, 3);
    api.gainXp(6, 'the listening bench');
    if (beside) api.muse?.hearBench?.();
    say(beside
      ? `${ch.reply} Muse, on the bench's other end, says nothing at all — which from her is applause.`
      : ch.reply);
    sound?.blip?.('ok');
    cd = 6; save(); closePanel(); return true;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (api.panelKind !== 'bench') return;
    const n = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
    if (n >= 0) act('lb-' + n);
  });

  api.onPanelClose?.(kind => { if (kind === 'bench') cd = Math.max(cd, 6); });

  function diaryHtml() {
    syncTimeline();
    const s = S(), c = todayConfidence();
    // The diary must not spoil the waiting word before the bench
    // greeting delivers it, nor claim somebody sits there after
    // today's listening or at night (run 113).
    const follow = followUnseen()
      ? `${byId(s.follow)?.who ?? 'Somebody'} left word waiting at the bench for you.`
      : followText() ? `Latest word: ${followText()}` : '';
    const today = spent()
      ? `${c.who} was heard today. Tomorrow the bench holds somebody new.`
      : !openHours()
        ? `The bench rests till morning — from seven, somebody will be sitting with something.`
        : `Today ${c.who} is on the bench. Sit down. Being heard is most of the medicine.`;
    return `<p class="gp-note"><b>The Listening Bench</b> — under the ${rr ? 'lawn' : 'library'} trees, SIT. LISTEN. One named student a day sits with a small real trouble; three honest answers, none wrong. ${s.listened
      ? `You have listened ${s.listened} time${s.listened === 1 ? '' : 's'}. ${follow} ${today}`
      : `${follow ? `${follow} ` : ''}${today}`}</p>`;
  }

  return Object.assign(bn, {
    nearest, act, diaryHtml,
    promptText() {
      if (followUnseen()) return `The Listening Bench — ${byId(S().follow)?.who ?? 'somebody'} left word for you`;
      return `The Listening Bench — ${todayConfidence().who} is sitting with something today`;
    },
    interact() { if (!nearest()) return false;
      seenDay = todayKey(); return open(); },
    update(dt, mode) {
      syncTimeline();
      cd = Math.max(0, cd - dt);
      refuseCd = Math.max(0, refuseCd - dt);
      const s = S();
      if (!at || !group) return;
      const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
      group.visible = d < 180;
      if (mode !== 'play' || busy() || dialogueBusy?.()) return;
      // Word from yesterday, whenever you first come back to hear it.
      if (followUnseen() && d < 16 && Math.abs(at.y - player.pos.y) < 4 &&
          !player.vehicle && !player.seat && !player.swimming && !player.flying) {
        s.seenFollow = todayKey(); seenDay = todayKey(); save();
        say(followText());
        return;
      }
      if (openHours() && d < 18 && d > 7.5 &&
          Math.abs(at.y - player.pos.y) < 4 &&
          seenDay !== todayKey() && !player.vehicle && !player.seat &&
          !player.swimming && !player.flying && !spent()) {
        seenDay = todayKey();
        say(`At the Listening Bench under the ${rr ? 'lawn' : 'library'} trees, ${todayConfidence().who} is sitting with something today. The cushion beside them is free.`);
      }
    },
  });
}
