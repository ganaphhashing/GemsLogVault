/**
 * scheduleUtils.ts — Scheduling & Flexible Skip Logic
 * Handles weekday-level and occurrence-level skip configuration for Day/Week frequency gems.
 */

export const WEEKDAY_SHORT_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const OCC_LABELS = ['', '1st', '2nd', '3rd', '4th', '5th'] as const;

/**
 * Returns the nth occurrence (1-indexed) of the weekday within its calendar month.
 * e.g. 3rd Saturday of March 2026 → 3
 */
export function getWeekdayOccurrenceInMonth(dateStr: string): number {
  const d = new Date(dateStr + 'T00:00:00');
  const weekday = d.getDay();
  const year = d.getFullYear();
  const month = d.getMonth();
  const dayNum = d.getDate();
  let occurrence = 0;
  for (let day = 1; day <= dayNum; day++) {
    if (new Date(year, month, day).getDay() === weekday) occurrence++;
  }
  return occurrence;
}

/**
 * Returns true if the given date falls on a "skipped" (non-scheduled) day.
 * Applies only to 'day' and 'week' frequency gems with skip config.
 */
export function isDateSkipped(
  dateStr: string,
  gem: {
    frequency_type?: string | null;
    skip_weekdays?: string | null;
    skip_occurrences?: string | null;
  }
): boolean {
  if (gem.frequency_type !== 'day' && gem.frequency_type !== 'week') return false;

  const skipWeekdays: number[] = JSON.parse(gem.skip_weekdays || '[]');
  const skipOccurrences: Record<string, number[]> = JSON.parse(gem.skip_occurrences || '{}');

  // No skip config → no skip
  if (skipWeekdays.length === 0 && Object.keys(skipOccurrences).length === 0) return false;

  const d = new Date(dateStr + 'T00:00:00');
  const weekday = d.getDay(); // 0=Sun … 6=Sat

  // Daily gems: check if this entire weekday is deactivated
  if (gem.frequency_type === 'day' && skipWeekdays.includes(weekday)) return true;

  // Occurrence-level skip (both 'day' and 'week')
  const occSkips = skipOccurrences[weekday.toString()];
  if (!occSkips || occSkips.length === 0) return false;

  return occSkips.includes(getWeekdayOccurrenceInMonth(dateStr));
}

/**
 * Builds a compact human-readable schedule summary string.
 * e.g. "Skip: All Sun | 2nd/4th Sat"
 */
export function buildScheduleSummary(
  frequencyType: string,
  skipWeekdays: number[],
  skipOccurrences: Record<string, number[]>
): string {
  if (frequencyType !== 'day' && frequencyType !== 'week') return '';
  if (skipWeekdays.length === 0 && Object.keys(skipOccurrences).length === 0) return '';

  const parts: string[] = [];

  if (frequencyType === 'day' && skipWeekdays.length > 0) {
    const names = skipWeekdays.map(d => WEEKDAY_SHORT_EN[d]).join(', ');
    parts.push(`All ${names}`);
  }

  const occEntries = Object.entries(skipOccurrences).filter(([, occs]) => occs.length > 0);
  for (const [wdStr, occs] of occEntries) {
    const wd = parseInt(wdStr, 10);
    const occLabels = [...occs].sort((a, b) => a - b).map(o => OCC_LABELS[o]).join('/');
    parts.push(`${occLabels} ${WEEKDAY_SHORT_EN[wd]}`);
  }

  return parts.length > 0 ? `Skip: ${parts.join(' | ')}` : '';
}

/**
 * Returns the weekday index (0=Sun…6=Sat) of the gem start date.
 */
export function getStartWeekday(startDate: string): number {
  return new Date(startDate + 'T00:00:00').getDay();
}
