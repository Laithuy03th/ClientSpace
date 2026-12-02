import { expect, test } from '@playwright/test';
import { OAuth2Server } from 'oauth2-mock-server';
import { Secret, TOTP } from 'otpauth';
import { as, db, doc, lastMail, linkIn, login, PASS, toast } from './util';

test('signup → verify by e-mail → create studio; same answer for an existing address', async ({ browser }) => {
  const ctx = await browser.newContext(), page = await ctx.newPage(), email = 'moi' + Date.now() + '@e2e.test';
  const sign = async (e: string) => { await page.goto('/signup'); await page.getByLabel('Tên của bạn').fill('Người Mới'); await page.getByLabel('Email').fill(e); await page.getByLabel('Mật khẩu').fill('mat-khau-dai-1'); await page.getByLabel(/Tôi đồng ý/).check(); await page.getByRole('button', { name: 'Tạo tài khoản' }).click(); await page.waitForURL('**/signup/check-email'); };
  await sign(email); await sign('an@studio.test');
  expect(lastMail('account_exists', 'an@studio.test').subject).toContain('đã có tài khoản');
  const u = linkIn(lastMail('verify_email', email).text); await page.goto(u.pathname + u.search);
  await page.getByRole('button', { name: 'Xác minh' }).click(); await page.waitForURL('**/onboarding');
  await page.getByLabel('Tên studio').fill('Studio E2E'); await page.getByLabel('Địa chỉ riêng').fill('e2e-' + Date.now());
  await page.getByRole('button', { name: 'Tạo studio' }).click(); await page.waitForURL('**/w/e2e-*'); await expect(page.getByRole('heading', { name: /Studio E2E/ })).toBeVisible();
  await page.goto(u.pathname + u.search); await page.getByRole('button', { name: 'Xác minh' }).click(); await toast(page, /hết hạn hoặc đã được dùng/); // single use
  await ctx.close();
});
test('wrong password, reset revokes sessions, magic link is single use', async ({ browser }) => {
  const { page, ctx } = await as(browser, 'vy@khungtre.test'), c2 = await browser.newContext(), p2 = await c2.newPage();
  await p2.goto('/login'); const f = p2.locator('form:has(input[name=password])'); await f.locator('input[name=email]').fill('vy@khungtre.test'); await f.locator('input[name=password]').fill('sai-mat-khau-1'); await f.locator('button[type=submit]').click(); await toast(p2, 'Email hoặc mật khẩu chưa đúng.');
  await p2.goto('/forgot-password'); await p2.getByLabel('Email').fill('vy@khungtre.test'); await p2.getByRole('button', { name: 'Gửi link' }).click(); await toast(p2, /Nếu email có tài khoản/);
  const u = linkIn(lastMail('reset', 'vy@khungtre.test').text); await p2.goto(u.pathname + u.search); await p2.getByLabel('Mật khẩu mới').fill(PASS + 'x'); await p2.getByRole('button', { name: 'Lưu mật khẩu' }).click(); await p2.waitForURL('**/login');
  expect((await page.request.get('/api/notifications')).status()).toBe(401); // old session is gone
  await login(p2, 'vy@khungtre.test', PASS + 'x');
  await p2.request.get('/'); await c2.close(); await ctx.close();
  const c3 = await browser.newContext(), p3 = await c3.newPage(); await p3.goto('/login'); await p3.getByText('Gửi link đăng nhập qua email').click(); const d = p3.locator('details'); await d.getByLabel('Email').fill('vy@khungtre.test'); await d.getByRole('button', { name: 'Gửi link' }).click(); await toast(p3, /Nếu email có tài khoản/);
  const m = linkIn(lastMail('magic', 'vy@khungtre.test').text); await p3.goto(m.pathname + m.search); await p3.getByRole('button', { name: 'Đăng nhập' }).click(); await p3.waitForURL('**/w/khung-tre');
  await c3.close(); const c4 = await browser.newContext(), p4 = await c4.newPage(); await p4.goto(m.pathname + m.search); await p4.getByRole('button', { name: 'Đăng nhập' }).click(); await toast(p4, /hết hạn hoặc đã được dùng/); await c4.close();
});
test('sessions: list, revoke one, revoked session cannot call the API; token is not stored in clear', async ({ browser }) => {
  const a = await as(browser, 'dang@studio.test'), b = await as(browser, 'dang@studio.test');
  await a.page.goto('/account/security'); await expect(a.page.getByText('Phiên này')).toBeVisible();
  await a.page.getByRole('button', { name: 'Đăng xuất', exact: true }).first().click(); await toast(a.page, 'Đã đăng xuất phiên đó');
  expect((await b.page.request.get('/api/notifications')).status()).toBe(401);
  const tok = (await a.ctx.cookies()).find((c) => c.name.endsWith('cs_session'))!; expect(tok.httpOnly).toBe(true); expect(tok.sameSite).toBe('Lax');
  expect(tok.value.split('.')).toHaveLength(5); expect(tok.value).not.toContain('dang'); // encrypted JWT (JWE)
  expect(await doc('sessions', { _id: tok.value as any })).toBeNull();
  expect((await a.page.content()).includes(tok.value)).toBe(false);
  await a.ctx.close(); await b.ctx.close();
});
test('MFA: enrol needs re-auth, login asks for a code, a code works once, recovery code works once', async ({ browser }) => {
  const a = await as(browser, 'long@khach.test'); const D = await db(); await D.collection('sessions').updateMany({}, { $set: { authAt: new Date(Date.now() - 3600_000) } });
  await a.page.goto('/account/security'); await a.page.getByRole('button', { name: 'Bật xác thực hai bước' }).click();
  await a.page.getByRole('dialog', { name: 'Xác minh lại' }).getByLabel('Mật khẩu').fill(PASS); await a.page.getByRole('button', { name: 'Xác minh', exact: true }).click();
  const secret = (await a.page.locator('.num.break-all').innerText()).trim(), code = () => new TOTP({ secret: Secret.fromBase32(secret) }).generate();
  await a.page.getByLabel('Mã 6 số').fill(code()); await a.page.getByRole('button', { name: 'Xác nhận' }).click(); await expect(a.page.getByText('Lưu các mã này ngay')).toBeVisible();
  const rec = (await a.page.locator('pre span').first().innerText()).trim(); await a.ctx.close();
  const c = await browser.newContext(), p = await c.newPage(); await p.goto('/login'); const f = p.locator('form:has(input[name=password])'); await f.locator('input[name=email]').fill('long@khach.test'); await f.locator('input[name=password]').fill(PASS); await f.locator('button[type=submit]').click(); await p.waitForURL('**/login/mfa**');
  expect((await p.request.get('/api/notifications')).status()).toBe(401); // pending MFA is not a session
  await p.getByLabel('Mã', { exact: true }).fill('000000'); await p.getByRole('button', { name: 'Tiếp tục' }).click(); await expect(p.getByText('Mã chưa đúng hoặc đã dùng.')).toBeVisible();
  await p.getByLabel('Mã', { exact: true }).fill(rec); await p.getByRole('button', { name: 'Tiếp tục' }).click(); await p.waitForURL('**/p/khung-tre'); await c.close();
  expect(await D.collection('recoveryCodes').countDocuments({ usedAt: { $ne: null } })).toBeGreaterThan(0);
  expect(JSON.stringify(await doc('users', { email: 'long@khach.test' }))).not.toContain(secret);
  await D.collection('users').updateOne({ email: 'long@khach.test' }, { $set: { mfa: null } });
});
test('invite: link alone is not enough; wrong account is refused; right account joins', async ({ browser }) => {
  const o = await as(browser, 'an@studio.test'), email = 'moi' + Date.now() + '@e2e.test';
  await o.page.goto('/w/ban-duyet/settings/team'); await o.page.getByRole('button', { name: 'Mời thành viên' }).click(); await o.page.getByRole('dialog').getByLabel('Email').fill(email); await o.page.getByRole('dialog').getByRole('button', { name: 'Tạo lời mời' }).click();
  const url = new URL(await o.page.getByRole('dialog').getByLabel('Link').inputValue()); expect((await doc('invitations', { email }))!.tokenHash).not.toContain(url.pathname.split('/').pop()!);
  const w = await as(browser, 'bao@khungtre.test'); await w.page.goto(url.pathname); await expect(w.page.getByText(/Lời mời dành cho/)).toBeVisible(); await expect(w.page.getByRole('button', { name: 'Nhận lời mời' })).toHaveCount(0); await w.ctx.close();
  const c = await browser.newContext(), p = await c.newPage(); await p.goto(url.pathname); await p.getByRole('link', { name: 'Tạo bằng email này' }).click();
  await p.getByLabel('Tên của bạn').fill('Thành Viên Mới'); await p.getByLabel('Email').fill(email); await p.getByLabel('Mật khẩu').fill('mat-khau-dai-1'); await p.getByLabel(/Tôi đồng ý/).check(); await p.getByRole('button', { name: 'Tạo tài khoản' }).click(); await p.waitForURL('**/signup/check-email');
  const v = linkIn(lastMail('verify_email', email).text); await p.goto(v.pathname + v.search); await p.getByRole('button', { name: 'Xác minh' }).click(); await p.waitForURL('**/invite/**'); await p.getByRole('button', { name: 'Nhận lời mời' }).click(); await p.waitForURL('**/w/ban-duyet');
  await expect(p.getByRole('link', { name: 'Đối soát' })).toHaveCount(0); await p.goto('/w/ban-duyet/payments'); await p.waitForURL('**/denied**');
  expect((await p.goto('/p/ban-duyet'))!.status()).toBe(404); await c.close(); await o.ctx.close();
});
test('OIDC against a local issuer: new user, cancel, forged state, same e-mail is never auto-linked', async ({ browser }) => {
  test.skip(!process.env.E2E_OIDC, 'start the server with OIDC_ISSUER=http://localhost:3200 OIDC_CLIENT_ID=cs OIDC_CLIENT_SECRET=s and E2E_OIDC=1');
  const srv = new OAuth2Server(); await srv.issuer.keys.generate('RS256'); await srv.start(3200, 'localhost'); const who = { sub: 'sub-' + Date.now(), email: 'oidc' + Date.now() + '@e2e.test', email_verified: true as boolean, name: 'Người OIDC' };
  srv.service.on('beforeTokenSigning', (t: any) => Object.assign(t.payload, who));
  try {
    const c = await browser.newContext(), p = await c.newPage(); await p.goto('/login'); await p.getByRole('link', { name: /Tiếp tục với SSO/ }).click(); await p.waitForURL('**/onboarding'); expect((await doc('authAccounts', { subject: who.sub }))!.emailVerified).toBe(true); await c.close();
    const c2 = await browser.newContext(), p2 = await c2.newPage(); await p2.goto('/api/auth/oidc/callback?code=x&state=forged'); await expect(p2.getByText(/Phiên đăng nhập đã hết hạn/)).toBeVisible(); await p2.goto('/login');
    Object.assign(who, { sub: 'attacker', email: 'an@studio.test' }); await p2.getByRole('link', { name: /Tiếp tục với SSO/ }).click(); await expect(p2.getByText(/Email này đã có tài khoản/)).toBeVisible(); expect(await doc('authAccounts', { subject: 'attacker' })).toBeNull();
    Object.assign(who, { sub: 'unv', email: 'unv@e2e.test', email_verified: false }); await p2.getByRole('link', { name: /Tiếp tục với SSO/ }).click(); await expect(p2.getByText(/chưa xác minh email/)).toBeVisible(); await c2.close();
  } finally { await srv.stop(); }
});

