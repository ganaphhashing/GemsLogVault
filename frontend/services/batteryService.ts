/**
 * BatteryService — One-time prompt to disable battery optimisation on Android.
 *
 * Step-tracking + alarm notifications can be silently killed by Android Doze /
 * "Battery Saver" mode. We surface a lightweight, one-time prompt on startup
 * that takes the user to the system settings where they can whitelist the app.
 *
 * Kept deliberately simple — no battery %, no watcher, just an opt-in prompt.
 */

import { Platform, Alert, Linking } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as IntentLauncher from 'expo-intent-launcher';
import i18n from '../i18n/index';

const PROMPT_KEY = 'battery_opt_prompt_shown_v1';

export async function maybePromptBatteryOptimization(): Promise<void> {
  if (Platform.OS !== 'android') return;

  try {
    const shown = await SecureStore.getItemAsync(PROMPT_KEY);
    if (shown) return;
  } catch {
    // If SecureStore fails, err on the side of showing the prompt once.
  }

  const title = i18n.t('battery.title', { defaultValue: 'Keep Alarms Reliable' });
  const message = i18n.t('battery.message', {
    defaultValue:
      'Android may pause background services and delay your gem alarms. Please whitelist GemsLogVault from battery optimisation so your notifications and step counter run on time.',
  });
  const openBtn = i18n.t('battery.open_settings', { defaultValue: 'Open Settings' });
  const laterBtn = i18n.t('battery.later', { defaultValue: 'Not Now' });

  Alert.alert(title, message, [
    {
      text: laterBtn,
      style: 'cancel',
      onPress: async () => {
        try {
          await SecureStore.setItemAsync(PROMPT_KEY, '1');
        } catch { /* ignore */ }
      },
    },
    {
      text: openBtn,
      onPress: async () => {
        try {
          await SecureStore.setItemAsync(PROMPT_KEY, '1');
        } catch { /* ignore */ }
        try {
          await IntentLauncher.startActivityAsync(
            'android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS',
          );
        } catch {
          // Fallback: generic battery settings
          try { await Linking.openSettings(); } catch { /* ignore */ }
        }
      },
    },
  ]);
}

/** Allow the user to re-open the prompt from Settings. */
export async function resetBatteryPromptFlag(): Promise<void> {
  try { await SecureStore.deleteItemAsync(PROMPT_KEY); } catch { /* ignore */ }
}
