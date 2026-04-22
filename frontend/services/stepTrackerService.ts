/**
 * StepTrackerService — Passive Step Measurement Engine
 *
 * Platforms:
 *   iOS  → CMPedometer via Pedometer.getStepCountAsync (accurate historical queries)
 *   Android → Hardware TYPE_STEP_COUNTER via Pedometer.watchStepCount (delta accumulation)
 *
 * Background tasks require a custom dev build (EAS). In Expo Go, foreground
 * subscription works while app is open.
 */

import { Platform } from 'react-native';
import { Pedometer } from 'expo-sensors';
import * as TaskManager from 'expo-task-manager';
import * as BackgroundFetch from 'expo-background-fetch';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Gem } from './database.native';

// Lazy-load expo-notifications to prevent Expo Go crash (removed in SDK 53 for Expo Go)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let Notifications: any = null;
try { Notifications = require('expo-notifications'); } catch { /* not available in Expo Go */ }

// ── Constants ─────────────────────────────────────────────────────────────────
export const STEP_BG_TASK = 'GEM_STEP_DAILY_COMMIT';
const KEY_PREFIX = 'step_';
const AVG_CADENCE = 100; // ~100 steps/min average walking cadence for time estimation

// ── Subscription registry (in-memory, one per gem) ────────────────────────────
const subscriptions: Record<number, { remove: () => void }> = {};

// ── AsyncStorage helpers ───────────────────────────────────────────────────────
/**
 * Returns local calendar date as YYYY-MM-DD.
 * IMPORTANT: uses local time (not UTC) so day boundaries match the user's timezone.
 * e.g. UTC+5:30 at 23:30 = local "today", not UTC "tomorrow".
 */
const today = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

async function readKey(key: string): Promise<string | null> {
  try { return await AsyncStorage.getItem(KEY_PREFIX + key); } catch { return null; }
}
async function writeKey(key: string, value: string): Promise<void> {
  try { await AsyncStorage.setItem(KEY_PREFIX + key, value); } catch {}
}

// ── Permission handling ────────────────────────────────────────────────────────
export async function checkStepPermission(): Promise<'granted' | 'denied' | 'undetermined'> {
  try {
    const { status } = await Pedometer.getPermissionsAsync();
    return status;
  } catch {
    return 'undetermined';
  }
}

export async function requestStepPermission(): Promise<boolean> {
  try {
    const { status } = await Pedometer.requestPermissionsAsync();
    return status === 'granted';
  } catch {
    return false;
  }
}

export async function isStepAvailable(): Promise<boolean> {
  try { return await Pedometer.isAvailableAsync(); } catch { return false; }
}

// ── Today's step count ─────────────────────────────────────────────────────────
/**
 * Returns { steps, timeMin } for today.
 * iOS: uses getStepCountAsync (accurate, works offline)
 * Android: reads accumulated value from AsyncStorage (updated by subscription)
 */
export async function getTodaySteps(gemId: number): Promise<{ steps: number; timeMin: number }> {
  try {
    if (Platform.OS === 'ios') {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const result = await Pedometer.getStepCountAsync(startOfDay, new Date());
      const steps = result.steps;
      const timeMin = Math.round(steps / AVG_CADENCE);
      return { steps, timeMin };
    } else {
      // Android: read persisted accumulation for today
      const stored = await readKey(`android_${gemId}_${today()}`);
      const steps = stored ? parseInt(stored, 10) : 0;
      const timeMin = Math.round(steps / AVG_CADENCE);
      return { steps, timeMin };
    }
  } catch {
    return { steps: 0, timeMin: 0 };
  }
}

// ── Step → SQLite gem_logs persistence (real-time overwrite) ──────────────
// Throttled writer: at most once every 15 s OR every 50 steps delta, whichever
// comes first. Writes a single "today" log row per gem and overwrites it on
// every tick, so the log history is always current without spamming the DB.
const lastPersist: Record<number, { ts: number; steps: number }> = {};
const PERSIST_MIN_MS = 15_000;
const PERSIST_MIN_DELTA = 50;