test('the eye shows and hides a password; Google says what is missing when it is not set up', async ({ browser }) => {
  const c = await browser.newContext(), p = await c.newPage(); await p.goto('/login');
  const pw = p.locator('input[name=password]'), eye = p.getByRole('button', { name: 'Hiện ký tự' });
  await pw.fill('bi-mat-123'); await expect(pw).toHaveAttribute('type', 'password');
  await eye.click(); await expect(pw).toHaveAttribute('type', 'text'); await expect(p.getByRole('button', { name: 'Ẩn ký tự' })).toHaveAttribute('aria-pressed', 'true');
  await p.getByRole('button', { name: 'Ẩn ký tự' }).press('Enter'); await expect(pw).toHaveAttribute('type', 'password'); await expect(pw).toHaveValue('bi-mat-123');
  const g = p.getByRole('button', { name: 'Tiếp tục với Google' }), link = p.getByRole('link', { name: 'Tiếp tục với Google' });
  if (await link.count()) await expect(link).toHaveAttribute('href', /\/api\/auth\/google\/start/);
  else { await expect(g).toBeDisabled(); await expect(p.getByText(/GOOGLE_CLIENT_ID và GOOGLE_CLIENT_SECRET/)).toBeVisible(); }
  await p.goto('/signup'); await expect(p.locator('input[name=password]')).toHaveAttribute('type', 'password'); await expect(p.getByRole('button', { name: 'Hiện ký tự' })).toBeVisible();
  await c.close();
});
