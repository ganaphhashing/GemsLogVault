import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import { ALARM_SOUNDS } from '../constants/FrequencyTypes';
import { getEffectiveEventMs } from '../utils/periodUtils';
import { Gem } from './database';
import i18n from '../i18n/index';

// Lazy-load expo-notifications to prevent crash in Expo Go SDK 53
let Notifications: typeof import('expo-notifications') | null = null;

async function getNotifications() {
  if (Notifications) return Notifications;
  if (Platform.OS === 'web') return null;
  try {
    Notifications = await import('expo-notifications');
    return Notifications;
  } catch (e) {
    // expo-notifications not available in this environment
    return null;
  }
}

// ── Sound Playback ─────────────────────────────────────────────────────────────

function playWebTone(freq: number, duration: number, startOffset = 0): void {
  try {
    const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = freq;
    osc.type = 'sine';
    const start = ctx.currentTime + startOffset;
    gain.gain.setValueAtTime(0.0, start);
    gain.gain.linearRampToValueAtTime(0.3, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration / 1000);
    osc.start(start);
    osc.stop(start + duration / 1000 + 0.05);
  } catch { /* AudioContext not available */ }
}

export async function previewAlarmSound(soundIndex: number): Promise<void> {
  const sound = ALARM_SOUNDS.find(s => s.id === soundIndex);
  if (!sound) return;

  if (Platform.OS === 'web') {
    if (sound.type === 'single') {
      playWebTone(sound.freq, 200);
    } else {
      playWebTone(sound.freq, 150, 0);
      playWebTone(sound.freq, 150, 0.2);
    }
  } else {
    const style = sound.type === 'single'
      ? Haptics.ImpactFeedbackStyle.Medium
      : Haptics.ImpactFeedbackStyle.Heavy;
    await Haptics.impactAsync(style);
    if (sound.type === 'double') {
      await new Promise(r => setTimeout(r, 150));
      await Haptics.impactAsync(style);
    }
  }
}

export function getAlarmSoundName(soundIndex: number): string {
  return ALARM_SOUNDS.find(s => s.id === soundIndex)?.name ?? `Sound ${soundIndex}`;
}

// ── Notification Setup ─────────────────────────────────────────────────────────

let notificationHandlerInitialized = false;

async function initNotificationHandler() {
  if (notificationHandlerInitialized) return;
  const N = await getNotifications();
  if (!N) return;
  try {
    N.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    notificationHandlerInitialized = true;
  } catch (e) {
    // Failed to set notification handler
  }
}

/**
 * Set up the Android notification channel with HIGH importance.
 * Must be called once at app startup.
 */