async function persistStepLog(gemId: number, targetSteps: number, steps: number, timeMin: number): Promise<void> {
  try {
    const { upsertGemLog } = await import('./database');
    const todayStr = today();
    // Always write a 'completed' row for step gems that have started tracking.
    // This keeps the Calendar/History view accurate (val1 = live steps, val2 = live minutes)
    // and prevents the renderer from showing a red "No Reading Logged" placeholder.
    // amount = 0 (step gems are non-financial).
    await upsertGemLog(gemId, todayStr, 0, '', 'completed', 0, 0, 0, 0, steps, timeMin, 0);
  } catch {
    // Silent — persistence is a background best-effort. UI still works.
  }
}

function maybePersistStepLog(gemId: number, targetSteps: number, steps: number, timeMin: number): void {
  const now = Date.now();
  const last = lastPersist[gemId];
  if (last && now - last.ts < PERSIST_MIN_MS && Math.abs(steps - last.steps) < PERSIST_MIN_DELTA) return;
  lastPersist[gemId] = { ts: now, steps };
  // Fire and forget
  void persistStepLog(gemId, targetSteps, steps, timeMin);
}

// ── Start live subscription ────────────────────────────────────────────────────
/**
 * Starts a real-time step subscription for a gem.
 * On Android: accumulates delta steps in AsyncStorage for persistence across reboots.
 * On iOS: subscription used for live UI updates; historical query handles persistence.
 * onUpdate called with { steps, timeMin } on every step event.
 *
 * SENSOR-TIME INTEGRITY: Steps only accumulate once the Gem's scheduled
 * step_start_timestamp is reached. Survives reboots and timezone changes.
 *
 * PERSISTENCE: A throttled writer upserts today's gem_log row (val1=steps,
 * val2=timeMin) so the gem's log & history view reflects real-time progress.
 */
export function startStepSubscription(
  gem: Pick<Gem, 'id' | 'ch1_target'> & { step_start_timestamp?: string | null },
  onUpdate: (steps: number, timeMin: number) => void,
): void {
  stopStepSubscription(gem.id); // cleanup existing

  if (Platform.OS === 'android') {
    // Android: watch delta, accumulate in storage
    let sessionBase = 0;
    let sessionAccum = 0;
    let initialized = false;

    const sub = Pedometer.watchStepCount(async result => {
      // Start-time guard: ignore steps before the gem's scheduled start time.
      // This ensures no steps accumulate from system reboots or early sensor reads.
      if (gem.step_start_timestamp && new Date() < new Date(gem.step_start_timestamp)) return;

      if (!initialized) {
        sessionBase = result.steps;
        initialized = true;
        const stored = await readKey(`android_${gem.id}_${today()}`);
        sessionAccum = stored ? parseInt(stored, 10) : 0;
        return;
      }
      const delta = result.steps - sessionBase;
      sessionBase = result.steps;
      sessionAccum += delta;
      await writeKey(`android_${gem.id}_${today()}`, String(sessionAccum));
      const timeMin = Math.round(sessionAccum / AVG_CADENCE);
      onUpdate(sessionAccum, timeMin);
      maybePersistStepLog(gem.id, gem.ch1_target ?? 0, sessionAccum, timeMin);
    });
    subscriptions[gem.id] = sub;
  } else {
    // iOS: watchStepCount gives cumulative delta since subscription start
    let base = 0;
    const sub = Pedometer.watchStepCount(async () => {
      // Start-time guard
      if (gem.step_start_timestamp && new Date() < new Date(gem.step_start_timestamp)) return;

      if (base === 0) { base = 0; } // first call gives running count
      const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
      try {
        const r = await Pedometer.getStepCountAsync(startOfDay, new Date());
        const timeMin = Math.round(r.steps / AVG_CADENCE);
        onUpdate(r.steps, timeMin);
        maybePersistStepLog(gem.id, gem.ch1_target ?? 0, r.steps, timeMin);
      } catch {}
    });
    subscriptions[gem.id] = sub;
  }
}

export function stopStepSubscription(gemId: number): void {
  if (subscriptions[gemId]) {
    subscriptions[gemId].remove();
    delete subscriptions[gemId];
  }
}

