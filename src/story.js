import { roadClearance } from './world/placement.js';

// Student story arcs (run 65, god mandate): the cast have lives that unfold
// whether or not you are watching — a rivalry softening into respect, a
// crush conducted entirely through library seats, a senior teaching a junior
// the campus, a fest banner, a placement, a secret recipe. Six authored
// arcs, four chapters each. A chapter stages as a real scene: the pair walk
// to a real place, talk where you can hear them, and at the turn of the
// scene you may step in — back one of them, back the other, or say the kind
// true thing that bridges them. Your choices warm (or cool) the arc, and
// the finale reads differently for it. Progress, warmth and seasons persist;
// finish an arc and next season it begins again, a little older. Word
// travels: afterwards somebody near you will have heard about it.
//
// Nobody is stolen: a cast member who is engaged, following, queued, seated,
// mid-gathering/lunch/date/sport or turned is never summoned, and scene
// members (p.story) are refused by every other recruiter while it plays.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0); };

// lines: [speaker 0=a / 1=b, text] x4. out: [backed a, backed b, bridged].
export const ARCS = [
  { id: 'rivalry', title: 'The Rivalry', a: 'Kabir Singh', b: 'Aditya Verma', place: ['PES Cricket Ground', 'PES University Cricket Ground'],
    blurb: 'Two athletes, one opening slot, and a season of pretending not to care.',
    chapters: [
      { title: 'Nets', lines: [[0, 'Your cover drive has a tell. You lean before it.'], [1, 'And your bouncer lands in the next postcode. We are even.'], [0, 'Coach picks one opener. One.'], [1, 'Then may the better liar win. I mean player.']],
        out: ['Kabir grins like you handed him a bat. Aditya files it away.', 'Aditya nods once, sharp. Kabir pretends not to mind. He minds.', 'Both of them laugh before they can stop themselves. The rivalry cracks, just a hair.'] },
      { title: 'The dropped catch', lines: [[1, 'I dropped it. In front of everyone. Say it, go on.'], [0, '...It was a hard chance.'], [1, 'You? Defending me?'], [0, 'Do not make it a thing. I drop the next one, you cover. Deal?']],
        out: ['Kabir looks away, pleased and embarrassed in equal measure.', 'Aditya exhales. Somebody finally said the true thing out loud.', 'A deal is struck, handshake and all. The outfield approves.'] },
      { title: 'Selection eve', lines: [[0, 'If you get it, I will clap. Once. Slowly.'], [1, 'If you get it, I am bowling at you in nets forever.'], [0, 'Deal. And whoever loses brings buns.'], [1, 'First-bun rules. Shared, never alone. Even in defeat.']],
        out: ['Kabir stands a little taller. So does Aditya, watching him.', 'Aditya smiles into his gloves. Kabir notices, and lets him.', 'Buns are promised either way. That is not rivalry any more, whatever they call it.'] },
      { title: 'Opening together', lines: [[1, 'Coach picked... both of us. Opening pair.'], [0, 'You take strike. Your tell is smaller now.'], [1, 'And your bouncer lands in this postcode. Mostly.'], [0, 'Walk out with me, then. Let us ruin some bowlers.']],
        out: ['Kabir leads them out, bat raised to nobody in particular.', 'Aditya takes strike, calm as a held breath.', 'They walk out shoulder to shoulder. The whole ground can see what they cannot say.'] },
    ],
    endings: { warm: 'Rivals, then a pair. The scorebook will just say they opened together; everyone who watched knows better.',
      ok: 'They open together, still needling, still standing up for each other when it counts.',
      cool: 'They open together because coach said so. The respect is there, buried under pride, waiting.' } },
  { id: 'library', title: 'The Library Seats', a: 'Aarav Mehta', b: 'Diya Nair', place: ['Plaza', 'PES Lawn'],
    blurb: 'A crush conducted entirely through seat-saving, shared chargers and unit three.',
    chapters: [
      { title: 'The saved seat', lines: [[0, 'I kept the corner seat. For... whoever. You, apparently.'], [1, 'You kept it with your bag and a sticky note saying "reserved-ish".'], [0, 'It worked, did it not?'], [1, 'It did. Unit three. Teach me the proof again, slowly.']],
        out: ['Aarav turns the colour of the terracotta. Diya hides a smile in her notes.', 'Diya sits, pleased. Aarav immediately forgets every proof he knows.', 'The sticky note gets kept, not thrown. That means something and they both know it.'] },
      { title: 'Charger diplomacy', lines: [[1, 'My laptop is at four percent and my dignity is not far behind.'], [0, 'Take mine. I have memorised the slides. I have not. Take it anyway.'], [1, 'You always do this.'], [0, 'Do what? ...Oh. That.']],
        out: ['Aarav shrugs like it is nothing. It is not nothing.', 'Diya plugs in, and stays an hour past her plan.', 'Four percent, one charger, two people pretending this is about laptops.'] },
      { title: 'The topper asks for help', lines: [[1, 'Everyone thinks I have it handled. I do not, today.'], [0, 'Then today I am the topper. Sit. We go slow.'], [1, 'You are not scared of my bad days.'], [0, 'I have seen your handwriting. Nothing scares me now.']],
        out: ['Aarav teaches like the exam is his. In a way, it is.', 'Diya breathes out for the first time all week.', 'She laughs, properly, in the library. The librarian pretends not to hear.'] },
      { title: 'After the exam', lines: [[0, 'Done. Whatever happens, done.'], [1, 'Walk with me? Not to the hostel. Just... walk.'], [0, 'I kept a seat for you all semester.'], [1, 'I know. That is why I am asking.']],
        out: ['Aarav falls into step like he has been practising. He has.', 'Diya takes the long way home, on purpose, with company.', 'Two seats, one semester, and finally a walk that is not about unit three.'] },
    ],
    endings: { warm: 'The corner seat is theirs now, officially, sticky note and all. Campus romance, library grade.',
      ok: 'They walk often now. The seat-saving continues, less deniable every week.',
      cool: 'The seat stays saved. Some stories take another semester, and that is allowed.' } },
  { id: 'senior', title: 'The Senior and the Junior', a: 'Priya Menon', b: 'Arjun Patel', place: ['Plaza', 'PES Lawn'],
    blurb: 'Final year meets first year: placements, homesickness, and the handing down of the campus.',
    chapters: [
      { title: 'Lost, obviously', lines: [[1, 'I have walked past this plaza three times. It moves. I swear it moves.'], [0, 'First week? The plaza does that. Come, I will draw you the real map.'], [1, 'The real map?'], [0, 'Shortcuts, chai, and which staircase lies to you. The important cartography.']],
        out: ['Priya draws the map from memory, senior-style, on a napkin.', 'Arjun folds the napkin like a certificate. It kind of is.', 'A napkin map changes hands. The campus gets smaller and kinder at once.'] },
      { title: 'Homesick hour', lines: [[1, 'Mess food is fine. It is just not... home.'], [0, 'First year, October, I cried over dal. You are on schedule.'], [1, 'Does it get easier?'], [0, 'It gets yours. That is better than easier.']],
        out: ['Priya says it like a promise she intends to keep.', 'Arjun nods, steadier. Somebody has been here before him.', 'Dal, distance, and a senior who remembers. The homesickness loosens its grip.'] },
      { title: 'The interview', lines: [[0, 'Final round tomorrow. I have revised everything except how to breathe.'], [1, 'You taught me the real map. Breathe at the plaza. It worked for me.'], [0, 'Using my own lines on me. Rude. Effective, but rude.'], [1, 'Go get it. Then treat is on you, that is the law.']],
        out: ['Priya laughs, nerves and all, and goes to prepare like a senior.', 'Arjun delivers the line perfectly. The student is learning.', 'The map works both ways. That is the whole point of handing it down.'] },
      { title: 'Handing down', lines: [[0, 'I got it. The offer. I actually got it.'], [1, 'TREAT. Law. I did not make it, I enforce it.'], [0, 'Next year you draw the napkin map for some lost first-year.'], [1, 'With the lying staircase marked. Obviously.']],
        out: ['Priya pays the treat like a queen. The plaza applauds.', 'Arjun is already practising his senior voice. It needs work.', 'An offer, a treat, a napkin map promised forward. The campus renews itself.'] },
    ],
    endings: { warm: 'Priya leaves with an offer and a junior who will draw napkin maps. That is a legacy, campus-sized.',
      ok: 'Offer in hand, treat paid, map handed down. Final year, done properly.',
      cool: 'The offer lands anyway. Some goodbyes are quieter than they should be.' } },
  { id: 'banner', title: 'The Banner', a: 'Ananya Rao', b: 'Sneha Kulkarni', place: ['Plaza', 'PES Lawn'],
    blurb: 'Fest prep: one artist, one clubber, forty feet of cloth and a deadline with teeth.',
    chapters: [
      { title: 'Forty feet of cloth', lines: [[0, 'The banner is forty feet. My sketch is four inches. Maths has betrayed me.'], [1, 'I have volunteers, snacks and zero fear. We scale it.'], [0, 'You cannot just confidence your way through typography.'], [1, 'Watch me. Also I brought the good brushes.']],
        out: ['Ananya unrolls the cloth like a general. The plaza becomes a studio.', 'Sneha summons volunteers by sheer volume. It works.', 'Brushes, snacks, forty feet of cloth. The fest has officially begun.'] },
      { title: 'The lettering war', lines: [[1, 'The S looks drunk.'], [0, 'The S has character.'], [1, 'The S has a problem and we are its intervention.'], [0, '...Fine. We redo the S. But the R stays. The R is art.']],
        out: ['Ananya defends the R to the death. The R survives.', 'Sneha wins the S. The banner is better for the war.', 'One letter falls, one letter stands. Collaboration, fest edition.'] },
      { title: 'Rain check', lines: [[0, 'Clouds. If it rains on wet paint I will simply lie down here.'], [1, 'Tarpaulin, two seniors, and my entire personality. Move, move!'], [0, 'You planned for rain?'], [1, 'I plan for drama. Rain is just drama with water.']],
        out: ['Ananya paints through the panic, tarpaulin overhead, unstoppable.', 'Sneha conducts the rescue like an orchestra. Nobody gets wet. Much.', 'The banner survives the sky. The crew survives on adrenaline and buns.'] },
      { title: 'Unveiling', lines: [[1, 'There it is. Forty feet of us.'], [0, 'The S is sober. The R is art. We did that.'], [1, 'Next fest, bigger banner.'], [0, 'Next fest, you are painting the S yourself.']],
        out: ['Ananya signs the corner, tiny, where only the crew will know.', 'Sneha takes the photo everyone will keep. The banner glows.', 'Forty feet of cloth, two friends, one fest that will remember them.'] },
    ],
    endings: { warm: 'The banner hangs all fest, and so does the friendship — bigger, brighter, signed in the corner.',
      ok: 'Banner up, fest saved, S sober. They will do it again next year, louder.',
      cool: 'The banner hangs. The paint dried; some of the warmth took longer.' } },
  { id: 'recipe', title: 'The Secret Recipe', a: 'Rohan Shetty', b: 'Meera Joshi', place: ['Plaza', 'PES Lawn'],
    blurb: 'Two foodies, one legendary canteen dish, and a recipe that must not fall into the wrong hands.',
    chapters: [
      { title: 'The taste', lines: [[0, 'That is not the usual masala. There is something... smoky.'], [1, 'You taste it too? I thought I was imagining it.'], [0, 'We have to know. For science.'], [1, 'For science. And lunch. Mostly lunch.']],
        out: ['Rohan takes notes like a detective. A delicious detective.', 'Meera is already planning the stakeout. Of a canteen.', 'Science has a new branch: canteen forensics. They are its founders.'] },
      { title: 'The stakeout', lines: [[1, 'He adds it at the end. From the small steel dabba.'], [0, 'The dabba has no label. This is a conspiracy.'], [1, 'Or a grandmother. Grandmothers are the original conspiracy.'], [0, 'We ask. Politely. With respect and empty plates.']],
        out: ['Rohan rehearses the asking. It involves bowing. Meera edits.', 'Meera knows: you do not interrogate a cook, you honour one.', 'Empty plates, full respect. The approach is planned like a heist of kindness.'] },
      { title: 'The uncle decides', lines: [[0, 'He said: "Eat here four years, then ask."'], [1, 'Four years! We have two left.'], [0, 'Then we eat here. Every week. It is a hardship I accept.'], [1, 'For science. And lunch.']],
        out: ['Rohan commits to the weekly hardship with a straight face. Barely.', 'Meera marks the calendar. Research has a schedule now.', 'A four-year recipe, a two-year deadline, and weekly lunches. Perfect odds.'] },
      { title: 'The dabba opens', lines: [[1, 'He called us over. He opened the dabba.'], [0, 'Smoked... I knew it. I KNEW it.'], [1, 'He said we earned it. Eating here, asking properly.'], [0, 'We guard it with our lives. And our lunches.']],
        out: ['Rohan writes nothing down. Some recipes live in people, not paper.', 'Meera tastes, nods, and understands everything at once.', 'The dabba closes. The secret passes to two worthy guardians, fed and faithful.'] },
    ],
    endings: { warm: 'Guardians of the dabba, weekly regulars, keepers of the smoky secret. The canteen chose well.',
      ok: 'The secret is theirs to guard. Lunch will never be just lunch again.',
      cool: 'They know the secret now. Knowing and deserving are cousins, not twins.' } },
  { id: 'code', title: 'The Night the Code Worked', a: 'Ishita Sharma', b: 'Vikram Reddy', place: ['Plaza', 'PES Lawn'],
    blurb: 'A hackathon team of two: one coder, one senior who has seen every 3 a.m. bug before.',
    chapters: [
      { title: 'Team of two', lines: [[0, 'Everyone formed teams of four. We are two and a dream.'], [1, 'Two and a dream beat four and a group chat. What are we building?'], [0, 'Something that helps first-years not get lost.'], [1, 'The real map, but an app. I know a napkin that would approve.']],
        out: ['Ishita opens the repo like a door. It is on.', 'Vikram has seen hackathons. He knows two is enough.', 'A team of two and a dream. The dream has a repo now.'] },
      { title: '3 a.m. bug', lines: [[0, 'It worked at 2:59. It is 3:00 and it has chosen violence.'], [1, 'Read the error out loud. Slowly. The bug hates that.'], [0, '...It is a missing bracket. I have been betrayed by punctuation.'], [1, 'Every senior has that scar. Welcome to the club.']],
        out: ['Ishita fixes it in one keystroke and stares at the screen, betrayed and free.', 'Vikram nods like a man greeting an old enemy. Bracket, we meet again.', 'One bracket, found at 3 a.m. The demo lives. So do they, barely.'] },
      { title: 'The demo', lines: [[1, 'Judges in five. You present.'], [0, 'Me? You are the senior.'], [1, 'You built the heart of it. Seniors know when to hand over the mic.'], [0, '...Okay. Watch me not get lost.']],
        out: ['Ishita presents like the map itself: clear, kind, impossible to get lost in.', 'Vikram watches from the side, proud in the senior way — quietly, completely.', 'The mic changes hands. That is mentorship, and it demos beautifully.'] },
      { title: 'Shortlisted', lines: [[0, 'Shortlisted. TWO PEOPLE. Shortlisted.'], [1, 'Told you. Four and a group chat never stood a chance.'], [0, 'Next hackathon, same team?'], [1, 'Same team. You bring the dream, I bring the bracket scars.']],
        out: ['Ishita screenshots the shortlist three times. For science.', 'Vikram allows himself one grin. It is enormous.', 'Two people, one dream, shortlisted. The night the code worked becomes campus lore.'] },
    ],
    endings: { warm: 'Shortlisted, same team next time, dream intact. Some partnerships just compile.',
      ok: 'Shortlisted as two. The bracket scar is a badge now.',
      cool: 'Shortlisted anyway. Talent carried what warmth did not, this time.' } },
];

