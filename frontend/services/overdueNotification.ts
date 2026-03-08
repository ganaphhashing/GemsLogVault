/**
 * Overdue Notification Service
 * Manages app badge count and system notifications for overdue gems.
 * This serves as the closest possible equivalent to a Home Screen Widget
 * in Expo managed workflow.
 * 
 * IMPORTANT: This service only sends LOW-PRIORITY reminders.
 * High-priority gem alarms are handled separately by alarmService.ts.
 * The two systems are mutually exclusive - a gem with a pending alarm
 * will NOT receive an overdue notification.
 */
import { Platform } from 'react-native';
import { Gem } from './database';
import { getPeriodBounds } from '../utils/periodUtils';

// Lazy-load expo-notifications to prevent crash in Expo Go SDK 53
let Notifications: typeof import('expo-notifications') | null = null;

async function getNotifications() {
  if (Notifications) return Notifications;
  if (Platform.OS === 'web') return null;
  try {
    Notifications = await import('expo-notifications');
    return Notifications;
  } catch {
    return null;
  }
}

/** Determine which active gems are overdue (period started but not logged today) */
function countOverdueGems(
  gems: Gem[],
  periodStatuses: Record<number, 'completed' | 'missed' | null>
): number {
  const today = new Date().toISOString().split('T')[0];
  return gems.filter(g => {
    if (g.status !== 'active') return false;
    const period = getPeriodBounds(g);
    if (!period.start || period.start > today) return false;
    return periodStatuses[g.id] === null || periodStatuses[g.id] === undefined;
  }).length;
}

/**
 * Get gem IDs that have pending alarms scheduled.
 * These gems should NOT receive overdue notifications to prevent dual triggering.
 */
async function getGemsWithPendingAlarms(): Promise<Set<number>> {
  const gemIds = new Set<number>();
  if (Platform.OS === 'web') return gemIds;
  
  const N = await getNotifications();
  if (!N) return gemIds;
  
  try {
    const scheduled = await N.getAllScheduledNotificationsAsync();
    for (const n of scheduled) {
      const data = n.content.data;
      if (data?.type === 'gem-alarm' && typeof data.gemId === 'number') {
        gemIds.add(data.gemId);
      }
    }
  } catch { /* ignore */ }
  
  return gemIds;
}

/** Update the app badge and fire/cancel an overdue notification (at most once per day) */
let _lastOverdueNotifDate = '';

export async function updateOverdueBadge(
  gems: Gem[],
  periodStatuses: Record<number, 'completed' | 'missed' | null>
): Promise<void> {
  if (Platform.OS === 'web') return;
  
  const N = await getNotifications();
  if (!N) return;
  
  try {
    const count = countOverdueGems(gems, periodStatuses);
    // Update app icon badge count (iOS)
    await N.setBadgeCountAsync(count);

    const today = new Date().toISOString().split('T')[0];
    // Rate-limit: only fire once per calendar day to avoid notification spam
    if (_lastOverdueNotifDate === today) return;

    // Cancel only previous overdue notifications, not gem alarms
    const scheduled = await N.getAllScheduledNotificationsAsync();
    for (const n of scheduled) {
      if (n.content.data?.type === 'overdue') {
        await N.cancelScheduledNotificationAsync(n.identifier);
      }
    }

    if (count > 0) {
      // Check for gems with pending alarms - don't double-notify
      const gemsWithAlarms = await getGemsWithPendingAlarms();
      const overdueWithoutAlarms = gems.filter(g => {
        if (g.status !== 'active') return false;
        if (gemsWithAlarms.has(g.id)) return false; // Skip if has pending alarm
        const period = getPeriodBounds(g);
        const todayStr = new Date().toISOString().split('T')[0];
        if (!period.start || period.start > todayStr) return false;
        return periodStatuses[g.id] === null || periodStatuses[g.id] === undefined;
      }).length;
      
      // Only send overdue notification if there are gems without pending alarms
      if (overdueWithoutAlarms > 0) {
        _lastOverdueNotifDate = today;
        await N.scheduleNotificationAsync({
          content: {
            title: 'GemsLogVault — Overdue Gems',
            body: `${overdueWithoutAlarms} gem${overdueWithoutAlarms === 1 ? '' : 's'} need${overdueWithoutAlarms === 1 ? 's' : ''} to be logged today.`,
            badge: count,
            data: { type: 'overdue' },
            priority: N.AndroidNotificationPriority.DEFAULT,
          },
          trigger: Platform.OS === 'android' 
            ? { channelId: 'overdue-reminders' } as any
            : null, // immediate
        });
      }
    }
  } catch {
    // Ignore notification errors in environments without permission
  }
}
