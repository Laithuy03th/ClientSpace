// Measures server response times and browser load on a running LOCAL production build.
// Numbers only mean something together with the printed conditions.
import { chromium } from '@playwright/test';
import os from 'node:os';

const BASE = process.env.BASE ?? 'http://localhost:3100', PASS = process.env.PASS ?? 'local-only-pass-1', N = 20;
if (!/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(BASE + '/')) throw new Error('perf.mjs only measures a local server');
const b = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'msedge' });
async function login(email, o = {}) {
  const c = await b.newContext(o), p = await c.newPage();
  await p.goto(BASE + '/login', { waitUntil: 'networkidle' });
  const f = p.locator('form:has(input[name=password])');
  await f.locator('input[name=email]').fill(email);
  await f.locator('input[name=password]').fill(PASS);
  await f.locator('button[type=submit]').click();
  await p.waitForURL((u) => !u.pathname.startsWith('/login'));
  return { c, p };
}
const pct = (a, q) => a.sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))];
console.log('Conditions: ' + os.cpus()[0].model.trim() + ' x' + os.cpus().length + ', ' + Math.round(os.totalmem() / 2 ** 30) + ' GB, ' + os.platform() + ', Node ' + process.version + ', server + MongoDB + browser on one machine, seed data, ' + new Date().toISOString());

const s = await login('an@studio.test'), k = await login('phuong@khach.test', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
await s.p.goto(BASE + '/w/ban-duyet/projects');
const hrefs = await s.p.locator('a[href*="/projects/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
const proj = hrefs.find((h) => /projects\/[a-f0-9]{24}$/.test(h));
await k.p.goto(BASE + '/p/ban-duyet');
const room = await k.p.locator('a[href*="/d/"]').first().getAttribute('href');

const rows = [['landing', s.c, '/'], ['studio home', s.c, '/w/ban-duyet'], ['project', s.c, proj], ['tasks', s.c, proj + '/tasks'], ['clients', s.c, '/w/ban-duyet/clients'], ['invoices', s.c, '/w/ban-duyet/invoices'], ['reports', s.c, '/w/ban-duyet/reports'], ['portal home', k.c, '/p/ban-duyet'], ['review room', k.c, room], ['search API', s.c, '/api/search?ws=ban-duyet&door=w&q=poster'], ['health', s.c, '/api/health']];
console.log('\nServer response, full body, ' + N + ' sequential requests after 2 warm-ups (ms)');
console.log('page'.padEnd(14) + 'p50'.padStart(7) + 'p95'.padStart(7) + 'KB'.padStart(8));
for (const [n, c, u] of rows) {
  const t = []; let size = 0;
  for (let i = 0; i < N + 2; i++) { const a = performance.now(), r = await c.request.get(BASE + u), body = await r.body(); if (i > 1) t.push(performance.now() - a); size = body.length; }
  console.log(n.padEnd(14) + pct(t, 0.5).toFixed(0).padStart(7) + pct(t, 0.95).toFixed(0).padStart(7) + (size / 1024).toFixed(0).padStart(8));
}
console.log('\nBrowser, cold cache, 4x CPU slowdown, 1.6 Mbps down / 150 ms, 390x844');
console.log('page'.padEnd(14) + 'FCP'.padStart(7) + 'LCP'.padStart(7) + 'CLS'.padStart(7) + 'JS KB'.padStart(8) + 'all KB'.padStart(8));
for (const [n, c, u] of [['landing', s.c, '/'], ['portal home', k.c, '/p/ban-duyet'], ['review room', k.c, room], ['studio home', s.c, '/w/ban-duyet']]) {
  const ctx = await b.newContext({ storageState: await c.storageState(), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), p = await ctx.newPage(), d = await ctx.newCDPSession(p);
  let js = 0, all = 0; const types = new Map();
  await d.send('Network.enable');
  await d.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 90_000 });
  await d.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  d.on('Network.responseReceived', (e) => types.set(e.requestId, e.type));
  d.on('Network.loadingFinished', (e) => { all += e.encodedDataLength; if (types.get(e.requestId) === 'Script') js += e.encodedDataLength; });
  await p.addInitScript(() => {
    window.__l = 0; window.__c = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__l = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__c += e.value; }).observe({ type: 'layout-shift', buffered: true });
  });
  await p.goto(BASE + u, { waitUntil: 'load', timeout: 90000 });
  await p.waitForTimeout(3000);
  const m = await p.evaluate(() => ({ f: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0, l: window.__l, c: window.__c }));
  console.log(n.padEnd(14) + m.f.toFixed(0).padStart(7) + m.l.toFixed(0).padStart(7) + m.c.toFixed(3).padStart(7) + (js / 1024).toFixed(0).padStart(8) + (all / 1024).toFixed(0).padStart(8));
  await ctx.close();
}
await b.close();
