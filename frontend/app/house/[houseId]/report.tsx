import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, SafeAreaView, ActivityIndicator, Alert } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import i18n from '../../../i18n/index';
import { getHouse, getGems, getLogsForRange, getLogsForGem, Gem, GemLog, House } from '../../../services/database';
import { exportHouseUnifiedPDF } from '../../../services/pdfExport';
import { THEMES } from '../../../constants/Themes';
import { useThemeColors } from '../../../hooks/useThemeColors';
import { roundCurrency } from '../../../utils/currency';

interface TodayData {
  statusLog: GemLog | null;
  creditLog: GemLog | null;
  bfNet: number;
}

function SummaryCard({ label, value, color }: { label: string; value: string | number; color?: string }) {
  const colors = useThemeColors();
  return (
    <View style={[cardStyles.card, { backgroundColor: colors.bg.card }]}>
      <Text style={[cardStyles.lbl, { color: colors.text.tertiary }]}>{label}</Text>
      <Text style={[cardStyles.val, { color: color ?? colors.text.primary }]}>{value}</Text>
    </View>
  );
}

/**
 * FinStatCell — single metric tile for the Financial Summary block at the
 * top of the House Report. `wide` halves take the full row (e.g., Net Balance).
 */
function FinStatCell({ label, value, colors, accent, wide }: {
  label: string;
  value: number;
  colors: any;
  accent?: string;
  wide?: boolean;
}) {
  const formatted = value.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return (
    <View style={[
      finCellStyles.cell,
      { backgroundColor: colors.bg.card, flexBasis: wide ? '100%' : '48%' },
    ]}>
      <Text style={[finCellStyles.lbl, { color: colors.text.tertiary }]}>{label}</Text>
      <Text style={[finCellStyles.val, { color: accent ?? colors.text.primary }]}>{formatted}</Text>
    </View>
  );
}

const finCellStyles = StyleSheet.create({
  cell: { padding: 10, borderRadius: 10, marginBottom: 6 },
  lbl: { fontSize: 9, textTransform: 'uppercase', letterSpacing: 0.5 },
  val: { fontSize: 18, fontWeight: '800', marginTop: 4 },
});

/**
 * MiniMonthPicker — compact inline month-grid date picker, restricted to
 * [minDate, maxDate]. Used by the Financial Summary "From / To" fields.
 * Tapping a day fires `onSelect(yyyy-MM-dd)`. ‹ / › nav buttons jump months
 * but are disabled past the bounds. Sun-first 7-col grid.
 */
