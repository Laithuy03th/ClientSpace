import { expect, test } from '@playwright/test';
import { as, db, doc, PHONE, png, toast } from './util';

test.describe.configure({ mode: 'serial' });
let room = '', proom = '', did: any, pid: any;

test.beforeAll(async () => {
  const ws = await doc('workspaces', { slug: 'ban-duyet' }), d = await doc('deliverables', { workspaceId: ws!._id, title: 'Poster ra mắt' });
  did = d!._id; pid = d!.projectId; room = '/w/ban-duyet/projects/' + pid + '/d/' + did; proom = '/p/ban-duyet/projects/' + pid + '/d/' + did;
});

test('T12 pin: click position is stored normalised and stays on the artwork through zoom, resize and phone', async ({ browser }) => {
  const { page, ctx } = await as(browser, 'an@studio.test');
  await page.goto(room + '?v=2');
  const art = page.locator('[data-room] img.checker'); await expect(art).toBeVisible(); await page.waitForTimeout(400);
  await page.getByRole('button', { name: 'Ghim góp ý' }).click();
  const b0 = (await art.boundingBox())!, X = 0.82, Y = 0.17;
  await page.mouse.click(b0.x + b0.width * X, b0.y + b0.height * Y);
  const body = 'E2E ghim ' + Date.now();
  await page.getByLabel('Nội dung góp ý').fill(body);
  await page.getByRole('button', { name: 'Gửi góp ý' }).click();
  await expect(page.locator('[data-thread]').filter({ hasText: body })).toBeVisible();
  const c = await doc('comments', { body }), th = await doc('threads', { _id: c!.threadId });
  expect(Math.abs(th!.anchor.x - X)).toBeLessThan(0.004); expect(Math.abs(th!.anchor.y - Y)).toBeLessThan(0.004);
  const check = async (p: typeof page) => {
    const pin = p.locator('[data-pin="' + th!.number + '"]'); await expect(pin).toBeAttached();
    const a = (await p.locator('[data-room] img.checker').boundingBox())!, style = await pin.evaluate((e: HTMLElement) => ({ l: parseFloat(e.style.left), t: parseFloat(e.style.top), b: e.parentElement!.getBoundingClientRect() }));
    const nx = (style.b.x + style.l - a.x) / a.width, ny = (style.b.y + style.t - a.y) / a.height;
    expect(Math.abs(nx - th!.anchor.x)).toBeLessThan(0.004); expect(Math.abs(ny - th!.anchor.y)).toBeLessThan(0.004);
  };
  await check(page);
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Phóng to' }).click();
  await page.waitForTimeout(400); await check(page);
  await page.setViewportSize({ width: 900, height: 700 }); await page.waitForTimeout(400); await check(page);
  await ctx.close();
  const m = await as(browser, 'phuong@khach.test', PHONE);
  await m.page.goto(proom + '?v=2'); await expect(m.page.locator('[data-room] img.checker')).toBeVisible(); await m.page.waitForTimeout(400); await check(m.page);
  await m.ctx.close();
});

test('VER-03 feedback of v1 stays on v1; old version warns and cannot be approved', async ({ browser }) => {
  const { page, ctx } = await as(browser, 'phuong@khach.test');
  await page.goto(proom + '?v=1');
  await expect(page.getByText(/Bạn đang xem v1/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Duyệt bản/ })).toHaveCount(0);
  await page.getByRole('tab', { name: /Tất cả/ }).click();
  await expect(page.getByText('Tiêu đề hơi nhỏ', { exact: false }).first()).toBeVisible();
  await page.goto(proom + '?v=2');
  await page.getByRole('tab', { name: /Tất cả/ }).click();
  await expect(page.getByText('Tiêu đề hơi nhỏ', { exact: false })).toHaveCount(0);
  await ctx.close();
});

test('T13 internal feedback never reaches the client: HTML, feed API, search', async ({ browser }) => {
  const { page, ctx } = await as(browser, 'phuong@khach.test');
  const res = await page.goto(proom + '?v=2'), html = await res!.text();
  expect(html).not.toContain('nhớ đổi tên miền');
  const feed = await page.request.get('/api/review/' + did + '/feed?who=p:ban-duyet&v=2'); expect(feed.ok()).toBe(true);
  expect(await feed.text()).not.toContain('nhớ đổi tên miền');
  expect(await (await page.request.get('/api/search?ws=ban-duyet&door=p&q=' + encodeURIComponent('tên miền'))).text()).not.toContain('nhớ đổi');
  // The client cannot borrow the studio door.
  expect((await page.request.get('/api/review/' + did + '/feed?who=w:ban-duyet&v=2')).status()).toBe(404);
  expect((await page.goto('/w/ban-duyet'))!.status()).toBe(404);
  await ctx.close();
});

