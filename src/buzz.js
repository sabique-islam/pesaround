// Campus buzz (run 84, god mandate: "gossip/reputation that spreads") —
// the campus talks about you. Your deeds are already counted by the systems
// that own them (animals fed, missions done, exams sat, fines paid…); buzz
// listens to those counters, and when a deed crosses a threshold it becomes
// a rumour. Rumours spread student to student over the next hours of campus
// life — whisper, then campus talk, then legend — and you overhear your own
// story being told by people who were not there, slightly embellished, the
// way real campus lore works. A legend earns a title the campus knows you
// by. Kindness and menace both travel; security's favourite headache is as
// famous as the friend of every stray.
//
// No invasive hooks: buzz polls the existing state counters and adopts a
// baseline on first sight, so an old save's history does not erupt into
// twelve rumours at once — only what you do from now on becomes talk.
import { clamp, dayKeyOf, esc } from './util.js';

// count(state) reads the owning system's counter. at: deed counts that start
// a fresh chapter of the rumour. lines: [whisper, campus talk, legend].
export const DEEDS = [
  { id: 'feeds', at: [1, 5, 12, 25], title: 'Friend of Every Stray',
    count: s => (s.animals?.feeds ?? 0) + (s.critters?.feeds ?? 0),
    lines: ['Someone has been feeding the campus dogs. Proper food, not just biscuits.',
      'The dogs wait for one particular student now. You should see the greeting committee.',
      'Friend of every stray, that one. The crows bring them shiny things. I am not even joking.'] },
  { id: 'kindhands', at: [3, 12, 30, 60], title: 'The Dogs Know Your Step',
    count: s => (s.animals?.pets ?? 0) + (s.street?.cowPets ?? 0),
    lines: ['Biscuit leaned on somebody today. Full weight. That is a whole personality verdict.',
      'The cats allow one student to exist near them. The rest of us are furniture with shoes.',
      'The dogs know that step. Ears up before the corner even turns.'] },
  { id: 'missions', at: [1, 4, 9, 16], title: 'The One Who Shows Up',
    count: s => (s.missionsDone?.length ?? 0),
    lines: ['Somebody actually helped with that thing nobody wanted to do. Voluntarily.',
      'Whenever something needs doing on this campus, one name keeps coming up.',
      'The one who shows up. That is the whole reputation and it is enough.'] },
  { id: 'exams', at: [1, 3, 6, 10], title: 'Notes Circle Royalty',
    count: s => (s.academics?.exams ?? 0) + (s.academics?.bestGrade === 'S' ? 2 : 0),
    lines: ['Someone walked out of that exam smiling. Smiling. In internals week.',
      'Their notes are being forwarded with annotations now. Three batches deep, soon.',
      'Notes circle royalty. Page four of their PDF has lore.'] },
  { id: 'table', at: [1, 4, 9, 16], title: "Everyone's Favourite Table",
    count: s => (s.lunches ?? 0) + (s.dating?.dates ?? 0),
    lines: ['That table at the food court was laughing for a full hour. A full hour.',
      'Lunch plans form around one person now. The group chat just asks where they are sitting.',
      "Everyone's favourite table is wherever they sit. Science cannot explain it. Lunch can."] },
  { id: 'songs', at: [1, 4, 9, 16], title: 'Voice of the Dusk Circle',
    count: s => (s.adda?.songs ?? 0),
    lines: ['The dusk circle sounded good last evening. Somebody was carrying the chorus.',
      'People time their evening walk past the adda now. For the singing, officially.',
      'Voice of the dusk circle. When the lamps come on, that is who you hear first.'] },
  { id: 'joins', at: [1, 4, 9, 16], title: 'Fest Crew, Officially',
    count: s => (s.life?.joins ?? 0),
    lines: ['Somebody new got handed a banner brush and strong opinions about lettering.',
      'Fest prep, club day, match day — same face, helping. The campus notices that.',
      'Fest crew, officially. There is probably a small statue planned. Very small.'] },
  { id: 'wins', at: [1, 4, 9, 16], title: 'Games Room Menace',
    count: s => (s.badminton?.wins ?? 0) + (s.tabletennis?.wins ?? 0) + (s.carrom?.wins ?? 0),
    lines: ['The games room has a new problem. Polite, smiling, unbeatable problem.',
      'Nobody wants the first game against them any more. Second game, also no.',
      'Games room menace. The carrom queen fears one striker on this campus.'] },
  { id: 'lake', at: [2, 6, 14, 28], title: 'Dawn Chorus Regular',
    count: s => (s.lake?.watches ?? 0) + (s.lake?.dawns ?? 0) * 2,
    lines: ['Someone was at the lake at dawn. Voluntarily. With binoculars energy.',
      'The birdwatcher has a protégé now. The egrets have opinions about it.',
      'Dawn chorus regular. The lake at 6 a.m. knows that silhouette.'] },
  { id: 'nightlibrary', at: [1, 3, 6, 10], title: 'The Night Library Regular',
    count: s => (s.ghost?.talks ?? 0),
    lines: ['Somebody stays in the library very late. The night staff have noticed.',
      'They talk like the stacks talk back. Honestly? Maybe the stacks do.',
      'The night library regular. If the lamps flicker, it is probably just saying hello.'] },
  { id: 'chai', at: [2, 6, 14, 28], title: 'Order Memorised at the Stall',
    count: s => (s.street?.chais ?? 0),
    lines: ['The chai stall started one order before it was even asked for today.',
      'Regular enough that the stall keeps their glass aside. That is citizenship.',
      'Order memorised at the stall. In this neighbourhood, that is a title of nobility.'] },
  { id: 'stunts', at: [1, 4, 9, 16], title: 'The Flyover Legend',
    count: s => (s.stunts ?? 0),
    lines: ['Did you see that jump near the flyover? Security saw it. Security is still talking.',
      'The two-wheeler parking lot has a legend now and it has a number plate.',
      'The flyover legend. Traffic slows down just to watch, which is its own problem.'] },
  { id: 'grove', at: [1, 5, 12, 25], title: 'Planter of Shade',
    count: s => (s.grove?.planted ?? 0) * 3 + (s.grove?.waters ?? 0) + (s.grove?.shade ?? 0) * 4,
    lines: ['Somebody planted a sapling by the plaza and actually came back to water it.',
      'That young tree has a name and a person. The person waters it like a ritual.',
      'Planter of shade, that one. Half the adda spots of the future are their doing.'] },
  { id: 'radio', at: [1, 3, 7, 14], title: 'Voice on the Air',
    count: s => (s.radio?.requests ?? 0) + (s.radio?.dedications ?? 0),
    lines: ['Somebody dedicated a song on Campus Radio today and the whole plaza went quiet for it.',
      'That voice on the speakers has a name now. People hum their requests in the canteen queue.',
      'Voice on the air. The RJ keeps their slot warm and the dogs sit up when it plays.'] },
  { id: 'fireflies', at: [1, 3, 7, 14], title: 'Keeper of Small Lights',
    count: s => (s.fireflies?.wishes ?? 0),
    lines: ['Somebody was standing very still by the theatre stones at dusk. The fireflies approved.',
      'A jar of lights rose over the grove last night. Half the hostel saw the wish go up.',
      'Keeper of small lights, that one. Minnu the firefly has a person now.'] },
  { id: 'parakeets', at: [1, 4, 10, 20], title: 'Keeper of the Green Hours',
    count: s => (s.parakeets?.feeds ?? 0) + (s.parakeets?.watches ?? 0),
    lines: ['Somebody was at the roost tree at dawn with grain. Mithu the parakeet has opinions, all good.',
      'The parakeets come down lower for one person now. The whole library steps watch it happen.',
      'Keeper of the green hours. Dawn and dusk, that one is there, and the sky comes down green for them.'] },
  { id: 'rangoli', at: [1, 4, 10, 20], title: 'Keeper of the Threshold',
    count: s => (s.rangoli?.helped ?? 0) + (s.rangoli?.marigolds ?? 0),
    lines: ['Somebody was at the plaza before dawn, powder on their hands. The rangoli got finished.',
      'The outer ring has a regular now. First-years photograph the circle and ask whose ring that is.',
      'Keeper of the threshold, that one. The campus wakes up to colour because they were there first.'] },
  { id: 'shelf', at: [1, 4, 10, 20], title: 'Keeper of the Shelf',
    count: s => (s.shelf?.taken ?? 0) + (s.shelf?.left ?? 0),
    lines: ['Somebody took the face-out book from the swap shelf. It will come back read — it always does, for them.',
      'The Book-Swap Shelf has a regular. Pencil notes inside the covers, books back on time, next reader provided for.',
      'Keeper of the shelf, that one. Half the library steps is reading what they returned.'] },
  { id: 'lost', at: [1, 4, 10, 20], title: 'Finder of Lost Things',
    count: s => (s.lost?.returned ?? 0) + (s.lost?.left ?? 0),
    lines: ['Somebody signed the Lost & Found register and carried a stranger\'s umbrella home. The owner cried a little.',
      'The Lost & Found box has a regular. Things go in lost and come out found, and one person is why.',
      'Finder of lost things, that one. Half the campus is wearing, carrying or reading what they brought back.'] },
  { id: 'garden', at: [1, 4, 10, 20], title: 'Keeper of the Beds',
    count: s => (s.garden?.harvests ?? 0) + (s.garden?.planted ?? 0),
    lines: ['Somebody planted a bed behind the mess. Four days from now, dinner.',
      'The Mess Garden has a regular. Watering can, rolled sleeves, tomatoes with a waiting list.',
      'Keeper of the beds, that one. Half the sambar on campus started as their seed.'] },
  { id: 'stars', at: [1, 4, 10, 20], title: 'Keeper of the Night Sky',
    count: s => (s.stars?.identified ?? 0) + (s.stars?.sketches ?? 0),
    lines: ['Somebody was at the telescope after dark, naming the sky like they knew it personally.',
      'The Star Club has a regular. Red lantern, pencil, one constellation at a time.',
      'Keeper of the night sky, that one. Half the campus can find Orion now because they pointed.'] },
  { id: 'shaping', at: [1, 4, 10, 20], title: 'Co-Author of Small Things',
    count: s => (s.shaping?.shaped ?? 0),
    lines: ['Somebody inked a small shaping in Muse\'s book. By morning it was just... there.',
      'The Shaping Book has a regular. Lanterns one day, marigolds the next — the place keeps getting kinder.',
      'Co-author of small things, that one. Half the warm corners on campus started as their ink.'] },
  { id: 'bench', at: [1, 4, 10, 20], title: 'The One Who Listens',
    count: s => (s.bench?.listened ?? 0),
    lines: ['Somebody sat on the Listening Bench and actually heard a student out. Whole sentences. No phone.',
      'The bench has a regular listener. People leave lighter than they sat down.',
      'The One Who Listens, that one. Half the campus has told them the real thing at least once.'] },
  { id: 'peacock', at: [1, 4, 10, 20], title: 'Courtier of the Blue Hours',
    count: s => (s.peacock?.grains ?? 0) + (s.peacock?.watches ?? 0) + (s.peacock?.calls ?? 0),
    lines: ['Somebody sat perfectly still on the theatre lawn and Mayura opened the fan for them. The whole fan.',
      'Mayura has a courtier now. Grain at dawn, stillness at dusk, and she answers when they call.',
      'Courtier of the blue hours, that one. The peacock keeps a feather for them. Royalty, basically.'] },
  { id: 'tale', at: [1, 4, 10, 20], title: 'Keeper of the Story Hour',
    count: s => (s.tale?.heard ?? 0) + (s.tale?.told ?? 0) + (s.tale?.chais ?? 0),
    lines: ['Somebody sat in the lantern circle at dusk and actually listened. The whole tale.',
      'The Story Hour has a regular. Heard, told, and the chai round is on them half the week.',
      'Keeper of the Story Hour, that one. Muse weaves their threads into her tales now.'] },
  { id: 'maggi', at: [1, 4, 10, 20], title: 'Night Owl of the Maggi Point',
    count: s => (s.maggi?.bowls ?? 0) + (s.maggi?.chais ?? 0) + (s.maggi?.listens ?? 0),
    lines: ['Somebody was at the Maggi Point at 2 a.m. again. The kettle knows their order.',
      'The night owls have a regular now. Bowl, chai, and they stay for the quiet part.',
      'Night Owl of the Maggi Point, that one. Muse keeps the good stool free for them.'] },
  { id: 'xerox', at: [1, 4, 10, 20], title: 'Regular at the Xerox Counter',
    count: s => (s.xerox?.notes ?? 0) + (s.xerox?.binds ?? 0) + (s.xerox?.queues ?? 0),
    lines: ['Somebody was in anna\'s queue again, pendrive ready, weakest subject first. Anna did not even ask.',
      'The Xerox Counter has a regular now. Notes, binding, and they stay for the queue talk.',
      'Regular at the Xerox Counter, that one. Anna keeps the good paper aside for them.'] },
  { id: 'barber', at: [1, 4, 10, 20], title: 'Regular in Raju\'s Chair',
    count: s => (s.barber?.cuts ?? 0) + (s.barber?.massages ?? 0) + (s.barber?.talks ?? 0),
    lines: ['Somebody was in Raju\'s chair again, trusting the scissors with the whole semester.',
      'The Barber under the Tree has a regular now. New style, head massage, and they stay for the chair talk.',
      'Regular in Raju\'s Chair, that one. Their usual has its own page in his notebook.'] },
  { id: 'tailor', at: [1, 4, 10, 20], title: "Masterji's Measuring Tape",
    count: s => (s.tailor?.shirts ?? 0) + (s.tailor?.fits ?? 0) + (s.tailor?.talks ?? 0),
    lines: ['Somebody was at Masterji\'s table again, trusting the tape measure with the whole semester.',
      "Masterji's Tailoring Table has a regular now. New shirt, altered fit, and they stay for the table talk.",
      "Masterji's Measuring Tape knows that one by heart. Their shoulders have their own page in his book."] },
  { id: 'cobbler', at: [1, 4, 10, 20], title: 'Basanna Knows Your Soles',
    count: s => (s.cobbler?.repairs ?? 0) + (s.cobbler?.polishes ?? 0) + (s.cobbler?.talks ?? 0),
    lines: ['Somebody was on Basanna\'s mat again, trusting the awl with the whole semester.',
      'The Cobbler by the Gate has a regular now. Healed soles, a polish, and they stay for the mat talk.',
      'Basanna Knows Your Soles, that one. Their gait has its own page in his memory.'] },
  { id: 'puncture', at: [1, 4, 10, 20], title: 'Salim Heard the Squeak',
    count: s => (s.puncture?.repairs ?? 0) + (s.puncture?.airs ?? 0) + (s.puncture?.talks ?? 0),
    lines: ['Somebody rolled a bent machine to Puncture Point again, trusting the spanner with the whole semester.',
      'Puncture Point has a regular now. Healed machines, true wheels, and they stay for the workshop talk.',
      'Salim Heard the Squeak, that one. Their wheels have their own page in his memory.'] },
  { id: 'watchman', at: [1, 4, 10, 20], title: 'Ravi Uncle Knows Their Feet',
    count: s => (s.watchman?.settles ?? 0) + (s.watchman?.chais ?? 0) + (s.watchman?.talks ?? 0),
    lines: ['Somebody owned up at the gate cabin again, trusting the register with the whole semester.',
      'The Night Watchman has a regular now. Stars settled, flask shared, and they stay for the round talk.',
      'Ravi Uncle Knows Their Feet, that one. Their walk has its own page in his register.'] },
  { id: 'parrot', at: [1, 4, 10, 20], title: 'Raja Picked Their Card',
    count: s => (s.parrot?.fortunes ?? 0) + (s.parrot?.feeds ?? 0) + (s.parrot?.talks ?? 0),
    lines: ['Somebody sat on Velu anna\'s mat again, trusting a parrot with the whole semester.',
      'The Parrot Astrologer has a regular now. Cards picked, groundnuts paid, and they stay for the mat talk.',
      'Raja Picked Their Card, that one. Their future has its own page in his fan.'] },
  { id: 'flower', at: [1, 4, 10, 20], title: 'Jasmine in Their Hair',
    count: s => (s.flower?.strands ?? 0) + (s.flower?.strings ?? 0) + (s.flower?.talks ?? 0),
    lines: ['Somebody stopped at Selvi akka\'s basket again, trusting jasmine with the whole morning.',
      'The Flower Akka has a regular now. Strands worn, marigolds strung, and they stay for the basket talk.',
      'Jasmine in Their Hair, that one. Their mornings have their own page in her string.'] },
  { id: 'puri', at: [1, 4, 10, 20], title: 'Extra Teekha, No Flinching',
    count: s => (s.puri?.plates ?? 0) + (s.puri?.crushes ?? 0) + (s.puri?.talks ?? 0),
    lines: ['Somebody stood in Bhaskar bhaiya\'s queue again, ordering pani like it was a personality test.',
      'The Pani Puri Cart has a regular now. Plates eaten, puris crushed, and they stay for the cart talk.',
      'Extra Teekha, No Flinching, that one. Their courage has its own page in his ladle.'] },
  { id: 'paper', at: [1, 4, 10, 20], title: 'Back Page First',
    count: s => (s.paper?.papers ?? 0) + (s.paper?.folds ?? 0) + (s.paper?.talks ?? 0),
    lines: ['Somebody was at Devaraj anna\'s bundle again before the campus was properly awake.',
      'The Morning Paper has a regular now. Papers read, inserts folded, and they stay for the dawn talk.',
      'Back Page First, that one. Their mornings have their own page in his string.'] },
  { id: 'chess', at: [1, 4, 10, 20], title: 'The Knight Sacrifice',
    count: s => (s.chess?.games ?? 0) + (s.chess?.kibits ?? 0) + (s.chess?.talks ?? 0),
    lines: ['Somebody sat at Murthy uncle\'s board again, sacrificing a pawn and meaning it.',
      'The Chess Corner has a regular now. Positions played, kibitzing done, and they stay for the corner talk.',
      'The Knight Sacrifice, that one. Their weather has its own page in his notebook.'] },
  { id: 'coconut', at: [1, 4, 10, 20], title: 'Sweet, The Tree Was Happy',
    count: s => (s.coconut?.drinks ?? 0) + (s.coconut?.splits ?? 0) + (s.coconut?.talks ?? 0),
    lines: ['Somebody stood in Kumar anna\'s shade again at noon, drinking slow like they meant it.',
      'The Tender Coconut Cart has a regular now. Coconuts drunk, husks split, and they stay for the cart talk.',
      'Sweet, The Tree Was Happy, that one. Their thirst has its own page in his pyramid.'] },
  { id: 'cat', at: [1, 4, 10, 20], title: 'Chosen By The Cat',
    count: s => (s.cat?.feeds ?? 0) + (s.cat?.plays ?? 0) + (s.cat?.sits ?? 0),
    lines: ['Somebody was on the hostel wall again at dusk, sitting correctly. Pattu allowed it.',
      'The Hostel-Wall Cat has a regular now. Saucers brought, string trailed, evenings sat in the last light.',
      'Chosen By The Cat, that one. Pattu does not choose lightly, and the whole hostel knows it.'] },
  { id: 'balloon', at: [1, 4, 10, 20], title: 'Carries Colour Properly',
    count: s => (s.balloon?.buys ?? 0) + (s.balloon?.ties ?? 0) + (s.balloon?.talks ?? 0),
    lines: ['Somebody carried a balloon through the gate again like a small flag of a better afternoon.',
      'Rani and the Balloon Bunch have a regular now. Balloons bought, bunches tied, and they stay for the gate talk.',
      'Carries Colour Properly, that one. Rani ties their knot twice, and everybody knows what that means.'] },
  { id: 'pigeons', at: [1, 4, 10, 20], title: 'Known To The Flock',
    count: s => (s.pigeons?.feeds ?? 0) + (s.pigeons?.bowls ?? 0) + (s.pigeons?.talks ?? 0),
    lines: ['Somebody was scattering grain at dawn again, wide arc, never a pile. The flock approves.',
      'Shankar and the Pigeons have a regular now. Grain scattered, bowl washed, and they stay for the dawn talk.',
      'Known To The Flock, that one. Raja takes the grain nearest them, and everybody knows what that means.'] },
  { id: 'kulfi', at: [1, 4, 10, 20], title: 'Forgiven At Four',
    count: s => (s.kulfi?.kulfis ?? 0) + (s.kulfi?.churns ?? 0) + (s.kulfi?.talks ?? 0),
    lines: ["Somebody was at Irfan's cart at four again, when the bell rings and the day is forgiven.",
      "Irfan's Kulfi Cart has a regular now. Kulfis eaten, pots churned, and they stay for the evening talk.",
      'Forgiven At Four, that one. Irfan keeps their flavour aside, and everybody knows what that means.'] },
  { id: 'mehndi', at: [1, 4, 10, 20], title: 'Steady Hands',
    count: s => (s.mehndi?.palms ?? 0) + (s.mehndi?.helps ?? 0) + (s.mehndi?.talks ?? 0),
    lines: ["Somebody sat still at Farida's corner again, palm up, thinking of something good.",
      "Farida's Mehndi Corner has a regular now. Palms drawn, cones rolled, and they stay for the fest talk.",
      'Steady Hands, that one. Farida hides their initial in the paisley, and everybody knows what that means.'] },
  { id: 'poet', at: [1, 4, 10, 20], title: 'Eight Lines',
    count: s => (s.poet?.poems ?? 0) + (s.poet?.helps ?? 0) + (s.poet?.talks ?? 0),
    lines: ["Somebody sat at Anthony's desk again and told him what today was about.",
      "Anthony's typewriter has a regular now. Poems typed, ribbons sorted, and they stay for the evening talk.",
      'Eight Lines, that one. Anthony dates their spoiled drafts and keeps them, and everybody knows what that means.'] },
  { id: 'dosa', at: [1, 4, 10, 20], title: 'Golden And Crisp',
    count: s => (s.dosa?.dosas ?? 0) + (s.dosa?.helps ?? 0) + (s.dosa?.talks ?? 0),
    lines: ["Somebody ate at Manjula's tawa again, standing in the steam like it was weather.",
      "Manjula's Dosa Tawa has a regular now. Dosas eaten, iron wiped, and they stay for the night talk.",
      'Golden And Crisp, that one. Manjula keeps their plate warm and their sorrows unrepeated, and everybody knows what that means.'] },
  { id: 'cane', at: [1, 4, 10, 20], title: 'Sweet By The Glass',
    count: s => (s.cane?.glasses ?? 0) + (s.cane?.helps ?? 0) + (s.cane?.talks ?? 0),
    lines: ["Somebody drank at Girish's press again, standing in the shade like it was weather.",
      "Girish's Sugarcane Press has a regular now. Glasses poured, stalks stacked, and they stay for the press talk.",
      'Sweet By The Glass, that one. Girish keeps their ginger ready and their deadlines unrepeated, and everybody knows what that means.'] },
  { id: 'bhutta', at: [1, 4, 10, 20], title: 'Smoke And Lemon',
    count: s => (s.bhutta?.cobs ?? 0) + (s.bhutta?.helps ?? 0) + (s.bhutta?.talks ?? 0),
    lines: ["Somebody ate at Devappa's brazier again, walking home smelling of woodsmoke.",
      "Devappa's Bhutta has a regular now. Cobs roasted, coals fanned, and they stay for the coal talk.",
      'Smoke And Lemon, that one. Devappa keeps their chilli level memorised and their evenings unrepeated, and everybody knows what that means.'] },
  { id: 'fruit', at: [1, 4, 10, 20], title: 'Shared Fruit',
    count: s => (s.fruit?.bunches ?? 0) + (s.fruit?.helps ?? 0) + (s.fruit?.talks ?? 0),
    lines: ["Somebody took a bunch at Yusuf's cart again, and shared it banana by banana.",
      "Yusuf's Fruit Cart has a regular now. Bunches taken, pyramids stacked, and they stay for the cart talk.",
      'Shared Fruit, that one. Yusuf keeps their guava salted and their mornings unrepeated, and everybody knows what that means.'] },
  // state.fines is rupees paid (₹150/₹300 a fine), not a count — thresholds are rupees.
  { id: 'fines', at: [150, 450, 900, 1800], title: "Security's Favourite Headache", menace: true,
    count: s => (s.fines ?? 0),
    lines: ['Security fined somebody again. The guard sighed like it was a reunion.',
      'There is a student security knows by engine sound alone now.',
      "Security's favourite headache. They have a nickname and everything. It is not affectionate. It is a little affectionate."] },
];
const DEED = Object.fromEntries(DEEDS.map(d => [d.id, d]));
export const stageOf = spread => spread >= 75 ? 3 : spread >= 34 ? 2 : 1;
export const STAGE_WORD = ['', 'a whisper', 'campus talk', 'legend'];