export async function setupNotificationChannel(): Promise<void> {
  if (Platform.OS === 'web') return;

  await initNotificationHandler();
  const N = await getNotifications();
  if (!N) return;

  if (Platform.OS !== 'android') return;

  try {
    await N.setNotificationChannelAsync('gem-alarms', {
      name: 'Gem Alarms',
      importance: N.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#FFD700',
      lockscreenVisibility: N.AndroidNotificationVisibility.PUBLIC,
      bypassDnd: false,
      sound: 'default',
    });
  } catch {
    // Channel setup failed - notifications will still work with default channel
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const N = await getNotifications();
  if (!N) return false;
  try {
    const { status } = await N.requestPermissionsAsync();
    return status === 'granted';
  } catch {
    return false;
  }
}

// ── Atomic One-Time Scheduler ──────────────────────────────────────────────────

/**
 * Schedule a single, one-time notification for a Gem.
 * 
 * Rules:
 * - Never fires if the event time is in the past (gem.start_date + gem.start_time < now).
 * - Uses gem.gem_uuid as the unique notification identifier (enables precise cancellation).
 * - Fires exactly once — not repeating. Will NOT be rescheduled automatically.
 * - Notification clears from the status bar after 12 hours (Android).
 * - Deep-link payload includes gemDbId (integer) for direct navigation.
 */
export async function scheduleGemNotification(
  gem: Gem,
  periodStatus?: 'completed' | 'missed' | null
): Promise<void> {
  if (Platform.OS === 'web') return;
  if (!gem.gem_uuid) return;

  const N = await getNotifications();
  if (!N) return;

  // ── ALWAYS cancel any existing alarm for this gem first ───────────────────
  // This must happen before any gatekeeper checks so that editing a gem with
  // a past/changed event time never leaves a stale alarm firing later.
  await N.cancelScheduledNotificationAsync(gem.gem_uuid).catch(() => {});

  // If alarm is disabled there's nothing to schedule
  if (!gem.is_alarm_on) return;

  // ── Step Trackers: ONE "started" notification only, never recurring ──────
  // Step gems count continuously. A daily/weekly alarm on them would fire
  // every single day at the scheduled time even though the tracker is
  // already running — that is pure noise for the user.
  // Schedule a single one-shot notification at the gem's start timestamp
  // (so the user knows tracking has begun). If start is in the past, skip
  // entirely — no retro-active alarms.
  if (gem.is_step_tracker === 1) {
    const hasPermission = await requestNotificationPermission();
    if (!hasPermission) return;
    const [sh, sm] = (gem.start_time || '00:00').split(':').map(n => parseInt(n) || 0);
    const startDt = new Date(gem.start_date + 'T00:00:00');
    startDt.setHours(sh, sm, 0, 0);
    if (startDt.getTime() <= Date.now()) return; // already started — no "Started" ping
    try {
      await N.scheduleNotificationAsync({
        identifier: gem.gem_uuid,
        content: {
          title: gem.name,
          body: i18n.t('gn.step_started_notice', {
            defaultValue: 'Step tracking has started.',
          }),
          data: {
            gemId: gem.gem_uuid,
            gemDbId: gem.id,
            action: 'OPEN_GEM',
            editedAt: gem.committed_at ?? gem.created_at ?? 0,
          },
          sound: 'gem_alarm.wav',
        },
        trigger: { type: 'date', date: startDt } as any,
      });
    } catch { /* ignore */ }
    return;
  }

  const hasPermission = await requestNotificationPermission();
  if (!hasPermission) return;

  // Compute the correct next event time (accounts for weekly day, monthly day, etc.)
  const triggerMs = getEffectiveEventMs(gem, periodStatus ?? null);
  const triggerDate = new Date(triggerMs);

  // Gatekeeper: never schedule a notification in the past
  // (old alarm was already cancelled above, so this is safe)
  if (triggerMs <= Date.now()) return;

  // Build localized content strings
  const freqKey = gem.is_frequency_on
    ? (gem.frequency_type === 'custom'
        ? 'gn.custom'
        : `gn.freq_${gem.frequency_type.replace('-', '')}`)
    : 'gn.one_time';
  const freqLabel = i18n.t(freqKey, { defaultValue: gem.frequency_type });
  const hours = triggerDate.getHours();
  const minutes = triggerDate.getMinutes();
  const ampm = hours >= 12 ? 'PM' : 'AM';
  const h12 = hours % 12 || 12;
  const timeLabel = `${h12}:${String(minutes).padStart(2, '0')} ${ampm}`;

  try {
    await N.scheduleNotificationAsync({
      identifier: gem.gem_uuid,
      content: {
        title: gem.name,
        body: `${freqLabel} · ${timeLabel}`,
        data: {
          gemId: gem.gem_uuid,
          gemDbId: gem.id,
          action: 'OPEN_GEM',
          editedAt: gem.committed_at ?? gem.created_at ?? 0,
        },
        sound: 'default',
        priority: N.AndroidNotificationPriority.HIGH,
        // Android: auto-dismiss notification after 12 hours
        ...(Platform.OS === 'android' ? { android: { timeoutAfter: 12 * 60 * 60 * 1000 } } : {}),
      },
      trigger: {
        type: N.SchedulableTriggerInputTypes.DATE,
        date: triggerDate,
        channelId: Platform.OS === 'android' ? 'gem-alarms' : undefined,
      } as any,
    });
  } catch (e) {
    // Failed to schedule notification
  }
}

/**
 * Cancel the scheduled notification for a Gem using its UUID.
 * Safe to call even if no notification is scheduled (no-op).
 */
export async function cancelGemNotification(gemUuid: string): Promise<void> {
  if (Platform.OS === 'web') return;
  if (!gemUuid) return;

  const N = await getNotifications();
  if (!N) return;

  try {
    await N.cancelScheduledNotificationAsync(gemUuid);
  } catch {
    // Silent — notification may not exist
  }
}

// ── Batch Rescheduler ──────────────────────────────────────────────────────────

/**
 * Re-compute the next event time for every active alarm-on gem and
 * (re-)schedule its local notification. Safe to call repeatedly — each call
 * cancels and re-creates the DATE trigger per gem.
 *
 * Why: `scheduleNotificationAsync` with a DATE trigger fires ONCE. After the
 * alarm rings for e.g. a daily gem, nothing else re-schedules the next day's
 * alarm unless the user edits or logs the gem. This batch rescheduler runs
 * on app startup and after each fired notification so every recurring gem
 * always has the next occurrence queued.
 */
export async function rescheduleAllActiveGems(): Promise<void> {
  if (Platform.OS === 'web') return;
  const N = await getNotifications();
  if (!N) return;

  try {
    const { getActiveGems, getPeriodLogStatus } = await import('./database');
    const gems = await getActiveGems();
    const { getPeriodBounds } = await import('../utils/periodUtils');
    for (const gem of gems) {
      if (!gem.is_alarm_on || !gem.gem_uuid) continue;
      // Step gems never recur — skip them in the batch rescheduler.
      // `scheduleGemNotification` itself also handles this (idempotent),
      // but skipping here avoids unnecessary DB period-bound calculations.
      if (gem.is_step_tracker === 1) continue;
      // Compute period status so the scheduler picks the *next* period's event
      let status: 'completed' | 'missed' | null = null;
      try {
        const period = getPeriodBounds(gem);
        if (period.start) {
          status = await getPeriodLogStatus(gem.id, period.start, period.end);
        }
      } catch { /* ignore — treat as pending */ }
      await scheduleGemNotification(gem, status);
    }
  } catch {
    // Silent — do not crash app startup if DB not ready
  }
}
