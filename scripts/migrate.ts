import { closeDb, db } from '../src/lib/db';
import { ensureIndexes, migrate } from '../src/lib/migrations';

const dryRun = process.argv.includes('--dry-run');
const d = await db();
const a = await migrate(d, { dryRun, allowDestructive: process.argv.includes('--allow-destructive'), log: console.log });
if (!dryRun) await ensureIndexes(d, console.log); // additive: new indexes in src/lib/indexes.ts
console.log(dryRun ? 'dry run only' : a.length ? 'applied: ' + a.join(', ') : 'up to date');
await closeDb();
