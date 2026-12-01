import { capabilities, env } from '../src/lib/env';
import { closeDb } from '../src/lib/db';
import { deliver } from '../src/modules/notifications/email';
import { closeSmtp, verifySmtp } from '../src/modules/notifications/smtp';

// npm run mail:test                      check the connection and sign-in only
// npm run mail:test -- you@example.com   also send one real message
const to = process.argv[2], e = env();
console.log('EMAIL_PROVIDER=' + e.EMAIL_PROVIDER + (e.EMAIL_PROVIDER === 'smtp' ? ', ' + (e.SMTP_HOST ?? '(no host)') + ':' + e.SMTP_PORT : ''));
if (!capabilities().email) { console.error('NOT RUN: e-mail is not fully configured. SMTP needs SMTP_HOST and EMAIL_FROM (and usually SMTP_USER, SMTP_PASS).'); process.exit(2); }
let bad = 0;
if (e.EMAIL_PROVIDER === 'smtp') { const r = await verifySmtp(); console.log(r.ok ? 'PASS connection and sign-in' : 'FAIL ' + r.error); if (!r.ok) bad++; }
if (to && !bad) {
  try { console.log('send: ' + (await deliver({ to, template: 'notify', data: { title: 'Thư thử từ ClientSpace', body: 'Nếu bạn đọc được thư này thì SMTP đã hoạt động.', url: e.APP_URL, portal: '' } }))); }
  catch (x) { bad++; console.log('FAIL ' + (x as Error).message); }
}
closeSmtp(); await closeDb();
process.exit(bad ? 1 : 0);
