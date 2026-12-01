import { closeDb } from '../src/lib/db';
import { closeSmtp } from '../src/modules/notifications/smtp';
import { tick } from '../src/modules/ops/handlers';

// One pass by default; --watch polls every 15s while this terminal stays open (it is not a 24/7 scheduler).
const watch = process.argv.includes('--watch');
do {
  const r = await tick({ max: 200, budgetMs: 50_000 });
  console.log(new Date().toISOString(), JSON.stringify(r));
  if (watch) await new Promise((ok) => setTimeout(ok, 15_000));
} while (watch);
closeSmtp();
await closeDb();
