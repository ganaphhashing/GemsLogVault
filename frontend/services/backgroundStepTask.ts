/**
 * Background Step Tracking Task — Android foreground-service + periodic fetch.
 *
 * Why: `Pedometer.watchStepCount()` only fires while the app is in the
 * foreground. To keep counting when the app is backgrounded or fully closed,
 * we register a `BackgroundFetch` task that periodically (every ~15 min —
 * the OS-enforced minimum) queries `Pedometer.getStepCountAsync(start, now)`
 * for every active step gem and upserts today's `gem_logs` row.
 *
 * A persistent low-importance foreground notification is shown while ANY
 * step gem is active — Android will NOT kill an app with an ongoing
 * foreground notification, keeping the pedometer sensor alive for delta
 * reads when the app wakes up.
 *
 * IMPORTANT: `TaskManager.defineTask` MUST be called at module load time,
 * in the global scope, so the task is registered even when the OS wakes
 * the app from a cold start.
 */

import * as TaskManager from 'expo-task-manager';
import * as BackgroundFetch from 'expo-background-fetch';
import * as Notifications from 'expo-notifications';
import { Pedometer } from 'expo-sensors';
import { Platform } from 'react-native';

export const STEP_BG_TASK = 'gemvault.step-tracker-background-task';
export const STEP_FOREGROUND_NOTIFICATION_ID = 'gemvault.step-foreground-persistent';
const FOREGROUND_CHANNEL_ID = 'step-tracker-persistent';

// ── Task definition (must run at module load) ─────────────────────────────────
TaskManager.defineTask(STEP_BG_TASK, async () => {
  try {
    // Lazy-require the DB + upsert to avoid pulling the whole bundle on
    // task registration. This keeps module-load side-effects minimal.
    const { getActiveGems, upsertGemLog } = await import('./database');
    const gems = await getActiveGems();
    const stepGems = gems.filter((g: any) => g.is_step_tracker === 1 && g.step_start_timestamp);
    if (stepGems.length === 0) return BackgroundFetch.BackgroundFetchResult.NoData;

    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const AVG_CADENCE = 100; // steps per minute — same constant as foreground service

    for (const gem of stepGems) {
      try {
        const startAt = new Date(gem.step_start_timestamp);
        if (startAt > now) continue; // not started yet

        // Query native step counter for steps since gem's start timestamp
        const r = await Pedometer.getStepCountAsync(startAt, now).catch(() => null);
        if (!r || typeof r.steps !== 'number') continue;

        // For "today's" log row: count steps since midnight (or since start
        // time if gem started later today)
        const startOfDay = new Date(now); startOfDay.setHours(0, 0, 0, 0);
        const queryStart = startAt > startOfDay ? startAt : startOfDay;
        const dayRes = await Pedometer.getStepCountAsync(queryStart, now).catch(() => null);
        const todaySteps = dayRes?.steps ?? r.steps;
        const timeMin = Math.round(todaySteps / AVG_CADENCE);

        await upsertGemLog(gem.id, todayStr, 0, '', 'completed', 0, 0, 0, 0, todaySteps, timeMin, 0);
      } catch {
        // Continue with other gems if one fails
      }
    }

    return BackgroundFetch.BackgroundFetchResult.NewData;
  } catch {
    return BackgroundFetch.BackgroundFetchResult.Failed;
  }
});

// ── Registration / unregistration ─────────────────────────────────────────────

export async function registerBackgroundStepTask(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const isRegistered = await TaskManager.isTaskRegisteredAsync(STEP_BG_TASK);
    if (isRegistered) return;
    await BackgroundFetch.registerTaskAsync(STEP_BG_TASK, {
      minimumInterval: 60 * 15, // 15 minutes — OS minimum on Android
      stopOnTerminate: false,
      startOnBoot: true,
    });
  } catch {
    // Silent — the app still works in foreground
  }
}

export async function unregisterBackgroundStepTask(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const isRegistered = await TaskManager.isTaskRegisteredAsync(STEP_BG_TASK);
    if (!isRegistered) return;
    await BackgroundFetch.unregisterTaskAsync(STEP_BG_TASK);
  } catch { /* ignore */ }
}

// ── Persistent foreground notification (keep app alive) ──────────────────────
// Android will not kill an app that has an ongoing (non-dismissible) low-
// importance notification. Displaying one while step gems are active keeps
// the pedometer sensor subscription live across backgrounding.

async function ensureForegroundChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync(FOREGROUND_CHANNEL_ID, {
      name: 'Step Tracking (Persistent)',
      importance: Notifications.AndroidImportance.MIN,
      sound: null,
      vibrationPattern: [0],
      enableVibrate: false,
      showBadge: false,
      bypassDnd: false,
    });
  } catch { /* ignore */ }
}

/**
 * Show or refresh the persistent step-tracking notification.
 * Call with activeStepGemCount > 0 to show, or 0 to dismiss.
 *
 * STICKINESS:
 *   - `sticky: true` + `autoDismiss: false` → non-swipeable ongoing notification.
 *   - Uses a fixed identifier so scheduling again updates in place instead of
 *     spawning a new notification every time (previously the notification-
 *     history showed 14 duplicate entries on app launches).
 *
 * DEDUPE:
 *   - Before scheduling, we check the currently-presented notifications and
 *     SKIP if the sticky notification is already showing with the same count.
 *     This stops Android from silently logging a new "posted" event every
 *     time the app resumes — which is what the user saw in notification-
 *     history as "2 step trackers active" appearing every few minutes.
 */
export async function refreshPersistentStepNotification(activeStepGemCount: number): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await ensureForegroundChannel();
    if (activeStepGemCount <= 0) {
      await Notifications.dismissNotificationAsync(STEP_FOREGROUND_NOTIFICATION_ID).catch(() => {});
      return;
    }
    // Dedupe — if the sticky notification is already live with the same body, skip.
    try {
      const presented = await Notifications.getPresentedNotificationsAsync();
      const existing = presented.find(p => p?.request?.identifier === STEP_FOREGROUND_NOTIFICATION_ID);
      const expectedBody = activeStepGemCount === 1
        ? 'Step tracker active — counting your steps.'
        : `${activeStepGemCount} step trackers active — counting your steps.`;
      if (existing && existing.request?.content?.body === expectedBody) {
        return; // already showing with correct count — do nothing
      }
    } catch { /* proceed to re-issue */ }

    await Notifications.scheduleNotificationAsync({
      identifier: STEP_FOREGROUND_NOTIFICATION_ID,
      content: {
        title: 'GemsLogVault',
        body: activeStepGemCount === 1
          ? 'Step tracker active — counting your steps.'
          : `${activeStepGemCount} step trackers active — counting your steps.`,
        // sticky + autoDismiss:false → user cannot swipe away.
        // Android treats this as ONGOING which also keeps the app process alive.
        sticky: true,
        autoDismiss: false,
        data: { type: 'persistent_step_foreground' },
        priority: Notifications.AndroidNotificationPriority.MIN,
      },
      trigger: null,
    });
  } catch { /* ignore */ }
}

export async function dismissPersistentStepNotification(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.dismissNotificationAsync(STEP_FOREGROUND_NOTIFICATION_ID);
  } catch { /* ignore */ }
}
