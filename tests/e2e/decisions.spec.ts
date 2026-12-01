import { expect, test } from '@playwright/test';
import { as, db, doc, PHONE, toast } from './util';

// The three V2 journeys, on the seeded project that carries the decision story. Every step is a real click in a real browser.
test.describe.configure({ mode: 'serial' });
const NAME = 'Biển hiệu cửa hàng trà';
let pid = '', did = '', oid = '', xid = '', rid = '';
test.beforeAll(async () => {
  const d = await db(), p = (await d.collection('projects').findOne({ name: NAME }))!, id = async (c: string) => String((await d.collection(c).findOne({ projectId: p._id }))!._id);
  pid = String(p._id); did = await id('deliverables'); oid = await id('changeOffers'); xid = await id('feedbackIssues'); rid = await id('releaseBundles');
});
const P = (x: string) => '/p/ban-duyet/projects/' + pid + x, W = (x: string) => '/w/ban-duyet/projects/' + pid + x;

test('V204 V217 V233 W1 on a phone: three choices, one confirmation, scope r2 and a draft invoice; nothing internal leaves the studio', async ({ browser }) => {
  const { page, ctx } = await as(browser, 'phuong@khach.test', PHONE);
  await page.goto('/p/ban-duyet/decisions');
  await page.getByRole('link', { name: /Thêm bản cho màn hình/ }).first().click();
  await page.waitForURL(/offers/);
  const html = await page.content(), rsc = await (await page.request.get(page.url(), { headers: { RSC: '1' } })).text();
  for (const secret of ['Dùng lại hình đã vẽ', 'effortLow', 'marginMinor', 'Dàn bản ngang', 'Đã xem lịch của nhóm']) { expect(html).not.toContain(secret); expect(rsc).not.toContain(secret); }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  // The second tab stays on the version it opened.
  const old = await ctx.newPage();
  await old.goto(P('/offers/' + oid));
  await old.getByRole('button', { name: 'Chọn phương án C' }).tap();
  await old.getByLabel(/Tôi đã đọc và đồng ý/).check();
  await page.getByRole('button', { name: 'Chọn phương án A' }).tap();
  await expect(page.getByText(/phí 2\.500\.000/)).toBeVisible();
  await page.getByRole('button', { name: 'Chốt phương án A' }).tap();
  await expect(page.getByLabel(/Tôi đã đọc và đồng ý/)).toBeVisible();
  const d = await db(), p0 = (await d.collection('projects').findOne({ name: NAME }))!;
  expect((await doc('changeOffers', { projectId: p0._id }))!.status).toBe('sent'); // not ticked, not agreed
  await page.getByLabel(/Tôi đã đọc và đồng ý/).check();
  await page.getByRole('button', { name: 'Chốt phương án A' }).tap();
  await toast(page, 'Đã chốt phương án');
  await old.getByRole('button', { name: 'Chốt phương án C' }).tap();
  await expect(old.getByRole('region', { name: 'Thông báo' }).or(old.locator('form [role=alert]')).getByText(/\S/).first()).toBeVisible();
  const p = (await d.collection('projects').findOne({ name: NAME }))!, o = (await d.collection('changeOffers').findOne({ projectId: p._id }))!;
  expect(o.acceptance.optionKey).toBe('A'); expect(p.baselineRevision).toBe(2);
  expect(await d.collection('scopeBaselines').countDocuments({ projectId: p._id, status: 'active' })).toBe(1);
  expect(await d.collection('changeRequests').countDocuments({ projectId: p._id })).toBe(1);
  const inv = await d.collection('studioInvoices').find({ projectId: p._id }).toArray();
  expect(inv).toHaveLength(1); expect(inv[0].status).toBe('draft');
  await page.goto(P('/scope')); await expect(page.getByText('Poster ngang').first()).toBeVisible();
  await ctx.close();
});

