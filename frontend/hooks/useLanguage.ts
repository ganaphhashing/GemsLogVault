import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'expo-router';
import { I18nManager, Platform, Alert } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import i18n, { isRTL, type LanguageCode } from '../i18n/index';

const LANG_KEY = 'app_language';

/**
 * Global language state hook.
 * Provides current language and a changeLanguage function that:
 * - Persists the preference to SecureStore
 * - Calls i18n.changeLanguage() to trigger I18nextProvider re-renders
 * - For RTL direction changes: applies I18nManager and prompts restart
 * - For LTR-to-LTR switches: performs router.replace to refresh the nav tree
 */
export function useLanguage() {
  const router = useRouter();
  const [currentLang, setCurrentLang] = useState<LanguageCode>(
    (i18n.language as LanguageCode) || 'en'
  );

  useEffect(() => {
    SecureStore.getItemAsync(LANG_KEY)
      .then(code => {
        if (code) setCurrentLang(code as LanguageCode);
      })
      .catch(() => {});
  }, []);

  const changeLanguage = useCallback(async (code: LanguageCode) => {
    // 1. Persist preference
    try {
      await SecureStore.setItemAsync(LANG_KEY, code);
    } catch { /* web fallback */ }

    // 2. Apply i18next language change — triggers re-renders in all useTranslation() hooks
    await i18n.changeLanguage(code);
    setCurrentLang(code);

    // 3. Handle RTL direction changes
    const shouldBeRTL = isRTL(code);
    const currentRTL = I18nManager.isRTL;

    if (Platform.OS !== 'web' && currentRTL !== shouldBeRTL) {
      // Direction flip — must restart app to re-layout native views
      I18nManager.allowRTL(shouldBeRTL);
      I18nManager.forceRTL(shouldBeRTL);
      Alert.alert(
        'Restart Required',
        shouldBeRTL
          ? 'Please restart the app to apply right-to-left layout.'
          : 'Please restart the app to apply left-to-right layout.',
        [{ text: 'OK' }]
      );
    } else {
      // Same direction switch — force navigation tree to re-render with new strings
      router.replace('/(tabs)');
    }
  }, [router]);

  return { currentLang, changeLanguage };
}
