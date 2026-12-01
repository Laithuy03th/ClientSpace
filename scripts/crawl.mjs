// Visits every screen as several roles at three sizes and reports console errors, HTTP errors, horizontal overflow and axe violations.
// Usage: BASE=http://localhost:3100 PASS=... node scripts/crawl.mjs   (needs a seeded local database)
import { chromium } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { MongoClient } from 'mongodb';
import { mkdirSync, writeFileSync } from 'node:fs';
const BASE = process.env.BASE ?? 'http://localhost:3100', PASS = process.env.PASS ?? 'local-only-pass-1', only = process.env.ONLY;
const c = await MongoClient.connect(process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27027/?replicaSet=rs0'), d = c.db(process.env.MONGODB_DB_NAME ?? 'clientspace');
const ws = await d.collection('workspaces').findOne({ slug: 'ban-duyet' }), f = { workspaceId: ws._id }, one = (n, q = {}) => d.collection(n).findOne({ ...f, ...q });
const poster = await one('deliverables', { title: 'Poster ra mắt' }), teaser = await one('deliverables', { title: 'Teaser 8 giây' }), inv = await one('studioInvoices', { status: 'issued' }), q = await one('quotes', { status: 'sent' }), qa = await one('quotes', { status: 'accepted' }), req = await one('requests', { status: 'submitted' }), org = await one('clientOrgs', { name: 'Mộc Trà' }), ord = await one('saasOrders');
// EN=1 crawls the English interface; the showcase is opened for the visit and closed again.
const U = d.collection('users'), restore = []; await d.collection('workspaces').updateOne({ _id: ws._id }, { $set: { 'showcase.enabled': true, 'showcase.headline': 'Crawl', 'showcase.about': '', 'showcase.services': [], 'showcase.items': [], 'showcase.testimonials': [] } }); restore.push(() => d.collection('workspaces').updateOne({ _id: ws._id }, { $unset: { showcase: 1 } }));
if (process.env.EN) { await U.updateMany({}, { $set: { locale: 'en' } }); restore.push(() => U.updateMany({}, { $set: { locale: 'vi' } })); }
// V2: the project that carries the decision story.
const sign = await one('projects', { name: 'Biển hiệu cửa hàng trà' }), of = (n) => d.collection(n).findOne({ projectId: sign._id }), sp = '/projects/' + sign._id, sd = (await of('deliverables'))._id, so = (await of('changeOffers'))._id, si = (await of('feedbackIssues'))._id, sr = (await of('releaseBundles'))._id;
const VERIFY = '/verify/khong-co-nua';
const W = '/w/ban-duyet', P = '/p/ban-duyet', pr = '/projects/' + poster.projectId, room = pr + '/d/' + poster._id, vroom = '/projects/' + teaser.projectId + '/d/' + teaser._id;
const SETS = {
  '-': ['/', '/features', '/pricing', '/use-cases/design', '/use-cases/video', '/use-cases/web', '/demo', '/contact', '/help', '/blog', '/blog/vi-sao-mot-vong-sua-can-dinh-nghia', '/changelog', '/legal/terms', '/legal/privacy', '/login', '/signup', '/forgot-password', '/invite/khong-co', '/g/khong-co', '/s/khong-co', '/s/ban-duyet', '/verify/khong-co', VERIFY, '/denied', '/khong-ton-tai'],
  'an@studio.test': ['', '/my-work', '/activity', '/projects', '/projects/new', pr, pr + '/tasks', pr + '/tasks?view=list', pr + '/timeline', pr + '/discussion', pr + '/changes', pr + '/people', pr + '/budget', pr + '/settings', room, room + '?v=1', vroom, sp + '/scope', sp + '/offers/' + so, sp + '/decisions', sp + '/verify/' + sd, sp + '/scenario', sp + '/release', sp + '/release/' + sr, sp + '/campaign', '/clients/' + org._id + '/rules', '/reports?tab=decisions', '/evidence/' + poster._id, '/requests', '/requests?tab=queue', '/requests/new', '/requests/' + req._id, '/clients', '/clients?tab=leads', '/clients/' + org._id, '/calendar', '/media', '/media?trash=1', '/quotes', '/quotes/new', '/quotes/' + q._id, '/quotes/' + qa._id, '/invoices', '/invoices?tab=retainers', '/invoices?tab=recurring', '/invoices/new', '/invoices/' + inv._id, '/payments', '/time', '/time?tab=approve', '/time?tab=load', '/time?tab=rates', '/reports', '/reports?tab=revenue', '/reports?tab=profit', '/reports?tab=health', '/reports?tab=export', '/settings', '/settings/showcase', '/settings/team', '/settings/roles', '/settings/branding', '/settings/forms', '/settings/forms?form=new', '/settings/billing', '/settings/billing/' + ord._id, '/settings/usage', '/settings/automation', '/settings/integrations', '/settings/audit', '/settings/data'].map((x) => W + x).concat(['/account', '/account/security', '/account/notifications', '/account/notifications?tab=prefs', '/account/data', '/support']),
  'phuong@khach.test': ['', '/decisions', '/rules', sp + '/scope', sp + '/offers/' + so, sp + '/issues/' + si, sp + '/decisions', sp + '/verify/' + sd, '/projects', pr, room, vroom, pr + '/changes', pr + '/discussion', '/requests', '/requests/new', '/requests/' + req._id, '/files', '/invoices', '/invoices/' + inv._id, '/quotes/' + q._id, '/evidence/' + poster._id].map((x) => P + x),
  'dang@studio.test': ['', '/projects', pr, pr + '/tasks', '/media', '/time', '/settings', '/settings/team'].map((x) => W + x),
  'admin@clientspace.test': ['', '/billing', '/billing?tab=ledger', '/workspaces', '/users', '/plans', '/jobs', '/providers', '/support', '/growth', '/system', '/audit'].map((x) => '/admin' + x),
};
const sizes = [[1440, 900], [768, 1024], [390, 844]], bad = [], axe = new Map();
const b = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'msedge' });
mkdirSync('artifacts/shots', { recursive: true });
let n = 0;
for (const [email, paths] of Object.entries(SETS)) {
  if (only && !email.includes(only)) continue;
  const ctx0 = await b.newContext(); let state;
  if (email === '-' && process.env.EN) state = { cookies: [{ name: 'cs_locale', value: 'en', domain: 'localhost', path: '/', expires: -1, httpOnly: false, secure: false, sameSite: 'Lax' }], origins: [] };
  if (email !== '-') { const p = await ctx0.newPage(); await p.goto(BASE + '/login'); await p.fill('input[name=email] >> nth=0', email); await p.fill('input[name=password]', PASS); await p.click('form:has(input[name=password]) button[type=submit]'); await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 }); state = await ctx0.storageState(); }
  await ctx0.close();
  for (const [w, h] of sizes) {
    const ctx = await b.newContext({ storageState: state, viewport: { width: w, height: h }, hasTouch: w < 1000, isMobile: w < 700, colorScheme: process.env.DARK ? 'dark' : 'light' }); let p, errs = []; const open = async () => { p = await ctx.newPage(); listen(); };
    const listen = () => {
    p.on('console', (m) => m.type() === 'error' && errs.push('console: ' + m.text().slice(0, 160))); p.on('pageerror', (e) => errs.push('pageerror: ' + e.message.slice(0, 160))); p.on('response', (r) => r.status() >= 500 && errs.push('http ' + r.status() + ' ' + r.url().slice(0, 100))); };
    await open();
    for (const path of paths) {
      errs = []; n++;
      try { await p.goto(BASE + path, { waitUntil: 'load', timeout: 45000 }); await p.waitForTimeout(/\/d\//.test(path) ? 900 : 250); } catch (e) { errs.push('goto ' + e.message.slice(0, 80)); }
      let r; try { r = await p.evaluate(() => { const o = document.documentElement.scrollWidth - document.documentElement.clientWidth; const small = [...document.querySelectorAll('button,a[href],input,select')].filter((e) => { const b = e.getBoundingClientRect(), s = getComputedStyle(e); return b.width > 0 && b.height > 0 && b.height < 20 && s.display !== 'inline' && e.type !== 'hidden' && !e.closest('svg'); }).length; return { o, small, h1: document.querySelectorAll('h1').length, err: /gặp sự cố|something went wrong/i.test(document.body.innerText) }; }); } catch (e) { bad.push(email + ' ' + w + ' ' + path + ' → TAB ' + e.message.slice(0, 60)); await p.close().catch(() => {}); await open(); continue; }
      if (r.o > 1) errs.push('OVERFLOW ' + r.o); if (r.err) errs.push('ERROR PAGE'); if (r.h1 !== 1) errs.push('h1=' + r.h1);
      const real = errs.filter((e) => !(/khong|denied/.test(path) && /404|40\d/.test(e)));
      if (real.length) bad.push(email + ' ' + w + ' ' + path + ' → ' + [...new Set(real)].join(' | '));
      if (w === 1440 || (w === 390 && email !== '-')) { const a = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze().catch(() => null); for (const v of a?.violations ?? []) for (const node of v.nodes.slice(0, 3)) { const k = v.id + ' [' + v.impact + '] ' + node.target.join(' ').slice(0, 110); if (!axe.has(k)) axe.set(k, { path, w, html: node.html.slice(0, 160), msg: node.any[0]?.message?.slice(0, 140) ?? '' }); } }
      if (process.env.SHOTS) await p.screenshot({ path: 'artifacts/shots/' + (email.split('@')[0] + path).replace(/[^\w]+/g, '_').slice(0, 90) + '-' + w + '.png' });
    }
    await ctx.close();
  }
}
await b.close(); for (const r of restore) await r(); await c.close();
console.log(n + ' page views'); console.log('\nPROBLEMS ' + bad.length); bad.forEach((x) => console.log(x));
console.log('\nAXE ' + axe.size); for (const [k, v] of axe) console.log(k, '\n   ', v.path, v.w, v.html, '\n   ', v.msg);
writeFileSync('artifacts/crawl.json', JSON.stringify({ at: new Date().toISOString(), views: n, bad, axe: [...axe] }, null, 1));
