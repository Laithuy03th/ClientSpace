import { expect, test } from '@playwright/test';
import { v2 as cloudinary } from 'cloudinary';
import { readFileSync, readdirSync } from 'node:fs';
import { as, db, doc, png, toast } from './util';

// Real account, opt-in: bash scripts/e2e-up.sh --cloudinary && E2E_CLOUDINARY=1 npx playwright test cloudinary
// Two small synthetic files go to <CLOUDINARY_FOLDER>/_e2e and are removed again. The database stays local.
test.skip(!process.env.E2E_CLOUDINARY, 'needs a Cloudinary account');
test.describe.configure({ mode: 'serial' });
const mine = async () => (await db()).collection('mediaAssets').find({ provider: 'cloudinary' }).toArray();
test.afterAll(async () => {
  const env = Object.fromEntries(readFileSync('.env', 'utf8').split(/\r?\n/).map((l) => /^(CLOUDINARY_[A-Z_]+)=(.*)$/.exec(l)).filter(Boolean).map((m) => [m![1], m![2]]));
  cloudinary.config({ cloud_name: env.CLOUDINARY_CLOUD_NAME, api_key: env.CLOUDINARY_API_KEY, api_secret: env.CLOUDINARY_API_SECRET });
  for (const a of await mine()) if (String(a.publicId).includes('/_e2e/')) await cloudinary.uploader.destroy(a.publicId, { resource_type: a.resourceType, type: 'authenticated', invalidate: true });
});
test('MED-01/05/09 image: browser → Cloudinary → review; nothing readable without a right', async ({ browser }) => {
  const d = (await doc('deliverables', { title: 'Poster ra mắt' }))!, room = '/projects/' + d.projectId + '/d/' + d._id, s = await as(browser, 'an@studio.test'), p = s.page, seen: string[] = [];
  p.on('request', (r) => seen.push(r.url())); await p.goto('/w/ban-duyet' + room); await p.getByRole('tab', { name: 'Phiên bản' }).click(); await p.getByLabel('Thay đổi trong bản này').fill('Qua Cloudinary thật'); await p.locator('[data-room] input[type=file]').first().setInputFiles({ name: 'v3.png', mimeType: 'image/png', buffer: await png('#224466', 1000, 1250) }); await p.waitForURL(/v=3/, { timeout: 40_000 });
  const img = p.locator('[data-room] img.checker'); await expect.poll(() => img.evaluate((e: HTMLImageElement) => e.naturalWidth), { timeout: 20_000 }).toBeGreaterThan(500);
  const a = (await mine())[0]; expect([a.deliveryType, a.status, a.width, a.height]).toEqual(['authenticated', 'ready', 1000, 1250]); expect(a.publicId).toContain('/_e2e/');
  expect(seen.some((u) => u.startsWith('https://api.cloudinary.com/v1_1/') && u.endsWith('/image/upload'))).toBe(true); expect(seen.filter((u) => u.includes('res.cloudinary.com'))).toEqual([]); // no long-lived delivery URL ever reaches the browser
  await p.getByRole('button', { name: 'Gửi cho khách' }).click(); await toast(p, /Đã gửi bản v3/);
  const url = '/api/media/' + a._id + '/content?r='; const c = await as(browser, 'phuong@khach.test'), o = await as(browser, 'bao@khungtre.test'), anon = await browser.newContext();
  for (const r of ['thumb', 'preview']) { expect((await c.page.request.get(url + r + '&as=client')).status(), r).toBe(200); expect((await o.page.request.get(url + r)).status()).toBe(404); expect((await anon.request.get(url + r)).status()).toBe(401); }
  expect([402, 403]).toContain((await c.page.request.get(url + 'original&dl=1&as=client')).status()); const orig = await s.page.request.get(url + 'original', { maxRedirects: 0 }); expect(orig.status()).toBe(302); expect(orig.headers().location).toContain('api.cloudinary.com'); expect(orig.headers().location).toContain('expires_at');
  const plain = cloudinary.url(a.publicId, { cloud_name: a.cloud, type: 'authenticated', secure: true, format: a.format }); expect((await anon.request.get(plain)).status()).toBeGreaterThanOrEqual(400); expect((await anon.request.get(plain.replace('/authenticated/', '/upload/'))).status()).toBeGreaterThanOrEqual(400);
  for (const x of [s.ctx, c.ctx, o.ctx, anon]) await x.close();
});
test('MED-02 video: upload, play and seek through the expiring URL', async ({ browser }) => {
  const d = (await doc('deliverables', { title: 'Teaser 8 giây' }))!, s = await as(browser, 'an@studio.test'), p = s.page; await p.goto('/w/ban-duyet/projects/' + d.projectId + '/d/' + d._id); await p.getByRole('tab', { name: 'Phiên bản' }).click(); await p.locator('[data-room] input[type=file]').first().setInputFiles('seed-assets/' + readdirSync('seed-assets').find((f) => f.endsWith('v1.mp4'))!); await p.waitForURL(/v=3/, { timeout: 60_000 });
  const v = p.locator('[data-room] video').first(); await expect.poll(() => v.evaluate((e: HTMLVideoElement) => e.duration), { timeout: 30_000 }).toBeGreaterThan(7); await v.evaluate((e: HTMLVideoElement) => { e.muted = true; e.currentTime = 5; }); await expect.poll(() => v.evaluate((e: HTMLVideoElement) => !e.seeking && e.readyState >= 2 && Math.abs(e.currentTime - 5) < 0.3), { timeout: 20_000 }).toBe(true);
  const a = (await mine()).find((x) => x.kind === 'video')!; expect(a.durationMs).toBeGreaterThan(7000); expect((await (await browser.newContext()).request.get('/api/media/' + a._id + '/content?r=stream')).status()).toBe(401); await s.ctx.close();
});
test('voice comment through Cloudinary: audio-only file is accepted, played, and private', async ({ browser }) => {
  const d = (await doc('deliverables', { title: 'Poster ra mắt' }))!, c = await as(browser, 'phuong@khach.test', { permissions: ['microphone'] }), p = c.page; await p.goto('/p/ban-duyet/projects/' + d.projectId + '/d/' + d._id); await p.waitForTimeout(1200);
  await p.getByRole('button', { name: 'Góp ý chung' }).click(); const box = p.getByRole('region', { name: 'Góp ý mới' }); await box.getByRole('button', { name: 'Ghi âm góp ý' }).click(); await p.waitForTimeout(2200); await box.getByRole('button', { name: 'Dừng ghi âm' }).click(); await expect(box.locator('audio')).toBeVisible({ timeout: 40_000 }); await p.getByRole('button', { name: 'Gửi góp ý' }).click(); await expect(p.locator('article audio').first()).toBeVisible();
  const a = (await mine()).find((x) => x.purpose === 'voice')!, au = p.locator('article audio').first(); expect(a.status).toBe('ready'); await au.evaluate((e: HTMLAudioElement) => { e.muted = true; return e.play(); }); await expect.poll(() => au.evaluate((e: HTMLAudioElement) => e.currentTime), { timeout: 20_000 }).toBeGreaterThan(0.1);
  expect((await (await browser.newContext()).request.get('/api/media/' + a._id + '/content?r=stream')).status()).toBe(401); await c.ctx.close();
});
