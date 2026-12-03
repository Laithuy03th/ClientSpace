import 'server-only';
import { sayer } from './say';
import { notFound, redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { AppError } from './errors';
import { clientCtx, guestCtx, memberCtx, type ClientCtx, type GuestCtx, type MemberCtx } from './context';
import { getAuth, getRawAuth, type Auth } from './session';
import { kickJobs } from '@/modules/ops/kick';

/** Page-level translation of AppError into a redirect / 404 / denied screen. */
async function guard<T>(fn: () => Promise<T>): Promise<T> {
  try { return await fn(); } catch (e) {
    if (e instanceof AppError) {
      if (e.code === 'UNAUTHENTICATED') redirect('/login?next=' + encodeURIComponent((await headers()).get('x-pathname') ?? '/app'));
      if (e.code === 'NOT_FOUND') notFound();
      if (e.code === 'FORBIDDEN') redirect('/denied?m=' + encodeURIComponent((await sayer())(e.message)));
    }
    throw e;
  }
}
// Signed-in views also move the time-based queue along (reminders, expiries) on hosts without a worker.
export const pageMember = (slug: string): Promise<MemberCtx> => { kickJobs({ periodic: true }); return guard(() => memberCtx(slug)); };
export const pageClient = (slug: string): Promise<ClientCtx> => { kickJobs({ periodic: true }); return guard(() => clientCtx(slug)); };
export const pageGuest = (): Promise<GuestCtx> => guard(() => guestCtx());
export const safe = guard;
export async function pageAuth(): Promise<Auth> {
  const a = await getAuth();
  if (a) return a;
  const raw = await getRawAuth(), here = (await headers()).get('x-pathname') ?? '/app';
  redirect((raw?.session.mfaPending ? '/login/mfa' : '/login') + '?next=' + encodeURIComponent(here));
}
export const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
export type SP = Promise<Record<string, string | string[] | undefined>>;
