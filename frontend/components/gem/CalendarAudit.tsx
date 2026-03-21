import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, Modal, TextInput, KeyboardAvoidingView,
  Platform, ScrollView, StyleSheet, Alert, ActivityIndicator
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, getDay, addMonths, subMonths, isBefore, isAfter } from 'date-fns';
import { useThemeColors } from '../../hooks/useThemeColors';
import { getLogsForRange, getLogsForGem, getAudit, upsertGemLog, upsertCreditLog, getLogCountForGem, deleteGemLogForDate, deleteStatusLogForDate, AuditEntry, GemLog } from '../../services/database';
import { formatTimestamp12h } from '../../utils/periodUtils';
import { roundCurrency, getCurrencySymbol, maskAmountInput, multiplyAndRound } from '../../utils/currency';
import { cancelGemNotification, scheduleGemNotification } from '../../services/alarmService';
import { getGem } from '../../services/database';
import { exportMonthlyCalendarPDF } from '../../services/gemExport';

interface Props {
  gemId: number;
  gemUuid?: string;
  gemName?: string;
  accent: string;
  gemFrequency?: string;
  gemFrequencyDetails?: string;
  defaultAmount?: number;
  defaultQuantity?: number;
  defaultPenaltyAmount?: number;
  defaultPenaltyQuantity?: number;
  unitLabel?: string;
  // Phase 13 — Universal Measurement
  isFinancial?: number;
  ch1Enabled?: number;
  ch1Label?: string;
  ch1Target?: number;
  ch2Enabled?: number;
  ch2Label?: string;
  ch2Target?: number;
}

type LogStatus = 'completed' | 'missed' | null;

/** Translate system-generated note messages stored as English in DB */
function translateSystemNote(notes: string, t: (k: string, opts?: any) => string): string {
  if (!notes) return notes;
  // "Gem edited & reactivated — Name"
  const reactivateMatch = notes.match(/^Gem edited & reactivated — (.+)$/);
  if (reactivateMatch) return t('ca.sys_reactivated', { name: reactivateMatch[1] });
  // "Created Active: Name | Freq: X | Alarm: Y" or just "Created Active: Name"
  const createdMatch = notes.match(/^Created [Aa]ctive:?\s*([^|]+?)(?:\s*\|.*)?$/);
  if (createdMatch) return t('ca.sys_created', { name: createdMatch[1].trim() });
  // "Deactivated: Name" or "Name — deactivated"
  const deactivateMatch = notes.match(/^Deactivated:?\s*(.*)$/) || notes.match(/^(.+) — deactivated$/i);
  if (deactivateMatch) return t('ca.sys_deactivated', { name: deactivateMatch[1] });
  return notes;
}

// High-contrast primary text color for maximum readability
const PRIMARY_TEXT = '#1A1A1A';

function padStart(n: number) { return String(n).padStart(2, '0'); }

