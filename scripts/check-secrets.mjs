// T30 / SEC: no secret value or secret-looking string in tracked files, the client bundle, or server logs.
// Usage: npm run check:secrets   (reads .env for exact values to look for; never prints a value)
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
const walk = (d) => (existsSync(d) ? readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; }) : []);
const SECRET = /(SECRET|KEY|URI|PASSWORD|PASSPHRASE|TOKEN)/, values = [];
if (existsSync('.env')) for (const l of readFileSync('.env', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_]+)=(.+)$/.exec(l.trim()); if (m && SECRET.test(m[1])) { const v = m[2].replace(/^["']|["']$/g, ''); if (v.length >= 12 && !(/127.0.0.1|localhost/.test(v) && !v.includes('@'))) values.push([m[1], v]); } }
const PATTERNS = [
  ['mongodb uri with credentials', /mongodb(?:\+srv)?:\/\/[^\s:"'`<]+:[^\s@"'`<]{3,}@/], ['cloudinary url', /cloudinary:\/\/\d+:[\w-]{10,}@/], ['private key', /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/],
  ['anthropic key', /sk-ant-[\w-]{20,}/], ['google secret', /GOCSPX-[\w-]{10,}/], ['resend key', /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{10,}/], ['aws key', /AKIA[0-9A-Z]{16}/], ['gitlab token', /glpat-[\w-]{15,}/], ['github token', /gh[pousr]_[A-Za-z0-9]{30,}/],
];
const LOG = [...PATTERNS, ['bearer token', /bearer\s+[\w.-]{20,}/i], ['signed media url', /[?&](?:signature|s)=[\w-]{20,}/], ['session cookie', /cs_session=[\w-]{20,}/], ['jwt', /\beyJ[\w-]{20,}\.[\w-]*\./], ['one-time token', /\/(?:invite|g|verify-email|reset-password|magic)\/[\w-]{20,}/]];
const CLIENT_NAMES = ['MONGODB_URI', 'AUTH_SECRET', 'CLOUDINARY_API_SECRET', 'ENCRYPTION_KEYS', 'JOBS_RUNNER_SECRET', 'RESEND_API_KEY', 'ANTHROPIC_API_KEY', 'passwordHash'];
const isText = (f) => !/\.(png|jpe?g|webp|mp4|woff2?|ico|gif|avif|zip|gz)$/i.test(f);
let bad = 0; const report = (area, file, what) => { bad++; console.log('FAIL ' + area + ' ' + file + ': ' + what); };
const scan = (area, files, patterns, extra) => {
  let n = 0;
  for (const f of files.filter(isText)) {
    const s = readFileSync(f, 'utf8'); n++;
    for (const [name, re] of patterns) { const m = re.exec(s); if (m && !/example|placeholder|<|user:pass|localhost|127\.0\.0\.1/i.test(m[0])) report(area, f, name); }
    for (const [k, v] of values) if (s.includes(v)) report(area, f, 'value of ' + k);
    extra?.(f, s);
  }
  console.log(area + ': ' + n + ' files');
  return n;
};
const tracked = execSync('git ls-files', { encoding: 'utf8' }).split('\n').filter(Boolean).filter(existsSync);
if (tracked.some((f) => /(^|\/)\.env(\.|$)/.test(f) && !f.endsWith('.env.example'))) report('repo', '.env', 'tracked by git');
scan('repo', tracked, PATTERNS);
const hist = execSync('git log -p --all --unified=0 -- . ":(exclude)package-lock.json"', { encoding: 'utf8', maxBuffer: 1 << 29 });
for (const [k, v] of values) if (hist.includes(v)) report('git history', '-', 'value of ' + k);
for (const [name, re] of PATTERNS) { const m = re.exec(hist); if (m && !/example|placeholder|<|user:pass|localhost|127\.0\.0\.1/i.test(m[0])) report('git history', '-', name); }
const dist = process.env.NEXT_DIST_DIR || (existsSync('.next-prod') ? '.next-prod' : '.next');
const nClient = scan('client bundle (' + dist + ')', walk(join(dist, 'static')), PATTERNS, (f, s) => { for (const k of CLIENT_NAMES) if (s.includes(k)) report('client bundle', f, 'mentions ' + k); });
if (!nClient) console.log('NOT RUN client bundle: build first');
scan('logs', ['.start.log', '.build.log', '.seed.log'].filter(existsSync), LOG);
console.log(values.length + ' secret values from .env searched; ' + (bad ? bad + ' problems' : 'no problems'));
process.exit(bad ? 1 : 0);
