import { expect, test, type Page } from '@playwright/test';
import { as, db, doc, PHONE, toast } from './util';

test.describe.configure({ mode: 'serial' });
let room = '', proom = '', did: any, pid: any;
test.beforeAll(async () => {
  const ws = await doc('workspaces', { slug: 'ban-duyet' }), d = await doc('deliverables', { workspaceId: ws!._id, title: 'Poster ra mắt' });
  did = d!._id; pid = d!.projectId; room = '/w/ban-duyet/projects/' + pid + '/d/' + did; proom = '/p/ban-duyet/projects/' + pid + '/d/' + did;
});
const art = async (p: Page) => { const i = p.locator('[data-room] img.checker').first(); await expect(i).toBeVisible(); await expect.poll(() => i.evaluate((e: HTMLImageElement) => e.naturalWidth)).toBeGreaterThan(0); await p.waitForTimeout(400); return (await i.boundingBox())!; };
/** A small valid two-page PDF, written by hand so the test needs no binary fixture. */
function pdf() {
  const page = (txt: string) => `BT /F1 36 Tf 60 700 Td (${txt}) Tj ET 0.9 0.3 0.1 rg 60 300 200 200 re f`, objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R 4 0 R]/Count 2>>', ...[5, 6].map((c) => `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 7 0 R>>>>/Contents ${c} 0 R>>`), ...['Trang mot', 'Trang hai'].map((x) => `<</Length ${page(x).length}>>\nstream\n${page(x)}\nendstream`), '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  let out = '%PDF-1.4\n'; const at = objs.map((o, i) => { const p = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; }), x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + at.map((p) => String(p).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

test('live: the studio sees the client arrive and their comment appear without waiting for the poll', async ({ browser }) => {
  const s = await as(browser, 'an@studio.test'); await s.page.goto(room); await art(s.page);
  const c = await as(browser, 'phuong@khach.test'); await c.page.goto(proom); const b = await art(c.page);
  await expect(s.page.getByRole('list', { name: 'Đang xem cùng bạn' }).getByText('Lan Phương')).toBeAttached();
  await expect(c.page.getByRole('list', { name: 'Đang xem cùng bạn' })).toBeVisible();
  await c.page.getByRole('button', { name: 'Ghim góp ý' }).click(); await c.page.mouse.click(b.x + b.width * 0.6, b.y + b.height * 0.75); await c.page.getByLabel('Nội dung góp ý').fill('Chỗ này sáng hơn một chút nhé'); await c.page.getByRole('button', { name: 'Gửi góp ý' }).click();
  const t0 = Date.now(); await expect(s.page.getByText('Chỗ này sáng hơn một chút nhé').first()).toBeVisible({ timeout: 4000 }); expect(Date.now() - t0).toBeLessThan(4000);
  await s.ctx.close(); await c.ctx.close();
});
test('eyedropper: the sampled code matches the artwork, becomes a comment with a swatch', async ({ browser }) => {
  const { page: p, ctx } = await as(browser, 'phuong@khach.test'); await p.goto(proom); const b = await art(p);
  await p.getByRole('button', { name: 'Hút mã màu' }).click(); const x = b.x + b.width * 0.04, y = b.y + b.height * 0.5; await p.mouse.move(x - 3, y); await p.mouse.move(x, y);
  await p.mouse.click(x, y); const box = p.getByLabel('Nội dung góp ý'), v = await box.inputValue(); expect(v).toMatch(/^#[0-9A-F]{6} $/);
  const real = await p.evaluate(() => { const i = document.querySelector<HTMLImageElement>('[data-room] img.checker')!, c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const g = c.getContext('2d')!; g.drawImage(i, 0, 0); return [...g.getImageData(Math.floor(i.naturalWidth * 0.04), Math.floor(i.naturalHeight * 0.5), 1, 1).data].slice(0, 3); });
  const got = [1, 3, 5].map((k) => parseInt(v.slice(k, k + 2), 16)); for (let k = 0; k < 3; k++) expect(Math.abs(got[k] - real[k])).toBeLessThan(24);
  await box.fill(v + 'đổi sang tông này'); await p.getByRole('button', { name: 'Gửi góp ý' }).click(); await expect(p.getByRole('button', { name: new RegExp(v.trim()) }).first()).toBeVisible(); await ctx.close();
});
test('voice comment: record with a (fake) microphone, send without typing, the studio can play it', async ({ browser }) => {
  const { page: p, ctx } = await as(browser, 'phuong@khach.test', { permissions: ['microphone'] }); await p.goto(proom); await art(p);
  await p.getByRole('button', { name: 'Góp ý chung' }).click(); const composer = p.getByRole('region', { name: 'Góp ý mới' });
  await composer.getByRole('button', { name: 'Ghi âm góp ý' }).click(); await expect(composer.getByRole('timer')).toBeVisible(); await p.waitForTimeout(1800); await composer.getByRole('button', { name: 'Dừng ghi âm' }).click();
  await expect(composer.locator('audio')).toBeVisible(); await p.getByRole('button', { name: 'Gửi góp ý' }).click(); await expect(p.locator('article audio').first()).toBeVisible();
  const c = (await (await db()).collection('comments').find({ 'voice.assetId': { $exists: true } }).sort({ _id: -1 }).limit(1).next())!, url = '/api/media/' + c.voice.assetId + '/content?r=stream';
  const s = await as(browser, 'an@studio.test'); const r = await s.page.request.get(url); expect(r.status()).toBe(200); expect((await r.body()).length).toBeGreaterThan(1000);
  await s.page.goto(room); await art(s.page); await s.page.getByText('Góp ý bằng giọng nói').first().click(); const au = s.page.locator('article audio').last(); await au.evaluate((e: HTMLAudioElement) => { e.muted = true; return e.play(); }); await expect.poll(() => au.evaluate((e: HTMLAudioElement) => e.currentTime)).toBeGreaterThan(0.1);
  const b = await as(browser, 'bao@khungtre.test'); expect((await b.page.request.get(url)).status()).toBe(404); expect((await (await browser.newContext()).request.get(url)).status()).toBe(401);
  for (const x of [ctx, s.ctx, b.ctx]) await x.close();
});
test('compare: onion skin and difference; view in context; presentation mode', async ({ browser }) => {
  const { page: p, ctx } = await as(browser, 'an@studio.test'); await p.goto(room); await art(p);
  await p.getByRole('button', { name: 'So sánh phiên bản' }).click(); const d = p.getByRole('dialog', { name: 'So sánh phiên bản' });
  await d.getByRole('radio', { name: 'Chồng mờ' }).click(); await d.getByRole('slider', { name: 'Độ mờ bản sau' }).fill('30'); await expect(d.locator('img').nth(1)).toHaveCSS('opacity', '0.3');
  await d.getByRole('radio', { name: 'Điểm khác' }).click(); await expect(d.locator('img').nth(1)).toHaveCSS('mix-blend-mode', 'difference'); await d.getByRole('button', { name: 'Đóng so sánh' }).click();
  await p.getByRole('button', { name: 'Xem trong bối cảnh' }).click(); const c = p.getByRole('dialog', { name: 'Xem trong bối cảnh' }); for (const n of ['Bài đăng', 'Story', 'Trang web', 'Trên bàn', 'Treo tường']) { await c.getByRole('radio', { name: n }).click(); await expect(c.locator('[data-scene] img').first()).toBeVisible(); } await p.keyboard.press('Escape'); await expect(c).toHaveCount(0);
  await p.goto('/w/ban-duyet/projects/' + pid); await p.getByRole('button', { name: 'Trình chiếu' }).click(); const s = p.getByRole('dialog', { name: /Trình chiếu/ }); await expect(s.getByText(/^1\//)).toBeVisible(); const n = Number((await s.getByText(/^1\//).innerText()).split('/')[1]); if (n > 1) { await p.keyboard.press('ArrowRight'); await expect(s.getByText('2/' + n)).toBeVisible(); } await s.getByRole('button', { name: 'Thoát trình chiếu' }).click(); await expect(s).toHaveCount(0); await ctx.close();
});
test('PDF: upload, pages, a mark on page 2 that takes you back to page 2', async ({ browser }) => {
  const { page: p, ctx } = await as(browser, 'an@studio.test'); await p.goto('/w/ban-duyet/projects/' + pid); await p.getByRole('button', { name: 'Thêm sản phẩm' }).first().click();
  const d = p.getByRole('dialog'); await d.getByLabel('Tên sản phẩm').fill('Brochure PDF'); await d.getByLabel('Loại').selectOption('raw'); await d.getByLabel(/Khoá tệp gốc/).uncheck(); await d.getByRole('button', { name: 'Thêm sản phẩm' }).click(); await expect(d).toHaveCount(0);
  const x = (await doc('deliverables', { title: 'Brochure PDF' }))!; await p.goto('/w/ban-duyet/projects/' + pid + '/d/' + x._id); await p.locator('[data-room] input[type=file]').first().setInputFiles({ name: 'brochure.pdf', mimeType: 'application/pdf', buffer: pdf() });
  await p.waitForURL(/v=1/); const stage = p.locator('[data-pdf-page]'); await expect(stage.getByText('1 / 2')).toBeVisible(); await stage.getByRole('button', { name: 'Trang sau' }).click(); await expect(stage).toHaveAttribute('data-pdf-page', '2'); const b = await art(p);
  await p.getByRole('button', { name: 'Ghim góp ý' }).click(); await p.mouse.click(b.x + b.width * 0.3, b.y + b.height * 0.5); await p.getByLabel('Nội dung góp ý').fill('Ô cam này lệch lề'); await p.getByRole('button', { name: /Lưu nội bộ|Gửi góp ý/ }).click(); await expect(p.locator('[data-pin="1"]')).toBeVisible();
  const t = (await doc('threads', { deliverableId: x._id }))!; expect(t.anchor).toMatchObject({ type: 'page', page: 2, shape: 'point' }); expect(Math.abs(t.anchor.x - 0.3)).toBeLessThan(0.02);
  await stage.getByRole('button', { name: 'Trang trước' }).click(); await expect(p.locator('[data-pin="1"]')).toHaveCount(0); await p.getByRole('article', { name: 'Góp ý số 1' }).getByRole('button').first().click(); await expect(stage).toHaveAttribute('data-pdf-page', '2'); await expect(p.locator('[data-pin="1"]')).toBeVisible();
  await ctx.close(); void toast; void PHONE;
});
