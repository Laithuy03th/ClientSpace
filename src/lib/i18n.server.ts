import 'server-only';
import { translator, type Locale, type T } from './i18n';
import { EN } from './i18n.en';
import { EN_STUDIO } from './i18n.en.studio';

/** The dictionary stays on the server. Vietnamese readers never download it; English readers get it once with the page. */
export const DICT: Record<string, string> = { ...EN_STUDIO, ...EN };
export const serverT = (locale: Locale): T => translator(locale, DICT);
