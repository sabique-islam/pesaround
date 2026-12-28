// What F does, in one place. The F key, the prompt and the touch button all read fkey(), so they can't disagree.
// Every row looks round and answers { prompt, label, act }, or nothing. The first to answer gets F.
// Asking changes nothing: only act() does. An empty label leaves the touch button off.
import { nearestHangout } from './interplay.js';
import { touchMode } from './touch.js';

const F = '<kbd>F</kbd>';
const tap = (touch, keys) => touchMode() ? touch : keys;

/** Badminton and table tennis: the same match, another way to hit. */
const racket = (game, hit, keys) => {
  if (!game?.active) return null;
  const { phase } = game, act = () => game.swing();
  if (phase === 'serve') return game.wait <= 0 && game.score.server === 'player'
    ? { prompt: tap('Tap to serve', `${F}Serve — A/D picks the corner`), label: 'Serve', act }
    : { prompt: 'Get ready…', label: '', act };
  if (phase === 'rally') return { prompt: tap(`Tap to ${hit} · stick aims`, `${F}${keys}`), label: 'Hit', act };
  return { prompt: phase === 'done' ? 'Match over' : 'Point — resetting…', label: '', act };
};

// While something is running, F belongs to it.
const RUNNING = [
  ({ api }) => api.panelOpen && { prompt: '<kbd>Esc</kbd>Close', label: '', act: () => api.closePanel() },
  ({ api: { cricket } }) => cricket?.active && { label: 'Swing', act: () => cricket.swing(),
    prompt: cricket.phase === 'delivery' ? tap('Swing · stick side/loft/block', '<kbd>Space</kbd>Swing · A/D side · W loft · S block')
      : '<kbd>E</kbd>Walk off' },
  ({ api: { hoops } }) => {
    if (!hoops?.active) return null;
    const act = () => hoops.press();
    if (hoops.phase === 'charging') return { prompt: tap('Tap again to shoot', `${F}Shoot — release on the power`), label: 'Shoot', act };
    if (hoops.phase !== 'ready') return { prompt: '<kbd>E</kbd>Walk off', label: '', act };
    return hoops.wait > 0 ? { prompt: 'Settle at the spot…', label: '', act }
      : { prompt: tap('Tap to charge the shot', `${F}Charge the shot`), label: 'Charge', act };
  },
  ({ api }) => racket(api.badminton, 'hit', 'Hit · A/D aim · W clear · S drop · Shift smash'),
  ({ api }) => racket(api.tabletennis, 'hit after the bounce', 'Hit after the bounce · A/D aim · W drive · S chop · Shift smash'),
  ({ api: { carrom } }) => {
    if (!carrom?.active) return null;
    const act = () => carrom.press();
    if (carrom.score.turn !== 'player') return { prompt: 'Their shot…', label: '', act };
    if (carrom.phase === 'charging') return { prompt: tap('Tap again to flick', `${F}Flick — release on the power`), label: 'Flick', act };
    if (carrom.phase === 'aim') return { label: 'Charge', act,
      prompt: tap('Stick aims/slides · tap to charge', `<kbd>A/D</kbd>Aim · <kbd>W/S</kbd>Slide striker · ${F}Charge`) };
    return { prompt: carrom.phase === 'done' ? 'Board over' : 'Coins rolling…', label: '', act };
  },
  ({ api: { seminar } }) => seminar?.active && { label: 'Note', act: () => seminar.note(),
    prompt: seminar.state?.noteWindow ? `${F}Write that down!` : 'Guest talk — listen for the point' },
  ({ api: { adda } }) => {
    if (!adda?.active) return null;
    const beat = `Clap on the beat · ${adda.judgement || 'listen for the guitar'}`;
    return { label: 'Clap', act: () => adda.press(),
      prompt: adda.song ? tap(beat, `${F}${beat} · <kbd>E</kbd>step out`) : 'Evening adda — next song soon' };
  },
  ({ api: { kite } }) => kite?.active && { label: 'Tug', act: () => kite.tug(),
    prompt: tap('Interact tugs · stick banks/reels', `${F}Tug · <kbd>A/D</kbd>bank · <kbd>W/S</kbd>reel · <kbd>E</kbd>reel in`) },
  ({ api: { academics } }) => academics?.studying && { prompt: `${F}Refocus when distracted`, label: 'Refocus', act: () => academics.refocus() },
  ({ api, player }) => player.seat && (api.seminar?.near()
    ? { prompt: `${F}Guest talk in the sem hall`, label: 'Seminar', act: () => api.seminar.open() }
    : { prompt: `${F}Study / sit an exam`, label: 'Study', act: () => api.academics?.open() }),
  ({ api: { washroom } }) => washroom?.active && { prompt: 'Short break — freshening up…', label: 'Cut break short', act: () => washroom.use() },
  ({ api: { washroom } }) => washroom?.nearest() && { prompt: `${F}Washroom — short break, freshen up`, label: 'Washroom break', act: () => washroom.use() },
  ({ metro, player }) => metro?.action(player),
];

