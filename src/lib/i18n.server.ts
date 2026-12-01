import 'server-only';
import { translator, type Locale, type T } from './i18n';
import { EN } from './i18n.en';
import { EN_SITE, EN_SITE_UI } from './i18n.en.site';
import { EN_STUDIO } from './i18n.en.studio';
import { EN_V2 } from './i18n.en.v2';

/** The dictionary stays on the server. Vietnamese readers never download it; English readers get it once with the page. */
export const DICT: Record<string, string> = { ...EN_SITE_UI, ...EN_V2, ...EN_STUDIO, ...EN };
/** Long public-site copy is rendered on the server only. */
const ALL: Record<string, string> = { ...EN_SITE, ...DICT };
export const serverT = (locale: Locale): T => translator(locale, ALL);