test('W1 the studio sees the trail; another studio sees nothing', async ({ browser }) => {
  const { page, ctx } = await as(browser, 'an@studio.test');
  await page.goto(W('/offers/' + oid)); await expect(page.getByText('Đã chốt').first()).toBeVisible();
  await page.goto(W('/decisions')); await expect(page.getByText(/QĐ-\d+/).first()).toBeVisible();
  await ctx.close();
  const b = await as(browser, 'bao@khungtre.test');
  { const r = await b.page.goto(W('/offers/' + oid)); expect([403, 404]).toContain(r!.status()); await b.ctx.close(); }
});

test('V228 a half-written reason survives a reload and is gone after sign-out', async ({ browser }) => {
  const { page, ctx } = await as(browser, 'phuong@khach.test');
  await page.goto(P('/issues/' + xid));
  await page.waitForTimeout(400);
  await page.getByLabel('Lý do').fill('Đang nghĩ dở'); await page.reload();
  await expect(page.getByLabel('Lý do')).toHaveValue('Đang nghĩ dở');
  await page.getByRole('button', { name: 'Tài khoản', exact: true }).click(); await page.getByRole('menuitem', { name: 'Đăng xuất' }).click();
  await page.waitForURL((u) => /login/.test(u.pathname) || u.pathname === '/');
  expect(await page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('cs-draft')))).toEqual([]);
  await ctx.close();
});

test('V233 W2: the named person settles two opposing comments by keyboard, with a reason', async ({ browser }) => {
  const { page, ctx } = await as(browser, 'phuong@khach.test');
  await page.goto(P('/issues/' + xid));
  await expect(page.getByText('Những ý kiến này trái nhau')).toBeVisible();
  await page.getByRole('radio', { name: /B · Nhỏ, thêm mã QR/ }).focus(); await page.keyboard.press('Space');
  await page.keyboard.press('Tab'); await page.keyboard.type('QR dẫn đường tốt hơn.');
  await page.getByLabel('Đây là quyết định của phía chúng tôi').focus(); await page.keyboard.press('Space');
  await page.getByRole('button', { name: 'Chốt', exact: true }).focus(); await page.keyboard.press('Enter');
  await toast(page, /Đã chốt, lưu thành QĐ-/);
  await page.reload();
  await expect(page.getByText('QR dẫn đường tốt hơn.').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Chốt', exact: true })).toHaveCount(0);
  await ctx.close();
});

test('V210 W2: the maker claims, cannot confirm their own claim, the client confirms row by row', async ({ browser }) => {
  const s = await as(browser, 'an@studio.test'), claim = s.page.getByRole('button', { name: 'Khai đã sửa' });
  await s.page.goto(W('/verify/' + did));
  await expect(claim.first()).toBeVisible(); const n = await claim.count(); expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) {
    await claim.first().click();
    const dlg = s.page.getByRole('dialog');
    if (!i) { // draw a box on the new version
      await dlg.locator('img').scrollIntoViewIfNeeded(); await s.page.waitForTimeout(300);
      const b = (await dlg.locator('img').boundingBox())!;
      await s.page.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.3); await s.page.mouse.down(); await s.page.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.5, { steps: 4 }); await s.page.mouse.up();
    }
    await dlg.getByLabel('Ghi chú').fill('Đã chỉnh theo yêu cầu.');
    await dlg.getByRole('button', { name: 'Khai kết quả' }).click(); await expect(dlg).toHaveCount(0); await expect(claim).toHaveCount(n - i - 1);
  }
  await s.page.getByRole('button', { name: 'Xác nhận', exact: true }).first().click();
  await s.page.getByRole('dialog').getByRole('button', { name: 'Lưu kết quả' }).click();
  await expect(s.page.getByText('Người khai đã sửa không tự xác nhận phần của mình.').first()).toBeVisible();
  await s.ctx.close();
  const { page, ctx } = await as(browser, 'phuong@khach.test', PHONE), ok = page.getByRole('button', { name: 'Xác nhận', exact: true });
  await page.goto(P('/verify/' + did));
  await expect(ok.first()).toBeVisible(); const m = await ok.count(); expect(m).toBe(n);
  for (let i = 0; i < m; i++) { await ok.first().tap(); const dlg = page.getByRole('dialog'); await dlg.getByRole('button', { name: 'Lưu kết quả' }).tap(); await expect(dlg).toHaveCount(0); await expect(ok).toHaveCount(m - i - 1); }
  const d = (await doc('deliverables', { title: 'Biển hiệu' }))!;
  expect(await (await db()).collection('evidenceItems').countDocuments({ deliverableId: d._id, result: 'pass' })).toBe(m);
  expect(await (await db()).collection('evidenceItems').countDocuments({ deliverableId: d._id, 'regions.0': { $exists: true } })).toBe(1);
  await expect(page.getByText(/Xác nhận từng mục không phải là duyệt sản phẩm/)).toBeVisible();
  expect(d.status).not.toBe('approved');
  await ctx.close();
});