export function sanitizeBuzz(raw) {
  const b = raw && typeof raw === 'object' ? raw : {};
  const bag = src => Object.fromEntries(DEEDS.map(d => {
    const v = src && typeof src === 'object' ? Math.floor(+src[d.id]) : 0;
    return [d.id, Number.isFinite(v) ? clamp(v, 0, 999999) : 0];
  }));
  const titles = new Set(DEEDS.map(d => d.title));
  return {
    base: b.base && typeof b.base === 'object' ? bag(b.base) : null,
    noted: bag(b.noted),
    // One rumour per kind: duplicates (corrupt/merged saves) merge, keeping
    // the furthest-travelled copy and any paid flag — two copies would each
    // pay the legend XP and double-list in the diary (run 85).
    rumours: [...(Array.isArray(b.rumours) ? b.rumours : [])
      .filter(r => r && DEED[r.kind])
      .reduce((m, r) => {
        const clean = { kind: r.kind,
          tier: clamp(Math.floor(+r.tier || 1), 1, DEED[r.kind].at.length),
          spread: clamp(Number.isFinite(+r.spread) ? +r.spread : 0, 0, 100),
          heard: clamp(Math.floor(+r.heard || 0), 0, 3),
          paid: r.paid ? 1 : 0,
          day: typeof r.day === 'string' ? r.day.slice(0, 12) : '' };
        const old = m.get(r.kind);
        m.set(r.kind, old ? { ...clean, tier: Math.max(old.tier, clean.tier),
          spread: Math.max(old.spread, clean.spread), heard: Math.max(old.heard, clean.heard),
          paid: old.paid || clean.paid } : clean);
        return m;
      }, new Map()).values()].slice(-8),
    titles: [...new Set((Array.isArray(b.titles) ? b.titles : []).filter(t => titles.has(t)))].slice(-DEEDS.length),
    heard: clamp(Math.floor(+b.heard || 0), 0, 999999),
  };
}

