'use client';
import { useT } from '../i18n-client';
/** Translates one source string where a shared component cannot know the locale. */
export function Tx({ s }: { s: string }) { return <>{useT()(s)}</>; }
