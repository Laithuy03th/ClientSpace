'use client';
import { useT } from './i18n-client';
import { useRouter } from 'next/navigation';
import { Languages } from 'lucide-react';
import { useLocale } from './i18n-client';
import { btn } from './ui/display';
import { setPrefCookie } from '@/modules/auth/actions';
/** Each option is written in its own language, so it can be found by someone who cannot read the current one. */
export function LocaleSwitch() { const tr = useT();
  const { locale } = useLocale(), router = useRouter(), next = locale === 'vi' ? 'en' : 'vi';
  return <button type="button" lang={next} className={btn('ghost', 'sm')} onClick={async () => { await setPrefCookie('locale', next); router.refresh(); }}><Languages size={15} aria-hidden />{next === 'en' ? 'English' : tr('Tiếng Việt')}</button>;
}
