import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en';

// All supported language codes — only 'en' is populated now.
// Others are empty objects and will fall back to English until translated.
export const SUPPORTED_LANGUAGES = [
  { code: 'en',  name: 'English',               rtl: false },
  { code: 'hi',  name: 'हिन्दी (Hindi)',          rtl: false },
  { code: 'zh',  name: '普通话 (Mandarin)',        rtl: false },
  { code: 'es',  name: 'Español (Spanish)',       rtl: false },
  { code: 'ar',  name: 'العربية (Arabic)',        rtl: true  },
  { code: 'fr',  name: 'Français (French)',       rtl: false },
  { code: 'bn',  name: 'বাংলা (Bengali)',          rtl: false },
  { code: 'pt',  name: 'Português (Portuguese)',  rtl: false },
  { code: 'ru',  name: 'Русский (Russian)',       rtl: false },
  { code: 'de',  name: 'Deutsch (German)',        rtl: false },
  { code: 'ja',  name: '日本語 (Japanese)',         rtl: false },
  { code: 'ko',  name: '한국어 (Korean)',           rtl: false },
  { code: 'te',  name: 'తెలుగు (Telugu)',          rtl: false },
  { code: 'ta',  name: 'தமிழ் (Tamil)',            rtl: false },
  { code: 'mr',  name: 'मराठी (Marathi)',          rtl: false },
] as const;

export type LanguageCode = typeof SUPPORTED_LANGUAGES[number]['code'];

// Build an empty-translation resource map for all non-English languages.
// When a translation key is missing, i18next falls back to English.
const emptyLocales: Record<string, { translation: Record<string, never> }> = {};
for (const lang of SUPPORTED_LANGUAGES) {
  if (lang.code !== 'en') {
    emptyLocales[lang.code] = { translation: {} };
  }
}

i18n
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      ...emptyLocales,
    },
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    compatibilityJSON: 'v4',
  });

export default i18n;
