import '../i18n/index'; // must be first — initializes i18next before any component renders
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState, useCallback, useEffect } from 'react';
import { useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as SecureStore from 'expo-secure-store';
import { AppProvider } from '../store/AppContext';
import WelcomeSplash from '../components/WelcomeSplash';
import LegalConsentModal from '../components/LegalConsentModal';
import { applyRTL, type LanguageCode } from '../i18n/index';
import i18n from '../i18n/index';
import { setupNotificationChannel } from '../services/alarmService';

const CONSENT_KEY = 'legal_consent_v1';
const LANG_KEY = 'app_language';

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
          applyRTL(savedLang as LanguageCode);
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

  return (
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
  );
}
