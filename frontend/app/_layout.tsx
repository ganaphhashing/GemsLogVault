import '../i18n/index'; // must be first — initializes i18next before any component renders
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState, useCallback, useEffect, useRef } from 'react';
import { useColorScheme, I18nManager, Platform, Alert, LogBox } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

// Suppress known Expo Go / RN warnings that are not actionable in development
LogBox.ignoreLogs([
  'expo-notifications: Android Push notifications',
  'VirtualizedLists should never be nested',
]);
import * as SecureStore from 'expo-secure-store';
import { I18nextProvider } from 'react-i18next';
import * as Updates from 'expo-updates';
import { AppProvider, useApp } from '../store/AppContext';
import { GlobalStepProvider } from '../contexts/GlobalStepProvider';
import WelcomeSplash from '../components/WelcomeSplash';
import LegalConsentModal from '../components/LegalConsentModal';
import { isRTL, SUPPORTED_LANGUAGES, type LanguageCode } from '../i18n/index';
import i18n from '../i18n/index';
import { setupNotificationChannel, rescheduleAllActiveGems } from '../services/alarmService';
import { registerBackgroundTask } from '../services/stepTrackerService';
import {
  registerBackgroundStepTask,
  refreshPersistentStepNotification,
} from '../services/backgroundStepTask';
import { maybePromptBatteryOptimization } from '../services/batteryService';
import { getMeta, setMeta } from '../services/database';

const CONSENT_KEY = 'legal_consent_v1';
const LANG_KEY = 'app_language';
const CONSENT_META_KEY = 'legal_consent';

/**
 * Global language change handler (kept for backwards compat).
 * Prefer useLanguage() hook in components.
 */
export async function handleGlobalLanguageChange(code: LanguageCode): Promise<void> {
  try { await SecureStore.setItemAsync(LANG_KEY, code); } catch { /* web */ }
  await i18n.changeLanguage(code);
  // RTL direction changes are handled by i18n.on('languageChanged') in RootLayout
}

