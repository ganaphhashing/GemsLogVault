/**
 * Overdue Notification Service
 * Manages app badge count and system notifications for overdue gems.
 * This serves as the closest possible equivalent to a Home Screen Widget
 * in Expo managed workflow.
 */
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { Gem } from './database';
import { getPeriodBounds } from '../utils/periodUtils';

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

/** Update the app badge and fire/cancel an overdue notification */
export async function updateOverdueBadge(
  gems: Gem[],
  periodStatuses: Record<number, 'completed' | 'missed' | null>
): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const count = countOverdueGems(gems, periodStatuses);
    // Set the app icon badge count (iOS)
    await Notifications.setBadgeCountAsync(count);
    // Cancel previous overdue notification
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (count > 0) {
      // Show an immediate notification so it appears in the notification shade (Android)
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'GemsLogVault — Overdue Gems',
          body: `${count} gem${count === 1 ? '' : 's'} need${count === 1 ? 's' : ''} to be logged today.`,
          badge: count,
          data: { type: 'overdue' },
        },
        trigger: null, // immediate
      });
    }
  } catch {
    // Ignore notification errors in environments without permission
  }
}