test('upload v3 → publish → request review (studio); stale v2 cycle is withdrawn', async ({ browser }) => {
  const { page, ctx } = await as(browser, 'an@studio.test');
  await page.goto(room);
  await page.getByRole('tab', { name: 'Phiên bản' }).click();
  await page.getByLabel('Thay đổi trong bản này').fill('Dời dòng phụ đề khỏi mép mặt trời.');
  await page.locator('[data-room] input[type=file]').first().setInputFiles({ name: 'poster-v3.png', mimeType: 'image/png', buffer: await png('#1f3b2c', 1600, 2000) });
  await page.waitForURL(/v=3/);
  await page.getByRole('button', { name: 'Gửi cho khách' }).click();
  await toast(page, 'Đã gửi bản v3 cho khách');
  expect((await doc('reviewCycles', { deliverableId: did, versionNumber: 2 }))!.status).toBe('canceled');
  await page.getByRole('button', { name: 'Yêu cầu duyệt' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Gửi yêu cầu duyệt' }).click();
  await toast(page, 'Đã gửi yêu cầu duyệt');
  await ctx.close();
});

test('T28 client on a phone: home → pin → approve v3 → evidence; T19 original locked until paid', async ({ browser }) => {
  const { page, ctx } = await as(browser, 'phuong@khach.test', PHONE);
  await page.goto('/p/ban-duyet');
  await page.getByRole('link', { name: /Poster ra mắt · v3/ }).first().click();
  await expect(page.locator('[data-room] img.checker')).toBeVisible();
  // Comment by tapping the artwork.
  await page.getByRole('button', { name: 'Ghim góp ý' }).tap();
  await page.waitForTimeout(350);
  const a = (await page.locator('[data-room] img.checker').boundingBox())!;
  await page.touchscreen.tap(a.x + a.width * 0.4, a.y + a.height * 0.35);
  await page.getByLabel('Nội dung góp ý').fill('Từ điện thoại: ổn rồi, chốt được.');
  await page.getByRole('button', { name: 'Gửi góp ý' }).tap();
  await expect(page.locator('[data-thread]').filter({ hasText: 'Từ điện thoại' })).toBeVisible();
  const asset = (await doc('assetVersions', { deliverableId: did, number: 3 }))!.assetId, dl = '/api/media/' + asset + '/content?r=original&dl=1&as=client';
  expect((await page.request.get(dl)).status()).toBe(403); // not approved yet
  await page.getByRole('button', { name: 'Duyệt bản v3' }).tap();
  const dlg = page.getByRole('dialog');
  await expect(dlg.getByText('Còn 1 góp ý đang mở')).toBeVisible();
  await dlg.getByRole('button', { name: 'Duyệt bản v3' }).tap();
  await expect(dlg.getByText('Hãy xác nhận bạn đã xem đúng phiên bản.')).toBeVisible();
  await dlg.getByLabel(/Tôi đã xem đúng bản v3/).check();
  await dlg.getByRole('button', { name: 'Duyệt bản v3' }).tap();
  await toast(page, 'Đã duyệt bản v3');
  const dec = await doc('reviewDecisions', { deliverableId: did, decision: 'approve' });
  expect(dec!.snapshot.versionNumber).toBe(3); expect(dec!.snapshot.asset.checksum).toMatch(/^([a-f0-9]{64}|[a-f0-9]{32})$/);
  expect((await page.request.get(dl)).status()).toBe(402); // approved but unpaid
  await page.goto('/p/ban-duyet/evidence/' + did);
  await expect(page.getByRole('heading', { name: 'Biên bản duyệt' })).toBeVisible();
  await expect(page.getByText(/nhớ đổi tên miền/)).toHaveCount(0);
  await page.goto('/p/ban-duyet/files');
  await expect(page.getByText('Chờ thanh toán').first()).toBeVisible();
  await ctx.close();
});

test('T06 media: anonymous, other tenant and tampered local URLs get nothing', async ({ browser, playwright, baseURL }) => {
  const a3 = (await doc('assetVersions', { deliverableId: did, number: 3 }))!.assetId, anon = await playwright.request.newContext({ baseURL });
  for (const r of ['thumb', 'preview', 'stream', 'original']) expect((await anon.get('/api/media/' + a3 + '/content?r=' + r)).status(), r).toBe(401);
  expect((await anon.get('/api/media/public/' + a3)).status()).toBe(404);
  expect([403, 404]).toContain((await anon.get('/api/media/local/file?k=x&e=9999999999999&n=&s=bad')).status()); // 404 when the local provider is off
  const o = await as(browser, 'bao@khungtre.test');
  for (const r of ['thumb', 'preview', 'original']) expect((await o.page.request.get('/api/media/' + a3 + '/content?r=' + r)).status(), r).toBe(404);
  for (const p of [room, '/w/ban-duyet/projects/' + pid, '/p/ban-duyet', '/w/ban-duyet/evidence/' + did]) expect((await o.page.goto(p))!.status(), p).toBe(404);
  await o.ctx.close();
  // Expiring URL: valid now, refused after its time even with a valid signature for another expiry.
  const me = await as(browser, 'an@studio.test'), r = await me.page.request.get('/api/media/' + a3 + '/content?r=stream', { maxRedirects: 0 });
  const r2 = await me.page.request.get('/api/media/' + a3 + '/content?r=original', { maxRedirects: 0 });
  expect(r.status()).toBe(200); expect(r2.status()).toBe(302);
  const loc = new URL(r2.headers()['location'], baseURL); expect((await anon.get(loc.href)).status()).toBe(200);
  loc.searchParams.set(loc.searchParams.has('e') ? 'e' : 'expires_at', '1'); expect([401, 403]).toContain((await anon.get(loc.href)).status()); // local | Cloudinary
  const range = await me.page.request.get('/api/media/' + a3 + '/content?r=original', { headers: { Range: 'bytes=0-9' } }); expect(range.status()).toBe(206); expect((await range.body()).length).toBe(10);
  await me.ctx.close(); await anon.dispose();
});

test('INV: client claim → studio reconciles on the real amount → original unlocks', async ({ browser }) => {
  const ws = await doc('workspaces', { slug: 'ban-duyet' }), v = await doc('studioInvoices', { workspaceId: ws!._id, projectId: pid, status: 'issued' });
  const c = await as(browser, 'phuong@khach.test', PHONE);
  await c.page.goto('/p/ban-duyet/invoices/' + v!._id);
  await c.page.getByRole('button', { name: 'Tôi đã chuyển khoản' }).tap();
  await c.page.getByRole('dialog').getByRole('button', { name: 'Gửi cho studio' }).dblclick();
  await toast(c.page, /Đã báo cho studio/);
  expect(await (await db()).collection('studioPayments').countDocuments({ invoiceId: v!._id, status: 'pending_verification' })).toBe(1);
  const o = await as(browser, 'an@studio.test');
  await o.page.goto('/w/ban-duyet/payments');
  await o.page.getByRole('button', { name: 'Xác nhận' }).first().click();
  const d = o.page.getByRole('dialog'); await d.getByLabel('Mã giao dịch ngân hàng').fill('E2E' + Date.now()); await d.getByRole('button', { name: 'Xác nhận đã nhận' }).click();
  await toast(o.page, /Đã ghi nhận/);
  const asset = (await doc('assetVersions', { deliverableId: did, number: 3 }))!.assetId, r = await c.page.request.get('/api/media/' + asset + '/content?r=original&dl=1&as=client');
  expect(r.status()).toBe(200); expect(r.headers()['content-disposition']).toContain('attachment');
  await c.ctx.close(); await o.ctx.close();
});

test('VID timestamp, range and frame annotations; markers seek; letterbox stays aligned', async ({ browser }) => {
  const ws = await doc('workspaces', { slug: 'ban-duyet' }), d = await doc('deliverables', { workspaceId: ws!._id, title: 'Teaser 8 giây' });
  const { page, ctx } = await as(browser, 'phuong@khach.test');
  await page.goto('/p/ban-duyet/projects/' + d!.projectId + '/d/' + d!._id + '?v=1');
  const video = page.locator('video'); await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState), { timeout: 15000 }).toBeGreaterThan(0);
  await page.getByRole('button', { name: /^Góp ý số 2|Góp ý 2 tại/ }).first().click();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => Math.round(v.currentTime * 10))).toBe(22);
  await expect(page.locator('[data-thread="2"]')).toContainText('0:02.20–0:04.30');
  await page.getByRole('slider', { name: 'Vị trí phát' }).fill('3000');
  await page.keyboard.press('Escape'); await page.locator('[data-room] h1').click(); await page.keyboard.press('c');
  await page.getByLabel('Nội dung góp ý').fill('E2E tại 3 giây');
  await page.getByRole('slider', { name: 'Vị trí phát' }).fill('3900');
  await page.getByRole('button', { name: 'Kết thúc đoạn ở đây' }).click();
  await page.getByRole('button', { name: 'Gửi góp ý' }).click();
  await expect(page.locator('[data-thread]').filter({ hasText: 'E2E tại 3 giây' })).toContainText('0:03.00–0:03.90');
  // Frame annotation at a known spot, then check it against another viewport.
  await page.getByRole('button', { name: 'Ghim góp ý' }).click();
  const box = async () => (await video.boundingBox())!; const b = await box();
  await page.mouse.click(b.x + b.width * 0.25, b.y + b.height * 0.6);
  await page.getByLabel('Nội dung góp ý').fill('E2E trên khung'); await page.getByRole('button', { name: 'Gửi góp ý' }).click();
  await expect(page.locator('[data-thread]').filter({ hasText: 'E2E trên khung' })).toBeVisible();
  const c = await doc('comments', { body: 'E2E trên khung' }), th = await doc('threads', { _id: c!.threadId });
  expect(Math.abs(th!.anchor.x - 0.25)).toBeLessThan(0.01); expect(Math.abs(th!.anchor.y - 0.6)).toBeLessThan(0.01);
  for (const s of [{ width: 1100, height: 520 }, { width: 1500, height: 1000 }]) {
    await page.setViewportSize(s); await page.waitForTimeout(300); const a = await box(), pin = page.locator('button[data-pin="' + th!.number + '"]');
    const st = await pin.evaluate((e: HTMLElement) => ({ l: parseFloat(e.style.left), t: parseFloat(e.style.top), p: e.parentElement!.getBoundingClientRect() }));
    expect(Math.abs((st.p.x + st.l - a.x) / a.width - 0.25)).toBeLessThan(0.01); expect(Math.abs((st.p.y + st.t - a.y) / a.height - 0.6)).toBeLessThan(0.01);
  }
  await ctx.close();
});