export default function RootLayout() {
  const scheme = useColorScheme();
  const bgColor = scheme === 'light' ? '#F4F4F5' : '#050505';
  const [showSplash, setShowSplash] = useState(true);
  const [showLegal, setShowLegal] = useState(false);
  const [isReady, setIsReady] = useState(false);
  // Prevents the restart dialog from appearing on initial load
  const isInitializingRef = useRef(true);

  // ── Listen for language changes — handle RTL direction only ──────────────
  useEffect(() => {
    const handleLangChange = (lng: string) => {
      if (Platform.OS === 'web') return;
      if (isInitializingRef.current) return;
      // Apply RTL direction — restart is triggered by settings.tsx confirmation dialog
      const shouldBeRTL = lng === 'ar';
      I18nManager.allowRTL(shouldBeRTL);
      I18nManager.forceRTL(shouldBeRTL);
    };

    i18n.on('languageChanged', handleLangChange);
    return () => { i18n.off('languageChanged', handleLangChange); };
  }, []);

  // ── Initialize: notification channels + saved language ────────────────────
  useEffect(() => {
    const initApp = async () => {
      await setupNotificationChannel();
      await registerBackgroundTask();
      try {
        const savedLang = await SecureStore.getItemAsync(LANG_KEY);
        if (savedLang) {
          await i18n.changeLanguage(savedLang);
          const shouldBeRTL = isRTL(savedLang as LanguageCode);
          if (Platform.OS !== 'web' && I18nManager.isRTL !== shouldBeRTL) {
            I18nManager.allowRTL(shouldBeRTL);
            I18nManager.forceRTL(shouldBeRTL);
          }
        }
      } catch { /* web fallback */ }
      // Mark initialization complete — future languageChanged events are user-triggered
      isInitializingRef.current = false;
      setIsReady(true);

      // Reschedule every active gem's alarm on every cold start. Daily/weekly
      // DATE-trigger notifications only fire once; this guarantees the next
      // occurrence is always queued.
      rescheduleAllActiveGems().catch(() => {});

      // Background step tracking: register the 15-min periodic task + refresh
      // the persistent foreground notification whose presence keeps Android
      // from killing the app (so the pedometer sensor subscription survives
      // backgrounding).
      (async () => {
        try {
          const { getActiveGems } = await import('../services/database');
          const gems = await getActiveGems();
          const activeStepGems = gems.filter(
            (g: any) => g.is_step_tracker === 1
              && g.status === 'active'
              && g.step_start_timestamp
              && new Date(g.step_start_timestamp) <= new Date(),
          );
          if (activeStepGems.length > 0) {
            await registerBackgroundStepTask();
            await refreshPersistentStepNotification(activeStepGems.length);
          } else {
            await refreshPersistentStepNotification(0);
          }
        } catch { /* ignore */ }
      })();

      // One-time battery-optimisation prompt (Android only — no-op elsewhere)
      // Delay slightly so the splash screen isn't blocked by a system dialog.
      setTimeout(() => { maybePromptBatteryOptimization().catch(() => {}); }, 3000);
    };
    initApp();
  }, []);

  const hideSplash = useCallback(async () => {
    // Check consent FIRST before updating state — prevents UI flicker
    let needsLegal = false;
    try {
      const secureAccepted = await SecureStore.getItemAsync(CONSENT_KEY);
      const metaAccepted = await getMeta(CONSENT_META_KEY);
      needsLegal = !secureAccepted && !metaAccepted;
    } catch {
      needsLegal = false;
    }
    // Batch both state updates so splash and legal modal are set in the same render
    setShowLegal(needsLegal);
    setShowSplash(false);
  }, []);

  const handleLegalAccept = useCallback(async () => {
    // Save to BOTH SecureStore and SQLite metadata for reliable persistence in Expo Go
    try { await SecureStore.setItemAsync(CONSENT_KEY, 'accepted'); } catch { /* web */ }
    try { await setMeta(CONSENT_META_KEY, '1'); } catch { /* ignore */ }
    setShowLegal(false);
  }, []);

  // Wrap entire app in I18nextProvider — navigation stack is a child.
  // AppShell (below) consumes AppContext so it can defer rendering the
  // navigation Stack until the DB is fully initialized, preventing the
  // "ghost app with 50-bar default wallet" flash.
  return (
    <I18nextProvider i18n={i18n}>
      <SafeAreaProvider>
        <GestureHandlerRootView style={{ flex: 1 }}>
          <AppProvider>
            <GlobalStepProvider>
              <AppShell
                bgColor={bgColor}
                scheme={scheme}
                showSplash={showSplash}
                showLegal={showLegal}
                onHideSplash={hideSplash}
                onLegalAccept={handleLegalAccept}
              />
            </GlobalStepProvider>
          </AppProvider>
        </GestureHandlerRootView>
      </SafeAreaProvider>
    </I18nextProvider>
  );
}

/**
 * Inner shell that consumes AppContext.loading.
 * Keeps the WelcomeSplash mounted until:
 *   (a) the splash animation has finished (setShowSplash(false)), AND
 *   (b) the SQLite DB has finished loading (AppContext.loading === false).
 * This guarantees the home screen never renders with the default-state
 * `wallet.balance = 50 / houses = []` that AppContext uses as its
 * initial state — the infamous "ghost app" flash the user saw.
 */
function AppShell({
  bgColor,
  scheme,
  showSplash,
  showLegal,
  onHideSplash,
  onLegalAccept,
}: {
  bgColor: string;
  scheme: 'light' | 'dark' | null | undefined;
  showSplash: boolean;
  showLegal: boolean;
  onHideSplash: () => void;
  onLegalAccept: () => void;
}) {
  const app = useApp();
  const dbReady = !!app && !app.loading;
  // Splash stays mounted until BOTH animation done AND DB ready
  const splashMounted = showSplash || !dbReady;
  return (
    <>
      <StatusBar style={scheme === 'light' ? 'dark' : 'light'} />
      {/* Only render the nav stack once the DB is confirmed ready — no ghost UI. */}
      {dbReady && (
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: bgColor } }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="gem/[gemId]" />
          <Stack.Screen name="gem/new" options={{ presentation: 'modal' }} />
          <Stack.Screen name="gem/review" options={{ presentation: 'modal' }} />
          <Stack.Screen name="house/[houseId]/report" />
          <Stack.Screen name="about" />
        </Stack>
      )}
      {splashMounted && <WelcomeSplash onDone={onHideSplash} />}
      <LegalConsentModal visible={showLegal && dbReady} onAccept={onLegalAccept} />
    </>
  );
}
