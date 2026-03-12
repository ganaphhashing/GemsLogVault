/**
 * overdueNotification.ts — DEPRECATED
 * 
 * The overdue/pending gem counter feature has been removed.
 * This file is kept as a stub to avoid breaking any residual imports.
 * The entire notification system now uses the atomic one-time scheduler
 * in alarmService.ts.
 */

import type { Gem } from './database';

/** @deprecated No-op stub. Overdue counter feature removed. */
export async function updateOverdueBadge(
  _gems: Gem[],
  _periodStatuses: Record<number, 'completed' | 'missed' | null>
): Promise<void> {
  // intentionally empty
}
