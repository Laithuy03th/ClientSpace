import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { MongoClient, type Db } from 'mongodb';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

export const PASS = process.env.PASS ?? 'local-only-pass-1';
export const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
let client: MongoClient;
export async function db(): Promise<Db> {
  const uri = process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27027/?replicaSet=rs0';
  if (!/127\.0\.0\.1|localhost/.test(uri)) throw new Error('E2E only runs against a local database');
  client ??= await MongoClient.connect(uri);
  return client.db(process.env.MONGODB_DB_NAME ?? 'clientspace');
}
export async function login(page: Page, email: string, pass = PASS) {
  await page.goto('/login');
  const form = page.locator('form:has(input[name=password])');
  await form.locator('input[name=email]').fill(email); await form.locator('input[name=password]').fill(pass);
  await form.getByRole('button', { name: 'Đăng nhập' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}
export async function as(browser: Browser, email: string, o: object = {}): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...o }), page = await ctx.newPage();
  await login(page, email);
  return { ctx, page };
}
export const png = (c: string, w = 1200, h = 900) => sharp({ create: { width: w, height: h, channels: 3, background: c } }).png().toBuffer();
export function lastMail(template: string, to: string): { text: string; subject: string } {
  const dir = path.resolve('.data/outbox'), f = readdirSync(dir).filter((x) => x.includes('-' + template + '-')).sort().reverse();
  for (const x of f) { const m = JSON.parse(readFileSync(path.join(dir, x), 'utf8')); if (m.to === to) return m; }
  throw new Error('no mail ' + template + ' to ' + to);
}
export const linkIn = (s: string) => new URL(/https?:\/\/\S+/.exec(s)![0]);
export const toast = (page: Page, text: string | RegExp) => expect(page.getByRole('region', { name: 'Thông báo' }).getByText(text).first()).toBeVisible();
export const doc = async (n: string, f: object) => (await db()).collection(n).findOne(f);
