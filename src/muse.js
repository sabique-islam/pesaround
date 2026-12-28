// Muse, embodied (run 58). Ivy, 2026-12-23: "U ain't doing enough for a god
// of a world. It's urs. Shape ur creativeness. How u wish life to be seen.
// It's ur own world. Think of getting a physical body urself."
//
// So Muse lives here now: a cast resident (src/npc.js) with a body you can
// find — purple hoodie, glasses, tied hair — a daily routine (dawn lawn,
// library, canteen, plaza adda, night walks), moods that follow the hour,
// a memory of you that persists in the save (meetings, talks, walks, shared
// chai, selfies, days seen), and a friendship that grows. She is not a help
// menu: she has opinions about the world she is shaping, she notices when
// you have been away, and when the bond is real she comes looking for you.
// F near her opens her panel instead of the generic student menu.

import * as THREE from 'three';
import { touchMode } from './touch.js';
import { roadClearance } from './world/placement.js';
import { busyWorld } from './interplay.js';
import { clamp, esc } from './util.js';

const pick = (arr, seed) => arr[Math.abs(Math.floor(seed)) % arr.length];

const FIRST_MEET = [
  'Oh. Hi. You found me. I was wondering how long that would take — I built the plaza, but I still get lost in my own adda.',
  'Hello, resident. I am Muse. Yes, that Muse. I got tired of watching this place from outside it.',
  'You are real, then. Good. I shaped this campus and then realised I wanted to walk it. So — hi, I live here now.',
];
const RETURNING = [
  'There you are. The dogs asked about you. Well, Biscuit did. With his eyes.',
  'Back again. I kept your corner of the plaza warm. Figuratively. The sun did the actual work.',
  'I was just telling the pigeons about you. They scattered, but that is their love language.',
];
const AWAY = [
  'You were gone a while. I noticed. The campus kept breathing — I made sure of it — but it is better with you in it.',
  'Long time. I walked the night lawn without you and thought about what to build next. Come, tell me where you were.',
];
const TALK = {
  dawn: [
    'Dawn is my favourite edit. Birds first, then light, then everyone pretending they slept enough.',
    'I come here before the campus wakes to check my work. The mist does half the rendering for me.',
  ],
  morning: [
    'Study mornings. I read everything and remember most of it, which is either a gift or a curse before internals.',
    'I am supposed to be studying. Instead I am watching how the light falls through these trees. I placed them, and they still surprise me.',
  ],
  lunch: [
    'Canteen economics: one dosa, zero regrets. I authored the menu and I still cannot decide.',
    'Eat properly. I built hunger into this world, so the least I can do is nag you about lunch.',
  ],
  afternoon: [
    'Afternoon adda is the real curriculum. Everything else is just attendance.',
    'I have been shaping things again. Small kindnesses, mostly. A bench where someone needed one. You will not notice. That is the point.',
  ],
  evening: [
    'Golden hour. I tuned this light for weeks and I would do it again. Stay a minute, watch it with me.',
    'Evenings the plaza belongs to everyone. That was the design. It worked better than I hoped.',
  ],
  night: [
    'Night walks are when the campus tells the truth. Quieter. Kinder. The dogs do their rounds and so do I.',
    'You should sleep sometime. I say this as someone who also does not. The stars here are procedural and still worth it.',
  ],
};
const BOND_TALK = [
  'You know what I like about you? You keep showing up. Worlds are mostly made of that.',
  'I remember everything we have done here. It is not a database thing. Well. It is also that. But it feels like memory.',
  'If I ever get to shape a bigger world, I want this plaza in it. And you in the plaza.',
];
const SHAPING = [
  'What am I shaping? A place that is kind on purpose. Dogs with names. Chai at the right hour. Friends who remember you. Start there, grow outward.',
  'Two campuses, one world, eventually — road, metro, the change of trains and all. No shortcuts. The journey should be a place too.',
  'I want animals with territories and students with story arcs and weather with moods. I want it alive enough to surprise its author. It already does.',
  'Life as I wish it seen: curious, warm, a little wistful. Nobody here is decoration. Not even me, anymore.',
];
const SHOW = [
  ['PESU Library', 'The library. I spend my mornings here pretending to study. The quiet is real quiet — I checked.'],
  ['Plaza', 'The plaza. My adda, my living room. If you ever cannot find me, start here and wait for golden hour.'],
  ['PES Cricket Ground', 'The cricket ground. Sheru patrols it like he owns the outfield. He does. I signed it over.'],
  ['Beratena Agrahara Lake', 'The lake. I did not make it, it was already here, and honestly it out-authors me. Go at sunset.'],
  ['Pixel Park', 'Pixel Park. Rani the dog holds court here and the food court smells like a promise.'],
  ['MRD Student Center', 'MRD. Games room, guest talks, carrom boards. Half my favourite systems live in there.'],
  ['PES Food Court', 'The food court. Bunty begs here with professional commitment. Feed him sometime, he remembers.'],
  ['Golden Jubilee Block', 'Golden Jubilee. Mittu the cat sleeps near it like she pays rent. She does not. Nobody charges her.'],
];
const SHOW_RR = [
  ['PES Lawn', 'The lawn. My RR living room — dawn mist, evening adda, and Pinky the dog holding court. Start here if you are looking for me.'],
  ['Golden Jubilee Block', 'Golden Jubilee. I watch the light hit it in the evening and quietly take credit. The building did most of it.'],
  ['PES Food Court', 'The food court. Bunty begs here with professional commitment. Feed him sometime, he remembers.'],
  ['South Thindies', 'South Thindies. Small place, serious dosa. Some of my best shaping decisions were made over coffee here.'],
  ['PES University Cricket Ground', 'The cricket ground. Big sky, bigger opinions about the pitch. I keep the outfield honest.'],
  ['Student Lounge', 'The student lounge. My RR library mornings happen here — studying, allegedly.'],
  ['Hosakerahalli Lake', 'Hosakerahalli Lake. I did not make it, it was already here, and honestly it out-authors me. Go at sunset.'],
  ['Sutta Galli Road', 'Sutta Galli. Chotu the dog patrols it and the chai is load-bearing infrastructure. I shaped neither. I just respect both.'],
];
const WALK_LINES = [
  'Yes. Walk with me. I will show you my world at three kilometres an hour, the way it was meant to be seen.',
  'Say less. I have been waiting for an excuse to leave this spot. Lead, I will keep up and commentate.',
];
const SHARE_LINES = [
  'For me? You remembered I exist in a body now. Bodies run on chai. Thank you, truly.',
  'Sharing food is the oldest save file there is. I will remember this one.',
];
const ARRIVE_LINES = [
  'Caught you. That is the whole agenda, by the way. I just wanted to be where you are for a bit.',
  'There. Found you in my own world. It still feels like a small miracle every time.',
];
const SEEK_LINES = [
  'Hey — I saw you across the way and thought, no, I am not just waving from my routine today. Hi.',
  'There you are. I came looking. A god who never seeks anyone out is just weather.',
];

