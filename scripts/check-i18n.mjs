// Lists t('…') source strings that have no English entry. Strings that reach t() through a variable (status labels,
// navigation) cannot be seen statically; they are listed by hand in i18n.en.ts.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(p) ? [p] : []; });
const unescape = (s) => s.replace(/\\(['"`])/g, '$1');
const used = new Map();
for (const f of walk('src')) {
  const s = readFileSync(f, 'utf8');
  for (const m of s.matchAll(/(?<![\w.])tr?\(\s*(['"`])((?:\\.|(?!\1).)*?)\1/g)) {
    if (m[1] === '`' && m[2].includes('${')) continue;
    if (!used.has(unescape(m[2]))) used.set(unescape(m[2]), f);
  }
}
const en = readFileSync('src/lib/i18n.en.ts', 'utf8') + readFileSync('src/lib/i18n.en.studio.ts', 'utf8'), has = new Set();
for (const m of en.matchAll(/(['"])((?:\\.|(?!\1).)*?)\1\s*:/g)) has.add(unescape(m[2]));
const missing = [...used].filter(([k]) => !has.has(k));
if (process.argv.includes('--list')) for (const [k, f] of missing) console.log(JSON.stringify(k) + '\t' + f);
console.log(`${used.size} strings, ${used.size - missing.length} translated, ${missing.length} missing`);
process.exit(missing.length && process.argv.includes('--strict') ? 1 : 0);
