import path from 'node:path';
import { closeDb, db, mongo } from '../src/lib/db';
import { backup } from '../src/modules/ops/backup';

// npm run backup [-- --out <dir>]   BACKUP_PASSPHRASE=… encrypts every file (AES-256-GCM).
const i = process.argv.indexOf('--out'), dir = path.resolve(i > 0 ? process.argv[i + 1] : path.join('backups', new Date().toISOString().replace(/[:.]/g, '-')));
const m = await backup(await mongo(), await db(), dir, { passphrase: process.env.BACKUP_PASSPHRASE, log: console.log });
console.log('\nBackup: ' + dir + '\n' + Object.keys(m.collections).length + ' collections, ' + m.media.count + ' media entries, ' + (m.encrypted ? 'encrypted' : 'NOT encrypted: contains personal data and password hashes, store it accordingly'));
await closeDb();
