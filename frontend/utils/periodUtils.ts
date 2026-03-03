import { format, startOfWeek, endOfWeek, startOfMonth, endOfMonth, startOfQuarter, endOfQuarter } from 'date-fns';
import type { Gem } from '../services/database';

function fmt(d: Date): string { return format(d, 'yyyy-MM-dd'); }

// ── 12-hour time helpers ──────────────────────────────────────────────────────

export function format12hTime(timeStr?: string): string {
  if (!timeStr) return '';
  const parts = timeStr.split(':');
  const h = parseInt(parts[0] ?? '0', 10);
  const m = parseInt(parts[1] ?? '0', 10);
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 || 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

/** "Mar 3, 2026, 10:30 PM" — includes year only when different from current year */
export function formatDateWith12h(dateStr: string, timeStr?: string): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr + 'T00:00:00');
  const isThisYear = d.getFullYear() === new Date().getFullYear();
  const opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };
  if (!isThisYear) opts.year = 'numeric';
  const dateLabel = d.toLocaleDateString('en-IN', opts);
  if (!timeStr) return dateLabel;
  return `${dateLabel}, ${format12hTime(timeStr)}`;
}

/** Format a JS timestamp (ms) as "Mar 3, 2026, 10:30 PM" */
export function formatTimestamp12h(ts: number): string {
  const d = new Date(ts);
  const dateLabel = d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' });
  const h = d.getHours();
  const m = d.getMinutes();
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 || 12;
  return `${dateLabel}, ${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

/**
 * Returns the start and end dates of the current frequency period for a gem.
 * For one-time gems (is_frequency_on=0), returns start_date as both bounds.
 * Based on "calendar period" rule (e.g. Mar 1–31 for monthly, Mon–Sun for weekly).
 */
export function getPeriodBounds(gem: Gem, now?: Date): { start: string; end: string } {
  // One-time gems: period is just the start_date
  if (!gem.is_frequency_on) {
    const date = gem.start_date || fmt(now ?? new Date());
    return { start: date, end: date };
  }

  const today = now ?? new Date();
  today.setHours(0, 0, 0, 0);

  const freqType = gem.frequency_type || '';
  const legacyFreq = gem.frequency || 'monthly';

  // Resolve effective frequency
  const eff = freqType || (legacyFreq === 'daily' ? 'day' : legacyFreq === 'weekly' ? 'week' : 'month');

  switch (eff) {
    case 'day':
      return { start: fmt(today), end: fmt(today) };

    case 'week': {
      const start = startOfWeek(today, { weekStartsOn: 1 }); // Monday
      const end = endOfWeek(today, { weekStartsOn: 1 });
      return { start: fmt(start), end: fmt(end) };
    }

    case 'fortnight': {
      const base = new Date((gem.start_date || fmt(today)) + 'T00:00:00');
      const days = Math.floor((today.getTime() - base.getTime()) / 86400000);
      const periodNum = Math.max(0, Math.floor(days / 14));
      const pStart = new Date(base);
      pStart.setDate(base.getDate() + periodNum * 14);
      const pEnd = new Date(pStart);
      pEnd.setDate(pStart.getDate() + 13);
      return { start: fmt(pStart), end: fmt(pEnd) };
    }

    case 'month':
      return { start: fmt(startOfMonth(today)), end: fmt(endOfMonth(today)) };

    case 'quarter':
      return { start: fmt(startOfQuarter(today)), end: fmt(endOfQuarter(today)) };

    case 'half-year': {
      const half = today.getMonth() < 6 ? 0 : 1;
      const hStart = new Date(today.getFullYear(), half * 6, 1);
      const hEnd = new Date(today.getFullYear(), (half + 1) * 6, 0);
      return { start: fmt(hStart), end: fmt(hEnd) };
    }

    case 'year':
      return { start: fmt(new Date(today.getFullYear(), 0, 1)), end: fmt(new Date(today.getFullYear(), 11, 31)) };

    case 'two-years': {
      const base = new Date((gem.start_date || fmt(today)) + 'T00:00:00');
      const days = Math.floor((today.getTime() - base.getTime()) / 86400000);
      const pNum = Math.max(0, Math.floor(days / 730));
      const pStart = new Date(base);
      pStart.setDate(base.getDate() + pNum * 730);
      const pEnd = new Date(pStart);
      pEnd.setDate(pStart.getDate() + 729);
      return { start: fmt(pStart), end: fmt(pEnd) };
    }

    case 'custom': {
      const interval = Math.max(1, gem.custom_interval_days || 14);
      const base = new Date((gem.start_date || fmt(today)) + 'T00:00:00');
      const days = Math.floor((today.getTime() - base.getTime()) / 86400000);
      const pNum = Math.max(0, Math.floor(days / interval));
      const pStart = new Date(base);
      pStart.setDate(base.getDate() + pNum * interval);
      const pEnd = new Date(pStart);
      pEnd.setDate(pStart.getDate() + interval - 1);
      return { start: fmt(pStart), end: fmt(pEnd) };
    }

    default:
      return { start: fmt(startOfMonth(today)), end: fmt(endOfMonth(today)) };
  }
}

/**
 * Returns the start date of the NEXT period after the current one.
 */
export function getNextPeriodStart(gem: Gem): string {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const { end } = getPeriodBounds(gem, today);
  const nextDay = new Date(end + 'T00:00:00');
  nextDay.setDate(nextDay.getDate() + 1);
  return fmt(nextDay);
}

/**
 * Human-readable "Due Since" or "Next Due" label.
 */
export function getDueSinceLabel(periodStart: string): string {
  const d = new Date(periodStart + 'T00:00:00');
  const today = new Date();
  const isThisYear = d.getFullYear() === today.getFullYear();
  const opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };
  if (!isThisYear) Object.assign(opts, { year: 'numeric' });
  return d.toLocaleDateString('en-IN', opts);
}

export function getNextDueLabel(nextPeriodStart: string): string {
  return getDueSinceLabel(nextPeriodStart);
}
