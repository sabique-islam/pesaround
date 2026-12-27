// Repo rules: each one is a mistake that already happened here more than once. Runs before the handling checks.
//   npm run lint
// `was` is the real line from this repo's history: a rule that stops catching it fails too.
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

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
    fix: "call outbid(api, 'me', d, 'stall') from src/interplay.js; a new claimant of F goes in its CLAIMS table",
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
    bad: /\bconst (?:clamp = \(\w+, \w+, \w+\)|lerpAngle = |dayKeyOf = |hash = s |esc = )|Math\.floor\(\+v \|\| 0\), 0, 99999|\/\^\\d\{4\}-\\d\{2\}-\\d\{2\}\$\/\.test\(v\)|\* 16807\b|setDate\(\w+\.getDate\(\) - 1\)|\bst\[k\] > t\b/g,
    fix: 'import it from src/util.js: clamp, lerpAngle, hash, randomFrom, dayKeyOf, eveningOf, holdDays, savedCount, savedDay, esc',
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
    id: 'unused-import',
    in: /./,
    bad: unusedImports,
    fix: 'this file never uses one of these names: drop it from the import',
    was: "import { hint, touchMode } from './touch.js';\nif (touchMode()) go();",
  },
];

const files = ['src', 'tools', '.'].flatMap(dir =>
  readdirSync(join(root, dir), { recursive: dir !== '.', withFileTypes: true })
    .filter(e => e.isFile() && /\.(m?js|html)$/.test(e.name))
    .map(e => relative(root, join(e.parentPath, e.name)).replaceAll('\\', '/')))
  .filter(f => f !== 'tools/lint.mjs');

const find = (rule, text) => [...(typeof rule.bad === 'function' ? rule.bad(text) : text.matchAll(rule.bad))];
const fails = [];
for (const r of RULES) {
  if (!find(r, r.was).length) fails.push(`tools/lint.mjs: ${r.id} no longer catches the mistake it was written for`);
}
for (const file of files) {
  const rules = RULES.filter(r => r.in.test(file));
  if (!rules.length) continue;
  const text = readFileSync(join(root, file), 'utf8');
  for (const r of rules) for (const m of find(r, text)) {
    fails.push(`${file}:${text.slice(0, m.index).split('\n').length}: ${r.id}: ${r.fix}`);
  }
}

if (fails.length) { console.error(fails.join('\n')); process.exit(1); }
console.log(`ok   ${RULES.length} repo rules hold over ${files.length} files`);
