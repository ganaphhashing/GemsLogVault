import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { I18nManager, Platform, Alert } from 'react-native';

// Import all language translation files
import en from './locales/en';
import hi from './locales/hi';
import zh from './locales/zh';
import es from './locales/es';
import ar from './locales/ar';
import fr from './locales/fr';
import bn from './locales/bn';
import pt from './locales/pt';
import ru from './locales/ru';
import de from './locales/de';
import ja from './locales/ja';
import ko from './locales/ko';
import te from './locales/te';
import ta from './locales/ta';
import mr from './locales/mr';

// All supported language codes with their translations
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

// Helper function to check if a language is RTL
export const isRTL = (code: LanguageCode): boolean => {
  const lang = SUPPORTED_LANGUAGES.find(l => l.code === code);
  return lang?.rtl ?? false;
};

/**
 * Apply RTL layout direction.
 * On native, I18nManager.forceRTL requires an app reload to take effect.
 * Returns true if a reload is needed.
 */
export const applyRTL = (code: LanguageCode): boolean => {
  const shouldBeRTL = isRTL(code);
  if (Platform.OS === 'web') return false;
  
  const currentRTL = I18nManager.isRTL;
  if (currentRTL !== shouldBeRTL) {
    I18nManager.allowRTL(shouldBeRTL);
    I18nManager.forceRTL(shouldBeRTL);
    return true; // Reload needed
  }
  return false;
};

/**
 * Change language and handle RTL layout.
 * If RTL direction changes, shows a restart prompt on native.
 */
export const changeLanguage = async (code: LanguageCode): Promise<void> => {
  await i18n.changeLanguage(code);
  
  const needsReload = applyRTL(code);
  
  if (needsReload && Platform.OS !== 'web') {
    // Notify user that restart is needed for RTL changes
    Alert.alert(
      'Restart Required',
      'Please restart the app to apply the layout direction change.',
      [{ text: 'OK' }]
    );
  }
};

i18n
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      hi: { translation: hi },
      zh: { translation: zh },
      es: { translation: es },
      ar: { translation: ar },
      fr: { translation: fr },
      bn: { translation: bn },
      pt: { translation: pt },
      ru: { translation: ru },
      de: { translation: de },
      ja: { translation: ja },
      ko: { translation: ko },
      te: { translation: te },
      ta: { translation: ta },
      mr: { translation: mr },
    },
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    compatibilityJSON: 'v4',
    react: {
      useSuspense: false, // Disable suspense for better compatibility
    },
  });

export default i18n;
