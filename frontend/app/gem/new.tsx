import React, { useState, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, Alert,
  StyleSheet, Platform, ScrollView, KeyboardAvoidingView, Modal, I18nManager, Linking,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { getGem, getSmallestGemIndex, getHouses, House, getGems } from '../../services/database';
import { THEMES } from '../../constants/Themes';
import { useApp } from '../../store/AppContext';
import { useThemeColors } from '../../hooks/useThemeColors';
import type { FrequencyType } from '../../constants/FrequencyTypes';
import { FREQ_OPTIONS } from '../../constants/FrequencyTypes';
import ConfirmModal from '../../components/ui/ConfirmModal';
import { requestStepPermission, isStepAvailable } from '../../services/stepTrackerService';
import * as IntentLauncher from 'expo-intent-launcher';

import { maskAmountInput, getCurrencySymbol, roundCurrency, multiplyAndRound, isOverLimit, CALC_LIMIT_MSG } from '../../utils/currency';
import { useTranslation } from 'react-i18next';
import { getStartWeekday } from '../../utils/scheduleUtils';

const MAX_AMOUNT = 1_000_000_000;
const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

function todayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// ── Mini Calendar ─────────────────────────────────────────────────────────────
function MiniCalendar({
  value, onChange, colors, minDate,
}: { value: string; onChange: (d: string) => void; colors: any; minDate?: string }) {
  const { t } = useTranslation();
  const tDays = DAYS_SHORT.map((_, i) => t(`gn.day_${i}`, { defaultValue: DAYS_SHORT[i] }));
  const [viewDate, setViewDate] = useState(() => {
    const d = value ? new Date(value + 'T12:00:00') : new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });

  const firstDay = new Date(viewDate.year, viewDate.month, 1).getDay();
  const daysInMonth = new Date(viewDate.year, viewDate.month + 1, 0).getDate();
  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  const prevMonth = () => {
    setViewDate(v => v.month === 0 ? { year: v.year - 1, month: 11 } : { year: v.year, month: v.month - 1 });
  };
  const nextMonth = () => {
    setViewDate(v => v.month === 11 ? { year: v.year + 1, month: 0 } : { year: v.year, month: v.month + 1 });
  };

  const selectedDay = value ? new Date(value + 'T12:00:00').getDate() : -1;
  const selectedMonth = value ? new Date(value + 'T12:00:00').getMonth() : -1;
  const selectedYear = value ? new Date(value + 'T12:00:00').getFullYear() : -1;
  const isSelectedVisible = selectedYear === viewDate.year && selectedMonth === viewDate.month;

  const selectDay = (day: number) => {
    const m = String(viewDate.month + 1).padStart(2, '0');
    const d = String(day).padStart(2, '0');
    const dateStr = `${viewDate.year}-${m}-${d}`;
    if (minDate && dateStr < minDate) return;
    onChange(dateStr);
  };

  return (
    <View style={[styles.calendarBox, { backgroundColor: colors.bg.card, borderColor: colors.border.base }]}>
      <View style={styles.calendarHeader}>
        <TouchableOpacity onPress={prevMonth} style={styles.calNavBtn} testID="cal-prev-btn">
          <Text style={[styles.calNavText, { color: colors.text.primary }]}>‹</Text>
        </TouchableOpacity>
        <Text style={[styles.calMonthLabel, { color: colors.text.primary }]}>
          {t(`gn.month_${viewDate.month}`, { defaultValue: MONTHS[viewDate.month] })} {viewDate.year}
        </Text>
        <TouchableOpacity onPress={nextMonth} style={styles.calNavBtn} testID="cal-next-btn">
          <Text style={[styles.calNavText, { color: colors.text.primary }]}>›</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.calDayHeader}>
        {tDays.map(d => (
          <Text key={d} style={[styles.calDayLabel, { color: colors.text.tertiary }]}>{d}</Text>
        ))}
      </View>
      <View style={styles.calGrid}>
        {cells.map((day, idx) => {
          const isSelected = isSelectedVisible && day === selectedDay;
          const m = String(viewDate.month + 1).padStart(2, '0');
          const d = String(day ?? 0).padStart(2, '0');
          const dateStr = `${viewDate.year}-${m}-${d}`;
          const isPast = !!minDate && day !== null && dateStr < minDate;
          return (
            <TouchableOpacity
              key={idx}
              style={[styles.calCell, isSelected && { backgroundColor: colors.accent }]}
              onPress={() => day && selectDay(day)}
              disabled={!day || isPast}
              testID={day ? `cal-day-${day}` : undefined}
            >
              <Text style={[
                styles.calCellText,
                { color: day ? (isPast ? colors.text.tertiary + '50' : isSelected ? '#fff' : colors.text.primary) : 'transparent' },
              ]}>
                {day ?? ' '}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

// ── Time Selector ─────────────────────────────────────────────────────────────
function TimeSelector({
  value, onChange, colors,
}: { value: string; onChange: (t: string) => void; colors: any }) {
  const [h, m] = value.split(':').map(Number);
  const adjust = (type: 'h' | 'm', delta: number) => {
    const newH = type === 'h' ? ((h + delta + 24) % 24) : h;
    const newM = type === 'm' ? ((m + delta + 60) % 60) : m;
    onChange(`${String(newH).padStart(2, '0')}:${String(newM).padStart(2, '0')}`);
  };

  return (
    <View style={styles.timeRow}>
      {/* Hours */}
      <View style={[styles.timePicker, { backgroundColor: colors.bg.card, borderColor: colors.border.base }]}>
        <TouchableOpacity onPress={() => adjust('h', 1)} style={styles.timeBtn} testID="time-h-up">
          <Text style={[styles.timeBtnText, { color: colors.accent }]}>▲</Text>
        </TouchableOpacity>
        <Text style={[styles.timeValue, { color: colors.text.primary }]}>{String(h).padStart(2, '0')}</Text>
        <TouchableOpacity onPress={() => adjust('h', -1)} style={styles.timeBtn} testID="time-h-down">
          <Text style={[styles.timeBtnText, { color: colors.accent }]}>▼</Text>
        </TouchableOpacity>
      </View>
      <Text style={[styles.timeColon, { color: colors.text.primary }]}>:</Text>
      {/* Minutes */}
      <View style={[styles.timePicker, { backgroundColor: colors.bg.card, borderColor: colors.border.base }]}>
        <TouchableOpacity onPress={() => adjust('m', 5)} style={styles.timeBtn} testID="time-m-up">
          <Text style={[styles.timeBtnText, { color: colors.accent }]}>▲</Text>
        </TouchableOpacity>
        <Text style={[styles.timeValue, { color: colors.text.primary }]}>{String(m).padStart(2, '0')}</Text>
        <TouchableOpacity onPress={() => adjust('m', -5)} style={styles.timeBtn} testID="time-m-down">
          <Text style={[styles.timeBtnText, { color: colors.accent }]}>▼</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ── Main Screen ───────────────────────────────────────────────────────────────
export default function NewGemScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ houseId?: string; gemId?: string; cloneFromId?: string; cloneWithLogs?: string; houseFull?: string }>();
  const { wallet, refreshWallet, refreshGems, setPendingGemData } = useApp();
  const colors = useThemeColors();
  const { t } = useTranslation();

  const houseId = Number(params.houseId ?? 0);
  const gemId = params.gemId ? Number(params.gemId) : null;
  const cloneFromId = params.cloneFromId ? Number(params.cloneFromId) : null;
  const cloneWithLogsParam = params.cloneWithLogs === '1';
  const isEdit = gemId !== null;
  const isClone = cloneFromId !== null && !isEdit;

  const [nextGemIndex, setNextGemIndex] = useState(1);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [startDate, setStartDate] = useState(todayStr);
  const [startTime, setStartTime] = useState('09:00');
  const [showCalendar, setShowCalendar] = useState(false);
  const [isFrequencyOn, setIsFrequencyOn] = useState(true);
  const [frequencyType, setFrequencyType] = useState<FrequencyType>('day');
  const [customInterval, setCustomInterval] = useState('14');
  const [isAlarmOn, setIsAlarmOn] = useState(false);
  const [alarmSoundIndex] = useState(1); // hardcoded default

  const [barHint, setBarHint] = useState(false);
  const [loading, setLoading] = useState(false);
  // Phase 10 — quantity & penalty
  const [quantity, setQuantity] = useState('1');
  const [unitLabel, setUnitLabel] = useState('');
  const [penaltyAmount, setPenaltyAmount] = useState('-0');
  const [penaltyQuantity, setPenaltyQuantity] = useState('0');
  // Phase 13 — Universal Measurement & Dual-Channel
  const [isFinancial, setIsFinancial] = useState(true);
  const [ch1Enabled, setCh1Enabled] = useState(true);
  const [ch1Label, setCh1Label] = useState('');
  const [ch1Target, setCh1Target] = useState('');
  const [ch2Enabled, setCh2Enabled] = useState(false);
  const [ch2Label, setCh2Label] = useState('');
  const [ch2Target, setCh2Target] = useState('');

  // Phase 26 — Flexible Skip Logic
  const [skipWeekdays, setSkipWeekdays] = useState<number[]>([]);
  const [skipOccurrences, setSkipOccurrences] = useState<Record<string, number[]>>({});

  // Phase 28 — Step Tracker
  const [isStepTracker, setIsStepTracker] = useState(false);

  // Phase 14 — House Chooser
  const [allHouses, setAllHouses] = useState<House[]>([]);
  const [houseGemCounts, setHouseGemCounts] = useState<Record<number, number>>({});
  const [targetHouseId, setTargetHouseId] = useState(houseId);
  const [showHousePicker, setShowHousePicker] = useState(false);

  // Validation alert modal
  const [alertMsg, setAlertMsg] = useState<{ title: string; message: string } | null>(null);

  useEffect(() => {
    // Load all houses + gem counts for the house chooser
    getHouses().then(async houses => {
      setAllHouses(houses);
      const counts: Record<number, number> = {};
      await Promise.all(houses.map(async h => {
        const gems = await getGems(h.id);
        counts[h.id] = gems.length;
      }));
      setHouseGemCounts(counts);
    });

    const init = async () => {
      if (isEdit && gemId) {
        const g = await getGem(gemId);
        if (g) {
          setTargetHouseId(g.house_id);
          setNextGemIndex(g.gem_index);
          setName(g.name);
          setDescription(g.description);
          setAmount(String(g.amount));
          setNotes(g.notes);
          setStartDate(g.start_date || todayStr());
          setStartTime(g.start_time || '09:00');
          setIsFrequencyOn(g.is_frequency_on !== 0);
          setFrequencyType((g.frequency_type as FrequencyType) || 'month');
          setCustomInterval(String(g.custom_interval_days || 14));
          setIsAlarmOn(g.is_alarm_on !== 0);
          // alarm_sound_index no longer used — hardcoded default sound
          setQuantity(String(g.quantity ?? 1));
          setUnitLabel(g.unit_label ?? '');
          setPenaltyAmount(g.penalty_amount != null && g.penalty_amount > 0
            ? String(-g.penalty_amount)  // negate old positive DB values
            : String(g.penalty_amount ?? '-0'));
          setPenaltyQuantity(String(g.penalty_quantity ?? 0));
          // Phase 13 — channel config
          setIsFinancial(g.is_financial !== 0);
          setCh1Enabled(g.ch1_enabled !== 0);
          setCh1Label(g.ch1_label ?? '');
          setCh1Target(g.ch1_target != null && g.ch1_target > 0 ? String(g.ch1_target) : '');
          setCh2Enabled(g.ch2_enabled !== 0);
          setCh2Label(g.ch2_label ?? '');
          setCh2Target(g.ch2_target != null && g.ch2_target > 0 ? String(g.ch2_target) : '');
          // Phase 26 — Skip Logic
          try {
            setSkipWeekdays(JSON.parse(g.skip_weekdays || '[]'));
            setSkipOccurrences(JSON.parse(g.skip_occurrences || '{}'));
          } catch {
            setSkipWeekdays([]);
            setSkipOccurrences({});
          }
          // Phase 28 — Step Tracker
          setIsStepTracker((g.is_step_tracker ?? 0) !== 0);
        }
      } else if (isClone && cloneFromId) {
        // Phase 27 — Clone mode: load source gem settings, new gem index
        const g = await getGem(cloneFromId);
        if (g) {
          const idx = await getSmallestGemIndex(houseId);
          setNextGemIndex(idx);
          setName(g.name); // Keep source name; user can edit
          setDescription(g.description);
          setAmount(String(g.amount));
          setNotes(g.notes);
          setStartDate(g.start_date || todayStr());
          setStartTime(g.start_time || '09:00');
          setIsFrequencyOn(g.is_frequency_on !== 0);
          setFrequencyType((g.frequency_type as FrequencyType) || 'month');
          setCustomInterval(String(g.custom_interval_days || 14));
          setIsAlarmOn(g.is_alarm_on !== 0);
          setQuantity(String(g.quantity ?? 1));
          setUnitLabel(g.unit_label ?? '');
          setPenaltyAmount(g.penalty_amount != null && g.penalty_amount > 0
            ? String(-g.penalty_amount) : String(g.penalty_amount ?? '-0'));
          setPenaltyQuantity(String(g.penalty_quantity ?? 0));
          setIsFinancial(g.is_financial !== 0);
          setCh1Enabled(g.ch1_enabled !== 0);
          setCh1Label(g.ch1_label ?? '');
          setCh1Target(g.ch1_target != null && g.ch1_target > 0 ? String(g.ch1_target) : '');
          setCh2Enabled(g.ch2_enabled !== 0);
          setCh2Label(g.ch2_label ?? '');
          setCh2Target(g.ch2_target != null && g.ch2_target > 0 ? String(g.ch2_target) : '');
          try {
            setSkipWeekdays(JSON.parse(g.skip_weekdays || '[]'));
            setSkipOccurrences(JSON.parse(g.skip_occurrences || '{}'));
          } catch {
            setSkipWeekdays([]);
            setSkipOccurrences({});
          }
          // Phase 28 — Step Tracker (clones inherit step tracker state)
          setIsStepTracker((g.is_step_tracker ?? 0) !== 0);
        }
      } else {
        const idx = await getSmallestGemIndex(houseId);
        setNextGemIndex(idx);
      }
    };
    init();
  }, [isEdit, gemId, isClone, cloneFromId, houseId]);

  const dayOfWeek = t(`gn.day_${new Date(startDate + 'T12:00:00').getDay()}`, { defaultValue: DAYS_SHORT[new Date(startDate + 'T12:00:00').getDay()] });
  const formattedDate = (() => {
    const d = new Date(startDate + 'T12:00:00');
    const dayStr = t(`gn.day_${d.getDay()}`, { defaultValue: DAYS_SHORT[d.getDay()] });
    const monthStr = t(`gn.month_short_${d.getMonth()}`, { defaultValue: MONTHS[d.getMonth()].slice(0, 3) });
    return `${dayStr}, ${monthStr} ${d.getDate()}, ${d.getFullYear()}`;
  })();

  const handleAmountChange = (text: string) => {
    const cleaned = maskAmountInput(text);
    const num = parseFloat(cleaned) || 0;
    setAmount(Math.abs(num) > MAX_AMOUNT ? (num < 0 ? `-${MAX_AMOUNT}` : String(MAX_AMOUNT)) : cleaned);
    // Mutual dependency: if amount > 0 and qty is 0, default qty to 1
    if (Math.abs(parseFloat(cleaned)) > 0 && (parseFloat(quantity) === 0 || quantity === '')) {
      setQuantity('1');
    }
  };

  const handleQtyChange = (text: string) => {
    const cleaned = maskAmountInput(text); // Support negative qty for returns
    const num = parseFloat(cleaned) || 0;
    const capped = Math.abs(num) > MAX_AMOUNT ? (num < 0 ? String(-MAX_AMOUNT) : String(MAX_AMOUNT)) : cleaned;
    setQuantity(capped);
    // Mutual dependency: if qty > 0 and amount is 0, default amount to 1
    if (Math.abs(parseFloat(capped)) > 0 && (parseFloat(amount) === 0 || amount === '')) {
      setAmount('1');
    }
  };

  const handlePenaltyAmountChange = (text: string) => {
    const cleaned = maskAmountInput(text);
    // Penalty is always a cost (negative) — force negative if user enters positive
    const num = parseFloat(cleaned);
    const enforced = !isNaN(num) && num > 0 ? String(-num) : cleaned;
    const capped = Math.abs(parseFloat(enforced) || 0) > MAX_AMOUNT ? String(-MAX_AMOUNT) : enforced;
    setPenaltyAmount(capped);
    if (Math.abs(parseFloat(capped) || 0) > 0 && (parseFloat(penaltyQuantity) === 0 || penaltyQuantity === '')) {
      setPenaltyQuantity('1');
    }
  };

  const handlePenaltyQtyChange = (text: string) => {
    const cleaned = maskAmountInput(text);
    const num = parseFloat(cleaned) || 0;
    const capped = Math.abs(num) > MAX_AMOUNT ? (num < 0 ? String(-MAX_AMOUNT) : String(MAX_AMOUNT)) : cleaned;
    setPenaltyQuantity(capped);
    if (Math.abs(parseFloat(capped) || 0) > 0 && (parseFloat(penaltyAmount) === 0 || penaltyAmount === '-0' || penaltyAmount === '')) {
      setPenaltyAmount('-1');
    }
  };

  // Live TOTAL calculations (Amount × Quantity)
  const totalAmount = (() => {
    const amt = parseFloat(amount) || 0;
    const qty = parseFloat(quantity) || 0;
    return multiplyAndRound(amt, qty);
  })();

  // Penalty: multiply if both non-zero; penalty_amount is always negative
  const totalPenalty = (() => {
    const amt = parseFloat(penaltyAmount) || 0;
    const qty = parseFloat(penaltyQuantity) || 0;
    return (amt !== 0 && qty !== 0) ? multiplyAndRound(amt, qty) : (amt + qty);
  })();

  // Check if values exceed 10^9 limit
  const isAmountOverLimit = isOverLimit(totalAmount);
  const isPenaltyOverLimit = isOverLimit(totalPenalty);

  const handleProceedToReview = async () => {
    if (!isEdit && wallet.balance < 1) {
      setBarHint(true);
      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    if (!name.trim()) {
      setAlertMsg({ title: t('gn.required'), message: t('gn.required_name') });
      return;
    }
    // Non-financial: require at least one channel enabled
    if (!isFinancial && !ch1Enabled && !ch2Enabled) {
      setAlertMsg({ title: t('gn.required'), message: 'Please enable at least one measurement channel.' });
      return;
    }
    // Non-financial: require channel name when enabled
    if (!isFinancial && ch1Enabled && !ch1Label.trim()) {
      setAlertMsg({ title: t('gn.required'), message: t('gn.required_ch_name', { num: '1' }) });
      return;
    }
    if (!isFinancial && ch2Enabled && !ch2Label.trim()) {
      setAlertMsg({ title: t('gn.required'), message: t('gn.required_ch_name', { num: '2' }) });
      return;
    }
    // Step tracker: start date must be today or future
    if (!isFinancial && isStepTracker) {
      const today = todayStr();
      if (startDate < today) {
        setAlertMsg({ title: t('gn.required'), message: 'Step Tracker start date must be today or a future date.' });
        return;
      }
    }
    const amountNum = isFinancial ? (parseFloat(amount) || 0) : 0;
    const qtyNum = isFinancial ? (parseFloat(quantity) || 0) : 0;
    const penaltyAmtNum = isFinancial ? (parseFloat(penaltyAmount) || 0) : 0;
    const penaltyQtyNum = isFinancial ? (parseFloat(penaltyQuantity) || 0) : 0;
    const intervalNum = Math.max(1, Math.min(365, parseInt(customInterval) || 14));
    // Step tracker: build ISO timestamp from startDate + startTime
    const stepStartTimestamp = (!isFinancial && isStepTracker)
      ? `${startDate}T${startTime}:00`
      : '';

    setPendingGemData({
      houseId: isEdit ? houseId : targetHouseId,
      targetHouseId,
      gemIndex: isEdit ? nextGemIndex : (await getSmallestGemIndex(targetHouseId)),
      isEdit,
      gemId: gemId ?? undefined,
      name: name.trim(),
      description,
      amount: amountNum,
      startDate,
      startTime,
      isFrequencyOn,
      frequencyType,
      frequencyDetails: '',
      customIntervalDays: intervalNum,
      isAlarmOn,
      alarmSoundIndex,
      notes,
      quantity: qtyNum,
      unitLabel: unitLabel.trim(),
      penaltyAmount: penaltyAmtNum,
      penaltyQuantity: penaltyQtyNum,
      isFinancial: isFinancial ? 1 : 0,
      ch1Enabled: ch1Enabled ? 1 : 0,
      ch1Label: ch1Label.trim().slice(0, 10),
      ch1Target: parseFloat(ch1Target) || 0,
      ch2Enabled: ch2Enabled ? 1 : 0,
      ch2Label: ch2Label.trim().slice(0, 10),
      ch2Target: parseFloat(ch2Target) || 0,
      skipWeekdays: JSON.stringify(skipWeekdays),
      skipOccurrences: JSON.stringify(skipOccurrences),
      // Phase 27 — Clone
      cloneWithLogs: isClone ? cloneWithLogsParam : false,
      sourceGemId: isClone ? cloneFromId ?? undefined : undefined,
      sourceGemName: isClone ? name : undefined,
      // Phase 28 — Step Tracker
      isStepTracker: (!isFinancial && isStepTracker) ? 1 : 0,
      stepStartTimestamp,
    });
    router.push('/gem/review');
  };

  const canProceed = isEdit || wallet.balance >= 1;

  return (
    <View style={[styles.container, { backgroundColor: colors.bg.primary }]}>
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: colors.border.base }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.cancelBtn} testID="gem-form-cancel-btn">
          <Text style={[styles.cancelText, { color: colors.text.tertiary }]}>{t('gn.cancel')}</Text>
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <View style={[styles.gemBadge, { backgroundColor: colors.accent + '20', borderColor: colors.accent + '50' }]}>
            <Text style={[styles.gemBadgeText, { color: colors.accent }]}>
              {t('gn.gem_badge', { n: String(nextGemIndex).padStart(2, '0') })}
            </Text>
          </View>
          <Text style={[styles.headerTitle, { color: colors.text.primary }]}>
            {isEdit ? t('gn.edit_title') : t('gn.create_title')}
          </Text>
        </View>
        <View style={{ width: 60 }} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
      >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
        showsVerticalScrollIndicator={true}
        persistentScrollbar={true}
        indicatorStyle="white"
      >

        {/* House Chooser — shown at top of form */}
        <View style={styles.fieldGroup}>
          <Text style={[styles.label, { color: colors.text.secondary }]}>{t('gn.house')}</Text>
          <TouchableOpacity
            testID="house-picker-btn"
            style={[styles.input, { backgroundColor: colors.bg.card, borderColor: colors.border.base, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12 }]}
            onPress={() => setShowHousePicker(true)}
          >
            {(() => {
              const h = allHouses.find(h => h.id === targetHouseId);
              const accent = h ? (THEMES[h.theme_index]?.accent ?? '#888') : '#888';
              return (
                <>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: accent }} />
                    <Text style={{ color: colors.text.primary, fontSize: 14 }}>
                      {h ? `${h.name}` : t('gn.house')}
                    </Text>
                    {h && (
                      <Text style={{ color: colors.text.tertiary, fontSize: 12 }}>
                        {`  #${String(h.id).padStart(2, '0')}  ·  ${houseGemCounts[h.id] ?? 0}/50`}
                      </Text>
                    )}
                  </View>
                  <Feather name="chevron-down" size={14} color={colors.text.tertiary} />
                </>
              );
            })()}
          </TouchableOpacity>
        </View>

        {/* House Picker Modal */}
        <Modal visible={showHousePicker} transparent animationType="fade" onRequestClose={() => setShowHousePicker(false)}>
          <TouchableOpacity style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 24 }} activeOpacity={1} onPress={() => setShowHousePicker(false)}>
            <View style={{ backgroundColor: colors.bg.card, borderRadius: 16, overflow: 'hidden' }}>
              <View style={{ padding: 16, borderBottomWidth: 1, borderBottomColor: colors.border.base }}>
                <Text style={{ color: colors.text.primary, fontWeight: '700', fontSize: 16 }}>{t('gn.house')}</Text>
              </View>
              <ScrollView style={{ maxHeight: 360 }}>
                {allHouses.map(h => {
                  const count = houseGemCounts[h.id] ?? 0;
                  const isFull = count >= 50 && h.id !== houseId;
                  const accent = THEMES[h.theme_index]?.accent ?? '#888';
                  return (
                    <TouchableOpacity
                      key={h.id}
                      disabled={isFull}
                      testID={`house-option-${h.id}`}
                      onPress={() => { setTargetHouseId(h.id); setShowHousePicker(false); }}
                      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14, borderBottomWidth: 1, borderBottomColor: colors.border.base, opacity: isFull ? 0.4 : 1 }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: accent }} />
                        <Text style={{ color: colors.text.primary, fontWeight: h.id === targetHouseId ? '700' : '400' }}>{h.name}</Text>
                        <Text style={{ color: colors.text.tertiary, fontSize: 12 }}>{`#${String(h.id).padStart(2, '0')}`}</Text>
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 2 }}>
                        <Text style={{ color: isFull ? colors.status.error : colors.text.tertiary, fontSize: 12, fontWeight: '600' }}>
                          {`${count}/50${isFull ? '  ' + t('gn.house_at_capacity') : ''}`}
                        </Text>
                        {h.id === targetHouseId && <Feather name="check" size={14} color={accent} />}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          </TouchableOpacity>
        </Modal>

        {/* Bar hint */}
        {barHint && !isEdit && (
          <View style={[styles.hintBox, { backgroundColor: '#FF6B4A20', borderColor: '#FF6B4A50' }]}>
            <Text style={[styles.hintText, { color: '#FF6B4A' }]}>
              {t('gn.insufficient_bars')}
            </Text>
          </View>
        )}

        {/* Gem Name */}
        <View style={styles.fieldGroup}>
          <View style={styles.labelRow}>
            <Text style={[styles.label, { color: colors.text.secondary }]}>{t('gn.gem_name')}</Text>
            <Text style={[styles.counter, { color: name.length >= 25 ? colors.accent : colors.text.tertiary }]}>
              {name.length}/30
            </Text>
          </View>
          <TextInput
            testID="gem-name-input"
            style={[styles.input, { backgroundColor: colors.bg.card, borderColor: colors.border.base, color: colors.text.primary }]}
            placeholder={t('gn.gem_name_ph')}
            placeholderTextColor={colors.text.tertiary}
            value={name}
            onChangeText={setName}
            maxLength={30}
            numberOfLines={1}
          />
        </View>

        {/* Description */}
        <View style={styles.fieldGroup}>
          <View style={styles.labelRow}>
            <Text style={[styles.label, { color: colors.text.secondary }]}>{t('gn.description')}</Text>
            <Text style={[styles.counter, { color: description.length >= 130 ? colors.accent : colors.text.tertiary }]}>
              {description.length}/150
            </Text>
          </View>
          <TextInput
            testID="gem-desc-input"
            style={[styles.input, styles.textAreaSmall, { backgroundColor: colors.bg.card, borderColor: colors.border.base, color: colors.text.primary }]}
            placeholder={t('gn.brief_desc')}
            placeholderTextColor={colors.text.tertiary}
            value={description}
            onChangeText={setDescription}
            maxLength={150}
            multiline
            numberOfLines={4}
          />
        </View>

        {/* Mode Selector: Financial vs Measurement */}
        <View style={styles.fieldGroup}>
          <Text style={[styles.label, { color: colors.text.secondary, marginBottom: 8 }]}>{t('gn.mode_label')}</Text>
          <View style={[styles.modeSelector, { borderColor: colors.border.base, backgroundColor: colors.bg.card }]}>
            <TouchableOpacity
              testID="mode-financial-btn"
              style={[styles.modeOption, isFinancial && { backgroundColor: colors.accent }]}
              onPress={() => setIsFinancial(true)}
            >
              <Text style={[styles.modeOptionText, { color: isFinancial ? '#fff' : colors.text.secondary }]}>
                {t('gn.mode_financial')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="mode-measurement-btn"
              style={[styles.modeOption, !isFinancial && { backgroundColor: '#0891b2' }]}
              onPress={() => setIsFinancial(false)}
            >
              <Text style={[styles.modeOptionText, { color: !isFinancial ? '#fff' : colors.text.secondary }]}>
                {t('gn.mode_measure')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Amount + Quantity row — Financial only */}
        {isFinancial && (
          <View style={styles.fieldGroup}>
            <View style={styles.labelRow}>
              <Text style={[styles.label, { color: colors.text.secondary }]}>{t('gn.amount_field')} ({getCurrencySymbol()})</Text>
              {totalAmount > 0 && !isAmountOverLimit && (
                <Text style={[styles.counter, { color: colors.accent, fontWeight: '700' }]}>
                  {t('gn.total')}: {getCurrencySymbol()}{totalAmount.toFixed(2)}
                </Text>
              )}
            </View>
            <View style={styles.amountQtyRow}>
            <TextInput
              testID="gem-amount-input"
              style={[styles.input, styles.amountInput, { backgroundColor: colors.bg.card, borderColor: colors.border.base, color: colors.text.primary }]}
              placeholder="0.00"
              placeholderTextColor={colors.text.tertiary}
              value={amount}
              onChangeText={handleAmountChange}
              keyboardType="numeric"
            />
            <View style={styles.amountQtySep}>
              <Text style={[styles.amountQtySepText, { color: colors.text.tertiary }]}>×</Text>
            </View>
            <TextInput
              testID="gem-quantity-input"
              style={[styles.input, styles.qtyInput, { backgroundColor: colors.bg.card, borderColor: colors.border.base, color: colors.text.primary }]}
              placeholder={t('gn.qty_ph')}
              placeholderTextColor={colors.text.tertiary}
              value={quantity}
              onChangeText={handleQtyChange}
              keyboardType="numeric"
            />
            {/* Read-only Total Label - show LIMIT if over cap */}
            <View style={[styles.totalLabel, { 
              backgroundColor: isAmountOverLimit ? '#FEF3C7' : colors.bg.card, 
              borderColor: isAmountOverLimit ? '#F59E0B' : colors.border.base 
            }]}>
              <Text style={[styles.totalLabelText, { color: isAmountOverLimit ? '#92400E' : colors.accent }]} testID="amount-total-display">
                {isAmountOverLimit ? '⚠ LIMIT' : `= ${getCurrencySymbol()}${totalAmount.toFixed(2)}`}
              </Text>
            </View>
            </View>
          </View>
        )}

        {/* Missed Penalty section — Financial only */}
        {isFinancial && (
        <View style={[styles.fieldGroup, { borderLeftWidth: 2, borderLeftColor: '#EF4444', paddingLeft: 10 }]}>
          <View style={styles.labelRow}>
            <Text style={[styles.label, { color: '#EF4444' }]}>{t('gn.missed_penalty')}</Text>
            {totalPenalty > 0 && !isPenaltyOverLimit && (
              <Text style={[styles.counter, { color: '#EF4444', fontWeight: '700' }]}>
                {t('gn.total')}: {getCurrencySymbol()}{totalPenalty.toFixed(2)}
              </Text>
            )}
          </View>
          <View style={styles.amountQtyRow}>
            <TextInput
              testID="gem-penalty-amount-input"
              style={[styles.input, styles.amountInput, { backgroundColor: colors.bg.card, borderColor: '#EF444440', color: colors.text.primary }]}
              placeholder="0.00"
              placeholderTextColor={colors.text.tertiary}
              value={penaltyAmount}
              onChangeText={handlePenaltyAmountChange}
              keyboardType="numeric"
            />
            <View style={styles.amountQtySep}>
              <Text style={[styles.amountQtySepText, { color: colors.text.tertiary }]}>x</Text>
            </View>
            <TextInput
              testID="gem-penalty-quantity-input"
              style={[styles.input, styles.qtyInput, { backgroundColor: colors.bg.card, borderColor: '#EF444440', color: colors.text.primary }]}
              placeholder={t('gn.qty_ph')}
              placeholderTextColor={colors.text.tertiary}
              value={penaltyQuantity}
              onChangeText={handlePenaltyQtyChange}
              keyboardType="numeric"
            />
            {/* Read-only Penalty Total Label - show LIMIT if over cap */}
            <View style={[styles.totalLabel, { 
              backgroundColor: isPenaltyOverLimit ? '#FEF3C7' : colors.bg.card, 
              borderColor: isPenaltyOverLimit ? '#F59E0B' : '#EF444440' 
            }]}>
              <Text style={[styles.totalLabelText, { color: isPenaltyOverLimit ? '#92400E' : '#EF4444' }]} testID="penalty-total-display">
                {isPenaltyOverLimit ? '⚠ LIMIT' : `= ${getCurrencySymbol()}${totalPenalty.toFixed(2)}`}
              </Text>
            </View>
          </View>
        </View>
        )}

        {/* 10^9 Limit Warning — Financial only */}
        {isFinancial && (isAmountOverLimit || isPenaltyOverLimit) && (
          <View style={[styles.limitWarning, { backgroundColor: '#FEF3C7', borderColor: '#F59E0B' }]}>
            <Text style={styles.limitWarningText}>{CALC_LIMIT_MSG}</Text>
          </View>
        )}

        {/* Channel Configuration — Measurement / Non-Financial mode */}
        {!isFinancial && (
          <View style={styles.fieldGroup}>
            <Text style={[styles.label, { color: colors.text.secondary, marginBottom: 10 }]}>{t('gn.channels_label')}</Text>
            {/* Channel 1 */}
            <View style={[styles.channelRow, { borderColor: colors.border.base, backgroundColor: colors.bg.card }]}>
              <TouchableOpacity
                testID="ch1-checkbox"
                style={[styles.channelCheckbox, {
                  backgroundColor: ch1Enabled ? colors.accent : 'transparent',
                  borderColor: colors.accent,
                }]}
                onPress={() => {
                  if (!isStepTracker) {
                    const next = !ch1Enabled;
                    setCh1Enabled(next);
                    if (next && !ch1Label.trim()) {
                      setAlertMsg({ title: t('gn.required'), message: t('gn.required_ch_name', { num: '1' }) });
                    }
                  }
                }}
                disabled={isStepTracker}
              >
                {ch1Enabled && <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>✓</Text>}
              </TouchableOpacity>
              <TextInput
                testID="ch1-label-input"
                style={[styles.channelLabelInput, {
                  borderColor: ch1Enabled ? colors.accent : colors.border.base,
                  color: ch1Enabled ? colors.text.primary : colors.text.tertiary,
                  backgroundColor: colors.bg.card,
                }]}
                placeholder={t('gn.ch_name_unit_ph')}
                placeholderTextColor={colors.text.tertiary}
                value={ch1Label}
                onChangeText={v => { if (!isStepTracker) setCh1Label(v.slice(0, 10)); }}
                maxLength={10}
                editable={ch1Enabled && !isStepTracker}
              />
              <TextInput
                testID="ch1-target-input"
                style={[styles.channelTargetInput, {
                  borderColor: ch1Enabled ? colors.accent : colors.border.base,
                  color: ch1Enabled ? colors.text.primary : colors.text.tertiary,
                  backgroundColor: colors.bg.card,
                }]}
                placeholder={t('gn.ch_target_ph')}
                placeholderTextColor={colors.text.tertiary}
                value={ch1Target}
                onChangeText={v => {
                  if (isStepTracker) return;
                  const c = maskAmountInput(v);
                  const num = parseFloat(c) || 0;
                  const capped = Math.abs(num) > MAX_AMOUNT ? (num < 0 ? String(-MAX_AMOUNT) : String(MAX_AMOUNT)) : c;
                  setCh1Target(capped);
                }}
                keyboardType="numeric"
                maxLength={15}
                editable={ch1Enabled && !isStepTracker}
              />
            </View>
            {/* Channel 2 */}
            <View style={[styles.channelRow, { borderColor: colors.border.base, backgroundColor: colors.bg.card, marginTop: 8 }]}>
              <TouchableOpacity
                testID="ch2-checkbox"
                style={[styles.channelCheckbox, {
                  backgroundColor: ch2Enabled ? '#0891b2' : 'transparent',
                  borderColor: '#0891b2',
                }]}
                onPress={() => {
                  if (!isStepTracker) {
                    const next = !ch2Enabled;
                    setCh2Enabled(next);
                    if (next && !ch2Label.trim()) {
                      setAlertMsg({ title: t('gn.required'), message: t('gn.required_ch_name', { num: '2' }) });
                    }
                  }
                }}
                disabled={isStepTracker}
              >
                {ch2Enabled && <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>✓</Text>}
              </TouchableOpacity>
              <TextInput
                testID="ch2-label-input"
                style={[styles.channelLabelInput, {
                  borderColor: ch2Enabled ? '#0891b2' : colors.border.base,
                  color: ch2Enabled ? colors.text.primary : colors.text.tertiary,
                  backgroundColor: colors.bg.card,
                }]}
                placeholder={t('gn.ch_name_unit_ph')}
                placeholderTextColor={colors.text.tertiary}
                value={ch2Label}
                onChangeText={v => { if (!isStepTracker) setCh2Label(v.slice(0, 10)); }}
                maxLength={10}
                editable={ch2Enabled && !isStepTracker}
              />
              <TextInput
                testID="ch2-target-input"
                style={[styles.channelTargetInput, {
                  borderColor: ch2Enabled ? '#0891b2' : colors.border.base,
                  color: ch2Enabled ? colors.text.primary : colors.text.tertiary,
                  backgroundColor: colors.bg.card,
                }]}
                placeholder={t('gn.ch_target_ph')}
                placeholderTextColor={colors.text.tertiary}
                value={ch2Target}
                onChangeText={v => {
                  if (isStepTracker) return;
                  const c = maskAmountInput(v);
                  const num = parseFloat(c) || 0;
                  const capped = Math.abs(num) > MAX_AMOUNT ? (num < 0 ? String(-MAX_AMOUNT) : String(MAX_AMOUNT)) : c;
                  setCh2Target(capped);
                }}
                keyboardType="numeric"
                maxLength={15}
                editable={ch2Enabled && !isStepTracker}
              />
            </View>
            <Text style={[styles.counter, { color: colors.text.tertiary, marginTop: 6 }]}>
              {t('gn.channel_hint')}
            </Text>
          </View>
        )}

        {/* Step Count Tracker Toggle — Measurement mode only */}
        {!isFinancial && (
          <View style={[styles.fieldGroup, {
            borderWidth: 1.5,
            borderColor: isStepTracker ? '#10B981' + '60' : colors.border.base,
            borderRadius: 14,
            backgroundColor: isStepTracker ? '#10B981' + '08' : colors.bg.card,
            padding: 14,
          }]}>
            <View style={[styles.labelRow, { alignItems: 'flex-start' }]}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, flex: 1, paddingRight: 12 }}>
                <Text style={{ fontSize: 18, marginTop: 1 }}>👣</Text>
                <View style={{ flex: 1, flexShrink: 1 }}>
                  <Text style={[styles.label, { color: isStepTracker ? '#10B981' : colors.text.secondary }]}>
                    {t('ca.step_count_tracker')}
                  </Text>
                  <Text style={[styles.subLabel, { color: colors.text.tertiary, marginTop: 2, flexWrap: 'wrap' }]}>
                    {t('ca.step_disclaimer')}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                testID="step-tracker-toggle"
                style={[styles.toggle, { backgroundColor: isStepTracker ? '#10B981' : colors.border.base }]}
                onPress={async () => {
                  const next = !isStepTracker;
                  if (next) {
                    const available = await isStepAvailable();
                    if (!available) {
                      Alert.alert(
                        t('ca.step_dev_build_title'),
                        t('ca.step_dev_build_body'),
                        [{ text: 'OK' }]
                      );
                      return;
                    }
                    const granted = await requestStepPermission();
                    if (!granted) {
                      Alert.alert(
                        t('ca.step_permission_title'),
                        t('ca.step_permission_denied_body'),
                        [
                          { text: 'Dismiss', style: 'cancel' },
                          {
                            text: t('ca.step_open_settings'),
                            onPress: async () => {
                              try {
                                if (Platform.OS === 'android') {
                                  await IntentLauncher.startActivityAsync(
                                    IntentLauncher.ActivityAction.APPLICATION_DETAILS_SETTINGS,
                                    { data: 'package:com.gemslogvault.app' }
                                  );
                                } else {
                                  await Linking.openURL('app-settings:');
                                }
                              } catch {
                                await Linking.openSettings();
                              }
                            },
                          },
                        ]
                      );
                      return;
                    }
                  }
                  setIsStepTracker(next);
                  if (next) {
                    setCh1Enabled(true);
                    setCh1Label(t('ca.step_ch1_default'));
                    setCh2Enabled(true);
                    setCh2Label(t('ca.step_ch2_default'));
                    setIsFrequencyOn(true);
                    setFrequencyType('day');
                  }
                }}
              >
                <View style={[styles.toggleThumb, { transform: [{ translateX: I18nManager.isRTL ? (isStepTracker ? 2 : 18) : (isStepTracker ? 18 : 2) }] }]} />
              </TouchableOpacity>
            </View>
            {isStepTracker && (
              <View style={{ marginTop: 10, padding: 10, borderRadius: 10, backgroundColor: '#10B981' + '15' }}>
                <Text style={{ fontSize: 12, color: '#10B981', fontWeight: '600', lineHeight: 18 }}>
                  Channel 1 (Steps) and Channel 2 (Time) are locked. Frequency is locked to Daily. All logging is automated via the pedometer sensor.
                </Text>
              </View>
            )}
          </View>
        )}

        {/* Start Date */}
        <View style={styles.fieldGroup}>
          <Text style={[styles.label, { color: colors.text.secondary }]}>{t('gn.start_date')}{isStepTracker ? '  (Future only)' : ''}</Text>
          <TouchableOpacity
            testID="gem-date-toggle-btn"
            style={[styles.dateBtn, { backgroundColor: colors.bg.card, borderColor: colors.border.base }]}
            onPress={() => setShowCalendar(v => !v)}
          >
            <Text style={[styles.dateBtnText, { color: colors.text.primary }]}>{formattedDate}</Text>
            <Text style={[styles.dateBtnChevron, { color: colors.accent }]}>{showCalendar ? '▲' : '▼'}</Text>
          </TouchableOpacity>
          {showCalendar && (
            <MiniCalendar
              value={startDate}
              onChange={(d) => {
                // Step tracker: reject past dates
                if (isStepTracker && d < todayStr()) return;
                setStartDate(d);
                setShowCalendar(false);
              }}
              colors={colors}
              minDate={isStepTracker ? todayStr() : undefined}
            />
          )}
          <View style={[styles.dowRow, { backgroundColor: colors.accent + '15', borderRadius: 8 }]}>
            <Text style={[styles.dowLabel, { color: colors.text.tertiary }]}>{t('gn.day_of_week')}</Text>
            <Text style={[styles.dowValue, { color: colors.accent }]}>{dayOfWeek}</Text>
          </View>
        </View>

        {/* Start Time */}
        <View style={styles.fieldGroup}>
          <Text style={[styles.label, { color: colors.text.secondary }]}>{t('gn.start_time')}</Text>
          <TimeSelector value={startTime} onChange={setStartTime} colors={colors} />
          <Text style={[styles.helper, { color: colors.text.tertiary }]}>
            {t('gn.time_hint')}
          </Text>
        </View>

        {/* Frequency */}
        <View style={styles.fieldGroup}>
          <View style={styles.labelRow}>
            <Text style={[styles.label, { color: colors.text.secondary }]}>{t('gn.frequency')}{isStepTracker ? '  (Locked: Daily)' : ''}</Text>
            <TouchableOpacity
              testID="freq-toggle-btn"
              style={[styles.toggle, { backgroundColor: isFrequencyOn ? colors.accent : colors.border.base, opacity: isStepTracker ? 0.5 : 1 }]}
              onPress={() => { if (!isStepTracker) setIsFrequencyOn(v => !v); }}
              disabled={isStepTracker}
            >
              <View style={[styles.toggleThumb, { transform: [{ translateX: I18nManager.isRTL ? (isFrequencyOn ? 2 : 18) : (isFrequencyOn ? 18 : 2) }] }]} />
            </TouchableOpacity>
          </View>
          {isFrequencyOn && (
            <>
              <View style={styles.freqGrid}>
                {FREQ_OPTIONS.filter(f => f.key !== 'custom').map(opt => {
                  const keyMap: Record<string, { label: string; desc: string }> = {
                    day: { label: t('gn.freq_day'), desc: t('gn.freq_day_desc') },
                    week: { label: t('gn.freq_week'), desc: t('gn.freq_week_desc') },
                    fortnight: { label: t('gn.freq_fortnight'), desc: t('gn.freq_fortnight_desc') },
                    month: { label: t('gn.freq_month'), desc: t('gn.freq_month_desc') },
                    quarter: { label: t('gn.freq_quarter'), desc: t('gn.freq_quarter_desc') },
                    'half-year': { label: t('gn.freq_halfyear'), desc: t('gn.freq_halfyear_desc') },
                    year: { label: t('gn.freq_year'), desc: t('gn.freq_year_desc') },
                    'two-years': { label: t('gn.freq_twoyears'), desc: t('gn.freq_twoyears_desc') },
                  };
                  const chip = keyMap[opt.key] ?? { label: opt.label, desc: opt.description };
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      testID={`freq-opt-${opt.key}`}
                      style={[
                        styles.freqChip,
                        {
                          backgroundColor: frequencyType === opt.key ? colors.accent : colors.bg.card,
                          borderColor: frequencyType === opt.key ? colors.accent : colors.border.base,
                        },
                      ]}
                      onPress={() => { if (!isStepTracker) setFrequencyType(opt.key); }}
                      disabled={isStepTracker}
                    >
                      <Text style={[styles.freqChipText, { color: frequencyType === opt.key ? '#fff' : colors.text.secondary }]}>
                        {chip.label}
                      </Text>
                      <Text style={[styles.freqChipSub, { color: frequencyType === opt.key ? '#ffffff99' : colors.text.tertiary }]}>
                        {chip.desc}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
                {/* Custom chip */}
                <TouchableOpacity
                  testID="freq-opt-custom"
                  style={[
                    styles.freqChip,
                    {
                      backgroundColor: frequencyType === 'custom' ? colors.accent : colors.bg.card,
                      borderColor: frequencyType === 'custom' ? colors.accent : colors.border.base,
                    },
                  ]}
                  onPress={() => { if (!isStepTracker) setFrequencyType('custom'); }}
                  disabled={isStepTracker}
                >
                  <Text style={[styles.freqChipText, { color: frequencyType === 'custom' ? '#fff' : colors.text.secondary }]}>
                    {t('gn.custom')}
                  </Text>
                  <Text style={[styles.freqChipSub, { color: frequencyType === 'custom' ? '#ffffff99' : colors.text.tertiary }]}>
                    {t('gn.custom_desc')}
                  </Text>
                </TouchableOpacity>
              </View>
              {frequencyType === 'custom' && (
                <View style={styles.customIntervalRow}>
                  <Text style={[styles.label, { color: colors.text.secondary }]}>{t('gn.every')}</Text>
                  <TextInput
                    testID="custom-interval-input"
                    style={[styles.intervalInput, { backgroundColor: colors.bg.card, borderColor: colors.accent, color: colors.text.primary }]}
                    value={customInterval}
                    onChangeText={t => {
                      const n = parseInt(t.replace(/[^0-9]/g, '')) || 1;
                      setCustomInterval(String(Math.max(1, Math.min(365, n))));
                    }}
                    keyboardType="numeric"
                    maxLength={3}
                  />
                  <Text style={[styles.label, { color: colors.text.secondary }]}>{t('gn.days_range')}</Text>
                </View>
              )}
            </>
          )}
        </View>

        {/* ── Phase 26 — Active Days & Exceptions (Day / Week only) ─────────── */}
        {isFrequencyOn && (frequencyType === 'day' || frequencyType === 'week') && (() => {
          const anchorWd = getStartWeekday(startDate);
          const activeWeekdays = frequencyType === 'day'
            ? [0, 1, 2, 3, 4, 5, 6].filter(d => !skipWeekdays.includes(d))
            : [anchorWd];
          return (
            <View style={[styles.fieldGroup, {
              borderWidth: 1.5,
              borderColor: colors.accent + '50',
              borderRadius: 14,
              backgroundColor: colors.accent + '08',
              padding: 14,
            }]}>
              <Text style={[styles.label, { color: colors.text.secondary, marginBottom: 2 }]}>
                {t('gn.skip_section_title')}
              </Text>
              <Text style={[styles.subLabel, { color: colors.text.tertiary, marginBottom: 8 }]}>
                {t('gn.skip_hint')}
              </Text>

              {/* 7-day chip row — DAILY only */}
              {frequencyType === 'day' && (
                <>
                  <Text style={[styles.subLabel, { color: colors.text.secondary, marginBottom: 6, fontWeight: '600' }]}>
                    {t('gn.skip_day_label')}
                  </Text>
                  <View style={styles.skipWeekdayRow}>
                    {[0, 1, 2, 3, 4, 5, 6].map(wd => {
                      const isStartDay = wd === anchorWd;
                      const isActive = !skipWeekdays.includes(wd);
                      return (
                        <TouchableOpacity
                          key={wd}
                          testID={`skip-wd-chip-${wd}`}
                          style={[
                            styles.skipWdChip,
                            {
                              backgroundColor: isStartDay
                                ? colors.accent
                                : isActive ? colors.accent + '25' : colors.bg.card,
                              borderColor: isStartDay
                                ? colors.accent
                                : isActive ? colors.accent : colors.border.base,
                            },
                          ]}
                          onPress={() => {
                            if (isStartDay) return;
                            const nowActive = !skipWeekdays.includes(wd);
                            if (nowActive) {
                              // deactivate
                              setSkipWeekdays(prev => [...prev, wd]);
                              setSkipOccurrences(prev => {
                                const n = { ...prev };
                                delete n[String(wd)];
                                return n;
                              });
                            } else {
                              // reactivate
                              setSkipWeekdays(prev => prev.filter(d => d !== wd));
                            }
                          }}
                          disabled={isStartDay}
                        >
                          <Text style={[
                            styles.skipWdChipText,
                            { color: isStartDay ? '#fff' : isActive ? colors.accent : colors.text.tertiary },
                          ]}>
                            {t(`gn.day_${wd}`, { defaultValue: DAYS_SHORT[wd] })}
                          </Text>
                          {isStartDay && (
                            <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 8, marginTop: 1 }} numberOfLines={1}>
                              {t('gn.skip_start_locked')}
                            </Text>
                          )}
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </>
              )}

              {/* Occurrence checkboxes */}
              {activeWeekdays.length > 0 && (
                <View style={{ marginTop: frequencyType === 'week' ? 0 : 12 }}>
                  <Text style={[styles.subLabel, { color: colors.text.secondary, fontWeight: '600', marginBottom: 6 }]}>
                    {frequencyType === 'week'
                      ? `${t('gn.skip_occ_label')} ${t(`gn.day_${anchorWd}`, { defaultValue: DAYS_SHORT[anchorWd] })}:`
                      : `${t('gn.skip_occ_label')}:`}
                  </Text>
                  {activeWeekdays.map(wd => {
                    const occSkips = skipOccurrences[String(wd)] || [];
                    return (
                      <View key={wd} style={styles.occRow}>
                        {frequencyType === 'day' && (
                          <Text style={[styles.occDayLabel, { color: colors.text.secondary }]}>
                            {t(`gn.day_${wd}`, { defaultValue: DAYS_SHORT[wd] })}:
                          </Text>
                        )}
                        {[1, 2, 3, 4, 5].map(occ => {
                          const isSkipped = occSkips.includes(occ);
                          return (
                            <TouchableOpacity
                              key={occ}
                              testID={`skip-occ-${wd}-${occ}`}
                              style={[
                                styles.occChip,
                                {
                                  backgroundColor: isSkipped ? '#EF444418' : colors.bg.card,
                                  borderColor: isSkipped ? '#EF4444' : colors.border.base,
                                },
                              ]}
                              onPress={() => {
                                const errMsg = t('gn.at_least_one_occ', { defaultValue: 'At least one occurrence must be active.' });
                                // Daily mode: global check — sum active occurrences across ALL active weekdays
                                if (!isSkipped && frequencyType === 'day') {
                                  const allActiveWds = [0, 1, 2, 3, 4, 5, 6].filter(d => !skipWeekdays.includes(d));
                                  const totalActive = allActiveWds.reduce((sum, w) => {
                                    return sum + (5 - (skipOccurrences[String(w)] || []).length);
                                  }, 0);
                                  if (totalActive <= 1) {
                                    Alert.alert('', errMsg);
                                    return;
                                  }
                                }
                                // Weekly mode: block deselecting last active occurrence for anchor day
                                if (!isSkipped && frequencyType === 'week') {
                                  const cur = skipOccurrences[String(wd)] || [];
                                  if (cur.length >= 4) {
                                    Alert.alert('', errMsg);
                                    return;
                                  }
                                }
                                setSkipOccurrences(prev => {
                                  const cur = prev[String(wd)] || [];
                                  const next = isSkipped
                                    ? cur.filter(o => o !== occ)
                                    : [...cur, occ].sort((a, b) => a - b);
                                  return { ...prev, [String(wd)]: next };
                                });
                              }}
                            >
                              <Text style={[styles.occChipText, { color: isSkipped ? '#EF4444' : colors.text.tertiary }]}>
                                {t(`gn.occ_${occ}`)}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          );
        })()}

        {/* Alarm */}
        <View style={styles.fieldGroup}>
          <View style={styles.labelRow}>
            <Text style={[styles.label, { color: colors.text.secondary }]}>{t('gn.alarm')}</Text>
            <TouchableOpacity
              testID="alarm-toggle-btn"
              style={[styles.toggle, { backgroundColor: isAlarmOn ? colors.accent : colors.border.base }]}
              onPress={() => setIsAlarmOn(v => !v)}
            >
              <View style={[styles.toggleThumb, { transform: [{ translateX: I18nManager.isRTL ? (isAlarmOn ? 2 : 18) : (isAlarmOn ? 18 : 2) }] }]} />
            </TouchableOpacity>
          </View>
          {isAlarmOn && Platform.OS === 'web' && (
            <View style={[styles.webNote, { backgroundColor: colors.accent + '15', borderColor: colors.accent + '40' }]}>
              <Text style={[styles.webNoteText, { color: colors.text.secondary }]}>
                {t('gn.alarm_web_note')}
              </Text>
            </View>
          )}
        </View>

        {/* Notes */}
        <View style={styles.fieldGroup}>
          <View style={styles.labelRow}>
            <Text style={[styles.label, { color: colors.text.secondary }]}>{t('gn.notes')}</Text>
            <Text style={[styles.counter, { color: notes.length >= 180 ? colors.accent : colors.text.tertiary }]}>
              {notes.length}/200
            </Text>
          </View>
          <TextInput
            testID="gem-notes-input"
            style={[styles.input, styles.textArea, { backgroundColor: colors.bg.card, borderColor: colors.border.base, color: colors.text.primary }]}
            placeholder={t('gn.optional_notes')}
            placeholderTextColor={colors.text.tertiary}
            value={notes}
            onChangeText={setNotes}
            maxLength={200}
            multiline
            numberOfLines={3}
          />
        </View>

        {/* Proceed Button */}
        <TouchableOpacity
          testID="proceed-review-btn"
          style={[
            styles.proceedBtn,
            {
              backgroundColor: canProceed ? colors.accent : colors.border.base,
              opacity: canProceed ? 1 : 0.6,
            },
          ]}
          onPress={handleProceedToReview}
          disabled={loading}
        >
          <Text style={[styles.proceedBtnText, { color: canProceed ? '#fff' : colors.text.tertiary }]}>
            {isEdit ? t('gn.proceed_review') : t('gn.review_gem')}
          </Text>
        </TouchableOpacity>

        {!isEdit && wallet.balance < 1 && (
          <Text style={[styles.barWarning, { color: colors.text.tertiary }]}>
            {t('gn.need_bar')}
          </Text>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>
      </KeyboardAvoidingView>

      {/* Validation alert modal */}
      <ConfirmModal
        visible={alertMsg !== null}
        title={alertMsg?.title ?? ''}
        message={alertMsg?.message}
        onDismiss={() => setAlertMsg(null)}
        buttons={[{ text: 'OK', variant: 'primary', onPress: () => {} }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 14, paddingTop: Platform.OS === 'ios' ? 54 : 20,
    borderBottomWidth: 1,
  },
  cancelBtn: { width: 60 },
  cancelText: { fontSize: 15 },
  headerCenter: { alignItems: 'center', gap: 4 },
  headerTitle: { fontSize: 16, fontWeight: '700', letterSpacing: 0.3 },
  gemBadge: {
    paddingHorizontal: 10, paddingVertical: 3, borderRadius: 20, borderWidth: 1,
  },
  gemBadgeText: { fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  scroll: { flex: 1 },
  content: { padding: 16, gap: 4 },
  hintBox: { borderRadius: 10, borderWidth: 1, padding: 12, marginBottom: 8 },
  hintText: { fontSize: 13, fontWeight: '500', lineHeight: 18 },
  fieldGroup: { marginBottom: 20 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  label: { fontSize: 13, fontWeight: '600', letterSpacing: 0.3 },
  counter: { fontSize: 11, fontWeight: '500' },
  input: {
    borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10,
    fontSize: 15, fontWeight: '500',
  },
  textAreaSmall: { minHeight: 90, textAlignVertical: 'top' },
  textArea: { minHeight: 80, textAlignVertical: 'top' },
  helper: { fontSize: 11, marginTop: 5 },
  // Calendar
  dateBtn: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10,
  },
  dateBtnText: { fontSize: 15, fontWeight: '500' },
  dateBtnChevron: { fontSize: 12 },
  calendarBox: { borderWidth: 1, borderRadius: 10, padding: 10, marginTop: 8 },
  calendarHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  calNavBtn: { padding: 6 },
  calNavText: { fontSize: 22, fontWeight: '700', lineHeight: 24 },
  calMonthLabel: { fontSize: 14, fontWeight: '700' },
  calDayHeader: { flexDirection: 'row', marginBottom: 4 },
  calDayLabel: { flex: 1, textAlign: 'center', fontSize: 10, fontWeight: '600' },
  calGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  calCell: { width: '14.28%', aspectRatio: 1, justifyContent: 'center', alignItems: 'center', borderRadius: 100 },
  calCellText: { fontSize: 12, fontWeight: '500' },
  dowRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8, padding: 8, paddingHorizontal: 12 },
  dowLabel: { fontSize: 12, fontWeight: '500' },
  dowValue: { fontSize: 13, fontWeight: '700' },
  // Time
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  timePicker: {
    flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 10,
    paddingHorizontal: 4, paddingVertical: 4, gap: 6,
  },
  timeBtn: { padding: 6 },
  timeBtnText: { fontSize: 12, fontWeight: '700' },
  timeValue: { fontSize: 22, fontWeight: '700', width: 38, textAlign: 'center' },
  timeColon: { fontSize: 22, fontWeight: '700' },
  // Frequency
  toggle: {
    width: 40, height: 22, borderRadius: 11, justifyContent: 'center',
    paddingHorizontal: 0,
  },
  toggleThumb: {
    width: 18, height: 18, borderRadius: 9, backgroundColor: '#fff',
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.2, shadowRadius: 2,
  },
  freqGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  freqChip: {
    paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, borderWidth: 1,
    minWidth: '22%', alignItems: 'center',
  },
  freqChipText: { fontSize: 12, fontWeight: '700' },
  freqChipSub: { fontSize: 9, marginTop: 1 },
  customIntervalRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  intervalInput: {
    borderWidth: 1.5, borderRadius: 8, width: 64, paddingHorizontal: 10, paddingVertical: 7,
    fontSize: 16, fontWeight: '700', textAlign: 'center',
  },
  // Alarm
  webNote: { borderRadius: 8, borderWidth: 1, padding: 10, marginBottom: 8 },
  webNoteText: { fontSize: 12, lineHeight: 16 },
  soundBtn: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10,
  },
  soundBtnText: { fontSize: 14, fontWeight: '500' },
  soundChevron: { fontSize: 12 },
  soundList: { borderWidth: 1, borderRadius: 10, marginTop: 4, overflow: 'hidden' },
  soundOption: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth,
  },
  soundOptionText: { fontSize: 13, fontWeight: '500' },
  // Submit
  proceedBtn: {
    borderRadius: 14, paddingVertical: 15, alignItems: 'center', marginTop: 8,
  },
  proceedBtnText: { fontSize: 16, fontWeight: '800', letterSpacing: 0.5 },
  barWarning: { fontSize: 12, textAlign: 'center', marginTop: 8 },
  // Quantity & penalty row
  amountQtyRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  amountInput: { flex: 3 },
  qtyInput: { flex: 2 },
  totalLabel: { 
    flex: 2.5, 
    justifyContent: 'center', 
    alignItems: 'center', 
    borderRadius: 10, 
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  totalLabelText: { fontSize: 14, fontWeight: '700' },
  amountQtySep: { paddingHorizontal: 2 },
  amountQtySepText: { fontSize: 14, fontWeight: '600' },
  // 10^9 Limit Warning
  limitWarning: {
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    marginTop: -8,
    marginBottom: 8,
  },
  limitWarningText: {
    fontSize: 10,
    color: '#92400E',
    textAlign: 'center',
    fontWeight: '600',
  },
  // Phase 13 — Mode selector & Channel config
  modeSelector: {
    flexDirection: 'row', borderWidth: 1, borderRadius: 10, overflow: 'hidden',
  },
  modeOption: {
    flex: 1, paddingVertical: 10, alignItems: 'center',
  },
  modeOptionText: { fontSize: 12, fontWeight: '700', letterSpacing: 0.2 },
  channelRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderWidth: 1, borderRadius: 10, padding: 10,
  },
  channelCheckbox: {
    width: 24, height: 24, borderRadius: 6, borderWidth: 2,
    alignItems: 'center', justifyContent: 'center',
  },
  channelLabelInput: {
    width: 110, borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7,
    fontSize: 13, fontWeight: '500',
  },
  channelTargetInput: {
    flex: 1, borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7,
    fontSize: 13, fontWeight: '500', textAlign: 'center',
  },
  // Phase 26 — Skip Logic
  subLabel: { fontSize: 12, fontWeight: '400' },
  skipWeekdayRow: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 4,
  },
  skipWdChip: {
    minWidth: 40, paddingHorizontal: 8, paddingVertical: 6,
    borderRadius: 8, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  skipWdChipText: { fontSize: 11, fontWeight: '700' },
  occRow: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    marginBottom: 6, flexWrap: 'wrap',
  },
  occDayLabel: { fontSize: 11, fontWeight: '600', minWidth: 28 },
  occChip: {
    paddingHorizontal: 9, paddingVertical: 5,
    borderRadius: 7, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  occChipText: { fontSize: 11, fontWeight: '700' },
});
