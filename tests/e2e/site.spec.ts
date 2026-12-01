import { expect, test } from '@playwright/test';
import { as, db, doc, PHONE, toast } from './util';

test('WEB: landing leads to signup and a real demo; pricing comes from the versioned catalogue; help, legal and use cases are reachable', async ({ page }) => {
  await page.goto('/'); await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const main = page.locator('main'); await expect(main.locator('a[href^="/signup"]').first()).toBeVisible(); await expect(main.locator('a[href^="/demo"]').first()).toBeVisible();
  await main.locator('a[href^="/signup"]').first().click(); await page.waitForURL('**/signup**'); await expect(page.locator('input[name=terms]')).toBeVisible();
  await page.goto('/pricing'); const P = (await db()).collection('planCatalogVersions'), solo = (await P.findOne({ code: 'solo', status: 'active' }))!; await expect(page.getByText(solo.tagline).first()).toBeVisible();
  await P.updateOne({ _id: solo._id }, { $set: { tagline: 'Dòng kiểm tra catalog' } });
  try { await page.reload(); await expect(page.getByText('Dòng kiểm tra catalog').first()).toBeVisible(); } finally { await P.updateOne({ _id: solo._id }, { $set: { tagline: solo.tagline } }); }
  for (const u of ['/features', '/use-cases/design', '/use-cases/video', '/use-cases/web', '/help', '/blog', '/changelog', '/legal/terms', '/legal/privacy', '/contact']) { const r = await page.goto(u); expect(r!.status(), u).toBe(200); await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1); }
  await page.goto('/features'); for (const w of [/brief|yêu cầu/i, /góp ý/i, /duyệt/i, /bàn giao/i]) await expect(page.locator('main')).toContainText(w);
  await page.goto('/legal/terms'); await expect(page.locator('main')).toContainText(/chủ dự án|bản mẫu|duyệt/i);
  await page.goto('/'); await page.locator('footer').getByRole('link', { name: /Hướng dẫn|Trợ giúp|Câu hỏi/ }).first().click(); await page.waitForURL('**/help**');
});
test('SEO: sitemap has public pages only, private pages are noindex and never cached, canonical and OG exist', async ({ page, request }) => {
  const map = await (await request.get('/sitemap.xml')).text(); expect(map).toContain('/pricing'); expect(map).not.toMatch(/\/(w|p|admin|account|g)\//); expect(map).not.toContain('ban-duyet');
  const rb = await (await request.get('/robots.txt')).text(); for (const x of ['/w/', '/p/', '/admin', '/api/']) expect(rb).toContain('Disallow: ' + x);
  for (const u of ['/w/ban-duyet', '/p/ban-duyet', '/account']) { const r = await request.get(u, { maxRedirects: 0 }); expect(r.headers()['x-robots-tag']).toContain('noindex'); expect(r.headers()['cache-control']).toContain('no-store'); }
  await page.goto('/pricing'); await expect(page.locator('link[rel=canonical]')).toHaveCount(1); await expect(page.locator('meta[property="og:image"]').first()).toHaveCount(1);
  expect((await request.get('/rss.xml')).status()).toBe(200); const h = await request.get('/api/health'), b = await h.text(); expect(h.status()).toBe(200); expect(b).not.toMatch(/mongo|127\.0\.0\.1|clientspace_/i); expect((await request.get('/api/ready')).status()).toBe(200);
});
test('contact form saves consent and refuses without it', async ({ page }) => {
  await page.goto('/contact'); await page.waitForLoadState('networkidle'); await page.locator('input[name=name]').fill('Khách thử'); await page.locator('form input[name=email]').first().fill('e2e-lead@test.local'); await page.locator('textarea[name=message]').fill('Muốn xem bản demo cho studio 5 người.');
  await page.getByRole('button', { name: /Gửi/ }).click(); await expect(page.getByText(/Cần đồng ý/).first()).toBeVisible();
  await page.locator('input[name=consent]').check(); await page.waitForTimeout(3500); await page.getByRole('button', { name: /Gửi/ }).click();
  await expect.poll(async () => (await doc('marketingLeads', { email: 'e2e-lead@test.local' }))?.consentVersion ?? '').not.toBe('');
});
test('compare: two images side by side and as a slider, two videos seek together', async ({ browser }) => {
  const c = await as(browser, 'an@studio.test'), p = c.page, d = await doc('deliverables', { title: 'Poster ra mắt' });
  await p.goto('/w/ban-duyet/projects/' + d!.projectId + '/d/' + d!._id); await p.getByRole('button', { name: 'So sánh phiên bản' }).click();
  const box = p.getByRole('dialog').or(p.locator('[data-compare]')).first(); await expect(box.locator('img').first()).toBeVisible(); expect(await box.locator('img').count()).toBeGreaterThanOrEqual(2);
  const slider = p.getByRole('button', { name: 'Thanh trượt' }).or(p.getByRole('radio', { name: 'Thanh trượt' })).first();
  if (await slider.isEnabled()) { await slider.click(); const s = p.getByRole('slider', { name: 'Vị trí thanh so sánh' }); await s.focus(); const v = await s.inputValue().catch(() => s.getAttribute('aria-valuenow')); await p.keyboard.press('ArrowRight'); expect(await s.inputValue().catch(() => s.getAttribute('aria-valuenow'))).not.toBe(v); }
  await p.getByRole('button', { name: 'Đóng so sánh' }).click();
  const t = await doc('deliverables', { title: 'Teaser 8 giây' }); await p.goto('/w/ban-duyet/projects/' + t!.projectId + '/d/' + t!._id); await p.getByRole('button', { name: 'So sánh phiên bản' }).click(); await expect(p.locator('video')).toHaveCount(3);
  const cmp = p.getByRole('dialog', { name: 'So sánh phiên bản' }), vids = cmp.locator('video'); await expect(vids).toHaveCount(2); await expect.poll(() => vids.evaluateAll((vs) => vs.every((v) => (v as HTMLVideoElement).readyState >= 1))).toBe(true); await cmp.getByRole('slider', { name: 'Vị trí phát' }).fill('3');
  await expect.poll(async () => vids.evaluateAll((vs) => { const t2 = vs.map((v) => (v as HTMLVideoElement).currentTime); return Math.abs(t2[0] - t2[1]) < 0.35 ? t2.map((x) => Math.round(x)) : t2; })).toEqual([3, 3]);
  await c.ctx.close();
});
test('branding: pale accent refused, portal shows the studio name; theme choice survives reload without a flash', async ({ browser }) => {
  const a = await as(browser, 'an@studio.test'), p = a.page; await p.goto('/w/ban-duyet/settings/branding'); const ac = p.locator('input[name=accent]').first(); await ac.evaluate((e: HTMLInputElement) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(e, '#ffff66'); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); });
  await p.getByRole('button', { name: /Lưu/ }).first().click(); await expect(p.getByText(/Màu quá nhạt/).first()).toBeVisible(); await a.ctx.close();
  const c = await as(browser, 'phuong@khach.test', PHONE); await c.page.goto('/p/ban-duyet'); await expect(c.page.getByText('Studio Bàn Duyệt').first()).toBeVisible();
  await c.page.getByRole('button', { name: 'Đổi sáng/tối' }).click(); const now = await c.page.locator('html').getAttribute('data-theme'); await expect.poll(async () => (await doc('users', { email: 'phuong@khach.test' }))!.theme).toBe(now);
  const html = await (await c.page.request.get('/p/ban-duyet')).text(); expect(/<html[^>]*data-theme="dark"/.test(html)).toBe(now === 'dark'); // the server already knows, so nothing flashes
  await (await db()).collection('users').updateOne({ email: 'phuong@khach.test' }, { $set: { theme: 'system' } }); await c.ctx.close();
});
test('API key and calendar feed: scoped, idempotent, no private task, revocable', async ({ browser, request }) => {
  const w0 = await doc('workspaces', { slug: 'ban-duyet' }), S = (await db()).collection('saasSubscriptions'), old = await S.findOne({ workspaceId: w0!._id });
  await S.updateOne({ workspaceId: w0!._id }, { $set: { planCode: 'agency' } });
  const a = await as(browser, 'an@studio.test'), p = a.page; await p.goto('/w/ban-duyet/settings/integrations'); await p.getByRole('button', { name: /Tạo API key|Tạo khoá|API key/ }).first().click();
  const d = p.getByRole('dialog'); await d.locator('input[name=name]').fill('E2E'); for (const b of await d.locator('input[name="scopes[]"]').all()) await b.check(); await d.getByRole('button', { name: /Tạo/ }).first().click();
  const find = () => p.evaluate(() => [...document.querySelectorAll('input[readonly],code,pre,p')].map((e) => (e as HTMLInputElement).value || e.textContent || '').map((x) => /cs_key_[\w-]{20,}/.exec(x)?.[0] ?? '').find(Boolean) ?? ''); await expect.poll(find).not.toBe(''); const key = await find(); expect(key).not.toBe('');
  expect(await (await db()).collection('apiKeys').countDocuments({ $or: [{ hash: key }, { key }] })).toBe(0);
  const org = await doc('clientOrgs', { name: 'Mộc Trà' }), other = await doc('clientOrgs', { workspaceId: { $ne: org!.workspaceId } }), H = { authorization: 'Bearer ' + key }, body = { clientId: String(org!._id), title: 'Từ website', description: 'Cần banner cho trang chủ', idempotencyKey: 'op_e2e_' + Date.now() };
  const r1 = await request.post('/api/v1/requests', { headers: H, data: body }), r2 = await request.post('/api/v1/requests', { headers: H, data: body }); expect([r1.status(), (await r2.json()).data.duplicate]).toEqual([201, true]);
  expect((await request.post('/api/v1/requests', { headers: H, data: { ...body, clientId: String(other!._id), idempotencyKey: 'op_x_' + Date.now() } })).status()).toBe(422);
  expect((await request.post('/api/v1/requests', { headers: { authorization: 'Bearer cs_saikhoa' }, data: body })).status()).toBe(401);
  expect((await request.fetch('/api/v1/requests', { method: 'OPTIONS', headers: { origin: 'https://evil.test' } })).headers()['access-control-allow-origin']).toBeUndefined();
  await p.goto('/w/ban-duyet/calendar'); const link = async () => { await p.getByRole('button', { name: 'Xuất ICS' }).first().click(); const x = p.getByRole('dialog'); await x.getByRole('button', { name: /Tạo link|Đổi link/ }).click(); await expect(x.locator('input[readonly]')).toHaveValue(/calendar/); return x; };
  const dlg = await link(), feed = await dlg.locator('input[readonly]').inputValue(); const ics = await (await request.get(feed)).text(); expect(ics).toContain('BEGIN:VCALENDAR'); expect(ics).not.toContain('Mua nhạc nền'); expect((await request.get(feed.replace('.ics', 'x.ics'))).status()).toBe(404);
  await dlg.getByRole('button', { name: /Đổi link/ }).click(); await expect(dlg.locator('input[readonly]')).not.toHaveValue(feed); expect((await request.get(feed)).status()).toBe(404);
  await S.updateOne({ workspaceId: w0!._id }, { $set: { planCode: old!.planCode } }); await a.ctx.close(); void toast;
});
