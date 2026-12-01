import { expect, test } from '@playwright/test';
import { as, db, doc, toast } from './util';

test('showcase: the client allows, the studio publishes, a visitor enquires, the client withdraws', async ({ browser }) => {
  const d = (await doc('deliverables', { title: 'Bộ nhận diện rút gọn', status: 'approved' }))!, pub = '/api/showcase/ban-duyet/' + d._id;
  const s = await as(browser, 'an@studio.test'), p = s.page, v = await (await browser.newContext()).newPage();
  expect((await v.goto('/s/ban-duyet'))!.status()).toBe(404); expect((await v.request.get(pub)).status()).toBe(404);
  await p.goto('/w/ban-duyet/settings/showcase'); await expect(p.getByText('Chờ khách cho phép').first()).toBeVisible(); await p.getByLabel('Mở trang công khai').check(); await p.getByLabel('Câu giới thiệu').fill('Thương hiệu cho những thứ làm từ đất'); await p.getByLabel('Bộ nhận diện rút gọn').check(); await p.getByRole('button', { name: 'Lưu trang' }).click(); await toast(p, 'Đã lưu trang giới thiệu');
  await v.goto('/s/ban-duyet'); await expect(v.getByRole('heading', { level: 1 })).toHaveText('Thương hiệu cho những thứ làm từ đất'); await expect(v.locator('figure')).toHaveCount(0);
  const c = await as(browser, 'phuong@khach.test'); await c.page.goto('/p/ban-duyet/projects/' + d.projectId); const row = c.page.getByRole('listitem').filter({ hasText: 'Bộ nhận diện rút gọn' }).filter({ has: c.page.getByLabel('Cho phép trưng bày') }); await row.getByLabel('Cho phép trưng bày').check(); await row.getByRole('button', { name: 'Lưu' }).click(); await toast(c.page, 'Đã cho phép trưng bày');
  await v.reload(); await expect(v.locator('figure')).toHaveCount(1); const r = await v.request.get(pub); expect(r.status()).toBe(200); expect(r.headers()['content-type']).toContain('image/'); expect(await v.content()).not.toContain('phuong@khach.test');
  await v.waitForLoadState('networkidle'); await v.waitForTimeout(2800); await v.getByLabel('Tên', { exact: true }).fill('Anh Vũ'); await v.getByLabel('Email').fill('vu@e2e.test'); await v.getByLabel('Bạn cần gì?').fill('Cần làm mới bao bì cho dòng sản phẩm mới.'); await v.getByLabel(/Tôi đồng ý/).check(); await v.getByRole('button', { name: 'Gửi' }).click(); await expect(v.getByText('Đã gửi').first()).toBeVisible(); expect((await doc('leads', { email: 'vu@e2e.test' }))!.source).toBe('Trang giới thiệu');
  await row.getByLabel('Cho phép trưng bày').uncheck(); await row.getByRole('button', { name: 'Lưu' }).click(); await toast(c.page, /Đã thu hồi/); expect((await v.request.get(pub)).status()).toBe(404); await v.reload(); await expect(v.locator('figure')).toHaveCount(0);
  for (const x of [s.ctx, c.ctx]) await x.close();
});
test('approval record: the QR code leads to a public check that says little; a wrong code fails', async ({ browser }) => {
  const d = (await doc('deliverables', { title: 'Bộ nhận diện rút gọn' }))!, c = await as(browser, 'phuong@khach.test'); await c.page.goto('/p/ban-duyet/evidence/' + d._id); const href = (await c.page.locator('a[href*="/verify/"]').first().getAttribute('href'))!; await expect(c.page.getByRole('img', { name: 'Mã QR xác minh' }).first()).toBeVisible();
  const v = await (await browser.newContext()).newPage(); await v.goto(new URL(href).pathname); await expect(v.getByRole('heading', { name: 'Biên bản hợp lệ' })).toBeVisible(); const text = await v.locator('main').innerText(); expect(text).not.toContain('Bộ nhận diện'); expect(text).not.toContain('@'); expect(text).not.toContain('Lan Phương');
  await v.goto(new URL(href).pathname.slice(0, -2) + 'ZZ'); await expect(v.getByRole('heading', { name: 'Không xác minh được' })).toBeVisible(); await c.ctx.close();
});
test('a studio with no active project makes a sample in one click and can open its review room', async ({ browser }) => {
  const P = (await db()).collection('projects'), w = (await doc('workspaces', { slug: 'khung-tre' }))!, was = await P.find({ workspaceId: w._id }).toArray(); await P.updateMany({ workspaceId: w._id }, { $set: { status: 'completed' } });
  const { page: p, ctx } = await as(browser, 'bao@khungtre.test'); await p.goto('/w/khung-tre'); await p.getByRole('button', { name: 'Tạo dự án mẫu' }).click(); await p.waitForURL(/projects\/[a-f0-9]{24}$/); await p.getByRole('link', { name: /Poster ra mắt/ }).first().click(); await expect(p.locator('[data-room] img.checker')).toBeVisible(); await expect(p.locator('[data-pin]').first()).toBeVisible();
  for (const x of was) await P.updateOne({ _id: x._id }, { $set: { status: x.status } }); await ctx.close();
});
test('timeline: drag a bar by keyboard, the deadline moves and survives reload; suggestions explain themselves', async ({ browser }) => {
  const t = (await doc('tasks', { title: 'Chuẩn bị tệp in CMYK' }))!, { page: p, ctx } = await as(browser, 'an@studio.test'); await p.goto('/w/ban-duyet/projects/' + t.projectId + '/timeline');
  const bar = p.locator('[data-task="' + t._id + '"]'); await bar.focus(); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); await expect(bar.getByText(/\+2 ngày/)).toBeVisible(); await p.keyboard.press('Enter'); await toast(p, /Đã dời hạn/);
  expect(+(await doc('tasks', { _id: t._id }))!.dueAt - +t.dueAt).toBe(2 * 864e5);
  await p.waitForTimeout(1200); await bar.scrollIntoViewIfNeeded(); const b = (await bar.locator('rect').boundingBox())!; await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.down(); await p.mouse.move(b.x + b.width / 2 + 90, b.y + b.height / 2, { steps: 6 }); await p.mouse.up(); await expect.poll(async () => +(await doc('tasks', { _id: t._id }))!.dueAt - +t.dueAt).toBeGreaterThan(2 * 864e5);
  await p.goto('/w/ban-duyet'); const tips = p.getByRole('region', { name: 'Nên làm tiếp' }); await expect(tips.getByRole('listitem').first()).toBeVisible(); await ctx.close();
});
