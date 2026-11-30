import { createInterface } from 'node:readline/promises';
import { closeDb, col } from '../src/lib/db';
import { audit } from '../src/modules/ops/events';
import type { PlatformRole } from '../src/lib/schema';

// npm run admin:grant -- <email> <admin|finance|support|none> [--yes]
const [email, role] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!email || !['admin', 'finance', 'support', 'none'].includes(role)) { console.error('usage: admin:grant -- <email> <admin|finance|support|none>'); process.exit(1); }
const U = await col('users'), u = await U.findOne({ email: email.toLowerCase(), isDemo: { $ne: true } });
if (!u || !u.emailVerifiedAt) { console.error('No verified user with that e-mail. They must sign in once first.'); await closeDb(); process.exit(1); }
if (!process.argv.includes('--yes')) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const ans = await rl.question('Set platform role "' + role + '" for ' + u.name + ' <' + email + '>? Type the e-mail to confirm: ');
  rl.close();
  if (ans.trim().toLowerCase() !== email.toLowerCase()) { console.error('Not confirmed.'); await closeDb(); process.exit(1); }
}
await U.updateOne({ _id: u._id }, { $set: { platformRoles: role === 'none' ? [] : [role as PlatformRole] } });
await audit({ scope: 'platform', actorName: 'CLI', action: 'platform.role_set', target: String(u._id), data: { role } });
console.log(role === 'none' ? 'Revoked.' : 'Granted ' + role + '. Revoke with: npm run admin:grant -- ' + email + ' none');
await closeDb();
