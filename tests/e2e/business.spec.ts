import { expect, test } from '@playwright/test';
import { as, db, doc, PHONE, toast } from './util';

test('SaaS order: buyer orders, platform admin reconciles; owner cannot reach admin', async ({ browser }) => {
  const b = await as(browser, 'bao@khungtre.test'); expect((await b.page.goto('/admin'))!.status()).toBe(404); expect((await b.page.goto('/admin/billing'))!.status()).toBe(404);
  await b.page.goto('/w/khung-tre/settings/billing'); await b.page.getByRole('listitem').filter({ hasText: 'Đang dùng' }).getByRole('button', { name: 'Đặt gói' }).click(); await b.page.getByRole('dialog').getByRole('button', { name: 'Tạo đơn' }).click(); await b.page.waitForURL('**/settings/billing/*');
  const ws = await doc('workspaces', { slug: 'khung-tre' }), o = await doc('saasOrders', { workspaceId: ws!._id }); await b.page.getByRole('button', { name: 'Tôi đã chuyển khoản' }).click(); await toast(b.page, /Đã báo chuyển khoản/);
  const before = (await doc('saasSubscriptions', { workspaceId: ws!._id }))!.periodEnd;
  const a = await as(browser, 'admin@clientspace.test'); await a.page.goto('/admin/billing'); const row = a.page.getByRole('row').filter({ hasText: o!.code }); await row.getByRole('button', { name: 'Đối soát' }).click();
  const d = a.page.getByRole('dialog'); await d.getByLabel('Số tiền trên sao kê').fill('1000'); await d.getByLabel('Nội dung chuyển khoản').fill(o!.code); await d.getByLabel('Mã giao dịch ngân hàng').fill('SB' + Date.now()); await d.getByRole('button', { name: 'Xác nhận và kích hoạt' }).click(); await toast(a.page, /Số tiền thực nhận khác đơn/);
  expect((await doc('saasSubscriptions', { workspaceId: ws!._id }))!.periodEnd).toEqual(before);
  await d.getByLabel('Số tiền trên sao kê').fill(String(o!.amountMinor)); await d.getByRole('button', { name: 'Xác nhận và kích hoạt' }).click(); await toast(a.page, /Đã kích hoạt/);
  const sub = await doc('saasSubscriptions', { workspaceId: ws!._id }); expect(sub!.status).toBe('active'); expect(+sub!.periodEnd).toBeGreaterThan(Date.now() + 27 * 864e5); expect(await (await db()).collection('saasLedger').countDocuments({ orderId: o!._id })).toBe(1);
  await b.page.reload(); await expect(b.page.getByText('Đã kích hoạt')).toBeVisible(); await a.ctx.close(); await b.ctx.close();
});
test('quote: client accepts on a phone → studio converts once → draft payment requests', async ({ browser }) => {
  const ws = await doc('workspaces', { slug: 'ban-duyet' }), q = await doc('quotes', { workspaceId: ws!._id, status: 'sent' }), c = await as(browser, 'phuong@khach.test', PHONE);
  await c.page.goto('/p/ban-duyet/quotes/' + q!._id); await c.page.getByRole('button', { name: 'Chấp thuận báo giá' }).tap(); const d = c.page.getByRole('dialog'); await d.getByRole('button', { name: 'Chấp thuận' }).tap(); await expect(d.getByText(/Hãy xác nhận bạn đồng ý/)).toBeVisible(); await d.getByRole('checkbox').check(); await d.getByRole('button', { name: 'Chấp thuận' }).tap(); await toast(c.page, 'Đã chấp thuận báo giá'); await c.ctx.close();
  const o = await as(browser, 'an@studio.test'); await o.page.goto('/w/ban-duyet/quotes/' + q!._id); await o.page.getByRole('button', { name: 'Tạo dự án và đợt thanh toán' }).click(); await o.page.waitForURL('**/projects/*');
  const n = await (await db()).collection('studioInvoices').find({ quoteId: q!._id }).toArray(); expect(n.map((x) => x.status)).toEqual(['draft']); expect(n[0].totals.totalMinor).toBe(q!.totals.totalMinor); await o.ctx.close();
});
test('change request accepted by the billing contact adds a milestone, revisions and a draft', async ({ browser }) => {
  const ws = await doc('workspaces', { slug: 'ban-duyet' }), cr = await doc('changeRequests', { workspaceId: ws!._id, status: 'sent' }), c = await as(browser, 'phuong@khach.test'); await c.page.goto('/p/ban-duyet/projects/' + cr!.projectId + '/changes'); await c.page.getByRole('button', { name: 'Chấp thuận' }).click(); const d = c.page.getByRole('dialog'); await d.getByRole('checkbox').check(); await d.getByRole('button', { name: 'Chấp thuận' }).click(); await toast(c.page, 'Đã chấp thuận phần phát sinh');
  const x = await doc('changeRequests', { _id: cr!._id }); expect(x!.status).toBe('accepted'); expect((await doc('studioInvoices', { _id: x!.invoiceId }))!.status).toBe('draft'); expect(await doc('milestones', { _id: x!.milestoneId })).toBeTruthy(); await c.ctx.close();
});
test('request: autosaved draft, required fields, double submit makes one request', async ({ browser }) => {
  const { page, ctx } = await as(browser, 'phuong@khach.test'), title = 'E2E yêu cầu ' + Date.now(); await page.goto('/p/ban-duyet/requests/new'); await page.getByRole('button', { name: /Yêu cầu khác/ }).click();
  await page.getByLabel('Tên yêu cầu').fill(title); await expect(page.getByText('Đã lưu nháp')).toBeVisible(); await page.getByRole('button', { name: 'Gửi yêu cầu', exact: true }).last().click(); await expect(page.getByText('Cần điền mục này.').first()).toBeVisible();
  await page.getByLabel('Mục tiêu').fill('Thử'); await page.getByLabel('Đối tượng xem').fill('Khách'); await page.getByLabel(/Kích thước/).fill('1080'); await page.getByRole('button', { name: 'Gửi yêu cầu', exact: true }).last().dblclick(); await page.waitForURL(/requests\/[a-f0-9]{24}$/);
  expect(await (await db()).collection('requests').countDocuments({ title })).toBe(1); expect((await doc('requests', { title }))!.snapshot.answers.goal).toBe('Thử'); await ctx.close();
});
test('kanban: drag saves, a refused move rolls back with the reason', async ({ browser }) => {
  const ws = await doc('workspaces', { slug: 'ban-duyet' }), t = await doc('tasks', { workspaceId: ws!._id, title: 'Chuẩn bị tệp in CMYK' }), { page, ctx } = await as(browser, 'an@studio.test'); await page.goto('/w/ban-duyet/projects/' + t!.projectId + '/tasks');
  const card = page.getByRole('listitem').filter({ hasText: 'Chuẩn bị tệp in CMYK' }).last(), col = (n: string) => page.getByRole('region', { name: n }); await card.dragTo(col('Đang làm')); await expect(col('Đang làm').getByText('Chuẩn bị tệp in CMYK')).toBeVisible(); await expect.poll(async () => (await doc('tasks', { _id: t!._id }))!.status).toBe('doing');
  await page.waitForTimeout(800); await page.getByRole('listitem').filter({ hasText: 'Chuẩn bị tệp in CMYK' }).last().dragTo(col('Xong')); await toast(page, /Việc này đang chờ: Xin duyệt giá nhà in/); await expect(col('Đang làm').getByText('Chuẩn bị tệp in CMYK')).toBeVisible(); expect((await doc('tasks', { _id: t!._id }))!.status).toBe('doing'); await ctx.close();
});
test('demo: isolated workspace, role switch, uploads refused, reset removes it', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }), page = await ctx.newPage(); await page.goto('/demo'); await page.getByRole('button', { name: /Vào với vai studio/ }).click(); await page.waitForURL('**/w/demo-*', { timeout: 60000 }); await expect(page.getByText('Bản demo riêng của bạn.')).toBeVisible(); const slug = new URL(page.url()).pathname.split('/')[2];
  expect((await page.request.post('/api/media/upload-intents', { data: { door: 'w', slug, purpose: 'library', name: 'a.png', bytes: 10, mime: 'image/png' } })).status()).toBe(402);
  expect((await page.goto('/w/ban-duyet'))!.status()).toBe(404);
  // DXM-07: the demo tells the decision story on synthetic data, inside its own workspace.
  const dws = (await doc('workspaces', { slug }))!, off = (await doc('changeOffers', { workspaceId: dws._id }))!; await page.goto('/w/' + slug + '/projects/' + off.projectId + '/offers/' + off._id); await expect(page.getByText('Thêm bản cho màn hình và mạng xã hội').first()).toBeVisible(); expect(await (await db()).collection('studioPayments').countDocuments({ workspaceId: dws._id, projectId: off.projectId })).toBe(0);
  await page.goto('/w/' + slug); await page.getByRole('button', { name: 'Xem với vai khách hàng' }).click(); await page.waitForURL('**/p/demo-*'); await expect(page.getByRole('heading', { name: /việc cần bạn/ })).toBeVisible();
  const real = await (await db()).collection('workspaces').countDocuments({ isDemo: { $ne: true } }); await page.goto('/demo'); await page.getByRole('button', { name: /làm lại từ đầu/ }).click(); await toast(page, /Đã xoá bản demo cũ/); expect(await doc('workspaces', { slug })).toBeNull(); expect(await (await db()).collection('workspaces').countDocuments({ isDemo: { $ne: true } })).toBe(real); await ctx.close();
});
test('guest link: name only, comments, no money, no originals, dies on revoke', async ({ browser }) => {
  const ws = await doc('workspaces', { slug: 'ban-duyet' }), d = await doc('deliverables', { workspaceId: ws!._id, title: 'Teaser 8 giây' }), o = await as(browser, 'an@studio.test'); await o.page.goto('/w/ban-duyet/projects/' + d!.projectId + '/d/' + d!._id); await o.page.getByRole('button', { name: 'Thao tác khác' }).click(); await o.page.getByRole('menuitem', { name: 'Link cho khách mời' }).click(); await o.page.getByLabel('Tên gợi nhớ').fill('Nhạc sĩ'); await o.page.getByRole('button', { name: 'Tạo link' }).click(); const url = new URL(await o.page.getByRole('dialog').getByLabel('Link').inputValue());
  const c = await browser.newContext(PHONE), p = await c.newPage(); await p.goto(url.pathname); await p.getByLabel('Tên của bạn').fill('Anh Tú'); await p.getByRole('button', { name: 'Mở sản phẩm' }).tap(); await p.waitForURL('**/guest'); await p.getByRole('button', { name: 'Góp ý tại đây' }).tap(); await p.getByLabel('Nội dung góp ý').fill('Nhạc vào sớm hơn nhé'); await p.getByRole('button', { name: 'Gửi góp ý' }).tap(); await expect(p.locator('[data-thread]').filter({ hasText: 'Nhạc vào sớm' })).toBeVisible(); await expect(p.getByRole('tab', { name: 'Duyệt' })).toHaveCount(0);
  const v = await doc('assetVersions', { deliverableId: d!._id, number: 2 }); expect((await p.request.get('/api/media/' + v!.assetId + '/content?r=original&dl=1&as=guest')).status()).toBe(404); expect((await p.goto('/p/ban-duyet'))!.url()).toContain('/login');
  await (await db()).collection('guestLinks').updateMany({}, { $set: { revokedAt: new Date() } }); expect((await p.request.get('/api/media/' + v!.assetId + '/content?r=stream&as=guest')).status()).toBe(401); await c.close(); await o.ctx.close();
});
test('CSRF, hostile bodies and job endpoint', async ({ browser, playwright, baseURL }) => {
  const { page, ctx } = await as(browser, 'an@studio.test'), cookies = (await ctx.cookies()).map((c) => c.name + '=' + c.value).join('; '), api = await playwright.request.newContext({ baseURL });
  expect((await api.post('/api/media/upload-intents', { headers: { cookie: cookies, origin: 'https://evil.example' }, data: {} })).status()).toBe(403);
  const r = await page.request.post('/api/media/upload-intents', { data: { door: 'w', slug: { $ne: null }, purpose: 'library', name: 'x', bytes: 1 } }); expect(r.status()).toBe(422); expect(Object.keys((await r.json()).error)).toContain('fields');
  expect((await page.request.post('/api/media/finalize', { data: 'x'.repeat(300_000), headers: { 'content-type': 'application/json' } })).status()).toBe(422);
  expect((await api.post('/api/jobs/run')).status()).toBe(403); expect((await api.post('/api/webhooks/payments', { data: '{}' })).status()).toBe(404); expect((await api.get('/api/v1/projects')).status()).toBe(401);
  const csv = await page.request.get('/api/export/ban-duyet/tasks'); expect(csv.headers()['content-type']).toContain('text/csv');
  const x = await page.request.get('/api/search?ws=khung-tre&door=w&q=phim'); expect(x.status()).toBe(404);
  await ctx.close(); await api.dispose();
});