/** Muse is a person, not a generic student menu. But standing on her mat with her 3 m off, F means the corner: closer wins
 * (run 74, else the corner is unreachable while she follows you to it). */
const museCorner = ({ api: { muse } }) => {
  const corner = muse?.cornerNearest(), her = muse?.nearest();
  return corner && (!her || corner.d <= her.d) &&
    { prompt: `${F}Muse's corner — her notes, her things`, label: "Muse's corner", act: () => muse.openCorner() };
};

// People and things to walk up to. What stands at arm's length comes before the shops and mission givers, who reach 9 to 18 m.
const AROUND = [
  // Nila: within 3.6 m at night, you came slowly for her, so she outranks the library cat.
  ({ api: { ghost } }) => ghost?.nearest() && { prompt: `${F}Nila — the night librarian, speak softly`, label: 'Nila — speak softly', act: () => ghost.interact() },
  // A lost thing's owner waiting for the hand-back outranks a dog at your feet
  // (run 104: Biscuit claimed F at the Mini Canteen owner spot and the return never opened).
  ({ api: { lost } }) => lost?.nearest()?.kind === 'owner' &&
    { prompt: `${F}${lost.promptText()}`, label: 'Return the lost thing', act: () => lost.interact() },
  ({ api: { animals } }) => {
    const a = animals?.nearest()?.a;
    if (!a) return null;
    const act = () => animals.interact(), verb = animals.foodInBag() ? 'Feed' : 'Pet';
    return animals.fetchOffer() ? { prompt: `${F}Throw the stick for ${a.name}`, label: `Throw stick · ${a.name}`, act }
      : { prompt: `${F}${verb} ${a.name} — ${a.kind === 'cat' ? 'campus cat' : 'campus dog'}, ${a.placeName}`, label: `${verb} ${a.name}`, act };
  },
  museCorner,
  ({ api }) => {
    const hangout = nearestHangout(api);
    return hangout && { prompt: `${F}${hangout.it.promptText()}`, label: hangout.label, act: () => hangout.it.interact() };
  },
  ({ api: { muse } }) => muse?.nearest() && { prompt: `${F}Muse — ${muse.whereabouts()}, ${muse.mood()}`, label: 'Talk · Muse', act: () => muse.open() },
  ({ api: { street } }) => {
    const hit = street?.nearest(), act = () => street.interact();
    return hit && (hit.kind === 'cow' ? { prompt: `${F}Greet ${street.cow.name} — the road is hers`, label: `Greet ${street.cow.name}`, act }
      : { prompt: `${F}${street.stall.name} — kadak chai, bun nippat`, label: 'Chai stall', act });
  },
  ({ api: { lake } }) => lake?.nearest('watcher') && { prompt: `${F}${lake.watcher.name} — the lake's birds`, label: 'Birdwatcher', act: () => lake.interact() },
  ({ api: { adda } }) => {
    const hit = adda?.nearest();
    return hit && { prompt: `${F}Join the evening adda${hit.title ? ` — “${hit.title}”` : ''}`, label: 'Join adda', act: () => adda.join() };
  },
  ({ api: { critters } }) => {
    const c = critters?.nearest()?.c;
    if (!c) return null;
    const food = critters.foodInBag();
    return { prompt: `${F}${food ? 'Feed' : 'Watch quietly —'} ${c.name} the ${c.kind}, ${c.placeName}`, label: `${food ? 'Feed' : 'Watch'} ${c.name}`, act: () => critters.interact() };
  },
  ({ api: { grove } }) => {
    const t = grove?.nearest()?.t;
    return t && { prompt: `${F}${grove.promptFor(t)}`, label: `${t.planted ? 'Water' : 'Plant'} ${t.name}`, act: () => grove.interact() };
  },
  ({ api: { wall } }) => wall?.nearest() && { prompt: `${F}The Chalk Wall — read, chalk your line`, label: 'Chalk Wall', act: () => wall.interact() },
  ({ api: { radio } }) => radio?.nearest() && { prompt: `${F}Campus Radio — request a song, dedicate it`, label: 'Campus Radio', act: () => radio.interact() },
  ({ api: { shops } }) => {
    const shop = shops.nearest()?.shop;
    return shop && { prompt: `${F}${shop.name} — food & drinks`, label: shop.name, act: () => shops.open(shop) };
  },
  ({ api: { missions } }) => {
    const giver = missions.nearestGiver();
    return giver && { prompt: `${F}Start mission: ${giver.def.title}`, label: 'Mission', act: () => missions.start(giver.def.id) };
  },
  ({ api: { cricket } }) => cricket?.nearest() && { prompt: `${F}Play cricket — chase 36 off 12`, label: 'Cricket', act: () => cricket.start() },
  ({ api: { hoops } }) => hoops?.nearest() && { prompt: `${F}Play hoops — ten shots, free throw to half-court`, label: 'Hoops', act: () => hoops.start() },
  ({ api: { badminton } }) => badminton?.nearest() && { prompt: `${F}Play badminton — singles, first to 11`, label: 'Badminton', act: () => badminton.start() },
  ({ api: { tabletennis } }) => tabletennis?.nearest() && { prompt: `${F}Play table tennis — singles, first to 11`, label: 'Table tennis', act: () => tabletennis.start() },
  ({ api: { carrom } }) => carrom?.nearest() && { prompt: `${F}Play carrom — you are white, queen is 3 with a cover`, label: 'Carrom', act: () => carrom.start() },
];

