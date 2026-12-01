import 'server-only';
import { getLocale } from './locale';
import { say } from './i18n.server';
import type { Locale } from './i18n';

export { say, sayEvent } from './i18n.server';
export async function sayer() { const l = await getLocale().catch(() => 'vi' as Locale); return (s: string) => say(l, s); }
export const sayFields = (t: (s: string) => string, f?: Record<string, string>) => f && Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(v)]));