test('T07/T21 revoked access: next media request and feed are refused, draft text survives', async ({ browser }) => {
  const ws = await doc('workspaces', { slug: 'ban-duyet' }), D = await db(), d = await doc('deliverables', { workspaceId: ws!._id, title: 'Key visual ngang' }), v = await doc('assetVersions', { deliverableId: d!._id, number: 1 }), acc = await doc('clientAccess', { projectId: d!.projectId });
  const { page, ctx } = await as(browser, 'phuong@khach.test');
  await page.goto('/p/ban-duyet/projects/' + d!.projectId + '/d/' + d!._id); await expect(page.locator('[data-room] img.checker')).toBeVisible();
  await page.locator('[data-room] h1').click(); await page.keyboard.press('c'); await page.getByLabel('Nội dung góp ý').fill('nháp chưa gửi');
  await page.reload(); await expect(page.getByLabel('Nội dung góp ý')).toHaveValue('nháp chưa gửi');
  await D.collection('clientAccess').deleteOne({ _id: acc!._id });
  expect((await page.request.get('/api/media/' + v!.assetId + '/content?r=preview&as=client')).status()).toBe(404);
  expect((await page.request.get('/api/media/' + v!.assetId + '/access?as=client')).status()).toBe(404);
  await expect(page.getByText('Bạn không còn quyền xem nội dung này')).toBeVisible({ timeout: 15000 });
  await D.collection('clientAccess').insertOne(acc!);
  await ctx.close();
});

