import { computed } from 'vue';
import type { GlossaryLanguage } from '@kristatech/sdk';
import {
  GLOSSARY_LANGUAGES,
  sanitizeGlossaryLanguage,
  translateUi,
  type UiKey
} from '~/utils/uiI18n';

const STORAGE_KEY = 'krista_lite_locale';

function detectInitialLocale(): GlossaryLanguage {
  if (typeof window === 'undefined') return 'tr';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved) return sanitizeGlossaryLanguage(saved, 'tr');
  } catch {
    // ignore storage errors
  }
  const navLang = typeof navigator !== 'undefined' ? navigator.language : 'tr';
  return sanitizeGlossaryLanguage(navLang, 'en');
}

export function useWalletI18n() {
  const locale = useState<GlossaryLanguage>('krista-lite-locale', detectInitialLocale);

  const setLocale = (code: unknown) => {
    const safe = sanitizeGlossaryLanguage(code, 'en');
    locale.value = safe;
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_KEY, safe);
        document.documentElement.lang = safe;
      } catch {
        // ignore storage errors
      }
    }
  };

  const t = (key: UiKey, vars?: Record<string, string | number>): string =>
    translateUi(locale.value, key, vars);

  const currentLanguage = computed(
    () => GLOSSARY_LANGUAGES.find((l) => l.code === locale.value) ?? GLOSSARY_LANGUAGES[0]!
  );

  return {
    locale,
    languages: GLOSSARY_LANGUAGES,
    currentLanguage,
    setLocale,
    t
  };
}
