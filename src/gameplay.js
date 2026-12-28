import * as THREE from 'three';
import { CAMPUS } from './campus.js';
import { hint } from './touch.js';
import { setMouseCapture } from './capture.js';
import { createShops } from './shops.js';
import { createSocial } from './social.js';
import { createMissions } from './missions.js';
import { createPhone } from './phone.js';
import { createSaves } from './saves.js';
import { createCricket } from './cricket.js';
import { createZombie } from './zombie.js';
import { createAcademics } from './academics.js';
import { createLunch } from './lunch.js';
import { createSeminar } from './seminar.js';
import { createDating } from './dating.js';
import { createWashroom } from './washroom.js';
import { createHoops } from './hoops.js';
import { createBadminton } from './badminton.js';
import { createTableTennis } from './tabletennis.js';
import { createCarrom } from './carrom.js';
import { createAnimals } from './animals.js';
import { createMuse, TEACH as MUSE_TEACH } from './muse.js';
import { createLife } from './life.js';
import { createStreet } from './street.js';
import { createStory, ARCS as STORY_ARCS } from './story.js';
import { createLake, SPECIES as LAKE_SPECIES } from './lake.js';
import { createAdda } from './adda.js';
import { createGhost } from './ghost.js';
import { createCritters, ROSTER as CRITTER_ROSTER } from './critters.js';
import { createBuzz, sanitizeBuzz } from './buzz.js';
import { createGrove, sanitizeGrove } from './grove.js';
import { createWall, sanitizeWall } from './wall.js';
import { createRadio, sanitizeRadio } from './radio.js';
import { createPostbox, sanitizePost } from './postbox.js';
import { createKite, sanitizeKite } from './kite.js';
import { createFireflies, sanitizeFireflies } from './fireflies.js';
import { createParakeets, sanitizeParakeets } from './parakeets.js';
import { createRangoli, sanitizeRangoli } from './rangoli.js';
import { createShelf, sanitizeShelf } from './shelf.js';
import { createLost, sanitizeLost } from './lost.js';
import { createGarden, sanitizeGarden } from './garden.js';
import { createStars, sanitizeStars } from './stars.js';
import { createShaping, sanitizeShaping } from './shaping.js';
import { createBench, sanitizeBench } from './bench.js';
import { createPeacock, sanitizePeacock } from './peacock.js';
import { createTale, sanitizeTale } from './tale.js';
import { createMaggi, sanitizeMaggi } from './maggi.js';
import { createXerox, sanitizeXerox } from './xerox.js';
import { createBarber, sanitizeBarber } from './barber.js';
import { createTailor, sanitizeTailor } from './tailor.js';
import { clamp, esc } from './util.js';
import { placePoint } from './world/spot.js';
import { createCobbler, sanitizeCobbler } from './cobbler.js';
import { createPuncture, sanitizePuncture } from './puncture.js';
import { createWatchman, sanitizeWatchman } from './watchman.js';
import { createParrot, sanitizeParrot } from './parrot.js';
import { createFlower, sanitizeFlower } from './flower.js';
import { createPuri, sanitizePuri } from './puri.js';
import { createPaper, sanitizePaper } from './paper.js';
import { createChess, sanitizeChess } from './chess.js';
import { createCoconut, sanitizeCoconut } from './coconut.js';
import { createCat, sanitizeCat } from './cat.js';
import { createBalloon, sanitizeBalloon } from './balloon.js';
import { createPigeons, sanitizePigeons } from './pigeons.js';
import { createKulfi, sanitizeKulfi } from './kulfi.js';
import { createMehndi, sanitizeMehndi } from './mehndi.js';
import { createPoet, sanitizePoet } from './poet.js';
import { createDosa, sanitizeDosa } from './dosa.js';
import { createCane, sanitizeCane } from './cane.js';
import { createBhutta, sanitizeBhutta } from './bhutta.js';
import { createFruit, sanitizeFruit } from './fruit.js';
import { createRace, sanitizeRace } from './race.js';
import { CIRCUIT } from './race-circuit.js';

// The student-sandbox layer: wallet, needs, shops, friends, missions, phone and cheats.
// GTA V is the bar for how systems feel; the identity stays Pesaround (monochrome mono UI,
// campus places, no weapons). Everything here is procedural and persisted in localStorage
// through the same store as settings. Main owns the frame loop and calls update() once a
// frame; player/vehicle/NPC systems expose small hooks (mods, statMul, act, react, events)
// that this module drives.

const inr = n => `₹${Math.round(n).toLocaleString('en-IN')}`;
const SAVE_KEY = 'gameplay-v1';

