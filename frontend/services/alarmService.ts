import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import { ALARM_SOUNDS, freqDescription } from '../constants/FrequencyTypes';
import type { FrequencyType } from '../constants/FrequencyTypes';
import { getNextPeriodStart } from '../utils/periodUtils';
import type { Gem } from '../services/database';

// Lazy-load expo-notifications to prevent crash in Expo Go SDK 53
let Notifications: typeof import('expo-notifications') | null = null;

async function getNotifications() {
  if (Notifications) return Notifications;
  if (Platform.OS === 'web') return null;
  try {
    Notifications = await import('expo-notifications');
    return Notifications;
  } catch (e) {
    console.warn('[AlarmService] expo-notifications not available:', e);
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
    // Native: use haptics as tactile substitute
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

// ── Notification Scheduling ────────────────────────────────────────────────────

// Initialize notification handler (called lazily)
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
    console.warn('[AlarmService] Failed to set notification handler:', e);
  }
}

/**
 * Set up Android notification channel with HIGH importance.
 * This prevents Samsung/Android battery optimization from delaying alarms.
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
      bypassDnd: false, // Respect Do Not Disturb
      sound: 'default',
    });
    
    // Separate channel for overdue notifications (lower priority)
    await N.setNotificationChannelAsync('overdue-reminders', {
      name: 'Overdue Reminders',
      importance: N.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 100],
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

export async function scheduleGemAlarm(params: {
  gemId: number;
  gemName: string;
  startDate: string;
  startTime: string;
  frequencyType: FrequencyType;
  customIntervalDays: number;
}): Promise<string | null> {
  if (Platform.OS === 'web') return null;

  const N = await getNotifications();
  if (!N) return null;

  const { gemId, gemName, startDate, startTime, frequencyType, customIntervalDays } = params;
  const hasPermission = await requestNotificationPermission();
  if (!hasPermission) return null;

  // Cancel any existing alarm for this gem first
  await cancelGemAlarm(gemId);

  const [year, month, day] = startDate.split('-').map(Number);
  const [hours, minutes] = startTime.split(':').map(Number);
  const triggerDate = new Date(year, month - 1, day, hours, minutes, 0);

  if (triggerDate.getTime() <= Date.now()) return null;

  const freqLabel = freqDescription(frequencyType, customIntervalDays);
  // Format alarm time as 12h
  const h = hours, m = minutes;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  const timeLabel = `${h12}:${String(m).padStart(2, '0')} ${period}`;

  try {
    const id = await N.scheduleNotificationAsync({
      content: {
        title: gemName,
        body: `${freqLabel} · ${timeLabel}`,
        data: { gemId, type: 'gem-alarm' },
        sound: 'gem_alarm.wav',
        priority: N.AndroidNotificationPriority.HIGH,
      },
      trigger: {
        type: N.SchedulableTriggerInputTypes.DATE,
        date: triggerDate,
        channelId: Platform.OS === 'android' ? 'gem-alarms' : undefined,
      },
    });
    return id;
  } catch {
    return null;
  }
}

export async function cancelGemAlarm(gemId: number): Promise<void> {
  if (Platform.OS === 'web') return;
  
  const N = await getNotifications();
  if (!N) return;
  
  try {
    const scheduled = await N.getAllScheduledNotificationsAsync();
    let cancelledCount = 0;
    for (const n of scheduled) {
      if (n.content.data?.gemId === gemId) {
        await N.cancelScheduledNotificationAsync(n.identifier);
        cancelledCount++;
      }
    }
    // Debug: uncomment to verify cancellation
    // console.log(`[Alarm] Cancelled ${cancelledCount} alarm(s) for gem ${gemId}`);
  } catch { /* silent */ }
}

/**
 * Called when a gem is logged (completed or missed) to:
 * 1. Cancel any pending alarm for the current period
 * 2. Schedule the NEXT period's alarm (if recurrence is enabled)
 * 
 * This ensures alarms fire exactly once per period and are suppressed
 * if the task is already logged.
 */
export async function handleGemLogged(gem: Gem): Promise<void> {
  if (Platform.OS === 'web') return;
  
  // Always cancel any existing alarm first (suppression logic)
  await cancelGemAlarm(gem.id);
  
  // If alarm is enabled and recurrence is on, schedule the next occurrence
  if (gem.is_alarm_on && gem.is_frequency_on) {
    await scheduleNextOccurrence(gem);
  }
}

/**
 * Lightweight version: just cancel the alarm for a gem when any log is made.
 * Used when we don't have the full Gem object (e.g., in CalendarAudit).
 * This ensures suppression even for today's logs made from historical views.
 */
export async function cancelGemAlarmById(gemId: number): Promise<void> {
  await cancelGemAlarm(gemId);
}

/**
 * Schedules the NEXT occurrence after user marks a gem as done/missed.
 * Called automatically by the recurrence engine.
 */
export async function scheduleNextOccurrence(gem: Gem): Promise<void> {
  if (Platform.OS === 'web' || !gem.is_alarm_on) return;
  const nextDate = getNextPeriodStart(gem);
  await scheduleGemAlarm({
    gemId: gem.id,
    gemName: gem.name,
    startDate: nextDate,
    startTime: gem.start_time || '09:00',
    frequencyType: (gem.frequency_type as FrequencyType) || 'month',
    customIntervalDays: gem.custom_interval_days || 14,
  });
}
