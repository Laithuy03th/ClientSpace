// Opens every screen of a deployed site as each seeded role, read-only, and reports speed and problems per page.
// Usage: BASE=https://… PASS=<shared seed password> node --env-file=.env scripts/live-audit.mjs   (MONGODB_URI must be the deployed database)
//   ONLY=chu,khach        limit to some accounts (local part of the email)
//   OUT=artifacts/live.json   where the raw numbers go
// It only navigates (GET). Page views can still record what the app records on a view (sessions, "seen" marks).
import { chromium } from '@playwright/test';
import { MongoClient } from 'mongodb';
import { mkdirSync, writeFileSync } from 'node:fs';
const BASE = (process.env.BASE ?? '').replace(/\/$/, ''), PASS = process.env.PASS, only = process.env.ONLY?.split(',');
if (!BASE || !PASS) { console.error('Set BASE and PASS.'); process.exit(1); }
const c = await MongoClient.connect(process.env.MONGODB_URI), d = c.db(process.env.MONGODB_DB_NAME);
const ws = await d.collection('workspaces').findOne({ slug: 'moc-xanh' }); if (!ws) { console.error('No moc-xanh workspace in this database.'); process.exit(1); }
const f = { workspaceId: ws._id }, one = (n, q = {}) => d.collection(n).findOne({ ...f, ...q });
const P = async (name) => one('projects', { name }), D = async (p, title) => one('deliverables', { projectId: p._id, title });
const rm = await P('Rừng Mây: mùa khai trương'), tx = await P('Tết Xanh: chiến dịch tặng mầm cây'), nm = await P('Nhà Mộc: trang giới thiệu'), sm = await P('Sông Mây: bộ hình phim ngắn');
const poster = await D(rm, 'Poster khai trương'), film = await D(rm, 'Phim giới thiệu 9 giây'), trailer = await D(sm, 'Trailer 9 giây');
const offer = await one('changeOffers', { projectId: rm._id }), issue = await one('feedbackIssues', { projectId: rm._id }), bundle = await one('releaseBundles', {});
const quote = await one('quotes', { title: 'Gói mùa khai trương' }), inv = await one('studioInvoices', { title: 'Rừng Mây · đợt 2' }), req = await one('requests', {}), oR = await one('clientOrgs', { name: 'Rừng Mây Resort' });
const W = '/w/moc-xanh', Pp = '/p/moc-xanh', pr = '/projects/' + rm._id;
const studioProject = ['', '/tasks', '/tasks?view=list', '/timeline', '/discussion', '/changes', '/people', '/budget', '/settings', '/scope', '/decisions', '/offers/' + offer?._id, '/release', bundle ? '/release/' + bundle._id : null, '/d/' + poster._id, '/d/' + film._id, '/verify/' + poster._id].filter((x) => x != null && !x.endsWith('/undefined')).map((x) => W + pr + x);
const plan = {
  '-': ['/', '/features', '/pricing', '/use-cases/design', '/help', '/blog', '/changelog', '/demo', '/contact', '/login', '/signup', '/s/moc-xanh', '/legal/privacy'],
  chu: ['', '/my-work', '/activity', '/projects', '/projects/new', '/requests', '/requests/' + req._id, '/quotes', '/quotes/' + quote._id, '/invoices', '/invoices/' + inv._id, '/payments', '/time', '/reports', '/clients', '/clients/' + oR._id, '/clients/' + oR._id + '/rules', '/media', '/calendar', '/ask', '/evidence/' + poster._id, '/projects/' + tx._id + '/campaign', '/projects/' + nm._id + '/scenario', '/settings', '/settings/team', '/settings/roles', '/settings/branding', '/settings/billing', '/settings/usage', '/settings/automation', '/settings/integrations', '/settings/forms', '/settings/data', '/settings/audit', '/settings/showcase'].map((x) => W + x).concat(studioProject),
  quanly: ['', '/my-work', '/projects', pr, pr + '/tasks', pr + '/d/' + poster._id, '/requests', '/time', '/reports', '/clients', '/calendar'].map((x) => W + x),
  thietke: ['', '/my-work', '/projects', pr, pr + '/tasks', pr + '/d/' + poster._id, '/time', '/calendar', '/media'].map((x) => W + x),
  ketoan: ['', '/invoices', '/invoices/' + inv._id, '/payments', '/quotes', '/reports', '/time', '/clients'].map((x) => W + x),
  khach: ['', '/projects', pr, pr + '/d/' + poster._id, pr + '/d/' + film._id, pr + '/scope', pr + '/decisions', offer ? pr + '/offers/' + offer._id : null, issue ? pr + '/issues/' + issue._id : null, pr + '/verify/' + poster._id, pr + '/changes', pr + '/discussion', '/decisions', '/rules', '/invoices', '/invoices/' + inv._id, '/files', '/requests', '/quotes/' + quote._id].filter(Boolean).map((x) => Pp + x),
  xem: ['', '/projects', '/projects/' + sm._id + '/d/' + trailer._id, '/projects/' + sm._id + '/verify/' + trailer._id].map((x) => Pp + x),
  nentang: ['', '/billing', '/workspaces', '/users', '/plans', '/jobs', '/providers', '/support', '/growth', '/system', '/audit'].map((x) => '/admin' + x),
};
const b = await chromium.launch({ channel: 'msedge' }), rows = [];
for (const [who, paths] of Object.entries(plan)) {
  if (only && !only.includes(who)) continue;
  const ctx = await b.newContext({ viewport: { width: 1366, height: 860 } }), p = await ctx.newPage(); let errs = [];
  p.on('console', (m) => m.type() === 'error' && errs.push('console: ' + m.text().slice(0, 140)));
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message.slice(0, 140)));
  p.on('response', (r) => r.status() >= 500 && errs.push('http ' + r.status() + ' ' + new URL(r.url()).pathname.slice(0, 80)));
  if (who !== '-') {
    await p.goto(BASE + '/login'); await p.fill('input[name=email] >> nth=0', who + '@mocxanh.test'); await p.fill('input[name=password]', PASS);
    await p.click('form:has(input[name=password]) button[type=submit]');
    try { await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 }); } catch { console.log('LOGIN FAILED ' + who); await ctx.close(); continue; }
  }
  for (const path of paths) {
    errs = []; const t0 = Date.now(); let status = 0;
    try { const r = await p.goto(BASE + path, { waitUntil: 'load', timeout: 60000 }); status = r?.status() ?? 0; await p.waitForTimeout(300); } catch (e) { errs.push('goto ' + e.message.slice(0, 80)); }
    const m = await p.evaluate(() => new Promise((ok) => {
      const n = performance.getEntriesByType('navigation')[0]; let lcp = 0;
      try { new PerformanceObserver((l) => { for (const e of l.getEntries()) lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch {}
      setTimeout(() => ok({ ttfb: Math.round(n.responseStart - n.requestStart), dcl: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd), lcp: Math.round(lcp), bytes: n.transferSize, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, errorPage: /gặp sự cố|something went wrong|không tìm thấy|not found/i.test(document.querySelector('main')?.innerText.slice(0, 400) ?? '') }), 50);
    })).catch(() => ({}));
    const row = { who, path: path.replace(/[0-9a-f]{24}/g, ':id'), status, wall: Date.now() - t0, ...m, errs: [...new Set(errs)] };
    rows.push(row);
    const flag = status >= 400 || row.errs.length || m.errorPage || m.overflow > 1 ? '  ⚠ ' + [status >= 400 ? 'status ' + status : '', m.errorPage ? 'error/404 text' : '', m.overflow > 1 ? 'overflow ' + m.overflow : '', ...row.errs].filter(Boolean).join(' | ') : '';
    console.log(who.padEnd(8), String(status).padEnd(4), ('ttfb ' + m.ttfb).padEnd(10), ('lcp ' + m.lcp).padEnd(10), row.path + flag);
  }
  await ctx.close();
}
// Isolation checks from the post-deploy list (DEPLOY_FREE §8), read-only: a stored file needs a session, another studio's
// owner gets 404 on this studio's URLs, /api/ready answers.
const iso = [];
if (!only || only.includes('iso')) {
  const ctx = await b.newContext(), p = await ctx.newPage(), check = (name, status, ok) => { iso.push({ name, status, ok }); console.log('iso'.padEnd(8), String(status).padEnd(4), (ok ? 'ok   ' : 'FAIL ') + name); };
  const asset = await d.collection('mediaAssets').findOne({ ...f, status: 'ready', purpose: { $nin: ['logo', 'avatar'] } }, { projection: { _id: 1 } });
  if (asset) { const r = await p.request.get(BASE + '/api/media/' + asset._id + '/content', { maxRedirects: 0 }); check('media file without a session is refused', r.status(), r.status() >= 400); }
  const ready = await p.request.get(BASE + '/api/ready'); check('/api/ready', ready.status(), ready.status() === 200);
  await p.goto(BASE + '/login'); await p.fill('input[name=email] >> nth=0', 'chukhungtruc@mocxanh.test'); await p.fill('input[name=password]', PASS);
  await p.click('form:has(input[name=password]) button[type=submit]');
  try {
    await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 });
    for (const path of [W, W + pr, Pp, Pp + pr]) { const r = await p.goto(BASE + path); check('owner of khung-truc opens ' + path.replace(/[0-9a-f]{24}/g, ':id'), r?.status() ?? 0, r?.status() === 404); }
  } catch { check('owner of khung-truc signs in', 0, false); }
  await ctx.close();
}
await b.close(); await c.close();
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const by = Object.groupBy(rows, (r) => r.who);
console.log('\nmedian TTFB / LCP per account:'); for (const [w, rs] of Object.entries(by)) console.log('  ' + w.padEnd(8) + ' ttfb ' + med(rs.map((r) => r.ttfb)) + ' ms, lcp ' + med(rs.map((r) => r.lcp)) + ' ms, worst ttfb ' + Math.max(...rs.map((r) => r.ttfb)) + ' ms (' + rs.reduce((a, r) => (r.ttfb > a.ttfb ? r : a)).path + ')');
// The assistant page shows "not found" by design while AI is off: status 404, or 200 when the page shell was already streamed.
const expected = (r) => r.path === W + '/ask' && (r.status === 404 || (r.status === 200 && r.errorPage));
const bad = rows.filter((r) => !expected(r) && (r.status >= 400 || r.errs.length || r.errorPage || r.overflow > 1));
console.log(bad.length + ' page(s) with problems out of ' + rows.length + (rows.some(expected) ? ' (/ask 404 is expected while AI is off)' : '') + '; isolation checks failed: ' + iso.filter((x) => !x.ok).length + ' of ' + iso.length);
mkdirSync('artifacts', { recursive: true }); writeFileSync(process.env.OUT ?? 'artifacts/live-audit.json', JSON.stringify({ rows, iso }, null, 1));
