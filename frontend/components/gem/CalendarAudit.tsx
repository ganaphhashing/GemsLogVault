import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, Modal, TextInput, KeyboardAvoidingView,
  Platform, ScrollView, StyleSheet, Alert, ActivityIndicator, Keyboard
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, getDay, addMonths, subMonths, isBefore, isAfter } from 'date-fns';
import { useThemeColors } from '../../hooks/useThemeColors';
import { getLogsForRange, getLogsForGem, getAudit, upsertGemLog, upsertCreditLog, getLogCountForGem, deleteGemLogForDate, deleteStatusLogForDate, AuditEntry, GemLog } from '../../services/database';
import { formatTimestamp12h } from '../../utils/periodUtils';
import { roundCurrency, getCurrencySymbol, maskAmountInput, multiplyAndRound } from '../../utils/currency';
import { cancelGemNotification, scheduleGemNotification } from '../../services/alarmService';
import { getGem } from '../../services/database';
import { exportMonthlyCalendarPDF } from '../../services/gemExport';
import { isDateSkipped } from '../../utils/scheduleUtils';

interface Props {
  gemId: number;
  gemUuid?: string;
  gemName?: string;
  accent: string;
  gemFrequency?: string;
  gemFrequencyType?: string;
  gemFrequencyDetails?: string;
  defaultAmount?: number;
  defaultQuantity?: number;
  defaultPenaltyAmount?: number;
  defaultPenaltyQuantity?: number;
  unitLabel?: string;
  gemStartDate?: string;
  gemSkipWeekdays?: string;
  gemSkipOccurrences?: string;
  // Phase 13 — Universal Measurement
  isFinancial?: number;
  ch1Enabled?: number;
  ch1Label?: string;
  ch1Target?: number;
  ch2Enabled?: number;
  ch2Label?: string;
  ch2Target?: number;
  // Phase 28 — Step Tracker
  isStepTracker?: number;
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
  gemId, gemUuid, gemName, accent, gemFrequency, gemFrequencyType, gemFrequencyDetails, defaultAmount,
  defaultQuantity = 1, defaultPenaltyAmount = 0, defaultPenaltyQuantity = 0, unitLabel = '',
  isFinancial = 1, ch1Enabled = 0, ch1Label = '', ch1Target = 0,
  ch2Enabled = 0, ch2Label = '', ch2Target = 0,
  gemSkipWeekdays = '[]', gemSkipOccurrences = '{}', gemStartDate = '',
  isStepTracker = 0,
}: Props) {
  const colors = useThemeColors();
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  // Keyboard-aware lift — guarantees Save/Cancel clear Android gesture-nav bar
  // when keyboard is hidden (useSafeAreaInsets returns 0 inside Modals).
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => { showSub.remove(); hideSub.remove(); };
  }, []);
  const modalBottomLift = keyboardVisible
    ? Math.max(insets.bottom, 16)
    : Math.max(insets.bottom + 16, 64);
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
  const [modalPrevBalance, setModalPrevBalance] = useState(0); // running balance before selected date
  const [modalNoLogQty, setModalNoLogQty] = useState('1'); // ±Quantity for No Log mode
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
      // Prefer done/missed status over system-event logs for the same date.
      // When a gem is edited & reactivated it creates a 'system' log on the same
      // day as a real status log — the real status must win in the calendar display.
      const existing = statusMap[l.log_date];
      if (!existing || existing.log_status === 'system') {
        statusMap[l.log_date] = l;
      }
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
    setModalNoLogQty(existingStatus === 'cleared' ? String(existing?.quantity || 1) : '1');
    setModalNotes(isSystemEntry ? '' : (existing?.notes ?? ''));
    // Auto-populate ±Amount/±Quantity from gem defaults for fresh entries
    const prefillPAmt = (!isSystemEntry && existing?.penalty_amount) ? String(existing.penalty_amount) : (defaultPenaltyAmount ? String(defaultPenaltyAmount) : '');
    const prefillPQty = (!isSystemEntry && existing?.penalty_quantity) ? String(existing.penalty_quantity) : (defaultPenaltyQuantity ? String(defaultPenaltyQuantity) : '');
    setModalPenaltyAmount(prefillPAmt);
    setModalPenaltyQuantity(prefillPQty || '1');
    if (isSystemEntry || existingStatus === 'missed' || existingStatus === 'cleared') {
      setModalAmount(existingStatus === 'missed' ? '' : '');
      setModalQuantity('');
    } else {
      // Done mode: auto-populate from gem default amount/qty.
      // ⚠️ DB stores `amount` = TOTAL (unit × qty). Reconstruct unit price
      // = existing.amount / existing.quantity so the Amount input shows the
      // per-unit price, NOT the multiplied total. Without this, re-opening
      // a log with qty>1 loads the total into Amount → on next save it's
      // multiplied by qty AGAIN (recursive inflation: 60 → 120 → 240 → …).
      if (existing) {
        const storedTotal = existing.amount ?? 0;
        const storedQty = existing.quantity ?? defaultQuantity ?? 1;
        const unitAmt = storedQty > 0 ? storedTotal / storedQty : storedTotal;
        setModalAmount(String(roundCurrency(unitAmt)));
        setModalQuantity(String(storedQty));
      } else {
        setModalAmount(defaultAmount ? String(defaultAmount) : '');
        setModalQuantity(String(defaultQuantity));
      }
    }
    setModalVal1(!isSystemEntry && existing?.val1 != null && existing.val1 !== 0 ? String(existing.val1) : (ch1Enabled !== 0 && ch1Target ? String(ch1Target) : ''));
    setModalVal2(!isSystemEntry && existing?.val2 != null && existing.val2 !== 0 ? String(existing.val2) : (ch2Enabled !== 0 && ch2Target ? String(ch2Target) : ''));
    // Credit from the independent credit row (not the status row)
    setModalCredit(isSystemEntry ? '0' : String(existingCredit?.credit_amount ?? 0));
    // Compute running Net Balance before this date (for modal preview carry-forward)
    const prevCredits = allLogs
      .filter(l => (l.log_type ?? 'status') === 'credit' && l.log_date < date)
      .reduce((s, l) => s + (l.credit_amount ?? 0), 0);
    const prevCosts = allLogs
      .filter(l => (l.log_type ?? 'status') !== 'credit' && l.log_status !== 'system' && l.log_date < date)
      .reduce((s, l) => s + (l.amount ?? 0), 0);
    setModalPrevBalance(roundCurrency((gemLegacyCreditBalance ?? 0) + prevCredits - (gemLegacyBalance ?? 0) - prevCosts));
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
      // No Log Transaction: ±Amount × ±Qty (if non-zero) → save as 'cleared'
      const unitAmt = roundCurrency(parseFloat(modalAdjustment) || 0);
      const noLogQty = roundCurrency(parseFloat(modalNoLogQty) || 1);
      const noLogTotal = roundCurrency(multiplyAndRound(unitAmt, noLogQty));
      const notes = modalNotes.trim();
      if (noLogTotal !== 0 || notes) {
        // No Log Transaction: saves as 'cleared', contributes to Total Amount / Net Balance
        await upsertGemLog(gemId, selectedDate, noLogTotal, modalNotes, 'cleared', noLogQty, 0, 0, unitAmt, 0, 0, 0);
        await upsertCreditLog(gemId, selectedDate, credit);
      } else if (credit !== 0) {
        await deleteStatusLogForDate(gemId, selectedDate);
        await upsertCreditLog(gemId, selectedDate, credit);
      } else {
        await deleteGemLogForDate(gemId, selectedDate);
      }
    } else if (nonFinancial) {
      if (modalStatus === 'missed') {
        // ⚠️ Save user-entered notes verbatim. The display layer falls back to
        // localized "No Reading Logged" only when notes is empty.
        await upsertGemLog(gemId, selectedDate, 0, modalNotes, 'missed', 0, 0, 0, 0, 0, 0, 0);
      } else {
        const v1 = parseFloat(modalVal1) || 0;
        const v2 = parseFloat(modalVal2) || 0;
        await upsertGemLog(gemId, selectedDate, 0, modalNotes, 'completed', 0, 0, 0, 0, v1, v2, 0);
      }
      await upsertCreditLog(gemId, selectedDate, credit);
    } else if (modalStatus === 'missed') {
      // Missed: ±Amount × ±Qty — adjustment removed from formula
      const pAmt = roundCurrency(parseFloat(modalPenaltyAmount) || 0);
      const pQty = roundCurrency(parseFloat(modalPenaltyQuantity) || 1);
      const totalAmount = roundCurrency(multiplyAndRound(pAmt, pQty));
      await upsertGemLog(gemId, selectedDate, totalAmount, modalNotes, 'missed', 0, pAmt, pQty, 0, 0, 0, 0);
      await upsertCreditLog(gemId, selectedDate, credit);
    } else {
      // Done: ±Amount × ±Qty — adjustment removed from formula
      const amount = roundCurrency(parseFloat(modalAmount) || 0);
      const qty = roundCurrency(parseFloat(modalQuantity) || 1);
      const totalAmount = roundCurrency(multiplyAndRound(amount, qty));
      await upsertGemLog(gemId, selectedDate, totalAmount, modalNotes, modalStatus, qty, 0, 0, 0, 0, 0, 0);
      await upsertCreditLog(gemId, selectedDate, credit);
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
  // Credit input is only available for financial gems and ch1-only single-channel measurement gems.
  // Dual-channel and ch2-only measurement gems have NO credit input option.
  const gemHasCreditOption = isFinancial !== 0
    || (ch1Enabled !== 0 && (ch2Enabled === 0 || !ch2Label));  // ch1-only

  const STATUS_COLOR: Record<string, string> = {
    completed: '#22C55E',
    missed: '#EF4444',
  };

  return (
    <View style={styles.container} testID="calendar-audit">
      {/* Step Tracker Banner — disable all manual logging */}
      {isStepTracker === 1 && (
        <View testID="step-tracker-banner" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#10B981' + '15', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: '#10B981' + '40', marginBottom: 4 }}>
          <MaterialCommunityIcons name="shoe-print" size={20} color="#10B981" />
          <Text style={{ flex: 1, fontSize: 13, color: '#10B981', fontWeight: '600', lineHeight: 18 }}>
            Manual logging is disabled for Step Tracker gems. Steps are logged automatically via the pedometer sensor.
          </Text>
        </View>
      )}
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
          // Phase 26 — Skip Logic: check if this date is a "skipped" day
          const skipped = !statusEntry && isDateSkipped(dateStr, {
            frequency_type: gemFrequencyType,
            skip_weekdays: gemSkipWeekdays,
            skip_occurrences: gemSkipOccurrences,
          });
          return (
            <TouchableOpacity
              key={dateStr}
              testID={`day-${dateStr}`}
              style={[
                styles.dayCell,
                isToday(d) && styles.todayCell,
                statusEntry && { borderColor: statusColor, borderWidth: 1.5 },
                skipped && !statusEntry && { borderColor: '#9CA3AF', borderWidth: 1, borderStyle: 'dashed' },
              ]}
              onPress={() => { if (!isStepTracker) openDay(dateStr); }}
              disabled={!!isStepTracker}
            >
              <Text style={[styles.dayNum, { color: colors.text.primary }, isToday(d) && { color: accent, fontWeight: '700' }]}>
                {d.getDate()}
              </Text>
              {/* Side-by-side symbols: status + credit.
                  For Step Tracker gems we never render "missed" ✗ marks —
                  step gems count continuously, there is no concept of "missed". */}
              <View style={{ flexDirection: 'row', gap: 1, alignItems: 'center', justifyContent: 'center', marginTop: 0 }}>
                {statusEntry && statusEntry.log_status !== 'system' && statusEntry.log_status !== 'cleared'
                  && !(isStepTracker && statusEntry.log_status === 'missed') && (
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
                {/* Skip indicator — "–" dash on skipped days with no log */}
                {skipped && (
                  <Text style={{ color: '#9CA3AF', fontSize: 9, fontWeight: '700', lineHeight: 8, includeFontPadding: false }}>—</Text>
                )}
              </View>
              {statusEntry && Math.abs(statusEntry.amount ?? 0) > 0 && (
                <Text style={[styles.dayAmt, { color: (statusEntry.amount ?? 0) > 0 ? '#22C55E' : '#EF4444' }]} numberOfLines={1}>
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
        {gemHasCreditOption && (
          <>
            <Text style={{ color: '#0891b2', fontSize: 13, fontWeight: '900', marginLeft: 12 }}>●</Text>
            <Text style={[styles.legendText, { color: '#0891b2', fontWeight: '600' }]}>{t('gn.label_credits_measurement')}</Text>
          </>
        )}
        <Text style={{ color: '#9CA3AF', fontSize: 13, fontWeight: '900', marginLeft: 12 }}>—</Text>
        <Text style={[styles.legendText, { color: colors.text.tertiary, fontWeight: '600' }]}>{t('ca.skip_label', { defaultValue: 'Skip' })}</Text>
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

        // ── Gem-level channel geometry (fixed per gem, computed once) ──────
        const ch1Only = ch1Enabled !== 0 && (ch2Enabled === 0 || !ch2Label);
        const ch2Only = ch2Enabled !== 0 && !!ch2Label && (ch1Enabled === 0 || !ch1Label);
        const isSingleChannel = ch1Only || ch2Only;
        const isDualChannel = ch1Enabled !== 0 && ch2Enabled !== 0 && !!ch1Label && !!ch2Label;
        // Active single-channel helpers: label and value selector
        const singleChLabel = ch2Only ? ch2Label : ch1Label;
        const getSingleVal = (l: any): number => ch2Only ? (l.val2 ?? 0) : (l.val1 ?? 0);

        // ── Gem Life-to-Date totals (all logs, all time, computed once) ────
        const lifeLogTotal = isFinancial !== 0
          ? allLogs.filter(l => (l.log_type ?? 'status') !== 'credit' && (l.log_status === 'completed' || ((l.log_status === 'missed' || l.log_status === 'cleared') && (l.amount ?? 0) !== 0))).reduce((s, l) => s + (l.amount ?? 0), 0)
          : allLogs.filter(l => (l.log_type ?? 'status') !== 'credit' && l.log_status === 'completed').reduce((s, l) => s + getSingleVal(l), 0);
        const lifeCredits = allLogs
          .filter(l => (l.log_type ?? 'status') === 'credit')
          .reduce((s, l) => s + ((l.credit_amount ?? l.amount ?? 0)), 0);
        const lifeCh2Total = isDualChannel
          ? allLogs.filter(l => (l.log_type ?? 'status') !== 'credit' && l.log_status === 'completed').reduce((s, l) => s + (l.val2 ?? 0), 0)
          : 0;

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
            {/* ── Global Gem Life-to-Date Total Strip (rendered once below "Logs & History") ── */}
            {monthKeys.length > 0 && (lifeLogTotal !== 0 || lifeCredits !== 0 || lifeCh2Total !== 0) && (
              <View testID="life-total-strip" style={{ backgroundColor: colors.bg.card, borderRadius: 10, marginBottom: 10, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1.5, borderColor: accent + '40', flexDirection: 'row', flexWrap: 'wrap', gap: 4, justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ color: colors.text.tertiary, fontSize: 10, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6, marginRight: 4 }}>
                  {t('ca.life_total')} ·
                </Text>
                {isFinancial !== 0 ? (
                  <>
                    <Text style={{ color: '#22C55E', fontSize: 12, fontWeight: '700' }}>
                      {currencySymbol}{Math.abs(lifeLogTotal) >= 1000 ? `${(lifeLogTotal / 1000).toFixed(1)}k` : lifeLogTotal.toFixed(2)}
                    </Text>
                    {lifeCredits > 0 && (
                      <Text style={{ color: '#0891b2', fontSize: 12, fontWeight: '700' }}>
                        {t('ca.life_credits')}: +{currencySymbol}{lifeCredits >= 1000 ? `${(lifeCredits / 1000).toFixed(1)}k` : lifeCredits.toFixed(2)}
                      </Text>
                    )}
                  </>
                ) : isDualChannel ? (
                  <>
                    <Text style={{ color: '#22C55E', fontSize: 12, fontWeight: '700' }}>
                      {ch1Label}: {lifeLogTotal % 1 === 0 ? String(lifeLogTotal) : lifeLogTotal.toFixed(2)}
                    </Text>
                    {lifeCh2Total !== 0 && (
                      <Text style={{ color: '#0891b2', fontSize: 12, fontWeight: '700' }}>
                        {ch2Label}: {lifeCh2Total % 1 === 0 ? String(lifeCh2Total) : lifeCh2Total.toFixed(2)}
                      </Text>
                    )}
                  </>
                ) : (
                  // Single-channel measurement: gross logged total + credits (net is already in monthly summary)
                  <>
                    <Text style={{ color: '#22C55E', fontSize: 12, fontWeight: '700' }}>
                      {singleChLabel}: {lifeLogTotal % 1 === 0 ? String(lifeLogTotal) : lifeLogTotal.toFixed(2)}
                    </Text>
                    {lifeCredits !== 0 && (
                      <Text style={{ color: '#0891b2', fontSize: 12, fontWeight: '700' }}>
                        {t('ca.life_credits')}: {lifeCredits >= 0 ? '+' : ''}{lifeCredits % 1 === 0 ? String(lifeCredits) : lifeCredits.toFixed(2)}
                      </Text>
                    )}
                  </>
                )}
              </View>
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

              // ── Running cumulative Net Balance per log entry ──────────────────
              // Starting balance = all prior credits − all prior costs + legacy adjustment
              const monthStartStr = `${yr}-${mo}-01`;
              const credsBefore = allLogs
                .filter(l => (l.log_type ?? 'status') === 'credit' && l.log_date < monthStartStr)
                .reduce((s, l) => s + (l.credit_amount ?? 0), 0);
              const costsBefore = allLogs
                .filter(l =>
                  (l.log_type ?? 'status') !== 'credit' &&
                  l.log_status !== 'system' &&
                  l.log_date < monthStartStr
                )
                .reduce((s, l) => s + (l.amount ?? 0), 0);
              const startNetBalance = roundCurrency(
                (gemLegacyCreditBalance ?? 0) + credsBefore - (gemLegacyBalance ?? 0) - costsBefore
              );
              // Sort chronologically: credits applied BEFORE status costs for same day
              // This ensures each done/missed entry's net balance reflects credit already applied
              // Display sort (below) is the opposite: done/missed shown on top, credit on bottom
              const chronoLogs = [...monthLogs].sort((a, b) => {
                const dc = a.log_date.localeCompare(b.log_date);
                if (dc !== 0) return dc;
                const aIsCredit = (a.log_type ?? 'status') === 'credit';
                const bIsCredit = (b.log_type ?? 'status') === 'credit';
                if (aIsCredit && !bIsCredit) return -1; // credit processed first
                if (!aIsCredit && bIsCredit) return 1;  // done/missed processed second
                return 0;
              });
              let runningNet = startNetBalance;
              const netBalByLogId: Record<number, number> = {};
              for (const clog of chronoLogs) {
                if ((clog.log_type ?? 'status') === 'credit') {
                  runningNet = roundCurrency(runningNet + (clog.credit_amount ?? 0));
                } else if (clog.log_status !== 'system') {
                  runningNet = roundCurrency(runningNet - (clog.amount ?? 0));
                }
                netBalByLogId[clog.id] = runningNet;
              }

              // ── Measurement monthly stats (uses gem-level isSingleChannel/isDualChannel) ──
              // Brought-forward: all data from before this month
              const measCh1BF = isFinancial === 0 ? allLogs
                .filter(l => (l.log_type ?? 'status') !== 'credit' && l.log_status === 'completed' && l.log_date < monthStartStr)
                .reduce((s, l) => s + (l.val1 ?? 0), 0) : 0;
              const measCh2BF = isFinancial === 0 ? allLogs
                .filter(l => (l.log_type ?? 'status') !== 'credit' && l.log_status === 'completed' && l.log_date < monthStartStr)
                .reduce((s, l) => s + (l.val2 ?? 0), 0) : 0;
              // Credits before this month (single-channel only)
              const measCh1CredBF = isSingleChannel ? allLogs
                .filter(l => (l.log_type ?? 'status') === 'credit' && l.log_date < monthStartStr)
                .reduce((s, l) => s + (l.credit_amount ?? 0), 0) : 0;
              // Net BF for single-channel = logged - credits before month (use correct channel for ch2-only)
              const measSingleChBF = ch2Only ? measCh2BF : measCh1BF;
              const measNetBF = isSingleChannel ? measSingleChBF - measCh1CredBF : 0;

              // Build chronological log list for running computation
              // Single-channel: interleave credit + status logs (credits reduce net)
              // Dual-channel: only completed status logs (no credit concept)
              const chronoMeasLogs = isFinancial === 0
                ? (isSingleChannel
                    ? [...statusLogs, ...creditLogs]
                        .sort((a, b) => {
                          const d = a.log_date.localeCompare(b.log_date);
                          if (d !== 0) return d;
                          // Credit processed FIRST for same-day entries (mirrors financial gem reconciliation)
                          // so DONE entry's net balance already reflects the credit deduction
                          const aIsCredit = (a.log_type ?? 'status') === 'credit';
                          const bIsCredit = (b.log_type ?? 'status') === 'credit';
                          if (aIsCredit && !bIsCredit) return -1;
                          if (!aIsCredit && bIsCredit) return 1;
                          return 0;
                        })
                    : [...statusLogs]
                        .filter(l => l.log_status === 'completed')
                        .sort((a, b) => a.log_date.localeCompare(b.log_date)))
                : [];

              // Running accumulators — start from brought-forward state
              let runCh1 = isSingleChannel ? measNetBF : measCh1BF;
              let runCh2 = measCh2BF;
              const runCh1ById: Record<number, number> = {};
              const runCh2ById: Record<number, number> = {};
              for (const ml of chronoMeasLogs) {
                const isCr = (ml.log_type ?? 'status') === 'credit';
                if (isSingleChannel) {
                  // Credits reduce the net; completions add; others ignored
                  if (isCr) runCh1 -= (ml.credit_amount ?? 0);
                  else if (ml.log_status === 'completed') runCh1 += getSingleVal(ml);
                  runCh1ById[ml.id] = runCh1;
                } else if (isDualChannel && !isCr && ml.log_status === 'completed') {
                  runCh1 += (ml.val1 ?? 0);
                  runCh2 += (ml.val2 ?? 0);
                  runCh1ById[ml.id] = runCh1;
                  runCh2ById[ml.id] = runCh2;
                }
              }

              // ── Monthly channel analytics ──────────────────────────────────
              const measMonthlyNetEnd = runCh1; // Net balance at end of month for single-channel; running ch1 for dual
              const calcMed = (arr: number[]) => {
                if (!arr.length) return 0;
                const s = [...arr].sort((a, b) => a - b);
                return s.length % 2 === 0 ? (s[s.length/2-1] + s[s.length/2]) / 2 : s[Math.floor(s.length/2)];
              };
              const ch1ValsM = isSingleChannel
                ? statusLogs.filter(l => l.log_status === 'completed' && getSingleVal(l) !== 0).map(l => getSingleVal(l))
                : statusLogs.filter(l => l.log_status === 'completed' && (l.val1 ?? 0) !== 0).map(l => l.val1 ?? 0);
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
                    {/* Row 1: Done | Missed | Total Amount */}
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
                            <Text style={[styles.monthStatVal, { color: totalAmt > 0 ? '#22C55E' : totalAmt < 0 ? '#EF4444' : colors.text.primary }]}>{currencySymbol}{Math.abs(totalAmt) >= 1000 ? `${(totalAmt / 1000).toFixed(1)}k` : totalAmt.toFixed(2)}</Text>
                            <Text style={[styles.monthStatLbl, { color: colors.text.tertiary }]}>{t('ca.month_total')}</Text>
                          </>
                        ) : (
                          <>
                            <Text style={[styles.monthStatVal, { color: colors.text.primary }]}>{statusLogs.filter(l => l.log_status === 'completed' && ((l.val1 ?? 0) > 0 || (l.val2 ?? 0) > 0)).length}</Text>
                            <Text style={[styles.monthStatLbl, { color: colors.text.tertiary }]}>{t('ca.readings_label')}</Text>
                          </>
                        )}
                      </View>
                      {/* 4th stat: Readings count (financial) OR ch1 total value (single-channel measurement) */}
                      {isFinancial !== 0 && (
                        <View style={styles.monthStat}>
                          <Text style={[styles.monthStatVal, { color: colors.text.primary }]}>
                            {statusLogs.filter(l => (l.log_type ?? 'status') !== 'credit' && l.log_status !== 'system' && (l.amount ?? 0) !== 0).length}
                          </Text>
                          <Text style={[styles.monthStatLbl, { color: colors.text.tertiary }]}>{t('ca.readings_label')}</Text>
                        </View>
                      )}
                      {isFinancial === 0 && isSingleChannel && ch1ValsM.length > 0 && (
                        <View style={styles.monthStat}>
                          <Text style={[styles.monthStatVal, { color: '#22C55E', fontSize: 13 }]}>
                            {ch1MTotal % 1 === 0 ? String(ch1MTotal) : ch1MTotal.toFixed(2)}
                          </Text>
                          <Text style={[styles.monthStatLbl, { color: colors.text.tertiary }]} numberOfLines={1}>{singleChLabel}</Text>
                        </View>
                      )}
                    </View>
                    {/* Row 2: Credits | Net Balance | Avg | Median (financial gems) */}
                    {isFinancial !== 0 && (() => {
                      const amounts = statusLogs.filter(l => l.log_status !== 'system' && (l.amount ?? 0) !== 0).map(l => l.amount ?? 0);
                      const avgAmt = amounts.length ? roundCurrency(amounts.reduce((s, v) => s + v, 0) / amounts.length) : 0;
                      const sortedAmts = [...amounts].sort((a, b) => a - b);
                      const medAmt = sortedAmts.length === 0 ? 0 : sortedAmts.length % 2 === 0 ? (sortedAmts[sortedAmts.length/2-1] + sortedAmts[sortedAmts.length/2]) / 2 : sortedAmts[Math.floor(sortedAmts.length/2)];
                      const netBalVal = roundCurrency(-rollingOutstanding);
                      return (
                        <View style={[styles.monthCardStats, { marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: colors.border.subtle, flexWrap: 'nowrap' }]}>
                          <View style={styles.monthStat}>
                            <Text style={[styles.monthStatVal, { color: '#0891b2', fontSize: 13 }]}>
                              {periodCreditsTotal < 0 ? '-' : '+'}{currencySymbol}{Math.abs(periodCreditsTotal) >= 1000 ? `${(Math.abs(periodCreditsTotal) / 1000).toFixed(1)}k` : Math.abs(periodCreditsTotal).toFixed(2)}
                            </Text>
                            <Text style={[styles.monthStatLbl, { color: colors.text.tertiary }]}>{t('fa.label_credits')}</Text>
                          </View>
                          <View style={[styles.monthStat, { borderLeftWidth: 1, borderLeftColor: colors.border.subtle }]}>
                            <Text style={[styles.monthStatVal, { color: netBalVal >= 0 ? '#22C55E' : '#EF4444', fontSize: 13 }]}>
                              {netBalVal < 0 ? '-' : ''}{currencySymbol}{Math.abs(netBalVal) >= 1000 ? `${(Math.abs(netBalVal) / 1000).toFixed(1)}k` : Math.abs(netBalVal).toFixed(2)}
                            </Text>
                            <Text style={[styles.monthStatLbl, { color: colors.text.tertiary }]}>{t('ca.month_outstanding')}</Text>
                          </View>
                          {amounts.length > 0 && (
                            <>
                              <Text style={[styles.monthStatLbl, { color: colors.text.tertiary, alignSelf: 'center' }]}>|</Text>
                              <View style={styles.monthStat}>
                                <Text style={[styles.monthStatVal, { color: colors.text.secondary, fontSize: 12 }]}>{currencySymbol}{Math.abs(avgAmt) >= 1000 ? `${(Math.abs(avgAmt)/1000).toFixed(1)}k` : Math.abs(avgAmt).toFixed(0)}</Text>
                                <Text style={[styles.monthStatLbl, { color: colors.text.tertiary }]}>{t('ca.meas_avg')}</Text>
                              </View>
                              <Text style={[styles.monthStatLbl, { color: colors.text.tertiary, alignSelf: 'center' }]}>|</Text>
                              <View style={styles.monthStat}>
                                <Text style={[styles.monthStatVal, { color: colors.text.secondary, fontSize: 12 }]}>{currencySymbol}{Math.abs(medAmt) >= 1000 ? `${(Math.abs(medAmt)/1000).toFixed(1)}k` : Math.abs(medAmt).toFixed(0)}</Text>
                                <Text style={[styles.monthStatLbl, { color: colors.text.tertiary }]}>{t('ca.meas_median')}</Text>
                              </View>
                            </>
                          )}
                        </View>
                      );
                    })()}
                    {/* Row 2: Compact measurement monthly stats — 2-row layout like financial gems */}
                    {isFinancial === 0 && isSingleChannel && (ch1ValsM.length > 0 || periodCreditsTotal !== 0) && (() => {
                      return (
                        <View style={[styles.monthCardStats, { marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: colors.border.subtle, flexWrap: 'nowrap' }]}>
                          {periodCreditsTotal !== 0 && (
                            <View style={styles.monthStat}>
                              <Text style={[styles.monthStatVal, { color: '#0891b2', fontSize: 13 }]}>
                                {periodCreditsTotal >= 0 ? '+' : ''}{Math.abs(periodCreditsTotal) >= 1000 ? `${(periodCreditsTotal / 1000).toFixed(1)}k` : periodCreditsTotal.toFixed(2)}
                              </Text>
                              <Text style={[styles.monthStatLbl, { color: colors.text.tertiary }]}>{t('fa.label_credits')}</Text>
                            </View>
                          )}
                          {ch1ValsM.length > 0 && (
                            <View style={[styles.monthStat, { borderLeftWidth: periodCreditsTotal !== 0 ? 1 : 0, borderLeftColor: colors.border.subtle }]}>
                              <Text style={[styles.monthStatVal, { color: measMonthlyNetEnd >= 0 ? '#22C55E' : '#EF4444', fontSize: 13 }]}>
                                {Math.abs(measMonthlyNetEnd) >= 1000 ? `${(measMonthlyNetEnd / 1000).toFixed(1)}k` : (measMonthlyNetEnd % 1 === 0 ? String(measMonthlyNetEnd) : measMonthlyNetEnd.toFixed(2))}
                              </Text>
                              <Text style={[styles.monthStatLbl, { color: colors.text.tertiary }]}>{t('ca.net_balance')}</Text>
                            </View>
                          )}
                          {ch1ValsM.length > 0 && (
                            <>
                              <Text style={[styles.monthStatLbl, { color: colors.text.tertiary, alignSelf: 'center' }]}>|</Text>
                              <View style={styles.monthStat}>
                                <Text style={[styles.monthStatVal, { color: colors.text.secondary, fontSize: 12 }]}>{ch1MAvg.toFixed(2)}</Text>
                                <Text style={[styles.monthStatLbl, { color: colors.text.tertiary }]}>{t('ca.meas_avg')}</Text>
                              </View>
                              <Text style={[styles.monthStatLbl, { color: colors.text.tertiary, alignSelf: 'center' }]}>|</Text>
                              <View style={styles.monthStat}>
                                <Text style={[styles.monthStatVal, { color: colors.text.secondary, fontSize: 12 }]}>{ch1MMed.toFixed(2)}</Text>
                                <Text style={[styles.monthStatLbl, { color: colors.text.tertiary }]}>{t('ca.meas_median')}</Text>
                              </View>
                            </>
                          )}
                        </View>
                      );
                    })()}
                    {isFinancial === 0 && isDualChannel && (ch1ValsM.length > 0 || ch2ValsM.length > 0) && (() => {
                      const fmtV = (v: number) => v % 1 === 0 ? String(v) : v.toFixed(2);
                      const cell: any = { flex: 1, alignItems: 'center', justifyContent: 'center' };
                      const hdrTxt: any = [styles.monthStatLbl, { color: colors.text.tertiary, textAlign: 'center' }];
                      return (
                        <View style={{ marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border.subtle }}>
                          {/* Header row */}
                          <View style={{ flexDirection: 'row', paddingBottom: 5, borderBottomWidth: 1, borderBottomColor: colors.border.subtle, marginBottom: 2 }}>
                            <View style={{ flex: 1.4 }} />
                            <View style={cell}>
                              <Text style={hdrTxt}>{t('ca.meas_total')}</Text>
                            </View>
                            <View style={cell}>
                              <Text style={hdrTxt}>{t('ca.meas_avg')}</Text>
                            </View>
                            <View style={cell}>
                              <Text style={hdrTxt}>{t('ca.meas_median')}</Text>
                            </View>
                          </View>
                          {/* Ch1 data row */}
                          {ch1ValsM.length > 0 && (
                            <View style={{ flexDirection: 'row', paddingVertical: 5 }}>
                              <View style={{ flex: 1.4, justifyContent: 'center' }}>
                                <Text style={{ fontSize: 11, fontWeight: '700', color: '#22C55E' }} numberOfLines={1}>{ch1Label || t('ca.channel_1_default')}</Text>
                              </View>
                              <View style={cell}>
                                <Text style={{ fontSize: 14, fontWeight: '800', color: '#22C55E' }}>{fmtV(ch1MTotal)}</Text>
                              </View>
                              <View style={cell}>
                                <Text style={{ fontSize: 12, fontWeight: '600', color: colors.text.secondary }}>{ch1MAvg.toFixed(2)}</Text>
                              </View>
                              <View style={cell}>
                                <Text style={{ fontSize: 12, fontWeight: '600', color: colors.text.secondary }}>{ch1MMed.toFixed(2)}</Text>
                              </View>
                            </View>
                          )}
                          {/* Ch2 data row */}
                          {ch2ValsM.length > 0 && (
                            <View style={{ flexDirection: 'row', paddingVertical: 5, borderTopWidth: ch1ValsM.length > 0 ? 1 : 0, borderTopColor: colors.border.subtle }}>
                              <View style={{ flex: 1.4, justifyContent: 'center' }}>
                                <Text style={{ fontSize: 11, fontWeight: '700', color: '#0891b2' }} numberOfLines={1}>{ch2Label || t('ca.channel_2_default')}</Text>
                              </View>
                              <View style={cell}>
                                <Text style={{ fontSize: 14, fontWeight: '800', color: '#0891b2' }}>{fmtV(ch2MTotal)}</Text>
                              </View>
                              <View style={cell}>
                                <Text style={{ fontSize: 12, fontWeight: '600', color: colors.text.secondary }}>{ch2MAvg.toFixed(2)}</Text>
                              </View>
                              <View style={cell}>
                                <Text style={{ fontSize: 12, fontWeight: '600', color: colors.text.secondary }}>{ch2MMed.toFixed(2)}</Text>
                              </View>
                            </View>
                          )}
                        </View>
                      );
                    })()}
                  </View>

                  {/* Brought Forward row for measurement gems */}
                  {isFinancial === 0 && (isSingleChannel ? measNetBF !== 0 : (measCh1BF !== 0 || measCh2BF !== 0)) && (
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', backgroundColor: colors.bg.card, borderRadius: 8, padding: 10, marginBottom: 8, borderWidth: 1, borderColor: colors.border.subtle }}>
                      <Text style={{ color: colors.text.tertiary, fontSize: 12, fontWeight: '700' }}>{t('rp.brought_forward')}</Text>
                      <View style={{ alignItems: 'flex-end', gap: 2 }}>
                        {isSingleChannel && (
                          <Text style={{ color: measNetBF >= 0 ? '#22C55E' : '#EF4444', fontSize: 12, fontWeight: '700' }}>
                            {t('ca.net_balance')}: {measNetBF % 1 === 0 ? measNetBF : measNetBF.toFixed(2)} {singleChLabel}
                          </Text>
                        )}
                        {isDualChannel && ch1Enabled !== 0 && measCh1BF !== 0 && (
                          <Text style={{ color: '#22C55E', fontSize: 12, fontWeight: '700' }}>
                            {ch1Label}: {measCh1BF % 1 === 0 ? measCh1BF : measCh1BF.toFixed(2)}
                          </Text>
                        )}
                        {isDualChannel && ch2Enabled !== 0 && measCh2BF !== 0 && (
                          <Text style={{ color: '#0891b2', fontSize: 12, fontWeight: '700' }}>
                            {ch2Label}: {measCh2BF % 1 === 0 ? measCh2BF : measCh2BF.toFixed(2)}
                          </Text>
                        )}
                      </View>
                    </View>
                  )}
                  {[...statusLogs, ...creditLogs]
                    .sort((a, b) => {
                      // Primary: actual log date descending (newest date first)
                      if (b.log_date !== a.log_date) return b.log_date.localeCompare(a.log_date);
                      // Same date: DONE/MISSED on top, CREDIT on bottom
                      // Mirrors chronoLogs order so net balance reads correctly top-to-bottom
                      const aIsCredit = (a.log_type ?? 'status') === 'credit';
                      const bIsCredit = (b.log_type ?? 'status') === 'credit';
                      if (!aIsCredit && bIsCredit) return -1; // status/done/missed on top
                      if (aIsCredit && !bIsCredit) return 1;  // credit on bottom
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
                            {isFinancial !== 0 && (() => {
                              const entryNet = netBalByLogId[log.id] ?? 0;
                              const netColor = entryNet > 0 ? '#22C55E' : entryNet < 0 ? '#EF4444' : colors.text.secondary;
                              return (
                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4, paddingTop: 4, borderTopWidth: 1, borderTopColor: '#0891b230' }}>
                                  <Text style={{ color: colors.text.tertiary, fontSize: 11, fontWeight: '600' }}>{t('ca.net_balance')}</Text>
                                  <Text style={{ color: netColor, fontSize: 13, fontWeight: '800' }}>
                                    {entryNet < 0 ? '-' : ''}{currencySymbol}{Math.abs(entryNet).toFixed(2)}
                                  </Text>
                                </View>
                              );
                            })()}
                            {isFinancial === 0 && isSingleChannel && runCh1ById[log.id] !== undefined && (() => {
                              const entryNet = runCh1ById[log.id];
                              const netColor = entryNet > 0 ? '#22C55E' : entryNet < 0 ? '#EF4444' : colors.text.secondary;
                              return (
                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4, paddingTop: 4, borderTopWidth: 1, borderTopColor: '#0891b230' }}>
                                  <Text style={{ color: colors.text.tertiary, fontSize: 11, fontWeight: '600' }}>{t('ca.net_balance')}</Text>
                                  <Text style={{ color: netColor, fontSize: 13, fontWeight: '800' }}>
                                    {Math.abs(entryNet) % 1 === 0 ? String(entryNet) : entryNet.toFixed(2)} {singleChLabel}
                                  </Text>
                                </View>
                              );
                            })()}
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
                      // Amount text color: VALUE-based (green if >0, red if <0) regardless of status
                      const amtColor = (log.amount ?? 0) > 0 ? '#22C55E' : (log.amount ?? 0) < 0 ? '#EF4444' : colors.text.secondary;
                      const statusLabel = isSystem ? t('ca.status_event') :
                        isDone ? `✓ ${t('ca.status_done')}` :
                        isMissed ? `✗ ${t('ca.status_missed')}` :
                        isClearedTxn ? `— ${t('ca.off_day_txn')}` :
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
                                    {/* Net Balance / Running Total — bank-statement style */}
                                    {(runCh1ById[log.id] !== undefined || runCh2ById[log.id] !== undefined) && (
                                      <View style={{ marginTop: 4, paddingTop: 4, borderTopWidth: 1, borderTopColor: colors.border.subtle, gap: 2 }}>
                                        {/* Single-channel: Net Balance (logged - credits) */}
                                        {isSingleChannel && runCh1ById[log.id] !== undefined && (
                                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                                            <Text style={{ color: colors.text.tertiary, fontSize: 11, fontWeight: '600' }}>
                                              {t('ca.net_balance')}
                                            </Text>
                                            <Text style={{ color: runCh1ById[log.id] >= 0 ? '#22C55E' : '#EF4444', fontSize: 13, fontWeight: '800' }}>
                                              {runCh1ById[log.id] % 1 === 0 ? runCh1ById[log.id] : runCh1ById[log.id].toFixed(2)} {singleChLabel}
                                            </Text>
                                          </View>
                                        )}
                                        {/* Dual-channel: Running Total for each channel */}
                                        {isDualChannel && ch1Label && runCh1ById[log.id] !== undefined && (
                                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                                            <Text style={{ color: colors.text.tertiary, fontSize: 11, fontWeight: '600' }}>
                                              {t('ca.running_total')} ({ch1Label})
                                            </Text>
                                            <Text style={{ color: '#22C55E', fontSize: 13, fontWeight: '800' }}>
                                              {runCh1ById[log.id] % 1 === 0 ? runCh1ById[log.id] : runCh1ById[log.id].toFixed(2)}
                                            </Text>
                                          </View>
                                        )}
                                        {isDualChannel && ch2Label && runCh2ById[log.id] !== undefined && (
                                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                                            <Text style={{ color: colors.text.tertiary, fontSize: 11, fontWeight: '600' }}>
                                              {t('ca.running_total')} ({ch2Label})
                                            </Text>
                                            <Text style={{ color: '#0891b2', fontSize: 13, fontWeight: '800' }}>
                                              {runCh2ById[log.id] % 1 === 0 ? runCh2ById[log.id] : runCh2ById[log.id].toFixed(2)}
                                            </Text>
                                          </View>
                                        )}
                                      </View>
                                    )}
                                  </View>
                                ) : (
                                  <Text style={{ color: '#EF4444', fontSize: 13, fontWeight: '600' }}>
                                    {(log.notes && log.notes.trim()) ? log.notes : t('ca.no_reading_logged')}
                                  </Text>
                                )
                              ) : (
                                /* Financial: show amount with VALUE-based color */
                                <>
                                  {(isDone || (isMissed && (log.amount ?? 0) !== 0) || isClearedTxn) && (
                                    <Text style={{ color: amtColor, fontSize: 15, fontWeight: '800' }}>
                                      {(log.amount ?? 0) >= 0 ? '' : '-'}{currencySymbol}{Math.abs(roundCurrency(log.amount)).toFixed(2)}
                                    </Text>
                                  )}
                                  {isDone && (log.quantity ?? 0) > 0 && (
                                    <Text style={[styles.logMeta, { color: colors.text.secondary }]}>
                                      {(() => {
                                        const qty = log.quantity ?? 1;
                                        const base = qty > 0 ? roundCurrency(log.amount / qty) : log.amount;
                                        return `${currencySymbol}${base.toFixed(2)} × ${qty}`;
                                      })()}
                                    </Text>
                                  )}
                                  {isMissed && (log.amount ?? 0) !== 0 && (
                                    <Text style={[styles.logMeta, { color: colors.text.secondary }]}>
                                      {(() => {
                                        const pAmt = log.penalty_amount ?? 0;
                                        const pQty = log.penalty_quantity ?? 1;
                                        if (pAmt !== 0 && pQty !== 0) return `${currencySymbol}${pAmt.toFixed(2)} × ${pQty}`;
                                        return `${currencySymbol}${Math.abs(log.amount).toFixed(2)}`;
                                      })()}
                                    </Text>
                                  )}
                                  {isClearedTxn && (
                                    <Text style={[styles.logMeta, { color: '#60A5FA' }]}>
                                      {(() => {
                                        const unitAmt = log.adjustment ?? log.amount;
                                        const qty = log.quantity ?? 1;
                                        return qty > 1 ? `${currencySymbol}${(unitAmt ?? 0).toFixed(2)} × ${qty}` : t('ca.off_day_label');
                                      })()}
                                    </Text>
                                  )}
                                  {/* Net Balance — running cumulative balance after this entry */}
                                  {(isDone || isMissed || isClearedTxn) && (() => {
                                    const entryNet = netBalByLogId[log.id] ?? 0;
                                    const netColor = entryNet > 0 ? '#22C55E' : entryNet < 0 ? '#EF4444' : colors.text.secondary;
                                    return (
                                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4, paddingTop: 4, borderTopWidth: 1, borderTopColor: colors.border.subtle }}>
                                        <Text style={{ color: colors.text.tertiary, fontSize: 11, fontWeight: '600' }}>{t('ca.net_balance')}</Text>
                                        <Text style={{ color: netColor, fontSize: 13, fontWeight: '800' }}>
                                          {entryNet < 0 ? '-' : ''}{currencySymbol}{Math.abs(entryNet).toFixed(2)}
                                        </Text>
                                      </View>
                                    );
                                  })()}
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
            <View style={[styles.modalBox, { backgroundColor: colors.bg.tertiary, maxHeight: '87%', paddingBottom: modalBottomLift }]}>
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
              {/* Financial mode: Done — ±Amount + ±Quantity */}
              {isFinancial !== 0 && modalStatus === 'completed' && (
                <>
                  <Text style={[styles.inputLabel, { color: colors.text.secondary }]}>{t('ca.penalty_amt')}</Text>
                  <TextInput
                    testID="log-amount-input"
                    style={[styles.input, { backgroundColor: colors.bg.card, borderColor: colors.border.base, color: colors.text.primary }]}
                    placeholder="100.00 or -100.00"
                    placeholderTextColor={colors.text.tertiary}
                    value={modalAmount}
                    onChangeText={handleModalAmountChange}
                    keyboardType="numeric"
                  />
                  <Text style={[styles.inputLabel, { color: colors.text.secondary }]}>{t('ca.penalty_qty')} {unitLabel ? `(${unitLabel})` : ''}</Text>
                  <TextInput
                    testID="log-quantity-input"
                    style={[styles.input, { backgroundColor: colors.bg.card, borderColor: colors.border.base, color: colors.text.primary }]}
                    placeholder="1"
                    placeholderTextColor={colors.text.tertiary}
                    value={modalQuantity}
                    onChangeText={handleModalQuantityChange}
                    keyboardType="numeric"
                  />
                </>
              )}
              {/* Financial mode: Missed — ±Amount + ±Quantity (unified with Done labels) */}
              {isFinancial !== 0 && modalStatus === 'missed' && (
                <>
                  <Text style={[styles.inputLabel, { color: colors.text.secondary }]}>{t('ca.penalty_amt')}</Text>
                  <TextInput
                    testID="log-penalty-amount-input"
                    style={[styles.input, { backgroundColor: colors.bg.card, borderColor: colors.border.base, color: colors.text.primary }]}
                    placeholder="100.00 or -100.00"
                    placeholderTextColor={colors.text.tertiary}
                    value={modalPenaltyAmount}
                    onChangeText={handleModalPenaltyAmountChange}
                    keyboardType="numeric"
                  />
                  <Text style={[styles.inputLabel, { color: colors.text.secondary }]}>{t('ca.penalty_qty')} {unitLabel ? `(${unitLabel})` : ''}</Text>
                  <TextInput
                    testID="log-penalty-quantity-input"
                    style={[styles.input, { backgroundColor: colors.bg.card, borderColor: colors.border.base, color: colors.text.primary }]}
                    placeholder="1"
                    placeholderTextColor={colors.text.tertiary}
                    value={modalPenaltyQuantity}
                    onChangeText={handleModalPenaltyQuantityChange}
                    keyboardType="numeric"
                  />
                </>
              )}
              {/* No Log mode — ±Amount × ±Quantity (off-day financial entry) */}
              {isFinancial !== 0 && modalStatus === null && (
                <>
                  <Text style={[styles.inputLabel, { color: '#60A5FA' }]}>{t('ca.adjustment')}</Text>
                  <TextInput
                    testID="log-adjustment-input"
                    style={[styles.input, { backgroundColor: '#60A5FA0D', borderColor: '#60A5FA40', color: colors.text.primary }]}
                    placeholder="100.00 or -100.00"
                    placeholderTextColor={colors.text.tertiary}
                    value={modalAdjustment}
                    onChangeText={handleModalAdjustmentChange}
                    keyboardType="numeric"
                  />
                  <Text style={[styles.inputLabel, { color: '#60A5FA' }]}>{t('ca.penalty_qty')}</Text>
                  <TextInput
                    testID="log-nolog-qty-input"
                    style={[styles.input, { backgroundColor: '#60A5FA0D', borderColor: '#60A5FA40', color: colors.text.primary }]}
                    placeholder="1"
                    placeholderTextColor={colors.text.tertiary}
                    value={modalNoLogQty}
                    onChangeText={v => {
                      const c = maskAmountInput(v);
                      const n = parseFloat(c) || 0;
                      setModalNoLogQty(Math.abs(n) > MAX_LOG_AMOUNT ? (n < 0 ? String(-MAX_LOG_AMOUNT) : String(MAX_LOG_AMOUNT)) : c);
                    }}
                    keyboardType="numeric"
                  />
                </>
              )}
              {/* Credits — measurement gem */}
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
                      const c = maskAmountInput(v);
                      const num = parseFloat(c) || 0;
                      const capped = Math.abs(num) > MAX_LOG_AMOUNT ? (num < 0 ? String(-MAX_LOG_AMOUNT) : String(MAX_LOG_AMOUNT)) : c;
                      setModalCredit(capped);
                    }}
                    keyboardType="numeric"
                  />
                </>
              )}
              {/* Credit Amount — financial gem — all statuses */}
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
                      const c = maskAmountInput(v);
                      const num = parseFloat(c) || 0;
                      const capped = Math.abs(num) > MAX_LOG_AMOUNT ? (num < 0 ? String(-MAX_LOG_AMOUNT) : String(MAX_LOG_AMOUNT)) : c;
                      setModalCredit(capped);
                    }}
                    keyboardType="numeric"
                  />
                </>
              )}
              {/* Entry Preview — Done */}
              {isFinancial !== 0 && modalStatus === 'completed' && (() => {
                const a = roundCurrency(parseFloat(modalAmount) || 0);
                const q = roundCurrency(parseFloat(modalQuantity) || 1);
                const total = roundCurrency(multiplyAndRound(a, q));
                const cr = parseFloat(modalCredit) || 0;
                const netBal = roundCurrency(modalPrevBalance + cr - total);
                const totalColor = total > 0 ? '#22C55E' : total < 0 ? '#EF4444' : colors.text.secondary;
                const netColor = netBal > 0 ? '#22C55E' : netBal < 0 ? '#EF4444' : colors.text.secondary;
                return (
                  <View style={{ backgroundColor: total > 0 ? '#22C55E12' : total < 0 ? '#EF444412' : colors.bg.card, borderRadius: 10, padding: 12, borderWidth: 1, borderColor: total > 0 ? '#22C55E30' : total < 0 ? '#EF444430' : colors.border.subtle }}>
                    <Text style={{ color: colors.text.tertiary, fontSize: 11, fontWeight: '600', marginBottom: 4 }}>{t('ca.calc_preview')}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <Text style={{ color: colors.text.secondary, fontSize: 13 }}>{currencySymbol}{a.toFixed(2)} × {q}</Text>
                      <Text style={{ color: totalColor, fontSize: 17, fontWeight: '800' }}>= {total < 0 ? '-' : ''}{currencySymbol}{Math.abs(total).toFixed(2)}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: total > 0 ? '#22C55E30' : total < 0 ? '#EF444430' : colors.border.subtle }}>
                      <Text style={{ color: colors.text.tertiary, fontSize: 12 }}>{t('ca.net_balance')} (↑ running)</Text>
                      <Text style={{ color: netColor, fontSize: 14, fontWeight: '700' }}>{netBal < 0 ? '-' : ''}{currencySymbol}{Math.abs(netBal).toFixed(2)}</Text>
                    </View>
                  </View>
                );
              })()}
              {/* Entry Preview — Missed */}
              {isFinancial !== 0 && modalStatus === 'missed' && (() => {
                const pA = roundCurrency(parseFloat(modalPenaltyAmount) || 0);
                const pQ = roundCurrency(parseFloat(modalPenaltyQuantity) || 1);
                const total = roundCurrency(multiplyAndRound(pA, pQ));
                const cr = parseFloat(modalCredit) || 0;
                const netBal = roundCurrency(modalPrevBalance + cr - total);
                const totalColor = total > 0 ? '#22C55E' : total < 0 ? '#EF4444' : colors.text.secondary;
                const netColor = netBal > 0 ? '#22C55E' : netBal < 0 ? '#EF4444' : colors.text.secondary;
                return (
                  <View style={{ backgroundColor: total > 0 ? '#22C55E12' : total < 0 ? '#EF444412' : colors.bg.card, borderRadius: 10, padding: 12, borderWidth: 1, borderColor: total > 0 ? '#22C55E30' : total < 0 ? '#EF444430' : colors.border.subtle }}>
                    <Text style={{ color: colors.text.tertiary, fontSize: 11, fontWeight: '600', marginBottom: 4 }}>{t('ca.penalty_preview')}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <Text style={{ color: colors.text.secondary, fontSize: 13 }}>{currencySymbol}{pA.toFixed(2)} × {pQ}</Text>
                      <Text style={{ color: totalColor, fontSize: 17, fontWeight: '800' }}>= {total < 0 ? '-' : ''}{currencySymbol}{Math.abs(total).toFixed(2)}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: total > 0 ? '#22C55E30' : total < 0 ? '#EF444430' : colors.border.subtle }}>
                      <Text style={{ color: colors.text.tertiary, fontSize: 12 }}>{t('ca.net_balance')} (↑ running)</Text>
                      <Text style={{ color: netColor, fontSize: 14, fontWeight: '700' }}>{netBal < 0 ? '-' : ''}{currencySymbol}{Math.abs(netBal).toFixed(2)}</Text>
                    </View>
                  </View>
                );
              })()}
              {/* Entry Preview — No Log */}
              {isFinancial !== 0 && modalStatus === null && (() => {
                const unitAmt = roundCurrency(parseFloat(modalAdjustment) || 0);
                const qty = roundCurrency(parseFloat(modalNoLogQty) || 1);
                const total = roundCurrency(multiplyAndRound(unitAmt, qty));
                const cr = parseFloat(modalCredit) || 0;
                const netBal = roundCurrency(modalPrevBalance + cr - total);
                const totalColor = total > 0 ? '#22C55E' : total < 0 ? '#EF4444' : '#60A5FA';
                const netColor = netBal > 0 ? '#22C55E' : netBal < 0 ? '#EF4444' : colors.text.secondary;
                return (
                  <View style={{ backgroundColor: total > 0 ? '#22C55E12' : total < 0 ? '#EF444412' : '#60A5FA12', borderRadius: 10, padding: 12, borderWidth: 1, borderColor: total > 0 ? '#22C55E30' : total < 0 ? '#EF444430' : '#60A5FA30' }}>
                    <Text style={{ color: colors.text.tertiary, fontSize: 11, fontWeight: '600', marginBottom: 4 }}>{t('ca.off_day_label')}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <Text style={{ color: colors.text.secondary, fontSize: 13 }}>{currencySymbol}{unitAmt.toFixed(2)} × {qty}</Text>
                      <Text style={{ color: totalColor, fontSize: 17, fontWeight: '800' }}>= {total < 0 ? '-' : ''}{currencySymbol}{Math.abs(total).toFixed(2)}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: total > 0 ? '#22C55E30' : total < 0 ? '#EF444430' : '#60A5FA30' }}>
                      <Text style={{ color: colors.text.tertiary, fontSize: 12 }}>{t('ca.net_balance')} (↑ running)</Text>
                      <Text style={{ color: netColor, fontSize: 14, fontWeight: '700' }}>{netBal < 0 ? '-' : ''}{currencySymbol}{Math.abs(netBal).toFixed(2)}</Text>
                    </View>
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
  todayCell: { borderColor: '#92400E', borderWidth: 2 },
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