function freshState() {
  return {
    cash: 500, xp: 0, level: 1,
    hunger: 82, thirst: 78, energy: 90, comfort: 85, breaks: 0,
    inventory: {}, friends: {}, missionsDone: [], best: {},
    attention: 0, fines: 0, stunts: 0, meals: 0, talks: 0,
    academics: { know: {}, exams: 0, bestGrade: null },
    seminars: { attended: 0, best: 0, nextAt: 0 }, lunchCd: {}, lunches: 0,
    dating: { dates: 0, best: 0 }, dateCd: {},
    badminton: { matches: 0, wins: 0, bestRally: 0 },
    tabletennis: { matches: 0, wins: 0, bestRally: 0 },
    carrom: { boards: 0, wins: 0, queens: 0 },
    animals: { bonds: {}, pets: 0, feeds: 0 },
    muse: { met: 0, talks: 0, walks: 0, gifts: 0, selfies: 0, bond: 0, days: 0, lastSeen: 0, notes: [], pending: [], milestones: [] },
    life: { joins: 0, joined: {}, lastDay: '' },
    street: { chais: 0, cowBond: 0, cowPets: 0 },
    story: { arcs: {}, witnessed: 0, finales: 0 },
    lake: { seen: {}, watches: 0, dawns: 0, lastDawn: '' },
    adda: { songs: 0, evenings: 0, best: 0, lastDay: '' },
    ghost: { trust: 0, nights: 0, talks: 0, gifts: 0, chapter: 0, met: 0, lastNight: '', bookmark: 0, nightTrust: 0 },
    critters: { trust: {}, feeds: 0, watches: 0, gifts: 0, watched: {}, lastDay: '' },
    buzz: { base: null, noted: {}, rumours: [], titles: [], heard: 0 },
    grove: { trees: {}, planted: 0, waters: 0, shade: 0 },
    wall: { entries: [], writes: 0, hearts: 0, lastWrite: '', lastHeart: '', lastCampus: '', lastNila: '', seenTitle: '', seenShade: 0 },
    radio: { requests: 0, dedications: 0, lastDay: '', lastSong: '', lastFor: '' },
    post: { sent: 0, replies: 0, lastDay: '', pending: null, lastReply: null },
    kite: { flights: 0, bestAlt: 0, bestTime: 0, loops: 0, lastDay: '' },
    fireflies: { caught: 0, released: 0, wishes: 0, bestJar: 0, lastWish: '' },
    parakeets: { feeds: 0, watches: 0, trust: 0, lastFeed: '', lastWatch: '' },
    rangoli: { helped: 0, marigolds: 0, admired: 0, lastHelp: '', lastMarigold: '', lastAdmire: '' },
    shelf: { taken: 0, left: 0, read: 0, lastTake: '', lastLeave: '', lastRead: '', holding: '', holdingDay: '' },
    lost: { taken: 0, returned: 0, left: 0, read: 0, lastTake: '', lastReturn: '', lastLeave: '', lastRead: '', holding: '', holdingDay: '' },
    garden: { planted: 0, waters: 0, harvests: 0, lastPlant: '', lastWater: '', lastHarvest: '', beds: [null, null, null, null] },
    stars: { identified: 0, sketches: 0, lastLook: '', lastSketch: '', log: [] },
    shaping: { shaped: 0, lastDay: '', pending: '', pendingDay: '', alive: '', aliveDay: '', seenAlive: '' },
    bench: { listened: 0, lastDay: '', pending: '', pendingChoice: -1, pendingDay: '', follow: '', followChoice: -1, followDay: '', seenFollow: '' },
    peacock: { trust: 0, grains: 0, watches: 0, calls: 0, displays: 0, feathers: 0, lastGrain: '', lastWatch: '', lastCall: '' },
    tale: { heard: 0, told: 0, chais: 0, lastListen: '', lastTell: '', lastChai: '', theme: '', themeDay: '', echoedDay: '' },
    maggi: { bowls: 0, chais: 0, listens: 0, lastBowl: '', lastChai: '', lastListen: '' },
    xerox: { notes: 0, binds: 0, queues: 0, lastNotes: '', lastBind: '', lastQueue: '', lastSubject: '' },
    barber: { cuts: 0, massages: 0, talks: 0, lastCut: '', lastMassage: '', lastTalk: '', lastStyle: '' },
    tailor: { shirts: 0, fits: 0, talks: 0, lastShirt: '', lastFit: '', lastTalk: '', lastShirtIdx: -1 },
    cobbler: { repairs: 0, polishes: 0, talks: 0, lastRepair: '', lastPolish: '', lastTalk: '' },
    puncture: { repairs: 0, airs: 0, talks: 0, lastAir: '', lastTalk: '' },
    watchman: { settles: 0, chais: 0, talks: 0, lastChai: '', lastTalk: '' },
    parrot: { fortunes: 0, feeds: 0, talks: 0, lastFortune: '', lastFeed: '', lastTalk: '' },
    flower: { strands: 0, strings: 0, talks: 0, lastStrand: '', lastString: '', lastTalk: '' },
    puri: { plates: 0, crushes: 0, talks: 0, lastPlate: '', lastCrush: '', lastTalk: '' },
    paper: { papers: 0, folds: 0, talks: 0, lastPaper: '', lastFold: '', lastTalk: '' },
    chess: { games: 0, kibits: 0, talks: 0, lastGame: '', lastKibit: '', lastTalk: '' },
    coconut: { drinks: 0, splits: 0, talks: 0, lastDrink: '', lastSplit: '', lastTalk: '' },
    cat: { feeds: 0, plays: 0, sits: 0, lastFeed: '', lastPlay: '', lastSit: '' },
    balloon: { buys: 0, ties: 0, talks: 0, lastBuy: '', lastTie: '', lastTalk: '' },
    pigeons: { feeds: 0, bowls: 0, talks: 0, lastFeed: '', lastBowl: '', lastTalk: '' },
    kulfi: { kulfis: 0, churns: 0, talks: 0, lastKulfi: '', lastChurn: '', lastTalk: '' },
    mehndi: { palms: 0, helps: 0, talks: 0, lastPalm: '', lastHelp: '', lastTalk: '' },
    poet: { poems: 0, helps: 0, talks: 0, lastPoem: '', lastHelp: '', lastTalk: '' },
    dosa: { dosas: 0, helps: 0, talks: 0, lastDosa: '', lastHelp: '', lastTalk: '' },
    cane: { glasses: 0, helps: 0, talks: 0, lastGlass: '', lastHelp: '', lastTalk: '' },
    bhutta: { cobs: 0, helps: 0, talks: 0, lastCob: '', lastHelp: '', lastTalk: '' },
    fruit: { bunches: 0, helps: 0, talks: 0, lastBunch: '', lastHelp: '', lastTalk: '' },
    race: { races: 0, wins: 0, bestLap: 0, bestTotal: 0 },
  };
}
function cleanState(raw) {
  const s = Object.assign(freshState(), raw && typeof raw === 'object' ? raw : {});
  s.cash = clamp(+s.cash || 0, 0, 999999);
  s.xp = clamp(+s.xp || 0, 0, 999999);
  s.level = clamp(1 + Math.floor(s.xp / 250), 1, 99);
  for (const k of ['hunger', 'thirst', 'energy', 'comfort']) s[k] = clamp(Number.isFinite(+s[k]) ? +s[k] : 80, 0, 100); // corrupt save must not NaN the bars
  s.breaks = clamp(Math.floor(+s.breaks || 0), 0, 99999);
  if (!s.inventory || typeof s.inventory !== 'object') s.inventory = {};
  for (const k of Object.keys(s.inventory)) {
    s.inventory[k] = clamp(Math.floor(+s.inventory[k] || 0), 0, 99);
    if (!s.inventory[k]) delete s.inventory[k];
  }
  if (!s.friends || typeof s.friends !== 'object') s.friends = {};
  for (const k of Object.keys(s.friends)) s.friends[k] = clamp(+s.friends[k] || 0, -100, 100);
  if (!Array.isArray(s.missionsDone)) s.missionsDone = [];
  if (!s.best || typeof s.best !== 'object') s.best = {};
  s.attention = clamp(+s.attention || 0, 0, 3);
  if (!s.academics || typeof s.academics !== 'object') s.academics = { know: {}, exams: 0, bestGrade: null };
  if (!s.academics.know || typeof s.academics.know !== 'object') s.academics.know = {};
  for (const k of Object.keys(s.academics.know)) s.academics.know[k] = clamp(+s.academics.know[k] || 0, 0, 100);
  s.academics.exams = clamp(Math.floor(+s.academics.exams || 0), 0, 9999);
  if (!['S', 'A', 'B', 'C', 'F'].includes(s.academics.bestGrade)) s.academics.bestGrade = null;
  if (!s.seminars || typeof s.seminars !== 'object') s.seminars = { attended: 0, best: 0, nextAt: 0 };
  s.seminars.attended = clamp(Math.floor(+s.seminars.attended || 0), 0, 9999);
  s.seminars.best = clamp(+s.seminars.best || 0, 0, 100);
  s.seminars.nextAt = Number.isFinite(+s.seminars.nextAt) ? Math.min(+s.seminars.nextAt, Date.now() + 600000) : 0;
  if (!s.lunchCd || typeof s.lunchCd !== 'object') s.lunchCd = {};
  for (const k of Object.keys(s.lunchCd)) {
    const until = +s.lunchCd[k];
    if (!Number.isFinite(until) || until <= Date.now()) delete s.lunchCd[k];
    else s.lunchCd[k] = Math.min(until, Date.now() + 600000);
  }
  s.lunches = clamp(Math.floor(+s.lunches || 0), 0, 9999);
  if (!s.dating || typeof s.dating !== 'object') s.dating = { dates: 0, best: 0 };
  s.dating.dates = clamp(Math.floor(+s.dating.dates || 0), 0, 9999);
  s.dating.best = clamp(Math.floor(+s.dating.best || 0), 0, 6);
  if (!s.badminton || typeof s.badminton !== 'object') s.badminton = { matches: 0, wins: 0, bestRally: 0 };
  s.badminton.matches = clamp(Math.floor(+s.badminton.matches || 0), 0, 9999);
  s.badminton.wins = clamp(Math.floor(+s.badminton.wins || 0), 0, s.badminton.matches);
  s.badminton.bestRally = clamp(Math.floor(+s.badminton.bestRally || 0), 0, 999);
  if (!s.tabletennis || typeof s.tabletennis !== 'object') s.tabletennis = { matches: 0, wins: 0, bestRally: 0 };
  s.tabletennis.matches = clamp(Math.floor(+s.tabletennis.matches || 0), 0, 9999);
  s.tabletennis.wins = clamp(Math.floor(+s.tabletennis.wins || 0), 0, s.tabletennis.matches);
  s.tabletennis.bestRally = clamp(Math.floor(+s.tabletennis.bestRally || 0), 0, 999);
  if (!s.carrom || typeof s.carrom !== 'object') s.carrom = { boards: 0, wins: 0, queens: 0 };
  s.carrom.boards = clamp(Math.floor(+s.carrom.boards || 0), 0, 9999);
  s.carrom.wins = clamp(Math.floor(+s.carrom.wins || 0), 0, s.carrom.boards);
  s.carrom.queens = clamp(Math.floor(+s.carrom.queens || 0), 0, 9999);
  if (!s.animals || typeof s.animals !== 'object') s.animals = { bonds: {}, pets: 0, feeds: 0 };
  if (!s.animals.bonds || typeof s.animals.bonds !== 'object') s.animals.bonds = {};
  for (const k of Object.keys(s.animals.bonds)) s.animals.bonds[k] = clamp(+s.animals.bonds[k] || 0, 0, 100);
  s.animals.pets = clamp(Math.floor(+s.animals.pets || 0), 0, 99999);
  s.animals.feeds = clamp(Math.floor(+s.animals.feeds || 0), 0, 99999);
  s.animals.throws = clamp(Math.floor(+s.animals.throws || 0), 0, 99999);
  s.animals.fetchToday = clamp(Math.floor(+s.animals.fetchToday || 0), 0, 999);
  if (typeof s.animals.fetchDay !== 'string') s.animals.fetchDay = '';
  if (!s.muse || typeof s.muse !== 'object') s.muse = { met: 0, talks: 0, walks: 0, gifts: 0, selfies: 0, bond: 0, days: 0, lastSeen: 0 };
  s.muse.met = s.muse.met ? 1 : 0;
  for (const k of ['talks', 'walks', 'gifts', 'selfies', 'days']) s.muse[k] = clamp(Math.floor(+s.muse[k] || 0), 0, 99999);
  s.muse.bond = clamp(+s.muse.bond || 0, 0, 100);
  s.muse.lastSeen = Number.isFinite(+s.muse.lastSeen) ? clamp(+s.muse.lastSeen, 0, Date.now()) : 0;
  if (typeof s.muse._day !== 'string') delete s.muse._day;
  // Run 67 notebook: bounded, strings only — a corrupt save must not inject markup or grow forever.
  s.muse.notes = (Array.isArray(s.muse.notes) ? s.muse.notes : [])
    .filter(n => n && typeof n.t === 'string').slice(-30)
    .map(n => ({ d: typeof n.d === 'string' ? n.d.slice(0, 12) : '', t: n.t.slice(0, 200) }));
  s.muse.pending = (Array.isArray(s.muse.pending) ? s.muse.pending : [])
    .filter(t => typeof t === 'string').slice(-6).map(t => t.slice(0, 240));
  s.muse.taught = (Array.isArray(s.muse.taught) ? s.muse.taught : [])
    .filter(id => MUSE_TEACH.some(t => t[0] === id));
  s.muse.invites = clamp(Math.floor(+s.muse.invites || 0), 0, 99999);
  s.muse.cornerNotes = clamp(Math.floor(+s.muse.cornerNotes || 0), 0, 99999);
  for (const k of ['cornerNoteDay', 'cornerGiftDay', 'cornerReadDay'])
    if (typeof s.muse[k] !== 'string') delete s.muse[k];
  if (typeof s.muse.cornerNote !== 'string') delete s.muse.cornerNote;
  if (!s.muse.cornerReply || typeof s.muse.cornerReply.text !== 'string') delete s.muse.cornerReply;
  else s.muse.cornerReply = { text: s.muse.cornerReply.text.slice(0, 400),
    bond: clamp(Math.floor(+s.muse.cornerReply.bond || 3), 0, 10) };
  // Run 74: replies queue; bounded like every other persisted list.
  s.muse.cornerReplies = (Array.isArray(s.muse.cornerReplies) ? s.muse.cornerReplies : [])
    .filter(r => r && typeof r.text === 'string').slice(-4)
    .map(r => ({ text: r.text.slice(0, 400), bond: clamp(Math.floor(+r.bond || 3), 0, 10) }));
  s.muse.milestones = (Array.isArray(s.muse.milestones) ? s.muse.milestones : [])
    .filter(t => [15, 35, 60].includes(t));
  if (!s.muse.seen || typeof s.muse.seen !== 'object') delete s.muse.seen;
  else for (const k of Object.keys(s.muse.seen)) s.muse.seen[k] = clamp(Math.floor(+s.muse.seen[k] || 0), 0, 999999);
  if (!s.life || typeof s.life !== 'object') s.life = { joins: 0, joined: {}, lastDay: '' };
  s.life.joins = clamp(Math.floor(+s.life.joins || 0), 0, 99999);
  if (!s.life.joined || typeof s.life.joined !== 'object') s.life.joined = {};
  for (const k of Object.keys(s.life.joined)) if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || typeof s.life.joined[k] !== 'string') delete s.life.joined[k];
  if (typeof s.life.lastDay !== 'string') s.life.lastDay = '';
  if (!s.street || typeof s.street !== 'object') s.street = { chais: 0, cowBond: 0, cowPets: 0 };
  s.street.chais = clamp(Math.floor(+s.street.chais || 0), 0, 99999);
  s.street.cowPets = clamp(Math.floor(+s.street.cowPets || 0), 0, 99999);
  s.street.cowBond = clamp(+s.street.cowBond || 0, 0, 100);
  if (!s.story || typeof s.story !== 'object') s.story = { arcs: {}, witnessed: 0, finales: 0 };
  if (!s.story.arcs || typeof s.story.arcs !== 'object') s.story.arcs = {};
  for (const k of Object.keys(s.story.arcs)) {
    const arc = STORY_ARCS.find(a => a.id === k), p = s.story.arcs[k];
    if (!arc || !p || typeof p !== 'object') { delete s.story.arcs[k]; continue; }
    p.chapter = clamp(Math.floor(+p.chapter || 0), 0, arc.chapters.length - 1);
    p.warmth = clamp(+p.warmth || 0, 0, 8);
    p.season = clamp(Math.floor(+p.season || 1), 1, 999);
    if (!['a', 'b', 'bridge', ''].includes(p.lastChoice)) p.lastChoice = '';
  }
  s.story.witnessed = clamp(Math.floor(+s.story.witnessed || 0), 0, 99999);
  if (!s.lake || typeof s.lake !== 'object') s.lake = { seen: {}, watches: 0, dawns: 0, lastDawn: '' };
  if (!s.lake.seen || typeof s.lake.seen !== 'object') s.lake.seen = {};
  for (const k of Object.keys(s.lake.seen)) {
    if (!LAKE_SPECIES.some(sp => sp.id === k)) { delete s.lake.seen[k]; continue; }
    s.lake.seen[k] = clamp(Math.floor(+s.lake.seen[k] || 0), 0, 99999);
    if (!s.lake.seen[k]) delete s.lake.seen[k];
  }
  s.lake.watches = clamp(Math.floor(+s.lake.watches || 0), 0, 99999);
  s.lake.dawns = clamp(Math.floor(+s.lake.dawns || 0), 0, 9999);
  if (typeof s.lake.lastDawn !== 'string') s.lake.lastDawn = '';
  s.story.finales = clamp(Math.floor(+s.story.finales || 0), 0, 9999);
  if (!s.adda || typeof s.adda !== 'object') s.adda = { songs: 0, evenings: 0, best: 0, lastDay: '' };
  s.adda.songs = clamp(Math.floor(+s.adda.songs || 0), 0, 99999);
  s.adda.evenings = clamp(Math.floor(+s.adda.evenings || 0), 0, 9999);
  s.adda.best = clamp(Math.floor(+s.adda.best || 0), 0, 100);
  if (typeof s.adda.lastDay !== 'string') s.adda.lastDay = '';
  if (!s.ghost || typeof s.ghost !== 'object') s.ghost = { trust: 0, nights: 0, talks: 0, gifts: 0, chapter: 0, met: 0, lastNight: '', bookmark: 0, nightTrust: 0 };
  s.ghost.trust = clamp(+s.ghost.trust || 0, 0, 100);
  for (const k of ['nights', 'talks', 'gifts']) s.ghost[k] = clamp(Math.floor(+s.ghost[k] || 0), 0, 99999);
  s.ghost.chapter = clamp(Math.floor(+s.ghost.chapter || 0), 0, 5);
  s.ghost.met = s.ghost.met ? 1 : 0;
  s.ghost.bookmark = s.ghost.bookmark ? 1 : 0;
  s.ghost.nightTrust = clamp(+s.ghost.nightTrust || 0, 0, 14);
  if (typeof s.ghost.lastNight !== 'string') s.ghost.lastNight = '';
  if (!s.critters || typeof s.critters !== 'object') s.critters = { trust: {}, feeds: 0, watches: 0, gifts: 0, watched: {}, lastDay: '' };
  if (!s.critters.trust || typeof s.critters.trust !== 'object') s.critters.trust = {};
  const critterIds = new Set(['ec', 'rr'].flatMap(campus =>
    CRITTER_ROSTER[campus].map(c => `${campus}:${c.kind}:${c.name.toLowerCase()}`)));
  // Run 83: trust used to be keyed without campus, so EC and RR namesakes
  // shared it. Migrate a legacy key to both namesakes rather than deleting
  // kindness the player already earned.
  for (const bag of [s.critters.trust, s.critters.watched]) {
    if (!bag || typeof bag !== 'object') continue;
    for (const k of Object.keys(bag)) {
      if (/^(squirrel|crow):/.test(k)) {
        for (const campus of ['ec', 'rr']) bag[`${campus}:${k}`] ??= bag[k];
        delete bag[k];
      }
    }
  }
  for (const k of Object.keys(s.critters.trust)) {
    if (!critterIds.has(k)) { delete s.critters.trust[k]; continue; }
    s.critters.trust[k] = clamp(+s.critters.trust[k] || 0, 0, 100);
    if (!s.critters.trust[k]) delete s.critters.trust[k];
  }
  for (const k of ['feeds', 'watches', 'gifts']) s.critters[k] = clamp(Math.floor(+s.critters[k] || 0), 0, 99999);
  if (!s.critters.watched || typeof s.critters.watched !== 'object') s.critters.watched = {};
  for (const k of Object.keys(s.critters.watched)) if (!critterIds.has(k) || typeof s.critters.watched[k] !== 'string') delete s.critters.watched[k];
  if (typeof s.critters.lastDay !== 'string') s.critters.lastDay = '';
  s.buzz = sanitizeBuzz(s.buzz);
  s.grove = sanitizeGrove(s.grove);
  s.wall = sanitizeWall(s.wall);
  s.radio = sanitizeRadio(s.radio);
  s.post = sanitizePost(s.post);
  s.kite = sanitizeKite(s.kite);
  s.fireflies = sanitizeFireflies(s.fireflies);
  s.parakeets = sanitizeParakeets(s.parakeets);
  s.rangoli = sanitizeRangoli(s.rangoli);
  s.shelf = sanitizeShelf(s.shelf);
  s.lost = sanitizeLost(s.lost);
  s.garden = sanitizeGarden(s.garden);
  s.stars = sanitizeStars(s.stars);
  s.shaping = sanitizeShaping(s.shaping);
  s.bench = sanitizeBench(s.bench);
  s.peacock = sanitizePeacock(s.peacock);
  s.tale = sanitizeTale(s.tale);
  s.maggi = sanitizeMaggi(s.maggi);
  s.xerox = sanitizeXerox(s.xerox);
  s.barber = sanitizeBarber(s.barber);
  s.tailor = sanitizeTailor(s.tailor);
  s.cobbler = sanitizeCobbler(s.cobbler);
  s.puncture = sanitizePuncture(s.puncture);
  s.watchman = sanitizeWatchman(s.watchman);
  s.parrot = sanitizeParrot(s.parrot);
  s.flower = sanitizeFlower(s.flower);
  s.puri = sanitizePuri(s.puri);
  s.paper = sanitizePaper(s.paper);
  s.chess = sanitizeChess(s.chess);
  s.coconut = sanitizeCoconut(s.coconut);
  s.cat = sanitizeCat(s.cat);
  s.balloon = sanitizeBalloon(s.balloon);
  s.pigeons = sanitizePigeons(s.pigeons);
  s.kulfi = sanitizeKulfi(s.kulfi);
  s.mehndi = sanitizeMehndi(s.mehndi);
  s.poet = sanitizePoet(s.poet);
  s.dosa = sanitizeDosa(s.dosa);
  s.cane = sanitizeCane(s.cane);
  s.bhutta = sanitizeBhutta(s.bhutta);
  s.fruit = sanitizeFruit(s.fruit);
  s.race = sanitizeRace(s.race);
  if (!s.dateCd || typeof s.dateCd !== 'object') s.dateCd = {};
  for (const k of Object.keys(s.dateCd)) {
    const until = +s.dateCd[k];
    if (!Number.isFinite(until) || until <= Date.now()) delete s.dateCd[k];
    else s.dateCd[k] = Math.min(until, Date.now() + 600000);
  }
  return s;
}

