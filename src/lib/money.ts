import type { Line, Pricing, Totals } from './schema';
import { fail } from './errors';

/**
 * Money is always an integer number of minor units. VND has no minor unit (1 = 1₫), USD has two decimals.
 * Order of calculation: line totals (each rounded half-up) → discount on subtotal → tax on (subtotal − discount).
 */
export const CURRENCIES = { VND: 0, USD: 2, EUR: 2, SGD: 2 } as const;
export type Currency = keyof typeof CURRENCIES;
export const isCurrency = (c: string): c is Currency => c in CURRENCIES;
export const decimals = (c: string) => (isCurrency(c) ? CURRENCIES[c] : fail('VALIDATION_ERROR', 'Đơn vị tiền tệ chưa được hỗ trợ.'));

const MAX = 9_000_000_000_000; // keeps every sum comfortably inside Number.MAX_SAFE_INTEGER
export function assertMinor(n: number, what = 'Số tiền') {
  if (!Number.isSafeInteger(n) || Math.abs(n) > MAX) fail('VALIDATION_ERROR', what + ' không hợp lệ.');
  return n;
}
/** Half-up integer division on BigInt (inputs non-negative). */
export function divRound(a: bigint, b: bigint) { return (a * 2n + b) / (b * 2n); }
export const mulDiv = (a: number, b: number, d: number) => Number(divRound(BigInt(a) * BigInt(b), BigInt(d)));

/** Parse what a person types ("1.500.000", "12,50", "12.50") into minor units. Never goes through a float. */
export function parseMoney(input: string, currency: string): number {
  const dec = decimals(currency);
  const s = input.replace(/[\s₫$€]/g, '').replace(/(VND|USD|EUR|SGD)$/i, '');
  if (!/^\d[\d.,]*$/.test(s)) fail('VALIDATION_ERROR', 'Số tiền không hợp lệ.');
  let whole = s, frac = '';
  if (dec === 0) { whole = s.replace(/[.,]/g, ''); }
  else {
    const m = /^(.*?)[.,](\d{1,2})$/.exec(s);
    if (m) { whole = m[1].replace(/[.,]/g, ''); frac = m[2]; } else whole = s.replace(/[.,]/g, '');
  }
  return assertMinor(Number(whole || '0') * 10 ** dec + (dec ? Number(frac.padEnd(dec, '0') || '0') : 0));
}
export function parseQty(input: string): number {
  const s = input.trim().replace(',', '.');
  const m = /^(\d{1,7})(?:\.(\d{1,3}))?$/.exec(s);
  if (!m) fail('VALIDATION_ERROR', 'Số lượng chỉ nhận tối đa 3 chữ số thập phân.');
  return Number(m![1]) * 1000 + Number((m![2] ?? '').padEnd(3, '0') || '0');
}
export function formatMoney(minor: number, currency: string, locale = 'vi') {
  const dec = isCurrency(currency) ? CURRENCIES[currency] : 2;
  return new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'vi-VN', { style: 'currency', currency, minimumFractionDigits: dec, maximumFractionDigits: dec }).format(minor / 10 ** dec);
}
export const formatQty = (m: number) => (m / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 3 });

export interface PricingInput { lines: { description: string; qtyMilli: number; unitMinor: number }[]; discount: Pricing['discount']; taxBp: number; currency: string }
export function price(input: PricingInput): Pricing {
  decimals(input.currency);
  if (!input.lines.length) fail('VALIDATION_ERROR', 'Cần ít nhất một dòng.');
  const lines: Line[] = input.lines.map((l) => {
    assertMinor(l.unitMinor, 'Đơn giá');
    if (!Number.isSafeInteger(l.qtyMilli) || l.qtyMilli <= 0) fail('VALIDATION_ERROR', 'Số lượng phải lớn hơn 0.');
    if (l.unitMinor < 0) fail('VALIDATION_ERROR', 'Đơn giá không được âm.');
    return { description: l.description, qtyMilli: l.qtyMilli, unitMinor: l.unitMinor, totalMinor: assertMinor(mulDiv(l.unitMinor, l.qtyMilli, 1000)) };
  });
  const subtotalMinor = assertMinor(lines.reduce((a, l) => a + l.totalMinor, 0));
  const { type, value } = input.discount;
  let discountMinor = 0;
  if (type === 'percent') {
    if (!Number.isInteger(value) || value < 0 || value > 10000) fail('VALIDATION_ERROR', 'Giảm giá phải từ 0% đến 100%.');
    discountMinor = mulDiv(subtotalMinor, value, 10000);
  } else if (type === 'fixed') {
    assertMinor(value, 'Giảm giá');
    if (value < 0 || value > subtotalMinor) fail('VALIDATION_ERROR', 'Giảm giá không được lớn hơn tạm tính.');
    discountMinor = value;
  }
  if (!Number.isInteger(input.taxBp) || input.taxBp < 0 || input.taxBp > 10000) fail('VALIDATION_ERROR', 'Thuế suất không hợp lệ.');
  const taxMinor = mulDiv(subtotalMinor - discountMinor, input.taxBp, 10000);
  const totals: Totals = { subtotalMinor, discountMinor, taxMinor, totalMinor: assertMinor(subtotalMinor - discountMinor + taxMinor) };
  return { lines, discount: input.discount, taxBp: input.taxBp, currency: input.currency, totals };
}
/** Split a total by basis points; the last part absorbs rounding so the parts always add up exactly. */
export function splitByBp(total: number, bps: number[]): number[] {
  if (bps.reduce((a, b) => a + b, 0) !== 10000) fail('VALIDATION_ERROR', 'Các đợt thanh toán phải cộng đúng 100%.');
  const parts = bps.map((bp) => mulDiv(total, bp, 10000));
  parts[parts.length - 1] = total - parts.slice(0, -1).reduce((a, b) => a + b, 0);
  return parts;
}