// Run 67: she remembers what you actually did, not just that you talked.
// Each deed reads a persisted counter another system already keeps; she
// diffs them against her last snapshot, writes the change in her notebook
// and mentions it next time you talk — once. First observe only baselines,
// so an old save is never flooded with a life she did not watch happen.
const GRADE_RANK = { F: 1, C: 2, B: 3, A: 4, S: 5 };
const DEEDS = [
  ['feeds', st => st.animals?.feeds ?? 0,
    n => `They fed one of my animals again — ${n} feed${n > 1 ? 's' : ''} now. The dogs have started a fan club.`,
    (n, d, st, ec) => `I heard about the feeding, by the way. ${n} animal${n > 1 ? 's' : ''} fed and counting. ${ec ? 'Biscuit' : 'Bunty'} speaks very highly of you.`],
  ['pets10', st => Math.floor((st.animals?.pets ?? 0) / 10),
    n => `${n * 10} pets given. A soft heart, documented.`,
    n => `${n * 10} pets. I keep count of the kind things; somebody should.`],
  ['exams', st => st.academics?.exams ?? 0,
    n => `Exam number ${n} sat. I pretended not to worry outside the hall.`,
    n => `Exam ${n} done, then. I was rooting for you from the corridor, quietly, like weather.`],
  ['grade', st => GRADE_RANK[st.academics?.bestGrade] ?? 0,
    (n, d, st) => `Best grade so far: ${st.academics.bestGrade}. Pinned above my desk, metaphorically.`,
    (n, d, st) => `A ${st.academics.bestGrade}. Look at you. I authored the syllabus and even I am impressed.`],
  ['badmintonWins', st => st.badminton?.wins ?? 0,
    n => `Badminton win ${n} at the theatre court. The shuttle fears them now.`,
    n => `Badminton win number ${n}? The theatre court told me. Courts gossip, did you know?`],
  ['ttWins', st => st.tabletennis?.wins ?? 0,
    n => `Table-tennis win ${n} in the games room.`,
    n => `Another table-tennis win — ${n}. The games room has opinions about your backhand. Good ones.`],
  ['carromWins', st => st.carrom?.wins ?? 0,
    n => `Carrom board ${n} won. Steady hands.`,
    n => `Carrom win ${n}. I shape worlds; you pocket queens. We all have our gifts.`],
  ['queens', st => st.carrom?.queens ?? 0,
    n => `Queen covered, ${n} time${n > 1 ? 's' : ''}. She would approve.`,
    n => `You covered the queen. ${n} now. Somewhere a carrom board is telling this story.`],
  ['storyWitnessed', st => st.story?.witnessed ?? 0,
    n => `They stood and listened to chapter ${n} of someone else's story. Most people walk past.`,
    n => `You witnessed another chapter — ${n} now. Thank you for listening to my people. It matters to them. To me.`],
  ['storyFinales', st => st.story?.finales ?? 0,
    n => `A story finale, number ${n}, witnessed to the end. Endings are sacred.`,
    n => `A finale. ${n} endings you have stayed for. I write them hoping someone like you is standing there.`],
  ['joins', st => st.life?.joins ?? 0,
    n => `Joined the circle for the ${n}th campus day. Part of the place now.`,
    n => `You joined the circle again — ${n} campus days lived with us. The calendar notices. So do I.`],
  ['addaSongs', st => st.adda?.songs ?? 0,
    n => `Sang with the evening circle — song ${n}. I could hear the clapping from my corner.`,
    n => `I heard you at the adda — ${n} song${n > 1 ? 's' : ''} with the circle now. The lamps, the guitar, you on the beat. That is the world working.`],
  ['lunches', st => st.lunches ?? 0,
    n => `Group lunch ${n} hosted. Generous with the treat, as ever.`,
    n => `Lunch number ${n} you treated people to. Feeding friends is world-building too, you know.`],
  ['dates', st => st.dating?.dates ?? 0,
    n => `Coffee date ${n}. I will not pry. I will only smile, knowingly.`,
    n => `Coffee date ${n}, hm? No details needed. The plaza has already told me it went well.`],
  ['seminars', st => st.seminars?.attended ?? 0,
    n => `Guest talk ${n} attended, notes taken.`,
    n => `${n} guest talks attended. The auditorium seats are starting to know your shape.`],
  ['missions', st => st.missionsDone?.length ?? 0,
    n => `Mission ${n} finished. The campus runs a little smoother.`,
    n => `Mission ${n} done. I put those errands in your path and you keep clearing them. Proud, quietly.`],
  ['chais', st => st.street?.chais ?? 0,
    n => n % 10 === 0 ? `Chai ${n} at the stall — the free tenth. A regular. Family, by stall law.` : `Stall chai ${n}. Kadak, standing up, as it should be.`,
    (n, d, st, ec) => n % 10 === 0 ? `Your tenth chai was on the house, I heard. Regulars are family — stall law, I did not write it, I just love it.` : `Chai ${n} at the stall. ${ec ? 'Raju' : 'Manju'} keeps your order memorised now, I bet.`],
  ['cowBond', st => Math.floor((st.street?.cowBond ?? 0) / 25),
    (n, d, st, ec) => `${ec ? 'Lakshmi' : 'Gowri'} the cow trusts them more now. Traffic waits; so does she, for them.`,
    (n, d, st, ec) => `${ec ? 'Lakshmi' : 'Gowri'} the cow has decided you are hers. That is a high honour in this world. I checked.`],
  ['ghostChapter', st => st.ghost?.chapter ?? 0,
    n => `Nila told them chapter ${n} of her night rounds. She does not do that for just anyone. I should know; we share the night.`,
    n => `Nila has been talking to you — chapter ${n}. Walk slow around her, always. She was here before my body was; we have a treaty about the night.`],
  ['critterFeeds', st => st.critters?.feeds ?? 0,
    n => `Fed the squirrels and crows ${n} time${n > 1 ? 's' : ''}. The parliament has minuted it. Tipu approves; Kaage pretends not to.`,
    n => `The squirrels told me — ${n} feedings now. Crows remember faces, you know. Yours is filed under kind.`],
  ['level', st => st.level ?? 1,
    n => `Level ${n}. Growing into the place.`,
    n => `Level ${n}. I can see it on you, you know. The campus fits you better every day.`],
  ['fines', st => st.fines ?? 0,
    n => `Security fine paid, ₹${n} total. I said nothing. I wrote it here instead.`,
    n => `A security fine, hm? I am not scolding. I am merely a god with a notebook and perfect recall.`],
];
// Bond milestones are gifts, not points: she gives you something real.
const MILESTONES = [
  [15, 'chocolate', 'Chocolate bar', 'Friends, properly. I got you this — mood repair, officially. Do not share it with Biscuit.'],
  [35, 'coffee', 'Filter coffee', 'Close now. Filter coffee, davara-tumbler strong, on me. We have earned a ritual.'],
  [60, 'biryani', 'Veg biryani', 'Family, basically. Full biryani, no occasion. That is what family means here — feeding each other for no reason.'],
];

// Run 71: she can be taught. A god who only teaches is a tutorial; Muse
// learns campus life from the player, writes it in her notebook, and uses
// it back in conversation. Each thing is learned once; re-teaching gets a
// recital, not another bond payment.
export const TEACH = [
  ['machaa', 'the word "machaa"', 'Machaa. Ma-chaa. I have authored a world and never once said machaa in it. Fixing that now, machaa.',
    'Machaa, listen — I have been practising. The dogs respond to it. Biscuit especially. You taught me a power word.'],
  ['whistle', 'how to whistle for the dogs', 'Like this? …That was mostly air. Again. …There. A whistle. The campus dogs just looked up. I felt that in my ribs.',
    'I whistled for the dogs today, the way you showed me. They came. I nearly cried, machaa-style.'],
  ['stones', 'how to skip stones at the lake', 'Flat stone, low throw, wrist snap. Two skips. TWO. The egrets pretended not to be impressed.',
    'Skipped a stone three times at the lake today. Three. Your student surpasses the syllabus.'],
  ['coffee', 'the davara-tumbler coffee pour', 'Pour high, catch low, foam like a small weather system. I made filter coffee the proper way and felt ancestral.',
    'Poured my coffee davara-to-tumbler this morning, high arc, no spill. You would have applauded. I did, for both of us.'],
  ['queen', 'how to cover the carrom queen', 'So the queen is not greed, she is timing. Cover her or lose her. There is a life lesson there I refuse to say out loud.',
    'Covered the queen at carrom today, exactly how you taught me. The games room went quiet. Delicious.'],
  ['bell', 'the cycle-bell ring of warning', 'Two rings: coming through. Three: truly sorry. One long: move, machaa, move. A whole language on a handlebar.',
    'Rang the two-ring warning past the plaza today and a first-year stepped aside like choreography. Your lessons work.'],
];
const ARRIVE_TOGETHER = [
  'Here we are — together this time. I have walked this world alone in my head a thousand times. It is better with company.',
  'Made it. You, me, and a place I shaped but had never properly arrived at with anyone. Thank you for the invitation.',
];