function MiniMonthPicker({ value, minDate, maxDate, accent, colors, onSelect }: {
  value: string;
  minDate: string;
  maxDate: string;
  accent: string;
  colors: any;
  onSelect: (date: string) => void;
}) {
  const { i18n: i18nHook } = useTranslation();
  const localeStr = i18nHook.language || 'en';
  const [y, m] = (value || maxDate).split('-').map(n => parseInt(n, 10));
  const [viewYear, setViewYear] = useState(y);
  const [viewMonth, setViewMonth] = useState(m); // 1-based

  // Month bounds in same yyyy-MM format
  const minYM = minDate.slice(0, 7);
  const maxYM = maxDate.slice(0, 7);
  const curYM = `${viewYear}-${String(viewMonth).padStart(2, '0')}`;

  const goPrev = () => {
    if (curYM <= minYM) return;
    const d = new Date(viewYear, viewMonth - 2, 1);
    setViewYear(d.getFullYear()); setViewMonth(d.getMonth() + 1);
  };
  const goNext = () => {
    if (curYM >= maxYM) return;
    const d = new Date(viewYear, viewMonth, 1);
    setViewYear(d.getFullYear()); setViewMonth(d.getMonth() + 1);
  };

  const firstDow = new Date(viewYear, viewMonth - 1, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth, 0).getDate();
  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  const monthLabel = new Date(viewYear, viewMonth - 1, 1).toLocaleDateString(localeStr, { month: 'long', year: 'numeric' });
  const dowNarrow: string[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(2024, 0, i); // Jan 1 2024 is Sunday(?) — actually Jan 7 2024 was Sun
    // Use a known Sunday: Jan 7, 2024
    const ref = new Date(2024, 0, 7 + i);
    dowNarrow.push(ref.toLocaleDateString(localeStr, { weekday: 'narrow' }));
  }

  return (
    <View testID="mini-month-picker" style={{ paddingHorizontal: 12, paddingBottom: 8 }}>
      {/* Header: ‹ Month YYYY › */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 }}>
        <TouchableOpacity
          testID="mmp-prev-btn"
          onPress={goPrev}
          disabled={curYM <= minYM}
          style={{ padding: 6, opacity: curYM <= minYM ? 0.3 : 1 }}
        >
          <Text style={{ fontSize: 18, color: colors.text.primary, fontWeight: '600' }}>‹</Text>
        </TouchableOpacity>
        <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text.primary }}>{monthLabel}</Text>
        <TouchableOpacity
          testID="mmp-next-btn"
          onPress={goNext}
          disabled={curYM >= maxYM}
          style={{ padding: 6, opacity: curYM >= maxYM ? 0.3 : 1 }}
        >
          <Text style={{ fontSize: 18, color: colors.text.primary, fontWeight: '600' }}>›</Text>
        </TouchableOpacity>
      </View>
      {/* Day-of-week header */}
      <View style={{ flexDirection: 'row' }}>
        {dowNarrow.map((d, i) => (
          <Text key={i} style={{ flex: 1, textAlign: 'center', fontSize: 10, color: colors.text.tertiary, fontWeight: '600' }}>{d}</Text>
        ))}
      </View>
      {/* Day grid */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 4 }}>
        {cells.map((day, idx) => {
          if (day === null) {
            return <View key={`b-${idx}`} style={{ width: `${100 / 7}%`, aspectRatio: 1.4 }} />;
          }
          const dStr = `${viewYear}-${String(viewMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          const isOutOfRange = dStr < minDate || dStr > maxDate;
          const isSelected = dStr === value;
          return (
            <TouchableOpacity
              key={dStr}
              testID={`mmp-day-${dStr}`}
              disabled={isOutOfRange}
              onPress={() => onSelect(dStr)}
              style={{
                width: `${100 / 7}%`, aspectRatio: 1.4, alignItems: 'center', justifyContent: 'center',
                borderRadius: 6,
                backgroundColor: isSelected ? accent : 'transparent',
                opacity: isOutOfRange ? 0.25 : 1,
              }}
            >
              <Text style={{
                fontSize: 12,
                fontWeight: isSelected ? '800' : '500',
                color: isSelected ? '#000' : colors.text.primary,
              }}>{day}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const cardStyles = StyleSheet.create({
  card: { padding: 10, borderRadius: 10, alignItems: 'center', minWidth: 72 },
  lbl: { fontSize: 9, textTransform: 'uppercase', letterSpacing: 0.5, textAlign: 'center' },
  val: { fontSize: 20, fontWeight: '800', marginTop: 3 },
});

const FREQ_DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function gemFreqShort(gem: Gem): string {
  if (gem.frequency === 'select_days' && gem.frequency_details) {
    return gem.frequency_details.split(',').map((d: string) => FREQ_DAY_NAMES[Number(d)]).filter(Boolean).join('/');
  }
  const f = gem.frequency ?? 'daily';
  return f.charAt(0).toUpperCase() + f.slice(1);
}

// Pure-arithmetic helpers used by the multi-day aggregate row.
function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}
function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}
function fmtNum(n: number): string {
  if (!isFinite(n)) return '0';
  return n % 1 === 0 ? String(n) : n.toFixed(2);
}

/**
 * AggregateRow — multi-day per-gem summary.
 * Shows: type · frequency · notification · last-event timestamp,
 * plus Total/Avg/Median for amount, quantity, channel1, channel2 (whichever apply),
 * plus Scheduled/Done/Missed/NoLog/Execution counts, Credits, Net Balance, Penalty.
 * Renders as a vertical card (mobile-friendly) with key-value rows.
 */
function AggregateRow({ gem, gemLogs, fromDate, toDate, t, colors }: {
  gem: Gem;
  gemLogs: GemLog[];
  fromDate: string;
  toDate: string;
  t: (key: string, opts?: any) => string;
  colors: any;
}) {
  const isFinancial = (gem.is_financial ?? 1) !== 0;
  const isStep = (gem as any).is_step === 1;
  const isAlarmOn = (gem.is_alarm_on ?? 0) !== 0;
  const ch1Enabled = (gem.ch1_enabled ?? 0) !== 0;
  const ch2Enabled = (gem.ch2_enabled ?? 0) !== 0;
  const ch1Lbl = gem.ch1_label || t('ca.channel_1_default');
  const ch2Lbl = gem.ch2_label || t('ca.channel_2_default');

  // Filter logs to range
  const periodLogs = gemLogs.filter(l => l.log_date >= fromDate && l.log_date <= toDate);
  const statusLogs = periodLogs.filter(l => (l.log_type ?? 'status') !== 'credit' && l.log_status !== 'system');
  const creditLogs = periodLogs.filter(l => (l.log_type ?? 'status') === 'credit');

  // Counts
  const doneLogs = statusLogs.filter(l => l.log_status === 'completed');
  const missedLogs = statusLogs.filter(l => l.log_status === 'missed');
  const noLogLogs = statusLogs.filter(l => l.log_status === 'cleared');
  const scheduledCount = statusLogs.length;
  const execPct = scheduledCount > 0 ? Math.round((doneLogs.length / scheduledCount) * 100) : 0;

  // Amount, quantity (financial)
  const amounts = doneLogs.map(l => l.amount ?? 0);
  const qtys = doneLogs.map(l => l.quantity ?? 0);
  const v1s = doneLogs.map(l => l.val1 ?? 0).filter(v => v !== 0);
  const v2s = doneLogs.map(l => l.val2 ?? 0).filter(v => v !== 0);

  const amountTotal = amounts.reduce((a, b) => a + b, 0);
  const creditTotal = creditLogs.reduce((s, l) => s + (l.credit_amount ?? 0), 0);
  const penaltyTotal = missedLogs.reduce((s, l) => s + Math.abs(l.penalty_amount ?? 0) + (l.amount ?? 0), 0);
  const netBalance = creditTotal - amountTotal - missedLogs.reduce((s, l) => s + Math.abs(l.penalty_amount ?? 0), 0);

  // Last event timestamp
  const lastLog = [...periodLogs].sort((a, b) =>
    String(a.created_at || a.log_date).localeCompare(String(b.created_at || b.log_date))
  ).pop();
  const lastEvent = lastLog
    ? new Date(lastLog.created_at || lastLog.log_date).toLocaleString(t('locale'), {
        year: 'numeric', month: 'short', day: 'numeric',
        hour: '2-digit', minute: '2-digit'
      })
    : '—';

  const typeLbl = isStep ? t('rp.gem_type_step', { defaultValue: 'Step' })
    : isFinancial ? t('rp.gem_type_fin')
    : t('rp.gem_type_meas');

  const Stat = ({ label, value, color }: { label: string; value: string; color?: string }) => (
    <View style={{ flex: 1, paddingHorizontal: 4, paddingVertical: 4 }}>
      <Text style={{ fontSize: 9, color: colors.text.tertiary, textTransform: 'uppercase', letterSpacing: 0.4 }}>{label}</Text>
      <Text style={{ fontSize: 12, fontWeight: '700', color: color || colors.text.primary, marginTop: 2 }}>{value}</Text>
    </View>
  );

  const StatGroup = ({ title, total, avg, med, color, prefix }: { title: string; total: number; avg: number; med: number; color?: string; prefix?: string }) => (
    <View style={{ marginTop: 6 }}>
      <Text style={{ fontSize: 10, color: colors.text.secondary, fontWeight: '700', marginBottom: 2 }}>{title}</Text>
      <View style={{ flexDirection: 'row', gap: 4 }}>
        <Stat label={t('rp.stat_total', { defaultValue: 'Total' })} value={`${prefix ?? ''}${fmtNum(total)}`} color={color} />
        <Stat label={t('rp.stat_avg', { defaultValue: 'Avg' })} value={`${prefix ?? ''}${fmtNum(Math.round(avg * 100) / 100)}`} color={color} />
        <Stat label={t('rp.stat_median', { defaultValue: 'Median' })} value={`${prefix ?? ''}${fmtNum(Math.round(med * 100) / 100)}`} color={color} />
      </View>
    </View>
  );

  return (
    <View testID={`agg-row-${gem.id}`} style={{ padding: 10, borderBottomWidth: 1, borderBottomColor: colors.border.subtle }}>
      {/* Header line: name + type/freq/alarm + last-event */}
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text.primary, fontWeight: '800', fontSize: 13 }}>
            #{String(gem.gem_index).padStart(2, '0')} {gem.name}
          </Text>
          <Text style={{ color: colors.text.tertiary, fontSize: 10, marginTop: 2 }}>
            {typeLbl} · {gemFreqShort(gem)} · {isAlarmOn ? t('rp.alarm_on') : t('rp.alarm_off')}
          </Text>
          {(gem.amount ?? 0) > 0 || (gem.quantity ?? 0) > 0 ? (
            <Text style={{ color: colors.text.tertiary, fontSize: 10, marginTop: 1 }}>
              {t('rp.planned', { defaultValue: 'Planned' })}: {isFinancial ? `₹${fmtNum(gem.amount ?? 0)}` : ''} {(gem.quantity ?? 0) > 0 ? `× ${fmtNum(gem.quantity ?? 1)}` : ''}
            </Text>
          ) : null}
          {(ch1Enabled || ch2Enabled) ? (
            <Text style={{ color: colors.text.tertiary, fontSize: 10, marginTop: 1 }}>
              {ch1Enabled ? `Ch1: ${ch1Lbl}` : ''}{ch1Enabled && ch2Enabled ? ' · ' : ''}{ch2Enabled ? `Ch2: ${ch2Lbl}` : ''}
            </Text>
          ) : null}
          <Text style={{ color: colors.text.tertiary, fontSize: 10, marginTop: 1 }}>
            {t('rp.last_event', { defaultValue: 'Last event' })}: {lastEvent}
          </Text>
        </View>
      </View>

      {/* Counts row */}
      <View style={{ flexDirection: 'row', marginTop: 6, gap: 4 }}>
        <Stat label={t('rp.scheduled')} value={String(scheduledCount)} />
        <Stat label={t('ca.status_done')} value={String(doneLogs.length)} color="#16a34a" />
        <Stat label={t('ca.status_missed')} value={String(missedLogs.length)} color="#dc2626" />
        <Stat label={t('rp.status_unlogged')} value={String(noLogLogs.length)} color="#d97706" />
        <Stat label={t('rp.exec_pct')} value={`${execPct}%`} color="#0891b2" />
      </View>

      {/* Amount stats (financial) */}
      {isFinancial && doneLogs.length > 0 && (
        <StatGroup title={t('rp.amount', { defaultValue: 'Amount' })} prefix="₹"
          total={amountTotal} avg={mean(amounts)} med={median(amounts)} />
      )}
      {isFinancial && doneLogs.length > 0 && qtys.some(q => q > 0) && (
        <StatGroup title={t('rp.quantity', { defaultValue: 'Quantity' })}
          total={qtys.reduce((a, b) => a + b, 0)} avg={mean(qtys)} med={median(qtys)} />
      )}
      {/* Channel stats (measurement) */}
      {!isFinancial && ch1Enabled && v1s.length > 0 && (
        <StatGroup title={ch1Lbl}
          total={v1s.reduce((a, b) => a + b, 0)} avg={mean(v1s)} med={median(v1s)} />
      )}
      {!isFinancial && ch2Enabled && v2s.length > 0 && (
        <StatGroup title={ch2Lbl}
          total={v2s.reduce((a, b) => a + b, 0)} avg={mean(v2s)} med={median(v2s)} />
      )}

      {/* Aggregate financial row */}
      {(creditTotal !== 0 || isFinancial) && (
        <View style={{ flexDirection: 'row', marginTop: 6, gap: 4 }}>
          <Stat label={t('rp.fin_credits')} value={`${isFinancial ? '₹' : ''}${fmtNum(creditTotal)}`} color="#0891b2" />
          {isFinancial && <Stat label={t('rp.penalty', { defaultValue: 'Penalty' })} value={`₹${fmtNum(penaltyTotal)}`} color="#dc2626" />}
          {isFinancial && <Stat label={t('rp.fin_net_balance')} value={`₹${fmtNum(netBalance)}`} color={netBalance >= 0 ? '#16a34a' : '#dc2626'} />}
        </View>
      )}
    </View>
  );
}

function MasterRow({ gem, statusLog, creditLog, t, colors, bfNet }: {
  gem: Gem;
  statusLog: GemLog | null;
  creditLog: GemLog | null;
  t: (key: string, opts?: any) => string;
  colors: any;
  bfNet: number;
}) {
  const isFinancial = (gem.is_financial ?? 1) !== 0;
  const isAlarmOn = (gem.is_alarm_on ?? 0) !== 0;
  const ch1Enabled = (gem.ch1_enabled ?? 0) !== 0;
  const ch2Enabled = (gem.ch2_enabled ?? 0) !== 0;

  const isUnlogged = !statusLog;
  const isDone = statusLog?.log_status === 'completed';
  const isMissed = statusLog?.log_status === 'missed';

  const statusSymbol = isUnlogged ? '—' : isDone ? '✓' : '✗';
  const statusColor = isUnlogged ? '#d97706' : isDone ? '#16a34a' : '#dc2626';
  const statusLabel = isUnlogged
    ? t('rp.status_unlogged')
    : isDone ? t('ca.status_done') : t('ca.status_missed');
  const rowBg = isUnlogged
    ? 'rgba(251,191,36,0.05)'
    : isDone ? 'rgba(34,197,94,0.05)' : 'rgba(239,68,68,0.05)';

  // Expense / Reading
  let expenseText = '—';
  let qtyLine = '';
  let penaltyLine = '';

  if (isDone) {
    if (isFinancial) {
      expenseText = `₹${roundCurrency(statusLog!.amount ?? 0).toFixed(2)}`;
      const qty = statusLog!.quantity ?? 0;
      if (qty > 0) qtyLine = `×${qty % 1 === 0 ? qty : qty.toFixed(2)}`;
    } else {
      const v1 = statusLog!.val1 ?? 0;
      const v2 = statusLog!.val2 ?? 0;
      const ch1Lbl = gem.ch1_label || t('ca.channel_1_default');
      const ch2Lbl = gem.ch2_label || t('ca.channel_2_default');
      const parts: string[] = [];
      if (ch1Enabled && v1 !== 0) parts.push(`${ch1Lbl}: ${v1}`);
      if (ch2Enabled && v2 !== 0) parts.push(`${ch2Lbl}: ${v2}`);
      expenseText = parts.join('\n') || t('ca.status_done');
    }
  } else if (isMissed) {
    expenseText = t('ca.status_missed');
    if (isFinancial) {
      const penAmt = Math.abs(statusLog!.penalty_amount ?? 0);
      if (penAmt > 0) penaltyLine = `−₹${penAmt.toFixed(2)}`;
    }
  }

  // Credits + Net
  const creditAmt = creditLog?.credit_amount ?? 0;
  const actExpense = isDone ? (statusLog!.amount ?? 0) : 0;
  const actPenalty = Math.abs(statusLog?.penalty_amount ?? 0);
  const todayNet = creditAmt - actExpense - actPenalty;
  const runningNet = bfNet + todayNet;
  const hasFinancialNet = isFinancial;

  // Logged at time
  const loggedAt = statusLog?.created_at
    ? (() => {
        const d = new Date(statusLog.created_at);
        const h = d.getHours(); const m = d.getMinutes();
        return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
      })()
    : '';

  return (
    <View style={[styles.masterRow, { borderBottomColor: colors.border.subtle, backgroundColor: rowBg }]}>

      {/* Col 1: Status symbol + Gem name / type / freq / alarm */}
      <View style={{ flex: 3, paddingRight: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 5 }}>
          <Text style={{ color: statusColor, fontSize: 15, fontWeight: '900', width: 15, lineHeight: 18 }}>
            {statusSymbol}
          </Text>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text.primary, fontWeight: '700', fontSize: 12, lineHeight: 16 }} numberOfLines={2}>
              #{String(gem.gem_index).padStart(2, '0')} {gem.name}
            </Text>
            <Text style={{ color: statusColor, fontSize: 10, fontWeight: '700', marginTop: 1 }}>
              {statusLabel}
            </Text>
            <Text style={{ color: colors.text.tertiary, fontSize: 10, marginTop: 1 }}>
              {isFinancial ? t('rp.gem_type_fin') : t('rp.gem_type_meas')} · {gemFreqShort(gem)}
              {isAlarmOn ? ` · ${t('rp.alarm_on')}` : ''}
            </Text>
            {loggedAt ? (
              <Text style={{ color: colors.text.tertiary, fontSize: 10, marginTop: 2 }}>{loggedAt}</Text>
            ) : null}
          </View>
        </View>
      </View>

      {/* Col 2: Expense / Measurement reading */}
      <View style={{ flex: 2, paddingRight: 6 }}>
        <Text
          style={{ color: isDone ? '#16a34a' : isMissed ? '#dc2626' : colors.text.tertiary, fontSize: 12, fontWeight: '600' }}
          numberOfLines={3}
        >
          {expenseText}
        </Text>
        {qtyLine ? <Text style={{ color: colors.text.secondary, fontSize: 10, marginTop: 1 }}>{qtyLine}</Text> : null}
        {penaltyLine ? <Text style={{ color: '#dc2626', fontSize: 10, marginTop: 1 }}>{penaltyLine}</Text> : null}
        {statusLog?.notes ? (
          <Text style={{ color: colors.text.tertiary, fontSize: 10, marginTop: 2, fontStyle: 'italic' }} numberOfLines={2}>
            "{statusLog.notes}"
          </Text>
        ) : null}
      </View>

      {/* Col 3: B/F + Running Net + Credits + Notes */}
      <View style={{ flex: 2 }}>
        {isFinancial && (
          <Text style={{ color: '#0891b2', fontSize: 9, fontWeight: '600', marginBottom: 1 }}>
            {t('rp.brought_forward')}: {bfNet >= 0 ? '+' : ''}₹{roundCurrency(Math.abs(bfNet)).toFixed(2)}
          </Text>
        )}
        {creditAmt !== 0 && (
          <Text style={{ color: '#0891b2', fontSize: 11, fontWeight: '700' }}>
            ● {isFinancial
              ? `+₹${roundCurrency(Math.abs(creditAmt)).toFixed(2)}`
              : `+${Math.abs(creditAmt).toFixed(2)}`}
          </Text>
        )}
        {hasFinancialNet && (
          <Text style={{ color: runningNet >= 0 ? '#16a34a' : '#dc2626', fontWeight: '800', fontSize: 12, marginTop: 1 }}>
            {runningNet >= 0 ? '+' : ''}₹{roundCurrency(Math.abs(runningNet)).toFixed(2)}
          </Text>
        )}
        {!isFinancial && creditAmt !== 0 && (
          <Text style={{ color: '#0891b2', fontSize: 10, marginTop: 2 }}>
            Net +{creditAmt.toFixed(2)}
          </Text>
        )}
        {isUnlogged && creditAmt === 0 && (
          <Text style={{ color: colors.text.tertiary, fontSize: 10 }}>—</Text>
        )}
        {statusLog?.notes ? (
          <Text style={{ color: colors.text.tertiary, fontSize: 10, marginTop: 2, fontStyle: 'italic' }} numberOfLines={2}>
            "{statusLog.notes}"
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export default function HouseReport() {
  const { houseId } = useLocalSearchParams<{ houseId: string }>();
  const router = useRouter();
  const colors = useThemeColors();
  const { t } = useTranslation();
  const [house, setHouse] = useState<House | null>(null);
  const [gems, setGems] = useState<Gem[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const houseIdNum = Number(houseId);

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const today = todayStr;
  const locale = i18n.language || 'en';
  const todayFormatted = now.toLocaleDateString(locale, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const generatedAt = now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const minSelectableDate = useMemo(() => {
    const y = new Date().getFullYear() - 2;
    return `${y}-01-01`;
  }, []);
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [showPeriodMenu, setShowPeriodMenu] = useState(false);
  const [pickingField, setPickingField] = useState<'from' | 'to' | null>(null);
  const [allLogs, setAllLogs] = useState<Record<number, GemLog[]>>({});

  useEffect(() => {
    const load = async () => {
      const currentHouse = await getHouse(houseIdNum);
      setHouse(currentHouse);
      const g = await getGems(houseIdNum);
      const activeGems = g.filter(gem => gem.status !== 'draft');
      setGems(activeGems);
      setLoading(false);
    };
    load();
  }, [houseIdNum]);

  // Pull every log for every active gem once (cheap — local SQLite, capped by 2y)
  useEffect(() => {
    if (gems.length === 0) return;
    let cancelled = false;
    (async () => {
      const map: Record<number, GemLog[]> = {};
      for (const gem of gems) {
        try { map[gem.id] = await getLogsForGem(gem.id); } catch { map[gem.id] = []; }
      }
      if (!cancelled) setAllLogs(map);
    })();
    return () => { cancelled = true; };
  }, [gems]);

  const theme = THEMES[house?.theme_index ?? (houseIdNum % THEMES.length)] ?? THEMES[0];

  // ── Period-scoped data (derived from fromDate/toDate) ─────────────────────
  // Every downstream section — Summary bar, Master Table, counts — filters
  // logs to [fromDate, toDate]. `bfNet` per gem = sum(credits) − sum(debits)
  // over the entire history BEFORE fromDate. Logs for the period are picked
  // as-is (aggregated). For 1-day period (fromDate == toDate) we keep the
  // legacy "single status log per row" shape so the table looks unchanged.
  const periodData = useMemo(() => {
    const map: Record<number, { statusLog: GemLog | null; creditLog: GemLog | null; bfNet: number; isMultiDay: boolean; periodExpense: number; periodCredits: number }> = {};
    for (const gem of gems) {
      const logs = allLogs[gem.id] ?? [];
      const legacyBal = gem.legacy_balance ?? 0;
      const legacyCreditBal = (gem as any).legacy_credit_balance ?? 0;
      // Brought Forward: everything strictly BEFORE fromDate
      const prevLogs = logs.filter(l => l.log_date < fromDate);
      const bfOut = legacyBal + prevLogs
        .filter(l => (l.log_type ?? 'status') !== 'credit' && (l.log_status === 'completed' || ((l.log_status === 'missed' || l.log_status === 'cleared') && (l.amount ?? 0) !== 0)))
        .reduce((s, l) => s + (l.amount ?? 0), 0);
      const bfCred = legacyCreditBal + prevLogs
        .filter(l => (l.log_type ?? 'status') === 'credit')
        .reduce((s, l) => s + (l.credit_amount ?? 0), 0);
      // Period logs: between fromDate and toDate inclusive
      const periodLogs = logs.filter(l => l.log_date >= fromDate && l.log_date <= toDate);
      const periodStatusLogs = periodLogs.filter(l => (l.log_type ?? 'status') !== 'credit' && l.log_status !== 'system');
      const periodCreditLogs = periodLogs.filter(l => (l.log_type ?? 'status') === 'credit');
      const isMultiDay = fromDate !== toDate;
      // For the MasterRow: pick representative status + credit log.
      // Single-day: direct pick. Multi-day: pick the LAST status in range (so
      // status badge reflects most-recent activity) + last credit.
      let statusLog: GemLog | null = null;
      let creditLog: GemLog | null = null;
      if (periodStatusLogs.length > 0) {
        statusLog = [...periodStatusLogs].sort((a, b) => a.log_date.localeCompare(b.log_date)).pop() ?? null;
      }
      if (periodCreditLogs.length > 0) {
        creditLog = [...periodCreditLogs].sort((a, b) => a.log_date.localeCompare(b.log_date)).pop() ?? null;
      }
      // Period expense = signed sum of all status logs in period
      const periodExpense = periodStatusLogs
        .filter(l => l.log_status === 'completed' || ((l.log_status === 'missed' || l.log_status === 'cleared') && (l.amount ?? 0) !== 0))
        .reduce((s, l) => s + (l.amount ?? 0), 0);
      const periodCredits = periodCreditLogs.reduce((s, l) => s + (l.credit_amount ?? 0), 0);
      map[gem.id] = {
        statusLog,
        creditLog,
        bfNet: bfCred - bfOut,
        isMultiDay,
        periodExpense,
        periodCredits,
      };
    }
    return map;
  }, [gems, allLogs, fromDate, toDate]);

  // Counts/totals now reflect the selected period — not just today.
  // "Done" means the gem has at least one completed status log in the range,
  // "Missed" means at least one missed log (and no completed), "Unlogged"
  // means no status log at all in the range.
  const { doneCount, missedCount, unloggedCount } = useMemo(() => {
    let done = 0, missed = 0, unlogged = 0;
    for (const gem of gems) {
      const logs = allLogs[gem.id] ?? [];
      const inRange = logs.filter(l =>
        (l.log_type ?? 'status') !== 'credit' &&
        l.log_status !== 'system' &&
        l.log_date >= fromDate && l.log_date <= toDate
      );
      if (inRange.length === 0) { unlogged++; continue; }
      if (inRange.some(l => l.log_status === 'completed')) { done++; continue; }
      if (inRange.some(l => l.log_status === 'missed')) { missed++; continue; }
      // Only 'cleared' (No Log) entries: treat as unlogged for exec%
      unlogged++;
    }
    return { doneCount: done, missedCount: missed, unloggedCount: unlogged };
  }, [gems, allLogs, fromDate, toDate]);
  const totalCount = gems.length;
  const executionPct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  // Sort: Done (0) → Missed (1) → Unlogged (2) using period-scoped status
  const sortedGems = useMemo(() => {
    const ord = (id: number) => {
      const s = periodData[id]?.statusLog?.log_status;
      if (s === 'completed') return 0;
      if (s === 'missed') return 1;
      return 2;
    };
    return [...gems].sort((a, b) => ord(a.id) - ord(b.id));
  }, [gems, periodData]);

  // Compute Financial Summary for the selected calendar range — with Brought Forward + Penalty
  const finSummary = useMemo(() => {
    const finGems = gems.filter(g => (g.is_financial ?? 1) !== 0);
    let totalVolume = 0;
    let totalCredits = 0;
    let totalPenalty = 0;
    let broughtForward = 0;
    const entries: number[] = [];
    for (const gem of finGems) {
      const logs = allLogs[gem.id] ?? [];
      // Legacy/carry-forward balances from gem table
      const legacyBal = gem.legacy_balance ?? 0;
      const legacyCreditBal = (gem as any).legacy_credit_balance ?? 0;
      let bfOut = legacyBal;
      let bfCred = legacyCreditBal;
      for (const l of logs) {
        const isCredit = (l.log_type ?? 'status') === 'credit';
        if (l.log_date < fromDate) {
          // Accumulate Brought Forward (also counts pre-period penalties as outflow)
          if (isCredit) bfCred += (l.credit_amount ?? 0);
          else if (l.log_status === 'completed' || ((l.log_status === 'missed' || l.log_status === 'cleared') && (l.amount ?? 0) !== 0)) {
            bfOut += (l.amount ?? 0);
          }
          if (l.log_status === 'missed') bfOut += Math.abs(l.penalty_amount ?? 0);
          continue;
        }
        if (l.log_date > toDate) continue;
        // In-period logs
        if (isCredit) {
          totalCredits += l.credit_amount ?? 0;
        } else if (l.log_status === 'completed') {
          const amt = l.amount ?? 0;
          totalVolume += amt;
          if (amt > 0) entries.push(amt);
        } else if ((l.log_status === 'missed' || l.log_status === 'cleared') && (l.amount ?? 0) !== 0) {
          totalVolume += l.amount ?? 0;
        }
        if (l.log_status === 'missed') totalPenalty += Math.abs(l.penalty_amount ?? 0);
      }
      broughtForward += (bfCred - bfOut);
    }
    const avgEntry = entries.length ? totalVolume / entries.length : 0;
    const sorted = [...entries].sort((a, b) => a - b);
    const medianEntry = sorted.length === 0
      ? 0
      : sorted.length % 2 === 1
        ? sorted[Math.floor(sorted.length / 2)]
        : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
    // Net Balance = BF + (period Credits − period Debits − period Penalty)
    const netBalance = broughtForward + (totalCredits - totalVolume - totalPenalty);
    const periodLabel = fromDate === toDate
      ? fromDate
      : `${fromDate} → ${toDate}`;
    return {
      gemCount: finGems.length,
      broughtForward: roundCurrency(broughtForward),
      totalVolume: roundCurrency(totalVolume),
      avgEntry: roundCurrency(avgEntry),
      medianEntry: roundCurrency(medianEntry),
      totalCredits: roundCurrency(totalCredits),
      totalPenalty: roundCurrency(totalPenalty),
      netBalance: roundCurrency(netBalance),
      periodLabel,
    };
  }, [gems, allLogs, fromDate, toDate]);

  const handleExportPDF = async () => {
    setExporting(true);
    try {
      const result = await exportHouseUnifiedPDF(houseIdNum, fromDate, toDate);
      if (!result.success) Alert.alert(t('rp.export_failed'), result.message);
    } catch (e: any) {
      Alert.alert(t('rp.export_failed'), e.message || 'Could not generate PDF.');
    } finally {
      setExporting(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.loading, { backgroundColor: colors.bg.primary }]}>
        <ActivityIndicator size="large" color={theme.accent} />
      </View>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg.primary }]}>
      {/* ── Header ── */}
      <View style={[styles.header, { borderBottomColor: colors.border.subtle }]}>
        <TouchableOpacity testID="report-back-btn" onPress={() => router.back()}>
          <Text style={[styles.backBtn, { color: theme.accent }]}>{t('rp.back')}</Text>
        </TouchableOpacity>
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.headerTitle, { color: colors.text.primary }]}>
              {t('gn.house_badge', { n: String(houseIdNum).padStart(2, '0') })}
              {house?.name ? ` · ${house.name}` : ''}
            </Text>
            <Text style={[styles.reportForDate, { color: theme.accent }]}>
              {t('rp.report_for')}: {todayFormatted}
            </Text>
            <Text style={[styles.generatedAt, { color: colors.text.tertiary }]}>
              {t('rp.generated')}: {generatedAt}
            </Text>
          </View>
          <TouchableOpacity
            testID="export-pdf-btn"
            style={[styles.pdfBtn, { backgroundColor: theme.accent }]}
            onPress={handleExportPDF}
            disabled={exporting}
          >
            {exporting
              ? <ActivityIndicator size="small" color="#000" />
              : <Text style={styles.pdfBtnText}>PDF</Text>
            }
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* ── Financial Gems Summary (pinned at top) ── */}
        <View testID="fin-summary-block" style={[styles.finBlock, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]}>
          <View style={styles.finHeaderRow}>
            <Text style={[styles.finTitle, { color: colors.text.primary }]}>
              {t('rp.fin_summary_title', { defaultValue: 'Financial Summary' })}
            </Text>
            <TouchableOpacity
              testID="fin-period-btn"
              style={[styles.periodBtn, { backgroundColor: colors.bg.card, borderColor: colors.border.base }]}
              onPress={() => setShowPeriodMenu(v => !v)}
            >
              <Text style={[styles.periodBtnText, { color: theme.accent }]}>
                {finSummary.periodLabel}  ▾
              </Text>
            </TouchableOpacity>
          </View>
          {showPeriodMenu && (
            <View testID="fin-period-menu" style={[styles.periodMenu, { backgroundColor: colors.bg.card, borderColor: colors.border.base }]}>
              {/* From / To date pickers + a tiny month grid that supports
                  selection from Jan 1 of (current year - 2) to today only. */}
              <View style={{ flexDirection: 'row', gap: 8, padding: 12 }}>
                <TouchableOpacity
                  testID="fin-from-btn"
                  style={[{ flex: 1, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: pickingField === 'from' ? theme.accent : colors.border.base, backgroundColor: colors.bg.tertiary }]}
                  onPress={() => setPickingField(pickingField === 'from' ? null : 'from')}
                >
                  <Text style={{ fontSize: 9, color: colors.text.tertiary, textTransform: 'uppercase' }}>{t('rp.from', { defaultValue: 'From' })}</Text>
                  <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text.primary, marginTop: 2 }}>{fromDate}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="fin-to-btn"
                  style={[{ flex: 1, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: pickingField === 'to' ? theme.accent : colors.border.base, backgroundColor: colors.bg.tertiary }]}
                  onPress={() => setPickingField(pickingField === 'to' ? null : 'to')}
                >
                  <Text style={{ fontSize: 9, color: colors.text.tertiary, textTransform: 'uppercase' }}>{t('rp.to', { defaultValue: 'To' })}</Text>
                  <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text.primary, marginTop: 2 }}>{toDate}</Text>
                </TouchableOpacity>
              </View>
              {pickingField && (
                <MiniMonthPicker
                  value={pickingField === 'from' ? fromDate : toDate}
                  minDate={minSelectableDate}
                  maxDate={today}
                  accent={theme.accent}
                  colors={colors}
                  onSelect={(d) => {
                    if (pickingField === 'from') {
                      setFromDate(d);
                      if (d > toDate) setToDate(d);
                    } else {
                      if (d < fromDate) setFromDate(d);
                      setToDate(d);
                    }
                    setPickingField(null);
                  }}
                />
              )}
              <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingBottom: 12 }}>
                <TouchableOpacity
                  testID="fin-period-today"
                  onPress={() => { setFromDate(today); setToDate(today); setPickingField(null); }}
                  style={{ flex: 1, padding: 10, borderRadius: 10, backgroundColor: theme.accent + '22', alignItems: 'center' }}
                >
                  <Text style={{ color: theme.accent, fontWeight: '700', fontSize: 12 }}>{t('rp.period_today', { defaultValue: 'Today' })}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="fin-period-close"
                  onPress={() => { setShowPeriodMenu(false); setPickingField(null); }}
                  style={{ flex: 1, padding: 10, borderRadius: 10, backgroundColor: colors.bg.card, alignItems: 'center', borderWidth: 1, borderColor: colors.border.base }}
                >
                  <Text style={{ color: colors.text.primary, fontWeight: '700', fontSize: 12 }}>{t('ca.close', { defaultValue: 'Close' })}</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
          <Text style={[styles.finSubtext, { color: colors.text.tertiary }]}>
            {t('rp.fin_gems_count', { n: finSummary.gemCount, defaultValue: `Across ${finSummary.gemCount} financial gem${finSummary.gemCount === 1 ? '' : 's'}` })}
          </Text>
          <View style={styles.finStatsGrid}>
            <FinStatCell
              label={t('rp.brought_forward', { defaultValue: 'Brought Forward' })}
              value={finSummary.broughtForward}
              colors={colors}
              accent={finSummary.broughtForward >= 0 ? '#16a34a' : '#dc2626'}
              wide
            />
            <FinStatCell label={t('rp.fin_total_volume', { defaultValue: 'Total Volume' })} value={finSummary.totalVolume} colors={colors} />
            <FinStatCell label={t('rp.fin_avg_entry', { defaultValue: 'Avg. Entry' })} value={finSummary.avgEntry} colors={colors} />
            <FinStatCell label={t('rp.fin_median', { defaultValue: 'Median Entry' })} value={finSummary.medianEntry} colors={colors} />
            <FinStatCell label={t('rp.fin_credits', { defaultValue: 'Credits' })} value={finSummary.totalCredits} colors={colors} accent="#16a34a" />
            <FinStatCell label={t('rp.penalty', { defaultValue: 'Penalty' })} value={finSummary.totalPenalty} colors={colors} accent="#dc2626" />
            <FinStatCell
              label={t('rp.fin_net_balance', { defaultValue: 'Net Balance' })}
              value={finSummary.netBalance}
              colors={colors}
              accent={finSummary.netBalance >= 0 ? '#16a34a' : '#dc2626'}
              wide
            />
          </View>
        </View>

        {/* ── Today's Activity Summary bar ── */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.summaryBar}>
            <SummaryCard label={t('rp.scheduled')} value={totalCount} />
            <SummaryCard label={`✓ ${t('ca.status_done')}`} value={doneCount} color="#16a34a" />
            <SummaryCard label={`✗ ${t('ca.status_missed')}`} value={missedCount} color="#dc2626" />
            <SummaryCard label={t('rp.unlogged')} value={unloggedCount} color="#d97706" />
            <SummaryCard label={t('rp.exec_pct')} value={`${executionPct}%`} color="#0891b2" />
          </View>
        </ScrollView>

        {/* ── Master Table ── */}
        <View
          style={[styles.table, { backgroundColor: colors.bg.tertiary, borderColor: colors.border.subtle }]}
          testID="report-master-table"
        >
          {/* Header row */}
          <View style={[styles.masterRow, styles.tableHeader, { backgroundColor: colors.bg.card, borderBottomColor: colors.border.subtle }]}>
            <Text style={[styles.headerCell, { color: colors.text.secondary, flex: 3 }]}>
              {t('rp.col_gem_name')}
            </Text>
            <Text style={[styles.headerCell, { color: colors.text.secondary, flex: 2 }]}>
              {t('rp.plan')} / {t('fa.tbl_logged')}
            </Text>
            <Text style={[styles.headerCell, { color: colors.text.secondary, flex: 2 }]}>
              {t('rp.col_credits')} / {t('rp.net_today')}
            </Text>
          </View>

          {sortedGems.length === 0
            ? <Text style={[styles.emptyRow, { color: colors.text.tertiary }]}>—</Text>
            : sortedGems.map(g => {
                // Single-day = legacy MasterRow (status/reading/credits w/ user notes).
                // Multi-day = AggregateRow (Total/Avg/Median + counts + metadata).
                if (fromDate === toDate) {
                  return (
                    <MasterRow
                      key={g.id}
                      gem={g}
                      statusLog={periodData[g.id]?.statusLog ?? null}
                      creditLog={periodData[g.id]?.creditLog ?? null}
                      t={t}
                      colors={colors}
                      bfNet={periodData[g.id]?.bfNet ?? 0}
                    />
                  );
                }
                return (
                  <AggregateRow
                    key={g.id}
                    gem={g}
                    gemLogs={allLogs[g.id] ?? []}
                    fromDate={fromDate}
                    toDate={toDate}
                    t={t}
                    colors={colors}
                  />
                );
              })
          }
        </View>

        <Text style={[styles.footer, { color: colors.text.tertiary }]}>
          {t('rp.footer', { time: now.toLocaleString(locale) })}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: { padding: 20, gap: 4, borderBottomWidth: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginTop: 4 },
  backBtn: { fontSize: 15, marginBottom: 4 },
  headerTitle: { fontSize: 20, fontWeight: '800', letterSpacing: -0.5 },
  reportForDate: { fontSize: 13, fontWeight: '600', marginTop: 3 },
  generatedAt: { fontSize: 11, marginTop: 2 },
  pdfBtn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, alignItems: 'center', justifyContent: 'center', minWidth: 56, alignSelf: 'flex-start' },
  pdfBtnText: { color: '#000', fontWeight: '700', fontSize: 12 },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  // Financial Summary block (top of report)
  finBlock: { borderRadius: 14, borderWidth: 1, padding: 14, gap: 8 },
  finHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  finTitle: { fontSize: 16, fontWeight: '800' },
  periodBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1 },
  periodBtnText: { fontSize: 12, fontWeight: '700' },
  periodMenu: { borderRadius: 12, borderWidth: 1, paddingVertical: 4, gap: 0 },
  periodMenuItem: { paddingHorizontal: 14, paddingVertical: 10 },
  finSubtext: { fontSize: 11, fontStyle: 'italic' },
  finStatsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 6, marginTop: 4 },
  summaryBar: { flexDirection: 'row', gap: 8, paddingBottom: 4 },
  table: { borderRadius: 12, overflow: 'hidden', borderWidth: 1 },
  tableHeader: {},
  masterRow: { flexDirection: 'row', paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1 },
  headerCell: { fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, fontSize: 9 },
  emptyRow: { padding: 12, fontSize: 13 },
  footer: { fontSize: 11, textAlign: 'center', marginTop: 8 },
});