export function createStory(deps) {
  const { world, spatial, player, crowd, api, state, save, say, dialogue, banner, place, sound, getHour, openPanel, closePanel } = deps;
  const esc = api.esc;
  const S = () => (state.story ??= { arcs: {}, witnessed: 0, finales: 0 });
  const prog = id => (S().arcs[id] ??= { chapter: 0, warmth: 0, season: 1, lastChoice: '' });
  const hour = () => getHour?.() ?? 12;
  const inWindow = () => hour() >= 8 && hour() < 21.5;
  // Featured arc rotates by day; others can still stage if you are near them.
  const dayN = () => Math.floor(Date.now() / 86400000);
  const featured = () => ARCS[dayN() % ARCS.length];
  let forced = null; // probe staging
  const cooldown = new Map(); // arcId -> seconds left before next chapter stages
  let scene = null; // {arc, chapter, a, b, phase: summon|lines|choice, lineIdx, lineT, x, z}
  let gossip = null, gossipT = 0, scanT = 0, globalCd = 0; // scenes do not queue back-to-back

  const playerBusy = () => api.panelOpen || player.vehicle || player.flying || player.seat ||
    api.missions?.active || api.zombie?.active || api.cricket?.active || api.hoops?.active ||
    api.badminton?.active || api.tabletennis?.active || api.carrom?.active || api.kite?.active ||
    api.seminar?.active || api.washroom?.active || api.lunch?.active || api.dating?.active ||
    api.academics?.studying || api.academics?.exam;
  const personBusy = p => !p || p.down || p.zombie || p.engaged || p.queue || p.poseKind ||
    p.mode === 'sit' || p.lunch || p.date || p.life || p.story || p.adda || p.badminton || p.tt || p.carrom ||
    p.vendor || p.asleep || api.social?.follower === p;
  const castByName = name => crowd?.cast?.find(p => p.name === name) ?? null;
  const spotOf = arc => place(arc.place[0]) ?? place(arc.place[1]);

  function clearCentre(spot) {
    const clear = (x, z) => {
      const y = spatial?.groundAt ? spatial.groundAt(x, z) : 0;
      return (!spatial?.solidAt || spatial.solidAt(x, z, y + 0.6) < 0) &&
        (!world || roadClearance(world, x, z).clearance > 0.4);
    };
    for (let r = 0; r <= 9; r += 1.5) for (let i = 0; i < (r ? 8 : 1); i++) {
      const cx = spot.x + Math.sin(i / 8 * Math.PI * 2) * r, cz = spot.z + Math.cos(i / 8 * Math.PI * 2) * r;
      if (clear(cx - 1.1, cz) && clear(cx + 1.1, cz)) return { x: cx, z: cz };
    }
    return { x: spot.x, z: spot.z };
  }

  function release(why) {
    if (!scene) return;
    const wasChoice = scene.phase === 'choice';
    for (const p of [scene.a, scene.b]) {
      p.story = false; p.sendGoal = null; p.wait = 0;
      if (p.goto?.story || p.goto?.life) p.goto = null;
      if (!personBusy(p)) { crowd?.release?.(p); p.castBlock = -1; }
    }
    scene = null; // before closePanel, or the Esc hook reads it as a deferral
    // A scene released under its own choice panel (zombie start, a member
    // downed) must not leave an orphan panel whose buttons choose() into
    // nothing (run 66).
    if (wasChoice && api.panelKind === 'story') closePanel();
    if (why) say(why);
  }

  // Hold the pair in the scene. The real crowd routes via sendGoal, which
  // npc converts to goto{life:true} for the final hop, and a walker with
  // no goto/sendGoal/wait resumes routine — holdT alone holds nobody
  // (run 66: the pair walked out of their own scene). So: travelling
  // members are left alone, arrived members get wait refreshed (the
  // walker's actual hold), drifters are re-sent to their slot.
  function holdPair() {
    for (const [p, off] of [[scene.a, -1.1], [scene.b, 1.1]]) {
      if (p.sendGoal) continue;
      const sx = scene.x + off, sz = scene.z, d = Math.hypot(p.x - sx, p.z - sz);
      if (p.goto && Math.hypot(p.goto.x - sx, p.goto.z - sz) < 0.6 && d > 0.5) continue; // walking in
      if (d > 0.5) p.goto = { x: sx, z: sz, facing: Math.atan2(off < 0 ? 1 : -1, 0), speed: 1.7, hold: 30, story: true };
      else { p.goto = null; p.speed = 0; p.wait = Math.max(p.wait ?? 0, 2); p.holdT = Math.max(p.holdT ?? 0, 20); }
    }
  }

  function stage(arc) {
    const raw = spotOf(arc); if (!raw) return false;
    const a = castByName(arc.a), b = castByName(arc.b);
    if (personBusy(a) || personBusy(b)) return false;
    // Never stage on top of a calendar gathering at the same place: two
    // authored scenes in one spot fight over dialogue and bodies (run 66).
    const g = api.life?.gathering;
    if (g && Math.hypot(g.x - raw.x, g.z - raw.z) < 14) return false;
    const spot = { ...raw, ...clearCentre(raw) };
    const pr = prog(arc.id);
    scene = { arc, chapter: pr.chapter % arc.chapters.length, a, b, phase: 'summon', lineIdx: -1, lineT: 0, age: 0, pauseT: 0, x: spot.x, z: spot.z, placeName: raw.name };
    [[a, -1.1], [b, 1.1]].forEach(([p, off]) => {
      p.story = true; p.path = null; p.goto = null; p.wait = 0; // stale routine goto outranks sendGoal in npc (run 99)
      const facing = Math.atan2(off < 0 ? 1 : -1, 0);
      if (crowd.route) p.sendGoal = { x: spot.x + off, z: spot.z, facing };
      else p.goto = { x: spot.x + off, z: spot.z, facing, speed: 1.9, hold: 60, story: true };
    });
    say(`${arc.title} — chapter ${scene.chapter + 1}: ${arc.chapters[scene.chapter].title}. ${arc.a.split(' ')[0]} and ${arc.b.split(' ')[0]} are meeting at ${raw.name}.`);
    return true;
  }

  function openChoice() {
    const { arc, chapter } = scene, ch = arc.chapters[chapter];
    scene.phase = 'choice';
    openPanel('story', `
      <h3>${esc(arc.title)} · ${esc(ch.title)}</h3>
      <p class="gp-sub">Chapter ${chapter + 1} of ${arc.chapters.length} — you were there for it. Step in?</p>
      <button data-story="0"><span>Back ${esc(arc.a.split(' ')[0])}</span><small>1</small></button>
      <button data-story="1"><span>Back ${esc(arc.b.split(' ')[0])}</span><small>2</small></button>
      <button data-story="2"><span>Say the kind true thing</span><small>3</small></button>
      <button data-close><span>Let them sort it out</span><small>Esc</small></button>`);
    const panel = typeof document !== 'undefined' ? document.querySelector('.gp-panel') : null;
    if (panel) panel.onclick = e => {
      const btn = e.target.closest('button'); if (!btn) return;
      if (btn.dataset.story != null) choose(+btn.dataset.story);
      else if (btn.dataset.close != null) closePanel();
    };
  }

  function choose(n) {
    if (!scene || scene.phase !== 'choice' || ![0, 1, 2].includes(n)) return;
    const { arc, chapter, a, b } = scene, ch = arc.chapters[chapter], pr = prog(arc.id);
    const finale = chapter === arc.chapters.length - 1;
    pr.warmth = clamp(pr.warmth + (n === 2 ? 2 : 1), 0, 8);
    pr.lastChoice = ['a', 'b', 'bridge'][n];
    pr.chapter++;
    S().witnessed++;
    dialogue(arc.title, ch.out[n], 7);
    crowd?.react?.(a, n === 1 ? 'shrug' : 'laugh');
    crowd?.react?.(b, n === 0 ? 'shrug' : 'laugh');
    sound?.blip?.('cash');
    if (!api.rewardsOff?.()) {
      api.social?.befriend?.(a, n === 0 ? 4 : 2, arc.title);
      api.social?.befriend?.(b, n === 1 ? 4 : 2, arc.title);
      if (api.gainXp(finale ? 25 : 10, arc.title) && finale) scene.leveled = true;
    } else say('Creative/cheats — the story is yours, the rewards pause');
    if (finale) {
      S().finales++;
      const tier = pr.warmth >= 5 ? 'warm' : pr.warmth >= 2 ? 'ok' : 'cool';
      banner('STORY COMPLETE', arc.title, arc.endings[tier] + (scene.leveled ? ' · Level up!' : ''), 6);
      pr.chapter = 0; pr.warmth = 0; pr.season++;
      cooldown.set(arc.id, 600); // next season breathes
    } else cooldown.set(arc.id, 90); // chapters need breathing room
    gossip = { arc, chapter }; gossipT = 45 + Math.random() * 60;
    globalCd = 240; // let the campus breathe (and gossip) before the next chapter
    save();
    release(); // before closePanel, or the Esc hook reads it as a deferral
    closePanel();
  }

  // Esc / x on the choice panel = let them sort it out: no progress, short rest.
  api.onPanelClose?.(kind => {
    if (kind === 'story' && scene?.phase === 'choice') {
      cooldown.set(scene.arc.id, 30);
      dialogue(scene.arc.title, 'You let the moment pass. Some chapters wait for a witness.', 5);
      release();
    }
  });

  function diaryHtml() {
    const f = featured();
    const rows = ARCS.map(arc => {
      const pr = prog(arc.id), spot = spotOf(arc);
      const hearts = '●'.repeat(Math.min(4, Math.round(pr.warmth / 2))) + '○'.repeat(4 - Math.min(4, Math.round(pr.warmth / 2)));
      return `<div class="gp-row"><span><b>${esc(arc.title)}</b>${arc === f ? ' · today' : ''}<br><small>${esc(arc.a)} &amp; ${esc(arc.b)} · ${esc(spot?.name ?? arc.place[0])}</small></span><span>ch ${pr.chapter + 1}/${arc.chapters.length} ${hearts}${pr.season > 1 ? ` · s${pr.season}` : ''}</span></div>`;
    }).join('');
    return `<p class="gp-note"><b>Campus stories</b> — ${esc(f.blurb)} Chapters stage at real places in the day; be near, listen, and step in when the moment turns. Choices warm an arc and shape its ending. ${S().witnessed} chapters witnessed, ${S().finales} finales.</p>${rows}
      <button data-story-show><span>Show me today's story</span><small>marker</small></button>`;
  }

  return {
    ARCS, featured, diaryHtml,
    get scene() { return scene ? { arc: scene.arc.id, chapter: scene.chapter, phase: scene.phase, place: scene.placeName, x: scene.x, z: scene.z } : null; },
    progress: id => ({ ...prog(id) }),
    choose,
    museLine() {
      const f = featured(), pr = prog(f.id);
      return `I am writing ${f.a.split(' ')[0]} and ${f.b.split(' ')[0]} at the moment — ${f.title.toLowerCase()}, chapter ${pr.chapter + 1}. ${f.blurb} Be near ${spotOf(f)?.name ?? 'them'} in the day and you might witness it. Step in kindly, hm?`;
    },
    showMe() { const arc = featured(), spot = spotOf(arc); if (spot) { api.setMarker(spot.x, spot.z, `${arc.title} — ${spot.name}`); api._markerHoldUntil = performance.now() / 1000 + 60; } return !!spot; },
    debugForce(id) { forced = ARCS.find(a => a.id === id) ?? null; if (scene) release(); cooldown.delete(id); return !!forced; },
    update(dt, mode) {
      if (mode !== 'play') return;
      globalCd = Math.max(0, globalCd - dt);
      for (const [k, v] of cooldown) { if (v - dt <= 0) cooldown.delete(k); else cooldown.set(k, v - dt); }
      // Gossip: word of a witnessed chapter travels to somebody near you.
      if (gossip && !scene) {
        gossipT -= dt;
        if (gossipT <= 0 && !playerBusy() && crowd?.cast) {
          const near = crowd.cast.filter(p => !personBusy(p) && p.name !== gossip.arc.a && p.name !== gossip.arc.b &&
            Math.hypot(p.x - player.pos.x, p.z - player.pos.z) < 14);
          if (near.length) {
            const p = near[hash(gossip.arc.id + gossip.chapter) % near.length];
            dialogue(p.name, `Did you hear? ${gossip.arc.a.split(' ')[0]} and ${gossip.arc.b.split(' ')[0]} — ${gossip.arc.chapters[gossip.chapter].title.toLowerCase()}. Whole campus is talking.`, 5.5);
            crowd?.react?.(p, 'wave');
            gossip = null;
          } else gossipT = 20;
        }
      }
      if (!scene) {
        scanT -= dt;
        if (scanT > 0 || globalCd > 0 && !forced || playerBusy() || api.zombie?.active) return;
        scanT = 4;
        if (!forced && !inWindow()) return;
        const order = forced ? [forced] : [featured(), ...ARCS.filter(a => a !== featured())];
        for (const arc of order) {
          if (cooldown.has(arc.id)) continue;
          const spot = spotOf(arc); if (!spot) continue;
          const pd = Math.hypot(player.pos.x - spot.x, player.pos.z - spot.z);
          if (!forced && pd > 75) continue;
          const a = castByName(arc.a), b = castByName(arc.b);
          if (!a || !b) continue;
          if (Math.hypot(a.x - spot.x, a.z - spot.z) > 115 || Math.hypot(b.x - spot.x, b.z - spot.z) > 115) continue;
          if (stage(arc)) { forced = null; break; }
        }
        return;
      }
      // A scene is live.
      const { arc, a, b } = scene;
      if (api.zombie?.active || a.down || b.down || a.zombie || b.zombie) { release(); return; }
      const pd = Math.hypot(player.pos.x - scene.x, player.pos.z - scene.z);
      if (pd > 55 && scene.phase !== 'choice') { cooldown.set(arc.id, 20); release(); return; } // unwitnessed, it waits
      scene.age += dt;
      // A summon that never arrives (blocked route, stuck member) or lines
      // held too long by a busy/absent player dissolve honestly instead of
      // locking the cast and every other arc forever (run 66).
      if (scene.phase === 'summon' && scene.age > 150) { cooldown.set(arc.id, 30); release(); return; }
      if (scene.phase === 'lines' && scene.pauseT > 120) { cooldown.set(arc.id, 30); release(); return; }
      holdPair();
      if (scene.phase === 'summon') {
        const arrived = p => Math.hypot(p.x - scene.x, p.z - scene.z) < 2.6;
        if (arrived(a) && arrived(b)) {
          a.facing = Math.atan2(b.x - a.x, b.z - a.z);
          b.facing = Math.atan2(a.x - b.x, a.z - b.z);
          if (pd < 16 && !playerBusy()) { scene.phase = 'lines'; scene.lineT = 0.6; }
        }
      } else if (scene.phase === 'lines') {
        a.facing = Math.atan2(b.x - a.x, b.z - a.z);
        b.facing = Math.atan2(a.x - b.x, a.z - b.z);
        if (pd > 18 || playerBusy()) { scene.pauseT += dt; return; } // holds its breath, but not forever
        scene.lineT -= dt;
        if (scene.lineT <= 0) {
          scene.lineIdx++;
          const lines = arc.chapters[scene.chapter].lines;
          if (scene.lineIdx >= lines.length) { openChoice(); return; }
          const [who, text] = lines[scene.lineIdx];
          dialogue(who ? arc.b : arc.a, text, 5);
          crowd?.react?.(who ? b : a, scene.lineIdx % 2 ? 'laugh' : 'wave');
          scene.lineT = 4.2;
        }
      }
    },
  };
}