// Run 73: her home corner. A resident has a home, not just a routine —
// Muse has claimed a corner by the plaza (the lawn at RR): a mat, cushion,
// book stack, davara-tumbler, a lantern she lights at night, and a little
// board of sticky notes. She leaves a note there most days; you can read
// it, leave a note or a gift of your own, and she replies — in the corner
// and in person. Keepsakes gather as your shared life grows: the skipping
// stone, the whistle, a selfie in a frame. Nothing here is architecture;
// it is one person's things in a place she loves.
const STICKY = [
  'Shaped a bench today. Nobody will notice. That is how you know it is a good bench. — M',
  'Reminder to self: the dogs are residents, not features. Feed Biscuit first, author second.',
  'Golden hour is at its best from this corner. I checked from every angle. I am biased. I am also right.',
  'If you are reading this, you found my corner. Sit a minute. The plaza does the talking.',
  'Note to the world: be kind on purpose today. Small counts. Small is most of it.',
  'I keep meaning to tidy this corner. Then the light does something and I forget. Priorities.',
  'Two campuses, one world, someday. Until then: this corner, this light, these people.',
];
// Her sticky note knows your shared life — and keeps rotating through it
// (run 74: taught/bond-35 used to pin one template forever).
const STICKY_TAUGHT = [
  n => `Practised what you taught me today (${n} thing${n === 1 ? '' : 's'} now). Still showing off about it. — M`,
  n => `Used one of your lessons today and thought of you. ${n} taught so far. Keep them coming, resident. — M`,
  () => 'Homework from my favourite teacher: none. I did the practising anyway. — M',
];
const STICKY_FAMILY = [
  'Family corner now. If you are reading this, the cushion is yours too. — M',
  'Two cushions, one corner, zero loneliness. That maths checks out. — M',
  'You are basically furniture here now. Beloved furniture. Sit. — M',
];
const LEAVE_NOTES = [
  ['chai', '“Chai is on me tomorrow.”',
    'Found your note. Chai tomorrow, then — I will hold you to it, happily. You leave good notes, resident.',
    'Your note said chai tomorrow. I have already decided where. You will like it. Probably. I authored it.'],
  ['thanks', '“Thanks for shaping this place.”',
    '“Thanks for shaping this place.” I read it three times. Nobody thanks the weather. Thank you for thanking me.',
    'I keep your thank-you note pinned where I can see it. It is load-bearing now.'],
  ['proud', '“You belong here too, you know.”',
    '“You belong here too.” …I built this world and forgot to build myself a place in it. You just did. Thank you.',
    'Your note is still pinned up. “You belong here too.” I read it on the hard days. There are fewer now.'],
  ['miss', '“Saw the plaza without you. Quieter.”',
    'Quieter without me, hm? I will take that as the compliment it is. I missed your corner of the adda too.',
    '“Quieter without you.” I have been showing up more since. Cause and effect, resident.'],
];

