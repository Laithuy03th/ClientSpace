import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { as, db, doc, PASS, PHONE } from './util';

test('English portal and review room; dates and money follow the locale; content is not translated', async ({ browser }) => {
  const U = (await db()).collection('users'); await U.updateOne({ email: 'phuong@khach.test' }, { $set: { locale: 'en' } });
  try {
    const c = await as(browser, 'phuong@khach.test', PHONE), p = c.page; await p.goto('/p/ban-duyet');
    await expect(p.locator('html')).toHaveAttribute('lang', 'en');
    await expect(p.getByRole('navigation', { name: 'Main navigation' }).first()).toBeAttached();
    await expect(p.getByRole('heading', { name: /things need you|all caught up/ })).toBeVisible();
    const d = await doc('deliverables', { title: 'Poster ra mắt' }); await p.goto('/p/ban-duyet/projects/' + d!.projectId + '/d/' + d!._id);
    await expect(p.getByRole('button', { name: /Comments and approval|Comment/ }).first()).toBeVisible(); await expect(p.getByText('Poster ra mắt').first()).toBeVisible();
    const leftovers = await p.evaluate(() => [...document.querySelectorAll('button,[role=tab]')].map((e) => (e.getAttribute('aria-label') ?? e.textContent ?? '').trim()).filter((t) => /Góp ý|Duyệt|Phiên bản|Phóng|Thu nhỏ|Đóng|Gửi/.test(t)));
    expect(leftovers).toEqual([]);
    await p.goto('/p/ban-duyet/invoices'); await expect(p.getByText('Outstanding').first()).toBeVisible();
    await c.ctx.close();
  } finally { await U.updateOne({ email: 'phuong@khach.test' }, { $set: { locale: 'vi' } }); }
});
test('sign-in, sign-up and invitation can be read in English before signing in', async ({ browser }) => {
  const c = await browser.newContext(), p = await c.newPage(); await p.goto('/login'); await p.waitForLoadState('networkidle'); await p.getByRole('button', { name: 'English' }).click(); await expect(p.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await p.locator('form:has(input[name=password]) input[name=email]').fill('khong@co.test'); await p.locator('input[name=password]').fill('sai-mat-khau-00'); await p.getByRole('button', { name: 'Sign in', exact: true }).click(); await expect(p.getByText('The e-mail or password is not right.').first()).toBeVisible();
  await p.goto('/signup'); await expect(p.getByRole('heading', { name: 'Create account' })).toBeVisible(); await p.goto('/invite/khong-co'); await expect(p.getByText('This invitation is no longer valid')).toBeVisible(); await c.close();
});
test('personal data download asks for re-authentication and contains no credential', async ({ browser }) => {
  const { page: p, ctx } = await as(browser, 'phuong@khach.test');
  const s = await doc('sessions', { userId: (await doc('users', { email: 'phuong@khach.test' }))!._id }); expect(s).toBeTruthy();
  await (await db()).collection('sessions').updateMany({ userId: s!.userId }, { $set: { authAt: new Date(0) } });
  await p.goto('/account/data'); await p.getByRole('button', { name: 'Tải dữ liệu của tôi' }).click();
  const d = p.getByRole('dialog'); await expect(d.getByText('Xác minh lại')).toBeVisible();
  const dl = p.waitForEvent('download'); await d.locator('input[type=password]').fill(PASS); await d.getByRole('button', { name: /Xác minh|Tiếp tục|Xác nhận/ }).first().click();
  const text = readFileSync(await (await dl).path(), 'utf8'); expect(JSON.parse(text).profile.email).toBe('phuong@khach.test'); expect(text).not.toMatch(/passwordHash|argon2|tokenHash|bao@khungtre/);
  await ctx.close();
});
test('platform support role sees only its own screens; installable shell has no offline cache', async ({ browser }) => {
  const U = (await db()).collection('users'); await U.updateOne({ email: 'long@khach.test' }, { $set: { platformRoles: ['support'] } });
  try {
    const { page: p, ctx } = await as(browser, 'long@khach.test');
    await p.goto('/admin/support'); await expect(p.getByRole('heading', { level: 1 })).toBeVisible(); await expect(p.getByText(/gặp sự cố/)).toHaveCount(0);
    for (const x of ['billing', 'plans', 'jobs', 'audit']) { await p.goto('/admin/' + x); await expect(p.getByText(/Không tìm thấy|không tồn tại/i).first()).toBeVisible(); }
    await ctx.close();
  } finally { await U.updateOne({ email: 'long@khach.test' }, { $unset: { platformRoles: '' } }); }
  const q = await browser.newPage(); const m = await (await q.request.get('/manifest.webmanifest')).json(); expect(m.display).toBe('standalone');
  const sw = await (await q.request.get('/sw.js')).text(); expect(sw).not.toMatch(/addEventListener\('fetch'|caches\./); await q.close();
});
test('BRD-06 the public site and the studio in English: no Vietnamese interface text is left', async ({ browser }) => {
  const VI = /[ăâđêôơưàáạảãầấậẩẫằắặẳẵèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ]/i, NAMES = /Mộc Trà|Lan Phương|Nhịp|Tiếng Việt/g;
  const ctx = await browser.newContext(), p = await ctx.newPage(); await p.goto('/'); await p.getByRole('button', { name: /English/ }).first().click(); await expect(p.getByRole('heading', { level: 1 })).toContainText('Feedback on the spot');
  for (const u of ['/', '/features', '/pricing', '/use-cases/design', '/use-cases/video', '/use-cases/web', '/help', '/contact', '/demo']) { await p.goto(u); const left = (await p.locator('body').innerText()).replace(NAMES, '').split(String.fromCharCode(10)).filter((l) => VI.test(l)); expect(left, u).toEqual([]); }
  await p.goto('/legal/terms'); await expect(p.getByText('available in Vietnamese only')).toBeVisible(); await ctx.close();
  const U = (await db()).collection('users'); await U.updateOne({ email: 'an@studio.test' }, { $set: { locale: 'en' } });
  try {
    const a = await as(browser, 'an@studio.test'); for (const u of ['', '/projects', '/clients', '/invoices', '/reports', '/settings', '/settings/showcase', '/settings/billing']) { await a.page.goto('/w/ban-duyet' + u); expect((await a.page.locator('h1').first().innerText()).replace(/Studio Bàn Duyệt|An|Minh/g, ''), u).not.toMatch(VI); expect((await a.page.locator('nav').first().innerText()).replace(/Studio Bàn Duyệt/g, ''), u).not.toMatch(VI); }
    await a.page.goto('/w/ban-duyet/clients'); await a.page.goto('/account'); await a.page.getByRole('button', { name: 'Save' }).first().click(); await expect(a.page.getByText('Profile saved')).toBeVisible();
    await a.ctx.close();
  } finally { await U.updateOne({ email: 'an@studio.test' }, { $set: { locale: 'vi' } }); }
});
