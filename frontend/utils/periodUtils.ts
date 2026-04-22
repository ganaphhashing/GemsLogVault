import { format, startOfWeek, endOfWeek, startOfMonth, endOfMonth, startOfQuarter, endOfQuarter } from 'date-fns';
import i18n from '../i18n/index';
import type { Gem } from '../services/database';
import { isDateSkipped } from './scheduleUtils';

const LOCALE_MAP: Record<string, string> = {
  en: 'en-IN', hi: 'hi-IN', zh: 'zh-CN', es: 'es-ES', ar: 'ar-SA',
  fr: 'fr-FR', bn: 'bn-IN', pt: 'pt-BR', ru: 'ru-RU', de: 'de-DE',
  ja: 'ja-JP', ko: 'ko-KR', te: 'te-IN', ta: 'ta-IN', mr: 'mr-IN',
};
function getIntlLocale(): string { return LOCALE_MAP[i18n.language] || 'en-IN'; }

function fmt(d: Date): string { return format(d, 'yyyy-MM-dd'); }

// ── 12-hour time helpers ──────────────────────────────────────────────────────

export function format12hTime(timeStr?: string): string {
  if (!timeStr) return '';
  const parts = timeStr.split(':');
  const h = parseInt(parts[0] ?? '0', 10);
  const m = parseInt(parts[1] ?? '0', 10);
  try {
    return new Intl.DateTimeFormat(getIntlLocale(), { hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(2000, 0, 1, h, m));
  } catch {
    const period = h >= 12 ? 'PM' : 'AM';
    return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${period}`;
  }
}

/** Locale-aware "Mar 3, 2026, 10:30 PM" — always includes year */
export function formatDateWith12h(dateStr: string, timeStr?: string): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr + 'T00:00:00');
  const locale = getIntlLocale();
  const dateLabel = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', year: 'numeric' }).format(d);
  if (!timeStr) return dateLabel;
  return `${dateLabel}, ${format12hTime(timeStr)}`;
}

/** Format a JS timestamp (ms) locale-aware */
export function formatTimestamp12h(ts: number): string {
  const d = new Date(ts);
  const locale = getIntlLocale();
  const datePart = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', year: 'numeric' }).format(d);
  const timePart = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', hour12: true }).format(d);
  return `${datePart}, ${timePart}`;
}

/**
 * Advances through periods starting from startDate until it finds one whose
 * computed event date is NOT skipped. Works for all frequency types.
 * For daily gems skipping Sat/Sun this typically advances 1-2 days.
 * For weekly/monthly gems it advances whole periods.
 */
function getNextNonSkippedEventMs(
  gem: Gem,
  startDate: Date,
  toMs: (dateStr: string) => number
): number {
  let current = new Date(startDate);
  for (let attempt = 0; attempt < 90; attempt++) {
    const { start: ps, end: pe } = getPeriodBounds(gem, current);
    const eventDateStr = getEventDateInPeriod(gem, ps, pe);
    if (!isDateSkipped(eventDateStr, gem)) return toMs(eventDateStr);
    // Advance to day after period end
    const periodEnd = new Date(pe + 'T00:00:00');
    periodEnd.setDate(periodEnd.getDate() + 1);
    current = periodEnd;
  }
  // Fallback — all periods exhausted (invalid config)
  const { start: ps, end: pe } = getPeriodBounds(gem, startDate);
  return toMs(getEventDateInPeriod(gem, ps, pe));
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

    case 'year': {
      const base = new Date((gem.start_date || fmt(today)) + 'T00:00:00');
      const baseMonth = base.getMonth();
      const baseDay = base.getDate();

      // Returns the anniversary date in a given year, clamping Feb 29 → Feb 28 in non-leap years
      const safeAnniv = (year: number): Date => {
        let d = baseDay;
        if (baseMonth === 1 && baseDay === 29) {
          const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
          if (!leap) d = 28;
        }
        return new Date(year, baseMonth, d);
      };

      let periodYear = today.getFullYear();
      if (today < safeAnniv(periodYear)) periodYear -= 1;

      const pStart = safeAnniv(periodYear);
      const pEndExcl = safeAnniv(periodYear + 1);
      const pEnd = new Date(pEndExcl);
      pEnd.setDate(pEnd.getDate() - 1);
      return { start: fmt(pStart), end: fmt(pEnd) };
    }

    case 'two-years': {
      const base = new Date((gem.start_date || fmt(today)) + 'T00:00:00');
      const baseMonth = base.getMonth();
      const baseDay = base.getDate();
      const baseYear = base.getFullYear();

      const safeAnniv = (year: number): Date => {
        let d = baseDay;
        if (baseMonth === 1 && baseDay === 29) {
          const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
          if (!leap) d = 28;
        }
        return new Date(year, baseMonth, d);
      };

      const yearsDiff = today.getFullYear() - baseYear;
      let offset = Math.floor(yearsDiff / 2) * 2;
      if (today < safeAnniv(baseYear + offset)) offset -= 2;
      const periodStart = Math.max(0, offset);
      const pStart = safeAnniv(baseYear + periodStart);
      const pEndExcl = safeAnniv(baseYear + periodStart + 2);
      const pEnd = new Date(pEndExcl);
      pEnd.setDate(pEnd.getDate() - 1);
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
 * Returns the correct event date string within a given period.
 *
 * - weekly:      same day-of-week as start_date (e.g., always Saturday)
 * - monthly:     same day-of-month as start_date (e.g., always 14th), clamped to month end
 * - quarterly/half-year: same day-of-month in the period's first month
 * - everything else (day/fortnight/year/two-years/custom): period start
 *
 * **Invariant**: The returned date is ALWAYS >= gem.start_date. If the gem's
 * start_date is in the future relative to the requested period (e.g. user
 * picks Start = Apr 25 but today is Apr 22), we return the start_date itself —
 * the "Next Event" for a gem that has not yet started is its own start date.
 */
export function getEventDateInPeriod(gem: Gem, periodStart: string, periodEnd: string): string {
  const base = new Date((gem.start_date || periodStart) + 'T00:00:00');
  const pStart = new Date(periodStart + 'T00:00:00');
  const pEnd = new Date(periodEnd + 'T00:00:00');

  // INVARIANT: event date can never be before the gem's start_date.
  // If the period is entirely BEFORE start_date, the next event is start_date itself.
  if (pEnd < base) return fmt(base);

  // If the start_date itself falls within this period, use it directly
  if (base >= pStart && base <= pEnd) return fmt(base);

  const eff = gem.frequency_type || (gem.frequency === 'daily' ? 'day' : gem.frequency === 'weekly' ? 'week' : 'month');

  switch (eff) {
    case 'week': {
      // Always fire on the same weekday as start_date
      const targetDow = base.getDay(); // 0-6
      const offset = (targetDow - pStart.getDay() + 7) % 7;
      const candidate = new Date(pStart);
      candidate.setDate(pStart.getDate() + offset);
      return candidate <= pEnd ? fmt(candidate) : fmt(pEnd);
    }
    case 'month': {
      // Always fire on the same day-of-month as start_date, clamped to month length
      const maxDom = new Date(pStart.getFullYear(), pStart.getMonth() + 1, 0).getDate();
      const targetDom = Math.min(base.getDate(), maxDom);
      const candidate = new Date(pStart.getFullYear(), pStart.getMonth(), targetDom);
      if (candidate >= pStart && candidate <= pEnd) return fmt(candidate);
      return fmt(pStart);
    }
    case 'quarter':
    case 'half-year': {
      // Fire on the same day-of-month as start_date within the period's first month
      const maxDom = new Date(pStart.getFullYear(), pStart.getMonth() + 1, 0).getDate();
      const targetDom = Math.min(base.getDate(), maxDom);
      const candidate = new Date(pStart.getFullYear(), pStart.getMonth(), targetDom);
      if (candidate >= pStart && candidate <= pEnd) return fmt(candidate);
      return fmt(pStart);
    }
    default:
      // day, fortnight, year, two-years, custom: event is at period start
      return fmt(pStart);
  }
}

/**
 * Returns the event date string for the NEXT period (after the current one).
 * Accounts for weekly day-of-week, monthly day-of-month, etc.
 */
export function getNextEventDate(gem: Gem): string {
  const nextStart = getNextPeriodStart(gem);
  const nextDay = new Date(nextStart + 'T00:00:00');
  const { start: ns, end: ne } = getPeriodBounds(gem, nextDay);
  const raw = getEventDateInPeriod(gem, ns, ne);
  if (isDateSkipped(raw, gem)) {
    const toMs = (d: string) => new Date(d + 'T00:00:00').getTime();
    return fmt(new Date(getNextNonSkippedEventMs(gem, nextDay, toMs)));
  }
  return raw;
}

/**
 * Returns the next STRICTLY FUTURE event timestamp for alarm list display.
 * Unlike getEffectiveEventMs, there is NO 12-hour grace window:
 * the moment the event timestamp passes, this returns the next period's event.
 * Log status has no effect — this is purely time-based.
 */
export function getNextFutureEventMs(gem: Gem, nowMs?: number): number {
  const now = nowMs ?? Date.now();
  const [h, m] = (gem.start_time || '00:00').split(':').map(n => parseInt(n) || 0);

  const toMs = (dateStr: string): number => {
    const d = new Date(dateStr + 'T00:00:00');
    d.setHours(h, m, 0, 0);
    return d.getTime();
  };

  if (!gem.is_frequency_on) {
    return toMs(gem.start_date || fmt(new Date()));
  }

  // Never return a timestamp earlier than start_date.
  const startMs = toMs(gem.start_date || fmt(new Date()));
  if (now < startMs) return startMs;

  const period = getPeriodBounds(gem);
  const rawEventDate = getEventDateInPeriod(gem, period.start, period.end);

  // If the current period's event falls on a skipped day, jump to next non-skipped period
  if (isDateSkipped(rawEventDate, gem)) {
    const periodEnd = new Date(period.end + 'T00:00:00');
    periodEnd.setDate(periodEnd.getDate() + 1);
    return getNextNonSkippedEventMs(gem, periodEnd, toMs);
  }

  const eventMs = toMs(rawEventDate);

  // Strictly: if current event has passed, return next period's event
  if (eventMs <= now) {
    const nextStart = getNextPeriodStart(gem);
    const nextDay = new Date(nextStart + 'T00:00:00');
    return getNextNonSkippedEventMs(gem, nextDay, toMs);
  }

  return eventMs;
}

/**
 * Returns the effective event timestamp (ms) for a gem used for display & sorting.
 *
 * Rules (per user spec):
 *  - done / missed            → next period's event time (immediately)
 *  - pending, within 12h grace → current period's event time (shows "Due: …")
 *  - pending, past 12h grace  → next period's event time (shows "Next: …")
 *
 * For one-time gems (is_frequency_on=0), returns the start_date+start_time as ms
 * regardless of status (no concept of "next period").
 */
export function getEffectiveEventMs(
  gem: Gem,
  periodStatus: 'completed' | 'missed' | null,
  nowMs?: number
): number {
  const now = nowMs ?? Date.now();
  const [h, m] = (gem.start_time || '00:00').split(':').map(n => parseInt(n) || 0);

  const toMs = (dateStr: string): number => {
    const d = new Date(dateStr + 'T00:00:00');
    d.setHours(h, m, 0, 0);
    return d.getTime();
  };

  if (!gem.is_frequency_on) {
    return toMs(gem.start_date || fmt(new Date()));
  }

  // INVARIANT: never return a timestamp earlier than the gem's start timestamp.
  // If start_date is still in the future, the "next event" IS the start itself.
  const startMs = toMs(gem.start_date || fmt(new Date()));
  if (now < startMs) return startMs;

  // Helper: skip-aware next event ms
  const nextEventMs = (): number => {
    const nextStart = getNextPeriodStart(gem);
    const nextDay = new Date(nextStart + 'T00:00:00');
    return getNextNonSkippedEventMs(gem, nextDay, toMs);
  };

  if (periodStatus === 'completed' || periodStatus === 'missed') {
    return nextEventMs();
  }

  const period = getPeriodBounds(gem);
  const rawEventDate = getEventDateInPeriod(gem, period.start, period.end);

  // If current period event is on a skipped day, jump forward to next non-skipped period
  if (isDateSkipped(rawEventDate, gem)) {
    const periodEnd = new Date(period.end + 'T00:00:00');
    periodEnd.setDate(periodEnd.getDate() + 1);
    return getNextNonSkippedEventMs(gem, periodEnd, toMs);
  }

  const eventMs = toMs(rawEventDate);
  return now < eventMs + 12 * 3600000 ? eventMs : nextEventMs();
}

/**
 * Returns the event date for the current period, skipping over omitted days.
 * Drop-in replacement for getEventDateInPeriod when skip logic must be honoured.
 */
export function getSkipAwareDisplayDate(gem: Gem, periodStart: string, periodEnd: string): string {
  const raw = getEventDateInPeriod(gem, periodStart, periodEnd);
  if (!isDateSkipped(raw, gem)) return raw;
  const periodEndDate = new Date(periodEnd + 'T00:00:00');
  periodEndDate.setDate(periodEndDate.getDate() + 1);
  const toMs = (d: string) => new Date(d + 'T00:00:00').getTime();
  return fmt(new Date(getNextNonSkippedEventMs(gem, periodEndDate, toMs)));
}

/**
 * Returns the start and end dates of the NEXT period after the current one.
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
