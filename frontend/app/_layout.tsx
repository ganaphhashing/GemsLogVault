import '../i18n/index'; // must be first — initializes i18next before any component renders
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState, useCallback, useEffect } from 'react';
import { useColorScheme, I18nManager, Platform, Alert } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as SecureStore from 'expo-secure-store';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { AppProvider } from '../store/AppContext';
import WelcomeSplash from '../components/WelcomeSplash';
import LegalConsentModal from '../components/LegalConsentModal';
import { isRTL, type LanguageCode } from '../i18n/index';
import i18n from '../i18n/index';
import { setupNotificationChannel } from '../services/alarmService';

const CONSENT_KEY = 'legal_consent_v1';
const LANG_KEY = 'app_language';

/**
 * Global language change handler.
 * Called from Settings when user selects a new language.
 * Handles RTL changes and triggers app reload when needed.
 */
export async function handleGlobalLanguageChange(code: LanguageCode): Promise<void> {
  // Save preference first
  try {
    await SecureStore.setItemAsync(LANG_KEY, code);
  } catch { /* web fallback */ }
  
  // Change i18next language
  await i18n.changeLanguage(code);
  
  // Handle RTL changes
  const shouldBeRTL = isRTL(code);
  const currentRTL = I18nManager.isRTL;
  
  if (Platform.OS !== 'web' && currentRTL !== shouldBeRTL) {
    // Explicitly set RTL direction
    I18nManager.allowRTL(shouldBeRTL);
    I18nManager.forceRTL(shouldBeRTL);
    
    // Notify user that restart is required for layout change
    Alert.alert(
      'Restart Required',
      shouldBeRTL 
        ? 'Please restart the app to apply right-to-left layout.' 
        : 'Please restart the app to apply left-to-right layout.',
      [{ text: 'OK' }]
    );
  }
}

export default function RootLayout() {
  const scheme = useColorScheme();
  const bgColor = scheme === 'light' ? '#F4F4F5' : '#050505';
  const [showSplash, setShowSplash] = useState(true);
  const [showLegal, setShowLegal] = useState(false);
  const [isReady, setIsReady] = useState(false);

  // Initialize app: set up notification channels and load saved language
  useEffect(() => {
    const initApp = async () => {
      // Set up Android notification channels
      await setupNotificationChannel();
      
      // Load and apply saved language preference
      try {
        const savedLang = await SecureStore.getItemAsync(LANG_KEY);
        if (savedLang) {
          await i18n.changeLanguage(savedLang);
          // Apply RTL if needed (without triggering reload on startup)
          const shouldBeRTL = isRTL(savedLang as LanguageCode);
          if (Platform.OS !== 'web' && I18nManager.isRTL !== shouldBeRTL) {
            I18nManager.allowRTL(shouldBeRTL);
            I18nManager.forceRTL(shouldBeRTL);
          }
        }
      } catch { /* web fallback */ }
      
      setIsReady(true);
    };
    initApp();
  }, []);

  // Called when the 2.4s splash animation completes
  const hideSplash = useCallback(async () => {
    setShowSplash(false);
    try {
      // SecureStore is not available on web — fall back gracefully
      const accepted = await SecureStore.getItemAsync(CONSENT_KEY);
      if (!accepted) setShowLegal(true);
    } catch {
      // On web or if SecureStore unavailable — skip gate (dev only)
      setShowLegal(false);
    }
  }, []);

  const handleLegalAccept = useCallback(async () => {
    try {
      await SecureStore.setItemAsync(CONSENT_KEY, 'accepted');
    } catch { /* web fallback */ }
    setShowLegal(false);
  }, []);

  // Wrap entire app in I18nextProvider for global localization
  return (
    <I18nextProvider i18n={i18n}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <AppProvider>
          <StatusBar style={scheme === 'light' ? 'dark' : 'light'} />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: bgColor } }}>
            <Stack.Screen name="index" />
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="gem/[gemId]" />
            <Stack.Screen name="gem/new" options={{ presentation: 'modal' }} />
            <Stack.Screen name="gem/review" options={{ presentation: 'modal' }} />
            <Stack.Screen name="house/[houseId]/report" />
            <Stack.Screen name="about" />
          </Stack>
          {showSplash && <WelcomeSplash onDone={hideSplash} />}
          <LegalConsentModal visible={showLegal} onAccept={handleLegalAccept} />
        </AppProvider>
      </GestureHandlerRootView>
    </I18nextProvider>
  );
}
