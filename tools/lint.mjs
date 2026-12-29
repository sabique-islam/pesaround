// Repo rules: each one is a mistake that already happened here more than once. Runs before the handling checks.
//   npm run lint
// `was` is the real line from this repo's history: a rule that stops catching it fails too.
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HANGOUTS } from '../src/interplay.js';

const root = fileURLToPath(new URL('..', import.meta.url));

function* unusedImports(text) {
  for (const m of text.matchAll(/^import\s+([^;'"]+?)\s+from\s/gm)) {
    const names = m[1].replace(/[\w$*]+\s+as\s+/g, '').match(/[\w$]+/g);
    if (names.some(n => text.split(new RegExp(`(?<![\\w$])${n.replaceAll('$', '\\$')}(?![\\w$])`)).length < 3)) yield m;
  }
}

function* greetingWithoutLane(text) {
  for (const m of text.matchAll(/seen\w* = (?:todayKey\(\)|nightKey\(\)|key2?)(?![\w(])/g)) {
    const line = text.slice(text.lastIndexOf('\n', m.index) + 1, text.indexOf('\n', m.index));
    if (line.includes('already found it') || line.includes('return open')) continue;
    if (!text.slice(m.index, m.index + 500).includes('say(')) continue;
    const cond = text.slice(text.lastIndexOf('if (', m.index), m.index);
    if (!cond.includes('greetingLane(')) yield m;
  }
}

function* gatedActNotInSpent(text) {
  const spentAt = text.indexOf('const spentAll');
  if (spentAt < 0) return;
  const spent = text.slice(spentAt, spentAt + 500);
  for (const m of text.matchAll(/(?:\(\+state\.\w+ \|\| 0\)|\(player\.stamina \?\? 100\)|knowOf\([^)]*\)) >= (?:99|100)/g)) {
    const line = text.slice(text.lastIndexOf('\n', m.index) + 1, text.indexOf('\n', m.index));
    const helper = line.match(/^\s*const (\w+) = /)?.[1];
    if (!helper || !spent.includes(`${helper}()`)) yield m;
  }
}


function* lowSignWithoutEnds(text) {
  for (const m of text.matchAll(/const sign = box\([\d.]+, [\d.]+, [\d.]+, '[^']+', [\d.-]+, ([\d.]+), [\d.-]+\);[^\n]*\n/g)) {
    if (+m[1] > 1.6) continue; // board centre above head height
    if (!text.slice(m.index, m.index + 400).includes('Board ends hang at head height')) yield m;
  }
}


function* spentDiaryClaimsUndone(text) {
  const spentAt = text.indexOf('const spentAll');
  if (spentAt < 0 || !text.slice(spentAt, spentAt + 400).includes('||')) return;
  // Spent can be reached through a state gate, so a spent diary line
  // listing completed acts as a literal claims acts never done.
  for (const m of text.matchAll(/(?:spentAll\(\) \?|spent:) '[^']* — [^']*, [^']*, [^']*\.'/g)) yield m;
}

function* vehicleSpeedAssign(text) {
  // Vehicle.v is a getter over vx/vz; assigning it throws TypeError in
  // module strict mode and kills the frame loop. It froze the game on
  // the cow crash (run 80) and hid in the race mate-reset until a
  // real-Vehicle probe (run 201) — fake vehicles have a writable v.
  // Comment lines naming the mistake are not the mistake.
  for (const m of text.matchAll(/\bv\.v\s*=(?!=)/g)) {
    const line = text.slice(text.lastIndexOf('\n', m.index) + 1, text.indexOf('\n', m.index));
    if (/^\s*(\/\/|\*)/.test(line)) continue;
    yield m;
  }
}

let wordFiles; // word -> how many files hold it
function* unusedExports(text) {
  if (!wordFiles) {
    wordFiles = new Map();
    for (const f of files) for (const w of new Set(readFileSync(join(root, f), 'utf8').match(/[\w$]+/g)))
      wordFiles.set(w, (wordFiles.get(w) ?? 0) + 1);
  }
  for (const m of text.matchAll(/^export (?:async )?(?:const|let|function\*?|class) ([\w$]+)/gm))
    if ((wordFiles.get(m[1]) ?? 0) < 2) yield m;
}

let onOff; // NAME.key of every fixed table in src/ whose value is a written-out true or false
const switchesIn = text => [...text.matchAll(/^(?:export )?const ([A-Z][A-Z0-9_]*) = \{([^{}]*)\}/gm)]
  .flatMap(([, name, body]) => [...body.matchAll(/(\w+): (?:true|false)\b/g)].map(k => `${name}.${k[1]}`));
function* fixedSwitch(text) {
  onOff ??= files.filter(f => f.startsWith('src/')).flatMap(f => switchesIn(readFileSync(join(root, f), 'utf8')));
  const names = new Set([...onOff, ...switchesIn(text)]);
  for (const m of text.matchAll(/\b[A-Z][A-Z0-9_]*\.\w+\b/g))
    if (names.has(m[0]) && !new RegExp(`\\b${m[0].replace('.', '\\.')} = `).test(text)) yield m;
}

function* testNobodyRuns(text, file) {
  if (/from 'playwright'/.test(text)) return; // needs a browser: run by hand
  const { scripts } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  if (!scripts['test:handling'].includes(file)) yield { index: 0 };
}

const RULES = [
  {
    id: 'seat-then-wait',
    in: /^tools\/.*\.m?js$/,
    // 9467681 made the enter slide up to 1.4 s, so a fixed 1.2 s read a stale grip; dbecdb9 was the pillion version.
    bad: /(?:\.mount\([^;]*\)|\.ride\(\));\s*(?:pes|window\.pes)\.sim\(/g,
    fix: 'mounting takes longer from further away: use pes.seat(v), or pes.seat() for the nearest ride',
    was: 'pes.tp(47.5, -58.5, 2.4); pes.ride(); pes.sim(1.2);',
  },
  {
    id: 'busy-list-copy',
    in: /^src\/(?!interplay\.js)/,
    bad: /(?:api\.\w+\?\.(?:active|studying|exam)\s*\|\|\s*){5,}/g,
    fix: "call busyWorld(api) from src/interplay.js, naming any activity this may run during: busyWorld(api, 'adda')",
    was: `api.zombie?.active || api.missions?.active ||
    api.lunch?.active || api.dating?.active || api.cricket?.active || api.hoops?.active ||`,
  },
  {
    id: 'claim-list-copy',
    in: /^src\/(?!interplay\.js)/,
    // 17 hand-kept lists of who wins F: the barber (run 123) reached 5 of the 11 neighbours, Maggi and Xerox none.
    bad: /\bapi\.\w+\?\.nearest\w*\?\.\([^)]*\)\?\.d(?:ist)?\b/g,
    fix: "offer F with offerAt(api, 'me', player, at) from src/interplay.js; a new claimant of F goes in its CLAIMS table",
    was: 'const td = api.tale?.nearest?.()?.d; // closer Story Hour wins F (run 117)',
  },
  {
    id: 'panel-wiring',
    in: /^src\/(?!gameplay\.js)/,
    // 36 copies. The save menu's button sat dead until Dec 21, and a panel that forgot its wiring kept the last panel's handler.
    bad: /querySelector\??\.?\(\s*['"]\.gp-panel['"]/g,
    fix: "give openPanel its handler: openPanel(kind, html, (act, dataset, button) => …)",
    was: "const panel = globalThis.document?.querySelector?.('.gp-panel');",
  },
  {
    id: 'clear-spot-copy',
    in: /^src\/(?!world\/spot\.js)/,
    // 23 copies: the checks added in runs 101, 107, 109, 111 and 117 each reached only the copy that had failed.
    bad: /function\s+clearSpot\s*\(|\bclearSpot\s*=/g,
    fix: "import clearSpot from src/world/spot.js; what the thing covers goes in feet, its neighbours in apart",
    was: 'function clearSpot(cx, cz, rim = 3.4) {',
  },
  {
    id: 'helper-copy',
    in: /^src\/(?!util\.js|physics\/)/,
    // Over 100 copies; hash had drifted into three versions, and 10 copies of esc fell back to escaping nothing.
    bad: /\bconst (?:clamp = \(\w+, \w+, \w+\)|lerpAngle = |dayKeyOf = |hash = s |esc = )|Math\.floor\(\+v \|\| 0\), 0, 99999|\/\^\\d\{4\}-\\d\{2\}-\\d\{2\}\$\/\.test\(v\)|\* 16807\b|setDate\(\w+\.getDate\(\) - 1\)|Math\.floor\([^\n]*\/ 864(?:0{5}|e5)\)|\bst\[k\] > t\b/g,
    fix: 'import it from src/util.js: clamp, lerpAngle, hash, randomFrom, dayKeyOf, dayNumber, ofTheDay, eveningOf, holdDays, savedCount, savedDay, esc',
    was: "const clamp = (v, a, b) => Math.max(a, Math.min(b, v));",
  },
  {
    id: 'muse-beside-copy',
    in: /^src\/(?!interplay\.js|muse\.js)/,
    // 10 copies of "is Muse close enough to join in": nine functions and one written out in the middle of another.
    bad: /function museBeside\b|\.person\?*\.\(\)[^{}]{0,200}player\.pos\.z\) < 14\b/g,
    fix: "import { museBeside } from './interplay.js' and call museBeside(api, state, player)",
    was: 'const mp = api.muse?.person?.(); return !!(mp && Math.hypot(mp.x - player.pos.x, mp.z - player.pos.z) < 14',
  },
  {
    id: 'on-foot-copy',
    in: /^src\/(?!interplay\.js)/,
    // Over 100 copies, in four different orders; a fifth way of moving would have had to reach every one.
    // 24 more left swimming out, so a story could start with the player out in the lake.
    bad: /(?:!?player\.(?:vehicle|flying|seat|swimming)\s*(?:\|\||&&)\s*){2}!?player\.(?:vehicle|flying|seat|swimming)\b/g,
    fix: "import { isOnFoot } from './interplay.js' and ask isOnFoot(player)",
    was: `player.vehicle || player.flying || player.seat || player.swimming;`,
  },
  {
    id: 'weather-copy',
    in: /^src\/(?!interplay\.js|life\.js)/,
    bad: /\bweather\s*[=!]==/g,
    fix: "import { isDrizzling } from './interplay.js': isDrizzling(api)",
    was: "const drizzle = () => api.life?.today?.().weather === 'drizzle';",
  },
  {
    id: 'suppression',
    in: /./,
    bad: /eslint-disable|@ts-(?:ignore|nocheck|expect-error)/g,
    fix: 'nothing here reads this comment: delete it, and fix what it was hiding',
    was: '// eslint-disable-next-line no-undef',
  },
  {
    id: 'greeting-lane',
    in: /^src\/(?!interplay\.js)/,
    // Run 135 put the stalls on the lane; bench/garden/lost/peacock/shaping/
    // shelf/stars/fireflies kept stomping the one toast and marking seen unread.
    bad: greetingWithoutLane,
    fix: 'claim greetingLane(api) last in the greeting condition (src/interplay.js), so a deferred greeting stays unmarked',
    was: `if (mode === 'play' && night() && d < 18 && d > 7.5 &&
          seenDay !== todayKey() && !busy()) {
        seenDay = todayKey();
        say('The Star Club telescope is out.');`,
  },
  {
    id: 'spent-in-effect',
    in: /^src\//,
    // Puncture (run 129) yielded F when its panel could only refuse; puri,
    // maggi, barber, cobbler, watchman and xerox kept claiming it (run 138).
    bad: gatedActNotInSpent,
    fix: 'name the state gate (fullStomach, freshLegs, …), refuse with it in act, and count it spent in spentAll so F yields when nothing actionable is left',
    was: `const spentAll = () => { const s = S(), t = todayKey();
    return s.lastPlate === t && s.lastCrush === t && s.lastTalk === t; };
    if (kind === 'plate' && (+state.hunger || 0) >= 100) {`,
  },
  {
    id: 'panel-digit-copy',
    in: /^src\/(?!interplay\.js|phone\.js)/,
    // 31 copies of the panel digit handler; ghost/lake/street/wall had lost
    // the repeat/modifier/typing guards, so a held Digit1 cascaded stages.
    bad: /\['Digit1', 'Digit2'|e\.code === 'Digit\d'/g,
    fix: "call panelDigits(api, 'kind', acts, act) from src/interplay.js; a callback pick(n, kind) for staged panels",
    was: `if (api.panelKind !== 'ghost') return;
    if (e.code === 'Digit1') choose('listen');`,
  },
  {
    id: 'refuse-copy',
    in: /^src\/(?!interplay\.js)/,
    // 23 identical copies of the 4 s refusal cooldown, each with its own
    // tick and timeline reset to keep in step.
    bad: /function refuseSay\b|\brefuseCd\b/g,
    fix: 'const refuse = refuser(say), refuseSay = refuse.say; refuse.tick(dt) in update, refuse.reset() on a timeline swap (src/interplay.js)',
    was: 'function refuseSay(msg) { if (refuseCd > 0) return; refuseCd = 4; say(msg); }',
  },
  {
    id: 'timeline-copy',
    in: /^src\/(?!interplay\.js)/,
    // 30 copies of the load-slot record-swap check; each kept its own
    // seen-record variable and return convention (radio returned nothing).
    bad: /function syncTimeline\b|\bseen(?:State|Kite|Post|Radio)\b/g,
    fix: 'const syncTimeline = timelineSwap(seen, () => state.mine, () => { …resets… }) from src/interplay.js',
    was: 'function syncTimeline() { if (state.pigeons === seenState) return false;',
  },
  {
    id: 'screenshot-swallow',
    in: /^tools\/check\.mjs$/,
    // 32 copies raced the screenshot against a timeout and swallowed it;
    // under SwiftShader the capture hung, no file landed, and looks
    // shipped uninspected run after run (garden pass 4, run 151).
    bad: /pg\.screenshot/g,
    fix: "await snap(pg, '/tmp/name.png') — one helper that verifies a fresh PNG landed and logs shot MISSING when it did not",
    was: "await Promise.race([pg.screenshot({ path: '/tmp/cat.png' }).catch(() => {}),",
  },
  {
    id: 'bond-memory-act',
    in: /^src\/(?!interplay\.js|muse\.js|postbox\.js)/,
    // 19 stalls called hearX on every act, so Muse's notebook claimed
    // the signature act ("carried a balloon", "printed the notes")
    // after a talk-only visit (garden pass 5, run 157). Postbox is
    // exempt: hearLetter fires only on reading her reply, which is
    // what its text says.
    bad: /if \(state\.muse\?\.met\) api\.muse\?\.hear\w+\?\.\(\);/g,
    fix: "gate the bond memory on the act it names: if (kind === 'buy' && state.muse?.met) api.muse?.hearBalloon?.();",
    was: 'if (state.muse?.met) api.muse?.hearBalloon?.();',
  },
  {
    id: 'sign-board-ends',
    in: /^src\//,
    // Kulfi (run 154) and mehndi (run 155) made low sign board ends
    // solid; balloon, cat and pigeons kept the same 1.5 m board
    // walk-through at head height (garden pass 5, run 157).
    bad: lowSignWithoutEnds,
    fix: 'add fixture solids at both board ends and sample them in clearSpot feet, like kulfi/mehndi',
    was: "const sign = box(1.2, 0.42, 0.06, '#c9552e', -1.7, 1.5, -0.8); sign.rotation.y = 0.4;\n    // The bunch: colour on strings",
  },
  {
    id: 'spent-diary-done-list',
    in: /^src\//,
    // Pigeons (run 152), kulfi and mehndi name only acts done in the
    // spent diary; balloon still claimed "balloon carried, bunch
    // tied" at full stats with neither done (garden pass 5, run 157).
    bad: spentDiaryClaimsUndone,
    fix: "build a done list from today's stamps and join it, like pigeons/kulfi/mehndi, or keep the spent line neutral",
    was: `const spentAll = () => { const s = S(), t = todayKey();
    return (s.lastBuy === t || fullComfort()) &&
      (s.lastTie === t || tieSpent()) && s.lastTalk === t; };
    const now = spentAll() ? 'Nothing left today — balloon carried, bunch tied, talk heard.' : '';`,
  },
  {
    id: 'diary-chain-copy',
    in: /^src\/(?!interplay\.js)/,
    // 21 copies of the diary ordering; kulfi (run 154) gained the
    // no-corner branch and the next four stalls copied it, but the
    // 16 older stalls kept claiming a place clearSpot never found
    // (garden pass 6, run 163).
    bad: /const now = (?:!at|api\.zombie\?\.active)\s*\n\s*\?/g,
    fix: "call diaryNow({ at, zombie, open, spent, busy, lines }) from src/interplay.js; supply all six lines, noSpot included",
    was: `const now = api.zombie?.active
      ? 'The stand stands empty while the outbreak lasts.'`,
  },
  {
    id: 'moved-on-copy',
    in: /^src\/(?!interplay\.js)/,
    // 33 copies of the panel-close check, each with its own radius
    // and shut condition to keep in step (garden pass 6, run 163).
    bad: /function worldMovedOn\b/g,
    fix: "const worldMovedOn = () => movedOn(api, at, player, { shut: !openHours() }) from src/interplay.js; r/dy only when they differ",
    was: 'function worldMovedOn() { const far = !at || Math.hypot(at.x - player.pos.x, at.z - player.pos.z) > 7;',
  },
  {
    id: 'apart-list-copy',
    in: /^src\//,
    // 15 hand-kept apart lists repeated stallsSoFar entry by entry,
    // growing one line per new stall; ghost/adda/street/lake have
    // no at at all, so those entries were always undefined
    // (garden pass 6, run 163).
    bad: /api\.\w+\?\.at,/g,
    fix: "apart is [...stallsSoFar(api), api.muse?.corner]; a new stall says where it stands with at/stands and stallsSoFar derives the rest",
    was: 'const apart = [...stallsSoFar(api), api.cane?.at, api.dosa?.at, api.poet?.at,',
  },
  {
    id: 'phone-diary-chain',
    in: /^src\//,
    // 45 hand-kept entries in the phone today chain: a resident
    // whose diary was forgotten there silently never appeared
    // (garden pass 7, run 169).
    bad: /(?:\(api\.\w+\?\.(?:diaryHtml|addaHtml)\?\.\(\) \?\? ''\) \+ ){3,}/g,
    fix: "the phone today tab derives from api.modules: give the module a diaryHtml and register it, no chain entry",
    was: "(api.story?.diaryHtml?.() ?? '') + (api.muse?.diaryHtml?.() ?? '') + (api.lake?.diaryHtml?.() ?? '') + ",
  },
  {
    id: 'stalls-list-copy',
    in: /^src\//,
    // The 43-name STALLS list in spot.js: a resident forgotten
    // there got no apart spacing from any neighbour (garden
    // pass 7, run 169).
    bad: /const STALLS = \[/g,
    fix: "stallsSoFar derives from api entries with at/stands: say where the thing stands, keep no list",
    was: "const STALLS = ['fruit', 'bhutta', 'cane',",
  },
  {
    id: 'solids-lifecycle-copy',
    in: /^src\/(?!interplay\.js)/,
    // 24 copies of the stall solids lifecycle; barber/tailor
    // fixtures landed with no clear-of-player check (garden
    // pass 7, run 169).
    bad: /\b(?:solidHandles|fixtureHandles)\b/g,
    fix: "const solids = stallSolids(at, solidSpecs, spatial, player) from src/interplay.js; solids.tick(awake) in update, sp[4] marks fixtures",
    was: "const solidSpecs = []; let solidHandles = []; let fixtureHandles = null;",
  },
  {
    id: 'stall-parts-copy',
    in: /^src\/(?!stallkit\.js)/,
    // 22 stalls each carried their own copy of the same person, and 17 of the same box.
    bad: /const figure = \([^)]*\) => \{|const box = \(w, h, d, c, x, y, z\) =>/g,
    fix: 'const { mat, box, people, wrapped } = stallKit(group) from src/stallkit.js; people({ skin, legs, hair, cap }) makes the figures',
    was: 'const figure = (x, z, colour, face, skin) => {',
  },
  {
    id: 'finish-first-copy',
    in: /^src\/(?!interplay\.js)/,
    // Missions, the outbreak and cricket each listed what has to finish first. None of them knew the race, so a mission could
    // start in the middle of one and write over it, and the outbreak told a racer to abandon a mission there wasn't.
    bad: /api\.\w+\?\.(?:active|studying|exam)\)? (?:\{ say\(|\? )['`](?:Finish|Reel|Survive) /g,
    fix: "const blocked = blockedBy(api, 'missions can wait', ...what may go on) from src/interplay.js says it for every activity in OWNERS",
    was: "if (api.kite?.active) { say('Reel the kite in first — E walks off'); return false; }",
  },
  {
    id: 'f-key-by-hand',
    in: /^src\/main\.js$/,
    // Everything F can do was written out three times here: for the key, the prompt and the touch button. The lists drifted:
    // the touch button could name the wrong stall, and the prompt began the Hosur Road race by itself.
    bad: /\bgameplay\??\.\w+\??\.nearest\w*\(/g,
    fix: 'give it one row in src/fkey.js (a hangout: in HANGOUTS in src/interplay.js), and F, the prompt and the touch button all have it',
    was: 'if (gameplay.race?.nearest()) { gameplay.race.startRace(); return; }',
  },
  {
    id: 'vehicle-speed-assign',
    in: /^src\//,
    bad: vehicleSpeedAssign,
    fix: 'Vehicle.v is getter-only (assigning it throws and freezes the frame loop): zero vx/vz instead, v reads back from them',
    was: 'v.v = 0; v.vx = 0; v.vz = 0; v.vy = 0; v.w = 0;',
  },
  {
    id: 'test-nobody-runs',
    in: /^tools\/[\w-]+-test\.mjs$/,
    // The race and accuracy tests came with the Hosur Road Loop, but neither npm run nor CI ever started them.
    bad: testNobodyRuns,
    fix: 'nothing runs this test: add it to test:handling in package.json, which CI runs on every push',
    was: "import { CIRCUIT } from '../src/race-circuit.js';",
  },
  {
    id: 'inside-copy',
    // The same maths stood in 20 places under five names. The boot check runs its copy inside the page, and
    // physics/collide.js tests a flat list of edges, not corners.
    in: /^(?!src\/world\/outline\.js$|src\/physics\/collide\.js$|tools\/check\.mjs$)/,
    bad: /\((\w+) > (\w+)\) !== \(\w+ > \2\)/g,
    fix: 'ask insideOutline(x, z, pts), or insideAny(things) for a whole list, from src/world/outline.js',
    was: 'if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;',
  },
  {
    id: 'piece-copy',
    // The distance from a spot to a road, wall or deck line stood in 17 places. The same three files are left out
    // as for inside-copy, for the same reasons.
    in: /^(?!src\/world\/outline\.js$|src\/physics\/collide\.js$|tools\/check\.mjs$)/,
    bad: /\) \* dx \+ \([^()\n]+\) \* dz\) \/ /g,
    fix: 'ask toPiece(x, z, a, b) for the metres, or alongPiece(x, z, a, b) for how far along, from src/world/outline.js',
    was: 'const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));',
  },
  {
    id: 'day-fallback',
    in: /^src\//,
    // 35 hangouts each wrapped the day they are handed in the same line, to fall back on the real one.
    bad: /today\?\.\(\) \?\? dayKeyOf/g,
    fix: 'take the day with its fallback straight from deps: { today: todayKey = dayKeyOf }, then call todayKey()',
    was: 'const todayKey = () => today?.() ?? dayKeyOf();',
  },
  {
    id: 'needs-by-hand',
    in: /^src\//,
    // 129 lines moved a need by hand, in nine shapes: some capped only the top, some only the bottom.
    bad: /\bstate\.(?:hunger|thirst|energy|comfort) (?:[-+]= |= (?!state\.\w+ = )[^;\n]*state\.)/g,
    fix: 'say what changes: changeNeeds(state, { energy: 6, thirst: -3 }) from src/util.js keeps each between 0 and 100',
    was: 'state.comfort = clamp((+state.comfort || 0) + 8, 0, 100);',
  },
  {
    id: 'metres-by-hand',
    in: /^src\/(?!util\.js)/,
    // 130 copies in 58 files, some one way round and some the other.
    bad: /\bhypot\((?:([\w$.?[\]]+)\.x - player\.pos\.x, \1\.z - player\.pos\.z|player\.pos\.x - ([\w$.?[\]]+)\.x, player\.pos\.z - \2\.z)\)/g,
    fix: 'how far the player is from a spot is metresTo(player, spot) in src/util.js',
    was: 'const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);',
  },
  {
    id: 'hail-by-hand',
    in: /^src\/(?!interplay\.js)/,
    // 24 stalls each kept their own "seen today" and the same two distances, floors and lane.
    bad: /\bif \(d <= 8 && [^;\n]*player[^;\n]*\bseen\w* = /g,
    fix: 'a stall calls to a passer-by with passerBy(api, player, at, todayKey).hail(d, spentAll) from src/interplay.js',
    was: 'if (d <= 8 && onFoot && Math.abs(at.y - player.pos.y) < 4) seenDay = todayKey();',
  },
  {
    id: 'offer-by-hand',
    in: /^src\/(?!interplay\.js)/,
    // 36 hangouts wrote out reach, floor and who is closer; the garden and the book shelf forgot to ask who is closer.
    bad: /\boutbid\(|\breturn d < [\d.]+ && Math\.abs\(at\.y - player\.pos\.y\) < 3 \? \{ d\b/g,
    fix: "a hangout offers F with offerAt(api, 'me', player, at, { r, yieldTo: ['stall'] }) from src/interplay.js",
    was: "return outbid(api, 'stars', d, 'stall') ? null : { d, kind: 'stars' };",
  },
  {
    id: 'record-by-hand',
    in: /^src\/(?!util\.js)/,
    // 43 copies, one for each thing kept in a save.
    bad: /\b([\w.]+) && typeof \1 === 'object' \? \1 : \{\}/g,
    fix: 'a record read back from a save is savedRecord(raw) from src/util.js',
    was: "const r = raw && typeof raw === 'object' ? raw : {};",
  },
  {
    id: 'race-by-hand',
    in: /^tools\/race-test\.mjs$/,
    // Ten checks each built the whole race by hand, so a new thing the race needs had to be added ten times.
    bad: /createRace\(\{\n/g,
    fix: 'start from newRace({ ... }) at the top of this file and pass only what this check needs different',
    was: 'const race = createRace({\n    api: { setMarker() {}, setObjective() {}, earn() {}, gainXp() {} },',
  },
  {
    id: 'fixed-switch',
    in: /^(?:src|tools)\//,
    // The gate kept its removed dashes and visitor bays behind switches that nothing could ever turn on.
    bad: fixedSwitch,
    fix: 'nothing ever changes this switch: keep the code if it is on, delete it if it is off, and drop the switch',
    was: 'const ENTRANCE = { visitorBays: false };\nfor (let i = 0; ENTRANCE.visitorBays && i < 5; i++) draw(i);',
  },
  {
    id: 'unused-import',
    in: /./,
    bad: unusedImports,
    fix: 'this file never uses one of these names: drop it from the import',
    was: "import { hint, touchMode } from './touch.js';\nif (touchMode()) go();",
  },
  {
    id: 'unused-export',
    in: /^src\//,
    // Nearly 60 names were exported and used by no other file, so nobody could tell what was safe to change.
    bad: unusedExports,
    fix: 'no other file uses this: drop the export, and the code too if nothing here uses it',
    was: 'export const MASSAGE_COST = 60;',
  },
];

const files = ['src', 'tools', '.'].flatMap(dir =>
  readdirSync(join(root, dir), { recursive: dir !== '.', withFileTypes: true })
    .filter(e => e.isFile() && /\.(m?js|html)$/.test(e.name))
    .map(e => relative(root, join(e.parentPath, e.name)).replaceAll('\\', '/')))
  .filter(f => f !== 'tools/lint.mjs');

const find = (rule, text, file) => [...(typeof rule.bad === 'function' ? rule.bad(text, file) : text.matchAll(rule.bad))];
const fails = [];
for (const r of RULES) {
  if (!find(r, r.was).length) fails.push(`tools/lint.mjs: ${r.id} no longer catches the mistake it was written for`);
}
for (const file of files) {
  const rules = RULES.filter(r => r.in.test(file));
  if (!rules.length) continue;
  const text = readFileSync(join(root, file), 'utf8');
  for (const r of rules) for (const m of find(r, text, file)) {
    fails.push(`${file}:${text.slice(0, m.index).split('\n').length}: ${r.id}: ${r.fix}`);
  }
}

if (fails.length) { console.error(fails.join('\n')); process.exit(1); }
console.log(`ok   ${RULES.length} repo rules hold over ${files.length} files`);