export function stopAllSubscriptions(): void {
  Object.keys(subscriptions).forEach(id => {
    subscriptions[Number(id)].remove();
    delete subscriptions[Number(id)];
  });
}

// ── Foreground service notification ───────────────────────────────────────────
const NOTIF_CHANNEL = 'step-tracker';

export async function setupNotificationChannel(): Promise<void> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(NOTIF_CHANNEL, {
      name: 'Step Tracker',
      importance: Notifications.AndroidImportance.LOW,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      showBadge: false,
    });
  }
}

export async function showStepNotification(
  gemName: string,
  currentSteps: number,
  targetSteps: number,
  timeMin: number,
  notifId: string,
): Promise<void> {
  try {
    const hh = Math.floor(timeMin / 60).toString().padStart(2, '0');
    const mm = (timeMin % 60).toString().padStart(2, '0');
    await Notifications.scheduleNotificationAsync({
      identifier: notifId,
      content: {
        title: `👣 ${gemName}`,
        body: `Steps: ${currentSteps}/${targetSteps} | Time: ${hh}:${mm}`,
        sticky: true,
        autoDismiss: false,
        data: { gemId: notifId },
        ...(Platform.OS === 'android' && { channelId: NOTIF_CHANNEL }),
      },
      trigger: null,
    });
  } catch {}
}

export async function dismissStepNotification(notifId: string): Promise<void> {
  try { await Notifications.dismissNotificationAsync(notifId); } catch {}
}

// ── Background fetch task (daily commit) ──────────────────────────────────────
/**
 * Registered once at app startup. Runs every ~15 min (OS discretion).
 * Checks for midnight rollover, commits accumulated steps to gem_logs.
 * Requires custom dev build on both platforms.
 */
TaskManager.defineTask(STEP_BG_TASK, async () => {
  try {
    // Signal we need to import DB dynamically to avoid circular deps
    const { getActiveGems, addGemLog, getLogsForGemOnDate } = await import('./database.native');
    const gems = await getActiveGems();
    const stepGems = gems.filter(g => g.is_step_tracker === 1);

    for (const gem of stepGems) {
      if (!gem.step_start_timestamp) continue;
      const startTs = new Date(gem.step_start_timestamp);
      if (new Date() < startTs) continue; // not started yet

      const todayStr = today();
      const existing = await getLogsForGemOnDate(gem.id, todayStr);
      if (existing && existing.log_status === 'completed') continue; // already committed

      const { steps, timeMin } = await getTodaySteps(gem.id);
      if (steps > 0) {
        // Auto-commit current reading (will be final commit at 23:59:59 if background runs at that time)
        if (existing) {
          // Update is handled by auto-log logic in foreground
        } else {
          await addGemLog(gem.id, todayStr, 0, '', steps >= gem.ch1_target ? 'completed' : 'unlogged', steps, timeMin);
        }
      }
    }
    return BackgroundFetch.BackgroundFetchResult.NewData;
  } catch {
    return BackgroundFetch.BackgroundFetchResult.Failed;
  }
});

export async function registerBackgroundTask(): Promise<void> {
  try {
    const isRegistered = await TaskManager.isTaskRegisteredAsync(STEP_BG_TASK);
    if (!isRegistered) {
      await BackgroundFetch.registerTaskAsync(STEP_BG_TASK, {
        minimumInterval: 15 * 60, // 15 minutes
        stopOnTerminate: false,
        startOnBoot: true,
      });
    }
  } catch {
    // Silently fail in Expo Go (not supported without custom build)
  }
}

// ── Duration odometer formatter ────────────────────────────────────────────────
export function formatDuration(fromIso: string): string {
  const from = new Date(fromIso).getTime();
  const now = Date.now();
  const diffMs = now - from;
  if (diffMs < 0) return '';
  const totalSec = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (days > 0) return `${days}d ${hours.toString().padStart(2, '0')}h ${mins.toString().padStart(2, '0')}m`;
  return `${hours.toString().padStart(2, '0')}h ${mins.toString().padStart(2, '0')}m`;
}
