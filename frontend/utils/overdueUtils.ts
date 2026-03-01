import { Gem } from '../services/database';
import { format, startOfWeek, startOfMonth } from 'date-fns';

/**
 * Determines whether a gem is overdue based on its frequency and last log date.
 * - daily: overdue if last log < yesterday (missed 2+ days)
 * - weekly: overdue if last log < start of current week (Monday)
 * - monthly: overdue if last log < start of current month
 */
export function isGemOverdue(gem: Gem, lastLogDate: string | null): boolean {
  if (gem.status !== 'active') return false;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayStr = format(today, 'yyyy-MM-dd');

  // If gem start_date is in the future, it's not yet overdue
  const startDate = gem.start_date || todayStr;
  if (startDate > todayStr) return false;

  if (!lastLogDate) {
    // Never logged — check if a full cycle has passed since start_date
    const start = new Date(startDate);
    const daysSinceStart = Math.floor((today.getTime() - start.getTime()) / 86400000);
    if (gem.frequency === 'daily') return daysSinceStart >= 1;
    if (gem.frequency === 'weekly') return daysSinceStart >= 7;
    return daysSinceStart >= 28; // monthly ~ 4 weeks
  }

  if (gem.frequency === 'daily') {
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    return lastLogDate < format(yesterday, 'yyyy-MM-dd');
  }

  if (gem.frequency === 'weekly') {
    const weekStart = startOfWeek(today, { weekStartsOn: 1 }); // Monday
    return lastLogDate < format(weekStart, 'yyyy-MM-dd');
  }

  // monthly
  const monthStart = startOfMonth(today);
  return lastLogDate < format(monthStart, 'yyyy-MM-dd');
}
