// Repo rules: each one is a mistake that already happened here more than once. Runs before the handling checks.
//   npm run lint
// `was` is the real line from this repo's history: a rule that stops catching it fails too.
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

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
    // 96 copies in 32 files; hash had already drifted into three versions.
    bad: /\bconst (?:clamp = \(\w+, \w+, \w+\)|lerpAngle = |dayKeyOf = |hash = s )|Math\.floor\(\+v \|\| 0\), 0, 99999|\/\^\\d\{4\}-\\d\{2\}-\\d\{2\}\$\/\.test\(v\)/g,
    fix: 'import it from src/util.js: clamp, lerpAngle, hash, dayKeyOf, savedCount, savedDay',
    was: "const clamp = (v, a, b) => Math.max(a, Math.min(b, v));",
  },
];

const files = ['src', 'tools', '.'].flatMap(dir =>
  readdirSync(join(root, dir), { recursive: dir !== '.', withFileTypes: true })
    .filter(e => e.isFile() && /\.(m?js|html)$/.test(e.name))
    .map(e => relative(root, join(e.parentPath, e.name)).replaceAll('\\', '/')))
  .filter(f => f !== 'tools/lint.mjs');

const fails = [];
for (const r of RULES) {
  if (!r.was.match(r.bad)) fails.push(`tools/lint.mjs: ${r.id} no longer catches the mistake it was written for`);
}
for (const file of files) {
  const rules = RULES.filter(r => r.in.test(file));
  if (!rules.length) continue;
  const text = readFileSync(join(root, file), 'utf8');
  for (const r of rules) for (const m of text.matchAll(r.bad)) {
    fails.push(`${file}:${text.slice(0, m.index).split('\n').length}: ${r.id}: ${r.fix}`);
  }
}

if (fails.length) { console.error(fails.join('\n')); process.exit(1); }
console.log(`ok   ${RULES.length} repo rules hold over ${files.length} files`);