export default function CalendarAudit({
  gemId, gemUuid, gemName, accent, gemFrequency, gemFrequencyDetails, defaultAmount,
  defaultQuantity = 1, defaultPenaltyAmount = 0, defaultPenaltyQuantity = 0, unitLabel = '',
  isFinancial = 1, ch1Enabled = 0, ch1Label = '', ch1Target = 0,
  ch2Enabled = 0, ch2Label = '', ch2Target = 0,
}: Props) {
  const colors = useThemeColors();
  const { t, i18n } = useTranslation();
  const today = new Date(new Date().setHours(12, 0, 0, 0));
  const [currentMonth, setCurrentMonth] = useState(today);
  const [logs, setLogs] = useState<GemLog[]>([]);
  const [allLogs, setAllLogs] = useState<GemLog[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [logCount, setLogCount] = useState(0);
  // Phase 15: gem legacy balances for rolling outstanding in month summary
  const [gemLegacyBalance, setGemLegacyBalance] = useState(0);
  const [gemLegacyCreditBalance, setGemLegacyCreditBalance] = useState(0);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [modalAmount, setModalAmount] = useState('');
  const [modalQuantity, setModalQuantity] = useState('');
  const [modalPenaltyAmount, setModalPenaltyAmount] = useState('');
  const [modalPenaltyQuantity, setModalPenaltyQuantity] = useState('');
  const [modalAdjustment, setModalAdjustment] = useState('0');
  const [modalNotes, setModalNotes] = useState('');
  const [modalStatus, setModalStatus] = useState<LogStatus>(null);
  // Phase 14 — credit ledger
  const [modalCredit, setModalCredit] = useState('');
  // Phase 13 — dual-channel measurement inputs
  const [modalVal1, setModalVal1] = useState('');
  const [modalVal2, setModalVal2] = useState('');

  const loadData = useCallback(async () => {
    const start = format(startOfMonth(currentMonth), 'yyyy-MM-dd');
    const end = format(endOfMonth(currentMonth), 'yyyy-MM-dd');
    const [l, a, allL, cnt, gemMeta] = await Promise.all([
      getLogsForRange(gemId, start, end),
      getAudit(gemId),
      getLogsForGem(gemId),
      getLogCountForGem(gemId),
      getGem(gemId),
    ]);
    setLogs(l);
    setAudit(a);
    setAllLogs(allL);
    setLogCount(cnt);
    if (gemMeta) {
      setGemLegacyBalance(gemMeta.legacy_balance ?? 0);
      setGemLegacyCreditBalance((gemMeta as any).legacy_credit_balance ?? 0);
    }
  }, [gemId, currentMonth]);

  useEffect(() => { loadData(); }, [loadData]);

  // Phase 15 — Split logs into status and credit maps for parallel display
  const statusMap: Record<string, GemLog> = {};
  const creditMap: Record<string, GemLog> = {};
  for (const l of logs) {
    if ((l.log_type ?? 'status') === 'credit') {
      creditMap[l.log_date] = l;
    } else {
      statusMap[l.log_date] = l;
    }
  }

  const days = eachDayOfInterval({ start: startOfMonth(currentMonth), end: endOfMonth(currentMonth) });
  const firstDow = getDay(days[0]);

  const openDay = (date: string) => {
    // Phase 15: separate status and credit entries for parallel logging
    const existing = logs.find(l => l.log_date === date && (l.log_type ?? 'status') !== 'credit');
    const existingCredit = logs.find(l => l.log_date === date && (l.log_type ?? 'status') === 'credit');
    const isSystemEntry = existing?.log_status === 'system';
    const existingStatus = isSystemEntry ? null : (existing?.log_status as LogStatus ?? null);
    // 'cleared' off-day transactions display with Clear button selected (null)
    const statusForModal: LogStatus = existingStatus === 'cleared' ? null : (existingStatus ?? 'completed');
    setSelectedDate(date);
    setModalStatus(statusForModal);
    setModalAdjustment(String(isSystemEntry ? 0 : (existing?.adjustment ?? 0)));
    setModalNotes(isSystemEntry ? '' : (existing?.notes ?? ''));
    const prefillPAmt = (!isSystemEntry && existing?.penalty_amount) ? String(existing.penalty_amount) : (defaultPenaltyAmount ? String(defaultPenaltyAmount) : '');
    const prefillPQty = (!isSystemEntry && existing?.penalty_quantity) ? String(existing.penalty_quantity) : (defaultPenaltyQuantity ? String(defaultPenaltyQuantity) : '');
    setModalPenaltyAmount(prefillPAmt);
    setModalPenaltyQuantity(prefillPQty);
    if (isSystemEntry || existingStatus === 'missed' || existingStatus === 'cleared') {
      setModalAmount('');
      setModalQuantity('');
    } else {
      setModalAmount(existing ? String(existing.amount) : (defaultAmount ? String(defaultAmount) : ''));
      setModalQuantity(String(existing?.quantity ?? defaultQuantity));
    }
    setModalVal1(!isSystemEntry && existing?.val1 != null && existing.val1 !== 0 ? String(existing.val1) : (ch1Enabled !== 0 && ch1Target ? String(ch1Target) : ''));
    setModalVal2(!isSystemEntry && existing?.val2 != null && existing.val2 !== 0 ? String(existing.val2) : (ch2Enabled !== 0 && ch2Target ? String(ch2Target) : ''));
    // Credit from the independent credit row (not the status row)
    setModalCredit(isSystemEntry ? '0' : String(existingCredit?.credit_amount ?? 0));
    setModalVisible(true);
  };

  // Expose openDay for external use (pencil button from dashboard)
  (CalendarAudit as any)._openDay = openDay;

  const saveLog = async () => {
    if (!selectedDate) return;
    const today = format(new Date(), 'yyyy-MM-dd');
    const nonFinancial = isFinancial === 0;
    const credit = parseFloat(modalCredit) || 0;

    if (modalStatus === null) {
      // Off-Day Transaction: if adjustment or notes provided → save as 'cleared' (contributes to net balance)
      // Otherwise → truly delete the log (no financial impact)
      const adj = roundCurrency(parseFloat(modalAdjustment) || 0);
      const notes = modalNotes.trim();
      if (adj !== 0 || notes) {
        // Off-Day Transaction: Base = 0, amount = adjustment (signed)
        await upsertGemLog(gemId, selectedDate, adj, modalNotes, 'cleared', 0, 0, 0, adj, 0, 0, 0);
        await upsertCreditLog(gemId, selectedDate, credit);
      } else if (credit !== 0) {
        // Credit only (no status data) — delete status row, keep credit
        await deleteStatusLogForDate(gemId, selectedDate);
        await upsertCreditLog(gemId, selectedDate, credit);
      } else {
        // No data at all — full delete (removes both status and credit rows)
        await deleteGemLogForDate(gemId, selectedDate);
      }
    } else if (nonFinancial) {
      if (modalStatus === 'missed') {
        await upsertGemLog(gemId, selectedDate, 0, 'No Reading Logged', 'missed', 0, 0, 0, 0, 0, 0, 0);
      } else {
        const v1 = parseFloat(modalVal1) || 0;
        const v2 = parseFloat(modalVal2) || 0;
        await upsertGemLog(gemId, selectedDate, 0, modalNotes, 'completed', 0, 0, 0, 0, v1, v2, 0);
      }
      await upsertCreditLog(gemId, selectedDate, credit); // independent parallel credit row
    } else if (modalStatus === 'missed') {
      // Signed values — formula: total = penalty × penQty + adjustment (penalty is a deduction/charge on missed days)
      const pAmt = roundCurrency(parseFloat(modalPenaltyAmount) || 0);
      const pQty = roundCurrency(parseFloat(modalPenaltyQuantity) || 0);
      const adj = roundCurrency(parseFloat(modalAdjustment) || 0);
      const totalAmount = roundCurrency(multiplyAndRound(pAmt, pQty) + adj);
      await upsertGemLog(gemId, selectedDate, totalAmount, modalNotes, 'missed', 0, pAmt, pQty, adj, 0, 0, 0);
      await upsertCreditLog(gemId, selectedDate, credit); // credit even on missed days
    } else {
      const amount = roundCurrency(parseFloat(modalAmount) || 0);
      const qty = roundCurrency(parseFloat(modalQuantity) || 0);
      const adj = roundCurrency(parseFloat(modalAdjustment) || 0);
      const totalAmount = roundCurrency(multiplyAndRound(amount, qty) + adj);
      await upsertGemLog(gemId, selectedDate, totalAmount, modalNotes, modalStatus, qty, 0, 0, adj, 0, 0, 0);
      await upsertCreditLog(gemId, selectedDate, credit); // independent parallel credit row
    }
    setModalVisible(false);
    loadData();
    // Reschedule notification if we just logged today
    if (selectedDate === today && gemUuid) {
      try {
        await cancelGemNotification(gemUuid);
        const freshGem = await getGem(gemId).catch(() => null);
        if (freshGem) await scheduleGemNotification(freshGem, modalStatus as 'completed' | 'missed');
      } catch {}
    }
  };

  const MAX_LOG_AMOUNT = 1_000_000_000;

  const handleModalAmountChange = (text: string) => {
    const cleaned = maskAmountInput(text);
    const num = parseFloat(cleaned) || 0;
    const capped = Math.abs(num) > MAX_LOG_AMOUNT ? (num < 0 ? String(-MAX_LOG_AMOUNT) : String(MAX_LOG_AMOUNT)) : cleaned;
    setModalAmount(capped);
    if (Math.abs(parseFloat(capped) || 0) > 0 && (parseFloat(modalQuantity) === 0 || modalQuantity === '')) {
      setModalQuantity('1');
    }
  };

  const handleModalQuantityChange = (text: string) => {
    const cleaned = maskAmountInput(text);
    const num = parseFloat(cleaned) || 0;
    const capped = Math.abs(num) > MAX_LOG_AMOUNT ? (num < 0 ? String(-MAX_LOG_AMOUNT) : String(MAX_LOG_AMOUNT)) : cleaned;
    setModalQuantity(capped);
    if (Math.abs(parseFloat(capped) || 0) > 0 && (parseFloat(modalAmount) === 0 || modalAmount === '')) {
      setModalAmount('1');
    }
  };

  const handleModalPenaltyAmountChange = (text: string) => {
    // Bidirectional: +ve = penalty/fine (adds to outstanding), -ve = reversal/credit (reduces outstanding)
    const cleaned = maskAmountInput(text);
    const num = parseFloat(cleaned) || 0;
    const capped = Math.abs(num) > MAX_LOG_AMOUNT ? (num < 0 ? String(-MAX_LOG_AMOUNT) : String(MAX_LOG_AMOUNT)) : cleaned;
    setModalPenaltyAmount(capped);
    if (Math.abs(parseFloat(capped) || 0) > 0 && (parseFloat(modalPenaltyQuantity) === 0 || modalPenaltyQuantity === '')) {
      setModalPenaltyQuantity('1');
    }
  };

  const handleModalPenaltyQuantityChange = (text: string) => {
    // Bidirectional quantity
    const cleaned = maskAmountInput(text);
    const num = parseFloat(cleaned) || 0;
    const capped = Math.abs(num) > MAX_LOG_AMOUNT ? (num < 0 ? String(-MAX_LOG_AMOUNT) : String(MAX_LOG_AMOUNT)) : cleaned;
    setModalPenaltyQuantity(capped);
    if (Math.abs(parseFloat(capped) || 0) > 0 && (parseFloat(modalPenaltyAmount) === 0 || modalPenaltyAmount === '')) {
      setModalPenaltyAmount('1');
    }
  };

  const handleModalAdjustmentChange = (text: string) => {
    // Bidirectional: +ve adds to cost amount, -ve reduces cost amount
    const cleaned = maskAmountInput(text);
    const num = parseFloat(cleaned) || 0;
    const capped = Math.abs(num) > MAX_LOG_AMOUNT ? (num < 0 ? String(-MAX_LOG_AMOUNT) : String(MAX_LOG_AMOUNT)) : cleaned;
    setModalAdjustment(capped);
  };

  const handleExportCalendar = async () => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth() + 1;
    const result = await exportMonthlyCalendarPDF(gemId, year, month);
    if (!result.success) {
      Alert.alert('Export Failed', result.message);
    }
  };

  // Calendar navigation bounds: ±1 month from current month
  const minMonth = subMonths(startOfMonth(today), 1);
  const maxMonth = addMonths(startOfMonth(today), 1);
  
  const canGoPrev = !isBefore(subMonths(startOfMonth(currentMonth), 1), subMonths(startOfMonth(today), 1));
  const canGoNext = !isAfter(addMonths(startOfMonth(currentMonth), 1), addMonths(startOfMonth(today), 1));

  const prevMonth = () => {
    if (canGoPrev) {
      setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1));
    }
  };
  const nextMonth = () => {
    if (canGoNext) {
      setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1));
    }
  };
  const isToday = (d: Date) => format(d, 'yyyy-MM-dd') === format(today, 'yyyy-MM-dd');
  const currencySymbol = getCurrencySymbol();

  const STATUS_COLOR: Record<string, string> = {
    completed: '#22C55E',
    missed: '#EF4444',
  };

  return (
    <View style={styles.container} testID="calendar-audit">
      {/* Calendar Header - HIGH CONTRAST */}
      <View style={styles.calHeader}>
        <TouchableOpacity 
          testID="prev-month-btn" 
          onPress={prevMonth} 
          style={[styles.navBtn, !canGoPrev && { opacity: 0.3 }]}
          disabled={!canGoPrev}
        >
          <Text style={[styles.navText, { color: colors.text.primary }]}>‹</Text>
        </TouchableOpacity>
        <Text style={[styles.monthLabel, { color: colors.text.primary }]}>
          {new Intl.DateTimeFormat(i18n.language, { month: 'long', year: 'numeric' }).format(currentMonth)}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TouchableOpacity
            testID="export-calendar-btn"
            style={[styles.bulkBtn, { backgroundColor: accent, borderColor: accent }]}
            onPress={handleExportCalendar}
          >
            <Text style={[styles.bulkBtnText, { color: '#000' }]}>{t('ca.export_btn')}</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            testID="next-month-btn" 
            onPress={nextMonth} 
            style={[styles.navBtn, !canGoNext && { opacity: 0.3 }]}
            disabled={!canGoNext}
          >
            <Text style={[styles.navText, { color: colors.text.primary }]}>›</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Day of week headers */}
      <View style={styles.dowRow}>
        {Array.from({ length: 7 }, (_, i) => {
          const d = new Date(2024, 0, 7 + i); // 2024-01-07 is Sunday
          return (
            <Text key={i} style={[styles.dowText, { color: colors.text.secondary, fontWeight: '700' }]}>
              {new Intl.DateTimeFormat(i18n.language, { weekday: 'narrow' }).format(d)}
            </Text>
          );
        })}
      </View>

      {/* Calendar Grid */}
      <View style={styles.grid}>
        {Array.from({ length: firstDow }).map((_, i) => (
          <View key={`empty-${i}`} style={styles.dayCell} />
        ))}
        {days.map(d => {
          const dateStr = format(d, 'yyyy-MM-dd');
          const statusEntry = statusMap[dateStr];
          const creditEntry = creditMap[dateStr];
          const statusColor = statusEntry ? STATUS_COLOR[statusEntry.log_status] : undefined;
          const hasCreditDot = creditEntry && Math.abs(creditEntry.credit_amount ?? 0) > 0;
          return (
            <TouchableOpacity
              key={dateStr}
              testID={`day-${dateStr}`}
              style={[
                styles.dayCell,
                isToday(d) && styles.todayCell,
                statusEntry && { borderColor: statusColor, borderWidth: 1.5 },
              ]}
              onPress={() => openDay(dateStr)}
            >
              <Text style={[styles.dayNum, { color: colors.text.primary }, isToday(d) && { color: accent, fontWeight: '700' }]}>
                {d.getDate()}
              </Text>
              {/* Side-by-side symbols: status + credit */}
              <View style={{ flexDirection: 'row', gap: 1, alignItems: 'center', justifyContent: 'center', marginTop: 0 }}>
                {statusEntry && statusEntry.log_status !== 'system' && statusEntry.log_status !== 'cleared' && (
                  <Text style={{ color: statusColor, fontSize: 7, fontWeight: '900', lineHeight: 8, includeFontPadding: false }}>
                    {statusEntry.log_status === 'completed' ? '✓' : '✗'}
                  </Text>
                )}
                {/* Off-day transaction indicator: show '+' for cleared entries with a non-zero amount */}
                {statusEntry && statusEntry.log_status === 'cleared' && Math.abs(statusEntry.amount ?? 0) > 0 && (
                  <Text style={{ color: '#60A5FA', fontSize: 8, fontWeight: '900', lineHeight: 8, includeFontPadding: false }}>+</Text>
                )}
                {hasCreditDot && (
                  <Text style={{ color: '#0891b2', fontSize: 9, fontWeight: '900', lineHeight: 8, includeFontPadding: false }}>●</Text>
                )}
              </View>
              {statusEntry && Math.abs(statusEntry.amount ?? 0) > 0 && (
                <Text style={[styles.dayAmt, { color: statusEntry.log_status === 'cleared' ? '#60A5FA' : (statusColor ?? accent) }]} numberOfLines={1}>
                  {currencySymbol}{Math.abs(statusEntry.amount) >= 1000 ? `${(Math.abs(statusEntry.amount) / 1000).toFixed(1)}k` : Math.abs(statusEntry.amount).toFixed(2)}
                  {(statusEntry.quantity ?? 0) > 0 ? ` · ${(statusEntry.quantity ?? 0) <= 99 ? (statusEntry.quantity ?? 0).toFixed(1) : '99+'}${unitLabel ? unitLabel.slice(0, 2) : ''}` : ''}
                </Text>
              )}
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Legend */}
      <View style={styles.legendRow}>
        <Text style={{ color: '#22C55E', fontSize: 13, fontWeight: '900' }}>✓</Text>
        <Text style={[styles.legendText, { color: colors.text.primary, fontWeight: '600' }]}>{t('ca.done')}</Text>
        <Text style={{ color: '#EF4444', fontSize: 13, fontWeight: '900', marginLeft: 12 }}>✗</Text>
        <Text style={[styles.legendText, { color: colors.text.primary, fontWeight: '600' }]}>{t('ca.missed')}</Text>
        <Text style={{ color: '#0891b2', fontSize: 13, fontWeight: '900', marginLeft: 12 }}>●</Text>
        <Text style={[styles.legendText, { color: '#0891b2', fontWeight: '600' }]}>{t('gn.label_credits_measurement')}</Text>
      </View>

      {/* ── Logs & History Feed ─────────────────────────────────────── */}
      {(() => {
        const currencySymbol = getCurrencySymbol();
        // Sort all logs newest first
        const sorted = [...allLogs].sort((a, b) => b.log_date.localeCompare(a.log_date));

        // Group by YYYY-MM
        const monthGroups: Record<string, GemLog[]> = {};
        for (const l of sorted) {
          const key = l.log_date.slice(0, 7);
          if (!monthGroups[key]) monthGroups[key] = [];
          monthGroups[key].push(l);
        }
        const monthKeys = Object.keys(monthGroups).sort((a, b) => b.localeCompare(a));

        return (
          <>
            {/* Logs & History header with Log Health counter */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
              <Text style={[styles.auditTitle, { color: colors.text.primary, fontWeight: '800', marginBottom: 0 }]}>{t('ca.logs_history')}</Text>
              <View testID="log-health-counter" style={{ backgroundColor: logCount >= 1000 ? '#EF444422' : '#22C55E22', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, borderColor: logCount >= 1000 ? '#EF444455' : '#22C55E55' }}>
                <Text style={{ color: logCount >= 1000 ? '#EF4444' : '#22C55E', fontSize: 11, fontWeight: '700' }}>
                  {t('ca.label_log_health')}: {logCount}/1,100
                </Text>
              </View>
            </View>
            {monthKeys.length === 0 && (
              <Text style={[styles.emptyText, { color: colors.text.secondary }]}>{t('ca.no_logs')}</Text>
            )}
            {monthKeys.map(monthKey => {
              // Only status rows for monthly stats (credit rows are parallel)
              const monthLogs = monthGroups[monthKey];
              const statusLogs = monthLogs.filter(l => (l.log_type ?? 'status') !== 'credit');
              const creditLogs = monthLogs.filter(l => (l.log_type ?? 'status') === 'credit');
              const doneCount = statusLogs.filter(l => l.log_status === 'completed').length;
              const missedCount = statusLogs.filter(l => l.log_status === 'missed').length;
              const totalAmt = roundCurrency(statusLogs.reduce((s, l) => s + (l.amount ?? 0), 0));
              // Monthly summary calculations
              const [yr, mo] = monthKey.split('-');
              const monthLabel = new Intl.DateTimeFormat(i18n.language, { month: 'long', year: 'numeric' }).format(new Date(Number(yr), Number(mo) - 1));
              // Rolling outstanding = legacy + all costs up to end of this month − legacy credit − all credits up to end of this month
              // Uses signed amounts so negative amounts (e.g., reversal/credit on a missed day) correctly reduce outstanding
              const monthEndStr = `${monthKey}-31`;
              const costsUpToMonth = allLogs.filter(l =>
                (l.log_type ?? 'status') !== 'credit' &&
                l.log_status !== 'system' &&
                (l.log_status === 'completed' || (l.log_status === 'missed' && (l.amount ?? 0) !== 0) || (l.log_status === 'cleared' && (l.amount ?? 0) !== 0)) &&
                l.log_date <= monthEndStr
              ).reduce((s, l) => s + (l.amount ?? 0), 0);
              const creditsUpToMonth = allLogs.filter(l => (l.log_type ?? 'status') === 'credit' && l.log_date <= monthEndStr).reduce((s, l) => s + (l.credit_amount ?? 0), 0);
              const rollingOutstanding = roundCurrency(gemLegacyBalance + costsUpToMonth - gemLegacyCreditBalance - creditsUpToMonth);
              const periodCreditsTotal = roundCurrency(creditLogs.reduce((s, l) => s + (l.credit_amount ?? 0), 0));

              // ── Measurement monthly stats ──────────────────────────────────
              const calcMed = (arr: number[]) => {
                if (!arr.length) return 0;
                const s = [...arr].sort((a, b) => a - b);
                return s.length % 2 === 0 ? (s[s.length/2-1] + s[s.length/2]) / 2 : s[Math.floor(s.length/2)];
              };
              const ch1ValsM = statusLogs.filter(l => l.log_status === 'completed' && (l.val1 ?? 0) !== 0).map(l => l.val1 ?? 0);
              const ch2ValsM = statusLogs.filter(l => l.log_status === 'completed' && (l.val2 ?? 0) !== 0).map(l => l.val2 ?? 0);
              const ch1MTotal = ch1ValsM.reduce((s, v) => s + v, 0);
              const ch1MAvg = ch1ValsM.length ? ch1MTotal / ch1ValsM.length : 0;
              const ch1MMed = calcMed(ch1ValsM);
              const ch2MTotal = ch2ValsM.reduce((s, v) => s + v, 0);
              const ch2MAvg = ch2ValsM.length ? ch2MTotal / ch2ValsM.length : 0;
              const ch2MMed = calcMed(ch2ValsM);

              return (
                <View key={monthKey} testID={`month-group-${monthKey}`}>
                  {/* Monthly summary card */}
                  <View style={[styles.monthCard, { backgroundColor: colors.bg.card, borderColor: colors.border.subtle }]}>
                    <Text style={[styles.monthCardTitle, { color: accent }]}>{monthLabel}</Text>
                    {/* Row 1: Done | Missed | Total Cost */}
                    <View style={styles.monthCardStats}>
                      <View style={styles.monthStat}>
                        <Text style={[styles.monthStatVal, { color: '#22C55E' }]}>{doneCount}</Text>
                        <Text style={[styles.monthStatLbl, { color: colors.text.tertiary }]}>{t('ca.month_done')}</Text>
                      </View>
                      <View style={styles.monthStat}>
                        <Text style={[styles.monthStatVal, { color: '#EF4444' }]}>{missedCount}</Text>
                        <Text style={[styles.monthStatLbl, { color: colors.text.tertiary }]}>{t('ca.month_missed')}</Text>
                      </View>
                      <View style={styles.monthStat}>
                        {isFinancial !== 0 ? (
                          <>
                            <Text style={[styles.monthStatVal, { color: colors.text.primary }]}>{currencySymbol}{Math.abs(totalAmt) >= 1000 ? `${(totalAmt / 1000).toFixed(1)}k` : totalAmt.toFixed(2)}</Text>
                            <Text style={[styles.monthStatLbl, { color: colors.text.tertiary }]}>{t('ca.month_total')}</Text>
                          </>
                        ) : (
                          <>
                            <Text style={[styles.monthStatVal, { color: colors.text.primary }]}>{statusLogs.filter(l => l.log_status === 'completed' && ((l.val1 ?? 0) > 0 || (l.val2 ?? 0) > 0)).length}</Text>
                            <Text style={[styles.monthStatLbl, { color: colors.text.tertiary }]}>{t('ca.readings_label')}</Text>
                          </>
                        )}
                      </View>
                    </View>
                    {/* Row 2: Period Credits | Rolling Outstanding (financial gems only) */}
                    {isFinancial !== 0 && (
                      <View style={[styles.monthCardStats, { marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: colors.border.subtle }]}>
                        <View style={styles.monthStat}>
                          <Text style={[styles.monthStatVal, { color: '#0891b2', fontSize: 14 }]}>
                            {periodCreditsTotal < 0 ? '-' : '+'}{currencySymbol}{Math.abs(periodCreditsTotal) >= 1000 ? `${(Math.abs(periodCreditsTotal) / 1000).toFixed(1)}k` : Math.abs(periodCreditsTotal).toFixed(2)}
                          </Text>
                          <Text style={[styles.monthStatLbl, { color: colors.text.tertiary }]}>{t('fa.label_credits')}</Text>
                        </View>
                        <View style={[styles.monthStat, { borderLeftWidth: 1, borderLeftColor: colors.border.subtle }]}>
                          <Text style={[styles.monthStatVal, { color: rollingOutstanding <= 0 ? '#22C55E' : '#F59E0B', fontSize: 14 }]}>
                            {rollingOutstanding < 0 ? '-' : ''}{currencySymbol}{Math.abs(rollingOutstanding) >= 1000 ? `${(Math.abs(rollingOutstanding) / 1000).toFixed(1)}k` : Math.abs(rollingOutstanding).toFixed(2)}
                          </Text>
                          <Text style={[styles.monthStatLbl, { color: colors.text.tertiary }]}>{t('ca.month_outstanding')}</Text>
                        </View>
                      </View>
                    )}
                    {/* Row 2+: Measurement monthly stats (non-financial gems) */}
                    {isFinancial === 0 && ch1Enabled !== 0 && ch1ValsM.length > 0 && (
                      <View style={[styles.monthCardStats, { marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: colors.border.subtle }]}>
                        <View style={styles.monthStat}>
                          <Text style={[styles.monthStatLbl, { color: '#22C55E', fontWeight: '700', marginBottom: 2 }]} numberOfLines={1}>{ch1Label || t('ca.channel_1_default')}</Text>
                          <Text style={[styles.monthStatVal, { color: '#22C55E', fontSize: 13 }]}>{ch1MTotal % 1 === 0 ? ch1MTotal : ch1MTotal.toFixed(2)}</Text>
                          <Text style={[styles.monthStatLbl, { color: colors.text.tertiary }]}>{t('ca.month_total')}</Text>
                        </View>
                        <View style={styles.monthStat}>
                          <Text style={[styles.monthStatLbl, { color: colors.text.tertiary, marginBottom: 2 }]}> </Text>
                          <Text style={[styles.monthStatVal, { color: '#22C55E', fontSize: 13 }]}>{ch1MAvg.toFixed(2)}</Text>
                          <Text style={[styles.monthStatLbl, { color: colors.text.tertiary }]}>{t('ca.meas_avg')}</Text>
                        </View>
                        <View style={styles.monthStat}>
                          <Text style={[styles.monthStatLbl, { color: colors.text.tertiary, marginBottom: 2 }]}> </Text>
                          <Text style={[styles.monthStatVal, { color: '#22C55E', fontSize: 13 }]}>{ch1MMed.toFixed(2)}</Text>
                          <Text style={[styles.monthStatLbl, { color: colors.text.tertiary }]}>{t('ca.meas_median')}</Text>
                        </View>
                      </View>
                    )}
                    {isFinancial === 0 && ch2Enabled !== 0 && ch2ValsM.length > 0 && (
                      <View style={[styles.monthCardStats, { marginTop: 4 }]}>
                        <View style={styles.monthStat}>
                          <Text style={[styles.monthStatLbl, { color: '#0891b2', fontWeight: '700', marginBottom: 2 }]} numberOfLines={1}>{ch2Label || t('ca.channel_2_default')}</Text>
                          <Text style={[styles.monthStatVal, { color: '#0891b2', fontSize: 13 }]}>{ch2MTotal % 1 === 0 ? ch2MTotal : ch2MTotal.toFixed(2)}</Text>
                          <Text style={[styles.monthStatLbl, { color: colors.text.tertiary }]}>{t('ca.month_total')}</Text>
                        </View>
                        <View style={styles.monthStat}>
                          <Text style={[styles.monthStatLbl, { color: colors.text.tertiary, marginBottom: 2 }]}> </Text>
                          <Text style={[styles.monthStatVal, { color: '#0891b2', fontSize: 13 }]}>{ch2MAvg.toFixed(2)}</Text>
                          <Text style={[styles.monthStatLbl, { color: colors.text.tertiary }]}>{t('ca.meas_avg')}</Text>
                        </View>
                        <View style={styles.monthStat}>
                          <Text style={[styles.monthStatLbl, { color: colors.text.tertiary, marginBottom: 2 }]}> </Text>
                          <Text style={[styles.monthStatVal, { color: '#0891b2', fontSize: 13 }]}>{ch2MMed.toFixed(2)}</Text>
                          <Text style={[styles.monthStatLbl, { color: colors.text.tertiary }]}>{t('ca.meas_median')}</Text>
                        </View>
                      </View>
                    )}
                    {isFinancial === 0 && ch1Enabled !== 0 && ch2Enabled === 0 && periodCreditsTotal !== 0 && (
                      <View style={[styles.monthCardStats, { marginTop: 4, paddingTop: 4, borderTopWidth: 1, borderTopColor: colors.border.subtle }]}>
                        <View style={[styles.monthStat, { flex: 1 }]}>
                          <Text style={[styles.monthStatVal, { color: '#0891b2', fontSize: 14 }]}>
                            {periodCreditsTotal < 0 ? '' : '+'}{periodCreditsTotal < 0 ? '-' : ''}{Math.abs(periodCreditsTotal).toFixed(2)}
                          </Text>
                          <Text style={[styles.monthStatLbl, { color: colors.text.tertiary }]}>{t('ca.meas_credits_total')}</Text>
                        </View>
                      </View>
                    )}
                  </View>

                  {/* All logs for this month — interleaved, sorted by log_date DESC (date chronology), then created_at DESC */}
                  {[...statusLogs, ...creditLogs]
                    .sort((a, b) => {
                      // Primary: actual log date descending (newest date first)
                      if (b.log_date !== a.log_date) return b.log_date.localeCompare(a.log_date);
                      // Secondary: within same date, most recently edited/created first
                      return (b.created_at ?? 0) - (a.created_at ?? 0);
                    })
                    .map(log => {
                      const isCredit = (log.log_type ?? 'status') === 'credit';
                      const [logYr, logMo, logDy] = log.log_date.split('-');
                      const logDateStr = new Date(Number(logYr), Number(logMo) - 1, Number(logDy)).toLocaleDateString(i18n.language, { month: 'short', day: 'numeric', year: 'numeric' });

                      // ── Credit row ──────────────────────────────────────────
                      if (isCredit) {
                        const creditAmt = log.credit_amount ?? 0;
                        const isNeg = creditAmt < 0;
                        return (
                          <View key={`cr-${log.id}`} style={[styles.logEntry, { borderLeftColor: '#0891b2', backgroundColor: '#0891b208' }]} testID={`log-entry-credit-${log.id}`}>
                            <View style={styles.logEntryTop}>
                              <View style={[styles.logBadge, { backgroundColor: '#0891b222', borderColor: '#0891b255' }]}>
                                <Text style={[styles.logBadgeText, { color: '#0891b2' }]}>● {t('ca.status_credit')}</Text>
                              </View>
                              <Text style={[styles.logDate, { color: colors.text.primary }]}>{logDateStr}</Text>
                              <Text style={[styles.logTimestamp, { color: colors.text.tertiary }]}>
                                {log.created_at ? formatTimestamp12h(log.created_at) : ''}
                              </Text>
                            </View>
                            <Text style={{ color: isNeg ? '#EF4444' : '#0891b2', fontSize: 15, fontWeight: '800', marginTop: 2 }}>
                              {isNeg ? '' : '+'}{isFinancial !== 0 ? currencySymbol : ''}{creditAmt < 0 ? '-' : ''}{Math.abs(creditAmt).toFixed(2)}
                            </Text>
                          </View>
                        );
                      }

                      // ── Status row ──────────────────────────────────────────
                      const isSystem = log.log_status === 'system';
                      const isDone = log.log_status === 'completed';
                      const isMissed = log.log_status === 'missed';
                      const isCleared = log.log_status === 'cleared';
                      const isClearedTxn = isCleared && Math.abs(log.amount ?? 0) > 0;
                      const statusColor = isSystem ? '#60A5FA' : isDone ? '#22C55E' : isMissed ? '#EF4444' : isClearedTxn ? '#60A5FA' : '#888';
                      // For missed entries: show adjustment inline — e.g. "✗ Missed (Adj: +₹1,500.00)"
                      const missedAdj = isMissed && isFinancial !== 0 ? Math.abs(log.adjustment ?? 0) : 0;
                      const clearedTxnAdj = isClearedTxn && isFinancial !== 0 ? Math.abs(log.adjustment ?? 0) : 0;
                      const statusLabel = isSystem ? t('ca.status_event') :
                        isDone ? `✓ ${t('ca.status_done')}` :
                        isMissed ? `✗ ${t('ca.status_missed')}${missedAdj > 0 ? ` (${t('ca.adj')}: +${currencySymbol}${missedAdj.toFixed(2)})` : ''}` :
                        isClearedTxn ? `— ${t('ca.off_day_txn')}${clearedTxnAdj > 0 ? ` (+${currencySymbol}${clearedTxnAdj.toFixed(2)})` : ''}` :
                        t('ca.status_cleared');

                      return (
                        <View key={log.id} style={[styles.logEntry, { borderLeftColor: statusColor, backgroundColor: isSystem ? statusColor + '10' : colors.bg.card }]} testID={`log-entry-${log.id}`}>
                          <View style={styles.logEntryTop}>
                            <View style={[styles.logBadge, { backgroundColor: statusColor + '22', borderColor: statusColor + '55' }]}>
                              <Text style={[styles.logBadgeText, { color: statusColor }]}>{statusLabel}</Text>
                            </View>
                            <Text style={[styles.logDate, { color: colors.text.primary }]}>{logDateStr}</Text>
                            <Text style={[styles.logTimestamp, { color: colors.text.tertiary }]}>
                              {log.created_at ? formatTimestamp12h(log.created_at) : ''}
                            </Text>
                          </View>
                          {!isSystem && (
                            <View style={{ marginTop: 2, gap: 2 }}>
                              {isFinancial === 0 ? (
                                /* Non-financial: show measurement channel values */
                                isDone ? (
                                  <View style={{ gap: 4 }}>
                                    {ch1Enabled !== 0 && ch1Label && (log.val1 ?? 0) !== 0 && (
                                      <View style={{ marginBottom: 2 }}>
                                        <Text style={{ color: colors.text.tertiary, fontSize: 10, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 }}>{ch1Label}</Text>
                                        <Text style={{ color: '#22C55E', fontSize: 14, fontWeight: '700' }}>
                                          {t('ca.meas_logged')}: {log.val1}{ch1Target ? `  ·  ${t('ca.meas_target')}: ${ch1Target}` : ''}
                                        </Text>
                                      </View>
                                    )}
                                    {ch2Enabled !== 0 && ch2Label && (log.val2 ?? 0) !== 0 && (
                                      <View>
                                        <Text style={{ color: colors.text.tertiary, fontSize: 10, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 }}>{ch2Label}</Text>
                                        <Text style={{ color: '#0891b2', fontSize: 14, fontWeight: '700' }}>
                                          {t('ca.meas_logged')}: {log.val2}{ch2Target ? `  ·  ${t('ca.meas_target')}: ${ch2Target}` : ''}
                                        </Text>
                                      </View>
                                    )}
                                    {((ch1Enabled !== 0 && ch1Label && (log.val1 ?? 0) === 0) || (!ch1Label)) && ((ch2Enabled === 0 || !ch2Label) || (log.val2 ?? 0) === 0) && (
                                      <Text style={{ color: colors.text.tertiary, fontSize: 13 }}>{t('ca.no_values')}</Text>
                                    )}
                                  </View>
                                ) : (
                                  <Text style={{ color: '#EF4444', fontSize: 13, fontWeight: '600' }}>{t('ca.no_reading_logged')}</Text>
                                )
                              ) : (
                                /* Financial: show amount */
                                <>
                                  {(isDone || (isMissed && Math.abs(log.amount ?? 0) > 0) || isClearedTxn) && (
                                    <Text style={{ color: isDone ? '#22C55E' : isClearedTxn ? '#60A5FA' : '#EF4444', fontSize: 15, fontWeight: '800' }}>
                                      {isClearedTxn ? '+' : ''}{currencySymbol}{Math.abs(roundCurrency(log.amount)).toFixed(2)}
                                    </Text>
                                  )}
                                  {isDone && (log.quantity ?? 0) > 0 && (
                                    <Text style={[styles.logMeta, { color: colors.text.secondary }]}>
                                      {(() => {
                                        const adj = log.adjustment ?? 0;
                                        const qty = log.quantity ?? 1;
                                        const base = qty > 0 ? roundCurrency((log.amount - adj) / qty) : 0;
                                        const parts = [`${currencySymbol}${base.toFixed(2)} × ${qty}`];
                                        if (adj !== 0) parts.push(`${adj > 0 ? '+' : ''}${currencySymbol}${Math.abs(adj).toFixed(2)} ${t('ca.adj')}`);
                                        return parts.join('  ');
                                      })()}
                                    </Text>
                                  )}
                                  {isMissed && Math.abs(log.amount ?? 0) > 0 && (
                                    <Text style={[styles.logMeta, { color: colors.text.secondary }]}>
                                      {(() => {
                                        const adj = log.adjustment ?? 0;
                                        const pAmt = log.penalty_amount ?? 0;
                                        const pQty = roundCurrency(log.penalty_quantity ?? 0);
                                        const parts: string[] = [];
                                        if (pAmt !== 0) parts.push(`${pAmt < 0 ? '-' : ''}${currencySymbol}${Math.abs(pAmt).toFixed(2)} × ${pQty}`);
                                        if (adj !== 0) parts.push(`${adj > 0 ? '+' : '-'}${currencySymbol}${Math.abs(adj).toFixed(2)} ${t('ca.adj')}`);
                                        return parts.length > 0 ? parts.join('  ') : `${currencySymbol}${Math.abs(log.amount).toFixed(2)}`;
                                      })()}
                                    </Text>
                                  )}
                                </>
                              )}
                            </View>
                          )}
                          {log.notes ? (
                            <Text style={[styles.logNotes, { color: isSystem ? statusColor : colors.text.tertiary }]}>
                              {isSystem ? translateSystemNote(log.notes, t) : `"${log.notes}"`}
                            </Text>
                          ) : null}
                        </View>
                      );
                    })
                  }
                </View>
              );
            })}
            {/* FIFO Disclaimer footnote — vault performance info */}
            <View testID="fifo-disclaimer" style={{ backgroundColor: colors.bg.card, borderRadius: 10, borderWidth: 1, borderColor: colors.border.subtle, marginTop: 12, marginHorizontal: 2, marginBottom: 8, paddingHorizontal: 14, paddingVertical: 10 }}>
              <Text style={{ color: colors.text.secondary, fontSize: 12, textAlign: 'center', lineHeight: 18 }}>
                {t('ca.info_fifo_disclaimer')}
              </Text>
            </View>

            {/* Change History (audit) */}
            <Text style={[styles.auditTitle, { color: colors.text.primary, fontWeight: '700', marginTop: 20 }]}>{t('ca.change_history')}</Text>
            {audit.length === 0 ? (
              <Text style={[styles.emptyText, { color: colors.text.secondary }]}>{t('ca.no_history')}</Text>
            ) : (
              audit.slice(0, 20).map(entry => (
                <View key={entry.id} style={[styles.auditRow, { borderBottomColor: colors.border.subtle }]} testID={`audit-${entry.id}`}>
                  <View style={[styles.auditDot, { backgroundColor: accent }]} />
                  <View style={styles.auditContent}>
                    <Text style={[styles.auditAction, { color: colors.text.primary, fontWeight: '800' }]}>
                      {t('ca.' + (entry.action || '').toLowerCase(), { defaultValue: (entry.action || 'UPDATED').toUpperCase() }).toUpperCase()}
                    </Text>
                    <Text style={[styles.auditDetails, { color: colors.text.primary, fontWeight: '500' }]}>{translateSystemNote(entry.details, t)}</Text>
                  </View>
                  <Text style={[styles.auditTime, { color: colors.text.secondary, fontWeight: '600' }]}>
                    {formatTimestamp12h(entry.timestamp)}
                  </Text>
                </View>
              ))
            )}
          </>
        );
      })()}

      {/* Log Modal with Tri-State Status */}
      <Modal visible={modalVisible} transparent animationType="slide" onRequestClose={() => { setModalVisible(false); setModalStatus(null); }}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <View style={styles.modalBg}>
            <View style={[styles.modalBox, { backgroundColor: colors.bg.tertiary, maxHeight: '87%' }]}>
              <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12 }}>
              {/* Match quick-log header: "Log Entry — [date]" + gem name */}
              <Text style={[styles.modalTitle, { color: colors.text.primary }]}>
                {t('ca.log_title')} — {selectedDate ? (() => {
                  const [y, m, d] = selectedDate.split('-');
                  return new Date(Number(y), Number(m) - 1, Number(d)).toLocaleDateString(i18n.language, { month: 'short', day: 'numeric', year: 'numeric' });
                })() : ''}
              </Text>
              {gemName ? (
                <Text style={[styles.gemNameLine, { color: colors.text.secondary }]}>
                  {t('ca.gem_prefix')}: <Text style={{ color: accent, fontWeight: '700' }}>{gemName}</Text>
                </Text>
              ) : null}

              {/* Tri-State Status Selector — high contrast fill */}
              <Text style={[styles.statusLabel, { color: colors.text.secondary }]}>{t('ca.status_label')}</Text>
              <View style={styles.statusRow} testID="log-status-row">
                {([
                  { key: null,        label: t('ca.clear'),  color: '#888',    bg: '#3F3F46' },
                  { key: 'completed', label: t('ca.done'),   color: '#22C55E', bg: '#22C55E' },
                  { key: 'missed',    label: t('ca.missed'), color: '#EF4444', bg: '#EF4444' },
                ] as const).map(({ key, label, color, bg }) => {
                  const isSelected = modalStatus === key;
                  return (
                    <TouchableOpacity
                      key={String(key)}
                      testID={`status-${key === null ? 'clear' : key === 'completed' ? 'done' : 'missed'}-btn`}
                      style={[
                        styles.statusBtn,
                        { borderColor: isSelected ? bg : color + '60' },
                        isSelected && { backgroundColor: bg },
                      ]}
                      onPress={() => setModalStatus(key as LogStatus)}
                    >
                      <Text style={[styles.statusBtnText, { color: isSelected ? '#fff' : color }]}>{label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Dynamic fields based on status */}
              {/* Non-financial measurement inputs */}
              {isFinancial === 0 && modalStatus === 'completed' && (
                <>
                  {ch1Enabled !== 0 && ch1Label && (
                    <>
                      <Text style={[styles.inputLabel, { color: colors.text.secondary }]}>{(ch1Label || 'Channel 1').toUpperCase()}</Text>
                      <TextInput
                        testID="log-val1-input"
                        style={[styles.input, { backgroundColor: colors.bg.card, borderColor: colors.accent, color: colors.text.primary }]}
                        placeholder={t('ca.enter_ph', { label: ch1Label })}
                        placeholderTextColor={colors.text.tertiary}
                        value={modalVal1}
                        onChangeText={v => {
                          const c = maskAmountInput(v);
                          const num = parseFloat(c) || 0;
                          const capped = Math.abs(num) > MAX_LOG_AMOUNT ? (num < 0 ? String(-MAX_LOG_AMOUNT) : String(MAX_LOG_AMOUNT)) : c;
                          setModalVal1(capped);
                        }}
                        keyboardType="numeric"
                      />
                    </>
                  )}
                  {ch2Enabled !== 0 && ch2Label && (
                    <>
                      <Text style={[styles.inputLabel, { color: '#0891b2' }]}>{(ch2Label || 'Channel 2').toUpperCase()}</Text>
                      <TextInput
                        testID="log-val2-input"
                        style={[styles.input, { backgroundColor: colors.bg.card, borderColor: '#0891b2', color: colors.text.primary }]}
                        placeholder={t('ca.enter_ph', { label: ch2Label })}
                        placeholderTextColor={colors.text.tertiary}
                        value={modalVal2}
                        onChangeText={v => {
                          const c = maskAmountInput(v);
                          const num = parseFloat(c) || 0;
                          const capped = Math.abs(num) > MAX_LOG_AMOUNT ? (num < 0 ? String(-MAX_LOG_AMOUNT) : String(MAX_LOG_AMOUNT)) : c;
                          setModalVal2(capped);
                        }}
                        keyboardType="numeric"
                      />
                    </>
                  )}
                </>
              )}
              {isFinancial === 0 && modalStatus === 'missed' && (
                <View style={{ backgroundColor: '#EF444412', borderRadius: 10, padding: 12, borderWidth: 1, borderColor: '#EF444430', marginBottom: 8 }}>
                  <Text style={{ color: '#EF4444', fontWeight: '700', textAlign: 'center' }}>{t('ca.no_reading_logged')}</Text>
                  <Text style={{ color: colors.text.tertiary, fontSize: 11, textAlign: 'center', marginTop: 4 }}>{t('ca.no_reading_desc')}</Text>
                </View>
              )}
              {/* Financial mode: amount/quantity inputs */}
              {isFinancial !== 0 && modalStatus === 'completed' && (
                <>
                  <Text style={[styles.inputLabel, { color: colors.text.secondary }]}>{t('ca.amount')}</Text>
                  <TextInput
                    testID="log-amount-input"
                    style={[styles.input, { backgroundColor: colors.bg.card, borderColor: colors.border.base, color: colors.text.primary }]}
                    placeholder={t('ca.amount')}
                    placeholderTextColor={colors.text.tertiary}
                    value={modalAmount}
                    onChangeText={handleModalAmountChange}
                    keyboardType="numeric"
                  />
                  <Text style={[styles.inputLabel, { color: colors.text.secondary }]}>{t('ca.quantity')} {unitLabel ? `(${unitLabel})` : ''}</Text>
                  <TextInput
                    testID="log-quantity-input"
                    style={[styles.input, { backgroundColor: colors.bg.card, borderColor: colors.border.base, color: colors.text.primary }]}
                    placeholder={t('ca.quantity')}
                    placeholderTextColor={colors.text.tertiary}
                    value={modalQuantity}
                    onChangeText={handleModalQuantityChange}
                    keyboardType="numeric"
                  />
                </>
              )}
              {isFinancial !== 0 && modalStatus === 'missed' && (
                <>
                  <Text style={[styles.inputLabel, { color: '#EF4444' }]}>{t('ca.penalty_amt')}</Text>
                  <TextInput
                    testID="log-penalty-amount-input"
                    style={[styles.input, { backgroundColor: colors.bg.card, borderColor: '#EF444440', color: '#EF4444' }]}
                    placeholder="100.00"
                    placeholderTextColor={colors.text.tertiary}
                    value={modalPenaltyAmount}
                    onChangeText={handleModalPenaltyAmountChange}
                    keyboardType="numeric"
                  />
                  <Text style={[styles.inputLabel, { color: '#EF4444' }]}>{t('ca.penalty_qty')} {unitLabel ? `(${unitLabel})` : ''}</Text>
                  <TextInput
                    testID="log-penalty-quantity-input"
                    style={[styles.input, { backgroundColor: colors.bg.card, borderColor: '#EF444440', color: colors.text.primary }]}
                    placeholder="1"
                    placeholderTextColor={colors.text.tertiary}
                    value={modalPenaltyQuantity}
                    onChangeText={handleModalPenaltyQuantityChange}
                    keyboardType="numeric"
                  />
                </>
              )}
              {/* Adjustment — financial mode: show for all statuses including Clear (off-day transactions) */}
              {isFinancial !== 0 && (
                <>
                  <Text style={[styles.inputLabel, { color: colors.text.secondary }]}>{t('ca.adjustment')}</Text>
                  <TextInput
                    testID="log-adjustment-input"
                    style={[styles.input, { backgroundColor: colors.bg.card, borderColor: colors.border.base, color: colors.text.primary }]}
                    placeholder="+0.00 or -0.00"
                    placeholderTextColor={colors.text.tertiary}
                    value={modalAdjustment}
                    onChangeText={handleModalAdjustmentChange}
                    keyboardType="numeric"
                  />
                </>
              )}
              {/* Credits — measurement gem — shown for all statuses including Clear */}
              {isFinancial === 0 && ch1Enabled !== 0 && ch2Enabled === 0 && (
                <>
                  <Text style={[styles.inputLabel, { color: '#0891b2', fontWeight: '700' }]}>{t('gn.label_credits_measurement')}</Text>
                  <TextInput
                    testID="log-credit-input"
                    style={[styles.input, { backgroundColor: '#0891b214', borderColor: '#0891b260', color: '#0891b2' }]}
                    placeholder="0.00"
                    placeholderTextColor="#0891b280"
                    value={modalCredit}
                    onChangeText={v => {
                      const c = maskAmountInput(v); // allow negative
                      const num = parseFloat(c) || 0;
                      const capped = Math.abs(num) > MAX_LOG_AMOUNT ? (num < 0 ? String(-MAX_LOG_AMOUNT) : String(MAX_LOG_AMOUNT)) : c;
                      setModalCredit(capped);
                    }}
                    keyboardType="numeric"
                  />
                </>
              )}
              {/* Credit Amount — financial gem — shown for all statuses including Clear */}
              {isFinancial !== 0 && (
                <>
                  <Text style={[styles.inputLabel, { color: '#0891b2', fontWeight: '700' }]}>{t('gn.label_credit_amount_financial')} ({getCurrencySymbol()})</Text>
                  <TextInput
                    testID="log-credit-input"
                    style={[styles.input, { backgroundColor: '#0891b214', borderColor: '#0891b260', color: '#0891b2' }]}
                    placeholder="0.00"
                    placeholderTextColor="#0891b280"
                    value={modalCredit}
                    onChangeText={v => {
                      const c = maskAmountInput(v); // allow negative
                      const num = parseFloat(c) || 0;
                      const capped = Math.abs(num) > MAX_LOG_AMOUNT ? (num < 0 ? String(-MAX_LOG_AMOUNT) : String(MAX_LOG_AMOUNT)) : c;
                      setModalCredit(capped);
                    }}
                    keyboardType="numeric"
                  />
                </>
              )}

              {/* Off-Day Transaction preview — shown when Clear is active and adjustment > 0 */}
              {isFinancial !== 0 && modalStatus === null && (() => {
                const adj = roundCurrency(Math.abs(parseFloat(modalAdjustment) || 0));
                const cr = parseFloat(modalCredit) || 0;
                if (adj === 0 && cr === 0) return null;
                return (
                  <View style={{ backgroundColor: '#60A5FA12', borderRadius: 10, padding: 12, borderWidth: 1, borderColor: '#60A5FA30' }}>
                    <Text style={{ color: colors.text.tertiary, fontSize: 11, fontWeight: '600', marginBottom: 4 }}>{t('ca.off_day_label')}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <Text style={{ color: colors.text.secondary, fontSize: 13 }}>
                        {adj > 0 ? `${t('ca.adjustment')}: +${currencySymbol}${adj.toFixed(2)}` : '—'}
                      </Text>
                      <Text style={{ color: '#60A5FA', fontSize: 17, fontWeight: '800' }}>= {currencySymbol}{adj.toFixed(2)}</Text>
                    </View>
                    <Text style={{ color: colors.text.tertiary, fontSize: 11, marginTop: 4 }}>{t('ca.off_day_hint')}</Text>
                  </View>
                );
              })()}
              {/* Live formula preview — Financial only */}
              {isFinancial !== 0 && modalStatus === 'completed' && (() => {
                const a = roundCurrency(parseFloat(modalAmount) || 0);
                const q = roundCurrency(parseFloat(modalQuantity) || 0);
                const adj = roundCurrency(parseFloat(modalAdjustment) || 0);
                const total = roundCurrency(multiplyAndRound(a, q) + adj);
                return (
                  <View style={{ backgroundColor: '#22C55E12', borderRadius: 10, padding: 12, borderWidth: 1, borderColor: '#22C55E30' }}>
                    <Text style={{ color: colors.text.tertiary, fontSize: 11, fontWeight: '600', marginBottom: 4 }}>{t('ca.calc_preview')}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <Text style={{ color: colors.text.secondary, fontSize: 13 }}>
                        {currencySymbol}{a.toFixed(2)} × {q} {adj !== 0 ? `${adj > 0 ? '+' : ''}${currencySymbol}${Math.abs(adj).toFixed(2)}` : ''}
                      </Text>
                      <Text style={{ color: '#22C55E', fontSize: 17, fontWeight: '800' }}>= {currencySymbol}{total.toFixed(2)}</Text>
                    </View>
                    <Text style={{ color: colors.text.tertiary, fontSize: 11, marginTop: 4 }}>{t('ca.calc_formula', { adj: adj !== 0 ? '+ Adj ' : '' })}</Text>
                  </View>
                );
              })()}
              {isFinancial !== 0 && modalStatus === 'missed' && (() => {
                const pA = roundCurrency(parseFloat(modalPenaltyAmount) || 0);
                const pQ = roundCurrency(parseFloat(modalPenaltyQuantity) || 0);
                const adj = roundCurrency(parseFloat(modalAdjustment) || 0);
                const total = roundCurrency(multiplyAndRound(pA, pQ) + adj);
                return (
                  <View style={{ backgroundColor: '#EF444412', borderRadius: 10, padding: 12, borderWidth: 1, borderColor: '#EF444430' }}>
                    <Text style={{ color: colors.text.tertiary, fontSize: 11, fontWeight: '600', marginBottom: 4 }}>{t('ca.penalty_preview')}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <Text style={{ color: colors.text.secondary, fontSize: 13 }}>
                        {pA !== 0 ? `${pA < 0 ? '-' : ''}${currencySymbol}${Math.abs(pA).toFixed(2)} × ${pQ}` : ''}{pA !== 0 && adj !== 0 ? '  ' : ''}{adj !== 0 ? `${adj > 0 ? '+' : '-'}${currencySymbol}${Math.abs(adj).toFixed(2)} ${t('ca.adj')}` : ''}{pA === 0 && adj === 0 ? '—' : ''}
                      </Text>
                      <Text style={{ color: '#EF4444', fontSize: 17, fontWeight: '800' }}>= {total < 0 ? '-' : ''}{currencySymbol}{Math.abs(total).toFixed(2)}</Text>
                    </View>
                    <Text style={{ color: colors.text.tertiary, fontSize: 11, marginTop: 4 }}>{t('ca.penalty_formula', { adj: adj !== 0 ? '+ Adj ' : '' })}</Text>
                  </View>
                );
              })()}
              <TextInput
                testID="log-notes-input"
                style={[styles.input, { backgroundColor: colors.bg.card, borderColor: colors.border.base, color: colors.text.primary }]}
                placeholder={t('ca.notes')}
                placeholderTextColor={colors.text.tertiary}
                value={modalNotes}
                onChangeText={setModalNotes}
                maxLength={30}
              />
              <View style={styles.modalBtns}>
                <TouchableOpacity testID="cancel-log-btn" style={[styles.cancelBtn, { backgroundColor: colors.bg.card }]} onPress={() => setModalVisible(false)}>
                  <Text style={[styles.cancelBtnText, { color: colors.text.secondary }]}>{t('ca.cancel')}</Text>
                </TouchableOpacity>
                <TouchableOpacity testID="save-log-btn" style={[styles.saveBtn, { backgroundColor: accent }]} onPress={saveLog}>
                  <Text style={styles.saveBtnText}>{t('ca.save')}</Text>
                </TouchableOpacity>
              </View>
              </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12 },
  calHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  navBtn: { padding: 8 },
  navText: { fontSize: 24, fontWeight: '300' },
  monthLabel: { fontSize: 16, fontWeight: '800' },
  dowRow: { flexDirection: 'row' },
  dowText: { flex: 1, textAlign: 'center', fontSize: 11, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: {
    width: `${100 / 7}%`, aspectRatio: 1, alignItems: 'center', justifyContent: 'center',
    borderRadius: 8, padding: 2,
  },
  todayCell: { backgroundColor: 'rgba(255,255,255,0.08)' },
  dayNum: { fontSize: 12, fontWeight: '500' },
  statusDot: { width: 5, height: 5, borderRadius: 3, marginTop: 1 },
  creditDot: { width: 5, height: 5, borderRadius: 3, marginTop: 1, backgroundColor: '#0891b2' },
  dayAmt: { fontSize: 7, fontWeight: '700', marginTop: 1 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 11 },
  auditTitle: { fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, marginTop: 8 },
  emptyText: { fontSize: 13 },
  auditRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 8, borderBottomWidth: 1 },
  auditDot: { width: 6, height: 6, borderRadius: 3, marginTop: 5 },
  auditContent: { flex: 1 },
  auditAction: { fontSize: 11, letterSpacing: 0.5 },
  auditDetails: { fontSize: 12, marginTop: 1 },
  auditTime: { fontSize: 10 },
  // Monthly summary
  monthCard: { borderRadius: 10, borderWidth: 1, padding: 12, marginBottom: 8, gap: 8 },
  monthCardTitle: { fontSize: 13, fontWeight: '800', letterSpacing: 0.3 },
  monthCardStats: { flexDirection: 'row', gap: 20 },
  monthStat: { alignItems: 'center', gap: 2 },
  monthStatVal: { fontSize: 18, fontWeight: '800' },
  monthStatLbl: { fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.5 },
  // Log entry card
  logEntry: { borderLeftWidth: 3, borderRadius: 8, padding: 10, marginBottom: 6, gap: 4 },
  logEntryTop: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  logBadge: { borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2, borderWidth: 1 },
  logBadgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  logDate: { fontSize: 13, fontWeight: '700', flex: 1 },
  logTimestamp: { fontSize: 10 },
  logMeta: { fontSize: 12, fontWeight: '600' },
  logNotes: { fontSize: 12, fontStyle: 'italic' },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'flex-end' },
  modalBox: { borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 24, gap: 12 },
  gemNameLine: { fontSize: 13 },
  modalTitle: { fontSize: 16, fontWeight: '700' },
  statusLabel: { fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.8 },
  statusRow: { flexDirection: 'row', gap: 8 },
  statusBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center', borderWidth: 1.5, borderColor: '#444' },
  statusBtnActive: { borderWidth: 2 },
  statusBtnText: { fontSize: 13, fontWeight: '700' },
  input: {
    borderRadius: 10,
    paddingHorizontal: 14, paddingVertical: 12,
    fontSize: 15, borderWidth: 1,
  },
  inputLabel: { fontSize: 11, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: -6 },
  modalBtns: { flexDirection: 'row', gap: 10, marginTop: 4 },
  cancelBtn: { flex: 1, borderRadius: 10, paddingVertical: 13, alignItems: 'center' },
  cancelBtnText: { fontWeight: '600' },
  saveBtn: { flex: 1, borderRadius: 10, paddingVertical: 13, alignItems: 'center' },
  saveBtnText: { color: '#000', fontWeight: '700' },
  bulkBtn: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  bulkBtnText: { fontSize: 11, fontWeight: '700' },
  bulkDesc: { fontSize: 12, lineHeight: 17, marginBottom: 4 },
});
