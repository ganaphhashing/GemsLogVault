import { useState, useEffect, useCallback } from 'react';
import * as SecureStore from 'expo-secure-store';
import i18n, { type LanguageCode } from '../i18n/index';

const LANG_KEY = 'app_language';

/**
 * Global language state hook.
 * - Persists preference to SecureStore
 * - Calls i18n.changeLanguage() → triggers I18nextProvider to re-render ALL
 *   components using useTranslation() automatically (no router.replace needed)
 * - RTL direction changes are handled by the i18n.on('languageChanged') listener
 *   in app/_layout.tsx, which calls Updates.reloadAsync() for a clean refresh
 */
export function useLanguage() {
  const [currentLang, setCurrentLang] = useState<LanguageCode>(
    (i18n.language as LanguageCode) || 'en'
  );

  // Sync state if language was already set (e.g., on startup)
  useEffect(() => {
    SecureStore.getItemAsync(LANG_KEY)
      .then(code => { if (code) setCurrentLang(code as LanguageCode); })
      .catch(() => {});
  }, []);

  const changeLanguage = useCallback(async (code: LanguageCode) => {
    try { await SecureStore.setItemAsync(LANG_KEY, code); } catch { /* web */ }
    await i18n.changeLanguage(code);   // I18nextProvider propagates to all useTranslation() hooks
    setCurrentLang(code);              // RTL handled by _layout.tsx i18n.on('languageChanged')
  }, []);

  return { currentLang, changeLanguage };
}
