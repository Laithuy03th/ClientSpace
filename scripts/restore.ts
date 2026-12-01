import path from 'node:path';
import { closeDb, mongo } from '../src/lib/db';
import { env } from '../src/lib/env';
import { restore } from '../src/modules/ops/backup';

// npm run restore -- --from backups/<dir> --to clientspace_restore [--drop]   Never restores over MONGODB_DB_NAME.
const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const from = arg('--from'), to = arg('--to');
if (!from || !to) { console.error('Usage: npm run restore -- --from <backup dir> --to <sandbox database> [--drop]'); process.exit(2); }
const target = (await mongo()).db(to);
if (process.argv.includes('--drop')) {
  if (to === env().MONGODB_DB_NAME || !/restore|sandbox|drill/.test(to)) { console.error('--drop only works on a database whose name contains restore, sandbox or drill'); process.exit(2); }
  await target.dropDatabase();
}
const r = await restore(target, env().MONGODB_DB_NAME, path.resolve(from), { passphrase: process.env.BACKUP_PASSPHRASE });
for (const c of r.checks) console.log((c.ok ? 'ok   ' : 'FAIL ') + c.name + (c.detail ? ' (' + c.detail + ')' : ''));
const bad = r.checks.filter((c) => !c.ok).length;
console.log('\n' + (r.checks.length - bad) + '/' + r.checks.length + ' checks passed in ' + to);
await closeDb();
process.exit(bad ? 1 : 0);
