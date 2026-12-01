// SEC-12: licences of every installed package, read from the lockfile and node_modules (nothing is downloaded).
import { existsSync, readFileSync } from 'node:fs';
const OK = /^(MIT|MIT-0|ISC|BSD-[23]-Clause|0BSD|Apache-2\.0|CC0-1\.0|CC-BY-4\.0|BlueOak-1\.0\.0|Unlicense|Python-2\.0|OFL-1\.1|MPL-2\.0|LGPL-3\.0-or-later|Zlib|WTFPL)$/;
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')), seen = new Map(), bad = [];
for (const [p, v] of Object.entries(lock.packages)) {
  if (!p || v.link) continue;
  const f = p + '/package.json', pkg = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null;
  const l = String(v.license ?? (typeof pkg?.license === 'string' ? pkg.license : pkg?.license?.type ?? pkg?.licenses?.map((x) => x.type).join(' OR ') ?? 'UNKNOWN'));
  seen.set(l, (seen.get(l) ?? 0) + 1);
  // Inside an OR any accepted option is enough; inside an AND all of them are needed.
  const pass = l.replace(/[()]/g, '').split(' OR ').some((o) => o.split(' AND ').every((x) => OK.test(x.trim())));
  if (!pass) bad.push((v.dev ? 'dev  ' : 'prod ') + p.replace('node_modules/', '') + ': ' + l);
}
for (const [l, n] of [...seen].sort((a, b) => b[1] - a[1])) console.log(String(n).padStart(5) + '  ' + l);
console.log(bad.length ? '\nNeeds a decision:\n' + bad.join('\n') : '\nAll licences are on the allow list.');
process.exit(bad.length ? 1 : 0);