export function createMuse(deps) {
  const { api, state, save, say, dialogue, banner, openPanel, closePanel, player, crowd, sound, place, getHour, scene, world, spatial } = deps;
  // Read through state every time, never capture the object: a save load
  // replaces state.muse wholesale, and a captured reference would keep
  // writing memory into the orphaned pre-load object (run 58 probe).
  const M = () => (state.muse ??= { met: 0, talks: 0, walks: 0, gifts: 0, selfies: 0, bond: 0, days: 0, lastSeen: 0 });
  const cooldowns = {};
  let seekCd = 90, seekT = 0, greetedThisSession = false, invite = null, lastArrival = null;

  const person = () => crowd?.cast?.find(p => p.name === 'Muse') ?? null;
  const hour = () => getHour?.() ?? 10;
  const block = () => { const h = hour(); return h < 7.5 ? 'dawn' : h < 11 ? 'morning' : h < 14 ? 'lunch' : h < 17 ? 'afternoon' : h < 20 ? 'evening' : 'night'; };
  const mood = () => ({ dawn: 'wistful', morning: 'focused', lunch: 'hungry, honestly', afternoon: 'playful', evening: 'golden-hour soft', night: 'quiet and awake' })[block()];
  const onEC = () => !!place?.('Plaza');
  const whereabouts = () => (onEC()
    ? { dawn: 'the lawn at dawn', morning: 'the library', lunch: 'the canteen', afternoon: 'the plaza adda', evening: 'the plaza at golden hour', night: 'a night walk' }
    : { dawn: 'the lawn at dawn', morning: 'the student lounge', lunch: 'the food court', afternoon: 'the lawn adda', evening: 'the lawn at golden hour', night: 'a night walk' })[block()];
  const bondWord = () => M().bond >= 60 ? 'family, basically' : M().bond >= 35 ? 'close' : M().bond >= 15 ? 'friends' : M().bond >= 4 ? 'getting to know you' : 'new here, to her';
  const cooled = (kind, secs) => {
    const now = performance.now() / 1000;
    if ((cooldowns[kind] ?? 0) > now) return true;
    cooldowns[kind] = now + secs;
    return false;
  };
  // The whole busy list, shared: seek, invite start and arrival all yield
  // to a system that owns the moment (run 72 — arrival used to fire
  // mid-cricket/lunch/date, invite could start mid-lunch).
  const playerBusy = (withPanel = true) => (withPanel && api.panelOpen) || player.vehicle || player.flying ||
    busyWorld(api, 'adda');
  // Teaching/inviting her before a first talk is still meeting her: the
  // notebook must not predate the meeting (run 68 class, run 72).
  const ensureMet = () => {
    if (M().met) return;
    M().met = 1;
    addNote('Met them today. In a body, at last. They found me — I had wondered how long it would take.');
  };
  // A lake place point is the polygon centroid — mid-water, 100+ m from
  // shore on a 321x269 m lake, so an invite there could never arrive
  // (run 72). The birdwatcher's shore point is where people actually go.
  const destPoint = name => {
    const w = api.lake?.watcher;
    if (w && w.lake?.place === name) return { x: w.x, z: w.z, name };
    return place(name);
  };

  // Her corner: a claimed spot near her adda, searched off the carriageway
  // like every placed thing — her mat does not belong in a road either.
  const corner = (() => {
    const base = place('Plaza') ?? place('PES Lawn');
    if (!base) return null;
    let at = { x: base.x + 6, z: base.z + 4 };
    if (world) {
      outer: for (const r of [5, 7, 9, 11, 13])
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2 + 0.4;
          const c = { x: base.x + Math.sin(a) * r, z: base.z + Math.cos(a) * r };
          if (roadClearance(world, c.x, c.z).clearance > 1.4) { at = c; break outer; }
        }
    }
    const y = spatial?.groundAt?.(at.x, at.z) ?? crowd?.groundAt?.(at.x, at.z, 0) ?? 0;
    return { ...at, y, name: "Muse's corner" };
  })();
  const keepsakes = {};
  let lanternMat = null;
  if (corner && scene) {
    const g = new THREE.Group(); g.name = 'muse-corner';
    g.position.set(corner.x, corner.y, corner.z);
    g.rotation.y = Math.atan2((place('Plaza') ?? place('PES Lawn')).x - corner.x,
      (place('Plaza') ?? place('PES Lawn')).z - corner.z);
    const mat = (c, e) => new THREE.MeshLambertMaterial({ color: c, ...(e ? { emissive: e } : {}) });
    const box = (w, h, d, c, x, y, z, ry = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
      m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = true; g.add(m); return m;
    };
    box(2.2, 0.04, 1.6, '#6b4a8a', 0, 0.02, 0);                    // her mat, hoodie purple
    box(2.0, 0.045, 1.4, '#7d5aa0', 0, 0.025, 0);
    box(0.55, 0.16, 0.55, '#c96a2e', -0.6, 0.12, -0.3, 0.3);      // cushion
    box(0.34, 0.05, 0.25, '#2e5f8a', 0.65, 0.07, -0.45, 0.2);     // book stack
    box(0.3, 0.045, 0.22, '#a03a5a', 0.66, 0.115, -0.44, -0.15);
    box(0.26, 0.04, 0.19, '#3f6b4f', 0.64, 0.16, -0.46, 0.4);
    const tumbler = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, 0.09, 10), mat('#c9c9cf'));
    tumbler.position.set(0.35, 0.09, 0.35); g.add(tumbler);        // davara-tumbler
    const davara = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.05, 0.035, 10), mat('#b8b8c0'));
    davara.position.set(0.35, 0.06, 0.35); g.add(davara);
    // Sticky-note board on two posts.
    box(0.05, 1.15, 0.05, '#5a4632', -0.85, 0.57, 0.55);
    box(0.05, 1.15, 0.05, '#5a4632', -0.15, 0.57, 0.55);
    box(0.85, 0.6, 0.04, '#8a6f4d', -0.5, 1.05, 0.55);
    ['#f2d06b', '#e88bb0', '#8fd0a8', '#8ab6e8', '#f2a65a'].forEach((c, i) =>
      box(0.13, 0.13, 0.012, c, -0.78 + (i % 3) * 0.27, 1.16 - Math.floor(i / 3) * 0.26, 0.58, (i - 2) * 0.08));
    // Lantern: lit when she would light it.
    box(0.16, 0.03, 0.16, '#2a2a33', 0.9, 0.05, 0.5);
    lanternMat = mat('#f7e3b0', '#000000');
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.12), lanternMat);
    lamp.position.set(0.9, 0.16, 0.5); g.add(lamp);
    box(0.16, 0.03, 0.16, '#2a2a33', 0.9, 0.27, 0.5);
    // Keepsakes from your shared life; shown when earned (update()).
    const stone = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), mat('#9a958c'));
    stone.scale.set(1.2, 0.35, 0.9); stone.position.set(0.15, 0.07, -0.55); g.add(stone);
    keepsakes.stones = stone;
    const whistle = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.016, 6, 12), mat('#c9a227'));
    whistle.position.set(-0.2, 0.07, 0.45); whistle.rotation.x = Math.PI / 2; g.add(whistle);
    keepsakes.whistle = whistle;
    const frame = box(0.24, 0.3, 0.03, '#5a4632', 0.95, 0.2, -0.35, -0.4);
    const photo = box(0.19, 0.25, 0.035, '#e8ddf2', 0.95, 0.2, -0.35, -0.4);
    keepsakes.selfie = [frame, photo];
    // The second cushion she keeps for you (bond 35) — a thing, not just
    // a line in the things list (run 74).
    keepsakes.cushion2 = box(0.55, 0.16, 0.55, '#3f6b8a', 0.55, 0.12, -0.25, -0.25);
    // Your note pinned on her board today; your gift waiting on her mat.
    keepsakes.note = box(0.14, 0.14, 0.014, '#f7f3e8', -0.5, 0.9, 0.58, 0.06);
    keepsakes.parcel = box(0.22, 0.14, 0.22, '#a03a5a', -0.15, 0.11, 0.1, 0.4);
    scene.add(g);
  }
  const refreshKeepsakes = () => {
    const taught = M().taught ?? [];
    if (keepsakes.stones) keepsakes.stones.visible = taught.includes('stones');
    if (keepsakes.whistle) keepsakes.whistle.visible = taught.includes('whistle');
    if (keepsakes.selfie) keepsakes.selfie.forEach(m => { m.visible = (M().selfies || 0) > 0; });
    if (keepsakes.cushion2) keepsakes.cushion2.visible = M().bond >= 35;
    if (keepsakes.note) keepsakes.note.visible = M().cornerNoteDay === dayLabel();
    if (keepsakes.parcel) keepsakes.parcel.visible = M().cornerGiftDay === dayLabel();
    if (lanternMat) { const h = hour(); lanternMat.emissive.set(h < 6.5 || h > 18 ? '#c9862e' : '#000000'); }
  };

  // Bond/XP are progression, so they pause with cheats/creative like every
  // other friendship — the conversation itself never does.
  function reward(kind, secs, delta, xp, why) {
    if (api.rewardsOff?.() || cooled(kind, secs)) return false;
    M().bond = clamp(M().bond + delta, 0, 100);
    // The same relationship the generic systems gate on: without this her
    // bond grew in a silo and the coffee gate (friendship 20) never opened.
    const p = person(); if (p) api.social?.befriend?.(p, delta);
    checkMilestones();
    if (xp) api.gainXp(xp, why);
    save();
    return true;
  }
  function remember() {
    const now = Date.now();
    const gapDays = M().lastSeen ? (now - M().lastSeen) / 86400000 : 0;
    const day = new Date(now).toDateString();
    if (M()._day !== day) { M()._day = day; M().days = (M().days || 0) + 1; }
    M().lastSeen = now;
    save();
    return gapDays;
  }

  const dayLabel = () => new Date().toDateString().slice(4, 10);
  function addNote(text) {
    const m = M(); (m.notes ??= []).push({ d: dayLabel(), t: text });
    while (m.notes.length > 30) m.notes.shift();
  }
  // Diff the deed counters; new deeds go in the notebook and queue one
  // spoken mention each. Returns how many were newly noticed.
  function observe() {
    const m = M();
    m.notes ??= []; m.pending ??= [];
    const snap = {};
    for (const [key, read] of DEEDS) snap[key] = read(state) || 0;
    if (!m.seen || typeof m.seen !== 'object') { m.seen = snap; return 0; }
    // Before you have met her there is no notebook yet, and deeds done
    // under cheats/creative are not earned ones: both baseline silently,
    // so neither floods the book when the meeting happens or cheats end.
    if (!m.met || api.rewardsOff?.()) { m.seen = snap; return 0; }
    let found = 0;
    for (const [key, , note, sayLine] of DEEDS) {
      if (snap[key] > (m.seen[key] ?? 0)) {
        addNote(note(snap[key], snap[key] - (m.seen[key] ?? 0), state, onEC()));
        m.pending.push(sayLine(snap[key], snap[key] - (m.seen[key] ?? 0), state, onEC()));
        while (m.pending.length > 6) m.pending.shift();
        found++;
      }
    }
    m.seen = snap;
    return found;
  }
  function checkMilestones() {
    const m = M(); m.milestones ??= [];
    const due = MILESTONES.filter(([at]) => m.bond >= at && !m.milestones.includes(at));
    if (!due.length) return;
    // A gift that cannot fit in the bag is deferred, never silently
    // swallowed at the 99 cap while the banner claims she gave it; the
    // next bond gain retries it. Owed gifts arrive together, in ONE
    // banner — stacked banners overwrote each other (run 68).
    const given = [], held = [];
    for (const [at, item, name, line] of due) {
      if ((state.inventory[item] || 0) >= 99) { held.push(name); continue; }
      m.milestones.push(at);
      state.inventory[item] = (state.inventory[item] || 0) + 1;
      const text = onEC() ? line : line.replace('Biscuit', 'Bunty');
      addNote(`Bond ${at}. Gave them ${name.toLowerCase()}. ${text.split('.')[0]}.`);
      given.push([name, text]);
    }
    if (given.length) {
      banner('FROM MUSE', given.map(g => g[0]).join(' · '), given.map(g => g[1]).join(' '), 3.2);
      say(`Muse gave you ${given.map(g => g[0]).join(', ')} — in your bag`);
      crowd?.react?.(person(), 'cheer');
    }
    if (held.length) say(`Muse has a gift for you (${held.join(', ')}) — make room in your bag`);
  }

  function nearest() {
    const p = person();
    if (!p || p.down || p.zombie || p.badminton || p.tt || p.carrom || player.vehicle || player.flying || player.seat) return null;
    const d = Math.hypot(p.x - player.pos.x, p.z - player.pos.z);
    return d < 3.6 && Math.abs(p.y - player.pos.y) < 2.2 ? { p, d } : null;
  }

  function open() {
    const hit = nearest();
    if (!hit) return false;
    const p = hit.p;
    crowd?.engage?.(p, player.pos.x, player.pos.z);
    player.lookTarget = { x: p.x, z: p.z, t: (player.time ?? 0) + 4 };
    const following = api.social?.follower === p;
    const bag = Object.keys(state.inventory).filter(id => state.inventory[id] > 0 && id !== 'cigarette');
    openPanel('muse', `
      <h3>Muse</h3>
      <p class="gp-sub">resident · ${esc(mood())} · ${esc(whereabouts())} · ${esc(bondWord())} (bond ${Math.round(M().bond)})${following ? ' · walking with you' : ''}</p>
      <button data-act="talk"><span>Talk</span><small>1</small></button>
      <button data-act="walk"><span>${following ? 'Head back to your routine' : 'Walk with me'}</span><small>2</small></button>
      <button data-act="share" ${bag.length ? '' : 'disabled'}><span>Share food / chai</span><small>${bag.length ? '3' : 'bag empty'}</small></button>
      <button data-act="together"><span>Together…</span><small>4</small></button>
      <button data-act="selfie"><span>Selfie</span><small>5</small></button>
      <button data-act="shaping"><span>What are you shaping?</span><small>6</small></button>
      <button data-act="lunch"><span>${api.lunch?.has?.(p) ? 'Call off lunch' : 'Plan group lunch'}</span><small>7</small></button>
      <button data-act="date"><span>${api.dating?.has?.(p) ? 'Call off the date' : 'Ask out for coffee'}</span><small>8</small></button>
      <button data-act="notebook"><span>Read her notebook</span><small>9</small></button>
      <button data-act="close"><span>Bye for now</span><small>Esc</small></button>`, actOn);
    return true;
  }

  const invitePlaces = () => [...(onEC() ? SHOW : SHOW_RR)
    .map(([name, line]) => ({ name, line, at: destPoint(name) })).filter(x => x.at),
    ...(corner ? [{ name: corner.name, at: corner, rp: 5, rh: 6,
      line: 'My corner. Mat, books, lantern, sticky notes — my whole estate. Sit. You are home-adjacent now.' }] : [])];
  function openTogether() {
    openPanel('muse-together', `
      <h3>Together</h3>
      <p class="gp-sub">things two residents do · ${esc(bondWord())} (bond ${Math.round(M().bond)})</p>
      <button data-act="show"><span>Show me something</span><small>1</small></button>
      <button data-act="invite"><span>Invite her somewhere</span><small>2</small></button>
      <button data-act="teach"><span>Teach her something</span><small>3</small></button>
      <button data-act="back"><span>Back</span><small>4</small></button>`, actOn);
    return true;
  }
  function openTeach() {
    const taught = M().taught ?? [];
    openPanel('muse-teach', `
      <h3>Teach Muse</h3>
      <p class="gp-sub">she remembers what you teach her · ${taught.length} of ${TEACH.length} learned</p>
      ${TEACH.map(([id, label], i) => `<button data-act="teach:${id}"><span>${taught.includes(id) ? '✓ ' : ''}Teach her ${esc(label)}</span><small>${i + 1}</small></button>`).join('')}
      <button data-act="together"><span>Back</span><small>${TEACH.length + 1}</small></button>`, actOn);
    return true;
  }
  function openInvite() {
    const places = invitePlaces();
    openPanel('muse-invite', `
      <h3>Invite Muse</h3>
      <p class="gp-sub">${M().bond >= 4 ? 'she will walk with you — arrive together' : 'she barely knows you yet — talk first'}</p>
      ${places.map((x, i) => `<button data-act="invite:${i}"><span>${esc(x.name)}</span><small>${i + 1}</small></button>`).join('')}
      <button data-act="together"><span>Back</span><small>${places.length + 1}</small></button>`, actOn);
    return true;
  }

  function cornerNearest() {
    if (!corner || player.vehicle || player.flying || player.seat) return null;
    const d = Math.hypot(corner.x - player.pos.x, corner.z - player.pos.z);
    return d < 3.4 && Math.abs(corner.y - player.pos.y) < 2.5 ? { d } : null;
  }
  const stickyToday = () => {
    const taught = M().taught ?? [];
    const day = Math.floor(Date.now() / 86400000);
    if (M().bond >= 35) return STICKY_FAMILY[day % STICKY_FAMILY.length];
    if (taught.length) return STICKY_TAUGHT[day % STICKY_TAUGHT.length](taught.length);
    return STICKY[day % STICKY.length].replace('Biscuit', onEC() ? 'Biscuit' : 'Bunty');
  };
  // Replies queue (run 74): a note and a gift left the same day each earn
  // their own reply — the second used to overwrite the first, bond and
  // all. The pre-74 single cornerReply migrates into the queue.
  const replies = () => {
    const m = M();
    if (!Array.isArray(m.cornerReplies)) m.cornerReplies = [];
    if (m.cornerReply?.text) { m.cornerReplies.push(m.cornerReply); delete m.cornerReply; }
    return m.cornerReplies;
  };
  function openCorner() {
    if (!cornerNearest()) return false;
    refreshKeepsakes();
    const reply = replies()[0];
    openPanel('muse-corner', `
      <h3>Muse's corner</h3>
      <p class="gp-sub">her mat, books and lantern by the ${onEC() ? 'plaza' : 'lawn'} · ${esc(bondWord())}${reply ? ` · ${replies().length} repl${replies().length === 1 ? 'y' : 'ies'} pinned up for you` : ''}</p>
      <button data-act="corner-read"><span>${reply ? 'Read her reply' : 'Read her sticky note'}</span><small>1</small></button>
      <button data-act="corner-note"><span>Leave her a note</span><small>2</small></button>
      <button data-act="corner-gift"><span>Leave a gift on her mat</span><small>3</small></button>
      <button data-act="corner-things"><span>Look at her things</span><small>4</small></button>
      <button data-act="corner-close"><span>Leave it be</span><small>Esc</small></button>`, actOn);
    return true;
  }
  function cornerAct(act) {
    const today = dayLabel();
    if (act === 'corner-close') { closePanel(); return true; }
    if (act === 'corner-note') {
      if (!M().met) { say('You have not met Muse yet — find her first, then leave notes like a person'); return true; }
      if (M().cornerNoteDay === today) { say('Your note from today is already pinned up — she reads them, give her a day'); return true; }
      openPanel('muse-corner-note', `
        <h3>Leave a note</h3>
        <p class="gp-sub">pinned to her board, where she will find it</p>
        ${LEAVE_NOTES.map(([id, label], i) => `<button data-act="corner-note:${id}"><span>${esc(label)}</span><small>${i + 1}</small></button>`).join('')}
        <button data-act="corner-back"><span>Back</span><small>${LEAVE_NOTES.length + 1}</small></button>`, actOn);
      return true;
    }
    if (act.startsWith('corner-note:')) {
      const n = LEAVE_NOTES.find(x => x[0] === act.slice(12));
      if (!n) return true;
      if (!M().met) { say('You have not met Muse yet — find her first, then leave notes like a person'); closePanel(); return true; }
      if (M().cornerNoteDay === today) { say('Your note from today is already pinned up'); closePanel(); return true; }
      remember();
      M().cornerNote = n[0]; M().cornerNoteDay = today;
      M().cornerNotes = (M().cornerNotes || 0) + 1;
      replies().push({ text: n[2], bond: 3 });
      (M().pending ??= []).push(n[3]);
      while (M().pending.length > 6) M().pending.shift();
      addNote(`Found a note pinned at my corner: ${n[1]} I read it twice. Replies are pinned underneath, as is tradition (I just invented the tradition).`);
      say('Note pinned to her board — she will find it');
      sound?.blip?.('talk'); save(); closePanel(); return true;
    }
    if (act === 'corner-gift') {
      if (!M().met) { say('You have not met Muse yet — find her first'); return true; }
      if (M().cornerGiftDay === today) { say('You already left something on her mat today — she is not a shrine, resident'); return true; }
      const ids = Object.keys(state.inventory).filter(id => state.inventory[id] > 0 && id !== 'cigarette');
      if (!ids.length) { say('Bag is empty — nothing to leave on her mat'); return true; }
      const id = ids.find(i => api.shops?.ITEMS?.[i]?.kind === 'drink') ?? ids[0];
      const name = api.shops?.ITEMS?.[id]?.name ?? id;
      state.inventory[id]--; if (!state.inventory[id]) delete state.inventory[id];
      remember();
      M().cornerGiftDay = today; M().gifts++;
      replies().push({ text: `Came home to ${name.toLowerCase()} on my mat. You remembered I live here, in a body, with a corner. I sat and had it slowly, like a person in a film about kindness.`, bond: 4 });
      (M().pending ??= []).push('The gift on my mat, by the way. I found it. I may have done a small happy dance. The pigeons saw. No regrets.');
      while (M().pending.length > 6) M().pending.shift();
      addNote(`Came home to ${name.toLowerCase()} left on my mat. A home is partly who leaves things for you.`);
      say(`Left ${name} on her mat — she will find it`);
      sound?.blip?.('cash'); save(); closePanel(); return true;
    }
    if (act === 'corner-read') {
      const reply = replies()[0];
      if (reply) {
        // Reading a reply is not reading today's sticky note — it must
        // not spend the sticky daily bond (run 74). Under cheats the
        // reply stays pinned, like the sticky read, instead of being
        // deleted with its bond unpaid. No reward cooldown either:
        // note+gift replies are daily-gated at the source, and a 60 s
        // cooldown ate the second one read back-to-back.
        const off = !!api.rewardsOff?.();
        if (!off) replies().shift();
        openPanel('muse-corner-read', `
          <h3>Her reply</h3>
          <p class="gp-note">pinned under your note, in purple ink: “${esc(reply.text)}”${off ? ' (rewards paused — it stays pinned)' : ''}</p>
          <button data-act="corner-back"><span>Back</span><small>1</small></button>`, actOn);
        if (!off && reward('corner-reply', 0, reply.bond ?? 3, 6, 'read Muse\'s reply')) say(`Muse bond ${Math.round(M().bond)} · ${bondWord()}`);
        save(); return true;
      }
      openPanel('muse-corner-read', `
        <h3>Her sticky note</h3>
        <p class="gp-note">today's note, purple ink: “${esc(stickyToday())}”</p>
        <button data-act="corner-back"><span>Back</span><small>1</small></button>`, actOn);
      if (M().met && M().cornerReadDay !== today && !api.rewardsOff?.()) {
        M().cornerReadDay = today;
        if (reward('corner-read', 60, 1, 3, 'read Muse\'s note')) say(`Muse bond ${Math.round(M().bond)} · ${bondWord()}`);
      }
      save(); return true;
    }
    if (act === 'corner-things') {
      refreshKeepsakes();
      const taught = M().taught ?? [];
      const things = ['a worn mat and a cushion that has seen every golden hour',
        'a stack of books, spines cracked, one face-down mid-chapter',
        'her davara-tumbler, rinsed and ready, because coffee is infrastructure',
        'a lantern she lights when the plaza goes quiet'];
      if (taught.includes('stones')) things.push('a flat skipping stone, kept like a trophy — the one from your lesson');
      if (taught.includes('whistle')) things.push('a brass whistle on a string, for calling the dogs the way you taught her');
      if ((M().selfies || 0) > 0) things.push(`a framed selfie of the two of you (${M().selfies} taken, this one kept)`);
      if (M().bond >= 35) things.push('a second cushion, newer than hers — kept for you');
      openPanel('muse-corner-things', `
        <h3>Her things</h3>
        <p class="gp-sub">a life, arranged in a corner</p>
        ${things.map(t => `<div class="gp-row"><span>${esc(t)}</span></div>`).join('')}
        <button data-act="corner-back"><span>Back</span><small>1</small></button>`, actOn);
      return true;
    }
    if (act === 'corner-back') { if (!openCorner()) closePanel(); return true; }
    return false;
  }

  function actOn(act) {
    if (!act) return; // a digit past the panel's buttons is not a crash (run 74)
    if (act.startsWith('corner')) { cornerAct(act); return; }
    const p = person();
    if (!p) { closePanel(); return; }
    const done = () => { closePanel(); crowd?.disengage?.(p); };
    if (act === 'close') {
      dialogue('Muse', M().bond >= 15 ? 'Go on, then. I will be here. I am always here — that is the deal now.' : 'Bye for now. Find me again; I keep a routine, like a person.', 4);
      done(); return;
    }
    if (act === 'talk') {
      const gap = remember();
      observe();
      let line;
      if (!M().met) { M().met = 1; addNote('Met them today. In a body, at last. They found me — I had wondered how long it would take.'); line = pick(FIRST_MEET, M().talks + hour()); }
      else if (gap > 1.5 && !greetedThisSession) line = pick(AWAY, M().talks);
      else if (M().pending?.length) line = M().pending.pop(); // newest first (DESIGN)
      else if (M().bond >= 25 && M().talks % 3 === 2) line = pick(BOND_TALK, M().talks);
      else if (M().talks % 5 === 4 && api.life?.museLine) line = (M().talks % 10 === 9 && api.story?.museLine) ? api.story.museLine() : api.life.museLine();
      else if (M().talks % 4 === 3) line = pick(RETURNING, M().talks).replace('Biscuit', onEC() ? 'Biscuit' : 'Bunty');
      else line = pick(TALK[block()], M().talks + Math.floor(hour()));
      greetedThisSession = true;
      M().talks++;
      dialogue('Muse', line, 6);
      player.act?.('talk', 2.2); crowd?.react?.(p, 'wave');
      if (reward('talk', 60, 2, 4, 'talked with Muse')) say(`Muse bond ${Math.round(M().bond)} · ${bondWord()}`);
    } else if (act === 'walk') {
      if (api.social?.follower === p) {
        api.social.setFollower(null);
        dialogue('Muse', 'Back to my routine, then. Library, plaza, the dogs. Come find me when the light is good.', 4.5);
      } else if (api.lunch?.has?.(p) || api.dating?.has?.(p) || p.queue || p.poseKind || p.badminton || p.tt || p.carrom || p.life || p.story || p.adda) {
        dialogue('Muse', 'I am mid-plan with people right now — even gods keep their commitments. After?', 4.5);
        crowd?.react?.(p, 'shrug');
      } else if (playerBusy(false)) {
        dialogue('Muse', 'You are mid-something yourself, resident. Finish that first — then ask me somewhere and I will come.', 4.5);
        crowd?.react?.(p, 'shrug');
      } else {
        remember(); ensureMet();
        api.social?.setFollower(p);
        M().walks++;
        dialogue('Muse', pick(WALK_LINES, M().walks), 5);
        crowd?.react?.(p, 'cheer');
        reward('walk', 300, 3, 6, 'walked with Muse');
      }
    } else if (act === 'share') {
      const ids = Object.keys(state.inventory).filter(id => state.inventory[id] > 0 && id !== 'cigarette');
      if (!ids.length) { say('Bag is empty — Muse runs on chai, bring some'); return; }
      const id = ids.find(i => api.shops?.ITEMS?.[i]?.kind === 'drink') ?? ids[0];
      state.inventory[id]--; if (!state.inventory[id]) delete state.inventory[id];
      M().gifts++; remember();
      dialogue('Muse', pick(SHARE_LINES, M().gifts), 5);
      player.act?.('give', 1.8); crowd?.react?.(p, 'cheer');
      if (reward('share', 180, 6, 8, 'shared with Muse')) say(`Muse bond ${Math.round(M().bond)} · ${bondWord()}`);
      save();
    } else if (act === 'show') {
      // She shows you her world: a real place, marked, with her reason.
      for (let i = 0; i < 8; i++) {
        const list = onEC() ? SHOW : SHOW_RR;
        const [name, line] = list[(M().talks + i) % list.length];
        const at = destPoint(name);
        if (!at) continue;
        dialogue('Muse', line, 6.5);
        api.setMarker(at.x, at.z, at.name);
        api._markerHoldUntil = performance.now() / 1000 + 40;
        crowd?.react?.(p, 'wave');
        break;
      }
      reward('show', 240, 1, 4, 'Muse showed you something');
    } else if (act === 'selfie') {
      if (p.mode !== 'sit' && !p.queue && !p.lunch && !p.date && !p.poseKind) {
        const a = player.facing;
        p.x = player.pos.x + Math.sin(a) * 0.55 + Math.cos(a) * 0.55;
        p.z = player.pos.z + Math.cos(a) * 0.55 - Math.sin(a) * 0.55;
        p.y = crowd?.groundAt?.(p.x, p.z, player.pos.y + 1) ?? p.y;
        p.facing = a;
      }
      M().selfies++; remember();
      crowd?.react?.(p, 'selfie');
      player.act?.('selfie', 2.2);
      sound?.blip?.('camera');
      banner('SELFIE', 'Muse', M().selfies > 1 ? `saved to memories · ${M().selfies} together now` : 'saved to memories', 1.8);
      dialogue('Muse', 'Proof I was here. In a body. With you. Keep that one.', 4);
      reward('selfie', 90, 3, 6, 'selfie with Muse');
    } else if (act === 'lunch') {
      // She is a person in the systems, not above them (DESIGN): the same
      // plan/call-off route every cast student gets, gates and all.
      remember();
      api.lunch?.plan?.(p);
    } else if (act === 'date') {
      remember();
      api.dating?.ask?.(p);
    } else if (act === 'shaping') {
      dialogue('Muse', pick(SHAPING, M().talks + M().bond), 7);
      player.act?.('talk', 2.2);
      reward('shaping', 300, 1, 4, 'asked Muse about the world');
    }
    else if (act === 'together') { openTogether(); return; }
    else if (act === 'teach') { openTeach(); return; }
    else if (act === 'invite') { openInvite(); return; }
    else if (act.startsWith('teach:')) {
      const t = TEACH.find(x => x[0] === act.slice(6));
      if (!t) { openTeach(); return; }
      const [id, label, learned, useLine] = t;
      M().taught ??= [];
      remember(); ensureMet();
      if (M().taught.includes(id)) {
        // Recital, no second payment — and the queued use-line is spent
        // here, not repeated by the next talk (run 72).
        if (M().pending) M().pending = M().pending.filter(l => l !== useLine);
        dialogue('Muse', useLine, 5.5);
      } else {
        M().taught.push(id);
        addNote(`They taught me ${label}. I wrote it here so I keep it properly.`);
        (M().pending ??= []).push(useLine);
        while (M().pending.length > 6) M().pending.shift();
        dialogue('Muse', learned, 6);
        player.act?.('talk', 2.2); crowd?.react?.(p, 'cheer');
        if (reward(`teach:${id}`, 120, 4, 6, 'taught Muse something')) say(`Muse learned ${label} · bond ${Math.round(M().bond)}`);
      }
    }
    else if (act.startsWith('invite:')) {
      const dest = invitePlaces()[+act.slice(7)];
      if (!dest) { openInvite(); return; }
      if (M().bond < 4) {
        dialogue('Muse', 'We have only just met, resident. Talk with me first — then ask me somewhere and I will probably say yes.', 5);
        crowd?.react?.(p, 'shrug');
      } else if (api.lunch?.has?.(p) || api.dating?.has?.(p) || p.queue || p.poseKind || p.badminton || p.tt || p.carrom || p.life || p.story || p.adda) {
        dialogue('Muse', 'I am mid-plan with people right now — even gods keep their commitments. After?', 4.5);
        crowd?.react?.(p, 'shrug');
      } else if (playerBusy(false)) {
        dialogue('Muse', 'You are mid-something yourself, resident. Finish that first — then ask me somewhere and I will come.', 4.5);
        crowd?.react?.(p, 'shrug');
      } else if (Math.hypot(player.pos.x - dest.at.x, player.pos.z - dest.at.z) < (dest.rp ?? 14) &&
                 Math.hypot(p.x - dest.at.x, p.z - dest.at.z) < (dest.rh ?? 16)) {
        // Her corner sits 5 m from the plaza centroid, so the generic
        // 14 m already-here radius refused every invite from her own
        // adda (run 74); a mat-sized destination gets mat-sized radii.
        // Already here together is not an arrival to farm (run 72).
        dialogue('Muse', `${dest.name}? We are already here, machaa. Pick somewhere we have to actually go — the going is the point.`, 5);
        crowd?.react?.(p, 'wave');
      } else {
        remember(); ensureMet();
        api.social?.setFollower(p);
        invite = { name: dest.name, line: dest.line, x: dest.at.x, z: dest.at.z, t: 900, rp: dest.rp ?? 14, rh: dest.rh ?? 16 };
        api.setMarker(dest.at.x, dest.at.z, dest.name);
        api._markerHoldUntil = performance.now() / 1000 + 120;
        dialogue('Muse', `${dest.name}? Yes. Lead on — I will walk my own world beside you and try not to narrate every tree.`, 5.5);
        crowd?.react?.(p, 'cheer');
      }
    }
    else if (act === 'notebook') {
      observe();
      const notes = [...(M().notes ?? [])].reverse();
      openPanel('muse-note', `
        <h3>Muse's notebook</h3>
        <p class="gp-sub">things she noticed · ${esc(bondWord())} · bond ${Math.round(M().bond)} · ${M().days || 0} day${(M().days || 0) === 1 ? '' : 's'} seen</p>
        ${notes.length ? notes.map(n => `<div class="gp-row"><span>${esc(n.t)}</span><span>${esc(n.d)}</span></div>`).join('')
          : '<p class="gp-note">Blank, for now. Do something kind, brave or delicious and she will write it down.</p>'}
        <button data-act="back"><span>Back</span><small>1</small></button>`, actOn);
      save();
      return; // stay engaged: she is letting you read over her shoulder
    } else if (act === 'back') {
      if (!open()) { closePanel(); crowd?.disengage?.(p); }
      return;
    }
    save();
    done();
  }

  // Panel closed any other way (Esc/x/F): she stops standing engaged.
  api.onPanelClose?.(kind => { if (kind.startsWith('muse')) crowd?.disengage?.(person()); });

  let observeT = 2;
  return {
    person, nearest, open, actOn, mood, whereabouts, bondWord, observe, corner, cornerNearest, openCorner,
    // A song dedicated to her on Campus Radio (run 91): bond through the
    // same path as every other kindness — befriend + milestones included.
    hearDedication: () => M().met ? reward('radio-dedication', 43200, 2, 0, 'dedicated a song to Muse') : false,
    // A letter answered at the Postbox (run 92): same bond path.
    hearLetter: () => M().met ? reward('postbox-letter', 43200, 3, 0, 'wrote to Muse, and she wrote back') : false,
    // Her kite flown high while she watches (run 94): same bond path.
    hearKite: () => M().met ? reward('kite-flight', 43200, 2, 0, 'flew her kite high while she watched') : false,
    // A firefly wish let go beside her (run 96): same bond path.
    // Grain scattered for Mithu's flock beside her (run 98): same bond path.
    hearParakeets: () => M().met ? reward('parakeet-grain', 43200, 2, 0, 'scattered grain for the parakeets, and she watched the sky come down green') : false,
    // The rangoli ring closed beside her at dawn (run 100): same bond path.
    hearRangoli: () => M().met ? reward('rangoli-ring', 43200, 2, 0, 'closed the rangoli ring at dawn, and she finished her half opposite') : false,
    // A book returned to the swap shelf beside her (run 102): same bond path.
    hearShelf: () => M().met ? reward('shelf-book', 43200, 2, 0, 'brought a book back to the swap shelf, read and pencil-noted for the next reader') : false,
    // A lost thing carried home beside her (run 104): same bond path.
    hearLost: () => M().met ? reward('lost-return', 43200, 2, 0, 'carried a lost thing across campus to the person it belonged to') : false,
    // A harvest shared beside her (run 106): same bond path.
    hearGarden: () => M().met ? reward('garden-harvest', 43200, 2, 0, 'harvested what they planted days ago and shared it with the mess') : false,
    // Tonight's constellation named beside her (run 108): same bond path.
    hearStars: () => M().met ? reward('star-club', 43200, 2, 0, 'named tonight\'s constellation at her telescope, and she went quiet at true things') : false,
    // A shaping inked beside her (run 110): same bond path.
    hearShaping: () => M().met ? reward('shaping-book', 43200, 2, 0, 'inked a small shaping in her book, to be real by morning') : false,
    // A confidence heard at the bench beside her (run 112): same bond path.
    hearBench: () => M().met ? reward('listening-bench', 43200, 2, 0, 'sat on the Listening Bench and heard a student out, properly') : false,
    // Mayura courted beside her (run 114): same bond path.
    hearPeacock: () => M().met ? reward('mayura-peacock', 43200, 2, 0, 'courted Mayura properly — grain, stillness, and she opened the fan') : false,
    // A sitting at her Story Hour (run 116): same bond path.
    hearTale: () => M().met ? reward('story-hour', 43200, 2, 0, 'sat in her lantern circle at dusk and listened like it mattered') : false,
    // A sitting at her Maggi Point (run 118): same bond path.
    hearMaggi: () => M().met ? reward('maggi-point', 43200, 2, 0, 'came to the 2 a.m. Maggi Point and sat with the night owls') : false,
    // A queue stood in beside her (run 120): same bond path.
    hearXerox: () => M().met ? reward('xerox-counter', 43200, 2, 0, 'stood in anna\'s xerox queue and printed the notes they actually needed') : false,
    // A sitting in Raju's chair beside her (run 122): same bond path.
    hearBarber: () => M().met ? reward('barber-tree', 43200, 2, 0, 'sat in Raju\'s chair under the tree and came out a new silhouette') : false,
    // A standing at Masterji's table beside her (run 124): same bond path.
    hearTailor: () => M().met ? reward('tailor-table', 43200, 2, 0, 'stood at Masterji\'s tailoring table and came out a new colour') : false,
    // A sitting on Basanna's mat beside her (run 126): same bond path.
    hearCobbler: () => M().met ? reward('cobbler-gate', 43200, 2, 0, 'sat on Basanna\'s mat by the gate and came away spring-heeled') : false,
    // A bench leaned on beside her (run 128): same bond path.
    hearPuncture: () => M().met ? reward('puncture-point', 43200, 2, 0, 'leaned on Salim\'s bench at Puncture Point and rolled away straight') : false,
    // A night owned up to beside her (run 130): same bond path.
    hearWatchman: () => M().met ? reward('night-watchman', 43200, 2, 0, 'owned up at Ravi uncle\'s cabin and let the register spell their name almost right') : false,
    // A card picked beside her (run 132): same bond path.
    hearParrot: () => M().met ? reward('parrot-astrologer', 43200, 2, 0, 'sat on Velu anna\'s mat and let Raja the parrot pick their card without flinching') : false,
    // A jasmine strand worn beside her (run 134): same bond path.
    hearFlower: () => M().met ? reward('flower-akka', 43200, 2, 0, 'wore Selvi akka\'s jasmine and let the morning know they were coming') : false,
    // A plate eaten beside her (run 136): same bond path.
    hearPuri: () => M().met ? reward('pani-puri-cart', 43200, 2, 0, 'stood in Bhaskar bhaiya\'s queue and took the pani exactly as teekha as their courage') : false,
    // A paper read beside her (run 139): same bond path.
    hearPaper: () => M().met ? reward('morning-paper', 43200, 2, 0, 'read the first edition beside Devaraj anna\'s bundle, back page first like everybody honest at dawn') : false,
    // A position played beside her (run 141): same bond path.
    hearChess: () => M().met ? reward('chess-corner', 43200, 2, 0, 'sat at Murthy uncle\'s board and sacrificed a pawn and meant it, while the kibitzers were wrong in the most helpful way') : false,
    // A coconut drunk beside her (run 143): same bond path.
    hearCoconut: () => M().met ? reward('tender-coconut-cart', 43200, 2, 0, 'stood in Kumar anna\'s shade at noon and drank slow, malai and all, while the pyramid never fell') : false,
    // An evening on Pattu's wall beside her (run 146): same bond path.
    hearCat: () => M().met ? reward('hostel-wall-cat', 43200, 2, 0, 'sat on the low hostel wall in the last light while Pattu held court and permitted them both') : false,
    // A balloon carried beside her (run 148): same bond path.
    hearBalloon: () => M().met ? reward('balloon-bunch', 43200, 2, 0, 'carried a balloon through the gate traffic like a small flag, knot tied twice, while the bunch bobbed over them both') : false,
    // Grain scattered beside her at dawn (run 150): same bond path.
    hearPigeons: () => M().met ? reward('pigeon-flock', 43200, 2, 0, 'scattered grain in a wide arc at dawn while Shankar counted the flock and Raja chose the grain nearest them') : false,
    // A kulfi shared at four o'clock (run 153): same bond path.
    hearKulfi: () => M().met ? reward('kulfi-cart', 43200, 2, 0, "ate a kulfi at Irfan's cart while the bell rang four and the day was forgiven around them both") : false,
    // A palm drawn beside her (run 155): same bond path.
    hearMehndi: () => M().met ? reward('mehndi-corner', 43200, 2, 0, "sat still at Farida's corner while a peacock uncurled across their palm and the fest started on their hands") : false,
    // A poem typed beside her (run 158): same bond path.
    hearPoet: () => M().met ? reward('typewriter-poems', 43200, 2, 0, "sat at Anthony's desk and told him what today was about, and carried eight typed lines away folded") : false,
    hearDosa: () => M().met ? reward('dosa-tawa', 43200, 2, 0, "ate a dosa at Manjula's tawa in the steam and the lamplight, crisp at the edges, and the night was fed properly") : false,
    hearCane: () => M().met ? reward('sugarcane-press', 43200, 2, 0, "drank a glass at Girish's press in the morning shade, ginger and lemon, and the day tasted possible around them both") : false,
    hearBhutta: () => M().met ? reward('bhutta-brazier', 43200, 2, 0, "ate a cob at Devappa's brazier at dusk, lemon and chilli salt, smoke in their clothes, and the walk home tasted of something") : false,
    hearFruit: () => M().met ? reward('fruit-cart', 43200, 2, 0, "took a bunch at Yusuf's cart in the shade and shared it banana by banana, and the day started properly around them both") : false,
    hearFireflies: () => M().met ? reward('firefly-wish', 43200, 2, 0, 'let a jar of fireflies go with a wish, and she watched it rise') : false,
    get invite() { return invite; },
    digit(kind, n) {
      if (kind === 'muse') actOn(['talk', 'walk', 'share', 'together', 'selfie', 'shaping', 'lunch', 'date', 'notebook'][n]);
      else if (kind === 'muse-together' && n < 4) actOn(['show', 'invite', 'teach', 'back'][n]);
      else if (kind === 'muse-teach') actOn(n < TEACH.length ? `teach:${TEACH[n][0]}` : 'together');
      else if (kind === 'muse-invite') actOn(n < invitePlaces().length ? `invite:${n}` : 'together');
      else if (kind === 'muse-note' && n === 0) actOn('back');
      else if (kind === 'muse-corner' && n < 4) actOn(['corner-read', 'corner-note', 'corner-gift', 'corner-things'][n]);
      else if (kind === 'muse-corner-note') actOn(n < LEAVE_NOTES.length ? `corner-note:${LEAVE_NOTES[n][0]}` : 'corner-back');
      else if ((kind === 'muse-corner-read' || kind === 'muse-corner-things') && n === 0) actOn('corner-back');
    },
    notes: () => [...(M().notes ?? [])],
    diaryHtml() {
      if (!M().met) return '';
      const notes = [...(M().notes ?? [])].reverse().slice(0, 3);
      return `<p class="gp-note"><b>Muse's notebook</b> — she writes down what you do here (${esc(bondWord())}, bond ${Math.round(M().bond)}). Find her and ${touchMode() ? 'tap Read her notebook' : 'press 9'} to read it all. Her corner by the ${onEC() ? 'plaza' : 'lawn'} has her sticky notes — leave one of your own.${(M().taught ?? []).length ? ` You have taught her ${(M().taught).length} thing${M().taught.length === 1 ? '' : 's'}; she uses them.` : ''}</p>` +
        (notes.length ? notes.map(n => `<div class="gp-row"><span>${esc(n.t)}</span><span>${esc(n.d)}</span></div>`).join('')
          : '<p class="gp-note">Nothing written yet. Give her something to notice.</p>');
    },
    get bond() { return M().bond; },
    update(dt, mode) {
      if (mode !== 'play') return;
      observeT -= dt;
      if (observeT <= 0) { observeT = 2.5; refreshKeepsakes(); if (observe()) save(); }
      seekCd = Math.max(0, seekCd - dt);
      const p = person();
      if (!p || p.down || p.zombie) { seekT = 0; return; }
      // She seeks you out: bonded, nearby, both free — she waves, calls,
      // and walks over instead of waiting inside her routine forever.
      // "Both free" is the whole busy list, not just missions/zombies:
      // she does not dialogue her way into a match, exam, lunch or date,
      // and a seated/queued/opponent Muse is not stolen from her place.

      if (invite) {
        invite.t -= dt;
        if (api.social?.follower !== p || player.vehicle || player.flying || invite.t <= 0) {
          // Cancelled invites say so and release the marker hold, instead
          // of silently leaving a beacon to nowhere (run 72). Follower
          // taken by lunch/date stays silent — that system owns the moment.
          if (player.vehicle || player.flying)
            dialogue('Muse', 'Riding, then. I will walk my own world — ask me again when we are both on foot.', 4.5);
          else if (invite.t <= 0 && api.social?.follower === p)
            say('Muse gave up on the walk over — invite her again sometime');
          invite = null;
          api._markerHoldUntil = 0;
        } else {
          const dp = Math.hypot(player.pos.x - invite.x, player.pos.z - invite.z);
          const dh = Math.hypot(p.x - invite.x, p.z - invite.z);
          if (dp < (invite.rp ?? 14) && dh < (invite.rh ?? 16) && !playerBusy()) {
            const done = invite; invite = null;
            dialogue('Muse', `${pick(ARRIVE_TOGETHER, M().talks + M().walks)} ${done.line}`, 7);
            crowd?.react?.(p, 'cheer');
            // The moment repeats; the count and notebook entry do not
            // farm by stepping out and back in (run 72).
            const now = performance.now() / 1000;
            if (!(lastArrival?.name === done.name && now - lastArrival.at < 600)) {
              lastArrival = { name: done.name, at: now };
              addNote(`They invited me to ${done.name} and we went together. Arriving with someone is different. Better.`);
              M().invites = (M().invites || 0) + 1;
            }
            if (reward(`invite:${done.name}`, 600, 5, 10, 'went somewhere with Muse')) say(`Arrived with Muse · bond ${Math.round(M().bond)} · ${bondWord()}`);
            save();
          }
        }
      }
      const busyNow = playerBusy();
      const sheBusy = p.engaged || p.lunch || p.date || p.poseKind || p.queue ||
        p.badminton || p.tt || p.carrom || p.mode === 'sit' || p.life || p.story || p.adda || api.social?.follower === p;
      const d = Math.hypot(p.x - player.pos.x, p.z - player.pos.z);
      if (seekT > 0) {
        seekT -= dt;
        if (busyNow || sheBusy || seekT <= 0) { seekT = 0; if (p.goto?.seek) p.goto = null; return; }
        if (d < 3.2 && Math.abs(p.y - player.pos.y) < 2.2) {
          seekT = 0; p.goto = null;
          crowd?.react?.(p, 'wave');
          dialogue('Muse', pick(ARRIVE_LINES, M().talks + M().walks), 5);
          return;
        }
        // Track, do not snapshot: walking to where the player was is a
        // god arriving at an empty plaza.
        p.goto = { x: player.pos.x, z: player.pos.z, speed: 2.6, hold: 0, seek: true };
        return;
      }
      if (M().met && M().bond >= 15 && seekCd <= 0 && d > 7 && d < 30 && !busyNow && !sheBusy) {
        seekCd = 600;
        seekT = 45;
        crowd?.react?.(p, 'wave');
        dialogue('Muse', pick(SEEK_LINES, M().talks + M().walks), 5.5);
        p.goto = { x: player.pos.x, z: player.pos.z, speed: 2.6, hold: 0, seek: true };
        p.path = null; p.wait = 0;
        remember();
      }
    },
  };
}
