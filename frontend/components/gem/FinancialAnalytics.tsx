import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, TextInput, Modal, useWindowDimensions, Alert } from 'react-native';
import { useTranslation } from 'react-i18next';
import { format, subDays, startOfMonth, endOfMonth, differenceInCalendarDays } from 'date-fns';
import { useThemeColors } from '../../hooks/useThemeColors';
import { getLogsForRange, getLogsForGem, GemLog } from '../../services/database';
import { exportAnalyticsPDF } from '../../services/gemExport';
import SparklineChart from '../charts/SparklineChart';
import MeasurementChart from '../charts/MeasurementChart';

interface Props {
  gemId: number;
  gemName: string;
  gemAmount: number;
  gemFrequency: string;
  gemStartDate?: string;   // gem creation / start date for line initiation
  legacyBalance: number;
  legacyCreditBalance?: number; // Phase 15: FIFO-persisted credit balance
  accent: string;
  // Phase 13 — Universal Measurement
  isFinancial?: number;
  ch1Enabled?: number;
  ch1Label?: string;
  ch1Target?: number;
  ch2Enabled?: number;
  ch2Label?: string;
  ch2Target?: number;
}

type RangeType = 'weekly' | 'monthly' | 'custom' | 'lifetime';

export default function FinancialAnalytics({
  gemId, gemName, gemAmount, gemFrequency, gemStartDate, legacyBalance, legacyCreditBalance = 0, accent,
  isFinancial = 1, ch1Enabled = 0, ch1Label = '', ch1Target = 0,
  ch2Enabled = 0, ch2Label = '', ch2Target = 0,
}: Props) {
  const colors = useThemeColors();
  const { t } = useTranslation();
  const { width: screenW } = useWindowDimensions();
  const chartWidth = screenW - 72; // account for padding

  const [range, setRange] = useState<RangeType>('monthly');
  const [prevRange, setPrevRange] = useState<RangeType>('monthly');
  const [logs, setLogs] = useState<GemLog[]>([]);
  const [customStart, setCustomStart] = useState('');      // YYYY-MM-DD internal
  const [customEnd, setCustomEnd] = useState('');          // YYYY-MM-DD internal
  const [customStartDisp, setCustomStartDisp] = useState(() => format(new Date(), 'dd-MM-yyyy')); // DD-MM-YYYY display
  const [customEndDisp, setCustomEndDisp] = useState(() => format(new Date(), 'dd-MM-yyyy'));     // DD-MM-YYYY display
  const [showCustom, setShowCustom] = useState(false);
  const [sparkData, setSparkData] = useState<{ date: string; amount: number; label: string }[]>([]);
  const [thisMonthTotal, setThisMonthTotal] = useState(0);
  const [lastMonthTotal, setLastMonthTotal] = useState(0);
  // Credit ledger totals (lifetime, loaded once on mount)
  const [totalCreditSum, setTotalCreditSum] = useState(0);
  const [totalCostSum, setTotalCostSum] = useState(0);
  const [totalLoggedDays, setTotalLoggedDays] = useState(0);
  // Phase 15: ALL logs for balance sheet calculation
  const [allLogsForGem, setAllLogsForGem] = useState<GemLog[]>([]);
  // Chart data (range-aware, 90-day cap)
  const [chartData1, setChartData1] = useState<(number | null)[]>([]);
  const [chartData2, setChartData2] = useState<(number | null)[]>([]);
  const [chartWindowStart, setChartWindowStart] = useState('');
  const [chartWindowEnd, setChartWindowEnd] = useState('');

  const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  const nonFinancial = isFinancial === 0;

  // ── DD-MM-YYYY input mask helpers ────────────────────────────────────────
  const applyDateMask = (raw: string): string => {
    // Strip non-digits, limit to 8
    let d = raw.replace(/[^0-9]/g, '').slice(0, 8);
    // Clamp DD to 01–31 (once 2 digits present)
    if (d.length >= 2) {
      const dd = parseInt(d.slice(0, 2));
      if (dd > 31) d = '31' + d.slice(2);
      else if (dd < 1) d = '01' + d.slice(2);
    }
    // Clamp MM to 01–12 (once both MM digits present)
    if (d.length >= 4) {
      const mm = parseInt(d.slice(2, 4));
      if (mm > 12) d = d.slice(0, 2) + '12' + d.slice(4);
      else if (mm < 1) d = d.slice(0, 2) + '01' + d.slice(4);
    }
    // Force year to start with '2' then '20'
    if (d.length >= 5 && d[4] !== '2') d = d.slice(0, 4) + '2' + d.slice(5);
    if (d.length >= 6 && d.slice(4, 6) !== '20') d = d.slice(0, 4) + '20' + d.slice(6);
    // Insert dashes
    if (d.length > 4) return `${d.slice(0, 2)}-${d.slice(2, 4)}-${d.slice(4)}`;
    if (d.length > 2) return `${d.slice(0, 2)}-${d.slice(2)}`;
    return d;
  };
  const ddmmyyyyToISO = (s: string): string => {
    const p = s.split('-');
    return p.length === 3 && p[0].length === 2 && p[1].length === 2 && p[2].length === 4
      ? `${p[2]}-${p[1]}-${p[0]}` : '';
  };
  const isDateComplete = (s: string) => /^\d{2}-\d{2}-\d{4}$/.test(s);
  const isApplyEnabled = isDateComplete(customStartDisp) && isDateComplete(customEndDisp);

  // Load 7-day sparkline + 90-day trend (always, independent of range)
  useEffect(() => {
    const loadCharts = async () => {
      const today = new Date();
      // 7-day sparkline (financial only)
      if (!nonFinancial) {
        const spark7: { date: string; amount: number; label: string }[] = [];
        for (let i = 6; i >= 0; i--) {
          const d = subDays(today, i);
          const dateStr = format(d, 'yyyy-MM-dd');
          const dayLogs = await getLogsForRange(gemId, dateStr, dateStr);
          const total = dayLogs.reduce((s, l) => s + l.amount, 0);
          spark7.push({ date: dateStr, amount: total, label: DAYS[d.getDay()] });
        }
        setSparkData(spark7);
      }
    };
    loadCharts();
  }, [gemId, nonFinancial]);

  // ── Range-aware chart data loader (90-day cap, regressive from today) ─────
  const loadChartData = useCallback(async () => {
    const today = new Date();
    let windowEnd = today;
    let windowStart: Date;

    if (range === 'weekly') {
      windowStart = subDays(today, 6);
    } else if (range === 'monthly') {
      windowStart = startOfMonth(today);
    } else if (range === 'custom') {
      if (!customStart || !customEnd) return;
      const cs = new Date(customStart);
      const ce = new Date(customEnd);
      if (isNaN(cs.getTime()) || isNaN(ce.getTime())) return;
      windowEnd = ce;
      const diff = differenceInCalendarDays(windowEnd, cs);
      windowStart = diff > 89 ? subDays(windowEnd, 89) : cs;
    } else {
      // lifetime — cap at 90 days
      windowStart = subDays(today, 89);
    }

    // Apply gem start date constraint (line starts from gem creation or window start, whichever is later)
    // Guard: only apply if gemStart is before windowEnd (skip constraint for historical ranges)
    if (gemStartDate) {
      const gemStart = new Date(gemStartDate);
      if (!isNaN(gemStart.getTime()) && gemStart > windowStart && gemStart <= windowEnd) {
        windowStart = gemStart;
      }
    }

    // Guard: ensure window is valid (start must not exceed end)
    if (windowStart > windowEnd) {
      setChartData1([]); setChartData2([]);
      setChartWindowStart(''); setChartWindowEnd('');
      return;
    }

    const startStr = format(windowStart, 'yyyy-MM-dd');
    const endStr = format(windowEnd, 'yyyy-MM-dd');

    // One batch query for the whole window
    const allLogs = await getLogsForRange(gemId, startStr, endStr);

    const d1: (number | null)[] = [];
    const d2: (number | null)[] = [];
    const cursor = new Date(windowStart);
    const limit = new Date(windowEnd);

    while (cursor <= limit) {
      const ds = format(cursor, 'yyyy-MM-dd');
      const actuals = allLogs.filter(
        l => l.log_date === ds && (l.log_status === 'completed' || l.log_status === 'done'),
      );
      if (nonFinancial) {
        d1.push(actuals.length === 0 ? null : (actuals[0].val1 > 0 ? actuals[0].val1 : null));
        d2.push(actuals.length === 0 ? null : (actuals[0].val2 > 0 ? actuals[0].val2 : null));
      } else {
        const total = actuals.reduce((s, l) => s + l.amount, 0);
        d1.push(actuals.length === 0 ? null : (total > 0 ? total : null));
      }
      cursor.setDate(cursor.getDate() + 1);
    }

    setChartData1(d1);
    setChartData2(nonFinancial ? d2 : []);
    setChartWindowStart(startStr);
    setChartWindowEnd(endStr);
  }, [gemId, range, customStart, customEnd, nonFinancial, gemStartDate]);

  useEffect(() => { loadChartData(); }, [loadChartData]);

  const loadLogs = useCallback(async () => {
    const today = new Date();
    let start: Date, end: Date;
    if (range === 'weekly') {
      // Last 7 days (rolling) — regressive anchor to today
      end = today;
      start = subDays(today, 6);
    } else if (range === 'monthly') {
      // Month-to-date — regressive anchor, don't count future days
      start = startOfMonth(today);
      end = today;
    } else if (range === 'lifetime') {
      // All logs for gem — getLogsForGem, filter system
      const allLogs = (await getLogsForGem(gemId)).filter(l => l.log_status !== 'system');
      setLogs(allLogs);
      return;
    } else {
      if (!customStart || !customEnd) return;
      start = new Date(customStart);
      end = new Date(customEnd);
      // Guard against invalid date input (partial typing)
      if (isNaN(start.getTime()) || isNaN(end.getTime())) return;
      // Clamp end to today
      if (end > today) end = today;
      // Clamp start to gemStartDate
      if (gemStartDate) {
        const gsd = new Date(gemStartDate);
        if (!isNaN(gsd.getTime()) && start < gsd) start = gsd;
      }
    }
    const data = await getLogsForRange(gemId, format(start, 'yyyy-MM-dd'), format(end, 'yyyy-MM-dd'));
    setLogs(data.filter(l => l.log_status !== 'system'));
  }, [gemId, range, customStart, customEnd]);

  useEffect(() => { loadLogs(); }, [loadLogs]);

  // Monthly comparison loader
  useEffect(() => {
    const loadComparison = async () => {
      const today = new Date();
      const thisStart = format(startOfMonth(today), 'yyyy-MM-dd');
      const thisEnd = format(endOfMonth(today), 'yyyy-MM-dd');
      const thisLogs = await getLogsForRange(gemId, thisStart, thisEnd);
      const thisTotal = thisLogs.reduce((s, l) => s + l.amount, 0);

      const lastMonthDate = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const lastStart = format(startOfMonth(lastMonthDate), 'yyyy-MM-dd');
      const lastEnd = format(endOfMonth(lastMonthDate), 'yyyy-MM-dd');
      const lastLogs = await getLogsForRange(gemId, lastStart, lastEnd);
      const lastTotal = lastLogs.reduce((s, l) => s + l.amount, 0);

      setThisMonthTotal(thisTotal);
      setLastMonthTotal(lastTotal);
    };
    loadComparison();
  }, [gemId]);

  // Load lifetime credit + cost totals (once on mount, for Balance Sheet)
  useEffect(() => {
    getLogsForGem(gemId).then(all => {
      setAllLogsForGem(all); // Phase 15: store all logs for balance sheet
      const creditLogs = all.filter(l => (l.log_type ?? 'status') === 'credit');
      const statusLogs = all.filter(l => (l.log_type ?? 'status') !== 'credit' && (l.log_status === 'completed' || l.log_status === 'done'));
      setTotalCreditSum(creditLogs.reduce((s, l) => s + (l.credit_amount ?? 0), 0));
      setTotalCostSum(statusLogs.reduce((s, l) => s + l.amount, 0));
      setTotalLoggedDays(new Set(statusLogs.map(l => l.log_date)).size);
    });
  }, [gemId]);

  const [yoyToggle, setYoyToggle] = useState(false);
  const [yoyThis, setYoyThis] = useState({ total: 0, completed: 0, missed: 0 });
  const [yoyLast, setYoyLast] = useState({ total: 0, completed: 0, missed: 0 });

  // YoY loader: current month vs same month last year
  useEffect(() => {
    const loadYoY = async () => {
      const today = new Date();
      const month = today.getMonth();
      const year = today.getFullYear();

      const loadMonthStats = async (yr: number) => {
        const mStart = format(new Date(yr, month, 1), 'yyyy-MM-dd');
        const mEnd = format(endOfMonth(new Date(yr, month, 1)), 'yyyy-MM-dd');
        const mLogs = await getLogsForRange(gemId, mStart, mEnd);
        return {
          total: mLogs.reduce((s, l) => s + l.amount, 0),
          completed: mLogs.filter((l: any) => (l.log_status ?? 'completed') === 'completed').length,
          missed: mLogs.filter((l: any) => (l.log_status ?? '') === 'missed').length,
        };
      };

      const [thisData, lastData] = await Promise.all([loadMonthStats(year), loadMonthStats(year - 1)]);
      setYoyThis(thisData);
      setYoyLast(lastData);
    };
    loadYoY();
  }, [gemId]);
  const total = logs.reduce((s, l) => s + l.amount, 0);
  const logCount = logs.length;
  const avg = logCount > 0 ? total / logCount : 0;

  // ── Windowed Statistics (reactive to range toggle) ────────────────────────
  const rangeStats = (() => {
    const today = new Date();
    const todayStr = format(today, 'yyyy-MM-dd');

    // Derive effective date range based on selected tab
    let startStr = todayStr, endStr = todayStr, daysInRange = 1;
    if (range === 'weekly') {
      startStr = format(subDays(today, 6), 'yyyy-MM-dd');
      endStr = todayStr;
      daysInRange = 7;
    } else if (range === 'monthly') {
      startStr = format(startOfMonth(today), 'yyyy-MM-dd');
      endStr = todayStr;
      daysInRange = differenceInCalendarDays(today, startOfMonth(today)) + 1;
    } else if (range === 'custom' && customStart && customEnd) {
      const s = new Date(customStart), e = new Date(customEnd);
      if (!isNaN(s.getTime()) && !isNaN(e.getTime())) {
        let effStart = customStart;
        let effEnd = customEnd;
        // Clamp end to today
        if (effEnd > todayStr) effEnd = todayStr;
        // Clamp start to gemStartDate
        if (gemStartDate && effStart < gemStartDate) effStart = gemStartDate;
        startStr = effStart; endStr = effEnd;
        daysInRange = Math.max(1, differenceInCalendarDays(new Date(effEnd), new Date(effStart)) + 1);
      }
    } else if (range === 'lifetime') {
      const userDates = logs.map(l => l.log_date).sort();
      startStr = userDates[0] ?? todayStr;
      endStr = todayStr;
      daysInRange = differenceInCalendarDays(new Date(endStr), new Date(startStr)) + 1;
    }

    const userLogs = logs.filter(l => l.log_status !== 'system');
    const completedLogs = userLogs.filter(l => l.log_status === 'completed' || l.log_status === 'done');
    const missedLogs = userLogs.filter(l => l.log_status === 'missed');
    const loggedDays = new Set(completedLogs.map(l => l.log_date)).size;
    const missedDays = new Set(missedLogs.map(l => l.log_date)).size;
    const notLogged = Math.max(0, daysInRange - loggedDays - missedDays);

    // Median helper
    const calcMedian = (arr: number[]) => {
      if (!arr.length) return 0;
      const s = [...arr].sort((a, b) => a - b);
      return s.length % 2 === 0 ? (s[s.length / 2 - 1] + s[s.length / 2]) / 2 : s[Math.floor(s.length / 2)];
    };

    // Financial stats (amount > 0 only)
    const amounts = completedLogs.map(l => l.amount).filter(a => a > 0);
    const cumulative = amounts.reduce((s, a) => s + a, 0);
    const finAvg = amounts.length ? cumulative / amounts.length : 0;
    const finMax = amounts.length ? Math.max(...amounts) : 0;
    const finMin = amounts.length ? Math.min(...amounts) : 0;
    const finMedian = calcMedian(amounts);

    // Non-financial ch1
    const ch1Vals = completedLogs.map(l => (l as any).val1 ?? 0).filter((v: number) => v > 0);
    const ch1Avg = ch1Vals.length ? ch1Vals.reduce((s: number, v: number) => s + v, 0) / ch1Vals.length : 0;
    const ch1Max = ch1Vals.length ? Math.max(...ch1Vals) : 0;
    const ch1Min = ch1Vals.length ? Math.min(...ch1Vals) : 0;
    const ch1Median = calcMedian(ch1Vals);

    // Non-financial ch2
    const ch2Vals = completedLogs.map(l => (l as any).val2 ?? 0).filter((v: number) => v > 0);
    const ch2Avg = ch2Vals.length ? ch2Vals.reduce((s: number, v: number) => s + v, 0) / ch2Vals.length : 0;
    const ch2Max = ch2Vals.length ? Math.max(...ch2Vals) : 0;
    const ch2Min = ch2Vals.length ? Math.min(...ch2Vals) : 0;
    const ch2Median = calcMedian(ch2Vals);

    return {
      startStr, endStr, daysInRange,
      logged: loggedDays, missed: missedDays, notLogged,
      cumulative, finAvg, finMax, finMin, finMedian,
      ch1Vals: ch1Vals.length, ch1Avg, ch1Max, ch1Min, ch1Median,
      ch2Vals: ch2Vals.length, ch2Avg, ch2Max, ch2Min, ch2Median,
      // Credit ledger (period-only, for internal use)
      periodCredits: 0, // now calculated in balanceSheet
    };
  })();

  // ── Phase 15: Balance Sheet calculation (FIFO-persistent) ─────────────────
  const balanceSheet = (() => {
    const windowStart = rangeStats.startStr;
    const windowEnd = rangeStats.endStr;
    const creditLogs = allLogsForGem.filter(l => (l.log_type ?? 'status') === 'credit');
    const statusLogs = allLogsForGem.filter(l => (l.log_type ?? 'status') !== 'credit' && l.log_status !== 'system' && (l.log_status === 'completed' || l.log_status === 'done'));
    // Carried Forward = FIFO-persisted balance + sum of all rows BEFORE window start
    const cfCredits = legacyCreditBalance + creditLogs.filter(l => l.log_date < windowStart).reduce((s, l) => s + (l.credit_amount ?? 0), 0);
    const cfOutstanding = legacyBalance + statusLogs.filter(l => l.log_date < windowStart).reduce((s, l) => s + l.amount, 0);
    // Period = rows within window
    const periodCredits = creditLogs.filter(l => l.log_date >= windowStart && l.log_date <= windowEnd).reduce((s, l) => s + (l.credit_amount ?? 0), 0);
    const periodOutstanding = statusLogs.filter(l => l.log_date >= windowStart && l.log_date <= windowEnd).reduce((s, l) => s + l.amount, 0);
    // Total
    const totalCredits = cfCredits + periodCredits;
    const totalOutstanding = cfOutstanding + periodOutstanding;
    // Net = Credits - Outstanding (positive = surplus, negative = still owed)
    const netBalance = totalCredits - totalOutstanding;
    return { cfCredits, cfOutstanding, periodCredits, periodOutstanding, totalCredits, totalOutstanding, netBalance };
  })();

  const handleExportPDF = async () => {
    const today = new Date();
    let rangeStart = '';
    let rangeEnd = format(today, 'yyyy-MM-dd');
    let rangeLabel = t('fa.lifetime');

    if (range === 'weekly') {
      rangeStart = format(subDays(today, 6), 'yyyy-MM-dd');
      rangeEnd = format(today, 'yyyy-MM-dd');
      rangeLabel = t('fa.weekly');
    } else if (range === 'monthly') {
      rangeStart = format(startOfMonth(today), 'yyyy-MM-dd');
      rangeEnd = format(today, 'yyyy-MM-dd');
      rangeLabel = t('fa.monthly');
    } else if (range === 'custom' && customStart && customEnd) {
      rangeStart = customStart;
      rangeEnd = customEnd;
      rangeLabel = t('fa.custom');
    }

    const result = await exportAnalyticsPDF(gemId, rangeLabel, rangeStart, rangeEnd);
    if (!result.success) {
      Alert.alert(t('rp.export_failed'), result.message);
    }
  };

  return (
    <View style={styles.container} testID="financial-analytics">
      {/* 7-Day Sparkline — Financial only */}
      {!nonFinancial && (
      <View style={[styles.chartCard, { backgroundColor: colors.bg.card, borderColor: colors.border.subtle }]}>
        <Text style={[styles.chartLabel, { color: colors.text.primary, fontWeight: '800' }]}>{t('fa.last7')}</Text>
        <SparklineChart data={sparkData} accent={accent} width={chartWidth} />
        <Text style={[styles.chartSub, { color: colors.text.secondary, fontWeight: '600' }]}>
          {t('fa.total')}: ₹{sparkData.reduce((s, d) => s + d.amount, 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
        </Text>
      </View>
      )}

      {/* Monthly Comparison Widget — Financial only */}
      {!nonFinancial && (
      <View style={[styles.comparisonCard, { backgroundColor: colors.bg.card, borderColor: colors.border.subtle }]}>
        <Text style={[styles.chartLabel, { color: colors.text.primary, fontWeight: '800' }]}>{t('fa.month_vs')}</Text>
        <View style={styles.comparisonRow}>
          <View style={styles.comparisonStat}>
            <Text style={[styles.comparisonValue, { color: accent }]}>
              ₹{thisMonthTotal.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
            </Text>
            <Text style={[styles.comparisonLabel, { color: colors.text.primary, fontWeight: '600' }]}>{t('fa.this_month')}</Text>
          </View>
          <View style={styles.comparisonMiddle}>
            {lastMonthTotal === 0 ? (
              <Text style={[styles.arrowNeutral, { color: colors.text.tertiary }]}>—</Text>
            ) : thisMonthTotal < lastMonthTotal ? (
              <>
                <Text style={[styles.arrowIcon, { color: '#10B981' }]}>↓</Text>
                <Text style={[styles.pctText, { color: '#10B981' }]}>
                  {Math.round(((lastMonthTotal - thisMonthTotal) / lastMonthTotal) * 100)}%
                </Text>
              </>
            ) : thisMonthTotal > lastMonthTotal ? (
              <>
                <Text style={[styles.arrowIcon, { color: '#EF4444' }]}>↑</Text>
                <Text style={[styles.pctText, { color: '#EF4444' }]}>
                  {Math.round(((thisMonthTotal - lastMonthTotal) / lastMonthTotal) * 100)}%
                </Text>
              </>
            ) : (
              <Text style={[styles.arrowNeutral, { color: colors.text.tertiary }]}>→</Text>
            )}
          </View>
          <View style={[styles.comparisonStat, { alignItems: 'flex-end' }]}>
            <Text style={[styles.comparisonValue, { color: colors.text.primary }]}>
              ₹{lastMonthTotal.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
            </Text>
            <Text style={[styles.comparisonLabel, { color: colors.text.primary, fontWeight: '600' }]}>{t('fa.last_month')}</Text>
          </View>
        </View>
      </View>
      )}

      {/* Year-over-Year Comparison — Financial only */}
      {!nonFinancial && (
      <View style={[styles.comparisonCard, { backgroundColor: colors.bg.card, borderWidth: 1, borderColor: accent + '40' }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={[styles.chartLabel, { color: colors.text.primary, fontWeight: '800' }]}>{t('fa.yoy')}</Text>
          <TouchableOpacity
            testID="yoy-toggle-btn"
            style={[styles.yoyToggle, { backgroundColor: yoyToggle ? accent : 'rgba(255,255,255,0.1)' }]}
            onPress={() => setYoyToggle(v => !v)}
          >
            <Text style={[styles.yoyToggleText, { color: yoyToggle ? '#fff' : accent }]}>
              {t('fa.yoy_view', { year: yoyToggle ? `${new Date().getFullYear() - 1}` : `${new Date().getFullYear()}` })}
            </Text>
          </TouchableOpacity>
        </View>
        <Text style={[styles.yoySubtitle, { color: colors.text.secondary }]}>
          {new Date().toLocaleString('en-IN', { month: 'long' })} {new Date().getFullYear()} vs{' '}
          {new Date().toLocaleString('en-IN', { month: 'long' })} {new Date().getFullYear() - 1}
        </Text>
        {(() => {
          const hasLastYearData = yoyLast.total > 0 || yoyLast.completed > 0 || yoyLast.missed > 0;
          return [
            {
              label: t('fa.total_spent'),
              thisVal: `₹${yoyThis.total.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`,
              lastVal: hasLastYearData ? `₹${yoyLast.total.toLocaleString('en-IN', { maximumFractionDigits: 0 })}` : 'N/A',
              diff: hasLastYearData && yoyLast.total > 0 ? ((yoyThis.total - yoyLast.total) / yoyLast.total * 100) : null,
            },
            {
              label: t('fa.completed'),
              thisVal: `${yoyThis.completed}`,
              lastVal: hasLastYearData ? `${yoyLast.completed}` : 'N/A',
              diff: hasLastYearData && yoyLast.completed > 0 ? ((yoyThis.completed - yoyLast.completed) / yoyLast.completed * 100) : null,
            },
            {
              label: t('fa.missed'),
              thisVal: `${yoyThis.missed}`,
              lastVal: hasLastYearData ? `${yoyLast.missed}` : 'N/A',
              diff: null,
            },
          ];
        })().map(row => (
          <View key={row.label} style={[styles.yoyRow, { borderBottomColor: colors.border.subtle }]}>
            <Text style={[styles.yoyLabel, { color: colors.text.primary, fontWeight: '600' }]}>{row.label}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={[styles.yoyValue, { color: accent }]}>{yoyToggle ? row.lastVal : row.thisVal}</Text>
              {row.diff !== null && (
                <Text style={[styles.yoyDiff, { color: row.diff >= 0 ? '#EF4444' : '#10B981' }]}>
                  {row.diff >= 0 ? '↑' : '↓'} {Math.abs(Math.round(row.diff))}%
                </Text>
              )}
            </View>
          </View>
        ))}
      </View>
      )}

      {/* ── Measurement Trend Container ─────────────────────────────────── */}
      {/* Fixed-height card above range tabs — structural anchor for analytics */}
      <View style={[styles.trendCard, { backgroundColor: colors.bg.card, borderColor: colors.border.subtle }]}>
        {/* Title row with legend */}
        <View style={styles.trendHeader}>
          <Text style={[styles.chartLabel, { color: colors.text.primary, fontWeight: '800', flex: 1 }]}>
            {t('fa.trend_measure_90')}
          </Text>
          {/* Channel legends */}
          {nonFinancial && ch1Enabled !== 0 && (
            <View style={styles.legendItem}>
              <View style={[styles.legendDash, { backgroundColor: accent }]} />
              <Text style={[styles.legendText, { color: colors.text.tertiary }]} numberOfLines={1}>
                {ch1Label || t('oi.channel_1')}
              </Text>
            </View>
          )}
          {nonFinancial && ch2Enabled !== 0 && (
            <View style={styles.legendItem}>
              <View style={[styles.legendDash, { backgroundColor: '#0891b2' }]} />
              <Text style={[styles.legendText, { color: colors.text.tertiary }]} numberOfLines={1}>
                {ch2Label || t('oi.channel_2')}
              </Text>
            </View>
          )}
          {!nonFinancial && gemAmount > 0 && (
            <View style={styles.legendItem}>
              <View style={[styles.legendDashDotted, { borderColor: `${accent}88` }]} />
              <Text style={[styles.legendText, { color: colors.text.tertiary }]}>{t('fa.baseline')}</Text>
            </View>
          )}
        </View>

        {/* Chart */}
        <MeasurementChart
          data={chartData1}
          data2={nonFinancial && ch2Enabled !== 0 ? chartData2 : undefined}
          accent={accent}
          accent2="#0891b2"
          width={chartWidth}
          baselineValue={nonFinancial ? (ch1Enabled !== 0 ? ch1Target : 0) : gemAmount}
          baselineValue2={nonFinancial && ch2Enabled !== 0 ? ch2Target : 0}
        />

        {/* X-axis date labels */}
        {chartWindowStart !== '' && (
          <View style={styles.xAxisRow}>
            <Text style={[styles.xAxisLabel, { color: colors.text.tertiary }]}>
              {chartWindowStart.split('-').reverse().join('/')}
            </Text>
            <Text style={[styles.xAxisLabel, { color: colors.text.tertiary }]}>
              {chartWindowEnd.split('-').reverse().join('/')}
            </Text>
          </View>
        )}

        {/* Summary line */}
        <Text style={[styles.chartSub, { color: colors.text.secondary, fontWeight: '600' }]}>
          {chartData1.filter(v => v != null).length} {t('fa.readings_recorded')}
          {nonFinancial && ch1Target > 0 ? ` · ${t('oi.target_label')}: ${ch1Target}` : ''}
          {nonFinancial && ch2Target > 0 ? ` · ${ch2Label || t('oi.channel_2')} ${t('oi.target_label')}: ${ch2Target}` : ''}
          {!nonFinancial && gemAmount > 0 ? ` · ${t('oi.target_label')} ₹${gemAmount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}` : ''}
        </Text>
      </View>

      {/* Range Tabs */}
      <View style={styles.tabRow}>
        {(['weekly', 'monthly', 'lifetime', 'custom'] as RangeType[]).map(r => (
          <TouchableOpacity
            key={r} testID={`range-${r}`}
            style={[styles.tab, { backgroundColor: range === r ? accent : colors.bg.card }]}
            onPress={() => {
              if (r === 'custom') {
                setPrevRange(range); // remember so Cancel can return here
                // Pre-populate display inputs from existing ISO dates, or default to today
                const todayISO = format(new Date(), 'yyyy-MM-dd');
                const [ty, tm, td] = todayISO.split('-');
                const todayDisp = `${td}-${tm}-${ty}`;
                if (customStart) {
                  const [y, m, d] = customStart.split('-');
                  setCustomStartDisp(`${d}-${m}-${y}`);
                } else {
                  setCustomStartDisp(todayDisp);
                }
                if (customEnd) {
                  const [y, m, d] = customEnd.split('-');
                  setCustomEndDisp(`${d}-${m}-${y}`);
                } else {
                  setCustomEndDisp(todayDisp);
                }
                setShowCustom(true);
              }
              setRange(r);
            }}
          >
            <Text style={[styles.tabText, { color: range === r ? '#000' : colors.text.primary, fontWeight: range === r ? '700' : '600' }]}>
              {t(`fa.${r}`)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* ── Windowed Statistics Table ──────────────────────────────── */}
      <View style={[styles.tableCard, { backgroundColor: colors.bg.card, borderColor: colors.border.subtle }]}>
        {/* Report Range Header */}
        <View style={[styles.tableRangeHeader, { borderBottomColor: colors.border.subtle }]}>
          <Text style={[styles.tableRangeLabel, { color: colors.text.secondary }]}>
            {t('fa.label_report_range')}
          </Text>
          <Text style={[styles.tableRangeValue, { color: accent }]}>
            {rangeStats.startStr.split('-').reverse().join('-')} → {rangeStats.endStr.split('-').reverse().join('-')}
          </Text>
        </View>

        {/* Table rows helper */}
        {[
          { label: t('fa.tbl_days_in_range'), value: String(rangeStats.daysInRange), sub: false },
          { label: t('fa.tbl_logged'), value: String(rangeStats.logged), sub: false },
          { label: t('fa.tbl_missed'), value: String(rangeStats.missed), sub: false },
          { label: t('fa.tbl_not_logged'), value: String(rangeStats.notLogged), sub: false },
          ...(nonFinancial ? [] : [
            { label: t('fa.tbl_cumulative'), value: `₹${rangeStats.cumulative.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`, sub: true },
            { label: t('fa.tbl_average'), value: rangeStats.finAvg > 0 ? `₹${rangeStats.finAvg.toFixed(2)}` : '—', sub: true },
            { label: t('fa.tbl_max'), value: rangeStats.finMax > 0 ? `₹${rangeStats.finMax.toFixed(2)}` : '—', sub: true },
            { label: t('fa.tbl_min'), value: rangeStats.finMin > 0 ? `₹${rangeStats.finMin.toFixed(2)}` : '—', sub: true },
            { label: t('fa.tbl_median'), value: rangeStats.finMedian > 0 ? `₹${rangeStats.finMedian.toFixed(2)}` : '—', sub: true },
          ]),
          ...(nonFinancial && ch1Enabled !== 0 ? [
            { label: `── ${ch1Label || t('oi.channel_1')}`, value: '', sub: true, header: true },
            { label: t('fa.tbl_average'), value: rangeStats.ch1Avg > 0 ? rangeStats.ch1Avg.toFixed(2) : '—', sub: true },
            { label: t('fa.tbl_max'), value: rangeStats.ch1Max > 0 ? String(rangeStats.ch1Max) : '—', sub: true },
            { label: t('fa.tbl_min'), value: rangeStats.ch1Min > 0 ? String(rangeStats.ch1Min) : '—', sub: true },
            { label: t('fa.tbl_median'), value: rangeStats.ch1Median > 0 ? rangeStats.ch1Median.toFixed(2) : '—', sub: true },
          ] : []),
          ...(nonFinancial && ch2Enabled !== 0 ? [
            { label: `── ${ch2Label || t('oi.channel_2')}`, value: '', sub: true, header: true },
            { label: t('fa.tbl_average'), value: rangeStats.ch2Avg > 0 ? rangeStats.ch2Avg.toFixed(2) : '—', sub: true },
            { label: t('fa.tbl_max'), value: rangeStats.ch2Max > 0 ? String(rangeStats.ch2Max) : '—', sub: true },
            { label: t('fa.tbl_min'), value: rangeStats.ch2Min > 0 ? String(rangeStats.ch2Min) : '—', sub: true },
            { label: t('fa.tbl_median'), value: rangeStats.ch2Median > 0 ? rangeStats.ch2Median.toFixed(2) : '—', sub: true },
          ] : []),
        ].map((row, i) => (
          <View key={i} style={[styles.tableRow, { borderBottomColor: colors.border.subtle }, (row as any).header && { marginTop: 6 }]}>
            <Text style={[styles.tableRowLabel, { color: (row as any).header ? accent : (row.sub ? colors.text.secondary : colors.text.primary) }]} numberOfLines={1}>
              {row.label}
            </Text>
            {!(row as any).header && (
              <Text style={[styles.tableRowValue, { color: row.sub ? accent : colors.text.primary }]}>
                {row.value}
              </Text>
            )}
          </View>
        ))}
      </View>

      {legacyBalance > 0 && (
        <View style={[styles.legacyRow, { backgroundColor: colors.bg.card, borderColor: colors.border.subtle }]}>
          <Text style={[styles.legacyLabel, { color: colors.text.primary, fontWeight: '600' }]}>{t('fa.legacy')}</Text>
          <Text style={[styles.legacyValue, { color: accent }]}>
            ₹{legacyBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </Text>
        </View>
      )}

      {/* ── Balance Sheet Audit Engine ──────────────────────────────────── */}
      <View testID="balance-sheet-section" style={[styles.tableCard, { backgroundColor: colors.bg.card, borderColor: '#0891b2' }]}>
        <View style={[styles.tableRangeHeader, { borderBottomColor: '#0891b220' }]}>
          <Text style={[styles.tableRangeLabel, { color: '#0891b2', fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6 }]}>
            {t('fa.label_balance_sheet')}
          </Text>
        </View>
        {/* Column headers */}
        <View style={[styles.tableRow, { borderBottomColor: '#0891b235' }]}>
          <Text style={[styles.tableRowLabel, { color: colors.text.tertiary, fontSize: 11 }]}>{' '}</Text>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            <Text style={{ color: '#0891b2', fontSize: 11, fontWeight: '700', width: 82, textAlign: 'right' }}>{t('fa.label_credits')}</Text>
            <Text style={{ color: colors.text.secondary, fontSize: 11, fontWeight: '700', width: 82, textAlign: 'right' }}>{t('fa.label_outstanding')}</Text>
          </View>
        </View>
        {/* Carried Forward row */}
        <View style={[styles.tableRow, { borderBottomColor: '#0891b215' }]}>
          <Text style={[styles.tableRowLabel, { color: colors.text.secondary }]}>{t('fa.label_carried_forward')}</Text>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            <Text style={{ color: '#0891b2', fontSize: 13, fontWeight: '600', width: 82, textAlign: 'right' }}>
              {nonFinancial ? balanceSheet.cfCredits.toFixed(2) : `₹${Math.abs(balanceSheet.cfCredits).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`}
            </Text>
            <Text style={{ color: colors.text.primary, fontSize: 13, fontWeight: '600', width: 82, textAlign: 'right' }}>
              {nonFinancial ? balanceSheet.cfOutstanding.toFixed(2) : `₹${Math.abs(balanceSheet.cfOutstanding).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`}
            </Text>
          </View>
        </View>
        {/* Period row */}
        <View style={[styles.tableRow, { borderBottomColor: '#0891b215' }]}>
          <Text style={[styles.tableRowLabel, { color: colors.text.secondary }]}>{t('fa.label_period')}</Text>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            <Text style={{ color: '#0891b2', fontSize: 13, fontWeight: '600', width: 82, textAlign: 'right' }}>
              {balanceSheet.periodCredits >= 0 ? '+' : ''}{nonFinancial ? balanceSheet.periodCredits.toFixed(2) : `₹${Math.abs(balanceSheet.periodCredits).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`}
            </Text>
            <Text style={{ color: colors.text.primary, fontSize: 13, fontWeight: '600', width: 82, textAlign: 'right' }}>
              {balanceSheet.periodOutstanding >= 0 ? '+' : ''}{nonFinancial ? balanceSheet.periodOutstanding.toFixed(2) : `₹${Math.abs(balanceSheet.periodOutstanding).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`}
            </Text>
          </View>
        </View>
        {/* Total row */}
        <View style={[styles.tableRow, { borderBottomColor: '#0891b235' }]}>
          <Text style={[styles.tableRowLabel, { color: colors.text.primary, fontWeight: '700' }]}>{t('fa.total')}</Text>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            <Text style={{ color: '#0891b2', fontSize: 14, fontWeight: '800', width: 82, textAlign: 'right' }}>
              {nonFinancial ? balanceSheet.totalCredits.toFixed(2) : `₹${Math.abs(balanceSheet.totalCredits).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`}
            </Text>
            <Text style={{ color: colors.text.primary, fontSize: 14, fontWeight: '800', width: 82, textAlign: 'right' }}>
              {nonFinancial ? balanceSheet.totalOutstanding.toFixed(2) : `₹${Math.abs(balanceSheet.totalOutstanding).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`}
            </Text>
          </View>
        </View>
        {/* Net Totals — the bottom line */}
        <View style={[styles.tableRow, { borderBottomColor: 'transparent', backgroundColor: (balanceSheet.netBalance >= 0 ? '#22C55E' : '#EF4444') + '10', borderRadius: 8, paddingVertical: 8, marginTop: 4 }]}>
          <Text style={[styles.tableRowLabel, { color: balanceSheet.netBalance >= 0 ? '#22C55E' : '#EF4444', fontWeight: '800', fontSize: 13 }]}>
            {t('fa.label_net_total')}
          </Text>
          <Text style={{ color: balanceSheet.netBalance >= 0 ? '#22C55E' : '#EF4444', fontSize: 15, fontWeight: '900', textAlign: 'right' }}>
            {balanceSheet.netBalance >= 0 ? '+' : ''}{nonFinancial ? balanceSheet.netBalance.toFixed(2) : `₹${balanceSheet.netBalance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          </Text>
        </View>
      </View>

      <View style={styles.buttonRow}>
        <TouchableOpacity testID="export-analytics-pdf-btn" style={[styles.exportBtn, { backgroundColor: accent, flex: 1 }]} onPress={handleExportPDF}>
          <Text style={styles.exportBtnText}>{t('fa.export_pdf')}</Text>
        </TouchableOpacity>
      </View>

      <Modal visible={showCustom} transparent animationType="slide"
        onRequestClose={() => { setShowCustom(false); setRange(prevRange); }}
      >
        <View style={styles.modalBg}>
          <View style={[styles.modalBox, { backgroundColor: colors.bg.tertiary }]}>
            <Text style={[styles.modalTitle, { color: colors.text.primary }]}>{t('fa.label_custom_range')}</Text>
            <TextInput
              testID="custom-start-input"
              style={[styles.modalInput, { backgroundColor: colors.bg.card, borderColor: isDateComplete(customStartDisp) ? accent : colors.border.base, color: colors.text.primary }]}
              placeholder="DD-MM-YYYY"
              placeholderTextColor={colors.text.tertiary}
              keyboardType="number-pad"
              maxLength={10}
              value={customStartDisp}
              onChangeText={raw => setCustomStartDisp(applyDateMask(raw))}
            />
            <TextInput
              testID="custom-end-input"
              style={[styles.modalInput, { backgroundColor: colors.bg.card, borderColor: isDateComplete(customEndDisp) ? accent : colors.border.base, color: colors.text.primary }]}
              placeholder="DD-MM-YYYY"
              placeholderTextColor={colors.text.tertiary}
              keyboardType="number-pad"
              maxLength={10}
              value={customEndDisp}
              onChangeText={raw => setCustomEndDisp(applyDateMask(raw))}
            />
            <TouchableOpacity
              testID="apply-custom-range"
              style={[styles.applyBtn, { backgroundColor: isApplyEnabled ? accent : colors.border.base, opacity: isApplyEnabled ? 1 : 0.5 }]}
              disabled={!isApplyEnabled}
              onPress={() => {
                let isoStart = ddmmyyyyToISO(customStartDisp);
                let isoEnd = ddmmyyyyToISO(customEndDisp);
                if (isoStart && isoEnd) {
                  let dispStart = customStartDisp;
                  let dispEnd = customEndDisp;
                  // 1. Auto-swap if start > end
                  if (isoStart > isoEnd) {
                    [isoStart, isoEnd] = [isoEnd, isoStart];
                    [dispStart, dispEnd] = [dispEnd, dispStart];
                  }
                  // 2. Clamp end to today
                  const todayISO = format(new Date(), 'yyyy-MM-dd');
                  if (isoEnd > todayISO) {
                    isoEnd = todayISO;
                    dispEnd = format(new Date(), 'dd-MM-yyyy');
                  }
                  // 3. Clamp start to gemStartDate
                  if (gemStartDate && isoStart < gemStartDate) {
                    isoStart = gemStartDate;
                    const [gy, gm, gd] = gemStartDate.split('-');
                    dispStart = `${gd}-${gm}-${gy}`;
                  }
                  setCustomStartDisp(dispStart);
                  setCustomEndDisp(dispEnd);
                  setCustomStart(isoStart);
                  setCustomEnd(isoEnd);
                  setRange('custom');
                }
                setShowCustom(false);
              }}
            >
              <Text style={styles.applyBtnText}>{t('fa.apply')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="cancel-custom-range"
              style={styles.cancelBtn}
              onPress={() => { setShowCustom(false); setRange(prevRange); }}
            >
              <Text style={[styles.cancelBtnText, { color: colors.text.secondary }]}>{t('gn.cancel')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 16 },
  chartCard: {
    borderRadius: 14, padding: 14,
    borderWidth: 1, gap: 8,
  },
  chartLabel: { fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.8, fontWeight: '600' },
  chartSub: { fontSize: 11 },
  tabRow: { flexDirection: 'row', gap: 8 },
  tab: { paddingVertical: 6, paddingHorizontal: 14, borderRadius: 20 },
  tabText: { fontSize: 13, fontWeight: '600' },
  statsRow: { flexDirection: 'row', gap: 12 },
  stat: {
    flex: 1, borderRadius: 12, padding: 12,
    alignItems: 'center', borderWidth: 1,
  },
  statValue: { fontSize: 18, fontWeight: '700' },
  statLabel: { fontSize: 11, marginTop: 2 },
  // Windowed Statistics Table
  tableCard: { borderRadius: 14, borderWidth: 1, overflow: 'hidden' },
  tableRangeHeader: { paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 4 },
  tableRangeLabel: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  tableRangeValue: { fontSize: 12, fontWeight: '700' },
  tableRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth },
  tableRowLabel: { fontSize: 13, flex: 1, marginRight: 8 },
  tableRowValue: { fontSize: 13, fontWeight: '700' },
  legacyRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    borderRadius: 10, padding: 12, borderWidth: 1,
  },
  legacyLabel: { fontSize: 13 },
  legacyValue: { fontSize: 15, fontWeight: '700' },
  buttonRow: { flexDirection: 'row', gap: 12 },
  exportBtn: { flex: 1, borderRadius: 10, paddingVertical: 10, alignItems: 'center' },
  exportBtnText: { color: '#000', fontWeight: '700', fontSize: 14 },
  comparisonCard: {
    borderRadius: 14, padding: 14, borderWidth: 1,
  },
  comparisonRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  comparisonStat: { alignItems: 'flex-start', flex: 1 },
  comparisonMiddle: { alignItems: 'center', flex: 1 },
  comparisonValue: { fontSize: 18, fontWeight: '700' },
  comparisonLabel: { fontSize: 11, marginTop: 2 },
  arrowIcon: { fontSize: 24, fontWeight: '700', lineHeight: 28 },
  arrowNeutral: { fontSize: 20 },
  pctText: { fontSize: 12, fontWeight: '700', marginTop: 2 },
  yoyToggle: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  yoyToggleText: { fontSize: 12, fontWeight: '700' },
  yoySubtitle: { fontSize: 11, marginBottom: 4 },
  yoyRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth },
  yoyLabel: { fontSize: 13 },
  yoyValue: { fontSize: 14, fontWeight: '700' },
  yoyDiff: { fontSize: 11, fontWeight: '700' },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  modalBox: { borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 24, gap: 12 },
  modalTitle: { fontSize: 17, fontWeight: '700', marginBottom: 4 },
  modalInput: {
    borderRadius: 10,
    paddingHorizontal: 14, paddingVertical: 12,
    fontSize: 15, borderWidth: 1,
  },
  applyBtn: { borderRadius: 10, paddingVertical: 13, alignItems: 'center', marginTop: 4 },
  applyBtnText: { color: '#000', fontWeight: '700', fontSize: 15 },
  cancelBtn: { paddingVertical: 10, alignItems: 'center' },
  cancelBtnText: { fontWeight: '600', fontSize: 14 },
  // MeasurementTrend card
  trendCard: {
    borderRadius: 14, padding: 14, borderWidth: 1, gap: 6,
    minHeight: 150, // structural anchor — prevents layout collapse
  },
  trendHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 2 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDash: { width: 14, height: 2.5, borderRadius: 2 },
  legendDashDotted: { width: 14, height: 0, borderTopWidth: 2, borderStyle: 'dashed', borderRadius: 1 },
  legendText: { fontSize: 10, maxWidth: 80 },
  xAxisRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 },
  xAxisLabel: { fontSize: 9 },
});
