import { z } from 'zod';
import { AppError } from './errors';
import { endOfDay, isTimezone } from './time';

/** Field helpers. Inputs arrive from FormData, so everything starts as a string. */
export const str = (max = 200, min = 1) => z.string().trim().min(min, min > 1 ? 'Cần ít nhất ' + min + ' ký tự.' : 'Không được để trống.').max(max, 'Tối đa ' + max + ' ký tự.');
export const optStr = (max = 200) => z.string().trim().max(max, 'Tối đa ' + max + ' ký tự.').optional().default('');
export const id = z.string().regex(/^[a-f0-9]{24}$/i, 'Mã không hợp lệ.');
export const optId = z.union([id, z.literal('')]).optional().nullable().transform((v) => v || null);
export const ids = z.preprocess((v) => (v == null || v === '' ? [] : Array.isArray(v) ? v : [v]), z.array(id).max(200));
export const list = (max = 50, len = 100) => z.preprocess((v) => (v == null || v === '' ? [] : Array.isArray(v) ? v : [v]), z.array(z.string().trim().max(len)).max(max).transform((a) => [...new Set(a.filter(Boolean))]));
export const csv = (max = 20, len = 40) => z.string().optional().default('').transform((s) => [...new Set(s.split(',').map((x) => x.trim()).filter(Boolean))]).pipe(z.array(z.string().max(len)).max(max));
export const lines = (max = 50, len = 300) => z.string().optional().default('').transform((s) => s.split('\n').map((x) => x.trim()).filter(Boolean)).pipe(z.array(z.string().max(len)).max(max));
export const email = z.string().trim().toLowerCase().max(200).pipe(z.email('Email chưa đúng.'));
export const bool = z.preprocess((v) => v === true || v === 'on' || v === 'true' || v === '1', z.boolean());
export const int = (min = 0, max = 1_000_000) => z.coerce.number('Cần là số.').int('Cần là số nguyên.').min(min, 'Tối thiểu ' + min + '.').max(max, 'Tối đa ' + max + '.');
export const optInt = (min = 0, max = 1_000_000) => z.preprocess((v) => (v === '' || v == null ? null : v), int(min, max).nullable());
export const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ.').refine((s) => !Number.isNaN(Date.parse(s + 'T00:00:00Z')), 'Ngày không hợp lệ.');
export const optDate = z.union([dateStr, z.literal('')]).optional().nullable().transform((v) => v || null);
export const hours = z.preprocess((v) => (v === '' || v == null ? null : Math.round(Number(String(v).replace(',', '.')) * 60)), z.number('Cần là số giờ.').int().min(0).max(600_000).nullable());
export const color = z.string().regex(/^#[0-9a-f]{6}$/i, 'Màu phải có dạng #RRGGBB.');
export const opKey = z.string().min(8).max(80).regex(/^[\w-]+$/);
export const tz = z.string().refine(isTimezone, 'Múi giờ không hợp lệ.');
export const url = z.string().trim().max(500).refine((s) => { try { return ['https:', 'http:'].includes(new URL(s).protocol); } catch { return false; } }, 'Đường dẫn cần bắt đầu bằng https://');
export const optUrl = z.union([url, z.literal('')]).optional().default('');
export const deadline = (s: string | null | undefined, timezone: string) => (s ? endOfDay(s, timezone) : null);

const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);
/** FormData → plain object. `tags[]` becomes an array; `_json` is merged as JSON; keys starting with `$` are dropped. */
export function formToObject(fd: FormData | Record<string, unknown>): Record<string, unknown> {
  if (!(fd instanceof FormData)) return fd ?? {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of fd.entries()) {
    if (k.startsWith('$') || FORBIDDEN.has(k) || typeof v !== 'string') continue;
    if (k === '_json') { try { Object.assign(out, JSON.parse(v)); } catch { throw new AppError('VALIDATION_ERROR'); } continue; }
    if (k.endsWith('[]')) { const n = k.slice(0, -2); (out[n] = (out[n] as unknown[]) ?? []); (out[n] as unknown[]).push(v); }
    else out[k] = v;
  }
  return out;
}
export function parse<S extends z.ZodType>(schema: S, raw: unknown): z.output<S> {
  const r = schema.safeParse(raw);
  if (r.success) return r.data;
  const fields: Record<string, string> = {};
  for (const i of r.error.issues) { const k = i.path.join('.') || '_'; fields[k] ??= i.message; }
  throw new AppError('VALIDATION_ERROR', undefined, fields);
}
/** Escape user text before it becomes part of a RegExp. Never accept a pattern from the browser. */
export const rx = (s: string) => new RegExp(s.trim().slice(0, 80).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
export const csvCell = (v: unknown) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = "'" + s;
  return /[",\n\r;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
export const toCsv = (head: string[], rows: unknown[][]) => '﻿' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