export function createGameplay(ctx) {
  const { scene, world, player, spatial, store, sound, ui } = ctx;
  const state = cleanState(store.get(SAVE_KEY, null));
  let saveT = 0;
  const save = (now = false) => {
    if (!now && saveT > 0) return;
    saveT = 4;
    store.set(SAVE_KEY, state);
  };

  // ---------- DOM (inside #hud, monochrome mono like the rest of the UI) ----------
  const hud = document.getElementById('hud');
  const root = document.createElement('div');
  root.className = 'gp';
  root.innerHTML = `
    <div class="gp-top">
      <div class="gp-cash" title="Wallet (P for phone)"></div>
      <div class="gp-attention" title="Security attention"></div>
      <div class="gp-bars">
        <label>HUN<i><u data-bar="hunger"></u></i></label>
        <label>THR<i><u data-bar="thirst"></u></i></label>
        <label>ENG<i><u data-bar="energy"></u></i></label>
        <label>WC<i><u data-bar="comfort"></u></i></label>
        <label>STA<i><u data-bar="stamina"></u></i></label>
        <label data-fuel-row hidden>FUEL<i><u data-bar="fuel"></u></i></label>
      </div>
    </div>
    <div class="gp-objective" hidden></div>
    <div class="gp-dialogue" hidden></div>
    <div class="gp-banner" hidden><small></small><b></b><span></span></div>
    <div class="gp-panel" hidden></div>`;
  hud.append(root);
  const el = {
    cash: root.querySelector('.gp-cash'),
    attention: root.querySelector('.gp-attention'),
    objective: root.querySelector('.gp-objective'),
    dialogue: root.querySelector('.gp-dialogue'),
    banner: root.querySelector('.gp-banner'),
    panel: root.querySelector('.gp-panel'),
    bars: Object.fromEntries([...root.querySelectorAll('[data-bar]')].map(b => [b.dataset.bar, b])),
  };

  let dialogueT = 0, bannerT = 0, hudT = 0;
  function say(text) { ui?.say?.(text); }
  function dialogue(who, text, seconds = 4.5) {
    el.dialogue.innerHTML = `<b>${esc(who)}</b><span>${esc(text)}</span>`;
    el.dialogue.hidden = false;
    dialogueT = seconds;
  }
  function banner(small, big, sub = '', seconds = 3.6) {
    el.banner.querySelector('small').textContent = small;
    el.banner.querySelector('b').textContent = big;
    el.banner.querySelector('span').textContent = sub;
    el.banner.hidden = false;
    el.banner.classList.remove('on'); void el.banner.offsetWidth; el.banner.classList.add('on');
    bannerT = seconds;
  }

  // ---------- world marker (mission / objective beacon) ----------
  const marker = new THREE.Group(); marker.name = 'gameplay-marker'; marker.visible = false;
  // A slim light shaft, not a slab: narrow, additive, fading with height so it marks the spot
  // GTA-style without washing out whatever stands behind it.
  const beamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vUv; void main(){ float a = pow(1.0 - vUv.y, 1.6) * 0.07; gl_FragColor = vec4(vec3(1.0, 0.97, 0.9), a); }',
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.3, 26, 16, 1, true), beamMat);
  beam.position.y = 13;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.35, 1.7, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false }),
  );
  ring.position.y = 0.12;
  const diamond = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.3),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthTest: true }),
  );
  diamond.position.y = 3.1;
  beam.renderOrder = 2; diamond.renderOrder = 3; // depth-tested: never a slab through buildings
  marker.add(beam, ring, diamond);
  scene.add(marker);
  function setMarker(x, z, label = '') {
    if (x == null) { marker.visible = false; return; }
    const y = spatial.groundAt(x, z, spatial.heightAt(x, z) + 2);
    marker.position.set(x, y, z);
    marker.visible = true;
  }

  // ---------- economy / stats ----------
  const cheats = new Set();
  // Creative is a sandbox (no needs, no security, no walls): rewards pause there
  // too, or the mission chain is just flying through markers for cash.
  const rewardsOff = () => cheats.size > 0 || !!player.creative;
  function earn(amount, why = '') {
    if (!amount) return 0;
    if (rewardsOff() && amount > 0) { say(player.creative ? 'Creative mode — no rewards' : 'Cheats active — no rewards'); return 0; }
    state.cash = clamp(state.cash + amount, 0, 999999);
    if (why) say(`${amount > 0 ? '+' : '−'}${inr(Math.abs(amount))} · ${why}`);
    save(); refreshHud(true);
    return amount;
  }
  function spend(amount) {
    if (state.cash < amount) return false;
    state.cash -= amount; save(); refreshHud(true);
    return true;
  }
  function gainXp(amount, why = '') {
    if (rewardsOff()) return;
    const before = state.level;
    state.xp += amount;
    state.level = clamp(1 + Math.floor(state.xp / 250), 1, 99);
    if (state.level > before) { banner('LEVEL UP', `Student level ${state.level}`, why); sound?.sting?.('level'); }
    save();
    return state.level > before; // callers whose own banner overwrites this one can carry the news
  }
  let boostT = 0, boostPower = 0;
  function applyNeeds(dt) {
    // Needs drain over a long session, not a punishing one: hunger empties in ~28 min of play.
    const moving = Math.hypot(player.vel?.x ?? 0, player.vel?.z ?? 0);
    const exert = player.vehicle ? 0.35 : clamp(moving / 6.4, 0, 1.4);
    state.hunger = clamp(state.hunger - dt * (0.045 + exert * 0.035), 0, 100);
    state.thirst = clamp(state.thirst - dt * (0.06 + exert * 0.05), 0, 100);
    state.energy = clamp(state.energy - dt * (0.028 + exert * 0.05), 0, 100);
    // Comfort (run 45): empties in ~45 min, sooner after food/drink (shops
    // knock it down as they fill the other bars). Washrooms restore it.
    state.comfort = clamp(state.comfort - dt * (0.032 + exert * 0.012), 0, 100);
    if (player.seat) state.energy = clamp(state.energy + dt * 0.55, 0, 100); // sitting recovers
    boostT = Math.max(0, boostT - dt);
    const low = Math.min(state.hunger, state.thirst, state.energy, state.comfort);
    const needMul = low < 12 ? 0.72 : low < 28 ? 0.86 : 1;
    player.statMul = player.statMul ?? { sprint: 1, drain: 1 };
    player.statMul.sprint = needMul * (boostT > 0 ? 1 + boostPower : 1);
    player.statMul.drain = (low < 28 ? 1.7 : 1) * (boostT > 0 ? 0.45 : 1);
    if (low < 12 && Math.random() < dt * 0.08) say(
      state.comfort <= Math.min(state.hunger, state.thirst, state.energy)
        ? `You need a washroom — every corridor floor has one${api.washroom?.nearestAny() ? `, nearest ~${Math.round(api.washroom.nearestAny().dist)} m` : ''}, follow the WASHROOM signs ${hint('F', '· Freshen up')}`
        : state.hunger <= state.thirst ? `You are starving — find a canteen ${hint('F', '· Interact')}` : `You are parched — find a drink ${hint('F', '· Interact')}`);
  }

  // refreshHud runs ~7x a second; writing identical DOM each time still invalidates layout on a tablet.
  const hudCache = {};
  const setHud = (key, apply, value) => { if (hudCache[key] !== value) { hudCache[key] = value; apply(value); } };
  function refreshHud(force = false) {
    setHud('cash', v => { el.cash.innerHTML = v; },
      `${inr(state.cash)}<small>LV ${state.level}${rewardsOff() ? ' · CHEATS' : ''}</small>`);
    const a = Math.round(state.attention);
    setHud('attention', v => { el.attention.textContent = v; el.attention.classList.toggle('on', a > 0); },
      a ? '★'.repeat(a) + '☆'.repeat(3 - a) : '');
    const bar = (k, pct, low) => setHud('bar:' + k, v => {
      el.bars[k].style.width = v.split('|')[0];
      el.bars[k].parentElement.parentElement.classList.toggle('low', low);
    }, `${pct.toFixed(0)}%|${low ? 1 : 0}`);
    for (const k of ['hunger', 'thirst', 'energy', 'comfort']) bar(k, state[k], state[k] < 25);
    const fv = player.vehicle;
    const fuelRow = root.querySelector('[data-fuel-row]');
    if (fuelRow) setHud('fuelRow', v => { fuelRow.hidden = v; }, !(fv && fv.tank));
    if (fv && fv.tank && el.bars.fuel) {
      // bar() writes width from the cached string; strip the low flag back off.
      setHud('bar:fuel', v => {
        el.bars.fuel.style.width = v.split('|')[0];
        el.bars.fuel.parentElement.parentElement.classList.toggle('low', fv.fuel < 0.18);
      }, `${clamp(fv.fuel * 100, 0, 100).toFixed(0)}%|${fv.fuel < 0.18 ? 1 : 0}`);
    }
    const sta = player.stamina ?? 100;
    setHud('bar:stamina', v => {
      el.bars.stamina.style.width = v.split('|')[0];
      el.bars.stamina.parentElement.parentElement.classList.toggle('low', sta < 25);
    }, `${clamp(sta, 0, 100).toFixed(0)}%|${sta < 25 ? 1 : 0}`);
    if (force) hudT = 0;
  }

  // Panel plumbing shared by shops / talk / phone. World keeps running (GTA-style);
  // player input is parked while a panel is open so WASD does not walk you away.
  let panelKind = null, panelRestore = true;
  const panelCloseHooks = []; // modules that own panel state (exam) hear about x/Esc/F closes
  // onPick(act, dataset, button) hears every button but the closing ones; act is its data-act.
  function openPanel(kind, html, onPick) {
    panelKind = kind;
    el.panel.innerHTML = '<button class="gp-close" data-close aria-label="Close">×</button>' + html;
    el.panel.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.close != null) closePanel(); else onPick?.(b.dataset.act, b.dataset, b);
    };
    el.panel.hidden = false;
    panelRestore = player.enabled;
    player.enabled = false;
    player.keys?.clear?.();
    document.exitPointerLock?.();
    setMouseCapture(false); // shop/phone/talk panels always show the cursor (iPad has no lock to exit)
  }
  function closePanel() {
    if (!panelKind) return;
    const kind = panelKind;
    panelKind = null;
    el.panel.hidden = true;
    el.panel.innerHTML = '';
    if (ctx.getMode?.() === 'play') player.enabled = true;
    else player.enabled = panelRestore;
    for (const fn of panelCloseHooks) fn(kind);
    dispatchEvent(new Event('pes:recapture')); // back into play: hide the cursor again (ui.js guards mode/panels)
  }

  el.panel.addEventListener('click', e => { if (e.target.closest('.gp-close')) closePanel(); });
  // Objective refreshers run on timers (next-mission 1/s, mission/cricket
  // 4/s) and usually rebuild the identical string; rewriting innerHTML each
  // time is pure DOM churn/layout invalidation on a tablet (run 26: 6
  // identical rewrites in 6 idle seconds, 33 in 8 s of cricket). Guard here
  // so every caller benefits; a changed string (distance, score) still writes.
  let objectiveHtml;
  const api = {
    state, cheats, rewardsOff, earn, spend, gainXp, say, dialogue, banner, setMarker,
    place: name => placePoint(world, name),
    campus: CAMPUS.id,
    get panelOpen() { return !!panelKind; },
    get panelKind() { return panelKind; },
    openPanel, closePanel, save, refreshHud, inr,
    onPanelClose: fn => panelCloseHooks.push(fn),
    get objective() { return objectiveHtml; },
    setObjective(html) {
      const next = html ?? '';
      if (next === objectiveHtml) return;
      objectiveHtml = next;
      el.objective.hidden = !next;
      el.objective.innerHTML = next;
    },
    modules: [],
    register(name, mod) { api[name] = mod; api.modules.push(mod); return mod; },
    boost(seconds, power) { boostT = Math.max(boostT, seconds); boostPower = Math.max(boostPower, power); },
    get boostT() { return boostT; },
    /** Per-frame tick from main. mode: title/play/paused/spectate/look. */
    update(dt, mode) {
      saveT = Math.max(0, saveT - dt);
      if (mode === 'play' && !player.creative) applyNeeds(dt);
      if (dialogueT > 0 && (dialogueT -= dt) <= 0) el.dialogue.hidden = true;
      if (bannerT > 0 && (bannerT -= dt) <= 0) { el.banner.hidden = true; el.banner.classList.remove('on'); }
      if (marker.visible) {
        const t = performance.now() / 1000;
        diamond.rotation.y = t * 2.4;
        diamond.position.y = 3.1 + Math.sin(t * 2.2) * 0.28;
        const s = 1 + Math.sin(t * 3) * 0.07;
        ring.scale.set(s, 1, s);
        beam.material.opacity = 0.13 + Math.sin(t * 2) * 0.04;
      }
      hudT -= dt;
      if (hudT <= 0) { hudT = 0.15; refreshHud(); }
      for (const m of api.modules) m.update?.(dt, mode);
    },
  };
  const deps = { ...ctx, api, state, save, spend, say, dialogue, banner, openPanel, closePanel, place: api.place,
    dialogueBusy: () => dialogueT > 0 }; // ambient systems yield the dialogue lane instead of stomping it
  // ---------- petrol pumps / refuelling ----------
  const stations = (world.canopies ?? []).filter(c => c.id === 'hp-beratena' || c.id === 'iocl-ec').map(c => {
    const xs = c.pts.map(q => q[0]), zs = c.pts.map(q => q[1]);
    const x = (Math.min(...xs) + Math.max(...xs)) / 2, z = (Math.min(...zs) + Math.max(...zs)) / 2;
    const w = Math.max(...xs) - Math.min(...xs);
    return { id: c.id, name: c.name, x, z,
      dispensers: [-w / 4, w / 4].flatMap(u => [[x + u, z - 1.9], [x + u, z + 1.9]]) };
  });
  // The attendant's hose: a sagging line from the nearest dispenser to the tank while filling.
  const hoseGeo = new THREE.BufferGeometry();
  hoseGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(16 * 3), 3));
  const hose = new THREE.Line(hoseGeo, new THREE.LineBasicMaterial({ color: '#1c1c1e' }));
  hose.visible = false; hose.frustumCulled = false; hose.name = 'fuel-hose';
  scene.add(hose);
  let lowFuelWarned = false;
  const fuel = {
    stations, PRICE: { petrol: 111.68, diesel: 99.56 },
    nearest() {
      const v = player.vehicle;
      if (!v || !v.tank || v.fly) return null; // no refuelling a hovering vehicle; toggling fly mid-fill cancels via this
      let best = null;
      for (const st of stations) {
        if (Math.abs(v.y - spatial.heightAt(st.x, st.z)) > 4) continue; // nor from the flyover above the forecourt
        const d = Math.hypot(st.x - v.x, st.z - v.z);
        if (d < 36 && (!best || d < best.d)) best = { ...st, d }; // generous: anywhere on the forecourt or its entry
      }
      return best;
    },
    price(v = player.vehicle) { return v?.m.bus ? fuel.PRICE.diesel : fuel.PRICE.petrol; },
    open() {
      const st = fuel.nearest(), v = player.vehicle;
      if (!st || !v) return false;
      const price = fuel.price(v), space = (1 - v.fuel) * v.tank, fullCost = Math.ceil(space * price);
      openPanel('fuel', `
        <h3>${esc(st.name)}</h3>
        <p class="gp-sub">${v.m.bus ? 'Diesel' : 'Petrol'} ${inr(price)}/L · tank ${Math.round(v.fuel * 100)}% · ${space.toFixed(1)} L to full</p>
        <button data-fuel="100"><span>₹100</span><small>${(100 / price).toFixed(2)} L</small></button>
        <button data-fuel="300"><span>₹300</span><small>${(300 / price).toFixed(2)} L</small></button>
        <button data-fuel="full"><span>Fill the tank</span><small>${inr(fullCost)}</small></button>
        <button data-close><span>Not now</span><small>Esc</small></button>`, (_, d) => {
        if (d.fuel) { fuel.refuel(d.fuel === 'full' ? fullCost : +d.fuel); closePanel(); }
      });
      return true;
    },
    filling: null,
    refuel(rupees) {
      const v = player.vehicle;
      if (!v || !v.tank || !fuel.nearest() || fuel.filling) return 0;
      const price = fuel.price(v);
      const litres = Math.min((1 - v.fuel) * v.tank, rupees / price, state.cash / price);
      if (litres <= 0.01) { say(state.cash < 10 ? 'Not enough cash to refuel — earn some cash first' : 'Tank is already full'); return 0; }
      const cost = Math.round(litres * price);
      if (!spend(cost)) { say('Not enough cash to refuel'); return 0; }
      // Timed fill: the attendant hooks the hose up and the gauge climbs (~2.4 L/s),
      // instead of the old instant fill. Cash is taken up front, as at a real pump.
      fuel.filling = { v, litres, cost, from: v.fuel, to: Math.min(1, v.fuel + litres / v.tank),
        t: 0, dur: Math.max(1.2, litres / 2.4) };
      lowFuelWarned = false;
      dialogue('Pump attendant', `Filling ${litres.toFixed(1)} litres… stay seated.`, 3);
      sound?.blip?.('cash');
      refreshHud(true);
      return litres;
    },
    update(dt = 0) {
      if (fuel.filling) {
        const f = fuel.filling;
        // "Stay seated" was advice, not a rule: driving off (or dismounting)
        // kept filling the tank remotely, hose frozen on screen. Cancel and
        // refund the litres not yet delivered.
        if (player.vehicle !== f.v || Math.abs(f.v.v ?? 0) > 1.2 || !fuel.nearest()) {
          const delivered = Math.max(0, (f.v.fuel - f.from) * f.v.tank);
          const refund = Math.max(0, Math.round(f.cost - delivered * fuel.price(f.v)));
          if (refund) { state.cash = clamp(state.cash + refund, 0, 999999); save(); }
          fuel.filling = null;
          hose.visible = false;
          dialogue('Pump attendant', `Hose off! ${delivered.toFixed(1)} litres in${refund ? `, ${inr(refund)} refunded` : ''}.`, 4);
          refreshHud(true);
          return;
        }
        f.t += dt;
        const st = fuel.nearest();
        if (st) {
          let best = null, bd = 1e9;
          for (const [dx, dz] of st.dispensers) { const d = Math.hypot(dx - f.v.x, dz - f.v.z); if (d < bd) { bd = d; best = [dx, dz]; } }
          const pos = hoseGeo.attributes.position;
          const gy = spatial?.groundAt ? spatial.groundAt(best[0], best[1]) : f.v.y;
          for (let i = 0; i < 16; i++) {
            const t = i / 15;
            pos.setXYZ(i,
              best[0] + (f.v.x - best[0]) * t,
              gy + 1.25 + (f.v.y + 0.85 - gy - 1.25) * t - Math.sin(Math.PI * t) * 0.45,
              best[1] + (f.v.z - best[1]) * t);
          }
          pos.needsUpdate = true;
          hose.visible = true;
        }
        const k = Math.min(1, f.t / f.dur);
        f.v.fuel = f.from + (f.to - f.from) * k;
        refreshHud(true);
        if (k >= 1) {
          fuel.filling = null;
          hose.visible = false;
          dialogue('Pump attendant', `${f.litres.toFixed(1)} litres, ${inr(f.cost)}. Tank at ${Math.round(f.v.fuel * 100)}%. Drive safe!`, 4);
          sound?.blip?.('cash');
        }
      }
      const v = player.vehicle;
      if (v?.tank && v.fuel < 0.15 && !lowFuelWarned) {
        lowFuelWarned = true;
        say(v.fuel <= 0 ? 'Tank empty — limp power only. Find a petrol pump!' : 'Low fuel — HP near Beratena Agrahara, Indian Oil south of Electronic City metro');
      }
      if (!v?.tank || v.fuel > 0.3) lowFuelWarned = false;
    },
  };
  api.register('fuel', fuel);
  api.register('shops', createShops(deps));
  api.register('social', createSocial(deps));
  api.register('lunch', createLunch(deps));
  api.register('missions', createMissions(deps));
  api.register('saves', createSaves({ ...deps, cleanState, freshState }));
  api.register('cricket', createCricket(deps));
  api.register('zombie', createZombie(deps));
  api.register('academics', createAcademics(deps));
  api.register('seminar', createSeminar(deps));
  api.register('dating', createDating(deps));
  api.register('washroom', createWashroom(deps));
  api.register('hoops', createHoops(deps));
  api.register('badminton', createBadminton(deps));
  api.register('tabletennis', createTableTennis(deps));
  api.register('carrom', createCarrom(deps));
  api.register('animals', createAnimals(deps));
  api.register('muse', createMuse(deps));
  api.register('life', createLife(deps));
  api.register('street', createStreet(deps));
  api.register('story', createStory(deps));
  api.register('lake', createLake(deps));
  api.register('adda', createAdda(deps));
  api.register('ghost', createGhost(deps));
  api.register('critters', createCritters(deps));
  api.register('buzz', createBuzz(deps));
  api.register('grove', createGrove(deps));
  api.register('wall', createWall(deps));
  api.register('radio', createRadio(deps));
  api.register('post', createPostbox(deps));
  api.register('kite', createKite(deps));
  api.register('fireflies', createFireflies(deps));
  api.register('parakeets', createParakeets(deps));
  api.register('rangoli', createRangoli(deps));
  api.register('shelf', createShelf(deps));
  api.register('lost', createLost(deps));
  api.register('garden', createGarden(deps));
  api.register('stars', createStars(deps));
  api.register('shaping', createShaping(deps));
  api.register('bench', createBench(deps));
  api.register('peacock', createPeacock(deps));
  api.register('tale', createTale(deps));
  api.register('maggi', createMaggi(deps));
  api.register('xerox', createXerox(deps));
  api.register('barber', createBarber(deps));
  api.register('tailor', createTailor(deps));
  api.register('cobbler', createCobbler(deps));
  api.register('puncture', createPuncture(deps));
  api.register('watchman', createWatchman(deps));
  api.register('parrot', createParrot(deps));
  api.register('flower', createFlower(deps));
  api.register('puri', createPuri(deps));
  api.register('paper', createPaper(deps));
  api.register('chess', createChess(deps));
  api.register('coconut', createCoconut(deps));
  api.register('cat', createCat(deps));
  api.register('balloon', createBalloon(deps));
  api.register('pigeons', createPigeons(deps));
  api.register('kulfi', createKulfi(deps));
  api.register('mehndi', createMehndi(deps));
  api.register('poet', createPoet(deps));
  api.register('dosa', createDosa(deps));
  api.register('cane', createCane(deps));
  api.register('bhutta', createBhutta(deps));
  api.register('fruit', createFruit(deps));
  if (CAMPUS.id === CIRCUIT.campus) api.register('race', createRace(deps));
  api.register('phone', createPhone(deps));
  refreshHud(true);
  return api;
}