export function createBuzz(deps) {
  const { api, state, player, crowd, save, dialogue, banner, getHour, dialogueBusy } = deps;
  const B = () => (state.buzz = sanitizeBuzz(state.buzz));
  const counters = () => Object.fromEntries(DEEDS.map(d => [d.id, Math.max(0, Math.floor(d.count(state) || 0))]));
  let pollT = 0, overhearCd = 0, bannerCd = 0;
  const pendingTitles = []; // legend banners wait out panels/outbreaks, never land over them

  const playerBusy = () => api.panelOpen || api.zombie?.active || api.missions?.active || api.kite?.active ||
    player.vehicle || player.seat || player.swimming || player.flying;
  const personBusy = p => !p || p.down || p.zombie || p.engaged || p.queue || p.poseKind ||
    p.mode === 'sit' || p.lunch || p.date || p.life || p.story || p.adda || p.vendor || p.asleep ||
    api.social?.follower === p;

  function poll() {
    const b = B(), now = counters();
    if (!b.base) { b.base = now; save?.(); return; } // adopt history quietly
    for (const d of DEEDS) {
      const deeds = Math.max(0, now[d.id] - (b.base[d.id] ?? 0)) + (b.noted[d.id] ?? 0);
      const tier = d.at.filter(at => deeds >= at).length;
      if (!tier) continue;
      const r = b.rumours.find(x => x.kind === d.id);
      if (!r) {
        // Cap of eight travelling rumours: a ninth evicts a legend you have
        // already heard out, never an unheard one; if all eight are still
        // travelling the new deed simply waits for a slot. (Sorting the
        // newborn out by spread instead re-created and re-saved it every
        // poll — a save a second, forever, and the deed never travelled.)
        if (b.rumours.length >= 8) {
          const spent = b.rumours.filter(x => x.heard >= 3 && x.spread >= 75)
            .sort((x, y) => x.spread - y.spread)[0];
          if (!spent) continue;
          b.rumours.splice(b.rumours.indexOf(spent), 1);
        }
        // A rumour reborn after eviction for a title already earned must not
        // pay the legend XP a second time.
        b.rumours.push({ kind: d.id, tier, spread: 4, heard: 0,
          paid: b.titles.includes(d.title) ? 1 : 0, day: dayKeyOf() });
        save?.();
      } else if (tier > r.tier) {
        // A fresh chapter: the old legend gets new material and travels
        // again — unless you have not heard the legend yet, in which case
        // the new chapter waits its turn instead of stealing the telling.
        r.tier = tier; r.day = dayKeyOf();
        if (!(r.spread >= 75 && r.heard < 3)) {
          r.spread = Math.min(r.spread, 55); r.heard = Math.min(r.heard, 1);
        }
        save?.();
      }
    }
  }

  function overhear() {
    const b = B();
    const r = b.rumours.filter(x => x.heard < stageOf(x.spread))
      .sort((x, y) => stageOf(y.spread) - stageOf(x.spread))[0];
    if (!r || !crowd?.cast) { overhearCd = 4; return; }
    const near = crowd.cast.filter(p => !personBusy(p) &&
      Math.hypot(p.x - player.pos.x, p.z - player.pos.z) < 13 &&
      Math.abs((p.y ?? player.pos.y ?? 0) - (player.pos.y ?? 0)) < 4); // not through floors
    if (!near.length) { overhearCd = 4; return; } // nobody to overhear; retry shortly, not every frame
    const p = near[Math.floor(Math.random() * near.length)];
    const stage = stageOf(r.spread), d = DEED[r.kind];
    dialogue(p.name, d.lines[stage - 1], 6);
    crowd.react?.(p, stage === 3 ? 'wave' : 'laugh');
    r.heard = stage; b.heard++;
    overhearCd = 75;
    if (stage === 3 && !r.paid) {
      r.paid = 1; // set even under cheats: toggling them off later must not farm it
      if (!api.rewardsOff?.()) api.gainXp?.(8, 'Campus buzz');
    }
    save?.();
  }

  function diaryHtml() {
    const b = B();
    const rows = [...b.rumours].sort((x, y) => y.spread - x.spread).map(r => {
      const d = DEED[r.kind], stage = stageOf(r.spread);
      const bar = '●'.repeat(Math.round(r.spread / 20)) + '○'.repeat(5 - Math.round(r.spread / 20));
      return `<div class="gp-row"><span><b>${esc(d.title)}</b><br><small>${esc(d.lines[stage - 1])}</small></span><span>${STAGE_WORD[stage]} ${bar}</span></div>`;
    }).join('');
    return `<p class="gp-note"><b>Campus buzz</b> — the campus talks about you. Deeds become rumours; rumours travel from whisper to campus talk to legend, and you will overhear your own story told by people who were not there.${
      b.titles.length ? ` Known as: <b>${b.titles.map(esc).join('</b> · <b>')}</b>.` : ' No title yet — do something worth retelling.'}</p>${rows ||
      '<p class="gp-note">Nothing travelling yet. Feed a dog, help somebody, win something — then listen.</p>'}`;
  }

  return {
    DEEDS, diaryHtml,
    get rumours() { return B().rumours; },
    get titles() { return B().titles; },
    note(kind, n = 1) {
      if (!DEED[kind]) return false;
      const b = B(); b.noted[kind] = clamp((b.noted[kind] ?? 0) + Math.max(0, Math.floor(n) || 0), 0, 999999);
      poll(); save?.(); return true;
    },
    update(dt, mode) {
      if (mode !== 'play') return;
      pollT -= dt; overhearCd = Math.max(0, overhearCd - dt);
      bannerCd = Math.max(0, bannerCd - dt);
      if (pollT <= 0) { pollT = 1; poll(); }
      const b = B(), hour = getHour?.() ?? 12;
      const rate = (hour >= 7 && hour < 22.5 ? 1 : 0.35) * 100 / 240; // whisper to legend in ~4 min of campus day
      for (const r of b.rumours) {
        if (r.spread >= 100) continue;
        r.spread = Math.min(100, r.spread + rate * dt);
        const d = DEED[r.kind];
        if (r.spread >= 75 && !b.titles.includes(d.title)) {
          b.titles.push(d.title); pendingTitles.push(d); save?.();
        }
      }
      // One title banner at a time, spaced: two legends landing the same
      // tick used to shift one per frame, the second stomping the first
      // before it could be read. Missions get the banner lane too.
      if (pendingTitles.length && bannerCd <= 0 && !api.panelOpen &&
          !api.zombie?.active && !api.missions?.active) {
        const d = pendingTitles.shift();
        banner('CAMPUS BUZZ', d.title, 'The whole campus knows this one now. That is your name here.', 5);
        bannerCd = 6.5;
      }
      // Never stomp a dialogue already showing (story gossip, a gathering):
      // the rumour keeps travelling and lands in the next quiet moment.
      if (overhearCd <= 0 && !playerBusy() && !dialogueBusy?.()) overhear();
    },
  };
}
