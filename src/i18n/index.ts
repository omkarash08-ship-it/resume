import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import type { SupportedLocale } from '@/db/schemas';
import en from './locales/en.json';
import hi from './locales/hi.json';
import kn from './locales/kn.json';

const LOCALE_STORAGE_KEY = 'khatastock_locale';

function getInitialLocale(): SupportedLocale {
  try {
    const saved = globalThis.localStorage?.getItem(LOCALE_STORAGE_KEY);
    if (saved === 'en' || saved === 'hi' || saved === 'kn') {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'en';
}

export const resources = {
  en: { translation: en },
  hi: { translation: hi },
  kn: { translation: kn },
} as const;

void i18n.use(initReactI18next).init({
  resources,
  lng: getInitialLocale(),
  fallbackLng: 'en',
  interpolation: {
    escapeValue: false,
  },
});

export function changeAppLanguage(locale: SupportedLocale): void {
  void i18n.changeLanguage(locale);
  try {
    globalThis.localStorage?.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore storage errors
  }
}

export default i18n;
