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
    if (gem.frequency === 'select_days') {
      const selectedDays = (gem.frequency_details || '')
        .split(',').map(Number).filter(d => !isNaN(d) && d >= 0 && d <= 6);
      if (selectedDays.length === 0) return false;
      // Check if any scheduled weekday has passed since start_date
      for (let i = 1; i <= 14; i++) {
        const d = new Date(today);
        d.setDate(today.getDate() - i);
        if (d < start) return false;
        if (selectedDays.includes(d.getDay())) return true;
      }
      return false;
    }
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

  if (gem.frequency === 'select_days') {
    const selectedDays = (gem.frequency_details || '')
      .split(',').map(Number).filter(d => !isNaN(d) && d >= 0 && d <= 6);
    if (selectedDays.length === 0) return false;
    // Find the most recent past scheduled day (look back up to 14 days)
    for (let i = 1; i <= 14; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      if (selectedDays.includes(d.getDay())) {
        const dayStr = format(d, 'yyyy-MM-dd');
        return !lastLogDate || lastLogDate < dayStr;
      }
    }
    return false;
  }

  // monthly
  const monthStart = startOfMonth(today);
  return lastLogDate < format(monthStart, 'yyyy-MM-dd');
}