test('keyboard only: add a pin with numbers, move between threads, open help', async ({ browser }) => {
  const { page, ctx } = await as(browser, 'an@studio.test');
  await page.goto(room + '?v=2'); await expect(page.locator('[data-room] img.checker')).toBeVisible();
  await page.locator('[data-room] h1').click(); await page.keyboard.press('c');
  await page.keyboard.type('E2E chỉ bàn phím');
  await page.getByText('Đặt ghim bằng số').focus(); await page.keyboard.press('Enter');
  await page.getByLabel('Ngang %').fill('12.5'); await page.getByLabel('Dọc %').fill('80');
  await page.getByLabel('Nội dung góp ý').focus(); await page.keyboard.press('Control+Enter');
  await expect(page.locator('[data-thread]').filter({ hasText: 'E2E chỉ bàn phím' })).toBeVisible();
  const c = await doc('comments', { body: 'E2E chỉ bàn phím' }); expect((await doc('threads', { _id: c!.threadId }))!.anchor).toMatchObject({ type: 'point', x: 0.125, y: 0.8 });
  await page.locator('[data-room] h1').click(); await page.keyboard.press('j'); await expect(page.locator('[data-thread] button[aria-expanded=true]')).toHaveCount(1);
  await page.keyboard.press('?'); await expect(page.getByRole('dialog', { name: 'Phím tắt' })).toBeVisible(); await page.keyboard.press('Escape'); await expect(page.getByRole('dialog')).toHaveCount(0);
  await ctx.close();
});