// The last to be asked: these reach furthest, or are all round you.
const FAR = [
  ({ api: { social } }) => {
    const p = social.nearestStudent()?.p;
    return p && { prompt: `${F}Talk to ${p.name}`, label: `Talk · ${p.name.split(' ')[0]}`, act: () => social.openTalk(p) };
  },
  ({ api: { lake } }) => lake?.nearest('shore') && { prompt: `${F}Watch the shore birds — quietly, now`, label: 'Watch birds', act: () => lake.interact() },
];

/** Riding or driving, F is for the race and the petrol pump. */
function atTheWheel({ api, player, say }) {
  if (api.race?.nearest()) return { prompt: `${F}Race the Hosur Road Loop`, label: 'Start race', act: () => api.race.startRace() };
  const pump = api.fuel?.nearest();
  if (!pump) return null;
  const stopped = Math.abs(player.vehicle.v) < 3;
  const act = stopped ? () => api.fuel.open() : () => say?.(`Stop beside a dispenser at ${pump.name}, then press F to refuel`);
  if (api.fuel.filling) return { prompt: `Fuelling at ${pump.name}…`, label: '', act };
  return stopped ? { prompt: `${F}Refuel at ${pump.name}`, label: 'Refuel', act } : { prompt: `Stop at ${pump.name} to refuel`, label: '', act };
}

const first = (rows, world) => {
  for (const row of rows) {
    const it = row(world);
    if (it) return it;
  }
  return null;
};

/** What F does right now, as { prompt, label, act }, or null. `world` is { api, player, metro, say }. */
export function fkey(world) {
  if (world.player.flying) return null;
  if (world.player.vehicle) return atTheWheel(world);
  const it = first(RUNNING, world) ?? first(AROUND, world);
  if (it) return it;
  const far = first(FAR, world);
  // In the sem hall the prompt speaks for E instead: the talk starts once you sit down.
  return world.api.seminar?.atVenue() ? { label: '', ...far, prompt: '<kbd>E</kbd>Sit — guest talk in the sem hall' } : far;
}
