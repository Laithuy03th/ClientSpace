import 'server-only';
import type { z } from 'zod';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { AppError, type ErrorCode } from './errors';
import { log } from './log';
import { formToObject, parse } from './validate';
import { sayer, sayFields } from './say';
import { assertOrigin, rateLimit, securityEvent } from './guard';
import { assertFresh, requestMeta, requireAuth, type Auth } from './session';
import { assertWritable, clientCtx, guestCtx, memberCtx, type ClientCtx, type GuestCtx, type MemberCtx } from './context';

export type ActionResult<T = any> =
  | { ok: true; message?: string; redirectTo?: string; data?: T; ts: number }
  | { ok: false; code: ErrorCode; message: string; fields?: Record<string, string>; requestId: string; ts: number };
type Out<T> = { message?: string; redirectTo?: string; data?: T } | void;
export interface Opts { fresh?: boolean; readOnlyOk?: boolean; limit?: [number, number]; noRevalidate?: boolean }

async function run<T>(name: string, fn: (meta: Awaited<ReturnType<typeof requestMeta>>) => Promise<Out<T>>, revalidate = true): Promise<ActionResult<T>> {
  const meta = await requestMeta();
  try {
    assertOrigin(await headers());
    const r = (await fn(meta)) ?? {};
    if (revalidate) revalidatePath('/', 'layout');
    return { ok: true, ts: Date.now(), ...r, ...(r.message ? { message: (await sayer())(r.message) } : {}) };
  } catch (e) {
    const err = e instanceof AppError ? e : new AppError('INTERNAL');
    if (!(e instanceof AppError)) log.error('action_failed', { action: name, requestId: meta.requestId, error: e as Error, stack: process.env.NODE_ENV === 'production' ? undefined : (e as Error)?.stack });
    if (err.code === 'FORBIDDEN') await securityEvent('access_denied', name, { requestId: meta.requestId }).catch(() => {});
    const t = await sayer();
    return { ok: false, code: err.code, message: t(err.message), fields: sayFields(t, err.fields), requestId: meta.requestId, ts: Date.now() };
  }
}
const toObj = (x: unknown) => formToObject((x ?? {}) as FormData);

/** Every action authenticates, rate-limits, validates and re-resolves membership on its own; layouts are never trusted. */
export function memberAction<S extends z.ZodType, T>(schema: S, fn: (ctx: MemberCtx, input: z.output<S>) => Promise<Out<T>>, o: Opts = {}) {
  return async (slug: string, _prev: unknown, form: FormData | Record<string, unknown>): Promise<ActionResult<T>> => run(fn.name || 'member', async () => {
    const ctx = await memberCtx(slug);
    if (!o.readOnlyOk) assertWritable(ctx);
    if (o.fresh) assertFresh({ user: ctx.user, session: ctx.session! });
    await rateLimit('act', String(ctx.user._id), ...(o.limit ?? [240, 60_000] as [number, number]));
    return fn(ctx, parse(schema, toObj(form)));
  }, !o.noRevalidate);
}
export function portalAction<S extends z.ZodType, T>(schema: S, fn: (ctx: ClientCtx, input: z.output<S>) => Promise<Out<T>>, o: Opts = {}) {
  return async (slug: string, _prev: unknown, form: FormData | Record<string, unknown>): Promise<ActionResult<T>> => run(fn.name || 'portal', async () => {
    const ctx = await clientCtx(slug);
    if (!o.readOnlyOk) assertWritable(ctx);
    await rateLimit('act', String(ctx.user._id), ...(o.limit ?? [120, 60_000] as [number, number]));
    return fn(ctx, parse(schema, toObj(form)));
  }, !o.noRevalidate);
}
/** Review surface: the same action serves members, clients and guests; `who` says which door the page came through. */
export function reviewAction<S extends z.ZodType, T>(schema: S, fn: (ctx: MemberCtx | ClientCtx | GuestCtx, input: z.output<S>) => Promise<Out<T>>) {
  return async (who: string, input: Record<string, unknown>): Promise<ActionResult<T>> => run(fn.name || 'review', async () => {
    const [door, slug] = who.split(':');
    const ctx = door === 'w' ? await memberCtx(slug) : door === 'p' ? await clientCtx(slug) : await guestCtx();
    assertWritable(ctx);
    await rateLimit('review', ctx.kind === 'guest' ? ctx.guest._id : String(ctx.user._id), 90, 60_000);
    return fn(ctx, parse(schema, input));
  }, false);
}
export function userAction<S extends z.ZodType, T>(schema: S, fn: (auth: Auth, input: z.output<S>, meta: Awaited<ReturnType<typeof requestMeta>>) => Promise<Out<T>>, o: Opts = {}) {
  return async (_prev: unknown, form: FormData | Record<string, unknown>): Promise<ActionResult<T>> => run(fn.name || 'user', async (meta) => {
    const a = await requireAuth();
    if (o.fresh) assertFresh(a);
    await rateLimit('uact', String(a.user._id), ...(o.limit ?? [60, 60_000] as [number, number]));
    return fn(a, parse(schema, toObj(form)), meta);
  }, !o.noRevalidate);
}
export function publicAction<S extends z.ZodType, T>(schema: S, fn: (input: z.output<S>, meta: Awaited<ReturnType<typeof requestMeta>>) => Promise<Out<T>>, o: Opts = {}) {
  return async (_prev: unknown, form: FormData | Record<string, unknown>): Promise<ActionResult<T>> => run(fn.name || 'public', async (meta) => {
    // Coarse per-address ceiling; each sensitive action has its own tighter limit.
    await rateLimit('pub', meta.ip, ...(o.limit ?? [120, 60_000] as [number, number]));
    return fn(parse(schema, toObj(form)), meta);
  }, !o.noRevalidate);
}