test('V220 V223 W3: the hand-over stays shut until the exact version is approved, then opens, downloads and is acknowledged', async ({ browser }) => {
  const s = await as(browser, 'an@studio.test');
  await s.page.goto(W('/release/' + rid));
  await expect(s.page.getByRole('button', { name: 'Phát hành cho khách' })).toBeDisabled();
  await expect(s.page.getByText(/Chưa duyệt đúng bản này/)).toBeVisible();
  await s.page.goto(W('/d/' + did + '?v=2'));
  await s.page.getByRole('button', { name: 'Yêu cầu duyệt' }).click();
  await s.page.getByRole('dialog').getByRole('button', { name: 'Gửi yêu cầu duyệt' }).click(); await toast(s.page, 'Đã gửi yêu cầu duyệt');
  const c = await as(browser, 'phuong@khach.test', PHONE);
  await c.page.goto(P('/release/' + rid)); await expect(c.page.getByText(/Không tìm thấy/).first()).toBeVisible(); expect(await c.page.content()).not.toContain('Tệp in và bản đăng'); expect((await c.page.request.get('/api/release/' + rid + '/manifest?as=client')).status()).toBe(404); // a draft is not the client's yet
  await c.page.goto(P('/d/' + did + '?v=2'));
  await c.page.getByRole('button', { name: 'Duyệt bản v2' }).tap();
  const dlg = c.page.getByRole('dialog');
  await dlg.getByLabel(/Tôi đã xem đúng bản v2/).check(); await dlg.getByRole('button', { name: 'Duyệt bản v2' }).tap(); await toast(c.page, 'Đã duyệt bản v2');
  await s.page.goto(W('/release/' + rid));
  // The accepted change moved the scope to r2 after this bundle was drafted. The gate says so, and it is not silently passed.
  await expect(s.page.getByText(/Phạm vi đã đổi sang r2/)).toBeVisible();
  await s.page.getByRole('button', { name: 'Phát hành cho khách' }).click(); await toast(s.page, 'Đã phát hành gói');
  await c.page.goto(P('/release/' + rid));
  const dl = c.page.waitForEvent('download');
  await c.page.getByRole('button', { name: 'Tải', exact: true }).first().tap(); expect(await (await dl).failure()).toBeNull();
  await c.page.getByLabel('Tôi đã nhận đủ tệp trong gói này').check(); await c.page.getByRole('button', { name: 'Xác nhận', exact: true }).tap(); await toast(c.page, 'Đã xác nhận nhận gói');
  expect((await (await db()).collection('releaseReceipts').find({}).toArray()).map((r) => r.kind)).toContain('acknowledged');
  const mf = await c.page.request.get('/api/release/' + rid + '/manifest?as=client'); expect(mf.status()).toBe(200);
  expect(await mf.text()).not.toMatch(/effort|margin|Dùng lại hình đã vẽ/i);
  await s.ctx.close(); await c.ctx.close();
});
